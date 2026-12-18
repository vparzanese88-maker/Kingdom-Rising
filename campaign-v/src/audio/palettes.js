// PALETTES — pure: turns "what is happening in the world" into a SCORE SPEC the composer can write bars for.
//   buildSpec({scene, age, godId, moods, chamber}) → spec
// A spec fixes key, mode, metre options, tempo, dynamics, phrase form and the level/instrument/style of every ROLE.
// The title theme and the six ages each have an orchestral palette; the god colours it (mode, tonic, lead voice);
// moods (0..1 weights read from the game every frame) bend it: night, storm, danger, wrath, grace, wonder, mourning, doom.
import { clamp } from './theory.js';

/** Mood ids, in the order the director reports them. */
export const MOODS = ['night', 'storm', 'danger', 'wrath', 'grace', 'wonder', 'mourning', 'doom'];

/** Role ids the composer writes and the orchestra mixes (each has its own fader). */
export const ROLES = ['drone', 'pad', 'melody', 'counter', 'bass', 'pluck', 'perc', 'brass', 'choir', 'bells', 'trem'];

/**
 * How each god colours the main theme: home mode, tonic (MIDI, 45..56), lead voice and which sections lean forward.
 * `meter` (optional) is a favoured dance metre added to the title/age rotations.
 */
export const GOD_COLOUR = {
  zeus: { mode: 'mixolydian', tonic: 50, lead: 'horn', boost: { brass: 1.3, perc: 1.2 } },
  hera: { mode: 'lydian', tonic: 53, lead: 'strings', boost: { choir: 1.3, bells: 1.25 } },
  poseidon: { mode: 'dorian', tonic: 48, lead: 'cello', boost: { drone: 1.3, bass: 1.2 }, meter: '6/8' },
  demeter: { mode: 'mixolydian', tonic: 55, lead: 'aulos', boost: { pluck: 1.25 }, meter: '6/8' },
  athena: { mode: 'dorian', tonic: 45, lead: 'lyre', boost: { counter: 1.3, pad: 1.1 } },
  apollo: { mode: 'lydian', tonic: 52, lead: 'lyre', boost: { pluck: 1.3, bells: 1.2 } },
  artemis: { mode: 'aeolian', tonic: 47, lead: 'flute', boost: { pluck: 1.2, drone: 1.1 }, meter: '5/8' },
  ares: { mode: 'phrygian', tonic: 52, lead: 'brass', boost: { perc: 1.4, brass: 1.3 }, meter: '7/8' },
  aphrodite: { mode: 'lydian', tonic: 54, lead: 'flute', boost: { pluck: 1.3, choir: 1.2 }, meter: '3/4' },
  hephaestus: { mode: 'dorian', tonic: 49, lead: 'horn', boost: { perc: 1.3, bass: 1.25 } },
  hermes: { mode: 'mixolydian', tonic: 45, lead: 'flute', boost: { pluck: 1.25, counter: 1.1 }, meter: '7/8' },
  hades: { mode: 'phrygian', tonic: 48, lead: 'cello', boost: { choir: 1.3, drone: 1.3 } },
};
const godColour = (godId) => GOD_COLOUR[godId] || GOD_COLOUR.zeus;

