// Geometry for mortals: body parts, ancient Greek garments, arms and armour, tools and loads.
// Every part is built in the local frame of the joint it hangs from (see the skeleton constants in SK), 1 unit = 1 m,
// for a 1.70 m adult. Garments are white with baked fold shading so the instance colour dyes them; skin parts likewise.
import * as THREE from 'three';
import { Geo, lin, noise2 } from './geo.js';

/** The human skeleton (metres). Pelvis frame origin = the hip-joint line; the figure faces +Z. */
export const SK = {
  HIP: 0.90,     // sole → hip joint when standing
  TH: 0.43,      // thigh
  SH: 0.47,      // knee → sole
  HX: 0.085,     // hip joint half spacing
  NECK: 0.53,    // pelvis → neck base (head frame origin)
  SHY: 0.475,    // pelvis → shoulder joint
  SHX: 0.207,    // shoulder half width (male; women ×0.9)
  UA: 0.29,      // upper arm
  GRIP: 0.34,    // elbow → grip point in the palm
  WAIST: 0.13,   // pelvis → waist (skirt hangs from here)
  HEADTOP: 0.29, // neck base → top of the hair
};

const W = [1, 1, 1];
/** Scale the radii columns (and optionally the path) of sagittal station rows. */
const fat = (rows, kw, kd = kw, ky = 1) => rows.map((r) => [r[0] * ky, r[1] * ky, r[2] * kw, r[3] * kd, r[4] * kd]);
const SOLE = lin('#3a2a1c');

/** Soft vertical fold shading for cloth: darker in the valleys of `n` folds. */
const folds = (a, n, depth) => 1 - depth * (0.5 - 0.5 * Math.cos(a * Math.PI * 2 * n));

function torso(sex, seg, rings) {
  const g = new Geo();
  const f = sex === 'f';
  // path runs up: [y, z, halfWidth, back, front]
  const st = f ? [
    [-0.06, 0, 0.150, 0.100, 0.100], [0.02, 0, 0.170, 0.112, 0.108], [0.10, 0, 0.158, 0.106, 0.106], [0.14, 0, 0.128, 0.088, 0.090],
    [0.22, 0.004, 0.132, 0.090, 0.104], [0.33, 0.012, 0.150, 0.094, 0.128], [0.42, 0.002, 0.168, 0.092, 0.100], [0.485, -0.006, 0.160, 0.078, 0.074], [0.525, -0.008, 0.075, 0.058, 0.052],
  ] : [
    [-0.06, 0, 0.148, 0.098, 0.100], [0.02, 0, 0.164, 0.106, 0.106], [0.14, 0, 0.142, 0.092, 0.098],
    [0.30, 0.008, 0.172, 0.104, 0.122], [0.42, 0, 0.196, 0.100, 0.106], [0.49, -0.006, 0.186, 0.084, 0.078], [0.527, -0.008, 0.085, 0.060, 0.054],
  ];
  g.sag(fat(st, 1.09, 1.08), {
    n: rings, seg, capE: true, capS: true, e: 2.3,
    col: (t, s, out, a) => {
      const y = -0.06 + t * 0.59;
      let k = folds(a, f ? 7 : 5, 0.26) * (0.88 + 0.12 * Math.min(1, s * 1.4 + 0.3));
      if (Math.abs(y - 0.135) < 0.022) k *= 0.42;                     // girdle
      else if (f && y > 0.05 && y < 0.1) k *= 0.8;                    // shadow under the overfold of the peplos
      if (y > 0.46) k *= 0.82;                                         // neckline / shoulder seam
      out[0] = k; out[1] = k; out[2] = k;
    },
    rmod: f ? (a, t) => { const y = -0.06 + t * 0.59; return y > 0.03 && y < 0.115 ? 1.06 : 1; } : undefined,
  });
  return g.build();
}

/** Bare male torso for men at heavy work (skin instance colour). */
function torsoBare(seg, rings) {
  const g = new Geo();
  g.sag(fat([
    [-0.06, 0, 0.146, 0.096, 0.098], [0.02, 0, 0.158, 0.102, 0.102], [0.14, 0, 0.140, 0.090, 0.096],
    [0.30, 0.008, 0.170, 0.102, 0.120], [0.42, 0, 0.194, 0.098, 0.104], [0.49, -0.006, 0.184, 0.082, 0.076], [0.527, -0.008, 0.085, 0.060, 0.054],
  ], 1.08, 1.07), {
    n: rings, seg, capE: true, capS: true, e: 2.3,
    col: (t, s, out, a) => {
      const y = -0.06 + t * 0.59;
      let k = 0.92 + 0.08 * Math.cos(a * Math.PI * 2);                // soft front/back modelling
      if (y > 0.27 && y < 0.31 && s > 0.6) k *= 0.86;                  // line under the chest
      if (s > 0.92 && y > 0.05 && y < 0.3) k *= 0.9;                   // linea alba
      out[0] = k; out[1] = k * 0.985; out[2] = k * 0.97;
    },
  });
  return g.build();
}

/** Skirt of the chiton / peplos: hangs from the waist, unit length (scaled per person). Path runs down: [y, z, w, front, back]. */
function skirt(seg) {
  const g = new Geo();
  const rows = [[0.03, 0, 0.140, 0.094, 0.090], [-0.06, 0, 0.165, 0.112, 0.112], [-0.3, 0, 0.180, 0.130, 0.126], [-0.65, 0, 0.196, 0.150, 0.142], [-0.86, 0, 0.205, 0.161, 0.152],
    [-0.9, 0, 0.207, 0.163, 0.154], [-0.94, 0, 0.209, 0.165, 0.156], [-1.0, 0, 0.212, 0.168, 0.158], [-0.985, 0, 0.09, 0.07, 0.07]];
  const nr = rows.length;
  const nf = Math.round(seg / 2);
  g.sag(rows, {
    seg, capE: true,
    // folds deepen toward the hem, with a second, finer set breaking up the regular pleats
    rmod: (a, t) => (t > 0.15 ? 1 + Math.min(1, (t - 0.15) * 2.5) * (0.065 * Math.cos(a * Math.PI * 2 * nf) + 0.025 * Math.sin(a * Math.PI * 2 * (nf - 3) + 1.3)) : 1),
    col: (t, s, out, a, i) => {
      const y = rows[i][0];
      // dyed wool is never even: a broad mottle, fold shading, the woven border at the hem and a band above it
      const mott = 0.92 + 0.16 * noise2(a * 5 + 11, y * 3);
      let k = i === nr - 1 ? 0.22 : folds(a, nf, 0.42) * (0.78 + 0.22 * Math.min(1, Math.max(0, 1 + y))) * mott;
      if (i === nr - 2) k *= 0.5;                                      // woven border at the hem
      else if (i === nr - 4) k *= 0.66;                                // a narrow band above it
      out[0] = k; out[1] = k * (0.98 + 0.04 * noise2(a * 3, y * 2)); out[2] = k;
    },
  });
  // an uneven hem: the cloth hangs lower in the fold valleys and rides up over the knees at front
  for (let i = 4; i < nr; i++) for (let k = 0; k < seg; k++) {
    const a = k / seg, j = (i * seg + k) * 3 + 1;
    g.p[j] += (i - 3) / (nr - 4) * -0.022 * (0.5 - 0.5 * Math.cos(a * Math.PI * 2 * nf)) + 0.018 * Math.max(0, Math.cos((a - 0.5) * Math.PI * 2)) - 0.012 * noise2(a * 9, 3);
  }
  return g.build();
}

