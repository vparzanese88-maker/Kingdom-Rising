// Drapery: chiton, peplos, himation, cloak. Garments are lofted directly over the sculpted body.
//
// Every garment lives in one "garment space" (theta, c):
//   theta  angle around the body, 0 = front (+Z), +90° = the figure's left (+X)
//   c      distance down the body:  0 … DOME  → over the shoulders (rays fanned from the chest's core)
//                                   DOME … 1  → armpit height down to the girdle (horizontal slices)
//                                   1 … 2     → girdle down to the ground (horizontal slices, legs included)
// A garment is a grid over (theta, s) between its top edge cTop(theta) and bottom edge cBot(theta). Where the body
// pushes out, cloth clings; below that it falls plumb ("hang" rule), and the slack between cloth and body turns into
// deep tubular folds — the wet-drapery logic of classical sculpture. Fold depth also drives baked shading and how
// freely each vertex sways in the wind.
import { G } from './anatomy.js';
import { emptyPart } from './parts.js';
import { noise3 } from './sdf.js';

const DOME = 0.4;
const Y_ARMPIT = 1.34, Y_GROUND = 0.03;
const PHI_MAX = (78 * Math.PI) / 180;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Body envelope queries for garment fitting.
 * @param {import('./sdf.js').Sculpt} S   @param {number} yGirdle  height of the waist line (c = 1)
 */
export function makeEnvelope(S, yGirdle = 1.1) {
  const torso = G.TORSO, lower = G.TORSO | G.LEG;
  /** radius of the body (plus offset) seen from outside along a horizontal ray toward the axis */
  function radius(y, th, off, mask) {
    const sx = Math.sin(th), cz = Math.cos(th);
    let r = 0.56;
    for (let i = 0; i < 40; i++) {
      const d = S.eval(sx * r, y, cz * r, mask) - off;
      if (d < 0.0008) break;
      r -= d;
      if (r <= 0.004) return 0;
    }
    return r;
  }
  /** exit point of a ray fanned from the chest core (shoulders, upper chest and back) */
  function dome(phi, th, off, out) {
    const cp = Math.cos(phi), dx = Math.sin(th) * cp, dy = Math.sin(phi), dz = Math.cos(th) * cp;
    const kx = 0, ky = Y_ARMPIT, kz = -0.01;
    let t = 0.02, prev = t;
    for (let i = 0; i < 48; i++) {
      if (S.eval(kx + dx * t, ky + dy * t, kz + dz * t, torso) - off > 0) break;
      prev = t; t += 0.01;
    }
    let a = prev, b = t;
    for (let i = 0; i < 7; i++) { const m = (a + b) * 0.5; if (S.eval(kx + dx * m, ky + dy * m, kz + dz * m, torso) - off > 0) b = m; else a = m; }
    t = (a + b) * 0.5;
    out[0] = kx + dx * t; out[1] = ky + dy * t; out[2] = kz + dz * t;
    return out;
  }
  const cToY = (c) => (c <= 1 ? lerp(Y_ARMPIT, yGirdle, (c - DOME) / (1 - DOME)) : lerp(yGirdle, Y_GROUND, c - 1));
  const yToC = (y) => (y >= yGirdle ? DOME + ((Y_ARMPIT - y) / (Y_ARMPIT - yGirdle)) * (1 - DOME) : 1 + (yGirdle - y) / (yGirdle - Y_GROUND));
  return { S, radius, dome, cToY, yToC, yGirdle, torso, lower };
}

/** c for a point on the shoulder dome given its elevation angle (radians) from the chest core. */
export const cOfPhi = (phi) => DOME * (1 - phi / PHI_MAX);

