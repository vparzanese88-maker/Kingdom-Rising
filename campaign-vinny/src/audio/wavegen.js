// WAVE GENERATION — pure DSP that fills Float32Arrays: every "sample" the game plays is computed here, in code.
//   · coloured noise (white / pink / brown), loopable
//   · Karplus-Strong plucked strings (lyre, kithara, harp)
//   · additive struck metal (bells, glass, chimes, gongs, anvils)
//   · dense metallic noise (cymbals, sistrum, bronze) and crackle (fire, stone)
//   · reverb impulse responses (stone hall, open sky)
//   · harmonic tables for the oscillator timbres (strings, horn, brass, flute, reed, voice)
// No WebAudio, no Math.random: a seeded rng ({next():0..1}) is passed in. Runs in node for tests.

const TAU = Math.PI * 2;

export function whiteNoise(n, rng) {
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = rng.next() * 2 - 1;
  return d;
}

/** Pink noise (−3 dB/oct) by Paul Kellet's economy filter, normalised to ±~0.9. */
export function pinkNoise(n, rng) {
  const d = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, peak = 0;
  for (let i = 0; i < n; i++) {
    const w = rng.next() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.0990460; b1 = 0.96300 * b1 + w * 0.2965164; b2 = 0.57000 * b2 + w * 1.0526913;
    const v = b0 + b1 + b2 + w * 0.1848;
    d[i] = v; if (Math.abs(v) > peak) peak = Math.abs(v);
  }
  const k = 0.9 / (peak || 1);
  for (let i = 0; i < n; i++) d[i] *= k;
  return d;
}

/** Brown noise (−6 dB/oct) by leaky integration, normalised to ±~0.9. */
export function brownNoise(n, rng) {
  const d = new Float32Array(n);
  let v = 0, peak = 0;
  for (let i = 0; i < n; i++) { v = (v + 0.02 * (rng.next() * 2 - 1)) / 1.02; d[i] = v; if (Math.abs(v) > peak) peak = Math.abs(v); }
  const k = 0.9 / (peak || 1);
  for (let i = 0; i < n; i++) d[i] *= k;
  return d;
}

/** Make a buffer loop seamlessly: crossfade its tail into its head (equal power) and return the shortened loop. */
export function makeLoop(data, fade) {
  const f = Math.max(1, Math.min(fade | 0, data.length >> 1));
  const n = data.length - f;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = data[i];
  for (let i = 0; i < f; i++) {
    const t = (i / f) * Math.PI * 0.5;
    out[i] = data[i] * Math.sin(t) + data[n + i] * Math.cos(t);
  }
  return out;
}

function normalise(d, peakTo = 0.9) {
  let peak = 0;
  for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
  if (peak > 0) { const k = peakTo / peak; for (let i = 0; i < d.length; i++) d[i] *= k; }
  return d;
}
function fadeTail(d, n) {
  const f = Math.min(n | 0, d.length);
  for (let i = 0; i < f; i++) d[d.length - 1 - i] *= i / f;
  return d;
}

/**
 * Karplus-Strong plucked string.
 * @param {object} o
 * @param {number} o.freq        desired pitch (Hz); the string is built with a whole-sample period, see `baseFreq`
 * @param {number} o.sr          sample rate
 * @param {number} o.seconds     buffer length
 * @param {number} o.brightness  0..1 how bright the pluck is (excitation low-pass)
 * @param {number} o.pick        0..0.5 plucking position along the string (comb-filters the excitation: 0.5 = hollow, 0.1 = nasal near the bridge)
 * @param {number} o.t60         decay time of the fundamental in seconds
 * @param {{next:()=>number}} o.rng
 * @returns {{data:Float32Array, baseFreq:number}} play with playbackRate = wantedFreq / baseFreq for exact tuning
 */
