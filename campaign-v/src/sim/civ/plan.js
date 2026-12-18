// Civ core · the town plan and the site finder.
//
// The town is laid out on a street lattice in the town frame around the hearth (u along civ.flags.axis, v across it): two
// avenues cross at the plaza, and blocks of house plots fill the quadrants — two plots (17 m) wide between the long streets
// and two to four deep between the cross streets, so blocks are of varied size. The lattice is warped onto the land by the
// town plan (townplan.js, saved in civ.flags.plan): every street bends with the ground and keeps off the water, the main
// avenues follow the lie of the land, some lines are alleys (earth lanes). Blocks alternate checkerboard-fashion (the four
// round the plaza are residential — the old camp) between RESIDENTIAL (individual plots: houses, wells, workshops) and
// CIVIC (one large building per block: agora, temples, academies …; empty civic blocks read as squares and gardens). A 2×2
// group of blocks in one quadrant is kept free as the precinct of the final wonder. Fields and pastures are "soft": the
// town may pave them over as it grows. Monuments with a 'hill' hint take prominent ground near the town (terraced); other
// hints follow the land: coast, forest, stone/ore/marble/crystal nodes, fertile soil, the edge of town.
// Streets cross water only as bridges: on the avenues, where the water is narrow and both banks are dry; an avenue also
// carries the town over a river of up to AVENUE_BRIDGE metres where the town has reached it and lives on both banks.
import { WORLD, heightAt, fertilityAt, sculpt } from '../world.js';
import { BUILDING_BY_ID } from '../data/buildings.js';
import { ctxOf, defOf, lists, nodesOfKind, headingOf } from './ctx.js';
import { reserveSize, removeBuilding } from './buildings.js';
import { walkGrid, walkCost, NC, NN } from './nav.js';
import { treeDensity } from './trees.js';
import { WALL_CLEAR, wallReach, onWallLine, gateDepth, gateAngles } from './walls.js';
import { PLOT, STREET, HALF_ST, BU, KU, KV, makePlan, rigidPlan, compilePlan, latticeToWorld, worldToLattice, latticeHeading, lvOf, rowOf, isAlleyU, isAlleyV } from './townplan.js';

export { PLOT, STREET, BU };
export const PLAZA_R = 24;
/** Planned town radius by age (used for the farm belt, defaults for walls, debug cities). */
export const PLAN_R = [70, 105, 150, 200, 250, 310];
export const SOFT = { farm: 1, pasture: 1 };

/** Lay out the town plan anew over the land as it is (founding, or the survivors carrying their embers elsewhere). */
export function layOutTown(sim) {
  const st = sim.state, c = st.civ.center, salt = ((st.world.seed | 0) ^ Math.imul(st.time.day | 0, 7919)) | 0;
  st.civ.flags.plan = makePlan(st.world, c.x, c.z, st.civ.flags.axis || 0, salt);
  const ctx = ctxOf(sim); ctx.townF = null; ctx.streetCache = null;
}

/** The compiled town plan and lattice of this city (cached; rebuilt when the plan, centre or axis change). */
export function frame(sim) {
  const ctx = ctxOf(sim), civ = sim.state.civ, th = civ.flags.axis || 0;
  if (!civ.flags.plan || typeof civ.flags.plan !== 'object') civ.flags.plan = rigidPlan();   // a town from before organic streets
  const F = ctx.townF;
  if (F && F.plan === civ.flags.plan && F.cx === civ.center.x && F.cz === civ.center.z && F.th === th) return F;
  const nf = compilePlan(civ.flags.plan, civ.center.x, civ.center.z, th);
  nf.th = th;
  buildLattice(nf);
  ctx.townF = nf; ctx.streetCache = null;
  return nf;
}
export const toWorld = (f, u, v) => latticeToWorld(f, u, v);
export const toTown = (f, x, z) => worldToLattice(f, x, z);
const dirHeading = (f, u, v, du, dv) => latticeHeading(f, u, v, du, dv);

/** Blocks and plots of this plan, nearest the plaza first (lattice coordinates; warped when used). */
function buildLattice(F) {
  const BLOCKS = [], PLOTS = [];
  for (const su of [1, -1]) for (const sv of [1, -1]) {
    const s = sv > 0 ? 0 : 1;
    for (let k = 0; k < KU; k++) for (let m = 0; m < KV; m++) {
      const rows = F.plan.rows[s][m], v0 = lvOf(F, s, m) + HALF_ST, depth = rows * PLOT;
      const civic = (k + m) % 2 === 1 && rows >= 3;
      const u = su * (HALF_ST + BU * k + PLOT), v = sv * (v0 + depth / 2);
      BLOCKS.push({ u, v, r: Math.hypot(u, v), k, m, su, sv, civic, w: 2 * PLOT, d: depth });
      if (!civic) for (let a = 0; a < 2; a++) for (let c = 0; c < rows; c++) {
        const pu = su * (HALF_ST + BU * k + PLOT * (a + 0.5)), pv = sv * (v0 + PLOT * (c + 0.5));
        PLOTS.push({ u: pu, v: pv, r: Math.hypot(pu, pv), k, m, su, sv, fu: a === 0 ? -su : su, fv: 0 });
      }
    }
  }
  BLOCKS.sort((a, b) => a.r - b.r); PLOTS.sort((a, b) => a.r - b.r);
  F.blocks = BLOCKS; F.plots = PLOTS;
}

