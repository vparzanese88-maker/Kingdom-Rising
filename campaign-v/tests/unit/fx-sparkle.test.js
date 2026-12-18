// Decorative sparkle (level-up and age-up glints, welling motes) thins out and softens close to the camera: it is
// sized for the god's seat, and a street-level camera inside the shower saw a pepper of bright flecks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sparkleKeep, SPARKLE_NEAR_KEEP } from '../../src/render/fx/common.js';

test('sparkle is kept whole from the god\'s seat and thinned to a few soft motes in the street', () => {
  for (const d of [140, 300, 900, 5000]) assert.equal(sparkleKeep(d), 1, `${d} m: untouched`);
  for (const d of [0, 10, 45]) assert.equal(sparkleKeep(d), SPARKLE_NEAR_KEEP, `${d} m: few`);
  assert.ok(SPARKLE_NEAR_KEEP > 0 && SPARKLE_NEAR_KEEP <= 0.25, 'a few remain: the moment is still marked');
  let prev = 0;
  for (let d = 0; d <= 200; d += 5) { const k = sparkleKeep(d); assert.ok(k >= prev - 1e-12 && k >= 0 && k <= 1, `monotonic at ${d}`); prev = k; }
  assert.ok(sparkleKeep(90) > 0.4 && sparkleKeep(90) < 0.8);
});
