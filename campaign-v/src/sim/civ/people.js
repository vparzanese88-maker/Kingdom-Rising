// Civ core · the mortals of the player's civilization (civId 0): one agent each.
//
// Every person is a small activity machine: think() picks an activity (walk somewhere → do something for a while →
// consequences), finishAct() applies the consequences, and the per-tick loop only moves walkers. Vitals (age, hunger,
// health, fire, drowning, danger) tick once a second per person, staggered. p.urge — set by any other system — overrides
// everything while it lasts. p.anim and p.task always say what the renderer / inspector should show.
import { heightAt } from '../world.js';
import { hash2 } from '../../core/rng.js';
import { FAUNA_BY_ID, CREATURE_BY_ID } from '../data/creatures.js';
import { BUILDING_BY_ID } from '../data/buildings.js';
import { ctxOf, defOf, lists, modOf, bonusOf, buildingById, personById, nodesOfKind, learnRate, SOCIAL, DAY, WADE, fin } from './ctx.js';
import { stepMove, walkCost, roadGrid, onBridge } from './nav.js';
import { killPerson, damagePerson, isHostileToCiv } from './core.js';
import { addLabour, siteNeed, deliverTo, siteStalled, razeLabour } from './buildings.js';
import { nearestTree, fellTree } from './trees.js';
import { townRadius, currentWall } from './plan.js';
import { roadPlans, roadHead, paveLabour } from './roads.js';
import { razeWork } from './emphasis.js';
import { faceOffset, ringSide, nearestSection, wallMend } from './walls.js';

export const WALK = 2.2, CARRY = 1.9, RUN = 5.0;
/** Seconds a worker is assumed to spend actually working per day; `out` in data/buildings.js is per worker per such day. */
export const WORK_SECS = 46;                // seconds on duty that earn a workplace's daily `out` (the walk to the job counts: a sim day is short)
export const PH_WAKE = 0.235, PH_EVENING = 0.70, PH_NIGHT = 0.80;
const FARM_CYCLE = 1.5;                 // days of full-crew work from sowing to harvest
// Mortal ages vs the calendar: p.age is a mortal's own count of years (children: one a day, grown: a third), so a full life
// of about seventy such years takes about 170 days, while the god's calendar (data/ages.js TIME) turns a year every 8 days.
// This is deliberate: scaling ageing to the calendar would make a generation outlast the whole campaign (no births,
// marriages or deaths of age worth the name), so the demography stays as tuned and the HUD names the calendar's years as
// the god's own count (story and HUD text never compare the two).
const ADULT_AGEING = 0.34;                  // years per sim day once grown (children: 1)
const HAND = { food: 3.2, wood: 3.0, stone: 2.4, metal: 0.9, marble: 0.8, aether: 0.25 };  // per labourer per day, gathering by hand
const PHYSICAL = { food: 1, wood: 1, stone: 1, metal: 1, marble: 1 };

const isNight = (ph) => ph >= PH_NIGHT || ph < PH_WAKE;
const DAY_WORK = { build: 1, unload: 1, fetch: 1, gather: 1, pave: 1 };   // errands dropped, if not yet begun, when night falls (the god's demolitions go on by torchlight)
const hf = (p, salt) => hash2(p.id, salt, 91);
let NOW = 0;                                // sim time of the stepPeople call in progress (every activity starts inside one)

/** Begin an activity: walk to (x,z), then perform `anim` for `dur` seconds. */
function go(p, act, x, z, dur, anim, task, ref = 0) {
  p.act = act; p.ph = 0; p.tx = fin(x, p.x); p.tz = fin(z, p.z); p.dur = dur; p.an = anim; p.task = task; p.ref = ref; p.end = 0;
  p.stuck = 0; p.bd = 1e9; p.av = 0; p.t0 = NOW;
  p.anim = p.carry ? 'carry' : 'walk';
}
/** Perform on the spot. */
function stay(sim, p, act, dur, anim, task, ref = 0) {
  p.act = act; p.ph = 1; p.end = 0; p.dur = dur; p.an = anim; p.task = task; p.ref = ref; p.until = sim.state.time.t + dur; p.t0 = sim.state.time.t;
  p.anim = anim; p.speed = 0; p.tx = p.x; p.tz = p.z;
}
/** A spot just outside a building's front, spread a little per person so crowds do not stack. */
function doorOf(b, p, spread = 1) {
  const def = defOf(b);
  if (def.shape) return { x: b.x + (hf(p, 3) - 0.5) * 8, z: b.z + (hf(p, 4) - 0.5) * 8 };
  const fx = Math.sin(b.rot), fz = Math.cos(b.rot), lat = (hf(p, 5) - 0.5) * Math.min(def.w, 10) * spread, out = def.d * 0.5 + 1.2 + hf(p, 6) * 1.5 * spread;
  return { x: b.x + fx * out + fz * lat, z: b.z + fz * out - fx * lat };
}
/** A random spot inside a building's footprint (fields, yards, pens). */
function spotIn(sim, b, margin = 1.5) {
  const def = defOf(b), rng = sim.rng;
  const u = (rng.next() - 0.5) * Math.max(1, def.w - margin * 2), v = (rng.next() - 0.5) * Math.max(1, def.d - margin * 2);
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  return { x: b.x + u * c + v * s, z: b.z - u * s + v * c };
}
function centreOf(sim) {
  const L = lists(sim);
  return L.hearth || sim.state.civ.center;
}
/**
 * Where goods are carried to or fetched from: the nearest store-house (else the hearth) within `maxD` of a point — or null
 * when it is too far to be worth walking. A sim day is two minutes long, so long hauls go by ox-cart, off screen:
 * the goods are simply credited (or drawn) on the spot.
 */
const HAUL_D = 85;
function storageFor(sim, x, z, maxD = HAUL_D) {
  const L = lists(sim);
  let best = null, bd = maxD * maxD;
  for (const s of L.storages) { if (s.data.out) continue; const d = (s.x - x) ** 2 + (s.z - z) ** 2; if (d < bd) { bd = d; best = s; } }
  if (best) return best;
  const c = L.hearth; if (c && (c.x - x) ** 2 + (c.z - z) ** 2 < maxD * maxD) return c;
  return null;
}

// ── production maths ───────────────────────────────────────────────────────────────────────────────────────────
const SEASON_FORAGE = [1.1, 1.2, 1.0, 0.5], SEASON_FARM = [1.15, 1.0, 1.1, 0.3], SEASON_HERD = [1.1, 1.0, 1.0, 0.75];
/** Environment + people + god multipliers for one kind of output at a workplace. */
export function outputMult(sim, kind, role, b) {
  const st = sim.state, wx = st.weather, age = st.civ.age;
  let m = modOf(st, 'work');
  if (b && b.blessedUntil > st.time.t) m *= 1.5;
  if (PHYSICAL[kind]) m *= 1 + 0.1 * age;
  if (kind === 'food') {
    const s = st.time.season | 0, dr = wx.drought || 0, sn = wx.snowCover || 0;
    if (role === 'farmer') m *= SEASON_FARM[s] * (1 - 0.7 * dr) * (1 - 0.8 * sn) * (1 + 0.25 * Math.min(1, (wx.wetness || 0) + (wx.rain || 0))) * modOf(st, 'farm') * bonusOf(st, 'farm');
    else if (role === 'fisher') m *= (wx.kind === 'storm' ? 0.4 : 1) * bonusOf(st, 'fish');
    else if (role === 'herder') m *= SEASON_HERD[s] * (1 - 0.4 * dr);
    else m *= SEASON_FORAGE[s] * (1 - 0.5 * dr) * (1 - 0.6 * sn) * bonusOf(st, 'hunt');
  } else if (kind === 'wood') m *= bonusOf(st, 'wood');
  else if (kind === 'stone') m *= bonusOf(st, 'stone');
  else if (kind === 'knowledge') m *= bonusOf(st, 'knowledge') * modOf(st, 'knowledge') * learnRate(st);
  return m > 0 ? m : 0;
}
function vigour(p) { return (p.sick > 0 ? 0.55 : 1) * (p.hunger > 80 ? 0.6 : 1) * (p.age > 62 ? 0.75 : p.age < 16 ? 0.75 : 1); }
function credit(sim, kind, amount) {
  if (!(amount > 0)) return;
  const st = sim.state, ctx = ctxOf(sim);
  st.civ.res[kind] = fin(st.civ.res[kind]) + amount;
  if (kind === 'food') ctx.prodAcc.food += amount;
}
const carryCap = (sim) => 6 + 3 * sim.state.civ.age;

