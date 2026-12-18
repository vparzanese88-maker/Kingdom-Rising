// REAL-TIME EASING — how the renderer lets what it draws catch up with the simulation's slow fields (the weather).
// Owner: engine. Pure (no three.js), unit-tested (tests/unit/fix7-render8.test.js, 'H2').
//
// The game hands every subsystem a frame time clamped to 0.1 s (game.js `rdt`), so that one long stall cannot fling
// animation. Easing the drawn weather with that clamped time made it a frame-count lag: at 1 fps (software WebGL, a
// busy laptop) the drawn rain crawled toward the sim's at a tenth of its intended speed (0.26 after 15 real seconds of
// a god's Gentle Rain). The weather eases instead over the frame's REAL length (game.realDt), capped at EASE_MAX_DT so
// a tab coming back from the background still fades in rather than snapping.

/** The longest real frame the weather easing honours (s). Below 0.5 fps the drawn weather still moves in real time. */
export const EASE_MAX_DT = 2;

/**
 * Seconds to ease over this frame: the frame's real length `realDt` (unclamped, as game.realDt publishes it), never
 * less than the clamped `rdt` the frame was given and never more than `max`. Non-finite input falls back to `rdt`.
 */
export function easeDt(rdt, realDt, max = EASE_MAX_DT) {
  const r = typeof rdt === 'number' && rdt > 0 && Number.isFinite(rdt) ? rdt : 0;
  const t = typeof realDt === 'number' && Number.isFinite(realDt) && realDt > r ? realDt : r;
  return Math.min(max, t);
}

/** Frame-rate independent exponential approach of `cur` toward `target` at `rate` (1/s) over `dt` seconds. */
export function easeToward(cur, target, rate, dt) {
  return cur + (target - cur) * (1 - Math.exp(-rate * Math.max(0, dt)));
}

const clampV = (v, a, b) => (v < a ? a : v > b ? b : v);
const num = (v, d) => (Number.isFinite(v) ? v : d);
const to = (ws, key, v, kk) => { ws[key] += (clampV(num(v, 0), -1, 1) - ws[key]) * kk; };

/** Rates (1/s) at which the drawn weather follows state.weather: the slow fields, and darkness / sun boost (quicker). */
export const WEATHER_RATE = 0.85, WEATHER_RATE_FAST = 2.5;

/**
 * One frame of the engine's drawn weather `ws` (cloud, rain, snow, fog, storm, darkness, sunBoost, ash, wetness,
 * snowCover, wind, wx, wz) following the simulation's `w` (state.weather) over `dt` REAL seconds (see easeDt).
 * snap: jump straight to the sim's values (first frame, a loaded or replaced world). Mutates and returns ws.
 */
const NONE = Object.freeze({});
export function easeWeather(ws, w, dt, snap = false) {
  w = w || NONE;
  const k = snap ? 1 : 1 - Math.exp(-dt * WEATHER_RATE), kf = snap ? 1 : 1 - Math.exp(-dt * WEATHER_RATE_FAST);
  to(ws, 'cloud', w.cloud, k); to(ws, 'rain', w.rain, k); to(ws, 'snow', w.snow, k); to(ws, 'fog', w.fog, k);
  to(ws, 'storm', w.kind === 'storm' ? 1 : num(w.lightning, 0) * 0.7, k); to(ws, 'darkness', w.darkness, kf); to(ws, 'sunBoost', w.sunBoost, kf);
  to(ws, 'ash', w.kind === 'ash' ? 1 : 0, k); to(ws, 'wetness', w.wetness, k); to(ws, 'snowCover', w.snowCover, k);
  ws.wind += (clampV(num(w.wind, 3), 0, 60) - ws.wind) * k;
  const wd = num(w.windDir, 0.6), tx = Math.sin(wd), tz = Math.cos(wd);
  ws.wx += (tx - ws.wx) * k; ws.wz += (tz - ws.wz) * k;
  const l = Math.hypot(ws.wx, ws.wz) || 1; ws.wx /= l; ws.wz /= l;
  return ws;
}
