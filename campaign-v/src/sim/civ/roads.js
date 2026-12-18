// Civ core · roads and boats.
// Roads (state.roads): at first trodden paths from the hearth to each hut; from the Age of Bronze the bent streets of the
// town plan (plan.js streetPlan: pieces keyed `s…`, alleys flagged `alley: 1` stay earth lanes, avenue bridges `bridge: 1`)
// plus routed roads out to quarries, mines, harbours and hilltop monuments. Tiers rise with the ages
// (0 path · 1 cart road · 2 paved). Each road carries a private key `k` used to diff the plan against the state.
// Boats (state.boats): rafts and fishing boats from fisher huts and harbours, galleys and triremes on longer voyages,
// sky-ships circling the capital from the sky dock. Private fields: home (building id), ph, tx, tz, until, dx, dz (dock).
// Roads the god draws (sim.api.layRoad, see will.js) carry `g: 1` and no `k`, so the plan diff above leaves them alone.
// An ORDAINED road waits in state.civ.will.roads as a plan {id, ax, az, bx, bz, len, done (m laid), tier, wait} and the
// builders lay it a stretch at a time from its start (paveLabour), paying for each stretch from the stores.
// Events emitted: 'roads:changed' {} · 'boats:changed' {} · 'road:laid' {plan?, ids, len, raise} (an ordained road finished)
import { WORLD, heightAt } from '../world.js';
import { newId } from '../state.js';
import { ctxOf, defOf, lists, buildingById, bonusOf, nodesOfKind } from './ctx.js';
import { pathToCentre, clearLine, roadGrid } from './nav.js';
import { streetPlan, townRadius, SOFT } from './plan.js';
import { addResource, logEvent } from './core.js';
import { streetMayLay, pruneSunk } from './ground.js';
import { BUILDING_BY_ID } from '../data/buildings.js';
import { gateAngles, fixGates, gateDepth, gateHalf, faceOffset, roadCrossing, angDiff, avenueStub, avenueEndsAt, roadEnds, inApron, GATE_MERGE } from './walls.js';

export const TARGET_TIER = [0, 1, 1, 2, 2, 2];

function route(sim, b, tr) {
  const c = sim.state.civ.center, pts = pathToCentre(sim, b.x, b.z);
  if (pts.length < 2) return [];
  pts[0] = { x: b.x, z: b.z };
  const rg = roadGrid(sim), G = WORLD.GRID;
  let end = pts.length - 1;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i], d = Math.hypot(p.x - c.x, p.z - c.z);
    const gx = Math.round((p.x + WORLD.HALF) / WORLD.CELL), gz = Math.round((p.z + WORLD.HALF) / WORLD.CELL);
    if (d < tr || (i > 3 && rg[gz * G + gx])) { end = i; break; }
  }
  const segs = [];
  let i = 0;
  while (i < end) {
    let j = Math.min(end, i + 1);
    for (let k = Math.min(end, i + 7); k > i + 1; k--) if (clearLine(sim, pts[i].x, pts[i].z, pts[k].x, pts[k].z)) { j = k; break; }
    segs.push({ ax: pts[i].x, az: pts[i].z, bx: pts[j].x, bz: pts[j].z });
    i = j;
  }
  return segs;
}

/**
 * The routes out to the outlying works, as the state holds them: a routed road's key is `r<building id>:<i>` (`…:<i>p`
 * for the straight trodden path of the Age of Stone), and civ.flags.noRoute lists buildings no way could be found to.
 * A route is computed once, when the building first needs it, from the paths of that moment; rebuilding the cache from
 * the roads themselves means a loaded run keeps exactly the routes the saved run had (no recomputation over a changed land).
 */
