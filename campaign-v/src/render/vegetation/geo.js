// Geometry helpers shared by the vegetation builders (trees, bushes, rocks, grass).
// Everything here is plain three.js BufferGeometry work with no DOM access, so the builders can be unit-tested in node.
import * as THREE from 'three';

/** Small deterministic PRNG (mulberry32) → () => [0,1). Model generation must not depend on Math.random. */
export function prng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    let t = (s = (s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer hash → [0,1). Stable per-entity randomness (tree id, grid cell). */
export function hash1(n, seed = 0) {
  let h = (Math.imul(n | 0, 374761393) + Math.imul(seed | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Accumulates an indexed mesh with the vertex layout every vegetation material understands:
 *   position, normal, uv, color (rgb multiplier: baked ambient occlusion and hue variation) and
 *   aSway (x bend weight in metres of lean at full wind · y flutter weight · z phase 0..1 · w part flag:
 *          0 wood (textured) · 0.25 solid wood (vertex colour only) · 0.5 solid canopy core (vertex colour only) · 1 leaf card).
 */
export class GeoBuilder {
  constructor() {
    this.p = []; this.n = []; this.t = []; this.c = []; this.s = []; this.i = [];
    this.count = 0;
  }
  /** Add a vertex, returns its index. */
  v(x, y, z, nx, ny, nz, u, v, r, g, b, bend = 0, flutter = 0, phase = 0, leaf = 0) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.t.push(u, v); this.c.push(r, g, b); this.s.push(bend, flutter, phase, leaf);
    return this.count++;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  get triangles() { return this.i.length / 3; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.s, 4));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const _t = new THREE.Vector3(), _n = new THREE.Vector3(), _b = new THREE.Vector3(), _a = new THREE.Vector3();

/**
 * Sweep a tapered tube along a polyline. `pts` = [{x,y,z,r}, …] (at least 2).
 * opts: sides, uvScale (metres per V repeat), uRepeat, tint [r,g,b],
 *       radiusFn(i, angle, pt) → multiplier (root flare, gnarls), shade(i, pt) → brightness,
 *       sway(i, pt) → [bend, flutter, phase], cap (close the far end with a fan), w (part flag, see GeoBuilder).
 */
export function addTube(gb, pts, opts) {
  const sides = Math.max(3, opts.sides | 0), tint = opts.tint || [1, 1, 1];
  const uvScale = opts.uvScale || 2, uRep = opts.uRepeat || 1, wFlag = opts.w || 0;
  const rows = [];
  let vAcc = opts.v0 || 0;
  _n.set(0, 0, 0);
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q0 = pts[Math.max(0, i - 1)], q1 = pts[Math.min(pts.length - 1, i + 1)];
    _t.set(q1.x - q0.x, q1.y - q0.y, q1.z - q0.z);
    if (_t.lengthSq() < 1e-10) _t.set(0, 1, 0);
    _t.normalize();
    if (i === 0) {
      // any vector perpendicular to the first tangent starts the frame; parallel transport keeps it twist-free afterwards
      _a.set(Math.abs(_t.y) < 0.9 ? 0 : 1, Math.abs(_t.y) < 0.9 ? 1 : 0, 0);
      _n.crossVectors(_t, _a).normalize();
    } else {
      _n.addScaledVector(_t, -_n.dot(_t));
      if (_n.lengthSq() < 1e-8) { _a.set(1, 0, 0); _n.crossVectors(_t, _a); }
      _n.normalize();
      const dx = p.x - q0.x, dy = p.y - q0.y, dz = p.z - q0.z;
      vAcc += Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    _b.crossVectors(_t, _n);
    const sw = opts.sway ? opts.sway(i, p) : null;
    const sh = opts.shade ? opts.shade(i, p) : 1;
    const row = [];
    for (let j = 0; j <= sides; j++) {
      const ang = (j % sides) / sides * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
      const rr = p.r * (opts.radiusFn ? opts.radiusFn(i, ang, p) : 1);
      const nx = _n.x * ca + _b.x * sa, ny = _n.y * ca + _b.y * sa, nz = _n.z * ca + _b.z * sa;
      row.push(gb.v(p.x + nx * rr, p.y + ny * rr, p.z + nz * rr, nx, ny, nz, (j / sides) * uRep, vAcc / uvScale,
        tint[0] * sh, tint[1] * sh, tint[2] * sh, sw ? sw[0] : 0, sw ? sw[1] : 0, sw ? sw[2] : 0, wFlag));
    }
    rows.push(row);
  }
  for (let i = 0; i < rows.length - 1; i++) {
    const r0 = rows[i], r1 = rows[i + 1];
    for (let j = 0; j < sides; j++) gb.quad(r0[j], r0[j + 1], r1[j + 1], r1[j]);
  }
  if (opts.cap) {
    const p = pts[pts.length - 1], last = rows[rows.length - 1];
    const sw = opts.sway ? opts.sway(pts.length - 1, p) : null, ct = opts.capTint || tint;
    const c = gb.v(p.x + _t.x * p.r * 0.15, p.y + _t.y * p.r * 0.15, p.z + _t.z * p.r * 0.15, _t.x, _t.y, _t.z, 0.5, 0.5, ct[0], ct[1], ct[2], sw ? sw[0] : 0, sw ? sw[1] : 0, sw ? sw[2] : 0, wFlag);
    for (let j = 0; j < sides; j++) gb.tri(last[j], last[j + 1], c);
  }
}

/**
 * A foliage card: a quad centred at (cx,cy,cz) spanned by the unit axes R and U (arrays [x,y,z]) of size w × h.
 * Normals are "bent": they point from `centre` (the crown's core) through each corner, blended toward the sky, so a
 * cloud of cards shades like one soft volume instead of a pile of flat planes.
 * uv = [u0, v0, u1, v1]; col = [r,g,b]; sway = (cornerY) → [bend, flutter]; phase 0..1.
 */
export function addCard(gb, cx, cy, cz, R, U, w, h, uv, centre, col, sway, phase, upBias = 0.35) {
  const hw = w * 0.5, hh = h * 0.5;
  const idx = [];
  for (let k = 0; k < 4; k++) {
    const sx = k === 0 || k === 3 ? -1 : 1, sy = k < 2 ? -1 : 1;
    const x = cx + R[0] * hw * sx + U[0] * hh * sy, y = cy + R[1] * hw * sx + U[1] * hh * sy, z = cz + R[2] * hw * sx + U[2] * hh * sy;
    let nx = x - centre[0], ny = y - centre[1], nz = z - centre[2];
    let l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny = ny / l + upBias; nz /= l;
    l = Math.hypot(nx, ny, nz) || 1;
    const s = sway(y);
    idx.push(gb.v(x, y, z, nx / l, ny / l, nz / l, sx < 0 ? uv[0] : uv[2], sy < 0 ? uv[1] : uv[3], col[0], col[1], col[2], s[0], s[1], phase, 1));
  }
  gb.quad(idx[0], idx[1], idx[2], idx[3]);
}

/** Random unit vector into `out` ([x,y,z]). */
export function randDir(rnd, out) {
  const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(Math.max(0, 1 - z * z));
  out[0] = r * Math.cos(a); out[1] = z; out[2] = r * Math.sin(a);
  return out;
}

/** Orthonormal pair (R, U) perpendicular to the direction n ([x,y,z]); `roll` spins the pair around n. */
export function basisFor(n, roll, R, U) {
  const ax = Math.abs(n[1]) < 0.92 ? 0 : 1, ay = Math.abs(n[1]) < 0.92 ? 1 : 0;
  // R0 = normalize(a × n)
  let rx = ay * n[2] - 0 * n[1], ry = 0 * n[0] - ax * n[2], rz = ax * n[1] - ay * n[0];
  let l = Math.hypot(rx, ry, rz) || 1; rx /= l; ry /= l; rz /= l;
  // U0 = n × R0
  const ux = n[1] * rz - n[2] * ry, uy = n[2] * rx - n[0] * rz, uz = n[0] * ry - n[1] * rx;
  const c = Math.cos(roll), s = Math.sin(roll);
  R[0] = rx * c + ux * s; R[1] = ry * c + uy * s; R[2] = rz * c + uz * s;
  U[0] = ux * c - rx * s; U[1] = uy * c - ry * s; U[2] = uz * c - rz * s;
}

/**
 * A lumpy low-poly ellipsoid (far-LOD canopies, bush cores): `seg` × `rings` lat-long patch with smooth normals.
 * colFn(nx, ny, nz) → [r,g,b]; sway(y) → [bend, flutter]. `lump` (0..0.5) displaces vertices radially for an irregular silhouette.
 */
export function addBlob(gb, cx, cy, cz, rx, ry, rz, seg, rings, rnd, lump, colFn, sway, leaf = 1, phase = 0) {
  const rows = [];
  for (let i = 0; i <= rings; i++) {
    const v = i / rings, phi = v * Math.PI, sp = Math.sin(phi), cp = Math.cos(phi);
    const row = [];
    if (i === 0 || i === rings) {
      const y = cy + cp * ry, c = colFn(0, cp, 0), s = sway(y);
      row.push(gb.v(cx, y, cz, 0, cp, 0, 0.5, v, c[0], c[1], c[2], s[0], s[1], phase, leaf));
    } else {
      for (let j = 0; j < seg; j++) {
        const th = (j + (i % 2) * 0.5) / seg * Math.PI * 2, k = 1 + (rnd() - 0.5) * 2 * lump;
        const nx = Math.cos(th) * sp, nz = Math.sin(th) * sp;
        const x = cx + nx * rx * k, y = cy + cp * ry * (1 + (rnd() - 0.5) * lump), z = cz + nz * rz * k;
        // ellipsoid normal (gradient), not the sphere's
        let ex = nx / rx, ey = cp / ry, ez = nz / rz; const l = Math.hypot(ex, ey, ez) || 1; ex /= l; ey /= l; ez /= l;
        const c = colFn(ex, ey, ez), s = sway(y);
        row.push(gb.v(x, y, z, ex, ey, ez, j / seg, v, c[0], c[1], c[2], s[0], s[1], phase, leaf));
      }
    }
    rows.push(row);
  }
  for (let i = 0; i < rings; i++) {
    const a = rows[i], b = rows[i + 1];
    if (a.length === 1) { for (let j = 0; j < seg; j++) gb.tri(a[0], b[(j + 1) % seg], b[j]); }
    else if (b.length === 1) { for (let j = 0; j < seg; j++) gb.tri(a[j], a[(j + 1) % seg], b[0]); }
    else {
      for (let j = 0; j < seg; j++) {
        const j1 = (j + 1) % seg;
        // rows are offset by half a step on odd rings; pick the diagonal that keeps triangles well shaped
        if (i % 2 === 0) { gb.tri(a[j], a[j1], b[j]); gb.tri(a[j1], b[j1], b[j]); }
        else { gb.tri(a[j], a[j1], b[j1]); gb.tri(a[j], b[j1], b[j]); }
      }
    }
  }
}

/** A pointed crystal shard (hexagonal bipyramid-ish prism) from `base` along unit dir `d`, length len, radius r. Flat shaded by the material. */
export function addShard(gb, base, d, len, r, sides, col, tipCol) {
  const R = [0, 0, 0], U = [0, 0, 0];
  basisFor(d, 0, R, U);
  const waist = 0.32, ring0 = [], ring1 = [];
  for (let j = 0; j < sides; j++) {
    const a = j / sides * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    const nx = R[0] * ca + U[0] * sa, ny = R[1] * ca + U[1] * sa, nz = R[2] * ca + U[2] * sa;
    ring0.push(gb.v(base[0] + nx * r * 0.55, base[1] + ny * r * 0.55, base[2] + nz * r * 0.55, nx, ny, nz, j / sides, 0, col[0], col[1], col[2], 0, 0, 0, 1));
    ring1.push(gb.v(base[0] + d[0] * len * waist + nx * r, base[1] + d[1] * len * waist + ny * r, base[2] + d[2] * len * waist + nz * r, nx, ny, nz, j / sides, 0.4, col[0], col[1], col[2], 0, 0, 0, 1));
  }
  const tip = gb.v(base[0] + d[0] * len, base[1] + d[1] * len, base[2] + d[2] * len, d[0], d[1], d[2], 0.5, 1, tipCol[0], tipCol[1], tipCol[2], 0, 0, 0, 1);
  for (let j = 0; j < sides; j++) {
    const j1 = (j + 1) % sides;
    gb.quad(ring0[j], ring0[j1], ring1[j1], ring1[j]);
    gb.tri(ring1[j], ring1[j1], tip);
  }
}