// ── thinking ──────────────────────────────────────────────────────────────────────────────────────────────────
/** Like go(), but the performing phase ends at an absolute time however long the walk takes (sleep until dawn, rest until dusk). */
function goUntil(sim, p, act, x, z, left, anim, task, ref = 0) { go(p, act, x, z, left, anim, task, ref); p.end = sim.state.time.t + left; }
function sleep(sim, p) {
  const st = sim.state, ph = st.time.dayPhase;
  const left = (((PH_WAKE - ph + 1) % 1) * DAY) + hf(p, 9) * 7;
  const home = p.homeId ? buildingById(sim, p.homeId) : null;
  const work = p.workId ? buildingById(sim, p.workId) : null;
  // home, if it is near enough to be worth the walk
  if (home && home.status !== 'ruin' && Math.hypot(home.x - p.x, home.z - p.z) < (p.role === 'builder' ? 85 : 130)) return goUntil(sim, p, 'sleep', home.x + (hf(p, 1) - 0.5) * 3, home.z + (hf(p, 2) - 0.5) * 3, left, 'sleep', 'asleep at home', home.id);
  if (work && work.status !== 'ruin' && Math.hypot(work.x - p.x, work.z - p.z) < 130) { const d = doorOf(work, p); return goUntil(sim, p, 'sleep', d.x, d.z, left, 'sleep', `asleep at the ${defOf(work).name.toLowerCase()}`, work.id); }
  const c = centreOf(sim), a = hf(p, 7) * 6.283, r = 4 + hf(p, 8) * 5;
  if (!home && Math.hypot(c.x - p.x, c.z - p.z) < 130) return goUntil(sim, p, 'sleep', c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, left, 'sleep', 'asleep by the hearth');
  // far from everything (builders at distant works, travellers on the road): camp where they stand
  stay(sim, p, 'sleep', left, 'sleep', p.role === 'builder' ? 'camping by the works' : 'asleep under the stars');
}
function evening(sim, p) {
  const st = sim.state, L = lists(sim), rng = sim.rng;
  const left0 = Math.max(4, (PH_NIGHT - st.time.dayPhase) * DAY + hf(p, 10) * 6);
  // they leave in time to be home by nightfall
  const home0 = p.homeId ? buildingById(sim, p.homeId) : null;
  const until = (x, z) => (home0 && home0.status !== 'ruin' ? Math.max(4, left0 - Math.min(40, Math.hypot(home0.x - x, home0.z - z) / WALK)) : left0);
  if (home0 && home0.status !== 'ruin' && (PH_NIGHT - st.time.dayPhase) * DAY < Math.min(40, Math.hypot(home0.x - p.x, home0.z - p.z) / WALK) + 6) return sleep(sim, p);   // time to walk home
  // some go to pray
  if (L.faith.length && hf(p, 11 + st.time.day) < 0.2 + p.faith * 0.004) {
    let best = null, bd = 70 * 70;
    for (const f of L.faith) { const d = (f.x - p.x) ** 2 + (f.z - p.z) ** 2; if (d < bd) { bd = d; best = f; } }
    if (best) { const d = doorOf(best, p, 2.5); return goUntil(sim, p, 'pray', d.x, d.z, until(d.x, d.z), 'pray', `praying at the ${defOf(best).name.toLowerCase()}`, best.id); }
  }
  const agora = (L.byType.get('market') || []).find((b) => b.status === 'active');
  const c = agora && hf(p, 12) < 0.5 ? agora : centreOf(sim);
  if (Math.hypot(c.x - p.x, c.z - p.z) > 80) { const home = home0; if (home && Math.hypot(home.x - p.x, home.z - p.z) < 130) { const d = doorOf(home, p); return goUntil(sim, p, 'rest', d.x, d.z, left0, 'sit', 'resting at the door'); } return stay(sim, p, 'rest', left0, 'sit', 'resting after the day'); }
  const a = rng.range(0, 6.283), r = (c === agora ? 3 : 4.5) + rng.range(0, c === agora ? 9 : 7);
  const roll = hf(p, 13 + st.time.day);
  const anim = roll < 0.5 ? 'sit' : roll < 0.9 ? 'idle' : 'cheer';
  goUntil(sim, p, 'rest', c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, until(c.x, c.z), anim, c === agora ? 'trading gossip in the agora' : roll < 0.5 ? 'sharing the evening meal by the hearth' : 'telling stories by the hearth');
}
function haul(sim, p) {
  const s = storageFor(sim, p.x, p.z);
  if (!s) { // too far to carry: it goes to the city by cart
    credit(sim, p.lk, p.load); p.load = 0; p.carry = null;
    return stay(sim, p, 'rest', 3, 'work', `loading ${p.lk} onto the cart`);
  }
  p.carry = { kind: p.lk, amount: Math.round(p.load * 10) / 10 };
  const d = doorOf(s, p);
  go(p, 'haul', d.x, d.z, 2, 'work', `carrying ${p.lk} to the ${defOf(s).name.toLowerCase()}`, s.id);
}
/** Gather a resource by hand: from a node / tree nearby if there is one, else scavenge. `site`: deliver straight to this site. */
function gatherByHand(sim, p, kind, site) {
  const rng = sim.rng, st = sim.state;
  let x = p.x, z = p.z, task = '';
  const anchor = site || centreOf(sim);
  if (kind === 'wood') {
    const t = nearestTree(sim, p.x + rng.range(-12, 12), p.z + rng.range(-12, 12), 40, (tr) => tr.state === 0 && tr.scale > 0.45)
      || nearestTree(sim, anchor.x + rng.range(-40, 40), anchor.z + rng.range(-40, 40), 300, (tr) => tr.state === 0 && tr.scale > 0.45);
    if (t) { x = t.x + rng.range(-1.5, 1.5); z = t.z + rng.range(-1.5, 1.5); task = 'cutting wood'; }
    else { const [dx, dz] = rng.disc(60); x = anchor.x + dx; z = anchor.z + dz; task = 'gathering driftwood and brush'; }
  } else if (kind === 'food') {
    let best = null, bd = 70 * 70;
    for (const n of nodesOfKind(sim, 'berries')) { if (n.amount <= 1) continue; const d = (n.x - p.x) ** 2 + (n.z - p.z) ** 2; if (d < bd && rng.chance(0.7)) { bd = d; best = n; } }
    if (best) { x = best.x + rng.range(-3, 3); z = best.z + rng.range(-3, 3); task = 'picking berries'; }
    else { const [dx, dz] = rng.disc(30); x = p.x + dx; z = p.z + dz; if (Math.hypot(x - anchor.x, z - anchor.z) > 110) { x = anchor.x + dx * 2; z = anchor.z + dz * 2; } task = 'foraging for roots and herbs'; }
  } else {
    const nk = kind === 'stone' ? 'stone' : kind === 'metal' ? 'ore' : kind === 'marble' ? 'marble' : 'crystal';
    let best = null, bd = 520 * 520;
    for (const n of nodesOfKind(sim, nk)) { if (n.amount <= 0) continue; const d = Math.min((n.x - anchor.x) ** 2 + (n.z - anchor.z) ** 2, (n.x - p.x) ** 2 + (n.z - p.z) ** 2 + 400); if (d < bd) { bd = d; best = n; } }
    if (best && walkCost(sim, best.x, best.z) < Infinity) { const a = rng.range(0, 6.283); x = best.x + Math.cos(a) * (best.r + 1); z = best.z + Math.sin(a) * (best.r + 1); p.ref = best.id; task = kind === 'stone' ? 'prising loose fieldstone' : kind === 'metal' ? 'digging for ore' : kind === 'marble' ? 'splitting marble' : 'chipping at crystal'; }
    else { const [dx, dz] = rng.disc(70); x = anchor.x + dx; z = anchor.z + dz; task = kind === 'stone' ? 'collecting fieldstones' : `scavenging for ${kind}`; }
  }
  const h = heightAt(st.world, x, z);
  if (h < st.world.seaLevel + 0.2) { x = anchor.x + rng.range(-12, 12); z = anchor.z + rng.range(-12, 12); }
  p.lk = kind;
  // a long trek is made worth it: they stay longer and bring back a sledge-load
  const trek = Math.hypot(x - p.x, z - p.z);
  p.trek = trek > 40 ? trek : 0;
  go(p, 'gather', x, z, rng.range(9, 13) + Math.min(20, trek * 0.06), 'work', task, site ? site.id : 0);
}