function routesFromState(st) {
  const routes = new Map();
  for (const r of st.roads) {
    if (typeof r.k !== 'string' || r.k[0] !== 'r') continue;
    // a stretch bent through a gate (gateRoads) is three pieces `<key>@….0|1|2`: the first starts it, the last ends it
    const at = r.k.indexOf('@'), key = at < 0 ? r.k : r.k.slice(0, at), part = at < 0 ? -1 : +r.k[r.k.length - 1];
    if (part === 1) continue;
    const c = key.indexOf(':'), id = +key.slice(1, c), i = parseInt(key.slice(c + 1), 10);
    if (!Number.isFinite(id) || !(i >= 0)) continue;
    let segs = routes.get(id);
    if (!segs) { segs = []; segs.age0 = key[key.length - 1] === 'p'; routes.set(id, segs); }
    const sg = segs[i] || (segs[i] = { ax: r.ax, az: r.az, bx: r.bx, bz: r.bz });
    if (part === 0) { sg.ax = r.ax; sg.az = r.az; } else if (part === 2) { sg.bx = r.bx; sg.bz = r.bz; }
  }
  for (const [id, segs] of routes) {
    // a route some of whose stretches were dropped (non-finite) is rebuilt from what is there
    for (let i = 0; i < segs.length; i++) if (!segs[i]) { const age0 = segs.age0; const f = segs.filter(Boolean); f.age0 = age0; routes.set(id, f); break; }
  }
  const nr = st.civ.flags.noRoute;
  if (Array.isArray(nr)) for (const id of nr) if (!routes.has(id)) { const e = []; e.age0 = false; routes.set(id, e); }
  return routes;
}

/** Bring state.roads in line with the town as it stands. Cheap when nothing changed. */
export function syncRoads(sim) {
  const st = sim.state, ctx = ctxOf(sim), civ = st.civ, age = civ.age;
  if (!ctx.roadsDirty) return;
  ctx.roadsDirty = false;
  const want = new Map(), c = civ.center, tr = townRadius(sim);
  const base = Math.max(0, TARGET_TIER[age] - 1);
  if (age >= 1) for (const [k, s] of streetPlan(sim)) want.set(k, { ...s, tier: s.alley ? Math.min(1, base) : base });
  const routes = ctx.routes || (ctx.routes = routesFromState(st));
  const seen = new Set();
  for (const b of st.buildings) {
    if (b.civId !== 0 || b.status === 'ruin' || b.data.out) continue;
    const def = defOf(b);
    if (def.shape || SOFT[b.type] || b.type === 'campfire') continue;
    const d = Math.hypot(b.x - c.x, b.z - c.z);
    const outlying = (def.site && def.site !== 'center') || d > tr + 20;
    if (age >= 1 && !outlying) continue;
    if (d < 14) continue;
    seen.add(b.id);
    let segs = routes.get(b.id);
    if (!segs || segs.age0 !== (age === 0)) {
      segs = age === 0 || d < 60 ? [{ ax: b.x, az: b.z, bx: c.x + ((b.x - c.x) / d) * 5, bz: c.z + ((b.z - c.z) / d) * 5 }] : route(sim, b, age === 0 ? 6 : Math.max(20, tr - 8));
      segs.age0 = age === 0;
      routes.set(b.id, segs);
    }
    for (let i = 0; i < segs.length; i++) want.set(`r${b.id}:${i}${segs.age0 ? 'p' : ''}`, { ...segs[i], tier: base });
  }
  for (const id of routes.keys()) if (!seen.has(id)) routes.delete(id);
  gateRoads(st, want);
  // buildings no way could be found to (kept in the state, so a loaded run does not try again where the saved one gave up)
  let nr = null;
  for (const [id, segs] of routes) if (!segs.length) (nr || (nr = [])).push(id);
  if (nr) civ.flags.noRoute = nr; else if (civ.flags.noRoute) delete civ.flags.noRoute;
  let changed = false;
  const roads = st.roads, have = new Map();
  for (let i = roads.length - 1; i >= 0; i--) {
    const r = roads[i];
    if (r.k === undefined) continue;                       // not ours (placed by someone else): leave it
    if (!want.has(r.k)) { if (r.bridge) ctx.walkDirty = true; roads.splice(i, 1); changed = true; } else have.set(r.k, r);
  }
  pruneSunk(st, want);
  for (const [k, s] of want) {
    if (have.has(k)) continue;
    if (!Number.isFinite(s.ax + s.az + s.bx + s.bz)) continue;
    if (!streetMayLay(st, k, (s.ax + s.bx) / 2, (s.az + s.bz) / 2)) continue;   // its ground sank from under it (ground.js)
    const road = { id: newId(st), ax: s.ax, az: s.az, bx: s.bx, bz: s.bz, tier: s.tier, k, main: s.main ? 1 : 0 };
    if (s.alley) road.alley = 1;      // an earth lane: never paved (improveRoads), drawn as a lane
    if (s.bridge) { road.bridge = 1; ctx.walkDirty = true; }   // the stretch of an avenue that spans water (the walk grid crosses it)
    roads.push(road);
    changed = true;
  }
  if (changed) sim.events.emit('roads:changed', {});
}
/**
 * Bend the town's roads to the gates of its ring walls (civ/walls.js): a piece of road that crosses a wall becomes three,
 * to the mouth of the nearest gate on its own side, through the gate, and on from the far mouth (keys
 * `<key>@<gate>r<radius>.0|1|2`, so a moved gate or wall lays them afresh). A crossing with no gate within reach makes its
 * own; the gates a wall has once had are kept in b.data.gates while it stands (a wall from an older save gets them here),
 * so the gates, the stations the renderer starts from, and the roads through them stay put.
 */
