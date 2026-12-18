// Procedural tree models. One grown skeleton per species is meshed at three levels of detail:
//   near  bark tubes down to the twigs + a few hundred bent-normal leaf cards (or fronds / crystal shards)
//   mid   trunk and main limbs + a few dozen large crossed cards covering the same crown envelope
//   far   ~30-60 triangles: a spike of a trunk and lumpy vertex-coloured canopy hulls that still catch the sun
// All models stand on y = 0 (trunks start slightly below ground so they sit well on slopes), are ~1 "scale unit" tall
// as listed in TREE_INFO, and carry the vegetation vertex layout (see geo.js). No DOM access: unit-testable in node.
import { GeoBuilder, addTube, addCard, addBlob, addShard, prng, randDir, basisFor } from './geo.js';

// The first six are the simulation's tree kinds; plane, fig and shrub (oleander / myrtle) are render-only species that
// trees.js substitutes for some of them (see renderKindFor) to give the Aegean mix.
export const KINDS = ['oak', 'pine', 'olive', 'cypress', 'palm', 'crystal', 'plane', 'fig', 'shrub'];

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// ── species ─────────────────────────────────────────────────────────────────────────────────────
// levels[0] is the trunk; each further level describes the branches that grow from the previous one.
//   count [min,max] · from/to: where along the parent they emerge · angle [min,max] rad from the parent's direction
//   len [min,max] m (lenFn(t) optional multiplier along the parent) · rRatio: radius relative to the trunk base
//   taper: end radius / start radius · segs: skeleton segments · meshSegs / segsMid: segments actually meshed (near / mid)
//   wobble: random wander per segment · up: pull toward the sky per segment (negative droops)
//   sides / sidesMid: tube sides (0 = not meshed at that LOD) · leaf: foliage anchors on the branch · leafSpan: outer share they occupy
const cypressProfile = (t) => (t < 0.22 ? lerp(0.6, 1, t / 0.22) : lerp(1, 0.14, Math.pow((t - 0.22) / 0.78, 1.25)));
const SPECS = {
  oak: {
    seed: 11, flex: 0.028, barkTint: [0.92, 0.86, 0.8], leaf: 0x56793a, leafDark: 0x1c2e14, stumpR: 1.0,
    cards: 4, cardSize: [1.6, 2.2], cardSpread: 0.85, cardRandom: 0.85, aoInner: 0.34, midCards: 3, midScale: 1.0, groupLevel: 2,
    levels: [
      { len: [3.2, 3.2], r0: 0.44, taper: 0.76, segs: 5, wobble: 0.07, up: 0.25, sides: 9, sidesMid: 5, segsMid: 2, lean: 0.06, flare: 0.55, gnarl: 0.07 },
      { count: [5, 5], from: 0.6, to: 1.0, angle: [0.6, 1.15], len: [4.2, 5.4], rRatio: 0.66, taper: 0.42, segs: 5, wobble: 0.16, up: 0.1, sides: 6, sidesMid: 4, segsMid: 2, leaf: 1, leader: true, gnarl: 0.05 },
      { count: [4, 4], from: 0.3, to: 0.95, angle: [0.5, 1.1], len: [2.0, 3.0], rRatio: 0.34, taper: 0.4, segs: 3, wobble: 0.2, up: 0.06, sides: 4, sidesMid: 3, segsMid: 1, leaf: 1 },
      { count: [3, 3], from: 0.35, to: 0.95, angle: [0.5, 1.1], len: [1.0, 1.6], rRatio: 0.16, taper: 0.3, segs: 2, meshSegs: 1, wobble: 0.2, up: 0.04, sides: 3, sidesMid: 0, leaf: 1 },
    ],
  },
  olive: {
    seed: 23, flex: 0.02, barkTint: [1.55, 1.5, 1.42], leaf: 0x7d8a63, leafDark: 0x2a3323, stumpR: 0.95,
    cards: 2, cardSize: [1.0, 1.45], cardSpread: 0.55, cardRandom: 1.1, aoInner: 0.42, midCards: 2, midScale: 0.95, groupLevel: 2,
    levels: [
      { len: [1.5, 1.5], r0: 0.4, taper: 0.86, segs: 5, wobble: 0.2, up: 0.3, sides: 9, sidesMid: 5, segsMid: 2, lean: 0.22, flare: 0.5, gnarl: 0.24 },
      { count: [3, 4], from: 0.55, to: 1.0, angle: [0.45, 1.0], len: [2.2, 3.0], rRatio: 0.62, taper: 0.45, segs: 5, wobble: 0.26, up: 0.12, sides: 6, sidesMid: 4, segsMid: 2, leaf: 1, gnarl: 0.16 },
      { count: [4, 4], from: 0.3, to: 0.95, angle: [0.5, 1.2], len: [1.2, 1.9], rRatio: 0.3, taper: 0.35, segs: 3, wobble: 0.28, up: 0.05, sides: 4, sidesMid: 3, segsMid: 1, leaf: 1 },
      { count: [3, 3], from: 0.3, to: 0.95, angle: [0.5, 1.2], len: [0.6, 1.0], rRatio: 0.14, taper: 0.3, segs: 2, meshSegs: 1, wobble: 0.25, up: 0, sides: 3, sidesMid: 0, leaf: 2, leafSpan: 0.6 },
    ],
  },
  pine: {
    seed: 37, flex: 0.026, barkTint: [1.2, 0.9, 0.72], leaf: 0x44632f, leafDark: 0x162412, stumpR: 0.85,
    cards: 3, cardSize: [1.7, 2.4], cardSpread: 0.6, cardRandom: 0.5, cardUp: 1.1, aoInner: 0.4, midCards: 3, midScale: 1.0, groupLevel: 1, axisCentre: true,
    levels: [
      { len: [12.5, 12.5], r0: 0.38, taper: 0.42, segs: 8, wobble: 0.035, up: 0.12, sides: 8, sidesMid: 5, segsMid: 3, lean: 0.05, flare: 0.4, gnarl: 0.04, leaf: 1,
        stubs: { count: 5, from: 0.28, to: 0.55, len: [0.4, 0.9], angle: [1.0, 1.4] } },
      { count: [9, 10], from: 0.56, to: 0.99, angle: [0.95, 1.45], angleByT: -0.5, len: [3.4, 4.7], lenFn: (t, u) => lerp(1.15, 0.5, u), rRatio: 0.42, taper: 0.35, segs: 4, wobble: 0.1, up: 0.2, sides: 5, sidesMid: 3, segsMid: 2, leaf: 1 },
      { count: [3, 4], from: 0.4, to: 0.95, angle: [0.5, 1.0], len: [1.2, 2.0], rRatio: 0.18, taper: 0.3, segs: 2, meshSegs: 1, wobble: 0.15, up: 0.22, sides: 3, sidesMid: 0, leaf: 2, leafSpan: 0.5 },
    ],
  },
  cypress: {
    seed: 41, flex: 0.04, barkTint: [1.1, 0.98, 0.9], leaf: 0x314c26, leafDark: 0x0f1a0c, stumpR: 0.6,
    cards: 2, cardSize: [1.35, 1.75], cardAspect: 1.55, cardSpread: 0.3, cardRandom: 0.45, cardVertical: true, aoInner: 0.5, midCards: 2, midScale: 1.0, axisCentre: true,
    midGroup: (a, H) => Math.floor(clamp01(a.y / H) * 5.999),
    levels: [
      { len: [12.6, 12.6], r0: 0.26, taper: 0.12, segs: 7, wobble: 0.02, up: 0.3, sides: 7, sidesMid: 4, segsMid: 2, lean: 0.02, flare: 0.35, gnarl: 0.03, leaf: 1 },
      { count: [34, 36], from: 0.09, to: 0.97, angle: [0.3, 0.55], len: [1.3, 2.0], lenFn: cypressProfile, rRatio: 0.3, taper: 0.3, segs: 2, meshSegs: 1, wobble: 0.06, up: 0.35, sides: 3, sidesMid: 3, midEvery: 3, segsMid: 1, leaf: 2, leafSpan: 0.55 },
    ],
  },
  palm: {
    seed: 53, flex: 0.05, barkTint: [1.3, 1.12, 0.9], leaf: 0x55782f, leafDark: 0x1d2d12, stumpR: 0.7,
    aoInner: 0.5,
    levels: [
      { len: [8.6, 8.6], r0: 0.3, taper: 0.8, segs: 9, wobble: 0.03, up: 0.2, sides: 8, sidesMid: 5, segsMid: 3, lean: 0.16, flare: 0.5, rings: 0.07, gnarl: 0 },
    ],
  },
  // oriental plane: a tall, broad shade tree of springs and squares, pale flaking bark, open crown of big leaves
  plane: {
    seed: 71, flex: 0.024, barkTint: [1.75, 1.72, 1.55], leaf: 0x5f8040, leafDark: 0x1e3016, stumpR: 1.1,
    cards: 4, cardSize: [1.9, 2.6], cardSpread: 0.95, cardRandom: 0.8, aoInner: 0.36, midCards: 3, midScale: 1.05, groupLevel: 2,
    levels: [
      { len: [4.6, 4.6], r0: 0.52, taper: 0.7, segs: 5, wobble: 0.05, up: 0.28, sides: 9, sidesMid: 5, segsMid: 2, lean: 0.05, flare: 0.45, gnarl: 0.04 },
      { count: [5, 5], from: 0.62, to: 1.0, angle: [0.45, 0.95], len: [5.0, 6.6], rRatio: 0.62, taper: 0.4, segs: 5, wobble: 0.13, up: 0.13, sides: 6, sidesMid: 4, segsMid: 2, leaf: 1, leader: true, gnarl: 0.03 },
      { count: [4, 4], from: 0.3, to: 0.95, angle: [0.5, 1.1], len: [2.4, 3.4], rRatio: 0.32, taper: 0.4, segs: 3, wobble: 0.18, up: 0.07, sides: 4, sidesMid: 3, segsMid: 1, leaf: 1 },
      { count: [3, 3], from: 0.35, to: 0.95, angle: [0.5, 1.1], len: [1.1, 1.7], rRatio: 0.15, taper: 0.3, segs: 2, meshSegs: 1, wobble: 0.2, up: 0.04, sides: 3, sidesMid: 0, leaf: 1 },
    ],
  },
  // fig: low and wider than tall, several smooth grey limbs from a short bole, a dense dome of big dark leaves
  fig: {
    seed: 83, flex: 0.022, barkTint: [1.45, 1.42, 1.35], leaf: 0x465e2e, leafDark: 0x15230e, stumpR: 0.9,
    cards: 3, cardSize: [1.5, 2.0], cardSpread: 0.7, cardRandom: 0.75, aoInner: 0.32, midCards: 3, midScale: 1.0, groupLevel: 1,
    levels: [
      { len: [0.9, 0.9], r0: 0.34, taper: 0.9, segs: 2, wobble: 0.1, up: 0.3, sides: 8, sidesMid: 5, segsMid: 1, lean: 0.12, flare: 0.5, gnarl: 0.08 },
      { count: [5, 5], from: 0.6, to: 1.0, angle: [0.7, 1.15], len: [3.0, 3.8], rRatio: 0.56, taper: 0.45, segs: 4, wobble: 0.2, up: 0.14, sides: 6, sidesMid: 4, segsMid: 2, leaf: 1, gnarl: 0.06 },
      { count: [3, 4], from: 0.3, to: 0.95, angle: [0.5, 1.1], len: [1.3, 2.0], rRatio: 0.26, taper: 0.38, segs: 3, wobble: 0.24, up: 0.1, sides: 4, sidesMid: 3, segsMid: 1, leaf: 1 },
      { count: [2, 3], from: 0.4, to: 0.95, angle: [0.5, 1.1], len: [0.6, 1.0], rRatio: 0.12, taper: 0.3, segs: 2, meshSegs: 1, wobble: 0.2, up: 0.05, sides: 3, sidesMid: 0, leaf: 1 },
    ],
  },
  // oleander and myrtle: a multi-stemmed evergreen shrub of yards, stream beds and roadsides, in flower
  shrub: {
    seed: 97, flex: 0.035, barkTint: [1.1, 1.0, 0.9], leaf: 0x3e5a2c, leafDark: 0x13200d, stumpR: 0.5,
    cards: 3, cardSize: [0.85, 1.2], cardSpread: 0.45, cardRandom: 0.9, aoInner: 0.4, midCards: 2, midScale: 0.95, groupLevel: 1,
    levels: [
      { len: [0.35, 0.35], r0: 0.12, taper: 0.9, segs: 1, wobble: 0.05, up: 0.3, sides: 5, sidesMid: 4, segsMid: 1, lean: 0.05, flare: 0.3, gnarl: 0 },
      { count: [7, 7], from: 0.5, to: 1.0, angle: [0.18, 0.62], len: [2.0, 2.7], rRatio: 0.45, taper: 0.4, segs: 3, wobble: 0.14, up: 0.08, sides: 4, sidesMid: 3, segsMid: 1, leaf: 2, leafSpan: 0.55 },
      { count: [2, 2], from: 0.45, to: 0.95, angle: [0.4, 0.9], len: [0.6, 0.9], rRatio: 0.18, taper: 0.3, segs: 2, meshSegs: 1, wobble: 0.2, up: 0.05, sides: 3, sidesMid: 0, leaf: 1 },
    ],
  },
  crystal: {
    seed: 67, flex: 0, barkTint: [0.55, 0.7, 0.95], leaf: 0x8fe9ff, leafDark: 0x3a3fa8, stumpR: 0.9,
    aoInner: 0.7, groupLevel: 1,
    levels: [
      { len: [4.2, 4.2], r0: 0.42, taper: 0.62, segs: 3, wobble: 0.16, up: 0.2, sides: 6, sidesMid: 5, segsMid: 2, lean: 0.1, flare: 0.25, gnarl: 0 },
      { count: [5, 6], from: 0.45, to: 1.0, angle: [0.5, 1.1], len: [2.2, 3.6], rRatio: 0.6, taper: 0.12, segs: 2, wobble: 0.22, up: 0.1, sides: 5, sidesMid: 4, segsMid: 1, leaf: 1, leader: true },
      { count: [2, 3], from: 0.3, to: 0.85, angle: [0.6, 1.2], len: [0.9, 1.6], rRatio: 0.2, taper: 0.1, segs: 1, wobble: 0, up: 0, sides: 4, sidesMid: 0, leaf: 1 },
    ],
  },
};

