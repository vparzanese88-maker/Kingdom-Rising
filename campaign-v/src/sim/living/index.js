// THE LIVING WORLD around the civilization: fauna, sickness, rival settlements and their raids, faith / fear / hubris,
// prayers, the threats director and the death of the civilization. PURE JS; deterministic through sim.rng.
// Each concern is its own system (see the header of each file for its api, events and state).
//
//   compat.js     the only place other owners' ops are called (with local fallbacks) + housekeeping when they are absent
//   util.js       state.living store, spatial hash, land / coast finders, coarse A*
//   census.js     cached read-model of civ 0 (who is alive, what stands)
//   walkers.js    foreign mortals: movement, parties, journeys by land and sea
//   fauna.js · sickness.js · rivals.js (+ raids.js) · faith.js · prayers.js · threats.js · death.js · texts.js
import { compatSystem } from './compat.js';
import { faunaSystem } from './fauna.js';
import { sicknessSystem } from './sickness.js';
import { rivalsSystem } from './rivals.js';
import { faithSystem } from './faith.js';
import { prayerSystem } from './prayers.js';
import { threatsSystem } from './threats.js';
import { deathSystem } from './death.js';

export const systems = [compatSystem, faunaSystem, sicknessSystem, rivalsSystem, faithSystem, prayerSystem, threatsSystem, deathSystem];
