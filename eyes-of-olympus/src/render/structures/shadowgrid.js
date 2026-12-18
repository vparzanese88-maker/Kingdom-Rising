// STRUCTURES · block hulls for the far shadow cascades.
// A model's casting geometry, rasterised from above onto a coarse grid (about eight cells across its larger side) and
// rebuilt as stacked blocks: for every cell the highest point of the model over it, the tops merged along rows of equal
// height, a wall wherever a neighbour is lower. Seen from the sun at a distance where one shadow-map texel is as large
// as a cell, its shadow is the model's shadow, for a tenth of the triangles or less. Columns fatten to posts and
// courtyards under a cell fill in, which only the near cascades could resolve anyway (those draw the real models).
// Pure geometry (no WebGL): exported for tests.
import * as THREE from 'three';

const MIN_H = 0.35;  // cells lower than this (paving, plazas, kerbs) cast nothing worth a block
const Q = 0.25;      // heights snap to this (lets neighbouring cells merge)

/**
 * @param {Float32Array|number[]} pos  non-indexed triangle positions (model space, y up, ground at y = 0)
 * @returns {{geo: THREE.BufferGeometry|null, cell: number}} the block hull (position only) and its cell size (m)
 */
export function blockHull(pos) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = 0;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; if (y > top) top = y;
  }
  if (!(x1 > x0) || !(z1 > z0) || top < MIN_H) return { geo: null, cell: 1 };
  const span = Math.max(x1 - x0, z1 - z0), s = Math.min(4, Math.max(1, span / 8));
  const nx = Math.max(1, Math.ceil((x1 - x0) / s - 1e-6)), nz = Math.max(1, Math.ceil((z1 - z0) / s - 1e-6));
  const H = new Float32Array(nx * nz);
  const cellX = (x) => Math.min(nx - 1, Math.max(0, Math.floor((x - x0) / s)));
  const cellZ = (z) => Math.min(nz - 1, Math.max(0, Math.floor((z - z0) / s)));
  const mark = (x, y, z) => { const k = cellZ(z) * nx + cellX(x); if (y > H[k]) H[k] = y; };
  const step = s * 0.5;
  for (let i = 0; i < pos.length; i += 9) {
    const ax = pos[i], ay = pos[i + 1], az = pos[i + 2], bx = pos[i + 3], by = pos[i + 4], bz = pos[i + 5], cx = pos[i + 6], cy = pos[i + 7], cz = pos[i + 8];
    // the edges (walls and posts project to lines: walk them)
    for (const [px, py, pz, qx, qy, qz] of [[ax, ay, az, bx, by, bz], [bx, by, bz, cx, cy, cz], [cx, cy, cz, ax, ay, az]]) {
      const L = Math.hypot(qx - px, qz - pz), n = Math.max(1, Math.ceil(L / step));
      if (L < 1e-3) { mark(px, Math.max(py, qy), pz); continue; }
      for (let k = 0; k <= n; k++) { const t = k / n; mark(px + (qx - px) * t, py + (qy - py) * t, pz + (qz - pz) * t); }
    }
    // the faces: the cell centres they cover, at the height of the face there (roofs, floors, terraces)
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(det) < 1e-6) continue;
    const i0 = cellX(Math.min(ax, bx, cx)), i1 = cellX(Math.max(ax, bx, cx)), j0 = cellZ(Math.min(az, bz, cz)), j1 = cellZ(Math.max(az, bz, cz));
    for (let j = j0; j <= j1; j++) for (let ii = i0; ii <= i1; ii++) {
      const px = x0 + (ii + 0.5) * s, pz = z0 + (j + 0.5) * s;
      const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / det, l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / det, l3 = 1 - l1 - l2;
      if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
      const y = l1 * ay + l2 * by + l3 * cy, k = j * nx + ii;
      if (y > H[k]) H[k] = y;
    }
  }
  for (let k = 0; k < H.length; k++) H[k] = H[k] < MIN_H ? 0 : Math.ceil(H[k] / Q) * Q;

  const out = [];
  const quad = (a, b, c, d) => { out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]); };
  const BASE = -0.3; // walls reach a little under the ground, so no light slips under a block
  const h = (i, j) => (i < 0 || j < 0 || i >= nx || j >= nz ? 0 : H[j * nx + i]);
  for (let j = 0; j < nz; j++) {
    const za = z0 + j * s, zb = za + s;
    // tops: runs of equal height along the row (CCW seen from above: +y normal)
    for (let i = 0; i < nx;) {
      const y = h(i, j);
      let e = i + 1;
      while (e < nx && h(e, j) === y) e++;
      if (y > 0) { const xa = x0 + i * s, xb = x0 + e * s; quad([xa, y, za], [xa, y, zb], [xb, y, zb], [xb, y, za]); }
      i = e;
    }
    for (let i = 0; i < nx; i++) {
      const y = h(i, j); if (y <= 0) continue;
      const xa = x0 + i * s, xb = xa + s;
      // walls facing −x, +x, −z, +z, down to the neighbour's top (or just under the ground)
      let o = h(i - 1, j); if (o < y) { const b = o > 0 ? o : BASE; quad([xa, b, za], [xa, b, zb], [xa, y, zb], [xa, y, za]); }
      o = h(i + 1, j); if (o < y) { const b = o > 0 ? o : BASE; quad([xb, b, zb], [xb, b, za], [xb, y, za], [xb, y, zb]); }
      o = h(i, j - 1); if (o < y) { const b = o > 0 ? o : BASE; quad([xb, b, za], [xa, b, za], [xa, y, za], [xb, y, za]); }
      o = h(i, j + 1); if (o < y) { const b = o > 0 ? o : BASE; quad([xa, b, zb], [xb, b, zb], [xb, y, zb], [xa, y, zb]); }
    }
  }
  if (!out.length) return { geo: null, cell: s };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(out), 3));
  geo.computeBoundingSphere(); geo.computeBoundingBox();
  return { geo, cell: s };
}
