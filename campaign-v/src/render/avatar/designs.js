// The twelve Olympians: build, face, hair, dress, regalia, attribute and bearing of each god.
// A design is { build, face, hair, beard, helm?, girdleY?, cloth:{stars,wisps,storm}, left, right, dress(ctx) }:
//   left / right   how each hand is carried at rest (see animation.js ARM_POSES); the right hand is the casting hand
//   dress(ctx)     lays garments, armour, jewellery and the attribute onto the sculpted body
// ctx: {env, bin, rig, S, B, names, pal, col, fin, asm, detail, weights, grip(side) → adder in the grip frame,
//       forearm(side) → adder in the forearm frame, frame(bone, head) → adder in model space,
//       headAdd → adder in model space bound to the head, helm → the helm sculpt (when the design has one)}
import * as THREE from 'three';
import { drape, band, cOfPhi } from './drapery.js';
import { PROPS, rose } from './props.js';
import * as R from './regalia.js';
import { shapes as K, xf } from './kit.js';

const D2R = Math.PI / 180;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const wrapPi = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

// ───────── garment edges in garment space (see drapery.js) ─────────
/** neckline of a garment pinned on both shoulders. dip: how low the front falls (degrees of elevation from the chest core). */
const neckBoth = (dip = 40, back = 52) => (th) => {
  const a = Math.abs(wrapPi(th)) / D2R;
  const phi = a < 90 ? lerp(dip, 61, sm(6, 68, a)) : lerp(61, back, sm(112, 172, a));
  return cOfPhi(phi * D2R);
};
/** pinned on the LEFT shoulder only: the edge runs diagonally from that shoulder to under the right arm (exomis). */
const neckLeft = (low = 0.66) => {
  const both = neckBoth(42, 52);
  const cF = both(30 * D2R), cB = both(150 * D2R);
  return (th) => {
    const t = wrapPi(th) / D2R;                       // −180..180, positive = the figure's left
    if (t >= 30 && t <= 150) return both(th);
    if (t < 30 && t > -90) return lerp(low, cF, Math.pow((t + 90) / 120, 1.25));
    const tt = t > 0 ? t : t + 360;                   // round the back: 150..270
    return lerp(cB, low, Math.pow((tt - 150) / 120, 0.8));
  };
};
const armhole = (sides = 'both') => (th, c) => {
  const t = wrapPi(th) / D2R;
  if (sides === 'left' && t < 0) return false;
  const a = Math.abs(t);
  const u = (a - 90) / 16, v = (c - 0.31) / 0.168;
  return u * u + v * v < 1;
};
const hem = (c, wave = 0) => (th) => c + wave * Math.cos(th * 2 + 0.6);

/** Common constructors. */
function chiton(ctx, o) {
  const { env, bin, col } = ctx;
  const color = o.color || col.robe;
  const top = o.top || neckBoth(o.dip ?? 40);
  const base = {
    top, bottom: hem(o.hem ?? 1.93, o.hemSlant ?? 0), cols: Math.round((o.cols ?? 132) / ctx.detail), rows: Math.round((o.rows ?? 46) / ctx.detail),
    offset: o.offset ?? 0.011, cinch: o.cinch === undefined ? 1 : o.cinch, blouse: o.blouse ?? 0.018, flare: o.flare ?? 0.035,
    folds: { n1: 10, n2: 17, depth: 0.034, minDepth: 0.004, cling: 0.9, ...(o.folds || {}) },
    hole: o.hole === undefined ? armhole('both') : o.hole, color, trim: o.trim === undefined ? col.trim : o.trim, trimWidth: o.trimWidth ?? 0.03, trimGlow: o.trimGlow ?? 0,
    hemWave: 0.012, sway: o.sway ?? 0.6, weights: ctx.weights, seed: o.seed ?? 1,
  };
  const body = drape(env, base);
  bin.add('cloth', false, body);
  let fold = null;
  if (o.overfold) {
    // apoptygma: the top of the cloth folded down over breast and back
    fold = drape(env, {
      ...base, bottom: hem(o.overfold, 0.012), rows: Math.round(18 / ctx.detail), offset: base.offset + 0.011, cinch: o.overfoldCinch ?? null, blouse: 0.012,
      folds: { n1: 11, n2: 19, depth: 0.016, minDepth: 0.003, cling: 0.8 }, trimWidth: 0.07, hemWave: 0.01, sway: 0.35, flare: 0.05, seed: 4,
    });
    bin.add('cloth', false, fold);
  }
  return { body, fold };
}

