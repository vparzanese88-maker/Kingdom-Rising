// Signed-distance sculpting for the colossal god: organic forms (anatomy, hair, armour shells) are described as
// smooth unions of ellipsoids, round cones and rounded boxes, then polygonised once with naive surface nets.
// Vertices are projected onto the true surface and take their normals from the field gradient, so the result
// shades like carved marble instead of a stack of primitives. Skin weights come from the same primitives
// (each one is tagged with the bone it belongs to), so the mesh deforms as one skin.
//
// PURE JS (no three.js) — everything here is typed arrays and numbers.

const STRIDE = 32;
const T_ELL = 0, T_CONE = 1, T_BOX = 2;
/** Distances are only trusted inside this band around the surface (model metres); far values are clamped to it. */
const FAR = 0.12;

/** Orientation of a primitive as a row-major 3×3: o.basis = three (unit, orthogonal) world vectors for local x,y,z — or o.rot Euler angles. */
function orient(o) {
  if (o.basis) { const [a, b, c] = o.basis; return [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]]; }
  if (o.rot) return rotMatrix(o.rot[0], o.rot[1], o.rot[2]);
  return [1, 0, 0, 0, 1, 0, 0, 0, 1];
}

function rotMatrix(rx, ry, rz) {
  // column-major R = Rz * Ry * Rx (intrinsic XYZ), returned as the 9 entries of R (row-major)
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  return [
    cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx,
    sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx,
    -sy, cy * sx, cy * cx,
  ];
}

export class Sculpt {
  /** @param {string[]} boneNames  bones that primitives may be tagged with (index = skeleton bone index) */
  constructor(boneNames = []) {
    this.boneNames = boneNames;
    this.boneIndex = Object.create(null);
    boneNames.forEach((n, i) => { this.boneIndex[n] = i; });
    this.rows = [];
    this.buf = new Float64Array(0);
    this.count = 0;
    /** optional (x,y,z,d) → d applied after the primitives (clipping planes, carved detail) */
    this.post = null;
    this._acc = new Float32Array(Math.max(1, boneNames.length));
  }

  _bone(name) {
    if (name === null || name === undefined) return -1;
    const i = this.boneIndex[name];
    return i === undefined ? -1 : i;
  }

  _push(type, o, bc, br, params) {
    const row = new Float64Array(STRIDE);
    const k = o.k ?? 0.02;
    row[0] = type; row[1] = o.sub ? 1 : 0; row[2] = k;
    row[3] = bc[0]; row[4] = bc[1]; row[5] = bc[2]; row[6] = br;
    for (let i = 0; i < params.length; i++) row[7 + i] = params[i];
    row[25] = o.group ?? 1;
    row[26] = this._bone(o.bone); row[27] = this._bone(o.bone2);
    row[28] = o.fall ?? 0.05; row[29] = o.w ?? 1; row[30] = o.side ?? 0;
    this.rows.push(row);
    this.buf = null;
    return this;
  }