function gateRoads(st, want) {
  for (const b of st.buildings) {
    const def = BUILDING_BY_ID[b.type];
    if (!def || def.shape !== 'ring' || b.civId !== 0 || b.data.out || !(b.data.radius > 0)) continue;
    if (!Array.isArray(b.data.gates)) fixGates(st, b);
    const R = b.data.radius, pieces = [];
    for (const [k, s] of want) pieces.push({ k, ax: s.ax, az: s.az, bx: s.bx, bz: s.bz, main: s.main ? 1 : 0, bridge: s.bridge ? 1 : 0 });
    for (const r of st.roads) if (r.k === undefined) pieces.push(r);
    const G = gateAngles(b, pieces);
    if (G.length !== b.data.gates.length) {                              // a new road made a gate of its own: kept
      for (let i = b.data.gates.length; i < G.length; i++) G[i] = clearGate(st, b, G, i, pieces);
      b.data.gates = G;
    }
    const dep = gateDepth(b.type);
    let ends = null;
    for (const p of pieces) {
      if (p.k === undefined || p.bridge) continue;
      let a = roadCrossing(p, b.x, b.z, R), stub = null;
      if (a === null && p.main && p.k[0] === 's') { stub = avenueStub(p, b, R, ends || (ends = roadEnds(pieces))); if (stub) a = stub.a; }
      if (a === null) continue;
      if (p.k[0] === 's' && !p.main) { cutStreet(want, p.k, b, R); continue; }   // (an avenue goes through its gate)
      let g = 0, bd = Infinity;
      for (let i = 0; i < G.length; i++) { const d = Math.abs(angDiff(G[i], a)); if (d < bd) { bd = d; g = G[i]; } }
      if (bd * R < 0.05 && !stub) continue;
      const s = want.get(p.k);
      // an avenue that stops at the wall is led on from its other end to the gate's mouth on that side and through
      const fx = stub ? stub.fx : s.ax, fz = stub ? stub.fz : s.az, side = Math.hypot(fx - b.x, fz - b.z) < R ? -1 : 1;
      const x1 = b.x + Math.sin(g) * (R + side * dep), z1 = b.z + Math.cos(g) * (R + side * dep);
      const x2 = b.x + Math.sin(g) * (R - side * dep), z2 = b.z + Math.cos(g) * (R - side * dep);
      const tag = `${p.k}@${Math.round(g * 100)}r${R}.`;
      // (an avenue that stops between a mouth and the line once through is ended at the mouth: not inside the gate)
      const av = p.main && p.k[0] === 's';
      want.delete(p.k);
      if (stub || !av || !avenueEndsAt(p, 0, b, R, ends || (ends = roadEnds(pieces)))) want.set(tag + '0', { ...s, ax: fx, az: fz, bx: x1, bz: z1 });
      want.set(tag + '1', { ...s, ax: x1, az: z1, bx: x2, bz: z2 });
      if (!stub && !(av && avenueEndsAt(p, 1, b, R, ends || (ends = roadEnds(pieces))))) want.set(tag + '2', { ...s, ax: x2, az: z2 });
    }
  }
}

