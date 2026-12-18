// BEASTS — the blow itself: what happens when a creature's attack lands, by fighting style.
// Used by the AI (ai.js) and by the god when wearing a creature (formActions.js, asGod = true).
// PURE JS. Deterministic (sim.rng only).
import { BUILDING_BY_ID } from '../data/buildings.js';
import { clamp } from './util.js';
import { traitsOf, powerOf, attackPeriod, bodyRadius, sideOf, BANE, WARD } from './traits.js';
import { srcOf, hitEntity, blast, breathe, queueStrike, announce, wouldHarm } from './strike.js';
import { isLive } from './registry.js';
import * as ops from './compat.js';
import { boundedSource, razeLeft } from './rampage.js';

/** Styles whose damage is dealt by an area blast (which filters victims by allegiance). */
const AREA = { smash: true, bites: true, boulder: true, fire: true, tentacle: true };

/** Buildings harpies raid: anything that stores or grows food. */
export function isLarder(b) {
  const def = BUILDING_BY_ID[b.type];
  return !!def && b.status !== 'ruin' && (def.cat === 'food' || (def.fx && def.fx.storage > 0));
}

/**
 * Perform one attack by creature `c` at the point (tx,tz), optionally against a known entity.
 * @param {string} kind  'person' | 'building' | 'creature' | 'fauna' | 'point'
 * @param {object|null} e the entity (null for 'point')
 * @param {number} dist  distance from the creature to the point
 * @param {boolean} asGod the god is wearing this creature (harms whatever is there; deaths are the god's)
 * @returns {number} how many things were struck (missiles in flight count as 1)
 */
