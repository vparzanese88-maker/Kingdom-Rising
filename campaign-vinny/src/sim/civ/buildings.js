// Civ core · building lifecycle: creation, construction sites, completion, upgrades, damage, fire, ruin, removal,
// and reactions to the ground moving or the sea rising. PURE JS.
// Events emitted: 'building:added' {b} · 'building:changed' {b} (status, 25/50/75% milestones, upgrade, re-seat) · 'building:removed' {b}
//                 'building:razed' {b} (the citizens finished tearing down a building the god condemned; then 'building:removed')
import { WORLD, heightAt } from '../world.js';
import { newId } from '../state.js';
import { BUILDING_BY_ID } from '../data/buildings.js';
import { ctxOf, defOf, lists, markBuildings, protectedAt, nodesOfKind, DAY } from './ctx.js';
import { clearTrees, treesInRadius, igniteTree } from './trees.js';
import { logEvent, addResource } from './core.js';
import { wallDamage, wallHitFor, fixGates } from './walls.js';
import { razeWork } from './emphasis.js';
import { wallRadiusFor } from './plan.js';

/** Largest footprint a building may grow into along its upgrade chain (so the plot is big enough for what it becomes). */
const reserveCache = new Map();
export function reserveSize(type) {
  let r = reserveCache.get(type);
  if (r !== undefined) return r;
  let w = 0, d = 0, t = type, guard = 0;
  while (t && guard++ < 8) { const def = BUILDING_BY_ID[t]; if (!def) break; w = Math.max(w, def.w); d = Math.max(d, def.d); t = def.upTo; }
  r = { w, d, r: 0.42 * Math.hypot(w, d) + 1 };
  reserveCache.set(type, r);
  return r;
}
/** Occupancy radius of a placed building (current type). */
export const footRadius = (b) => { const def = defOf(b); return 0.42 * Math.hypot(def.w, def.d) + 1; };
/** How readily a building burns (timber burns, marble barely). */
export function flammability(def) {
  const c = def.cost || {};
  let tot = 0; for (const k in c) tot += c[k];
  if (!tot) return def.cat === 'divine' ? 0.05 : 0.5;
  return Math.max(0.12, Math.min(1, ((c.wood || 0) * 1.3) / tot + 0.1));
}

function initSite(b, def, factor, p0) {
  const need = {}; let total = 0;
  for (const k in def.cost) { const n = Math.ceil(def.cost[k] * factor); if (n > 0) { need[k] = n; total += n; } }
  b.data.need = need; b.data.total = total; b.data.p0 = p0;
}
/** Fraction of the construction materials already on site. */
export function materialFrac(b) {
  const d = b.data;
  if (!d.need || !d.total) return 1;
  let left = 0; for (const k in d.need) left += d.need[k];
  return 1 - left / d.total;
}
/** The material this site still lacks most (or null). `have` (optional): civ.res, to prefer what is in stock. */
export function siteNeed(b, have) {
  const need = b.data.need; if (!need) return null;
  let best = null, bn = 0, alt = null;
  for (const k in need) { const n = need[k]; if (n <= 0) continue; if (!alt) alt = k; if (have && have[k] >= 1 && n > bn) { bn = n; best = k; } }
  return best || alt;
}
export function deliverTo(sim, b, kind, amount) {
  const need = b.data.need; if (!need || !need[kind]) return amount;
  const used = Math.min(need[kind], amount);
  need[kind] -= used;
  return amount - used;
}

/** Where an aqueduct that starts at (x,z) should run to: the nearest spring uphill, else toward the mountain. */
function aqueductEnd(sim, x, z) {
  const w = sim.state.world, h0 = heightAt(w, x, z);
  let best = null, bd = 900 * 900;
  for (const n of nodesOfKind(sim, 'spring')) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd && d > 120 * 120 && heightAt(w, n.x, n.z) > h0 + 6) { bd = d; best = n; } }
  if (best) return { x2: best.x, z2: best.z };
  const dx = w.peak.x - x, dz = w.peak.z - z, d = Math.hypot(dx, dz) || 1, len = Math.min(380, d * 0.6);
  return { x2: x + (dx / d) * len, z2: z + (dz / d) * len };
}

