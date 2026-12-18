// Civ core · DIVINE WILL — the city-builder half of the game, layered on the city that runs itself.
//
// The god may, at any time and without limit or cost to the god:
//   ORDAIN a building (a sacred plan): a construction site the council puts before everything else and builds with the
//     city's own hands and stores (it waits for materials like any site). Citizens grumble a little when the god asks
//     for something other than what they lack, and take pride in a temple.
//   RAISE a building by divine will: it stands complete at once, at no cost to the city; a Wonder deed that earns XP.
//   LAY a road between two points, ordained (the builders pave it a stretch at a time from the stores) or raised.
//   EMPHASISE the council's concerns (emphasis.js), or LEAVE THEM BE (the council's own judgement in everything).
//   DEMOLISH (citizens tear it down), UPGRADE NOW (by divine will), PRIORITISE REPAIR on any building of the city.
// A god who never touches any of this leaves the city exactly as it was: nothing here runs until the god acts.
//
// Saved: state.civ.will = { weights: {food, housing, faith, defence, knowledge, trade, beauty} (0..3, 1 = the council's own
//   judgement), leave: bool, plans: [building id] (ordained sites not yet finished), roads: [road plan] (roads.js),
//   raisedDay, raisedN (how many works were raised today: each further one earns a little less XP), grumbleDay, prideDay }
// Building fields: b.data.ordained (1: placed by the god's plan) · b.data.raised (1: raised by divine will) ·
//   b.data.raze (0..1: being torn down) · b.data.repairFirst (1: mend before anything else)
// Events emitted: 'building:ordained' {b} · 'building:raised' {b, upgrade?} · 'building:condemned' {b} ·
//   'building:planDone' {b} · 'road:ordained' {plan} · 'road:laid' {plan?, ids, len, raise} · 'council:weights' {weights, leave}
//   · 'deed' {type: 'create'|'build'|'decree', …} · 'impact' {kind: 'monument'} · 'log'
// PURE JS: no DOM, no Math.random.
import { WORLD, heightAt, fertilityAt, sculpt } from '../world.js';
import { newId } from '../state.js';
import { AGES } from '../data/ages.js';
import { BUILDINGS, BUILDING_BY_ID } from '../data/buildings.js';
import { ctxOf, defOf, lists, nodesOfKind, buildingById, markBuildings, fin } from './ctx.js';
import { createBuilding, beginUpgrade, beginRebuild, removeBuilding, reserveSize } from './buildings.js';
import { townRadius, wallRadiusFor, SOFT, currentWall } from './plan.js';
import { walkGrid, walkCost } from './nav.js';
import { logEvent, addResource } from './core.js';
import { treesInRadius } from './trees.js';
import { clearRing, snapshot, wants, wallInWay } from './council.js';
import { onWallLine } from './walls.js';
import { rouseBuilders, sendRazers } from './people.js';
import { TARGET_TIER, roadStretchCost, ROAD_STRETCH } from './roads.js';
import { EMPHASES, EMPHASIS_OF, clampWeight, razeWork } from './emphasis.js';

const NO = (reason) => ({ ok: false, reason });
const article = (name) => (/^[AEIOU]/.test(name) ? 'an' : 'a');
const NODE_WORD = { stone: 'an outcrop of stone', ore: 'an ore vein', marble: 'a marble face', crystal: 'a crystal vein', spring: 'a spring', berries: 'a berry thicket' };
const SITE_NODE = { stone: 'stone', ore: 'ore', marble: 'marble', crystal: 'crystal' };

/** The god's will for the city, created on first use (a city the god never touched has none). */
export function willOf(st) {
  const civ = st.civ;
  let w = civ.will;
  if (!w || typeof w !== 'object') w = civ.will = {};
  if (!w.weights || typeof w.weights !== 'object') w.weights = {};
  if (typeof w.leave !== 'boolean') w.leave = false;
  if (!Array.isArray(w.plans)) w.plans = [];
  if (!Array.isArray(w.roads)) w.roads = [];
  if (!Number.isFinite(w.raisedDay)) { w.raisedDay = -1; w.raisedN = 0; }
  return w;
}
/** Read-only view of the will (never creates it). */
function peek(st) { return (st && st.civ && st.civ.will) || null; }

/** Can mortals build this type at all (not the god's monument, not a ruin)? */
export const isBuildable = (def) => !!def && def.cat !== 'divine';
/** How far from the hearth the city can carry a plan (metres). */
export function buildReach(sim) {
  const st = sim.state;
  return Math.max(260, townRadius(sim) + 200 + 40 * (st.civ.age | 0));
}

