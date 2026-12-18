// Civ core · save / load, terrain edits under the city, the debug helpers, and the step-time budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import { heightAt, sculpt } from '../../src/sim/world.js';
import { AGES, FINAL_AGE } from '../../src/sim/data/ages.js';
import { BUILDINGS, BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { makeSim, run, citizens, mine, checkSane, DAY } from './civ-kit.js';

test('serialize → load → continue: the city carries on exactly where it was', () => {
  const sim = makeSim({ seed: 31337 }), st = sim.state;
  sim.debug.fastForward(6);
  const snap = JSON.parse(JSON.stringify(sim.serialize()));
  const before = { day: st.time.day, pop: citizens(sim).length, buildings: st.buildings.length, trees: st.world.trees.length, food: st.civ.res.food, name: st.civ.name, leader: st.civ.leaderId, roads: st.roads.length,
    people: st.people.map((p) => [p.id, p.name, p.role, p.homeId, p.workId, +p.x.toFixed(3), +p.z.toFixed(3)]) };
  const other = makeSim({ seed: 5 });          // a different game in progress…
  other.load(snap);                            // …replaced by the save
  const s2 = other.state;
  assert.equal(s2.time.day, before.day); assert.equal(s2.civ.name, before.name); assert.equal(s2.civ.leaderId, before.leader);
  assert.equal(citizens(other).length, before.pop); assert.equal(s2.buildings.length, before.buildings);
  assert.equal(s2.world.trees.length, before.trees); assert.equal(s2.roads.length, before.roads);
  assert.ok(Math.abs(s2.civ.res.food - before.food) < 1e-9);
  assert.deepEqual(s2.people.map((p) => [p.id, p.name, p.role, p.homeId, p.workId, +p.x.toFixed(3), +p.z.toFixed(3)]), before.people);
  assert.ok(Array.isArray(s2.world.river) && s2.world.river.length > 10 && s2.world.harbour, 'world extras survive');
  for (let i = 0; i < st.world.height.length; i += 53) assert.ok(Math.abs(st.world.height[i] - s2.world.height[i]) < 0.03, 'terrain (with the town terraces) is restored');
  checkSane(other);
  // the api works on the loaded state at once
  const c = s2.civ.center;
  assert.ok(other.api.peopleInRadius(c.x, c.z, 60).length > 5);
  assert.ok(other.api.treesInRadius(c.x, c.z, 400).length > 0);
  assert.equal(other.api.getById('person', before.people[0][0]).name, before.people[0][1]);
  // and both run on, sanely, to much the same place
  sim.debug.fastForward(6); other.debug.fastForward(6);
  checkSane(other); checkSane(sim);
  const pa = citizens(sim).length, pb = citizens(other).length;
  assert.ok(pb >= before.pop * 0.9 && Math.abs(pa - pb) <= Math.max(6, pa * 0.3), `both grow on: ${pa} vs ${pb}`);
  assert.ok(other.state.buildings.length >= before.buildings, 'the loaded city keeps building');
  assert.ok(citizens(other).filter((p) => p.age >= 14 && p.role !== 'idle').length > pb * 0.4, 'people still have their work');
  // a second round trip of the loaded game is stable
  const again = JSON.parse(JSON.stringify(other.serialize()));
  const third = makeSim({ seed: 1 }); third.load(again);
  assert.equal(third.state.people.length, other.state.people.length);
  run(third, DAY); checkSane(third);
});

test('a late city survives a round trip too', () => {
  const sim = makeSim({ seed: 4242 });
  sim.debug.setAge(4);
  const snap = JSON.parse(JSON.stringify(sim.serialize()));
  const b = makeSim({ seed: 9 }); b.load(snap);
  assert.equal(b.state.civ.age, 4); assert.equal(b.state.buildings.length, sim.state.buildings.length); assert.equal(b.state.boats.length, sim.state.boats.length);
  run(b, DAY * 1.5); checkSane(b);
  assert.ok(citizens(b).length > 400);
});

test('terrain edits under the city: buildings re-seat, shift, break and drown', () => {
  const sim = makeSim({ seed: 4242 }), st = sim.state, w = st.world;
  sim.debug.fastForward(3);
  const houses = mine(sim).filter((b) => BUILDING_BY_ID[b.type].housing > 0 && b.status === 'active');
  const a = houses[0], far = houses.reduce((m, b) => (Math.hypot(b.x - a.x, b.z - a.z) > Math.hypot(m.x - a.x, m.z - a.z) ? b : m), houses[0]);
  const changed = []; sim.events.on('building:changed', (e) => changed.push(e.b.id));
  // a gentle nudge: the building follows the ground and takes no harm
  const y0 = a.y, hp0 = a.hp;
  let rect = sculpt(w, a.x, a.z, 14, 'raise', 0.4);
  sim.events.emit('world:heightChanged', rect);
  assert.ok(Math.abs(a.y - heightAt(w, a.x, a.z)) < 1e-6, 'building.y follows the ground');
  assert.ok(a.y > y0 + 0.1);
  assert.equal(a.hp, hp0, 'a small shift does no damage');
  assert.ok(changed.includes(a.id), 'renderers are told');
  // a violent heave breaks it
  rect = sculpt(w, a.x, a.z, 14, 'raise', 6);
  sim.events.emit('world:heightChanged', rect);
  assert.ok(a.hp < hp0 || a.status === 'ruin', 'a big shift damages the building');
  assert.ok(Math.abs(a.y - heightAt(w, a.x, a.z)) < 1e-6);
  if (far !== a) assert.equal(far.hp, far.maxHp, 'buildings elsewhere are untouched');
  // malformed events are ignored
  sim.events.emit('world:heightChanged', null); sim.events.emit('world:heightChanged', {});
  run(sim, DAY);
  checkSane(sim);
  // people walk on the new ground without getting stuck in it
  for (const p of citizens(sim)) assert.ok(Number.isFinite(p.x + p.z));

  // dig the hearth into the sea: the city moves its fire
  const c = { ...st.civ.center };
  rect = sculpt(w, c.x, c.z, 40, 'lower', 60);
  sim.events.emit('world:heightChanged', rect);
  assert.ok(heightAt(w, c.x, c.z) < w.seaLevel - 2, 'the old centre is under water');
  sim.debug.fastForward(4);
  checkSane(sim);
  const hearth = mine(sim).find((b) => b.type === 'campfire' && b.status !== 'ruin' && !b.data.out);
  assert.ok(hearth, 'a hearth burns again');
  assert.ok(heightAt(w, hearth.x, hearth.z) > w.seaLevel + 0.5, 'on dry ground');
  assert.ok(Math.hypot(st.civ.center.x - c.x, st.civ.center.z - c.z) > 20, 'civ.center moved with it');
  assert.ok(citizens(sim).length > 8, 'and most people lived');
  for (const p of citizens(sim)) assert.ok(heightAt(w, p.x, p.z) > w.seaLevel - 1.7, `${p.name} is not left in the pit (${p.task})`);
});

test('a rising sea drowns the low town and the survivors carry on', () => {
  const sim = makeSim({ seed: 7, peopleId: 'thalassioi' }), st = sim.state, w = st.world;
  sim.debug.fastForward(2);
  const lowest = Math.min(...mine(sim).map((b) => b.y));
  w.seaLevel = lowest + 2.5;
  sim.events.emit('world:seaLevel', { level: w.seaLevel });
  sim.debug.fastForward(2);
  checkSane(sim);
  const drowned = mine(sim).filter((b) => b.y < w.seaLevel - 1 && b.status !== 'ruin');
  assert.equal(drowned.length, 0, 'what the sea covers falls to ruin (or is cleared away)');
  w.seaLevel = 0; sim.events.emit('world:seaLevel', { level: 0 });
  sim.debug.fastForward(3);
  checkSane(sim);
  if (citizens(sim).length >= 6) assert.ok(mine(sim).some((b) => b.status !== 'ruin'), 'the survivors rebuild');
});

test('debug.setAge builds a plausible, populated city for every age', () => {
  const POP = [30, 90, 200, 350, 500, 700];
  for (let n = 0; n <= FINAL_AGE; n++) {
    const sim = makeSim({ seed: 4242 }), st = sim.state, civ = st.civ;
    const r = sim.debug.setAge(n);
    assert.equal(civ.age, n); assert.equal(r.age, n);
    const P = citizens(sim), B = mine(sim).filter((b) => !b.data.out);
    assert.ok(P.length >= POP[n] * 0.9 && P.length <= POP[n] * 1.25, `age ${n}: population ${P.length}`);
    assert.equal(civ.stats.pop, P.length);
    assert.ok(civ.stats.housing >= P.length * 0.9, `age ${n}: housing ${civ.stats.housing} for ${P.length}`);
    assert.ok(B.every((b) => b.status !== 'ruin'), 'no ruins');
    assert.ok(B.filter((b) => b.progress < 1).length <= 3, `age ${n}: (almost) everything is finished`);
    // every building the earlier ages demanded is there (or a later step of its chain)
    for (let a = 0; a < n; a++) for (const t of AGES[a].requires.buildings) {
      let ok = false, id = t;
      while (id && !ok) { ok = B.some((b) => b.type === id); id = BUILDING_BY_ID[id].upTo; }
      assert.ok(ok, `age ${n}: has ${t}`);
    }
    // nothing of a later age
    for (const b of B) assert.ok(BUILDING_BY_ID[b.type].age <= n, `age ${n}: ${b.type} belongs to a later age`);
    // box buildings do not overlap one another
    const boxes = B.filter((b) => !BUILDING_BY_ID[b.type].shape);
    let overlaps = 0;
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j], da = BUILDING_BY_ID[a.type], db = BUILDING_BY_ID[b.type];
      if (Math.hypot(a.x - b.x, a.z - b.z) < (Math.min(da.w, da.d) + Math.min(db.w, db.d)) * 0.5 - 1) overlaps++;
    }
    assert.equal(overlaps, 0, `age ${n}: overlapping buildings`);
    for (const b of B) assert.ok(b.y > st.world.seaLevel - 0.5 || BUILDING_BY_ID[b.type].site === 'coast', `age ${n}: ${b.type} stands in the water`);
    if (n >= 1) assert.ok(st.roads.length > 5, `age ${n}: roads`);
    if (n >= 1) assert.ok(st.roads.some((rd) => rd.tier >= 1), `age ${n}: cart roads`);
    if (n >= 3) assert.ok(st.roads.some((rd) => rd.tier === 2), `age ${n}: paved roads`);
    if (n >= 2) assert.ok(B.some((b) => BUILDING_BY_ID[b.type].shape === 'ring'), `age ${n}: a wall`);
    if (n >= 3) assert.ok(B.some((b) => b.type === 'aqueduct' && Number.isFinite(b.data.x2)), `age ${n}: an aqueduct with both ends`);
    if (n === 5) { assert.ok(B.some((b) => b.type === 'citadel'), 'the Aetherion crowns the capital'); assert.ok(B.some((b) => b.type === 'aether_gate')); assert.ok(B.some((b) => b.floating), 'something floats'); }
    assert.ok(civ.travel >= n);
    checkSane(sim);
    // it lives: a day and a half later people are housed, fed and at work, and nothing has broken
    run(sim, DAY * 1.5);
    checkSane(sim);
    const P2 = citizens(sim);
    assert.ok(P2.length >= P.length * 0.95, `age ${n}: nobody dies in the first days (${P.length} → ${P2.length})`);
    const adults = P2.filter((p) => p.age >= 14);
    assert.ok(adults.filter((p) => p.role !== 'idle').length >= adults.length * 0.55, `age ${n}: employment ${adults.filter((p) => p.role !== 'idle').length}/${adults.length}`);
    assert.ok(civ.res.food > P2.length * 0.5, `age ${n}: fed`);
    if (B.some((b) => BUILDING_BY_ID[b.type].site === 'coast' && b.type !== 'lighthouse')) assert.ok(st.boats.length > 0, `age ${n}: ships at sea`);
  }
});

