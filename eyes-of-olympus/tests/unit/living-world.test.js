// Living world · the threats director, long unattended runs, persistence and the step budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import { makeSim, village, run, checkSane, DAY } from './living-kit.js';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { systems as livingSystems } from '../../src/sim/living/index.js';
import { living } from '../../src/sim/living/util.js';

const THREATS = ['raid', 'plague', 'wildfire', 'famine', 'beasts', 'strife', 'quake', 'monster', 'drought', 'winter'];
const citizens = (st) => st.people.filter((p) => p.alive && p.civId === 0);

test('the module exports its systems in a fixed order with unique ids', () => {
  assert.ok(Array.isArray(livingSystems) && livingSystems.length >= 7);
  const ids = livingSystems.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const s of livingSystems) assert.ok(typeof s.id === 'string' && s.id.startsWith('living-'));
});

test('debug.spawnThreat triggers every kind of crisis, each with a real effect', () => {
  for (const kind of THREATS) {
    const sim = makeSim({ seed: 21 });
    const st = sim.state;
    village(sim, { pop: 60, soldiers: 6, food: 3000, houses: 10 });
    st.civ.age = 2;
    run(sim, DAY);
    const before = { food: st.civ.res.food, fauna: st.fauna.length, parties: living(st).parties.length, mods: Object.keys(st.civ.mods).length, sick: citizens(st).filter((p) => p.sick > 0).length, log: st.log.length, fear: st.civ.stats.fear };
    const strikes = [];
    sim.events.on('threat:strike', (e) => strikes.push(e));
    const res = sim.debug.spawnThreat(kind);
    assert.equal(res.ok, true, `${kind}: ${res.detail}`);
    assert.equal(res.kind, kind);
    assert.equal(strikes.length, 1);
    assert.equal(strikes[0].kind, kind);
    assert.ok(st.log.length > before.log, `${kind} is announced`);
    run(sim, 30);
    const after = { food: st.civ.res.food, fauna: st.fauna.length, parties: living(st).parties.length, mods: Object.keys(st.civ.mods).length, sick: citizens(st).filter((p) => p.sick > 0).length };
    const hurt = citizens(st).some((p) => p.health < 100) || st.buildings.some((b) => b.civId === 0 && (b.hp < b.maxHp || b.status === 'burning' || b.status === 'ruin'));
    const changed = after.food < before.food - 1 || after.fauna > before.fauna || after.parties > before.parties || after.mods > before.mods || after.sick > before.sick || hurt || citizens(st).some((p) => p.urge);
    assert.ok(changed, `${kind} changed the world`);
    for (let d = 0; d < 5; d++) { run(sim, DAY); checkSane(sim); }
  }
  const sim = makeSim({ seed: 21 });
  village(sim, { pop: 20 });
  const bad = sim.debug.spawnThreat('nonsense');
  assert.equal(bad.ok, false);
  assert.doesNotThrow(() => sim.debug.spawnThreat());
});

test('the director foreshadows with an omen, escalates with the ages, and spares a city that is already down', () => {
  const count = (age, days) => {
    const sim = makeSim({ seed: 33 });
    village(sim, { pop: 80, soldiers: 12, food: 99999, houses: 14 });
    sim.state.civ.age = age;
    const omens = [], strikes = [];
    sim.events.on('threat:omen', (e) => omens.push({ ...e, t: sim.state.time.t }));
    sim.events.on('threat:strike', (e) => strikes.push({ ...e, t: sim.state.time.t }));
    for (let d = 0; d < days; d++) { run(sim, DAY); for (const p of sim.state.people) if (p.civId === 0 && p.alive) { p.hunger = 10; p.health = Math.max(p.health, 70); } }
    return { omens, strikes, sim };
  };
  const early = count(0, 60), late = count(5, 60);
  assert.ok(early.strikes.length >= 2, `even the Stone Age has its troubles (${early.strikes.length})`);
  assert.ok(late.strikes.length > early.strikes.length, `later ages are harder (${early.strikes.length} → ${late.strikes.length})`);
  assert.ok(early.strikes[0].t > DAY * 6, 'the first days are quiet');
  for (const r of [early, late]) {
    assert.ok(r.omens.length >= r.strikes.length * 0.6, 'crises are foreshadowed');
    for (const o of r.omens) assert.ok(o.at > o.t, 'the omen comes before the blow');
  }
  // mercy: a village of ten is left alone
  const sim = makeSim({ seed: 34 });
  village(sim, { pop: 10, food: 99999 });
  sim.state.civ.age = 5;
  let n = 0;
  sim.events.on('threat:omen', () => n++);
  for (let d = 0; d < 30; d++) { run(sim, DAY); for (const p of sim.state.people) if (p.civId === 0 && p.alive) p.hunger = 10; }
  assert.equal(n, 0, 'the director does not kick a remnant');
});