/** sRGB hex → linear [r,g,b] (vertex colours are linear). */
function lin(hex) {
  const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
}

// ── skeleton ────────────────────────────────────────────────────────────────────────────────────
function samplePath(pts, t, out) {
  const f = clamp01(t) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), k = f - i;
  const a = pts[i], b = pts[i + 1];
  out.x = lerp(a.x, b.x, k); out.y = lerp(a.y, b.y, k); out.z = lerp(a.z, b.z, k); out.r = lerp(a.r, b.r, k);
  let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; const l = Math.hypot(dx, dy, dz) || 1;
  out.dx = dx / l; out.dy = dy / l; out.dz = dz / l;
  return out;
}

function growSkeleton(spec, rnd) {
  const branches = [], anchors = [];
  const w = [0, 0, 0], R = [0, 0, 0], U = [0, 0, 0];
  const r00 = spec.levels[0].r0;
  function grow(sx, sy, sz, dx, dy, dz, len, r0, level, group, dead) {
    const L = spec.levels[level] || spec.levels[spec.levels.length - 1];
    const n = dead ? 1 : L.segs, step = len / n;
    const pts = [{ x: sx, y: sy, z: sz, r: r0 }];
    let px = sx, py = sy, pz = sz;
    for (let i = 1; i <= n; i++) {
      const f = i / n;
      randDir(rnd, w);
      dx += w[0] * L.wobble; dy += w[1] * L.wobble * 0.5 + (dead ? 0 : L.up); dz += w[2] * L.wobble;
      const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      px += dx * step; py += dy * step; pz += dz * step;
      pts.push({ x: px, y: py, z: pz, r: r0 * lerp(1, dead ? 0.35 : L.taper, f) });
    }
    const id = branches.length;
    branches.push({ pts, level, len, dead: !!dead });
    if (dead) return id;
    if (level === (spec.groupLevel ?? 1)) group = id;
    const tmp = {};
    const spawn = (C, k, cnt, az0, isStub) => {
      const t = lerp(C.from, C.to, (k + 0.15 + rnd() * 0.7) / cnt);
      samplePath(pts, t, tmp);
      const tan = [tmp.dx, tmp.dy, tmp.dz];
      const az = az0 + k * 2.39996 + (rnd() - 0.5) * 0.9;
      basisFor(tan, az, R, U);
      let ang = lerp(C.angle[0], C.angle[1], rnd()) + (C.angleByT || 0) * t;
      if (C.leader && k === cnt - 1) ang *= 0.25; // the last child continues the parent upward
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const clen = lerp(C.len[0], C.len[1], rnd()) * (C.lenFn ? C.lenFn(t, (t - C.from) / Math.max(1e-3, C.to - C.from)) : 1);
      const cr = isStub ? tmp.r * 0.3 : Math.min(tmp.r * 0.82, r00 * C.rRatio);
      grow(tmp.x, tmp.y, tmp.z, tan[0] * ca + R[0] * sa, tan[1] * ca + R[1] * sa, tan[2] * ca + R[2] * sa, clen, cr, level + 1, group, isStub);
    };
    const next = spec.levels[level + 1];
    if (next) {
      const cnt = next.count[0] + Math.floor(rnd() * (next.count[1] - next.count[0] + 1)), az0 = rnd() * 6.283;
      for (let k = 0; k < cnt; k++) spawn(next, k, cnt, az0, false);
    }
    if (L.stubs) { const az0 = rnd() * 6.283; for (let k = 0; k < L.stubs.count; k++) spawn(L.stubs, k, L.stubs.count, az0, true); }
    for (let a = 0; a < (L.leaf || 0); a++) {
      samplePath(pts, 1 - (a * (L.leafSpan || 0.5)) / L.leaf, tmp);
      anchors.push({ x: tmp.x, y: tmp.y, z: tmp.z, dx: tmp.dx, dy: tmp.dy, dz: tmp.dz, group, level });
    }
    return id;
  }
  const T = spec.levels[0], la = rnd() * 6.283, len = lerp(T.len[0], T.len[1], rnd());
  grow(0, -0.35, 0, Math.cos(la) * T.lean, 1, Math.sin(la) * T.lean, len + 0.35, T.r0, 0, -1, false);
  // crown metrics
  let cx = 0, cy = 0, cz = 0, top = 0, bottom = 1e9, rad = 0;
  for (const a of anchors) { cx += a.x; cy += a.y; cz += a.z; top = Math.max(top, a.y); bottom = Math.min(bottom, a.y); }
  const n = Math.max(1, anchors.length);
  cx /= n; cy /= n; cz /= n;
  for (const a of anchors) rad = Math.max(rad, Math.hypot(a.x - cx, a.z - cz));
  if (!anchors.length) { const tp = branches[0].pts[branches[0].pts.length - 1]; cx = tp.x; cy = tp.y; cz = tp.z; top = tp.y; bottom = tp.y; }
  return { branches, anchors, crown: { x: cx, y: cy, z: cz, top, bottom, r: rad } };
}

