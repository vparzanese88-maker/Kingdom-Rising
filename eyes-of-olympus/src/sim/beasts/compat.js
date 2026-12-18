// BEASTS — the ONE place where creatures and animal forms reach into other owners' territory.
//
// Every operation calls the documented cross-module function on `sim.api` (ARCHITECTURE 9.2) when its owner has attached
// it, and otherwise performs the smallest schema-true mutation of the state with the same meaning, so creatures and forms
// work standalone (unit tests, half-built neighbours) and inside the full simulation alike. The api is looked up at CALL
// time. Nothing here throws on a missing neighbour.
//
// Events emitted by the fallbacks only (the real owners emit their own): 'person:died', 'building:changed',
// 'hazard:added', 'log'. Events emitted here in every case: 'world:treesChanged' (direct tree edits),
// 'world:fertilityChanged' {x0,z0,x1,z1} (soil enriched or blighted by a creature / form), 'boat:sunk' {boat}.
// PURE JS. Deterministic (sim.rng only).
import { heightAt, WORLD } from '../world.js';
import { newId } from '../state.js';
import { BUILDING_BY_ID } from '../data/buildings.js';
import { FAUNA_BY_ID } from '../data/creatures.js';
import { clamp, fin, EDGE } from './util.js';

// ── geometry of buildings (ring walls and linear spans are not points) ─────────────────────────────────────────────
/** Half-extent of a box building (m). */
export function buildingRadius(b) {
  const def = BUILDING_BY_ID[b.type];
  return def ? Math.max(2, Math.max(def.w, def.d) * 0.5) : 4;
}
export const isRing = (b) => { const def = BUILDING_BY_ID[b.type]; return !!(def && def.shape === 'ring'); };
const isLinear = (b) => { const def = BUILDING_BY_ID[b.type]; return !!(def && def.shape === 'linear' && b.data && Number.isFinite(b.data.x2) && Number.isFinite(b.data.z2)); };

/** Nearest point of the building's footprint to (x,z), written into out {x,z}. */
export function buildingPoint(b, x, z, out) {
  if (isRing(b)) {
    const r = fin(b.data && b.data.radius, 0);
    let dx = x - b.x, dz = z - b.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-3) { dx = 0; dz = 1; } else { dx /= d; dz /= d; }
    out.x = b.x + dx * r; out.z = b.z + dz * r;
  } else if (isLinear(b)) {
    const ax = b.x, az = b.z, bx = b.data.x2, bz = b.data.z2;
    const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz;
    const t = l2 > 1e-6 ? clamp(((x - ax) * vx + (z - az) * vz) / l2, 0, 1) : 0;
    out.x = ax + vx * t; out.z = az + vz * t;
  } else { out.x = b.x; out.z = b.z; }
  return out;
}
const BP = { x: 0, z: 0 };
/** Distance from (x,z) to the building's footprint (0 when touching it). */
export function buildingDist(b, x, z) {
  buildingPoint(b, x, z, BP);
  const d = Math.hypot(x - BP.x, z - BP.z);
  return isRing(b) || isLinear(b) ? Math.max(0, d - 2) : Math.max(0, d - buildingRadius(b));
}