const inPrecinct = (sim, blk) => { const q = sim.state.civ.flags.cq; return q >= 0 && blk.k >= 1 && blk.k <= 2 && blk.m >= 1 && blk.m <= 2 && (blk.su > 0 ? 0 : 1) + (blk.sv > 0 ? 0 : 2) === q; };
/** Centre (town frame) of the reserved 2×2-block precinct in quadrant q. */
const precinctCentre = (F, q) => ({ u: (q & 1 ? -1 : 1) * (HALF_ST + BU * 2), v: (q & 2 ? -1 : 1) * (HALF_ST + lvOf(F, q & 2 ? 1 : 0, 2)) });

/** Is a building part of the compact town (as opposed to outlying works placed by a land hint)? */
function isTown(b, def) {
  if (def.shape || SOFT[b.type] || def.cat === 'divine') return false;
  const s = def.site; return !s || s === 'center';
}
/** Radius of the built-up town around the hearth. */
export function townRadius(sim) {
  const L = lists(sim);
  if (L.townR !== undefined) return L.townR;
  const c = sim.state.civ.center;
  let r = 36;
  for (const b of sim.state.buildings) {
    if (b.civId !== 0 || b.status === 'ruin' || b.data.out) continue;
    const def = defOf(b); if (!isTown(b, def)) continue;
    const d = Math.hypot(b.x - c.x, b.z - c.z) + 0.5 * Math.max(def.w, def.d);
    if (d > r && d < 420) r = d;
  }
  return (L.townR = r);
}
/**
 * Where a ring wall of the given type is laid now: {R, great}. R never under minR (a wall raised to the next kind or
 * moved out keeps at least its line). No building of the city may stand on the masonry, within a lane of it, or in
 * front of its gates (walls.js onWallLine, site 'gates': the curtain, the gates' bastions and towers, the wall towers,
 * a lane clear of them, and the gates' aprons, with the gates the wall will have at that radius). The line is moved
 * in (leaving a work outside: never nearer the houses than 10 m) or out (by at most 96 m: round a theatre or a
 * hippodrome; up to GREAT_REACH when only that clears a great work), weighing each metre it moves against the works
 * it would leave in the way, which clearRing (council.js)
 * then pulls down: a work costs WALL_WORK_M metres per point of its build work (a watchtower 30 m, a theatre 233 m),
 * so a lookout or a woodcutter on the line gives way and a great work is walled round. Fields are not counted: the
 * wall sweeps them away.
 * `great` = a great work (GREAT_WORK points of build work or more) would still be pulled down:
 * the council then waits to move its wall (council.js planCouncil, upgradeOne) until the town has grown round it.
 * `wall` = the wall being moved or raised (its centre and turn; raised in place it keeps its gates).
 */
/** Metres a wall line is moved rather than pull down one point of build work standing on it (wallRadiusFor). */
export const WALL_WORK_M = 1 / 3;
/** A work of this much build work or more (a theatre, a hippodrome, a wonder) is never pulled down for the council's wall. */
export const GREAT_WORK = 1000;
/** How far out (m) past the town's own line a wall is moved to wall a great work round. */
export const GREAT_REACH = 160;
export function wallLine(sim, type, minR = 0, wall = null) {
  const st = sim.state;
  if (!st.civ) return { R: Math.max(110, minR), great: false };
  const least = type === 'palisade' ? 58 : type === 'stone_wall' ? 80 : 100;
  const R0 = Math.round(Math.max(townRadius(sim) + 16, least, minR));
  const c = wall || st.civ.center, [ri, ro] = wallReach(type), clr = WALL_CLEAR, dep = gateDepth(type) + 1.5;
  const lo = Math.max(least, Math.ceil(townRadius(sim) + 10), Math.ceil(minR)), hi = R0 + 96;
  // per work: off the masonry and lane at R >= din (the work inside) or R <= dout (outside); off any gate's apron at
  // R > ain or R < aout; w = what it costs to pull down
  const works = [];
  for (const b of st.buildings) {
    if (b.civId !== 0 || b.status === 'ruin' || b.data.out || SOFT[b.type]) continue;
    const def = defOf(b); if (def.shape) continue;
    const d = Math.hypot(b.x - c.x, b.z - c.z), hd = 0.5 * Math.hypot(def.w, def.d);   // (a larger form of it is not raised onto a wall: council.js wallInWay)
    const ain = d + hd + dep, aout = d - hd - dep;
    if (Math.max(ain, d + hd + clr + ri) > lo - 1 && Math.min(aout, d - hd - clr - ro) < hi + 1) works.push({ b, hd, ain, aout, din: d + hd + clr + ri, dout: d - hd - clr - ro, w: (def.work || 100) * WALL_WORK_M, great: (def.work || 0) >= GREAT_WORK });
  }
  // the wall as it would stand at R, with the gates it would be given there (walls.js fixGates), for onWallLine
  const keep = wall && Array.isArray(wall.data.gates) && wall.data.radius > 0 ? wall.data.radius : -1;
  const probe = (R) => {
    const w = { type, x: c.x, z: c.z, rot: wall ? wall.rot || 0 : 0, data: { radius: R } };
    w.data.gates = R === keep ? wall.data.gates : gateAngles(w, st.roads);
    return w;
  };
  const cost = (R) => {
    let s = 0, great = false, w = null;
    for (const k of works) {
      let on = R < k.din && R > k.dout;
      if (!on && R < k.ain && R > k.aout) on = onWallLine(w || (w = probe(R)), k.b.x, k.b.z, k.hd, 'gates');
      if (on) { s += k.w; if (k.great) great = true; }
    }
    return { s, great };
  };
  const c0 = cost(R0);
  if (!c0.s) return { R: R0, great: false };
  let best = R0, bd = Infinity, bg = c0.great;
  const cands = [R0, lo, hi];
  for (const k of works) cands.push(Math.ceil(k.din), Math.floor(k.dout), Math.floor(k.ain) + 1, Math.ceil(k.aout) - 1);
  for (const R of cands) {
    if (R < Math.min(lo, R0) || R > hi) continue;
    const q = cost(R), dd = q.s + Math.abs(R - R0) + (R < R0 ? 0.5 : 0);
    if (dd < bd) { bd = dd; best = R; bg = q.great; }
  }
  // the best line within reach would pull down a great work: walled round instead, by up to GREAT_REACH m out, on the
  // cheapest line that leaves every great work standing (else `great`: the council waits)
  if (bg) {
    let gd = Infinity;
    for (const R of cands) {
      if (R <= hi || R > R0 + GREAT_REACH) continue;
      const q = cost(R), dd = q.s + (R - R0);
      if (!q.great && dd < gd) { gd = dd; best = R; bg = false; }
    }
  }
  return { R: best, great: bg };
}
/** Radius for a ring wall of the given type built now (wallLine). */
export function wallRadiusFor(sim, type, minR = 0, wall = null) { return wallLine(sim, type, minR, wall).R; }