  /** Ellipsoid. o: {bone, k, rot:[rx,ry,rz], sub, group, fall, w} */
  ell(c, r, o = {}) {
    const R = orient(o);
    // world→local is the transpose of R
    const p = [c[0], c[1], c[2], 1 / r[0], 1 / r[1], 1 / r[2], R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8], Math.min(r[0], r[1], r[2])];
    return this._push(T_ELL, o, c, Math.max(r[0], r[1], r[2]), p);
  }

  /** Round cone (capsule with two radii) from a (radius ra) to b (radius rb). o.bone2: skin weight slides from bone to bone2 along the axis. */
  cone(a, b, ra, rb, o = {}) {
    const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
    let l2 = bax * bax + bay * bay + baz * baz;
    if (l2 < 1e-10) l2 = 1e-10;
    let rr = ra - rb;
    // keep the cone valid (one end sphere must not swallow the other)
    const maxRR = Math.sqrt(l2) * 0.98;
    if (rr > maxRR) rr = maxRR; else if (rr < -maxRR) rr = -maxRR;
    const p = [a[0], a[1], a[2], bax, bay, baz, l2, rr, l2 - rr * rr, 1 / l2, ra, ra - rr];
    const bc = [a[0] + bax * 0.5, a[1] + bay * 0.5, a[2] + baz * 0.5];
    return this._push(T_CONE, o, bc, Math.sqrt(l2) * 0.5 + Math.max(ra, rb), p);
  }

  /** Rounded box, half extents h, corner radius o.round. */
  box(c, h, o = {}) {
    const R = orient(o);
    const rd = o.round ?? 0.005;
    const p = [c[0], c[1], c[2], Math.max(1e-5, h[0] - rd), Math.max(1e-5, h[1] - rd), Math.max(1e-5, h[2] - rd), R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8], rd];
    return this._push(T_BOX, o, c, Math.hypot(h[0], h[1], h[2]), p);
  }

  /**
   * Add a primitive on the figure's left (+X) and its mirror image on the right (−X).
   * Bone names are given without suffix: 'thigh' → 'thighL' / 'thighR'. Limb primitives are marked with their side so
   * skin weights do not bleed across the midline (pass side: 0 for torso pieces that should blend freely).
   */
  sym(kind, ...args) {
    const o = args[args.length - 1] || {};
    const head = args.slice(0, -1);
    const side = (suffix, flip) => {
      const oo = { ...o };
      if (o.bone) oo.bone = this.boneIndex[o.bone + suffix] !== undefined ? o.bone + suffix : o.bone;
      if (o.bone2) oo.bone2 = this.boneIndex[o.bone2 + suffix] !== undefined ? o.bone2 + suffix : o.bone2;
      if (flip && o.rot) oo.rot = [o.rot[0], -o.rot[1], -o.rot[2]];
      if (flip && o.basis) oo.basis = o.basis.map(mx);
      if (o.side !== 0) oo.side = flip ? -1 : 1;
      const a = head;
      if (kind === 'ell') this.ell(flip ? mx(a[0]) : a[0], a[1], oo);
      else if (kind === 'box') this.box(flip ? mx(a[0]) : a[0], a[1], oo);
      else this.cone(flip ? mx(a[0]) : a[0], flip ? mx(a[1]) : a[1], a[2], a[3], oo);
    };
    side('L', false); side('R', true);
    return this;
  }

  freeze() {
    if (this.buf) return this;
    const n = this.rows.length;
    this.buf = new Float64Array(n * STRIDE);
    for (let i = 0; i < n; i++) this.buf.set(this.rows[i], i * STRIDE);
    this.count = n;
    this._bucket();
    return this;
  }

  /** Spatial hash of primitives (by padded bounding sphere) so a field query only visits the handful that can matter. */
  _bucket() {
    const b = this.buf, n = this.count, g = 0.07;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    const pad = (o) => b[o + 6] + Math.max(FAR + b[o + 2], b[o + 28]);
    for (let i = 0, o = 0; i < n; i++, o += STRIDE) {
      const R = pad(o);
      for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], b[o + 3 + a] - R); hi[a] = Math.max(hi[a], b[o + 3 + a] + R); }
    }
    if (n === 0) { lo.fill(0); hi.fill(g); }
    const dim = [0, 1, 2].map((a) => Math.max(1, Math.ceil((hi[a] - lo[a]) / g)));
    const cells = dim[0] * dim[1] * dim[2];
    const counts = new Int32Array(cells + 1);
    const visit = (fn) => {
      for (let i = 0, o = 0; i < n; i++, o += STRIDE) {
        const R = pad(o);
        const i0 = Math.max(0, Math.floor((b[o + 3] - R - lo[0]) / g)), i1 = Math.min(dim[0] - 1, Math.floor((b[o + 3] + R - lo[0]) / g));
        const j0 = Math.max(0, Math.floor((b[o + 4] - R - lo[1]) / g)), j1 = Math.min(dim[1] - 1, Math.floor((b[o + 4] + R - lo[1]) / g));
        const k0 = Math.max(0, Math.floor((b[o + 5] - R - lo[2]) / g)), k1 = Math.min(dim[2] - 1, Math.floor((b[o + 5] + R - lo[2]) / g));
        for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let ii = i0; ii <= i1; ii++) {
          // sphere / cell-box rejection keeps the lists short
          const qx = Math.max(lo[0] + ii * g - b[o + 3], 0, b[o + 3] - (lo[0] + (ii + 1) * g));
          const qy = Math.max(lo[1] + j * g - b[o + 4], 0, b[o + 4] - (lo[1] + (j + 1) * g));
          const qz = Math.max(lo[2] + k * g - b[o + 5], 0, b[o + 5] - (lo[2] + (k + 1) * g));
          if (qx * qx + qy * qy + qz * qz > R * R) continue;
          fn(ii + (j + k * dim[1]) * dim[0], o);
        }
      }
    };
    visit((c) => { counts[c + 1]++; });
    for (let c = 0; c < cells; c++) counts[c + 1] += counts[c];
    const list = new Int32Array(counts[cells]);
    const fill = counts.slice(0, cells);
    visit((c, o) => { list[fill[c]++] = o; });   // primitives stay in authoring order inside each cell (blend order matters)
    this._g = { lo, dim, inv: 1 / g, start: counts, list };
  }

  /** Distance to one primitive (offset o into the buffer). */
  _prim(o, x, y, z) {
    const b = this.buf;
    const t = b[o];
    if (t === T_CONE) {
      const pax = x - b[o + 7], pay = y - b[o + 8], paz = z - b[o + 9];
      const bax = b[o + 10], bay = b[o + 11], baz = b[o + 12];
      const l2 = b[o + 13], rr = b[o + 14], a2 = b[o + 15], il2 = b[o + 16];
      const yy = pax * bax + pay * bay + paz * baz;
      const zz = yy - l2;
      const qx = pax * l2 - bax * yy, qy = pay * l2 - bay * yy, qz = paz * l2 - baz * yy;
      const x2 = qx * qx + qy * qy + qz * qz;
      const y2 = yy * yy * l2, z2 = zz * zz * l2;
      const k = (rr > 0 ? 1 : rr < 0 ? -1 : 0) * rr * rr * x2;
      if ((zz > 0 ? 1 : -1) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - b[o + 18];
      if ((yy > 0 ? 1 : -1) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - b[o + 17];
      return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - b[o + 17];
    }
    const dx = x - b[o + 7], dy = y - b[o + 8], dz = z - b[o + 9];
    const lx = b[o + 13] * dx + b[o + 14] * dy + b[o + 15] * dz;
    const ly = b[o + 16] * dx + b[o + 17] * dy + b[o + 18] * dz;
    const lz = b[o + 19] * dx + b[o + 20] * dy + b[o + 21] * dz;
    if (t === T_ELL) {
      const ix = b[o + 10], iy = b[o + 11], iz = b[o + 12];
      const ax = lx * ix, ay = ly * iy, az = lz * iz;
      const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
      const bx = ax * ix, by = ay * iy, bz = az * iz;
      const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
      return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -b[o + 22];
    }
    // rounded box
    const qx = Math.abs(lx) - b[o + 10], qy = Math.abs(ly) - b[o + 11], qz = Math.abs(lz) - b[o + 12];
    const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0, oz = qz > 0 ? qz : 0;
    const inside = Math.min(Math.max(qx, Math.max(qy, qz)), 0);
    return Math.sqrt(ox * ox + oy * oy + oz * oz) + inside - b[o + 22];
  }

  /** The blended field. mask selects primitive groups (bit test). Values beyond ±FAR are not exact. */
  eval(x, y, z, mask = 0xffff) {
    const b = this.buf, G = this._g;
    let d = FAR;
    const gi = Math.floor((x - G.lo[0]) * G.inv), gj = Math.floor((y - G.lo[1]) * G.inv), gk = Math.floor((z - G.lo[2]) * G.inv);
    if (gi >= 0 && gj >= 0 && gk >= 0 && gi < G.dim[0] && gj < G.dim[1] && gk < G.dim[2]) {
      const c = gi + (gj + gk * G.dim[1]) * G.dim[0];
      const list = G.list;
      for (let q = G.start[c], e = G.start[c + 1]; q < e; q++) {
        const o = list[q];
        if ((b[o + 25] & mask) === 0) continue;
        const cx = x - b[o + 3], cy = y - b[o + 4], cz = z - b[o + 5];
        const k = b[o + 2];
        const R = b[o + 6] + FAR + k;
        if (cx * cx + cy * cy + cz * cz > R * R) continue;
        const di = this._prim(o, x, y, z);
        if (b[o + 1] === 0) {
          if (k > 0) { const h = Math.max(k - Math.abs(d - di), 0) / k; d = Math.min(d, di) - h * h * k * 0.25; } else if (di < d) d = di;
        } else {
          const nd = -di;
          if (k > 0) { const h = Math.max(k - Math.abs(d - nd), 0) / k; d = Math.max(d, nd) + h * h * k * 0.25; } else if (nd > d) d = nd;
        }
      }
    }
    if (this.post) d = this.post(x, y, z, d);
    return d;
  }

  /** Bone influences at a surface point → writes up to 4 (index, weight) pairs into outI/outW at offset o4. */
  weights(x, y, z, outI, outW, o4) {
    const b = this.buf, acc = this._acc, G = this._g;
    acc.fill(0);
    let any = false;
    const gi = Math.floor((x - G.lo[0]) * G.inv), gj = Math.floor((y - G.lo[1]) * G.inv), gk = Math.floor((z - G.lo[2]) * G.inv);
    const inside = gi >= 0 && gj >= 0 && gk >= 0 && gi < G.dim[0] && gj < G.dim[1] && gk < G.dim[2];
    const c = inside ? gi + (gj + gk * G.dim[1]) * G.dim[0] : 0;
    for (let q = inside ? G.start[c] : 0, e = inside ? G.start[c + 1] : 0; q < e; q++) {
      const o = G.list[q];
      const ba = b[o + 26];
      if (ba < 0 || b[o + 1] !== 0) continue;
      // limbs never borrow weight from the opposite side of the body (inner thighs, arms against the flanks)
      if (b[o + 30] * x < -0.004) continue;
      const fall = b[o + 28];
      const cx = x - b[o + 3], cy = y - b[o + 4], cz = z - b[o + 5];
      const R = b[o + 6] + fall;
      if (cx * cx + cy * cy + cz * cz > R * R) continue;
      const di = this._prim(o, x, y, z);
      let w = 1 - (di > 0 ? di : 0) / fall;
      if (w <= 0) continue;
      w = w * w * b[o + 29];
      const bb = b[o + 27];
      if (bb >= 0 && b[o] === T_CONE) {
        let t = ((x - b[o + 7]) * b[o + 10] + (y - b[o + 8]) * b[o + 11] + (z - b[o + 9]) * b[o + 12]) * b[o + 16];
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        t = t * t * (3 - 2 * t);
        acc[ba] += w * (1 - t); acc[bb] += w * t;
      } else acc[ba] += w;
      any = true;
    }
    // top four
    let sum = 0;
    for (let s = 0; s < 4; s++) {
      let best = -1, bw = 0;
      if (any) for (let j = 0; j < acc.length; j++) if (acc[j] > bw) { bw = acc[j]; best = j; }
      if (best < 0) { outI[o4 + s] = 0; outW[o4 + s] = 0; } else { outI[o4 + s] = best; outW[o4 + s] = bw; sum += bw; acc[best] = 0; }
    }
    if (sum <= 0) { outI[o4] = 0; outW[o4] = 1; return false; }
    const inv = 1 / sum;
    outW[o4] *= inv; outW[o4 + 1] *= inv; outW[o4 + 2] *= inv; outW[o4 + 3] *= inv;
    return true;
  }

  /** Axis-aligned bounds of the primitives in the mask (expanded by pad). */
  bounds(mask = 0xffff, pad = 0.02) {
    const b = this.buf, n = this.count;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0, o = 0; i < n; i++, o += STRIDE) {
      if ((b[o + 25] & mask) === 0 || b[o + 1] !== 0) continue;
      for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a], b[o + 3 + a] - b[o + 6] - pad);
        hi[a] = Math.max(hi[a], b[o + 3 + a] + b[o + 6] + pad);
      }
    }
    return { min: lo, max: hi };
  }
}

