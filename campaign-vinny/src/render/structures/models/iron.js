// STRUCTURES · models of Age III (Iron): squared stone, fired tiles, the first true public buildings.
// Each builder: (k: Kit, d: building def {w,d,h}, v: variant index). Ground at y = 0, front toward +Z.
import {
  P, mix, shade, column, colonnade, stepped, stairs, entab, pediment, gable, gableEnds, hip, shed, door, win, winRow, rubble,
  amphora, amphorae, basket, log, logPile, blockStack, crate, sack, brazier, fence, bush, cypress, smallTree, banner, awning, stall, merlons, plinth,
} from '../archkit.js';
import { pad } from './early.js';

const TAU = Math.PI * 2;

export function stonehouse(k, d, v) {
  const s = v % 2 ? -1 : 1, two = v === 1 || v === 3;
  const wallC = mix(P.warm, P.cool, k.r() * 0.6), roofC = mix(0xffffff, 0xe6c4a4, k.r()), wh = two ? 4.4 : 2.9;
  pad(k, 'rough', 8.7, 7.7, 2, 0.14);
  // main range across the back, ridge along X
  const mz = -1.75, mw = 8.2, md = 3.8, y0 = 0.14;
  k.box('ashlar', 0, y0, mz, mw, wh, md, { c: wallC, noTop: true });
  gableEnds(k, 'ashlar', 0, y0 + wh, mz, mw, md, 1.3, { rot: true, c: wallC });
  gable(k, 'tiles', 0, y0 + wh, mz, mw, md, 1.3, { rot: true, c: roofC, over: 0.42, overG: 0.3 });
  door(k, -s * 1.3, y0, mz + md / 2, 0, 1.0, 2.0, { frame: 'wood', c: P.woodDark, cLeaf: k.pick([P.woodDark, P.indigo, P.madder, P.verd]) });
  win(k, -s * 3.0, y0 + 1.2, mz + md / 2, 0, 0.6, 0.85, { shut: true, cShut: P.woodDark });
  winRow(k, 0, y0 + 1.3, mz - md / 2, Math.PI, -3.4, 3.4, 3, 0.55, 0.75, {});
  win(k, -s * mw / 2, y0 + 1.3, mz, -s * Math.PI / 2, 0.55, 0.8, {});
  if (two) {
    winRow(k, 0, y0 + 3.0, mz + md / 2, 0, -3.6, 3.6, 4, 0.6, 0.9, { shut: true, cShut: P.woodDark });
    winRow(k, 0, y0 + 3.0, mz - md / 2, Math.PI, -3.4, 3.4, 3, 0.55, 0.8, {});
    // timber gallery along the upper floor, reached by a stair
    k.box('planks', -s * 0.4, y0 + 2.35, mz + md / 2 + 0.55, 5.2, 0.1, 1.1, { c: P.woodGrey, bot: true });
    for (let i = 0; i < 4; i++) k.cyl('wood', -s * 0.4 - 2.5 + i * 1.66, y0, mz + md / 2 + 1.0, 0.07, 0.06, 3.3, 5, { c: P.woodDark });
    k.beam('wood', -s * 0.4 - 2.6, y0 + 3.3, mz + md / 2 + 1.0, -s * 0.4 + 2.6, y0 + 3.3, mz + md / 2 + 1.0, 0.08, 0.08, { c: P.woodDark });
    door(k, -s * 0.4, y0 + 2.45, mz + md / 2, 0, 0.85, 1.75, { c: P.woodDark });
  }
  // side wing with a mono-pitch roof falling into the yard
  const wx = s * 2.75, wz = 1.85, ww = 2.7, wd = 3.4, wwh = v === 3 ? 2.9 : 2.5;
  k.box(v === 2 ? 'plaster' : 'ashlar', wx, y0, wz, ww, wwh, wd, { c: v === 2 ? P.cream : wallC });
  if (v === 3) { // flat roof used as a terrace under an awning
    k.box('ashlar', wx, y0 + wwh, wz, ww + 0.2, 0.35, wd + 0.2, { c: wallC });
    awning(k, wx, y0 + wwh + 2.2, wz - wd / 2 + 0.2, 0, ww - 0.3, 2.4, k.pick([P.cream, P.saffron, P.rose]), { poles: false });
    for (const sx of [-1, 1]) k.cyl('wood', wx + sx * (ww / 2 - 0.25), y0 + wwh, wz + 0.9, 0.04, 0.04, 1.4, 4, { c: P.woodDark });
    amphorae(k, wx, y0 + wwh + 0.35, wz - 0.6, 2, 0.4);
  } else shed(k, 'tiles', wx, y0 + wwh, wz, wd, ww, 0.8, { ry: -s * Math.PI / 2, c: roofC, over: 0.25 });
  door(k, wx - s * ww / 2, y0, wz, -s * Math.PI / 2, 0.85, 1.85, { c: P.woodDark, leaf: v === 0 ? false : 'planks' });
  win(k, wx, y0 + 1.2, wz + wd / 2, 0, 0.5, 0.7, { bars: true });
  // yard wall with a gate
  const yx = -s * 1.35, yw = 5.4, zf = 3.5;
  for (const sx of [-1, 1]) k.box('ashlar', yx + sx * (yw / 4 + 0.35), y0, zf, yw / 2 - 0.7, 1.75, 0.38, { c: wallC });
  k.box('ashlar', -s * 4.0, y0, 1.85, 0.38, 1.75, 3.4, { c: wallC });
  k.box('tiles', yx, y0 + 1.75, zf, yw + 0.3, 0.12, 0.6, { c: roofC });
  for (const sx of [-1, 1]) k.box('ashlar', yx + sx * 0.72, y0, zf, 0.4, 2.15, 0.5, { c: wallC });
  k.box('wood', yx, y0 + 2.05, zf, 1.9, 0.16, 0.5, { c: P.woodDark });
  // life in the yard
  if (k.hi) {
    amphorae(k, -s * 3.4, y0, 0.9, 3, 0.3); k.box('ashlar', -s * 1.2, y0, 0.55, 1.6, 0.42, 0.45, { c: P.pale });
    if (v === 2) { // vine pergola
      for (const [px, pz] of [[-0.3, 0.6], [-2.9, 0.6], [-0.3, 3.0], [-2.9, 3.0]]) k.cyl('wood', s * px, y0, pz, 0.06, 0.05, 2.2, 5, { c: P.woodDark });
      for (let i = 0; i < 5; i++) k.beam('wood', -s * 0.1, y0 + 2.2, 0.5 + i * 0.65, -s * 3.1, y0 + 2.2, 0.5 + i * 0.65, 0.06, 0.06, { c: P.woodDark });
      k.rock('leaf', -s * 1.6, y0 + 2.15, 1.8, 3.2, 0.4, 2.8, { n: 3, amp: 0.3, seg: 3, c: P.green });
    } else if (v !== 3) smallTree(k, -s * 2.6, y0, 2.2, 2.6, { c: P.olive });
    else { k.cyl('rough', -s * 2.4, y0, 2.0, 0.55, 0.55, 0.6, 8, { c: P.warm }); k.cyl('water', -s * 2.4, y0 + 0.55, 2.0, 0.42, 0.42, 0.02, 8, {}); }
  }
  // chimney pot
  k.box('ashlar', s * 1.6, y0 + wh + 0.5, mz - 0.5, 0.6, 1.25, 0.6, { c: P.soot });
}