function decimate(pts, segs) {
  if (!segs || segs >= pts.length - 1) return pts;
  const out = [];
  for (let i = 0; i <= segs; i++) out.push(pts[Math.round((i / segs) * (pts.length - 1))]);
  return out;
}

// ── bark ────────────────────────────────────────────────────────────────────────────────────────
function meshBark(spec, sk, H, lod) {
  const gb = new GeoBuilder();
  const nLevels = spec.levels.length;
  const rnd = prng(spec.seed * 977 + 5);
  let midCounter = 0;
  for (const br of sk.branches) {
    const L = spec.levels[br.level];
    let sides = lod === 0 ? L.sides : L.sidesMid;
    if (br.dead) sides = lod === 0 ? 4 : 0;
    if (!sides) continue;
    if (lod === 1 && L.midEvery && (midCounter++ % L.midEvery) !== 0) continue;
    const pts = br.dead ? br.pts : decimate(br.pts, lod === 0 ? L.meshSegs : L.segsMid);
    const phase = rnd(), lobes = 4 + Math.floor(rnd() * 3), lobePh = rnd() * 6.283;
    const level = br.level, r0 = br.pts[0].r;
    addTube(gb, pts, {
      sides, uvScale: 1.7, uRepeat: Math.max(1, Math.round((r0 * 6.283) / 1.3)), tint: spec.barkTint, v0: rnd() * 3,
      radiusFn: (i, ang, p) => {
        let m = 1;
        if (level === 0 && L.flare) m += L.flare * Math.exp(-Math.max(0, p.y + 0.35) / 0.5) * (1 + 0.4 * Math.sin(ang * lobes + lobePh));
        if (L.gnarl) m += L.gnarl * (Math.sin(ang * 3 + i * 1.7 + lobePh) * 0.6 + Math.sin(ang * 5 - i * 2.3) * 0.4);
        if (L.rings) m += L.rings * Math.sin(p.y * 9);
        return m;
      },
      // baked occlusion: wood darkens up inside the crown and at the very foot
      shade: (i, p) => (level === 0 ? lerp(0.78, 1, clamp01((p.y + 0.2) / 0.9)) * lerp(1, 0.78, clamp01((p.y - sk.crown.bottom * 0.6) / Math.max(1, H * 0.4))) : 0.74 - 0.06 * level),
      sway: (i, p) => {
        const h = clamp01(p.y / H);
        return [h * h * H * spec.flex, level === 0 ? 0 : (0.22 * level / nLevels) * (i / Math.max(1, pts.length - 1)), phase];
      },
    });
  }
  return gb;
}

// ── foliage (leaf cards) ────────────────────────────────────────────────────────────────────────
function cardColour(spec, rnd, outer, hFrac) {
  const b = lerp(spec.aoInner, 1, Math.pow(clamp01(outer), 1.25)) * lerp(0.72, 1.04, clamp01(hFrac)) * (0.9 + rnd() * 0.2);
  return [b * (0.94 + rnd() * 0.12), b, b * (0.9 + rnd() * 0.2)];
}

