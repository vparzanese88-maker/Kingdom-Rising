// STRUCTURES · models of Age I (Stone) and Age II (Bronze), except the sighting-stone circle (see observatories.js).
// Each builder: (k: Kit, d: building def {w,d,h}, v: variant index). Ground at y = 0, door toward +Z.
import {
  P, mix, shade, megalith, rubble, stoneRing, amphora, amphorae, basket, log, logPile, blockStack, sack, brazier, fence, drystone,
  cone, shed, gable, gableEnds, door, stairs, bush,
} from '../archkit.js';
import { noise3 } from '../kit.js';

const TAU = Math.PI * 2;
/** Foundation mass below the model so sloping ground never shows a gap. */
export function pad(k, mat, w, d, depth = 2, top = 0.02, o = {}) { k.box(mat, o.x || 0, -depth, o.z || 0, w, depth + top, d, { c: o.c ?? P.damp }); }
function padRound(k, mat, r, depth = 2, top = 0.02, o = {}) { k.cyl(mat, o.x || 0, -depth, o.z || 0, r, r, depth + top, k.seg(14, 8), { c: o.c ?? P.damp, wob: 0.03 }); }

// ── I · Stone ───────────────────────────────────────────────────────────────────────────────────
export function shelter(k, d, v) {
  const hides = [P.hideA, P.hideB, P.hideC, 0xa88462];
  const s = k.rr(0, 99);
  const patch = (px, py, pz) => hides[Math.floor(noise3(px * 0.9 + s, py * 0.9, pz * 0.9, 7) * 3.99)];
  if (v === 3) { // a conical tent of poles and hides
    const r = k.rr(1.9, 2.2), h = k.rr(2.9, 3.3);
    k.lathe('hide', 0, 0, 0, [r, -0.1, r * 0.55, h * 0.5, 0.16, h * 0.93], 9, { flat: true, wob: 0.05, cFn: (j) => hides[(j + 1) % 3] });
    for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + 0.2; k.limb('wood', [Math.sin(a) * r * 1.02, 0, Math.cos(a) * r * 1.02], [-Math.sin(a) * 0.25, h + 0.45, -Math.cos(a) * 0.25], 0.04, 0.025, 4, { c: P.woodDark }); }
    k.tri('win', [-0.45, 0, r * 0.93], [0.45, 0, r * 0.93], [0, 1.5, r * 0.5], { c: P.hollow });
    k.slab('hide', [0.45, 0, r * 0.95], [1.0, 0.1, r * 0.8], [0.35, 1.3, r * 0.58], [0.05, 1.45, r * 0.52], 0.03, { c: P.hideB, cBot: P.hideB });
    stoneRing(k, 'rough', 0, 0, 0, r + 0.2, 12, 0.34);
  } else {
    const r = k.rr(1.95, 2.3), h = k.rr(2.2, 2.7), el = v === 1 ? 1.2 : 1;
    k.rock('hide', 0, -h, 0, r * 2 * el, h * 2, r * 2, { n: 2.5, amp: 0.05, freq: 2.2, seg: k.seg(6, 4), base: h - 0.12, cFn: patch });
    // bent sapling ribs showing at the crown
    if (k.hi) for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI + k.rr(-0.1, 0.1); k.limb('wood', [Math.sin(a) * 0.5, h - 0.14, Math.cos(a) * 0.5], [-Math.sin(a) * 0.55, h + 0.2, -Math.cos(a) * 0.55], 0.03, 0.02, 4, { c: P.woodDark }); }
    // low porch: two forked posts, a lintel pole and a hide flap
    const pz = r * 0.86;
    k.quad('win', [-0.5, 0, pz + 0.12], [0.5, 0, pz + 0.12], [0.42, 1.25, pz - 0.05], [-0.42, 1.25, pz - 0.05], { c: P.hollow });
    for (const sx of [-1, 1]) k.limb('wood', [sx * 0.58, 0, pz + 0.18], [sx * 0.5, 1.42, pz + 0.02], 0.05, 0.04, 5, { c: P.woodDark });
    k.limb('wood', [-0.75, 1.4, pz + 0.03], [0.75, 1.36, pz + 0.03], 0.045, 0.04, 5, { c: P.woodDark });
    k.slab('hide', [-0.6, 1.36, pz + 0.3], [-0.2, 0.45, pz + 0.42], [-0.62, 0.02, pz + 0.3], [-0.72, 1.3, pz + 0.12], 0.03, { c: P.hideC, cBot: P.hideB });
    stoneRing(k, 'rough', 0, 0, 0, r * (el > 1 ? 1.12 : 1) + 0.12, 14, 0.36);
  }
  if (k.hi) { // signs of life outside
    const a = k.rr(0.9, 2.2);
    logPile(k, Math.sin(a) * 2.2, 0, Math.cos(a) * 2.2 * 0.8, 0.8, 3, a, { r: 0.07 });
    if (k.chance(0.6)) basket(k, -Math.sin(a) * 2.1, 0, Math.cos(a) * 1.8, 0.8, { fill: 0x8a3a4a, fillMat: 'linen' });
  }
}