const HS = 1.1;   // heads are drawn a touch large: figures are mostly seen small
// Head rows at the heights of the features (neck base = 0; rows from the chin up are scaled by HS): [y, z, halfWidth, back, front]
const HEAD_ROWS = [
  [-0.09, -0.006, 0.055, 0.058, 0.052], [0.018, 0.0, 0.054, 0.058, 0.054],
  [0.040, 0.016, 0.050, 0.060, 0.050],   // under the jaw
  [0.056, 0.014, 0.060, 0.068, 0.066],   // chin
  [0.070, 0.012, 0.064, 0.074, 0.076],   // lower lip
  [0.079, 0.012, 0.066, 0.077, 0.081],   // mouth line
  [0.088, 0.012, 0.068, 0.079, 0.083],   // upper lip
  [0.099, 0.011, 0.070, 0.082, 0.084],   // nose base
  [0.112, 0.009, 0.073, 0.086, 0.085],   // nose tip / cheekbones
  [0.128, 0.007, 0.075, 0.089, 0.086],   // under the eyes
  [0.140, 0.005, 0.076, 0.091, 0.084],   // lower lid
  [0.148, 0.004, 0.076, 0.092, 0.083],   // eyes
  [0.156, 0.002, 0.076, 0.093, 0.085],   // upper lid
  [0.166, 0.0, 0.076, 0.094, 0.087],     // brow ridge
  [0.185, -0.003, 0.072, 0.092, 0.080],  // forehead
  [0.205, -0.005, 0.066, 0.086, 0.072], [0.224, -0.008, 0.052, 0.071, 0.056], [0.239, -0.01, 0.031, 0.043, 0.035], [0.249, -0.012, 0.005, 0.007, 0.006],
];
const headRow = (i) => HEAD_ROWS[i][0];
/**
 * A head with the features in the shape and in the vertex colour: brow ridge over sunken sockets, a nose (ridge and tip),
 * cheekbones, lips and chin, ears, set-in dark eyes, eyebrows and a lip line. detail = false gives the mid-distance egg.
 */
function head(seg, rings, detail) {
  const g = new Geo();
  if (!detail) {
    g.sag([HEAD_ROWS[0], HEAD_ROWS[1], HEAD_ROWS[3], HEAD_ROWS[7], HEAD_ROWS[11], HEAD_ROWS[14], HEAD_ROWS[15], HEAD_ROWS[17], HEAD_ROWS[18]]
      .map((r, i) => (i < 2 ? r : r.map((v) => v * HS))), {
      n: rings, seg, e: 2.15, capS: true,
      col: (t, s, out) => { const y = (-0.09 + t * (0.249 * HS + 0.09)) / HS; const k = y < 0.03 ? 0.85 : 1; out[0] = k; out[1] = k * 0.98; out[2] = k * 0.97; },
    });
    return g.build();
  }
  const nR = HEAD_ROWS.length;
  const ringOf = (t) => Math.round(t * (nR - 1));
  g.sag(HEAD_ROWS.map((r, i) => (i < 2 ? r : r.map((v) => v * HS))), {
    seg, e: 2.15, capS: true,
    // a = 0.5 is the nose line; side = angular distance from it (0 … 0.5 of a turn)
    rmod: (a, t) => {
      const i = ringOf(t), y = headRow(i), side = Math.abs(a - 0.5);
      let k = 1;
      if (side < 0.04) {                                               // the midline: nose, philtrum, chin
        if (y > 0.095 && y < 0.15) k = y < 0.105 ? 1.05 : y < 0.12 ? 1.1 : y < 0.135 ? 1.07 : 1.035;
        else if (y > 0.052 && y < 0.06) k = 1.05;                      // point of the chin
        else if (y > 0.077 && y < 0.081) k = 0.985;                    // the lips part
      } else if (side < 0.14) {                                        // eyes and cheeks
        if (y > 0.136 && y < 0.16) k = 0.955;                          // eye sockets
        else if (y > 0.16 && y < 0.17) k = 1.025;                      // brow ridge
        else if (y > 0.108 && y < 0.132) k = 1.03;                     // cheekbones
        else if (y > 0.06 && y < 0.074) k = 0.985;                     // below the mouth corners
      } else if (side < 0.2) {
        if (y > 0.108 && y < 0.132) k = 1.035;                         // cheekbone, outer
        else if (y > 0.136 && y < 0.16) k = 0.985;                     // temple
        else if (y > 0.035 && y < 0.072) k = 1.03;                     // angle of the jaw
      }
      return k;
    },
    col: (t, s, out, a, i) => {
      const y = headRow(i), side = Math.abs(a - 0.5);
      let r = 1, gg = 1, b = 1;
      if (side < 0.04) {
        if (y > 0.077 && y < 0.081) { r = 0.56; gg = 0.36; b = 0.34; }                       // lip line
        else if ((y > 0.068 && y < 0.072) || (y > 0.086 && y < 0.09)) { r = 0.9; gg = 0.64; b = 0.6; }  // lips
        else if (y > 0.097 && y < 0.101) { r = 0.84; gg = 0.78; b = 0.76; }                 // under the nose
      } else if (side < 0.09) {
        if (y > 0.077 && y < 0.081) { r = 0.8; gg = 0.6; b = 0.56; }                        // mouth corners
        else if (y > 0.154 && y < 0.158) { r = 0.62; gg = 0.55; b = 0.52; }                 // upper lid crease
        else if (y > 0.138 && y < 0.15) { r = 0.82; gg = 0.76; b = 0.74; }                  // socket shadow
        else if (y > 0.164 && y < 0.168) { r = 0.46; gg = 0.38; b = 0.34; }                 // eyebrows
      } else if (side < 0.2) {
        if (y > 0.164 && y < 0.168 && side < 0.14) { r = 0.52; gg = 0.43; b = 0.39; }        // tail of the eyebrows
        else if (y > 0.108 && y < 0.132 && side < 0.14) { r = 1.03; gg = 0.93; b = 0.9; }   // flush of the cheeks
        else if (y > 0.138 && y < 0.15 && side < 0.14) { r = 0.88; gg = 0.83; b = 0.81; }
      }
      if (y < 0.03) { r *= 0.85; gg *= 0.82; b *= 0.8; }                // neck in the shadow of the jaw
      else if (y < 0.045) { r *= 0.9; gg *= 0.88; b *= 0.86; }
      if (s < 0.25 && y > 0.06 && y < 0.17) { r *= 0.97; gg *= 0.96; b *= 0.96; }          // back of the head (under the hair)
      out[0] = r; out[1] = gg; out[2] = b;
    },
  });
  // nose: a wedge from the bridge to the tip, with nostril wings
  g.loft([[0, 0.147 * HS, 0.086 * HS, 0.006, 0.006, 0.004], [0, 0.124 * HS, 0.097 * HS, 0.0075, 0.0075, 0.005], [0, 0.108 * HS, 0.105 * HS, 0.0105, 0.009, 0.008], [0, 0.099 * HS, 0.093 * HS, 0.011, 0.006, 0.006]],
    { seg: 6, capS: true, capE: true, col: (t, s, out) => { const k = t > 0.8 ? 0.88 : 1; out[0] = k * 1.01; out[1] = k * 0.95; out[2] = k * 0.93; } });
  // eyes: dark, set in the sockets, a little proud of the lids
  const ey = 0.148 * HS, ex = 0.0305 * HS, ehw = 0.076 * HS, efr = 0.083 * HS * 0.955;
  const ez = 0.004 * HS + efr * Math.pow(Math.max(0, 1 - Math.pow(ex / ehw, 2.15)), 1 / 2.15) - 0.005;
  for (const sx of [-1, 1]) g.ball([sx * ex, ey, ez], [0.0105, 0.0058, 0.006], [0.2, 0.15, 0.13], { seg: 6, rings: 3 });
  // ears
  for (const sx of [-1, 1]) g.ball([sx * 0.075 * HS, 0.136 * HS, -0.008 * HS], [0.011, 0.027, 0.019], [0.9, 0.8, 0.77], { seg: 6, rings: 4 });
  return g.build();
}