function meshFoliage(spec, sk, H, lod) {
  const gb = new GeoBuilder();
  const rnd = prng(spec.seed * 131 + lod * 17 + 3);
  const cr = sk.crown, centre = [cr.x, cr.y - (cr.top - cr.bottom) * 0.25, cr.z];
  const n = [0, 0, 0], R = [0, 0, 0], U = [0, 0, 0], w = [0, 0, 0];
  const swayFn = (y) => { const h = clamp01(y / H); return [h * h * H * spec.flex, 1]; };
  const tile = () => { const i = Math.floor(rnd() * 2), j = Math.floor(rnd() * 2); return [i * 0.5 + 0.004, j * 0.5 + 0.004, i * 0.5 + 0.496, j * 0.5 + 0.496]; };
  const crownH = Math.max(0.5, cr.top - cr.bottom), crownR = Math.max(0.5, cr.r);
  const emit = (ax, ay, az, size, normalDir, vertical, upMix, col) => {
    n[0] = normalDir[0]; n[1] = normalDir[1]; n[2] = normalDir[2];
    if (vertical) n[1] *= 0.15;
    if (upMix) n[1] += upMix;
    const l = Math.hypot(n[0], n[1], n[2]) || 1; n[0] /= l; n[1] /= l; n[2] /= l;
    if (vertical) {
      // keep the card upright: R horizontal, U mostly up
      const rl = Math.hypot(n[2], n[0]) || 1;
      R[0] = n[2] / rl; R[1] = 0; R[2] = -n[0] / rl;
      U[0] = n[1] * R[2]; U[1] = n[2] * R[0] - n[0] * R[2]; U[2] = -n[1] * R[0];
    } else basisFor(n, rnd() * 6.283, R, U);
    const c = spec.axisCentre ? [0, Math.min(ay, cr.top) - crownR * 0.4, 0] : centre;
    addCard(gb, ax, ay, az, R, U, size, size * (spec.cardAspect || 1), tile(), c, col, swayFn, rnd(), spec.cardVertical ? 0.18 : 0.4);
  };
  if (lod === 0) {
    for (const a of sk.anchors) {
      const outward = spec.axisCentre ? [a.x, 0.15, a.z] : [a.x - centre[0], a.y - centre[1], a.z - centre[2]];
      const ol = Math.hypot(outward[0], outward[1], outward[2]) || 1;
      const outer = spec.axisCentre ? Math.hypot(a.x, a.z) / crownR : ol / Math.max(crownR, crownH * 0.6);
      for (let k = 0; k < spec.cards; k++) {
        randDir(rnd, w);
        const sp = spec.cardSpread * (0.3 + rnd() * 0.7);
        const size = lerp(spec.cardSize[0], spec.cardSize[1], rnd());
        randDir(rnd, n);
        const nd = [outward[0] / ol + n[0] * spec.cardRandom, outward[1] / ol + n[1] * spec.cardRandom, outward[2] / ol + n[2] * spec.cardRandom];
        emit(a.x + w[0] * sp, a.y + w[1] * sp * 0.7 + (spec.cardVertical ? size * 0.2 : 0), a.z + w[2] * sp, size, nd, spec.cardVertical, spec.cardUp || 0,
          cardColour(spec, rnd, outer + (rnd() - 0.5) * 0.3, (a.y - cr.bottom) / crownH));
      }
    }
  } else {
    // mid: one bundle of large crossed cards per limb group, covering what the near cards cover
    const groups = new Map();
    for (const a of sk.anchors) {
      const key = spec.midGroup ? spec.midGroup(a, H) : a.group;
      let g = groups.get(key); if (!g) groups.set(key, g = []);
      g.push(a);
    }
    for (const g of groups.values()) {
      let gx = 0, gy = 0, gz = 0, spread = 0;
      for (const a of g) { gx += a.x; gy += a.y; gz += a.z; }
      gx /= g.length; gy /= g.length; gz /= g.length;
      for (const a of g) spread = Math.max(spread, Math.hypot(a.x - gx, a.y - gy, a.z - gz));
      const size = (spread * 1.5 + lerp(spec.cardSize[0], spec.cardSize[1], 0.5)) * spec.midScale;
      const out = spec.axisCentre ? [gx, 0.1, gz] : [gx - centre[0], gy - centre[1], gz - centre[2]];
      const ol = Math.hypot(out[0], out[1], out[2]) || 1; out[0] /= ol; out[1] /= ol; out[2] /= ol;
      const side = [out[2], 0, -out[0]];
      const outer = spec.axisCentre ? Math.hypot(gx, gz) / crownR : ol / Math.max(crownR, crownH * 0.6);
      const hF = (gy - cr.bottom) / crownH;
      for (let k = 0; k < spec.midCards; k++) {
        const j = () => (rnd() - 0.5) * 0.5;
        if (spec.cardVertical) {
          const a = rnd() * Math.PI;
          emit(gx, gy + size * 0.1, gz, size * 0.72, [Math.cos(a + k * 1.57), 0, Math.sin(a + k * 1.57)], true, 0, cardColour(spec, rnd, 0.9, hF));
        } else if (k === 0) emit(gx, gy, gz, size, [out[0] + j(), out[1] + j(), out[2] + j()], false, spec.cardUp ? 0.4 : 0, cardColour(spec, rnd, outer + 0.15, hF));
        else if (k === 1) emit(gx, gy + size * 0.05, gz, size * 0.92, [j() * 0.6, 1, j() * 0.6], false, 0, cardColour(spec, rnd, outer + 0.3, hF + 0.2));
        else emit(gx, gy, gz, size * 0.95, [side[0] + j(), j(), side[2] + j()], false, 0, cardColour(spec, rnd, outer, hF));
      }
    }
  }
  return gb;
}