export function campfire(k) {
  // a hearth floor of flat slabs inside a ring of fire-blackened boulders
  k.cyl('rough', 0, -0.6, 0, 1.75, 1.7, 0.68, k.seg(12, 8), { c: P.soot, wob: 0.05 });
  const n = k.seg(11, 7);
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU, s = k.rr(0.55, 0.8); k.rock('rough', Math.sin(a) * 1.6, -0.15, Math.cos(a) * 1.6, s * 1.25, s * 0.85, s, { ry: a, n: 3, seg: k.seg(3, 2), c: mix(P.soot, P.warm, k.r() * 0.6), cTop: 0xffffff }); }
  // ember bed (dull red where it is banked, the heart brighter) and a cone of burning logs: charred outside, their
  // inner ends glowing coals where the flames lick them (self-lit 'fire', so the heat shows by day as well)
  k.rock('fire', 0, -0.02, 0, 1.75, 0.3, 1.75, { n: 2.2, amp: 0.25, seg: 3, c: [0.42, 0.16, 0.05] });
  k.rock('fire', 0, 0.04, 0, 1.05, 0.3, 1.05, { n: 2.4, amp: 0.3, seg: 3, c: P.ember });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.3, sa = Math.sin(a), ca = Math.cos(a);
    k.limb('bark', [sa * 0.95, 0.1, ca * 0.95], [sa * 0.45, 0.62, ca * 0.45], 0.1, 0.085, 5, { c: 0x3a2c24 });
    k.limb('fire', [sa * 0.47, 0.6, ca * 0.47], [-sa * 0.12, 1.25, -ca * 0.12], 0.088, 0.06, 5, { c: [0.34, 0.08, 0.02] });
  }
  // seats: split logs and a flat stone
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.7; if (i === 2) k.rock('megalith', Math.sin(a) * 2.6, -0.1, Math.cos(a) * 2.6, 1.3, 0.55, 0.7, { ry: a, n: 4, seg: 3 }); else log(k, Math.sin(a) * 2.6, 0, Math.cos(a) * 2.6, 1.6, 0.2, a + Math.PI / 2, { c: P.woodDark }); }
  if (k.hi) { // a spit on two forked sticks, and the wood store
    for (const s of [-1, 1]) k.limb('wood', [s * 1.25, 0, 0.2], [s * 1.2, 1.25, 0.2], 0.04, 0.03, 4, { c: P.woodDark });
    k.limb('wood', [-1.4, 1.22, 0.2], [1.4, 1.2, 0.2], 0.025, 0.025, 4, { c: P.woodDark });
    logPile(k, -2.2, 0, -1.6, 1.1, 4, 0.6, { r: 0.09 });
  }
  // the living fire (flame tongues, embers, firelight on the ground and walls) is drawn by the fx module: fx/hearths.js
  k.flame(0, 0.15, 0, 3.0, 0);
}

export function forager_hut(k) {
  const w = k.rr(3.6, 4.2), hf = k.rr(2.3, 2.6), zf = 1.0, zb = -1.7;
  for (const s of [-1, 1]) {
    k.limb('wood', [s * w / 2, -0.3, zf], [s * w / 2, hf + 0.25, zf], 0.07, 0.05, 5, { c: P.woodDark });
    if (k.hi) k.limb('wood', [s * w / 2, hf, zf], [s * (w / 2 + 0.2), hf + 0.4, zf + 0.05], 0.035, 0.02, 4, { c: P.woodDark });
  }
  k.limb('wood', [-w / 2 - 0.4, hf, zf], [w / 2 + 0.4, hf, zf], 0.055, 0.05, 5, { c: P.woodDark });
  const nr = k.seg(6, 3);
  for (let i = 0; i < nr; i++) { const x = -w / 2 + (w * i) / (nr - 1); k.limb('wood', [x, hf + 0.04, zf + 0.15], [x, -0.05, zb - 0.1], 0.04, 0.03, 4, { c: P.woodDark }); }
  k.slab('thatch', [-w / 2 - 0.25, hf + 0.1, zf + 0.25], [w / 2 + 0.25, hf + 0.1, zf + 0.25], [w / 2 + 0.25, 0.02, zb], [-w / 2 - 0.25, 0.02, zb], 0.16, { c: P.strawOld, cBot: 0x6a5a40 });
  // a hide wind-break on the weather side
  k.slab('hide', [-w / 2, 0, zf - 0.1], [-w / 2, 0, zb + 0.4], [-w / 2, 0.55, zb + 0.5], [-w / 2, hf - 0.2, zf - 0.1], 0.04, { c: P.hideA, cBot: P.hideB });
  for (let i = 0; i < 5; i++) k.rock('rough', -w / 2 + (w * i) / 4, -0.1, zb - 0.1, k.rr(0.4, 0.6), 0.35, 0.4, { seg: 2, n: 3 });
  // drying rack with bunches of herbs, baskets of berries, digging sticks
  const rx = w / 2 + 0.9;
  for (const z of [-0.7, 0.9]) k.limb('wood', [rx, 0, z], [rx, 1.7, z], 0.04, 0.03, 4, { c: P.woodDark });
  k.limb('wood', [rx, 1.62, -0.9], [rx, 1.62, 1.1], 0.03, 0.03, 4, { c: P.woodDark });
  if (k.hi) {
    for (let i = 0; i < 5; i++) k.rock('leaf', rx, 1.15 + k.rr(0, 0.1), -0.6 + i * 0.35, 0.16, 0.45, 0.16, { seg: 2, c: k.pick([P.olive, 0x9a8a4a, P.greenDark]) });
    basket(k, -0.8, 0, 0.3, 1, { fill: 0x7a2a4a, fillMat: 'linen' }); basket(k, 0.2, 0, -0.3, 0.85, { fill: 0xb0453a, fillMat: 'linen' }); basket(k, 0.9, 0, 0.5, 0.7, { fill: P.olive });
    for (let i = 0; i < 3; i++) k.limb('wood', [-w / 2 + 0.5 + i * 0.2, 0, zf + 0.5], [-w / 2 + 0.3 + i * 0.15, 1.7, zf + 0.1], 0.025, 0.018, 4, { c: P.woodPale });
    k.rock('megalith', 1.4, -0.08, 1.9, 0.8, 0.3, 0.6, { n: 3, seg: 2 }); // grinding stone
  }
}

