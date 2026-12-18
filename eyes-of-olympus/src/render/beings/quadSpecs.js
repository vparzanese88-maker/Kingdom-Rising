// Anatomy tables for the four-legged animals (fauna AND the god's quadruped forms share them).
// Every length is in units of the withers height H (so a spec is size-independent); the animal faces +Z.
//
//   L        trunk length between the hip joint (z = −L/2) and the point of the shoulder (z = +L/2)
//   re, ce   how far the rump / the chest extend beyond those joints
//   top, bot, wid   the trunk's top line, underline and half-width at 8 stations from the rump to the base of the neck
//   front, hind     leg joints in the standing pose: [y, z-offset from the leg's root] × 4 = root joint, elbow/stifle, knee/hock, ground
//   legX     half the track width (front, hind);  legR  leg thickness multiplier;  foot  'hoof' | 'cloven' | 'paw'
//   neck     { len, elev (degrees above horizontal), r0:[w, up, down] at the base, r1 at the head }
//   head     { len, pitch (degrees the muzzle hangs below horizontal), st: [zFraction, y, halfWidth, up, down] }
//   ear      { len, w, z (fraction along the head), out (splay, radians), up }
//   tail     { len, r0, r1, droop (degrees below horizontal), kind: 'hair' | 'tuft' | 'bushy' | 'short' }
//   colours  base coat, belly, points (legs, muzzle), plus named extras; pattern(t, s, part, out) may repaint a vertex
export const QUAD_SPECS = {
  horse: {
    L: 0.95, re: 0.13, ce: 0.15,
    top: [0.80, 0.965, 0.985, 0.935, 0.95, 1.0, 0.94, 0.82], bot: [0.70, 0.56, 0.52, 0.455, 0.44, 0.46, 0.56, 0.67], wid: [0.06, 0.168, 0.178, 0.186, 0.172, 0.15, 0.11, 0.06],
    front: [[0.66, 0.05], [0.52, -0.06], [0.275, -0.03], [0, -0.03]], hind: [[0.80, 0], [0.56, 0.12], [0.315, -0.09], [0, -0.06]],
    legX: [0.115, 0.125], legR: 1, foot: 'hoof',
    neck: { len: 0.6, elev: 47, r0: [0.11, 0.115, 0.175], r1: [0.064, 0.074, 0.088] },
    head: { len: 0.41, pitch: 50, st: [[0, 0, 0.07, 0.075, 0.09], [0.28, 0, 0.083, 0.072, 0.108], [0.62, -0.012, 0.056, 0.052, 0.062], [0.9, -0.018, 0.053, 0.046, 0.052], [1, -0.022, 0.03, 0.03, 0.036]] },
    ear: { len: 0.1, w: 0.035, z: 0.04, out: 0.3, up: 0.06 },
    tail: { len: 0.72, r0: 0.045, r1: 0.02, droop: 68, kind: 'hair' },
    mane: 'horse',
    col: { base: '#5a4030', belly: '#6e5240', points: '#221915', mane: '#1c1512', hoof: '#2a2420' },
  },
  deer: {
    L: 0.9, re: 0.1, ce: 0.12,
    top: [0.84, 0.99, 1.0, 0.96, 0.965, 1.0, 0.935, 0.83], bot: [0.75, 0.63, 0.60, 0.55, 0.53, 0.55, 0.64, 0.73], wid: [0.04, 0.118, 0.126, 0.132, 0.126, 0.11, 0.08, 0.045],
    front: [[0.69, 0.04], [0.56, -0.05], [0.29, -0.02], [0, -0.02]], hind: [[0.84, 0], [0.6, 0.1], [0.34, -0.09], [0, -0.05]],
    legX: [0.08, 0.09], legR: 0.7, foot: 'cloven',
    neck: { len: 0.5, elev: 62, r0: [0.078, 0.082, 0.11], r1: [0.046, 0.052, 0.058] },
    head: { len: 0.27, pitch: 28, st: [[0, 0, 0.05, 0.052, 0.056], [0.33, 0, 0.06, 0.052, 0.064], [0.68, -0.01, 0.036, 0.034, 0.038], [0.93, -0.014, 0.03, 0.026, 0.03], [1, -0.014, 0.016, 0.016, 0.02]] },
    ear: { len: 0.13, w: 0.05, z: 0.06, out: 0.95, up: 0.04 },
    tail: { len: 0.13, r0: 0.03, r1: 0.012, droop: 55, kind: 'short' },
    col: { base: '#8a6a45', belly: '#d9cdb4', points: '#5e452c', hoof: '#221c18', rump: '#f0ead8', antler: '#b9a27c' },
  },
  cattle: {
    L: 1.08, re: 0.12, ce: 0.16,
    top: [0.80, 0.98, 0.99, 0.96, 0.97, 1.0, 0.92, 0.76], bot: [0.62, 0.44, 0.40, 0.36, 0.36, 0.385, 0.46, 0.58], wid: [0.08, 0.2, 0.222, 0.24, 0.222, 0.19, 0.14, 0.08],
    front: [[0.62, 0.05], [0.43, -0.06], [0.225, -0.03], [0, -0.03]], hind: [[0.78, 0], [0.5, 0.12], [0.27, -0.08], [0, -0.05]],
    legX: [0.13, 0.145], legR: 1.25, foot: 'cloven',
    neck: { len: 0.4, elev: 10, r0: [0.14, 0.165, 0.215], r1: [0.1, 0.112, 0.135] },
    head: { len: 0.35, pitch: 46, st: [[0, 0, 0.095, 0.082, 0.09], [0.3, 0, 0.105, 0.082, 0.1], [0.65, -0.005, 0.08, 0.066, 0.076], [0.93, -0.01, 0.08, 0.06, 0.066], [1, -0.012, 0.05, 0.046, 0.05]] },
    ear: { len: 0.11, w: 0.05, z: 0.05, out: 1.35, up: 0.0 },
    tail: { len: 0.62, r0: 0.03, r1: 0.012, droop: 82, kind: 'tuft' },
    horns: 'cattle',
    col: { base: '#7a5a3c', belly: '#927050', points: '#4a3524', hoof: '#241d18', horn: '#d8cfb8', muzzle: '#c9b9a0' },
  },
  boar: {
    L: 0.98, re: 0.1, ce: 0.18,
    top: [0.62, 0.80, 0.86, 0.93, 0.99, 1.0, 0.9, 0.72], bot: [0.5, 0.38, 0.36, 0.33, 0.32, 0.34, 0.4, 0.48], wid: [0.06, 0.15, 0.172, 0.19, 0.2, 0.2, 0.165, 0.11],
    front: [[0.56, 0.04], [0.37, -0.05], [0.175, -0.02], [0, -0.02]], hind: [[0.62, 0], [0.4, 0.1], [0.2, -0.06], [0, -0.03]],
    legX: [0.11, 0.115], legR: 1.05, foot: 'cloven',
    neck: { len: 0.2, elev: -4, r0: [0.17, 0.2, 0.2], r1: [0.132, 0.145, 0.14] },
    head: { len: 0.44, pitch: 20, st: [[0, 0, 0.122, 0.13, 0.13], [0.3, -0.012, 0.11, 0.11, 0.108], [0.65, -0.03, 0.07, 0.064, 0.06], [0.93, -0.04, 0.05, 0.046, 0.046], [1, -0.04, 0.046, 0.042, 0.042]] },
    ear: { len: 0.085, w: 0.055, z: 0.06, out: 0.75, up: 0.035 },
    tail: { len: 0.2, r0: 0.02, r1: 0.008, droop: 60, kind: 'tuft' },
    mane: 'ridge', tusks: true,
    col: { base: '#4a3a30', belly: '#5c4a3c', points: '#2a211c', hoof: '#1a1512', tusk: '#e8e0cc', mane: '#2a211c', muzzle: '#6a5648' },
  },
  goat: {
    L: 0.9, re: 0.1, ce: 0.12,
    top: [0.84, 0.985, 0.985, 0.96, 0.97, 1.0, 0.93, 0.82], bot: [0.70, 0.56, 0.52, 0.47, 0.47, 0.5, 0.58, 0.68], wid: [0.05, 0.13, 0.15, 0.16, 0.15, 0.13, 0.095, 0.05],
    front: [[0.66, 0.04], [0.5, -0.05], [0.255, -0.02], [0, -0.02]], hind: [[0.8, 0], [0.55, 0.1], [0.3, -0.08], [0, -0.05]],
    legX: [0.085, 0.095], legR: 0.8, foot: 'cloven',
    neck: { len: 0.36, elev: 56, r0: [0.075, 0.082, 0.105], r1: [0.048, 0.054, 0.06] },
    head: { len: 0.25, pitch: 34, st: [[0, 0, 0.055, 0.056, 0.058], [0.33, 0, 0.064, 0.056, 0.066], [0.68, -0.008, 0.04, 0.036, 0.042], [0.93, -0.012, 0.034, 0.028, 0.032], [1, -0.012, 0.018, 0.018, 0.022]] },
    ear: { len: 0.11, w: 0.045, z: 0.07, out: 1.5, up: -0.02 },
    tail: { len: 0.1, r0: 0.025, r1: 0.012, droop: -40, kind: 'short' },
    horns: 'goat', beard: true,
    col: { base: '#c9c2b2', belly: '#e2dccd', points: '#8f8676', hoof: '#2a2420', horn: '#6f6658' },
  },
  sheep: {
    L: 0.92, re: 0.11, ce: 0.13,
    top: [0.88, 1.04, 1.06, 1.05, 1.06, 1.05, 0.97, 0.82], bot: [0.66, 0.47, 0.43, 0.39, 0.39, 0.42, 0.52, 0.64], wid: [0.09, 0.21, 0.232, 0.24, 0.232, 0.21, 0.15, 0.08],
    front: [[0.62, 0.04], [0.46, -0.05], [0.225, -0.02], [0, -0.02]], hind: [[0.76, 0], [0.5, 0.1], [0.27, -0.07], [0, -0.04]],
    legX: [0.1, 0.105], legR: 0.85, foot: 'cloven',
    neck: { len: 0.3, elev: 40, r0: [0.11, 0.12, 0.13], r1: [0.066, 0.072, 0.078] },
    head: { len: 0.23, pitch: 36, st: [[0, 0, 0.062, 0.062, 0.062], [0.33, 0, 0.066, 0.058, 0.066], [0.68, -0.008, 0.044, 0.04, 0.044], [0.93, -0.012, 0.038, 0.03, 0.034], [1, -0.012, 0.02, 0.02, 0.024]] },
    ear: { len: 0.085, w: 0.04, z: 0.1, out: 1.5, up: -0.01 },
    tail: { len: 0.12, r0: 0.035, r1: 0.02, droop: 70, kind: 'short' },
    wool: true,
    col: { base: '#e4dccb', belly: '#ece6d8', points: '#3a322c', hoof: '#1f1a17', face: '#4a403a' },
  },
  wolf: {
    L: 1.05, re: 0.09, ce: 0.12,
    top: [0.80, 0.95, 0.96, 0.95, 0.97, 1.0, 0.92, 0.8], bot: [0.72, 0.62, 0.62, 0.57, 0.52, 0.52, 0.6, 0.7], wid: [0.04, 0.11, 0.116, 0.13, 0.136, 0.126, 0.09, 0.05],
    front: [[0.70, 0.05], [0.55, -0.07], [0.2, -0.01], [0, 0.02]], hind: [[0.82, 0], [0.6, 0.13], [0.26, -0.12], [0, -0.05]],
    legX: [0.085, 0.09], legR: 1.0, foot: 'paw',
    neck: { len: 0.34, elev: 28, r0: [0.1, 0.1, 0.115], r1: [0.078, 0.078, 0.084] },
    head: { len: 0.31, pitch: 12, st: [[0, 0, 0.085, 0.082, 0.078], [0.3, 0.006, 0.098, 0.086, 0.074], [0.5, -0.014, 0.058, 0.05, 0.052], [0.9, -0.026, 0.042, 0.036, 0.04], [1, -0.028, 0.026, 0.026, 0.03]] },
    ear: { len: 0.1, w: 0.056, z: 0.12, out: 0.35, up: 0.045 },
    tail: { len: 0.44, r0: 0.045, r1: 0.02, droop: 62, kind: 'bushy' },
    ruff: 0.25,
    col: { base: '#6b6a68', belly: '#cfcac0', points: '#b9b4a8', hoof: '#1c1a19', saddle: '#3a3938', muzzle: '#d9d4ca' },
  },
  lion: {
    L: 1.14, re: 0.1, ce: 0.13,
    top: [0.78, 0.94, 0.95, 0.93, 0.95, 1.0, 0.93, 0.8], bot: [0.68, 0.56, 0.56, 0.52, 0.47, 0.47, 0.56, 0.66], wid: [0.05, 0.15, 0.152, 0.162, 0.172, 0.166, 0.12, 0.07],
    front: [[0.68, 0.05], [0.5, -0.07], [0.175, -0.01], [0, 0.03]], hind: [[0.8, 0], [0.56, 0.14], [0.24, -0.11], [0, -0.03]],
    legX: [0.12, 0.125], legR: 1.55, foot: 'paw',
    neck: { len: 0.36, elev: 22, r0: [0.13, 0.13, 0.15], r1: [0.1, 0.105, 0.112] },
    head: { len: 0.34, pitch: 10, st: [[0, 0, 0.12, 0.115, 0.11], [0.3, 0.008, 0.132, 0.118, 0.105], [0.55, -0.012, 0.096, 0.082, 0.086], [0.9, -0.024, 0.084, 0.066, 0.074], [1, -0.024, 0.056, 0.05, 0.06]] },
    ear: { len: 0.06, w: 0.055, z: 0.12, out: 0.75, up: 0.04 },
    tail: { len: 0.78, r0: 0.03, r1: 0.016, droop: 70, kind: 'tuft' },
    mane: 'lion',
    col: { base: '#b8924e', belly: '#d9c394', points: '#a67f42', hoof: '#2a211a', mane: '#5e3d1c', muzzle: '#e6d6b0' },
  },
};