function builderThink(sim, ctx, p, labourerOnly) {
  const st = sim.state, L = lists(sim), res = st.civ.res;
  let best = null, bs = 1e18;
  for (const b of L.sites) {
    if (b.status === 'burning') continue;
    const stalled = siteStalled(b), need = siteNeed(b, res);
    if (stalled && !need) continue;
    if (labourerOnly && !need) continue;
    const crew = ctx.crew.get(b.id) || 0;
    const d = Math.hypot(b.x - p.x, b.z - p.z) + (b.data.out ? 1e6 : 0);
    // the work the next age waits on draws a full crew however far out it stands; otherwise the nearest site wins
    const key = ctx.keySites && ctx.keySites.has(b.id);
    const s = key ? (d * 0.3 + 20) * (1 + crew * 0.2) - 30 : (d + 30) * (1 + crew * 0.8) - (BUILDING_BY_ID[b.type].cat === 'house' ? 20 : 0);
    if (s < bs) { bs = s; best = b; }
  }
  // the god's word: buildings to tear down, and buildings to mend before anything else
  let task = null, plan = null;
  const plans = roadPlans(st);
  if (!labourerOnly && plans.length) for (const r of plans) {
    const h = roadHead(r), key = 'road' + r.id, crew = ctx.crew.get(key) || 0, d = Math.hypot(h.x - p.x, h.z - p.z);
    if (r.wait && !(res[r.wait] >= 1)) continue;          // nothing to pay for the next stretch with: gather first
    const s = (d * 0.3 + 20) * (1 + crew * 0.5) - 24;
    if (s < bs) { bs = s; best = null; plan = r; task = 'pave'; }
  }
  if (!labourerOnly && (L.razing.length || L.repairFirst.length)) {
    for (const b of L.razing) {
      if (b.status === 'burning') continue;
      // the god's word comes first: until it has its crew a condemned building outranks every site, even the ordained ones
      const crew = ctx.crew.get(b.id) || 0, d = Math.hypot(b.x - p.x, b.z - p.z), short = razersOn(sim, ctx, b) - (p.act === 'raze' && p.ref === b.id ? 1 : 0) < razeCrew(b);
      const s = short ? d * 0.3 - 90 : (d * 0.3 + 20) * (1 + crew * 0.3) - 28;
      if (s < bs) { bs = s; best = b; task = 'raze'; plan = null; }
    }
    for (const b of L.repairFirst) {
      if (b.status !== 'active' || b.hp >= b.maxHp) continue;
      const crew = ctx.crew.get(b.id) || 0, d = Math.hypot(b.x - p.x, b.z - p.z);
      const s = (d * 0.3 + 20) * (1 + crew * 0.4) - 32;
      if (s < bs) { bs = s; best = b; task = 'repair'; plan = null; }
    }
  }
  if (plan) {
    const key = 'road' + plan.id, h = roadHead(plan);
    ctx.crew.set(key, (ctx.crew.get(key) || 0) + 1);
    go(p, 'pave', h.x + sim.rng.range(-2, 2), h.z + sim.rng.range(-2, 2), sim.rng.range(8, 12), 'work', 'laying the road the god drew', -100 - plan.id);
    return true;
  }
  if (!best) return false;
  ctx.crew.set(best.id, (ctx.crew.get(best.id) || 0) + 1);
  if (task) {
    const def = defOf(best), name = def.name.toLowerCase(), u = def.shape === 'ring' ? ringSpot(sim, best, p) : doorOf(best, p, 2);
    if (task === 'raze') { razeGo(sim, ctx, p, best, u); return true; }
    else go(p, 'repair', u.x, u.z, 10, 'work', `repairing the ${name}, as the god asked`, best.id);
    return true;
  }
  const def = defOf(best), need = siteNeed(best, res), name = def.name.toLowerCase();
  const stalled = siteStalled(best);
  if (need && (stalled || labourerOnly || sim.rng.chance(0.5))) {
    if (res[need] >= 1) {
      const s = storageFor(sim, best.x, best.z, 95);
      p.lk = need;
      if (s && Math.hypot(s.x - p.x, s.z - p.z) < 130) { const d = doorOf(s, p); return go(p, 'fetch', d.x, d.z, 1.5, 'work', `fetching ${need} for the ${name}`, best.id), true; }
      // far from any store: the materials come out by ox-cart and are unloaded on site
      const u = def.shape === 'ring' ? ringSpot(sim, best, p) : doorOf(best, p, 2.5);
      return go(p, 'unload', u.x, u.z, 4, 'work', `unloading ${need} at the ${name}`, best.id), true;
    }
    return gatherByHand(sim, p, need, best), true;
  }
  const s = def.shape === 'ring' ? ringSpot(sim, best, p) : def.shape ? doorOf(best, p) : spotIn(sim, best, -1.5);
  go(p, 'build', s.x, s.z, sim.rng.range(9, 13), 'work', best.data.up ? `rebuilding the ${name}` : `building the ${name}`, best.id);
  return true;
}
// ── the god's demolitions ──────────────────────────────────────────────────────────────────────────────────────
/** Hands a condemned building wants at once: a full crew for the god's word, not the whole city. */
export function razeCrew(b) { return Math.max(2, Math.min(6, Math.ceil((1 - fin(b.data.raze)) * razeWork(defOf(b)) / 14))); }
/**
 * Citizens tearing a building down or on their way to it. Counted from the people once per sim moment (derived from the
 * state, so a loaded run counts the same) and bumped as builders are sent.
 */
function razersOn(sim, ctx, b) {
  const t = sim.state.time.t;
  if (ctx.razeT !== t || !ctx.razers) {
    const m = ctx.razers || (ctx.razers = new Map());
    m.clear(); ctx.razeT = t;
    const ppl = sim.state.people;
    for (let i = 0; i < ppl.length; i++) { const q = ppl[i]; if (q.act === 'raze' && q.alive && q.civId === 0) m.set(q.ref, (m.get(q.ref) || 0) + 1); }
  }
  return ctx.razers.get(b.id) || 0;
}
function razeGo(sim, ctx, p, b, at) {
  const u = at || (defOf(b).shape === 'ring' ? ringSpot(sim, b, p) : doorOf(b, p, 2));
  razersOn(sim, ctx, b);
  ctx.razers.set(b.id, (ctx.razers.get(b.id) || 0) + 1);
  go(p, 'raze', u.x, u.z, sim.rng.range(8, 12), 'work', `tearing down the ${defOf(b).name.toLowerCase()}`, b.id);
  if (isNight(sim.state.time.dayPhase)) p.task += ' by torchlight';
  p.anim = 'run';
}
/** A builder (or, failing builders, any free hand) sent to a condemned building that is short of its crew. */
function razeThink(sim, ctx, p) {
  const L = lists(sim);
  if (!L.razing.length || p.age < 14) return false;
  let best = null, bd = 1e18;
  for (const b of L.razing) {
    const self = p.act === 'raze' && p.ref === b.id ? 1 : 0;
    if (b.status === 'burning' || razersOn(sim, ctx, b) - self >= razeCrew(b)) continue;
    const d = (b.x - p.x) ** 2 + (b.z - p.z) ** 2;
    if (d < bd) { bd = d; best = b; }
  }
  if (!best) return false;
  razeGo(sim, ctx, p, best);
  return true;
}
const BUSY = { raze: 1, douse: 1, fight: 1, flee: 1, swim: 1, rest: 1 };
/**
 * The god condemns a building: a crew drops what it is doing and goes at once, day or night — builders first, the
 * nearest of them, then free hands. Returns how many were sent.
 */
export function sendRazers(sim, b) {
  const st = sim.state, ctx = ctxOf(sim);
  if (!b || b.data.raze === undefined) return 0;
  NOW = st.time.t;
  const want = razeCrew(b) - razersOn(sim, ctx, b);
  if (want <= 0) return 0;
  const pick = (ok) => {
    const c = [];
    for (const q of st.people) {
      if (q.civId !== 0 || !q.alive || q.shape || q.out || q.urge || q.age < 14 || q.load >= 0.05 || BUSY[q.act] || !ok(q)) continue;
      c.push(q);
    }
    c.sort((a, q) => ((a.x - b.x) ** 2 + (a.z - b.z) ** 2) - ((q.x - b.x) ** 2 + (q.z - b.z) ** 2) || a.id - q.id);
    return c;
  };
  let n = 0;
  for (const pass of [(q) => q.role === 'builder', (q) => q.role === 'idle']) {
    for (const q of pick(pass)) {
      if (n >= want) return n;
      if (q.carry && (q.act === 'deliver' || q.act === 'fetch')) { credit(sim, q.carry.kind, q.carry.amount); q.carry = null; }
      razeGo(sim, ctx, q, b); n++;
    }
  }
  return n;
}
/** How much of a material is already being carried to a building site. */
function onTheWay(sim, b, kind) {
  const ppl = sim.state.people; let sum = 0;
  for (let i = 0; i < ppl.length; i++) { const q = ppl[i]; if (q.ref === b.id && q.act === 'deliver' && q.alive && q.carry && q.carry.kind === kind) sum += q.carry.amount; }
  return sum;
}
/**
 * Where on a ring wall a worker goes: the stretch of the ring nearest to them (a little either side), on dry ground.
 * (A random point of the whole ring had builders and carriers walking up to a whole diameter for every load: a ring of
 * 200 m took a month and more to raise, and the great walls were rarely finished.)
 */
function ringSpot(sim, b, p) {
  // the face of the wall on the worker's own side (the inner face for the town): wall work needs no crossing of it
  const side = p ? ringSide(b, p.x, p.z) : -1;
  const r = Math.max(4, (b.data.radius || 60) + side * faceOffset(b.type, side)), w = sim.state.world;
  let a0 = p ? Math.atan2(p.z - b.z, p.x - b.x) : sim.rng.range(0, 6.283);
  // a mender goes to the battered section nearest to hand (walls.js angles: x = sin a, z = cos a)
  const sec = b.status === 'active' && b.hp < b.maxHp ? nearestSection(b, p ? p.x : b.x, p ? p.z : b.z) : null;
  if (sec) a0 = Math.PI / 2 - sec.a;
  for (let i = 0; i < 5; i++) {
    const a = a0 + sim.rng.range(-0.5, 0.5) * (sec ? 0.4 * sec.w / r : 1 + i * 0.6), x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r;
    if (heightAt(w, x, z) > w.seaLevel + 0.4 || i === 4) return { x, z };
  }
  return { x: b.x + Math.cos(a0) * r, z: b.z + Math.sin(a0) * r };
}