/**
 * Terrain + occupancy test for a disc of radius r. opts: {maxRange, overSoft, minH, ignore, nearNode, hd}; hd = the
 * half-diagonal of the footprint (for the ring walls), by default the one r = reserveSize().r stands for.
 */
export function siteOk(sim, x, z, r, opts = {}) {
  const hd = opts.hd ?? Math.max(r, ((r - 1) * 0.5) / 0.42);
  if (Math.abs(x) > WORLD.HALF - 40 || Math.abs(z) > WORLD.HALF - 40) return false;
  const st = sim.state, w = st.world, sea = w.seaLevel, minH = sea + (opts.minH ?? 0.9);
  const h0 = heightAt(w, x, z);
  if (h0 < minH) return false;
  let lo = h0, hi = h0;
  for (let k = 0; k < 8; k++) {
    const a = k * 0.7854, rr = k & 1 ? r : r * 0.6;
    const h = heightAt(w, x + Math.cos(a) * rr, z + Math.sin(a) * rr);
    if (h < minH) return false;
    if (h < lo) lo = h; if (h > hi) hi = h;
  }
  if (hi - lo > (opts.maxRange ?? 1.6 + r * 0.3)) return false;
  for (const o of st.buildings) {
    if (o === opts.ignore) continue;
    const od = defOf(o);
    if (od.shape === 'ring') {
      // nothing is built on a ring wall's masonry, within a lane of it, or in front of its gates (the wall would run
      // through it, and the town walk through the wall); the footprint turned any way, as large as it may grow
      if (onWallLine(o, x, z, hd, true)) return false;
      continue;
    }
    if (od.shape === 'linear') {
      const ax = o.x, az = o.z, bx = o.data.x2, bz = o.data.z2, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      let t = ((x - ax) * dx + (z - az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      if (Math.hypot(ax + dx * t - x, az + dz * t - z) < r + 5) return false;
      continue;
    }
    if (opts.overSoft && SOFT[o.type] && o.civId === 0) continue;
    const rr = r + (o.status === 'ruin' ? 0.42 * Math.hypot(od.w, od.d) : reserveSize(o.type).r) + 1.5, dx = o.x - x, dz = o.z - z;
    if (dx * dx + dz * dz < rr * rr) return false;
  }
  // the god's own roads, laid or ordained: the council does not build across them (canPlace holds the god to the same)
  if (st.civ && st.civ.will && onGodRoad(st, x, z, r + GOD_ROAD_HALF)) return false;
  if (!opts.nearNode) for (const n of w.nodes) { if (n.kind === 'fish') continue; const rr = r + n.r, dx = n.x - x, dz = n.z - z; if (dx * dx + dz * dz < rr * rr) return false; }
  return walkCost(sim, x, z) < Infinity;
}

const GOD_ROAD_HALF = 1.6;   // half the width of a god's road (will.js ROAD_HALF)
/** Does a road the god has laid (g: 1) or ordained (civ.will.roads) pass within r of (x, z)? */
function onGodRoad(st, x, z, r) {
  const near = (rd) => {
    if (!Number.isFinite(rd.ax + rd.az + rd.bx + rd.bz)) return false;
    if (Math.min(rd.ax, rd.bx) - r > x || Math.max(rd.ax, rd.bx) + r < x || Math.min(rd.az, rd.bz) - r > z || Math.max(rd.az, rd.bz) + r < z) return false;
    const dx = rd.bx - rd.ax, dz = rd.bz - rd.az, l2 = dx * dx + dz * dz || 1;
    let t = ((x - rd.ax) * dx + (z - rd.az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(rd.ax + dx * t - x, rd.az + dz * t - z) < r;
  };
  for (const rd of st.roads) if (rd.g === 1 && rd.k === undefined && near(rd)) return true;
  const plans = st.civ.will.roads;
  if (Array.isArray(plans)) for (const rd of plans) if (near(rd)) return true;
  return false;
}

/** Remove soft buildings a new building would stand on, and level a terrace for large ones. */
export function claimSite(sim, type, x, z, r, terrace) {
  const st = sim.state, ctx = ctxOf(sim);
  for (let i = st.buildings.length - 1; i >= 0 && !SOFT[type]; i--) {     // (a field never ploughs up its neighbour)
    const o = st.buildings[i];
    if (o.civId !== 0 || !SOFT[o.type]) continue;
    const od = defOf(o), rr = r + 0.42 * Math.hypot(od.w, od.d) + 1.5;
    if ((o.x - x) ** 2 + (o.z - z) ** 2 < rr * rr) removeBuilding(sim, o);
  }
  if (terrace) {
    ctx.selfSculpt++;
    try {
      const rect = sculpt(st.world, x, z, r * 1.35 + 6, 'flatten', 0.9);
      if (rect) sim.events.emit('world:heightChanged', rect);
    } finally { ctx.selfSculpt--; }
    ctx.walkDirty = true;
    for (const o of st.buildings) { if ((o.x - x) ** 2 + (o.z - z) ** 2 < (r * 1.4 + 30) ** 2 && !defOf(o).shape) o.y = heightAt(st.world, o.x, o.z); }
  }
}

// ── finders ───────────────────────────────────────────────────────────────────────────────────────────────────
function findPlot(sim, def, res) {
  const f = frame(sim), sectorIndustry = def.cat === 'industry';
  const minR = def.site === 'center' ? 0 : PLAZA_R + res.r * 0.5;
  let best = null, bs = 1e9, seen = 0;
  for (const p of f.plots) {
    if (p.r < minR) continue;
    if (best && p.r > bs + 1) break;
    if (inPrecinct(sim, p)) continue;
    const pos = toWorld(f, p.u, p.v);
    if (!siteOk(sim, pos.x, pos.z, Math.min(res.r, PLOT * 0.5 + 1), { overSoft: true, hd: 0.5 * Math.hypot(res.w, res.d) })) continue;
    // workshops gather on the lee side of town (−u), away from the houses
    const score = p.r + (sectorIndustry ? 45 * (1 + p.u / (p.r || 1)) : 0);
    if (score < bs) { bs = score; best = { x: pos.x, z: pos.z, rot: dirHeading(f, p.u, p.v, p.fu, p.fv) }; }
    if (!sectorIndustry || ++seen > 14) break;
  }
  return best;
}
function findBlock(sim, def, res) {
  const f = frame(sim);
  for (const b of f.blocks) {
    if (!b.civic || inPrecinct(sim, b)) continue;
    // orientation: face the nearer street toward the avenues; depth must fit the block
    let fu = 0, fv = 0;
    const fitsU = res.d <= b.w + 0.5 && res.w <= b.d + 0.5, fitsV = res.w <= b.w + 0.5 && res.d <= b.d + 0.5;
    if (fitsV && (b.k > b.m || !fitsU)) fv = -b.sv; else if (fitsU) fu = -b.su; else continue;
    const pos = toWorld(f, b.u, b.v);
    const r = Math.min(res.r, 0.5 * Math.hypot(b.w, b.d) * 0.8);
    if (!siteOk(sim, pos.x, pos.z, r, { overSoft: true, maxRange: 3 + r * 0.35, hd: 0.5 * Math.hypot(res.w, res.d) })) continue;
    return { x: pos.x, z: pos.z, rot: dirHeading(f, b.u, b.v, fu, fv), r, terrace: true };
  }
  return null;
}
function findPrecinct(sim, def, res) {
  const q = sim.state.civ.flags.cq;
  if (!(q >= 0)) return null;
  const f = frame(sim), c = precinctCentre(f, q), pos = toWorld(f, c.u, c.v);
  if (!siteOk(sim, pos.x, pos.z, 36, { overSoft: true, maxRange: 22, hd: Math.max(40, 0.5 * Math.hypot(res.w, res.d)) })) return null;
  return { x: pos.x, z: pos.z, rot: dirHeading(f, c.u, c.v, q & 1 ? 1 : -1, 0), r: 40, terrace: true };
}
/** Choose which quadrant keeps the wonder precinct free (flattest dry ground). Called at founding / re-founding. */
export function choosePrecinct(sim) {
  const st = sim.state, f = frame(sim), w = st.world;
  let best = -1, bs = 1e9;
  for (let q = 0; q < 4; q++) {
    const c = precinctCentre(f, q), pos = toWorld(f, c.u, c.v);
    let lo = 1e9, hi = -1e9, wet = false;
    for (let k = 0; k < 9; k++) {
      const a = k * 0.785, rr = k === 8 ? 0 : 42;
      const h = heightAt(w, pos.x + Math.cos(a) * rr, pos.z + Math.sin(a) * rr);
      if (h < w.seaLevel + 1) wet = true;
      lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    if (wet || hi - lo > 20 || !(walkCost(sim, pos.x, pos.z) < Infinity)) continue;
    if (hi - lo < bs) { bs = hi - lo; best = q; }
  }
  st.civ.flags.cq = best;
}

function findField(sim, def, res) {
  const st = sim.state, f = frame(sim), w = st.world;
  const belt = townRadius(sim) + 10 + res.r, PU = def.w + 4, PV = def.d + 4;
  const nU = Math.ceil((belt + 300) / PU), nV = Math.ceil((belt + 300) / PV);
  const cands = [];
  for (let i = -nU; i <= nU; i++) for (let j = -nV; j <= nV; j++) {
    const u = i * PU + PU / 2, v = j * PV + PV / 2, r = Math.hypot(u, v);
    if (r < belt || r > belt + 300) continue;
    if (Math.abs(u) < PU / 2 + 3 || Math.abs(v) < PV / 2 + 3) continue;       // keep the avenues' continuation clear
    const pos = toWorld(f, u, v);
    const fert = fertilityAt(w, pos.x, pos.z);
    if (fert < 0.12) continue;
    cands.push({ x: pos.x, z: pos.z, u, v, s: (r - belt) * 0.55 - fert * 120 });
  }
  cands.sort((a, b) => a.s - b.s);
  for (let i = 0; i < cands.length && i < 60; i++) {
    const c = cands[i];
    if (siteOk(sim, c.x, c.z, res.r, { maxRange: 2 + res.r * 0.22 })) return { x: c.x, z: c.z, rot: dirHeading(f, c.u, c.v, 0, 1) };
  }
  return null;
}
function findEdge(sim, def, res, n) {
  const st = sim.state, c = st.civ.center;
  const wall = currentWall(sim);
  const base = def.id === 'watchtower' && wall ? wall.data.radius + wallReach(wall.type, true)[1] + WALL_CLEAR + 0.5 * Math.hypot(res.w, res.d) + 1 : townRadius(sim) + res.r + 12;
  const a0 = (st.civ.flags.axis || 0) + (def.id === 'watchtower' ? 0.785 + n * 1.571 : 0.4 + n * 2.1);
  for (let ring = 0; ring < 4; ring++) for (let k = 0; k < 16; k++) {
    const a = a0 + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.3927, d = base + ring * 22;
    const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
    if (siteOk(sim, x, z, res.r, { overSoft: !SOFT[def.id], maxRange: 2.5 + res.r * 0.25 })) return { x, z, rot: headingOf(c.x - x, c.z - z), terrace: res.r > 14 };
  }
  return null;
}
function findHill(sim, def, res) {
  const st = sim.state, c = st.civ.center, w = st.world, h0 = heightAt(w, c.x, c.z);
  const tr = townRadius(sim);
  let best = null, bs = -1e9;
  // a monument must be near enough to walk to: the search widens with the ages (cart roads, then highways)
  const maxD = Math.max(tr + 70, 130 + 60 * st.civ.age);
  for (let d = Math.max(60, tr * 0.6); d <= maxD; d += 20) for (let k = 0; k < 28; k++) {
    const a = k * 0.2244 + d * 0.01;
    let x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
    const h = heightAt(w, x, z);
    if (h < w.seaLevel + 3) continue;
    let ring = 0;
    for (let j = 0; j < 6; j++) ring += heightAt(w, x + Math.cos(j * 1.047) * 70, z + Math.sin(j * 1.047) * 70);
    const prom = h - ring / 6;
    const s = prom * 2.2 + Math.min(40, Math.max(-10, h - h0)) * 0.5 - d * 0.12 - (d < tr + res.r ? 30 : 0);
    if (s > bs - 8 && siteOk(sim, x, z, res.r, { maxRange: 4 + res.r * 0.6 })) { if (s > bs) { bs = s; best = { x, z }; } }
  }
  if (!best) return null;
  return { x: best.x, z: best.z, rot: headingOf(c.x - best.x, c.z - best.z), terrace: true };
}
function findCoast(sim, def, res) {
  const st = sim.state, w = st.world, sea = w.seaLevel, wk = walkGrid(sim), c = st.civ.center;
  const maxCost = 520 + st.civ.age * 160;
  const same = (lists(sim).byType.get(def.id) || []).concat(lists(sim).byType.get('fisher_hut') || [], lists(sim).byType.get('harbor') || [], lists(sim).byType.get('shipyard') || []);
  const cands = [];
  for (let gz = 2; gz < NN - 2; gz++) for (let gx = 2; gx < NN - 2; gx++) {
    const i = gz * NN + gx, cost = wk.cost[i];
    if (cost > maxCost || wk.h[i] < sea + 1 || wk.h[i] > sea + 9) continue;
    // open, deep water within two cells
    let dir = -1;
    for (let k = 0; k < 8 && dir < 0; k++) { const dx = Math.round(Math.cos(k * 0.785)), dz = Math.round(Math.sin(k * 0.785)); if (wk.h[(gz + dz * 2) * NN + gx + dx * 2] < sea - 1.6) dir = k; }
    if (dir < 0) continue;
    cands.push({ i, cost, dir });
  }
  cands.sort((a, b) => a.cost - b.cost);
  const gap = def.id === 'fisher_hut' ? 45 : 110;
  for (let n = 0; n < cands.length && n < 220; n++) {
    const cd = cands[n], x0 = ((cd.i % NN) + 0.5) * NC - WORLD.HALF, z0 = (((cd.i / NN) | 0) + 0.5) * NC - WORLD.HALF;
    const wxd = Math.cos(cd.dir * 0.785), wzd = Math.sin(cd.dir * 0.785);
    // slide toward the water until the shore is close, staying on dry ground
    let x = x0, z = z0;
    for (let s = 0; s < 6; s++) { const nx = x + wxd * 4, nz = z + wzd * 4; if (heightAt(w, nx + wxd * (res.r * 0.7), nz + wzd * (res.r * 0.7)) < sea + 1.1) break; x = nx; z = nz; }
    if (same.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < gap * gap)) continue;
    if (siteOk(sim, x, z, Math.min(res.r, 14), { overSoft: true, maxRange: 6, minH: 0.8, hd: 0.5 * Math.hypot(res.w, res.d) })) return { x, z, rot: headingOf(wxd, wzd), terrace: res.r > 12 };
  }
  return null;
}
function findForest(sim, def, res) {
  const wk = walkGrid(sim);
  const cands = [];
  for (let gz = 1; gz < NN - 1; gz += 2) for (let gx = 1; gx < NN - 1; gx += 2) {
    const i = gz * NN + gx, cost = wk.cost[i];
    if (cost < 50 || cost > 650) continue;
    const x = (gx + 0.5) * NC - WORLD.HALF, z = (gz + 0.5) * NC - WORLD.HALF;
    const dens = treeDensity(sim, x, z);
    if (dens < 10) continue;
    cands.push({ x, z, s: cost - Math.min(60, dens) * 4 });
  }
  cands.sort((a, b) => a.s - b.s);
  const c = sim.state.civ.center;
  const yards = lists(sim).byType.get(def.id) || [];
  for (let n = 0; n < cands.length && n < 80; n++) {
    const cd = cands[n];
    if (yards.some((o) => (o.x - cd.x) ** 2 + (o.z - cd.z) ** 2 < 90 * 90)) continue;
    if (siteOk(sim, cd.x, cd.z, res.r, {})) return { x: cd.x, z: cd.z, rot: headingOf(c.x - cd.x, c.z - cd.z) };
  }
  return null;
}
function findNode(sim, def, res, kind) {
  const st = sim.state, c = st.civ.center, w = st.world;
  const nodes = nodesOfKind(sim, kind).filter((n) => n.amount > 0).map((n) => {
    // a node on unwalkable rock still counts if ground right beside it can be reached
    let cost = walkCost(sim, n.x, n.z);
    if (!(cost < Infinity)) for (let k = 0; k < 8; k++) { const cc = walkCost(sim, n.x + Math.cos(k * 0.785) * 40, n.z + Math.sin(k * 0.785) * 40); if (cc < cost) cost = cc; }
    return { n, cost };
  }).filter((e) => e.cost < Infinity).sort((a, b) => a.cost - b.cost);
  for (const e of nodes) {
    const n = e.n, a0 = Math.atan2(c.z - n.z, c.x - n.x);
    for (let ring = 0; ring < 3; ring++) for (let k = 0; k < 10; k++) {
      const a = a0 + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.628, d = n.r + res.r + 3 + ring * 14;
      const x = n.x + Math.cos(a) * d, z = n.z + Math.sin(a) * d;
      if (siteOk(sim, x, z, res.r, { maxRange: 5 + res.r * 0.5, nearNode: true }) && Math.hypot(n.x - x, n.z - z) > n.r + res.r * 0.8) {
        return { x, z, rot: headingOf(n.x - x, n.z - z), terrace: heightAt(w, x, z) > 0 && res.r > 9 };
      }
    }
  }
  return null;
}
export function currentWall(sim) {
  const L = lists(sim);
  for (const t of ['great_wall', 'stone_wall', 'palisade']) { const a = L.byType.get(t); if (a) for (const b of a) if (b.status !== 'ruin' && !b.data.out) return b; }
  return null;
}

/**
 * Find a place for a new building of `type`. Returns {x, z, rot, data?, terrace?, r} or null when the land offers none
 * (the council then waits or does without). `n` = how many of this type already exist (spreads towers, edge sites).
 */
export function findSite(sim, type, n = 0) {
  const def = BUILDING_BY_ID[type]; if (!def) return null;
  const st = sim.state, c = st.civ.center, res = reserveSize(type);
  walkGrid(sim);
  let s = null;
  if (def.shape === 'ring') return { x: c.x, z: c.z, rot: 0, data: { radius: wallRadiusFor(sim, type) }, r: 0 };
  if (type === 'campfire') return { x: c.x, z: c.z, rot: 0, r: res.r };
  if (type === 'citadel') s = findPrecinct(sim, def, res) || findBlockAny(sim, def, res) || findEdge(sim, def, res, n);
  else if (def.shape === 'linear') s = findPlot(sim, def, { w: 6, d: 6, r: 6 });
  else if (def.site === 'coast') s = findCoast(sim, def, res) || (def.cat === 'wonder' ? findEdge(sim, def, res, n) : null);
  else if (def.site === 'forest') s = findForest(sim, def, res) || findEdge(sim, def, res, n);
  else if (def.site === 'stone' || def.site === 'ore' || def.site === 'marble' || def.site === 'crystal') s = findNode(sim, def, res, def.site) || findEdge(sim, def, res, n);
  else if (def.site === 'fertile' || type === 'pasture') s = findField(sim, def, res) || findEdge(sim, def, res, n);
  else if (def.site === 'hill') s = findHill(sim, def, res) || findEdge(sim, def, res, n);
  else if (def.site === 'edge') s = findEdge(sim, def, res, n);
  else if (Math.max(res.w, res.d) > PLOT - 1) s = findBlock(sim, def, res) || findEdge(sim, def, res, n);
  else s = findPlot(sim, def, res) || findEdge(sim, def, res, n);
  if (s && s.r === undefined) s.r = res.r;
  return s;
}
/** Any block at all (civic or not) for a giant building when the precinct is unusable. */
function findBlockAny(sim, def, res) {
  const f = frame(sim);
  for (const b of f.blocks) {
    if (b.k < 1 || b.m < 1) continue;
    const u = b.su * (HALF_ST + BU * (b.k + 1)), v = b.sv * (HALF_ST + lvOf(f, b.sv > 0 ? 0 : 1, b.m + 1)), pos = toWorld(f, u, v);
    if (siteOk(sim, pos.x, pos.z, 38, { overSoft: true, maxRange: 22, hd: Math.max(40, 0.5 * Math.hypot(res.w, res.d)) })) return { x: pos.x, z: pos.z, rot: dirHeading(f, u, v, -b.su, 0), r: 40, terrace: true };
  }
  return null;
}

/**
 * Street pieces bordering every block that holds a building: Map key → {key, ax, az, bx, bz, main, alley}. Each block edge
 * is a bent street (cut into pieces of at most 14 m that follow the warp); pieces over water are left out, except on the
 * avenues where the water is narrow and both banks are dry (a bridge).
 */
export function streetPlan(sim) {
  const st = sim.state, f = frame(sim), out = new Map(), ctx = ctxOf(sim);
  const cache = ctx.streetCache && ctx.streetCache.sea === st.world.seaLevel && ctx.streetCache.hv === st.world.heightVersion ? ctx.streetCache : (ctx.streetCache = { sea: st.world.seaLevel, hv: st.world.heightVersion, edges: new Map(), samples: new Map() });
  const edge = (u0, v0, u1, v1, main, alley, span) => {
    const key = `s${Math.round(u0)},${Math.round(v0)},${Math.round(u1)},${Math.round(v1)}`, ck = span ? `${key}|${span[0]},${span[1]}` : key;
    let pieces = cache.edges.get(ck);
    if (!pieces) cache.edges.set(ck, (pieces = streetPieces(st.world, f, key, u0, v0, u1, v1, main, alley, span)));
    for (const p of pieces) out.set(p.key, p);
  };
  const maxR = townRadius(sim) + 30;
  for (const b of st.buildings) {
    if (b.civId !== 0 || b.status === 'ruin' || b.data.out) continue;
    const def = defOf(b); if (!isTown(b, def)) continue;
    const t = toTown(f, b.x, b.z), r = Math.hypot(t.u, t.v);
    if (r > maxR || r < 8) continue;
    const su = t.u >= 0 ? 1 : -1, sv = t.v >= 0 ? 1 : -1, s = sv > 0 ? 0 : 1;
    const k = Math.max(0, Math.min(KU - 1, Math.floor((Math.abs(t.u) - HALF_ST) / BU))), m = rowOf(f, s, Math.max(0, Math.abs(t.v) - HALF_ST));
    const u0 = su * BU * k, u1 = su * BU * (k + 1), v0 = sv * lvOf(f, s, m), v1 = sv * lvOf(f, s, m + 1);
    const su0 = su > 0 ? 0 : 1;
    edge(u0, v0, u1, v0, m === 0, isAlleyV(f, s, m)); edge(u0, v1, u1, v1, false, isAlleyV(f, s, m + 1));
    edge(u0, v0, u0, v1, k === 0, isAlleyU(f, su0, k)); edge(u1, v0, u1, v1, false, isAlleyU(f, su0, k + 1));
  }
  // an avenue carries the town over its river to the far bank (a bridge of up to AVENUE_BRIDGE metres)
  for (const sp of avenueSpans(sim, f, cache)) for (const e of sp.edges) edge(e[0], e[1], e[2], e[3], true, false, e[4]);
  return out;
}
/** The bent pieces of one block edge and which of them lie over water. */
function edgeSamples(world, f, u0, v0, u1, v1) {
  const len = Math.hypot(u1 - u0, v1 - v0), n = Math.max(1, Math.ceil(len / 14)), sea = world.seaLevel + 0.25;
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push(toWorld(f, u0 + (u1 - u0) * t, v0 + (v1 - v0) * t)); }
  const wet = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[i + 1];
    let w = false;
    for (let j = 0; j <= 3 && !w; j++) { const t = j / 3; if (heightAt(world, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) < sea) w = true; }
    wet.push(w);
  }
  return { len, n, pts, wet };
}
/**
 * One block edge as bent pieces, dry ones only (or a short bridge on an avenue). `span` (avenue river crossings,
 * avenueSpans): [first, last] piece indices of this edge that a longer avenue bridge carries over the water.
 */
function streetPieces(world, f, key, u0, v0, u1, v1, main, alley, span) {
  const E = edgeSamples(world, f, u0, v0, u1, v1), { len, n, pts, wet } = E;
  // a bridge: an avenue may span a run of wet pieces no longer than 48 m with dry pieces at both ends of the run
  const keep = wet.map((w) => !w);
  if (main) for (let i = 0; i < n; i++) {
    if (!wet[i]) continue;
    let j = i; while (j < n && wet[j]) j++;
    const runLen = ((j - i) * len) / n;
    if (i > 0 && j < n && runLen <= 48) for (let q = i; q < j; q++) keep[q] = true;
    i = j;
  }
  if (span) for (let q = Math.max(0, span[0]); q <= span[1] && q < n; q++) keep[q] = true;
  const out = [];
  for (let i = 0; i < n; i++) {
    if (!keep[i]) continue;
    const a = pts[i], b = pts[i + 1];
    out.push({ key: n > 1 ? `${key}#${i}` : key, ax: a.x, az: a.z, bx: b.x, bz: b.z, main, alley: alley && !main ? 1 : 0, bridge: wet[i] ? 1 : 0 });
  }
  return out;
}

/** The longest river crossing an avenue may bridge (m), and how far beyond the built town its near bank may lie. */
export const AVENUE_BRIDGE = 120, BRIDGE_REACH = 24;
/**
 * River crossings on the four avenues: walking out from the plaza along each half-avenue, the first stretch of water is
 * bridged when it is at most AVENUE_BRIDGE metres wide, dry ground lies beyond it, its near bank is within BRIDGE_REACH
 * of the built town, and the town has buildings on the far bank. Returns [{edges: [[u0, v0, u1, v1, span|null]…]}]:
 * every avenue edge from the plaza out to the far bank, with the pieces of each that the bridge carries. Pure function of
 * the saved plan, the buildings and the ground, so a loaded town finds the same bridges.
 */
function avenueSpans(sim, f, cache) {
  const st = sim.state, w = st.world, out = [], tr = townRadius(sim);
  const along = [];   // town buildings in lattice coordinates (u, v)
  for (const b of st.buildings) {
    if (b.civId !== 0 || b.status === 'ruin' || b.data.out) continue;
    const def = defOf(b); if (!isTown(b, def)) continue;
    along.push(toTown(f, b.x, b.z));
  }
  for (let axis = 0; axis < 2; axis++) for (const sg of [1, -1]) {
    // the half-avenue as a run of edges outward from the plaza
    const edges = [];
    const nE = axis === 0 ? KU : KV, s = sg > 0 ? 0 : 1;
    for (let k = 0; k < nE; k++) {
      const e = axis === 0 ? [sg * BU * k, 0, sg * BU * (k + 1), 0] : [0, sg * lvOf(f, s, k), 0, sg * lvOf(f, s, k + 1)];
      const key = `s${Math.round(e[0])},${Math.round(e[1])},${Math.round(e[2])},${Math.round(e[3])}`;
      let smp = cache.samples.get(key);
      if (!smp) cache.samples.set(key, (smp = edgeSamples(w, f, e[0], e[1], e[2], e[3])));
      edges.push({ e, smp, d0: axis === 0 ? BU * k : lvOf(f, s, k) });
    }
    // the first stretch of water out from the plaza: [ei, pi] where it begins and [ej, pj] the first dry piece after it
    let ei = -1, pi = -1, ej = -1, pj = -1, d0 = 0, d1 = 0;
    for (let k = 0; k < edges.length && ej < 0; k++) {
      const { smp } = edges[k], pl = smp.len / smp.n;
      for (let q = 0; q < smp.n; q++) {
        const dq = edges[k].d0 + q * pl;
        if (ei < 0) { if (smp.wet[q]) { ei = k; pi = q; d0 = dq; } }
        else if (!smp.wet[q]) { ej = k; pj = q; d1 = dq; break; }
      }
    }
    if (ei < 0 || ej < 0 || (ei === 0 && pi === 0)) continue;                 // no water, no far bank, or wet at the plaza
    if (d1 - d0 > AVENUE_BRIDGE || d0 > tr + BRIDGE_REACH) continue;          // too wide, or the town has not reached it
    if (ei === ej) continue;                                                  // within one edge: the short-bridge rule's
    let far = false;
    for (let i = 0; i < along.length && !far; i++) { const t = along[i]; if ((axis === 0 ? t.u : t.v) * sg > d1) far = true; }
    if (!far) continue;                                                       // no one lives over there yet
    const list = [];
    for (let k = 0; k <= ej; k++) {
      const n = edges[k].smp.n;
      const a = k < ei ? -1 : k === ei ? pi : 0, b = k < ei ? -2 : k === ej ? pj - 1 : n - 1;
      list.push([...edges[k].e, a <= b ? [a, b] : null]);
    }
    out.push({ edges: list });
  }
  return out;
}
