// PROCEDURAL PBR TEXTURE SYNTHESIS — every surface in the game is painted here, in code. Owner: engine.
//
// Pure JS (no three.js, no DOM) so it also runs in node for tests / previews. `synthTexture(name, size)` returns raw
// pixel buffers; materials.js wraps them in THREE.DataTextures.
//
// Each painter fills, per pixel: height h (0..1, for the normal map), an authored sRGB albedo, roughness, ambient
// occlusion and optionally metalness / emissive. All patterns are TILEABLE (integer lattice frequencies, wrapped lookups).
//
// The albedo is then NORMALISED in linear space: stored texel = authored / mean * k. The material colour is set to
// (tint or mean) / k, so a caller's `color` option replaces the surface's average colour while all the painted detail
// (lichen, joints, grain …) survives as relative variation.
//
// Conventions: row 0 is v = 0 (textures are uploaded with flipY = false). "Grain" (wood, bark, fur, thatch, crops,
// planks, tiles running down a roof) runs along V. `tile` in the table is the real-world size in metres one repeat was
// designed for.

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, x) => { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const fract = (v) => v - Math.floor(v);
const TAU = Math.PI * 2;
function ihash(x, y, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Tileable fractal value noise field, S×S floats in 0..1. `freq` = lattice cells across the tile for the first octave. */
function fbmField(S, freq, octaves, seed, ridged = false, gain = 0.5) {
  const out = new Float32Array(S * S);
  const x0 = new Int32Array(S), x1 = new Int32Array(S), tx = new Float32Array(S);
  let amp = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    const F = freq << o;
    if (F > S) break;
    const lat = new Float32Array(F * F);
    for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) lat[j * F + i] = ihash(i, j, seed + o * 131);
    const step = F / S;
    for (let x = 0; x < S; x++) {
      const f = x * step, fi = Math.floor(f), t = f - fi;
      x0[x] = fi % F; x1[x] = (fi + 1) % F; tx[x] = t * t * t * (t * (t * 6 - 15) + 10);
    }
    for (let y = 0; y < S; y++) {
      const r0 = x0[y] * F, r1 = x1[y] * F, ty = tx[y], row = y * S;
      for (let x = 0; x < S; x++) {
        const a = lat[r0 + x0[x]], b = lat[r0 + x1[x]], c = lat[r1 + x0[x]], d = lat[r1 + x1[x]];
        const t = tx[x];
        let v = a + (b - a) * t + (c - a) * ty + (a - b - c + d) * t * ty;
        if (ridged) { v = 1 - Math.abs(v * 2 - 1); v *= v; }
        out[row + x] += v * amp;
      }
    }
    norm += amp; amp *= gain;
  }
  const inv = 1 / (norm || 1);
  for (let i = 0; i < out.length; i++) out[i] *= inv;
  return out;
}

/**
 * Tileable Voronoi with N×N jittered cells. Returns per pixel: f1 (distance to the nearest site, in cell units),
 * edge (exact distance to the nearest cell border, cell units), id (0..1 random per cell), rx/ry (vector from the site).
 */
function voronoiField(S, N, seed, jitter = 0.85) {
  const n = S * S;
  const f1 = new Float32Array(n), edge = new Float32Array(n), id = new Float32Array(n), rx = new Float32Array(n), ry = new Float32Array(n);
  const px = new Float32Array(N * N), py = new Float32Array(N * N), pid = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    px[j * N + i] = 0.5 + (ihash(i, j, seed) - 0.5) * jitter;
    py[j * N + i] = 0.5 + (ihash(i, j, seed + 71) - 0.5) * jitter;
    pid[j * N + i] = ihash(i, j, seed + 977);
  }
  const step = N / S;
  for (let y = 0, k = 0; y < S; y++) {
    const gy = y * step, cy = Math.floor(gy), fy = gy - cy;
    for (let x = 0; x < S; x++, k++) {
      const gx = x * step, cx = Math.floor(gx), fx = gx - cx;
      let best = 1e9, bx = 0, by = 0, bid = 0;
      for (let dj = -1; dj <= 1; dj++) {
        const jj = ((cy + dj) % N + N) % N;
        for (let di = -1; di <= 1; di++) {
          const c = jj * N + ((cx + di) % N + N) % N;
          const vx = di + px[c] - fx, vy = dj + py[c] - fy, d = vx * vx + vy * vy;
          if (d < best) { best = d; bx = vx; by = vy; bid = pid[c]; }
        }
      }
      let e = 1e9;
      for (let dj = -2; dj <= 2; dj++) {
        const jj = ((cy + dj) % N + N) % N;
        for (let di = -2; di <= 2; di++) {
          const c = jj * N + ((cx + di) % N + N) % N;
          const vx = di + px[c] - fx, vy = dj + py[c] - fy;
          const ex = vx - bx, ey = vy - by, l2 = ex * ex + ey * ey;
          if (l2 > 1e-6) { const d = (0.5 * (vx + bx) * ex + 0.5 * (vy + by) * ey) / Math.sqrt(l2); if (d < e) e = d; }
        }
      }
      f1[k] = Math.sqrt(best); edge[k] = e; id[k] = bid; rx[k] = -bx; ry[k] = -by;
    }
  }
  return { f1, edge, id, rx, ry };
}

const bankCache = new Map();
/** Shared tileable noise fields for one texture size (built once, reused by every painter). */
function bank(S) {
  let b = bankCache.get(S);
  if (!b) {
    b = {
      A: fbmField(S, 2, 7, 11),          // macro blotches
      B: fbmField(S, 6, 6, 29),          // mid detail
      C: fbmField(S, 24, 4, 53),         // fine grain
      D: fbmField(S, 4, 6, 97, true),    // ridged veins / furrows
      vor: new Map(),
    };
    bankCache.set(S, b);
  }
  return b;
}
function vor(t, N, seed, jitter) {
  const key = N + '/' + seed + '/' + jitter;
  let v = t.bank.vor.get(key);
  if (!v) { v = voronoiField(t.S, N, seed, jitter); t.bank.vor.set(key, v); }
  return v;
}

// ── painter helpers (operate on the context `t`: arrays h,r,g,b,rough,ao and optional metal, er,eg,eb) ──
function setc(t, i, c, k = 1) { t.r[i] = c[0] * k; t.g[i] = c[1] * k; t.b[i] = c[2] * k; }
function mixc(t, i, c1, c2, f) { t.r[i] = c1[0] + (c2[0] - c1[0]) * f; t.g[i] = c1[1] + (c2[1] - c1[1]) * f; t.b[i] = c1[2] + (c2[2] - c1[2]) * f; }
function tint(t, i, c, f) { t.r[i] += (c[0] - t.r[i]) * f; t.g[i] += (c[1] - t.g[i]) * f; t.b[i] += (c[2] - t.b[i]) * f; }
function mulc(t, i, k) { t.r[i] *= k; t.g[i] *= k; t.b[i] *= k; }
/** warm (>0) / cool (<0) hue nudge */
function warm(t, i, k) { t.r[i] *= 1 + k; t.b[i] *= 1 - k; }
/** Iterate all pixels: fn(i, x, y, u, v). */
function each(t, fn) { const S = t.S, inv = 1 / S; for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) fn(i, x, y, x * inv, y * inv); }
/** wrapped sample of a bank field at integer pixel coords */
function at(t, F, x, y) { return F[((y & t.M) * t.S) + (x & t.M)]; }

/** Coursed blocks. Returns via `o`: e (distance to nearest joint, tile units), id (0..1), fx, fy (0..1 inside block), row, lenU. */
function blocks(u, v, rows, minCols, maxCols, seed, o) {
  const gv = v * rows, row = Math.floor(gv) % rows, fy = gv - Math.floor(gv);
  const cols = minCols + Math.floor(ihash(row, 7, seed) * (maxCols - minCols + 1));
  const gu = fract(u + ihash(row, 13, seed)) * cols, col = Math.floor(gu) % cols, fx = gu - Math.floor(gu);
  const ex = Math.min(fx, 1 - fx) / cols, ey = Math.min(fy, 1 - fy) / rows;
  o.e = Math.min(ex, ey); o.ex = ex; o.ey = ey; o.fx = fx; o.fy = fy; o.row = row; o.col = col;
  o.id = ihash(col, row, seed + 5); o.id2 = ihash(col, row, seed + 91);
  return o;
}
/** Overlapping scales / feathers in staggered rows; the row above overlaps the row below. Writes d (0 centre → 1 rim), du, dv, id. */
function scalesAt(u, v, cols, rows, rx, ry, seed, o) {
  o.d = 2; o.id = 0; o.du = 0; o.dv = 0;
  const gv = v * rows, j0 = Math.floor(gv);
  for (let k = 3; k >= 0; k--) { // highest row first: it lies on top
    const j = j0 + k, jr = ((j % rows) + rows) % rows;
    const gu = u * cols + (jr & 1 ? 0.5 : 0), ci = Math.round(gu - 0.5), du = (gu - 0.5 - ci);
    const dv = (j + 1) - gv; // distance below the scale's root (in row units)
    if (dv < 0) continue;
    const d = Math.sqrt((du / rx) * (du / rx) + (dv / ry) * (dv / ry));
    if (d < 1) { o.d = d; o.du = du / rx; o.dv = dv / ry; o.id = ihash(((ci % cols) + cols) % cols, jr, seed); return o; }
  }
  return o;
}