// ── geometry ────────────────────────────────────────────────────────────────────────────────────────────────────
/** Local footprint axes of a building turned by `rot` (three.js rotation.y; the model faces +Z). */
function axes(rot) { const c = Math.cos(rot), s = Math.sin(rot); return { ux: c, uz: -s, vx: s, vz: c }; }
/** The four corners of a w×d footprint centred on (x,z) turned by rot. */
export function footprintCorners(x, z, w, d, rot) {
  const a = axes(rot), hw = w / 2, hd = d / 2, out = [];
  for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) out.push({ x: x + a.ux * hw * su + a.vx * hd * sv, z: z + a.uz * hw * su + a.vz * hd * sv });
  return out;
}
/** Do two turned rectangles (plus a margin) overlap? Separating-axis test. */
function boxesOverlap(ax, az, aw, ad, ar, bx, bz, bw, bd, br, margin) {
  const A = axes(ar), B = axes(br), dx = bx - ax, dz = bz - az;
  const ahw = aw / 2 + margin, ahd = ad / 2 + margin, bhw = bw / 2, bhd = bd / 2;
  for (const [nx, nz] of [[A.ux, A.uz], [A.vx, A.vz], [B.ux, B.uz], [B.vx, B.vz]]) {
    const ra = ahw * Math.abs(A.ux * nx + A.uz * nz) + ahd * Math.abs(A.vx * nx + A.vz * nz);
    const rb = bhw * Math.abs(B.ux * nx + B.uz * nz) + bhd * Math.abs(B.vx * nx + B.vz * nz);
    if (Math.abs(dx * nx + dz * nz) > ra + rb) return false;
  }
  return true;
}
const segDist = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
  let t = ((x - ax) * dx + (z - az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
};

/** Is (x, z) inside the w×d footprint centred on (bx, bz) turned by rot, grown by margin? */
function inFootprint(x, z, bx, bz, w, d, rot, margin) {
  const a = axes(rot), dx = x - bx, dz = z - bz;
  return Math.abs(dx * a.ux + dz * a.uz) <= w / 2 + margin && Math.abs(dx * a.vx + dz * a.vz) <= d / 2 + margin;
}
const ROAD_HALF = 1.6;       // half the width of a god's road, for what it may not run through or be built on
/** The god's own roads (laid or still ordained) as segments [{ax, az, bx, bz}] — the city's streets re-route themselves. */
function godRoads(st) {
  const out = [];
  for (const r of st.roads) if (r.g === 1 && r.k === undefined) out.push(r);
  const w = peek(st);
  if (w && Array.isArray(w.roads)) for (const p of w.roads) out.push(p);
  return out;
}
/** The first building a road from A to B would run through (fields and ring walls let it pass), or null. */
function roadBlockedBy(st, ax, az, bx, bz) {
  const len = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.ceil(len / 1.5));
  const x0 = Math.min(ax, bx) - 40, x1 = Math.max(ax, bx) + 40, z0 = Math.min(az, bz) - 40, z1 = Math.max(az, bz) + 40;
  for (const o of st.buildings) {
    if (o.x < x0 || o.x > x1 || o.z < z0 || o.z > z1) continue;
    const od = defOf(o);
    if (!od || od.shape === 'ring' || od.shape === 'linear' || SOFT[o.type] || (o.status === 'ruin' && o.data.raw)) continue;
    if (segDist(o.x, o.z, ax, az, bx, bz) > 0.5 * Math.hypot(od.w, od.d) + ROAD_HALF) continue;   // nowhere near the line
    const rot = fin(o.rot, 0);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      if (inFootprint(ax + (bx - ax) * t, az + (bz - az) * t, o.x, o.z, od.w, od.d, rot, ROAD_HALF - 0.6)) return o;
    }
  }
  return null;
}
/** Does a road from A to B only go over ground the god's roads already cover? */
function roadAlreadyThere(st, ax, az, bx, bz) {
  const roads = godRoads(st);
  if (!roads.length) return false;
  const len = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.ceil(len / 3));
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    let covered = false;
    for (const r of roads) if (segDist(x, z, r.ax, r.az, r.bx, r.bz) < ROAD_HALF) { covered = true; break; }
    if (!covered) return false;
  }
  return true;
}

/** Heights over a footprint: a grid of samples (corners, edges, inside). */
function sampleFootprint(w, x, z, fw, fd, rot) {
  const a = axes(rot), n = fw * fd > 400 ? 5 : 3, out = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const u = (i / (n - 1) - 0.5) * fw, v = (j / (n - 1) - 0.5) * fd;
    out.push(heightAt(w, x + a.ux * u + a.vx * v, z + a.uz * u + a.vz * v));
  }
  return out;
}

// ── placement rules ─────────────────────────────────────────────────────────────────────────────────────────────
/** Type-level checks only (age, the limit of a kind, the city alive). */
function typeCheck(sim, type) {
  const st = sim.state;
  if (!st) return NO('There is no world.');
  const def = BUILDING_BY_ID[type];
  if (!isBuildable(def)) return NO('That is not something mortals build.');
  if (!st.civ.alive) return NO('No one is left to build it.');
  if (def.age > (st.civ.age | 0)) return NO(`Unlocks in the ${AGES[def.age].name}.`);
  if (def.shape === 'ring') {
    const wall = currentWall(sim);
    if (wall) return NO(`The city already has its ${defOf(wall).name}: raise it to the next wall instead.`);
  }
  if (def.max !== undefined) {
    let n = 0;
    for (const b of st.buildings) if (b.civId === 0 && b.type === type && b.status !== 'ruin' && !b.data.out) n++;
    if (n >= def.max) return NO(def.max === 1 ? `The city can have only one ${def.name}.` : `The city can have only ${def.max} of the ${def.name}.`);
  }
  return { ok: true, def };
}

/**
 * Can a building of `type` stand at (x, z) turned by `rot`? → {ok, reason?, x, z, rot, ring?, soft?}
 * Without coordinates only the type is checked (age, limits). Reasons are short sentences for the player:
 * water, slope, overlap, out of reach, the land a kind of work needs (shore, woods, a vein, good soil).
 */
