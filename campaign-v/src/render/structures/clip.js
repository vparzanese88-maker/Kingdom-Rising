// STRUCTURES · cutting geometry: construction sites (a rising horizontal cut) and ruins (a jagged cut).
import * as THREE from 'three';
import { noise2 } from './kit.js';

const STRIDE = 11; // px py pz nx ny nz u v r g b

function lerpV(a, b, t, out) { for (let i = 0; i < STRIDE; i++) out[i] = a[i] + (b[i] - a[i]) * t; return out; }

/**
 * Keep the part of a non-indexed geometry where field(x,y,z) ≤ 0.
 * @param {THREE.BufferGeometry} geo  position/normal/uv/color, non-indexed
 * @param {(x:number,y:number,z:number)=>number} field
 * @param {number} [maxEdge] split triangles longer than this before cutting (lets a noisy field bite a jagged edge); 0 = off
 * @param {[number,number,number]} [tint] multiply the surviving vertex colours (soot)
 * @returns {THREE.BufferGeometry|null} null when nothing survives
 */
export function clipGeometry(geo, field, maxEdge = 0, tint = null) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, U = geo.attributes.uv.array, C = geo.attributes.color.array;
  const n = P.length / 9;
  const out = [];
  const stack = [];
  const mk = (i) => { const v = new Float32Array(STRIDE); v[0] = P[i * 3]; v[1] = P[i * 3 + 1]; v[2] = P[i * 3 + 2]; v[3] = N[i * 3]; v[4] = N[i * 3 + 1]; v[5] = N[i * 3 + 2]; v[6] = U[i * 2]; v[7] = U[i * 2 + 1]; v[8] = C[i * 3]; v[9] = C[i * 3 + 1]; v[10] = C[i * 3 + 2]; return v; };
  const emit = (a, b, c) => { for (const v of [a, b, c]) for (let i = 0; i < STRIDE; i++) out.push(v[i]); };
  const me2 = maxEdge * maxEdge;
  for (let t = 0; t < n; t++) {
    stack.push([mk(t * 3), mk(t * 3 + 1), mk(t * 3 + 2), 0]);
    while (stack.length) {
      const [a, b, c, depth] = stack.pop();
      const da = field(a[0], a[1], a[2]), db = field(b[0], b[1], b[2]), dc = field(c[0], c[1], c[2]);
      const allIn = da <= 0 && db <= 0 && dc <= 0, allOut = da > 0 && db > 0 && dc > 0;
      if (maxEdge > 0 && depth < 7) {
        const ab = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2, bc = (b[0] - c[0]) ** 2 + (b[1] - c[1]) ** 2 + (b[2] - c[2]) ** 2, ca = (c[0] - a[0]) ** 2 + (c[1] - a[1]) ** 2 + (c[2] - a[2]) ** 2;
        const mx = Math.max(ab, bc, ca);
        // uniform triangles only need a coarse check; straddling ones are refined down to maxEdge
        if (mx > (allIn || allOut ? me2 * 9 : me2)) {
          const m = new Float32Array(STRIDE);
          if (mx === ab) { lerpV(a, b, 0.5, m); stack.push([a, m, c, depth + 1], [m, b, c, depth + 1]); }
          else if (mx === bc) { lerpV(b, c, 0.5, m); stack.push([a, b, m, depth + 1], [a, m, c, depth + 1]); }
          else { lerpV(c, a, 0.5, m); stack.push([a, b, m, depth + 1], [m, b, c, depth + 1]); }
          continue;
        }
      }
      if (allOut) continue;
      if (allIn) { emit(a, b, c); continue; }
      // Sutherland–Hodgman against field = 0
      const V = [a, b, c], D = [da, db, dc], poly = [];
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3;
        if (D[i] <= 0) poly.push(V[i]);
        if ((D[i] <= 0) !== (D[j] <= 0)) poly.push(lerpV(V[i], V[j], D[i] / (D[i] - D[j]), new Float32Array(STRIDE)));
      }
      for (let i = 1; i + 1 < poly.length; i++) emit(poly[0], poly[i], poly[i + 1]);
    }
  }
  if (!out.length) return null;
  const cnt = out.length / STRIDE;
  const p = new Float32Array(cnt * 3), nn = new Float32Array(cnt * 3), u = new Float32Array(cnt * 2), c = new Float32Array(cnt * 3);
  const tr = tint ? tint[0] : 1, tg = tint ? tint[1] : 1, tb = tint ? tint[2] : 1;
  for (let i = 0; i < cnt; i++) {
    const o = i * STRIDE;
    p[i * 3] = out[o]; p[i * 3 + 1] = out[o + 1]; p[i * 3 + 2] = out[o + 2];
    nn[i * 3] = out[o + 3]; nn[i * 3 + 1] = out[o + 4]; nn[i * 3 + 2] = out[o + 5];
    u[i * 2] = out[o + 6]; u[i * 2 + 1] = out[o + 7];
    c[i * 3] = out[o + 8] * tr; c[i * 3 + 1] = out[o + 9] * tg; c[i * 3 + 2] = out[o + 10] * tb;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

/** Field for a ruin of height h: walls survive to an uneven height, lower toward one collapsed corner. */
export function ruinField(h, seed, w, d) {
  const cx = (noise2(seed * 0.37, 1.7, 3) - 0.5) * w * 0.6, cz = (noise2(2.9, seed * 0.53, 5) - 0.5) * d * 0.6;
  const span = Math.max(w, d) * 0.75 + 1;
  return (x, y, z) => {
    const big = noise2(x * 0.16 + seed, z * 0.16 - seed, 11), med = noise2(x * 0.7, z * 0.7, seed + 17), fine = noise2(x * 2.9, z * 2.9, seed + 31);
    const fall = Math.min(1, Math.hypot(x - cx, z - cz) / span); // the breach
    const cut = h * (0.05 + 0.6 * big * big * (0.35 + 0.65 * fall)) + med * 1.1 + fine * 0.45 - 0.3;
    return y - Math.max(0.25, cut);
  };
}
