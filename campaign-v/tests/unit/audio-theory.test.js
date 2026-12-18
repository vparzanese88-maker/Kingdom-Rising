// Music theory and melody planning (pure parts of the score).
import test from 'node:test';
import assert from 'node:assert/strict';
import { RNG } from '../../src/core/rng.js';
import {
  MODES, MODE_IDS, METERS, meterOf, degreeToMidi, midiToDegree, midiToFreq, inScale, seatTonic, chordDegrees, chordPitchClasses,
  PROGRESSIONS, DIMINISHED, progression, voiceLead, voicingMotion, nearestChordDegree,
} from '../../src/audio/theory.js';
import { THEME, THEME_RHYTHM, CELLS, layTheme, rhythmForBar, planPhrase, applyVoiceLeading } from '../../src/audio/melody.js';

test('modes are seven-note scales with a perfect fifth, each with its characteristic degree', () => {
  assert.deepEqual(MODE_IDS.sort(), ['aeolian', 'dorian', 'lydian', 'mixolydian', 'phrygian']);
  for (const id of MODE_IDS) {
    const m = MODES[id];
    assert.equal(m.length, 7);
    assert.equal(m[0], 0);
    assert.equal(m[4], 7, `${id} has a perfect fifth`);
    for (let i = 1; i < 7; i++) assert.ok(m[i] > m[i - 1] && m[i] < 12);
  }
  assert.equal(MODES.dorian[5], 9);      // raised sixth
  assert.equal(MODES.phrygian[1], 1);    // lowered second
  assert.equal(MODES.lydian[3], 6);      // raised fourth
  assert.equal(MODES.mixolydian[6], 10); // lowered seventh
  assert.equal(MODES.aeolian[5], 8);
});

test('degree/midi conversion round-trips across octaves, including negative degrees', () => {
  for (const mode of MODE_IDS) {
    for (let d = -15; d <= 22; d++) {
      const midi = degreeToMidi(50, mode, d);
      assert.ok(inScale(50, mode, midi));
      assert.equal(midiToDegree(50, mode, midi), d, `${mode} degree ${d}`);
    }
    assert.equal(degreeToMidi(50, mode, 7), 62);
    assert.equal(degreeToMidi(50, mode, -7), 38);
  }
  assert.equal(degreeToMidi(50, 'phrygian', 1), 51);
  assert.equal(degreeToMidi(50, 'dorian', -1), 48);
});

test('frequency helpers', () => {
  assert.equal(midiToFreq(69), 440);
  assert.ok(Math.abs(midiToFreq(57) - 220) < 1e-9);
  assert.equal(seatTonic(50, 60), 62);
  assert.equal(seatTonic(50, 36), 38);
  assert.equal(seatTonic(55, 55), 55);
  for (let lo = 30; lo < 90; lo += 5) { const t = seatTonic(47, lo); assert.ok(t >= lo && t < lo + 12 && (t - 47) % 12 === 0); }
});

test('metres: groups add up and the asymmetric dances are present', () => {
  assert.deepEqual(METERS['5/8'].groups, [3, 2]);
  assert.deepEqual(METERS['7/8'].groups, [3, 2, 2]);
  for (const id of Object.keys(METERS)) {
    const m = METERS[id];
    assert.equal(m.len, m.groups.reduce((a, b) => a + b, 0));
    assert.equal(m.starts.length, m.groups.length);
    assert.equal(m.starts[0], 0);
    assert.ok(m.tempo > 0);
  }
  assert.equal(meterOf('nonsense').id, '4/4');
});

