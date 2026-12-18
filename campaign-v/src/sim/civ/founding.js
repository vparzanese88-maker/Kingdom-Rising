// Civ core · founding a civilization: the start site (matched to the people), the first hearth and shelters, the founders.
import { heightAt, slopeAt, fertilityAt } from '../world.js';
import { ctxOf, peopleDef } from './ctx.js';
import { treeDensity, clearTrees } from './trees.js';
import { ensureStartResources } from './worldgen.js';
import { walkGrid } from './nav.js';
import { spawnPerson, logEvent } from './core.js';
import { createBuilding } from './buildings.js';
import { findSite, choosePrecinct, layOutTown } from './plan.js';

function distToRiver(w, x, z) {
  let bd = 1e9;
  for (const p of w.river || []) { const d = Math.hypot(p.x - x, p.z - z) - p.w * 0.5; if (d < bd) bd = d; }
  return bd;
}
/** Score every candidate spot on the main island for this people's way of life and return the best. */
export function chooseStartSite(sim) {
  const st = sim.state, w = st.world, sea = w.seaLevel, kind = peopleDef(st).site;
  let best = null, bs = -1e18;
  for (let z = -1250; z <= 1250; z += 44) for (let x = -1250; x <= 1250; x += 44) {
    const h = heightAt(w, x, z);
    if (h < sea + 2.5 || h > 230) continue;
    if (w.isles.some((il) => Math.hypot(il.x - x, il.z - z) < il.r * 2.8)) continue;
    // flat enough for a camp, with room to grow
    let lo = h, hi = h, wet = 0, room = 0, coast = 1e9;
    for (let k = 0; k < 8; k++) { const a = k * 0.7854; const hh = heightAt(w, x + Math.cos(a) * 34, z + Math.sin(a) * 34); lo = Math.min(lo, hh); hi = Math.max(hi, hh); if (hh < sea + 1) wet++; }
    if (wet || hi - lo > 7) continue;
    for (let k = 0; k < 16; k++) {
      const a = k * 0.3927, r = k % 2 ? 150 : 90, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, hh = heightAt(w, px, pz);
      if (hh > sea + 1.5 && slopeAt(w, px, pz) < 0.22) room++;
    }
    for (let r = 60; r <= 420 && coast > 1e8; r += 40) for (let k = 0; k < 12; k++) { const a = k * 0.5236; if (heightAt(w, x + Math.cos(a) * r, z + Math.sin(a) * r) < sea - 2) { coast = r; break; } }
    const river = distToRiver(w, x, z), water = Math.min(river, coast);
    const wood = treeDensity(sim, x, z) + treeDensity(sim, x + 96, z) + treeDensity(sim, x - 96, z) + treeDensity(sim, x, z + 96) + treeDensity(sim, x, z - 96), trees = Math.min(140, wood);
    let stone = 1e9;
    for (const n of w.nodes) if (n.kind === 'stone') stone = Math.min(stone, Math.hypot(n.x - x, n.z - z));
    const fert = fertilityAt(w, x, z);
    let s = room * 6 - (hi - lo) * 4 - Math.max(0, water - 120) * 0.12 - Math.max(0, stone - 150) * 0.05 + Math.min(60, trees) * 0.5;
    if (river < 45 || coast < 60) s -= 60;                         // not on the very brink
    switch (kind) {
      case 'coast': s += -Math.abs(coast - 110) * 0.5 + (h < 22 ? 20 : -h) + (Math.hypot(w.harbour.x - x, w.harbour.z - z) < 380 ? 40 : 0); break;
      case 'forest': s += trees * 1.1 + Math.min(160, Math.max(0, wood - 140)) * 0.6 + (h < 100 ? 10 : -30) + fert * 20; break;   // the deep woods, not merely a copse
      case 'highland': s += (h > 55 && h < 170 ? 70 : -Math.abs(h - 110) * 0.6) + Math.max(0, 60 - stone * 0.2) - Math.hypot(w.peak.x - x, w.peak.z - z) * 0.02; break;
      // open farmland by the river: the plain people want the river near and the woods far (a clearing in a forest is no plain)
      // (the river weighs more than the woods: where the whole valley is forest they settle by the water and clear it)
      default: s += fert * 90 + (h < 40 ? 25 : -h * 0.5) - Math.max(0, river - 120) * 0.6 + (river < 180 ? 50 : 0) - Math.max(0, wood - 70) * 1.1 - Math.min(60, trees) * 0.5; break;
    }
    if (s > bs) { bs = s; best = { x, z }; }
  }
  if (!best) { // a drowned or shattered world: anywhere dry will have to do
    for (let r = 0; r < 1400 && !best; r += 40) for (let k = 0; k < 16; k++) { const a = k * 0.3927, x = Math.cos(a) * r, z = Math.sin(a) * r; if (heightAt(w, x, z) > sea + 2) { best = { x, z }; break; } }
  }
  return best || { x: 0, z: 0 };
}