function mx(v) { return [-v[0], v[1], v[2]]; }

/** Evenly spaced grid coordinates covering [lo, hi]. */
export function axis(lo, hi, cell) {
  const n = Math.max(2, Math.ceil((hi - lo) / cell) + 1);
  const a = new Float64Array(n);
  for (let i = 0; i < n; i++) a[i] = lo + i * cell;
  return a;
}

/** Grid coordinates whose spacing follows spacing(coord) — lets a mesh be fine where it matters (a face) and coarse elsewhere. */
export function axisVar(lo, hi, spacing) {
  const a = [lo];
  let x = lo;
  while (x < hi && a.length < 4096) { x += Math.max(1e-4, spacing(x)); a.push(x); }
  return Float64Array.from(a);
}

/**
 * Polygonise a field with naive surface nets on a rectilinear grid (xs × ys × zs, spacing may vary per axis).
 * Sampling is coarse-to-fine: blocks whose corners are all farther from the surface than the block is wide are skipped,
 * so cost follows the surface area, not the volume.
 * @param {(x:number,y:number,z:number)=>number} field   negative inside, roughly a distance
 * @param {(x:number,y:number,z:number)=>number} [normalField]  field the normals are taken from (pass the un-clipped
 *        sculpt when `field` adds cuts, so that separately meshed pieces shade identically where they overlap)
 * @returns {{positions:Float32Array, normals:Float32Array, indices:Uint32Array, vertexCount:number}}
 */
