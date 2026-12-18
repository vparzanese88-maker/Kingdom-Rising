// Civ core · THE GOD'S EMPHASIS on the council. Seven sliders the player sets in the Council panel; the council AI reads
// them when it weighs what to build and how many hands to put where. A weight of 1 is the council's own judgement (the
// default, and exactly the behaviour of a city the god never touches); 0 tells it to neglect a concern, 2-3 to dwell on it.
// Saved in state.civ.will (see will.js). PURE JS.

/** The concerns the god may weigh, in the order the panel shows them. */
export const EMPHASES = ['food', 'housing', 'faith', 'defence', 'knowledge', 'trade', 'beauty'];
export const EMPHASIS_NAME = { food: 'Food', housing: 'Housing', faith: 'Faith', defence: 'Defence', knowledge: 'Knowledge', trade: 'Trade and craft', beauty: 'Beauty and comfort' };
export const EMPHASIS_DESC = {
  food: 'Fields, folds, fishers and granaries; more hands sent to the harvest.',
  housing: 'More homes than the people strictly need, built sooner.',
  faith: 'Standing stones, shrines, temples and their priests.',
  defence: 'Palisades and walls, watchtowers, barracks; a larger watch.',
  knowledge: 'Sighting stones, gnomon towers, observatories, academies, libraries.',
  trade: 'Workshops, quarries, mines, the agora, harbours, ships and gates.',
  beauty: 'Wells, healers, theatres, statues, aqueducts, gardens and great works.',
};
export const WEIGHT_MIN = 0, WEIGHT_MAX = 3;

/** Which concern each building type serves (types not listed serve none: the hearth, the god's own monument, ruins). */
export const EMPHASIS_OF = {};
{
  const put = (e, ids) => { for (const id of ids) EMPHASIS_OF[id] = e; };
  put('food', ['forager_hut', 'farm', 'pasture', 'fisher_hut', 'storage_pit', 'granary']);
  put('housing', ['shelter', 'roundhouse', 'stonehouse', 'domus', 'insula', 'aether_manor']);
  put('faith', ['standing_stone', 'shrine', 'temple', 'great_temple', 'floating_sanctum']);
  put('defence', ['palisade', 'stone_wall', 'great_wall', 'watchtower', 'barracks', 'aether_spire']);
  put('knowledge', ['stone_circle', 'gnomon_tower', 'observatory', 'great_observatory', 'academy', 'great_library', 'arcane_academy']);
  put('trade', ['woodcutter', 'quarry', 'mine', 'potter', 'smithy', 'marble_quarry', 'market', 'stoa', 'harbor', 'shipyard', 'lighthouse', 'sky_dock', 'aether_gate', 'aether_well']);
  put('beauty', ['well', 'healer', 'amphitheater', 'statue', 'aqueduct', 'hippodrome', 'palace', 'crystal_garden', 'colossus_statue', 'citadel']);
}

const fin = (v, d) => (Number.isFinite(v) ? v : d);
export const clampWeight = (v) => Math.max(WEIGHT_MIN, Math.min(WEIGHT_MAX, fin(Number(v), 1)));

/**
 * The weights the council should use now: null when it follows its own judgement entirely (every weight 1, or the god
 * said "leave them be"). Callers treat null as "no change", which keeps an untouched city bit-for-bit as it was.
 */
export function activeWeights(state) {
  const w = state && state.civ && state.civ.will;
  if (!w || w.leave || !w.weights) return null;
  let any = false;
  for (const k of EMPHASES) { const v = w.weights[k]; if (Number.isFinite(v) && v !== 1) { any = true; break; } }
  return any ? w.weights : null;
}
/** The weight of one concern (1 when unset). */
export const weightOf = (W, e) => (W && Number.isFinite(W[e]) ? W[e] : 1);

/** Scale how many of a type the council wants by a weight (w = 1 leaves it as it was). */
export function scaleWant(want, w) {
  if (w === 1 || !(want > 0)) return want;
  if (w > 1) return Math.ceil(want * w);
  return Math.round(want * w);
}
/** Shift a priority by a weight: ±22 per unit away from 1. */
export const shiftPri = (pri, w) => (w === 1 ? pri : pri + (w - 1) * 22);

/** Labour-seconds the citizens need to tear a building down (a quarter of what it took to raise, at least ten). */
export const razeWork = (def) => Math.max(10, (def && def.work ? def.work : 40) * 0.25);
