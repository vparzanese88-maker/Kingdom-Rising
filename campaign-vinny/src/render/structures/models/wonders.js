// STRUCTURES · models of Age V (Wonders): the great city — tenements, the library, the colossus, the lighthouse,
// the hippodrome and the palace. Each builder: (k: Kit, d: building def {w,d,h}, v: variant). Front toward +Z.
import {
  P, mix, shade, column, colonnade, stepped, stairs, entab, pediment, gable, gableEnds, hip, shed, door, win, winRow,
  amphorae, basket, crate, brazier, bush, cypress, smallTree, banner, awning, figure, plinth, merlons,
} from '../archkit.js';
import { pad } from './early.js';

const TAU = Math.PI * 2;
const ROOF = 0xe6c6aa;

export function insula(k, d, v) {
  const W = 12.2, hw = W / 2, y0 = 0.15, g = 3.3, fh = 2.85, floors = v === 3 ? 2 : 3, top = y0 + g + fh * floors;
  const wall = [P.cream, mix(P.ochre, P.cream, 0.55), P.rose, P.pale][v % 4], shut = [P.verd, P.woodDark, P.indigo, P.madder][v % 4], roofC = mix(0xffffff, ROOF, 0.5 + 0.5 * k.r());
  pad(k, 'ashlar', W + 0.5, W + 0.5, 2, y0);
  // ground floor of shops in squared stone
  k.box('ashlar', 0, y0, 0, W, g, W, { c: P.warm, noTop: true });
  const dyes = [P.madder, P.saffron, P.indigo, P.cream, P.teal];
  for (let i = 0; i < 3; i++) {
    const x = -hw + (W * (i + 0.5)) / 3;
    door(k, x, y0, hw + 0.01, 0, 2.4, 2.5, { frame: 'ashlar', leaf: i === 1 ? 'planks' : false, lit: 0.6, c: P.pale });
    if (i !== 1) awning(k, x, y0 + 2.95, hw + 0.02, 0, 3.0, 1.7, dyes[(v + i) % dyes.length]);
    door(k, hw + 0.01, y0, -x, Math.PI / 2, 2.0, 2.4, { frame: 'ashlar', leaf: i % 2 ? false : 'planks', lit: 0.5, c: P.pale });
  }
  door(k, -hw - 0.01, y0, 2.4, -Math.PI / 2, 1.2, 2.3, { c: P.woodDark });
  // the storeys above: plaster, shuttered windows, string courses, timber balconies
  k.box('plaster', 0, y0 + g, 0, W + 0.24, fh * floors, W + 0.24, { c: wall, noTop: true });
  for (let f = 0; f < floors; f++) {
    const fy = y0 + g + f * fh;
    k.box('ashlar', 0, fy - 0.12, 0, W + 0.5, 0.22, W + 0.5, { c: P.pale, bot: true, noTop: f > 0 });
    for (let s = 0; s < 4; s++) winRow(k, Math.sin(s * Math.PI / 2) * (hw + 0.13), fy + 1.0, Math.cos(s * Math.PI / 2) * (hw + 0.13), s * Math.PI / 2, -hw + 0.8, hw - 0.8, 5, 0.62, 1.05, { shut: true, cShut: shut });
    if (f < 2 && (v + f) % 2 === 0) { // balcony on the street front
      const bx = f ? -2.4 : 2.4, by = fy + 0.15, bz = hw + 0.12;
      k.box('planks', bx, by, bz + 0.6, 4.6, 0.1, 1.2, { c: P.woodGrey, bot: true });
      for (let i = 0; i < 3; i++) k.beam('wood', bx - 2.2 + i * 2.2, by - 0.75, bz, bx - 2.2 + i * 2.2, by, bz + 1.1, 0.09, 0.09, { c: P.woodDark });
      k.beam('wood', bx - 2.3, by + 0.95, bz + 1.15, bx + 2.3, by + 0.95, bz + 1.15, 0.07, 0.07, { c: P.woodDark });
      if (k.hi) for (let i = 0; i < 8; i++) k.box('wood', bx - 2.25 + i * 0.64, by + 0.1, bz + 1.15, 0.05, 0.85, 0.05, { c: P.woodDark });
    }
  }
  // roofs
  if (v === 3) { // roof terrace with a pergola, washing and a dovecote
    k.box('plaster', 0, top, 0, W + 0.3, 0.9, W + 0.3, { c: wall }); k.box('paved', 0, top + 0.9, 0, W - 0.4, 0.02, W - 0.4, { c: P.warm });
    for (const [px, pz] of [[-4.5, -4.5], [0, -4.5], [-4.5, 0], [0, 0]]) k.cyl('wood', px, top + 0.9, pz, 0.07, 0.06, 2.3, 5, { c: P.woodDark });
    for (let i = 0; i < 5; i++) k.beam('wood', -4.8, top + 3.2, -4.6 + i * 1.15, 0.3, top + 3.2, -4.6 + i * 1.15, 0.07, 0.07, { c: P.woodDark });
    k.rock('leaf', -2.2, top + 3.15, -2.3, 5.0, 0.45, 4.8, { n: 3, amp: 0.3, seg: 3, c: P.green });
    k.box('plaster', 3.8, top + 0.9, -3.8, 2.6, 2.3, 2.6, { c: wall }); hip(k, 'tiles', 3.8, top + 3.2, -3.8, 2.6, 2.6, 0.8, { c: roofC });
    k.beam('linen', -5, top + 2.4, 4.2, 5, top + 2.4, 4.2, 0.03, 0.03, { c: 0x8a7a5a }); for (const sx of [-1, 1]) k.cyl('wood', sx * 5, top + 0.9, 4.2, 0.05, 0.05, 1.6, 4, { c: P.woodDark });
    if (k.hi) for (let i = 0; i < 6; i++) k.quad('linen', [-4.2 + i * 1.5, top + 1.5, 4.2], [-3.3 + i * 1.5, top + 1.5, 4.2], [-3.3 + i * 1.5, top + 2.4, 4.2], [-4.2 + i * 1.5, top + 2.4, 4.2], { c: k.pick([P.cream, P.madder, P.indigo, 0xffffff]), ds: true });
  } else if (v === 1) {
    gableEnds(k, 'plaster', 0, top, 0, W + 0.24, W + 0.24, 2.4, { c: wall }); gable(k, 'tiles', 0, top, 0, W + 0.24, W + 0.24, 2.4, { c: roofC, over: 0.5 });
    for (const s of [-1, 1]) win(k, 0, top + 0.5, s * (hw + 0.13), s > 0 ? 0 : Math.PI, 0.8, 1.0, { arch: 0.5 });
  } else {
    // four pitches round a light-well
    hip(k, 'tiles', 0, top, 0, W + 0.24, W + 0.24, 2.2, { c: roofC, over: 0.5 });
    k.box('plaster', 0, top + 1.3, 0, 3.4, 1.5, 3.4, { c: wall }); hip(k, 'tiles', 0, top + 2.8, 0, 3.4, 3.4, 0.9, { c: roofC, over: 0.3 });
  }
  for (const [cx, cz] of [[3.6, 2.2], [-3.2, -2.6]]) if (v !== 3) k.box('plaster', cx, top + 0.6, cz, 0.7, 1.7, 0.7, { c: P.soot });
  // outside stair to the first floor at the back, street clutter
  stairs(k, 'ashlar', -hw - 0.75, y0, -hw + 6.2, 1.3, 5.6, g, 10, 0, { c: P.warm });
  if (k.hi) { amphorae(k, hw + 0.8, 0, hw - 1.2, 3, 0.4); crate(k, -1.2, 0, hw + 1.0, 0.7); basket(k, 4.6, 0, hw + 0.9, 1, { fill: 0xc94a3a, fillMat: 'linen' }); }
}