// Hair shell rows, path runs up: [y, z, halfWidth, back, front]
const HAIR_ROWS = [[0.035, -0.05, 0.05, 0.05, 0.026], [0.09, -0.032, 0.079, 0.08, 0.044], [0.14, -0.02, 0.085, 0.087, 0.086], [0.19, -0.012, 0.081, 0.091, 0.092], [0.236, -0.012, 0.06, 0.072, 0.068], [0.265, -0.014, 0.008, 0.01, 0.01]].map((r) => r.map((v) => v * HS));
// streaked colour: locks run down the head (long in t, narrow in a), lighter where the hair catches the sky on top
const hairCol = (t, s, out, a) => {
  const k = (0.66 + 0.34 * noise2(a * 34, t * 2.2) + 0.12 * noise2(a * 97 + 3.1, t * 5)) * (0.9 + 0.18 * t);
  out[0] = k; out[1] = k * 0.985; out[2] = k * 0.97;
};
/** Locks in the silhouette of a hair shell: soft ridges round the sides and back, none over the brow. */
const hairLocks = (n, amp) => (a, t) => { const side = Math.abs(a - 0.5); return side < 0.12 ? 1 : 1 + amp * Math.min(1, (side - 0.12) * 6) * (1 - 0.6 * t) * Math.sin(a * Math.PI * 2 * n + 1.7 * Math.sin(a * 19)); };

function hairShort(seg, n = 7) {
  const g = new Geo();
  g.sag(HAIR_ROWS, { n, seg, col: hairCol, capS: true, e: 2.1, rmod: hairLocks(Math.round(seg * 0.6), 0.04) });
  return g.build();
}
function hairBun(seg) {
  const g = new Geo();
  g.sag(HAIR_ROWS, { n: 7, seg, col: hairCol, capS: true, e: 2.1, rmod: hairLocks(Math.round(seg * 0.6), 0.04) });
  g.ball([0, 0.165 * HS, -0.12 * HS], [0.052, 0.05, 0.052], [0.8, 0.8, 0.8], { seg: Math.max(5, seg - 2), rings: 4 });
  g.sag([[0.18, -0.085, 0.066, 0.012, 0.012], [0.2, 0.0, 0.082, 0.012, 0.012], [0.19, 0.08, 0.05, 0.01, 0.01]].map((r) => r.map((v) => v * HS)), { seg: 4, col: [1.5, 1.5, 1.5] }); // ribbon over the crown
  return g.build();
}
function hairLoose(seg) {
  const g = new Geo();
  g.sag(HAIR_ROWS, { n: 7, seg, col: hairCol, capS: true, e: 2.1, rmod: hairLocks(Math.round(seg * 0.6), 0.04) });
  // a fall of hair down the back — path runs down: [y, z, w, front, back]
  g.sag([[0.13, -0.082, 0.076, 0.032, 0.032], [0.0, -0.092, 0.084, 0.032, 0.036], [-0.14, -0.108, 0.074, 0.024, 0.03], [-0.25, -0.118, 0.04, 0.014, 0.016]], { n: 6, seg: Math.max(5, seg - 2), col: hairCol, capE: true, rmod: (a, t) => 1 + 0.12 * Math.sin(a * Math.PI * 2 * 5 + t * 2) * Math.min(1, t * 3) });
  return g.build();
}
function beard(seg) {
  const g = new Geo();
  // path runs up from under the chin: [y, z, w, back, front]
  g.sag([[0.0, 0.05, 0.02, 0.02, 0.02], [0.03, 0.045, 0.05, 0.03, 0.045], [0.075, 0.03, 0.071, 0.03, 0.068], [0.108, 0.02, 0.078, 0.03, 0.074], [0.118, 0.02, 0.07, 0.02, 0.05]].map((r) => r.map((v) => v * HS)), { n: 5, seg, col: hairCol, capS: true, capE: true, rmod: (a, t) => 1 + 0.07 * Math.sin(a * Math.PI * 2 * 4 + t * 5) * (1 - t) });
  return g.build();
}

