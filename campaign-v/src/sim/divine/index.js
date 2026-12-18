// THE GOD — experience and levels, every divine power, and the area-hazard engine. PURE JS (runs in node).
//
//   god.js      XP tracks, levels, unlocks, skill points, aspects, mastery           (state.god)
//   cast.js     castPower: target resolution, channels, mastery, 'power:cast'
//   powers/     one small handler per power, grouped by domain
//   hazards.js  the hazard engine + HAZARD_KINDS; hazards/ holds the behaviour of each kind  (state.hazards)
//   env.js      the shared environment: aegis- and mercy-aware damage helpers that measure effect → XP
//   compat.js   every call into another owner's module, with a minimal state fallback
//
// sim.api:   castPower(powerId, target, opts) · canCast(powerId, target?) · awardXp(track, amount, reason, x?, z?) · buyAspect(aspectId)
//            powerRadius(powerId) · powerInfo(powerId) · powerFootprint(powerId, x, z) · spawnHazard(kind, x, z, opts) · removeHazard(id) · isProtected(x, z)
//            isBlessedGround(x, z) · mercyApplies(p)  (extras for the civ core / living world; see the bottom of this file)
// sim.debug: setLevel(n) · unlockAll()
// State fields added: weather.divineDark, weather.divineSun (this module's share of weather.darkness / sunBoost),
//            story.flags.worldEnded / worldEndedT, civ.flags.crisis* (crisis watch), person.lost (corpse gone for good).
// Events (see each file): god:xp, god:levelup, god:unlock, god:aspect, god:mastery, god:manifest, power:cast, deed, hazard:added,
//            hazard:removed, impact, lightning (fallback), world:heightChanged, world:treesChanged, world:seaLevel,
//            world:fertilityChanged, world:nodesChanged, log.
import { createEnv, fin, smooth } from './env.js';
import { createHazards, HAZARD_KINDS, HAZARD_BY_KIND } from './hazards.js';
import { createCaster, HANDLERS } from './cast.js';
import { driveSea } from './hazards/sea.js';
import { levelForXp, rankForUses, rankMult, youngMult } from './god.js';
import { BUILDING_BY_ID } from '../data/buildings.js';
import { TIME } from '../data/ages.js';
import { createFootprint } from './footprint.js';

/** For the HUD and the tests: the hazard table, the power handlers, and the pure progression helpers. */
export { HAZARD_KINDS, HAZARD_BY_KIND, HANDLERS as POWER_HANDLERS, levelForXp, rankForUses, rankMult, youngMult };

/** The divine runtime of each Simulation (environment, hazard engine, caster). Created in init(). */
const RT = new WeakMap();

/** XP for witnessing the civilization enter age n (index into AGES). */
const ageXp = (age) => 120 + 60 * Math.max(0, fin(age));

// ── the sky this module darkens or lights ──────────────────────────────────────────────────────────
// Hazards never write weather.darkness / sunBoost themselves; once per step the wanted values are read off the hazard
// list and eased in. weather.divineDark / divineSun remember this module's own share, so that a weather system (or the
// story) driving the same fields is neither fought nor left with a stale value when the hazard ends.
function driveSky(E, dt) {
  const st = E.state, W = st.weather, H = st.hazards, t = st.time.t;
  let dark = 0, sun = 0;
  for (let i = 0; i < H.length; i++) {
    const h = H[i];
    if (!(h.dur > 0)) continue;
    if (h.kind === 'worldend') dark = 1;
    else if (h.kind === 'deluge') dark = Math.max(dark, 0.7);
    else if (h.kind === 'volcano') { const p = (t - h.t0) / h.dur; dark = Math.max(dark, 0.75 * smooth(0, 0.12, p)); }
    else if (h.kind === 'judgement') dark = Math.max(dark, 0.5);
    else if (h.kind === 'sunbeam') sun = 1;
  }
  const prevD = fin(W.divineDark), prevS = fin(W.divineSun);
  if (dark > 0 || prevD > 0) {
    const cur = dark > prevD ? Math.min(dark, prevD + 0.5 * dt) : Math.max(dark, prevD - 0.012 * dt);   // falls fast, clears slowly (ash lingers)
    W.darkness = fin(W.darkness) <= prevD + 1e-6 ? cur : Math.max(fin(W.darkness), cur);
    W.divineDark = cur;
  }
  if (sun > 0 || prevS > 0) {
    const cur = sun > prevS ? Math.min(sun, prevS + 0.8 * dt) : Math.max(sun, prevS - 0.4 * dt);
    W.sunBoost = fin(W.sunBoost) <= prevS + 1e-6 ? cur : Math.max(fin(W.sunBoost), cur);
    W.divineSun = cur;
  }
}

