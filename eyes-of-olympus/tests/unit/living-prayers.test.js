// Living world · prayers: they arise from real needs, are answered by a matching deed, and expire otherwise.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSim, village, run, checkSane, DAY } from './living-kit.js';

function watch(sim) {
  const ev = { new: [], answered: [], expired: [] };
  sim.events.on('prayer:new', (e) => ev.new.push(e));
  sim.events.on('prayer:answered', (e) => ev.answered.push(e));
  sim.events.on('prayer:expired', (e) => ev.expired.push(e));
  return ev;
}
const starve = (st) => { st.civ.res.food = 0; for (const p of st.people) if (p.civId === 0 && p.alive) p.hunger = 80; };
const content = (st) => { for (const p of st.people) if (p.civId === 0 && p.alive) { p.hunger = 10; p.faith = Math.max(p.faith, 45); } };

test('a contented city does not pray for help', () => {
  const sim = makeSim({ seed: 5 });
  village(sim, { pop: 40, food: 99999 });
  const ev = watch(sim);
  for (let d = 0; d < 3; d++) { content(sim.state); run(sim, DAY); }
  const needy = ev.new.filter((e) => ['food', 'heal', 'rain', 'protect', 'mercy', 'calm'].includes(e.prayer.kind));
  assert.equal(needy.length, 0, `no cries for help (${needy.map((e) => e.prayer.kind)})`);
});

test('hunger raises a prayer for food; a gift of food near the petitioner answers it', () => {
  const sim = makeSim({ seed: 5 });
  village(sim, { pop: 40, food: 99999 });
  const st = sim.state, ev = watch(sim);
  run(sim, DAY);
  starve(st);
  for (let i = 0; i < DAY * 2 && !st.prayers.some((p) => p.kind === 'food'); i++) { run(sim, 1); starve(st); }
  const pr = st.prayers.find((p) => p.kind === 'food');
  assert.ok(pr, 'someone prays for food');
  assert.ok(typeof pr.text === 'string' && pr.text.length > 8 && !/[{}]/.test(pr.text), `in their own words: "${pr.text}"`);
  assert.ok(pr.expires > st.time.t && pr.answered === false && Number.isFinite(pr.x) && Number.isFinite(pr.z));
  const who = st.people.find((p) => p.id === pr.personId);
  assert.ok(who && who.civId === 0, 'a real citizen is praying');
  assert.equal(ev.new.find((e) => e.prayer === pr).prayer.kind, 'food');

  // the wrong gift does not answer it
  sim.events.emit('deed', { type: 'rain', x: 0, z: 0, r: 0, amount: 5, good: true, answers: ['rain'] });
  assert.equal(pr.answered, false);
  // the right gift on a far shore does not answer it
  sim.events.emit('deed', { type: 'food', x: pr.x + 900, z: pr.z + 900, r: 30, amount: 50, good: true, answers: ['food'] });
  assert.equal(pr.answered, false);
  const faith0 = who.faith, n0 = st.god.deeds.prayersAnswered || 0;
  let xp = null;
  sim.api.awardXp = (track, amount, reason) => { xp = { track, amount, reason }; };
  sim.events.emit('deed', { type: 'food', x: pr.x + 10, z: pr.z, r: 30, amount: 50, powerId: 'cornucopia', good: true, answers: ['food', 'mercy'] });
  assert.equal(pr.answered, true);
  assert.equal(ev.answered.length >= 1 && ev.answered.some((e) => e.prayer === pr), true);
  assert.equal(st.god.deeds.prayersAnswered, n0 + ev.answered.length);
  assert.ok(who.faith > faith0, 'the petitioner believes');
  assert.ok(xp && xp.track === 'grace' && xp.amount > 0 && /prayer/i.test(xp.reason), 'grace XP awarded');
  run(sim, 15);
  assert.ok(!st.prayers.includes(pr), 'an answered prayer is cleared after a moment');
  checkSane(sim);
});