export function smithy(k, d, v) {
  const wallC = mix(P.dark, P.warm, 0.55), y0 = 0.12;
  pad(k, 'rough', 8.8, 7.8, 2, y0);
  // workshop at the back, open shed in front
  k.box('ashlar', 0, y0, -2.1, 7.8, 3.2, 3.4, { c: wallC });
  shed(k, 'tiles', 0, y0 + 3.2, -2.1, 7.8, 3.4, 0.9, { c: 0xd8b8a0, over: 0.3 });
  door(k, 2.2, y0, -0.4, 0, 1.2, 2.1, { leaf: false, lit: 0.7, c: P.woodDark });
  win(k, -3.9, y0 + 1.4, -2.1, -Math.PI / 2, 0.6, 0.6, { bars: true, frame: 'iron' });
  const pz = 2.6;
  for (let i = 0; i < 4; i++) k.cyl('wood', -3.6 + i * 2.4, -0.2, pz, 0.11, 0.1, 2.75, 6, { c: P.woodDark });
  k.beam('wood', -3.9, y0 + 2.5, pz, 3.9, y0 + 2.5, pz, 0.16, 0.18, { c: P.woodDark });
  k.slab('tiles', [-4.1, y0 + 2.5, pz + 0.4], [4.1, y0 + 2.5, pz + 0.4], [4.1, y0 + 3.25, -0.45], [-4.1, y0 + 3.25, -0.45], 0.14, { c: 0xcfae96, cBot: 0x5a4a40 });
  // the great chimney over the bloomery
  k.box('ashlar', -2.3, y0, -0.9, 1.9, 4.2, 1.7, { c: P.soot, t: 0.72 });
  k.box('ashlar', -2.3, y0 + 4.2, -0.9, 1.15, 1.6, 1.05, { c: P.soot, t: 0.85 });
  k.box('ashlar', -2.3, y0 + 5.8, -0.9, 1.35, 0.22, 1.25, { c: 0x3a3430 });
  k.quad('fire', [-2.85, y0 + 0.55, -0.03], [-1.75, y0 + 0.55, -0.03], [-1.75, y0 + 1.3, -0.03], [-2.85, y0 + 1.3, -0.03], { c: P.ember });
  k.box('ashlar', -2.3, y0, 0.25, 1.7, 0.5, 0.7, { c: P.soot }); k.rock('fire', -2.3, y0 + 0.42, 0.25, 1.3, 0.3, 0.5, { seg: 2, c: P.ember, amp: 0.2 });
  // bellows, anvil on its stump, quench trough
  k.rock('hide', -0.9, y0 + 0.3, 0.1, 0.8, 0.5, 1.2, { n: 2.6, seg: 2, c: P.hideB }); k.box('planks', -0.9, y0 + 0.78, 0.1, 0.7, 0.06, 1.2, { c: P.woodDark, rx: 0.15 });
  k.cyl('bark', 0.6, y0, 1.2, 0.36, 0.34, 0.6, 7, { c: P.woodDark });
  k.box('iron', 0.6, y0 + 0.6, 1.2, 0.3, 0.16, 0.5, { t: [1.3, 1.5] }); k.box('iron', 0.6, y0 + 0.76, 1.2, 0.34, 0.14, 0.78, {});
  k.box('planks', 2.6, y0, 1.6, 1.7, 0.55, 0.7, { c: P.woodGrey }); k.box('water', 2.6, y0 + 0.54, 1.6, 1.5, 0.02, 0.5, {});
  if (k.hi) {
    // ore, charcoal, bar iron and finished work
    k.rock('rough', 3.3, y0 - 0.2, 3.1, 1.6, 0.9, 1.4, { n: 2.4, amp: 0.2, seg: 3, c: 0xa8684a }); k.rock('rough', -3.5, y0 - 0.2, 3.2, 1.5, 0.8, 1.3, { n: 2.4, amp: 0.2, seg: 3, c: 0x2c2826 });
    for (let i = 0; i < 4; i++) k.box('iron', 1.4 + i * 0.12, y0 + 0.02 + (i % 2) * 0.06, 3.2, 0.07, 0.06, 1.5, { ry: k.rr(-0.1, 0.1) });
    k.beam('wood', -0.4, y0 + 1.9, -0.36, 1.2, y0 + 1.9, -0.36, 0.06, 0.06, { c: P.woodDark });
    for (let i = 0; i < 4; i++) k.box('iron', -0.2 + i * 0.4, y0 + 1.3, -0.34, 0.05, 0.6, 0.04, {});
    for (const x of [3.0, 3.6]) { k.push(x, y0 + 1.7, -0.36, 0, Math.PI / 2); k.lathe('bronze', 0, 0, 0, [0.36, 0, 0.3, 0.05, 0, 0.09], 10, { smooth: true }); k.pop(); }
    logPile(k, -3.4, y0, 1.2, 1.2, 3, Math.PI / 2, { r: 0.09 });
  }
}

