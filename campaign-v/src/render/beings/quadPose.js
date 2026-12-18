// Pose solver for every four-legged animal: gaits (walk · trot · gallop) with planted feet via leg IK, idling,
// grazing, attacking, and the special acts of the god's forms. It fills a flat pose array that both the instanced
// fauna rig and the skinned hero rig apply to the shared skeleton (quadBuild.js).
import { ik2, smooth01, lerp, clamp } from './mx.js';

/**
 * Pose channels. Body rotations are three.js X-rotations ("theta": positive tips the nose DOWN); leg angles are
 * ABSOLUTE sagittal angles of each segment measured from straight-down, positive forward.
 */
export const QP = {
  Y: 0, PITCH: 1, ROLL: 2, YAW: 3, SPINE: 4, CHEST: 5, NECK1: 6, NECK2: 7, HEAD: 8, HEADYAW: 9, HEADROLL: 10, JAW: 11, EARL: 12, EARR: 13,
  TAIL1: 14, TAIL2: 15, TAIL3: 16, TAILYAW: 17, LEG: 18 /* FL, FR, HL, HR × 3 */, NECKYAW: 30, N: 31,
};
export const QANIM = { idle: 0, walk: 1, run: 2, graze: 3, attack: 4, dead: 5, act: 6, swim: 7 };
export const QACT = { none: 0, bite: 1, roar: 2, toss: 3, rear: 4, paw: 5 };

const TAU = Math.PI * 2;
const fract = (x) => x - Math.floor(x);
const _ik = [0, 0];
const OFF_WALK = [0.25, 0.75, 0, 0.5], OFF_TROT = [0.5, 0, 0, 0.5], OFF_GALLOP = [0.52, 0.66, 0, 0.14];

/** Stride length (metres per full cycle) for a speed, both in units of the withers height. */
export function quadStride(u) {
  if (u <= 1.5) return 0.75 + 0.33 * u;
  if (u <= 3.3) return 1.245 + (u - 1.5) * 0.42;
  return Math.min(4.6, 2.0 + (u - 3.3) * 0.5);
}

function leg(Q, slot, J, len, restAng, hind, f, duty, stance, lift, bodyY, fold, reachBias) {
  const j0y = J[0][0], fz0 = J[3][1] - J[0][1] + reachBias;
  const gy = -(j0y + bodyY);
  let fz, fy, a3;
  if (f < duty) {
    const q = f / duty;
    fz = fz0 + stance * (0.5 - q); fy = gy; a3 = restAng[2] + (0.5 - q) * 0.18 * (hind ? 1 : 0.6);
  } else {
    const q = (f - duty) / (1 - duty), up = Math.sin(Math.PI * Math.pow(q, 0.85));
    fz = fz0 + stance * (-0.5 + smooth01(q)); fy = gy + lift * up;
    a3 = restAng[2] + (hind ? 0.55 * fold : -fold) * up;
  }
  const ky = fy + len[2] * Math.cos(a3), kz = fz - len[2] * Math.sin(a3);
  const bend = hind ? 1 : -1;
  ik2(_ik, ky, kz, len[0], len[1], bend);
  Q[slot] = _ik[0]; Q[slot + 1] = _ik[0] - bend * _ik[1]; Q[slot + 2] = a3;
}

function restLegs(Q, R, bodyY) {
  // mid-stance of a zero-length stride = standing square
  leg(Q, QP.LEG, R.FJ, R.fLen, R.fAng, false, 0.5, 1, 0, 0, bodyY, 0, 0);
  leg(Q, QP.LEG + 3, R.FJ, R.fLen, R.fAng, false, 0.5, 1, 0, 0, bodyY, 0, 0);
  leg(Q, QP.LEG + 6, R.HJ, R.hLen, R.hAng, true, 0.5, 1, 0, 0, bodyY, 0, 0);
  leg(Q, QP.LEG + 9, R.HJ, R.hLen, R.hAng, true, 0.5, 1, 0, 0, bodyY, 0, 0);
}

function lowerHead(Q, R, amount) {
  // swing the neck down until the muzzle can reach the grass (as far as anatomy allows)
  const need = clamp((0.3 * R.H - R.Nb[0]) / R.nlen, -1, 1), theta = (R.elev - Math.asin(need)) * amount;
  Q[QP.NECK1] += theta * 0.66; Q[QP.NECK2] += theta * 0.5;
  Q[QP.HEAD] += (1.15 - R.pitch) * amount - theta * 0.16;
}

