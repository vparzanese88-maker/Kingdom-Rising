// SFX MAP — pure data: which sound belongs to which power, creature, impact, hazard and event, and how each sound
// is mixed and policed (priority, gain, reverb send, rate limit, how far it carries, caption). The synthesis
// recipes themselves are in sfxdesigns.js under the same ids. Runs in node for tests.
import { POWERS, POWER_BY_ID } from '../sim/data/powers.js';
import { CREATURES } from '../sim/data/creatures.js';

/**
 * meta: { prio, gain, send, min, far, floor, caption?, ui? }
 *   prio   voice priority (higher steals lower)          gain   linear output gain of the whole sound
 *   send   amount sent to the open-air reverb            min    minimum seconds between two plays of this id
 *   far    hearing-radius multiplier (thunder carries)   floor  attenuation never drops below this (the god always
 *   caption text for 'audio:caption'                             hears their own deeds, however far the camera is)
 *   ui     true: interface sound (not positional, not paused, own bus)
 */
const M = (prio, gain, send, min, far, floor, caption) => ({ prio, gain, send, min, far, floor, caption: caption || '' });
const CLASS = {
  power: M(6, 0.8, 0.25, 0.08, 1.6, 0.4),
  bigPower: M(7, 0.9, 0.32, 0.15, 3, 0.55),
  signature: M(9, 1, 0.36, 0.3, 4, 0.7),
  beast: M(5, 0.8, 0.3, 0.15, 2.2, 0.25),
  ui: { prio: 8, gain: 0.5, send: 0, min: 0.03, far: 1, floor: 1, caption: '', ui: true },
};

/** Powers whose sound is a continuous loop while channelled (bed kind in beds.js) — they also get an onset one-shot. */
export const CHANNEL_LOOPS = { raise: 'sculpt', lower: 'sculpt', smooth: 'sculpt', forest: 'growth', scorch: 'sear' };

/** Hazard kinds that sound for as long as they are active near the camera: kind → [bed, gain]. */
export const HAZARD_LOOPS = {
  tornado: ['roar', 1], quake: ['rumble', 1], volcano: ['rumble', 1], lava: ['rumble', 0.5], worldend: ['rumble', 1.2], chasm: ['rumble', 0.7],
  miasma: ['hiss', 1], curse: ['hiss', 0.6], blessing: ['shimmer', 0.6], aegis: ['shimmer', 1], spring: ['shimmer', 0.4], sunbeam: ['shimmer', 0.8],
  wave: ['water', 1], whirlpool: ['water', 1], flood: ['water', 0.8], deluge: ['water', 1.2], terror: ['dread', 1], gate: ['dread', 0.9], hunt: ['dread', 0.4],
  judgement: ['roar', 0.8], firestorm: ['roar', 0.6], sunray: ['sear', 0.7],
};
/** Base gains of the loop beds on the world bus. */
export const LOOP_GAIN = { roar: 0.75, rumble: 0.7, hiss: 0.3, shimmer: 0.16, water: 0.55, dread: 0.3, sculpt: 0.5, growth: 0.75, sear: 0.4 };

const BIG = ['storm', 'tornado', 'judgement', 'wave', 'flood', 'deluge', 'quake', 'meteor', 'volcano', 'golden_age', 'tartarus', 'firestorm', 'world_end', 'manifest', 'resurrect', 'fury'];
const CAPTIONS = {
  lightning: '', storm: '[A tempest gathers]', tornado: '[A whirlwind roars]', judgement: '[Thunder upon thunder]', wave: '[The sea surges]',
  flood: '[Waters rising]', deluge: '[The deluge begins]', quake: '[The earth groans]', meteor: '[A star falls, whistling]', volcano: '[The mountain erupts]',
  golden_age: '[A radiant chorus]', tartarus: '[The abyss opens]', firestorm: '[Fire rains down]', world_end: '[The world is unmade]',
  manifest: '[A choir: the god appears]', resurrect: '[A breath, then a chorus]', fury: '[War horn]', heal: '[Healing chimes]', terror: '[Dread whispers]',
  reap: '[A bell tolls]', wolves: '[Wolves howl]', plague: '[A sickly hiss]',
};