/** Create a building (a construction site unless opts.complete). No placement checks: callers choose the spot. */
export function createBuilding(sim, type, x, z, opts = {}) {
  const def = BUILDING_BY_ID[type];
  if (!def || !Number.isFinite(x) || !Number.isFinite(z)) return null;
  const st = sim.state, ctx = ctxOf(sim);
  x = Math.max(-WORLD.HALF + 2, Math.min(WORLD.HALF - 2, x)); z = Math.max(-WORLD.HALF + 2, Math.min(WORLD.HALF - 2, z));
  const complete = !!opts.complete;
  const b = {
    id: newId(st), type, civId: opts.civId ?? 0, x, z, y: heightAt(st.world, x, z), rot: Number.isFinite(opts.rot) ? opts.rot : 0,
    progress: complete ? 1 : 0, hp: complete ? def.hp : Math.max(1, def.hp * 0.25), maxHp: def.hp, status: complete ? 'active' : 'site', fire: 0,
    seed: sim.rng.int(1, 1e9), blessedUntil: 0, data: { ...(opts.data || {}) },
  };
  if (def.shape === 'ring' && !(b.data.radius > 0)) b.data.radius = b.civId === 0 ? wallRadiusFor(sim, type) : 110;
  if (def.shape === 'ring') fixGates(sim.state, b);              // its gates where the roads cross it now (walls.js)
  if (def.shape === 'linear' && !Number.isFinite(b.data.x2)) Object.assign(b.data, aqueductEnd(sim, x, z));
  if (type === 'farm') { if (!Number.isFinite(b.data.growth)) b.data.growth = complete ? sim.rng.range(0.1, 0.8) : 0; if (!Number.isFinite(b.data.stock)) b.data.stock = 0; }
  if (type === 'floating_sanctum' && complete) b.floating = true;
  if (!complete) initSite(b, def, 1, 0);
  st.buildings.push(b);
  // keep the id index current only if it held every building before this one; otherwise the next buildingById rebuilds it
  if (ctx.bIndexed === st.buildings.length - 1) { ctx.bById.set(b.id, b); ctx.bIndexed = st.buildings.length; }
  markBuildings(sim);
  if (def.shape !== 'ring' && def.shape !== 'linear') clearTrees(sim, x, z, 0.5 * Math.max(def.w, def.d) + 1.5);
  sim.events.emit('building:added', { b });
  return b;
}

function notable(def) { return def.work >= 240 || def.cat === 'wonder'; }

export function finishBuilding(sim, b, quiet) {
  const def = defOf(b), was = b.progress < 1 || b.status === 'site';
  b.progress = 1;
  if (b.status !== 'burning') { b.status = 'active'; b.hp = b.maxHp; }
  delete b.data.need; delete b.data.total; delete b.data.p0; delete b.data.up; delete b.data.ruinT; delete b.data.raw;
  if (b.status !== 'burning') delete b.data.breaches;            // a ring wall finished whole: no breach left in it
  if (b.type === 'floating_sanctum') b.floating = true;
  markBuildings(sim);
  sim.events.emit('building:changed', { b });
  if (was && !quiet && b.civId === 0 && notable(def) && !ctxOf(sim).instant && !b.data.out) {
    // the chronicle notes the first of each kind, and every further great work by its number — never house after house
    let n = 0;
    for (const o of sim.state.buildings) if (o.civId === 0 && o.type === b.type && o.progress >= 1 && o.status !== 'ruin' && !o.data.out) n++;
    const city = sim.state.civ.name || 'The city';
    if (n <= 1) logEvent(sim, `${city} completes ${def.housing ? 'its first' : /^[AEIOU]/.test(def.name) ? 'an' : 'a'} ${def.name}.`.replace(/ an? The /, ' the '), 'good', b.x, b.z);
    else if (!def.housing) logEvent(sim, `${city} completes its ${ORDINAL[n] || 'latest'} ${def.name}.`, 'good', b.x, b.z);
  }
}
const ORDINAL = [, , 'second', 'third', 'fourth', 'fifth', 'sixth'];
/** Add builder labour (in work-seconds). Progress cannot outrun the materials delivered. */
export function addLabour(sim, b, seconds) {
  if (b.progress >= 1 || b.status === 'ruin') return;
  const def = defOf(b), d = b.data;
  const p0 = d.p0 || 0, cap = p0 + (1 - p0) * materialFrac(b);
  const before = b.progress;
  b.progress = Math.min(cap, b.progress + seconds / Math.max(1, def.work));
  if (b.progress > before) {
    if (b.status !== 'burning') b.hp = Math.min(b.maxHp, b.hp + (b.progress - before) * b.maxHp * 0.75);
    if (b.progress >= 0.999) finishBuilding(sim, b);
    else if (((b.progress * 4) | 0) !== ((before * 4) | 0)) sim.events.emit('building:changed', { b });
  }
}
/** True when a site has all its materials but still needs labour, or still needs materials — i.e. is worth a builder's visit. */
export const siteStalled = (b) => b.progress >= (b.data.p0 || 0) + (1 - (b.data.p0 || 0)) * materialFrac(b) - 1e-4;