const P = {};

P.stone_rough = (t) => {
  const { A, B, C, D } = t.bank, c1 = hex(0x6f6a62), c2 = hex(0x9a9486), c3 = hex(0xa89c84), ck = hex(0x34312d);
  each(t, (i, x, y) => {
    const a = A[i], b = at(t, B, x + 90, y + 37), c = C[i], d = D[i];
    const m1 = smooth(0.5, 0.62, at(t, A, x + 301, y + 140)), m2 = smooth(0.52, 0.64, at(t, A, x + 77, y + 390));
    const crk = (1 - smooth(0.003, 0.014, Math.abs(at(t, A, x + 181, y + 77) - 0.5 + (b - 0.5) * 0.12))) * m1;
    const cr2 = (1 - smooth(0.0, 0.01, Math.abs(at(t, A, x + 300, y + 411) - 0.47 + (c - 0.5) * 0.05))) * m2;
    const k = Math.max(crk, cr2 * 0.7);
    t.h[i] = a * 0.4 + b * 0.3 + c * 0.14 + d * 0.3 - k * 0.3;
    mixc(t, i, c1, c2, smooth(0.3, 0.72, a * 0.6 + b * 0.4)); tint(t, i, c3, smooth(0.5, 0.8, d) * 0.45);
    mulc(t, i, 0.84 + 0.32 * c); warm(t, i, (b - 0.5) * 0.08); tint(t, i, ck, k * 0.75);
    t.rough[i] = 0.9 + 0.09 * c; t.ao[i] = 1 - k * 0.55 - (1 - smooth(0.25, 0.6, t.h[i])) * 0.22;
  });
};

P.stone_megalith = (t) => {
  const { A, B, C, D } = t.bank, V = vor(t, 22, 3, 0.9);
  const c1 = hex(0x6d6c69), c2 = hex(0x92908a), lichY = hex(0xb09a3c), lichG = hex(0x9aa58c), lichW = hex(0xc9c8b8), dark = hex(0x3d3b38);
  each(t, (i, x, y) => {
    const a = A[i], b = B[i], c = C[i];
    const pit = V.id[i] > 0.9 ? smooth(0.2 + V.id[i] * 0.2, 0.05, V.f1[i]) : 0;
    const streak = smooth(0.52, 0.8, at(t, B, x * 6 + 40, y + 200)) * smooth(0.3, 0.7, at(t, A, x + 250, y + 90));
    let h = a * 0.5 + b * 0.28 + c * 0.1 + D[i] * 0.12 - pit * 0.22;
    mixc(t, i, c1, c2, smooth(0.25, 0.75, a * 0.55 + b * 0.45)); mulc(t, i, 0.88 + 0.24 * c); warm(t, i, (at(t, A, x + 133, y + 301) - 0.5) * 0.1);
    tint(t, i, dark, streak * 0.38 + pit * 0.5);
    const ly = smooth(0.6, 0.66, at(t, B, x + 311, y + 17) * 0.75 + c * 0.25) * smooth(0.45, 0.6, at(t, A, x + 77, y + 150));
    const lg = smooth(0.57, 0.64, at(t, B, x + 55, y + 371) * 0.7 + at(t, C, x + 9, y + 60) * 0.3) * (1 - ly);
    const lw = smooth(0.66, 0.7, at(t, B, x + 201, y + 251) * 0.6 + c * 0.4) * (1 - ly) * (1 - lg);
    tint(t, i, lichY, ly * 0.8); tint(t, i, lichG, lg * 0.7); tint(t, i, lichW, lw * 0.7);
    h += (ly + lg + lw) * 0.05 * (0.5 + c);
    t.h[i] = h; t.rough[i] = 0.86 + 0.1 * c + (ly + lg) * 0.04; t.ao[i] = 1 - pit * 0.5 - (1 - smooth(0.2, 0.55, h)) * 0.2;
  });
};

P.stone_ashlar = (t) => {
  const { A, B, C } = t.bank, o = {}, c1 = hex(0x9d9585), c2 = hex(0xb3ab98), stain = hex(0x5e594f), joint = hex(0x2f2c28);
  each(t, (i, x, y, u, v) => {
    blocks(u, v, 5, 2, 3, 21, o);
    const c = C[i], b = B[i];
    const chip = smooth(0.62, 0.9, at(t, C, x + 60, y + 190)) * 0.006 + smooth(0.6, 0.9, b) * 0.003;
    const e = o.e - chip, jt = 1 - smooth(0.0025, 0.0065, e), bevel = smooth(0.002, 0.02, e);
    // tooling: fine chisel lines, direction and strength vary per block
    const ang = o.id2 < 0.3 ? 0.6 : 0, tool = Math.sin((v * Math.cos(ang) + u * Math.sin(ang)) * TAU * 150 + o.id * 40) * 0.5 + 0.5;
    let h = 0.55 + bevel * 0.4 + (tool - 0.5) * 0.018 * (0.3 + o.id2) + (c - 0.5) * 0.08 + (b - 0.5) * 0.06 + (o.id - 0.5) * 0.06;
    h -= jt * 0.5;
    mixc(t, i, c1, c2, o.id); mulc(t, i, 0.9 + 0.2 * (A[i] * 0.5 + c * 0.5)); warm(t, i, (o.id2 - 0.5) * 0.07);
    // grime gathers under the top joint of each block and in the pores
    const drip = smooth(0.75, 1.0, o.fy) * smooth(0.4, 0.75, at(t, B, x * 5 + 17, y + 3)) * 0.4;
    tint(t, i, stain, drip + (1 - bevel) * 0.25 + smooth(0.68, 0.8, c) * 0.12); tint(t, i, joint, jt * 0.9);
    t.h[i] = h; t.rough[i] = 0.82 + 0.12 * c + jt * 0.06; t.ao[i] = 1 - jt * 0.65 - (1 - bevel) * 0.12;
  });
};

P.cyclopean = (t) => {
  const { A, B, C, D } = t.bank, V = vor(t, 4, 9, 0.95), c1 = hex(0x79756c), c2 = hex(0x9a9486), joint = hex(0x262421), lich = hex(0x8f9a78);
  each(t, (i, x, y) => {
    const e = V.edge[i] - (at(t, B, x + 5, y + 99) - 0.5) * 0.02, id = V.id[i], c = C[i], b = B[i];
    const jt = 1 - smooth(0.008, 0.024, e), pillow = Math.pow(smooth(0.0, 0.3, e), 0.6);
    let h = 0.25 + pillow * 0.55 + (b - 0.5) * 0.14 + (c - 0.5) * 0.08 + D[i] * 0.06 - jt * 0.35;
    mixc(t, i, c1, c2, fract(id * 7.31)); mulc(t, i, 0.86 + 0.28 * (b * 0.6 + c * 0.4)); warm(t, i, (id - 0.5) * 0.12);
    tint(t, i, lich, smooth(0.66, 0.72, at(t, B, x + 300, y + 120) * 0.7 + c * 0.3) * 0.5);
    tint(t, i, joint, jt * 0.92 + (1 - pillow) * 0.2);
    t.h[i] = h; t.rough[i] = 0.9 + 0.08 * c; t.ao[i] = 1 - jt * 0.7 - (1 - pillow) * 0.2;
  });
};

function marble(t, polished) {
  const { A, B, C, D } = t.bank, w = hex(0xeeeae0), cloud = hex(0xd9d6cf), vein = hex(0x8f8f8c), gold = hex(0xb79a6a), S = t.S;
  each(t, (i, x, y) => {
    const wx = Math.round((at(t, B, x + 40, y + 300) - 0.5) * S * 0.22), wy = Math.round((at(t, B, x + 310, y + 50) - 0.5) * S * 0.22);
    const m1 = at(t, A, x + wx, y + wy), m2 = at(t, A, x + 200 + wy, y + 90 + wx), m3 = at(t, B, x + wx * 2, y + wy * 2);
    const v1 = 1 - smooth(0.0, 0.035, Math.abs(m1 - 0.5)), v2 = 1 - smooth(0.0, 0.018, Math.abs(m2 - 0.46)), v3 = 1 - smooth(0.0, 0.02, Math.abs(m3 - 0.52));
    mixc(t, i, w, cloud, smooth(0.35, 0.75, A[i] * 0.6 + D[i] * 0.4) * 0.8);
    tint(t, i, vein, v1 * 0.5 * (0.4 + B[i]) + v3 * 0.22); tint(t, i, gold, v2 * 0.38);
    mulc(t, i, 0.97 + 0.06 * C[i]);
    const vv = Math.max(v1 * 0.6, v2 * 0.5, v3 * 0.3);
    if (!polished) tint(t, i, hex(0x8d877b), smooth(0.6, 0.85, at(t, B, x * 4 + 9, y + 77)) * smooth(0.5, 0.8, at(t, A, x + 70, y + 230)) * 0.16); // faint rain weathering
    t.h[i] = 0.5 - vv * (polished ? 0.04 : 0.12) + (C[i] - 0.5) * (polished ? 0.01 : 0.06);
    t.rough[i] = polished ? 0.16 + vv * 0.1 + C[i] * 0.05 : 0.46 + C[i] * 0.14 + vv * 0.08;
    t.ao[i] = 1 - vv * 0.12;
  });
}
P.marble = (t) => marble(t, false);
P.marble_polished = (t) => marble(t, true);