export function polygonise(field, xs, ys, zs, normalField = field) {
  const nx = xs.length, ny = ys.length, nz = zs.length;
  const sxy = nx * ny;
  const vals = new Float32Array(nx * ny * nz).fill(NaN);
  const M = 4;
  const at = (i, j, k) => {
    const p = i + j * nx + k * sxy;
    let v = vals[p];
    if (v !== v) { v = field(xs[i], ys[j], zs[k]); vals[p] = v; }
    return v;
  };
  const skipped = [];
  for (let k0 = 0; k0 < nz - 1; k0 += M) {
    const k1 = Math.min(nz - 1, k0 + M);
    for (let j0 = 0; j0 < ny - 1; j0 += M) {
      const j1 = Math.min(ny - 1, j0 + M);
      for (let i0 = 0; i0 < nx - 1; i0 += M) {
        const i1 = Math.min(nx - 1, i0 + M);
        const a = at(i0, j0, k0), b = at(i1, j0, k0), c = at(i0, j1, k0), d = at(i1, j1, k0);
        const e = at(i0, j0, k1), f = at(i1, j0, k1), g = at(i0, j1, k1), h = at(i1, j1, k1);
        const minAbs = Math.min(Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d), Math.abs(e), Math.abs(f), Math.abs(g), Math.abs(h));
        const diag = Math.hypot(xs[i1] - xs[i0], ys[j1] - ys[j0], zs[k1] - zs[k0]);
        const same = (a < 0) === (b < 0) && (a < 0) === (c < 0) && (a < 0) === (d < 0) && (a < 0) === (e < 0) && (a < 0) === (f < 0) && (a < 0) === (g < 0) && (a < 0) === (h < 0);
        if (same && minAbs > diag * 0.75 && diag * 0.75 < FAR * 0.9) { skipped.push(i0, i1, j0, j1, k0, k1, a); continue; }
        for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) at(i, j, k);
      }
    }
  }
  for (let s = 0; s < skipped.length; s += 7) {
    const v = skipped[s + 6];
    for (let k = skipped[s + 4]; k <= skipped[s + 5]; k++) for (let j = skipped[s + 2]; j <= skipped[s + 3]; j++) {
      const row = j * nx + k * sxy;
      for (let i = skipped[s]; i <= skipped[s + 1]; i++) if (vals[row + i] !== vals[row + i]) vals[row + i] = v;
    }
  }

  const cx = nx - 1, cy = ny - 1, cz = nz - 1;
  const cellVert = new Int32Array(cx * cy * cz).fill(-1);
  const pos = [], size = [];
  const corner = new Float32Array(8);
  // 12 cube edges as corner index pairs; corner bit0 = x, bit1 = y, bit2 = z
  const E = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
    const base = i + j * nx + k * sxy;
    let mask = 0;
    for (let c = 0; c < 8; c++) {
      const v = vals[base + (c & 1) + ((c >> 1) & 1) * nx + ((c >> 2) & 1) * sxy];
      corner[c] = v;
      if (v < 0) mask |= 1 << c;
    }
    if (mask === 0 || mask === 255) continue;
    let ax = 0, ay = 0, az = 0, cnt = 0;
    for (let e = 0; e < 24; e += 2) {
      const a = E[e], b = E[e + 1];
      const va = corner[a], vb = corner[b];
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      ax += (a & 1) + ((b & 1) - (a & 1)) * t;
      ay += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
      az += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
      cnt++;
    }
    const inv = 1 / cnt;
    const dx = xs[i + 1] - xs[i], dy = ys[j + 1] - ys[j], dz = zs[k + 1] - zs[k];
    cellVert[i + j * cx + k * cx * cy] = pos.length / 3;
    pos.push(xs[i] + ax * inv * dx, ys[j] + ay * inv * dy, zs[k] + az * inv * dz);
    size.push(Math.min(dx, dy, dz));
  }

  const idx = [];
  const cv = (i, j, k) => cellVert[i + j * cx + k * cx * cy];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const in0 = vals[i + j * nx + k * sxy] < 0;
    if (i < cx && j > 0 && k > 0 && j < cy && k < cz) {
      if (in0 !== (vals[i + 1 + j * nx + k * sxy] < 0)) quad(cv(i, j - 1, k - 1), cv(i, j, k - 1), cv(i, j, k), cv(i, j - 1, k), !in0);
    }
    if (j < cy && i > 0 && k > 0 && i < cx && k < cz) {
      if (in0 !== (vals[i + (j + 1) * nx + k * sxy] < 0)) quad(cv(i - 1, j, k - 1), cv(i - 1, j, k), cv(i, j, k), cv(i, j, k - 1), !in0);
    }
    if (k < cz && i > 0 && j > 0 && i < cx && j < cy) {
      if (in0 !== (vals[i + j * nx + (k + 1) * sxy] < 0)) quad(cv(i - 1, j - 1, k), cv(i, j - 1, k), cv(i, j, k), cv(i - 1, j, k), !in0);
    }
  }

  // project onto the surface and take gradient normals
  const n = pos.length / 3;
  const positions = new Float32Array(pos);
  const normals = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    const e = size[v] * 0.3, maxStep = size[v] * 0.6;
    let x = positions[v * 3], y = positions[v * 3 + 1], z = positions[v * 3 + 2];
    let gx = 0, gy = 1, gz = 0;
    for (let it = 0; it < 2; it++) {
      // four taps on a tetrahedron give the gradient and (their mean) the value at the centre
      const f = it === 0 ? field : normalField;
      const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e);
      gx = a - b - c + d; gy = -a - b + c + d; gz = -a + b - c + d;
      const gl = Math.hypot(gx, gy, gz);
      if (gl < 1e-9) { gx = 0; gy = 1; gz = 0; break; }
      gx /= gl; gy /= gl; gz /= gl;
      if (it === 0) {
        // |∇f| ≈ gl / 4e ; Newton step along the normal, clamped so thin features cannot fling a vertex away
        let step = ((a + b + c + d) * 0.25) / (gl / (4 * e));
        if (step > maxStep) step = maxStep; else if (step < -maxStep) step = -maxStep;
        x -= gx * step; y -= gy * step; z -= gz * step;
      }
    }
    positions[v * 3] = x; positions[v * 3 + 1] = y; positions[v * 3 + 2] = z;
    normals[v * 3] = gx; normals[v * 3 + 1] = gy; normals[v * 3 + 2] = gz;
  }
  // make every triangle face the way the field says is outside
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fx * (normals[a] + normals[b] + normals[c]) + fy * (normals[a + 1] + normals[b + 1] + normals[c + 1]) + fz * (normals[a + 2] + normals[b + 2] + normals[c + 2]) < 0) {
      const tmp = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = tmp;
    }
  }
  return { positions, normals, indices: new Uint32Array(idx), vertexCount: n };
}

