// THE MUSIC ENGINE — the realtime side of the score: a look-ahead scheduler on the AudioContext clock. Each time it
// is pumped it asks the composer for as many whole bars as fit before the horizon and hands every note to the
// orchestra with its exact start time, so timing never depends on frame rate or timers. Mood layers ride the role
// faders continuously; stingers (fanfare, flourish, endings) play over a ducked score.
import { Composer } from './composer.js';
import { Orchestra } from './orchestra.js';
import { ROLES } from './palettes.js';
import * as stingers from './stingers.js';

export class MusicEngine {
  /**
   * @param {import('./graph.js').AudioGraph} graph
   * @param {number} seed  score seed (the same seed and the same world events give the same music)
   */
  constructor(graph, seed = 1) {
    this.g = graph; this.ctx = graph.ctx;
    this.orch = new Orchestra(graph);
    this.composer = new Composer(seed);
    this.spec = null;
    this.nextBarTime = 0; this.started = false;
    this.lastBar = null;              // info of the most recently scheduled bar (key, metre, tempo)
    this.duckUntil = 0;
    this.barsScheduled = 0;
  }

  /** The score the director wants from the next bar line on. */
  setSpec(spec) { this.spec = spec; }

  /** Tonic (MIDI) and mode of the music now sounding — sound effects tune themselves to it. */
  get key() { return this.lastBar ? this.lastBar.tonic : (this.spec ? this.spec.tonic : 50); }
  get mode() { return this.lastBar ? this.lastBar.mode : (this.spec ? this.spec.mode : 'dorian'); }

  /** Ride the role faders toward the spec's layer levels (call every frame; cheap when nothing changed). */
  updateLevels() {
    const spec = this.spec;
    if (!spec) return;
    const now = this.ctx.currentTime, tau = spec.urgent ? 0.35 : 0.9;
    for (const r of ROLES) this.orch.setRoleLevel(r, spec.roles[r] ? spec.roles[r].level : 0, now, tau);
    if (this.duckUntil && now > this.duckUntil) { this.duckUntil = 0; this.orch.setDuck(1, now, 1.2); }
  }

  /**
   * Schedule every bar that starts before `until` (context time). Realtime: call with currentTime + look-ahead
   * every frame; offline: call once with the length of the render.
   */
  pump(until) {
    if (!this.spec) return;
    const now = this.ctx.currentTime;
    if (!this.started || this.nextBarTime < now - 0.3) { this.nextBarTime = now + 0.1; this.started = true; } // first bar, or resuming after a suspension
    let guard = 0;
    while (this.nextBarTime < until && guard++ < 64) {
      const bar = this.composer.nextBar(this.spec);
      const t0 = this.nextBarTime;
      for (let i = 0; i < bar.events.length; i++) this.orch.note(bar.events[i], t0 + bar.events[i].t);
      this.lastBar = bar;
      this.nextBarTime = t0 + bar.duration;
      this.barsScheduled++;
    }
  }

  /**
   * Play a stinger over the score. kind: 'fanfare' | 'levelUp' | 'triumph' | 'elegy' | 'lament'.
   * opts: {age?, dark?}. Returns its duration in seconds.
   */
  stinger(kind, opts = {}) {
    const fn = stingers[kind];
    if (!fn) return 0;
    const now = this.ctx.currentTime;
    const s = fn({ tonic: this.key, mode: this.mode, age: opts.age || 0, dark: !!opts.dark });
    const t0 = now + 0.06;
    for (const e of s.events) this.orch.note(e, t0 + e.t);
    const long = s.duration > 10;
    this.orch.setDuck(long ? 0.12 : kind === 'levelUp' ? 0.55 : 0.3, now, 0.35);
    this.duckUntil = Math.max(this.duckUntil, t0 + s.duration - (long ? 2.5 : 1));
    return s.duration;
  }

  /** A new world: new composer (new seed), start again from the theme. Notes already scheduled ring out. */
  reset(seed) {
    this.composer = new Composer(seed);
    this.lastBar = null;
  }

  /** Stop every sounding and scheduled note (context about to be suspended for a long time). */
  silence() { this.orch.panic(); this.started = false; }
}
