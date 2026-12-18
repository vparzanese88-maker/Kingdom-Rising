// THE COMPOSER — pure sequencer: given a seed and a stream of score specs (palettes.js), it writes the score one bar
// at a time. `composer.nextBar(spec)` returns every note of that bar for every active role. Deterministic: the same
// seed and the same specs always give the same music. No WebAudio, no Math.random.
//
// Structure: four-bar PHRASES (question / answer cadences) grouped in a rotating FORM of theme statements, episodes
// spun from motif cells, and breathing interludes; harmony is a slow modal progression voiced with voice leading.
//
// Event: { role, inst, midi, t, dur, vel, pos, art?, vowel? }
//   t/dur seconds from the bar start (t may be slightly negative-free: always ≥ 0) · pos eighths (for tests) · vel 0..1
//   art: 'pizz' | 'stac' | 'swell' | 'stab' | 'roll' | 'dum' | 'tek' | 'soft'
import { RNG } from '../core/rng.js';
import { meterOf, degreeToMidi, chordDegrees, chordPitchClasses, progression, voiceLead, seatTonic, clamp } from './theory.js';
import { planPhrase } from './melody.js';

/** Where each melody-capable instrument likes its tonic (lowest MIDI of the octave window). */
export const REGISTER = {
  flute: 67, boneflute: 65, aulos: 60, strings: 62, horn: 50, brass: 46, cello: 43, lyre: 57, harp: 55, glass: 72, bell: 67, pizz: 48, trem: 60,
};
const SUSTAINED = { flute: 0.93, boneflute: 0.85, aulos: 0.9, strings: 1.04, horn: 0.97, brass: 0.9, cello: 1.03, trem: 1 };
const ARC = [0.86, 0.95, 1, 0.82];             // dynamic shape of a four-bar phrase
const MIN_LEVEL = 0.08;                         // roles quieter than this are not written at all

// Rotating forms: what the melody does phrase by phrase. [kind, closed, themeHalf]
const FORMS = {
  full: [['theme', false, 0], ['theme', true, 1], ['episode', false, 0], ['episode', true, 0], ['rest', false, 0], ['theme2', false, 0], ['theme2', true, 1], ['episode', true, 0]],
  sparse: [['echo', false, 0], ['rest', false, 0], ['episode', true, 0], ['echo', true, 1], ['rest', true, 0], ['episode', true, 0]],
  lament: [['lament', false, 0], ['lament', true, 1], ['echo', false, 0], ['lament', true, 1]],
  driving: [['theme', true, 0], ['episode', true, 0], ['theme', true, 1], ['episode', true, 0]],
};

export class Composer {
  /** @param {number} seed */
  constructor(seed = 1) {
    this.rng = new RNG((seed >>> 0) || 1);
    this.barCount = 0;       // bars written so far
    this.phraseCount = 0;    // phrases started so far
    this.phrase = null;      // the phrase in progress
    this.pb = 0;             // bar index inside the phrase
    this.meterId = null;     // metre of the current period (two phrases)
    this.voicing = null; this.choirVoicing = null; this.tremVoicing = null;
    this.lastMel = 2; this.lastCounter = 2; this.lastMelAtCounter = 2; this.formPos = 0;
    this.padHeld = false;    // the pad of the previous bar was written two bars long
  }

  _startPhrase(spec) {
    const rng = this.rng;
    const formList = FORMS[spec.form] || FORMS.full;
    // a change of scene/mood restarts the form so the new music opens with its theme
    if (!this.phrase || this.phrase.key !== spec.key) this.formPos = 0;
    const [kind, closed, half] = formList[this.formPos % formList.length];
    // metre: chosen per period (every two phrases); the palette's first metre is home
    if (this.formPos % 2 === 0 || !this.meterId || !spec.meters.includes(this.meterId)) {
      this.meterId = spec.meters.length > 1 && rng.next() < spec.alt ? spec.meters[1 + Math.floor(rng.next() * (spec.meters.length - 1))] : spec.meters[0];
    }
    const meter = meterOf(this.meterId);
    const roots = progression(spec.mode, closed, rng, spec.harmony);
    const mel = spec.roles.melody;
    const bars = planPhrase({
      kind, meter: meter.id, roots, closed, density: spec.melDensity, restChance: spec.restChance, last: this.lastMel, half, rng,
      lo: -3, hi: mel.inst === 'glass' || mel.inst === 'flute' ? 9 : 8,
    });
    this.phrase = { key: spec.key, kind, closed, meter, roots, bars, len: roots.length, tonic: spec.tonic, mode: spec.mode, chord: spec.chord, index: this.phraseCount };
    this.pb = 0; this.padHeld = false;
    this.formPos++; this.phraseCount++;
  }

