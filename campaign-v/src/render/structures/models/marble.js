// STRUCTURES · models of Age IV (Marble): the classical city — peristyles, pediments, theatres and ship-sheds.
// Each builder: (k: Kit, d: building def {w,d,h}, v: variant index). Ground at y = 0, front toward +Z.
import {
  P, mix, shade, column, colonnade, stepped, stairs, entab, pediment, gable, gableEnds, hip, shed, door, win, winRow, rubble,
  amphorae, basket, logPile, blockStack, crate, brazier, bush, cypress, smallTree, banner, figure, plinth,
} from '../archkit.js';
import { hull } from '../hull.js';
import { pad } from './early.js';

const TAU = Math.PI * 2;
const ROOF = 0xe6c6aa;

export function domus(k, d, v) {
  const y0 = 0.15, W = 11.2, D = 10.2, hw = W / 2, hd = D / 2, wh = 3.3, wg = 3.0;
  const wall = v === 2 ? P.rose : v === 3 ? mix(P.cream, P.ochre, 0.3) : P.pale, trim = [P.egypt, P.madder, P.verd, P.ochre][v % 4];
  const roofC = mix(0xffffff, ROOF, 0.5 + k.r() * 0.5), two = v % 2 === 1, bh = two ? 5.7 : wh;
  pad(k, 'ashlar', W + 0.4, D + 0.4, 2, y0);
  // four ranges round the court; every roof falls inward to the rain-pool
  k.box('plaster', 0, y0, -hd + wg / 2, W, bh, wg, { c: wall });
  shed(k, 'tiles', 0, y0 + bh, -hd + wg / 2, W, wg, 0.85, { c: roofC, over: 0.32 });
  k.box('plaster', 0, y0, hd - wg / 2, W, wh, wg, { c: wall });
  shed(k, 'tiles', 0, y0 + wh, hd - wg / 2, W, wg, 0.85, { c: roofC, over: 0.32, ry: Math.PI });
  for (const s of [-1, 1]) {
    k.box('plaster', s * (hw - wg / 2), y0, 0, wg, wh, D - 2 * wg, { c: wall });
    shed(k, 'tiles', s * (hw - wg / 2), y0 + wh, 0, D - 2 * wg, wg, 0.85, { c: roofC, over: 0.3, ry: -s * Math.PI / 2 });
  }
  // painted dado on the street faces
  for (const s of [-1, 1]) { k.box('plaster', 0, y0, s * (hd + 0.02), W + 0.08, 0.95, 0.06, { c: trim }); k.box('plaster', s * (hw + 0.02), y0, 0, 0.06, 0.95, D + 0.08, { c: trim }); }
  // the court: paving, slim columns, pool and a tree
  const cw = W - 2 * wg, cd = D - 2 * wg;
  k.box('paved', 0, y0, 0, cw, 0.06, cd, { c: P.pale });
  if (k.hi) for (const sx of [-1, 1]) for (const sz of [-1, 0, 1]) column(k, 'marble', sx * (cw / 2 - 0.35), y0 + 0.06, sz * (cd / 2 - 0.4), 2.7, 0.15, 'doric', { c: P.pale });
  k.box('marble', 0, y0 + 0.06, 0, 2.2, 0.2, 1.5, { c: P.pale }); k.box('water', 0, y0 + 0.25, 0, 1.9, 0.02, 1.2, {});
  if (v !== 1) smallTree(k, -cw / 2 + 0.9, y0, cd / 2 - 0.9, 2.8, { c: P.olive }); else bush(k, cw / 2 - 0.9, y0, -cd / 2 + 0.8, 0.6);
  // street door under a little porch
  door(k, 0, y0, hd + 0.01, 0, 1.3, 2.35, { frame: 'marble', cLeaf: trim, c: P.pale });
  for (const s of [-1, 1]) column(k, 'marble', s * 1.25, y0, hd + 1.0, 2.7, 0.17, 'doric', { c: P.pale });
  k.box('marble', 0, y0 + 2.7, hd + 0.55, 3.1, 0.3, 1.3, { c: P.pale });
  gable(k, 'tiles', 0, y0 + 3.0, hd + 0.5, 3.0, 1.2, 0.6, { c: roofC, over: 0.15, overG: 0.1 });
  k.extrude('marble', [-1.5, y0 + 3.0, 1.5, y0 + 3.0, 0, y0 + 3.6], hd + 0.85, hd + 1.05, { c: trim });
  k.box('marble', 0, 0, hd + 0.9, 3.2, y0 + 0.02, 1.4, { c: P.pale });
  // few, small, high windows toward the street
  for (const s of [-1, 1]) { win(k, s * 3.6, y0 + 1.9, hd + 0.01, 0, 0.5, 0.6, { bars: true, frame: 'marble' }); winRow(k, s * (hw + 0.01), y0 + 1.9, 0, s * Math.PI / 2, -3.6, 3.6, 3, 0.5, 0.6, { frame: 'marble' }); }
  winRow(k, 0, y0 + 1.9, -hd - 0.01, Math.PI, -4.4, 4.4, 4, 0.5, 0.6, { frame: 'marble' });
  if (two) { // upper rooms with a loggia over the court
    winRow(k, 0, y0 + 4.0, -hd - 0.01, Math.PI, -4.4, 4.4, 4, 0.6, 0.9, { shut: true, cShut: trim });
    winRow(k, 0, y0 + 3.75, -hd + wg + 0.01, 0, -4.2, 4.2, 5, 0.75, 1.3, { arch: 0.5, frame: 'marble' });
    k.box('marble', 0, y0 + 3.45, -hd + wg + 0.25, W - 2 * wg + 1.4, 0.14, 0.6, { c: P.pale, bot: true });
  }
  if (v === 2) { // belvedere tower
    const tx = -hw + 1.6, tz = -hd + 1.6;
    k.box('plaster', tx, y0 + wh, tz, 3.0, 3.3, 3.0, { c: wall }); hip(k, 'tiles', tx, y0 + wh + 3.3, tz, 3.0, 3.0, 1.0, { c: roofC, over: 0.4 });
    for (let i = 0; i < 4; i++) win(k, tx + Math.sin(i * Math.PI / 2) * 1.51, y0 + wh + 1.4, tz + Math.cos(i * Math.PI / 2) * 1.51, i * Math.PI / 2, 0.7, 1.2, { arch: 0.5, frame: 'marble' });
  }
  if (k.hi) { amphorae(k, hw - wg - 0.5, y0, cd / 2 - 0.5, 2, 0.2); k.box('marble', 2.6, y0, hd + 0.5, 1.4, 0.45, 0.45, { c: P.pale }); cypress(k, -hw + 0.2, 0, hd + 0.5, 3.6); }
}

