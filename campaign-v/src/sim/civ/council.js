// Civ core · THE COUNCIL — the settlement's own mind. A needs-driven planner that decides what to build next, who does
// which work, where families live, and how to recover from whatever a god (or the world) does to the town.
// It never assumes yesterday's plan survived: every pass starts from the state as it is.
import { heightAt, slopeAt } from '../world.js';
import { AGES } from '../data/ages.js';
import { BUILDINGS, BUILDING_BY_ID } from '../data/buildings.js';
import { ctxOf, defOf, lists, buildingById, personById, markBuildings, bonusOf, fin } from './ctx.js';
import { createBuilding, beginUpgrade, beginRebuild, beginExtension, removeBuilding } from './buildings.js';
import { findSite, claimSite, townRadius, currentWall, wallLine, choosePrecinct, layOutTown, SOFT } from './plan.js';
import { walkGrid } from './nav.js';
import { logEvent } from './core.js';
import { onWallLine } from './walls.js';
import { outputMult, rouseBuilders } from './people.js';
import { hasBuilt } from './ages.js';
import { roadPlans, ROAD_STRETCH } from './roads.js';
import { activeWeights, weightOf, scaleWant, shiftPri, EMPHASIS_OF, razeWork } from './emphasis.js';

// upgrade chains: type → all later types (descendants), and → every type of its chain
const DESC = {}, CHAIN = {};
{
  const isTarget = new Set(BUILDINGS.map((b) => b.upTo).filter(Boolean));
  for (const b of BUILDINGS) {
    if (isTarget.has(b.id)) continue;
    const chain = []; let t = b.id, g = 0;
    while (t && g++ < 8) { chain.push(t); t = BUILDING_BY_ID[t].upTo; }
    chain.forEach((id, i) => { CHAIN[id] = chain; DESC[id] = chain.slice(i); });
  }
}
const HOUSES = CHAIN.shelter;
export const houseForAge = (age) => { let best = HOUSES[0]; for (const h of HOUSES) if (BUILDING_BY_ID[h].age <= age) best = h; return best; };
const PRODUCER = { metal: ['mine', 'smithy'], marble: ['marble_quarry'], aether: ['aether_well', 'aether_spire'] };

/** A census of the town as it stands. */
export function snapshot(sim, virtualPop) {
  const st = sim.state, civ = st.civ, L = lists(sim);
  const count = new Map();
  let housing = 0, houses = 0, housesUp = 0, foodCap = 0, foodJobs = 0, pendingWork = 0, bigSites = 0, jobs = 0;
  for (const b of st.buildings) {
    if (b.civId !== 0 || b.status === 'ruin' || b.data.out) continue;
    count.set(b.type, (count.get(b.type) || 0) + 1);
    const def = defOf(b);
    if (def.housing) { housing += def.housing; houses++; if (b.data.up) housesUp++; }
    jobs += def.jobs || 0;
    if (def.out && def.out.food) { foodCap += def.jobs * def.out.food * outputMult(sim, 'food', def.role, null); foodJobs += def.jobs; }
    if (b.progress < 1) { pendingWork += (1 - b.progress) * def.work; if (def.work >= 1000) bigSites++; }
    else if (b.data.raze !== undefined) pendingWork += (1 - fin(b.data.raze)) * razeWork(def);
  }
  for (const r of roadPlans(st)) pendingWork += Math.max(0, r.len - r.done) / ROAD_STRETCH * 12;
  const adults = [], homeless = [];
  let pop = 0;
  for (const p of st.people) {
    if (p.civId !== 0 || !p.alive) continue;
    pop++;
    if (p.out) continue;
    if (p.age >= 14 && !p.shape) adults.push(p);
  }
  if (virtualPop !== undefined) pop = virtualPop;
  const S = { st, civ, L, age: civ.age, pop, adults, nAdults: virtualPop !== undefined ? Math.round(virtualPop * 0.7) : adults.length, homeless, count, housing, houses, housesUp, foodCap, foodJobs, jobs, pendingWork, bigSites, war: !!civ.atWar || (civ.flags.threat || 0) > 0 };
  S.n = (type) => count.get(type) || 0;
  S.chain = (type) => { let n = 0; for (const t of CHAIN[type] || [type]) n += count.get(t) || 0; return n; };
  S.desc = (type) => { let n = 0; for (const t of DESC[type] || [type]) n += count.get(t) || 0; return n; };
  return S;
}