/** Every sound id → meta. */
export const SFX_META = {};
for (const p of POWERS) {
  const sig = !!p.god;
  const base = sig ? CLASS.signature : BIG.includes(p.id) ? CLASS.bigPower : CLASS.power;
  const meta = { ...base };
  meta.caption = sig ? `[${p.name}]` : (CAPTIONS[p.id] || '');
  if (p.target === 'none') meta.global = true;          // world-wide powers are not positional
  if (CHANNEL_LOOPS[p.id]) { meta.gain = 0.5; meta.min = 0.35; }
  SFX_META['power:' + p.id] = meta;
}
SFX_META['power:lightning'].min = 0.06;
SFX_META['power:lightning'].gain = 0.6;

const BEAST_CAPTION = {
  titan: '[The Titan bellows]', kraken: '[A horn from the abyss]', dragon: '[The drakon roars]', colossus: '[Bronze groans]', cyclops: '[A giant grunts]',
  cerberus: '[Three throats snarl]', hydra: '[Many heads hiss]', minotaur: '[A bull roars]', gryphon: '[A gryphon screams]', chimera: '[The chimera roars]',
  phoenix: '[The phoenix cries]', harpy: '[Harpies shriek]', pegasus: '[A winged horse whinnies]',
};
for (const c of CREATURES) {
  const meta = { ...CLASS.beast, caption: BEAST_CAPTION[c.id] || '' };
  if (c.id === 'titan') Object.assign(meta, { prio: 9, gain: 1, far: 8, floor: 0.6, send: 0.45 });
  else if (c.id === 'kraken' || c.id === 'colossus' || c.id === 'dragon' || c.id === 'cyclops' || c.id === 'hydra') Object.assign(meta, { prio: 7, far: 4, floor: 0.35, gain: 0.9 });
  SFX_META['beast:' + c.id] = meta;
}
Object.assign(SFX_META, {
  'beast:generic': { ...CLASS.beast },
  'beast:death': M(5, 0.7, 0.3, 0.25, 2.2, 0.1),
  thunder: M(7, 0.95, 0.42, 0.05, 7, 0.1, '[Thunder]'),
  'thunder:big': M(8, 1, 0.45, 0.08, 9, 0.2, '[Thunder cracks]'),
  'impact:meteor': M(8, 1, 0.4, 0.1, 6, 0.3, '[A shattering blast]'),
  'impact:bolt': M(5, 0.6, 0.25, 0.07, 2, 0.05),
  'impact:boulder': M(6, 0.85, 0.3, 0.08, 3, 0.1),
  'impact:wave': M(7, 0.9, 0.35, 0.2, 4, 0.2, '[A wave crashes]'),
  'impact:generic': M(5, 0.7, 0.25, 0.08, 2.5, 0.08),
  // minor impacts (the sim marks them minor: true): a giant's footfall, a charging body, an arrow — quiet and low priority
  'impact:step': M(2, 0.32, 0.15, 0.12, 2, 0),
  'impact:charge': M(4, 0.55, 0.2, 0.15, 1.5, 0),
  'impact:arrow': M(2, 0.3, 0.08, 0.05, 1, 0),
  'impact:fall': M(6, 0.9, 0.35, 0.3, 3.5, 0.15, '[A giant falls]'),
  'prayer:new': M(4, 0.6, 0.35, 0.5, 3, 0.5, '[A prayer rises]'),
  'prayer:answered': M(5, 0.7, 0.4, 0.3, 3, 0.55, '[A warm bell: a prayer answered]'),
  'prayer:expired': M(3, 0.55, 0.35, 0.8, 3, 0.45, '[A falling sigh: a prayer unanswered]'),
  xp: { ...M(1, 0.3, 0.1, 0.11, 1, 1), ui: true },
  unlock: { ...M(7, 0.7, 0.3, 0.4, 1, 1, '[A new power awakens]'), ui: true },
  omen: { ...M(7, 0.7, 0.4, 1, 1, 1, '[A low gong]'), ui: true },
  'build:start': M(2, 0.5, 0.2, 0.3, 1.2, 0),
  'build:done': M(3, 0.6, 0.25, 0.3, 1.5, 0),
  'build:collapse': M(4, 0.75, 0.3, 0.3, 2, 0),
  death: M(2, 0.5, 0.3, 0.45, 1.2, 0),
  'form:descend': { ...M(7, 0.7, 0.3, 0.4, 1, 1, '[A rush of wind: the god descends]'), ui: true },
  'form:ascend': { ...M(7, 0.7, 0.3, 0.4, 1, 1, '[A rising rush: the god ascends]'), ui: true },
  'weather:storm': { ...M(5, 0.7, 0.4, 5, 1, 1, '[Distant thunder]'), global: true },
  'ui:hover': { ...CLASS.ui, gain: 0.25, min: 0.04 },
  'ui:click': { ...CLASS.ui },
  'ui:open': { ...CLASS.ui, min: 0.08 },
  'ui:close': { ...CLASS.ui, min: 0.08 },
  'ui:error': { ...CLASS.ui, min: 0.15 },
  'ui:save': { ...CLASS.ui, min: 0.5, caption: '[Save chime]' },
  'ui:select': { ...CLASS.ui, gain: 0.4, min: 0.05 },
});

