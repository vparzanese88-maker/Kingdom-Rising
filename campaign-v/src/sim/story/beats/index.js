// The whole campaign as data: six chapters (one per age), the finale, and the reactive deeds.
// Order matters only as a tie-break: when several beats are eligible in the same tick the earliest is presented.
import { STONE } from './stone.js';
import { BRONZE } from './bronze.js';
import { IRON } from './iron.js';
import { MARBLE } from './marble.js';
import { WONDERS } from './wonders.js';
import { AETHER } from './aether.js';
import { DEEDS } from './deeds.js';

export const BEATS = [...STONE, ...BRONZE, ...IRON, ...MARBLE, ...WONDERS, ...AETHER, ...DEEDS];
export const BEAT_BY_ID = Object.fromEntries(BEATS.map((b) => [b.id, b]));
