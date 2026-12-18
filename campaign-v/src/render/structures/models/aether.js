// STRUCTURES · models of Age VI (Aether): the magical city — white stone, gold, living crystal and things that float.
// Each builder: (k: Kit, d: building def {w,d,h}, v: variant). Front toward +Z. Animated parts live in k.group().
import {
  P, mix, shade, column, colonnade, stepped, stairs, entab, pediment, hip, door, win, winRow,
  bush, cypress, smallTree, orb, crystals, figure, plinth, cone,
} from '../archkit.js';
import { pad } from './early.js';

const TAU = Math.PI * 2;
const WHITE = 0xffffff;

/** A slim round tower with a gold collar and a luminous crystal roof. Returns the tip y. */
function tower(k, x, y, z, r, h, o = {}) {
  const seg = k.seg(12, 6);
  k.lathe('marblep', x, y, z, [r * 1.12, 0, r, h * 0.06, r * 0.93, h], seg, { c: o.c ?? P.pale });
  k.lathe('gold', x, y + h, z, [r * 0.93, 0, r * 1.2, r * 0.25, r * 1.2, r * 0.45, r * 0.9, r * 0.55], seg, {});
  const rh = o.roof ?? r * 2.6;
  k.lathe('crystal', x, y + h + r * 0.5, z, [r * 1.05, 0, r * 0.7, rh * 0.45, r * 0.22, rh * 0.85, 0, rh], k.seg(8, 6), { flat: true, c: o.cRoof ?? P.aether });
  k.crystal('glow', x, y + h + r * 0.55, z, r * 0.3, rh * 0.7, { c: P.aetherHot });
  const nw = Math.max(1, Math.floor(h / 3.2));
  for (let i = 0; i < nw; i++) { const a = (o.wa ?? 0) + i * 2.1; k.push(x, y + 1.6 + i * 3.1, z, a); k.quad('glow', [-r * 0.16, 0, r * 0.985], [r * 0.16, 0, r * 0.985], [r * 0.16, 1.3, r * 0.955], [-r * 0.16, 1.3, r * 0.955], { c: P.aether }); k.pop(); }
  return y + h + r * 0.5 + rh;
}
/** Window that shines with aether light by day and night. */
function awin(k, x, y, z, ry, w, h, c = P.aether) {
  k.push(x, y, z, ry);
  k.quad('glow', [-w / 2, 0, 0.03], [w / 2, 0, 0.03], [w / 2, h, 0.03], [-w / 2, h, 0.03], { c });
  k.tri('glow', [-w / 2, h, 0.03], [w / 2, h, 0.03], [0, h + w * 0.8, 0.03], { c });
  if (k.hi) { k.box('gold', 0, -0.08, 0.05, w + 0.2, 0.08, 0.16, {}); for (const s of [-1, 1]) k.box('marblep', s * (w / 2 + 0.07), 0, 0.05, 0.12, h, 0.14, {}); }
  k.pop();
}

export function aether_manor(k, d, v) {
  const y0 = 0.3, s = v === 1 ? -1 : 1;
  pad(k, 'marble', 13.4, 13.4, 2, y0, { c: P.pale });
  // the house: a tall white block with a crystal lantern roof
  const bw = 8.2, bd = 7.4, bh = 7.6, bx = -s * 1.4, bz = -1.6;
  k.box('marblep', bx, y0, bz, bw, bh, bd, { c: P.pale }); k.box('marble', bx, y0, bz, bw + 0.3, 0.9, bd + 0.3, { c: P.warm, noTop: true });
  // corner pilasters, a gold string course between the storeys and a deep cornice break up the white walls
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('marble', bx + sx * (bw / 2 - 0.25), y0 + 0.9, bz + sz * (bd / 2 - 0.25), 0.8, bh - 0.9, 0.8, { c: P.warm, noTop: true });
  k.box('gold', bx, y0 + 3.85, bz, bw + 0.24, 0.18, bd + 0.24, { bot: true, noTop: true });
  entab(k, 'marble', bx, y0 + bh - 0.2, bz, bw + 0.5, bd + 0.5, 1.0, { c: P.warm });
  k.box('gold', bx, y0 + bh + 0.8, bz, bw + 0.6, 0.16, bd + 0.6, { bot: true });
  k.push(bx, y0 + bh + 0.96, bz, Math.PI / 4); k.lathe('crystal', 0, 0, 0, [bw * 0.7, 0, bw * 0.42, 1.5, 0, 3.4], 4, { flat: true, c: P.aether, sz: bd / bw }); k.pop();
  k.crystal('glow', bx, y0 + bh + 1.06, bz, 0.5, 2.6, { c: P.aetherHot });
  // a gold ring and three shards float over the lantern roof, turning slowly: the house of someone the sky obeys
  k.group({ pivot: [bx, y0 + bh + 6.0, bz], spin: 0.22, bob: 0.35, bobHz: 0.16 });
  k.torus('gold', 0, 0, 0, 2.3, 0.09, k.seg(18, 9), 4, {});
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.4; k.crystal('crystal', Math.sin(a) * 2.3, -0.45, Math.cos(a) * 2.3, 0.22, 0.95, { c: P.aetherHot }); }
  k.endGroup();
  door(k, bx, y0, bz + bd / 2 + 0.01, 0, 1.5, 2.8, { frame: 'marble', leaf: 'bronze', arch: true, lit: 0.8 });
  // a shallow porch of two columns carrying the balcony
  for (const sx of [-1, 1]) column(k, 'marblep', bx + sx * 1.6, y0, bz + bd / 2 + 1.25, 3.85, 0.22, 'ionic', { c: P.pale });
  k.box('marble', bx, y0 + 3.85, bz + bd / 2 + 0.75, 3.9, 0.35, 1.5, { c: P.warm, bot: true });
  for (const fy of [1.6, 4.6]) {
    for (const sx of [-1, 1]) awin(k, bx + sx * 2.6, y0 + fy, bz + bd / 2 + 0.01, 0, 0.8, 1.5);
    for (const sz of [-1.8, 1.8]) { awin(k, bx - bw / 2 - 0.01, y0 + fy, bz + sz, -Math.PI / 2, 0.8, 1.5); awin(k, bx + bw / 2 + 0.01, y0 + fy, bz + sz, Math.PI / 2, 0.8, 1.5); }
  }
  awin(k, bx, y0 + 4.6, bz + bd / 2 + 0.01, 0, 1.1, 1.8, P.aetherHot);
  // the balcony over the porch, with a gold rail
  k.box('marble', bx, y0 + 4.2, bz + bd / 2 + 0.75, 3.9, 0.16, 1.5, { c: P.pale, bot: true });
  for (const sx of [-1, 1]) k.box('gold', bx + sx * 1.85, y0 + 4.35, bz + bd / 2 + 1.42, 0.08, 0.85, 0.08, {}); k.beam('gold', bx - 1.9, y0 + 5.2, bz + bd / 2 + 1.42, bx + 1.9, y0 + 5.2, bz + bd / 2 + 1.42, 0.07, 0.07, {});
  // towers of unequal height
  tower(k, s * 4.2, y0, -3.4, 1.55, v === 2 ? 12.5 : 11, { wa: 0.6 });
  tower(k, s * 4.6, y0, 2.6, 1.15, 7.2, { wa: 2, cRoof: P.aetherDeep });
  if (v === 2) tower(k, -s * 5.0, y0, -4.6, 0.95, 9.4, { wa: 4 });
  // a bridge between tower and house, lamps that need no oil, a little garden
  k.box('marblep', s * 2.2, y0 + 5.4, -3.2, 3.0, 0.9, 1.2, { c: P.pale, bot: true });
  for (const [lx, lz] of [[-s * 5.4, 5.6], [s * 1.2, 5.8]]) { k.cyl('gold', lx, y0, lz, 0.07, 0.05, 2.6, 5, {}); orb(k, lx, y0 + 2.9, lz, 0.28); }
  if (k.hi) { cypress(k, -s * 5.6, y0, 1.8, 4.4); bush(k, -s * 3.2, y0, 4.6, 0.7); crystals(k, s * 5.6, y0, 5.6, 0.6, 1.5, 3, {}); k.box('marble', -s * 2.2, y0, 5.2, 1.8, 0.45, 0.5, { c: P.pale }); }
  stairs(k, 'marble', bx, 0, bz + bd / 2 + 1.5, 2.4, 0.9, y0, 2, 0, { c: P.pale });
}