/** Collapse into a ruin. */
/** quiet: the caller tells of it itself (e.g. one line for everything one heave of the ground brought down). */
export function ruinBuilding(sim, b, cause, byGod, quiet) {
  if (b.status === 'ruin') return;
  const def = defOf(b), stood = b.progress >= 1 || !!b.data.up;   // a half-raised rebuild knocked down again is no news
  b.status = 'ruin'; b.hp = 0; b.fire = 0;
  b.data.ruinT = sim.state.time.t;
  if (stood || b.data.p0 > 0) delete b.data.raw; else b.data.raw = 1;                 // works knocked down before they ever stood leave only rubble, soon cleared
  if (b.type === 'farm') { b.data.growth = 0; b.data.stock = 0; }
  if (b.floating) b.floating = false;
  markBuildings(sim);
  sim.events.emit('building:changed', { b });
  sim.events.emit('building:ruined', { b, cause, byGod: !!byGod });
  if (!quiet && b.civId === 0 && stood && (notable(def) || byGod) && def.cat !== 'divine') {
    const why = cause === 'fire' ? 'burns to the ground' : cause === 'flood' ? 'is swallowed by the water' : cause === 'earth' ? 'collapses as the ground shifts' : 'lies in ruins';
    logEvent(sim, `The ${def.name} ${why}.`, 'bad', b.x, b.z);
  }
}
export function removeBuilding(sim, b) {
  const st = sim.state, i = st.buildings.indexOf(b);
  if (i < 0) return;
  st.buildings.splice(i, 1);
  const ctx = ctxOf(sim);
  if (ctx.bIndexed === st.buildings.length + 1) { ctx.bById.delete(b.id); ctx.bIndexed = st.buildings.length; }
  markBuildings(sim);
  sim.events.emit('building:removed', { b });
}
export function setBurning(sim, b, intensity) {
  if (b.status === 'ruin' || defOf(b).cat === 'divine' || defOf(b).fireproof) return false;
  if (protectedAt(sim, b.x, b.z)) return false;
  const was = b.status;
  b.status = 'burning';
  b.fire = Math.max(b.fire || 0, Math.max(0.05, Math.min(1, intensity)));
  if (was !== 'burning') { markBuildings(sim); sim.events.emit('building:changed', { b }); }
  return true;
}
export function douse(sim, b) {
  if (b.status !== 'burning') { b.fire = 0; return; }
  b.fire = 0; b.status = b.progress < 1 ? 'site' : 'active';
  markBuildings(sim);
  sim.events.emit('building:changed', { b });
}
export function hurtBuilding(sim, b, amount, cause, byGod, quiet) {
  if (!(amount > 0) || b.status === 'ruin') return;
  if (protectedAt(sim, b.x, b.z)) return;
  // a blow on a ring wall breaks the section it lands on (walls.js: a broken section is a breach mortals walk through)
  const hit = wallHitFor(sim.state, b.id);
  if (hit && wallDamage(b, hit.x, hit.z, amount) && b.civId === 0 && !quiet) logEvent(sim, `The ${defOf(b).name} is breached.`, 'bad', hit.x, hit.z);
  b.hp -= amount;
  if (b.hp <= 0) ruinBuilding(sim, b, cause, byGod, quiet);
}