function repairThink(sim, p) {
  const L = lists(sim);
  let best = null, bd = 400 * 400;
  for (const b of L.active) { if (b.status !== 'active' || b.hp >= b.maxHp * 0.92) continue; const d = (b.x - p.x) ** 2 + (b.z - p.z) ** 2; if (d < bd) { bd = d; best = b; } }
  if (!best) return false;
  const def = defOf(best), s = def.shape === 'ring' ? ringSpot(sim, best, p) : doorOf(best, p, 2);
  go(p, 'repair', s.x, s.z, 10, 'work', `repairing the ${def.name.toLowerCase()}`, best.id);
  return true;
}

function workThink(sim, ctx, p) {
  const st = sim.state, rng = sim.rng, L = lists(sim);
  const b = p.workId ? buildingById(sim, p.workId) : null;
  if (p.role === 'builder') {
    if (builderThink(sim, ctx, p, false)) return;
    if (repairThink(sim, p)) return;
    return labourThink(sim, ctx, p);
  }
  if (p.role === 'leader') {
    const spots = L.sites.length && rng.chance(0.5) ? L.sites : L.active;
    const tb = spots.length ? spots[(rng.next() * spots.length) | 0] : null;
    if (tb && !defOf(tb).shape && !tb.data.out && Math.hypot(tb.x - p.x, tb.z - p.z) < 300) { const d = doorOf(tb, p, 2); return go(p, 'idle', d.x, d.z, rng.range(6, 12), 'idle', tb.progress < 1 ? 'inspecting the works' : `visiting the ${defOf(tb).name.toLowerCase()}`); }
    const c = centreOf(sim); return go(p, 'idle', c.x + rng.range(-8, 8), c.z + rng.range(-8, 8), rng.range(6, 12), 'idle', 'holding council by the hearth');
  }
  if (p.role === 'soldier') {
    const wall = currentWall(sim), c = st.civ.center;
    if (b && b.type === 'watchtower' && b.status === 'active') { const d = doorOf(b, p); return go(p, 'guard', d.x, d.z, rng.range(14, 22), 'idle', 'keeping watch from the tower', b.id); }
    if (rng.chance(0.3) && b && b.status === 'active') { const s = spotIn(sim, b, -3); return go(p, 'guard', s.x, s.z, rng.range(8, 14), 'fight', 'drilling with spear and shield', b.id); }
    const a = rng.range(0, 6.283), r = wall && wall.progress >= 1 ? wall.data.radius - 3 : townRadius(sim) + 8;
    return go(p, 'guard', c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, rng.range(8, 15), 'idle', wall && wall.progress >= 1 ? 'patrolling the wall' : 'patrolling the bounds');
  }
  if (!b || b.status === 'ruin' || b.progress < 1) return labourThink(sim, ctx, p);
  const def = defOf(b), name = def.name.toLowerCase(), dur = rng.range(9, 14);
  switch (p.role) {
    case 'forager': {
      let n = null, bd = 70 * 70;
      for (const q of nodesOfKind(sim, 'berries')) { if (q.amount <= 1) continue; const d = (q.x - b.x) ** 2 + (q.z - b.z) ** 2; if (d < bd && rng.chance(0.6)) { bd = d; n = q; } }
      if (n) return go(p, 'work', n.x + rng.range(-3, 3), n.z + rng.range(-3, 3), dur, 'work', 'gathering berries', n.id);
      const [dx, dz] = rng.disc(34);
      const x = b.x + dx, z = b.z + dz;
      if (heightAt(st.world, x, z) < st.world.seaLevel + 0.3) return go(p, 'work', b.x + dx * 0.1, b.z + dz * 0.1, dur, 'work', 'drying roots on the racks');
      return go(p, 'work', x, z, dur, 'work', rng.chance(0.5) ? 'digging roots and wild onions' : 'setting snares for hares');
    }
    case 'farmer': {
      const s = spotIn(sim, b);
      if (b.type !== 'farm') return go(p, 'work', s.x, s.z, dur, 'work', `working at the ${name}`);
      if ((b.data.stock || 0) > 0.5) return go(p, 'reap', s.x, s.z, 4, 'work', 'reaping the barley', b.id);
      const g = b.data.growth || 0;
      return go(p, 'work', s.x, s.z, dur, 'work', g < 0.15 ? 'ploughing and sowing' : g < 0.75 ? 'hoeing between the rows' : 'guarding the ripening grain');
    }
    case 'herder': { const s = spotIn(sim, b, -4); return go(p, 'work', s.x, s.z, dur, rng.chance(0.5) ? 'idle' : 'work', 'watching the flock'); }
    case 'fisher': {
      if (def.cat === 'travel' && def.role !== 'fisher') break;
      const fx = Math.sin(b.rot), fz = Math.cos(b.rot), lat = rng.range(-9, 9);
      let x = b.x + fz * lat, z = b.z - fx * lat;
      for (let k = 0; k < 14; k++) { const nx = x + fx * 2, nz = z + fz * 2; if (st.world.seaLevel - heightAt(st.world, nx, nz) > 0.5) break; x = nx; z = nz; }
      return go(p, 'work', x, z, dur, 'work', rng.chance(0.5) ? 'casting nets in the shallows' : 'mending nets and gutting the catch');
    }
    case 'woodcutter': {
      const t = nearestTree(sim, b.x + rng.range(-30, 30), b.z + rng.range(-30, 30), 150, (tr) => tr.state === 0 && tr.scale > 0.5);
      if (t) return go(p, 'work', t.x + rng.range(-1.2, 1.2), t.z + rng.range(-1.2, 1.2), dur, 'work', `felling ${t.kind === 'olive' ? 'an' : 'a'} ${t.kind}`, -1);
      const d = doorOf(b, p, 2); return go(p, 'work', d.x, d.z, dur, 'work', 'sawing the last of the timber', -2);
    }
    case 'miner': { const s = spotIn(sim, b, 0); return go(p, 'work', s.x, s.z, dur, 'work', b.type === 'mine' ? 'hauling ore from the adit' : b.type === 'marble_quarry' ? 'sawing marble blocks' : 'cutting stone'); }
    case 'crafter': { const d = doorOf(b, p); return go(p, 'work', d.x, d.z, dur, 'work', b.type === 'smithy' ? 'working the forge' : 'throwing pots at the wheel'); }
    case 'scholar': { const s = def.w > 18 ? spotIn(sim, b, 3) : doorOf(b, p, 2); return go(p, 'work', s.x, s.z, dur, rng.chance(0.5) ? 'sit' : 'idle', b.type === 'stone_circle' ? 'marking the sunrise against the stones' : b.type === 'great_library' ? 'copying scrolls' : b.type === 'academy' ? 'arguing philosophy' : 'measuring the shadow of the gnomon'); }
    case 'priest': { const d = doorOf(b, p, 1.5); return go(p, 'work', d.x, d.z, dur, b.type === 'healer' ? 'work' : 'pray', b.type === 'healer' ? 'tending the sick' : 'making offerings at the altar'); }
    case 'mage': { const d = doorOf(b, p, 1.5); return go(p, 'work', d.x, d.z, dur, rng.chance(0.6) ? 'pray' : 'work', b.type === 'aether_well' ? 'drawing aether from the vein' : 'weaving starlight'); }
    case 'trader': break;
    default: { const d = doorOf(b, p); return go(p, 'work', d.x, d.z, dur, 'work', `working at the ${name}`); }
  }
  // traders (and the crews of harbours, shipyards, sky docks): carry goods between the market and the storehouses / quays / gates
  const dests = L.storages.concat(L.byType.get('harbor') || [], L.byType.get('shipyard') || [], L.byType.get('market') || []).filter((o) => o !== b && o.status === 'active' && Math.hypot(o.x - b.x, o.z - b.z) < 420);
  if (p.act !== 'trade' && dests.length) {
    const o = dests[(rng.next() * dests.length) | 0], d = doorOf(o, p, 2);
    p.carry = { kind: rng.pick(['food', 'wood', 'stone']), amount: 4 };
    return go(p, 'trade', d.x, d.z, 4, 'work', `taking goods to the ${defOf(o).name.toLowerCase()}`, o.id);
  }
  const d = doorOf(b, p, 2);
  go(p, 'tradeHome', d.x, d.z, rng.range(6, 10), 'idle', b.type === 'market' ? 'haggling in the agora' : `trading at the ${name}`, b.id);
}
/**
 * The god has just asked for something (a plan, a repair, a road, a building torn down): builders whiling the time away
 * look up and go to it at once, rather than when their idle errand ends.
 */
