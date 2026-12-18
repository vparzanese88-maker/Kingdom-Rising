// Shared biped foundation: proportions, skeleton, a muscled body skin and the base biped animation
// (idle, walk, run, sleep, roar, die). The seven humanoid creatures layer their own anatomy, gear and
// signature moves on top of this.
import * as THREE from 'three';
import { R, fbm3, lerp } from './builder.js';
import { TAU, sat, ss, wob } from './anim.js';

const _c2 = new THREE.Color();

/** Vertex-colour painter: ambient-occlusion-like shading by normal, mottling noise, optional height gradient. */
export function organic(o = {}) {
  const dark = o.dark === undefined ? 0.55 : o.dark, light = o.light === undefined ? 1.12 : o.light, mottle = o.mottle === undefined ? 0.14 : o.mottle;
  const f = o.freq || 3, low = o.low !== undefined ? new THREE.Color(o.low) : null, y0 = o.y0 || 0, y1 = o.y1 || 1;
  const belly = o.belly !== undefined ? new THREE.Color(o.belly) : null;
  return (c, i) => {
    if (low) c.lerp(low, 1 - sat((i.y - y0) / (y1 - y0)));
    if (belly) c.lerp(belly, sat(-i.ny * 1.4 - 0.1) * (o.bellyK === undefined ? 0.8 : o.bellyK));
    const sh = lerp(dark, light, i.ny * 0.5 + 0.5);
    const n = 1 + (fbm3(i.x * f + 3.1, i.y * f + 7.7, i.z * f + 1.3, 3) - 0.5) * 2 * mottle;
    c.multiplyScalar(sh * n);
  };
}
/** Mix a hex colour toward another by t → THREE.Color (build-time). */
export function mix(a, b, t) { return new THREE.Color(a).lerp(_c2.set(b), t); }

/** Proportions of a biped of total height H (metres). All lengths in metres. */
export function bipedProps(H, o = {}) {
  const legs = o.legs === undefined ? 0.5 : o.legs;
  const P = { H };
  P.hipY = legs * H; P.kneeY = legs * 0.54 * H; P.ankleY = 0.045 * H;
  P.pelvisY = P.hipY + 0.035 * H;
  P.shY = (o.shoulderY === undefined ? 0.815 : o.shoulderY) * H;
  P.waistY = lerp(P.pelvisY, P.shY, 0.34); P.chestY = lerp(P.pelvisY, P.shY, 0.64);
  P.neckY = P.shY + 0.028 * H; P.headY = P.neckY + (o.neck === undefined ? 0.045 : o.neck) * H;
  P.shW = (o.shoulderW === undefined ? 0.13 : o.shoulderW) * H; P.hipW = (o.hipW === undefined ? 0.055 : o.hipW) * H;
  P.armU = (o.armU === undefined ? 0.17 : o.armU) * H; P.armF = (o.armF === undefined ? 0.15 : o.armF) * H; P.hand = (o.hand === undefined ? 0.09 : o.hand) * H;
  P.headR = (o.head === undefined ? 0.065 : o.head) * H;
  P.hunch = (o.hunch || 0) * H;
  P.elbowY = P.shY - P.armU; P.wristY = P.elbowY - P.armF;
  P.elbowX = P.shW + 0.02 * H; P.wristX = P.shW + 0.035 * H;
  P.armZ = P.hunch * 0.9;
  return P;
}

