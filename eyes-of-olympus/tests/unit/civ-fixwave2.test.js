// Civ core · fix wave 2: the ages' patience, the god's demolitions first, a marked child kept from the fight, names,
// the moving ground told in the chronicle, the plain people's river site, the organic town plan, and save/load identity.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { systems as civSystems } from '../../src/sim/civ/index.js';
import { heightAt, sculpt } from '../../src/sim/world.js';
import { AGES } from '../../src/sim/data/ages.js';
import { NAME_PARTS, NAME_BLOCK, nameOk } from '../../src/sim/data/peoples.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { popNeed, ageStatus, PATIENCE_GRACE, PATIENCE_FLOOR } from '../../src/sim/civ/ages.js';
import { personName } from '../../src/sim/civ/names.js';
import { RNG } from '../../src/core/rng.js';
import { frame, toWorld, toTown, streetPlan } from '../../src/sim/civ/plan.js';
import { rigidPlan, compilePlan, latticeToWorld, worldToLattice, KU } from '../../src/sim/civ/townplan.js';
import { improveRoads } from '../../src/sim/civ/roads.js';
import { makeSim, run, citizens, mine, checkSane, spotNear, DAY } from './civ-kit.js';

test('the ages are patient: with all else in place the crowd an age asks for eases, slowly, never below half', () => {
  const req = { pop: 460 };
  assert.equal(popNeed(req, undefined, 300), 460, 'not ready: the full number');
  assert.equal(popNeed(req, 100, 100 + PATIENCE_GRACE), 460, 'a grace of days first');
  const a = popNeed(req, 100, 130), b = popNeed(req, 100, 150);
  assert.ok(a < 460 && b < a, `eases day by day (${a}, ${b})`);
  assert.equal(popNeed(req, 100, 1000), Math.ceil(460 * PATIENCE_FLOOR), 'never below the floor');
  // in a live city: everything but the crowd → readyDay is kept in the saved flags and the need falls with the days
  const sim = makeSim({ seed: 31 }), st = sim.state, civ = st.civ;
  civ.res.knowledge = AGES[0].requires.knowledge + 50;
  const sc = spotNear(sim, 70);
  sim.api.spawnBuilding('stone_circle', sc.x, sc.z, { complete: true });
  civ.stats.pop = 20;
  let s = ageStatus(sim);
  assert.equal(civ.flags.readyDay, st.time.day);
  assert.equal(s.popNeed, AGES[0].requires.pop);
  assert.equal(s.ready, false);
  st.time.day += PATIENCE_GRACE + 40;
  s = ageStatus(sim);
  assert.ok(s.popNeed <= 20 && s.ready, `after a long wait 20 people are enough (need ${s.popNeed})`);
  // losing the lore again resets the wait
  civ.res.knowledge = 0; ageStatus(sim);
  assert.equal(civ.flags.readyDay, undefined);
});

test('a city left to itself still climbs out of the Age of Wonders (the pop gate eases)', () => {
  const sim = makeSim({ seed: 9 }), st = sim.state, civ = st.civ;
  sim.debug.setAge(4);
  civ.res.knowledge = AGES[4].requires.knowledge + 100; civ.res.aether = 200;
  for (const t of AGES[4].requires.buildings) if (!st.buildings.some((b) => b.type === t && b.progress >= 1)) { const p = spotNear(sim, 260); sim.api.spawnBuilding(t, p.x, p.z, { complete: true }); }
  // a small, tired city far below the 460 the age asks for
  let k = 0;
  for (const p of citizens(sim)) if (k++ > 290) sim.api.killPerson(p, 'age');
  run(sim, 4);
  assert.ok(civ.stats.pop < AGES[4].requires.pop * 0.7, `pop ${civ.stats.pop}`);
  let advanced = null;
  sim.events.on('age:advanced', (e) => { advanced = { age: e.age, day: st.time.day }; });
  for (let d = 0; d < 60 && !advanced; d++) { civ.res.knowledge = Math.max(civ.res.knowledge, AGES[4].requires.knowledge + 100); civ.res.aether = Math.max(civ.res.aether, 100); run(sim, DAY); }
  assert.ok(advanced && advanced.age === 5, `entered the Age of Aether (${JSON.stringify(advanced)}, pop ${civ.stats.pop}, need ${civ.flags.popNeed})`);
});

