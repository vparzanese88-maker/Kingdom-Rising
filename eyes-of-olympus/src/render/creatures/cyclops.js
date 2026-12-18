// CYCLOPS — an 11 m one-eyed giant: slab shoulders, a hard round belly, weather-beaten hide the colour of a
// sea cliff, one great staring eye under a single brow, a stitched hide kilt and a tree-trunk club.
// Ponderous walk; tears a boulder from the ground and hurls it; brings the club down two-handed.
import { R, prng, lerp } from './builder.js';
import { bipedProps, bipedSkeleton, bipedBody, bipedAnimate, organic, mix, sides } from './humanoid.js';
import { ss, win, sat } from './anim.js';

let P = null;
const ATTACK_T = 3.2, CAST_T = 2.6;

export default {
  materials: {
    // a giant's hide, not a man's skin: creased and pored like old leather (the smooth 'skin' surface stretched over
    // 11 m read as flat, untextured plaster), its colour carried by the vertex paint below
    skin: { lib: 'leather', rough: 0.85, rim: true, warm: 0x9a3a24 }, hide: { lib: 'leather', side: 2, rough: 0.9 }, fur: { lib: 'fur', rough: 0.85 }, wood: { lib: 'wood', rough: 0.8 },
    rock: { lib: 'stone_rough', rough: 0.95 }, tooth: { lib: 'bone', rough: 0.5 }, eyeW: { lib: 'bone', rough: 0.2 }, iris: { kind: 'glow', boost: 1.1 }, pupil: { lib: 'obsidian', rough: 0.1 },
  },
  build(rb, def) {
    const H = def.height;
    P = bipedProps(H, { legs: 0.44, shoulderW: 0.175, hipW: 0.07, armU: 0.19, armF: 0.17, hand: 0.11, head: 0.07, hunch: 0.035, shoulderY: 0.79, neck: 0.02 });
    rb.uvScale = 0.45;
    bipedSkeleton(rb, P);
    // the catalogue colour is a light cliff-tan; burnt by sun and weather to a warm umber hide (about the albedo of
    // the minotaur's coat) it sits with the other creatures instead of reading as a pale stone statue at noon
    const hz = P.hunch, r = P.headR * 1.25, skin = mix(def.color, 0x5a3a26, 0.8), dark = mix(skin, 0x2a1c14, 0.45), pale = mix(skin, 0xa88a6c, 0.3), rnd = prng(3);
    const paint = organic({ dark: 0.5, light: 1.14, mottle: 0.22, freq: 0.9, belly: pale.getHex(), bellyK: 0.3 });
    const weather = (c, i) => { const k = Math.sin(i.x * 3.1 + Math.sin(i.y * 2.3) * 2) * Math.sin(i.y * 2.7 + i.z * 3.3); c.lerp(dark, sat(k * 1.6 - 0.8) * 0.5); paint(c, i); }; // scars and liver-spots
    bipedBody(rb, P, { chestW: 0.15, chestD: 0.105, ribW: 0.135, ribD: 0.105, waistW: 0.12, waistD: 0.1, pelvisW: 0.115, pelvisD: 0.085, belly: 0.05, neckR: 0.05, armR: 0.05, elbowR: 0.036, foreR: 0.047, wristR: 0.032,
      thighR: 0.07, kneeR: 0.045, calfR: 0.052, ankleR: 0.032, footL: 0.11 }, { slot: 'skin', col: skin, colFn: weather, seg: 14, fingers: 4, neck: false, noise: 0.006 * H, noiseFreq: 1.2 });
    rb.sym(() => rb.ball('skin', [0.065 * H, P.chestY + 0.035 * H, hz * 0.7 + 0.08 * H], [0.075 * H, 0.05 * H, 0.03 * H], 'chest', { col: pale, colFn: weather, seg: 8, rings: 5, rot: [0.2, 0.2, 0] }));
    rb.ball('skin', [0, P.shY + 0.012 * H, hz * 0.6 - 0.02 * H], [0.13 * H, 0.06 * H, 0.08 * H], 'chest', { col: skin, colFn: weather, seg: 12, rings: 6 }); // trapezius slab
    // head: low skull, heavy jaw, one eye
    const veinC = mix(0x8a2a20, 0x000000, 0);
    const hy = P.headY, hzz = hz * 1.15 + 0.012 * H;
    // the socket in the brow's shadow: darker round the eye (baked AO)
    const ex0 = hy + r * 1.02, ez0 = hzz + r * 0.66;
    const faceAO = (c, i) => { weather(c, i); const d = Math.hypot(i.x, (i.y - ex0) * 1.1, (i.z - ez0) * 0.8) / r; const k = sat(1 - d / 0.62); c.multiplyScalar(1 - 0.5 * k * k * (3 - 2 * k)); };
    rb.tube('skin', [R(0, P.shY, hz * 0.9, 0.075 * H, 0.07 * H, 'chest'), R(0, P.neckY + 0.01 * H, hz * 1.1, 0.058 * H, 0.056 * H, 'neck'), R(0, hy + r * 0.3, hzz, r * 0.8, r * 0.82, 'head')], { col: skin, colFn: weather, seg: 10, up: [0, 0, 1], capA: 'flat', capB: 'flat' });
    rb.ball('skin', [0, hy + r * 1.0, hzz - r * 0.05], [r * 0.9, r * 0.86, r * 0.98], 'head', { col: skin, colFn: faceAO, seg: 12, rings: 8 });
    rb.tube('skin', [R(0, hy + r * 0.75, hzz + r * 0.3, r * 0.82, r * 0.7, 'head'), R(0, hy + r * 0.3, hzz + r * 0.42, r * 0.8, r * 0.66, 'head'), R(0, hy - r * 0.12, hzz + r * 0.45, r * 0.74, r * 0.6, ['head', 'jaw', 0.7]), R(0, hy - r * 0.42, hzz + r * 0.52, r * 0.5, r * 0.42, 'jaw')], { col: skin, colFn: faceAO, seg: 12, sub: 3, up: [0, 0, 1], capA: 'none' });
    rb.tube('skin', [R(-r * 0.75, hy + r * 1.22, hzz + r * 0.62, r * 0.16, null, 'head'), R(0, hy + r * 1.42, hzz + r * 0.92, r * 0.27, r * 0.2, 'head'), R(r * 0.75, hy + r * 1.22, hzz + r * 0.62, r * 0.16, null, 'head')], { col: dark, colFn: paint, seg: 9, sub: 3 }); // the one brow
    rb.ball('eyeW', [0, hy + r * 1.02, hzz + r * 0.66], [r * 0.36, r * 0.3, r * 0.3], 'head', { col: 0xd9d2c0, seg: 12, rings: 7, colFn: (c, i) => { c.lerp(veinC, sat(Math.abs(i.x) / (r * 0.36) - 0.55) * 0.5); } });
    rb.ball('iris', [0, hy + r * 1.02, hzz + r * 0.86], [r * 0.17, r * 0.17, r * 0.11], 'head', { col: [1.1, 0.62, 0.12], seg: 10, rings: 5 });
    rb.ball('pupil', [0, hy + r * 1.02, hzz + r * 0.94], [r * 0.075, r * 0.075, r * 0.045], 'head', { col: 0x050404, seg: 7, rings: 4 });
    rb.tube('skin', [R(-r * 0.36, hy + r * 0.78, hzz + r * 0.84, r * 0.07, null, 'head'), R(0, hy + r * 0.7, hzz + r * 0.95, r * 0.09, null, 'head'), R(r * 0.36, hy + r * 0.78, hzz + r * 0.84, r * 0.07, null, 'head')], { col: dark, seg: 5, sub: 2 }); // lower lid
    rb.tube('skin', [R(0, hy + r * 0.72, hzz + r * 0.92, r * 0.14, null, 'head'), R(0, hy + r * 0.44, hzz + r * 1.12, r * 0.2, r * 0.17, 'head'), R(0, hy + r * 0.3, hzz + r * 1.14, r * 0.26, r * 0.16, 'head'), R(0, hy + r * 0.24, hzz + r * 0.95, r * 0.16, null, 'head')], { col: skin, colFn: weather, seg: 7, sub: 2 }); // flat broken nose
    rb.tube('skin', [R(-r * 0.4, hy + r * 0.02, hzz + r * 0.92, r * 0.06, null, ['head', 'jaw', 0.5]), R(0, hy - r * 0.02, hzz + r * 1.04, r * 0.08, null, ['head', 'jaw', 0.5]), R(r * 0.4, hy + r * 0.02, hzz + r * 0.92, r * 0.06, null, ['head', 'jaw', 0.5])], { col: mix(skin, 0x3a1c16, 0.55), seg: 5, sub: 2 });
    rb.sym(() => {
      rb.ball('skin', [r * 0.92, hy + r * 0.8, hzz], [r * 0.1, r * 0.26, r * 0.17], 'head', { col: skin, colFn: weather, seg: 6, rings: 4, rot: [0, 0.3, 0.2] });
      rb.tube('tooth', [R(r * 0.26, hy - r * 0.02, hzz + r * 0.98, r * 0.07, null, 'jaw'), R(r * 0.28, hy + r * 0.2, hzz + r * 1.02, r * 0.02, null, 'jaw')], { col: 0xd9cfae, seg: 5, sub: 1, straight: true, capB: 'point', fixed: true }); // lower tusks
    });
    for (let i = 0; i < 9; i++) rb.ball('skin', [(rnd() - 0.5) * r * 1.2, hy + r * (1.5 + rnd() * 0.3), hzz - r * rnd() * 0.6], r * (0.05 + rnd() * 0.04), 'head', { col: dark, seg: 5, rings: 3, fixed: true });
    // hide kilt (stitched panels), rope belt, fur mantle over one shoulder
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, x = Math.cos(a) * 0.118 * H, z = Math.sin(a) * 0.1 * H + 0.02 * H; rb.vane('hide', [x, P.waistY - 0.035 * H, z], [Math.cos(a) * 0.2, -1, Math.sin(a) * 0.2], (0.2 + rnd() * 0.05) * H, 0.085 * H, [-Math.sin(a), 0, Math.cos(a)], i % 2 ? 'hips' : ['hips', Math.cos(a) > 0 ? 'thighL' : 'thighR', 0.5], { col: mix(0x5a4634, 0x7a6248, rnd()), tip: 0x2a2018 }); }
    rb.torus('hide', 0.118 * H, 0.014 * H, 'hips', { at: [0, P.waistY - 0.03 * H, 0.02 * H], seg: 16, tseg: 5, squash: [1, 0.86], col: 0x3a2c20, colFn: (c, i) => { c.multiplyScalar(0.7 + 0.5 * Math.abs(Math.sin(i.t * 60))); } });
    for (let i = 0; i < 26; i++) { const t = i / 25, a = lerp(-0.4, 2.4, t); rb.tube('fur', [R(Math.cos(a) * 0.14 * H + 0.02 * H, P.shY + Math.sin(a) * 0.035 * H - t * 0.12 * H + 0.03 * H, hz + (i % 2 ? 0.07 : -0.08) * H, 0.022 * H, null, 'chest'), R(Math.cos(a) * 0.15 * H + 0.02 * H, P.shY - t * 0.12 * H - 0.05 * H, hz + (i % 2 ? 0.1 : -0.11) * H, 0.002 * H, null, 'chest')], { col: mix(0x4a3a2a, 0x8a7458, rnd()), seg: 4, sub: 1, capA: 'none', capB: 'point', fixed: true }); }
    // club: a torn-up trunk with root stubs
    const gx = -(P.wristX + 0.004 * H), gy = P.wristY - P.hand * 0.42, gz = P.armZ + 0.03 * H;
    rb.bone('club', 'handR', gx, gy, gz);
    rb.at([gx, gy, gz], [0.25, 0, 0], () => {
      rb.tube('wood', [R(0, 0.07 * H, 0, 0.016 * H, null, 'club'), R(0, -0.05 * H, 0, 0.02 * H, null, 'club'), R(0, -0.2 * H, 0.004 * H, 0.034 * H, null, 'club'), R(0, -0.3 * H, 0, 0.05 * H, 0.046 * H, 'club'), R(0, -0.36 * H, 0, 0.04 * H, null, 'club')], { col: 0x5a4430, seg: 9, sub: 3, noise: 0.006 * H, noiseFreq: 1.5, colFn: (c, i) => { c.multiplyScalar(0.6 + 0.5 * Math.abs(Math.sin(i.a * 7 + Math.sin(i.t * 9) * 2))); } });
      for (let k = 0; k < 6; k++) { const a = k * 1.05; rb.tube('wood', [R(Math.cos(a) * 0.03 * H, -0.3 * H - (k % 3) * 0.018 * H, Math.sin(a) * 0.03 * H, 0.014 * H, null, 'club'), R(Math.cos(a) * 0.075 * H, -0.33 * H - (k % 3) * 0.02 * H, Math.sin(a) * 0.075 * H, 0.003 * H, null, 'club')], { col: 0x4a3626, seg: 5, sub: 1, capB: 'point', fixed: true }); }
    });
    // boulder: hidden in the left palm except during the throw
    const lx = P.wristX + 0.004 * H, ly = P.wristY - P.hand * 0.6;
    rb.bone('rock', 'handL', lx, ly, P.armZ + 0.02 * H);
    rb.ball('rock', [lx, ly - 0.03 * H, P.armZ + 0.02 * H], [0.075 * H, 0.065 * H, 0.07 * H], 'rock', { col: 0x7a7468, seg: 9, rings: 6, noise: 0.02 * H, noiseFreq: 0.5, facet: true, colFn: organic({ dark: 0.5, light: 1.1, mottle: 0.3, freq: 0.8 }) });
    return { anchor: 'head', anchorOff: [0, r, r * 1.2], ringR: H * 0.36, stride: [H * 0.58, H * 0.95], dieTime: 4.2, linger: 4, fadeTime: 3, headH: H, blend: 3.5, turnRate: 3.5 };
  },

  animate(rig, A) {
    const b = rig.b, w = A.w, t = A.t, H = P.H, live = 1 - w.die, SD = sides(rig);
    bipedAnimate(rig, A, P, { heavy: 1, walkSwing: 0.36, runSwing: 0.6, walkKnee: 0.8, runKnee: 1.2, walkArm: 0.24, runArm: 0.5, bob: 0.017, breath: 0.8 });
    // the club rides low, dragging a little behind the stride; belly breath; the eye roams
    b.uarmR.rotation.z -= 0.1; b.farmR.rotation.x -= 0.12; b.fingR.rotation.z += 0.9 * live; b.club.rotation.x += 0.15 * Math.sin(A.cyc * Math.PI * 2 + 1) * sat(w.walk + w.run);
    b.spine.scale.z = 1 + 0.025 * Math.sin(t * 0.8) * live;
    b.head.rotation.z += 0.06 * Math.sin(t * 0.3 + A.seed * 5) * w.idle;
    let rock = 0.001;
    if (w.attack > 0.001) { // stoop, wrench a boulder out of the ground, wind up and hurl it
      const k = w.attack * live, p = (A.at % ATTACK_T) / ATTACK_T;
      const stoop = win(p, 0.0, 0.16, 0.24, 0.36), wind = win(p, 0.28, 0.46, 0.52, 0.6), hurl = win(p, 0.52, 0.62, 0.72, 0.95);
      b.spine.rotation.x += k * (0.75 * stoop - 0.3 * wind + 0.5 * hurl); b.chest.rotation.x += k * (0.4 * stoop - 0.15 * wind + 0.25 * hurl);
      b.spine.rotation.y += k * (0.5 * wind - 0.55 * hurl); b.hips.position.y -= k * H * (0.13 * stoop + 0.02 * hurl);
      for (let i = 0; i < 2; i++) { SD[i].thigh.rotation.x -= k * 0.8 * stoop; SD[i].shin.rotation.x += k * 1.3 * stoop; SD[i].foot.rotation.x -= k * 0.45 * stoop; }
      b.uarmL.rotation.x += k * (-0.9 * stoop - 3.0 * wind - 1.7 * hurl); b.uarmL.rotation.z += k * (0.1 * stoop + 0.35 * wind); b.farmL.rotation.x += k * (-0.5 * stoop - 1.2 * wind + 0.1 * hurl); b.fingL.rotation.z -= k * 0.6 * (stoop + wind);
      b.thighL.rotation.x -= 0.5 * k * hurl; b.shinL.rotation.x += 0.3 * k * hurl; b.head.rotation.x -= 0.3 * k * (wind + hurl * 0.5);
      rock = p > 0.2 && p < 0.6 ? Math.max(0.001, k * ss(0.2, 0.27, p)) : 0.001; // released at the top of the hurl (the sim's projectile takes over)
    }
    if (w.cast > 0.001) { // two-handed overhead club slam
      const k = w.cast * live, p = (A.at % CAST_T) / CAST_T, up = win(p, 0.0, 0.34, 0.42, 0.5), down = win(p, 0.42, 0.52, 0.72, 0.95);
      b.uarmR.rotation.x += k * (-2.9 * up - 1.0 * down); b.farmR.rotation.x += k * (-0.7 * up - 0.3 * down); b.uarmR.rotation.z += 0.3 * k * (up + down);
      b.uarmL.rotation.x += k * (-2.7 * up - 0.9 * down); b.uarmL.rotation.z -= 0.35 * k * (up + down); b.farmL.rotation.x += k * (-0.9 * up - 0.4 * down);
      b.club.rotation.x += k * (0.6 * up - 0.9 * down);
      b.spine.rotation.x += k * (-0.3 * up + 0.65 * down); b.chest.rotation.x += k * (-0.12 * up + 0.3 * down); b.hips.position.y -= k * H * 0.09 * down;
      for (let i = 0; i < 2; i++) { SD[i].thigh.rotation.x -= k * 0.6 * down; SD[i].shin.rotation.x += k * 1.0 * down; SD[i].foot.rotation.x -= k * 0.4 * down; }
    }
    if (w.roar > 0.001) b.club.rotation.x -= 0.6 * w.roar;
    b.rock.scale.setScalar(rock);
  },
};