/** Declare the biped bones. Sided bones end in L / R. */
export function bipedSkeleton(rb, P) {
  const H = P.H, hz = P.hunch;
  rb.bone('root', null, 0, 0, 0);
  rb.bone('hips', 'root', 0, P.pelvisY, 0);
  rb.bone('spine', 'hips', 0, P.waistY, hz * 0.25);
  rb.bone('chest', 'spine', 0, P.chestY, hz * 0.6);
  rb.bone('neck', 'chest', 0, P.neckY, hz);
  rb.bone('head', 'neck', 0, P.headY, hz * 1.15);
  rb.bone('jaw', 'head', 0, P.headY + P.headR * 0.35, hz * 1.15 + P.headR * 0.25);
  rb.bone2('clav', 'chest', P.shW * 0.3, P.shY, P.armZ);
  rb.bone2('uarm', 'clavL', P.shW, P.shY, P.armZ, 'YXZ');
  rb.bone2('farm', 'uarmL', P.elbowX, P.elbowY, P.armZ);
  rb.bone2('hand', 'farmL', P.wristX, P.wristY, P.armZ + 0.005 * H);
  rb.bone2('fing', 'handL', P.wristX, P.wristY - P.hand * 0.55, P.armZ + 0.01 * H);
  rb.bone2('thigh', 'hips', P.hipW, P.hipY, 0);
  rb.bone2('shin', 'thighL', P.hipW, P.kneeY, 0.01 * H);
  rb.bone2('foot', 'shinL', P.hipW, P.ankleY, 0);
  rb.bone2('toe', 'footL', P.hipW, 0.012 * H, 0.07 * H);
}

/** Default muscle build (fractions of H). Override per creature. */
const BUILD = { pelvisW: 0.085, pelvisD: 0.062, waistW: 0.072, waistD: 0.055, ribW: 0.095, ribD: 0.07, chestW: 0.112, chestD: 0.076,
  neckR: 0.028, armR: 0.03, elbowR: 0.022, foreR: 0.026, wristR: 0.016, thighR: 0.046, kneeR: 0.03, calfR: 0.033, ankleR: 0.019, belly: 0, footL: 0.085 };

/** The ring paths of a biped body (left side for limbs) — used by bipedBody() and by crust/armour builders. */
export function bipedRings(P, Bo) {
  const B = { ...BUILD, ...Bo }, H = P.H, hz = P.hunch, bl = B.belly * H, az = P.armZ;
  return {
    B,
    torso: [
      R(0, P.hipY - 0.04 * H, 0, B.pelvisW * H * 0.5, B.pelvisD * H * 0.7, 'hips'),
      R(0, P.pelvisY - 0.005 * H, -0.004 * H, B.pelvisW * H, B.pelvisD * H, 'hips'),
      R(0, P.waistY, hz * 0.25 + bl * 0.6, B.waistW * H + bl * 0.35, B.waistD * H + bl * 0.55, 'spine'),
      R(0, P.chestY - 0.035 * H, hz * 0.55 + bl * 0.25, B.ribW * H, B.ribD * H + bl * 0.2, 'chest'),
      R(0, P.chestY + 0.045 * H, hz * 0.7, B.chestW * H, B.chestD * H, 'chest'),
      R(0, P.shY - 0.004 * H, hz * 0.9, B.chestW * H * 0.9, B.chestD * H * 0.82, 'chest'),
      R(0, P.shY + 0.03 * H, hz, B.neckR * H * 2.0, B.neckR * H * 1.7, 'chest'),
    ],
    neck: [
      R(0, P.shY + 0.012 * H, hz * 0.98, B.neckR * H * 1.5, B.neckR * H * 1.35, 'chest'),
      R(0, P.neckY + 0.012 * H, hz * 1.05, B.neckR * H, null, 'neck'),
      R(0, P.headY + 0.01 * H, hz * 1.15, B.neckR * H * 0.95, null, 'head'),
    ],
    arm: [
      R(P.shW - 0.018 * H, P.shY + 0.008 * H, az, B.armR * H * 1.0, B.armR * H * 1.15, ['chest', 'uarmL', 0.55]),
      R(P.shW + 0.006 * H, P.shY - 0.03 * H, az, B.armR * H * 1.22, B.armR * H * 1.25, 'uarmL'),
      R(lerp(P.shW, P.elbowX, 0.55), lerp(P.shY, P.elbowY, 0.55), az + 0.004 * H, B.armR * H * 0.98, B.armR * H * 1.08, 'uarmL'),
      R(P.elbowX, P.elbowY, az - 0.002 * H, B.elbowR * H, null, ['uarmL', 'farmL', 0.5]),
      R(lerp(P.elbowX, P.wristX, 0.3), lerp(P.elbowY, P.wristY, 0.3), az + 0.004 * H, B.foreR * H, B.foreR * H * 1.08, 'farmL'),
      R(P.wristX, P.wristY + 0.012 * H, az + 0.005 * H, B.wristR * H, B.wristR * H * 1.2, 'farmL'),
    ],
    leg: [
      R(P.hipW * 0.95, P.hipY + 0.03 * H, 0, B.thighR * H * 1.0, B.thighR * H * 1.1, ['hips', 'thighL', 0.45]),
      R(P.hipW * 1.06, P.hipY - 0.06 * H, 0.004 * H, B.thighR * H * 1.03, B.thighR * H * 1.1, 'thighL'),
      R(P.hipW, lerp(P.hipY, P.kneeY, 0.62), 0.012 * H, B.thighR * H * 0.8, B.thighR * H * 0.86, 'thighL'),
      R(P.hipW, P.kneeY, 0.014 * H, B.kneeR * H, null, ['thighL', 'shinL', 0.5]),
      R(P.hipW, lerp(P.kneeY, P.ankleY, 0.3), -0.008 * H, B.calfR * H * 0.95, B.calfR * H * 1.12, 'shinL'),
      R(P.hipW, P.ankleY + 0.03 * H, -0.004 * H, B.ankleR * H, null, 'shinL'),
      R(P.hipW, P.ankleY - 0.004 * H, 0, B.ankleR * H * 0.95, null, ['shinL', 'footL', 0.6]),
    ],
    foot: [
      R(P.hipW, P.ankleY * 0.62, -0.024 * H, B.ankleR * H * 1.05, B.ankleR * H * 1.2, 'footL'),
      R(P.hipW, P.ankleY * 0.55, 0.02 * H, B.ankleR * H * 1.3, B.ankleR * H * 1.15, 'footL'),
      R(P.hipW * 1.03, 0.017 * H, B.footL * H * 0.72, B.ankleR * H * 1.55, 0.016 * H, ['footL', 'toeL', 0.6]),
      R(P.hipW * 1.03, 0.012 * H, B.footL * H, B.ankleR * H * 1.3, 0.011 * H, 'toeL'),
    ],
  };
}
/** Torso cross-section: flattened back, fuller front. */
export const torsoShape = (a) => 1 + 0.06 * Math.cos(2 * a) + (Math.sin(a) > 0 ? 0.04 : -0.03);

