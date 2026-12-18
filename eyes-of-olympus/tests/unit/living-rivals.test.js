// Living world · rival settlements and raids: real towns with real buildings, real war-bands that march, fight and go home.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSim, village, run, checkSane, DAY } from './living-kit.js';
import { launchRaid, raidOut, journeyRoute, BRIGAND_CIV } from '../../src/sim/living/raids.js';
import { living } from '../../src/sim/living/util.js';
import { isLand } from '../../src/sim/world.js';

const raidersOf = (st, civId) => st.people.filter((p) => p.civId === civId && p.role === 'raider');

test('two or three rival settlements are founded with real buildings on dry land', () => {
  for (const seed of [7, 23]) {
    const sim = makeSim({ seed });
    const st = sim.state;
    assert.ok(st.rivals.length >= 2 && st.rivals.length <= 3, `${st.rivals.length} rivals`);
    const names = new Set();
    for (const r of st.rivals) {
      assert.ok(r.id >= 1 && r.alive && r.relation === 'peace');
      assert.ok(r.pop > 0 && r.strength >= 0 && r.attitude >= -100 && r.attitude <= 100);
      assert.ok(isLand(st.world, r.x, r.z), `${r.name} stands on land`);
      assert.ok(Math.hypot(r.x - st.civ.center.x, r.z - st.civ.center.z) > 350, 'not on top of the player');
      const own = st.buildings.filter((b) => b.civId === r.id);
      assert.ok(own.length >= 3, `${r.name} has buildings (${own.length})`);
      for (const b of own) assert.ok(Math.hypot(b.x - r.x, b.z - r.z) < 220, 'buildings cluster round the town');
      assert.ok(!names.has(r.name)); names.add(r.name);
      assert.equal(sim.api.rivalById(r.id), r);
    }
    assert.equal(sim.api.rivalById(12345), null);
  }
});

test('rival towns grow, build and show townsfolk over time', () => {
  const sim = makeSim({ seed: 7 });
  const st = sim.state;
  const pop0 = st.rivals.map((r) => r.pop), bld0 = st.buildings.filter((b) => b.civId >= 1).length;
  st.civ.age = 2;                         // the world's foremost city is in the Age of Iron: the others hurry after it
  run(sim, DAY * 30);
  checkSane(sim);
  assert.ok(st.rivals.some((r, i) => r.pop > pop0[i]), 'someone grew');
  assert.ok(st.buildings.filter((b) => b.civId >= 1).length > bld0, 'someone built');
  assert.ok(st.rivals.some((r) => r.age >= 1), 'someone entered a new age');
  assert.ok(st.people.some((p) => p.alive && p.town >= 1), 'townsfolk are visible');
  for (const p of st.people) if (p.town) assert.ok(p.civId === p.town, 'townsfolk carry their town\'s civId');
});

test('adjustRival: attitude and pop are deltas, relation is set; war raises civ.atWar', () => {
  const sim = makeSim({ seed: 7 });
  const st = sim.state;
  village(sim, { pop: 40 });
  const r = st.rivals[0], a0 = r.attitude, p0 = r.pop;
  sim.api.adjustRival(r.id, { attitude: 10, pop: -3 });
  assert.equal(r.attitude, Math.min(100, a0 + 10));
  assert.equal(r.pop, p0 - 3);
  sim.api.adjustRival(r.id, { attitude: 500 });
  assert.equal(r.attitude, 100);
  sim.api.adjustRival(r.id, { relation: 'war' });
  assert.equal(r.relation, 'war');
  run(sim, 5);
  assert.equal(st.civ.atWar, true);
  sim.api.adjustRival(r.id, { attitude: 60, relation: 'peace' });
  run(sim, 5);
  assert.equal(st.civ.atWar, false);
  sim.api.adjustRival(r.id, { pop: 0, relation: 'destroyed' });
  assert.equal(r.alive, false); assert.equal(r.relation, 'destroyed'); assert.equal(r.pop, 0);
  assert.doesNotThrow(() => { sim.api.adjustRival(999, { attitude: 1 }); sim.api.adjustRival(r.id, null); });
  run(sim, DAY);
  checkSane(sim);
});

test('a raid happens, fights the defenders, and ends', () => {
  const sim = makeSim({ seed: 21 });
  const st = sim.state;
  village(sim, { pop: 50, soldiers: 10, food: 2000 });
  run(sim, 10);
  const r = st.rivals.reduce((a, b) => (Math.hypot(a.x - st.civ.center.x, a.z - st.civ.center.z) < Math.hypot(b.x - st.civ.center.x, b.z - st.civ.center.z) ? a : b));
  const party = launchRaid(sim, r, { size: 8 });
  assert.ok(party, 'the raid set out');
  assert.equal(raidOut(st, r.id), true);
  const band = raidersOf(st, r.id);
  assert.equal(band.length, 8);
  for (const p of band) { assert.equal(p.party, party.id); assert.ok(p.alive); }
  assert.equal(launchRaid(sim, r, {}), null, 'no second war-band while the first is out');

  const states = new Set(), battle = [];
  let war = false, minDist = Infinity;
  sim.events.on('person:died', (e) => { if (e.cause === 'battle') battle.push(e.p.civId); });
  for (let i = 0; i < 12 * DAY && living(st).parties.some((p) => p.id === party.id); i++) {
    run(sim, 1);
    states.add(party.state);
    if (st.civ.atWar) war = true;
    for (const p of band) if (p.alive) minDist = Math.min(minDist, Math.hypot(p.x - st.civ.center.x, p.z - st.civ.center.z));
  }
  checkSane(sim);
  assert.ok(states.has('march'), 'they marched');
  assert.ok(states.has('assault'), `they reached the city and attacked (${[...states]})`);
  assert.ok(minDist < 120, 'raiders really walked to the city');
  assert.ok(war, 'the city knew it was under attack');
  assert.ok(battle.length > 0, 'blood was shed');
  assert.ok(battle.some((id) => id === r.id), 'defenders killed raiders');
  assert.equal(living(st).parties.some((p) => p.id === party.id), false, 'the raid is over');
  assert.equal(raidOut(st, r.id), false);
  run(sim, 10);
  assert.equal(st.civ.atWar, false, 'peace returns when the last raider is gone');
  assert.equal(raidersOf(st, r.id).filter((p) => p.alive).length, 0, 'no raider left standing about');
});