test('the god\'s demolition comes first: a crew goes at once, even with every builder busy on ordained works', () => {
  const sim = makeSim({ seed: 7 }), st = sim.state, api = sim.api, c = st.civ.center;
  sim.debug.setAge(2); run(sim, DAY * 0.2);
  let n = 0;
  for (const t of ['temple', 'market', 'granary', 'barracks', 'smithy', 'potter']) {
    let done = false;
    for (let r = 60; r < 300 && !done; r += 20) for (let a = 0; a < 6.28 && !done; a += 0.5) {
      const q = api.canPlace(t, c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, 0);
      if (q.ok && api.ordainBuilding(t, q.x, q.z, q.rot).ok) { n++; done = true; }
    }
  }
  assert.ok(n >= 3, 'the builders have ordained works to do');
  run(sim, 10);
  const cands = mine(sim).filter((b) => b.progress >= 1 && b.status === 'active' && b.type !== 'campfire' && !b.data.ordained && !BUILDING_BY_ID[b.type].shape && b.type !== 'farm' && b.type !== 'pasture');
  cands.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
  const target = cands[1];
  const r = api.demolish(target);
  assert.equal(r.mode, 'razing');
  assert.ok(citizens(sim).filter((p) => p.act === 'raze' && p.ref === target.id).length >= 2, 'a crew is sent at once');
  let razedAt = null;
  const t0 = st.time.t;
  sim.events.on('building:razed', (e) => { if (e.b === target) razedAt = st.time.t - t0; });
  for (let i = 0; i < 4 * 90 && razedAt === null; i++) sim.step(0.25);
  assert.ok(razedAt !== null && razedAt < 75, `torn down within ${razedAt} s`);
  checkSane(sim);
});

test('the god\'s demolition goes on by torchlight', () => {
  const sim = makeSim({ seed: 23, peopleId: 'thalassioi' }), st = sim.state, api = sim.api, c = st.civ.center;
  sim.debug.setAge(1);
  while (!(st.time.dayPhase > 0.84 && st.time.dayPhase < 0.9)) sim.step(0.25);
  const b = mine(sim).filter((x) => x.progress >= 1 && x.status === 'active' && x.type !== 'campfire' && !BUILDING_BY_ID[x.type].shape && x.type !== 'farm').sort((a, q) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z))[1];
  api.demolish(b);
  let gone = false;
  sim.events.on('building:razed', (e) => { if (e.b === b) gone = true; });
  for (let i = 0; i < 4 * 60 && !gone; i++) sim.step(0.25);
  assert.ok(gone, `razed before dawn (phase ${st.time.dayPhase.toFixed(2)}, ${(b.data.raze || 0).toFixed(2)} done)`);
});

test('a child the god marked is never handed a spear nor sent to fight', () => {
  const sim = makeSim({ seed: 5 }), st = sim.state, api = sim.api, c = st.civ.center;
  sim.debug.setAge(2); run(sim, 4);
  const tower = api.spawnBuilding('watchtower', c.x + 12, c.z + 16, { complete: true });
  const kid = api.spawnPerson({ x: c.x - 5, z: c.z - 5, age: 15, role: 'soldier' });
  kid.hero = true; kid.workId = tower.id;
  const grown = api.spawnPerson({ x: c.x - 6, z: c.z - 5, age: 25 });
  grown.hero = true;
  // raiders close by
  for (let i = 0; i < 3; i++) api.spawnPerson({ x: c.x + 30 + i, z: c.z + 30, age: 25, civId: 2, role: 'raider' });
  st.civ.atWar = true;
  let fought = false, spear = 0;
  for (let i = 0; i < 4 * 20; i++) { sim.step(0.25); if (kid.act === 'fight') fought = true; if (kid.role === 'soldier') spear++; }
  assert.ok(!fought, 'the marked child never fights');
  assert.ok(spear < 4 * 6, `the council takes the spear from the child (${spear} steps as a soldier)`);
  // grown, the hero may take up arms
  kid.age = 17;
  assert.equal(kid.hero, true);
});

