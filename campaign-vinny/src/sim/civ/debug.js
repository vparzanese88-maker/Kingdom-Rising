// Civ core · debug helpers (sim.debug): used by tests and by render work to see late-game content.
import { heightAt, sculpt } from '../world.js';
import { AGES, FINAL_AGE } from '../data/ages.js';
import { BUILDINGS, BUILDING_BY_ID } from '../data/buildings.js';
import { ctxOf, defOf, lists, buildingById, DAY } from './ctx.js';
import { createBuilding, finishBuilding } from './buildings.js';
import { snapshot, wants, startBuilding, upgradeOne, stepCouncil } from './council.js';
import { setAgeIndex } from './ages.js';
import { spawnPerson } from './core.js';
import { stepEconomy, dailyPeople } from './economy.js';
import { syncRoads, improveRoads, syncBoats } from './roads.js';
import { walkGrid } from './nav.js';

/** Populations a healthy city reaches in each age (also the balance targets). */
export const POP_TARGET = [30, 90, 200, 350, 500, 700];

function buildOut(sim, target) {
  const failed = new Set();
  for (let iter = 0; iter < 500; iter++) {
    const S = snapshot(sim, target);
    let built = null;
    for (const w of wants(sim, S)) {
      if (failed.has(w.type)) continue;
      built = startBuilding(sim, w.type, true);
      if (!built && w.food) for (const alt of ['farm', 'pasture', 'forager_hut']) { if (!failed.has(alt) && BUILDING_BY_ID[alt].age <= S.age && (built = startBuilding(sim, alt, true))) break; failed.add(alt); }
      if (built) break;
      failed.add(w.type);
    }
    if (!built && !upgradeOne(sim, S, true)) break;
  }
  for (let i = 0; i < 400; i++) if (!upgradeOne(sim, snapshot(sim, target), true)) break;
}

/** Instantly grow the city into a plausible, populated, complete settlement of age n (0..5). Returns a short summary. */
export function setAge(sim, n) {
  const st = sim.state, civ = st.civ, ctx = ctxOf(sim);
  n = Math.max(0, Math.min(FINAL_AGE, n | 0));
  ctx.instant = true;
  try {
    for (const b of st.buildings.slice()) if (b.civId === 0 && b.status !== 'ruin' && b.progress < 1) finishBuilding(sim, b, true);
    for (let a = Math.min(civ.age, n); a <= n; a++) {
      if (a !== civ.age) setAgeIndex(sim, a, true);
      if (ctx.noSite) ctx.noSite.clear();
      civ.flags.noCoast = 0;
      walkGrid(sim, true);
      buildOut(sim, POP_TARGET[a]);
    }
    // people
    const target = POP_TARGET[n], rng = sim.rng, L = lists(sim);
    let have = 0; for (const p of st.people) if (p.civId === 0 && p.alive) have++;
    const houses = L.houses.filter((b) => !b.data.out);
    for (let i = have; i < target; i++) {
      const h = houses.length ? houses[i % houses.length] : null;
      const r = rng.next();
      const age = r < 0.27 ? rng.range(0.5, 13.5) : r < 0.92 ? rng.range(14, 52) : rng.range(52, 64);
      const [dx, dz] = rng.disc(6);
      spawnPerson(sim, { x: (h ? h.x + Math.sin(h.rot) * 6 : civ.center.x) + dx, z: (h ? h.z + Math.cos(h.rot) * 6 : civ.center.z) + dz, age });
    }
    const res = civ.res, P = target;
    stepEconomy(sim, 0);
    res.food = Math.max(res.food, Math.min(civ.storage * 0.8, P * 5));
    res.wood = Math.max(res.wood, 120 + P); res.stone = Math.max(res.stone, 100 + P);
    if (n >= 2) res.metal = Math.max(res.metal, 40 + P * 0.4);
    if (n >= 3) res.marble = Math.max(res.marble, 40 + P * 0.4);
    if (n >= 4) res.aether = Math.max(res.aether, n >= 5 ? 120 : 20);
    if (n > 0) res.knowledge = Math.max(res.knowledge, AGES[n - 1].requires.knowledge * 1.15);
    for (const b of L.byType.get('farm') || []) b.data.growth = rng.range(0.05, 0.95);
    dailyPeople(sim);                    // marriages
    ctx.instant = true;
    stepCouncil(sim);                    // homes and work
    for (const b of st.buildings.slice()) if (b.civId === 0 && b.status === 'site' && !b.data.out) finishBuilding(sim, b, true);   // what the council just began (a longer wall…) stands at once
    stepCouncil(sim);
    // stand people where their day would have them
    for (const p of st.people) {
      if (p.civId !== 0 || !p.alive || p.out) continue;
      const wb = p.workId ? buildingById(sim, p.workId) : null;
      if (wb && rng.chance(0.7)) { const d = defOf(wb), [dx, dz] = rng.disc(Math.max(4, Math.min(d.w, d.d) * 0.5 + 3)); if (heightAt(st.world, wb.x + dx, wb.z + dz) > st.world.seaLevel) { p.x = wb.x + dx; p.z = wb.z + dz; } }
      p.tx = p.x; p.tz = p.z; p.act = ''; p.ph = 1; p.until = st.time.t + rng.range(0, 3); p.hunger = rng.range(5, 25);
    }
    ctx.gridLen = -1;
    ctx.roadsDirty = true; syncRoads(sim); improveRoads(sim, true); syncBoats(sim);
    if (ctx.noSite) ctx.noSite.clear();
    civ.flags.noCoast = 0;
    walkGrid(sim, true);
    stepEconomy(sim, 0);
    civ.stats.peakPop = Math.max(civ.stats.peakPop, civ.stats.pop);
  } finally { ctx.instant = false; }
  sim.events.emit('age:advanced', { age: civ.age, def: AGES[civ.age] });
  return { age: civ.age, pop: civ.stats.pop, buildings: st.buildings.length, radius: civ.radius };
}