export function canPlace(sim, type, x, z, rot = 0) {
  const tc = typeCheck(sim, type);
  if (!tc.ok) return tc;
  const def = tc.def, st = sim.state, w = st.world, c = st.civ.center, sea = w.seaLevel;
  rot = fin(rot, 0);
  if (def.shape === 'ring') return { ok: true, x: c.x, z: c.z, rot: 0, ring: wallRadiusFor(sim, type) };
  if (!Number.isFinite(x) || !Number.isFinite(z)) return { ok: true, typeOnly: true };
  const out = { x, z, rot };
  const no = (reason) => ({ ok: false, reason, x, z, rot });
  if (Math.abs(x) > WORLD.HALF - 40 || Math.abs(z) > WORLD.HALF - 40) return no('That is the edge of the world.');
  const reach = buildReach(sim), dc = Math.hypot(x - c.x, z - c.z);
  if (dc > reach) return no(`Out of reach: the people work no further than ${Math.round(reach)} paces from their hearth.`);
  const linear = def.shape === 'linear';
  const fw = linear ? 6 : def.w, fd = linear ? 6 : def.d, r = 0.42 * Math.hypot(fw, fd) + 1;
  const coast = def.site === 'coast';
  const h0 = heightAt(w, x, z);
  if (h0 < sea + (coast ? 0.4 : 0.6)) return no('The ground there is under water.');
  const hs = sampleFootprint(w, x, z, fw, fd, rot);
  let lo = Infinity, hi = -Infinity, wet = 0;
  for (const h of hs) { if (h < sea + 0.3) wet++; else { if (h < lo) lo = h; if (h > hi) hi = h; } }
  if (wet && !coast) return no('Part of the ground there is under water.');
  if (coast && wet > hs.length * 0.45) return no('Too much of it would stand in the water.');
  if (hi - lo > 2.5 + 0.5 * r) return no('The ground there is too steep.');
  walkGrid(sim);
  if (!(walkCost(sim, x, z) < Infinity)) return no('Out of reach: the people cannot walk there.');
  // other buildings (fields and folds of the city give way, as they do for the council)
  const soft = [];
  for (const o of st.buildings) {
    if (o.data && o.data.out) continue;
    const od = defOf(o);
    if (od.shape === 'ring') {
      // not on a ring wall's masonry, nor within a lane of it, nor in front of its gates (walls.js onWallLine)
      if (!linear && onWallLine(o, x, z, 0.5 * Math.hypot(reserveSize(type).w, reserveSize(type).d), true)) return no(`It would stand on the ${od.name}.`);
      continue;
    }
    if (od.shape === 'linear') {
      if (Number.isFinite(o.data.x2) && segDist(x, z, o.x, o.z, o.data.x2, o.data.z2) < r + 4) return no(`It would stand in the way of the ${od.name}.`);
      continue;
    }
    if (Math.abs(o.x - x) > 120 || Math.abs(o.z - z) > 120) continue;
    if (!boxesOverlap(x, z, fw, fd, rot, o.x, o.z, od.w, od.d, fin(o.rot, 0), 1)) continue;
    if (o.civId === 0 && SOFT[o.type] && o.status !== 'ruin' && !SOFT[type]) { soft.push(o.id); continue; }
    if (o.status === 'ruin') return no(`The ruins of the ${od.name} lie there.`);
    return no(o.civId === 0 ? `It would overlap the ${od.name}.` : `That ground belongs to another people's ${od.name}.`);
  }
  // the god's own roads (the city's streets are re-laid around whatever it builds)
  for (const rd of godRoads(st)) {
    if (Math.min(rd.ax, rd.bx) - r - 4 > x || Math.max(rd.ax, rd.bx) + r + 4 < x || Math.min(rd.az, rd.bz) - r - 4 > z || Math.max(rd.az, rd.bz) + r + 4 < z) continue;
    const len = Math.hypot(rd.bx - rd.ax, rd.bz - rd.az), n = Math.max(2, Math.ceil(len / 1.5));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      if (inFootprint(rd.ax + (rd.bx - rd.ax) * t, rd.az + (rd.bz - rd.az) * t, x, z, fw, fd, rot, ROAD_HALF - 0.6)) return no(rd.len !== undefined ? 'A road the god has ordained will run there.' : 'A road runs there.');
    }
  }
  for (const n of w.nodes) {
    if (n.kind === 'fish' || n.kind === 'berries' || !(n.amount > 0)) continue;
    if (SITE_NODE[def.site] === n.kind) continue;
    const rr = n.r + r * 0.6;
    if ((n.x - x) ** 2 + (n.z - z) ** 2 < rr * rr) return no(`${NODE_WORD[n.kind] ? NODE_WORD[n.kind][0].toUpperCase() + NODE_WORD[n.kind].slice(1) : 'Something'} is in the way.`);
  }
  // the land the work needs
  if (coast) {
    let water = false;
    for (let k = 0; k < 16 && !water; k++) for (const dd of [r * 0.6 + 4, r + 10, r + 18]) { const a = k * 0.3927; if (heightAt(w, x + Math.cos(a) * dd, z + Math.sin(a) * dd) < sea - 1.2) { water = true; break; } }
    if (!water) return no(`The ${def.name} must stand on the shore, beside open water.`);
  } else if (def.site === 'forest') {
    if (treesInRadius(sim, x, z, 60).length < 6) return no(`The ${def.name} needs woods close by.`);
  } else if (SITE_NODE[def.site]) {
    const kind = SITE_NODE[def.site];
    let near = false;
    for (const n of nodesOfKind(sim, kind)) if (n.amount > 0 && Math.hypot(n.x - x, n.z - z) < n.r + r + 55) { near = true; break; }
    if (!near) return no(`The ${def.name} must stand beside ${NODE_WORD[kind]}.`);
  } else if (def.site === 'fertile') {
    if (fertilityAt(w, x, z) < 0.12) return no('The soil there is too poor for crops.');
  }
  return { ok: true, ...out, soft, range: hi - lo };
}

