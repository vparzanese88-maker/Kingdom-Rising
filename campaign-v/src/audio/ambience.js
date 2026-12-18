// AMBIENCE — the continuous sound of the world under the god's gaze, synthesized from filtered noise and tones and
// driven by state and by where the camera is: wind (weather + altitude), surf near coasts, rain, fire near burning
// things, birds by day and crickets/owls by night near the ground, the murmur of the city (voices, hammers, temple
// bells in later ages), the hum of the aether age, and the sub-rumble of the god's own presence when zoomed far out.
import { heightAt } from '../sim/world.js';
import { Bed } from './beds.js';
import { clamp, clamp01, num, attenuation, approach } from './mixmath.js';
import { midiToFreq } from './theory.js';

/**
 * Pure: how "coastal" a listening point is, 0..1. Samples the heightfield on two rings: the surf is loudest where
 * land and water meet (half the samples wet); open sea keeps a soft swell; inland is silent.
 */
export function coastFactor(world, x, z, radius) {
  if (!world || !world.height) return 0;
  let wet = 0, n = 0;
  const sea = num(world.seaLevel, 0) + 0.15;
  for (let ring = 1; ring <= 2; ring++) {
    const r = radius * ring * 0.5;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + ring * 0.39;
      if (heightAt(world, x + Math.cos(a) * r, z + Math.sin(a) * r) <= sea) wet++;
      n++;
    }
  }
  const w = wet / n;
  const centreWet = heightAt(world, x, z) <= sea;
  const edge = 4 * w * (1 - w);                 // 1 at the shoreline
  return clamp01(Math.max(edge, centreWet ? 0.35 : 0) * (w > 0 ? 1 : 0));
}

/** Pure: the bed levels (0..1) for a listener snapshot. Exposed for tests and for the offline verification render. */
export function ambienceLevels(s) {
  const alt = clamp01(num(s.alt, 0)), ground = clamp01(num(s.ground, 0)), night = clamp01(num(s.night, 0)), rain = clamp01(num(s.rain, 0));
  const windN = clamp01(num(s.wind, 3) / 20), storm = clamp01(num(s.storm, 0)), near = clamp01(num(s.cityNear, 0));
  const dry = 1 - clamp01(rain * 1.6);
  const cold = num(s.temp, 18) < 6 || num(s.snow, 0) > 0.2 ? 0.25 : 1;
  const city = clamp01(Math.pow(clamp01(num(s.pop, 0) / 300), 0.6) * near * (1 - 0.7 * alt) * (0.35 + 0.65 * (1 - night)));
  return {
    wind: clamp01((0.07 + 0.5 * Math.pow(windN, 1.2)) * (0.5 + 0.5 * alt) + 0.25 * storm),
    sea: clamp01(num(s.coast, 0) * (1 - 0.6 * alt)),
    rain: clamp01(Math.pow(rain, 0.8)),
    heavy: clamp01((rain - 0.55) / 0.45),
    fire: clamp01(num(s.fire, 0)),
    birds: clamp01((1 - night) * ground * (s.onLand ? 1 : 0.15) * dry * cold),
    crickets: clamp01(night * ground * (s.onLand ? 1 : 0) * dry * cold),
    owls: clamp01(night * ground * (s.onLand ? 1 : 0) * dry),
    city,
    aether: num(s.age, 0) >= 5 ? clamp01(0.25 + 0.75 * near) * 0.8 : 0,
    presence: clamp01((num(s.camDist, 0) - 900) / 1400),
  };
}

// Bed gains at level 1 (linear). Tuned from offline renders so the beds sit well under music and SFX.
const BED_GAIN = { wind: 0.8, sea: 0.3, rain: 0.22, fire: 0.4, city: 0.26, aether: 0.05, presence: 0.12, crickets: 0.07 };

export class Ambience {
  /** @param {import('./graph.js').AudioGraph} graph */
  constructor(graph) {
    this.g = graph; this.ctx = graph.ctx;
    this.beds = {};
    for (const k of Object.keys(BED_GAIN)) this.beds[k] = new Bed(graph, k, graph.ambience, BED_GAIN[k]);
    this.levels = ambienceLevels({ alt: 0, ground: 0, night: 0, rain: 0, wind: 0, storm: 0, coast: 0, fire: 0, onLand: true, pop: 0, cityNear: 0, age: 0, camDist: 0, temp: 18, snow: 0 });
    this.snap = { alt: 0.5, ground: 0.5, night: 0, rain: 0, wind: 3, storm: 0, coast: 0, fire: 0, onLand: true, pop: 0, cityNear: 0, age: 0, camDist: 600, temp: 18, snow: 0 };
    this.env = { gust: 0.5, windN: 0.2, alt: 0.5, heavy: 0, tonicHz: 587.33 };
    this.clock = 0; this.scanT = 0; this.setT = 0;
    this.birdT = 2; this.owlT = 12; this.hammerT = 3; this.bellT = 25;
    this.duck = 1;
  }