function upperArm(seg) {
  const g = new Geo();
  g.sag(fat([[0.045, 0, 0.03, 0.034, 0.034], [0.005, 0, 0.054, 0.058, 0.058], [-0.07, 0, 0.05, 0.056, 0.052], [-0.18, 0, 0.042, 0.046, 0.044], [-0.29, 0, 0.037, 0.039, 0.039], [-0.31, 0, 0.02, 0.02, 0.02]], 1.16), { seg, col: W, capS: true, capE: true });
  return g.build();
}
function foreArm(seg) {
  const g = new Geo();
  g.sag(fat([[0.02, 0, 0.03, 0.032, 0.034], [-0.05, 0, 0.04, 0.043, 0.039], [-0.16, 0, 0.032, 0.034, 0.031], [-0.25, 0, 0.025, 0.027, 0.025],
    [-0.285, 0.004, 0.018, 0.038, 0.032], [-0.35, 0.008, 0.017, 0.04, 0.03], [-0.415, 0.012, 0.012, 0.024, 0.018]], 1.17), {
    seg, capS: true, capE: true,
    // knuckles and finger tips a shade darker and warmer than the back of the hand
    col: (t, s, out, a, i) => { const k = i === 5 ? 0.93 : i === 6 ? 0.88 : 1; out[0] = k; out[1] = k * 0.97; out[2] = k * 0.96; },
  });
  // the thumb, set forward of the palm (arms hang palm-in, so forward is +Z for both sides)
  g.loft([[0, -0.285, 0.03, 0.012, 0.012, 0.012], [0, -0.318, 0.056, 0.011, 0.0105, 0.0105], [0, -0.348, 0.064, 0.0085, 0.008, 0.008]], { seg: 5, col: [0.95, 0.92, 0.91], capS: true, capE: true });
  return g.build();
}
function thigh(seg) {
  const g = new Geo();
  g.sag(fat([[0.05, 0, 0.05, 0.06, 0.07], [-0.03, 0, 0.078, 0.086, 0.09], [-0.2, 0, 0.07, 0.08, 0.072], [-0.38, 0, 0.052, 0.056, 0.05], [-0.43, 0, 0.048, 0.052, 0.046], [-0.45, 0, 0.03, 0.03, 0.03]], 1.13), { seg, col: W, capS: true, capE: true });
  return g.build();
}
function shin(seg) {
  const g = new Geo();
  g.sag(fat([[0.03, 0, 0.03, 0.034, 0.03], [-0.02, 0, 0.048, 0.052, 0.048], [-0.12, 0, 0.047, 0.042, 0.06], [-0.3, 0, 0.034, 0.034, 0.038], [-0.405, 0, 0.031, 0.031, 0.034], [-0.44, 0, 0.03, 0.03, 0.03]], 1.17), { seg, col: W, capS: true });
  // foot — path runs forward: [y, z, w, up, down]
  g.sag([[-0.425, -0.068, 0.028, 0.024, 0.03], [-0.425, -0.02, 0.042, 0.044, 0.04], [-0.44, 0.07, 0.05, 0.03, 0.026], [-0.45, 0.14, 0.05, 0.02, 0.018], [-0.456, 0.195, 0.03, 0.012, 0.012]], {
    seg, capS: true, capE: true, e: 2.6,
    col: (t, s, out) => { if (s > 0.62) { out[0] = SOLE[0] * 2.2; out[1] = SOLE[1] * 2.2; out[2] = SOLE[2] * 2.2; } else if (t > 0.3 && t < 0.42) { out[0] = 0.4; out[1] = 0.3; out[2] = 0.22; } else { out[0] = 1; out[1] = 1; out[2] = 1; } },
  });
  return g.build();
}

/** Mid-distance single-piece limbs. */
function armWhole(seg) {
  const g = new Geo();
  g.sag(fat([[0.03, 0, 0.035, 0.038, 0.038], [-0.02, 0, 0.05, 0.053, 0.053], [-0.28, 0.005, 0.037, 0.04, 0.038], [-0.54, 0.02, 0.026, 0.028, 0.026], [-0.7, 0.03, 0.016, 0.034, 0.026]], 1.2), { seg, col: W, capS: true, capE: true });
  return g.build();
}
function legWhole(seg) {
  const g = new Geo();
  g.sag(fat([[0.04, 0, 0.06, 0.07, 0.075], [-0.05, 0, 0.078, 0.084, 0.088], [-0.42, 0, 0.05, 0.052, 0.05], [-0.56, 0, 0.046, 0.044, 0.056], [-0.84, 0, 0.03, 0.03, 0.033], [-0.9, 0.03, 0.036, 0.09, 0.05]], 1.18), { seg, col: W, capS: true, capE: true });
  return g.build();
}

/** The himation: a mantle wrapped under the right arm and bunched over the left shoulder, with a tail down the back. */
function himation(seg) {
  const g = new Geo();
  const top = 0.56;
  g.loft([[0, -0.46, 0, 0.25, 0.215, 0.2], [0, -0.25, 0, 0.235, 0.2, 0.185], [0, 0.06, 0, 0.205, 0.155, 0.152], [0.02, 0.28, 0, 0.205, 0.138, 0.152], [0.03, 0.39, 0, 0.21, 0.13, 0.14], [0.03, 0.41, 0, 0.08, 0.06, 0.06]], {
    seg, capE: true,
    skewY: (t) => 0.75 * Math.max(0, (t - 0.45) / 0.55) ** 1.5,
    col: (t, s, out, a, i) => {
      // diagonal drapery folds falling from the left shoulder
      let k = i >= 5 ? 0.4 : 0.7 + 0.3 * Math.cos(a * Math.PI * 2 * 3 + t * 7 + 0.6);
      if (i === 0) k *= 0.45; else if (i === 4) k *= 0.6;               // dark woven borders
      out[0] = k; out[1] = k; out[2] = k;
    },
  });
  // the end thrown over the left shoulder, hanging down the back — path runs down: [x,y,z,ru,front,back]
  g.loft([[0.15, top - 0.035, 0.05, 0.055, 0.02, 0.03], [0.16, top - 0.02, -0.03, 0.07, 0.03, 0.03], [0.155, 0.36, -0.125, 0.085, 0.014, 0.03], [0.145, -0.05, -0.165, 0.095, 0.012, 0.028], [0.135, -0.34, -0.175, 0.085, 0.01, 0.02]], {
    n: 7, seg: Math.max(5, seg - 3), capS: true, capE: true,
    col: (t, s, out, a) => { const k = (0.74 + 0.26 * Math.cos(a * 12.56)) * (t > 0.93 ? 0.45 : 1); out[0] = k; out[1] = k; out[2] = k; },
  });
  return g.build();
}

