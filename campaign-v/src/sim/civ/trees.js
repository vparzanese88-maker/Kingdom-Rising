// Civ core · trees: spatial index (grid buckets), helpers, forest fire and regrowth. PURE JS.
// Events emitted: 'world:treesChanged' {} (throttled; world.treeVersion is bumped on every change).
import { WORLD, heightAt, slopeAt, fertilityAt } from '../world.js';
import { newId } from '../state.js';
import { hash2 } from '../../core/rng.js';
import { ctxOf, protectedAt } from './ctx.js';

const TC = 32, TN = WORLD.SIZE / TC;
const cellOf = (x, z) => {
  let gx = ((x + WORLD.HALF) / TC) | 0, gz = ((z + WORLD.HALF) / TC) | 0;
  if (gx < 0) gx = 0; else if (gx >= TN) gx = TN - 1;
  if (gz < 0) gz = 0; else if (gz >= TN) gz = TN - 1;
  return gz * TN + gx;
};

// Save/load: trees are saved packed (sim.js packTrees: position to 1/32767 of the half-map, scale to 1/100), so every tree
// is kept ON that grid from the moment it is made or grows (snapTree) — a run that is saved and its reloaded copy then
// stand among exactly the same trees. When a burning tree burns out is kept in the state too (civ.flags.treeBurn,
// tree id → end time), and the fire is walked in id order, so a fire in progress continues identically after a load.
const QX = 32767, QH = WORLD.HALF;
export const snapCoord = (v) => (Math.max(-32768, Math.min(32767, Math.round((v / QH) * QX))) / QX) * QH;
export const snapScale = (v) => Math.max(0, Math.min(255, Math.round(v * 100))) / 100;
export function snapTree(t) { t.x = snapCoord(t.x); t.z = snapCoord(t.z); t.scale = snapScale(t.scale); return t; }
/** The saved table of burning trees: tree id → the time it burns out. */
const byIdAsc = (a, b) => a.id - b.id;
function burnTable(sim) {
  const F = sim.state.civ.flags || (sim.state.civ.flags = {});
  let b = F.treeBurn;
  if (!b || typeof b !== 'object' || Array.isArray(b)) b = F.treeBurn = {};
  return b;
}

/** The tree index for the current world (rebuilt automatically if someone replaced or resized world.trees behind our back). */
export function treeIndex(sim) {
  const ctx = ctxOf(sim), trees = sim.state.world.trees;
  let ix = ctx.trees;
  if (ix && ix.arr === trees && ix.n === trees.length) return ix;
  const buckets = new Array(TN * TN).fill(null), byId = new Map();
  const burn = burnTable(sim), t = sim.state.time.t;
  for (let i = 0; i < trees.length; i++) {
    const tr = snapTree(trees[i]), c = cellOf(tr.x, tr.z);
    (buckets[c] || (buckets[c] = [])).push(tr);
    byId.set(tr.id, tr);
    // a fire from an older save (or lit behind our back) burns for a while yet
    if (tr.state === 1 && !Number.isFinite(burn[tr.id])) burn[tr.id] = t + 20 + hash2(tr.id, 7, 3) * 25;
  }
  // each bucket in id order (new trees take the highest id and removals keep the order), so a query lists the same trees in
  // the same order whatever the history of the array — and a reloaded world draws the same lots
  for (let i = 0; i < buckets.length; i++) { const b = buckets[i]; if (b && b.length > 1) b.sort(byIdAsc); }
  ix = ctx.trees = { arr: trees, n: trees.length, buckets, byId };
  return ix;
}

/** Bump the version now; emit the event at most a few times per second of play (flushed from the civ step). */
export function treesChanged(sim) {
  const ctx = ctxOf(sim);
  sim.state.world.treeVersion++;
  if (ctx.treeSteps >= 40) { ctx.treeSteps = 0; ctx.treePending = false; sim.events.emit('world:treesChanged', {}); } else ctx.treePending = true;
}
export function flushTrees(sim) {
  const ctx = ctxOf(sim);
  ctx.treeSteps++;
  if (ctx.treePending && ctx.treeSteps >= 40) { ctx.treeSteps = 0; ctx.treePending = false; sim.events.emit('world:treesChanged', {}); }
}

