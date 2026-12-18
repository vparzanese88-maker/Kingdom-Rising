// SHADE — a dead mortal called back without its heart: a translucent, pale-blue figure with hollow eyes and a
// slack jaw, wrapped in the tatters of a burial shroud; below the waist it frays into drifting mist.
// It glides, arms half-raised, and fades to nothing when dispelled.
import { R, prng, lerp } from './builder.js';
import { bipedProps, bipedSkeleton, bipedRings, bipedHand, bipedAnimate, mix, humanHead, sides, torsoShape } from './humanoid.js';
import { sat, wob, wave, chainOf } from './anim.js';
import * as THREE from 'three';

let P = null;
const MN = 4, ATTACK_T = 1.4, _v = new THREE.Vector3();

export default {
  materials: {
    ghost: { kind: 'ghost', opacity: 0.62, emissive: 0x7088ff, emissiveIntensity: 0.55 }, shroud: { kind: 'ghost', side: 2, opacity: 0.5, emissive: 0x6a80f0, emissiveIntensity: 0.4 },
    eye: { kind: 'glow', boost: 1.3 }, hollow: { kind: 'mist', opacity: 0.85 },
  },
  build(rb, def) {
    const H = def.height;
    P = bipedProps(H, { legs: 0.5, shoulderW: 0.115, hipW: 0.05, head: 0.062, hunch: 0.02 });
    rb.uvScale = 2;
    bipedSkeleton(rb, P);
    rb.chain('mist', 'hips', [0, P.pelvisY - 0.04 * H, 0], [0, 0.04 * H, -0.1 * H], MN);
    const pale = mix(def.color, def.accent, 0.55), blue = mix(def.color, 0x2a3060, 0.3), rnd = prng(21);
    const Bo = { chestW: 0.098, chestD: 0.064, ribW: 0.082, ribD: 0.058, waistW: 0.064, waistD: 0.05, armR: 0.024, foreR: 0.02, elbowR: 0.017, wristR: 0.013 };
    const G = bipedRings(P, Bo);
    // lit from within and thinning toward every edge: alpha falls with height below the ribs
    const fade = (c, i) => { c.multiplyScalar(0.7 + 0.5 * (i.ny * 0.5 + 0.5)); return sat((i.y - P.hipY * 0.72) / (H * 0.22)); };
    const torso = G.torso.slice(1).map((q) => R(q.x, q.y, q.z, q.rx, q.ry, q.bone));
    torso.unshift(R(0, P.hipY - 0.1 * H, -0.02 * H, 0.05 * H, 0.04 * H, 'mist0'));
    rb.tube('ghost', torso, { col: pale, colFn: fade, seg: 10, sub: 3, up: [0, 0, 1], shape: torsoShape, capA: 'none', capB: 'flat' });
    rb.tube('ghost', G.neck, { col: pale, colFn: fade, seg: 7, sub: 1, up: [0, 0, 1], capA: 'flat', capB: 'flat' });
    rb.sym(() => { rb.tube('ghost', G.arm, { col: pale, colFn: fade, seg: 8, sub: 3, up: [0, 0, 1], capA: 'round', capB: 'flat' }); bipedHand(rb, P, G.B, { slot: 'ghost', col: pale, colFn: fade, fingers: 4, handScale: 0.85 }); });
    // ribs showing faintly through the chest
    for (let k = 0; k < 4; k++) rb.sym(() => rb.tube('ghost', [R(0.012 * H, P.chestY + (0.03 - k * 0.026) * H, 0.07 * H, 0.004 * H, null, 'chest'), R(0.06 * H, P.chestY + (0.02 - k * 0.028) * H, 0.058 * H, 0.005 * H, null, 'chest'), R(0.09 * H, P.chestY + (0.03 - k * 0.026) * H, 0.012 * H, 0.004 * H, null, 'chest')], { col: mix(pale, 0xffffff, 0.5), seg: 4, sub: 2, fixed: true }));
    // skull-like head: hollow sockets, each with a cold pin-point of light
    const r = P.headR * 1.45, hp = [0, P.headY, P.hunch * 1.15];
    rb.at(hp, [0.12, 0, 0], () => {
      humanHead(rb, { head: 'head', jaw: 'jaw', slot: 'ghost', col: pale, colFn: (c, i) => { c.multiplyScalar(0.7 + 0.5 * (i.ny * 0.5 + 0.5)); }, r, brow: 0.7, nose: 0.5, gaunt: 1, ears: false, eye: null, lipCol: 0x1a1c30 });
      rb.sym(() => {
        rb.ball('hollow', [r * 0.33, r * 0.66, r * 0.78], [r * 0.19, r * 0.17, r * 0.12], 'head', { col: 0x04050c, seg: 7, rings: 4 });
        rb.ball('eye', [r * 0.33, r * 0.66, r * 0.82], r * 0.045, 'head', { col: [0.9, 1.2, 2.2], seg: 5, rings: 3 });
      });
      rb.ball('hollow', [0, r * 0.02, r * 0.74], [r * 0.2, r * 0.17, r * 0.1], 'jaw', { col: 0x04050c, seg: 7, rings: 4 }); // the open mouth
    });
    // shroud: hood and long tatters from the shoulders, fraying to nothing
    const strip = (x0, y0, z0, x1, y1, z1, wd, bones, a0) => {
      const st = [], dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, sx = Math.abs(dx) < 1e-4 && Math.abs(dz) < 1e-4 ? 1 : -dz / l, sz = Math.abs(dx) < 1e-4 && Math.abs(dz) < 1e-4 ? 0 : dx / l;
      for (let k = 0; k <= 4; k++) { const t = k / 4, ww = wd * (1 - t * 0.6) * 0.5, x = lerp(x0, x1, t) + Math.sin(t * 5 + x0 * 40) * wd * 0.2, y = lerp(y0, y1, t), z = lerp(z0, z1, t); st.push({ l: [x + sx * ww, y, z + sz * ww], r: [x - sx * ww, y, z - sz * ww], bone: bones[Math.min(bones.length - 1, Math.floor(t * bones.length))], col: mix(pale, blue, t), a: a0 * (1 - t) * (1 - t * 0.3) }); }
      rb.ribbon('shroud', st, {});
    };
    for (let i = 0; i < 16; i++) { // hanging tatters around the torso, following the mist chain
      const a = i / 16 * Math.PI * 2 + rnd() * 0.2, c = Math.cos(a), sn = Math.sin(a), top = P.waistY + rnd() * 0.12 * H, len = (0.45 + rnd() * 0.25) * H;
      strip(c * 0.075 * H, top, sn * 0.06 * H, c * (0.1 + rnd() * 0.07) * H, top - len, sn * 0.1 * H - 0.1 * H, (0.07 + rnd() * 0.04) * H, ['spine', 'hips', 'mist0', 'mist1', 'mist2', 'mist3'], 0.75);
    }
    rb.sym(() => { for (let k = 0; k < 3; k++) strip(lerp(P.shW, P.elbowX, k / 2.5), lerp(P.shY, P.elbowY, k / 2.5) - 0.01 * H, P.armZ - 0.01 * H, lerp(P.shW, P.elbowX, k / 2.5) + 0.02 * H, lerp(P.shY, P.elbowY, k / 2.5) - (0.22 + k * 0.05) * H, P.armZ - 0.05 * H, 0.06 * H, [k < 2 ? 'uarmL' : 'farmL'], 0.6); });
    for (let i = 0; i < 9; i++) { const a = Math.PI * (1.0 + i / 8), c = Math.cos(a), sn = Math.sin(a); strip(c * r * 0.86, P.headY + r * 1.55, sn * r * 0.9 - r * 0.1, c * r * 1.15, P.headY - r * (0.6 + rnd() * 0.8), sn * r * 1.2 - r * 0.25, r * 0.75, ['head', 'neck', 'chest'], 0.8); } // hood / hair
    // mist column where the legs should be
    const mr = [];
    for (let k = 0; k <= MN; k++) { const t = k / MN; mr.push(R(Math.sin(t * 4) * 0.015 * H, lerp(P.pelvisY - 0.04 * H, 0.04 * H, t), -0.1 * H * t, lerp(0.07, 0.16, t) * H, lerp(0.055, 0.12, t) * H, 'mist' + Math.min(MN - 1, k), mix(pale, blue, t), 0.4 * (1 - t) * (1 - t))); }
    rb.tube('shroud', mr, { seg: 9, sub: 3, up: [0, 0, 1], capA: 'none', capB: 'none', noise: 0.012 * H, noiseFreq: 5 });
    return { anchor: 'head', anchorOff: [0, r, r], ringR: H * 0.4, stride: [H * 0.6, H * 1.1], dieTime: 2.4, linger: 0.2, fadeTime: 1.6, headH: H * 1.02, blend: 4, noShadow: true };
  },

  animate(rig, A) {
    const b = rig.b, w = A.w, t = A.t, sd = A.seed, H = P.H, live = 1 - w.die, SD = sides(rig);
    bipedAnimate(rig, A, P, { armsFree: true, bob: 0.001, breath: 0.6, customDie: true });
    // it hangs in the air, bobbing slowly, leaning into its movement; the head lolls
    const loc = sat(w.walk + w.run), hover = Math.sin(t * 0.9 + sd * 6);
    A.rootY += (0.06 + 0.025 * hover) * H * (1 - w.sleep * 0.8);
    b.hips.rotation.x += 0.16 * loc + 0.3 * w.run; b.spine.rotation.x += 0.08 + 0.05 * loc; b.head.rotation.z += 0.16 * wob(t * 0.4, sd) * live; b.head.rotation.x += 0.12;
    b.jaw.rotation.x += 0.35 + 0.12 * Math.sin(t * 0.7 + sd);
    // arms drift half-raised, reaching
    for (let i = 0; i < 2; i++) { const q = SD[i], o = i * 2.1 + sd * 5; q.uarm.rotation.x -= 0.5 + 0.12 * Math.sin(t * 0.6 + o) + 0.25 * loc; q.uarm.rotation.z += q.s * (0.14 + 0.06 * Math.sin(t * 0.45 + o)); q.farm.rotation.x -= 0.5 + 0.15 * Math.sin(t * 0.52 + o + 1); q.hand.rotation.x += 0.3; q.fing.rotation.z -= q.s * (0.3 + 0.2 * Math.sin(t * 0.8 + o)); }
    // the mist tail streams behind and writhes
    const mist = chainOf(rig, 'mist', MN);
    wave(mist, t, 0.1, 1.4, 0.9, 'x', 1.2, 0.1 * loc + 0.14 * w.run); wave(mist, t + sd * 3, 0.1, 1.0, 0.8, 'z', 1.2);
    if (w.attack > 0.001) { // a cold, clutching lunge
      const k = w.attack * live, p = (A.at % ATTACK_T) / ATTACK_T, lunge = Math.sin(Math.min(1, p * 1.6) * Math.PI);
      for (let i = 0; i < 2; i++) { const q = SD[i]; q.uarm.rotation.x -= 0.9 * k * lunge; q.farm.rotation.x += 0.35 * k * lunge; q.fing.rotation.z -= q.s * 0.5 * k * lunge; }
      b.spine.rotation.x += 0.3 * k * lunge; b.hips.position.z += 0.12 * H * k * lunge; b.jaw.rotation.x += 0.3 * k * lunge;
    }
    const wail = sat(w.roar + w.cast);
    if (wail > 0.001) { b.head.rotation.x -= 0.5 * wail; b.jaw.rotation.x += 0.5 * wail; b.spine.rotation.x -= 0.2 * wail; for (let i = 0; i < 2; i++) { SD[i].uarm.rotation.z += SD[i].s * 0.7 * wail; SD[i].uarm.rotation.x += 0.3 * wail; } A.rootY += 0.08 * H * wail; }
    // dispelled: it stretches upward and thins out like smoke
    if (w.die > 0.001) { const d = A.die * w.die; b.spine.scale.y = 1 + 0.6 * d; b.hips.scale.x = 1 - 0.4 * d; b.hips.scale.z = 1 - 0.4 * d; A.rootY += 0.5 * H * d * d; b.head.rotation.x -= 0.5 * d; A.glow = 1 - d; }
  },

  fx(rig, A, fx) {
    // cold motes shed from the mist
    const s = A.scale, H = P.H * s;
    let n = A.dt * (2.5 + 22 * A.w.die) * (1 - A.w.sleep * 0.5);
    while (n > 0) {
      if (n < 1 && Math.random() > n) break;
      n -= 1;
      fx.world(rig.b.mist1, _v, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.4);
      fx.sparks.emit(_v.x, _v.y, _v.z, (Math.random() - 0.5) * 0.1 * H, (0.02 + Math.random() * 0.1) * H, (Math.random() - 0.5) * 0.1 * H, 1.0 + Math.random() * 1.2, (0.012 + Math.random() * 0.012) * H, 0.35, 0.5, 1.2, -0.02 * H, 0.8);
    }
  },
};
