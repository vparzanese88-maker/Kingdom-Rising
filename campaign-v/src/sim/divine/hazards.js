// DIVINE — the area-hazard engine. A hazard is an area effect that lives in the world for a while (state.hazards):
// fires, storms, floods, blessings, plagues, the end of the world. The kinds and their `data` fields are the canonical
// table of ARCHITECTURE 9.3 — the effects renderer draws exactly these.
//
// Each kind is a small spec { every, init?, move?, tick?, end? } in ./hazards/*.js:
//   init(h, E)            once, before the hazard is added. Return false to veto it, or another hazard to merge into it.
//   move(h, E, dt, age)   every sim step (cheap: positions, phases)
//   tick(h, E, dt, age)   every `every` seconds with the accumulated dt (the heavy part: area queries, damage, XP)
//   end(h, E)             once, when it lapses or is removed
// Private scratch fields live in h.data next to the canonical ones (tk: tick accumulator, powerId: the power it came from).
//
// Events: 'hazard:added' {h} · 'hazard:removed' {h} · 'impact' {kind,x,y,z,r} · 'world:seaLevel' {level}
// PURE JS. Deterministic (sim.rng only).
import { heightAt } from '../world.js';
import { newId } from '../state.js';
import { clamp, fin, EDGE } from './env.js';
import { ELEMENT_HAZARDS } from './hazards/elements.js';
import { SKY_HAZARDS } from './hazards/sky.js';
import { SEA_HAZARDS } from './hazards/sea.js';
import { EARTH_HAZARDS } from './hazards/earth.js';
import { AURA_HAZARDS } from './hazards/auras.js';
import { DOOM_HAZARDS } from './hazards/doom.js';

/**
 * The canonical kinds. `r` and `dur` are the defaults used when spawnHazard is given none; `data` lists the fields the
 * renderer may rely on (see ARCHITECTURE 9.3). dur may be Infinity (lives until removed).
 */
export const HAZARD_KINDS = [
  { kind: 'fire', r: 14, dur: 34, desc: 'Ground / forest fire patch. Grows, spreads downwind over dry grass and trees, dies in rain. r grows then shrinks.', data: {} },
  { kind: 'lava', r: 16, dur: 46, desc: 'A flowing lava patch that runs downhill, burning everything, and cools to new rock.', data: { vx: 'm/s', vz: 'm/s' } },
  { kind: 'tornado', r: 30, dur: 45, desc: 'A wandering funnel: uproots trees, throws mortals, wrecks roofs.', data: { vx: 'm/s', vz: 'm/s' } },
  { kind: 'meteor', r: 70, dur: 11, desc: 'A star falls (phase "fall", fallTime s) then strikes (phase "impact"): crater, shock, fire, star-metal.', data: { phase: "'fall'|'impact'", fallTime: 's', fromX: 'm', fromY: 'm', fromZ: 'm' } },
  { kind: 'firestorm', r: 150, dur: 14, desc: 'Burning stones rain on the area.', data: {} },
  { kind: 'wave', r: 140, dur: 60, desc: 'A wall of water travelling from the sea toward a place. (x,z) is the moving crest; r its half-width.', data: { fromX: 'm', fromZ: 'm', dirX: 'unit', dirZ: 'unit', travelled: 'm', length: 'm', height: 'm' } },
  { kind: 'whirlpool', r: 90, dur: 40, desc: 'A maelstrom on the sea dragging ships, swimmers and sea-beasts under.', data: {} },
  { kind: 'flood', r: 0, dur: 200, desc: 'The sea rises to `peak`, holds, then withdraws to `base` (drives world.seaLevel).', data: { peak: 'm', base: 'm' } },
  { kind: 'quake', r: 160, dur: 7, desc: 'The ground shakes: buildings break by distance, cliffs slide.', data: {} },
  { kind: 'volcano', r: 180, dur: 90, desc: 'An eruption: a cone grows toward its plan (an island with a beach in the sea), lava runs once the vent is above the water, ash darkens the sky.', data: { height: 'm grown so far', target: 'm to grow', plan: 'world.volcanoPlan (fixed at the cast)', sub: '1 while the vent is under the sea' } },
  { kind: 'miasma', r: 60, dur: 60, desc: 'A drifting plague cloud that infects mortals and kills animals.', data: {} },
  { kind: 'blessing', r: 90, dur: 60, desc: 'A benevolent aura with a real, timed effect per type.', data: { type: "'heal'|'harvest'|'hearth'|'rainbow'|'fertility'|'inspire'|'fury'|'charis'|'fertile'|'bounty'" } },
  { kind: 'curse', r: 100, dur: 120, desc: 'Blight: crops blacken, trees die, soil sours, mortals weaken.', data: {} },
  { kind: 'terror', r: 80, dur: 12, desc: 'Blind panic: mortals and beasts flee the place.', data: {} },
  { kind: 'petrify', r: 45, dur: 3, desc: 'Gorgon flash: everything living in the circle turns to stone.', data: {} },
  { kind: 'chasm', r: 130, dur: 30, desc: 'The pit of Tartarus opens (open 0→1), swallows what stands there (boats over it sink), closes to a scar. Carved to a plan fixed at its first stroke (data.plan, world.sculpt \'plan\'): never below the sea, a torn lip where the ground is low.', data: { open: '0..1' } },
  { kind: 'aegis', r: 260, dur: 300, desc: 'A protective dome: nothing inside can be harmed; fire, plague and enemies are driven out.', data: {} },
  { kind: 'spring', r: 60, dur: Infinity, desc: 'A sacred spring: the land around greens, the sick are eased. Long-lived.', data: {} },
  { kind: 'hunt', r: 180, dur: 45, desc: 'The Wild Hunt sweeping round the circle (angle) after monsters, raiders, predators and the impious.', data: { angle: 'radians', hx: 'm', hz: 'm' } },
  { kind: 'gate', r: 110, dur: 40, desc: "A gate of the underworld: 'host' sends the dead out as shades, 'harvest' calls the living down.", data: { shape: "'host'|'harvest'" } },
  { kind: 'sunbeam', r: 120, dur: 40, desc: "Apollo's lowered sun: 'heal' mends and ripens, 'burn' scorches. Drives weather.sunBoost.", data: { variant: "'heal'|'burn'" } },
  { kind: 'sunray', r: 26, dur: Infinity, desc: "Helios' glare: a channelled beam re-positioned every frame while held (removed on release).", data: { last: 'sim time of the last refresh' } },
  { kind: 'judgement', r: 220, dur: 5, desc: 'A hundred thunderbolts in one breath; nothing beneath is left standing.', data: { bolts: 'bolts thrown so far' } },
  { kind: 'worldend', r: 1500, dur: Infinity, desc: 'The apocalypse: everything at once, escalating with phase 0→1, then a dead world.', data: { powerId: 'power id', phase: '0..1' } },
  { kind: 'deluge', r: 1500, dur: Infinity, desc: 'The sea rises and does not stop (drives world.seaLevel) until only the highest peaks remain.', data: { phase: '0..1', level: 'm', base: 'm' } },
];
export const HAZARD_BY_KIND = Object.fromEntries(HAZARD_KINDS.map((k) => [k.kind, k]));