// role tuple: [level, inst, style]
const BASE = {
  // TITLE: the god's theme, noble and mysterious — strings and harp under the lead voice, choir and soft timpani behind.
  title: {
    bpm: 60, meters: ['4/4'], alt: 0, harmony: 'modal', chord: 'triad', form: 'full', dyn: 0.78, melDensity: 0.45,
    roles: { pad: [0.75, 'strings'], drone: [0.4, 'strings'], melody: [1, 'LEAD'], counter: [0.45, 'cello'], pluck: [0.55, 'harp', 'arp'],
      choir: [0.4, 'choir', 'hymn'], bass: [0.5, 'strings', 'long'], perc: [0.3, 'perc', 'stately'], brass: [0.3, 'horn', 'swell'], bells: [0.15, 'bell', 'chime'] },
  },
  // I  STONE: a drone, a bone flute that says a few notes and stops, a frame drum like a heartbeat.
  age0: {
    mode: 'aeolian', bpm: 56, meters: ['4/4'], alt: 0, harmony: 'drone', chord: 'open', form: 'sparse', dyn: 0.72, melDensity: 0.25,
    roles: { drone: [0.8, 'strings'], melody: [0.85, 'boneflute'], perc: [0.5, 'perc', 'pulse'], choir: [0.22, 'choir', 'ooh'] },
  },
  // II  BRONZE: lyre ostinato and the reedy double pipe, pastoral, dancing in 6/8 and 7/8.
  age1: {
    bpm: 84, meters: ['6/8', '7/8', '4/4'], alt: 0.4, harmony: 'pendulum', chord: 'open', form: 'full', dyn: 0.68, melDensity: 0.6,
    roles: { pluck: [0.9, 'lyre', 'ostinato'], melody: [0.85, 'aulos'], drone: [0.35, 'strings'], perc: [0.5, 'perc', 'dance'], bass: [0.3, 'pizz', 'pizz'] },
  },
  // III  IRON: fuller modal strings, a horn answering the flute, plucked bass.
  age2: {
    mode: 'dorian', bpm: 78, meters: ['4/4', '5/8', '3/4'], alt: 0.3, harmony: 'modal', chord: 'triad', form: 'full', dyn: 0.74, melDensity: 0.55,
    roles: { pad: [0.8, 'strings'], melody: [0.85, 'flute'], counter: [0.55, 'horn'], bass: [0.6, 'pizz', 'pizz'], pluck: [0.45, 'lyre', 'broken'],
      perc: [0.4, 'perc', 'pulse'], brass: [0.3, 'horn', 'swell'] },
  },
  // IV  MARBLE: a stately hymn — choir in four parts, strings, harp chords, horns.
  age3: {
    bpm: 63, meters: ['4/4', '3/4'], alt: 0.25, harmony: 'modal', chord: 'triad', form: 'full', dyn: 0.76, melDensity: 0.4,
    roles: { choir: [0.8, 'choir', 'hymn'], pad: [0.65, 'strings'], melody: [0.8, 'strings'], pluck: [0.5, 'harp', 'chords'], counter: [0.5, 'horn'],
      bass: [0.6, 'strings', 'long'], perc: [0.25, 'perc', 'stately'], bells: [0.2, 'bell', 'chime'] },
  },
  // V  WONDERS: grand, bright, brassy — fanfare figures, timpani and cymbals, walking brass bass.
  age4: {
    mode: 'mixolydian', bpm: 92, meters: ['4/4', '7/8'], alt: 0.25, harmony: 'modal', chord: 'triad', form: 'full', dyn: 0.84, melDensity: 0.6,
    roles: { brass: [0.85, 'brass', 'fanfare'], melody: [0.9, 'horn'], pad: [0.8, 'strings'], bass: [0.8, 'brass', 'walk'], perc: [0.75, 'perc', 'grand'],
      choir: [0.5, 'choir', 'hymn'], pluck: [0.45, 'harp', 'arp'], counter: [0.5, 'strings'] },
  },
  // VI  AETHER: shimmering and otherworldly — bells, high choir, harp arpeggios, a glass lead.
  age5: {
    mode: 'lydian', bpm: 69, meters: ['4/4', '5/8'], alt: 0.2, harmony: 'pendulum', chord: 'add9', form: 'full', dyn: 0.72, melDensity: 0.45,
    roles: { bells: [0.9, 'glass', 'sparkle'], choir: [0.8, 'choir', 'high'], pluck: [0.8, 'harp', 'arp'], pad: [0.55, 'strings'], melody: [0.7, 'glass'],
      drone: [0.3, 'strings'], counter: [0.3, 'flute'] },
  },
};
export const SCENES = Object.keys(BASE);
const DARK = { lydian: 'dorian', mixolydian: 'dorian' }; // parallel darkening for storm / danger

/**
 * Build the score spec.
 * @param {object} i
 * @param {'title'|'age'} i.scene
 * @param {number} [i.age]      0..5
 * @param {string} [i.godId]
 * @param {Object<string,number>} [i.moods]  weights 0..1 keyed by MOODS
 * @param {boolean} [i.chamber] the god walks the world as an animal: intimate chamber texture
 */