export function storage_pit(k) {
  const r = 1.55;
  // stone-lined store: a drystone curb with a dark throat
  k.lathe('rough', 0, 0, 0, [r + 0.55, -0.6, r + 0.42, 0.55, r + 0.3, 0.82, r, 0.86, r - 0.06, 0.1], k.seg(14, 8), { wob: 0.05, c: P.warm, smooth: false });
  k.lathe('soil', 0, 0, 0, [r - 0.06, 0.1, 0, 0.1], k.seg(10, 6), { c: 0x3a302a });
  stoneRing(k, 'rough', 0, 0.78, 0, r + 0.16, 13, 0.34);
  // half-lid of split planks under a weighted hide
  const lid = []; const n = 8;
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (Math.PI * i) / n; lid.push(Math.sin(a) * (r + 0.35), Math.cos(a) * (r + 0.35) - 0.25); }
  k.push(0, 0.95, 0, 0.5); k.prism('planks', lid, 0, 0.1, { c: P.woodGrey, capA: true });
  k.slab('hide', [-1.2, 0.13, 0.3], [0.2, 0.13, 1.2], [0.9, 0.13, 0.2], [-0.4, 0.13, -0.25], 0.03, { c: P.hideA });
  k.rock('rough', -0.3, 0.12, 0.5, 0.4, 0.25, 0.35, { seg: 2 }); k.rock('rough', 0.4, 0.12, 0.45, 0.3, 0.2, 0.3, { seg: 2 });
  k.pop();
  if (k.hi) {
    k.limb('wood', [1.3, 0.2, -0.4], [2.1, 1.9, -0.9], 0.04, 0.03, 4, { c: P.woodDark }); // notched climbing pole
    amphorae(k, -2, 0, 0.9, 2, 0.3); basket(k, 1.9, 0, 1.2, 0.9, { fill: P.straw, fillMat: 'thatch' }); sack(k, -1.7, 0, -1.3, 0.6);
  }
}

export function standing_stone(k, d, v) {
  const h = k.rr(4.3, 4.9), w = k.rr(1.15, 1.5), s = k.rr(0, 50);
  // ochre daubed in a broad band: spirals and hand-prints read as blotches
  megalith(k, 0, 0, w, h, k.rr(0.6, 0.85), {
    ry: k.rr(-0.3, 0.3), seg: 7, taper: v === 1 ? 0.35 : 0.2, amp: 0.09,
    c: mix(P.cool, P.warm, 0.5),
  });
  k.rock('megalith', 0, 1.2, 0.02, w * 1.03, 1.6, 0.72, { n: 5, seg: 4, amp: 0.06, cFn: (px, py, pz) => (noise3(px * 2.2 + s, py * 2.2, pz * 2.2, 3) > 0.5 ? P.ochre : 0xe8a070), c: P.cinnabar });
  rubble(k, 'rough', 0, 0, 1.2, 7, { s: [0.25, 0.5] });
  // offering stone with a bowl
  k.rock('megalith', 0.1, -0.1, 1.2, 0.9, 0.35, 0.6, { n: 4, seg: 2 });
  k.lathe('mud', 0.1, 0.24, 1.2, [0.1, 0, 0.2, 0.1, 0.17, 0.1, 0, 0.05], 7, { c: P.terracotta });
  if (k.hi && v !== 2) megalith(k, -1.1, 0.6, 0.45, 1.1, 0.35, { pack: false, seg: 3 });
}

// ── II · Bronze ─────────────────────────────────────────────────────────────────────────────────
export function roundhouse(k, d, v) {
  const r = k.rr(2.75, 3.1), wh = k.rr(1.55, 1.8), rh = k.rr(2.6, 3.0), da = 0;
  padRound(k, 'rough', r + 0.2, 1.6, 0.42, { c: P.warm });
  if (k.hi) stoneRing(k, 'rough', 0, 0.2, 0, r + 0.22, 16, 0.4);
  // wattle-and-daub wall with patched daub
  k.lathe(v === 2 ? 'mud' : 'wattle', 0, 0.4, 0, [r, 0, r * 1.005, wh], k.seg(16, 8), { wob: 0.025, c: v === 2 ? P.cream : mix(P.reed, P.ochre, 0.25) });
  if (v !== 2 && k.hi) for (let i = 0; i < 3; i++) { const a = k.rr(1, 5.3); k.lathe('mud', 0, 0.5, 0, [r + 0.02, 0, r + 0.02, wh * k.rr(0.5, 0.8)], 2, { a0: a, a1: a + k.rr(0.3, 0.6), c: P.cream }); }
  cone(k, 'thatch', 0, 0.4 + wh - 0.08, 0, r + 0.8, rh, { c: mix(P.straw, P.strawOld, k.r()), wob: 0.06, cFn: (j) => (j > 3 ? P.strawOld : 0xffffff) });
  // smoke cap
  k.cyl('thatch', 0, 0.4 + wh + rh - 0.22, 0, 0.3, 0.12, 0.3, 6, { c: 0x6a5a48 });
  // doorway with heavy posts and a little porch hood
  k.push(0, 0, 0, da);
  door(k, 0, 0.42, r + 0.02, 0, 0.95, 1.62, { frame: 'wood', c: P.woodDark, leaf: v === 1 ? false : 'planks', cLeaf: P.woodGrey });
  k.slab('thatch', [-0.95, 1.95, r + 0.9], [0.95, 1.95, r + 0.9], [0.95, 2.35, r - 0.1], [-0.95, 2.35, r - 0.1], 0.14, { c: P.strawOld });
  for (const s of [-1, 1]) k.limb('wood', [s * 0.82, 0, r + 0.8], [s * 0.82, 1.98, r + 0.8], 0.055, 0.045, 5, { c: P.woodDark });
  k.box('rough', 0, 0, r + 0.5, 1.5, 0.42, 0.9, { c: P.warm });
  k.pop();
  if (k.hi) {
    const a = k.rr(1.2, 2.4), s = k.pick([-1, 1]);
    k.rock('megalith', s * Math.sin(a) * (r + 1), -0.05, Math.cos(a) * (r + 1), 0.7, 0.3, 0.7, { n: 2.6, seg: 2 }); // quern
    amphorae(k, -s * (r + 0.6) * 0.8, 0, (r + 0.5) * 0.6, 2, 0.25);
    if (v % 2) logPile(k, s * 1.5, 0, -(r + 0.7), 1, 4, Math.PI / 2, { r: 0.08 });
  }
}