export function great_temple(k, d, v) {
  const order = v ? 'ionic' : 'doric', paint = v ? P.madder : P.egypt, tym = v ? P.egypt : P.madder, stone = P.pale;
  const top = stepped(k, 'marble', 0, 0, 0, 19.2, 37.2, 4, 0.38, 0.46, { c: stone, found: 3 });
  const ch = 10.2, r = 0.8, px = 8.5, pz = 17.5;
  // the peristyle: 8 × 17
  colonnade(k, 'marble', -px, pz, px, pz, 8, top, ch, r, order, { c: stone });
  colonnade(k, 'marble', -px, -pz, px, -pz, 8, top, ch, r, order, { c: stone });
  for (const s of [-1, 1]) for (let i = 1; i < 16; i++) column(k, 'marble', s * px, top, -pz + (2 * pz * i) / 16, ch, r, order, { c: stone });
  // cella, pronaos and the great bronze doors with the cult image glowing within
  k.box('marblep', 0, top, -1.5, 11.4, ch, 25, { c: stone, noTop: true });
  k.box('marble', 0, top, -1.5, 11.7, 1.1, 25.3, { c: P.warm, noTop: true });
  for (const s of [-1, 1]) k.box('marblep', s * 5.3, top, 12.5, 0.8, ch, 3.0, { c: stone, noTop: true });
  colonnade(k, 'marble', -3.3, 13.6, 3.3, 13.6, k.hi ? 4 : 2, top, ch, 0.7, 'ionic', { c: stone });
  door(k, 0, top, 11.01, 0, 3.4, 6.8, { frame: 'marble', leaf: 'bronze', lit: 0.7, c: P.pale });
  if (k.hi) k.quad('win', [-1.1, top + 7.2, 11.02], [1.1, top + 7.2, 11.02], [1.1, top + 8.2, 11.02], [-1.1, top + 8.2, 11.02], { c: [0.9, 0.75, 0.5] });
  // entablature with a painted frieze, marble-tiled roof, sculptured pediments, gilded acroteria
  const ey = entab(k, 'marble', 0, top + ch, 0, 18.7, 36.7, 2.3, { c: stone, cFrieze: paint, cTri: P.pale, tri: 1.25, ov: 0.45 });
  gable(k, 'tiles', 0, ey, 0, 19.2, 36.9, 4.1, { over: 0.4, overG: 0.1, c: 0xf4e6d8, th: 0.2 });
  pediment(k, 'marble', 0, ey, 18.5, 19.6, 4.1, 1.0, { c: stone, cTym: tym, acro: 'gold', relief: true, cRelief: 0xfff0d0 });
  k.push(0, 0, 0, Math.PI); pediment(k, 'marble', 0, ey, 18.5, 19.6, 4.1, 1.0, { c: stone, cTym: tym, acro: 'gold', relief: true, cRelief: 0xfff0d0 }); k.pop();
  // gilded shields on the architrave, tripods on the stylobate
  if (k.hi) for (let i = 0; i < 7; i++) { k.push(-7.3 + i * 2.43, top + ch + 0.42, pz + 0.95, 0, Math.PI / 2); k.lathe('gold', 0, 0, 0, [0.36, 0, 0.3, 0.05, 0, 0.09], 8, { smooth: true }); k.pop(); }
  for (const s of [-1, 1]) brazier(k, s * 6.2, top, pz + 0.2, 0.5, 1.7);
}