export function great_library(k, d) {
  const stone = P.pale, top = stepped(k, 'marble', 0, 0, 0, 33.6, 25.6, 5, 0.36, 0.44, { c: stone, found: 3 });
  // the great hall of the scrolls
  const hz = -2.5, hw = 26, hd = 15, hh = 9.6;
  k.box('marblep', 0, top, hz, hw, hh, hd, { c: stone, noTop: true });
  k.box('marble', 0, top, hz, hw + 0.3, 1.2, hd + 0.3, { c: P.warm, noTop: true });
  const ey = entab(k, 'marble', 0, top + hh, hz, hw + 0.2, hd + 0.2, 1.3, { c: stone, cFrieze: P.egypt, cTri: P.pale, tri: 1.3 });
  hip(k, 'tiles', 0, ey, hz, hw + 0.4, hd + 0.4, 2.4, { c: 0xf0dcc8, over: 0.3 });
  for (const s of [-1, 1]) { winRow(k, s * (hw / 2 + 0.01), top + 6.0, hz, s * Math.PI / 2, -6, 6, 5, 0.9, 2.2, { arch: 0.5, frame: 'marble' }); winRow(k, s * (hw / 2 + 0.01), top + 2.0, hz, s * Math.PI / 2, -6, 6, 5, 0.7, 1.4, { frame: 'marble', bars: true }); }
  winRow(k, 0, top + 6.0, hz - hd / 2 - 0.01, Math.PI, -11.5, 11.5, 9, 0.9, 2.2, { arch: 0.5, frame: 'marble' });
  // the façade: two storeys of columns framing niches, with Wisdom, Memory, Reason and Virtue in marble
  const fz = hz + hd / 2, cz = fz + 2.3, lh = 5.0, uh = 3.9;
  k.box('marble', 0, top, fz + 1.3, 24, 0.5, 2.6, { c: stone });
  for (let i = 0; i < 8; i++) {
    const x = -10.5 + i * 3.0;
    column(k, 'marble', x, top + 0.5, cz, lh, 0.42, 'corinth', { c: stone, capMat: 'gold' });
    column(k, 'marble', x, top + 0.5 + lh + 0.9, cz, uh, 0.34, 'corinth', { c: stone, capMat: 'gold' });
  }
  entab(k, 'marble', 0, top + 0.5 + lh, fz + 1.35, 22.4, 2.7, 0.9, { c: stone, cFrieze: P.madder, ov: 0.2 });
  const uy = entab(k, 'marble', 0, top + 0.5 + lh + 0.9 + uh, fz + 1.35, 22.4, 2.7, 0.9, { c: stone, cFrieze: P.egypt, ov: 0.25 });
  pediment(k, 'marble', 0, uy, fz + 2.7, 10.2, 2.3, 2.6, { c: stone, cTym: P.egypt, acro: 'gold', relief: true });
  for (const x of [-6, 0, 6]) door(k, x, top + 0.5, fz + 0.01, 0, x === 0 ? 2.6 : 1.9, x === 0 ? 4.4 : 3.6, { frame: 'marble', leaf: 'bronze', lit: 0.65, arch: x === 0 });
  for (const x of [-9, -3, 3, 9]) {
    k.quad('win', [x - 0.75, top + 1.6, fz + 0.02], [x + 0.75, top + 1.6, fz + 0.02], [x + 0.75, top + 4.6, fz + 0.02], [x - 0.75, top + 4.6, fz + 0.02], { c: [0.1, 0.09, 0.08] });
    k.box('marble', x, top + 0.5, fz + 0.5, 1.2, 1.0, 0.9, { c: stone }); figure(k, 'marble', x, top + 1.5, fz + 0.5, 2.7, { pose: 'orator', c: 0xfff8ee, crest: false });
    win(k, x, top + lh + 2.2, fz + 0.01, 0, 1.1, 2.2, { arch: 0.5, frame: 'marble', lit: 0.85 });
  }
  // the rotunda of the reading room rising behind
  const rz = hz - 1.5, ry = ey + 0.6;
  k.cyl('marble', 0, ey - 1.2, rz, 6.0, 5.9, 3.4, k.seg(20, 10), { c: stone, capT: false });
  if (k.hi) for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; win(k, Math.sin(a) * 6.0, ry + 0.2, rz + Math.cos(a) * 6.0, a, 0.7, 1.2, { arch: 0.5, frame: 'marble', lit: 0.9 }); }
  k.torus('marble', 0, ey + 2.1, rz, 6.05, 0, k.seg(20, 10), 4, { sq: [0.7, 0.4], c: stone });
  k.dome('patina', 0, ey + 2.4, rz, 5.9, 3.5, k.seg(20, 10), {});
  k.lathe('gold', 0, ey + 5.85, rz, [0.5, 0, 0.3, 0.5, 0.55, 0.9, 0, 1.9], 8, {});
  // flanking wings, stair cheeks with lamps
  for (const s of [-1, 1]) {
    k.box('marble', s * 14.6, top, hz + 1.5, 3.6, 6.2, 9, { c: stone }); hip(k, 'tiles', s * 14.6, top + 6.2, hz + 1.5, 3.6, 9, 1.3, { c: 0xf0dcc8 });
    winRow(k, s * 16.41, top + 2.6, hz + 1.5, s * Math.PI / 2, -3.6, 3.6, 3, 0.7, 1.6, { arch: 0.5, frame: 'marble' });
    k.box('marble', s * 6.2, 0, 12.2, 1.6, top + 0.9, 3.4, { c: stone }); brazier(k, s * 6.2, top + 0.9, 12.6, 0.5, 1.3);
  }
}