export function farm(k, d) {
  const w = d.w, dd = d.d, rows = k.seg(16, 8), rw = (dd - 1.2) / rows;
  k.box('plough', 0, -0.7, 0, w, 0.74, dd, { c: 0xd9c4a8 });
  for (let i = 0; i < rows; i++) k.box('plough', 0, 0.03, -dd / 2 + 0.6 + rw * (i + 0.5), w - 0.9, 0.17, rw * 0.72, { t: [1, 0.3], c: mix(0xc9b49a, 0xa89078, k.r()) });
  // boundary: marker stones at the corners, a hurdle fence along the back, a scarecrow
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.rock('rough', sx * (w / 2 - 0.3), -0.2, sz * (dd / 2 - 0.3), 0.6, 0.8, 0.5, { n: 3.5, seg: 2 });
  fence(k, -w / 2 + 0.3, -dd / 2 + 0.15, w / 2 - 0.3, -dd / 2 + 0.15, 0.95, { wattle: true });
  if (k.hi) {
    fence(k, -w / 2 + 0.15, -dd / 2 + 0.3, -w / 2 + 0.15, dd * 0.1, 0.95, { wattle: true });
    const sx = w * 0.22, sz = dd * 0.12;
    k.limb('wood', [sx, 0, sz], [sx, 2.1, sz], 0.045, 0.04, 4, { c: P.woodDark }); k.limb('wood', [sx - 0.75, 1.6, sz], [sx + 0.75, 1.65, sz], 0.035, 0.03, 4, { c: P.woodDark });
    k.slab('linen', [sx - 0.6, 0.85, sz + 0.03], [sx + 0.6, 0.8, sz + 0.03], [sx + 0.7, 1.68, sz + 0.03], [sx - 0.7, 1.64, sz + 0.03], 0.03, { c: 0xb8a888, cBot: 0xa89878 });
    k.rock('thatch', sx, 1.95, sz, 0.36, 0.38, 0.36, { seg: 2, c: P.straw });
    k.box('planks', -w / 2 + 1.6, 0, dd / 2 - 0.9, 1.5, 0.5, 0.7, { c: P.woodGrey }); // hand-cart bed
  }
  // the crop itself grows with b.data.growth (the instance scales this group and tints it)
  k.group({ grow: true, still: true });
  const segs = k.seg(4, 2);
  for (let i = 0; i < rows; i++) for (let j = 0; j < segs; j++) {
    const sw = (w - 1.4) / segs;
    k.box('crops', -w / 2 + 0.7 + sw * (j + 0.5), 0.12, -dd / 2 + 0.6 + rw * (i + 0.5), sw * 0.98, k.rr(0.85, 1.1), rw * 0.62, { t: [1, 0.55], c: [k.rr(0.88, 1.08), k.rr(0.9, 1.06), k.rr(0.85, 1)] });
  }
  k.endGroup();
}

export function pasture(k, d) {
  const w = d.w - 1, dd = d.d - 1, hw = w / 2, hd = dd / 2, g = 2.4;
  k.box('soil', 0, -0.6, 0, w - 0.6, 0.63, dd - 0.6, { c: 0xd4c0a0 });
  drystone(k, 'rough', -hw, -hd, hw, -hd, 1.05, 0.7); drystone(k, 'rough', -hw, -hd, -hw, hd, 1.05, 0.7); drystone(k, 'rough', hw, -hd, hw, hd, 1.05, 0.7);
  drystone(k, 'rough', -hw, hd, -g / 2 - 0.3, hd, 1.05, 0.7); drystone(k, 'rough', g / 2 + 0.3, hd, hw, hd, 1.05, 0.7);
  // hurdle gate between two stout posts
  for (const s of [-1, 1]) k.cyl('wood', s * (g / 2 + 0.1), -0.3, hd, 0.11, 0.09, 1.75, 6, { c: P.woodDark });
  k.push(-g / 2, 0, hd, 0.5); fence(k, 0, 0, g * 0.95, 0, 1.0, {}); k.pop();
  // lambing shelter in the back corner
  const sx = -hw + 2.6, sz = -hd + 1.9;
  for (const [x, z, h] of [[-1.9, 1.2, 1.9], [1.9, 1.2, 1.9], [-1.9, -1.2, 1.3], [1.9, -1.2, 1.3]]) k.cyl('wood', sx + x, 0, sz + z, 0.07, 0.06, h, 5, { c: P.woodDark });
  k.slab('thatch', [sx - 2.2, 1.95, sz + 1.5], [sx + 2.2, 1.95, sz + 1.5], [sx + 2.2, 1.25, sz - 1.5], [sx - 2.2, 1.25, sz - 1.5], 0.18, { c: P.strawOld });
  k.rock('thatch', sx, -0.1, sz - 0.2, 2.4, 0.6, 1.6, { n: 2.4, seg: 3, c: P.straw }); // bedding straw
  // water trough hollowed from a log, and a hay rick
  k.box('wood', hw - 2.2, 0, hd - 1.6, 2.2, 0.45, 0.6, { c: P.woodDark }); k.box('water', hw - 2.2, 0.44, hd - 1.6, 1.9, 0.02, 0.36, {});
  k.lathe('thatch', hw - 2.6, 0, -hd + 2.4, [1.3, 0, 1.4, 0.7, 0.8, 1.7, 0, 2.3], k.seg(9, 6), { c: P.straw, smooth: true, wob: 0.08 });
}