/** What the town wants, most urgent first: [{type, want, have, pri}] with have < want. */
export function wants(sim, S) {
  const A = S.age, P = S.pop, war = S.war, R = [], res = S.civ.res;
  // the god's emphasis (null when the council follows its own judgement: then nothing below changes)
  const W = activeWeights(S.st);
  const add = (type, want, pri, have) => {
    const def = BUILDING_BY_ID[type];
    if (W && EMPHASIS_OF[type]) { const w = weightOf(W, EMPHASIS_OF[type]); want = scaleWant(want, w); pri = shiftPri(pri, w); }
    if (!def || def.age > A || !(want > 0)) return;
    const h = have !== undefined ? have : S.chain(type);
    const cap = def.max !== undefined && CHAIN[type].length === 1 ? Math.min(want, def.max) : want;
    if (h < cap) R.push({ type, want: cap, have: h, pri });
  };
  add('campfire', 1, 100);
  // homes
  const wH = weightOf(W, 'housing'), wF = weightOf(W, 'food');
  const needHousing = Math.ceil(P * (wH === 1 ? 1.1 : Math.max(0.6, 1.1 + 0.25 * (wH - 1))) + 3 + (A >= 2 ? P * 0.05 : 0));
  if (S.housing < needHousing && P < 1000) R.push({ type: houseForAge(A), want: 1, have: 0, pri: wH === 1 ? (ctxOf(sim).homeless > 0 || S.housing < P ? 92 : 72) : shiftPri(ctxOf(sim).homeless > 0 || S.housing < P ? 92 : 72, wH) });
  // food: capacity at full staffing against appetite, with a margin for winter and growth
  const appetite = P * 0.95;
  const lean = Math.max(1, Math.min(2.5, fin(S.civ.flags.foodBias, 1)));      // fields that have proved too few in practice
  const fm = wF === 1 ? 1 : Math.max(0.5, 1 + 0.5 * (wF - 1));                // the god's emphasis widens (or narrows) the margin
  if (S.foodCap < appetite * 1.5 * lean * fm + 8 && S.foodJobs < S.nAdults * (lean > 1.25 ? 0.85 : 0.72) * (wF > 1 ? Math.min(1.15, fm) : 1) + 3) {
    R.push({ type: foodType(sim, S), want: 1, have: 0, pri: shiftPri(res.food < P * 1.2 ? 95 : 86, wF > 1 ? 1 : wF), food: true });
  }
  // idle hands: when a good part of the grown folk have no trade, the council breaks new ground for them
  const spare = S.nAdults - S.jobs - Math.min(Math.ceil(S.pendingWork / 40) + 1, Math.ceil(S.nAdults * 0.32));
  if (spare > Math.max(5, S.nAdults * 0.14) && S.foodCap < appetite * 6 + 20) R.push({ type: foodType(sim, S), want: 1, have: 0, pri: shiftPri(34, wF), food: true });
  if (A === 0) add('storage_pit', P >= 26 ? 2 : P >= 12 ? 1 : 0, 64); else add('granary', Math.min(6, 1 + Math.floor(P / 110)), res.food > S.civ.storage * 0.85 ? 74 : 60);
  if (A === 0) { add('standing_stone', P >= 10 ? 1 : 0, 58); add('stone_circle', P >= 13 ? 1 : 0, 80); }
  if (A >= 1) {
    add('shrine', Math.min(4, 1 + Math.floor(P / 90)), 59);
    add('woodcutter', Math.min(4, 1 + Math.floor(P / 80)), 61);
    add('quarry', Math.min(3, 1 + Math.floor(P / 110)), 60);
    add(A >= 2 ? 'smithy' : 'potter', Math.min(3, 1 + Math.floor(P / 160)), 57);
    add('well', Math.min(5, 1 + Math.floor(P / 90)), 50);
    // the ring wall: the tier of the age (a town first walled in the Age of Iron raises stone at once). Its priority grows
    // with the town, so a busy village does not put it off behind every new house and field until its age has passed.
    add(A >= 3 ? 'great_wall' : A >= 2 ? 'stone_wall' : 'palisade', P >= 38 || war ? 1 : 0, war ? 85 : 46 + Math.min(18, Math.max(0, (P - 38) * 0.4)));
    add('watchtower', P >= 45 || war ? Math.min(6, 1 + Math.floor(P / 110) + (war ? 2 : 0)) : 0, war ? 80 : 38);
    if (!S.civ.flags.noCoast || S.civ.flags.noCoast < S.st.time.day) add(A >= 2 ? 'harbor' : 'fisher_hut', 1, A >= 2 ? 56 : 52);
  }
  if (A >= 2) {
    add('gnomon_tower', 2, 66);
    add('mine', Math.min(3, 1 + Math.floor(P / 170)), 62);
    add('market', 1, 63);
    add('temple', 1, 58, S.chain('standing_stone'));
    add('barracks', war || P > 320 ? 2 : 1, war ? 82 : 45);
    add('healer', Math.min(3, 1 + Math.floor(P / 260)), 48);
  }
  if (A >= 3) {
    add('marble_quarry', Math.min(3, 1 + Math.floor(P / 220)), 62);
    add('academy', P > 380 ? 2 : 1, 64);
    add('amphitheater', 1, 42); add('aqueduct', 1, 41);
    add('stoa', Math.min(3, 1 + Math.floor(P / 260)), 40);
    add('statue', Math.min(4, Math.floor(P / 140)), 30);
  }
  if (A >= 4) {
    add('aether_well', A >= 5 ? 3 : 1, 61);
    add('great_library', 1, 64);
    add('palace', 1, 36); add('hippodrome', 1, 34); add('lighthouse', 1, 37); add('colossus_statue', 1, 35);
  }
  if (A >= 5) {
    add('arcane_academy', 1, 64);
    add('floating_sanctum', P > 650 ? 2 : 1, 44);
    add('aether_spire', P > 700 ? 3 : 2, 43);
    add('sky_dock', 1, 39);
    add('aether_gate', P > 600 ? 3 : 2, 38);
    add('crystal_garden', 2, 35);
    add('citadel', 1, 33);
  }
  // whatever the next age demands comes first among the works of peace
  const req = AGES[A].requires;
  if (req) for (const t of req.buildings || []) {
    if (hasBuilt(sim, t)) continue;
    let r = R.find((e) => (CHAIN[e.type] || []).includes(t));
    if (!r && S.desc(t) === 0 && S.chain(t) === 0) R.push((r = { type: t, want: 1, have: 0, pri: 78 }));
    if (r) r.pri = Math.max(r.pri, 78);
  }
  R.sort((a, b) => b.pri - a.pri);
  return R;
}
function foodType(sim, S) {
  const A = S.age, flags = S.civ.flags, day = S.st.time.day;
  if (A === 0) return 'forager_hut';
  const farms = S.n('farm'), past = S.n('pasture'), fish = S.chain('fisher_hut');
  const coastOk = !(flags.noCoast >= day);
  const seaFolk = bonusOf(S.st, 'fish') > 1;
  if (coastOk && fish < (seaFolk ? 4 : 1 + Math.floor(farms / 3)) && S.n('fisher_hut') < 5) return 'fisher_hut';
  if (past < Math.floor(farms / 3)) return 'pasture';
  return 'farm';
}
function producerExists(S, kind) { for (const t of PRODUCER[kind] || []) if (S.n(t) > 0) return true; return false; }
function affordableSoon(S, def, factor = 1) {
  const res = S.civ.res;
  for (const k in def.cost) {
    if (k === 'wood' || k === 'stone') continue;
    if (res[k] < def.cost[k] * factor * 0.3 && !producerExists(S, k)) return false;
  }
  return true;
}

