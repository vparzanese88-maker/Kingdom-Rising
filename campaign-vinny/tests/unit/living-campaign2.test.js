// Second campaign review, the living world: rivals that do not outrun a city the god attends, prayers that die with
// their people, a director that does not stack crises on a besieged city, and saves that continue identically.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSim, village, run, DAY } from './living-kit.js';
import { rivalPace } from '../../src/sim/living/rivals.js';
import { besieged } from '../../src/sim/living/threats.js';
import { Simulation } from '../../src/sim/sim.js';

test('rival pace: a rival level with the city creeps, a rival ahead waits, a rival behind catches up', () => {
  const civ = { alive: true, age: 3 };
  assert.equal(rivalPace(civ, { age: 4 }), 0, 'a rival ahead does not pull further away');
  assert.ok(rivalPace(civ, { age: 3 }) < 0.02, 'level: a slow creep, not a race');
  assert.ok(rivalPace(civ, { age: 2 }) > rivalPace(civ, { age: 3 }));
  assert.ok(rivalPace(civ, { age: 1 }) > rivalPace(civ, { age: 2 }));
  assert.ok(rivalPace({ alive: false, age: 3 }, { age: 5 }) > 0, 'with the city gone, the world goes on');
});

test('prayers die with their people: none outlive the civilization', () => {
  const sim = makeSim({ seed: 5 });
  village(sim, { pop: 30, food: 0 });
  const st = sim.state;
  const expired = [];
  sim.events.on('prayer:expired', (e) => expired.push(e));
  for (let i = 0; i < DAY * 3 && !st.prayers.length; i += 5) { run(sim, 5); st.civ.res.food = 0; for (const p of st.people) p.hunger = 95; }
  assert.ok(st.prayers.length > 0, 'someone prays');
  const open = st.prayers.filter((p) => !p.answered).length;
  for (const p of st.people) if (p.civId === 0) p.alive = false;
  st.civ.alive = false;
  run(sim, 3);
  assert.equal(st.prayers.length, 0, 'no prayer is left open over the dead');
  assert.ok(expired.filter((e) => e.lapsed).length >= open, 'each open prayer lapses');
  const n = st.log.length;
  run(sim, DAY);
  assert.ok(!st.log.slice(n).some((l) => /prayer goes unanswered/i.test(l.text)), 'no "prayer goes unanswered" after the end');
});

test('a prayer answered after its petitioner died names them', () => {
  const sim = makeSim({ seed: 5 });
  village(sim, { pop: 30, food: 0 });
  const st = sim.state;
  for (let i = 0; i < DAY * 3 && !st.prayers.some((p) => p.kind === 'food'); i += 5) { run(sim, 5); st.civ.res.food = 0; for (const p of st.people) p.hunger = 95; }
  const pr = st.prayers.find((p) => p.kind === 'food');
  assert.ok(pr && typeof pr.name === 'string' && pr.name.length > 1, 'the prayer keeps its petitioner\'s name');
  const who = st.people.find((p) => p.id === pr.personId);
  who.alive = false;
  const n = st.log.length;
  sim.events.emit('deed', { type: 'food', x: pr.x, z: pr.z, r: 40, amount: 50, good: true, answers: ['food'] });
  assert.equal(pr.answered, true);
  const line = st.log.slice(n).map((l) => l.text).join(' ');
  assert.ok(line.includes(pr.name), `named: ${line}`);
  assert.ok(!/\bA mortal\b/.test(line));
});

test('the director stacks nothing on a besieged city: a monster of the wilds loose nearby, or the Titan awake', () => {
  const sim = makeSim({ seed: 5 });
  village(sim, { pop: 40 });
  const st = sim.state, c = st.civ.center;
  assert.equal(besieged(sim), false);
  st.creatures.push({ id: 999001, type: 'cyclops', x: c.x + 200, z: c.z, y: 0, owner: 'wild', stance: 'ravage', alive: true, hp: 100, maxHp: 100, data: {} });
  assert.equal(besieged(sim), true, 'a ravager near the city');
  st.creatures[st.creatures.length - 1].stance = 'roam';
  assert.equal(besieged(sim), false, 'a wanderer is no siege');
  st.story = { titan: { state: 'awake' } };
  assert.equal(besieged(sim), true, 'the finale is crisis enough');
  st.story.titan = { state: 'fallen', fallT: st.time.t - DAY };
  assert.equal(besieged(sim), true, 'and the city is given days to recover after it');
  st.story.titan.fallT = st.time.t - DAY * 10;
  assert.equal(besieged(sim), false);
});

test('a save is a cache boundary: the saved run and its copy continue identically (god wearing a minotaur)', () => {
  const s = new Simulation();
  s.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  s.debug.unlockAll();
  s.debug.fastForward(2);
  const c = s.state.civ.center;
  s.castPower('summon_minotaur', { x: c.x + 80, z: c.z }, { stance: 'guard' });
  const cr = s.state.creatures.find((q) => q.owner === 'god');
  assert.ok(s.possess(cr.id).ok);
  const B = new Simulation(); B.load(JSON.parse(JSON.stringify(s.serialize())));
  for (let i = 0; i < 120; i++) { s.step(0.25); B.step(0.25); }
  const pick = (sim) => JSON.stringify(sim.state.people.map((p) => [p.id, p.urge && p.urge.kind, Math.round(p.x * 100), Math.round(p.z * 100)]));
  assert.equal(pick(s), pick(B));
  assert.equal(s.rng.s, B.rng.s);
});
