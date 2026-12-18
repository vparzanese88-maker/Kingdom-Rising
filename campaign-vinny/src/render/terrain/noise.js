// Tileable procedural noise fields for the terrain and sea shaders. PURE JS (no three.js) so it can be unit-tested.
// Everything here is generated once per page and cached by the texture builders (see textures.js).
//
// A "field" is a Float32Array of size*size values, row-major, that tiles seamlessly in both directions.

/** Small deterministic integer hash → [0,1). */
function hash(ix, iy, seed) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * One octave of periodic value noise added into `out` (out += amp * noise), `period` lattice cells across the field.
 * Quintic interpolation; the lattice wraps, so the result tiles.
 */
export function addValueNoise(out, size, period, seed, amp) {
  const lat = new Float32Array(period * period);
  for (let y = 0; y < period; y++) for (let x = 0; x < period; x++) lat[y * period + x] = hash(x, y, seed);
  const inv = period / size;
  // per-column interpolation tables (shared by every row)
  const x0s = new Int32Array(size), x1s = new Int32Array(size), us = new Float32Array(size);
  for (let x = 0; x < size; x++) {
    const fx = x * inv, xi = Math.floor(fx), t = fx - xi;
    x0s[x] = xi % period; x1s[x] = (xi + 1) % period;
    us[x] = t * t * t * (t * (t * 6 - 15) + 10);
  }
  for (let y = 0; y < size; y++) {
    const fy = y * inv, yi = Math.floor(fy), t = fy - yi;
    const v = t * t * t * (t * (t * 6 - 15) + 10);
    const r0 = (yi % period) * period, r1 = ((yi + 1) % period) * period;
    const o = y * size;
    for (let x = 0; x < size; x++) {
      const a = lat[r0 + x0s[x]], b = lat[r0 + x1s[x]], c = lat[r1 + x0s[x]], d = lat[r1 + x1s[x]];
      const u = us[x];
      const top = a + (b - a) * u, bot = c + (d - c) * u;
      out[o + x] += amp * (top + (bot - top) * v);
    }
  }
  return out;
}

/** Tileable fractal value noise in [0,1]. `period` = lattice cells across at the first octave. */
export function fbmField(size, period, octaves, seed, gain = 0.5) {
  const out = new Float32Array(size * size);
  let amp = 1, norm = 0, p = period;
  for (let o = 0; o < octaves && p <= size / 2; o++) {
    addValueNoise(out, size, p, seed + o * 131, amp);
    norm += amp; amp *= gain; p *= 2;
  }
  const k = norm > 0 ? 1 / norm : 1;
  for (let i = 0; i < out.length; i++) out[i] *= k;
  return out;
}

/** Tileable ridged multifractal in [0,1] (sharp crests where the underlying noise crosses its mid value). */
export function ridgedField(size, period, octaves, seed) {
  const out = new Float32Array(size * size), tmp = new Float32Array(size * size);
  let amp = 1, norm = 0, p = period;
  for (let o = 0; o < octaves && p <= size / 2; o++) {
    tmp.fill(0);
    addValueNoise(tmp, size, p, seed + o * 197, 1);
    for (let i = 0; i < out.length; i++) { const r = 1 - Math.abs(tmp[i] * 2 - 1); out[i] += amp * r * r; }
    norm += amp; amp *= 0.5; p *= 2;
  }
  const k = norm > 0 ? 1 / norm : 1;
  for (let i = 0; i < out.length; i++) out[i] *= k;
  return out;
}

/**
 * Tileable cellular (Worley) noise with `cells` feature points across.
 * Returns {f1, f2, id}: distance to the nearest and second nearest point (in cell units, ~0..1.2) and a random id per cell in [0,1).
 */
export function worleyField(size, cells, seed, jitter = 0.9) {
  const px = new Float32Array(cells * cells), py = new Float32Array(cells * cells), pid = new Float32Array(cells * cells);
  for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) {
    const i = y * cells + x;
    px[i] = x + 0.5 + (hash(x, y, seed) - 0.5) * jitter;
    py[i] = y + 0.5 + (hash(x, y, seed + 7919) - 0.5) * jitter;
    pid[i] = hash(x, y, seed + 104729);
  }
  const f1 = new Float32Array(size * size), f2 = new Float32Array(size * size), id = new Float32Array(size * size);
  const inv = cells / size;
  for (let y = 0; y < size; y++) {
    const fy = (y + 0.5) * inv, cy = Math.floor(fy);
    for (let x = 0; x < size; x++) {
      const fx = (x + 0.5) * inv, cx = Math.floor(fx);
      let d1 = 1e9, d2 = 1e9, best = 0;
      for (let oy = -1; oy <= 1; oy++) {
        const yy = cy + oy, wy = ((yy % cells) + cells) % cells, sy = yy - wy;
        for (let ox = -1; ox <= 1; ox++) {
          const xx = cx + ox, wx = ((xx % cells) + cells) % cells, sx = xx - wx;
          const i = wy * cells + wx;
          const dx = px[i] + sx - fx, dy = py[i] + sy - fy, d = dx * dx + dy * dy;
          if (d < d1) { d2 = d1; d1 = d; best = i; } else if (d < d2) d2 = d;
        }
      }
      const o = y * size + x;
      f1[o] = Math.sqrt(d1); f2[o] = Math.sqrt(d2); id[o] = pid[best];
    }
  }
  return { f1, f2, id };
}

