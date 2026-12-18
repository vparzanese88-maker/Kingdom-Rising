// LIVING WORLD — FAITH, FEAR, HUBRIS, HAPPINESS: the reactive heart of the game.
// Every mortal carries faith and fear (0..100). The god's deeds are WITNESSED: people in range are moved strongly, the
// rest of the city hears of it. Faith fades while the god is silent and is held up by shrines and priests; fear spikes
// under wrath and ebbs slowly; hubris grows in a prosperous, learned, faithless city whose god is absent, and collapses
// after a humbling; happiness follows food, housing, safety, amenities, fear and grief (the civ core computes the base
// figure of civ.stats.happiness every second; this module adds its own share — grief, festivals and other moods, the
// malaise of the godless — on top of it, and computes the whole figure only when no civ core is present).
// Visible consequences go through p.urge, civ.mods and civ.flags:
//   devout  → pray at shrines, hold festivals after great blessings, make offerings
//   afraid  → cower / flee, work less (civ.mods.fear; Dread Aspect turns that into harder work), raise placating
//             stones, and at extreme sustained fear part of the city abandons it (a panic exodus that leaves the map)
//   proud   → neglect shrines, mock the god, priests drift to other callings, strife brews
//
// sim.api:  adjustFaith(area|null, dFaith, dFear) → number of mortals touched
// Consumes: 'deed', 'form:changed'.   Emits: 'civ:exodus' {count, x, z, byGod}, 'civ:festival' {x, z}, 'log'.
// civ.flags written here: hubris (0 humble · 1 proud · 2 defiant · 3 godless), priestsDrift (0/1), neglectShrines (0/1),
//   placate (sim time of the last placating shrine), festivalUntil (sim time), exodus (people lost to panic so far).
// civ.mods written here: fear, devotion, mood, hubris.
import { FORM_BY_ID } from '../data/forms.js';
import { CREATURE_BY_ID } from '../data/creatures.js';
import { living, DAY, TAU, clamp, clamp100, num, d2, gentle, mainCoast, snapToLand, fill, fresh, riotWeariness, mayLog } from './util.js';
import { hasCivCore, log, urge, setMod, civMod, addResource, spawnBuilding, peopleNear, removePerson } from './compat.js';
import { createParty, startJourney, registerPartyKind } from './walkers.js';
import { census, staleCensus } from './census.js';
import * as TXT from './texts.js';

export const EXILE_CIV = 99;      // civId given to mortals who have abandoned the city (driven by the living world until they leave the map)
const PASS = 3;                   // seconds between two visits to the same mortal
/**
 * Deed type → [faith, fear, kind]: kind 1 grace · −1 wrath · 0 wonder. Per unit of magnitude, at the centre.
 * The types are the verbs the divine powers and the god's beast forms report; a type not listed here is read from
 * its `good` flag alone (GOOD_DEED / DARK_DEED).
 */
const DEED = {
  heal: [6, -6, 1], food: [5, -2, 1], water: [4, -2, 1], rain: [2.5, -1, 1], protect: [6, -7, 1], bless: [5, -3, 1], sign: [5, 1, 1],
  resurrect: [12, 4, 1], build: [4, 0, 1], hearth: [3.5, -3, 1], child: [5, -2, 1], inspire: [3, 0, 1], grow: [3, 0, 1], create: [3, 1, 1],
  clear: [2, -2, 1], banish: [4, -2, 1],
  weather: [1.5, 0.5, 0], shape: [1.5, 2.5, 0], creature: [2.5, 3, 0], summon: [2.5, 4, 0], fury: [3, 3, 0], fog: [1, 2, 0],
  transform: [1, 9, -1], smite: [2, 14, -1], fire: [0.5, 11, -1], quake: [1.5, 17, -1], flood: [1.5, 17, -1], wave: [1, 15, -1],
  maelstrom: [0.5, 9, -1], meteor: [2, 20, -1], eruption: [2, 24, -1], doom: [0, 40, -1], storm: [1, 6, -1], snow: [0.5, 7, -1],
  wolves: [0, 10, -1], plague: [0, 9, -1], terror: [0, 24, -1], ruin: [0.5, 13, -1],
};
const GOOD_DEED = [3, -1, 1], DARK_DEED = [1, 10, -1];
const isCitizen = (p) => p.civId === 0 && !p.shape;