/**
 * Loft a garment.
 * spec:
 *   top(theta) → c, bottom(theta) → c          edges (c in garment space)
 *   range: [theta0, theta1] | null             open sheet between two angles, or a closed tube when null
 *   cols, rows                                 grid resolution
 *   offset                                     cloth distance from the body (m, human scale)
 *   cinch: number | null                       c at which a girdle gathers the cloth (hang restarts there)
 *   blouse                                     overhang of cloth pouched above the girdle (m)
 *   flare                                      extra radius per unit c below the girdle
 *   folds: {n1, n2, depth, minDepth, cling}    fold counts around a full turn, max depth, depth where cloth is taut
 *   roll                                       thickness of a rolled top edge (hip-wrapped himation)
 *   hole(theta, c) → bool                      faces whose centre lies in the hole are dropped (armholes)
 *   color, trim, trimWidth (in s), trimGlow    vertex colours (THREE.Color-like {r,g,b})
 *   hemWave                                    zig-zag of the hem following the folds (m)
 *   sway                                       0..1 how freely the garment moves in the wind
 *   weights(x, y, z, outI, outW, o4)           skin weights writer
 * @returns part (avatar vertex format) with part.grid = {nc, rows}
 */
export function drape(env, spec) {
  const closed = !spec.range;
  const th0 = closed ? -Math.PI : spec.range[0], th1 = closed ? Math.PI : spec.range[1];
  const cols = spec.cols, rows = spec.rows;
  const nc = closed ? cols : cols + 1;
  const off = spec.offset ?? 0.012;
  const F = { n1: 13, n2: 21, depth: 0.03, minDepth: 0.004, cling: 1, ...(spec.folds || {}) };
  const seed = spec.seed ?? 1;
  const part = emptyPart(nc * (rows + 1), 0);
  const P = part.pos, slackA = new Float32Array(nc * (rows + 1)), foldA = new Float32Array(nc * (rows + 1));
  const tmp = [0, 0, 0];
  const cinch = spec.cinch ?? null;
  const mask = spec.mask;

  for (let j = 0; j < nc; j++) {
    const th = th0 + ((th1 - th0) * j) / cols;
    const cT = spec.top(th), cB = spec.bottom(th);
    let hang = 0;      // plumb radius the cloth has reached so far
    let hangFrom = cT, prevC = -1;
    // slow drift of the fold pattern from column to column so pleats are never perfectly regular
    const n1 = F.n1, n2 = F.n2;
    const amp = 0.65 + 0.7 * noise3(Math.cos(th) * 1.7 + seed, Math.sin(th) * 1.7, seed * 3.1);
    for (let i = 0; i <= rows; i++) {
      const s = i / rows;
      const c = cT + (cB - cT) * s;
      const v = j + i * nc;
      let x, y, z, slack = 0;
      if (c < DOME) {
        env.dome(PHI_MAX * (1 - c / DOME), th, off, tmp);
        x = tmp[0]; y = tmp[1]; z = tmp[2];
        hang = Math.max(hang, Math.hypot(x, z)); hangFrom = DOME;
      } else {
        y = env.cToY(c);
        const rBody = env.radius(y, th, off, mask ?? (c <= 1 ? env.torso : env.lower));
        if (cinch !== null && prevC < cinch && c >= cinch) { hang = rBody; hangFrom = c; }   // the girdle gathers the cloth
        hang = Math.max(hang, rBody);
        let r = hang + (spec.flare ?? 0.02) * Math.max(0, c - hangFrom);
        if (cinch !== null && c < cinch) {
          r = lerp(r, rBody, sm(cinch - 0.09, cinch, c));
          const t = (cinch - c) / 0.2;
          if (spec.blouse && t < 1) r += spec.blouse * Math.sin(t * Math.PI);   // cloth pouched over the girdle
        }
        slack = r - rBody;
        x = Math.sin(th) * r; z = Math.cos(th) * r;
      }
      prevC = c;
      // rolled top edge
      if (spec.roll && s < 0.12) { const t = s / 0.12; const bulge = spec.roll * Math.sin(t * Math.PI); const rr = Math.hypot(x, z) || 1; x += (x / rr) * bulge; z += (z / rr) * bulge; }
      P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z;
      slackA[v] = slack;
      // fold field: tubular ridges with narrow valleys; two interfering trains, slanting slightly as they fall
      const yy = y * 2.2;
      const w1 = Math.cos(n1 * th + 1.3 * Math.sin(yy + seed) + seed * 2.0);
      const w2 = Math.cos(n2 * th - 0.9 * Math.sin(yy * 1.7 + seed * 1.3) + seed * 5.0);
      const f1 = 1 - Math.pow(0.5 + 0.5 * w1, 2.2), f2 = 1 - Math.pow(0.5 + 0.5 * w2, 2.2);
      foldA[v] = (0.62 * f1 + 0.38 * f2) * amp;
    }
  }
  // spans: cloth bridges hollows around the body (between the legs, the small of the back) instead of dipping into them
  if (spec.span !== false) {
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 0; i <= rows; i++) for (let j = 0; j < nc; j++) {
        const jl = closed ? (j + nc - 1) % nc : Math.max(0, j - 1), jr = closed ? (j + 1) % nc : Math.min(nc - 1, j + 1);
        const v = j + i * nc, a = jl + i * nc, b = jr + i * nc;
        if (P[v * 3 + 1] > Y_ARMPIT) continue;
        const rv = Math.hypot(P[v * 3], P[v * 3 + 2]), ra = Math.hypot(P[a * 3], P[a * 3 + 2]), rb = Math.hypot(P[b * 3], P[b * 3 + 2]);
        const target = 0.5 * (ra + rb) * 0.992;
        if (rv < target) { const k = target / Math.max(rv, 1e-4); P[v * 3] *= k; P[v * 3 + 2] *= k; slackA[v] += target - rv; }
      }
    }
  }
  // folds: depth follows slack (taut cloth is smooth), ramps in below the top edge and the girdle
  for (let j = 0; j < nc; j++) {
    const th = th0 + ((th1 - th0) * j) / cols;
    const cT = spec.top(th), cB = spec.bottom(th);
    for (let i = 0; i <= rows; i++) {
      const s = i / rows, v = j + i * nc, c = cT + (cB - cT) * s;
      let ramp = sm(0, 0.16, s);
      if (cinch !== null) ramp *= 0.35 + 0.65 * sm(0.0, 0.14, Math.abs(c - cinch));
      const depth = Math.min(F.depth, F.minDepth + slackA[v] * F.cling) * ramp;
      const d = depth * (foldA[v] - 0.42);
      const x = P[v * 3], z = P[v * 3 + 2], rr = Math.hypot(x, z) || 1;
      const k = (rr + d) / rr;
      P[v * 3] = x * k; P[v * 3 + 2] = z * k;
      if (spec.hemWave && s > 0.8) P[v * 3 + 1] -= spec.hemWave * (foldA[v] - 0.5) * sm(0.8, 1, s);
      // baked shading: valleys of the folds sit in shadow
      const valley = 1 - foldA[v];
      const ao = 1 - Math.min(0.55, (depth / 0.03) * 0.5 * valley * valley);
      const t = spec.trim && (s > 1 - (spec.trimWidth ?? 0.035) || (spec.trimTop && s < spec.trimTop)) ? spec.trim : spec.color;
      // a second, thinner line of trim just above the border
      const band = spec.trim && spec.trimWidth && s > 1 - spec.trimWidth * 2.1 && s < 1 - spec.trimWidth * 1.6 ? spec.trim : t;
      part.col[v * 3] = band.r * ao; part.col[v * 3 + 1] = band.g * ao; part.col[v * 3 + 2] = band.b * ao;
      const free = Math.min(1, slackA[v] / 0.06);
      part.aux[v * 4] = (spec.sway ?? 0.6) * sm(0.05, 1, s) * (0.25 + 0.75 * free) * (0.4 + 0.6 * s);
      part.aux[v * 4 + 1] = band === spec.trim ? (spec.trimGlow ?? 0) : 0;
      part.aux[v * 4 + 2] = 0; part.aux[v * 4 + 3] = 0.85;
      spec.weights(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], part.skinI, part.skinW, v * 4);
    }
  }
  // faces
  const idx = [];
  const ncols = cols;
  for (let i = 0; i < rows; i++) for (let j = 0; j < ncols; j++) {
    const j2 = closed ? (j + 1) % nc : j + 1;
    if (spec.hole) {
      const th = th0 + ((th1 - th0) * (j + 0.5)) / cols;
      const cT = spec.top(th), cB = spec.bottom(th);
      if (spec.hole(th, cT + (cB - cT) * ((i + 0.5) / rows))) continue;
    }
    const a = j + i * nc, b = j2 + i * nc, c2 = j2 + (i + 1) * nc, d = j + (i + 1) * nc;
    idx.push(a, d, b, b, d, c2);
  }
  part.idx = new Uint32Array(idx);
  gridNormals(part, nc, rows, closed);
  part.grid = { nc, rows };   // vertex (column j, row i) = j + i * nc — lets jewellery be pinned onto the cloth
  return part;
}

