// CIVILIZATION CORE — the mortals of the player's civilization and everything they make.
//   worldgen.js  forests and resource nodes        founding.js  the start site, hearth and founders
//   people.js    every mortal: needs, lifecycle, daily round, work, flight, battle     nav.js  walking, reachability, steering
//   buildings.js construction, damage, fire, ruin   plan.js  the town plan and site finder   council.js  the settlement's mind
//   economy.js   food, storage, births, newcomers, civ.stats        ages.js  the six ages
//   roads.js     roads and boats                    trees.js  tree index, forest fire, regrowth
//   ops.js       the sim.api functions of ARCHITECTURE §9.2         debug.js  sim.debug helpers
//   will.js      the god's hand in the city: ordain / raise / roads / demolish / upgrade / repair   emphasis.js  council weights
//
// Events emitted by the civ core (beyond the table in ARCHITECTURE §5):
//   'person:revived' {p} · 'world:nodesChanged' {} · 'roads:changed' {} · 'boats:changed' {}
// Events consumed: 'world:heightChanged' {x0,z0,x1,z1} (re-seat / damage buildings, re-plan paths) · 'world:seaLevel' {level}
//                  'person:left' {p} (the living world removed a mortal who walked away: indexes and marriages are tidied)
import { stepWalk } from './nav.js';
import { ctxOf, rebuildGrid, personById } from './ctx.js';
import { createOps, setActiveSim } from './ops.js';
import { dressWorld } from './worldgen.js';
import { foundCivilization } from './founding.js';
import { stepPeople, scanDanger, clearCorpses } from './people.js';
import { stepBuildings, onHeightChanged, igniteNear } from './buildings.js';
import { wallsTerrainChanged, clearMasonry } from './walls.js';
import { stepEconomy, dailyPeople } from './economy.js';
import { stepCouncil } from './council.js';
import { stepAges } from './ages.js';
import { syncRoads, improveRoads, syncBoats, stepBoats } from './roads.js';
import { flushTrees, stepTreeFire, growForestDaily, treeIndex } from './trees.js';
import { makeDebug } from './debug.js';
import { foundOutposts } from './outposts.js';
import { stepWill } from './will.js';

function init(sim) {
  setActiveSim(sim);
  Object.assign(sim.api, createOps(sim));
  Object.assign(sim.debug, makeDebug(sim));
  sim.events.on('world:heightChanged', (rect) => { if (sim.state) { wallsTerrainChanged(sim.state); onHeightChanged(sim, rect); } });
  sim.events.on('world:seaLevel', () => { if (sim.state) ctxOf(sim).walkDirty = true; });
  // the living world splices mortals who walk off the map (raiders going home, traders, exiles) out of state.people
  sim.events.on('person:left', (e) => {
    if (!sim.state || !e || !e.p) return;
    const ctx = ctxOf(sim), p = e.p;
    ctx.pById.delete(p.id); ctx.pIndexed = -1; ctx.gridLen = -1;
    if (p.spouse) { const s = personById(sim, p.spouse); if (s && s.spouse === p.id) s.spouse = null; p.spouse = null; }
    if (sim.state.civ.leaderId === p.id) sim.state.civ.leaderId = null;
  });
}

function newGame(sim) {
  setActiveSim(sim);
  ctxOf(sim);
  dressWorld(sim);
  foundCivilization(sim);
  treeIndex(sim);
  rebuildGrid(sim);
  stepEconomy(sim, 0);
  stepCouncil(sim);
  syncRoads(sim);
  staggerCadences(ctxOf(sim));
}

// stagger the cadences so the heavy ones never fall on the same step (at dt 0.25: the 1 s work on steps 4k, the council's
// plan on 8k+6 and its assignment on 8k+2, the 3 s work on 12k+11, the grid on odd steps)
function staggerCadences(ctx) {
  ctx.t1 = 0; ctx.tCouncil = 0.5; ctx.tAssign = 0; ctx.t2 = 0.25; ctx.tGrid = 0.25; ctx.tFire = 0;
}