/** A cloak (chlamys) clasped at the throat: shoulder mantle + a sheet down the back. Local origin = the shoulder line. */
function cape(seg) {
  const g = new Geo();
  // mantle over the shoulders — path runs up: [y, z, w, back, front]
  g.sag([[-0.11, -0.01, 0.235, 0.135, 0.125], [-0.05, -0.01, 0.228, 0.125, 0.122], [0.02, -0.008, 0.2, 0.098, 0.092], [0.055, -0.008, 0.105, 0.07, 0.062]], {
    seg, capS: true, capE: true, e: 2.3,
    col: (t, s, out, a) => { const k = (0.8 + 0.2 * Math.cos(a * 31)) * (t < 0.1 ? 0.55 : 1); out[0] = k; out[1] = k; out[2] = k; },
  });
  // sheet down the back — path runs down: [x, y, z, ru, front, back]
  g.loft([[0, -0.02, -0.08, 0.2, 0.02, 0.05], [0, -0.3, -0.125, 0.235, 0.012, 0.055], [0, -0.7, -0.15, 0.27, 0.008, 0.06], [0, -1.02, -0.16, 0.295, 0.006, 0.055], [0, -1.0, -0.15, 0.1, 0.004, 0.02]], {
    n: 7, seg, capE: true,
    rmod: (a) => 1 + 0.05 * Math.cos(a * Math.PI * 2 * 5),
    col: (t, s, out, a) => { let k = 0.72 + 0.28 * Math.cos(a * Math.PI * 2 * 5 + 1); if (t > 0.8 && t < 0.88) k *= 0.55; if (t > 0.9) k *= 0.5; out[0] = k; out[1] = k; out[2] = k; },
  });
  return g.build();
}

function helmet(seg) {
  const g = new Geo();
  const B = [1, 1, 1];
  // bowl — path runs up: [y, z, w, back, front]
  g.sag([[0.035, -0.03, 0.074, 0.085, 0.07], [0.09, -0.02, 0.09, 0.098, 0.102], [0.15, -0.012, 0.092, 0.102, 0.108], [0.2, -0.012, 0.086, 0.098, 0.098], [0.245, -0.012, 0.066, 0.078, 0.074], [0.275, -0.014, 0.01, 0.012, 0.012]], {
    n: 8, seg, capS: true, e: 2.1,
    col: (t, s, out, a) => {
      const y = 0.035 + t * 0.24, side = Math.abs(a - 0.5);
      // the T-shaped opening of a Corinthian helmet is painted in as deep shadow
      const open = (y < 0.165 && y > 0.125 && side < 0.11) || (y <= 0.125 && side < 0.028);
      const k = open ? 0.05 : 0.85 + 0.15 * noise2(a * 9, t * 5);
      out[0] = k; out[1] = k; out[2] = k;
    },
  });
  g.box([0, 0.105, 0.1], [0.014, 0.085, 0.012], B);                    // nasal
  return g.build();
}
function crest(seg) {
  const g = new Geo();
  // horsehair fan front-to-back over the crown
  const rows = [];
  for (let i = 0; i <= 8; i++) {
    const a = -0.5 + (i / 8) * 3.5, r = 0.118;
    rows.push([0, 0.2 + Math.sin(a) * r, -0.012 - Math.cos(a) * r * 1.1, 0.014, 0.05 + 0.03 * Math.sin((i / 8) * Math.PI), 0.004]);
  }
  g.loft(rows, { seg: Math.max(4, seg - 4), capS: true, capE: true, col: (t, s, out) => { const k = s < 0.5 ? 1 : 0.5; out[0] = k; out[1] = k; out[2] = k; } });
  return g.build();
}
function raiderCap(seg) {
  const g = new Geo();
  // a tall leather cap with a forward-nodding point and neck flap — path runs up
  g.sag([[0.03, -0.05, 0.07, 0.08, 0.04], [0.1, -0.03, 0.088, 0.094, 0.07], [0.165, -0.014, 0.088, 0.098, 0.1], [0.22, -0.006, 0.076, 0.086, 0.086], [0.28, 0.01, 0.05, 0.056, 0.056], [0.33, 0.045, 0.028, 0.03, 0.03], [0.345, 0.085, 0.012, 0.014, 0.014]], {
    n: 8, seg, capS: true, capE: true, col: (t, s, out, a) => { const k = 0.8 + 0.3 * noise2(a * 14, t * 8); out[0] = k; out[1] = k; out[2] = k; },
  });
  return g.build();
}
function sunHat(seg) {
  const g = new Geo();
  // petasos: low crown and a broad brim — path runs up: [y, z, w, back, front]
  g.sag([[0.19, -0.01, 0.2, 0.2, 0.21], [0.2, -0.01, 0.205, 0.205, 0.215], [0.205, -0.01, 0.095, 0.1, 0.1], [0.25, -0.01, 0.08, 0.085, 0.085], [0.275, -0.01, 0.03, 0.03, 0.03]], {
    seg, capS: true, capE: true, col: (t, s, out, a) => { const k = 0.8 + 0.2 * Math.cos(a * 50); out[0] = k; out[1] = k * 0.98; out[2] = k * 0.9; },
  });
  return g.build();
}
function headBand() {
  const g = new Geo();
  const m = new THREE.Matrix4().makeRotationX(Math.PI / 2 + 0.16); m.scale(new THREE.Vector3(0.93, 1.1, 1)); m.setPosition(0, 0.196, -0.008);
  g.add(new THREE.TorusGeometry(0.084, 0.0085, 5, 14), m, W);
  return g.build();
}
function wreath() {
  const g = new Geo();
  const m = new THREE.Matrix4().makeRotationX(Math.PI / 2 + 0.2); m.scale(new THREE.Vector3(0.94, 1.1, 1)); m.setPosition(0, 0.2, -0.008);
  g.add(new THREE.TorusGeometry(0.086, 0.007, 4, 14), m, W);
  for (let i = 0; i < 14; i++) {      // leaves of beaten gold
    const a = (i / 14) * Math.PI * 2, x = Math.sin(a) * 0.082, z = Math.cos(a) * 0.094 - 0.008, y = 0.2 - Math.cos(a) * 0.016;
    g.blade([x, y, z], [Math.sin(a + 1.1) * 0.6, 0.75, Math.cos(a + 1.1) * 0.6], [Math.cos(a), 0, -Math.sin(a)], 0.05, (t) => 0.014 * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.05)), { n: 2, col: W });
  }
  return g.build();
}