export function amphitheater(k, d) {
  // a theatre in the Greek manner: the cavea wraps the orchestra, the scene-building closes the open side (+Z)
  const cz = 4, R = 21.4, r0 = 7.6, H = 11.4, N = k.hi ? 22 : 6, a0 = Math.PI - 1.86, a1 = Math.PI + 1.86, stone = mix(P.pale, P.warm, 0.5);
  const prof = [R, -3, R, H + 1.1, R - 0.6, H + 1.1, R - 0.6, H];
  // rows of stone benches, and the diazoma (the walkway that splits the cavea) a little above half way
  const dz = k.hi ? Math.round(N * 0.42) : -1, walk = 1.3, dr = (R - 0.6 - r0 - (dz >= 0 ? walk : 0)) / N, dy = (H - 0.55) / N;
  let rr = R - 0.6;
  for (let i = 0; i < N; i++) {
    rr -= dr + (i === dz ? walk : 0);
    prof.push(rr, H - dy * i, rr, H - dy * (i + 1));
  }
  prof.push(r0, 0.1);
  // seat tops pale and worn, risers shadowed, the diazoma's tread a warmer stone
  k.lathe('marble', 0, 0, cz, prof, k.seg(40, 18), { a0, a1, c: stone, ends: [(R + r0) / 2, -3], cFn: (j) => (j < 3 ? P.warm : j === 3 + dz * 2 ? P.warm : j % 2 ? 0xffffff : shade(P.cool, 0.84)) });
  if (k.hi) { // a low parapet along the front edge of the diazoma
    const rd = R - 0.6 - dr * (dz + 1) - walk + 0.15, yd = H - dy * dz;
    k.torus('marble', 0, yd + 0.35, cz, rd, 0, k.seg(40, 18), 4, { sq: [0.25, 0.7], a0: a0 + 0.02, a1: a1 - 0.02, c: P.warm, caps: true });
  }
  // stair aisles dividing the wedges
  const na = k.hi ? 7 : 3;
  for (let i = 0; i < na; i++) {
    const a = a0 + 0.12 + ((a1 - a0 - 0.24) * i) / (na - 1), sx = Math.sin(a), sc = Math.cos(a);
    k.beam('marble', sx * (r0 + 0.2), 0.75, cz + sc * (r0 + 0.2), sx * (R - 0.9), H + 0.25, cz + sc * (R - 0.9), 0.9, 0.5, { c: P.warm });
  }
  // buttresses round the back
  if (k.hi) for (let i = 0; i <= 12; i++) { const a = a0 + ((a1 - a0) * i) / 12; k.box('marble', Math.sin(a) * (R + 0.3), -3, cz + Math.cos(a) * (R + 0.3), 1.1, H + 3.6, 0.9, { ry: a, c: P.warm, t: [1, 0.6] }); }
  // orchestra with the altar of the god at its centre
  k.cyl('marblep', 0, -2, cz, r0 - 0.1, r0 - 0.1, 2.1, k.seg(28, 12), { c: P.pale });
  k.torus('marble', 0, 0.1, cz, r0 * 0.62, 0, k.seg(24, 10), 4, { sq: [0.3, 0.04], c: P.madder });
  k.cyl('marble', 0, 0.1, cz, 0.6, 0.5, 0.95, 8, { c: P.pale }); k.rock('fire', 0, 1.02, cz, 0.6, 0.3, 0.6, { seg: 2, c: P.ember, amp: 0.2 });
  // scene-building: a columned stage front between two projecting wings
  const sz = cz + 11.4, sw = 27;
  k.box('marble', 0, -2, sz, sw, 7.2, 4.2, { c: stone }); hip(k, 'tiles', 0, 5.2, sz, sw, 4.2, 1.4, { c: ROOF, over: 0.35 });
  for (const s of [-1, 1]) { k.box('marble', s * (sw / 2 - 2), -2, sz - 3.0, 4, 7.2, 2.6, { c: stone }); k.box('marble', s * (sw / 2 - 2), 5.2, sz - 3.0, 4.4, 0.4, 3.0, { c: P.pale, bot: true }); door(k, s * (sw / 2 - 2), 0.9, sz - 4.31, Math.PI, 1.3, 2.5, { frame: 'marble', lit: 0.4, leaf: false }); }
  k.box('marble', 0, -2, sz - 3.2, sw - 8, 2.9, 2.2, { c: P.pale }); // the raised stage
  colonnade(k, 'marble', -sw / 2 + 4.6, sz - 4.1, sw / 2 - 4.6, sz - 4.1, k.hi ? 10 : 5, 0, 0.9, 0.13, 'post', { c: P.pale });
  colonnade(k, 'marble', -sw / 2 + 4.8, sz - 2.3, sw / 2 - 4.8, sz - 2.3, k.hi ? 8 : 4, 0.9, 3.7, 0.3, 'doric', { c: P.pale });
  k.box('marble', 0, 4.6, sz - 2.3, sw - 8.6, 0.6, 0.9, { c: P.pale, bot: true });
  for (const x of [-5.5, 0, 5.5]) door(k, x, 0.9, sz - 2.11, Math.PI, x === 0 ? 2.2 : 1.5, x === 0 ? 3.3 : 2.7, { frame: 'marble', leaf: 'planks', cLeaf: x === 0 ? P.madder : P.egypt, lit: 0.4 });
  winRow(k, 0, 1.6, sz + 2.11, 0, -12, 12, 6, 0.7, 1.4, { arch: 0.5, frame: 'marble' });
  for (const s of [-1, 1]) { banner(k, s * (sw / 2 - 0.4), 5.6, sz - 3.0, 4.2, s > 0 ? P.madder : P.saffron); brazier(k, s * (r0 + 1.2), 0.1, cz + 6.2, 0.45, 1.4); }
}

