// The weather model: natural fronts that come and go with the seasons, the god's forced weather on top of them,
// and the smooth relaxation of every continuous field on state.weather. PURE JS, deterministic through sim.rng.
//
// How it works
//   1. A PLANNER keeps one natural front at a time (weather.natural, from frontT0 to frontUntil) and already knows the
//      next one (weather.nextKind). Fair weather (clear / cloudy) alternates with notable fronts (rain, storm, fog,
//      snow in winter, drought spells in summer) picked by seeded chance with season weights.
//   2. The EFFECTIVE kind is the god's (weather.forced, while it has not lapsed) or else nature's. Its profile gives
//      targets for cloud, precipitation, fog, wind, lightning and temperature.
//   3. Every field eases toward its target (time constants of seconds to tens of seconds, three times faster under a
//      divine command, and nine times faster where it moves toward the command — the cloud gathering or parting, rain,
//      snow, fog and thunder building, the air chilling for a god's snow — so the god's word is seen within a few
//      sim-seconds while natural fronts stay slow), so renderers and audio can read state.weather every frame without
//      ever seeing a jump.
//   4. Slow ground variables integrate what the sky does: wetness, snowCover, drought. darkness and sunBoost belong to
//      whoever raised them; here they only decay gently once nothing holds them.
//
// Fields this module adds to state.weather (all plain numbers / strings, saved with the game):
//   natural       the natural front now in the sky: 'clear'|'cloudy'|'rain'|'storm'|'snow'|'fog'|'drought'
//   frontT0, frontUntil   sim times the natural front began / will end
//   frontVar      0..1 severity of this front (how heavy the rain, how thick the fog)
//   nextKind      the natural front that will follow (a forecast: omens and tips may read it)
//   windBase      prevailing wind direction of this front (radians)
//   seasonTemp    eased seasonal mean temperature (°C)
//   seasonSeen    the season the planner last saw (to notice the turn of the season, also after a load)
//   snowfalls     snow fronts so far in the current winter
//   boltIn        seconds until the next natural lightning strike (see lightning.js)
//   darknessHold  sim time until which weather.darkness is held (no decay); 0 = not held
//   sunBoostHold  sim time until which weather.sunBoost is held (no decay); 0 = not held
import { clamp, lerp, smoothstep, vnoise, hash2 } from '../../core/rng.js';
import { TIME } from '../data/ages.js';
import { PROFILES, FORCED_SEVERITY, FORCED_RATE, FORCED_ONSET, DEFAULT_FORCED_SECONDS, FRONT_SECONDS, SEASON_TEMP, NOTABLE_BY_SEASON, NOTABLE_CHANCE, isFair } from './profiles.js';
import { seasonIndex, insolationOf, SPRING, SUMMER, AUTUMN, WINTER } from './seasons.js';

const TAU = Math.PI * 2;
const DAWN_PHASE = 0.13;      // natural fog fronts are timed to arrive before sunrise (0.25) and lie thick at first light
const TEMP_MIN = -30, TEMP_MAX = 50, WIND_MAX = 40;

/** v if it is a finite number inside [lo, hi] (clamped), else def. Catches NaN, undefined, strings. */
function sane(v, lo, hi, def) {
  if (typeof v !== 'number' || v !== v) return def;
  return v < lo ? lo : v > hi ? hi : v;
}
const wrapAngle = (a) => a - TAU * Math.floor(a / TAU);
/** Ease cur toward target with time constant tau; lands exactly on the target once within a hair of it (no endless tails). */
function ease(cur, target, dt, tau) {
  const next = cur + (target - cur) * (dt / (tau + dt));
  return Math.abs(target - next) < 1e-4 ? target : next;
}

/**
 * Make sure state.weather exists and carries every field this module relies on (new games, old saves, fixtures that
 * replaced the object). Cheap enough to call every step.
 * @returns {import('../state.js').WeatherState}
 */