  /**
   * Gather the listener snapshot from the game. Heavy scans (hazards, buildings, coast) run ~3 times a second.
   * @param {object} L  listener {x, z, camDist, alt, ground, R}
   */
  _scan(state, L, night) {
    const s = this.snap, w = state.weather || {};
    s.alt = L.alt; s.ground = L.ground; s.camDist = L.camDist; s.night = night;
    s.rain = num(w.rain, 0); s.wind = num(w.wind, 3); s.snow = num(w.snow, 0); s.temp = num(w.temp, 18);
    s.storm = w.kind === 'storm' ? 1 : 0;
    const world = state.world;
    s.coast = coastFactor(world, L.x, L.z, 90 + L.camDist * 0.35);
    s.onLand = world && world.height ? heightAt(world, L.x, L.z) > num(world.seaLevel, 0) + 0.15 : true;
    let fire = 0;
    const hz = state.hazards || [];
    for (let i = 0; i < hz.length; i++) {
      const h = hz[i];
      const k = h.kind === 'fire' || h.kind === 'firestorm' ? 1 : h.kind === 'lava' || h.kind === 'volcano' ? 0.6 : 0;
      if (k) fire += k * attenuation(Math.max(0, Math.hypot(h.x - L.x, h.z - L.z) - num(h.r, 0)), L.R) * clamp(num(h.power, 1), 0.3, 1.5);
    }
    const bs = state.buildings || [];
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      if (b.status === 'burning') fire += 0.5 * clamp(num(b.fire, 0.6), 0.2, 1) * attenuation(Math.hypot(b.x - L.x, b.z - L.z), L.R);
    }
    s.fire = clamp01(fire);
    const civ = state.civ || {};
    s.pop = civ.alive === false ? 0 : num(civ.stats && civ.stats.pop, 0);
    s.age = num(civ.age, 0);
    const c = civ.center || { x: 0, z: 0 };
    s.cityNear = attenuation(Math.max(0, Math.hypot(num(c.x) - L.x, num(c.z) - L.z) - num(civ.radius, 40)), L.R * 0.8);
  }

  /**
   * @param {number} rdt  real seconds
   * @param {object} state game state (may be null)
   * @param {object} L    listener
   * @param {{night:number, paused:boolean, tonic:number}} o
   */
  update(rdt, state, L, o) {
    const now = this.ctx.currentTime;
    this.clock += rdt;
    this.scanT -= rdt;
    if (state && this.scanT <= 0) { this.scanT = 0.33; this._scan(state, L, o.night); this.levels = ambienceLevels(this.snap); }
    this.duck = approach(this.duck, o.paused ? 0.25 : 1, rdt, 0.4);
    this.setT -= rdt;
    if (this.setT <= 0) { this.setT = 0.1; this.applyLevels(now, this.duck, o.tonic); }
    if (o.paused) return;
    // ── scheduled little lives ──
    const lv = this.levels;
    if (lv.birds > 0.05) { this.birdT -= rdt * lv.birds; if (this.birdT <= 0) { this.birdT = 0.8 + Math.random() * 3.2; this._bird(now + 0.02, lv.birds); } }
    if (lv.owls > 0.2) { this.owlT -= rdt; if (this.owlT <= 0) { this.owlT = 9 + Math.random() * 16; this._owl(now + 0.02, lv.owls); } }
    if (lv.city > 0.08 && this.snap.night < 0.5) { this.hammerT -= rdt * (0.4 + lv.city); if (this.hammerT <= 0) { this.hammerT = 0.9 + Math.random() * 3; this._hammer(now + 0.02, lv.city, this.snap.age); } }
    if (lv.city > 0.12 && this.snap.age >= 3) { this.bellT -= rdt; if (this.bellT <= 0) { this.bellT = 22 + Math.random() * 26; this._templeBell(now + 0.05, lv.city, this.snap.age, o.tonic); } }
  }

  /** Push the current levels to the beds (lazily building / tearing them down) and feed their modulation. */
  applyLevels(now, duck = 1, tonic = 50) {
    const lv = this.levels, e = this.env, c = this.clock, d = duck;
    e.gust = 0.5 + 0.5 * (Math.sin(c * 0.31) + 0.6 * Math.sin(c * 0.73 + 1.3) + 0.3 * Math.sin(c * 1.7 + 2)) / 1.9;
    e.windN = clamp01(this.snap.wind / 20); e.alt = this.snap.alt; e.heavy = lv.heavy;
    e.tonicHz = midiToFreq(clamp(num(tonic, 50), 40, 60) + 24);
    this.beds.wind.set(lv.wind * d, now, 0.8, e);
    this.beds.sea.set(lv.sea * d, now, 1.2, e);
    this.beds.rain.set(lv.rain * d, now, 1.0, e);
    this.beds.fire.set(lv.fire * d, now, 0.6, e);
    this.beds.city.set(lv.city * d, now, 1.5, e);
    this.beds.aether.set(lv.aether * d, now, 2, e);
    this.beds.presence.set(lv.presence * d, now, 1.5, e);
    this.beds.crickets.set(lv.crickets * d, now, 2, e);
  }

  _dest(pan, gain) {
    const ctx = this.ctx, g = ctx.createGain(); g.gain.value = gain;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(this.g.ambience); } else g.connect(this.g.ambience);
    return g;
  }
  _free(node, src) { src.onended = () => { try { node.disconnect(); } catch { /* gone */ } }; }

  /** Birdsong: a short phrase of swept sine chirps; three "species" by register and figure. */
  _bird(t, level) {
    const ctx = this.ctx, dest = this._dest(Math.random() * 1.6 - 0.8, 0.09 * (0.4 + 0.6 * level) * (0.5 + Math.random() * 0.5));
    const species = Math.floor(Math.random() * 3);
    const base = [2600, 3600, 1900][species] * (0.85 + Math.random() * 0.3);
    const notes = [2 + Math.floor(Math.random() * 4), 4 + Math.floor(Math.random() * 5), 2][species];
    const o = ctx.createOscillator(); o.type = 'sine';
    const g = ctx.createGain(); g.gain.value = 0;
    o.connect(g); g.connect(dest);
    let at = t;
    for (let i = 0; i < notes; i++) {
      const len = [0.09, 0.045, 0.22][species] * (0.8 + Math.random() * 0.4);
      const f0 = base * (1 + (Math.random() - 0.5) * 0.25), f1 = f0 * [1.35, 0.8, 0.72][species];
      o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + len);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + len * 0.25); g.gain.linearRampToValueAtTime(0, at + len);
      at += len + [0.06, 0.03, 0.14][species] * (0.7 + Math.random() * 0.8);
    }
    o.start(t); o.stop(at + 0.05);
    this._free(dest, o);
  }

  /** Owl: two soft low hoots. */
  _owl(t, level) {
    const ctx = this.ctx, dest = this._dest(Math.random() * 1.4 - 0.7, 0.07 * level);
    const o = ctx.createOscillator(); o.type = 'sine';
    const f = 330 + Math.random() * 70;
    const g = ctx.createGain(); g.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    o.connect(lp); lp.connect(g); g.connect(dest);
    let at = t;
    for (const len of [0.22, 0.5]) {
      o.frequency.setValueAtTime(f * 1.04, at); o.frequency.setTargetAtTime(f * 0.94, at, len * 0.5);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + 0.05); g.gain.setTargetAtTime(0, at + len * 0.6, len * 0.2);
      at += len + 0.22;
    }
    o.start(t); o.stop(at + 0.4);
    this._free(dest, o);
  }

  /** A distant hammer: wood on stone in the early ages, iron ringing later. */
  _hammer(t, level, age) {
    const ctx = this.ctx, dest = this._dest(Math.random() * 1.2 - 0.6, 0.06 * (0.4 + level));
    const taps = 1 + Math.floor(Math.random() * 3);
    const ring = age >= 1 ? 1700 + Math.random() * 900 : 520 + Math.random() * 200;
    const ns = this.g.noiseSource('white');
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = ring; bp.Q.value = age >= 1 ? 9 : 3;
    const g = ctx.createGain(); g.gain.value = 0;
    ns.connect(bp); bp.connect(g); g.connect(dest);
    let at = t;
    for (let i = 0; i < taps; i++) {
      g.gain.setValueAtTime(1.6, at); g.gain.setTargetAtTime(0, at, age >= 1 ? 0.03 : 0.018);
      at += 0.28 + Math.random() * 0.12;
    }
    ns.start(t, this.g.noiseOffset('white')); ns.stop(at + 0.2);
    this._free(dest, ns);
  }

  /** A temple bell (marble age) or gong (wonders and after), tuned to the score's tonic. */
  _templeBell(t, level, age, tonic) {
    const ctx = this.ctx, dest = this._dest(Math.random() * 0.8 - 0.4, 0.1 * (0.4 + level));
    const src = ctx.createBufferSource();
    const midi = clamp(num(tonic, 50), 40, 60) + (age >= 4 ? 0 : 12);
    src.buffer = this.g.struck(midi, age >= 4 && Math.random() < 0.5 ? 'gong' : 'bell');
    src.connect(dest);
    const send = ctx.createGain(); send.gain.value = 0.5; dest.connect(send); send.connect(this.g.skyIn);
    src.start(t);
    src.onended = () => { try { dest.disconnect(); send.disconnect(); } catch { /* gone */ } };
  }

  /** Drop every bed (state replaced). They rebuild on demand. */
  reset() { for (const k of Object.keys(this.beds)) this.beds[k].kill(); this.scanT = 0; this.setT = 0; }
}
