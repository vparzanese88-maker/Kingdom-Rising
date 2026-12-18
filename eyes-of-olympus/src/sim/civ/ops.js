// Civ core · the public operations of ARCHITECTURE §9.2, with exactly those names and signatures.
// `createOps(sim)` returns them bound to one simulation (attached to sim.api in the system init). The named exports of
// this module act on the ACTIVE simulation — the one that most recently ran init/newGame/load/step (there is normally
// exactly one; tests that juggle several should use sim.api).
import * as core from './core.js';
import * as bld from './buildings.js';
import * as trees from './trees.js';
import { defOf, learnRate } from './ctx.js';
import { BUILDING_BY_ID } from '../data/buildings.js';
import { POP_CAP } from './economy.js';
import * as will from './will.js';
import { groundSnapshot, groundSettle } from './ground.js';
import { wallMend } from './walls.js';
import { clearRing } from './council.js';

let active = null;
export function setActiveSim(sim) { active = sim; }

/** Callers pass {byGod}; a bare boolean (an older spelling) is accepted too. */
const optsOf = (o) => (o === true ? { byGod: true } : o && typeof o === 'object' ? o : {});

/** A child born into the player's city (by any hand, a god's blessing included) needs a roof the city can still give. */
function noRoom(sim, o) {
  if (!(o.age === 0) || (o.civId != null && o.civId !== 0)) return false;
  const s = sim.state.civ.stats, pop = Number.isFinite(s.pop) ? s.pop : 0, housing = Number.isFinite(s.housing) ? s.housing : 0;
  return pop >= POP_CAP || pop > housing * 1.15 + 4;
}

