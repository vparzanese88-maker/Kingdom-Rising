// BRONZE COLOSSUS — a 26 m walking statue of a hoplite: riveted, verdigris-streaked bronze plate over a furnace
// that glows through the chest grille, the helm's eye-slot and every joint. Shield and spear; a slow,
// ground-shaking stride. When it dies the fire goes out and it topples like the statue it is.
import { R, lerp } from './builder.js';
import { bipedProps, bipedSkeleton, bipedBody, bipedRings, bipedAnimate, mix, torsoShape, sides } from './humanoid.js';
import { aspis, spear, corinthianHelm } from './gear.js';
import { ss, win, sat, easeIn } from './anim.js';
import * as THREE from 'three';

let P = null;
const ATTACK_T = 3.4, CAST_T = 3.0, _v = new THREE.Vector3();

export default {
  materials: {
    bronze: { lib: 'bronze', rough: 0.45, metal: 0.55 }, dark: { lib: 'iron', rough: 0.7, metal: 0.4 }, furnace: { kind: 'glow', boost: 1.5 },
    crest: { lib: 'bronze', side: 2, rough: 0.5, metal: 0.6 },
  },
  build(rb, def) {
    const H = def.height;
    P = bipedProps(H, { legs: 0.5, shoulderW: 0.15, hipW: 0.06, head: 0.058, armU: 0.175, armF: 0.155 });
    rb.uvScale = 0.16;
    bipedSkeleton(rb, P);
    const brz = mix(def.color, 0xb9823c, 0.4), bright = mix(def.color, 0xf0c070, 0.5), verd = mix(0x4f8f78, def.color, 0.15), sootC = mix(def.color, 0x100c0a, 0.85), hot = [1.7, 0.62, 0.12], hotter = [2.0, 1.0, 0.35];
    // weathered plate: verdigris bleeding down from seams and pooling on upward-facing surfaces, soot near the joints
    const patina = (c, i) => {
      const run = Math.pow(Math.abs(Math.sin(i.x * 2.1 + Math.sin(i.y * 0.33) * 3) * Math.sin(i.z * 2.3 + i.y * 0.21)), 3);
      c.lerp(verd, sat(run * 0.75 + sat(i.ny - 0.35) * 0.6));
      const seam = Math.abs(Math.sin(i.y * 1.9)) < 0.05 ? 0.45 : 1; // horizontal plate joints every ~1.6 m
      c.multiplyScalar(seam * (0.62 + 0.5 * (i.ny * 0.5 + 0.5)));
    };
    const Bo = { chestW: 0.125, chestD: 0.085, ribW: 0.108, ribD: 0.078, waistW: 0.082, waistD: 0.062, pelvisW: 0.095, pelvisD: 0.07, neckR: 0.034, armR: 0.037, elbowR: 0.027, foreR: 0.034, wristR: 0.024, thighR: 0.056, kneeR: 0.036, calfR: 0.043, ankleR: 0.027, footL: 0.1 };
    bipedBody(rb, P, Bo, { slot: 'bronze', col: brz, colFn: patina, seg: 14, fingers: 4, neck: false });
    const G = bipedRings(P, Bo);
    rb.tube('dark', G.neck, { col: sootC, seg: 8, sub: 1, up: [0, 0, 1] });
    // furnace light in every joint: a glowing core seen between the plates
    const joint = (x, y, z, r, bone) => { rb.ball('furnace', [x, y, z], r, bone, { col: hot, seg: 8, rings: 5 }); rb.torus('dark', r * 1.02, r * 0.2, bone, { at: [x, y, z], rot: [0, 0, Math.PI / 2], seg: 10, tseg: 4, col: sootC }); };
    rb.sym(() => {
      joint(P.shW + 0.004 * H, P.shY - 0.012 * H, P.armZ, 0.05 * H, 'uarmL');
      joint(P.elbowX, P.elbowY, P.armZ, 0.034 * H, 'farmL');
      joint(P.hipW, P.kneeY, 0.014 * H, 0.044 * H, 'shinL');
      joint(P.hipW * 1.06, P.hipY - 0.012 * H, 0, 0.062 * H, 'thighL');
      joint(P.wristX, P.wristY + 0.01 * H, P.armZ + 0.005 * H, 0.029 * H, 'handL');
      joint(P.hipW, P.ankleY + 0.012 * H, 0, 0.032 * H, 'footL');
      // pauldron, couter, poleyn and greave plates standing proud of the body
      rb.ball('bronze', [P.shW + 0.012 * H, P.shY + 0.012 * H, P.armZ], [0.062 * H, 0.042 * H, 0.066 * H], ['chest', 'uarmL', 0.6], { col: bright, colFn: patina, seg: 10, rings: 6, shape: (th, v) => (v > 0.6 ? 0.82 : 1) });
      rb.tube('bronze', [R(P.hipW, P.kneeY + 0.04 * H, 0.02 * H, 0.043 * H, 0.046 * H, 'shinL'), R(P.hipW, lerp(P.kneeY, P.ankleY, 0.3), 0, 0.05 * H, 0.054 * H, 'shinL'), R(P.hipW, P.ankleY + 0.04 * H, 0, 0.034 * H, null, 'shinL')], { col: bright, colFn: patina, seg: 10, sub: 2, up: [0, 0, 1], capA: 'none', capB: 'none' });
      rb.tube('bronze', [R(lerp(P.elbowX, P.wristX, 0.15), lerp(P.elbowY, P.wristY, 0.15), P.armZ, 0.04 * H, null, 'farmL'), R(lerp(P.elbowX, P.wristX, 0.55), lerp(P.elbowY, P.wristY, 0.55), P.armZ, 0.04 * H, null, 'farmL'), R(P.wristX, P.wristY + 0.03 * H, P.armZ, 0.03 * H, null, 'farmL')], { col: bright, colFn: patina, seg: 9, sub: 1, up: [0, 0, 1], capA: 'none', capB: 'none' });
      for (let k = 0; k < 6; k++) rb.ball('bronze', [P.hipW + Math.cos(k) * 0.046 * H, P.kneeY + 0.03 * H - 0.004 * H * k, 0.014 * H + Math.sin(k) * 0.046 * H], 0.006 * H, 'shinL', { col: bright, seg: 5, rings: 3, fixed: true }); // rivets
    });
    // cuirass with the furnace grille in the breast
    rb.tube('bronze', G.torso.slice(2, 6).map((q) => R(q.x, q.y, q.z, q.rx * 1.08 + 0.004 * H, q.ry * 1.1 + 0.004 * H, q.bone)), { col: bright, colFn: patina, seg: 16, sub: 3, up: [0, 0, 1], shape: torsoShape, capA: 'none', capB: 'none' });
    const cz = Bo.chestD * H * 1.1 + 0.004 * H;
    rb.box('furnace', [0, P.chestY + 0.012 * H, cz * 0.97], [0.1 * H, 0.085 * H, 0.012 * H], 'chest', { col: hotter });
    for (let k = -3; k <= 3; k++) rb.box('dark', [k * 0.0145 * H, P.chestY + 0.012 * H, cz * 1.03], [0.006 * H, 0.094 * H, 0.012 * H], 'chest', { col: sootC });
    rb.torus('bronze', 0.066 * H, 0.011 * H, 'chest', { at: [0, P.chestY + 0.012 * H, cz * 1.02], rot: [Math.PI / 2, 0, 0], seg: 4, tseg: 4, squash: [1.1, 1], col: bright, colFn: patina, fixed: true });
    // skirt of hinged bronze lames
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, x = Math.cos(a) * 0.1 * H, z = Math.sin(a) * 0.076 * H; rb.vane('crest', [x, P.waistY - 0.025 * H, z], [Math.cos(a) * 0.2, -1, Math.sin(a) * 0.2], 0.13 * H, 0.046 * H, [-Math.sin(a), 0, Math.cos(a)], i % 2 ? 'hips' : ['hips', Math.cos(a) > 0 ? 'thighL' : 'thighR', 0.45], { col: bright, tip: verd, colFn: (c) => { c.multiplyScalar(0.85); } }); }
    rb.torus('bronze', 0.092 * H, 0.014 * H, 'hips', { at: [0, P.waistY - 0.02 * H, 0], seg: 18, tseg: 5, squash: [1, 0.76], col: bright, colFn: patina });
    // helm: furnace light pouring out of the T-slot
    const r = P.headR * 1.55, hp = [0, P.headY, 0];
    rb.ball('furnace', [0, P.headY + r * 0.6, r * 0.05], [r * 0.68, r * 0.8, r * 0.82], 'head', { col: hot, seg: 8, rings: 5 });
    rb.at(hp, [0, 0, 0], () => corinthianHelm(rb, { slot: 'bronze', bone: 'head', r: r * 0.92, col: bright, colFn: patina, slotCol: 0x000000, crest: { slot: 'crest', col: mix(def.color, 0x8a3a20, 0.5), tip: verd, h: r * 1.7 } }));
    rb.sym(() => rb.ball('furnace', [r * 0.32, P.headY + r * 0.66, r * 0.83], [r * 0.14, r * 0.06, r * 0.05], 'head', { col: [2.4, 1.3, 0.4], seg: 6, rings: 3 }));
    // shield and spear
    const fx = lerp(P.elbowX, P.wristX, 0.45) + 0.05 * H, fy = lerp(P.elbowY, P.wristY, 0.45);
    rb.at([fx, fy, P.armZ], [0, 0, -Math.PI / 2], () => aspis(rb, { slot: 'bronze', bone: 'farmL', r: 0.19 * H, col: brz, rimCol: bright, blazon: sootC, blazonSlot: 'dark', colFn: patina }));
    const gx = -(P.wristX + 0.004 * H), gy = P.wristY - P.hand * 0.42, gz = P.armZ + 0.02 * H;
    rb.bone('spear', 'handR', gx, gy, gz);
    rb.at([gx, gy, gz], [0, 0, 0], () => spear(rb, { shaftSlot: 'dark', headSlot: 'bronze', bone: 'spear', up: 0.8 * H, down: gy - 0.02 * H, r: 0.0085 * H, shaftCol: mix(def.color, 0x2a1c12, 0.6), headCol: bright }));
    return { anchor: 'head', anchorOff: [0, r, r], ringR: H * 0.36, stride: [H * 0.62, H * 0.95], dieTime: 6.5, linger: 6, fadeTime: 4, headH: H * 1.08, blend: 2.6, turnRate: 2.2 };
  },

  animate(rig, A) {
    const b = rig.b, w = A.w, t = A.t, H = P.H, live = 1 - w.die, SD = sides(rig);
    bipedAnimate(rig, A, P, { armsFree: true, heavy: 1, walkSwing: 0.36, runSwing: 0.5, walkKnee: 0.62, runKnee: 0.85, bob: 0.016, breath: 0.45, customDie: true });
    const ph = A.cyc * Math.PI * 2, loc = sat(w.walk + w.run), sw = Math.sin(ph) * loc;
    // each footfall jolts the frame; the machine never quite stands still (a slow hydraulic settle)
    const jolt = Math.pow(Math.abs(Math.cos(ph)), 8) * loc;
    b.hips.position.y -= 0.006 * H * jolt; b.chest.rotation.x += 0.015 * jolt; b.head.rotation.x += 0.02 * jolt;
    b.spine.rotation.y += 0.02 * Math.sin(t * 0.21) * w.idle;
    const guard = live;
    b.uarmL.rotation.y -= 1.2 * guard; b.uarmL.rotation.x -= 0.2 * guard; b.farmL.rotation.x -= 1.05 * guard; b.uarmL.rotation.z += 0.1 * guard + 0.03 * sw;
    b.uarmR.rotation.x += -0.1 * guard + 0.12 * sw; b.uarmR.rotation.z -= 0.1; b.farmR.rotation.x -= 0.22 * guard; b.fingR.rotation.z += 0.9; b.fingL.rotation.z -= 0.6; b.spear.rotation.x += 0.32 * guard - 0.12 * sw;
    b.spine.rotation.y += 0.16 * guard; b.neck.rotation.y -= 0.14 * guard;
    let aim = 0, aimTo = 1.5;
    if (w.attack > 0.001) { // a slow, inevitable overarm spear-stab into the ground ahead
      const k = w.attack * live, p = (A.at % ATTACK_T) / ATTACK_T, cock = win(p, 0.0, 0.3, 0.4, 0.5), stab = win(p, 0.4, 0.52, 0.66, 0.95);
      b.uarmR.rotation.x += k * (-2.5 * cock - 1.5 * stab); b.uarmR.rotation.z -= 0.3 * k * cock; b.farmR.rotation.x += k * (-1.3 * cock - 0.1 * stab);
      aim = k * sat((cock + stab) * 1.4); aimTo = 1.5 + 0.75 * stab;
      b.spine.rotation.y += k * (-0.35 * cock + 0.3 * stab); b.spine.rotation.x += k * (-0.08 * cock + 0.32 * stab); b.chest.rotation.x += 0.15 * k * stab;
      b.thighL.rotation.x -= 0.5 * k * stab; b.shinL.rotation.x += 0.55 * k * stab; b.thighR.rotation.x += 0.25 * k * stab; b.hips.position.y -= 0.03 * H * k * stab; b.hips.position.z += 0.04 * H * k * stab;
    }
    if (w.cast > 0.001) { // shield slammed rim-first into the earth
      const k = w.cast * live, p = (A.at % CAST_T) / CAST_T, up = win(p, 0.0, 0.3, 0.38, 0.46), down = win(p, 0.38, 0.48, 0.7, 0.95);
      b.uarmL.rotation.x += k * (-1.7 * up - 0.5 * down); b.farmL.rotation.x += k * (0.5 * up + 0.4 * down);
      b.spine.rotation.x += k * (-0.12 * up + 0.5 * down); b.hips.position.y -= 0.07 * H * k * down;
      for (let i = 0; i < 2; i++) { SD[i].thigh.rotation.x -= 0.55 * k * down; SD[i].shin.rotation.x += 1.0 * k * down; SD[i].foot.rotation.x -= 0.4 * k * down; }
    }
    if (w.roar > 0.001) { // arms spread, furnace roaring (see fx): spear raised to the sky
      const k = w.roar * live;
      b.uarmR.rotation.x -= 2.7 * k; b.uarmR.rotation.z -= 0.25 * k; b.uarmL.rotation.z += 0.5 * k; b.spine.rotation.x -= 0.12 * k; b.head.rotation.x -= 0.2 * k;
      aim = Math.max(aim, k); aimTo = 0.1;
    }
    if (aim > 0.001) { const armX = b.uarmR.rotation.x + b.farmR.rotation.x + b.spine.rotation.x + b.chest.rotation.x; b.spear.rotation.x += aim * (aimTo - armX - b.spear.rotation.x); }
    if (w.sleep > 0.001) { b.head.rotation.x += 0.2 * w.sleep; A.glow = 1 - 0.75 * w.sleep; }
    // die: the fire gutters, joints lock, and the statue goes over on its face
    if (w.die > 0.001) {
      const d = A.die, k = w.die;
      A.glow = 1 - k * ss(0.0, 0.45, d);
      const sway = Math.sin(d * 14) * 0.03 * (1 - ss(0.3, 0.5, d)) * ss(0, 0.15, d);
      const fall = easeIn(ss(0.42, 0.86, d)), settle = Math.sin(ss(0.86, 1, d) * Math.PI) * 0.03;
      A.rootPitch += k * (sway + fall * 1.5 - settle);
      A.rootY += k * fall * P.H * 0.045;
      b.uarmL.rotation.x -= 0.5 * k * fall; b.head.rotation.x += 0.25 * k * ss(0, 0.4, d); b.spear.rotation.x += 0.5 * k * fall;
    }
  },

  fx(rig, A, fx) {
    const b = rig.b, w = A.w, s = A.scale, H = P.H * s, heat = Math.max(0, A.glow) * (1 - w.sleep * 0.7);
    // sparks vent from the chest grille and the helm; a torrent on the roar
    let n = A.dt * (5 + 70 * w.roar + 10 * sat(w.walk + w.run) + 14 * w.attack) * heat;
    while (n > 0) {
      if (n < 1 && Math.random() > n) break;
      n -= 1;
      const head = Math.random() < 0.3;
      fx.world(head ? b.head : b.chest, _v, (Math.random() - 0.5) * 2.2, head ? 1.6 : 0.4 + Math.random() * 1.2, head ? 1.4 : 2.6);
      fx.sparks.emit(_v.x, _v.y, _v.z, (Math.random() - 0.5) * 0.08 * H, (0.05 + Math.random() * 0.14 + 0.15 * w.roar) * H, (0.04 + Math.random() * 0.1) * H * 0.6, 1.0 + Math.random() * 1.6, (0.012 + Math.random() * 0.014) * H, 1.5, 0.55, 0.1, -0.02 * H, 0.5);
    }
  },
};