export function karplusStrong(o) {
  const sr = o.sr, total = Math.max(1, Math.floor(o.seconds * sr));
  const N = Math.max(2, Math.round(sr / o.freq - 0.5));
  const blend = 0.5;                                  // two-point average → half a sample of extra delay
  const baseFreq = sr / (N + blend);
  const g = Math.pow(10, (-3 * N) / (sr * Math.max(0.05, o.t60))); // loop gain per period for the wanted T60
  const out = new Float32Array(total);
  // excitation: one period of noise, low-passed by brightness, comb-filtered by the pick position, DC-free
  const exc = new Float32Array(N);
  let lp = 0, mean = 0;
  const a = 0.05 + 0.95 * Math.min(1, Math.max(0, o.brightness));
  for (let i = 0; i < N; i++) { lp += a * ((o.rng.next() * 2 - 1) - lp); exc[i] = lp; mean += lp; }
  mean /= N;
  const pickN = Math.max(1, Math.round(N * Math.min(0.5, Math.max(0.02, o.pick ?? 0.2))));
  for (let i = 0; i < N && i < total; i++) out[i] = (exc[i] - mean) - (exc[(i + N - pickN) % N] - mean) * 0.9;
  for (let i = N + 1; i < total; i++) out[i] = g * ((1 - blend) * out[i - N] + blend * out[i - N - 1]);
  // soften the first instant (a finger, not a click) and the tail
  const atk = Math.min(total, Math.floor(sr * 0.002));
  for (let i = 0; i < atk; i++) out[i] *= i / atk;
  fadeTail(out, sr * 0.03);
  return { data: normalise(out, 0.9), baseFreq };
}

/**
 * Partial tables for struck metal: [ratio, amplitude, decayScale]. Ratios are relative to the perceived pitch.
 *  bell   a cast bell with a minor-third "tierce" (sombre, sacred)        glass  free-bar ratios (glockenspiel / crystal)
 *  chime  a small bright votive chime                                    gong   a dense slow-blooming cluster
 *  anvil  short, hard, clangorous
 */
export const PARTIALS = {
  bell: [[0.5, 0.45, 1.6], [1, 1, 1.2], [1.2, 0.55, 0.9], [1.5, 0.3, 0.7], [2, 0.75, 0.75], [2.5, 0.28, 0.5], [2.67, 0.18, 0.45], [3, 0.3, 0.42], [4, 0.2, 0.3], [5.33, 0.1, 0.2]],
  glass: [[1, 1, 1], [2.76, 0.55, 0.6], [5.4, 0.3, 0.32], [8.93, 0.14, 0.18], [1.003, 0.4, 0.95], [2.005, 0.12, 0.7]],
  chime: [[1, 1, 1], [2.01, 0.5, 0.7], [3.02, 0.22, 0.5], [4.2, 0.18, 0.3], [5.43, 0.1, 0.22]],
  gong: [[0.5, 0.6, 1.5], [1, 1, 1.3], [1.34, 0.6, 1.1], [1.72, 0.5, 1], [2.11, 0.45, 0.85], [2.63, 0.4, 0.7], [3.17, 0.3, 0.6], [3.76, 0.26, 0.5], [4.41, 0.2, 0.4], [5.33, 0.15, 0.3], [6.2, 0.1, 0.25]],
  anvil: [[1, 1, 0.5], [2.32, 0.8, 0.4], [3.87, 0.7, 0.3], [5.21, 0.5, 0.22], [6.9, 0.4, 0.16], [8.33, 0.25, 0.12]],
};

/**
 * Additive struck tone: each partial is a sine with its own exponential decay, slight inharmonic beating on the
 * strong partials, and a few milliseconds of onset so it does not click.
 * @param {{freq:number, sr:number, seconds:number, partials:number[][], t60:number, attack?:number, bloom?:number, rng:{next:()=>number}}} o
 *   bloom: seconds over which the upper partials swell in (gongs)
 */
export function additiveTone(o) {
  const sr = o.sr, n = Math.max(1, Math.floor(o.seconds * sr));
  const out = new Float32Array(n);
  const attack = Math.max(1, Math.floor((o.attack ?? 0.003) * sr));
  for (const [ratio, amp, dec] of o.partials) {
    const f = o.freq * ratio;
    if (f >= sr * 0.47) continue;
    const t60 = Math.max(0.05, o.t60 * dec);
    const k = Math.exp(-6.908 / (t60 * sr));         // per-sample decay to −60 dB in t60
    const w = TAU * f / sr, ph = o.rng.next() * TAU;
    const beat = amp > 0.4 ? TAU * (0.4 + o.rng.next() * 0.8) / sr : 0;
    const bloomN = o.bloom && ratio > 1 ? Math.floor(o.bloom * sr * Math.min(1, ratio / 4)) : 0;
    let env = amp;
    for (let i = 0; i < n; i++) {
      let v = Math.sin(w * i + ph) * env;
      if (beat) v *= 0.85 + 0.15 * Math.cos(beat * i);
      if (bloomN && i < bloomN) v *= i / bloomN;
      out[i] += v;
      env *= k;
      if (env < 1e-5) break;
    }
  }
  for (let i = 0; i < attack && i < n; i++) out[i] *= i / attack;
  fadeTail(out, sr * 0.03);
  return normalise(out, 0.9);
}

