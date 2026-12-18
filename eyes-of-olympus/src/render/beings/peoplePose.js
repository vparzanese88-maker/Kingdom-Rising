// Human animation: every Person.anim value → a target pose (joint angles), computed procedurally.
// The renderer eases each person's current pose toward the target, so changes of activity blend instead of popping.
import { SK } from './peopleGeo.js';
import { ik2, smooth01, lerp } from './mx.js';

// Pose channels (radians unless noted). Signs: pitches are positive FORWARD (toward +Z), flexions positive closing the joint.
export const P = {
  Y: 0,      // pelvis height offset from standing (m)
  PITCH: 1,  // whole body pitch about the pelvis
  LIE: 2,    // 1 = lying on the back, −1 = face down
  ROLL: 3,   // pelvis roll (weight shift)
  SPINE: 4,  // torso bend forward
  TWIST: 5,  // torso yaw (positive: right shoulder forward)
  HP: 6,     // head pitch (down positive)
  HY: 7,     // head yaw
  LSP: 8, LSR: 9, LTW: 10, LEL: 11,     // left arm: shoulder pitch, roll (outward when hanging), inward twist, elbow flex
  RSP: 12, RSR: 13, RTW: 14, REL: 15,   // right arm
  LHIP: 16, LKN: 17, RHIP: 18, RKN: 19, // legs: thigh pitch, knee flex
  LEGR: 20,  // leg spread
  TOOL: 21,  // pitch of the hand tool: 0 = square to the forearm, −π/2 = upright like a staff, +π/2 = levelled like a thrusting spear
  CAPE: 22,  // how far the cloak streams back
  YAW: 23,   // extra body yaw
  N: 24,
};

export const ANIM = { idle: 0, walk: 1, run: 2, work: 3, carry: 4, pray: 5, fight: 6, sit: 7, sleep: 8, cheer: 9, cower: 10, mourn: 11, dead: 12, swim: 13, tread: 14 };

/** Work styles (which motion "work" means for a role). */
export const WORK = { swing: 0, hammer: 1, gather: 2, ritual: 3, study: 4, orate: 5, drill: 6, draw: 7, dig: 8, haul: 9 };

/** How a load is held. */
export const HOLD = { none: 0, shoulder: 1, front: 2, head: 3 };

const TAU = Math.PI * 2, HALF = Math.PI / 2;
const _ik = [0, 0];
const fract = (x) => x - Math.floor(x);

/** Gait numbers for a speed in body-lengths-normalised m/s (speed / scale). → [duty, strideLen (model metres per full cycle), runBlend] */
export function gait(v, out) {
  const r = smooth01((v - 2.0) / 1.6);
  out[0] = lerp(0.52, 0.3, r);
  out[1] = Math.min(3.0, lerp(0.9 + 0.25 * v, 1.5 + 0.25 * v, r));
  out[2] = r;
  return out;
}
const _g = [0, 0, 0];

function legs(T, phase, duty, stance, lift, hipY) {
  const ground = -(SK.HIP + hipY);
  for (let side = 0; side < 2; side++) {
    const f = fract(phase + side * 0.5);
    let tz, ty;
    if (f < duty) { tz = stance * (0.5 - f / duty); ty = ground; } else {
      const u = (f - duty) / (1 - duty);
      tz = stance * (-0.5 + smooth01(u)); ty = ground + lift * Math.sin(Math.PI * Math.pow(u, 0.8));
    }
    ik2(_ik, ty, tz, SK.TH, SK.SH, 1);
    T[P.LHIP + side * 2] = _ik[0]; T[P.LKN + side * 2] = _ik[1];
  }
}

function locomotion(T, c) {
  gait(c.v, _g);
  const duty = _g[0], r = _g[2], ph = c.phase, cs = Math.cos(TAU * ph);
  const stance = Math.min(0.74, duty * _g[1]);
  const hipY = lerp(-0.04 - 0.021 * Math.cos(2 * TAU * ph), -0.105 - 0.03 * Math.cos(2 * TAU * (ph - duty * 0.5)), r);
  T[P.Y] = hipY;
  legs(T, ph, duty, stance, lerp(0.07, 0.26, r), hipY);
  T[P.PITCH] = lerp(0.035, 0.2, r);
  T[P.TWIST] = lerp(0.09, 0.2, r) * cs;
  T[P.ROLL] = 0.03 * Math.sin(TAU * ph);
  T[P.HP] = -lerp(0.02, 0.12, r);
  const A = lerp(0.42, 0.95, r), el = lerp(0.25, 1.55, r);
  T[P.LSP] = -A * cs; T[P.RSP] = A * cs;
  T[P.LEL] = el + 0.18 * cs; T[P.REL] = el - 0.18 * cs;
  T[P.LSR] = 0.07; T[P.RSR] = 0.07;
  T[P.CAPE] = lerp(0.1, 0.75, r) + 0.06 * Math.sin(2 * TAU * ph);
  T[P.TOOL] = lerp(-HALF * 0.82, -0.5, r);
}

