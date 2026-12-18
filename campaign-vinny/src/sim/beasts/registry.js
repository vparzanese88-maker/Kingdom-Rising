// BEASTS — creature lifecycle: spawn (packs, placement by locomotion), damage, death, banishment, queries, orders.
//
// Events emitted here:
//   'creature:spawned' {c}                 a creature enters the world (one event per pack member)
//   'creature:died'    {c, cause, byGod}   a creature is slain (its corpse lingers with anim 'die', then is removed)
//   'creature:removed' {c, reason}         the object left state.creatures (reason: 'decay' | 'banish' | 'reborn')
//   'creature:banished'{c}                 unmade by the god (no corpse)
//   'creature:order'   {c, order}          a command was accepted
//   'form:changed'     {form:null}         the god is thrown out of a possessed creature that died or was banished
//   'impact' {kind:'fall', x,y,z,r}        a giant hits the ground          'log', 'deed', 'god:xp' via ops
// PURE JS. Deterministic (sim.rng only).
import { CREATURE_BY_ID } from '../data/creatures.js';
import { newId } from '../state.js';
import { heightAt } from '../world.js';
import { clamp, fin, clampEdge, depthAt, findSpot } from './util.js';
import { traitsOf, cruiseAlt, wadeDepth, minSwimDepth, isFireCause, sideOf, WARD } from './traits.js';
import * as ops from './compat.js';
import { isTrialTitan, elderDamage, refusesWord } from './elder.js';

const STANCES = ['guard', 'roam', 'ravage', 'follow'];
const OWNERS = ['god', 'wild', 'titan', 'rival'];

/** This module's own slice of the game state (created lazily so old saves and bare states work). */
export function beastState(st) {
  let b = st.beasts;
  if (!b || typeof b !== 'object') b = st.beasts = {};
  if (!Array.isArray(b.strikes)) b.strikes = [];
  if (!(b.nextPack > 0)) b.nextPack = 1;
  if (!Number.isFinite(b.witT)) b.witT = 0;
  if (b.assist === undefined) b.assist = null;
  return b;
}

const landOK = (w, x, z) => heightAt(w, x, z) > w.seaLevel + 0.3;
let seaNeed = 6;
const seaOK = (w, x, z) => depthAt(w, x, z) >= seaNeed;

/**
 * Bring a creature (or its whole pack) into the world.
 * @param {string} type  CREATURES id
 * @param {{owner?:string, stance?:string, scale?:number, data?:Object, count?:number, hpMult?:number, silent?:boolean}} [o]
 *        count overrides the catalogue pack size; hpMult scales hit points; silent suppresses 'creature:spawned'.
 * @returns the first creature (all are in state.creatures), or null for an unknown type.
 */