test('a sea-folk town has its boats and harbour works', () => {
  const sim = makeSim({ seed: 7, peopleId: 'thalassioi' }), st = sim.state;
  sim.debug.setAge(2);
  assert.ok(mine(sim).some((b) => b.type === 'harbor' || b.type === 'fisher_hut'), 'a harbour or fisher huts');
  assert.ok(st.boats.length > 0, 'boats are launched');
  const start = st.boats.map((b) => [b.x, b.z]);
  let changed = 0; sim.events.on('boats:changed', () => changed++);
  run(sim, DAY * 0.5);
  checkSane(sim);
  assert.ok(st.boats.some((b, i) => start[i] && Math.hypot(b.x - start[i][0], b.z - start[i][1]) > 8), 'they put to sea');
  for (const b of st.boats) { assert.ok(heightAt(st.world, b.x, b.z) < st.world.seaLevel + 0.6, `a ${b.kind} sails on water`); assert.ok(['raft', 'fishing', 'galley', 'trireme', 'skyship'].includes(b.kind)); assert.equal(b.civId, 0); }
  assert.ok(citizens(sim).some((p) => p.role === 'fisher'));
});

test('debug helpers: fastForward, grantResources, showcaseBuildings', () => {
  const sim = makeSim({ seed: 4242 }), st = sim.state;
  assert.equal(sim.debug.fastForward(2), 2); assert.equal(st.time.day, 2);
  const before = { ...st.civ.res };
  const after = sim.debug.grantResources(500);
  for (const k in before) { assert.ok(Math.abs(st.civ.res[k] - before[k] - 500) < 1e-9, k); assert.equal(after[k], st.civ.res[k]); }
  const n0 = st.buildings.length;
  const list = sim.debug.showcaseBuildings(0, 200);
  assert.equal(list.length, BUILDINGS.length, 'one of every building type');
  assert.deepEqual(new Set(list.map((e) => e.type)), new Set(BUILDINGS.map((d) => d.id)));
  assert.equal(st.buildings.length, n0 + BUILDINGS.length);
  for (const e of list) {
    const b = sim.api.getById('building', e.id);
    assert.ok(b && b.progress === 1 && b.status === 'active' && b.type === e.type);
    assert.ok(b.y >= st.world.seaLevel + 3, `${e.type} stands on the flattened ground`);
  }
  const pop = citizens(sim).length, housing = st.civ.stats.housing;
  run(sim, DAY);
  checkSane(sim);
  assert.ok(Math.abs(st.civ.stats.housing - housing) < 40, 'the exhibition is not counted as the city');
  assert.ok(citizens(sim).length >= pop - 1);
  assert.ok(list.every((e) => { const b = sim.api.getById('building', e.id); return b && b.status === 'active'; }), 'exhibits are left standing');
});