// Level corrections (dB), measured from offline renders of every sound through the full master chain: the set pieces
// that leaned on the limiter come down, the small sounds that vanished under the score come up.
const TRIM_DB = {
  'power:storm': -4, 'power:judgement': -6, 'power:wave': -4, 'power:flood': -2.5, 'power:deluge': -5.5, 'power:quake': -4, 'power:volcano': -6,
  'power:tartarus': -3, 'power:fury': -3.5, 'power:summon_cyclops': -2, 'power:summon_colossus': -3, 'power:summon_kraken': -5, 'power:manifest': -3.5,
  'power:monument': -1.5, 'power:world_end': -9, 'power:forge': -2, 'power:whirlpool': -2,
  'power:sig_zeus': -6, 'power:sig_hera': -2, 'power:sig_poseidon': -6, 'power:sig_athena': -1.5, 'power:sig_apollo': -3.5, 'power:sig_artemis': -3,
  'power:sig_ares': -3.5, 'power:sig_hephaestus': -2, 'power:sig_hades': -4,
  'beast:cyclops': -2, 'beast:colossus': -4, 'beast:kraken': -5.5, 'beast:titan': -8, 'thunder:big': -3.5, 'impact:meteor': -6, 'impact:wave': -1.5,
  'power:lightning': 4, 'power:smooth': 5, 'power:forest': 6, 'power:scorch': 2, 'impact:bolt': 5, 'prayer:expired': 4, xp: 9, death: 6,
  'build:start': 4, 'form:ascend': 3, 'ui:hover': 3, 'beast:spartos': 2,
};
for (const id of Object.keys(TRIM_DB)) SFX_META[id].gain = +(SFX_META[id].gain * Math.pow(10, TRIM_DB[id] / 20)).toFixed(3);

export const SFX_IDS = Object.keys(SFX_META);

export const metaFor = (id) => SFX_META[id] || null;
/** Sound id for a power (or null for an unknown power id). */
export const powerSfxId = (powerId) => (POWER_BY_ID[powerId] ? 'power:' + powerId : null);
/** Sound id for a creature type (unknown creatures get a generic call). */
export const beastSfxId = (type) => (SFX_META['beast:' + type] ? 'beast:' + type : 'beast:generic');
/** Sound id for an 'impact' event kind. */
export const impactSfxId = (kind) => (SFX_META['impact:' + kind] ? 'impact:' + kind : 'impact:generic');
/** Is this power channelled (its sound is a loop)? */
export const isChannel = (powerId) => !!CHANNEL_LOOPS[powerId];
/** How strongly a cast pushes the score's mood: [track, amount]. Big and world-wide deeds weigh more. */
export function castWeight(powerId) {
  const p = POWER_BY_ID[powerId];
  if (!p) return ['wonder', 0];
  let w = 0.26;
  if (p.radius >= 100 || p.target === 'none') w = 0.42;
  if (p.god) w = 0.6;
  if (p.id === 'world_end') w = 1.5;
  if (p.mode === 'channel') w = 0.3;
  return [p.align || 'wonder', w];
}
