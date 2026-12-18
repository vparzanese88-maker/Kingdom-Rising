// Civ core · navigation: a coarse walkability grid with a shortest-path tree rooted at the city centre (reachability,
// walking distance, road routing), a raster of the road network (people walk faster on roads; a bridge's deck is dry
// ground over the water, for the grid and for the feet) and the per-tick steering used by every mortal. PURE JS.
import { WORLD, heightAt } from '../world.js';
import { ctxOf, WADE } from './ctx.js';
import { wallWay, wallBlocks, slideStep } from './walls.js';

export const NC = 16, NN = WORLD.SIZE / NC;   // nav cell size (m), cells per edge
const UNREACH = 1e9;

const navIndex = (x, z) => {
  let gx = ((x + WORLD.HALF) / NC) | 0, gz = ((z + WORLD.HALF) / NC) | 0;
  if (gx < 0) gx = 0; else if (gx >= NN) gx = NN - 1;
  if (gz < 0) gz = 0; else if (gz >= NN) gz = NN - 1;
  return gz * NN + gx;
};

/** Binary min-heap over cell indices keyed by cost (typed arrays, no garbage). */
class Heap {
  constructor(n) { this.idx = new Int32Array(n * 4); this.key = new Float32Array(n * 4); this.n = 0; }
  push(i, k) {
    if (this.n >= this.idx.length) return;
    let c = this.n++;
    const idx = this.idx, key = this.key;
    while (c > 0) { const p = (c - 1) >> 1; if (key[p] <= k) break; idx[c] = idx[p]; key[c] = key[p]; c = p; }
    idx[c] = i; key[c] = k;
  }
  pop() {
    const idx = this.idx, key = this.key, top = idx[0];
    this.topKey = key[0];
    const n = --this.n;
    if (n > 0) {
      const li = idx[n], lk = key[n];
      let c = 0;
      for (;;) {
        let ch = c * 2 + 1; if (ch >= n) break;
        if (ch + 1 < n && key[ch + 1] < key[ch]) ch++;
        if (key[ch] >= lk) break;
        idx[c] = idx[ch]; key[c] = key[ch]; c = ch;
      }
      idx[c] = li; key[c] = lk;
    }
    return top;
  }
}

function newGrid() {
  const N = NN * NN;
  return { h: new Float32Array(N), ok: new Uint8Array(N), cost: new Float32Array(N), parent: new Int32Array(N), heap: new Heap(N), cx: 0, cz: 0, sea: 0 };
}
/** Sample the terrain into a grid and plant the search at the city centre (or the nearest walkable cell to it). */
function seedGrid(sim, wk) {
  const st = sim.state, w = st.world, sea = w.seaLevel, N = NN * NN, { h, ok, cost, parent, heap } = wk;
  for (let gz = 0; gz < NN; gz++) for (let gx = 0; gx < NN; gx++) h[gz * NN + gx] = heightAt(w, (gx + 0.5) * NC - WORLD.HALF, (gz + 0.5) * NC - WORLD.HALF);
  for (let i = 0; i < N; i++) { ok[i] = h[i] > sea - WADE + 0.15 ? 1 : 0; cost[i] = UNREACH; parent[i] = -1; }
  // a bridge (a road with bridge: 1) is dry ground at its deck over the water: the way on foot crosses by it
  const roads = st.roads || [];
  for (let r = 0; r < roads.length; r++) {
    const rd = roads[r];
    if (!rd.bridge) continue;
    const d = Math.hypot(rd.bx - rd.ax, rd.bz - rd.az), n = Math.max(1, Math.ceil(d / 4));
    if (!(d < 1e4)) continue;
    for (let k = 0; k <= n; k++) {
      const t = k / n, i = navIndex(rd.ax + (rd.bx - rd.ax) * t, rd.az + (rd.bz - rd.az) * t);
      if (h[i] < sea + 0.3) h[i] = sea + 0.3;
      ok[i] = 1;
    }
  }
  const c = st.civ.center;
  let root = navIndex(c.x, c.z);
  if (!ok[root]) {
    let best = -1, bd = 1e18;
    const gx0 = root % NN, gz0 = (root / NN) | 0;
    for (let dz = -8; dz <= 8; dz++) for (let dx = -8; dx <= 8; dx++) {
      const gx = gx0 + dx, gz = gz0 + dz; if (gx < 0 || gz < 0 || gx >= NN || gz >= NN) continue;
      const i = gz * NN + gx; if (ok[i] && dx * dx + dz * dz < bd) { bd = dx * dx + dz * dz; best = i; }
    }
    if (best >= 0) root = best;
  }
  heap.n = 0;
  if (ok[root]) { cost[root] = 0; heap.push(root, 0); }
  wk.cx = c.x; wk.cz = c.z; wk.sea = sea;
}
/** Run the search for at most `budget` heap pops. True when it has finished. */
function relaxGrid(wk, budget) {
  const { h, ok, cost, parent, heap } = wk, sea = wk.sea;
  while (heap.n > 0) {
    if (budget-- <= 0) return false;
    const i = heap.pop(), ci = heap.topKey;
    if (ci > cost[i] + 1e-3) continue;
    const gx = i % NN, gz = (i / NN) | 0, hi = h[i];
    for (let k = 0; k < 8; k++) {
      const dx = k === 0 || k === 4 || k === 5 ? 1 : k === 1 || k === 6 || k === 7 ? -1 : 0;
      const dz = k === 2 || k === 4 || k === 6 ? 1 : k === 3 || k === 5 || k === 7 ? -1 : 0;
      const nx = gx + dx, nz = gz + dz;
      if (nx < 0 || nz < 0 || nx >= NN || nz >= NN) continue;
      const j = nz * NN + nx;
      if (!ok[j]) continue;
      const len = k < 4 ? NC : NC * 1.4142, rise = Math.abs(h[j] - hi) / len;
      if (rise > 0.8) continue;                                  // too steep to walk
      if (k >= 4 && (!ok[gz * NN + nx] || !ok[nz * NN + gx])) continue; // no cutting corners across water
      const nc = ci + len * (1 + rise * 3 + (h[j] < sea + 0.15 ? 1.5 : 0));
      if (nc < cost[j]) { cost[j] = nc; parent[j] = i; heap.push(j, nc); }
    }
  }
  return true;
}
/**
 * The walk grid: for every 16 m cell, the cost of the best way on foot from the city centre (and the parent cell on
 * that way). `force` rebuilds it here and now (founding, moving the hearth, debug); otherwise it is whatever
 * stepWalk last finished — a refresh after the land or the sea has changed takes a couple of sim seconds.
 */