/**
 * Model the body: torso, neck, arms, hands, legs, feet.
 * S: {slot, col, colFn, seg, noise, facet, torso/neck/arms/hands/legs/feet: false to omit, fingers: 3|4, handCol}
 */
export function bipedBody(rb, P, Bo, S) {
  const G = bipedRings(P, Bo), slot = S.slot, seg = S.seg || 12;
  const o = { col: S.col, colFn: S.colFn, seg, sub: 3, noise: S.noise, noiseFreq: S.noiseFreq, facet: S.facet };
  const flat = S.caps === 'round' ? 'round' : 'flat';   // (opt-in: no flat discs at the neck and shoulders)
  if (S.torso !== false) rb.tube(slot, G.torso, { ...o, up: [0, 0, 1], shape: torsoShape, capA: 'round', capB: flat });
  if (S.neck !== false) rb.tube(slot, G.neck, { ...o, seg: Math.max(6, seg - 4), up: [0, 0, 1], capA: flat, capB: flat });
  rb.sym(() => {
    if (S.arms !== false) rb.tube(slot, G.arm, { ...o, seg: Math.max(6, seg - 3), up: [0, 0, 1], capA: 'round', capB: 'flat' });
    if (S.hands !== false) bipedHand(rb, P, G.B, S);
    if (S.legs !== false) rb.tube(slot, G.leg, { ...o, seg: Math.max(7, seg - 2), up: [0, 0, 1], capA: 'round', capB: 'flat' });
    if (S.feet !== false) rb.tube(slot, G.foot, { ...o, seg: Math.max(6, seg - 4), up: [0, 1, 0] });
  });
}