function afterLoad(sim) {
  setActiveSim(sim);
  const st = sim.state, ctx = ctxOf(sim);
  // tolerate saves written before a private field existed
  for (const p of st.people) {
    if (p.civId !== 0) continue;
    if (typeof p.act !== 'string') p.act = '';
    if (!Number.isFinite(p.until)) p.until = 0;
    if (p.ph !== 0 && p.ph !== 1) p.ph = 1;
    if (!Number.isFinite(p.load)) p.load = 0;
    if (!Number.isFinite(p.bd)) p.bd = 1e9;
    if (!Number.isFinite(p.stuck)) p.stuck = 0;
  }
  if (!st.civ.flags) st.civ.flags = {};
  if (!st.civ.mods) st.civ.mods = {};
  ctx.walkDirty = true; ctx.roadsDirty = true;
  // the civ core's cadences resume where the save left them, so a loaded run keeps the rhythm of the one that was saved
  const F = st.civ.flags, ph = (v) => (Number.isFinite(v) ? v : 0);
  ctx.t1 = ph(F.cad1); ctx.tFire = ph(F.cadF); ctx.tCouncil = ph(F.cadC); ctx.t2 = ph(F.cad2); ctx.tGrid = ph(F.cadG); ctx.tAssign = ph(F.cadA);
  if (!Number.isFinite(F.cadA)) staggerCadences(ctx);   // a save from before the cadences were staggered
  ctx.prodAcc.food = ph(F.fAcc); ctx.prodT = ph(F.fT); ctx.foodRate = ph(F.fRate);
  treeIndex(sim);
  rebuildGrid(sim);
}

function step(sim, dt) {
  setActiveSim(sim);
  const st = sim.state, ctx = ctxOf(sim), civ = st.civ;
  ctx.tick++;
  if ((ctx.tGrid += dt) >= 0.5 || ctx.gridLen !== st.people.length) { ctx.tGrid = 0; rebuildGrid(sim); }
  if ((ctx.t1 += dt) >= 1) {
    const d = ctx.t1; ctx.t1 = 0;
    if (ctx.seaSeen !== st.world.seaLevel) { ctx.seaSeen = st.world.seaLevel; ctx.walkDirty = true; }
    scanDanger(sim);
    stepEconomy(sim, d);
    stepAges(sim);
    clearCorpses(sim);
    stepTreeFire(sim, (x, z, r) => igniteNear(sim, x, z, r));
    stepWill(sim);
    if (civ.flags.day !== st.time.day) {
      civ.flags.day = st.time.day;
      dailyPeople(sim);
      growForestDaily(sim);
      improveRoads(sim, false);
      foundOutposts(sim);
    }
  }
  if ((ctx.tFire += dt) >= 0.5) { const d = ctx.tFire; ctx.tFire = 0; stepBuildings(sim, d); }
  // the council plans every two seconds and hands out homes and work one second later (two lighter steps, not one heavy one)
  if ((ctx.tCouncil += dt) >= 2) { ctx.tCouncil = 0; ctx.tAssign = 1; stepCouncil(sim, 'plan'); }
  else if (ctx.tAssign > 0 && (ctx.tAssign -= dt) <= 1e-9) { ctx.tAssign = 0; stepCouncil(sim, 'assign'); }
  if ((ctx.t2 += dt) >= 3) { ctx.t2 = 0; syncRoads(sim); syncBoats(sim); }
  stepWalk(sim);
  clearMasonry(st);                 // nobody stands inside a ring wall (walls.js): out to its nearer face
  stepPeople(sim, dt);
  stepBoats(sim, dt);
  flushTrees(sim);
  const F = civ.flags;
  F.cad1 = ctx.t1; F.cadF = ctx.tFire; F.cadC = ctx.tCouncil; F.cad2 = ctx.t2; F.cadG = ctx.tGrid; F.cadA = ctx.tAssign;
  F.fAcc = ctx.prodAcc.food; F.fT = ctx.prodT; F.fRate = ctx.foodRate;
}

/**
 * A save is a cache boundary (ARCHITECTURE §10): drop every runtime cache (walk grid and its job in flight, tree index,
 * id indices, road routes, occupancy and fire crews) and rebuild them exactly as a load does, so the saved run goes on
 * as its loaded copy would.
 */
function onSave(sim) {
  sim._civ = null;
  afterLoad(sim);
}

export const systems = [{ id: 'civ', init, newGame, step, afterLoad, onSave }];
