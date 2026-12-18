// Civ core · sim-first implementations of the people / resource / query operations (ops.js wraps them for sim.api).
// Events emitted: 'person:spawned' {p} · 'person:died' {p, cause, byGod} · 'person:revived' {p} · 'log' {text, kind, x, z}
//                 'world:nodesChanged' {} (a resource node was added or exhausted)
import { WORLD } from '../world.js';
import { newId } from '../state.js';
import { FAUNA_BY_ID } from '../data/creatures.js';
import { ctxOf, personById, buildingById, rebuildGrid, protectedAt, defOf, PG, PGN, fin } from './ctx.js';
import { personName } from './names.js';

const clampW = (v) => Math.max(-WORLD.HALF + 2, Math.min(WORLD.HALF - 2, fin(v)));

/** Push a line to the rolling log (cap 200) and tell the HUD. kind: good | bad | info | divine | story */
export function logEvent(sim, text, kind = 'info', x, z) {
  const st = sim.state; if (!st || !text) return;
  // the chronicle never repeats itself: the very same line again on the same day or the next is dropped
  const day = st.time.day, line = String(text);
  for (let i = st.log.length - 1, k = 0; i >= 0 && k < 60; i--, k++) { const e = st.log[i]; if (!(e.day >= day - 1)) break; if (e.text === line) return; }
  st.log.push({ day: st.time.day, year: st.time.year, text: String(text), kind });
  if (st.log.length > 200) st.log.splice(0, st.log.length - 200);
  sim.events.emit('log', { text: String(text), kind, x, z });
}

/** Create a mortal. Any Person field may be given in `o`; the rest get sensible defaults. */
export function spawnPerson(sim, o = {}) {
  const st = sim.state, rng = sim.rng, ctx = ctxOf(sim);
  const sex = o.sex === 'm' || o.sex === 'f' ? o.sex : rng.chance(0.5) ? 'm' : 'f';
  const age = Number.isFinite(o.age) ? Math.max(0, o.age) : rng.range(16, 38);
  const x = clampW(o.x), z = clampW(o.z);
  const p = {
    id: newId(st), civId: o.civId ?? 0, x, z, heading: rng.range(0, 6.283), speed: 0, sex, age,
    role: age < 14 ? 'child' : 'idle', task: 'looking around', anim: 'idle',
    health: 100, hunger: rng.range(5, 25), faith: Math.max(0, Math.min(100, (st.civ.stats.faith ?? 30) + rng.range(-12, 12))), fear: 5,
    homeId: null, workId: null, tx: x, tz: z, carry: null, sick: 0, burning: 0, hero: false,
    name: personName(rng, sex),
    look: { skin: rng.int(0, 5), hair: rng.int(0, 5), cloth: rng.int(0, 4), height: rng.range(0.92, 1.08), build: rng.range(0.9, 1.1) },
    urge: null, shape: null, alive: true, deadT: 0,
    act: '', ph: 1, until: 0, ref: 0, load: 0, lk: '', spouse: null, stuck: 0, bd: 1e9, av: 0, out: 0,
  };
  for (const k in o) {
    if (k === 'x' || k === 'z' || k === 'id' || o[k] === undefined) continue;
    if (k === 'look' && o.look && typeof o.look === 'object') Object.assign(p.look, o.look); else p[k] = o[k];
  }
  p.sex = sex; p.age = age;
  st.people.push(p);
  ctx.pById.set(p.id, p); ctx.pIndexed = st.people.length;
  if (ctx.gridLen === st.people.length - 1) {
    const gx = Math.min(PGN - 1, Math.max(0, ((x + WORLD.HALF) / PG) | 0)), gz = Math.min(PGN - 1, Math.max(0, ((z + WORLD.HALF) / PG) | 0));
    ctx.grid[gz * PGN + gx].push(p); ctx.gridLen = st.people.length;
  }
  sim.events.emit('person:spawned', { p });
  return p;
}

/**
 * The Mercy rule (the god's aspect; divine module): a mortal of the city at the point of death on blessed ground is spared.
 * It holds against every slow or worldly death — hunger, fever, cold, fire, drowning, a raider's spear, a beast — but not
 * against old age, nor against a death the god deals in person (the divine module has already weighed those itself).
 */
function spared(sim, p, cause, opts) {
  if (p.civId !== 0 || cause === 'age' || (opts && (opts.byGod || opts.force))) return false;
  const ask = sim.api.mercyApplies;
  if (typeof ask !== 'function') return false;
  let yes = false;
  try { yes = !!ask(p); } catch (e) { yes = false; }
  if (!yes) return false;
  p.health = Math.max(1, Math.min(fin(p.health, 6), 6));
  return true;
}

