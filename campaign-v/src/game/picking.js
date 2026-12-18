// PICKING — find the entity under the cursor / near a point. Owner: ui-core (controller).
// Entities are treated as upright capsules (base position, height, radius) tested against the pick ray, so tall
// things can be clicked anywhere on their body, not only at their feet. Ring walls and linear structures are
// tested on the ground instead. No allocation beyond the returned {kind, id}.
//
//   pickEntity(state, ray, hit, opts)  → {kind, id} | null       people, creatures, animals, buildings, rival towns
//   pickTree(state, ray, hit)          → tree | null             the tree whose trunk or crown the ray passes through
//   pickNode(state, hit)               → node | null             the resource outcrop under the ground hit
//   pickAt(state, ray, hit, opts)      → {kind, id, x, y, z} | null   whatever is under the cursor, in this order:
//                                        an entity, a tree, a resource node, else the ground ('ground') or the sea ('sea')
import { heightAt } from '../sim/world.js';
import { BUILDING_BY_ID } from '../sim/data/buildings.js';
import { CREATURE_BY_ID, FAUNA_BY_ID } from '../sim/data/creatures.js';

/** Order in which kinds win a click when several are under the cursor. */
export const PICK_ORDER = ['creature', 'person', 'fauna', 'building', 'rival'];

/** Distance between the ray (o + t·d, t ≥ 0) and the vertical segment from (x, y0, z) to (x, y1, z); also the ray parameter. */
function rayToUpright(o, d, x, y0, y1, z, out) {
  // closest points between two lines: P(t) = o + t d and Q(s) = (x, y0, z) + s (0, 1, 0), s clamped to [0, h]
  const wx = o.x - x, wy = o.y - y0, wz = o.z - z;
  const b = d.y, dd = wx * d.x + wy * d.y + wz * d.z, e = wy;
  const den = 1 - b * b;
  let t = den > 1e-6 ? (b * e - dd) / den : 0;
  if (t < 0) t = 0;
  let s = wy + t * d.y;
  const h = y1 - y0;
  if (s < 0) s = 0; else if (s > h) s = h;
  // re-solve t for the clamped s
  t = -(wx * d.x + (wy - s) * d.y + wz * d.z);
  if (t < 0) t = 0;
  const px = wx + t * d.x, py = wy + t * d.y - s, pz = wz + t * d.z;
  out.dist = Math.sqrt(px * px + py * py + pz * pz);
  out.t = t;
}
const tmp = { dist: 0, t: 0 };

function segDist(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz;
  let t = l2 > 0 ? ((px - ax) * vx + (pz - az) * vz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - ax - vx * t, pz - az - vz * t);
}

/** Capsule (base y, height, radius) used for picking each kind of entity. Writes into `cap`; returns false to skip. */
function capsule(kind, e, world, cap) {
  switch (kind) {
    case 'creature': {
      if (!e.alive) return false;
      const def = CREATURE_BY_ID[e.type];
      const h = (def ? def.height : 3) * (e.scale || 1);
      cap.y = Number.isFinite(e.y) ? e.y : heightAt(world, e.x, e.z); cap.h = h; cap.r = Math.max(1.2, h * 0.45);
      return true;
    }
    case 'person':
      if (!e.alive && e.anim !== 'dead') return false;
      cap.y = heightAt(world, e.x, e.z); cap.h = 1.8; cap.r = 0.9;
      return true;
    case 'fauna': {
      if (!e.alive) return false;
      const def = FAUNA_BY_ID[e.type];
      cap.y = Number.isFinite(e.y) ? e.y : heightAt(world, e.x, e.z); cap.h = def ? def.height : 1; cap.r = Math.max(0.9, (def ? def.height : 1) * 0.8);
      return true;
    }
    case 'building': {
      const def = BUILDING_BY_ID[e.type];
      if (!def || def.shape === 'ring' || def.shape === 'linear') return false;
      cap.y = Number.isFinite(e.y) ? e.y : heightAt(world, e.x, e.z); cap.h = Math.max(2, def.h || 4);
      cap.r = Math.max(2.5, Math.max(def.w || 6, def.d || 6) * 0.5);
      return true;
    }
    case 'rival':
      if (e.alive === false) return false;
      cap.y = heightAt(world, e.x, e.z); cap.h = 30; cap.r = 55;
      return true;
    default: return false;
  }
}
const cap = { y: 0, h: 0, r: 0 };

function listOf(state, kind) {
  switch (kind) {
    case 'creature': return state.creatures;
    case 'person': return state.people;
    case 'fauna': return state.fauna;
    case 'building': return state.buildings;
    case 'rival': return state.rivals;
    default: return null;
  }
}

