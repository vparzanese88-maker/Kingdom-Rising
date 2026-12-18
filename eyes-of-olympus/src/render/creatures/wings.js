// Feathered wings (pegasus, gryphon, harpy, phoenix): three-bone arm with layered flight feathers and coverts,
// modelled SPREAD along +X with the feathers trailing toward −Z; poseWings() flaps, glides and folds them.
import * as THREE from 'three';
import { R, lerp } from './builder.js';

/**
 * Build the LEFT wing — call inside rb.sym(() => featherWing(rb, …)).
 * o: {prefix ('w'), parent, root:[x,y,z], span, chord, slot, nSec, nPri, cols:{base, mid, tip, covert, covertTip}, armR, alpha, aTip, bar}
 * Declares bones `${prefix}0L/1L/2L` (shoulder, elbow, wrist).
 */
export function featherWing(rb, o) {
  const px = o.prefix || 'w', [rx, ry, rz] = o.root, span = o.span, chord = o.chord, slot = o.slot;
  const b0 = px + '0L', b1 = px + '1L', b2 = px + '2L';
  const eX = rx + span * 0.3, wX = rx + span * 0.6;
  rb.boneAt(b0, o.parent, rx, ry, rz);
  rb.boneAt(b1, b0, eX, ry, rz - span * 0.01);
  rb.boneAt(b2, b1, wX, ry, rz + span * 0.01);
  const C = o.cols, nS = o.nSec || 11, nP = o.nPri || 9;
  const base = new THREE.Color(C.base), mid = new THREE.Color(C.mid !== undefined ? C.mid : C.base), tip = new THREE.Color(C.tip !== undefined ? C.tip : C.base);
  const a0 = o.alpha === undefined ? 1 : o.alpha, a1 = o.aTip === undefined ? a0 : o.aTip;
  // wing arm (hidden under the coverts, gives the leading edge its thickness)
  const ar = o.armR || chord * 0.07;
  rb.tube(o.armSlot || slot, [R(rx - span * 0.02, ry, rz, ar * 1.5, ar * 1.2, o.parent), R(rx + span * 0.1, ry, rz + chord * 0.02, ar * 1.25, ar, b0), R(eX, ry, rz - span * 0.01, ar, ar * 0.85, [b0, b1, 0.5]), R(wX, ry, rz + span * 0.01, ar * 0.75, ar * 0.65, [b1, b2, 0.5]), R(rx + span * 0.74, ry, rz - span * 0.02, ar * 0.3, null, b2)],
    { col: C.covert !== undefined ? C.covert : C.base, seg: 6, sub: 2, up: [0, 1, 0], alpha: a0 });
  const skinAt = (x) => { // x in span fractions along the arm
    if (x < 0.24) return b0; if (x < 0.36) return [b0, b1, (x - 0.24) / 0.12]; if (x < 0.54) return b1; if (x < 0.64) return [b1, b2, (x - 0.54) / 0.1]; return b2;
  };
  // secondaries: trailing edge of the arm
  for (let i = 0; i < nS; i++) {
    const t = i / (nS - 1), xf = lerp(0.03, 0.58, t), len = chord * lerp(0.82, 1.04, Math.sin(t * Math.PI * 0.6));
    rb.vane(slot, [rx + span * xf, ry - chord * 0.012 - i * chord * 0.0015, rz - chord * 0.04], norm(0.1 * t - 0.06, -0.05, -1), len, span * 0.6 / nS * 2.0, [1, 0.14, 0], skinAt(xf),
      { col: new THREE.Color().copy(base).lerp(mid, 0.3 + 0.2 * Math.sin(i * 2.1)), tip: o.bar && i % 2 ? mid : tip, a: a0, aTip: a1, curl: -0.07 });
  }
  // primaries: fan from the wrist out to the wing tip
  for (let j = 0; j < nP; j++) {
    const u = j / (nP - 1), th = lerp(0.18, 1.32, Math.pow(u, 0.9)), len = lerp(chord * 1.06, span * 0.44, Math.pow(u, 0.75)) * (1 - 0.18 * Math.pow(u, 6));
    rb.vane(slot, [rx + span * lerp(0.6, 0.72, u), ry - chord * 0.03 - j * chord * 0.002, rz - chord * 0.03 + span * 0.01], norm(Math.sin(th), -0.05, -Math.cos(th)), len, span * 0.075 * (1.1 - 0.35 * u), norm(Math.cos(th), 0.16, Math.sin(th)), j === 0 ? [b1, b2, 0.6] : b2,
      { col: mid, tip, a: a0, aTip: a1, curl: -0.05, pointed: u > 0.5 ? 1 : 0 });
  }
  // greater and lesser coverts shingled over the feather bases
  const cv = new THREE.Color(C.covert !== undefined ? C.covert : C.base), cvt = new THREE.Color(C.covertTip !== undefined ? C.covertTip : (C.covert !== undefined ? C.covert : C.base));
  for (let row = 0; row < 2; row++) {
    const n = row === 0 ? Math.round(nS * 1.3) : nS, len = chord * (row === 0 ? 0.52 : 0.3), yy = ry + chord * (0.012 + row * 0.014);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), xf = lerp(0.02, row === 0 ? 0.72 : 0.66, t), out = xf > 0.6 ? (xf - 0.6) * 5 : 0;
      rb.vane(slot, [rx + span * xf, yy - t * chord * 0.004, rz + chord * (0.02 - row * 0.015)], norm(0.12 * t + out, -0.03, -1), len * (1 - 0.25 * out), span * 0.72 / n * 2.1, [1, 0.1, 0], skinAt(xf),
        { col: cv, tip: new THREE.Color().copy(cvt).multiplyScalar(0.9 + 0.2 * Math.sin(i * 1.7 + row)), a: a0, aTip: a0, curl: -0.1 });
    }
  }
  return { b0, b1, b2 };
}
function norm(x, y, z) { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; }

