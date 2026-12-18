// Shared helpers for the divine unit tests (not a test file).
// soloSim(): a Simulation that runs ONLY the divine system, so powers and hazards are exercised through the compat
// fallbacks. fullSim(): the whole registered simulation (whatever the neighbours provide today).
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { RNG } from '../../src/core/rng.js';
import { newId } from '../../src/sim/state.js';
import { heightAt, slopeAt, sculpt } from '../../src/sim/world.js';
import { systems as divineSystems } from '../../src/sim/divine/index.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { CREATURE_BY_ID } from '../../src/sim/data/creatures.js';

/** Is a real civ core registered (the whole simulation) rather than the divine system alone? */
export const whole = (sim) => typeof sim.api.spawnPerson === 'function';

/** A Simulation with only the divine system registered. */
export function soloSim(opts = {}) {
  const sim = Object.create(Simulation.prototype);
  sim.events = new EventBus(); sim.state = null; sim.rng = new RNG(1); sim.api = {}; sim.debug = {};
  sim.systems = divineSystems;
  for (const s of sim.systems) if (s.init) s.init(sim);
  sim.newGame({ seed: opts.seed || 7, godId: opts.godId || 'zeus', peopleId: 'pedioi' });
  return sim;
}
export function fullSim(opts = {}) {
  const sim = new Simulation();
  sim.newGame({ seed: opts.seed || 7, godId: opts.godId || 'zeus', peopleId: 'pedioi' });
  return sim;
}
export function run(sim, seconds, dt = 0.25) { for (let t = 0; t < seconds - 1e-9; t += dt) sim.step(dt); }

const dry = (w, x, z) => heightAt(w, x, z) > 6;
/** A flat, dry, gently sloped inland spot, deterministic for a seed (land for at least 320 m to the east, 150 m every other way), flattened so fixtures sit level. */
export function meadow(sim, flatten = 160) {
  const w = sim.state.world;
  // with a real civilization present, the place is where its people live — as it is
  if (whole(sim)) { const c = sim.state.civ.center; return { x: c.x, z: c.z, h: heightAt(w, c.x, c.z) }; }
  for (let r = 100; r < 900; r += 40) for (let a = 0; a < 16; a++) {
    const x = Math.cos(a * 0.3927 + 1) * r, z = 250 + Math.sin(a * 0.3927 + 1) * r;
    const h = heightAt(w, x, z);
    if (h > 12 && h < 70 && slopeAt(w, x, z) < 0.2 && dry(w, x + 150, z) && dry(w, x - 150, z) && dry(w, x, z + 150) && dry(w, x, z - 150) && dry(w, x + 230, z) && dry(w, x + 320, z)) {
      if (flatten) sculpt(w, x, z, flatten, 'flatten', 1, h);
      sim.state.civ.center = { x, z };
      return { x, z, h };
    }
  }
  throw new Error('no meadow found');
}
/** Open water near the island. */
export function seaSpot(sim) {
  const w = sim.state.world;
  for (let r = 900; r < 1500; r += 20) if (heightAt(w, r, 0) < w.seaLevel - 8) return { x: r, z: 0 };
  throw new Error('no sea found');
}