/** Cut a living mortal loose from the city's books: spouse, home, work, the leader's seat and whatever was in hand. */
export function releasePerson(sim, p) {
  if (!p) return;
  const st = sim.state, civ = st.civ;
  if (p.spouse) { const s = personById(sim, p.spouse); if (s && s.spouse === p.id) s.spouse = null; p.spouse = null; }
  if (civ.leaderId === p.id) civ.leaderId = null;
  if (p.load > 0 && p.lk && p.lk in civ.res) civ.res[p.lk] = fin(civ.res[p.lk]) + p.load;     // what they had gathered stays behind
  p.homeId = null; p.workId = null; p.carry = null; p.load = 0; p.act = ''; p.ph = 1; p.until = 0; p.out = 0;
  if (p.role !== 'child' && p.role !== 'raider') p.role = p.age < 14 ? 'child' : 'idle';
  ctxOf(sim).bDirty = true;
}

export function killPerson(sim, p, cause = 'unknown', opts = {}) {
  if (!p || !p.alive) return;
  if (spared(sim, p, cause, opts)) return;
  const st = sim.state;
  p.alive = false; p.deadT = st.time.t; p.cause = cause;
  p.anim = 'dead'; p.speed = 0; p.task = 'dead'; p.carry = null; p.urge = null; p.burning = 0;
  p.act = ''; p.ph = 1; p.load = 0; p.health = 0;
  if (p.civId === 0) {
    st.civ.stats.deaths = (st.civ.stats.deaths || 0) + 1;
    if (p.spouse) { const s = personById(sim, p.spouse); if (s) s.spouse = null; p.spouse = null; }
    if (st.civ.leaderId === p.id) st.civ.leaderId = null;
  }
  p.workId = null;
  sim.events.emit('person:died', { p, cause, byGod: !!opts.byGod });
}

/** Internal causes act on the body itself and are not stopped by an aegis. */
const INTERNAL = { starvation: 1, age: 1, sickness: 1, plague: 1, drowning: 1, exposure: 1 };
const ARMOURED = { battle: 1, raid: 1, beast: 1 };
export function damagePerson(sim, p, amount, cause = 'harm', opts = {}) {
  if (!p || !p.alive || !(amount > 0)) return;
  if (!INTERNAL[cause] && protectedAt(sim, p.x, p.z)) return;
  // the city's own spearmen wear what their age can forge: hide, bronze, iron, then better
  if (p.civId === 0 && p.role === 'soldier' && ARMOURED[cause]) amount *= Math.max(0.3, 0.66 - 0.08 * sim.state.civ.age);
  if (!(p.health - amount > 0) && spared(sim, p, cause, opts)) return;
  p.health -= amount;
  if (!(p.health > 0)) killPerson(sim, p, cause, { ...opts, force: true });
}
export function healPerson(sim, p, amount = 100) {
  if (!p || !p.alive) return;
  p.health = Math.min(100, fin(p.health) + Math.max(0, fin(amount)));
  if (amount >= 30) p.burning = 0;
}
/** Metamorphosis: 'beast' | 'tree' | 'stone' | null (restore). Transformed mortals drop what they were doing. */
export function transformPerson(sim, p, shape) {
  if (!p || !p.alive) return;
  const s = shape === 'beast' || shape === 'tree' || shape === 'stone' ? shape : null;
  if (p.shape === s) return;
  p.shape = s; p.carry = null; p.load = 0; p.act = ''; p.ph = 1; p.until = 0; p.speed = 0; p.urge = null;
  p.shapedT = s ? sim.state.time.t : 0;      // when the shape was taken (the census holds a shaped mortal as one of the people for a while)
  p.anim = 'idle';
  p.task = s === 'stone' ? 'turned to stone' : s === 'tree' ? 'rooted as a tree' : s === 'beast' ? 'wandering as a beast' : 'restored, bewildered';
  if (s) p.workId = null;
}
/** Bring a corpse (still in state.people) back to life. */
export function revivePerson(sim, p) {
  if (!p || p.alive || p.lost || p.gone || sim.state.people.indexOf(p) < 0) return false;   // lost: swallowed by the pit or taken below — beyond recall
  p.alive = true; p.deadT = 0; p.cause = undefined; p.health = 60; p.hunger = Math.min(p.hunger || 0, 40); p.burning = 0; p.sick = 0;
  p.anim = 'idle'; p.task = 'returned from the dead'; p.act = ''; p.ph = 1; p.until = 0; p.speed = 0; p.urge = null; p.shape = null;
  if (p.civId === 0) { const hb = p.homeId ? buildingById(sim, p.homeId) : null; if (!hb || hb.status === 'ruin') p.homeId = null; }
  sim.events.emit('person:revived', { p });
  return true;
}