const _m = new THREE.Matrix4(), _e = new THREE.Euler();

/** Cache the six wing bones on the rig. Wing bones take hand-written local matrices (rotation × shear), so auto-update is off. */
function wingBones(rig, prefix = 'w') {
  const key = '_wing_' + prefix;
  if (rig[key]) return rig[key];
  const W = { L: [rig.b[prefix + '0L'], rig.b[prefix + '1L'], rig.b[prefix + '2L']], R: [rig.b[prefix + '0R'], rig.b[prefix + '1R'], rig.b[prefix + '2R']] };
  for (const side of [W.L, W.R]) for (const b of side) if (b) b.matrixAutoUpdate = false;
  return (rig[key] = W);
}

// local matrix = T(rest) · R(euler) · Shear, where the shear maps the bone's +X (arm) axis to (c, 0, −s) and leaves Y and Z alone:
// the arm sweeps back while every feather keeps pointing rearward — a wing closing like a fan, which no rigid rotation can do.
function setWingMatrix(bone, rx, ry, rz, c, s) {
  const e = _m.makeRotationFromEuler(_e.set(rx, ry, rz)).elements, u = bone.userData;
  e[0] = c * e[0] - s * e[8]; e[1] = c * e[1] - s * e[9]; e[2] = c * e[2] - s * e[10];
  e[12] = u.rx; e[13] = u.ry; e[14] = u.rz;
  bone.matrix.copy(_m); bone.matrixWorldNeedsUpdate = true;
}

/**
 * Pose both wings. fold: 0 spread … 1 folded along the flank. phase: flap phase (radians). amp: flap amplitude (radians).
 * o: {dihedral, twist, lag, droop (how far a folded wing hangs down the flank, radians), pitch (extra wing pitch)}
 * Bone rotations (rotation.x/y/z) set on the wing bones BEFORE this call are added in (creature-specific gestures).
 */
export function poseWings(rig, prefix, fold, phase, amp, o) {
  const W = wingBones(rig, prefix);
  const dih = o && o.dihedral !== undefined ? o.dihedral : 0.12, tw = o && o.twist !== undefined ? o.twist : 0.22;
  const lag = o && o.lag !== undefined ? o.lag : 0.9, droop = o && o.droop !== undefined ? o.droop : 1.0, pitch = o && o.pitch ? o.pitch : 0;
  const sn = Math.sin(phase), up = Math.max(0, -Math.cos(phase)); // up > 0 during the upstroke
  const f = Math.min(1, Math.max(0, fold)), spread = 1 - f;
  // the upstroke half-closes the wing; folding closes it fully
  const fa = Math.min(1, f + 0.28 * up * amp * spread);
  // absolute shear targets per segment: humerus sweeps back, forearm returns forward, hand lies back
  const c0 = 1 + (0.3 - 1) * fa, s0 = 0.82 * fa, c1 = 1 + (0.32 - 1) * fa, s1 = -0.78 * fa, c2 = 1 + (0.14 - 1) * fa, s2 = 0.96 * fa;
  const rc1 = c1 / c0, rs1 = s1 - c1 * s0 / c0, rc2 = c2 / c1, rs2 = s2 - c2 * s1 / c1;
  for (let i = 0; i < 2; i++) {
    const s = i === 0 ? 1 : -1, w = i === 0 ? W.L : W.R;
    if (!w[0]) continue;
    setWingMatrix(w[0], w[0].rotation.x - tw * Math.cos(phase) * amp * spread + pitch, w[0].rotation.y, w[0].rotation.z + s * ((amp * sn + dih) * spread - droop * f), c0, s * s0);
    setWingMatrix(w[1], w[1].rotation.x, w[1].rotation.y, w[1].rotation.z + s * amp * 0.5 * Math.sin(phase - lag) * spread, rc1, s * rs1);
    setWingMatrix(w[2], w[2].rotation.x, w[2].rotation.y, w[2].rotation.z + s * amp * 0.6 * Math.sin(phase - lag * 1.8) * spread, rc2, s * rs2);
  }
}