/** Smooth normals of a (cols × rows) grid, outward for theta increasing with j and c increasing with i. */
function gridNormals(part, nc, rows, closed) {
  const P = part.pos, N = part.nor;
  for (let i = 0; i <= rows; i++) for (let j = 0; j < nc; j++) {
    const jl = closed ? (j + nc - 1) % nc : Math.max(0, j - 1), jr = closed ? (j + 1) % nc : Math.min(nc - 1, j + 1);
    const iu = Math.max(0, i - 1), id = Math.min(rows, i + 1);
    const a = (jl + i * nc) * 3, b = (jr + i * nc) * 3, u = (j + iu * nc) * 3, d = (j + id * nc) * 3;
    const tx = P[b] - P[a], ty = P[b + 1] - P[a + 1], tz = P[b + 2] - P[a + 2];
    const sx = P[d] - P[u], sy = P[d + 1] - P[u + 1], sz = P[d + 2] - P[u + 2];
    // theta runs +Z → +X (clockwise seen from above), rows run downward: outward = down × around
    let nx = sy * tz - sz * ty, ny = sz * tx - sx * tz, nz = sx * ty - sy * tx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const v = (j + i * nc) * 3;
    N[v] = nx; N[v + 1] = ny; N[v + 2] = nz;
  }
}