/**
 * The entity under a pick ray. ray: {origin, dir} (unit dir) or null; hit: ground hit {x,y,z} or null.
 * opts: {kinds?: string[] (default PICK_ORDER), filter?: (kind, e) => bool}. → {kind, id} | null
 * The first kind (in order) with a hit wins; within a kind the hit nearest the camera wins.
 */
export function pickEntity(state, ray, hit, opts = {}) {
  if (!state) return null;
  const kinds = opts.kinds || PICK_ORDER;
  const world = state.world;
  for (const kind of kinds) {
    const list = listOf(state, kind);
    if (!list || !list.length) continue;
    let best = null, bestScore = Infinity;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e || !Number.isFinite(e.x) || !Number.isFinite(e.z)) continue;
      if (opts.filter && !opts.filter(kind, e)) continue;
      if (kind === 'building' && hit) {
        // walls and roads-like structures: click near their line on the ground
        const def = BUILDING_BY_ID[e.type];
        if (def && def.shape === 'ring') { const d = Math.abs(Math.hypot(hit.x - e.x, hit.z - e.z) - ((e.data && e.data.radius) || 0)); if (d < 7 && d + 1000 < bestScore) { bestScore = d + 1000; best = e; } continue; }
        if (def && def.shape === 'linear') { const d = segDist(hit.x, hit.z, e.x, e.z, (e.data && e.data.x2) ?? e.x, (e.data && e.data.z2) ?? e.z); if (d < 7 && d + 1000 < bestScore) { bestScore = d + 1000; best = e; } continue; }
      }
      if (!capsule(kind, e, world, cap)) continue;
      if (ray) {
        rayToUpright(ray.origin, ray.dir, e.x, cap.y, cap.y + cap.h, e.z, tmp);
        // small things stay clickable from far away: allow ~1.2% of the viewing distance as slack
        const slack = kind === 'building' || kind === 'rival' ? 0 : tmp.t * 0.012;
        if (tmp.dist > cap.r + slack) continue;
        // behind the terrain? (the ground hit is nearer than the entity by more than its own size)
        if (hit && Number.isFinite(hit.dist) && tmp.t > hit.dist + cap.r * 2 + cap.h + 6) continue;
        // a ray that really passes through the body beats one that only comes near it (the slack);
        // among true hits the one nearest the camera wins, among near misses the one nearest the ray
        const score = tmp.dist <= cap.r ? tmp.t : 1e7 + (tmp.dist - cap.r);
        if (score < bestScore) { bestScore = score; best = e; }
      } else if (hit) {
        const d = Math.hypot(hit.x - e.x, hit.z - e.z);
        if (d <= cap.r + 2.5 && d < bestScore) { bestScore = d; best = e; }
      }
    }
    if (best) return { kind, id: best.id };
  }
  return null;
}

// Trunk height and crown radius at scale 1, per kind (the same figures the tree models are built to).
const TREE_DIMS = { oak: [10.5, 6.5], pine: [15.5, 5.5], olive: [6.2, 4.2], cypress: [14, 2.6], palm: [9.5, 3.6], crystal: [11, 3.2] };
const TREE_DEFAULT = [9, 4];

/**
 * The tree under the pick ray: its trunk-and-crown is treated as an upright capsule. Trees standing far from the
 * ray's path over the ground are skipped before any height lookup, so this stays cheap with tens of thousands.
 * Without a ray, the nearest tree within reach of the ground hit is returned.
 */
export function pickTree(state, ray, hit) {
  const world = state && state.world, trees = world && world.trees;
  if (!trees || !trees.length) return null;
  let best = null, bestScore = Infinity;
  if (ray) {
    const o = ray.origin, d = ray.dir;
    const hl = Math.hypot(d.x, d.z);
    // how far along the ground the ray can matter: to the ground hit (plus a crown's width), or a long way if it meets none
    const reach = hit && Number.isFinite(hit.dist) ? hit.dist * hl + 12 : 6000;
    const ux = hl > 1e-6 ? d.x / hl : 0, uz = hl > 1e-6 ? d.z / hl : 0;
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      if (!t || t.state === 3) continue;                           // stumps and cleared ground are not trees any more
      const dim = TREE_DIMS[t.kind] || TREE_DEFAULT, sc = t.scale > 0 ? t.scale : 1;
      const r = dim[1] * sc * 0.62;
      const rx = t.x - o.x, rz = t.z - o.z;
      const along = rx * ux + rz * uz;
      if (along < -r || along > reach + r) continue;
      const off = Math.abs(rx * uz - rz * ux);
      if (hl > 1e-6 ? off > r : Math.hypot(rx, rz) > r) continue;
      const y0 = heightAt(world, t.x, t.z), h = dim[0] * sc;
      rayToUpright(o, d, t.x, y0, y0 + h, t.z, tmp);
      if (tmp.dist > r) continue;
      if (hit && Number.isFinite(hit.dist) && tmp.t > hit.dist + r + 2) continue; // hidden behind a hill
      if (tmp.t < bestScore) { bestScore = tmp.t; best = t; }
    }
    return best;
  }
  if (!hit) return null;
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    if (!t || t.state === 3) continue;
    const dim = TREE_DIMS[t.kind] || TREE_DEFAULT;
    const dd = Math.hypot(t.x - hit.x, t.z - hit.z);
    if (dd <= dim[1] * (t.scale > 0 ? t.scale : 1) * 0.5 && dd < bestScore) { bestScore = dd; best = t; }
  }
  return best;
}