export function walkGrid(sim, force) {
  const ctx = ctxOf(sim);
  if (ctx.walk && !force) return ctx.walk;
  const wk = ctx.walk || newGrid();
  seedGrid(sim, wk); relaxGrid(wk, Infinity);
  ctx.walk = wk; ctx.walkJob = null; ctx.walkDirty = false; ctx.walkT = sim.state.time.t;
  return wk;
}
/** Every tick: when the terrain or sea level has changed, rebuild the walk grid in the background, a slice at a time. */
export function stepWalk(sim) {
  const ctx = ctxOf(sim), t = sim.state.time.t;
  if (!ctx.walk) { walkGrid(sim, true); return; }
  if (!ctx.walkJob) {
    if (!ctx.walkDirty || t - ctx.walkT < 2) return;
    const back = ctx.walkBack || (ctx.walkBack = newGrid());
    seedGrid(sim, back);
    ctx.walkJob = back; ctx.walkDirty = false;
    return;
  }
  if (relaxGrid(ctx.walkJob, 9000)) { ctx.walkBack = ctx.walk; ctx.walk = ctx.walkJob; ctx.walkJob = null; ctx.walkT = t; }
}
/** Walking cost (≈ metres, more on slopes) from the city centre, or Infinity if unreachable on foot. */
export function walkCost(sim, x, z) {
  if (x <= -WORLD.HALF || x >= WORLD.HALF || z <= -WORLD.HALF || z >= WORLD.HALF) return Infinity;
  const c = walkGrid(sim).cost[navIndex(x, z)];
  return c >= UNREACH ? Infinity : c;
}
export const reachable = (sim, x, z) => walkCost(sim, x, z) < Infinity;

/** Way-points from (x,z) back to the city centre along the path tree (coarse; [] if unreachable). */
export function pathToCentre(sim, x, z) {
  const wk = walkGrid(sim), out = [];
  let i = navIndex(x, z);
  if (wk.cost[i] >= UNREACH) return out;
  let guard = 0;
  while (i >= 0 && guard++ < 4000) {
    out.push({ x: ((i % NN) + 0.5) * NC - WORLD.HALF, z: (((i / NN) | 0) + 0.5) * NC - WORLD.HALF });
    i = wk.parent[i];
  }
  return out;
}
/** Is the straight line a→b walkable on the nav grid (dry and not too steep)? Used to straighten routes. */
export function clearLine(sim, ax, az, bx, bz) {
  const wk = walkGrid(sim), sea = sim.state.world.seaLevel;
  const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / (NC * 0.6)));
  let ph = wk.h[navIndex(ax, az)];
  for (let i = 1; i <= n; i++) {
    const t = i / n, j = navIndex(ax + (bx - ax) * t, az + (bz - az) * t);
    const hj = wk.h[j];
    if (hj < sea + 0.2 || Math.abs(hj - ph) / (d / n) > 0.55) return false;
    ph = hj;
  }
  return true;
}