  /**
   * Write the next bar.
   * @param {object} spec  from buildSpec()
   * @returns {{events:Array, duration:number, eighth:number, meter:string, mode:string, tonic:number, root:number, phraseBar:number,
   *            phraseStart:boolean, phraseKind:string, bar:number}}
   */
  nextBar(spec) {
    const changed = this.phrase && spec.key !== this.phrase.key;
    if (!this.phrase || this.pb >= this.phrase.len || (changed && (spec.urgent || this.pb % 2 === 0))) this._startPhrase(spec);
    const ph = this.phrase, b = this.pb, meter = ph.meter, rng = this.rng;
    const se = 30 / (clamp(spec.bpm, 30, 160) * meter.tempo); // seconds per eighth
    const E = meter.len, barDur = E * se;
    const root = ph.roots[b], nextRoot = b + 1 < ph.len ? ph.roots[b + 1] : null;
    const tonic = ph.tonic, mode = ph.mode;
    const dyn = spec.dyn * ARC[b % 4];
    const events = [];
    const R = spec.roles;
    const on = (r) => R[r] && R[r].level >= MIN_LEVEL;
    const jit = () => (rng.next() - 0.5) * 0.012;
    const ev = (role, inst, midi, pos, durE, vel, extra) => {
      const e = { role, inst, midi, pos, t: Math.max(0, pos * se + (pos > 0 ? jit() : 0)), dur: Math.max(0.03, durE * se), vel: clamp(vel * dyn * (0.94 + rng.next() * 0.12), 0.04, 1) };
      if (extra) Object.assign(e, extra);
      events.push(e);
      return e;
    };
    const pcs = chordPitchClasses(tonic, mode, root, ph.chord === 'open' ? 'open' : 'triad');
    const fullPcs = chordPitchClasses(tonic, mode, root, ph.chord === 'add9' ? 'add9' : 'triad');
    const rootMidi = (lo) => seatTonic(degreeToMidi(tonic, mode, root), lo);
    const fifthOf = (m) => m + (degreeToMidi(tonic, mode, root + 4) - degreeToMidi(tonic, mode, root));
    const thirdOf = (m) => m + (degreeToMidi(tonic, mode, root + 2) - degreeToMidi(tonic, mode, root));

    // ── drone: tonic and fifth, renewed every two bars with an overlap so it never breathes audibly ──
    if (on('drone') && b % 2 === 0) {
      const t0 = seatTonic(tonic, 36);
      const span = Math.min(2, ph.len - b) * E + 1;
      ev('drone', R.drone.inst || 'strings', t0, 0, span, 0.5, { art: 'soft' });
      ev('drone', R.drone.inst || 'strings', t0 + 7, 0, span, 0.4, { art: 'soft' });
    }

    // ── pad: the voice-led chord; held across the bar line when the harmony does not move ──
    if (on('pad')) {
      if (this.padHeld) this.padHeld = false;
      else {
        const n = spec.dyn > 0.85 ? 4 : 3;
        const v = voiceLead(this.voicing && this.voicing.length === n ? this.voicing : null, ph.chord === 'open' ? pcs : fullPcs, 50, 74, n);
        this.voicing = v;
        const hold = nextRoot === root;
        this.padHeld = hold;
        for (let i = 0; i < v.length; i++) ev('pad', R.pad.inst || 'strings', v[i], 0, (hold ? 2 : 1) * E + 0.5, i === v.length - 1 ? 0.56 : 0.48, { art: 'soft' });
      }
    } else this.padHeld = false;

    // ── tremolo strings (storm, wrath, doom) ──
    if (on('trem')) {
      const v = voiceLead(this.tremVoicing, pcs.length > 2 ? pcs : fullPcs, 57, 81, 3);
      this.tremVoicing = v;
      for (const m of v) ev('trem', 'trem', m, 0, E + 0.25, 0.6);
    }

    // ── choir ──
    if (on('choir')) {
      const style = R.choir.style || 'hymn';
      if (style === 'ooh') {
        const m = rootMidi(41);
        ev('choir', 'choirM', m, 0, E + 0.5, 0.5, { vowel: 'ooh' }); ev('choir', 'choirM', fifthOf(m), 0, E + 0.5, 0.42, { vowel: 'ooh' });
      } else if (style === 'lift') {
        const v = voiceLead(this.choirVoicing && this.choirVoicing.length === 3 ? this.choirVoicing : null, fullPcs, 62, 81, 3);
        this.choirVoicing = v;
        for (const m of v) ev('choir', 'choirF', m, 0, E + 0.5, 0.6, { vowel: 'aah', art: 'swell' });
      } else if (style === 'high') {
        const m = rootMidi(67);
        ev('choir', 'choirF', m, 0, E + 0.5, 0.5, { vowel: 'aah' }); ev('choir', 'choirF', fifthOf(m), 0, E + 0.5, 0.46, { vowel: 'aah' });
        if (b % 2 === 0) ev('choir', 'choirF', seatTonic(degreeToMidi(tonic, mode, root + 1), 74), meter.starts[1] || 0, E - (meter.starts[1] || 0), 0.4, { vowel: 'aah' });
      } else {
        const v = voiceLead(this.choirVoicing && this.choirVoicing.length === 4 ? this.choirVoicing : null, fullPcs.length > 2 ? fullPcs : chordPitchClasses(tonic, mode, root, 'triad'), 46, 76, 4);
        this.choirVoicing = v;
        const vowel = style === 'cluster' ? 'ooh' : 'aah';
        for (let i = 0; i < v.length; i++) ev('choir', i < 2 ? 'choirM' : 'choirF', v[i], 0, E + 0.4, style === 'cluster' ? 0.75 : 0.55, { vowel });
        if (style === 'cluster') { // the Phrygian second grinding against the tonic
          ev('choir', 'choirM', seatTonic(degreeToMidi(tonic, mode, 1), 46), 0, E + 0.4, 0.6, { vowel });
          ev('choir', 'choirF', seatTonic(degreeToMidi(tonic, mode, 1), 62), 0, E + 0.4, 0.5, { vowel });
        }
      }
    }

    // ── melody ──
    const melNotes = ph.bars[b] || [];
    if (on('melody') && melNotes.length) {
      const inst = R.melody.inst || 'flute';
      const mt = seatTonic(tonic, REGISTER[inst] ?? 60);
      const leg = SUSTAINED[inst] || 1;
      for (const n of melNotes) {
        const vel = (n.accent ? 0.86 : 0.7) * (n.cadence ? 0.9 : 1);
        ev('melody', inst, degreeToMidi(mt, mode, n.deg), n.pos, n.dur * leg, vel);
        this.lastMel = n.deg;
      }
    } else if (melNotes.length) this.lastMel = melNotes[melNotes.length - 1].deg;

    // ── counter-melody: slow chord tones in contrary motion to the tune ──
    if (on('counter') && ph.kind !== 'rest') {
      const inst = R.counter.inst || 'cello';
      const ct = seatTonic(tonic, (REGISTER[inst] ?? 48) + (inst === 'strings' ? -7 : 0));
      const tones = chordDegrees(root, 'triad');
      const slots = [];
      for (let g = 0; g < meter.groups.length; g += 2) slots.push(g);
      for (let s = 0; s < slots.length; s++) {
        const g = slots[s], pos = meter.starts[g];
        const end = s + 1 < slots.length ? meter.starts[slots[s + 1]] : E;
        const mNow = melNotes.find((n) => n.pos >= pos) || melNotes[0];
        const dir = mNow ? Math.sign(mNow.deg - this.lastMelAtCounter) : 0;
        let best = this.lastCounter, bc = 99;
        for (const tn of tones) for (let o = -7; o <= 7; o += 7) {
          const d = tn + o; if (d < -4 || d > 6) continue;
          const move = d - this.lastCounter;
          const cost = Math.abs(move) + (dir !== 0 && Math.sign(move) === dir ? 1.5 : 0) + (move === 0 ? 0.6 : 0);
          if (cost < bc) { bc = cost; best = d; }
        }
        this.lastCounter = best; this.lastMelAtCounter = mNow ? mNow.deg : this.lastMelAtCounter;
        ev('counter', inst, degreeToMidi(ct, mode, best), pos, (end - pos) * (SUSTAINED[inst] || 1), 0.55);
      }
    }

    // ── bass ──
    if (on('bass')) {
      const style = R.bass.style || 'long', inst = R.bass.inst || 'strings';
      const m = rootMidi(inst === 'pizz' ? 36 : 34);
      if (style === 'pizz') {
        ev('bass', 'pizz', m, 0, 2, 0.8, { art: 'pizz' });
        const mid = meter.starts[Math.ceil(meter.groups.length / 2)] ?? 0;
        if (mid > 0) ev('bass', 'pizz', fifthOf(m), mid, 2, 0.62, { art: 'pizz' });
        if (R.bass.level > 0.55 && meter.groups.length > 2) ev('bass', 'pizz', m + 12, meter.starts[meter.groups.length - 1], 2, 0.5, { art: 'pizz' });
      } else if (style === 'walk') {
        const steps = [m, thirdOf(m), fifthOf(m), m + 12];
        for (let g = 0; g < meter.groups.length; g++) ev('bass', inst, steps[g % 4], meter.starts[g], meter.groups[g] * 0.8, g === 0 ? 0.8 : 0.62, { art: 'stac' });
      } else {
        ev('bass', inst, m, 0, E + 0.2, 0.66, { art: 'soft' });
      }
    }

    // ── plucked strings: lyre / kithara / harp figures ──
    if (on('pluck')) {
      const style = R.pluck.style || 'broken', inst = R.pluck.inst || 'lyre';
      const base = rootMidi(inst === 'harp' ? 48 : 55);
      const tones = [base, ph.chord === 'open' ? fifthOf(base) : thirdOf(base), fifthOf(base), base + 12];
      const ladder = []; // chord tones climbing three octaves
      for (let o = 0; o < 3; o++) { ladder.push(base + 12 * o, thirdOf(base) + 12 * o, fifthOf(base) + 12 * o); }
      if (ph.chord === 'open') for (let i = ladder.length - 2; i >= 1; i -= 3) ladder.splice(i, 1);
      if (style === 'ostinato') {
        for (let g = 0; g < meter.groups.length; g++) {
          const pat = meter.groups[g] === 3 ? [base, fifthOf(base), base + 12] : (g % 2 ? [fifthOf(base), base + 12] : [base, fifthOf(base)]);
          for (let k = 0; k < pat.length; k++) ev('pluck', inst, pat[k], meter.starts[g] + k, 2, k === 0 ? 0.8 : 0.56);
        }
      } else if (style === 'arp') {
        for (let k = 0; k < E; k++) { const up = k < E / 2 ? k : E - 1 - k; ev('pluck', inst, ladder[Math.min(ladder.length - 1, up + (b % 2))], k, 3, meter.starts.includes(k) ? 0.74 : 0.55); }
      } else if (style === 'arp16') {
        const n = E * 2;
        for (let k = 0; k < n; k++) { const up = k < n / 2 ? k : n - 1 - k; ev('pluck', inst, ladder[Math.min(ladder.length - 1, Math.floor(up * (ladder.length - 1) / (n / 2 - 1 || 1)))], k / 2, 2, k % 4 === 0 ? 0.7 : 0.5); }
      } else if (style === 'chords') {
        const hits = [0, meter.starts[Math.ceil(meter.groups.length / 2)] ?? 0];
        for (let h = 0; h < hits.length; h++) {
          if (h > 0 && hits[h] === 0) continue;
          const chordNotes = [base, fifthOf(base), base + 12, thirdOf(base) + 12];
          for (let k = 0; k < chordNotes.length; k++) { const e = ev('pluck', inst, chordNotes[k], hits[h], 4, h === 0 ? 0.72 : 0.55); e.t += k * 0.035; }
        }
      } else if (style === 'sparse') {
        ev('pluck', inst, base, 0, 4, 0.7);
        const mid = meter.starts[Math.ceil(meter.groups.length / 2)] ?? 0;
        if (mid > 0) ev('pluck', inst, fifthOf(base), mid, 4, 0.5);
      } else { // broken
        const order = [0, 2, 3, 2, 1, 2, 3, 2];
        for (let k = 0; k < E; k++) ev('pluck', inst, tones[order[k % order.length]], k, 2, meter.starts.includes(k) ? 0.74 : 0.52);
      }
    }

    // ── percussion ──
    if (on('perc')) {
      const style = R.perc.style || 'pulse', lv = R.perc.level;
      const timpT = seatTonic(tonic, 41), timpR = rootMidi(41);
      const last = meter.starts[meter.groups.length - 1];
      const roll = (from, to, v0, v1, midi) => { // timpani roll: 32nd-note strokes swelling from v0 to v1
        const n = Math.max(2, Math.round((to - from) * 4));
        for (let k = 0; k < n; k++) ev('perc', 'timp', midi, from + k / 4, 0.5, v0 + (v1 - v0) * (k / (n - 1)), { art: 'roll' });
      };
      if (style === 'pulse') {
        ev('perc', 'drum', 0, 0, 1, 0.75, { art: 'dum' });
        for (let g = 1; g < meter.groups.length; g++) if (rng.next() < 0.8) ev('perc', 'drum', 0, meter.starts[g], 1, 0.36, { art: g === meter.groups.length - 1 && b === 3 ? 'dum' : 'tek' });
      } else if (style === 'dance') {
        for (let g = 0; g < meter.groups.length; g++) {
          ev('perc', 'drum', 0, meter.starts[g], 1, g === 0 ? 0.8 : 0.58, { art: 'dum' });
          for (let k = 1; k < meter.groups[g]; k++) ev('perc', 'drum', 0, meter.starts[g] + k, 1, 0.34 + 0.1 * (k % 2), { art: 'tek' });
          if (g % 2 === 1 || meter.groups.length < 3) ev('perc', 'sistrum', 0, meter.starts[g] + (meter.groups[g] === 3 ? 2 : 1), 1, 0.4);
        }
      } else if (style === 'stately') {
        if (b % 2 === 0) ev('perc', 'timp', timpT, 0, 2, 0.55);
        if (b === ph.len - 1 && ph.closed) ev('perc', 'timp', timpT - 5, last, 2, 0.45);
      } else if (style === 'grand') {
        ev('perc', 'timp', timpR, 0, 2, 0.78);
        if (b % 2 === 1) { ev('perc', 'timp', timpR - 5 < 38 ? timpR + 7 : timpR - 5, last, 1, 0.6); if (meter.groups[meter.groups.length - 1] > 1) ev('perc', 'timp', timpR - 5 < 38 ? timpR + 7 : timpR - 5, last + 1, 1, 0.66); }
        if (b === 0) ev('perc', 'cym', 0, 0, 4, ph.closed ? 0.6 : 0.45);
        for (let g = 1; g < meter.groups.length; g++) ev('perc', 'drum', 0, meter.starts[g], 1, 0.42, { art: 'tek' });
      } else if (style === 'war') {
        for (let g = 0; g < meter.groups.length; g++) {
          ev('perc', 'bigdrum', 0, meter.starts[g], 1, g === 0 ? 0.9 : 0.62);
          for (let k = 0; k < meter.groups[g]; k++) ev('perc', 'drum', 0, meter.starts[g] + k, 1, (k === 0 ? 0.3 : 0.5) * (0.7 + 0.3 * lv), { art: k === 0 ? 'dum' : 'tek' });
        }
        if (b === ph.len - 1) roll(last, E, 0.35, 0.85, timpT);
        else if (b % 2 === 0) ev('perc', 'timp', timpT, 0, 2, 0.7);
      } else if (style === 'doom') {
        for (let g = 0; g < meter.groups.length; g++) ev('perc', 'bigdrum', 0, meter.starts[g], 1, g === 0 ? 1 : 0.85);
        ev('perc', 'bigdrum', 0, E - 1, 1, 0.7);
        ev('perc', 'timp', timpT, 0, 2, 0.9);
        if (b === ph.len - 1) roll(meter.starts[Math.max(0, meter.groups.length - 2)], E, 0.4, 0.95, timpT);
        if (b === 0) ev('perc', 'cym', 0, 0, 4, 0.7);
      } else if (style === 'storm') {
        ev('perc', 'bigdrum', 0, 0, 1, 0.55);
        if (b % 2 === 1) roll(meter.starts[1] || 0, E, 0.25, 0.75, timpT);
        else ev('perc', 'timp', timpT, 0, 2, 0.6);
      }
    }

    // ── brass ──
    if (on('brass')) {
      const style = R.brass.style || 'swell';
      if (style === 'stab') {
        const m = rootMidi(38);
        let hits = b % 2 === 0 ? [0, 3, 6] : [0, 5];
        if (b === ph.len - 1) hits = [0, 2, 4, 6];
        hits = hits.filter((p) => p < E);
        for (const p of hits) for (const n of [m, fifthOf(m), m + 12]) ev('brass', 'brass', n, p, 0.9, p === 0 ? 0.95 : 0.8, { art: 'stab' });
      } else if (style === 'fanfare') {
        if (b % 2 === 0) {
          const m = rootMidi(55);
          const g0 = meter.groups[0];
          ev('brass', 'brass', m, 0, 0.8, 0.8, { art: 'stac' }); ev('brass', 'brass', fifthOf(m), g0 === 3 ? 2 : 1, 0.8, 0.8, { art: 'stac' });
          ev('brass', 'brass', m + 12, g0, Math.min(4, E - g0), 0.88); ev('brass', 'horn', fifthOf(m), g0, Math.min(4, E - g0), 0.7);
        } else {
          const m = rootMidi(48);
          ev('brass', 'horn', m, 0, E, 0.6, { art: 'swell' }); ev('brass', 'horn', fifthOf(m), 0, E, 0.55, { art: 'swell' });
        }
      } else if (style === 'low') {
        const m = rootMidi(36);
        ev('brass', 'brass', m, 0, E + 0.2, 0.7, { art: 'swell' }); ev('brass', 'brass', fifthOf(m), 0, E + 0.2, 0.6, { art: 'swell' });
      } else if (b % 2 === 1 || R.brass.level > 0.7) {
        const m = rootMidi(48);
        ev('brass', 'horn', m, 0, E, 0.6, { art: 'swell' }); ev('brass', 'horn', (b % 4 === 3 ? thirdOf(m) : fifthOf(m)), 0, E, 0.52, { art: 'swell' });
      }
    }

    // ── bells ──
    if (on('bells')) {
      const style = R.bells.style || 'chime', lv = R.bells.level;
      if (style === 'sparkle') {
        const n = Math.round(lv * 4 * (0.5 + rng.next()));
        const top = rootMidi(79), pool = [top, thirdOf(top), fifthOf(top), top + 12, fifthOf(top) - 12, seatTonic(degreeToMidi(tonic, mode, root + 1), 84)];
        for (let k = 0; k < n; k++) ev('bells', 'glass', pool[Math.floor(rng.next() * pool.length)], Math.floor(rng.next() * E * 2) / 2, 4, 0.4 + 0.3 * rng.next());
      } else if (style === 'toll') {
        if (b % 2 === 0) ev('bells', 'bell', seatTonic(tonic, 43), 0, 8, 0.8);
      } else {
        if (b === 0) ev('bells', 'bell', seatTonic(tonic, 67), 0, 8, 0.55);
        else if (b === 2 && rng.next() < 0.5) ev('bells', 'bell', seatTonic(tonic, 67) + 7, 0, 8, 0.4);
      }
    }

    const out = {
      events, duration: barDur, eighth: se, meter: meter.id, mode, tonic, root, phraseBar: b, phraseStart: b === 0, phraseKind: ph.kind, closed: ph.closed,
      bar: this.barCount,
    };
    this.pb++; this.barCount++;
    return out;
  }
}