// ── palm fronds ─────────────────────────────────────────────────────────────────────────────────
function meshPalmFronds(spec, sk, H, lod) {
  const gb = new GeoBuilder();
  const rnd = prng(spec.seed * 71 + lod);
  const trunk = sk.branches[0].pts, top = trunk[trunk.length - 1];
  const nFronds = lod === 0 ? 19 : lod === 1 ? 10 : 7, segs = lod === 0 ? 6 : lod === 1 ? 3 : 2;
  const sway = (y, f) => { const h = clamp01(y / H); return [h * h * H * spec.flex, 0.25 + f * 1.5]; };
  for (let k = 0; k < nFronds; k++) {
    const az = k * 2.39996 + rnd() * 0.5, age = (k + rnd() * 0.6) / nFronds; // 0 = young (upright), 1 = old (drooping)
    const dead = lod === 0 && age > 0.86;
    const len = (lod === 2 ? 4.3 : lerp(3.2, 4.4, rnd())) * (dead ? 0.8 : 1), width = lod === 2 ? 1.5 : lerp(1.05, 1.35, rnd());
    let el = lerp(1.25, -0.15, Math.pow(age, 0.9)) + (rnd() - 0.5) * 0.15; // elevation of the launch direction
    const droop = lerp(0.9, 1.7, age) / segs;
    const ca = Math.cos(az), sa = Math.sin(az);
    let px = top.x + ca * 0.12, py = top.y - 0.1, pz = top.z + sa * 0.12;
    const tileV = k % 2 ? [0.02, 0.48] : [0.52, 0.98];
    const base = dead ? [0.95, 0.62, 0.32] : [lerp(0.75, 1.05, rnd()), lerp(0.8, 1.05, 1 - age * 0.3), lerp(0.7, 1, rnd())];
    let prev = null;
    for (let i = 0; i <= segs; i++) {
      const f = i / segs;
      const dy = Math.sin(el), dh = Math.cos(el);
      // spine direction d, side axis s (horizontal), leaflets fold down slightly from the spine
      const sx = -sa, sz = ca;
      const w = width * (lod === 2 ? 0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, f + 0.25)) : Math.sin(Math.PI * Math.min(1, f * 0.9 + 0.1)) * 0.9 + 0.1) * 0.5;
      const fold = lod === 0 ? 0.28 * w : 0.12 * w;
      const nx = -ca * dy, ny = dh, nz = -sa * dy; // spine normal (up-ish)
      const shade = lerp(spec.aoInner, 1, clamp01(f * 1.6)) * (0.9 + rnd() * 0.15);
      const col = [base[0] * shade, base[1] * shade, base[2] * shade];
      const sw = sway(py, f), ph = (k * 0.37) % 1, u = lerp(0.01, 0.99, f);
      const row = [];
      if (lod === 0) {
        row.push(gb.v(px - sx * w - nx * fold, py - ny * fold - 0.02, pz - sz * w - nz * fold, nx * 0.8 - sx * 0.4, ny * 0.8 + 0.3, nz * 0.8 - sz * 0.4, u, tileV[0], col[0], col[1], col[2], sw[0], sw[1], ph, 1));
        row.push(gb.v(px, py, pz, nx, ny + 0.3, nz, u, (tileV[0] + tileV[1]) / 2, col[0], col[1], col[2], sw[0], sw[1] * 0.8, ph, 1));
        row.push(gb.v(px + sx * w - nx * fold, py - ny * fold - 0.02, pz + sz * w - nz * fold, nx * 0.8 + sx * 0.4, ny * 0.8 + 0.3, nz * 0.8 + sz * 0.4, u, tileV[1], col[0], col[1], col[2], sw[0], sw[1], ph, 1));
      } else {
        row.push(gb.v(px - sx * w, py - fold, pz - sz * w, nx - sx * 0.3, ny + 0.3, nz - sz * 0.3, u, tileV[0], col[0], col[1], col[2], sw[0], sw[1], ph, 1));
        row.push(gb.v(px + sx * w, py - fold, pz + sz * w, nx + sx * 0.3, ny + 0.3, nz + sz * 0.3, u, tileV[1], col[0], col[1], col[2], sw[0], sw[1], ph, 1));
      }
      if (prev) for (let j = 0; j < row.length - 1; j++) gb.quad(prev[j], prev[j + 1], row[j + 1], row[j]);
      prev = row;
      const st = len / segs;
      px += ca * dh * st; py += dy * st; pz += sa * dh * st;
      el -= droop;
    }
  }
  return gb;
}

// ── crystal shards ──────────────────────────────────────────────────────────────────────────────
function meshCrystalShards(spec, sk, lod) {
  const gb = new GeoBuilder();
  const rnd = prng(spec.seed * 211 + lod);
  const cA = lin(spec.leaf), cB = lin(spec.leafDark), d = [0, 0, 0], w = [0, 0, 0];
  const n = lod === 0 ? 3 : 1;
  for (const a of sk.anchors) {
    for (let k = 0; k < n; k++) {
      randDir(rnd, w);
      d[0] = a.dx + w[0] * 0.7; d[1] = a.dy + w[1] * 0.5 + 0.35; d[2] = a.dz + w[2] * 0.7;
      const l = Math.hypot(d[0], d[1], d[2]) || 1; d[0] /= l; d[1] /= l; d[2] /= l;
      const len = (lod === 0 ? lerp(0.7, 1.5, rnd()) : lerp(1.4, 2.1, rnd())), t = rnd();
      const col = [lerp(cB[0], cA[0], t), lerp(cB[1], cA[1], t), lerp(cB[2], cA[2], t)];
      addShard(gb, [a.x - d[0] * 0.15, a.y - d[1] * 0.15, a.z - d[2] * 0.15], d, len, len * lerp(0.12, 0.2, rnd()), lod === 0 ? 6 : 4, col, [col[0] * 1.6 + 0.2, col[1] * 1.6 + 0.2, col[2] * 1.6 + 0.2]);
    }
  }
  return gb;
}

// ── far LOD: one tiny merged mesh per species, vertex coloured ──────────────────────────────────
function addLathe(gb, cx, cz, profile, seg, rnd, lump, colFn, sway, leaf) {
  const rows = [];
  for (let i = 0; i < profile.length; i++) {
    const y = profile[i][0], r = profile[i][1], row = [];
    const slope = i === 0 ? 0.5 : i === profile.length - 1 ? 0.6 : (profile[i - 1][1] - profile[i + 1][1]) / Math.max(0.01, profile[i + 1][0] - profile[i - 1][0]);
    if (r <= 0.001) {
      const c = colFn(0, 1, 0, y), s = sway(y);
      row.push(gb.v(cx, y, cz, 0, i === 0 ? -1 : 1, 0, 0.5, i / (profile.length - 1), c[0], c[1], c[2], s[0], s[1], 0, leaf));
    } else {
      for (let j = 0; j < seg; j++) {
        const th = (j + (i % 2) * 0.5) / seg * Math.PI * 2, k = 1 + (rnd() - 0.5) * 2 * lump;
        let nx = Math.cos(th), ny = slope, nz = Math.sin(th); const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
        const c = colFn(nx, ny, nz, y), s = sway(y);
        row.push(gb.v(cx + Math.cos(th) * r * k, y, cz + Math.sin(th) * r * k, nx, ny, nz, j / seg, i / (profile.length - 1), c[0], c[1], c[2], s[0], s[1], 0, leaf));
      }
    }
    rows.push(row);
  }
  // rows run bottom → top
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i], b = rows[i + 1];
    for (let j = 0; j < seg; j++) {
      const j1 = (j + 1) % seg;
      if (a.length === 1) gb.tri(a[0], b[j], b[j1]);
      else if (b.length === 1) gb.tri(a[j], b[0], a[j1]);
      else if (i % 2 === 0) { gb.tri(a[j], b[j], a[j1]); gb.tri(a[j1], b[j], b[j1]); }
      else { gb.tri(a[j], b[j1], a[j1]); gb.tri(a[j], b[j], b[j1]); }
    }
  }
}

/** Big crossed leaf cards through a crown (far LOD silhouettes): `vertical` upright cards + optionally a horizontal cap. */
function addCrossCards(gb, spec, rnd, cx, cy, cz, w, h, vertical, cap, centre, sway, bright) {
  const tile = () => { const i = Math.floor(rnd() * 2), j = Math.floor(rnd() * 2); return [i * 0.5 + 0.004, j * 0.5 + 0.004, i * 0.5 + 0.496, j * 0.5 + 0.496]; };
  const a0 = rnd() * Math.PI;
  for (let k = 0; k < vertical; k++) {
    const a = a0 + (k / vertical) * Math.PI, b = bright * (0.9 + rnd() * 0.2);
    addCard(gb, cx, cy, cz, [Math.cos(a), 0, Math.sin(a)], [0, 1, 0], w, h, tile(), centre, [b, b, b * 0.96], sway, rnd(), 0.35);
  }
  if (cap) {
    const b = bright * 1.08;
    addCard(gb, cx, cy + h * cap, cz, [1, 0, 0], [0, 0.12, 1], w * 0.96, w * 0.96, tile(), centre, [b, b, b * 0.96], sway, rnd(), 0.6);
  }
}

