// The god's anatomy: skeleton layout and the sculpted body (classical proportions, eight heads tall), described
// at HUMAN scale (metres, 1.80 m tall, feet on y = 0, facing +Z, the figure's LEFT is +X). The avatar group scales
// the finished figure up to its colossal size.
//
// Bind pose is an A-pose (arms 40° from the body, palms toward the thighs, thumbs forward, fingers straight).
import { Sculpt } from './sdf.js';

/** Primitive groups (bit masks) so parts can be meshed / queried separately. */
export const G = { TORSO: 1, ARM: 2, LEG: 4, HEAD: 8, HAND: 16, NECK: 32 };

const ARM_ANGLE = (40 * Math.PI) / 180;
export const ARM_DIR_L = [Math.sin(ARM_ANGLE), -Math.cos(ARM_ANGLE), 0];
/** Hand frame (left hand): u along the fingers, t toward the thumb, n out of the back of the hand. */
const HAND_T = [0, 0, 1];
const HAND_N = [Math.cos(ARM_ANGLE), Math.sin(ARM_ANGLE), 0];

const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'];
/** Centre of the closed fist in the hand frame (u, t, n): where a gripped shaft passes through the hand. */
export const GRIP = [0.075, 0.0, -0.03];
/** Bind-pose axes of the LEFT hand / forearm in model space: u along the limb, t toward the thumb, n out of the back of the hand. */
export const HAND_AXES_L = { u: ARM_DIR_L, t: HAND_T, n: HAND_N };
// base (u, t, n) on the palm, splay toward the thumb (degrees), three phalanx lengths, base and tip radius
const FINGER_DEF = {
  index: { base: [0.094, 0.0275, 0.0], splay: 8, len: [0.041, 0.025, 0.021], r: [0.0094, 0.0072] },
  middle: { base: [0.098, 0.0065, 0.001], splay: 1.5, len: [0.046, 0.029, 0.022], r: [0.0097, 0.0074] },
  ring: { base: [0.093, -0.0135, 0.0], splay: -5.5, len: [0.042, 0.027, 0.021], r: [0.0091, 0.007] },
  pinky: { base: [0.083, -0.0315, -0.002], splay: -13, len: [0.032, 0.02, 0.019], r: [0.0082, 0.0063] },
};
const THUMB_DEF = { base: [0.024, 0.031, -0.01], dir: [0.6, 0.76, -0.25], len: [0.046, 0.034, 0.028], r: [0.0128, 0.0092] };

/**
 * Body build parameters. sex 'm' | 'f'; variant tunes the frame:
 * 'heroic' (broad, mature), 'athletic' (default), 'youth' (slender), 'smith' (thick, heavy), 'matron', 'maiden', 'huntress'.
 */
export function makeBuild(sex, variant = 'athletic') {
  const m = sex !== 'f';
  const b = m
    ? { sex: 'm', sw: 0.19, rib: 1, depth: 1, waist: 0.136, hip: 0.158, bulk: 1, def: 0.8, bust: 0, neck: 0.047, belly: 0 }
    : { sex: 'f', sw: 0.16, rib: 0.87, depth: 0.9, waist: 0.112, hip: 0.172, bulk: 0.82, def: 0.22, bust: 1, neck: 0.041, belly: 0 };
  if (variant === 'heroic') { b.sw += 0.014; b.rib *= 1.07; b.bulk *= 1.12; b.neck += 0.004; b.def = 0.9; b.waist += 0.006; }
  else if (variant === 'youth') { b.sw -= 0.008; b.rib *= 0.96; b.bulk *= 0.9; b.def = 0.6; b.waist -= 0.006; }
  else if (variant === 'smith') { b.sw += 0.02; b.rib *= 1.12; b.depth = 1.1; b.bulk *= 1.25; b.neck += 0.01; b.def = 0.75; b.waist += 0.022; b.belly = 0.5; }
  else if (variant === 'matron') { b.rib *= 1.03; b.hip += 0.006; b.waist += 0.006; b.bust = 1.08; }
  else if (variant === 'maiden') { b.bust = 0.9; b.waist -= 0.003; }
  else if (variant === 'huntress') { b.bust = 0.8; b.bulk *= 1.06; b.def = 0.4; b.hip -= 0.006; }
  return b;
}

