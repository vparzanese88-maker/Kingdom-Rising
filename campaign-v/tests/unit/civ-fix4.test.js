// Civ · fix wave 4: the Pedioi settle by the river even where the valley is forest; the god's roads do not run through
// buildings, are not laid twice, and are not built on; a dead people carries out no plans; newcomers are told in turn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { newcomerLine } from '../../src/sim/civ/economy.js';

const fresh = (seed, peopleId = 'pedioi') => { const s = new Simulation(); s.newGame({ seed, godId: 'zeus', peopleId }); return s; };
const step = (s, secs) => { for (let i = 0; i < secs * 4; i++) s.step(0.25); };
const riverDist = (st, x, z) => { let d = 1e9; for (const p of st.world.river) d = Math.min(d, Math.hypot(p.x - x, p.z - z)); return d; };

test('the plain people found by the river and clear a field, even where the whole valley is forest (seed 42)', () => {
  for (const seed of [42, 7, 3568892553]) {
    const st = fresh(seed).state, c = st.civ.center;
    const trees = st.world.trees.filter((t) => t.state === 0 && Math.hypot(t.x - c.x, t.z - c.z) < 80).length;
    assert.ok(riverDist(st, c.x, c.z) < 140, `seed ${seed}: ${Math.round(riverDist(st, c.x, c.z))} m from the river`);
    assert.ok(trees < 40, `seed ${seed}: ${trees} live trees within 80 m`);
    assert.equal(st.world.trees.filter((t) => t.state === 0 && Math.hypot(t.x - c.x, t.z - c.z) < 40).length, 0, 'a clear field round the hearth');
  }
});

test('a road may not be laid through the Great Hearth or a house; one beside them may', () => {
  const s = fresh(7); step(s, 30);
  const a = s.api, c = s.state.civ.center;
  const r = a.layRoad(c.x - 60, c.z, c.x + 60, c.z, { raise: true, snap: false });
  assert.equal(r.ok, false);
  assert.match(r.reason, /in the way/);
  assert.equal(a.canLayRoad(c.x - 60, c.z, c.x + 60, c.z, { snap: false }).ok, false, 'nor ordained');
  // somewhere clear of every building: allowed
  let ok = null;
  for (let d = 60; d < 260 && !ok; d += 20) for (let k = 0; k < 12 && !ok; k++) {
    const ang = k * 0.52, x = c.x + Math.cos(ang) * d, z = c.z + Math.sin(ang) * d;
    if (a.canLayRoad(x - 25, z, x + 25, z, { snap: false }).ok) ok = { x, z };
  }
  assert.ok(ok, 'some open stretch exists');
});

test('the same raised road is not laid twice; no building is raised on the god\'s road', () => {
  const s = fresh(7); step(s, 30);
  const a = s.api, c = s.state.civ.center;
  let at = null;
  for (let d = 60; d < 260 && !at; d += 20) for (let k = 0; k < 12 && !at; k++) {
    const ang = k * 0.52, x = c.x + Math.cos(ang) * d, z = c.z + Math.sin(ang) * d;
    if (a.layRoad(x - 25, z, x + 25, z, { raise: true, snap: false }).ok) at = { x, z };
  }
  assert.ok(at);
  const n0 = s.state.roads.length;
  for (let i = 0; i < 10; i++) {
    const r = a.layRoad(at.x - 25, at.z, at.x + 25, at.z, { raise: true, snap: false });
    assert.equal(r.ok, false); assert.equal(r.reason, 'A road already runs there.');
  }
  assert.equal(a.layRoad(at.x - 10, at.z, at.x + 10, at.z, { raise: true, snap: false }).ok, false, 'nor a piece of it');
  assert.equal(s.state.roads.length, n0);
  const p = a.canPlace('shelter', at.x, at.z, 0);
  assert.equal(p.ok, false); assert.equal(p.reason, 'A road runs there.');
  assert.equal(a.raiseBuilding('shelter', at.x, at.z, 0).ok, false);
  // a road that carries on from its end is not a duplicate (it may still meet a hill or a house)
  assert.notEqual(a.canLayRoad(at.x + 25, at.z, at.x + 25, at.z + 30, { snap: false }).reason, 'A road already runs there.');
});

test('an ordained road (not yet laid) also keeps buildings off its line', () => {
  const s = fresh(7); step(s, 30);
  const a = s.api, c = s.state.civ.center;
  let at = null;
  for (let d = 60; d < 260 && !at; d += 20) for (let k = 0; k < 12 && !at; k++) {
    const ang = k * 0.52, x = c.x + Math.cos(ang) * d, z = c.z + Math.sin(ang) * d;
    if (a.canLayRoad(x - 25, z, x + 25, z, { snap: false }).ok && a.canPlace('shelter', x, z, 0).ok) at = { x, z };
  }
  assert.ok(at);
  assert.equal(a.layRoad(at.x - 25, at.z, at.x + 25, at.z, { snap: false }).ok, true);
  const p = a.canPlace('shelter', at.x, at.z, 0);
  assert.equal(p.ok, false); assert.match(p.reason, /road/);
});

test('a people that is gone has no plans, no council and nothing to tear down', () => {
  const s = fresh(7); step(s, 30);
  const a = s.api, st = s.state;
  // ordain something, then end them
  let site = null;
  for (let d = 40; d < 200 && !site; d += 10) for (let k = 0; k < 16 && !site; k++) { const x = st.civ.center.x + Math.cos(k * 0.39) * d, z = st.civ.center.z + Math.sin(k * 0.39) * d; if (a.canPlace('shelter', x, z, 0).ok) site = { x, z }; }
  assert.ok(site);
  assert.equal(a.ordainBuilding('shelter', site.x, site.z, 0).ok, true);
  assert.equal(a.councilView().plans.length, 1);
  for (const p of st.people) if (p.alive && p.civId === 0) a.killPerson(p, 'plague');
  step(s, 6);
  assert.equal(st.civ.alive, false);
  const v = a.councilView();
  assert.equal(v.alive, false);
  assert.equal(v.plans.length, 0); assert.equal(v.wants.length, 0); assert.equal(v.roads.length, 0);
  const house = st.buildings.find((b) => b.civId === 0 && b.status === 'active' && b.type !== 'campfire');
  assert.ok(house);
  assert.equal(a.demolish(house).ok, false);
  assert.equal(a.upgradeNow(house).ok, false);
  assert.equal(a.prioritiseRepair(house).ok, false);
  assert.equal(a.setCouncilWeights({ food: 2 }).ok, false);
  assert.equal(a.setLeaveBe(true).ok, false);
  step(s, 2);
  assert.equal(st.civ.will.plans.length, 0, 'the ordained works are let go');
});

test('newcomers are told in turn, with the right count, never the same words twice running', () => {
  const seen = [];
  for (let k = 1; k <= 4; k++) seen.push(newcomerLine(3, 'Aroura', k));
  assert.equal(new Set(seen).size, 4);
  for (const line of seen) assert.ok(line.includes('3') && line.includes('Aroura'), line);
  assert.ok(newcomerLine(1, 'Aroura', 2).includes('Aroura'));
  assert.ok(newcomerLine(9, 'Aroura', 3).includes('9'));
  assert.notEqual(newcomerLine(9, 'Aroura', 1), newcomerLine(9, 'Aroura', 2));
});