/** Rescale a field in place so its values span exactly [0,1]. */
export function normalizeField(f) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < f.length; i++) { const v = f[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const k = hi > lo ? 1 / (hi - lo) : 0;
  for (let i = 0; i < f.length; i++) f[i] = (f[i] - lo) * k;
  return f;
}

/**
 * Tangent-space normal (x,y in −1..1) from a tileable height field by wrapped central differences.
 * Writes bytes into `dst` at channel offsets `cx`, `cy` of each RGBA texel. `strength` = height scale in texels.
 */
export function writeNormalRG(dst, height, size, strength, cx = 0, cy = 1) {
  const m = size - 1; // size is a power of two
  for (let y = 0; y < size; y++) {
    const yu = ((y - 1) & m) * size, yd = ((y + 1) & m) * size, yo = y * size;
    for (let x = 0; x < size; x++) {
      const dx = (height[yo + ((x + 1) & m)] - height[yo + ((x - 1) & m)]) * strength;
      const dy = (height[yd + x] - height[yu + x]) * strength;
      const il = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const o = (yo + x) * 4;
      dst[o + cx] = Math.max(0, Math.min(255, Math.round((-dx * il * 0.5 + 0.5) * 255)));
      dst[o + cy] = Math.max(0, Math.min(255, Math.round((-dy * il * 0.5 + 0.5) * 255)));
    }
  }
}

/** Write a [0,1] field into one byte channel of an RGBA array. */
export function writeChannel(dst, field, channel) {
  for (let i = 0, o = channel; i < field.length; i++, o += 4) {
    const v = field[i];
    dst[o] = v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
  }
}

const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * The macro/variation noise texture: RGBA8, tileable.
 *   R  soft fbm (broad patches)      G  a second, independent fbm (finer)
 *   B  cellular blotches (1 at cell centres → 0 at borders)        A  ridged fbm (veins, streaks)
 */
export function buildNoiseRGBA(size = 256) {
  const data = new Uint8Array(size * size * 4);
  writeChannel(data, normalizeField(fbmField(size, 4, 6, 11)), 0);
  writeChannel(data, normalizeField(fbmField(size, 8, 5, 37)), 1);
  const w = worleyField(size, 12, 53);
  const blot = new Float32Array(size * size);
  for (let i = 0; i < blot.length; i++) blot[i] = 1 - Math.min(1, w.f1[i] * 1.25);
  writeChannel(data, blot, 2);
  writeChannel(data, normalizeField(ridgedField(size, 4, 5, 71)), 3);
  return data;
}

/**
 * The four ground detail layers, each an RGBA8 tile:  RG = tangent-space normal · B = height/shade · A = a per-layer mask.
 *   layer 0  TURF     fine fibrous clumps                      A = sparse specks (flowers, seed heads)
 *   layer 1  ROCK     fractured, ridged stone                  A = crack mask (1 inside a crevice)
 *   layer 2  GRAVEL   rounded pebbles of mixed sizes           A = random tone per stone
 *   layer 3  GRAIN    sand / soil grain with soft wind ripples A = coarse grit speckle
 * Returns one Uint8Array holding the 4 layers back to back (for a DataArrayTexture).
 */
export function buildDetailLayers(size = 512) {
  const n = size * size;
  const out = new Uint8Array(n * 4 * 4);
  const layer = (i) => out.subarray(i * n * 4, (i + 1) * n * 4);

  { // 0 — turf: fine clumps + blades (high-frequency fbm), specks from a dense cellular field
    const clump = fbmField(size, 8, 4, 101);
    const blades = fbmField(size, 64, 3, 113, 0.65);
    const fine = fbmField(size, 128, 2, 127, 0.7);
    const h = new Float32Array(n);
    for (let i = 0; i < n; i++) h[i] = clump[i] * 0.45 + blades[i] * 0.4 + fine[i] * 0.3;
    normalizeField(h);
    const d = layer(0);
    writeNormalRG(d, h, size, size * 0.011);
    writeChannel(d, h, 2);
    const w = worleyField(size, 40, 131, 1.0);
    const sp = new Float32Array(n);
    for (let i = 0; i < n; i++) sp[i] = w.id[i] > 0.6 ? (1 - sstep(0.1, 0.24, w.f1[i])) * (0.5 + 0.5 * w.id[i]) : 0;
    writeChannel(d, sp, 3);
  }
  { // 1 — rock: weathered ridged body with stepped ledges, wandering fractures (iso-lines of smooth noise) and pitting
    const body = ridgedField(size, 4, 6, 211);
    const bumps = fbmField(size, 16, 5, 223, 0.58);
    const pits = fbmField(size, 96, 2, 233, 0.7);
    // few octaves → long, gently wandering fracture lines rather than tight squiggles
    const iso1 = fbmField(size, 3, 2, 227, 0.4), iso2 = fbmField(size, 5, 2, 229, 0.4), iso3 = fbmField(size, 5, 3, 239, 0.5);
    const breakup = fbmField(size, 9, 3, 241, 0.6);
    const h = new Float32Array(n), crack = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      // each fracture fades in and out along its length
      const c = Math.max((1 - sstep(0.001, 0.009, Math.abs(iso1[i] - 0.5))) * sstep(0.3, 0.55, breakup[i]),
        (1 - sstep(0.001, 0.007, Math.abs(iso2[i] - 0.46))) * 0.8 * sstep(0.62, 0.4, breakup[i]));
      crack[i] = c;
      // ledges: the smooth field quantised into a few beds, softened so the risers are short ramps
      const q = iso3[i] * 6, ledge = (Math.floor(q) + sstep(0.75, 1.0, q - Math.floor(q))) / 6;
      h[i] = body[i] * 0.42 + bumps[i] * 0.3 + ledge * 0.22 + pits[i] * 0.08 - c * 0.3;
    }
    normalizeField(h);
    const d = layer(1);
    writeNormalRG(d, h, size, size * 0.02);
    writeChannel(d, h, 2);
    writeChannel(d, crack, 3);
  }
  { // 2 — gravel: two sizes of rounded stones with grit between
    const wa = worleyField(size, 14, 307, 0.95), wb = worleyField(size, 34, 311, 0.95);
    const grit = fbmField(size, 96, 2, 313, 0.7);
    const h = new Float32Array(n), tone = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const big = wa.id[i] > 0.35 ? Math.sqrt(Math.max(0, 1 - Math.min(1, wa.f1[i] / 0.55) ** 2)) : 0;
      const small = Math.sqrt(Math.max(0, 1 - Math.min(1, wb.f1[i] / 0.6) ** 2)) * 0.55;
      const useBig = big > small;
      h[i] = Math.max(big, small) * 0.85 + grit[i] * 0.15;
      tone[i] = useBig ? wa.id[i] : wb.id[i];
    }
    normalizeField(h);
    const d = layer(2);
    writeNormalRG(d, h, size, size * 0.014);
    writeChannel(d, h, 2);
    writeChannel(d, tone, 3);
  }
  { // 3 — grain: fine sand/soil with wind ripples and scattered grit
    const fine = fbmField(size, 128, 2, 401, 0.8);
    const mid = fbmField(size, 16, 4, 409);
    const warp = fbmField(size, 4, 3, 419);
    const h = new Float32Array(n);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x;
      // ripples run across x; 9 whole periods so the tile still wraps; warped so the crests wander
      const rip = 0.5 + 0.5 * Math.sin(((y / size) * 9 + warp[i] * 1.6) * Math.PI * 2);
      h[i] = rip * 0.1 + mid[i] * 0.5 + fine[i] * 0.4;
    }
    normalizeField(h);
    const d = layer(3);
    writeNormalRG(d, h, size, size * 0.006);
    writeChannel(d, h, 2);
    const w = worleyField(size, 48, 421, 1.0);
    const grit = new Float32Array(n);
    for (let i = 0; i < n; i++) grit[i] = w.id[i] > 0.72 ? 1 - sstep(0.08, 0.2, w.f1[i]) : 0;
    writeChannel(d, grit, 3);
  }
  return out;
}

