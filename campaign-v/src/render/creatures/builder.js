// RigBuilder — procedural skinned-mesh modelling kit for the mythological creatures.
//
// A creature is modelled once per type (and per detail level) as ONE BufferGeometry with material groups ("slots")
// plus a bone list. Every vertex is bound to at most two bones, so a whole beast is one SkinnedMesh / a couple of
// draw calls and is animated only by rotating bones. All rest orientations are identity: bones are plain
// model-space offsets, which keeps the animation code readable (rot.x pitch, rot.y yaw, rot.z roll in model axes).
//
// Model space: metres, +Y up, the creature faces +Z, its LEFT side is +X. Sided bones end in "L"/"R";
// rb.sym(fn) runs fn twice, the second time mirrored in X with L→R bone names swapped.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const _c = new THREE.Color();
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();

// ── deterministic noise (build-time only) ────────────────────────────────────────────────────────
function hash3(x, y, z) {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return h - Math.floor(h);
}
function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let xf = x - xi, yf = y - yi, zf = z - zi;
  xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf); zf = zf * zf * (3 - 2 * zf);
  const a = hash3(xi, yi, zi), b = hash3(xi + 1, yi, zi), c = hash3(xi, yi + 1, zi), d = hash3(xi + 1, yi + 1, zi);
  const e = hash3(xi, yi, zi + 1), f = hash3(xi + 1, yi, zi + 1), g = hash3(xi, yi + 1, zi + 1), h = hash3(xi + 1, yi + 1, zi + 1);
  const l0 = a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  const l1 = e + (f - e) * xf + (g - e) * yf + (e - f - g + h) * xf * yf;
  return l0 + (l1 - l0) * zf;
}
export function fbm3(x, y, z, oct = 3) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise3(x, y, z); n += a; a *= 0.5; x = x * 2.03 + 11.7; y = y * 2.03 + 5.3; z = z * 2.03 + 3.1; }
  return s / n;
}
/** Small seeded PRNG for build-time scatter (feathers, leaves, cracks). */
export function prng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/** Terse ring constructor for tubes: R(x, y, z, rx, ry?, bone?, col?, alpha?). */
export const R = (x, y, z, rx, ry, bone, col, a) => ({ x, y, z, rx, ry: ry === undefined || ry === null ? rx : ry, bone, col, a });

function toLinear(col, out) {
  if (col === undefined || col === null) return out.setRGB(1, 1, 1);
  if (col.isColor) return out.copy(col);
  if (Array.isArray(col)) return out.setRGB(col[0], col[1], col[2]);
  return out.set(col);
}

class Part {
  constructor() { this.P = []; this.T = []; this.A = []; this.UV = []; this.SK = []; this.I = []; this.C = null; this.N = null; }
  v(x, y, z, t, a, u, v, b0, b1, w1) {
    this.P.push(x, y, z); this.T.push(t); this.A.push(a); this.UV.push(u, v); this.SK.push(b0, b1, w1);
    return this.P.length / 3 - 1;
  }
  tri(a, b, c) { this.I.push(a, b, c); }
  /** Area-weighted smooth normals. `weld` pairs [[a,b],…] share a normal (UV seams). */
  normals(weld) {
    const P = this.P, I = this.I, n = P.length, N = new Float32Array(n);
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      N[a] += nx; N[a + 1] += ny; N[a + 2] += nz; N[b] += nx; N[b + 1] += ny; N[b + 2] += nz; N[c] += nx; N[c + 1] += ny; N[c + 2] += nz;
    }
    if (weld) for (const [a, b] of weld) {
      for (let k = 0; k < 3; k++) { const s = N[a * 3 + k] + N[b * 3 + k]; N[a * 3 + k] = s; N[b * 3 + k] = s; }
    }
    for (let i = 0; i < n; i += 3) {
      const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
      N[i] /= l; N[i + 1] /= l; N[i + 2] /= l;
    }
    this.N = N;
  }
}

export class RigBuilder {
  /** @param {number} detail 0.6 (low quality) … 1.3 (ultra): scales radial/axial tessellation. */
  constructor(detail = 1) {
    this.detail = detail;
    this.bones = [];
    this.index = Object.create(null);
    this.slots = new Map();
    this.uvScale = 1;        // texture repeats per metre
    this.sizeSeg = false;    // opt-in: big tubes and balls get more segments (seg × clamp(sqrt(maxR / 1.5 m), 1, 2))
    this._flip = false;
    this._stack = [];
    this._mat = null;
  }