function aspect(st, id) { return num(st.god.aspects && st.god.aspects[id], 0); }
/** How proud this city is able to become: pride needs sophistication (hide shelters 30 … a city of aether 100). */
export const hubrisCeiling = (state) => Math.min(100, 30 + 14 * state.civ.age);
/** Raise or lower hubris; increases stop at the age's ceiling. */
export function addHubris(state, d) {
  const s = state.civ.stats, h = num(s.hubris);
  s.hubris = d > 0 ? Math.max(h, Math.min(hubrisCeiling(state), h + d)) : clamp100(h + d);
}
/** Add a timed happiness modifier (festival joy, trade, grief of a riot …). */
export function mood(state, v, seconds) { living(state).faith.moods.push({ v, until: state.time.t + seconds }); }

/** Apply a change of heart to every citizen in the area (or everyone). Flat inside the radius. */
export function adjustFaith(sim, area, dFaith, dFear) {
  const st = sim.state;
  if (!st) return 0;
  dFaith = num(dFaith); dFear = num(dFear);
  let n = 0;
  const touch = (p) => { p.faith = clamp100(num(p.faith, 30) + dFaith); p.fear = clamp100(num(p.fear) + dFear); n++; };
  if (area && !(area.r >= 4000)) {
    if (!(area.x === area.x && area.z === area.z && area.r > 0)) return 0;       // a malformed area touches no one
    const list = peopleNear(sim, area.x, area.z, area.r, isCitizen);
    for (let i = 0; i < list.length; i++) touch(list[i]);
  } else {
    const P = st.people;
    for (let i = 0; i < P.length; i++) { const p = P[i]; if (p.alive && isCitizen(p)) touch(p); }
  }
  return n;
}

// ── witnessing deeds ────────────────────────────────────────────────────────────────────────────
function enemiesStruck(st, x, z, r) {
  // did the blow land on raiders or a ravaging monster? (the freshly dead count: the bolt has already fallen)
  const P = st.people, t = st.time.t, r2 = (r + 25) * (r + 25);
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (p.civId === 0 || p.role !== 'raider') continue;
    if (!p.alive && t - num(p.deadT) > 2) continue;
    if (d2(p.x, p.z, x, z) < r2) return true;
  }
  const C = st.creatures;
  for (let i = 0; i < C.length; i++) { const c = C[i]; if (c.stance === 'ravage' && c.owner !== 'god' && (c.alive || t - num(c.deadT) < 2) && d2(c.x, c.z, x, z) < r2) return true; }
  return false;
}

