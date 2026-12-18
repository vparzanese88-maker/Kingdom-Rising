// KRAKEN — the deep made flesh. Model origin is the SEA SURFACE: a vast mottled mantle breaks the water with
// two lamp-like eyes at the waterline, ringed by eight suckered arms that rise, coil and slam down.
// Designed to read from the god's-eye view: mantle, eyes, the ring of arms and the foam where each breaks surface.
import { R, lerp } from './builder.js';
import { organic, mix } from './humanoid.js';
import { ss, win, sat, TAU } from './anim.js';
import * as THREE from 'three';

const NT = 8, TB = 8, ATTACK_T = 3.4, _v = new THREE.Vector3();

export default {
  materials: {
    // wet, deep red-brown and purple flesh (not a glossy pool toy): a rim and warm, light-through-flesh shadows
    hide: { lib: 'skin', rough: 0.45, metal: 0.0, rim: 0xc8a494, warm: 0x7a2a2a }, eye: { kind: 'glow', boost: 1.4 }, pupil: { lib: 'obsidian', rough: 0.08 },
    foam: { kind: 'mist', opacity: 0.6 },
  },
  build(rb, def) {
    const u = def.height / 30;
    rb.uvScale = 0.5;
    const mk = 1 + 0.9 * sat((rb.detail - 0.9) / 0.5);   // the 13 m mantle gets more segments as detail rises (hero, ultra)
    const teal = mix(0x4a1c1e, 0x2e1830, 0.4), pale = mix(0xd8b4a4, 0xe8d0c4, 0.3), deep = mix(0x3b1e3a, 0x120810, 0.55), rust = mix(0x7a3024, 0x5a2430, 0.3);
    const base = organic({ dark: 0.5, light: 1.25, mottle: 0.3, freq: 0.22 / u, belly: mix(pale, 0xd8c8c0, 0.4).getHex(), bellyK: 0.7 });
    // chromatophore blotches over the back
    const hideFn = (c, i) => { const k = Math.sin(i.x * 0.9 / u + Math.sin(i.z * 0.7 / u) * 2) * Math.sin(i.z * 1.1 / u + i.y * 0.6 / u); c.lerp(rust, sat(k * 1.5 - 0.5) * 0.55); c.lerp(deep, sat(-k * 1.5 - 0.6) * 0.5); base(c, i); };
    rb.bone('root', null, 0, 0, 0);
    rb.bone('mantle', 'root', 0, -1 * u, -1 * u);
    rb.bone('crown', 'mantle', 0, 7 * u, -7 * u);
    // mantle: a great leaning bulb, fins at the tip
    rb.tube('hide', [R(0, -7 * u, 5 * u, 4.2 * u, 3.6 * u, 'mantle'), R(0, -2.5 * u, 3.6 * u, 6.2 * u, 5.2 * u, 'mantle'), R(0, 2.5 * u, 0.5 * u, 6.8 * u, 5.8 * u, 'mantle'), R(0, 6.5 * u, -4 * u, 6.0 * u, 5.2 * u, ['mantle', 'crown', 0.5]),
      R(0, 9.5 * u, -9 * u, 4.2 * u, 3.8 * u, 'crown'), R(0, 11 * u, -13.5 * u, 2.0 * u, 1.9 * u, 'crown'), R(0, 11.4 * u, -16 * u, 0.5 * u, 0.5 * u, 'crown')], { col: teal, colFn: hideFn, seg: Math.round(20 * mk), sub: Math.round(4 * mk), up: [0, 0.8, 0.6], noise: 0.25 * u, noiseFreq: 0.3 / u });
    rb.sym(() => {
      rb.vane('hide', [3.2 * u, 10.2 * u, -10.5 * u], [0.85, 0.1, -0.5], 6.5 * u, 5.5 * u, [0.3, 0.2, 0.93], 'crown', { col: teal, tip: deep, colFn: hideFn });
      // eyes: huge, gold, slit-pupilled, sunk in fleshy sockets set wide just above the waterline
      const ex = 5.0 * u, ey = 1.75 * u, ez = 4.0 * u, nl = Math.hypot(0.78, 0.62), nx = 0.78 / nl, nz = 0.62 / nl, yaw = Math.atan2(nx, nz);
      rb.ball('hide', [4.4 * u, 1.6 * u, 3.4 * u], [1.8 * u, 1.85 * u, 1.8 * u], 'mantle', { col: deep, colFn: base, seg: 12, rings: 7 });
      rb.ball('eye', [ex, ey, ez], [1.3 * u, 1.3 * u, 1.3 * u], 'mantle', { col: [1.5, 1.05, 0.25], seg: 16, rings: 9, colFn: (c, i) => { c.multiplyScalar(0.55 + 0.45 * sat(1.2 - Math.hypot(i.y - ey, (i.x - ex) * nz - (i.z - ez) * nx) / (1.3 * u))); } });
      rb.ball('pupil', [ex + nx * 1.22 * u, ey, ez + nz * 1.22 * u], [0.62 * u, 0.13 * u, 0.22 * u], 'mantle', { col: 0x040404, seg: 8, rings: 4, rot: [0, yaw, 0] });
      // fleshy lids: a thick ring round the eye, heavier above (a brooding brow), with a crease
      rb.torus('hide', 1.32 * u, 0.42 * u, 'mantle', { at: [ex + nx * 0.82 * u, ey + 0.08 * u, ez + nz * 0.82 * u], rot: [Math.PI / 2, yaw, 0], order: 'YXZ', seg: 20, tseg: 7, squash: [1.12, 0.92], col: deep, colFn: (c, i) => { base(c, i); c.multiplyScalar(0.75 + 0.35 * sat((i.y - ey) / u)); } });
      rb.tube('hide', [R(3.7 * u, 3.0 * u, 4.4 * u, 0.7 * u, 0.55 * u, 'mantle'), R(5.2 * u, 3.25 * u, 4.6 * u, 0.85 * u, 0.6 * u, 'mantle'), R(6.4 * u, 2.7 * u, 3.0 * u, 0.6 * u, 0.45 * u, 'mantle')], { col: deep, colFn: base, seg: 8, sub: 3 }); // brow fold
    });
    // arms: straight up in the bind pose; the animation leans and coils them. Suckers (pale) on the −Z face in bind,
    // which the per-arm yaw turns toward the mantle.
    const arms = [];
    for (let k = 0; k < NT; k++) {
      const az = (k + 0.5) / NT * TAU, long = k % 2 === 0, rad = (long ? 15.5 : 12.5) * u, bx = Math.sin(az) * rad, bz = Math.cos(az) * rad + 1.5 * u, len = (long ? 36 : 30) * u, y0 = -12 * u, r0 = (long ? 1.75 : 1.5) * u;
      for (let i = 0; i < TB; i++) rb.bone('t' + k + '_' + i, i ? 't' + k + '_' + (i - 1) : 'root', bx, y0 + len * i / TB, bz, 'YXZ');
      const rings = [];
      for (let i = 0; i <= TB; i++) { const t = i / TB, club = long && i === TB - 1 ? 0.3 : 0; rings.push(R(bx, y0 + len * t, bz, r0 * (Math.pow(1 - t, 0.8) * 0.95 + 0.06 + club), null, 't' + k + '_' + Math.min(TB - 1, i))); }
      rb.tube('hide', rings, { col: teal, seg: 12, sub: 3, up: [0, 0, -1], capA: 'none', capB: 'round', shape: (ang) => { const sn = Math.sin(ang); return sn > 0 ? 1 - 0.3 * Math.pow(sn, 1.5) : 1; },   // flat underside
        colFn: (c, i) => { const under = sat(Math.sin(i.a) * 1.6 - 0.4); c.lerp(pale, under * 0.8); if (under <= 0.5) { const kk = Math.sin(i.t * 31 + k) * Math.sin(i.a * 3 + k); c.lerp(rust, sat(kk * 1.5 - 0.4) * 0.5); } c.multiplyScalar(0.62 + 0.5 * (i.ny * 0.5 + 0.5)); } });
      // suckers: a zigzag double row of cupped discs on the flat underside, one every ~1.5 m, skinned along the arm
      const step = 2.2 * u / Math.pow(Math.min(1, rb.detail), 2), n = rb.detail < 0.6 ? 0 : Math.floor(len * 0.93 / step);
      for (let j = 1; j < n; j++) {
        const t = j * step / len, rr = r0 * (Math.pow(1 - t, 0.8) * 0.95 + 0.06), f = t * TB, i0 = Math.min(TB - 1, Math.floor(f)), i1 = Math.min(TB - 1, i0 + 1), side = j % 2 ? 1 : -1;
        const rs = rr * 0.4;
        if (rs < 0.12 * u) break;
        rb.ball('hide', [bx + side * rr * 0.3, y0 + len * t, bz - rr * 0.68], [rs, rs * 0.9, rs * 0.42], ['t' + k + '_' + i0, 't' + k + '_' + i1, f - i0 < 0.5 ? 0 : (f - i0 - 0.5) * 2 * (i1 !== i0 ? 1 : 0)],
          { col: pale, seg: 9, rings: 3, fixed: true, colFn: (c, i) => { const cup = sat((-i.nz - 0.7) * 4); c.lerp(rust, cup * 0.6).multiplyScalar(1 - 0.45 * cup); } });   // a cupped, darker mouth
      }
      arms.push([bx, bz, az]);
      // foam where the arm breaks the surface
      rb.lathe('foam', [[r0 * 0.9, 0.12 * u], [r0 * 1.6, 0.14 * u], [r0 * 3.2, 0.1 * u]], 'root', { at: [bx, 0, bz], seg: 14, capA: 'none', capB: 'none', col: 0xeaf6ff, colFn: (c, i) => (1 - i.t) * (0.55 + 0.45 * Math.sin(i.a * 5 + k)) });
    }
    rb.lathe('foam', [[7.2 * u, 0.15 * u], [9.5 * u, 0.18 * u], [14 * u, 0.1 * u]], 'root', { at: [0, 0, 0.5 * u], seg: 28, capA: 'none', capB: 'none', squash: [1, 1.15], col: 0xeaf6ff, colFn: (c, i) => (1 - i.t) * (0.5 + 0.5 * Math.sin(i.a * 9)) * 0.8 });
    return { arms, anchor: 'mantle', anchorOff: [0, 6 * u, 3 * u], ringR: 20 * u, stride: [20 * u, 30 * u], dieTime: 7, linger: 1, fadeTime: 3, headH: 12 * u, blend: 2.5, turnRate: 1.6, wade: 0 };
  },

  animate(rig, A, def, info) {
    const b = rig.b, w = A.w, t = A.t, sd = A.seed, live = 1 - w.die, u = def.height / 30;
    const T = rig._arms || (rig._arms = info.arms.map((a, k) => ({ ch: Array.from({ length: TB }, (_, i) => b['t' + k + '_' + i]), yaw: Math.atan2(a[0], a[1] - 1.5 * u), az: a[2] })));
    // mantle: slow breathing swell, bobbing in the swell; rises on the roar, lists and sinks on death
    const swell = Math.sin(t * 0.5 + sd * 5);
    b.mantle.scale.set(1 + 0.03 * swell, 1 - 0.02 * swell, 1 + 0.03 * swell);
    b.mantle.position.y += (0.6 * swell + 4.5 * w.roar - 5.5 * w.sleep + 1.5 * w.attack) * u; b.mantle.rotation.x += 0.03 * Math.sin(t * 0.37) - 0.18 * w.roar + 0.12 * sat(w.swim + w.walk + w.run);
    b.crown.rotation.x += 0.06 * Math.sin(t * 0.6 + 1) + 0.1 * w.roar; b.crown.rotation.y += 0.07 * Math.sin(t * 0.43);
    b.mantle.rotation.y += A.lookYaw * 0.25 * live;
    const sink = w.die * ss(0.15, 1, A.die);
    A.rootY += -16 * u * sink; A.rootRoll += 0.35 * w.die * ss(0, 0.5, A.die); A.rootPitch += -0.2 * w.die * ss(0, 0.6, A.die);
    const moving = sat(w.swim + w.walk + w.run);
    for (let k = 0; k < NT; k++) {
      const a = T[k], ch = a.ch, o = k * 2.4 + sd * 9;
      ch[0].rotation.y = a.yaw; // local +Z now points away from the mantle: +x leans the arm outward, −x curls it home
      // how far the arm stands out of the water, and its pose, by behaviour
      let rise = 0.32 + 0.2 * Math.sin(t * 0.21 + o) * w.idle - 0.3 * w.sleep, lean = 0.05 + 0.04 * Math.sin(t * 0.3 + o), curl = 0.3 + 0.12 * Math.sin(t * 0.4 + o * 1.3), slam = 0;
      if (w.attack > 0.001) { // arms tower up, then come down flat across the water in pairs
        const p = (A.at / ATTACK_T + (k % 4) * 0.21) % 1, up = win(p, 0.0, 0.3, 0.42, 0.5), down = win(p, 0.42, 0.52, 0.66, 0.95);
        rise += w.attack * (0.6 * up + 0.5 * down); curl += w.attack * (-0.25 * up - 0.3 * down); slam = w.attack * down; lean += w.attack * (-0.03 * up);
      }
      if (w.roar > 0.001) { rise += 0.55 * w.roar; lean += 0.09 * w.roar; curl -= 0.22 * w.roar; }
      if (w.cast > 0.001) { rise += 0.4 * w.cast; }
      rise -= 0.5 * sink;
      // trailing arms stream behind when it swims
      const back = Math.cos(a.az), trail = moving * (0.06 + 0.05 * -back);
      ch[0].position.y += (rise - 0.32) * 14 * u;
      for (let i = 0; i < TB; i++) {
        const v = i / (TB - 1);
        ch[i].rotation.x += (lean + (i > 1 ? 1 : 0) * (0.2 * slam) + trail * -back + Math.sin(t * 0.7 - i * 0.6 + o) * 0.05 * live + (i >= 4 ? -curl * (0.5 + v) : 0.02) * (1 - slam * 0.8)) * (1 - 0.5 * w.die) + 0.1 * w.die * v;
        ch[i].rotation.z += (Math.sin(t * 0.5 - i * 0.5 + o * 2) * 0.06 + w.cast * 0.22 * Math.sin(t * 2.2 - i * 0.5 + k * 0.8)) * live + trail * Math.sin(a.az) * 0.6;
      }
    }
  },

  fx(rig, A, fx, def, info) {
    const w = A.w, s = A.scale, u = def.height / 30 * s, T = rig._arms;
    if (!T) return;
    // spray: thrown up where slamming arms hit, a little where idle arms break the surface
    for (let k = 0; k < NT; k++) {
      let burst = 0;
      if (w.attack > 0.001) { const p = (A.at / ATTACK_T + (k % 4) * 0.21) % 1; burst = w.attack * win(p, 0.5, 0.54, 0.6, 0.7); }
      let n = A.dt * (burst * 90 + 0.8 + 6 * w.roar) * (1 - w.die);
      if (n <= 0) continue;
      const bone = T[k].ch[burst > 0.05 ? 5 : 1];
      while (n > 0) {
        if (n < 1 && Math.random() > n) break;
        n -= 1;
        fx.world(bone, _v, (Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3);
        const up = (burst > 0.05 ? 9 + Math.random() * 12 : 2 + Math.random() * 3) * u;
        fx.sparks.emit(_v.x, Math.max(_v.y * 0.15, 0.3 * u) , _v.z, (Math.random() - 0.5) * 8 * u, up, (Math.random() - 0.5) * 8 * u, 0.9 + Math.random() * 0.9, (0.5 + Math.random() * 0.8) * u, 0.5, 0.62, 0.7, 14 * u, 0.4);
      }
    }
  },
};
