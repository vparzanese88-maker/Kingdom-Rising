// SFX DESIGNS — the synthesis recipe of every sound effect, keyed by the ids in sfxmap.js.
// A design is (k, o, t, p) => void: `k` the SfxKit, `o` the output node of this voice, `t` the start time on the
// audio clock, `p` the play parameters {key, lite, far, size}:
//   key   MIDI tonic of the score right now (45..56) so chimes, horns and choirs are in tune with the music
//   lite  true when the same sound was just played (rapid casting): designs drop their long tails
//   far   0..1 how distant the source is (thunder loses its crack with distance)       size  creature/impact scale
// Sounds are grouped by divine domain; each power has its own voice, each of the twelve signatures a set piece.

const LYD = [0, 2, 4, 6, 7, 9, 11], MIX = [0, 2, 4, 5, 7, 9, 10], PENT = [0, 2, 4, 7, 9];
const sc = (base, scale, i) => base + 12 * Math.floor(i / scale.length) + scale[((i % scale.length) + scale.length) % scale.length];
const rnd = (a, b) => a + Math.random() * (b - a);

// ── shared gestures ─────────────────────────────────────────────────────────────────────────────────────
function thunder(k, o, t, big, far = 0, lite = false) {
  const near = 1 - 0.85 * far;
  k.noise(o, t, { c: 'white', type: 'bandpass', f: 5200, f1: 700, q: 0.8, a: 0.002, h: 0.03, r: 0.28, g: 0.9 * near });              // the tearing crack
  k.noise(o, t + 0.02, { c: 'brown', type: 'lowpass', f: 230, f1: 70, a: 0.012, h: 0.25, r: big ? 3.2 : 2.2, g: 1 });                // the boom
  if (!lite) k.noise(o, t + 0.12, { c: 'pink', type: 'lowpass', f: 480, f1: 110, a: 0.08, h: 0.5, r: big ? 3.6 : 2.4, g: 0.45, am: [5.5, 0.55] }); // the roll
  if (big) {
    k.noise(o, t + 0.11, { c: 'white', type: 'bandpass', f: 3600, f1: 500, q: 0.7, a: 0.002, h: 0.04, r: 0.4, g: 0.8 * near });
    k.tone(o, t, { f: 58, f1: 30, a: 0.01, h: 0.2, r: 1.8, g: 0.7 });
  }
}
const whoosh = (k, o, t, f0, f1, dur, g, q = 1, c = 'pink') => k.noise(o, t, { c, type: 'bandpass', f: f0, f1, q, a: dur * 0.45, h: 0, r: dur * 0.55, g });
function thud(k, o, t, f, g, len = 0.4) {
  k.tone(o, t, { f: f * 2.2, f1: f, sweep: 0.05, a: 0.004, r: len, g });
  k.noise(o, t, { c: 'brown', type: 'lowpass', f: f * 5, a: 0.003, r: len * 0.5, g: g * 0.9 });
}
const chimes = (k, o, t, midis, gap, g, kind = 'glass') => { for (let i = 0; i < midis.length; i++) k.struck(o, t + i * gap, midis[i], g * (1 - i * 0.04), kind); };
const run = (k, o, t, base, scale, n, gap, g, kind = 'harp', from = 0) => { for (let i = 0; i < n; i++) k.pluck(o, t + i * gap, sc(base, scale, from + i), g * (0.7 + 0.3 * i / n), kind); };
function bubbles(k, o, t, n, span, lo, hi, g) {
  for (let i = 0; i < n; i++) { const f = rnd(lo, hi); k.tone(o, t + rnd(0, span), { f, f1: f * rnd(1.5, 2.2), a: 0.005, r: rnd(0.04, 0.09), g }); }
}
function whispers(k, o, t, n, span, g) {
  for (let i = 0; i < n; i++) { const f = rnd(1100, 2800); k.noise(o, t + rnd(0, span), { c: 'pink', type: 'bandpass', f, f1: f * rnd(0.6, 1.5), q: rnd(4, 7), a: 0.08, h: rnd(0.02, 0.15), r: 0.25, g }); }
}
const wingbeats = (k, o, t, n, gap, g) => { for (let i = 0; i < n; i++) k.noise(o, t + i * gap, { c: 'pink', type: 'lowpass', f: 520, f1: 200, a: 0.08, r: 0.14, g }); };
const hooves = (k, o, t, times, g) => { for (const dt of times) thud(k, o, t + dt, 140, g, 0.06); };
const clang = (k, o, t, midi, g) => { k.struck(o, t, midi, g, 'anvil'); k.metal(o, t, { type: 'bandpass', f: 2600, q: 3, a: 0.001, h: 0, r: 0.25, g: g * 0.6 }); };
const horn = (k, o, t, midi, len, g, bend = 0.9) => {
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  return k.tone(o, t, { w: 'brassy', f: f * bend, fm: [f, 0.12], f1: f, a: 0.05, h: len, r: 0.45, g, det: 10, lp: 500, lp1: 2400, sweep: Math.min(len, 0.5) + 0.05 });
};
const lionRoar = (k, o, t, g, pitch = 1) => k.roar(o, t, { f: 110 * pitch, f1: 170 * pitch, f2: 90 * pitch, dur: 1.2, rough: [28, 0.6], formants: [[450, 2, 1], [1100, 3, 0.4]], noise: 0.2, g });
const bleat = (k, o, t, g) => k.roar(o, t, { f: 420, f1: 470, f2: 400, dur: 0.45, vib: [9, 60], formants: [[900, 4, 1], [2100, 5, 0.5]], noise: 0.05, g });
const bronzeGroan = (k, o, t, g) => {
  k.tone(o, t, { w: 'sawtooth', f: 62, f1: 48, det: 20, lp: 500, lp1: 250, a: 0.5, h: 1.5, r: 1.5, g, am: [3, 0.3] });
  k.metal(o, t + 0.2, { type: 'bandpass', f: 900, f1: 500, q: 6, a: 0.3, h: 1, r: 1, g: g * 0.8, rate: 0.5 });
};
// the rising shimmer that precedes every summoning
function summon(k, o, t, p) {
  k.noise(o, t, { c: 'white', type: 'bandpass', f: 800, f1: 4000, q: 2, a: 0.35, r: 0.2, g: 0.25 });
  const f = 440 * Math.pow(2, (p.key + 24 - 69) / 12);
  k.tone(o, t, { f, f1: f * 2, sweep: 0.35, a: 0.05, h: 0.25, r: 0.2, g: 0.12 });
  return t + 0.35;
}