/** Make the ground ready and put the building there (shared by ordain and raise). */
function place(sim, type, at, opts) {
  const st = sim.state, def = BUILDING_BY_ID[type], ctx = ctxOf(sim);
  if (def.shape === 'ring') {
    const b = createBuilding(sim, type, at.x, at.z, { rot: 0, data: { radius: at.ring, ...opts.data }, complete: !!opts.complete });
    if (b) clearRing(sim, b);
    return b;
  }
  for (const id of at.soft || []) { const o = buildingById(sim, id); if (o) removeBuilding(sim, o); }
  // uneven ground is levelled under the footprint (the council terraces its own sites the same way)
  if (at.range > 0.8) {
    const r = 0.42 * Math.hypot(def.w, def.d) + 1;
    ctx.selfSculpt++;
    try {
      const rect = sculpt(st.world, at.x, at.z, r * 1.2 + 4, 'flatten', 0.9);
      if (rect) sim.events.emit('world:heightChanged', rect);
    } finally { ctx.selfSculpt--; }
    ctx.walkDirty = true;
    for (const o of st.buildings) if ((o.x - at.x) ** 2 + (o.z - at.z) ** 2 < (r * 1.3 + 24) ** 2 && !defOf(o).shape) o.y = heightAt(st.world, o.x, o.z);
  }
  return createBuilding(sim, type, at.x, at.z, { rot: at.rot, data: opts.data, complete: !!opts.complete });
}

/** Everyone of the city, faith and fear nudged (the living world's adjustFaith when present). */
function sway(sim, dFaith, dFear) {
  const api = sim.api;
  if (api.adjustFaith) { try { api.adjustFaith(null, dFaith, dFear); return; } catch (e) { /* fall through */ } }
  for (const p of sim.state.people) {
    if (p.civId !== 0 || !p.alive || p.shape) continue;
    p.faith = Math.max(0, Math.min(100, fin(p.faith, 30) + dFaith)); p.fear = Math.max(0, Math.min(100, fin(p.fear) + dFear));
  }
}
function xp(sim, amount, reason, x, z) {
  if (!sim.api.awardXp || !(amount > 0)) return 0;
  try { return sim.api.awardXp('wonder', amount, reason, x, z) || 0; } catch (e) { return 0; }
}
/** What the city lacks most right now: 'hunger' (empty stores) | 'food' (stores running down) | 'homes' | null. */
function cityNeed(st) {
  const s = st.civ.stats, pop = fin(s.pop), res = st.civ.res;
  if (pop <= 0) return null;
  if (fin(res.food) < pop * 1.0) return 'hunger';
  if (fin(s.foodPerDay) < -pop * 0.15) return 'food';
  if (fin(s.housing) < pop) return 'homes';
  return null;
}

/** ORDAIN: a sacred plan. → {ok, reason?, id?} */
export function ordainBuilding(sim, type, x, z, rot) {
  const at = canPlace(sim, type, x, z, rot);
  if (!at.ok) return { ok: false, reason: at.reason };
  if (at.typeOnly) return NO('Choose where it shall stand.');
  const st = sim.state, def = BUILDING_BY_ID[type], will = willOf(st), city = st.civ.name || 'the city';
  const b = place(sim, type, at, { data: { ordained: 1 }, complete: false });
  if (!b) return NO('The plan would not take.');
  will.plans.push(b.id);
  if (will.leave) { will.leave = false; sim.events.emit('council:weights', { weights: { ...will.weights }, leave: false }); }
  sim.events.emit('building:ordained', { b });
  const day = st.time.day, need = cityNeed(st);
  const pride = def.cat === 'faith';
  const against = !pride && (((need === 'hunger' || need === 'food') && def.cat !== 'food') || (need === 'homes' && def.cat !== 'house'));
  if (pride) {
    sway(sim, 2.5, -0.5);
    if (will.prideDay !== day) { will.prideDay = day; logEvent(sim, `The people of ${city} are proud: the god has asked them for ${article(def.name)} ${def.name}.`, 'good', b.x, b.z); }
  } else if (against) {
    sway(sim, -1.2, 1.5);
    if (will.grumbleDay !== day) { will.grumbleDay = day; logEvent(sim, `Some in ${city} grumble: they ${need === 'hunger' ? 'are hungry' : need === 'food' ? 'watch their stores dwindle' : 'sleep without roofs'}, and the god asks them for ${article(def.name)} ${def.name}.`, 'bad', b.x, b.z); }
  } else logEvent(sim, `The god marks out ${article(def.name)} ${def.name}, and ${city} sets to work.`, 'divine', b.x, b.z);
  sim.events.emit('deed', { type: against ? 'decree' : 'build', x: b.x, z: b.z, r: 60, amount: pride ? 6 : 2, powerId: null, good: against ? null : true, answers: [] });
  rouse(sim);
  return { ok: true, id: b.id };
}