/**
 * A band of cloth laid across the body along a path in garment space (the himation thrown over a shoulder, a baldric,
 * a girdle). path(t) → [theta, c] for t in 0..1;  width in metres;  ridges = number of lengthwise folds;
 * bridge = angle (radians) over which a band below the waist spans hollows instead of dipping into them.
 */
export function band(env, spec) {
  const n = spec.segments ?? 48, m = spec.across ?? 12;
  const part = emptyPart((n + 1) * (m + 1), n * m * 2);
  const P = part.pos, tmp = [0, 0, 0];
  const off = spec.offset ?? 0.02;
  const ridges = spec.ridges ?? 4, bridge = spec.bridge ?? 0;
  const pt = (th, c, o, out) => {
    if (c < DOME) return env.dome(PHI_MAX * (1 - c / DOME), th, o, out);
    const y = env.cToY(c), mask = c <= 1 ? env.torso : env.lower;
    let r = env.radius(y, th, o, mask);
    if (bridge > 0) r = Math.max(r, env.radius(y, th - bridge, o, mask) * 0.985, env.radius(y, th + bridge, o, mask) * 0.985);   // span hollows
    out[0] = Math.sin(th) * r; out[1] = y; out[2] = Math.cos(th) * r;
    return out;
  };
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const [th, c] = spec.path(t);
    const [th2, c2] = spec.path(Math.min(1, t + 0.01)), [th1, c1] = spec.path(Math.max(0, t - 0.01));
    // across direction in garment space: perpendicular to the path, measured in metres (≈0.6 m per unit c, 0.17 m per radian)
    const dth = (th2 - th1) * 0.17, dc = (c2 - c1) * 0.6;
    const dl = Math.hypot(dth, dc) || 1;
    const ath = (-dc / dl) / 0.17, ac = (dth / dl) / 0.6;
    const w = (typeof spec.width === 'function' ? spec.width(t) : spec.width) * 0.5;
    for (let k = 0; k <= m; k++) {
      const u = (k / m) * 2 - 1;
      const fold = 0.5 + 0.5 * Math.cos(u * Math.PI * ridges + t * 3.0 + (spec.seed ?? 0));
      const tube = 1 - Math.pow(fold, 2.0);
      const edge = 1 - u * u;
      const o = off + (spec.depth ?? 0.014) * tube * (0.35 + 0.65 * edge) + 0.006 * edge;
      pt(th + ath * w * u, Math.max(0.02, c + ac * w * u), o, tmp);
      const v = i * (m + 1) + k;
      P[v * 3] = tmp[0]; P[v * 3 + 1] = tmp[1]; P[v * 3 + 2] = tmp[2];
      const ao = 1 - 0.45 * (1 - tube) * (1 - tube);
      const col = spec.trim && Math.abs(u) > 0.86 ? spec.trim : spec.color;
      part.col[v * 3] = col.r * ao; part.col[v * 3 + 1] = col.g * ao; part.col[v * 3 + 2] = col.b * ao;
      part.aux[v * 4] = (spec.sway ?? 0.15) * edge; part.aux[v * 4 + 3] = 0.85;
      spec.weights(tmp[0], tmp[1], tmp[2], part.skinI, part.skinW, v * 4);
    }
  }
  let q = 0;
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) {
    const a = i * (m + 1) + k, b = a + 1, c = a + m + 1, d = c + 1;
    part.idx[q++] = a; part.idx[q++] = c; part.idx[q++] = b; part.idx[q++] = b; part.idx[q++] = c; part.idx[q++] = d;
  }
  bandNormals(part, n, m);
  windWithNormals(part);
  return part;
}

