// Shared helpers for the beasts unit tests (not a test file itself).
//
// bareSim() builds a Simulation that runs ONLY the beasts systems, so these tests exercise the module standalone
// (every neighbour op goes through the fallbacks in src/sim/beasts/compat.js). fullSim() is the whole game.
import { EventBus } from '../../src/core/events.js';
import { RNG } from '../../src/core/rng.js';
import { createState, newId } from '../../src/sim/state.js';
import { heightAt, slopeAt, WORLD } from '../../src/sim/world.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { FORMS } from '../../src/sim/data/forms.js';
import { systems as beastSystems } from '../../src/sim/beasts/index.js';

export const DAY = 120;

// The real Simulation class gives serialize()/load(); if a neighbouring module cannot even be imported right now
// (parallel build), a minimal stand-in with the same stepping contract keeps the standalone tests running.
let SimClass = null;
try { SimClass = (await import('../../src/sim/sim.js')).Simulation; } catch { SimClass = null; }
export const hasFullSim = !!SimClass;

class Shell {
  newGame(opts) {
    this.state = createState(opts);
    this.rng = new RNG(this.state.seed ^ 0x51ed270b);
    for (const s of this.systems) if (s.newGame) s.newGame(this, opts);
    this.events.emit('state:replaced', { state: this.state, reason: 'new' });
    return this.state;
  }
  step(dt) {
    while (dt > 1e-6) {
      const h = Math.min(dt, 0.25), T = this.state.time;
      T.t += h; T.dayPhase += h / DAY;
      if (T.dayPhase >= 1) { T.dayPhase -= 1; T.day++; }
      for (const s of this.systems) if (s.step) s.step(this, h);
      dt -= h;
    }
  }
}

/** A simulation running only the beasts systems. opts: {seed, godId, allForms, wilds} */
export function bareSim(opts = {}) {
  const sim = SimClass ? Object.create(SimClass.prototype) : new Shell();
  sim.events = new EventBus(); sim.state = null; sim.rng = new RNG(1); sim.api = {}; sim.debug = {}; sim.systems = beastSystems;
  for (const s of sim.systems) if (s.init) s.init(sim);
  sim.newGame({ seed: opts.seed || 7, godId: opts.godId || 'zeus', peopleId: 'pedioi' });
  if (!opts.wilds) sim.api.setWildCreatures(false);
  if (opts.allForms !== false) for (const f of FORMS) sim.state.god.forms[f.id] = true;
  return sim;
}
/** The whole game (all systems), or null when a neighbour cannot be loaded or throws while starting. */
export function fullSim(opts = {}) {
  if (!SimClass) return null;
  try {
    const sim = new SimClass();
    sim.newGame({ seed: opts.seed || 7, godId: opts.godId || 'zeus', peopleId: 'pedioi' });
    return sim;
  } catch { return null; }
}

/** Record every event of the given types. Returns {type: payload[]}. */
export function record(sim, ...types) {
  const log = {};
  for (const t of types) { log[t] = []; sim.events.on(t, (p) => log[t].push(p)); }
  return log;
}

export function run(sim, seconds, dt = 0.25) { for (let left = seconds; left > 1e-9; left -= dt) sim.step(Math.min(dt, left)); }

/** A broad flat piece of dry land (a place a village could stand). Deterministic for a seed. */
export function findPlain(sim, minDist = 0) {
  const w = sim.state.world;
  for (let r = minDist; r < 900; r += 40) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, x = Math.sin(a) * r, z = 200 + Math.cos(a) * r;
      let ok = true;
      for (let dx = -80; dx <= 80 && ok; dx += 40) for (let dz = -80; dz <= 80 && ok; dz += 40) {
        const h = heightAt(w, x + dx, z + dz);
        if (h < 4 || h > 70 || slopeAt(w, x + dx, z + dz) > 0.22) ok = false;
      }
      if (ok) return { x, z };
    }
  }
  throw new Error('no plain found');
}
/** Open sea at least `depth` metres deep, as near to (x,z) as possible. */
export function findSea(sim, x = 0, z = 0, depth = 20) {
  const w = sim.state.world;
  for (let r = 0; r < 1500; r += 24) {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (Math.abs(px) > WORLD.HALF - 60 || Math.abs(pz) > WORLD.HALF - 60) continue;
      if (w.seaLevel - heightAt(w, px, pz) >= depth) return { x: px, z: pz };
    }
  }
  throw new Error('no sea found');
}
/** A point on the shore: land at (x,z), with the nearest deep water in direction (dx,dz) `dist` metres away. */
export function findShore(sim) {
  const w = sim.state.world;
  for (let a = 0; a < Math.PI * 2; a += 0.1) {
    let last = null;
    for (let r = 200; r < 1500; r += 4) {
      const x = Math.sin(a) * r, z = Math.cos(a) * r, h = heightAt(w, x, z);
      if (h > 1.5 && h < 12) last = { x, z, r };
      if (last && w.seaLevel - h > 6) { if (r - last.r < 90) return { x: last.x, z: last.z, dx: Math.sin(a), dz: Math.cos(a), dist: r - last.r, seaX: x, seaZ: z }; break; }
      if (h > 12) last = null;
    }
  }
  throw new Error('no shore found');
}

