// Lightning: THE place a bolt lands (sim.api.strikeLightning), and the natural bolts thunderstorms throw on their own.
// PURE JS, deterministic through sim.rng. Everything owned by other modules is reached through sim.api with
// optional calls, so a missing neighbour only means a bolt that scorches nothing.
//
// Events emitted here
//   'lightning' {x, y, z, big, byGod, shielded}    every bolt (y = ground or sea surface where it lands)
//   'impact'    {kind:'bolt', x, y, z, r, byGod}   the strike itself (camera shake, thunder crack); r = blast radius
import { clamp, lerp } from '../../core/rng.js';
import { WORLD, heightAt } from '../world.js';
import { BUILDING_BY_ID } from '../data/buildings.js';
import { ensureWeather } from './model.js';

/** Approximate full-grown height (m) per tree kind: taller trees draw the bolt. */
const TREE_HEIGHT = { oak: 9, pine: 13, olive: 5, cypress: 14, palm: 9, crystal: 11 };
const EDGE = WORLD.HALF - 2;
const NO_OPTS = Object.freeze({});
const BIG_BOLT = Object.freeze({ big: true });

const finiteOr = (v, def) => (typeof v === 'number' && v === v && v !== Infinity && v !== -Infinity ? v : def);

// ── neighbour look-ups (the civ / living / beasts modules own the spatial queries; plain scans are the fallback) ──

function scan(list, x, z, r, out) {
  if (!list) return out;
  const r2 = r * r;
  for (let i = 0; i < list.length; i++) {
    const e = list[i], dx = e.x - x, dz = e.z - z;
    if (dx * dx + dz * dz <= r2) out.push(e);
  }
  return out;
}
/** Always a fresh array: the handlers below mutate the world while we iterate, and a neighbour may reuse its result buffer. */
function query(sim, fn, list, x, z, r) {
  const f = sim.api[fn];
  if (typeof f === 'function') { const res = f(x, z, r); return Array.isArray(res) ? res.slice() : []; }
  return scan(list, x, z, r, []);
}
const dist = (e, x, z) => Math.hypot(e.x - x, e.z - z);

/** Distance from a point to a building's footprint (0 when inside), or -1 for buildings a bolt cannot single out. */
function buildingGap(b, x, z) {
  const def = BUILDING_BY_ID[b.type];
  if (!def || def.shape || b.status === 'ruin') return -1; // ring walls and spans are centred far from their stones
  return Math.max(0, dist(b, x, z) - 0.5 * Math.max(def.w, def.d));
}

// ── the strike ──────────────────────────────────────────────────────────────────────────────────

/**
 * A bolt lands at (x, z). The one place lightning does its work: events, fire, damage.
 * @param {{big?:boolean, byGod?:boolean, power?:number}} [opts]  big: a great bolt (wider blast) · byGod: thrown by the
 *        player (lethal, credited to the god) rather than by the weather · power: damage multiplier (default 1, 0..10)
 * @returns {{x:number, y:number, z:number}} where it landed (clamped inside the map; y = terrain or sea surface)
 */
export function strikeLightning(sim, x, z, opts) {
  const state = sim.state;
  if (!state) return { x: 0, y: 0, z: 0 };
  const o = opts || NO_OPTS, api = sim.api, rng = sim.rng;
  const big = !!o.big, byGod = !!o.byGod;
  const power = clamp(finiteOr(o.power, 1), 0, 10);
  x = clamp(finiteOr(x, 0), -EDGE, EDGE);
  z = clamp(finiteOr(z, 0), -EDGE, EDGE);
  const world = state.world, w = ensureWeather(state);
  const y = Math.max(heightAt(world, x, z), world.seaLevel);
  const r = big ? 16 : 8;
  const shielded = !!api.isProtected?.(x, z);

  sim.events.emit('lightning', { x, y, z, big, byGod, shielded });
  sim.events.emit('impact', { kind: 'bolt', x, y, z, r, byGod });
  if (shielded) return { x, y, z }; // the aegis drinks the bolt: light and thunder, no harm

  // Soaked wood does not catch: rain-lashed, sodden or snow-laden ground keeps a storm from burning the land down.
  const soak = clamp(Math.max(w.wetness, w.rain * 1.3, w.snowCover), 0, 1);
  if (byGod) strikeByGod(sim, state, x, z, r, big, power, soak < 0.8);
  else strikeByNature(sim, state, x, z, r, big, (1 - soak) * (1 - soak) * (0.45 + 0.55 * w.drought), rng);
  return { x, y, z };
}

