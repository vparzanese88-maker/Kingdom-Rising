// LIVING WORLD — shared helpers: the serialisable `state.living` store, a runtime (non-serialised) context per
// Simulation, a reusable spatial hash for people, land/coast finders and a coarse A* over the heightfield.
// PURE JS. Deterministic: randomness only through sim.rng.
import { heightAt, slopeAt, WORLD } from '../world.js';
import { TIME } from '../data/ages.js';
import { fillArticles } from '../story/grammar.js';

export const DAY = TIME.DAY_SECONDS;
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp100 = (v) => (v < 0 ? 0 : v > 100 ? 100 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
/** Finite number or the fallback (NaN / undefined / Infinity guard). */
export const num = (v, d = 0) => (typeof v === 'number' && v === v && v !== Infinity && v !== -Infinity ? v : d);
export const d2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };

/**
 * The living world's own persistent bookkeeping (documented in state.js as GameState.living).
 * Created lazily so that states built by fixtures or older saves are upgraded in place.
 */
export function living(state) {
  let L = state.living;
  if (!L) L = state.living = {};
  if (!L.herds) L.herds = [];
  if (!L.nextHerd) L.nextHerd = 1;
  if (!L.pens) L.pens = {};
  if (!L.fauna) L.fauna = { tick: 0, breedT: 0, wildsT: 0, pensT: 0 };
  if (!L.sick) L.sick = { cursor: 0, acc: 0, lastOutbreakDay: -99 };
  if (!L.faith) {
    L.faith = { cursor: 0, acc: 0, lastDeedT: 0, lastGoodT: -1e9, lastWrathT: -1e9, wrathX: 0, wrathZ: 0, wrathHeat: 0, graceHeat: 0,
      godFear: 0, worldFear: 0, festivalT: -1e9, exodusT: -1e9, panicT: 0, offeringT: 0, mockT: 0, mockN: 0, placateT: -1e9, driftT: 0,
      manifest: false, statsT: 0, moods: [], formT: 0 };
  }
  if (!L.prayers) L.prayers = { nextT: 0, last: {}, dryT: 0 };
  if (!L.director) L.director = { nextT: 0, pending: [], last: {}, active: {}, count: 0, fires: [], monsters: [] };
  if (!L.parties) L.parties = [];
  if (!L.rivalSeq) L.rivalSeq = 0;
  if (!L.deaths) L.deaths = { recent: [], byCause: {}, total: 0, byGod: 0, left: 0, everPop: 0, peakPop: 0, died: false, cause: null, diedByGod: false };
  if (!L.compat) L.compat = { trees: [], t: 0 };
  if (!Array.isArray(L.said)) L.said = [];
  if (!L.quiet || typeof L.quiet !== 'object') L.quiet = {};
  return L;
}

/**
 * Keep a routine log line from flooding the chronicle: true at most once per `gap` sim-seconds for `key`
 * (the event itself still happens every time; only the line is spared). On a true the number of lines held
 * back since the last one is in living(state).quiet[key].held, for a caller that wants to say "again".
 */
export function mayLog(sim, key, gap) {
  const Q = living(sim.state).quiet, t = sim.state.time.t, e = Q[key];
  if (e && t - e.t < gap) { e.n = (e.n | 0) + 1; return false; }
  Q[key] = { t, n: 0, held: e ? e.n | 0 : 0 };
  return true;
}

/**
 * How weary a city is of its own riots: the riots it has had, each counting less as it recedes (half-life 30 days).
 * 0 for a city that has never rioted, about 1 just after a first riot, 2–3 for one that riots every few weeks. A weary
 * city riots less often, comes out of each riot humbler, and its pride grows back slowly (threats.js, faith.js).
 */
export function riotWeariness(state, t = state.time.t) {
  const D = living(state).director, n = num(D.riots);
  return n > 0 ? n * Math.pow(0.5, Math.max(0, t - num(D.riotT, t)) / (DAY * 30)) : 0;
}

/**
 * A line from a bank that the chronicle has not used lately (the bank's least recently told line when every one has
 * been heard). Keeps the event log from saying the same thing about the same city twice in a short while.
 */
