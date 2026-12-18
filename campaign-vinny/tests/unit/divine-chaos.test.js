// Soak and persistence: a chaos god casting at random for sixty days never throws or poisons the state with NaN;
// saves round-trip with hazards in flight (including the ones that never end); the run is deterministic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RNG } from '../../src/core/rng.js';
import { POWERS } from '../../src/sim/data/powers.js';
import { TIME } from '../../src/sim/data/ages.js';
import { Simulation } from '../../src/sim/sim.js';
import { systems as divineSystems } from '../../src/sim/divine/index.js';
import { soloSim, fullSim, whole, run, meadow, town, person, crowd, building, creature, fauna, trees, assertFinite } from './divine-kit.js';

const DAY = TIME.DAY_SECONDS;
const VARIANTS = { shape: ['beast', 'tree', 'stone', 'restore', 'host', 'harvest'], stance: ['guard', 'roam', 'ravage'], variant: ['heal', 'burn', 'spring', 'winter', 'release', 'ore', 'stone', 'marble'] };

/** Cast a random power at a random place (mostly near the city), with random options. Returns the power id. */
function chaosCast(sim, rng, pool) {
  const st = sim.state, c = st.civ.center, p = rng.pick(pool);
  const far = rng.chance(0.25), spread = far ? 1400 : 220;
  const target = { x: (far ? 0 : c.x) + rng.range(-spread, spread), z: (far ? 0 : c.z) + rng.range(-spread, spread) };
  if (p.target === 'unit' || rng.chance(0.1)) {
    const list = p.id === 'hero' || rng.chance(0.3) ? st.people : st.creatures;
    const e = list.length ? list[rng.int(0, list.length - 1)] : null;
    if (e) { target.entity = { kind: list === st.people ? 'person' : 'creature', id: e.id }; target.x = e.x; target.z = e.z; }
  }
  const opts = { shape: rng.pick(VARIANTS.shape), stance: rng.pick(VARIANTS.stance), variant: rng.pick(VARIANTS.variant) };
  if (p.mode === 'channel') {
    const n = rng.int(3, 25);
    for (let i = 0; i < n; i++) { const r = sim.castPower(p.id, { x: target.x + i * 2, z: target.z }, { ...opts, dt: 0.05, scale: rng.range(0.5, 2) }); assert.equal(typeof r.ok, 'boolean'); }
    if (rng.chance(0.8)) sim.castPower(p.id, target, { phase: 'end' });
  } else {
    const r = sim.castPower(p.id, target, opts);
    assert.equal(typeof r.ok, 'boolean', p.id);
    if (!r.ok) assert.equal(typeof r.reason, 'string', p.id);
  }
  return p.id;
}
/** New settlers, so that there is always something for the god to bless or break. */
function resettle(sim, rng) {
  const st = sim.state, c = st.civ.center;
  crowd(sim, 30, c.x + rng.range(-60, 60), c.z + rng.range(-60, 60), 50);
  for (let i = 0; i < 6; i++) building(sim, rng.pick(['shelter', 'roundhouse', 'farm', 'shrine', 'potter', 'fisher_hut']), c.x + rng.range(-90, 90), c.z + rng.range(-90, 90), rng.chance(0.3) ? { status: 'site', progress: 0.3, hp: 20 } : {});
  crowd(sim, 4, c.x + 150, c.z + rng.range(-80, 80), 6, { civId: 2, role: 'raider' });
  if (st.creatures.filter((v) => v.alive).length < 12) creature(sim, rng.pick(['minotaur', 'cyclops', 'harpy', 'hydra']), c.x + rng.range(-200, 200), c.z + rng.range(-200, 200), { stance: 'ravage' });
  fauna(sim, 'deer', c.x + rng.range(-150, 150), c.z + rng.range(-150, 150));
  trees(sim, 40, c.x + rng.range(-200, 200), c.z + rng.range(-200, 200), 60);
  // what no neighbour is here to clear away
  if (whole(sim)) return;
  st.people = st.people.filter((p) => p.alive || st.time.t - p.deadT < 240);
  st.creatures = st.creatures.filter((v) => v.alive || st.time.t - v.deadT < 60);
  st.fauna = st.fauna.filter((v) => v.alive);
  st.buildings = st.buildings.filter((b) => b.status !== 'ruin' || rng.chance(0.5));
}

