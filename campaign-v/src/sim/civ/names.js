// Civ core · original Greek-flavoured personal names from the syllable banks in data/peoples.js.
import { NAME_PARTS, coinName } from '../data/peoples.js';

/** A personal name for a mortal. Deterministic through the rng passed in (coinName filters clumsy or unlucky joins). */
export function personName(rng, sex) { return coinName(NAME_PARTS[sex === 'f' ? 'f' : 'm'], rng); }
