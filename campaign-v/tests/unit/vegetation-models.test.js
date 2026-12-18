// Vegetation / weather-fx: the procedural builders that need no GPU — tree, bush, stump, ground-cover and rock
// geometry, the deterministic rock scatter, and the mist site search.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, TREE_INFO, buildTreeModel, buildStump, buildBush } from '../../src/render/vegetation/treeModels.js';
import { buildGrassTuft, buildReedClump, buildFlowerSprig } from '../../src/render/vegetation/coverModels.js';
import { buildRock, scatterRocks } from '../../src/render/vegetation/rocks.js';
import { findMistSites } from '../../src/render/weatherfx/mist.js';
import { generateWorld, heightAt, WORLD } from '../../src/sim/world.js';

const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

/** Every vertex attribute finite, indices in range, and the vegetation vertex layout present. */
function checkGeometry(g, label, needSway = true) {
  const n = g.attributes.position.count;
  assert.ok(n > 0, `${label}: has vertices`);
  for (const name of needSway ? ['position', 'normal', 'uv', 'color', 'aSway'] : ['position', 'normal', 'uv', 'color']) {
    const a = g.attributes[name];
    assert.ok(a, `${label}: attribute ${name}`);
    assert.equal(a.count, n, `${label}: ${name} count`);
    for (let i = 0; i < a.array.length; i++) if (!Number.isFinite(a.array[i])) assert.fail(`${label}: ${name}[${i}] is not finite`);
  }
  if (g.index) for (let i = 0; i < g.index.count; i++) assert.ok(g.index.array[i] < n, `${label}: index in range`);
}

test('every tree species builds near, mid and far models inside its triangle budget', () => {
  // the six simulation kinds first (indices are stable), then the render-only Aegean species
  assert.deepEqual(KINDS, ['oak', 'pine', 'olive', 'cypress', 'palm', 'crystal', 'plane', 'fig', 'shrub']);
  for (const kind of KINDS) {
    const m = buildTreeModel(kind);
    assert.equal(m.kind, kind);
    assert.ok(m.height > 3 && m.height < 30, `${kind} height ${m.height}`);
    assert.ok(m.crownR > 0.5 && m.crownR < 12, `${kind} crown radius ${m.crownR}`);
    assert.ok(TREE_INFO[kind], `${kind} listed in TREE_INFO`);
    const parts = { 'near bark': m.near.bark, 'near leaf': m.near.leaf, 'mid bark': m.mid.bark, 'mid leaf': m.mid.leaf, far: m.far };
    for (const k in parts) checkGeometry(parts[k], `${kind} ${k}`);
    const near = tris(m.near.bark) + tris(m.near.leaf), mid = tris(m.mid.bark) + tris(m.mid.leaf), far = tris(m.far);
    assert.ok(near <= 2400, `${kind} near ${near} tris`);
    assert.ok(mid <= 520 && mid < near, `${kind} mid ${mid} tris`);
    assert.ok(far <= 72 && far < mid, `${kind} far ${far} tris`);
    // models stand on the ground at the origin and rise along +Y
    m.far.computeBoundingBox();
    assert.ok(m.far.boundingBox.min.y < 0.5 && m.far.boundingBox.max.y > m.height * 0.6, `${kind} far model spans the tree height`);
  }
});

test('tree models are deterministic', () => {
  const a = buildTreeModel('oak'), b = buildTreeModel('oak');
  assert.deepEqual(Array.from(a.near.bark.attributes.position.array.slice(0, 300)), Array.from(b.near.bark.attributes.position.array.slice(0, 300)));
  assert.equal(tris(a.near.leaf), tris(b.near.leaf));
});

test('stump, bushes and ground cover build clean geometry', () => {
  checkGeometry(buildStump(), 'stump');
  for (const v of [0, 1]) { const g = buildBush(v); checkGeometry(g, `bush ${v}`); assert.ok(tris(g) <= 60); }
  const tuft = buildGrassTuft();
  checkGeometry(tuft, 'grass tuft');
  assert.ok(tris(tuft) <= 12, 'grass tufts stay tiny: tens of thousands are drawn');
  checkGeometry(buildReedClump(), 'reed clump');
  checkGeometry(buildFlowerSprig(11), 'flower sprig');
});

test('rocks: finite, sit on a buried base, and differ by seed', () => {
  const a = buildRock(101, 2, [1, 0.78, 0.9]), b = buildRock(202, 2, [1, 0.78, 0.9]);
  checkGeometry(a, 'rock', false);
  a.computeBoundingBox();
  assert.ok(a.boundingBox.min.y < 0 && a.boundingBox.min.y > -1.2, 'base dips just below the ground');
  assert.ok(a.boundingBox.max.y > 0.3);
  assert.notDeepEqual(Array.from(a.attributes.position.array.slice(0, 60)), Array.from(b.attributes.position.array.slice(0, 60)));
});

test('rock scatter is deterministic, on land, and survives local terrain edits', () => {
  const w = generateWorld(7);
  const r1 = scatterRocks(w, 1), r2 = scatterRocks(w, 1);
  assert.ok(r1.length > 300 && r1.length < 9000, `rock count ${r1.length}`);
  assert.equal(r1.length, r2.length);
  for (let i = 0; i < r1.length; i += 37) { assert.equal(r1[i].x, r2[i].x); assert.equal(r1[i].z, r2[i].z); assert.equal(r1[i].big, r2[i].big); }
  for (const r of r1) {
    assert.ok(Number.isFinite(r.x) && Number.isFinite(r.z) && Math.abs(r.x) < WORLD.HALF && Math.abs(r.z) < WORLD.HALF);
    assert.ok(heightAt(w, r.x, r.z) > w.seaLevel - 2.5, 'no rocks on the deep sea bed');
  }
  assert.ok(scatterRocks(w, 0.4).length < r1.length, 'density thins the scatter');
  // raise one hill: rocks far from the edit keep their exact places (per-cell hashing, no global sequence)
  const far = r1.filter((r) => Math.hypot(r.x - 400, r.z - 400) > 400).map((r) => `${r.x.toFixed(3)},${r.z.toFixed(3)}`);
  const G = w.grid;
  for (let iz = 0; iz < G; iz++) for (let ix = 0; ix < G; ix++) {
    const x = ix * w.cell - WORLD.HALF, z = iz * w.cell - WORLD.HALF, d = Math.hypot(x - 400, z - 400);
    if (d < 120) w.height[iz * G + ix] += 40 * (1 - d / 120);
  }
  const after = new Set(scatterRocks(w, 1).map((r) => `${r.x.toFixed(3)},${r.z.toFixed(3)}`));
  let kept = 0;
  for (const k of far) if (after.has(k)) kept++;
  assert.equal(kept, far.length, 'rocks away from the edit did not move');
});

test('mist gathers in low ground', () => {
  const w = generateWorld(7);
  const sites = findMistSites(w);
  assert.ok(sites.length >= 40 && sites.length % 2 === 0, `site count ${sites.length / 2}`);
  let sum = 0;
  for (let i = 0; i < sites.length; i += 2) {
    const h = heightAt(w, sites[i], sites[i + 1]);
    assert.ok(h > w.seaLevel - 3 && h < w.seaLevel + 150, `site height ${h}`);
    sum += h;
  }
  assert.ok(sum / (sites.length / 2) < 60, 'sites average well below the hills');
  assert.deepEqual(Array.from(findMistSites(w)), Array.from(sites), 'deterministic');
});
