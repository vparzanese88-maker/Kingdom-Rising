// THE ORCHESTRA — synthesized instrument voices on the Web Audio API. No samples: bowed strings are detuned banks
// of a band-limited string wave through body-resonance filters; horns and brass open their filters as they get
// louder; the flute has breath in it; the aulos is two reeds beating; the choir is a glottal wave through vowel
// formant banks; lyre and harp are Karplus-Strong strings; bells are additive; drums are tuned membranes and noise.
//
// Signal path of a note:  oscillators/buffers → [voice filter] → envelope → ROLE fader → SECTION (shared body EQ /
// formants, level, pan) → music bus  (+ send → the stone-hall reverb).
// Role faders ("melody", "pad", …) are what the score's mood layers ride; sections are the seats of the orchestra.
import { midiToFreq } from './theory.js';
import { velToGain, clamp, VoiceLedger } from './mixmath.js';

// Seat, reverb send, level and the shared resonant body of every section. chain: [type, freq, Q, gainDb]
const SECTIONS = {
  strings: { pan: -0.25, send: 0.34, level: 0.3, chain: [['peaking', 290, 1, 3], ['peaking', 2600, 1.2, 2.5], ['lowpass', 7200, 0.5, 0]], vib: [5.3, 5] },
  trem: { pan: -0.1, send: 0.3, level: 0.3, chain: [['peaking', 290, 1, 3], ['peaking', 2800, 1.2, 3], ['lowpass', 7600, 0.5, 0]], trem: [13.5, 0.72] },
  pizz: { pan: 0.2, send: 0.26, level: 0.5, chain: [['peaking', 220, 1, 3], ['lowpass', 5000, 0.5, 0]] },
  cello: { pan: 0.25, send: 0.36, level: 0.42, chain: [['peaking', 190, 1.2, 4], ['peaking', 420, 1.5, 2.5], ['peaking', 1500, 1.2, 2], ['lowpass', 5200, 0.5, 0]], vib: [5.4, 11] },
  horn: { pan: -0.3, send: 0.42, level: 0.39, chain: [['peaking', 450, 1, 3], ['lowpass', 3400, 0.6, 0]], vib: [4.8, 3] },
  brass: { pan: 0.3, send: 0.32, level: 0.44, chain: [['peaking', 1200, 1, 3], ['lowpass', 6000, 0.6, 0]] },
  flute: { pan: -0.12, send: 0.38, level: 0.36, chain: [['lowpass', 7000, 0.5, 0]], vib: [5, 9] },
  boneflute: { pan: 0.1, send: 0.46, level: 0.42, chain: [['peaking', 1800, 2, 3], ['lowpass', 6000, 0.5, 0]], vib: [4.2, 14] },
  aulos: { pan: 0.15, send: 0.28, level: 0.3, chain: [['highpass', 240, 0.7, 0], ['peaking', 1300, 2, 6], ['peaking', 2700, 3, 4], ['lowpass', 6500, 0.5, 0]] },
  lyre: { pan: 0.35, send: 0.3, level: 0.74, chain: [['peaking', 400, 1, 2], ['highshelf', 5000, 0, -3]] },
  harp: { pan: -0.4, send: 0.38, level: 0.74, chain: [['peaking', 250, 1, 2]] },
  choirF: { pan: -0.15, send: 0.5, level: 0.95, formants: 'F', vib: [5.6, 14] },
  choirM: { pan: 0.15, send: 0.5, level: 2.8, formants: 'M', vib: [5.1, 12] },
  timp: { pan: 0.12, send: 0.3, level: 0.42 },
  drum: { pan: -0.05, send: 0.2, level: 0.72 },
  bigdrum: { pan: 0, send: 0.25, level: 0.44 },
  cym: { pan: -0.3, send: 0.3, level: 0.64 },
  sistrum: { pan: 0.4, send: 0.25, level: 0.8 },
  bell: { pan: 0.3, send: 0.5, level: 0.56 },
  glass: { pan: 0.1, send: 0.55, level: 0.5 },
};