/** Face parameters (0..1-ish sliders around a classical mean). */
export function makeFace(sex, o = {}) {
  const m = sex !== 'f';
  return {
    jaw: m ? 0.75 : 0.3, chin: m ? 0.7 : 0.35, brow: m ? 0.7 : 0.2, nose: m ? 1.0 : 0.88, lips: m ? 0.45 : 0.85,
    cheek: m ? 0.4 : 0.6, age: 0.3, eye: m ? 1 : 1.06, ...o,
  };
}

const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

/** Joint (bone head) positions in the bind pose. Returns {names, parents, pos:{name:[x,y,z]}}. */
export function jointLayout(B) {
  const pos = {};
  const names = [], parents = [];
  const J = (name, parent, p) => { names.push(name); parents.push(parent ? names.indexOf(parent) : -1); pos[name] = p; };
  J('root', null, [0, 0, 0]);
  J('hips', 'root', [0, 0.965, 0]);
  J('spine', 'hips', [0, 1.075, 0]);
  J('chest', 'spine', [0, 1.23, -0.005]);
  J('neck', 'chest', [0, 1.485, -0.012]);
  J('head', 'neck', [0, 1.6, 0.0]);
  const eyeY = 1.697, eyeX = 0.0315, eyeZ = 0.0755;
  J('eyeL', 'head', [eyeX, eyeY, eyeZ]); J('eyeR', 'head', [-eyeX, eyeY, eyeZ]);
  J('lidL', 'head', [eyeX, eyeY, eyeZ]); J('lidR', 'head', [-eyeX, eyeY, eyeZ]);
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R';
    const mxp = (p) => [p[0] * s, p[1], p[2]];
    const sh = [B.sw, 1.455, -0.005];
    const el = add(sh, ARM_DIR_L, 0.3), wr = add(el, ARM_DIR_L, 0.265);
    J('clav' + S, 'chest', mxp([0.025, 1.455, 0.03]));
    J('upperArm' + S, 'clav' + S, mxp(sh));
    J('foreArm' + S, 'upperArm' + S, mxp(el));
    J('hand' + S, 'foreArm' + S, mxp(wr));
    const H = (u, t, n) => [wr[0] + ARM_DIR_L[0] * u + HAND_T[0] * t + HAND_N[0] * n, wr[1] + ARM_DIR_L[1] * u + HAND_T[1] * t + HAND_N[1] * n, wr[2] + ARM_DIR_L[2] * u + HAND_T[2] * t + HAND_N[2] * n];
    for (const f of FINGERS) {
      const chain = fingerChain(f);
      let parent = 'hand' + S;
      for (let k = 0; k < 3; k++) { const nm = f + (k + 1) + S; J(nm, parent, mxp(H(chain[k][0], chain[k][1], chain[k][2]))); parent = nm; }
    }
    J('prop' + S, 'hand' + S, mxp(H(GRIP[0], GRIP[1], GRIP[2])));   // whatever the fist holds rides this bone
    J('thigh' + S, 'hips', mxp([0.092, 0.935, 0]));
    J('shin' + S, 'thigh' + S, mxp([0.098, 0.505, 0.004]));
    J('foot' + S, 'shin' + S, mxp([0.1, 0.085, -0.015]));
  }
  return { names, parents, pos };
}

/** Four points (u,t,n in the hand frame) along a finger: three joints and the tip. */
function fingerChain(f) {
  const out = [];
  if (f === 'thumb') {
    const d = THUMB_DEF.dir, l = Math.hypot(d[0], d[1], d[2]);
    let p = THUMB_DEF.base.slice();
    out.push(p);
    for (let k = 0; k < 3; k++) { p = [p[0] + (d[0] / l) * THUMB_DEF.len[k], p[1] + (d[1] / l) * THUMB_DEF.len[k], p[2] + (d[2] / l) * THUMB_DEF.len[k]]; out.push(p); }
    return out;
  }
  const def = FINGER_DEF[f];
  const a = (def.splay * Math.PI) / 180;
  const d = [Math.cos(a), Math.sin(a), 0];
  let p = def.base.slice();
  out.push(p);
  for (let k = 0; k < 3; k++) { p = [p[0] + d[0] * def.len[k], p[1] + d[1] * def.len[k], p[2] + d[2] * def.len[k]]; out.push(p); }
  return out;
}