export function ensureWeather(state) {
  let w = state.weather;
  if (!w || typeof w !== 'object') {
    w = state.weather = { kind: 'clear', cloud: 0.25, rain: 0, snow: 0, snowCover: 0, fog: 0, wind: 3, windDir: 0.6, temp: 18, lightning: 0, wetness: 0, drought: 0, darkness: 0, sunBoost: 0, forced: null };
  }
  const t = state.time.t;
  if (!PROFILES[w.kind]) w.kind = 'clear';
  if (!FRONT_SECONDS[w.natural]) w.natural = isFair(w.kind) ? w.kind : 'clear';
  if (!FRONT_SECONDS[w.nextKind]) w.nextKind = isFair(w.natural) ? 'cloudy' : 'clear';
  if (typeof w.frontUntil !== 'number' || w.frontUntil !== w.frontUntil) w.frontUntil = t + 90;
  if (typeof w.frontT0 !== 'number' || w.frontT0 !== w.frontT0 || w.frontT0 > w.frontUntil) w.frontT0 = Math.min(t, w.frontUntil);
  w.frontVar = sane(w.frontVar, 0, 1, 0.5);
  w.windBase = sane(w.windBase, -1e6, 1e6, sane(w.windDir, -1e6, 1e6, 0.6));
  w.seasonTemp = sane(w.seasonTemp, TEMP_MIN, TEMP_MAX, SEASON_TEMP[seasonIndex(state.time)]);
  if (typeof w.seasonSeen !== 'number') w.seasonSeen = seasonIndex(state.time);
  w.snowfalls = sane(w.snowfalls, 0, 1e6, 0);
  w.boltIn = sane(w.boltIn, 0, 120, 6);
  if (typeof w.darknessHold !== 'number' || w.darknessHold !== w.darknessHold) w.darknessHold = 0;
  if (typeof w.sunBoostHold !== 'number' || w.sunBoostHold !== w.sunBoostHold) w.sunBoostHold = 0;
  if (w.forced === undefined) w.forced = null;
  return w;
}

// ── the planner ─────────────────────────────────────────────────────────────────────────────────

function pickWeighted(rng, table, snowScale) {
  let total = 0;
  for (let i = 0; i < table.length; i++) total += table[i][0] === 'snow' ? table[i][1] * snowScale : table[i][1];
  let r = rng.next() * total;
  for (let i = 0; i < table.length; i++) {
    r -= table[i][0] === 'snow' ? table[i][1] * snowScale : table[i][1];
    if (r < 0) return table[i][0];
  }
  return table[table.length - 1][0];
}

/** Decide which natural front follows `kind`. */
function pickNext(rng, kind, season, w, seasonLocked) {
  if (kind === 'drought') return rng.chance(0.55) ? (rng.chance(0.5) ? 'storm' : 'rain') : 'clear'; // droughts often break in thunder
  if (!isFair(kind)) return rng.chance(kind === 'storm' ? 0.8 : 0.62) ? 'clear' : 'cloudy';        // calm after the front
  if (season === WINTER && w.snowfalls === 0) return 'snow';                                         // every winter sees snow
  if (rng.chance(NOTABLE_CHANCE)) {
    // one or two snowfalls in a natural winter; an endless (season-locked) winter keeps snowing
    const snowScale = season === WINTER && w.snowfalls >= 2 && !seasonLocked ? 0 : 1;
    return pickWeighted(rng, NOTABLE_BY_SEASON[season], snowScale);
  }
  return kind === 'clear' ? 'cloudy' : 'clear';
}

/** A front planned in one season may come due in another: snow needs winter, a drought spell needs summer. */
function validForSeason(kind, season) {
  if (kind === 'snow' && season !== WINTER) return 'rain';
  if (kind === 'drought' && season !== SUMMER) return 'clear';
  return kind;
}