  // ── bones ───────────────────────────────────────────────────────────────────────────────────────
  /** Declare a bone at a MODEL-SPACE rest position. parent: name or null. order: Euler order for the animator. */
  bone(name, parent, x, y, z, order) {
    if (name in this.index) throw new Error('duplicate bone ' + name);
    const pi = parent === null || parent === undefined ? -1 : this.bi(parent, true);
    this.index[name] = this.bones.length;
    this.bones.push({ name, parent: pi, x, y, z, order: order || 'XYZ' });
    return this.bones.length - 1;
  }
  /** Declare a bone on both sides: name + 'L' at (x,y,z) and name + 'R' at (−x,y,z). Sided parents are mirrored. */
  bone2(name, parent, x, y, z, order) {
    const sided = /[LR]$/.test(parent) && (parent.slice(0, -1) + 'R') in this.index;
    this.bone(name + 'L', parent, x, y, z, order);
    this.bone(name + 'R', sided ? parent.slice(0, -1) + 'R' : parent, -x, y, z, order);
  }
  /** A chain of n bones name0..name(n-1) from point a to point b (evenly spaced), parented in sequence. */
  chain(name, parent, a, b, n, order) {
    const names = [];
    for (let i = 0; i < n; i++) {
      const t = i / n, nm = name + i;
      this.bone(nm, i === 0 ? parent : name + (i - 1), lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), order);
      names.push(nm);
    }
    return names;
  }
  /** Transform a local point by the current at() stack (and mirror) → model-space [x,y,z]. */
  pt(x, y, z) {
    if (this._mat) { _p.set(x, y, z).applyMatrix4(this._mat); x = _p.x; y = _p.y; z = _p.z; }
    return [this._flip ? -x : x, y, z];
  }
  /** Declare a bone at a LOCAL point of the current at()/sym() context. Sided names (…L) are mirrored to …R inside sym(). */
  boneAt(name, parent, x, y, z, order) {
    const p = this.pt(x, y, z);
    const sw = (n) => (this._flip && /L$/.test(n) ? n.slice(0, -1) + 'R' : n);
    const par = parent && this._flip && (sw(parent) in this.index) ? sw(parent) : parent;
    return this.bone(sw(name), par, p[0], p[1], p[2], order);
  }
  bi(name, raw) {
    if (typeof name === 'number') return name;
    if (!raw && this._flip && /[LR]$/.test(name)) {
      const other = name.slice(0, -1) + (name.endsWith('L') ? 'R' : 'L');
      if (other in this.index) name = other;
    }
    const i = this.index[name];
    if (i === undefined) throw new Error('unknown bone ' + name);
    return i;
  }
  /** Rest position of a bone (model space) → [x,y,z]. */
  bp(name) { const b = this.bones[this.bi(name, true)]; return [b.x, b.y, b.z]; }
  /** Size factor for segment counts (rb.sizeSeg): 1 for parts up to 1.5 m radius, up to 2 for big ones. */
  _sizeK(rings, r) {
    if (!this.sizeSeg) return 1;
    let m = r || 0;
    if (rings) for (const q of rings) m = Math.max(m, q.rx, q.ry === undefined || q.ry === null ? q.rx : q.ry);
    return clamp(Math.sqrt(m / 1.5), 1, 2);
  }
  _skin(spec) {
    if (Array.isArray(spec)) return [this.bi(spec[0]), this.bi(spec[1]), spec[2]];
    const i = this.bi(spec); return [i, i, 0];
  }

  // ── transform stack / mirroring ─────────────────────────────────────────────────────────────────
  /** Run fn with an extra local transform (position, XYZ euler, scale) applied to everything it models. */
  at(pos, rot, scl, fn) {
    if (typeof scl === 'function') { fn = scl; scl = 1; }
    if (typeof rot === 'function') { fn = rot; rot = null; scl = 1; }
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(pos[0], pos[1], pos[2]),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0)),
      typeof scl === 'number' ? new THREE.Vector3(scl, scl, scl) : new THREE.Vector3(scl[0], scl[1], scl[2]));
    this._stack.push(this._mat);
    this._mat = this._mat ? this._mat.clone().multiply(m) : m;
    try { fn(); } finally { this._mat = this._stack.pop(); }
  }
  /** Model the left side in fn; it is run again mirrored for the right side. fn receives side = +1 / −1. */
  sym(fn) { fn(1); this._flip = true; try { fn(-1); } finally { this._flip = false; } }
  /** Run fn mirrored only (right side). */
  mirrored(fn) { const f = this._flip; this._flip = !f; try { fn(); } finally { this._flip = f; } }

  slot(name) {
    let s = this.slots.get(name);
    if (!s) { s = { name, pos: [], nor: [], col: [], uv: [], si: [], sw: [], idx: [] }; this.slots.set(name, s); }
    return s;
  }

  // ── commit a part into a slot ───────────────────────────────────────────────────────────────────
  _commit(slotName, part, o, weld) {
    const slot = this.slot(slotName);
    // local placement (o.at / o.rot / o.scl) then the transform stack
    let M = null;
    if (o.at || o.rot || o.scl !== undefined) {
      _e.set(o.rot ? o.rot[0] : 0, o.rot ? o.rot[1] : 0, o.rot ? o.rot[2] : 0, o.order || 'XYZ');
      const sc = o.scl === undefined ? 1 : o.scl;
      if (typeof sc === 'number') _s.set(sc, sc, sc); else _s.set(sc[0], sc[1], sc[2]);
      M = new THREE.Matrix4().compose(_p.set(o.at ? o.at[0] : 0, o.at ? o.at[1] : 0, o.at ? o.at[2] : 0), _q.setFromEuler(_e), _s);
    }
    if (this._mat) M = M ? this._mat.clone().multiply(M) : this._mat;
    const P = part.P, nV = P.length / 3;
    if (M) {
      const v = new THREE.Vector3();
      for (let i = 0; i < nV; i++) { v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(M); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; }
      if (M.determinant() < 0) for (let i = 0; i < part.I.length; i += 3) { const t = part.I[i + 1]; part.I[i + 1] = part.I[i + 2]; part.I[i + 2] = t; }
    }
    part.normals(weld);
    // organic surface noise: push vertices along their normals
    if (o.noise) {
      const f = o.noiseFreq || 1, amp = o.noise, N = part.N, seed = o.seed || 0;
      for (let i = 0; i < nV; i++) {
        const d = (fbm3(P[i * 3] * f + seed, P[i * 3 + 1] * f, P[i * 3 + 2] * f, o.noiseOct || 3) - 0.5) * 2 * amp;
        P[i * 3] += N[i * 3] * d; P[i * 3 + 1] += N[i * 3 + 1] * d; P[i * 3 + 2] += N[i * 3 + 2] * d;
      }
      if (weld) for (const [a, b] of weld) for (let k = 0; k < 3; k++) P[b * 3 + k] = P[a * 3 + k];
      part.normals(weld);
    }
    let I = part.I, N = part.N, T = part.T, A = part.A, UV = part.UV, SK = part.SK, PP = P;
    if (o.facet) { // de-index → one flat normal per triangle (rock, crystal, plate armour)
      const nP = [], nN = [], nT = [], nA = [], nUV = [], nSK = [], nI = [], nC = part.C ? [] : null;
      for (let i = 0; i < I.length; i += 3) {
        const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
        const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        for (let k = 0; k < 3; k++) {
          const vi = I[i + k];
          nP.push(P[vi * 3], P[vi * 3 + 1], P[vi * 3 + 2]); nN.push(nx, ny, nz); nT.push(T[vi]); nA.push(A[vi]);
          nUV.push(UV[vi * 2], UV[vi * 2 + 1]); nSK.push(SK[vi * 3], SK[vi * 3 + 1], SK[vi * 3 + 2]); nI.push(i + k);
          if (nC) nC.push(part.C[vi * 4], part.C[vi * 4 + 1], part.C[vi * 4 + 2], part.C[vi * 4 + 3]);
        }
      }
      if (nC) part.C = nC;
      PP = nP; N = nN; T = nT; A = nA; UV = nUV; SK = nSK; I = nI;
    }
    const base = slot.pos.length / 3, flip = this._flip, n2 = PP.length / 3;
    const info = { t: 0, a: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, i: 0 };
    const colFn = o.colFn;
    const preC = part.C;
    for (let i = 0; i < n2; i++) {
      let x = PP[i * 3], y = PP[i * 3 + 1], z = PP[i * 3 + 2], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
      let alpha = 1;
      if (preC) { _c.setRGB(preC[i * 4], preC[i * 4 + 1], preC[i * 4 + 2]); alpha = preC[i * 4 + 3]; } else toLinear(o.col, _c);
      if (colFn) {
        info.t = T[i]; info.a = A[i]; info.x = x; info.y = y; info.z = z; info.nx = nx; info.ny = ny; info.nz = nz; info.i = i;
        const r = colFn(_c, info);
        if (typeof r === 'number') alpha *= r;
      }
      if (o.alpha !== undefined) alpha *= o.alpha;
      if (flip) { x = -x; nx = -nx; }
      slot.pos.push(x, y, z); slot.nor.push(nx, ny, nz);
      slot.col.push(Math.max(0, _c.r), Math.max(0, _c.g), Math.max(0, _c.b), alpha);
      slot.uv.push(UV[i * 2], UV[i * 2 + 1]);
      const w1 = SK[i * 3 + 2];
      slot.si.push(SK[i * 3], SK[i * 3 + 1], 0, 0); slot.sw.push(1 - w1, w1, 0, 0);
    }
    for (let i = 0; i < I.length; i += 3) {
      if (flip) slot.idx.push(base + I[i], base + I[i + 2], base + I[i + 1]);
      else slot.idx.push(base + I[i], base + I[i + 1], base + I[i + 2]);
    }
  }

  // ── primitives ──────────────────────────────────────────────────────────────────────────────────
  /**
   * Swept, skinned tube through `rings` (see R()). The workhorse: limbs, torsos, necks, tails, horns, tentacles.
   * o: {seg=10 radial segments, sub=2 interpolated spans per ring pair, up:[x,y,z] cross-section "ry" axis hint,
   *     capA/capB: 'round'|'flat'|'point'|'none' (default round), col, colFn(color, info)→alpha?, shape(angle, t)→radius multiplier,
   *     noise, noiseFreq, facet, straight (no spline smoothing), uv}
   * Cross-section angle 0 lies on the side axis (up × tangent), π/2 on the up axis.
   */
  tube(slotName, rings, o = {}) {
    const sk = o.fixed ? 1 : this._sizeK(rings);
    const seg = Math.max(4, Math.round((o.seg || 10) * (o.fixed ? 1 : this.detail) * sk));
    const { S, F, arcs } = this._sweep(rings, sk !== 1 && !o.straight ? { ...o, sub: (o.sub || 2) * sk } : o, true);
    const m = S.length, capA = o.capA || o.cap || 'round', capB = o.capB || o.cap || 'round';
    const part = new Part(), C = [];
    let avgR = 0;
    for (const s of S) avgR += (s.rx + s.ry) * 0.5;
    avgR /= m;
    const us = this.uvScale * (o.uv || 1), uRep = Math.max(1, Math.round(TAU * avgR * us));
    for (let i = 0; i < m; i++) {
      const s = S[i], f = F[i];
      for (let j = 0; j <= seg; j++) {
        const ang = (j / seg) * TAU, cs = Math.cos(ang), sn = Math.sin(ang);
        const mul = o.shape ? o.shape(ang, s.t) : 1;
        const ox = cs * s.rx * mul, oy = sn * s.ry * mul;
        part.v(s.x + f.sx * ox + f.ux * oy, s.y + f.sy * ox + f.uy * oy, s.z + f.sz * ox + f.uz * oy, s.t, ang, (j / seg) * uRep, arcs[i] * us, s.b0, s.b1, s.w1);
        C.push(s.col.r, s.col.g, s.col.b, s.a);
      }
    }
    const row = seg + 1, weld = [];
    for (let i = 0; i < m; i++) weld.push([i * row, i * row + seg]);
    for (let i = 0; i < m - 1; i++) for (let j = 0; j < seg; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      part.tri(a, b, c); part.tri(b, d, c);
    }
    const closeEnd = (end, kind) => {
      if (kind === 'none') return;
      const i = end === 0 ? 0 : m - 1, s = S[i];
      const ci = part.v(s.x, s.y, s.z, s.t, 0, 0.5 * uRep, arcs[i] * us, s.b0, s.b1, s.w1);
      C.push(s.col.r, s.col.g, s.col.b, s.a);
      for (let j = 0; j < seg; j++) {
        const a = i * row + j, b = a + 1;
        if (end === 0) part.tri(b, a, ci); else part.tri(a, b, ci);
      }
    };
    closeEnd(0, capA); closeEnd(1, capB);
    part.C = C;
    this._commit(slotName, part, o, weld);
  }

  // Dense samples + parallel-transport frames along a ring path (shared by tube() and plates()).
  _sweep(rings, o, withCaps) {
    const sub = o.straight ? 1 : Math.max(1, Math.round((o.sub || 2) * (o.fixed ? 1 : this.detail)));
    const n = rings.length, S = [];
    const skins = rings.map((r) => this._skin(r.bone));
    const cols = rings.map((r) => toLinear(r.col !== undefined && r.col !== null ? r.col : o.col, new THREE.Color()));
    const get = (i) => rings[clamp(i, 0, n - 1)];
    for (let i = 0; i < n - 1; i++) {
      const r0 = get(i - 1), r1 = rings[i], r2 = rings[i + 1], r3 = get(i + 2);
      for (let k = 0; k < sub; k++) {
        const t = k / sub;
        S.push(sample(r0, r1, r2, r3, t, skins[i], skins[i + 1], cols[i], cols[i + 1], (i + t) / (n - 1), o.straight));
      }
    }
    S.push(sample(get(n - 2), rings[n - 1], rings[n - 1], rings[n - 1], 0, skins[n - 1], skins[n - 1], cols[n - 1], cols[n - 1], 1, true));
    if (withCaps) {
      const capA = o.capA || o.cap || 'round', capB = o.capB || o.cap || 'round';
      const tangentAt = (i) => {
        const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)];
        const t = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
        return t.lengthSq() < 1e-12 ? t.set(0, 1, 0) : t.normalize();
      };
      const addCap = (end, kind) => { // rounded caps: extra shrinking rings beyond the end
        if (kind !== 'round') return;
        const idx = end === 0 ? 0 : S.length - 1, s0 = S[idx], tg = tangentAt(idx).multiplyScalar(end === 0 ? -1 : 1);
        const rr = Math.min(s0.rx, s0.ry) * (o.capLen || 1);
        const extra = [];
        for (const a of [0.5, 1.0, 1.35]) {
          const cs = Math.cos(a), sn = Math.sin(a);
          extra.push({ ...s0, x: s0.x + tg.x * rr * sn, y: s0.y + tg.y * rr * sn, z: s0.z + tg.z * rr * sn, rx: s0.rx * cs, ry: s0.ry * cs, col: s0.col });
        }
        if (end === 0) { extra.reverse(); S.unshift(...extra); } else S.push(...extra);
      };
      addCap(0, capA); addCap(1, capB);
    }
    const m = S.length, F = [], arcs = [];
    const up = new THREE.Vector3(), T = new THREE.Vector3(), Sd = new THREE.Vector3(), prevT = new THREE.Vector3(), qq = new THREE.Quaternion();
    const first = new THREE.Vector3(S[m - 1].x - S[0].x, S[m - 1].y - S[0].y, S[m - 1].z - S[0].z);
    if (first.lengthSq() < 1e-12) first.set(0, 1, 0); else first.normalize();
    if (o.up) up.set(o.up[0], o.up[1], o.up[2]); else if (Math.abs(first.y) > 0.75) up.set(0, 0, 1); else up.set(0, 1, 0);
    let arc = 0;
    for (let i = 0; i < m; i++) {
      const s = S[i], a = S[Math.max(0, i - 1)], b = S[Math.min(m - 1, i + 1)];
      T.set(b.x - a.x, b.y - a.y, b.z - a.z);
      if (T.lengthSq() < 1e-12) T.copy(prevT.lengthSq() ? prevT : first); else T.normalize();
      if (i > 0) { qq.setFromUnitVectors(prevT, T); up.applyQuaternion(qq); arc += Math.hypot(s.x - S[i - 1].x, s.y - S[i - 1].y, s.z - S[i - 1].z); }
      up.addScaledVector(T, -up.dot(T));
      if (up.lengthSq() < 1e-8) up.set(T.y, T.z, T.x).addScaledVector(T, -(T.y * T.x + T.z * T.y + T.x * T.z));
      up.normalize(); Sd.crossVectors(up, T).normalize(); prevT.copy(T);
      F.push({ sx: Sd.x, sy: Sd.y, sz: Sd.z, ux: up.x, uy: up.y, uz: up.z });
      arcs.push(arc);
    }
    return { S, F, arcs };
  }

  /**
   * A cracked crust of separate rigid plates wrapped around the same path a tube() would follow: rock over magma,
   * bark, scutes, armour scales. Gaps between plates reveal whatever is modelled underneath.
   * o: {seg (radial resolution), sub, nu (plates around), cellV (samples per plate along), gap 0..1, lift (fraction of radius the
   *     plate floats above the surface), thick (fraction of radius), jitter, skip (probability a plate is missing), seed,
   *     col, colFn, edgeCol (colour of the side walls), shape, a0/a1 (angular range, default full circle)}
   */
  plates(slotName, rings, o = {}) {
    const { S, F } = this._sweep(rings, o, false);
    const m = S.length, rnd = prng(o.seed || 7);
    const nu = Math.max(3, Math.round((o.nu || 8) * (o.fixed ? 1 : Math.sqrt(this.detail)))), cv = Math.max(1, o.cellV || 2);
    const gap = o.gap === undefined ? 0.14 : o.gap, lift = o.lift === undefined ? 0.03 : o.lift, thick = o.thick === undefined ? 0.1 : o.thick;
    const a0 = o.a0 === undefined ? 0 : o.a0, a1 = o.a1 === undefined ? TAU : o.a1, jit = o.jitter === undefined ? 0.25 : o.jitter;
    const edgeCol = o.edgeCol !== undefined ? toLinear(o.edgeCol, new THREE.Color()) : null;
    const pt = (si, ang, mul, out) => { // surface point at fractional sample index
      const i0 = clamp(Math.floor(si), 0, m - 1), i1 = Math.min(m - 1, i0 + 1), f = clamp(si - i0, 0, 1);
      const A = S[i0], B = S[i1], fa = F[i0], fb = F[i1];
      const sh = o.shape ? o.shape(ang, lerp(A.t, B.t, f)) : 1;
      const ox = Math.cos(ang) * lerp(A.rx, B.rx, f) * mul * sh, oy = Math.sin(ang) * lerp(A.ry, B.ry, f) * mul * sh;
      out[0] = lerp(A.x, B.x, f) + lerp(fa.sx, fb.sx, f) * ox + lerp(fa.ux, fb.ux, f) * oy;
      out[1] = lerp(A.y, B.y, f) + lerp(fa.sy, fb.sy, f) * ox + lerp(fa.uy, fb.uy, f) * oy;
      out[2] = lerp(A.z, B.z, f) + lerp(fa.sz, fb.sz, f) * ox + lerp(fa.uz, fb.uz, f) * oy;
    };
    const part = new Part(), C = [], q = [0, 0, 0], GU = 2, GV = 2;
    const nv = Math.max(1, Math.round((m - 1) / cv)), full = a1 - a0 >= TAU - 1e-4, seed = o.seed || 7;
    const dA = (a1 - a0) / nu, dS = (m - 1) / nv;
    // jittered lattice: neighbouring plates share wandering crack lines instead of a brick grid
    const cornerA = (a, b) => a0 + (a + (hash3(full ? ((a % nu) + nu) % nu : a, b, seed) - 0.5) * 2 * jit * ((!full && (a === 0 || a === nu)) ? 0 : 1)) * dA;
    const cornerS = (a, b) => (b <= 0 ? 0 : b >= nv ? m - 1 : (b + (hash3(full ? ((a % nu) + nu) % nu : a, b, seed + 31) - 0.5) * 2 * jit) * dS);
    if (o.grid || o.smoothTop || o.merge || o.edgeSlot || o.dome || o.gapFn || o.uvJitter) {
      this._plates2(slotName, o, { S, m, nu, nv, dA, rnd, pt, cornerA, cornerS, gap, lift, thick, edgeCol, seed });
      return;
    }
    for (let b = 0; b < nv; b++) {
      for (let a = 0; a < nu; a++) {
        if (o.skip && rnd() < o.skip) { rnd(); rnd(); rnd(); continue; }
        const A00 = cornerA(a, b), A10 = cornerA(a + 1, b), A01 = cornerA(a, b + 1), A11 = cornerA(a + 1, b + 1);
        const S00 = cornerS(a, b), S10 = cornerS(a + 1, b), S01 = cornerS(a, b + 1), S11 = cornerS(a + 1, b + 1);
        const ac = (A00 + A10 + A01 + A11) / 4, sc = (S00 + S10 + S01 + S11) / 4;
        const th = thick * (0.5 + rnd() * 1.0), g = gap * (0.6 + rnd() * 0.8), shade = 0.72 + rnd() * 0.56;
        const sk = S[clamp(Math.round(sc), 0, m - 1)], bone = sk.w1 > 0.5 ? sk.b1 : sk.b0, col = sk.col;
        const base = part.P.length / 3;
        // top grid, then a skirt ring pulled back to the surface
        for (let v = 0; v <= GV; v++) for (let u = 0; u <= GU; u++) {
          const fu = u / GU, fv = v / GV;
          const pa = lerp(lerp(A00, A10, fu), lerp(A01, A11, fu), fv), ps = lerp(lerp(S00, S10, fu), lerp(S01, S11, fu), fv);
          const edge = u === 0 || u === GU || v === 0 || v === GV;
          pt(sc + (ps - sc) * (1 - g), ac + (pa - ac) * (1 - g), 1 + lift + th * (edge ? 0.5 + rnd() * 0.35 : 1 + (rnd() - 0.5) * 0.6), q);
          part.v(q[0], q[1], q[2], sk.t, pa, fu, fv, bone, bone, 0);
          C.push(col.r * shade, col.g * shade, col.b * shade, 1);
        }
        const W = GU + 1, ring = [];
        for (let u = 0; u < GU; u++) ring.push(u);
        for (let v = 0; v < GV; v++) ring.push(v * W + GU);
        for (let u = GU; u > 0; u--) ring.push(GV * W + u);
        for (let v = GV; v > 0; v--) ring.push(v * W);
        for (let v = 0; v < GV; v++) for (let u = 0; u < GU; u++) {
          const p0 = base + v * W + u, p1 = p0 + 1, p2 = p0 + W, p3 = p2 + 1;
          part.tri(p0, p1, p2); part.tri(p1, p3, p2);
        }
        const sb = part.P.length / 3;
        for (let k = 0; k < ring.length; k++) {
          const vi = ring[k], fu = (vi % W) / GU, fv = Math.floor(vi / W) / GV;
          const pa = lerp(lerp(A00, A10, fu), lerp(A01, A11, fu), fv), ps = lerp(lerp(S00, S10, fu), lerp(S01, S11, fu), fv);
          pt(sc + (ps - sc) * (1 - g * 0.55), ac + (pa - ac) * (1 - g * 0.55), 1 + lift * 0.2, q);
          part.v(q[0], q[1], q[2], sk.t, pa, 0, 0, bone, bone, 0);
          const ec = edgeCol || col, ek = edgeCol ? 1 : shade * 0.5;
          C.push(ec.r * ek, ec.g * ek, ec.b * ek, 1);
        }
        for (let k = 0; k < ring.length; k++) {
          const t0 = base + ring[k], t1 = base + ring[(k + 1) % ring.length], b0 = sb + k, b1 = sb + ((k + 1) % ring.length);
          part.tri(t0, b0, t1); part.tri(t1, b0, b1);
        }
      }
    }
    part.C = C;
    this._commit(slotName, part, { ...o, facet: o.facet !== false }, null);
  }

  /**
   * plates() with any of the opt-in options (the defaults above are untouched):
   *   grid (top grid cells per plate side, default 2), smoothTop (smooth-shaded domed top, only the skirt faceted),
   *   dome (0..1 how much the top falls toward its rim), merge (0..1 chance a lattice line is skipped, so plates come
   *   1×1, 2×1 and 2×2), sizeFn(t, ang) → multiplier of that chance (big plates on broad surfaces, small at joints),
   *   gapFn(n) → crack width (fraction) from a smooth noise n 0..1 shared along the crack, edgeDark (0..1 darkening of
   *   the plate rim), edgeSlot (the skirt — the crack walls — goes to that slot: a glow slot makes the fissures burn),
   *   edgeTopCol (skirt colour at the plate rim; edgeCol is its colour deep in the crack), edgeColFn (colFn of the skirt),
   *   uvJitter (each plate gets a random rotation and offset of the texture), uvTile (texture repeats per metre of plate).
   */
  _plates2(slotName, o, L) {
    const { S, m, nu, nv, dA, rnd, pt, cornerA, cornerS, gap, lift, thick, edgeCol, seed } = L;
    const G0 = Math.max(1, Math.round(o.grid || 2)), occ = new Uint8Array(nu * nv), q = [0, 0, 0];
    const top = new Part(), skirt = new Part(), CT = [], CS = [];
    const dome = o.dome === undefined ? (o.smoothTop ? 0.4 : 0) : o.dome, eDark = o.edgeDark || 0;
    const hotC = edgeCol || new THREE.Color(0.5, 0.12, 0.02);
    const topC = o.edgeTopCol !== undefined ? toLinear(o.edgeTopCol, new THREE.Color()) : hotC.clone().multiplyScalar(0.3);
    // lattice point at fractional lattice coordinates (bilinear between the jittered integer corners)
    const lat = (fn, x, y) => {
      const x0 = Math.floor(x + 1e-9), y0 = Math.floor(y + 1e-9), fx = x - x0, fy = y - y0;
      const v00 = fn(x0, y0), v10 = fx > 1e-9 ? fn(x0 + 1, y0) : v00, v01 = fy > 1e-9 ? fn(x0, y0 + 1) : v00, v11 = fx > 1e-9 && fy > 1e-9 ? fn(x0 + 1, y0 + 1) : (fx > 1e-9 ? v10 : v01);
      return lerp(lerp(v00, v10, fx), lerp(v01, v11, fx), fy);
    };
    const tAt = (si) => S[clamp(Math.round(si), 0, m - 1)].t;
    const P = [];
    for (let b = 0; b < nv; b++) {
      for (let a = 0; a < nu; a++) {
        if (occ[b * nu + a]) continue;
        if (o.skip && rnd() < o.skip) { occ[b * nu + a] = 1; continue; }
        const pm = o.merge ? clamp(o.merge * (o.sizeFn ? o.sizeFn(tAt(lat(cornerS, a + 0.5, b + 0.5)), lat(cornerA, a + 0.5, b + 0.5)) : 1), 0, 0.9) : 0;
        const da = pm && a + 1 < nu && !occ[b * nu + a + 1] && rnd() < pm ? 2 : 1;
        const db = pm && b + 1 < nv && !occ[(b + 1) * nu + a] && (da === 1 || !occ[(b + 1) * nu + a + 1]) && rnd() < pm ? 2 : 1;
        for (let y = 0; y < db; y++) for (let x = 0; x < da; x++) occ[(b + y) * nu + a + x] = 1;
        const GU = G0 + da - 1, GV = G0 + db - 1, ac = lat(cornerA, a + da / 2, b + db / 2), sc = lat(cornerS, a + da / 2, b + db / 2);
        const th = thick * (0.5 + rnd() * 1.0), gk = (0.6 + rnd() * 0.8) / Math.sqrt(da * db), shade = 0.72 + rnd() * 0.56;
        const sk = S[clamp(Math.round(sc), 0, m - 1)], bone = sk.w1 > 0.5 ? sk.b1 : sk.b0, col = sk.col;
        const rot = rnd() * TAU, ou = rnd() * 0.5 + 0.25, ov = rnd() * 0.5 + 0.25, cr = Math.cos(rot), sr = Math.sin(rot);
        const W = GU + 1, base = top.P.length / 3;
        P.length = 0;
        for (let v = 0; v <= GV; v++) for (let u = 0; u <= GU; u++) {
          const fu = u / GU, fv = v / GV, x = a + fu * da, y = b + fv * db;
          const pa = lat(cornerA, x, y), ps = lat(cornerS, x, y);
          const e = Math.max(Math.abs(2 * fu - 1), Math.abs(2 * fv - 1)), rim = u === 0 || u === GU || v === 0 || v === GV;
          const g = (o.gapFn ? o.gapFn(noise3(x * 1.7 + seed, y * 1.7, seed * 0.37)) : gap) * gk;
          const h = dome ? th * (1 - dome * e * e) * (1 + (rnd() - 0.5) * 0.25) : th * (rim ? 0.5 + rnd() * 0.35 : 1 + (rnd() - 0.5) * 0.6);
          pt(sc + (ps - sc) * (1 - g), ac + (pa - ac) * (1 - g), 1 + lift + h, q);
          P.push(q[0], q[1], q[2], pa, ps, g);
          const k = shade * (1 - eDark * e * e * e);
          CT.push(col.r * k, col.g * k, col.b * k, 1);
        }
        // texture: metres across the plate × uvTile, rotated and offset per plate (no two plates show the same tile)
        let su = 1, sv = 1;
        if (o.uvTile) {
          const d = (i, j) => Math.hypot(P[i * 6] - P[j * 6], P[i * 6 + 1] - P[j * 6 + 1], P[i * 6 + 2] - P[j * 6 + 2]);
          su = Math.max(0.2, d(Math.floor(GV / 2) * W, Math.floor(GV / 2) * W + GU) * o.uvTile); sv = Math.max(0.2, d(Math.floor(GU / 2), GV * W + Math.floor(GU / 2)) * o.uvTile);
        }
        for (let i = 0; i < P.length / 6; i++) {
          const fu = (i % W) / GU - 0.5, fv = Math.floor(i / W) / GV - 0.5;
          let uu = fu * su, vv = fv * sv;
          if (o.uvJitter) { const t = uu * cr - vv * sr; vv = uu * sr + vv * cr; uu = t + ou; vv += ov; } else { uu += 0.5; vv += 0.5; }
          top.v(P[i * 6], P[i * 6 + 1], P[i * 6 + 2], sk.t, P[i * 6 + 3], uu, vv, bone, bone, 0);
        }
        for (let v = 0; v < GV; v++) for (let u = 0; u < GU; u++) {
          const p0 = base + v * W + u, p1 = p0 + 1, p2 = p0 + W, p3 = p2 + 1;
          top.tri(p0, p1, p2); top.tri(p1, p3, p2);
        }
        // skirt: the plate rim pulled down to the surface (the wall of the crack)
        const ring = [];
        for (let u = 0; u < GU; u++) ring.push(u);
        for (let v = 0; v < GV; v++) ring.push(v * W + GU);
        for (let u = GU; u > 0; u--) ring.push(GV * W + u);
        for (let v = GV; v > 0; v--) ring.push(v * W);
        const s0 = skirt.P.length / 3, n = ring.length;
        for (let k = 0; k < n; k++) {
          const vi = ring[k];
          skirt.v(P[vi * 6], P[vi * 6 + 1], P[vi * 6 + 2], sk.t, P[vi * 6 + 3], k / n, 0, bone, bone, 0);
          if (o.edgeSlot) CS.push(topC.r, topC.g, topC.b, 1); else { const ek = edgeCol ? 1 : shade * 0.5, ec = edgeCol || col; CS.push(ec.r * ek, ec.g * ek, ec.b * ek, 1); }
        }
        for (let k = 0; k < n; k++) {
          const vi = ring[k], pa = P[vi * 6 + 3], ps = P[vi * 6 + 4], g = P[vi * 6 + 5];
          pt(sc + (ps - sc) * (1 - g * 0.55), ac + (pa - ac) * (1 - g * 0.55), 1 + lift * 0.2, q);
          skirt.v(q[0], q[1], q[2], sk.t, pa, k / n, 1, bone, bone, 0);
          if (o.edgeSlot) CS.push(hotC.r, hotC.g, hotC.b, 1); else { const ek = edgeCol ? 1 : shade * 0.5, ec = edgeCol || col; CS.push(ec.r * ek, ec.g * ek, ec.b * ek, 1); }
        }
        for (let k = 0; k < n; k++) {
          const t0 = s0 + k, t1 = s0 + ((k + 1) % n), b0 = s0 + n + k, b1 = s0 + n + ((k + 1) % n);
          skirt.tri(t0, b0, t1); skirt.tri(t1, b0, b1);
        }
      }
    }
    top.C = CT; skirt.C = CS;
    const place = { at: o.at, rot: o.rot, scl: o.scl, order: o.order };
    if (top.I.length) this._commit(slotName, top, { ...o, facet: o.smoothTop ? false : o.facet !== false }, null);
    if (skirt.I.length) this._commit(o.edgeSlot || slotName, skirt, { ...place, colFn: o.edgeSlot ? o.edgeColFn : o.colFn, facet: !o.edgeSlot }, null);
  }

  /** Ellipsoid. r: number | [rx,ry,rz]. o: {at (centre) or c, rot, seg, rings, col, colFn, noise, facet, skin(x,y,z)→[b0,b1,w]} */
  ball(slotName, c, r, bone, o = {}) {
    const rx = typeof r === 'number' ? r : r[0], ry = typeof r === 'number' ? r : r[1], rz = typeof r === 'number' ? r : r[2];
    const bk = o.fixed ? 1 : this._sizeK(null, Math.max(rx, ry, rz));
    const seg = Math.max(5, Math.round((o.seg || 10) * (o.fixed ? 1 : this.detail) * bk)), rings = Math.max(3, Math.round((o.rings || 6) * (o.fixed ? 1 : this.detail) * bk));
    const sk = this._skin(bone), part = new Part();
    const uRep = Math.max(1, Math.round(TAU * (rx + rz) * 0.5 * this.uvScale)), vRep = Math.PI * ry * this.uvScale;
    for (let i = 0; i <= rings; i++) {
      const v = i / rings, ph = v * Math.PI, sp = Math.sin(ph), cp = Math.cos(ph);
      for (let j = 0; j <= seg; j++) {
        const th = (j / seg) * TAU;
        const mul = o.shape ? o.shape(th, v) : 1;
        part.v(Math.cos(th) * sp * rx * mul, cp * ry, Math.sin(th) * sp * rz * mul, v, th, (j / seg) * uRep, v * vRep, sk[0], sk[1], sk[2]);
      }
    }
    const row = seg + 1, weld = [];
    for (let i = 0; i <= rings; i++) weld.push([i * row, i * row + seg]);
    for (let j = 1; j <= seg; j++) { weld.push([0, j]); weld.push([rings * row, rings * row + j]); }
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
      const a = i * row + j, b = a + 1, cc = a + row, d = cc + 1;
      if (i > 0) part.tri(a, b, cc);
      if (i < rings - 1) part.tri(b, d, cc);
    }
    const oo = { ...o, at: o.at ? [o.at[0] + c[0], o.at[1] + c[1], o.at[2] + c[2]] : c };
    if (o.skin) this._reskin(part, oo, o.skin);
    this._commit(slotName, part, oo, weld);
  }
  // per-vertex skinning by a function of the final model-space position
  _reskin(part, o, fn) {
    _e.set(o.rot ? o.rot[0] : 0, o.rot ? o.rot[1] : 0, o.rot ? o.rot[2] : 0);
    _m4.compose(_p.set(o.at ? o.at[0] : 0, o.at ? o.at[1] : 0, o.at ? o.at[2] : 0), _q.setFromEuler(_e), _s.set(1, 1, 1));
    if (this._mat) _m4.premultiply(this._mat);
    const v = new THREE.Vector3();
    for (let i = 0; i < part.P.length / 3; i++) {
      v.set(part.P[i * 3], part.P[i * 3 + 1], part.P[i * 3 + 2]).applyMatrix4(_m4);
      const s = this._skin(fn(v.x, v.y, v.z));
      part.SK[i * 3] = s[0]; part.SK[i * 3 + 1] = s[1]; part.SK[i * 3 + 2] = s[2];
    }
  }

  /** Box centred at c with full size [sx,sy,sz]. o: {rot, col, colFn, taper:[tx,tz] top scale, facet (implicit)} */
  box(slotName, c, size, bone, o = {}) {
    const sk = this._skin(bone), part = new Part();
    const hx = size[0] / 2, hy = size[1] / 2, hz = size[2] / 2, tx = o.taper ? o.taper[0] : 1, tz = o.taper ? o.taper[1] : 1;
    const corner = (sx, sy, sz) => [sx * hx * (sy > 0 ? tx : 1), sy * hy, sz * hz * (sy > 0 ? tz : 1)];
    const faces = [[[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]],
      [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]],
      [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]];
    const us = this.uvScale;
    for (const f of faces) {
      const b = part.P.length / 3;
      f.forEach((q, k) => { const p = corner(q[0], q[1], q[2]); part.v(p[0], p[1], p[2], (q[1] + 1) / 2, 0, (k === 1 || k === 2 ? 1 : 0) * size[0] * us, (k >= 2 ? 1 : 0) * size[1] * us, sk[0], sk[1], sk[2]); });
      part.tri(b, b + 1, b + 2); part.tri(b, b + 2, b + 3);
    }
    const oo = { ...o, at: o.at ? [o.at[0] + c[0], o.at[1] + c[1], o.at[2] + c[2]] : c };
    if (o.skin) this._reskin(part, oo, o.skin);
    this._commit(slotName, part, oo, null);
  }

  /** Surface of revolution around local +Y. profile: [[radius, y], …] bottom→top. o: {at, rot, seg, col, colFn, capA, capB ('flat'|'none'), facet, squash:[sx,sz]} */
  lathe(slotName, profile, bone, o = {}) {
    const seg = Math.max(5, Math.round((o.seg || 12) * (o.fixed ? 1 : this.detail))), sk = this._skin(bone), part = new Part();
    const n = profile.length, sx = o.squash ? o.squash[0] : 1, sz = o.squash ? o.squash[1] : 1;
    let arc = 0;
    for (let i = 0; i < n; i++) {
      if (i > 0) arc += Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]);
      for (let j = 0; j <= seg; j++) {
        const th = (j / seg) * TAU;
        part.v(Math.cos(th) * profile[i][0] * sx, profile[i][1], -Math.sin(th) * profile[i][0] * sz, i / (n - 1), th, (j / seg) * Math.max(1, Math.round(TAU * profile[i][0] * this.uvScale)), arc * this.uvScale, sk[0], sk[1], sk[2]);
      }
    }
    const row = seg + 1, weld = [];
    for (let i = 0; i < n; i++) weld.push([i * row, i * row + seg]);
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      part.tri(a, b, c); part.tri(b, d, c);
    }
    const cap = (i, top) => {
      const ci = part.v(0, profile[i][1], 0, i / (n - 1), 0, 0, 0, sk[0], sk[1], sk[2]);
      for (let j = 0; j < seg; j++) { const a = i * row + j, b = a + 1; if (top) part.tri(a, b, ci); else part.tri(b, a, ci); }
    };
    if (o.capA !== 'none' && profile[0][0] > 1e-5) cap(0, false);
    if (o.capB !== 'none' && profile[n - 1][0] > 1e-5) cap(n - 1, true);
    if (o.skin) this._reskin(part, o, o.skin);
    this._commit(slotName, part, o, o.hard ? null : weld);
  }

  /** Extruded 2D outline (in local XY, counter-clockwise, star-convex around its centroid), `depth` thick along local Z. */
  extrude(slotName, outline, depth, bone, o = {}) {
    const sk = this._skin(bone), part = new Part(), n = outline.length, h = depth / 2, us = this.uvScale;
    let cx = 0, cy = 0;
    for (const p of outline) { cx += p[0]; cy += p[1]; }
    cx /= n; cy /= n;
    const bev = o.bevel || 0; // pinch the rim toward the mid-plane for a blade edge
    for (const side of [1, -1]) {
      const b = part.P.length / 3;
      part.v(cx, cy, side * h, 0.5, 0, cx * us, cy * us, sk[0], sk[1], sk[2]);
      for (let i = 0; i < n; i++) part.v(outline[i][0], outline[i][1], side * h * (1 - bev), 1, 0, outline[i][0] * us, outline[i][1] * us, sk[0], sk[1], sk[2]);
      for (let i = 0; i < n; i++) { const a = b + 1 + i, c = b + 1 + ((i + 1) % n); if (side > 0) part.tri(b, a, c); else part.tri(b, c, a); }
    }
    if (bev < 0.999) for (let i = 0; i < n; i++) {
      const p = outline[i], q = outline[(i + 1) % n], b = part.P.length / 3, hh = h * (1 - bev);
      part.v(p[0], p[1], hh, 1, 0, 0, 0, sk[0], sk[1], sk[2]); part.v(q[0], q[1], hh, 1, 0, 1, 0, sk[0], sk[1], sk[2]);
      part.v(q[0], q[1], -hh, 1, 0, 1, 1, sk[0], sk[1], sk[2]); part.v(p[0], p[1], -hh, 1, 0, 0, 1, sk[0], sk[1], sk[2]);
      part.tri(b, b + 2, b + 1); part.tri(b, b + 3, b + 2);
    }
    if (o.skin) this._reskin(part, o, o.skin);
    this._commit(slotName, part, { ...o, facet: o.facet !== false }, null);
  }

  /** Torus (ring) around local +Y. R major, r minor. o: {at, rot, seg, tseg, arc (radians), squash:[sx,sz]} */
  torus(slotName, Rm, r, bone, o = {}) {
    const seg = Math.max(5, Math.round((o.seg || 12) * (o.fixed ? 1 : this.detail))), ts = Math.max(3, Math.round((o.tseg || 6) * (o.fixed ? 1 : this.detail)));
    const sk = this._skin(bone), part = new Part(), arc = o.arc || TAU, sx = o.squash ? o.squash[0] : 1, sz = o.squash ? o.squash[1] : 1;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * arc + (o.arc0 || 0), ca = Math.cos(a), sa = Math.sin(a);
      for (let j = 0; j <= ts; j++) {
        const b = (j / ts) * TAU, rr = Rm + Math.cos(b) * r;
        part.v(ca * rr * sx, Math.sin(b) * r, -sa * rr * sz, i / seg, b, (i / seg) * Math.max(1, Math.round(arc * Rm * this.uvScale)), j / ts, sk[0], sk[1], sk[2]);
      }
    }
    const row = ts + 1, weld = [];
    for (let i = 0; i <= seg; i++) weld.push([i * row, i * row + ts]);
    if (arc >= TAU - 1e-4) for (let j = 0; j <= ts; j++) weld.push([j, seg * row + j]);
    for (let i = 0; i < seg; i++) for (let j = 0; j < ts; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      part.tri(a, c, b); part.tri(b, c, d);
    }
    if (o.skin) this._reskin(part, o, o.skin);
    this._commit(slotName, part, o, weld);
  }

  /**
   * Ribbon / sheet: stations [{l:[x,y,z], r:[x,y,z], bone, col, a}] joined into a strip (use a double-sided slot).
   * Feathers, leaves, cloth strips, membranes, mist tatters, flame tongues. o: {col, colFn, mid: raise the centre line by this (camber)}
   */
  ribbon(slotName, st, o = {}) {
    const part = new Part(), C = [], n = st.length, us = this.uvScale;
    const mid = o.mid || 0;
    let arc = 0;
    for (let i = 0; i < n; i++) {
      const s = st[i], sk = this._skin(s.bone !== undefined ? s.bone : o.bone), col = toLinear(s.col !== undefined ? s.col : o.col, new THREE.Color());
      const a = s.a === undefined ? 1 : s.a;
      if (i > 0) arc += Math.hypot((s.l[0] + s.r[0] - st[i - 1].l[0] - st[i - 1].r[0]) / 2, (s.l[1] + s.r[1] - st[i - 1].l[1] - st[i - 1].r[1]) / 2, (s.l[2] + s.r[2] - st[i - 1].l[2] - st[i - 1].r[2]) / 2);
      const w = Math.hypot(s.l[0] - s.r[0], s.l[1] - s.r[1], s.l[2] - s.r[2]);
      part.v(s.l[0], s.l[1], s.l[2], i / (n - 1), 0, 0, arc * us, sk[0], sk[1], sk[2]); C.push(col.r, col.g, col.b, a);
      if (mid) {
        const m = s.m || [(s.l[0] + s.r[0]) / 2, (s.l[1] + s.r[1]) / 2, (s.l[2] + s.r[2]) / 2];
        part.v(m[0], m[1], m[2], i / (n - 1), 0.5, w * 0.5 * us, arc * us, sk[0], sk[1], sk[2]); C.push(col.r * 0.8, col.g * 0.8, col.b * 0.8, a);
      }
      part.v(s.r[0], s.r[1], s.r[2], i / (n - 1), 1, w * us, arc * us, sk[0], sk[1], sk[2]); C.push(col.r, col.g, col.b, a);
    }
    const row = mid ? 3 : 2;
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < row - 1; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      part.tri(a, c, b); part.tri(b, c, d);
    }
    part.C = C;
    this._commit(slotName, part, o, null);
  }

  /**
   * A feather / leaf / blade-shaped flat vane from `base` along unit `dir`, lying in the plane spanned by dir and `side`.
   * o: {col (base colour), tip (tip colour), a, aTip, pointed: 0 round … 1 lanceolate, bone or [b0,b1,w]}
   */
  vane(slotName, base, dir, len, width, side, bone, o = {}) {
    const prof = o.pointed ? [[0, 0.25], [0.3, 1], [0.7, 0.75], [1, 0.02]] : [[0, 0.3], [0.35, 1], [0.8, 0.9], [1, 0.25]];
    const c0 = toLinear(o.col, new THREE.Color()), c1 = toLinear(o.tip !== undefined ? o.tip : o.col, new THREE.Color());
    const st = [], hw = width / 2, curl = o.curl || 0, nx = dir[1] * side[2] - dir[2] * side[1], ny = dir[2] * side[0] - dir[0] * side[2], nz = dir[0] * side[1] - dir[1] * side[0];
    for (const [t, w] of prof) {
      const d = t * len, lift = curl * t * t * len;
      const cx = base[0] + dir[0] * d + nx * lift, cy = base[1] + dir[1] * d + ny * lift, cz = base[2] + dir[2] * d + nz * lift;
      st.push({ l: [cx + side[0] * hw * w, cy + side[1] * hw * w, cz + side[2] * hw * w], r: [cx - side[0] * hw * w, cy - side[1] * hw * w, cz - side[2] * hw * w],
        col: new THREE.Color().copy(c0).lerp(c1, t), a: lerp(o.a === undefined ? 1 : o.a, o.aTip === undefined ? (o.a === undefined ? 1 : o.a) : o.aTip, t), bone: o.boneFn ? o.boneFn(t) : bone });
    }
    this.ribbon(slotName, st, { colFn: o.colFn });
  }

  /** Raw access for bespoke surfaces (membranes): returns {v(x,y,z,col,alpha,bone,u,v)→index, tri(a,b,c), done()}. */
  mesh(slotName, o = {}) {
    const part = new Part(), C = [], self = this;
    return {
      v(x, y, z, col, a, bone, u = 0, v = 0) { const sk = self._skin(bone); const c = toLinear(col, new THREE.Color()); C.push(c.r, c.g, c.b, a === undefined ? 1 : a); return part.v(x, y, z, 0, 0, u, v, sk[0], sk[1], sk[2]); },
      tri(a, b, c) { part.tri(a, b, c); },
      done() { part.C = C; self._commit(slotName, part, o, null); },
    };
  }

  // ── finalize ────────────────────────────────────────────────────────────────────────────────────
  /** → {geometry (groups in slot order), slots:[names], bones:[{name,parent,x,y,z,order}], inverses:[Matrix4], radius, center, tris} */
  finish() {
    let nV = 0, nI = 0;
    const order = [...this.slots.values()].filter((s) => s.idx.length);
    for (const s of order) { nV += s.pos.length / 3; nI += s.idx.length; }
    const pos = new Float32Array(nV * 3), nor = new Float32Array(nV * 3), col = new Float32Array(nV * 4), uv = new Float32Array(nV * 2);
    const si = new Uint16Array(nV * 4), sw = new Float32Array(nV * 4), idx = nV > 65535 ? new Uint32Array(nI) : new Uint16Array(nI);
    const geometry = new THREE.BufferGeometry();
    let vo = 0, io = 0;
    order.forEach((s, gi) => {
      pos.set(s.pos, vo * 3); nor.set(s.nor, vo * 3); col.set(s.col, vo * 4); uv.set(s.uv, vo * 2); si.set(s.si, vo * 4); sw.set(s.sw, vo * 4);
      for (let i = 0; i < s.idx.length; i++) idx[io + i] = s.idx[i] + vo;
      geometry.addGroup(io, s.idx.length, gi);
      vo += s.pos.length / 3; io += s.idx.length;
    });
    for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i])) pos[i] = 0;
    for (let i = 0; i < nor.length; i++) if (!Number.isFinite(nor[i])) nor[i] = i % 3 === 1 ? 1 : 0;
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(col, 4));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    geometry.setIndex(new THREE.BufferAttribute(idx, 1));
    geometry.computeBoundingBox();
    const bb = geometry.boundingBox, center = new THREE.Vector3(), size = new THREE.Vector3();
    bb.getCenter(center); bb.getSize(size);
    const radius = size.length() * 0.5;
    geometry.boundingSphere = new THREE.Sphere(center.clone(), radius * 1.6);
    const inverses = this.bones.map((b) => new THREE.Matrix4().makeTranslation(-b.x, -b.y, -b.z));
    return { geometry, slots: order.map((s) => s.name), bones: this.bones, inverses, radius, center, height: bb.max.y, tris: nI / 3 };
  }
}

