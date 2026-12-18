// SPARTOS (earthborn) — a warrior grown from a sown dragon's tooth: lean, clay-and-ochre flesh still crusted with
// soil, a crested Corinthian helm with ember eyes, bronze cuirass and greaves, round shield and spear.
// It claws up out of the ground when born and crumbles back into it when slain.
import { R, prng, lerp } from './builder.js';
import { bipedProps, bipedSkeleton, bipedBody, bipedRings, bipedAnimate, organic, mix, torsoShape } from './humanoid.js';
import { aspis, spear, corinthianHelm } from './gear.js';
import { ss, win, sat, easeOutBack } from './anim.js';
import * as THREE from 'three';

let P = null;
const ATTACK_T = 1.25, RISE_T = 2.4, _v = new THREE.Vector3();

export default {
  materials: {
    earth: { lib: 'soil', rough: 0.95 }, bronze: { lib: 'bronze', rough: 0.5, metal: 0.55 }, crest: { lib: 'fur', side: 2, rough: 0.8 }, wood: { lib: 'wood', rough: 0.7 },
    leather: { lib: 'leather', side: 2 }, eye: { kind: 'glow', boost: 1.5 },
  },
  build(rb, def) {
    const H = def.height;
    P = bipedProps(H, { legs: 0.5, shoulderW: 0.135, hipW: 0.052, head: 0.062 });
    rb.uvScale = 1.6;
    bipedSkeleton(rb, P);
    const clay = mix(def.color, 0x9a6a48, 0.4), umber = mix(def.color, 0x2a1c12, 0.65), brz = mix(def.accent, 0xa87838, 0.5), verd = 0x4a7a62, rnd = prng(5);
    const paint = organic({ dark: 0.5, light: 1.12, mottle: 0.3, freq: 6 });
    // cracked-clay flesh: dark fissures wander over the surface
    const crack = (c, i) => { const k = Math.abs(Math.sin(i.x * 23 + Math.sin(i.y * 17) * 2.2) * Math.sin(i.y * 19 + Math.sin(i.z * 21) * 2)); if (k < 0.07) c.multiplyScalar(0.3); paint(c, i); };
    const Bo = { chestW: 0.108, chestD: 0.072, waistW: 0.066, thighR: 0.043, calfR: 0.031, armR: 0.03 };
    bipedBody(rb, P, Bo, { slot: 'earth', col: clay, colFn: crack, seg: 10, fingers: 4, noise: 0.004 * H, noiseFreq: 14 });
    const verdC = mix(verd, 0x000000, 0), G = bipedRings(P, Bo), tarnish = (c, i) => { c.lerp(verdC, sat(0.35 - (i.ny * 0.5 + 0.5)) * 0.5); c.multiplyScalar(0.72 + 0.4 * (i.ny * 0.5 + 0.5)); };
    // muscled bronze cuirass over the torso, leather strips below it
    rb.tube('bronze', G.torso.slice(2, 6).map((q, k) => R(q.x, q.y + (k === 0 ? -0.015 * H : 0), q.z, q.rx * 1.1 + 0.006 * H, q.ry * 1.13 + 0.006 * H, q.bone)), { col: brz, colFn: tarnish, seg: 12, sub: 3, up: [0, 0, 1], shape: torsoShape, capA: 'none', capB: 'none' });
    rb.sym(() => {
      rb.ball('bronze', [0.045 * H, P.chestY + 0.045 * H, 0.062 * H], [0.045 * H, 0.036 * H, 0.022 * H], 'chest', { col: brz, colFn: tarnish, seg: 8, rings: 5 });
      rb.ball('bronze', [P.shW + 0.004 * H, P.shY + 0.004 * H, 0], [0.045 * H, 0.03 * H, 0.05 * H], 'uarmL', { col: brz, colFn: tarnish, seg: 9, rings: 5 });
      // greaves
      rb.tube('bronze', [R(P.hipW, P.kneeY + 0.02 * H, 0.016 * H, 0.036 * H, null, 'shinL'), R(P.hipW, lerp(P.kneeY, P.ankleY, 0.35), -0.004 * H, 0.04 * H, 0.043 * H, 'shinL'), R(P.hipW, P.ankleY + 0.03 * H, -0.002 * H, 0.026 * H, null, 'shinL')], { col: brz, colFn: tarnish, seg: 9, sub: 2, up: [0, 0, 1], capA: 'none', capB: 'none' });
    });
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, x = Math.cos(a) * 0.082 * H, z = Math.sin(a) * 0.062 * H; rb.vane('leather', [x, P.waistY - 0.02 * H, z], [Math.cos(a) * 0.22, -1, Math.sin(a) * 0.22], 0.14 * H, 0.04 * H, [-Math.sin(a), 0, Math.cos(a)], i % 2 ? 'hips' : ['hips', Math.cos(a) > 0 ? 'thighL' : 'thighR', 0.5], { col: 0x5a3a26, tip: 0x2a1a10 }); }
    // head: helm with the dark T-slot and two ember eyes behind it
    const r = P.headR * 1.5, hp = [0, P.headY, P.hunch * 1.15];
    rb.ball('earth', [0, P.headY + r * 0.95, 0], [r * 0.72, r * 0.9, r * 0.84], 'head', { col: umber, colFn: paint, seg: 8, rings: 5 });
    rb.tube('earth', [R(0, P.headY + r * 0.2, r * 0.3, r * 0.5, r * 0.5, 'head'), R(0, P.headY - r * 0.2, r * 0.4, r * 0.34, r * 0.34, 'jaw')], { col: umber, colFn: paint, seg: 6, sub: 1 });
    rb.at(hp, [0, 0, 0], () => {
      corinthianHelm(rb, { slot: 'bronze', bone: 'head', r: r * 0.92, col: brz, colFn: tarnish, crest: { slot: 'crest', col: 0x7a2a1c, tip: 0x2a1210, h: r * 1.5 } });
      rb.sym(() => rb.ball('eye', [r * 0.3, r * 0.68, r * 0.78], [r * 0.09, r * 0.045, r * 0.05], 'head', { col: [1.8, 0.8, 0.12], seg: 6, rings: 3 }));
    });
    // shield on the left forearm (face outward in the bind pose), spear in the right fist
    const fx = lerp(P.elbowX, P.wristX, 0.45) + 0.045 * H, fy = lerp(P.elbowY, P.wristY, 0.45);
    rb.at([fx, fy, P.armZ], [0, 0, -Math.PI / 2], () => aspis(rb, { slot: 'bronze', bone: 'farmL', r: 0.2 * H, col: brz, rimCol: mix(brz, 0xffe0a0, 0.3), blazon: 0x2a1a12, colFn: tarnish }));
    const gx = -(P.wristX + 0.004 * H), gy = P.wristY - P.hand * 0.42, gz = P.armZ + 0.02 * H;
    rb.bone('spear', 'handR', gx, gy, gz);
    rb.at([gx, gy, gz], [0, 0, 0], () => spear(rb, { shaftSlot: 'wood', headSlot: 'bronze', bone: 'spear', up: 0.78 * H, down: gy - 0.03 * H, r: 0.0075 * H, shaftCol: 0x6a4a2c, headCol: brz }));
    // soil still clinging: clods on shoulders, shins and helm
    for (let i = 0; i < 16; i++) {
      const pick = i % 4, s = (0.012 + rnd() * 0.016) * H, side = i % 2 ? 1 : -1;
      const pos = pick === 0 ? [side * (P.shW + 0.01 * H), P.shY + 0.03 * H, (rnd() - 0.5) * 0.05 * H] : pick === 1 ? [side * P.hipW * (1 + rnd() * 0.5), lerp(P.ankleY, P.kneeY, rnd() * 0.6), 0.03 * H * (rnd() - 0.3)] : pick === 2 ? [side * rnd() * 0.07 * H, P.chestY + (rnd() - 0.3) * 0.12 * H, -0.085 * H] : [side * rnd() * r * 0.5, P.headY + r * (1.5 + rnd() * 0.4), -r * rnd() * 0.5];
      rb.ball('earth', pos, [s, s * 0.7, s], pick === 0 ? (side > 0 ? 'uarmL' : 'uarmR') : pick === 1 ? (side > 0 ? 'shinL' : 'shinR') : pick === 2 ? 'chest' : 'head', { col: mix(umber, 0x4a3a28, rnd()), seg: 5, rings: 3, noise: s * 0.4, noiseFreq: 2 / s, facet: true, fixed: true });
    }
    // the broken mound it climbs from (root-bound; shown only while rising or crumbling)
    rb.bone('mound', 'root', 0, 0, 0);
    rb.ball('earth', [0, 0.01 * H, 0], [0.34 * H, 0.075 * H, 0.34 * H], 'mound', { col: umber, seg: 10, rings: 4, noise: 0.03 * H, noiseFreq: 9 / H, facet: true, colFn: paint });
    return { anchor: 'head', anchorOff: [0, r, r], ringR: H * 0.42, stride: [H * 0.62, H * 1.2], dieTime: 2.6, linger: 2, fadeTime: 2, headH: H * 1.1, blend: 7 };
  },

  animate(rig, A) {
    const b = rig.b, w = A.w, H = P.H, live = 1 - w.die;
    bipedAnimate(rig, A, P, { armsFree: true, walkSwing: 0.4, runSwing: 0.7, breath: 1.1 });
    const loc = sat(w.walk + w.run), sw = Math.sin(A.cyc * Math.PI * 2) * loc;
    // guard: shield across the body, spear upright at the side
    const guard = live * (1 - w.sleep);
    b.uarmL.rotation.y -= 1.25 * guard; b.uarmL.rotation.x -= 0.25 * guard; b.farmL.rotation.x -= 1.15 * guard; b.uarmL.rotation.z += 0.12 * guard + 0.04 * sw;
    b.uarmR.rotation.x += -0.12 * guard + 0.1 * sw; b.uarmR.rotation.z -= 0.12; b.farmR.rotation.x -= 0.28 * guard; b.fingR.rotation.z += 0.9; b.spear.rotation.x += 0.4 * guard - 0.1 * sw;
    b.spine.rotation.y += 0.22 * guard; b.neck.rotation.y -= 0.2 * guard;
    let aim = 0, aimTo = 1.3;
    if (w.run > 0.001) { aim = w.run * live; b.uarmR.rotation.x -= 0.3 * w.run; b.farmR.rotation.x -= 0.5 * w.run; } // spear levelled for the charge
    if (w.attack > 0.001) { // overarm thrust from behind the shield
      const k = w.attack * live, p = (A.at % ATTACK_T) / ATTACK_T, cock = win(p, 0.0, 0.25, 0.34, 0.42), thrust = win(p, 0.34, 0.46, 0.58, 0.9);
      b.uarmR.rotation.x += k * (-2.3 * cock - 1.9 * thrust); b.uarmR.rotation.z -= 0.35 * k * cock; b.farmR.rotation.x += k * (-1.5 * cock + 0.1 * thrust);
      aim = Math.max(aim, k * sat((cock + thrust) * 1.5)); aimTo = 1.5;
      b.spine.rotation.y += k * (-0.4 * cock + 0.35 * thrust); b.spine.rotation.x += 0.22 * k * thrust; b.hips.position.z += 0.06 * H * k * thrust;
      b.thighL.rotation.x -= 0.45 * k * thrust; b.shinL.rotation.x += 0.4 * k * thrust; b.thighR.rotation.x += 0.3 * k * thrust;
    }
    const cry = sat(w.roar + w.cast);
    if (cry > 0.001) { // spear beaten on the shield rim
      const beat = Math.max(0, Math.sin(A.at * 9));
      b.uarmR.rotation.x -= cry * (0.9 + 0.25 * beat); b.uarmR.rotation.y -= -0.6 * cry; b.farmR.rotation.x -= cry * (1.1 - 0.3 * beat); b.spear.rotation.x += 1.2 * cry; b.uarmL.rotation.x -= 0.2 * cry;
    }
    if (aim > 0.001) { // swing the shaft to a world pitch whatever the arm is doing
      const armX = b.uarmR.rotation.x + b.farmR.rotation.x + b.spine.rotation.x + b.chest.rotation.x;
      b.spear.rotation.x += aim * (aimTo - armX - b.spear.rotation.x);
    }
    // born: claws up out of the ground; die: crumbles back into it
    let mound = 0.001;
    if (A.born < RISE_T) {
      const k = A.born / RISE_T, up = easeOutBack(ss(0, 0.9, k));
      A.rootY += -(1 - up) * H * 0.97;
      const reach = 1 - ss(0.45, 1, k);
      b.uarmR.rotation.x -= 2.4 * reach; b.uarmL.rotation.x -= 1.6 * reach; b.farmL.rotation.x += 0.7 * reach; b.head.rotation.x -= 0.4 * reach; b.spine.rotation.x += 0.15 * reach;
      mound = Math.max(mound, Math.sin(Math.min(1, k * 1.15) * Math.PI) * 0.9 + 0.1 * (1 - k));
    }
    if (w.die > 0.001) { const d = A.die, sink = ss(0.55, 1, d) * w.die; A.rootY -= sink * H * 0.12; mound = Math.max(mound, ss(0.4, 0.9, d) * w.die); }
    b.mound.scale.set(mound, mound, mound);
    b.mound.position.y -= A.rootY; // the mound stays on the ground while the body moves through it
  },

  fx(rig, A, fx) {
    // clods and dust thrown up while it breaks the surface
    if (A.born >= RISE_T) return;
    const s = A.scale;
    let n = A.dt * 40 * (1 - A.born / RISE_T);
    while (n > 0) {
      if (n < 1 && Math.random() > n) break;
      n -= 1;
      fx.world(rig.b.mound, _v, (Math.random() - 0.5) * 0.7, 0.05, (Math.random() - 0.5) * 0.7);
      fx.sparks.emit(_v.x, _v.y, _v.z, (Math.random() - 0.5) * 2.2 * s, (1.5 + Math.random() * 2.5) * s, (Math.random() - 0.5) * 2.2 * s, 0.5 + Math.random() * 0.5, (0.05 + Math.random() * 0.07) * s, 0.2, 0.13, 0.07, 9 * s, 0.3);
    }
  },
};
