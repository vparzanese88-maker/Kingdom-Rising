// Living world · sickness: it spreads between neighbours, runs its course, and ends in recovery or death.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSim, village, run, checkSane, DAY } from './living-kit.js';

const citizens = (st) => st.people.filter((p) => p.alive && p.civId === 0);
const sickOf = (st) => citizens(st).filter((p) => p.sick > 0).length;

test('infectPerson / curePerson', () => {
  const sim = makeSim({ seed: 2 });
  const v = village(sim, { pop: 12 });
  const p = v.people[0];
  assert.equal(p.sick, 0);
  sim.api.infectPerson(p, 1.5);
  assert.ok(p.sick > 0, 'now sick');
  sim.api.curePerson(p);
  assert.equal(p.sick, 0);
  assert.ok(p.immune > sim.state.time.t, 'cured mortals are immune for a while');
  sim.api.infectPerson(p, 1);
  assert.equal(p.sick, 0, 'cannot be reinfected at once');
  assert.doesNotThrow(() => { sim.api.infectPerson(null); sim.api.curePerson(undefined); sim.api.infectPerson({}, NaN); });
});

test('disease spreads through a crowded village and then resolves', () => {
  const sim = makeSim({ seed: 11 });
  const v = village(sim, { pop: 60, food: 99999, houses: 12 });
  const st = sim.state;
  const deaths = [];
  sim.events.on('person:died', (e) => { if (e.p.civId === 0 && e.cause === 'plague') deaths.push(e); });
  for (let i = 0; i < 5; i++) sim.api.infectPerson(v.people[i * 3], 1);
  const ever = new Set();
  let peak = 0;
  for (let d = 0; d < 30; d++) {
    run(sim, DAY);
    for (const p of st.people) { if (p.civId !== 0) continue; p.hunger = 10; if (p.sick > 0) ever.add(p.id); }
    peak = Math.max(peak, sickOf(st));
    checkSane(sim);
  }
  assert.ok(ever.size > 5 + 3, `contagion reached others (${ever.size} ever sick)`);
  assert.ok(peak > 5, 'the outbreak grew before it faded');
  assert.equal(sickOf(st), 0, 'the outbreak burned out');
  const pop = citizens(st).length;
  assert.ok(pop >= 60 * 0.5, `most people survive an ordinary fever (${pop} of 60)`);
  for (const e of deaths) assert.equal(e.byGod, false, 'a natural plague is not the god\'s doing');
});

test('a severe, god-sent plague kills, and the dead are laid at the god\'s door', () => {
  const sim = makeSim({ seed: 13 });
  const v = village(sim, { pop: 40, food: 99999 });
  const st = sim.state;
  const deaths = [];
  sim.events.on('person:died', (e) => { if (e.p.civId === 0 && e.cause === 'plague') deaths.push(e); });
  for (const p of v.people) { p.health = 35; sim.api.infectPerson(p, 2.6, { byGod: true, force: true }); }
  assert.ok(sickOf(st) >= 35);
  run(sim, DAY * 6);
  assert.ok(deaths.length > 0, 'people died of it');
  assert.ok(deaths.every((e) => e.byGod === true), 'attributed to the god');
  checkSane(sim);
});

test('healers and the health modifier make people recover faster', () => {
  const sickDays = (health) => {
    const sim = makeSim({ seed: 17 });
    const v = village(sim, { pop: 30, food: 99999 });
    if (health !== 1) sim.state.civ.mods.test = { health };
    for (const p of v.people) sim.api.infectPerson(p, 1.2, { force: true });
    let total = 0;
    for (let d = 0; d < 12; d++) { run(sim, DAY); for (const p of sim.state.people) if (p.civId === 0) p.hunger = 10; total += sickOf(sim.state); }
    return total;
  };
  const poor = sickDays(0.5), good = sickDays(2.5);
  assert.ok(good < poor, `better health shortens the sickness (${good} < ${poor} sick-days)`);
});
