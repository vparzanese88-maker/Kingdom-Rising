// MELODY — pure: the god's theme (the one tune the whole score shares), motif cells, and the phrase planner that
// turns them into singable lines under voice-leading rules. No WebAudio, no Math.random (a seeded rng is passed in).
//
// A phrase plan is `bars[]`, each an array of notes {pos, dur, deg, accent}: pos/dur in eighths from the bar start,
// deg an absolute scale degree relative to the melody tonic (0 = tonic, 7 = octave above).
import { meterOf, nearestChordDegree, clamp } from './theory.js';

/**
 * THE GOD'S THEME, as scale degrees (so it survives every mode) in two answering halves of eight notes:
 * a rising fifth held, a lean to the sixth, and a fall to the third (the question); then the climb to the octave
 * and a stepwise descent home (the answer). Original to this game.
 */
export const THEME = {
  call: [0, 4, 4, 5, 4, 2, 1, 2],
  answer: [4, 5, 7, 6, 5, 4, 2, 0],
  answerOpen: [4, 5, 7, 6, 5, 4, 2, 4],
  // second strain: the "ascent"
  ascent: [0, 2, 4, 7, 6, 4, 5, 4],
  descent: [7, 6, 4, 5, 4, 2, 1, 0],
};

/**
 * The rhythm of an eight-note theme half in each metre: [pos, dur] in eighths, and how many bars it spans.
 * Long-short-long: the dotted "call" is the rhythmic signature that makes the theme recognisable in any metre.
 */
export const THEME_RHYTHM = {
  '4/4': { bars: 2, r: [[0, 3], [3, 1], [4, 2], [6, 1], [7, 1], [8, 3], [11, 1], [12, 4]] },
  '3/4': { bars: 2, r: [[0, 2], [2, 1], [3, 1], [4, 1], [5, 1], [6, 3], [9, 1], [10, 2]] },
  '6/8': { bars: 2, r: [[0, 2], [2, 1], [3, 1], [4, 1], [5, 1], [6, 2], [8, 1], [9, 3]] },
  '5/8': { bars: 4, r: [[0, 3], [3, 2], [5, 3], [8, 1], [9, 1], [10, 3], [13, 2], [15, 5]] },
  '7/8': { bars: 4, r: [[0, 3], [3, 4], [7, 3], [10, 2], [12, 2], [14, 3], [17, 4], [21, 7]] },
};

/** Motif cells for episodes: relative scale-step contours (first note is the anchor). */
export const CELLS = [
  [0, 1, 2], [0, -1, -2], [0, 2, 1], [0, 1, -1], [0, -1, 1], [0, 2, 4], [0, 1, 2, 1],
  [0, -2, -1, 0], [0, 4, 3, 2], [0, 0, 1], [0, 3, 2, 1], [0, -1, -3, -2],
];

/** Lay an eight-note theme half onto bars of the metre. Returns bars[] of notes. */
export function layTheme(degrees, meterId, transpose = 0) {
  const meter = meterOf(meterId);
  const tr = THEME_RHYTHM[meter.id] || THEME_RHYTHM['4/4'];
  const bars = [];
  for (let b = 0; b < tr.bars; b++) bars.push([]);
  for (let i = 0; i < tr.r.length && i < degrees.length; i++) {
    const [pos, dur] = tr.r[i];
    const b = Math.min(tr.bars - 1, Math.floor(pos / meter.len));
    const p = pos - b * meter.len;
    bars[b].push({ pos: p, dur: Math.min(dur, meter.len - p), deg: degrees[i] + transpose, accent: meter.starts.includes(p) });
  }
  return bars;
}

/**
 * A one-bar rhythm built from the metre's groups.
 * density 0..1: 0 = one note per bar or two groups, 1 = running eighths. restChance: probability a group is silent.
 * Returns [[pos, dur], …] (ascending, non-overlapping, inside the bar).
 */