function build(sim) {
  const live = () => !!sim.state;
  return {
    /** → Person, or null when a newborn has nowhere to go: the city is at its hard ceiling (POP_CAP) or far past its roofs. */
    spawnPerson: (o) => (live() && !noRoom(sim, o || {}) ? core.spawnPerson(sim, o || {}) : null),
    /** Would a newborn of the player's city be given a home now? (the room spawnPerson checks for age-0 children) */
    roomForNewborn: () => live() && !noRoom(sim, { age: 0, civId: 0 }),
    /** 0..1: how much of a discovery still turns into lore at the city's present learning (diminishing returns). */
    learnRate: () => (live() ? learnRate(sim.state) : 1),
    killPerson: (p, cause, opts) => { if (live()) core.killPerson(sim, p, cause, optsOf(opts)); },
    damagePerson: (p, amount, cause, opts) => { if (live()) core.damagePerson(sim, p, amount, cause, optsOf(opts)); },
    healPerson: (p, amount) => { if (live()) core.healPerson(sim, p, amount); },
    transformPerson: (p, shape) => { if (live()) core.transformPerson(sim, p, shape); },
    revivePerson: (p) => (live() ? core.revivePerson(sim, p) : false),
    /** A living mortal leaves the city's books (exile, secession): spouse, home, job and leadership are released. */
    releasePerson: (p) => { if (live() && p) core.releasePerson(sim, p); },
    /** opts: {civId?, complete?, rot?, data?} — no placement checks; returns null for an unknown type. */
    spawnBuilding: (type, x, z, opts) => (live() ? bld.createBuilding(sim, type, x, z, opts || {}) : null),
    damageBuilding: (b, amount, cause, opts) => { if (live() && b) bld.hurtBuilding(sim, b, amount, cause, !!optsOf(opts).byGod); },
    igniteBuilding: (b, intensity = 0.5) => { if (live() && b) bld.setBurning(sim, b, intensity); },
    extinguishBuilding: (b) => { if (live() && b) bld.douse(sim, b); },
    /** Collapses the building into a ruin; a ruin (or opts.remove) is cleared away entirely. */
    destroyBuilding: (b, cause, opts) => {
      opts = optsOf(opts);
      if (!live() || !b || sim.state.buildings.indexOf(b) < 0) return;
      if (b.status === 'ruin' || (opts && opts.remove) || b.type === 'ruin') bld.removeBuilding(sim, b);
      else bld.ruinBuilding(sim, b, cause || 'destroyed', !!(opts && opts.byGod));
    },
    /** Restore hit points (all of them if amount is omitted). A ruin stands again when fully repaired. */
    repairBuilding: (b, amount) => {
      if (!live() || !b) return;
      if (b.status === 'ruin') {
        if (amount === undefined || amount >= b.maxHp) { b.type = BUILDING_BY_ID[b.type] ? b.type : 'ruin'; b.status = 'site'; bld.finishBuilding(sim, b, true); }
        else { bld.beginRebuild(sim, b); b.hp = Math.min(b.maxHp, b.hp + amount); }
        return;
      }
      const hp0 = b.hp;
      b.hp = Math.min(b.maxHp, b.hp + (amount === undefined ? b.maxHp : Math.max(0, amount)));
      if (b.data.breaches) wallMend(b, b.x, b.z, b.hp - hp0);   // a ring wall's battered sections, whole again with its hit points
      b.data.shift = 0;
    },
    completeBuilding: (b) => { if (live() && b && b.status !== 'ruin') bld.finishBuilding(sim, b, true); },
    /** Instantly replace the building by the next step of its upgrade chain. False if it has none. */
    upgradeBuilding: (b) => {
      if (!(live() && b && defOf(b).upTo)) return false;
      const ok = bld.beginUpgrade(sim, b, true);
      if (ok && defOf(b).shape === 'ring') clearRing(sim, b);        // the raised wall's line, clear of the town's works
      return ok;
    },
    addResource: (kind, amount) => (live() ? core.addResource(sim, kind, amount) : 0),
    /** Living people only, unless includeDead is true (corpses linger ~2 days). */
    peopleInRadius: (x, z, r, filter, includeDead) => (live() ? core.peopleInRadius(sim, x, z, r, filter, includeDead) : []),
    buildingsInRadius: (x, z, r, filter) => (live() ? core.buildingsInRadius(sim, x, z, r, filter) : []),
    nearestPerson: (x, z, maxR, filter, includeDead) => (live() ? core.nearestPerson(sim, x, z, maxR, filter, includeDead) : null),
    nearestBuilding: (x, z, maxR, filter) => (live() ? core.nearestBuilding(sim, x, z, maxR, filter) : null),
    treesInRadius: (x, z, r) => (live() ? trees.treesInRadius(sim, x, z, r) : []),
    addTree: (kind, x, z, scale) => (live() ? trees.addTree(sim, kind, x, z, scale) : null),
    removeTree: (t) => { if (live()) trees.removeTree(sim, t); },
    igniteTree: (t) => { if (live()) trees.igniteTree(sim, t); },
    killTree: (t) => { if (live()) trees.killTree(sim, t); },
    growTrees: (x, z, r, n, kind) => (live() ? trees.growTrees(sim, x, z, r, n, kind) : 0),
    addNode: (kind, x, z, amount, r) => (live() ? core.addNode(sim, kind, x, z, amount, r) : null),
    getById: (kind, id) => (live() ? core.getById(sim, kind, id) : null),
    logEvent: (text, kind, x, z) => { if (live()) core.logEvent(sim, text, kind, x, z); },
    isHostileToCiv: (entity) => (live() ? core.isHostileToCiv(sim, entity) : false),

    // ── the god's hand in the city (will.js): no cooldown, no cost to the god ──
    /** Could `type` stand at (x,z) turned by rot? Without x,z: may the city build this type at all now? → {ok, reason?} */
    canPlace: (type, x, z, rot) => (live() ? will.canPlace(sim, type, x, z, rot) : { ok: false, reason: 'There is no world.' }),
    /** A sacred plan: a site the city builds first, with its own hands and stores. → {ok, reason?, id?} */
    ordainBuilding: (type, x, z, rot) => (live() ? will.ordainBuilding(sim, type, x, z, rot) : { ok: false, reason: 'There is no world.' }),
    /** Raised complete at once by divine will, free to the city (a Wonder deed, XP). → {ok, reason?, id?} */
    raiseBuilding: (type, x, z, rot) => (live() ? will.raiseBuilding(sim, type, x, z, rot) : { ok: false, reason: 'There is no world.' }),
    /** A road from A to B (ends snap to road ends within 10 m). opts {raise?, snap?} → {ok, reason?, id?, segments?} */
    layRoad: (ax, az, bx, bz, opts) => (live() ? will.layRoad(sim, ax, az, bx, bz, opts || {}) : { ok: false, reason: 'There is no world.' }),
    canLayRoad: (ax, az, bx, bz, opts) => (live() ? will.canLayRoad(sim, ax, az, bx, bz, opts || {}) : { ok: false, reason: 'There is no world.' }),
    /** The nearest road end within r of (x,z) → {x, z, snapped} */
    snapRoad: (x, z, r) => (live() ? will.snapRoad(sim, x, z, r) : { x, z, snapped: false }),
    /** The god's emphasis on the council: {food, housing, faith, defence, knowledge, trade, beauty} each 0..3 (1 = their own judgement). */
    setCouncilWeights: (w) => (live() ? will.setCouncilWeights(sim, w) : { ok: false }),
    /** "Leave them be": the council decides everything itself again. */
    setLeaveBe: (on) => (live() ? will.setLeaveBe(sim, on) : { ok: false }),
    councilView: () => (live() ? will.councilView(sim) : null),
    buildCatalog: () => (live() ? will.buildCatalog(sim) : []),
    buildReach: () => (live() ? will.buildReach(sim) : 0),
    /** The citizens tear it down (a site is abandoned with its materials returned; a ruin is cleared). */
    demolish: (b) => (live() ? will.demolish(sim, b) : { ok: false }),
    cancelDemolish: (b) => (live() ? will.cancelDemolish(sim, b) : { ok: false }),
    /** Raise it at once to the next form of its upgrade chain, if the age allows. */
    upgradeNow: (b) => (live() ? will.upgradeNow(sim, b) : { ok: false }),
    upgradeInfo: (b) => (live() ? will.upgradeInfo(sim, b) : { ok: false }),
    /** Mend (or rebuild, or hurry) this one before anything else. */
    prioritiseRepair: (b) => (live() ? will.prioritiseRepair(sim, b) : { ok: false }),

    // ── ground that gives way under the long works (ground.js): the god's land-shaping asks before and after ──
    /** The ground under every road and wall line the circle reaches, before the land moves → snapshot|null. */
    groundSnapshot: (x, z, r) => (live() ? groundSnapshot(sim, x, z, r) : null),
    /** After it moved: sunk roads are taken up; → {roads, walls: [b]} the walls whose ground sank (the caller ruins them). */
    groundSettle: (snap) => (live() ? groundSettle(sim, snap) : { roads: 0, walls: [] }),
  };
}
/** The ops bound to one simulation (cached on it). */
export function createOps(sim) { return sim._civOps || (sim._civOps = build(sim)); }