export function treesInRadius(sim, x, z, r, out = []) {
  const ix = treeIndex(sim), r2 = r * r;
  const x0 = Math.max(0, ((x - r + WORLD.HALF) / TC) | 0), x1 = Math.min(TN - 1, ((x + r + WORLD.HALF) / TC) | 0);
  const z0 = Math.max(0, ((z - r + WORLD.HALF) / TC) | 0), z1 = Math.min(TN - 1, ((z + r + WORLD.HALF) / TC) | 0);
  for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) {
    const b = ix.buckets[gz * TN + gx];
    if (!b) continue;
    for (let i = 0; i < b.length; i++) { const t = b[i], dx = t.x - x, dz = t.z - z; if (dx * dx + dz * dz <= r2) out.push(t); }
  }
  return out;
}
/** Number of living trees in the index cell around (x,z) and its 8 neighbours — a cheap forest-density probe. */
export function treeDensity(sim, x, z) {
  const ix = treeIndex(sim);
  const cx = Math.min(TN - 1, Math.max(0, ((x + WORLD.HALF) / TC) | 0)), cz = Math.min(TN - 1, Math.max(0, ((z + WORLD.HALF) / TC) | 0));
  let n = 0;
  for (let gz = Math.max(0, cz - 1); gz <= Math.min(TN - 1, cz + 1); gz++) for (let gx = Math.max(0, cx - 1); gx <= Math.min(TN - 1, cx + 1); gx++) {
    const b = ix.buckets[gz * TN + gx]; if (b) n += b.length;
  }
  return n;
}
export function nearestTree(sim, x, z, r, filter) {
  const ix = treeIndex(sim);
  let best = null, bd = r * r;
  const x0 = Math.max(0, ((x - r + WORLD.HALF) / TC) | 0), x1 = Math.min(TN - 1, ((x + r + WORLD.HALF) / TC) | 0);
  const z0 = Math.max(0, ((z - r + WORLD.HALF) / TC) | 0), z1 = Math.min(TN - 1, ((z + r + WORLD.HALF) / TC) | 0);
  for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) {
    const b = ix.buckets[gz * TN + gx];
    if (!b) continue;
    for (let i = 0; i < b.length; i++) { const t = b[i], dx = t.x - x, dz = t.z - z, d = dx * dx + dz * dz; if (d < bd && (!filter || filter(t))) { bd = d; best = t; } }
  }
  return best;
}

function insert(sim, tree) {
  snapTree(tree);
  const ix = treeIndex(sim);
  sim.state.world.trees.push(tree);
  const c = cellOf(tree.x, tree.z);
  (ix.buckets[c] || (ix.buckets[c] = [])).push(tree);
  ix.byId.set(tree.id, tree);
  ix.n = ix.arr.length;
}
/** Add one tree (no terrain checks: the caller — often a god — decides where). */
export function addTree(sim, kind, x, z, scale = 1) {
  const st = sim.state;
  x = Math.max(-WORLD.HALF + 1, Math.min(WORLD.HALF - 1, +x || 0)); z = Math.max(-WORLD.HALF + 1, Math.min(WORLD.HALF - 1, +z || 0));
  const tree = { id: newId(st), x, z, kind: kind || 'oak', scale: Math.max(0.2, Math.min(1.6, +scale || 1)), state: 0 };
  insert(sim, tree);
  treesChanged(sim);
  return tree;
}
function unlink(sim, ix, t) {
  const b = ix.buckets[cellOf(t.x, t.z)];
  if (b) { const i = b.indexOf(t); if (i >= 0) b.splice(i, 1); }   // (order kept: a bucket stays in id order)
  if (ix.byId.get(t.id) === t) ix.byId.delete(t.id);
  unburn(sim, t);
}
function unburn(sim, t) { const B = sim.state.civ.flags && sim.state.civ.flags.treeBurn; if (B && B[t.id] !== undefined) delete B[t.id]; }
export function removeTree(sim, t) {
  if (!t) return;
  const ix = treeIndex(sim), arr = ix.arr, i = arr.indexOf(t);
  if (i < 0) return;
  arr[i] = arr[arr.length - 1]; arr.pop();
  unlink(sim, ix, t); ix.n = arr.length;
  treesChanged(sim);
}
/** Remove every tree within r of (x,z) in one pass (used when clearing building plots). Returns the number removed. */
export function clearTrees(sim, x, z, r) {
  const list = treesInRadius(sim, x, z, r);
  if (!list.length) return 0;
  const ix = treeIndex(sim), kill = new Set(list), arr = ix.arr;
  let w = 0;
  for (let i = 0; i < arr.length; i++) { const t = arr[i]; if (!kill.has(t)) arr[w++] = t; }
  arr.length = w;
  for (const t of list) unlink(sim, ix, t);
  ix.n = arr.length;
  treesChanged(sim);
  return list.length;
}
/** Set a living tree alight (state 1). It burns for a while, may spread, and ends as a snag (state 2). */
export function igniteTree(sim, t) {
  if (!t || t.state !== 0) return;
  if (protectedAt(sim, t.x, t.z)) return;
  const ix = treeIndex(sim);
  t.state = 1;
  burnTable(sim)[t.id] = sim.state.time.t + 18 + sim.rng.range(0, 26) * t.scale;
  void ix;
  treesChanged(sim);
}
/** Kill a tree outright: it becomes a dead snag (state 2). */
export function killTree(sim, t) {
  if (!t || t.state === 2) return;
  unburn(sim, t);
  t.state = 2;
  treesChanged(sim);
}
/** Fell a tree: it becomes a stump (state 3) that later sprouts again. */
export function fellTree(sim, t) {
  if (!t || t.state === 3) return;
  unburn(sim, t);
  t.state = 3;
  treesChanged(sim);
}