export function rhythmForBar(meterId, density, rng, restChance = 0) {
  const meter = meterOf(meterId);
  const out = [];
  let i = 0;
  while (i < meter.groups.length) {
    const g = meter.groups[i], pos = meter.starts[i];
    const r = rng.next();
    if (i > 0 && rng.next() < restChance) { i++; continue; }
    if (density < 0.35 && i + 1 < meter.groups.length && r < 0.75 - density) {
      out.push([pos, g + meter.groups[i + 1]]); i += 2; continue; // tie two groups: a broad note
    }
    if (r < density * 0.9) {
      if (g === 3) {
        const k = rng.next();
        if (k < 0.4) { out.push([pos, 2], [pos + 2, 1]); } else if (k < 0.75) { out.push([pos, 1], [pos + 1, 1], [pos + 2, 1]); } else { out.push([pos, 1], [pos + 1, 2]); }
      } else { out.push([pos, 1], [pos + 1, 1]); }
    } else { out.push([pos, g]); }
    i++;
  }
  if (!out.length) out.push([0, meter.len]);
  return out;
}

/**
 * Enforce the singing rules on a planned phrase, in place:
 *  1. long notes on strong pulses become chord tones of their bar's chord (nearest, preferring to fall);
 *  2. no leap larger than a sixth; a leap of a fourth or more is answered by a step back the other way;
 *  3. the whole line stays inside [lo, hi] (folded by octaves, keeping the contour);
 *  4. no more than three repeated pitches in a row.
 * `locked` notes (theme statements) are only range-checked.
 */
export function applyVoiceLeading(bars, roots, lo, hi, locked = false) {
  const flat = [];
  for (let b = 0; b < bars.length; b++) for (const n of bars[b]) flat.push({ n, b });
  if (!locked) {
    for (const { n, b } of flat) if (n.accent && n.dur >= 2) n.deg = nearestChordDegree(n.deg, roots[b] || 0);
    let repeats = 0;
    for (let i = 1; i < flat.length; i++) {
      const prev = flat[i - 1].n, cur = flat[i].n;
      let d = cur.deg - prev.deg;
      if (Math.abs(d) > 5) { cur.deg -= Math.sign(d) * 7; d = cur.deg - prev.deg; }
      if (i >= 2) {
        const before = flat[i - 2].n, leap = prev.deg - before.deg;
        if (Math.abs(leap) >= 3 && !(cur.accent && cur.dur >= 2)) cur.deg = prev.deg - Math.sign(leap);
      }
      repeats = cur.deg === prev.deg ? repeats + 1 : 0;
      if (repeats >= 3) { cur.deg += flat[i].b % 2 ? -1 : 1; repeats = 0; }
    }
  }
  // range: fold everything from the first offender onward so contours are preserved
  let shift = 0;
  for (const { n } of flat) {
    n.deg += shift;
    while (n.deg > hi) { n.deg -= 7; shift -= 7; }
    while (n.deg < lo) { n.deg += 7; shift += 7; }
  }
  return bars;
}

/**
 * Plan a four-bar phrase of melody.
 * @param {object} o
 * @param {'theme'|'theme2'|'episode'|'echo'|'lament'|'rest'} o.kind
 * @param {string} o.meter  metre id
 * @param {number[]} o.roots  chord root per bar (length = bars)
 * @param {boolean} o.closed  cadence on the tonic
 * @param {number} o.density  0..1 rhythmic activity for generated material
 * @param {number} o.restChance 0..1 sparseness (silent groups)
 * @param {number} o.last  the last melody degree sounded (for a smooth join)
 * @param {number} o.half  for the 4-bar metres (5/8, 7/8): which theme half this phrase carries (0 call, 1 answer)
 * @param {{next:()=>number}} o.rng
 * @returns {Array<Array<{pos:number,dur:number,deg:number,accent:boolean}>>} bars
 */
