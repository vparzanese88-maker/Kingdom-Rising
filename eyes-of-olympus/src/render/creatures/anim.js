// Small animation helpers shared by all creature rigs. Pure math on THREE.Bone rotations; no allocation per frame.
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** smoothstep(a, b, x) */
export const ss = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** 0→1→0 window: rises over [a,b], holds, falls over [c,d]. */
export const win = (x, a, b, c, d) => ss(a, b, x) * (1 - ss(c, d, x));
/** Overshooting ease for impacts (0..1 → 0..1 with a little bounce). */
export const easeOutBack = (t) => { t = sat(t); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
export const easeIn = (t) => { t = sat(t); return t * t * t; };
/** Cheap smooth pseudo-noise in −1..1 from time and a seed (sum of incommensurate sines). */
export const wob = (t, seed = 0) => 0.6 * Math.sin(t * 1.0 + seed * 17.3) + 0.3 * Math.sin(t * 2.3 + seed * 5.1 + 1.7) + 0.1 * Math.sin(t * 4.1 + seed * 9.7 + 0.3);

export function rot(b, x, y, z) { b.rotation.x += x; b.rotation.y += y; b.rotation.z += z; }

/**
 * A cycle phase in [0, 1) that runs at a changing rate (wing beats that quicken in a climb): integrated per pose from
 * A.dt, so a change of rate changes the speed of the beat, never its position. (sin(A.t * hz * TAU) jumped by
 * A.t * Δhz cycles whenever hz moved: at A.t = 40 s a rate change of 0.01 Hz in one frame threw the wings 0.4 beat.)
 * The phase lives on A under `key`; it starts where A.t * hz was, so a creature's first pose is unchanged.
 */
export function cyclePh(A, key, hz) {
  const p = A[key], dt = Number.isFinite(A.dt) && A.dt > 0 ? A.dt : 0;
  let v = Number.isFinite(p) ? p + hz * dt : A.t * hz;
  v %= 1; if (v < 0) v += 1;
  A[key] = v;
  return v;
}

/**
 * Travelling wave down a bone chain (tails, necks, tentacles, plumes).
 * names: rig.b lookup done by caller → pass the bone array. axis: 'x' | 'y' | 'z'.
 * amp grows by `gain` per link; `lag` is the phase delay per link.
 */
export function wave(bones, t, amp, speed, lag, axis, gain = 1.15, bias = 0) {
  let a = amp;
  for (let i = 0; i < bones.length; i++) {
    bones[i].rotation[axis] += Math.sin(t * speed - i * lag) * a + bias;
    a *= gain;
  }
}
/** Collect bones name0..name(n-1) from a rig into an array (done once at instantiate → cache on the rig). */
export function chainOf(rig, name, n) {
  const key = '_c_' + name;
  let c = rig[key];
  if (!c) { c = []; for (let i = 0; i < n; i++) { const b = rig.b[name + i]; if (b) c.push(b); } rig[key] = c; }
  return c;
}
