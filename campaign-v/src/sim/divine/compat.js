// DIVINE — the ONE place where the god's powers and hazards reach into other owners' territory.
//
// Every operation here calls the documented cross-module function on `sim.api` (ARCHITECTURE 9.2) when its owner has
// attached it, and otherwise performs the smallest schema-true mutation of the state that has the same meaning — so the
// powers and hazards work standalone (unit tests, half-built neighbours) and with the full simulation alike.
// The api is looked up at CALL time: neighbours attach their functions in their own init(), in any order.
//
// Events emitted by the fallbacks only (the real owners emit their own): 'person:died', 'person:spawned',
// 'building:added', 'building:changed', 'creature:spawned', 'creature:died', 'weather:changed', 'lightning', 'impact',
// 'form:changed', 'log', and 'world:nodesChanged' {} when a resource node is pushed directly.
// PURE JS. Deterministic (sim.rng only).
import { heightAt, WORLD } from '../world.js';
import { newId } from '../state.js';
import { BUILDING_BY_ID } from '../data/buildings.js';
import { CREATURE_BY_ID, FAUNA_BY_ID } from '../data/creatures.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const fin = (v, d = 0) => (typeof v === 'number' && v === v && v !== Infinity && v !== -Infinity ? v : d);
const EDGE = WORLD.HALF - 4;

// Immediate look of each forced weather kind when no weather system is present (it would ease these in itself).
const WEATHER_LOOK = {
  clear: { cloud: 0.12, rain: 0, snow: 0, fog: 0, lightning: 0, wind: 3 },
  cloudy: { cloud: 0.7, rain: 0, snow: 0, fog: 0, lightning: 0, wind: 4 },
  rain: { cloud: 0.85, rain: 0.7, snow: 0, fog: 0.1, lightning: 0, wind: 5 },
  storm: { cloud: 1, rain: 1, snow: 0, fog: 0.15, lightning: 0.8, wind: 16 },
  snow: { cloud: 0.9, rain: 0, snow: 0.8, fog: 0.2, lightning: 0, wind: 7 },
  fog: { cloud: 0.6, rain: 0, snow: 0, fog: 0.9, lightning: 0, wind: 1 },
  drought: { cloud: 0.02, rain: 0, snow: 0, fog: 0, lightning: 0, wind: 2 },
  ash: { cloud: 0.9, rain: 0, snow: 0, fog: 0.35, lightning: 0.1, wind: 4 },
};

/**
 * Build the operations object for one Simulation.
 * @param {import('../sim.js').Simulation} sim
 */
