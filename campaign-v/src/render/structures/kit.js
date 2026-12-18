// STRUCTURES · procedural geometry kit.
// A Kit accumulates triangle soup (position / normal / uv / vertex colour) into one buffer per material key and
// per "group" (group 0 is static; further groups are animated sub-assemblies such as floating rings). Models are
// authored in model space: metres, ground at y = 0, footprint centred on the origin, front door facing +Z.
//
// Conventions
//   · every primitive takes a material key (see mats.js) first and an options object last;
//   · o.c is a vertex tint: a hex number (sRGB) or a linear [r,g,b] multiplier; it multiplies the material albedo;
//   · UVs are world-scale: metres divided by the material's tile size, with a random offset per primitive;
//   · angles: a = 0 points to +Z and grows toward +X (same as headings); lathe profiles authored bottom→top face
//     outwards, authored top→bottom they face inwards (bowls, pits);
//   · k.hi is true for the detailed LOD; use it to skip small props, and k.seg(n) to thin out tessellation.
import * as THREE from 'three';
import { TILE, MEAN, FAR_ALIAS } from './mats.js';

const TAU = Math.PI * 2;
const O = Object.freeze({});
const WHITE = [1, 1, 1];
const _col = new THREE.Color();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _t = new THREE.Vector3();
const colCache = new Map();