export function colossus_statue(k, d) {
  // a stepped sea-mark of marble and, bestriding it, the bronze giant with the fire in his hand
  k.box('marble', 0, -6, 0, 13.2, 8, 13.2, { c: P.warm, t: 0.97 });
  k.box('marble', 0, 2, 0, 11, 2.4, 11, { c: P.pale });
  k.box('marblep', 0, 4.4, 0, 8.6, 2.3, 8.6, { c: P.pale }); k.box('marble', 0, 6.7, 0, 9.2, 0.4, 9.2, { c: P.pale, bot: true });
  for (let s = 0; s < 4; s++) { // bronze reliefs of the god's deeds
    k.push(0, 0, 0, s * Math.PI / 2); k.box('bronze', 0, 4.8, 4.32, 6.0, 1.5, 0.08, { c: 0xe8c8a8 });
    if (k.hi) for (let i = 0; i < 4; i++) k.rock('bronze', -2.1 + i * 1.4, 4.95, 4.36, 0.6, 1.1, 0.16, { n: 2.6, seg: 2 });
    k.pop();
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) brazier(k, sx * 4.9, 4.4, sz * 4.9, 0.55, 1.5);
  stairs(k, 'marble', 0, 0, 9.4, 4, 2.8, 2, 6, 0, { c: P.pale, found: 5 });
  figure(k, 'bronze', 0, 7.1, 0, 29.4, { pose: 'torch', spread: 0.085, crown: 'gold', cloak: 'patina', attr: 'bronze' });
  // verdigris where the rain runs
  if (k.hi) for (const s of [-1, 1]) k.rock('patina', s * 2.5, 7.1, 0.9, 2.0, 1.6, 4.4, { n: 2.4, seg: 2 });
}