test('150 days unattended: nothing throws, nothing goes NaN, the world stays in bounds', () => {
  const sim = makeSim({ seed: 77 });
  const st = sim.state;
  village(sim, { pop: 120, soldiers: 14, priests: 3, food: 5000, houses: 24, stores: 2 });
  const seen = new Set();
  sim.events.on('threat:strike', (e) => seen.add(e.kind));
  let died = 0;
  sim.events.on('civ:died', () => died++);
  for (let d = 0; d < 150; d++) {
    st.civ.age = Math.min(5, Math.floor(d / 25));                          // walk through every age's threat level
    for (let i = 0; i < DAY * 4; i++) sim.step(0.25);
    for (const p of st.people) if (p.civId === 0 && p.alive) p.hunger = Math.min(p.hunger, 40);   // (no civ core here to feed them)
    checkSane(sim);
    assert.ok(st.people.length < 2500 && st.fauna.length < 700 && st.prayers.length <= 12 && living(st).parties.length < 30 && st.boats.length < 30, `nothing leaks (day ${d})`);
  }
  assert.ok(seen.size >= 5, `a variety of crises struck (${[...seen]})`);
  assert.ok(died <= 1);
  assert.ok(st.log.length <= 200);
});

test('a run with every neighbouring module in place holds together for 12 days', () => {
  const sim = new Simulation();
  sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  const st = sim.state;
  for (const kind of ['beasts', 'plague', 'raid']) assert.doesNotThrow(() => sim.debug.spawnThreat && sim.debug.spawnThreat(kind));
  for (let d = 0; d < 12; d++) { for (let i = 0; i < DAY * 4; i++) sim.step(0.25); checkSane(sim); }
  assert.ok(st.rivals.length >= 2);
  assert.ok(st.fauna.some((f) => f.alive));
});

test('save → load → continue: the living world resumes without a hitch', () => {
  const sim = makeSim({ seed: 41 });
  village(sim, { pop: 60, soldiers: 8, food: 99999 });
  const st = sim.state;
  st.civ.age = 3;
  run(sim, DAY * 6);
  sim.debug.spawnThreat('raid'); sim.debug.spawnThreat('plague'); sim.debug.spawnThreat('winter');
  run(sim, DAY * 0.5);
  const snap = sim.serialize();
  assert.ok(snap.rest.living, 'state.living is saved');
  const json = JSON.stringify(snap);
  assert.ok(!/NaN/.test(json));

  const twin = new Simulation();
  twin.events = new EventBus(); twin.api = {}; twin.debug = {}; twin.systems = livingSystems;
  for (const s of livingSystems) if (s.init) s.init(twin);
  twin.load(JSON.parse(json));
  const ts = twin.state;
  assert.equal(ts.people.length, st.people.length);
  assert.equal(ts.fauna.length, st.fauna.length);
  assert.equal(living(ts).parties.length, living(st).parties.length);
  assert.equal(living(ts).herds.length, living(st).herds.length);
  // both continue identically: the saved state holds everything that matters
  for (let d = 0; d < 4; d++) { run(sim, DAY); run(twin, DAY); checkSane(twin); }
  const sig = (s) => `${s.people.length}|${s.fauna.filter((f) => f.alive).length}|${s.rivals.map((r) => r.pop.toFixed(3)).join(',')}|${s.civ.stats.faith.toFixed(4)}|${s.log.length}|${living(s).parties.length}`;
  assert.equal(sig(ts), sig(st), 'the loaded run tracks the original');
});

test('deterministic: the same seed tells the same story', () => {
  const story = () => {
    const sim = makeSim({ seed: 55 });
    village(sim, { pop: 50, soldiers: 5, food: 99999 });
    sim.state.civ.age = 3;
    run(sim, DAY * 25);
    return sim.state.log.map((l) => l.text).join('\n') + sim.state.people.length + '|' + sim.state.fauna.length;
  };
  assert.equal(story(), story());
});

test('step budget: the living world averages well under 0.6 ms a step with 600 citizens', () => {
  const sim = makeSim({ seed: 31 });
  village(sim, { pop: 600, soldiers: 30, priests: 10, food: 1e6, houses: 40, stores: 3 });
  const st = sim.state;
  st.civ.age = 3;
  run(sim, DAY * 2);                                  // warm up (JIT, caches)
  // CPU time of this process over 5 windows of a day each (the same method as the civ core's budget test in
  // civ-world.test.js): the best window must meet the budget, and the median too, relaxed by at most 1.5× only while the
  // machine is overloaded (load average above its core count), so other work on a shared machine does not fail it and a
  // real regression still does.
  const cpuMs = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
  const cores = Math.max(1, os.availableParallelism ? os.availableParallelism() : os.cpus().length);
  const load = os.loadavg()[0];
  const budget = 0.6 * (load > cores ? Math.min(1.5, load / cores) : 1);
  const windows = [];
  for (let k = 0; k < 5; k++) {
    const t0 = cpuMs();
    for (let i = 0; i < DAY * 4; i++) { sim.step(0.25); if (i === 0) for (const p of st.people) if (p.civId === 0) p.hunger = 10; }
    windows.push((cpuMs() - t0) / (DAY * 4));
  }
  windows.sort((a, b) => a - b);
  const why = `windows ${windows.map((w) => w.toFixed(3)).join(' ')} ms, load ${load.toFixed(1)} on ${cores} cores`;
  assert.ok(citizens(st).length >= 400, 'still a large city');
  assert.ok(windows[0] < 0.6, `best window ${windows[0].toFixed(3)} ms per step (${why})`);
  assert.ok(windows[2] < budget, `median window ${windows[2].toFixed(3)} ms per step, budget ${budget.toFixed(2)} (${why})`);
});
