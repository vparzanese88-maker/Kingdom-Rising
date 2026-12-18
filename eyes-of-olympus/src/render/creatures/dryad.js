// DRYAD — a spirit of the grove: a tall, slender woman of living wood. Smooth green-brown bark for skin with
// darker grain, a crown and mane of leaves, antler-twigs, twig fingers, a skirt of leaves and root-like feet,
// and a soft inner light. She drifts rather than walks; her "cast" lifts both arms and calls up green motes.
import { R, prng, lerp } from './builder.js';
import { bipedProps, bipedSkeleton, bipedBody, bipedAnimate, organic, mix, humanHead, sides } from './humanoid.js';
import { plume } from './beast.js';
import { sat, wob } from './anim.js';
import * as THREE from 'three';

let P = null;
const _v = new THREE.Vector3();

export default {
  materials: {
    bark: { lib: 'bark', rough: 0.75, emissive: 0x3a5a1a, emissiveIntensity: 0.12 }, leaf: { lib: 'leaf', side: 2, rough: 0.6, emissive: 0x5a8a2a, emissiveIntensity: 0.3 },
    glow: { kind: 'glow', boost: 1.4 }, bloom: { lib: 'leaf', side: 2, rough: 0.5, emissive: 0xfff0c0, emissiveIntensity: 0.4 },
  },
  build(rb, def) {
    const H = def.height;
    P = bipedProps(H, { legs: 0.53, shoulderW: 0.105, hipW: 0.05, armU: 0.165, armF: 0.15, hand: 0.085, head: 0.06, neck: 0.055 });
    rb.uvScale = 2;
    bipedSkeleton(rb, P);
    rb.chain('hair', 'head', [0, P.headY + 0.05 * H, -0.05 * H], [0, P.chestY - 0.06 * H, -0.11 * H], 3);
    const green = def.color, wood = mix(def.color, 0x7a5c3c, 0.68), heart = mix(def.color, 0x3a2c1c, 0.75), pale = def.accent, rnd = prng(12);
    const paint = organic({ dark: 0.6, light: 1.1, mottle: 0.1, freq: 5 });
    // bark grain: long vertical streaks, greener and smoother toward the face and hands
    const grain = (c, i) => { const g = Math.abs(Math.sin(i.a * 9 + Math.sin(i.y * 14 / H) * 1.5 + i.x * 30 / H)); c.lerp(heart, sat(0.3 - g) * 2.2 * sat(1.2 - i.y / (H * 0.75))); c.lerp(mix(green, pale, 0.2), sat(i.y / H - 0.55) * 0.6); paint(c, i); };
    bipedBody(rb, P, { chestW: 0.088, chestD: 0.064, ribW: 0.078, ribD: 0.058, waistW: 0.058, waistD: 0.046, pelvisW: 0.086, pelvisD: 0.062, neckR: 0.021, armR: 0.022, elbowR: 0.016, foreR: 0.018, wristR: 0.012,
      thighR: 0.043, kneeR: 0.026, calfR: 0.028, ankleR: 0.016 }, { slot: 'bark', col: wood, colFn: grain, seg: 12, fingers: 4, handScale: 0.8 });
    rb.sym(() => {
      rb.ball('bark', [0.038 * H, P.chestY + 0.032 * H, 0.042 * H], [0.034 * H, 0.032 * H, 0.024 * H], 'chest', { col: wood, colFn: grain, seg: 8, rings: 5 });
      // twig fingertips and roots spreading from the feet
      for (let k = 0; k < 3; k++) rb.tube('bark', [R(P.wristX, P.wristY - P.hand * 0.95, P.armZ + (k - 1) * 0.012 * H, 0.004 * H, null, 'fingL'), R(P.wristX - 0.012 * H, P.wristY - P.hand * 1.4, P.armZ + (k - 1) * 0.02 * H, 0.0008 * H, null, 'fingL')], { col: heart, seg: 4, sub: 1, capB: 'point', fixed: true });
      for (let k = 0; k < 4; k++) { const a = (k - 1.2) * 0.75; rb.tube('bark', [R(P.hipW, 0.03 * H, 0.02 * H, 0.014 * H, null, 'footL'), R(P.hipW + Math.sin(a) * 0.05 * H, 0.012 * H, 0.04 * H + Math.cos(a) * 0.05 * H, 0.009 * H, null, 'toeL'), R(P.hipW + Math.sin(a) * 0.11 * H, 0.002 * H, 0.04 * H + Math.cos(a) * 0.1 * H, 0.001 * H, null, 'toeL')], { col: heart, seg: 5, sub: 2, capB: 'point', fixed: true }); }
      // leaves sprouting along the forearms and shoulders
      for (let k = 0; k < 5; k++) { const t = k / 4; plume(rb, 'leaf', [lerp(P.elbowX, P.wristX, t) + 0.016 * H, lerp(P.elbowY, P.wristY, t), P.armZ - 0.004 * H], [0.7, -0.6, -0.4 + rnd() * 0.4], [1, 0, 0], (0.05 + rnd() * 0.03) * H, 0.026 * H, 'farmL', { col: green, tip: pale, pointed: 1, curl: -0.3 }); }
      for (let k = 0; k < 4; k++) plume(rb, 'leaf', [P.shW + 0.01 * H, P.shY + 0.012 * H, (k - 1.5) * 0.02 * H], [0.8, 0.35, (k - 1.5) * 0.4], [0, 1, 0], 0.075 * H, 0.034 * H, 'uarmL', { col: green, tip: pale, pointed: 1, curl: -0.25 });
      // antler twigs
      const hy = P.headY, r = P.headR * 1.45;
      rb.tube('bark', [R(r * 0.5, hy + r * 1.7, -r * 0.1, r * 0.09, null, 'head'), R(r * 0.95, hy + r * 2.5, -r * 0.25, r * 0.06, null, 'head'), R(r * 1.1, hy + r * 3.3, -r * 0.1, r * 0.01, null, 'head')], { col: heart, seg: 5, sub: 2, capB: 'point' });
      rb.tube('bark', [R(r * 0.9, hy + r * 2.4, -r * 0.25, r * 0.045, null, 'head'), R(r * 1.5, hy + r * 2.8, -r * 0.5, r * 0.008, null, 'head')], { col: heart, seg: 4, sub: 1, capB: 'point' });
      for (let k = 0; k < 3; k++) rb.vane('leaf', [r * (0.95 + k * 0.08), hy + r * (2.5 + k * 0.35), -r * 0.2], [0.6, 0.6, (k - 1) * 0.5], r * 0.7, r * 0.34, [0, 0.3, 1], 'head', { col: green, tip: pale, pointed: 1 });
    });
    // face: serene, smooth, faintly luminous eyes
    const r = P.headR * 1.45;
    rb.at([0, P.headY, 0], [0, 0, 0], () => humanHead(rb, { head: 'head', jaw: 'jaw', slot: 'bark', col: mix(wood, green, 0.45), colFn: paint, r, brow: 0.15, nose: 0.8, gaunt: 0.2, eye: { slot: 'glow', col: [0.9, 1.5, 0.5], r: 0.1 }, lipCol: 0x4a5a2a }));
    // crown and mane of leaves: wreath around the brow, then long leafy tresses down the back on the hair chain
    for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a); plume(rb, 'leaf', [c * r * 0.8, P.headY + r * (1.45 + 0.1 * Math.sin(i * 3)), sn * r * 0.86 - r * 0.08], [c * 0.6, 0.75, sn * 0.6 - 0.2], [c, 0.3, sn], r * (0.8 + rnd() * 0.5), r * 0.42, 'head', { col: mix(green, 0x2a4a1a, rnd() * 0.5), tip: i % 5 === 0 ? 0xd9c24a : pale, pointed: 1, curl: -0.25 }); }
    for (let i = 0; i < 5; i++) rb.ball('bloom', [Math.cos(i * 1.3 + 0.4) * r * 0.82, P.headY + r * 1.5, Math.sin(i * 1.3 + 0.4) * r * 0.86 - r * 0.08], r * 0.11, 'head', { col: 0xfff2d0, seg: 6, rings: 4, fixed: true });
    for (let i = 0; i < 46; i++) {
      const t = rnd(), a = Math.PI * (1.08 + 0.84 * rnd()), c = Math.cos(a), sn = Math.sin(a), y = lerp(P.headY + r * 1.5, P.chestY - 0.07 * H, t), rad = lerp(r * 0.85, 0.085 * H, t);
      plume(rb, 'leaf', [c * rad, y, sn * rad * 0.9 - 0.012 * H - t * 0.03 * H], [c * 0.45, -0.85, sn * 0.5], [c, 0, sn], (0.05 + rnd() * 0.035) * H, 0.03 * H, t < 0.2 ? 'head' : 'hair' + Math.min(2, Math.floor((t - 0.2) / 0.27)), { col: mix(green, 0x2a4a1a, rnd() * 0.6), tip: pale, pointed: 1, curl: -0.2 });
    }
    // skirt: overlapping long leaves from the hips to the knees, a girdle of ivy
    for (let row = 0; row < 3; row++) for (let i = 0; i < 13; i++) {
      const a = (i + row * 0.5) / 13 * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), y = P.pelvisY + 0.035 * H - row * 0.045 * H, rx = (0.088 + row * 0.006) * H, rz = (0.066 + row * 0.006) * H;
      plume(rb, 'leaf', [c * rx, y, sn * rz], [c * 0.3, -1, sn * 0.3], [c, 0, sn], (0.15 + rnd() * 0.05) * H, 0.055 * H, row === 0 ? 'hips' : ['hips', c > 0 ? 'thighL' : 'thighR', 0.55], { col: mix(green, 0x2a4a1a, 0.2 + row * 0.2), tip: row === 2 ? 0x8a7a2a : pale, pointed: 1, curl: -0.12 });
    }
    rb.torus('bark', 0.085 * H, 0.008 * H, 'hips', { at: [0, P.pelvisY + 0.04 * H, 0], seg: 14, tseg: 4, squash: [1, 0.76], col: heart });
    return { anchor: 'head', anchorOff: [0, r, r], ringR: H * 0.4, stride: [H * 0.55, H * 1.1], dieTime: 2.8, linger: 2, fadeTime: 2.5, headH: H * 1.02, blend: 4 };
  },

  animate(rig, A) {
    const b = rig.b, w = A.w, t = A.t, sd = A.seed, H = P.H, live = 1 - w.die, SD = sides(rig);
    // she drifts: a small, slow stride with almost no bob, arms held a little out, everything swaying like a sapling
    bipedAnimate(rig, A, P, { walkSwing: 0.24, runSwing: 0.5, walkKnee: 0.5, runKnee: 1.0, walkArm: 0.12, runArm: 0.4, bob: 0.004, breath: 1.0 });
    const sway = wob(t * 0.5, sd) * live;
    b.spine.rotation.z += 0.035 * sway; b.chest.rotation.z += 0.03 * sway; b.head.rotation.z -= 0.05 * sway; b.hips.position.x += 0.01 * H * sway;
    for (let i = 0; i < 2; i++) { const q = SD[i]; q.uarm.rotation.z += q.s * (0.16 + 0.04 * Math.sin(t * 0.7 + i * 2)) * live; q.farm.rotation.x -= 0.18 * live; q.hand.rotation.z -= q.s * 0.2 * live; }
    A.rootY += (0.012 * Math.sin(t * 1.1 + sd * 4) + 0.012) * H * live * (1 - w.sleep);
    for (let i = 0; i < 3; i++) { const hb = b['hair' + i]; hb.rotation.x += 0.05 * Math.sin(t * 1.3 - i * 0.8) * live + 0.12 * sat(w.walk + w.run * 2); hb.rotation.z += 0.05 * Math.sin(t * 0.9 - i * 0.7 + sd) * live; }
    const cast = w.cast * live, att = w.attack * live;
    if (cast > 0.001 || att > 0.001) { // arms rise, palms up, head tilts back: the grove answers
      const k = Math.max(cast, att * 0.75), pulse = 0.5 + 0.5 * Math.sin(A.at * 2.2);
      for (let i = 0; i < 2; i++) { const q = SD[i]; q.uarm.rotation.z += q.s * (1.25 + 0.15 * pulse) * k; q.uarm.rotation.x -= (0.5 + 0.2 * att) * k; q.farm.rotation.x -= 0.55 * k; q.hand.rotation.z += q.s * 0.5 * k; q.fing.rotation.z += q.s * 0.3 * k; }
      b.spine.rotation.x -= 0.12 * k; b.chest.rotation.x -= 0.1 * k; b.head.rotation.x -= 0.28 * k;
      A.rootY += 0.03 * H * k * pulse;
    }
    if (w.sleep > 0.001) b.head.rotation.z += 0.2 * w.sleep; // curled at the foot of her tree
    if (w.die > 0.001) A.glow = 1 - w.die * A.die;
  },

  fx(rig, A, fx) {
    const b = rig.b, w = A.w, s = A.scale, H = P.H * s;
    // pollen-motes: a few always adrift around her, a rising spiral from both hands during the cast
    let n = A.dt * (2.2 + 55 * w.cast + 18 * w.attack) * (1 - w.die) * (1 - w.sleep * 0.6);
    while (n > 0) {
      if (n < 1 && Math.random() > n) break;
      n -= 1;
      const fromHand = (w.cast > 0.3 || w.attack > 0.3) && Math.random() < 0.8;
      fx.world(fromHand ? (Math.random() < 0.5 ? b.handL : b.handR) : b.chest, _v, (Math.random() - 0.5) * (fromHand ? 0.1 : 0.9), (Math.random() - 0.5) * (fromHand ? 0.1 : 1.2), (Math.random() - 0.5) * (fromHand ? 0.1 : 0.9));
      fx.sparks.emit(_v.x, _v.y, _v.z, (Math.random() - 0.5) * 0.25 * H, (0.1 + Math.random() * 0.35) * H, (Math.random() - 0.5) * 0.25 * H, 1.2 + Math.random() * 1.4, (0.012 + Math.random() * 0.012) * H, 0.55, 1.2, 0.3, -0.05 * H, 0.9);
    }
  },
};