/** Arms adapted to what is being carried (over whatever the legs are doing). */
function holdLoad(T, hold, t) {
  if (hold === HOLD.shoulder) {          // right hand steadies a beam or jar on the right shoulder
    T[P.RSP] = 2.25; T[P.RSR] = 0.1; T[P.REL] = 2.15; T[P.RTW] = 0.25; T[P.TWIST] *= 0.4; T[P.SPINE] += 0.06; T[P.LSP] *= 0.6;
  } else if (hold === HOLD.front) {      // both arms cradle a block or basket against the belly
    T[P.LSP] = 0.5; T[P.RSP] = 0.5; T[P.LEL] = 1.25; T[P.REL] = 1.25; T[P.LTW] = 0.5; T[P.RTW] = 0.5; T[P.SPINE] -= 0.1; T[P.TWIST] *= 0.3;
  } else if (hold === HOLD.head) {       // a basket balanced on the head, one hand up to it
    T[P.RSP] = 2.75; T[P.RSR] = -0.42; T[P.REL] = 0.75; T[P.TWIST] *= 0.3; T[P.HP] = 0; T[P.PITCH] *= 0.4; T[P.LSR] = 0.16;
  }
}

function work(T, c) {
  const t = c.t, style = c.work;
  T[P.TOOL] = 0;
  switch (style) {
    case WORK.swing: case WORK.dig: {      // two-handed overhead blow: axe, pick, mattock
      const period = style === WORK.dig ? 1.7 : 1.35, u = fract(t / period + c.r0);
      // up (0–0.5, eased) · strike (0.5–0.66, fast) · follow-through and rest
      const up = u < 0.5 ? smooth01(u / 0.5) : u < 0.66 ? 1 - Math.pow((u - 0.5) / 0.16, 1.6) : 0;
      const hit = u >= 0.62 && u < 0.9 ? 1 - (u - 0.62) / 0.28 : 0;
      const top = style === WORK.dig ? 2.1 : 2.75, low = style === WORK.dig ? 0.35 : 0.6;
      const sp = lerp(low, top, up);
      T[P.RSP] = sp; T[P.LSP] = sp - 0.15; T[P.REL] = lerp(0.45, 1.25, up); T[P.LEL] = lerp(0.7, 1.4, up);
      T[P.RTW] = 0.35; T[P.LTW] = 0.75; T[P.RSR] = -0.1 * up; T[P.LSR] = -0.1 * up;
      T[P.SPINE] = lerp(style === WORK.dig ? 0.6 : 0.42, -0.12, up) + 0.08 * hit;
      T[P.TWIST] = lerp(-0.1, 0.28, up);
      T[P.Y] = -0.05 - 0.07 * (1 - up); T[P.LHIP] = 0.42; T[P.LKN] = 0.4 + 0.2 * (1 - up); T[P.RHIP] = -0.22; T[P.RKN] = 0.22 + 0.12 * (1 - up);
      T[P.HP] = 0.25 - 0.3 * up; T[P.TOOL] = lerp(0.5, -0.35, up);
      break; }
    case WORK.hammer: {                    // one-handed hammering at a bench or wall
      const u = fract(t / 0.78 + c.r0), up = u < 0.6 ? smooth01(u / 0.6) : 1 - Math.pow((u - 0.6) / 0.4, 0.6) * 1.0;
      T[P.RSP] = lerp(0.75, 1.55, up); T[P.REL] = lerp(0.75, 1.7, up); T[P.RTW] = 0.2; T[P.TOOL] = lerp(0.55, -0.2, up);
      T[P.LSP] = 0.8; T[P.LEL] = 0.85; T[P.LTW] = 0.5;
      T[P.SPINE] = 0.24 - 0.06 * up; T[P.HP] = 0.3; T[P.Y] = -0.03; T[P.LHIP] = 0.2; T[P.LKN] = 0.2; T[P.RHIP] = -0.1; T[P.RKN] = 0.1;
      break; }
    case WORK.gather: case WORK.haul: {    // stoop, gather, straighten
      const u = fract(t / 3.4 + c.r0), down = u < 0.3 ? smooth01(u / 0.3) : u < 0.62 ? 1 : u < 0.85 ? 1 - smooth01((u - 0.62) / 0.23) : 0;
      const fid = Math.sin(t * 6.5) * 0.12 * down;
      T[P.SPINE] = 1.05 * down; T[P.PITCH] = 0.2 * down; T[P.Y] = -0.22 * down; T[P.LHIP] = 0.75 * down; T[P.RHIP] = 0.55 * down; T[P.LKN] = 0.95 * down; T[P.RKN] = 0.75 * down;
      T[P.RSP] = 0.2 + 0.75 * down + fid; T[P.REL] = 0.3 + 0.2 * down - fid; T[P.LSP] = 0.25 + 0.5 * down - fid; T[P.LEL] = 0.9 - 0.5 * down;
      T[P.HP] = 0.2 * down - 0.1;
      if (style === WORK.haul) { T[P.TWIST] = 0.3 * Math.sin(t * 1.85); T[P.LSP] += 0.3; T[P.RSP] += 0.3; }
      break; }
    case WORK.ritual: {                    // arms lifted to the sky, slow swaying
      const sw = Math.sin(t * 0.8 + c.r0 * 6);
      T[P.LSP] = 2.5 + 0.12 * sw; T[P.RSP] = 2.5 - 0.12 * sw; T[P.LSR] = -0.5; T[P.RSR] = -0.5; T[P.LEL] = 0.35; T[P.REL] = 0.35;
      T[P.HP] = -0.32; T[P.SPINE] = -0.08 + 0.03 * sw; T[P.ROLL] = 0.02 * sw; T[P.TOOL] = -HALF;
      break; }
    case WORK.study: {                     // reading a scroll held in both hands
      const n = Math.sin(t * 0.7 + c.r0 * 9);
      T[P.LSP] = 0.55; T[P.RSP] = 0.6 + 0.04 * n; T[P.LEL] = 1.6; T[P.REL] = 1.55 + 0.08 * Math.sin(t * 2.3); T[P.LTW] = 0.55; T[P.RTW] = 0.5;
      T[P.HP] = 0.42 + 0.05 * n; T[P.SPINE] = 0.1; T[P.HY] = 0.1 * n; T[P.TOOL] = 0.2;
      break; }
    case WORK.orate: {                     // speaking with the hands
      const a = Math.sin(t * 1.7 + c.r0 * 5), b = Math.sin(t * 2.9 + c.r1 * 5);
      T[P.RSP] = 1.05 + 0.3 * a; T[P.REL] = 0.75 + 0.45 * b; T[P.RSR] = 0.25 + 0.2 * a; T[P.RTW] = -0.2;
      T[P.LSP] = 0.3 + 0.15 * b; T[P.LEL] = 0.9 + 0.2 * a; T[P.HY] = 0.3 * Math.sin(t * 0.6); T[P.SPINE] = 0.03 * a; T[P.TOOL] = -HALF;
      break; }
    case WORK.draw: {                      // drawing a bow
      const u = fract(t / 2.6 + c.r0), pull = u < 0.55 ? smooth01(u / 0.55) : u < 0.7 ? 1 : 0;
      T[P.YAW] = -1.25; T[P.HY] = 1.15; T[P.LSP] = 1.5; T[P.LSR] = 1.4; T[P.LEL] = 0.06;
      T[P.RSP] = 1.45; T[P.RSR] = -0.2; T[P.REL] = lerp(1.2, 2.45, pull); T[P.RTW] = 1.2; T[P.LEGR] = 0.2;
      break; }
    default: fight(T, c);
  }
}