export function spawnCreature(sim, type, x, z, o = {}) {
  const st = sim.state, def = CREATURE_BY_ID[type];
  if (!st || !def) return null;
  const w = st.world, rng = sim.rng, bs = beastState(st);
  const owner = OWNERS.includes(o.owner) ? o.owner : type === 'titan' ? 'titan' : 'god';
  const stance = STANCES.includes(o.stance) ? o.stance : owner === 'titan' ? 'ravage' : def.temper;
  const baseScale = clamp(fin(o.scale, 1), 0.2, 4);
  // Menagerie: creatures the god summons are larger and stronger.
  const boost = owner === 'god' ? 1 + 0.2 * ops.aspect(st, 'menagerie') : 1;
  const scale = baseScale * boost;
  const n = clamp(Math.round(fin(o.count, def.pack || 1)), 1, 40);
  const packId = n > 1 ? bs.nextPack++ : 0;
  let cx = clampEdge(fin(x, st.civ.center.x)), cz = clampEdge(fin(z, st.civ.center.z));
  const probe = { scale };
  // Put the pack's anchor somewhere this kind of body can exist.
  if (def.loco === 'swim') {
    seaNeed = minSwimDepth(probe, def) + 2;
    const s = findSpot(w, cx, cz, seaOK, 3200, 24);
    if (s) { cx = s.x; cz = s.z; }
  } else if (def.loco === 'walk' && depthAt(w, cx, cz) > wadeDepth(probe, def)) {
    const s = findSpot(w, cx, cz, landOK, 480, 16);
    if (s) { cx = s.x; cz = s.z; }
  }
  const spacing = Math.max(3, def.height * scale * 1.3);
  let first = null;
  for (let i = 0; i < n; i++) {
    // sunflower spiral: an even, deterministic cluster
    const rr = spacing * Math.sqrt(i), a = i * 2.39996;
    let px = clampEdge(cx + Math.sin(a) * rr), pz = clampEdge(cz + Math.cos(a) * rr);
    if (i > 0) {
      if (def.loco === 'swim' && !seaOK(w, px, pz)) { px = cx; pz = cz; }
      if (def.loco === 'walk' && depthAt(w, px, pz) > wadeDepth(probe, def)) { px = cx; pz = cz; }
    }
    const ground = heightAt(w, px, pz), surface = Math.max(ground, w.seaLevel);
    const fly = def.loco === 'fly', swim = def.loco === 'swim';
    const hp = Math.max(1, Math.round(def.hp * baseScale * boost * fin(o.hpMult, 1)));
    const c = {
      id: newId(st), type, x: px, z: pz,
      y: swim ? w.seaLevel : fly ? surface + cruiseAlt(probe, def) : Math.max(ground, w.seaLevel - def.height * scale * 0.6),
      heading: rng.range(-Math.PI, Math.PI), speed: 0, stance, owner, hp, maxHp: hp, scale,
      anim: fly ? 'fly' : swim ? 'swim' : 'idle', target: null, order: null, homeX: px, homeZ: pz,
      possessed: false, alive: true, deadT: 0, bornT: st.time.t,
      data: {
        think: st.time.t + rng.range(0.05, 0.6), spec: st.time.t + rng.range(0.4, 1.6), atk: 0, animT: 0,
        mode: 'idle', gx: px, gz: pz, gs: 0, wT: 0, rest: 0,
        pack: packId, power: baseScale * boost, air: fly, bank: 0, pitch: 0,
        aggro: null, cmd: null, post: null, hurtT: -1e9, fleeT: 0, fleeX: px, fleeZ: pz, wit: st.time.t + rng.range(6, 24),
        ...(o.data || {}),
      },
    };
    if (type === 'hydra' && !(c.data.heads > 0)) c.data.heads = def.heads || 7;   // the renderer draws data.heads necks; they multiply when cut
    st.creatures.push(c);
    if (!o.silent) sim.events.emit('creature:spawned', { c });
    if (!first) first = c;
  }
  return first;
}

/**
 * Make any creature record safe for the AI: fills the data block of creatures that were pushed into the state by
 * someone else (fixtures, other modules' fallbacks, old saves) and repairs non-finite numbers. Idempotent.
 */
export function adoptCreature(st, c, def) {
  const d = c.data && typeof c.data === 'object' ? c.data : (c.data = {});
  const t = st.time.t, w = st.world;
  if (!Number.isFinite(c.x) || !Number.isFinite(c.z)) { c.x = clampEdge(fin(c.homeX)); c.z = clampEdge(fin(c.homeZ)); }
  const surface = Math.max(heightAt(w, c.x, c.z), w.seaLevel);
  if (!Number.isFinite(c.y)) c.y = surface;
  c.heading = fin(c.heading); c.speed = fin(c.speed); c.scale = c.scale > 0 ? c.scale : 1;
  c.maxHp = c.maxHp > 0 ? c.maxHp : def.hp; c.hp = fin(c.hp, c.maxHp);
  c.homeX = fin(c.homeX, c.x); c.homeZ = fin(c.homeZ, c.z);
  if (!STANCES.includes(c.stance)) c.stance = def.temper;
  if (!OWNERS.includes(c.owner)) c.owner = 'wild';
  if (typeof d.mode !== 'string') d.mode = 'idle';
  d.think = fin(d.think); d.spec = fin(d.spec); d.atk = fin(d.atk); d.animT = fin(d.animT); d.wT = fin(d.wT); d.rest = fin(d.rest);
  d.gx = fin(d.gx, c.x); d.gz = fin(d.gz, c.z); d.gs = fin(d.gs);
  d.pack = fin(d.pack); if (!(d.power > 0)) d.power = 1;
  if (d.air === undefined) d.air = def.loco === 'fly' && c.y - surface > 1;
  d.bank = fin(d.bank); d.pitch = fin(d.pitch);
  if (d.aggro === undefined) d.aggro = null;
  if (d.cmd === undefined) d.cmd = null;
  if (d.post === undefined) d.post = null;
  d.hurtT = fin(d.hurtT, -1e9); d.fleeT = fin(d.fleeT); d.fleeX = fin(d.fleeX, c.x); d.fleeZ = fin(d.fleeZ, c.z);
  if (!Number.isFinite(d.wit)) d.wit = t + 10;
  if (c.type === 'hydra' && !(d.heads > 0)) d.heads = def.heads || 7;
  return c;
}

