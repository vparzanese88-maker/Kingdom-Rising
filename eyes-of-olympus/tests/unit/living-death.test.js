// Living world · the death of a civilization: pronounced exactly once, with the cause and the god's share of the blame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSim, village, run, DAY } from './living-kit.js';
import { killPerson } from '../../src/sim/living/compat.js';

function doomed(seed, pop = 30) {
  const sim = makeSim({ seed });
  const v = village(sim, { pop, food: 99999 });
  const died = [];
  sim.events.on('civ:died', (e) => died.push(e));
  run(sim, DAY * 0.5);
  return { sim, v, died, st: sim.state };
}

test('a living city is not pronounced dead; civSummary describes it', () => {
  const { sim, died, st } = doomed(9);
  run(sim, DAY * 3);
  assert.equal(died.length, 0);
  assert.equal(st.civ.alive, true);
  const sum = sim.api.civSummary();
  assert.equal(sum.name, st.civ.name);
  assert.equal(typeof sum.people, 'string');
  assert.equal(sum.age, st.civ.age);
  assert.ok(sum.years >= 0 && sum.peakPop >= 30);
  assert.equal(typeof sum.fate, 'string');
  assert.equal(sum.alive, true);
});

test('wiped out by the god: civ:died fires exactly once with byGod true', () => {
  const { sim, v, died, st } = doomed(9);
  let i = 0;
  for (const p of v.people) if (p.alive) killPerson(sim, p, i++ % 4 === 0 ? 'starvation' : 'smite', { byGod: i % 4 !== 1 });
  run(sim, DAY * 2);
  assert.equal(died.length, 1, 'exactly once');
  assert.equal(died[0].byGod, true);
  assert.equal(died[0].cause, 'smite');
  assert.equal(st.civ.alive, false);
  const sum = sim.api.civSummary();
  assert.equal(sum.alive, false);
  assert.equal(sum.peakPop, 30);
  assert.ok(/god/i.test(sum.fate), `fate names the god: "${sum.fate}"`);
  // nothing that happens afterwards pronounces it again
  sim.events.emit('person:died', { p: v.people[0], cause: 'smite', byGod: true });
  sim.debug.spawnThreat('plague');
  run(sim, DAY * 5);
  assert.equal(died.length, 1);
});

test('starved with the god\'s hands clean: byGod false and the true cause', () => {
  const { sim, v, died, st } = doomed(10);
  let i = 0;
  for (const p of v.people) if (p.alive) killPerson(sim, p, i++ % 5 === 0 ? 'battle' : 'starvation', { byGod: false });
  run(sim, DAY);
  assert.equal(died.length, 1);
  assert.equal(died[0].byGod, false);
  assert.equal(died[0].cause, 'starvation');
  assert.equal(st.civ.alive, false);
});

test('a remnant that cannot have children is a dead civilization', () => {
  const { sim, v, died, st } = doomed(11);
  for (const p of v.people) if (p.alive && !(p.sex === 'f' && p.age >= 16)) killPerson(sim, p, 'plague', { byGod: false });
  assert.ok(st.people.some((p) => p.alive && p.civId === 0), 'some women are left');
  run(sim, DAY * 1);
  assert.equal(died.length, 0, 'a day of grace in case newcomers arrive');
  run(sim, DAY * 1.5);
  assert.equal(died.length, 1, 'but no future');
  assert.equal(died[0].cause, 'plague');
  assert.equal(died[0].byGod, false);
});

test('a city emptied by flight from the god\'s terror dies by the god', () => {
  const { sim, v, died, st } = doomed(12, 14);
  // most flee (as the faith system reports it), the rest die of hunger
  const leavers = v.people.filter((p) => p.alive).slice(0, 11);
  for (const p of leavers) p.civId = 99;
  sim.events.emit('civ:exodus', { count: leavers.length, x: 0, z: 0, byGod: true });
  for (const p of v.people) if (p.alive && p.civId === 0) killPerson(sim, p, 'starvation', { byGod: false });
  run(sim, DAY);
  assert.equal(died.length, 1);
  assert.equal(died[0].byGod, true, 'eleven driven out by terror outweigh three starved');
  assert.equal(st.civ.alive, false);
});

test('an empty stage (no one ever lived) is never pronounced dead', () => {
  const sim = makeSim({ seed: 13 });
  const died = [];
  sim.events.on('civ:died', (e) => died.push(e));
  run(sim, DAY * 3);
  assert.equal(died.length, 0);
});

test('an end pronounced by another system is recorded, not announced twice', () => {
  const { sim, v, died, st } = doomed(14);
  for (const p of v.people) { p.alive = false; p.deadT = st.time.t; }
  st.civ.alive = false;
  sim.events.emit('civ:died', { cause: 'apocalypse', byGod: true });
  run(sim, DAY * 2);
  assert.equal(died.length, 1);
  const sum = sim.api.civSummary();
  assert.equal(sum.cause, 'apocalypse');
  assert.equal(sum.byGod, true);
});