export function mine(k, d, v) {
  // an ore-bearing knoll, cut open
  k.rock('rough', 0, -2.5, -2.0, 12.4, 7.6, 6.6, { n: 2.8, amp: 0.16, freq: 1.4, seg: k.seg(6, 4), c: P.damp, cTop: P.lichen, base: 0 });
  k.rock('rough', -3.6, -1, -0.4, 4.4, 3.6, 3.2, { n: 2.6, amp: 0.18, seg: k.seg(4, 3), c: 0x9a7460 });
  k.rock('rough', 3.9, -1, -0.6, 4, 3.0, 3, { n: 2.6, amp: 0.18, seg: k.seg(4, 3), c: P.damp });
  // the adit: three timber sets marching into the dark
  const pz = 1.15;
  k.quad('win', [-0.95, 0, pz - 0.1], [0.95, 0, pz - 0.1], [0.8, 2.15, pz - 0.5], [-0.8, 2.15, pz - 0.5], { c: P.hollow });
  for (let i = 0; i < 2; i++) {
    const z = pz + 0.15 + i * 0.75, sp = 1.12 + i * 0.1;
    for (const s of [-1, 1]) k.limb('wood', [s * sp, -0.2, z], [s * (sp - 0.18), 2.3, z - 0.25], 0.12, 0.1, 6, { c: P.woodDark });
    k.limb('wood', [-sp - 0.2, 2.38, z - 0.27], [sp + 0.2, 2.38, z - 0.27], 0.13, 0.12, 6, { c: P.woodDark });
  }
  k.slab('planks', [-1.4, 2.5, pz + 1.0], [1.4, 2.5, pz + 1.0], [1.3, 2.6, pz - 0.4], [-1.3, 2.6, pz - 0.4], 0.08, { c: P.woodGrey });
  // plank way and an ore sledge
  k.box('planks', 0.1, 0, 3.0, 1.5, 0.07, 3.6, { c: P.woodGrey });
  k.box('planks', 0.1, 0.22, 3.5, 1.1, 0.55, 1.6, { c: P.woodDark, t: [1.12, 1.08] }); k.rock('rough', 0.1, 0.6, 3.5, 1.05, 0.5, 1.5, { n: 2.4, amp: 0.25, seg: 3, c: 0xb06a48 });
  for (const s of [-1, 1]) k.beam('wood', 0.1 + s * 0.5, 0.12, 2.5, 0.1 + s * 0.5, 0.12, 4.6, 0.1, 0.14, { c: P.woodDark });
  // spoil and sorted ore
  k.rock('rough', -3.6, -0.4, 3.2, 3.4, 1.7, 2.8, { n: 2.3, amp: 0.2, seg: k.seg(4, 3), c: 0x8a6a58 });
  k.rock('rough', 3.9, -0.3, 3.4, 2.6, 1.2, 2.2, { n: 2.3, amp: 0.22, seg: 3, c: 0xb8704c });
  if (k.hi) { for (let i = 0; i < 6; i++) k.rock('bronze', 3.9 + k.rr(-0.9, 0.9), 0.55 + k.rr(0, 0.3), 3.4 + k.rr(-0.7, 0.7), 0.22, 0.16, 0.2, { seg: 1, n: 3, c: 0xffd9a0 }); }
  // windlass over the air shaft
  const wx = 4.3, wz = 1.2;
  k.cyl('rough', wx, 0, wz, 0.8, 0.85, 0.5, 8, { c: P.warm, wob: 0.05 }); k.cyl('win', wx, 0.5, wz, 0.55, 0.55, 0.02, 8, { c: P.hollow });
  for (const s of [-1, 1]) k.limb('wood', [wx + s * 0.95, 0, wz], [wx + s * 0.95, 1.6, wz], 0.07, 0.06, 5, { c: P.woodDark });
  k.limb('wood', [wx - 1.15, 1.45, wz], [wx + 1.15, 1.45, wz], 0.11, 0.11, 6, { c: P.woodPale }); k.beam('linen', wx, 1.4, wz, wx, 0.6, wz, 0.03, 0.03, { c: 0x8a7a5a });
  // lamp niche and props
  k.rock('fire', -1.55, 1.5, pz + 0.55, 0.16, 0.22, 0.16, { seg: 1, c: P.flame });
  if (k.hi) { logPile(k, -1.9, 0, 4.2, 2.2, 3, 1.5, { r: 0.1 }); basket(k, 1.7, 0, 2.2, 1, { fill: 0xb06a48, fillMat: 'rough' }); k.limb('wood', [1.5, 0, 1.4], [1.75, 1.3, 1.2], 0.025, 0.025, 4, { c: P.woodPale }); k.box('iron', 1.76, 1.24, 1.2, 0.34, 0.07, 0.06, { rz: 0.3 }); }
}

