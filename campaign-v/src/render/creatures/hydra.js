// HYDRA — the many-headed swamp serpent: a low, massive, mud-green body on four stout legs, a heavy tail, and
// seven long necks that weave independently, each ending in a frilled, fanged head with sickly glowing eyes.
// Bites come as a rolling volley of lunges; its "cast" is a wash of plague breath.
import { R, lerp } from './builder.js';
import { quadSpec, quadSkeleton, quadBody, quadAnimate } from './quadruped.js';
import { beastHead, paw, tuft } from './beast.js';
import { organic, mix } from './humanoid.js';
import { ss, win, sat, wave, chainOf } from './anim.js';
import * as THREE from 'three';

let Q = null;
// The rig carries NH necks; the creature shows data.heads of them (seven at birth, two more for every quarter of its
// life it loses to anything but fire). Hidden necks collapse into a stump at the shoulder; new ones sprout over a second.
const ATTACK_T = 2.8, NH = 13, NB = 6, TN = 8, _v = new THREE.Vector3(), _d = new THREE.Vector3();
// per-neck rest fan: [yaw, elevation, length (× Hs), base x (× Hs)]; the first seven are the hydra as it is born
const FAN = [[0, 1.12, 2.5, 0], [-0.34, 0.95, 2.25, -0.16], [0.34, 0.9, 2.3, 0.16], [-0.68, 0.72, 2.05, -0.3], [0.68, 0.78, 2.1, 0.3], [-1.02, 0.5, 1.8, -0.4], [1.02, 0.55, 1.85, 0.4],
  [-0.17, 1.28, 2.2, -0.07], [0.17, 1.25, 2.25, 0.07], [-0.5, 1.06, 1.95, -0.22], [0.5, 1.1, 1.95, 0.22], [-0.84, 0.86, 1.7, -0.34], [0.84, 0.88, 1.7, 0.34]];
/** How many heads this hydra shows (1..NH). */
export function hydraHeads(c) { const n = c && c.data ? Number(c.data.heads) : NaN; return Number.isFinite(n) ? Math.max(1, Math.min(NH, Math.round(n))) : 7; }

