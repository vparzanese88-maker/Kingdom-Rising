// The lightning channel generator: exact endpoints, bounded storage, no NaN, determinism.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBoltData, buildBolt, strand, BOLT_MAX_POINTS, BOLT_MAX_STRANDS } from '../../src/render/fx/boltpath.js';

/** small deterministic generator so failures reproduce */
function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
const point = (bolt, i) => [bolt.pts[i * 3], bolt.pts[i * 3 + 1], bolt.pts[i * 3 + 2]];

test('strand keeps both ends exactly and returns its length', () => {
  const pts = new Float32Array(17 * 3);
  const len = strand(pts, 0, 16, 1, 2, 3, 4, 6, 3, 0.1, lcg(1));
  assert.equal(len, 5);
  assert.deepEqual([pts[0], pts[1], pts[2]], [1, 2, 3]);
  assert.deepEqual([pts[48], pts[49], pts[50]], [4, 6, 3]);
  for (const v of pts) assert.ok(Number.isFinite(v));
});

test('strand stays within a sane envelope of the straight line', () => {
  const pts = new Float32Array(65 * 3);
  for (let seed = 1; seed < 30; seed++) {
    strand(pts, 0, 64, 0, 100, 0, 0, 0, 0, 0.1, lcg(seed));
    for (let i = 0; i <= 64; i++) assert.ok(Math.hypot(pts[i * 3], pts[i * 3 + 2]) < 45, `seed ${seed} point ${i} strays`);
  }
});

test('a bolt starts at the source, ends on the target and fills its tables consistently', () => {
  for (const big of [false, true]) {
    for (let seed = 1; seed <= 40; seed++) {
      const bolt = buildBolt(createBoltData(), 10, 900, -20, 55, 12, 31, { big }, lcg(seed));
      const nMain = big ? 128 : 64;
      assert.deepEqual(point(bolt, 0), [10, 900, -20]);
      assert.deepEqual(point(bolt, nMain), [55, 12, 31]);
      assert.ok(bolt.nPts <= BOLT_MAX_POINTS && bolt.nStrands <= BOLT_MAX_STRANDS && bolt.nStrands >= 1);
      assert.ok(Math.abs(bolt.length - Math.hypot(45, 888, 51)) < 1e-6);
      // strands tile the point table without gaps or overlap
      let next = 0;
      for (let s = 0; s < bolt.nStrands; s++) {
        assert.equal(bolt.strands[s * 2], next);
        assert.ok(bolt.strands[s * 2 + 1] >= 2);
        next += bolt.strands[s * 2 + 1];
      }
      assert.equal(next, bolt.nPts);
      for (let i = 0; i < bolt.nPts; i++) {
        assert.ok(Number.isFinite(bolt.pts[i * 3]) && Number.isFinite(bolt.pts[i * 3 + 1]) && Number.isFinite(bolt.pts[i * 3 + 2]), `seed ${seed} point ${i}`);
        assert.ok(bolt.t[i] >= 0 && bolt.t[i] <= 1);
        assert.ok(bolt.width[i] > 0 && bolt.width[i] <= 1);
        assert.equal(bolt.kind[i], i <= nMain ? 0 : 1);
      }
      // the main channel's t runs 0 → 1 so the leader can be revealed along it
      assert.equal(bolt.t[0], 0);
      assert.equal(bolt.t[nMain], 1);
      for (let i = 1; i <= nMain; i++) assert.ok(bolt.t[i] > bolt.t[i - 1]);
    }
  }
});

test('branches leave from the main channel and never start ahead of their root in time', () => {
  const bolt = buildBolt(createBoltData(), 0, 600, 0, 0, 0, 0, { branches: 8 }, lcg(7));
  assert.ok(bolt.nStrands >= 9);
  for (let s = 1; s < bolt.nStrands; s++) {
    const first = bolt.strands[s * 2], count = bolt.strands[s * 2 + 1];
    const [x, y, z] = point(bolt, first);
    let onParent = false;
    for (let i = 0; i < first && !onParent; i++) { const p = point(bolt, i); onParent = p[0] === x && p[1] === y && p[2] === z; }
    assert.ok(onParent, `strand ${s} is rooted on an earlier strand`);
    for (let i = 1; i < count; i++) assert.ok(bolt.t[first + i] >= bolt.t[first + i - 1]);
    assert.ok(bolt.width[first + count - 1] < bolt.width[first], 'a branch tapers');
  }
});

test('asking for far too many branches saturates the caps instead of overrunning', () => {
  const bolt = buildBolt(createBoltData(), 0, 1200, 0, 30, 0, 30, { big: true, branches: 500 }, lcg(3));
  assert.ok(bolt.nPts <= BOLT_MAX_POINTS);
  assert.ok(bolt.nStrands <= BOLT_MAX_STRANDS);
  assert.equal(buildBolt(createBoltData(), 0, 100, 0, 0, 0, 0, { branches: 0 }, lcg(3)).nStrands, 1);
});

test('degenerate strikes (zero length, reused storage) stay finite and the generator is deterministic', () => {
  const store = createBoltData();
  buildBolt(store, 5, 5, 5, 5, 5, 5, {}, lcg(11));
  for (let i = 0; i < store.nPts * 3; i++) assert.ok(Number.isFinite(store.pts[i]));
  const a = buildBolt(store, 0, 500, 0, 20, 0, 0, { big: true }, lcg(42));
  const copy = Float32Array.from(a.pts.subarray(0, a.nPts * 3));
  const b = buildBolt(createBoltData(), 0, 500, 0, 20, 0, 0, { big: true }, lcg(42));
  assert.equal(a.nPts, b.nPts);
  assert.deepEqual(Array.from(copy), Array.from(b.pts.subarray(0, b.nPts * 3)));
});