P.plaster = (t) => {
  const { A, B, C } = t.bank, V = vor(t, 3, 31, 1), c1 = hex(0xe9e2d2), c2 = hex(0xd6ccb8), stain = hex(0x9a8d76), crack = hex(0x5f574b);
  each(t, (i, x, y) => {
    const a = A[i], b = B[i], c = C[i];
    const cm = smooth(0.5, 0.62, at(t, A, x + 150, y + 60)), ck = (1 - smooth(0.002, 0.007, V.edge[i] + (b - 0.5) * 0.02)) * cm;
    const flake = smooth(0.7, 0.74, at(t, B, x + 400, y + 210) * 0.8 + c * 0.2); // patches where the skim coat has fallen away
    mixc(t, i, c1, c2, smooth(0.3, 0.7, a)); mulc(t, i, 0.95 + 0.08 * c);
    tint(t, i, stain, smooth(0.55, 0.85, at(t, B, x * 4 + 3, y + 140)) * smooth(0.4, 0.7, a) * 0.22 + flake * 0.35); tint(t, i, crack, ck * 0.7);
    t.h[i] = 0.5 + (a - 0.5) * 0.3 + (b - 0.5) * 0.16 + (c - 0.5) * 0.07 - ck * 0.2 - flake * 0.1;
    t.rough[i] = 0.86 + 0.1 * c; t.ao[i] = 1 - ck * 0.4 - flake * 0.1;
  });
};

P.mudbrick = (t) => {
  const { A, B, C } = t.bank, o = {}, c1 = hex(0x9c7c56), c2 = hex(0xb39268), mud = hex(0x7d6244), straw = hex(0xd4bc84);
  each(t, (i, x, y, u, v) => {
    blocks(u, v, 8, 3, 3, 44, o);
    const b = B[i], c = C[i];
    const e = o.e - smooth(0.5, 0.9, b) * 0.008, jt = 1 - smooth(0.003, 0.012, e), round = smooth(0.0, 0.03, e);
    const fl = smooth(0.7, 0.76, at(t, C, x + 31, y * 5 + 7)) * smooth(0.45, 0.6, at(t, B, x + 99, y + 400));
    mixc(t, i, c1, c2, o.id); mulc(t, i, 0.88 + 0.24 * (b * 0.5 + c * 0.5)); warm(t, i, (o.id2 - 0.5) * 0.06);
    tint(t, i, mud, jt * 0.7 + (1 - round) * 0.2); tint(t, i, straw, fl * 0.55 * (1 - jt));
    t.h[i] = 0.3 + round * 0.4 + (b - 0.5) * 0.2 + (c - 0.5) * 0.14 + (A[i] - 0.5) * 0.1 - jt * 0.18 + fl * 0.04;
    t.rough[i] = 0.93 + 0.06 * c; t.ao[i] = 1 - jt * 0.4 - (1 - round) * 0.12;
  });
};

P.wattle = (t) => {
  const { A, B, C } = t.bank, rod1 = hex(0x8a6f48), rod2 = hex(0xa98c5c), stake = hex(0x5d4830), gap = hex(0x231a12), daub = hex(0xa58c66);
  const ROWS = 12, STAKES = 4;
  each(t, (i, x, y, u, v) => {
    const gv = v * ROWS, j = Math.floor(gv), fy = gv - j, idr = ihash(j % ROWS, 3, 8);
    const prof = Math.sqrt(Math.max(0, 1 - (2 * fy - 1) * (2 * fy - 1)));
    const wave = Math.sin(u * TAU * STAKES * 0.5 + (j & 1 ? Math.PI : 0)); // rod passes in front (+) / behind (−) successive stakes
    const hr = prof * (0.58 + 0.34 * wave);
    const su = fract(u * STAKES), sprof = Math.sqrt(Math.max(0, 1 - Math.pow((su - 0.5) / 0.16, 2)));
    const hs = sprof * 0.62;
    const c = C[i], b = at(t, B, x * 3, y + j * 40);
    if (hr >= hs) { mixc(t, i, rod1, rod2, idr); mulc(t, i, (0.72 + 0.4 * prof) * (0.85 + 0.3 * b)); t.h[i] = hr + (c - 0.5) * 0.05; } else { setc(t, i, stake, 0.75 + 0.4 * sprof); mulc(t, i, 0.85 + 0.3 * c); t.h[i] = hs; }
    const dark = 1 - smooth(0.12, 0.4, Math.max(hr, hs));
    tint(t, i, gap, dark * 0.85);
    const dm = smooth(0.56, 0.64, A[i] * 0.7 + at(t, B, x + 90, y + 33) * 0.3); // daub smeared over the weave
    tint(t, i, daub, dm * 0.85); mulc(t, i, 1 - dm * 0.1 * (1 - c));
    t.h[i] = t.h[i] * (1 - dm) + dm * (0.78 + (b - 0.5) * 0.2 + (c - 0.5) * 0.1);
    t.rough[i] = 0.9 + 0.08 * c; t.ao[i] = 1 - dark * 0.6 * (1 - dm);
  });
};

P.wood = (t) => {
  const { A, B, C } = t.bank, c1 = hex(0x5f4329), c2 = hex(0x8e6a43), c3 = hex(0xa98458), ck = hex(0x2b1d11);
  each(t, (i, x, y, u) => {
    const a = A[i], fib = at(t, C, x * 4, y), fib2 = at(t, B, x * 8 + 13, y);
    const ring = Math.sin((u * 9 + (a - 0.5) * 2.6 + (fib2 - 0.5) * 0.5) * TAU) * 0.5 + 0.5;
    const crack = (1 - smooth(0.0, 0.03, Math.abs(at(t, B, x * 6 + 200, y + 50) - 0.5))) * smooth(0.55, 0.75, at(t, A, x * 2 + 60, y + 300));
    mixc(t, i, c1, c2, ring * 0.7 + fib * 0.3); tint(t, i, c3, smooth(0.6, 0.9, fib2) * 0.35); mulc(t, i, 0.86 + 0.28 * fib); tint(t, i, ck, crack * 0.8);
    t.h[i] = 0.5 + (ring - 0.5) * 0.16 + (fib - 0.5) * 0.3 + (fib2 - 0.5) * 0.14 - crack * 0.35;
    t.rough[i] = 0.78 + 0.14 * fib; t.ao[i] = 1 - crack * 0.5;
  });
};

P.wood_planks = (t) => {
  const { A, B, C } = t.bank, c1 = hex(0x6b4c2e), c2 = hex(0x97724a), gap = hex(0x1c130b), nail = hex(0x2a2622);
  const N = 4;
  each(t, (i, x, y, u, v) => {
    const gu = u * N, p = Math.floor(gu), fx = gu - p, id = ihash(p, 1, 60), id2 = ihash(p, 2, 60), ox = Math.floor(id * 977), oy = Math.floor(id2 * 733);
    const a = at(t, A, x + ox, y + oy), fib = at(t, C, x * 4 + ox, y + oy), fib2 = at(t, B, x * 8 + ox, y + oy);
    const ring = Math.sin((fx * 2.6 + (a - 0.5) * 3 + id * 5) * TAU) * 0.5 + 0.5;
    const ex = Math.min(fx, 1 - fx) / N, butt = Math.abs(fract(v - id2) - 0.5), eb = 0.5 - butt; // one butt joint per plank per tile
    const e = Math.min(ex, eb), g = 1 - smooth(0.002, 0.008, e), bev = smooth(0.0, 0.02, e);
    // a knot on some planks
    const kx = (fx - 0.3 - id2 * 0.4) * 3.2, ky = (fract(v - id * 0.77) - 0.5) * 9, kd = Math.sqrt(kx * kx + ky * ky), knot = id > 0.45 ? 1 - smooth(0.25, 0.5, kd) : 0, kring = id > 0.45 ? (Math.sin(kd * 22) * 0.5 + 0.5) * smooth(1.4, 0.4, kd) : 0;
    const nd = Math.hypot((fx - 0.5) * 256 / N, (eb - 0.03) * 256), nl = 1 - smooth(1.6, 2.6, nd);
    mixc(t, i, c1, c2, ring * 0.6 + fib * 0.4); mulc(t, i, (0.8 + 0.3 * id) * (0.88 + 0.24 * fib2)); warm(t, i, (id2 - 0.5) * 0.08);
    tint(t, i, c1, kring * 0.4); tint(t, i, gap, Math.max(g * 0.92, knot * 0.7)); tint(t, i, nail, nl * 0.9);
    t.h[i] = 0.35 + bev * 0.3 + (ring - 0.5) * 0.1 + (fib - 0.5) * 0.22 + (id - 0.5) * 0.12 - g * 0.4 - knot * 0.12 + nl * 0.1;
    t.rough[i] = 0.76 + 0.14 * fib + g * 0.08; t.ao[i] = 1 - g * 0.65 - knot * 0.2;
  });
};