/** Wrist plane used to split the fine hand mesh from the body mesh: {p:[x,y,z], n:[x,y,z]} for the LEFT hand. */
export function wristPlaneL(B) {
  const sh = [B.sw, 1.455, -0.005];
  const el = add(sh, ARM_DIR_L, 0.3), wr = add(el, ARM_DIR_L, 0.265);
  return { p: add(wr, ARM_DIR_L, -0.012), n: ARM_DIR_L.slice(), wrist: wr };
}

/** Head centre (between the ears) — face features are placed relative to it. */
export const HEAD_C = [0, 1.69, 0.005];
/** Height of the cut between body mesh and (finer) head mesh. */
export const NECK_CUT = 1.555;

/**
 * Sculpt the whole figure. Returns a frozen Sculpt whose primitives are tagged with bone names from `names`.
 * @param {object} B build (makeBuild)   @param {object} F face (makeFace)   @param {string[]} names skeleton bone names
 */
export function sculptFigure(B, F, names) {
  const S = new Sculpt(names);
  const m = B.sex === 'm';
  const bk = B.bulk, def = B.def, rib = B.rib, dp = B.depth;
  const T = G.TORSO, A = G.ARM, L = G.LEG, H = G.HEAD, HN = G.HAND, N = G.NECK;

  // ───────────── torso ─────────────
  S.ell([0, 1.3, -0.012], [0.156 * rib, 0.178, 0.108 * dp], { bone: 'chest', k: 0.03, fall: 0.09, group: T });
  S.ell([0, 1.435, -0.02], [B.sw * 0.93, 0.05, 0.078 * dp], { bone: 'chest', k: 0.035, fall: 0.07, group: T }); // shoulder yoke
  S.ell([0, 1.13, 0.0], [B.waist, 0.15, 0.088 * dp + B.belly * 0.03], { bone: 'spine', k: 0.04, fall: 0.09, group: T });
  S.ell([0, 0.975, -0.006], [B.hip, 0.098, 0.1 * (m ? 1 : 1.04)], { bone: 'hips', k: 0.045, fall: 0.09, group: T });
  S.ell([0, 0.905, 0.012], [0.075, 0.06, 0.072], { bone: 'hips', k: 0.04, fall: 0.06, group: T });
  if (B.belly > 0) S.ell([0, 1.1, 0.045], [0.12, 0.11, 0.075 * B.belly + 0.04], { bone: 'spine', k: 0.05, fall: 0.08, group: T });
  if (m) {
    // pectorals: broad, flat plates meeting at the sternum
    S.sym('ell', [0.08 * rib, 1.348, 0.07 * dp], [0.092 * rib, 0.064, 0.03 + 0.016 * def], { bone: 'chest', k: 0.022, rot: [0.12, 0.3, -0.18], fall: 0.07, group: T, side: 0 });
    S.sym('ell', [0.135 * rib, 1.385, 0.052 * dp], [0.05, 0.04, 0.03], { bone: 'chest', k: 0.03, rot: [0, 0.5, -0.5], fall: 0.06, group: T, side: 0 }); // pec → deltoid tie-in
  } else {
    S.sym('ell', [0.07, 1.36, 0.06], [0.07, 0.06, 0.03], { bone: 'chest', k: 0.035, fall: 0.07, group: T, side: 0 });
    S.sym('ell', [0.074, 1.305, 0.088], [0.058 * B.bust, 0.056 * B.bust, 0.052 * B.bust], { bone: 'chest', k: 0.032, rot: [0.2, 0.15, 0], fall: 0.07, group: T, side: 0 });
  }
  // abdominal wall
  const absZ = 0.074 * dp;
  for (let i = 0; i < 3; i++) {
    const y = 1.212 - i * 0.062;
    S.sym('ell', [0.035, y, absZ + 0.004 - i * 0.002], [0.034, 0.028, 0.011 + 0.007 * def], { bone: 'spine', k: 0.018, fall: 0.08, group: T, side: 0 });
  }
  S.ell([0, 1.022, absZ - 0.004], [0.06, 0.055, 0.02 + 0.012 * def], { bone: 'hips', bone2: 'spine', k: 0.03, fall: 0.08, group: T });
  // serratus / obliques and the iliac furrow so loved by Greek sculptors
  S.sym('ell', [B.waist * 0.84, 1.085, 0.004], [0.042, 0.09, 0.066 * dp], { bone: 'spine', k: 0.035, fall: 0.08, group: T, side: 0 });
  S.sym('ell', [B.hip * 0.66, 1.0, 0.036], [0.055, 0.028 + 0.008 * def, 0.05], { bone: 'hips', k: 0.022, rot: [0, 0.3, 0.55], fall: 0.08, group: T, side: 0 });
  // back
  S.sym('ell', [0.118 * rib, 1.275, -0.05 * dp], [0.062 * bk, 0.13, 0.062], { bone: 'chest', k: 0.035, rot: [0, 0, -0.16], fall: 0.06, group: T, side: 0 }); // lats
  S.ell([0, 1.4, -0.082 * dp], [0.125 * rib, 0.085, 0.042], { bone: 'chest', k: 0.035, fall: 0.08, group: T });
  S.sym('ell', [0.092 * rib, 1.365, -0.1 * dp], [0.052, 0.066, 0.022], { bone: 'chest', k: 0.028, rot: [0, -0.3, 0.2], fall: 0.07, group: T, side: 0 }); // scapulae
  S.sym('ell', [0.045, 1.13, -0.082 * dp], [0.034, 0.12, 0.028], { bone: 'spine', k: 0.03, fall: 0.08, group: T, side: 0 }); // erector columns
  S.sym('cone', [0.03, 1.548, -0.03], [B.sw * 0.8, 1.482, -0.03], 0.028 * (m ? 1 : 0.85), 0.028, { bone: 'chest', k: 0.035, fall: 0.06, group: T, side: 0 }); // trapezius
  S.sym('ell', [0.082, 0.925, -0.066], [0.088, 0.09, 0.08 * (m ? 1 : 1.06)], { bone: 'hips', k: 0.035, fall: 0.07, group: T, side: 0 }); // glutes
  // clavicles
  S.sym('cone', [0.022, 1.468, 0.056 * dp], [B.sw - 0.022, 1.49, 0.008], 0.0085, 0.0095, { bone: 'chest', k: 0.022, fall: 0.06, group: T, side: 0 });
  // carved furrows: spine, sternum / linea alba
  S.cone([0, 1.43, -0.142 * dp], [0, 1.04, -0.118 * dp], 0.016, 0.014, { sub: true, k: 0.03, group: T });
  S.cone([0, 1.415, 0.128 * dp], [0, 1.24, 0.118 * dp], 0.006 + 0.006 * def, 0.006 + 0.005 * def, { sub: true, k: 0.022, group: T });
  S.cone([0, 1.24, 0.108 * dp], [0, 1.03, 0.1 * dp], 0.004 + 0.005 * def, 0.004 + 0.004 * def, { sub: true, k: 0.018, group: T });
  S.ell([0, 1.075, 0.092 * dp + B.belly * 0.05], [0.007, 0.009, 0.012], { sub: true, k: 0.008, group: T }); // navel

  // ───────────── neck ─────────────
  S.cone([0, 1.46, -0.014], [0, 1.61, 0.0], B.neck + 0.009, B.neck, { bone: 'neck', k: 0.03, fall: 0.07, group: N | H });
  S.sym('cone', [0.05, 1.626, -0.03], [0.017, 1.478, 0.05], 0.0115, 0.011, { bone: 'neck', k: 0.016, fall: 0.06, group: N | H, side: 0 });
  if (m) S.ell([0, 1.538, B.neck - 0.006], [0.011, 0.016, 0.011], { bone: 'neck', k: 0.015, fall: 0.05, group: N | H });

  // ───────────── arms (left, mirrored) ─────────────
  const sh = [B.sw, 1.455, -0.005];
  const u = ARM_DIR_L;
  const el = add(sh, u, 0.3), wr = add(el, u, 0.265);
  const armRot = [0, 0, ARM_ANGLE];
  S.sym('ell', add(add(sh, u, 0.03), [0.006, 0.012, 0.0]), [0.058 * bk, 0.084, 0.064 * bk], { bone: 'upperArm', k: 0.03, rot: armRot, fall: 0.05, group: A, w: 0.8 });
  S.sym('cone', sh, el, 0.047 * bk, 0.038 * bk, { bone: 'upperArm', k: 0.025, fall: 0.045, group: A });
  S.sym('ell', add(add(sh, u, 0.165), [0, 0, 0.016]), [0.036 * bk, 0.085, 0.04 * bk], { bone: 'upperArm', k: 0.02, rot: armRot, fall: 0.045, group: A }); // biceps
  S.sym('ell', add(add(sh, u, 0.14), [0, 0, -0.02]), [0.036 * bk, 0.095, 0.036 * bk], { bone: 'upperArm', k: 0.02, rot: armRot, fall: 0.045, group: A }); // triceps
  S.sym('ell', add(el, [0, 0, -0.012]), [0.031 * bk, 0.036, 0.034 * bk], { bone: 'foreArm', k: 0.02, rot: armRot, fall: 0.045, group: A }); // elbow
  S.sym('cone', el, wr, 0.04 * bk, 0.0265, { bone: 'foreArm', k: 0.02, fall: 0.045, group: A });
  S.sym('ell', add(add(el, u, 0.08), [0, 0, 0.01]), [0.036 * bk, 0.085, 0.045 * bk], { bone: 'foreArm', k: 0.022, rot: armRot, fall: 0.045, group: A }); // flexor / brachioradialis mass
  S.sym('ell', add(wr, [0, 0, 0]), [0.021, 0.02, 0.03], { bone: 'foreArm', k: 0.012, rot: armRot, fall: 0.03, group: A | HN }); // wrist (flattened)

  // ───────────── hands ─────────────
  const Hp = (uu, t, n) => [wr[0] + u[0] * uu + HAND_T[0] * t + HAND_N[0] * n, wr[1] + u[1] * uu + HAND_T[1] * t + HAND_N[1] * n, wr[2] + u[2] * uu + HAND_T[2] * t + HAND_N[2] * n];
  // palm: rounded slab + thenar and hypothenar pads + knuckle row
  const HB = [HAND_T, u, HAND_N]; // local x = across the palm, y = along the fingers, z = through the hand
  S.sym('box', Hp(0.052, -0.002, 0.0), [0.039, 0.05, 0.0125], { bone: 'hand', k: 0.008, basis: HB, round: 0.011, fall: 0.03, group: HN });
  S.sym('ell', Hp(0.04, 0.027, -0.012), [0.017, 0.032, 0.014], { bone: 'thumb1', k: 0.012, basis: HB, fall: 0.02, group: HN }); // thenar pad
  S.sym('ell', Hp(0.045, -0.031, -0.008), [0.012, 0.036, 0.012], { bone: 'hand', k: 0.01, basis: HB, fall: 0.03, group: HN }); // heel of the hand
  for (const f of FINGERS) {
    const c = fingerChain(f);
    const dfn = f === 'thumb' ? THUMB_DEF : FINGER_DEF[f];
    for (let k = 0; k < 3; k++) {
      const r0 = dfn.r[0] + (dfn.r[1] - dfn.r[0]) * (k / 3), r1 = dfn.r[0] + (dfn.r[1] - dfn.r[0]) * ((k + 1) / 3);
      S.sym('cone', Hp(c[k][0], c[k][1], c[k][2]), Hp(c[k + 1][0], c[k + 1][1], c[k + 1][2]), r0 * 1.02, r1, { bone: f + (k + 1), k: 0.0035, fall: 0.012, group: HN });
      // knuckles read as slight swellings
      S.sym('ell', Hp(c[k][0], c[k][1], c[k][2] + 0.0012), [r0 * 1.08, r0 * 1.08, r0 * 1.08], { bone: f + (k + 1), k: 0.004, fall: 0.012, group: HN, w: 0.6 });
    }
  }

  // ───────────── legs ─────────────
  const hipJ = [0.092, 0.935, 0], knee = [0.098, 0.505, 0.004], ankle = [0.1, 0.085, -0.015];
  S.sym('cone', hipJ, knee, 0.086 * bk + (m ? 0 : 0.008), 0.052 * bk, { bone: 'thigh', k: 0.03, fall: 0.06, group: L });
  S.sym('ell', [0.1, 0.745, 0.028], [0.06 * bk, 0.175, 0.058 * bk], { bone: 'thigh', k: 0.03, fall: 0.06, group: L }); // quadriceps
  S.sym('ell', [0.138, 0.72, -0.002], [0.036 * bk, 0.16, 0.055 * bk], { bone: 'thigh', k: 0.03, fall: 0.06, group: L }); // vastus lateralis
  S.sym('ell', [0.07, 0.565, 0.026], [0.03 * bk, 0.052, 0.03], { bone: 'thigh', k: 0.022, fall: 0.05, group: L }); // teardrop
  S.sym('ell', [0.094, 0.72, -0.042], [0.058 * bk, 0.165, 0.052 * bk], { bone: 'thigh', k: 0.03, fall: 0.06, group: L }); // hamstrings
  S.sym('ell', [0.062, 0.8, -0.005], [0.04, 0.11, 0.055], { bone: 'thigh', k: 0.03, fall: 0.05, group: L }); // adductors
  S.sym('ell', [0.098, 0.5, 0.03], [0.038, 0.046, 0.034], { bone: 'shin', k: 0.02, fall: 0.05, group: L }); // patella
  S.sym('cone', knee, ankle, 0.049 * bk, 0.031, { bone: 'shin', k: 0.025, fall: 0.05, group: L });
  S.sym('ell', [0.103, 0.365, -0.036], [0.047 * bk, 0.112, 0.05 * bk], { bone: 'shin', k: 0.025, fall: 0.05, group: L }); // gastrocnemius
  S.sym('ell', [0.112, 0.33, 0.012], [0.03 * bk, 0.13, 0.03], { bone: 'shin', k: 0.02, fall: 0.05, group: L }); // tibialis
  S.sym('ell', [0.126, 0.085, -0.018], [0.014, 0.018, 0.016], { bone: 'foot', k: 0.01, fall: 0.04, group: L }); // malleoli
  S.sym('ell', [0.076, 0.092, -0.014], [0.013, 0.017, 0.016], { bone: 'foot', k: 0.01, fall: 0.04, group: L });
  // feet
  S.sym('ell', [0.1, 0.034, -0.05], [0.031, 0.034, 0.04], { bone: 'foot', k: 0.02, fall: 0.04, group: L });
  S.sym('cone', [0.1, 0.05, -0.02], [0.106, 0.03, 0.11], 0.036, 0.03, { bone: 'foot', k: 0.02, fall: 0.04, group: L });
  S.sym('box', [0.108, 0.02, 0.135], [0.046, 0.02, 0.045], { bone: 'foot', k: 0.015, round: 0.018, fall: 0.04, group: L });
  const toeX = [0.074, 0.096, 0.112, 0.127, 0.14], toeZ = [0.2, 0.196, 0.188, 0.178, 0.166], toeR = [0.016, 0.0115, 0.0108, 0.01, 0.0095];
  for (let i = 0; i < 5; i++) S.sym('cone', [toeX[i], 0.016, toeZ[i] - 0.04], [toeX[i], 0.0125, toeZ[i]], toeR[i], toeR[i] * 0.92, { bone: 'foot', k: 0.005, fall: 0.03, group: L });

  // ───────────── head ─────────────
  sculptHead(S, B, F);
  return S.freeze();
}

