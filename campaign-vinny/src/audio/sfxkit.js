// SFX KIT — the handful of synthesis primitives every sound effect is assembled from (see sfxdesigns.js):
//   noise   coloured noise through a swept filter with an envelope        (cracks, whooshes, surf, hiss, rumble)
//   tone    an oscillator with pitch glide, vibrato, tremolo and filter   (chimes, horns, sub drops, whistles)
//   roar    a rough, formant-filtered voice with a pitch contour          (every beast, from wolf to Titan)
//   choir   a few glottal voices through a vowel formant bank             (blessings, epiphanies, shades)
//   pluck / struck / metal / crack   the generated string, bell, metal and crackle buffers
// Every primitive takes (out, t, options), schedules itself on the audio clock, and reports its sources and end
// time to the kit so the SFX engine can manage the voice (stop, steal, release).
import { midiToFreq } from './theory.js';
import { clamp } from './mixmath.js';

const VOWELS = {
  aah: { f: [[800, 1, 7], [1150, 0.5, 9], [2900, 0.14, 11]], m: [[650, 1, 6], [1080, 0.5, 9], [2650, 0.13, 11]] },
  ooh: { f: [[350, 1, 5], [700, 0.35, 8], [2700, 0.04, 11]], m: [[300, 1, 5], [620, 0.3, 8], [2400, 0.04, 11]] },
  eeh: { f: [[400, 1, 6], [2000, 0.4, 10], [2800, 0.2, 11]], m: [[350, 1, 6], [1700, 0.35, 10], [2500, 0.15, 11]] },
};
const fin = (v, d) => (Number.isFinite(v) ? v : d);

export class SfxKit {
  /** @param {import('./graph.js').AudioGraph} graph */
  constructor(graph) { this.g = graph; this.ctx = graph.ctx; this._srcs = null; this._end = 0; }

  /** Start collecting the sources of one sound. */
  begin() { this._srcs = []; this._end = 0; }
  /** Finish collecting: returns {srcs, end}. */
  finish() { const r = { srcs: this._srcs || [], end: this._end }; this._srcs = null; return r; }
  _track(src, end) { if (this._srcs) this._srcs.push(src); if (end > this._end) this._end = end; }

  /** Attack-hold-release envelope on a gain param; returns the time the envelope is effectively silent. */
  env(param, t, a, h, r, peak) {
    a = Math.max(0.001, fin(a, 0.005)); h = Math.max(0, fin(h, 0)); r = Math.max(0.01, fin(r, 0.2)); peak = fin(peak, 1);
    param.setValueAtTime(0, t);
    param.linearRampToValueAtTime(peak, t + a);
    if (h > 0) param.setValueAtTime(peak, t + a + h);
    param.setTargetAtTime(0, t + a + h, r / 4);
    return t + a + h + r * 1.5;
  }

  /**
   * Filtered noise.
   * o: {c:'white'|'pink'|'brown', type:'lowpass'|'bandpass'|'highpass', f, f1?, sweep?, q, a, h, r, g, rate?, am?:[rateHz, depth]}
   *    f → f1 exponential sweep over `sweep` seconds (default the whole envelope)
   */
  noise(out, t, o) {
    const ctx = this.ctx, c = o.c || 'white';
    const src = this.g.noiseSource(c);
    if (o.rate) src.playbackRate.value = o.rate;
    const bq = ctx.createBiquadFilter(); bq.type = o.type || 'lowpass'; bq.Q.value = fin(o.q, 0.7);
    const f0 = clamp(fin(o.f, 1000), 20, 18000);
    bq.frequency.setValueAtTime(f0, t);
    const total = fin(o.a, 0.005) + fin(o.h, 0) + fin(o.r, 0.2);
    if (o.f1) bq.frequency.exponentialRampToValueAtTime(clamp(o.f1, 20, 18000), t + fin(o.sweep, total));
    const g = ctx.createGain();
    const end = this.env(g.gain, t, o.a, o.h, o.r, fin(o.g, 0.5));
    src.connect(bq); bq.connect(g);
    let tail = g;
    if (o.am) tail = this._am(g, t, end, o.am[0], o.am[1]);
    tail.connect(out);
    src.start(t, this.g.noiseOffset(c)); src.stop(end);
    src.onended = () => { try { tail.disconnect(); } catch { /* gone */ } };
    this._track(src, end);
    return end;
  }