P.thatch = (t) => {
  const { A, B, C } = t.bank, c1 = hex(0x8a733c), c2 = hex(0xc4aa62), c3 = hex(0xddc98a), dark = hex(0x3b2f18);
  each(t, (i, x, y, u, v) => {
    const s1 = at(t, C, x * 5, y), s2 = at(t, B, x * 14 + 7, y), s3 = at(t, C, x * 9 + 100, y + 50);
    const rag = (at(t, B, x * 3 + 60, 40) - 0.5) * 0.16; // ragged course edges
    const fv = fract(v * 3 + rag), lap = 1 - fv; // lap = 1 at the top of a course (hidden under the next one up)
    const sh = smooth(0.78, 1.0, fv);
    mixc(t, i, c1, c2, s1 * 0.6 + s2 * 0.4); tint(t, i, c3, smooth(0.62, 0.85, s3) * 0.6); mulc(t, i, 0.8 + 0.3 * A[i]);
    tint(t, i, dark, sh * 0.6 + smooth(0.62, 0.3, s1 * 0.5 + s3 * 0.5) * 0.4);
    t.h[i] = lap * 0.45 + s1 * 0.3 + s2 * 0.2 + s3 * 0.15;
    t.rough[i] = 0.95; t.ao[i] = 1 - sh * 0.5 - smooth(0.6, 0.3, s1) * 0.2;
  });
};

P.terracotta_tiles = (t) => {
  const { A, B, C } = t.bank, c1 = hex(0xa24c30), c2 = hex(0xc76a42), c3 = hex(0xd18a5c), soot = hex(0x4a3328), lich = hex(0xb9b08a);
  const COLS = 4, ROWS = 3;
  each(t, (i, x, y, u, v) => {
    const gu = u * COLS, col = Math.floor(gu), fu = gu - col;
    const cover = Math.abs(fu - 0.5) < 0.21;
    const prof = cover ? Math.sqrt(Math.max(0, 1 - Math.pow((fu - 0.5) / 0.21, 2))) : 0;
    const stag = cover ? 0.5 : 0;                        // covers and pans overlap at different heights up the slope
    const gv = v * ROWS + stag, row = Math.floor(gv), fv = gv - row;
    const id = ihash(col * 2 + (cover ? 1 : 0), row % ROWS, 77), id2 = ihash(col, (row % ROWS) + 9, 78);
    const lipE = smooth(0.0, 0.05, fv), under = smooth(0.86, 1.0, fv); // lower lip of a tile; shadow under the next tile up
    const pan = cover ? 0 : 0.12 + smooth(0.2, 0.0, Math.min(fu, 1 - fu) - 0.0) * 0.06;
    const b = B[i], c = C[i];
    mixc(t, i, c1, c2, id); tint(t, i, c3, smooth(0.6, 0.95, id2) * 0.5); mulc(t, i, 0.86 + 0.26 * (b * 0.5 + c * 0.5));
    tint(t, i, soot, (1 - lipE) * 0.45 + under * 0.5 + (cover ? 0 : 0.18) + smooth(0.55, 0.8, at(t, A, x + 50, y + 77)) * 0.28);
    tint(t, i, lich, smooth(0.7, 0.76, at(t, B, x + 222, y + 131) * 0.7 + c * 0.3) * 0.5);
    t.h[i] = (cover ? 0.42 + prof * 0.5 : pan) + (1 - fv) * 0.12 - (1 - lipE) * 0.1 + (c - 0.5) * 0.04;
    t.rough[i] = 0.74 + 0.16 * c; t.ao[i] = 1 - under * 0.45 - (cover ? (1 - prof) * 0.35 : 0.15) - (1 - lipE) * 0.2;
  });
};

function metalBase(t, i, x, y, dent, scratch) {
  const { A, B, C } = t.bank;
  const sc = at(t, C, x, y * 6) * 0.6 + at(t, C, x * 6 + 91, y + 13) * 0.4;
  return 0.5 + (dent - 0.5) + (sc - 0.5) * scratch + (A[i] - 0.5) * 0.1 + (B[i] - 0.5) * 0.05;
}
P.bronze = (t) => {
  const { A, B, C } = t.bank, V = vor(t, 9, 14, 1), c1 = hex(0xb9803c), c2 = hex(0x8f5f2c), dk = hex(0x4a3320);
  each(t, (i, x, y) => {
    const dent = 0.5 - smooth(0.6, 0.0, V.f1[i]) * 0.07 * (0.3 + V.id[i]);
    const tar = smooth(0.5, 0.78, A[i] * 0.55 + at(t, B, x + 70, y + 190) * 0.45);
    t.h[i] = metalBase(t, i, x, y, dent, 0.1);
    mixc(t, i, c1, c2, tar * 0.7); tint(t, i, dk, smooth(0.6, 0.9, at(t, B, x + 300, y + 30)) * 0.3); mulc(t, i, 0.94 + 0.12 * C[i]);
    t.rough[i] = 0.26 + tar * 0.22 + C[i] * 0.1; t.ao[i] = 1; t.metal[i] = 1;
  });
};
P.bronze_patina = (t) => {
  const { A, B, C, D } = t.bank, V = vor(t, 9, 14, 1), br = hex(0x9a6a34), p1 = hex(0x4f9482), p2 = hex(0x7db8a0), p3 = hex(0x2f6a5e);
  each(t, (i, x, y) => {
    const dent = 0.5 - smooth(0.5, 0.0, V.f1[i]) * 0.14;
    const drip = at(t, B, x * 6 + 11, y + 5);
    const pm = smooth(0.36, 0.58, A[i] * 0.45 + at(t, B, x + 140, y + 260) * 0.3 + drip * 0.25 + (0.5 - dent) * 0.8);
    const c = C[i];
    mixc(t, i, p1, p2, smooth(0.3, 0.8, at(t, B, x + 9, y + 400) * 0.6 + c * 0.4)); tint(t, i, p3, smooth(0.5, 0.8, D[i]) * 0.5);
    tint(t, i, br, 1 - pm); mulc(t, i, 0.9 + 0.18 * c);
    t.h[i] = metalBase(t, i, x, y, dent, 0.06) + pm * 0.06 * c;
    t.rough[i] = 0.36 + pm * 0.5 + c * 0.08; t.ao[i] = 1 - pm * 0.08; t.metal[i] = 1 - pm * 0.92;
  });
};
P.gold = (t) => {
  const { A, C } = t.bank, V = vor(t, 11, 19, 1), c1 = hex(0xe8c55a), c2 = hex(0xc99c3e);
  each(t, (i, x, y) => {
    const dent = 0.5 - smooth(0.5, 0.0, V.f1[i]) * 0.08 * V.id[i];
    t.h[i] = metalBase(t, i, x, y, dent, 0.05);
    mixc(t, i, c1, c2, smooth(0.35, 0.8, A[i]) * 0.6); mulc(t, i, 0.96 + 0.08 * C[i]);
    t.rough[i] = 0.2 + C[i] * 0.1 + smooth(0.5, 0.8, A[i]) * 0.06; t.ao[i] = 1; t.metal[i] = 1;
  });
};
P.iron = (t) => {
  const { A, B, C } = t.bank, V = vor(t, 26, 23, 1), c1 = hex(0x4d5054), c2 = hex(0x64676b), r1 = hex(0x7a4326), r2 = hex(0xa8612f);
  each(t, (i, x, y) => {
    const pit = V.id[i] > 0.88 ? smooth(0.3, 0.05, V.f1[i]) : 0;
    const rust = smooth(0.6, 0.7, at(t, B, x + 77, y + 311) * 0.6 + A[i] * 0.25 + C[i] * 0.15 + pit * 0.1);
    t.h[i] = metalBase(t, i, x, y, 0.5 - pit * 0.12, 0.14) + rust * 0.05 * C[i];
    mixc(t, i, c1, c2, B[i]); mulc(t, i, 0.9 + 0.2 * C[i]);
    if (rust > 0) { const rc = [r1[0] + (r2[0] - r1[0]) * C[i], r1[1] + (r2[1] - r1[1]) * C[i], r1[2] + (r2[2] - r1[2]) * C[i]]; tint(t, i, rc, rust * 0.9); }
    t.rough[i] = 0.42 + C[i] * 0.16 + rust * 0.4; t.ao[i] = 1 - pit * 0.3; t.metal[i] = 1 - rust * 0.95;
  });
};

