// People, fauna and animal forms: the CPU-side maths (matrices, IK, gaits, pose solvers, procedural builders).
// How they look is verified with screenshots; here we pin the invariants the renderer relies on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mNew, mRoot, mT, mRX, mRY, mWrite, ik2, angDiff, hash01 } from '../../src/render/beings/mx.js';
import { P, ANIM, WORK, HOLD, gait, targetPose } from '../../src/render/beings/peoplePose.js';
import { QP, QANIM, QACT, quadPose, quadStride } from '../../src/render/beings/quadPose.js';
import { buildQuad, QB } from '../../src/render/beings/quadBuild.js';
import { QUAD_SPECS, formColours } from '../../src/render/beings/quadSpecs.js';
import { Geo } from '../../src/render/beings/geo.js';
import { FAUNA } from '../../src/sim/data/creatures.js';
import { FORMS } from '../../src/sim/data/forms.js';

const finite = (arr) => Array.from(arr).every(Number.isFinite);

test('affine matrices compose like three.js (translate, then rotate, written column-major)', () => {
  const m = mNew();
  mRoot(m, 10, 2, -4, Math.PI / 2, 2);        // heading +90°: model +Z looks along world +X
  mT(m, 0, 0, 1);
  const out = new Float32Array(16);
  mWrite(m, out, 0);
  assert.ok(Math.abs(out[12] - 12) < 1e-6 && Math.abs(out[13] - 2) < 1e-6 && Math.abs(out[14] + 4) < 1e-6, 'one model metre forward = two world metres east');
  assert.equal(out[15], 1);
  mRX(m, 0.3); mRY(m, -0.2);
  mWrite(m, out, 0);
  assert.ok(finite(out));
});

test('two-bone IK reaches its target with either bend direction', () => {
  const out = [0, 0];
  for (const bend of [1, -1]) for (const [ty, tz] of [[-0.8, 0.1], [-0.5, -0.3], [-0.9, 0], [-0.3, 0.5]]) {
    ik2(out, ty, tz, 0.5, 0.45, bend);
    const a1 = out[0], a2 = out[0] - bend * out[1];
    const y = -0.5 * Math.cos(a1) - 0.45 * Math.cos(a2), z = 0.5 * Math.sin(a1) + 0.45 * Math.sin(a2);
    assert.ok(Math.hypot(y - ty, z - tz) < 1e-3, `bend ${bend} target ${ty},${tz} got ${y.toFixed(3)},${z.toFixed(3)}`);
  }
  ik2(out, -5, 0, 0.5, 0.45, 1);              // out of reach: clamps, never NaN
  assert.ok(finite(out));
});

test('angles and hashes stay in range', () => {
  assert.ok(Math.abs(angDiff(0.1, 6.2) - (6.2 - 0.1 - 2 * Math.PI)) < 1e-9);
  assert.ok(Math.abs(angDiff(3, -3)) < Math.PI);
  for (let i = 0; i < 200; i++) { const h = hash01(i * 7919); assert.ok(h >= 0 && h < 1); }
});

test('human gait: longer strides and shorter ground contact with speed; every animation gives a finite pose', () => {
  const a = gait(1.2, [0, 0, 0]).slice(), b = gait(5, [0, 0, 0]).slice();
  assert.ok(b[1] > a[1] && b[0] < a[0] && a[2] === 0 && b[2] > 0.9);
  const T = new Float32Array(P.N);
  for (const anim of Object.values(ANIM)) for (const work of Object.values(WORK)) for (const hold of Object.values(HOLD)) {
    for (const t of [0, 0.37, 1.9]) {
      targetPose(T, { anim, t, phase: (t * 0.7) % 1, v: anim === ANIM.run ? 4.5 : 1.3, r0: 0.3, r1: 0.8, work, hold, armed: work % 2 === 0, shield: hold === 0, staff: work === 3, old: 0.5, sick: 0.3 });
      assert.ok(finite(T), `anim ${anim} work ${work} hold ${hold}`);
      assert.ok(Math.abs(T[P.LKN]) < 3.2 && Math.abs(T[P.RKN]) < 3.2 && Math.abs(T[P.LEL]) < 3.2 && Math.abs(T[P.REL]) < 3.2, 'joints stay inside a turn');
    }
  }
});

test('every fauna quadruped and every quadruped form has a spec and builds at each level of detail', () => {
  const quads = FAUNA.map((f) => f.id).filter((id) => id !== 'gull');
  for (const id of quads) assert.ok(QUAD_SPECS[id], 'spec for ' + id);
  for (const f of FORMS.filter((x) => x.rig === 'quadruped')) {
    assert.ok(QUAD_SPECS[f.id], 'spec for form ' + f.id);
    assert.ok(formColours(f.id, f.color, f.accent), 'colours for form ' + f.id);
  }
  for (const id of ['deer', 'lion']) {
    for (const detail of [0, 1]) {
      const q = buildQuad(id, { H: 1.1, detail });
      assert.equal(q.bones.length, QB.N);
      for (const name of ['body', 'neck', 'head', 'tail', 'f1', 'f2', 'f3', 'h1', 'h2', 'h3']) assert.ok(q.parts[name].attributes.position.count > 0, id + ' part ' + name);
      assert.ok(q.whole.attributes.position.count > q.parts.body.attributes.position.count);
    }
  }
  const hero = buildQuad('stag', { H: 1.5, detail: 2, skinned: true, colours: formColours('stag', '#8a6a45', '#e9e0cc'), antlers: true });
  const sw = hero.fur.attributes.skinWeight, si = hero.fur.attributes.skinIndex, pos = hero.fur.attributes.position;
  assert.ok(finite(pos.array));
  for (let i = 0; i < sw.count; i++) { assert.ok(Math.abs(sw.getX(i) + sw.getY(i) - 1) < 1e-4); assert.ok(si.getX(i) < QB.N && si.getY(i) < QB.N); }
  let minY = Infinity; for (let i = 0; i < pos.count; i++) minY = Math.min(minY, pos.getY(i));
  assert.ok(minY > -0.02 && minY < 0.05, 'feet stand on y = 0, got ' + minY);
  assert.ok(hero.rest.headTop > 1.5, 'antlers rise above the withers');
});

