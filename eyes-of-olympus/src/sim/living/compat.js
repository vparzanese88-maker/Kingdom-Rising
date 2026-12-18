// LIVING WORLD — the one place where this module touches other owners' operations.
// Every function prefers the documented sim.api op (ARCHITECTURE 9.2) and falls back to a small, schema-true local
// implementation when that owner is absent (parallel build, isolated unit tests). Nothing here throws on a missing neighbour.
//
// Events added by the living world through this file:
//   'person:left'  {p, reason}   a mortal walked off the map for good (exodus, raiders and traders going home)
import { BUILDING_BY_ID } from '../data/buildings.js';
import { NAME_PARTS, coinName } from '../data/peoples.js';
import { newId } from '../state.js';
import { heightAt } from '../world.js';
import { living, peopleGrid, ctx, flushCtx, DAY, num, clamp } from './util.js';
import { wallBlocks } from '../civ/walls.js';

/** True when the civ core (people FSM, buildings, economy) is running in this simulation. */
export const hasCivCore = (sim) => typeof sim.api.spawnPerson === 'function' && typeof sim.api.killPerson === 'function';

export function log(sim, text, kind = 'info', x, z) {
  if (sim.api.logEvent) { sim.api.logEvent(text, kind, x, z); return; }
  const st = sim.state;
  st.log.push({ day: st.time.day, year: st.time.year, text, kind });
  if (st.log.length > 200) st.log.splice(0, st.log.length - 200);
  sim.events.emit('log', { text, kind, x, z });
}

function personName(sim, sex) {
  return coinName(NAME_PARTS[sex === 'f' ? 'f' : 'm'], sim.rng);
}

/** Create a mortal. Used for raiders, traders and rival townsfolk (civId ≥ 1) and by the test kit. */
export function spawnPerson(sim, o) {
  if (sim.api.spawnPerson) {
    const p = sim.api.spawnPerson(o);
    if (p) {
      // the civ core may ignore fields it does not know; make sure the ones this module relies on are set
      if (o.civId !== undefined) p.civId = o.civId;
      if (o.role) p.role = o.role;
      if (o.name) p.name = o.name;
      return p;
    }
  }
  const st = sim.state, rng = sim.rng;
  const sex = o.sex || (rng.chance(0.5) ? 'm' : 'f');
  const age = num(o.age, rng.range(16, 45));
  const p = {
    id: newId(st), civId: o.civId || 0, x: o.x, z: o.z, heading: rng.range(0, Math.PI * 2), speed: 0, sex, age,
    role: o.role || (age < 14 ? 'child' : 'idle'), task: o.task || '', anim: 'idle', health: num(o.health, 100), hunger: num(o.hunger, 20),
    faith: num(o.faith, 35), fear: num(o.fear, 5), homeId: null, workId: null, tx: o.x, tz: o.z, carry: null, sick: 0, burning: 0,
    hero: !!o.hero, name: o.name || personName(sim, sex),
    look: o.look || { skin: rng.int(0, 5), hair: rng.int(0, 5), cloth: rng.int(0, 4), height: rng.range(0.92, 1.08), build: rng.range(0.92, 1.08) },
    urge: null, shape: null, alive: true, deadT: 0,
  };
  st.people.push(p);
  sim.events.emit('person:spawned', { p });
  return p;
}

export function killPerson(sim, p, cause, opts) {
  if (!p || !p.alive) return;
  if (sim.api.killPerson) { sim.api.killPerson(p, cause, opts || {}); return; }   // the owner may spare them (Mercy): respect that
  p.alive = false; p.anim = 'dead'; p.speed = 0; p.deadT = sim.state.time.t; p.cause = cause; p.urge = null; p.carry = null; p.health = 0;
  sim.events.emit('person:died', { p, cause, byGod: !!(opts && opts.byGod) });
}

export function damagePerson(sim, p, amount, cause, opts) {
  if (!p || !p.alive || !(amount > 0)) return;
  if (sim.api.damagePerson) { sim.api.damagePerson(p, amount, cause, opts || {}); return; }
  p.health = num(p.health, 100) - amount;
  if (p.health <= 0) killPerson(sim, p, cause, opts);
}

/** Take a mortal out of the world without a death (they walked away). */
export function removePerson(sim, p, reason) {
  const P = sim.state.people, i = P.indexOf(p);
  if (i >= 0) P.splice(i, 1);
  p.alive = false; p.gone = true;
  ctx(sim).gridT = -1e9;
  sim.events.emit('person:left', { p, reason });
}

const tmpPeople = [];
/** Living people within r (any civ unless filtered). Returns a SHARED scratch array: use it at once, never across another call. */
export function peopleNear(sim, x, z, r, filter) {
  tmpPeople.length = 0;
  return peopleGrid(sim).query(x, z, r, tmpPeople, filter);
}


