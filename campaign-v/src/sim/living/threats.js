// LIVING WORLD — THE THREATS DIRECTOR: the world acts on its own. Quiet stretches, then a crisis, scaled by the age's
// `threat` (data/ages.js): harsh winters, failed harvests, droughts and storms, plague, wildfire, beast attacks, rare
// earthquakes, raids, civil strife and usurpation, and — in the ages of Wonders and Aether — a monster out of the wilds.
// Every crisis is announced by an OMEN in the log some hours before it strikes, so a watching god can step in, and none
// is sized to wipe a healthy city out by itself: the director holds its hand while the city is already reeling — thinned,
// grieving, raided, sick or burning, wrecked within the last days and not yet rebuilt — and stacks nothing on the Titan of
// the finale (nor for some days after it), nor on a monster of the wilds loose near the city. (A monster breaks at most a
// share of the city: beasts/rampage.js.)
//
// sim.debug.spawnThreat(kind) → {ok, kind, detail}   kinds: raid, plague, wildfire, famine, beasts, strife, quake,
//                                                   monster, drought, winter, storm, war   (strikes at once, no omen)
// Events emitted: 'threat:omen' {kind, at} · 'threat:strike' {kind, x, z}
import { AGES } from '../data/ages.js';
import { CREATURE_BY_ID } from '../data/creatures.js';
import { heightAt } from '../world.js';
import { living, DAY, clamp, clamp100, num, d2, lerp, randomLand, fill, fresh, riotWeariness } from './util.js';
import { log, setMod, addResource, igniteBuilding, igniteTree, treesNear, damageBuilding, damagePerson, killPerson, urge, isProtected, sateCreature } from './compat.js';
import { census } from './census.js';
import { startOutbreak } from './sickness.js';
import { beastRaid } from './fauna.js';
import { launchRaid, anyRaid } from './raids.js';
import { angriestRival } from './rivals.js';
import { adjustFaith, mood, emigrate } from './faith.js';
import { OMENS, STRIKES, RELIEF, SECESSION, MONSTER_GONE, vars } from './texts.js';

const KINDS = ['raid', 'plague', 'wildfire', 'famine', 'beasts', 'strife', 'quake', 'monster', 'drought', 'winter', 'storm', 'war'];
const MONSTERS = [['harpy', 3], ['minotaur', 3], ['chimera', 2], ['cyclops', 1.5], ['hydra', 0.6]];
const isCitizen = (p) => p.civId === 0 && !p.shape;

function threatOf(st) { return AGES[clamp(st.civ.age | 0, 0, AGES.length - 1)].threat; }
/** A creature's name as it reads mid-sentence: 'a harpy flock', 'the minotaur' (true names such as Pegasus keep their capital). */
export function proseName(def) {
  if (!def) return 'beast';
  return def.properName ? def.name : String(def.name).toLowerCase();
}
function say(sim, bank, extra, kind, x, z) { log(sim, fill(fresh(sim, bank), { ...vars(sim), ...(extra || {}) }), kind, x, z); }
function struck(sim, kind, x, z) {
  const st = sim.state, D = living(st).director;
  D.last[kind] = st.time.day; D.lastKind = kind; D.count++;
  sim.events.emit('threat:strike', { kind, x, z });
}

/**
 * Impose world weather for a crisis. The god's hold on the sky outranks the director: returns false (and changes
 * nothing) while weather the director did not set itself is being forced. No weather system → true (mods only).
 */
function sky(sim, D, threat, kind, dur) {
  const w = sim.state.weather, t = sim.state.time.t;
  if (!sim.api.setWeather) return true;
  const mine = D.sky && D.sky.until > t && w.forced && w.forced.kind === D.sky.kind;
  if (w.forced && w.forced.until > t && !mine) return false;
  if (!sim.api.setWeather(kind, dur)) return true;
  D.sky = { threat, kind, until: t + dur };
  return true;
}
/** The sky the director imposed has been changed by another hand (the god's): the affliction it carried ends early. */
function relieve(sim, D) {
  const st = sim.state, threat = D.sky.threat;
  D.sky = null;
  if (!(D.active[threat] > st.time.t)) return;
  delete D.active[threat];
  setMod(st, threat, null);
  if (RELIEF[threat]) say(sim, RELIEF[threat], null, 'good', st.civ.center.x, st.civ.center.z);
}