function weave(t, T, twill, c1, c2, fuzz, rough) {
  const { A, B, C } = t.bank;
  each(t, (i, x, y, u, v) => {
    const gu = u * T, gv = v * T, cx = Math.floor(gu), cy = Math.floor(gv), fx = gu - cx, fy = gv - cy;
    const over = twill ? ((cx + cy) % 4 < 2) : ((cx + cy) & 1) === 0;
    const hx = Math.sin(fx * Math.PI), hy = Math.sin(fy * Math.PI);
    const slub = at(t, B, x, y * 7 + cx * 13) * 0.5 + at(t, B, x * 7 + cy * 17, y) * 0.5;
    const hgt = over ? hy * (0.55 + 0.45 * hx) : hx * (0.55 + 0.45 * hy);
    const thread = over ? ihash(cy % T, 1, 5) : ihash(cx % T, 2, 5);
    mixc(t, i, c1, c2, thread * 0.6 + slub * 0.4); mulc(t, i, (0.72 + 0.34 * hgt) * (0.92 + 0.16 * A[i]));
    const f = (C[i] - 0.5) * fuzz;
    mulc(t, i, 1 + f);
    t.h[i] = hgt * (1 - fuzz) + C[i] * fuzz + (slub - 0.5) * 0.15; t.rough[i] = rough + 0.06 * C[i]; t.ao[i] = 0.75 + 0.25 * hgt;
  });
}
P.cloth_linen = (t) => weave(t, t.S / 8, false, hex(0xcfc7b2), hex(0xe4ddca), 0.25, 0.9);
P.cloth_wool = (t) => weave(t, t.S / 8, true, hex(0xa89878), hex(0xc7b896), 0.6, 0.94);

P.leather = (t) => {
  const { A, B, C, D } = t.bank, V = vor(t, Math.round(t.S / 9), 41, 0.9), c1 = hex(0x5c3f28), c2 = hex(0x7a5636), wear = hex(0x9a7650), dk = hex(0x2c1c10);
  each(t, (i, x, y) => {
    const cr = 1 - smooth(0.02, 0.14, V.edge[i]), wr = 1 - smooth(0.0, 0.05, Math.abs(D[i] - 0.35));
    mixc(t, i, c1, c2, A[i] * 0.6 + V.id[i] * 0.4); tint(t, i, wear, smooth(0.55, 0.8, at(t, B, x + 60, y + 60)) * 0.35); tint(t, i, dk, cr * 0.35 + wr * 0.3);
    mulc(t, i, 0.92 + 0.16 * C[i]);
    t.h[i] = 0.5 + (1 - cr) * 0.25 - wr * 0.25 + (B[i] - 0.5) * 0.2; t.rough[i] = 0.62 + cr * 0.2 + C[i] * 0.1; t.ao[i] = 1 - cr * 0.25 - wr * 0.2;
  });
};

P.skin = (t) => {
  const { A, B, C } = t.bank, V = vor(t, Math.round(t.S / 7), 47, 0.9), c1 = hex(0xc9a686), c2 = hex(0xd2ae90), red = hex(0xc08a70);
  each(t, (i, x, y) => {
    const cr = 1 - smooth(0.0, 0.16, V.edge[i]);
    mixc(t, i, c1, c2, A[i]); tint(t, i, red, smooth(0.5, 0.85, at(t, B, x + 120, y + 40)) * 0.14); mulc(t, i, 0.975 + 0.05 * C[i] - cr * 0.035);
    t.h[i] = 0.5 - cr * 0.22 + (C[i] - 0.5) * 0.12 + (B[i] - 0.5) * 0.1; t.rough[i] = 0.56 + C[i] * 0.12 + cr * 0.06; t.ao[i] = 1 - cr * 0.08;
  });
};

P.fur = (t) => {
  const { A, B, C } = t.bank, c1 = hex(0x4d3f31), c2 = hex(0x7d6a54), tip = hex(0xa5917a);
  each(t, (i, x, y) => {
    const s1 = at(t, C, x * 4, y), s2 = at(t, B, x * 12 + 5, y), s3 = at(t, C, x * 7 + 70, y + 31), cl = at(t, B, x + 200, y + 90);
    const h = s1 * 0.45 + s2 * 0.3 + s3 * 0.25;
    mixc(t, i, c1, c2, h * 0.7 + A[i] * 0.3); tint(t, i, tip, smooth(0.62, 0.85, s3) * 0.5); mulc(t, i, 0.7 + 0.5 * smooth(0.25, 0.75, h) * (0.8 + 0.4 * cl));
    t.h[i] = h * 0.8 + cl * 0.2; t.rough[i] = 0.9 + 0.08 * s1; t.ao[i] = 0.7 + 0.3 * smooth(0.3, 0.65, h);
  });
};

P.feather = (t) => {
  const { A, C } = t.bank, o = {}, c1 = hex(0x6f6250), c2 = hex(0x9b8a70), edge = hex(0x3d3428), shaft = hex(0xcbbf9f);
  each(t, (i, x, y, u, v) => {
    scalesAt(u, v, 3, 4, 0.56, 1.9, 51, o);
    if (o.d > 1) { setc(t, i, edge); t.h[i] = 0; t.rough[i] = 0.9; t.ao[i] = 0.5; return; }
    const barb = Math.sin((o.dv * 26 + Math.abs(o.du) * 15) * TAU * 0.5) * 0.5 + 0.5, sh = 1 - smooth(0.0, 0.07, Math.abs(o.du));
    const rim = smooth(0.7, 1.0, o.d);
    mixc(t, i, c1, c2, o.id * 0.6 + A[i] * 0.4); mulc(t, i, 0.82 + 0.26 * barb); tint(t, i, shaft, sh * 0.7 * smooth(1.0, 0.5, o.d)); tint(t, i, edge, rim * 0.6 + smooth(0.15, 0.0, o.dv) * 0.5);
    mulc(t, i, 0.94 + 0.12 * C[i]);
    t.h[i] = 0.3 + (1 - o.d) * 0.4 + (barb - 0.5) * 0.12 + sh * 0.15 + (1 - Math.abs(o.du)) * 0.1; t.rough[i] = 0.72 + 0.16 * barb; t.ao[i] = 1 - rim * 0.3 - smooth(0.2, 0.0, o.dv) * 0.3;
  });
};

P.scales = (t) => {
  const { A, C } = t.bank, o = {}, c1 = hex(0x2f4a38), c2 = hex(0x52745a), rimc = hex(0x16231b), hi = hex(0x8aa487);
  each(t, (i, x, y, u, v) => {
    scalesAt(u, v, 6, 7, 0.6, 1.55, 61, o);
    if (o.d > 1) { setc(t, i, rimc); t.h[i] = 0; t.rough[i] = 0.7; t.ao[i] = 0.45; return; }
    const dome = Math.sqrt(1 - o.d * o.d), rim = smooth(0.72, 1.0, o.d), keel = 1 - smooth(0.0, 0.12, Math.abs(o.du));
    mixc(t, i, c1, c2, o.id * 0.7 + A[i] * 0.3); tint(t, i, hi, keel * 0.25 * dome + smooth(0.75, 1, o.id) * 0.2); tint(t, i, rimc, rim * 0.75 + smooth(0.2, 0.0, o.dv) * 0.5);
    mulc(t, i, 0.92 + 0.16 * C[i]);
    t.h[i] = 0.15 + dome * 0.6 + keel * 0.12 * dome + (1 - o.dv) * 0.1; t.rough[i] = 0.34 + rim * 0.3 + C[i] * 0.12; t.ao[i] = 1 - rim * 0.4 - smooth(0.25, 0.0, o.dv) * 0.35;
  });
};

P.bark = (t) => {
  const { A, B, C } = t.bank, c1 = hex(0x241b14), c2 = hex(0x5d4b3a), c3 = hex(0x7d6d5a), moss = hex(0x5c6a3a);
  each(t, (i, x, y) => {
    const w = (at(t, A, x + 9, y + 40) - 0.5) * 0.12;
    const f1 = Math.abs(at(t, B, x * 4, y) - 0.5 + w), f2 = Math.abs(at(t, B, x * 7 + 140, y + 60) - 0.5 - w), f3 = at(t, C, x * 3 + 5, y);
    const fur = Math.max(1 - smooth(0.0, 0.07, f1), (1 - smooth(0.0, 0.045, f2)) * 0.8), plate = 1 - fur;
    const h = plate * (0.55 + 0.25 * at(t, B, x * 2 + 77, y + 300)) + f3 * 0.2;
    mixc(t, i, c1, c2, plate); tint(t, i, c3, smooth(0.6, 0.9, at(t, B, x * 2 + 77, y + 300)) * 0.5 * plate); mulc(t, i, 0.82 + 0.36 * f3);
    tint(t, i, moss, smooth(0.62, 0.72, A[i] * 0.6 + at(t, B, x + 90, y + 170) * 0.4) * 0.45 * plate);
    t.h[i] = h; t.rough[i] = 0.94; t.ao[i] = 0.5 + 0.5 * plate;
  });
};