// ── creatures ───────────────────────────────────────────────────────────────────────────────────────────
const BEASTS = {
  dryad(k, o, t, p) {
    chimes(k, o, t, [p.key + 31, p.key + 36, p.key + 38], 0.09, 0.4);
    k.choir(o, t + 0.1, { midis: [p.key + 24], dur: 0.7, a: 0.1, r: 0.4, g: 0.3, glide: -2, breath: 0.3 });
    k.noise(o, t, { c: 'white', type: 'highpass', f: 4000, a: 0.15, h: 0.2, r: 0.3, g: 0.12 });
  },
  pegasus(k, o, t) {
    k.roar(o, t, { f: 900, f1: 1500, f2: 500, peak: 0.15, dur: 0.9, vib: [11, 90], formants: [[1200, 3, 1], [2800, 4, 0.5]], noise: 0.1, g: 0.3 });
    wingbeats(k, o, t + 0.5, 4, 0.22, 0.5);
  },
  centaur(k, o, t, p) {
    hooves(k, o, t, [0, 0.11, 0.22, 0.5, 0.61, 0.72], 0.5);
    k.roar(o, t + 0.25, { f: 180, f1: 240, f2: 170, dur: 0.5, rough: [40, 0.2], formants: [[700, 4, 1], [1200, 5, 0.5]], g: 0.3 });
    horn(k, o, t + 0.7, p.key + 12, 0.3, 0.22);
  },
  harpy(k, o, t) {
    for (let i = 0; i < 3; i++) k.roar(o, t + i * 0.25, { f: 1400 * rnd(0.9, 1.1), f1: 2200, f2: 1100, dur: 0.4, vib: [14, 120], rough: [70, 0.5], formants: [[2200, 3, 1], [3600, 4, 0.6]], noise: 0.2, g: 0.28 });
    wingbeats(k, o, t, 5, 0.12, 0.25);
  },
  minotaur(k, o, t) {
    k.roar(o, t, { f: 85, f1: 140, f2: 70, dur: 1.6, rough: [34, 0.6], formants: [[350, 2.5, 1], [900, 3, 0.5]], noise: 0.15, g: 0.7 });
    k.noise(o, t + 1.7, { c: 'pink', type: 'bandpass', f: 600, q: 1.5, a: 0.03, r: 0.25, g: 0.5 });
    thud(k, o, t + 1.2, 50, 0.6, 0.4);
  },
  gryphon(k, o, t) {
    k.roar(o, t, { f: 1800, f1: 2600, f2: 1500, dur: 0.7, vib: [9, 60], rough: [55, 0.3], formants: [[2400, 3, 1], [3800, 4, 0.5]], g: 0.28 });
    lionRoar(k, o, t + 0.5, 0.55);
    wingbeats(k, o, t + 0.2, 2, 0.3, 0.4);
  },
  cyclops(k, o, t) {
    k.roar(o, t, { f: 55, f1: 80, f2: 45, dur: 1.8, rough: [22, 0.5], formants: [[250, 2, 1], [650, 3, 0.5]], noise: 0.1, g: 0.8 });
    thud(k, o, t + 0.3, 38, 0.9, 0.7); thud(k, o, t + 1.3, 38, 0.9, 0.7);
  },
  cerberus(k, o, t) {
    const heads = [[120, 200, 100], [150, 240, 120], [95, 160, 80]];
    for (let i = 0; i < 3; i++) k.roar(o, t + i * 0.22, { f: heads[i][0], f1: heads[i][1], f2: heads[i][2], dur: 0.5, rough: [45, 0.7], formants: [[500, 2.5, 1], [1300, 3, 0.5]], noise: 0.25, g: 0.5 });
    k.roar(o, t, { f: 60, f1: 70, f2: 55, dur: 1.6, rough: [30, 0.8], formants: [[300, 2, 1], [800, 3, 0.4]], g: 0.4 });
  },
  chimera(k, o, t) {
    lionRoar(k, o, t, 0.6);
    k.noise(o, t + 0.7, { c: 'white', type: 'highpass', f: 5000, a: 0.1, h: 0.5, r: 0.4, g: 0.3 });
    bleat(k, o, t + 1.1, 0.25);
  },
  phoenix(k, o, t, p) {
    whoosh(k, o, t, 500, 3000, 1.1, 0.5);
    k.roar(o, t + 0.2, { w: 'triangle', f: 1200, f1: 2400, f2: 1800, peak: 0.4, dur: 1.6, vib: [6, 40], formants: [[2000, 2, 1], [3500, 3, 0.6]], g: 0.3 });
    chimes(k, o, t + 0.9, [p.key + 36, p.key + 43], 0.12, 0.3);
    k.crack(o, t, { type: 'highpass', f: 1500, a: 0.1, h: 0.8, r: 0.6, g: 0.4 });
  },
  hydra(k, o, t) {
    for (let i = 0; i < 4; i++) k.noise(o, t + i * 0.28 + rnd(0, 0.1), { c: 'white', type: 'bandpass', f: rnd(4500, 7000), q: 2, a: 0.08, h: 0.4, r: 0.5, g: 0.3, am: [18, 0.4] });
    k.roar(o, t, { f: 70, f1: 95, f2: 60, dur: 1.8, rough: [26, 0.6], formants: [[320, 2, 1], [900, 3, 0.4]], g: 0.45 });
    k.noise(o, t, { c: 'white', type: 'bandpass', f: 1800, f1: 500, q: 0.8, a: 0.01, r: 0.5, g: 0.3 });
  },
  colossus(k, o, t, p) {
    bronzeGroan(k, o, t, 0.5);
    k.struck(o, t + 1.6, p.key - 12, 0.7, 'gong');
    thud(k, o, t + 1.6, 40, 0.9, 0.8);
  },
  kraken(k, o, t) {
    k.tone(o, t, { w: 'brassy', f: 41, f1: 36, det: 18, lp: 260, a: 1.2, h: 2, r: 2.5, g: 0.7, vib: [0.6, 30] });
    k.tone(o, t + 0.4, { w: 'brassy', f: 61.7, f1: 55, det: 12, lp: 320, a: 1.2, h: 1.6, r: 2.5, g: 0.4 });
    k.noise(o, t, { c: 'brown', type: 'lowpass', f: 300, a: 1.5, h: 0.5, r: 3, g: 0.6 });
    bubbles(k, o, t + 0.5, 8, 2.5, 120, 320, 0.15);
  },
  dragon(k, o, t) {
    k.roar(o, t, { f: 90, f1: 180, f2: 70, dur: 2, rough: [30, 0.7], formants: [[400, 2, 1], [1000, 2.5, 0.6], [2600, 3, 0.2]], noise: 0.3, g: 0.8 });
    k.noise(o, t + 1.2, { c: 'pink', type: 'bandpass', f: 800, f1: 2500, q: 0.8, a: 0.3, h: 0.8, r: 0.8, g: 0.5 });
    wingbeats(k, o, t + 0.3, 2, 0.45, 0.5);
  },
  shade(k, o, t, p) {
    k.choir(o, t, { midis: [p.key + 19], dur: 1.2, a: 0.3, r: 0.6, g: 0.25, vowel: 'ooh', glide: -5, breath: 0.4 });
    whispers(k, o, t, 4, 1.2, 0.2);
  },
  spartos(k, o, t, p) {
    k.crack(o, t, { dense: true, type: 'lowpass', f: 1200, a: 0.01, h: 0.25, r: 0.3, g: 0.7 });
    for (let i = 0; i < 3; i++) k.metal(o, t + 0.3 + i * 0.13, { type: 'bandpass', f: 3200, q: 4, a: 0.001, h: 0, r: 0.12, g: 0.4 });
    clang(k, o, t + 0.45, p.key + 26, 0.4); clang(k, o, t + 0.7, p.key + 31, 0.35);
  },
  titan(k, o, t) {
    k.roar(o, t, { f: 30, f1: 52, f2: 24, peak: 0.35, dur: 4.5, rough: [14, 0.6], formants: [[140, 1.5, 1], [380, 2, 0.6], [900, 2.5, 0.2]], noise: 0.2, g: 1.2 });
    k.tone(o, t, { f: 28, f1: 20, a: 1, h: 2.5, r: 3, g: 0.8, am: [4, 0.3] });
    k.noise(o, t, { c: 'brown', type: 'lowpass', f: 90, a: 1, h: 3, r: 3, g: 0.9 });
    k.crack(o, t + 1, { type: 'lowpass', f: 700, a: 0.5, h: 2, r: 2, g: 0.5, rate: 0.5 });
    k.tone(o, t + 0.5, { w: 'brassy', f: 43.6, det: 100, lp: 400, a: 1.5, h: 2, r: 2.5, g: 0.3 });
  },
  generic(k, o, t, p) { lionRoar(k, o, t, 0.5, 1 / Math.max(0.5, Math.min(2, p.size || 1))); },
};