export function buildSpec(i) {
  const scene = i.scene === 'title' ? 'title' : 'age' + clamp(Math.round(i.age || 0), 0, 5);
  const base = BASE[scene];
  const god = godColour(i.godId);
  const m = i.moods || {};
  const w = (k) => clamp(Number(m[k]) || 0, 0, 1);
  const night = w('night'), storm = w('storm'), danger = w('danger'), wrath = w('wrath'), grace = w('grace'), wonder = w('wonder'), mourning = w('mourning'), doom = w('doom');

  let mode = base.mode || god.mode;
  let bpm = base.bpm, form = base.form, harmony = base.harmony, chord = base.chord, dyn = base.dyn, urgent = false;
  let meters = base.meters.slice(), alt = base.alt, melDensity = base.melDensity, restChance = form === 'sparse' ? 0.45 : 0.05;
  if (god.meter && scene !== 'title' && scene !== 'age0' && !meters.includes(god.meter)) { meters.push(god.meter); alt = Math.max(alt, 0.3); }

  const roles = {};
  for (const r of ROLES) roles[r] = { level: 0, inst: '', style: '' };
  for (const r of Object.keys(base.roles)) {
    const [level, inst, style] = base.roles[r];
    roles[r].level = clamp(level * (god.boost[r] || 1), 0, 1);
    roles[r].inst = inst === 'LEAD' ? god.lead : inst;
    roles[r].style = style || '';
  }
  // the god's lead voice also tints the ages that would otherwise use a neutral melody instrument
  if (scene === 'age2' && (god.lead === 'cello' || god.lead === 'lyre')) roles.counter.inst = god.lead === 'cello' ? 'cello' : 'horn';
  if (scene === 'age3' && god.lead !== 'brass' && god.lead !== 'lyre') roles.melody.inst = god.lead === 'aulos' ? 'flute' : god.lead === 'horn' ? 'strings' : god.lead;
  const up = (r, level, inst, style) => { const o = roles[r]; if (level > o.level) o.level = level; if (inst) o.inst = inst; if (style) o.style = style; };
  const scale = (r, f) => { roles[r].level *= f; };

  // ── continuous mood colouring (every mood contributes in proportion) ──
  if (night > 0) {
    scale('perc', 1 - 0.85 * night); scale('brass', 1 - 0.8 * night); scale('pad', 1 - 0.2 * night); scale('bells', 1 - 0.3 * night);
    if (night > 0.3) up('choir', 0.32 * night, 'choir', roles.choir.level > 0.4 ? roles.choir.style : 'ooh');
    bpm *= 1 - 0.14 * night; dyn *= 1 - 0.25 * night; melDensity *= 1 - 0.4 * night;
    if (night > 0.55 && form === 'full') { form = 'sparse'; restChance = 0.35; }
  }
  if (storm > 0.05) {
    up('trem', storm * 0.85, 'trem', ''); up('perc', 0.65 * storm, 'perc', storm > 0.45 ? 'storm' : roles.perc.style);
    scale('melody', 1 - 0.4 * storm); scale('pluck', 1 - 0.5 * storm); scale('bells', 1 - 0.6 * storm);
    up('bass', 0.5 * storm, roles.bass.inst || 'strings', roles.bass.style || 'long');
    if (storm > 0.4) { mode = DARK[mode] || mode; dyn = Math.max(dyn, 0.8 * storm + 0.1); }
  }
  if (danger > 0.05) {
    up('perc', 0.85 * danger, 'perc', danger > 0.35 ? 'war' : roles.perc.style);
    up('brass', 0.7 * danger, 'brass', danger > 0.35 ? 'low' : roles.brass.style);
    up('bass', 0.7 * danger, roles.bass.inst || 'strings', roles.bass.style || 'long');
    scale('pluck', 1 - 0.5 * danger); scale('bells', 1 - 0.7 * danger);
    if (danger > 0.35) { mode = DARK[mode] || mode; bpm *= 1 + 0.14 * danger; dyn = Math.max(dyn, 0.85); melDensity = Math.max(melDensity, 0.6); if (form === 'sparse') { form = 'full'; restChance = 0.05; } }
  }
  if (wonder > 0.05) {
    up('pluck', 0.9 * wonder, 'harp', wonder > 0.35 ? 'arp16' : roles.pluck.style);
    up('bells', 0.4 * wonder, 'glass', 'sparkle');
    if (wonder > 0.35 && mode === 'aeolian') mode = 'dorian';
  }
  if (grace > 0.05) {
    up('choir', 0.75 * grace, 'choir', grace > 0.35 ? 'lift' : roles.choir.style);
    up('pluck', 0.6 * grace, 'harp', grace > 0.35 && wonder < 0.35 ? 'arp' : roles.pluck.style);
    up('pad', 0.6 * grace, 'strings', ''); up('bells', 0.3 * grace, 'bell', roles.bells.style || 'chime');
    scale('perc', 1 - 0.6 * grace);
    if (grace > 0.35) { mode = 'lydian'; bpm *= 0.96; if (chord === 'open') chord = 'triad'; if (harmony === 'drone') harmony = 'pendulum'; if (form === 'sparse') { form = 'full'; restChance = 0.1; } }
  }
  if (wrath > 0.05) {
    up('brass', wrath, 'brass', wrath > 0.3 ? 'stab' : roles.brass.style);
    up('perc', 0.9 * wrath, 'perc', wrath > 0.3 ? 'war' : roles.perc.style);
    up('trem', 0.45 * wrath, 'trem', ''); up('bass', 0.8 * wrath, 'brass', 'long');
    scale('melody', 1 - 0.5 * wrath); scale('pluck', 1 - 0.9 * wrath); scale('bells', 1 - 0.9 * wrath);
    if (wrath > 0.3 && grace < wrath) { mode = 'phrygian'; urgent = true; bpm *= 1.06; dyn = Math.max(dyn, 0.84); form = 'driving'; if (harmony === 'drone') harmony = 'pendulum'; if (chord === 'add9') chord = 'triad'; }
  }
  if (mourning > 0.3 && doom < 0.5) {
    const k = 1 - mourning;
    for (const r of ['pluck', 'perc', 'brass', 'bells', 'trem', 'counter', 'bass']) scale(r, k * k);
    up('melody', 0.95, 'cello', ''); up('pad', 0.3, 'strings', ''); up('drone', 0.45, 'strings', ''); up('choir', 0.3 * mourning, 'choir', 'ooh');
    scale('pad', 0.6 + 0.4 * k);
    if (mourning > 0.5) { mode = 'aeolian'; bpm = 48; form = 'lament'; meters = ['4/4']; alt = 0; dyn = 0.6; harmony = 'modal'; chord = 'triad'; urgent = false; }
  }
  if (doom > 0.3) {
    up('brass', 0.75 * doom, 'brass', 'stab'); up('choir', 0.75 * doom, 'choir', 'cluster'); up('perc', 0.8 * doom, 'perc', 'doom');
    up('trem', 0.55 * doom, 'trem', ''); up('bass', 0.7 * doom, 'brass', 'long'); up('pad', 0.45 * doom, 'strings', ''); up('drone', 0.55 * doom, 'strings', '');
    up('bells', 0.4 * doom, 'bell', 'toll'); up('melody', 0.6, 'horn', '');
    scale('pluck', 1 - doom); scale('counter', 1 - 0.6 * doom);
    if (doom > 0.5) { mode = 'phrygian'; bpm = 76; meters = ['4/4']; alt = 0; form = 'driving'; dyn = 0.8; harmony = 'modal'; chord = 'triad'; urgent = true; }
  }

  // ── the god descended as an animal: thin everything to a chamber group ──
  const chamber = !!i.chamber && doom < 0.5;
  if (chamber) {
    for (const r of ['pad', 'choir', 'brass', 'bells', 'trem', 'bass']) scale(r, 0.22);
    scale('perc', 0.3); scale('drone', 0.7);
    const solo = { horn: 'flute', brass: 'cello', strings: 'cello', glass: 'flute' };
    if (roles.melody.level > 0.08) roles.melody.inst = solo[roles.melody.inst] || roles.melody.inst;
    up('pluck', 0.6, roles.pluck.inst === 'harp' ? 'harp' : 'lyre', roles.pluck.style || 'broken');
    if (roles.counter.level > 0.08) { roles.counter.inst = roles.melody.inst === 'cello' ? 'flute' : 'cello'; roles.counter.level = Math.min(roles.counter.level, 0.45); }
    dyn *= 0.8;
  }

  for (const r of ROLES) roles[r].level = clamp(roles[r].level, 0, 1);
  bpm = clamp(bpm, 40, 132);
  return {
    key: `${scene}|${mode}|${meters.join(',')}|${form}|${harmony}|${chamber ? 'c' : 'o'}`,
    scene, tonic: god.tonic, mode, meters, alt, bpm, urgent, dyn: clamp(dyn, 0.3, 1), harmony, chord, form, melDensity: clamp(melDensity, 0.1, 0.9),
    restChance, roles, chamber,
  };
}