/** Add (or with a negative amount, spend) a resource of the player's civilization. Returns the new total. */
export function addResource(sim, kind, amount) {
  const res = sim.state.civ.res;
  if (!(kind in res)) return 0;
  res[kind] = Math.max(0, fin(res[kind]) + fin(amount));
  return res[kind];
}

/** Living people (all civs) within r of (x,z). Pass includeDead=true to get corpses too. */
export function peopleInRadius(sim, x, z, r, filter, includeDead) {
  const ctx = ctxOf(sim), out = [];
  if (!(r > 0)) return out;
  if (ctx.gridLen !== sim.state.people.length) rebuildGrid(sim);
  const m = r + 4, r2 = r * r, grid = ctx.grid;   // people drift a little between grid rebuilds
  const x0 = Math.max(0, ((x - m + WORLD.HALF) / PG) | 0), x1 = Math.min(PGN - 1, ((x + m + WORLD.HALF) / PG) | 0);
  const z0 = Math.max(0, ((z - m + WORLD.HALF) / PG) | 0), z1 = Math.min(PGN - 1, ((z + m + WORLD.HALF) / PG) | 0);
  for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) {
    const c = grid[gz * PGN + gx];
    for (let i = 0; i < c.length; i++) {
      const p = c[i];
      if (!p.alive && !includeDead) continue;
      const dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz <= r2 && (!filter || filter(p))) out.push(p);
    }
  }
  return out;
}
export function nearestPerson(sim, x, z, maxR, filter, includeDead) {
  const list = peopleInRadius(sim, x, z, maxR, filter, includeDead);
  let best = null, bd = Infinity;
  for (const p of list) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = p; } }
  return best;
}
/** Distance from a point to a building's body (ring walls: to the ring; aqueducts: to the span; boxes: to the footprint disc). */
export function distToBuilding(b, x, z) {
  const def = defOf(b), dx = x - b.x, dz = z - b.z;
  if (def.shape === 'ring') return Math.abs(Math.hypot(dx, dz) - (b.data.radius || 0));
  if (def.shape === 'linear' && Number.isFinite(b.data.x2)) {
    const ex = b.data.x2 - b.x, ez = b.data.z2 - b.z, l2 = ex * ex + ez * ez || 1;
    let t = (dx * ex + dz * ez) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(dx - ex * t, dz - ez * t);
  }
  return Math.max(0, Math.hypot(dx, dz) - 0.5 * Math.max(def.w, def.d));
}
/** Buildings (all civs, any status) whose body lies within r of (x,z). */
export function buildingsInRadius(sim, x, z, r, filter) {
  const out = [];
  for (const b of sim.state.buildings) if (distToBuilding(b, x, z) <= r && (!filter || filter(b))) out.push(b);
  return out;
}
export function nearestBuilding(sim, x, z, maxR, filter) {
  let best = null, bd = maxR;
  for (const b of sim.state.buildings) { const d = distToBuilding(b, x, z); if (d <= bd && (!filter || filter(b))) { bd = d; best = b; } }
  return best;
}

export function addNode(sim, kind, x, z, amount = 500, r = 5) {
  const st = sim.state;
  const n = { id: newId(st), x: clampW(x), z: clampW(z), kind, amount: fin(amount, 500), r: fin(r, 5) };
  st.world.nodes.push(n);
  sim.events.emit('world:nodesChanged', {});
  return n;
}

export function getById(sim, kind, id) {
  const st = sim.state; if (!st) return null;
  switch (kind) {
    case 'person': return personById(sim, id);
    case 'building': return buildingById(sim, id);
    case 'creature': return st.creatures.find((e) => e.id === id) || null;
    case 'fauna': return st.fauna.find((e) => e.id === id) || null;
    case 'rival': return st.rivals.find((e) => e.id === id) || null;
    case 'hazard': return st.hazards.find((e) => e.id === id) || null;
    case 'prayer': return st.prayers.find((e) => e.id === id) || null;
    case 'boat': return st.boats.find((e) => e.id === id) || null;
    case 'tree': return st.world.trees.find((e) => e.id === id) || null;
    case 'node': return st.world.nodes.find((e) => e.id === id) || null;
    default: return null;
  }
}

/** Would the soldiers of the player's city attack this? Raiders and people of a rival at war, ravaging creatures, predators. */
export function isHostileToCiv(sim, e) {
  if (!e || e.alive === false) return false;
  if (typeof e.role === 'string') {
    if (!(e.civId >= 1) || e.shape) return false;
    if (e.role === 'raider') return true;
    const st = sim.state;
    const r = sim.api.rivalById ? sim.api.rivalById(e.civId) : st.rivals.find((v) => v.id === e.civId);
    return !!(r && r.relation === 'war');
  }
  if (typeof e.stance === 'string') return e.stance === 'ravage';
  const fd = FAUNA_BY_ID[e.type];
  if (fd) return !!fd.predator && e.penId == null;
  return false;
}