function onDeed(sim, d) {
  const st = sim.state;
  if (!st || !d || !st.civ.alive) return;
  const row = DEED[d.type] || (d.good === true ? GOOD_DEED : d.good === false ? DARK_DEED : null);
  if (!row) return;
  const L = living(st), F = L.faith, t = st.time.t, civ = st.civ, rng = sim.rng;
  // channelled powers report many times a second: the first report counts in full, the rest as a trickle
  if (!F.seen) F.seen = {};
  const repeat = t - num(F.seen[d.type], -1e9) < 0.4;
  F.seen[d.type] = t;
  // an act the god repeats where it was just performed (a beast form's roar, again and again) carries its novelty
  // (beasts/formActions.js): the hearts it moves are moved that much less, below the floor a single deed has
  const nov = d.novelty > 0 && d.novelty < 1 ? d.novelty : 1;
  let mag = clamp(Math.sqrt(Math.abs(num(d.amount, 1) / nov) || 1) * 0.5, 0.4, 2.5) * nov * (repeat ? 0.12 : 1);
  // the god merely seen in a beast's skin: reported every few seconds while in sight, so each report is slight, and
  // slighter as the city gets used to the animal walking among them (the habit fades over a day of not seeing it)
  // (and formPresence() stands down while these arrive, so the same sight is not felt twice)
  if (d.passive) {
    const used = num(F.formUsed) * Math.exp(-Math.max(0, t - num(F.formDeedT, t)) / DAY);
    mag = 0.3 / (1 + used * 0.3); F.formUsed = used + 1; F.formDeedT = t;
  }
  const global = !(d.x === d.x) || !(d.z === d.z) || !(d.r > 0) || d.r >= 900;
  const x = global ? civ.center.x : d.x, z = global ? civ.center.z : d.z, r = global ? 0 : num(d.r, 20);
  let [dFaith, dFear, kind] = row;
  if (d.type === 'plague') F.plagueDeedT = t;
  // a blow that falls on the city's enemies is a rescue, whatever its shape
  let rescue = false;
  if (kind < 0 && !global && (d.good === true || enemiesStruck(st, x, z, r))) { rescue = true; dFaith = 7; dFear *= 0.25; kind = 1; }
  else if (kind === 0 && d.good === true) { dFaith *= 1.4; dFear *= 0.3; kind = 1; }
  else if (kind >= 0 && d.good === false) { dFaith *= 0.3; dFear = Math.max(dFear, 6); kind = -1; }
  const cityDist = Math.sqrt(d2(x, z, civ.center.x, civ.center.z));
  const inCity = global || cityDist < num(civ.radius, 60) + r + 260;

  F.lastDeedT = t;
  if (kind > 0) { F.lastGoodT = t; }
  if (kind < 0) { F.lastWrathT = t; F.wrathX = x; F.wrathZ = z; }
  if (!inCity) return;                      // too far off for the city to know of it

  const hub = num(civ.stats.hubris), proud = kind > 0 && hub > 50 ? clamp(1 - (hub - 50) / 100, 0.5, 1) : 1;
  const dread = aspect(st, 'dread_aspect') > 0;
  let touched = 0;
  const feel = (p, w) => {
    let df = dFaith * mag * w * proud, dfr = dFear * mag * w;
    if (kind < 0 && num(p.faith, 30) > 55) df = 0;                      // the devout learn nothing new from a thunderbolt
    if (df > 0) df *= clamp((104 - num(p.faith, 30)) / 74, 0.08, 1);    // each further wonder persuades a little less
    if (dfr > 0) { if (p.age < 14) dfr *= 1.3; else if (p.role === 'soldier' || p.hero) dfr *= 0.6; if (num(p.faith) > 70) dfr *= 0.8; }
    p.faith = clamp100(num(p.faith, 30) + df); p.fear = clamp100(num(p.fear) + dfr);
    touched++;
  };
  if (global) {
    const P = st.people;
    for (let i = 0; i < P.length; i++) { const p = P[i]; if (p.alive && isCitizen(p)) feel(p, 0.6); }
  } else {
    // eyewitnesses. Where wonders fall daily they become the weather of the place: a glance and a word of thanks, not
    // ten breaths on one's knees for each — so a generous god never costs the city its working day.
    const routine = 1 / (1 + Math.max(0, num(F.graceHeat)) * 0.4);
    const R = r + 70, near = peopleNear(sim, x, z, R, isCitizen);
    for (let i = 0; i < near.length; i++) {
      const p = near[i], dist = Math.sqrt(d2(p.x, p.z, x, z));
      const w = dist <= r + 15 ? 1 : clamp(1 - ((dist - r - 15) / 55) * 0.65, 0.35, 1);
      feel(p, w);
      if (repeat) continue;
      if (kind > 0 && dist < r + 30) {
        if (p.urge) continue;
        if (num(p.faith) > 65 && rng.chance(0.35 * routine)) urge(st, p, 'pray', rng.range(6, 10));
        else if (rng.chance(clamp(0.22 * mag, 0, 0.6) * routine)) urge(st, p, 'cheer', rng.range(4, 7));
      } else if (kind < 0 && !dread && dist < r + 45) {
        if (p.role === 'soldier' || p.hero) continue;
        if (rng.chance(0.75)) urge(st, p, num(p.fear) > 45 ? 'flee' : 'cower', rng.range(7, 13), x, z);
      }
    }
    // hearsay: the rest of the city, weaker
    const hear = (kind < 0 ? 0.24 : 0.2) * clamp(1.2 - cityDist / (num(civ.radius, 60) + 500), 0.3, 1);
    const P = st.people, R2 = R * R;
    for (let i = 0; i < P.length; i++) { const p = P[i]; if (p.alive && isCitizen(p) && d2(p.x, p.z, x, z) > R2) feel(p, hear); }
  }
  if (!touched) return;
  // the mood of the whole city
  if (kind > 0) { F.graceHeat += mag * (rescue ? 1.5 : 1); civ.stats.hubris = clamp100(hub - 1.2 * mag); }
  else if (kind < 0) {
    F.wrathHeat += mag; F.godFear += dFear * mag * 0.4;
    civ.stats.hubris = clamp100(hub - (d.type === 'quake' || d.type === 'flood' ? 9 : 6) * mag * (hub > 60 ? 1.5 : 1));
    if (hub > 60 && civ.stats.hubris < 45 && !repeat) log(sim, fill(fresh(sim, TXT.HUMBLED), TXT.vars(sim)), 'divine', x, z);
  } else F.graceHeat += mag * 0.25;
}