test('an ignored prayer expires and costs faith; open prayers never exceed eight', () => {
  const sim = makeSim({ seed: 5 });
  village(sim, { pop: 60, food: 99999 });
  const st = sim.state, ev = watch(sim);
  run(sim, DAY * 0.7);
  let maxOpen = 0;
  for (let i = 0; i < DAY * 6; i++) {
    run(sim, 1);
    if (i % 30 === 0) { starve(st); for (const p of st.people) if (p.civId === 0 && p.alive) { p.health = Math.max(p.health, 60); p.fear = 70; } }
    maxOpen = Math.max(maxOpen, st.prayers.filter((p) => !p.answered).length);
  }
  assert.ok(ev.new.length >= 3, `prayers kept coming (${ev.new.length})`);
  assert.ok(maxOpen <= 8, `never more than eight open (${maxOpen})`);
  const real = ev.expired.filter((e) => !e.lapsed);
  assert.ok(real.length >= 1, 'unanswered prayers expired');
  assert.equal(ev.answered.length, 0);
  assert.equal(st.god.deeds.prayersIgnored, real.length);
  for (const e of ev.expired) assert.ok(!st.prayers.includes(e.prayer), 'expired prayers are removed');
  checkSane(sim);
});

test('a prayer whose need has passed lapses quietly', () => {
  const sim = makeSim({ seed: 5 });
  village(sim, { pop: 40, food: 99999 });
  const st = sim.state, ev = watch(sim);
  run(sim, DAY);
  starve(st);
  for (let i = 0; i < DAY * 2 && !st.prayers.some((p) => p.kind === 'food'); i++) { run(sim, 1); starve(st); }
  assert.ok(st.prayers.some((p) => p.kind === 'food'));
  st.civ.res.food = 99999;
  const ignored0 = st.god.deeds.prayersIgnored || 0;
  for (let d = 0; d < 3; d++) { content(st); run(sim, DAY); }
  const food = ev.expired.filter((e) => e.prayer.kind === 'food');
  assert.ok(food.length >= 1 && food.every((e) => e.lapsed === true), 'lapsed, not ignored');
  assert.equal((st.god.deeds.prayersIgnored || 0) - ignored0, ev.expired.filter((e) => !e.lapsed).length);
});

test('plague, fire and raiders each raise the fitting prayer', () => {
  const kinds = (setup) => {
    const sim = makeSim({ seed: 8 });
    const v = village(sim, { pop: 50, soldiers: 4, food: 99999 });
    const ev = watch(sim);
    run(sim, DAY * 0.7);
    setup(sim, v);
    for (let i = 0; i < 12; i++) { run(sim, DAY / 8); for (const p of sim.state.people) if (p.civId === 0) p.hunger = 10; }
    return ev.new.map((e) => e.prayer.kind);
  };
  assert.ok(kinds((sim, v) => { for (let i = 0; i < 12; i++) sim.api.infectPerson(v.people[i], 1.6, { force: true }); }).includes('heal'), 'the sick pray for healing');
  assert.ok(kinds((sim, v) => { for (const b of v.buildings.slice(1, 5)) { b.status = 'burning'; b.fire = 0.6; } }).includes('rain'), 'a burning town prays for rain');
  assert.ok(kinds((sim) => { sim.debug.spawnThreat('raid'); }).some((k) => k === 'protect' || k === 'victory'), 'a town under attack prays for protection');
});

test('a deed that lists the prayers it answers is believed (deed.answers)', () => {
  const sim = makeSim({ seed: 5 });
  village(sim, { pop: 40, food: 99999 });
  const st = sim.state;
  run(sim, DAY);
  starve(st);
  for (let i = 0; i < DAY * 2 && !st.prayers.some((p) => p.kind === 'food'); i++) { run(sim, 1); starve(st); }
  const pr = st.prayers.find((p) => p.kind === 'food');
  assert.ok(pr);
  sim.events.emit('deed', { type: 'some_new_power', x: pr.x, z: pr.z, r: 40, amount: 10, good: true, answers: ['food'] });
  assert.equal(pr.answered, true);
});
