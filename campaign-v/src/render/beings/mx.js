// Allocation-free affine matrix maths for the instanced rigs.
// A matrix is a Float64Array(12): three basis columns then the translation
//   [Xx,Xy,Xz,  Yx,Yy,Yz,  Zx,Zy,Zz,  Tx,Ty,Tz]
// All operations POST-multiply in place (m = m · op), i.e. they act in the matrix's own local frame, exactly like
// nesting three.js objects: mT(m,…) moves along m's axes, mRX(m,a) turns about m's local X.
// Rotation conventions match THREE.Matrix4.makeRotationX/Y/Z (right-handed, radians).

export function mNew() { const m = new Float64Array(12); m[0] = 1; m[4] = 1; m[8] = 1; return m; }

export function mCopy(d, s) {
  d[0] = s[0]; d[1] = s[1]; d[2] = s[2]; d[3] = s[3]; d[4] = s[4]; d[5] = s[5];
  d[6] = s[6]; d[7] = s[7]; d[8] = s[8]; d[9] = s[9]; d[10] = s[10]; d[11] = s[11];
  return d;
}

/** m = Translate(x,y,z) · RotY(heading) · UniformScale(s) */
export function mRoot(m, x, y, z, heading, s) {
  const c = Math.cos(heading) * s, n = Math.sin(heading) * s;
  m[0] = c; m[1] = 0; m[2] = -n;
  m[3] = 0; m[4] = s; m[5] = 0;
  m[6] = n; m[7] = 0; m[8] = c;
  m[9] = x; m[10] = y; m[11] = z;
  return m;
}

export function mT(m, x, y, z) {
  m[9] += m[0] * x + m[3] * y + m[6] * z;
  m[10] += m[1] * x + m[4] * y + m[7] * z;
  m[11] += m[2] * x + m[5] * y + m[8] * z;
  return m;
}

export function mRX(m, a) {
  if (a === 0) return m;
  const c = Math.cos(a), s = Math.sin(a);
  const y0 = m[3], y1 = m[4], y2 = m[5], z0 = m[6], z1 = m[7], z2 = m[8];
  m[3] = y0 * c + z0 * s; m[4] = y1 * c + z1 * s; m[5] = y2 * c + z2 * s;
  m[6] = z0 * c - y0 * s; m[7] = z1 * c - y1 * s; m[8] = z2 * c - y2 * s;
  return m;
}

export function mRY(m, a) {
  if (a === 0) return m;
  const c = Math.cos(a), s = Math.sin(a);
  const x0 = m[0], x1 = m[1], x2 = m[2], z0 = m[6], z1 = m[7], z2 = m[8];
  m[0] = x0 * c - z0 * s; m[1] = x1 * c - z1 * s; m[2] = x2 * c - z2 * s;
  m[6] = x0 * s + z0 * c; m[7] = x1 * s + z1 * c; m[8] = x2 * s + z2 * c;
  return m;
}

export function mRZ(m, a) {
  if (a === 0) return m;
  const c = Math.cos(a), s = Math.sin(a);
  const x0 = m[0], x1 = m[1], x2 = m[2], y0 = m[3], y1 = m[4], y2 = m[5];
  m[0] = x0 * c + y0 * s; m[1] = x1 * c + y1 * s; m[2] = x2 * c + y2 * s;
  m[3] = y0 * c - x0 * s; m[4] = y1 * c - x1 * s; m[5] = y2 * c - x2 * s;
  return m;
}

export function mS(m, sx, sy, sz) {
  m[0] *= sx; m[1] *= sx; m[2] *= sx;
  m[3] *= sy; m[4] *= sy; m[5] *= sy;
  m[6] *= sz; m[7] *= sz; m[8] *= sz;
  return m;
}

/** Write as a column-major 4×4 into a Float32Array at offset o (the layout of InstancedMesh.instanceMatrix). */
export function mWrite(m, a, o) {
  a[o] = m[0]; a[o + 1] = m[1]; a[o + 2] = m[2]; a[o + 3] = 0;
  a[o + 4] = m[3]; a[o + 5] = m[4]; a[o + 6] = m[5]; a[o + 7] = 0;
  a[o + 8] = m[6]; a[o + 9] = m[7]; a[o + 10] = m[8]; a[o + 11] = 0;
  a[o + 12] = m[9]; a[o + 13] = m[10]; a[o + 14] = m[11]; a[o + 15] = 1;
}

/** Shortest signed angular difference b − a, in (−π, π]. */
export function angDiff(a, b) {
  let d = (b - a) % 6.283185307179586;
  if (d > Math.PI) d -= 6.283185307179586; else if (d < -Math.PI) d += 6.283185307179586;
  return d;
}

/** Cheap deterministic hash of an integer → [0,1). */
export function hash01(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth01 = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };

/**
 * Planar two-bone IK in the sagittal (Y up, Z forward) plane. The chain hangs from the origin; (ty,tz) is the target
 * of its end. Returns through `out`: out[0] = angle of the first bone from straight-down (positive = forward),
 * out[1] = flexion at the middle joint (0 = straight). bend = +1 puts the middle joint in FRONT of the hip→target line
 * (a human knee), −1 behind it (an elbow, a horse's "knee"/hock side).
 */
export function ik2(out, ty, tz, a, b, bend) {
  let d = Math.sqrt(ty * ty + tz * tz);
  const max = (a + b) * 0.9995, min = Math.abs(a - b) + 1e-4;
  if (d > max) d = max; else if (d < min) d = min;
  const phi = Math.atan2(tz, -ty);
  let ca = (a * a + d * d - b * b) / (2 * a * d); ca = ca < -1 ? -1 : ca > 1 ? 1 : ca;
  let ck = (a * a + b * b - d * d) / (2 * a * b); ck = ck < -1 ? -1 : ck > 1 ? 1 : ck;
  out[0] = phi + bend * Math.acos(ca);
  out[1] = Math.PI - Math.acos(ck);
  return out;
}
