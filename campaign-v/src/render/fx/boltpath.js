// FX · lightning channel generator. PURE (no three.js, no DOM): fractal midpoint displacement for the main channel,
// then tapering side branches (and twigs) that fork off downward. Unit-tested in tests/unit/fx-boltpath.test.js.

/** Largest number of path points a bolt may hold. */
export const BOLT_MAX_POINTS = 512;
/** Largest number of separate strands (main + branches + twigs). */
export const BOLT_MAX_STRANDS = 48;

/**
 * Storage for one generated bolt (reused; nothing is allocated per strike).
 * pts    xyz per point            t      0 at the origin of the main channel → 1 at the ground (branches inherit their root's t and run on)
 * width  relative ribbon width    kind   0 main channel · 1 branch
 * strands [firstPoint, pointCount] pairs
 */
export function createBoltData() {
  return {
    pts: new Float32Array(BOLT_MAX_POINTS * 3), t: new Float32Array(BOLT_MAX_POINTS), width: new Float32Array(BOLT_MAX_POINTS),
    kind: new Uint8Array(BOLT_MAX_POINTS), strands: new Int32Array(BOLT_MAX_STRANDS * 2), nPts: 0, nStrands: 0, length: 0,
  };
}

/**
 * Jagged strand from A to B with n segments (n a power of two) written at point index `first`.
 * jag: displacement of the first midpoint as a fraction of the strand length.
 */
export function strand(pts, first, n, ax, ay, az, bx, by, bz, jag, rand) {
  const o = first * 3;
  pts[o] = ax; pts[o + 1] = ay; pts[o + 2] = az;
  pts[o + n * 3] = bx; pts[o + n * 3 + 1] = by; pts[o + n * 3 + 2] = bz;
  let dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = Math.hypot(dx, dy, dz) || 1;
  dx /= len; dy /= len; dz /= len;
  // two unit vectors perpendicular to the strand
  let px, py, pz;
  if (Math.abs(dy) < 0.9) { px = -dz; py = 0; pz = dx; } else { px = 0; py = dz; pz = -dy; }
  const pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
  const qx = dy * pz - dz * py, qy = dz * px - dx * pz, qz = dx * py - dy * px;
  let amp = len * jag;
  for (let step = n; step > 1; step >>= 1) {
    const half = step >> 1;
    for (let i = half; i < n; i += step) {
      const a = o + (i - half) * 3, b = o + (i + half) * 3, m = o + i * 3;
      const g1 = (rand() * 2 - 1) * amp, g2 = (rand() * 2 - 1) * amp;
      pts[m] = (pts[a] + pts[b]) * 0.5 + px * g1 + qx * g2;
      pts[m + 1] = (pts[a + 1] + pts[b + 1]) * 0.5 + py * g1 + qy * g2;
      pts[m + 2] = (pts[a + 2] + pts[b + 2]) * 0.5 + pz * g1 + qz * g2;
    }
    amp *= 0.54;
  }
  return len;
}

/**
 * Generate a whole bolt into `bolt` (see createBoltData).
 * @param opts {big?: boolean, branches?: number, jag?: number}
 * @param rand () → [0,1)
 */
export function buildBolt(bolt, sx, sy, sz, ex, ey, ez, opts, rand) {
  const big = !!(opts && opts.big);
  const nMain = big ? 128 : 64;
  const jag = (opts && opts.jag) || (big ? 0.11 : 0.09);
  const { pts, t, width, kind, strands } = bolt;
  const len = strand(pts, 0, nMain, sx, sy, sz, ex, ey, ez, jag, rand);
  for (let i = 0; i <= nMain; i++) { t[i] = i / nMain; width[i] = 1; kind[i] = 0; }
  // a short taper where the channel meets the hand / cloud
  width[0] = 0.35; width[1] = 0.7;
  let n = nMain + 1, ns = 0;
  strands[ns * 2] = 0; strands[ns * 2 + 1] = n; ns++;

  const want = opts && opts.branches !== undefined ? opts.branches : (big ? 14 : 6) + Math.floor(rand() * (big ? 6 : 4));
  const addBranch = (rootIdx, rootT, rootW, length, segs, depth) => {
    if (n + segs + 1 > BOLT_MAX_POINTS || ns >= BOLT_MAX_STRANDS) return;
    const r = rootIdx * 3;
    // local direction of the parent just below the root
    const j = Math.min(rootIdx + 2, depth === 0 ? nMain : rootIdx + 1) * 3;
    let dx = pts[j] - pts[r], dy = pts[j + 1] - pts[r + 1], dz = pts[j + 2] - pts[r + 2];
    let dl = Math.hypot(dx, dy, dz);
    if (dl < 1e-4) { dx = ex - sx; dy = ey - sy; dz = ez - sz; dl = Math.hypot(dx, dy, dz) || 1; }
    dx /= dl; dy /= dl; dz /= dl;
    // swing away from the parent by 20–55° about a random horizontal-ish axis, keep heading for the ground
    const a = rand() * Math.PI * 2, tilt = 0.35 + rand() * 0.6;
    const hx = Math.cos(a), hz = Math.sin(a), st = Math.sin(tilt), ct = Math.cos(tilt);
    let bx = dx * ct + hx * st, by = dy * ct - 0.25 * st, bz = dz * ct + hz * st;
    const bl = Math.hypot(bx, by, bz) || 1; bx /= bl; by /= bl; bz /= bl;
    const first = n;
    strand(pts, first, segs, pts[r], pts[r + 1], pts[r + 2], pts[r] + bx * length, pts[r + 1] + by * length, pts[r + 2] + bz * length, 0.13, rand);
    for (let i = 0; i <= segs; i++) {
      const f = i / segs;
      t[first + i] = Math.min(1, rootT + f * (length / len));
      width[first + i] = rootW * (1 - f) * (1 - f) + 0.04;
      kind[first + i] = 1;
    }
    n += segs + 1;
    strands[ns * 2] = first; strands[ns * 2 + 1] = segs + 1; ns++;
    if (depth === 0 && rand() < 0.55) {
      const mid = first + (segs >> 1) + Math.floor(rand() * (segs >> 2));
      addBranch(mid, t[mid], width[mid] * 0.8, length * (0.3 + rand() * 0.3), 8, 1);
    }
  };
  for (let b = 0; b < want; b++) {
    const idx = Math.floor(nMain * (0.08 + 0.8 * rand()));
    const remain = (1 - idx / nMain) * len;
    addBranch(idx, idx / nMain, 0.42 + rand() * 0.25, Math.max(len * 0.04, remain * (0.22 + rand() * 0.4)), 16, 0);
  }
  bolt.nPts = n; bolt.nStrands = ns; bolt.length = len;
  return bolt;
}
