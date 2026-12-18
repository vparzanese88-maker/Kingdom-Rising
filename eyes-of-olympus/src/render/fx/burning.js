// FX · everything that is on fire but is not a "fire" hazard: burning buildings (flames over the footprint, scaled by
// b.fire, with a smoke column), burning trees (state 1) and burning people (p.burning > 0).
// The world can hold tens of thousands of trees, so each list is found by a sliced scan (a few thousand entries per
// frame) and capped; when more things burn than the cap, a uniform random sample of them carries the flames.
import { BUILDING_BY_ID } from '../../sim/data/buildings.js';
import { LIT, GLOW } from './particles.js';
import { P } from './presets.js';
import { rnd, rr, rs, clamp, fin, hash1, TAU } from './common.js';

const TREE_HEIGHT = { oak: 9, pine: 13, olive: 5.5, cypress: 14, palm: 9, crystal: 7 };

/** Incremental scan of a big array for entries passing `test`, with reservoir sampling up to `cap`. */
function makeScanner(perFrame, cap, test) {
  let cur = [], next = [], i = 0, seen = 0;
  return {
    get list() { return cur; },
    step(arr) {
      if (!arr) { cur.length = 0; next.length = 0; i = 0; return; }
      const end = Math.min(arr.length, i + perFrame);
      for (; i < end; i++) {
        const e = arr[i];
        if (!e || !test(e)) continue;
        seen++;
        if (next.length < cap) next.push(e);
        else { const j = (rnd() * seen) | 0; if (j < cap) next[j] = e; }
      }
      if (i >= arr.length) { const t = cur; cur = next; next = t; next.length = 0; i = 0; seen = 0; }
    },
    /** make something show up at once, without waiting for the scan to come round */
    add(e) { if (cur.length < cap && cur.indexOf(e) < 0) cur.push(e); },
    reset() { cur.length = 0; next.length = 0; i = 0; seen = 0; },
  };
}
/** stochastic rounding: emits rate·dt particles on average with no per-entity state */
function count(rate, dt, cap) { const a = rate * dt, n = a | 0; const c = n + (rnd() < a - n ? 1 : 0); return c > cap ? cap : c; }