// ── road raster ───────────────────────────────────────────────────────────────────────────────────────────────
const RG = WORLD.GRID, RC = WORLD.CELL;
/** Raster of the road network on the height grid: 0 none, else tier+1. Rebuilt when state.roads changes. */
export function roadGrid(sim) {
  const ctx = ctxOf(sim), roads = sim.state.roads;
  let sig = roads.length;
  for (let i = 0; i < roads.length; i++) sig = (sig * 31 + roads[i].id * 7 + roads[i].tier) | 0;
  if (ctx.roadGrid && ctx.roadSigN === sig) return ctx.roadGrid;
  const g = ctx.roadGrid || (ctx.roadGrid = new Uint8Array(RG * RG));
  g.fill(0);
  for (const r of roads) {
    const d = Math.hypot(r.bx - r.ax, r.bz - r.az), n = Math.max(1, Math.ceil(d / 4)), v = (r.tier | 0) + 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = r.ax + (r.bx - r.ax) * t, z = r.az + (r.bz - r.az) * t;
      const gx = Math.round((x + WORLD.HALF) / RC), gz = Math.round((z + WORLD.HALF) / RC);
      if (gx < 0 || gz < 0 || gx >= RG || gz >= RG) continue;
      const k = gz * RG + gx; if (g[k] < v) g[k] = v;
    }
  }
  // the decks of the bridges, on the same grid: a mortal on one walks dry over the water (onBridge)
  const bg = ctx.bridgeGrid || (ctx.bridgeGrid = new Uint8Array(RG * RG));
  bg.fill(0);
  for (const r of roads) {
    if (!r.bridge) continue;
    const d = Math.hypot(r.bx - r.ax, r.bz - r.az), n = Math.max(1, Math.ceil(d / 2));
    if (!(d < 1e4)) continue;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = r.ax + (r.bx - r.ax) * t, z = r.az + (r.bz - r.az) * t;
      for (let q = 0; q < 4; q++) {
        const gx = Math.round((x + (q & 1 ? 3 : -3) + WORLD.HALF) / RC), gz = Math.round((z + (q & 2 ? 3 : -3) + WORLD.HALF) / RC);
        if (gx >= 0 && gz >= 0 && gx < RG && gz < RG) bg[gz * RG + gx] = 1;
      }
    }
  }
  ctx.bridgeSpans = bridgeSpans(roads);
  ctx.roadSigN = sig;
  return g;
}
/**
 * The crossings: bridge pieces joined end to end into whole spans, each {ax, az, bx, bz, len} with its ends carried a few
 * metres on to the dry banks. A pure function of state.roads (in their order).
 */
function bridgeSpans(roads) {
  const segs = [];
  for (const r of roads) if (r.bridge && Number.isFinite(r.ax + r.az + r.bx + r.bz)) segs.push([r.ax, r.az, r.bx, r.bz]);
  const out = [], used = new Uint8Array(segs.length), near = (x0, z0, x1, z1) => Math.abs(x0 - x1) + Math.abs(z0 - z1) < 0.5;
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    let [ax, az, bx, bz] = segs[i], grew = true;
    while (grew) {
      grew = false;
      for (let j = 0; j < segs.length; j++) {
        if (used[j]) continue;
        const q = segs[j];
        if (near(q[0], q[1], bx, bz)) { bx = q[2]; bz = q[3]; }
        else if (near(q[2], q[3], bx, bz)) { bx = q[0]; bz = q[1]; }
        else if (near(q[2], q[3], ax, az)) { ax = q[0]; az = q[1]; }
        else if (near(q[0], q[1], ax, az)) { ax = q[2]; az = q[3]; }
        else continue;
        used[j] = 1; grew = true;
      }
    }
    const len = Math.hypot(bx - ax, bz - az);
    if (!(len > 1)) continue;
    const ux = (bx - ax) / len, uz = (bz - az) / len, e = 5;
    out.push({ ax: ax - ux * e, az: az - uz * e, bx: bx + ux * e, bz: bz + uz * e, len: len + 2 * e });
  }
  return out;
}
/**
 * A mortal about to wade a river toward a dry target takes a bridge instead when the way round by it is not much longer:
 * p.bv = [ax, az, bx, bz, phase (1: to the near end, 2: over to the far end), tx, tz (the target it was chosen for)].
 */
