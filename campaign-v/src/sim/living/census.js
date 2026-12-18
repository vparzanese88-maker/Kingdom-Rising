// LIVING WORLD — the census: one cheap pass over people and buildings, cached for ~1.5 sim-seconds, that every living
// system reads instead of scanning the state itself (faith supply, amenities, stores, shrines, who is alive …).
import { BUILDING_BY_ID } from '../data/buildings.js';
import { ctx, num, DAY } from './util.js';

/** How long a mortal in another shape (beast, tree, stone) still counts as one of the people, waiting to be given back:
 *  generous, so a god who changed a village has years to change it back. (A people wholly in other shapes is held
 *  for as long as it takes: see death.js.) */
export const HELD_DAYS = 24;

const FAITH_TYPES = { standing_stone: 1, shrine: 1, temple: 1, great_temple: 1, floating_sanctum: 1, divine_monument: 1, stone_circle: 1 };
const STORE_TYPES = { storage_pit: 1, granary: 1, market: 1, stoa: 1 };

function blank() {
  return { pop: 0, held: 0, stone: 0, adults: 0, children: 0, fertileM: 0, fertileF: 0, soldiers: 0, priests: 0, sick: 0, hurt: 0, inert: 0,
    faith: 0, fear: 0, hunger: 0, terrified: 0, devout: 0,
    faithFx: 0, happyFx: 0, healthFx: 0, defenseFx: 0, housing: 0, buildings: 0, burning: 0, sites: 0, ruins: 0,
    shrines: [], stores: [], pastures: [], houses: [], farms: [], healers: [], burningList: [], foreign: 0, raiders: 0 };
}

/** The current census of civ 0 (recomputed when older than 1.5 s or when the state object changed). */
export function census(sim) {
  const c = ctx(sim), st = sim.state, t = st.time.t;
  if (c.census && c.censusState === st && t - c.censusT < 1.5 && t >= c.censusT) return c.census;
  const k = c.census || (c.census = blank());
  k.pop = k.held = k.stone = k.adults = k.children = k.fertileM = k.fertileF = k.soldiers = k.priests = k.sick = k.hurt = k.inert = 0;
  k.faith = k.fear = k.hunger = k.terrified = k.devout = 0;
  k.faithFx = k.happyFx = k.healthFx = k.defenseFx = k.housing = k.buildings = k.burning = k.sites = k.ruins = k.foreign = k.raiders = 0;
  k.shrines.length = k.stores.length = k.pastures.length = k.houses.length = k.farms.length = k.healers.length = k.burningList.length = 0;
  const P = st.people;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (!p.alive) continue;
    if (p.civId !== 0) { k.foreign++; if (p.role === 'raider') k.raiders++; continue; }
    if (p.shape) {                                    // metamorphosed mortals do not work, eat, pray or breed …
      k.inert++;
      if (p.shape === 'stone') k.stone++;
      if (t - num(p.shapedT, t) < HELD_DAYS * DAY) k.held++;     // … but for years they are still the people's own, waiting
      continue;
    }
    k.pop++;
    if (p.age < 14) k.children++;
    else {
      k.adults++;
      if (p.age < 50) { if (p.sex === 'f') k.fertileF++; else k.fertileM++; }
      if (p.role === 'soldier') k.soldiers++; else if (p.role === 'priest') k.priests++;
    }
    if (p.sick > 0) k.sick++;
    if (p.health < 45) k.hurt++;
    const f = num(p.faith, 30), fr = num(p.fear, 0);
    k.faith += f; k.fear += fr; k.hunger += num(p.hunger, 0);
    if (fr > 75) k.terrified++;
    if (f > 70) k.devout++;
  }
  if (k.pop) { k.faith /= k.pop; k.fear /= k.pop; k.hunger /= k.pop; }
  const B = st.buildings;
  for (let i = 0; i < B.length; i++) {
    const b = B[i];
    if (b.civId !== 0) continue;
    if (b.status === 'ruin') { k.ruins++; continue; }
    if (b.status === 'site' || b.progress < 1) { k.sites++; continue; }
    const def = BUILDING_BY_ID[b.type];
    if (!def) continue;
    k.buildings++;
    if (b.status === 'burning') { k.burning++; k.burningList.push(b); }
    const fx = def.fx;
    k.faithFx += fx.faith || 0; k.happyFx += fx.happiness || 0; k.healthFx += fx.health || 0; k.defenseFx += fx.defense || 0;
    k.housing += def.housing || 0;
    if (FAITH_TYPES[b.type]) k.shrines.push(b);
    if (STORE_TYPES[b.type]) k.stores.push(b);
    if (b.type === 'pasture') k.pastures.push(b);
    else if (b.type === 'farm') k.farms.push(b);
    else if (b.type === 'healer') k.healers.push(b);
    if (def.housing) k.houses.push(b);
  }
  c.censusT = t; c.censusState = st;
  return k;
}
/** Force the next census() call to recount (after mass changes inside one step). */
export function staleCensus(sim) { ctx(sim).censusT = -1e9; }