/** Start (or, in instant mode, complete) a building of a type at the best site. Returns the building or null. */
export function startBuilding(sim, type, instant) {
  const ctx = ctxOf(sim), st = sim.state, day = st.time.day;
  if (!instant && ctx.noSite && ctx.noSite.get(type) > day) return null;
  const n = (lists(sim).byType.get(type) || []).length;
  const site = findSite(sim, type, n);
  if (!site) {
    (ctx.noSite || (ctx.noSite = new Map())).set(type, day + 2);
    if (BUILDING_BY_ID[type].site === 'coast') st.civ.flags.noCoast = day + 6;
    return null;
  }
  const def = BUILDING_BY_ID[type];
  if (!def.shape) claimSite(sim, type, site.x, site.z, site.r || 8, !!site.terrace);
  const b = createBuilding(sim, type, site.x, site.z, { rot: site.rot, data: site.data, complete: !!instant });
  if (b && def.shape === 'ring') clearRing(sim, b);
  return b;
}
/**
 * A wall line sweeps away whatever of its own people's it would stand on (walls.js onWallLine: the masonry, a lane
 * clear of it and the aprons of its gates, every footprint turned any way): the fields and folds always; a work only
 * when no line could be found clear of it (plan.js wallLine), pulled down so the town does not live inside its own wall.
 */