export function addPerson(sim, x, z, o = {}) {
  const st = sim.state;
  const p = { id: newId(st), civId: 0, x, z, heading: 0, speed: 0, sex: 'f', age: 25, role: 'idle', task: '', anim: 'idle', health: 100, hunger: 10,
    faith: 40, fear: 5, homeId: null, workId: null, tx: x, tz: z, carry: null, sick: 0, burning: 0, hero: false, name: 'Testia ' + st.nextId,
    look: { skin: 0, hair: 0, cloth: 0, height: 1, build: 1 }, urge: null, shape: null, alive: true, deadT: 0, ...o };
  st.people.push(p);
  return p;
}
export function addBuilding(sim, type, x, z, o = {}) {
  const st = sim.state, def = BUILDING_BY_ID[type];
  const b = { id: newId(st), type, civId: 0, x, z, y: heightAt(st.world, x, z), rot: 0, progress: 1, hp: def.hp, maxHp: def.hp, status: 'active', fire: 0, seed: 1, blessedUntil: 0, data: {}, ...o };
  st.buildings.push(b);
  return b;
}
export function addFauna(sim, type, x, z, o = {}) {
  const st = sim.state;
  const f = { id: newId(st), type, x, z, y: heightAt(st.world, x, z), heading: 0, speed: 0, anim: 'idle', hp: 30, herd: 0, alive: true, deadT: 0, penId: null, ...o };
  st.fauna.push(f);
  return f;
}
/** A small village on a plain: houses, a granary, a shrine, and n people. Sets civ.center. Returns {x, z, people, buildings}. */
export function village(sim, n = 12, at) {
  const spot = at || findPlain(sim);
  const st = sim.state;
  st.civ.center = { x: spot.x, z: spot.z }; st.civ.radius = 60; st.civ.res.food = 500;
  const buildings = [], people = [];
  buildings.push(addBuilding(sim, 'granary', spot.x + 14, spot.z));
  buildings.push(addBuilding(sim, 'shrine', spot.x - 14, spot.z + 6));
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; buildings.push(addBuilding(sim, 'roundhouse', spot.x + Math.sin(a) * 30, spot.z + Math.cos(a) * 30)); }
  for (let i = 0; i < n; i++) { const a = i * 2.4, r = 6 + (i % 5) * 4; people.push(addPerson(sim, spot.x + Math.sin(a) * r, spot.z + Math.cos(a) * r)); }
  return { x: spot.x, z: spot.z, people, buildings };
}

const NUM = ['x', 'y', 'z', 'heading', 'speed', 'hp', 'maxHp', 'scale', 'homeX', 'homeZ'];
/** Assert-friendly: the list of things wrong with a creature record ([] when it is sound). */
export function creatureProblems(c) {
  const bad = [];
  for (const k of NUM) if (!Number.isFinite(c[k])) bad.push(`${k}=${c[k]}`);
  if (Math.abs(c.x) > WORLD.HALF || Math.abs(c.z) > WORLD.HALF) bad.push('out of bounds');
  if (!['idle', 'walk', 'run', 'fly', 'swim', 'attack', 'roar', 'cast', 'die', 'sleep'].includes(c.anim)) bad.push(`anim=${c.anim}`);
  if (!['guard', 'roam', 'ravage', 'follow'].includes(c.stance)) bad.push(`stance=${c.stance}`);
  if (!['god', 'wild', 'titan', 'rival'].includes(c.owner)) bad.push(`owner=${c.owner}`);
  if (typeof c.alive !== 'boolean' || typeof c.possessed !== 'boolean') bad.push('flags');
  if (!c.data || typeof c.data !== 'object') bad.push('data');
  return bad;
}
export function formProblems(f) {
  const bad = [];
  for (const k of ['x', 'y', 'z', 'heading', 'pitch', 'vx', 'vy', 'vz']) if (!Number.isFinite(f[k])) bad.push(`${k}=${f[k]}`);
  if (Math.abs(f.x) > WORLD.HALF || Math.abs(f.z) > WORLD.HALF) bad.push('out of bounds');
  if (!['idle', 'walk', 'run', 'fly', 'glide', 'swim', 'attack', 'act'].includes(f.anim)) bad.push(`anim=${f.anim}`);
  if (typeof f.grounded !== 'boolean') bad.push('grounded');
  return bad;
}
/** Drive the form for `seconds` of real time at 60 fps with a constant input. */
export function drive(sim, seconds, input) { for (let i = 0, n = Math.round(seconds * 60); i < n; i++) sim.api.stepForm(1 / 60, input); }