export function aether_well(k, d) {
  // kerb of white stone round a rift where the crystal vein comes to the surface
  k.lathe('marble', 0, 0, 0, [5.6, -2, 5.5, 0.5, 4.9, 0.9, 4.2, 0.9, 4.0, 0.4, 3.2, -0.6], k.seg(18, 9), { c: P.pale });
  k.cyl('glow', 0, -0.4, 0, 3.3, 3.3, 0.02, k.seg(14, 8), { c: P.aetherDeep });
  k.torus('gold', 0, 0.9, 0, 4.55, 0.1, k.seg(18, 9), 4, {});
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + 0.3; crystals(k, Math.sin(a) * 3.5, -0.3, Math.cos(a) * 3.5, 0.8, k.rr(1.6, 3.0), 3, { c: i % 2 ? P.aether : P.aetherDeep, glow: i % 2 === 0 }); }
  // six bronze ribs bending inward to a gold ring, as if cupping the rising light
  const n = 6, top = 10.2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, sx = Math.sin(a), cz = Math.cos(a);
    const pts = [[4.6, 0.9], [4.9, 3.6], [4.0, 6.6], [2.4, 8.9], [1.25, top]];
    for (let j = 0; j < pts.length - 1; j++) k.limb('bronze', [sx * pts[j][0], pts[j][1], cz * pts[j][0]], [sx * pts[j + 1][0], pts[j + 1][1], cz * pts[j + 1][0]], 0.2 - j * 0.03, 0.17 - j * 0.03, k.seg(6, 4));
    k.box('marble', sx * 4.6, 0.4, cz * 4.6, 1.0, 0.7, 1.0, { ry: a, c: P.pale });
    if (k.hi) orb(k, sx * 4.95, 3.7, cz * 4.95, 0.22);
  }
  k.torus('gold', 0, top, 0, 1.25, 0.16, k.seg(12, 6), 5, {}); k.torus('bronze', 0, 6.6, 0, 4.0, 0.08, k.seg(18, 9), 4, {});
  // the column of bright air, and the heart-stone turning in it
  k.cyl('beam', 0, -0.3, 0, 1.6, 0.9, top + 1.6, k.seg(10, 6), { c: P.aether, capT: false });
  k.cyl('beam', 0, -0.3, 0, 0.7, 0.35, top + 6, 6, { c: P.aetherHot, capT: false });
  k.group({ pivot: [0, 5.2, 0], spin: 0.5, bob: 0.45, bobHz: 0.22 });
  k.crystal('crystal', 0, -1.9, 0, 0.9, 3.8, { c: P.aetherHot, tip: 0.5 });
  k.push(0, -1.9, 0, 0, Math.PI); k.crystal('crystal', 0, 0, 0, 0.9, 1.5, { c: P.aether, tip: 0.95 }); k.pop();
  k.crystal('glow', 0, -1.5, 0, 0.4, 2.8, { c: P.aetherHot });
  k.endGroup();
  k.group({ pivot: [0, 5.2, 0], spin: -0.8, tilt: 0.35, precess: 0.2 });
  k.torus('gold', 0, 0, 0, 2.1, 0.06, k.seg(16, 8), 4, {});
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; k.crystal('crystal', Math.sin(a) * 2.1, -0.3, Math.cos(a) * 2.1, 0.18, 0.7, { c: P.aether }); }
  k.endGroup();
}

