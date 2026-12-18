// Civ core · runtime context. Everything here is DERIVED from the state (indices, spatial hashes, caches) and is never
// saved: it is rebuilt lazily whenever sim.state is replaced (new game / load). PURE JS.
import { WORLD, heightAt } from '../world.js';
import { TIME } from '../data/ages.js';
import { BUILDING_BY_ID } from '../data/buildings.js';
import { PEOPLE_BY_ID } from '../data/peoples.js';

export const DAY = TIME.DAY_SECONDS;
/** Cell size / cells per edge of the people spatial hash. */
export const PG = 32, PGN = WORLD.SIZE / PG;
/** Deepest water a walker will wade through (metres). */
export const WADE = 1.1;

/** The context for a simulation (created on demand, replaced with the state). */
export function ctxOf(sim) {
  let c = sim._civ;
  if (!c || c.state !== sim.state) c = sim._civ = makeCtx(sim);
  return c;
}

function makeCtx(sim) {
  const grid = new Array(PGN * PGN);
  for (let i = 0; i < grid.length; i++) grid[i] = [];
  return {
    state: sim.state,
    pById: new Map(), pIndexed: -1,          // person id → person (lazily re-indexed when the array length changes)
    bById: new Map(), bIndexed: -1,
    grid, gridLen: -1, gridT: -1,            // people spatial hash (all civs), rebuilt twice a sim-second
    lists: null, bDirty: true,               // per-type building lists (see lists())
    walk: null, walkBack: null, walkJob: null, walkDirty: true, walkT: -1e9, // reachability / path tree from the city centre
    roadGrid: null, roadsDirty: true, roadsSig: '',
    trees: null,                             // tree spatial index (trees.js)
    treePending: false, treeSteps: 1000,
    nodesByKind: null, nodeCount: -1,
    danger: [],                              // hostile things near the city this second: {e, kind: 'person'|'creature'|'fauna', r: its reach (m), dread: no spear can answer it}
    selfSculpt: 0,                           // >0 while the civ core itself edits terrain (terraces)
    tick: 0,
    t1: 0, t2: 0, tCouncil: 0, tAssign: 0, tRoles: 0, tDay: -1, tFire: 0, tTreeFire: 0, tGrid: 0,
    occ: new Map(),                          // house id → occupants
    staff: new Map(),                        // building id → workers
    fighters: new Map(),                     // burning building id → citizens fighting the fire this second
    prodAcc: { food: 0 }, prodT: 0, foodRate: 0,
    snapshot: null,
    instant: false,                          // true while debug.setAge is laying out a city
    crew: new Map(),                         // site id → builders heading there (reset by the council)
    handNeed: null,                          // what idle hands should gather: 'food' | 'wood' | 'stone' | … | null
    fed: 1, healRate: 1, speedMod: 1,        // refreshed by the economy every second
    fires: [], fireCrew: new Map(),          // burning buildings citizens may run to
  };
}

export const defOf = (b) => BUILDING_BY_ID[b.type] || BUILDING_BY_ID.ruin;
export const peopleDef = (state) => PEOPLE_BY_ID[state.civ.peopleId] || PEOPLE_BY_ID.pedioi;
/** People bonus multiplier for a key (1 when the people have none). */
export const bonusOf = (state, key) => { const b = peopleDef(state).bonus; return b && b[key] ? b[key] : 1; };

/** Product of a multiplier key over all live civ.mods entries. */
export function modOf(state, key) {
  const mods = state.civ.mods;
  let m = 1;
  for (const k in mods) { const e = mods[k]; if (e && typeof e[key] === 'number' && !(e.until < state.time.t)) m *= e[key]; }
  return m > 0 ? m : 0;
}

export function personById(sim, id) {
  const ctx = ctxOf(sim), arr = sim.state.people;
  if (ctx.pIndexed !== arr.length) {
    ctx.pById.clear();
    for (let i = 0; i < arr.length; i++) ctx.pById.set(arr[i].id, arr[i]);
    ctx.pIndexed = arr.length;
  }
  return ctx.pById.get(id) || null;
}
export function buildingById(sim, id) {
  const ctx = ctxOf(sim), arr = sim.state.buildings;
  if (ctx.bIndexed !== arr.length) {
    ctx.bById.clear();
    for (let i = 0; i < arr.length; i++) ctx.bById.set(arr[i].id, arr[i]);
    ctx.bIndexed = arr.length;
  }
  return ctx.bById.get(id) || null;
}

/** Rebuild the people spatial hash (cheap: one push per person). */
export function rebuildGrid(sim) {
  const ctx = ctxOf(sim), grid = ctx.grid, arr = sim.state.people;
  for (let i = 0; i < grid.length; i++) if (grid[i].length) grid[i].length = 0;
  for (let i = 0; i < arr.length; i++) {
    const p = arr[i];
    let gx = ((p.x + WORLD.HALF) / PG) | 0, gz = ((p.z + WORLD.HALF) / PG) | 0;
    if (gx < 0) gx = 0; else if (gx >= PGN) gx = PGN - 1;
    if (gz < 0) gz = 0; else if (gz >= PGN) gz = PGN - 1;
    grid[gz * PGN + gx].push(p);
  }
  ctx.gridLen = arr.length; ctx.gridT = sim.state.time.t;
}