export const DESIGNS = {
  // ── SKY ──
  'power:lightning'(k, o, t) { // the bolt leaving the god's hand: a tearing zap (the thunder follows by distance)
    k.noise(o, t, { c: 'white', type: 'bandpass', f: 7000, f1: 1500, q: 2, a: 0.001, r: 0.12, g: 0.8 });
    k.tone(o, t, { w: 'sawtooth', f: 2400, f1: 200, sweep: 0.08, a: 0.001, r: 0.1, g: 0.25 });
    k.crack(o, t, { dense: true, type: 'highpass', f: 3000, a: 0.001, h: 0.05, r: 0.1, g: 0.5, rate: 1.5 });
  },
  'power:rain'(k, o, t, p) {
    k.noise(o, t, { c: 'white', type: 'highpass', f: 2500, a: 1.2, h: 0.6, r: 1.8, g: 0.35 });
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 700, q: 0.7, a: 1.5, h: 0.2, r: 2, g: 0.3 });
    if (!p.lite) for (let i = 0; i < 5; i++) k.pluck(o, t + 0.3 + i * 0.17, sc(p.key + 36, PENT, 4 - i), 0.3, 'harp');
  },
  'power:clear'(k, o, t, p) {
    k.noise(o, t, { c: 'white', type: 'bandpass', f: 1500, f1: 9000, q: 1.5, a: 0.8, r: 1.2, g: 0.25 });
    chimes(k, o, t + 0.15, [0, 2, 4, 7, 9].map((i) => sc(p.key + 24, LYD, i)), 0.09, 0.4);
  },
  'power:fog'(k, o, t, p) {
    k.noise(o, t, { c: 'pink', type: 'lowpass', f: 500, f1: 250, a: 1.4, h: 0.6, r: 2, g: 0.5 });
    k.choir(o, t + 0.2, { midis: [p.key - 12, p.key - 5], dur: 2, a: 0.9, r: 1.2, g: 0.2, vowel: 'ooh', male: true, breath: 0.3 });
  },
  'power:storm'(k, o, t) {
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 300, f1: 900, q: 0.8, a: 1.5, h: 1, r: 2, g: 0.6, am: [1.7, 0.4] });
    thunder(k, o, t + 0.3, true);
    k.noise(o, t + 1.6, { c: 'brown', type: 'lowpass', f: 180, f1: 60, a: 0.3, h: 0.6, r: 2.5, g: 0.6, am: [4, 0.5] });
  },
  'power:rainbow'(k, o, t, p) {
    chimes(k, o, t, [0, 1, 2, 3, 4, 5, 6].map((i) => sc(p.key + 24, LYD, i)), 0.11, 0.4);
    k.choir(o, t + 0.3, { midis: [p.key + 12, p.key + 16, p.key + 19], dur: 1.6, a: 0.5, r: 0.9, g: 0.3 });
    k.noise(o, t, { c: 'white', type: 'highpass', f: 6500, a: 0.6, h: 0.4, r: 1, g: 0.05 });
  },
  'power:snow'(k, o, t, p) {
    k.noise(o, t, { c: 'white', type: 'bandpass', f: 3000, f1: 5200, q: 2.5, a: 1, h: 0.5, r: 2, g: 0.3 });
    k.tone(o, t, { f: 2100, f1: 1700, a: 1, h: 0.2, r: 1.5, g: 0.05, vib: [3.1, 60] });
    for (let i = 0; i < 4; i++) k.struck(o, t + 0.5 + rnd(0, 1.8), p.key + 36 + PENT[Math.floor(rnd(0, 5))], 0.2, 'chime');
  },
  'power:tornado'(k, o, t) {
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 120, f1: 420, q: 1.4, a: 1.5, h: 1.5, r: 2, g: 0.9, am: [2.3, 0.5] });
    k.noise(o, t, { c: 'white', type: 'bandpass', f: 600, f1: 1800, q: 1, a: 2, h: 1, r: 2, g: 0.35, am: [3.1, 0.4] });
    k.tone(o, t, { w: 'sawtooth', f: 40, f1: 75, lp: 200, a: 1.5, h: 1.5, r: 2, g: 0.35 });
  },
  'power:judgement'(k, o, t, p) {
    thunder(k, o, t, true); thunder(k, o, t + 0.35, false, 0, true); thunder(k, o, t + 0.8, false, 0.3, true); thunder(k, o, t + 1.5, true);
    k.choir(o, t, { midis: [p.key - 12, p.key - 11, p.key - 5], dur: 3, a: 0.5, r: 1.5, g: 0.5, vowel: 'ooh', male: true });
    k.tone(o, t, { f: 70, f1: 28, a: 0.05, h: 1.5, r: 2.5, g: 0.6 });
  },
  // ── SEA ──
  'power:sea_bounty'(k, o, t, p) {
    k.noise(o, t, { c: 'white', type: 'bandpass', f: 1800, f1: 500, q: 0.8, a: 0.01, r: 0.5, g: 0.5 });
    bubbles(k, o, t + 0.1, 7, 0.8, 400, 900, 0.14);
    k.struck(o, t + 0.25, p.key + 12, 0.4, 'bell');
    k.pluck(o, t + 0.3, p.key + 12, 0.4, 'harp'); k.pluck(o, t + 0.42, p.key + 19, 0.35, 'harp');
  },
  'power:spring'(k, o, t, p) {
    bubbles(k, o, t, 11, 1.2, 500, 1300, 0.13);
    k.noise(o, t, { c: 'white', type: 'bandpass', f: 3000, q: 2, a: 0.3, h: 0.6, r: 0.8, g: 0.12 });
    chimes(k, o, t + 0.3, [p.key + 24, p.key + 31], 0.18, 0.35, 'chime');
  },
  'power:wave'(k, o, t) {
    k.noise(o, t, { c: 'brown', type: 'lowpass', f: 150, f1: 900, a: 2.2, h: 0.2, r: 0.4, g: 1 });
    k.noise(o, t + 2.3, { c: 'white', type: 'lowpass', f: 9000, f1: 600, a: 0.01, h: 0.2, r: 2.5, g: 0.9 });
    k.noise(o, t + 2.3, { c: 'pink', type: 'bandpass', f: 500, q: 0.6, a: 0.02, h: 0.3, r: 3, g: 0.5 });
    k.tone(o, t + 2.25, { f: 55, f1: 34, a: 0.02, h: 0.3, r: 1.5, g: 0.6 });
  },
  'power:whirlpool'(k, o, t) {
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 300, f1: 1400, q: 1.6, a: 1, h: 1.5, r: 1.5, g: 0.7, am: [2.6, 0.7] });
    k.tone(o, t, { f: 110, f1: 45, a: 0.5, h: 1.5, r: 1.5, g: 0.45 });
    bubbles(k, o, t + 0.4, 8, 2.5, 150, 400, 0.12);
  },
  'power:flood'(k, o, t) {
    k.noise(o, t, { c: 'brown', type: 'lowpass', f: 200, f1: 1200, a: 3, h: 1, r: 3, g: 0.9 });
    k.noise(o, t, { c: 'white', type: 'bandpass', f: 1200, q: 0.6, a: 3, h: 1, r: 3, g: 0.25 });
    k.tone(o, t, { f: 45, a: 2, h: 2, r: 2.5, g: 0.4, am: [0.7, 0.3] });
  },
  'power:deluge'(k, o, t, p) {
    k.noise(o, t, { c: 'brown', type: 'lowpass', f: 200, f1: 1400, a: 3, h: 1.5, r: 3.5, g: 1.1 });
    k.noise(o, t, { c: 'white', type: 'bandpass', f: 1200, q: 0.6, a: 3, h: 1.5, r: 3.5, g: 0.3 });
    k.tone(o, t + 0.3, { w: 'brassy', f: 55, f1: 49, det: 15, lp: 300, a: 1.5, h: 2, r: 3, g: 0.5 });
    k.choir(o, t + 0.5, { midis: [p.key - 12, p.key - 5], dur: 5, a: 1.5, r: 2, g: 0.35, vowel: 'ooh', male: true });
    thunder(k, o, t + 1, true);
  },
  // ── EARTH ──
  'power:raise'(k, o, t) { // onset of the sculpting loop: the ground cracks and heaves
    thud(k, o, t, 55, 0.7, 0.5);
    k.crack(o, t, { dense: true, type: 'bandpass', f: 800, q: 1, a: 0.01, h: 0.2, r: 0.3, g: 0.6 });
    k.tone(o, t, { w: 'sawtooth', f: 45, f1: 70, lp: 220, a: 0.2, h: 0.2, r: 0.4, g: 0.3 });
  },
  'power:lower'(k, o, t) {
    thud(k, o, t, 48, 0.7, 0.5);
    k.tone(o, t, { w: 'sawtooth', f: 80, f1: 38, lp: 240, a: 0.1, h: 0.2, r: 0.5, g: 0.35 });
    k.crack(o, t, { type: 'lowpass', f: 900, a: 0.05, h: 0.2, r: 0.4, g: 0.5 });
  },
  'power:smooth'(k, o, t) {
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 500, f1: 280, q: 1.8, a: 0.2, h: 0.15, r: 0.4, g: 0.5 });
    k.crack(o, t, { dense: true, type: 'bandpass', f: 1200, q: 1, a: 0.1, h: 0.2, r: 0.3, g: 0.4, rate: 0.8 });
  },
  'power:fertile'(k, o, t, p) {
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 300, f1: 700, q: 0.9, a: 0.8, r: 1.2, g: 0.35 });
    run(k, o, t + 0.2, p.key + 12, PENT, 5, 0.1, 0.4);
    k.tone(o, t, { f: 440 * Math.pow(2, (p.key - 69) / 12), a: 0.5, h: 0.5, r: 1.2, g: 0.15 });
  },
  'power:ore_gift'(k, o, t, p) {
    k.crack(o, t, { dense: true, type: 'bandpass', f: 900, q: 0.8, a: 0.005, h: 0.2, r: 0.2, g: 0.8 });
    thud(k, o, t, 70, 0.6, 0.35);
    chimes(k, o, t + 0.3, [p.key + 24, p.key + 31, p.key + 36], 0.13, 0.45, 'anvil');
    k.struck(o, t + 0.7, p.key + 36, 0.25, 'glass');
  },
  'power:quake'(k, o, t) {
    k.noise(o, t, { c: 'brown', type: 'lowpass', f: 70, f1: 120, a: 0.3, h: 2.5, r: 2.5, g: 1.2, am: [7, 0.5] });
    k.crack(o, t + 0.3, { type: 'lowpass', f: 600, a: 0.5, h: 2, r: 2, g: 0.6, rate: 0.5 });
    k.tone(o, t, { f: 38, f1: 30, a: 0.2, h: 2.5, r: 2, g: 0.7, am: [5.3, 0.4] });
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 240, q: 2, a: 0.5, h: 2, r: 2, g: 0.4, am: [0.9, 0.5] });
  },
  'power:meteor'(k, o, t) { // the fall: a whistle and a growing roar (the blast is the impact)
    k.tone(o, t, { f: 2400, f1: 300, sweep: 1.6, a: 0.3, h: 1, r: 0.4, g: 0.2 });
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 2500, f1: 300, q: 1.5, a: 1.2, h: 0.3, r: 0.4, g: 0.6 });
  },
  'power:volcano'(k, o, t) {
    thud(k, o, t, 45, 1, 1.2);
    k.noise(o, t, { c: 'white', type: 'lowpass', f: 6000, f1: 300, a: 0.005, h: 0.3, r: 2.5, g: 1 });
    k.noise(o, t + 0.2, { c: 'brown', type: 'lowpass', f: 160, a: 0.5, h: 2.5, r: 3, g: 0.9, am: [6, 0.4] });
    k.crack(o, t + 0.4, { type: 'lowpass', f: 1200, a: 0.3, h: 2, r: 1.5, g: 0.5, rate: 0.7 });
    k.tone(o, t, { f: 36, a: 0.1, h: 2, r: 3, g: 0.5 });
  },
  // ── LIFE ──
  'power:heal'(k, o, t, p) {
    chimes(k, o, t, [p.key + 24, p.key + 28, p.key + 31, p.key + 36], 0.08, 0.4);
    k.choir(o, t + 0.05, { midis: [p.key + 12, p.key + 16, p.key + 19], dur: p.lite ? 0.8 : 1.6, a: 0.35, r: 0.8, g: 0.45 });
    k.noise(o, t, { c: 'white', type: 'highpass', f: 6000, a: 0.5, r: 1.2, g: 0.06 });
  },
  'power:harvest'(k, o, t, p) {
    for (let i = 0; i < 5; i++) k.noise(o, t + i * 0.12, { c: 'white', type: 'bandpass', f: rnd(3000, 4500), f1: rnd(1800, 2600), q: 1.2, a: 0.05, r: 0.13, g: 0.25 });
    chimes(k, o, t + 0.2, [p.key + 19, p.key + 24, p.key + 26, p.key + 31], 0.14, 0.35, 'chime');
    k.pluck(o, t + 0.1, p.key + 12, 0.4, 'lyre');
  },
  'power:forest'(k, o, t) { // onset of the growth loop
    k.crack(o, t, { type: 'bandpass', f: 380, q: 5, a: 0.05, h: 0.4, r: 0.4, g: 0.9 });
    k.noise(o, t, { c: 'white', type: 'highpass', f: 4000, a: 0.3, h: 0.2, r: 0.5, g: 0.12 });
    k.tone(o, t, { w: 'sawtooth', f: 70, f1: 110, bp: [300, 4], a: 0.2, h: 0.2, r: 0.3, g: 0.3 });
  },
  'power:fertility'(k, o, t, p) {
    k.choir(o, t, { midis: [p.key + 7, p.key + 12, p.key + 16], dur: 1.8, a: 0.6, r: 1, g: 0.4, vowel: 'ooh' });
    k.crack(o, t, { type: 'highpass', f: 1500, a: 0.2, h: 1, r: 0.6, g: 0.25 });
    k.struck(o, t + 0.2, p.key + 12, 0.3, 'bell');
  },
  'power:inspire'(k, o, t, p) {
    run(k, o, t, p.key + 12, LYD, 8, 0.07, 0.45, 'lyre');
    for (const d of [0, 4, 7]) k.pluck(o, t + 0.6, p.key + 24 + d, 0.4, 'lyre');
    chimes(k, o, t + 0.62, [p.key + 36, p.key + 43], 0.1, 0.25);
    k.noise(o, t + 0.3, { c: 'white', type: 'highpass', f: 7000, a: 0.3, r: 0.8, g: 0.04 });
  },
  'power:hero'(k, o, t, p) {
    horn(k, o, t, p.key + 12, 0.25, 0.4, 1); horn(k, o, t + 0.32, p.key + 19, 0.9, 0.5, 1);
    chimes(k, o, t + 0.4, [p.key + 36, p.key + 43], 0.1, 0.3);
    thud(k, o, t + 0.32, 70, 0.5, 0.4);
  },
  'power:resurrect'(k, o, t, p) {
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 300, f1: 2600, q: 1.2, a: 1.4, h: 0, r: 0.15, g: 0.5 }); // the breath drawn in
    const b = t + 1.45;
    k.choir(o, b, { midis: [p.key + 12, p.key + 16, p.key + 19, p.key + 24], dur: 2.2, a: 0.3, r: 1.2, g: 0.5 });
    k.choir(o, b, { midis: [p.key, p.key + 7], dur: 2.2, a: 0.4, r: 1.2, g: 0.35, male: true });
    k.struck(o, b, p.key + 24, 0.4, 'bell');
    thud(k, o, b + 0.05, 60, 0.5, 0.18); thud(k, o, b + 0.4, 60, 0.4, 0.18);
  },
  'power:golden_age'(k, o, t, p) {
    run(k, o, t, p.key, LYD, 16, 0.05, 0.4);
    const b = t + 0.8;
    chimes(k, o, b, [p.key + 12, p.key + 19, p.key + 24], 0.12, 0.45, 'bell');
    chimes(k, o, b + 0.1, [p.key + 28, p.key + 31, p.key + 36], 0.1, 0.35);
    k.choir(o, b, { midis: [p.key + 12, p.key + 16, p.key + 19, p.key + 24], dur: 3.5, a: 0.6, r: 1.6, g: 0.55 });
    k.choir(o, b, { midis: [p.key - 12, p.key, p.key + 7], dur: 3.5, a: 0.7, r: 1.6, g: 0.4, male: true });
    k.metal(o, b, { type: 'highpass', f: 5000, a: 1, h: 0.3, r: 2.5, g: 0.12 });
  },
  // ── DEATH ──
  'power:terror'(k, o, t, p) {
    k.tone(o, t, { w: 'sawtooth', f: 55, det: 40, lp: 250, a: 0.6, h: 1.6, r: 1.5, g: 0.5 });
    k.tone(o, t, { w: 'sawtooth', f: 77.8, lp: 300, a: 0.9, h: 1.3, r: 1.5, g: 0.28 });
    whispers(k, o, t + 0.2, p.lite ? 3 : 7, 2.4, 0.3);
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 200, f1: 900, q: 2, a: 2.2, r: 0.3, g: 0.25 });
  },
  'power:curse'(k, o, t, p) {
    const f = 440 * Math.pow(2, (p.key + 12 - 69) / 12);
    k.tone(o, t, { w: 'reed', f: f * 1.06, f1: f * 0.75, lp: 1500, a: 0.1, h: 1, r: 0.7, g: 0.3 });
    k.tone(o, t, { w: 'reed', f, f1: f * 0.707, lp: 1500, a: 0.1, h: 1, r: 0.7, g: 0.3 });
    k.crack(o, t + 0.1, { dense: true, type: 'bandpass', f: 1800, q: 2, a: 0.1, h: 1, r: 0.6, g: 0.45, rate: 1.4 });
    thud(k, o, t, 60, 0.5, 0.4);
  },
  'power:plague'(k, o, t) {
    k.noise(o, t, { c: 'white', type: 'bandpass', f: 4500, f1: 6500, q: 1.8, a: 0.5, h: 1.2, r: 1.5, g: 0.4, am: [0.9, 0.3] });
    k.tone(o, t + 0.2, { w: 'sawtooth', f: 185, bp: [370, 5], a: 0.4, h: 1.4, r: 1, g: 0.25, am: [27, 0.8], vib: [3, 40] });
    k.tone(o, t, { f: 62, a: 0.5, h: 1.2, r: 1.2, g: 0.3, am: [1.3, 0.5] });
  },
  'power:reap'(k, o, t, p) {
    k.struck(o, t, p.key - 12, 0.9, 'bell');
    k.tone(o, t, { f: 440 * Math.pow(2, (p.key - 24 - 69) / 12), a: 0.01, h: 0.4, r: 2.5, g: 0.3 });
    k.noise(o, t + 0.05, { c: 'pink', type: 'bandpass', f: 900, f1: 300, q: 1, a: 0.05, h: 0.1, r: 1.6, g: 0.3 });
    if (!p.lite) k.choir(o, t + 0.1, { midis: [p.key - 12], dur: 1.5, a: 0.3, r: 1, g: 0.25, vowel: 'ooh', male: true, glide: -2 });
  },
  'power:shades'(k, o, t, p) {
    k.choir(o, t, { midis: [p.key + 12, p.key + 13, p.key + 18], dur: 2.2, a: 0.6, r: 1, g: 0.4, vowel: 'ooh', glide: -3, breath: 0.3 });
    whispers(k, o, t + 0.3, 6, 2, 0.25);
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 700, f1: 300, q: 1.5, a: 0.8, h: 0.5, r: 1.2, g: 0.3 });
  },
  'power:tartarus'(k, o, t) {
    thud(k, o, t, 40, 1, 1);
    k.crack(o, t, { dense: true, type: 'lowpass', f: 1500, a: 0.01, h: 0.5, r: 0.5, g: 0.8, rate: 0.7 });
    k.tone(o, t + 0.3, { w: 'sawtooth', f: 36, det: 30, lp: 180, a: 1, h: 2.5, r: 3, g: 0.6 });
    for (let i = 0; i < 3; i++) k.roar(o, t + 1 + i * 0.8 + rnd(0, 0.3), { w: 'voice', f: rnd(450, 600), f1: rnd(650, 800), f2: 350, dur: 1.4, formants: [[800, 5, 1], [1200, 6, 0.6]], noise: 0.2, g: 0.15 });
    k.noise(o, t, { c: 'brown', type: 'lowpass', f: 100, a: 0.5, h: 3, r: 2.5, g: 0.8, am: [5, 0.3] });
  },
  // ── FIRE ──
  'power:fire'(k, o, t) {
    k.noise(o, t, { c: 'pink', type: 'lowpass', f: 200, f1: 1800, a: 0.12, h: 0.1, r: 0.5, g: 0.7 });
    k.crack(o, t + 0.05, { type: 'highpass', f: 1500, a: 0.05, h: 0.6, r: 0.8, g: 0.6 });
    k.tone(o, t, { f: 90, f1: 60, a: 0.02, r: 0.4, g: 0.4 });
  },
  'power:hearth'(k, o, t, p) {
    k.crack(o, t, { type: 'highpass', f: 1200, a: 0.2, h: 1.2, r: 0.6, g: 0.4 });
    k.noise(o, t, { c: 'brown', type: 'bandpass', f: 300, q: 0.7, a: 0.4, h: 0.5, r: 1.5, g: 0.3 });
    k.struck(o, t + 0.15, p.key + 12, 0.35, 'bell');
    k.choir(o, t + 0.2, { midis: [p.key + 12, p.key + 19], dur: 1.4, a: 0.5, r: 0.8, g: 0.25, vowel: 'ooh' });
  },
  'power:forge'(k, o, t, p) {
    for (let i = 0; i < 3; i++) { clang(k, o, t + i * 0.32, p.key + 24 + (i === 1 ? 2 : 0), 0.8 - i * 0.1); thud(k, o, t + i * 0.32, 110, 0.4, 0.12); }
    whoosh(k, o, t + 0.9, 400, 900, 0.5, 0.3);
    k.struck(o, t + 1.05, p.key + 24, 0.3, 'bell');
  },
  'power:fury'(k, o, t, p) { // the war horn
    horn(k, o, t, p.key, 1.4, 0.6, 0.89);
    horn(k, o, t + 0.5, p.key + 7, 1, 0.35, 0.94);
    for (const dt of [0, 0.5, 1]) thud(k, o, t + dt, 55, 0.7, 0.35);
    k.choir(o, t + 1, { midis: [p.key, p.key + 7], dur: 0.5, a: 0.04, r: 0.3, g: 0.35, male: true });
  },
  'power:scorch'(k, o, t) { // onset of the searing loop: a flare
    k.noise(o, t, { c: 'white', type: 'bandpass', f: 2000, f1: 6500, q: 2, a: 0.15, h: 0.1, r: 0.4, g: 0.45 });
    k.tone(o, t, { w: 'sawtooth', f: 60, f1: 98, lp: 400, a: 0.15, h: 0.1, r: 0.4, g: 0.3 });
  },
  'power:firestorm'(k, o, t, p) {
    const n = p.lite ? 3 : 6;
    for (let i = 0; i < n; i++) { const at = t + rnd(0, 2); whoosh(k, o, at, 3000, 400, 0.5, 0.45, 1.2); thud(k, o, at + 0.5, 60, 0.6, 0.4); }
    k.noise(o, t, { c: 'brown', type: 'bandpass', f: 300, q: 0.6, a: 0.5, h: 2, r: 2, g: 0.7, am: [6.5, 0.3] });
    k.crack(o, t + 0.3, { dense: true, type: 'highpass', f: 1500, a: 0.3, h: 2, r: 1.5, g: 0.3 });
  },
  // ── BEASTS ──
  'power:herd'(k, o, t, p) {
    bleat(k, o, t, 0.25); bleat(k, o, t + 0.5, 0.2);
    k.roar(o, t + 0.25, { f: 110, f1: 150, f2: 120, dur: 0.9, formants: [[400, 3, 1], [1100, 4, 0.3]], noise: 0.05, g: 0.3 });
    chimes(k, o, t + 0.15, [p.key + 31, p.key + 36, p.key + 31], 0.22, 0.25, 'chime');
  },
  'power:wolves'(k, o, t) {
    const howl = (at, pitch, g) => k.roar(o, at, { w: 'triangle', f: 300 * pitch, f1: 620 * pitch, f2: 450 * pitch, peak: 0.25, dur: 1.8, vib: [5.5, 25], formants: [[700, 3, 1], [1400, 4, 0.4]], noise: 0.03, g });
    howl(t, 1, 0.35); howl(t + 0.3, 1.12, 0.28); howl(t + 0.7, 0.9, 0.3);
    k.roar(o, t + 1.6, { f: 130, f1: 180, f2: 110, dur: 0.5, rough: [48, 0.8], formants: [[600, 3, 1], [1500, 3, 0.5]], noise: 0.3, g: 0.3 });
  },
  'power:banish'(k, o, t, p) {
    k.noise(o, t, { c: 'white', type: 'bandpass', f: 400, f1: 5000, q: 2, a: 0.5, h: 0, r: 0.05, g: 0.5 });
    thud(k, o, t + 0.52, 200, 0.5, 0.1);
    k.tone(o, t + 0.52, { f: 3000, f1: 500, sweep: 0.5, a: 0.01, r: 0.5, g: 0.15 });
    k.struck(o, t + 0.55, p.key + 36, 0.25, 'glass');
  },
  // ── FORM ──
  'power:manifest'(k, o, t, p) { // epiphany: the god is seen
    k.choir(o, t, { midis: [p.key + 12, p.key + 19, p.key + 24, p.key + 28], dur: 3.2, a: 0.7, r: 1.6, g: 0.5 });
    k.choir(o, t, { midis: [p.key - 12, p.key, p.key + 7], dur: 3.2, a: 0.8, r: 1.6, g: 0.45, male: true });
    chimes(k, o, t + 0.5, [0, 2, 4, 7, 9, 11].map((i) => sc(p.key + 24, LYD, i)), 0.1, 0.3);
    k.tone(o, t, { f: 440 * Math.pow(2, (p.key - 24 - 69) / 12), a: 1, h: 1.5, r: 2, g: 0.4 });
    k.metal(o, t, { type: 'highpass', f: 5000, a: 1.2, h: 0.2, r: 2.2, g: 0.1 });
  },
  'power:metamorph'(k, o, t, p) {
    const f = 440 * Math.pow(2, (p.key + 24 - 69) / 12);
    k.tone(o, t, { f, fm: [f * 1.5, 0.4], f1: f * 0.75, a: 0.05, h: 0.8, r: 0.4, g: 0.2, vib: [9, 300] });
    bubbles(k, o, t, 8, 1, 600, 1800, 0.1);
    for (let i = 0; i < 3; i++) k.struck(o, t + 0.2 + i * 0.25, p.key + 24 + Math.floor(rnd(0, 12)), 0.28, 'glass');
    k.noise(o, t, { c: 'white', type: 'bandpass', f: 500, f1: 3000, q: 3, a: 0.5, r: 0.6, g: 0.15 });
  },
  'power:monument'(k, o, t) { // stone dragged, then slammed home
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 260, f1: 200, q: 2, a: 0.5, h: 0.2, r: 0.1, g: 0.5 });
    const b = t + 0.75;
    thud(k, o, b, 42, 1, 0.9);
    k.noise(o, b, { c: 'brown', type: 'lowpass', f: 300, a: 0.003, r: 0.7, g: 0.9 });
    k.noise(o, b + 0.05, { c: 'white', type: 'highpass', f: 3500, a: 0.05, r: 1.2, g: 0.15 });
    k.crack(o, b + 0.05, { type: 'lowpass', f: 1500, a: 0.02, h: 0.4, r: 0.6, g: 0.5 });
  },
  'power:possess'(k, o, t) {
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 2500, f1: 300, q: 1.5, a: 0.45, r: 0.1, g: 0.45 });
    for (const dt of [0.55, 0.75, 1.25, 1.45]) thud(k, o, t + dt, 55, 0.6, 0.15);
    k.tone(o, t, { f: 220, f1: 110, a: 0.3, h: 0.2, r: 0.6, g: 0.15 });
  },
  'power:petrify'(k, o, t, p) {
    k.crack(o, t, { dense: true, type: 'bandpass', f: 2500, q: 1.5, a: 0.6, h: 0.3, r: 0.3, g: 0.7, rate: 1.6 });
    k.crack(o, t, { type: 'lowpass', f: 900, a: 0.3, h: 0.5, r: 0.4, g: 0.5, rate: 0.8 });
    k.struck(o, t + 0.1, p.key + 36, 0.3, 'glass');
    k.tone(o, t, { f: 3200, a: 0.3, h: 0.3, r: 1.2, g: 0.05 });
    thud(k, o, t + 1, 65, 0.6, 0.3);
  },
  'power:world_end'(k, o, t, p) {
    k.tone(o, t, { f: 80, f1: 22, sweep: 4, a: 0.5, h: 3, r: 3, g: 1 });
    const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    for (const m of [p.key - 12, p.key - 11, p.key - 6]) k.tone(o, t + 0.3, { w: 'brassy', f: hz(m), det: 12, lp: 300, lp1: 1800, a: 1.5, h: 2.5, r: 2.5, g: 0.3 });
    k.choir(o, t + 0.5, { midis: [p.key - 12, p.key - 11, p.key - 5], dur: 5, a: 1.2, r: 2.5, g: 0.5, vowel: 'ooh', male: true, glide: -1 });
    k.choir(o, t + 0.5, { midis: [p.key + 12, p.key + 13, p.key + 18], dur: 5, a: 1.5, r: 2.5, g: 0.4, glide: -1 });
    k.noise(o, t, { c: 'brown', type: 'lowpass', f: 100, a: 1, h: 4, r: 3, g: 1, am: [6, 0.4] });
    thunder(k, o, t + 1.2, true); thunder(k, o, t + 3, true, 0.2, true);
    k.struck(o, t, p.key - 12, 0.8, 'bell'); k.struck(o, t + 2.5, p.key - 12, 0.7, 'bell');
  },

  // ── THE TWELVE SIGNATURES ──
  'power:sig_zeus'(k, o, t, p) { // Keraunos: the charge, the triple crack, the brass
    k.tone(o, t, { w: 'sawtooth', f: 200, f1: 3200, sweep: 0.9, lp: 4000, a: 0.7, h: 0.15, r: 0.05, g: 0.25 });
    k.noise(o, t, { c: 'white', type: 'bandpass', f: 2000, f1: 8000, q: 3, a: 0.8, r: 0.1, g: 0.3 });
    const b = t + 0.95;
    thunder(k, o, b, true); thunder(k, o, b + 0.14, false, 0, true); thunder(k, o, b + 0.33, true, 0, true);
    for (const m of [p.key, p.key + 7, p.key + 12]) horn(k, o, b, m, 0.5, 0.35, 1);
  },
  'power:sig_hera'(k, o, t, p) { // the Queen's decree: gong, sistrum, a court of voices, a peal — and the peacock
    k.struck(o, t, p.key - 12, 0.8, 'gong');
    for (let i = 0; i < 5; i++) k.metal(o, t + 0.1 + i * 0.07, { type: 'bandpass', f: 7200, q: 1, a: 0.002, h: 0, r: 0.05, g: 0.3, rate: 1.5 });
    k.choir(o, t + 0.2, { midis: [p.key + 12, p.key + 16, p.key + 19, p.key + 24], dur: 2.4, a: 0.5, r: 1.2, g: 0.5 });
    chimes(k, o, t + 0.5, [p.key + 24, p.key + 19, p.key + 24, p.key + 28], 0.22, 0.4, 'bell');
    k.roar(o, t + 1.2, { w: 'reed', f: 700, f1: 1100, f2: 800, dur: 0.5, vib: [7, 50], formants: [[1500, 4, 1], [2600, 5, 0.5]], g: 0.12 });
  },
  'power:sig_poseidon'(k, o, t, p) { // the trident: three prongs ring, the sea and the earth answer
    clang(k, o, t, p.key + 12, 0.8); clang(k, o, t + 0.03, p.key + 19, 0.7); clang(k, o, t + 0.06, p.key + 24, 0.7);
    k.metal(o, t, { type: 'bandpass', f: 2200, q: 8, a: 0.001, h: 0.1, r: 1.4, g: 0.4 });
    const b = t + 0.3;
    k.noise(o, b, { c: 'brown', type: 'lowpass', f: 150, f1: 1200, a: 1, h: 0.3, r: 2, g: 1 });
    k.noise(o, b, { c: 'brown', type: 'lowpass', f: 80, a: 0.3, h: 2, r: 2, g: 0.9, am: [7, 0.5] });
    k.tone(o, b, { f: 50, f1: 32, a: 0.05, h: 1.5, r: 2, g: 0.6 });
    k.noise(o, b + 1.3, { c: 'white', type: 'lowpass', f: 8000, f1: 600, a: 0.02, h: 0.2, r: 2, g: 0.6 });
  },
  'power:sig_demeter'(k, o, t, p) { // the turn of the seasons: four bells, four weathers, a pipe trill
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 400, f1: 1400, q: 1.2, a: 1, h: 1, r: 1.2, g: 0.35, am: [1.2, 0.5] });
    chimes(k, o, t, [p.key + 12, p.key + 14, p.key + 16, p.key + 19], 0.5, 0.5, 'bell');
    k.tone(o, t + 0.05, { f: 2800, f1: 3600, a: 0.02, r: 0.12, g: 0.1 }); k.tone(o, t + 0.2, { f: 3100, f1: 3900, a: 0.02, r: 0.1, g: 0.08 }); // spring: a bird
    k.tone(o, t + 0.55, { w: 'sawtooth', f: 4200, bp: [4200, 8], a: 0.05, h: 0.25, r: 0.1, g: 0.08, am: [38, 0.9] });                             // summer: cicadas
    k.crack(o, t + 1.0, { dense: true, type: 'highpass', f: 2500, a: 0.05, h: 0.25, r: 0.2, g: 0.3 });                                            // autumn: dry leaves
    k.noise(o, t + 1.5, { c: 'white', type: 'bandpass', f: 3500, f1: 5000, q: 3, a: 0.2, h: 0.2, r: 0.6, g: 0.2 });                               // winter: the north wind
    k.tone(o, t + 0.2, { w: 'reed', f: 440 * Math.pow(2, (p.key + 24 - 69) / 12), bp: [1500, 1.5], a: 0.05, h: 1.2, r: 0.3, g: 0.15, vib: [7, 180] });
  },
  'power:sig_athena'(k, o, t, p) { // the Aegis: a shield struck like a gong, a dome of sound rising, the owl
    k.struck(o, t, p.key, 0.9, 'gong'); k.metal(o, t, { type: 'bandpass', f: 1800, q: 5, a: 0.001, h: 0.05, r: 0.8, g: 0.35 });
    const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    k.tone(o, t + 0.1, { f: hz(p.key + 12), det: 6, a: 1.2, h: 1, r: 1.5, g: 0.2, am: [6, 0.15] });
    k.tone(o, t + 0.1, { f: hz(p.key + 19), det: 6, a: 1.4, h: 0.8, r: 1.5, g: 0.15, am: [6, 0.15] });
    k.noise(o, t + 0.1, { c: 'pink', type: 'bandpass', f: 300, f1: 2500, q: 2, a: 1.2, r: 0.8, g: 0.2 });
    k.choir(o, t + 0.4, { midis: [p.key + 12, p.key + 19], dur: 2, a: 0.8, r: 1, g: 0.3, vowel: 'ooh' });
    k.tone(o, t + 1.6, { f: 375, f1: 340, lp: 900, a: 0.05, h: 0.1, r: 0.2, g: 0.15 }); k.tone(o, t + 2.0, { f: 375, f1: 330, lp: 900, a: 0.05, h: 0.3, r: 0.3, g: 0.15 });
  },
  'power:sig_apollo'(k, o, t, p) { // the chariot of the sun: the lyre climbs, the light swells, wheels roll beneath
    run(k, o, t, p.key, LYD, 14, 0.06, 0.45, 'lyre');
    const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    for (const m of [p.key + 12, p.key + 16, p.key + 19]) k.tone(o, t + 0.3, { w: 'horn', f: hz(m), det: 7, a: 1.2, h: 1.2, r: 1.5, g: 0.2 });
    k.choir(o, t + 0.5, { midis: [p.key + 24, p.key + 28, p.key + 31], dur: 2.8, a: 1, r: 1.4, g: 0.45 });
    chimes(k, o, t + 0.9, [p.key + 36, p.key + 40, p.key + 43, p.key + 48], 0.12, 0.3);
    k.noise(o, t + 0.3, { c: 'brown', type: 'bandpass', f: 120, q: 1, a: 1, h: 1, r: 1.5, g: 0.3, am: [11, 0.6] });
  },
  'power:sig_artemis'(k, o, t, p) { // the Wild Hunt: the horn call, the hounds, the hooves, one arrow
    horn(k, o, t, p.key + 12, 0.3, 0.45, 1); horn(k, o, t + 0.4, p.key + 19, 1.2, 0.5, 0.97);
    for (let i = 0; i < 4; i++) k.roar(o, t + rnd(0.9, 2.2), { f: 260 * rnd(0.9, 1.15), f1: 420, f2: 240, dur: 0.3, rough: [50, 0.5], formants: [[800, 3, 1], [1700, 4, 0.5]], g: 0.28 });
    hooves(k, o, t + 0.8, [0, 0.11, 0.22, 0.45, 0.56, 0.67, 0.9, 1.01, 1.12, 1.35], 0.35);
    whoosh(k, o, t + 2.3, 4000, 1500, 0.18, 0.4, 3, 'white'); thud(k, o, t + 2.48, 160, 0.5, 0.08);
  },
  'power:sig_ares'(k, o, t, p) { // the Sown Men: the earth splits, bronze clashes, the war drum, the shout
    k.crack(o, t, { dense: true, type: 'lowpass', f: 1500, a: 0.01, h: 0.4, r: 0.4, g: 0.8, rate: 0.8 });
    thud(k, o, t, 45, 1, 0.6);
    for (const dt of [0.5, 0.72, 0.95, 1.3]) clang(k, o, t + dt, p.key + 24 + Math.floor(rnd(0, 7)), 0.5);
    for (const dt of [0.5, 1, 1.5, 1.75, 2]) thud(k, o, t + dt, 52, 0.8, 0.3);
    for (const dt of [1, 2]) k.choir(o, t + dt, { midis: [p.key - 12, p.key - 5, p.key], dur: 0.45, a: 0.04, r: 0.25, g: 0.5, vowel: 'ooh', male: true });
  },
  'power:sig_aphrodite'(k, o, t, p) { // Charis: the harp spills, a sigh of voices, doves
    run(k, o, t, p.key + 12, LYD, 10, 0.07, 0.4);
    for (let i = 0; i < 6; i++) k.pluck(o, t + 0.75 + i * 0.09, sc(p.key + 12, LYD, 9 - i), 0.3, 'harp');
    k.choir(o, t + 0.3, { midis: [p.key + 19, p.key + 24], dur: 1.6, a: 0.4, r: 1, g: 0.4, glide: -1, breath: 0.25 });
    for (const dt of [1.2, 1.5, 1.9]) k.tone(o, t + dt, { f: 520, f1: 440, a: 0.05, h: 0.12, r: 0.15, g: 0.12, vib: [18, 30] });
    chimes(k, o, t + 0.8, [p.key + 36, p.key + 40], 0.15, 0.25);
  },
  'power:sig_hephaestus'(k, o, t, p) { // Masterwork: the hammer quickens, the bellows breathe, bronze wakes
    const hits = [0, 0.5, 0.9, 1.2, 1.42, 1.58, 1.7];
    for (let i = 0; i < hits.length; i++) { clang(k, o, t + hits[i], p.key + 24 + (i % 2) * 2, 0.6); thud(k, o, t + hits[i], 110, 0.35, 0.1); }
    whoosh(k, o, t + 0.15, 400, 900, 0.4, 0.25); whoosh(k, o, t + 1.0, 400, 1000, 0.4, 0.25);
    bronzeGroan(k, o, t + 2, 0.5);
    k.struck(o, t + 2, p.key - 12, 0.6, 'gong');
  },
  'power:sig_hermes'(k, o, t, p) { // the winged sandals: a flutter, a run of quick strings, gone
    for (let i = 0; i < 8; i++) k.noise(o, t + i * 0.05, { c: 'white', type: 'bandpass', f: 2500, q: 2, a: 0.008, r: 0.035, g: 0.3 });
    run(k, o, t + 0.1, p.key + 12, MIX, 12, 0.04, 0.4, 'lyre');
    whoosh(k, o, t + 0.35, 800, 6000, 0.5, 0.35, 2);
    chimes(k, o, t + 0.6, [p.key + 43, p.key + 48], 0.06, 0.25);
  },
  'power:sig_hades'(k, o, t, p) { // the gates of the underworld: stone grinds, chains, the slam, the toll, the deep choir
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 180, f1: 140, q: 3, a: 0.4, h: 1.6, r: 0.4, g: 0.8, am: [8, 0.4] });
    k.crack(o, t, { dense: true, type: 'lowpass', f: 900, a: 0.2, h: 1.6, r: 0.4, g: 0.6, rate: 0.5 });
    k.metal(o, t + 0.2, { type: 'bandpass', f: 1800, q: 2, a: 0.2, h: 0.8, r: 0.5, g: 0.15, rate: 0.7 });
    const b = t + 2.2;
    thud(k, o, b, 36, 1, 1.1);
    k.noise(o, b, { c: 'brown', type: 'lowpass', f: 250, a: 0.003, r: 0.9, g: 0.8 });
    k.struck(o, b, p.key - 12, 0.8, 'bell');
    k.choir(o, t + 0.4, { midis: [p.key - 12, p.key - 5, p.key], dur: 3.5, a: 1, r: 1.8, g: 0.5, vowel: 'ooh', male: true });
  },

  // ── WEATHER, IMPACTS ──
  thunder(k, o, t, p) { thunder(k, o, t, false, p.far, p.lite); },
  'thunder:big'(k, o, t, p) { thunder(k, o, t, true, p.far, p.lite); },
  'weather:storm'(k, o, t) { k.noise(o, t, { c: 'brown', type: 'lowpass', f: 150, f1: 60, a: 0.3, h: 0.8, r: 3, g: 0.6, am: [4, 0.5] }); },
  'impact:meteor'(k, o, t) {
    k.noise(o, t, { c: 'white', type: 'lowpass', f: 9000, f1: 200, a: 0.003, h: 0.15, r: 2, g: 1 });
    thud(k, o, t, 38, 1.2, 1.5);
    k.crack(o, t + 0.2, { type: 'lowpass', f: 1500, a: 0.1, h: 1, r: 1.2, g: 0.5, rate: 0.6 });
    k.noise(o, t + 0.1, { c: 'brown', type: 'lowpass', f: 120, a: 0.2, h: 1, r: 2.5, g: 0.7, am: [5, 0.4] });
  },
  'impact:bolt'(k, o, t) { k.crack(o, t, { dense: true, type: 'bandpass', f: 2000, q: 1, a: 0.002, h: 0.1, r: 0.15, g: 0.5 }); thud(k, o, t, 90, 0.3, 0.2); },
  'impact:boulder'(k, o, t) { thud(k, o, t, 55, 0.9, 0.5); k.crack(o, t + 0.03, { type: 'lowpass', f: 1000, a: 0.01, h: 0.3, r: 0.5, g: 0.5 }); },
  'impact:wave'(k, o, t) {
    k.noise(o, t, { c: 'white', type: 'lowpass', f: 8000, f1: 500, a: 0.02, h: 0.2, r: 1.8, g: 0.8 });
    k.noise(o, t, { c: 'brown', type: 'lowpass', f: 400, a: 0.02, h: 0.3, r: 2, g: 0.7 });
  },
  'impact:generic'(k, o, t) { thud(k, o, t, 70, 0.7, 0.4); k.noise(o, t, { c: 'pink', type: 'lowpass', f: 1500, f1: 300, a: 0.003, r: 0.4, g: 0.4 }); },
  'impact:step'(k, o, t, p) { // a giant's footfall: a soft, deep thump (bigger feet, lower and longer), a little grit
    const s = Math.max(0.5, Math.min(3, p.size || 1));
    thud(k, o, t, 48 / Math.sqrt(s), 0.5, 0.25 + 0.1 * s);
    k.noise(o, t + 0.02, { c: 'brown', type: 'lowpass', f: 300, a: 0.01, r: 0.3, g: 0.2 });
  },
  'impact:charge'(k, o, t) { thud(k, o, t, 85, 0.6, 0.3); k.noise(o, t, { c: 'pink', type: 'lowpass', f: 900, f1: 250, a: 0.004, r: 0.25, g: 0.3 }); },
  'impact:arrow'(k, o, t) { k.noise(o, t, { c: 'pink', type: 'bandpass', f: 1800, f1: 700, q: 2, a: 0.002, r: 0.08, g: 0.4 }); thud(k, o, t + 0.01, 180, 0.25, 0.08); },
  'impact:fall'(k, o, t, p) { // a colossal body comes down: a long ground blow and settling rubble
    const s = Math.max(0.6, Math.min(3, p.size || 1));
    thud(k, o, t, 40 / Math.sqrt(s), 1.1, 1.1);
    k.noise(o, t + 0.05, { c: 'brown', type: 'lowpass', f: 180, a: 0.05, h: 0.4, r: 1.6, g: 0.7 });
    k.crack(o, t + 0.15, { type: 'lowpass', f: 1100, a: 0.05, h: 0.5, r: 0.9, g: 0.4, rate: 0.5 });
  },

  // ── MORTAL VOICES TO THE GOD ──
  'prayer:new'(k, o, t, p) { // a plea: two notes that ask a question
    chimes(k, o, t, [p.key + 24, p.key + 27], 0.16, 0.35, 'chime');
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 1800, q: 1.5, a: 0.1, r: 0.4, g: 0.04 });
  },
  'prayer:answered'(k, o, t, p) {
    k.struck(o, t, p.key + 12, 0.5, 'bell');
    chimes(k, o, t + 0.06, [p.key + 24, p.key + 31], 0.08, 0.3);
    k.choir(o, t + 0.05, { midis: [p.key + 12, p.key + 19], dur: 0.7, a: 0.2, r: 0.6, g: 0.2, vowel: 'ooh' });
  },
  'prayer:expired'(k, o, t, p) {
    const f = 440 * Math.pow(2, (p.key + 24 - 69) / 12);
    k.tone(o, t, { f, f1: f * 0.667, sweep: 0.9, a: 0.1, h: 0.2, r: 0.7, g: 0.12 });
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 1200, f1: 500, q: 1.2, a: 0.15, r: 0.8, g: 0.08 });
  },
  xp(k, o, t, p) { const f = 440 * Math.pow(2, (p.key + 48 + (p.step || 0) - 69) / 12); k.tone(o, t, { f, f1: f * 1.02, a: 0.002, r: 0.07, g: 0.12 }); },
  unlock(k, o, t, p) {
    chimes(k, o, t, [p.key + 24, p.key + 31, p.key + 36], 0.09, 0.4);
    k.pluck(o, t, p.key + 12, 0.4, 'harp');
    k.noise(o, t, { c: 'white', type: 'highpass', f: 6000, a: 0.2, r: 0.8, g: 0.05 });
  },
  omen(k, o, t, p) { k.struck(o, t, p.key - 12, 0.6, 'gong'); k.tone(o, t, { f: 440 * Math.pow(2, (p.key - 24 - 69) / 12), a: 0.05, h: 0.3, r: 2, g: 0.2 }); },

  // ── THE CITY ──
  'build:start'(k, o, t) {
    for (const dt of [0, 0.17]) k.noise(o, t + dt, { c: 'white', type: 'bandpass', f: 1900, q: 8, a: 0.001, r: 0.05, g: 0.6 });
    thud(k, o, t, 180, 0.25, 0.06);
  },
  'build:done'(k, o, t, p) {
    thud(k, o, t, 75, 0.6, 0.3);
    k.noise(o, t, { c: 'white', type: 'bandpass', f: 900, q: 4, a: 0.001, r: 0.08, g: 0.4 });
    k.struck(o, t + 0.08, p.key + 24, 0.2, 'chime');
  },
  'build:collapse'(k, o, t) {
    k.noise(o, t, { c: 'brown', type: 'lowpass', f: 500, a: 0.01, h: 0.2, r: 1, g: 0.8 });
    k.crack(o, t, { type: 'lowpass', f: 1200, a: 0.01, h: 0.5, r: 0.6, g: 0.5, rate: 0.8 });
    thud(k, o, t + 0.1, 50, 0.7, 0.4);
  },
  death(k, o, t, p) {
    const f = 440 * Math.pow(2, (p.key + 12 - 69) / 12);
    k.tone(o, t, { f, f1: f * 0.75, sweep: 0.5, a: 0.03, r: 0.6, g: 0.12 });
    k.noise(o, t, { c: 'pink', type: 'bandpass', f: 700, q: 1.2, a: 0.05, r: 0.5, g: 0.06 });
  },
  'beast:death'(k, o, t, p) {
    const s = 1 / Math.max(0.4, Math.min(3, p.size || 1));
    k.roar(o, t, { f: 200 * s, f1: 120 * s, f2: 50 * s, dur: 1.3, rough: [30, 0.6], formants: [[450 * Math.sqrt(s), 2, 1], [1100 * Math.sqrt(s), 3, 0.4]], noise: 0.25, g: 0.5 });
    thud(k, o, t + 1.1, 50, 0.6, 0.4);
  },

  // ── THE GOD'S OWN FORM ──
  'form:descend'(k, o, t) {
    whoosh(k, o, t, 3000, 300, 0.9, 0.5, 1.2);
    k.tone(o, t, { f: 880, f1: 220, sweep: 0.8, a: 0.1, h: 0.4, r: 0.3, g: 0.12 });
    thud(k, o, t + 0.8, 80, 0.4, 0.2);
  },
  'form:ascend'(k, o, t, p) {
    whoosh(k, o, t, 300, 4000, 1, 0.45, 1.2);
    k.tone(o, t, { f: 220, f1: 1320, sweep: 0.9, a: 0.1, h: 0.5, r: 0.3, g: 0.1 });
    k.struck(o, t + 0.8, p.key + 36, 0.25, 'glass');
  },

  // ── INTERFACE ──
  'ui:hover'(k, o, t) { k.tone(o, t, { f: 1800, a: 0.001, r: 0.03, g: 0.25 }); },
  'ui:click'(k, o, t) { k.noise(o, t, { c: 'white', type: 'bandpass', f: 2400, q: 3, a: 0.001, r: 0.03, g: 0.5 }); k.tone(o, t, { f: 660, f1: 520, a: 0.001, r: 0.05, g: 0.3 }); },
  'ui:select'(k, o, t, p) { k.pluck(o, t, p.key + 19, 0.5, 'lyre'); k.tone(o, t, { f: 1500, a: 0.001, r: 0.03, g: 0.12 }); },
  'ui:open'(k, o, t, p) {
    k.tone(o, t, { f: 392, f1: 587, sweep: 0.12, a: 0.01, r: 0.15, g: 0.22 });
    k.noise(o, t, { c: 'white', type: 'highpass', f: 5000, a: 0.05, r: 0.12, g: 0.07 });
    k.pluck(o, t + 0.03, p.key + 24, 0.3, 'lyre');
  },
  'ui:close'(k, o, t) {
    k.tone(o, t, { f: 587, f1: 392, sweep: 0.12, a: 0.01, r: 0.15, g: 0.22 });
    k.noise(o, t, { c: 'white', type: 'highpass', f: 4000, a: 0.02, r: 0.1, g: 0.06 });
  },
  'ui:error'(k, o, t) { k.tone(o, t, { w: 'triangle', f: 196, lp: 800, a: 0.005, r: 0.12, g: 0.45 }); k.tone(o, t + 0.13, { w: 'triangle', f: 185, lp: 800, a: 0.005, r: 0.16, g: 0.45 }); },
  'ui:save'(k, o, t, p) { chimes(k, o, t, [p.key + 24, p.key + 31], 0.1, 0.5, 'chime'); k.struck(o, t + 0.2, p.key + 36, 0.35, 'glass'); },
};

// summons: the shimmer, then the creature's own call; creatures also have a standalone id for 'creature:spawned'
for (const type of Object.keys(BEASTS)) {
  DESIGNS['beast:' + type] = BEASTS[type];
  if (type !== 'generic' && type !== 'titan' && type !== 'shade' && type !== 'spartos') DESIGNS['power:summon_' + type] = (k, o, t, p) => BEASTS[type](k, o, summon(k, o, t, p), p);
}