/** Start rebuilding in place as the next type of the upgrade chain (a site that keeps its tenants). */
export function beginUpgrade(sim, b, instant) {
  const def = defOf(b), nd = BUILDING_BY_ID[def.upTo];
  if (!nd || b.status === 'ruin') return false;
  b.type = nd.id; b.maxHp = nd.hp;
  delete b.data.breaches;
  if (nd.shape === 'ring') {
    const R0 = b.data.radius;
    b.data.radius = wallRadiusFor(sim, nd.id, b.data.radius || 0, b);     // (moved out if the larger masonry would stand on a work)
    if (b.data.radius !== R0 || !Array.isArray(b.data.gates)) fixGates(sim.state, b);   // moved out: new gates
  }
  if (instant) { b.progress = 1; b.hp = nd.hp; b.status = 'active'; delete b.data.need; delete b.data.total; delete b.data.p0; delete b.data.up; }
  else { b.progress = 0.45; b.status = 'site'; b.fire = 0; b.hp = Math.max(b.hp, nd.hp * 0.5); initSite(b, nd, 0.55, 0.45); b.data.up = 1; }
  markBuildings(sim);
  sim.events.emit('building:changed', { b });
  return true;
}
/** Re-open a standing ring wall as a site with a larger radius (the town outgrew it). */
export function beginExtension(sim, b, radius) {
  const def = defOf(b);
  if (def.shape !== 'ring' || b.status === 'ruin') return false;
  b.data.radius = radius; b.progress = 0.5; b.status = 'site'; delete b.data.breaches; fixGates(sim.state, b);
  initSite(b, def, 0.5, 0.5);
  markBuildings(sim);
  sim.events.emit('building:changed', { b });
  return true;
}
/** Turn a ruin back into a construction site of the same type (the council rebuilding). */
export function beginRebuild(sim, b) {
  if (b.status !== 'ruin') return false;
  const def = defOf(b);
  b.status = 'site'; b.progress = 0.3; b.hp = def.hp * 0.3; b.maxHp = def.hp; b.fire = 0;
  b.y = heightAt(sim.state.world, b.x, b.z);
  initSite(b, def, 0.7, 0.3);
  if (b.type === 'campfire' && b.data.need) { delete b.data.need.stone; b.data.total = 0; for (const k in b.data.need) b.data.total += b.data.need[k]; }   // the ring-stones still lie there: it wants only fresh wood
  delete b.data.ruinT; delete b.data.raw; delete b.data.breaches;
  markBuildings(sim);
  sim.events.emit('building:changed', { b });
  return true;
}

/** Set fire to a building of civ 0 standing within r of a point (used by burning trees). */
export function igniteNear(sim, x, z, r) {
  for (const b of sim.state.buildings) {
    if (b.status === 'ruin' || b.status === 'burning') continue;
    const def = defOf(b); if (def.shape) continue;
    const rr = r + Math.max(def.w, def.d) * 0.5, dx = b.x - x, dz = b.z - z;
    if (dx * dx + dz * dz < rr * rr && sim.rng.chance(flammability(def))) { setBurning(sim, b, 0.2); return; }
  }
}

