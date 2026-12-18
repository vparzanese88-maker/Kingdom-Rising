// Ordered list of simulation systems. Order matters: earlier systems step first each tick.
import { systems as civSystems } from './civ/index.js';        // mortals: people, buildings, economy, ages
import { systems as livingSystems } from './living/index.js';  // fauna, sickness, rivals, faith, prayers, threats, death
import { systems as weatherSystems } from './weather/index.js';// natural + god-forced weather
import { systems as divineSystems } from './divine/index.js';  // god progression, powers, hazards
import { systems as beastSystems } from './beasts/index.js';   // mythological creatures, animal forms, possession
import { systems as storySystems } from './story/index.js';    // campaign

export const SYSTEMS = [...civSystems, ...livingSystems, ...weatherSystems, ...divineSystems, ...beastSystems, ...storySystems];
