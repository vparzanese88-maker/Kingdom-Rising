// MIXER MATHS — pure helpers shared by the music, ambience and SFX engines: gain laws, spatialisation relative to
// the camera, smoothing, rate limiting and voice bookkeeping. No WebAudio; runs in node for tests.

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const dbToGain = (db) => Math.pow(10, db / 20);
export const gainToDb = (g) => 20 * Math.log10(Math.max(1e-9, g));
/** Finite number or fallback (guards every value read from game state before it reaches an AudioParam). */
export const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Note velocity (0..1) → linear gain. ~30 dB of dynamic range, so pp is soft but present and ff does not explode. */
export const velToGain = (v) => Math.pow(clamp01(v), 1.6) * 0.97 + 0.03 * clamp01(v);

/** Volume slider (0..1) → gain with a perceptual taper (≈ −40 dB at 0.1, silent at 0). */
export const sliderToGain = (s) => { const x = clamp01(num(s, 0)); return x * x * (0.35 + 0.65 * x); };

/** Equal-power crossfade: returns gains [a, b] for position x ∈ [0,1] (0 = all a). */

/** Exponential approach of `cur` toward `target` with time constant `tau` seconds over `dt`. */
export function approach(cur, target, dt, tau) {
  if (!(tau > 0)) return target;
  return cur + (target - cur) * (1 - Math.exp(-Math.max(0, dt) / tau));
}

/**
 * How far the god's ear reaches, in metres, for a camera `camDist` from its focus: close to the ground you hear a
 * village; from the heavens you hear the whole plain (but everything is a little softer: see altitudeGain).
 */
export const hearingRadius = (camDist) => 140 + clamp(num(camDist, 600), 0, 4000) * 1.1;

/** Distance attenuation 0..1 for a sound `d` metres from the listening point with hearing radius `R` (inverse-square knee). */
export function attenuation(d, R) { const q = Math.max(0, num(d, 0)) / Math.max(1, R); return 1 / (1 + q * q); }

/** World sounds soften slightly as the god rises: 1 near the ground → 0.55 at the highest zoom. */
export function altitudeGain(camDist) { return 1 - 0.45 * clamp01((num(camDist, 600) - 150) / 2200); }

/** Nearness to the ground 0..1 (1 = among the mortals): gates birds, crickets, city murmur. */
export function groundNearness(camDist) { return 1 - clamp01((num(camDist, 600) - 60) / 900); }

/**
 * Stereo pan −1..1 of a world offset (dx, dz) from the listening point, given the camera's right vector on the
 * ground plane. Pan saturates gently so near sounds are not hard-panned.
 */
export function panFor(dx, dz, rightX, rightZ, R) {
  const len = Math.hypot(rightX, rightZ) || 1;
  const side = (dx * rightX + dz * rightZ) / len;
  const x = side / Math.max(1, R * 0.6);
  return clamp(x / (1 + Math.abs(x)) * 1.6, -0.9, 0.9);
}

/** Seconds before thunder from a bolt `d` metres away arrives (speed of sound, capped so the cue stays connected). */
export const thunderDelay = (d) => clamp(Math.max(0, num(d, 0)) / 343, 0, 4.5);

/** Soft-clip transfer curve for a WaveShaper: linear to `knee`, then a smooth saturation that never exceeds `ceil`. */
export function softClipCurve(n = 2049, knee = 0.75, ceil = 0.98) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
    const y = a <= knee ? a : knee + (ceil - knee) * Math.tanh((a - knee) / (ceil - knee));
    c[i] = Math.sign(x) * y;
  }
  return c;
}

/** Per-key minimum-interval gate. `ok(key, now, interval)` returns true (and records) when the key may fire again. */
export class RateLimiter {
  constructor() { this.last = new Map(); }
  ok(key, now, interval) {
    const t = this.last.get(key);
    if (t !== undefined && now - t < interval && now >= t) return false;
    this.last.set(key, now);
    return true;
  }
  reset() { this.last.clear(); }
}

/**
 * Voice ledger with a hard cap and priority stealing. Entries: {end, prio, start, kill?}.
 * `admit(now, prio)` drops finished voices, and if the ledger is full steals the lowest-priority (then oldest) voice
 * whose priority is not above the newcomer's: returns false when the newcomer itself must be dropped.
 */
export class VoiceLedger {
  constructor(cap) { this.cap = cap; this.voices = []; this.stolen = 0; this.dropped = 0; }
  prune(now) {
    const v = this.voices; let j = 0;
    for (let i = 0; i < v.length; i++) if (v[i].end > now) v[j++] = v[i];
    v.length = j;
  }
  /** Number of voices sounding at time `t` (for look-ahead scheduling). */
  activeAt(t) { let n = 0; const v = this.voices; for (let i = 0; i < v.length; i++) if (v[i].start <= t + 0.005 && v[i].end > t) n++; return n; }
  admit(now, prio, at = now) {
    this.prune(now);
    if (this.activeAt(at) < this.cap) return true;
    let vi = -1;
    for (let i = 0; i < this.voices.length; i++) {
      const c = this.voices[i];
      if (c.start > at + 0.005 || c.end <= at || c.prio > prio || !c.kill) continue;
      if (vi < 0 || c.prio < this.voices[vi].prio || (c.prio === this.voices[vi].prio && c.start < this.voices[vi].start)) vi = i;
    }
    if (vi < 0) { this.dropped++; return false; }
    const victim = this.voices[vi];
    this.voices.splice(vi, 1);
    this.stolen++;
    try { victim.kill(at); } catch { /* a voice that cannot be killed is simply forgotten */ }
    return true;
  }
  add(voice) { this.voices.push(voice); return voice; }
  clear(now) { for (const v of this.voices) { try { if (v.kill) v.kill(now); } catch { /* ignore */ } } this.voices.length = 0; }
  get size() { return this.voices.length; }
}

/** Peak / RMS / validity of a block of samples (offline verification and tests). */
export function analyse(data) {
  let peak = 0, sum = 0, bad = 0;
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    if (!Number.isFinite(v)) { bad++; continue; }
    const a = v < 0 ? -v : v;
    if (a > peak) peak = a;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / Math.max(1, data.length - bad));
  return { peak, rms, peakDb: gainToDb(peak), rmsDb: gainToDb(rms), bad };
}
