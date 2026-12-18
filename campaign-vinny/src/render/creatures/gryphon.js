// GRYPHON — a lion's hindquarters and tufted tail, an eagle's feathered forebody: hooked beak, fierce brow,
// taloned forelegs, a ruff of hackles and great gold-and-umber wings. Prowls, flies, pounces.
import { R, prng, lerp } from './builder.js';
import { quadSpec, quadSkeleton, quadBody, quadAnimate, quadLegs } from './quadruped.js';
import { birdHead, paw, talons, tuft, plume } from './beast.js';
import { featherWing, poseWings } from './wings.js';
import { organic, mix } from './humanoid.js';
import { TAU, win, wave, chainOf, sat, cyclePh } from './anim.js';

let Q = null;
const ATTACK_T = 1.6;

export default {
  materials: {
    coat: { lib: 'fur', rough: 0.75 }, feather: { lib: 'feather', side: 2, rough: 0.65 }, plume: { lib: 'feather', rough: 0.7 },
    scale: { lib: 'scales', rough: 0.5, metal: 0 }, horn: { lib: 'bone', rough: 0.35 }, eye: { kind: 'glow', boost: 1.3 }, pupil: { lib: 'obsidian', rough: 0.1 },
  },
  build(rb, def) {
    const Hs = def.height * 0.74, L = Hs * 1.08;
    Q = quadSpec(Hs, L, {
      chest: [Hs * 0.22, Hs * 0.26], barrel: [Hs * 0.2, Hs * 0.21], hip: [Hs * 0.185, Hs * 0.2], legX: [Hs * 0.16, Hs * 0.14], bellyY: Hs * 0.79,
      neck: { len: Hs * 0.46, ang: 0.98, r0: [Hs * 0.15, Hs * 0.2], r1: [Hs * 0.1, Hs * 0.11], n: 3, arch: 0.05 },
      tail: { len: Hs * 0.85, n: 6, droop: 0.55, r: Hs * 0.03 },
      legF: { sh: Hs * 0.1, el: Hs * 0.075, fo: Hs * 0.06, ca: Hs * 0.036, cn: Hs * 0.03, fe: Hs * 0.034 },
      legH: { th: Hs * 0.12, st: Hs * 0.075, ga: Hs * 0.058, ho: Hs * 0.044, cn: Hs * 0.036, fe: Hs * 0.04 },
    });
    rb.uvScale = 1.0;
    quadSkeleton(rb, Q);
    const tawny = def.color, cream = def.accent, umber = mix(def.color, 0x2a1a0c, 0.62), gold = mix(def.color, 0xe8b54a, 0.5);
    const coatFn = organic({ dark: 0.55, light: 1.1, mottle: 0.1, freq: 2, belly: mix(tawny, cream, 0.5).getHex(), bellyK: 0.5 });
    // lion hindquarters → feathered forebody: colour by position along the body
    const bodyFn = (c, i) => { const f = sat((i.z - L * 0.02) / (L * 0.28)); c.lerp(mix(gold, umber, 0.35), f * 0.85); coatFn(c, i); };
    quadBody(rb, Q, { slot: 'coat', col: tawny, colFn: bodyFn, seg: 14 });
    const j = Q.j;
    rb.sym(() => {
      rb.ball('coat', [j.hH[0] * 0.85, Q.hipY - Hs * 0.03, -L * 0.47], [Hs * 0.11, Hs * 0.2, Hs * 0.19], ['hipsB', 'h0L', 0.3], { col: tawny, colFn: coatFn, seg: 9, rings: 6 });
      paw(rb, 'coat', j.hF[0], j.hF[1], j.hF[2] - Hs * 0.02, Hs * 0.058, ['h2L', 'h3L'], tawny, coatFn, { slot: 'horn', col: 0x1a1512 });
      // eagle forelegs: feather trousers, then bare scaled shank and talons
      talons(rb, 'scale', j.fF[0], j.fF[1], j.fF[2], Hs * 0.07, ['f2L', 'f3L'], 0xc9a23a, 'horn', 0x14100e);
      rb.tube('scale', [R(j.fC[0], j.fC[1] + Hs * 0.02, j.fC[2], Q.legF.ca * 1.08, null, 'f1L'), R(j.fC[0], lerp(j.fC[1], j.fF[1], 0.5), lerp(j.fC[2], j.fF[2], 0.5), Q.legF.cn * 1.12, null, 'f2L'), R(j.fF[0], j.fF[1], j.fF[2], Q.legF.fe * 1.1, null, 'f2L')], { col: 0xc9a23a, seg: 7, sub: 2, up: [0, 0, 1], capA: 'none', capB: 'none', colFn: (c, i) => { c.multiplyScalar(0.8 + 0.25 * Math.sin(i.t * 40)); } });
    });
    // plumage: rows of hackle feathers over neck, breast, shoulders and forelegs
    const rnd = prng(41), nb = Q.neckBase, hp = Q.headPos, N = Q.neck;
    const hackle = (p, d, n, len, wid, bone, col, tip) => plume(rb, 'feather', p, d, n, len, wid, bone, { col, tip, curl: -0.1, pointed: 1 });
    for (let ring = 0; ring < 7; ring++) {
      const t = ring / 6, cy = lerp(hp[1] - Hs * 0.02, nb[1] - Hs * 0.2, t), cz = lerp(hp[2] - Hs * 0.03, nb[2] - Hs * 0.02, t);
      const rx = lerp(N.r1[0], Q.chest[0] * 1.0, t) * 1.02, ry = lerp(N.r1[1], Q.chest[1] * 0.95, t) * 1.02, n = 9 + ring * 2;
      const bone = t < 0.3 ? 'nk2' : t < 0.55 ? 'nk1' : t < 0.8 ? 'nk0' : 'chestB', col = mix(cream, gold, sat(t * 1.5 - 0.15)), tip = mix(cream, umber, sat(t * 1.3));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + ring * 0.4, sx = Math.cos(a), sy = Math.sin(a);
        // ring lies across the neck axis (tilted like the neck); feathers lie back along it
        const px = sx * rx, py = cy + sy * ry * Math.cos(N.ang), pz = cz - sy * ry * Math.sin(N.ang);
        const dx = sx * 0.45, dy = -Math.sin(N.ang) * 0.9 + sy * 0.3, dz = -Math.cos(N.ang) * 0.9 - 0.2;
        hackle([px, py, pz], [dx, dy, dz], [sx, sy * Math.cos(N.ang), -sy * Math.sin(N.ang)], Hs * (0.14 + 0.07 * t + rnd() * 0.04), Hs * (0.06 + 0.03 * t), bone, col, tip);
      }
    }
    rb.sym(() => { // feather trousers
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU, t = (i % 3) / 3;
        hackle([j.fS[0] + Math.cos(a) * Q.legF.sh * 0.95, lerp(j.fS[1] - Hs * 0.04, j.fE[1], t), lerp(j.fS[2], j.fE[2], t) + Math.sin(a) * Q.legF.sh * 1.1], [Math.cos(a) * 0.3, -1, Math.sin(a) * 0.3 - 0.15], [Math.cos(a), 0, Math.sin(a)], Hs * 0.17, Hs * 0.085, t < 0.5 ? 'f0L' : 'f1L', gold, umber);
      }
    });
    // eagle head
    const r = Hs * 0.115;
    rb.at(hp, [0.42, 0, 0], () => {
      birdHead(rb, { head: 'head', jaw: 'jaw', slot: 'plume', col: cream, faceCol: mix(cream, 0xffffff, 0.3), colFn: organic({ dark: 0.65, light: 1.05, mottle: 0.08, freq: 6 }), r,
        beak: { slot: 'horn', col: 0xd9a83a, cere: 0xe6c45a, tip: 0x2a2018, len: r * 1.25 }, eye: { slot: 'eye', col: [1.6, 0.85, 0.12], pupilSlot: 'pupil' }, crown: mix(cream, umber, 0.35) });
      rb.sym(() => { for (let i = 0; i < 3; i++) rb.vane('feather', [r * 0.62, r * 0.6, -r * (0.15 + i * 0.18)], norm3(0.45, 0.6 - i * 0.12, -0.75), r * (1.5 - i * 0.2), r * 0.42, [0.7, 0, 0.7], 'head', { col: cream, tip: umber, pointed: 1, curl: 0.15 }); });
    });
    // wings
    const span = Hs * 2.15, chord = Hs * 0.74;
    rb.sym(() => featherWing(rb, { prefix: 'w', parent: 'chestB', root: [Q.chest[0] * 0.6, Q.chestY + Q.chest[1] * 0.8, L * 0.2], span, chord, slot: 'feather', nSec: 12, nPri: 10, bar: true,
      cols: { base: gold, mid: mix(tawny, umber, 0.55), tip: umber, covert: mix(gold, cream, 0.35), covertTip: mix(tawny, umber, 0.3) } }));
    // lion tail with a dark tuft
    const T = Q.tail, tb = Q.tailBase, tn = T.n;
    const tp = (i) => [0, tb[1] - (i / tn) * T.len * T.droop, tb[2] - (i / tn) * T.len * Math.sqrt(1 - T.droop * T.droop)];
    rb.tube('coat', Array.from({ length: tn + 1 }, (_, i) => { const p = tp(i); return R(p[0], p[1], p[2], T.r * (1 - i / tn * 0.45), null, 'tl' + Math.min(tn - 1, i)); }), { col: tawny, colFn: coatFn, seg: 6, sub: 2 });
    const te = tp(tn);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; tuft(rb, 'coat', [te[0] + Math.cos(a) * T.r * 0.5, te[1] + Math.sin(a) * T.r * 0.5, te[2]], [Math.cos(a) * 0.5, Math.sin(a) * 0.5 - 0.3, -1], Hs * 0.16, T.r * 1.5, 'tl' + (tn - 1), umber, null, 0.15); }
    return { Q, anchor: 'head', anchorOff: [0, -r * 1.0, r * 1.9], ringR: Hs * 0.8, shadowR: Hs * 1.7, stride: [Hs * 1.3, Hs * 2.4], dieTime: 2.8, headH: def.height, slope: L * 0.5, blend: 5 };
  },

  animate(rig, A) {
    const b = rig.b, w = A.w, t = A.t, air = Math.max(A.airborne, w.fly), live = 1 - w.die;
    quadAnimate(rig, A, Q, { gallop: true, grounded: 1 - air * (1 - w.die), tailAmp: 0.16, tailSpeed: 1.5, tailAxis: 'y', swingW: 0.3 });
    const legs = quadLegs(rig), nk = chainOf(rig, 'nk', 3);
    // prowl: head carried low and level, shoulders rolling
    const prowl = w.walk * (1 - air);
    for (let i = 0; i < 3; i++) nk[i].rotation.x += 0.12 * prowl;
    b.head.rotation.x -= 0.25 * prowl; b.body.position.y -= 0.03 * Q.Hs * prowl;
    b.jaw.rotation.x += 0.04 + 0.05 * Math.max(0, Math.sin(t * 0.8 + A.seed * 7)) * w.idle;
    b.head.rotation.z += 0.12 * Math.sin(t * 0.6 + A.seed * 3) * w.idle; // the bird-like head tilt
    const flapHz = 1.25 + 0.5 * sat(A.climb / 6), ph = cyclePh(A, 'flapPh', flapHz) * TAU, fly = air * live;
    if (fly > 0.001) {
      for (let i = 0; i < 4; i++) {
        const leg = legs[i];
        if (leg.front) { leg.b0.rotation.x -= fly * 0.35; leg.b1.rotation.x -= fly * 0.9; leg.b2.rotation.x += fly * 1.4; leg.b3.rotation.x += fly * 0.3; } else { leg.b0.rotation.x += fly * 0.7; leg.b1.rotation.x += fly * 0.25; leg.b2.rotation.x -= fly * 0.25; leg.b3.rotation.x += fly * 0.8; }
      }
      for (let i = 0; i < 3; i++) nk[i].rotation.x += fly * 0.2;
      b.head.rotation.x -= fly * 0.35;
      A.rootY += -Math.sin(ph - 0.5) * 0.1 * Q.Hs * fly; A.rootPitch += 0.03 * Math.cos(ph) * fly;
      wave(chainOf(rig, 'tl', 6), t, 0.04 * fly, 2.5, 0.6, 'x', 1.1, -0.1 * fly);
    }
    // pounce: crouch, spring with talons spread, land
    let mantle = sat(w.roar + w.cast * 0.8) * (1 - air);
    if (w.attack > 0.001) {
      const k = w.attack * live, p = (A.at % ATTACK_T) / ATTACK_T;
      const crouch = win(p, 0.0, 0.2, 0.28, 0.36), leap = win(p, 0.28, 0.42, 0.55, 0.72), land = win(p, 0.6, 0.72, 0.8, 1.0);
      b.body.position.y += k * Q.Hs * (-0.14 * crouch + 0.32 * leap - 0.08 * land) * (1 - air * 0.6);
      b.body.rotation.x += k * (0.12 * crouch - 0.5 * leap + 0.22 * land);
      for (let i = 0; i < 4; i++) {
        const leg = legs[i], s = i < 2 ? 1 : -1;
        if (leg.front) { leg.b0.rotation.x += k * (0.3 * crouch - 1.0 * leap - 0.3 * land); leg.b1.rotation.x += k * (-0.5 * crouch - 0.2 * leap); leg.b2.rotation.x += k * (0.4 * crouch + 0.5 * leap); leg.b3.rotation.x -= k * 0.6 * leap; leg.b0.rotation.z += s * 0.25 * k * leap; } else { leg.b0.rotation.x += k * (-0.5 * crouch + 0.7 * leap); leg.b1.rotation.x += k * (0.9 * crouch - 0.2 * leap); leg.b2.rotation.x += k * (-0.8 * crouch + 0.3 * leap); }
      }
      for (let i = 0; i < 3; i++) nk[i].rotation.x += k * (0.1 * crouch + 0.12 * leap);
      b.jaw.rotation.x += k * 0.55 * (leap + land * 0.5);
      mantle = Math.max(mantle, k * (leap * 0.9 + crouch * 0.3) * (1 - air));
    }
    if (w.roar > 0.001) { b.jaw.rotation.x += 0.6 * w.roar; b.head.rotation.x -= 0.25 * w.roar; }
    if (w.cast > 0.001) { b.jaw.rotation.x += 0.4 * w.cast; b.body.rotation.x -= 0.2 * w.cast * (1 - air); }
    const fold = sat((1 - air) * (1 - mantle * 0.9));
    const amp = (0.6 + 0.22 * sat(A.climb / 5)) * air + 0.2 * mantle;
    poseWings(rig, 'w', fold, air > 0.01 ? ph : t * 6, amp * live + 0.015 * Math.sin(t * 1.1) * w.idle, { dihedral: 0.1 + 0.3 * mantle, twist: 0.3, lag: 0.85, droop: 0.9 });
  },
};
function norm3(x, y, z) { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; }