/** The tree that naturally grows at a spot (biome rule shared with worldgen). */
export function kindFor(world, x, z, h, rnd) {
  const south = z / 1100;
  if (h < 7 && south + (rnd - 0.5) * 0.5 > 0.05 && rnd < 0.8) return 'palm';
  if (h > 150) return rnd < 0.94 ? 'pine' : 'cypress';
  if (h > 85) return rnd < 0.6 ? 'pine' : rnd < 0.93 ? 'oak' : 'cypress';
  const f = fertilityAt(world, x, z);
  if (f < 0.3) return rnd < 0.62 ? 'olive' : rnd < 0.82 ? 'cypress' : 'oak';
  return rnd < 0.66 ? 'oak' : rnd < 0.82 ? 'olive' : rnd < 0.92 ? 'cypress' : 'pine';
}
/** Grow up to n young trees in a disc (on land, off steep rock). Returns how many took root. */
export function growTrees(sim, x, z, r, n, kind) {
  const st = sim.state, w = st.world, rng = sim.rng;
  let added = 0;
  n = Math.max(0, Math.min(2000, n | 0));
  for (let i = 0, tries = 0; i < n && tries < n * 4; tries++) {
    const [dx, dz] = rng.disc(r);
    const tx = x + dx, tz = z + dz;
    const h = heightAt(w, tx, tz);
    if (h < w.seaLevel + 0.8 || slopeAt(w, tx, tz) > 0.95) continue;
    const k = kind || kindFor(w, tx, tz, h, rng.next());
    insert(sim, { id: newId(st), x: tx, z: tz, kind: k, scale: rng.range(0.3, 0.75), state: 0 });
    added++; i++;
  }
  if (added) treesChanged(sim);
  return added;
}

/** Forest fire: burning trees spread by wind and dryness, are doused by rain and burn out to snags. Call once per sim second. */
export function stepTreeFire(sim, igniteBuildingNear) {
  const B = sim.state.civ.flags && sim.state.civ.flags.treeBurn;
  if (!B) return;
  let any = false; for (const k in B) { any = true; break; }   // eslint-disable-line no-unused-vars
  if (!any) return;
  const ix = treeIndex(sim);
  const st = sim.state, wx = st.weather, t = st.time.t, rng = sim.rng;
  const dry = Math.max(0.05, Math.min(1.6, 1 - (wx.wetness || 0) - (wx.rain || 0) * 0.9 - (wx.snowCover || 0) * 0.6 + (wx.drought || 0) * 0.6));
  const wind = wx.wind || 0, wdx = Math.sin(wx.windDir || 0), wdz = Math.cos(wx.windDir || 0);
  let changed = false, budget = 30;
  const near = [];
  // in id order (integer keys of a plain object iterate ascending, before and after a save alike)
  for (const k of Object.keys(B)) {
    const tr = ix.byId.get(+k), end = B[k];
    if (!tr || tr.state !== 1) { delete B[k]; continue; }
    if ((wx.rain || 0) > 0.25 && rng.chance(wx.rain * 0.22)) { tr.state = 2; delete B[k]; changed = true; continue; }
    if (t >= end) { tr.state = 2; delete B[k]; changed = true; continue; }
    if (budget > 0 && rng.chance(0.11 * dry * (1 + wind / 10))) {
      // spread: look a little downwind
      const cx = tr.x + wdx * wind * 0.5, cz = tr.z + wdz * wind * 0.5;
      near.length = 0;
      treesInRadius(sim, cx, cz, 9 + wind * 0.4, near);
      if (near.length) {
        const o = near[(rng.next() * near.length) | 0];
        if (o.state === 0 && !protectedAt(sim, o.x, o.z)) { o.state = 1; B[o.id] = t + 18 + rng.range(0, 26) * o.scale; changed = true; budget--; }
      }
      if (igniteBuildingNear && rng.chance(0.25)) igniteBuildingNear(tr.x, tr.z, 9);
    }
  }
  if (changed) treesChanged(sim);
}

/** Daily forest upkeep: saplings grow, stumps sprout again, old snags fall and young growth returns. */
export function growForestDaily(sim) {
  const st = sim.state, trees = st.world.trees, rng = sim.rng;
  const winter = st.time.season === 3 || (st.weather.drought || 0) > 0.5;
  let changed = false;
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    if (t.state === 0) {
      if (winter) continue;
      const max = 0.8 + hash2(t.id, 11, 5) * 0.5;
      if (t.scale < max - 0.02) { t.scale = snapScale(Math.min(max, t.scale + 0.05)); changed = true; }
    } else if (t.state === 3) {
      if (!winter && rng.chance(0.14)) { t.state = 0; t.scale = 0.25; changed = true; }
    } else if (t.state === 2) {
      if (rng.chance(0.05)) { t.state = 0; t.scale = 0.22; changed = true; }
    }
  }
  if (changed) treesChanged(sim);
}