/** Make the triangle winding agree with the vertex normals (two-sided cloth is lit by which way a face is wound). */
function windWithNormals(part) {
  const P = part.pos, N = part.nor, I = part.idx;
  let agree = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    agree += Math.sign((uy * vz - uz * vy) * N[a] + (uz * vx - ux * vz) * N[a + 1] + (ux * vy - uy * vx) * N[a + 2]);
  }
  if (agree < 0) for (let t = 0; t < I.length; t += 3) { const k = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = k; }
}

function bandNormals(part, n, m) {
  const P = part.pos, N = part.nor;
  for (let i = 0; i <= n; i++) for (let k = 0; k <= m; k++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(n, i + 1), k0 = Math.max(0, k - 1), k1 = Math.min(m, k + 1);
    const a = (i0 * (m + 1) + k) * 3, b = (i1 * (m + 1) + k) * 3, c = (i * (m + 1) + k0) * 3, d = (i * (m + 1) + k1) * 3;
    const tx = P[b] - P[a], ty = P[b + 1] - P[a + 1], tz = P[b + 2] - P[a + 2];
    const sx = P[d] - P[c], sy = P[d + 1] - P[c + 1], sz = P[d + 2] - P[c + 2];
    let nx = ty * sz - tz * sy, ny = tz * sx - tx * sz, nz = tx * sy - ty * sx;
    const v = (i * (m + 1) + k) * 3;
    // orient away from the body axis
    if (nx * P[v] + nz * P[v + 2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1;
    N[v] = nx / l; N[v + 1] = ny / l; N[v + 2] = nz / l;
  }
}

/**
 * Skin weights for cloth by height and side: chest → spine → hips, with the skirts borrowing a little from the thighs
 * so the cloth breaks over a bent knee. bones: {chest, spine, hips, thighL, thighR}
 */
export function clothWeights(bones, legPull = 0.8) {
  return (x, y, z, I, W, o) => {
    let wc = sm(1.16, 1.3, y), ws = 0, wh = 0, wl = 0, wr = 0;
    ws = (1 - wc) * sm(1.0, 1.12, y);
    const rest = 1 - wc - ws;
    const leg = rest * legPull * sm(0.9, 0.55, y);
    wh = rest - leg;
    const side = sm(-0.05, 0.05, x);
    wl = leg * side; wr = leg * (1 - side);
    // pack the four strongest
    const cand = [[bones.chest, wc], [bones.spine, ws], [bones.hips, wh], [bones.thighL, wl], [bones.thighR, wr]].sort((a, b) => b[1] - a[1]);
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += cand[k][1];
    for (let k = 0; k < 4; k++) { I[o + k] = cand[k][0]; W[o + k] = cand[k][1] / (sum || 1); }
  };
}