export function market(k, d) {
  const w = d.w - 0.6, dd = d.d - 0.6, hw = w / 2, hd = dd / 2, y0 = 0.1;
  // the square: great flagstones worn pale, not street cobbles
  k.box('ashlar', 0, -1.6, 0, w, 1.6 + y0, dd, { c: P.warm, cTop: mix(P.pale, P.warm, 0.3) });
  // boundary stones and corner lamp-braziers
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.box('ashlar', sx * (hw - 0.5), y0, sz * (hd - 0.5), 0.7, 1.1, 0.7, { c: P.pale, t: 0.8 }); brazier(k, sx * (hw - 0.5), y0 + 1.1, sz * (hd - 0.5), 0.3, 0.6); }
  // the stoa along the back: a row of shops behind a Doric colonnade on a two-step stylobate, a painted frieze and a
  // lean-to roof of tiles
  const bz = -hd + 2.0, bw = 18, stone = mix(P.warm, P.pale, 0.45);
  const sy = stepped(k, 'ashlar', 0, y0, bz + 1.0, bw + 0.8, 4.4, 2, 0.18, 0.3, { c: stone });
  k.box('ashlar', 0, y0, bz - 0.9, bw, 4.9, 1.8, { c: mix(P.warm, P.cool, 0.3) });
  for (let i = 0; i < 5; i++) door(k, -bw / 2 + (bw * (i + 0.5)) / 5, sy, bz, 0, 1.5, 2.3, { leaf: i % 2 ? 'planks' : false, lit: 0.5, c: P.woodDark });
  const cz = bz + 2.6, ch = 3.5;
  colonnade(k, 'ashlar', -bw / 2 + 0.55, cz, bw / 2 - 0.55, cz, k.hi ? 9 : 5, sy, ch, 0.36, 'doric', { c: stone });
  const ey = entab(k, 'ashlar', 0, sy + ch, cz, bw + 0.2, 0.95, 1.0, { c: stone, cFrieze: P.egypt, cTri: shade(P.egypt, 0.6), tri: 1.0, ov: 0.18 });
  k.slab('tiles', [-bw / 2 - 0.4, ey, cz + 0.75], [bw / 2 + 0.4, ey, cz + 0.75], [bw / 2 + 0.4, y0 + 5.6, bz - 2.0], [-bw / 2 - 0.4, y0 + 5.6, bz - 2.0], 0.16, { c: 0xe2c2a6, cBot: 0x6a5648 });
  // the closed ends of the stoa (antae), following the slope of the roof
  k.push(0, 0, 0, Math.PI / 2);
  for (const s of [-1, 1]) k.extrude('ashlar', [-(cz + 0.5), sy, -(bz - 1.8), sy, -(bz - 1.8), y0 + 5.6, -(cz + 0.5), ey], s * bw / 2 - 0.35, s * bw / 2 + 0.35, { c: stone });
  k.pop();
  // fountain at the heart of the square
  k.lathe('marble', 0, y0, 1.5, [2.3, 0, 2.3, 0.6, 2.05, 0.7, 1.95, 0.4, 0, 0.4], k.seg(14, 8), { c: P.pale });
  k.cyl('water', 0, y0 + 0.55, 1.5, 1.98, 1.98, 0.02, k.seg(14, 8), {});
  k.lathe('marble', 0, y0 + 0.4, 1.5, [0.32, 0, 0.22, 1.2, 0.9, 1.5, 0.95, 1.62, 0, 1.55], k.seg(10, 6), { smooth: true, c: P.pale });
  k.cyl('water', 0, y0 + 1.98, 1.5, 0.84, 0.84, 0.02, 8, {});
  k.lathe('bronze', 0, y0 + 1.95, 1.5, [0.1, 0, 0.07, 0.5, 0.2, 0.6, 0, 0.9], 6, {});
  // stalls in two lanes and along the sides
  const dyes = [P.madder, P.saffron, P.indigo, P.cream, P.teal, P.ochre, P.rose, P.verd];
  const spots = [[-8.5, 4.2, 0], [-4.8, 4.6, 0], [4.8, 4.4, 0], [8.5, 4.6, 0], [-8.2, -1.6, Math.PI], [-4.6, -2.0, Math.PI], [4.6, -1.8, Math.PI], [8.3, -2.1, Math.PI],
    [-hw + 2.2, 7.6, Math.PI / 2], [hw - 2.2, 7.4, -Math.PI / 2], [-3.4, 8.3, Math.PI], [3.6, 8.5, Math.PI]];
  const ns = k.hi ? spots.length : 8;
  for (let i = 0; i < ns; i++) { const sp = spots[i]; stall(k, sp[0] + k.rr(-0.3, 0.3), y0, sp[1] + k.rr(-0.3, 0.3), sp[2] + k.rr(-0.12, 0.12), k.rr(2.3, 3.0), dyes[(i * 3 + k.ri(0, 2)) % dyes.length]); }
  // the herald's stone, weights and measures table, stacked goods
  k.box('ashlar', -hw + 3.2, y0, -2.4 + 6, 1.8, 0.9, 1.8, { c: P.pale }); stairs(k, 'ashlar', -hw + 3.2, y0, 5.1, 1.2, 0.6, 0.9, 3, 0, { c: P.pale });
  k.box('marble', hw - 4.2, y0, 1.2, 2.2, 0.85, 0.9, { c: P.pale });
  if (k.hi) {
    for (let i = 0; i < 4; i++) k.lathe('bronze', hw - 5 + i * 0.5, y0 + 0.85, 1.2, [0.14 + i * 0.02, 0, 0.16 + i * 0.02, 0.1, 0, 0.12], 6, {});
    amphorae(k, hw - 3.4, y0, -4.4, 5, 0.9); amphorae(k, -hw + 3, y0, -4.6, 4, 0.8);
    for (let i = 0; i < 4; i++) sack(k, 1.5 + k.rr(-0.6, 0.6), y0, -4.2 + k.rr(-0.5, 0.5), 0.6); for (let i = 0; i < 3; i++) crate(k, -1.8 + i * 0.75, y0, -4.4, 0.65);
    // an ox-cart
    k.box('planks', 6.2, y0 + 0.75, 8.4, 1.5, 0.5, 2.6, { c: P.woodGrey, ry: 0.4, bot: true });
    k.push(6.2, y0 + 0.62, 8.4, 0.4); for (const s of [-1, 1]) { k.push(s * 0.88, 0, -0.3, 0, 0, Math.PI / 2); k.cyl('wood', 0, -0.05, 0, 0.62, 0.62, 0.1, 10, { c: P.woodDark, capB: true }); k.pop(); } k.pop();
  }
  for (const sx of [-1, 1]) banner(k, sx * (hw - 1.6), y0, hd - 0.8, 5.2, sx > 0 ? P.madder : P.saffron);
}