/**
 * A gate a route has just made (gates[i]) is slid along the wall, a metre at a time and at most GATE_MERGE / 2 either
 * way, until no work stands in front of it (walls.js inApron: the road's apron through it), so the route out to a
 * work never opens a gate into the side of another (or of its own). An avenue's gate stays where the avenue meets the
 * wall; so does a gate no slide clears. The route is bent to wherever the gate went (gateRoads).
 */
function clearGate(st, b, G, i, pieces) {
  const g = G[i], R = b.data.radius, near = 2 * gateHalf(b.type, R) + 4 / R, works = [];
  for (const o of st.buildings) {
    const od = BUILDING_BY_ID[o.type];
    if (!od || od.shape || SOFT[o.type] || o.status === 'ruin' || o.data.out) continue;
    const hd = 0.5 * Math.hypot(od.w, od.d);
    if (Math.abs(Math.hypot(o.x - b.x, o.z - b.z) - R) < hd + 12) works.push(o.x, o.z, hd);
  }
  const blocked = (a) => { for (let k = 0; k < works.length; k += 3) if (inApron(b, [a], works[k], works[k + 1], works[k + 2])) return true; return false; };
  if (!blocked(g)) return g;
  // only a gate made by a route (which is bent to wherever its gate is): not an avenue's, nor one for a road laid by
  // someone else (neither is bent; moved, they would make it again)
  let route = false, ends = null;
  for (const p of pieces) {
    if (p.bridge || (typeof p.k === 'string' && p.k[0] === 's' && !p.main)) continue;
    let a = roadCrossing(p, b.x, b.z, R);
    if (a === null && p.main) { const e = avenueStub(p, b, R, ends || (ends = roadEnds(pieces))); if (e) a = e.a; }
    if (a === null || Math.abs(angDiff(a, g)) >= near) continue;
    if (typeof p.k === 'string' && p.k[0] === 'r') route = true; else return g;
  }
  if (!route) return g;
  for (let m = 1; m <= GATE_MERGE / 2; m++) for (const s of [1, -1]) {
    const a = Math.round((g + (s * m) / R) * 100) / 100;
    if (blocked(a)) continue;
    let ok = true;
    for (let k = 0; k < G.length && ok; k++) if (k !== i && Math.abs(angDiff(G[k], a)) < near) ok = false;
    if (ok) return a > Math.PI ? Math.round((a - 2 * Math.PI) * 100) / 100 : a;
  }
  return g;
}

/**
 * A street of the town plan that crosses a ring wall stops at its faces (one piece each side, keys `<key>@cut r<R>.0|2`;
 * a stub under 1 m is left out): streets make no gates, only the routes out to the works pass through them.
 */
function cutStreet(want, k, b, R) {
  const s = want.get(k), inA = Math.hypot(s.ax - b.x, s.az - b.z) < R;
  want.delete(k);
  const at = (r) => {           // where the piece meets the circle of radius r (the root nearest the crossing)
    const fx = s.ax - b.x, fz = s.az - b.z, dx = s.bx - s.ax, dz = s.bz - s.az;
    const A = dx * dx + dz * dz, B = 2 * (fx * dx + fz * dz), C = fx * fx + fz * fz - r * r, D = B * B - 4 * A * C;
    if (!(A > 0) || D < 0) return null;
    const q = Math.sqrt(D), t1 = (-B - q) / (2 * A), t2 = (-B + q) / (2 * A);
    const t = inA ? (t2 >= 0 && t2 <= 1 ? t2 : null) : (t1 >= 0 && t1 <= 1 ? t1 : null);
    return t === null ? null : { x: s.ax + dx * t, z: s.az + dz * t };
  };
  const pIn = at(R - faceOffset(b.type, -1)), pOut = at(R + faceOffset(b.type, 1));
  const tag = `${k}@cutr${R}.`, keep = (q, x0, z0, x1, z1) => { if (Math.hypot(x1 - x0, z1 - z0) >= 1) want.set(tag + q, { ...s, ax: x0, az: z0, bx: x1, bz: z1 }); };
  const A = inA ? pIn : pOut, B = inA ? pOut : pIn;
  if (A) keep('0', s.ax, s.az, A.x, A.z);
  if (B) keep('2', B.x, B.z, s.bx, s.bz);
}

