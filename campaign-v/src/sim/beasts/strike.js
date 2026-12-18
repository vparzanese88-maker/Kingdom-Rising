// BEASTS — how creatures (and the god wearing one) hurt things: single hits, area blasts, fire, and missiles in flight.
//
// A "source" S describes who is striking: { side, owner, id, byGod, all, cause }.
//   side BANE  → harms mortals, their buildings and livestock, and guardian creatures
//   side WARD  → harms only what threatens mortals: ravagers, raiders, predators
//   all        → the god's own hand (a possessed creature, an animal form): harms whatever is there
// Everything inside an Aegis is untouchable.
//
// Events emitted here:
//   'impact' {kind:'boulder', x, y, z, r}                   a hurled rock / mountainside lands
//   'creature:attack' {c, kind, x, y, z, tx, ty, tz, flight} a visible attack leaves a creature (kind: melee | smash |
//        arrow | boulder | mountain | fire | bites | tentacle | drain | snatch | root); flight = seconds until it lands
//   'world:heightChanged' rect                               a mountainside gouges the ground
// PURE JS. Deterministic (sim.rng only).
import { CREATURE_BY_ID } from '../data/creatures.js';
import { heightAt, sculpt } from '../world.js';
import { fin } from './util.js';
import { BANE, WARD, sideOf, bodyRadius, traitsOf } from './traits.js';
import { beastState, damageCreature, creatureById, lookup, isLive } from './registry.js';
import * as ops from './compat.js';
import { razeBuilding, boundedSource, razeLeft } from './rampage.js';

export const CAUSE = 'creature';

const SRC = { side: BANE, owner: 'wild', id: 0, byGod: false, all: false, cause: CAUSE };
/** Source record for a live creature (SHARED scratch object — use at once). `asGod` = the god is wearing it. */
export function srcOf(c, asGod) {
  SRC.side = sideOf(c); SRC.owner = c.owner; SRC.id = c.id; SRC.cause = CAUSE;
  SRC.all = !!asGod;
  // Deaths count as the god's doing when the god wears the creature, or loosed it to ravage.
  SRC.byGod = !!asGod || (c.owner === 'god' && c.stance === 'ravage');
  return SRC;
}
const BY = { kind: 'creature', id: 0 };
const by = (S) => { if (!S.id) return undefined; BY.id = S.id; return BY; };

/** May this source harm that mortal? */
function harmsPerson(sim, S, p) {
  if (!p.alive || p.shape === 'stone') return false;
  if (S.all) return true;
  if (S.side === BANE) return S.owner === 'rival' ? p.civId === 0 : true;
  if (S.side === WARD) return ops.isHostilePerson(sim, p);
  return false;
}
/** May this source harm that creature? */
function harmsCreature(S, o) {
  if (!o.alive || o.id === S.id) return false;
  if (S.all) return true;
  const os = sideOf(o);
  if (S.side === BANE) return os === WARD || (o.owner !== S.owner && (o.owner === 'titan' || S.owner === 'titan'));
  if (S.side === WARD) return os === BANE;
  return false;
}
function harmsFauna(S, f) {
  if (!f.alive) return false;
  if (S.all || S.side === BANE) return true;
  return S.side === WARD && ops.isPredator(f);
}

/** Would an area attack from this source touch that entity at all? (The primary target of an attack is always hit.) */
export function wouldHarm(sim, S, kind, e) {
  if (kind === 'person') return harmsPerson(sim, S, e);
  if (kind === 'creature') return harmsCreature(S, e);
  if (kind === 'fauna') return harmsFauna(S, e);
  if (kind === 'building') return (S.all || S.side === BANE) && !(S.owner === 'rival' && e.civId !== 0);
  return false;
}

/**
 * One blow against one entity. Returns true if it was struck (not protected, right kind).
 * kind: 'person' | 'building' | 'creature' | 'fauna'
 */