export function academy(k, d) {
  const W = d.w - 0.6, D = d.d - 0.6, hw = W / 2, hd = D / 2, y0 = 0.3, stone = P.pale;
  k.box('ashlar', 0, -2, 0, W, 2 + y0, D, { c: P.warm }); k.box('gravel', 0, y0, 1.2, W - 8.4, 0.04, D - 7.6, { c: 0xe8dcc0 });
  // lecture hall across the back with a pedimented porch
  const hz = -hd + 3.4, hh = 5.0;
  k.box('marble', 0, y0, hz, 15, hh, 5.6, { c: stone, noTop: true });
  gableEnds(k, 'marble', 0, y0 + hh, hz, 15, 5.6, 1.6, { rot: true, c: stone }); gable(k, 'tiles', 0, y0 + hh, hz, 15, 5.6, 1.6, { rot: true, c: ROOF, over: 0.4 });
  const pzf = hz + 2.8 + 2.6;
  colonnade(k, 'marble', -3.3, pzf, 3.3, pzf, 4, y0 + 0.3, 4.4, 0.36, 'ionic', { c: stone });
  k.box('marble', 0, y0, hz + 2.8 + 1.4, 8.2, 0.3, 3.2, { c: stone });
  const ey = entab(k, 'marble', 0, y0 + 4.7, hz + 2.8 + 1.4, 7.8, 2.9, 0.8, { c: stone, cFrieze: P.egypt });
  gable(k, 'tiles', 0, ey, hz + 2.8 + 1.3, 7.8, 3.2, 1.5, { c: ROOF, over: 0.25, overG: 0.05 });
  pediment(k, 'marble', 0, ey, hz + 2.8 + 2.95, 8.0, 1.5, 0.5, { c: stone, cTym: P.madder, acro: 'bronze' });
  door(k, 0, y0 + 0.3, hz + 2.81, 0, 1.9, 3.4, { frame: 'marble', leaf: 'bronze', lit: 0.6 });
  winRow(k, 0, y0 + 2.6, hz + 2.81, 0, -7, -4.2, 2, 0.6, 1.3, { arch: 0.5, frame: 'marble' }); winRow(k, 0, y0 + 2.6, hz + 2.81, 0, 4.2, 7, 2, 0.6, 1.3, { arch: 0.5, frame: 'marble' });
  // colonnaded walks down both sides of the grove
  for (const s of [-1, 1]) {
    const x = s * (hw - 1.9), z0 = -hd + 6.6, z1 = hd - 0.8, zc = (z0 + z1) / 2, len = z1 - z0;
    k.box('marble', x + s * 1.5, y0, zc, 0.5, 4.0, len, { c: stone });
    k.box('marble', x, y0, zc, 3.6, 0.25, len, { c: stone });
    colonnade(k, 'marble', x - s * 1.5, z0 + 0.4, x - s * 1.5, z1 - 0.4, k.hi ? 8 : 4, y0 + 0.25, 3.3, 0.25, 'doric', { c: stone });
    k.box('marble', x - s * 1.5, y0 + 3.55, zc, 0.6, 0.45, len, { c: stone });
    shed(k, 'tiles', x, y0 + 4.0, zc, len, 3.6, 0.8, { ry: -s * Math.PI / 2, c: ROOF, over: 0.25 });
    if (k.hi) for (let i = 0; i < 3; i++) k.box('marble', x + s * 1.0, y0 + 0.25, z0 + 2 + i * 4, 0.5, 0.45, 1.8, { c: P.warm }); // benches
  }
  // the grove: olives, a pool, the founder in bronze, an exedra for disputation, a dial
  for (const [tx, tz] of [[-5.5, 0.5], [5.5, 0.2], [-4.6, 6.2], [5.0, 6.6]]) smallTree(k, tx, y0, tz, 3.4, { c: P.olive });
  k.box('marble', 0, y0, 4.6, 5.2, 0.28, 2.4, { c: stone }); k.box('water', 0, y0 + 0.24, 4.6, 4.8, 0.02, 2.0, {});
  const py = plinth(k, 'marble', 0, y0, 0.6, 1.1, 1.3, 1.1, { c: stone }); figure(k, 'bronze', 0, py, 0.6, 2.3, { pose: 'orator', cloak: 'bronze' });
  k.torus('marble', 5.2, y0, 3.2, 2.3, 0, k.seg(10, 5), 4, { sq: [0.6, 0.5], a0: Math.PI * 0.55, a1: Math.PI * 1.45, caps: true, c: stone });
  k.cyl('marble', -5.2, y0, 3.4, 0.5, 0.42, 1.0, 8, { c: stone }); k.box('bronze', -5.2, y0 + 1.0, 3.4, 0.7, 0.03, 0.7, {}); k.extrude('bronze', [-5.45, y0 + 1.03, -4.95, y0 + 1.03, -4.95, y0 + 1.4], 3.38, 3.42, {});
  // gate piers on the street
  for (const s of [-1, 1]) { k.box('marble', s * 2.0, y0, hd - 0.5, 0.9, 3.4, 0.9, { c: stone }); brazier(k, s * 2.0, y0 + 3.4, hd - 0.5, 0.3, 0.5); }
  stairs(k, 'marble', 0, 0, hd + 0.3, 3.4, 0.6, y0, 2, 0, { c: stone });
}