const SPECS = { ...ELEMENT_HAZARDS, ...SKY_HAZARDS, ...SEA_HAZARDS, ...EARTH_HAZARDS, ...AURA_HAZARDS, ...DOOM_HAZARDS };
/** Soft cap on the cheap, self-multiplying kinds; hard cap on everything. */
export const SOFT_CAP = 150, HARD_CAP = 320;
const MULTIPLYING = { fire: 1, lava: 1 };
/** Kinds that are never retired to make room: the god's shelters and springs, and the ends of the world. */
const KEEP = { aegis: 1, spring: 1, worldend: 1, deluge: 1, flood: 1, sunray: 1 };
/**
 * Which hazard gives way when the world is full: spreading fire and lava first, then the world's and creatures' own
 * effects, then the god's older destructive ones, and blessings last. Lower = retired sooner; null = never.
 */
function evictRank(h) {
  if (KEEP[h.kind] || (h.data && h.data.doom) || !(h.dur > 0)) return null;
  if (MULTIPLYING[h.kind]) return 0;
  if (h.source !== 'god') return 1;
  if (h.kind === 'blessing') return 3;
  return 2;
}

/** @param {ReturnType<import('./env.js').createEnv>} E */
export function createHazards(E) {
  const sim = E.sim;
  let stepping = false;

  function refreshAegis() {
    const A = E.aegis; A.length = 0;
    if (!sim.state) return;
    const H = sim.state.hazards;
    for (let i = 0; i < H.length; i++) if (H[i].kind === 'aegis' && H[i].dur > 0) A.push(H[i]);
  }

  /**
   * Begin an area effect. opts: {r?, dur?, power?, source?: 'god'|'world'|'creature'|'titan', data?}.
   * Returns the Hazard (possibly an existing one it merged into) or null if it cannot exist there.
   */
  function spawnHazard(kind, x, z, opts = {}) {
    const st = sim.state;
    if (!st) return null;
    const base = HAZARD_BY_KIND[kind] || { r: 60, dur: 60 }, spec = SPECS[kind];
    const H = st.hazards;
    if (H.length >= HARD_CAP || (MULTIPLYING[kind] && H.length >= SOFT_CAP)) {
      // A fire or lava patch spreading on its own (inside the hazard step) simply does not spread further. Anything
      // else — a cast above all — always takes effect: the oldest, least important hazard gives way to it.
      if (stepping || !makeRoom(H, MULTIPLYING[kind] ? MULTIPLYING : null)) return null;
    }
    x = clamp(fin(x), -EDGE, EDGE); z = clamp(fin(z), -EDGE, EDGE);
    const dur = opts.dur === Infinity ? Infinity : fin(opts.dur, base.dur);
    const h = {
      id: 0, kind, x, z, y: Math.max(heightAt(st.world, x, z), st.world.seaLevel),
      r: Math.max(0, fin(opts.r, base.r)), t0: st.time.t, dur: dur > 0 ? dur : base.dur, power: Math.max(0.05, fin(opts.power, 1)),
      source: opts.source || 'god', data: { ...(opts.data || {}) },
    };
    if (h.data.powerId === undefined && h.source === 'god' && E.acting) h.data.powerId = E.acting;
    h.data.tk = 0;
    // a hazard spawned from outside any cast (another module's call) still acts under its own flags while it initialises
    const nested = E.acting !== null || stepping;
    if (!nested) E.begin(h.data.powerId, h.source === 'god', false);
    let verdict;
    try { verdict = spec && spec.init ? spec.init(h, E) : undefined; } finally { if (!nested) E.done(); }
    if (verdict === false) return null;
    if (verdict && typeof verdict === 'object') return verdict;
    h.id = newId(st);
    H.push(h);
    if (kind === 'aegis') refreshAegis();
    E.emit('hazard:added', { h });
    return h;
  }

  /** Retire one hazard to make room (only kinds in `only`, if given). Returns true if one gave way. */
  function makeRoom(H, only) {
    let best = null, bestRank = Infinity;
    for (let i = 0; i < H.length; i++) {
      const o = H[i];
      if (only && !only[o.kind]) continue;
      const rank = evictRank(o);
      if (rank === null) continue;
      if (rank < bestRank || (rank === bestRank && o.t0 < best.t0)) { best = o; bestRank = rank; }
    }
    if (!best) return false;
    const nested = E.acting !== null;
    if (!nested) E.begin(best.data.powerId, best.source === 'god', !!best.data.doom);
    try { finish(best, -1); } finally { if (!nested) E.done(); }
    return true;
  }

  function finish(h, index) {
    const H = sim.state.hazards;
    const i = index >= 0 && H[index] === h ? index : H.indexOf(h);
    if (i < 0) return;
    H.splice(i, 1);
    const spec = SPECS[h.kind];
    if (spec && spec.end) spec.end(h, E);
    if (h.kind === 'aegis') refreshAegis();
    E.emit('hazard:removed', { h });
  }

  /** End a hazard now (its end handler runs). Safe to call from anywhere, including from inside a hazard tick. */
  function removeHazard(id) {
    const st = sim.state;
    if (!st) return false;
    const h = st.hazards.find((v) => v.id === id);
    if (!h) return false;
    if (stepping) { h.dur = 0; if (h.kind === 'aegis') refreshAegis(); return true; }
    const nested = E.acting !== null;
    if (!nested) E.begin(h.data.powerId, h.source === 'god', !!h.data.doom);
    try { finish(h, -1); } finally { if (!nested) E.done(); }
    return true;
  }
  /** Mark a hazard to end at the engine's next visit (used by hazard code on itself or on others). */
  function expire(h) { if (h) { h.dur = 0; if (h.kind === 'aegis') refreshAegis(); } }

  /** Advance every hazard by dt sim-seconds. */
  function step(dt) {
    const st = sim.state, H = st.hazards, t = st.time.t;
    if (!H.length) return;
    refreshAegis();
    stepping = true;
    try {
      for (let i = H.length - 1; i >= 0; i--) {
        const h = H[i];
        if (!h) continue;
        const spec = SPECS[h.kind], d = h.data || (h.data = {});
        const age = t - h.t0;
        E.begin(d.powerId, h.source === 'god', !!d.doom);
        if (spec && h.dur > 0 && age < h.dur) {
          if (spec.move) spec.move(h, E, dt, age);
          if (spec.tick) {
            d.tk = fin(d.tk) + dt;
            if (d.tk >= spec.every) { const acc = d.tk; d.tk = 0; spec.tick(h, E, acc, age); }
          }
        }
        if (!(h.dur > 0) || age >= h.dur || h.x !== h.x || h.z !== h.z) finish(h, H[i] === h ? i : -1);
        E.done();
      }
    } finally { stepping = false; E.done(); }
  }

  E.spawn = spawnHazard;
  E.expire = expire;
  E.remove = removeHazard;
  return { spawnHazard, removeHazard, step, refreshAegis, expire };
}