export function fisher_hut(k, d, v) {
  const w = 3.6, dd = 3.0, fl = 0.55, wh = 1.9;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl('wood', sx * (w / 2 - 0.15), -1.2, sz * (dd / 2 - 0.15) - 0.4, 0.1, 0.09, 1.2 + fl, 5, { c: P.woodDark });
  k.box('planks', 0, fl - 0.12, -0.4, w + 0.3, 0.14, dd + 0.3, { c: P.woodGrey, bot: true });
  k.box('planks', 0, fl, -0.4, w, wh, dd, { c: mix(P.woodGrey, P.woodPale, k.r()) });
  gableEnds(k, 'planks', 0, fl + wh, -0.4, w, dd, 1.2, { c: P.woodGrey, th: 0.12 });
  gable(k, 'thatch', 0, fl + wh, -0.4, w, dd, 1.2, { over: 0.4, c: mix(P.reed, P.strawOld, k.r()), th: 0.2 });
  door(k, 0.3, fl, -0.4 + dd / 2, 0, 0.8, 1.6, { leaf: false, c: P.woodDark });
  // deck and a ramp down to the strand
  k.box('planks', 0, fl - 0.1, dd / 2 + 0.2, w + 0.3, 0.1, 1.4, { c: P.woodGrey, bot: true });
  for (const sx of [-1, 1]) k.cyl('wood', sx * (w / 2), -1.2, dd / 2 + 0.75, 0.08, 0.07, 1.2 + fl, 5, { c: P.woodDark });
  stairs(k, 'planks', -0.9, 0, dd / 2 + 1.6, 1, 0.7, fl - 0.1, 2, 0, { c: P.woodGrey });
  // net drying between tall poles
  const nx = w / 2 + 1.1;
  for (const z of [-1.4, 1.2]) k.limb('wood', [nx, -0.3, z], [nx + 0.05, 2.6, z], 0.05, 0.035, 4, { c: P.woodDark });
  k.slab('linen', [nx, 0.5, 1.15], [nx, 0.75, -1.35], [nx + 0.04, 2.5, -1.4], [nx + 0.04, 2.5, 1.2], 0.02, { c: 0x8a8672, cBot: 0x7a7662 });
  if (k.hi) {
    // smoking rack with split fish
    for (const z of [0.6, 1.9]) k.limb('wood', [-nx, 0, z], [-nx, 1.5, z], 0.035, 0.03, 4, { c: P.woodDark });
    k.limb('wood', [-nx, 1.45, 0.4], [-nx, 1.45, 2.1], 0.025, 0.025, 4, { c: P.woodDark });
    for (let i = 0; i < 5; i++) k.rock('linen', -nx, 1.08, 0.7 + i * 0.27, 0.06, 0.36, 0.16, { seg: 2, c: 0x9aa2a8 });
    // a reed boat hauled out, hull up
    k.rock('thatch', -1.4, -0.08, dd / 2 + 2.3, 3.4, 0.55, 0.9, { n: 2.2, seg: 3, ry: 1.2, c: P.reed, amp: 0.03 });
    amphorae(k, 1.5, fl, dd / 2 + 0.3, 2, 0.2); basket(k, 0.9, 0, dd / 2 + 1.8, 0.9, { fill: 0x9aa2a8, fillMat: 'linen' });
  }
}

export function woodcutter(k, d, v) {
  const w = 4.4, dd = 3.2, x0 = -1.4, z0 = -1.4;
  for (const [x, z, h] of [[-1, 1, 2.3], [1, 1, 2.3], [-1, -1, 2.9], [1, -1, 2.9]]) k.cyl('wood', x0 + x * w / 2, -0.3, z0 + z * dd / 2, 0.09, 0.08, h + 0.3, 6, { c: P.woodDark });
  shed(k, 'planks', x0, 2.3, z0, w, dd, 0.6, { c: P.woodGrey, over: 0.35 });
  k.box('planks', x0, 0, z0 - dd / 2 + 0.05, w, 2.6, 0.08, { c: P.woodGrey });
  // sawn planks stacked to season, with spacers
  for (let l = 0; l < (k.hi ? 5 : 2); l++) k.box('planks', x0, 0.1 + l * 0.2, z0 - 0.3, 3.4, 0.12, 1.4 - l * 0.08, { c: mix(P.woodPale, 0xe8d0a8, k.r()) });
  // great log piles
  logPile(k, 2.2, 0, -1.6, 3.4, 5, 0.1, { r: 0.2 }); logPile(k, 2.4, 0, 1.9, 2.6, 4, 1.45, { r: 0.17 });
  // saw-horse with a trunk half sawn, chopping block and axe
  for (const s of [-1, 1]) { k.limb('wood', [-2 + s * 0.9, 0, 1.3], [-2 + s * 0.9, 0.9, 1.9], 0.05, 0.05, 4, { c: P.woodDark }); k.limb('wood', [-2 + s * 0.9, 0, 2.5], [-2 + s * 0.9, 0.9, 1.9], 0.05, 0.05, 4, { c: P.woodDark }); }
  log(k, -2, 0.78, 1.9, 3, 0.22, Math.PI / 2, { c: P.woodDark });
  k.cyl('bark', 0.3, 0, 2.3, 0.35, 0.32, 0.55, 7, { c: P.woodPale });
  if (k.hi) { k.limb('wood', [0.3, 0.55, 2.3], [0.75, 1.15, 2.4], 0.025, 0.025, 4, { c: P.woodPale }); k.box('iron', 0.33, 0.52, 2.3, 0.06, 0.2, 0.22, { rz: 0.5 }); rubble(k, 'wood', -0.5, 1.6, 1.6, 9, { s: [0.08, 0.2], c: P.woodPale }); }
}