/** Begin the planned front now and plan the one after it. */
function advanceFront(sim, w, time, season) {
  const rng = sim.rng, t = time.t;
  const kind = validForSeason(w.nextKind, season);
  w.natural = kind;
  w.frontT0 = t;
  w.frontVar = rng.next();
  if (kind === 'snow') w.snowfalls++;
  // fronts veer the wind; storms swing it hard
  w.windBase = wrapAngle(w.windBase + rng.range(-1, 1) * (kind === 'storm' ? 1.7 : 0.9));
  const span = FRONT_SECONDS[kind];
  let dur = rng.range(span[0], span[1]);
  if (season === WINTER && isFair(kind)) dur *= 0.65; // winter weather is restless
  w.nextKind = pickNext(rng, kind, season, w, time.seasonLock != null);
  if (w.nextKind === 'fog') {
    // Fog comes with the dawn: move the end of this spell to the nearest dawn (never sooner than 20 s from now).
    const phaseAtEnd = time.dayPhase + dur / TIME.DAY_SECONDS;
    let shift = DAWN_PHASE - (phaseAtEnd - Math.floor(phaseAtEnd)); // −1..1 of a day
    if (shift > 0.5) shift -= 1; else if (shift < -0.5) shift += 1;
    dur += shift * TIME.DAY_SECONDS;
    if (dur < 20) dur += TIME.DAY_SECONDS;
  }
  w.frontUntil = t + dur;
}

function planFronts(sim, w, time, season) {
  const t = time.t;
  if (w.seasonSeen !== season) {
    w.seasonSeen = season;
    if (season === WINTER) {
      w.snowfalls = 0;
      // the first snow comes early in the winter
      if (isFair(w.natural)) { w.nextKind = 'snow'; w.frontUntil = Math.min(w.frontUntil, t + sim.rng.range(15, 70)); }
    }
    if (w.natural === 'snow' && season !== WINTER) w.frontUntil = t;      // the thaw
    if (w.natural === 'drought' && season !== SUMMER) {                   // summer's drought ends with the summer
      w.frontUntil = t;
      w.nextKind = sim.rng.chance(0.6) ? 'rain' : 'cloudy';
    }
  }
  if (t >= w.frontUntil) advanceFront(sim, w, time, season);
}

/** 0..1 build-up and fade of a natural front, so rain thickens, peaks and thins out instead of switching on and off. */
function frontEnvelope(w, t) {
  const dur = w.frontUntil - w.frontT0;
  if (!(dur > 0)) return 1;
  const ramp = Math.min(14, dur * 0.3);
  return smoothstep(0, ramp, t - w.frontT0) * smoothstep(0, ramp, w.frontUntil - t);
}

/** Low mist on calm, damp dawns (thicker in autumn); on about two dawns in five. Never a kind of its own. */
function dawnMist(state, w, time, season) {
  const d = (time.dayPhase - 0.235) / 0.085;
  if (d <= -1 || d >= 1) return 0;
  const luck = hash2(time.day, 17, state.seed) * 1.7 - 0.7;
  if (luck <= 0) return 0;
  const bell = (1 - d * d) * (1 - d * d);
  const moist = Math.min(1, 0.3 + 0.7 * w.wetness + (season === AUTUMN ? 0.4 : season === SPRING ? 0.15 : 0));
  const calm = 1 - smoothstep(3.5, 9, w.wind);
  return 0.42 * bell * luck * moist * calm * (1 - w.drought);
}

/** Is something in the world still pouring ash / ending the world? Then weather.darkness is not ours to decay. */
function darknessSource(state) {
  const hz = state.hazards;
  if (!hz) return false;
  const t = state.time.t;
  for (let i = 0; i < hz.length; i++) {
    const h = hz[i];
    if (h.kind === 'worldend') return true;
    if (h.kind === 'volcano' && t - h.t0 < h.dur && h.dur < 1e7) return true; // an eruption in progress (not a dormant cone)
  }
  return false;
}

// ── the step ────────────────────────────────────────────────────────────────────────────────────