export function marble_quarry(k, d) {
  const w = d.w, dd = d.d;
  pad(k, 'marble', w, dd, 3, 0.05, { c: P.cool });
  // the working face: clean sawn benches, dazzling where fresh
  for (let l = 0; l < 3; l++) {
    const zc = -dd / 2 + 1.7 + l * 2.7, top = 4.6 - l * 1.5; let x = -w / 2;
    while (x < w / 2 - 0.4) { const bw = Math.min(w / 2 - x, k.rr(2.6, 4.6)); k.box('marble', x + bw / 2, 0, zc, bw, top + k.rr(-0.1, 0.1), 3.0, { c: mix(0xffffff, P.cool, k.r() * 0.5), cTop: P.warm }); x += bw; }
  }
  k.rock('rough', -w / 2 + 1.3, 0, -dd / 2 + 1.6, 3, 5.6, 3.6, { n: 3.2, amp: 0.15, seg: k.seg(4, 2), c: P.damp, cTop: P.lichen });
  k.rock('rough', w / 2 - 1.2, 0, -dd / 2 + 1.4, 2.8, 5.0, 3.2, { n: 3, amp: 0.15, seg: k.seg(4, 2), c: P.damp, cTop: P.lichen });
  // a block on its sledge, on rollers, on the slipway
  k.slab('planks', [-1.6, 0.06, 1.2], [1.6, 0.06, 1.2], [1.6, 0.06, 6.6], [-1.6, 0.06, 6.6], 0.08, { c: P.woodGrey });
  for (let i = 0; i < (k.hi ? 5 : 2); i++) k.limb('wood', [-1.5, 0.22, 2.0 + i * 1.0], [1.5, 0.22, 2.0 + i * 1.0], 0.14, 0.14, 6, { c: P.woodPale, capT: true, capB: true });
  for (const s of [-1, 1]) k.beam('wood', s * 0.9, 0.48, 1.7, s * 0.9, 0.48, 6.0, 0.22, 0.22, { c: P.woodDark });
  k.box('marble', 0, 0.6, 3.8, 2.3, 1.5, 3.2, { c: 0xffffff, bot: true });
  if (k.hi) for (const s of [-1, 1]) k.beam('linen', s * 0.7, 0.9, 5.4, s * 1.0, 0.3, 6.9, 0.05, 0.05, { c: 0x8a7a5a });
  // sheer-legs with block and tackle over a half-cut block
  const cx = -4.6, cz = 1.8;
  k.limb('wood', [cx - 1.7, 0, cz + 1.2], [cx, 5.6, cz], 0.12, 0.08, 6, { c: P.woodDark }); k.limb('wood', [cx + 1.7, 0, cz + 1.2], [cx, 5.6, cz], 0.12, 0.08, 6, { c: P.woodDark }); k.limb('wood', [cx, 0, cz - 2.4], [cx, 5.6, cz], 0.1, 0.07, 6, { c: P.woodDark });
  k.beam('linen', cx, 5.5, cz + 0.1, cx, 2.3, cz + 0.1, 0.05, 0.05, { c: 0x8a7a5a }); k.box('marble', cx, 1.1, cz + 0.1, 1.5, 1.2, 1.3, { c: 0xffffff, bot: true, ry: 0.2 });
  // finished drums and blocks, chips underfoot
  blockStack(k, 'marble', 4.6, 0.05, 3.4, 6, 1.0, { c: 0xffffff });
  for (let i = 0; i < 3; i++) k.cyl('marble', 4.2 + i * 0.2, 0.05 + i * 0.72, 5.6, 0.62, 0.62, 0.7, k.seg(12, 6), { c: 0xffffff, flat: true });
  rubble(k, 'marble', 0, 3, 6.5, 22, { s: [0.12, 0.4], c: 0xffffff });
  if (k.hi) { k.cyl('planks', -6.4, 0.05, 5.0, 0.45, 0.4, 0.9, 8, { c: P.woodDark }); k.cyl('water', -6.4, 0.9, 5.0, 0.38, 0.38, 0.02, 8, {}); logPile(k, 6.6, 0.05, 0.6, 2.4, 3, 0.1, { r: 0.12 }); }
}