export function lighthouse(k, d) {
  const stone = mix(P.pale, P.warm, 0.35);
  // platform with a ramp and corner sea-gods
  k.box('ashlar', 0, -6, 0, 15.6, 9.2, 15.6, { c: P.warm, t: 0.96 });
  stairs(k, 'ashlar', 0, 0, 10.6, 4.4, 2.8, 3.2, 8, 0, { c: P.warm, found: 5 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.box('marble', sx * 6.5, 3.2, sz * 6.5, 1.5, 1.4, 1.5, { c: stone }); if (k.hi) figure(k, 'bronze', sx * 6.5, 4.6, sz * 6.5, 2.6, { pose: 'spear', shield: false, cloak: false }); else k.box('bronze', sx * 6.5, 4.6, sz * 6.5, 0.6, 2.6, 0.6, {}); }
  // first tier: a great square tower, slightly battered, pierced with rows of small windows
  const h1 = 28.5, w1 = 11.2;
  k.box('marble', 0, 3.2, 0, w1, h1, w1, { c: stone, t: 0.87 });
  for (let s = 0; s < 4; s++) {
    k.push(0, 0, 0, s * Math.PI / 2);
    for (let l = 0; l < 5; l++) { const y = 6.5 + l * 5.0, half = (w1 / 2) * (1 - 0.13 * ((y - 3.2) / h1)); k.push(0, 0, half, 0, -0.0256); winRow(k, 0, y, 0.03, 0, -3.3, 3.3, 3, 0.5, 1.1, { frame: 'marble', lit: l % 2 ? 0.8 : 0.3 }); k.pop(); }
    k.pop();
  }
  door(k, 0, 3.2, w1 / 2 + 0.02, 0, 2.2, 4.0, { frame: 'marble', leaf: 'bronze', arch: true, lit: 0.6 });
  k.box('marble', 0, 31.7, 0, 11.0, 0.8, 11.0, { c: stone, bot: true });
  for (let s = 0; s < 4; s++) { k.push(0, 0, 0, s * Math.PI / 2); merlons(k, 'marble', -5.2, 5.2, 5.2, 5.2, 32.5, { h: 0.9, th: 0.4, sp: 1.3, c: stone }); k.pop(); }
  // second tier: octagonal
  k.cyl('marble', 0, 32.5, 0, 4.3, 3.8, 15.2, 8, { flat: true, c: stone });
  if (k.hi) for (let i = 0; i < 8; i++) { const a = (i + 0.5) * (TAU / 8); for (const y of [36, 42]) win(k, Math.sin(a) * 3.82, y, Math.cos(a) * 3.82, a, 0.5, 1.3, { arch: 0.5, frame: 'marble' }); }
  k.cyl('marble', 0, 47.7, 0, 4.7, 4.7, 0.7, 8, { flat: true, c: stone }); k.torus('bronze', 0, 48.4, 0, 4.5, 0.07, 8, 4, {});
  // third tier: round, then the open lantern with its fire and polished mirror
  k.cyl('marble', 0, 48.4, 0, 2.7, 2.5, 5.0, k.seg(14, 8), { c: stone });
  k.cyl('marble', 0, 53.4, 0, 3.1, 3.1, 0.5, k.seg(14, 8), { c: stone });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; column(k, 'marble', Math.sin(a) * 2.5, 53.9, Math.cos(a) * 2.5, 3.3, 0.2, 'doric', { c: stone }); }
  k.rock('fire', 0, 54.0, 0, 2.6, 1.6, 2.6, { seg: 2, c: P.ember, amp: 0.2 }); k.flame(0, 54.5, 0, 3.6, 1);
  k.lathe('bronze', 0, 57.2, 0, [3.2, 0, 2.9, 0.4, 0.5, 2.0, 0.3, 2.3], k.seg(14, 8), { smooth: true });
  figure(k, 'gold', 0, 59.5, 0, 2.5, { pose: 'spear', cloak: false, shield: false });
  // the beam: two shafts sweeping the sea at night
  k.group({ pivot: [0, 55.3, 0], spin: 0.42 });
  for (const s of [-1, 1]) { k.limb('beamN', [0, 0, s * 2.2], [0, -7, s * 150], 0.9, 11, 8, { c: [1, 0.9, 0.62] }); k.limb('beamN', [0, 0, s * 2.2], [0, -3, s * 70], 0.6, 3.4, 6, { c: [1, 0.95, 0.75] }); }
  k.endGroup();
}