export function hitEntity(sim, S, kind, e, dmg, bmul = 1) {
  if (!e || !(dmg > 0)) return false;
  if (ops.isProtected(sim, e.x, e.z) && !S.all) return false;
  switch (kind) {
    case 'person': ops.damagePerson(sim, e, dmg, S.cause, S.byGod); return true;
    case 'building': return bmul > 0 && razeBuilding(sim, S, e, dmg * bmul);   // (a monster of the world breaks only its share)
    case 'creature': damageCreature(sim, e, dmg, S.cause, { byGod: S.byGod, by: by(S) }); return true;
    case 'fauna': ops.damageFauna(sim, e, dmg, S.cause); return true;
    default: return false;
  }
}

/**
 * Area damage around a point, with linear falloff to 40% at the rim. Returns the number of victims.
 * o: { bmul (building multiplier, 0 = spare buildings), fire (ignite), skipId (creature id to spare) }
 */
export function blast(sim, S, x, z, r, dmg, o = {}) {
  const st = sim.state;
  if (!S.all && ops.isProtected(sim, x, z)) return 0;
  const r2 = r * r, bmul = fin(o.bmul, 1), byGod = S.byGod;
  let n = 0;
  const P = st.people;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    const dx = p.x - x, dz = p.z - z, d2 = dx * dx + dz * dz;
    if (d2 > r2 || !harmsPerson(sim, S, p)) continue;
    if (!S.all && ops.isProtected(sim, p.x, p.z)) continue;
    if (o.fire) p.burning = Math.max(fin(p.burning), 3);
    ops.damagePerson(sim, p, dmg * (1 - 0.6 * Math.sqrt(d2) / r), S.cause, byGod);
    n++;
  }
  const L = st.creatures;
  for (let i = 0; i < L.length; i++) {
    const c = L[i];
    if (c.id === o.skipId || !harmsCreature(S, c)) continue;
    const def = CREATURE_BY_ID[c.type];
    const rad = def ? bodyRadius(c, def) : 1;
    const d = Math.hypot(c.x - x, c.z - z) - rad;
    if (d > r) continue;
    damageCreature(sim, c, dmg * (1 - 0.6 * Math.max(0, d) / r), o.fire ? 'fire' : S.cause, { byGod, by: by(S) });
    n++;
  }
  const F = st.fauna;
  for (let i = 0; i < F.length; i++) {
    const f = F[i];
    const dx = f.x - x, dz = f.z - z;
    if (dx * dx + dz * dz > r2 || !harmsFauna(S, f)) continue;
    ops.damageFauna(sim, f, dmg, S.cause);
    n++;
  }
  const bounded = (S.all || S.side === BANE) && (bmul > 0 || o.fire) ? boundedSource(sim, S) : null;
  if ((S.all || S.side === BANE) && (bmul > 0 || o.fire) && !(bounded && razeLeft(sim, bounded) <= 0)) {
    const B = st.buildings;
    for (let i = 0; i < B.length; i++) {
      const b = B[i];
      if (b.status === 'ruin' || b.type === 'ruin') continue;
      if (S.owner === 'rival' && b.civId !== 0) continue;
      const d = ops.buildingDist(b, x, z);
      if (d > r) continue;
      if (!S.all && !ops.isRing(b) && ops.isProtected(sim, b.x, b.z)) continue;
      if (bmul > 0) razeBuilding(sim, S, b, dmg * bmul * (1 - 0.6 * d / r));
      if (o.fire && b.status !== 'ruin') ops.igniteBuilding(sim, b, 0.45 + 0.4 * sim.rng.next());
      n++;
    }
  }
  return n;
}

/**
 * Fire breathed onto a point: burns victims, and — when the source means harm — sets roofs and trees alight and leaves
 * a patch of ground fire. `wild` (0..1) is how careless the fire is.
 */