/** A heavier, bigger-horned bull derived from the cattle table (the god's form; also used for penned bulls). */
QUAD_SPECS.bull = {
  ...QUAD_SPECS.cattle,
  top: [0.80, 0.98, 0.99, 0.975, 1.0, 1.06, 0.97, 0.78], bot: [0.62, 0.45, 0.41, 0.36, 0.34, 0.36, 0.44, 0.57], wid: [0.085, 0.205, 0.225, 0.245, 0.24, 0.215, 0.165, 0.1],
  neck: { len: 0.4, elev: 8, r0: [0.165, 0.2, 0.25], r1: [0.115, 0.13, 0.15] },
  horns: 'bull', legR: 1.35,
  col: { base: '#e9e4d8', belly: '#f2eee4', points: '#b9b0a0', hoof: '#3a3028', horn: '#b9a16b', muzzle: '#b9a898' },
};
QUAD_SPECS.stag = { ...QUAD_SPECS.deer, antlers: true };

/** Colour overrides for a god's form: its catalogue colour becomes the coat, the accent the mane / belly / horn as fits the species. */
export function formColours(type, color, accent) {
  switch (type) {
    case 'wolf': return { base: color, belly: accent, points: accent, saddle: '#3a3938', muzzle: '#dcd8d0', hoof: '#1c1a19' };
    case 'stag': return { base: color, belly: accent, rump: '#f4efe0', points: '#5e452c', hoof: '#221c18', antler: '#d9c79a' };
    case 'bull': return { base: color, belly: '#f4f0e6', points: '#c9c0b0', hoof: '#3a3028', horn: accent, muzzle: '#b9a898' };
    case 'horse': return { base: color, belly: '#34333a', points: '#131216', mane: accent, hoof: '#16151a' };
    case 'lion': return { base: color, belly: '#dcc79a', points: '#a67f42', mane: accent, muzzle: '#e8d9b4', hoof: '#2a211a' };
    case 'boar': return { base: color, belly: '#5c4a3c', points: '#2a211c', tusk: accent, mane: '#241c18', muzzle: '#6a5648', hoof: '#1a1512' };
    default: return null;
  }
}