export function barracks(k, d, v) {
  const wallC = mix(P.cool, P.warm, 0.4), y0 = 0.12, hw = 7.7, zb = -2.7;
  pad(k, 'rough', 15.6, 9.6, 2, y0);
  // the long hall
  k.box('ashlar', 0, y0, zb, 15.2, 3.5, 4.0, { c: wallC, noTop: true });
  gableEnds(k, 'ashlar', 0, y0 + 3.5, zb, 15.2, 4.0, 1.4, { rot: true, c: wallC });
  gable(k, 'tiles', 0, y0 + 3.5, zb, 15.2, 4.0, 1.4, { rot: true, c: 0xdcb8a0, over: 0.4 });
  for (const x of [-4.2, 3.2]) door(k, x, y0, zb + 2.0, 0, 1.2, 2.15, { c: P.woodDark, cLeaf: P.woodDark });
  winRow(k, 0, y0 + 1.9, zb + 2.0, 0, -7.2, 7.2, 6, 0.32, 0.8, { frame: 'ashlar' });
  winRow(k, 0, y0 + 1.9, zb - 2.0, Math.PI, -7.2, 7.2, 5, 0.32, 0.8, { frame: 'ashlar' });
  // drill-yard wall, gate and corner turret
  const zf = 4.5, wt = 0.5, wh = 2.5;
  k.box('ashlar', -hw + wt / 2, y0, 1.9, wt, wh, 5.6, { c: wallC }); k.box('ashlar', hw - wt / 2, y0, 1.9, wt, wh, 5.6, { c: wallC });
  k.box('ashlar', -4.6, y0, zf, 5.8, wh, wt, { c: wallC }); k.box('ashlar', 4.1, y0, zf, 4.6, wh, wt, { c: wallC });
  merlons(k, 'ashlar', -7.5, zf, -1.7, zf, y0 + wh, { h: 0.5, th: wt, sp: 1.2, c: wallC }); merlons(k, 'ashlar', 1.8, zf, 6.2, zf, y0 + wh, { h: 0.5, th: wt, sp: 1.2, c: wallC });
  for (const s of [-1, 1]) k.box('ashlar', 0.05 + s * 1.6, y0, zf, 0.7, 3.3, 0.8, { c: wallC });
  k.box('ashlar', 0.05, y0 + 3.3, zf, 4.0, 0.5, 0.8, { c: wallC }); k.box('planks', 0.05 - 0.62, y0, zf - 0.1, 1.2, 2.9, 0.1, { c: P.woodDark, ry: 0.5 });
  const tx = hw - 1.5, tz = zf - 1.3;
  k.box('ashlar', tx, y0, tz, 3.0, 5.3, 3.0, { c: wallC, t: 0.93 }); k.box('ashlar', tx, y0 + 5.3, tz, 3.2, 0.3, 3.2, { c: wallC, bot: true });
  for (const [ax, az, bx, bz] of [[-1.4, 1.4, 1.4, 1.4], [-1.4, -1.4, 1.4, -1.4], [-1.4, -1.4, -1.4, 1.4], [1.4, -1.4, 1.4, 1.4]]) merlons(k, 'ashlar', tx + ax, tz + az, tx + bx, tz + bz, y0 + 5.6, { h: 0.6, th: 0.35, sp: 0.95, c: wallC });
  win(k, tx, y0 + 3.4, tz + 1.42, 0, 0.3, 0.9, { frame: 'ashlar' }); door(k, tx - 1.42, y0, tz, -Math.PI / 2, 0.85, 1.9, { c: P.woodDark });
  banner(k, tx, y0 + 5.6, tz, 3.4, v ? P.indigo : P.madder);
  // the yard: packed earth, pells, spear rack, shields, archery butt
  k.box('sand', -0.6, y0 - 0.05, 1.5, 12.6, 0.08, 4.8, { c: 0xcbb89a });
  for (let i = 0; i < 3; i++) { k.cyl('wood', -5.6 + i * 1.7, y0, 2.4, 0.13, 0.11, 1.9, 6, { c: P.woodPale }); if (k.hi) k.beam('wood', -5.6 + i * 1.7 - 0.45, y0 + 1.35, 2.4, -5.6 + i * 1.7 + 0.45, y0 + 1.35, 2.4, 0.07, 0.07, { c: P.woodPale }); }
  for (const s of [-1, 1]) k.limb('wood', [2.3 + s * 1.2, y0, 0.2], [2.3 + s * 1.2, y0 + 1.5, 0.2], 0.05, 0.05, 4, { c: P.woodDark });
  k.beam('wood', 1.0, y0 + 1.4, 0.2, 3.6, y0 + 1.4, 0.2, 0.06, 0.06, { c: P.woodDark });
  if (k.hi) for (let i = 0; i < 6; i++) { const x = 1.25 + i * 0.42; k.limb('wood', [x, y0, 0.55], [x, y0 + 2.5, 0.12], 0.02, 0.018, 4, { c: P.woodPale }); k.lathe('iron', x, y0 + 2.5, 0.12, [0.02, 0, 0.045, 0.06, 0, 0.26], 4, { flat: true }); }
  for (let i = 0; i < (k.hi ? 5 : 2); i++) { k.push(-6.9 + i * 0.95, y0 + 1.5, zb + 2.06, 0, Math.PI / 2); k.lathe('bronze', 0, 0, 0, [0.4, 0, 0.34, 0.05, 0, 0.1], k.seg(10, 6), { smooth: true, c: i % 2 ? 0xffffff : 0xf0c0a0 }); k.pop(); }
  k.push(-6.6, y0 + 1.1, 3.7, 0.9, Math.PI / 2); k.cyl('thatch', 0, -0.15, 0, 0.7, 0.7, 0.3, 10, { c: P.straw, capB: true }); k.cyl('linen', 0, 0.15, 0, 0.25, 0.25, 0.02, 8, { c: P.cinnabar }); k.pop();
  k.cyl('wood', -6.6, y0, 3.7, 0.06, 0.06, 1.1, 4, { c: P.woodDark });
  brazier(k, -1.9, y0, 3.6, 0.32, 0.95);
}