/**
 * Shingled body plumage along a path of elliptical stations (feathers point from the first station toward the last).
 * o: {path: [[x,y,z,rx,ry,bone], …], up:[x,y,z], rows, per (feathers per row at the widest row), len, wid (fractions of local radius),
 *     col(t, a) → colour, tip(t, a) → colour, skip(t, a) → bool, a0, a1 (angular range; angle 0 = side, π/2 = up), lift, opts (vane options)}
 */
export function plumage(rb, slot, o) {
  const P = o.path, n = P.length, up = o.up || [0, 1, 0], rows = o.rows || 6, a0 = o.a0 === undefined ? 0 : o.a0, a1 = o.a1 === undefined ? Math.PI * 2 : o.a1;
  let rmax = 0;
  for (const p of P) rmax = Math.max(rmax, p[3]);
  for (let r = 0; r < rows; r++) {
    const t = rows === 1 ? 0.5 : r / (rows - 1), f = t * (n - 1), i0 = Math.min(n - 2, Math.floor(f)), u = f - i0, A = P[i0], B = P[i0 + 1];
    const cx = lerp(A[0], B[0], u), cy = lerp(A[1], B[1], u), cz = lerp(A[2], B[2], u), rx = lerp(A[3], B[3], u), ry = lerp(A[4], B[4], u);
    const tg = norm(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
    let sd = [up[1] * tg[2] - up[2] * tg[1], up[2] * tg[0] - up[0] * tg[2], up[0] * tg[1] - up[1] * tg[0]];
    sd = norm(sd[0], sd[1], sd[2]);
    const uu = [tg[1] * sd[2] - tg[2] * sd[1], tg[2] * sd[0] - tg[0] * sd[2], tg[0] * sd[1] - tg[1] * sd[0]];
    const cnt = Math.max(3, Math.round((o.per || 10) * (0.45 + 0.55 * rx / rmax) * (a1 - a0) / (Math.PI * 2)));
    const bone = u < 0.5 ? A[5] : B[5], rad = (rx + ry) * 0.5, lift = o.lift === undefined ? 0.28 : o.lift;
    for (let i = 0; i < cnt; i++) {
      const a = a0 + ((i + (r % 2) * 0.5) / cnt) * (a1 - a0);
      if (o.skip && o.skip(t, a)) continue;
      const ca = Math.cos(a), sa = Math.sin(a), nx = sd[0] * ca + uu[0] * sa, ny = sd[1] * ca + uu[1] * sa, nz = sd[2] * ca + uu[2] * sa;
      const px = cx + (sd[0] * ca * rx + uu[0] * sa * ry) * 0.96, py = cy + (sd[1] * ca * rx + uu[1] * sa * ry) * 0.96, pz = cz + (sd[2] * ca * rx + uu[2] * sa * ry) * 0.96;
      const d = norm(tg[0] + nx * lift, tg[1] + ny * lift, tg[2] + nz * lift);
      let sx = d[1] * nz - d[2] * ny, sy = d[2] * nx - d[0] * nz, sz = d[0] * ny - d[1] * nx;
      const sl = Math.hypot(sx, sy, sz) || 1;
      rb.vane(slot, [px, py, pz], d, rad * (o.len || 0.9), rad * (o.wid || 0.5), [sx / sl, sy / sl, sz / sl], bone, { col: o.col(t, a), tip: o.tip ? o.tip(t, a) : o.col(t, a), pointed: 1, ...(o.opts || {}) });
    }
  }
}

/**
 * A membranous (bat / dragon) LEFT wing on the same three bones and spread layout as featherWing, so poseWings() flaps and
 * folds it too — call inside rb.sym(). Arm, four long fingers fanned from the wrist, a thumb claw, scalloped membrane panels.
 * o: {prefix, parent, root:[x,y,z], span, chord, slot (bone/skin), memSlot (double-sided), col, memCol, memEdge, clawSlot, clawCol, armR}
 */
export function membraneWing(rb, o) {
  const px = o.prefix || 'w', [rx, ry, rz] = o.root, span = o.span, chord = o.chord;
  const b0 = px + '0L', b1 = px + '1L', b2 = px + '2L', eX = rx + span * 0.3, wX = rx + span * 0.6, ar = o.armR || chord * 0.06;
  rb.boneAt(b0, o.parent, rx, ry, rz); rb.boneAt(b1, b0, eX, ry, rz - span * 0.01); rb.boneAt(b2, b1, wX, ry, rz + span * 0.01);
  rb.tube(o.slot, [R(rx - span * 0.03, ry, rz, ar * 2.2, ar * 1.8, o.parent), R(rx + span * 0.12, ry, rz, ar * 1.7, ar * 1.5, b0), R(eX, ry, rz - span * 0.01, ar * 1.1, null, [b0, b1, 0.5]), R(rx + span * 0.45, ry, rz, ar * 1.0, null, b1), R(wX, ry, rz + span * 0.01, ar * 0.9, null, [b1, b2, 0.5])],
    { col: o.col, colFn: o.colFn, seg: 7, sub: 2, up: [0, 1, 0], capB: 'round' });
  // thumb claw at the wrist
  rb.tube(o.clawSlot, [R(wX, ry, rz + span * 0.01, ar * 0.8, null, b2), R(wX + span * 0.03, ry + ar, rz + chord * 0.18, ar * 0.5, null, b2), R(wX + span * 0.02, ry - ar, rz + chord * 0.3, ar * 0.05, null, b2)], { col: o.clawCol, seg: 5, sub: 2, capB: 'point', fixed: true });
  // fingers: tips fan from the wing tip round to the trailing edge
  const tips = [[rx + span * 1.0, rz + chord * 0.1], [rx + span * 0.93, rz - chord * 0.62], [rx + span * 0.72, rz - chord * 1.02], [rx + span * 0.5, rz - chord * 1.0]];
  const pts = [];
  for (let f = 0; f < tips.length; f++) {
    const [tx, tz] = tips[f], mx = lerp(wX, tx, 0.5), mz = lerp(rz, tz, 0.5) + chord * 0.05;
    rb.tube(o.slot, [R(wX, ry, rz, ar * 0.7, null, b2), R(mx, ry + ar * 0.5, mz, ar * 0.5, null, b2), R(tx, ry, tz, ar * 0.12, null, b2)], { col: o.col, colFn: o.colFn, seg: 5, sub: 3, capA: 'none', capB: 'point' });
    pts.push([[wX, rz], [mx, mz], [tx, tz]]);
  }
  // membrane: panels between neighbouring fingers, then finger 4 → elbow → flank
  const M = rb.mesh(o.memSlot), c0 = o.memCol, c1 = o.memEdge, a = o.alpha === undefined ? 1 : o.alpha;
  const skinAt = (x) => { const xf = (x - rx) / span; return xf < 0.24 ? b0 : xf < 0.36 ? [b0, b1, (xf - 0.24) / 0.12] : xf < 0.54 ? b1 : xf < 0.62 ? [b1, b2, (xf - 0.54) / 0.08] : b2; };
  const panel = (A, B, n, sag) => { // A, B: polylines [x,z] of equal length n+1 from hub to rim
    const idx = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, row = [];
      for (let k = 0; k <= 4; k++) {
        const s = k / 4, x = lerp(A[i][0], B[i][0], s), z = lerp(A[i][1], B[i][1], s), pull = Math.sin(s * Math.PI) * sag * t * t;
        // scalloped rim: the free edge between two fingers is drawn in toward the hub
        const hx = A[0][0], hz = A[0][1], px2 = lerp(x, hx, pull), pz2 = lerp(z, hz, pull);
        row.push(M.v(px2, ry - Math.sin(s * Math.PI) * chord * 0.035 * t, pz2, s === 0 || s === 1 ? c1 : c0, a, skinAt(px2), px2 / chord, pz2 / chord));
      }
      idx.push(row);
    }
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { M.tri(idx[i][k], idx[i + 1][k], idx[i][k + 1]); M.tri(idx[i][k + 1], idx[i + 1][k], idx[i + 1][k + 1]); }
  };
  const poly = (P3) => { const out = []; for (let i = 0; i <= 6; i++) { const t = i / 6, u = t * 2; out.push(u <= 1 ? [lerp(P3[0][0], P3[1][0], u), lerp(P3[0][1], P3[1][1], u)] : [lerp(P3[1][0], P3[2][0], u - 1), lerp(P3[1][1], P3[2][1], u - 1)]); } return out; };
  for (let f = 0; f < tips.length - 1; f++) panel(poly(pts[f]), poly(pts[f + 1]), 6, 0.22);
  const flank = [[wX, rz], [lerp(wX, rx, 0.55), rz - chord * 0.45], [rx + span * 0.02, rz - chord * 0.8]];
  panel(poly(pts[tips.length - 1]), poly(flank), 6, 0.16);
  const arm = [[wX, rz], [eX, rz - span * 0.01], [rx, rz]];
  panel(poly(flank), poly(arm), 6, 0);
  M.done();
  return { b0, b1, b2 };
}