function meshFar(kind, spec, sk, H) {
  const gb = new GeoBuilder();
  const rnd = prng(spec.seed * 389 + 1);
  const leaf = lin(spec.leaf), dark = lin(spec.leafDark), cr = sk.crown;
  const bark = lin(0x4a3b2e).map((c, i) => c * spec.barkTint[i]);
  const sway = (y) => { const h = clamp01(y / H); return [h * h * H * spec.flex, 0.4]; };
  // the solid core is the shaded inside of the crown: dark below, a muted leaf tone on top; the cards add the leafy rim
  const coreCol = (nx, ny, nz) => {
    const t = clamp01(0.2 + ny * 0.35) * (0.75 + rnd() * 0.3);
    return [lerp(dark[0], leaf[0] * 0.8, t), lerp(dark[1], leaf[1] * 0.8, t), lerp(dark[2], leaf[2] * 0.8, t)];
  };
  const trunk = sk.branches[0].pts, tTop = trunk[trunk.length - 1];
  const trunkTo = kind === 'cypress' ? H * 0.5 : kind === 'palm' ? tTop.y : Math.max(1, cr.bottom + (cr.top - cr.bottom) * 0.35);
  const f = clamp01(trunkTo / Math.max(0.1, tTop.y));
  const tp = { dx: 0, dy: 0, dz: 0 }; samplePath(trunk, f, tp);
  addTube(gb, [{ x: 0, y: -0.35, z: 0, r: trunk[0].r * 1.25 }, { x: tp.x, y: tp.y, z: tp.z, r: Math.max(0.05, tp.r) }], {
    sides: kind === 'cypress' ? 3 : 4, tint: kind === 'crystal' ? lin(0x2b3f8a) : bark, sway: (i, p) => [sway(p.y)[0], 0, 0], shade: () => 0.9, w: 0.25,
  });
  if (kind === 'oak' || kind === 'olive' || kind === 'plane' || kind === 'fig' || kind === 'shrub') {
    const ry = Math.max(1.2, (cr.top - cr.bottom) * 0.5 + 0.9), rxy = cr.r + 0.8, cy = cr.y + ry * 0.12;
    // the core is a flat dark lens low in the crown: the shaded underside of the canopy from the side, and hidden
    // under the leafy cap card (at cy + 0.72 ry) from above, so the crown never reads as a smooth dome
    addBlob(gb, cr.x, cy - ry * 0.28, cr.z, rxy * 0.62, ry * 0.26, rxy * 0.6, 6, 3, rnd, 0.3, coreCol, sway, 0.5);
    addCrossCards(gb, spec, rnd, cr.x, cy, cr.z, rxy * 2.25, ry * 2.25, kind === 'olive' || kind === 'shrub' ? 2 : 3, 0.32, [cr.x, cy - ry * 0.3, cr.z], sway, 0.95);
  } else if (kind === 'pine') {
    const top = cr.top + 0.9, r = cr.r + 1.0, bottom = cr.bottom - 0.5;
    const cy = lerp(bottom, top, 0.6), ry = (top - bottom) * 0.5;
    addBlob(gb, cr.x * 0.6, cy - ry * 0.25, cr.z * 0.6, r * 0.56, ry * 0.26, r * 0.53, 6, 3, rnd, 0.3, coreCol, sway, 0.5);
    addCrossCards(gb, spec, rnd, cr.x * 0.6, cy, cr.z * 0.6, r * 2.35, ry * 2.3, 3, 0.32, [0, cy - ry * 0.4, 0], sway, 0.95);
  } else if (kind === 'cypress') {
    const R = 1.05;
    addLathe(gb, 0, 0, [[0.8, 0], [1.6, R * 0.7], [H * 0.3, R * 0.9], [H * 0.62, R * 0.62], [H * 0.86, R * 0.3], [H * 0.99, 0]], 5, rnd, 0.1,
      (nx, ny, nz, y) => { const c = coreCol(nx, ny * 0.5 + 0.25, nz); const k = lerp(0.7, 1.05, clamp01(y / H)); return [c[0] * k, c[1] * k, c[2] * k]; }, sway, 0.5);
    for (let k = 0; k < 3; k++) {
      const y = lerp(H * 0.2, H * 0.84, k / 2), wdt = lerp(3.3, 2.0, k / 2);
      addCrossCards(gb, spec, rnd, 0, y, 0, wdt, H * 0.42, 2, 0, [0, y - 1, 0], sway, 0.95);
    }
  } else if (kind === 'palm') {
    append(gb, meshPalmFronds(spec, sk, H, 2));
  } else {
    const d = [0, 0, 0], w = [0, 0, 0];
    for (let k = 0; k < 6; k++) {
      const a = sk.anchors[Math.floor(rnd() * sk.anchors.length)] || { x: 0, y: H * 0.6, z: 0 };
      randDir(rnd, w);
      d[0] = w[0] * 0.6; d[1] = 0.8 + w[1] * 0.3; d[2] = w[2] * 0.6;
      const l = Math.hypot(d[0], d[1], d[2]); d[0] /= l; d[1] /= l; d[2] /= l;
      const t = rnd(), col = [lerp(dark[0], leaf[0], t), lerp(dark[1], leaf[1], t), lerp(dark[2], leaf[2], t)];
      addShard(gb, [a.x * 0.8, a.y - 1.2, a.z * 0.8], d, lerp(2.2, 3.4, rnd()), lerp(0.45, 0.7, rnd()), 3, col, [col[0] * 1.5 + 0.15, col[1] * 1.5 + 0.15, col[2] * 1.5 + 0.15]);
    }
  }
  return gb;
}

/** The shaded heart of a crown for the mid LOD (solid, vertex coloured): keeps crowns from looking see-through. */
function addMidCore(gb, kind, spec, sk, H) {
  if (kind !== 'oak' && kind !== 'olive' && kind !== 'pine' && kind !== 'plane' && kind !== 'fig' && kind !== 'shrub') return;
  const rnd = prng(spec.seed * 53 + 9), cr = sk.crown;
  const leaf = lin(spec.leaf), dark = lin(spec.leafDark);
  const sway = (y) => { const h = clamp01(y / H); return [h * h * H * spec.flex, 0.3]; };
  // kept dark and low in the crown: it is the shaded interior seen between the leaf cards, never a lit dome on top
  const col = (nx, ny) => { const t = clamp01(0.12 + ny * 0.2) * (0.7 + rnd() * 0.3); return [lerp(dark[0], leaf[0] * 0.7, t), lerp(dark[1], leaf[1] * 0.7, t), lerp(dark[2], leaf[2] * 0.7, t)]; };
  const ry = Math.max(1, (cr.top - cr.bottom) * 0.5), rxy = cr.r;
  if (kind === 'pine') addBlob(gb, cr.x * 0.6, lerp(cr.bottom, cr.top, 0.5), cr.z * 0.6, rxy * 0.5, ry * 0.3, rxy * 0.48, 6, 3, rnd, 0.2, col, sway, 0.5);
  else addBlob(gb, cr.x, cr.y - ry * 0.12, cr.z, rxy * 0.52, ry * 0.3, rxy * 0.5, 6, 3, rnd, 0.22, col, sway, 0.5);
}

/** Append builder b into a. */
function append(a, b) {
  const off = a.count;
  for (const k of ['p', 'n', 't', 'c', 's']) for (let i = 0; i < b[k].length; i++) a[k].push(b[k][i]);
  for (let i = 0; i < b.i.length; i++) a.i.push(b.i[i] + off);
  a.count += b.count;
}

// ── public ──────────────────────────────────────────────────────────────────────────────────────
/**
 * Build every LOD of one species.
 * → { height, crownR, near:{bark, leaf}, mid:{bark, leaf}, far, stumpR, tris:{near, mid, far} }  (all BufferGeometry)
 */