export function clearRing(sim, wall) {
  const st = sim.state;
  let pulled = 0;
  for (let i = st.buildings.length - 1; i >= 0; i--) {
    const o = st.buildings[i];
    if (o === wall || (o.civId | 0) !== (wall.civId | 0)) continue;
    const od = defOf(o);
    if (od.shape || !onWallLine(wall, o.x, o.z, 0.5 * Math.hypot(od.w, od.d), 'gates')) continue;
    if (!SOFT[o.type] && o.status !== 'ruin') pulled++;
    removeBuilding(sim, o);
  }
  if (pulled && wall.civId === 0) logEvent(sim, `${pulled === 1 ? 'A building stood' : `${pulled} buildings stood`} on the line of the ${defOf(wall).name}: pulled down.`, 'info', wall.x, wall.z);
}

function upgradeWant(S, type) {
  const P = S.pop, def = BUILDING_BY_ID[type];
  let w = Infinity;
  switch (type) {
    case 'temple': w = Math.min(3, 1 + Math.floor(P / 220)); break;
    case 'great_temple': w = Math.min(2, 1 + Math.floor(P / 450)); break;
    case 'harbor': w = P > 260 ? 2 : 1; break;
    case 'smithy': w = Math.min(3, 1 + Math.floor(P / 200)); break;
    default: break;
  }
  return def.max !== undefined ? Math.min(w, def.max) : w;
}
/** Pick one building to rebuild as the next step of its chain. Returns it (already converted) or null. */
export function upgradeOne(sim, S, instant) {
  const A = S.age, res = S.civ.res, L = S.L;
  const maxHouseUp = instant ? 1e9 : 1 + Math.floor(S.houses / 8);
  for (const b of L.active) {
    if (b.status !== 'active' || b.data.out || b.data.raze !== undefined) continue;
    const def = defOf(b), nd = BUILDING_BY_ID[def.upTo];
    if (!nd || nd.age > A) continue;
    if (S.desc(nd.id) >= upgradeWant(S, nd.id)) continue;
    if (!instant) {
      if (def.housing) { if (S.housesUp >= maxHouseUp) continue; }
      else if (L.sites.length >= maxSites(S) + 1) continue;
      if (nd.work >= 1000 && S.bigSites >= 2) continue;
      let ok = true;
      for (const k in nd.cost) { const need = nd.cost[k] * 0.55 * 0.4; if (res[k] < need && !((k === 'wood' || k === 'stone') && res[k] >= 6) && !producerExists(S, k)) ok = false; }
      if (!ok) continue;
    }
    if (nd.shape !== 'ring' && wallInWay(sim, b, nd)) continue;     // the larger footprint would stand on a ring wall
    if (nd.shape === 'ring' && !instant && (!wallMayMove(sim) || (wallLine(sim, nd.id, b.data.radius || 0, b).great && waitWall(sim)))) continue;
    if (nd.shape !== 'ring' && !SOFT[b.type]) claimSite(sim, nd.id, b.x, b.z, 0.42 * Math.hypot(nd.w, nd.d) + 1, false);
    beginUpgrade(sim, b, !!instant);
    if (nd.shape === 'ring') clearRing(sim, b);
    return b;
  }
  return null;
}
/**
 * The council's wall is not moved or raised while every line within reach would pull down a great work (plan.js
 * wallLine `great`): it waits, and looks again the next day (civ.flags.wallWait = the day it last waited; saved, so a
 * loaded run looks on the same days).
 */
function wallMayMove(sim) { const f = sim.state.civ.flags; return !(f.wallWait >= sim.state.time.day); }
function waitWall(sim) { sim.state.civ.flags.wallWait = sim.state.time.day; return true; }
/** Would building b, rebuilt as the larger nd where it stands, stand on a ring wall's masonry (walls.js onWallLine)? */
export function wallInWay(sim, b, nd) {
  const hd = 0.5 * Math.hypot(nd.w, nd.d);
  for (const o of sim.state.buildings) if (o !== b && defOf(o).shape === 'ring' && onWallLine(o, b.x, b.z, hd)) return true;
  return false;
}
export const maxSites = (S) => Math.max(2, Math.min(7, 2 + Math.floor(S.nAdults / 22)));