function sample(r0, r1, r2, r3, t, sa, sb, ca, cb, tt, straight) {
  const s = {};
  if (straight || t === 0) { s.x = lerp(r1.x, r2.x, t); s.y = lerp(r1.y, r2.y, t); s.z = lerp(r1.z, r2.z, t); s.rx = lerp(r1.rx, r2.rx, t); s.ry = lerp(r1.ry, r2.ry, t); } else {
    s.x = cr(r0.x, r1.x, r2.x, r3.x, t); s.y = cr(r0.y, r1.y, r2.y, r3.y, t); s.z = cr(r0.z, r1.z, r2.z, r3.z, t);
    s.rx = Math.max(0, cr(r0.rx, r1.rx, r2.rx, r3.rx, t)); s.ry = Math.max(0, cr(r0.ry, r1.ry, r2.ry, r3.ry, t));
  }
  s.col = new THREE.Color().copy(ca).lerp(cb, t);
  s.a = lerp(r1.a === undefined ? 1 : r1.a, r2.a === undefined ? 1 : r2.a, t);
  s.t = tt;
  // blend the two rings' bone pairs, keep the two strongest influences
  const w = new Map();
  const add = (b, v) => { if (v > 0) w.set(b, (w.get(b) || 0) + v); };
  const ts = smooth(t);
  add(sa[0], (1 - sa[2]) * (1 - ts)); add(sa[1], sa[2] * (1 - ts)); add(sb[0], (1 - sb[2]) * ts); add(sb[1], sb[2] * ts);
  const top = [...w.entries()].sort((a, b) => b[1] - a[1]);
  if (top.length === 1) { s.b0 = top[0][0]; s.b1 = top[0][0]; s.w1 = 0; } else { s.b0 = top[0][0]; s.b1 = top[1][0]; s.w1 = top[1][1] / (top[0][1] + top[1][1]); }
  return s;
}