/** The god's thunderbolt: slays, shatters and sets alight everything in its blast. */
function strikeByGod(sim, state, x, z, r, big, power, canBurn) {
  const api = sim.api, opt = { byGod: true };

  const trees = query(sim, 'treesInRadius', state.world.trees, x, z, r);
  for (let i = 0, lit = 0; i < trees.length && lit < (big ? 24 : 10); i++) {
    const t = trees[i];
    if (!t || t.state !== 0) continue;
    if (canBurn) { api.igniteTree?.(t); lit++; }
    else if (dist(t, x, z) < r * 0.4) { api.killTree?.(t); lit++; }     // too wet to burn: blasted to a snag
  }

  const buildings = query(sim, 'buildingsInRadius', state.buildings, x, z, r + 30);
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i], gap = b ? buildingGap(b, x, z) : -1;
    if (gap < 0 || gap > r) continue;
    const fall = 1 - 0.7 * (gap / r);
    if (canBurn) api.igniteBuilding?.(b, 0.4 + 0.6 * fall);
    api.damageBuilding?.(b, (big ? 420 : 150) * power * fall, 'lightning', opt);
  }

  const reach = big ? 11 : 6, core = big ? 5 : 2.5;                    // inside the core the bolt is death itself
  const people = query(sim, 'peopleInRadius', state.people, x, z, reach);
  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    if (!p || !p.alive) continue;
    const d = dist(p, x, z);
    api.damagePerson?.(p, (d <= core ? 400 : lerp(120, 25, (d - core) / (reach - core))) * power, 'lightning', opt);
  }

  const creatures = query(sim, 'creaturesInRadius', state.creatures, x, z, r);
  for (let i = 0; i < creatures.length; i++) {
    const c = creatures[i];
    if (!c || !c.alive || c.possessed) continue;                            // the god does not smite the body he wears
    api.damageCreature?.(c, (big ? 520 : 260) * power * (1 - 0.7 * Math.min(1, dist(c, x, z) / r)), 'lightning', opt);
  }
  const fauna = query(sim, 'faunaInRadius', state.fauna, x, z, core + 1.5);
  for (let i = 0; i < fauna.length; i++) if (fauna[i] && fauna[i].alive) api.killFauna?.(fauna[i], 'lightning');
}

/**
 * A bolt of the weather's own: it finds the tallest thing where it lands, may set it alight when the land is dry
 * (`fireChance`), cracks masonry, and only by rare bad luck catches one mortal standing in the open right under it.
 */
function strikeByNature(sim, state, x, z, r, big, fireChance, rng) {
  const api = sim.api;

  // a building under the bolt takes it (and shelters whoever is inside)
  const buildings = query(sim, 'buildingsInRadius', state.buildings, x, z, 30);
  let struck = null, best = 2.5;
  for (let i = 0; i < buildings.length; i++) {
    const gap = buildings[i] ? buildingGap(buildings[i], x, z) : -1;
    if (gap >= 0 && gap < best) { best = gap; struck = buildings[i]; }
  }
  if (struck) {
    const name = BUILDING_BY_ID[struck.type].name;
    const burns = rng.chance(fireChance * 0.8);
    if (burns) {
      api.igniteBuilding?.(struck, 0.35);
      const town = townOf(state, struck);
      if (town) api.logEvent?.(`Lightning has set the ${name} of ${town} ablaze.`, 'bad', x, z);
    }
    api.damageBuilding?.(struck, rng.range(12, 30) * (big ? 2 : 1), 'lightning', { byGod: false });
    return;
  }

  // otherwise the nearest living tree (a great bolt may fire a few)
  const trees = query(sim, 'treesInRadius', state.world.trees, x, z, r);
  let lit = 0;
  for (let n = big ? 3 : 1; n > 0; n--) {
    let tree = null, bestD = Infinity;
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      if (!t || t.state !== 0) continue;
      const d = dist(t, x, z);
      if (d < bestD) { bestD = d; tree = t; }
    }
    if (!tree) break;
    trees[trees.indexOf(tree)] = null;
    if (rng.chance(fireChance)) { api.igniteTree?.(tree); lit++; }
  }
  if (lit > 0 && isNearCity(state, x, z, 500)) api.logEvent?.(`Lightning has set the trees ${whereFromCity(state, x, z)} alight.`, 'bad', x, z);

  // and, rarely, one unlucky mortal within arm's reach of the strike: hurt, seldom killed
  const people = query(sim, 'peopleInRadius', state.people, x, z, 2.2);
  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    if (!p || !p.alive || p.shape) continue;                         // stone and tree do not mind the weather
    api.damagePerson?.(p, rng.range(30, 65), 'lightning', { byGod: false });
    break;
  }
}