// ── the slow pass over every mortal ─────────────────────────────────────────────────────────────
function personPass(sim, p, el, env) {
  const st = sim.state, rng = sim.rng;
  let f = num(p.faith, 30), fr = num(p.fear, 0);
  if (f > env.floor) f = Math.max(env.floor, f - env.decay * el);
  else f = Math.min(env.floor, f + (1.3 / DAY) * el);
  fr = Math.max(0, fr - (0.0042 * fr + 0.012) * el * (1 + f / 220));
  p.faith = clamp100(f); p.fear = clamp100(fr);
  if (p.urge || p.age < 8) return;
  if (f > 68 && env.shrines.length && rng.next() < (el / (DAY * 1.5)) * env.prayHour) {
    // the devout go up to the shrine
    let best = null, bd = 170 * 170;
    for (let i = 0; i < env.shrines.length; i++) { const b = env.shrines[i], dd = d2(b.x, b.z, p.x, p.z); if (dd < bd) { bd = dd; best = b; } }
    if (best) urge(st, p, 'pray', rng.range(14, 24), best.x + rng.range(-4, 4), best.z + rng.range(-4, 4));
  } else if (fr > 78 && !env.dread && rng.next() < el / 45) {
    if (st.time.t - env.F.lastWrathT < DAY * 0.3) urge(st, p, 'flee', rng.range(6, 10), env.F.wrathX, env.F.wrathZ);
    else urge(st, p, 'cower', rng.range(8, 14));
  }
}

// ── the god among them: animal forms and epiphany ───────────────────────────────────────────────
function formPresence(sim, el) {
  const st = sim.state, g = st.god.form, F = living(st).faith, rng = sim.rng;
  if (!g || !(g.x === g.x) || st.time.t - num(F.formDeedT, -1e9) < 20) return;   // the form module reports its own sightings
  let reaction = 'neutral';
  if (g.kind === 'creature') { const cd = CREATURE_BY_ID[g.type]; reaction = cd && cd.temper === 'ravage' ? 'fear' : 'awe'; }
  else { const fd = FORM_BY_ID[g.type]; if (fd) reaction = fd.reaction; }
  if (reaction === 'neutral') return;
  const near = peopleNear(sim, g.x, g.z, reaction === 'fear' ? 30 : 24, isCitizen);
  if (!near.length) return;
  const dread = aspect(st, 'dread_aspect') > 0;
  for (let i = 0; i < near.length; i++) {
    const p = near[i];
    if (reaction === 'awe') {
      if (num(p.faith) < 85) p.faith = clamp100(num(p.faith, 30) + 0.8 * el);
      p.fear = Math.max(0, num(p.fear) - 0.3 * el);
      if (!p.urge && rng.chance(0.04 * el)) urge(st, p, num(p.faith) > 60 ? 'pray' : 'gather', rng.range(5, 9), g.x, g.z);
    } else {
      if (num(p.fear) < 90) p.fear = clamp100(num(p.fear) + 4 * el);
      if (!dread && p.role !== 'soldier' && rng.chance(0.5 * el)) urge(st, p, 'flee', 6, g.x, g.z);
    }
  }
  if (reaction === 'awe') { F.aweT = st.time.t; F.aweX = g.x; F.aweZ = g.z; F.lastDeedT = Math.max(F.lastDeedT, st.time.t - DAY); }
  else F.godFear += near.length * 0.15 * el;
}
function epiphany(sim) {
  const st = sim.state, F = living(st).faith, rng = sim.rng, P = st.people, kneel = aspect(st, 'terrible_beauty') > 0;
  let adore = 0, tremble = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (!p.alive || !isCitizen(p)) continue;
    if (kneel || num(p.faith, 30) >= 35) { p.faith = clamp100(num(p.faith, 30) + (kneel ? 12 : 8)); adore++; if (rng.chance(0.45)) urge(st, p, 'pray', rng.range(9, 15)); }
    else { p.fear = clamp100(num(p.fear) + 18); tremble++; if (rng.chance(0.5)) urge(st, p, 'cower', rng.range(8, 12)); }
  }
  st.civ.stats.hubris = clamp100(num(st.civ.stats.hubris) - 22);
  F.lastDeedT = st.time.t; F.manifestT = st.time.t; F.graceHeat += 1.5;
  if (adore + tremble > 0) log(sim, fill(adore >= tremble ? fresh(sim, TXT.EPIPHANY_ADORE) : fresh(sim, TXT.EPIPHANY_TREMBLE), TXT.vars(sim)), 'divine', st.civ.center.x, st.civ.center.z);
}