/** Round hoplite shield; its outer face looks along +X (outward from the left forearm). */
function aspis(seg) {
  const g = new Geo();
  const R = 0.43;
  g.loft([[0.0, 0, 0, R, R, R], [0.022, 0, 0, R * 0.985, R * 0.985, R * 0.985], [0.03, 0, 0, R * 0.9, R * 0.9, R * 0.9], [0.065, 0, 0, R * 0.66, R * 0.66, R * 0.66], [0.09, 0, 0, R * 0.36, R * 0.36, R * 0.36], [0.1, 0, 0, 0.02, 0.02, 0.02]], {
    seg, hint: [0, 1, 0], capS: true, capE: true,
    col: (t, s, out, a, i) => {
      let k = 1;
      if (i <= 1) k = 1.25;                    // polished rim
      else if (i === 3) k = 0.42;              // painted ring
      else if (i >= 5) k = 0.5;                // boss
      else k = 0.82;
      out[0] = k; out[1] = k; out[2] = k;
    },
  });
  return g.build();
}
/** Figure-of-eight hide shield of the raiders; outer face along +X. */
function hideShield(seg) {
  const g = new Geo();
  const rows = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, y = -0.52 + t * 1.04;
    const lobe = Math.sqrt(Math.max(0, Math.sin(t * Math.PI))) * (0.3 - 0.11 * Math.exp(-((t - 0.5) ** 2) / 0.012));
    rows.push([0.02, y, 0, Math.max(0.012, lobe), 0.03 + 0.07 * Math.sin(t * Math.PI), 0.012]);
  }
  g.loft(rows, {
    seg, hint: [0, 0, 1], capS: true, capE: true,
    col: (t, s, out, a) => {
      // dappled ox-hide with a pale rim and a spine
      const rim = Math.abs(Math.abs(a - 0.5) - 0.25) < 0.045;
      let k = rim ? 1.5 : 0.55 + 0.75 * (noise2(a * 9 + 3, t * 7) > 0.56 ? 1 : 0);
      if (s < 0.12) k = 1.35;
      out[0] = k; out[1] = k * 0.86; out[2] = k * 0.68;
    },
  });
  return g.build();
}

const WOOD = lin('#7a5a3a'), WOOD_D = lin('#4f3824'), BRONZE = lin('#c58d45'), IRON = lin('#6b6f76'), STONEC = lin('#b9b4a8');
// Hand tools: shaft along +Z, grip at the origin; the working edge looks toward −Y (the swing direction).
function spear() {
  const g = new Geo();
  g.cyl([0, 0, -0.8], [0, 0, 1.22], 0.0135, 0.012, WOOD, { seg: 5 });
  g.loft([[0, 0, 1.2, 0.012, 0.012, 0.012], [0, 0, 1.27, 0.034, 0.009, 0.009], [0, 0, 1.36, 0.026, 0.007, 0.007], [0, 0, 1.5, 0.003, 0.002, 0.002]], { seg: 4, col: BRONZE, capE: true });
  g.cyl([0, 0, -0.8], [0, 0, -0.9], 0.012, 0.003, BRONZE, { seg: 4 });
  return g.build();
}
function staff() {
  const g = new Geo();
  g.loft([[0, 0, -0.8, 0.014, 0.014, 0.014], [0, 0.004, 0, 0.016, 0.016, 0.016], [0, 0, 0.7, 0.017, 0.017, 0.017], [0, -0.01, 0.84, 0.022, 0.022, 0.022], [0, -0.03, 0.88, 0.012, 0.012, 0.012]], { n: 6, seg: 5, col: WOOD, capS: true, capE: true });
  return g.build();
}
function sceptre() {
  const g = new Geo();
  g.cyl([0, 0, -0.8], [0, 0, 0.78], 0.013, 0.013, [0.16, 0.12, 0.09], { seg: 5 });
  g.ball([0, 0, 0.84], [0.04, 0.04, 0.055], [1.6, 1.6, 1.6], { seg: 6, rings: 4 });
  g.cyl([0, 0, 0.74], [0, 0, 0.79], 0.022, 0.03, [1.2, 1.2, 1.2], { seg: 6 });
  return g.build();
}
function axe() {
  const g = new Geo();
  g.cyl([0, 0, -0.14], [0, 0, 0.52], 0.016, 0.014, WOOD, { seg: 5 });
  g.loft([[0, 0.03, 0.46, 0.014, 0.03, 0.03], [0, -0.03, 0.46, 0.012, 0.035, 0.035], [0, -0.1, 0.46, 0.004, 0.075, 0.065]], { seg: 4, col: BRONZE, capS: true, capE: true, hint: [1, 0, 0] });
  return g.build();
}
function pick() {
  const g = new Geo();
  g.cyl([0, 0, -0.14], [0, 0, 0.62], 0.016, 0.015, WOOD, { seg: 5 });
  g.loft([[0, 0.2, 0.52, 0.004, 0.004, 0.004], [0, 0.08, 0.59, 0.016, 0.02, 0.02], [0, 0, 0.61, 0.02, 0.026, 0.026], [0, -0.08, 0.59, 0.016, 0.02, 0.02], [0, -0.22, 0.5, 0.004, 0.004, 0.004]], { n: 7, seg: 4, col: IRON, capS: true, capE: true });
  return g.build();
}
function hoe() {
  const g = new Geo();
  g.cyl([0, 0, -0.3], [0, 0, 0.8], 0.015, 0.014, WOOD, { seg: 5 });
  g.box([0, -0.07, 0.79], [0.12, 0.15, 0.012], BRONZE, { rot: [-0.25, 0, 0] });
  return g.build();
}
function hammer() {
  const g = new Geo();
  g.cyl([0, 0, -0.1], [0, 0, 0.34], 0.015, 0.014, WOOD, { seg: 5 });
  g.box([0, 0, 0.32], [0.055, 0.13, 0.06], STONEC);
  return g.build();
}
function bow() {
  const g = new Geo();
  const rows = [];
  for (let i = 0; i <= 10; i++) {
    const u = i / 10 * 2 - 1, z = u * 0.6, y = -0.15 * (1 - u * u) + 0.03 * Math.cos(u * Math.PI * 1.5) * u * u;
    rows.push([0, y + 0.02, z, 0.012 - 0.006 * Math.abs(u), 0.014 - 0.007 * Math.abs(u), 0.014 - 0.007 * Math.abs(u)]);
  }
  g.loft(rows, { seg: 4, col: WOOD_D, capS: true, capE: true });
  g.cyl([0, 0.02, -0.6], [0, 0.02, 0.6], 0.0025, 0.0025, [0.85, 0.8, 0.7], { seg: 3 });
  return g.build();
}
function scroll() {
  const g = new Geo();
  g.cyl([0, 0, -0.13], [0, 0, 0.13], 0.024, 0.024, [1.0, 0.94, 0.78], { seg: 6 });
  g.cyl([0, 0, -0.16], [0, 0, 0.16], 0.008, 0.008, WOOD_D, { seg: 4 });
  return g.build();
}

