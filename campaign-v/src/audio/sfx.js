// SFX ENGINE — plays the designs of sfxdesigns.js as managed voices: positioned relative to the camera (distance
// attenuation, stereo pan, open-air reverb), capped in number, prioritised, and rate-limited so that even an
// apocalypse stays a sound and not digital noise. Also owns the looping beds of channelled powers and of hazards
// that are active near the listener.
import { SfxKit } from './sfxkit.js';
import { DESIGNS } from './sfxdesigns.js';
import { metaFor, CHANNEL_LOOPS, HAZARD_LOOPS, LOOP_GAIN } from './sfxmap.js';
import { Bed } from './beds.js';
import { attenuation, panFor, clamp, clamp01, num, RateLimiter, VoiceLedger, altitudeGain } from './mixmath.js';

const WORLD_CAP = 16, UI_CAP = 6;
const BURST_WINDOW = 1, BURST_MAX = 12;       // at most this many world sounds may START per second
const CHANNEL_HOLD = 0.15;                    // a channelled loop stops this long after the last sign of casting

export class SfxEngine {
  /** @param {import('./graph.js').AudioGraph} graph */
  constructor(graph) {
    this.g = graph; this.ctx = graph.ctx;
    this.kit = new SfxKit(graph);
    this.world = new VoiceLedger(WORLD_CAP);
    this.uiVoices = new VoiceLedger(UI_CAP);
    this.rate = new RateLimiter();
    this.starts = [];                           // start times of recent world sounds (burst limiter)
    this.key = 50;                              // the score's tonic (MIDI), so effects are in tune with it
    this.listener = { x: 0, z: 0, camDist: 600, R: 800, rightX: 1, rightZ: 0, alt: 0.3 };
    this.loops = {};
    for (const kind of Object.keys(LOOP_GAIN)) this.loops[kind] = new Bed(graph, kind, graph.world, LOOP_GAIN[kind]);
    this.loopTargets = {};
    for (const kind of Object.keys(LOOP_GAIN)) this.loopTargets[kind] = 0;
    this.channel = { kind: null, powerId: null, alive: 0 }; // the channelled power being held
    this.played = 0; this.suppressed = 0;
    this.scanT = 0;
    this._live = []; this._uiLive = [];        // voices whose buses are still connected
  }

  /**
   * Play a sound.
   * @param {string} id  an id of sfxmap.js (e.g. 'power:heal', 'beast:dragon', 'ui:click')
   * @param {{x?:number, z?:number, volume?:number, delay?:number, size?:number, step?:number}} [o]
   * @returns {boolean} whether a voice was started
   */
  play(id, o) {
    const meta = metaFor(id), design = DESIGNS[id];
    if (!meta || !design) return false;
    const ctx = this.ctx, now = ctx.currentTime;
    const opts = o || {};
    // rate limits: per id, and a global burst cap for world sounds
    const lastT = this.rate.last.get(id);
    if (!this.rate.ok(id, now, meta.min)) { this.suppressed++; return false; }
    const lite = lastT !== undefined && now - lastT < 0.45;
    if (!meta.ui) {
      const s = this.starts;
      while (s.length && now - s[0] > BURST_WINDOW) s.shift();
      if (s.length >= BURST_MAX && meta.prio < 8) { this.suppressed++; return false; }
      s.push(now);
    }
    // position → gain and pan
    let gain = meta.gain * clamp(num(opts.volume, 1), 0, 2), pan = 0, far = 0;
    const L = this.listener;
    const positional = !meta.ui && !meta.global && Number.isFinite(opts.x) && Number.isFinite(opts.z);
    if (positional) {
      const dx = opts.x - L.x, dz = opts.z - L.z, d = Math.hypot(dx, dz);
      const R = L.R * meta.far;
      const att = attenuation(d, R);
      far = 1 - att;
      gain *= Math.max(meta.floor, att) * (0.75 + 0.25 * altitudeGain(L.camDist));
      pan = panFor(dx, dz, L.rightX, L.rightZ, L.R);
      if (gain < 0.012) { this.suppressed++; return false; }
    }
    if (lite) gain *= 0.8;
    const ledger = meta.ui ? this.uiVoices : this.world;
    const t = now + 0.005 + clamp(num(opts.delay, 0), 0, 60);
    if (!ledger.admit(now, meta.prio, t)) { this.suppressed++; return false; }

    // voice bus: gain → pan → world/ui bus (+ send to the open-air reverb)
    const group = ctx.createGain(); group.gain.value = gain;
    let tail = group, panner = null;
    if (ctx.createStereoPanner && pan !== 0) { panner = ctx.createStereoPanner(); panner.pan.value = pan; group.connect(panner); tail = panner; }
    tail.connect(meta.ui ? this.g.ui : this.g.world);
    let send = null;
    if (meta.send > 0) { send = ctx.createGain(); send.gain.value = meta.send * (0.7 + 0.6 * far); tail.connect(send); send.connect(this.g.skyIn); }

    this.kit.begin();
    try {
      design(this.kit, group, t, { key: this.key, lite, far, size: num(opts.size, 1), step: num(opts.step, 0) });
    } catch (e) {
      console.warn('[audio] sfx design failed:', id, e);
    }
    const { srcs, end } = this.kit.finish();
    const voice = {
      start: t, end: Math.max(end, t + 0.05) + 0.05, prio: meta.prio,
      kill: (at) => {
        const k = Math.max(at, ctx.currentTime);
        try { group.gain.cancelScheduledValues(k); group.gain.setTargetAtTime(0, k, 0.015); } catch { /* finished */ }
        for (const s of srcs) { try { s.stop(k + 0.1); } catch { /* finished */ } }
        voice.end = k + 0.1;
      },
      free: () => { try { group.disconnect(); if (panner) panner.disconnect(); if (send) send.disconnect(); } catch { /* gone */ } },
    };
    ledger.add(voice);
    (meta.ui ? this._uiLive : this._live).push(voice);
    this.played++;
    return true;
  }