// ── the strikes ─────────────────────────────────────────────────────────────────────────────────
const STRIKE = {
  winter(sim, th) {
    const st = sim.state, D = living(st).director, dur = DAY * (1.5 + th * 1.5);
    if (!sky(sim, D, 'winter', 'snow', dur)) return { ok: false, detail: 'the god holds the sky' };
    setMod(st, 'winter', { farm: 0.25, hunger: 1.2, health: 0.8, until: st.time.t + dur });
    D.active.winter = st.time.t + dur;
    say(sim, STRIKES.winter, null, 'bad', st.civ.center.x, st.civ.center.z);
    return { ok: true, detail: `${(dur / DAY).toFixed(1)} days` };
  },
  famine(sim, th) {
    const st = sim.state, D = living(st).director, dur = DAY * (2 + th * 4), k = census(sim);
    setMod(st, 'blight', { farm: 0.3 - 0.15 * th, until: st.time.t + dur });
    D.active.famine = st.time.t + dur;
    const lost = num(st.civ.res.food) * (0.2 + 0.45 * th);
    addResource(sim, 'food', -lost);
    for (const b of k.farms) if (b.data && typeof b.data.growth === 'number') b.data.growth *= 0.3;
    say(sim, STRIKES.famine, null, 'bad', k.farms.length ? k.farms[0].x : st.civ.center.x, k.farms.length ? k.farms[0].z : st.civ.center.z);
    return { ok: true, detail: `${Math.round(lost)} food spoiled` };
  },
  drought(sim, th) {
    const st = sim.state, D = living(st).director, dur = DAY * (2 + th * 2);
    if (!sky(sim, D, 'drought', 'drought', dur)) return { ok: false, detail: 'the god holds the sky' };
    setMod(st, 'drought', { farm: 0.45, until: st.time.t + dur });
    D.active.drought = st.time.t + dur;
    say(sim, STRIKES.drought, null, 'bad', st.civ.center.x, st.civ.center.z);
    return { ok: true, detail: `${(dur / DAY).toFixed(1)} days` };
  },
  storm(sim, th) {
    const st = sim.state, c = st.civ.center, rng = sim.rng, D = living(st).director;
    if (!sky(sim, D, 'storm', 'storm', DAY * (0.4 + th * 0.5))) return { ok: false, detail: 'the god holds the sky' };
    if (!sim.api.setWeather) {
      // no weather system: the gale still tears at roofs
      const B = st.buildings;
      for (let i = 0; i < B.length; i++) { const b = B[i]; if (b.civId === 0 && b.status === 'active' && rng.chance(0.12 * th)) damageBuilding(sim, b, b.maxHp * rng.range(0.05, 0.15), 'storm'); }
    }
    say(sim, STRIKES.storm, null, 'bad', c.x, c.z);
    return { ok: true };
  },
  plague(sim, th) {
    const st = sim.state, k = census(sim), D = living(st).director;
    const n = clamp(Math.round(2 + k.pop * 0.05 * (0.5 + th)), 2, 24);
    const made = startOutbreak(sim, n, 0.9 + th * 0.7, undefined, undefined, th);
    if (!made) return { ok: false, detail: 'no one to infect' };
    D.active.plague = st.time.t + DAY * 3;
    const sick = st.people.find((p) => p.alive && p.civId === 0 && p.sick > 0);
    say(sim, STRIKES.plague, { n: made }, 'bad', sick ? sick.x : st.civ.center.x, sick ? sick.z : st.civ.center.z);
    return { ok: true, detail: `${made} infected`, x: sick ? sick.x : 0, z: sick ? sick.z : 0 };
  },
  wildfire(sim, th) {
    const st = sim.state, rng = sim.rng, c = st.civ.center, T = st.world.trees, rad = num(st.civ.radius, 60);
    let seed = null;
    for (let i = 0; i < 300 && T.length && !seed; i++) {
      const t = T[Math.floor(rng.next() * T.length)];
      if (t.state !== 0) continue;
      const d = Math.sqrt(d2(t.x, t.z, c.x, c.z));
      if (d > rad + 40 && d < rad + 380) seed = t;
    }
    if (seed) {
      const near = treesNear(sim, seed.x, seed.z, 22 + th * 14);
      let lit = 0;
      for (let i = 0; i < near.length && lit < 4 + th * 8; i++) if (near[i].state === 0) { igniteTree(sim, near[i]); lit++; }
      if (sim.api.spawnHazard) sim.api.spawnHazard('fire', seed.x, seed.z, { r: 16 + th * 18, dur: 50 + th * 70, power: 0.45 + th * 0.5, source: 'world' });
      say(sim, STRIKES.wildfire, null, 'bad', seed.x, seed.z);
      return { ok: true, detail: `${lit} trees alight`, x: seed.x, z: seed.z };
    }
    // no forest within reach: a field or an outlying roof catches instead
    const k = census(sim), pool = k.farms.length ? k.farms : k.houses;
    if (!pool.length) return { ok: false, detail: 'nothing to burn' };
    let far = pool[0];
    for (const b of pool) if (d2(b.x, b.z, c.x, c.z) > d2(far.x, far.z, c.x, c.z)) far = b;
    if (!igniteBuilding(sim, far, 0.35 + th * 0.3)) return { ok: false, detail: 'protected' };
    if (sim.api.spawnHazard) sim.api.spawnHazard('fire', far.x, far.z, { r: 12 + th * 10, dur: 40 + th * 40, power: 0.4 + th * 0.4, source: 'world' });
    say(sim, STRIKES.wildfire, null, 'bad', far.x, far.z);
    return { ok: true, detail: 'a building is alight', x: far.x, z: far.z };
  },
  beasts(sim, th) {
    const st = sim.state, rng = sim.rng, c = st.civ.center, rad = num(st.civ.radius, 60);
    const lion = st.civ.age >= 2 && rng.chance(0.25 + th * 0.3);
    const n = lion ? Math.round(1 + th * 2.5) : Math.round(3 + th * 5);
    const spot = randomLand(sim, c.x, c.z, rad + 170, rad + 330, 30, 0.8);
    if (!spot) return { ok: false, detail: 'no way in' };
    const made = beastRaid(sim, lion ? 'lion' : 'wolf', spot.x, spot.z, n, DAY * (0.6 + th));
    if (!made.length) return { ok: false, detail: 'the wilds are empty' };
    say(sim, STRIKES.beasts, null, 'bad', spot.x, spot.z);
    return { ok: true, detail: `${made.length} ${lion ? 'lions' : 'wolves'}`, x: spot.x, z: spot.z };
  },
  quake(sim, th) {
    const st = sim.state, rng = sim.rng, c = st.civ.center, L = living(st);
    const [dx, dz] = rng.disc(num(st.civ.radius, 60) * 0.8);
    const x = c.x + dx, z = c.z + dz, r = 110 + th * 80;
    if (sim.api.spawnHazard) sim.api.spawnHazard('quake', x, z, { r, dur: 9 + th * 5, power: 0.3 + th * 0.45, source: 'world' });
    else {
      const B = st.buildings, r2 = r * r;
      for (let i = 0; i < B.length; i++) {
        const b = B[i];
        if (b.status === 'ruin' || d2(b.x, b.z, x, z) > r2) continue;
        damageBuilding(sim, b, b.maxHp * rng.range(0.06, 0.28) * (0.5 + th), 'quake');
      }
      const P = st.people;
      for (let i = 0; i < P.length; i++) {
        const p = P[i];
        if (!p.alive || d2(p.x, p.z, x, z) > r2 || !rng.chance(0.08) || isProtected(sim, p.x, p.z)) continue;
        damagePerson(sim, p, rng.range(8, 28) * (0.6 + th), 'quake');
      }
      sim.events.emit('impact', { kind: 'quake', x, y: heightAt(st.world, x, z), z, r });
    }
    adjustFaith(sim, null, 0, 6 + th * 8);
    L.faith.worldFear += 12;
    st.civ.stats.hubris = clamp100(num(st.civ.stats.hubris) - 6);
    say(sim, STRIKES.quake, null, 'bad', x, z);
    return { ok: true, x, z };
  },
  raid(sim) {
    const st = sim.state, th = threatOf(st);
    let r = angriestRival(st), party = null;
    if (r && (r.attitude < 20 || sim.rng.chance(th))) {
      r.attitude = Math.min(r.attitude, -45);
      party = launchRaid(sim, r, {});
      if (party && r.ai) r.ai.raidT = st.time.t + DAY * 5;
    }
    if (!party) { r = null; party = launchRaid(sim, null, {}); }
    if (!party) return { ok: false, detail: 'no road to the city' };
    return { ok: true, detail: `${party.data.n} raiders of ${party.data.name}`, x: party.x, z: party.z, partyId: party.id };
  },
  war(sim) {
    const st = sim.state, r = angriestRival(st);
    if (!r || !sim.api.adjustRival) return { ok: false, detail: 'no rival to fight' };
    sim.api.adjustRival(r.id, { relation: 'war' });
    log(sim, `${r.name} has declared war on ${st.civ.name || 'the city'}.`, 'bad', r.x, r.z);
    return { ok: true, detail: r.name, x: r.x, z: r.z };
  },
  strife(sim, th) {
    const st = sim.state, rng = sim.rng, civ = st.civ, s = civ.stats, k = census(sim), D = living(st).director, t = st.time.t;
    if (k.adults < 6) return { ok: false, detail: 'too few to quarrel' };
    // a city that has bled in its streets lately has less stomach for another fight: the same quarrel runs cooler
    const weary = riotWeariness(st, t);
    const heat = (clamp((45 - num(s.happiness, 50)) / 45, 0, 1) * 0.6 + clamp((num(s.hubris) - 50) / 50, 0, 1) * 0.5 + th * 0.25) * (1 - 0.12 * Math.min(2.5, weary));
    let gx = civ.center.x, gz = civ.center.z;
    for (const b of k.stores) { gx = b.x; gz = b.z; if (b.type === 'market') break; }
    const share = 0.15 + 0.25 * clamp(heat, 0, 1), dur = rng.range(40, 70);
    let rioters = 0, hurt = 0;
    const P = st.people;
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      if (!p.alive || !isCitizen(p) || p.age < 15) continue;
      if (p.role !== 'soldier' && p.role !== 'priest' && rng.chance(share)) { const [dx, dz] = rng.disc(16); urge(st, p, 'riot', dur, gx + dx, gz + dz); rioters++; }
      else if (rng.chance(0.03 + 0.05 * heat)) { damagePerson(sim, p, rng.range(12, 38), 'strife'); hurt++; }
    }
    addResource(sim, 'food', -num(civ.res.food) * (0.06 + 0.1 * heat));
    if (heat > 0.45) { const pool = k.stores.length && rng.chance(0.5) ? k.stores : k.houses; if (pool.length) igniteBuilding(sim, rng.pick(pool), 0.4 + heat * 0.3); }
    // in a great city a riot is the visible edge of a faction fight: knives in the lanes, and the losers leave
    let slain = 0, gone = 0;
    if (civ.age >= 2 && heat > 0.4 && k.pop >= 40) {
      const want = Math.min(40, Math.round(k.adults * 0.035 * heat * (0.6 + th)));
      for (let i = 0; i < want * 6 && slain < want; i++) {
        const p = P[Math.floor(rng.next() * P.length)];
        if (!p || !p.alive || !isCitizen(p) || p.age < 16 || p.hero || p.id === civ.leaderId || isProtected(sim, p.x, p.z)) continue;
        killPerson(sim, p, 'strife');
        if (!p.alive) slain++;
      }
      if (heat > 0.55) {
        const share = rng.range(0.04, 0.09) * (0.5 + th), losers = [];
        for (let i = 0; i < P.length; i++) { const p = P[i]; if (p.alive && isCitizen(p) && !p.hero && p.id !== civ.leaderId && p.role !== 'soldier' && rng.chance(share)) losers.push(p); }
        if (losers.length >= 3) gone = emigrate(sim, losers, false, null, SECESSION);
      }
    }
    setMod(st, 'strife', { work: 0.7 - 0.2 * clamp(heat, 0, 1), until: t + DAY * (1.5 + heat) });
    mood(st, -6, DAY * 2);
    D.active.strife = t + dur;
    say(sim, STRIKES.strife, null, 'bad', gx, gz);
    // a hated or merely unlucky ruler may not survive it
    const leader = civ.leaderId != null ? P.find((p) => p.id === civ.leaderId && p.alive) : null;
    if (leader && (num(s.hubris) > 70 || num(s.happiness, 50) < 25 || heat > 0.75) && rng.chance(0.6)) {
      killPerson(sim, leader, 'strife');
      civ.flags.usurped = num(civ.flags.usurped) + 1;
      say(sim, STRIKES.usurp, { name: leader.name || 'The leader' }, 'bad', leader.x, leader.z);
    }
    // blood in the agora humbles a proud city for a while — the more so after riot upon riot, and when the proudest
    // faction has gone into exile; then the city settles, and its pride grows back slowly (faith.js reads D.riotT)
    s.hubris = clamp100(num(s.hubris) - 18 - 9 * Math.min(2, weary) - (gone ? 8 : 0));
    D.riots = weary + 1; D.riotT = t;
    return { ok: true, detail: `${rioters} rioters, ${hurt} hurt, ${slain} killed, ${gone} gone into exile`, x: gx, z: gz };
  },
  monster(sim, th) {
    const st = sim.state, rng = sim.rng, c = st.civ.center, rad = num(st.civ.radius, 60);
    if (!sim.api.spawnCreature) return STRIKE.beasts(sim, Math.max(th, 0.8));
    const pool = MONSTERS.filter(([id]) => CREATURE_BY_ID[id] && (id !== 'hydra' || st.civ.age >= 5));
    let total = 0; for (const [, w] of pool) total += w;
    let pick = rng.next() * total, type = pool[0][0];
    for (const [id, w] of pool) { pick -= w; if (pick <= 0) { type = id; break; } }
    const spot = randomLand(sim, c.x, c.z, rad + 240, rad + 420, 30, 0.8);
    if (!spot) return { ok: false, detail: 'no way in' };
    const before = new Set();
    for (const c of st.creatures) before.add(c.id);
    const cr = sim.api.spawnCreature(type, spot.x, spot.z, { owner: 'wild', stance: 'ravage' });
    if (!cr) return STRIKE.beasts(sim, Math.max(th, 0.8));
    // a monster is a season of terror, not a siege without end: after some days it has had its fill and goes back
    const ids = [];
    for (const c of st.creatures) if (!before.has(c.id) && c.owner === 'wild') ids.push(c.id);
    const D = living(st).director;
    (D.monsters || (D.monsters = [])).push({ type, ids, until: st.time.t + DAY * rng.range(5, 8) * (1 + 0.4 * th) });
    say(sim, STRIKES.monster, { monster: proseName(CREATURE_BY_ID[type]) }, 'bad', spot.x, spot.z);
    living(st).faith.worldFear += 10;
    return { ok: true, detail: type, x: spot.x, z: spot.z };
  },
};