/** The hearth is gone and its ground is lost: move the heart of the town to where the survivors can live. */
function refound(sim, S) {
  const st = sim.state, civ = st.civ, w = st.world, ctx = ctxOf(sim);
  const ok = (x, z) => heightAt(w, x, z) > w.seaLevel + 1.2 && slopeAt(w, x, z) < 0.35;
  if (ok(civ.center.x, civ.center.z)) return;
  let sx = 0, sz = 0, n = 0;
  for (const p of S.adults) { sx += p.x; sz += p.z; n++; }
  for (const b of S.L.houses) { sx += b.x * 2; sz += b.z * 2; n += 2; }
  if (!n) return;
  sx /= n; sz /= n;
  let best = null;
  for (let r = 0; r <= 420 && !best; r += 20) for (let k = 0; k < (r ? 16 : 1); k++) {
    const a = k * 0.3927, x = sx + Math.cos(a) * r, z = sz + Math.sin(a) * r;
    if (!ok(x, z)) continue;
    let flat = true;
    for (let j = 0; j < 6; j++) if (!ok(x + Math.cos(j * 1.047) * 22, z + Math.sin(j * 1.047) * 22)) { flat = false; break; }
    if (flat) { best = { x, z }; break; }
  }
  if (!best) return;
  civ.center = best;
  ctx.walkDirty = true; walkGrid(sim, true);
  layOutTown(sim);
  choosePrecinct(sim);
  markBuildings(sim);
  logEvent(sim, `The survivors of ${civ.name} carry their embers to new ground.`, 'info', best.x, best.z);
}

function assignHomes(sim, S) {
  const st = sim.state, ctx = ctxOf(sim), occ = ctx.occ;
  occ.clear();
  const homeless = [];
  for (const p of st.people) {
    if (p.civId !== 0 || !p.alive) continue;
    if (p.homeId != null) {
      const h = buildingById(sim, p.homeId);
      if (h && h.civId === 0 && h.status !== 'ruin' && defOf(h).housing && (h.progress >= 1 || h.data.up) && (occ.get(h.id) || 0) < defOf(h).housing + 1) { occ.set(h.id, (occ.get(h.id) || 0) + 1); continue; }
      p.homeId = null;
    }
    homeless.push(p);
  }
  if (!homeless.length) return;
  const free = [];
  for (const b of st.buildings) { if (b.civId !== 0 || b.status === 'ruin') continue; const d = defOf(b); if (d.housing && (b.progress >= 1 || b.data.up) && (occ.get(b.id) || 0) < d.housing) free.push(b); }
  if (!free.length) return;
  for (const p of homeless) {
    let best = null, bd = 1e18;
    const sp = p.spouse ? personById(sim, p.spouse) : null;
    const spHome = sp && sp.homeId ? buildingById(sim, sp.homeId) : null;
    if (spHome && free.includes(spHome) && (occ.get(spHome.id) || 0) < defOf(spHome).housing) best = spHome;
    else for (const b of free) {
      if ((occ.get(b.id) || 0) >= defOf(b).housing || (b.data.out || 0) !== (p.out || 0)) continue;
      const d = (b.x - p.x) ** 2 + (b.z - p.z) ** 2; if (d < bd) { bd = d; best = b; }
    }
    if (best) { p.homeId = best.id; occ.set(best.id, (occ.get(best.id) || 0) + 1); }
  }
}

