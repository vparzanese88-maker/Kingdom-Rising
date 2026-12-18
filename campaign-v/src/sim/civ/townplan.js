// Civ core · the shape of a Greek town: an organic street lattice laid out once, at the founding, over the land as it was.
//
// The town keeps its logical lattice (town frame u along the axis, v across it, see plan.js): blocks two house plots wide
// between the long streets, and rows of two, three or four plots between the cross streets, so the blocks are of varied
// size. Every street line then BENDS with the ground: a profile of sideways offsets along each line is chosen by dynamic
// programming to keep the street as level as it can (so lanes follow the contours and the main avenues follow the lie of
// the land), to keep off water, and to drift a little for the look of a town that grew rather than was ruled. Neighbouring
// lines bend together (a block never pinches below about nine tenths of its width). Some lines are alleys: earth lanes
// that never get paved. The warp maps the lattice onto the land: toWorld(u, v) = rotate(u + Wu(u, v), v + Wv(u, v)),
// where Wu interpolates the long streets' offsets across the blocks and Wv the cross streets'; streets, plots and blocks
// all go through the same warp, so they always agree.
//
// The plan is pure data saved in civ.flags.plan {v, rows: [[…],[…]], alleyU: [[…],[…]], alleyV: [[…],[…]], pu: [[…]], pv: [[…]]}
// (rows/alleys per side +/−; pu: one bend profile per long street line −KU..KU, pv: one per cross street line), so a loaded
// town keeps its streets whatever the god has done to the ground since. A town from an older save, which was laid out on
// the old rigid grid, gets the rigid plan (all rows three plots, no alleys, no bends) and keeps the streets it had.
import { WORLD, heightAt } from '../world.js';
import { hash2 } from '../../core/rng.js';

export const PLOT = 17, STREET = 8, HALF_ST = STREET / 2, BU = 2 * PLOT + STREET;   // a block column is 42 m centre to centre
export const KU = 9, KV = 7;                 // block columns / rows on each side of the avenues
export const STEP = 24, EXT = 432;           // bend profiles: a sample every 24 m along a line, out to ±432 m
const NS = (2 * EXT) / STEP + 1;             // samples per profile (37)
const MAX_MAIN = 24, MAX_LINE = 24;          // how far (m) a line may stray from the rigid grid
const PINCH = 7;                             // neighbouring lines differ by at most this (m): blocks keep ≥ 83% of their width
const TURN = 5;                              // a line turns at most this much (m) per sample (24 m): gentle curves

/** The plan a town from before organic streets had: the old rigid grid. */
export function rigidPlan() {
  const z = (n) => new Array(n).fill(0);
  return { v: 1, rigid: 1, rows: [z(KV).map(() => 3), z(KV).map(() => 3)], alleyU: [z(KU + 1), z(KU + 1)], alleyV: [z(KV + 1), z(KV + 1)], pu: [], pv: [] };
}

/** Rows (plots deep) of the blocks on each side: the first row by the plaza three deep, the rest two to four. */
function chooseRows(salt) {
  const rows = [[], []];
  for (let s = 0; s < 2; s++) for (let m = 0; m < KV; m++) {
    const r = hash2(m * 7 + s * 31, salt, 17);
    rows[s].push(m === 0 ? 3 : r < 0.3 ? 2 : r < 0.7 ? 3 : 4);
  }
  return rows;
}
/** Which lines are alleys (earth lanes): never the avenues nor the first ring of streets round the plaza. */
function chooseAlleys(n, salt, share) {
  const out = [[], []];
  for (let s = 0; s < 2; s++) for (let k = 0; k <= n; k++) out[s].push(k >= 2 && hash2(k * 13 + s * 57, salt, 29) < share ? 1 : 0);
  return out;
}

/** Positions of the cross-street lines (v), signed, ascending: [−Lv(KV) … −Lv(1), 0, Lv(1) … Lv(KV)]. */
function crossLines(rows) {
  const pos = [], neg = [];
  let a = 0, b = 0;
  for (let m = 0; m < KV; m++) { a += rows[0][m] * PLOT + STREET; b += rows[1][m] * PLOT + STREET; pos.push(a); neg.push(-b); }
  return neg.reverse().concat([0], pos);
}
const longLines = () => { const out = []; for (let i = -KU; i <= KU; i++) out.push(i * BU); return out; };

/**
 * Bend profiles for a family of parallel lines by dynamic programming over sideways offsets (step 3 m): cheap to walk on
 * (level), dry, near the grid, gently drifting, each line close to the one before it (built outward from the avenue).
 * at(line, along, off) → world {x, z} of a point. Returns one Float32Array(NS) per line, in the order of `lines`.
 */