test('names come from data/peoples.js coinName: no blocked or clumsy names', () => {
  const rng = new RNG(1234);
  for (let i = 0; i < 4000; i++) {
    const sex = i & 1 ? 'f' : 'm', n = personName(rng, sex);
    assert.ok(n && n.length >= 3, n);
    assert.ok(![...NAME_BLOCK].some((w) => n.toLowerCase() === w), `blocked name ${n}`);
    const bank = NAME_PARTS[sex];
    assert.ok(bank.a.some((a) => n.startsWith(a) && bank.b.includes(n.slice(a.length)) && nameOk(a, n.slice(a.length))), `${n} is a filtered pair`);
  }
});

test('ground heaved under homes is told in the chronicle', () => {
  const sim = makeSim({ seed: 7 }), st = sim.state;
  run(sim, 30);
  const lines = [];
  sim.events.on('log', (e) => lines.push(e.text));
  const h = mine(sim).find((b) => b.type === 'shelter' && b.progress >= 1);
  for (let i = 0; i < 12; i++) { const rect = sculpt(st.world, h.x + 2, h.z, 10, 'raise', 1.2); if (rect) sim.events.emit('world:heightChanged', rect); }
  assert.equal(h.status, 'ruin');
  assert.ok(lines.some((l) => /Hide Shelter.*collapse|ground shifts under/.test(l)), lines.join(' | '));
});

test('the plain people make their first hearth on open ground by the river', () => {
  for (const seed of [3568892553, 7, 23, 42]) {
    const sim = makeSim({ seed, peopleId: 'pedioi' }), w = sim.state.world, c = sim.state.civ.center;
    let river = 1e9;
    for (const p of w.river || []) river = Math.min(river, Math.hypot(p.x - c.x, p.z - c.z) - p.w * 0.5);
    let trees = 0;
    for (const t of w.trees) if (t.state === 0 && Math.hypot(t.x - c.x, t.z - c.z) < 110) trees++;
    assert.ok(river < 260, `seed ${seed}: the river is ${river | 0} m away`);
    assert.ok(trees < 160, `seed ${seed}: ${trees} trees within 110 m (a plain, not a forest)`);
  }
});

test('the town plan: bent streets of varied blocks, alleys left as lanes, no street on the water but an avenue bridge', () => {
  for (const [seed, people] of [[7, 'pedioi'], [23, 'thalassioi'], [42, 'drymioi']]) {
    const sim = makeSim({ seed, peopleId: people }), st = sim.state;
    const plan = st.civ.flags.plan;
    assert.ok(plan && !plan.rigid, 'a new town gets an organic plan');
    const rows = plan.rows.flat();
    assert.ok(new Set(rows).size >= 2, `blocks of varied depth (${rows})`);
    assert.ok(plan.pu.some((p) => p.some((o) => Math.abs(o) >= 3)), 'the long streets bend');
    assert.ok(plan.pv.some((p) => p.some((o) => Math.abs(o) >= 3)), 'the cross streets bend');
    // same seed → same plan
    const again = makeSim({ seed, peopleId: people });
    assert.deepEqual(again.state.civ.flags.plan, plan);
    sim.debug.setAge(3); run(sim, 8);
    improveRoads(sim, true);
    const streets = st.roads.filter((r) => typeof r.k === 'string' && r.k[0] === 's');
    assert.ok(streets.length > 60, `${streets.length} street pieces`);
    for (const r of streets) {
      let wet = false;
      for (let i = 0; i <= 4; i++) { const t = i / 4; if (heightAt(st.world, r.ax + (r.bx - r.ax) * t, r.az + (r.bz - r.az) * t) < st.world.seaLevel + 0.1) wet = true; }
      if (wet) assert.ok(r.bridge && r.main, `seed ${seed}: street ${r.k} on the water is no bridge`);
      if (r.alley) assert.ok(r.tier <= 1, 'an alley is never paved');
      // pieces are ≤14 m on the lattice; the warp may stretch one a little
      assert.ok(Math.hypot(r.bx - r.ax, r.bz - r.az) <= 18, 'streets are bent in short pieces');
    }
    assert.ok(streets.some((r) => r.alley), 'some lanes are alleys');
    // the warp round-trips (world ↔ lattice)
    const f = frame(sim);
    for (const [u, v] of [[0, 0], [90, -40], [-200, 130], [17, 300]]) { const p = toWorld(f, u, v), q = toTown(f, p.x, p.z); assert.ok(Math.abs(q.u - u) < 0.05 && Math.abs(q.v - v) < 0.05, `${u},${v} → ${q.u},${q.v}`); }
    checkSane(sim);
  }
});