/** A hand: palm + fingers (bone fingL/R curls them) + thumb. */
export function bipedHand(rb, P, Bo, S) {
  const B = { ...BUILD, ...Bo }, H = P.H, slot = S.slot, hl = P.hand, az = P.armZ + 0.006 * H, n = S.fingers || 4;
  const o = { col: S.handCol || S.col, colFn: S.colFn, seg: 6, sub: 1, facet: S.facet, noise: S.noise, noiseFreq: S.noiseFreq };
  const wx = P.wristX, wy = P.wristY, pw = hl * 0.42 * (S.handScale || 1);
  rb.tube(slot, [R(wx, wy + 0.012 * H, az, B.wristR * H, B.wristR * H * 1.2, 'farmL'), R(wx + 0.002 * H, wy - hl * 0.25, az, hl * 0.17, pw, 'handL'), R(wx + 0.003 * H, wy - hl * 0.55, az + hl * 0.03, hl * 0.15, pw * 0.95, 'handL')], { ...o, seg: 8, up: [0, 0, 1], capA: 'flat' });
  for (let i = 0; i < n; i++) {
    const fz = az + (i / (n - 1) - 0.5) * pw * 1.7, fr = pw * (1.5 / n) * 0.62, len = hl * (0.5 - Math.abs(i - (n - 1) / 2) * 0.05);
    rb.tube(slot, [R(wx + 0.003 * H, wy - hl * 0.5, fz, fr, null, 'handL'), R(wx + 0.001 * H, wy - hl * 0.55 - len * 0.5, fz, fr * 0.95, null, 'fingL'), R(wx - len * 0.22, wy - hl * 0.55 - len * 0.95, fz, fr * 0.7, null, 'fingL')], { ...o, seg: 5 });
  }
  // thumb points forward and inward
  rb.tube(slot, [R(wx - hl * 0.05, wy - hl * 0.22, az + pw * 0.8, pw * 0.3, null, 'handL'), R(wx - hl * 0.14, wy - hl * 0.42, az + pw * 1.25, pw * 0.26, null, 'handL'), R(wx - hl * 0.2, wy - hl * 0.62, az + pw * 1.3, pw * 0.18, null, 'handL')], { ...o, seg: 5 });
}

/**
 * Base biped animation: additive on a reset pose. o: {heavy 0..1, bob, walkSwing, runSwing, walkKnee, runKnee, walkArm, runArm,
 * breath, armsFree: skip arm swing (creature drives arms), sitY}
 */