/** The town a building belongs to, by name (the player's city or a rival town); null when it is no one's. */
function townOf(state, b) {
  if (b.civId === 0) return state.civ && state.civ.name ? state.civ.name : 'the city';
  const rivals = state.rivals || [];
  for (let i = 0; i < rivals.length; i++) if (rivals[i].id === b.civId) return rivals[i].name || null;
  return null;
}
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** "on the hills north of Eukarpia" style placing (−z is north on the map, as on the minimap). */
function whereFromCity(state, x, z) {
  const c = state.civ.center, name = state.civ.name || 'the city';
  const dx = x - c.x, dz = z - c.z;
  if (dx * dx + dz * dz < finiteOr(state.civ.radius, 40) ** 2) return `in ${name}`;
  const a = Math.atan2(dx, -dz), k = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  return `${COMPASS[k]} of ${name}`;
}

function isNearCity(state, x, z, margin) {
  const civ = state.civ;
  if (!civ || !civ.center) return false;
  return Math.hypot(x - civ.center.x, z - civ.center.z) < finiteOr(civ.radius, 40) + margin;
}

// ── natural lightning ───────────────────────────────────────────────────────────────────────────

const target = { x: 0, z: 0 }; // scratch: where the next natural bolt goes

/** Highest of n random points in a disc: bolts favour high ground. */
function highGround(world, rng, cx, cz, radius, n) {
  let bestH = -Infinity;
  for (let i = 0; i < n; i++) {
    const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * radius;
    const px = clamp(cx + Math.cos(a) * d, -EDGE, EDGE), pz = clamp(cz + Math.sin(a) * d, -EDGE, EDGE);
    const h = heightAt(world, px, pz);
    if (h > bestH) { bestH = h; target.x = px; target.z = pz; }
  }
}

function tallTree(state, rng) {
  const trees = state.world.trees;
  if (!trees || !trees.length) return false;
  let best = 0;
  for (let i = 0; i < 12; i++) {
    const t = trees[Math.floor(rng.next() * trees.length)];
    if (!t || t.state !== 0) continue;
    const score = (TREE_HEIGHT[t.kind] || 8) * finiteOr(t.scale, 1) + 0.03 * heightAt(state.world, t.x, t.z) + (isNearCity(state, t.x, t.z, 600) ? 6 : 0);
    if (score > best) { best = score; target.x = t.x; target.z = t.z; }
  }
  return best > 0;
}

function tallBuilding(state, rng) {
  const list = state.buildings;
  if (!list || !list.length) return false;
  let best = 0;
  for (let i = 0; i < 8; i++) {
    const b = list[Math.floor(rng.next() * list.length)];
    const def = b && BUILDING_BY_ID[b.type];
    if (!def || def.shape || b.status === 'ruin' || def.h < 6) continue; // huts and hearths are beneath the sky's notice
    const score = def.h + (b.floating ? 10 : 0);
    if (score > best) { best = score; target.x = b.x; target.z = b.z; }
  }
  return best > 0;
}

/** Choose where the storm throws its next bolt: the mountain, tall trees, tall buildings, high ground near the city or anywhere. */
function pickNaturalTarget(state, rng) {
  const world = state.world, civ = state.civ;
  // an erupting volcano gathers its own lightning in the ash plume
  const hz = state.hazards;
  if (hz) {
    for (let i = 0; i < hz.length; i++) {
      if (hz[i].kind === 'volcano' && rng.chance(0.6)) { highGround(world, rng, hz[i].x, hz[i].z, Math.max(40, finiteOr(hz[i].r, 120) * 0.7), 4); return; }
    }
  }
  const roll = rng.next();
  if (roll < 0.22 && world.peak) { highGround(world, rng, world.peak.x, world.peak.z, 320, 5); return; }
  if (roll < 0.42 && tallTree(state, rng)) return;
  if (roll < 0.54 && tallBuilding(state, rng)) return;
  if (civ && civ.center && rng.chance(0.4)) highGround(world, rng, civ.center.x, civ.center.z, finiteOr(civ.radius, 40) + 500, 4);
  else highGround(world, rng, 0, 0, WORLD.HALF * 0.95, 4);
}

/** Throw the weather's own bolts at a rate set by weather.lightning (none below 0.04; one every ~3 s in a full tempest). */
export function stepNaturalLightning(sim, dt) {
  const state = sim.state, w = state.weather;
  if (!(w.lightning > 0.04)) return;
  w.boltIn -= dt;
  if (w.boltIn > 0) return;
  const rng = sim.rng;
  w.boltIn = lerp(15, 3.2, w.lightning) * rng.range(0.35, 1.7);
  pickNaturalTarget(state, rng);
  strikeLightning(sim, target.x, target.z, rng.chance(0.1 + 0.1 * w.lightning) ? BIG_BOLT : NO_OPTS);
}