function chaosRun(sim, days, seed, t) {
  const errors = []; t.mock.method(console, 'error', (...a) => errors.push(a.join(' ')));
  const rng = new RNG(seed), st = sim.state;
  meadow(sim);
  sim.debug.unlockAll();
  const calm = POWERS.filter((p) => p.id !== 'world_end' && p.id !== 'deluge');
  const cast = {}; let next = 1, casts = 0, maxHazards = 0;
  resettle(sim, rng);
  const total = days * DAY;
  for (let s = 0; s < total; s += 0.25) {
    if (st.time.t >= next) {
      // the last five days: everything, including the two world-enders
      const pool = s > total - 5 * DAY ? POWERS : calm, unused = casts % 4 === 0 ? pool.filter((p) => !cast[p.id]) : [];
      const id = chaosCast(sim, rng, unused.length ? unused : pool);
      cast[id] = (cast[id] || 0) + 1; casts++;
      next = st.time.t + rng.range(1.5, 6);
    }
    if (s % (2 * DAY) === 0 && s > 0 && s < total - 5 * DAY) resettle(sim, rng);
    sim.step(0.25);
    if (st.hazards.length > maxHazards) maxHazards = st.hazards.length;
    if (s % DAY === 0) assertFinite(sim, assert);
  }
  assert.deepEqual(errors, [], 'nothing was caught and logged');
  assertFinite(sim, assert);
  return { cast, casts, maxHazards };
}

test('sixty days of a chaos god (divine alone): never throws, never NaN, every power used, hazards stay bounded', (t) => {
  const sim = soloSim({ seed: 21 }), st = sim.state;
  const { cast, casts, maxHazards } = chaosRun(sim, 60, 99, t);
  assert.ok(casts > 1500, `${casts} casts`);
  for (const p of POWERS) assert.ok(cast[p.id] > 0, `${p.id} was cast`);
  assert.ok(maxHazards <= 320, `at most ${maxHazards} hazards at once`);
  assert.ok(st.time.t >= 60 * DAY - 1);
  assert.ok(st.god.level >= 20 && st.god.level <= 30);
  assert.ok(st.story.flags.worldEnded);
  assert.equal(st.people.filter((p) => p.alive && p.civId === 0).length, 0, 'the world-enders finished what they began');
  assert.ok(st.world.trees.length < 20000 && st.world.nodes.length < 2000 && st.creatures.length < 3000);
});

test('twenty days of a chaos god with the whole simulation present: never throws, never NaN', (t) => {
  const sim = fullSim({ seed: 33 });
  const { casts } = chaosRun(sim, 20, 5, t);
  assert.ok(casts > 400);
});

test('the same seed and the same hand give the same world (sim.rng is the only source of chance)', (t) => {
  const once = () => {
    const sim = soloSim({ seed: 4 });
    chaosRun(sim, 3, 17, t);
    const st = sim.state;
    let hsum = 0; for (let i = 0; i < st.world.height.length; i += 3) hsum += st.world.height[i];
    return JSON.stringify([st.god.xp, st.god.level, st.people.length, st.people.filter((p) => p.alive).length, st.hazards.map((h) => [h.kind, h.x, h.z, h.r]), st.world.trees.length, hsum, st.world.seaLevel]);
  };
  assert.equal(once(), once());
});

