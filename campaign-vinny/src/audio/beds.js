// BEDS — continuous synthesized sound loops (wind, surf, rain, fire, city murmur, hazard roars, the sculpting
// rumble …). A bed is built lazily the first time its level rises above silence, is modulated natively by LFO
// oscillators (no per-frame JS work beyond a few parameter glides), and is torn down after a few silent seconds so
// idle beds cost nothing. Everything is filtered noise and a few tones: no samples.
import { clamp } from './mixmath.js';

const SILENT_SECONDS = 3.5;

/**
 * Bed recipes. Each receives a small builder `B` and returns an optional `mod(env, t)` that glides parameters from
 * the listener's environment (see ambience.js for `env`). Builder:
 *   B.noise(color, rate?) → started looping source     B.crackle(kind, rate?) → started looping crackle source
 *   B.osc(type, freq) → started oscillator             B.f(type, freq, q) → biquad        B.g(value) → gain
 *   B.chain(a, b, c, …) connects in series and returns the last node; B.out is the bed's output gain
 *   B.lfo(rate, depth, param) adds a sine LFO to an AudioParam
 */
export const BEDS = {
  wind(B) {
    const bp = B.f('bandpass', 480, 0.55), g1 = B.g(0.9);
    B.chain(B.noise('pink'), bp, g1, B.out);
    const bp2 = B.f('bandpass', 1900, 3), g2 = B.g(0);
    B.chain(B.noise('white'), bp2, g2, B.out);
    return (e, t) => {
      B.to(bp.frequency, 320 + 520 * e.gust + 260 * e.windN, t, 0.4);
      B.to(g1.gain, 0.5 + 0.5 * e.gust, t, 0.4);
      B.to(bp2.frequency, 1500 + 900 * e.gust, t, 0.5);
      B.to(g2.gain, e.alt * (0.3 + 0.7 * e.windN) * 0.22 * (0.4 + 0.6 * e.gust), t, 0.5);
    };
  },
  sea(B) {
    const swell = B.g(0.55);
    B.chain(B.noise('brown'), B.f('lowpass', 650, 0.5), swell, B.out);
    B.lfo(0.105, 0.38, swell.gain);
    const foam = B.g(0.09);
    B.chain(B.noise('white'), B.f('highpass', 2800, 0.5), foam, B.out);
    B.lfo(0.21, 0.07, foam.gain);
    B.lfo(0.063, 0.02, foam.gain);
  },
  rain(B) {
    const hp = B.f('highpass', 2200, 0.5);
    B.chain(B.noise('white'), hp, B.g(0.42), B.out);
    B.chain(B.noise('pink'), B.f('bandpass', 900, 0.6), B.g(0.3), B.out);
    const heavy = B.g(0);
    B.chain(B.noise('brown'), B.f('lowpass', 320, 0.5), heavy, B.out);
    return (e, t) => { B.to(hp.frequency, 2600 - 900 * e.heavy, t, 0.8); B.to(heavy.gain, 0.6 * e.heavy, t, 0.8); };
  },
  fire(B) {
    const roar = B.g(0.75);
    B.chain(B.noise('brown'), B.f('bandpass', 260, 0.6), roar, B.out);
    B.lfo(7.3, 0.14, roar.gain); B.lfo(0.9, 0.12, roar.gain);
    B.chain(B.crackle('sparse', 1), B.f('highpass', 1200, 0.5), B.g(0.95), B.out);
    B.chain(B.crackle('dense', 0.8), B.f('bandpass', 2500, 0.8), B.g(0.28), B.out);
  },
  city(B) {
    const bp = B.f('bandpass', 420, 1.1), g1 = B.g(0.6);
    B.chain(B.noise('pink'), bp, g1, B.out);
    B.lfo(0.23, 90, bp.frequency); B.lfo(0.61, 0.18, g1.gain);
    const g2 = B.g(0.14);
    const bp2 = B.f('bandpass', 1500, 1.6);
    B.chain(B.noise('pink'), bp2, g2, B.out);
    B.lfo(1.13, 0.07, g2.gain); B.lfo(0.37, 260, bp2.frequency);
  },
  aether(B) {
    const oscs = [[1, 0.5], [1.5, 0.3], [2.005, 0.2], [3.002, 0.08]].map(([ratio, gain]) => {
      const o = B.osc('sine', 587.33 * ratio), g = B.g(gain);
      B.chain(o, g, B.out);
      B.lfo(0.09 + ratio * 0.04, gain * 0.5, g.gain);
      return [o, ratio];
    });
    return (e, t) => { for (const [o, ratio] of oscs) B.to(o.frequency, e.tonicHz * ratio, t, 1.5); };
  },
  presence(B) {
    const g = B.g(0.75);
    B.chain(B.osc('sine', 36.7), B.g(0.6), g);
    B.chain(B.osc('sine', 55.2), B.g(0.3), g);
    B.chain(B.noise('brown'), B.f('lowpass', 60, 0.7), B.g(0.9), g);
    g.connect(B.out);
    B.lfo(0.07, 0.2, g.gain);
  },
  crickets(B) {
    for (const [f, pulse, gate, gain] of [[4350, 31, 0.8, 0.6], [3820, 26, 0.55, 0.4]]) {
      const a = B.g(0.5), b = B.g(0.5);
      B.chain(B.osc('sine', f), a, b, B.g(gain), B.out);
      B.lfo(pulse, 0.5, a.gain); B.lfo(gate, 0.5, b.gain);
    }
  },
  // ── hazard loops ──
  roar(B) { // tornado funnel, gales
    const bp = B.f('bandpass', 220, 1.2);
    B.chain(B.noise('pink'), bp, B.g(0.9), B.out);
    B.lfo(0.7, 80, bp.frequency);
    const g2 = B.g(0.35);
    B.chain(B.noise('white'), B.f('bandpass', 900, 0.8), g2, B.out);
    B.lfo(1.3, 0.2, g2.gain);
  },
  rumble(B) { // quakes, eruptions, the world ending
    const g = B.g(1);
    B.chain(B.noise('brown'), B.f('lowpass', 90, 0.7), g, B.out);
    B.lfo(5.1, 0.25, g.gain);
    B.chain(B.crackle('sparse', 0.5), B.f('lowpass', 500, 0.6), B.g(0.5), B.out);
  },
  hiss(B) { // miasma, curses: a sick hiss with flies in it
    const g = B.g(0.3);
    B.chain(B.noise('white'), B.f('bandpass', 5200, 1.5), g, B.out);
    B.lfo(0.4, 0.12, g.gain);
    const buzz = B.g(0.03);
    B.chain(B.osc('sawtooth', 170), B.f('bandpass', 340, 6), buzz, B.out);
    B.lfo(23, 0.03, buzz.gain);
  },
  shimmer(B) { // blessings, the aegis, sacred springs
    for (const [f, rate] of [[1318.5, 0.31], [1975.5, 0.47], [2637, 0.23]]) {
      const g = B.g(0.1);
      B.chain(B.osc('sine', f), g, B.out);
      B.lfo(rate, 0.1, g.gain);
    }
    B.chain(B.noise('white'), B.f('highpass', 7000, 0.5), B.g(0.03), B.out);
  },
  water(B) { // waves, whirlpools, floods
    const lp = B.f('lowpass', 500, 0.6);
    B.chain(B.noise('brown'), lp, B.g(0.9), B.out);
    B.lfo(0.5, 150, lp.frequency);
    B.chain(B.noise('white'), B.f('bandpass', 1600, 0.7), B.g(0.22), B.out);
  },
  dread(B) { // terror, the gates below: a beating low drone with whispers
    const lp = B.f('lowpass', 220, 0.7);
    B.chain(B.osc('sawtooth', 55), lp, B.g(0.5), B.out);
    B.chain(B.osc('sawtooth', 58.3), lp);
    const bp = B.f('bandpass', 1700, 5);
    B.chain(B.noise('pink'), bp, B.g(0.12), B.out);
    B.lfo(0.9, 600, bp.frequency); B.lfo(0.37, 300, bp.frequency);
  },
  // ── channelled powers ──
  sculpt(B) { // the ground moving under the god's hand: sub rumble, grinding stone
    const g = B.g(1);
    B.chain(B.noise('brown'), B.f('lowpass', 110, 0.7), g, B.out);
    B.lfo(9, 0.2, g.gain);
    B.chain(B.crackle('dense', 0.6), B.f('bandpass', 650, 1.2), B.g(0.7), B.out);
    const bp = B.f('bandpass', 240, 2);
    B.chain(B.noise('pink'), bp, B.g(0.5), B.out);
    B.lfo(0.8, 60, bp.frequency);
  },
  growth(B) { // a forest rising: creaking wood, a rush of leaves
    B.chain(B.crackle('sparse', 0.7), B.f('bandpass', 380, 5), B.g(1.2), B.out);
    const g = B.g(0.08);
    B.chain(B.noise('white'), B.f('highpass', 4000, 0.5), g, B.out);
    B.lfo(2.1, 0.05, g.gain);
  },
  sear(B) { // the glare of the sun: a searing sizzle over a beam hum
    const g = B.g(0.35);
    B.chain(B.noise('white'), B.f('bandpass', 5600, 2.5), g, B.out);
    B.lfo(17, 0.12, g.gain);
    B.chain(B.osc('sawtooth', 98), B.f('lowpass', 400, 0.7), B.g(0.25), B.out);
    B.chain(B.osc('sine', 2940), B.g(0.035), B.out);
  },
};