// ── city-level consequences ─────────────────────────────────────────────────────────────────────
function holdFestival(sim, k, F) {
  const st = sim.state, rng = sim.rng, c = st.civ.center, t = st.time.t;
  let gx = c.x, gz = c.z;
  if (k.shrines.length) { const b = k.shrines[k.shrines.length - 1]; gx = b.x; gz = b.z; }
  const P = st.people;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (!p.alive || !isCitizen(p)) continue;
    p.faith = clamp100(num(p.faith, 30) + 4);
    if (p.role !== 'soldier' && rng.chance(0.6)) { const [dx, dz] = rng.disc(14); urge(st, p, 'cheer', rng.range(30, 45), gx + dx, gz + dz); }
  }
  F.festivalT = t; F.graceHeat = 0;
  st.civ.flags.festivalUntil = t + 60;
  mood(st, 8, DAY * 2);
  addResource(sim, 'food', -Math.min(num(st.civ.res.food) * 0.1, k.pop * 0.3));
  log(sim, fill(fresh(sim, TXT.FESTIVAL), TXT.vars(sim)), 'good', gx, gz);
  sim.events.emit('civ:festival', { x: gx, z: gz });
}
function placate(sim, k, F) {
  const st = sim.state, rng = sim.rng, c = st.civ.center, t = st.time.t;
  F.placateT = t;
  const type = st.civ.age >= 1 ? 'shrine' : 'standing_stone';
  for (let i = 0; i < 24; i++) {
    const a = rng.range(0, TAU), d = num(st.civ.radius, 50) * rng.range(0.5, 1.1) + 10, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
    if (!gentle(st.world, x, z, 0.4, 250)) continue;
    let free = true;
    for (const b of st.buildings) if (d2(b.x, b.z, x, z) < 14 * 14) { free = false; break; }
    if (!free) continue;
    const b = spawnBuilding(sim, type, x, z, { civId: 0, complete: false, rot: a });
    if (!b) continue;
    st.civ.flags.placate = t;
    log(sim, fill(fresh(sim, TXT.PLACATE), TXT.vars(sim)), 'info', x, z);
    return;
  }
}
let pendingExiles = null;
registerPartyKind('exodus', {
  muster(sim, party) {
    const list = pendingExiles || [], st = sim.state;
    for (const p of list) {
      // leave the city's books cleanly first (spouse, home, job, the leader's seat, goods in hand), then change allegiance
      if (sim.api.releasePerson) sim.api.releasePerson(p);
      else if (p.spouse) { const s = st.people.find((q) => q.id === p.spouse); if (s && s.spouse === p.id) s.spouse = null; p.spouse = null; }
      if (st.civ.leaderId === p.id) st.civ.leaderId = null;
      p.civId = EXILE_CIV; p.party = party.id; p.homeId = null; p.workId = null; p.urge = null; p.carry = null; p.task = 'leaving the city for good'; p.anim = 'walk';
    }
    return list.length;
  },
  arrive(sim, party, members) { for (let i = members.length - 1; i >= 0; i--) removePerson(sim, members[i], 'exodus'); party.state = 'gone'; },
  act() {},
  home() {},
  lost() {},
});
/**
 * A body of citizens walks out of the city for good: they become exiles (EXILE_CIV), march to a far shore as a
 * party and leave the map. Returns how many went (0 if no road could be found). `away` = bearing to flee along.
 */
export function emigrate(sim, leavers, byGod, away, bank) {
  const st = sim.state, rng = sim.rng, c = st.civ.center, L = living(st), n = leavers.length;
  if (n < 1) return 0;
  // the nearest stretch of shore that is well out of town (away from the wrath, when there was one): a ship or the
  // coast road out of the god's sight — not a march across the whole island
  let dest = null, best = Infinity;
  const flee = away === away && away !== null && away !== undefined;
  for (let i = 0; i < 10; i++) {
    const s = mainCoast(st.world, (flee ? away + (i ? rng.range(-0.9, 0.9) : 0) : rng.range(0, TAU)) + rng.range(-0.5, 0.5));
    if (!s) continue;
    const dd = d2(s.x, s.z, c.x, c.z);
    if (dd < 350 * 350 || dd >= best) continue;
    const at = snapToLand(st.world, s.x * 0.97, s.z * 0.97, 60);
    if (at) { dest = at; best = dd; }
  }
  if (!dest) return 0;
  const party = createParty(sim, 'exodus', EXILE_CIV, c.x, c.z, { data: { speed: 2.6, arriveR: 16 } });
  let sx = 0, sz = 0; for (const p of leavers) { sx += p.x; sz += p.z; }
  party.x = sx / n; party.z = sz / n;
  pendingExiles = leavers;
  const ok = startJourney(sim, party, dest, null);
  pendingExiles = null;
  if (!ok) return 0;
  L.deaths.left += n; if (byGod) L.deaths.leftByGod = num(L.deaths.leftByGod) + n;
  st.civ.flags.exodus = num(st.civ.flags.exodus) + n;
  mood(st, -8, DAY * 3);
  staleCensus(sim);
  log(sim, fill(fresh(sim, bank), { ...TXT.vars(sim), n }), 'bad', party.x, party.z);
  sim.events.emit('civ:exodus', { count: n, x: party.x, z: party.z, byGod: !!byGod });
  return n;
}
function exodus(sim, k, F) {
  const st = sim.state, rng = sim.rng, c = st.civ.center;
  const afraid = st.people.filter((p) => p.alive && isCitizen(p) && num(p.fear) > 72).sort((a, b) => b.fear - a.fear);
  const n = Math.min(afraid.length, Math.max(3, Math.round(k.pop * rng.range(0.2, 0.35))));
  if (n < 3) return;
  // they run for the far shore, away from where the wrath fell
  const away = F.wrathX || F.wrathZ ? Math.atan2(c.z - F.wrathZ, c.x - F.wrathX) : null;
  if (!emigrate(sim, afraid.slice(0, n), F.godFear >= F.worldFear, away, TXT.EXODUS)) return;
  F.exodusT = st.time.t; F.panicT = 0;
  const P = st.people;
  for (let i = 0; i < P.length; i++) { const p = P[i]; if (p.alive && isCitizen(p)) p.fear = Math.max(0, num(p.fear) - 14); }
}
function priestDrifts(sim) {
  const st = sim.state, rng = sim.rng;
  const priests = st.people.filter((p) => p.alive && isCitizen(p) && p.role === 'priest');
  if (!priests.length) return;
  const p = rng.pick(priests);
  p.role = st.civ.age >= 1 ? 'scholar' : 'idle'; p.workId = null; p.faith = Math.min(num(p.faith), 20);
  if (mayLog(sim, 'priestDrift', DAY * 6)) log(sim, fill(fresh(sim, TXT.PRIEST_DRIFT), { ...TXT.vars(sim), name: p.name || 'a priest' }), 'info', p.x, p.z);
}