P.leaf = (t) => {
  // dense foliage: many small overlapping leaves with pale midribs and dark gaps between them
  const { A, B, C } = t.bank, V = vor(t, 11, 83, 0.95), c1 = hex(0x38602c), c2 = hex(0x5f8a3e), vein = hex(0x8fb068), dk = hex(0x1c3018);
  each(t, (i, x, y) => {
    const id = V.id[i], ang = id * 31, ax = Math.cos(ang), ay = Math.sin(ang);
    const across = Math.abs(V.rx[i] * ay - V.ry[i] * ax), mid = 1 - smooth(0.0, 0.05, across), gap = 1 - smooth(0.0, 0.1, V.edge[i]);
    mixc(t, i, c1, c2, fract(id * 5.7) * 0.6 + A[i] * 0.4); tint(t, i, vein, mid * 0.45); tint(t, i, dk, gap * 0.8 + smooth(0.6, 0.9, at(t, B, x + 99, y + 20)) * 0.2);
    mulc(t, i, 0.9 + 0.2 * C[i]);
    t.h[i] = 0.2 + smooth(0.0, 0.3, V.edge[i]) * 0.5 * (0.6 + 0.8 * fract(id * 3.3)) - across * 0.3 + (C[i] - 0.5) * 0.06; t.rough[i] = 0.5 + C[i] * 0.2 + gap * 0.2; t.ao[i] = 1 - gap * 0.6;
  });
};

P.soil = (t) => {
  const { A, B, C } = t.bank, V = vor(t, 18, 89, 1), c1 = hex(0x47362a), c2 = hex(0x6a5240), peb = hex(0x9a9082), dk = hex(0x251b14);
  each(t, (i, x, y) => {
    const clod = smooth(0.0, 0.35, V.edge[i]), isP = V.id[i] > 0.9, c = C[i];
    mixc(t, i, c1, c2, A[i] * 0.5 + B[i] * 0.5); mulc(t, i, 0.82 + 0.36 * c); tint(t, i, dk, (1 - clod) * 0.45);
    if (isP) tint(t, i, peb, clod * (0.5 + 0.5 * V.id[i]));
    t.h[i] = 0.3 + clod * (isP ? 0.45 : 0.25) + (B[i] - 0.5) * 0.3 + (c - 0.5) * 0.2; t.rough[i] = isP ? 0.8 : 0.96; t.ao[i] = 0.7 + 0.3 * clod;
  });
};

P.ploughed = (t) => {
  const { A, B, C } = t.bank, c1 = hex(0x4c3826), c2 = hex(0x7a5c3e), dk = hex(0x2a1e14), stub = hex(0xb09a62);
  each(t, (i, x, y, u) => {
    const wob = (at(t, A, x + 30, y + 80) - 0.5) * 0.25, f = Math.sin((u * 8 + wob) * TAU) * 0.5 + 0.5, c = C[i], b = B[i];
    const ridge = Math.pow(f, 0.8);
    mixc(t, i, c1, c2, ridge * 0.75 + b * 0.25); mulc(t, i, 0.82 + 0.36 * c); tint(t, i, dk, (1 - ridge) * 0.5);
    tint(t, i, stub, smooth(0.74, 0.8, at(t, C, x + 61, y * 4 + 9)) * ridge * 0.5);
    t.h[i] = ridge * 0.6 + (b - 0.5) * 0.3 + (c - 0.5) * 0.25; t.rough[i] = 0.95; t.ao[i] = 0.6 + 0.4 * ridge;
  });
};

P.crops = (t) => {
  const { A, B, C } = t.bank, c1 = hex(0x8a7a34), c2 = hex(0xc9b04e), c3 = hex(0xe2cf7c), green = hex(0x7d8a3a), dk = hex(0x4a3f1c);
  each(t, (i, x, y, u) => {
    const s1 = at(t, C, x * 3, y), s2 = at(t, B, x * 10 + 9, y + 3), s3 = at(t, C, x * 6 + 44, y + 80);
    const row = Math.sin(u * TAU * 8) * 0.5 + 0.5, hgt = s1 * 0.5 + s2 * 0.3 + s3 * 0.2;
    const ear = smooth(0.66, 0.74, at(t, C, x + 17, y * 2 + 5) * 0.7 + s3 * 0.3);
    mixc(t, i, c1, c2, hgt); tint(t, i, green, smooth(0.5, 0.8, A[i]) * 0.3); tint(t, i, c3, ear * 0.7); tint(t, i, dk, smooth(0.5, 0.2, hgt) * 0.55 + (1 - row) * 0.12);
    t.h[i] = hgt * 0.75 + ear * 0.2 + row * 0.08; t.rough[i] = 0.86 + 0.1 * s1; t.ao[i] = 0.6 + 0.4 * smooth(0.25, 0.6, hgt);
  });
};

P.sand = (t) => {
  const { A, B, C } = t.bank, c1 = hex(0xcdb98a), c2 = hex(0xe2d3a8), dk = hex(0xa8946a);
  each(t, (i, x, y, u, v) => {
    const rip = Math.sin((v * 22 + (A[i] - 0.5) * 5 + (at(t, B, x + 9, y + 9) - 0.5) * 1.2) * TAU) * 0.5 + 0.5;
    const gr = ihash(x, y, 3), c = C[i];
    mixc(t, i, c1, c2, rip * 0.5 + A[i] * 0.5); mulc(t, i, 0.93 + 0.1 * gr + 0.06 * c); tint(t, i, dk, (gr > 0.93 ? 0.5 : 0) + (1 - rip) * 0.1);
    t.h[i] = 0.4 + rip * 0.25 + (gr - 0.5) * 0.14 + (c - 0.5) * 0.12 + (A[i] - 0.5) * 0.2; t.rough[i] = 0.9 + 0.08 * gr; t.ao[i] = 0.9 + 0.1 * rip;
  });
};

P.gravel = (t) => {
  const { B, C } = t.bank, V = vor(t, 20, 101, 0.95), V2 = vor(t, 46, 103, 0.95);
  const pal = [hex(0x8c877c), hex(0x6f6b64), hex(0xa59a86), hex(0xb8b2a4), hex(0x7d6e5c), hex(0x5c5a58)], dk = hex(0x25221e);
  each(t, (i, x, y) => {
    const big = V.id[i] > 0.25, e = big ? V.edge[i] : V2.edge[i] * 0.45, id = big ? V.id[i] : V2.id[i];
    const dome = smooth(0.0, big ? 0.3 : 0.14, e), gap = 1 - smooth(0.0, big ? 0.07 : 0.03, e);
    setc(t, i, pal[Math.floor(fract(id * 13.7) * pal.length)]); mulc(t, i, (0.8 + 0.4 * fract(id * 5.3)) * (0.9 + 0.2 * C[i])); tint(t, i, dk, gap * 0.85);
    t.h[i] = (big ? 0.35 : 0.2) + dome * (big ? 0.5 : 0.25) + (B[i] - 0.5) * 0.1; t.rough[i] = 0.82 + 0.14 * C[i]; t.ao[i] = 1 - gap * 0.6;
  });
};

P.road_dirt = (t) => {
  const { A, B, C } = t.bank, V = vor(t, 30, 107, 1), c1 = hex(0x7d6746), c2 = hex(0x9c8560), dk = hex(0x4f3f2a), peb = hex(0xb0a68f);
  each(t, (i, x, y, u) => {
    const wob = (at(t, A, x + 11, y + 60) - 0.5) * 0.08;
    const r1 = Math.exp(-Math.pow((u + wob - 0.28) / 0.07, 2)), r2 = Math.exp(-Math.pow((u + wob - 0.72) / 0.07, 2)), rut = Math.max(r1, r2);
    const isP = V.id[i] > 0.86, pd = isP ? smooth(0.05, 0.3, V.edge[i]) : 0, c = C[i], b = B[i];
    mixc(t, i, c1, c2, A[i] * 0.5 + b * 0.5); mulc(t, i, 0.88 + 0.24 * c); tint(t, i, dk, rut * 0.35 + smooth(0.6, 0.85, at(t, B, x + 190, y + 77)) * 0.2); tint(t, i, peb, pd * 0.7);
    t.h[i] = 0.5 - rut * 0.25 + (b - 0.5) * 0.2 + (c - 0.5) * 0.14 + pd * 0.18; t.rough[i] = 0.92 - rut * 0.08; t.ao[i] = 1 - rut * 0.15;
  });
};

