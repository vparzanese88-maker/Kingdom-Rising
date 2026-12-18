// CERBERUS — the black three-headed hound of the underworld: deep-chested, lean-waisted, ember eyes and
// furnace throats, iron collars, a hackled spine and a living serpent for a tail. Each head has its own mind.
import { R, lerp } from './builder.js';
import { quadSpec, quadSkeleton, quadBody, quadAnimate, quadLegs } from './quadruped.js';
import { beastHead, paw, tuft, serpentTail, serpentTailAnimate } from './beast.js';
import { organic, mix } from './humanoid.js';
import { ss, win, wob, sat, chainOf } from './anim.js';
import * as THREE from 'three';

let Q = null;
const ATTACK_T = 1.5, _v = new THREE.Vector3(), _d = new THREE.Vector3();
const SIDE_YAW = 0.6;

export default {
  materials: {
    coat: { lib: 'fur', rough: 0.55, rim: 0xd8c0a8, warm: 0x6a2a1a }, scale: { lib: 'scales', rough: 0.4, metal: 0 }, tooth: { lib: 'bone', rough: 0.35 }, iron: { lib: 'iron', rough: 0.6, metal: 0.6 },
    eye: { kind: 'glow', boost: 1.6 }, ember: { kind: 'glow', boost: 1.1 },
  },
  build(rb, def) {
    const Hs = def.height * 0.72, L = Hs * 1.02;
    Q = quadSpec(Hs, L, {
      chest: [Hs * 0.25, Hs * 0.3], barrel: [Hs * 0.185, Hs * 0.2], hip: [Hs * 0.17, Hs * 0.19], legX: [Hs * 0.175, Hs * 0.14], bellyY: Hs * 0.82, chestY: Hs * 0.78,
      neck: { len: Hs * 0.44, ang: 0.78, r0: [Hs * 0.12, Hs * 0.15], r1: [Hs * 0.085, Hs * 0.095], n: 3, arch: 0.04 },
      tail: { len: Hs * 1.05, n: 7, droop: -0.62, r: Hs * 0.048 },
      legF: { sh: Hs * 0.1, el: Hs * 0.07, fo: Hs * 0.055, ca: Hs * 0.042, cn: Hs * 0.036, fe: Hs * 0.04 },
      legH: { th: Hs * 0.115, st: Hs * 0.07, ga: Hs * 0.052, ho: Hs * 0.042, cn: Hs * 0.036, fe: Hs * 0.04 },
    });
    rb.uvScale = 0.8;
    quadSkeleton(rb, Q);
    const N = Q.neck, nb = Q.neckBase, hp = Q.headPos, black = mix(def.color, 0x5a5462, 0.3), violet = mix(def.accent, 0xffffff, 0), grey = mix(def.color, 0x8a8490, 0.7);
    const base = organic({ dark: 0.32, light: 1.45, mottle: 0.22, freq: 1.6 });
    const sheen = (c, i) => { c.lerp(violet, sat(i.ny * 0.9 - 0.2) * 0.13); base(c, i); }; // cold violet catch-light on the upper surfaces
    quadBody(rb, Q, { slot: 'coat', col: black, colFn: sheen, seg: 14 });
    // side necks: bones + skins
    const sb = [Hs * 0.15, nb[1] - Hs * 0.06, nb[2] - Hs * 0.05], sa = 0.5, sl = N.len * 0.95;
    const se = [sb[0] + Math.sin(SIDE_YAW) * Math.cos(sa) * sl, sb[1] + Math.sin(sa) * sl, sb[2] + Math.cos(SIDE_YAW) * Math.cos(sa) * sl];
    const sp = (t) => [lerp(sb[0], se[0], t), lerp(sb[1], se[1], t), lerp(sb[2], se[2], t)];
    rb.bone2('sn0', 'chestB', sb[0], sb[1], sb[2]); rb.bone2('sn1', 'sn0L', ...sp(1 / 3)); rb.bone2('sn2', 'sn1L', ...sp(2 / 3)); rb.bone2('sh', 'sn2L', se[0], se[1], se[2]);
    rb.sym(() => {
      const rings = [R(sb[0] * 0.5, sb[1] - Hs * 0.1, sb[2] - Hs * 0.12, N.r0[0] * 1.1, N.r0[1] * 1.15, 'chestB')];
      for (let i = 0; i <= 3; i++) { const p = sp(i / 3); rings.push(R(p[0], p[1], p[2], lerp(N.r0[0], N.r1[0], i / 3) * 0.95, lerp(N.r0[1], N.r1[1], i / 3) * 0.95, i === 3 ? 'shL' : 'sn' + i + 'L')); }
      rb.tube('coat', rings, { col: black, colFn: sheen, seg: 10, sub: 3, up: [0, Math.cos(sa), -Math.sin(sa)], capA: 'round', capB: 'flat' });
      rb.ball('coat', [Q.j.fS[0] * 0.92, Q.chestY + Hs * 0.04, L * 0.43], [Hs * 0.11, Hs * 0.2, Hs * 0.17], 'chestB', { col: black, colFn: sheen, seg: 9, rings: 6 });
      rb.ball('coat', [Q.j.hH[0] * 0.85, Q.hipY - Hs * 0.03, -L * 0.47], [Hs * 0.1, Hs * 0.19, Hs * 0.18], ['hipsB', 'h0L', 0.3], { col: black, colFn: sheen, seg: 9, rings: 6 });
      paw(rb, 'coat', Q.j.fF[0], Q.j.fF[1], Q.j.fF[2], Hs * 0.068, ['f2L', 'f3L'], black, sheen, { slot: 'tooth', col: 0x8a8478, len: 0.15 });
      paw(rb, 'coat', Q.j.hF[0], Q.j.hF[1], Q.j.hF[2] - Hs * 0.02, Hs * 0.062, ['h2L', 'h3L'], black, sheen, { slot: 'tooth', col: 0x8a8478, len: 0.15 });
    });
    // three hound heads
    const hound = (head, jaw) => beastHead(rb, { head, jaw, slot: 'coat', col: black, colFn: sheen, L: Hs * 0.36, sk: Hs * 0.098, skH: Hs * 0.088, mz: Hs * 0.062, mzH: Hs * 0.052, nose: Hs * 0.046, noseH: Hs * 0.04, drop: Hs * 0.03,
      muzzleCol: grey, noseCol: 0x0a090b, jawCol: grey, seg: 10, brow: black,
      eye: { slot: 'eye', col: [1.5, 0.3, 0.03], r: Hs * 0.019, x: Hs * 0.068, y: Hs * 0.068, z: Hs * 0.125 },
      ears: { len: Hs * 0.15, w: Hs * 0.09, x: Hs * 0.07, y: Hs * 0.07, z: -Hs * 0.03, dir: [0.28, 0.95, -0.15], side: [0.5, 0, -0.85], col: black, tip: 0x0a090b, curl: 0.1 },
      teeth: { slot: 'tooth', col: 0xe6dcc4, n: 6, len: Hs * 0.032, fang: 2.1 }, mouth: { slot: 'ember', col: [1.5, 0.36, 0.05] }, nostril: { slot: 'ember', col: [0.9, 0.2, 0.03] } });
    rb.at(hp, [0.42, 0, 0], () => hound('head', 'jaw'));
    rb.sym(() => rb.at(se, [0.36, SIDE_YAW * 0.75, 0], () => hound('shL', 'sjL')));
    // iron collars with a broken length of chain
    const collar = (p, bone, yaw) => rb.torus('iron', N.r1[0] * 1.5, Hs * 0.022, bone, { at: p, rot: [Math.PI / 2 - 0.75, yaw, 0], seg: 12, tseg: 5, col: 0x4a4648, colFn: (c, i) => { c.multiplyScalar(0.7 + 0.5 * Math.abs(Math.sin(i.t * 37))); } });
    collar([0, lerp(nb[1], hp[1], 0.6), lerp(nb[2], hp[2], 0.6)], 'nk1', 0);
    rb.sym(() => collar(sp(0.6), 'sn1L', SIDE_YAW));
    for (let i = 0; i < 4; i++) rb.torus('iron', Hs * 0.03, Hs * 0.009, 'nk1', { at: [0, lerp(nb[1], hp[1], 0.6) - N.r1[1] * 1.6 - i * Hs * 0.045, lerp(nb[2], hp[2], 0.6) + N.r1[0] * 1.2], rot: [0, 0, i % 2 ? Math.PI / 2 : 0.3], seg: 6, tseg: 4, squash: [1, 0.7], col: 0x3a3638, fixed: true });
    // hackles: a ridge of coarse spikes from the necks down the spine
    for (let i = 0; i < 16; i++) {
      const t = i / 15, z = lerp(L * 0.55, -L * 0.6, t), y = lerp(Q.chestY + Q.chest[1] * 1.02, Q.hipY + Q.hip[1] * 0.96, t) - Math.sin(t * Math.PI) * Hs * 0.05;
      tuft(rb, 'coat', [0, y - Hs * 0.03, z], [(i % 2 ? 0.12 : -0.12), 1, -0.75], Hs * (0.2 - 0.09 * t), Hs * 0.038, t < 0.3 ? 'chestB' : t < 0.7 ? 'body' : 'hipsB', 0x0b0a0d, sheen, 0.1);
    }
    rb.sym(() => { for (let i = 0; i < 5; i++) tuft(rb, 'coat', [Hs * (0.1 + i * 0.022), Q.chestY + Q.chest[1] * (0.95 - i * 0.06), L * (0.42 - i * 0.05)], [0.5, 0.8, -0.8], Hs * 0.15, Hs * 0.035, 'chestB', 0x0b0a0d, sheen, 0.15); });
    serpentTail(rb, Q, { slot: 'scale', col: mix(black, 0x2a4034, 0.55), belly: 0x6a7a55, head: 'thead', jaw: 'tjaw', headL: Hs * 0.2, eye: { slot: 'eye', col: [1.2, 1.9, 0.2] }, teeth: { slot: 'tooth', col: 0xe6dcc4 }, mouth: { slot: 'ember', col: [0.9, 0.12, 0.1] } });
    return { Q, anchor: 'head', anchorOff: [0, -Hs * 0.05, Hs * 0.3], ringR: Hs * 0.85, stride: [Hs * 1.3, Hs * 2.5], dieTime: 3.2, headH: def.height, slope: L * 0.5, blend: 5 };
  },

  animate(rig, A) {
    const b = rig.b, w = A.w, t = A.t, live = 1 - w.die, sd = A.seed;
    quadAnimate(rig, A, Q, { gallop: true, tailAmp: 0, swingW: 0.36, bob: 0.05 });
    const nk = chainOf(rig, 'nk', 3), nl = rig._nl || (rig._nl = [b.sn0L, b.sn1L, b.sn2L]), nr = rig._nr || (rig._nr = [b.sn0R, b.sn1R, b.sn2R]);
    const loc = sat(w.walk + w.run);
    // the outer heads keep their own watch: slow independent sweeps, one always half-turned to the flank
    const yl = (wob(t * 0.42, sd + 1) * 0.5 + 0.15) * (w.idle + 0.4 * loc) + A.lookYaw * 0.5, yr = (wob(t * 0.36, sd + 2) * 0.5 - 0.15) * (w.idle + 0.4 * loc) + A.lookYaw * 0.5;
    const pl = wob(t * 0.5, sd + 3) * 0.16 * live, pr = wob(t * 0.46, sd + 4) * 0.16 * live;
    for (let i = 0; i < 3; i++) {
      nl[i].rotation.y += yl * live / 3; nr[i].rotation.y += yr * live / 3;
      nl[i].rotation.x += pl / 3 + 0.05 * w.run - A.lookPitch * 0.15; nr[i].rotation.x += pr / 3 + 0.05 * w.run - A.lookPitch * 0.15;
    }
    b.shL.rotation.y += yl * 0.4 * live; b.shR.rotation.y += yr * 0.4 * live; b.shL.rotation.z += 0.15 * wob(t * 0.3, sd + 5) * w.idle; b.shR.rotation.z += 0.15 * wob(t * 0.33, sd + 6) * w.idle;
    // panting / snarling jaws
    const pant = 0.5 + 0.5 * Math.sin(t * 7), growl = sat(w.run + w.attack);
    b.jaw.rotation.x += (0.1 + 0.1 * pant * w.idle + 0.25 * growl) * live;
    b.sjL.rotation.x += (0.05 + 0.3 * Math.max(0, wob(t * 0.6, sd + 7)) * w.idle + 0.3 * growl) * live;
    b.sjR.rotation.x += (0.16 + 0.12 * Math.sin(t * 7 + 2) * w.idle + 0.2 * growl) * live;
    // triple bite: the heads snap one after another
    let strike = 0;
    if (w.attack > 0.001) {
      const k = w.attack * live, p = (A.at % ATTACK_T) / ATTACK_T;
      const bite = (ch, head, jaw, d, s) => {
        const back = win(p, d, d + 0.12, d + 0.16, d + 0.24), snap = win(p, d + 0.14, d + 0.24, d + 0.3, d + 0.5);
        for (let i = 0; i < 3; i++) { ch[i].rotation.x += k * (-0.22 * back + 0.3 * snap); ch[i].rotation.y += k * s * -0.12 * snap; }
        head.rotation.x += k * (-0.3 * back + 0.25 * snap); jaw.rotation.x += k * (0.75 * back - 0.25 * ss(d + 0.2, d + 0.26, p) * (1 - ss(d + 0.4, d + 0.5, p)));
      };
      bite(nk, b.head, b.jaw, 0.05, 0); bite(nl, b.shL, b.sjL, 0.22, 1); bite(nr, b.shR, b.sjR, 0.39, -1);
      const lunge = win(p, 0.1, 0.3, 0.6, 0.85);
      b.body.position.z += k * Q.Hs * 0.12 * lunge; b.body.position.y -= k * Q.Hs * 0.06 * lunge; b.chestB.rotation.x += 0.12 * k * lunge;
      const legs = quadLegs(rig);
      legs[1].b0.rotation.x -= 0.25 * k * lunge; legs[3].b0.rotation.x -= 0.25 * k * lunge; legs[0].b0.rotation.x += 0.2 * k * lunge; legs[2].b0.rotation.x += 0.2 * k * lunge;
      strike = k * win(p, 0.55, 0.68, 0.75, 0.95);
    }
    // howl: three muzzles to the sky, slightly out of time
    const howl = sat(w.roar + w.cast);
    if (howl > 0.001) {
      for (let i = 0; i < 3; i++) { nl[i].rotation.x -= 0.2 * howl; nr[i].rotation.x -= 0.24 * howl; nk[i].rotation.x -= 0.08 * howl; }
      b.shL.rotation.x -= (0.5 + 0.05 * Math.sin(t * 9)) * howl; b.shR.rotation.x -= (0.42 + 0.05 * Math.sin(t * 8 + 1)) * howl; b.head.rotation.x -= 0.3 * howl;
      b.sjL.rotation.x += 0.5 * howl; b.sjR.rotation.x += 0.42 * howl; b.jaw.rotation.x += 0.45 * howl;
    }
    // sleep: two heads on the paws, the left one never quite closes its eyes
    if (w.sleep > 0.001) {
      const k = w.sleep;
      for (let i = 0; i < 3; i++) { nr[i].rotation.x += 0.3 * k; nl[i].rotation.x -= 0.02 * k; nl[i].rotation.y += 0.1 * Math.sin(t * 0.25) * k; }
      b.shR.rotation.x += 0.2 * k; b.shR.rotation.z -= 0.3 * k;
    }
    if (w.die > 0.001) for (let i = 0; i < 3; i++) { nl[i].rotation.x += 0.25 * A.die * w.die; nr[i].rotation.x += 0.2 * A.die * w.die; nl[i].rotation.z -= 0.2 * A.die * w.die; }
    serpentTailAnimate(rig, A, 7, b.thead, b.tjaw, 0.4, strike);
  },

  fx(rig, A, fx) {
    const b = rig.b, w = A.w, heat = (1 - w.die) * (1 - w.sleep * 0.8);
    // sparks and smoke-embers leak from the three throats; howling and biting stoke them
    let n = A.dt * (2.5 + 26 * sat(w.roar + w.cast) + 12 * w.attack) * heat;
    const jaws = rig._jw || (rig._jw = [b.jaw, b.sjL, b.sjR]), heads = rig._hd || (rig._hd = [b.head, b.shL, b.shR]), s = A.scale, u = Q.Hs;
    while (n > 0) {
      if (n < 1 && Math.random() > n) break;
      n -= 1;
      const i = (Math.random() * 3) | 0;
      fx.world(jaws[i], _v, 0, -u * 0.03, u * 0.2); fx.dir(heads[i], _d, 0, 0.1, 1);
      const v = (0.4 + Math.random() * 1.6) * s;
      fx.sparks.emit(_v.x, _v.y, _v.z, _d.x * v + (Math.random() - 0.5) * 0.5 * s, _d.y * v + (0.4 + Math.random()) * s, _d.z * v + (Math.random() - 0.5) * 0.5 * s, 0.6 + Math.random() * 0.8, (0.05 + Math.random() * 0.06) * s, 1.4, 0.4, 0.06, -0.6 * s, 0.8);
    }
  },
};