function cityTick(sim, el) {
  const st = sim.state, civ = st.civ, s = civ.stats, L = living(st), F = L.faith, t = st.time.t, rng = sim.rng, k = census(sim), days = el / DAY;
  if (!k.pop) { setMod(st, 'fear', null); setMod(st, 'devotion', null); setMod(st, 'mood', null); setMod(st, 'hubris', null); return; }
  s.faith = k.faith; s.fear = k.fear;
  // heat fades
  const fade = Math.pow(0.5, days);
  F.graceHeat *= fade; F.wrathHeat *= fade; F.godFear *= fade; F.worldFear *= fade;
  for (let i = F.moods.length - 1; i >= 0; i--) if (F.moods[i].until < t) F.moods.splice(i, 1);
  const dreadRank = aspect(st, 'dread_aspect'), silence = clamp((t - F.lastDeedT) / DAY, 0, 30), hub0 = num(s.hubris);

  // ── hubris ──
  const foodOK = clamp(num(civ.res.food) / (k.pop * 4), 0, 1), housingOK = k.housing ? clamp(k.housing / k.pop, 0, 1) : 0.6;
  const prosperity = 0.4 * foodOK + 0.25 * housingOK + 0.35 * clamp((num(s.happiness, 50) - 35) / 35, 0, 1);
  const learning = 0.08 + 0.17 * civ.age + clamp(num(civ.res.knowledge) / (600 * (civ.age + 1)), 0, 0.3);
  const gap = clamp((48 - k.faith) / 48, -1, 1), absence = clamp(silence / 4, 0.15, 1.6);
  let dH = gap > 0 ? 5 * prosperity * learning * absence * gap : 4 * gap;
  // after a riot the city settles: pride grows back slowly at first, and more slowly still in a city weary of riots
  if (dH > 0) { const since = (t - num(L.director.riotT, -1e9)) / DAY; if (since < 30) dH *= clamp(0.15 + (0.85 * since) / (12 + 6 * Math.min(2, riotWeariness(st, t))), 0.15, 1); }
  if (k.fear > 40) dH -= ((k.fear - 40) / 60) * 3;
  addHubris(st, dH * days);
  const hub = s.hubris;
  const tier = hub >= 85 ? 3 : hub >= 65 ? 2 : hub >= 45 ? 1 : 0;
  if (tier > num(civ.flags.hubris) && tier === 3) log(sim, fill(fresh(sim, TXT.GODLESS), TXT.vars(sim)), 'bad', civ.center.x, civ.center.z);
  civ.flags.hubris = tier; civ.flags.neglectShrines = tier >= 1 ? 1 : 0; civ.flags.priestsDrift = tier >= 2 ? 1 : 0;

  // ── happiness ──
  // `extra` is what only this module knows (grief, burning roofs, festivals and other moods, the malaise of the
  // godless, a hard winter, dread worn as a virtue). When the civ core keeps the base figure (food, housing,
  // amenities, fear, sickness — it rewrites stats.happiness every second) only `extra` is layered on top of it, in
  // step(); with no civ core the whole figure is computed here.
  let grief = 0;
  const rec = L.deaths.recent;
  for (let i = rec.length - 1; i >= 0 && t - rec[i].t < DAY * 2; i--) grief++;
  let m = 0; for (let i = 0; i < F.moods.length; i++) m += F.moods[i].v;
  let extra = clamp(m, -20, 20) - Math.min(8, k.burning * 2) - clamp((grief / k.pop) * 120, 0, 25);
  if (hub > 70) extra -= (hub - 70) * 0.2;
  if (L.director.active.winter > t) extra -= 5;
  if (dreadRank) extra += clamp(k.fear * 0.11, 0, 11);
  F.hapExtra = num(F.hapExtra) + (extra - num(F.hapExtra)) * Math.min(1, el / 20);
  civ.flags.moodShift = Math.round(F.hapExtra * 100) / 100;       // the civ core adds this to the figure it computes (it is the one writer)
  if (!hasCivCore(sim)) {
    let h = 52;
    h += clamp((num(civ.res.food) / k.pop - 2) * 2.5, -12, 10);
    if (k.hunger > 50) h -= Math.min(25, (k.hunger - 50) * 0.5);
    if (k.housing) h += k.pop > k.housing ? -clamp((k.pop / k.housing - 1) * 40, 0, 15) : 4;
    h += clamp((k.happyFx / (k.pop * 0.1 + 5)) * 10, 0, 20);
    if (civ.atWar) h -= 8;
    h -= clamp(k.fear * 0.22, 0, 22);
    h -= clamp((k.sick / k.pop) * 60, 0, 15);
    h += (k.faith - 40) * 0.12;
    F.hapBase = num(F.hapBase, 55) + (clamp100(h) - num(F.hapBase, 55)) * Math.min(1, el / 40);
    s.happiness = F.hapOut = clamp100(F.hapBase + F.hapExtra);
  }

  // ── multipliers the civ core reads ──
  if (k.fear > 25) setMod(st, 'fear', { work: dreadRank ? 1 + 0.1 * dreadRank * clamp((k.fear - 15) / 60, 0, 1) : 1 - clamp((k.fear - 25) / 75, 0, 1) * 0.4, births: 1 - clamp((k.fear - 25) / 75, 0, 1) * 0.5 });
  else setMod(st, 'fear', null);
  if (k.faith > 60) { const u = (k.faith - 60) / 40; setMod(st, 'devotion', { work: 1 + 0.08 * u, health: 1 + 0.12 * u, defense: 1 + 0.15 * u }); } else setMod(st, 'devotion', null);
  if (s.happiness < 35) setMod(st, 'mood', { work: 0.78 + 0.22 * (s.happiness / 35), births: 0.6 });
  else if (s.happiness > 72) setMod(st, 'mood', { work: 1.05, births: 1.15 });
  else setMod(st, 'mood', null);
  if (tier >= 1) setMod(st, 'hubris', { knowledge: 1 + ((hub - 45) / 55) * 0.3, faithDecay: 1 + (hub - 45) / 40 }); else setMod(st, 'hubris', null);

  // ── what the devout do ──
  if (F.graceHeat >= 6 && t - F.festivalT > DAY * 5 && !civ.atWar && s.happiness > 38 && k.pop >= 10) holdFestival(sim, k, F);
  if (k.faith > 55 && k.shrines.length && t >= F.offeringT) {
    F.offeringT = t + DAY * rng.range(2, 3.6);
    const b = rng.pick(k.shrines);
    addResource(sim, 'food', -Math.min(num(civ.res.food), rng.range(2, 6)));
    const near = peopleNear(sim, b.x, b.z, 60, (p) => isCitizen(p) && num(p.faith) > 55 && !p.urge);
    for (let i = 0; i < near.length && i < 6; i++) urge(st, near[i], 'pray', rng.range(12, 20), b.x + rng.range(-4, 4), b.z + rng.range(-4, 4));
    log(sim, fill(fresh(sim, TXT.OFFERING), TXT.vars(sim)), 'good', b.x, b.z);
  }
  // ── what the terrified do ──
  if (k.fear > 55 && t - F.placateT > DAY * 4 && k.pop >= 12) placate(sim, k, F);
  if (k.fear > 80 && k.terrified > k.pop * 0.5 && !dreadRank) F.panicT += el; else if (k.fear < 70) F.panicT = 0;
  if (F.panicT > DAY * 0.4 && t - F.exodusT > DAY * 6 && k.pop >= 10) exodus(sim, k, F);
  // ── what the proud do ──
  // the first jibes of a proud city are news; by the twentieth they are the way the city talks, and the chronicle
  // notes them less and less often (the count starts again once the city is humble)
  if (tier < 1) F.mockN = 0;
  if (tier >= 1 && t >= F.mockT) {
    F.mockN = num(F.mockN) + 1;
    F.mockT = t + DAY * rng.range(2, 4.2) * (1 + Math.min(3, Math.max(0, F.mockN - 4) / 4));
    const who = st.people.find((p) => p.alive && isCitizen(p) && (p.role === 'scholar' || p.role === 'leader' || p.role === 'mage')) || st.people.find((p) => p.alive && isCitizen(p) && p.age > 16);
    log(sim, fill(fresh(sim, tier >= 2 ? TXT.MOCK_BOLD : TXT.MOCK), { ...TXT.vars(sim), name: who ? who.name : 'A citizen' }), 'info', who ? who.x : civ.center.x, who ? who.z : civ.center.z);
  }
  if (tier >= 2 && t >= F.driftT) { F.driftT = t + DAY * rng.range(1.6, 3); priestDrifts(sim); }

  // ── the faith the temples can hold on their own, and how fast the rest drains away ──
  const staffed = k.shrines.length ? clamp(0.55 + k.priests / Math.max(1, k.shrines.length * 0.5) * 0.45, 0.55, 1) : 0;
  F.floor = clamp(k.faithFx * staffed / (k.pop * 0.25 + 6), 0, 1) * 46 * (tier >= 1 ? clamp(1 - (hub - 45) / 110, 0.4, 1) : 1);
  F.decay = (0.9 / DAY) * clamp(0.5 + silence * 0.45, 0.5, 2.6) * clamp(civMod(st, 'faithDecay'), 0.2, 4) * (1 - 0.2 * Math.min(3, aspect(st, 'beloved')));
  if (st.god.manifest) { F.decay = 0; F.lastDeedT = t; }
}