// Vowel formants [freq, gain, Q] for the choir sections (female / male registers).
const FORMANTS = {
  F: { aah: [[800, 1, 7], [1150, 0.5, 9], [2900, 0.14, 12], [3900, 0.06, 12]], ooh: [[350, 1, 5], [700, 0.35, 8], [2700, 0.03, 12], [3600, 0.015, 12]] },
  M: { aah: [[650, 1, 6], [1080, 0.5, 9], [2650, 0.13, 12], [2900, 0.05, 12]], ooh: [[300, 1, 5], [620, 0.3, 8], [2400, 0.03, 12], [2700, 0.012, 12]] },
};

// Sustained oscillator voices. oscs: [detuneCents, gain] · a/d/s/r envelope · fMul: voice low-pass cutoff = freq × fMul
// (opened further by velocity, clamped to [fMin, fMax]) · fEnv: the cutoff sweeps open with the attack (brass) ·
// breath: [gain, bandpass centre as a multiple of freq, chiff amount] · scoop: starting detune in cents · vibDelay s.
const TONAL = {
  strings: { wave: 'string', oscs: [[-9, 1], [4, 1], [13, 0.8]], a: 0.22, d: 0.5, s: 0.85, r: 0.42, fMul: 4.5, fMin: 700, fMax: 6500 },
  trem: { wave: 'string', oscs: [[-8, 1], [9, 1]], a: 0.05, d: 0.3, s: 0.9, r: 0.22, fMul: 5.5, fMin: 900, fMax: 7000 },
  pizz: { wave: 'string', oscs: [[0, 1], [6, 0.5]], a: 0.004, perc: 0.3, r: 0.1, fMul: 7, fMin: 500, fMax: 5000, fEnv: 0.07 },
  cello: { wave: 'string', oscs: [[-4, 1], [5, 0.9]], a: 0.09, d: 0.3, s: 0.9, r: 0.3, fMul: 5, fMin: 500, fMax: 4800, vibDelay: 0.22 },
  horn: { wave: 'horn', oscs: [[-3, 1], [4, 0.8]], a: 0.07, d: 0.25, s: 0.85, r: 0.25, fMul: 3.2, fMin: 350, fMax: 3200, fEnv: 0.12 },
  brass: { wave: 'brassy', oscs: [[-5, 1], [6, 0.9]], a: 0.04, d: 0.2, s: 0.8, r: 0.18, fMul: 5.5, fMin: 400, fMax: 5600, fEnv: 0.09, scoop: -30 },
  flute: { wave: 'flute', oscs: [[0, 1]], a: 0.06, d: 0.2, s: 0.9, r: 0.18, breath: [0.1, 2.2, 0.3], vibDelay: 0.28 },
  boneflute: { wave: 'flute', oscs: [[0, 1], [11, 0.22]], a: 0.09, d: 0.25, s: 0.85, r: 0.3, breath: [0.26, 1.9, 0.5], scoop: -45, vibDelay: 0.4 },
  aulos: { wave: 'reed', oscs: [[-7, 1], [8, 1]], a: 0.03, d: 0.1, s: 0.9, r: 0.12, fMul: 7, fMin: 1200, fMax: 6500 },
  choirF: { wave: 'voice', oscs: [[-10, 1], [3, 1], [12, 0.9]], a: 0.35, d: 0.5, s: 0.9, r: 0.6, breath: [0.05, 0, 0] },
  choirM: { wave: 'voice', oscs: [[-9, 1], [2, 1], [11, 0.9]], a: 0.4, d: 0.5, s: 0.9, r: 0.65, breath: [0.04, 0, 0] },
};
const PRIORITY = { melody: 5, stinger: 5, bass: 4, perc: 4, brass: 3, choir: 3, pad: 3, drone: 3, counter: 2, trem: 2, pluck: 2, bells: 1 };

export const INSTRUMENTS = Object.keys(SECTIONS);

