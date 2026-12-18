// Weather design tables: what each kind of weather looks like, how long natural fronts last and how the
// seasons weight them. PURE data + tiny helpers (no state, no rng).
//
// Units follow WeatherState in src/sim/state.js: cloud/precip/fog/lightning 0..1, wind m/s, temp °C.
// Time is in sim-seconds (TIME.DAY_SECONDS = 120 per day; 2 days per season).

/** Every weather kind the god may force. Nature itself produces all of them except 'ash'. */
export const KINDS = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog', 'drought', 'ash'];

/**
 * Target profile per kind. Pairs are [mild, severe]; a natural front draws one severity (weather.frontVar, 0..1)
 * for its whole life, the god's weather uses FORCED_SEVERITY.
 *   precip     precipitation intensity; whether it falls as rain or snow is decided by the air temperature
 *   lightning  may be negative at the mild end: clamped at 0, so only the heavier rain fronts carry thunder
 *   temp       offset from the seasonal/diurnal temperature;  tempMax / tempMin clamp the result
 *   darkness   (ash only) the sky darkening this kind holds up
 */
export const PROFILES = {
  clear:   { cloud: [0.06, 0.24], precip: [0, 0],       fog: [0, 0.02],    wind: [1.5, 5],   lightning: [0, 0],        temp: 0 },
  cloudy:  { cloud: [0.55, 0.82], precip: [0, 0],       fog: [0, 0.05],    wind: [3, 7.5],   lightning: [0, 0],        temp: -1 },
  rain:    { cloud: [0.84, 0.96], precip: [0.3, 0.72],  fog: [0.04, 0.14], wind: [4, 10],    lightning: [-0.22, 0.16], temp: -2 },
  storm:   { cloud: [0.97, 1],    precip: [0.78, 1],    fog: [0.05, 0.12], wind: [14, 23],   lightning: [0.55, 1],     temp: -3 },
  snow:    { cloud: [0.82, 0.95], precip: [0.4, 0.9],   fog: [0.05, 0.2],  wind: [1.5, 8],   lightning: [0, 0],        temp: -6, tempMax: -1.5 },
  fog:     { cloud: [0.4, 0.6],   precip: [0, 0],       fog: [0.6, 0.92],  wind: [0.4, 1.6], lightning: [0, 0],        temp: -1.5 },
  drought: { cloud: [0.01, 0.06], precip: [0, 0],       fog: [0, 0],       wind: [2.5, 6.5], lightning: [0, 0],        temp: 7, tempMin: 26 },
  ash:     { cloud: [0.8, 0.9],   precip: [0, 0],       fog: [0.12, 0.2],  wind: [3, 6],     lightning: [0.1, 0.2],    temp: -5, darkness: 0.75 },
};

/** Severity used when the god imposes a kind: a clean sky for 'clear', a gentle soaking rain, a full tempest… */
export const FORCED_SEVERITY = { clear: 0, cloudy: 0.7, rain: 0.5, storm: 1, snow: 0.85, fog: 1, drought: 0.5, ash: 1 };

/** How much faster every field moves while the god holds the weather (a divine command is felt within seconds). */
export const FORCED_RATE = 3;

/**
 * How much faster than nature the sky answers the god's command where it moves TOWARD that command: the cloud gathers
 * or parts, rain, snow, fog and thunder build, and the air chills for a god's snow. Gentle Rain is falling visibly
 * (rain above 0.25) within about three sim-seconds and a god's snow within about six. What dies away under the
 * command (snow melting off under Clear Skies, rain thinning) keeps FORCED_RATE, and natural fronts stay slow.
 */
export const FORCED_ONSET = 9;

/** Default length of god-forced weather when no duration is given: two days. */
export const DEFAULT_FORCED_SECONDS = 240;

/** Natural front length in sim-seconds, [min, max]. */
export const FRONT_SECONDS = {
  clear: [55, 150], cloudy: [35, 85], rain: [35, 80], storm: [40, 75], snow: [45, 85], fog: [26, 46], drought: [120, 215],
};

/** Mean temperature of each season (°C): spring, summer, autumn, winter. */
export const SEASON_TEMP = [16, 26, 14, 0];

/** Weights of the notable fronts that may follow fair weather, per season. */
export const NOTABLE_BY_SEASON = [
  [['rain', 4.5], ['storm', 4.5], ['fog', 1.5]],                    // spring: showers and the first thunder
  [['drought', 5.5], ['storm', 6.5], ['rain', 2.4], ['fog', 0.3]],  // summer: heat, drought spells, violent storms
  [['rain', 4], ['storm', 4.5], ['fog', 3]],                        // autumn: rain and mist
  [['snow', 8], ['fog', 1], ['rain', 0.6], ['storm', 0.6]],         // winter: snow
];

/** Chance that fair weather is followed by a notable front (otherwise the sky merely clouds over or clears). */
export const NOTABLE_CHANCE = 0.78;

export const isFair = (kind) => kind === 'clear' || kind === 'cloudy';
