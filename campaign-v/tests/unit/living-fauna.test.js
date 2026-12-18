// Living world · fauna: herds stay on the map and out of the sea, breed up to what the land carries, and die.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSim, village, run, checkSane, DAY } from './living-kit.js';
import { ECO } from '../../src/sim/living/fauna.js';
import { FAUNA, FAUNA_BY_ID } from '../../src/sim/data/creatures.js';
import { heightAt } from '../../src/sim/world.js';

const count = (st, type) => st.fauna.filter((f) => f.alive && f.type === type).length;

test('a new world is seeded with wild herds, predators and gulls, all in sane places', () => {
  const sim = makeSim({ seed: 3 });
  const st = sim.state;
  for (const type of ['deer', 'boar', 'wolf', 'gull']) assert.ok(count(st, type) > 0, `${type} seeded`);
  for (const f of st.fauna) {
    assert.ok(FAUNA_BY_ID[f.type], `known type ${f.type}`);
    assert.ok(Number.isFinite(f.herd), 'belongs to a herd');
    if (!FAUNA_BY_ID[f.type].flying) assert.ok(heightAt(st.world, f.x, f.z) > st.world.seaLevel - 0.5, `${f.type} seeded on land`);
  }
  checkSane(sim);
});

test('fauna stays in bounds and out of deep water for 30 days, and populations neither explode nor vanish', () => {
  const sim = makeSim({ seed: 3 });
  const st = sim.state;
  const start = { deer: count(st, 'deer'), wolf: count(st, 'wolf') };
  let born = 0, died = 0, seen = new Set(st.fauna.map((f) => f.id));
  sim.events.on('fauna:died', () => died++);
  for (let d = 0; d < 30; d++) {
    run(sim, DAY);
    checkSane(sim);                       // includes: every animal on the map, none in deep water, no NaN
    for (const f of st.fauna) if (!seen.has(f.id)) { seen.add(f.id); born++; }
  }
  assert.ok(born > 0, 'animals were born');
  assert.ok(died > 0, 'animals died (predation, age or accident)');
  for (const type in ECO) {
    const n = count(st, type);
    assert.ok(n <= ECO[type].cap * 1.35 + 4, `${type} within carrying capacity (${n} of ${ECO[type].cap})`);
  }
  assert.ok(count(st, 'deer') >= Math.min(start.deer, 8), 'deer persist');
  assert.ok(st.fauna.length < 600, 'the list is pruned of old carcasses');
});

test('a hunted-out species returns from the wilds', () => {
  const sim = makeSim({ seed: 4 });
  const st = sim.state;
  for (const f of st.fauna.slice()) if (f.type === 'deer' && f.alive) sim.api.killFauna(f, 'test');
  assert.equal(count(st, 'deer'), 0);
  run(sim, DAY * 8);
  assert.ok(count(st, 'deer') > 0, 'deer wandered back in');
});

test('spawnFauna / killFauna / faunaInRadius', () => {
  const sim = makeSim({ seed: 5 });
  const st = sim.state, v = village(sim, { pop: 5 });
  const made = sim.api.spawnFauna('horse', v.site.x + 60, v.site.z, 4);
  assert.equal(made.length, 4);
  for (const f of made) { assert.equal(f.type, 'horse'); assert.ok(f.alive && f.hp > 0); assert.ok(st.fauna.includes(f)); }
  const near = sim.api.faunaInRadius(v.site.x + 60, v.site.z, 30, (f) => f.type === 'horse');
  assert.equal(near.length, 4);
  let ev = null;
  sim.events.on('fauna:died', (e) => { ev = e; });
  sim.api.killFauna(made[0], 'lightning');
  assert.equal(made[0].alive, false);
  assert.equal(made[0].anim, 'dead');
  assert.equal(ev.f, made[0]); assert.equal(ev.cause, 'lightning');
  assert.equal(sim.api.faunaInRadius(v.site.x + 60, v.site.z, 30, (f) => f.type === 'horse').length, 3);
  assert.deepEqual(sim.api.spawnFauna('unicorn', 0, 0, 3), [], 'unknown types make nothing');
  assert.doesNotThrow(() => sim.api.killFauna(null, 'x'));
  assert.doesNotThrow(() => sim.api.killFauna(made[0], 'twice'));
});

test('penned livestock keep their pen and stay near it', () => {
  const sim = makeSim({ seed: 6 });
  const st = sim.state, v = village(sim, { pop: 10 });
  const pen = { id: 999001, x: v.site.x + 40, z: v.site.z + 40 };
  const flock = sim.api.spawnFauna('sheep', pen.x, pen.z, 6, { penId: pen.id });
  assert.equal(flock.length, 6);
  run(sim, DAY * 2);
  for (const f of flock) {
    if (!f.alive) continue;
    assert.equal(f.penId, pen.id);
    assert.ok(Math.hypot(f.x - pen.x, f.z - pen.z) < 60, 'grazes close to the fold');
  }
});

test('debug.showcaseFauna puts one living group of every animal at the spot', () => {
  const sim = makeSim({ seed: 7 });
  const v = village(sim, { pop: 3 });
  const out = sim.debug.showcaseFauna(v.site.x, v.site.z);
  assert.equal(out.length, FAUNA.length);
  for (const g of out) {
    assert.ok(g.ids.length >= 1, `${g.type} present`);
    const f = sim.state.fauna.find((a) => a.id === g.ids[0]);
    assert.ok(f && f.alive && Math.hypot(f.x - v.site.x, f.z - v.site.z) < 80);
  }
  run(sim, 20);
  checkSane(sim);
});

test('fauna is deterministic for a seed', () => {
  const sig = () => { const sim = makeSim({ seed: 12 }); run(sim, DAY * 3); return sim.state.fauna.map((f) => `${f.type}${f.x.toFixed(3)}${f.z.toFixed(3)}${f.alive}`).join('|'); };
  assert.equal(sig(), sig());
});