/** The XP a raised work earns: bigger works more, each further one raised the same day a little less (never nothing). */
function raiseXp(st, def) {
  const will = willOf(st), day = st.time.day;
  if (will.raisedDay !== day) { will.raisedDay = day; will.raisedN = 0; }
  const amt = (8 + Math.min(60, def.work / 25)) / (1 + 0.25 * will.raisedN);
  will.raisedN++;
  return amt;
}
function raisedSign(sim, b, def, what) {
  const st = sim.state;
  sim.events.emit('impact', { kind: 'monument', x: b.x, y: b.y, z: b.z, r: Math.max(8, 0.5 * Math.max(def.w, def.d)) });
  sim.events.emit('deed', { type: 'create', x: b.x, z: b.z, r: 80 + Math.max(def.w, def.d), amount: 4 + def.work / 100, powerId: null, good: true, answers: [] });
  xp(sim, raiseXp(st, def), what, b.x, b.z);
}

/** RAISE by divine will: complete at once, free to the city. → {ok, reason?, id?} */
export function raiseBuilding(sim, type, x, z, rot) {
  const at = canPlace(sim, type, x, z, rot);
  if (!at.ok) return { ok: false, reason: at.reason };
  if (at.typeOnly) return NO('Choose where it shall stand.');
  const st = sim.state, def = BUILDING_BY_ID[type];
  const b = place(sim, type, at, { data: { raised: 1 }, complete: true });
  if (!b) return NO('It would not rise.');
  sim.events.emit('building:raised', { b });
  logEvent(sim, `${def.cat === 'house' ? `A ${def.name}` : `The ${def.name}`} rises out of the earth by the god's will before the eyes of ${st.civ.name || 'the people'}.`, 'divine', b.x, b.z);
  raisedSign(sim, b, def, `raised ${article(def.name)} ${def.name}`);
  if (def.cat === 'faith') sway(sim, 2, 0);
  return { ok: true, id: b.id };
}

// ── roads ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** The end of an existing road (or of a road plan) within r of (x, z): {x, z, snapped}. */
export function snapRoad(sim, x, z, r = 10) {
  const st = sim.state;
  let best = null, bd = r * r;
  const test = (px, pz) => { const d = (px - x) ** 2 + (pz - z) ** 2; if (d < bd) { bd = d; best = { x: px, z: pz }; } };
  for (const rd of st.roads) {
    // the ends a ring wall made (a road bent through a gate's mouths, a street cut at the wall: civ/roads.js) are no ends
    const q = typeof rd.k === 'string' && rd.k.indexOf('@') > 0 ? rd.k[rd.k.length - 1] : '';
    if (q !== '1' && q !== '2') test(rd.ax, rd.az);
    if (q !== '0' && q !== '1') test(rd.bx, rd.bz);
  }
  const w = peek(st);
  if (w && Array.isArray(w.roads)) for (const p of w.roads) { test(p.ax, p.az); test(p.bx, p.bz); }
  return best ? { x: best.x, z: best.z, snapped: true } : { x, z, snapped: false };
}
/** Can a road run from A to B? → {ok, reason?, ax, az, bx, bz, len} (ends snapped to existing roads unless opts.snap === false) */
export function canLayRoad(sim, ax, az, bx, bz, opts = {}) {
  const st = sim.state;
  if (!st) return NO('There is no world.');
  if (![ax, az, bx, bz].every(Number.isFinite)) return NO('Choose where the road runs.');
  if (!st.civ.alive) return NO('No one is left to walk it.');
  if (opts.snap !== false) { const a = snapRoad(sim, ax, az), b = snapRoad(sim, bx, bz); ax = a.x; az = a.z; bx = b.x; bz = b.z; }
  const len = Math.hypot(bx - ax, bz - az), out = { ax, az, bx, bz, len };
  const no = (reason) => ({ ok: false, reason, ...out });
  if (len < 6) return no('Too short for a road.');
  if (len > 700) return no('Too long for one road: lay it in stretches.');
  const c = st.civ.center, reach = buildReach(sim);
  if (Math.hypot(ax - c.x, az - c.z) > reach || Math.hypot(bx - c.x, bz - c.z) > reach) return no('Out of reach of the city.');
  const w = st.world, n = Math.max(2, Math.ceil(len / 4));
  let ph = heightAt(w, ax, az);
  for (let i = 0; i <= n; i++) {
    const t = i / n, h = heightAt(w, ax + (bx - ax) * t, az + (bz - az) * t);
    if (h < w.seaLevel + 0.2) return no('A road cannot cross open water.');
    if (i > 0 && Math.abs(h - ph) / (len / n) > 0.7) return no('Too steep for a road.');
    ph = h;
  }
  const o = roadBlockedBy(st, ax, az, bx, bz);
  if (o) { const od = defOf(o); return no(o.status === 'ruin' ? `The ruins of the ${od.name} are in the way.` : o.civId === 0 ? `The ${od.name} is in the way.` : `Another people's ${od.name} is in the way.`); }
  if (roadAlreadyThere(st, ax, az, bx, bz)) return no('A road already runs there.');
  return { ok: true, ...out };
}
/** LAY a road from A to B. opts.raise: at once, paved, by divine will; else ordained (the builders lay it). → {ok, reason?, id?, segments?} */
export function layRoad(sim, ax, az, bx, bz, opts = {}) {
  const r = canLayRoad(sim, ax, az, bx, bz, opts);
  if (!r.ok) return { ok: false, reason: r.reason };
  const st = sim.state, will = willOf(st);
  if (opts.raise) {
    const n = Math.max(1, Math.ceil(r.len / ROAD_STRETCH)), ids = [];
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n;
      const rd = { id: newId(st), ax: r.ax + (r.bx - r.ax) * t0, az: r.az + (r.bz - r.az) * t0, bx: r.ax + (r.bx - r.ax) * t1, bz: r.az + (r.bz - r.az) * t1, tier: 2, main: 0, g: 1 };
      st.roads.push(rd); ids.push(rd.id);
    }
    sim.events.emit('roads:changed', {});
    sim.events.emit('road:laid', { ids, len: r.len, raise: true });
    const mx = (r.ax + r.bx) / 2, mz = (r.az + r.bz) / 2;
    logEvent(sim, `A paved road unrolls across the land by the god's will, ${Math.round(r.len)} paces long.`, 'divine', mx, mz);
    sim.events.emit('deed', { type: 'create', x: mx, z: mz, r: Math.min(200, r.len / 2 + 30), amount: 1 + r.len / 120, powerId: null, good: true, answers: [] });
    xp(sim, raiseXp(st, { work: r.len * 1.5 }) * 0.5, 'laid a road by divine will', mx, mz);
    return { ok: true, id: ids[0], segments: ids.length };
  }
  const plan = { id: newId(st), ax: r.ax, az: r.az, bx: r.bx, bz: r.bz, len: r.len, done: 0, work: 0, tier: TARGET_TIER[st.civ.age | 0] || 0, wait: null, ids: [] };
  will.roads.push(plan);
  if (will.leave) { will.leave = false; sim.events.emit('council:weights', { weights: { ...will.weights }, leave: false }); }
  sim.events.emit('road:ordained', { plan });
  logEvent(sim, `The god draws a road across the land; ${st.civ.name || 'the people'} will lay it, ${Math.round(r.len)} paces.`, 'divine', r.bx, r.bz);
  sim.events.emit('deed', { type: 'build', x: r.bx, z: r.bz, r: 40, amount: 1, powerId: null, good: true, answers: [] });
  rouse(sim);
  return { ok: true, id: plan.id, segments: Math.ceil(r.len / ROAD_STRETCH) };
}

