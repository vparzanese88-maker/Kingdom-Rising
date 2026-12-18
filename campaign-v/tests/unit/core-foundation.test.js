// Core foundation tests: RNG, event bus, world heightfield, simulation shell and save round-trip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RNG, fbm, hash2 } from '../../src/core/rng.js';
import { EventBus } from '../../src/core/events.js';
import { generateWorld, heightAt, sculpt, raycastTerrain, isLand, WORLD, surfaceAt } from '../../src/sim/world.js';
import { Simulation } from '../../src/sim/sim.js';
import { POWERS, POWER_BY_ID, STARTING_POWERS, xpForLevel, LEVEL_CAP, ASPECTS } from '../../src/sim/data/powers.js';
import { GODS } from '../../src/sim/data/gods.js';
import { FORM_BY_ID } from '../../src/sim/data/forms.js';
import { BUILDINGS, BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { CREATURE_BY_ID } from '../../src/sim/data/creatures.js';
import { AGES } from '../../src/sim/data/ages.js';

test('RNG is deterministic and in range', () => {
  const a = new RNG(42), b = new RNG(42);
  for (let i = 0; i < 1000; i++) { const v = a.next(); assert.equal(v, b.next()); assert.ok(v >= 0 && v < 1); }
  assert.notEqual(new RNG(1).next(), new RNG(2).next());
  assert.ok(fbm(1.3, 2.7, 5) >= 0 && fbm(1.3, 2.7, 5) <= 1);
  assert.equal(hash2(3, 4, 5), hash2(3, 4, 5));
});

test('EventBus delivers, unsubscribes and isolates throwing handlers', () => {
  const bus = new EventBus(); let n = 0;
  const off = bus.on('x', () => n++);
  bus.on('x', () => { throw new Error('boom'); });
  const orig = console.error; console.error = () => {};
  bus.emit('x'); off(); bus.emit('x');
  console.error = orig;
  assert.equal(n, 1);
});

test('world generation is deterministic, has land, sea and a high sacred peak', () => {
  const a = generateWorld(7), b = generateWorld(7), c = generateWorld(8);
  assert.deepEqual(Array.from(a.height.slice(0, 2000)), Array.from(b.height.slice(0, 2000)));
  assert.notDeepEqual(Array.from(a.height.slice(70000, 70200)), Array.from(c.height.slice(70000, 70200)));
  let land = 0; for (const h of a.height) { assert.ok(Number.isFinite(h)); if (h > 0) land++; }
  const frac = land / a.height.length;
  assert.ok(frac > 0.15 && frac < 0.6, `land fraction ${frac}`);
  assert.ok(a.peak.h > 350, `peak ${a.peak.h}`);
  assert.ok(isLand(a, a.peak.x, a.peak.z));
  assert.equal(heightAt(a, 99999, 0), -80);
  for (const f of a.fertility) assert.ok(f >= 0 && f <= 1);
});

test('sculpt raises land, bumps version and returns a dirty rect; raycast hits terrain and sea', () => {
  const w = generateWorld(11);
  const x = w.peak.x, z = w.peak.z + 500;
  const h0 = heightAt(w, x, z), v0 = w.heightVersion;
  const rect = sculpt(w, x, z, 60, 'raise', 30);
  assert.ok(rect && rect.x0 < x && rect.x1 > x);
  assert.ok(heightAt(w, x, z) > h0 + 20);
  assert.ok(w.heightVersion > v0);
  const hit = raycastTerrain(w, x, 1500, z, 0, -1, 0);
  assert.ok(hit && Math.abs(hit.y - surfaceAt(w, x, z)) < 0.5);
  const sea = raycastTerrain(w, WORLD.HALF - 20, 500, WORLD.HALF - 20, 0, -1, 0);
  assert.ok(sea && sea.water && Math.abs(sea.y - w.seaLevel) < 1e-6);
});

test('simulation clock, serialize and load round-trip (terrain edits, trees, Infinity)', () => {
  const sim = new Simulation();
  sim.newGame({ seed: 99, godId: 'athena', peopleId: 'aithrioi' });
  assert.equal(sim.state.god.id, 'athena');
  sim.step(125);
  assert.ok(sim.state.time.day >= 1);
  const w = sim.state.world;
  sculpt(w, 50, 60, 80, 'lower', 20);
  w.seaLevel = 3;
  const hBefore = heightAt(w, 50, 60), nTrees = w.trees.length;
  sim.state.hazards.push({ id: 999999, kind: 'spring', x: 0, z: 0, y: 0, r: 10, t0: 0, dur: Infinity, power: 1, source: 'god', data: {} });
  const snap = JSON.parse(JSON.stringify(sim.serialize()));
  const sim2 = new Simulation();
  sim2.load(snap);
  assert.ok(Math.abs(heightAt(sim2.state.world, 50, 60) - hBefore) < 0.05);
  assert.equal(sim2.state.world.seaLevel, 3);
  assert.equal(sim2.state.world.trees.length, nTrees);
  assert.equal(sim2.state.hazards.find((h) => h.id === 999999).dur, Infinity);
  assert.equal(sim2.state.time.day, sim.state.time.day);
  sim2.step(5); // keeps running after load
  assert.ok(Number.isFinite(sim2.state.time.t));
});

test('design tables are internally consistent', () => {
  assert.equal(GODS.length, 12);
  for (const g of GODS) {
    assert.ok(POWER_BY_ID[g.signature] && POWER_BY_ID[g.signature].god === g.id, `signature of ${g.id}`);
    assert.ok(FORM_BY_ID[g.sacredForm], `sacred form of ${g.id}`);
    assert.equal(g.hotbar.length, 10);
    for (const id of g.hotbar) assert.ok(POWER_BY_ID[id], `${g.id} hotbar ${id}`);
  }
  const ids = new Set();
  for (const p of POWERS) {
    assert.ok(!ids.has(p.id), `duplicate power ${p.id}`); ids.add(p.id);
    assert.ok(['grace', 'wrath', 'wonder'].includes(p.align));
    assert.ok(p.level >= 1 && p.level <= LEVEL_CAP);
    if (p.creature) assert.ok(CREATURE_BY_ID[p.creature], `creature of ${p.id}`);
    // The brief forbids timed limits on powers: the catalogue must not define any.
    for (const k of ['cooldown', 'mana', 'cost', 'charges', 'energy']) assert.equal(p[k], undefined, `${p.id} has ${k}`);
  }
  for (const id of STARTING_POWERS) assert.ok(POWER_BY_ID[id]);
  for (let n = 2; n <= LEVEL_CAP; n++) assert.ok(xpForLevel(n) > xpForLevel(n - 1));
  for (const b of BUILDINGS) { if (b.upTo) assert.ok(BUILDING_BY_ID[b.upTo], `${b.id} upTo`); assert.ok(b.age >= 0 && b.age < AGES.length); }
  for (const a of AGES) if (a.requires) for (const id of a.requires.buildings) { assert.ok(BUILDING_BY_ID[id], `age req ${id}`); assert.ok(BUILDING_BY_ID[id].age <= a.index, `${id} available in age ${a.index}`); }
  assert.equal(new Set(ASPECTS.map((a) => a.id)).size, ASPECTS.length);
});