P.road_paved = (t) => {
  const { A, B, C } = t.bank, V = vor(t, 5, 113, 0.7), c1 = hex(0x85807a), c2 = hex(0xa59f92), dirt = hex(0x54463a), worn = hex(0xb8b2a6);
  each(t, (i, x, y) => {
    const e = V.edge[i] - (at(t, B, x + 33, y + 71) - 0.5) * 0.03, id = V.id[i], c = C[i], b = B[i];
    const jt = 1 - smooth(0.012, 0.04, e), top = smooth(0.0, 0.14, e);
    mixc(t, i, c1, c2, fract(id * 9.1)); mulc(t, i, 0.88 + 0.24 * (b * 0.5 + c * 0.5)); warm(t, i, (id - 0.5) * 0.08);
    tint(t, i, worn, smooth(0.25, 0.6, e) * smooth(0.4, 0.7, A[i]) * 0.3); tint(t, i, dirt, jt * 0.9 + (1 - top) * 0.2);
    t.h[i] = 0.3 + top * 0.45 + (b - 0.5) * 0.1 + (c - 0.5) * 0.06 + (id - 0.5) * 0.08 - jt * 0.15; t.rough[i] = 0.7 + 0.14 * c + jt * 0.14; t.ao[i] = 1 - jt * 0.5;
  });
};

P.crystal = (t) => {
  const { A, B, C } = t.bank, V = vor(t, 5, 127, 1), c1 = hex(0x8fdcf6), c2 = hex(0xc8f4ff), deep = hex(0x4aa6d8);
  each(t, (i, x, y) => {
    const id = V.id[i], ax = Math.cos(id * 40), ay = Math.sin(id * 40);
    const facet = 0.5 + (V.rx[i] * ax + V.ry[i] * ay) * 0.55, edge = 1 - smooth(0.0, 0.03, V.edge[i]);
    const veins = 1 - smooth(0.0, 0.03, Math.abs(at(t, B, x + 70, y + 20) - 0.5));
    mixc(t, i, deep, c1, facet); tint(t, i, c2, edge * 0.7 + veins * 0.3); mulc(t, i, 0.95 + 0.1 * C[i]);
    t.h[i] = clamp01(facet); t.rough[i] = 0.06 + C[i] * 0.06 + edge * 0.1; t.ao[i] = 1;
    const glow = 0.35 + 0.45 * smooth(0.5, 0.0, V.f1[i]) + edge * 0.5 + veins * 0.5 + (A[i] - 0.5) * 0.3;
    t.er[i] = t.eg[i] = t.eb[i] = clamp01(glow);
  });
};

P.obsidian = (t) => {
  const { A, B, C } = t.bank, V = vor(t, 3, 131, 1), c1 = hex(0x121116), c2 = hex(0x1e1c24), ash = hex(0x4a4852);
  each(t, (i, x, y) => {
    const rip = Math.sin((V.f1[i] * 5 + V.id[i] * 6 + (B[i] - 0.5) * 0.6) * TAU) * 0.5 + 0.5, edge = 1 - smooth(0.0, 0.02, V.edge[i]);
    mixc(t, i, c1, c2, A[i]); tint(t, i, ash, smooth(0.62, 0.8, at(t, B, x * 3 + 5, y + 90)) * 0.25 + edge * 0.3);
    t.h[i] = 0.5 + (rip - 0.5) * 0.035 * smooth(0.8, 0.3, V.f1[i]) - edge * 0.2 + (V.rx[i] * Math.cos(V.id[i] * 30) + V.ry[i] * Math.sin(V.id[i] * 30)) * 0.25;
    t.rough[i] = 0.1 + C[i] * 0.06 + edge * 0.25; t.ao[i] = 1 - edge * 0.2;
  });
};

P.lava = (t) => {
  const { A, B, C, D } = t.bank, S = t.S, V = vor(t, 5, 137, 0.95), c1 = hex(0x17120f), c2 = hex(0x332823), hot = hex(0x6a1808);
  each(t, (i, x, y) => {
    const wx = Math.round((B[i] - 0.5) * S * 0.06), wy = Math.round((at(t, B, x + 200, y + 100) - 0.5) * S * 0.06);
    const k = ((y + wy) & t.M) * S + ((x + wx) & t.M);
    const e = V.edge[k], ck = 1 - smooth(0.0, 0.11, e), thin = smooth(0.58, 0.8, at(t, A, x + 90, y + 10)) * 0.5;
    const rope = Math.sin((V.f1[k] * 7 + D[i] * 2) * TAU) * 0.5 + 0.5;
    mixc(t, i, c1, c2, rope * 0.5 + C[i] * 0.5); tint(t, i, hot, Math.max(ck, thin * 0.6));
    t.h[i] = 0.25 + smooth(0.0, 0.25, e) * 0.5 + (rope - 0.5) * 0.12 + (C[i] - 0.5) * 0.1;
    t.rough[i] = 0.85 - ck * 0.45; t.ao[i] = 1;
    const heat = clamp01(Math.pow(ck, 1.6) * 1.15 + thin * 0.35 * (0.5 + C[i]));
    // black-body-ish ramp: deep red → orange → yellow-white
    t.er[i] = clamp01(heat * 2.2); t.eg[i] = clamp01(heat * heat * 1.5); t.eb[i] = clamp01(Math.pow(heat, 4) * 0.8);
  });
};

P.bone = (t) => {
  const { A, B, C } = t.bank, c1 = hex(0xd8cfb8), c2 = hex(0xece6d4), yel = hex(0xbfae84), dk = hex(0x7c705a);
  each(t, (i, x, y) => {
    const s = at(t, C, x * 4, y), pore = ihash(x >> 1, y >> 1, 9) > 0.992 ? 1 : 0, crack = 1 - smooth(0.0, 0.02, Math.abs(at(t, B, x * 4 + 60, y + 9) - 0.5));
    mixc(t, i, c1, c2, s * 0.5 + A[i] * 0.5); tint(t, i, yel, smooth(0.5, 0.85, at(t, B, x + 77, y + 140)) * 0.3); tint(t, i, dk, pore * 0.5 + crack * 0.3 * smooth(0.5, 0.7, A[i]));
    t.h[i] = 0.5 + (s - 0.5) * 0.2 - pore * 0.3 - crack * 0.15; t.rough[i] = 0.55 + 0.14 * s; t.ao[i] = 1 - pore * 0.3;
  });
};

P.snow = (t) => {
  const { A, B, C } = t.bank, c1 = hex(0xe6edf6), c2 = hex(0xfbfcfe), sh = hex(0xc4d3e6);
  each(t, (i, x, y) => {
    const g = ihash(x, y, 17), d = A[i] * 0.6 + B[i] * 0.4;
    mixc(t, i, c1, c2, smooth(0.3, 0.7, d)); tint(t, i, sh, smooth(0.5, 0.2, d) * 0.45); mulc(t, i, 0.985 + 0.03 * g);
    t.h[i] = 0.3 + d * 0.5 + (g - 0.5) * 0.1 + (C[i] - 0.5) * 0.08; t.rough[i] = g > 0.97 ? 0.25 : 0.72 + 0.14 * C[i]; t.ao[i] = 0.85 + 0.15 * smooth(0.2, 0.6, d);
  });
};

P.ice = (t) => {
  const { A, B, C, D } = t.bank, V = vor(t, 3, 149, 1), c1 = hex(0xa9d4ea), c2 = hex(0xd9f0f8), wht = hex(0xf4fbff), deep = hex(0x5f9cc0);
  each(t, (i, x, y) => {
    const ck = 1 - smooth(0.0, 0.012, V.edge[i] + (B[i] - 0.5) * 0.03), ck2 = 1 - smooth(0.0, 0.01, Math.abs(at(t, B, x + 130, y + 77) - 0.5));
    const frost = smooth(0.58, 0.75, A[i] * 0.6 + at(t, B, x + 9, y + 300) * 0.4), k = Math.max(ck, ck2 * 0.6);
    mixc(t, i, deep, c1, smooth(0.2, 0.8, D[i] * 0.5 + A[i] * 0.5)); tint(t, i, c2, frost * 0.7); tint(t, i, wht, k * 0.85);
    t.h[i] = 0.5 + (A[i] - 0.5) * 0.15 - k * 0.2 + frost * (C[i] - 0.5) * 0.15; t.rough[i] = 0.07 + frost * 0.3 + k * 0.25 + C[i] * 0.04; t.ao[i] = 1 - k * 0.1;
  });
};

/**
 * Library table. size: 'L' large (512 at full quality) / 'S' small (256) · nrm: normal-map strength ·
 * metal: scalar metalness (1 = use the painted metal map) · tile: metres per repeat the pattern was designed for ·
 * weather: reacts to rain / snow / macro weathering in the surface shader (masonry, roofs, ground) ·
 * emissive: default emissive intensity (HDR; bright enough to bloom).
 */
