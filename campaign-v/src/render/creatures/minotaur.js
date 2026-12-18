// MINOTAUR — a 4 m bull-headed brute: sweeping horns, a maned shoulder hump, hooves, a studded war-kilt
// and a great double-bladed axe. Stamping walk, lowered-horn charge, overhead smash.
import { R, prng, lerp } from './builder.js';
import { bipedProps, bipedSkeleton, bipedBody, bipedAnimate, organic, mix } from './humanoid.js';
import { ss, win, wave, chainOf, sat } from './anim.js';

let P = null;
const ATTACK_T = 1.7;

export default {
  materials: {
    hide: { lib: 'fur', rim: 0xe8d0b0, warm: 0x7a3a20 }, horn: { lib: 'bone', rough: 0.45 }, leather: { lib: 'leather', side: 2 }, bronze: { lib: 'bronze', rough: 0.4, metal: 0.55 },
    wood: { lib: 'wood' }, glow: { kind: 'glow', boost: 2.2 },
  },
  build(rb, def) {
    const H = def.height;
    P = bipedProps(H, { legs: 0.455, shoulderW: 0.2, hipW: 0.084, armU: 0.19, armF: 0.165, hand: 0.105, head: 0.075, hunch: 0.055, shoulderY: 0.8, neck: 0.018 });
    rb.uvScale = 0.6;
    bipedSkeleton(rb, P);
    const hz = P.hunch, r = P.headR, hy = P.headY, hzz = hz * 1.15 + 0.02 * H;
    rb.chain('tail', 'hips', [0, P.pelvisY - 0.02 * H, -0.07 * H], [0, P.kneeY + 0.02 * H, -0.2 * H], 4);
    const gx = -(P.wristX + 0.004 * H), gy = P.wristY - P.hand * 0.42, gz = P.armZ + 0.035 * H;
    rb.bone('axe', 'handR', gx, gy, gz);
    const base = def.color, dark = mix(base, 0x1a0f0a, 0.6), pale = mix(base, 0xb89a7a, 0.45);
    const paint = organic({ dark: 0.5, light: 1.15, mottle: 0.2, freq: 2.2, belly: pale.getHex(), bellyK: 0.35 });
    bipedBody(rb, P, { chestW: 0.155, chestD: 0.115, ribW: 0.135, ribD: 0.105, waistW: 0.1, waistD: 0.085, pelvisW: 0.105, pelvisD: 0.08, neckR: 0.055,
      armR: 0.05, elbowR: 0.035, foreR: 0.045, wristR: 0.03, thighR: 0.082, kneeR: 0.048, calfR: 0.056, ankleR: 0.03 },
    { slot: 'hide', col: base, colFn: paint, seg: 12, feet: false, neck: false, fingers: 3 });
    // shoulder hump and bull neck
    rb.ball('hide', [0, P.shY + 0.012 * H, hz * 0.7 - 0.012 * H], [0.125 * H, 0.075 * H, 0.085 * H], 'chest', { col: dark, colFn: paint, seg: 12, rings: 7 });
    rb.tube('hide', [R(0, P.shY - 0.01 * H, hz * 0.9, 0.085 * H, 0.08 * H, 'chest'), R(0, P.neckY + 0.012 * H, hz * 1.2 + 0.02 * H, 0.068 * H, 0.066 * H, 'neck'), R(0, hy + 0.5 * r, hzz - 0.2 * r, 0.8 * r, 0.82 * r, 'head')], { col: base, colFn: paint, seg: 10, up: [0, 0, 1], capA: 'flat', capB: 'flat' });
    // pectorals
    rb.sym(() => rb.ball('hide', [0.062 * H, P.chestY + 0.03 * H, hz * 0.7 + 0.085 * H], [0.07 * H, 0.05 * H, 0.03 * H], 'chest', { col: pale, colFn: paint, seg: 8, rings: 5, rot: [0.15, 0.25, 0] }));
    // skull: poll → brow → bridge → muzzle
    rb.tube('hide', [
      R(0, hy + 1.05 * r, hzz - 0.55 * r, 0.7 * r, 0.6 * r, 'head'), R(0, hy + 1.0 * r, hzz + 0.25 * r, 0.88 * r, 0.78 * r, 'head'),
      R(0, hy + 0.55 * r, hzz + 1.1 * r, 0.6 * r, 0.6 * r, 'head', pale), R(0, hy + 0.12 * r, hzz + 1.75 * r, 0.5 * r, 0.44 * r, 'head', pale),
      R(0, hy - 0.02 * r, hzz + 2.05 * r, 0.46 * r, 0.38 * r, 'head', 0x3a2a26),
    ], { col: base, colFn: paint, seg: 10, sub: 3, capLen: 0.5 });
    rb.tube('hide', [R(0, hy + 0.25 * r, hzz + 0.1 * r, 0.6 * r, 0.3 * r, 'jaw'), R(0, hy - 0.1 * r, hzz + 0.9 * r, 0.48 * r, 0.26 * r, 'jaw'), R(0, hy - 0.3 * r, hzz + 1.75 * r, 0.36 * r, 0.2 * r, 'jaw', pale)], { col: base, colFn: paint, seg: 8 });
    // brow ridge, eyes, nostrils, ears, nose ring
    rb.tube('hide', [R(-0.75 * r, hy + 1.05 * r, hzz + 0.72 * r, 0.2 * r, null, 'head'), R(0, hy + 1.2 * r, hzz + 0.86 * r, 0.24 * r, null, 'head'), R(0.75 * r, hy + 1.05 * r, hzz + 0.72 * r, 0.2 * r, null, 'head')], { col: dark, seg: 6 });
    rb.sym(() => {
      rb.ball('glow', [0.56 * r, hy + 0.86 * r, hzz + 0.86 * r], 0.1 * r, 'head', { col: [1.6, 0.42, 0.1], seg: 6, rings: 4 });
      rb.ball('horn', [0.2 * r, hy + 0.08 * r, hzz + 2.2 * r], [0.1 * r, 0.07 * r, 0.06 * r], 'head', { col: 0x140c0a, seg: 5, rings: 3 });
      rb.vane('hide', [0.78 * r, hy + 0.85 * r, hzz - 0.15 * r], [0.85, -0.1, -0.5], 0.8 * r, 0.45 * r, [0, 0.9, 0.4], 'head', { col: dark, tip: base, pointed: 1, curl: -0.15 });
      // horns: out, then forward and up to a dark tip
      rb.tube('horn', [
        R(0.62 * r, hy + 1.15 * r, hzz - 0.05 * r, 0.3 * r, null, 'head', 0x6a5a48), R(1.5 * r, hy + 1.35 * r, hzz + 0.0 * r, 0.26 * r, null, 'head', 0xd8cdb4),
        R(2.25 * r, hy + 1.9 * r, hzz + 0.55 * r, 0.19 * r, null, 'head', 0xe4dcc8), R(2.45 * r, hy + 2.8 * r, hzz + 1.3 * r, 0.1 * r, null, 'head', 0x8a7a66),
        R(2.2 * r, hy + 3.45 * r, hzz + 1.95 * r, 0.015 * r, null, 'head', 0x1c1612),
      ], { seg: 8, sub: 3, capB: 'point', capA: 'flat', colFn: (c, i) => { c.multiplyScalar(0.82 + 0.18 * Math.sin(i.t * 60)); } });
    });
    rb.torus('bronze', 0.17 * r, 0.035 * r, 'head', { at: [0, hy - 0.2 * r, hzz + 2.12 * r], rot: [0, 0, Math.PI / 2], seg: 10, tseg: 5, col: 0xd9a24a });
    // mane: shaggy tufts from the poll over the hump and down the spine, and a chest ruff
    const rnd = prng(77);
    const tuft = (x, y, z, dx, dy, dz, len, rad, bone, col) => {
      rb.tube('hide', [R(x, y, z, rad, null, bone), R(x + dx * len * 0.5, y + dy * len * 0.5 - len * 0.06, z + dz * len * 0.5, rad * 0.6, null, bone), R(x + dx * len, y + dy * len - len * 0.25, z + dz * len, rad * 0.05, null, bone)], { col, seg: 4, sub: 1, capA: 'none', capB: 'point', fixed: true, colFn: paint });
    };
    for (let i = 0; i < 46; i++) {
      const t = i / 45, side = (rnd() - 0.5) * 2;
      // spine line from poll (t=0) to mid back (t=1)
      const y = lerp(hy + 1.25 * r, P.waistY + 0.04 * H, t), z = lerp(hzz - 0.5 * r, -0.07 * H, Math.pow(t, 0.7)) - (t > 0.15 && t < 0.5 ? 0.03 * H : 0);
      const spread = (t < 0.15 ? 0.6 * r : lerp(0.11 * H, 0.05 * H, t)) * side;
      const bone = t < 0.12 ? 'head' : t < 0.25 ? 'neck' : t < 0.75 ? 'chest' : 'spine';
      tuft(spread, y + (1 - Math.abs(side)) * 0.02 * H, z, side * 0.35, 0.45, -0.8, (0.09 + rnd() * 0.07) * H * (1 - t * 0.4), (0.022 + rnd() * 0.012) * H, bone, rnd() < 0.5 ? dark : mix(base, 0x000000, 0.35));
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 11 - 0.5) * 2.2;
      tuft(Math.sin(a) * 0.07 * H, P.shY - 0.02 * H - rnd() * 0.03 * H, hz + Math.cos(a) * 0.085 * H, Math.sin(a) * 0.4, -0.75, 0.5, (0.07 + rnd() * 0.05) * H, 0.02 * H, 'chest', dark);
    }
    // hooves and shaggy fetlocks
    rb.sym(() => {
      rb.tube('horn', [R(P.hipW, P.ankleY + 0.004 * H, 0, 0.03 * H, null, 'footL', 0x2a211c), R(P.hipW, 0.03 * H, 0.012 * H, 0.04 * H, 0.046 * H, 'footL', 0x1a1512), R(P.hipW, 0, 0.022 * H, 0.046 * H, 0.056 * H, 'toeL', 0x0f0c0a)], { seg: 8, up: [0, 0, 1], capA: 'flat', capB: 'flat' });
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        tuft(P.hipW + Math.cos(a) * 0.028 * H, P.ankleY + 0.07 * H, Math.sin(a) * 0.028 * H, Math.cos(a) * 0.5, -0.6, Math.sin(a) * 0.5, 0.075 * H, 0.02 * H, 'shinL', dark);
      }
    });
    // tail with a tuft
    const tb = (i) => 'tail' + Math.min(3, i);
    rb.tube('hide', [0, 1, 2, 3, 4].map((i) => R(0, lerp(P.pelvisY - 0.02 * H, P.kneeY + 0.02 * H, i / 4), lerp(-0.07 * H, -0.2 * H, i / 4), lerp(0.018, 0.009, i / 4) * H, null, tb(i))), { col: dark, seg: 5, sub: 1 });
    rb.ball('hide', [0, P.kneeY - 0.012 * H, -0.205 * H], [0.022 * H, 0.05 * H, 0.022 * H], 'tail3', { col: 0x120c0a, seg: 6, rings: 4 });
    // war-kilt: belt, bronze boss, leather tongues
    rb.torus('leather', 0.108 * H, 0.016 * H, 'hips', { at: [0, P.pelvisY + 0.03 * H, 0], seg: 16, tseg: 5, squash: [1, 0.82], col: 0x3a2618 });
    rb.lathe('bronze', [[0, 0], [0.028 * H, 0.004 * H], [0.034 * H, 0.012 * H], [0.012 * H, 0.02 * H], [0, 0.022 * H]], 'hips', { at: [0, P.pelvisY + 0.03 * H, 0.088 * H], rot: [Math.PI / 2, 0, 0], seg: 10, col: 0xd9a24a });
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + 0.28, sx = Math.sin(a), cz = Math.cos(a), w = 0.03 * H, len = (0.15 + 0.035 * Math.sin(i * 2.4)) * H;
      const x = sx * 0.108 * H, z = cz * 0.089 * H, tx = cz, tz = -sx, y0 = P.pelvisY + 0.02 * H;
      const legBone = sx > 0.25 ? 'thighL' : sx < -0.25 ? 'thighR' : 'hips';
      rb.ribbon('leather', [
        { l: [x - tx * w, y0, z - tz * w], r: [x + tx * w, y0, z + tz * w], bone: 'hips', col: 0x4a3020 },
        { l: [x * 1.08 - tx * w, y0 - len * 0.5, z * 1.1 - tz * w], r: [x * 1.08 + tx * w, y0 - len * 0.5, z * 1.1 + tz * w], bone: ['hips', legBone, 0.5], col: 0x5a3a26 },
        { l: [x * 1.12 - tx * w * 0.7, y0 - len, z * 1.16 - tz * w * 0.7], r: [x * 1.12 + tx * w * 0.7, y0 - len, z * 1.16 + tz * w * 0.7], bone: ['hips', legBone, 0.75], col: 0x2e1d12 },
      ]);
      rb.ball('bronze', [x * 1.1, y0 - len * 0.78, z * 1.14], 0.008 * H, ['hips', legBone, 0.7], { col: 0xd9a24a, seg: 5, rings: 3 });
    }
    // bronze bracers
    rb.sym(() => rb.tube('bronze', [R(lerp(P.elbowX, P.wristX, 0.45), lerp(P.elbowY, P.wristY, 0.45), P.armZ + 0.004 * H, 0.047 * H, null, 'farmL'), R(lerp(P.elbowX, P.wristX, 0.7), lerp(P.elbowY, P.wristY, 0.7), P.armZ + 0.005 * H, 0.04 * H, null, 'farmL'), R(P.wristX, P.wristY + 0.014 * H, P.armZ + 0.005 * H, 0.036 * H, null, 'farmL')], { col: 0xb8823a, seg: 9, sub: 1, capA: 'flat', capB: 'flat', straight: true }));
    // the labrys: shaft along local +Z (held pointing forward and up), twin crescent blades in the swing plane
    rb.at([gx, gy, gz], [-0.95, 0, 0], () => {
      rb.tube('wood', [R(0, 0, -0.27 * H, 0.014 * H, null, 'axe'), R(0, 0, 0, 0.016 * H, null, 'axe'), R(0, 0, 0.6 * H, 0.015 * H, null, 'axe')], { col: 0x4a3220, seg: 7, sub: 1, straight: true, up: [0, 1, 0] });
      rb.ball('bronze', [0, 0, -0.275 * H], 0.022 * H, 'axe', { col: 0xb8823a, seg: 6, rings: 4 });
      for (const z of [0.47, 0.5, 0.59]) rb.torus('bronze', 0.018 * H, 0.007 * H, 'axe', { at: [0, 0, z * H], rot: [Math.PI / 2, 0, 0], seg: 8, tseg: 4, col: 0xc9953f });
      const bl = [[-0.03, 0.012], [0.03, 0.012], [0.05, 0.07], [0.118, 0.145], [0.1, 0.19], [0.05, 0.215], [0, 0.224], [-0.05, 0.215], [-0.1, 0.19], [-0.118, 0.145], [-0.05, 0.07]].map((p) => [p[0] * H, p[1] * H]);
      const edge = (c, i) => { c.multiplyScalar(0.75 + 0.5 * i.t); };
      rb.extrude('bronze', bl, 0.016 * H, 'axe', { at: [0, 0, 0.545 * H], rot: [0, Math.PI / 2, 0], bevel: 0.9, col: 0xc9953f, colFn: edge });
      rb.extrude('bronze', bl.map((p) => [p[0], -p[1]]).reverse(), 0.016 * H, 'axe', { at: [0, 0, 0.545 * H], rot: [0, Math.PI / 2, 0], bevel: 0.9, col: 0xc9953f, colFn: edge });
      rb.tube('bronze', [R(0, 0, 0.6 * H, 0.014 * H, null, 'axe'), R(0, 0, 0.68 * H, 0.002 * H, null, 'axe')], { col: 0xd9a24a, seg: 6, sub: 1, straight: true, capB: 'point', up: [0, 1, 0] });
    });
    return { anchor: 'head', anchorOff: [0, hy - P.headY + 0.1 * r, hzz - hz * 1.15 + 2.1 * r], ringR: H * 0.5, stride: [H * 0.82, H * 1.5], dieTime: 3.0, headH: H * 0.85, blend: 5 };
  },

  animate(rig, A) {
    const b = rig.b, w = A.w, t = A.t;
    bipedAnimate(rig, A, P, { heavy: 0.7, bob: 0.02, walkSwing: 0.4, runSwing: 0.72, walkArm: 0.22, runArm: 0.4, breath: 1.1 });
    const live = 1 - w.die;
    // carry the axe at port arms; the off hand hangs loose
    const carry = (w.idle + w.walk + w.roar * 0.3 + w.cast * 0.3) * live;
    b.uarmR.rotation.x -= 0.28 * carry; b.farmR.rotation.x -= 0.55 * carry; b.uarmR.rotation.z -= 0.1 * carry;
    b.axe.rotation.x += 0.12 * Math.sin(t * 1.1) * w.idle * 0.3 + 0.35 * w.run;
    b.axe.rotation.z += 0.25 * w.run;
    // the head rides low and swings; nostrils flare with the breath
    b.neck.rotation.x += 0.1 * (w.idle + w.walk) + 0.38 * w.run; b.head.rotation.x += 0.12 * w.walk + 0.3 * w.run + 0.04 * Math.sin(t * 1.1) * w.idle;
    b.spine.rotation.x += 0.16 * w.run;
    b.head.rotation.z += 0.05 * Math.sin(A.cyc * Math.PI * 2) * (w.walk + w.run);
    b.jaw.rotation.x += 0.05 + 0.04 * Math.sin(t * 2.2) * live;
    wave(chainOf(rig, 'tail', 4), t, 0.16 * live, 2.3, 0.7, 'z', 1.3);
    wave(chainOf(rig, 'tail', 4), t, 0.05 * live, 1.3, 0.5, 'x', 1.2, -0.04);
    // overhead smash
    if (w.attack > 0.001) {
      const k = w.attack, p = (A.at % ATTACK_T) / ATTACK_T;
      const up = win(p, 0.0, 0.36, 0.44, 0.52), down = ss(0.44, 0.54, p) * (1 - ss(0.8, 1.0, p)), jolt = win(p, 0.5, 0.54, 0.56, 0.75);
      b.spine.rotation.x += k * (-0.3 * up + 0.55 * down); b.chest.rotation.x += k * (-0.18 * up + 0.3 * down);
      b.hips.position.y -= k * down * 0.09 * P.H; b.hips.rotation.x += k * 0.12 * down;
      b.thighL.rotation.x -= k * 0.55 * down; b.shinL.rotation.x += k * 0.75 * down; b.thighR.rotation.x += k * 0.25 * down; b.shinR.rotation.x += k * 0.35 * down;
      b.uarmR.rotation.x += k * (-2.75 * up - 1.05 * down); b.uarmR.rotation.z += k * (0.25 * up + 0.3 * down);
      b.farmR.rotation.x += k * (-0.9 * up - 0.25 * down);
      b.uarmL.rotation.x += k * (-2.6 * up - 1.0 * down); b.uarmL.rotation.z += k * (-0.55 * up - 0.5 * down); b.farmL.rotation.x += k * (-1.0 * up - 0.5 * down);
      b.axe.rotation.x += k * (-0.9 * up + 0.75 * down + 0.06 * Math.sin(t * 40) * jolt);
      b.head.rotation.x += k * (-0.3 * up + 0.25 * down); b.jaw.rotation.x += k * 0.4 * (up + down);
    }
    // cast / bellow: stamp a hoof and thrust the axe skyward
    if (w.cast > 0.001) {
      const k = w.cast, p = sat(A.at / 1.2), stamp = win((A.at % 1.2) / 1.2, 0.0, 0.25, 0.3, 0.42);
      b.uarmR.rotation.x -= k * 2.4; b.farmR.rotation.x -= k * 0.4; b.axe.rotation.x -= k * 0.6;
      b.thighL.rotation.x -= k * 0.9 * stamp; b.shinL.rotation.x += k * 1.3 * stamp;
      b.head.rotation.x -= k * 0.35; b.jaw.rotation.x += k * 0.5; b.spine.rotation.x -= k * 0.12 * p;
    }
    if (w.roar > 0.001) { b.axe.rotation.x += 0.3 * w.roar; b.head.rotation.z += Math.sin(t * 9) * 0.06 * w.roar; }
    if (w.die > 0.001) { b.axe.rotation.x += 0.9 * A.die * w.die; b.jaw.rotation.x += 0.3 * w.die; }
  },
};