// Loads
function basket(seg) {
  const g = new Geo();
  const wick = lin('#a98a52');
  g.sag([[0, 0, 0.11, 0.11, 0.11], [0.09, 0, 0.17, 0.17, 0.17], [0.19, 0, 0.2, 0.2, 0.2], [0.2, 0, 0.185, 0.185, 0.185], [0.17, 0, 0.17, 0.17, 0.17]], {
    seg, capS: true, col: (t, s, out, a, i) => { const k = (i % 2 ? 1 : 0.78) * (0.85 + 0.3 * (Math.round(a * seg) % 2)); out[0] = wick[0] * k; out[1] = wick[1] * k; out[2] = wick[2] * k; },
  });
  // heaped contents (tinted per load through its own colour)
  g.sag([[0.165, 0, 0.17, 0.17, 0.17], [0.215, 0, 0.13, 0.13, 0.13], [0.245, 0, 0.05, 0.05, 0.05]], { seg, capE: true, col: (t, s, out, a) => { const k = 0.8 + 0.5 * noise2(a * 17, t * 5); out[0] = 0.62 * k; out[1] = 0.42 * k; out[2] = 0.2 * k; } });
  return g.build();
}
function timber(seg) {
  const g = new Geo();
  const bark = lin('#5a4634'), cut = lin('#c9a876');
  g.loft([[0, 0, -0.85, 0.075, 0.075, 0.075], [0, 0, 0.85, 0.068, 0.068, 0.068]], { seg, capS: true, capE: true, n: 3, col: (t, s, out, a) => { const k = 0.8 + 0.4 * noise2(a * 20, t * 3); out[0] = bark[0] * k; out[1] = bark[1] * k; out[2] = bark[2] * k; } });
  g.cyl([0, 0, -0.853], [0, 0, -0.856], 0.066, 0.066, cut, { seg });
  g.cyl([0, 0, 0.853], [0, 0, 0.856], 0.06, 0.06, cut, { seg });
  return g.build();
}
function block() {
  const g = new Geo();
  g.box([0, 0, 0], [0.34, 0.22, 0.26], (x, y, z, out) => { const k = 0.82 + 0.3 * noise2(x * 21 + y * 13, z * 17 + y * 7); out[0] = k; out[1] = k; out[2] = k; });
  return g.build();
}
function amphora(seg) {
  const g = new Geo();
  const clay = lin('#b5623a'), dark = lin('#2a1c16');
  g.sag([[0, 0, 0.035, 0.035, 0.035], [0.05, 0, 0.06, 0.06, 0.06], [0.2, 0, 0.14, 0.14, 0.14], [0.31, 0, 0.13, 0.13, 0.13], [0.39, 0, 0.055, 0.055, 0.055], [0.47, 0, 0.045, 0.045, 0.045], [0.5, 0, 0.07, 0.07, 0.07]], {
    n: 10, seg, capS: true, capE: true,
    col: (t, s, out) => { const band = (t > 0.36 && t < 0.42) || (t > 0.62 && t < 0.66) || t > 0.94; const c = band ? dark : clay; out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; },
  });
  for (const sx of [-1, 1]) g.loft([[sx * 0.05, 0.46, 0, 0.012, 0.012, 0.012], [sx * 0.13, 0.44, 0, 0.012, 0.012, 0.012], [sx * 0.14, 0.34, 0, 0.012, 0.012, 0.012]], { n: 5, seg: 4, col: clay, hint: [0, 0, 1] });
  return g.build();
}
function net(seg) {
  const g = new Geo();
  const cord = lin('#8a7a58');
  g.ball([0, 0, 0], [0.15, 0.13, 0.19], cord, { seg, rings: 5 });
  g.loft([[0, -0.05, -0.12, 0.1, 0.05, 0.05], [0.01, -0.3, -0.2, 0.08, 0.03, 0.03], [0, -0.55, -0.22, 0.03, 0.02, 0.02]], { n: 5, seg: Math.max(4, seg - 2), capE: true, col: (t, s, out, a, i) => { const k = (i + Math.round(a * 12)) % 2 ? 1.15 : 0.6; out[0] = cord[0] * k; out[1] = cord[1] * k; out[2] = cord[2] * k; } });
  return g.build();
}