/**
 * @param {Float32Array} Q out pose (QP.N)
 * @param {object} R rest data from buildQuad()
 * @param {{anim:number, phase:number, t:number, v:number, r0:number, r1:number, act?:number, actKind?:number, turn?:number, hero?:boolean}} c
 *        v in m/s (already divided by the animal's scale); act = progress 0..1 of the special action
 */
export function quadPose(Q, R, c) {
  Q.fill(0);
  const H = R.H, t = c.t, r0 = c.r0, r1 = c.r1;
  const breathe = Math.sin(t * 1.7 + r0 * 6);
  Q[QP.SPINE] = 0.006 * breathe;
  const moving = c.anim === QANIM.walk || c.anim === QANIM.run || (c.anim === QANIM.act && c.v > 0.3);
  if (moving) {
    const u = Math.max(0.25, c.v / H), wt = smooth01((u - 1.25) / 0.5), wg = smooth01((u - 2.9) / 0.8);
    const duty = lerp(lerp(0.64, 0.44, wt), 0.27, wg), stride = quadStride(u) * H;
    const stance = Math.min(duty * stride, 0.8 * H), lift = lerp(lerp(0.07, 0.13, wt), 0.2, wg) * H, fold = lerp(lerp(0.85, 1.15, wt), 1.5, wg);
    const ph = c.phase, w = TAU * ph;
    const bodyY = -0.012 * H - wt * (1 - wg) * 0.02 * H * (0.5 + 0.5 * Math.cos(2 * w)) + wg * 0.05 * H * Math.sin(w + 2.2) - wg * 0.02 * H;
    Q[QP.Y] = bodyY;
    for (let i = 0; i < 4; i++) {
      const off = lerp(lerp(OFF_WALK[i], OFF_TROT[i], wt), OFF_GALLOP[i], wg), hind = i >= 2;
      leg(Q, QP.LEG + i * 3, hind ? R.HJ : R.FJ, hind ? R.hLen : R.fLen, hind ? R.hAng : R.fAng, hind, fract(ph + off), duty, stance, lift, bodyY, fold, wg * (hind ? 0.06 : 0.1) * H);
    }
    // the spine coils and stretches in the gallop; the forehand rises and falls
    Q[QP.SPINE] += wg * 0.13 * Math.sin(w + 4.6); Q[QP.CHEST] = wg * 0.07 * Math.sin(w + 4.6);
    Q[QP.PITCH] = wg * 0.07 * Math.sin(w + 0.9) + wt * (1 - wg) * 0.012 * Math.sin(2 * w);
    Q[QP.ROLL] = (1 - wt) * 0.025 * Math.sin(w) + (c.turn || 0) * 0.5;
    Q[QP.YAW] = (1 - wt) * 0.03 * Math.sin(w + 1.2);
    // head nods with each stride at the walk, stretches out at speed
    const nod = (1 - wt) * 0.06 * Math.sin(2 * w + 0.6) + wg * 0.06 * Math.sin(w + 2.6);
    Q[QP.NECK1] = nod + wg * 0.26 + wt * 0.06; Q[QP.NECK2] = wg * 0.05; Q[QP.HEAD] = -nod * 0.6 - wg * 0.24 - wt * 0.03;
    Q[QP.NECKYAW] = (c.turn || 0) * 0.9; Q[QP.HEADYAW] = (c.turn || 0) * 0.6;
    Q[QP.TAIL1] = -wg * 0.75 - wt * 0.2; Q[QP.TAIL2] = -wg * 0.25 + 0.08 * Math.sin(w * 2); Q[QP.TAIL3] = 0.12 * Math.sin(w * 2 + 1) + wg * 0.1;
    Q[QP.TAILYAW] = 0.12 * Math.sin(w + 0.5) * (1 - wg * 0.5);
    Q[QP.EARL] = wg * 0.5; Q[QP.EARR] = wg * 0.5;
    if (c.anim === QANIM.act) actPose(Q, R, c);
    return;
  }
  let bodyY = -0.01 * H;
  switch (c.anim) {
    case QANIM.graze: {
      const step = Math.sin(t * 0.37 + r0 * 6);
      bodyY = -0.015 * H; Q[QP.PITCH] = 0.035;
      restLegs(Q, R, bodyY);
      lowerHead(Q, R, 1);
      Q[QP.HEAD] += 0.05 * Math.sin(t * 6.5 + r1 * 6); Q[QP.JAW] = 0.12 + 0.1 * Math.sin(t * 6.5 + r1 * 6);
      Q[QP.NECKYAW] = 0.25 * step; Q[QP.TAILYAW] = 0.5 * Math.sin(t * 2.3 + r0 * 6) * smooth01(Math.sin(t * 0.5 + r1 * 6) * 2 - 0.6);
      Q[QP.EARL] = 0.25 * Math.sin(t * 0.9 + r0 * 6); Q[QP.EARR] = 0.25 * Math.sin(t * 1.1 + r1 * 6);
      // one forefoot a little ahead of the other
      Q[QP.LEG] += 0.12; Q[QP.LEG + 1] += 0.1; Q[QP.LEG + 3] -= 0.07; Q[QP.LEG + 4] -= 0.05;
      break; }
    case QANIM.attack: {
      const p = fract(t / 0.85 + r0), th = p < 0.3 ? smooth01(p / 0.3) : 1 - smooth01((p - 0.3) / 0.5);
      bodyY = (-0.02 - 0.05 * th) * H; Q[QP.PITCH] = 0.1 * th; Q[QP.SPINE] = -0.06 * th;
      restLegs(Q, R, bodyY);
      Q[QP.LEG] += 0.3 * th; Q[QP.LEG + 1] += 0.2 * th; Q[QP.LEG + 3] += 0.22 * th; Q[QP.LEG + 4] += 0.15 * th; Q[QP.LEG + 6] -= 0.15 * th; Q[QP.LEG + 9] -= 0.15 * th;
      Q[QP.NECK1] = 0.35 * th - 0.1; Q[QP.HEAD] = -0.25 * th; Q[QP.JAW] = 0.55 * Math.sin(Math.PI * clamp(p / 0.45, 0, 1));
      Q[QP.TAIL1] = -0.4; Q[QP.TAILYAW] = 0.3 * Math.sin(t * 9); Q[QP.EARL] = 0.8; Q[QP.EARR] = 0.8;
      break; }
    case QANIM.dead:
      restLegs(Q, R, 0);
      Q[QP.NECK1] = 0.25; Q[QP.NECK2] = 0.2; Q[QP.HEAD] = -0.3; Q[QP.JAW] = 0.25; Q[QP.TAIL1] = 0.3;
      Q[QP.LEG] += 0.25; Q[QP.LEG + 1] += 0.15; Q[QP.LEG + 3] -= 0.1; Q[QP.LEG + 6] -= 0.3; Q[QP.LEG + 7] -= 0.2; Q[QP.LEG + 9] += 0.12;
      return;
    case QANIM.swim: {
      // dog-paddle, body low in the water
      const w = TAU * c.phase;
      restLegs(Q, R, 0);
      for (let i = 0; i < 4; i++) { const s = Math.sin(w + i * 1.7), k = QP.LEG + i * 3; Q[k] += 0.45 * s; Q[k + 1] += 0.3 * s - 0.25; Q[k + 2] -= (i < 2 ? 0.5 : -0.3) * (0.5 + 0.5 * s); }
      Q[QP.NECK1] = -0.35; Q[QP.HEAD] = 0.1; Q[QP.PITCH] = -0.08; Q[QP.TAIL1] = -0.5;
      return; }
    default: {
      // idle: breathing, shifting weight, watching, flicking ears and tail
      const shift = Math.sin(t * 0.31 + r0 * 6), look = Math.sin(t * 0.23 + r0 * 12) * Math.sin(t * 0.14 + r1 * 5);
      bodyY = -0.012 * H; Q[QP.ROLL] = 0.02 * shift;
      restLegs(Q, R, bodyY);
      Q[QP.NECKYAW] = 0.5 * look; Q[QP.HEADYAW] = 0.45 * look; Q[QP.NECK1] = 0.05 * Math.sin(t * 0.4 + r1 * 6); Q[QP.HEAD] = 0.04 * Math.sin(t * 0.7 + r0 * 3);
      const flick = smooth01(Math.sin(t * 0.83 + r1 * 9) * 4 - 2.6);
      Q[QP.EARL] = 0.5 * flick * Math.sin(t * 13); Q[QP.EARR] = 0.4 * smooth01(Math.sin(t * 0.61 + r0 * 9) * 4 - 2.8) * Math.sin(t * 11);
      Q[QP.TAILYAW] = 0.55 * Math.sin(t * 2.6 + r0 * 6) * smooth01(Math.sin(t * 0.43 + r1 * 6) * 2 - 0.5); Q[QP.TAIL2] = 0.05 * Math.sin(t * 1.3);
      // resting a hind leg now and then
      const restLeg = smooth01(Math.sin(t * 0.17 + r0 * 20) * 3 - 1.8);
      Q[QP.LEG + 6 + 1] -= 0.22 * restLeg; Q[QP.LEG + 6 + 2] += 0.3 * restLeg;
      break; }
  }
  Q[QP.Y] = bodyY;
  if (c.anim === QANIM.act) actPose(Q, R, c);
}

