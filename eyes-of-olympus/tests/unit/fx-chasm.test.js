// The pit of Tartarus glows from inside the hole: the sim heaves a torn lip up round a shallow pit (crest near 0.58 r,
// sim/divine/hazards/earth.js), so the decal and the falling lip debris stay inside that crest; a decal reaching past
// it painted the outer fall of the lip orange and the pit read as a glowing mound from a low camera.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chasm, CHASM_DECAL_R, CHASM_LIP_R } from '../../src/render/fx/hazards_water.js';

function stubF() {
  const placed = [], emits = [];
  const decal = { place(x, z, r, lift) { placed.push({ x, z, r, lift }); }, color() {}, params() {}, alpha() {} };
  const F = {
    time: 1, rdt: 1 / 30,
    decals: { acquire: () => decal, release() {} },
    ps: { emit(cell, x, y, z) { emits.push({ cell, x, y, z }); }, burst() {}, throttle: () => 1 },
    lights: { add() {} },
    take: () => 12, lod: () => 1, far: () => 1, sy: () => 10, lift: () => 0.3, shake() {}, dustBurst() {},
  };
  return { F, placed, emits };
}

test('the pit decal sits inside the lip crest, with the lip debris and the deep glow inside it too', () => {
  assert.ok(CHASM_DECAL_R >= 0.5 && CHASM_DECAL_R <= 0.65, 'about 0.6 r');
  assert.ok(CHASM_LIP_R <= CHASM_DECAL_R);
  const { F, placed, emits } = stubF();
  const h = { x: 100, z: -50, r: 130, data: { open: 1 } };
  const s = chasm.create(F, h);
  chasm.update(F, h, s, 1, 0.5);
  assert.equal(placed.length, 1);
  assert.ok(Math.abs(placed[0].r - 130 * CHASM_DECAL_R) < 1e-9, `decal radius ${placed[0].r}`);
  assert.ok(placed[0].r < 130 * 0.66, 'never out over the outer fall of the lip (crest ≈ 0.58 r … 0.6 r)');
  assert.ok(emits.length > 0, 'the open pit breathes smoke and cinders');
  for (const e of emits) assert.ok(Math.hypot(e.x - h.x, e.z - h.z) <= 130 * CHASM_DECAL_R + 1e-6, 'every particle starts inside the pit');
});

test('a closed pit hides its decal and emits nothing', () => {
  const { F, placed, emits } = stubF();
  const h = { x: 0, z: 0, r: 80, data: { open: 0 } };
  const s = chasm.create(F, h);
  let a = -1; s.pit.alpha = (v) => { a = v; };
  chasm.update(F, h, s, 1, 0.5);
  assert.equal(placed.length, 1);
  assert.equal(a, 0);
  assert.equal(emits.length, 0);
});
