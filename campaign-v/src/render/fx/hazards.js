// FX · hazard renderer registry: one renderer per kind in docs/ARCHITECTURE.md §9.3, and `generic` for anything else.
import { fire, lava, firestorm, sunray, sunbeam, volcano, meteor } from './hazards_fire.js';
import { wave, whirlpool, flood, deluge, spring, quake, chasm, tornado } from './hazards_water.js';
import { blessing, miasma, curse, terror, petrify, aegis, hunt, gate, judgement, worldend, generic } from './hazards_spirit.js';

/** kind → { create(F, h) → s, update(F, h, s, k, p), end(F, h, s), onHit?, onLightning? } */
export const HAZARD_FX = {
  fire, lava, tornado, meteor, firestorm, wave, whirlpool, flood, quake, volcano, miasma, blessing, curse, terror, petrify,
  chasm, aegis, spring, hunt, gate, sunbeam, sunray, judgement, worldend, deluge,
};
export const GENERIC_HAZARD_FX = generic;