export function rouseBuilders(sim) {
  const st = sim.state, ctx = ctxOf(sim);
  if (isNight(st.time.dayPhase) || st.time.dayPhase >= PH_EVENING) return 0;
  NOW = st.time.t;
  let n = 0;
  for (const p of st.people) {
    if (p.civId !== 0 || !p.alive || p.role !== 'builder' || p.act !== 'idle' || p.urge || p.out || p.shape) continue;
    think(sim, ctx, p); n++;
  }
  return n;
}
/** Unassigned adults: gather what the council says is short, carry for the builders, or loiter. */
function labourThink(sim, ctx, p) {
  const st = sim.state, rng = sim.rng;
  const need = ctx.handNeed;
  if (need === 'food' || (need && rng.chance(0.75))) return gatherByHand(sim, p, need, null);
  if (builderThink(sim, ctx, p, true)) return;
  if (need) return gatherByHand(sim, p, need, null);
  leisure(sim, p);
}
/** Nothing pressing: keep house, or stroll to one of the town's public places and pass the time there. */
function leisure(sim, p) {
  const st = sim.state, rng = sim.rng, L = lists(sim);
  const home = p.homeId ? buildingById(sim, p.homeId) : null, roll = rng.next();
  if (home && roll < 0.3 && Math.hypot(home.x - p.x, home.z - p.z) < 160) {
    const d = doorOf(home, p, 2.5), k = rng.next();
    return go(p, 'idle', d.x, d.z, rng.range(10, 20), k < 0.4 ? 'work' : k < 0.75 ? 'sit' : 'idle', k < 0.4 ? 'keeping house: grinding, mending, sweeping' : k < 0.75 ? 'sitting at the door' : 'talking with the neighbours');
  }
  for (let tries = 0; tries < 3 && L.social.length; tries++) {
    const b = L.social[(rng.next() * L.social.length) | 0];
    if (Math.hypot(b.x - p.x, b.z - p.z) > 170) continue;
    const def = defOf(b), s = SOCIAL[b.type], a = rng.range(0, 6.283), r = Math.max(def.w, def.d) * 0.5 + rng.range(1.5, 6);
    let x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r;
    if (heightAt(st.world, x, z) < st.world.seaLevel + 0.2) { x = b.x; z = b.z; }
    const pray = !s && rng.chance(0.6);
    return go(p, 'idle', x, z, rng.range(9, 18), s ? s[1] : pray ? 'pray' : 'idle', s ? s[0] : pray ? `leaving an offering at the ${def.name.toLowerCase()}` : `lingering by the ${def.name.toLowerCase()}`, b.id);
  }
  const c = centreOf(sim), a = rng.range(0, 6.283), r = rng.range(5, 16);
  go(p, 'idle', c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, rng.range(8, 16), rng.chance(0.4) ? 'sit' : 'idle', st.civ.age >= 2 ? 'idling in the square' : 'idling by the hearth');
}
function childThink(sim, p) {
  const rng = sim.rng, home = p.homeId ? buildingById(sim, p.homeId) : null;
  const c = home && rng.chance(0.6) ? home : centreOf(sim);
  const [dx, dz] = rng.disc(p.age < 5 ? 6 : 16);
  const r = rng.next();
  go(p, 'play', c.x + dx + (c === home ? Math.sin(home.rot) * 6 : 0), c.z + dz + (c === home ? Math.cos(home.rot) * 6 : 0), rng.range(5, 11), r < 0.35 ? 'cheer' : r < 0.6 ? 'sit' : 'idle', p.age < 5 ? 'toddling after the hens' : r < 0.35 ? 'playing at heroes and monsters' : 'playing knucklebones');
  if (r > 0.75 && p.age > 6) p.anim = 'run';
}
function outpostThink(sim, p) {
  const st = sim.state, rng = sim.rng, ph = st.time.dayPhase;
  const home = p.homeId ? buildingById(sim, p.homeId) : null;
  const hx = home ? home.x : p.x, hz = home ? home.z : p.z;
  if (isNight(ph)) { const left = (((PH_WAKE - ph + 1) % 1) * DAY) + hf(p, 9) * 7; return goUntil(sim, p, 'sleep', hx, hz, left, 'sleep', 'asleep in the colony'); }
  if (ph >= PH_EVENING) return goUntil(sim, p, 'rest', hx + rng.range(-6, 6), hz + rng.range(-6, 6), Math.max(4, (PH_NIGHT - ph) * DAY), 'sit', 'watching the sea at dusk');
  const [dx, dz] = rng.disc(28);
  let x = hx + dx, z = hz + dz;
  if (heightAt(st.world, x, z) < st.world.seaLevel + 0.2) { x = hx + dx * 0.2; z = hz + dz * 0.2; }
  go(p, 'colony', x, z, rng.range(9, 14), 'work', rng.chance(0.5) ? 'fishing off the rocks' : 'tending the colony gardens');
}

function think(sim, ctx, p) {
  const st = sim.state, ph = st.time.dayPhase;
  if (p.out) return outpostThink(sim, p);
  if (p.load >= 0.05) return haul(sim, p);
  p.carry = null;
  if (!isNight(ph) && (p.health < 28 || (p.sick > 0 && (p.health < 60 || hf(p, 51 + st.time.day) < 0.4)))) {
    const L = lists(sim), heal = (L.byType.get('healer') || []).find((b) => b.status === 'active');
    const tb = heal || (p.homeId ? buildingById(sim, p.homeId) : null);
    if (tb) { const d = doorOf(tb, p); return go(p, 'rest', d.x, d.z, 20, 'sit', heal ? 'lying in the house of healing' : 'resting, feverish'); }
    return stay(sim, p, 'rest', 15, 'sit', 'resting, too weak to work');
  }
  // a building the god condemned keeps its crew at work into the evening and through the night
  if ((ph >= PH_EVENING || isNight(ph)) && p.role === 'builder' && p.act === 'raze' && razeThink(sim, ctx, p)) return;
  if (isNight(ph)) return sleep(sim, p);
  if (p.age < 14) return childThink(sim, p);
  // the day's last errand by hand (out to the woods and back with a load) is not begun when it would run into the dark
  if (ph >= PH_EVENING || (p.role === 'idle' && ph >= PH_EVENING - 0.06)) return evening(sim, p);
  workThink(sim, ctx, p);
}

