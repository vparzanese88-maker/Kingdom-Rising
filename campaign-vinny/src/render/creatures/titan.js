// TITAN — a 90 m elder giant: a body of living magma under a cracked crust of black basalt plates, a crown and
// spine of broken basalt columns, burning eyes, a furnace mouth and the snapped chains of its prison still hanging
// from wrists and ankles. Slow, terrible walk; a roar; a boulder hurl; a long collapse.
import * as THREE from 'three';
import { R, prng, lerp, fbm3 } from './builder.js';
import { bipedProps, bipedSkeleton, bipedBody, bipedRings, bipedAnimate, torsoShape, mix } from './humanoid.js';
import { ss, win, easeIn, sat, wob, chainOf } from './anim.js';

let P = null;
const ATTACK_T = 4.6;
const _v = new THREE.Vector3(), _d = new THREE.Vector3();
const RUST = new THREE.Color(0x7a3a1a);

export default {
  // rock: black basalt (a rough, grainy stone, not a mirror); magma: lit, flowing lava under the crust (kind 'lava')
  materials: {
    magma: { kind: 'lava', lib: 'stone_rough', tint: 0x2a221e, rough: 0.8, boost: 1.25, envSpec: 0.3 }, rock: { lib: 'stone_rough', rough: 0.85, metal: 0.0, envSpec: 0.3 }, iron: { lib: 'iron', rough: 0.7, metal: 0.6 },
    flame: { kind: 'flame', side: 2, boost: 1.5 },
  },
  build(rb, def) {
    const H = def.height, D = rb.detail;
    P = bipedProps(H, { legs: 0.47, shoulderW: 0.2, hipW: 0.078, armU: 0.2, armF: 0.18, hand: 0.11, head: 0.07, hunch: 0.045, shoulderY: 0.8, neck: 0.02 });
    rb.uvScale = 0.12;
    bipedSkeleton(rb, P);
    const hz = P.hunch, hy = P.headY, hzz = hz * 1.15;
    const r = 0.085 * H;          // the sculpted head (the skeleton keeps P.headR)
    const link = 0.03 * H;
    for (const S of ['L', 'R']) {
      const sx = S === 'L' ? 1 : -1;
      rb.chain('ch' + S, 'farm' + S, [sx * P.wristX, P.wristY + 0.01 * H, P.armZ], [sx * P.wristX, P.wristY + 0.01 * H - link * 10, P.armZ], 5);
      rb.chain('an' + S, 'shin' + S, [sx * P.hipW * 1.5, P.ankleY + 0.035 * H, -0.02 * H], [sx * P.hipW * 1.5, P.ankleY + 0.035 * H, -0.02 * H - link * 6], 3);
    }
    rb.bone('rock', 'handR', -P.wristX, P.wristY - P.hand * 0.75, P.armZ + 0.03 * H);
    const build = { chestW: 0.15, chestD: 0.105, ribW: 0.128, ribD: 0.098, waistW: 0.1, waistD: 0.082, pelvisW: 0.105, pelvisD: 0.08, neckR: 0.05,
      armR: 0.05, elbowR: 0.038, foreR: 0.06, wristR: 0.034, thighR: 0.07, kneeR: 0.048, calfR: 0.054, ankleR: 0.034, footL: 0.1 };
    // living magma underneath: a dark cooling crust veined with molten channels (the lava shader makes it flow)
    const CRUST = new THREE.Color(0.012, 0.003, 0.001);
    const magmaFn = (c, i) => {
      const n = fbm3(i.x * 0.11, i.y * 0.11, i.z * 0.11, 3), d = Math.abs(fbm3(i.x * 0.08 + 4, i.y * 0.08, i.z * 0.08, 2) - 0.5);
      // (above the shoulder line the magma has cooled to crust: no glowing domes between the plates at neck and shoulders)
      const v = Math.pow(n, 2.2) * 2.6, heat = Math.max(1 - ss(0.008, 0.04, d), ss(0.56, 0.7, n)) * (1 - 0.97 * ss(P.shY - 0.05 * H, P.shY - 0.005 * H, i.y));
      c.setRGB(0.62 + v * 0.75, 0.07 + v * 0.38, 0.0 + v * 0.05).lerp(CRUST, 1 - heat);
    };
    bipedBody(rb, P, build, { slot: 'magma', colFn: magmaFn, noise: 0.006 * H, noiseFreq: 0.09, seg: D >= 0.7 ? (D >= 1 ? 18 : D >= 0.85 ? 14 : 10) / D : 10, hands: false, feet: false, caps: 'round' });   // (18 / 14 / 10 around: it is mostly under the crust)
    // basalt crust: domed, irregular plates (big on chest, back and thighs, small at the joints) whose crack walls burn
    const G = bipedRings(P, build), rock = new THREE.Color(def.color).multiplyScalar(0.3), rockHi = mix(def.color, 0x6a625c, 0.35).multiplyScalar(0.55);
    const hot = new THREE.Color(1.0, 0.3, 0.035), hotTop = new THREE.Color(0.16, 0.03, 0.006);
    const rockFn = (c, i) => {
      const n = fbm3(i.x * 0.12 + 9, i.y * 0.12, i.z * 0.12, 3), g = fbm3(i.x * 0.6, i.y * 0.6, i.z * 0.6, 2);
      c.lerp(rockHi, Math.max(0, i.ny) * 0.55 * n).multiplyScalar((0.62 + n * 0.7) * (0.85 + g * 0.3));
    };
    const edgeFn = (c, i) => { const n = fbm3(i.x * 0.09 + 2, i.y * 0.09, i.z * 0.09, 2); c.multiplyScalar(0.55 + n * 0.9); };
    const joint = (k, w) => (t) => 1.6 - 1.45 * Math.exp(-((t - k) / w) * ((t - k) / w));
    const pl = { col: rock, colFn: rockFn, edgeCol: hot, edgeTopCol: hotTop, edgeColFn: edgeFn, gap: 0.11, lift: 0.02, thick: 0.13, jitter: 0.45, sub: 3,
      grid: D >= 1.45 ? 5 : D >= 1.04 ? 4 : D >= 0.85 ? 3 : 2, smoothTop: true, dome: 0.45, merge: 0.4, gapFn: (n) => 0.05 + 0.11 * n, edgeDark: 0.35, edgeSlot: 'magma', uvJitter: true, uvTile: 0.12 };
    rb.plates('rock', G.torso, { ...pl, nu: 11, cellV: 2, up: [0, 0, 1], shape: torsoShape, skip: 0.02, seed: 11, thick: 0.1, sizeFn: (t) => (t > 0.85 ? 0.5 : 1.7) });
    rb.plates('rock', G.neck, { ...pl, nu: 7, cellV: 2, up: [0, 0, 1], seed: 12, merge: 0 });
    // feet: a broken plinth of plates over the rock feet
    if (D >= 0.6) rb.sym((s) => rb.plates('rock', G.foot, { ...pl, nu: 6, cellV: 1, up: [0, 1, 0], seed: s > 0 ? 41 : 42, merge: 0.3, thick: 0.16, lift: 0.05 }));
    // a trapezius boulder the head sinks into, and rocky pauldrons over the shoulder joints
    rb.sizeSeg = true;
    rb.ball('rock', [0, P.shY + 0.035 * H, hz - 0.035 * H], [0.11 * H, 0.05 * H, 0.065 * H], 'chest', { col: rock, colFn: rockFn, seg: 12, rings: 8, noise: 0.012 * H, noiseFreq: 0.07, rot: [0.35, 0, 0] });
    rb.sym((s) => rb.ball('rock', [P.shW - 0.014 * H, P.shY + 0.02 * H, P.armZ - 0.004 * H], [0.07 * H * (s > 0 ? 1 : 1.1), 0.05 * H, 0.064 * H], ['chest', 'uarmL', 0.6], { col: rock, colFn: rockFn, seg: 11, rings: 7, noise: 0.012 * H, noiseFreq: 0.08, rot: [0, 0, -0.3] }));
    rb.sizeSeg = false;
    rb.sym((s) => {
      rb.plates('rock', G.arm, { ...pl, nu: 7, cellV: 2, up: [0, 0, 1], skip: 0.015, seed: s > 0 ? 21 : 22, sizeFn: joint(0.6, 0.12) });
      rb.plates('rock', G.leg, { ...pl, nu: 8, cellV: 2, up: [0, 0, 1], skip: 0.015, seed: s > 0 ? 31 : 32, thick: 0.11, sizeFn: joint(0.5, 0.1) });
    });
    // fists and feet of solid rock (smooth, noise-carved)
    rb.sizeSeg = true;
    bipedBody(rb, P, build, { slot: 'rock', col: rock, colFn: rockFn, torso: false, neck: false, arms: false, legs: false, fingers: 4, noise: 0.012 * H, noiseFreq: 0.08, seg: 9, handScale: 1.15 });
    rb.sizeSeg = false;
    // basalt columns: crown, shoulders, spine — the broken mountain it tore itself out of (hexagonal prisms: faceted on purpose)
    const rnd = prng(5);
    const column = (x, y, z, dx, dy, dz, len, rad, bone) => {
      const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      rb.tube('rock', [R(x - dx * rad, y - dy * rad, z - dz * rad, rad * 1.1, null, bone), R(x + dx * len * 0.6, y + dy * len * 0.6, z + dz * len * 0.6, rad * 0.95, null, bone), R(x + dx * len, y + dy * len, z + dz * len, rad * (0.35 + rnd() * 0.3), null, bone)],
        { seg: 6, sub: 1, straight: true, fixed: true, facet: true, capA: 'none', capB: 'flat', col: rock, colFn: rockFn });
    };
    for (let i = 0; i < 11; i++) { // crown: a jagged arc from temple to temple, tallest at the back, sunk into the skull and raked back
      const a = (i / 10 - 0.5) * 3.6, back = Math.cos(a), len = (1.0 + rnd() * 1.1 + back * 0.5) * r * 0.82;
      column(Math.sin(a) * 0.68 * r, hy + 1.18 * r - len * 0.3, hzz - back * 0.5 * r - 0.25 * r, Math.sin(a) * 0.45, 1, -back * 0.5 - 0.28, len * 1.3, (0.17 + rnd() * 0.08) * r * 0.85, 'head');
    }
    rb.sym((s) => {
      const big = s > 0 ? 1 : 1.15;   // uneven shoulders
      for (let i = 0; i < 7; i++) column(P.shW * (0.62 + i * 0.075) + (rnd() - 0.5) * 0.01 * H, P.shY + 0.035 * H, P.armZ - 0.035 * H + rnd() * 0.05 * H, 0.25 + i * 0.09, 1, -0.3 + rnd() * 0.3, (0.05 + rnd() * 0.06) * H * big, (0.014 + rnd() * 0.008) * H * big, i < 4 ? 'chest' : 'uarmL');
      for (let i = 0; i < 3; i++) column(P.elbowX + 0.02 * H, P.elbowY + i * 0.02 * H, P.armZ - 0.03 * H, 0.5, 0.2, -1, (0.035 + rnd() * 0.03) * H, 0.012 * H, 'farmL');
      for (let i = 0; i < 3; i++) column(P.hipW * 1.05, P.kneeY + 0.01 * H, 0.04 * H, (i - 1) * 0.4, 0.5, 1, (0.03 + rnd() * 0.02) * H, 0.012 * H, 'shinL');
    });
    for (let i = 0; i < 9; i++) { const t = i / 8; column((rnd() - 0.5) * 0.03 * H, lerp(P.shY + 0.01 * H, P.pelvisY + 0.03 * H, t), lerp(hz * 0.8, 0, t) - 0.085 * H, (rnd() - 0.5) * 0.3, 0.55, -1, (0.085 - t * 0.04 + rnd() * 0.03) * H, (0.02 - t * 0.006) * H, t < 0.6 ? 'chest' : 'spine'); }
    // long broken shards jutting from forearms, calves and back: they break the outline
    const shard = (x, y, z, dx, dy, dz, len, rad, bone) => {
      const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      rb.tube('rock', [R(x - dx * rad, y - dy * rad, z - dz * rad, rad, rad * 0.8, bone), R(x + dx * len * 0.45, y + dy * len * 0.45, z + dz * len * 0.45, rad * 0.75, rad * 0.55, bone), R(x + dx * len, y + dy * len, z + dz * len, rad * 0.08, null, bone)],
        { seg: 7, sub: 2, capA: 'none', capB: 'point', col: rock, colFn: rockFn, noise: rad * 0.12, noiseFreq: 0.3 });
    };
    if (D >= 0.6) rb.sym(() => {   // (the coarse far sculpt skips the small breakers: they are a few pixels there)
      shard(lerp(P.elbowX, P.wristX, 0.4) + 0.025 * H, lerp(P.elbowY, P.wristY, 0.4), P.armZ - 0.02 * H, 0.9, 0.25, -0.5, 0.075 * H, 0.012 * H, 'farmL');
      shard(P.hipW * 1.1, lerp(P.kneeY, P.ankleY, 0.4), -0.04 * H, 0.5, 0.35, -1, 0.06 * H, 0.011 * H, 'shinL');
    });
    if (D >= 0.6) shard(0.035 * H, P.chestY, -0.1 * H + hz * 0.6, 0.35, 0.8, -0.9, 0.1 * H, 0.016 * H, 'chest');
    if (D >= 0.6) shard(-0.05 * H, P.waistY, -0.085 * H, -0.5, 0.6, -1, 0.07 * H, 0.013 * H, 'spine');
    titanHead(rb, { r, hy, hzz, rock, rockFn, magmaFn, D });
    // shackles and broken chains
    const rust = (c, i) => { const n = fbm3(i.x * 0.3, i.y * 0.3, i.z * 0.3, 2); c.lerp(RUST, n * n * 0.9).multiplyScalar(0.6 + n * 0.6); };
    rb.sym(() => {
      rb.torus('iron', build.wristR * H * 1.55, 0.011 * H, 'farmL', { at: [P.wristX, P.wristY + 0.03 * H, P.armZ + 0.005 * H], seg: 12, tseg: 5, col: 0x2a2826, colFn: rust });
      rb.torus('iron', build.ankleR * H * 1.6, 0.011 * H, 'shinL', { at: [P.hipW, P.ankleY + 0.04 * H, 0], seg: 12, tseg: 5, col: 0x2a2826, colFn: rust });
      for (let i = 0; i < 10; i++) rb.torus('iron', link * 0.62, link * 0.17, 'chL' + Math.min(4, Math.floor(i / 2)), { at: [P.wristX, P.wristY + 0.01 * H - (i + 0.5) * link, P.armZ], rot: [0, i % 2 ? Math.PI / 2 : 0, Math.PI / 2], seg: 8, tseg: 4, squash: [1.35, 1], col: 0x2a2826, colFn: rust, arc: i === 9 ? 4.2 : undefined });
      for (let i = 0; i < 6; i++) rb.torus('iron', link * 0.62, link * 0.17, 'anL' + Math.min(2, Math.floor(i / 2)), { at: [P.hipW * 1.5, P.ankleY + 0.035 * H, -0.02 * H - (i + 0.5) * link], rot: [Math.PI / 2, 0, i % 2 ? Math.PI / 2 : 0], seg: 8, tseg: 4, squash: [1, 1.35], col: 0x2a2826, colFn: rust });
    });
    // the boulder it tears from the earth to hurl
    rb.ball('rock', rb.bp('rock'), 0.06 * H, 'rock', { col: mix(def.color, 0x6a625a, 0.5).multiplyScalar(0.6), colFn: rockFn, seg: 12, rings: 8, noise: 0.018 * H, noiseFreq: 0.06 });
    return { P, anchor: 'head', anchorOff: [0, 0.05 * r, 1.0 * r], ringR: H * 0.42, stride: [H * 0.78, H * 1.15], dieTime: 11, linger: 6, fadeTime: 5, headH: H * 0.9, blend: 2.2, turnRate: 3 };
  },

  animate(rig, A) {
    const b = rig.b, w = A.w, t = A.t, H = P.H;
    bipedAnimate(rig, A, P, { heavy: 1, bob: 0.018, walkSwing: 0.36, runSwing: 0.55, walkKnee: 0.8, runKnee: 1.1, walkArm: 0.24, runArm: 0.4, breath: 0.55, customDie: true });
    const live = 1 - w.die;
    // brooding hunch; the head searches slowly
    b.spine.rotation.x += 0.07 * live; b.neck.rotation.x += 0.08 * live;
    b.head.rotation.y += 0.2 * wob(t * 0.12, A.seed + 3) * w.idle;
    b.jaw.rotation.x += (0.06 + 0.04 * Math.sin(t * 0.55)) * live;
    b.uarmL.rotation.z += 0.1 * live; b.uarmR.rotation.z -= 0.1 * live;
    b.fingL.rotation.z -= 0.5 * live; b.fingR.rotation.z += 0.5 * live;
    b.rock.scale.setScalar(0.001);
    // hurl: tear a boulder from the ground, wind up, throw
    if (w.attack > 0.001) {
      const k = w.attack, p = (A.at % ATTACK_T) / ATTACK_T;
      const reach = win(p, 0.0, 0.2, 0.27, 0.4), wind = win(p, 0.33, 0.52, 0.6, 0.66), thr = win(p, 0.6, 0.68, 0.76, 0.95);
      b.spine.rotation.x += k * (0.75 * reach - 0.28 * wind + 0.5 * thr); b.chest.rotation.x += k * (0.4 * reach - 0.1 * wind + 0.25 * thr);
      b.hips.position.y -= k * (0.13 * reach + 0.03 * thr) * H;
      b.thighL.rotation.x -= k * (0.75 * reach + 0.5 * thr); b.shinL.rotation.x += k * (1.15 * reach + 0.6 * thr);
      b.thighR.rotation.x -= k * (0.55 * reach - 0.25 * thr); b.shinR.rotation.x += k * (1.15 * reach + 0.2 * thr);
      b.chest.rotation.y += k * (-0.45 * wind + 0.4 * thr);
      b.uarmR.rotation.x += k * (-0.55 * reach - 3.3 * wind - 1.35 * thr); b.farmR.rotation.x += k * (-0.2 * reach - 0.85 * wind - 0.2 * thr);
      b.uarmR.rotation.z -= k * 0.2 * wind;
      b.uarmL.rotation.x += k * (-0.3 * reach - 0.9 * wind + 0.5 * thr); b.uarmL.rotation.z += k * 0.5 * wind;
      b.head.rotation.x += k * (-0.5 * reach - 0.2 * wind); b.jaw.rotation.x += k * 0.45 * (wind + thr);
      b.fingR.rotation.z += k * 0.6 * (reach + wind);
      b.rock.scale.setScalar(Math.max(0.001, k * ss(0.17, 0.25, p) * (1 - ss(0.655, 0.67, p))));
    }
    // cast: both fists to the sky, the fissures blaze
    if (w.cast > 0.001) {
      const k = w.cast, pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
      b.uarmL.rotation.x -= k * 2.5; b.uarmR.rotation.x -= k * 2.5; b.uarmL.rotation.z += k * 0.35; b.uarmR.rotation.z -= k * 0.35;
      b.farmL.rotation.x -= k * (0.5 + 0.2 * pulse); b.farmR.rotation.x -= k * (0.5 + 0.2 * pulse);
      b.spine.rotation.x -= k * 0.22; b.head.rotation.x -= k * 0.35; b.jaw.rotation.x += k * 0.5;
    }
    if (w.roar > 0.001) { b.spine.rotation.x += 0.12 * w.roar * Math.sin(t * 0.9); b.hips.position.y -= 0.02 * H * w.roar; }
    // the long collapse
    if (w.die > 0.001) {
      const d = A.die, wd = sat(w.die * 2);
      const reel = win(d, 0.0, 0.08, 0.16, 0.26), k1 = easeIn(ss(0.16, 0.4, d)) * 0.4 + ss(0.16, 0.4, d) * 0.6, k2 = easeIn(ss(0.56, 0.84, d));
      const kneelY = (P.hipY - P.kneeY) + 0.05 * H, lieY = 0.075 * H;
      const thud = win(d, 0.39, 0.41, 0.42, 0.5) * Math.sin(d * 400) * 0.01 + win(d, 0.83, 0.85, 0.86, 0.95) * Math.sin(d * 400) * 0.012;
      b.hips.position.y -= wd * (k1 * (1 - k2) * (P.pelvisY - kneelY) + k2 * (P.pelvisY - lieY)) + thud * H;
      b.hips.rotation.x += wd * (-0.18 * reel + 0.1 * k1 * (1 - k2) + 1.5 * k2);
      b.spine.rotation.x += wd * (-0.2 * reel + 0.3 * k1 * (1 - k2) + 0.05 * Math.sin(t * 0.8) * k1 * (1 - k2));
      b.neck.rotation.x += wd * (0.45 * k1 - 0.3 * k2); b.head.rotation.x += wd * (-0.4 * reel + 0.3 * k1); b.head.rotation.z += wd * 0.35 * k2;
      b.jaw.rotation.x += wd * (0.6 * reel + 0.35 * k2);
      b.thighL.rotation.x += wd * (-0.12 * k1 * (1 - k2)); b.thighR.rotation.x += wd * (0.1 * k1 * (1 - k2));
      b.shinL.rotation.x += wd * 1.45 * k1 * (1 - k2); b.shinR.rotation.x += wd * 1.6 * k1 * (1 - k2);
      b.footL.rotation.x += wd * 0.9 * k2; b.footR.rotation.x += wd * 0.9 * k2;
      b.uarmL.rotation.x += wd * (-1.6 * reel - 1.9 * k2); b.uarmR.rotation.x += wd * (-1.3 * reel - 2.3 * k2);
      b.uarmL.rotation.z += wd * (0.5 * reel + 0.5 * k2); b.uarmR.rotation.z -= wd * (0.5 * reel + 0.3 * k2);
      b.farmL.rotation.x -= wd * (0.6 * reel + 0.4 * k2); b.farmR.rotation.x -= wd * (0.6 * reel + 0.2 * k2);
      A.glow = 1 - 0.92 * ss(0.3, 1.0, d) * wd;
    }
    // chains: hang toward the ground and trail behind the arm swing (a light spring per instance)
    let st = rig._chain;
    if (!st) st = rig._chain = { lx: 0, lz: 0, rx: 0, rz: 0 };
    const k = 1 - Math.exp(-Math.max(A.dt, 0) * 2.2);
    const tlx = -(b.uarmL.rotation.x + b.farmL.rotation.x + b.spine.rotation.x + b.chest.rotation.x + b.hips.rotation.x), tlz = -b.uarmL.rotation.z;
    const trx = -(b.uarmR.rotation.x + b.farmR.rotation.x + b.spine.rotation.x + b.chest.rotation.x + b.hips.rotation.x), trz = -b.uarmR.rotation.z;
    st.lx += (tlx - st.lx) * k; st.lz += (tlz - st.lz) * k; st.rx += (trx - st.rx) * k; st.rz += (trz - st.rz) * k;
    b.chL0.rotation.x = st.lx; b.chL0.rotation.z = st.lz; b.chR0.rotation.x = st.rx; b.chR0.rotation.z = st.rz;
    const cl = chainOf(rig, 'chL', 5), cr = chainOf(rig, 'chR', 5), al = chainOf(rig, 'anL', 3), ar = chainOf(rig, 'anR', 3);
    for (let i = 1; i < 5; i++) {
      const sw = Math.sin(t * 0.9 - i * 0.6) * 0.05 * live;
      cl[i].rotation.x = (tlx - st.lx) * 0.35 + sw; cr[i].rotation.x = (trx - st.rx) * 0.35 - sw;
      cl[i].rotation.z = sw * 0.6; cr[i].rotation.z = -sw * 0.6;
    }
    // ankle chains drag behind
    for (let i = 0; i < 3; i++) {
      al[i].rotation.x = (i === 0 ? -(b.thighL.rotation.x + b.shinL.rotation.x) * 0.8 : 0) + 0.04 * Math.sin(t * 1.1 - i);
      ar[i].rotation.x = (i === 0 ? -(b.thighR.rotation.x + b.shinR.rotation.x) * 0.8 : 0) + 0.04 * Math.sin(t * 1.3 - i);
    }
  },

  fx(rig, A, fx) {
    const b = rig.b, w = A.w, s = A.scale, sp = fx.sparks, heat = A.glow;
    // embers drift up out of the fissures
    let n = A.dt * 16 * heat * (1 + w.cast * 3 + w.roar * 2);
    const bones = rig._emb || (rig._emb = [b.chest, b.spine, b.uarmL, b.uarmR, b.thighL, b.thighR, b.head, b.farmL, b.farmR]);
    while (n > 0) {
      if (n < 1 && Math.random() > n) break;
      n -= 1;
      const bone = bones[(Math.random() * bones.length) | 0];
      fx.world(bone, _v, (Math.random() - 0.5) * 9, (Math.random() - 0.9) * 10, (Math.random() - 0.5) * 9);
      sp.emit(_v.x, _v.y, _v.z, (Math.random() - 0.5) * 4 * s, (3 + Math.random() * 7) * s, (Math.random() - 0.5) * 4 * s, 2 + Math.random() * 2.5, (1.0 + Math.random() * 1.0) * s, 1.3, 0.42, 0.06, -1.5 * s, 0.3);
    }
    // roar / cast: fire pours from the mouth
    const mouth = (w.roar + w.cast * 0.6) * heat;
    if (mouth > 0.05) {
      fx.world(b.jaw, _v, 0, -0.5, 4); fx.dir(b.head, _d, 0, -0.15, 1);
      const m = Math.ceil(A.dt * 60 * mouth);
      for (let i = 0; i < m; i++) sp.emit(_v.x, _v.y, _v.z, (_d.x * 26 + (Math.random() - 0.5) * 9) * s, (_d.y * 26 + Math.random() * 6) * s, (_d.z * 26 + (Math.random() - 0.5) * 9) * s, 0.9 + Math.random() * 0.9, (1.8 + Math.random() * 1.6) * s, 0.9, 0.3, 0.04, -3 * s, 0.9, 0.6);
    }
  },
};