// ── the crisis watch: XP for a civilization pulled back from the brink ─────────────────────────────
// (each told in turn, by the count of crises the god has turned: no one rescue reads like the last)
export const CRISES = [
  { key: 'Famine', saved: 'saved from famine', text: ['The famine has passed. They know whose hand fed them.',
    'The hungry season is over, and the bowls are full again. No one in the city thinks it was luck.',
    'Bread again, and enough of it. They are telling their children who to thank.'] },
  { key: 'Plague', saved: 'saved from plague', text: ['The sickness has burned itself out. They know whose hand healed them.',
    'The fever has left the city. The healers say they did little; the people agree, and look up.',
    'The last of the sick are on their feet. The ash-marks are being washed from the doors, with prayers.'] },
  { key: 'Fire', saved: 'saved from fire', text: ['The fires are out. They know whose hand quenched them.',
    'The smoke is clearing and the city still stands. They know who held back the flames.',
    'Only embers now. The bucket-lines stand down and stare at the sky.'] },
  { key: 'Siege', saved: 'saved from the sword', text: ['The enemy is gone. They know whose hand turned them back.',
    'The raiders have fled, or fallen. The city counts its walls and its children, and gives thanks.',
    'The war-band is broken. They are singing on the walls tonight, and the song has your name in it.'] },
];
function crisisNow(E, key) {
  const st = E.state, civ = st.civ, s = civ.stats, pop = Math.max(1, fin(s.pop));
  if (!civ.alive || fin(s.pop) < 6) return false;
  if (key === 'Famine') { let hungry = 0, n = 0; for (const p of st.people) if (p.alive && p.civId === 0) { n++; if (p.hunger > 70) hungry++; } return n >= 6 && hungry > n * 0.3; }
  if (key === 'Plague') return fin(s.sick) > Math.max(3, pop * 0.18);
  if (key === 'Fire') { let n = 0; for (const b of st.buildings) if (b.civId === 0 && b.status === 'burning') n++; return n >= 3; }
  let foes = 0; const r = fin(civ.radius, 80) + 120;
  for (const p of st.people) if (p.alive && p.civId !== 0 && Math.hypot(p.x - civ.center.x, p.z - civ.center.z) < r && E.ops.isHostile(p)) foes++;
  return foes >= 3;
}
function watchCrises(E) {
  const st = E.state, flags = st.civ.flags, t = st.time.t;
  for (const c of CRISES) {
    const k = 'crisis' + c.key, on = crisisNow(E, c.key);
    if (on && !flags[k]) { flags[k] = t; flags[k + 'Help'] = 0; }
    else if (!on && flags[k]) {
      // it ended: if the god's good deeds fell inside it, the rescue is theirs
      if (flags[k + 'Help'] > 0 && st.civ.alive && t - flags[k] > 8) {
        const pop = fin(st.civ.stats.pop);
        E.god.award('grace', 60 + pop * 0.3, c.saved, st.civ.center.x, st.civ.center.z, { kill: false, prayer: false });
        const n = fin(st.god.deeds && st.god.deeds.crisesAverted);
        E.god.deed('crisesAverted');
        E.log(c.text[n % c.text.length], 'divine', st.civ.center.x, st.civ.center.z);
      }
      flags[k] = 0; flags[k + 'Help'] = 0;
    }
  }
}

// ── the prosperity watch: XP for a people that thrives under a helping hand ───────────────────────────
/**
 * Grace XP for one day of prosperity: a quiet day, the new mortals and the new roofs, at most PROSPER_MAX. It matters
 * most to a young god (the young god's boost applies; a great city's later days add little to a god of thirty levels).
 */