export function harbor(k, d) {
  // placed with its deck 0.7 m above the sea and its front (+Z) toward open water; everything is founded 7 m down
  const w = d.w, D = 7, qz = -5.0, qd = 8.0, qf = qz + qd / 2;
  k.box('cyclo', 0, -D, qz, w, D + 0.1, qd, { c: mix(P.cool, P.warm, 0.4), cTop: P.warm, t: [1, 1] });
  k.box('paved', 0, 0.08, qz, w - 0.4, 0.06, qd - 0.4, { c: P.warm });
  // warehouse and harbour-master's lodge on the quay
  const wx = -6.5, wz = -6.6;
  k.box('ashlar', wx, 0.12, wz, 10.5, 3.4, 4.2, { c: mix(P.warm, P.cool, 0.3), noTop: true });
  gableEnds(k, 'ashlar', wx, 3.52, wz, 10.5, 4.2, 1.5, { rot: true, c: P.warm });
  gable(k, 'tiles', wx, 3.52, wz, 10.5, 4.2, 1.5, { rot: true, c: 0xe0bca2, over: 0.45 });
  for (const x of [-3, 0, 3]) door(k, wx + x, 0.12, wz + 2.1, 0, 1.9, 2.5, { c: P.woodDark, arch: true, lit: 0.35, leaf: x === 0 ? false : 'planks' });
  k.box('plaster', 7.6, 0.12, -7.0, 5.0, 3.0, 3.4, { c: P.cream }); hip(k, 'tiles', 7.6, 3.12, -7.0, 5.0, 3.4, 1.2, { c: 0xe0bca2 });
  door(k, 7.0, 0.12, -5.3, 0, 0.95, 2.0, { c: P.woodDark, cLeaf: P.indigo }); win(k, 8.8, 1.3, -5.3, 0, 0.6, 0.8, { shut: true, cShut: P.indigo });
  awning(k, 7.6, 2.7, -5.3, 0, 4.4, 1.8, P.cream);
  // two stone moles reaching out; the eastern one carries the harbour light
  for (const s of [-1, 1]) {
    const mx = s * (w / 2 - 2.2);
    k.box('cyclo', mx, -D, 3.6, 3.6, D + 0.1, 10.4, { c: mix(P.cool, P.warm, 0.5), cTop: P.warm, t: [0.94, 1] });
    if (k.hi) for (let i = 0; i < 4; i++) k.cyl('ashlar', mx - s * 1.3, 0.1, 0.5 + i * 2.6, 0.2, 0.16, 0.55, 6, { c: P.dark });
  }
  const lx = w / 2 - 2.2;
  k.cyl('ashlar', lx, 0.1, 7.3, 1.25, 0.95, 3.6, k.seg(10, 6), { c: P.pale }); k.cyl('ashlar', lx, 3.7, 7.3, 1.2, 1.2, 0.3, k.seg(10, 6), { c: P.warm });
  brazier(k, lx, 4.0, 7.3, 0.55, 0.9);
  // timber jetty on piles, with mooring posts
  k.box('planks', -1.5, -0.05, 3.4, 2.6, 0.14, 9.2, { c: P.woodGrey, bot: true });
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) k.cyl('wood', -1.5 + s * 1.2, -D, -0.6 + i * 2.1, 0.14, 0.13, D + (i % 2 ? 0.75 : 0.02), 6, { c: P.woodDark });
  // slipway of greased timbers
  k.slab('planks', [3.2, -1.6, 6.2], [6.6, -1.6, 6.2], [6.6, 0.1, qf - 0.1], [3.2, 0.1, qf - 0.1], 0.2, { c: P.woodGrey });
  k.box('cyclo', 4.9, -D, 2.6, 4.2, D - 1.0, 7.4, { c: P.damp });
  if (k.hi) for (let i = 0; i < 5; i++) k.beam('wood', 3.1, -1.25 + i * 0.32, 5.4 - i * 1.05, 6.7, -1.25 + i * 0.32, 5.4 - i * 1.05, 0.16, 0.14, { c: P.woodDark });
  // treadwheel crane at the quay edge
  const cx = 0.9, cz = qf - 1.2;
  k.limb('wood', [cx - 1, 0.1, cz - 1], [cx, 4.6, cz], 0.11, 0.09, 6, { c: P.woodDark }); k.limb('wood', [cx + 1, 0.1, cz - 1], [cx, 4.6, cz], 0.11, 0.09, 6, { c: P.woodDark });
  k.limb('wood', [cx, 0.1, cz + 0.2], [cx, 6.3, cz + 2.4], 0.12, 0.08, 6, { c: P.woodDark });
  k.beam('linen', cx, 6.25, cz + 2.4, cx, 1.9, cz + 2.4, 0.04, 0.04, { c: 0x8a7a5a }); k.box('planks', cx, 1.1, cz + 2.4, 0.9, 0.8, 0.9, { c: P.woodPale, bot: true });
  k.push(cx - 1.5, 1.35, cz - 1.2, 0, 0, Math.PI / 2); k.torus('wood', 0, 0, 0, 1.15, 0, k.seg(12, 8), 4, { sq: [0.16, 0.7], c: P.woodGrey }); k.pop();
  // cargo on the quay
  if (k.hi) {
    amphorae(k, -1.6, 0.12, -3.0, 6, 0.9); for (let i = 0; i < 5; i++) crate(k, 3.4 + k.rr(-0.8, 0.8), 0.12, -3.2 + k.rr(-0.6, 0.6), 0.7); for (let i = 0; i < 4; i++) sack(k, -10.2 + k.rr(-0.6, 0.6), 0.12, -3.0 + k.rr(-0.4, 0.4), 0.6);
    basket(k, -3.2, 0.1, 1.4, 1, { fill: 0x9aa2a8, fillMat: 'linen' }); basket(k, -3.5, 0.1, 2.3, 0.9, { fill: 0x9aa2a8, fillMat: 'linen' });
    k.push(-9.6, 0.5, -1.6, 0.3, 0.2); k.torus('linen', 0, 0, 0, 0.42, 0.09, 8, 5, { c: 0x9a8a68 }); k.pop();
    // a skiff tied up at the jetty
    k.rock('planks', 0.6, -1.0, 4.6, 1.3, 0.75, 3.6, { n: 2.3, seg: 3, c: P.woodDark, amp: 0.02 }); k.box('planks', 0.6, -0.45, 4.6, 0.95, 0.06, 0.25, { c: P.woodPale });
  }
  banner(k, -11.6, 0.12, -1.6, 5.5, P.indigo);
}