export function stoa(k, d, v) {
  const W = 32.4, stone = P.pale, y0 = stepped(k, 'marble', 0, 0, 0, W, 6.6, 2, 0.3, 0.4, { c: stone, found: 2 });
  const hw = W / 2, ch = 4.4, zb = -2.7;
  // back wall of shops, end walls
  k.box('marble', 0, y0, zb, W, ch + 0.4, 0.9, { c: stone });
  for (const s of [-1, 1]) k.box('marble', s * (hw - 0.4), y0, -0.6, 0.8, ch + 0.4, 3.6, { c: stone });
  const nd = k.hi ? 9 : 5;
  for (let i = 0; i < nd; i++) door(k, -hw + (W * (i + 0.5)) / nd, y0, zb + 0.46, 0, 1.5, 2.6, { frame: 'marble', leaf: i % 3 ? 'planks' : false, cLeaf: [P.egypt, P.madder, P.verd][i % 3], lit: 0.45 });
  // outer Doric colonnade; in the two-aisled variant an inner Ionic row carries the ridge
  colonnade(k, 'marble', -hw + 0.7, 2.6, hw - 0.7, 2.6, k.hi ? 15 : 8, y0, ch, 0.36, 'doric', { c: stone });
  if (v) colonnade(k, 'marble', -hw + 2.9, 0, hw - 2.9, 0, k.hi ? 7 : 4, y0, ch + 0.9, 0.3, 'ionic', { c: stone });
  const ey = entab(k, 'marble', 0, y0 + ch, -0.05, W, 6.4, 1.0, { c: stone, cFrieze: v ? P.madder : P.egypt, cTri: P.pale, tri: 1.1 });
  hip(k, 'tiles', 0, ey, -0.05, W + 0.2, 6.6, 1.5, { c: ROOF, over: 0.3 });
  // what a stoa is for: shade, trade, talk
  if (k.hi) {
    for (let i = 0; i < 4; i++) k.box('marble', -hw + 4 + i * 8.2, y0, 1.2, 2.0, 0.45, 0.5, { c: P.warm });
    amphorae(k, -9, y0, -1.6, 3, 0.5); for (let i = 0; i < 3; i++) crate(k, 6 + i * 0.8, y0, -1.7, 0.65); basket(k, 12.5, y0, -1.6, 1, { fill: 0xc94a3a, fillMat: 'linen' });
    for (let i = 0; i < 5; i++) { k.push(-hw + 3.5 + i * 6.4, y0 + ch - 0.9, zb + 0.5, 0, Math.PI / 2); k.lathe('bronze', 0, 0, 0, [0.42, 0, 0.36, 0.05, 0, 0.1], 8, { smooth: true }); k.pop(); }
  }
  for (const s of [-1, 1]) brazier(k, s * (hw - 0.5), y0, 3.0, 0.3, 1.2);
}