function ejectGod(sim, c) {
  c.possessed = false;
  const god = sim.state.god;
  if (god.form && god.form.kind === 'creature' && god.form.creatureId === c.id) {
    god.form = null;
    sim.events.emit('form:changed', { form: null });
  }
}

/** Take the object out of state.creatures. */
export function removeCreature(sim, c, reason) {
  const L = sim.state.creatures, i = L.indexOf(c);
  if (i < 0) return false;
  L.splice(i, 1);
  sim.events.emit('creature:removed', { c, reason });
  return true;
}

/** Slay a creature. Its corpse stays in state.creatures (alive=false, anim 'die') for a while. */
export function killCreature(sim, c, cause, o = {}) {
  if (!c || !c.alive || !sim.state) return;
  const st = sim.state, def = CREATURE_BY_ID[c.type], t = st.time.t;
  const byGod = !!o.byGod;
  if (c.possessed) ejectGod(sim, c);
  c.alive = false; c.hp = 0; c.deadT = t; c.anim = 'die'; c.speed = 0; c.target = null; c.order = null;
  const d = c.data || (c.data = {});
  d.cause = cause || 'unknown'; d.byGod = byGod; d.mode = 'dead'; d.cmd = null; d.aggro = null;
  sim.events.emit('creature:died', { c, cause: d.cause, byGod });
  if (!def) return;
  const size = def.height * c.scale, y = Math.max(heightAt(st.world, c.x, c.z), st.world.seaLevel);
  if (size >= 8) sim.events.emit('impact', { kind: 'fall', x: c.x, y, z: c.z, r: size * 1.2 });
  switch (c.type) {
    case 'titan':
      ops.log(sim, 'The Titan falls. The mountain itself seems to breathe out.', 'divine', c.x, c.z);
      ops.spawnHazard(sim, 'quake', c.x, c.z, { r: 260, dur: 6, power: 0.9, source: 'titan' });
      ops.adjustFaith(sim, null, 12, -25);
      if (byGod) ops.awardXp(sim, 'wonder', 400, 'The Titan is cast down', c.x, c.z);
      sim.events.emit('deed', { type: 'creature', what: 'titanfall', creature: 'titan', id: c.id, x: c.x, z: c.z, r: 600, amount: 1, powerId: null, good: true });
      break;
    case 'phoenix':
      // The undying bird: its ashes are the richest soil there is, and it will rise from them (see ai.js, stepCorpse).
      d.rebornAt = t + 9;
      ops.addFertility(sim, c.x, c.z, 34 * c.scale, 0.3);
      ops.log(sim, 'The phoenix burns to ash. The ash is warm, and stirring.', 'info', c.x, c.z);
      break;
    case 'hydra':
      // Its last breath is plague.
      ops.spawnHazard(sim, 'miasma', c.x, c.z, { r: 36 * c.scale, dur: 50, power: 0.8, source: 'creature' });
      break;
    default:
      if (c.owner === 'god' && def.level >= 8) ops.log(sim, `Your ${def.name.toLowerCase()} has been slain.`, 'bad', c.x, c.z);
      else if (c.owner !== 'god' && sideOf(c) !== WARD && def.level >= 5) ops.log(sim, `The ${def.name.toLowerCase()} is dead.`, 'good', c.x, c.z);
  }
}