export function prosperityXp(born, built) {
  return Math.min(PROSPER_MAX, PROSPER_DAY + Math.max(0, born) * PROSPER_SOUL + Math.max(0, built) * PROSPER_ROOF);
}
const PROSPER_DAY = 6, PROSPER_SOUL = 4, PROSPER_ROOF = 2, PROSPER_MAX = 30, PROSPER_WINDOW = 2;   // (window in days)
/**
 * Once a day: a city that grew (more people than ever, more roofs standing than ever) while the god had helped it
 * within the last two days, and had not harmed it, earns the god grace XP — a helping god levels by the city it
 * keeps, not only by the prayers it happens to answer. What grew under a harming god is not banked for later.
 */
function watchProsperity(E) {
  const st = E.state, civ = st.civ, flags = civ.flags, day = st.time.day;
  if (!civ.alive || fin(flags.prosperDay, -1) === day) return;
  const first = !(flags.prosperDay >= 0);
  flags.prosperDay = day;
  const pop = fin(civ.stats.pop);
  let roofs = 0;
  for (const b of st.buildings) if (b.civId === 0 && b.status !== 'ruin' && b.status !== 'site' && b.progress >= 1) roofs++;
  const born = pop - fin(flags.prosperPop, pop), built = roofs - fin(flags.prosperRoofs, roofs);
  flags.prosperPop = Math.max(fin(flags.prosperPop, pop), pop); flags.prosperRoofs = Math.max(fin(flags.prosperRoofs, roofs), roofs);
  if (first || pop < 4) return;
  const t = st.time.t, DAY = TIME.DAY_SECONDS;
  const helped = t - fin(flags.graceT, -1e9) < PROSPER_WINDOW * DAY, harmed = t - fin(flags.harmT, -1e9) < PROSPER_WINDOW * DAY;
  if (!helped || harmed) return;
  E.god.award('grace', prosperityXp(born, built), 'the people prosper', civ.center.x, civ.center.z, { kill: false, prayer: false });
}

/**
 * Weather the god has decreed to stand (the storm over an ended world, Demeter's winter without end) comes back when
 * something shorter-lived — an ash cloud, a passing shower — has pushed it aside and lapsed.
 */
function standingWeather(E) {
  const st = E.state, W = st.weather;
  if (W.forced && W.forced.until > st.time.t) return;
  if (st.story.flags && st.story.flags.worldEnded) E.ops.setWeather('storm', Infinity);
  else if (st.time.seasonLock === 3 && st.civ.mods.demeter) E.ops.setWeather('snow', Infinity);
}

/**
 * Beloved: "temples rise faster". Sacred buildings under construction gain a quarter of a builder's labour per rank,
 * through the civ core's own labour call when it offers one (sim.api.addLabour), else directly; never past the last
 * stroke, which stays with the mortals (their core finishes the building and announces it).
 */
function belovedTemples(E, el) {
  const rank = E.god.aspect('beloved');
  if (!(rank > 0)) return;
  const st = E.state, api = E.sim.api;
  for (const b of st.buildings) {
    if (b.civId !== 0 || b.status !== 'site' || !(b.progress > 0) || !(b.progress < 0.98)) continue;
    const def = BUILDING_BY_ID[b.type];
    if (!def || def.cat !== 'faith') continue;
    const seconds = el * 0.25 * rank;
    if (api.addLabour) api.addLabour(b, seconds);
    else b.progress = Math.min(0.98, b.progress + seconds / Math.max(1, fin(def.work, 100)));
  }
}

/** If the world has been ended and no one is left, and no other system has said so, pronounce the civilization dead. */
function pronounce(E) {
  const st = E.state, civ = st.civ, ended = st.story.flags && st.story.flags.worldEnded;
  if (!ended || !civ.alive) return;
  for (const p of st.people) if (p.alive && p.civId === 0) return;
  if (st.time.t - fin(st.story.flags.worldEndedT) < 20) return;
  civ.alive = false;
  E.emit('civ:died', { cause: ended, byGod: true });
}