// ── consequences ──────────────────────────────────────────────────────────────────────────────────────────────
function finishAct(sim, ctx, p) {
  const st = sim.state, res = st.civ.res, rng = sim.rng;
  const b = p.ref > 0 ? buildingById(sim, p.ref) : null;
  switch (p.act) {
    case 'work': {
      const wb = p.workId ? buildingById(sim, p.workId) : null;
      if (!wb || wb.progress < 1 || wb.status === 'ruin') break;
      const def = defOf(wb), v = vigour(p) * (p.ref === -2 ? 0.4 : 1);
      const secs = Math.max(p.dur, Math.min(p.dur + 45, st.time.t - fin(p.t0, st.time.t)));   // on duty since setting out
      if (wb.type === 'farm') {
        const m = outputMult(sim, 'food', 'farmer', wb) * v;
        if ((wb.data.stock || 0) < 1) {
          wb.data.growth = fin(wb.data.growth) + (secs * m) / (WORK_SECS * def.jobs * FARM_CYCLE);
          if (wb.data.growth >= 1) { wb.data.growth = 0; wb.data.stock = fin(wb.data.stock) + def.out.food * def.jobs * FARM_CYCLE; sim.events.emit('building:changed', { b: wb }); }
        }
        break;
      }
      if (!def.out) break;
      for (const k in def.out) {
        const amt = (def.out[k] * secs / WORK_SECS) * outputMult(sim, k, p.role, wb) * v;
        if (PHYSICAL[k]) { if (p.lk !== k) { if (p.load > 0) credit(sim, p.lk, p.load); p.load = 0; p.lk = k; } p.load += amt; } else credit(sim, k, amt);
      }
      if (p.role === 'woodcutter' && p.ref === -1 && rng.chance(0.3)) { const t = nearestTree(sim, p.x, p.z, 4, (tr) => tr.state === 0); if (t) fellTree(sim, t); }
      if (p.role === 'forager' && p.ref > 0) depleteNode(sim, p.ref, 0.6);
      if (p.load > 0 && p.load < carryCap(sim) * 0.9) { p.keep = 1; }
      break;
    }
    case 'reap': {
      if (b && b.type === 'farm' && (b.data.stock || 0) > 0) { const take = Math.min(b.data.stock, carryCap(sim) * 1.5); b.data.stock -= take; p.load = take; p.lk = 'food'; }
      break;
    }
    case 'unload': {
      if (!b || b.progress >= 1 || !b.data.need) break;
      const k = p.lk, take = Math.min(carryCap(sim) * 2, b.data.need[k] || 0, res[k] || 0);
      if (take > 0) { res[k] -= take; deliverTo(sim, b, k, take); }
      break;
    }
    case 'gather': {
      const amt = (HAND[p.lk] || 1) * ((p.dur + (p.trek || 0) * 2 * 0.8 / WALK) / WORK_SECS) * outputMult(sim, p.lk, 'idle', null) * vigour(p);
      p.trek = 0;
      if (p.lk === 'wood' && rng.chance(0.25)) { const t = nearestTree(sim, p.x, p.z, 4, (tr) => tr.state === 0); if (t) fellTree(sim, t); }
      const nodeId = p.lk !== 'wood' && p.lk !== 'food' ? p.ref : 0;
      const site = b && b.progress < 1 ? b : null;
      if (site && site.data.need && site.data.need[p.lk] > 0) { // gathered for a building site: take it straight there
        p.carry = { kind: p.lk, amount: amt };
        const s = defOf(site).shape === 'ring' ? ringSpot(sim, site, p) : doorOf(site, p, 2);
        return go(p, 'deliver', s.x, s.z, 1.5, 'work', `carrying ${p.lk} to the ${defOf(site).name.toLowerCase()}`, site.id);
      }
      if (nodeId) depleteNode(sim, nodeId, amt);
      p.load += amt;
      break;
    }
    case 'haul': credit(sim, p.lk, p.load); p.load = 0; p.carry = null; break;
    case 'fetch': {
      if (!b || b.progress >= 1 || !b.data.need) break;
      const k = p.lk, want = Math.min(carryCap(sim), (b.data.need[k] || 0) - onTheWay(sim, b, k), res[k] || 0);   // never draw more than is still wanted
      if (want >= 0.5) {
        res[k] -= want; p.carry = { kind: k, amount: want };
        const s = defOf(b).shape === 'ring' ? ringSpot(sim, b, p) : doorOf(b, p, 2);
        return go(p, 'deliver', s.x, s.z, 1.5, 'work', `carrying ${k} to the ${defOf(b).name.toLowerCase()}`, b.id);
      }
      break;
    }
    case 'deliver': {
      if (p.carry) {
        const left = b && b.progress < 1 ? deliverTo(sim, b, p.carry.kind, p.carry.amount) : p.carry.amount;
        if (left > 0.01) credit(sim, p.carry.kind, left);
        p.carry = null;
        if (b && b.progress < 1 && p.role === 'builder' && !siteStalled(b) && !isNight(st.time.dayPhase)) { const s = defOf(b).shape ? { x: p.x, z: p.z } : spotIn(sim, b, -1.5); return go(p, 'build', s.x, s.z, rng.range(8, 12), 'work', `building the ${defOf(b).name.toLowerCase()}`, b.id); }
      }
      break;
    }
    case 'build': if (b && b.progress < 1) addLabour(sim, b, p.dur * modOf(st, 'work') * vigour(p) * (1 + 0.06 * st.civ.age)); break;
    case 'pave': if (p.ref <= -100) paveLabour(sim, -100 - p.ref, p.dur * 0.7 * modOf(st, 'work') * vigour(p)); break;
    case 'raze': if (b && b.data.raze !== undefined) razeLabour(sim, b, p.dur * modOf(st, 'work') * vigour(p) * (1 + 0.06 * st.civ.age)); break;
    case 'repair': {
      if (b && b.status === 'active' && b.hp < b.maxHp) {
        const k = res.stone >= 1 && defOf(b).cost.stone ? 'stone' : res.wood >= 1 ? 'wood' : null;
        if (k) res[k] -= 1;
        const hp0 = b.hp;
        b.hp = Math.min(b.maxHp, b.hp + b.maxHp * (k ? 0.07 : 0.03) * (b.data.repairFirst ? 1.6 : 1) + 12);
        if (b.data.breaches) wallMend(b, p.x, p.z, b.hp - hp0);     // the battered section of a ring wall is built up again
        if (b.hp >= b.maxHp) { b.data.shift = 0; sim.events.emit('building:changed', { b }); }
      }
      break;
    }
    case 'trade': { p.carry = null; break; }
    case 'tradeHome': {
      // a completed round: goods exchanged, news heard
      const wb = p.workId ? buildingById(sim, p.workId) : null;
      if (!wb || wb.status !== 'active') break;
      const L = lists(sim), sea = (L.byType.get('harbor') || []).length + (L.byType.get('shipyard') || []).length > 0;
      const m = modOf(st, 'trade') * modOf(st, 'work') * bonusOf(st, 'travel') * (sea ? 1.4 : 1) * (1 + 0.25 * st.civ.age) * (wb.blessedUntil > st.time.t ? 1.5 : 1) * vigour(p);
      const kinds = st.civ.age >= 3 ? ['food', 'wood', 'stone', 'metal', 'marble'] : st.civ.age >= 2 ? ['food', 'wood', 'stone', 'metal'] : ['food', 'wood', 'stone'];
      let low = kinds[0];
      for (const k of kinds) if (res[k] < res[low]) low = k;
      credit(sim, low, 3 * m);
      credit(sim, 'knowledge', 0.12 * m);
      const d = defOf(wb).out; if (d) for (const k in d) credit(sim, k, (d[k] * 20 / WORK_SECS) * outputMult(sim, k, p.role, wb));
      break;
    }
    case 'colony': credit(sim, 'food', (4 * p.dur / WORK_SECS) * outputMult(sim, 'food', 'fisher', null)); break;
    default: break;
  }
  if (p.keep) { // keep working until there is a proper load to carry
    p.keep = 0;
    const ph = st.time.dayPhase;
    if (!isNight(ph) && ph < PH_EVENING) { const load = p.load; p.load = 0; think(sim, ctx, p); p.load = load; return; }
  }
  think(sim, ctx, p);
}
function depleteNode(sim, id, amt) {
  const nodes = sim.state.world.nodes;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]; if (n.id !== id) continue;
    if (n.amount > 1e8) return;
    n.amount -= amt;
    if (n.amount <= 0) { if (n.kind === 'berries') n.amount = 0; else { nodes.splice(i, 1); sim.events.emit('world:nodesChanged', {}); } }
    return;
  }
}

// ── urges, danger, vitals ─────────────────────────────────────────────────────────────────────────────────────
function obeyUrge(sim, ctx, p, dt) {
  const st = sim.state, u = p.urge, t = st.time.t;
  if (p.uk !== u.until + (u.x || 0)) { // a new urge: work out where it sends us
    p.uk = u.until + (u.x || 0);
    // a moment's prayer, cheer or dread on the spot only INTERRUPTS the errand in hand: it is taken up again afterwards
    const here = u.kind === 'cower' || ((u.kind === 'pray' || u.kind === 'cheer' || u.kind === 'mourn') && !Number.isFinite(u.x));
    if (here && p.act && p.act !== 'flee' && p.act !== 'swim' && u.until - t < 40) { if (!p.hold) { p.hold = 1; p.hu = t; } }
    else p.hold = 0;
  }
  if (p.hold) {
    p.speed = 0;
    if (u.kind === 'pray') { p.anim = 'pray'; p.task = 'praying'; } else if (u.kind === 'cheer') { p.anim = 'cheer'; p.task = 'cheering'; }
    else if (u.kind === 'mourn') { p.anim = 'mourn'; p.task = 'mourning'; } else { p.anim = 'cower'; p.task = 'cowering in dread'; }
    return true;
  }
  if (p.un !== p.uk) { // (first tick of an urge that takes over entirely)
    p.un = p.uk; p.act = ''; p.ph = 0; p.stuck = 0; p.bd = 1e9; p.av = 0;
    const ang = hf(p, 21) * 6.283, rad = 2 + hf(p, 22) * 9;
    if (u.kind === 'flee') {
      const fx = Number.isFinite(u.x) ? u.x : p.x - Math.sin(p.heading), fz = Number.isFinite(u.z) ? u.z : p.z - Math.cos(p.heading);
      let dx = p.x - fx, dz = p.z - fz; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      p.tx = p.x + dx * 70 + Math.cos(ang) * 8; p.tz = p.z + dz * 70 + Math.sin(ang) * 8;
      if (heightAt(st.world, p.tx, p.tz) < st.world.seaLevel) { const c = centreOf(sim); p.tx = c.x + Math.cos(ang) * 12; p.tz = c.z + Math.sin(ang) * 12; }
    } else if (u.kind === 'riot') { const c = centreOf(sim); p.tx = c.x + Math.cos(ang) * (8 + rad * 2); p.tz = c.z + Math.sin(ang) * (8 + rad * 2); }
    else if (u.kind === 'cower' || (u.kind === 'muster' && p.role !== 'soldier')) { p.tx = p.x; p.tz = p.z; }
    else if (Number.isFinite(u.x) && Number.isFinite(u.z)) { p.tx = u.x + Math.cos(ang) * rad; p.tz = u.z + Math.sin(ang) * rad; }
    else { p.tx = p.x; p.tz = p.z; }
    p.carry = null;
  }
  if (u.kind === 'muster' && p.role !== 'soldier') return false;   // not for us: carry on as usual
  const run = u.kind === 'flee' || u.kind === 'riot' || u.kind === 'muster' || u.kind === 'gather';
  if (u.kind !== 'cower' && !stepMove(sim, ctx, p, dt, run ? RUN * (p.age < 12 || p.age > 60 ? 0.75 : 1) : WALK, 2)) {
    if (p.stuck > 6) { p.tx = p.x; p.tz = p.z; }
    p.anim = run ? 'run' : 'walk';
    p.task = u.kind === 'flee' ? 'fleeing in terror' : u.kind === 'riot' ? 'rioting' : u.kind === 'muster' ? 'rallying to the muster' : u.kind === 'pray' ? 'hurrying to pray' : u.kind === 'mourn' ? 'going to mourn' : u.kind === 'cheer' ? 'running to celebrate' : 'answering the summons';
    return true;
  }
  p.speed = 0;
  if (Number.isFinite(u.x) && u.kind !== 'flee' && u.kind !== 'cower') { const dx = u.x - p.x, dz = u.z - p.z; if (dx * dx + dz * dz > 1) p.heading = Math.atan2(dx, dz); }
  switch (u.kind) {
    case 'pray': p.anim = 'pray'; p.task = 'praying'; break;
    case 'cheer': p.anim = 'cheer'; p.task = 'cheering'; break;
    case 'cower': p.anim = 'cower'; p.task = 'cowering in dread'; break;
    case 'mourn': p.anim = 'mourn'; p.task = 'mourning'; break;
    case 'flee': p.anim = 'cower'; p.task = 'hiding'; break;
    case 'riot': p.anim = 'fight'; p.task = 'rioting'; if (((t * 0.2 + p.id) | 0) % 3 === 0) p.un = -1; break;
    case 'muster': p.anim = 'idle'; p.task = 'standing in the battle line'; break;
    default: p.anim = 'idle'; p.task = 'gathered, waiting';
  }
  return true;
}