export function createBurning(F) {
  const game = F.game;
  const buildings = makeScanner(260, 90, (b) => b.status === 'burning');
  const trees = makeScanner(3500, 240, (t) => t.state === 1);
  const people = makeScanner(600, 90, (p) => p.burning > 0 && p.alive !== false);

  // the building being burnt this call, and the point last picked on it (shared scratch — no closures per frame)
  let cb = null, cRing = false, cLinear = false, cw = 3, cd = 3, ch = 3, cby = 0, ccs = 1, csn = 0;
  let px = 0, py = 0, pz = 0;
  /** choose where on the current structure a flame takes hold → (px, py, pz) */
  function pick() {
    const b = cb;
    if (cRing) {
      // a wall round the whole city: burn the arc nearest the eye
      const R = fin(b.data && b.data.radius, 100), a = Math.atan2(F.cam.z - b.z, F.cam.x - b.x) + rs(1.5);
      px = b.x + Math.cos(a) * R; pz = b.z + Math.sin(a) * R; py = F.sy(px, pz) + rnd() * ch;
    } else if (cLinear) {
      const t = rnd(), x2 = fin(b.data && b.data.x2, b.x), z2 = fin(b.data && b.data.z2, b.z);
      px = b.x + (x2 - b.x) * t; pz = b.z + (z2 - b.z) * t; py = F.sy(px, pz) + rnd() * ch;
    } else {
      const lx = rs(cw * 0.5), lz = rs(cd * 0.5);
      px = b.x + lx * ccs + lz * csn; pz = b.z - lx * csn + lz * ccs;
      // flames favour the roof, but lick out of walls and doorways too
      py = cby + ch * (0.2 + 0.8 * Math.sqrt(rnd()));
    }
  }

  /** smoke opacity left by the wind: 1 in a breeze, ~0.45 in a gale */
  function windThin() { return 1 / (1 + Math.max(0, Math.hypot(F.windX, F.windZ) - 5) * 0.12); }

  function burnBuilding(b, dt) {
    const def = BUILDING_BY_ID[b.type];
    if (!def) return;
    const { ps } = F;
    const f = clamp(fin(b.fire, 0.6), 0.15, 1);
    cb = b; cw = Math.max(def.w || 0, 3); cd = Math.max(def.d || 0, 3); ch = Math.max(def.h || 3, 1.5);
    cby = fin(b.y, F.gy(b.x, b.z));
    cRing = def.shape === 'ring'; cLinear = def.shape === 'linear';
    const spread = cRing || cLinear;
    const area = spread ? 160 : Math.max(16, cw * cd), side = Math.sqrt(area);
    ccs = Math.cos(b.rot || 0); csn = Math.sin(b.rot || 0);
    pick();
    const lod = F.lod(px, pz), far = F.far(px, pz);
    if (lod <= 0) return;
    const fs = clamp(side * 0.17, 0.9, 3.4) * (0.65 + 0.55 * f) * far;
    let n = count(clamp(side * 3.4, 8, 64) * f * lod * ps.throttle(GLOW), dt, 10);
    for (let i = 0; i < n; i++) {
      pick();
      ps.emit(P.FLAME, px, py, pz, rs(0.6), rr(1.5, 4.5) * fs, rs(0.6), fs);
      if ((i & 3) === 0) ps.emit(P.FLAME_CORE, px, py, pz, 0, rr(1, 3), 0, fs);
    }
    n = count(clamp(side * 0.7, 2, 14) * f * lod * ps.throttle(GLOW), dt, 4);
    for (let i = 0; i < n; i++) { pick(); ps.emit(P.EMBER, px, py + 1, pz, rs(1.5), rr(3, 9), rs(1.5), far); }
    // the smoke column, from the heart of the roof
    const thin = windThin();
    n = count(clamp(side * 0.55, 2, 9) * f * lod * (0.4 + 0.6 * thin) * ps.throttle(LIT), dt, 3);
    // a gale shears the column flat and tears it thin; at full opacity the bent plume lay over half the city as a
    // grey wall (the particles drift with the wind for their whole ten-second life)
    const heavy = f > 0.5 && area > 50 && thin > 0.7 ? P.SMOKE_DARK : P.SMOKE;
    for (let i = 0; i < n; i++) {
      pick();
      const sx = spread ? px : b.x + (px - b.x) * 0.5, sz = spread ? pz : b.z + (pz - b.z) * 0.5;
      ps.emit(heavy, sx, (spread ? py : cby + ch * 0.9) + rr(0.5, 2) * fs, sz, rs(0.8), rr(2, 5) * Math.sqrt(fs), rs(0.8), fs * (heavy === P.SMOKE_DARK ? 0.75 : 1.1) * (0.6 + 0.4 * thin), thin);
    }
    const fl = 0.75 + 0.25 * Math.sin(F.time * 12 + b.id) * Math.sin(F.time * 7.7 + b.id * 1.7);
    F.lights.add(spread ? px : b.x, (spread ? py : cby + ch) + 3, spread ? pz : b.z, 1, 0.46, 0.13, (90 + area * 1.8) * f * fl, side * 6 + 40);
  }

  function burnTree(t, dt) {
    const { ps } = F, sc = clamp(fin(t.scale, 1), 0.2, 2), H = (TREE_HEIGHT[t.kind] || 9) * sc;
    const lod = F.lod(t.x, t.z);
    if (lod <= 0) return;
    const far = F.far(t.x, t.z), gy = F.gy(t.x, t.z), fs = clamp(0.5 + H * 0.09, 0.6, 2) * far;
    let n = count(11 * lod * ps.throttle(GLOW), dt, 4);
    for (let i = 0; i < n; i++) {
      const hf = rr(0.2, 1), a = rnd() * TAU, rad = H * 0.26 * (1.1 - hf * 0.7) * rnd();
      ps.emit(P.FLAME, t.x + Math.cos(a) * rad, gy + H * hf, t.z + Math.sin(a) * rad, rs(0.5), rr(1.5, 4) * fs, rs(0.5), fs);
    }
    if (count(2.5 * lod * ps.throttle(GLOW), dt, 1) > 0) ps.emit(P.EMBER, t.x + rs(1), gy + H * rr(0.5, 1), t.z + rs(1), rs(1.5), rr(3, 8), rs(1.5), far);
    if (count(1.3 * lod * ps.throttle(LIT), dt, 1) > 0) ps.emit(P.SMOKE, t.x + rs(1), gy + H, t.z + rs(1), rs(0.8), rr(2, 4.5), rs(0.8), fs * 1.3, windThin());
    // one tree in three asks for a light; the pool keeps the few that matter
    if (lod > 0.45 && hash1(t.id) < 0.34) F.lights.add(t.x, gy + H * 0.7, t.z, 1, 0.46, 0.13, 120 * (0.75 + 0.25 * Math.sin(F.time * 10 + t.id)), 70);
  }

  function burnPerson(p, dt) {
    const { ps } = F, lod = F.lod(p.x, p.z);
    if (lod <= 0.25) return;
    const far = F.far(p.x, p.z), gy = F.sy(p.x, p.z);
    const n = count(12 * lod * ps.throttle(GLOW), dt, 3);
    for (let i = 0; i < n; i++) ps.emit(P.FLAME, p.x + rs(0.25), gy + rr(0.4, 1.5), p.z + rs(0.25), rs(0.4), rr(1, 2.5), rs(0.4), 0.42 * far);
    if (count(1.5 * lod * ps.throttle(LIT), dt, 1) > 0) ps.emit(P.SMOKE, p.x, gy + 1.8, p.z, rs(0.4), rr(1, 2.5), rs(0.4), 0.4 * far, 0.7);
    if (lod > 0.6) F.lights.add(p.x, gy + 1.5, p.z, 1, 0.5, 0.15, 40, 22);
  }

  return {
    get counts() { return { buildings: buildings.list.length, trees: trees.list.length, people: people.list.length }; },
    update() {
      const st = game.state, dt = F.rdt;
      buildings.step(st.buildings); trees.step(st.world && st.world.trees); people.step(st.people);
      const bl = buildings.list, tl = trees.list, pl = people.list;
      for (let i = 0; i < bl.length; i++) if (bl[i].status === 'burning') burnBuilding(bl[i], dt);
      for (let i = 0; i < tl.length; i++) if (tl[i].state === 1) burnTree(tl[i], dt);
      for (let i = 0; i < pl.length; i++) if (pl[i].burning > 0 && pl[i].alive !== false) burnPerson(pl[i], dt);
    },
    /** 'building:changed' fast path */
    noteBuilding(b) { if (b && b.status === 'burning') buildings.add(b); },
    reset() { buildings.reset(); trees.reset(); people.reset(); },
  };
}