export function buildTreeModel(kind) {
  const spec = SPECS[kind] || SPECS.oak;
  const sk = growSkeleton(spec, prng(spec.seed));
  const maxCard = spec.cardSize ? spec.cardSize[1] * 0.5 : kind === 'palm' ? 1.2 : 1.0;
  const H = Math.max(2, sk.crown.top + maxCard * (spec.cardAspect || 1));
  const leafNear = kind === 'palm' ? meshPalmFronds(spec, sk, H, 0) : kind === 'crystal' ? meshCrystalShards(spec, sk, 0) : meshFoliage(spec, sk, H, 0);
  const leafMid = kind === 'palm' ? meshPalmFronds(spec, sk, H, 1) : kind === 'crystal' ? meshCrystalShards(spec, sk, 1) : meshFoliage(spec, sk, H, 1);
  addMidCore(leafMid, kind, spec, sk, H);
  const barkNear = meshBark(spec, sk, H, 0), barkMid = meshBark(spec, sk, H, 1), far = meshFar(kind, spec, sk, H);
  return {
    kind, height: H, crownR: sk.crown.r + maxCard, stumpR: spec.stumpR,
    near: { bark: barkNear.build(), leaf: leafNear.build() },
    mid: { bark: barkMid.build(), leaf: leafMid.build() },
    far: far.build(),
    get farShadow() { return this._fs || (this._fs = buildFarShadow(this.far)); },
    tris: { near: barkNear.triangles + leafNear.triangles, mid: barkMid.triangles + leafMid.triangles, far: far.triangles },
  };
}

/**
 * The far LOD's stand-in for the shadow maps and the most distant trees: one closed 12-triangle crown (a six-sided
 * double cone) fitted to the far model's canopy, as a solid canopy core (so it still drops with the leaves). Far trees
 * are a few shadow-map texels (or screen pixels) across, where the lumpy hulls and cards of the far model cost three
 * times the triangles for the same dark spot. rgb: the crown's linear colour (its underside is darker); default white.
 */
export function buildFarShadow(far, rgb) {
  const p = far.attributes.position, s = far.attributes.aSway;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity, n = 0;
  for (let i = 0; i < p.count; i++) {
    if (s.getW(i) < 0.4) continue; // trunk: too thin to matter at this distance
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    n++;
  }
  const gb = new GeoBuilder();
  if (!n) { x0 = z0 = -0.5; x1 = z1 = 0.5; y0 = 0; y1 = 1; }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rx = (x1 - x0) * 0.54, rz = (z1 - z0) * 0.54; // the hexagon's edges at the canopy's edge
  const yb = y0 + (y1 - y0) * 0.04, yt = y1 - (y1 - y0) * 0.04, ym = y0 + (y1 - y0) * 0.42, SEG = 6;
  const [cr, cg, cb] = rgb || [1, 1, 1], lo = 0.5;
  const bot = gb.v(cx, yb, cz, 0, -1, 0, 0.5, 0, cr * lo, cg * lo, cb * lo, 0, 0, 0, 0.5), top = gb.v(cx, yt, cz, 0, 1, 0, 0.5, 1, cr * 0.95, cg * 0.95, cb * 0.95, 0, 0, 0, 0.5);
  const ring = [];
  for (let j = 0; j < SEG; j++) {
    const a = (j / SEG) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    ring.push(gb.v(cx + c * rx, ym, cz + sn * rz, c * 0.8, 0.6, sn * 0.8, j / SEG, 0.5, cr, cg, cb, 0, 0, 0, 0.5));
  }
  for (let j = 0; j < SEG; j++) { const j1 = (j + 1) % SEG; gb.tri(ring[j], top, ring[j1]); gb.tri(ring[j1], bot, ring[j]); }
  return gb.build();
}

// crown profiles of the distant-tree crown: [rim height, cap-ring height, cap-ring radius] as shares of the canopy's
// height and half-width. Broadleaves are low domes, pines cones, cypresses flames, palms a flat spray on a tall stem.
const CROWN_PROFILE = {
  pine: [0.14, 0.56, 0.52], cypress: [0.12, 0.62, 0.8], palm: [0.32, 0.72, 0.6], default: [0.3, 0.68, 0.72],
};
export const FAR_CROWN_SEG = 7;
/** The 'low' preset's lighter crown (5 + 10 + 3 = 18 triangles: its whole-frame budget at the high divine views). */
export const FAR_CROWN_SEG_LOW = 5;

/**
 * The crown drawn for the most distant trees (beyond trees.js cfg.crownStart: most of what the divine and god's-eye
 * views show), ~24 triangles fitted to the far model's canopy:
 *   · a solid, smoothly shaded cap (vertex colour only, part flag 0.5): the canopy's mass, lit from above, never
 *     see-through at a distance;
 *   · a leafy skirt round it (part flag 1, leaf texture, alpha cut): each of its quads maps a leaf spray of the 2 × 2
 *     atlas from the spray's dense heart (at the cap) to its ragged edge (at the rim), so the outline is broken foliage
 *     instead of a polygon, and the rim is darker (the shaded underside);
 *   · a three-sided trunk spike from below the ground up into the crown, so a bare winter crown still stands on a stem.
 * Radii and heights wander a little per vertex (an irregular, not geometric, canopy) and every vertex carries a small
 * brightness / hue variation. rgb: the crown's linear colour (the leaf texture's mean, darkened). kind: profile.
 * seg: segments of the cap and skirt (FAR_CROWN_SEG 7 → 24 triangles; FAR_CROWN_SEG_LOW 5 → 18 for the 'low' preset,
 * still a lumpy leaf-rimmed canopy, not a hexagon). Deterministic (seeded by the kind and seg). Returns a BufferGeometry
 * in the vegetation vertex layout.
 */