test('an undefended village is looted and torched; brigands need no rival', () => {
  const sim = makeSim({ seed: 21 });
  const st = sim.state;
  village(sim, { pop: 30, soldiers: 0, food: 1500 });
  const party = launchRaid(sim, null, { size: 6 });
  assert.ok(party, 'brigands landed');
  assert.equal(raidersOf(st, BRIGAND_CIV).length, 6);
  const food0 = st.civ.res.food;
  let burned = false;
  for (let i = 0; i < 12 * DAY && living(st).parties.some((p) => p.id === party.id); i++) { run(sim, 1); if (st.buildings.some((b) => b.civId === 0 && (b.status === 'burning' || b.status === 'ruin'))) burned = true; }
  assert.ok(st.civ.res.food < food0 || burned, 'the raid cost the village something');
  assert.equal(living(st).parties.some((p) => p.id === party.id), false, 'and it ended');
  run(sim, DAY * 3);
  assert.equal(st.people.filter((p) => p.civId === BRIGAND_CIV).length, 0, 'brigands (and their dead) are cleared from the world');
  checkSane(sim);
});

test('smiting a war-band on the march breaks it', () => {
  const sim = makeSim({ seed: 21 });
  const st = sim.state;
  village(sim, { pop: 30, soldiers: 2 });
  const r = st.rivals[0];
  const party = launchRaid(sim, r, { size: 8 });
  assert.ok(party);
  run(sim, 20);
  const band = raidersOf(st, r.id).filter((p) => p.alive);
  // the god kills most of them where they stand
  for (let i = 0; i < 6; i++) { const p = band[i]; p.alive = false; p.deadT = st.time.t; p.anim = 'dead'; sim.events.emit('person:died', { p, cause: 'smite', byGod: true }); }
  sim.events.emit('deed', { type: 'smite', x: party.x, z: party.z, r: 30, amount: 60, good: false, answers: [] });
  for (let i = 0; i < 6 * DAY && living(st).parties.some((p) => p.id === party.id); i++) { run(sim, 1); assert.notEqual(party.state, 'assault', 'a shattered band does not press the attack'); }
  assert.equal(living(st).parties.some((p) => p.id === party.id), false);
  assert.ok(r.ai.dread > 0, 'the rival remembers whose god did it');
});

test('caravans come and go between a friendly rival and the city', () => {
  const sim = makeSim({ seed: 7 });
  const st = sim.state;
  village(sim, { pop: 30, food: 1000 });
  for (const r of st.rivals) { sim.api.adjustRival(r.id, { attitude: 80 }); r.ai.tradeT = 0; }
  let seen = false;
  for (let i = 0; i < 10 * DAY; i++) { run(sim, 1); if (living(st).parties.some((p) => p.kind === 'trade')) seen = true; }
  assert.ok(seen, 'a caravan took the road');
  checkSane(sim);
});

test('an island rival raids by sea: the ship sails, lands, and carries the survivors home — unless it is sunk', () => {
  const sim = makeSim({ seed: 7 });
  const st = sim.state;
  village(sim, { pop: 40, soldiers: 4 });
  const overseas = st.rivals.find((r) => { const route = journeyRoute(sim, r, st.civ.center); return route && typeof route === 'object'; });
  assert.ok(overseas, 'this world has a rival across the water');
  const first = launchRaid(sim, overseas, { size: 6 });
  assert.equal(first.state, 'sail');
  assert.equal(st.boats.filter((b) => b.civId === overseas.id).length, 1, 'a real ship is on the water');
  assert.equal(raidersOf(st, overseas.id).length, 0, 'the crew is aboard, not walking on the waves');
  run(sim, 20);
  st.boats.length = 0;                                   // a wave takes the ship
  run(sim, 3);
  assert.equal(living(st).parties.some((p) => p.id === first.id), false, 'sunk with all hands');

  overseas.ai.raidT = 0;
  const second = launchRaid(sim, overseas, { size: 6 });
  const states = new Set();
  for (let i = 0; i < 14 * DAY && living(st).parties.some((p) => p.id === second.id); i++) { run(sim, 1); states.add(second.state); }
  for (const want of ['sail', 'march', 'assault']) assert.ok(states.has(want), `the raid went through "${want}" (${[...states]})`);
  assert.equal(living(st).parties.some((p) => p.id === second.id), false, 'and ended');
  assert.equal(st.boats.filter((b) => b.civId === overseas.id && living(st).parties.every((p) => !p.boat || p.boat.id !== b.id)).length, 0, 'no derelict ships are left behind');
  checkSane(sim);
});