export function createOps(sim) {
  /** runtime-only accumulator for the half-second fallback upkeep */
  let slowT = 0;
  const S = () => sim.state;
  const emit = (type, payload) => sim.events.emit(type, payload);
  const inR = (e, x, z, r) => { const dx = e.x - x, dz = e.z - z; return dx * dx + dz * dz <= r * r; };
  function scan(list, x, z, r, filter) {
    const out = [];
    if (!list) return out;
    for (let i = 0; i < list.length; i++) { const e = list[i]; if (e && inR(e, x, z, r) && (!filter || filter(e))) out.push(e); }
    return out;
  }
  let treesTouched = false;

  const ops = {
    // ── queries (living things only, unless stated) ────────────────────────────────────────────────
    people(x, z, r, filter) {
      const f = sim.api.peopleInRadius;
      const list = f ? f(x, z, r, filter) : scan(S().people, x, z, r, filter);
      return Array.isArray(list) ? list : [];
    },
    /** Recently dead mortals still lying in the world (always a direct scan: the civ query returns the living). */
    corpses(x, z, r) { return scan(S().people, x, z, r, (p) => !p.alive && !p.lost); },
    buildings(x, z, r, filter) {
      const f = sim.api.buildingsInRadius;
      const list = f ? f(x, z, r, filter) : scan(S().buildings, x, z, r, filter);
      return Array.isArray(list) ? list : [];
    },
    creatures(x, z, r, filter) {
      const f = sim.api.creaturesInRadius;
      const list = f ? f(x, z, r, filter) : scan(S().creatures, x, z, r, filter);
      return Array.isArray(list) ? list : [];
    },
    fauna(x, z, r, filter) {
      const f = sim.api.faunaInRadius;
      const list = f ? f(x, z, r, filter) : scan(S().fauna, x, z, r, filter);
      return Array.isArray(list) ? list : [];
    },
    trees(x, z, r) {
      const f = sim.api.treesInRadius;
      const list = f ? f(x, z, r) : scan(S().world.trees, x, z, r);
      return Array.isArray(list) ? list : [];
    },
    getById(kind, id) {
      if (sim.api.getById) return sim.api.getById(kind, id) || null;
      const st = S();
      const list = kind === 'person' ? st.people : kind === 'building' ? st.buildings : kind === 'creature' ? st.creatures
        : kind === 'fauna' ? st.fauna : kind === 'rival' ? st.rivals : kind === 'hazard' ? st.hazards : kind === 'prayer' ? st.prayers : null;
      if (!list) return null;
      for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
      return null;
    },
    /** Raiders, ravaging creatures and predators. */
    isHostile(e) {
      if (!e) return false;
      if (sim.api.isHostileToCiv) return !!sim.api.isHostileToCiv(e);
      if (e.role !== undefined) return e.civId !== 0 && (e.role === 'raider' || e.role === 'soldier');
      if (e.stance !== undefined) return e.stance === 'ravage' || e.owner === 'titan';
      const fd = FAUNA_BY_ID[e.type];
      return !!(fd && fd.predator);
    },

    // ── mortals ────────────────────────────────────────────────────────────────────────────────────
    killPerson(p, cause, byGod) {
      if (!p || !p.alive) return;
      if (sim.api.killPerson) { sim.api.killPerson(p, cause, { byGod: !!byGod }); return; }
      p.alive = false; p.health = 0; p.anim = 'dead'; p.speed = 0; p.burning = 0; p.urge = null; p.carry = null;
      p.deadT = S().time.t; p.cause = cause;
      if (p.civId === 0) S().civ.stats.deaths = fin(S().civ.stats.deaths) + 1;
      emit('person:died', { p, cause, byGod: !!byGod });
    },
    damagePerson(p, amount, cause, byGod) {
      if (!p || !p.alive || !(amount > 0)) return;
      if (sim.api.damagePerson) { sim.api.damagePerson(p, amount, cause, { byGod: !!byGod }); return; }
      p.health = fin(p.health, 100) - amount;
      if (p.health <= 0) ops.killPerson(p, cause, byGod);
    },
    healPerson(p, amount) {
      if (!p || !p.alive) return;
      if (sim.api.healPerson) { sim.api.healPerson(p, amount); return; }
      p.health = clamp(fin(p.health, 100) + amount, 0, 100);
    },
    transformPerson(p, shape) {
      if (!p || !p.alive) return;
      if (sim.api.transformPerson) { sim.api.transformPerson(p, shape || null); return; }
      p.shape = shape || null; p.speed = 0; p.urge = null; p.carry = null; p.anim = 'idle';
      p.task = shape === 'stone' ? 'turned to stone' : shape === 'tree' ? 'rooted as a tree' : shape === 'beast' ? 'running as a beast' : 'restored';
    },
    revivePerson(p) {
      if (!p || p.alive) return false;
      if (sim.api.revivePerson) return !!sim.api.revivePerson(p);
      p.alive = true; p.health = 60; p.hunger = Math.min(fin(p.hunger), 40); p.sick = 0; p.burning = 0; p.anim = 'idle'; p.deadT = 0;
      p.cause = undefined; p.task = 'called back from the dead'; p.tx = p.x; p.tz = p.z;
      emit('person:spawned', { p });
      return true;
    },
    /** Would the player's city give a newborn a home now? (the civ core's room rule; without the civ core nobody refuses) */
    roomForChild() {
      return sim.api.roomForNewborn ? !!sim.api.roomForNewborn() : true;
    },
    /** 0..1: the civ core's diminishing returns of study (1 without the civ core). */
    learnRate() {
      const r = sim.api.learnRate ? sim.api.learnRate() : 1;
      return Number.isFinite(r) ? clamp(r, 0, 1) : 1;
    },
    /** A newborn (Blessing of the Hearth). */
    spawnChild(x, z, homeId) {
      if (sim.api.spawnPerson) return sim.api.spawnPerson({ x, z, civId: 0, age: 0, role: 'child', homeId: homeId ?? null }) || null;
      const st = S(), rng = sim.rng;
      const p = { id: newId(st), civId: 0, x, z, heading: rng.range(0, 6.28), speed: 0, sex: rng.chance(0.5) ? 'm' : 'f', age: 0, role: 'child', task: 'newborn', anim: 'idle',
        health: 100, hunger: 10, faith: 60, fear: 0, homeId: homeId ?? null, workId: null, tx: x, tz: z, carry: null, sick: 0, burning: 0, hero: false, name: 'Child of the Hearth',
        look: { skin: rng.int(0, 5), hair: rng.int(0, 5), cloth: rng.int(0, 4), height: rng.range(0.92, 1.08), build: rng.range(0.92, 1.08) },
        urge: null, shape: null, alive: true, deadT: 0 };
      st.people.push(p); st.civ.stats.births = fin(st.civ.stats.births) + 1;
      emit('person:spawned', { p });
      return p;
    },
    infect(p, severity, opts) {
      if (!p || !p.alive) return;
      if (sim.api.infectPerson) { sim.api.infectPerson(p, severity, opts); return; }
      p.sick = Math.max(fin(p.sick), fin(severity, 1));
    },
    cure(p) {
      if (!p) return;
      if (sim.api.curePerson) { sim.api.curePerson(p); return; }
      p.sick = 0;
    },
    /** area {x,z,r} or null for everyone; people of civ 0. */
    adjustFaith(area, dFaith, dFear) {
      if (sim.api.adjustFaith) { sim.api.adjustFaith(area, dFaith, dFear); return; }
      const P = S().people;
      for (let i = 0; i < P.length; i++) {
        const p = P[i];
        if (!p.alive || p.civId !== 0 || (area && !inR(p, area.x, area.z, area.r))) continue;
        p.faith = clamp(fin(p.faith) + fin(dFaith), 0, 100); p.fear = clamp(fin(p.fear) + fin(dFear), 0, 100);
      }
    },
    /**
     * The pull on hearts that a CAST itself exerts (as opposed to an aura working on them over time). Every cast also
     * announces a 'deed'; when the living world is present it works out from that deed who saw it, who heard of it and
     * what they made of it — so nothing is applied here and no deed is ever felt twice. Standalone, this is the whole effect.
     */
    sway(area, dFaith, dFear) {
      if (sim.api.adjustFaith) return;
      ops.adjustFaith(area, dFaith, dFear);
    },
    /** True when another module reads the god's deeds and moves mortal hearts by them (see sway). */
    heartsFollowDeeds() { return !!sim.api.adjustFaith; },
    /** Lay a spell on the war-bands in a circle (r null = everywhere): {kind:'love'|'mist'}. Returns how many. */
    swayRaids(x, z, r, spell) { return sim.api.swayRaids ? sim.api.swayRaids(x, z, r, { ...spell, byGod: true }) : 0; },
    adjustRival(id, patch) {
      if (sim.api.adjustRival) { sim.api.adjustRival(id, patch); return; }
      const r = (S().rivals || []).find((v) => v.id === id);
      if (!r) return;
      if (patch.attitude !== undefined) r.attitude = clamp(fin(r.attitude) + patch.attitude, -100, 100);
      if (patch.pop !== undefined) { r.pop = Math.max(0, fin(patch.pop)); if (r.pop <= 0) { r.alive = false; r.relation = 'destroyed'; } }
      if (patch.relation !== undefined) { r.relation = patch.relation; if (patch.relation === 'destroyed') r.alive = false; }
    },

    // ── buildings ──────────────────────────────────────────────────────────────────────────────────
    damageBuilding(b, amount, cause, byGod) {
      if (!b || b.status === 'ruin' || !(amount > 0)) return;
      if (sim.api.damageBuilding) { sim.api.damageBuilding(b, amount, cause, { byGod: !!byGod }); return; }
      b.hp = fin(b.hp) - amount;
      if (b.hp <= 0) ops.destroyBuilding(b, cause, byGod);
    },
    destroyBuilding(b, cause, byGod) {
      if (!b || b.status === 'ruin') return;
      if (sim.api.destroyBuilding) { sim.api.destroyBuilding(b, cause, { byGod: !!byGod }); return; }
      b.hp = 0; b.status = 'ruin'; b.fire = 0;
      emit('building:changed', { b });
    },
    igniteBuilding(b, intensity) {
      if (!b || b.status === 'ruin') return;
      if (sim.api.igniteBuilding) { sim.api.igniteBuilding(b, intensity); return; }
      const was = b.status;
      b.status = 'burning'; b.fire = clamp(Math.max(fin(b.fire), fin(intensity, 0.5)), 0, 1);
      if (was !== 'burning') emit('building:changed', { b });
    },
    extinguishBuilding(b) {
      if (!b || b.status !== 'burning') return;
      if (sim.api.extinguishBuilding) { sim.api.extinguishBuilding(b); return; }
      b.status = fin(b.progress, 1) < 1 ? 'site' : 'active'; b.fire = 0;
      emit('building:changed', { b });
    },
    repairBuilding(b, amount) {
      if (!b) return;
      if (sim.api.repairBuilding) { sim.api.repairBuilding(b, amount); return; }
      const max = fin(b.maxHp, 1);
      b.hp = amount === undefined ? max : Math.min(max, fin(b.hp) + amount);
      if ((b.status === 'ruin' || b.status === 'burning') && b.hp > 0) { b.status = fin(b.progress, 1) < 1 ? 'site' : 'active'; b.fire = 0; }
      emit('building:changed', { b });
    },
    completeBuilding(b) {
      if (!b) return;
      if (sim.api.completeBuilding) { sim.api.completeBuilding(b); return; }
      b.progress = 1; b.hp = fin(b.maxHp, b.hp); if (b.status === 'site') b.status = 'active';
      emit('building:changed', { b });
    },
    upgradeBuilding(b) {
      if (!b || b.status === 'ruin') return false;
      if (sim.api.upgradeBuilding) return !!sim.api.upgradeBuilding(b);
      const def = BUILDING_BY_ID[b.type], next = def && def.upTo ? BUILDING_BY_ID[def.upTo] : null;
      if (!next || next.age > S().civ.age) return false;
      b.type = next.id; b.maxHp = next.hp; b.hp = next.hp; b.progress = 1; if (b.status === 'site') b.status = 'active';
      emit('building:changed', { b });
      return true;
    },
    spawnBuilding(type, x, z, o = {}) {
      if (sim.api.spawnBuilding) return sim.api.spawnBuilding(type, x, z, o) || null;
      const st = S(), def = BUILDING_BY_ID[type];
      if (!def) return null;
      const complete = o.complete !== false;
      const b = { id: newId(st), type, civId: o.civId ?? 0, x, z, y: heightAt(st.world, x, z), rot: fin(o.rot), progress: complete ? 1 : 0, hp: complete ? def.hp : def.hp * 0.2, maxHp: def.hp,
        status: complete ? 'active' : 'site', fire: 0, seed: Math.floor(sim.rng.next() * 1e9), blessedUntil: 0, data: { ...(o.data || {}) } };
      st.buildings.push(b);
      emit('building:added', { b });
      return b;
    },
    addResource(kind, amount) {
      if (sim.api.addResource) return sim.api.addResource(kind, amount);
      const res = S().civ.res;
      if (!(kind in res)) return 0;
      res[kind] = Math.max(0, fin(res[kind]) + fin(amount));
      return res[kind];
    },

    // ── trees and nodes ────────────────────────────────────────────────────────────────────────────
    addTree(kind, x, z, scale) {
      treesTouched = true;
      if (sim.api.addTree) return sim.api.addTree(kind, x, z, scale) || null;
      const st = S();
      const t = { id: newId(st), x, z, kind, scale: clamp(fin(scale, 0.4), 0.2, 1.6), state: 0 };
      st.world.trees.push(t);
      return t;
    },
    /** Remove many trees at once (one pass over the forest in the fallback). */
    removeTrees(list) {
      if (!list || !list.length) return;
      treesTouched = true;
      if (sim.api.removeTree) { for (let i = 0; i < list.length; i++) sim.api.removeTree(list[i]); return; }
      const gone = new Set(list), T = S().world.trees;
      let w = 0;
      for (let i = 0; i < T.length; i++) if (!gone.has(T[i])) T[w++] = T[i];
      T.length = w;
    },
    igniteTree(t) {
      if (!t || t.state !== 0) return;
      treesTouched = true;
      if (sim.api.igniteTree) { sim.api.igniteTree(t); return; }
      t.state = 1;
    },
    /** A living or burning tree becomes a dead snag. */
    killTree(t) {
      if (!t || t.state >= 2) return;
      treesTouched = true;
      if (sim.api.killTree) { sim.api.killTree(t); return; }
      t.state = 2;
    },
    /** Direct tree edits that have no civ op (saplings thickening, snags greening again). */
    touchTrees() { treesTouched = true; },
    growTrees(x, z, r, n, kind) {
      if (!(n > 0)) return 0;
      treesTouched = true;
      if (sim.api.growTrees) return fin(sim.api.growTrees(x, z, r, n, kind));
      const st = S(), w = st.world, rng = sim.rng;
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
      return added;
    },
    /** Bump world.treeVersion and announce, once, if any tree op ran since the last flush. */
    flushTrees() {
      if (!treesTouched) return;
      treesTouched = false;
      const st = S(); if (!st) return;
      st.world.treeVersion++;
      emit('world:treesChanged', {});
    },
    addNode(kind, x, z, amount, r) {
      if (sim.api.addNode) return sim.api.addNode(kind, x, z, amount, r) || null;
      const st = S();
      const n = { id: newId(st), x, z, kind, amount: fin(amount, 100), r: fin(r, 8) };
      st.world.nodes.push(n);
      emit('world:nodesChanged', {});
      return n;
    },

    // ── fauna ──────────────────────────────────────────────────────────────────────────────────────
    spawnFauna(type, x, z, n, o = {}) {
      if (sim.api.spawnFauna) return sim.api.spawnFauna(type, x, z, n, o) || [];
      const st = S(), def = FAUNA_BY_ID[type], rng = sim.rng, out = [];
      if (!def) return out;
      const herd = o.herd ?? newId(st);
      for (let i = 0; i < n; i++) {
        const [dx, dz] = rng.disc(10 + n), px = clamp(x + dx, -EDGE, EDGE), pz = clamp(z + dz, -EDGE, EDGE);
        const f = { id: newId(st), type, x: px, z: pz, y: Math.max(heightAt(st.world, px, pz), st.world.seaLevel), heading: rng.range(0, 6.28), speed: 0, anim: 'idle', hp: def.hp, herd, alive: true, deadT: 0, penId: o.penId ?? null };
        st.fauna.push(f); out.push(f);
      }
      return out;
    },
    killFauna(f, cause) {
      if (!f || !f.alive) return;
      if (sim.api.killFauna) { sim.api.killFauna(f, cause); return; }
      f.alive = false; f.hp = 0; f.anim = 'dead'; f.speed = 0; f.deadT = S().time.t;
    },

    // ── creatures ──────────────────────────────────────────────────────────────────────────────────
    /**
     * o: {owner, stance, scale, count, data}. Menagerie (size) and Shepherd of Monsters (hardier guards) belong to the
     * creature module, which applies them itself; the fallback applies the same two rules so numbers agree either way.
     */
    spawnCreature(type, x, z, o = {}) {
      if (sim.api.spawnCreature) return sim.api.spawnCreature(type, x, z, o) || null;
      const st = S(), def = CREATURE_BY_ID[type], rng = sim.rng;
      if (!def) return null;
      const asp = st.god.aspects || {}, mine = o.owner === 'god';
      const n = clamp(Math.round(fin(o.count, def.pack || 1)), 1, 40);
      const scale = clamp(fin(o.scale, 1), 0.2, 4) * (mine ? 1 + 0.2 * fin(asp.menagerie) : 1);
      const stance = o.stance || def.temper;
      const hp = Math.max(1, Math.round(def.hp * scale * (mine && stance === 'guard' ? 1 + 0.25 * fin(asp.shepherd) : 1)));
      let first = null;
      for (let i = 0; i < n; i++) {
        const [dx, dz] = i ? rng.disc(8 + def.height * 2) : [0, 0];
        const px = clamp(x + dx, -EDGE, EDGE), pz = clamp(z + dz, -EDGE, EDGE);
        const ground = Math.max(heightAt(st.world, px, pz), st.world.seaLevel);
        const fly = def.loco === 'fly', swim = def.loco === 'swim';
        const c = { id: newId(st), type, x: px, z: pz, y: swim ? st.world.seaLevel : ground + (fly ? def.height * 2 + 12 : 0), heading: rng.range(0, 6.28), speed: 0,
          stance, owner: o.owner || 'wild', hp, maxHp: hp, scale, anim: fly ? 'fly' : swim ? 'swim' : 'idle', target: null, order: null,
          homeX: px, homeZ: pz, possessed: false, alive: true, deadT: 0, bornT: st.time.t, data: { ...(o.data || {}) } };
        st.creatures.push(c);
        emit('creature:spawned', { c });
        if (!first) first = c;
      }
      return first;
    },
    killCreature(c, cause, byGod) {
      if (!c || !c.alive) return;
      if (sim.api.killCreature) { sim.api.killCreature(c, cause, { byGod: !!byGod }); return; }
      c.alive = false; c.hp = 0; c.anim = 'die'; c.speed = 0; c.target = null; c.order = null; c.deadT = S().time.t;
      const god = S().god;
      if (c.possessed) { c.possessed = false; if (god.form && god.form.creatureId === c.id) { god.form = null; emit('form:changed', { form: null }); } }
      emit('creature:died', { c });
    },
    damageCreature(c, amount, cause, byGod) {
      if (!c || !c.alive || !(amount > 0)) return;
      if (sim.api.damageCreature) { sim.api.damageCreature(c, amount, cause, { byGod: !!byGod }); return; }
      c.hp = fin(c.hp) - amount;
      if (c.hp <= 0) ops.killCreature(c, cause, byGod);
    },
    /** Why the god's word ('banish' | 'possess') does not take this creature now, or null (the beasts module decides). */
    creatureRefuses(c, what) {
      if (sim.api.creatureRefuses) { try { return sim.api.creatureRefuses(c, what) || null; } catch (e) { return null; } }
      return null;
    },
    banishCreature(c) {
      if (!c || !c.alive) return;
      if (sim.api.banishCreature) { sim.api.banishCreature(c); return; }
      c.data = c.data || {}; c.data.banished = true;
      ops.killCreature(c, 'banished', true);
    },
    possess(c) {
      if (!c || !c.alive) return { ok: false, reason: 'Nothing to possess' };
      if (sim.api.possess) return sim.api.possess(c.id) || { ok: false };
      const st = S();
      if (st.god.form && st.god.form.creatureId != null) { const old = ops.getById('creature', st.god.form.creatureId); if (old) old.possessed = false; }
      c.possessed = true;
      st.god.form = { kind: 'creature', type: c.type, creatureId: c.id, x: c.x, y: c.y, z: c.z, heading: fin(c.heading), pitch: 0, vx: 0, vy: 0, vz: 0, anim: 'idle', grounded: true, actT: st.time.t };
      emit('form:changed', { form: st.god.form });
      return { ok: true };
    },

    // ── weather ────────────────────────────────────────────────────────────────────────────────────
    setWeather(kind, duration) {
      // the divine module only ever sets weather at the god's word: mark it so (a god's fire yields only to the god's rain)
      if (sim.api.setWeather) { sim.api.setWeather(kind, duration, { byGod: true }); return; }
      const st = S(), W = st.weather, look = WEATHER_LOOK[kind] || WEATHER_LOOK.clear, was = W.kind;
      W.forced = { kind, until: st.time.t + (duration > 0 ? duration : 0), byGod: true };
      W.kind = kind;
      W.cloud = look.cloud; W.rain = look.rain; W.snow = look.snow; W.fog = look.fog; W.lightning = look.lightning; W.wind = look.wind;
      if (kind === 'clear' || kind === 'rain' || kind === 'storm') W.drought = 0;
      if (kind === 'drought') W.drought = 1;
      if (was !== kind) emit('weather:changed', { kind });
    },
    clearForcedWeather() {
      if (sim.api.clearForcedWeather) { sim.api.clearForcedWeather(); return; }
      const W = S().weather;
      if (W.forced) { W.forced = null; ops.setWeather('clear', 0); W.forced = null; }
    },
    /** The one place a bolt lands when the weather system is present; otherwise just the flash and the bang. */
    strikeLightning(x, z, o = {}) {
      if (sim.api.strikeLightning) {
        const hit = sim.api.strikeLightning(x, z, o);
        if (hit && fin(hit.x, NaN) === hit.x) return hit;
      } else {
        const w = S().world, y = Math.max(heightAt(w, x, z), w.seaLevel);
        emit('lightning', { x, y, z, big: !!o.big });
        emit('impact', { kind: 'bolt', x, y, z, r: o.big ? 30 : 12 });
      }
      const w = S().world;
      return { x, y: Math.max(heightAt(w, x, z), w.seaLevel), z };
    },

    // ── misc ───────────────────────────────────────────────────────────────────────────────────────
    log(text, kind, x, z) {
      if (sim.api.logEvent) { sim.api.logEvent(text, kind, x, z); return; }
      const st = S();
      st.log.push({ day: st.time.day, year: st.time.year, text, kind });
      if (st.log.length > 200) st.log.splice(0, st.log.length - 200);
      emit('log', { text, kind, x, z });
    },
    /**
     * Upkeep the real owners would do, so the module is whole on its own: forced weather lapsing and wet/dry ground when
     * there is no weather system; lapsed civ.mods, burning roofs and burning people when there is no civ core.
     * Cheap; called once per sim step.
     */
    stepFallbacks(dt) {
      const st = S(), W = st.weather, t = st.time.t;
      if (!sim.api.setWeather) {
        if (W.forced && t > W.forced.until) { W.forced = null; ops.setWeather('clear', 0); W.forced = null; }
        const wet = W.rain > 0.05 ? 1 : 0;
        W.wetness = clamp(fin(W.wetness) + (wet ? W.rain * 0.05 : -0.008) * dt, 0, 1);
      }
      if (sim.api.igniteBuilding && sim.api.damagePerson) return;
      slowT += dt;
      if (slowT < 0.5) return;
      const k = slowT; slowT = 0;
      const mods = st.civ.mods;
      for (const key in mods) if (mods[key] && mods[key].until !== undefined && mods[key].until < t) delete mods[key];
      if (!sim.api.igniteBuilding) {
        const B = st.buildings, rain = fin(W.rain);
        for (let i = 0; i < B.length; i++) {
          const b = B[i];
          if (b.status !== 'burning') continue;
          // a roof burns down in about a minute; steady rain puts it out
          b.fire = clamp(fin(b.fire, 0.5) + (0.03 - rain * 0.3) * k, 0, 1);
          if (b.fire <= 0) { ops.extinguishBuilding(b); continue; }
          ops.damageBuilding(b, fin(b.maxHp, 100) * 0.03 * b.fire * k + 2 * k, 'fire', false);
        }
      }
      if (!sim.api.damagePerson) {
        const P = st.people;
        for (let i = 0; i < P.length; i++) {
          const p = P[i];
          if (!p.alive || !(p.burning > 0)) continue;
          p.burning = Math.max(0, p.burning - k);
          ops.damagePerson(p, 5 * k, 'fire', false);
        }
      }
    },
  };
  return ops;
}