export function fresh(sim, bank) {
  if (!bank || !bank.length) return '';
  const said = living(sim.state).said;
  let pool = null;
  for (let i = 0; i < bank.length; i++) if (said.indexOf(bank[i]) < 0) (pool || (pool = [])).push(bank[i]);
  let line;
  if (pool) line = pool.length === 1 ? pool[0] : sim.rng.pick(pool);
  else { let best = Infinity; for (let i = 0; i < bank.length; i++) { const k = said.indexOf(bank[i]); if (k < best) { best = k; line = bank[i]; } } }
  const at = said.indexOf(line);
  if (at >= 0) said.splice(at, 1);
  said.push(line);
  if (said.length > 40) said.splice(0, said.length - 40);
  return line;
}

// ── runtime context (never serialised) ──────────────────────────────────────────────────────────
const CTX = new WeakMap();
/** Per-Simulation scratch: spatial hash, census cache, reusable arrays. Rebuilt on demand, never saved. */
export function ctx(sim) {
  let c = CTX.get(sim);
  if (!c) {
    c = { grid: new SpatialHash(16), gridT: -1e9, gridState: null, census: null, censusT: -1e9, censusState: null, tmp: [], tmp2: [], path: null };
    CTX.set(sim, c);
  }
  return c;
}
/**
 * Forget every runtime cache of this Simulation (called when the run is saved). A reloaded run starts with empty caches;
 * the run that was saved must too, or the two would read a grid / census of different ages and part ways.
 */
export function flushCtx(sim) { CTX.delete(sim); }

/** Uniform hash grid over the XZ plane with pooled buckets (no garbage once warm). */
class SpatialHash {
  constructor(cell) { this.cell = cell; this.map = new Map(); this.used = []; }
  clear() { for (let i = 0; i < this.used.length; i++) this.used[i].length = 0; this.used.length = 0; }
  _key(ix, iz) { return ((ix + 2048) << 12) | (iz + 2048); }
  insert(e) {
    const k = this._key(Math.floor(e.x / this.cell), Math.floor(e.z / this.cell));
    let b = this.map.get(k);
    if (!b) { b = []; this.map.set(k, b); }
    if (b.length === 0) this.used.push(b);
    b.push(e);
  }
  /** Append every entry within r of (x,z) that passes `filter` to `out`; returns out. */
  query(x, z, r, out, filter) {
    const c = this.cell, x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c), z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c), r2 = r * r;
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const b = this.map.get(this._key(ix, iz));
      if (!b) continue;
      for (let i = 0; i < b.length; i++) {
        const e = b[i], dx = e.x - x, dz = e.z - z;
        if (dx * dx + dz * dz <= r2 && (!filter || filter(e))) out.push(e);
      }
    }
    return out;
  }
  /** Nearest entry within r passing `filter`, or null. */
  nearest(x, z, r, filter) {
    const c = this.cell, x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c), z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c);
    let best = null, bd = r * r;
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const b = this.map.get(this._key(ix, iz));
      if (!b) continue;
      for (let i = 0; i < b.length; i++) {
        const e = b[i], dx = e.x - x, dz = e.z - z, d = dx * dx + dz * dz;
        if (d <= bd && (!filter || filter(e))) { bd = d; best = e; }
      }
    }
    return best;
  }
}

/** Spatial hash of every LIVING person (all civs), refreshed at most every 0.75 sim-seconds. */
export function peopleGrid(sim) {
  const c = ctx(sim), st = sim.state, t = st.time.t;
  if (c.gridState !== st || t - c.gridT > 0.75 || t < c.gridT) {
    const g = c.grid; g.clear();
    const P = st.people;
    for (let i = 0; i < P.length; i++) { const p = P[i]; if (p.alive && p.x === p.x && p.z === p.z) g.insert(p); }
    c.gridT = t; c.gridState = st;
  }
  return c.grid;
}