export function quarry(k, d) {
  const w = d.w, dd = d.d;
  pad(k, 'rough', w, dd, 3, 0.05);
  // three working benches stepping down from the back wall; fresh-cut faces are pale, old tops weathered
  for (let l = 0; l < 3; l++) {
    const zc = -dd / 2 + 1.5 + l * 2.6, top = 3.1 - l * 1.0; let x = -w / 2;
    while (x < w / 2 - 0.5) {
      const bw = Math.min(w / 2 - x, k.rr(2.2, 4.2));
      k.box('rough', x + bw / 2, 0, zc + k.rr(-0.2, 0.2), bw, top + k.rr(-0.25, 0.2), 2.9, { c: mix(P.pale, P.warm, k.r()), cTop: P.lichen, t: [1, 0.97] });
      x += bw;
    }
  }
  k.rock('rough', -w / 2 + 1.2, 0, -dd / 2 + 2, 3.2, 4.2, 5, { n: 3.2, amp: 0.15, seg: k.seg(4, 2), c: P.damp });
  k.rock('rough', w / 2 - 1, 0, -dd / 2 + 1.6, 2.6, 3.8, 4, { n: 3, amp: 0.15, seg: k.seg(4, 2), c: P.damp });
  // lifting frame, sledge and dressed blocks waiting for the ox-team
  const cx = 1.5, cz = 2.2;
  k.limb('wood', [cx - 1.6, 0, cz], [cx, 4.2, cz + 0.2], 0.1, 0.07, 5, { c: P.woodDark }); k.limb('wood', [cx + 1.6, 0, cz], [cx, 4.2, cz + 0.2], 0.1, 0.07, 5, { c: P.woodDark });
  k.limb('wood', [cx, 0, cz - 2.2], [cx, 4.2, cz + 0.2], 0.08, 0.06, 5, { c: P.woodDark });
  k.beam('linen', cx, 4.1, cz + 0.6, cx, 1.5, cz + 0.6, 0.04, 0.04, { c: 0x8a7a5a });
  k.box('rough', cx, 0.75, cz + 0.6, 1.1, 0.75, 0.9, { c: P.pale, bot: true });
  k.box('wood', -3.2, 0.05, 3.6, 1.3, 0.16, 2.6, { c: P.woodDark }); k.box('rough', -3.2, 0.2, 3.6, 1.0, 0.7, 1.6, { c: P.pale });
  blockStack(k, 'rough', 4.6, 0, 4.2, 6, 0.8, { c: P.pale });
  rubble(k, 'rough', -0.5, 4.3, 2.2, 12, { s: [0.2, 0.6], c: P.pale });
}

export function granary(k, d, v) {
  const beehive = (x, z, s) => {
    const n = 3, sp = 1.9 * s;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { // staddle stones keep vermin out
      const px = x + (i - 1) * sp, pz = z + (j - 1) * sp;
      k.cyl('rough', px, -0.5, pz, 0.26, 0.2, 1.25, 6, { c: P.warm, capT: false }); k.cyl('rough', px, 0.72, pz, 0.42, 0.36, 0.16, 7, { c: P.warm });
    }
    k.box('planks', x, 0.88, z, 5.6 * s, 0.2, 5.6 * s, { c: P.woodDark, bot: true });
    k.lathe('mud', x, 1.08, z, [2.55 * s, 0, 2.75 * s, 0.7 * s, 2.6 * s, 2.0 * s, 1.95 * s, 3.3 * s, 1.0 * s, 4.15 * s, 0.5 * s, 4.4 * s], k.seg(16, 8), { smooth: true, wob: 0.02, c: P.cream, cFn: (j) => (j === 0 ? P.ochre : j === 3 ? P.rose : P.cream) });
    cone(k, 'thatch', x, 1.08 + 4.3 * s, z, 1.0 * s, 0.9 * s, { c: P.strawOld });
    // loading hatch and ladder
    k.push(x, 1.08 + 1.0 * s, z + 2.72 * s, 0); k.box('planks', 0, 0, 0, 0.8, 0.9, 0.12, { c: P.woodDark }); k.box('wood', 0, 0.9, 0, 1.0, 0.12, 0.16, { c: P.woodDark }); k.pop();
    for (const sx of [-0.3, 0.3]) k.limb('wood', [x + sx, 0, z + 3.6 * s], [x + sx, 2.3 * s + 0.6, z + 2.8 * s], 0.04, 0.035, 4, { c: P.woodPale });
    if (k.hi) for (let i = 1; i < 6; i++) { const t = i / 6; k.limb('wood', [x - 0.3, t * (2.3 * s + 0.6), z + 3.6 * s - t * 0.8 * s], [x + 0.3, t * (2.3 * s + 0.6), z + 3.6 * s - t * 0.8 * s], 0.025, 0.025, 4, { c: P.woodPale }); }
  };
  if (v === 1) { beehive(-1.7, -0.6, 0.62); beehive(1.8, 0.5, 0.55); } else beehive(0, -0.3, 1);
  if (k.hi) { sack(k, 2.9, 0, 3.2, 0.6); sack(k, 3.3, 0, 2.7, 0.5); amphorae(k, -3, 0, 3.2, 3, 0.3); }
}

