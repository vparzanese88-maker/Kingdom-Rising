// DRAKON — the sleepless serpent of the sky: a long sinuous body in dark red-black scale, pale armoured belly,
// horned and frilled head with furnace eyes, vast membranous wings, a spined whip of a tail. Slow, heavy
// wingbeats; a roaring lance of fire.
import { R, prng, lerp } from './builder.js';
import { quadSpec, quadSkeleton, quadBody, quadAnimate, quadLegs } from './quadruped.js';
import { beastHead, paw, tuft, flameCone } from './beast.js';
import { membraneWing, poseWings } from './wings.js';
import { organic, mix } from './humanoid.js';
import { TAU, win, sat, wave, chainOf, cyclePh } from './anim.js';
import * as THREE from 'three';

let Q = null;
const ATTACK_T = 2.6, CAST_T = 3.6, NN = 5, TN = 9, _v = new THREE.Vector3(), _d = new THREE.Vector3();

export default {
  materials: {
    scale: { lib: 'scales', rough: 0.42, metal: 0.1 }, membrane: { lib: 'leather', side: 2, rough: 0.6, emissive: 0x6a1408, emissiveIntensity: 0.25 }, horn: { lib: 'bone', rough: 0.35 },
    eye: { kind: 'glow', boost: 1.7 }, ember: { kind: 'glow', boost: 1.2 }, flame: { kind: 'flame', side: 2, boost: 1.15 },
  },
  build(rb, def) {
    const Hs = def.height * 0.4, L = Hs * 1.55;
    Q = quadSpec(Hs, L, {
      chest: [Hs * 0.3, Hs * 0.32], barrel: [Hs * 0.27, Hs * 0.27], hip: [Hs * 0.22, Hs * 0.23], legX: [Hs * 0.26, Hs * 0.22], bellyY: Hs * 0.8,
      neck: { len: Hs * 1.25, ang: 0.82, r0: [Hs * 0.2, Hs * 0.23], r1: [Hs * 0.1, Hs * 0.11], n: NN, arch: 0.1 },
      tail: { len: Hs * 2.6, n: TN, droop: 0.22, r: Hs * 0.17 },
      legF: { sh: Hs * 0.13, el: Hs * 0.1, fo: Hs * 0.08, ca: Hs * 0.06, cn: Hs * 0.052, fe: Hs * 0.056 },
      legH: { th: Hs * 0.16, st: Hs * 0.1, ga: Hs * 0.075, ho: Hs * 0.058, cn: Hs * 0.05, fe: Hs * 0.055 },
    });
    rb.uvScale = 0.45;
    quadSkeleton(rb, Q);
    const j = Q.j, nb = Q.neckBase, hp = Q.headPos, N = Q.neck, T = Q.tail, tb = Q.tailBase, rnd = prng(9);
    const dark = mix(def.color, 0x1a1012, 0.35), red = mix(def.color, def.accent, 0.45), belly = mix(def.accent, 0xd9b98a, 0.7), hornC = 0x1c1614;
    const base = organic({ dark: 0.5, light: 1.2, mottle: 0.16, freq: 0.9, belly: belly.getHex(), bellyK: 0.85 });
    // overlapping scale rows: a fine sine lattice darkening the seams, redder along the flanks
    const scales = (c, i) => { c.lerp(red, sat(0.45 - Math.abs(i.ny)) * 0.6); base(c, i); c.multiplyScalar(0.72 + 0.34 * Math.abs(Math.sin(i.x * 9 / Hs * 3.6 + i.z * 5) * Math.sin(i.y * 11 / Hs * 3.6 + i.z * 7 / Hs * 3.6))); };
    quadBody(rb, Q, { slot: 'scale', col: dark, colFn: scales, seg: 14 });
    rb.sym(() => {
      rb.ball('scale', [j.fS[0] * 0.9, Q.chestY + Hs * 0.05, L * 0.42], [Hs * 0.15, Hs * 0.26, Hs * 0.24], 'chestB', { col: dark, colFn: scales, seg: 9, rings: 6 });
      rb.ball('scale', [j.hH[0] * 0.85, Q.hipY - Hs * 0.03, -L * 0.47], [Hs * 0.15, Hs * 0.27, Hs * 0.27], ['hipsB', 'h0L', 0.3], { col: dark, colFn: scales, seg: 9, rings: 6 });
      paw(rb, 'scale', j.fF[0], j.fF[1], j.fF[2], Hs * 0.1, ['f2L', 'f3L'], dark, scales, { slot: 'horn', col: hornC, len: 0.5 });
      paw(rb, 'scale', j.hF[0], j.hF[1], j.hF[2] - Hs * 0.02, Hs * 0.105, ['h2L', 'h3L'], dark, scales, { slot: 'horn', col: hornC, len: 0.5 });
    });
    // tail: thick at the root, whip-thin, ending in a barbed blade
    const tdz = -Math.sqrt(1 - T.droop * T.droop), tp = (t) => [0, tb[1] - T.droop * T.len * t, tb[2] + tdz * T.len * t];
    const tr = [R(0, Q.hipY - Hs * 0.02, -L * 0.52, Q.hip[0] * 0.85, Q.hip[1] * 0.85, 'hipsB')];
    for (let i = 0; i <= TN; i++) { const p = tp(i / TN); tr.push(R(p[0], p[1], p[2], T.r * Math.pow(1 - i / TN, 1.25) + Hs * 0.012, null, 'tl' + Math.min(TN - 1, i))); }
    rb.tube('scale', tr, { col: dark, colFn: scales, seg: 10, sub: 2, up: [0, 1, 0], capA: 'none', capB: 'point' });
    const te = tp(1);
    rb.vane('membrane', [0, te[1], te[2] + Hs * 0.1], [0, 0, -1], Hs * 0.55, Hs * 0.34, [1, 0, 0], 'tl' + (TN - 1), { col: red, tip: hornC, pointed: 1 });
    rb.vane('membrane', [0, te[1], te[2] + Hs * 0.1], [0, 0, -1], Hs * 0.5, Hs * 0.22, [0, 1, 0], 'tl' + (TN - 1), { col: red, tip: hornC, pointed: 1 });
    // dorsal spines from the crown to the tail tip
    const spine = (p, len, bone) => tuft(rb, 'horn', p, [0, 1, -0.55], len, len * 0.2, bone, mix(hornC, red, 0.25), null, -0.1);
    for (let i = 0; i < 12; i++) { const t = (i + 0.5) / 12, cr = Math.sin(t * Math.PI) * N.arch * N.len; spine([0, lerp(nb[1], hp[1], t) + cr * Math.cos(N.ang) + lerp(N.r0[1], N.r1[1], t) * Math.cos(N.ang) * 0.9, lerp(nb[2], hp[2], t) - cr * Math.sin(N.ang) - lerp(N.r0[1], N.r1[1], t) * Math.sin(N.ang) * 0.9], Hs * (0.16 + 0.05 * Math.sin(i * 1.7)), 'nk' + Math.min(NN - 1, Math.floor(t * NN))); }
    for (let i = 0; i < 9; i++) { const t = i / 8, z = lerp(L * 0.5, -L * 0.6, t); spine([0, lerp(Q.chestY + Q.chest[1] * 0.95, Q.hipY + Q.hip[1] * 0.92, t) - Math.sin(t * Math.PI) * Hs * 0.06, z], Hs * (0.24 - 0.06 * t), t < 0.3 ? 'chestB' : t < 0.7 ? 'body' : 'hipsB'); }
    for (let i = 1; i < 14; i++) { const t = i / 15, p = tp(t); spine([0, p[1] + T.r * Math.pow(1 - t, 1.25) * 0.9, p[2]], Hs * 0.18 * (1 - t * 0.7), 'tl' + Math.min(TN - 1, Math.floor(t * TN))); }
    // head: long armoured muzzle, swept horns, cheek frills, furnace eyes
    const hl = Hs * 0.62;
    rb.at(hp, [0.55, 0, 0], () => {
      beastHead(rb, { head: 'head', jaw: 'jaw', slot: 'scale', col: dark, colFn: base, L: hl, sk: Hs * 0.15, skH: Hs * 0.12, mz: Hs * 0.1, mzH: Hs * 0.075, nose: Hs * 0.075, noseH: Hs * 0.055, drop: Hs * 0.03,
        muzzleCol: mix(dark, red, 0.3), jawCol: belly, seg: 10, brow: mix(dark, hornC, 0.5),
        eye: { slot: 'eye', col: [2.4, 1.0, 0.12], r: Hs * 0.03, x: Hs * 0.108, y: Hs * 0.085, z: hl * 0.3 },
        teeth: { slot: 'horn', col: 0xe8dcc0, n: 8, len: Hs * 0.045, fang: 1.8 }, mouth: { slot: 'ember', col: [1.7, 0.5, 0.06] }, nostril: { slot: 'ember', col: [1.0, 0.25, 0.03] } });
      rb.sym(() => {
        const hr = [];
        for (let k = 0; k <= 5; k++) { const u2 = k / 5; hr.push(R(Hs * (0.09 + 0.1 * u2), Hs * (0.1 + 0.2 * u2 - 0.08 * u2 * u2), -Hs * (0.05 + 0.6 * u2), Hs * 0.055 * (1 - u2 * 0.9), null, 'head', mix(hornC, 0x9a8a70, u2 * 0.8))); }
        rb.tube('horn', hr, { seg: 6, sub: 2, capB: 'point', colFn: (c, i) => { c.multiplyScalar(0.75 + 0.3 * Math.abs(Math.sin(i.t * 26))); } });
        tuft(rb, 'horn', [Hs * 0.13, Hs * 0.02, -Hs * 0.02], [0.7, 0.1, -1], Hs * 0.3, Hs * 0.04, 'head', hornC, null, 0);
        tuft(rb, 'horn', [Hs * 0.11, -Hs * 0.06, hl * 0.1], [0.8, -0.3, -1], Hs * 0.2, Hs * 0.03, 'jaw', hornC, null, 0);
        for (let k = 0; k < 3; k++) rb.vane('membrane', [Hs * 0.14, Hs * (0.06 - k * 0.05), -Hs * 0.03], [0.75, 0.35 - k * 0.3, -0.6], Hs * (0.36 - k * 0.05), Hs * 0.16, [0, 1, 0.3], 'head', { col: red, tip: hornC, pointed: 1 });
        tuft(rb, 'horn', [Hs * 0.05, Hs * 0.03, hl * 0.86], [0.2, 1, -0.5], Hs * 0.09, Hs * 0.02, 'head', hornC, null, 0);
      });
      rb.boneAt('fire', 'head', 0, -Hs * 0.05, hl * 0.9);
      rb.at([0, -Hs * 0.05, hl * 0.9], [0.06, 0, 0], () => flameCone(rb, 'flame', 'fire', Hs * 5.5, Hs * 0.62));
    });
    // wings
    const span = Hs * 4.1, chord = Hs * 2.2;
    rb.sym(() => membraneWing(rb, { prefix: 'w', parent: 'chestB', root: [Q.chest[0] * 0.55, Q.chestY + Q.chest[1] * 0.85, L * 0.26], span, chord, slot: 'scale', memSlot: 'membrane', col: dark, colFn: base,
      memCol: mix(red, 0x4a1a14, 0.35), memEdge: mix(dark, red, 0.2), clawSlot: 'horn', clawCol: hornC, armR: Hs * 0.065 }));
    for (let i = 0; i < 10; i++) tuft(rb, 'horn', [(rnd() - 0.5) * Hs * 0.3, Q.chestY - Q.chest[1] * 0.9, lerp(L * 0.5, L * 0.1, i / 9)], [0, -1, 0.2], Hs * 0.05, Hs * 0.03, 'chestB', belly, null, 0);
    return { Q, anchor: 'head', anchorOff: [0, -Hs * 0.1, hl], ringR: Hs * 1.4, shadowR: Hs * 3.2, stride: [Hs * 1.5, Hs * 4.5], dieTime: 4.2, linger: 4, headH: def.height * 0.85, slope: L * 0.5, blend: 3.5, turnRate: 4 };
  },

  fire(A) {
    const w = A.w;
    let f = 0;
    if (w.cast > 0.001) { const p = (A.at % CAST_T) / CAST_T; f = Math.max(f, w.cast * win(p, 0.18, 0.28, 0.84, 0.95)); }
    if (w.attack > 0.001) { const p = (A.at % ATTACK_T) / ATTACK_T; f = Math.max(f, w.attack * win(p, 0.3, 0.4, 0.8, 0.92)); }
    return f * (1 - w.die);
  },

  animate(rig, A) {
    const b = rig.b, w = A.w, t = A.t, sd = A.seed, live = 1 - w.die, air = Math.max(A.airborne, w.fly), Hs = Q.Hs;
    quadAnimate(rig, A, Q, { gallop: false, grounded: 1 - air * live, tailAmp: 0, swingW: 0.3, swingR: 0.5, bob: 0.03, breath: 0.9 });
    const nk = chainOf(rig, 'nk', NN), tl = chainOf(rig, 'tl', TN), legs = quadLegs(rig);
    const fire = this.fire(A), rear = sat(w.roar + w.cast * 0.5 + fire * 0.5) * (1 - air);
    // neck: a slow serpentine weave; coiled back like a striking snake on the ground, stretched out in flight
    for (let i = 0; i < NN; i++) {
      const u = i / (NN - 1);
      nk[i].rotation.y += Math.sin(t * 0.55 - i * 0.8 + sd * 6) * 0.07 * live * (1 - fire);
      nk[i].rotation.x += (Math.sin(t * 0.45 - i * 0.7 + sd * 3) * 0.04 + lerp(-0.16, 0.2, u) * (1 - air) + lerp(0.25, 0.0, u) * air) * live + lerp(-0.2, 0.12, u) * fire;
    }
    b.head.rotation.x += (-0.2 * (1 - air) - 0.25 * air) * live; b.jaw.rotation.x += 0.05 + 0.05 * Math.sin(t * 0.9);
    // tail: long lazy whip; streams out behind in flight
    wave(tl, t, 0.05 * live, 1.1, 0.7, 'y', 1.12);
    wave(tl, t + 1.3, 0.025 * live, 0.9, 0.6, 'x', 1.1, 0.03 * (1 - air) - 0.035 * air - 0.02 * rear);
    const flapHz = 0.62 + 0.3 * sat(A.climb / 6), ph = cyclePh(A, 'flapPh', flapHz) * TAU;
    const fly = air * live;
    if (fly > 0.001) {
      for (let i = 0; i < 4; i++) {
        const leg = legs[i];
        if (leg.front) { leg.b0.rotation.x += fly * 0.5; leg.b1.rotation.x -= fly * 1.2; leg.b2.rotation.x += fly * 0.9; leg.b3.rotation.x += fly * 0.6; } else { leg.b0.rotation.x += fly * 0.85; leg.b1.rotation.x += fly * 0.3; leg.b2.rotation.x -= fly * 0.3; leg.b3.rotation.x += fly * 0.9; }
      }
      // the whole body rides each stroke; spine flexes
      A.rootY += -Math.sin(ph - 0.5) * 0.22 * Hs * fly; A.rootPitch += 0.045 * Math.cos(ph) * fly;
      b.hipsB.rotation.x += 0.08 * Math.sin(ph - 1.2) * fly; b.chestB.rotation.x -= 0.05 * Math.sin(ph - 0.4) * fly;
    }
    if (rear > 0.001) { // rear up on the hind legs, wings mantled
      b.body.rotation.x -= 0.42 * rear; b.body.position.y += 0.16 * Hs * rear;
      legs[1].b0.rotation.x -= 0.3 * rear; legs[3].b0.rotation.x -= 0.5 * rear; legs[1].b2.rotation.x += 0.7 * rear; legs[3].b2.rotation.x += 0.9 * rear; legs[0].b0.rotation.x += 0.42 * rear; legs[2].b0.rotation.x += 0.42 * rear;
      for (let i = 0; i < NN; i++) nk[i].rotation.x += 0.07 * rear;
    }
    if (w.roar > 0.001) { b.jaw.rotation.x += 0.65 * w.roar; b.head.rotation.x -= 0.3 * w.roar + 0.02 * Math.sin(t * 37) * w.roar; }
    if (fire > 0.001) { // head levelled at the target, jaws wide, a slow sweep
      b.jaw.rotation.x += 0.7 * fire; b.head.rotation.x += 0.2 * fire; b.head.rotation.y += Math.sin(A.at * 1.3) * 0.22 * fire;
    }
    if (w.attack > 0.001 && fire < 0.3) { const p = (A.at % ATTACK_T) / ATTACK_T, back = win(p, 0.0, 0.15, 0.25, 0.32) * w.attack; for (let i = 0; i < NN; i++) nk[i].rotation.x -= 0.1 * back; b.jaw.rotation.x += 0.4 * back; }
    if (w.sleep > 0.001) { for (let i = 0; i < NN; i++) { nk[i].rotation.y += 0.42 * w.sleep; nk[i].rotation.x += 0.05 * w.sleep; } for (let i = 0; i < TN; i++) tl[i].rotation.y -= 0.3 * w.sleep; }
    if (w.die > 0.001) { for (let i = 0; i < NN; i++) nk[i].rotation.x += 0.12 * A.die * w.die; A.rootRoll += air * w.die * 0.6 * Math.sin(t * 2.2); A.rootPitch += air * w.die * 0.5; }
    const fl = fire > 0.01 ? fire * (0.86 + 0.14 * Math.sin(t * 41) + 0.07 * Math.sin(t * 67)) : 0.001;
    b.fire.scale.set(Math.max(0.001, fl * (0.9 + 0.1 * Math.sin(t * 31))), Math.max(0.001, fl), Math.max(0.001, fl));
    b.fire.rotation.z += t * 7;
    // wings
    const mantle = rear;
    const fold = sat((1 - air) * (1 - mantle * 0.85) + 0.5 * w.die * air);
    const amp = (0.52 + 0.2 * sat(A.climb / 5)) * air * live + 0.12 * mantle * Math.sin(t * 2.1);
    poseWings(rig, 'w', fold, air > 0.01 ? ph : t * 2, amp + 0.012 * Math.sin(t * 0.8) * w.idle, { dihedral: 0.12 + 0.4 * mantle, twist: 0.28, lag: 0.9, droop: 0.75 });
  },

  fx(rig, A, fx) {
    const b = rig.b, s = A.scale, Hs = Q.Hs, fire = this.fire(A), idle = (1 - A.w.die) * (1 - A.w.sleep * 0.7);
    fx.world(b.fire, _v, 0, 0, 0); fx.dir(b.head, _d, 0, -0.08, 1);
    let n = A.dt * (fire * 130 + 2.5 * idle);
    while (n > 0) {
      if (n < 1 && Math.random() > n) break;
      n -= 1;
      const hot = fire > 0.05, v = (hot ? 11 + Math.random() * 12 : 0.5) * Hs * s / 3.6 * (hot ? 2.2 : 1), sp = 0.2 * v;
      fx.sparks.emit(_v.x, _v.y, _v.z, _d.x * v + (Math.random() - 0.5) * sp, _d.y * v + (Math.random() - 0.3) * sp, _d.z * v + (Math.random() - 0.5) * sp, 0.4 + Math.random() * 0.6, (0.25 + Math.random() * 0.5) * s * (hot ? 1 : 0.35), 1.5, 0.5 + Math.random() * 0.3, 0.08, 2 * s, 1.0, 1.8);
    }
  },
};