const DETOUR = 2, DETOUR_ADD = 100;
function chooseBridge(ctx, p, w, sea) {
  const spans = ctx.bridgeSpans;
  if (!spans || !spans.length || heightAt(w, p.tx, p.tz) < sea) return;
  const direct = Math.hypot(p.tx - p.x, p.tz - p.z);
  let best = null, bc = direct * DETOUR + DETOUR_ADD;
  for (let i = 0; i < spans.length; i++) {
    const s = spans[i];
    for (let o = 0; o < 2; o++) {
      const nx = o ? s.bx : s.ax, nz = o ? s.bz : s.az, fx = o ? s.ax : s.bx, fz = o ? s.az : s.bz;
      const toFar = Math.hypot(p.tx - fx, p.tz - fz), toNear = Math.hypot(nx - p.x, nz - p.z);
      if (toFar >= Math.hypot(p.tx - nx, p.tz - nz) || toNear >= Math.hypot(fx - p.x, fz - p.z)) continue;   // not this way over
      const c = toNear + s.len + toFar;
      if (c < bc && dryLine(w, sea, p.x, p.z, nx, nz)) { bc = c; best = [nx, nz, fx, fz, 1, p.tx, p.tz]; }
    }
  }
  if (best) { p.bv = best; p.bd = 1e9; }
}
/** Can one walk the straight line a→b on this bank (no water on it, sampled every 8 m, the ends excepted)? */
function dryLine(w, sea, ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 8);
  for (let i = 1; i < n; i++) { const t = i / n; if (heightAt(w, ax + (bx - ax) * t, az + (bz - az) * t) < sea) return false; }
  return true;
}
/** Is (x, z) on the deck of a bridge (as of the last roadGrid)? */
export function onBridge(ctx, x, z) {
  const bg = ctx.bridgeGrid;
  if (!bg) return false;
  const gx = Math.round((x + WORLD.HALF) / RC), gz = Math.round((z + WORLD.HALF) / RC);
  return gx >= 0 && gz >= 0 && gx < RG && gz < RG && bg[gz * RG + gx] === 1;
}

// ── steering ──────────────────────────────────────────────────────────────────────────────────────────────────
const PROBE = 4;
const ROT = [0.55, 1.1, 1.65, 2.2].map((a) => [Math.cos(a), Math.sin(a)]);
function passable(w, sea, h0, deep0, x, z, ctx) {
  if (x <= -WORLD.HALF + 4 || x >= WORLD.HALF - 4 || z <= -WORLD.HALF + 4 || z >= WORLD.HALF - 4) return false;
  let h1 = heightAt(w, x, z);
  if (h1 < sea && onBridge(ctx, x, z)) h1 = sea;   // the deck
  if (deep0) return true;                         // already swimming: anywhere is as good as here
  if (sea - h1 > WADE) return false;              // deep water ahead
  return Math.abs(h1 - h0) <= PROBE * 1.15;       // cliffs
}
/**
 * Move a mortal toward (p.tx,p.tz) for dt seconds at `speed`. Wades shallows slowly, hurries along roads, steps round deep
 * water and cliffs (keeping to one side until clear). Returns true on arrival. Tracks p.stuck (seconds without progress).
 */
