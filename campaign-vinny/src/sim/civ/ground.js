// Civ core · ground that gives way under the city's long works: roads and the shaped buildings (ring walls, the
// aqueduct), which stand on many points of ground at once. Ordinary buildings ride the ground themselves
// (buildings.js onHeightChanged: a heave of more than a few metres topples them).
//
// The god's hand on the land (divine/env.js E.sculpt) asks for a snapshot of the ground under these works before it
// moves the land and settles them after it, inside the same synchronous call (nothing here outlives one stroke, so
// a save never sees it):
//   groundSnapshot(sim, x, z, r) → snapshot | null
//   groundSettle(sim, snap) → {roads: number removed, walls: Building[] whose ground sank under them (not yet ruined)}
// What a stroke lowers is added up on the work itself (road.sunk, b.data.sunk, metres; saved), so a pit dug a little
// at a time breaks a road as surely as a chasm that opens at once. A road whose ground sank ROAD_SINK metres is taken
// up (an ordinary street is not laid again over that ground until it returns near its old height:
// civ.flags.sunkRoads {key: height}); a route out to an outlying work is dropped whole and found again round the
// pit. A wall whose line sank WALL_SINK metres anywhere is handed back to be ruined by the caller (who credits it).
// PURE JS.
import { heightAt } from '../world.js';
import { ctxOf, defOf } from './ctx.js';

export const ROAD_SINK = 3, WALL_SINK = 4;
/** Ground this close to a sunk road's old height again lets the street be laid anew. */
export const ROAD_RESEAT = 2;
const STEP = 6;   // metres between sample points along a road or a wall

/** Sample points (x, z) of a road segment: both ends and every STEP metres between. */
function roadPoints(r) {
  const len = Math.hypot(r.bx - r.ax, r.bz - r.az), n = Math.max(1, Math.ceil(len / STEP)), out = [];
  for (let i = 0; i <= n; i++) { const t = i / n; out.push(r.ax + (r.bx - r.ax) * t, r.az + (r.bz - r.az) * t); }
  return out;
}
/** Sample points of a shaped building's line that lie inside the circle (x, z, r). */
function wallPoints(b, def, x, z, r) {
  const out = [];
  if (def.shape === 'ring') {
    const R = b.data.radius || 0;
    if (!(R > 0)) return out;
    const d = Math.hypot(b.x - x, b.z - z);
    if (d > R + r || d < R - r) return out;            // the circle does not reach the ring's line
    const n = Math.max(12, Math.ceil((2 * Math.PI * R) / STEP));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, px = b.x + Math.cos(a) * R, pz = b.z + Math.sin(a) * R;
      if ((px - x) * (px - x) + (pz - z) * (pz - z) <= r * r) out.push(px, pz);
    }
  } else if (def.shape === 'linear') {
    const x2 = b.data.x2, z2 = b.data.z2;
    if (!Number.isFinite(x2) || !Number.isFinite(z2)) return out;
    const pts = roadPoints({ ax: b.x, az: b.z, bx: x2, bz: z2 });
    for (let i = 0; i < pts.length; i += 2) if ((pts[i] - x) ** 2 + (pts[i + 1] - z) ** 2 <= r * r) out.push(pts[i], pts[i + 1]);
  }
  return out;
}
function segNear(r, x, z, rad) {
  const dx = r.bx - r.ax, dz = r.bz - r.az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - r.ax) * dx + (z - r.az) * dz) / l2)) : 0;
  const px = r.ax + dx * t - x, pz = r.az + dz * t - z;
  return px * px + pz * pz <= rad * rad;
}