/** Advance the weather by dt sim-seconds (dt ≤ 0.25). Called once per simulation step. */
export function stepWeather(sim, dt) {
  const state = sim.state;
  const w = ensureWeather(state), time = state.time, t = time.t;
  const season = seasonIndex(time);

  // 1. the god's weather: honour weather.forced however it was written; drop it once it lapses
  let forced = w.forced;
  if (forced) {
    if (!PROFILES[forced.kind]) forced = w.forced = null;
    else {
      if (typeof forced.until !== 'number' || forced.until !== forced.until) forced.until = Infinity;
      if (t >= forced.until) forced = w.forced = null;
    }
  }

  // 2. nature keeps its own calendar underneath, so it is simply there again when the god lets go
  planFronts(sim, w, time, season);

  const kind = forced ? forced.kind : w.natural;
  if (kind !== w.kind) { w.kind = kind; sim.events.emit('weather:changed', { kind, forced: !!forced }); }

  const p = PROFILES[kind];
  const v = forced ? FORCED_SEVERITY[kind] : w.frontVar;
  const env = forced ? 1 : frontEnvelope(w, t);
  const rate = forced ? FORCED_RATE : 1;
  // toward the god's command the sky answers faster still (rising precipitation, fog and thunder; the cloud either way)
  const onset = forced ? FORCED_ONSET : 1;
  const godClear = !!forced && kind === 'clear';

  // repair anything another system may have broken before using it as input
  w.cloud = sane(w.cloud, 0, 1, 0.25);
  w.rain = sane(w.rain, 0, 1, 0);
  w.snow = sane(w.snow, 0, 1, 0);
  w.fog = sane(w.fog, 0, 1, 0);
  w.wind = sane(w.wind, 0, WIND_MAX, 3);
  w.windDir = sane(w.windDir, -1e6, 1e6, 0.6);
  w.temp = sane(w.temp, TEMP_MIN, TEMP_MAX, w.seasonTemp);
  w.lightning = sane(w.lightning, 0, 1, 0);
  w.darkness = sane(w.darkness, 0, 1, 0);
  w.sunBoost = sane(w.sunBoost, -1, 1, 0);
  w.wetness = sane(w.wetness, 0, 1, 0);
  w.snowCover = sane(w.snowCover, 0, 1, 0);
  w.drought = sane(w.drought, 0, 1, 0);

  // 3. sky (nature's cloud cover drifts a little within a front; the god's is exact)
  const noiseSeed = state.seed & 0x3ff;
  let cloudT = lerp(p.cloud[0], p.cloud[1], v);
  if (!forced) cloudT = clamp(cloudT + 0.16 * (vnoise(t / 45, 4.2, noiseSeed) - 0.5), 0, 1);
  w.cloud = ease(w.cloud, cloudT, dt, 18 / onset);

  const sun = insolationOf(state); // sunlight reaching the ground, 0..1

  // temperature: season (eased over a good part of a day when the season turns) + time of day (peak mid-afternoon,
  // flattened by cloud) + the front's own air + rain chill + a darkened or boosted sun
  w.seasonTemp += (SEASON_TEMP[season] - w.seasonTemp) * (dt / (35 + dt));
  let tempT = w.seasonTemp + 5 * Math.cos((time.dayPhase - 0.6) * TAU) * (1 - 0.55 * w.cloud)
    + p.temp * (forced ? 1 : 0.6 + 0.4 * v) - 1.5 * w.rain - 6 * w.darkness + 6 * w.sunBoost;
  if (godClear) tempT += 3;                                   // a swept sky warms the land (and melts snow in its own time)
  if (p.tempMax !== undefined && tempT > p.tempMax) tempT = p.tempMax;
  if (p.tempMin !== undefined && tempT < p.tempMin) tempT = p.tempMin;
  tempT = clamp(tempT, TEMP_MIN, TEMP_MAX);
  // a god's snow chills the air at the command's pace (so it falls as snow within seconds, not as a long cold drizzle)
  const tRate = forced && kind === 'snow' && tempT < w.temp ? onset : rate;
  w.temp += (tempT - w.temp) * (dt / (25 / tRate + dt));

  // precipitation waits for the cloud to gather; the air temperature decides between rain and snow
  const precip = lerp(p.precip[0], p.precip[1], v) * env * smoothstep(0.35, 0.7, w.cloud);
  const frozen = 1 - smoothstep(0, 2.5, w.temp);              // 1 at 0 °C and below, 0 from 2.5 °C
  let rainT, snowT;
  if (kind === 'snow') { snowT = precip * frozen; rainT = precip * (1 - frozen) * 0.35; } // cold drizzle until it turns
  else { rainT = precip * (1 - frozen); snowT = precip * frozen; }                         // winter rain falls as sleet and snow
  w.rain = ease(w.rain, rainT, dt, rainT > w.rain ? 10 / onset : 12 / rate);
  // snowflakes cannot outlive the cold: falling snow dies away quickly once the air warms
  w.snow = ease(w.snow, snowT, dt, snowT > w.snow ? 12 / onset : 10 * (0.25 + 0.75 * frozen) / rate);

  let fogT = lerp(p.fog[0], p.fog[1], v) * (kind === 'fog' ? env : 1) + 0.1 * w.rain + 0.16 * w.snow;
  if (!forced && kind !== 'fog') fogT += dawnMist(state, w, time, season);
  fogT = Math.min(1, fogT);
  w.fog = ease(w.fog, fogT, dt, (kind === 'fog' ? 10 : 18) / (fogT > w.fog ? onset : rate));

  // wind: the front's strength with slow gusts, direction easing round to the front's bearing with a lazy meander
  const gust = 0.82 + 0.36 * vnoise(t / 10, 0.5, noiseSeed);
  w.wind += (lerp(p.wind[0], p.wind[1], v) * gust - w.wind) * (dt / (6 / rate + dt));
  let turn = w.windBase + 0.7 * (vnoise(t / 75, 9.5, noiseSeed) - 0.5) - w.windDir;
  turn -= TAU * Math.round(turn / TAU);                        // shortest way round
  w.windDir = wrapAngle(w.windDir + turn * (dt / (25 / rate + dt)));

  const boltT = Math.max(0, lerp(p.lightning[0], p.lightning[1], v)) * env;
  w.lightning = ease(w.lightning, boltT, dt, 8 / (boltT > w.lightning ? onset : rate));

  // 4. ground
  let wet = w.wetness, cover = w.snowCover, dry = w.drought;
  const warm = clamp(w.temp / 20, 0.15, 1.5);
  wet += w.rain * dt / 40;                                     // heavy rain soaks the ground in about 40 s
  // sun, warmth and wind dry it again: about half a day in summer sunshine, days under a dull cool sky
  wet -= dt * (0.0025 + 0.007 * sun * warm + 0.0005 * w.wind) * Math.max(0, 1 - 3 * w.rain) * (1 - 0.6 * w.fog)
    * (kind === 'drought' ? 1.6 : 1) * (w.temp < 0 ? 0.3 : 1);

  if (w.temp < 1.5) cover += w.snow * dt / 55;                 // snow settles while it is cold
  if (w.temp > 0.5 && cover > 0) {                             // and melts with warmth, sun and rain, wetting the ground
    const melt = Math.min(cover, ((w.temp - 0.5) * 0.0008 * (1 + sun) + w.rain * 0.012) * dt);
    cover -= melt; wet += melt * 0.5;
  }

  if (godClear) dry -= dt * 0.3;                               // Clear Skies ends a drought within seconds
  else {
    if (kind === 'drought') dry += dt / (forced ? 50 : 170);   // a drought spell parches the land (the god's far faster)
    else if (wet < 0.12 && cover < 0.05) dry += dt * smoothstep(21, 30, w.temp) * sun / 350; // long hot dry weather builds it slowly
    dry -= dt * (w.rain / 22 + wet / 260 + cover / 100 + (w.temp < 16 ? 0.002 : 0)); // rain breaks it; cool damp seasons heal it
  }
  w.wetness = clamp(wet, 0, 1);
  w.snowCover = clamp(cover, 0, 1);
  w.drought = clamp(dry, 0, 1);

  // 5. darkness and sunBoost: raised by others (ash, the world's end, Apollo); we hold ash up, sweep it away under
  // Clear Skies, and otherwise let both fade gently once nothing holds them
  if (godClear) { w.darkness = Math.max(0, w.darkness - dt * 0.3); w.darknessHold = 0; }
  else if (p.darkness !== undefined) { if (w.darkness < p.darkness) w.darkness += (p.darkness - w.darkness) * (dt / (4 + dt)); }
  else if (w.darkness > 0 && t >= w.darknessHold && !darknessSource(state)) w.darkness = Math.max(0, w.darkness - dt * (0.002 + w.darkness / 50));
  if (w.sunBoost !== 0 && t >= w.sunBoostHold) {
    const mag = Math.abs(w.sunBoost) - dt * (0.003 + Math.abs(w.sunBoost) / 40);
    w.sunBoost = mag <= 0 ? 0 : w.sunBoost < 0 ? -mag : mag;
  }

  w.cloud = clamp(w.cloud, 0, 1); w.rain = clamp(w.rain, 0, 1); w.snow = clamp(w.snow, 0, 1); w.fog = clamp(w.fog, 0, 1);
  w.wind = clamp(w.wind, 0, WIND_MAX); w.temp = clamp(w.temp, TEMP_MIN, TEMP_MAX); w.lightning = clamp(w.lightning, 0, 1);
}