/**
 * Dense inharmonic "metal" noise: many sine partials on integer cycle counts so the buffer loops perfectly.
 * The raw material of cymbals, sistra, shields and chains (shaped by filters and envelopes at play time).
 */
export function metalNoise(o) {
  const sr = o.sr, n = Math.max(1, Math.floor(o.seconds * sr));
  const out = new Float32Array(n);
  const count = o.count ?? 48, lo = o.lo ?? 600, hi = o.hi ?? 11000;
  for (let p = 0; p < count; p++) {
    const f = lo * Math.pow(hi / lo, o.rng.next());
    const cycles = Math.max(1, Math.round(f * n / sr));  // whole cycles in the loop
    const w = TAU * cycles / n, ph = o.rng.next() * TAU, amp = 0.4 + 0.6 * o.rng.next();
    for (let i = 0; i < n; i++) out[i] += Math.sin(w * i + ph) * amp;
  }
  return normalise(out, 0.9);
}

/**
 * Crackle: sparse random snaps, each a few milliseconds of decaying noise with random size. Fire, breaking stone,
 * ice, dry leaves. `density` = snaps per second.
 */
export function crackle(o) {
  const sr = o.sr, n = Math.max(1, Math.floor(o.seconds * sr));
  const out = new Float32Array(n);
  const snaps = Math.max(1, Math.round(o.density * o.seconds));
  for (let s = 0; s < snaps; s++) {
    const at = Math.floor(o.rng.next() * (n - sr * 0.03));
    const len = Math.floor(sr * (0.001 + 0.012 * o.rng.next() * o.rng.next()));
    const amp = 0.15 + 0.85 * Math.pow(o.rng.next(), 2.5);
    let lp = 0;
    for (let i = 0; i < len && at + i < n; i++) {
      lp += 0.6 * ((o.rng.next() * 2 - 1) - lp);
      out[at + i] += lp * amp * Math.exp(-5 * i / len);
    }
  }
  return normalise(out, 0.9);
}

/**
 * Stereo reverb impulse response: early reflections followed by a noise tail whose high frequencies die faster
 * than its lows (a one-pole low-pass whose cutoff falls through the tail).
 * @param {object} o
 * @param {number} o.sr @param {number} o.seconds @param {number} o.t60  decay time
 * @param {number} o.predelay  seconds before the first reflection
 * @param {number} o.damping   0..1 how quickly the highs are absorbed (stone hall ≈ 0.5, open air ≈ 0.25)
 * @param {number} o.early     number of discrete early reflections
 * @param {number} o.earlySpan seconds the early reflections cover
 * @param {number} o.diffuse   0..1 level of the dense tail relative to the early reflections
 * @param {{next:()=>number}} o.rng
 * @returns {[Float32Array, Float32Array]} left, right
 */