/** The ground under every road and wall line the circle reaches, before the land moves. */
export function groundSnapshot(sim, x, z, r) {
  const st = sim.state;
  if (!st || !(r > 0)) return null;
  const w = st.world, roads = [], walls = [];
  for (const rd of st.roads) {
    if (!segNear(rd, x, z, r)) continue;
    const pts = roadPoints(rd), hs = new Float64Array(pts.length / 2);
    for (let i = 0; i < hs.length; i++) hs[i] = heightAt(w, pts[i * 2], pts[i * 2 + 1]);
    roads.push({ rd, pts, hs });
  }
  for (const b of st.buildings) {
    const def = defOf(b);
    if (!def.shape || b.status === 'ruin') continue;
    const pts = wallPoints(b, def, x, z, r);
    if (!pts.length) continue;
    const hs = new Float64Array(pts.length / 2);
    for (let i = 0; i < hs.length; i++) hs[i] = heightAt(w, pts[i * 2], pts[i * 2 + 1]);
    walls.push({ b, pts, hs });
  }
  return roads.length || walls.length ? { x, z, r, roads, walls } : null;
}

/** After the land moved: take up the roads and hand back the walls whose ground sank from under them. */
export function groundSettle(sim, snap) {
  const out = { roads: 0, walls: [] };
  const st = sim.state;
  if (!st || !snap) return out;
  const w = st.world, ctx = ctxOf(sim);
  const sank = (pts, hs) => {
    let most = 0;
    for (let i = 0; i < hs.length; i++) { const d = hs[i] - heightAt(w, pts[i * 2], pts[i * 2 + 1]); if (d > most) most = d; }
    return most;
  };
  const gone = new Set(), routesGone = new Set();
  for (const s of snap.roads) {
    const rd = s.rd, d = sank(s.pts, s.hs);
    if (!(d > 0.05)) continue;
    rd.sunk = (Number.isFinite(rd.sunk) ? rd.sunk : 0) + d;
    if (rd.sunk < ROAD_SINK) continue;
    gone.add(rd);
    const key = typeof rd.k === 'string' ? rd.k : null;
    if (key && key[0] === 'r') routesGone.add(key.slice(1, key.indexOf(':')));   // a route out: found again whole
    else if (key) {
      // an ordinary street piece: not laid again until its ground comes back near where it was
      const F = st.civ.flags, mid = s.hs[Math.floor(s.hs.length / 2)];
      (F.sunkRoads || (F.sunkRoads = {}))[key] = Math.round(mid * 100) / 100;
    }
  }
  if (routesGone.size) for (const rd of st.roads) if (typeof rd.k === 'string' && rd.k[0] === 'r' && routesGone.has(rd.k.slice(1, rd.k.indexOf(':')))) gone.add(rd);
  if (gone.size) {
    for (let i = st.roads.length - 1; i >= 0; i--) if (gone.has(st.roads[i])) st.roads.splice(i, 1);
    if (ctx.routes) for (const id of routesGone) ctx.routes.delete(Number(id));
    ctx.roadsDirty = true; ctx.walkDirty = true;
    out.roads = gone.size;
    sim.events.emit('roads:changed', {});
  }
  for (const s of snap.walls) {
    const b = s.b, d = sank(s.pts, s.hs);
    if (!(d > 0.05) || b.status === 'ruin') continue;
    b.data.sunk = (Number.isFinite(b.data.sunk) ? b.data.sunk : 0) + d;
    if (b.data.sunk >= WALL_SINK) out.walls.push(b);
  }
  return out;
}

/** May the street piece `key` (midpoint x, z) be laid? Not while its ground lies far below where it sank from. */
export function streetMayLay(st, key, x, z) {
  const F = st.civ.flags, S = F.sunkRoads;
  if (!S || !(key in S)) return true;
  if (Math.abs(heightAt(st.world, x, z) - S[key]) <= ROAD_RESEAT) { delete S[key]; if (!Object.keys(S).length) delete F.sunkRoads; return true; }
  return false;
}
/** Forget sunk street pieces the town no longer wants at all (the plan moved on). */
export function pruneSunk(st, want) {
  const F = st.civ.flags, S = F.sunkRoads;
  if (!S) return;
  for (const k in S) if (!want.has(k)) delete S[k];
  if (!Object.keys(S).length) delete F.sunkRoads;
}
