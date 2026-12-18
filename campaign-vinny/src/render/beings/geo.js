// Procedural geometry toolkit for every being: a small mesh builder whose main tool is the LOFT — a tube swept
// along a path with an asymmetric super-elliptic cross-section, per-vertex colour and (optionally) skin weights.
// Bodies, limbs, heads, necks, tails, garments and tools are all lofts with hand-tuned station tables.
import * as THREE from 'three';

const _col = new THREE.Color();
/** sRGB hex / css colour → linear [r,g,b] (what vertex colours and instance colours expect). */
export function lin(c) { _col.set(c); return [_col.r, _col.g, _col.b]; }
/** Mix two linear colour triples. */
export function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
export function scale3(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }

/** Deterministic 0..1 hash of two numbers (for colour mottling). */
export function hash2f(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
/** Smooth value noise 0..1 over (x,y). */
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2f(xi, yi), b = hash2f(xi + 1, yi), c = hash2f(xi, yi + 1), d = hash2f(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/**
 * Resample rows of numbers to n rows with a cubic Hermite through them. The first `dims` columns are treated as a
 * position and the curve is parameterised by its chord length. Returns {rows, t} with t ∈ [0,1] per output row.
 */
export function resample(src, n, dims = 3) {
  const m = src.length, cols = src[0].length;
  const s = [0];
  for (let i = 1; i < m; i++) {
    let d = 0;
    for (let k = 0; k < dims; k++) { const e = src[i][k] - src[i - 1][k]; d += e * e; }
    s.push(s[i - 1] + Math.max(1e-6, Math.sqrt(d)));
  }
  const total = s[m - 1];
  const tan = [];
  for (let i = 0; i < m; i++) {
    const row = new Array(cols);
    for (let k = 0; k < cols; k++) {
      const d0 = i > 0 ? (src[i][k] - src[i - 1][k]) / (s[i] - s[i - 1]) : null;
      const d1 = i < m - 1 ? (src[i + 1][k] - src[i][k]) / (s[i + 1] - s[i]) : null;
      row[k] = d0 === null ? d1 : d1 === null ? d0 : (d0 * d1 <= 0 && k >= dims ? 0 : (d0 + d1) * 0.5);
    }
    tan.push(row);
  }
  const rows = [], ts = [];
  let seg = 0;
  for (let j = 0; j < n; j++) {
    const t = n === 1 ? 0 : j / (n - 1), sp = t * total;
    while (seg < m - 2 && sp > s[seg + 1]) seg++;
    const h = s[seg + 1] - s[seg], x = Math.min(1, Math.max(0, (sp - s[seg]) / h));
    const x2 = x * x, x3 = x2 * x;
    const h00 = 2 * x3 - 3 * x2 + 1, h10 = x3 - 2 * x2 + x, h01 = -2 * x3 + 3 * x2, h11 = x3 - x2;
    const row = new Array(cols);
    for (let k = 0; k < cols; k++) row[k] = h00 * src[seg][k] + h10 * h * tan[seg][k] + h01 * src[seg + 1][k] + h11 * h * tan[seg + 1][k];
    rows.push(row); ts.push(t);
  }
  return { rows, t: ts, length: total };
}

const spow = (v, p) => (v < 0 ? -Math.pow(-v, p) : Math.pow(v, p));
const _rgb = [1, 1, 1];
const _skin = [0, 0, 0];

export class Geo {
  /** @param {boolean} [skinned] also record skinIndex / skinWeight (two influences per vertex) */
  constructor(skinned = false) {
    this.skinned = skinned;
    this.p = []; this.c = []; this.uv = []; this.idx = []; this.si = []; this.sw = [];
    /** bone index given to vertices added without explicit weights */
    this.bone = 0;
  }
  get count() { return this.p.length / 3; }

  vert(x, y, z, r, g, b, u, v, b0, b1, w) {
    this.p.push(x, y, z); this.c.push(r, g, b); this.uv.push(u, v);
    if (this.skinned) {
      const a = b0 === undefined ? this.bone : b0, bb = b1 === undefined ? a : b1, ww = w || 0;
      this.si.push(a, bb, 0, 0); this.sw.push(1 - ww, ww, 0, 0);
    }
    return this.p.length / 3 - 1;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }

  /**
   * Sweep a tube. rows: [x, y, z, ru, rp, rn] — centre, half-width along the frame's u axis, and the radii toward +v
   * ("dorsal") and −v ("ventral"). The frame is u = hint made perpendicular to the path tangent T, v = T × u; for a path in
   * the sagittal plane with the default hint (+X) this gives v = up for a body running +Z, forward for a limb running
   * down, and backward for a torso running up.
   * o: { n (resample to n rings; omit to use rows as given), seg (radial segments), e (super-ellipse exponent, 2 = ellipse;
   *      number or fn(t)), col ([r,g,b] or fn(t, s, out, a, ring) with s = 0 dorsal … 1 ventral, a = 0..1 around),
   *      hint [x,y,z], capS, capE (close the ends), weights fn(t, out) → out = [boneA, boneB, weightOfB], vScale, uRepeat,
   *      rmod fn(a, t) → radius multiplier (pleats, fluting), skewY fn(t) → shear: y += skew · (offset along u),
   *      vweights fn(t, a, s, out) → per-vertex skin weights (after weights; a cap's centre gets s = 0.5),
   *      arc [a0, a1] → only that part of the way round (0 = dorsal, 0.25 = +u side; an open sheet) }
   */
  loft(rows, o = {}) {
    const seg = o.seg || 8;
    let ts;
    if (o.n) { const r = resample(rows, o.n, 3); rows = r.rows; ts = r.t; } else { ts = rows.map((_, i) => (rows.length === 1 ? 0 : i / (rows.length - 1))); }
    const n = rows.length, hint = o.hint || [1, 0, 0];
    const col = o.col || [1, 1, 1], colFn = typeof col === 'function' ? col : null;
    const eFn = typeof o.e === 'function' ? o.e : null, e0 = typeof o.e === 'number' ? o.e : 2;
    const vScale = o.vScale || 1, uRep = o.uRepeat || 1;
    // o.arc = [a0, a1]: sweep only that part of the way round (an open sheet, seg + 1 vertices per ring)
    const arc = o.arc || null, ring = arc ? seg + 1 : seg;
    const base = this.count;
    let vLen = 0;
    for (let i = 0; i < n; i++) {
      const r = rows[i], a0 = rows[Math.max(0, i - 1)], a1 = rows[Math.min(n - 1, i + 1)];
      let tx = a1[0] - a0[0], ty = a1[1] - a0[1], tz = a1[2] - a0[2];
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      // u = hint ⟂ T
      let hx = hint[0], hy = hint[1], hz = hint[2];
      let d = hx * tx + hy * ty + hz * tz;
      let ux = hx - d * tx, uy = hy - d * ty, uz = hz - d * tz, ul = Math.hypot(ux, uy, uz);
      if (ul < 1e-4) { hx = 0; hy = 0; hz = 1; d = tz; ux = -d * tx; uy = -d * ty; uz = 1 - d * tz; ul = Math.hypot(ux, uy, uz) || 1; }
      ux /= ul; uy /= ul; uz /= ul;
      const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
      // v runs along the surface: o.vArc counts the change of girth too, so where a body closes in on its end (a rump, a
      // chest) the texture keeps its density instead of being dragged out into stripes across the closing rings
      if (i > 0) {
        const p = rows[i - 1], dc = Math.hypot(r[0] - p[0], r[1] - p[1], r[2] - p[2]);
        vLen += o.vArc ? Math.hypot(dc, (r[3] + r[4] + r[5] - p[3] - p[4] - p[5]) / 3) : dc;
      }
      const t = ts[i], ex = 2 / (eFn ? eFn(t) : e0);
      if (o.weights) o.weights(t, _skin);
      for (let k = 0; k < ring; k++) {
        let a = arc ? arc[0] + (arc[1] - arc[0]) * (k / seg) : k / seg;
        const th = a * Math.PI * 2;
        if (arc) a -= Math.floor(a);
        const cs = Math.cos(th), sn = Math.sin(th);
        const rm = o.rmod ? o.rmod(a, t) : 1;
        const pu = r[3] * rm * (ex === 1 ? sn : spow(sn, ex));
        const pv = (cs >= 0 ? r[4] : r[5]) * rm * (ex === 1 ? cs : spow(cs, ex));
        const sk = o.skewY ? o.skewY(t) * pu : 0;
        const s = 1 - Math.abs(2 * a - 1);
        let cr, cg, cb;
        if (colFn) { colFn(t, s, _rgb, a, i); cr = _rgb[0]; cg = _rgb[1]; cb = _rgb[2]; } else { cr = col[0]; cg = col[1]; cb = col[2]; }
        if (o.vweights) o.vweights(t, a, s, _skin);
        if (o.weights || o.vweights) this.vert(r[0] + ux * pu + vx * pv, r[1] + uy * pu + vy * pv + sk, r[2] + uz * pu + vz * pv, cr, cg, cb, s * uRep, vLen * vScale, _skin[0], _skin[1], _skin[2]);
        else this.vert(r[0] + ux * pu + vx * pv, r[1] + uy * pu + vy * pv + sk, r[2] + uz * pu + vz * pv, cr, cg, cb, s * uRep, vLen * vScale);
      }
    }
    for (let i = 0; i < n - 1; i++) {
      for (let k = 0; k < seg; k++) {
        const a = base + i * ring + k, b = base + i * ring + (k + 1) % ring, c = a + ring, d = b + ring;
        this.idx.push(a, c, b, b, c, d);
      }
    }
    const cap = (ri, flip) => {
      const r = rows[ri], first = base + ri * ring;
      const k0 = (first) * 3;
      if (o.weights) o.weights(ts[ri], _skin);
      if (o.vweights) o.vweights(ts[ri], 0, 0.5, _skin);
      const ci = o.weights || o.vweights
        ? this.vert(r[0], r[1], r[2], this.c[k0], this.c[k0 + 1], this.c[k0 + 2], 0.5, this.uv[first * 2 + 1], _skin[0], _skin[1], _skin[2])
        : this.vert(r[0], r[1], r[2], this.c[k0], this.c[k0 + 1], this.c[k0 + 2], 0.5, this.uv[first * 2 + 1]);
      for (let k = 0; k < seg; k++) {
        const a = first + k, b = first + (k + 1) % ring;
        if (flip) this.idx.push(ci, a, b); else this.idx.push(ci, b, a);
      }
    };
    if (o.capS) cap(0, true);
    if (o.capE) cap(n - 1, false);
    return this;
  }

  /** Loft in the sagittal plane. stations: [y, z, halfWidth, rDorsal, rVentral]; o.x = lateral offset; other options as loft(). */
  sag(st, o = {}) {
    const x = o.x || 0;
    return this.loft(st.map((s) => [x, s[0], s[1], s[2], s[3], s[4] === undefined ? s[3] : s[4]]), o);
  }

  /** Straight tapered cylinder from a to b (closed). */
  cyl(a, b, r0, r1, col, o = {}) {
    return this.loft([[a[0], a[1], a[2], r0, r0, r0], [b[0], b[1], b[2], r1, r1, r1]], { seg: o.seg || 6, col, capS: o.capS !== false, capE: o.capE !== false, hint: o.hint, weights: o.weights });
  }

  /** Ellipsoid centred at c with radii r = [rx, ry, rz] (poles along Y). */
  ball(c, r, col, o = {}) {
    const rings = o.rings || 6, rows = [];
    for (let i = 0; i <= rings; i++) {
      const a = (i / rings) * Math.PI, sn = Math.max(0.02, Math.sin(a));
      rows.push([c[0], c[1] - Math.cos(a) * r[1], c[2], r[0] * sn, r[2] * sn, r[2] * sn]);
    }
    return this.loft(rows, { seg: o.seg || 8, col, capS: true, capE: true, weights: o.weights });
  }

  /** Merge a three.js geometry, transformed by a Matrix4, with one colour (or keep a fn(x,y,z,out) colour). */
  add(g, matrix, col, o = {}) {
    const pos = g.attributes.position, uv = g.attributes.uv, index = g.index;
    const base = this.count, v = new THREE.Vector3();
    const fn = typeof col === 'function' ? col : null;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i); if (matrix) v.applyMatrix4(matrix);
      let r, gg, b;
      if (fn) { fn(v.x, v.y, v.z, _rgb); r = _rgb[0]; gg = _rgb[1]; b = _rgb[2]; } else { r = col[0]; gg = col[1]; b = col[2]; }
      this.vert(v.x, v.y, v.z, r, gg, b, uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0, o.bone, o.bone, 0);
    }
    const flip = matrix ? matrix.determinant() < 0 : false;
    const cnt = index ? index.count : pos.count;
    for (let i = 0; i < cnt; i += 3) {
      const a = base + (index ? index.getX(i) : i), b = base + (index ? index.getX(i + 1) : i + 1), c = base + (index ? index.getX(i + 2) : i + 2);
      if (flip) this.idx.push(a, c, b); else this.idx.push(a, b, c);
    }
    g.dispose();
    return this;
  }

  /** Axis-aligned box centred at c with full sizes s. */
  box(c, s, col, o = {}) {
    const m = new THREE.Matrix4();
    if (o.rot) m.makeRotationFromEuler(new THREE.Euler(o.rot[0], o.rot[1], o.rot[2]));
    m.setPosition(c[0], c[1], c[2]);
    return this.add(new THREE.BoxGeometry(s[0], s[1], s[2]), m, col, o);
  }

  /**
   * A flat, slightly cambered blade (feather, leaf, lock of hair, fin) made of a two-column strip.
   * base: root point; dir: unit direction of the shaft; side: unit vector across the blade; len; width fn(t)→half width;
   * o: { n segments, col fn(t, side(-1|0|1), out) or [r,g,b], camber (ridge height as a fraction of width), bend (droop along −normal),
   *      weights fn(t,out) }.  Render with a double-sided material.
   */
  blade(base, dir, side, len, width, o = {}) {
    const n = o.n || 4, camber = o.camber === undefined ? 0.18 : o.camber, bend = o.bend || 0;
    const nx = dir[1] * side[2] - dir[2] * side[1], ny = dir[2] * side[0] - dir[0] * side[2], nz = dir[0] * side[1] - dir[1] * side[0];
    const col = o.col || [1, 1, 1], colFn = typeof col === 'function' ? col : null;
    const start = this.count;
    for (let i = 0; i <= n; i++) {
      const t = i / n, w = Math.max(0, width(t)), l = len * t, drop = -bend * len * t * t;
      const cx = base[0] + dir[0] * l + nx * drop, cy = base[1] + dir[1] * l + ny * drop, cz = base[2] + dir[2] * l + nz * drop;
      if (o.weights) o.weights(t, _skin);
      for (let k = -1; k <= 1; k++) {
        const ridge = k === 0 ? camber * w : 0;
        let r, g, b;
        if (colFn) { colFn(t, k, _rgb); r = _rgb[0]; g = _rgb[1]; b = _rgb[2]; } else { r = col[0]; g = col[1]; b = col[2]; }
        const x = cx + side[0] * w * k + nx * ridge, y = cy + side[1] * w * k + ny * ridge, z = cz + side[2] * w * k + nz * ridge;
        if (o.weights) this.vert(x, y, z, r, g, b, 0.5 + k * 0.5, t, _skin[0], _skin[1], _skin[2]); else this.vert(x, y, z, r, g, b, 0.5 + k * 0.5, t);
      }
    }
    for (let i = 0; i < n; i++) {
      const a = start + i * 3;
      this.idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4);
    }
    return this;
  }

  /** Append another builder's contents (optionally translated). */
  merge(other, dx = 0, dy = 0, dz = 0) {
    const base = this.count;
    for (let i = 0; i < other.p.length; i += 3) this.p.push(other.p[i] + dx, other.p[i + 1] + dy, other.p[i + 2] + dz);
    for (const v of other.c) this.c.push(v);
    for (const v of other.uv) this.uv.push(v);
    for (const v of other.idx) this.idx.push(v + base);
    if (this.skinned) { for (const v of other.si) this.si.push(v); for (const v of other.sw) this.sw.push(v); }
    return this;
  }

  /** Multiply every vertex colour by a factor that depends on height: k = lo at y0 → hi at y1 (cheap baked ambient occlusion). */
  shadeY(y0, y1, lo, hi = 1) {
    for (let i = 0; i < this.p.length; i += 3) {
      const t = Math.min(1, Math.max(0, (this.p[i + 1] - y0) / (y1 - y0))), k = lo + (hi - lo) * t;
      this.c[i] *= k; this.c[i + 1] *= k; this.c[i + 2] *= k;
    }
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    if (this.skinned) {
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    }
    g.computeVertexNormals();
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