// ── new game / verbs ────────────────────────────────────────────────────────────────────────────

/** Set up the weather of a brand-new world: a fair spring morning, with the first fronts already planned. */
export function initWeather(sim) {
  const state = sim.state, rng = sim.rng;
  const w = ensureWeather(state), time = state.time;
  const season = seasonIndex(time);
  w.kind = w.natural = 'clear';
  w.forced = null;
  w.frontT0 = time.t;
  w.frontUntil = time.t + rng.range(100, 210);       // the story opens under a kind sky
  w.frontVar = rng.range(0.2, 0.9);
  w.windDir = w.windBase = rng.range(0, TAU);
  w.seasonSeen = season;
  w.seasonTemp = SEASON_TEMP[season];
  w.snowfalls = 0;
  w.boltIn = 6;
  w.darknessHold = 0; w.sunBoostHold = 0;
  w.nextKind = pickNext(rng, 'clear', season, w, time.seasonLock != null);
  const p = PROFILES.clear;
  w.cloud = lerp(p.cloud[0], p.cloud[1], w.frontVar);
  w.wind = lerp(p.wind[0], p.wind[1], w.frontVar);
  w.temp = w.seasonTemp + 5 * Math.cos((time.dayPhase - 0.6) * TAU) * (1 - 0.55 * w.cloud);
  w.rain = 0; w.snow = 0; w.snowCover = 0; w.fog = 0; w.lightning = 0; w.wetness = 0.15; w.drought = 0; w.darkness = 0; w.sunBoost = 0;
}