function nearestDanger(ctx, p, r) {
  const dg = ctx.danger; let best = null, bd = r * r;
  for (let i = 0; i < dg.length; i++) { if (dg[i].dread) continue; const e = dg[i].e, dx = e.x - p.x, dz = e.z - p.z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = dg[i]; } }
  return best;
}
/** The danger a bystander should run from: anything whose reach (plus a margin — a wide one for a Titan) covers them. */
function threatNear(ctx, p) {
  const dg = ctx.danger; let best = null, bd = 1e9;
  for (let i = 0; i < dg.length; i++) { const it = dg[i], e = it.e, d = Math.hypot(e.x - p.x, e.z - p.z) - it.r - (it.dread ? 110 : 0); if (d < 27 && d < bd) { bd = d; best = it; } }
  return best;
}
const FLEE_TURNS = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.75, -1.75];
function fleeFrom(sim, p, x, z, why, reach = 0) {
  const c = centreOf(sim);
  let dx = p.x - x, dz = p.z - z; const d = Math.hypot(dx, dz) || 1;
  // run for the hearth if that leads away from the danger, else straight away
  const hx = c.x - p.x, hz = c.z - p.z, hd = Math.hypot(hx, hz) || 1;
  let tx, tz;
  if (hd > 12 && (hx * dx + hz * dz) / (hd * d) > -0.2 && Math.hypot(c.x - x, c.z - z) > reach + 45) { tx = c.x + (hf(p, 31) - 0.5) * 14; tz = c.z + (hf(p, 32) - 0.5) * 14; }
  else {
    // straight away — or as nearly so as the land allows: a river or the sea at their back turns them along the bank
    const run = 55 + reach, w = sim.state.world, sea = w.seaLevel + 0.3, a0 = Math.atan2(dz, dx);
    tx = p.x + (dx / d) * run; tz = p.z + (dz / d) * run;
    for (const da of FLEE_TURNS) {
      const a = a0 + da, ex = p.x + Math.cos(a) * run, ez = p.z + Math.sin(a) * run;
      if (heightAt(w, ex, ez) > sea && heightAt(w, p.x + Math.cos(a) * run * 0.5, p.z + Math.sin(a) * run * 0.5) > sea && walkCost(sim, ex, ez) < Infinity) { tx = ex; tz = ez; break; }
    }
  }
  p.carry = null;
  go(p, 'flee', tx, tz, reach > 30 ? 10 : 4, 'cower', why);
  p.anim = 'run';
}
function swimThink(sim, p) {
  // look for the nearest ground we can stand on
  const w = sim.state.world, sea = w.seaLevel;
  for (let r = 10; r <= 240; r += r < 60 ? 10 : 30) for (let k = 0; k < 12; k++) {
    const a = k * 0.5236 + r * 0.07, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
    if (heightAt(w, x, z) > sea - 0.3) { go(p, 'swim', x, z, 2, 'idle', 'swimming for the shore'); p.anim = 'walk'; return; }
  }
  const c = sim.state.civ.center; go(p, 'swim', c.x, c.z, 2, 'idle', 'swimming, far from land'); p.anim = 'walk';
}

function vitals(sim, ctx, p, dts) {
  const st = sim.state, w = st.world;
  // children shoot up a year a day; grown mortals age a year in three days (a full life is about 170 days)
  const grown = p.age >= 16;
  p.age += (grown ? ADULT_AGEING : 1) * dts / DAY;
  if (p.role === 'child' && p.age >= 14) { p.role = 'idle'; }
  // hunger follows how well the city is fed
  const fed = ctx.fed;
  p.hunger = Math.max(0, Math.min(100, p.hunger + dts * (fed >= 1 ? (p.hunger > 12 ? -70 / DAY : 0) : ((1 - fed) * 42 - fed * 10) / DAY)));
  if (p.hunger >= 99.5) { damagePerson(sim, p, dts * (20 + 28 * hf(p, 77)) / DAY, 'starvation'); if (!p.alive) return; }   // some last longer than others
  else if (p.hunger < 65 && p.health < 100 && !(p.sick > 0)) p.health = Math.min(100, p.health + dts * (11 / DAY) * ctx.healRate);
  if (p.age > 56) {
    const perDay = Math.min(0.5, ((p.age - 56) / 22) * 0.2) * ADULT_AGEING;
    if (sim.rng.chance(perDay * dts / DAY)) { killPerson(sim, p, 'age'); return; }
  }
  const depth = onBridge(ctx, p.x, p.z) ? 0 : w.seaLevel - heightAt(w, p.x, p.z);   // a bridge's deck is dry
  if (p.burning > 0) {
    if (depth > 0.3) p.burning = 0;
    else {
      damagePerson(sim, p, dts * 5, 'fire'); if (!p.alive) return;
      p.burning = Math.max(0, p.burning - dts * (1 + (st.weather.rain || 0) * 3));
      if (p.act !== 'flee' && !p.urge) { const a = sim.rng.range(0, 6.283); go(p, 'flee', p.x + Math.cos(a) * 25, p.z + Math.sin(a) * 25, 1, 'cower', 'on fire!'); p.anim = 'run'; }
    }
  }
  if (depth > WADE) {
    if (depth > 1.6) { damagePerson(sim, p, dts * 2.2, 'drowning'); if (!p.alive) return; }
    if (p.act !== 'swim') swimThink(sim, p);
    return;
  }
  if (ctx.danger.length && p.act !== 'flee' && !p.urge) {
    const dg = threatNear(ctx, p);          // soldiers stand, except before what no spear can answer
    if (dg && (dg.dread || (p.act !== 'fight' && p.role !== 'soldier'))) fleeFrom(sim, p, dg.e.x, dg.e.z, dg.dread ? 'fleeing the Titan' : dg.kind === 'fauna' ? 'fleeing a wild beast' : dg.kind === 'creature' ? 'fleeing a monster' : 'fleeing the raiders', dg.r);
  }
  // fires: able adults nearby drop what they are doing and fight the flames
  if (ctx.fires.length && p.age >= 14 && p.act !== 'douse' && p.act !== 'flee' && p.act !== 'fight' && p.act !== 'sleep' && !p.urge) {
    for (let i = 0; i < ctx.fires.length; i++) {
      const b = ctx.fires[i], dx = b.x - p.x, dz = b.z - p.z;
      if (dx * dx + dz * dz < 70 * 70 && (ctx.fireCrew.get(b.id) || 0) < 8) {
        ctx.fireCrew.set(b.id, (ctx.fireCrew.get(b.id) || 0) + 1);
        const d = doorOf(b, p, 3); p.carry = null;
        go(p, 'douse', d.x, d.z, 8, 'work', `fighting the fire at the ${defOf(b).name.toLowerCase()}`, b.id); p.anim = 'run';
        break;
      }
    }
  }
}

