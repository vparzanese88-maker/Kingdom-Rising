// Living world · faith, fear, hubris: the god's deeds are witnessed, and mortals answer them with their bodies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSim, village, run, checkSane, DAY } from './living-kit.js';
import { hubrisCeiling, EXILE_CIV } from '../../src/sim/living/faith.js';

const citizens = (st) => st.people.filter((p) => p.alive && p.civId === 0);
const avg = (list, key) => list.reduce((s, p) => s + p[key], 0) / (list.length || 1);
const within = (st, x, z, r) => citizens(st).filter((p) => Math.hypot(p.x - x, p.z - z) <= r);

test('a merciful deed raises faith and calms fear in those who see it', () => {
  const sim = makeSim({ seed: 5 });
  const v = village(sim, { pop: 50, food: 5000 });
  const st = sim.state;
  for (const p of v.people) p.fear = 30;
  const f0 = avg(citizens(st), 'faith'), r0 = avg(citizens(st), 'fear');
  sim.events.emit('deed', { type: 'heal', x: v.site.x, z: v.site.z, r: 40, amount: 20, powerId: 'heal', good: true, answers: ['heal'] });
  assert.ok(avg(citizens(st), 'faith') > f0 + 3, 'faith rose');
  assert.ok(avg(citizens(st), 'fear') < r0 - 3, 'fear fell');
  assert.ok(citizens(st).some((p) => p.urge && (p.urge.kind === 'cheer' || p.urge.kind === 'pray')), 'some cheer or pray');
  checkSane(sim);
});

test('wrath terrifies witnesses: fear jumps, people flee or cower; soldiers hold', () => {
  const sim = makeSim({ seed: 5 });
  const v = village(sim, { pop: 50, soldiers: 5, food: 5000 });
  const st = sim.state;
  sim.events.emit('deed', { type: 'smite', x: v.site.x, z: v.site.z, r: 20, amount: 30, powerId: 'lightning', good: false, answers: [] });
  assert.ok(avg(citizens(st), 'fear') > 20, `fear is now ${avg(citizens(st), 'fear').toFixed(1)}`);
  const urges = citizens(st).filter((p) => p.urge).map((p) => p.urge.kind);
  assert.ok(urges.includes('flee') || urges.includes('cower'), 'they run or cower');
  for (const p of citizens(st)) if (p.role === 'soldier') assert.ok(!p.urge || (p.urge.kind !== 'flee' && p.urge.kind !== 'cower'), 'soldiers do not break');
  for (const p of citizens(st)) if (p.urge && p.urge.kind === 'flee') { assert.ok(Number.isFinite(p.urge.x) && Number.isFinite(p.urge.z)); assert.ok(p.urge.until > st.time.t); }
});

test('effects are local: eyewitnesses feel most, the far side of the city hears of it, a distant shore knows nothing', () => {
  const sim = makeSim({ seed: 5 });
  const v = village(sim, { pop: 40, food: 5000 });
  const st = sim.state;
  // a second knot of citizens 400 m off
  const far = v.people.slice(0, 15);
  for (const p of far) { p.x += 400; p.tx = p.x; }
  run(sim, 2);
  const nearSet = v.people.slice(15);
  const n0 = avg(nearSet, 'fear'), f0 = avg(far, 'fear');
  sim.events.emit('deed', { type: 'quake', x: v.site.x, z: v.site.z, r: 30, amount: 30, good: false, answers: [] });
  const dNear = avg(nearSet, 'fear') - n0, dFar = avg(far, 'fear') - f0;
  assert.ok(dNear > 15, `eyewitnesses are shaken (+${dNear.toFixed(1)})`);
  assert.ok(dFar > 0 && dFar < dNear * 0.6, `hearsay is weaker (+${dFar.toFixed(1)})`);
  const before = citizens(st).map((p) => p.fear + p.faith);
  sim.events.emit('deed', { type: 'smite', x: v.site.x + 1400, z: v.site.z - 1400, r: 20, amount: 50, good: false, answers: [] });
  assert.deepEqual(citizens(st).map((p) => p.fear + p.faith), before, 'a bolt on a far shore changes nothing here');
});

test('adjustFaith(area|null, dFaith, dFear) applies to civ 0 only, clamped 0..100', () => {
  const sim = makeSim({ seed: 5 });
  const v = village(sim, { pop: 30, food: 5000 });
  const st = sim.state;
  const inside = within(st, v.site.x, v.site.z, 20), outside = citizens(st).filter((p) => !inside.includes(p));
  assert.ok(inside.length > 0 && outside.length > 0);
  const fi = inside.map((p) => p.faith), fo = outside.map((p) => p.faith);
  sim.api.adjustFaith({ x: v.site.x, z: v.site.z, r: 20 }, 10, 7);
  inside.forEach((p, i) => assert.ok(p.faith > fi[i] && p.fear > 5, 'inside changed'));
  outside.forEach((p, i) => assert.equal(p.faith, fo[i], 'outside untouched'));
  sim.api.adjustFaith(null, 500, 500);
  for (const p of citizens(st)) { assert.equal(p.faith, 100); assert.equal(p.fear, 100); }
  sim.api.adjustFaith(null, -500, -500);
  for (const p of citizens(st)) { assert.equal(p.faith, 0); assert.equal(p.fear, 0); }
  const foreign = st.people.find((p) => p.civId !== 0);
  if (foreign) { const f = foreign.faith; sim.api.adjustFaith(null, 50, 50); assert.equal(foreign.faith, f, 'foreigners are not ours to sway'); }
  const snapshot = citizens(st).map((p) => p.faith + p.fear);
  assert.doesNotThrow(() => { sim.api.adjustFaith({ x: NaN, z: 0, r: 10 }, 9, 9); sim.api.adjustFaith(null, NaN, undefined); sim.api.adjustFaith({ x: 0, z: 0 }, 9, 9); });
  assert.deepEqual(citizens(st).map((p) => p.faith + p.fear), snapshot, 'malformed calls change nothing');
  checkSane(sim);
});