/** One completed instance of every building type in a grid on flattened ground around (x,z). Returns [{type,id,x,z}]. */
export function showcaseBuildings(sim, x = 0, z = 200) {
  const st = sim.state, ctx = ctxOf(sim), out = [];
  ctx.selfSculpt++;
  try {
    const target = Math.max(heightAt(st.world, x, z), st.world.seaLevel + 4);
    const rect = sculpt(st.world, x, z, 560, 'flatten', 1, target);
    if (rect) sim.events.emit('world:heightChanged', rect);
  } finally { ctx.selfSculpt--; }
  ctx.walkDirty = true;
  let cx = x - 400, cz = z - 300, rowH = 0, age = 0;
  const rings = [];
  for (const def of BUILDINGS) {
    if (def.shape === 'ring') { rings.push(def); continue; }
    if (def.age !== age) { age = def.age; cx = x - 400; cz += rowH + 26; rowH = 0; }
    const w = Math.max(def.w, 6), d = Math.max(def.d, 6);
    if (cx + w > x + 420) { cx = x - 400; cz += rowH + 26; rowH = 0; }
    const bx = cx + w / 2, bz = cz + d / 2;
    const data = { out: 99, show: 1 };
    if (def.shape === 'linear') { data.x2 = bx + 160; data.z2 = bz; }
    const b = createBuilding(sim, def.id, bx, bz, { complete: true, data });
    if (b) out.push({ type: def.id, id: b.id, x: b.x, z: b.z });
    cx += (def.shape === 'linear' ? 190 : w) + 22; rowH = Math.max(rowH, d);
  }
  rings.forEach((def, i) => { const b = createBuilding(sim, def.id, x + 300, z - 330, { complete: true, data: { out: 99, show: 1, radius: 55 + i * 28 } }); if (b) out.push({ type: def.id, id: b.id, x: b.x, z: b.z }); });
  return out;
}

export function makeDebug(sim) {
  return {
    /** Advance the whole simulation by a number of sim days. */
    fastForward(days = 1) { const steps = Math.round(days * DAY / 0.25); for (let i = 0; i < steps; i++) sim.step(0.25); return sim.state.time.day; },
    setAge: (n) => setAge(sim, n),
    showcaseBuildings: (x, z) => showcaseBuildings(sim, x, z),
    /** Add n of every resource (default 1000). */
    grantResources(n = 1000) { const res = sim.state.civ.res; for (const k in res) res[k] = Math.max(0, res[k] + n); return { ...res }; },
    /** A compact report of the city (for tuning and tests). */
    civReport() {
      const st = sim.state, civ = st.civ, counts = {};
      for (const b of st.buildings) if (b.civId === 0) { const k = b.type + (b.status === 'ruin' ? ':ruin' : b.progress < 1 ? ':site' : ''); counts[k] = (counts[k] || 0) + 1; }
      const roles = {};
      for (const p of st.people) if (p.civId === 0 && p.alive) roles[p.role] = (roles[p.role] || 0) + 1;
      const res = {}; for (const k in civ.res) res[k] = Math.round(civ.res[k]);
      return { day: st.time.day, age: civ.age, ageProgress: +civ.ageProgress.toFixed(2), pop: civ.stats.pop, housing: civ.stats.housing, res, storage: civ.storage, foodPerDay: civ.stats.foodPerDay,
        happiness: Math.round(civ.stats.happiness), health: Math.round(civ.stats.health), births: civ.stats.births, deaths: civ.stats.deaths, radius: civ.radius, roles, counts, roads: st.roads.length, boats: st.boats.length };
    },
  };
}
