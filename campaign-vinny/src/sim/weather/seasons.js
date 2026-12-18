// Season helpers: pure functions of the state that other modules reach through sim.api
// (seasonName, isWinter, daylight, growingFactor). No rng, no mutation.
import { clamp, smoothstep } from '../../core/rng.js';
import { TIME } from '../data/ages.js';

/** Seasons by index, as stored in state.time.season. */
export const SPRING = 0, SUMMER = 1, AUTUMN = 2, WINTER = 3;

// Half the length of the day as a fraction of dayPhase. 0.25 puts sunrise at 0.25 and sunset at 0.75 (the documented
// clock); summer days are a little longer, winter days a little shorter.
const HALF_DAY = [0.25, 0.275, 0.25, 0.22];

/** Clamp a season index that some other system may have written carelessly. */
export function seasonIndex(time) {
  const s = time ? time.season | 0 : 0;
  return s < 0 ? 0 : s > 3 ? 3 : s;
}

/** 'Spring' | 'Summer' | 'Autumn' | 'Winter'. */
export function seasonNameOf(time) { return TIME.SEASONS[seasonIndex(time)]; }

/**
 * Astronomical daylight 0..1 from the time of day and the season: 0 deep night, ≈0.25 at sunrise/sunset
 * (twilight is included), 1 through the middle of the day. Weather does not enter into it.
 */
export function daylightOf(time) {
  const phase = Number.isFinite(time.dayPhase) ? time.dayPhase : 0.5;
  const x = clamp((phase - 0.5) / HALF_DAY[seasonIndex(time)], -2, 2); // −1 sunrise · 0 noon · +1 sunset
  const elevation = Math.cos(x * Math.PI * 0.5);                        // 1 at noon, 0 on the horizon, −1 at midnight
  return smoothstep(-0.18, 0.35, elevation);
}

/** Sunlight actually reaching the ground, 0..1: daylight shifted by Apollo's sunBoost, cut by cloud, fog and darkness. */
export function insolationOf(state) {
  const w = state.weather;
  const sun = clamp(daylightOf(state.time) + w.sunBoost, 0, 1);
  return sun * (1 - 0.7 * w.cloud) * (1 - 0.5 * w.fog) * (1 - w.darkness);
}

const SEASON_GROWTH = [1.0, 1.1, 0.7, 0.15];

/**
 * Crop / plant growth multiplier, 0..1.5. 1 is an ordinary good growing day; a warm, well-watered spring or summer
 * day exceeds it; frost, snow on the fields, drought and a darkened sky drive it toward 0.
 */
export function growingFactorOf(state) {
  const w = state.weather;
  const warmth = smoothstep(2, 13, w.temp) * (1 - 0.6 * smoothstep(32, 42, w.temp));
  const water = (0.8 + 0.5 * w.wetness) * (1 - 0.85 * w.drought);
  const g = SEASON_GROWTH[seasonIndex(state.time)] * warmth * water * (1 - w.snowCover) * (1 - 0.7 * w.darkness);
  return Number.isFinite(g) ? clamp(g, 0, 1.5) : 0;
}