export function stepMove(sim, ctx, p, dt, speed, arrive = 1.8) {
  let dx = p.tx - p.x, dz = p.tz - p.z;
  const d2 = dx * dx + dz * dz;
  if (d2 <= arrive * arrive) { if (p.bv) p.bv = null; p.speed = 0; return true; }
  const w = sim.state.world, sea = w.seaLevel;
  let d = Math.sqrt(d2), prog = d;
  // on the way round by a bridge: steer for its near end, then over it to the far end, then on to the target
  let bv = p.bv;
  if (bv && (bv[5] !== p.tx || bv[6] !== p.tz)) bv = p.bv = null;           // a new errand: the old way is forgotten
  if (bv) {
    const ph = bv[4], wx = ph === 1 ? bv[0] : bv[2], wz = ph === 1 ? bv[1] : bv[3];
    let ex = wx - p.x, ez = wz - p.z, ed = Math.hypot(ex, ez);
    if (ed < 3) {
      if (ph === 1) { bv[4] = 2; ex = bv[2] - p.x; ez = bv[3] - p.z; ed = Math.hypot(ex, ez); }
      else { p.bv = bv = null; }
    }
    if (bv) {
      const rest = Math.hypot(p.tx - bv[2], p.tz - bv[3]) + (bv[4] === 1 ? Math.hypot(bv[2] - bv[0], bv[3] - bv[1]) : 0);
      dx = ex; dz = ez; d = Math.max(ed, 1e-3); prog = ed + rest;
    }
  }
  let h0 = heightAt(w, p.x, p.z);
  if (h0 < sea && onBridge(ctx, p.x, p.z)) h0 = sea;   // on a bridge: dry, at the road's pace
  const depth0 = sea - h0, deep0 = depth0 > WADE;
  let sp = speed;
  if (depth0 > 0.15) sp *= deep0 ? 0.4 : 0.6;
  else {
    const rg = ctx.roadGrid;
    if (rg) {
      const gx = Math.round((p.x + WORLD.HALF) / RC), gz = Math.round((p.z + WORLD.HALF) / RC);
      const rv = gx >= 0 && gz >= 0 && gx < RG && gz < RG ? rg[gz * RG + gx] : 0;
      if (rv) sp *= 1.15 + 0.15 * rv;
    }
  }
  let ux = dx / d, uz = dz / d;
  const probe = d < PROBE ? d : PROBE;
  // stepping from dry ground into a river: is there a bridge not far out of the way?
  if (!bv && depth0 <= 0 && ctx.bridgeSpans && ctx.bridgeSpans.length && heightAt(w, p.x + ux * probe, p.z + uz * probe) < sea && !onBridge(ctx, p.x + ux * probe, p.z + uz * probe)) {
    chooseBridge(ctx, p, w, sea);
    if (p.bv) { bv = p.bv; dx = bv[0] - p.x; dz = bv[1] - p.z; d = Math.max(Math.hypot(dx, dz), 1e-3); ux = dx / d; uz = dz / d; prog = d + Math.hypot(bv[2] - bv[0], bv[3] - bv[1]) + Math.hypot(p.tx - bv[2], p.tz - bv[3]); }
  }
  // a ring wall standing across the way: round by its nearest opening (a gate, a breach, an unbuilt span; walls.js)
  const wv0 = p.wv, way = wallWay(sim.state, p, p, p.x + dx, p.z + dz);
  if (p.wv && p.wv !== wv0) p.bd = 1e9;                        // a new way round: progress is counted along it afresh
  if (way) {
    if (way.blocked) { p.speed = 0; p.stuck += dt; return false; }
    const rest = prog - d;
    // the target stands in the masonry (a spot at the wall): arrived at its face
    if (way.end && !bv && Math.hypot(way.x - p.x, way.z - p.z) <= arrive) { p.speed = 0; return true; }
    dx = way.x - p.x; dz = way.z - p.z; d = Math.max(Math.hypot(dx, dz), 1e-3); ux = dx / d; uz = dz / d;
    prog = d + way.rest + Math.max(0, rest);
  }
  if (!passable(w, sea, h0, deep0, p.x + ux * probe, p.z + uz * probe, ctx)) {
    let side = p.av || ((p.id + ((sim.state.time.t / 16) | 0)) & 1 ? 1 : -1), found = false;
    for (let pass = 0; pass < 2 && !found; pass++) {
      for (let k = 0; k < 4; k++) {
        const c = ROT[k][0], s = ROT[k][1] * side;
        const rx = ux * c - uz * s, rz = ux * s + uz * c;
        if (passable(w, sea, h0, deep0, p.x + rx * PROBE, p.z + rz * PROBE, ctx)) { ux = rx; uz = rz; found = true; break; }
      }
      if (!found) side = -side;
    }
    p.av = side;
    if (!found) { p.speed = 0; p.stuck += dt; return false; }
  } else if (p.av) p.av = 0;
  const step = Math.min(d, sp * dt);
  // the last guard: no step through a standing wall, whatever the steering round a cliff or the water proposed
  if (wallBlocks(sim.state, p.x, p.z, p.x + ux * step, p.z + uz * step)) {
    const sl = slideStep(sim.state, p.x, p.z, ux, uz, step);       // a graze of a tower's corner: slip along it
    if (!sl) { p.speed = 0; p.stuck += dt; return false; }
    ux = sl.x; uz = sl.z;
  }
  p.x += ux * step; p.z += uz * step;
  p.heading = Math.atan2(ux, uz);
  p.speed = sp;
  if (prog < p.bd - 0.4) { p.bd = prog; p.stuck = 0; } else p.stuck += dt;
  return false;
}