test('serialization round-trips with hazards in flight, including the ones that never end', () => {
  const sim = soloSim({ godId: 'poseidon' }), st = sim.state, { m } = town(sim);
  sim.debug.unlockAll();
  sim.castPower('spring', { x: m.x + 120, z: m.z });
  sim.castPower('flood', {});
  sim.castPower('meteor', { x: m.x + 250, z: m.z });
  sim.castPower('tornado', { x: m.x - 60, z: m.z });
  sim.castPower('sig_athena', m);
  sim.castPower('volcano', { x: m.x + 300, z: m.z + 40 });
  sim.castPower('fertility', m);
  sim.castPower('golden_age', {});
  sim.castPower('scorch', { x: m.x + 280, z: m.z - 60 }, { dt: 0.1, phase: 'start' });
  sim.castPower('deluge', {});
  run(sim, 6);
  const kinds = st.hazards.map((h) => h.kind).sort();
  for (const kind of ['spring', 'flood', 'meteor', 'tornado', 'volcano', 'blessing', 'deluge']) assert.ok(kinds.includes(kind), kind);
  const endless = st.hazards.filter((h) => h.dur === Infinity).map((h) => h.kind).sort();
  assert.deepEqual(endless, ['deluge', 'spring']);

  const snap = sim.serialize();
  const text = JSON.stringify(snap);
  assert.ok(!/NaN|null,"dur"/.test(text));
  assert.ok(text.includes('__inf'), 'Infinity is encoded, not lost');

  // a brand-new simulation restored from the JSON text
  const other = Object.create(Simulation.prototype);
  Object.assign(other, { events: new sim.events.constructor(), state: null, rng: new RNG(1), api: {}, debug: {}, systems: divineSystems });
  for (const s of other.systems) if (s.init) s.init(other);
  other.load(JSON.parse(text));
  const a = st, b = other.state;
  assert.deepEqual(b.hazards, a.hazards, 'every hazard is restored field for field');
  assert.deepEqual(b.hazards.filter((h) => h.dur === Infinity).map((h) => h.kind).sort(), endless, 'Infinity durations survive');
  assert.equal(b.civ.mods.golden.until, a.civ.mods.golden.until);
  assert.deepEqual(b.god, a.god);
  assert.equal(b.weather.kind, 'storm'); assert.equal(b.weather.forced.until, Infinity, 'the storm of the deluge is still endless');
  assert.equal(b.story.flags.worldEnded, 'deluge');
  assert.equal(other.api.isProtected(m.x, m.z), false, 'the deluge struck the Aegis down, and the load agrees');

  // both worlds go on identically from here
  other.rng.setState ? other.rng.setState(sim.rng.getState()) : (other.rng.s = sim.rng.s);
  const sea = [];
  for (const s of [sim, other]) { run(s, 150); sea.push(s.state.world.seaLevel); }
  assert.ok(sea[0] > 300 && sea[0] === sea[1], `both seas stand at ${sea[0]} / ${sea[1]}`);
  assert.deepEqual(other.state.hazards.map((h) => h.kind).sort(), sim.state.hazards.map((h) => h.kind).sort());
  assert.equal(other.state.people.filter((p) => p.alive).length, 0);
  assert.equal(other.state.civ.alive, false);
  assertFinite(other, assert);
});

test('a save taken mid-flood restores the true sea bed when the flood ends after loading', () => {
  const sim = soloSim(), st = sim.state; meadow(sim);
  sim.debug.unlockAll();
  const base = st.world.seaLevel;
  sim.castPower('flood', {});
  sim.api.spawnHazard('aegis', 0, 0, { dur: Infinity });
  run(sim, 80);
  assert.ok(st.world.seaLevel > base + 8);
  sim.load(JSON.parse(JSON.stringify(sim.serialize())));
  const now = sim.state;
  assert.notEqual(now, st);
  assert.ok(now.world.seaLevel > base + 8);
  assert.equal(sim.api.isProtected(0, 0), true, 'the Aegis list is rebuilt on load');
  assert.equal(now.hazards.find((h) => h.kind === 'aegis').dur, Infinity);
  run(sim, 140);
  assert.equal(now.world.seaLevel, base);
  assert.deepEqual(now.hazards.map((h) => h.kind), ['aegis']);
  // a held channel does not leak across a load
  sim.castPower('scorch', { x: 0, z: 0 }, { dt: 0.1, phase: 'start' });
  sim.load(JSON.parse(JSON.stringify(sim.serialize())));
  run(sim, 2);
  assert.equal(sim.state.hazards.filter((h) => h.kind === 'sunray').length, 0);
});