export function aether_spire(k, d, v) {
  const seg = v ? 8 : k.seg(14, 8), flat = !!v;
  // stepped footing with four buttress fins
  const y0 = stepped(k, 'marble', 0, 0, 0, 9.2, 9.2, 3, 0.4, 0.6, { c: P.pale, found: 2 });
  for (let i = 0; i < 4; i++) {
    k.push(0, 0, 0, i * Math.PI / 2 + Math.PI / 4);
    k.extrude('marblep', [2.2, y0, 5.6, y0, 5.2, y0 + 2.5, 2.9, y0 + 15, 2.2, y0 + 17], -0.4, 0.4, { c: P.pale });
    k.crystal('crystal', 5.2, y0 + 2.2, 0, 0.5, 2.6, { c: P.aether }); if (k.hi) orb(k, 5.2, y0 + 5.2, 0, 0.25);
    k.pop();
  }
  // the shaft in four diminishing stages, banded in gold, threaded with light
  const st = [[3.3, 2.9, 17], [2.7, 2.25, 15], [2.05, 1.6, 13], [1.4, 0.85, 11]];
  let y = y0;
  for (let i = 0; i < st.length; i++) {
    const [r0, r1, h] = st[i];
    k.lathe('marblep', 0, y, 0, [r0, 0, r1, h], seg, { c: i % 2 ? WHITE : P.pale, flat });
    k.lathe('gold', 0, y + h - 0.15, 0, [r1, 0, r1 * 1.22, 0.3, r1 * 1.22, 0.7, r1 * 0.9, 0.95], seg, { flat });
    const nw = k.hi ? 4 : 2;
    for (let j = 0; j < nw; j++) { const a = (j / nw) * TAU + i * 0.5, rm = (r0 + r1) / 2; k.push(0, y + h * 0.25, 0, a); k.quad('glow', [-0.2, 0, rm + 0.12], [0.2, 0, rm + 0.12], [0.16, h * 0.5, rm - (r0 - r1) * 0.25 + 0.1], [-0.16, h * 0.5, rm - (r0 - r1) * 0.25 + 0.1], { c: P.aether }); k.pop(); }
    y += h + 0.6;
  }
  door(k, 0, y0, 3.32, 0, 1.6, 3.2, { frame: 'marble', leaf: 'bronze', arch: true, lit: 0.8 });
  // crown: a cradle of gold claws holding the star-drinking crystal
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; k.limb('gold', [Math.sin(a) * 0.9, y - 0.4, Math.cos(a) * 0.9], [Math.sin(a) * 2.0, y + 2.6, Math.cos(a) * 2.0], 0.14, 0.05, 5); }
  k.group({ pivot: [0, y + 3.4, 0], spin: 0.25, bob: 0.3, bobHz: 0.18 });
  k.crystal('crystal', 0, -2.4, 0, 1.5, 8.6, { c: P.aetherHot, tip: 0.55 });
  k.push(0, -2.4, 0, 0, Math.PI); k.crystal('crystal', 0, 0, 0, 1.5, 2.0, { c: P.aether, tip: 0.95 }); k.pop();
  k.crystal('glow', 0, -1.6, 0, 0.6, 6.4, { c: P.aetherHot });
  k.endGroup();
  // shards in orbit: the ward
  k.group({ pivot: [0, y + 2.4, 0], spin: -0.35 });
  const ns = k.hi ? 7 : 4;
  for (let i = 0; i < ns; i++) { const a = (i / ns) * TAU, r = 4.2 + (i % 2) * 1.3; k.crystal('crystal', Math.sin(a) * r, (i % 3) * 1.4 - 1.5, Math.cos(a) * r, 0.34, 1.9 + (i % 2), { c: i % 2 ? P.aether : P.aetherDeep, rx: 0.3, ry: a }); }
  k.torus('glow', 0, 0, 0, 4.2, 0.04, k.seg(20, 10), 3, { c: P.aetherDeep });
  k.endGroup();
  k.cyl('beam', 0, y + 4, 0, 0.5, 0.05, 14, 5, { c: P.aetherHot, capT: false });
}

export function floating_sanctum(k, d) {
  // what stayed behind: the torn ground, now a reflecting pool ringed with the old paving
  k.lathe('marble', 0, 0, 0, [12.4, -2, 12.2, 0.35, 11.2, 0.5, 10.6, 0.5, 10.4, -0.2, 0, -0.5], k.seg(28, 12), { c: P.pale, wob: 0.01 });
  k.cyl('water', 0, 0.18, 0, 10.5, 10.5, 0.02, k.seg(28, 12), {});
  const nb = k.hi ? 12 : 6;
  for (let i = 0; i < nb; i++) { const a = (i / nb) * TAU; if (i % 3 === 0) { k.cyl('gold', Math.sin(a) * 11.6, 0.4, Math.cos(a) * 11.6, 0.07, 0.05, 2.2, 5, {}); orb(k, Math.sin(a) * 11.6, 2.9, Math.cos(a) * 11.6, 0.3); } else k.rock('rough', Math.sin(a) * 12.0, -0.3, Math.cos(a) * 12.0, k.rr(1, 2), k.rr(0.8, 1.6), k.rr(1, 1.8), { n: 3, seg: 2, ry: a, c: P.warm }); }
  stairs(k, 'marble', 0, 0, 13.0, 3.4, 0.8, 0.45, 2, 0, { c: P.pale });
  k.cyl('beam', 0, 0.2, 0, 2.6, 4.6, 9.5, k.seg(12, 6), { c: P.aetherDeep, capT: false });
  // the island: turning slowly, breathing up and down
  k.group({ pivot: [0, 15, 0], spin: 0.06, bob: 0.9, bobHz: 0.07 });
  // an inverted mountain: three torn strata of rock tapering to a root, the turf of the old hilltop still on its shoulders
  const ns = k.seg(13, 7);
  k.lathe('rough', 0, 0, 0, [7.2, -3.4, 8.6, -2.2, 9.3, -0.9, 9.2, -0.2], ns, { c: P.warm, wob: 0.07, cFn: (j) => (j === 2 ? 0x8a9a5e : P.warm) });
  k.lathe('rough', 0.5, 0, -0.3, [3.4, -8.6, 5.0, -7.2, 6.3, -5.2, 7.6, -3.6, 7.9, -3.0, 0, -3.0], ns - 2, { c: P.damp, wob: 0.13 });
  k.lathe('rough', -0.4, 0, 0.5, [0, -16.2, 0.9, -14.0, 2.1, -11.6, 3.2, -9.6, 4.1, -8.2, 4.3, -7.6, 0, -7.6], Math.max(5, ns - 5), { c: mix(P.damp, 0x3a3630, 0.4), wob: 0.2 });
  for (let i = 0; i < (k.hi ? 6 : 3); i++) { const a = k.rr(0, TAU), yy = k.rr(-9.5, -2.6), r = 2.6 + (yy + 10) * 0.72, sc = k.rr(1.4, 2.6); k.rock('rough', Math.sin(a) * r, yy - sc * 0.6, Math.cos(a) * r, sc * 1.3, sc * 1.5, sc * 1.2, { n: 2.4, amp: 0.2, seg: k.seg(3, 2), c: P.damp, ry: a }); }
  for (let i = 0; i < (k.hi ? 7 : 3); i++) { const a = k.rr(0, TAU), r = k.rr(2.2, 7.2); k.push(Math.sin(a) * r, (r < 4.2 ? -8.2 - (4.2 - r) * 2 : -3.8 - (7.6 - r) * 1.4) + 0.5, Math.cos(a) * r, a, Math.PI + k.rr(-0.25, 0.25)); k.crystal('crystal', 0, 0, 0, k.rr(0.4, 0.8), k.rr(2, 4.2), { c: i % 2 ? P.aether : P.aetherDeep }); k.pop(); }
  k.push(-0.4, -14.6, 0.5, 0, Math.PI); k.crystal('glow', 0, 0, 0, 0.45, 4.2, { c: P.aetherHot }); k.pop();
  k.cyl('marble', 0, -0.2, 0, 8.8, 9.0, 0.6, k.seg(24, 10), { c: P.pale });
  const top = stepped(k, 'marble', 0, 0.4, 0, 12.4, 12.4, 2, 0.3, 0.5, { c: P.pale });
  // a round temple: ring of columns, gilded dome, the altar-light within
  const nc = k.hi ? 12 : 8;
  for (let i = 0; i < nc; i++) { const a = (i / nc) * TAU + TAU / nc / 2; column(k, 'marble', Math.sin(a) * 5.2, top, Math.cos(a) * 5.2, 6.4, 0.42, 'aether', { c: P.pale }); }
  k.lathe('marblep', 0, top, 0, [3.3, 0, 3.3, 6.2], k.seg(16, 8), { c: P.pale, a0: 0.42, a1: TAU - 0.42 });
  k.quad('glow', [-1.2, top + 0.1, 3.0], [1.2, top + 0.1, 3.0], [1.2, top + 4.6, 3.0], [-1.2, top + 4.6, 3.0], { c: P.aetherHot });
  k.torus('marble', 0, top + 6.4, 0, 5.0, 0, k.seg(24, 10), 4, { sq: [1.7, 0.9], c: P.pale });
  k.torus('gold', 0, top + 7.3, 0, 5.6, 0.12, k.seg(24, 10), 4, {});
  k.dome('gold', 0, top + 7.3, 0, 5.2, 4.0, k.seg(20, 10), {});
  k.crystal('crystal', 0, top + 11.1, 0, 0.55, 2.4, { c: P.aetherHot }); k.crystal('glow', 0, top + 11.2, 0, 0.22, 1.9, { c: P.aetherHot });
  for (const [x, z] of [[-6.6, 4.2], [6.2, -4.8]]) cypress(k, x, 0.4, z, 3.4);
  stairs(k, 'marble', 0, 0.4, 7.6, 3.0, 1.4, top - 0.4, 3, 0, { c: P.pale });
  k.endGroup();
  // lesser stones circling the other way
  k.group({ pivot: [0, 12.5, 0], spin: -0.14, bob: 0.5, bobHz: 0.1 });
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + 0.4, r = 12.2 + (i % 2) * 1.4, s = 1.2 + (i % 3) * 0.7, y = (i % 3) * 2.2 - 1; k.rock('rough', Math.sin(a) * r, y - s * 0.8, Math.cos(a) * r, s * 1.5, s * 1.6, s * 1.3, { n: 2.6, amp: 0.18, seg: k.seg(3, 2), c: P.damp, cTop: P.warm, taper: -0.6 }); if (i % 2 === 0) k.crystal('crystal', Math.sin(a) * r, y + s * 0.6, Math.cos(a) * r, 0.25, 1.4, { c: P.aether }); }
  k.endGroup();
}