// ── mortals ────────────────────────────────────────────────────────────────────────────────────────────────────────
function killPerson(sim, p, cause, byGod) {
  if (!p || !p.alive) return;
  if (sim.api.killPerson) { sim.api.killPerson(p, cause, { byGod: !!byGod }); return; }
  const st = sim.state;
  p.alive = false; p.health = 0; p.anim = 'dead'; p.speed = 0; p.burning = 0; p.urge = null; p.carry = null;
  p.deadT = st.time.t; p.cause = cause;
  if (p.civId === 0) st.civ.stats.deaths = fin(st.civ.stats.deaths) + 1;
  sim.events.emit('person:died', { p, cause, byGod: !!byGod });
}
export function damagePerson(sim, p, amount, cause, byGod) {
  if (!p || !p.alive || !(amount > 0)) return;
  if (sim.api.damagePerson) { sim.api.damagePerson(p, amount, cause, { byGod: !!byGod }); return; }
  p.health = fin(p.health, 100) - amount;
  if (p.health <= 0) killPerson(sim, p, cause, byGod);
}
export function healPerson(sim, p, amount) {
  if (!p || !p.alive) return;
  if (sim.api.healPerson) { sim.api.healPerson(p, amount); return; }
  p.health = clamp(fin(p.health, 100) + amount, 0, 100);
}
export function transformPerson(sim, p, shape) {
  if (!p || !p.alive) return;
  if (sim.api.transformPerson) { sim.api.transformPerson(p, shape || null); return; }
  p.shape = shape || null; p.speed = 0; p.urge = null; p.carry = null; p.anim = 'idle';
  p.task = shape === 'stone' ? 'turned to stone' : shape === 'tree' ? 'rooted as a tree' : shape === 'beast' ? 'running as a beast' : 'restored';
}
export function infectPerson(sim, p, severity) {
  if (!p || !p.alive) return;
  if (sim.api.infectPerson) { sim.api.infectPerson(p, severity); return; }
  p.sick = Math.max(fin(p.sick), fin(severity, 1));
}
export function curePerson(sim, p) {
  if (!p) return;
  if (sim.api.curePerson) { sim.api.curePerson(p); return; }
  p.sick = 0;
}
/** Give a mortal an overriding impulse (see Person.urge) unless a longer one is already running. */
export function setUrge(sim, p, kind, seconds, x, z) {
  if (!p || !p.alive || p.shape) return;
  const until = sim.state.time.t + seconds;
  if (p.urge && p.urge.kind === kind && p.urge.until >= until) return;
  p.urge = x === undefined ? { kind, until } : { kind, until, x, z };
}
/**
 * The pull on hearts of something the god just DID in a beast's skin. Every such act also announces a 'deed', and where
 * the living world is present it moves faith and fear from that deed (witnesses, hearsay, the god's reputation) — so
 * nothing is applied here and no deed is felt twice. Standing alone, the hearts are moved directly.
 */
export function sway(sim, area, dFaith, dFear) {
  if (sim.api.adjustFaith) return;
  adjustFaith(sim, area, dFaith, dFear);
}
/** area {x,z,r} or null for everyone; people of civ 0. */
export function adjustFaith(sim, area, dFaith, dFear) {
  if (sim.api.adjustFaith) { sim.api.adjustFaith(area, dFaith, dFear); return; }
  const P = sim.state.people, r2 = area ? area.r * area.r : 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (!p.alive || p.civId !== 0) continue;
    if (area) { const dx = p.x - area.x, dz = p.z - area.z; if (dx * dx + dz * dz > r2) continue; }
    p.faith = clamp(fin(p.faith) + fin(dFaith), 0, 100); p.fear = clamp(fin(p.fear) + fin(dFear), 0, 100);
  }
}
/** Raiders and enemy soldiers (people of another civ who mean harm to civ 0). */
export function isHostilePerson(sim, p) {
  if (!p || !p.alive) return false;
  if (sim.api.isHostileToCiv) return !!sim.api.isHostileToCiv(p);
  return p.civId !== 0 && (p.role === 'raider' || p.role === 'soldier');
}
/** Call fn(p) for every LIVING mortal within r. No allocation. Returns how many were visited. */
export function forPeople(state, x, z, r, fn) {
  const P = state.people, r2 = r * r;
  let n = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (!p.alive) continue;
    const dx = p.x - x, dz = p.z - z;
    if (dx * dx + dz * dz <= r2) { n++; fn(p); }
  }
  return n;
}
/** Number of living mortals of the player's civilization within r (transformed ones do not count as witnesses). */
export function countCitizens(state, x, z, r) {
  const P = state.people, r2 = r * r;
  let n = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (!p.alive || p.civId !== 0 || p.shape) continue;
    const dx = p.x - x, dz = p.z - z;
    if (dx * dx + dz * dz <= r2) n++;
  }
  return n;
}

