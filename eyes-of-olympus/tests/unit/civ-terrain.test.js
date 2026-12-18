// Civ core · terrain generation and world dressing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld, heightAt, slopeAt, WORLD } from '../../src/sim/world.js';
import { makeSim } from './civ-kit.js';

test('generateWorld is deterministic per seed and differs between seeds', () => {
  const a = generateWorld(4242), b = generateWorld(4242), c = generateWorld(4243);
  assert.equal(a.height.length, WORLD.GRID * WORLD.GRID);
  assert.deepEqual(a.height, b.height);
  assert.deepEqual(a.fertility, b.fertility);
  assert.deepEqual(a.peak, b.peak);
  assert.deepEqual(a.isles, b.isles);
  assert.notEqual(a.height, b.height, 'each call hands out its own arrays');
  let diff = 0; for (let i = 0; i < a.height.length; i += 13) if (Math.abs(a.height[i] - c.height[i]) > 0.5) diff++;
  assert.ok(diff > 1000, 'another seed gives another island');
});

test('terrain has the promised features', () => {
  for (const seed of [1, 7, 4242, 987654]) {
    const w = generateWorld(seed);
    let land = 0, max = -Infinity, min = Infinity, mi = 0;
    for (let i = 0; i < w.height.length; i++) {
      const h = w.height[i];
      assert.ok(Number.isFinite(h), 'finite heights');
      if (h > 0) land++;
      if (h > max) { max = h; mi = i; }
      if (h < min) min = h;
    }
    const frac = land / w.height.length;
    assert.ok(frac > 0.25 && frac < 0.6, `land fraction ${frac.toFixed(2)} (seed ${seed})`);
    assert.ok(max >= 470 && max <= 530, `summit ${max.toFixed(0)} m (seed ${seed})`);
    assert.ok(min < -20, 'a real sea floor');
    // world.peak marks the summit
    const px = (mi % WORLD.GRID) * WORLD.CELL - WORLD.HALF, pz = Math.floor(mi / WORLD.GRID) * WORLD.CELL - WORLD.HALF;
    assert.ok(Math.hypot(w.peak.x - px, w.peak.z - pz) < 40, 'world.peak is at the highest point');
    assert.ok(Math.abs(w.peak.h - max) < 12, 'world.peak.h is the summit height');
    // the map edge is open sea
    for (let i = 0; i < WORLD.GRID; i += 7) { assert.ok(w.height[i] < -3); assert.ok(w.height[(WORLD.GRID - 1) * WORLD.GRID + i] < -3); assert.ok(w.height[i * WORLD.GRID] < -3); assert.ok(w.height[i * WORLD.GRID + WORLD.GRID - 1] < -3); }
    // isles: 3–5, each really above the water
    assert.ok(w.isles.length >= 3 && w.isles.length <= 5, `isles ${w.isles.length}`);
    for (const isle of w.isles) { assert.ok(isle.r > 0); assert.ok(heightAt(w, isle.x, isle.z) > 1, 'isle centre is dry land'); }
    // a river that runs below sea level from the hills to the coast, and a harbour bay
    assert.ok(Array.isArray(w.river) && w.river.length > 10, 'river polyline');
    let wet = 0; for (const pt of w.river) if (heightAt(w, pt.x, pt.z) < 0.2) wet++;
    assert.ok(wet / w.river.length > 0.85, `river bed is carved below the sea (${wet}/${w.river.length})`);
    assert.ok(w.harbour && heightAt(w, w.harbour.x, w.harbour.z) < 0, 'harbour is water');
    // fertility is 0..1
    for (let i = 0; i < w.fertility.length; i += 11) assert.ok(w.fertility[i] >= 0 && w.fertility[i] <= 1);
    // there is plenty of ground a town can stand on
    let flat = 0;
    for (let z = -1200; z <= 1200; z += 48) for (let x = -1200; x <= 1200; x += 48) if (heightAt(w, x, z) > 2 && heightAt(w, x, z) < 120 && slopeAt(w, x, z) < 0.18) flat++;
    assert.ok(flat > 250, `buildable ground samples ${flat}`);
  }
});

test('generation is fast enough to run inside newGame / load / serialize', () => {
  const t0 = performance.now();
  generateWorld(31337);
  const cold = performance.now() - t0;
  const t1 = performance.now();
  generateWorld(31337);
  const warm = performance.now() - t1;
  assert.ok(cold < 2500, `cold generation took ${cold.toFixed(0)} ms`);   // ~250 ms on an idle machine
  assert.ok(warm < cold, 'the second call for a seed is served from the cache');
});

test('newGame dresses the world: forests, clearings, resource nodes, a tree index', () => {
  const sim = makeSim({ seed: 4242 }), w = sim.state.world, api = sim.api;
  assert.ok(w.trees.length >= 11000 && w.trees.length <= 17000, `trees ${w.trees.length}`);
  const kinds = {}, ids = new Set();
  for (const t of w.trees) {
    kinds[t.kind] = (kinds[t.kind] || 0) + 1; ids.add(t.id);
    assert.ok(Number.isFinite(t.x) && Number.isFinite(t.z) && t.scale > 0);
    assert.equal(t.state, 0);
  }
  assert.equal(ids.size, w.trees.length, 'tree ids are unique');
  for (const k of ['oak', 'pine', 'olive', 'cypress']) assert.ok(kinds[k] > 200, `${k}: ${kinds[k]}`);
  // no trees in the sea or above the treeline
  let bad = 0; for (const t of w.trees) { const h = heightAt(w, t.x, t.z); if (h < 0.3 || h > 400) bad++; }
  assert.equal(bad, 0);
  const nodes = {}; for (const n of w.nodes) { nodes[n.kind] = (nodes[n.kind] || 0) + 1; assert.ok(n.amount > 0 && n.r > 0 && Number.isFinite(n.x + n.z)); }
  for (const k of ['stone', 'ore', 'marble', 'crystal', 'berries', 'fish', 'spring']) assert.ok(nodes[k] >= 3, `${k} nodes: ${nodes[k]}`);
  for (const n of w.nodes) if (n.kind === 'fish') assert.ok(heightAt(w, n.x, n.z) < 0, 'fish live in water');
  // radius query agrees with brute force
  const c = sim.state.civ.center;
  for (const [x, z, r] of [[c.x + 150, c.z, 80], [0, 0, 200], [-400, 300, 35]]) {
    const got = api.treesInRadius(x, z, r).map((t) => t.id).sort((a, b) => a - b);
    const want = w.trees.filter((t) => (t.x - x) ** 2 + (t.z - z) ** 2 <= r * r).map((t) => t.id).sort((a, b) => a - b);
    assert.deepEqual(got, want);
  }
});