export default {
  materials: {
    scale: { lib: 'scales', rough: 0.38, metal: 0.05, rim: 0xc8e0b0, warm: 0x4a5a20 }, frill: { lib: 'leather', side: 2, rough: 0.5 }, horn: { lib: 'bone', rough: 0.4 },
    eye: { kind: 'glow', boost: 1.6 }, venom: { kind: 'glow', boost: 1.0 },
  },
  build(rb, def) {
    const Hs = def.height * 0.33, L = Hs * 1.7;
    Q = quadSpec(Hs, L, {
      chest: [Hs * 0.42, Hs * 0.4], barrel: [Hs * 0.46, Hs * 0.4], hip: [Hs * 0.36, Hs * 0.33], legX: [Hs * 0.4, Hs * 0.36], bellyY: Hs * 0.72, chestY: Hs * 0.78, hipY: Hs * 0.76,
      neck: { len: Hs * 0.5, ang: 0.9, r0: [Hs * 0.3, Hs * 0.3], r1: [Hs * 0.3, Hs * 0.3], n: 1, arch: 0 },
      tail: { len: Hs * 2.6, n: TN, droop: 0.26, r: Hs * 0.26 },
      legF: { sh: Hs * 0.17, el: Hs * 0.14, fo: Hs * 0.12, ca: Hs * 0.1, cn: Hs * 0.09, fe: Hs * 0.1 },
      legH: { th: Hs * 0.19, st: Hs * 0.14, ga: Hs * 0.115, ho: Hs * 0.1, cn: Hs * 0.09, fe: Hs * 0.1 },
    });
    rb.uvScale = 0.4;
    quadSkeleton(rb, Q);
    const j = Q.j, T = Q.tail, tb = Q.tailBase;
    const green = def.color, pale = def.accent, dark = mix(def.color, 0x141c16, 0.6), belly = mix(def.accent, 0xc9c49a, 0.5);
    const base = organic({ dark: 0.5, light: 1.2, mottle: 0.22, freq: 0.8, belly: belly.getHex(), bellyK: 0.85 });
    const scales = (c, i) => { c.lerp(dark, sat(i.ny * 1.2 - 0.3) * 0.55); base(c, i); c.multiplyScalar(0.74 + 0.32 * Math.abs(Math.sin(i.x * 7.5 / Hs * 3 + i.z * 4 / Hs * 3) * Math.sin(i.y * 9 / Hs * 3 + i.z * 6 / Hs * 3))); };
    quadBody(rb, Q, { slot: 'scale', col: green, colFn: scales, seg: 16, neck: false });
    rb.sym(() => {
      rb.ball('scale', [j.fS[0] * 0.9, Q.chestY, L * 0.42], [Hs * 0.2, Hs * 0.3, Hs * 0.3], 'chestB', { col: green, colFn: scales, seg: 9, rings: 6 });
      rb.ball('scale', [j.hH[0] * 0.88, Q.hipY - Hs * 0.03, -L * 0.47], [Hs * 0.2, Hs * 0.3, Hs * 0.32], ['hipsB', 'h0L', 0.3], { col: green, colFn: scales, seg: 9, rings: 6 });
      paw(rb, 'scale', j.fF[0], j.fF[1], j.fF[2], Hs * 0.17, ['f2L', 'f3L'], green, scales, { slot: 'horn', col: 0x1c1a14, len: 0.3 });
      paw(rb, 'scale', j.hF[0], j.hF[1], j.hF[2] - Hs * 0.02, Hs * 0.17, ['h2L', 'h3L'], green, scales, { slot: 'horn', col: 0x1c1a14, len: 0.3 });
    });
    // a swollen shoulder hump where the seven necks root
    const hub = [0, Q.chestY + Hs * 0.22, L * 0.5];
    rb.ball('scale', hub, [Hs * 0.52, Hs * 0.44, Hs * 0.5], 'chestB', { col: green, colFn: scales, seg: 14, rings: 8 });
    // tail
    const tdz = -Math.sqrt(1 - T.droop * T.droop), tp = (t) => [0, tb[1] - T.droop * T.len * t, tb[2] + tdz * T.len * t];
    const tr = [R(0, Q.hipY, -L * 0.5, Q.hip[0] * 0.9, Q.hip[1] * 0.9, 'hipsB')];
    for (let i = 0; i <= TN; i++) { const p = tp(i / TN); tr.push(R(p[0], p[1], p[2], T.r * Math.pow(1 - i / TN, 1.1) + Hs * 0.02, null, 'tl' + Math.min(TN - 1, i))); }
    rb.tube('scale', tr, { col: green, colFn: scales, seg: 12, sub: 2, up: [0, 1, 0], capA: 'none', capB: 'point' });
    for (let i = 0; i < 9; i++) { const t = i / 8, z = lerp(L * 0.3, -L * 0.6, t); tuft(rb, 'horn', [0, lerp(Q.chestY + Q.chest[1] * 0.95, Q.hipY + Q.hip[1] * 0.92, t), z], [0, 1, -0.5], Hs * 0.22, Hs * 0.055, t < 0.3 ? 'chestB' : t < 0.7 ? 'body' : 'hipsB', dark, null, -0.1); }
    for (let i = 1; i < 12; i++) { const t = i / 13, p = tp(t); tuft(rb, 'horn', [0, p[1] + T.r * Math.pow(1 - t, 1.1) * 0.9, p[2]], [0, 1, -0.6], Hs * 0.2 * (1 - t * 0.6), Hs * 0.045, 'tl' + Math.min(TN - 1, Math.floor(t * TN)), dark, null, -0.1); }
    // seven necks and heads
    const hl = Hs * 0.5;
    for (let k = 0; k < NH; k++) {
      const [yaw, el, lenK, bx] = FAN[k], len = lenK * Hs, d = [Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el)];
      const p0 = [hub[0] + bx * Hs, hub[1] + Hs * 0.12 - Math.abs(bx) * Hs * 0.3, hub[2] + Hs * 0.12], at = (t) => [p0[0] + d[0] * len * t, p0[1] + d[1] * len * t, p0[2] + d[2] * len * t];
      for (let i = 0; i < NB; i++) { const p = at(i / NB); rb.bone('n' + k + '_' + i, i ? 'n' + k + '_' + (i - 1) : 'chestB', p[0], p[1], p[2]); }
      const e = at(1);
      rb.bone('hd' + k, 'n' + k + '_' + (NB - 1), e[0], e[1], e[2]);
      const r0 = Hs * (0.2 - Math.abs(bx) * 0.08), r1 = Hs * 0.095, rings = [R(p0[0] - d[0] * Hs * 0.3, p0[1] - d[1] * Hs * 0.3, p0[2] - d[2] * Hs * 0.3, r0 * 1.2, null, 'chestB')];
      for (let i = 0; i <= NB; i++) { const p = at(i / NB); rings.push(R(p[0], p[1], p[2], lerp(r0, r1, Math.pow(i / NB, 0.8)), null, i === NB ? 'hd' + k : 'n' + k + '_' + i)); }
      // up-hint perpendicular to the neck so the pale throat faces forward/down
      const upv = [-d[0] * d[1], 1 - d[1] * d[1], -d[2] * d[1]];
      rb.tube('scale', rings, { col: green, seg: 9, sub: 2, up: upv, capA: 'none', capB: 'flat', colFn: (c, i) => { c.lerp(belly, sat(Math.sin(i.a) * -1.6 - 0.5) * 0.85); c.lerp(dark, sat(Math.sin(i.a) * 1.4 - 0.4) * 0.5); const ph = i.t * (30 + 24 * i.t), dia = Math.abs(Math.sin(ph + i.a * 2.5) * Math.sin(ph - i.a * 2.5)); c.multiplyScalar((0.7 + 0.38 * Math.sqrt(dia)) * (0.75 + 0.3 * (i.ny * 0.5 + 0.5))); } });   // diamond scales, finer toward the head
      for (let i = 1; i < 9; i++) { const t = i / 9.5, p = at(t), rr = lerp(r0, r1, Math.pow(t, 0.8)); tuft(rb, 'horn', [p[0] + upv[0] * rr * 0.85, p[1] + upv[1] * rr * 0.85, p[2] + upv[2] * rr * 0.85], [upv[0] + d[0] * -0.5, upv[1] + d[1] * -0.5, upv[2] + d[2] * -0.5], Hs * 0.1, Hs * 0.028, 'n' + k + '_' + Math.min(NB - 1, Math.floor(t * NB)), dark, null, 0); }
      // head pitched to look forward and a little down from wherever its neck stands
      rb.at(e, [el * 0.0 + 0.35, yaw * 0.5, 0], () => {
        beastHead(rb, { head: 'hd' + k, jaw: 'jw' + k, slot: 'scale', col: green, colFn: base, L: hl, sk: Hs * 0.13, skH: Hs * 0.095, mz: Hs * 0.1, mzH: Hs * 0.062, nose: Hs * 0.07, noseH: Hs * 0.045, drop: Hs * 0.015,
          muzzleCol: mix(green, dark, 0.3), jawCol: belly, seg: 8, brow: dark,
          eye: { slot: 'eye', col: [1.5, 2.2, 0.35], r: Hs * 0.026, x: Hs * 0.1, y: Hs * 0.07, z: hl * 0.32 },
          teeth: { slot: 'horn', col: 0xdcd6b4, n: 5, len: Hs * 0.045, fang: 2 }, mouth: { slot: 'venom', col: [0.35, 0.75, 0.12] } });
        rb.sym(() => {
          for (let f = 0; f < 3; f++) rb.vane('frill', [Hs * 0.11, Hs * (0.05 - f * 0.05), -Hs * 0.02], [0.8, 0.4 - f * 0.35, -0.5], Hs * (0.3 - f * 0.03), Hs * 0.15, [0, 1, 0.4], 'hd' + k, { col: mix(green, 0x8a3a2a, 0.55), tip: dark, pointed: 1 });
          tuft(rb, 'horn', [Hs * 0.07, Hs * 0.09, -Hs * 0.02], [0.4, 0.7, -1], Hs * 0.22, Hs * 0.035, 'hd' + k, 0x2a281c, null, 0);
        });
      });
    }
    return { Q, anchor: 'hd0', anchorOff: [0, 0, hl], ringR: Hs * 1.6, stride: [Hs * 1.1, Hs * 1.9], dieTime: 5, linger: 4, fadeTime: 3.5, headH: def.height, slope: L * 0.5, blend: 3.5, turnRate: 3.5 };
  },

  animate(rig, A) {
    const b = rig.b, w = A.w, t = A.t, sd = A.seed, live = 1 - w.die;
    quadAnimate(rig, A, Q, { gallop: false, tailAmp: 0, swingW: 0.26, swingR: 0.4, fold: 0.7, breath: 0.8, lieDrop: 0.36 });
    const H = rig._hy || (rig._hy = FAN.map((f, k) => ({ nk: chainOf(rig, 'n' + k + '_', NB), hd: b['hd' + k], jw: b['jw' + k], yaw: f[0], el: f[1] })));
    const tl = chainOf(rig, 'tl', TN);
    wave(tl, t, 0.07 * live, 0.9, 0.7, 'y', 1.1); wave(tl, t + 2, 0.02 * live, 0.7, 0.5, 'x', 1.08, 0.035);
    const cast = w.cast * live, roar = w.roar * live, loc = sat(w.walk + w.run);
    // heads shown: ease toward data.heads (a new neck sprouts, a lost one withers to its stump)
    const want = hydraHeads(A.c), hk = rig._hk || (rig._hk = FAN.map((f, k) => (k < want ? 1 : 0)));
    const ek = 1 - Math.exp(-Math.max(0, A.dt) * 2.2);
    for (let k = 0; k < NH; k++) hk[k] += ((k < want ? 1 : 0) - hk[k]) * ek;
    for (let k = 0; k < NH; k++) {
      const h = H[k], nk = h.nk, o = k * 1.93 + sd * 7, side = Math.sign(h.yaw);
      const vis = hk[k];
      if (vis < 0.002) { nk[0].scale.setScalar(0.001); continue; }
      if (vis < 0.999) { const g = vis * vis * (3 - 2 * vis); nk[0].scale.setScalar(Math.max(0.001, g)); nk[0].rotation.x += (1 - g) * 0.6; }
      // each neck holds a cobra's S (low links lean back, high links arch forward) and weaves on its own clock
      let rear = 0, lunge = 0, jaw = 0.08 + 0.1 * Math.max(0, Math.sin(t * 0.7 + o * 2));
      if (w.attack > 0.001) { // rolling volley: every neck rears, whips down at the target and recovers, one after another
        const p = (A.at / ATTACK_T + k / NH * 0.62) % 1;
        rear = w.attack * win(p, 0.0, 0.14, 0.2, 0.28); lunge = w.attack * win(p, 0.2, 0.3, 0.42, 0.7);
        jaw += w.attack * (0.75 * win(p, 0.05, 0.2, 0.3, 0.34) + 0.1);
      }
      const track = (0.35 + 0.65 * lunge);
      for (let i = 0; i < NB; i++) {
        const u = i / (NB - 1);
        nk[i].rotation.y += (Math.sin(t * (0.5 + 0.07 * k) - i * 0.7 + o) * 0.1 * live * (1 - lunge) + A.lookYaw * 0.22 * track * live - side * 0.05 * lunge * Math.abs(h.yaw)) + side * 0.07 * roar - h.yaw * 0.1 * cast;
        nk[i].rotation.x += (Math.sin(t * (0.42 + 0.05 * k) - i * 0.8 + o * 1.7) * 0.07 + lerp(-0.2, 0.26, u)) * live * (1 - lunge)
          - 0.13 * rear + (0.3 - (1.2 - h.el) * 0.12) * lunge - A.lookPitch * 0.12 * lunge + 0.1 * loc * u - 0.1 * roar + lerp(-0.05, 0.22, u) * cast + (0.2 + 0.05 * (k % 3)) * w.sleep + 0.02 * w.run;
        nk[i].rotation.z += Math.sin(t * 0.33 + o) * 0.03 * live;
      }
      h.hd.rotation.x += (-0.25 * (1 - lunge) - 0.25 * rear + 0.1 * lunge) * live - 0.3 * roar - 0.5 * w.sleep; h.hd.rotation.y += Math.sin(t * 0.8 + o) * 0.18 * w.idle + A.lookYaw * 0.25 * live;
      h.hd.rotation.z += Math.sin(t * 0.6 + o * 3) * 0.12 * w.idle;
      h.jw.rotation.x += (jaw + 0.6 * roar * (0.8 + 0.2 * Math.sin(t * 25 + o)) + 0.5 * cast) * live + 0.25 * w.die;
      if (w.die > 0.001) { // the necks fall one by one
        const fall = ss(k * 0.1, k * 0.1 + 0.35, A.die) * w.die;
        for (let i = 0; i < NB; i++) { nk[i].rotation.x += fall * (0.33 - (1.2 - h.el) * 0.16); nk[i].rotation.y += fall * side * 0.08; nk[i].rotation.z += fall * 0.05 * (k % 2 ? 1 : -1); }
      }
    }
  },

  fx(rig, A, fx) {
    const H = rig._hy, w = A.w, s = A.scale;
    if (!H) return;
    // plague breath: slow green motes rolling out of every mouth during "cast"; a few drip at rest
    let n = A.dt * (w.cast * 70 + w.roar * 16 + 1.2) * (1 - w.die);
    while (n > 0) {
      if (n < 1 && Math.random() > n) break;
      n -= 1;
      const hk = rig._hk, k = (Math.random() * NH) | 0;
      if (hk && hk[k] < 0.5) continue;
      const h = H[k];
      fx.world(h.jw, _v, 0, -0.1, Q.Hs * 0.3); fx.dir(h.hd, _d, 0, -0.15, 1);
      const v = (w.cast > 0.2 ? 3 + Math.random() * 5 : 0.4) * s;
      fx.sparks.emit(_v.x, _v.y, _v.z, _d.x * v + (Math.random() - 0.5) * 1.5 * s, _d.y * v + (Math.random() - 0.5) * s, _d.z * v + (Math.random() - 0.5) * 1.5 * s, 1.2 + Math.random() * 1.6, (0.25 + Math.random() * 0.5) * s, 0.45, 1.0, 0.18, 0.4 * s, 1.4, 1.5);
    }
  },
};
