// STINGERS — pure: short through-composed set pieces in the current key, built on the god's theme so they belong to
// the score: the age FANFARE, the level-up FLOURISH, the ending TRIUMPH (bright, or dark when the god unmade the
// world: either way a victory), the ELEGY for a people who faded, and the long LAMENT when a civilization dies.
// Each returns { events, duration } with events { role:'stinger', inst, midi, t, dur, vel, art?, vowel? } (t in seconds from 0).
import { degreeToMidi, seatTonic } from './theory.js';
import { THEME } from './melody.js';

function writer() {
  const events = [];
  let end = 0;
  const ev = (inst, midi, t, dur, vel, extra) => {
    const e = { role: 'stinger', inst, midi, t: Math.max(0, t), dur: Math.max(0.03, dur), vel: Math.min(1, Math.max(0.04, vel)) };
    if (extra) Object.assign(e, extra);
    events.push(e);
    if (e.t + e.dur > end) end = e.t + e.dur;
    return e;
  };
  return { events, ev, end: () => end };
}
const triad = (tonic, mode, root, lo) => {
  const r = seatTonic(degreeToMidi(tonic, mode, root), lo);
  const base = degreeToMidi(tonic, mode, root);
  return [r, r + degreeToMidi(tonic, mode, root + 2) - base, r + degreeToMidi(tonic, mode, root + 4) - base];
};

/**
 * Fanfare for a new age: the theme's rising call on the brass of the time (pipes and drums for the early ages),
 * landing on a held octave with timpani and a crash. ≈ 7 s.
 * @param {{tonic:number, mode:string, age:number}} o
 */
export function fanfare(o) {
  const { tonic } = o, age = o.age | 0;
  const mode = o.mode === 'phrygian' || o.mode === 'aeolian' ? 'dorian' : (o.mode || 'mixolydian');
  const w = writer(), ev = w.ev, e = 0.3;
  const early = age <= 1;
  const lead = early ? 'aulos' : 'brass';
  const mt = seatTonic(tonic, early ? 62 : 57);
  const line = [[0, 0, 3], [4, 3, 1], [4, 4, 2], [5, 6, 1], [4, 7, 1], [7, 8, 9]]; // [degree, pos, dur] in eighths
  for (const [deg, pos, dur] of line) {
    ev(lead, degreeToMidi(mt, mode, deg), pos * e, dur * e * 0.95, deg === 7 ? 0.95 : 0.82);
    if (!early && dur >= 2) ev('horn', degreeToMidi(mt, mode, deg - (deg === 7 ? 3 : 2)), pos * e, dur * e * 0.95, 0.66);
  }
  // harmony: I – colour chord – I
  const colour = { dorian: 3, lydian: 1, mixolydian: 6 }[mode] ?? 3;
  const chords = [[0, 0, 4], [colour, 4, 4], [0, 8, 10]];
  for (const [root, pos, dur] of chords) {
    for (const m of triad(tonic, mode, root, 50)) ev(early ? 'lyre' : 'strings', m, pos * e, dur * e, early ? 0.7 : 0.6);
    ev(early ? 'pizz' : 'strings', seatTonic(degreeToMidi(tonic, mode, root), 36), pos * e, dur * e, 0.7, early ? { art: 'pizz' } : undefined);
  }
  const tt = seatTonic(tonic, 41);
  ev(early ? 'drum' : 'timp', tt, 0, 0.6, 0.8, { art: 'dum' });
  for (let k = 0; k < 6; k++) ev(early ? 'drum' : 'timp', tt, (6.5 + k * 0.25) * e, 0.2, 0.4 + k * 0.09, { art: early ? 'tek' : 'roll' });
  ev(early ? 'bigdrum' : 'timp', tt, 8 * e, 1.2, 0.95, { art: 'dum' });
  ev(early ? 'sistrum' : 'cym', 0, 8 * e, 2, 0.7);
  // a harp sweep up the mode into the arrival
  const ht = seatTonic(tonic, 55);
  for (let k = 0; k < 12; k++) ev(age >= 2 ? 'harp' : 'lyre', degreeToMidi(ht, mode, k), (8 - (12 - k) * 0.16) * e, 0.8, 0.4 + k * 0.03);
  if (age >= 3) for (const m of triad(tonic, mode, 0, 60)) ev('choirF', m, 8 * e, 9 * e, 0.6, { vowel: 'aah' });
  if (age >= 3) for (const m of triad(tonic, mode, 0, 46).slice(0, 2)) ev('choirM', m, 8 * e, 9 * e, 0.55, { vowel: 'aah' });
  if (age >= 5) for (let k = 0; k < 5; k++) ev('glass', degreeToMidi(seatTonic(tonic, 72), mode, [0, 2, 4, 7, 9][k]), (8 + k * 0.7) * e, 2, 0.5);
  if (age >= 4) ev('bell', seatTonic(tonic, 55), 8 * e, 4, 0.6);
  return { events: w.events, duration: w.end() + 1.2 };
}