export function hippodrome(k, d) {
  const L = 88, W = 32.4, stone = mix(P.pale, P.warm, 0.5), xe = -31, xs = 38, rin = 10.4, rout = 16.0, H = 7.4, N = k.hi ? 9 : 4;
  k.box('sand', 0, -1.6, 0, L, 1.62, W - 1, { c: 0xe6d2a8 });
  // seating: stepped stands down both long sides and round the western turn
  const prof = [rout, -2.5, rout, H + 1.0, rout - 0.5, H + 1.0, rout - 0.5, H];
  const dr = (rout - 0.5 - rin) / N, dy = (H - 1.5) / N;
  for (let i = 0; i < N; i++) prof.push(rout - 0.5 - dr * (i + 1), H - dy * i, rout - 0.5 - dr * (i + 1), H - dy * (i + 1));
  prof.push(rin, -2.5);
  k.lathe('marble', xe, 0, 0, prof, k.seg(18, 8), { a0: Math.PI, a1: TAU, c: stone, cFn: (j) => (j < 4 ? P.warm : j % 4 < 2 ? 0xffffff : P.cool) });
  for (const s of [-1, 1]) {
    k.push(0, 0, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2);
    const a = s > 0 ? -xs : xe, b = s > 0 ? -xe : xs;
    k.extrude('marble', prof, a, b, { c: stone, fan: [(rin + rout) / 2, -2.5] });
    k.pop();
    // arcaded outer wall, the awning masts above
    if (k.hi) for (let i = 0; i < 16; i++) { const x = xe + 2 + i * 4.3; win(k, x, 0.2, s * (rout + 0.02), s > 0 ? 0 : Math.PI, 2.0, 2.6, { arch: 0.5, frame: 'marble', lit: 0.25 }); }
    for (let i = 0; i < (k.hi ? 8 : 4); i++) { const x = xe + 4 + i * (k.hi ? 9 : 18); k.cyl('wood', x, H + 1.0, s * (rout - 0.25), 0.07, 0.05, 3.2, 4, { c: P.woodDark }); k.slab('linen', [x, H + 3.4, s * (rout - 0.25)], [x + 1.6, H + 3.2, s * (rout - 0.25)], [x + 1.6, H + 4.1, s * (rout - 0.25)], [x, H + 4.2, s * (rout - 0.25)], 0.03, { c: i % 2 ? P.madder : P.saffron, cBot: i % 2 ? P.madder : P.saffron }); }
  }
  // the ruler's box on the south stand
  k.box('marble', 2, H - 1.6, rout - 3.0, 7, 2.4, 4.4, { c: P.pale });
  colonnade(k, 'marble', -1.0, rout - 5.0, 5.0, rout - 5.0, 4, H + 0.8, 3.0, 0.2, 'ionic', { c: P.pale });
  k.box('marble', 2, H + 3.8, rout - 3.2, 7.2, 0.4, 4.6, { c: P.pale, bot: true }); gable(k, 'tiles', 2, H + 4.2, rout - 3.2, 7.2, 4.6, 1.2, { c: ROOF, rot: false, over: 0.2 });
  k.push(2, 0, rout - 3.2, Math.PI); pediment(k, 'marble', 0, H + 4.2, 2.3, 7.4, 1.2, 0.4, { cTym: P.madder, acro: 'gold' }); k.pop();
  // the spina: obelisk, turning-posts, lap-counters, statues and basins
  const s0 = -24, s1 = 26;
  k.box('marble', (s0 + s1) / 2, 0, 0, s1 - s0, 1.3, 2.4, { c: P.pale }); k.box('water', (s0 + s1) / 2, 1.3, 0, s1 - s0 - 1, 0.03, 1.2, {});
  k.box('marble', 1, 1.3, 0, 2.2, 1.2, 2.0, { c: P.pale }); k.box('obsidian', 1, 2.5, 0, 1.2, 9.0, 1.2, { t: 0.55, c: 0xc8a8a0 }); k.lathe('gold', 1, 11.5, 0, [0.48, 0, 0, 0.9], 4, { flat: true });
  for (const x of [s0 - 2.2, s1 + 2.2]) { k.cyl('marble', x, 0, 0, 1.8, 1.8, 1.0, k.seg(12, 6), { c: P.pale }); for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; k.lathe('gold', x + Math.sin(a) * 0.8, 1.0, Math.cos(a) * 0.8, [0.42, 0, 0.3, 2.4, 0.12, 3.6, 0.22, 3.9, 0, 4.2], 8, { smooth: true }); } }
  for (const [x, pose] of [[-14, 'spear'], [14, 'orator']]) { k.box('marble', x, 1.3, 0, 1.3, 1.0, 1.3, { c: P.pale }); figure(k, 'bronze', x, 2.3, 0, 2.8, { pose, cloak: 'bronze' }); }
  for (const x of [-7, 8]) { for (const sz of [-1, 1]) k.cyl('marble', x + sz * 1.6, 1.3, 0, 0.14, 0.12, 2.6, 6, { c: P.pale }); k.box('marble', x, 3.9, 0, 3.8, 0.2, 0.5, { c: P.pale, bot: true }); if (k.hi) for (let i = 0; i < 7; i++) k.rock(x < 0 ? 'bronze' : 'marblep', x - 1.5 + i * 0.5, 4.1, 0, 0.3, 0.4, 0.3, { n: 2, amp: 0, seg: 1 }); }
  // the starting gates between two towers at the east end
  k.push(xs + 3.2, 0, 0, Math.PI / 2);
  k.arcade('marble', -11, 11, 0, 0, k.hi ? 8 : 4, 5.4, 2.4, 4.2, { c: stone, pier: 0.34 });
  k.box('marble', 0, 5.4, 0, 22.6, 0.6, 3.0, { c: P.pale, bot: true });
  k.box('marble', 0, 6.0, 0, 5.0, 2.6, 2.6, { c: P.pale }); figure(k, 'gold', 0, 8.6, 0, 2.4, { pose: 'torch', cloak: false });
  k.pop();
  for (const s of [-1, 1]) {
    const tz = s * 13.4, tx = xs + 3.2;
    k.box('marble', tx, -2, tz, 5, 11.4, 5, { c: stone, t: 0.94 }); k.box('marble', tx, 9.4, tz, 5.2, 0.4, 5.2, { c: P.pale, bot: true });
    for (let q = 0; q < 4; q++) { k.push(tx, 0, tz, q * Math.PI / 2); merlons(k, 'marble', -2.4, 2.4, 2.4, 2.4, 9.8, { h: 0.7, th: 0.4, sp: 1.2, c: stone }); k.pop(); }
    win(k, tx - 2.4, 5.6, tz, -Math.PI / 2, 0.6, 1.4, { arch: 0.5, frame: 'marble' });
    banner(k, tx, 9.8, tz, 4.6, s > 0 ? P.indigo : P.verd);
  }
}

