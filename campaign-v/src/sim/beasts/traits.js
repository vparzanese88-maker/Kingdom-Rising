// BEASTS — per-type nature of every mythological creature: how it fights, what it hunts, what it shrugs off.
// The catalogue numbers (hp, dmg, speed, range, height) live in data/creatures.js; this table adds the behaviour knobs.
// PURE JS.
import { clamp } from './util.js';

/**
 * style    attack style: melee | smash (area) | arrow | boulder | fire | bites (several victims) | tentacle | drain | snatch | root
 * ranged   attacks from def.range instead of closing in
 * reach    melee reach override in metres at scale 1 (default: def.range)
 * bmul     damage multiplier against buildings (0 = never harms buildings)
 * fire     share of fire damage taken (0 = immune)
 * smasher  will break a ring wall that stands between it and its prey
 * pref     how a RAVAGER weighs prey — distance is multiplied by these, so lower = preferred, 0 = ignored:
 *          p people · b buildings · c guardian creatures · f livestock
 * patrol   radius (m) a guard keeps around its home
 * sleepless never rests at night
 * pack     shares targets with nearby creatures of its own kind
 * restless a monster by nature: set to guard it may slip its leash (unless the god has the Shepherd aspect)
 */
const D = { style: 'melee', ranged: false, reach: 0, bmul: 0.5, fire: 1, smasher: false, pref: { p: 1, b: 2.2, c: 1.1, f: 1.6 }, patrol: 60, sleepless: false, pack: false, restless: false };
const T = (o) => ({ ...D, ...o, pref: { ...D.pref, ...(o.pref || {}) } });

const TRAITS = {
  dryad: T({ style: 'root', reach: 3, bmul: 0, pref: { p: 1, b: 0, c: 2, f: 0 }, patrol: 80 }),
  pegasus: T({ bmul: 0.3, pref: { p: 1, b: 0, c: 1, f: 0 }, patrol: 160 }),
  centaur: T({ style: 'arrow', ranged: true, bmul: 0.2, pref: { p: 1.1, b: 0, c: 1, f: 0.7 }, patrol: 120, pack: true }),
  harpy: T({ style: 'snatch', bmul: 0, pref: { p: 1.2, b: 0, c: 2.4, f: 1.2 }, patrol: 140, pack: true, restless: true }),
  minotaur: T({ style: 'smash', bmul: 3, smasher: true, pref: { p: 1.3, b: 0.8, c: 1, f: 3 }, restless: true }),
  gryphon: T({ bmul: 0.4, pref: { p: 1, b: 0, c: 0.9, f: 1.4 }, patrol: 90, sleepless: true }),
  cyclops: T({ style: 'boulder', ranged: true, bmul: 2.5, smasher: true, pref: { p: 1.5, b: 1, c: 1, f: 2 }, patrol: 110 }),
  cerberus: T({ style: 'bites', bmul: 0.5, pref: { p: 1, b: 0, c: 1, f: 2 }, patrol: 22, sleepless: true }),
  chimera: T({ style: 'fire', ranged: true, bmul: 0.6, fire: 0, pref: { p: 1, b: 1, c: 1, f: 1.5 }, restless: true }),
  phoenix: T({ style: 'fire', ranged: true, bmul: 0.3, fire: 0, pref: { p: 1, b: 1.2, c: 1, f: 0 }, patrol: 220, sleepless: true }),
  hydra: T({ style: 'bites', bmul: 1, smasher: true, pref: { p: 1, b: 1.6, c: 0.9, f: 1.5 }, restless: true }),
  colossus: T({ style: 'smash', bmul: 2, fire: 0, smasher: true, pref: { p: 1.4, b: 1, c: 1, f: 0 }, sleepless: true }),
  kraken: T({ style: 'tentacle', ranged: true, bmul: 1.5, pref: { p: 1, b: 1, c: 1, f: 0 }, patrol: 200, sleepless: true, restless: true }),
  dragon: T({ style: 'fire', ranged: true, bmul: 0.8, fire: 0, pref: { p: 1.1, b: 0.9, c: 1, f: 1.5 }, patrol: 260, sleepless: true, restless: true }),
  shade: T({ style: 'drain', bmul: 0, pref: { p: 1, b: 0, c: 1.4, f: 0 }, sleepless: true, pack: true }),
  spartos: T({ bmul: 0.5, pref: { p: 1, b: 3, c: 0.9, f: 0 }, patrol: 30, sleepless: true, pack: true }),
  titan: T({ style: 'smash', bmul: 1, fire: 0.5, smasher: true, pref: { p: 3, b: 1, c: 1.5, f: 0 }, sleepless: true }),
};
export const traitsOf = (type) => TRAITS[type] || D;

/** Body radius used for spacing and for "how close is close". */
export const bodyRadius = (c, def) => def.height * c.scale * (def.loco === 'swim' ? 0.5 : 0.32);
/** Strength multiplier of this individual (Menagerie aspect, hydra heads, summon scale). */
export const powerOf = (c) => { const p = c.data && c.data.power; return p > 0 ? p : 1; };
/** How far from its own centre this creature can strike. */
export function reachOf(c, def, tr) {
  const base = tr.ranged ? def.range * (0.75 + 0.25 * c.scale) : Math.max(2, (tr.reach || def.range) * c.scale);
  return base + bodyRadius(c, def);
}
/** Seconds between attacks: giants swing slowly, archers and fire-breathers take a breath. */
export const attackPeriod = (c, def, tr) => 1.3 + def.height * c.scale * 0.045 + (tr.ranged ? 0.8 : 0);
/** Cruising altitude above the ground for fliers. */
export const cruiseAlt = (c, def) => clamp(def.height * 2 + 12, 12, 34) * (0.75 + 0.25 * c.scale);
/** Deepest water (m) a walker wades before it has to swim. */
export const wadeDepth = (c, def) => Math.max(0.7, def.height * c.scale * 0.45);
/** Shallowest water a swimmer of this size can use. */
export const minSwimDepth = (c, def) => Math.max(3, def.height * c.scale * 0.26);
/** Turn rate in rad/s. Small things whip round; giants wheel like ships. */
export function turnRate(c, def) {
  const size = def.height * c.scale;
  if (def.loco === 'fly') return clamp(1.9 - size * 0.06, 0.7, 1.9);
  return clamp(4.6 / Math.sqrt(Math.max(1, size)), 0.35, 4);
}

// Sides. A creature's allegiance follows from its owner and stance; nothing else is stored.
export const BANE = 1;     // hunts mortals: ravagers, the Titan, rivals' monsters
export const WARD = 2;     // protects mortals: guards and followers
export const NEUTRAL = 0;  // roamers
export function sideOf(c) {
  if (c.owner === 'titan' || c.owner === 'rival' || c.stance === 'ravage') return BANE;
  if (c.stance === 'guard' || c.stance === 'follow') return WARD;
  return NEUTRAL;
}
const FIRE_CAUSE = /fire|burn|flame|lava|sun|scorch|meteor|ember/i;
export const isFireCause = (cause) => typeof cause === 'string' && FIRE_CAUSE.test(cause);