/**
 * Clean a polygonised mesh in place: drop the triangles `keep(cx, cy, cz)` rejects (tested at the centroid), then every
 * connected piece of fewer than `minTris` triangles — the loose chips a surface net leaves where a sculpted feature is
 * thinner than its cells (they read as flakes of marble floating off hair, lips and armour).
 * @param {{positions:Float32Array, indices:Uint32Array, vertexCount:number}} m
 * @param {number} minTris  @param {((x:number,y:number,z:number)=>boolean)|null} [keep]
 * @returns m (indices replaced)
 */
export function pruneMesh(m, minTris, keep = null) {
  const P = m.positions, I = m.indices, nT = I.length / 3;
  const alive = new Uint8Array(nT).fill(1);
  if (keep) for (let t = 0; t < nT; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    if (!keep((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3)) alive[t] = 0;
  }
  // union-find over vertices joined by the surviving triangles
  const parent = new Int32Array(m.vertexCount);
  for (let v = 0; v < parent.length; v++) parent[v] = v;
  const find = (v) => { while (parent[v] !== v) { parent[v] = parent[parent[v]]; v = parent[v]; } return v; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  for (let t = 0; t < nT; t++) if (alive[t]) { join(I[t * 3], I[t * 3 + 1]); join(I[t * 3], I[t * 3 + 2]); }
  const size = new Int32Array(m.vertexCount);
  for (let t = 0; t < nT; t++) if (alive[t]) size[find(I[t * 3])]++;
  let n = 0;
  for (let t = 0; t < nT; t++) if (alive[t] && size[find(I[t * 3])] >= minTris) n++;
  const out = new Uint32Array(n * 3);
  let o = 0;
  for (let t = 0; t < nT; t++) if (alive[t] && size[find(I[t * 3])] >= minTris) { out[o++] = I[t * 3]; out[o++] = I[t * 3 + 1]; out[o++] = I[t * 3 + 2]; }
  m.indices = out;
  return m;
}

/** Skin attributes (4 influences) for a polygonised mesh, from the sculpt's bone tags. */
export function skinFromSculpt(sculpt, positions) {
  const n = positions.length / 3;
  const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) sculpt.weights(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2], skinIndex, skinWeight, v * 4);
  return { skinIndex, skinWeight };
}

/** Value noise in 3D (deterministic, cheap) for carved surface detail: returns 0..1. */
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const h = (a, b, c) => {
    let n = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(h(xi, yi, zi), h(xi + 1, yi, zi), u), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
    l(l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v),
    w,
  );
}