// ── fixtures: made through the owning module when it is present, else schema-true records pushed into the state ──
export function person(sim, x, z, o = {}) {
  const st = sim.state;
  if (whole(sim)) return sim.api.spawnPerson({ x, z, sex: 'f', age: 30, health: 100, hunger: 20, faith: 40, fear: 5, ...o });
  const p = { id: newId(st), civId: 0, x, z, heading: 0, speed: 0, sex: 'f', age: 30, role: 'idle', task: '', anim: 'idle', health: 100, hunger: 20, faith: 40, fear: 5,
    homeId: null, workId: null, tx: x, tz: z, carry: null, sick: 0, burning: 0, hero: false, name: 'Test ' + st.nextId,
    look: { skin: 0, hair: 0, cloth: 0, height: 1, build: 1 }, urge: null, shape: null, alive: true, deadT: 0, ...o };
  st.people.push(p);
  return p;
}
export function crowd(sim, n, x, z, r, o = {}) {
  const out = [];
  for (let i = 0; i < n; i++) { const a = i * 2.399963, d = r * Math.sqrt((i + 0.5) / n); out.push(person(sim, x + Math.cos(a) * d, z + Math.sin(a) * d, o)); }
  return out;
}
export function building(sim, type, x, z, o = {}) {
  const st = sim.state, def = BUILDING_BY_ID[type];
  if (whole(sim)) { const made = sim.api.spawnBuilding(type, x, z, { civId: 0, complete: true }); Object.assign(made, o); if (type === 'farm' && made.data.growth === undefined) made.data.growth = 0.3; return made; }
  const b = { id: newId(st), type, civId: 0, x, z, y: heightAt(st.world, x, z), rot: 0, progress: 1, hp: def.hp, maxHp: def.hp, status: 'active', fire: 0, seed: 1, blessedUntil: 0, data: {}, ...o };
  if (type === 'farm' && b.data.growth === undefined) b.data.growth = 0.3;
  st.buildings.push(b);
  return b;
}
export function creature(sim, type, x, z, o = {}) {
  const st = sim.state, def = CREATURE_BY_ID[type];
  if (typeof sim.api.spawnCreature === 'function') { const { owner = 'wild', stance, ...rest } = o; return Object.assign(sim.api.spawnCreature(type, x, z, { owner, stance, count: 1 }), rest); }
  const c = { id: newId(st), type, x, z, y: heightAt(st.world, x, z), heading: 0, speed: 0, stance: def.temper, owner: 'wild', hp: def.hp, maxHp: def.hp, scale: 1, anim: 'idle',
    target: null, order: null, homeX: x, homeZ: z, possessed: false, alive: true, deadT: 0, bornT: st.time.t, data: {}, ...o };
  st.creatures.push(c);
  return c;
}
export function fauna(sim, type, x, z, o = {}) {
  const st = sim.state;
  if (typeof sim.api.spawnFauna === 'function') { const made = sim.api.spawnFauna(type, x, z, 1, {}); if (Array.isArray(made) && made[0]) return Object.assign(made[0], { x, z }, o); }
  const f = { id: newId(st), type, x, z, y: heightAt(st.world, x, z), heading: 0, speed: 0, anim: 'idle', hp: 30, herd: 1, alive: true, deadT: 0, penId: null, ...o };
  st.fauna.push(f);
  return f;
}
export function trees(sim, n, x, z, r, o = {}) {
  const st = sim.state, out = [];
  for (let i = 0; i < n; i++) { const a = i * 2.399963, d = r * Math.sqrt((i + 0.5) / n); const t = { id: newId(st), x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, kind: 'oak', scale: 1, state: 0, ...o }; st.world.trees.push(t); out.push(t); }
  st.world.treeVersion++;
  return out;
}
/** A small town on the meadow: houses, farms, a shrine, soldiers, scholars. Returns {m, people, buildings}. */
export function town(sim, n = 40) {
  const m = meadow(sim);
  if (whole(sim)) {
    const st = sim.state, own = st.people.filter((p) => p.alive && p.civId === 0);
    if (own.length < n) crowd(sim, n - own.length, m.x, m.z, 40);
    return { m, people: st.people.filter((p) => p.alive && p.civId === 0), buildings: st.buildings.filter((b) => b.civId === 0 && b.status !== 'ruin') };
  }
  const bs = [];
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; bs.push(building(sim, i % 2 ? 'roundhouse' : 'shelter', m.x + Math.cos(a) * 30, m.z + Math.sin(a) * 30)); }
  bs.push(building(sim, 'farm', m.x + 60, m.z), building(sim, 'farm', m.x - 60, m.z), building(sim, 'shrine', m.x, m.z + 50), building(sim, 'campfire', m.x, m.z));
  const people = crowd(sim, n, m.x, m.z, 40);
  people.forEach((p, i) => { p.role = ['farmer', 'soldier', 'scholar', 'builder', 'priest'][i % 5]; });
  sim.state.civ.stats.pop = n; sim.state.civ.radius = 80;
  return { m, people, buildings: bs };
}
/** Every number reachable in the serialisable state is finite (Infinity allowed only where the schema allows it). */
export function assertFinite(sim, assert) {
  const st = sim.state;
  const bad = [];
  const walk = (v, path, depth) => {
    if (depth > 6 || v == null) return;
    if (typeof v === 'number') { if (v !== v) bad.push(path); else if (!Number.isFinite(v) && !/\.dur$|\.until$|\.amount$/.test(path)) bad.push(path + '=' + v); return; }
    if (typeof v !== 'object' || ArrayBuffer.isView(v)) return;
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) walk(v[i], `${path}[${i}]`, depth + 1); return; }
    for (const k in v) walk(v[k], path + '.' + k, depth + 1);
  };
  for (const k of ['time', 'weather', 'civ', 'people', 'buildings', 'creatures', 'fauna', 'hazards', 'god', 'boats']) walk(st[k], k, 0);
  for (const t of st.world.trees) if (t.x !== t.x || t.z !== t.z || t.scale !== t.scale) bad.push('tree');
  for (const n of st.world.nodes) if (n.x !== n.x || n.z !== n.z || n.amount !== n.amount) bad.push('node');
  const H = st.world.height, F = st.world.fertility;
  for (let i = 0; i < H.length; i++) if (H[i] !== H[i] || F[i] !== F[i]) { bad.push('world cell ' + i); break; }
  if (st.world.seaLevel !== st.world.seaLevel) bad.push('seaLevel');
  assert.deepEqual(bad.slice(0, 8), [], 'non-finite values in state');
}