export function potter(k, d, v) {
  // beehive kiln with a glowing fire-mouth and a soot-stained vent
  const kx = -1.4, kz = -1.0;
  k.cyl('rough', kx, -0.8, kz, 1.75, 1.7, 1.2, k.seg(12, 7), { c: P.warm, wob: 0.03 });
  k.lathe('mud', kx, 0.4, kz, [1.6, 0, 1.62, 0.6, 1.3, 1.6, 0.6, 2.3, 0.34, 2.5, 0.3, 3.0, 0.2, 3.0], k.seg(14, 8), { smooth: true, wob: 0.025, cFn: (j) => (j >= 3 ? P.soot : j === 2 ? 0xb09078 : P.terracotta) });
  k.push(kx, 0, kz, 0.5);
  k.arch('rough', 0, 0, 1.55, 1.5, 1.3, 0.5, 0.7, 0.85, { c: P.soot, seg: k.seg(6, 4) });
  k.quad('fire', [-0.35, 0.03, 1.56], [0.35, 0.03, 1.56], [0.35, 0.6, 1.56], [-0.35, 0.6, 1.56], { c: P.ember });
  k.rock('fire', 0, 0, 1.85, 0.6, 0.12, 0.4, { seg: 2, c: [0.9, 0.35, 0.1] });
  k.pop();
  // open workshop: thatched shed, wheel, shelves of drying pots
  const sx = 1.7, sz = -1.2, w = 3.0, dd = 2.6;
  for (const [x, z, h] of [[-1, 1, 2.1], [1, 1, 2.1], [-1, -1, 2.7], [1, -1, 2.7]]) k.cyl('wood', sx + x * w / 2, -0.3, sz + z * dd / 2, 0.08, 0.07, h + 0.3, 5, { c: P.woodDark });
  shed(k, 'thatch', sx, 2.1, sz, w, dd, 0.6, { c: P.strawOld, over: 0.35, th: 0.2 });
  k.box('wattle', sx, 0, sz - dd / 2, w, 2.4, 0.1, { c: P.reed }); k.box('wattle', sx + w / 2, 0, sz, 0.1, 2.1, dd, { c: P.reed });
  k.cyl('rough', sx - 0.5, 0, sz + 0.2, 0.12, 0.12, 0.6, 5, {}); k.cyl('rough', sx - 0.5, 0.6, sz + 0.2, 0.42, 0.42, 0.09, 10, { c: P.pale });
  amphora(k, sx - 0.5, 0.69, sz + 0.2, 0.5, { c: 0xa89078 });
  k.box('planks', sx + 0.7, 0.9, sz - 0.9, 1.5, 0.06, 0.4, { c: P.woodGrey, bot: true }); k.box('planks', sx + 0.7, 0, sz - 0.9, 1.5, 0.06, 0.4, { c: P.woodGrey });
  if (k.hi) for (let i = 0; i < 4; i++) { amphora(k, sx + 0.15 + i * 0.36, 0.96, sz - 0.9, 0.42); amphora(k, sx + 0.15 + i * 0.36, 0.06, sz - 0.9, 0.5); }
  // finished ware set out front, clay heap, fuel
  for (let i = 0; i < (k.hi ? 7 : 3); i++) amphora(k, -0.6 + (i % 4) * 0.55 + k.rr(-0.05, 0.05), 0, 1.9 + Math.floor(i / 4) * 0.6, k.rr(0.75, 1.15));
  k.rock('soil', 2.4, -0.15, 1.9, 1.5, 0.7, 1.2, { n: 2.2, seg: 3, c: 0xc98a6a });
  logPile(k, -2.9, 0, 1.6, 1.0, 4, 0.2, { r: 0.08 });
}

export function shrine(k, d, v) {
  // two rough steps, four megalithic piers, a capstone, and the altar beneath
  pad(k, 'megalith', 6.2, 6.2, 2, 0.3, { c: P.warm });
  k.box('megalith', 0, 0.3, 0, 5.2, 0.3, 5.2, { c: P.warm });
  const ph = k.rr(2.5, 2.8), s = 1.75;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) megalith(k, sx * s, sz * s, 0.72, ph, 0.62, { y: 0.6, lean: [0, 0], taper: 0.1, pack: false, seg: 4, n: 6 });
  k.rock('megalith', 0, 0.6 + ph - 0.08, 0, 5.0, 0.62, 5.0, { n: 7, amp: 0.05, seg: k.seg(5, 3), c: P.cool, cTop: P.lichen });
  if (v === 1) k.rock('megalith', 0, 0.6 + ph + 0.45, 0, 3.2, 0.5, 3.2, { n: 5, amp: 0.06, seg: 3, cTop: P.lichen });
  else { k.push(0, 0.6 + ph + 0.5, 0); k.extrude('megalith', [-2.2, 0, 2.2, 0, 0, 0.9], -2.2, 2.2, { c: P.cool }); k.pop(); }
  // altar with a bronze bowl and a smouldering offering
  k.rock('megalith', 0, 0.55, 0, 1.4, 0.95, 0.9, { n: 6, amp: 0.04, seg: 3, c: P.pale });
  k.lathe('bronze', 0, 1.47, 0, [0.12, 0, 0.3, 0.14, 0.27, 0.16, 0, 0.08], 8, {});
  k.rock('fire', 0, 1.52, 0, 0.36, 0.14, 0.36, { seg: 2, c: P.ember });
  k.box('megalith', 0, 0, 3.2, 2.2, 0.3, 0.9, { c: P.warm });
  for (const sx of [-1, 1]) brazier(k, sx * 2.9, 0.3, 2.3, 0.32, 1.0);
  if (k.hi) { rubble(k, 'rough', 0, 0, 3.4, 10, { s: [0.15, 0.35] }); amphorae(k, 1.3, 0.6, -0.9, 2, 0.2); k.rock('megalith', -1.2, 0.6, 0.9, 0.3, 0.7, 0.25, { n: 4, seg: 2, c: P.ochre }); }
}