test('chords and modal progressions avoid the diminished triad and cadence correctly', () => {
  assert.deepEqual(chordDegrees(0), [0, 2, 4]);
  assert.deepEqual(chordDegrees(3, 'open'), [3, 7]);
  assert.deepEqual(chordPitchClasses(50, 'dorian', 0), [2, 5, 9]);          // D F A
  assert.deepEqual(chordPitchClasses(50, 'dorian', 3), [7, 11, 2]);         // G B D: the Dorian IV is major
  assert.deepEqual(chordPitchClasses(52, 'phrygian', 1), [5, 9, 0]);        // F A C: the Phrygian bII
  const rng = new RNG(5);
  for (const mode of MODE_IDS) {
    for (const kind of ['open', 'closed']) for (const p of PROGRESSIONS[mode][kind]) {
      assert.equal(p.length, 4);
      assert.ok(!p.includes(DIMINISHED[mode]), `${mode} ${kind} uses its diminished triad`);
      if (kind === 'closed') assert.equal(p[3], 0); else assert.notEqual(p[3], 0);
    }
    for (let i = 0; i < 20; i++) {
      assert.equal(progression(mode, true, rng)[3], 0);
      assert.notEqual(progression(mode, false, rng)[3], 0);
      assert.deepEqual(progression(mode, false, rng, 'drone'), [0, 0, 0, 0]);
      const pend = progression(mode, true, rng, 'pendulum');
      assert.equal(pend[0], 0); assert.equal(pend[3], 0);
    }
  }
});

test('voice leading: complete chords, in range, no crossing, and small motion between chords', () => {
  const rng = new RNG(9);
  for (const mode of MODE_IDS) {
    for (const n of [3, 4]) {
      let prev = null, worst = 0;
      for (let step = 0; step < 60; step++) {
        const root = [0, 3, 6, 2, 5, 4, 1].filter((r) => r !== DIMINISHED[mode])[Math.floor(rng.next() * 6)];
        const pcs = chordPitchClasses(50, mode, root);
        const v = voiceLead(prev, pcs, 50, 74, n);
        assert.equal(v.length, n);
        for (let i = 0; i < n; i++) {
          assert.ok(pcs.includes(((v[i] % 12) + 12) % 12), 'only chord tones');
          assert.ok(v[i] >= 38 && v[i] <= 86, `voice in range: ${v[i]}`);
          if (i) assert.ok(v[i] > v[i - 1], 'no crossing / unison');
        }
        for (const pc of pcs) assert.ok(v.some((p) => ((p % 12) + 12) % 12 === pc), 'every chord tone present');
        if (prev) worst = Math.max(worst, voicingMotion(prev, v));
        prev = v;
      }
      assert.ok(worst <= 7 * n, `smooth voice leading (worst total motion ${worst} semitones for ${n} voices)`);
    }
  }
});

test('nearestChordDegree snaps to a chord tone within a third', () => {
  for (let root = 0; root < 7; root++) for (let d = -7; d < 14; d++) {
    const c = nearestChordDegree(d, root);
    assert.ok(Math.abs(c - d) <= 1, 'triads are never more than a step away');
    assert.ok([0, 2, 4].includes((((c - root) % 7) + 7) % 7));
  }
});

test("the god's theme: the same eight notes are laid out in every metre", () => {
  assert.equal(THEME.call.length, 8); assert.equal(THEME.answer.length, 8);
  assert.equal(THEME.call[0], 0); assert.equal(THEME.call[1], 4);            // the rising fifth
  assert.equal(THEME.answer[THEME.answer.length - 1], 0);                    // the answer comes home
  for (const id of Object.keys(METERS)) {
    const m = METERS[id], tr = THEME_RHYTHM[id];
    assert.ok(tr, `theme rhythm for ${id}`);
    assert.equal(tr.r.length, 8);
    const bars = layTheme(THEME.call, id);
    assert.equal(bars.length, tr.bars);
    assert.deepEqual(bars.flat().map((n) => n.deg), THEME.call);
    for (const bar of bars) {
      let end = 0;
      for (const n of bar) { assert.ok(n.pos >= end - 1e-9, 'notes do not overlap'); assert.ok(n.dur > 0 && n.pos + n.dur <= m.len + 1e-9, 'notes stay inside the bar'); end = n.pos + n.dur; }
    }
    assert.ok(bars[0][0].dur > bars[0][1].dur || id === '7/8', 'the call opens long–short');
  }
});