/**
 * Water surface detail: RGBA8 tile.  RG = ripple normal (tangent space) · B = foam/bubble pattern · A = soft fbm (breakup).
 */
export function buildWaterRGBA(size = 256) {
  const n = size * size, data = new Uint8Array(n * 4);
  const a = fbmField(size, 6, 6, 503, 0.55), b = ridgedField(size, 8, 5, 509);
  const h = new Float32Array(n);
  for (let i = 0; i < n; i++) h[i] = a[i] * 0.6 + (1 - b[i]) * 0.4; // rounded crests, pinched troughs
  normalizeField(h);
  writeNormalRG(data, h, size, size * 0.02);
  // foam: a lacy network — brightest along the borders of two cellular fields, falling off into the cells, so that
  // a rising threshold thins the strands instead of breaking them into dots
  const w1 = worleyField(size, 7, 521), w2 = worleyField(size, 19, 523);
  const foam = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const e1 = 1 - sstep(0.0, 0.42, w1.f2[i] - w1.f1[i]), e2 = 1 - sstep(0.0, 0.5, w2.f2[i] - w2.f1[i]);
    foam[i] = Math.max(e1, e2 * 0.8);
  }
  writeChannel(data, foam, 2);
  writeChannel(data, normalizeField(fbmField(size, 4, 5, 541)), 3);
  return data;
}
