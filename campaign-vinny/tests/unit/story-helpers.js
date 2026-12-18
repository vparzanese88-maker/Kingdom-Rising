// Shared helpers for the story unit tests (not a test file itself).
import { Simulation } from '../../src/sim/sim.js';
import { newId } from '../../src/sim/state.js';
import { StoryCtx, ensureStory } from '../../src/sim/story/context.js';
import { systems as storySystems } from '../../src/sim/story/index.js';
import { EventBus } from '../../src/core/events.js';

export const DAY = 120;

/**
 * A Simulation that runs the story ALONE (no state yet: call newGame or load). The neighbouring systems are left out,
 * so these tests see the story's own logic and its fallbacks for missing neighbours, and stay deterministic whatever
 * the other modules do. Pass {full: true} for the real thing with every system (integration tests).
 */
export function blankSim(opts = {}) {
  const sim = new Simulation();
  if (opts.full) return sim;
  sim.events = new EventBus(); // drops the listeners, API and debug hooks the other systems installed
  sim.api = {};
  sim.debug = {};
  sim.systems = storySystems;
  for (const s of sim.systems) if (s.init) s.init(sim);
  return sim;
}

/** A simulation with a fresh run (story alone unless {full: true}). */
export function makeSim(opts = {}) {
  const sim = blankSim(opts);
  sim.newGame({ seed: opts.seed || 11, godId: opts.godId || 'zeus', peopleId: opts.peopleId || 'pedioi', god: opts.god });
  return sim;
}

export function addPerson(sim, o = {}) {
  const st = sim.state;
  const p = { id: newId(st), civId: 0, x: 0, z: 200, heading: 0, speed: 0, sex: 'f', age: 25, role: 'idle', task: '', anim: 'idle', health: 100, hunger: 10,
    faith: 40, fear: 5, homeId: null, workId: null, tx: 0, tz: 200, carry: null, sick: 0, burning: 0, hero: false, name: 'Testia ' + st.nextId,
    look: { skin: 0, hair: 0, cloth: 0, height: 1, build: 1 }, urge: null, shape: null, alive: true, deadT: 0, ...o };
  st.people.push(p);
  return p;
}
export function addBuilding(sim, type, o = {}) {
  const st = sim.state;
  const b = { id: newId(st), type, civId: 0, x: 20, z: 220, y: 0, rot: 0, progress: 1, hp: 200, maxHp: 200, status: 'active', fire: 0, seed: 1, blessedUntil: 0, data: {}, ...o };
  st.buildings.push(b);
  return b;
}
export function addRival(sim, o = {}) {
  const st = sim.state;
  const r = { id: 1 + st.rivals.length, name: 'Kyanopolis', x: 600, z: -300, pop: 80, strength: 40, age: 1, attitude: 0, relation: 'peace', alive: true, ...o };
  st.rivals.push(r);
  return r;
}
export function addCreature(sim, type, o = {}) {
  const st = sim.state;
  const c = { id: newId(st), type, x: 0, y: 0, z: -400, heading: 0, speed: 0, stance: 'ravage', owner: 'wild', hp: 1000, maxHp: 1000, scale: 1, anim: 'idle', target: null, order: null,
    homeX: 0, homeZ: 0, possessed: false, alive: true, deadT: 0, bornT: st.time.t, data: {}, ...o };
  st.creatures.push(c);
  return c;
}

/** A populated mid-game world: people (one sick, one child), buildings of the story's landmark types, a rival, a leader. */
export function populate(sim) {
  const st = sim.state;
  st.civ.name = 'Chrysopedion';
  st.civ.center = { x: 0, z: 200 };
  for (let i = 0; i < 24; i++) addPerson(sim, { x: (i % 6) * 6 - 15, z: 190 + Math.floor(i / 6) * 6, sex: i % 2 ? 'm' : 'f', age: i === 0 ? 6 : 18 + i, sick: i === 3 ? 2 : 0 });
  st.civ.leaderId = st.people[5].id;
  st.civ.stats.pop = 24; st.civ.stats.peakPop = 30;
  for (const t of ['stone_circle', 'shrine', 'granary', 'potter', 'temple', 'great_temple', 'observatory', 'citadel', 'gnomon_tower', 'harbor', 'academy']) addBuilding(sim, t);
  addRival(sim);
  st.civ.res.food = 200; st.civ.res.aether = 50;
  return sim;
}

/** Give the sim the neighbour API the finale needs (the beasts module's spawnCreature), as a tiny stand-in. */
export function mockBeasts(sim) {
  const calls = [];
  sim.api.spawnCreature = (type, x, z, o = {}) => {
    calls.push({ type, x, z, o });
    const c = addCreature(sim, type, { x, z, owner: o.owner || 'god', stance: o.stance || 'guard', hp: 60000, maxHp: 60000, data: o.data || {} });
    sim.events.emit('creature:spawned', { c });
    return c;
  };
  return calls;
}

export function ctxOf(sim) { ensureStory(sim.state); const c = new StoryCtx(sim); c.refresh(); return c; }
export function advance(sim, seconds) { let left = seconds; while (left > 1e-6) { const h = Math.min(0.25, left); sim.step(h); left -= h; } }
export function advanceDays(sim, days) { advance(sim, days * DAY); }
/** Collect every event of the given types into an array of [type, payload]. */
export function record(sim, types) {
  const out = [];
  for (const t of types) sim.events.on(t, (p) => out.push([t, p]));
  return out;
}