export function sky_dock(k, d) {
  const y0 = stepped(k, 'marble', 0, 0, 0, 27, 17.4, 2, 0.35, 0.6, { c: P.pale, found: 2 });
  // the port hall
  k.box('marblep', -8.2, y0, -3.4, 9.2, 5.6, 7.6, { c: P.pale }); k.box('gold', -8.2, y0 + 5.6, -3.4, 9.5, 0.2, 7.9, { bot: true });
  k.push(-8.2, y0 + 5.8, -3.4, Math.PI / 4); k.lathe('crystal', 0, 0, 0, [6.4, 0, 3.6, 1.2, 0, 2.6], 4, { flat: true, c: P.aether, sz: 0.85 }); k.pop();
  door(k, -8.2, y0, 0.41, 0, 2.2, 3.4, { frame: 'marble', leaf: 'bronze', arch: true, lit: 0.8 });
  for (const x of [-11.2, -5.2]) awin(k, x, y0 + 1.6, 0.41, 0, 0.9, 1.8);
  // the mooring mast: a lattice of bronze about a marble core, with landing stages at two heights
  const mx = 5.5, mz = -1.0, H = 36;
  k.lathe('marblep', mx, y0, mz, [2.6, 0, 2.0, 6, 1.5, 18, 1.1, H - 4], k.seg(12, 6), { c: P.pale });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4, sx = Math.sin(a), cz = Math.cos(a);
    k.limb('bronze', [mx + sx * 5.2, y0, mz + cz * 5.2], [mx + sx * 1.6, y0 + 19, mz + cz * 1.6], 0.24, 0.16, k.seg(6, 4));
    k.limb('bronze', [mx + sx * 1.6, y0 + 19, mz + cz * 1.6], [mx + sx * 1.1, y0 + H - 4, mz + cz * 1.1], 0.16, 0.1, k.seg(6, 4));
    if (k.hi) for (let j = 0; j < 4; j++) { const t0 = j / 4, t1 = (j + 0.5) / 4, r0 = 5.2 - 3.6 * t0, r1 = 5.2 - 3.6 * t1, a2 = a + TAU / 4; k.limb('bronze', [mx + sx * r0, y0 + 19 * t0, mz + cz * r0], [mx + Math.sin(a2) * r1, y0 + 19 * t1, mz + Math.cos(a2) * r1], 0.07, 0.07, 4); }
    k.box('marble', mx + sx * 5.2, y0 - 0.2, mz + cz * 5.2, 1.5, 0.9, 1.5, { ry: a, c: P.pale });
  }
  for (const [py, pr] of [[13, 5.4], [25, 4.2]]) {
    k.cyl('marble', mx, y0 + py, mz, pr, pr - 0.5, 0.5, k.seg(16, 8), { c: P.pale, capB: true });
    k.torus('gold', mx, y0 + py + 1.25, mz, pr - 0.15, 0.06, k.seg(16, 8), 4, {});
    const np = k.hi ? 10 : 5; for (let i = 0; i < np; i++) { const a = (i / np) * TAU; k.box('gold', mx + Math.sin(a) * (pr - 0.15), y0 + py + 0.5, mz + Math.cos(a) * (pr - 0.15), 0.07, 0.75, 0.07, {}); }
  }
  // mooring booms with lanterns and hanging cables
  for (const [py, a, len] of [[13.4, 0.5, 11], [13.4, 3.6, 9.5], [25.4, 2.0, 9]]) {
    const ex = mx + Math.sin(a) * len, ez = mz + Math.cos(a) * len;
    k.limb('bronze', [mx, y0 + py + 0.6, mz], [ex, y0 + py + 1.6, ez], 0.2, 0.09, k.seg(6, 4));
    k.limb('gold', [mx, y0 + py + 6, mz], [ex, y0 + py + 1.7, ez], 0.035, 0.035, 4);
    orb(k, ex, y0 + py + 1.1, ez, 0.4, P.aetherHot);
    k.beam('gold', ex, y0 + py + 0.9, ez, ex + 0.4, y0 + py - 4.6, ez + 0.3, 0.05, 0.05, {});
  }
  // beacon crown
  k.lathe('gold', mx, y0 + H - 4, mz, [1.1, 0, 1.7, 0.5, 1.7, 0.9, 0.8, 1.4], k.seg(12, 6), {});
  k.group({ pivot: [mx, y0 + H, mz], spin: 0.6, bob: 0.25, bobHz: 0.3 });
  k.crystal('crystal', 0, -2.2, 0, 1.0, 6.0, { c: P.aetherHot, tip: 0.6 }); k.crystal('glow', 0, -1.8, 0, 0.4, 4.6, { c: P.aetherHot });
  k.torus('gold', 0, 0, 0, 2.2, 0.07, k.seg(16, 8), 4, {});
  k.endGroup();
  // spiral stair up the mast, cargo and a lift cradle
  if (k.hi) for (let i = 0; i < 26; i++) { const a = i * 0.5, r = 2.9 - i * 0.045, yy = y0 + 0.5 + i * 0.5; k.box('marble', mx + Math.sin(a) * r, yy, mz + Math.cos(a) * r, 1.3, 0.14, 0.6, { ry: a + Math.PI / 2, c: P.pale, bot: true }); }
  k.box('planks', 10.6, y0, 5.2, 2.4, 0.16, 2.4, { c: P.woodPale }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.beam('gold', 10.6 + sx * 1.1, y0 + 0.16, 5.2 + sz * 1.1, mx + Math.sin(0.5) * 9, y0 + 9, mz + Math.cos(0.5) * 9, 0.03, 0.03, {});
  for (let i = 0; i < 4; i++) k.box('planks', -2.2 + (i % 2) * 1.1, y0 + Math.floor(i / 2) * 0.85, 5.6, 1.0, 0.8, 1.0, { c: mix(P.woodDark, P.woodPale, k.r()), ry: k.rr(-0.1, 0.1) });
  crystals(k, -1.0, y0, 3.4, 0.5, 1.3, 3, {});
  for (const sx of [-1, 1]) { k.cyl('gold', sx * 12.6, y0, 7.8, 0.08, 0.06, 3.0, 5, {}); orb(k, sx * 12.6, y0 + 3.3, 7.8, 0.32); }
}