function sculptHead(S, B, F) {
  const H = G.HEAD;
  const m = B.sex === 'm';
  const c = HEAD_C;
  const P = (x, y, z) => [c[0] + x, c[1] + y, c[2] + z];
  const o = (extra) => ({ bone: 'head', group: H, fall: 0.05, side: 0, ...extra });
  const cut = (extra) => ({ sub: true, group: H, side: 0, ...extra });
  const hs = m ? 1 : 0.97; // women's heads a touch finer
  const fm = m ? 1 : 0;    // masculine structure
  // ── skull and the planes of the face ──
  S.ell(P(0, 0.03, -0.012), [0.076 * hs, 0.08, 0.095 * hs], o({ k: 0.03 }));
  S.ell(P(0, 0.047, 0.038), [0.057 * hs, 0.047, 0.048], o({ k: 0.03 })); // forehead, rounded into the temples
  S.ell(P(0, -0.04, 0.02), [(m ? 0.058 : 0.053) * hs, 0.078, 0.07], o({ k: 0.035 })); // facial mass
  // temples fall in a little behind the brow
  S.sym('ell', P(0.068 * hs, 0.03, 0.04), [0.012, 0.024, 0.02], cut({ k: 0.02 }));
  // cheekbones: a ridge under the outer eye running back toward the ear, then the soft flesh of the cheek
  S.sym('ell', P(0.047 * hs, -0.008, 0.05), [0.022, 0.0125 + 0.002 * F.cheek, 0.024], o({ k: 0.02, rot: [0, 0.55, 0.12] }));
  S.sym('cone', P(0.05 * hs, -0.008, 0.045), P(0.066 * hs, -0.012, 0.006), 0.008, 0.006, o({ k: 0.016 }));   // zygomatic arch
  S.sym('ell', P(0.034, -0.042, 0.05), [0.025, 0.031, 0.021 + 0.007 * F.cheek], o({ k: 0.03 }));
  S.sym('ell', P(0.026, -0.02, 0.066), [0.019, 0.017, 0.015 + 0.003 * F.cheek], o({ k: 0.022 }));        // the full flesh under the eye, beside the nose
  S.sym('ell', P(0.021, -0.04, 0.071), [0.019, 0.019, 0.016], o({ k: 0.02 }));                              // over the upper jaw, beside the mouth
  // mandible: ramus down from the ear, body sweeping forward to the chin — a firm angle in the men
  const gx = (0.032 + 0.013 * F.jaw) * hs, gr = 0.009 + 0.0045 * F.jaw;
  S.sym('cone', P(0.047 * hs, -0.02, -0.006), P(gx, -0.078, -0.002), 0.011, gr, o({ k: 0.026 }));
  S.sym('cone', P(gx, -0.078, -0.002), P(0.013, -0.102, 0.063), gr, 0.0115, o({ k: 0.022 }));
  S.ell(P(0, -0.099, 0.071), [0.015 + 0.008 * F.chin, 0.0135 + 0.003 * F.chin, 0.0135 + 0.004 * F.chin], o({ k: 0.016 }));
  if (m) S.sym('ell', P(0.008, -0.103, 0.076), [0.008, 0.009, 0.008], o({ k: 0.01, w: 0.7 }));              // the two eminences of a strong chin
  S.ell(P(0, -0.084, 0.02), [0.029 + 0.01 * F.jaw, 0.02, 0.046], o({ k: 0.028 })); // floor of the mouth
  // ── brow: the classical bar over deep-set eyes, running straight into the nose ──
  const br = 0.0068 + 0.0036 * F.brow;
  S.sym('cone', P(0.011, 0.0255, 0.0868), P(0.048, 0.0235, 0.071), br, br * 0.8, o({ k: 0.014 }));
  S.sym('cone', P(0.048, 0.0235, 0.071), P(0.06 * hs, 0.0185, 0.051), br * 0.8, br * 0.55, o({ k: 0.014 }));    // tail of the brow over the outer eye
  S.ell(P(0, 0.026, 0.0875), [0.012, 0.0105, 0.0072 + 0.0028 * F.brow], o({ k: 0.016 })); // glabella
  // ── eye sockets: carved under the brow, deepest at the inner corner ──
  S.sym('ell', P(0.031, 0.0068, 0.0905), [0.0192, 0.0125 * F.eye, 0.0106], cut({ k: 0.014 }));
  S.sym('ell', P(0.019, 0.004, 0.092), [0.008, 0.008, 0.008], cut({ k: 0.008 }));    // inner corner by the bridge
  // ── nose: straight Greek profile, a narrow bridge widening to rounded wings ──
  const ns = F.nose;
  S.cone(P(0, 0.024, 0.0895), P(0, -0.026, 0.1005 + 0.0085 * ns), 0.0052, 0.0066 * ns, o({ k: 0.011 }));
  S.ell(P(0, -0.0292, 0.1003 + 0.009 * ns), [0.0068 * ns, 0.0068, 0.0078], o({ k: 0.006 }));                     // tip
  S.sym('ell', P(0.0098 * ns, -0.0338, 0.0945 + 0.003 * ns), [0.0058, 0.0056, 0.0078], o({ k: 0.006 }));          // wings (alae)
  S.sym('ell', P(0.0145 * ns, -0.0325, 0.0905 + 0.003 * ns), [0.0016, 0.0048, 0.0045], cut({ k: 0.005 }));       // crease behind each wing
  S.sym('ell', P(0.0058, -0.0432, 0.0962 + 0.004 * ns), [0.0036, 0.0026, 0.0052], cut({ k: 0.004 }));            // nostrils, seen from below
  // ── eyes: the lid-covered globe, an almond opening, and lids with a crease above (eyeball and blinking lid are separate pieces) ──
  const ez = 0.0705, er = 0.0152;
  S.sym('ell', P(0.0315, 0.0075, ez), [er, er * 0.96, er], o({ k: 0.005 }));
  // the opening: slightly tilted, the outer corner a touch higher, narrower than before so the lids frame the iris
  S.sym('ell', P(0.0318, 0.0064, ez + er), [0.0152, 0.0054 * F.eye, 0.0054], cut({ k: 0.0016, rot: [0, 0.18, 0.07] }));
  S.sym('cone', P(0.021, 0.0162, 0.0848), P(0.0445, 0.0168, 0.0782), 0.0012, 0.001, cut({ k: 0.003 }));          // upper-lid crease
  S.sym('cone', P(0.0235, -0.0012, 0.0846), P(0.0415, 0.0003, 0.0812), 0.0014, 0.0012, o({ k: 0.004, w: 0.6 }));  // lower lid
  // ── mouth: full lips with a cupid's bow, meeting in a line that sinks at the corners ──
  const lf = F.lips, mz = 0.003;
  S.ell(P(0, -0.064, 0.064 + mz), [0.03, 0.025, 0.024], o({ k: 0.022 }));                                          // the muzzle over the teeth
  S.sym('ell', P(0.0106, -0.0584, 0.0872 + mz), [0.0156, 0.0036 + 0.002 * lf, 0.0068], o({ k: 0.0024, rot: [0, 0.38, -0.2] }));  // upper lip, two wings
  S.ell(P(0, -0.0594, 0.0912 + mz), [0.0054, 0.0037 + 0.002 * lf, 0.0056], o({ k: 0.004 }));                     // tubercle
  S.sym('ell', P(0.0066, -0.0738, 0.0866 + mz), [0.0126, 0.0048 + 0.0028 * lf, 0.008], o({ k: 0.0028, rot: [0, 0.24, 0.12] }));  // lower lip, two pads
  S.sym('cone', P(0, -0.0653, 0.0915 + mz), P(0.0165, -0.0648, 0.0858 + mz), 0.0007, 0.0004, cut({ k: 0.0018 }));  // the line between the lips
  S.cone(P(0, -0.0448, 0.0978 + mz * 0.5), P(0, -0.0535, 0.0948 + mz), 0.0018, 0.0022, cut({ k: 0.006 }));      // philtrum
  S.ell(P(0, -0.0868, 0.0915 + mz), [0.016, 0.0048, 0.007], cut({ k: 0.012 }));                                   // chin crease
  // ── ears ──
  const earRot = [0.1, 0.36, 0.1];
  S.sym('ell', P(0.0755 * hs, -0.004, -0.012), [0.0058, 0.0285, 0.0165], o({ k: 0.005, rot: earRot }));
  S.sym('ell', P(0.0815 * hs, -0.0015, -0.0085), [0.0045, 0.0185, 0.009], cut({ k: 0.005, rot: earRot }));
  S.sym('cone', P(0.0805 * hs, 0.018, -0.016), P(0.081 * hs, -0.02, -0.018), 0.0022, 0.002, o({ k: 0.003, rot: earRot })); // helix rim
  // age: hollows under the cheekbones, the fold from nose to mouth, a line across the brow
  if (F.age > 0.45) {
    const a = Math.min(1, (F.age - 0.45) / 0.35);
    S.sym('ell', P(0.047, -0.045, 0.06), [0.012, 0.02, 0.011], cut({ k: 0.02 }));
    S.sym('cone', P(0.0155, -0.039, 0.0915), P(0.0295, -0.065, 0.0805), 0.0026 + 0.0012 * a, 0.002, cut({ k: 0.008 }));
    S.sym('cone', P(0.008, 0.046, 0.087), P(0.04, 0.044, 0.08), 0.0011 * a + 0.0004, 0.0009, cut({ k: 0.003 }));
  }
  void fm;
}
