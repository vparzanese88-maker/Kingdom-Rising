// MUSIC THEORY — pure functions (no WebAudio, no DOM, no Math.random): the ancient-Greek-flavoured modal vocabulary
// of the score. Everything the composer needs to stay "in the mode": scales, metres, chords, modal progressions,
// cadences and voice leading. Runs in node for tests.
//
// Conventions
//   midi      MIDI note number (69 = A4 = 440 Hz); may be fractional
//   degree    0-based scale step relative to the tonic, any integer (7 steps per octave; −1 is the step below the tonic)
//   eighth    the time unit of the sequencer: bars are measured in eighth notes

/** The five modes of the score (semitone offsets of the seven degrees). */
export const MODES = {
  dorian: [0, 2, 3, 5, 7, 9, 10],      // noble, grave — the "manly" harmonia; raised 6th
  phrygian: [0, 1, 3, 5, 7, 8, 10],    // dark, ecstatic; the lowered 2nd is its sting
  lydian: [0, 2, 4, 6, 7, 9, 11],      // radiant, floating; the raised 4th
  mixolydian: [0, 2, 4, 5, 7, 9, 10],  // bright but un-resolved; the lowered 7th
  aeolian: [0, 2, 3, 5, 7, 8, 10],     // lamenting natural minor
};
export const MODE_IDS = Object.keys(MODES);

export const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mod = (n, m) => ((n % m) + m) % m;

/** MIDI pitch of a scale degree (any integer) above/below `tonic` in `mode`. */
export function degreeToMidi(tonic, mode, degree) {
  const sc = MODES[mode] || MODES.dorian;
  const d = Math.round(degree);
  const oct = Math.floor(d / 7);
  return tonic + oct * 12 + sc[mod(d, 7)];
}

/** Nearest scale degree to a MIDI pitch (ties resolve downward). */
export function midiToDegree(tonic, mode, midi) {
  const sc = MODES[mode] || MODES.dorian;
  const rel = midi - tonic;
  const oct = Math.floor(rel / 12);
  const pc = rel - oct * 12;
  let best = 0, bd = 99;
  for (let i = 0; i < 7; i++) { const d = Math.abs(sc[i] - pc); if (d < bd) { bd = d; best = i; } }
  if (12 - pc < bd) return (oct + 1) * 7; // closer to the next tonic
  return oct * 7 + best;
}

/** Is this MIDI pitch a member of the mode on `tonic`? */
export function inScale(tonic, mode, midi) {
  const sc = MODES[mode] || MODES.dorian;
  return sc.includes(mod(Math.round(midi) - tonic, 12));
}

/** Move a pitch by octaves until the tonic it belongs to lies in [lo, lo+12). Used to seat a part in an instrument's register. */
export function seatTonic(tonic, lo) {
  let t = tonic;
  while (t < lo) t += 12;
  while (t >= lo + 12) t -= 12;
  return t;
}

// ── Metres ───────────────────────────────────────────────────────────────────────────────────────────────
// A metre is a list of GROUPS of eighth notes; group starts are the strong pulses. 5/8 and 7/8 are the limping
// dance metres of the Aegean (3+2 and the kalamatianós 3+2+2). `tempo` scales the palette's quarter-note bpm so
// short asymmetric bars feel like dances and broad metres like processions.
const M = (id, groups, tempo) => {
  const starts = []; let n = 0;
  for (const g of groups) { starts.push(n); n += g; }
  return { id, groups, starts, len: n, tempo };
};
export const METERS = {
  '4/4': M('4/4', [2, 2, 2, 2], 1),
  '3/4': M('3/4', [2, 2, 2], 1),
  '6/8': M('6/8', [3, 3], 1.12),
  '5/8': M('5/8', [3, 2], 1.3),
  '7/8': M('7/8', [3, 2, 2], 1.3),
};
export const meterOf = (id) => METERS[id] || METERS['4/4'];

// ── Chords ───────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Scale degrees of a chord built on `root` (a degree).
 * kind: 'open' root+fifth (archaic, no third) · 'triad' · 'seventh' · 'add9' (triad + the degree above the root, an octave up)
 */
export function chordDegrees(root, kind = 'triad') {
  switch (kind) {
    case 'open': return [root, root + 4];
    case 'seventh': return [root, root + 2, root + 4, root + 6];
    case 'add9': return [root, root + 2, root + 4, root + 8];
    default: return [root, root + 2, root + 4];
  }
}
/** Pitch classes (0..11, absolute) of a chord. */
export function chordPitchClasses(tonic, mode, root, kind = 'triad') {
  const out = [];
  for (const d of chordDegrees(root, kind)) { const pc = mod(degreeToMidi(tonic, mode, d), 12); if (!out.includes(pc)) out.push(pc); }
  return out;
}