// ── the council ─────────────────────────────────────────────────────────────────────────────────────────────────
/** Set some or all of the god's emphases (0..3, 1 = the council's own judgement). → {ok, weights} */
export function setCouncilWeights(sim, weights) {
  const st = sim.state;
  if (!st) return NO('There is no world.');
  if (!st.civ.alive) return NO('There is no council left to heed you.');
  const will = willOf(st);
  if (weights && typeof weights === 'object') for (const k of EMPHASES) if (k in weights) will.weights[k] = clampWeight(weights[k]);
  if (weights && typeof weights.leave === 'boolean') will.leave = weights.leave;
  else if (weights && Object.keys(weights).some((k) => EMPHASES.includes(k))) will.leave = false;
  sim.events.emit('council:weights', { weights: { ...will.weights }, leave: will.leave });
  return { ok: true, weights: { ...will.weights }, leave: will.leave };
}
/** "Leave them be": the council's own judgement in everything (the god's emphases are kept for later, but unused). */
export function setLeaveBe(sim, on) {
  const st = sim.state;
  if (!st) return NO('There is no world.');
  if (!st.civ.alive) return NO('There is no council left to heed you.');
  const will = willOf(st);
  will.leave = !!on;
  sim.events.emit('council:weights', { weights: { ...will.weights }, leave: will.leave });
  if (on) logEvent(sim, `The god withdraws a hand: ${st.civ.name || 'the city'} is left to decide for itself.`, 'divine');
  return { ok: true, leave: will.leave };
}