/** Once a day: a few roads are improved toward what the age allows, those nearest the hearth first. */
export function improveRoads(sim, all) {
  const st = sim.state, civ = st.civ, c = civ.center, target = TARGET_TIER[civ.age];
  const cap = (r) => (r.alley ? Math.min(1, target) : Math.min(2, target + (r.main && civ.age >= 2 ? 1 : 0)));
  const todo = st.roads.filter((r) => r.k !== undefined && r.tier < cap(r));
  if (!todo.length) return;
  todo.sort((a, b) => Math.hypot(a.ax - c.x, a.az - c.z) - Math.hypot(b.ax - c.x, b.az - c.z) || a.id - b.id);
  const n = all ? todo.length : Math.min(todo.length, 5 + civ.age * 2);
  for (let i = 0; i < n; i++) todo[i].tier = all ? cap(todo[i]) : todo[i].tier + 1;
  sim.events.emit('roads:changed', {});
}

// ── boats ─────────────────────────────────────────────────────────────────────────────────────────────────────
const FLEET = { fisher_hut: ['fishing'], harbor: ['fishing', 'fishing', 'galley'], shipyard: ['trireme', 'trireme', 'galley'], sky_dock: ['skyship', 'skyship'] };
const SPEED = { raft: 2.4, fishing: 3.6, galley: 6, trireme: 8, skyship: 9 };