test('step-time budget: a city of 600 costs under 2 ms a step on average', () => {
  const sim = makeSim({ seed: 4242 }), st = sim.state;
  sim.debug.setAge(5);
  run(sim, 30);
  const pop = citizens(sim).length;
  assert.ok(pop >= 600, `population ${pop}`);
  // Measured in CPU time of this process (a shared machine's other work does not count against the sim), over 7 windows
  // of 240 steps. The median window must meet the budget; the best one must too, so a run of slow windows from a
  // neighbour's cache pressure cannot hide a real regression, and one cannot pass on a single lucky window either.
  // When the machine is overloaded (load average above its core count) CPU time itself inflates (shared caches, SMT,
  // throttling), so the budget is relaxed in proportion, by at most 1.5×: a step that really costs 3 ms still fails.
  const cpuMs = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
  const cores = Math.max(1, os.availableParallelism ? os.availableParallelism() : os.cpus().length);
  const load = os.loadavg()[0];
  const slack = load > cores ? Math.min(1.5, load / cores) : 1;
  const budget = 2 * slack;
  const windows = [];
  let worst = 0;
  for (let k = 0; k < 7; k++) {
    const t0 = cpuMs();
    for (let i = 0; i < 240; i++) { const a = cpuMs(); sim.step(0.25); worst = Math.max(worst, cpuMs() - a); }
    windows.push((cpuMs() - t0) / 240);
  }
  windows.sort((a, b) => a - b);
  const best = windows[0], median = windows[3];
  const why = `at pop ${citizens(sim).length}: windows ${windows.map((w) => w.toFixed(2)).join(' ')} ms, worst single step ${worst.toFixed(1)} ms, `
    + `load ${load.toFixed(1)} on ${cores} cores (budget ${budget.toFixed(2)} ms)`;
  assert.ok(best < 2, `best window ${best.toFixed(2)} ms ${why}`);
  assert.ok(median < budget, `median window ${median.toFixed(2)} ms ${why}`);
  checkSane(sim);
});