export function sides(rig) {
  if (rig._sides) return rig._sides;
  const mk = (S, s) => { const o = { s }; for (const n of ['clav', 'uarm', 'farm', 'hand', 'fing', 'thigh', 'shin', 'foot', 'toe']) o[n] = rig.b[n + S]; return o; };
  return (rig._sides = [mk('L', 1), mk('R', -1)]);
}
export function bipedAnimate(rig, A, P, o = {}) {
  const b = rig.b, w = A.w, t = A.t, H = P.H, SD = sides(rig);
  const wl = w.walk + w.fly + w.swim, wr = w.run, loc = sat(wl + wr);
  const ph = A.cyc * TAU, sw = Math.sin(ph), cw = Math.cos(ph);
  const live = 1 - w.die, calm = w.idle + w.sleep * 0.3;
  const armK = o.armsFree ? 0 : 1;
  // breathing, weight shift, idle glances
  const br = Math.sin(t * (o.breath || 1.3)) * live * (1 + w.sleep * 0.6);
  b.chest.rotation.x -= 0.022 * br; b.spine.rotation.x += 0.008 * br;
  b.clavL.rotation.z += 0.03 * br + 0.01; b.clavR.rotation.z -= 0.03 * br + 0.01;
  const sway = Math.sin(t * 0.43 + A.seed * 6) * w.idle;
  b.hips.rotation.z += 0.022 * sway; b.spine.rotation.z -= 0.03 * sway; b.hips.position.x += 0.008 * H * sway;
  b.uarmL.rotation.x += (0.03 * Math.sin(t * 0.7 + 1) * calm) * armK; b.uarmR.rotation.x += (0.03 * Math.sin(t * 0.62) * calm) * armK;
  b.uarmL.rotation.z += 0.07 * armK; b.uarmR.rotation.z -= 0.07 * armK;
  b.farmL.rotation.x -= 0.14 * armK; b.farmR.rotation.x -= 0.14 * armK;
  const ly = A.lookYaw * live, lp = A.lookPitch * live;
  const drift = wob(t * 0.31, A.seed) * 0.28 * w.idle * (1 - Math.min(1, Math.abs(ly) * 3));
  b.neck.rotation.y += (ly + drift) * 0.4; b.head.rotation.y += (ly + drift) * 0.6;
  b.neck.rotation.x -= lp * 0.4; b.head.rotation.x -= lp * 0.6 - 0.03 * Math.sin(t * 0.37 + 2) * w.idle;
  b.chest.rotation.y += ly * 0.15;

  // locomotion
  if (loc > 0.001) {
    const swingA = (o.walkSwing || 0.42) * wl + (o.runSwing || 0.78) * wr;
    const kneeA = (o.walkKnee || 0.95) * wl + (o.runKnee || 1.55) * wr;
    const armA = ((o.walkArm || 0.36) * wl + (o.runArm || 0.85) * wr) * armK;
    const bob = (o.bob || 0.013) * H * (wl + wr * 1.8);
    b.hips.position.y -= bob * sw * sw - bob * 0.3;
    b.hips.rotation.y -= 0.13 * sw * loc; b.chest.rotation.y += 0.3 * sw * loc * (o.armsFree ? 0.4 : 1);
    b.hips.rotation.z += 0.05 * cw * loc * (1 + (o.heavy || 0));
    b.spine.rotation.z -= 0.04 * cw * loc * (1 + (o.heavy || 0));
    b.spine.rotation.x += 0.05 * wl + 0.2 * wr + (o.heavy || 0) * 0.04 * (1 - sw * sw) * loc;
    b.head.rotation.x -= 0.04 * wl + 0.14 * wr;
    for (let i = 0; i < 2; i++) {
      const q = SD[i], s = q.s, a = sw * s, c = cw * s;
      const lift = Math.max(0, c);
      q.thigh.rotation.x += -swingA * a - 0.22 * kneeA * lift * lift;
      q.shin.rotation.x += kneeA * lift * lift * (0.75 + 0.25 * lift) + 0.06 * loc;
      q.foot.rotation.x += (-0.28 * Math.max(0, a) + 0.5 * Math.max(0, -a) * Math.max(0, -c + 0.3)) * loc - 0.25 * kneeA * lift * lift * 0.4;
      q.toe.rotation.x -= 0.5 * Math.max(0, -a) * Math.max(0, c + 0.2) * loc;
      q.uarm.rotation.x += armA * a;
      q.farm.rotation.x -= (0.12 * wl + 0.95 * wr) * armK + 0.25 * armA * Math.max(0, -a);
      q.uarm.rotation.z += s * 0.06 * wr * armK;
    }
  }

  // sleep: seated, slumped over the knees
  if (w.sleep > 0.001) {
    const k = w.sleep;
    b.hips.position.y -= k * (P.pelvisY - (o.sitY || 0.095) * H);
    b.hips.rotation.x -= 0.12 * k;
    b.spine.rotation.x += 0.42 * k; b.chest.rotation.x += 0.22 * k; b.neck.rotation.x += 0.3 * k; b.head.rotation.x += 0.28 * k;
    for (let i = 0; i < 2; i++) {
      const q = SD[i], s = q.s;
      q.thigh.rotation.x -= 1.88 * k; q.thigh.rotation.z += s * 0.16 * k;
      q.shin.rotation.x += 2.2 * k; q.foot.rotation.x -= 0.2 * k;
      if (armK) { q.uarm.rotation.x -= 0.85 * k; q.farm.rotation.x -= 0.75 * k; q.uarm.rotation.z += s * 0.1 * k; }
    }
  }

  // roar: chest out, head back, arms flung wide
  if (w.roar > 0.001) {
    const k = w.roar, shake = Math.sin(t * 31) * 0.012 * k;
    b.spine.rotation.x -= 0.2 * k; b.chest.rotation.x -= 0.16 * k; b.neck.rotation.x -= 0.25 * k + shake; b.head.rotation.x -= 0.3 * k + shake;
    b.jaw.rotation.x += (0.55 + 0.08 * Math.sin(t * 23)) * k;
    b.hips.position.y -= 0.02 * H * k; b.thighL.rotation.z += 0.12 * k; b.thighR.rotation.z -= 0.12 * k;
    if (armK) for (let i = 0; i < 2; i++) {
      const q = SD[i], s = q.s;
      q.uarm.rotation.z += s * 0.75 * k; q.uarm.rotation.x += 0.35 * k; q.farm.rotation.x -= 0.9 * k; q.fing.rotation.z -= s * 0.5 * k;
    }
  }

  // die: knees buckle, then the body pitches forward and lies prone
  if (w.die > 0.001 && !o.customDie) {
    const d = A.die, k1 = ss(0, 0.42, d), k2 = ss(0.3, 0.9, d), wd = w.die > 0.5 ? 1 : w.die * 2;
    const kneelY = (P.hipY - P.kneeY) + 0.04 * H, lieY = 0.07 * H;
    b.hips.position.y -= wd * (k1 * (1 - k2) * (P.pelvisY - kneelY) + k2 * (P.pelvisY - lieY));
    b.hips.rotation.x += wd * k2 * 1.5;
    b.spine.rotation.x += wd * k1 * (1 - k2) * 0.35; b.head.rotation.x += wd * k1 * 0.35; b.neck.rotation.z += wd * k2 * 0.3;
    for (let i = 0; i < 2; i++) {
      const q = SD[i], s = q.s;
      q.shin.rotation.x += wd * k1 * (1 - k2) * 1.5; q.thigh.rotation.x += wd * (k1 * (1 - k2) * 0.1 + k2 * 0.05);
      q.thigh.rotation.z += s * wd * k2 * 0.15; q.foot.rotation.x += wd * k2 * 0.9;
      q.uarm.rotation.z += s * wd * (k1 * 0.25 + k2 * 0.8); q.uarm.rotation.x -= wd * k2 * 0.7; q.farm.rotation.x -= wd * k2 * 0.6;
    }
  }
}