/** A young laurel (for mortals turned into trees): trunk + foliage geometries, base at the origin, about 2.3 m tall. */
function laurel() {
  const trunk = new Geo(), leaves = new Geo();
  const bark = lin('#5b4a3a');
  trunk.loft([[0, 0, 0, 0.075, 0.075, 0.075], [0.02, 0.5, 0.01, 0.05, 0.05, 0.05], [-0.02, 1.0, -0.02, 0.04, 0.04, 0.04], [0.02, 1.6, 0.01, 0.022, 0.022, 0.022], [0, 2.0, 0, 0.008, 0.008, 0.008]], {
    n: 8, seg: 6, capS: true, capE: true, col: (t, s, out, a) => { const k = 0.75 + 0.5 * noise2(a * 11, t * 14); out[0] = bark[0] * k; out[1] = bark[1] * k; out[2] = bark[2] * k; },
  });
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const g0 = lin('#2f4a26'), g1 = lin('#56793a');
  for (let b = 0; b < 9; b++) {
    const by = 0.75 + (b / 8) * 1.25, ang = b * 2.4, reach = 0.34 * Math.sin(Math.min(1, (by - 0.5) / 1.2) * Math.PI * 0.85 + 0.35);
    const ex = Math.sin(ang) * reach, ez = Math.cos(ang) * reach, ey = by + 0.18;
    if (b < 8) trunk.loft([[0, by - 0.15, 0, 0.016, 0.016, 0.016], [ex * 0.6, by + 0.05, ez * 0.6, 0.011, 0.011, 0.011], [ex, ey, ez, 0.005, 0.005, 0.005]], { seg: 4, col: bark });
    for (let l = 0; l < 22; l++) {
      const t = rnd(), a = rnd() * 6.283, el = rnd() * 1.3 - 0.25;
      const px = ex * t + (rnd() - 0.5) * 0.16, py = by - 0.1 + (ey - by + 0.16) * t + (rnd() - 0.5) * 0.16, pz = ez * t + (rnd() - 0.5) * 0.16;
      const d = [Math.sin(a) * Math.cos(el), Math.sin(el), Math.cos(a) * Math.cos(el)], sd = [Math.cos(a), 0, -Math.sin(a)];
      const c = rnd(), col = [g0[0] + (g1[0] - g0[0]) * c, g0[1] + (g1[1] - g0[1]) * c, g0[2] + (g1[2] - g0[2]) * c];
      leaves.blade([px, py, pz], d, sd, 0.13 + rnd() * 0.07, (u) => 0.03 * Math.sin(Math.PI * Math.min(1, u * 0.96 + 0.04)), { n: 3, col, camber: 0.25, bend: 0.25 });
    }
  }
  return { trunk: trunk.build(), leaves: leaves.build() };
}

/** Soft capsule used for the hero's aura and the glow of the burning. Feet at the origin. */
function auraShell() {
  const g = new Geo();
  g.ball([0, 0.9, 0], [0.5, 1.08, 0.5], W, { seg: 10, rings: 8 });
  return g.build();
}

/** Far figure: one draped silhouette and a head. Feet at the origin. */
function farBody() {
  const g = new Geo();
  g.sag([[0, 0.02, 0.1, 0.06, 0.1], [0.42, 0, 0.14, 0.1, 0.1], [0.9, 0, 0.17, 0.115, 0.115], [1.04, 0, 0.145, 0.095, 0.1], [1.33, 0, 0.2, 0.105, 0.115], [1.45, 0, 0.19, 0.085, 0.08], [1.5, 0, 0.06, 0.05, 0.05]], {
    seg: 5, capS: true, capE: true, col: (t, s, out, a, i) => { const k = i <= 1 ? 0.55 : i === 3 ? 0.6 : 1; out[0] = k; out[1] = k; out[2] = k; },
  });
  return g.build();
}
function farHead() {
  const g = new Geo();
  g.ball([0, 1.6, 0], [0.085, 0.115, 0.095], W, { seg: 5, rings: 3 });
  return g.build();
}

/**
 * The most distant figures (a handful of pixels even when grown with distance, see people.js emitFar): the far
 * silhouette's proportions in four stations of a four-sided section, and an eight-sided head. About half the far
 * figure's triangles, and the same few pixels on screen.
 */
function dotBody() {
  const g = new Geo();
  g.sag([[0, 0.02, 0.11, 0.07, 0.1], [0.9, 0, 0.17, 0.115, 0.115], [1.33, 0, 0.2, 0.105, 0.115], [1.5, 0, 0.06, 0.05, 0.05]], {
    seg: 4, capS: true, capE: true, col: (t, s, out, a, i) => { const k = i === 0 ? 0.6 : 1; out[0] = k; out[1] = k; out[2] = k; },
  });
  return g.build();
}
function dotHead() {
  const g = new Geo();
  g.add(new THREE.OctahedronGeometry(1), new THREE.Matrix4().makeScale(0.095, 0.125, 0.105).setPosition(0, 1.6, 0), W);
  return g.build();
}

/** A lighter skirt for the mid level at low quality: four rows, the hem border kept. */
function skirtLite(seg) {
  const g = new Geo();
  const rows = [[0.03, 0, 0.140, 0.094, 0.090], [-0.06, 0, 0.165, 0.112, 0.112], [-0.65, 0, 0.196, 0.150, 0.142], [-1.0, 0, 0.212, 0.168, 0.158]];
  g.sag(rows, { seg, capE: true, col: (t, s, out, a, i) => { const k = (i === 3 ? 0.5 : 0.9) * folds(a, 3, 0.3); out[0] = k; out[1] = k; out[2] = k; } });
  return g.build();
}

/**
 * The mid level for the low quality tier: the same pieces (and the same batches) at about half the triangles. A mid
 * figure is 15-50 pixels tall there.
 */
export function buildPeopleMidLite() {
  return { torsoMid: torso('m', 5, 4), skirtMid: skirtLite(6), headMid: head(5, 4, false), hairMid: hairShort(5, 4), armMid: armWhole(4), legMid: legWhole(4) };
}

/** Build every geometry once. */
export function buildPeopleGeometry() {
  const L = laurel();
  return {
    // near (full rig)
    torsoM: torso('m', 12, 9), torsoF: torso('f', 12, 10), torsoBare: torsoBare(12, 9), skirt: skirt(18), head: head(16, 0, true),
    hairShort: hairShort(14), hairBun: hairBun(14), hairLoose: hairLoose(14), beard: beard(10),
    upperArm: upperArm(8), foreArm: foreArm(8), thigh: thigh(8), shin: shin(7),
    // mid
    torsoMid: torso('m', 7, 6), skirtMid: skirt(8), headMid: head(7, 6, false), hairMid: hairShort(6), armMid: armWhole(5), legMid: legWhole(5),
    // far
    farBody: farBody(), farHead: farHead(),
    // the most distant
    dotBody: dotBody(), dotHead: dotHead(),
    // dress and gear
    himation: himation(12), cape: cape(10), helmet: helmet(10).scale(HS, HS, HS), crest: crest(8).scale(HS, HS, HS), raiderCap: raiderCap(8).scale(HS, HS, HS),
    sunHat: sunHat(10).scale(HS, HS, HS), headBand: headBand().scale(HS, HS, HS), wreath: wreath().scale(HS, HS, HS),
    aspis: aspis(16), hideShield: hideShield(10), spear: spear(), staff: staff(), sceptre: sceptre(), axe: axe(), pick: pick(), hoe: hoe(), hammer: hammer(), bow: bow(), scroll: scroll(),
    basket: basket(10), timber: timber(7), block: block(), amphora: amphora(8), net: net(7),
    laurelTrunk: L.trunk, laurelLeaves: L.leaves, aura: auraShell(),
  };
}
