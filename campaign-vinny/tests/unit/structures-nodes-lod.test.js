// Resource nodes at the 'low' tier: a lite model (LOD 2) keeps each outcrop's silhouette with the scatter left out,
// and the manager picks it for every node at 'low' while the other tiers keep their near / far models.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { nodeModel, NODE_KINDS, createNodes } from '../../src/render/structures/nodes.js';
import { generateWorld } from '../../src/sim/world.js';

const tris = (m) => { let n = 0; for (const g of m.groups) for (const p of g.parts) n += (p.geo.index ? p.geo.index.count : p.geo.attributes.position.count) / 3; return n; };
const box = (m) => { const b = new THREE.Box3(); for (const g of m.groups) for (const p of g.parts) { p.geo.computeBoundingBox(); b.union(p.geo.boundingBox); } return b; };

test('the lite node model is much lighter than the far model and keeps the outcrop it stands for', () => {
  // roughly the mix of a grown city's island (the perf scene: 30 stone, 40 berries, 22 fish ...)
  const mix = { stone: 30, ore: 15, marble: 11, crystal: 7, berries: 40, spring: 9, fish: 22 };
  let far = 0, lite = 0;
  for (const kind of NODE_KINDS) {
    for (let v = 0; v < 3; v++) {
      const m1 = nodeModel(kind, v, 1), m2 = nodeModel(kind, v, 2);
      const t1 = tris(m1), t2 = tris(m2);
      assert.ok(t2 <= t1 * 0.95, `${kind} v${v}: lite ${t2} lighter than far ${t1}`);
      assert.ok(t2 >= t1 * 0.3 && t2 > 150, `${kind} v${v}: lite ${t2} is still the outcrop`);
      // the main mass stays: the lite model spans most of the far model's height and width (a fish shoal is circling
      // groups, each in its own frame: no fixed outline to compare)
      if (kind === 'fish') { far += t1 * mix[kind] / 3; lite += t2 * mix[kind] / 3; continue; }
      const b1 = box(m1), b2 = box(m2), s1 = b1.getSize(new THREE.Vector3()), s2 = b2.getSize(new THREE.Vector3());
      assert.ok(s2.y >= s1.y * 0.8 && Math.max(s2.x, s2.z) >= Math.max(s1.x, s1.z) * 0.7, `${kind} v${v}: silhouette kept`);
      far += t1 * mix[kind] / 3; lite += t2 * mix[kind] / 3;
    }
  }
  assert.ok(lite < far * 0.62, `a city's nodes: lite ${Math.round(lite)} vs far ${Math.round(far)}`);
  assert.equal(nodeModel('bogus', 0, 2), null);
});

test("'low' draws every node with the lite model; the other tiers keep near and far by distance", () => {
  const world = generateWorld(11);
  world.nodes = ['stone', 'ore', 'marble', 'crystal', 'berries', 'fish', 'spring'].map((kind, i) => ({ id: i + 1, kind, x: i * 30 - 90, z: 0, r: 6, amount: 50 }));
  const mats = { get() { return new THREE.MeshStandardMaterial(); } };
  const run = (q, camY) => {
    const engine = { quality: { name: q }, env: { night: 0, time: 0 }, camera: { position: new THREE.Vector3(0, camY, 60) } };
    const nodes = createNodes({ state: { world, time: { t: 0 } } }, engine, new THREE.Group(), mats);
    nodes.update(0.016, 0);
    const s = nodes.stats(); nodes.dispose();
    return s.byLod;
  };
  assert.deepEqual(run('low', 80), [0, 0, 7], 'low: lite everywhere, even close');
  assert.deepEqual(run('low', 2000), [0, 0, 7]);
  assert.deepEqual(run('medium', 2000), [0, 7, 0], 'medium, far away: the far model');
  assert.deepEqual(run('high', 40), [7, 0, 0], 'high, close: the detailed model');
});