function bendLines(world, lines, at, salt) {
  const sea = world.seaLevel, out = new Array(lines.length).fill(null);
  const mid = lines.indexOf(0);
  const order = [mid];
  for (let d = 1; d < lines.length; d++) { if (mid + d < lines.length) order.push(mid + d); if (mid - d >= 0) order.push(mid - d); }
  const OFF = []; for (let o = -MAX_MAIN; o <= MAX_MAIN; o += 3) OFF.push(o);
  const NO = OFF.length;
  const cost = new Float32Array(NS * NO), from = new Int16Array(NS * NO), hts = new Float32Array(NS * NO);
  for (const li of order) {
    const L = lines[li], main = L === 0, ref = main ? null : out[li + (li > mid ? -1 : 1)];
    const lim = main ? MAX_MAIN : MAX_LINE;
    // a smooth drift of its own, so even a flat plain gets streets that wander a little
    const ph = hash2(li, salt, 3) * 6.283, ph2 = hash2(li, salt, 5) * 6.283, amp = main ? 6 : 10;
    const w1 = 80 + hash2(li, salt, 7) * 70, w2 = 33 + hash2(li, salt, 9) * 20;
    for (let j = 0; j < NS; j++) {
      const s = -EXT + j * STEP;
      const drift = amp * (Math.sin(s / w1 + ph) + 0.5 * Math.sin(s / w2 + ph2));
      for (let q = 0; q < NO; q++) {
        const o = OFF[q], k = j * NO + q;
        if (Math.abs(o) > lim || (ref && Math.abs(o - ref[j]) > PINCH)) { cost[k] = Infinity; hts[k] = 0; continue; }
        const p = at(L, s, o), h = heightAt(world, p.x, p.z);
        hts[k] = h;
        cost[k] = (h < sea + 0.6 ? 260 : 0) + Math.abs(o) * 0.08 + Math.abs(o - drift) * 0.16;
      }
    }
    for (let j = 1; j < NS; j++) for (let q = 0; q < NO; q++) {
      const k = j * NO + q;
      if (cost[k] === Infinity) continue;
      let best = Infinity, bq = -1;
      for (let r = 0; r < NO; r++) {
        const kp = (j - 1) * NO + r, c0 = cost[kp];
        if (c0 === Infinity || Math.abs(OFF[r] - OFF[q]) > TURN + 1e-6) continue;
        const c = c0 + Math.abs(hts[k] - hts[kp]) * 3 + Math.abs(OFF[r] - OFF[q]) * 0.5;
        if (c < best) { best = c; bq = r; }
      }
      if (bq < 0) { cost[k] = Infinity; continue; }
      cost[k] += best; from[k] = bq;
    }
    // trace back the cheapest line (if nothing was feasible, the line stays on the grid / follows its neighbour)
    let bq = -1, bc = Infinity;
    for (let q = 0; q < NO; q++) { const c = cost[(NS - 1) * NO + q]; if (c < bc) { bc = c; bq = q; } }
    const prof = new Float32Array(NS);
    if (bq < 0) { for (let j = 0; j < NS; j++) prof[j] = ref ? ref[j] : 0; }
    else for (let j = NS - 1; j >= 0; j--) { prof[j] = OFF[bq]; if (j > 0) bq = from[j * NO + bq]; }
    out[li] = prof;
  }
  return out;
}

/** Lay out a new town plan for a hearth at (cx, cz) with its avenue along `axis`, over the land as it is now. */
export function makePlan(world, cx, cz, axis, salt) {
  const ca = Math.cos(axis), sa = Math.sin(axis);
  const lin = (u, v) => ({ x: cx + u * ca - v * sa, z: cz + u * sa + v * ca });
  const rows = chooseRows(salt), alleyU = chooseAlleys(KU, salt, 0.35), alleyV = chooseAlleys(KV, salt + 1, 0.35);
  const pu = bendLines(world, longLines(), (L, s, o) => lin(L + o, s), salt);
  const pv = bendLines(world, crossLines(rows), (L, s, o) => lin(s, L + o), salt + 7);
  const r1 = (a) => Array.from(a, (x) => Math.round(x * 10) / 10);
  return { v: 1, rows, alleyU, alleyV, pu: pu.map(r1), pv: pv.map(r1) };
}