function strike(sim, kind, th) {
  const fn = STRIKE[kind];
  if (!fn || !sim.state) return { ok: false, kind, detail: 'unknown threat' };
  const res = fn(sim, num(th, threatOf(sim.state))) || { ok: false };
  res.kind = kind;
  if (res.ok) struck(sim, kind, num(res.x, sim.state.civ.center.x), num(res.z, sim.state.civ.center.z));
  return res;
}

// ── pacing ──────────────────────────────────────────────────────────────────────────────────────
function choose(sim, th, k) {
  const st = sim.state, civ = st.civ, s = civ.stats, D = living(st).director, season = st.time.season, day = st.time.day;
  const since = (kind) => day - num(D.last[kind], -99);
  const w = {};
  if ((season === 2 || season === 3) && since('winter') > 6) w.winter = 3;
  if ((season === 0 || season === 1) && th >= 0.3 && since('drought') > 8) w.drought = 2;
  if ((season === 1 || D.active.drought > st.time.t) && th >= 0.3) w.wildfire = 2;
  if ((season === 1 || season === 2) && k.farms.length && th >= 0.3 && since('famine') > 10) w.famine = 2;
  if (k.pop >= 25 && th >= 0.3 && since('plague') > 10) w.plague = 1.5 + th * 1.5 + clamp((k.pop - k.housing) / Math.max(10, k.pop), 0, 1) * 2;
  // small troubles fill the early ages; a great city has greater ones
  w.beasts = th < 0.3 ? 2.5 : 1.7 - th;
  w.storm = 1.3 - th;
  if (th >= 0.3 && since('quake') > 20) w.quake = 0.45;
  if (th >= 0.3 && since('raid') > 5) { const r = angriestRival(st); w.raid = 1.2 + th * 2 + (r && r.attitude < -20 ? 1.5 : 0); }
  if ((num(s.happiness, 50) < 40 || num(s.hubris) > 60) && since('strife') > 10 * (1 + 0.5 * riotWeariness(st))) w.strife = 3;
  if (civ.age >= 4 && since('monster') > 12) w.monster = 1.2;
  if (D.lastKind && w[D.lastKind]) w[D.lastKind] *= 0.3;
  let total = 0; for (const key in w) total += w[key];
  let pick = sim.rng.next() * total;
  for (const key in w) { pick -= w[key]; if (pick <= 0) return key; }
  return 'storm';
}
/**
 * A crisis the world is already in the middle of, which no new one may be stacked on: the Titan of the finale awake
 * (and RECOVER_TITAN days after it is gone), or a monster of the wilds loose and hunting near the city. Exported for tests.
 */