function fight(T, c) {
  const u = fract(c.t / 0.95 + c.r0), th = u < 0.22 ? smooth01(u / 0.22) : 1 - smooth01((u - 0.22) / 0.5);  // thrust 0→1→0
  const sway = Math.sin(c.t * 2.1 + c.r1 * 6);
  T[P.Y] = -0.09 - 0.03 * th; T[P.LHIP] = 0.5 + 0.1 * th; T[P.LKN] = 0.55; T[P.RHIP] = -0.38 - 0.08 * th; T[P.RKN] = 0.2;
  T[P.PITCH] = 0.1 + 0.12 * th; T[P.TWIST] = -0.35 + 0.7 * th; T[P.HP] = -0.1; T[P.ROLL] = 0.02 * sway;
  if (c.armed) {
    T[P.RSP] = lerp(-0.25, 1.4, th); T[P.REL] = lerp(1.75, 0.2, th); T[P.RSR] = 0.2; T[P.TOOL] = lerp(HALF * 0.95, HALF * 0.9, th);
    T[P.LSP] = 0.95 + 0.08 * sway; T[P.LEL] = 1.5; T[P.LTW] = 1.35; T[P.LSR] = 0.1;
  } else {                                 // bare fists
    T[P.RSP] = lerp(0.6, 1.45, th); T[P.REL] = lerp(2.2, 0.3, th); T[P.LSP] = lerp(1.3, 0.7, th); T[P.LEL] = lerp(1.0, 2.2, th);
  }
  T[P.CAPE] = 0.2 + 0.25 * th;
}