/** Per-type lists of the player's buildings, rebuilt when the building set or a status changes. */
export function lists(sim) {
  const ctx = ctxOf(sim);
  if (!ctx.bDirty && ctx.lists && ctx.lists.n === sim.state.buildings.length) return ctx.lists;
  const L = { n: sim.state.buildings.length, byType: new Map(), active: [], sites: [], ruins: [], burning: [], storages: [], houses: [], work: [], hearth: null, faith: [], social: [], damaged: [], razing: [], repairFirst: [] };
  for (const b of sim.state.buildings) {
    if (b.civId !== 0) continue;
    let a = L.byType.get(b.type); if (!a) L.byType.set(b.type, (a = [])); a.push(b);
    const def = defOf(b);
    if (b.status === 'ruin') { L.ruins.push(b); continue; }
    if (b.status === 'burning') L.burning.push(b);
    const built = b.progress >= 1;
    if (!built) { L.sites.push(b); continue; }
    if (b.data.raze !== undefined) L.razing.push(b);                       // the god's word: the citizens tear it down
    if (b.data.repairFirst) L.repairFirst.push(b);                         // the god's word: mend this one first
    if (b.status !== 'active' && b.status !== 'burning') continue;
    L.active.push(b);
    if (b.type === 'campfire' && !L.hearth) L.hearth = b;
    if (def.fx && def.fx.storage) L.storages.push(b);
    if (def.housing) L.houses.push(b);
    if (def.jobs) L.work.push(b);
    if (def.cat === 'faith' || b.type === 'divine_monument') L.faith.push(b);
    if (!b.data.out && !b.data.show && (SOCIAL[b.type] || def.cat === 'faith')) L.social.push(b);
  }
  ctx.lists = L; ctx.bDirty = false;
  return L;
}
/** Where people with time on their hands go: [task text, animation]. */
export const SOCIAL = {
  campfire: ['warming their hands at the hearth', 'sit'], well: ['gossiping at the well', 'idle'], market: ['browsing the stalls of the agora', 'idle'],
  amphitheater: ['watching the players rehearse', 'sit'], stoa: ['arguing philosophy in the stoa', 'idle'], statue: ['admiring the statue', 'idle'],
  hippodrome: ['cheering the chariots', 'cheer'], palace: ['waiting on the palace steps', 'idle'], crystal_garden: ['walking in the crystal garden', 'idle'],
  healer: ['visiting the sick', 'idle'], great_library: ['reading in the library', 'sit'], colossus_statue: ['gazing up at the colossus', 'idle'],
};
export function markBuildings(sim) { const c = ctxOf(sim); c.bDirty = true; c.roadsDirty = true; }

export function nodesOfKind(sim, kind) {
  const ctx = ctxOf(sim), nodes = sim.state.world.nodes;
  if (!ctx.nodesByKind || ctx.nodeCount !== nodes.length) {
    ctx.nodesByKind = new Map();
    for (const n of nodes) { let a = ctx.nodesByKind.get(n.kind); if (!a) ctx.nodesByKind.set(n.kind, (a = [])); a.push(n); }
    ctx.nodeCount = nodes.length;
  }
  return ctx.nodesByKind.get(kind) || [];
}

/** Is (x,z) shielded by an aegis? Uses the divine module when present, else scans hazards. */
export function protectedAt(sim, x, z) {
  if (sim.api.isProtected) { try { return !!sim.api.isProtected(x, z); } catch (e) { return false; } }
  const hz = sim.state.hazards;
  for (let i = 0; i < hz.length; i++) { const h = hz[i]; if (h.kind === 'aegis') { const dx = x - h.x, dz = z - h.z; if (dx * dx + dz * dz < h.r * h.r) return true; } }
  return false;
}

/** Heading (radians, 0 = +Z) for a direction. */
export const headingOf = (dx, dz) => Math.atan2(dx, dz);
export const groundAt = (sim, x, z) => heightAt(sim.state.world, x, z);
export const fin = (v, d = 0) => (Number.isFinite(v) ? v : d);
/**
 * Diminishing returns of study: the more is already known, the more toil each new discovery costs. 1 while the lore is young.
 * (Tuned with every module on: a city's scholars keep pace with its growth, so the later ages wait on people and great works
 * as much as on lore — at 2800 lore a scholar earns about a ninth of what he did at the start, at 6500 about a twentieth.)
 */
export function learnRate(state) { return 1 / (1 + Math.max(0, fin(state.civ.res.knowledge) - 100) / LEARN_SOFT); }
const LEARN_SOFT = 330;