/** Pin small ornaments onto a draped part: fn(add, i) builds one in a frame whose +Y is the cloth's outward normal and +Z points up. */
function studs(ctx, part, rowFrac, count, phase, fn) {
  const { nc, rows } = part.grid;
  const i = Math.max(0, Math.min(rows, Math.round(rows * rowFrac)));
  const up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), x = new THREE.Vector3(), z = new THREE.Vector3();
  for (let k = 0; k < count; k++) {
    const v = (Math.round(((k + phase) / count) * nc) % nc) + i * nc;
    n.set(part.nor[v * 3], part.nor[v * 3 + 1], part.nor[v * 3 + 2]);
    x.crossVectors(n, up).normalize(); z.crossVectors(x, n).normalize();
    const m = new THREE.Matrix4().makeBasis(x, n, z).setPosition(part.pos[v * 3] + n.x * 0.003, part.pos[v * 3 + 1] + n.y * 0.003, part.pos[v * 3 + 2] + n.z * 0.003);
    // ride the cloth: same strongest bone, same freedom in the wind
    let best = 0;
    for (let b = 1; b < 4; b++) if (part.skinW[v * 4 + b] > part.skinW[v * 4 + best]) best = b;
    const add = ctx.asm.frame(m, ctx.names[part.skinI[v * 4 + best]], false);
    const sway = part.aux[v * 4];
    fn((geo, finish, local) => add(geo, { ...finish, sway }, local), k);
  }
}

/** Himation wound about the hips and legs, its upper edge rolled into a thick twist. */
function hipWrap(ctx, o = {}) {
  const { env, bin, col } = ctx;
  const rise = o.rise ?? 0.05, color = o.color || col.robe;
  const top = (th) => (o.top ?? 1.1) - rise * (0.5 + 0.5 * Math.cos(th - 100 * D2R));
  bin.add('cloth', false, drape(env, {
    top, bottom: hem(o.hem ?? 1.93, o.hemSlant ?? 0.012),
    cols: Math.round(132 / ctx.detail), rows: Math.round(36 / ctx.detail), offset: 0.014, cinch: null, flare: o.flare ?? 0.03,
    folds: { n1: 8, n2: 13, depth: 0.04, minDepth: 0.007, cling: 1, ...(o.folds || {}) },
    color, trim: o.trim === undefined ? col.trim : o.trim, trimWidth: 0.03, trimGlow: o.trimGlow ?? 0, hemWave: 0.014, sway: o.sway ?? 0.7, weights: ctx.weights, seed: o.seed ?? 2,
  }));
  bin.add('cloth', false, band(env, {
    path: (t) => { const th = -Math.PI + t * Math.PI * 2; return [th, top(th) + 0.035]; }, width: o.roll ?? 0.085, segments: Math.round(72 / ctx.detail), across: 8,
    ridges: 1.5, depth: 0.02, offset: 0.02, color, trim: null, sway: 0, weights: ctx.weights, seed: 1.5, bridge: 0.3,
  }));
}

/** The himation's free end thrown over the left shoulder: across the chest from the right hip, down the back. */
function shoulderSash(ctx, o = {}) {
  const { env, bin, col } = ctx;
  const cS = cOfPhi(60 * D2R);
  const lowC = o.low ?? 1.08;
  const path = (t) => {
    if (t < 0.44) { const u = t / 0.44; return [lerp(-58, 76, u) * D2R, lerp(lowC, cS, Math.pow(u, 0.85))]; }
    if (t < 0.56) { const u = (t - 0.44) / 0.12; return [lerp(76, 104, u) * D2R, cS - 0.012 * Math.sin(u * Math.PI)]; }
    const u = (t - 0.56) / 0.44; return [lerp(104, 236, u) * D2R, lerp(cS, lowC, Math.pow(u, 1.15))];
  };
  bin.add('cloth', false, band(env, {
    path, width: (t) => (o.width ?? 0.17) * (0.46 + 0.54 * sm(0.0, 0.3, Math.abs(t - 0.5))), segments: Math.round(64 / ctx.detail), across: Math.round(12 / ctx.detail), ridges: o.ridges ?? 3.5, depth: 0.017, offset: o.offset ?? 0.024,
    color: o.color || col.robe, trim: o.trim === undefined ? col.trim : o.trim, sway: 0.12, weights: ctx.weights, seed: 3,
  }));
  if (o.fall !== false) {
    // the end hanging behind the left shoulder
    bin.add('cloth', false, drape(env, {
      range: [108 * D2R, 162 * D2R], top: () => cS + 0.04, bottom: hem(o.fallTo ?? 1.5, 0), cols: Math.round(22 / ctx.detail), rows: Math.round(30 / ctx.detail), offset: 0.036, cinch: null, flare: 0.02,
      folds: { n1: 26, n2: 41, depth: 0.03, minDepth: 0.012, cling: 0.5 }, color: o.color || col.robe, trim: o.trim === undefined ? col.trim : o.trim, trimWidth: 0.04, hemWave: 0.02, sway: 0.9, weights: ctx.weights, seed: 6, span: false,
    }));
  }
}