const SLOW = 4;
const system = {
  id: 'divine',
  init(sim) {
    const E = createEnv(sim);
    const hazards = createHazards(E);
    const caster = createCaster(E, hazards);
    const rt = { E, hazards, caster };
    RT.set(sim, rt);
    const god = E.god, api = sim.api;

    api.castPower = caster.castPower;
    api.canCast = caster.canCast;
    /** Grant XP from outside (prayers answered, story rewards). reason containing "prayer" gets The God Who Answers. */
    api.awardXp = (track, amount, reason, x, z) => god.award(track, amount, reason, x, z);
    api.buyAspect = god.buyAspect;
    api.powerRadius = god.powerRadius;
    api.powerInfo = god.powerInfo;
    /** What a power would reach if cast at (x, z): ring, Trident wound, how many of the god's people stand in it (footprint.js). */
    api.powerFootprint = createFootprint(sim, god);
    api.spawnHazard = hazards.spawnHazard;
    api.removeHazard = hazards.removeHazard;
    api.isProtected = (x, z) => { if (!sim.state) return false; hazards.refreshAegis(); return E.isProtected(x, z); };
    /** Under any benevolent aura (blessing, spring, aegis, healing sun)? */
    api.isBlessedGround = (x, z) => !!sim.state && E.isBlessed(x, z);
    /** Mercy aspect: should this mortal, about to die, be spared? (The civ core may ask before killing someone of a slow death.) */
    api.mercyApplies = (p) => !!sim.state && !!p && p.civId === 0 && god.aspect('mercy') > 0 && E.isBlessed(p.x, p.z) && !(sim.state.story.flags && sim.state.story.flags.worldEnded);

    sim.debug.setLevel = (n) => (sim.state ? god.setLevel(n) : 0);
    sim.debug.unlockAll = () => { if (sim.state) god.unlockAll(); };

    const ev = sim.events;
    ev.on('state:replaced', () => { caster.endSession(true); if (sim.state) { god.ensure(); hazards.refreshAegis(); } });
    // XP for the world: every age the mortals reach under the god's eye
    ev.on('age:advanced', (e) => {
      if (!sim.state || !e) return;
      const c = sim.state.civ.center;
      god.award('wonder', ageXp(e.age), 'a new age dawns', c.x, c.z, { kill: false, prayer: false });
      god.deed('agesWitnessed');
    });
    // The God Who Answers: answered prayers also deepen devotion
    ev.on('prayer:answered', (e) => {
      if (!sim.state) return;
      const r = god.aspect('answering_god'), pr = e && e.prayer;
      if (r > 0 && pr && !pr.dread && pr.x === pr.x && pr.z === pr.z) E.ops.adjustFaith({ x: pr.x, z: pr.z, r: 90 }, 3 * r, 0);
    });
    // deaths by the god's hand that were dealt by another module (the weather's bolt, a possessed beast, an animal form)
    ev.on('person:died', (e) => { if (sim.state && e && e.byGod && e.p) E.creditKill(e.p); });
    // a good deed done during a crisis marks the rescue as the god's
    ev.on('deed', (d) => {
      if (!sim.state || !d) return;
      const flags = sim.state.civ.flags;
      // the prosperity watch remembers when the god last helped, and last harmed, the people
      if (d.good === false && !d.passive) flags.harmT = sim.state.time.t;
      if (!d.good) return;
      if (!d.passive) flags.graceT = sim.state.time.t;
      for (const c of CRISES) if (flags['crisis' + c.key]) flags['crisis' + c.key + 'Help'] = 1;
    });
  },
  newGame(sim) { const rt = RT.get(sim); rt.caster.endSession(true); rt.E.god.ensure(); rt.hazards.refreshAegis(); },
  afterLoad(sim) { const rt = RT.get(sim); rt.caster.endSession(true); rt.E.god.ensure(); rt.hazards.refreshAegis(); },
  step(sim, dt) {
    const rt = RT.get(sim), E = rt.E;
    try {
      E.ops.stepFallbacks(dt);
      rt.hazards.step(dt);
      driveSea(E);
      driveSky(E, dt);
      // every 4 sim-seconds, keyed to the clock itself so that a loaded game ticks at the same instants as the one saved
      const t = sim.state.time.t;
      if (Math.floor(t / SLOW) !== Math.floor((t - dt) / SLOW)) { watchCrises(E); watchProsperity(E); pronounce(E); standingWeather(E); belovedTemples(E, SLOW); }
      E.ops.flushTrees();
      E.flushXp();
    } catch (err) {
      console.error('[divine] step failed', err);
      E.done();
    }
  },
};

export const systems = [system];