/** Found the player's civilization: sets civ.center/name/flags, places the hearth, shelters and founders. */
export function foundCivilization(sim) {
  const st = sim.state, civ = st.civ, w = st.world, rng = sim.rng, ctx = ctxOf(sim), people = peopleDef(st);
  const site = chooseStartSite(sim);
  civ.center = { x: site.x, z: site.z };
  civ.name = rng.pick(people.cityNames);
  civ.foundedDay = st.time.day;
  // the main avenue points at the nearest water (shore or river), like any sensible town
  let ax = 0, az = 1, bd = 1e9;
  for (let k = 0; k < 24; k++) {
    const a = k * 0.2618;
    for (let r = 40; r < bd && r <= 600; r += 20) if (heightAt(w, site.x + Math.cos(a) * r, site.z + Math.sin(a) * r) < w.seaLevel - 0.2) { bd = r; ax = Math.cos(a); az = Math.sin(a); break; }
  }
  civ.flags.axis = Math.atan2(az, ax);
  civ.flags.day = st.time.day;
  ensureStartResources(sim, site.x, site.z);
  ctx.walkDirty = true; walkGrid(sim, true);
  layOutTown(sim);
  choosePrecinct(sim);
  // farmers of the plain clear a field round their first fire; the others make do with a hearth-sized clearing
  clearTrees(sim, site.x, site.z, people.site === 'plain' || !people.site ? 45 : 20);
  civ.res.food = 90; civ.res.wood = 46; civ.res.stone = 24;
  createBuilding(sim, 'campfire', site.x, site.z, { complete: true });
  const homes = [];
  for (let i = 0; i < 4; i++) { const s = findSite(sim, 'shelter', i); if (s) homes.push(createBuilding(sim, 'shelter', s.x, s.z, { rot: s.rot, complete: true })); }
  const fs = findSite(sim, 'forager_hut', 0);
  if (fs) createBuilding(sim, 'forager_hut', fs.x, fs.z, { rot: fs.rot, complete: true });
  // founders: couples, a few children, and an elder who leads them
  const n = rng.int(16, 20), kids = rng.int(3, 5), founders = [];
  const at = () => { const [dx, dz] = rng.disc(14); return { x: site.x + dx, z: site.z + dz }; };
  const elder = spawnPerson(sim, { ...at(), age: rng.range(40, 47), sex: rng.chance(0.5) ? 'm' : 'f', role: 'leader', hero: true });
  civ.leaderId = elder.id; civ.flags.hadLeader = 1; founders.push(elder);
  const adults = n - kids - 1;
  for (let i = 0; i < adults; i++) founders.push(spawnPerson(sim, { ...at(), age: rng.range(16, 33), sex: i % 2 ? 'm' : 'f' }));
  for (let i = 0; i < kids; i++) founders.push(spawnPerson(sim, { ...at(), age: rng.range(2, 12) }));
  founders.forEach((p, i) => { if (homes.length) p.homeId = homes[i % homes.length].id; p.hunger = rng.range(5, 20); });
  civ.stats.pop = founders.length; civ.stats.peakPop = founders.length;
  logEvent(sim, `The ${people.name} raise their first hearth. They call the place ${civ.name}.`, 'story', site.x, site.z);

  return site;
}
