// A MONSTER OF THE WORLD breaks a share of a city, not the city: a wild Cyclops set loose in a grown town brings down at
// most its day's share, then (glutted) turns back to the wilds. The god's own creatures and a body the god wears are
// never bounded. Wild visitors come and go. Real simulation, every system running.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { bounded, razeLeft, RAZE_DAY, RAZE_ALL } from '../../src/sim/beasts/rampage.js';

const base = new Simulation();
base.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
base.debug.setAge(3);
for (let i = 0; i < 40; i++) base.step(0.25);
const SNAP = base.serialize();
const fresh = () => { const sim = new Simulation(); sim.load(SNAP); return sim; };
const run = (sim, s) => { for (let t = 0; t < s - 1e-9; t += 0.25) sim.step(0.25); };
const standing = (st) => st.buildings.filter((b) => b.civId === 0 && b.status !== 'ruin' && b.type !== 'ruin').length;

test('rampage: only monsters of the world are bounded', () => {
  const sim = fresh(), c = sim.state.civ.center;
  const wild = sim.api.spawnCreature('cyclops', c.x, c.z, { owner: 'wild', stance: 'ravage' });
  const mine = sim.api.spawnCreature('cyclops', c.x + 10, c.z, { owner: 'god', stance: 'ravage' });
  assert.ok(bounded(wild));
  assert.ok(!bounded(mine));
  assert.equal(razeLeft(sim, mine), Infinity);
  wild.possessed = true;
  assert.ok(!bounded(wild), 'a body the god wears is the god\'s hand');
  wild.possessed = false;
  wild.data.unbound = true;
  assert.ok(!bounded(wild), 'the story may lift the bound (the god stands with the Titan)');
});

test('rampage: a wild Cyclops in the city breaks at most its share, then turns back to the wilds', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center;
  const before = standing(st);
  assert.ok(before >= 20, `a grown town (${before} standing)`);
  const cy = sim.api.spawnCreature('cyclops', c.x + 6, c.z + 6, { owner: 'wild', stance: 'ravage' });
  cy.hp = cy.maxHp = 1e7;                      // the town's spears must not end the test before the share is reached
  const day = Math.max(2, Math.ceil(before * RAZE_DAY.other)), all = Math.max(3, Math.ceil(before * RAZE_ALL));
  let dayMax = 0;
  for (let k = 0; k < 4 * 4; k++) {           // four days, a quarter-day at a time
    run(sim, 30);
    const r = cy.data && cy.data.raze;
    if (r) dayMax = Math.max(dayMax, r.n);
  }
  const r = cy.data.raze;
  assert.ok(r, 'it did break something');
  assert.ok(dayMax <= day + 1, `no more than its day's share at a time (${dayMax} > ${day})`);
  assert.ok(r.total <= all, `no more than its fill in all (${r.total} > ${all})`);
  assert.ok(r.total >= day, `it broke at least a day's share (${r.total})`);
  // four days is time enough to have its fill: glutted, it stops ravaging and says so
  assert.equal(r.total, all, `it reached its fill (${r.total} of ${all})`);
  assert.equal(cy.data.glutted, true);
  assert.notEqual(cy.stance, 'ravage', 'glutted, it stops ravaging');
  assert.ok(st.log.some((l) => /glutted on ruin, turns back toward the wilds/.test(l.text)), 'the chronicle says so');
  // what the Cyclops brought down is its share; the city stands
  assert.ok(standing(st) >= before - all - 4, `the city stands (${standing(st)} of ${before})`);
});

test('wild visitors come and go: a stay ends, the visitor walks off the map and is gone', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center;
  const removed = [];
  sim.events.on('creature:removed', (e) => removed.push(e));
  const v = sim.api.spawnCreature('centaur', c.x + 400, c.z + 400, { owner: 'wild', stance: 'roam' });
  v.data.stayUntil = st.time.t + 5;
  run(sim, 120 * 3.5);
  assert.ok(!st.creatures.includes(v) || !v.alive, 'it has gone');
  assert.ok(removed.some((e) => (e.c ? e.c.id : e.id) === v.id && e.reason === 'departed'), 'it departed (not died)');
  // the god's own creatures never leave of themselves
  const mine = sim.api.spawnCreature('centaur', c.x + 300, c.z + 300, { owner: 'god', stance: 'roam' });
  mine.data.stayUntil = st.time.t + 5;
  run(sim, 120 * 2);
  assert.ok(st.creatures.includes(mine) && mine.alive);
});