export function aether_gate(k, d) {
  const y0 = stepped(k, 'marble', 0, 0, 0, 14.2, 4.4, 3, 0.35, 0.5, { c: P.pale, found: 2 });
  const R = 7.2, cy = y0 + R + 0.4;
  // the standing ring: marble voussoirs bound with gold, rune-stones set round it
  k.push(0, cy, 0, 0, Math.PI / 2);
  k.torus('marblep', 0, 0, 0, R, 0, k.seg(36, 16), 4, { sq: [1.5, 1.6], c: P.pale });
  k.torus('gold', 0, 0.86, 0, R - 0.78, 0.09, k.seg(36, 16), 4, {}); k.torus('gold', 0, -0.86, 0, R - 0.78, 0.09, k.seg(36, 16), 4, {});
  k.torus('gold', 0, 0, 0, R + 0.8, 0.1, k.seg(36, 16), 4, {});
  const nr = k.hi ? 12 : 6;
  for (let i = 0; i < nr; i++) { const a = (i / nr) * TAU + 0.26; for (const s of [-1, 1]) k.box('glow', Math.sin(a) * R, s * 0.82 - 0.03, Math.cos(a) * R, 0.5, 0.06, 0.9, { ry: a, c: i % 2 ? P.aether : P.aetherHot }); }
  k.pop();
  // cradle piers and guardian crystals
  for (const s of [-1, 1]) {
    k.box('marble', s * 5.6, y0, 0, 3.4, 3.2, 3.2, { c: P.pale, t: [0.7, 0.9] });
    k.box('gold', s * 5.6, y0 + 3.2, 0, 2.5, 0.2, 3.0, { bot: true });
    crystals(k, s * 6.6, y0, 0, 0.6, 2.6, 3, {});
    k.cyl('gold', s * 6.6, y0, 1.9, 0.08, 0.06, 3.2, 5, {}); orb(k, s * 6.6, y0 + 3.5, 1.9, 0.3);
  }
  stairs(k, 'marble', 0, 0, 4.0, 5, 1.6, y0 * 0.2, 1, 0, { c: P.pale });
  // the membrane: light stretched across the ring, slow rings of script turning within it
  k.push(0, cy, 0, 0, Math.PI / 2);
  k.cyl('beam', 0, -0.02, 0, R - 0.75, R - 0.75, 0.04, k.seg(30, 14), { c: P.aether, capB: true });
  k.cyl('beam', 0, -0.05, 0, R * 0.55, R * 0.55, 0.1, k.seg(20, 10), { c: P.aetherHot, capB: true });
  k.pop();
  k.group({ pivot: [0, cy, 0], tilt: Math.PI / 2, spin: 0.3 });
  k.torus('glow', 0, 0, 0, R * 0.78, 0.05, k.seg(28, 12), 3, { c: P.aetherHot });
  for (let i = 0; i < (k.hi ? 14 : 6); i++) { const a = (i / (k.hi ? 14 : 6)) * TAU; k.box('glow', Math.sin(a) * R * 0.78, -0.04, Math.cos(a) * R * 0.78, 0.16, 0.08, 0.6, { ry: a, c: P.aether }); }
  k.endGroup();
  k.group({ pivot: [0, cy, 0], tilt: Math.PI / 2, spin: -0.45 });
  k.torus('glow', 0, 0, 0, R * 0.46, 0.04, k.seg(20, 10), 3, { c: P.aether });
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; k.crystal('glow', Math.sin(a) * R * 0.46, -0.1, Math.cos(a) * R * 0.46, 0.12, 0.5, { c: P.aetherHot }); }
  k.endGroup();
}