test('a blow that falls on raiders is a rescue, not a terror', () => {
  const sim = makeSim({ seed: 5 });
  const v = village(sim, { pop: 30, food: 5000 });
  const st = sim.state;
  st.people.push({ ...v.people[0], id: 987654, civId: 3, role: 'raider', x: v.site.x + 10, z: v.site.z, alive: true, urge: null });
  const f0 = avg(citizens(st), 'faith');
  sim.events.emit('deed', { type: 'smite', x: v.site.x + 10, z: v.site.z, r: 15, amount: 30, good: false, answers: [] });
  assert.ok(avg(citizens(st), 'faith') > f0 + 2, 'they thank the god');
  assert.ok(avg(citizens(st), 'fear') < 25, 'and are not terrified');
});

test('faith ebbs when the god is silent, fear fades, and the stats follow the people', () => {
  const sim = makeSim({ seed: 5 });
  const v = village(sim, { pop: 40, food: 99999, shrine: false });
  const st = sim.state;
  for (const p of v.people) { p.faith = 70; p.fear = 60; }
  run(sim, DAY * 8);
  for (const p of st.people) if (p.civId === 0) p.hunger = 10;
  const s = st.civ.stats;
  assert.ok(avg(citizens(st), 'faith') < 62, 'faith decays without deeds');
  assert.ok(avg(citizens(st), 'fear') < 15, 'fear fades');
  assert.ok(Math.abs(s.faith - avg(citizens(st), 'faith')) < 3 && Math.abs(s.fear - avg(citizens(st), 'fear')) < 3, 'civ.stats mirror the people');
  assert.ok(s.happiness >= 0 && s.happiness <= 100 && s.hubris >= 0 && s.hubris <= hubrisCeiling(st));
  checkSane(sim);
});

test('fear is published as civ.mods.fear; Dread Aspect turns it into harder work', () => {
  const frightened = (dread) => {
    const sim = makeSim({ seed: 5 });
    const v = village(sim, { pop: 30, food: 5000 });
    if (dread) sim.state.god.aspects.dread_aspect = 1;
    for (const p of v.people) p.fear = 80;
    run(sim, 6);
    return sim.state.civ.mods.fear;
  };
  const plain = frightened(false), dread = frightened(true);
  assert.ok(plain && plain.work < 1, 'the frightened work less');
  assert.ok(dread && dread.work > 1, 'unless the god wears dread as a crown');
});

test('unrelenting terror ends in an exodus that is laid at the god\'s door', () => {
  const sim = makeSim({ seed: 9 });
  const v = village(sim, { pop: 30, food: 5000 });
  const st = sim.state;
  const ex = [];
  sim.events.on('civ:exodus', (e) => ex.push(e));
  for (let i = 0; i < 24 && !ex.length; i++) { sim.events.emit('deed', { type: 'terror', x: v.site.x, z: v.site.z, r: 60, amount: 30, good: false, answers: [] }); run(sim, DAY / 12); }
  assert.equal(ex.length, 1, 'they fled the city');
  assert.ok(ex[0].count >= 3 && ex[0].byGod === true);
  assert.equal(st.people.filter((p) => p.civId === EXILE_CIV).length, ex[0].count, 'exiles are no longer citizens');
  assert.ok(citizens(st).length <= 30 - ex[0].count);
  run(sim, DAY * 6);
  assert.equal(st.people.filter((p) => p.civId === EXILE_CIV).length, 0, 'the exiles have left the map');
  checkSane(sim);
});

test('answered grace brings a festival; pride rises only as far as the age allows', () => {
  const sim = makeSim({ seed: 5 });
  const v = village(sim, { pop: 40, food: 99999 });
  const st = sim.state;
  let feasts = 0;
  sim.events.on('civ:festival', () => feasts++);
  for (let i = 0; i < 12; i++) { sim.events.emit('deed', { type: 'food', x: v.site.x, z: v.site.z, r: 40, amount: 40, good: true, answers: ['food'] }); run(sim, 20); }
  run(sim, DAY);
  assert.ok(feasts >= 1, 'a festival was held');
  assert.ok(st.civ.flags.festivalUntil > 0);
  // a faithless, comfortable, clever city grows proud — but hide-tent dwellers cannot be very proud
  for (const p of st.people) if (p.civId === 0) p.faith = 0;
  st.civ.res.knowledge = 5000;
  run(sim, DAY * 30);
  assert.ok(st.civ.stats.hubris <= hubrisCeiling(st) + 1e-9, `hubris ${st.civ.stats.hubris} within the ceiling ${hubrisCeiling(st)}`);
  checkSane(sim);
});