/**
 * Wound a creature. Returns the damage actually dealt.
 * @param {{byGod?:boolean, by?:{kind:string,id:number}}} [o]  `by` names the attacker so the creature can retaliate.
 */
export function damageCreature(sim, c, amount, cause, o = {}) {
  if (!c || !c.alive || !(amount > 0) || !sim.state) return 0;
  const st = sim.state, t = st.time.t, def = CREATURE_BY_ID[c.type], tr = traitsOf(c.type);
  const d = c.data || (c.data = {});
  let dmg = amount;
  if (isFireCause(cause)) dmg *= tr.fire;
  // Shepherd of Monsters: the god's guardians are hardier.
  if (c.owner === 'god' && c.stance === 'guard') dmg /= 1 + 0.25 * ops.aspect(st, 'shepherd');
  // Earthborn fight shield to shield: a spartos with a comrade at his shoulder is harder to hurt.
  if (c.type === 'spartos' && hasComrade(st, c)) dmg *= 0.7;
  // the Titan of the finale endures: vigour, hide and phases (elder.js)
  if (isTrialTitan(c) && dmg > 0) dmg = elderDamage(sim, c, dmg, cause, !!o.byGod);
  if (!(dmg > 0)) return 0;
  c.hp -= dmg;
  d.hurtT = t;
  if (o.by && o.by.id != null && !(o.by.kind === 'creature' && o.by.id === c.id)) d.aggro = { kind: o.by.kind, id: o.by.id, until: t + 25 };
  else if (!d.aggro) d.aggroScan = true;   // an unnamed attacker (a soldier, say): the AI looks for whoever is at its throat
  if (c.type === 'hydra' && def) {
    // Fire cauterises the stumps; anything else just makes it angrier — every quarter of its life lost grows another head.
    const burnt = isFireCause(cause) || cause === 'lightning';
    if (burnt) d.seared = t + 20;
    const lost = Math.floor((1 - Math.max(0, c.hp) / c.maxHp) * 4);
    if (lost > fin(d.grown, 0) && c.hp > 0) {
      const add = lost - fin(d.grown, 0);
      d.grown = lost;
      if (!burnt) {
        d.heads = fin(d.heads, def.heads || 7) + add * 2;
        d.power = fin(d.power, 1) * (1 + 0.15 * add);
        d.animT = t + 1.6; c.anim = 'roar';
      }
    }
  }
  if (c.hp <= 0) killCreature(sim, c, cause, o);
  return dmg;
}
function hasComrade(st, c) {
  const L = st.creatures;
  for (let i = 0; i < L.length; i++) {
    const o = L[i];
    if (o === c || !o.alive || o.type !== 'spartos' || o.owner !== c.owner || o.stance !== c.stance) continue;
    const dx = o.x - c.x, dz = o.z - c.z;
    if (dx * dx + dz * dz < 64) return true;
  }
  return false;
}

/**
 * Unmake a creature and return it to myth: no corpse, no rebirth, no 'creature:died' (it was not slain).
 * Works on anything, the Titan included — a god's word is final. Returns true when the creature is gone.
 */
export function banishCreature(sim, c) {
  if (!c || !sim.state) return false;
  if (c.possessed) ejectGod(sim, c);
  c.alive = false; c.hp = 0; c.deadT = sim.state.time.t; c.anim = 'die'; c.target = null; c.order = null;
  if (c.data) { c.data.banished = true; c.data.rebornAt = 0; }
  sim.events.emit('creature:banished', { c });
  return removeCreature(sim, c, 'banish');
}

/** Living creatures within r of (x,z). */
export function creaturesInRadius(sim, x, z, r, filter) {
  const out = [], L = sim.state ? sim.state.creatures : [], r2 = r * r;
  for (let i = 0; i < L.length; i++) {
    const c = L[i];
    if (!c.alive) continue;
    const dx = c.x - x, dz = c.z - z;
    if (dx * dx + dz * dz <= r2 && (!filter || filter(c))) out.push(c);
  }
  return out;
}

