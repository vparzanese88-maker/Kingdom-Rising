// Civ core · outposts on the minor isles (travel tier 3+): a shrine-stone, a few houses and a fisher's hut, settled by
// colonists who live and work there (p.out = isle index + 1; buildings carry data.out likewise and are not part of the town).
import { heightAt, slopeAt } from '../world.js';
import { lists, ctxOf } from './ctx.js';
import { createBuilding } from './buildings.js';
import { spawnPerson, logEvent } from './core.js';
import { houseForAge } from './council.js';

function isleSpot(sim, il, r0, used) {
  const w = sim.state.world;
  for (let r = r0; r < il.r * 0.9; r += 8) for (let k = 0; k < 12; k++) {
    const a = k * 0.5236 + r * 0.13, x = il.x + Math.cos(a) * r, z = il.z + Math.sin(a) * r;
    if (heightAt(w, x, z) < w.seaLevel + 1.5 || slopeAt(w, x, z) > 0.45) continue;
    if (used.some((u) => Math.hypot(u.x - x, u.z - z) < 14)) continue;
    used.push({ x, z });
    return { x, z };
  }
  return null;
}
/** Once a day: when ships can reach them, found a small colony on the next free isle. */
export function foundOutposts(sim) {
  const st = sim.state, civ = st.civ, L = lists(sim), flags = civ.flags;
  if (!civ.alive || civ.travel < 3 || civ.stats.pop < 160) return;
  const n = flags.outposts || 0;
  if (n >= st.world.isles.length || st.time.day - (flags.outpostDay || 0) < 14) return;
  const port = (L.byType.get('shipyard') || []).concat(L.byType.get('harbor') || []).find((b) => b.status === 'active' && b.progress >= 1 && !b.data.out);
  if (!port && !ctxOf(sim).instant) return;
  const il = st.world.isles[n], used = [], tag = n + 1;
  flags.outposts = n + 1; flags.outpostDay = st.time.day;
  const c = isleSpot(sim, il, 0, used);
  if (!c) return;                                   // a drowned or barren rock: skip it
  const made = [];
  const put = (type) => { const s = isleSpot(sim, il, 10, used); if (!s) return null; const b = createBuilding(sim, type, s.x, s.z, { complete: true, rot: Math.atan2(c.x - s.x, c.z - s.z), data: { out: tag } }); if (b) made.push(b); return b; };
  createBuilding(sim, 'standing_stone', c.x, c.z, { complete: true, data: { out: tag } });
  const house = houseForAge(Math.min(civ.age, 2));
  const homes = [put(house), put(house)].filter(Boolean);
  put('forager_hut');
  if (!homes.length) return;
  const rng = sim.rng, k = rng.int(5, 7);
  for (let i = 0; i < k; i++) spawnPerson(sim, { x: c.x + rng.range(-5, 5), z: c.z + rng.range(-5, 5), age: i < k - 1 ? rng.range(17, 36) : rng.range(4, 11), out: tag, homeId: homes[i % homes.length].id });
  logEvent(sim, `Colonists from ${civ.name} have founded an outpost on a far isle.`, 'good', c.x, c.z);
}