test('quadruped poses: finite for every animation and act; stride grows with speed; standing feet reach the ground', () => {
  const q = buildQuad('horse', { H: 1.6, detail: 0 }), R = q.rest, Q = new Float32Array(QP.N);
  assert.ok(quadStride(3) > quadStride(1) && quadStride(1) > 0);
  for (const anim of Object.values(QANIM)) for (const actKind of Object.values(QACT)) for (const phase of [0, 0.25, 0.6]) {
    quadPose(Q, R, { anim, phase, t: phase * 3 + 0.2, v: anim === QANIM.run ? 9 : 1.6, r0: 0.2, r1: 0.7, act: phase, actKind, turn: 0.2 });
    assert.ok(finite(Q), `anim ${anim} act ${actKind}`);
  }
  quadPose(Q, R, { anim: QANIM.idle, phase: 0, t: 0, v: 0, r0: 0, r1: 0, act: 0, actKind: 0, turn: 0 });
  // forward kinematics of the front-left leg from the solved absolute angles (measured from straight down, forward +)
  const J = R.FJ, len = R.fLen;
  let y = J[0][0] + Q[QP.Y], z = 0;
  for (let i = 0; i < 3; i++) { const a = Q[QP.LEG + i]; y -= len[i] * Math.cos(a); z += len[i] * Math.sin(a); }
  assert.ok(Math.abs(y) < 0.06 * R.H, 'front foot on the ground, y = ' + y.toFixed(3));
});

test('the fur lies evenly over a quadruped\'s rump: no texture gathered to a point or dragged into stripes', () => {
  // the stretch of the surface → texture map on the backward-facing faces of the torso (u counts the half girth, so it
  // is put back into metres); the old sleeve mapping collapsed there to a line (stretch in the hundreds of thousands)
  const H = 1.6;
  for (const type of ['bull', 'stag', 'horse', 'lion', 'wolf', 'boar', 'deer']) {
    const g = buildQuad(type, { H, detail: 2, skinned: true }).fur;
    g.computeVertexNormals();
    const Pn = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv, SI = g.attributes.skinIndex, I = g.index.array;
    const back = (k) => { const a = SI.getX(k), b = SI.getY(k); return (a === QB.hips || a === QB.spine) && (b === QB.hips || b === QB.spine) && N.getZ(k) < -0.85; };
    const r = [];
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      if (!back(a) || !back(b) || !back(c)) continue;
      const ex0 = Pn.getX(b) - Pn.getX(a), ex1 = Pn.getY(b) - Pn.getY(a), ey0 = Pn.getX(c) - Pn.getX(a), ey1 = Pn.getY(c) - Pn.getY(a);
      const det = ex0 * ey1 - ex1 * ey0;
      if (Math.abs(det) < 1e-9) continue;
      const du0 = (UV.getX(b) - UV.getX(a)) * H * 0.9, du1 = (UV.getX(c) - UV.getX(a)) * H * 0.9, dv0 = (UV.getY(b) - UV.getY(a)) * H, dv1 = (UV.getY(c) - UV.getY(a)) * H;
      const i00 = ey1 / det, i01 = -ey0 / det, i10 = -ex1 / det, i11 = ex0 / det;
      const j00 = du0 * i00 + du1 * i10, j01 = du0 * i01 + du1 * i11, j10 = dv0 * i00 + dv1 * i10, j11 = dv0 * i01 + dv1 * i11;
      const s1 = j00 * j00 + j01 * j01 + j10 * j10 + j11 * j11, dj = j00 * j11 - j01 * j10, rr = Math.sqrt(Math.max(0, s1 * s1 / 4 - dj * dj));
      r.push(Math.sqrt(s1 / 2 + rr) / Math.max(1e-6, Math.sqrt(Math.max(0, s1 / 2 - rr))));
    }
    r.sort((x, y) => x - y);
    assert.ok(r.length > 10, `${type}: rump faces found`);
    assert.ok(r[r.length >> 1] < 6, `${type}: median stretch ${r[r.length >> 1]}`);
    assert.ok(r.filter((x) => x > 50).length < r.length * 0.5, `${type}: most of the rump is mapped without collapse`);
  }
});

test('Geo builds indexed, coloured, optionally skinned geometry', () => {
  const g = new Geo(true);
  g.loft([[0, 0, 0, 0.1, 0.1, 0.1], [0, 1, 0, 0.1, 0.1, 0.1]], { seg: 6, capS: true, capE: true, weights: (t, w) => { w[0] = 0; w[1] = 1; w[2] = t; } });
  g.blade([0, 0, 0], [0, 0, -1], [-1, 0, 0], 0.5, () => 0.05, { n: 3 });
  const geo = g.build();
  assert.ok(geo.index.count % 3 === 0 && geo.attributes.color.count === geo.attributes.position.count && geo.attributes.skinWeight.count === geo.attributes.position.count);
  assert.ok(finite(geo.attributes.normal.array));
});
