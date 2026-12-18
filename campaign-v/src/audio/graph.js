// THE AUDIO GRAPH — everything shared between the music, ambience and SFX engines for one (realtime or offline)
// AudioContext: buses, the master chain, the two convolution reverbs and the generated wave material.
//
//   music ─┐                         ┌─ hall reverb (stone hall: the orchestra's room) → music
//   world ─┤→ sum → trim → comp → soft clip → master volume → destination
//   ui ────┤                         └─ sky reverb (open air: thunder, roars, horns)   → world
//   amb ───┘
// `world` and `ui` both sit under the SFX volume; ambience and music have their own. Nothing can exceed ±0.98 at the
// output: the compressor glues, the soft clipper is the brick wall.
import { RNG } from '../core/rng.js';
import { whiteNoise, pinkNoise, brownNoise, makeLoop, karplusStrong, additiveTone, PARTIALS, metalNoise, crackle, impulseResponse, harmonicTable } from './wavegen.js';
import { softClipCurve, dbToGain } from './mixmath.js';
import { midiToFreq } from './theory.js';

const GEN_SR = 24000; // sample rate of the generated instrument buffers (plucks, bells): plenty for their spectra, a quarter of the memory

export class AudioGraph {
  /** @param {BaseAudioContext} ctx */
  constructor(ctx) {
    this.ctx = ctx;
    this.sr = ctx.sampleRate;
    this.rng = new RNG(0x0a1d5eed);
    const g = (v) => { const n = ctx.createGain(); n.gain.value = v; return n; };

    // ── master chain ──
    this.sum = g(1);
    this.trim = g(dbToGain(-4.5));               // compensates the compressor's automatic make-up gain
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -17; this.comp.knee.value = 14; this.comp.ratio.value = 2.6;
    this.comp.attack.value = 0.012; this.comp.release.value = 0.3;
    this.clip = ctx.createWaveShaper();
    this.clip.curve = softClipCurve(2049, 0.72, 0.98);
    this.master = g(1);
    this.sum.connect(this.trim); this.trim.connect(this.comp); this.comp.connect(this.clip); this.clip.connect(this.master); this.master.connect(ctx.destination);

    // ── buses ──
    this.musicVol = g(1); this.musicVol.connect(this.sum);
    this.musicDuck = g(1); this.musicDuck.connect(this.musicVol);   // pause ducking
    this.music = g(1); this.music.connect(this.musicDuck);          // the score
    this.sfxVol = g(1); this.sfxVol.connect(this.sum);
    this.world = g(1); this.world.connect(this.sfxVol);             // positional world sounds
    this.ui = g(1); this.ui.connect(this.sfxVol);                   // interface sounds
    this.ambVol = g(1); this.ambVol.connect(this.sum);
    this.ambience = g(1); this.ambience.connect(this.ambVol);

    // ── reverbs (impulse responses are generated, never loaded) ──
    this.hallIn = g(1); this.hall = ctx.createConvolver(); this.hallOut = g(0.9);
    // Lengths are cut where the tail has fallen ~48 dB (hall) and ~60 dB (open air), with a short fade: inaudible
    // under the score, and the convolution's cost grows with the length of the response.
    this.hall.buffer = this._ir({ seconds: 2.0, t60: 2.5, predelay: 0.018, damping: 0.55, early: 12, earlySpan: 0.09, diffuse: 0.55 });
    this.hallIn.connect(this.hall); this.hall.connect(this.hallOut); this.hallOut.connect(this.musicVol);
    this.skyIn = g(1); this.sky = ctx.createConvolver(); this.skyOut = g(0.8);
    this.sky.buffer = this._ir({ seconds: 1.5, t60: 1.5, predelay: 0.06, damping: 0.28, early: 5, earlySpan: 0.42, diffuse: 0.3 });
    this.skyIn.connect(this.sky); this.sky.connect(this.skyOut); this.skyOut.connect(this.sfxVol);

    // ── shared wave material ──
    const n = this.sr;
    this.noise = {
      white: this._buf(makeLoop(whiteNoise(Math.floor(n * 2.1), this.rng), n * 0.1)),
      pink: this._buf(makeLoop(pinkNoise(Math.floor(n * 3.2), this.rng), n * 0.2)),
      brown: this._buf(makeLoop(brownNoise(Math.floor(n * 3.2), this.rng), n * 0.2)),
    };
    this.metal = this._buf(metalNoise({ sr: GEN_SR, seconds: 1.5, rng: this.rng, count: 56, lo: 700, hi: 11000 }), GEN_SR);
    this.crackles = {
      sparse: this._buf(crackle({ sr: GEN_SR, seconds: 4, density: 9, rng: this.rng }), GEN_SR),
      dense: this._buf(crackle({ sr: GEN_SR, seconds: 3, density: 55, rng: this.rng }), GEN_SR),
    };
    this.waves = {};
    for (const kind of ['string', 'horn', 'brassy', 'flute', 'reed', 'voice']) {
      const amps = harmonicTable(kind, 32);
      const real = new Float32Array(amps.length + 1), imag = new Float32Array(amps.length + 1);
      for (let i = 0; i < amps.length; i++) imag[i + 1] = amps[i];
      this.waves[kind] = ctx.createPeriodicWave(real, imag);
    }
    this._plucks = new Map(); this._struck = new Map();
  }