export const TEXTURE_DEFS = {
  stone_rough: { size: 'L', nrm: 5, tile: 3, weather: 1 },
  stone_megalith: { size: 'L', nrm: 4.5, tile: 4, weather: 1 },
  stone_ashlar: { size: 'L', nrm: 4, tile: 2.5, weather: 1 },
  cyclopean: { size: 'L', nrm: 6, tile: 4, weather: 1 },
  marble: { size: 'L', nrm: 1.6, tile: 3, weather: 1 },
  marble_polished: { size: 'L', nrm: 0.8, tile: 3, weather: 0.5 },
  plaster: { size: 'L', nrm: 2.5, tile: 3, weather: 1 },
  mudbrick: { size: 'L', nrm: 4, tile: 1.6, weather: 1 },
  wattle: { size: 'L', nrm: 6, tile: 1.2, weather: 0.6 },
  wood: { size: 'L', nrm: 3.5, tile: 1.2, weather: 0.6 },
  wood_planks: { size: 'L', nrm: 4, tile: 1.2, weather: 0.6 },
  thatch: { size: 'L', nrm: 5, tile: 2, weather: 1 },
  terracotta_tiles: { size: 'L', nrm: 6, tile: 1.6, weather: 1 },
  bronze: { size: 'S', nrm: 1.6, tile: 1, metal: 1, weather: 0 },
  bronze_patina: { size: 'S', nrm: 2, tile: 1, metal: 1, weather: 0.3 },
  gold: { size: 'S', nrm: 1.0, tile: 1, metal: 1, weather: 0 },
  iron: { size: 'S', nrm: 2, tile: 1, metal: 1, weather: 0 },
  cloth_linen: { size: 'S', nrm: 3, tile: 0.35, weather: 0 },
  cloth_wool: { size: 'S', nrm: 3, tile: 0.4, weather: 0 },
  leather: { size: 'S', nrm: 2.5, tile: 0.5, weather: 0 },
  skin: { size: 'S', nrm: 0.5, tile: 0.3, weather: 0 },
  fur: { size: 'S', nrm: 3.5, tile: 0.5, weather: 0 },
  feather: { size: 'S', nrm: 3, tile: 0.5, weather: 0 },
  scales: { size: 'S', nrm: 4.5, tile: 0.5, weather: 0 },
  bark: { size: 'L', nrm: 6, tile: 1.5, weather: 0.5 },
  leaf: { size: 'S', nrm: 2, tile: 0.4, weather: 0 },
  soil: { size: 'L', nrm: 4, tile: 2, weather: 1 },
  ploughed: { size: 'L', nrm: 5, tile: 4, weather: 1 },
  crops: { size: 'L', nrm: 4, tile: 2, weather: 0.5 },
  sand: { size: 'S', nrm: 2, tile: 2, weather: 1 },
  gravel: { size: 'L', nrm: 5, tile: 1.5, weather: 1 },
  road_dirt: { size: 'L', nrm: 3, tile: 3, weather: 1 },
  road_paved: { size: 'L', nrm: 5, tile: 3, weather: 1 },
  crystal: { size: 'S', nrm: 3, tile: 1, weather: 0, emissive: 2.4 },
  obsidian: { size: 'S', nrm: 2, tile: 1.5, weather: 0.3 },
  lava: { size: 'L', nrm: 5, tile: 4, weather: 0, emissive: 5 },
  bone: { size: 'S', nrm: 2, tile: 0.5, weather: 0 },
  snow: { size: 'S', nrm: 1.6, tile: 2, weather: 0 },
  ice: { size: 'S', nrm: 1.5, tile: 2, weather: 0 },
};
export const TEXTURE_NAMES = Object.keys(TEXTURE_DEFS);

const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
let SRGB_LUT = null;
function srgbLut() {
  if (!SRGB_LUT) { SRGB_LUT = new Uint8Array(4097); for (let i = 0; i <= 4096; i++) { const c = i / 4096; SRGB_LUT[i] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)); } }
  return SRGB_LUT;
}

/**
 * Paint one named surface. Returns
 *   { size, albedo:Uint8Array RGBA (sRGB, normalised), normal:Uint8Array RGBA, orm:Uint8Array (RG: ao,rough — or RGBA: ao,rough,metal,255),
 *     ormChannels:2|4, emissive:Uint8Array RGBA|null, mean:[r,g,b] (linear authored average colour), k (normalisation gain),
 *     rough (mean roughness), def }
 * or null for an unknown name.
 */
export function synthTexture(name, quality = 1) {
  const def = TEXTURE_DEFS[name], paint = P[name];
  if (!def || !paint) return null;
  const S = (def.size === 'L' ? 512 : 256) >> (quality < 0.5 ? 1 : 0);
  const n = S * S;
  const t = { S, M: S - 1, bank: bank(S), h: new Float32Array(n), r: new Float32Array(n), g: new Float32Array(n), b: new Float32Array(n), rough: new Float32Array(n), ao: new Float32Array(n),
    metal: def.metal ? new Float32Array(n) : null, er: def.emissive ? new Float32Array(n) : null, eg: def.emissive ? new Float32Array(n) : null, eb: def.emissive ? new Float32Array(n) : null };
  paint(t);

  // ── albedo: normalise around the mean (linear space) ──
  let mr = 0, mg = 0, mb = 0;
  for (let i = 0; i < n; i++) { const r = lin(clamp01(t.r[i])), g = lin(clamp01(t.g[i])), b = lin(clamp01(t.b[i])); t.r[i] = r; t.g[i] = g; t.b[i] = b; mr += r; mg += g; mb += b; }
  mr = Math.max(1e-4, mr / n); mg = Math.max(1e-4, mg / n); mb = Math.max(1e-4, mb / n);
  let peak = 1;
  for (let i = 0; i < n; i++) { const m = Math.max(t.r[i] / mr, t.g[i] / mg, t.b[i] / mb); if (m > peak) peak = m; }
  const k = 1 / Math.min(peak, 2.6);
  const lut = srgbLut();
  const albedo = new Uint8Array(n * 4);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    albedo[j] = lut[Math.min(4096, Math.round(t.r[i] / mr * k * 4096))];
    albedo[j + 1] = lut[Math.min(4096, Math.round(t.g[i] / mg * k * 4096))];
    albedo[j + 2] = lut[Math.min(4096, Math.round(t.b[i] / mb * k * 4096))];
    albedo[j + 3] = 255;
  }

  // ── normal map from the height field (wrapped Sobel) ──
  const normal = new Uint8Array(n * 4), H = t.h, M = S - 1, str = def.nrm * (S / 512) * 4;
  for (let y = 0, i = 0, j = 0; y < S; y++) {
    const yu = ((y + 1) & M) * S, yd = ((y - 1) & M) * S, yc = y * S;
    for (let x = 0; x < S; x++, i++, j += 4) {
      const xl = (x - 1) & M, xr = (x + 1) & M;
      const dx = (H[yu + xr] + 2 * H[yc + xr] + H[yd + xr]) - (H[yu + xl] + 2 * H[yc + xl] + H[yd + xl]);
      const dy = (H[yu + xl] + 2 * H[yu + x] + H[yu + xr]) - (H[yd + xl] + 2 * H[yd + x] + H[yd + xr]);
      const nx = -dx * str * 0.25, ny = -dy * str * 0.25, il = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      normal[j] = Math.round((nx * il * 0.5 + 0.5) * 255); normal[j + 1] = Math.round((ny * il * 0.5 + 0.5) * 255); normal[j + 2] = Math.round((il * 0.5 + 0.5) * 255); normal[j + 3] = 255;
    }
  }

  // ── occlusion / roughness (/ metalness) ──
  const ch = t.metal ? 4 : 2, orm = new Uint8Array(n * ch);
  let rs = 0;
  for (let i = 0, j = 0; i < n; i++, j += ch) {
    const ro = clamp01(t.rough[i]); rs += ro;
    orm[j] = Math.round(clamp01(t.ao[i]) * 255); orm[j + 1] = Math.round(ro * 255);
    if (t.metal) { orm[j + 2] = Math.round(clamp01(t.metal[i]) * 255); orm[j + 3] = 255; }
  }
  let emissive = null;
  if (t.er) {
    emissive = new Uint8Array(n * 4);
    for (let i = 0, j = 0; i < n; i++, j += 4) { emissive[j] = lut[Math.round(clamp01(t.er[i]) * 4096)]; emissive[j + 1] = lut[Math.round(clamp01(t.eg[i]) * 4096)]; emissive[j + 2] = lut[Math.round(clamp01(t.eb[i]) * 4096)]; emissive[j + 3] = 255; }
  }
  return { size: S, albedo, normal, orm, ormChannels: ch, emissive, mean: [mr, mg, mb], k, rough: rs / n, def };
}

/** A small tileable RGBA noise tile (fbm at four scales) used by shaders for macro weathering, wind and cloud shadows. */
export function synthNoiseTile(S = 256) {
  const a = fbmField(S, 2, 7, 301), b = fbmField(S, 4, 6, 307), c = fbmField(S, 8, 5, 311), d = fbmField(S, 16, 4, 313);
  const out = new Uint8Array(S * S * 4);
  for (let i = 0, j = 0; i < S * S; i++, j += 4) { out[j] = Math.round(a[i] * 255); out[j + 1] = Math.round(b[i] * 255); out[j + 2] = Math.round(c[i] * 255); out[j + 3] = Math.round(d[i] * 255); }
  return out;
}