/** A tree grown of crystal: faceted trunk, boughs, and clusters that ring in the wind. */
function crystalTree(k, x, y, z, h, c) {
  k.crystal('crystal', x, y - 0.3, z, h * 0.09, h * 0.62, { c: P.aetherDeep, tip: 0.1, sides: 6 });
  const n = k.hi ? 6 : 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + k.rr(-0.3, 0.3), el = k.rr(0.5, 1.0), by = y + h * k.rr(0.35, 0.58), len = h * k.rr(0.3, 0.45);
    const ex = x + Math.sin(a) * Math.cos(el) * len, ey = by + Math.sin(el) * len, ez = z + Math.cos(a) * Math.cos(el) * len;
    k.limb('crystal', [x, by, z], [ex, ey, ez], h * 0.035, h * 0.015, 4, { c: P.aetherDeep });
    for (let j = 0; j < (k.hi ? 3 : 1); j++) k.crystal('crystal', ex, ey - 0.1, ez, h * 0.05, h * k.rr(0.14, 0.24), { ry: k.rr(0, TAU), rx: k.rr(0, 0.9), c });
  }
  k.crystal('crystal', x, y + h * 0.55, z, h * 0.07, h * 0.42, { c });
  k.crystal('glow', x, y + h * 0.3, z, h * 0.03, h * 0.5, { c: P.aetherHot });
}

export function crystal_garden(k, d, v) {
  const W = d.w - 1, hw = W / 2;
  k.box('marble', 0, -1.6, 0, W, 1.9, W, { c: P.pale }); k.box('leaf', 0, 0.3, 0, W - 1.6, 0.04, W - 1.6, { c: 0xb4d488 });   // a close green sward (dark soil read as a black hole from above)
  for (const s of [-1, 1]) { k.box('marble', s * (hw - 0.4), 0.3, 0, 0.8, 0.5, W, { c: P.pale }); k.box('marble', -s * 3.2 - s * (hw / 2 - 1.6) + s * 1.6, 0.3, -hw + 0.4, hw - 3.2, 0.5, 0.8, { c: P.pale }); k.box('marble', s * (hw / 2 + 1.1), 0.3, hw - 0.4, hw - 2.2, 0.5, 0.8, { c: P.pale }); }
  // cross paths of pale gravel meeting at the singing pool
  k.box('gravel', 0, 0.32, 0, 2.4, 0.04, W - 1.6, { c: 0xf0e8d8 }); k.box('gravel', 0, 0.32, 0, W - 1.6, 0.04, 2.4, { c: 0xf0e8d8 });
  k.lathe('marble', 0, 0.3, 0, [3.4, 0, 3.4, 0.5, 3.0, 0.55, 2.9, 0.2, 0, 0.2], k.seg(18, 9), { c: P.pale }); k.cyl('water', 0, 0.68, 0, 2.95, 2.95, 0.02, k.seg(18, 9), {});
  k.cyl('beam', 0, 0.7, 0, 0.9, 0.3, 6, 6, { c: P.aether, capT: false });
  k.group({ pivot: [0, 3.0, 0], spin: 0.35, bob: 0.3, bobHz: 0.2 });
  k.crystal('crystal', 0, -1.1, 0, 0.6, 2.6, { c: P.aetherHot, tip: 0.5 }); k.push(0, -1.1, 0, 0, Math.PI); k.crystal('crystal', 0, 0, 0, 0.6, 1.0, { c: P.aether, tip: 0.95 }); k.pop(); k.crystal('glow', 0, -0.8, 0, 0.25, 1.8, { c: P.aetherHot });
  k.endGroup();
  // four quarters: crystal trees among living ones
  const tints = [P.aether, [1.2, 0.7, 1.3], [0.7, 1.3, 0.9], P.aetherHot];
  let qi = 0;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = sx * (hw / 2 + 0.6), cz = sz * (hw / 2 + 0.6);
    crystalTree(k, cx, 0.3, cz, k.rr(5.6, 7.2), tints[(qi + v) % 4]);
    crystalTree(k, cx + sx * 2.6, 0.3, cz - sz * 2.4, k.rr(3.4, 4.6), tints[(qi + v + 1) % 4]);
    if ((qi + v) % 2) smallTree(k, cx - sx * 2.6, 0.3, cz + sz * 2.6, 3.6, { c: P.olive }); else cypress(k, cx - sx * 2.4, 0.3, cz + sz * 2.8, 5.2);
    bush(k, cx - sx * 2.8, 0.3, cz - sz * 2.6, 0.8); bush(k, cx + sx * 2.4, 0.3, cz + sz * 2.9, 0.65, { c: 0xa8c070 });
    crystals(k, cx + sx * 0.4, 0.3, cz + sz * 3.4, 0.5, 1.2, 3, { c: tints[qi % 4] });
    k.cyl('gold', sx * 1.7, 0.3, sz * 4.6, 0.06, 0.05, 2.4, 5, {}); orb(k, sx * 1.7, 3.0, sz * 4.6, 0.26);
    if (k.hi) k.box('marble', sx * 2.0, 0.3, sz * 7.6, 0.5, 0.45, 1.8, { c: P.pale });
    qi++;
  }
  for (const s of [-1, 1]) { k.box('marble', s * 1.9, 0.3, hw - 0.4, 0.9, 2.6, 0.9, { c: P.pale }); k.crystal('crystal', s * 1.9, 2.9, hw - 0.4, 0.4, 1.4, { c: P.aether }); }
}