/** A short radiant flourish for a level gained: a run up the Lydian ladder into a glassy chord. ≈ 2.6 s. */
export function levelUp(o) {
  const { tonic } = o, mode = 'lydian';
  const w = writer(), ev = w.ev;
  const ht = seatTonic(tonic, 60);
  const run = [0, 2, 4, 6, 7, 9, 11, 14];
  for (let k = 0; k < run.length; k++) ev('harp', degreeToMidi(ht, mode, run[k]), k * 0.07, 1.2, 0.5 + k * 0.05);
  const top = seatTonic(tonic, 79);
  for (const d of [0, 2, 4, 7]) ev('glass', degreeToMidi(top, mode, d), 0.56 + d * 0.015, 2, 0.6);
  for (const m of triad(tonic, mode, 0, 62)) ev('choirF', m, 0.35, 1.7, 0.5, { vowel: 'aah', art: 'swell' });
  const hm = seatTonic(tonic, 50);
  ev('horn', hm, 0.1, 0.4, 0.6); ev('horn', hm + 7, 0.5, 1.5, 0.7);
  return { events: w.events, duration: w.end() + 0.8 };
}

/**
 * The ending triumph: the whole theme in full dress with a final held chord. `dark` = the god ended the world
 * on purpose: the same theme in Phrygian over pounding drums, ending on a bare fifth. ≈ 24 s.
 */
export function triumph(o) {
  const { tonic, dark } = o;
  const mode = dark ? 'phrygian' : (o.mode === 'lydian' ? 'lydian' : 'mixolydian');
  const w = writer(), ev = w.ev, e = dark ? 0.39 : 0.42; // seconds per eighth
  const melInst = dark ? 'brass' : 'horn';
  const mt = seatTonic(tonic, dark ? 46 : 55), st = seatTonic(tonic, 62);
  const rhythm = [[0, 3], [3, 1], [4, 2], [6, 1], [7, 1], [8, 3], [11, 1], [12, 4]];
  const halves = [THEME.call, THEME.answerOpen, THEME.ascent, THEME.answer];
  for (let h = 0; h < halves.length; h++) {
    for (let i = 0; i < 8; i++) {
      const pos = h * 16 + rhythm[i][0], dur = rhythm[i][1] * (h === 3 && i === 7 ? 3 : 1);
      ev(melInst, degreeToMidi(mt, mode, halves[h][i]), pos * e, dur * e * 0.96, dark ? 0.76 : 0.9);
      if (!dark || h >= 2) ev('strings', degreeToMidi(st, mode, halves[h][i]), pos * e, dur * e, 0.72);
    }
  }
  const roots = dark ? [0, 1, 0, 1, 0, 6, 1, 0] : (mode === 'lydian' ? [0, 1, 0, 4, 0, 5, 1, 0] : [0, 6, 0, 3, 0, 4, 6, 0]);
  for (let b = 0; b < 8; b++) {
    const pos = b * 8, dur = b === 7 ? 20 : 8;
    const ch = triad(tonic, mode, roots[b], 50);
    for (const m of ch) ev('strings', m, pos * e, dur * e, 0.56, { art: 'soft' });
    ev(dark ? 'brass' : 'strings', seatTonic(degreeToMidi(tonic, mode, roots[b]), 34), pos * e, dur * e, dark ? 0.6 : 0.75);
    if (b % 2 === 0 || b === 7) {
      const up = triad(tonic, mode, roots[b], 60);
      for (let k = 0; k < 3; k++) ev(k < 1 ? 'choirM' : 'choirF', up[k] - (k < 1 ? 12 : 0), pos * e, (b === 7 ? 20 : 16) * e, dark ? 0.64 : 0.6, { vowel: dark ? 'ooh' : 'aah' });
    }
    const tt = seatTonic(degreeToMidi(tonic, mode, roots[b]), 41);
    ev('timp', tt, pos * e, 1, 0.8);
    if (dark) for (let q = 0; q < 4; q++) ev('bigdrum', 0, (pos + q * 2) * e, 0.5, q === 0 ? 0.8 : 0.6);
    else if (b % 2 === 1) { ev('timp', tt, (pos + 6) * e, 0.4, 0.55); ev('timp', tt, (pos + 7) * e, 0.4, 0.65); }
  }
  ev('cym', 0, 0, 3, 0.7); ev('cym', 0, 32 * e, 3, 0.6); ev('cym', 0, 56 * e, 4, 0.85);
  for (let k = 0; k < 10; k++) ev('timp', seatTonic(tonic, 41), (54 + k * 0.2) * e, 0.3, 0.4 + k * 0.06, { art: 'roll' });
  if (!dark) {
    const ht = seatTonic(tonic, 48);
    for (let k = 0; k < 18; k++) ev('harp', degreeToMidi(ht, mode, k), (56 - (18 - k) * 0.14) * e, 1.5, 0.45 + k * 0.02);
    for (let k = 0; k < 6; k++) ev('bell', seatTonic(tonic, 67) + [0, 7, 12, 7, 0, 12][k], (56 + k * 2.5) * e, 4, 0.55 - k * 0.05);
  } else {
    for (let k = 0; k < 3; k++) ev('bell', seatTonic(tonic, 43), (56 + k * 5) * e, 6, 0.85 - k * 0.15);
  }
  return { events: w.events, duration: w.end() + 2 };
}