/**
 * A compiled plan for fast queries (never saved; rebuilt from the saved plan): the line positions, the profiles as typed
 * arrays, and the warp. F = {cx, cz, ca, sa, plan, lv (cross line positions, ascending), lvSide: [[0, Lv1…], [0, Lv1…]] …}
 */
export function compilePlan(plan, cx, cz, axis) {
  const rows = plan.rows, lv = crossLines(rows);
  const side = [[0], [0]];
  for (let s = 0; s < 2; s++) { let a = 0; for (let m = 0; m < KV; m++) { a += rows[s][m] * PLOT + STREET; side[s].push(a); } }
  const prof = (arr, n) => { const out = []; for (let i = 0; i < n; i++) out.push(arr && arr[i] && arr[i].length === NS ? Float32Array.from(arr[i]) : null); return out; };
  return { cx, cz, ca: Math.cos(axis), sa: Math.sin(axis), plan, rigid: !!plan.rigid, lv, lvSide: side, pu: prof(plan.pu, 2 * KU + 1), pv: prof(plan.pv, 2 * KV + 1) };
}

function sample(p, s) {
  if (!p) return 0;
  let f = (s + EXT) / STEP;
  if (f <= 0) return p[0];
  if (f >= NS - 1) return p[NS - 1];
  const i = f | 0; f -= i;
  return p[i] + (p[i + 1] - p[i]) * f;
}
/** Sideways offsets (Wu, Wv) of the lattice point (u, v). */
export function warpAt(F, u, v, out) {
  let du = 0, dv = 0;
  if (!F.rigid) {
    // long streets: interpolate between the two lines either side of u (beyond the last line, hold it)
    let f = u / BU + KU;
    if (f <= 0) du = sample(F.pu[0], v);
    else if (f >= 2 * KU) du = sample(F.pu[2 * KU], v);
    else { const i = f | 0; f -= i; const a = sample(F.pu[i], v), b = sample(F.pu[i + 1], v); du = a + (b - a) * f; }
    // cross streets: the lines are unevenly spaced
    const lv = F.lv, n = lv.length;
    if (v <= lv[0]) dv = sample(F.pv[0], u);
    else if (v >= lv[n - 1]) dv = sample(F.pv[n - 1], u);
    else {
      let i = 0; while (i < n - 2 && v > lv[i + 1]) i++;
      const t = (v - lv[i]) / (lv[i + 1] - lv[i]), a = sample(F.pv[i], u), b = sample(F.pv[i + 1], u);
      dv = a + (b - a) * t;
    }
  }
  out.u = du; out.v = dv;
  return out;
}
const W = { u: 0, v: 0 };
/** Lattice (town frame) → world. */
export function latticeToWorld(F, u, v) {
  warpAt(F, u, v, W);
  const uu = u + W.u, vv = v + W.v;
  return { x: F.cx + uu * F.ca - vv * F.sa, z: F.cz + uu * F.sa + vv * F.ca };
}
/** World → lattice (town frame): the warp inverted by a few fixed-point steps (it is gentle, so they converge at once). */
export function worldToLattice(F, x, z) {
  const dx = x - F.cx, dz = z - F.cz, lu = dx * F.ca + dz * F.sa, lvv = -dx * F.sa + dz * F.ca;
  let u = lu, v = lvv;
  if (!F.rigid) for (let k = 0; k < 5; k++) { warpAt(F, u, v, W); u = lu - W.u; v = lvv - W.v; }
  return { u, v };
}
/** Heading of the lattice direction (du, dv) at (u, v) in the world (follows the bend of the streets there). */
export function latticeHeading(F, u, v, du, dv) {
  const a = latticeToWorld(F, u, v), b = latticeToWorld(F, u + du * 2, v + dv * 2);
  return Math.atan2(b.x - a.x, b.z - a.z);
}
/** Cross-street line position on side s (0: +v, 1: −v) and row index m (0 = the avenue). */
export const lvOf = (F, s, m) => F.lvSide[s][Math.max(0, Math.min(KV, m))];
/** Row (0..KV−1) that |v| falls in on side s, or KV−1 beyond. */
export function rowOf(F, s, av) {
  const L = F.lvSide[s];
  for (let m = 0; m < KV; m++) if (av < L[m + 1]) return m;
  return KV - 1;
}
export const isAlleyU = (F, s, k) => !!(F.plan.alleyU && F.plan.alleyU[s] && F.plan.alleyU[s][k]);
export const isAlleyV = (F, s, m) => !!(F.plan.alleyV && F.plan.alleyV[s] && F.plan.alleyV[s][m]);