/**
 * Fill T with the target pose.
 * c: { anim (ANIM id), t (animation clock, s), phase (gait cycle 0..1), v (speed / scale, m/s), r0, r1 (per-person 0..1),
 *      work (WORK id), hold (HOLD id), armed, shield, staff (carries an upright staff), old (0..1), sick (0..1) }
 */
export function targetPose(T, c) {
  T.fill(0);
  const t = c.t, r0 = c.r0, r1 = c.r1;
  T[P.LEL] = 0.14; T[P.REL] = 0.14; T[P.LSR] = 0.06; T[P.RSR] = 0.06; T[P.TOOL] = -HALF * 0.93;
  switch (c.anim) {
    case ANIM.walk: case ANIM.run: case ANIM.carry:
      locomotion(T, c);
      if (c.hold) holdLoad(T, c.hold, t);
      break;
    case ANIM.work: work(T, c); break;
    case ANIM.fight: fight(T, c); break;
    case ANIM.pray: {
      const sw = Math.sin(t * 0.9 + r0 * 6);
      if (r1 < 0.38) {                     // kneeling, bowing low from time to time
        const bow = smooth01(Math.sin(t * 0.55 + r0 * 6) * 1.4 - 0.4);
        T[P.Y] = -0.42 - 0.04 * bow; T[P.LKN] = 1.6 + 0.25 * bow; T[P.RKN] = 1.6 + 0.25 * bow; T[P.LHIP] = 0.05 + 0.55 * bow; T[P.RHIP] = 0.05 + 0.55 * bow;
        T[P.SPINE] = 0.05 + 1.0 * bow; T[P.LSP] = lerp(2.3, 1.5, bow) + 0.06 * sw; T[P.RSP] = lerp(2.3, 1.5, bow) - 0.06 * sw;
        T[P.LSR] = -0.35; T[P.RSR] = -0.35; T[P.LEL] = 0.4; T[P.REL] = 0.4; T[P.HP] = -0.3 + 0.5 * bow;
      } else {                             // standing, palms to the sky
        T[P.LSP] = 2.35 + 0.1 * sw; T[P.RSP] = 2.35 - 0.1 * sw; T[P.LSR] = -0.55; T[P.RSR] = -0.55; T[P.LEL] = 0.5 + 0.08 * sw; T[P.REL] = 0.5 - 0.08 * sw;
        T[P.HP] = -0.38; T[P.SPINE] = -0.1; T[P.ROLL] = 0.025 * sw;
      }
      break; }
    case ANIM.sit: {
      const br = Math.sin(t * 1.3 + r0 * 6);
      T[P.Y] = -(SK.HIP - 0.115); T[P.LHIP] = 1.95; T[P.RHIP] = 1.85 + 0.2 * r1; T[P.LKN] = 1.0 + 0.5 * r0; T[P.RKN] = 0.95 + 0.4 * r1; T[P.LEGR] = 0.14;
      T[P.SPINE] = 0.3 + 0.015 * br; T[P.LSP] = 0.95; T[P.RSP] = 0.9; T[P.LEL] = 0.55; T[P.REL] = 0.6; T[P.HP] = -0.12; T[P.HY] = 0.4 * Math.sin(t * 0.31 + r1 * 6);
      break; }
    case ANIM.sleep: {
      const br = Math.sin(t * 0.9 + r0 * 6);
      T[P.LIE] = 1; T[P.SPINE] = 0.02 * br; T[P.LSR] = 0.25; T[P.RSR] = 0.2; T[P.LEL] = 0.5 + 0.6 * r0; T[P.REL] = 0.3; T[P.RKN] = 0.9 * r1; T[P.RHIP] = 0.45 * r1; T[P.HY] = (r0 - 0.5) * 1.2; T[P.LEGR] = 0.08;
      break; }
    case ANIM.dead: {
      T[P.LIE] = r0 < 0.5 ? 1 : -1;
      T[P.LSR] = 0.5 + r1; T[P.RSR] = 0.3 + r0 * 0.9; T[P.LSP] = (r1 - 0.5) * 1.2; T[P.RSP] = (r0 - 0.3) * 1.4; T[P.LEL] = 0.4 + r0; T[P.REL] = 0.2 + r1 * 1.2;
      T[P.LEGR] = 0.2 + 0.15 * r1; T[P.LKN] = 0.5 * r1; T[P.RHIP] = 0.3 * r0; T[P.RKN] = 0.7 * r0; T[P.HY] = (r1 - 0.5) * 1.6; T[P.TWIST] = (r0 - 0.5) * 0.4; T[P.TOOL] = 0.3;
      break; }
    case ANIM.cheer: {
      const w = t * 6.5 + r0 * 6, j = Math.abs(Math.sin(t * 4.2 + r1 * 6));
      T[P.LSP] = 2.75 + 0.18 * Math.sin(w); T[P.RSP] = 2.75 + 0.18 * Math.sin(w + 1.4); T[P.LSR] = -0.38 - 0.25 * Math.sin(w * 0.5); T[P.RSR] = -0.38 + 0.25 * Math.sin(w * 0.5 + 0.9);
      T[P.LEL] = 0.3 + 0.25 * Math.sin(w + 0.5); T[P.REL] = 0.3 + 0.25 * Math.sin(w + 2); T[P.HP] = -0.25; T[P.SPINE] = -0.08;
      T[P.Y] = 0.07 * j - 0.03; T[P.LKN] = 0.25 * (1 - j); T[P.RKN] = 0.25 * (1 - j); T[P.LHIP] = 0.12 * (1 - j); T[P.RHIP] = 0.12 * (1 - j); T[P.CAPE] = 0.2 * j;
      break; }
    case ANIM.cower: {
      const sh = Math.sin(t * 31 + r0 * 6) * 0.018;
      T[P.Y] = -0.6; T[P.LHIP] = 1.9; T[P.RHIP] = 1.9; T[P.LKN] = 2.3; T[P.RKN] = 2.3; T[P.SPINE] = 0.75; T[P.PITCH] = 0.12; T[P.ROLL] = sh;
      T[P.LSP] = 2.2 + sh; T[P.RSP] = 2.2 - sh; T[P.LEL] = 2.2; T[P.REL] = 2.2; T[P.LTW] = 0.6; T[P.RTW] = 0.6; T[P.HP] = 0.55; T[P.HY] = sh * 3;
      break; }
    case ANIM.mourn: {
      const rock = Math.sin(t * 1.1 + r0 * 6);
      if (r1 < 0.55) {                     // on the knees, rocking, hands to the face
        T[P.Y] = -0.42; T[P.LKN] = 1.6; T[P.RKN] = 1.6; T[P.LHIP] = 0.25 + 0.1 * rock; T[P.RHIP] = 0.25 + 0.1 * rock; T[P.SPINE] = 0.5 + 0.18 * rock;
        T[P.LSP] = 1.05; T[P.RSP] = 1.05; T[P.LEL] = 2.4; T[P.REL] = 2.4; T[P.LTW] = 0.45; T[P.RTW] = 0.45; T[P.HP] = 0.5;
      } else {                             // standing, head bowed, hands clasped to the head
        T[P.SPINE] = 0.22 + 0.05 * rock; T[P.HP] = 0.6; T[P.LSP] = 2.2; T[P.RSP] = 2.2; T[P.LEL] = 2.3; T[P.REL] = 2.3; T[P.LSR] = -0.2; T[P.RSR] = -0.2; T[P.ROLL] = 0.03 * rock;
      }
      break; }
    case ANIM.swim: {                      // crawl stroke, prone at the surface
      const w = TAU * c.phase;
      T[P.PITCH] = 1.36; T[P.Y] = 0.36; T[P.HP] = -0.9; T[P.ROLL] = 0.16 * Math.sin(w);
      T[P.LSP] = 1.75 + 1.25 * Math.sin(w); T[P.RSP] = 1.75 - 1.25 * Math.sin(w); T[P.LSR] = -0.25 * Math.cos(w); T[P.RSR] = 0.25 * Math.cos(w); T[P.LEL] = 0.35 + 0.3 * Math.cos(w); T[P.REL] = 0.35 - 0.3 * Math.cos(w);
      T[P.LHIP] = 0.28 * Math.sin(w * 3); T[P.RHIP] = -0.28 * Math.sin(w * 3); T[P.LKN] = 0.25 + 0.2 * Math.sin(w * 3 + 1); T[P.RKN] = 0.25 - 0.2 * Math.sin(w * 3 + 1);
      break; }
    case ANIM.tread: {                     // treading water, only head and shoulders showing
      const w = t * 3.2 + r0 * 6;
      T[P.Y] = 0.03 * Math.sin(w * 0.5); T[P.LSP] = 0.5 + 0.25 * Math.sin(w); T[P.RSP] = 0.5 - 0.25 * Math.sin(w); T[P.LSR] = 0.95; T[P.RSR] = 0.95; T[P.LEL] = 0.6; T[P.REL] = 0.6;
      T[P.LHIP] = 0.35 * Math.sin(w); T[P.RHIP] = -0.35 * Math.sin(w); T[P.LKN] = 0.5 + 0.3 * Math.cos(w); T[P.RKN] = 0.5 - 0.3 * Math.cos(w); T[P.HP] = -0.2;
      break; }
    default: {                             // idle: breathing, shifting weight, looking about, the odd gesture
      const br = Math.sin(t * 1.5 + r0 * 6), sh = Math.sin(t * 0.33 + r1 * 6), look = Math.sin(t * 0.21 + r0 * 12) * Math.sin(t * 0.13 + r1 * 4);
      T[P.SPINE] = 0.02 + 0.012 * br; T[P.ROLL] = 0.045 * sh; T[P.LEGR] = 0.035; T[P.HY] = 0.55 * look; T[P.HP] = 0.04 * Math.sin(t * 0.4 + r0);
      T[P.LHIP] = 0.05 * sh; T[P.RHIP] = -0.05 * sh; T[P.LKN] = 0.08 + 0.06 * sh; T[P.RKN] = 0.08 - 0.06 * sh;
      T[P.LSP] = 0.04 * br; T[P.RSP] = -0.03 * br; T[P.LEL] = 0.2; T[P.REL] = 0.22;
      const talk = Math.sin(t * 0.19 + r0 * 20);
      if (talk > 0.55 && !c.armed) { const k = smooth01((talk - 0.55) / 0.2); T[P.RSP] = lerp(T[P.RSP], 0.75 + 0.2 * Math.sin(t * 2.6), k); T[P.REL] = lerp(0.22, 1.1 + 0.3 * Math.sin(t * 3.4), k); }
      else if (talk < -0.7 && !c.armed) { const k = smooth01((-talk - 0.7) / 0.15); T[P.LSP] = lerp(T[P.LSP], 0.35, k); T[P.LEL] = lerp(0.2, 2.0, k); T[P.LTW] = 0.8 * k; }   // hand on hip / chin
      break; }
  }
  // standing with weapons and staffs
  if (c.anim === ANIM.idle || c.anim === ANIM.pray || c.anim === ANIM.cheer) {
    if (c.shield) { T[P.LSP] = 0.3; T[P.LEL] = 1.25; T[P.LTW] = 0.9; T[P.LSR] = 0.12; }
    if (c.anim === ANIM.idle && (c.armed || c.staff)) { T[P.RSP] = 0.42; T[P.REL] = 0.5; T[P.RSR] = 0.14; T[P.TOOL] = -HALF + 0.08; }
  } else if (c.shield && (c.anim === ANIM.walk || c.anim === ANIM.run)) { T[P.LSP] = 0.35; T[P.LEL] = 1.3; T[P.LTW] = 0.9; }
  if (c.staff && c.anim === ANIM.walk) { T[P.RSP] = 0.5 + 0.25 * Math.cos(TAU * c.phase); T[P.REL] = 0.55; T[P.TOOL] = -HALF + 0.1 + 0.25 * Math.cos(TAU * c.phase); }
  // age and illness stoop the back
  const stoop = Math.max(c.old * 0.22, c.sick * 0.42);
  if (stoop > 0 && T[P.LIE] === 0) { T[P.SPINE] += stoop; T[P.HP] += stoop * 0.35 * (c.sick > c.old ? 1.6 : -0.6); if (c.sick > 0.2 && c.anim <= ANIM.run) { T[P.LSP] = 0.5; T[P.LEL] = 1.7; T[P.LTW] = 0.9; } }
}