/**
 * A cloak hanging down the back from the shoulders, between the arms. range in degrees of theta (180 = the spine).
 * collar: the gathered front edge carried round the base of the neck, clasped with a brooch (o.clasp finish).
 */
function cloak(ctx, o = {}) {
  const { env, bin, col } = ctx;
  const r = o.range || [103, 257];
  const cS = cOfPhi((o.phi ?? 56) * D2R);
  const color = o.color || col.robe, trim = o.trim === undefined ? col.trim : o.trim;
  bin.add('cloth', false, drape(env, {
    range: [r[0] * D2R, r[1] * D2R], top: () => cS, bottom: hem(o.hem ?? 1.72, 0.02),
    cols: Math.round((o.cols ?? 64) / ctx.detail), rows: Math.round(44 / ctx.detail), offset: o.offset ?? 0.034, cinch: null, flare: o.flare ?? 0.075,
    folds: { n1: 14, n2: 23, depth: 0.05, minDepth: 0.016, cling: 0.6, ...(o.folds || {}) }, color, trim, trimWidth: 0.025, trimGlow: o.trimGlow ?? 0,
    hemWave: 0.03, sway: o.sway ?? 1, weights: ctx.weights, seed: o.seed ?? 5, span: false,
  }));
  if (o.collar !== false) {
    // from the back of one shoulder, over it, round the front of the neck and back over the other
    const cF = cOfPhi(62 * D2R);
    bin.add('cloth', false, band(env, {
      path: (t) => { const a = lerp(r[0] + 6, r[1] - 366, t); return [a * D2R, lerp(cS, cF, sm(100, 40, Math.abs(a))) + 0.012]; },
      width: o.collarWidth ?? 0.07, segments: Math.round(56 / ctx.detail), across: 6, ridges: 1.5, depth: 0.012, offset: (o.offset ?? 0.034) * 0.7,
      color, trim: null, sway: 0, weights: ctx.weights, seed: 2,
    }));
    if (o.clasp) { const { p, n } = onShoulder(ctx, o.claspAt ?? 0, 62, 0.04); R.brooch(ctx.frame('chest'), o.clasp, p, n, 0.024, o.gem || null); }
  }
}

/** Girdle / belt following the body at c (garment space). */
function girdle(ctx, c, finish, width = 0.03, offset = 0.026, tilt = 0) {
  const part = band(ctx.env, {
    path: (t) => [-Math.PI + t * Math.PI * 2, c + tilt * Math.cos(t * Math.PI * 2 - Math.PI + 1.7)], width, segments: Math.round(56 / ctx.detail), across: 3, ridges: 0, depth: 0.003, offset,
    color: new THREE.Color(finish.color), sway: 0, weights: ctx.weights,
  });
  for (let v = 0; v < part.n; v++) { part.aux[v * 4] = 0; part.aux[v * 4 + 2] = finish.metal ?? 0; part.aux[v * 4 + 3] = finish.rough ?? 0.5; }
  ctx.bin.add('hard', false, part);
}