function dockPoint(sim, b) {
  const w = sim.state.world, sea = w.seaLevel;
  const fx = Math.sin(b.rot), fz = Math.cos(b.rot);
  for (let d = 6; d <= 70; d += 4) { const x = b.x + fx * d, z = b.z + fz * d; if (sea - heightAt(w, x, z) > 1.2) return { x, z }; }
  for (let d = 10; d <= 90; d += 10) for (let k = 0; k < 12; k++) { const a = k * 0.5236, x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d; if (sea - heightAt(w, x, z) > 1.2) return { x, z }; }
  return null;
}
function seaLine(w, ax, az, bx, bz, minDepth) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 18));
  for (let i = 1; i <= n; i++) { const t = i / n; if (w.seaLevel - heightAt(w, ax + (bx - ax) * t, az + (bz - az) * t) < minDepth) return false; }
  return true;
}
/** Create / retire boats so every working harbour, hut, yard and sky dock has its fleet. */
export function syncBoats(sim) {
  const st = sim.state, L = lists(sim), boats = st.boats, age = st.civ.age;
  let changed = false;
  const count = new Map();
  for (let i = boats.length - 1; i >= 0; i--) {
    const bt = boats[i];
    if (bt.civId !== 0 || bt.home === undefined) continue;
    const hb = buildingById(sim, bt.home);
    const sunk = bt.kind !== 'skyship' && st.world.seaLevel - heightAt(st.world, bt.x, bt.z) < 0.25;
    if (!hb || hb.status !== 'active' || hb.progress < 1 || !FLEET[hb.type] || sunk) { boats.splice(i, 1); changed = true; continue; }
    count.set(bt.home + ':' + bt.kind, (count.get(bt.home + ':' + bt.kind) || 0) + 1);
  }
  for (const type in FLEET) for (const b of L.byType.get(type) || []) {
    if (b.status !== 'active' || b.progress < 1 || b.civId !== 0) continue;
    const sky = type === 'sky_dock';
    let dock = null;
    const need = new Map();
    for (let k of FLEET[type]) { if (k === 'fishing' && age < 2) k = 'raft'; need.set(k, (need.get(k) || 0) + 1); }
    for (const [kind, n] of need) {
      let have = count.get(b.id + ':' + kind) || 0;
      while (have < n) {
        if (!sky && !dock) { dock = dockPoint(sim, b); if (!dock) break; }
        const x = sky ? b.x : dock.x + have * 3, z = sky ? b.z : dock.z + have * 2;
        boats.push({ id: newId(st), civId: 0, kind, x, z, y: sky ? b.y + 44 : st.world.seaLevel, heading: b.rot, speed: 0,
          home: b.id, ph: 0, tx: x, tz: z, until: st.time.t + sim.rng.range(2, 20), dx: x, dz: z, a: sim.rng.range(0, 6.283) });
        have++; changed = true;
      }
    }
  }
  if (changed) sim.events.emit('boats:changed', {});
}
function chooseVoyage(sim, bt) {
  const st = sim.state, w = st.world, rng = sim.rng;
  const long = bt.kind === 'galley' || bt.kind === 'trireme';
  if (!long) { // a fishing ground: a known shoal if the way is clear, else open water
    const shoals = nodesOfKind(sim, 'fish');
    for (let i = 0; i < 4 && shoals.length; i++) {
      const n = shoals[(rng.next() * shoals.length) | 0];
      if (Math.hypot(n.x - bt.x, n.z - bt.z) < 520 && seaLine(w, bt.x, bt.z, n.x, n.z, 1)) { bt.tx = n.x + rng.range(-12, 12); bt.tz = n.z + rng.range(-12, 12); return true; }
    }
  }
  for (let i = 0; i < 10; i++) {
    const a = rng.range(0, 6.283), d = long ? rng.range(420, 1100) : rng.range(110, 380);
    const x = bt.x + Math.cos(a) * d, z = bt.z + Math.sin(a) * d;
    if (Math.abs(x) > WORLD.HALF - 60 || Math.abs(z) > WORLD.HALF - 60) continue;
    if (seaLine(w, bt.x, bt.z, x, z, long ? 2 : 1)) { bt.tx = x; bt.tz = z; return true; }
  }
  return false;
}
export function stepBoats(sim, dt) {
  const st = sim.state, boats = st.boats;
  if (!boats.length) return;
  const t = st.time.t, ph = st.time.dayPhase, sea = st.world.seaLevel, c = st.civ.center;
  const storm = st.weather.kind === 'storm';
  for (let i = 0; i < boats.length; i++) {
    const bt = boats[i];
    if (bt.civId !== 0 || bt.home === undefined) continue;
    if (bt.kind === 'skyship') { // a slow circuit high over the capital
      bt.a += dt * 0.035 * (i & 1 ? 1 : -1);
      const r = 190 + (i % 3) * 45;
      const x = c.x + Math.cos(bt.a) * r, z = c.z + Math.sin(bt.a) * r;
      bt.heading = Math.atan2(x - bt.x, z - bt.z); bt.speed = Math.hypot(x - bt.x, z - bt.z) / Math.max(dt, 1e-3);
      bt.x = x; bt.z = z; bt.y = Math.max(heightAt(st.world, c.x, c.z), sea) + 95 + Math.sin(bt.a * 3 + i) * 8;
      continue;
    }
    bt.y = sea;
    if (bt.ph === 0 || bt.ph === 2) {
      bt.speed = 0;
      if (bt.ph === 2) bt.heading += dt * 0.05;
      if (t < bt.until) continue;
      if (bt.ph === 0) {
        if (ph < 0.26 || ph > 0.66 || storm || !chooseVoyage(sim, bt)) { bt.until = t + 8; continue; }
        bt.ph = 1;
      } else { bt.ph = 3; bt.tx = bt.dx; bt.tz = bt.dz; }
      continue;
    }
    const dx = bt.tx - bt.x, dz = bt.tz - bt.z, d = Math.hypot(dx, dz);
    const sp = (SPEED[bt.kind] || 3) * bonusOf(st, 'travel') * (storm ? 0.6 : 1);
    if (d <= sp * dt + 1) {
      bt.x = bt.tx; bt.z = bt.tz;
      if (bt.ph === 1) { bt.ph = 2; bt.until = t + sim.rng.range(14, 30); }
      else {
        bt.ph = 0; bt.until = t + sim.rng.range(8, 22); bt.speed = 0;
        const hb = buildingById(sim, bt.home);
        if (hb) bt.heading = hb.rot + Math.PI;
        if (bt.kind === 'galley' || bt.kind === 'trireme') { // a trading voyage come home
          const res = st.civ.res; let low = 'food';
          for (const k of ['wood', 'stone', 'metal']) if (res[k] < res[low]) low = k;
          addResource(sim, low, bt.kind === 'trireme' ? 9 : 5); addResource(sim, 'knowledge', 0.6);
        } else { st.civ.res.food += 1.6 * bonusOf(st, 'fish'); ctxOf(sim).prodAcc.food += 1.6 * bonusOf(st, 'fish'); }
      }
      continue;
    }
    bt.x += (dx / d) * sp * dt; bt.z += (dz / d) * sp * dt;
    bt.heading = Math.atan2(dx, dz); bt.speed = sp;
  }
}