/** The god's special acts, layered over whatever the body is doing. c.act = progress 0..1. */
function actPose(Q, R, c) {
  const p = clamp(c.act || 0, 0, 1), env = Math.sin(Math.PI * p), t = c.t, H = R.H;
  switch (c.actKind) {
    case QACT.bite: {                 // lunge and snap
      const snap = p < 0.4 ? smooth01(p / 0.4) : 1 - smooth01((p - 0.4) / 0.35);
      Q[QP.NECK1] += 0.3 * snap; Q[QP.HEAD] += -0.2 * snap + 0.2 * Math.sin(p * 30) * (p > 0.4 && p < 0.9 ? 0.5 : 0); Q[QP.JAW] = 0.75 * Math.sin(Math.PI * clamp(p / 0.5, 0, 1));
      Q[QP.Y] -= 0.05 * H * snap; Q[QP.PITCH] += 0.1 * snap; Q[QP.EARL] = 0.9; Q[QP.EARR] = 0.9; Q[QP.TAIL1] -= 0.4 * env;
      Q[QP.HEADROLL] = 0.3 * Math.sin(p * 26) * (p > 0.4 ? env : 0);
      break; }
    case QACT.roar: {                 // head high, jaws wide, the whole frame shaking
      const up = smooth01(p / 0.2) * (1 - smooth01((p - 0.82) / 0.18)), shake = Math.sin(t * 38) * 0.02 * up;
      Q[QP.NECK1] += -0.38 * up; Q[QP.NECK2] += -0.2 * up; Q[QP.HEAD] += -0.12 * up + shake; Q[QP.JAW] = 0.95 * up + shake * 2;
      Q[QP.CHEST] += -0.06 * up; Q[QP.Y] -= 0.02 * H * up; Q[QP.HEADYAW] += 0.25 * Math.sin(p * 5) * up; Q[QP.TAIL1] -= 0.3 * up; Q[QP.TAILYAW] = 0.4 * Math.sin(t * 7) * up;
      break; }
    case QACT.toss: {                 // lower the horns, then hook upward
      const down = p < 0.45 ? smooth01(p / 0.45) : 1 - smooth01((p - 0.45) / 0.2) * 1.7, k = Math.max(-0.7, down);
      Q[QP.NECK1] += 0.4 * k; Q[QP.NECK2] += 0.22 * k; Q[QP.HEAD] += 0.4 * k; Q[QP.PITCH] += 0.07 * Math.max(0, k); Q[QP.Y] -= 0.03 * H * Math.max(0, k);
      Q[QP.TAIL1] -= 0.6 * env; Q[QP.EARL] = 0.6; Q[QP.EARR] = 0.6;
      break; }
    case QACT.rear: {                 // up on the hind legs, forefeet striking
      const up = smooth01(p / 0.3) * (1 - smooth01((p - 0.72) / 0.28)), th = -0.95 * up, paw = Math.sin(t * 11);
      Q[QP.PITCH] = th; Q[QP.SPINE] += -0.1 * up; Q[QP.Y] -= 0.05 * H * up;
      Q[QP.NECK1] += 0.35 * up; Q[QP.HEAD] += 0.25 * up; Q[QP.TAIL1] += -0.2 * up; Q[QP.JAW] = 0.25 * up;
      for (let i = 0; i < 2; i++) {
        const k = QP.LEG + i * 3, s = i === 0 ? paw : -paw;
        Q[k] = lerp(Q[k], R.fAng[0] - th + 0.55 + 0.25 * s, up); Q[k + 1] = lerp(Q[k + 1], R.fAng[1] - th + 0.9 + 0.3 * s, up); Q[k + 2] = lerp(Q[k + 2], R.fAng[2] - th - 0.9 + 0.5 * s, up);
      }
      for (let i = 2; i < 4; i++) { const k = QP.LEG + i * 3; Q[k] += 0.12 * up; Q[k + 1] -= 0.16 * up; Q[k + 2] += 0.1 * up; }
      break; }
    case QACT.paw: {                  // head lowered to the earth, one forefoot scraping
      const k = smooth01(p / 0.25) * (1 - smooth01((p - 0.8) / 0.2)), s = Math.sin(t * 7.5);
      lowerHead(Q, R, 0.5 * k);
      const a = QP.LEG; Q[a] += k * (0.35 + 0.3 * s); Q[a + 1] += k * (0.5 + 0.35 * s); Q[a + 2] += k * (-0.7 + 0.5 * s);
      Q[QP.TAIL1] -= 0.3 * k; Q[QP.EARL] = 0.3 * k; Q[QP.EARR] = 0.3 * k;
      break; }
    default: break;
  }
}