export function shipyard(k, d) {
  // placed like the harbour: deck 0.7 m above the sea, slips running down into open water (+Z)
  const D = 7, n = 3, bw = 9.0, x0 = -15.5, stone = mix(P.cool, P.warm, 0.5), zb = -10, zf = 7;
  k.box('cyclo', -1.5, -D, -5.5, 30, D + 0.1, 10.6, { c: stone, cTop: P.warm });
  // three ship-sheds: stone piers under long tiled roofs, each over a timbered slip
  for (let i = 0; i < n; i++) {
    const cx = x0 + bw * (i + 0.5);
    k.slab('planks', [cx - bw / 2 + 0.6, -2.4, 10.6], [cx + bw / 2 - 0.6, -2.4, 10.6], [cx + bw / 2 - 0.6, 0.15, -0.4], [cx - bw / 2 + 0.6, 0.15, -0.4], 0.25, { c: P.woodGrey });
    k.box('cyclo', cx, -D, 4.4, bw - 1.2, D - 1.6, 9.4, { c: P.damp });
    if (k.hi) for (let j = 0; j < 6; j++) k.beam('wood', cx - bw / 2 + 0.7, -2.05 + j * 0.42, 9.2 - j * 1.72, cx + bw / 2 - 0.7, -2.05 + j * 0.42, 9.2 - j * 1.72, 0.2, 0.16, { c: P.woodDark });
    gable(k, 'tiles', cx, 5.6, (zb + zf) / 2, bw, zf - zb, 1.9, { c: ROOF, over: 0.05, overG: 0.5, cBot: 0x6a5648 });
    k.extrude('ashlar', [cx - bw / 2, 5.6, cx + bw / 2, 5.6, cx, 7.5], zb - 0.3, zb + 0.3, { c: P.pale });
    k.box('ashlar', cx, 0.1, zb, bw, 5.5, 0.6, { c: P.pale });
  }
  for (let i = 0; i <= n; i++) {
    const px = x0 + bw * i;
    for (let j = 0; j < (k.hi ? 5 : 3); j++) { const z = zb + 0.6 + ((zf - zb - 1.2) * j) / (k.hi ? 4 : 2); k.box('ashlar', px, z > -0.4 ? -D : 0.1, z, 0.85, 5.5 + (z > -0.4 ? D + 0.1 : 0), 0.85, { c: P.pale }); }
    k.beam('wood', px, 5.45, zb, px, 5.45, zf + 0.3, 0.5, 0.35, { c: P.woodDark });
  }
  // a trireme in frame on the middle slip, a finished hull on the first
  k.push(x0 + bw * 1.5, 0.75, -3.0, 0, -0.14);
  hull(k, 17, 3.6, 1.3, 0.9, { c: P.woodPale, cIn: 0xf0d8b0, rise: 1.5, full: 0.46, n: k.seg(10, 6) });
  if (k.hi) for (let i = 0; i < 7; i++) k.torus('wood', 0, 1.35, -6 + i * 2, 1.5 * Math.sin(Math.PI * (0.18 + i * 0.107)), 0, 6, 4, { sq: [0.14, 0.12], c: P.woodDark });
  for (const s of [-1, 1]) for (const z of [-5, 0, 5]) k.limb('wood', [s * 2.6, -1.0, z], [s * 1.2, 0.6, z], 0.08, 0.07, 5, { c: P.woodDark });
  k.pop();
  k.push(x0 + bw * 0.5, 0.75, -3.4, 0, -0.14); hull(k, 16, 3.5, 1.3, 0.9, { c: mix(P.woodDark, P.black, 0.4), cRail: P.cinnabar, rise: 1.6, full: 0.46, n: k.seg(10, 6) }); k.box('planks', 0, 1.35, 0, 2.4, 0.08, 11, { c: P.woodPale, bot: true }); k.pop();
  // the rigging loft and stores at the east end, the pitch cauldron, timber and cordage
  const wx = 14.2, wz = -6.4;
  k.box('ashlar', wx, 0.1, wz, 5.2, 4.2, 7.6, { c: P.pale, noTop: true }); gableEnds(k, 'ashlar', wx, 4.3, wz, 5.2, 7.6, 1.5, { c: P.pale }); gable(k, 'tiles', wx, 4.3, wz, 5.2, 7.6, 1.5, { c: ROOF, over: 0.35 });
  door(k, wx, 0.1, wz + 3.81, 0, 2.2, 3.0, { c: P.woodDark, arch: true, leaf: false, lit: 0.4 }); winRow(k, wx - 2.61, 2.2, wz, -Math.PI / 2, -3, 3, 3, 0.6, 0.9, {});
  k.box('paved', wx, -D, 1.6, 5.6, D + 0.1, 8.4, { c: stone });
  k.lathe('iron', wx - 0.6, 0.45, 0.8, [0.2, 0, 0.6, 0.25, 0.68, 0.6, 0.6, 0.62, 0, 0.5], 8, { c: 0x3a3a3c, smooth: true }); k.rock('fire', wx - 0.6, 0.02, 0.8, 0.9, 0.42, 0.9, { seg: 2, c: P.ember, amp: 0.2 });
  logPile(k, wx + 0.4, 0.1, 3.6, 4.6, 5, 0.05, { r: 0.2 });
  if (k.hi) {
    for (let l = 0; l < 4; l++) k.box('planks', wx - 0.4, 0.15 + l * 0.16, -1.4, 3.6, 0.1, 1.2, { c: mix(P.woodPale, 0xe8d0a8, k.r()) });
    for (const [rx, rz] of [[wx + 1.6, 0.6], [wx + 1.9, 1.5]]) { k.push(rx, 0.3, rz, 0, 0); k.torus('linen', 0, 0, 0, 0.45, 0.12, 8, 5, { c: 0x9a8a68 }); k.pop(); }
    amphorae(k, wx - 2.0, 0.12, 4.6, 3, 0.4);
  }
  banner(k, wx + 2.2, 0.1, 5.2, 6, P.indigo);
}

export function statue(k, d, v) {
  const y1 = stepped(k, 'marble', 0, 0, 0, 2.6, 2.6, 2, 0.18, 0.3, { c: P.pale, found: 1.2 });
  const top = plinth(k, 'marble', 0, y1, 0, 1.9, 2.0, 1.9, { c: P.pale });
  if (k.hi) k.box('bronze', 0, y1 + 0.75, 0.97, 1.2, 0.6, 0.04, { c: 0xe0c0a0 }); // dedication plaque
  const pose = ['spear', 'orator', 'archer'][v % 3];
  figure(k, 'bronze', 0, top, 0, 4.0, { pose, cloak: v === 2 ? false : 'patina', attr: v === 0 ? 'gold' : 'bronze', shield: 'gold' });
  if (k.hi && v === 1) { k.lathe('bronze', 0.55, top, 0.35, [0.14, 0, 0.1, 0.5, 0.2, 0.62, 0, 0.66], 6, {}); }
}