// ── buildings ──────────────────────────────────────────────────────────────────────────────────────────────────────
export function damageBuilding(sim, b, amount, cause, byGod) {
  if (!b || b.status === 'ruin' || !(amount > 0)) return;
  if (sim.api.damageBuilding) { sim.api.damageBuilding(b, amount, cause, { byGod: !!byGod }); return; }
  b.hp = fin(b.hp) - amount;
  if (b.hp <= 0) { b.hp = 0; b.status = 'ruin'; b.fire = 0; sim.events.emit('building:changed', { b }); }
}
export function igniteBuilding(sim, b, intensity) {
  if (!b || b.status === 'ruin') return;
  if (sim.api.igniteBuilding) { sim.api.igniteBuilding(b, intensity); return; }
  const was = b.status;
  b.status = 'burning'; b.fire = clamp(Math.max(fin(b.fire), fin(intensity, 0.5)), 0, 1);
  if (was !== 'burning') sim.events.emit('building:changed', { b });
}
export function completeBuilding(sim, b) {
  if (!b) return;
  if (sim.api.completeBuilding) { sim.api.completeBuilding(b); return; }
  b.progress = 1; b.hp = fin(b.maxHp, b.hp); if (b.status === 'site') b.status = 'active';
  sim.events.emit('building:changed', { b });
}
/** Call fn(b, dist) for every standing building whose FOOTPRINT comes within r of (x,z). No allocation. */
export function forBuildings(state, x, z, r, fn) {
  const B = state.buildings;
  for (let i = 0; i < B.length; i++) {
    const b = B[i];
    if (b.status === 'ruin' || b.type === 'ruin') continue;
    const d = buildingDist(b, x, z);
    if (d <= r) fn(b, d);
  }
}
export function addResource(sim, kind, amount) {
  if (sim.api.addResource) return fin(sim.api.addResource(kind, amount));
  const res = sim.state.civ.res;
  if (!(kind in res)) return 0;
  res[kind] = Math.max(0, fin(res[kind]) + fin(amount));
  return res[kind];
}

// ── trees and soil ─────────────────────────────────────────────────────────────────────────────────────────────────
export function treesInRadius(sim, x, z, r) {
  if (sim.api.treesInRadius) { const l = sim.api.treesInRadius(x, z, r); return Array.isArray(l) ? l : []; }
  const out = [], T = sim.state.world.trees, r2 = r * r;
  for (let i = 0; i < T.length; i++) { const t = T[i], dx = t.x - x, dz = t.z - z; if (dx * dx + dz * dz <= r2) out.push(t); }
  return out;
}
function treesChanged(sim) { sim.state.world.treeVersion++; sim.events.emit('world:treesChanged', {}); }
export function igniteTree(sim, t) {
  if (!t || t.state !== 0) return;
  if (sim.api.igniteTree) { sim.api.igniteTree(t); return; }
  t.state = 1; treesChanged(sim);
}
/** Flatten a tree (trampled by a giant): civ op when present, else it becomes a stump. */
export function fellTree(sim, t) {
  if (!t || t.state === 3) return;
  if (sim.api.killTree && t.state < 2) { sim.api.killTree(t); return; }
  t.state = 3; treesChanged(sim);
}
/** Put out a burning tree (a dryad's touch): it lives. No civ op exists for this, so it is always a direct edit. */
export function quenchTree(sim, t) {
  if (!t || t.state !== 1) return;
  t.state = 0; treesChanged(sim);
}
export function growTrees(sim, x, z, r, n, kind) {
  if (!(n > 0)) return 0;
  if (sim.api.growTrees) return fin(sim.api.growTrees(x, z, r, n, kind));
  const st = sim.state, w = st.world, rng = sim.rng;
  let added = 0;
  for (let i = 0; i < n; i++) {
    const [dx, dz] = rng.disc(r), px = x + dx, pz = z + dz;
    if (Math.abs(px) > EDGE || Math.abs(pz) > EDGE) continue;
    const h = heightAt(w, px, pz);
    if (h < w.seaLevel + 0.8) continue;
    const k = kind || (h > 170 ? 'pine' : h < 6 ? 'palm' : rng.chance(0.2) ? 'cypress' : rng.chance(0.35) ? 'olive' : h > 80 ? 'pine' : 'oak');
    w.trees.push({ id: newId(st), x: px, z: pz, kind: k, scale: rng.range(0.25, 0.5), state: 0 });
    added++;
  }
  if (added) treesChanged(sim);
  return added;
}
/**
 * Enrich (amount > 0) or blight (amount < 0) the soil in a soft disc. Land only. Emits 'world:fertilityChanged'.
 * Returns true if any cell changed.
 */
export function addFertility(sim, x, z, r, amount) {
  const w = sim.state.world, G = w.grid, C = WORLD.CELL, F = w.fertility, H = w.height;
  const cx = (x + WORLD.HALF) / C, cz = (z + WORLD.HALF) / C, rr = Math.max(1, r / C);
  const x0 = Math.max(0, Math.floor(cx - rr)), x1 = Math.min(G - 1, Math.ceil(cx + rr));
  const z0 = Math.max(0, Math.floor(cz - rr)), z1 = Math.min(G - 1, Math.ceil(cz + rr));
  let changed = false;
  for (let iz = z0; iz <= z1; iz++) {
    for (let ix = x0; ix <= x1; ix++) {
      const d = Math.hypot(ix - cx, iz - cz) / rr;
      if (d >= 1) continue;
      const i = iz * G + ix;
      if (H[i] <= w.seaLevel) continue;
      const v = clamp(F[i] + amount * (1 - d * d), 0, 1);
      if (v !== F[i]) { F[i] = v; changed = true; }
    }
  }
  if (changed) sim.events.emit('world:fertilityChanged', { x0: x0 * C - WORLD.HALF, z0: z0 * C - WORLD.HALF, x1: x1 * C - WORLD.HALF, z1: z1 * C - WORLD.HALF });
  return changed;
}