// ── single buildings ────────────────────────────────────────────────────────────────────────────────────────────
function mineCheck(sim, b) {
  const st = sim.state;
  if (!st || !b || st.buildings.indexOf(b) < 0) return 'It is gone.';
  if (b.civId !== 0 || b.data.out) return 'That is not your people’s to change.';
  if (!st.civ.alive) return 'No one is left to do it.';
  return null;
}
/** DEMOLISH: the citizens tear it down (a site is simply abandoned, a ruin cleared). → {ok, reason?, mode?} */
export function demolish(sim, b) {
  const why = mineCheck(sim, b);
  if (why) return NO(why);
  const def = defOf(b), st = sim.state;
  if (b.type === 'campfire' && b.status !== 'ruin') return NO('The people will not put out their hearth.');
  if (b.status === 'ruin' || b.type === 'ruin') { removeBuilding(sim, b); return { ok: true, mode: 'cleared' }; }
  if (b.data.raze !== undefined) return NO('They are already tearing it down.');
  if (b.progress < 1 && !b.data.up) {
    // an unfinished site: the materials already on it go back to the stores
    const need = b.data.need || {};
    let costSum = 0; for (const k in def.cost) costSum += Math.ceil(def.cost[k]);
    const f = costSum > 0 ? fin(b.data.total, costSum) / costSum : 0;
    for (const k in def.cost) { const had = Math.ceil(def.cost[k] * f) - fin(need[k]); if (had > 0) addResource(sim, k, had); }
    dropPlan(st, b.id);
    removeBuilding(sim, b);
    logEvent(sim, `At the god's word the works of the ${def.name} are abandoned.`, 'info', b.x, b.z);
    return { ok: true, mode: 'abandoned' };
  }
  b.data.raze = 0;
  delete b.data.repairFirst;
  markBuildings(sim);
  sim.events.emit('building:condemned', { b });
  sim.events.emit('building:changed', { b });
  logEvent(sim, `The god condemns the ${def.name}; ${st.civ.name || 'the people'} begin to tear it down.`, 'info', b.x, b.z);
  // the god's word comes first: a crew drops its errands and goes at once, day or night (people.js sendRazers)
  try { sendRazers(sim, b); } catch (e) { rouse(sim); }
  return { ok: true, mode: 'razing' };
}
/** Spare a building the citizens were tearing down. */
export function cancelDemolish(sim, b) {
  const why = mineCheck(sim, b);
  if (why) return NO(why);
  if (b.data.raze === undefined) return NO('No one is tearing it down.');
  delete b.data.raze;
  markBuildings(sim);
  sim.events.emit('building:changed', { b });
  return { ok: true };
}
/** What the building becomes next, or why not. → {ok, reason?, def?} */
export function upgradeInfo(sim, b) {
  const why = mineCheck(sim, b);
  if (why) return NO(why);
  const def = defOf(b), nd = BUILDING_BY_ID[def.upTo];
  if (!nd) return NO('It has no greater form.');
  if (b.status === 'ruin') return NO('It lies in ruins.');
  if (b.progress < 1 && !b.data.up) return NO('It is still being built.');
  if (nd.age > (sim.state.civ.age | 0)) return { ok: false, reason: `Its next form, the ${nd.name}, comes with the ${AGES[nd.age].name}.`, def: nd };
  if (nd.max !== undefined) {
    let n = 0; for (const o of sim.state.buildings) if (o.civId === 0 && o.type === nd.id && o.status !== 'ruin') n++;
    if (n >= nd.max) return { ok: false, reason: `The city already has as many of the ${nd.name} as it may.`, def: nd };
  }
  if (nd.shape !== 'ring' && wallInWay(sim, b, nd)) return { ok: false, reason: `The ${nd.name} would stand on the city wall.`, def: nd };
  return { ok: true, def: nd };
}
/** UPGRADE NOW: raise it to the next form of its chain by divine will. → {ok, reason?, type?} */
export function upgradeNow(sim, b) {
  const info = upgradeInfo(sim, b);
  if (!info.ok) return { ok: false, reason: info.reason };
  const nd = info.def, st = sim.state, from = defOf(b).name;
  if (b.data.raze !== undefined) { delete b.data.raze; }
  if (nd.shape !== 'ring') {
    // fields in the way of the larger footprint give way
    const r = reserveSize(nd.id).r;
    for (let i = st.buildings.length - 1; i >= 0; i--) { const o = st.buildings[i]; if (o !== b && o.civId === 0 && SOFT[o.type] && (o.x - b.x) ** 2 + (o.z - b.z) ** 2 < (r + 0.42 * Math.hypot(defOf(o).w, defOf(o).d)) ** 2) removeBuilding(sim, o); }
  }
  if (!beginUpgrade(sim, b, true)) return NO('It would not change.');
  if (nd.shape === 'ring') clearRing(sim, b);
  b.data.raised = 1;
  sim.events.emit('building:raised', { b, upgrade: true });
  logEvent(sim, `By the god's will the ${from} becomes ${article(nd.name)} ${nd.name}.`, 'divine', b.x, b.z);
  raisedSign(sim, b, nd, `raised ${article(nd.name)} ${nd.name}`);
  return { ok: true, type: nd.id };
}
/** PRIORITISE REPAIR: mend it before anything else (a ruin is rebuilt, a site hurried). → {ok, reason?, mode?} */
export function prioritiseRepair(sim, b) {
  const why = mineCheck(sim, b);
  if (why) return NO(why);
  const def = defOf(b), st = sim.state, will = willOf(st);
  if (b.status === 'ruin') {
    if (b.type === 'ruin' || !BUILDING_BY_ID[b.type] || def.cat === 'divine') return NO('There is nothing left to rebuild.');
    if (heightAt(st.world, b.x, b.z) < st.world.seaLevel + 0.4) return NO('The water has taken that ground.');
    beginRebuild(sim, b);
    b.data.ordained = 1;
    if (!will.plans.includes(b.id)) will.plans.push(b.id);
    logEvent(sim, `The god asks for the ${def.name} to stand again; ${st.civ.name || 'the people'} begin at once.`, 'divine', b.x, b.z);
    rouse(sim);
    return { ok: true, mode: 'rebuild' };
  }
  if (b.progress < 1) {
    b.data.ordained = 1;
    if (!will.plans.includes(b.id)) will.plans.push(b.id);
    markBuildings(sim);
    rouse(sim);
    return { ok: true, mode: 'hurry' };
  }
  if (b.hp >= b.maxHp && b.status !== 'burning') return NO('It needs no repair.');
  b.data.repairFirst = 1;
  markBuildings(sim);
  rouse(sim);
  return { ok: true, mode: 'repair' };
}
/** Builders idling nearby come at once; the council's next pass hands out the rest (assign runs a second after plan). */
function rouse(sim) { try { rouseBuilders(sim); } catch (e) { /* a person in an odd state simply keeps their errand */ } }
function dropPlan(st, id) { const w = peek(st); if (w && Array.isArray(w.plans)) { const i = w.plans.indexOf(id); if (i >= 0) w.plans.splice(i, 1); } }