/** Fire, flood and decay. Called with the seconds elapsed since the last call (about twice a sim-second). */
export function stepBuildings(sim, dt) {
  const st = sim.state, ctx = ctxOf(sim), L = lists(sim), wx = st.weather, rng = sim.rng, t = st.time.t;
  if (L.burning.length || st.buildings.some((b) => b.status === 'burning' && b.civId !== 0)) {
    const dry = Math.max(0.05, Math.min(1.6, 1 - (wx.wetness || 0) * 0.8 - (wx.rain || 0) * 0.9 - (wx.snowCover || 0) * 0.5 + (wx.drought || 0) * 0.6));
    const wind = wx.wind || 0, wdx = Math.sin(wx.windDir || 0), wdz = Math.cos(wx.windDir || 0);
    const burning = st.buildings.filter((b) => b.status === 'burning');
    for (const b of burning) {
      const def = defOf(b), flam = flammability(def);
      const crewSeconds = ctx.fighters.get(b.id) || 0;   // person-seconds of bucket work since the last call
      b.fire += (0.035 * flam * dry - (wx.rain || 0) * 0.14 - (wx.snow || 0) * 0.05 - (flam < 0.2 ? 0.01 : 0)) * dt - crewSeconds * 0.02;
      if (b.fire <= 0) { douse(sim, b); continue; }
      if (b.fire > 1) b.fire = 1;
      if (!protectedAt(sim, b.x, b.z)) {
        b.hp -= b.maxHp * 0.02 * b.fire * (0.35 + flam) * dt;
        if (b.type === 'farm') b.data.growth = Math.max(0, (b.data.growth || 0) - 0.1 * dt);
        if (b.hp <= 0) { ruinBuilding(sim, b, 'fire', false); continue; }
      } else { douse(sim, b); continue; }
      // spread to neighbours and trees, downwind first
      if (def.shape) continue;
      if (rng.chance(0.09 * b.fire * dry * (1 + wind / 12) * dt)) {
        const reach = 9 + wind * 0.8 + Math.max(def.w, def.d) * 0.5;
        const cx = b.x + wdx * wind * 0.7, cz = b.z + wdz * wind * 0.7;
        let pick = null, n = 0;
        for (const o of st.buildings) {
          if (o === b || o.status === 'ruin' || o.status === 'burning') continue;
          const od = defOf(o); if (od.shape || od.cat === 'divine') continue;
          const rr = reach + Math.max(od.w, od.d) * 0.5, dx = o.x - cx, dz = o.z - cz;
          if (dx * dx + dz * dz < rr * rr && rng.chance(flammability(od))) { n++; if (rng.next() < 1 / n) pick = o; }
        }
        if (pick) setBurning(sim, pick, 0.15);
        const trees = treesInRadius(sim, cx, cz, reach + 3);
        if (trees.length) igniteTree(sim, trees[(rng.next() * trees.length) | 0]);
      }
    }
  }
  ctx.fighters.clear();
  // the sea: buildings standing in water are undermined (harbour works tolerate a little)
  const sea = st.world.seaLevel;
  for (let i = st.buildings.length - 1; i >= 0; i--) {
    const b = st.buildings[i];
    if (b.civId !== 0) continue;
    const def = defOf(b);
    if (b.status === 'ruin') {
      // ruins nobody rebuilds are eventually cleared away (sooner if drowned)
      const age = t - (b.data.ruinT || 0);
      if (age > (b.data.raw ? 30 : DAY * (b.y < sea - 0.5 ? 1 : 9))) removeBuilding(sim, b);
      continue;
    }
    if (def.shape) continue;
    const tol = def.site === 'coast' ? 1.6 : 0.5;
    if (b.y < sea - tol && !protectedAt(sim, b.x, b.z)) {
      b.hp -= b.maxHp * 0.035 * dt * Math.min(3, (sea - tol - b.y) + 0.5);
      if (b.status === 'burning') douse(sim, b);
      if (b.type === 'farm') { b.data.growth = 0; b.data.stock = 0; }
      if (b.hp <= 0) ruinBuilding(sim, b, 'flood', false);
    }
  }
}