export function buildFarCrown(far, rgb, kind = 'oak', seg = FAR_CROWN_SEG) {
  const p = far.attributes.position, s = far.attributes.aSway, col = far.attributes.color;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity, n = 0;
  let tr = 0, tg = 0, tb = 0, tn = 0, trunkR = 0;
  for (let i = 0; i < p.count; i++) {
    const w = s.getW(i), x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (w < 0.4) { // trunk (solid wood): its colour and girth near the foot
      if (col) { tr += col.getX(i); tg += col.getY(i); tb += col.getZ(i); tn++; }
      if (y < 0.5) trunkR = Math.max(trunkR, Math.hypot(x, z));
      continue;
    }
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    n++;
  }
  if (!n) { x0 = z0 = -0.5; x1 = z1 = 0.5; y0 = 0.5; y1 = 1.5; }
  const gb = new GeoBuilder();
  const rnd = prng(7919 + KINDS.indexOf(kind) * 131);
  const [cr, cg, cb] = rgb || [0.05, 0.08, 0.03];
  const [eqF, capF, capR] = CROWN_PROFILE[kind] || CROWN_PROFILE.default;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, H = y1 - y0;
  // the far model's cards reach past the foliage they show: the leafy rim sits a little inside its bounds
  const rx = (x1 - x0) * 0.47, rz = (z1 - z0) * 0.47;
  const SEG = Math.max(4, Math.min(12, seg | 0 || FAR_CROWN_SEG));
  const yEq = y0 + H * eqF, yCap = y0 + H * capF, yTop = y1 - H * 0.02;
  const jit = () => 0.93 + rnd() * 0.14;                   // brightness variation per vertex
  const hue = () => (rnd() - 0.5) * 0.08;                   // a touch warmer or cooler
  const solid = (x, y, z, nx, ny, nz, k) => {
    const h = hue(), j = jit() * k;
    return gb.v(x, y, z, nx, ny, nz, 0.5, 0.5, cr * j * (1 + h), cg * j, cb * j * (1 - h), 0, 0, 0, 0.5);
  };
  // cap: the top (a little off centre) and a ring of SEG lumpy points
  const top = solid(cx + (rnd() - 0.5) * rx * 0.15, yTop, cz + (rnd() - 0.5) * rz * 0.15, 0, 1, 0, 1.12);
  const ring = [], rim = [];
  const a0 = rnd() * Math.PI * 2;
  for (let j = 0; j < SEG; j++) {
    const a = a0 + (j + (rnd() - 0.5) * 0.35) / SEG * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    // with few segments (the 'low' crown) every other rim point is pushed out or in a little, so the outline never
    // comes out as a regular polygon whatever the random draw
    const kr = capR * (0.88 + rnd() * 0.24), ke = 0.86 + rnd() * 0.28 + (SEG < FAR_CROWN_SEG ? (j & 1 ? 0.08 : -0.06) : 0);
    const ny = 0.72, l = Math.hypot(0.7, ny);
    ring.push({ x: cx + c * rx * kr, y: yCap + (rnd() - 0.5) * H * 0.08, z: cz + sn * rz * kr, nx: c * 0.7 / l, ny: ny / l, nz: sn * 0.7 / l, a });
    rim.push({ x: cx + c * rx * ke, y: yEq + (rnd() - 0.5) * H * 0.1, z: cz + sn * rz * ke, nx: c * 0.95, ny: 0.31, nz: sn * 0.95 });
  }
  const capIdx = ring.map((q) => solid(q.x, q.y, q.z, q.nx, q.ny, q.nz, 0.9));
  for (let j = 0; j < SEG; j++) gb.tri(capIdx[(j + 1) % SEG], top, capIdx[j]);
  // leafy skirt: one quad per segment, each with its own leaf spray from the atlas (heart at the cap, edge at the rim)
  for (let j = 0; j < SEG; j++) {
    const j1 = (j + 1) % SEG, ti = Math.floor(rnd() * 2) * 0.5, tj = Math.floor(rnd() * 2) * 0.5;
    const a = ring[j], b = ring[j1], c = rim[j1], d = rim[j];
    const kIn = 0.74, kOut = 0.5; // multipliers on the leaf texture (not colours): the rim is the shaded underside
    const v = (q, u, vv, k) => { const h = hue(), m = jit() * k; return gb.v(q.x, q.y, q.z, q.nx, q.ny, q.nz, ti + u, tj + vv, m * (1 + h), m, m * (1 - h), 0, 0, 0, 1); };
    // inner edge across the spray's heart, outer edge along the tile's border (where only leaf tips reach)
    const ia = v(a, 0.07, 0.27, kIn), ib = v(b, 0.43, 0.27, kIn), oc = v(c, 0.498, 0.004, kOut), od = v(d, 0.002, 0.004, kOut);
    gb.quad(ia, ib, oc, od);
  }
  // trunk spike: from below the ground up into the crown (hidden inside it above the rim)
  const bark = tn ? [tr / tn, tg / tn, tb / tn] : [0.05, 0.035, 0.025];
  const R = Math.max(0.2, trunkR * 0.9), yIn = yEq + (yCap - yEq) * 0.4;
  const apex = gb.v(cx * 0.6, yIn, cz * 0.6, 0, 1, 0, 0.5, 1, bark[0], bark[1], bark[2], 0, 0, 0, 0.25);
  const feet = [];
  for (let j = 0; j < 3; j++) {
    const a = a0 + j * 2.0944, c = Math.cos(a), sn = Math.sin(a);
    feet.push(gb.v(c * R, -0.35, sn * R, c, 0.15, sn, j / 3, 0, bark[0] * 0.8, bark[1] * 0.8, bark[2] * 0.8, 0, 0, 0, 0.25));
  }
  for (let j = 0; j < 3; j++) gb.tri(feet[j], feet[(j + 1) % 3], apex);
  return gb.build();
}

/** A felled stump (shared by all species; scaled per tree). Cut face is paler heartwood. */
export function buildStump() {
  const gb = new GeoBuilder();
  const ph = 1.3;
  addTube(gb, [{ x: 0, y: -0.4, z: 0, r: 0.5 }, { x: 0, y: 0.1, z: 0, r: 0.44 }, { x: 0.01, y: 0.42, z: 0.01, r: 0.4 }, { x: 0.02, y: 0.62, z: 0, r: 0.385 }], {
    sides: 9, uvScale: 1.7, uRepeat: 2, tint: [0.9, 0.85, 0.8], cap: true, capTint: [2.6, 2.1, 1.5],
    radiusFn: (i, ang, p) => 1 + 0.5 * Math.exp(-Math.max(0, p.y + 0.4) / 0.4) * (1 + 0.4 * Math.sin(ang * 5 + ph)) + 0.05 * Math.sin(ang * 3 + i),
    shade: (i) => 0.75 + i * 0.08,
  });
  return gb.build();
}

/**
 * Low shrubs of the maquis (ground cover). variant 0: rounded evergreen bush · 1: airy silver sage-like bush.
 * Uses the same leaf-card layout as tree foliage (2×2 atlas tiles).
 */
export function buildBush(variant) {
  const gb = new GeoBuilder();
  const rnd = prng(900 + variant * 31);
  const n = [0, 0, 0], R = [0, 0, 0], U = [0, 0, 0];
  const cards = variant === 0 ? 16 : 12, rad = variant === 0 ? 0.85 : 0.7, hgt = variant === 0 ? 1.0 : 0.8;
  const centre = [0, hgt * 0.15, 0];
  const sway = (y) => [clamp01(y / 1.5) * 0.02, 0.8];
  for (let k = 0; k < cards; k++) {
    randDir(rnd, n); n[1] = Math.abs(n[1]) * 0.9 + 0.1;
    const l = Math.hypot(n[0], n[1], n[2]); n[0] /= l; n[1] /= l; n[2] /= l;
    basisFor(n, rnd() * 6.283, R, U);
    const d = 0.35 + rnd() * 0.45, size = (0.85 + rnd() * 0.5) * (variant === 0 ? 1 : 0.85);
    const i = Math.floor(rnd() * 2), j = Math.floor(rnd() * 2);
    const b = lerp(0.5, 1, clamp01(n[1] * 0.8 + d * 0.5)) * (0.88 + rnd() * 0.22);
    addCard(gb, n[0] * rad * d, hgt * 0.35 + n[1] * hgt * d * 0.8, n[2] * rad * d, R, U, size, size, [i * 0.5 + 0.004, j * 0.5 + 0.004, i * 0.5 + 0.496, j * 0.5 + 0.496], centre, [b, b, b * 0.95], sway, rnd(), 0.5);
  }
  return gb.build();
}

/** Approximate dimensions (metres at scale 1) per species: used for drowning tests and by other vegetation code. */
export const TREE_INFO = {
  oak: { height: 10.5, radius: 6.5 }, pine: { height: 15.5, radius: 5.5 }, olive: { height: 6.2, radius: 4.2 },
  cypress: { height: 13.5, radius: 1.4 }, palm: { height: 10.5, radius: 4 }, crystal: { height: 9, radius: 3.6 },
  plane: { height: 14, radius: 7.5 }, fig: { height: 5.8, radius: 4.8 }, shrub: { height: 3.8, radius: 2 },
};