/** The resource node (stone, ore, marble, crystal outcrop …) whose footprint contains the ground hit. */
export function pickNode(state, hit) {
  const nodes = state && state.world && state.world.nodes;
  if (!nodes || !hit) return null;
  let best = null, bestD = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!n || !(n.amount > 0)) continue;
    const dd = Math.hypot(n.x - hit.x, n.z - hit.z);
    if (dd <= Math.max(3, n.r || 0) && dd < bestD) { bestD = dd; best = n; }
  }
  return best;
}

/**
 * Whatever is under the cursor. → {kind, id, x, y, z} | null, kind one of PICK_ORDER, 'tree', 'node', 'ground', 'sea'.
 * Entities win over scenery (a mortal under a canopy stays clickable). opts are passed to pickEntity.
 */
export function pickAt(state, ray, hit, opts) {
  if (!state) return null;
  const ent = pickEntity(state, ray, hit, opts);
  if (ent) {
    const list = listOf(state, ent.kind);
    let e = null;
    for (let i = 0; i < list.length; i++) if (list[i] && list[i].id === ent.id) { e = list[i]; break; }
    const y = e && Number.isFinite(e.y) ? e.y : (e ? heightAt(state.world, e.x, e.z) : 0);
    return { kind: ent.kind, id: ent.id, x: e ? e.x : 0, y, z: e ? e.z : 0 };
  }
  const tree = pickTree(state, ray, hit);
  if (tree) return { kind: 'tree', id: tree.id, x: tree.x, y: heightAt(state.world, tree.x, tree.z), z: tree.z };
  const node = pickNode(state, hit);
  if (node) return { kind: 'node', id: node.id, x: node.x, y: heightAt(state.world, node.x, node.z), z: node.z };
  if (!hit) return null;
  return { kind: hit.water ? 'sea' : 'ground', id: null, x: hit.x, y: Number.isFinite(hit.y) ? hit.y : 0, z: hit.z };
}

/** Nearest entity of the given kinds within `radius` metres of (x, z) on the ground. → {kind, id} | null */
export function nearestEntity(state, x, z, radius, kinds, filter) {
  if (!state) return null;
  let best = null, bestD = radius;
  for (const kind of kinds || PICK_ORDER) {
    const list = listOf(state, kind);
    if (!list) continue;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e || e.alive === false || !Number.isFinite(e.x)) continue;
      if (filter && !filter(kind, e)) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < bestD) { bestD = d; best = { kind, id: e.id }; }
    }
    if (best) return best; // earlier kinds take precedence
  }
  return best;
}

/** Resolve {kind, id} to the live state object (or null if it no longer exists). */
export function resolveEntity(game, sel) {
  if (!sel || !game.state) return null;
  const api = game.sim && game.sim.api;
  if (api && api.getById) { try { const e = api.getById(sel.kind, sel.id); if (e) return e; } catch { /* fall through to a scan */ } }
  const list = listOf(game.state, sel.kind);
  if (!list) return null;
  for (let i = 0; i < list.length; i++) if (list[i] && list[i].id === sel.id) return list[i];
  return null;
}

/** Is this entity an enemy of the player's civilization? (uses the sim's own judgement when available) */
export function isHostile(game, kind, e) {
  const api = game.sim && game.sim.api;
  if (api && api.isHostileToCiv) { try { return !!api.isHostileToCiv(e); } catch { /* fall back */ } }
  if (kind === 'creature') return e.owner !== 'god' && (e.stance === 'ravage' || e.owner === 'titan' || e.owner === 'rival');
  if (kind === 'person') return e.civId > 0;
  if (kind === 'fauna') { const def = FAUNA_BY_ID[e.type]; return !!(def && def.predator); }
  if (kind === 'rival') return e.relation === 'war';
  return false;
}