// ── land & coast ────────────────────────────────────────────────────────────────────────────────
const EDGE = WORLD.HALF - 24;
export const inWorld = (x, z) => x > -EDGE && x < EDGE && z > -EDGE && z < EDGE;
/** Depth (m) of water a determined walker can still cross: river fords and the surf, not the open sea. */
export const WADE = 1.3;
/** Dry, in-bounds ground a walker can stand on. */
export function walkable(world, x, z) { return inWorld(x, z) && heightAt(world, x, z) > world.seaLevel + 0.25; }
/** Dry ground that is neither a cliff nor bare high mountain (good for herds, camps, building sites). */
export function gentle(world, x, z, maxSlope = 0.55, maxH = 190) {
  if (!inWorld(x, z)) return false;
  const h = heightAt(world, x, z);
  return h > world.seaLevel + 0.8 && h < maxH && slopeAt(world, x, z) < maxSlope;
}
/** A random gentle land point in the ring [rMin, rMax] around (x,z), or null after `tries`. */
export function randomLand(sim, x, z, rMin, rMax, tries = 14, maxSlope = 0.55) {
  const w = sim.state.world, rng = sim.rng;
  for (let i = 0; i < tries; i++) {
    const a = rng.next() * TAU, d = rMin + (rMax - rMin) * Math.sqrt(rng.next());
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (gentle(w, px, pz, maxSlope)) return { x: px, z: pz };
  }
  return null;
}
/**
 * The shore of the MAIN island along a bearing from the map centre: marches outward from the first land it meets until
 * open water. Returns {x, z, r} of the last dry point, or null when that bearing has no land at all.
 */
export function mainCoast(world, angle) {
  const cx = Math.cos(angle), cz = Math.sin(angle);
  let last = -1, wet = 0;
  for (let r = 0; r < WORLD.HALF - 40; r += 16) {
    if (heightAt(world, cx * r, cz * r) > world.seaLevel + 0.3) { last = r; wet = 0; }
    else if (last >= 0 && ++wet >= 5) break;
  }
  return last < 0 ? null : { x: cx * last, z: cz * last, r: last };
}
/** Nudge (x,z) to the nearest walkable ground within `reach` metres (spiral probe); null if none. */
export function snapToLand(world, x, z, reach = 96) {
  if (walkable(world, x, z)) return { x, z };
  for (let r = 8; r <= reach; r += 8) {
    const n = Math.max(8, Math.floor(r / 3));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (walkable(world, px, pz)) return { x: px, z: pz };
    }
  }
  return null;
}

// ── coarse A* over the heightfield ──────────────────────────────────────────────────────────────
const PC = 32;                                   // path cell size (m)
const PN = Math.floor(WORLD.SIZE / PC);          // cells per edge
const pG = new Float32Array(PN * PN), pFrom = new Int32Array(PN * PN), pStamp = new Uint32Array(PN * PN), pClosed = new Uint32Array(PN * PN);
let pGen = 0;
const heap = [];                                 // binary heap of cell indices ordered by pF
const pF = new Float32Array(PN * PN);
function heapPush(i) { heap.push(i); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (pF[heap[p]] <= pF[heap[c]]) break; const t = heap[p]; heap[p] = heap[c]; heap[c] = t; c = p; } }
function heapPop() {
  const top = heap[0], last = heap.pop();
  if (heap.length) {
    heap[0] = last; let p = 0;
    for (;;) { const l = p * 2 + 1, r = l + 1; let m = p; if (l < heap.length && pF[heap[l]] < pF[heap[m]]) m = l; if (r < heap.length && pF[heap[r]] < pF[heap[m]]) m = r; if (m === p) break; const t = heap[p]; heap[p] = heap[m]; heap[m] = t; p = m; }
  }
  return top;
}
const cellX = (i) => ((i % PN) + 0.5) * PC - WORLD.HALF, cellZ = (i) => (Math.floor(i / PN) + 0.5) * PC - WORLD.HALF;
const cellOf = (x, z) => clamp(Math.floor((z + WORLD.HALF) / PC), 0, PN - 1) * PN + clamp(Math.floor((x + WORLD.HALF) / PC), 0, PN - 1);
function passCost(world, i, sea) {
  const x = cellX(i), z = cellZ(i), h = heightAt(world, x, z);
  if (sea) return h < world.seaLevel - 0.8 ? 1 : 0;
  if (h <= world.seaLevel - WADE) return 0;
  if (h <= world.seaLevel + 0.3) {
    // a ford can be waded only where a bank is close by: rivers yes, the open shallows between islands no
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if ((dx || dz) && heightAt(world, x + dx * PC, z + dz * PC) > world.seaLevel + 0.3) return 6;
    }
    return 0;
  }
  const s = slopeAt(world, x, z);
  if (s > 1.3) return 0;
  return 1 + s * 4 + (h > 220 ? 3 : 0);
}
function nearestPassable(world, i, sea) {
  if (passCost(world, i, sea) > 0) return i;
  const ix = i % PN, iz = Math.floor(i / PN);
  for (let r = 1; r <= 8; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    const x = ix + dx, z = iz + dz;
    if (x < 0 || z < 0 || x >= PN || z >= PN) continue;
    if (passCost(world, z * PN + x, sea) > 0) return z * PN + x;
  }
  return -1;
}
/**
 * Coarse route between two points: over land and fords for walkers (`sea` false) or over open water for boats (`sea` true).
 * Returns an array of {x,z} waypoints ending at (or beside) the goal, or null when no route exists.
 */
