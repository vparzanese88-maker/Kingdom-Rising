// CHIMERA — three beasts in one hide: a maned lion's forebody, a horned goat's neck and head rising from the
// spine, shaggy cloven hindquarters and a serpent for a tail. The lion breathes a long jet of fire.
import { R, prng, lerp } from './builder.js';
import { quadSpec, quadSkeleton, quadBody, quadAnimate, quadLegs } from './quadruped.js';
import { beastHead, paw, hoof, tuft, flameCone, serpentTail, serpentTailAnimate } from './beast.js';
import { organic, mix } from './humanoid.js';
import { TAU, win, wob, sat, chainOf } from './anim.js';
import * as THREE from 'three';

let Q = null;
const ATTACK_T = 1.9, CAST_T = 3.2, _v = new THREE.Vector3(), _d = new THREE.Vector3();

export default {
  materials: {
    coat: { lib: 'fur', rough: 0.7, rim: 0xead6b0, warm: 0x8a4a20 }, scale: { lib: 'scales', rough: 0.4, metal: 0 }, horn: { lib: 'bone', rough: 0.4 },
    eye: { kind: 'glow', boost: 1.5 }, ember: { kind: 'glow', boost: 1.2 }, flame: { kind: 'flame', side: 2, boost: 1.15 },
  },
  build(rb, def) {
    const Hs = def.height * 0.6, L = Hs * 1.12;
    Q = quadSpec(Hs, L, {
      chest: [Hs * 0.24, Hs * 0.28], barrel: [Hs * 0.2, Hs * 0.215], hip: [Hs * 0.18, Hs * 0.2], legX: [Hs * 0.18, Hs * 0.14], bellyY: Hs * 0.79,
      neck: { len: Hs * 0.36, ang: 0.62, r0: [Hs * 0.15, Hs * 0.18], r1: [Hs * 0.115, Hs * 0.125], n: 3, arch: 0.04 },
      tail: { len: Hs * 1.15, n: 7, droop: -0.6, r: Hs * 0.05 },
      legF: { sh: Hs * 0.11, el: Hs * 0.085, fo: Hs * 0.07, ca: Hs * 0.055, cn: Hs * 0.046, fe: Hs * 0.05 },
      legH: { th: Hs * 0.115, st: Hs * 0.07, ga: Hs * 0.05, ho: Hs * 0.04, cn: Hs * 0.032, fe: Hs * 0.036 },
    });
    rb.uvScale = 0.9;
    quadSkeleton(rb, Q);
    const j = Q.j, nb = Q.neckBase, hp = Q.headPos, N = Q.neck, rnd = prng(77);
    const tawny = def.color, dark = mix(def.color, 0x2a1c12, 0.72), goat = mix(def.color, 0x4a4038, 0.75), pale = mix(def.color, 0xe8dcc0, 0.55);
    const base = organic({ dark: 0.55, light: 1.12, mottle: 0.12, freq: 1.8, belly: pale.getHex(), bellyK: 0.5 });
    // lion gold in front shading into shaggy goat-grey behind the ribs
    const hide = (c, i) => { c.lerp(goat, sat((-i.z - L * 0.02) / (L * 0.3)) * 0.9); base(c, i); };
    quadBody(rb, Q, { slot: 'coat', col: tawny, colFn: hide, seg: 14 });
    rb.sym(() => {
      rb.ball('coat', [j.fS[0] * 0.92, Q.chestY + Hs * 0.02, L * 0.42], [Hs * 0.12, Hs * 0.2, Hs * 0.17], 'chestB', { col: tawny, colFn: hide, seg: 9, rings: 6 });
      rb.ball('coat', [j.hH[0] * 0.85, Q.hipY - Hs * 0.03, -L * 0.47], [Hs * 0.1, Hs * 0.19, Hs * 0.18], ['hipsB', 'h0L', 0.3], { col: tawny, colFn: hide, seg: 9, rings: 6 });
      paw(rb, 'coat', j.fF[0], j.fF[1], j.fF[2], Hs * 0.082, ['f2L', 'f3L'], tawny, hide, { slot: 'horn', col: 0x1a1512, len: 0.25 });
      hoof(rb, 'horn', j.hF[0], j.hF[1], j.hF[2], Q.legH.fe, ['h2L', 'h3L'], goat, 0x14100e);
      // shaggy goat breeches
      for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; tuft(rb, 'coat', [j.hK[0] + Math.cos(a) * Q.legH.st, lerp(j.hH[1], j.hK[1], 0.5 + 0.5 * rnd()), j.hK[2] + Math.sin(a) * Q.legH.st * 1.2 - Hs * 0.02], [Math.cos(a) * 0.3, -1, Math.sin(a) * 0.3], Hs * (0.16 + rnd() * 0.08), Hs * 0.035, 'h0L', goat, hide, 0.05); }
    });
    for (let i = 0; i < 12; i++) { const t = i / 11; tuft(rb, 'coat', [(rnd() - 0.5) * Hs * 0.2, Q.bellyY - Q.barrel[1] * 0.85, lerp(-L * 0.45, L * 0.05, t)], [0, -1, -0.2], Hs * 0.14, Hs * 0.035, t < 0.5 ? 'hipsB' : 'body', goat, hide, 0); }
    // lion head, with the furnace showing behind the teeth
    const hl = Hs * 0.37;
    rb.at(hp, [0.3, 0, 0], () => {
      beastHead(rb, { head: 'head', jaw: 'jaw', slot: 'coat', col: tawny, colFn: base, L: hl, sk: Hs * 0.14, skH: Hs * 0.125, mz: Hs * 0.098, mzH: Hs * 0.075, nose: Hs * 0.078, noseH: Hs * 0.06, drop: Hs * 0.02,
        muzzleCol: pale, noseCol: 0x2a1a16, jawCol: pale, seg: 10, brow: mix(tawny, 0x2a1c12, 0.3),
        eye: { slot: 'eye', col: [2.2, 1.2, 0.15], r: Hs * 0.023, x: Hs * 0.088, y: Hs * 0.095, z: hl * 0.38 },
        ears: { len: Hs * 0.09, w: Hs * 0.085, x: Hs * 0.1, y: Hs * 0.09, z: -Hs * 0.02, dir: [0.45, 0.9, -0.1], side: [0.6, 0, -0.8], col: tawny, tip: dark, curl: 0.2 },
        teeth: { slot: 'horn', col: 0xeee4cc, n: 5, len: Hs * 0.034, fang: 2.2 }, mouth: { slot: 'ember', col: [1.7, 0.55, 0.08] }, nostril: { slot: 'coat', col: 0x1a100c } });
      rb.boneAt('fire', 'head', 0, -Hs * 0.045, hl * 0.82);
      rb.at([0, -Hs * 0.045, hl * 0.82], [0.08, 0, 0], () => flameCone(rb, 'flame', 'fire', Hs * 2.6, Hs * 0.3));
    });
    // mane: shingled rows of heavy locks from the cheeks to the withers and down the breast
    for (let ring = 0; ring < 6; ring++) {
      const t = ring / 5, cy = lerp(hp[1] + Hs * 0.03, nb[1] - Hs * 0.22, t), cz = lerp(hp[2] - Hs * 0.06, nb[2] - Hs * 0.12, t);
      const rx = lerp(Hs * 0.14, Q.chest[0] * 1.02, t), ry = lerp(Hs * 0.15, Q.chest[1] * 1.0, t), n = 10 + ring * 2;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + ring * 0.31, sx = Math.cos(a), sy = Math.sin(a);
        if (ring > 3 && sy > 0.3 && Math.abs(sx) < 0.5) continue; // leave the spine clear behind the withers for the goat neck
        const len = Hs * (0.17 + 0.08 * t + rnd() * 0.06) * (sy < -0.3 ? 1.35 : 1);
        tuft(rb, 'coat', [sx * rx, cy + sy * ry * Math.cos(N.ang), cz - sy * ry * Math.sin(N.ang)], [sx * 0.4, -0.55 + sy * 0.3, -1], len, Hs * 0.075, t < 0.3 ? 'nk2' : t < 0.6 ? 'nk1' : t < 0.8 ? 'nk0' : 'chestB', mix(dark, tawny, 0.25 + rnd() * 0.45 + (ring === 0 ? 0.25 : 0)), base, 0.3, rb.detail >= 0.85 ? 6 : 4);   // (round locks, not square, when near)
      }
    }
    // goat: neck and head rising from the spine
    const gb = [0, Q.chestY + Q.chest[1] * 0.78, L * 0.08], ge = [0, gb[1] + Hs * 0.52, gb[2] + Hs * 0.2];
    rb.chain('gn', 'body', gb, ge, 3); rb.bone('ghead', 'gn2', ge[0], ge[1], ge[2]);
    const gr = [R(0, gb[1] - Hs * 0.1, gb[2] - Hs * 0.06, Hs * 0.13, Hs * 0.15, 'body', goat)];
    for (let i = 0; i <= 3; i++) gr.push(R(0, lerp(gb[1], ge[1], i / 3), lerp(gb[2], ge[2], i / 3), Hs * lerp(0.095, 0.06, i / 3), Hs * lerp(0.115, 0.07, i / 3), i === 3 ? 'ghead' : 'gn' + i, goat));
    rb.tube('coat', gr, { col: goat, colFn: base, seg: 9, sub: 3, up: [0, 0.36, -0.93], capA: 'round', capB: 'flat' });
    for (let i = 0; i < 10; i++) { const t = i / 9; tuft(rb, 'coat', [(i % 2 ? 1 : -1) * Hs * 0.03, lerp(gb[1], ge[1], t), lerp(gb[2], ge[2], t) + Hs * 0.075], [0, -0.9, 0.5], Hs * 0.14, Hs * 0.03, 'gn' + Math.min(2, (t * 3) | 0), mix(goat, 0xcfc6b4, 0.4), base, 0.1); }
    const gl = Hs * 0.26;
    rb.at(ge, [0.5, 0, 0], () => {
      beastHead(rb, { head: 'ghead', jaw: 'gjaw', slot: 'coat', col: goat, colFn: base, L: gl, sk: Hs * 0.062, skH: Hs * 0.065, mz: Hs * 0.042, mzH: Hs * 0.04, nose: Hs * 0.034, noseH: Hs * 0.03, drop: Hs * 0.015,
        muzzleCol: mix(goat, 0xcfc6b4, 0.5), noseCol: 0x1c1614, seg: 8, brow: goat,
        eye: { slot: 'eye', col: [1.9, 1.5, 0.2], r: Hs * 0.014, x: Hs * 0.05, y: Hs * 0.04, z: gl * 0.3 },
        ears: { len: Hs * 0.1, w: Hs * 0.045, x: Hs * 0.06, y: Hs * 0.03, z: -Hs * 0.01, dir: [0.95, -0.15, -0.25], side: [0, 0.3, -0.95], col: goat, tip: 0x1c1614, curl: 0.1 },
        teeth: null, mouth: { slot: 'ember', col: [0.25, 0.05, 0.04] } });
      rb.sym(() => { // ridged horns sweeping back
        const hr = [];
        for (let k = 0; k <= 6; k++) { const u = k / 6, a = u * 2.0; hr.push(R(Hs * (0.035 + 0.07 * u), Hs * (0.09 + 0.2 * Math.sin(a)), -Hs * (0.02 + 0.2 * (1 - Math.cos(a))), Hs * 0.028 * (1 - u * 0.85), null, 'ghead', mix(0x4a4034, 0xcfc0a0, u))); }
        rb.tube('horn', hr, { seg: 6, sub: 2, capB: 'point', colFn: (c, i) => { c.multiplyScalar(0.75 + 0.3 * Math.abs(Math.sin(i.t * 30))); } });
      });
      for (let i = 0; i < 4; i++) tuft(rb, 'coat', [(i - 1.5) * Hs * 0.012, -Hs * 0.065, gl * (0.4 + i * 0.05)], [0, -1, -0.15], Hs * 0.13, Hs * 0.02, 'gjaw', mix(goat, 0xcfc6b4, 0.5), base, 0);
    });
    serpentTail(rb, Q, { slot: 'scale', col: 0x3a5238, belly: 0x9aa56a, head: 'thead', jaw: 'tjaw', headL: Hs * 0.24, eye: { slot: 'eye', col: [2.0, 0.5, 0.1] }, teeth: { slot: 'horn', col: 0xeee4cc }, mouth: { slot: 'ember', col: [0.8, 0.1, 0.08] } });
    return { Q, anchor: 'head', anchorOff: [0, -Hs * 0.05, hl], ringR: Hs * 0.95, stride: [Hs * 1.3, Hs * 2.4], dieTime: 3.2, headH: def.height, slope: L * 0.5, blend: 5 };
  },

  /** 0..1 strength of the fire jet for the current pose. */
  fire(A) {
    const w = A.w;
    let f = 0;
    if (w.cast > 0.001) { const p = (A.at % CAST_T) / CAST_T; f = Math.max(f, w.cast * win(p, 0.16, 0.28, 0.82, 0.95)); }
    if (w.attack > 0.001) { const p = (A.at % ATTACK_T) / ATTACK_T; f = Math.max(f, w.attack * win(p, 0.5, 0.58, 0.8, 0.92)); }
    return f * (1 - w.die);
  },

  animate(rig, A) {
    const b = rig.b, w = A.w, t = A.t, live = 1 - w.die, sd = A.seed, Hs = Q.Hs;
    quadAnimate(rig, A, Q, { gallop: true, tailAmp: 0, swingW: 0.32 });
    const nk = chainOf(rig, 'nk', 3), gn = chainOf(rig, 'gn', 3), legs = quadLegs(rig);
    // the goat looks where the lion does not
    const gy = (wob(t * 0.4, sd + 2) * 0.7 - A.lookYaw * 0.6) * live, gp = wob(t * 0.5, sd + 3) * 0.2 * live;
    for (let i = 0; i < 3; i++) { gn[i].rotation.y += gy / 3; gn[i].rotation.x += gp / 3 + 0.08 * w.run + 0.35 * w.sleep; }
    b.ghead.rotation.y += gy * 0.4; b.ghead.rotation.x += 0.12 * Math.sin(t * 0.7 + sd) * w.idle; b.gjaw.rotation.x += 0.06 + 0.12 * Math.max(0, Math.sin(t * 3.1)) * w.idle;
    b.jaw.rotation.x += (0.08 + 0.2 * w.run) * live;
    const fire = this.fire(A);
    let strike = 0;
    if (w.attack > 0.001) { // rake with the left forepaw, then a short gout of flame
      const k = w.attack * live, p = (A.at % ATTACK_T) / ATTACK_T, lift = win(p, 0.02, 0.18, 0.24, 0.36), swipe = win(p, 0.22, 0.34, 0.4, 0.56);
      const lf = legs[1];
      lf.b0.rotation.x += k * (-1.0 * lift - 0.5 * swipe); lf.b0.rotation.z += k * (0.4 * lift - 0.5 * swipe); lf.b1.rotation.x += k * (-0.7 * lift + 0.2 * swipe); lf.b2.rotation.x += k * (0.9 * lift - 0.2 * swipe); lf.b3.rotation.x += k * 0.6 * swipe;
      b.body.rotation.z += k * (-0.06 * lift + 0.05 * swipe); b.chestB.rotation.y += k * (0.15 * lift - 0.25 * swipe);
      strike = k * win(p, 0.3, 0.42, 0.5, 0.7);
      b.gjaw.rotation.x += 0.4 * k * swipe;
    }
    if (fire > 0.001 || w.cast > 0.001) { // braced, neck out, jaws wide: the jet sweeps slowly from side to side
      const k = Math.max(fire, w.cast * 0.6) * live, sweep = Math.sin(A.at * 1.6) * 0.3 * fire;
      b.body.position.y -= 0.05 * Hs * k; b.chestB.rotation.x += 0.08 * k;
      for (let i = 0; i < 3; i++) { nk[i].rotation.x += -0.06 * k; nk[i].rotation.y += sweep / 3; }
      b.head.rotation.x -= 0.2 * k; b.jaw.rotation.x += 0.75 * k;
      legs[1].b0.rotation.x -= 0.18 * k; legs[3].b0.rotation.x -= 0.18 * k; legs[1].b0.rotation.z += 0.1 * k; legs[3].b0.rotation.z -= 0.1 * k;
      for (let i = 0; i < 3; i++) gn[i].rotation.x -= 0.12 * k;
      b.gjaw.rotation.x += 0.35 * k;
    }
    if (w.roar > 0.001) { b.jaw.rotation.x += 0.6 * w.roar; b.head.rotation.x -= 0.2 * w.roar; b.gjaw.rotation.x += 0.4 * w.roar; for (let i = 0; i < 3; i++) gn[i].rotation.x -= 0.1 * w.roar; strike = Math.max(strike, w.roar * 0.4); }
    if (w.die > 0.001) for (let i = 0; i < 3; i++) { gn[i].rotation.z -= 0.3 * A.die * w.die; gn[i].rotation.x += 0.2 * A.die * w.die; }
    // flame jet: scaled out of the throat with a fast flicker
    const fl = fire > 0.01 ? fire * (0.85 + 0.15 * Math.sin(t * 43) + 0.08 * Math.sin(t * 71)) : 0.001;
    b.fire.scale.set(Math.max(0.001, fl * (0.9 + 0.1 * Math.sin(t * 29))), Math.max(0.001, fl), Math.max(0.001, fl));
    b.fire.rotation.z += t * 9;
    serpentTailAnimate(rig, A, 7, b.thead, b.tjaw, 0.4, strike);
  },

  fx(rig, A, fx) {
    const b = rig.b, s = A.scale, Hs = Q.Hs, fire = this.fire(A), idle = (1 - A.w.die) * (1 - A.w.sleep);
    fx.world(b.fire, _v, 0, 0, 0); fx.dir(b.head, _d, 0, -0.1, 1);
    let n = A.dt * (fire * 90 + 1.5 * idle);
    while (n > 0) {
      if (n < 1 && Math.random() > n) break;
      n -= 1;
      const v = (fire > 0.05 ? 9 + Math.random() * 9 : 0.6) * Hs * s / 1.8, sp = 0.22 * v;
      fx.sparks.emit(_v.x, _v.y, _v.z, _d.x * v + (Math.random() - 0.5) * sp, _d.y * v + (Math.random() - 0.3) * sp, _d.z * v + (Math.random() - 0.5) * sp, 0.35 + Math.random() * 0.5, (0.1 + Math.random() * 0.25) * s * (fire > 0.05 ? 1 : 0.4), 1.5, 0.55 + Math.random() * 0.3, 0.1, 1.5 * s, 1.2, 1.6);
    }
  },
};