/** A child the god marked (p.hero) who is not yet sixteen: never handed a spear (living/raids.js does not send one to the wall either). */
export const markedChild = (q) => !!q.hero && !(q.age >= 16);
const CLASS_ORDER = { knowledge: 0, industry: 1, aether: 1, faith: 2, civic: 3, defense: 4, travel: 5, food: 6, house: 9, wonder: 9, divine: 9 };
/** Decide who works where. Keeps people in their jobs where it can; fills gaps with the nearest free hands. */
export function assignRoles(sim, S) {
  const st = sim.state, civ = st.civ, L = S.L, ctx = ctxOf(sim);
  // the leader: the eldest able adult, chosen once and kept while alive
  let leader = civ.leaderId ? personById(sim, civ.leaderId) : null;
  if (!leader || !leader.alive || leader.civId !== 0 || leader.shape) {
    leader = null;
    for (const p of S.adults) if (!leader || p.age > leader.age) leader = p;
    if (leader && S.adults.length >= 3) { const had = civ.leaderId != null || civ.flags.hadLeader; civ.leaderId = leader.id; leader.role = 'leader'; leader.workId = null; civ.flags.hadLeader = 1; if (had && !ctx.instant) logEvent(sim, `${leader.name} now speaks for ${civ.name}.`, 'info', leader.x, leader.z); }
    else { civ.leaderId = null; leader = null; }
  }
  const pool = S.adults.filter((p) => p !== leader);
  let avail = pool.length;
  const desired = new Map();
  const give = (b, n) => {
    const def = defOf(b), cur = desired.get(b.id) || 0;
    n = Math.min(n, avail, def.jobs - cur);
    if (n > 0) { desired.set(b.id, cur + n); avail -= n; }
    return n > 0 ? n : 0;
  };
  const works = L.work.filter((b) => b.status === 'active' && !b.data.out);
  // 1 · bread first. The plan is checked against the granary: a store that keeps shrinking sends more hands to the fields
  // (civ.flags.foodBias, saved with the city), a full one lets them go back to other work; in famine nearly all go.
  const food = works.filter((b) => defOf(b).out && defOf(b).out.food).sort((a, b) => defOf(b).out.food - defOf(a).out.food || a.id - b.id);
  const storeDays = civ.res.food / Math.max(1, S.pop * 0.9);
  const W = activeWeights(st), wF = weightOf(W, 'food'), wD = weightOf(W, 'defence');
  const target = S.pop * 0.95 * 1.4 * Math.max(1, Math.min(2.5, fin(civ.flags.foodBias, 1))) * (wF === 1 ? 1 : Math.max(0.6, 1 + 0.3 * (wF - 1))) + 4;
  let projected = 0, foodWorkers = 0;
  const foodMax = Math.ceil(pool.length * (storeDays < 3 ? 0.95 : storeDays < 8 ? 0.85 : 0.75));
  for (const b of food) {
    if (projected >= target || foodWorkers >= foodMax) break;
    const def = defOf(b), per = def.out.food * outputMult(sim, 'food', def.role, b);
    const n = give(b, Math.min(def.jobs, Math.ceil((target - projected) / Math.max(0.5, per)), foodMax - foodWorkers));
    projected += n * per; foodWorkers += n;
  }
  // 2 · builders, by the work waiting
  const sites = L.sites.filter((b) => !b.data.out).length + (L.razing ? L.razing.length : 0) + roadPlans(st).length, damaged = L.active.some((b) => b.hp < b.maxHp * 0.9);
  let nB = sites ? Math.ceil(S.pendingWork / 40) + 1 : damaged ? 1 : 0;
  if (L.repairFirst && L.repairFirst.length) nB = Math.max(nB, 2 + L.repairFirst.length);   // the god asked for these to be mended first
  nB = Math.max(sites ? 2 : 0, Math.min(nB, Math.ceil(pool.length * (S.war ? 0.2 : storeDays < 3 ? 0.06 : 0.32))));
  nB = Math.min(nB, avail); avail -= nB;
  // 3 · every other workplace gets one pair of hands, then they fill up, the most useful first
  const others = works.filter((b) => !(defOf(b).out && defOf(b).out.food)).sort((a, b) => (CLASS_ORDER[defOf(a).cat] ?? 5) - (CLASS_ORDER[defOf(b).cat] ?? 5) || a.id - b.id);
  // the watch stands at four in ten in peace and at full strength in war — but nobody is handed a spear in the middle of a fight
  let posted = null;
  if ((civ.flags.threat || 0) > 0) { posted = new Map(); for (const p of pool) if (p.role === 'soldier' && p.workId != null) posted.set(p.workId, (posted.get(p.workId) || 0) + 1); }
  const soldierCap = (b) => (posted ? posted.get(b.id) || 0 : S.war ? defOf(b).jobs : Math.max(1, Math.ceil(defOf(b).jobs * (wD === 1 ? 0.4 : Math.min(1, 0.4 * wD)))));
  for (const b of others) if (!posted || defOf(b).role !== 'soldier' || posted.get(b.id)) give(b, 1);
  for (const b of others) give(b, defOf(b).role === 'soldier' ? soldierCap(b) : defOf(b).jobs);
  // when timber or stone is short, some hands are kept free to fetch it; the rest of the spare hands go back to the fields
  const short = handNeed(sim, S);
  if (short && short !== 'food') avail -= Math.min(avail, 2 + Math.floor(pool.length * 0.12));
  for (const b of food) give(b, defOf(b).jobs);
  // apply, disturbing as few people as possible
  const idle = [];
  let builders = 0;
  for (const p of pool) {
    if (p.role === 'leader') p.role = 'idle';
    if (p.workId != null) {
      const left = desired.get(p.workId) || 0, b = left > 0 ? buildingById(sim, p.workId) : null;
      if (b && defOf(b).role === p.role && !(p.role === 'soldier' && markedChild(p))) { desired.set(p.workId, left - 1); continue; }
      p.workId = null; p.role = 'idle';
    }
    if (p.role === 'builder') { if (builders < nB) { builders++; continue; } p.role = 'idle'; }
    if (p.role !== 'idle') p.role = 'idle';
    idle.push(p);
  }
  const take = (x, z, spear) => {
    let bi = -1, bd = 1e18;
    for (let i = 0; i < idle.length; i++) { const p = idle[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd && !(spear && markedChild(p))) { bd = d; bi = i; } }
    if (bi < 0) return null;
    const p = idle[bi]; idle[bi] = idle[idle.length - 1]; idle.pop();
    return p;
  };
  for (const b of works) {
    let n = desired.get(b.id) || 0;
    while (n-- > 0) { const p = take(b.x, b.z, defOf(b).role === 'soldier'); if (!p) break; p.workId = b.id; p.role = defOf(b).role; }
  }
  const c = civ.center;
  while (builders < nB) { const p = take(c.x, c.z); if (!p) break; p.role = 'builder'; p.workId = null; builders++; }
  S.idle = idle.length; S.builders = builders;
}