export function addResource(sim, kind, amount) {
  if (sim.api.addResource) return num(sim.api.addResource(kind, amount), 0);
  const res = sim.state.civ.res;
  res[kind] = Math.max(0, num(res[kind]) + amount);
  return res[kind];
}

export function isProtected(sim, x, z) {
  if (sim.api.isProtected) return !!sim.api.isProtected(x, z);
  const H = sim.state.hazards;
  for (let i = 0; i < H.length; i++) { const h = H[i]; if (h.kind === 'aegis') { const dx = h.x - x, dz = h.z - z; if (dx * dx + dz * dz < h.r * h.r) return true; } }
  return false;
}

export function spawnBuilding(sim, type, x, z, opts = {}) {
  const def = BUILDING_BY_ID[type];
  if (!def) return null;
  if (sim.api.spawnBuilding) {
    const b = sim.api.spawnBuilding(type, x, z, opts);
    if (b && opts.civId !== undefined) b.civId = opts.civId;
    return b || null;
  }
  const st = sim.state, done = !!opts.complete;       // (as the civ core: a construction site unless opts.complete)
  const b = { id: newId(st), type, civId: opts.civId || 0, x, z, y: heightAt(st.world, x, z), rot: num(opts.rot, 0), progress: done ? 1 : 0, hp: done ? def.hp : Math.max(1, def.hp * 0.1), maxHp: def.hp,
    status: done ? 'active' : 'site', fire: 0, seed: Math.floor(sim.rng.next() * 1e9), blessedUntil: 0, data: opts.data ? { ...opts.data } : {} };
  st.buildings.push(b);
  sim.events.emit('building:added', { b });
  return b;
}

export function destroyBuilding(sim, b, cause, opts) {
  if (!b || b.status === 'ruin') return;
  if (sim.api.destroyBuilding) { sim.api.destroyBuilding(b, cause, opts || {}); return; }
  b.status = 'ruin'; b.hp = 0; b.fire = 0;
  sim.events.emit('building:changed', { b });
}

export function damageBuilding(sim, b, amount, cause, opts) {
  if (!b || b.status === 'ruin' || !(amount > 0)) return;
  if (sim.api.damageBuilding) { sim.api.damageBuilding(b, amount, cause, opts || {}); return; }
  if (isProtected(sim, b.x, b.z)) return;
  b.hp = num(b.hp, 1) - amount;
  if (b.hp <= 0) destroyBuilding(sim, b, cause, opts);
}

export function igniteBuilding(sim, b, intensity = 0.5) {
  if (!b || b.status === 'ruin' || b.status === 'site') return false;
  if (isProtected(sim, b.x, b.z)) return false;
  if (sim.api.igniteBuilding) { sim.api.igniteBuilding(b, intensity); return true; }
  if (b.status !== 'burning') { b.status = 'burning'; b.fire = clamp(intensity, 0.1, 1); sim.events.emit('building:changed', { b }); }
  else b.fire = clamp(Math.max(b.fire, intensity), 0.1, 1);
  return true;
}

export function treesNear(sim, x, z, r) {
  if (sim.api.treesInRadius) return sim.api.treesInRadius(x, z, r) || [];
  const out = [], T = sim.state.world.trees, r2 = r * r;
  for (let i = 0; i < T.length; i++) { const t = T[i], dx = t.x - x, dz = t.z - z; if (dx * dx + dz * dz <= r2) out.push(t); }
  return out;
}

export function igniteTree(sim, t) {
  if (!t || t.state !== 0) return;
  if (sim.api.igniteTree) { sim.api.igniteTree(t); return; }
  t.state = 1;
  living(sim.state).compat.trees.push({ id: t.id, until: sim.state.time.t + sim.rng.range(25, 50) });
  sim.state.world.treeVersion++;
  sim.events.emit('world:treesChanged', {});
}

/** Product of one multiplier key over every live civ.mods entry (the civ core's rule, mirrored for our own formulas). */
export function civMod(state, key) {
  const mods = state.civ.mods, t = state.time.t;
  let m = 1;
  for (const k in mods) { const e = mods[k]; if (e && (e.until === undefined || e.until >= t) && typeof e[key] === 'number') m *= e[key]; }
  return m;
}
export function setMod(state, name, mod) { if (mod) state.civ.mods[name] = mod; else delete state.civ.mods[name]; }

/** Give a citizen an overriding impulse unless a longer-lived one of the same kind is already set. */
export function urge(state, p, kind, seconds, x, z) {
  const until = state.time.t + seconds;
  const u = p.urge;
  if (u && u.kind === kind && u.until >= until) return;
  p.urge = x === undefined ? { kind, until } : { kind, until, x, z };
}

