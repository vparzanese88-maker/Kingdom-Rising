// DIVINE — where a power can take hold. One table of rules, asked BEFORE anything is changed, both by canCast(id, target)
// (so the HUD can say why a place will not do while the cursor is still over it) and by castPower (so the answer is
// the same sentence either way). Nothing here ever speaks of time: a power that is known and aimed somewhere sensible
// always works, as often as the god likes.
//
// Every rule returns null (fine) or a short human sentence. Rules only read the state. PURE JS.
import { heightAt } from '../world.js';
import { CREATURE_BY_ID } from '../data/creatures.js';
import { BUILDING_BY_ID } from '../data/buildings.js';
import { fin } from './env.js';
import { nearestShore } from './hazards/sea.js';

const land = (w, x, z) => heightAt(w, x, z) > w.seaLevel + 0.3;
const live = (b) => b.status !== 'ruin';

/** How near a click must be to a mortal / creature for a single-target power to take it (metres; mastery widens it). */
export const UNIT_REACH = 14;
export function creatureReach(v, m = 1) { const def = CREATURE_BY_ID[v.type]; return (6 + (def ? def.height * fin(v.scale, 1) : 3)) * m; }

/** The living creature a single-target power would take: the named entity, else the nearest whose body covers the place. */
export function pickCreature(E, x, z, entity, m = 1) {
  if (entity && entity.stance !== undefined && entity.alive) return entity;
  let best = Infinity, cr = null;
  for (const v of E.ops.creatures(x, z, 60 + 120 * m)) {
    if (!v.alive) continue;
    const d = Math.hypot(v.x - x, v.z - z);
    if (d < creatureReach(v, m) && d < best) { best = d; cr = v; }
  }
  return cr;
}
/** The living mortal a single-target power would take. */
export function pickPerson(E, x, z, entity, m = 1) {
  if (entity && entity.role !== undefined && entity.alive) return entity;
  const reach = UNIT_REACH * m;
  let best = reach * reach, p = null;
  for (const q of E.ops.people(x, z, reach)) {
    const d = (q.x - x) * (q.x - x) + (q.z - z) * (q.z - z);
    if (q.alive && q.shape == null && d < best) { best = d; p = q; }
  }
  return p;
}

function summonRule(type) {
  const def = CREATURE_BY_ID[type];
  return (E, x, z) => {
    const w = E.state.world;
    if (!def) return 'No such creature answers';
    if (def.loco === 'swim') return heightAt(w, x, z) <= w.seaLevel - 2 || nearestShore(w, x, z, true, 500, 20) ? null : 'Cast it on the sea';
    if (def.loco === 'walk' && heightAt(w, x, z) < w.seaLevel - 0.5 && !nearestShore(w, x, z, false, 300, 16)) return 'It needs ground to stand on';
    return null;
  };
}

/** powerId → (E, x, z, entity, m, r) → reason | null */
const RULES = {
  spring: (E, x, z) => (land(E.state.world, x, z) ? null : 'A spring needs rock to break from'),
  ore_gift: (E, x, z) => (land(E.state.world, x, z) ? null : 'The veins must be set in land'),
  herd: (E, x, z) => (land(E.state.world, x, z) ? null : 'Herds need land to graze'),
  wolves: (E, x, z) => (land(E.state.world, x, z) ? null : 'Wolves do not swim'),
  fertile: (E, x, z, entity, m, r) => (land(E.state.world, x, z) || E.ops.buildings(x, z, r).length ? null : 'Only the sea bed is here'),
  monument: (E, x, z) => (!land(E.state.world, x, z) ? 'It needs ground to stand on' : E.ops.buildings(x, z, 14, live).length ? 'Something already stands here' : null),
  whirlpool: (E, x, z) => { const w = E.state.world; return heightAt(w, x, z) <= w.seaLevel - 0.5 || nearestShore(w, x, z, true, 400, 16) ? null : 'Cast it on the sea'; },
  sea_bounty: (E, x, z, entity, m, r) => {
    const w = E.state.world;
    if (!land(w, x, z) || nearestShore(w, x, z, true, r, 16)) return null;
    const fishers = E.ops.buildings(x, z, r + 80, (b) => { const d = BUILDING_BY_ID[b.type]; return live(b) && !!d && d.role === 'fisher'; });
    return fishers.length ? null : 'There is no sea here to fill';
  },
  hero: (E, x, z, entity, m) => {
    const p = pickPerson(E, x, z, entity, m);
    return !p ? 'Choose a mortal' : p.hero ? `${p.name || 'This one'} already carries your spark` : null;
  },
  banish: (E, x, z, entity, m) => (pickCreature(E, x, z, entity, m) ? null : 'Choose a creature'),
  possess: (E, x, z, entity, m) => (pickCreature(E, x, z, entity, m) ? null : 'Choose a creature'),
};

/**
 * Would this power take hold at (x, z)? Returns null or the reason it would not.
 * @param {ReturnType<import('./env.js').createEnv>} E
 * @param {object} def  a POWERS entry   @param {object|null} entity  the resolved target entity, if any
 * @param {number} m  mastery multiplier of the power   @param {number} r  its effective radius
 */
export function targetReason(E, def, x, z, entity, m, r) {
  let rule = RULES[def.id];
  if (!rule && def.id.startsWith('summon_') && def.creature) rule = RULES[def.id] = summonRule(def.creature);
  return rule ? rule(E, x, z, entity, m, r) : null;
}