export function breathe(sim, S, x, z, r, dmg, wild) {
  const st = sim.state;
  const n = blast(sim, S, x, z, r, dmg, { bmul: 0, fire: S.all || S.side === BANE });
  if (!(S.all || S.side === BANE)) return n;
  if (ops.isProtected(sim, x, z) && !S.all) return n;
  if (heightAt(st.world, x, z) <= st.world.seaLevel) return n;
  const trees = ops.treesInRadius(sim, x, z, r);
  let lit = 0;
  for (let i = 0; i < trees.length && lit < 4; i++) if (trees[i].state === 0 && sim.rng.chance(0.5 * wild + 0.15)) { ops.igniteTree(sim, trees[i]); lit++; }
  if (sim.api.spawnHazard && sim.rng.chance(wild)) sim.api.spawnHazard('fire', x, z, { r: r * 0.8, dur: 18, power: 0.6, source: S.owner === 'titan' ? 'titan' : S.all ? 'god' : 'creature' });
  return n + lit;
}

/** Announce a visible attack so the renderer / audio can show it. */
export function announce(sim, c, kind, tx, tz, flight) {
  const w = sim.state.world, def = CREATURE_BY_ID[c.type];
  const h = def ? def.height * c.scale : 2;
  sim.events.emit('creature:attack', { c, kind, x: c.x, y: c.y + h * 0.8, z: c.z, tx, ty: Math.max(heightAt(w, tx, tz), w.seaLevel), tz, flight: flight || 0 });
}

/** A missile in flight (boulder, mountainside): lands `flight` seconds from now and blasts whatever is there. */
export function queueStrike(sim, c, kind, tx, tz, r, dmg, flight, asGod, aimKind, aim) {
  const S = srcOf(c, asGod), st = sim.state;
  beastState(st).strikes.push({ t: st.time.t + flight, kind, x: tx, z: tz, r, dmg, side: S.side, owner: S.owner, id: S.id, byGod: S.byGod, all: S.all,
    bmul: kind === 'mountain' ? 1.4 : traitsOf(c.type).bmul, aimKind: aim ? aimKind : '', aimId: aim ? aim.id : 0 });
  announce(sim, c, kind, tx, tz, flight);
}

const LAND = { side: BANE, owner: 'wild', id: 0, byGod: false, all: false, cause: CAUSE };
/** Land every missile whose time has come. Called once per sim step. */
export function stepStrikes(sim) {
  const st = sim.state, list = beastState(st).strikes, t = st.time.t;
  if (!list.length) return;
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i];
    if (s.t > t) continue;
    list.splice(i, 1);
    if (!Number.isFinite(s.x) || !Number.isFinite(s.z)) continue;
    LAND.side = s.side; LAND.owner = s.owner; LAND.byGod = !!s.byGod; LAND.all = !!s.all;
    LAND.id = creatureById(st, s.id) ? s.id : 0;   // the thrower may be dead by now: nobody to retaliate against
    const w = st.world, ground = heightAt(w, s.x, s.z), y = Math.max(ground, w.seaLevel);
    sim.events.emit('impact', { kind: 'boulder', x: s.x, y, z: s.z, r: s.r });
    // whatever it was thrown AT is hit if it is still under the stone, whoever's side it is on
    const aim = s.aimId ? lookup(st, s.aimKind, s.aimId) : null;
    const direct = aim && isLive(s.aimKind, aim) && !wouldHarm(sim, LAND, s.aimKind, aim)
      && (s.aimKind === 'building' ? ops.buildingDist(aim, s.x, s.z) : Math.hypot(aim.x - s.x, aim.z - s.z)) <= s.r + 2;
    blast(sim, LAND, s.x, s.z, s.r, s.dmg, { bmul: s.bmul, skipId: s.id });
    if (direct) hitEntity(sim, LAND, s.aimKind, aim, s.dmg, Math.max(s.bmul, 0));
    // A mountainside leaves its mark on open ground (never inside an Aegis, never under the sea).
    if (s.kind === 'mountain' && ground > w.seaLevel + 1 && !ops.isProtected(sim, s.x, s.z)) {
      const rect = sculpt(w, s.x, s.z, s.r * 0.9, 'crater', 2.2);
      if (rect) sim.events.emit('world:heightChanged', rect);
    }
  }
}