export function watchtower(k, d, v) {
  const ph = k.rr(6.6, 7.2), b = 1.9, t = 1.25;
  k.cyl('rough', 0, -1, 0, 2.5, 2.3, 1.3, k.seg(10, 6), { c: P.warm, wob: 0.04 });
  // four splayed legs with cross-bracing
  const leg = (sx, sz, y) => [sx * (b + (t - b) * (y / ph)), y, sz * (b + (t - b) * (y / ph))];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.limb('wood', leg(sx, sz, 0), leg(sx, sz, ph + 2.3), 0.12, 0.09, 6, { c: P.woodDark });
  const lev = k.hi ? [0.2, 2.4, 4.6, ph] : [0.2, ph];
  for (let i = 0; i < lev.length - 1; i++) for (const [ax, az, bx, bz] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) {
    const A = leg(ax, az, lev[i]), B = leg(bx, bz, lev[i + 1]), C = leg(ax, az, lev[i + 1]), D = leg(bx, bz, lev[i + 1]);
    k.limb('wood', A, B, 0.05, 0.05, 4, { c: P.woodPale }); k.limb('wood', C, D, 0.05, 0.05, 4, { c: P.woodDark });
  }
  // platform, railing, thatched cap
  k.box('planks', 0, ph, 0, t * 2 + 1.3, 0.14, t * 2 + 1.3, { c: P.woodGrey, bot: true });
  const pr = t + 0.6;
  for (const [ax, az, bx, bz] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) { k.beam('wood', ax * pr, ph + 1.0, az * pr, bx * pr, ph + 1.0, bz * pr, 0.07, 0.07, { c: P.woodDark }); k.box('wattle', (ax + bx) / 2 * pr, ph + 0.14, (az + bz) / 2 * pr, ax === bx ? 0.06 : pr * 2, 0.75, ax === bx ? pr * 2 : 0.06, { c: P.reed }); }
  k.lathe('thatch', 0, ph + 2.2, 0, [2.15, -0.25, 2.2, -0.1, 1.2, 0.8, 0.1, 1.9, 0, 2.0], 4, { a0: Math.PI / 4, a1: Math.PI / 4 + TAU, flat: true, c: P.strawOld });
  // ladder
  for (const sx of [-0.28, 0.28]) k.limb('wood', [sx, 0, b + 1.2], [sx, ph + 0.2, t + 0.7], 0.04, 0.035, 4, { c: P.woodPale });
  if (k.hi) for (let i = 1; i < 14; i++) { const u = i / 14; k.limb('wood', [-0.28, u * ph, b + 1.2 - u * (b + 0.5 - t)], [0.28, u * ph, b + 1.2 - u * (b + 0.5 - t)], 0.022, 0.022, 4, { c: P.woodPale }); }
  // signal fire in an iron basket
  k.lathe('iron', 0.5, ph + 0.14, -0.4, [0.12, 0, 0.3, 0.5, 0.34, 0.55, 0, 0.4], 6, {});
  k.rock('fire', 0.5, ph + 0.6, -0.4, 0.5, 0.3, 0.5, { seg: 2, c: P.ember }); k.flame(0.5, ph + 0.66, -0.4, 1.1, 1);
}

export function well(k, d, v) {
  const r = 1.05;
  k.cyl('rough', 0, -0.8, 0, 1.95, 1.9, 0.9, k.seg(12, 7), { c: P.warm, wob: 0.02 }); // a fieldstone apron round the well-head
  k.lathe('ashlar', 0, 0.1, 0, [r + 0.32, 0, r + 0.3, 0.8, r + 0.34, 0.82, r + 0.34, 0.95, r, 0.95, r, 0.2], k.seg(14, 8), { c: P.warm, wob: 0.015 });
  k.lathe('water', 0, 0.3, 0, [r, 0, 0, 0], k.seg(10, 6), { c: [0.5, 0.6, 0.6] });
  // windlass under a little plank roof
  for (const s of [-1, 1]) k.box('wood', s * (r + 0.22), 0.1, 0, 0.16, 2.2, 0.16, { c: P.woodDark });
  k.limb('wood', [-r - 0.4, 1.75, 0], [r + 0.4, 1.75, 0], 0.09, 0.09, 6, { c: P.woodPale });
  k.limb('wood', [r + 0.4, 1.75, 0], [r + 0.4, 1.45, 0.3], 0.03, 0.03, 4, { c: P.woodDark });
  k.beam('linen', 0.1, 1.72, 0, 0.1, 1.0, 0, 0.03, 0.03, { c: 0x8a7a5a });
  k.lathe('planks', 0.1, 0.72, 0, [0.14, 0, 0.19, 0.3, 0.17, 0.3, 0, 0.26], 7, { c: P.woodDark });
  gable(k, 'planks', 0, 2.3, 0, r * 2 + 1.1, 1.5, 0.5, { rot: true, c: P.woodGrey, over: 0.15, th: 0.07, ridge: false });
  if (k.hi) { amphorae(k, 1.5, 0.1, 1.0, 2, 0.2); bush(k, -1.7, 0, -1.3, 0.4); }
}

/** The hide shelters and the round thatched house, kept as variants of the newer dwellings (see houses.js). */
export const hideShelter = shelter;
export const oldRoundhouse = roundhouse;
