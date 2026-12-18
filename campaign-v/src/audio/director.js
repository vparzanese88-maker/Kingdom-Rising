// THE DIRECTOR — listens to the world and decides what the score should feel like. It keeps a few "heats" fed by
// events (wrath, grace, wonder, grief), reads the rest from state every frame (night, storm, danger, doom), smooths
// everything into MOOD weights 0..1 and hands the composer a score spec (palettes.js).
// The mood maths is pure (moodTargets / decay) and tested in node; the Director class is the thin stateful shell.
import { buildSpec, MOODS } from './palettes.js';
import { castWeight } from './sfxmap.js';
import { approach, clamp01, num } from './mixmath.js';

const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** How much of the night it is for a day phase (0 midnight · 0.25 sunrise · 0.5 noon · 0.75 sunset). */
export function nightAmount(dayPhase, sunBoost = 0) {
  const p = ((num(dayPhase, 0.5) % 1) + 1) % 1;
  const n = p < 0.5 ? 1 - smooth(0.2, 0.3, p) : smooth(0.72, 0.82, p);
  return clamp01(n * (1 - Math.max(0, num(sunBoost, 0))));
}

/** Exponential decay of a heat with the given half-life. */
export const decay = (heat, dt, halfLife) => heat * Math.pow(0.5, Math.max(0, dt) / halfLife);

/**
 * Pure: mood targets from a snapshot of the world.
 * @param {object} s {dayPhase, sunBoost, weatherKind, rain, lightning, atWar, raiders, ravagers, doomHazard, titan,
 *                    civAlive, wrathHeat, graceHeat, wonderHeat, grief, path}
 *   path: the story's reading of the god (state.story.path) — 'tyrant' keeps an undertone of wrath in the score,
 *   'shepherd' an undertone of grace, 'absent' / null leave it uncoloured; deeds still swing it either way
 * @returns {Object<string,number>} weights keyed by MOODS
 */
export function moodTargets(s, out = {}) {
  const storm = s.weatherKind === 'storm' ? 1 : clamp01(num(s.rain) * 0.5 + num(s.lightning) * 0.9 - 0.35);
  const danger = clamp01((s.atWar ? 0.75 : 0) + Math.min(1, num(s.raiders) / 6) * 0.6 + Math.min(1, num(s.ravagers) / 2) * 0.7);
  const doom = s.doomHazard || s.titan ? 1 : 0;
  out.night = nightAmount(s.dayPhase, s.sunBoost);
  out.storm = storm;
  out.danger = doom ? Math.max(danger, 0.5) : danger;
  out.wrath = clamp01(Math.max(num(s.wrathHeat), s.path === 'tyrant' ? PATH_UNDERTONE : 0));
  out.grace = clamp01(Math.max(num(s.graceHeat), s.path === 'shepherd' ? PATH_UNDERTONE : 0));
  out.wonder = clamp01(num(s.wonderHeat));
  out.mourning = clamp01(s.civAlive === false && !doom ? 1 : num(s.grief));
  out.doom = doom;
  return out;
}

/** How strongly a settled story path colours the score when no recent deed does. */
export const PATH_UNDERTONE = 0.22;

// seconds for a mood to rise / fall (the music should turn on a bar line, not on a frame)
const RISE = { night: 6, storm: 3, danger: 2.5, wrath: 0.8, grace: 1.5, wonder: 1.2, mourning: 3, doom: 1 };
const FALL = { night: 6, storm: 5, danger: 5, wrath: 4, grace: 5, wonder: 4, mourning: 8, doom: 4 };

export class Director {
  constructor() {
    this.moods = {}; this.targets = {};
    for (const m of MOODS) { this.moods[m] = 0; this.targets[m] = 0; }
    this.heat = { wrath: 0, grace: 0, wonder: 0, grief: 0 };
    this.snap = { dayPhase: 0.4, sunBoost: 0, weatherKind: 'clear', rain: 0, lightning: 0, atWar: false, raiders: 0, ravagers: 0, doomHazard: false, titan: false, civAlive: true, wrathHeat: 0, graceHeat: 0, wonderHeat: 0, grief: 0, path: null };
    this.scanT = 0; this.specT = 0;
    this.raw = {};                     // unsmoothed mood targets (reused every frame)
    this.spec = buildSpec({ scene: 'title', godId: 'zeus', moods: this.moods });
    this.scene = 'title';
  }