  /** Free the buses of finished voices. */
  _reap(now) {
    for (const list of [this._live, this._uiLive]) {
      let j = 0;
      for (let i = 0; i < list.length; i++) { const v = list[i]; if (v.end + 0.3 < now) v.free(); else list[j++] = v; }
      list.length = j;
    }
  }

  // ── channelled powers ──
  /** A channelled power began (or is still held): start / keep its loop. */
  channelPulse(powerId, x, z) {
    const kind = CHANNEL_LOOPS[powerId];
    if (!kind) return;
    const c = this.channel;
    c.kind = kind; c.powerId = powerId; c.alive = Math.max(c.alive, CHANNEL_HOLD);
    if (Number.isFinite(x) && Number.isFinite(z)) { c.x = x; c.z = z; }
  }

  /**
   * Per-frame upkeep.
   * @param {number} rdt real seconds   @param {object|null} state game state
   * @param {{paused:boolean, frameHold:number}} o  frameHold: seconds a held channel must survive (≥ a couple of frames at low fps)
   */
  update(rdt, state, o) {
    const now = this.ctx.currentTime, L = this.listener;
    this._reap(now);
    this.world.prune(now); this.uiVoices.prune(now);
    const targets = this.loopTargets;
    // hazards near the listener (scanned a few times a second)
    this.scanT -= rdt;
    if (this.scanT <= 0) {
      this.scanT = 0.25;
      for (const k in targets) targets[k] = 0;
      const hz = (state && state.hazards) || [];
      for (let i = 0; i < hz.length; i++) {
        const h = hz[i], map = HAZARD_LOOPS[h.kind];
        if (!map) continue;
        const d = Math.max(0, Math.hypot(num(h.x) - L.x, num(h.z) - L.z) - num(h.r, 0));
        const lv = map[1] * attenuation(d, L.R * 1.5) * clamp(num(h.power, 1), 0.4, 1.3);
        if (lv > targets[map[0]]) targets[map[0]] = lv;
      }
    }
    // the channelled loop lives while casting continues
    const c = this.channel;
    if (c.kind) {
      c.alive -= rdt;
      if (c.alive <= -Math.max(0, num(o.frameHold, 0))) { c.kind = null; c.powerId = null; }
    }
    const pausedLoops = o.paused ? 0 : 1; // world loops stop gracefully on pause (a held channel keeps sounding: casting works while paused)
    for (const kind in this.loops) {
      let lv = targets[kind] * pausedLoops;
      if (c.kind === kind) lv = Math.max(lv, 1);
      this.loops[kind].set(clamp01(lv), now, c.kind === kind ? 0.08 : 0.5);
    }
  }

  /** Is a channelled loop currently sounding? */
  get channelling() { return this.channel.kind; }

  /** Stop everything (state replaced). */
  reset() {
    const now = this.ctx.currentTime;
    this.world.clear(now);
    for (const k in this.loops) this.loops[k].kill();
    for (const k in this.loopTargets) this.loopTargets[k] = 0;
    this.channel.kind = null; this.channel.powerId = null; this.channel.alive = 0;
    this.rate.reset(); this.starts.length = 0;
  }
}