// ── fauna ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export const isPredator = (f) => { const d = FAUNA_BY_ID[f.type]; return !!(d && d.predator); };
export const isLivestock = (f) => { const d = FAUNA_BY_ID[f.type]; return f.penId != null || !!(d && d.wild === false); };
function killFauna(sim, f, cause) {
  if (!f || !f.alive) return;
  if (sim.api.killFauna) { sim.api.killFauna(f, cause); return; }
  f.alive = false; f.hp = 0; f.anim = 'dead'; f.speed = 0; f.deadT = sim.state.time.t;
}
export function damageFauna(sim, f, amount, cause) {
  if (!f || !f.alive || !(amount > 0)) return;
  f.hp = fin(f.hp, 1) - amount;
  if (f.hp <= 0) killFauna(sim, f, cause);
}
/** Startle ordinary animals away from a point (they bolt; the living world's own AI takes over from there). */
export function scareFauna(sim, x, z, r) {
  const F = sim.state.fauna, r2 = r * r;
  let n = 0;
  for (let i = 0; i < F.length; i++) {
    const f = F[i];
    if (!f.alive || f.penId != null) continue;
    const dx = f.x - x, dz = f.z - z;
    if (dx * dx + dz * dz > r2) continue;
    const def = FAUNA_BY_ID[f.type];
    f.heading = Math.atan2(dx, dz); f.speed = def ? def.speed : 6; f.anim = def && def.flying ? 'fly' : 'run';
    if (f.fleeUntil !== undefined) f.fleeUntil = sim.state.time.t + 8;
    n++;
  }
  return n;
}

// ── boats ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Drag a boat under. Boats have no owner op for removal, so this edits state.boats directly and announces it. */
export function sinkBoat(sim, boat, by) {
  const B = sim.state.boats, i = B ? B.indexOf(boat) : -1;
  if (i < 0) return false;
  B.splice(i, 1);
  sim.events.emit('boat:sunk', { boat, by: by || null });
  return true;
}

// ── hazards, protection, XP, log ───────────────────────────────────────────────────────────────────────────────────
export function spawnHazard(sim, kind, x, z, o = {}) {
  if (sim.api.spawnHazard) return sim.api.spawnHazard(kind, x, z, o) || null;
  const st = sim.state, w = st.world;
  const h = { id: newId(st), kind, x, z, y: Math.max(heightAt(w, x, z), w.seaLevel), r: fin(o.r, 30), t0: st.time.t, dur: o.dur === Infinity ? Infinity : fin(o.dur, 30),
    power: fin(o.power, 1), source: o.source || 'creature', data: { ...(o.data || {}) } };
  st.hazards.push(h);
  sim.events.emit('hazard:added', { h });
  return h;
}
export function isProtected(sim, x, z) {
  if (sim.api.isProtected) return !!sim.api.isProtected(x, z);
  const H = sim.state.hazards;
  for (let i = 0; i < H.length; i++) { const h = H[i]; if (h.kind === 'aegis') { const dx = h.x - x, dz = h.z - z; if (dx * dx + dz * dz < h.r * h.r) return true; } }
  return false;
}
export function awardXp(sim, track, amount, reason, x, z) {
  if (sim.api.awardXp && amount > 0) sim.api.awardXp(track, amount, reason, x, z);
}
export function log(sim, text, kind = 'info', x, z) {
  if (sim.api.logEvent) { sim.api.logEvent(text, kind, x, z); return; }
  const st = sim.state;
  st.log.push({ day: st.time.day, year: st.time.year, text, kind });
  if (st.log.length > 200) st.log.splice(0, st.log.length - 200);
  sim.events.emit('log', { text, kind, x, z });
}
/** Rank of one of the god's aspects (0 when not bought). */
export function aspect(state, id) {
  const a = state.god && state.god.aspects;
  return a ? fin(a[id], 0) : 0;
}
/** Lifetime deed counters on the god profile. */
export function countDeed(state, key, n = 1) {
  const d = state.god && state.god.deeds;
  if (d) d[key] = fin(d[key]) + n;
}