test('rhythmForBar fills bars without overlap; density controls activity', () => {
  const rng = new RNG(3);
  for (const id of Object.keys(METERS)) {
    const m = METERS[id];
    let sparse = 0, dense = 0;
    for (let i = 0; i < 200; i++) {
      for (const density of [0.1, 0.9]) {
        const r = rhythmForBar(id, density, rng, 0.1);
        let end = 0;
        assert.ok(r.length >= 1);
        for (const [pos, dur] of r) { assert.ok(pos >= end && dur >= 1 && pos + dur <= m.len); end = pos + dur; }
        if (density < 0.5) sparse += r.length; else dense += r.length;
      }
    }
    assert.ok(dense > sparse * 1.3, `${id}: dense rhythms have more notes (${dense} vs ${sparse})`);
  }
});

test('planPhrase: every kind yields well-formed bars; closed phrases end on the tonic; lines sing', () => {
  const rng = new RNG(21);
  for (const meter of Object.keys(METERS)) for (const mode of MODE_IDS) for (const kind of ['theme', 'theme2', 'episode', 'echo', 'lament', 'rest']) for (const closed of [true, false]) {
    const roots = progression(mode, closed, rng);
    const bars = planPhrase({ kind, meter, roots, closed, density: 0.55, restChance: 0.1, last: 2, half: 0, rng, lo: -3, hi: 8 });
    assert.equal(bars.length, 4);
    const flat = bars.flat();
    if (kind === 'rest') { assert.equal(flat.length, 0); continue; }
    assert.ok(flat.length >= 2, `${kind} has notes`);
    const m = METERS[meter];
    for (const bar of bars) { let end = 0; for (const n of bar) { assert.ok(Number.isInteger(n.deg)); assert.ok(n.pos >= end - 1e-9 && n.pos + n.dur <= m.len + 1e-9); end = n.pos + n.dur; } }
    for (const n of flat) assert.ok(n.deg >= -3 - 7 && n.deg <= 8 + 7, `range ${n.deg}`);
    if (kind === 'episode') {
      for (const n of flat) assert.ok(n.deg >= -3 && n.deg <= 8, `episode range ${n.deg}`);
      let leaps = 0;
      for (let i = 1; i < flat.length; i++) { const d = Math.abs(flat[i].deg - flat[i - 1].deg); assert.ok(d <= 7, 'no leap beyond an octave'); if (d > 2) leaps++; }
      assert.ok(leaps <= flat.length * 0.5, 'mostly stepwise');
      const last = flat[flat.length - 1];
      if (closed) assert.equal(((last.deg % 7) + 7) % 7, 0, 'closed episode cadences on the tonic');
      assert.ok(last.dur >= 2, 'cadence note is held');
    }
  }
  // 2-bar metres carry the whole theme in one phrase and end it on the tonic
  const whole = planPhrase({ kind: 'theme', meter: '4/4', roots: [0, 3, 6, 0], closed: true, last: 0, half: 0, rng });
  assert.deepEqual(whole.flat().map((n) => n.deg), THEME.call.concat(THEME.answer));
});

test('applyVoiceLeading folds out-of-range lines by octaves and tames leaps', () => {
  const bars = [[{ pos: 0, dur: 2, deg: 0, accent: true }, { pos: 2, dur: 1, deg: 9, accent: false }, { pos: 3, dur: 1, deg: 16, accent: false }, { pos: 4, dur: 2, deg: 15, accent: true }]];
  applyVoiceLeading(bars, [0], -3, 8, false);
  const degs = bars[0].map((n) => n.deg);
  for (const d of degs) assert.ok(d >= -3 && d <= 8);
  for (let i = 1; i < degs.length; i++) assert.ok(Math.abs(degs[i] - degs[i - 1]) <= 7);
  assert.ok(CELLS.every((c) => c[0] === 0 && c.length >= 3));
});