export function temple(k, d, v) {
  const stone = mix(P.warm, P.pale, 0.5), paint = v ? P.egypt : P.madder;
  const top = stepped(k, 'ashlar', 0, 0, 0, 10.2, 16.2, 3, 0.3, 0.42, { c: stone, found: 2 });
  const ch = 5.2, cw = 7.2, cz0 = -7.4, cz1 = 3.0;
  // cella with a deep porch
  k.box('ashlar', 0, top, (cz0 + cz1) / 2, cw, ch, cz1 - cz0, { c: stone, noTop: true });
  for (const s of [-1, 1]) k.box('ashlar', s * (cw / 2 - 0.3), top, cz1 + 1.3, 0.6, ch, 2.6, { c: stone, noTop: true });
  door(k, 0, top, cz1, 0, 2.0, 3.7, { frame: 'ashlar', leaf: 'bronze', lit: 0.55, c: P.pale });
  colonnade(k, 'ashlar', -1.6, cz1 + 2.4, 1.6, cz1 + 2.4, 2, top, ch, 0.46, 'doric', { c: stone });
  colonnade(k, 'ashlar', -4.55, 7.5, 4.55, 7.5, 4, top, ch, 0.5, 'doric', { c: stone });
  if (v) for (const s of [-1, 1]) colonnade(k, 'ashlar', s * 4.55, 4.5, s * 4.55, -7.5, k.hi ? 5 : 3, top, ch, 0.5, 'doric', { c: stone });
  // painted entablature, tiled roof, pediments with a bronze acroterion
  const ey = entab(k, 'ashlar', 0, top + ch, 0, 10.0, 16.0, 1.25, { c: stone, cFrieze: paint, cTri: P.pale, tri: 1.1 });
  gable(k, 'tiles', 0, ey, 0, 10.2, 16.0, 2.1, { over: 0.3, overG: 0.1, c: 0xe2bfa4 });
  pediment(k, 'ashlar', 0, ey, 8.05, 10.3, 2.1, 0.7, { c: stone, cTym: v ? P.madder : P.egypt, acro: 'bronze', relief: true });
  k.push(0, 0, 0, Math.PI); pediment(k, 'ashlar', 0, ey, 8.05, 10.3, 2.1, 0.7, { c: stone, cTym: v ? P.madder : P.egypt, acro: 'bronze' }); k.pop();
  // the altar before the steps, and the lamps of the porch
  for (const s of [-1, 1]) brazier(k, s * 3.0, top, 6.2, 0.36, 1.2);
  k.box('ashlar', 0, top, 5.6, 1.5, 0.95, 0.9, { c: P.pale }); k.rock('fire', 0, top + 0.93, 5.6, 0.8, 0.3, 0.5, { seg: 2, c: P.ember, amp: 0.2 });
  if (k.hi) { amphorae(k, -2.9, top, 4.2, 2, 0.2); k.box('bronze', 2.9, top, 4.2, 0.5, 0.9, 0.5, { t: 0.6 }); }
}