const on = (name) => (...args) => { if (!active) throw new Error(`civ ops: no active simulation (${name})`); return createOps(active)[name](...args); };
export const spawnPerson = on('spawnPerson');
export const killPerson = on('killPerson');
export const damagePerson = on('damagePerson');
export const healPerson = on('healPerson');
export const transformPerson = on('transformPerson');
export const revivePerson = on('revivePerson');
export const spawnBuilding = on('spawnBuilding');
export const damageBuilding = on('damageBuilding');
export const igniteBuilding = on('igniteBuilding');
export const extinguishBuilding = on('extinguishBuilding');
export const destroyBuilding = on('destroyBuilding');
export const repairBuilding = on('repairBuilding');
export const completeBuilding = on('completeBuilding');
export const upgradeBuilding = on('upgradeBuilding');
export const addResource = on('addResource');
export const peopleInRadius = on('peopleInRadius');
export const buildingsInRadius = on('buildingsInRadius');
export const nearestPerson = on('nearestPerson');
export const nearestBuilding = on('nearestBuilding');
export const treesInRadius = on('treesInRadius');
export const addTree = on('addTree');
export const removeTree = on('removeTree');
export const igniteTree = on('igniteTree');
export const killTree = on('killTree');
export const growTrees = on('growTrees');
export const addNode = on('addNode');
export const getById = on('getById');
export const logEvent = on('logEvent');
export const isHostileToCiv = on('isHostileToCiv');