export function planPhrase(o) {
  const meter = meterOf(o.meter);
  const nBars = o.roots.length;
  const rng = o.rng;
  const lo = o.lo ?? -3, hi = o.hi ?? 9;
  let bars = [];
  const pad = (bs) => { while (bs.length < nBars) bs.push([]); return bs.slice(0, nBars); };
  const tr = THEME_RHYTHM[meter.id] || THEME_RHYTHM['4/4'];

  if (o.kind === 'rest') return pad([]);

  if (o.kind === 'theme' || o.kind === 'theme2') {
    const first = o.kind === 'theme' ? THEME.call : THEME.ascent;
    const second = o.kind === 'theme' ? (o.closed ? THEME.answer : THEME.answerOpen) : THEME.descent;
    if (tr.bars >= nBars) bars = layTheme(o.half ? second : first, meter.id);
    else bars = layTheme(first, meter.id).concat(layTheme(second, meter.id));
    return applyVoiceLeading(pad(bars), o.roots, lo, hi, true);
  }

  if (o.kind === 'echo') {
    // Only the head of the theme (the rising fifth), then silence: for sparse palettes and night.
    const head = layTheme(o.half ? [4, 5, 4, 2, 1, 0, 0, 0] : THEME.call, meter.id);
    const keep = o.half ? 6 : 3;
    let count = 0;
    for (const bar of head) { const kept = []; for (const n of bar) { if (count < keep) kept.push(n); count++; } bars.push(kept); }
    const lastBar = bars.filter((b) => b.length).pop();
    if (lastBar) { const n = lastBar[lastBar.length - 1]; n.dur = Math.max(n.dur, Math.min(meter.len - n.pos, 4)); }
    return applyVoiceLeading(pad(bars), o.roots, lo, hi, true);
  }

  if (o.kind === 'lament') {
    // The lament tetrachord: a slow stepwise descent from the tonic to the fifth below, sighing in pairs.
    const start = o.half ? 4 : 7;
    const line = [start, start - 1, start - 2, start - 3, start - 2, start - 3, start - 4, o.closed ? (start === 7 ? 0 : start - 4) : start - 3];
    let k = 0;
    for (let b = 0; b < nBars; b++) {
      const bar = [];
      if (meter.groups.length >= 4) {
        bar.push({ pos: 0, dur: meter.groups[0] + meter.groups[1], deg: line[k++ % 8], accent: true });
        bar.push({ pos: meter.starts[2], dur: meter.len - meter.starts[2], deg: line[k++ % 8], accent: true });
      } else {
        const split = meter.starts[1] ?? meter.len;
        bar.push({ pos: 0, dur: split, deg: line[k++ % 8], accent: true });
        if (split < meter.len) bar.push({ pos: split, dur: meter.len - split, deg: line[k++ % 8], accent: true });
      }
      bars.push(bar);
    }
    return applyVoiceLeading(bars, o.roots, lo, hi, true);
  }

  // episode: a cell sequenced through the bars, then a cadence
  const cell = CELLS[Math.floor(rng.next() * CELLS.length) % CELLS.length];
  const seqStep = rng.next() < 0.6 ? -1 : 1;
  let anchor = nearestChordDegree(clamp((o.last ?? 2) + (rng.next() < 0.5 ? 1 : -1), 0, 6), o.roots[0] || 0);
  for (let b = 0; b < nBars; b++) {
    const lastBar = b === nBars - 1;
    const bar = [];
    if (lastBar) {
      // cadence: step down (or up from the leading tone below) onto the goal, and hold it
      const goal = o.closed ? (anchor > 4 ? 7 : 0) : (rng.next() < 0.6 ? 4 : 1);
      const g0 = meter.groups[0];
      const from = rng.next() < 0.7 ? [goal + 2, goal + 1] : [goal - 2, goal - 1];
      if (g0 === 3) { bar.push({ pos: 0, dur: 2, deg: from[0], accent: true }, { pos: 2, dur: 1, deg: from[1], accent: false }); }
      else { bar.push({ pos: 0, dur: 1, deg: from[0], accent: true }, { pos: 1, dur: 1, deg: from[1], accent: false }); }
      bar.push({ pos: g0, dur: meter.len - g0, deg: goal, accent: true, cadence: true });
    } else {
      const rh = rhythmForBar(meter.id, o.density ?? 0.5, rng, o.restChance ?? 0);
      const invert = b === 2 && rng.next() < 0.4;
      for (let i = 0; i < rh.length; i++) {
        const step = cell[i % cell.length] + Math.floor(i / cell.length);
        bar.push({ pos: rh[i][0], dur: rh[i][1], deg: anchor + (invert ? -step : step), accent: meter.starts.includes(rh[i][0]) });
      }
      anchor = nearestChordDegree(anchor + seqStep, o.roots[b + 1] ?? 0);
    }
    bars.push(bar);
  }
  // the cadence goal must survive voice leading untouched
  applyVoiceLeading(bars, o.roots, lo, hi, false);
  const cad = bars[nBars - 1].find((n) => n.cadence);
  if (cad && o.closed) cad.deg = Math.round(cad.deg / 7) * 7;
  return bars;
}