/** Point and outward normal on the shoulder dome (for brooches and clasps). */
function onShoulder(ctx, thetaDeg, phiDeg, off = 0.02) {
  const p = ctx.env.dome(phiDeg * D2R, thetaDeg * D2R, off, [0, 0, 0]);
  const q = ctx.env.dome(phiDeg * D2R, thetaDeg * D2R, off + 0.02, [0, 0, 0]);
  return { p, n: [q[0] - p[0], q[1] - p[1], q[2] - p[2]] };
}
function pins(ctx, finish, gem, sides = [1, -1], r = 0.022) {
  const add = ctx.frame('chest');
  for (const s of sides) { const { p, n } = onShoulder(ctx, 90 * s, 59, 0.022); R.brooch(add, finish, p, n, r, gem); }
}
function footwear(ctx, finish, strap) { R.sandals(ctx.frame('footL'), ctx.frame('footR'), finish, strap); }
function wristBands(ctx, finish, r = 0.0305, thick = 0.006) { R.armRing(ctx.frame('foreArmL'), ctx.frame('foreArmR'), ctx.rig, 'foreArm', 0.243, r, thick, finish); }
function armBands(ctx, finish, bulk = 1) { R.armRing(ctx.frame('upperArmL'), ctx.frame('upperArmR'), ctx.rig, 'upperArm', 0.2, 0.046 * bulk, 0.0065, finish); }

const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

