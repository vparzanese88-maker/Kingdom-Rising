// WORLD IDENTITY — which world a save holds, and whether its people has fallen. Owner: ui-core.
//
// Every world founded since world ids gets a stable id (Game.startNewRun → state.worldId, also meta.worldId). A world
// from before them is known by seed, god, people and city name (runKey); it is given the id legacyWorldId(runKey)
// whenever it is loaded, so every load of the same old save gives the same id and every save made from it is known
// as the same world.
//
//   runKey(snapOrState)          → 'seed|god|people|city' | null
//   worldIdOf(snapOrState)       → the stored id | null
//   legacyWorldId(key)           → 'legacy-…' (deterministic) | null
//   effectiveWorldId(snapOrState) → the stored id, else the legacy id of its runKey (null when neither can be told)
//   hasFallen(state | snap.rest) → the people is dead, or its tale ended with an ending they do not survive
//   metaFallen(meta)             → the same, from a slot's meta (store.list())
//   continueChoice(metas, sealed) → the save the title's Continue opens: the newest of a living world, else the newest
//   quickSaveElsewhere(meta, live, sealed) → the quick save holds ANOTHER world whose tale is over (F9 leaves it alone)
import { ENDINGS } from '../sim/story/endings.js';

/** Identify a run from a snapshot (or a live state) by seed, god, people and city — for saves without a world id. */
export function runKey(snapOrState) {
  if (!snapOrState || typeof snapOrState !== 'object') return null;
  const rest = snapOrState.rest || snapOrState;
  const world = snapOrState.world || {};
  const seed = Number(world.seed !== undefined ? world.seed : snapOrState.seed);
  const civ = rest.civ || {}, god = rest.god || {};
  if (!Number.isFinite(seed)) return null;
  return [seed, god.id || '', civ.peopleId || '', civ.name || ''].join('|');
}

/** The stable world id of a snapshot or a live state (null for worlds from before world ids). */
export function worldIdOf(snapOrState) {
  if (!snapOrState || typeof snapOrState !== 'object') return null;
  const rest = snapOrState.rest || snapOrState;
  return typeof rest.worldId === 'string' && rest.worldId ? rest.worldId : null;
}

/** 32-bit FNV-1a of a string, from a given basis. */
function fnv(str, basis) {
  let h = basis >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

/** The id an old world (no stored id) is given: the same for every load of the same world. */
export function legacyWorldId(key) {
  if (typeof key !== 'string' || !key) return null;
  return 'legacy-' + fnv(key, 0x811c9dc5).toString(36) + fnv(key, 0x050c5d1f).toString(36);
}

/** The id a snapshot or state is known by: its own, else the legacy id of its runKey. */
export function effectiveWorldId(snapOrState) {
  return worldIdOf(snapOrState) || legacyWorldId(runKey(snapOrState));
}

/** Has this people fallen (dead, or a tale ended with an ending they do not survive)? Takes a state or a snapshot's rest. */
export function hasFallen(state) {
  if (!state || !state.civ) return false;
  if (state.civ.alive === false) return true;
  const id = state.story && state.story.ending;
  return !!(id && ENDINGS[id] && ENDINGS[id].survives === false);
}

/** Does a slot's meta (store.list()) show a fallen people? */
export function metaFallen(m) {
  if (!m) return false;
  if (m.alive === false) return true;
  return !!(m.ending && ENDINGS[m.ending] && ENDINGS[m.ending].survives === false);
}

/** Is the world of this slot's meta over: its people fallen (or on the fallen-world list), or its tale ended? */
function metaOver(m, sealed) {
  if (!m) return false;
  if (metaFallen(m) || m.ending) return true;
  return !!(sealed && typeof m.worldId === 'string' && m.worldId && sealed.has(m.worldId));
}

/**
 * The save the title's Continue opens: the most recent save of a world whose people still live (not fallen, not on
 * the fallen-world list `sealed`, a Set of ids); only when there is none, the most recent save of all. `metas` is
 * store.list() (newest first). Sealed slots stay loadable from the Load screen.
 */
export function continueChoice(metas, sealed) {
  if (!Array.isArray(metas) || !metas.length) return null;
  const living = metas.find((m) => m && !metaFallen(m) && !(sealed && typeof m.worldId === 'string' && sealed.has(m.worldId)));
  return living || metas[0] || null;
}

/**
 * Does the quick save hold another world whose tale is over (its people fallen, on the fallen-world list, or an ending
 * reached) than the one in play? Then quick load (F9) must not take the player there: after "Shepherd a new people"
 * the quick save is still the ended world's until the new people is quick-saved. `live` = {worldId, fallen} of the
 * world in play. A save of a living world, or of the world in play itself, is the player's quick save as ever.
 */
export function quickSaveElsewhere(meta, live, sealed) {
  if (!meta || !live || !metaOver(meta, sealed)) return false;
  const id = typeof meta.worldId === 'string' && meta.worldId ? meta.worldId : null;
  const here = typeof live.worldId === 'string' && live.worldId ? live.worldId : null;
  if (id && here) return id !== here;
  // a save from before world ids: a fallen people's save cannot be of a people still alive
  return metaFallen(meta) && !live.fallen;
}
