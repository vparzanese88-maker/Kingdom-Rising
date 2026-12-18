// The gods' attributes — thunderbolt, sceptre, trident, sheaf, spear and shield, lyre, bow and quiver, sword, mirror,
// hammer, caduceus, bident — modelled at human scale in the GRIP FRAME of the hand that holds them:
//   origin  centre of the closed fist
//   +Y      along the shaft toward the thumb side ("up" when the fist is held thumb-up)
//   +X      the way the knuckles point            +Z  out of the palm
// Each builder receives add(geometry, finish, localMatrix) and the finish table.
import * as THREE from 'three';
import { shapes as K, xf, along } from './kit.js';

const TAU = Math.PI * 2;
const GROUND = -1.2; // long shafts run down to the god's feet (and into the cloud sea)

function shaft(add, finish, y0, y1, r, rings = 0, ringFinish = null) {
  add(K.rod(r, r * 0.92, 10), finish, along([0, y0, 0], [0, y1, 0]));
  for (let i = 1; i <= rings; i++) {
    const y = y0 + ((y1 - y0) * i) / (rings + 1);
    add(K.torus(r * 1.25, r * 0.45, 12, 6), ringFinish || finish, xf([0, y, 0]));
  }
}

/** a fan of feathers lying in the XY plane, pointing +X, attached at the origin */
function wing(add, finish, len, n = 6, spread = 1.1, m = null) {
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const a = -0.25 + spread * t;
    const l = len * (1 - 0.45 * t);
    const local = xf([0, 0, 0.002 * i], [0, 0, a - Math.PI / 2], 1);
    add(K.leaf(l, len * 0.2, 0.2), finish, m ? new THREE.Matrix4().multiplyMatrices(m, local) : local);
  }
}

