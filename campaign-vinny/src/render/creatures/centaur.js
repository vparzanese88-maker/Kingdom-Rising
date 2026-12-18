// CENTAUR — a bay horse's body carrying a weathered archer's torso: long dark hair and beard, a baldric and
// quiver, a recurve horn bow in the left hand. Canters and gallops; the attack is a full draw-and-loose.
import { R, lerp } from './builder.js';
import { quadSkeleton, quadBody, quadAnimate, quadLegs } from './quadruped.js';
import { horseSpec, horseHooves, horseTail } from './pegasus.js';
import { organic, mix, bipedRings, bipedHand, humanHead, torsoShape } from './humanoid.js';
import { ss, win, sat, chainOf } from './anim.js';

let Q = null, AP = null;
const ATTACK_T = 1.9;

export default {
  materials: {
    coat: { lib: 'fur', rough: 0.7, rim: 0xe8d4b8, warm: 0x7a3a20 }, skin: { lib: 'skin', rough: 0.65, rim: true, warm: 0xb04a32 }, hair: { lib: 'fur', side: 2, rough: 0.6 }, horn: { lib: 'bone', rough: 0.45 },
    leather: { lib: 'leather', side: 2 }, wood: { lib: 'wood', rough: 0.55 }, bronze: { lib: 'bronze', metal: 0.75 }, eye: { lib: 'obsidian', rough: 0.15 },
  },
  build(rb, def) {
    const Hs = 1.5, tl = 0.74;
    Q = horseSpec(Hs, { neck: { len: tl, ang: 1.5, r0: [0.17, 0.13], r1: [0.06, 0.06], n: 3, arch: 0 } });
    rb.uvScale = 1.3;
    quadSkeleton(rb, Q);
    const nb = Q.neckBase, hp = Q.headPos, shY = nb[1] + 0.5, az = nb[2] + 0.045;
    AP = { H: 1.8, shW: 0.235, shY, elbowX: 0.255, elbowY: shY - 0.32, wristX: 0.27, wristY: shY - 0.6, armZ: az, hand: 0.165, hunch: 0, hipW: 0.1, hipY: 0, kneeY: 0, ankleY: 0, pelvisY: 0, waistY: 0, chestY: 0, neckY: 0, headY: 0 };
    rb.bone2('uarm', 'nk1', AP.shW, shY, az, 'YXZ'); rb.bone2('farm', 'uarmL', AP.elbowX, AP.elbowY, az); rb.bone2('hand', 'farmL', AP.wristX, AP.wristY, az + 0.01); rb.bone2('fing', 'handL', AP.wristX, AP.wristY - 0.09, az + 0.02);
    rb.bone('jaw', 'head', 0, hp[1] + 0.04, hp[2] + 0.03);
    const gx = AP.wristX + 0.005, gy = AP.wristY - 0.085, gz = az + 0.035;
    rb.bone('bow', 'handL', gx, gy, gz); rb.bone('string', 'bow', gx, gy + 0.15, gz);
    const bay = def.color, skin = def.accent, black = 0x17120f, hairC = 0x1d1512;
    const coatFn = organic({ dark: 0.55, light: 1.1, mottle: 0.1, freq: 2.5, low: black, y0: Hs * 0.1, y1: Hs * 0.42 });
    const skinFn = organic({ dark: 0.6, light: 1.08, mottle: 0.06, freq: 5 });
    quadBody(rb, Q, { slot: 'coat', col: bay, colFn: coatFn, seg: 14, neck: false });
    horseHooves(rb, Q, 'horn', black, 0x0e0c0b);
    rb.sym(() => {
      rb.ball('coat', [Q.j.fS[0] * 0.9, Q.chestY + Hs * 0.02, Q.L * 0.42], [Hs * 0.1, Hs * 0.2, Hs * 0.16], 'chestB', { col: bay, colFn: coatFn, seg: 9, rings: 6 });
      rb.ball('coat', [Q.j.hH[0] * 0.85, Q.hipY - Hs * 0.03, -Q.L * 0.47], [Hs * 0.12, Hs * 0.22, Hs * 0.2], ['hipsB', 'h0L', 0.3], { col: bay, colFn: coatFn, seg: 9, rings: 6 });
    });
    horseTail(rb, Q, 'hair', hairC, 0x3a2a20, 9);
    // human torso rising from the withers; coat blends into skin at the waist
    rb.tube('skin', [
      R(0, nb[1] - 0.22, nb[2] - 0.07, 0.24, 0.26, 'chestB', bay), R(0, nb[1] - 0.04, nb[2] - 0.01, 0.19, 0.16, 'nk0', mix(bay, skin, 0.5)), R(0, nb[1] + 0.1, nb[2] + 0.01, 0.165, 0.12, 'nk0', skin),
      R(0, nb[1] + 0.26, nb[2] + 0.035, 0.2, 0.135, 'nk1'), R(0, nb[1] + 0.42, nb[2] + 0.045, 0.235, 0.15, 'nk1'), R(0, nb[1] + 0.51, nb[2] + 0.045, 0.215, 0.12, 'nk2'),
      R(0, nb[1] + 0.585, nb[2] + 0.05, 0.085, 0.08, 'nk2'), R(0, hp[1] + 0.03, hp[2] + 0.005, 0.066, 0.066, 'head'),
    ], { col: skin, colFn: skinFn, seg: 12, sub: 3, up: [0, 0, 1], shape: torsoShape, capA: 'none', capB: 'flat' });
    rb.sym(() => rb.ball('skin', [0.095, nb[1] + 0.4, nb[2] + 0.125], [0.11, 0.08, 0.04], 'nk1', { col: skin, colFn: skinFn, seg: 8, rings: 5, rot: [0.1, 0.25, 0] }));
    const G = bipedRings(AP, { armR: 0.032, elbowR: 0.024, foreR: 0.028, wristR: 0.019 });
    G.arm[0].bone = ['nk1', 'uarmL', 0.55];
    rb.sym(() => {
      rb.tube('skin', G.arm, { col: skin, colFn: skinFn, seg: 9, sub: 3, up: [0, 0, 1], capA: 'round', capB: 'flat' });
      bipedHand(rb, AP, G.B, { slot: 'skin', col: skin, colFn: skinFn, fingers: 4 });
      rb.tube('leather', [R(lerp(AP.elbowX, AP.wristX, 0.5), lerp(AP.elbowY, AP.wristY, 0.5), az + 0.005, 0.047, null, 'farmL'), R(AP.wristX, AP.wristY + 0.03, az + 0.008, 0.037, null, 'farmL')], { col: 0x3a2618, seg: 8, sub: 1, straight: true, capA: 'flat', capB: 'flat' });
    });
    rb.at(hp, [0, 0, 0], () => humanHead(rb, { head: 'head', jaw: 'jaw', slot: 'skin', col: skin, colFn: skinFn, r: 0.118, brow: 0.8, nose: 1.1, gaunt: 0.3,
      eye: { slot: 'eye', col: 0x100c0a, r: 0.085 }, hair: { slot: 'hair', col: hairC, tip: 0x3a2a20, long: 0.42, bone: 'nk2', n: 9 }, beard: { slot: 'hair', col: hairC, len: 0.13 } }));
    // baldric, quiver with fletched arrows, belt of hide where man meets horse
    rb.torus('leather', 0.21, 0.035, 'nk0', { at: [0, nb[1] - 0.03, nb[2] - 0.01], seg: 14, tseg: 5, squash: [1, 0.85], col: 0x4a3020 });
    rb.tube('leather', [R(0.2, nb[1] + 0.5, nb[2] + 0.02, 0.03, 0.012, 'nk1'), R(0.02, nb[1] + 0.3, nb[2] + 0.165, 0.03, 0.012, 'nk1'), R(-0.17, nb[1] + 0.08, nb[2] + 0.1, 0.03, 0.012, 'nk0'), R(-0.14, nb[1] + 0.2, nb[2] - 0.13, 0.03, 0.012, 'nk1'), R(0.12, nb[1] + 0.48, nb[2] - 0.11, 0.03, 0.012, 'nk1')], { col: 0x4a3020, seg: 5, sub: 3 });
    rb.at([-0.1, nb[1] + 0.32, nb[2] - 0.2], [-0.25, 0, 0.35], () => {
      rb.lathe('leather', [[0.045, -0.28], [0.06, -0.2], [0.062, 0.2], [0.07, 0.22]], 'nk1', { seg: 8, col: 0x5a3a26, capB: 'none' });
      for (let i = 0; i < 5; i++) {
        const a = i * 1.3, x = Math.cos(a) * 0.028, z = Math.sin(a) * 0.028;
        rb.tube('wood', [R(x, 0.1, z, 0.006, null, 'nk1'), R(x * 1.5, 0.42 + i * 0.012, z * 1.5, 0.006, null, 'nk1')], { col: 0x8a6a45, seg: 4, sub: 1, straight: true, fixed: true });
        for (let k = 0; k < 3; k++) rb.vane('hair', [x * 1.45, 0.3 + i * 0.012, z * 1.45], [0, 1, 0], 0.12, 0.05, [Math.cos(a + k * 2.09), 0, Math.sin(a + k * 2.09)], 'nk1', { col: 0xd8d2c4, tip: 0x8a2a1a, pointed: 0 });
      }
    });
    // recurve bow: carried low and level; the arm swings it upright to shoot
    rb.tube('wood', [R(gx, gy + 0.2, gz - 0.6, 0.008, 0.012, 'bow', 0xcfc3a4), R(gx, gy + 0.1, gz - 0.52, 0.012, 0.018, 'bow', 0x6a4a2c), R(gx, gy - 0.02, gz - 0.28, 0.016, 0.024, 'bow', 0x4a3220), R(gx, gy - 0.04, gz, 0.02, 0.024, 'bow', 0x2a1c12),
      R(gx, gy - 0.02, gz + 0.28, 0.016, 0.024, 'bow', 0x4a3220), R(gx, gy + 0.1, gz + 0.52, 0.012, 0.018, 'bow', 0x6a4a2c), R(gx, gy + 0.2, gz + 0.6, 0.008, 0.012, 'bow', 0xcfc3a4)], { seg: 6, sub: 3, up: [0, 1, 0] });
    for (const s of [-1, 1]) rb.tube('horn', [R(gx, gy + 0.19, gz + s * 0.585, 0.0035, null, 'bow'), R(gx, gy + 0.15, gz, 0.0035, null, 'string')], { col: 0xd8d0b8, seg: 4, sub: 1, straight: true, fixed: true });
    rb.tube('wood', [R(gx, gy + 0.16, gz, 0.0065, null, 'string'), R(gx, gy - 0.62, gz, 0.0065, null, 'string')], { col: 0x9a7a52, seg: 4, sub: 1, straight: true, fixed: true });
    rb.tube('bronze', [R(gx, gy - 0.62, gz, 0.016, 0.005, 'string'), R(gx, gy - 0.72, gz, 0.001, null, 'string')], { col: 0xc9953f, seg: 4, sub: 1, straight: true, fixed: true, capB: 'point' });
    for (let k = 0; k < 3; k++) rb.vane('hair', [gx, gy + 0.14, gz], [0, -1, 0], 0.1, 0.04, [Math.cos(k * 2.09), 0, Math.sin(k * 2.09)], 'string', { col: 0xd8d2c4, tip: 0x8a2a1a });
    return { Q, anchor: 'head', anchorOff: [0, 0.1, 0.12], ringR: Hs * 0.8, stride: [Hs * 1.25, Hs * 2.4], dieTime: 2.8, headH: def.height * 0.95, slope: Q.L * 0.5, blend: 5 };
  },

  animate(rig, A) {
    const b = rig.b, w = A.w, t = A.t, live = 1 - w.die;
    quadAnimate(rig, A, Q, { gallop: true, tailAmp: 0.1, tailSpeed: 1.6, tailAxis: 'z', sleepNeck: 0.25 });
    const nk = chainOf(rig, 'nk', 3), loc = sat(w.walk + w.run);
    // the rider-torso stays upright over the moving horse and breathes on its own
    const br = Math.sin(t * 1.4);
    nk[0].rotation.x += 0.05 * w.run - b.body.rotation.x * 0.8; nk[1].rotation.x -= 0.02 * br * live;
    b.uarmL.rotation.z += 0.1; b.uarmR.rotation.z -= 0.1; b.farmL.rotation.x -= 0.2; b.farmR.rotation.x -= 0.25;
    const sw = Math.sin(A.cyc * Math.PI * 2) * loc;
    b.uarmR.rotation.x += 0.3 * sw; b.uarmL.rotation.x -= 0.12 * sw; b.farmR.rotation.x -= 0.5 * w.run;
    b.string.scale.setScalar(0.001);
    // draw and loose
    if (w.attack > 0.001) {
      const k = w.attack, p = (A.at % ATTACK_T) / ATTACK_T;
      const raise = ss(0.0, 0.22, p) * (1 - ss(0.84, 1.0, p)), draw = ss(0.2, 0.58, p) * (1 - ss(0.7, 0.72, p)), loosed = win(p, 0.7, 0.73, 0.8, 0.95);
      nk[1].rotation.y -= 0.38 * k * raise; nk[2].rotation.y += 0.3 * k * raise; b.head.rotation.y += 0.25 * k * raise;
      b.uarmL.rotation.x += k * raise * (-1.5 - A.lookPitch * 0.8); b.uarmL.rotation.y += k * raise * 0.3; b.uarmL.rotation.z -= 0.1 * k * raise; b.farmL.rotation.x += 0.15 * k * raise;
      b.uarmR.rotation.x += k * (-1.35 * raise + 0.15 * loosed); b.uarmR.rotation.z -= k * (0.55 * raise + 0.5 * draw);
      b.uarmR.rotation.y -= k * (0.2 * raise + 0.5 * draw);
      b.farmR.rotation.x += k * (-1.1 * raise - 1.15 * draw + 0.9 * loosed); b.fingR.rotation.z += 0.8 * k * draw;
      b.string.position.y += k * draw * 0.42;
      b.string.scale.setScalar(p > 0.12 && p < 0.715 ? 1 : 0.001);
      const legs = quadLegs(rig);
      legs[1].b0.rotation.x -= 0.1 * k * raise; legs[0].b0.rotation.x += 0.06 * k * raise;
    }
    if (w.roar > 0.001 || w.cast > 0.001) { // bow thrust overhead, a rearing cry
      const k = w.roar + w.cast, legs = quadLegs(rig);
      b.body.rotation.x -= 0.4 * k; b.body.position.y += 0.1 * Q.Hs * k; nk[0].rotation.x += 0.3 * k;
      b.uarmL.rotation.x -= 2.6 * k; b.uarmL.rotation.z += 0.2 * k; b.jaw.rotation.x += 0.4 * k;
      legs[1].b0.rotation.x -= 0.6 * k; legs[1].b2.rotation.x += 1.2 * k; legs[3].b0.rotation.x -= 0.4 * k; legs[3].b2.rotation.x += 0.9 * k;
      legs[0].b0.rotation.x += 0.4 * k; legs[2].b0.rotation.x += 0.4 * k;
    }
    if (w.sleep > 0.001) { nk[1].rotation.x += 0.25 * w.sleep; b.head.rotation.x += 0.4 * w.sleep; b.uarmL.rotation.x -= 0.3 * w.sleep; }
    if (w.die > 0.001) { nk[0].rotation.x += 0.5 * A.die * w.die; b.uarmL.rotation.z += 0.8 * A.die * w.die; b.uarmR.rotation.z -= 0.6 * A.die * w.die; }
  },
};