/**
 * The Titan's head: a smooth, noise-carved basalt skull with a heavy overhanging brow, cheekbones, a broad broken nose,
 * a furnace mouth between an upper lip and a massive jaw (bone 'jaw'), two rows of tapered basalt fangs and burning
 * eyes sunk in shadowed sockets. No boxes and no flat-shaded facets. Head-local frame: origin at the head bone.
 */
function titanHead(rb, o) {
  const { r, hy, hzz, rock, rockFn, magmaFn, D } = o;
  const eyes = [[0.36 * r, hy + 0.7 * r, hzz + 0.84 * r], [-0.36 * r, hy + 0.7 * r, hzz + 0.84 * r]];
  // cracks (dark fbm seams), sockets in shadow, a lighter weathered top
  const faceFn = (c, i) => {
    rockFn(c, i);
    const crack = Math.abs(fbm3(i.x * 0.32 + 7, i.y * 0.32, i.z * 0.32, 2) - 0.5);
    let k = 0.55 + 0.45 * ss(0.015, 0.06, crack);
    for (const e of eyes) { const d = Math.hypot(i.x - e[0], (i.y - e[1]) * 1.2, i.z - e[2]) / r; k *= 0.35 + 0.65 * ss(0.22, 0.5, d); }
    if (i.y < hy + 0.3 * r && i.nz > 0.2) k *= 0.8;   // under the cheeks and the lip: occluded
    c.multiplyScalar(k);
  };
  const S = { col: rock, colFn: faceFn, noise: 0.08 * r, noiseFreq: 0.3 };
  const at = (x, y, z) => [x, hy + y * r, hzz + z * r];
  rb.sizeSeg = false;
  // skull: the crown sunk into it, the face mass on its front
  rb.ball('rock', at(0, 0.8, -0.1), [0.84 * r, 0.82 * r, 0.92 * r], 'head', { ...S, seg: 18, rings: 12 });
  rb.tube('rock', [R(0, hy + 0.98 * r, hzz + 0.2 * r, 0.7 * r, 0.6 * r, 'head'), R(0, hy + 0.55 * r, hzz + 0.38 * r, 0.74 * r, 0.6 * r, 'head'), R(0, hy + 0.2 * r, hzz + 0.42 * r, 0.64 * r, 0.52 * r, 'head'), R(0, hy + 0.02 * r, hzz + 0.4 * r, 0.52 * r, 0.42 * r, 'head')],
    { ...S, seg: 16, sub: 3, up: [0, 0, 1], capA: 'none', capB: 'round' });
  // brow ridge: a heavy ledge across the forehead, overhanging the eyes so they sit in shadow
  const brow = [];
  for (let k = 0; k <= 6; k++) {
    const u = k / 6 - 0.5, x = u * 1.3 * r, bend = 1 - u * u * 4;
    brow.push(R(x, hy + (0.93 - 0.05 * bend + Math.abs(u) * 0.14) * r, hzz + (0.47 + 0.36 * bend) * r, (0.13 + 0.06 * bend) * r, (0.08 + 0.05 * bend) * r, 'head'));
  }
  rb.tube('rock', brow, { ...S, noise: 0.1 * r, seg: 12, sub: 2, up: [0, 1, 0.35] });
  // cheekbones
  rb.sym(() => rb.ball('rock', at(0.46, 0.5, 0.68), [0.26 * r, 0.17 * r, 0.22 * r], 'head', { ...S, seg: 12, rings: 8, rot: [0, 0.35, 0.25] }));
  // nose: a broad bridge from the brow, broken and flattened at the tip
  rb.tube('rock', [R(0, hy + 0.9 * r, hzz + 0.86 * r, 0.12 * r, 0.09 * r, 'head'), R(0, hy + 0.68 * r, hzz + 0.98 * r, 0.15 * r, 0.12 * r, 'head'), R(0, hy + 0.47 * r, hzz + 1.07 * r, 0.21 * r, 0.14 * r, 'head'),
    R(0, hy + 0.35 * r, hzz + 1.05 * r, 0.22 * r, 0.11 * r, 'head'), R(0, hy + 0.29 * r, hzz + 0.93 * r, 0.15 * r, 0.07 * r, 'head')],
    { ...S, seg: 10, sub: 2, up: [0, 0, 1], capA: 'none', capB: 'round' });
  // upper lip over the furnace mouth
  rb.tube('rock', [R(-0.44 * r, hy + 0.16 * r, hzz + 0.7 * r, 0.09 * r, null, 'head'), R(-0.2 * r, hy + 0.13 * r, hzz + 0.88 * r, 0.12 * r, 0.1 * r, 'head'), R(0, hy + 0.15 * r, hzz + 0.94 * r, 0.13 * r, 0.1 * r, 'head'), R(0.2 * r, hy + 0.13 * r, hzz + 0.88 * r, 0.12 * r, 0.1 * r, 'head'), R(0.44 * r, hy + 0.16 * r, hzz + 0.7 * r, 0.09 * r, null, 'head')],
    { ...S, seg: 10, sub: 2, up: [0, 1, 0] });
  // the furnace inside the mouth
  rb.ball('magma', at(0, 0.0, 0.6), [0.46 * r, 0.16 * r, 0.36 * r], 'head', { colFn: magmaFn, col: [1.3, 0.5, 0.06], seg: 12, rings: 6 });
  // jaw: a heavy U of rock on the jaw bone, closing on a squared chin
  rb.tube('rock', [R(0.5 * r, hy + 0.12 * r, hzz + 0.05 * r, 0.16 * r, 0.24 * r, 'jaw'), R(0.46 * r, hy - 0.16 * r, hzz + 0.42 * r, 0.18 * r, 0.24 * r, 'jaw'), R(0.24 * r, hy - 0.3 * r, hzz + 0.78 * r, 0.2 * r, 0.22 * r, 'jaw'),
    R(0, hy - 0.34 * r, hzz + 0.9 * r, 0.22 * r, 0.24 * r, 'jaw'), R(-0.24 * r, hy - 0.3 * r, hzz + 0.78 * r, 0.2 * r, 0.22 * r, 'jaw'), R(-0.46 * r, hy - 0.16 * r, hzz + 0.42 * r, 0.18 * r, 0.24 * r, 'jaw'), R(-0.5 * r, hy + 0.12 * r, hzz + 0.05 * r, 0.16 * r, 0.24 * r, 'jaw')],
    { ...S, seg: 14, sub: 3, up: [0, 1, 0] });
  rb.ball('rock', at(0, -0.2, 0.5), [0.42 * r, 0.16 * r, 0.36 * r], 'jaw', { ...S, seg: 12, rings: 6 });   // floor of the mouth
  // fangs: two irregular rows of tapered basalt teeth
  const rnd = prng(17), fang = (x, y, z, dy, len, rad, bone) => rb.tube('rock', [R(x, y, z, rad, rad * 0.85, bone), R(x + (rnd() - 0.5) * 0.04 * r, y + dy * len * 0.55, z + 0.02 * r, rad * 0.7, rad * 0.6, bone), R(x, y + dy * len, z + 0.01 * r, rad * 0.12, null, bone)],
    { col: rock.clone().multiplyScalar(1.3), colFn: rockFn, seg: 6, sub: 1, capA: 'none', capB: 'point' });
  if (D >= 0.6) for (let i = 0; i < 7; i++) { const u = i / 6 - 0.5, a = u * 2.2; fang(Math.sin(a) * 0.42 * r, hy + 0.1 * r, hzz + (0.52 + Math.cos(a) * 0.36) * r, -1, (0.17 + rnd() * 0.12 + (Math.abs(u) > 0.3 ? 0.08 : 0)) * r, (0.05 + rnd() * 0.02) * r, 'head'); }
  if (D >= 0.6) for (let i = 0; i < 6; i++) { const u = i / 5 - 0.5, a = u * 2.1; fang(Math.sin(a) * 0.38 * r, hy - 0.14 * r, hzz + (0.5 + Math.cos(a) * 0.34) * r, 1, (0.14 + rnd() * 0.1 + (Math.abs(u) > 0.3 ? 0.1 : 0)) * r, (0.05 + rnd() * 0.02) * r, 'jaw'); }
  // burning eyes, recessed under the brow; flames lick up from the sockets
  rb.sym(() => {
    rb.ball('magma', at(0.36, 0.7, 0.8), [0.17 * r, 0.085 * r, 0.09 * r], 'head', { col: [1.8, 0.95, 0.2], seg: 10, rings: 6, rot: [0, 0.25, -0.18] });
    rb.ball('magma', at(0.36, 0.7, 0.84), [0.05 * r, 0.05 * r, 0.05 * r], 'head', { col: [2.0, 1.4, 0.5], seg: 8, rings: 4 });
    for (let i = 0; i < 3; i++) rb.vane('flame', [0.36 * r + (i - 1) * 0.06 * r, hy + 0.76 * r, hzz + 0.8 * r], [0.25 + (i - 1) * 0.2, 0.9, -0.55], (0.4 - Math.abs(i - 1) * 0.12) * r, 0.12 * r, [1, 0, 0.3], 'head', { col: [1.6, 0.7, 0.12], tip: [0.25, 0.02, 0], pointed: 1, curl: -0.2 });
  });
}