/** What should unassigned hands gather? */
function handNeed(sim, S) {
  const res = S.civ.res, P = S.pop, L = S.L;
  if (res.food < P * 1.0 + 4) return 'food';
  for (const b of L.sites) { const need = b.data.need; if (!need) continue; for (const k in need) if (need[k] > 0 && res[k] < 1) return k; }
  if (res.wood < 14 + P * 0.25) return 'wood';
  if (res.stone < 10 + P * 0.2) return 'stone';
  if (res.food < Math.min(S.civ.storage * 0.7, P * 3)) return 'food';
  if (res.wood < 40 + P * 0.5) return 'wood';
  if (res.stone < 30 + P * 0.4) return 'stone';
  return null;
}

/**
 * One pass of the council (about every two sim seconds). part: 'plan' (what to build, rebuild, upgrade, extend),
 * 'assign' (homes, trades, the next age's key sites) or both (the default). The civ core runs the two halves a second
 * apart so a big city's council never costs one step the whole of it.
 */
export function stepCouncil(sim, part) {
  if (part !== 'assign') planCouncil(sim);
  if (part !== 'plan') assignCouncil(sim);
}
function planCouncil(sim) {
  const st = sim.state, civ = st.civ, ctx = ctxOf(sim);
  if (!civ.alive) return;
  ctx.crew.clear();
  let S = snapshot(sim);
  ctx.snapshot = S;
  if (S.pop === 0) return;
  civ.radius = Math.round(townRadius(sim));
  let L = S.L;
  // the hearth: rekindle it where it lay, or carry the embers elsewhere if its ground is lost — but not under an enemy's feet
  const fires = L.byType.get('campfire') || [];
  if (!L.hearth && !fires.some((b) => b.status !== 'ruin')) {
    refound(sim, S);
    const c = civ.center;
    let cold = null, foe = false;
    for (const b of fires) { if (!cold && Math.hypot(b.x - c.x, b.z - c.z) <= 4) cold = b; else removeBuilding(sim, b); }
    for (const d of ctx.danger) if (d.kind !== 'fauna' && Math.hypot(d.e.x - c.x, d.e.z - c.z) < 42 + d.r) { foe = true; break; }
    if (cold && !foe && st.time.t - (cold.data.ruinT || 0) >= 6) beginRebuild(sim, cold);
    if (lists(sim) !== L) { S = snapshot(sim); ctx.snapshot = S; L = S.L; }
    if (cold || foe) S.count.set('campfire', 1);       // spoken for: no second hearth is laid meanwhile
  }
  // ruins: raise again what is still wanted
  if (L.ruins.length && L.sites.length < maxSites(S) + 1) {
    const w = st.world;
    for (const b of L.ruins) {
      if (b.data.out || b.data.raw || b.type === 'ruin' || defOf(b).cat === 'divine') continue;
      if (heightAt(w, b.x, b.z) < w.seaLevel + 0.8) continue;
      const def = defOf(b);
      if (def.housing && S.housing >= S.pop * 1.15 + 4) continue;
      if (st.time.t - (b.data.ruinT || 0) < 6) continue;      // let the dust settle
      beginRebuild(sim, b);
      break;
    }
  }
  // new works
  const list = wants(sim, S);
  const cap = maxSites(S);
  let open = lists(sim).sites.filter((b) => !b.data.up).length;
  for (const w of list) {
    if (open >= cap && w.pri < 90) break;
    if (open >= cap + 2) break;
    const def = BUILDING_BY_ID[w.type];
    if (w.pri < 75 && !affordableSoon(S, def)) continue;
    if (def.work >= 1000 && S.bigSites >= 2) continue;
    if (w.type === 'citadel' && list.some((o) => o !== w && BUILDING_BY_ID[o.type].age === 5 && o.pri > w.pri && BUILDING_BY_ID[o.type].cat !== 'house')) continue; // the crown comes last
    let b = startBuilding(sim, w.type, false);
    if (!b && w.food) for (const alt of ['farm', 'pasture', 'forager_hut']) { if (BUILDING_BY_ID[alt].age <= S.age && (b = startBuilding(sim, alt, false))) break; }
    if (b) { open++; break; }               // one new work per pass keeps the town's growth legible
  }
  // rebuilding along the upgrade chains, a little at a time
  if (st.time.day > (civ.flags.ageDay || 0) || civ.age === 0) upgradeOne(sim, S, false);
  // a wall the town has outgrown is rebuilt further out
  const wall = currentWall(sim);
  if (wall && wall.status === 'active' && wall.progress >= 1 && townRadius(sim) > wall.data.radius + 40 && wallMayMove(sim)) {
    const line = wallLine(sim, wall.type, 0, wall);
    if (line.great) waitWall(sim);          // a great work stands on every line within reach: the wall waits for the town
    else { beginExtension(sim, wall, line.R); clearRing(sim, wall); }
  }
}
function assignCouncil(sim) {
  const st = sim.state, civ = st.civ, ctx = ctxOf(sim);
  if (!civ.alive) return;
  const S = snapshot(sim);   // a fresh count: people are born and die between the two halves
  ctx.snapshot = S;
  if (S.pop === 0) return;
  assignHomes(sim, S);
  assignRoles(sim, S);
  // works the god asked for: builders idling about go to them now (only once the god has asked for anything at all)
  const will = civ.will;
  if (will && !will.leave && ((will.plans && will.plans.length) || (will.roads && will.roads.length) || S.L.razing.length || S.L.repairFirst.length)) rouseBuilders(sim);
  ctx.handNeed = handNeed(sim, S);
  // sites the next age is waiting for (builders give them a full crew: see builderThink)
  const req = AGES[civ.age].requires, key = ctx.keySites || (ctx.keySites = new Set());
  key.clear();
  for (const b of S.L.sites) if (b.type === 'campfire') key.add(b.id);   // a fallen hearth comes before everything
  // …and so does whatever the god has ordained (unless the god has said to leave them be)
  if (!(civ.will && civ.will.leave)) for (const b of S.L.sites) if (b.data.ordained) key.add(b.id);
  if (req) for (const t of req.buildings || []) {
    if (hasBuilt(sim, t)) continue;
    const chain = CHAIN[t] || [t], from = chain.indexOf(t);
    for (const b of S.L.sites) if (!b.data.out && chain.indexOf(b.type) >= from) key.add(b.id);
  }
  // …and so are the works that make a stock the next age asks for (the aether of the Age of Wonders)
  if (req && req.aether && civ.res.aether < req.aether) for (const b of S.L.sites) if (!b.data.out && PRODUCER.aether.includes(b.type)) key.add(b.id);

}