export function performAttack(sim, c, def, kind, e, tx, tz, dist, asGod) {
  const st = sim.state, t = st.time.t, d = c.data, tr = traitsOf(c.type), rng = sim.rng;
  const size = def.height * c.scale, side = sideOf(c);
  const period = attackPeriod(c, def, tr);
  d.atk = t + period;
  d.animT = t + clamp(period * 0.75, 0.7, 2.6);
  c.anim = tr.style === 'fire' ? 'cast' : 'attack';
  let dmg = def.dmg * powerOf(c);
  // A gryphon defending its charge is at its fiercest.
  if (c.type === 'gryphon' && side === WARD && Math.hypot(c.x - c.homeX, c.z - c.homeZ) < 140) dmg *= 1.5;
  // Shades are thin things in daylight.
  if (c.type === 'shade' && st.time.dayPhase > 0.27 && st.time.dayPhase < 0.73) dmg *= 0.7;
  const S = srcOf(c, asGod);
  const harmful = asGod || side === BANE;
  // Area attacks spare whoever this creature has no quarrel with — except the one thing it is actually attacking
  // (an order from the god, or whoever struck it first), which always takes the blow.
  const direct = !!e && !wouldHarm(sim, S, kind, e);
  let n = 0;
  switch (tr.style) {
    case 'smash': {
      announce(sim, c, 'smash', tx, tz, 0);
      n = blast(sim, S, tx, tz, Math.max(3, size * 0.35), dmg, { bmul: tr.bmul, skipId: c.id });
      break;
    }
    case 'bites': {
      // several heads, several victims
      announce(sim, c, 'bites', tx, tz, 0);
      n = blast(sim, S, tx, tz, Math.max(4, size * 0.6), dmg, { bmul: tr.bmul, skipId: c.id });
      break;
    }
    case 'boulder': {
      if (dist > size * 0.9 + 6) {
        queueStrike(sim, c, 'boulder', tx, tz, Math.max(5, size * 0.7), dmg, 0.5 + dist / 38, asGod, kind, e);
        return 1;
      } else {
        announce(sim, c, 'smash', tx, tz, 0);
        n = blast(sim, S, tx, tz, Math.max(3, size * 0.4), dmg, { bmul: tr.bmul, skipId: c.id });
      }
      break;
    }
    case 'fire': {
      announce(sim, c, 'fire', tx, tz, 0.3);
      const wild = !harmful ? 0 : c.type === 'dragon' ? 0.85 : c.type === 'chimera' ? 0.5 : 0.3;
      n = breathe(sim, S, tx, tz, 6 + size * 1.1, dmg, wild);
      // Where a phoenix burns, the ash grows twice as green.
      if (c.type === 'phoenix') ops.addFertility(sim, tx, tz, 22, 0.12);
      break;
    }
    case 'arrow': {
      announce(sim, c, 'arrow', tx, tz, dist / 60);
      if (e && hitEntity(sim, S, kind, e, dmg, tr.bmul)) n = 1;
      break;
    }
    case 'tentacle': {
      announce(sim, c, 'tentacle', tx, tz, 0);
      n = blast(sim, S, tx, tz, Math.max(6, size * 0.3), dmg, { bmul: tr.bmul, skipId: c.id });
      n += drownBoats(sim, c, tx, tz, Math.max(14, size * 0.5), asGod);
      break;
    }
    case 'drain': {
      announce(sim, c, 'drain', tx, tz, 0);
      if (e && hitEntity(sim, S, kind, e, dmg, 0)) {
        n = 1;
        c.hp = Math.min(c.maxHp, c.hp + dmg * 0.5);
        if (kind === 'person' && e.civId === 0) ops.adjustFaith(sim, { x: tx, z: tz, r: 22 }, -1, 3);
      }
      break;
    }
    case 'snatch': {
      announce(sim, c, 'snatch', tx, tz, 0);
      if (kind === 'building' && e && isLarder(e)) {
        // fouling the stores: food is lost, the building is not harmed
        if (!ops.isProtected(sim, e.x, e.z) || asGod) {
          ops.addResource(sim, 'food', -(6 + 4 * rng.next()) * powerOf(c));
          ops.adjustFaith(sim, { x: e.x, z: e.z, r: 30 }, 0, 1.5);
          n = 1;
        }
      } else if (e && hitEntity(sim, S, kind, e, dmg, 0)) {
        n = 1;
        if (kind === 'person' && harmful) ops.addResource(sim, 'food', -1);
      }
      break;
    }
    case 'root': {
      announce(sim, c, 'root', tx, tz, 0);
      if (e && hitEntity(sim, S, kind, e, dmg, 0)) {
        n = 1;
        // A dryad turned to wrath does not kill: she plants.
        if (kind === 'person' && harmful && e.alive && rng.chance(0.3)) ops.transformPerson(sim, e, 'tree');
      }
      break;
    }
    default: {
      announce(sim, c, 'melee', tx, tz, 0);
      if (e && hitEntity(sim, S, kind, e, dmg, tr.bmul)) n = 1;
      else if (!e && asGod) n = blast(sim, S, tx, tz, Math.max(2.5, bodyRadius(c, def) + 1.5), dmg, { bmul: tr.bmul, skipId: c.id });
      return n;
    }
  }
  if (direct && AREA[tr.style] && isLive(kind, e)) {
    const landed = hitEntity(sim, S, kind, e, dmg, tr.bmul);
    if (landed) n++;
    if (tr.style === 'fire' && kind === 'building' && e.status !== 'ruin' && !spent(sim, S) && (asGod || !ops.isProtected(sim, e.x, e.z))) ops.igniteBuilding(sim, e, 0.6);
  }
  return n;
}

/** A monster of the world that has broken its share of the city today sets no more roofs alight (rampage.js). */
function spent(sim, S) { const b = boundedSource(sim, S); return !!b && razeLeft(sim, b) <= 0; }

/** Drag under every boat within r of the point. Guardian krakens spare the city's own fleet and blessed hulls. */
export function drownBoats(sim, c, x, z, r, asGod) {
  const st = sim.state, B = st.boats;
  if (!B || !B.length) return 0;
  const side = sideOf(c), t = st.time.t;
  let n = 0;
  for (let i = B.length - 1; i >= 0; i--) {
    const b = B[i];
    if (Math.hypot(b.x - x, b.z - z) > r) continue;
    if (!asGod) {
      if (side === WARD && b.civId === 0) continue;
      if (side !== BANE && side !== WARD) continue;
      if (b.safeUntil > t) continue;             // guided by the dolphin
      if (ops.isProtected(sim, b.x, b.z)) continue;
    }
    if (ops.sinkBoat(sim, b, c)) {
      n++;
      sim.events.emit('impact', { kind: 'wave', x: b.x, y: st.world.seaLevel, z: b.z, r: 18 });
      if (b.civId === 0) {
        ops.log(sim, 'The kraken drags a ship under.', 'bad', b.x, b.z);
        ops.adjustFaith(sim, { x: b.x, z: b.z, r: 220 }, 0, 4);
      }
    }
  }
  return n;
}