/**
 * A human-like head in the CURRENT local frame (origin = skull pivot at the top of the neck, +Y up, face toward +Z).
 * r ≈ half the head height. Bound to o.head; the chin follows o.jaw when given (bone must exist).
 * o: {head, jaw, slot, col, colFn, r, eye: {slot, col, r?}|null, brow (0..1 heaviness), nose (scale), ears: bool, gaunt (0..1 hollow cheeks),
 *     hair: {slot, col, tip, long (metres), bone} | null, beard: {slot, col, len} | null, seg}
 */
export function humanHead(rb, o) {
  const r = o.r, head = o.head, jaw = o.jaw || o.head, slot = o.slot, seg = o.seg || 10, g = o.gaunt || 0;
  const base = { col: o.col, colFn: o.colFn };
  rb.ball(slot, [0, r * 1.02, -r * 0.06], [r * 0.8, r * 0.92, r * 0.98], head, { ...base, seg, rings: 7 });
  rb.tube(slot, [R(0, r * 0.95, r * 0.2, r * 0.72, r * 0.66, head), R(0, r * 0.45, r * 0.34, r * (0.7 - g * 0.1), r * 0.6, head), R(0, r * 0.02, r * 0.36, r * (0.58 - g * 0.12), r * 0.52, [head, jaw, 0.6]), R(0, -r * 0.3, r * 0.44, r * 0.36, r * 0.36, jaw)],
    { ...base, seg, sub: 3, up: [0, 0, 1], capA: 'none' });
  const bh = o.brow === undefined ? 0.5 : o.brow, ns = o.nose === undefined ? 1 : o.nose;
  rb.tube(slot, [R(-r * 0.62, r * 0.8, r * 0.62, r * 0.12, null, head), R(0, r * (0.86 + bh * 0.04), r * (0.86 + bh * 0.08), r * (0.13 + bh * 0.08), null, head), R(r * 0.62, r * 0.8, r * 0.62, r * 0.12, null, head)], { ...base, seg: 5, sub: 2 });
  rb.tube(slot, [R(0, r * 0.8, r * 0.86, r * 0.1 * ns, null, head), R(0, r * 0.5, r * (0.98 + 0.1 * ns), r * 0.12 * ns, null, head), R(0, r * 0.36, r * (1.02 + 0.14 * ns), r * 0.15 * ns, r * 0.12 * ns, head), R(0, r * 0.28, r * 0.9, r * 0.1 * ns, null, head)], { ...base, seg: 6, sub: 2 });
  rb.sym(() => {
    if (o.eye) rb.ball(o.eye.slot, [r * 0.33, r * 0.66, r * 0.8], (o.eye.r || 0.1) * r, head, { col: o.eye.col, seg: 6, rings: 4 });
    if (o.ears !== false) rb.ball(slot, [r * 0.8, r * 0.58, r * 0.02], [r * 0.08, r * 0.2, r * 0.13], head, { ...base, seg: 5, rings: 4, rot: [0, 0.3, 0.15] });
    rb.ball(slot, [r * 0.4, r * 0.42, r * 0.6], [r * 0.2, r * 0.13, r * 0.14], head, { ...base, seg: 6, rings: 4 }); // cheekbone
  });
  // lips: a darker seam on the jaw
  rb.tube(slot, [R(-r * 0.24, r * 0.1, r * 0.82, r * 0.035, null, [head, jaw, 0.5]), R(0, r * 0.09, r * 0.9, r * 0.05, null, [head, jaw, 0.5]), R(r * 0.24, r * 0.1, r * 0.82, r * 0.035, null, [head, jaw, 0.5])], { col: o.lipCol !== undefined ? o.lipCol : mix(o.col, 0x30100c, 0.5), seg: 4, sub: 2 });
  if (o.hair) {
    const Hh = o.hair;
    rb.ball(Hh.slot, [0, r * 1.1, -r * 0.14], [r * 0.86, r * 0.92, r * 1.02], head, { col: Hh.col, seg, rings: 6, shape: (th, v) => (v > 0.62 && Math.sin(th) > 0.2 ? 0.86 : 1) });
    if (Hh.long) {
      const n = Hh.n || 9;
      for (let i = 0; i < n; i++) {
        const a = Math.PI * (0.08 + 0.84 * (i / (n - 1))) + Math.PI, cx = Math.cos(a) * r * 0.82, cz = Math.sin(a) * r * 0.9 - r * 0.1, len = Hh.long * (0.75 + 0.25 * Math.sin(i * 2.3)), w = r * 0.34;
        const st = [];
        for (let k = 0; k <= 3; k++) {
          const u = k / 3, x = cx * (1 + u * 0.25), y = r * 1.25 - u * len - (k === 0 ? 0 : r * 0.2), z = cz - u * u * len * 0.2 - (k > 0 ? r * 0.12 : 0), tx = -Math.sin(a), tz = Math.cos(a), ww = w * (1 - u * 0.5);
          st.push({ l: [x - tx * ww, y, z - tz * ww], r: [x + tx * ww, y, z + tz * ww], bone: k < 2 ? head : (Hh.bone || head), col: mix(Hh.col, Hh.tip !== undefined ? Hh.tip : Hh.col, u) });
        }
        rb.ribbon(Hh.slot2 || Hh.slot, st, {});
      }
    }
  }
  if (o.beard) {
    const Bd = o.beard;
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - 0.5) * 2.0;
      rb.tube(Bd.slot, [R(Math.sin(a) * r * 0.5, -r * 0.05, r * 0.3 + Math.cos(a) * r * 0.45, r * 0.2, null, jaw), R(Math.sin(a) * r * 0.42, -r * 0.05 - Bd.len * 0.6, r * 0.34 + Math.cos(a) * r * 0.42, r * 0.15, null, jaw), R(Math.sin(a) * r * 0.25, -r * 0.05 - Bd.len * (1 - Math.abs(a) * 0.25), r * 0.36 + Math.cos(a) * r * 0.3, r * 0.02, null, jaw)], { col: Bd.col, seg: 4, sub: 1, capA: 'none', capB: 'point', fixed: true });
    }
  }
}