/**
 * Housekeeping that only matters when the civ core is NOT running (isolated tests, early integration): the anim of a
 * citizen under an urge, corpses, burning buildings, burning trees and the headline stats. With the civ core present this
 * system only clears the corpses of foreign mortals (which the civ core does not own) and finishes trees we lit ourselves.
 */
export const compatSystem = {
  id: 'living-compat',
  /** A save is a cache boundary: the saved run and the reloaded one both rebuild their caches from here on. */
  onSave(sim) { flushCtx(sim); },
  step(sim, dt) {
    const st = sim.state, L = living(st), C = L.compat, t = st.time.t;
    C.t += dt;
    if (C.t < 1) return;
    const el = C.t; C.t = 0;
    const core = hasCivCore(sim);
    const P = st.people;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      if (!p.alive) { if ((p.civId !== 0 || !core) && t - num(p.deadT) > DAY * 2) P.splice(i, 1); continue; }
      if (core || p.civId !== 0) continue;
      // no person FSM: reflect urges so the world still reads correctly
      const u = p.urge;
      if (u && u.until < t) { p.urge = null; p.anim = 'idle'; p.speed = 0; }
      else if (u) {
        if (u.kind === 'flee' && u.x !== undefined) {
          const dx = p.x - u.x, dz = p.z - u.z, d = Math.hypot(dx, dz) || 1;
          const nx = p.x + (dx / d) * 3.2 * el, nz = p.z + (dz / d) * 3.2 * el;
          if (heightAt(st.world, nx, nz) > st.world.seaLevel + 0.2 && !wallBlocks(st, p.x, p.z, nx, nz)) { p.x = nx; p.z = nz; }
          p.heading = Math.atan2(dx, dz); p.anim = 'run'; p.speed = 3.2;
        } else { p.anim = u.kind === 'flee' ? 'run' : u.kind === 'riot' ? 'fight' : u.kind === 'muster' || u.kind === 'gather' ? 'idle' : u.kind; p.speed = 0; }
      }
    }
    if (!core) {
      const B = st.buildings;
      for (let i = 0; i < B.length; i++) {
        const b = B[i];
        if (b.status !== 'burning') continue;
        if (st.weather.rain > 0.3) { b.fire -= 0.05 * el; if (b.fire <= 0) { b.fire = 0; b.status = 'active'; sim.events.emit('building:changed', { b }); continue; } }
        b.hp -= b.maxHp * 0.012 * el * (0.5 + b.fire);
        if (b.hp <= 0) destroyBuilding(sim, b, 'fire');
      }
      const s = st.civ.stats;
      let pop = 0, adults = 0, kids = 0, sold = 0, sick = 0;
      for (let i = 0; i < P.length; i++) { const p = P[i]; if (!p.alive || p.civId !== 0) continue; pop++; if (p.age < 14) kids++; else adults++; if (p.role === 'soldier') sold++; if (p.sick > 0) sick++; }
      s.pop = pop; s.adults = adults; s.children = kids; s.soldiers = sold; s.sick = sick; if (pop > s.peakPop) s.peakPop = pop;
    }
    if (C.trees.length) {
      const T = st.world.trees; let changed = false;
      for (let i = C.trees.length - 1; i >= 0; i--) {
        if (C.trees[i].until > t) continue;
        const id = C.trees[i].id; C.trees.splice(i, 1);
        for (let k = 0; k < T.length; k++) if (T[k].id === id) { if (T[k].state === 1) { T[k].state = 2; changed = true; } break; }
      }
      if (changed) { st.world.treeVersion++; sim.events.emit('world:treesChanged', {}); }
    }
  },
};

/**
 * A wild ravager the director loosed has had its fill: it stops hunting the city and roams the wilds again.
 * Goes through the beasts module's sim.api.setCreatureStance; without it (bare tests) it flips the documented stance
 * field (state.js Creature.stance) and clears the target cache the creature's mind rebuilds on its next think.
 */
export function sateCreature(sim, c) {
  if (!c || !c.alive || c.owner !== 'wild' || c.stance !== 'ravage' || c.possessed) return false;
  const api = sim.api || {};
  if (typeof api.setCreatureStance === 'function') return !!(api.setCreatureStance(c, 'roam') || {}).ok;
  c.stance = 'roam'; c.target = null; c.order = null;
  if (c.data) { c.data.mode = 'idle'; c.data.aggro = null; c.data.cmd = null; delete c.data.marchX; delete c.data.marchZ; c.data.think = 0; }
  return true;
}