const RECOVER_TITAN = 6, RECOVER_WRECK = 4, MONSTER_R = 700;
export function besieged(sim) {
  const st = sim.state, t = st.time.t, T = st.story && st.story.titan;
  if (T && T.state === 'awake') return true;
  if (T && (T.state === 'fallen' || T.state === 'spared') && t - num(T.fallT, num(T.wakeT, -1e9)) < DAY * RECOVER_TITAN) return true;
  const D = living(st).director;
  if (D.monsters && D.monsters.length) {
    for (const m of D.monsters) for (const c of st.creatures) if (c.alive && m.ids.indexOf(c.id) >= 0 && c.stance === 'ravage') return true;
  }
  const c0 = st.civ.center, R2 = (num(st.civ.radius, 60) + MONSTER_R) ** 2;
  for (const c of st.creatures) {
    if (!c.alive || c.stance !== 'ravage' || (c.owner !== 'wild' && c.owner !== 'titan')) continue;
    if (d2(c.x, c.z, c0.x, c0.z) < R2) return true;
  }
  return false;
}
/** The city was wrecked lately (by anything: the director's crisis, a monster, the god) and has not yet rebuilt. */
function wrecked(sim, k) {
  const st = sim.state, D = living(st).director, t = st.time.t;
  const share = k.ruins / Math.max(1, k.ruins + k.buildings + k.sites);
  return t - num(D.wreckT, -1e9) < DAY * RECOVER_WRECK && (share > 0.12 || k.housing < k.pop * 0.75);
}
function reeling(sim, k) {
  // do not kick a city that is already down
  const st = sim.state, L = living(st), t = st.time.t;
  if (besieged(sim) || wrecked(sim, k)) return true;
  if (k.pop < 12 || k.pop < num(L.deaths.peakPop) * 0.3) return true;     // a remnant of what it was: let it rebuild
  let recent = 0;
  const rec = L.deaths.recent;
  for (let i = rec.length - 1; i >= 0 && t - rec[i].t < DAY * 2; i--) recent++;
  if (recent > Math.max(4, k.pop * 0.12)) return true;
  if (anyRaid(st)) return true;
  if (k.sick > k.pop * 0.15 || k.burning >= 3) return true;
  return false;
}
function winterBites(sim, th, el) {
  // the cold finds the old, the very young and the sick
  const st = sim.state, rng = sim.rng, P = st.people;
  const n = Math.max(1, Math.round(P.length * 0.004 * (0.5 + th) * el));
  for (let i = 0; i < n; i++) {
    const p = P[Math.floor(rng.next() * P.length)];
    if (!p || !p.alive || !isCitizen(p)) continue;
    if (!(p.age > 55 || p.age < 5 || p.sick > 0 || num(p.hunger) > 70)) continue;
    // a blessed hearth, or any god-given warmth, keeps the frost out
    let warm = false;
    for (const h of st.hazards) if ((h.kind === 'blessing' || h.kind === 'sunbeam') && d2(h.x, h.z, p.x, p.z) < h.r * h.r) { warm = true; break; }
    if (!warm) damagePerson(sim, p, rng.range(3, 7), 'cold');
  }
}