// ── Modal progressions ──────────────────────────────────────────────────────────────────────────────────
// Four-bar root movements (0-based scale degrees) that state each mode's characteristic colour and never touch its
// diminished triad. `open` phrases end away from the tonic (a question); `closed` phrases cadence on it (an answer).
export const PROGRESSIONS = {
  dorian: { open: [[0, 3, 0, 6], [0, 6, 3, 4], [0, 2, 3, 6]], closed: [[0, 3, 6, 0], [0, 6, 3, 0], [2, 3, 6, 0]] },
  phrygian: { open: [[0, 1, 0, 1], [0, 6, 0, 1], [0, 3, 2, 1]], closed: [[0, 1, 6, 0], [0, 3, 1, 0], [0, 2, 1, 0]] },
  lydian: { open: [[0, 1, 0, 4], [0, 5, 1, 1], [0, 1, 5, 4]], closed: [[0, 1, 4, 0], [0, 5, 1, 0], [0, 6, 1, 0]] },
  mixolydian: { open: [[0, 6, 0, 3], [0, 3, 6, 6], [0, 4, 3, 6]], closed: [[0, 6, 3, 0], [0, 3, 6, 0], [0, 4, 6, 0]] },
  aeolian: { open: [[0, 5, 6, 4], [0, 3, 0, 6], [0, 5, 2, 6]], closed: [[0, 5, 6, 0], [0, 3, 6, 0], [0, 2, 6, 0]] },
};
/** The degree whose triad is diminished in each mode (avoided as a chord root). */
export const DIMINISHED = { dorian: 5, phrygian: 4, lydian: 3, mixolydian: 2, aeolian: 1 };

/**
 * A four-bar progression of chord roots.
 * @param {string} mode
 * @param {boolean} closed  cadence on the tonic in the last bar
 * @param {{next:()=>number}} rng
 * @param {'modal'|'drone'|'pendulum'} [style]  drone: tonic throughout (archaic); pendulum: tonic ↔ colour chord
 */
export function progression(mode, closed, rng, style = 'modal') {
  const table = PROGRESSIONS[mode] || PROGRESSIONS.dorian;
  if (style === 'drone') return [0, 0, 0, 0];
  const list = closed ? table.closed : table.open;
  const p = list[Math.floor(rng.next() * list.length) % list.length];
  if (style === 'pendulum') { const c = p[1] || table.open[0][1]; return closed ? [0, c, c, 0] : [0, c, 0, c]; }
  return p.slice();
}

// ── Voice leading ───────────────────────────────────────────────────────────────────────────────────────
/**
 * Voice a chord for `n` voices inside [lo, hi], moving each voice of the previous voicing as little as possible
 * (common tones are held, the rest step to the nearest chord tone), covering every chord tone when n allows it,
 * and never crossing voices. With no previous voicing, a balanced close-to-open spread from the bottom is built.
 * @param {number[]|null} prev   previous voicing (ascending MIDI) or null
 * @param {number[]} pcs         chord pitch classes; pcs[0] is the root
 * @returns {number[]} ascending MIDI pitches, length n
 */
export function voiceLead(prev, pcs, lo, hi, n) {
  if (!pcs || !pcs.length || n < 1) return [];
  const isTone = (p) => pcs.includes(mod(p, 12));
  const nextToneAbove = (p) => { let q = p + 1, k = 0; while (!isTone(q) && k++ < 12) q++; return q; };
  // a fresh voicing: root at the bottom, open spacing when there is room, close position otherwise
  const fresh = () => {
    let p = lo;
    while (mod(p, 12) !== pcs[0]) p++;
    const open = [p];
    for (let i = 1; i < n; i++) open.push(nextToneAbove(n <= 3 ? nextToneAbove(open[i - 1]) : open[i - 1]));
    if (open[n - 1] <= hi) return open;
    const close = [p];
    for (let i = 1; i < n; i++) close.push(nextToneAbove(close[i - 1]));
    return close;
  };
  if (!prev || prev.length !== n) return fresh();
  // candidates for each voice: every chord tone within a fifth of where it was (in range)
  const cands = prev.map((p) => {
    const c = [];
    for (let q = Math.max(lo, p - 7); q <= Math.min(hi, p + 7); q++) if (isTone(q)) c.push(q);
    return c;
  });
  if (cands.some((c) => !c.length)) return fresh();
  // exhaustive search (≤ a few hundred combinations): least total motion, strictly ascending, every chord tone sounding
  const need = Math.min(n, pcs.length);
  let best = null, bestCost = Infinity;
  const cur = new Array(n);
  const search = (i, cost) => {
    if (cost >= bestCost) return;
    if (i === n) {
      let covered = 0;
      for (const pc of pcs) if (cur.some((p) => mod(p, 12) === pc)) covered++;
      if (covered < need) return;
      best = cur.slice(); bestCost = cost;
      return;
    }
    for (const q of cands[i]) {
      if (i > 0 && q <= cur[i - 1]) continue;
      cur[i] = q;
      search(i + 1, cost + Math.abs(q - prev[i]));
    }
  };
  search(0, 0);
  return best || fresh();
}

/** Sum of absolute semitone motion between two voicings of equal length. */
export function voicingMotion(a, b) {
  let s = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) s += Math.abs(a[i] - b[i]);
  return s;
}

/** Nearest chord-tone DEGREE to `deg` for the triad on `root` (ties resolve downward: melodies like to fall). */
export function nearestChordDegree(deg, root, kind = 'triad') {
  const tones = chordDegrees(root, kind).map((d) => mod(d, 7));
  let best = deg, bd = 99;
  for (let k = -3; k <= 3; k++) {
    const c = deg + k;
    if (!tones.includes(mod(c, 7))) continue;
    const d = Math.abs(k) + (k > 0 ? 0.1 : 0);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}