export function healer(k, d, v) {
  const y0 = 0.12, wallC = v ? P.cream : P.pale;
  pad(k, 'rough', 9.6, 8.6, 2, y0);
  // the house of healing with its sleeping porch
  const hx = -1.4, hz = -2.0;
  k.box('plaster', hx, y0, hz, 6.4, 3.1, 4.2, { c: wallC }); k.box('ashlar', hx, y0, hz, 6.5, 0.6, 4.3, { c: P.warm });
  hip(k, 'tiles', hx, y0 + 3.1, hz, 6.4, 4.2, 1.5, { c: 0xe4c0a6, over: 0.4 });
  door(k, hx + 1.2, y0, hz + 2.1, 0, 1.0, 2.0, { c: P.verd, cLeaf: P.verd }); win(k, hx - 1.6, y0 + 1.25, hz + 2.1, 0, 0.6, 0.85, { shut: true, cShut: P.verd });
  winRow(k, hx, y0 + 1.4, hz - 2.1, Math.PI, -2.6, 2.6, 2, 0.6, 0.8, {}); win(k, hx - 3.2, y0 + 1.4, hz, -Math.PI / 2, 0.6, 0.8, {});
  const pz = hz + 2.1 + 1.9;
  for (let i = 0; i < 4; i++) k.cyl('wood', hx - 3.0 + i * 2.0, y0, pz, 0.08, 0.07, 2.3, 6, { c: P.verd });
  k.slab('tiles', [hx - 3.3, y0 + 2.3, pz + 0.3], [hx + 3.3, y0 + 2.3, pz + 0.3], [hx + 3.3, y0 + 2.95, hz + 2.1], [hx - 3.3, y0 + 2.95, hz + 2.1], 0.12, { c: 0xdcb89e, cBot: 0x6a5648 });
  for (const bx of [-2.4, -0.5]) { k.box('planks', hx + bx, y0 + 0.3, pz - 1.0, 0.9, 0.12, 1.8, { c: P.woodPale, bot: true }); k.box('linen', hx + bx, y0 + 0.42, pz - 1.0, 0.8, 0.1, 1.6, { c: 0xe8e0d0 }); for (const sz of [-0.8, 0.8]) k.box('wood', hx + bx, y0, pz - 1.0 + sz, 0.9, 0.3, 0.08, { c: P.woodDark }); }
  // the sacred spring: a rock basin and the serpent staff
  const sx = 3.2, sz = -2.4;
  k.rock('rough', sx, -0.3, sz - 0.9, 2.8, 2.3, 1.6, { n: 2.8, amp: 0.16, seg: k.seg(4, 3), c: P.damp, cTop: P.moss });
  k.lathe('rough', sx, y0, sz + 0.5, [1.35, 0, 1.3, 0.45, 1.05, 0.5, 1.0, 0.2, 0, 0.2], k.seg(10, 6), { c: P.warm, wob: 0.05 });
  k.cyl('water', sx, y0 + 0.38, sz + 0.5, 1.02, 1.02, 0.02, k.seg(10, 6), {});
  k.limb('bronze', [sx + 1.5, y0, sz + 1.4], [sx + 1.5, y0 + 2.3, sz + 1.4], 0.04, 0.035, 5);
  if (k.hi) for (let i = 0; i < 4; i++) { k.push(sx + 1.5, y0 + 0.7 + i * 0.38, sz + 1.4, i * 1.6, 0.5); k.torus('patina', 0, 0, 0, 0.12, 0.03, 6, 4, {}); k.pop(); }
  // physic garden in raised beds
  const herbs = [P.green, P.olive, P.greenDark, 0x9ab87a, 0xb4a2c8];
  for (let i = 0; i < 3; i++) {
    const bx = 1.6 + i * 1.25;
    k.box('ashlar', bx, y0, 2.2, 1.0, 0.32, 3.2, { c: P.warm }); k.box('soil', bx, y0 + 0.3, 2.2, 0.8, 0.06, 3.0, {});
    for (let j = 0; j < (k.hi ? 4 : 2); j++) k.rock('leaf', bx, y0 + 0.3, 1.0 + j * 0.8, 0.6, k.rr(0.3, 0.55), 0.6, { n: 2.2, amp: 0.25, seg: 2, c: herbs[(i + j) % herbs.length] });
  }
  cypress(k, -4.0, y0, 3.2, 4.6);
  if (k.hi) { amphorae(k, hx + 2.6, y0, pz - 0.6, 2, 0.2); for (let i = 0; i < 5; i++) k.rock('leaf', hx - 2.8 + i * 0.3, y0 + 1.75, pz, 0.14, 0.4, 0.14, { seg: 1, c: herbs[i % 5] }); k.beam('wood', hx - 3.0, y0 + 2.2, pz, hx - 1.2, y0 + 2.2, pz, 0.04, 0.04, { c: P.woodDark }); }
}