export function findPath(world, ax, az, bx, bz, sea = false) {
  const start = nearestPassable(world, cellOf(ax, az), sea), goal = nearestPassable(world, cellOf(bx, bz), sea);
  if (start < 0 || goal < 0) return null;
  pGen++; heap.length = 0;
  const gx = goal % PN, gz = Math.floor(goal / PN);
  pG[start] = 0; pStamp[start] = pGen; pFrom[start] = -1; pF[start] = 0; heapPush(start);
  let found = false, guard = 0;
  while (heap.length && guard++ < 20000) {
    const cur = heapPop();
    if (pClosed[cur] === pGen) continue;
    pClosed[cur] = pGen;
    if (cur === goal) { found = true; break; }
    const cx = cur % PN, cz = Math.floor(cur / PN);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= PN || nz >= PN) continue;
      const n = nz * PN + nx;
      if (pClosed[n] === pGen) continue;
      const c = passCost(world, n, sea);
      if (c <= 0) continue;
      const g = pG[cur] + c * (dx && dz ? 1.414 : 1);
      if (pStamp[n] !== pGen || g < pG[n]) {
        pStamp[n] = pGen; pG[n] = g; pFrom[n] = cur;
        pF[n] = g + Math.hypot(nx - gx, nz - gz);
        heapPush(n);
      }
    }
  }
  if (!found) return null;
  const out = [];
  for (let c = goal; c >= 0 && c !== start; c = pFrom[c]) out.push({ x: cellX(c), z: cellZ(c) });
  out.reverse();
  // the exact goal replaces the last cell centre when it is itself passable ground / water
  const gh = heightAt(world, bx, bz);
  if (sea ? gh < world.seaLevel - 0.5 : gh > world.seaLevel - WADE) { if (out.length) out[out.length - 1] = { x: bx, z: bz }; else out.push({ x: bx, z: bz }); }
  if (!out.length) out.push({ x: cellX(goal), z: cellZ(goal) });
  return out;
}

/** Turn `heading` toward the bearing of (dx,dz) by at most `maxTurn` radians; returns the new heading. */
export function turnToward(heading, dx, dz, maxTurn) {
  const want = Math.atan2(dx, dz);
  let d = want - num(heading);
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return num(heading) + clamp(d, -maxTurn, maxTurn);
}

/** Fill {a}, {b}… placeholders in a template string. */
/** Fill {placeholders}. A value put at the very start of the line is capitalised ('a mortal' → 'A mortal waited…'). */
/** 'a', 'a and b', 'a, b and c'. */
export function listJoin(items) {
  const a = (items || []).filter(Boolean);
  if (a.length <= 1) return a[0] || '';
  return a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
}

export function fill(tpl, vars) {
  // {a:key} / {A:key}: the value with its article ('{A:monster}' → 'A hydra', 'An earthborn')
  if (tpl.indexOf(':') >= 0) tpl = fillArticles(tpl, (k) => vars[k]);
  return tpl.replace(/\{(\w+)\}/g, (m, k, at) => {
    if (vars[k] === undefined) return m;
    const v = String(vars[k]);
    return at === 0 && v ? v[0].toUpperCase() + v.slice(1) : v;
  });
}