/** Terrain was edited inside rect: re-seat buildings; ground that moves a lot cracks and topples them. */
export function onHeightChanged(sim, rect) {
  const st = sim.state; if (!st || !rect) return;
  const ctx = ctxOf(sim);
  ctx.walkDirty = true;
  if (ctx.selfSculpt > 0) return;
  const w = st.world;
  let fell = null;
  for (let i = st.buildings.length - 1; i >= 0; i--) {
    const b = st.buildings[i], def = defOf(b);
    const r = def.shape === 'ring' ? (b.data.radius || 0) : Math.max(def.w, def.d) * 0.5 + 8;
    if (b.x + r < rect.x0 || b.x - r > rect.x1 || b.z + r < rect.z0 || b.z - r > rect.z1) continue;
    const ny = heightAt(w, b.x, b.z), dy = ny - b.y;
    if (Math.abs(dy) < 0.04) continue;
    b.y = ny;
    if (!def.shape && b.status !== 'ruin' && def.cat !== 'divine' && !protectedAt(sim, b.x, b.z)) {
      const acc = (b.data.shift || 0) + Math.abs(dy);
      b.data.shift = acc;
      if (acc > 1.2) {
        const stood = b.status !== 'ruin' && (b.progress >= 1 || !!b.data.up);
        // byGod: the god's own sculpting (rect.byGod, set by the divine module) — not a quake, a beast or the city's own terracing.
        // The line for what falls is told below, one for the whole heave (quiet here).
        hurtBuilding(sim, b, b.maxHp * Math.min(1, Math.abs(dy) / 3.5), 'earth', !!rect.byGod, true);
        // ruinBuilding tells of great works itself; the homes and huts the moving ground brings down are told here
        if (stood && b.status === 'ruin' && b.civId === 0 && def.cat !== 'divine') (fell || (fell = [])).push(def.name);
      }
    }
    if (st.buildings[i] === b) sim.events.emit('building:changed', { b });
  }
  if (fell) logFallen(sim, fell, rect);
}
/** One chronicle line for the buildings one heave of the ground brought down ("The Hide Shelter collapses …"). */
function logFallen(sim, names, rect) {
  const x = (rect.x0 + rect.x1) / 2, z = (rect.z0 + rect.z1) / 2, city = sim.state.civ.name || 'the city';
  const count = new Map();
  for (const n of names) count.set(n, (count.get(n) || 0) + 1);
  const parts = [...count].map(([n, k]) => (k === 1 ? `the ${n}` : `${k === 2 ? 'two' : k === 3 ? 'three' : k} ${plural(n)}`));
  const list = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0];
  if (names.length === 1) logEvent(sim, `${list[0].toUpperCase()}${list.slice(1)} of ${city} collapses as the ground shifts.`, 'bad', x, z);
  else logEvent(sim, `The ground shifts under ${city}: ${list} collapse.`, 'bad', x, z);
}
const plural = (n) => (/[^aeiou]y$/.test(n) ? n.slice(0, -1) + 'ies' : /(s|sh|ch|x)$/.test(n) ? n + 'es' : /^(.*['’]s) (.*)$/.test(n) ? n.replace(/^(.*['’]s) (.*)$/, (m, a, b) => `${a} ${plural(b)}`) : n + 's');

/**
 * Tear-down labour on a building the god condemned (b.data.raze: 0..1). When it is done the building is cleared away and
 * two fifths of what it cost go back into the stores (the timber and dressed stone are carried home).
 */
export function razeLabour(sim, b, seconds) {
  if (b.data.raze === undefined || sim.state.buildings.indexOf(b) < 0) return;
  const def = defOf(b);
  b.data.raze = Math.min(1, (Number.isFinite(b.data.raze) ? b.data.raze : 0) + seconds / razeWork(def));
  if (b.data.raze < 0.999) return;
  for (const k in def.cost || {}) addResource(sim, k, Math.floor(def.cost[k] * 0.4));
  if (b.civId === 0) logEvent(sim, `At the god's word, the people of ${sim.state.civ.name || 'the city'} have torn down the ${def.name}.`, 'info', b.x, b.z);
  sim.events.emit('building:razed', { b });
  removeBuilding(sim, b);
}