export const PROPS = {
  /** Zeus' keraunos: a gripped bar flowering at both ends into a bud of twisted flames, wreathed in lightning. */
  thunderbolt(add, f, pal) {
    const core = f.glow(0xf4f8ff, 1.5), flame = { ...f.gold, glow: 0.45 }, arc = f.glow(pal.aura, 2.2);
    add(K.lathe([[0.011, -0.07], [0.019, -0.045], [0.014, 0], [0.019, 0.045], [0.011, 0.07]], 12), f.gold);
    for (const s of [1, -1]) {
      add(K.torus(0.02, 0.006, 12, 6), f.gold, xf([0, 0.07 * s, 0]));
      add(K.cone(0.017, 0.27, 8), core, xf([0, 0.07 * s, 0], [s > 0 ? 0 : Math.PI, 0, 0]));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + (s > 0 ? 0 : 0.6);
        const pts = [];
        for (let k = 0; k <= 5; k++) {
          const t = k / 5, r = 0.015 + 0.055 * Math.sin(t * Math.PI) * (1 - 0.25 * t), aa = a + t * 1.4;
          pts.push([Math.cos(aa) * r, s * (0.075 + 0.2 * t), Math.sin(aa) * r]);
        }
        add(K.tube(pts, (t) => 0.012 * (1 - 0.8 * t) + 0.002, 14, 5), flame);
      }
    }
    // crackling filaments around the bolt
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let j = 0; j < 4; j++) {
      const pts = [], a0 = rnd() * TAU;
      for (let k = 0; k <= 9; k++) { const t = k / 9, r = 0.05 + 0.05 * rnd(), a = a0 + t * 2.2 + (rnd() - 0.5) * 1.2; pts.push([Math.cos(a) * r, -0.3 + 0.6 * t + (rnd() - 0.5) * 0.04, Math.sin(a) * r]); }
      add(K.tube(pts, 0.0035, 27, 4), arc);
    }
  },

  /** A tall sceptre. o.finial: 'eagle' (Zeus) | 'lotus' (Hera). */
  sceptre(add, f, pal, o = {}) {
    const top = 0.74;
    shaft(add, f.gold, GROUND, top, 0.0135, 5, f.trim);
    add(K.lathe([[0.014, 0], [0.03, 0.012], [0.02, 0.03], [0.026, 0.05], [0.014, 0.065]], 12), f.gold, xf([0, top, 0]));
    if (o.finial === 'eagle') {
      // an eagle alighting, wings raised; it looks the way the knuckles point
      const m = xf([0, top + 0.07, 0]);
      const at = (l) => new THREE.Matrix4().multiplyMatrices(m, l);
      add(K.ball(1, 10, 8), f.gold, at(xf([0, 0.05, 0], [0, 0, 0.35], [0.03, 0.052, 0.034])));
      add(K.ball(0.019, 8, 6), f.gold, at(xf([0.02, 0.108, 0])));
      add(K.cone(0.008, 0.026, 6), f.gold, at(xf([0.034, 0.106, 0], [0, 0, -Math.PI / 2 - 0.35])));
      for (const s of [1, -1]) wing(add, f.gold, 0.2, 7, 1.0, at(xf([-0.004, 0.066, 0.022 * s], [0, -s * Math.PI / 2, 0])));
      for (let i = -1; i <= 1; i++) add(K.leaf(0.085, 0.03, 0.1), f.gold, at(xf([-0.018, 0.03, 0], [0.25 * i, 0, 2.4])));
    } else {
      // lotus bud between unfurling sepals, crowned with a pomegranate
      add(K.lathe([[0.012, 0], [0.036, 0.03], [0.044, 0.07], [0.03, 0.115], [0.008, 0.15]], 14), f.gold, xf([0, top + 0.06, 0]));
      for (let i = 0; i < 6; i++) add(K.leaf(0.1, 0.04, 0.3), f.trim, xf([0, top + 0.062, 0], [0.6, (i / 6) * TAU, 0]));
      add(K.ball(0.021, 10, 8), f.paint(0x8f2338, 0.4), xf([0, top + 0.225, 0]));
      for (let i = 0; i < 5; i++) add(K.cone(0.004, 0.014, 4), f.gold, xf([Math.cos(i * 1.2566) * 0.008, top + 0.243, Math.sin(i * 1.2566) * 0.008], [Math.sin(i * 1.2566) * 0.3, 0, -Math.cos(i * 1.2566) * 0.3]));
    }
  },

  /** Poseidon's trident: sea-green bronze, three barbed tines spread across the palm (Z). */
  trident(add, f, pal) {
    const metal = f.metal(0x4e8f88, 0.34), bright = f.metal(pal.trim, 0.2);
    shaft(add, metal, GROUND, 0.78, 0.0155, 4, bright);
    add(K.lathe([[0.016, 0], [0.03, 0.02], [0.02, 0.05]], 10), bright, xf([0, 0.76, 0]));
    add(K.tube([[0, 0.97, -0.17], [0, 0.86, -0.15], [0, 0.8, -0.07], [0, 0.79, 0], [0, 0.8, 0.07], [0, 0.86, 0.15], [0, 0.97, 0.17]], 0.0135, 26, 7), metal);
    const head = (z, y0, y1) => {
      add(K.rod(0.012, 0.01, 7), metal, along([0, y0, z], [0, y1, z]));
      add(K.cone(0.034, 0.12, 4), bright, xf([0, y1, z], [0, Math.PI / 4, 0], [0.35, 1, 1]));
      for (const s of [1, -1]) add(K.cone(0.012, 0.06, 4), bright, xf([0, y1 + 0.012, z + s * 0.02], [s * 2.6, 0, 0], [0.4, 1, 1]));
    };
    head(0, 0.79, 1.14); head(-0.17, 0.96, 1.07); head(0.17, 0.96, 1.07);
  },

  /** Demeter's sheaf of ripe wheat, bound with a gold cord. */
  sheaf(add, f) {
    const straw = f.paint(0xd2b055, 0.75), ear = { ...f.paint(0xe3bf52, 0.6), glow: 0.07 };
    let seed = 11;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 34; i++) {
      const a = rnd() * TAU, rr = Math.sqrt(rnd());
      const r0 = 0.03 * rr, r1 = 0.05 + 0.16 * rr, h = 0.46 + 0.16 * rnd() - 0.1 * rr;
      const a2 = a + (rnd() - 0.5) * 0.5;
      const base = [Math.cos(a) * r0 * 1.6, -0.3 - 0.06 * rnd(), Math.sin(a) * r0 * 1.6], waist = [Math.cos(a) * r0 * 0.75, 0, Math.sin(a) * r0 * 0.75], tip = [Math.cos(a2) * r1, h, Math.sin(a2) * r1];
      add(K.rod(0.0036, 0.003, 4), straw, along(base, waist));
      add(K.rod(0.003, 0.0026, 4), straw, along(waist, tip));
      const dir = [tip[0] - waist[0], tip[1] - waist[1], tip[2] - waist[2]];
      const l = Math.hypot(dir[0], dir[1], dir[2]);
      const e0 = tip, e1 = [tip[0] + (dir[0] / l) * 0.1, tip[1] + (dir[1] / l) * 0.1, tip[2] + (dir[2] / l) * 0.1];
      add(K.ball(1, 6, 5), ear, along(e0, e1, 0.013, 0.013).multiply(xf([0, 0, 0], [0, 0, 0], [1, 0.62, 1])));
      add(K.cone(0.003, 0.07, 3), ear, along(e1, [e1[0] + (dir[0] / l) * 0.07, e1[1] + (dir[1] / l) * 0.07, e1[2] + (dir[2] / l) * 0.07], 1, 1).multiply(xf([0, -0.5, 0], [0, 0, 0], [1, 1 / 0.07, 1])));
    }
    add(K.torus(0.034, 0.008, 14, 6), f.gold, xf([0, 0.0, 0]));
    add(K.torus(0.036, 0.006, 14, 6), f.gold, xf([0, 0.022, 0]));
  },

  /** Athena's spear: ash shaft, leaf blade, bronze butt. */
  spear(add, f) {
    shaft(add, f.wood, GROUND, 1.0, 0.012, 0);
    add(K.lathe([[0.013, 0], [0.018, 0.02], [0.012, 0.06]], 8), f.bronze, xf([0, 0.98, 0]));
    add(K.lathe([[0.006, 0], [0.034, 0.07], [0.026, 0.17], [0.002, 0.34]], 10), f.metal(0xcfd3d8, 0.2), xf([0, 1.03, 0], [0, 0, 0], [0.28, 1, 1]));
    add(K.rod(0.004, 0.002, 4), f.metal(0xe6e9ee, 0.2), along([0, 1.04, 0], [0, 1.36, 0], 1, 1));
  },

  /** Athena's round shield with the Gorgon's head. Built in the FOREARM frame: +X along the forearm, −Z the outer face. */
  shield(add, f, pal) {
    const R = 0.4;
    const face = xf([0.13, 0.0, -0.085], [Math.PI / 2, 0, 0]);   // lathe axis (Y) → −Z: the dome bulges outward
    const at = (l) => new THREE.Matrix4().multiplyMatrices(face, l);
    add(K.lathe([[0.0, -0.1], [0.12, -0.094], [0.26, -0.062], [0.345, -0.022], [0.36, -0.004]], 36), f.bronze, face);
    add(K.lathe([[0.36, -0.004], [0.37, -0.012], [R, -0.012], [R + 0.008, -0.004], [R, 0.006], [0.355, 0.006]], 36), f.gold, face);
    add(K.lathe([[0.355, 0.006], [0.26, -0.045], [0.12, -0.076], [0.0, -0.082]], 24), f.paint(0x5a2f22, 0.7), face);
    // gorgoneion: a staring mask ringed with serpents
    add(K.lathe([[0.0, -0.128], [0.05, -0.124], [0.085, -0.108], [0.1, -0.094]], 18), f.gold, face);
    for (const s of [1, -1]) {
      add(K.ball(0.014, 8, 6), f.glow(pal.aura, 0.9), at(xf([0.034 * s, -0.124, -0.02])));
      add(K.tube([[0.008 * s, -0.13, -0.03], [0.036 * s, -0.129, -0.043], [0.064 * s, -0.12, -0.04]], 0.0052, 6, 4), f.bronze, face);   // scowling brows
      add(K.cone(0.0045, 0.02, 4), f.ivory, at(xf([0.03 * s, -0.127, 0.055], [-Math.PI / 2, 0, 0])));   // tusks
      add(K.cone(0.0035, 0.014, 4), f.ivory, at(xf([0.015 * s, -0.127, 0.031], [Math.PI / 2, 0, 0])));
    }
    add(K.ball(1, 12, 8), f.paint(0x1c0d0d, 0.8), at(xf([0, -0.12, 0.043], [0, 0, 0], [0.046, 0.008, 0.016])));   // the roaring mouth
    add(K.ball(1, 8, 6), f.paint(0x8a2020, 0.45), at(xf([0, -0.123, 0.06], [0, 0, 0], [0.013, 0.006, 0.022])));   // and its tongue
    add(K.cone(0.011, 0.04, 4), f.gold, at(xf([0, -0.132, 0.005], [Math.PI / 2 + 0.2, 0, 0], [1, 1, 0.6])));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU, c = Math.cos(a), s = Math.sin(a), w = i % 2 ? 0.035 : -0.035;
      const p = (r, k) => [c * r - s * k, -0.105 + (r - 0.1) * 0.16, s * r + c * k];
      add(K.tube([p(0.1, 0), p(0.14, w), p(0.19, -w), p(0.235, w * 0.6), p(0.262, 0)], (t) => 0.0085 * (1 - 0.5 * t), 14, 5), f.metal(0x7d6a3a, 0.4), face);
      add(K.ball(0.011, 6, 5), f.gold, at(xf(p(0.27, 0))));
    }
  },

  /** Apollo's lyre: tortoise-shell sound box, horn arms, gilded yoke and seven shining strings (in the YZ plane). */
  lyre(add, f, pal) {
    const horn = f.paint(0xe9dcc0, 0.35), str = f.glow(0xffe9a8, 0.9);
    add(K.lathe([[0.0, -0.075], [0.06, -0.066], [0.1, -0.038], [0.112, 0.0], [0.108, 0.012]], 18), f.paint(0x6b4a2a, 0.45), xf([-0.01, 0.16, 0], [0, 0, Math.PI / 2], [1, 1, 1]));
    add(K.lathe([[0.108, 0.012], [0.0, 0.016]], 18), f.ivory, xf([-0.01, 0.16, 0], [0, 0, Math.PI / 2]));
    add(K.torus(0.11, 0.006, 20, 6), f.gold, xf([-0.012, 0.16, 0], [0, 0, Math.PI / 2]));
    for (const s of [1, -1]) {
      add(K.tube([[0, 0.2, 0.085 * s], [0, 0.32, 0.15 * s], [0, 0.45, 0.165 * s], [0, 0.56, 0.12 * s], [0, 0.62, 0.135 * s]], (t) => 0.017 * (1 - 0.6 * t) + 0.003, 20, 7), horn);
      add(K.ball(0.012, 8, 6), f.gold, xf([0, 0.535, 0.165 * s]));
    }
    add(K.rod(0.0085, 0.0085, 8), f.gold, along([0, 0.535, -0.165], [0, 0.535, 0.165]));
    add(K.box(0.012, 0.012, 0.12), f.gold, xf([0.012, 0.12, 0]));
    for (let i = 0; i < 7; i++) { const z = -0.048 + i * 0.016; add(K.rod(0.0016, 0.0016, 4), str, along([0.014, 0.12, z], [0.006, 0.535, z * 1.6])); }
    add(K.rod(0.014, 0.012, 8), f.gold, along([0, -0.06, 0], [0, 0.07, 0]));
  },

  /** Artemis' silver recurve bow, held at the grip; limbs in the XY plane, string toward −X. */
  bow(add, f, pal) {
    const limb = f.metal(0xbfc8cf, 0.3), tip = f.gold, str = f.glow(pal.aura, 0.55);
    for (const s of [1, -1]) {
      const pts = [[0, 0.05 * s, 0], [0.03, 0.17 * s, 0], [0.035, 0.32 * s, 0], [-0.03, 0.47 * s, 0], [-0.1, 0.56 * s, 0], [-0.085, 0.63 * s, 0]];
      add(K.tube(pts, (t) => 0.014 * (1 - 0.62 * t) + 0.002, 22, 6), limb, xf([0, 0, 0], [0, 0, 0], [1, 1, 0.7]));
      add(K.ball(0.008, 6, 5), tip, xf([-0.085, 0.63 * s, 0]));
    }
    add(K.lathe([[0.013, -0.06], [0.017, -0.03], [0.015, 0], [0.017, 0.03], [0.013, 0.06]], 10), f.leather);
    for (const y of [-0.068, 0.068]) add(K.torus(0.015, 0.004, 10, 5), tip, xf([0, y, 0]));
    add(K.rod(0.0018, 0.0018, 4), str, along([-0.087, -0.625, 0], [-0.087, 0.625, 0]));
  },

  /** Quiver on the back (MODEL space, follows the chest): slung from the right shoulder, full of fletched arrows. */
  quiver(add, f, pal) {
    const top = [-0.13, 1.5, -0.14], bot = [0.09, 1.08, -0.15];
    const m = along(bot, top);
    add(K.rod(0.036, 0.05, 12), f.leather, m);
    for (const t of [-0.44, 0.0, 0.44]) add(K.torus(0.046 - (0.44 - t) * 0.012, 0.006, 14, 5), f.trim, new THREE.Matrix4().multiplyMatrices(along(bot, top, 1, 1), xf([0, t, 0], [0, 0, 0], [1, 1 / 0.47, 1])));
    const d = new THREE.Vector3(top[0] - bot[0], top[1] - bot[1], top[2] - bot[2]).normalize();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU, ox = Math.cos(a) * 0.022, oz = Math.sin(a) * 0.022;
      const p0 = [top[0] + ox, top[1], top[2] + oz], p1 = [top[0] + ox + d.x * (0.1 + 0.02 * (i % 3)), top[1] + d.y * (0.1 + 0.02 * (i % 3)), top[2] + oz + d.z * (0.1 + 0.02 * (i % 3))];
      add(K.rod(0.003, 0.003, 4), f.wood, along(p0, p1));
      for (let k = 0; k < 3; k++) add(K.leaf(0.05, 0.016, 0.1), f.paint(pal.trim, 0.6), new THREE.Matrix4().multiplyMatrices(along(p0, p1, 1, 1), xf([0, 0.1, 0], [0, (k / 3) * TAU, 0], [1, 1 / 0.11, 1])));
    }
  },

  /** Ares' xiphos: leaf-shaped blade, gilt guard, held point-up. */
  sword(add, f) {
    const steel = f.metal(0xcdd2d8, 0.16);
    const half = [[0, 0.05], [0.026, 0.07], [0.02, 0.3], [0.034, 0.52], [0.022, 0.66], [0, 0.78]];
    const outline = half.concat(half.slice(1, -1).reverse().map((p) => [-p[0], p[1]]));
    add(K.plate(outline, 0.006, 0.004), steel, xf([0, 0, 0], [0, Math.PI / 2, 0]));
    add(K.rod(0.003, 0.001, 4), f.metal(0xeef1f4, 0.12), along([0, 0.08, 0], [0, 0.74, 0], 1, 1));
    add(K.box(0.03, 0.022, 0.15), f.gold, xf([0, 0.055, 0]));
    for (const s of [1, -1]) add(K.ball(0.014, 8, 6), f.gold, xf([0, 0.055, 0.078 * s]));
    add(K.lathe([[0.013, -0.065], [0.016, -0.03], [0.013, 0.0], [0.016, 0.03], [0.013, 0.045]], 10), f.leather);
    add(K.lathe([[0.0, -0.11], [0.02, -0.1], [0.024, -0.085], [0.014, -0.066]], 10), f.gold);
  },

  /** Aphrodite's hand mirror: a polished disc in a pearl-set frame; the face looks along +Z (out of the palm). */
  mirror(add, f, pal) {
    add(K.lathe([[0.008, -0.07], [0.013, -0.05], [0.009, 0.0], [0.014, 0.06], [0.008, 0.1], [0.02, 0.125]], 10), f.gold);
    add(K.ball(0.012, 8, 6), f.gold, xf([0, -0.078, 0]));
    const c = [0, 0.245, 0];
    add(K.lathe([[0.0, 0.004], [0.105, 0.004], [0.112, 0.0], [0.105, -0.006], [0.0, -0.008]], 28), { ...f.metal(0xe8eef4, 0.05), glow: 0.22 }, xf(c, [Math.PI / 2, 0, 0]));
    add(K.torus(0.113, 0.009, 28, 7), f.gold, xf(c, [Math.PI / 2, 0, 0]));
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; add(K.ball(0.0085, 6, 5), f.paint(0xf6efe6, 0.2), xf([Math.cos(a) * 0.124, c[1] + Math.sin(a) * 0.124, 0])); }
    // a rose where handle meets frame
    rose(add, f, [0, 0.128, 0.012], 0.02);
  },

  /** Hephaestus' sledge: a heavy iron head, its striking faces still glowing from the forge. */
  hammer(add, f) {
    add(K.rod(0.019, 0.016, 8), f.wood, along([0, -0.28, 0], [0, 0.4, 0]));
    for (const y of [-0.26, -0.1, 0.3]) add(K.torus(0.021, 0.005, 10, 5), f.bronze, xf([0, y, 0]));
    add(K.box(0.1, 0.11, 0.24), f.iron, xf([0, 0.43, 0]));
    for (const s of [1, -1]) {
      add(K.box(0.108, 0.118, 0.035), f.metal(0x2e2f33, 0.45), xf([0, 0.43, 0.09 * s]));
      add(K.box(0.086, 0.094, 0.012), f.glow(0xff7a22, 1.3), xf([0, 0.43, 0.124 * s]));
    }
    add(K.box(0.104, 0.03, 0.1), f.bronze, xf([0, 0.43, 0]));
  },

  /** Hermes' caduceus: two serpents twined about a herald's wand, a pair of wings beneath the orb. */
  caduceus(add, f, pal) {
    shaft(add, f.gold, -0.34, 0.66, 0.0105, 0);
    add(K.ball(0.024, 10, 8), { ...f.gold, glow: 0.25 }, xf([0, 0.69, 0]));
    add(K.ball(0.013, 8, 6), f.gold, xf([0, -0.35, 0]));
    for (const s of [1, -1]) {
      const pts = [];
      for (let k = 0; k <= 22; k++) {
        const t = k / 22, a = t * TAU * 2.25 + (s > 0 ? 0 : Math.PI), r = 0.018 + 0.04 * Math.sin(Math.min(1, t * 1.15) * Math.PI) * (0.55 + 0.45 * t);
        pts.push([Math.cos(a) * r, 0.02 + 0.56 * t, Math.sin(a) * r]);
      }
      const last = pts[pts.length - 1];
      pts.push([last[0] * 1.7, last[1] + 0.03, last[2] * 1.7]);
      add(K.tube(pts, (t) => 0.005 + 0.007 * Math.sin(Math.min(1, t * 1.3 + 0.1) * Math.PI * 0.9), 60, 6), s > 0 ? f.gold : f.metal(0xd9dde2, 0.25));
      add(K.ball(1, 8, 6), s > 0 ? f.gold : f.metal(0xd9dde2, 0.25), xf([last[0] * 1.8, last[1] + 0.034, last[2] * 1.8], [0, 0, 0], [0.016, 0.011, 0.014]));
      wing(add, f.ivory, 0.17, 6, 1.0, xf([0, 0.6, 0.012 * s], [s > 0 ? -Math.PI / 2 : Math.PI / 2, 0, 0.5]));
    }
  },

  /** Hades' bident: black as the pit, its two tines tipped with cold fire. */
  bident(add, f, pal) {
    shaft(add, f.dark, GROUND, 0.8, 0.015, 3, f.metal(0x3a3550, 0.3));
    add(K.lathe([[0.016, 0], [0.03, 0.02], [0.018, 0.05]], 10), f.metal(0x4a4370, 0.3), xf([0, 0.78, 0]));
    add(K.tube([[0, 1.02, -0.095], [0, 0.9, -0.09], [0, 0.83, -0.045], [0, 0.815, 0], [0, 0.83, 0.045], [0, 0.9, 0.09], [0, 1.02, 0.095]], 0.013, 24, 7), f.dark);
    for (const s of [1, -1]) {
      add(K.cone(0.014, 0.3, 6), f.dark, xf([0, 1.0, 0.095 * s]));
      add(K.cone(0.009, 0.12, 5), f.glow(pal.aura, 1.6), xf([0, 1.2, 0.095 * s]));
    }
    add(K.ball(0.017, 8, 6), f.glow(pal.aura, 1.2), xf([0, 0.865, 0]));
  },
};

/** A rose: whorled petals around a tight heart. */
export function rose(add, f, p, r, color = 0xc8324a) {
  const petal = { ...f.paint(color, 0.55), glow: 0.06 };
  add(K.ball(r * 0.55, 6, 5), petal, xf(p));
  for (let ring = 0; ring < 2; ring++) {
    const n = 4 + ring * 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + ring * 0.6;
      add(K.leaf(r * (1.1 + ring * 0.45), r * 1.25, 0.45), petal, xf([p[0] + Math.cos(a) * r * 0.28, p[1], p[2] + Math.sin(a) * r * 0.28], [0.35 + ring * 0.42, -a + Math.PI / 2, 0]));
    }
  }
}