export const DESIGNS = {
  // ── Zeus: bearded king of heaven, storm-cloud mantle, thunderbolt in the right hand, eagle sceptre in the left ──
  zeus: {
    build: 'heroic', face: { age: 0.7, brow: 1, jaw: 0.9, chin: 0.8, nose: 1.04 }, hair: 'mane', beard: 'full',
    cloth: { stars: 0.5, wisps: 0.85, storm: 1 }, left: 'staff', right: 'bolt',
    dress(ctx) {
      const { col, fin, pal } = ctx;
      const storm = mix(pal.robe, 0x47598a, 0.74);
      hipWrap(ctx, { color: col.robe, top: 1.11, rise: 0.06 });
      shoulderSash(ctx, { color: storm, width: 0.2, fallTo: 1.62 });
      cloak(ctx, { color: storm, range: [112, 254], hem: 1.82, offset: 0.05, phi: 54, collar: false });
      R.wreath(ctx.headAdd, fin.gold, { n: 14, len: 0.052 });
      armBands(ctx, fin.gold, ctx.B.bulk); wristBands(ctx, fin.gold, 0.032);
      footwear(ctx, fin.gold, fin.gold);
      PROPS.thunderbolt(ctx.grip('R'), fin, pal);
      PROPS.sceptre(ctx.grip('L'), fin, pal, { finial: 'eagle' });
    },
  },
  // ── Hera: queen in purple, flaring diadem, lotus sceptre, peacock eyes along her hems ──
  hera: {
    build: 'matron', face: { age: 0.4, brow: 0.3, jaw: 0.4, chin: 0.45, lips: 0.75 }, hair: 'bun', beard: null,
    cloth: { stars: 0.75, wisps: 0.25, storm: 0 }, left: 'staff', right: 'relaxed',
    dress(ctx) {
      const { fin, pal } = ctx;
      const robe = chiton(ctx, { dip: 43, overfold: 1.02, folds: { depth: 0.032 } });
      cloak(ctx, { color: mix(pal.robe, 0x1a1030, 0.35), hem: 1.86, offset: 0.042, sway: 0.8, collar: false });
      girdle(ctx, 0.97, fin.gold, 0.026, 0.034);
      pins(ctx, fin.gold, fin.metal(0x1d8a8f, 0.2));
      // peacock eyes: teal and sapphire medallions along the overfold and the hem
      const eye = (add) => {
        add(K.ball(1, 8, 6), fin.gold, xf([0, 0, 0], [0, 0, 0], [0.017, 0.004, 0.022]));
        add(K.ball(1, 8, 6), fin.metal(0x1d8a8f, 0.2), xf([0, 0.003, 0], [0, 0, 0], [0.012, 0.004, 0.016]));
        add(K.ball(1, 8, 6), { ...fin.metal(0x23327a, 0.2), glow: 0.35 }, xf([0, 0.006, 0.003], [0, 0, 0], [0.006, 0.003, 0.008]));
      };
      studs(ctx, robe.body, 0.965, 16, 0.3, eye);
      if (robe.fold) studs(ctx, robe.fold, 0.84, 9, 0.5, eye);
      R.diadem(ctx.headAdd, fin);
      R.necklace(ctx.frame('chest'), fin.gold, fin.metal(0x1d8a8f, 0.2));
      wristBands(ctx, fin.gold, 0.027, 0.005);
      footwear(ctx, fin.gold, fin.gold);
      PROPS.sceptre(ctx.grip('L'), fin, pal, { finial: 'lotus' });
    },
  },
  // ── Poseidon: sea-wet hair and beard, bare chest, sea-green himation, trident ──
  poseidon: {
    build: 'heroic', face: { age: 0.65, brow: 0.95, jaw: 0.85, chin: 0.7, nose: 1.05 }, hair: 'wild', beard: 'wild',
    cloth: { stars: 0.25, wisps: 0.55, storm: 0 }, left: 'staff', right: 'relaxed',
    dress(ctx) {
      const { col, fin, pal } = ctx;
      hipWrap(ctx, { top: 1.13, rise: 0.035, roll: 0.1, folds: { cling: 1.1 }, hemSlant: 0.03 });
      // a length of the cloth carried over the left forearm side and down the back
      cloak(ctx, { color: mix(pal.robe, 0x0f2f38, 0.3), range: [106, 204], hem: 1.7, offset: 0.045, phi: 52, cols: 40, folds: { n1: 20, n2: 33, depth: 0.045 }, collar: false });
      R.seaCrown(ctx.headAdd, fin, pal);
      armBands(ctx, fin.metal(pal.trim, 0.25), ctx.B.bulk);
      wristBands(ctx, fin.gold, 0.032);
      footwear(ctx, fin.bronze, fin.bronze);
      PROPS.trident(ctx.grip('L'), fin, pal);
    },
  },
  // ── Demeter: wheat-crowned, green-gold peplos, a sheaf in her arm ──
  demeter: {
    build: 'matron', face: { age: 0.42, brow: 0.2, jaw: 0.4, lips: 0.8, cheek: 0.8 }, hair: 'long', beard: null,
    cloth: { stars: 0.15, wisps: 0.3, storm: 0 }, left: 'cradle', right: 'relaxed',
    dress(ctx) {
      const { col, fin, pal } = ctx;
      chiton(ctx, { dip: 44, overfold: 1.16, trim: col.trim, folds: { depth: 0.034 }, color: col.robe });
      cloak(ctx, { color: mix(pal.robe, 0xb8973f, 0.45), hem: 1.6, offset: 0.042, sway: 0.8, collar: false });
      girdle(ctx, 0.99, fin.paint(0xb8973f, 0.6), 0.022, 0.034);
      pins(ctx, fin.gold, null);
      R.wheatCrown(ctx.headAdd, fin);
      wristBands(ctx, fin.gold, 0.027, 0.005);
      footwear(ctx, fin.leather, fin.leather);
      PROPS.sheaf(ctx.grip('L'), fin, pal);
    },
  },
  // ── Athena: crested helm, scaled aegis with the Gorgon, spear and great round shield ──
  athena: {
    build: 'maiden', face: { brow: 0.35, jaw: 0.5, chin: 0.5, lips: 0.6, nose: 0.95 }, hair: 'long', beard: null, helm: 'athena',
    cloth: { stars: 0.3, wisps: 0.3, storm: 0 }, left: 'shield', right: 'relaxed',
    dress(ctx) {
      const { col, fin, pal } = ctx;
      chiton(ctx, { dip: 48, overfold: 1.2, overfoldCinch: 1.0, folds: { n1: 17, n2: 28, depth: 0.03 } });
      girdle(ctx, 1.0, fin.gold, 0.024, 0.036);
      R.buildArmour(ctx.bin, ctx.S, ctx.B, ctx.names, 'aegis', fin.metal(0xc9b46a, 0.32), ctx.detail, { alt: 0x5f7f68 });
      // gorgoneion on the breast and a fringe of little serpents
      const addC = ctx.frame('chest');
      const { p, n } = onShoulder(ctx, 0, 14, 0.03);
      R.brooch(addC, fin.gold, p, n, 0.04, { ...fin.metal(0x6f8f6a, 0.3), glow: 0.25 });
      for (let i = 0; i < 16; i++) {
        const th = (i / 16) * Math.PI * 2 + 0.2, y = 1.275 + 0.016 * Math.cos(th * 9) + 0.05 * sm(0, 0.12, -Math.cos(th) * 0.16);
        const r = ctx.env.radius(y, th, 0.02, ctx.env.torso);
        const sx = Math.sin(th), cz = Math.cos(th), tx = cz, tz = -sx;
        addC(K.tube([[sx * r, y, cz * r], [sx * (r + 0.012) + tx * 0.012, y - 0.016, cz * (r + 0.012) + tz * 0.012], [sx * (r + 0.02) - tx * 0.01, y - 0.034, cz * (r + 0.02) - tz * 0.01], [sx * (r + 0.03) + tx * 0.006, y - 0.046, cz * (r + 0.03) + tz * 0.006]], (t) => 0.006 * (1 - 0.55 * t), 10, 5), fin.metal(0xb9a16b, 0.35));
      }
      R.buildHelm(ctx.bin, ctx.helm, ctx.rig, fin.metal(0xd2b86a, 0.26), mix(pal.robe, 0xffffff, 0.2), ctx.detail, 'athena');
      wristBands(ctx, fin.gold, 0.027, 0.005);
      footwear(ctx, fin.gold, fin.gold);
      PROPS.spear(ctx.grip('L'), fin, pal);
      PROPS.shield(ctx.forearm('L'), fin, pal);
    },
  },
  // ── Apollo: youthful, laurelled, radiant; the lyre on his arm ──
  apollo: {
    build: 'youth', face: { age: 0.1, brow: 0.45, jaw: 0.55, chin: 0.55, lips: 0.7, cheek: 0.55 }, hair: 'curls', beard: null,
    cloth: { stars: 0.35, wisps: 0.2, storm: 0 }, left: 'lyre', right: 'relaxed',
    dress(ctx) {
      const { col, fin, pal } = ctx;
      hipWrap(ctx, { top: 1.12, rise: 0.05, folds: { depth: 0.032 } });
      shoulderSash(ctx, { width: 0.15, fallTo: 1.55 });
      R.wreath(ctx.headAdd, { ...fin.metal(0x7fa24a, 0.35), glow: 0.08 }, { n: 15, len: 0.05, band: fin.gold });
      armBands(ctx, fin.gold, ctx.B.bulk);
      footwear(ctx, fin.gold, fin.gold);
      PROPS.lyre(ctx.grip('L'), fin, pal);
    },
  },
  // ── Artemis: short hunting tunic, crescent diadem, silver bow, quiver at her shoulder ──
  artemis: {
    build: 'huntress', face: { brow: 0.3, jaw: 0.45, chin: 0.45, lips: 0.65, cheek: 0.45 }, hair: 'knot', beard: null,
    cloth: { stars: 0.45, wisps: 0.2, storm: 0 }, left: 'bow', right: 'relaxed',
    dress(ctx) {
      const { col, fin, pal } = ctx;
      chiton(ctx, { dip: 42, hem: 1.43, hemSlant: 0.015, overfold: 0.96, blouse: 0.024, folds: { n1: 17, n2: 29, depth: 0.026 }, trim: col.trim, flare: 0.09 });
      girdle(ctx, 1.0, fin.silver, 0.022, 0.034);
      pins(ctx, fin.silver, null);
      // baldric from right shoulder to left hip
      const cS = cOfPhi(58 * D2R);
      const strap = band(ctx.env, { path: (t) => (t < 0.5 ? [lerp(-80, 62, t * 2) * D2R, lerp(cS, 1.0, Math.pow(t * 2, 1.3))] : [lerp(62, 262, (t - 0.5) * 2) * D2R, lerp(1.0, cS, Math.pow((t - 0.5) * 2, 0.8))]),
        width: 0.034, segments: Math.round(48 / ctx.detail), across: 3, ridges: 0, depth: 0.002, offset: 0.038, color: new THREE.Color(fin.leather.color), sway: 0, weights: ctx.weights });
      ctx.bin.add('cloth', false, strap);
      PROPS.quiver(ctx.frame('chest'), fin, pal);
      R.crescent(ctx.headAdd, fin, pal);
      R.buildArmour(ctx.bin, ctx.S, ctx.B, ctx.names, 'bracers', fin.leather, ctx.detail);
      R.buildArmour(ctx.bin, ctx.S, ctx.B, ctx.names, 'greaves', fin.leather, ctx.detail);   // high hunting boots
      footwear(ctx, fin.leather, fin.silver);
      PROPS.bow(ctx.grip('L'), fin, pal);
    },
  },
  // ── Ares: crested bronze helm, muscled cuirass, blood-red cloak, naked sword ──
  ares: {
    build: 'heroic', face: { age: 0.5, brow: 1, jaw: 1, chin: 0.85, lips: 0.35 }, hair: 'cropped', beard: 'short', helm: 'ares',
    cloth: { stars: 0.1, wisps: 0.15, storm: 0.25 }, left: 'sword', right: 'relaxed',
    dress(ctx) {
      const { col, fin, pal } = ctx;
      // pteryges: stiff leather strips over a short red kilt
      chiton(ctx, { top: () => 0.96, hole: null, hem: 1.4, cinch: null, offset: 0.012, folds: { n1: 20, n2: 31, depth: 0.02 }, color: col.robe, trim: col.trim, sway: 0.5, flare: 0.07 });
      ctx.bin.add('cloth', false, drape(ctx.env, { top: () => 0.97, bottom: hem(1.3, 0), cols: Math.round(120 / ctx.detail), rows: Math.round(10 / ctx.detail), offset: 0.022, cinch: null, flare: 0.1,
        folds: { n1: 24, n2: 24, depth: 0.014, minDepth: 0.014, cling: 0 }, color: new THREE.Color(fin.leather.color), trim: col.trim, trimWidth: 0.12, hemWave: 0.0, sway: 0.15, weights: ctx.weights, seed: 0.5 }));
      R.buildArmour(ctx.bin, ctx.S, ctx.B, ctx.names, 'cuirass', fin.bronze, ctx.detail);
      R.buildArmour(ctx.bin, ctx.S, ctx.B, ctx.names, 'bracers', fin.bronze, ctx.detail);
      R.buildArmour(ctx.bin, ctx.S, ctx.B, ctx.names, 'greaves', fin.bronze, ctx.detail);
      girdle(ctx, 1.02, fin.gold, 0.034, 0.03);
      cloak(ctx, { color: col.robe, hem: 1.8, offset: 0.046, clasp: fin.gold, gem: fin.glow(pal.aura, 0.8), collarWidth: 0.08 });
      R.buildHelm(ctx.bin, ctx.helm, ctx.rig, fin.bronze, new THREE.Color(0x8f1717), ctx.detail, 'ares');
      footwear(ctx, fin.bronze, fin.bronze);
      PROPS.sword(ctx.grip('L'), fin, pal);
    },
  },
  // ── Aphrodite: flowing hair, light clinging drapery slipping from one shoulder, roses, a hand mirror ──
  aphrodite: {
    build: 'maiden', face: { brow: 0.1, jaw: 0.25, chin: 0.35, lips: 1, cheek: 0.75, nose: 0.86, eye: 1.12 }, hair: 'flowing', beard: null,
    cloth: { stars: 0.35, wisps: 0.25, storm: 0 }, left: 'mirror', right: 'relaxed',
    dress(ctx) {
      const { col, fin, pal } = ctx;
      chiton(ctx, { top: neckLeft(0.6), hole: armhole('left'), color: mix(pal.robe, 0xfff0ea, 0.55), offset: 0.007, blouse: 0.01, cinch: 1, folds: { n1: 21, n2: 34, depth: 0.016, minDepth: 0.002, cling: 0.7 }, trim: col.trim, trimWidth: 0.018, sway: 0.8 });
      hipWrap(ctx, { top: 1.14, rise: 0.07, roll: 0.07, folds: { depth: 0.03 }, hemSlant: 0.03, seed: 7 });
      girdle(ctx, 1.0, fin.gold, 0.018, 0.022);
      pins(ctx, fin.gold, fin.paint(0xf6efe6, 0.2), [1], 0.018);
      R.roseCrown(ctx.headAdd, fin);
      R.necklace(ctx.frame('chest'), fin.gold, fin.paint(0xf6efe6, 0.15));
      armBands(ctx, fin.gold, ctx.B.bulk * 0.92); wristBands(ctx, fin.gold, 0.026, 0.0045);
      const add = ctx.frame('spine');
      rose(add, fin, [0.02, 1.105, 0.118], 0.022, 0xd9506a);
      footwear(ctx, fin.gold, fin.gold);
      PROPS.mirror(ctx.grip('L'), fin, pal);
    },
  },
  // ── Hephaestus: broad smith in exomis and leather apron, felt cap, glowing hammer ──
  hephaestus: {
    build: 'smith', face: { age: 0.6, brow: 1, jaw: 1, chin: 0.75, nose: 1.12, cheek: 0.6 }, hair: 'curls', beard: 'full',
    cloth: { stars: 0.05, wisps: 0.1, storm: 0 }, left: 'hammer', right: 'relaxed', soot: 0.85,
    dress(ctx) {
      const { col, fin, pal } = ctx;
      chiton(ctx, { top: neckLeft(0.7), hole: armhole('left'), hem: 1.5, color: col.robe, folds: { n1: 13, n2: 21, depth: 0.022 }, trim: null, blouse: 0.02, flare: 0.05 });
      // leather apron: a stiff front panel from breast to knee, scorched along the hem
      ctx.bin.add('cloth', false, drape(ctx.env, { range: [-62 * D2R, 62 * D2R], top: (th) => 0.56 + 0.1 * Math.pow(Math.abs(th) / (62 * D2R), 2), bottom: hem(1.56, 0), cols: Math.round(42 / ctx.detail), rows: Math.round(30 / ctx.detail),
        offset: 0.026, cinch: 1.0, blouse: 0, flare: 0.03, folds: { n1: 6, n2: 9, depth: 0.012, minDepth: 0.003, cling: 0.3 }, color: new THREE.Color(0x2e1d14), trim: new THREE.Color(0xc2571a), trimWidth: 0.012, trimGlow: 0.3, sway: 0.15, weights: ctx.weights, seed: 9, span: false }));
      girdle(ctx, 1.0, fin.leather, 0.04, 0.034);
      const add = ctx.frame('chest');
      { const { p, n } = onShoulder(ctx, 90, 59, 0.022); R.brooch(add, fin.bronze, p, n, 0.024, fin.glow(0xff7a22, 0.8)); }
      R.pilos(ctx.headAdd, fin);
      R.buildArmour(ctx.bin, ctx.S, ctx.B, ctx.names, 'bracers', fin.leather, ctx.detail);
      footwear(ctx, fin.leather, fin.bronze);
      PROPS.hammer(ctx.grip('L'), fin, pal);
    },
  },
  // ── Hermes: winged hat and sandals, short tunic, traveller's cloak, the herald's staff ──
  hermes: {
    build: 'youth', face: { age: 0.15, brow: 0.4, jaw: 0.5, chin: 0.5, lips: 0.6, nose: 0.96 }, hair: 'curls', beard: null,
    cloth: { stars: 0.2, wisps: 0.2, storm: 0 }, left: 'wand', right: 'relaxed',
    dress(ctx) {
      const { col, fin, pal } = ctx;
      chiton(ctx, { dip: 44, hem: 1.42, folds: { n1: 15, n2: 24, depth: 0.024 }, color: mix(pal.robe, 0xfff6e0, 0.4), flare: 0.07, blouse: 0.022 });
      girdle(ctx, 1.0, fin.leather, 0.022, 0.03);
      // chlamys clasped on the right shoulder, covering the left side
      // chlamys: the short riding cloak, clasped on the right shoulder
      cloak(ctx, { color: mix(pal.robe, 0x7a5a3a, 0.35), hem: 1.5, offset: 0.036, clasp: fin.gold, claspAt: -48, folds: { n1: 11, n2: 18, depth: 0.04 } });
      R.petasos(ctx.headAdd, fin, pal);
      R.ankleWings(ctx.frame('footL'), ctx.frame('footR'), fin);
      footwear(ctx, fin.gold, fin.gold);
      PROPS.caduceus(ctx.grip('L'), fin, pal);
    },
  },
  // ── Hades: gaunt lord of the dead, black robes edged with violet fire, spiked crown, bident ──
  hades: {
    build: 'athletic', face: { age: 0.75, brow: 0.9, jaw: 0.7, chin: 0.7, cheek: 0.1, lips: 0.3, nose: 1.05 }, hair: 'sleek', beard: 'pointed',
    cloth: { stars: 0.9, wisps: 0.15, storm: 0 }, left: 'staff', right: 'relaxed',
    dress(ctx) {
      const { col, fin, pal } = ctx;
      const fire = new THREE.Color(pal.trim);
      chiton(ctx, { dip: 50, trim: fire, trimGlow: 0.9, trimWidth: 0.026, folds: { n1: 14, n2: 23, depth: 0.034 }, blouse: 0.012 });
      shoulderSash(ctx, { color: mix(pal.robe, 0x2a2140, 0.5), trim: fire, width: 0.17, fallTo: 1.7 });
      cloak(ctx, { color: mix(pal.robe, 0x1c1630, 0.4), hem: 1.9, offset: 0.05, trim: fire, trimGlow: 0.9, collar: false });
      girdle(ctx, 1.0, fin.metal(0x4a4370, 0.3), 0.026, 0.03);
      pins(ctx, fin.dark, fin.glow(pal.aura, 1.2));
      R.darkCrown(ctx.headAdd, fin, pal);
      wristBands(ctx, fin.metal(0x4a4370, 0.3), 0.03);
      footwear(ctx, fin.dark, fin.dark);
      PROPS.bident(ctx.grip('L'), fin, pal);
    },
  },
};