export class Orchestra {
  /**
   * @param {import('./graph.js').AudioGraph} graph
   * @param {{cap?:number}} [opts]  cap: simultaneous music voices (default 30)
   */
  constructor(graph, opts = {}) {
    this.g = graph; this.ctx = graph.ctx;
    this.sections = new Map();
    this.roleGains = new Map();   // "role:inst" → GainNode
    this.roleLevels = {};         // role → current target level
    this.duck = 1;                // score ducking factor while a stinger plays
    this.ledger = new VoiceLedger(opts.cap ?? 30);
    this.notesPlayed = 0;
  }

  // ── sections ──
  _section(name) {
    let s = this.sections.get(name);
    if (s) return s;
    const def = SECTIONS[name] || SECTIONS.strings, ctx = this.ctx;
    const input = ctx.createGain();
    let tail = input;
    s = { name, def, input, vib: null, formants: null, vowel: 'aah' };
    if (def.formants) {
      // parallel vowel formant bank
      const bank = FORMANTS[def.formants];
      const mix = ctx.createGain();
      s.formants = bank.aah.map(([f, gain, q]) => {
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
        const fg = ctx.createGain(); fg.gain.value = gain;
        input.connect(bp); bp.connect(fg); fg.connect(mix);
        return { bp, fg };
      });
      tail = mix;
    } else if (def.chain) {
      for (const [type, f, q, db] of def.chain) {
        const bq = ctx.createBiquadFilter(); bq.type = type; bq.frequency.value = f; bq.Q.value = q || 0.7; bq.gain.value = db || 0;
        tail.connect(bq); tail = bq;
      }
    }
    if (def.trem) { // bowed tremolo: a fast amplitude flutter shared by the whole section
      const tg = ctx.createGain(); tg.gain.value = 1 - def.trem[1] * 0.5;
      const lfo = ctx.createOscillator(); lfo.type = 'triangle'; lfo.frequency.value = def.trem[0];
      const depth = ctx.createGain(); depth.gain.value = def.trem[1] * 0.5;
      lfo.connect(depth); depth.connect(tg.gain); lfo.start();
      tail.connect(tg); tail = tg;
    }
    const out = ctx.createGain(); out.gain.value = def.level;
    tail.connect(out);
    let panned = out;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = def.pan; out.connect(p); panned = p; }
    panned.connect(this.g.music);
    const send = ctx.createGain(); send.gain.value = def.send;
    panned.connect(send); send.connect(this.g.hallIn);
    if (def.vib) { // one vibrato LFO per section; voices tap it (through their own depth for a delayed onset)
      const lfo = ctx.createOscillator(); lfo.frequency.value = def.vib[0];
      const depth = ctx.createGain(); depth.gain.value = def.vib[1];
      lfo.connect(depth); lfo.start();
      s.vib = depth;
    }
    s.out = out;
    this.sections.set(name, s);
    return s;
  }

  _roleGain(role, inst) {
    const key = role + ':' + inst;
    let g = this.roleGains.get(key);
    if (!g) {
      g = this.ctx.createGain();
      g.gain.value = role === 'stinger' ? 1 : Math.pow(this.roleLevels[role] ?? 1, 0.75) * this.duck;
      g.connect(this._section(inst).input);
      this.roleGains.set(key, g);
    }
    return g;
  }

  /** Ride a role's fader (the score's mood layers). level 0..1; tau seconds. */
  setRoleLevel(role, level, time, tau = 0.8) {
    const lv = clamp(level, 0, 1);
    if (this.roleLevels[role] !== undefined && Math.abs(this.roleLevels[role] - lv) < 0.004) return;
    this.roleLevels[role] = lv;
    const gain = Math.pow(lv, 0.75) * this.duck;
    for (const [key, g] of this.roleGains) if (key.startsWith(role + ':')) g.gain.setTargetAtTime(gain, time, tau);
  }

  /** Duck the whole score (every role except stingers) to `factor` — used while a fanfare or an ending plays over it. */
  setDuck(factor, time, tau = 0.5) {
    this.duck = clamp(factor, 0, 1);
    for (const [key, g] of this.roleGains) {
      const role = key.slice(0, key.indexOf(':'));
      if (role !== 'stinger') g.gain.setTargetAtTime(Math.pow(this.roleLevels[role] ?? 1, 0.75) * this.duck, time, tau);
    }
  }

  /** Morph a choir section's vowel (formant frequencies and gains glide). */
  _setVowel(sec, vowel, t) {
    if (!sec.formants || sec.vowel === vowel) return;
    const bank = FORMANTS[sec.def.formants][vowel] || FORMANTS[sec.def.formants].aah;
    for (let i = 0; i < sec.formants.length; i++) {
      const [f, gain, q] = bank[i];
      sec.formants[i].bp.frequency.setTargetAtTime(f, t, 0.25);
      sec.formants[i].bp.Q.setTargetAtTime(q, t, 0.25);
      sec.formants[i].fg.gain.setTargetAtTime(gain, t, 0.25);
    }
    sec.vowel = vowel;
  }

  /**
   * Play one note. e: {role, inst, midi, dur, vel, art?, vowel?}; `when` absolute context time.
   * Returns the time the voice falls silent (0 if it was dropped by the polyphony cap).
   */
  note(e, when) {
    const ctx = this.ctx, now = ctx.currentTime;
    const t = Math.max(when, now + 0.002);
    const inst = SECTIONS[e.inst] ? e.inst : 'strings';
    const prio = PRIORITY[e.role] ?? 2;
    if (!this.ledger.admit(now, prio, t)) return 0;
    const dest = this._roleGain(e.role, inst);
    const sec = this._section(inst);
    if (e.vowel) this._setVowel(sec, e.vowel, t);
    const vel = clamp(Number.isFinite(e.vel) ? e.vel : 0.6, 0.02, 1);
    const dur = clamp(Number.isFinite(e.dur) ? e.dur : 0.5, 0.02, 30);
    const midi = Number.isFinite(e.midi) ? e.midi : 60;
    let voice;
    switch (inst) {
      case 'lyre': case 'harp': voice = this._pluck(dest, inst, midi, t, vel); break;
      case 'bell': case 'glass': voice = this._struck(dest, inst, midi, t, vel); break;
      case 'timp': voice = this._timp(dest, midi, t, vel, e.art === 'roll'); break;
      case 'drum': voice = this._frameDrum(dest, t, vel, e.art === 'tek'); break;
      case 'bigdrum': voice = this._bigDrum(dest, t, vel); break;
      case 'cym': voice = this._cymbal(dest, t, vel, dur); break;
      case 'sistrum': voice = this._sistrum(dest, t, vel); break;
      default: voice = this._tonal(dest, sec, TONAL[inst] || TONAL.strings, midiToFreq(midi), t, dur, vel, e.art); break;
    }
    voice.start = t; voice.prio = prio;
    this.ledger.add(voice);
    this.notesPlayed++;
    return voice.end;
  }

  /** Build a voice record: `env` is the node whose gain is faded if the voice is stolen; `srcs` are stopped. */
  _voice(env, srcs, end) {
    const v = { env, srcs, end, start: 0, prio: 0, kill: null };
    v.kill = (at) => {
      const t = Math.max(at, this.ctx.currentTime);
      try { env.gain.cancelScheduledValues(t); env.gain.setTargetAtTime(0, t, 0.012); } catch { /* already finished */ }
      for (const s of srcs) { try { s.stop(t + 0.08); } catch { /* not started or already stopped */ } }
      v.end = t + 0.08;
    };
    // release the graph when the last source ends (sources end themselves at their scheduled stop)
    const last = srcs[srcs.length - 1];
    if (last) last.onended = () => { try { env.disconnect(); } catch { /* gone */ } };
    return v;
  }

  // ── sustained voices: strings, cello, horn, brass, flutes, aulos, choir ──
  _tonal(dest, sec, def, freq, t, dur, vel, art) {
    const ctx = this.ctx;
    const peak = velToGain(vel);
    let a = def.a, r = def.r, s = def.s ?? 0.85;
    if (art === 'soft') a *= 1.8;
    else if (art === 'swell') { a = clamp(dur * 0.6, a, 1.6); s = 1; }
    else if (art === 'stab') { a = Math.min(a, 0.025); r = 0.14; }
    else if (art === 'stac') { a = Math.min(a, 0.03); r = 0.12; }
    const env = ctx.createGain(); env.gain.value = 0;
    env.connect(dest);
    let hold = Math.max(dur, a + 0.01), stop;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(peak, t + a);
    if (def.perc) { // plucked/struck envelope: no sustain
      const dec = def.perc * (0.7 + 0.6 * Math.pow(220 / freq, 0.3));
      env.gain.setTargetAtTime(0, t + a, dec / 3);
      stop = t + a + dec * 2.2;
    } else {
      if (hold > a + 0.03 && s < 1) env.gain.setTargetAtTime(peak * s, t + a, (def.d || 0.3) / 3);
      env.gain.setTargetAtTime(0, t + hold, r / 4);
      stop = t + hold + r * 1.5;
    }
    // voice filter: brightness follows loudness, and (for brass) follows the attack
    let head = env;
    if (def.fMul) {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6;
      const open = clamp(freq * def.fMul * (0.45 + 0.75 * vel), def.fMin, def.fMax);
      if (def.fEnv) {
        const closed = clamp(freq * 1.2, 200, open);
        lp.frequency.setValueAtTime(def.perc ? open : closed, t);
        if (def.perc) lp.frequency.setTargetAtTime(closed, t + 0.005, def.fEnv);
        else lp.frequency.setTargetAtTime(open, t, Math.max(def.fEnv, a * 0.6));
      } else lp.frequency.value = open;
      lp.connect(env); head = lp;
    }
    const srcs = [];
    // delayed vibrato: this voice's tap on the section LFO fades in
    let vibTap = null;
    if (sec.vib) {
      if (def.vibDelay) {
        vibTap = ctx.createGain(); vibTap.gain.value = 0;
        vibTap.gain.setValueAtTime(0, t + def.vibDelay * 0.5);
        vibTap.gain.linearRampToValueAtTime(1, t + def.vibDelay * 0.5 + 0.35);
        sec.vib.connect(vibTap);
      } else vibTap = sec.vib;
    }
    let norm = 0;
    for (const o of def.oscs) norm += o[1];
    for (const [cents, og] of def.oscs) {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(this.g.waves[def.wave] || this.g.waves.string);
      osc.frequency.value = freq;
      const det = cents + (Math.random() - 0.5) * 4;
      if (def.scoop) { osc.detune.setValueAtTime(det + def.scoop, t); osc.detune.setTargetAtTime(det, t, 0.03); } else osc.detune.value = det;
      if (vibTap) vibTap.connect(osc.detune);
      const og2 = ctx.createGain(); og2.gain.value = og / norm;
      osc.connect(og2); og2.connect(head);
      osc.start(t); osc.stop(stop);
      srcs.push(osc);
    }
    if (def.breath) { // air: band-passed noise that follows the note, with a puff ("chiff") at the onset
      const [bg, mult, chiff] = def.breath;
      const ns = this.g.noiseSource('pink');
      const ng = ctx.createGain();
      const base = bg * (0.6 + 0.4 * vel);
      ng.gain.setValueAtTime(base * (1 + chiff * 6), t);
      ng.gain.setTargetAtTime(base, t + 0.01, 0.05);
      if (mult > 0) {
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = clamp(freq * mult, 300, 9000); bp.Q.value = 1.4;
        ns.connect(bp); bp.connect(ng);
      } else ns.connect(ng);
      ng.connect(env);
      ns.start(t, this.g.noiseOffset('pink')); ns.stop(stop);
      srcs.push(ns);
    }
    const v = this._voice(env, srcs, stop);
    if (vibTap && vibTap !== sec.vib) { const prev = srcs[srcs.length - 1].onended; srcs[srcs.length - 1].onended = () => { if (prev) prev(); try { sec.vib.disconnect(vibTap); vibTap.disconnect(); } catch { /* gone */ } }; }
    return v;
  }

  // ── lyre / kithara / harp: Karplus-Strong strings ──
  _pluck(dest, inst, midi, t, vel) {
    const ctx = this.ctx;
    const { buffer, rate } = this.g.pluck(midi, inst);
    const src = ctx.createBufferSource(); src.buffer = buffer; src.playbackRate.value = rate * (1 + (Math.random() - 0.5) * 0.0012);
    const env = ctx.createGain(); env.gain.value = velToGain(vel);
    // softer plucks are duller: a gentle low-pass tracks velocity
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400 + 7000 * vel; lp.Q.value = 0.5;
    src.connect(lp); lp.connect(env); env.connect(dest);
    src.start(t);
    return this._voice(env, [src], t + buffer.duration / rate);
  }

  // ── bells and glass: additive struck metal ──
  _struck(dest, inst, midi, t, vel) {
    const ctx = this.ctx;
    const buffer = this.g.struck(midi, inst);
    const src = ctx.createBufferSource(); src.buffer = buffer;
    const env = ctx.createGain(); env.gain.value = velToGain(vel);
    src.connect(env); env.connect(dest);
    src.start(t);
    return this._voice(env, [src], t + buffer.duration);
  }

  // ── timpani: a tuned membrane (modes 1 : 1.5 : 1.99 : 2.44) with a felt-stick thump ──
  _timp(dest, midi, t, vel, roll) {
    const ctx = this.ctx, f = midiToFreq(clamp(midi, 36, 60));
    const peak = velToGain(vel), T = roll ? 0.32 : 1.5;
    const env = ctx.createGain(); env.gain.value = 1; env.connect(dest);
    const srcs = [];
    const modes = roll ? [[1, 1, 1], [1.5, 0.45, 0.6]] : [[1, 1, 1], [1.5, 0.5, 0.65], [1.99, 0.28, 0.45], [2.44, 0.14, 0.3]];
    for (const [ratio, amp, dec] of modes) {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(f * ratio * (1 + 0.5 * vel), t);
      o.frequency.exponentialRampToValueAtTime(f * ratio, t + 0.035);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(peak * amp, t + 0.004);
      og.gain.setTargetAtTime(0, t + 0.004, (T * dec) / 4);
      o.connect(og); og.connect(env); o.start(t); o.stop(t + T * dec * 1.6 + 0.05);
      srcs.push(o);
    }
    const ns = this.g.noiseSource('pink');
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500 + 900 * vel;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(peak * 0.5, t); ng.gain.setTargetAtTime(0, t, 0.02);
    ns.connect(lp); lp.connect(ng); ng.connect(env); ns.start(t, this.g.noiseOffset('pink')); ns.stop(t + 0.2);
    srcs.push(ns, srcs.shift()); // the fundamental rings longest: keep it last so the voice is released when it ends
    return this._voice(env, srcs, t + T * 1.6 + 0.05);
  }

  // ── frame drum: "dum" (deep centre stroke) and "tek" (rim) ──
  _frameDrum(dest, t, vel, tek) {
    const ctx = this.ctx, peak = velToGain(vel);
    const env = ctx.createGain(); env.gain.value = 1; env.connect(dest);
    const ns = this.g.noiseSource(tek ? 'white' : 'pink');
    const bq = ctx.createBiquadFilter();
    const ng = ctx.createGain();
    const o = ctx.createOscillator(); o.type = 'sine';
    const og = ctx.createGain();
    let end;
    if (tek) {
      bq.type = 'bandpass'; bq.frequency.value = 2300 + Math.random() * 300; bq.Q.value = 1.3;
      ng.gain.setValueAtTime(peak * 0.9, t); ng.gain.setTargetAtTime(0, t, 0.018);
      o.frequency.value = 340; og.gain.setValueAtTime(peak * 0.35, t); og.gain.setTargetAtTime(0, t, 0.02);
      end = t + 0.16;
    } else {
      bq.type = 'lowpass'; bq.frequency.value = 420;
      ng.gain.setValueAtTime(peak * 0.7, t); ng.gain.setTargetAtTime(0, t, 0.022);
      o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(82, t + 0.04);
      og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(peak, t + 0.004); og.gain.setTargetAtTime(0, t + 0.004, 0.1);
      end = t + 0.6;
    }
    ns.connect(bq); bq.connect(ng); ng.connect(env); o.connect(og); og.connect(env);
    ns.start(t, this.g.noiseOffset('white')); ns.stop(t + 0.15); o.start(t); o.stop(end);
    return this._voice(env, [ns, o], end);
  }

  // ── the great drum: a sub-bass skin for war and doom ──
  _bigDrum(dest, t, vel) {
    const ctx = this.ctx, peak = velToGain(vel);
    const env = ctx.createGain(); env.gain.value = 1; env.connect(dest);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(105, t); o.frequency.exponentialRampToValueAtTime(47, t + 0.07);
    const og = ctx.createGain(); og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(peak, t + 0.005); og.gain.setTargetAtTime(0, t + 0.005, 0.22);
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.setValueAtTime(150, t); o2.frequency.exponentialRampToValueAtTime(71, t + 0.05);
    const o2g = ctx.createGain(); o2g.gain.setValueAtTime(peak * 0.35, t); o2g.gain.setTargetAtTime(0, t, 0.09);
    const ns = this.g.noiseSource('brown');
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(peak * 0.9, t); ng.gain.setTargetAtTime(0, t, 0.035);
    o.connect(og); og.connect(env); o2.connect(o2g); o2g.connect(env); ns.connect(lp); lp.connect(ng); ng.connect(env);
    ns.start(t, this.g.noiseOffset('brown')); ns.stop(t + 0.3); o2.start(t); o2.stop(t + 0.6); o.start(t); o.stop(t + 1.3);
    return this._voice(env, [ns, o2, o], t + 1.3);
  }

  // ── hand cymbals / crash: dense metal partials through a high-pass, long shimmer ──
  _cymbal(dest, t, vel, dur) {
    const ctx = this.ctx, peak = velToGain(vel);
    const src = ctx.createBufferSource(); src.buffer = this.g.metal; src.loop = true; src.playbackRate.value = 0.96 + Math.random() * 0.1;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2600; hp.Q.value = 0.4;
    const env = ctx.createGain();
    const T = clamp(dur, 0.6, 3);
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(peak, t + 0.004); env.gain.setTargetAtTime(0, t + 0.004, T / 4);
    hp.frequency.setValueAtTime(1800, t); hp.frequency.setTargetAtTime(4200, t, T / 3); // the low clang dies first
    src.connect(hp); hp.connect(env); env.connect(dest);
    src.start(t, Math.random() * 1.2); src.stop(t + T * 1.6);
    return this._voice(env, [src], t + T * 1.6);
  }

  // ── sistrum: a rattle of little bronze discs ──
  _sistrum(dest, t, vel) {
    const ctx = this.ctx, peak = velToGain(vel);
    const src = ctx.createBufferSource(); src.buffer = this.g.metal; src.loop = true; src.playbackRate.value = 1.5 + Math.random() * 0.2;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 7200; bp.Q.value = 0.9;
    const env = ctx.createGain(); env.gain.setValueAtTime(0, t);
    const hits = [0, 0.045, 0.1];
    for (let i = 0; i < hits.length; i++) {
      const h = t + hits[i];
      env.gain.linearRampToValueAtTime(peak * (1 - i * 0.25), h + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0008, h + 0.04);
    }
    env.gain.linearRampToValueAtTime(0, t + 0.16);
    src.connect(bp); bp.connect(env); env.connect(dest);
    src.start(t, Math.random()); src.stop(t + 0.18);
    return this._voice(env, [src], t + 0.18);
  }

  /** Silence everything now (state replaced, context suspending). */
  panic() { this.ledger.clear(this.ctx.currentTime); }
}
