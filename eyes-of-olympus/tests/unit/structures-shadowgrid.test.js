// Block hulls for the far shadow cascades (structures/shadowgrid.js): a model's casting geometry rebuilt as a few
// stacked blocks on a coarse grid. Its outline and heights must follow the model's, its faces must face outwards (the
// shadow pass draws back faces), and it must be much lighter than the model. (No WebGL needed.)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { blockHull } from '../../src/render/structures/shadowgrid.js';

function merged(...geos) {
  const arrs = geos.map((g) => (g.index ? g.toNonIndexed() : g).attributes.position.array);
  const out = new Float32Array(arrs.reduce((n, a) => n + a.length, 0));
  let o = 0; for (const a of arrs) { out.set(a, o); o += a.length; }
  return out;
}
function boxAt(w, h, d, x, z, segs = 1) { const g = new THREE.BoxGeometry(w, h, d, segs, segs, segs); g.translate(x, h / 2, z); return g; }

/** Does a vertical ray at (x, z) hit the hull, and where is its highest hit? */
function topAt(pos, x, z) {
  let top = -Infinity;
  for (let i = 0; i < pos.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = pos.slice(i, i + 9);
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(det) < 1e-9) continue;
    const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, l3 = 1 - l1 - l2;
    if (l1 < 0 || l2 < 0 || l3 < 0) continue;
    top = Math.max(top, l1 * ay + l2 * by + l3 * cy);
  }
  return top;
}

test('a house with a tower: outline, heights, outward faces, few triangles', () => {
  // a 12 × 8 hall 4 high, a 3 × 3 tower 11 high in one corner, finely tessellated (many triangles), and a flat plaza
  const pos = merged(boxAt(12, 4, 8, 0, 0, 6), boxAt(3, 11, 3, 4, 2, 6), boxAt(20, 0.1, 16, 0, 0));
  const { geo, cell } = blockHull(pos);
  assert.ok(geo, 'a hull');
  assert.ok(cell >= 1 && cell <= 4);
  const hp = geo.attributes.position.array;
  assert.ok(hp.length / 9 < pos.length / 9 / 4, `much lighter (${hp.length / 9} vs ${pos.length / 9} triangles)`);
  // heights: the tower, the hall, nothing over the plaza beyond the hall
  assert.ok(Math.abs(topAt(hp, 4, 2) - 11) <= 0.5, 'tower top');
  assert.ok(Math.abs(topAt(hp, -4, -2) - 4) <= 0.5, 'hall roof');
  assert.equal(topAt(hp, -9, -7), -Infinity, 'the plaza is too low to cast');
  // within a cell of the model's footprint (the plaza aside)
  const bb = geo.boundingBox;
  assert.ok(bb.min.x >= -6 - cell && bb.max.x <= 6 + cell && bb.min.z >= -4 - cell && bb.max.z <= 4 + cell);
  assert.ok(bb.min.y < 0, 'walls reach under the ground');
  // every face points away from the hull's interior: compare its normal with the direction from the hull's centre
  // column to the face, horizontally for walls, upwards for tops
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  let bad = 0;
  for (let i = 0; i < hp.length; i += 9) {
    a.fromArray(hp, i); b.fromArray(hp, i + 3); c.fromArray(hp, i + 6);
    n.subVectors(b, a).cross(c.clone().sub(a)).normalize();
    if (Math.abs(n.y) > 0.9) { if (n.y < 0) bad++; continue; }
    // walls: a probe a little outside the face must be lower than the face's top (outside the hull)
    const m = a.clone().add(b).add(c).multiplyScalar(1 / 3);
    const out = topAt(hp, m.x + n.x * 0.05, m.z + n.z * 0.05), inn = topAt(hp, m.x - n.x * 0.05, m.z - n.z * 0.05);
    if (!(inn > out)) bad++;
  }
  assert.equal(bad, 0, 'every face faces outwards');
});

test('nothing to cast: flat or empty geometry', () => {
  assert.equal(blockHull(new Float32Array(0)).geo, null);
  assert.equal(blockHull(merged(boxAt(10, 0.2, 10, 0, 0))).geo, null);
});