/** The elegy for a people who faded away: solo cello over a hushed choir, the theme's call at half speed, ending on a bare fifth. ≈ 30 s. */
export function elegy(o) {
  const { tonic } = o, mode = 'aeolian';
  const w = writer(), ev = w.ev, e = 0.6;
  const ct = seatTonic(tonic, 45);
  ev('bell', seatTonic(tonic, 43), 0, 8, 0.7);
  const line = [[7, 2, 4], [6, 6, 2], [5, 8, 4], [4, 12, 4], [0, 16, 3], [4, 19, 1], [4, 20, 2], [5, 22, 1], [4, 23, 1], [2, 24, 3], [1, 27, 1], [2, 28, 4], [1, 32, 4], [0, 36, 10]];
  for (const [deg, pos, dur] of line) ev('cello', degreeToMidi(ct, mode, deg), pos * e, dur * e * 1.02, 0.78);
  const roots = [0, 5, 6, 0, 0, 3, 4, 0, 0, 0];
  for (let b = 0; b < roots.length; b++) {
    const ch = triad(tonic, mode, roots[b], 48);
    const lastBar = b >= roots.length - 2;
    ev('choirM', ch[0] - 12 < 36 ? ch[0] : ch[0] - 12, b * 4 * e, 4.4 * e, 0.5, { vowel: 'ooh' });
    ev('choirM', lastBar ? ch[2] : ch[1], b * 4 * e, 4.4 * e, 0.42, { vowel: 'ooh' });
    if (!lastBar) ev('strings', ch[2], b * 4 * e, 4.4 * e, 0.4, { art: 'soft' });
    ev('strings', ch[0] + 12, b * 4 * e, 4.4 * e, 0.36, { art: 'soft' });
  }
  ev('harp', seatTonic(tonic, 55), 36 * e, 4, 0.5); ev('harp', seatTonic(tonic, 55) + 7, 37 * e, 4, 0.42);
  ev('bell', seatTonic(tonic, 43), 40 * e, 8, 0.55);
  return { events: w.events, duration: w.end() + 2 };
}

/** The long descending lament when a civilization dies: a line that falls two octaves, tolling bells beneath. ≈ 15 s. */
export function lament(o) {
  const { tonic } = o, mode = 'aeolian';
  const w = writer(), ev = w.ev, e = 0.52;
  const ct = seatTonic(tonic, 57);
  const steps = [7, 6, 5, 4, 5, 4, 3, 2, 3, 2, 1, 0, 0, -1, -2, -3, -3, -4, -5, -7];
  let pos = 0;
  for (let k = 0; k < steps.length; k++) {
    const dur = k % 4 === 3 ? 2 : 1;
    ev('cello', degreeToMidi(ct, mode, steps[k]), pos * e, dur * e * 1.03 + (k === steps.length - 1 ? 3 : 0), 0.8 - k * 0.012);
    pos += dur;
  }
  const dr = seatTonic(tonic, 38);
  ev('choirM', dr, 0, pos * e + 3, 0.55, { vowel: 'ooh' }); ev('choirM', dr + 7, 0, pos * e + 3, 0.45, { vowel: 'ooh' });
  for (let k = 0; k < 3; k++) ev('bell', seatTonic(tonic, 43), k * 8 * e, 8, 0.8 - k * 0.12);
  ev('bigdrum', 0, 0, 1, 0.7);
  return { events: w.events, duration: w.end() + 1.5 };
}
