// BEASTS — small maths and terrain helpers shared by the creature AI and the animal-form controller. PURE JS.
import { WORLD, heightAt } from '../world.js';

export const TAU = Math.PI * 2;
/** Game gravity for jumps, leaps and falling bodies (m/s²; a little heavier than Earth's so arcs feel snappy). */
export const GRAVITY = 19.6;
/** Nothing owned by this module moves closer than this to the map edge. */
export const EDGE = WORLD.HALF - 24;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Finite number or the default. */
export const fin = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const clampEdge = (v) => (v < -EDGE ? -EDGE : v > EDGE ? EDGE : v);

/** Wrap an angle to (−π, π]. */
export function wrapAngle(a) {
  if (!Number.isFinite(a)) return 0;
  a %= TAU;
  if (a > Math.PI) a -= TAU; else if (a <= -Math.PI) a += TAU;
  return a;
}
/** Shortest signed turn from `from` to `to`. */
export const angDiff = (from, to) => wrapAngle(to - from);
/** Rotate heading `h` toward `want` by at most `maxStep` radians. */
export function turnToward(h, want, maxStep) {
  const d = wrapAngle(want - h);
  return wrapAngle(h + (d > maxStep ? maxStep : d < -maxStep ? -maxStep : d));
}
/** Move `v` toward `target` by at most `step`. */
export function approach(v, target, step) {
  return v < target ? Math.min(target, v + step) : Math.max(target, v - step);
}
/** Frame-rate independent exponential smoothing factor. */
export const smooth = (rate, dt) => 1 - Math.exp(-rate * dt);

/** Water depth (m) at a point; negative on land. */
export const depthAt = (world, x, z) => world.seaLevel - heightAt(world, x, z);

const SPOT = { x: 0, z: 0 };
/**
 * Nearest point (searched in widening rings) where `ok(world, x, z)` holds. Returns a SHARED object {x,z}
 * (copy the numbers at once) or null when nothing within maxR qualifies.
 */
export function findSpot(world, x, z, ok, maxR, step = 16) {
  if (ok(world, x, z)) { SPOT.x = x; SPOT.z = z; return SPOT; }
  for (let r = step; r <= maxR; r += step) {
    const n = Math.max(8, Math.floor((TAU * r) / step));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU;
      const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (px < -EDGE || px > EDGE || pz < -EDGE || pz > EDGE) continue;
      if (ok(world, px, pz)) { SPOT.x = px; SPOT.z = pz; return SPOT; }
    }
  }
  return null;
}

/** Deterministic per-entity angle/unit value from an id (for formation slots, staggering) — no RNG state consumed. */
export function idUnit(id, salt = 0) {
  let h = Math.imul((id | 0) + 0x9e37 + salt * 7919, 0x85ebca6b);
  h ^= h >>> 15; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** True between dusk and dawn. */
export const isNight = (state) => state.time.dayPhase < 0.23 || state.time.dayPhase > 0.79;