/** Once a sim-second (only once the god has used any of this): follow the ordained works to their end. */
export function stepWill(sim) {
  const st = sim.state, w = peek(st);
  if (!w) return;
  // a people that is gone carries out no plans: the god's works in hand are let go
  if (!st.civ.alive) { if (w.plans.length) w.plans.length = 0; if (w.roads.length) w.roads.length = 0; return; }
  if (w.plans && w.plans.length) {
    for (let i = w.plans.length - 1; i >= 0; i--) {
      const b = buildingById(sim, w.plans[i]);
      if (!b || b.civId !== 0 || b.status === 'ruin') { w.plans.splice(i, 1); continue; }
      if (b.progress < 1) continue;
      w.plans.splice(i, 1);
      const def = defOf(b);
      sim.events.emit('building:planDone', { b });
      logEvent(sim, `${st.civ.name || 'The city'} completes the ${def.name} the god ordained.`, 'good', b.x, b.z);
      xp(sim, 3 + Math.min(30, def.work / 50), `the people finished the ${def.name} you ordained`, b.x, b.z);
      sim.events.emit('deed', { type: 'build', x: b.x, z: b.z, r: 50, amount: def.cat === 'faith' ? 5 : 2, powerId: null, good: true, answers: [] });
    }
  }
  // a building mended at the god's word no longer needs to come first
  const L = lists(sim);
  if (L.repairFirst.length) for (const b of L.repairFirst) if (b.hp >= b.maxHp && b.status !== 'burning') { delete b.data.repairFirst; markBuildings(sim); }
}

// ── read-only views for the interface ───────────────────────────────────────────────────────────────────────────
/** Every building mortals can build, with whether the god may place it now. → [{id, name, cat, age, w, d, h, cost, desc, max, count, emphasis, ok, reason}] */
export function buildCatalog(sim) {
  const st = sim.state, count = new Map();
  if (st) for (const b of st.buildings) if (b.civId === 0 && b.status !== 'ruin' && !b.data.out) count.set(b.type, (count.get(b.type) || 0) + 1);
  return BUILDINGS.filter(isBuildable).map((d) => {
    const tc = st ? typeCheck(sim, d.id) : NO('');
    return { id: d.id, name: d.name, cat: d.cat, age: d.age, w: d.w, d: d.d, h: d.h, cost: { ...d.cost }, work: d.work, desc: d.desc || '', max: d.max, upTo: d.upTo || null,
      housing: d.housing, jobs: d.jobs, role: d.role, out: d.out ? { ...d.out } : null, fx: { ...d.fx }, shape: d.shape || null, site: d.site || null,
      count: count.get(d.id) || 0, emphasis: EMPHASIS_OF[d.id] || null, ok: !!tc.ok, reason: tc.ok ? '' : tc.reason };
  });
}
/** The council as the god sees it: its emphases, what it wants most, and the god's works in hand. */
export function councilView(sim) {
  const st = sim.state;
  if (!st) return null;
  const w = peek(st), weights = {};
  for (const k of EMPHASES) weights[k] = w && Number.isFinite(w.weights && w.weights[k]) ? w.weights[k] : 1;
  const ctx = ctxOf(sim);
  let list = [];
  try {
    const S = ctx.snapshot && ctx.snapshot.st === st ? ctx.snapshot : snapshot(sim);
    if (S && S.pop > 0) list = wants(sim, S).slice(0, 10).map((e) => ({ type: e.type, name: (BUILDING_BY_ID[e.type] || { name: e.type }).name, pri: Math.round(e.pri), have: e.have, want: e.want, emphasis: EMPHASIS_OF[e.type] || null, food: !!e.food }));
  } catch (e) { list = []; }
  const plans = [], razing = [], alive = !!st.civ.alive;
  if (!alive) list = [];
  for (const b of st.buildings) {
    if (b.civId !== 0 || !alive) continue;
    if (b.data.ordained && b.progress < 1 && b.status !== 'ruin') {
      const need = {}; let waiting = null;
      for (const k in b.data.need || {}) if (b.data.need[k] > 0) { need[k] = Math.ceil(b.data.need[k]); if (!(st.civ.res[k] >= 1) && !waiting) waiting = k; }
      plans.push({ id: b.id, type: b.type, name: defOf(b).name, progress: b.progress, need, waiting, x: b.x, z: b.z });
    }
    if (b.data.raze !== undefined) razing.push({ id: b.id, type: b.type, name: defOf(b).name, progress: fin(b.data.raze), x: b.x, z: b.z });
  }
  const roads = (alive && w && Array.isArray(w.roads) ? w.roads : []).map((r) => ({ id: r.id, len: r.len, done: r.done, frac: r.len > 0 ? r.done / r.len : 1, waiting: r.wait || null, cost: roadStretchCost(st.civ.age | 0), x: r.bx, z: r.bz }));
  return { alive, leave: !!(w && w.leave), weights, wants: list, plans, roads, razing, reach: buildReach(sim), centre: { x: st.civ.center.x, z: st.civ.center.z } };
}
/** Labour still owed on a condemned building (for the inspector): 0..1 done. */
export const razeProgress = (b) => (b && b.data && b.data.raze !== undefined ? fin(b.data.raze) : null);
export { razeWork };