/** Monsters the director loosed whose days are up turn back to the wilds (if anything of them still lives). */
function sated(sim, D, t) {
  const st = sim.state;
  for (let i = D.monsters.length - 1; i >= 0; i--) {
    const m = D.monsters[i];
    if (t < num(m.until)) continue;
    D.monsters.splice(i, 1);
    let turned = 0;
    for (const c of st.creatures) if (m.ids.indexOf(c.id) >= 0 && sateCreature(sim, c)) turned++;
    const def = CREATURE_BY_ID[m.type];
    if (turned && def) say(sim, MONSTER_GONE, { monster: proseName(def) }, 'good', st.civ.center.x, st.civ.center.z);
  }
}

export const threatsSystem = {
  id: 'living-threats',
  init(sim) {
    /** Trigger a crisis now (tests, debugging, story beats). */
    sim.debug.spawnThreat = (kind) => {
      if (!sim.state) return { ok: false, kind, detail: 'no game' };
      if (KINDS.indexOf(kind) < 0) return { ok: false, kind, detail: `unknown threat (try: ${KINDS.join(', ')})` };
      return strike(sim, kind, Math.max(0.5, threatOf(sim.state)));
    };
  },
  newGame(sim) { const D = living(sim.state).director; D.nextT = sim.state.time.t + DAY * sim.rng.range(7, 11); D.tickT = 0; },
  afterLoad(sim) { living(sim.state); },
  step(sim) {
    const st = sim.state, L = living(st), D = L.director, t = st.time.t;
    if (t < num(D.tickT)) return;
    const el = clamp(t - num(D.lastT, t - 2), 0.25, 10);
    D.lastT = t; D.tickT = t + 2;
    if (!st.civ.alive) { D.pending.length = 0; return; }
    const th = threatOf(st), rng = sim.rng;
    for (const key in D.active) if (D.active[key] <= t) delete D.active[key];
    if (D.sky) { const f = st.weather.forced; if (D.sky.until <= t) D.sky = null; else if (sim.api.setWeather && (!f || f.kind !== D.sky.kind)) relieve(sim, D); }
    if (D.active.winter > t) winterBites(sim, th, el);
    if (D.monsters && D.monsters.length) sated(sim, D, t);
    // omens come due
    // (an omen that comes due while the Titan walks or a monster is loose does not come true: the greater terror
    //  swallows it, and the city is not made to face two at once)
    const siege = besieged(sim);
    for (let i = D.pending.length - 1; i >= 0; i--) {
      const p = D.pending[i];
      if (t < p.at) continue;
      D.pending.splice(i, 1);
      if (!siege) strike(sim, p.kind, p.th);
    }
    const k = census(sim);
    // the director remembers when the city last lost a building (it gives it time to rebuild: wrecked())
    if (num(k.ruins) > num(D.ruinsN)) D.wreckT = t;
    D.ruinsN = num(k.ruins);
    if (!k.pop) return;
    if (siege) { D.nextT = Math.max(num(D.nextT), t + DAY); return; }
    // unrest does not wait for the calendar
    const s = st.civ.stats;
    // (a proud city's riots come further apart as it wearies of them; a starving, miserable one does not wait)
    if ((num(s.happiness, 50) < 24 || num(s.hubris) > 85) && st.time.day - num(D.last.strife, -99) > (num(s.happiness, 50) < 24 ? 6 : 12 * (1 + 0.5 * riotWeariness(st, t))) && !D.pending.some((p) => p.kind === 'strife') && k.pop >= 12) {
      D.pending.push({ kind: 'strife', at: t + DAY * rng.range(0.3, 0.6), th });
      D.last.strife = st.time.day;
      log(sim, fill(fresh(sim, OMENS.strife), vars(sim)), 'info', st.civ.center.x, st.civ.center.z);
      sim.events.emit('threat:omen', { kind: 'strife', at: t + DAY * 0.4 });
    }
    if (t < D.nextT) return;
    if (D.pending.length || reeling(sim, k)) { D.nextT = t + DAY * rng.range(1, 2); return; }
    const kind = choose(sim, th, k);
    const at = t + DAY * rng.range(0.45, 0.9);
    D.pending.push({ kind, at, th });
    // nemesis: the prouder the city, the less the world spares it
    D.nextT = t + DAY * lerp(13, 4.5, th) * rng.range(0.7, 1.35) * (1 - 0.3 * clamp(num(s.hubris) / 100, 0, 1));
    const bank = OMENS[kind];
    if (bank) log(sim, fill(fresh(sim, bank), vars(sim)), 'info', st.civ.center.x, st.civ.center.z);
    sim.events.emit('threat:omen', { kind, at });
  },
};