/**
 * The god imposes a kind of weather for `seconds` sim-seconds (Infinity = until changed; omitted, 0 or invalid = two
 * days). 'clear' also ends drought at once and sweeps ash/darkness from the sky within a few seconds.
 * Returns false (and changes nothing) for an unknown kind.
 */
export function setWeather(sim, kind, seconds, opts) {
  const state = sim.state;
  if (!state || !PROFILES[kind]) return false;
  const w = ensureWeather(state);
  const dur = seconds === Infinity ? Infinity : (typeof seconds === 'number' && seconds > 0 ? seconds : DEFAULT_FORCED_SECONDS);
  w.forced = { kind, until: state.time.t + dur };
  if (opts && opts.byGod) w.forced.byGod = true;
  if (kind === 'clear') { w.drought = 0; w.darknessHold = 0; }
  if (w.kind !== kind) { w.kind = kind; sim.events.emit('weather:changed', { kind, forced: true }); }
  return true;
}

/** The god lets go: nature's own weather resumes (fields ease back by themselves). */
export function clearForcedWeather(sim) {
  const state = sim.state;
  if (!state) return;
  const w = ensureWeather(state);
  w.forced = null;
  if (w.kind !== w.natural) { w.kind = w.natural; sim.events.emit('weather:changed', { kind: w.kind, forced: false }); }
}

/** Raise (or set) the sky's darkness to `level` 0..1 and hold it there for `holdSeconds` before it may fade. */
export function setDarkness(sim, level, holdSeconds) {
  const state = sim.state;
  if (!state) return;
  const w = ensureWeather(state);
  w.darkness = sane(level, 0, 1, w.darkness);
  w.darknessHold = holdSeconds > 0 ? state.time.t + holdSeconds : 0;
}

/** Set Apollo's sunBoost (−1 dimmed sun .. +1 night driven into day) and hold it for `holdSeconds` before it may fade. */
export function setSunBoost(sim, level, holdSeconds) {
  const state = sim.state;
  if (!state) return;
  const w = ensureWeather(state);
  w.sunBoost = sane(level, -1, 1, w.sunBoost);
  w.sunBoostHold = holdSeconds > 0 ? state.time.t + holdSeconds : 0;
}