export function arcane_academy(k, d) {
  const y0 = stepped(k, 'marble', 0, 0, 0, 30, 26, 4, 0.36, 0.5, { c: P.pale, found: 3 });
  // the great hall under a dome of crystal ribbed with gold
  const hw = 20, hd = 16, hh = 9.5, hz = -1.5;
  k.box('marblep', 0, y0, hz, hw, hh, hd, { c: P.pale, noTop: true }); k.box('marble', 0, y0, hz, hw + 0.3, 1.3, hd + 0.3, { c: P.warm, noTop: true });
  const ey = entab(k, 'marble', 0, y0 + hh, hz, hw + 0.2, hd + 0.2, 1.2, { c: P.pale, cFrieze: P.purple, cTri: P.saffron, tri: 1.2 });
  k.box('marble', 0, ey, hz, hw - 1, 0.3, hd - 1, { c: P.pale });
  k.cyl('marblep', 0, ey + 0.3, hz, 6.9, 6.7, 2.4, k.seg(20, 10), { c: P.pale, capT: false });
  if (k.hi) for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; awin(k, Math.sin(a) * 6.82, ey + 0.8, hz + Math.cos(a) * 6.82, a, 0.7, 1.0); }
  k.torus('gold', 0, ey + 2.7, hz, 6.8, 0.16, k.seg(20, 10), 4, {});
  k.dome('crystal', 0, ey + 2.7, hz, 6.6, 6.2, k.seg(20, 10), { c: P.aether });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, pts = [[6.7, 0], [6.3, 2.2], [5.0, 4.3], [3.0, 5.7], [0.5, 6.3]]; for (let j = 0; j < 4; j++) k.limb('gold', [Math.sin(a) * pts[j][0], ey + 2.7 + pts[j][1], hz + Math.cos(a) * pts[j][0]], [Math.sin(a) * pts[j + 1][0], ey + 2.7 + pts[j + 1][1], hz + Math.cos(a) * pts[j + 1][0]], 0.12, 0.1, 4); }
  k.crystal('glow', 0, ey + 3, hz, 1.2, 4.6, { c: P.aetherHot });
  // portico of aether columns, bronze doors, tall lit windows
  const fz = hz + hd / 2;
  colonnade(k, 'marble', -7.5, fz + 2.6, 7.5, fz + 2.6, 6, y0, 7.2, 0.5, 'aether', { c: P.pale });
  const py = entab(k, 'marble', 0, y0 + 7.2, fz + 1.5, 16.6, 3.2, 1.0, { c: P.pale, cFrieze: P.purple });
  pediment(k, 'marble', 0, py, fz + 3.1, 17, 2.6, 3.2, { c: P.pale, cTym: P.purple, acro: 'gold', relief: true, cRelief: 0xffe8b0 });
  door(k, 0, y0, fz + 0.01, 0, 3.0, 5.2, { frame: 'marble', leaf: 'bronze', arch: true, lit: 0.85 });
  for (const s of [-1, 1]) { awin(k, s * 4.6, y0 + 2.2, fz + 0.01, 0, 1.1, 3.0); awin(k, s * 8.2, y0 + 2.2, fz + 0.01, 0, 1.1, 3.0); for (const z of [-4.5, 0, 4.5]) awin(k, s * (hw / 2 + 0.01), y0 + 2.4, hz + z, s * Math.PI / 2, 1.1, 3.6); }
  for (const x of [-6, -2, 2, 6]) awin(k, x, y0 + 2.4, hz - hd / 2 - 0.01, Math.PI, 1.1, 3.6);
  // four corner towers of study
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) tower(k, sx * 11.6, y0, hz + sz * 8.4, 1.9, sz < 0 ? 15.5 : 11.5, { wa: sx + sz, cRoof: sz < 0 ? P.aether : P.aetherDeep });
  // the orrery turning over the dome
  const oy = ey + 12.6;
  k.group({ pivot: [0, oy, hz], spin: 0.3, tilt: 0.4, precess: 0.07 });
  k.torus('gold', 0, 0, 0, 4.4, 0.1, k.seg(24, 12), 4, {}); orb(k, 4.4, 0, 0, 0.4, P.aetherHot);
  k.endGroup();
  k.group({ pivot: [0, oy, hz], spin: -0.22, tilt: 1.1, precess: -0.05 });
  k.torus('bronze', 0, 0, 0, 3.3, 0.09, k.seg(20, 10), 4, {}); orb(k, 0, 0, 3.3, 0.3, [1.3, 0.9, 0.5]);
  k.endGroup();
  k.group({ pivot: [0, oy, hz], spin: 0.5, bob: 0.3, bobHz: 0.2 });
  k.rock('glow', 0, -0.9, 0, 1.8, 1.8, 1.8, { n: 2, amp: 0, seg: 3, c: P.sunGold });
  k.endGroup();
  // approach: lamps and crystal standards
  stairs(k, 'marble', 0, 0, 14.4, 8, 1.4, 0.4, 1, 0, { c: P.pale });
  for (const s of [-1, 1]) { k.box('marble', s * 5.4, y0 - 0.6, 11.4, 1.4, 1.6, 1.4, { c: P.pale }); crystals(k, s * 5.4, y0 + 1.0, 11.4, 0.5, 2.2, 3, {}); k.cyl('gold', s * 12.6, y0, 11.2, 0.08, 0.06, 3.4, 5, {}); orb(k, s * 12.6, y0 + 3.7, 11.2, 0.34); }
}