  // ── event inputs ──
  onCast(powerId) {
    const [track, w] = castWeight(powerId);
    if (track === 'wrath') this.heat.wrath = Math.min(1.3, this.heat.wrath + w);
    else if (track === 'grace') this.heat.grace = Math.min(1.3, this.heat.grace + w);
    else this.heat.wonder = Math.min(1.3, this.heat.wonder + w);
  }
  onChannel(rdt) { this.heat.wonder = Math.min(1.2, this.heat.wonder + rdt * 0.6); }
  onPrayerAnswered() { this.heat.grace = Math.min(1.3, this.heat.grace + 0.4); }
  onDeath(pop) { this.heat.grief = Math.min(1.3, this.heat.grief + Math.max(0.035, 1.6 / Math.max(8, num(pop, 50)))); }
  /** A new world: forget the old one's heat, threats and moods (the score starts from that world's own calm). */
  reset() {
    const s = this.snap;
    this.heat.wrath = this.heat.grace = this.heat.wonder = this.heat.grief = 0;
    s.raiders = s.ravagers = 0; s.titan = s.doomHazard = s.atWar = false; s.civAlive = true; s.path = null;
    for (const m of MOODS) { this.moods[m] = 0; this.targets[m] = 0; }
    this.scanT = 0; this.specT = 0;
  }

  /**
   * @param {number} rdt real seconds
   * @param {object|null} state game state
   * @param {'menu'|'play'} mode
   * @returns the current score spec (rebuilt a few times a second)
   */
  update(rdt, state, mode) {
    const h = this.heat, s = this.snap;
    rdt = Math.max(0, num(rdt, 0));
    h.wrath = decay(h.wrath, rdt, 13); h.grace = decay(h.grace, rdt, 15); h.wonder = decay(h.wonder, rdt, 9); h.grief = decay(h.grief, rdt, 40);
    if (state) {
      const w = state.weather || {}, civ = state.civ || {};
      s.dayPhase = num(state.time && state.time.dayPhase, 0.4); s.sunBoost = num(w.sunBoost, 0);
      s.weatherKind = w.kind || 'clear'; s.rain = num(w.rain, 0); s.lightning = num(w.lightning, 0);
      s.atWar = !!civ.atWar; s.civAlive = civ.alive !== false;
      s.path = state.story && typeof state.story.path === 'string' ? state.story.path : null;
      this.scanT -= rdt;
      if (this.scanT <= 0) { // the expensive counts, a little over once a second
        this.scanT = 0.8;
        let raiders = 0, ravagers = 0, titan = false, doomHazard = false;
        const people = state.people || [];
        for (let i = 0; i < people.length; i++) { const p = people[i]; if (p.civId > 0 && p.alive !== false && (p.role === 'raider' || p.anim === 'fight')) raiders++; }
        const cs = state.creatures || [];
        for (let i = 0; i < cs.length; i++) {
          const c = cs[i];
          if (c.alive === false) continue;
          if (c.type === 'titan') titan = true;
          else if (c.stance === 'ravage' && c.owner !== 'god') ravagers++;
        }
        const hz = state.hazards || [];
        for (let i = 0; i < hz.length; i++) if (hz[i].kind === 'worldend' || hz[i].kind === 'deluge') doomHazard = true;
        s.raiders = raiders; s.ravagers = ravagers; s.titan = titan; s.doomHazard = doomHazard;
      }
    }
    s.wrathHeat = h.wrath; s.graceHeat = h.grace; s.wonderHeat = h.wonder; s.grief = h.grief;
    const menu = mode === 'menu';
    const t = moodTargets(s, this.raw);
    for (const m of MOODS) {
      // the title screen plays the theme over a living backdrop: only the hour colours it
      const target = menu && m !== 'night' ? 0 : (menu ? t[m] * 0.6 : t[m]);
      this.targets[m] = target;
      this.moods[m] = approach(this.moods[m], target, rdt, target > this.moods[m] ? RISE[m] : FALL[m]);
    }
    this.specT -= rdt;
    const scene = menu ? 'title' : 'age';
    if (this.specT <= 0 || scene !== this.scene) {
      this.specT = 0.25; this.scene = scene;
      this.spec = buildSpec({
        scene, age: state && state.civ ? num(state.civ.age, 0) : 0, godId: state && state.god ? state.god.id : 'zeus',
        moods: this.moods, chamber: !menu && !!(state && state.god && state.god.form),
      });
    }
    return this.spec;
  }
}