/** Instantiate a finished prototype: bones + skeleton + SkinnedMesh. Geometry and inverse bind matrices are shared. */
export function instantiate(proto, materials) {
  const bones = [], rest = proto.bones;
  for (let i = 0; i < rest.length; i++) {
    const d = rest[i], b = new THREE.Bone();
    b.name = d.name; b.rotation.order = d.order;
    if (d.parent >= 0) { const p = rest[d.parent]; b.position.set(d.x - p.x, d.y - p.y, d.z - p.z); bones[d.parent].add(b); } else b.position.set(d.x, d.y, d.z);
    b.userData.rx = b.position.x; b.userData.ry = b.position.y; b.userData.rz = b.position.z;
    bones.push(b);
  }
  const skeleton = new THREE.Skeleton(bones, proto.inverses);
  const mesh = new THREE.SkinnedMesh(proto.geometry, materials);
  // The skeleton lives in the creature's own model space under a root that is not in the scene ("detached" binding):
  // moving the creature never touches its bones, and the bones' matrices are only recomputed on frames that re-pose it
  // (call `rig.updatePose()` after posing). World positions of bones are `mesh.matrixWorld × bone.matrixWorld`.
  const root = new THREE.Object3D();
  for (let i = 0; i < rest.length; i++) if (rest[i].parent < 0) root.add(bones[i]);
  mesh.bindMode = THREE.DetachedBindMode;
  root.updateMatrixWorld(true);
  mesh.bind(skeleton, new THREE.Matrix4());
  mesh.boundingSphere = proto.geometry.boundingSphere.clone();
  mesh.boundingBox = proto.geometry.boundingBox.clone().expandByScalar(proto.radius * 0.6);
  mesh.frustumCulled = true;
  const b = Object.create(null);
  for (const bone of bones) b[bone.name] = bone;
  return { mesh, bones, b, skeleton, root, updatePose() { root.updateMatrixWorld(true); } };
}

/** Reset every bone to its rest pose (call at the top of each animate). */
export function resetPose(bones) {
  for (let i = 0; i < bones.length; i++) {
    const b = bones[i], u = b.userData;
    b.position.set(u.rx, u.ry, u.rz); b.rotation.set(0, 0, 0); b.scale.set(1, 1, 1);
  }
}