export function palace(k, d) {
  const stone = mix(P.pale, P.warm, 0.4), red = P.cinnabar, y1 = 3.2, y2 = 6.8;
  // lower terrace with the grand stair
  const t1z = -2.0, t1d = 29;
  k.box('ashlar', 0, -3, t1z, 39, 3 + y1, t1d, { c: stone, t: [0.985, 0.985] });
  k.box('plaster', 0, y1 - 0.9, t1z, 39.2, 0.5, t1d + 0.2, { c: red, noTop: true });
  stairs(k, 'marble', 0, 0, 16.6, 10, 4.1, y1, 11, 0, { c: P.pale, found: 3, walls: 0.7 });
  for (const s of [-1, 1]) { k.box('marble', s * 6.2, -3, 14.6, 1.6, 3 + y1 + 1.2, 4.4, { c: P.pale }); brazier(k, s * 6.2, y1 + 1.2, 14.9, 0.6, 1.3); }
  k.box('paved', 0, y1, 7.4, 26, 0.05, 9.6, { c: P.pale });
  // upper terrace behind a painted portico
  const t2z = -7.5, t2w = 27, t2d = 16;
  k.box('ashlar', 0, y1, t2z, t2w, y2 - y1, t2d, { c: stone });
  stairs(k, 'marble', 0, y1, 4.0, 6.4, 3.5, y2 - y1, 10, 0, { c: P.pale, walls: 0.6 });
  for (const s of [-1, 1]) { // downward-tapering red columns, black capitals, flat roof
    const cx = s * 8.4;
    for (let i = 0; i < 4; i++) { const x = cx - 3.6 + i * 2.4; k.cyl('plaster', x, y1, 3.2, 0.3, 0.42, 3.0, k.seg(10, 6), { c: red, capT: false }); k.cyl('plaster', x, y1 + 3.0, 3.2, 0.52, 0.56, 0.3, k.seg(10, 6), { c: P.black }); }
    k.box('plaster', cx, y1 + 3.3, 1.9, 9.2, 0.5, 3.4, { c: P.cream, bot: true }); k.box('plaster', cx, y1 + 3.4, 3.55, 9.2, 0.3, 0.1, { c: P.egypt });
    winRow(k, cx, y1 + 0.9, 0.52, 0, -3.6, 3.6, 3, 0.8, 1.5, { frame: 'marble', lit: 0.7 });
  }
  // the megaron: throne hall with a porch of four columns
  const mz = -9.5, mw = 14, md = 9, mh = 5.2;
  k.box('plaster', 0, y2, mz, mw, mh, md, { c: P.cream, noTop: true });
  k.box('plaster', 0, y2, mz, mw + 0.1, 1.1, md + 0.1, { c: red, noTop: true });
  for (let i = 0; i < 4; i++) { const x = -4.2 + i * 2.8; k.cyl('plaster', x, y2, mz + md / 2 + 2.0, 0.34, 0.48, mh - 0.35, k.seg(10, 6), { c: red, capT: false }); k.cyl('plaster', x, y2 + mh - 0.35, mz + md / 2 + 2.0, 0.6, 0.64, 0.35, k.seg(10, 6), { c: P.black }); }
  const ey = entab(k, 'plaster', 0, y2 + mh, mz + 1.25, mw + 0.2, md + 2.9, 1.0, { c: P.cream, cFrieze: P.egypt, cTri: P.saffron, tri: 1.0 });
  gable(k, 'tiles', 0, ey, mz + 1.25, mw + 0.4, md + 3.0, 2.0, { c: ROOF, over: 0.3, overG: 0.1 });
  pediment(k, 'plaster', 0, ey, mz + md / 2 + 2.8, mw + 0.6, 2.0, 0.6, { c: P.cream, cTym: red, acro: 'gold' });
  k.push(0, 0, mz + 1.25, Math.PI); pediment(k, 'plaster', 0, ey, md / 2 + 1.55, mw + 0.6, 2.0, 0.6, { c: P.cream, cTym: red, acro: 'gold' }); k.pop();
  door(k, 0, y2, mz + md / 2 + 0.01, 0, 2.6, 4.0, { frame: 'marble', leaf: 'bronze', lit: 0.75 });
  for (const s of [-1, 1]) winRow(k, s * (mw / 2 + 0.01), y2 + 2.6, mz, s * Math.PI / 2, -3.4, 3.4, 3, 0.7, 1.5, { frame: 'marble', lit: 0.7 });
  // corner towers crowned with horns
  for (const s of [-1, 1]) {
    const tx = s * 11, tz = -12.8;
    k.box('plaster', tx, y2, tz, 4.6, 6.4, 4.6, { c: P.cream }); k.box('plaster', tx, y2 + 6.4, tz, 5.0, 0.4, 5.0, { c: red, bot: true });
    for (let q = 0; q < 4; q++) { k.push(tx, 0, tz, q * Math.PI / 2); merlons(k, 'plaster', -2.2, 2.3, 2.2, 2.3, y2 + 6.8, { h: 0.8, th: 0.35, sp: 1.1, c: P.cream }); k.pop(); }
    for (let q = 0; q < 4; q++) win(k, tx + Math.sin(q * Math.PI / 2) * 2.31, y2 + 3.6, tz + Math.cos(q * Math.PI / 2) * 2.31, q * Math.PI / 2, 0.7, 1.6, { arch: 0.5, frame: 'marble', lit: 0.8 });
    banner(k, tx, y2 + 6.8, tz, 4.2, s > 0 ? P.purple : P.saffron);
  }
  // side ranges on the lower terrace carrying the hanging gardens
  for (const s of [-1, 1]) {
    const rx = s * 16.6, rz = -3.5, rd = 22;
    k.box('plaster', rx, y1, rz, 5.2, 3.9, rd, { c: P.cream }); k.box('plaster', rx, y1 + 3.9, rz, 5.6, 0.45, rd + 0.4, { c: red, bot: true });
    winRow(k, rx - s * 2.61, y1 + 1.3, rz, -s * Math.PI / 2, -10, 10, 7, 0.7, 1.5, { frame: 'marble', lit: 0.6 });
    winRow(k, rx + s * 2.61, y1 + 1.5, rz, s * Math.PI / 2, -10, 10, 7, 0.6, 1.1, { frame: 'marble' });
    k.box('soil', rx, y1 + 4.35, rz, 4.6, 0.12, rd - 0.6, { c: 0x6a5a48 });
    const ng = k.hi ? 9 : 4;
    for (let i = 0; i < ng; i++) {
      const z = rz - rd / 2 + 1.4 + ((rd - 2.8) * i) / (ng - 1);
      if (i % 3 === 1) cypress(k, rx, y1 + 4.4, z, 4.2); else if (i % 3 === 2) smallTree(k, rx, y1 + 4.4, z, 2.8, { c: P.olive }); else bush(k, rx, y1 + 4.4, z, 1.0, { c: P.green });
      // vines spilling over the parapet
      k.rock('leaf', rx - s * 2.75, y1 + 2.9 + k.rr(0, 0.5), z + k.rr(-0.5, 0.5), 0.5, 2.0 + k.rr(0, 0.8), 1.6, { n: 2.4, amp: 0.3, seg: 2, c: mix(P.green, P.greenDark, k.r()) });
    }
  }
  // court pool, cypresses, the long garden bed over the terrace lip
  k.box('marble', 0, y1, 9.6, 9, 0.32, 3.2, { c: P.pale }); k.box('water', 0, y1 + 0.3, 9.6, 8.5, 0.02, 2.7, {});
  for (const s of [-1, 1]) { cypress(k, s * 6.6, y1, 9.6, 5.2); cypress(k, s * 12.4, y1, 11.2, 4.6); for (let i = 0; i < (k.hi ? 4 : 2); i++) k.rock('leaf', s * (8 + i * 2.6), y1 - 0.9 - k.rr(0, 0.6), 12.55, 1.9, 1.6 + k.rr(0, 0.8), 0.5, { n: 2.4, amp: 0.3, seg: 2, c: mix(P.green, P.greenDark, k.r()) }); }
}
