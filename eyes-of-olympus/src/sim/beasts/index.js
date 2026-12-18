// BEASTS — mythological creatures and the god's animal forms. Owner: "beasts". See docs/ARCHITECTURE.md §9.
//
// Files:  registry.js     spawn / damage / kill / banish / query / command
//         ai.js           per-creature mind (think · act · special), death, decay, phoenix rebirth
//         locomotion.js   walking, flying and swimming bodies         traits.js   per-type nature
//         attack.js · strike.js   blows, blasts, fire, missiles       specials.js what makes each creature itself
//         forms.js · formControl.js · formActions.js   descend / possess / ascend, the real-time controller, form acts
//         wilds.js        benign creatures of legend wandering in on their own
//         compat.js       every call into another owner's territory, with standalone fallbacks
//
// sim.api (attached in init):
//   spawnCreature(type, x, z, {owner?, stance?, scale?, data?, count?, hpMult?, silent?}) → Creature | null
//   killCreature(c, cause, {byGod?})     damageCreature(c, amount, cause, {byGod?, by?: {kind, id}}) → damage dealt
//   banishCreature(c) → bool             creaturesInRadius(x, z, r, filter?) → Creature[] (living)
//   commandCreature(id, order) → {ok, reason?}       order: {x, z} | {stance} | {attack: {kind, id}}
//   descend(formId, x, z) · possess(creatureId) · ascend() → {ok, form?, reason?}
//   stepForm(rdt, input)                 formAction() → {ok, action?, n?, reason?}
//   setWildCreatures(on)                 let legend-creatures wander in by themselves (default on)
//   setCreatureStance(c|id, stance) → {ok, reason?}  the simulation's (not the god's) way to change any creature's
//                                        stance; clears target/order/cmd/aggro/march goal. Refuses a possessed body.
//   creatureRefuses(c, 'banish'|'possess') → reason | null   the god's word fails on the Titan of the finale while it is
//                                        strong (elder.js); banishCreature itself (the sim's own op) always works
// sim.debug: showcaseCreatures(x, z) → [{type, id, x, z, c}]
//
// State: state.creatures (schema in state.js), state.god.form, and state.beasts (this module's own slice).
// Events are listed at the top of each emitting file.
// PURE JS. Deterministic through sim.rng; the form controller is real-time and uses no randomness.
import { CREATURES, CREATURE_BY_ID } from '../data/creatures.js';
import { heightAt } from '../world.js';
import { fin } from './util.js';
import { beastState, spawnCreature, killCreature, damageCreature, banishCreature, creaturesInRadius, commandCreature, setCreatureStance, wordRefused, adoptCreature } from './registry.js';
import { stepCreatures } from './ai.js';
import { descend, possess, ascend, stepForm, formAction, stepFormSim, repairForm } from './forms.js';
import { stepWilds } from './wilds.js';

/**
 * One of every creature, standing idle in a row spaced by size, for looking at. They are frozen (no AI) until commanded.
 * Fliers stand on the ground; the kraken lies where it is put. Returns [{type, id, x, z, c}].
 */
function showcaseCreatures(sim, x, z) {
  const st = sim.state;
  if (!st) return [];
  x = fin(x, st.civ.center.x); z = fin(z, st.civ.center.z);
  const out = [];
  let total = 0;
  for (const def of CREATURES) total += Math.max(10, def.height * 1.6) * 2;
  let cx = x - total / 2;
  for (const def of CREATURES) {
    const gap = Math.max(10, def.height * 1.6);
    cx += gap;
    const before = st.creatures.length;
    const c = spawnCreature(sim, def.id, cx, z, { owner: 'god', stance: 'guard', count: 1, scale: 1, data: { frozen: true } });
    if (c && st.creatures.length === before + 1) {
      // exactly where asked, whatever the ground is: this is a display, not a habitat
      const g = heightAt(st.world, cx, z);
      c.x = cx; c.z = z; c.y = Math.max(g, st.world.seaLevel); c.homeX = cx; c.homeZ = z;
      c.heading = 0; c.speed = 0; c.anim = 'idle'; c.data.air = false; c.data.mode = 'idle';
      // menagerie must not skew a catalogue view
      c.scale = 1; c.maxHp = def.hp; c.hp = def.hp; c.data.power = 1;
      out.push({ type: def.id, id: c.id, x: cx, z, c });
    }
    cx += gap;
  }
  return out;
}

/** With no hazard engine present (tests), hazards this module created would never lapse: drop them when their time is up. */
function sweepOwnHazards(sim) {
  if (sim.api.spawnHazard) return;
  const H = sim.state.hazards, t = sim.state.time.t;
  for (let i = H.length - 1; i >= 0; i--) {
    const h = H[i];
    if ((h.source === 'creature' || h.source === 'titan') && t > h.t0 + h.dur) { H.splice(i, 1); sim.events.emit('hazard:removed', { h }); }
  }
}

/** Make loaded / foreign creature records safe for the AI (missing data blocks, unknown types, non-finite numbers). */
function repairCreatures(sim) {
  const st = sim.state, L = st.creatures;
  if (!Array.isArray(L)) { st.creatures = []; return; }
  for (let i = L.length - 1; i >= 0; i--) {
    const c = L[i];
    if (!c || !CREATURE_BY_ID[c.type] || !Number.isFinite(c.x) || !Number.isFinite(c.z)) { L.splice(i, 1); continue; }
    adoptCreature(st, c, CREATURE_BY_ID[c.type]);   // (targets are re-resolved lazily by the AI; nothing else to rebuild)
  }
}

export const systems = [{
  id: 'beasts',
  init(sim) {
    const api = sim.api;
    api.spawnCreature = (type, x, z, o) => spawnCreature(sim, type, x, z, o || {});
    api.killCreature = (c, cause, o) => killCreature(sim, c, cause, o || {});
    api.damageCreature = (c, amount, cause, o) => damageCreature(sim, c, amount, cause, o || {});
    api.banishCreature = (c) => banishCreature(sim, c);
    api.creaturesInRadius = (x, z, r, filter) => creaturesInRadius(sim, x, z, r, filter);
    api.commandCreature = (id, order) => commandCreature(sim, id, order);
    api.setCreatureStance = (c, stance) => setCreatureStance(sim, c, stance);
    api.creatureRefuses = (c, what) => (c && typeof c === 'object' ? wordRefused(c, what) : null);
    api.descend = (formId, x, z) => descend(sim, formId, x, z);
    api.possess = (creatureId) => possess(sim, creatureId);
    api.ascend = () => ascend(sim);
    api.stepForm = (rdt, input) => stepForm(sim, rdt, input);
    api.formAction = () => formAction(sim);
    api.setWildCreatures = (on) => { if (sim.state) beastState(sim.state).wilds = !!on; };
    sim.debug.showcaseCreatures = (x, z) => showcaseCreatures(sim, x, z);
  },
  newGame(sim) {
    beastState(sim.state);
  },
  afterLoad(sim) {
    beastState(sim.state);
    repairCreatures(sim);
    repairForm(sim);
  },
  step(sim, dt) {
    const st = sim.state;
    if (!st.beasts) beastState(st);
    stepCreatures(sim, dt);
    stepFormSim(sim);
    stepWilds(sim);
    sweepOwnHazards(sim);
  },
}];