export const faithSystem = {
  id: 'living-faith',
  init(sim) {
    sim.api.adjustFaith = (area, dFaith, dFear) => adjustFaith(sim, area, dFaith, dFear);
    sim.events.on('deed', (d) => onDeed(sim, d));
    sim.events.on('form:changed', (e) => {
      // a god stepping out of an animal skin in plain sight is a sign in itself
      const st = sim.state;
      if (!st || !st.civ.alive || !e) return;
      const F = living(st).faith;
      if (e.form) { F.formT = st.time.t; return; }
      if (st.time.t - num(F.aweT, -1e9) < 3) { adjustFaith(sim, { x: F.aweX, z: F.aweZ, r: 40 }, 5, 2); F.manifestT = st.time.t; F.signX = F.aweX; F.signZ = F.aweZ; }
    });
  },
  newGame(sim) { const F = living(sim.state).faith; F.lastDeedT = sim.state.time.t; },
  afterLoad(sim) { living(sim.state); },
  step(sim, dt) {
    const st = sim.state, L = living(st), F = L.faith, P = st.people, n = P.length, t = st.time.t;
    if (!st.civ.alive) return;
    if (t >= num(F.statsT)) {
      const el = clamp(t - num(F.statsLast, t - 2), 0.25, 20);
      F.statsLast = t; F.statsT = t + 2;
      cityTick(sim, el);
      if (st.god.manifest && !F.manifest) epiphany(sim);
      F.manifest = !!st.god.manifest;
    }
    if (st.god.form && t >= num(F.formT)) { F.formT = t + 1; formPresence(sim, 1); }
    if (!n) return;
    F.acc += (n * dt) / PASS;
    let visits = Math.floor(F.acc);
    if (visits <= 0) return;
    F.acc -= visits;
    if (visits > n) visits = n;
    const env = faithSystem._env;
    env.F = F; env.floor = num(F.floor, 12); env.decay = num(F.decay, 0.9 / DAY);
    env.shrines = census(sim).shrines; env.dread = aspect(st, 'dread_aspect') > 0;
    const ph = st.time.dayPhase;
    env.prayHour = Math.abs(ph - 0.27) < 0.05 || Math.abs(ph - 0.73) < 0.05 ? 3 : ph > 0.3 && ph < 0.7 ? 0.5 : 0.1;
    for (let v = 0; v < visits; v++) {
      if (F.cursor >= P.length) F.cursor = 0;
      const p = P[F.cursor++];
      if (p && p.alive && p.civId === 0 && !p.shape) personPass(sim, p, PASS, env);
    }
  },
  _env: { F: null, floor: 12, decay: 0, shrines: [], dread: false, prayHour: 1 },
};