  _buf(data, sr = this.sr) {
    const b = this.ctx.createBuffer(1, data.length, sr);
    b.copyToChannel(data, 0);
    return b;
  }
  _ir(o) {
    const [l, r] = impulseResponse({ sr: this.sr, rng: this.rng, ...o });
    const b = this.ctx.createBuffer(2, l.length, this.sr);
    b.copyToChannel(l, 0); b.copyToChannel(r, 1);
    return b;
  }

  /** A looping noise source (not started). color: 'white' | 'pink' | 'brown'. */
  noiseSource(color = 'white') {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise[color] || this.noise.white;
    s.loop = true;
    return s;
  }
  /** Random start offset inside a looping buffer so simultaneous noises are decorrelated. */
  noiseOffset(color = 'white') { return Math.random() * ((this.noise[color] || this.noise.white).duration - 0.05); }

  /**
   * Karplus-Strong string for a MIDI pitch. kind: 'lyre' (bright, short, plucked near the bridge) | 'harp' (round, long).
   * Returns {buffer, rate}: play with playbackRate = rate for exact tuning. Cached per pitch (bounded).
   */
  pluck(midi, kind = 'lyre') {
    const m = Math.round(midi), key = kind + m;
    let e = this._plucks.get(key);
    if (!e) {
      const freq = midiToFreq(m);
      const harp = kind === 'harp';
      const ks = karplusStrong({
        freq, sr: GEN_SR, seconds: harp ? 2.8 : 1.9, brightness: harp ? 0.42 : 0.78, pick: harp ? 0.33 : 0.13,
        t60: (harp ? 3.2 : 2.0) * Math.min(1.3, Math.pow(220 / freq, 0.25)), rng: this.rng,
      });
      e = { buffer: this._buf(ks.data, GEN_SR), rate: freq / ks.baseFreq };
      this._plucks.set(key, e);
      if (this._plucks.size > 80) this._plucks.delete(this._plucks.keys().next().value);
    }
    return e;
  }

  /** Additive struck metal for a MIDI pitch. kind: bell | glass | chime | gong | anvil. Cached per pitch (bounded). */
  struck(midi, kind = 'bell') {
    const m = Math.round(midi), key = kind + m;
    let b = this._struck.get(key);
    if (!b) {
      const freq = midiToFreq(m);
      const long = { bell: 4.2, glass: 2.6, chime: 1.8, gong: 5, anvil: 0.9 }[kind] || 3;
      const t60 = { bell: 4.5, glass: 2.8, chime: 2, gong: 6, anvil: 0.9 }[kind] || 3;
      const data = additiveTone({
        freq, sr: GEN_SR, seconds: long, partials: PARTIALS[kind] || PARTIALS.bell, t60: t60 * Math.min(1.4, Math.pow(330 / freq, 0.3)),
        attack: kind === 'gong' ? 0.012 : 0.002, bloom: kind === 'gong' ? 0.5 : 0, rng: this.rng,
      });
      b = this._buf(data, GEN_SR);
      this._struck.set(key, b);
      if (this._struck.size > 48) this._struck.delete(this._struck.keys().next().value);
    }
    return b;
  }
}