// ── soldiers ──────────────────────────────────────────────────────────────────────────────────────────────────
/** Refresh the list of hostile things near the city (once a second). */
export function scanDanger(sim) {
  const st = sim.state, ctx = ctxOf(sim), c = st.civ.center, dg = ctx.danger;
  dg.length = 0;
  const R = townRadius(sim) + 380, R2 = R * R;
  const ppl = st.people;
  for (let i = 0; i < ppl.length; i++) { const e = ppl[i]; if (e.civId >= 1 && e.alive && (e.x - c.x) ** 2 + (e.z - c.z) ** 2 < R2 && isHostileToCiv(sim, e)) dg.push({ e, kind: 'person', r: 3, dread: false }); }
  for (const e of st.creatures) {
    if (!e.alive || e.stance !== 'ravage') continue;
    const cd = CREATURE_BY_ID[e.type], dread = !!(cd && cd.titan), d2 = (e.x - c.x) ** 2 + (e.z - c.z) ** 2;
    if (d2 >= (dread ? (R + 800) * (R + 800) : R2)) continue;     // a Titan's thrown mountainsides reach a kilometre
    dg.push({ e, kind: 'creature', r: fin(cd && cd.range, 3), dread });
  }
  for (const e of st.fauna) { if (!e.alive || e.penId != null) continue; const fd = FAUNA_BY_ID[e.type]; if (fd && fd.predator && (e.x - c.x) ** 2 + (e.z - c.z) ** 2 < R2) dg.push({ e, kind: 'fauna', r: 3, dread: false }); }
  let foes = 0; for (let i = 0; i < dg.length; i++) if (dg[i].kind !== 'fauna') foes++;
  st.civ.flags.threat = foes;                // raiders and monsters in sight (wolves do not make a war)
}
function strike(sim, p, dg) {
  const st = sim.state, e = dg.e;
  const dmg = (9 + 5 * st.civ.age) * modOf(st, 'defense') * (p.hero ? 2 : 1) * vigour(p);
  if (dg.kind === 'person') {
    damagePerson(sim, e, dmg, 'battle');     // the foe's answering blow is struck by whoever drives the foe (the living world)
  } else if (dg.kind === 'creature') {
    if (sim.api.damageCreature) sim.api.damageCreature(e, dmg, 'soldiers', {});
    else { e.hp -= dmg; if (e.hp <= 0) { if (sim.api.killCreature) sim.api.killCreature(e, 'soldiers', {}); else { e.alive = false; e.deadT = st.time.t; e.anim = 'die'; } } }
  } else {
    const fd = FAUNA_BY_ID[e.type] || {};
    e.hp -= dmg;
    if (e.hp <= 0) { if (sim.api.killFauna) sim.api.killFauna(e, 'hunted'); else { e.alive = false; e.deadT = st.time.t; e.anim = 'dead'; } credit(sim, 'food', fd.food || 5); }
    else if (sim.rng.chance(0.5)) damagePerson(sim, p, (fd.dmg || 8) * 0.3, 'beast');
  }
}
function soldierTick(sim, ctx, p, dt, reach = 190) {
  // returns true while the soldier is engaged (a child the god marked is never sent to fight, whatever the council said)
  if (p.hero && !(p.age >= 16)) { if (p.act === 'fight') { p.act = ''; p.ph = 1; p.until = 0; } return false; }
  if (p.act !== 'fight') {
    if (!ctx.danger.length || (p.vt2 || 0) > sim.state.time.t) return false;
    p.vt2 = sim.state.time.t + 1;
    const dg = nearestDanger(ctx, p, reach);
    if (!dg) return false;
    p.act = 'fight'; p.ph = 0; p.stuck = 0; p.bd = 1e9; p.av = 0; p.carry = null; p.until = 0; p.ref = dg.e.id; p.fk = dg.kind;
  }
  let dg = null;
  for (let i = 0; i < ctx.danger.length; i++) if (ctx.danger[i].e.id === p.ref && ctx.danger[i].kind === p.fk) { dg = ctx.danger[i]; break; }
  if (!dg || !dg.e.alive) { p.act = ''; p.ph = 1; p.until = 0; return false; }
  if (p.health < 34 && !(p.hero && p.age >= 16)) {            // badly hurt: fall back to the hearth and let the wound close
    p.vt2 = sim.state.time.t + 40;
    fleeFrom(sim, p, dg.e.x, dg.e.z, 'falling back, wounded');
    return false;
  }
  const e = dg.e, range = sim.state.civ.age >= 1 && (p.id & 3) === 0 ? 26 : 2.4;   // one in four carries a bow or sling
  const dx = e.x - p.x, dz = e.z - p.z, d2 = dx * dx + dz * dz;
  if (d2 > range * range) {
    p.tx = e.x; p.tz = e.z;
    stepMove(sim, ctx, p, dt, RUN * 0.85, range * 0.9);
    p.anim = 'run'; p.task = dg.kind === 'person' ? 'charging the raiders' : 'running to face the beast';
    if (p.stuck > 10) { p.act = ''; p.ph = 1; p.until = 0; return false; }
    return true;
  }
  p.speed = 0; p.heading = Math.atan2(dx, dz); p.anim = 'fight';
  p.task = range > 3 ? 'loosing arrows' : 'fighting';
  const t = sim.state.time.t;
  if (t >= p.until) { p.until = t + (range > 3 ? 2.2 : 1.5); strike(sim, p, dg); }
  return true;
}

// ── the per-tick loop ─────────────────────────────────────────────────────────────────────────────────────────
function onStuck(sim, ctx, p) {
  const d = Math.hypot(p.tx - p.x, p.tz - p.z);
  if (d < 26 || p.act === 'flee' || p.act === 'swim') { p.ph = 1; p.until = sim.state.time.t + (p.dur || 1); p.anim = p.an || 'idle'; p.speed = 0; return; }
  // cannot get there: drop it, and remember that this workplace / home may be cut off
  p.fail = (p.fail || 0) + 1;
  if (p.fail >= 3) {
    p.fail = 0;
    if (p.act === 'sleep' && p.ref === p.homeId) p.homeId = null; else if (p.workId && (p.act === 'work' || p.act === 'reap')) { p.workId = null; p.role = 'idle'; }
  }
  if (p.carry && (p.act === 'deliver' || p.act === 'fetch')) { credit(sim, p.carry.kind, p.carry.amount); p.carry = null; }
  stay(sim, p, 'rest', 3 + hf(p, 41) * 3, 'idle', 'looking for a way round');
}

export function stepPeople(sim, dt) {
  const st = sim.state, ctx = ctxOf(sim), people = st.people, t = st.time.t;
  ctx.roadGrid = roadGrid(sim);
  NOW = t;
  const night = isNight(st.time.dayPhase);
  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    if (p.civId !== 0 || !p.alive) continue;
    if (p.shape) {
      if (p.shape === 'beast') { // wanders harmlessly
        if (p.ph === 0) { if (stepMove(sim, ctx, p, dt, 1.6, 2) || p.stuck > 5) { p.ph = 1; p.until = t + 4 + hf(p, (t | 0)) * 8; p.anim = 'idle'; p.speed = 0; } }
        else if (t >= p.until) { const a = sim.rng.range(0, 6.283); p.tx = p.x + Math.cos(a) * 20; p.tz = p.z + Math.sin(a) * 20; p.ph = 0; p.stuck = 0; p.bd = 1e9; p.anim = 'walk'; }
      } else p.speed = 0;
      continue;
    }
    if (t - (p.vt || 0) >= 1) {
      const dts = Math.min(3, t - (p.vt || t - 1)); p.vt = t;
      vitals(sim, ctx, p, dts);
      if (!p.alive) continue;
    }
    // a mustered soldier rallies to the horn — but with the enemy at spear's length he fights
    const mustered = p.urge && p.urge.kind === 'muster' && p.role === 'soldier' && t <= p.urge.until;
    if (mustered && ((p.health < 34 && !p.hero) || (p.hero && !(p.age >= 16)))) p.urge = null;   // (and a marked child is sent home)         // the badly wounded are excused
    else if (mustered && ctx.danger.length && soldierTick(sim, ctx, p, dt, 45)) continue;
    if (p.urge) {
      if (t > p.urge.until) {
        p.urge = null; p.uk = 0; p.un = 0;
        if (p.hold) { // back to the errand that was interrupted
          p.hold = 0;
          if (p.ph === 0) { p.anim = p.carry ? 'carry' : 'walk'; p.stuck = 0; p.bd = 1e9; } else { p.anim = p.an || 'idle'; p.until += t - fin(p.hu, t); }
        } else if (!p.act) { p.ph = 1; p.until = 0; }
      } else if (obeyUrge(sim, ctx, p, dt)) continue;
    } else if (p.hold) p.hold = 0;
    if (p.role === 'soldier' && soldierTick(sim, ctx, p, dt)) continue;
    if (p.ph === 0 && p.end > 0 && t >= p.end) { p.speed = 0; finishAct(sim, ctx, p); continue; }   // the hour is past: never mind getting there
    if (night && p.ph === 0 && !p.out && p.load < 0.05 && DAY_WORK[p.act]) { p.speed = 0; p.trek = 0; think(sim, ctx, p); continue; }   // dark: the job keeps till morning
    if (p.ph === 0) {
      const act = p.act;
      const sp = act === 'flee' || act === 'douse' ? RUN : act === 'swim' ? 2.2 : p.carry ? CARRY : p.anim === 'run' ? RUN * 0.7 : WALK;
      if (stepMove(sim, ctx, p, dt, (p.age < 10 ? 0.75 : p.age > 62 ? 0.8 : 1) * sp * ctx.speedMod)) {
        p.ph = 1; p.until = p.end > 0 ? Math.max(t + 1, p.end) : t + (p.dur || 0); p.anim = p.an || 'idle'; p.speed = 0; p.fail = 0;
      } else if (p.stuck > 12) onStuck(sim, ctx, p);
    } else {
      if (p.act === 'douse') { const b = buildingById(sim, p.ref); if (b && b.status === 'burning') ctx.fighters.set(b.id, (ctx.fighters.get(b.id) || 0) + dt); else p.until = 0; }
      if (t >= p.until) finishAct(sim, ctx, p);
    }
  }
}

/** Remove corpses that have lain for two days (all civs). */
export function clearCorpses(sim) {
  const st = sim.state, t = st.time.t, people = st.people;
  let w = 0;
  for (let i = 0; i < people.length; i++) { const p = people[i]; if (!p.alive && t - p.deadT > 2 * DAY) continue; people[w++] = p; }
  if (w !== people.length) { people.length = w; const ctx = ctxOf(sim); ctx.pIndexed = -1; ctx.gridLen = -1; }
}
export { personById };
