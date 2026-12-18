// BEASTS — how much of a city one monster of the world may break.
//
// A monster loosed by the world (owner 'wild' or 'rival') or the Titan of the finale is a season of terror, not the end
// of a people: it brings down at most a share of the city's standing buildings in a day, and a wild one, having broken
// its fill, turns back to the wilds. The Titan, glutted, stops breaking roofs and the story lets it go back to its
// mountain (story/titan.js). None of this touches the god: the god's own creatures, a body the god is wearing and every
// power stay unlimited.
//
// data.unbound (set by the story while the god stands with the Titan) lifts the bound: that ruin is the god's will.
// Creature data used: raze = {day, base, n, total, base0}   day: the sim day the count is for · base: the city's standing
// buildings when that day began · n: buildings it has brought down that day · total: all of them · base0: the city's
// size the first time it broke anything. PURE JS, deterministic (no randomness).
import * as ops from './compat.js';
import { creatureById } from './registry.js';
import { CREATURE_BY_ID } from '../data/creatures.js';

/** Share of the city's standing buildings one monster may bring down in a day, and in all (wild monsters only). */
export const RAZE_DAY = { titan: 0.12, other: 0.05 };
export const RAZE_ALL = 0.15;       // a wild monster that has broken this share of the city has had its fill
export const RAZE_TITAN_ALL = 0.4;  // the Titan: past this share it has made its point, and goes back to its mountain
const FLOOR = 2;                    // even a hamlet's monster may break a roof or two

/** Is this a creature of the world whose ruin is bounded (not the god's, not worn by the god)? */
export function bounded(c) {
  return !!c && !c.possessed && !(c.data && c.data.unbound) && (c.owner === 'wild' || c.owner === 'rival' || c.owner === 'titan');
}
function standing(st) {
  let n = 0;
  const B = st.buildings;
  for (let i = 0; i < B.length; i++) { const b = B[i]; if (b.civId === 0 && b.status !== 'ruin' && b.type !== 'ruin') n++; }
  return n;
}
/** The creature's books for today (created / rolled over on demand). */
function books(st, c) {
  const d = c.data || (c.data = {}), day = st.time.day | 0;
  let r = d.raze;
  if (!r || typeof r !== 'object') r = d.raze = { day: -1, base: 0, n: 0, total: 0, base0: 0 };
  if (r.day !== day) { r.day = day; r.base = standing(st); r.n = 0; if (!(r.base0 > 0)) r.base0 = r.base; }
  return r;
}
const isTitan = (c) => c.type === 'titan';
/** How many buildings this creature may still bring down today (Infinity for unbounded creatures). */
export function razeLeft(sim, c) {
  if (!bounded(c)) return Infinity;
  const r = books(sim.state, c);
  const day = Math.max(FLOOR, Math.ceil(r.base * (isTitan(c) ? RAZE_DAY.titan : RAZE_DAY.other)));
  const all = Math.max(FLOOR + 1, Math.ceil(r.base0 * (isTitan(c) ? RAZE_TITAN_ALL : RAZE_ALL)));
  return Math.max(0, Math.min(day - r.n, all - r.total));
}
/** Has it broken all it may in all (not only today)? */
export function glutted(sim, c) {
  if (!bounded(c)) return false;
  const r = books(sim.state, c);
  return r.total >= Math.max(FLOOR + 1, Math.ceil(r.base0 * (isTitan(c) ? RAZE_TITAN_ALL : RAZE_ALL)));
}

/** The striking source's creature (S.id), when its ruin is bounded; else null. */
export function boundedSource(sim, S) {
  if (!S || !S.id || S.all || S.byGod) return null;
  if (S.owner !== 'wild' && S.owner !== 'rival' && S.owner !== 'titan') return null;
  const c = creatureById(sim.state, S.id);
  return bounded(c) ? c : null;
}

/**
 * Damage a building on behalf of a creature, within its share. Returns true if the blow landed.
 * (Unbounded sources — the god's hand, the god's creatures — always land.)
 */
export function razeBuilding(sim, S, b, amount) {
  if (b.civId !== 0) { ops.damageBuilding(sim, b, amount, S.cause, S.byGod); return true; }
  const c = boundedSource(sim, S);
  if (!c) { ops.damageBuilding(sim, b, amount, S.cause, S.byGod); return true; }
  if (razeLeft(sim, c) <= 0) return false;
  const down = (q) => q.status === 'ruin' || q.type === 'ruin' || !(q.hp > 0);
  if (down(b)) return false;
  ops.damageBuilding(sim, b, amount, S.cause, S.byGod);
  if (down(b)) {
    const r = books(sim.state, c);
    r.n++; r.total++;
    if (glutted(sim, c)) sated(sim, c);
  }
  return true;
}

/** A wild monster that has broken its fill turns back to the wilds; the Titan's turning is the story's (titan.js). */
function sated(sim, c) {
  if (c.owner === 'titan') return;
  if (c.stance !== 'ravage' || c.owner !== 'wild') return;
  const d = c.data;
  if (d.glutted) return;
  d.glutted = true;
  c.stance = 'roam'; c.target = null; c.order = null;
  d.cmd = null; d.aggro = null; d.mode = 'idle'; d.think = 0;
  delete d.marchX; delete d.marchZ;
  const def = CREATURE_BY_ID[c.type];
  const name = !def ? 'The beast' : def.properName ? def.name : 'The ' + String(def.name).toLowerCase();
  ops.log(sim, `${name}, glutted on ruin, turns back toward the wilds.`, 'good', c.x, c.z);
}