export class Bed {
  /**
   * @param {import('./graph.js').AudioGraph} graph
   * @param {string} kind   key of BEDS
   * @param {AudioNode} bus destination
   * @param {number} gain   base gain of the bed at level 1
   */
  constructor(graph, kind, bus, gain = 1) {
    this.g = graph; this.kind = kind; this.bus = bus; this.base = gain;
    this.level = 0; this.out = null; this.srcs = null; this.mod = null; this.silentSince = 0; this.lastSet = -1;
  }

  _build() {
    const ctx = this.g.ctx, graph = this.g, srcs = [], nodes = [];
    const out = ctx.createGain(); out.gain.value = 0; out.connect(this.bus);
    const t0 = ctx.currentTime;
    const B = {
      out,
      noise(color, rate = 1) { const s = graph.noiseSource(color); s.playbackRate.value = rate; s.start(t0, graph.noiseOffset(color)); srcs.push(s); return s; },
      crackle(kind, rate = 1) { const s = ctx.createBufferSource(); s.buffer = graph.crackles[kind]; s.loop = true; s.playbackRate.value = rate; s.start(t0, Math.random() * 2); srcs.push(s); return s; },
      osc(type, freq) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.start(t0); srcs.push(o); return o; },
      f(type, freq, q) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = freq; b.Q.value = q; nodes.push(b); return b; },
      g(v) { const n = ctx.createGain(); n.gain.value = v; nodes.push(n); return n; },
      chain(...ns) { for (let i = 0; i + 1 < ns.length; i++) ns[i].connect(ns[i + 1]); return ns[ns.length - 1]; },
      lfo(rate, depth, param) { const o = ctx.createOscillator(); o.frequency.value = rate; const d = ctx.createGain(); d.gain.value = depth; o.connect(d); d.connect(param); o.start(t0); srcs.push(o); nodes.push(d); },
      to(param, v, t, tau) { if (Number.isFinite(v)) param.setTargetAtTime(v, t, tau); },
    };
    this.mod = BEDS[this.kind](B) || null;
    this.out = out; this.srcs = srcs; this.nodes = nodes;
  }

  _teardown() {
    if (!this.out) return;
    for (const s of this.srcs) { try { s.stop(); } catch { /* already stopped */ } try { s.disconnect(); } catch { /* gone */ } }
    for (const n of this.nodes) { try { n.disconnect(); } catch { /* gone */ } }
    try { this.out.disconnect(); } catch { /* gone */ }
    this.out = null; this.srcs = null; this.nodes = null; this.mod = null; this.lastSet = -1;
  }

  /**
   * Set the bed's level (0..1+). `env` (optional) feeds the recipe's modulation. Call every frame; cheap when unchanged.
   */
  set(level, now, tau = 0.6, env = null) {
    const lv = clamp(Number.isFinite(level) ? level : 0, 0, 2);
    if (lv > 0.003) {
      if (!this.out) this._build();
      this.silentSince = 0;
    } else if (this.out) {
      if (!this.silentSince) this.silentSince = now;
      else if (now - this.silentSince > SILENT_SECONDS + tau * 4) { this._teardown(); this.level = 0; return; }
    }
    if (!this.out) { this.level = 0; return; }
    if (Math.abs(lv - this.lastSet) > 0.004) { this.out.gain.setTargetAtTime(lv * this.base, now, tau); this.lastSet = lv; }
    this.level = lv;
    if (env && this.mod && lv > 0.003) this.mod(env, now);
  }

  /** Stop immediately (state replaced / shutting down). */
  kill() { this._teardown(); this.level = 0; }
  get active() { return !!this.out; }
}