// ── roads the god ordained ─────────────────────────────────────────────────────────────────────────────────────
/** Metres of road in one laid stretch. */
export const ROAD_STRETCH = 16;
/** What one stretch of an ordained road costs the city: trodden earth and brush in the Age of Stone, then fieldstone. */
export const roadStretchCost = (age) => (age === 0 ? { wood: 1 } : { stone: 2 });
/** The road plans the god has drawn and the city has not finished (none while the god leaves them be). */
export function roadPlans(st) { const w = st.civ.will; return w && !w.leave && Array.isArray(w.roads) ? w.roads : NONE; }
const NONE = [];
/** Where the builders of a road plan work: the end of what is laid so far. */
export function roadHead(plan) {
  const f = Math.min(1, (plan.done + ROAD_STRETCH * 0.5) / Math.max(1, plan.len));
  return { x: plan.ax + (plan.bx - plan.ax) * f, z: plan.az + (plan.bz - plan.az) * f };
}
/**
 * Labour on an ordained road (metres of work). Each finished stretch is paid for from the stores and joins state.roads;
 * a stretch the stores cannot pay for waits (plan.wait names what is missing).
 */
export function paveLabour(sim, planId, metres) {
  const st = sim.state, w = st.civ.will;
  if (!w || !Array.isArray(w.roads)) return;
  const i = w.roads.findIndex((r) => r.id === planId);
  if (i < 0) return;
  const plan = w.roads[i], res = st.civ.res;
  plan.work = (Number.isFinite(plan.work) ? plan.work : 0) + Math.max(0, metres);
  let laid = false;
  while (plan.work >= ROAD_STRETCH * 0.5 && plan.done < plan.len - 1e-6) {
    const cost = roadStretchCost(st.civ.age);
    let short = null;
    for (const k in cost) if (!(res[k] >= cost[k])) short = k;
    plan.wait = short;
    if (short) { plan.work = Math.min(plan.work, ROAD_STRETCH); break; }
    for (const k in cost) res[k] -= cost[k];
    const t0 = plan.done / plan.len, t1 = Math.min(1, (plan.done + ROAD_STRETCH) / plan.len);
    st.roads.push({ id: newId(st), ax: plan.ax + (plan.bx - plan.ax) * t0, az: plan.az + (plan.bz - plan.az) * t0, bx: plan.ax + (plan.bx - plan.ax) * t1, bz: plan.az + (plan.bz - plan.az) * t1, tier: plan.tier, main: 0, g: 1 });
    (plan.ids || (plan.ids = [])).push(st.roads[st.roads.length - 1].id);
    plan.done = Math.min(plan.len, plan.done + ROAD_STRETCH);
    plan.work -= ROAD_STRETCH * 0.5;
    laid = true;
  }
  if (laid) sim.events.emit('roads:changed', {});
  if (plan.done >= plan.len - 1e-6) {
    w.roads.splice(i, 1);
    sim.events.emit('road:laid', { plan, ids: plan.ids || [], len: plan.len, raise: false });
    logEvent(sim, `The road the god drew across ${st.civ.name || 'the land'} is finished: ${Math.round(plan.len)} paces of ${plan.tier >= 2 ? 'paving' : plan.tier >= 1 ? 'packed cart road' : 'trodden path'}.`, 'good', plan.bx, plan.bz);
  }
}