export function creatureById(st, id) {
  const L = st.creatures;
  for (let i = 0; i < L.length; i++) if (L[i].id === id) return L[i];
  return null;
}
/** Resolve an entity reference {kind,id} against the state arrays. */
export function lookup(st, kind, id) {
  const L = kind === 'person' ? st.people : kind === 'building' ? st.buildings : kind === 'creature' ? st.creatures : kind === 'fauna' ? st.fauna : null;
  if (!L) return null;
  for (let i = 0; i < L.length; i++) if (L[i].id === id) return L[i];
  return null;
}
/** Is this entity still something one can attack? */
export function isLive(kind, e) {
  if (!e) return false;
  if (kind === 'building') return e.status !== 'ruin' && e.type !== 'ruin';
  if (kind === 'person') return e.alive && e.shape !== 'stone' && !e.gone;
  return !!e.alive;
}

/** Why the god's word ('banish' | 'possess') does not take this creature now, or null when it does. */
export function wordRefused(c, what) { return refusesWord(c, what); }

/**
 * The simulation's own way to change a creature's stance (the god uses commandCreature). Works on any owner except a
 * creature the god is possessing; clears the target, order, command, grudge and march goal so the creature's mind
 * starts over on its next think. Emits nothing (the world changed its mind, nobody gave an order).
 * Returns {ok, reason?}.
 */
export function setCreatureStance(sim, c, stance) {
  const st = sim.state;
  if (!st) return { ok: false, reason: 'No world.' };
  if (c != null && typeof c !== 'object') c = creatureById(st, c);
  if (!c || !c.alive) return { ok: false, reason: 'No such creature.' };
  if (!STANCES.includes(stance)) return { ok: false, reason: 'Unknown stance.' };
  if (c.possessed) return { ok: false, reason: 'The god is in it.' };
  const d = c.data || (c.data = {});
  c.stance = stance; c.target = null; c.order = null;
  d.cmd = null; d.aggro = null; d.turned = false; d.mode = 'idle'; d.think = 0; d.rest = 0;
  delete d.marchX; delete d.marchZ;
  return { ok: true };
}

/**
 * Give an order to one of the god's creatures.
 *   {x, z}                 go there and make it your post
 *   {stance}               'guard' | 'roam' | 'ravage' | 'follow'
 *   {attack: {kind, id}}   hunt that person / building / creature / animal until it is dead
 * Keys may be combined. Returns {ok, reason?}.
 */
export function commandCreature(sim, id, order) {
  const st = sim.state;
  if (!st || !order || typeof order !== 'object') return { ok: false, reason: 'No such order.' };
  const c = typeof id === 'object' && id ? id : creatureById(st, id);
  if (!c || !c.alive) return { ok: false, reason: 'No such creature.' };
  if (c.owner !== 'god') return { ok: false, reason: 'It does not answer to you.' };
  const d = c.data || (c.data = {});
  let did = false;
  if (order.stance !== undefined) {
    if (!STANCES.includes(order.stance)) return { ok: false, reason: 'Unknown stance.' };
    c.stance = order.stance; c.target = null; d.cmd = null; d.aggro = null; d.turned = false; d.mode = 'idle'; did = true;
  }
  if (order.attack && order.attack.id != null) {
    const kind = order.attack.kind;
    const e = lookup(st, kind, order.attack.id);
    if (!isLive(kind, e) || e === c) return { ok: false, reason: 'There is nothing there to attack.' };
    d.cmd = { kind, id: e.id }; c.order = null; did = true;
  }
  if (Number.isFinite(order.x) && Number.isFinite(order.z)) {
    c.order = { x: clampEdge(order.x), z: clampEdge(order.z) };
    d.post = { x: c.order.x, z: c.order.z };
    if (!order.attack) { d.cmd = null; c.target = null; }
    did = true;
  }
  if (!did) return { ok: false, reason: 'No such order.' };
  d.frozen = false; d.think = 0; d.rest = 0; d.fleeT = 0;
  sim.events.emit('creature:order', { c, order });
  return { ok: true };
}