/** hex (sRGB) → linear [r,g,b] (cached; do not mutate). */
export function rgb(hex) {
  let c = colCache.get(hex);
  if (!c) { _col.set(hex); c = [_col.r, _col.g, _col.b]; colCache.set(hex, c); }
  return c;
}
const toCol = (c) => (c === undefined ? WHITE : typeof c === 'number' ? rgb(c) : c);
/** Blend two tints (hex or [r,g,b]) → [r,g,b]. */
export function mix(a, b, t) { a = toCol(a); b = toCol(b); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
/** Scale a tint's brightness → [r,g,b]. */
export function shade(c, f) { c = toCol(c); return [c[0] * f, c[1] * f, c[2] * f]; }

// ── small deterministic noise used for rock displacement ────────────────────────────────────────
function h3(x, y, z, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 2147483647) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const fade = (t) => t * t * (3 - 2 * t);
export function noise3(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
  const a = h3(xi, yi, zi, s), b = h3(xi + 1, yi, zi, s), c = h3(xi, yi + 1, zi, s), d = h3(xi + 1, yi + 1, zi, s);
  const e = h3(xi, yi, zi + 1, s), f = h3(xi + 1, yi, zi + 1, s), g = h3(xi, yi + 1, zi + 1, s), h = h3(xi + 1, yi + 1, zi + 1, s);
  const ab = a + (b - a) * u, cd = c + (d - c) * u, ef = e + (f - e) * u, gh = g + (h - g) * u;
  const l0 = ab + (cd - ab) * v, l1 = ef + (gh - ef) * v;
  return l0 + (l1 - l0) * w;
}
export function noise2(x, z, s = 0) { return noise3(x, 0.37, z, s); }

export class Kit {
  /** @param {number} seed deterministic variation  @param {number} lod 0 = full detail, 1 = distant, 2 = farthest */
  constructor(seed = 1, lod = 0) {
    this.lod = lod; this.hi = lod === 0;
    this.s = (seed >>> 0) || 1;
    this.s2 = ((seed * 2654435761) >>> 0) || 7; // separate stream for texture offsets and tint jitter, so both LODs share dimensions
    this.groups = [{ anim: null, bufs: new Map() }];
    this.g = this.groups[0];
    this.M = new THREE.Matrix4();
    this.stack = [];
    this.aoOn = true;      // darken vertices near the ground (static group only)
    this.jit = 0.07;       // per-primitive brightness jitter
    this.tint = null;      // optional [r,g,b] multiplied into everything emitted (soot on burning walls)
    this.tris = 0;
    this.fires = null;     // live flames (flame()), model space: x, y, z, size, kind per flame
  }

  // ── random ──────────────────────────────────────────────────────────────────────────────────
  r() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  _r() { let t = (this.s2 = (this.s2 + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  rr(a, b) { return a + (b - a) * this.r(); }
  ri(a, b) { return a + Math.floor(this.r() * (b - a + 1)); }
  pick(arr) { return arr[Math.floor(this.r() * arr.length)]; }
  chance(p) { return this.r() < p; }
  /** tessellation count for the current LOD */
  seg(n, min = 3) { return this.hi ? n : Math.max(min, Math.ceil(n * 0.5)); }

  // ── transform stack ─────────────────────────────────────────────────────────────────────────
  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) {
    this.stack.push(this.M.clone());
    _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
    _m.compose(_t.set(x, y, z), _q, _s.set(s, s, s));
    this.M.multiply(_m);
    return this;
  }
  pop() { const m = this.stack.pop(); if (m) this.M.copy(m); return this; }
  /** Run fn inside a pushed transform. */
  at(x, y, z, ry, fn) { this.push(x, y, z, ry || 0); fn(this); this.pop(); return this; }
  /** Run fn with the identity transform (emit points that are already in model space, e.g. obtained from pt()). */
  raw(fn) { this.stack.push(this.M.clone()); this.M.identity(); fn(this); this.pop(); return this; }
  /** Transform a local point to model space → [x,y,z]. */
  pt(x, y, z) { const e = this.M.elements; return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]]; }

  // ── live flames ─────────────────────────────────────────────────────────────────────────────
  /**
   * An open flame that is not geometry: its base point (local) and height `size` (m) are recorded in model space and
   * drawn by the fx module's hearth fires (fx/hearths.js: layered flame tongues, embers and firelight), wherever the
   * building stands. kind: FLAME.HEARTH (the great hearth: firelight on the ground and walls round it) · FLAME.BRAZIER ·
   * FLAME.TORCH. Recorded at every level of detail the call is made in, so the flame goes with its bowl.
   */
  flame(x, y, z, size, kind = 1) {
    const p = this.pt(x, y, z), e = this.M.elements, sc = Math.hypot(e[4], e[5], e[6]) || 1;
    (this.fires || (this.fires = [])).push(p[0], p[1], p[2], size * sc, kind);
    return this;
  }

  // ── groups (animated sub-assemblies) ────────────────────────────────────────────────────────
  /** Start an animated group. Geometry is authored around the group's pivot at the origin; see anim.js for the spec. */
  group(anim) { const g = { anim, bufs: new Map() }; this.groups.push(g); this.g = g; this.aoOn = false; return g; }
  endGroup() { this.g = this.groups[0]; this.aoOn = true; }

  // ── emission core ───────────────────────────────────────────────────────────────────────────
  _buf(mat) { let b = this.g.bufs.get(mat); if (!b) { b = { p: [], n: [], u: [], c: [], tile: 1 / (TILE[mat] || 2.5) }; this.g.bufs.set(mat, b); } return b; }
  _jc(c) { c = toCol(c); const j = 1 + (this._r() - 0.5) * 2 * this.jit, t = this.tint; return t ? [c[0] * j * t[0], c[1] * j * t[1], c[2] * j * t[2]] : [c[0] * j, c[1] * j, c[2] * j]; }
  _ao(y) { return this.aoOn ? (y < 0 ? 0.62 : y > 1.6 ? 1 : 0.62 + 0.38 * (y / 1.6)) : 1; }
  /** push one vertex that is already in model space */
  _vm(b, x, y, z, nx, ny, nz, u, v, c) {
    const a = this._ao(y);
    b.p.push(x, y, z); b.n.push(nx, ny, nz); b.u.push(u, v); b.c.push(c[0] * a, c[1] * a, c[2] * a);
  }
  /** flat quad a,b,c,d (local, CCW seen from outside). UVs follow the quad's own axes. cJ = colour already jittered. */
  _quad(b, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, c, tri) {
    if (tri) { dx = cx; dy = cy; dz = cz; }
    const e = this.M.elements;
    const Ax = e[0] * ax + e[4] * ay + e[8] * az + e[12], Ay = e[1] * ax + e[5] * ay + e[9] * az + e[13], Az = e[2] * ax + e[6] * ay + e[10] * az + e[14];
    const Bx = e[0] * bx + e[4] * by + e[8] * bz + e[12], By = e[1] * bx + e[5] * by + e[9] * bz + e[13], Bz = e[2] * bx + e[6] * by + e[10] * bz + e[14];
    const Cx = e[0] * cx + e[4] * cy + e[8] * cz + e[12], Cy = e[1] * cx + e[5] * cy + e[9] * cz + e[13], Cz = e[2] * cx + e[6] * cy + e[10] * cz + e[14];
    const Dx = e[0] * dx + e[4] * dy + e[8] * dz + e[12], Dy = e[1] * dx + e[5] * dy + e[9] * dz + e[13], Dz = e[2] * dx + e[6] * dy + e[10] * dz + e[14];
    // normal from the two diagonals (robust for trapezoids and degenerate edges)
    let nx = (Cy - Ay) * (Dz - Bz) - (Cz - Az) * (Dy - By), ny = (Cz - Az) * (Dx - Bx) - (Cx - Ax) * (Dz - Bz), nz = (Cx - Ax) * (Dy - By) - (Cy - Ay) * (Dx - Bx);
    const nl = Math.hypot(nx, ny, nz); if (nl < 1e-9) return;
    nx /= nl; ny /= nl; nz /= nl;
    // uv frame: u along a→b (or a→c when a,b coincide), v = n × u — or, inside a shared frame (the fan of an extruded
    // cap), one u axis and origin for every triangle so the courses of stone run straight across the whole face
    let ux, uy, uz, Ox = Ax, Oy = Ay, Oz = Az, ou, ov;
    const F = this._uvF;
    if (F) {
      ux = e[0] * F[0] + e[4] * F[1] + e[8] * F[2]; uy = e[1] * F[0] + e[5] * F[1] + e[9] * F[2]; uz = e[2] * F[0] + e[6] * F[1] + e[10] * F[2];
      const d = ux * nx + uy * ny + uz * nz; ux -= nx * d; uy -= ny * d; uz -= nz * d;    // into this face's plane
      Ox = e[0] * F[3] + e[4] * F[4] + e[8] * F[5] + e[12]; Oy = e[1] * F[3] + e[5] * F[4] + e[9] * F[5] + e[13]; Oz = e[2] * F[3] + e[6] * F[4] + e[10] * F[5] + e[14];
      // the frame's offsets come from its first triangle's draws, so the model's random stream is the same as before
      const r1 = this._r() * 7, r2 = this._r() * 7;
      if (!(F[6] === F[6])) { F[6] = r1; F[7] = r2; }
      ou = F[6]; ov = F[7];
    } else { ux = Bx - Ax; uy = By - Ay; uz = Bz - Az; }
    let ul = Math.hypot(ux, uy, uz);
    if (ul < 1e-6) { ux = Cx - Dx; uy = Cy - Dy; uz = Cz - Dz; ul = Math.hypot(ux, uy, uz) || 1; }
    ux /= ul; uy /= ul; uz /= ul;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    const t = b.tile;
    if (!F) { ou = this._r() * 7; ov = this._r() * 7; }
    const U = (X, Y, Z) => ((X - Ox) * ux + (Y - Oy) * uy + (Z - Oz) * uz) * t, V = (X, Y, Z) => ((X - Ox) * vx + (Y - Oy) * vy + (Z - Oz) * vz) * t;
    const uA = U(Ax, Ay, Az), vA = V(Ax, Ay, Az), uB = U(Bx, By, Bz), vB = V(Bx, By, Bz), uC = U(Cx, Cy, Cz), vC = V(Cx, Cy, Cz);
    this._vm(b, Ax, Ay, Az, nx, ny, nz, ou + uA, ov + vA, c); this._vm(b, Bx, By, Bz, nx, ny, nz, ou + uB, ov + vB, c); this._vm(b, Cx, Cy, Cz, nx, ny, nz, ou + uC, ov + vC, c);
    this.tris++;
    if (!tri) {
      const uD = U(Dx, Dy, Dz), vD = V(Dx, Dy, Dz);
      this._vm(b, Ax, Ay, Az, nx, ny, nz, ou + uA, ov + vA, c); this._vm(b, Cx, Cy, Cz, nx, ny, nz, ou + uC, ov + vC, c); this._vm(b, Dx, Dy, Dz, nx, ny, nz, ou + uD, ov + vD, c);
      this.tris++;
    }
  }
  /** smooth-shaded triangle with explicit local normals; flips winding so it agrees with the normals. */
  _triN(b, P, N, U, i0, i1, i2, c) {
    const e = this.M.elements;
    const X = [0, 0, 0, 0, 0, 0, 0, 0, 0], Nn = [0, 0, 0, 0, 0, 0, 0, 0, 0], idx = [i0, i1, i2];
    for (let k = 0; k < 3; k++) {
      const i = idx[k] * 3, x = P[i], y = P[i + 1], z = P[i + 2], nx = N[i], ny = N[i + 1], nz = N[i + 2];
      X[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; X[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; X[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      let a = e[0] * nx + e[4] * ny + e[8] * nz, bb = e[1] * nx + e[5] * ny + e[9] * nz, cc = e[2] * nx + e[6] * ny + e[10] * nz;
      const l = Math.hypot(a, bb, cc) || 1; Nn[k * 3] = a / l; Nn[k * 3 + 1] = bb / l; Nn[k * 3 + 2] = cc / l;
    }
    const gx = (X[4] - X[1]) * (X[8] - X[2]) - (X[5] - X[2]) * (X[7] - X[1]);
    const gy = (X[5] - X[2]) * (X[6] - X[0]) - (X[3] - X[0]) * (X[8] - X[2]);
    const gz = (X[3] - X[0]) * (X[7] - X[1]) - (X[4] - X[1]) * (X[6] - X[0]);
    if (gx * gx + gy * gy + gz * gz < 1e-14) return;
    const flip = gx * (Nn[0] + Nn[3] + Nn[6]) + gy * (Nn[1] + Nn[4] + Nn[7]) + gz * (Nn[2] + Nn[5] + Nn[8]) < 0;
    const order = flip ? [0, 2, 1] : [0, 1, 2];
    for (const k of order) { const j = idx[k] * 2; this._vm(b, X[k * 3], X[k * 3 + 1], X[k * 3 + 2], Nn[k * 3], Nn[k * 3 + 1], Nn[k * 3 + 2], U[j], U[j + 1], c); }
    this.tris++;
  }

  // ── flat primitives ─────────────────────────────────────────────────────────────────────────
  /** Quad from four [x,y,z] points, CCW seen from outside. o: {c, ds (emit both faces)} */
  quad(mat, a, b, c, d, o = O) {
    const B = this._buf(mat), col = this._jc(o.c);
    this._quad(B, a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2], col);
    if (o.ds) this._quad(B, d[0], d[1], d[2], c[0], c[1], c[2], b[0], b[1], b[2], a[0], a[1], a[2], col);
  }
  tri(mat, a, b, c, o = O) {
    const B = this._buf(mat), col = this._jc(o.c);
    this._quad(B, a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], c[0], c[1], c[2], col, true);
    if (o.ds) this._quad(B, c[0], c[1], c[2], b[0], b[1], b[2], a[0], a[1], a[2], a[0], a[1], a[2], col, true);
  }
  /**
   * Box standing on y. (x,z) centre. o: {t: top scale number|[tx,tz], lean:[dx,dz] top offset, ry, rx, rz, c, bot (emit bottom),
   * noTop, noSides, cTop: tint of the top face}
   */
  box(mat, x, y, z, w, h, d, o = O) {
    if (o.ry || o.rx || o.rz) { this.push(x, y, z, o.ry || 0, o.rx || 0, o.rz || 0); this._box(mat, 0, 0, 0, w, h, d, o); this.pop(); } else this._box(mat, x, y, z, w, h, d, o);
  }
  _box(mat, x, y, z, w, h, d, o) {
    const B = this._buf(mat), c = this._jc(o.c);
    const hw = w / 2, hd = d / 2;
    let tx = 1, tz = 1;
    if (o.t !== undefined) { if (typeof o.t === 'number') tx = tz = o.t; else { tx = o.t[0]; tz = o.t[1]; } }
    const lx = o.lean ? o.lean[0] : 0, lz = o.lean ? o.lean[1] : 0;
    const x0 = x - hw, x1 = x + hw, z0 = z - hd, z1 = z + hd, y1 = y + h;
    const X0 = x + lx - hw * tx, X1 = x + lx + hw * tx, Z0 = z + lz - hd * tz, Z1 = z + lz + hd * tz;
    if (!o.noSides) {
      this._quad(B, x0, y, z1, x1, y, z1, X1, y1, Z1, X0, y1, Z1, c);
      this._quad(B, x1, y, z0, x0, y, z0, X0, y1, Z0, X1, y1, Z0, c);
      this._quad(B, x1, y, z1, x1, y, z0, X1, y1, Z0, X1, y1, Z1, c);
      this._quad(B, x0, y, z0, x0, y, z1, X0, y1, Z1, X0, y1, Z0, c);
    }
    if (!o.noTop) this._quad(B, X0, y1, Z1, X1, y1, Z1, X1, y1, Z0, X0, y1, Z0, o.cTop !== undefined ? this._jc(o.cTop) : c);
    if (o.bot) this._quad(B, x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1, c);
  }
  /** A beam between two points with a rectangular section (w × h). Good for poles, rafters, ropes, oars. */
  beam(mat, ax, ay, az, bx, by, bz, w, h = w, o = O) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) return;
    const ry = Math.atan2(dx, dz), rx = -Math.asin(Math.max(-1, Math.min(1, dy / len)));
    this.push(ax, ay, az, ry, rx, 0);
    // box lying along +Z from the origin
    const B = this._buf(mat), c = this._jc(o.c), hw = w / 2, hh = h / 2, t = o.t === undefined ? 1 : o.t;
    const HW = hw * t, HH = hh * t;
    this._quad(B, -HW, -HH, len, -HW, HH, len, -hw, hh, 0, -hw, -hh, 0, c);
    this._quad(B, HW, HH, len, HW, -HH, len, hw, -hh, 0, hw, hh, 0, c);
    this._quad(B, -HW, HH, len, HW, HH, len, hw, hh, 0, -hw, hh, 0, c);
    this._quad(B, HW, -HH, len, -HW, -HH, len, -hw, -hh, 0, hw, -hh, 0, c);
    this._quad(B, -hw, -hh, 0, -hw, hh, 0, hw, hh, 0, hw, -hh, 0, c);
    this._quad(B, HW, -HH, len, HW, HH, len, -HW, HH, len, -HW, -HH, len, c);
    this.pop();
  }
  /**
   * A thin slab under a quad a,b,c,d (CCW seen from its top side): roof planes, awnings, sails, platforms.
   * o: {c, cBot (underside tint), cEdge, matBot (material of the underside)}
   */
  slab(mat, a, b, c, d, th, o = O) {
    const B = this._buf(mat), col = this._jc(o.c);
    let nx = (c[1] - a[1]) * (d[2] - b[2]) - (c[2] - a[2]) * (d[1] - b[1]), ny = (c[2] - a[2]) * (d[0] - b[0]) - (c[0] - a[0]) * (d[2] - b[2]), nz = (c[0] - a[0]) * (d[1] - b[1]) - (c[1] - a[1]) * (d[0] - b[0]);
    const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
    nx = (nx / l) * th; ny = (ny / l) * th; nz = (nz / l) * th;
    const T = [a, b, c, d], Bm = T.map((p) => [p[0] - nx, p[1] - ny, p[2] - nz]);
    this._quad(B, a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2], col);
    const cb = o.cBot !== undefined ? this._jc(o.cBot) : [col[0] * 0.6, col[1] * 0.6, col[2] * 0.6];
    const Bb = o.matBot ? this._buf(o.matBot) : B;
    this._quad(Bb, Bm[3][0], Bm[3][1], Bm[3][2], Bm[2][0], Bm[2][1], Bm[2][2], Bm[1][0], Bm[1][1], Bm[1][2], Bm[0][0], Bm[0][1], Bm[0][2], cb);
    const ce = o.cEdge !== undefined ? this._jc(o.cEdge) : [col[0] * 0.8, col[1] * 0.8, col[2] * 0.8];
    for (let i = 0; i < 4; i++) {
      const p = T[i], q = T[(i + 1) % 4], pb = Bm[i], qb = Bm[(i + 1) % 4];
      this._quad(B, pb[0], pb[1], pb[2], qb[0], qb[1], qb[2], q[0], q[1], q[2], p[0], p[1], p[2], ce);
    }
  }
  /** Round limb (tapered cylinder) between two points: logs, masts, spears, ribs, statue limbs. o: lathe options. */
  limb(mat, a, b, r0, r1, seg, o = O) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) return;
    this.push(a[0], a[1], a[2], Math.atan2(dx, dz), -Math.asin(Math.max(-1, Math.min(1, dy / len))), 0);
    this.push(0, 0, 0, 0, Math.PI / 2, 0);
    this.cyl(mat, 0, 0, 0, r0, r1, len, seg, { capB: true, ...o });
    this.pop(); this.pop();
  }
  /**
   * Extrude a polygon. pts = [u0,v0, u1,v1, …]. plane 'xy' extrudes along Z from a to b (pediments, wedges, gables);
   * plane 'xz' extrudes along Y from a to b (platforms, polygonal towers). o: {c, capA, capB (default true), cCap, noSides}
   */
  extrude(mat, pts, a, b, o = O, plane = 'xy') {
    const B = this._buf(mat), c = this._jc(o.c), cc = o.cCap !== undefined ? this._jc(o.cCap) : c, n = pts.length / 2;
    let area = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += pts[i * 2] * pts[j * 2 + 1] - pts[j * 2] * pts[i * 2 + 1]; }
    // map (u,v,w) → xyz so that a CCW polygon faces +w
    const P = plane === 'xy' ? (u, v, w) => [u, v, w] : (u, v, w) => [u, w, -v];
    const ccw = area > 0;
    const q = (p0, p1, p2, p3, col) => this._quad(B, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], col);
    const lo = Math.min(a, b), hi = Math.max(a, b);
    if (!o.noSides) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const u0 = pts[i * 2], v0 = pts[i * 2 + 1], u1 = pts[j * 2], v1 = pts[j * 2 + 1];
      if (ccw) q(P(u0, v0, hi), P(u0, v0, lo), P(u1, v1, lo), P(u1, v1, hi), c);
      else q(P(u1, v1, hi), P(u1, v1, lo), P(u0, v0, lo), P(u0, v0, hi), c);
    }
    // caps: fan from the centroid (fine for convex and mildly concave outlines)
    let cu = 0, cv = 0; for (let i = 0; i < n; i++) { cu += pts[i * 2]; cv += pts[i * 2 + 1]; } cu /= n; cv /= n;
    if (o.fan) { cu = o.fan[0]; cv = o.fan[1]; }
    // each cap is textured as one face: the courses run along the polygon's u axis from one origin (not per fan triangle)
    const ax = P(1, 0, 0), oB = P(0, 0, hi), oA = P(0, 0, lo);
    const fB = [ax[0], ax[1], ax[2], oB[0], oB[1], oB[2], NaN, NaN], fA = [ax[0], ax[1], ax[2], oA[0], oA[1], oA[2], NaN, NaN];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const u0 = pts[i * 2], v0 = pts[i * 2 + 1], u1 = pts[j * 2], v1 = pts[j * 2 + 1];
      if (o.capB !== false) { this._uvF = fB; const p0 = P(cu, cv, hi), p1 = ccw ? P(u0, v0, hi) : P(u1, v1, hi), p2 = ccw ? P(u1, v1, hi) : P(u0, v0, hi); this._quad(B, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], 0, 0, 0, cc, true); }
      if (o.capA !== false) { this._uvF = fA; const p0 = P(cu, cv, lo), p1 = ccw ? P(u1, v1, lo) : P(u0, v0, lo), p2 = ccw ? P(u0, v0, lo) : P(u1, v1, lo); this._quad(B, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], 0, 0, 0, cc, true); }
    }
    this._uvF = null;
  }
  /** Vertical prism from a footprint polygon [x0,z0, x1,z1, …] between y0 and y1 (top cap only unless o.capA). */
  prism(mat, pts, y0, y1, o = O) {
    const p = new Array(pts.length);
    for (let i = 0; i < pts.length; i += 2) { p[i] = pts[i]; p[i + 1] = -pts[i + 1]; }
    this.extrude(mat, p, y0, y1, { capA: false, ...o }, 'xz');
  }

  // ── surfaces of revolution ──────────────────────────────────────────────────────────────────
  /**
   * Lathe around the vertical axis through (x, z), base at y. prof = [r0,y0, r1,y1, …].
   * o: {a0, a1 (arc, radians), sx, sz (elliptical scale), flat (facet normals), smooth (blend normals along the profile),
   *     c, cFn(j) per-profile-point tint, ends: [rFan, yFan] close the two arc ends with caps fanned from that point, seg override,
   *     wob (random radius jitter per station), flute (depth of channels between alternate stations; seg must be even)}
   */
  lathe(mat, x, y, z, prof, seg, o = O) {
    // the farthest LOD: round turnings (10 stations or more) with half the stations (8 at least); polygonal ones (a
    // four-sided roof, an octagonal tower) keep theirs
    if (this.lod >= 2 && seg >= 10 && !o.flute) seg = Math.max(8, Math.ceil(seg * 0.5));
    const B = this._buf(mat), c = this._jc(o.c), t = B.tile;
    const a0 = o.a0 ?? 0, a1 = o.a1 ?? TAU, sx = o.sx ?? 1, sz = o.sz ?? 1, np = prof.length / 2;
    seg = Math.max(2, seg | 0);
    // per-segment normals in the (r,y) plane
    const sn = [];
    for (let j = 0; j < np - 1; j++) { const dr = prof[j * 2 + 2] - prof[j * 2], dy = prof[j * 2 + 3] - prof[j * 2 + 1], l = Math.hypot(dr, dy) || 1; sn.push(dy / l, -dr / l); }
    const vn = (j, end) => { // normal at profile point j for segment (end 0 = start of seg j, 1 = end of seg j-1)
      const s = end ? j - 1 : j;
      if (!o.smooth) return [sn[s * 2], sn[s * 2 + 1]];
      const p = Math.max(0, j - 1), q = Math.min(np - 2, j);
      let nr = sn[p * 2] + sn[q * 2], ny = sn[p * 2 + 1] + sn[q * 2 + 1]; const l = Math.hypot(nr, ny) || 1; return [nr / l, ny / l];
    };
    let rmax = 0; for (let j = 0; j < np; j++) rmax = Math.max(rmax, prof[j * 2]);
    // optional hand-built irregularity: one radius multiplier per angular station
    let W = null;
    if (o.wob) { W = []; for (let i = 0; i <= seg; i++) W.push(1 + o.wob * (this._r() - 0.5) * 2); if (a1 - a0 > TAU - 1e-4) W[seg] = W[0]; }
    // fluting: every other station pulled in, so flat facets fold into channels between sharp arrises (seg even)
    else if (o.flute) { W = []; for (let i = 0; i <= seg; i++) W.push(i & 1 ? 1 - o.flute : 1); }
    const ou = this._r() * 5, ov = this._r() * 5, P = new Array(12), N = new Array(12), U = new Array(8);
    let vAcc = 0;
    for (let j = 0; j < np - 1; j++) {
      const r0 = prof[j * 2], y0 = y + prof[j * 2 + 1], r1 = prof[j * 2 + 2], y1 = y + prof[j * 2 + 3];
      const slen = Math.hypot(r1 - r0, y1 - y0), v0 = vAcc * t + ov, v1 = (vAcc + slen) * t + ov; vAcc += slen;
      if (r0 < 1e-6 && r1 < 1e-6) continue;
      const n0 = vn(j, 0), n1 = vn(j + 1, 1);
      const cj = o.cFn ? this._jc(o.cFn(j)) : c;
      for (let i = 0; i < seg; i++) {
        const aa = a0 + ((a1 - a0) * i) / seg, ab = a0 + ((a1 - a0) * (i + 1)) / seg;
        const am = (aa + ab) / 2;
        const sa = Math.sin(aa), ca = Math.cos(aa), sb = Math.sin(ab), cb = Math.cos(ab), sm = Math.sin(am), cm = Math.cos(am);
        const wa = W ? W[i] : 1, wb = W ? W[i + 1] : 1;
        P[0] = x + r0 * wa * sa * sx; P[1] = y0; P[2] = z + r0 * wa * ca * sz;
        P[3] = x + r0 * wb * sb * sx; P[4] = y0; P[5] = z + r0 * wb * cb * sz;
        P[6] = x + r1 * wb * sb * sx; P[7] = y1; P[8] = z + r1 * wb * cb * sz;
        P[9] = x + r1 * wa * sa * sx; P[10] = y1; P[11] = z + r1 * wa * ca * sz;
        const fl = o.flat;
        let fsm = sm, fcm = cm;
        if (fl && o.flute) { // the facet's own facing (a channel wall), not the mid-angle radial
          const dx = wb * sb - wa * sa, dz = wb * cb - wa * ca, dl = Math.hypot(dx, dz) || 1;
          fsm = dz / dl; fcm = -dx / dl;
          if (fsm * sm + fcm * cm < 0) { fsm = -fsm; fcm = -fcm; }
        }
        // elliptical scale: transform normals by the inverse scale
        N[0] = n0[0] * (fl ? fsm : sa) / sx; N[1] = n0[1]; N[2] = n0[0] * (fl ? fcm : ca) / sz;
        N[3] = n0[0] * (fl ? fsm : sb) / sx; N[4] = n0[1]; N[5] = n0[0] * (fl ? fcm : cb) / sz;
        N[6] = n1[0] * (fl ? fsm : sb) / sx; N[7] = n1[1]; N[8] = n1[0] * (fl ? fcm : cb) / sz;
        N[9] = n1[0] * (fl ? fsm : sa) / sx; N[10] = n1[1]; N[11] = n1[0] * (fl ? fcm : ca) / sz;
        const ua = aa * rmax * t + ou, ub = ab * rmax * t + ou;
        U[0] = ua; U[1] = v0; U[2] = ub; U[3] = v0; U[4] = ub; U[5] = v1; U[6] = ua; U[7] = v1;
        if (r0 > 1e-6) this._triN(B, P, N, U, 0, 1, 2, cj);
        if (r1 > 1e-6) this._triN(B, P, N, U, 0, 2, 3, cj);
      }
    }
    if (o.ends && a1 - a0 < TAU - 1e-4) {
      const fr = o.ends[0], fy = y + o.ends[1];
      for (const [ang, flip] of [[a0, false], [a1, true]]) {
        const s = Math.sin(ang), co = Math.cos(ang);
        const W = (r, yy) => [x + r * s * sx, yy, z + r * co * sz];
        for (let j = 0; j < np - 1; j++) {
          const ra = prof[j * 2], ya = y + prof[j * 2 + 1], rb = prof[j * 2 + 2], yb = y + prof[j * 2 + 3];
          const p0 = W(fr, fy), p1 = W(ra, ya), p2 = W(rb, yb);
          // a triangle that is CCW in the (r,y) plane faces toward decreasing angle
          const ccw = (ra - fr) * (yb - fy) - (rb - fr) * (ya - fy) > 0;
          const A = ccw !== flip ? p1 : p2, C = ccw !== flip ? p2 : p1;
          this._quad(B, p0[0], p0[1], p0[2], A[0], A[1], A[2], C[0], C[1], C[2], 0, 0, 0, c, true);
        }
      }
    }
  }
  /** Cylinder / frustum / cone standing on y. o: lathe options + {capT, capB} (capT defaults to true when r1 > 0). */
  cyl(mat, x, y, z, r0, r1, h, seg, o = O) {
    const prof = [];
    if (o.capB) prof.push(0, 0);
    prof.push(r0, 0, r1, h);
    if (r1 > 1e-6 && o.capT !== false) prof.push(0, h);
    this.lathe(mat, x, y, z, prof, seg, o);
  }
  /** Dome (hemi-ellipsoid) of radius r and height h standing on y. o: lathe options + {rings} */
  dome(mat, x, y, z, r, h, seg, o = O) {
    const rings = o.rings ?? this.seg(7, 4), prof = [];
    for (let i = 0; i <= rings; i++) { const a = (i / rings) * Math.PI / 2; prof.push(Math.max(0, r * Math.cos(a)), h * Math.sin(a)); }
    prof[prof.length - 2] = 0;
    this.lathe(mat, x, y, z, prof, seg, { smooth: true, ...o });
  }
  /**
   * Ring lying in the XZ plane around (x,y,z): circular section radius r, or o.sq = [radialWidth, height] rectangular section.
   * o: {a0, a1, c, sq, caps (close arc ends)}
   */
  torus(mat, x, y, z, R, r, segR, segT, o = O) {
    const B = this._buf(mat), c = this._jc(o.c), t = B.tile;
    const a0 = o.a0 ?? 0, a1 = o.a1 ?? TAU;
    // cross-section points (dr, dy) with outward normals
    const sec = [];
    if (o.sq) {
      const hw = o.sq[0] / 2, hh = o.sq[1] / 2;
      sec.push([hw, -hh, 1, 0, hw, hh, 1, 0], [hw, hh, 0, 1, -hw, hh, 0, 1], [-hw, hh, -1, 0, -hw, -hh, -1, 0], [-hw, -hh, 0, -1, hw, -hh, 0, -1]);
    } else {
      for (let k = 0; k < segT; k++) {
        const b0 = (k / segT) * TAU, b1 = ((k + 1) / segT) * TAU;
        sec.push([Math.cos(b0) * r, Math.sin(b0) * r, Math.cos(b0), Math.sin(b0), Math.cos(b1) * r, Math.sin(b1) * r, Math.cos(b1), Math.sin(b1)]);
      }
    }
    const P = new Array(12), N = new Array(12), U = new Array(8), ou = this._r() * 5;
    for (let i = 0; i < segR; i++) {
      const aa = a0 + ((a1 - a0) * i) / segR, ab = a0 + ((a1 - a0) * (i + 1)) / segR;
      const sa = Math.sin(aa), ca = Math.cos(aa), sb = Math.sin(ab), cb = Math.cos(ab);
      let vv = 0;
      for (const s of sec) {
        const ra = R + s[0], rb = R + s[4];
        P[0] = x + ra * sa; P[1] = y + s[1]; P[2] = z + ra * ca;
        P[3] = x + ra * sb; P[4] = y + s[1]; P[5] = z + ra * cb;
        P[6] = x + rb * sb; P[7] = y + s[5]; P[8] = z + rb * cb;
        P[9] = x + rb * sa; P[10] = y + s[5]; P[11] = z + rb * ca;
        N[0] = s[2] * sa; N[1] = s[3]; N[2] = s[2] * ca; N[3] = s[2] * sb; N[4] = s[3]; N[5] = s[2] * cb;
        N[6] = s[6] * sb; N[7] = s[7]; N[8] = s[6] * cb; N[9] = s[6] * sa; N[10] = s[7]; N[11] = s[6] * ca;
        const l = Math.hypot(s[4] - s[0], s[5] - s[1]);
        U[0] = aa * R * t + ou; U[1] = vv * t; U[2] = ab * R * t + ou; U[3] = vv * t; U[4] = U[2]; U[5] = (vv + l) * t; U[6] = U[0]; U[7] = U[5];
        vv += l;
        this._triN(B, P, N, U, 0, 1, 2, c); this._triN(B, P, N, U, 0, 2, 3, c);
      }
    }
    if (o.caps && o.sq && a1 - a0 < TAU - 1e-4) {
      const hw = o.sq[0] / 2, hh = o.sq[1] / 2;
      for (const [ang, flip] of [[a0, true], [a1, false]]) {
        const s = Math.sin(ang), co = Math.cos(ang);
        const p = (dr, dy) => [x + (R + dr) * s, y + dy, z + (R + dr) * co];
        const q = [p(-hw, -hh), p(hw, -hh), p(hw, hh), p(-hw, hh)];
        if (flip) q.reverse();
        this._quad(B, q[0][0], q[0][1], q[0][2], q[1][0], q[1][1], q[1][2], q[2][0], q[2][1], q[2][2], q[3][0], q[3][1], q[3][2], c);
      }
    }
  }

  // ── organic solids ──────────────────────────────────────────────────────────────────────────
  /**
   * Rounded, weathered solid: boulder, megalith, rubble, bush, sack. Sits with its BOTTOM on y (unless o.center).
   * o: {n: squareness exponent (2 ellipsoid … 8 box-like), amp: displacement as a fraction of size (default 0.08), freq,
   *     seg (cube grid, default 4), seed, ry, rx, rz, taper (top narrowing 0..1), lean:[dx,dz], c, cTop (tint blended in toward
   *     the top), base: clamp points below this local y (flat-bottomed), cFn(px,py,pz) → tint multiplier}
   */
  rock(mat, x, y, z, sx, sy, sz, o = O) {
    const B = this._buf(mat), c = this._jc(o.c), t = B.tile;
    const n = o.n ?? 2.6, amp = o.amp ?? 0.08, freq = o.freq ?? 1.6, seed = o.seed ?? ((this._r() * 1e6) | 0);
    const seg = o.seg ?? this.seg(4, 2), taper = o.taper ?? 0, hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const cy = o.center ? 0 : hy, lean = o.lean, baseY = o.base;
    const cTop = o.cTop !== undefined ? toCol(o.cTop) : null;
    this.push(x, y, z, o.ry || 0, o.rx || 0, o.rz || 0);
    const f = (dx, dy, dz, out, i) => {
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      const rad = Math.pow(Math.pow(Math.abs(dx), n) + Math.pow(Math.abs(dy), n) + Math.pow(Math.abs(dz), n), -1 / n);
      const d = 1 + amp * 2.4 * (noise3(dx * freq + 7.3, dy * freq + 1.9, dz * freq + 4.1, seed) - 0.5) + amp * 0.9 * (noise3(dx * freq * 3.1, dy * freq * 3.1, dz * freq * 3.1, seed + 5) - 0.5);
      let px = dx * rad * d * hx, py = dy * rad * d * hy, pz = dz * rad * d * hz;
      const k = (py / hy + 1) * 0.5; // 0 bottom … 1 top
      if (taper) { const s = 1 - taper * k; px *= s; pz *= s; }
      if (lean) { px += lean[0] * k; pz += lean[1] * k; }
      py += cy;
      if (baseY !== undefined && py < baseY) py = baseY;
      out[i] = px; out[i + 1] = py; out[i + 2] = pz;
    };
    const G = seg + 3, pts = new Float64Array(G * G * 3), P = new Array(12), N = new Array(12), U = new Array(8);
    const ou = this._r() * 5, ov = this._r() * 5;
    // six cube faces: (major axis, sign)
    for (let face = 0; face < 6; face++) {
      const ax = face >> 1, sgn = face & 1 ? -1 : 1;
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
        const u = ((i - 1) / seg) * 2 - 1, v = ((j - 1) / seg) * 2 - 1;
        let dx, dy, dz;
        if (ax === 0) { dx = sgn; dy = v; dz = u; } else if (ax === 1) { dx = u; dy = sgn; dz = v; } else { dx = u; dy = v; dz = sgn; }
        f(dx, dy, dz, pts, (j * G + i) * 3);
      }
      const nrm = (i, j, out, o3) => {
        const a = (j * G + i - 1) * 3, b = (j * G + i + 1) * 3, cc = ((j - 1) * G + i) * 3, d = ((j + 1) * G + i) * 3;
        const ux = pts[b] - pts[a], uy = pts[b + 1] - pts[a + 1], uz = pts[b + 2] - pts[a + 2];
        const vx = pts[d] - pts[cc], vy = pts[d + 1] - pts[cc + 1], vz = pts[d + 2] - pts[cc + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const p = (j * G + i) * 3;
        // orient away from the centre
        if (nx * pts[p] + ny * (pts[p + 1] - cy) + nz * pts[p + 2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const l = Math.hypot(nx, ny, nz) || 1; out[o3] = nx / l; out[o3 + 1] = ny / l; out[o3 + 2] = nz / l;
      };
      for (let j = 1; j <= seg; j++) for (let i = 1; i <= seg; i++) {
        const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
        for (let k = 0; k < 4; k++) {
          const p = (q[k][1] * G + q[k][0]) * 3;
          P[k * 3] = pts[p]; P[k * 3 + 1] = pts[p + 1]; P[k * 3 + 2] = pts[p + 2];
          nrm(q[k][0], q[k][1], N, k * 3);
          U[k * 2] = ou + ((q[k][0] - 1) / seg) * sx * t; U[k * 2 + 1] = ov + ((q[k][1] - 1) / seg) * sy * t;
        }
        let cq = c;
        if (cTop || o.cFn) {
          const my = (P[1] + P[4] + P[7] + P[10]) / 4, k = Math.max(0, Math.min(1, (my - cy + hy) / (2 * hy)));
          cq = cTop ? [c[0] + (cTop[0] * c[0] - c[0]) * k, c[1] + (cTop[1] * c[1] - c[1]) * k, c[2] + (cTop[2] * c[2] - c[2]) * k] : c;
          if (o.cFn) { const m = toCol(o.cFn((P[0] + P[6]) / 2, my, (P[2] + P[8]) / 2)); cq = [cq[0] * m[0], cq[1] * m[1], cq[2] * m[2]]; }
        }
        this._triN(B, P, N, U, 0, 1, 2, cq); this._triN(B, P, N, U, 0, 2, 3, cq);
      }
    }
    this.pop();
  }
  /** Hexagonal crystal with a pointed tip, growing along local +Y from (x,y,z). o: {ry, rx, rz, c, sides, tip (fraction of h)} */
  crystal(mat, x, y, z, r, h, o = O) {
    const sides = o.sides ?? 6, tip = (o.tip ?? 0.28) * h;
    this.push(x, y, z, o.ry || 0, o.rx || 0, o.rz || 0);
    this.lathe(mat, 0, 0, 0, [r * 0.82, 0, r, (h - tip) * 0.5, r * 0.9, h - tip, 0, h], sides, { flat: true, c: o.c });
    this.pop();
  }

  // ── arches ──────────────────────────────────────────────────────────────────────────────────
  /**
   * A wall panel in the local XY plane with one round-headed opening. Panel centre x, base y, centre z; wallW × wallH,
   * thickness `thick` along Z. The opening is openW wide and openH tall in total (semicircular head).
   * o: {c, cIn (tint of the intrados), noTop, noEnds, seg}
   */
  arch(mat, x, y, z, wallW, wallH, thick, openW, openH, o = O) {
    const B = this._buf(mat), c = this._jc(o.c), ci = o.cIn !== undefined ? this._jc(o.cIn) : [c[0] * 0.72, c[1] * 0.72, c[2] * 0.72];
    const seg = o.seg ?? this.seg(10, 4), R = openW / 2, hs = Math.max(0, openH - R), hw = wallW / 2, zf = z + thick / 2, zb = z - thick / 2;
    const xl = x - hw, xr = x + hw, y1 = y + wallH;
    const face = (zz, front) => {
      const Q = (ax, ay, bx, by, cx, cy, dx, dy) => (front
        ? this._quad(B, ax, ay, zz, bx, by, zz, cx, cy, zz, dx, dy, zz, c)
        : this._quad(B, bx, by, zz, ax, ay, zz, dx, dy, zz, cx, cy, zz, c));
      if (hw - R > 1e-4) { Q(xl, y, x - R, y, x - R, y1, xl, y1); Q(x + R, y, xr, y, xr, y1, x + R, y1); }
      for (let i = 0; i < seg; i++) {
        const a0 = Math.PI - (Math.PI * i) / seg, a1 = Math.PI - (Math.PI * (i + 1)) / seg;
        const xa = x + Math.cos(a0) * R, ya = y + hs + Math.sin(a0) * R, xb = x + Math.cos(a1) * R, yb = y + hs + Math.sin(a1) * R;
        Q(xa, ya, xb, yb, xb, y1, xa, y1);
      }
    };
    face(zf, true); face(zb, false);
    // jambs and intrados (facing into the opening)
    if (hs > 1e-4) {
      this._quad(B, x - R, y, zf, x - R, y, zb, x - R, y + hs, zb, x - R, y + hs, zf, ci);
      this._quad(B, x + R, y, zb, x + R, y, zf, x + R, y + hs, zf, x + R, y + hs, zb, ci);
    }
    for (let i = 0; i < seg; i++) {
      const a0 = Math.PI - (Math.PI * i) / seg, a1 = Math.PI - (Math.PI * (i + 1)) / seg;
      const xa = x + Math.cos(a0) * R, ya = y + hs + Math.sin(a0) * R, xb = x + Math.cos(a1) * R, yb = y + hs + Math.sin(a1) * R;
      this._quad(B, xa, ya, zf, xa, ya, zb, xb, yb, zb, xb, yb, zf, ci);
    }
    if (!o.noTop) this._quad(B, xl, y1, zf, xr, y1, zf, xr, y1, zb, xl, y1, zb, c);
    if (!o.noEnds) {
      this._quad(B, xr, y, zf, xr, y, zb, xr, y1, zb, xr, y1, zf, c);
      this._quad(B, xl, y, zb, xl, y, zf, xl, y1, zf, xl, y1, zb, c);
    }
  }
  /** A run of n equal arches from x0 to x1 (same parameters as arch). pier = fraction of each bay that is solid. */
  arcade(mat, x0, x1, y, z, n, wallH, thick, openH, o = O) {
    const bay = (x1 - x0) / n, pier = o.pier ?? 0.3;
    for (let i = 0; i < n; i++) this.arch(mat, x0 + bay * (i + 0.5), y, z, bay, wallH, thick, bay * (1 - pier), openH, { ...o, noEnds: !(i === 0 || i === n - 1) || o.noEnds });
  }

  /** Far LOD: pour look-alike materials into one buffer, correcting tint and texture scale. */
  _fold(bufs) {
    for (const [mat, b] of bufs) {
      const to = FAR_ALIAS[mat];
      if (!to || !b.p.length) continue;
      const t = this._bufIn(bufs, to), ma = MEAN[mat], mb = MEAN[to];
      const cr = ma && mb ? Math.min(4, ma[0] / mb[0]) : 1, cg = ma && mb ? Math.min(4, ma[1] / mb[1]) : 1, cb = ma && mb ? Math.min(4, ma[2] / mb[2]) : 1;
      const us = (TILE[mat] || 2.5) / (TILE[to] || 2.5);
      for (let i = 0; i < b.p.length; i++) { t.p.push(b.p[i]); t.n.push(b.n[i]); }
      for (let i = 0; i < b.u.length; i++) t.u.push(b.u[i] * us);
      for (let i = 0; i < b.c.length; i += 3) t.c.push(b.c[i] * cr, b.c[i + 1] * cg, b.c[i + 2] * cb);
      b.p.length = 0;
    }
  }
  _bufIn(bufs, mat) { let b = bufs.get(mat); if (!b) { b = { p: [], n: [], u: [], c: [], tile: 1 / (TILE[mat] || 2.5) }; bufs.set(mat, b); } return b; }

  // ── output ──────────────────────────────────────────────────────────────────────────────────
  /** → {groups: [{anim, parts: [{mat, geo}]}], tris} */
  build() {
    const groups = [];
    for (const g of this.groups) {
      const parts = [];
      if (!this.hi) this._fold(g.bufs);
      for (const [mat, b] of g.bufs) {
        if (!b.p.length) continue;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.p), 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(b.n), 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b.u), 2));
        geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(b.c), 3));
        geo.computeBoundingSphere(); geo.computeBoundingBox();
        parts.push({ mat, geo });
      }
      if (parts.length) groups.push({ anim: g.anim, parts });
    }
    // fires: [x, y, z, size, kind] per live flame (model space), or null
    return { groups, tris: this.tris, fires: this.fires && this.fires.length ? new Float32Array(this.fires) : null };
  }
}

/** Kinds of live flame (Kit.flame). */
export const FLAME = Object.freeze({ HEARTH: 0, BRAZIER: 1, TORCH: 2 });