  /** Amplitude modulation stage: returns the node to connect onward. */
  _am(node, t, end, rate, depth) {
    const ctx = this.ctx;
    const m = ctx.createGain(); m.gain.value = 1 - depth * 0.5;
    const lfo = ctx.createOscillator(); lfo.frequency.value = rate;
    const d = ctx.createGain(); d.gain.value = depth * 0.5;
    lfo.connect(d); d.connect(m.gain); node.connect(m);
    lfo.start(t); lfo.stop(end);
    this._track(lfo, end);
    return m;
  }

  /**
   * A pitched tone.
   * o: {w: oscillator type or a wave name from the graph ('string','horn','brassy','flute','reed','voice'),
   *     f, f1?, sweep?, fm?: [midFreq, atFraction], a, h, r, g, det?: cents of a second detuned oscillator,
   *     vib?: [rateHz, cents], am?: [rateHz, depth], lp?: cutoff, lp1?: end cutoff, bp?: [freq, q]}
   */
  tone(out, t, o) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const end = this.env(g.gain, t, o.a, o.h, o.r, fin(o.g, 0.4));
    const total = fin(o.a, 0.005) + fin(o.h, 0) + fin(o.r, 0.2);
    const sweep = fin(o.sweep, total);
    let head = g;
    if (o.lp) {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.7;
      lp.frequency.setValueAtTime(clamp(o.lp, 30, 18000), t);
      if (o.lp1) lp.frequency.exponentialRampToValueAtTime(clamp(o.lp1, 30, 18000), t + sweep);
      lp.connect(g); head = lp;
    } else if (o.bp) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = clamp(o.bp[0], 30, 18000); bp.Q.value = o.bp[1];
      bp.connect(g); head = bp;
    }
    const f0 = clamp(fin(o.f, 440), 8, 16000);
    const dets = o.det ? [0, o.det] : [0];
    let last = null;
    for (const det of dets) {
      const osc = ctx.createOscillator();
      const w = o.w || 'sine';
      if (this.g.waves[w]) osc.setPeriodicWave(this.g.waves[w]); else osc.type = w;
      osc.frequency.setValueAtTime(f0, t);
      if (o.fm) { osc.frequency.exponentialRampToValueAtTime(clamp(o.fm[0], 8, 16000), t + sweep * o.fm[1]); if (o.f1) osc.frequency.exponentialRampToValueAtTime(clamp(o.f1, 8, 16000), t + sweep); }
      else if (o.f1) osc.frequency.exponentialRampToValueAtTime(clamp(o.f1, 8, 16000), t + sweep);
      osc.detune.value = det;
      if (o.vib) {
        const lfo = ctx.createOscillator(); lfo.frequency.value = o.vib[0];
        const d = ctx.createGain(); d.gain.value = o.vib[1];
        lfo.connect(d); d.connect(osc.detune); lfo.start(t); lfo.stop(end);
        this._track(lfo, end);
      }
      if (dets.length > 1) { const og = ctx.createGain(); og.gain.value = 0.6; osc.connect(og); og.connect(head); } else osc.connect(head);
      osc.start(t); osc.stop(end);
      this._track(osc, end);
      last = osc;
    }
    let tail = g;
    if (o.am) tail = this._am(g, t, end, o.am[0], o.am[1]);
    tail.connect(out);
    last.onended = () => { try { tail.disconnect(); } catch { /* gone */ } };
    return end;
  }

  /**
   * A creature's voice: a sawtooth (or pulse) with a three-point pitch contour, roughened by amplitude modulation,
   * through two or three vocal-tract formants, with breath noise mixed in.
   * o: {f, f1, f2?, dur, a?, r?, g, rough?: [rateHz, depth], formants: [[freq, q, gain], …], noise?: 0..1, w?: wave,
   *     vib?: [rate, cents], peak?: fraction of dur where f1 is reached (default 0.3)}
   */
  roar(out, t, o) {
    const ctx = this.ctx;
    const dur = Math.max(0.05, fin(o.dur, 1)), a = fin(o.a, Math.min(0.12, dur * 0.2)), r = fin(o.r, dur * 0.35);
    const g = ctx.createGain();
    const end = this.env(g.gain, t, a, Math.max(0, dur - a - r), r, fin(o.g, 0.5));
    const mix = ctx.createGain(); mix.gain.value = 1;
    for (const [f, q, fg] of o.formants || [[500, 2, 1], [1500, 3, 0.4]]) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = clamp(f, 40, 12000); bp.Q.value = q;
      const gg = ctx.createGain(); gg.gain.value = fg;
      mix.connect(bp); bp.connect(gg); gg.connect(g);
    }
    const osc = ctx.createOscillator();
    const w = o.w || 'sawtooth';
    if (this.g.waves[w]) osc.setPeriodicWave(this.g.waves[w]); else osc.type = w;
    const f0 = clamp(fin(o.f, 120), 8, 8000), f1 = clamp(fin(o.f1, f0), 8, 8000), f2 = clamp(fin(o.f2, f1), 8, 8000);
    const pk = clamp(fin(o.peak, 0.3), 0.05, 0.95);
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f1, t + dur * pk);
    osc.frequency.exponentialRampToValueAtTime(f2, t + dur);
    if (o.vib) { const lfo = ctx.createOscillator(); lfo.frequency.value = o.vib[0]; const d = ctx.createGain(); d.gain.value = o.vib[1]; lfo.connect(d); d.connect(osc.detune); lfo.start(t); lfo.stop(end); this._track(lfo, end); }
    let voiced = osc;
    if (o.rough) {
      const m = ctx.createGain(); m.gain.value = 1 - o.rough[1] * 0.5;
      const lfo = ctx.createOscillator(); lfo.type = 'sawtooth'; lfo.frequency.value = o.rough[0];
      const d = ctx.createGain(); d.gain.value = o.rough[1] * 0.5;
      lfo.connect(d); d.connect(m.gain); osc.connect(m); lfo.start(t); lfo.stop(end);
      this._track(lfo, end);
      voiced = m;
    }
    voiced.connect(mix);
    if (o.noise) {
      const ns = this.g.noiseSource('pink'); const ng = ctx.createGain(); ng.gain.value = o.noise * 1.5;
      ns.connect(ng); ng.connect(mix); ns.start(t, this.g.noiseOffset('pink')); ns.stop(end);
      this._track(ns, end);
    }
    g.connect(out);
    osc.start(t); osc.stop(end);
    osc.onended = () => { try { g.disconnect(); } catch { /* gone */ } };
    this._track(osc, end);
    return end;
  }

  /**
   * A small choir: each pitch is two detuned glottal oscillators; all pass a shared vowel formant bank.
   * o: {midis: number[], dur, a?, r?, g, vowel?: 'aah'|'ooh'|'eeh', male?: boolean, glide?: semitones the chord slides by the end,
   *     breath?: 0..1}
   */
  choir(out, t, o) {
    const ctx = this.ctx;
    const dur = Math.max(0.1, fin(o.dur, 1.5)), a = fin(o.a, 0.25), r = fin(o.r, 0.6);
    const g = ctx.createGain();
    const end = this.env(g.gain, t, a, Math.max(0, dur - a), r, fin(o.g, 0.5) * 2.2);
    const bank = (VOWELS[o.vowel || 'aah'] || VOWELS.aah)[o.male ? 'm' : 'f'];
    const mix = ctx.createGain(); mix.gain.value = 1 / Math.max(1, Math.sqrt(o.midis.length));
    for (const [f, fg, q] of bank) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const gg = ctx.createGain(); gg.gain.value = fg;
      mix.connect(bp); bp.connect(gg); gg.connect(g);
    }
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5.3; const vd = ctx.createGain(); vd.gain.value = 12;
    lfo.connect(vd); lfo.start(t); lfo.stop(end); this._track(lfo, end);
    let last = null;
    for (const midi of o.midis) {
      const f = midiToFreq(midi);
      for (const det of [-8, 9]) {
        const osc = ctx.createOscillator(); osc.setPeriodicWave(this.g.waves.voice);
        osc.frequency.setValueAtTime(f, t);
        if (o.glide) osc.frequency.exponentialRampToValueAtTime(f * Math.pow(2, o.glide / 12), t + dur + r);
        osc.detune.value = det + (Math.random() - 0.5) * 6;
        vd.connect(osc.detune);
        const og = ctx.createGain(); og.gain.value = 0.5;
        osc.connect(og); og.connect(mix);
        osc.start(t); osc.stop(end);
        this._track(osc, end);
        last = osc;
      }
    }
    if (o.breath) {
      const ns = this.g.noiseSource('pink'); const ng = ctx.createGain(); ng.gain.value = o.breath;
      ns.connect(ng); ng.connect(mix); ns.start(t, this.g.noiseOffset('pink')); ns.stop(end); this._track(ns, end);
    }
    g.connect(out);
    if (last) last.onended = () => { try { g.disconnect(); vd.disconnect(); } catch { /* gone */ } };
    return end;
  }

  _buffer(out, t, buffer, gain, rate, opts) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = buffer; src.playbackRate.value = clamp(fin(rate, 1), 0.05, 8);
    const g = ctx.createGain();
    const len = buffer.duration / src.playbackRate.value;
    let end = t + len, head = g;
    if (opts && opts.loop) {
      src.loop = true;
      end = this.env(g.gain, t, opts.a, opts.h, opts.r, gain);
    } else if (opts && opts.r) {
      g.gain.setValueAtTime(gain, t); g.gain.setTargetAtTime(0, t + fin(opts.h, 0), opts.r / 4);
      end = Math.min(end, t + fin(opts.h, 0) + opts.r * 1.5);
    } else g.gain.value = gain;
    if (opts && opts.filter) {
      const bq = ctx.createBiquadFilter(); bq.type = opts.filter[0]; bq.frequency.setValueAtTime(clamp(opts.filter[1], 20, 18000), t); bq.Q.value = fin(opts.filter[2], 0.7);
      if (opts.filter[3]) bq.frequency.exponentialRampToValueAtTime(clamp(opts.filter[3], 20, 18000), end);
      bq.connect(g); head = bq;
    }
    src.connect(head); g.connect(out);
    src.start(t, opts && opts.loop ? Math.random() * Math.max(0.01, buffer.duration - 0.05) : 0); src.stop(end);
    src.onended = () => { try { g.disconnect(); } catch { /* gone */ } };
    this._track(src, end);
    return end;
  }

  /** Karplus-Strong string. kind 'lyre' | 'harp'. */
  pluck(out, t, midi, gain, kind = 'harp') { const p = this.g.pluck(midi, kind); return this._buffer(out, t, p.buffer, gain, p.rate); }
  /** Struck metal. kind bell | glass | chime | gong | anvil. opts: {rate?, h?, r?} (h/r cut the ring short). */
  struck(out, t, midi, gain, kind = 'bell', opts) { return this._buffer(out, t, this.g.struck(midi, kind), gain, opts && opts.rate, opts); }
  /** Metal noise (cymbal / bronze / chains). o: {type, f, q, f1?, a, h, r, g, rate?} */
  metal(out, t, o) { return this._buffer(out, t, this.g.metal, fin(o.g, 0.3), o.rate, { loop: true, a: o.a, h: o.h, r: o.r, filter: [o.type || 'highpass', o.f || 3000, o.q, o.f1] }); }
  /** Crackle (fire, stone, ice, leaves). o: {dense?, type, f, q, f1?, a, h, r, g, rate?} */
  crack(out, t, o) { return this._buffer(out, t, this.g.crackles[o.dense ? 'dense' : 'sparse'], fin(o.g, 0.5), o.rate, { loop: true, a: o.a, h: o.h, r: o.r, filter: [o.type || 'highpass', o.f || 800, o.q, o.f1] }); }
}