export function citadel(k, d) {
  // AETHERION — three terraces, four bastions, the heart-tower, and above them the rings that hold the pillar of light
  const t1 = 6, t2 = 11, t3 = 15;
  k.box('marble', 0, -4, 0, 66, 4 + t1, 66, { c: P.pale, t: 0.97 });
  k.box('marble', 0, t1, 0, 50, t2 - t1, 50, { c: WHITE, t: 0.97 });
  k.box('marblep', 0, t2, 0, 34, t3 - t2, 34, { c: P.pale, t: 0.96 });
  for (const [w, y] of [[66.4, t1], [50.4, t2], [34.4, t3]]) k.box('gold', 0, y - 0.25, 0, w, 0.3, w, { bot: true, noTop: true });
  for (let q = 0; q < 4; q++) {
    k.push(0, 0, 0, q * Math.PI / 2);
    // processional stairs on every side
    stairs(k, 'marble', 0, 0, 39.4, 12, 6.4, t1, 14, 0, { c: P.pale, found: 3, walls: 0.9 });
    stairs(k, 'marble', 0, t1, 30.6, 9, 5.6, t2 - t1, 10, 0, { c: P.pale, walls: 0.8 });
    stairs(k, 'marble', 0, t2, 21.6, 7, 4.6, t3 - t2, 8, 0, { c: P.pale, walls: 0.7 });
    // glowing arcades in the terrace walls
    const na = k.hi ? 5 : 2;
    for (const s of [-1, 1]) for (let i = 0; i < na; i++) { awin(k, s * (9.5 + (i * 20) / na), 1.4, 33 * 0.985 + 0.05, 0, 1.6, 2.6, P.aetherDeep); if (i < 3) awin(k, s * (7.5 + i * 5.6), t1 + 1.0, 25 * 0.985 + 0.05, 0, 1.3, 2.2); }
    // crystal standards flanking each stair, lamp-rows on the parapets
    for (const s of [-1, 1]) { crystals(k, s * 8.2, t1, 31.4, 0.8, 3.6, 3, {}); if (k.hi) for (let i = 0; i < 4; i++) { k.cyl('gold', s * (12 + i * 5.5), t1, 32.2, 0.08, 0.06, 2.6, 4, {}); orb(k, s * (12 + i * 5.5), t1 + 2.9, 32.2, 0.3); } }
    // flying buttress from terrace to heart-tower
    k.push(0, 0, 0, Math.PI / 4);
    k.extrude('marblep', [7.5, t3, 22.5, t3, 22.5, t3 + 3, 9.5, t3 + 26, 7.5, t3 + 30], -0.6, 0.6, { c: P.pale });
    k.pop();
    k.pop();
  }
  // four bastion towers on the corners of the first terrace
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 27.5, z = sz * 27.5;
    k.lathe('marblep', x, t1, z, [5.0, 0, 4.2, 5, 3.6, 30], k.seg(14, 8), { c: P.pale });
    k.lathe('gold', x, t1 + 30, z, [3.6, 0, 4.4, 0.8, 4.4, 1.6, 3.2, 2.0], k.seg(14, 8), {});
    k.lathe('crystal', x, t1 + 32, z, [3.6, 0, 2.3, 5, 0.8, 10, 0, 13], 8, { flat: true, c: P.aether });
    k.crystal('glow', x, t1 + 32.2, z, 0.9, 9, { c: P.aetherHot });
    for (let i = 0; i < (k.hi ? 6 : 3); i++) { const a = i * 1.9 + sx; awin(k, x + Math.sin(a) * (4.2 - i * 0.1), t1 + 4 + i * 4.2, z + Math.cos(a) * (4.2 - i * 0.1), a, 0.9, 2.0); }
  }
  // the heart-tower
  const base = t3, seg = k.seg(16, 8);
  k.lathe('marblep', 0, base, 0, [9.5, 0, 8.2, 6, 6.4, 30, 5.0, 48, 4.0, 58], seg, { c: WHITE });
  for (const [y, r] of [[base + 30, 6.4], [base + 48, 5.0], [base + 58, 4.0]]) k.lathe('gold', 0, y - 0.3, 0, [r, 0, r * 1.2, 0.5, r * 1.2, 1.3, r * 0.95, 1.7], seg, {});
  const nw = k.hi ? 8 : 4;
  for (let l = 0; l < 6; l++) for (let i = 0; i < nw; i++) { const a = (i / nw) * TAU + l * 0.39, y = base + 5 + l * 8.6, r = l < 3 ? 8.2 - (l * 8.6 - 1) * (1.8 / 24) : 6.4 - ((l - 3) * 8.6 + 0.8) * (1.4 / 18); awin(k, Math.sin(a) * (r + 0.05), y, Math.cos(a) * (r + 0.05), a, 0.9, 3.0, l % 2 ? P.aether : P.aetherHot); }
  door(k, 0, base, 9.52, 0, 3.4, 6.2, { frame: 'marble', leaf: 'bronze', arch: true, lit: 0.9 });
  // crown of claws at the tower head
  const ty = base + 58;
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; k.limb('gold', [Math.sin(a) * 3.6, ty, Math.cos(a) * 3.6], [Math.sin(a) * 6.4, ty + 9, Math.cos(a) * 6.4], 0.4, 0.12, 5); k.crystal('crystal', Math.sin(a) * 6.4, ty + 8.6, Math.cos(a) * 6.4, 0.5, 2.6, { c: P.aether }); }
  // the pillar of light
  k.cyl('beam', 0, ty, 0, 2.6, 1.4, 62, k.seg(10, 6), { c: P.aetherHot, capT: false });
  k.cyl('beam', 0, ty, 0, 5.6, 3.0, 46, k.seg(10, 6), { c: P.aetherDeep, capT: false });
  k.cyl('glow', 0, ty, 0, 0.7, 0.2, 60, 6, { c: P.aetherHot, capT: false });
  // the floating rings, counter-turning, each on its own wandering axis
  const rings = [[ty + 2, 21, 1.5, 0.16, 0.14, 0.05], [ty + 15, 15.5, 1.2, -0.24, 0.24, -0.07], [ty + 27, 10.5, 0.95, 0.36, 0.36, 0.1]];
  rings.forEach(([y, R, th, spin, tilt, pre], ri) => {
    k.group({ pivot: [0, y, 0], spin, tilt, precess: pre, bob: 0.6, bobHz: 0.05 + ri * 0.02 });
    k.torus('marblep', 0, 0, 0, R, 0, k.seg(44, 20), 4, { sq: [th * 1.5, th], c: WHITE });
    k.torus('gold', 0, th / 2 + 0.05, 0, R, 0.12, k.seg(44, 20), 4, {}); k.torus('gold', 0, -th / 2 - 0.05, 0, R, 0.12, k.seg(44, 20), 4, {});
    k.torus('glow', 0, 0, 0, R - th * 0.78, 0.07, k.seg(44, 20), 3, { c: ri === 1 ? P.aetherHot : P.aether });
    const nc = 4 + ri * 2;
    for (let i = 0; i < nc; i++) { const a = (i / nc) * TAU; k.crystal('crystal', Math.sin(a) * R, th / 2, Math.cos(a) * R, th * 0.5, th * 3.2, { c: P.aether }); k.push(Math.sin(a) * R, -th / 2, Math.cos(a) * R, 0, Math.PI); k.crystal('crystal', 0, 0, 0, th * 0.4, th * 2, { c: P.aetherDeep }); k.pop(); }
    k.endGroup();
  });
  // the crown-stone riding the pillar
  k.group({ pivot: [0, ty + 44, 0], spin: 0.4, bob: 1.2, bobHz: 0.09 });
  k.crystal('crystal', 0, -5, 0, 3.0, 14, { c: P.aetherHot, tip: 0.55 }); k.push(0, -5, 0, 0, Math.PI); k.crystal('crystal', 0, 0, 0, 3.0, 5, { c: P.aether, tip: 0.95 }); k.pop();
  k.crystal('glow', 0, -3.6, 0, 1.2, 10, { c: P.aetherHot });
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; k.crystal('crystal', Math.sin(a) * 6, (i % 2) * 3 - 2, Math.cos(a) * 6, 0.6, 3.4, { c: P.aether, rx: 0.3, ry: a }); }
  k.endGroup();
  // islands of the old hill adrift about the citadel
  k.group({ pivot: [0, 34, 0], spin: -0.05, bob: 1.0, bobHz: 0.04 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.7, R = 31 + (i % 2) * 2.5, s = 3.2 + (i % 2) * 1.6, y = (i % 2) * 9 - 3, x = Math.sin(a) * R, z = Math.cos(a) * R;
    k.rock('rough', x, y - s * 1.6, z, s * 2.2, s * 2.0, s * 2.0, { n: 2.6, amp: 0.16, seg: k.seg(4, 3), c: P.damp, cTop: P.warm, taper: -0.9 });
    k.cyl('marble', x, y + s * 0.3, z, s * 0.8, s * 0.85, 0.3, k.seg(10, 6), { c: P.pale });
    if (i % 2) tower(k, x, y + s * 0.5, z, s * 0.26, s * 1.5, {}); else { crystals(k, x, y + s * 0.5, z, s * 0.3, s * 1.1, 3, {}); cypress(k, x + s * 0.4, y + s * 0.5, z - s * 0.3, s * 1.1); }
  }
  k.endGroup();
}