export function impulseResponse(o) {
  const sr = o.sr, n = Math.max(1, Math.floor(o.seconds * sr));
  const pre = Math.floor((o.predelay ?? 0.01) * sr);
  const chans = [new Float32Array(n), new Float32Array(n)];
  const k = 6.908 / (Math.max(0.1, o.t60) * sr);
  const damping = Math.min(0.95, Math.max(0, o.damping ?? 0.4));
  for (let c = 0; c < 2; c++) {
    const d = chans[c];
    // dense tail
    let lp = 0;
    const build = Math.floor(sr * 0.03); // the tail swells in over 30 ms (diffusion takes time to build)
    for (let i = pre; i < n; i++) {
      const j = i - pre, t = j / n;
      const coef = 1 - damping * (0.35 + 0.65 * Math.sqrt(t)); // cutoff falls with time
      lp += coef * ((o.rng.next() * 2 - 1) - lp);
      d[i] = lp * Math.exp(-k * j) * (j < build ? j / build : 1) * (o.diffuse ?? 1);
    }
    // early reflections: sparse taps, alternating sign, decorrelated between the ears
    const early = o.early ?? 8, span = (o.earlySpan ?? 0.08) * sr;
    for (let e = 0; e < early; e++) {
      const at = pre + Math.floor(Math.pow((e + 0.3 + o.rng.next() * 0.6) / early, 1.3) * span);
      const amp = (0.8 - 0.5 * (e / early)) * (e % 2 ? -1 : 1) * (0.7 + 0.3 * o.rng.next());
      for (let i = 0; i < 6 && at + i < n; i++) d[at + i] += amp * Math.exp(-i * 0.9);
    }
    fadeTail(d, sr * 0.05);
  }
  // common scale so the stereo image is not skewed
  let peak = 0;
  for (const d of chans) for (let i = 0; i < n; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
  const s = 0.9 / (peak || 1);
  for (const d of chans) for (let i = 0; i < n; i++) d[i] *= s;
  return chans;
}

/**
 * Harmonic amplitude tables for the oscillator timbres (index 0 = fundamental).
 *  string  bowed-string sawtooth with the bite rolled off above the 14th harmonic
 *  horn    mellow, round, a few strong low harmonics
 *  brassy  bright and buzzing
 *  flute   nearly pure with a breath of octave and twelfth
 *  reed    hollow and nasal: strong odd harmonics (the aulos)
 *  voice   glottal source for the choir (the formants are filters, not part of the wave)
 */
export function harmonicTable(kind, count = 32) {
  const a = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const h = i + 1;
    switch (kind) {
      case 'string': a[i] = (1 / h) / (1 + Math.pow(h / 14, 2)) * (h === 1 ? 0.85 : 1); break;
      case 'horn': a[i] = Math.pow(h, -1.9) * (h === 2 ? 1.5 : h === 3 ? 1.3 : 1); break;
      case 'brassy': a[i] = Math.pow(h, -1.05) / (1 + Math.pow(h / 18, 2)); break;
      case 'flute': a[i] = [1, 0.32, 0.12, 0.05, 0.025, 0.012][i] || 0; break;
      case 'reed': a[i] = (h % 2 ? Math.pow(h, -0.85) : 0.28 * Math.pow(h, -1)) / (1 + Math.pow(h / 20, 2)); break;
      case 'voice': a[i] = Math.pow(h, -1.45) / (1 + Math.pow(h / 26, 2)); break;
      default: a[i] = h === 1 ? 1 : 0;
    }
  }
  return a;
}

/** Fundamental frequency estimate by autocorrelation over [fmin, fmax] (tests: are the generated strings in tune?). */
export function estimatePitch(data, sr, fmin = 50, fmax = 2000, offset = 0, window = 4096) {
  const n = Math.min(window, data.length - offset);
  const minLag = Math.max(2, Math.floor(sr / fmax)), maxLag = Math.min(n - 2, Math.ceil(sr / fmin));
  let best = 0, bestLag = 0;
  const corr = new Float64Array(maxLag + 2);
  for (let lag = minLag; lag <= maxLag + 1; lag++) {
    let s = 0;
    for (let i = 0; i < n - lag; i++) s += data[offset + i] * data[offset + i + lag];
    corr[lag] = s / (n - lag);
  }
  for (let lag = minLag; lag <= maxLag; lag++) if (corr[lag] > best) { best = corr[lag]; bestLag = lag; }
  if (!bestLag) return 0;
  // prefer the shortest lag that is nearly as good (avoid octave-below errors), then refine by parabola
  for (let lag = minLag + 1; lag < bestLag; lag++) {
    if (corr[lag] > best * 0.93 && corr[lag] >= corr[lag - 1] && corr[lag] >= corr[lag + 1]) { bestLag = lag; break; }
  }
  const y0 = corr[bestLag - 1] || 0, y1 = corr[bestLag], y2 = corr[bestLag + 1] || 0;
  const denom = y0 - 2 * y1 + y2;
  const shift = denom !== 0 ? 0.5 * (y0 - y2) / denom : 0;
  return sr / (bestLag + (Math.abs(shift) < 1 ? shift : 0));
}