test('a town from an older save keeps its rigid grid', () => {
  const F = compilePlan(rigidPlan(), 100, -50, 0.3);
  const ca = Math.cos(0.3), sa = Math.sin(0.3);
  for (const [u, v] of [[0, 0], [42, 59], [-126, 177], [300, -300]]) {
    const p = latticeToWorld(F, u, v);
    assert.ok(Math.abs(p.x - (100 + u * ca - v * sa)) < 1e-9 && Math.abs(p.z - (-50 + u * sa + v * ca)) < 1e-9);
    const q = worldToLattice(F, p.x, p.z);
    assert.ok(Math.abs(q.u - u) < 1e-9 && Math.abs(q.v - v) < 1e-9);
  }
  assert.equal(F.lvSide[0][1], 59, 'rows three plots deep, as before');
  assert.equal(KU, 9);
  // a state without a plan (an old save) is given the rigid one
  const sim = makeSim({ seed: 11 });
  delete sim.state.civ.flags.plan;
  sim._civ.townF = null;
  frame(sim);
  assert.equal(sim.state.civ.flags.plan.rigid, 1);
  assert.ok(streetPlan(sim).size >= 0);
});

function isolatedLoad(snap) {
  const sim = new Simulation();
  sim.events = new EventBus(); sim.api = {}; sim.debug = {}; sim._civOps = null; sim._civ = null;
  sim.systems = civSystems;
  for (const s of civSystems) if (s.init) s.init(sim);
  sim.load(snap);
  return sim;
}
const fingerprint = (sim) => { const s = sim.serialize(); return JSON.stringify(s.rest) + JSON.stringify(s.world); };

test('save/load: a reloaded city continues exactly as the one that was saved (trees on fire included)', () => {
  const a = makeSim({ seed: 23, peopleId: 'thalassioi' }), st = a.state;
  a.debug.setAge(1);
  run(a, DAY * 2.2);
  // a forest fire in progress at the moment of the save
  const c = st.civ.center;
  let lit = 0;
  for (const t of st.world.trees) if (t.state === 0 && Math.hypot(t.x - c.x, t.z - c.z) > 150 && Math.hypot(t.x - c.x, t.z - c.z) < 260 && lit < 12) { a.api.igniteTree(t); lit++; }
  run(a, 7.25);
  assert.ok(Object.keys(st.civ.flags.treeBurn || {}).length > 0, 'trees are burning at the save');
  const b = isolatedLoad(JSON.parse(JSON.stringify(a.serialize())));
  assert.equal(fingerprint(a), fingerprint(b), 'identical right after the load');
  for (let i = 0; i < 4 * DAY * 1.5; i++) {
    a.step(0.25); b.step(0.25);
    if (i % 120 === 0 || i === 4 * DAY * 1.5 - 1) assert.equal(fingerprint(a), fingerprint(b), `identical ${i * 0.25} s after the load`);
  }
  assert.equal(a.rng.s, b.rng.s);
});
