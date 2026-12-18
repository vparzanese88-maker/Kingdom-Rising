// STRUCTURES · dwellings of every age, after the houses of the Aegean: daub-and-thatch huts (Stone), apsidal, oval and
// flat-roofed mudbrick houses on fieldstone footings (Bronze), single-storey courtyard houses with a pastas portico under
// low tile roofs (Iron), stuccoed peristyle houses with painted trim (Marble) and two-storey Hellenistic mansions in
// marble and gilding (Wonders). Each builder: (k: Kit, d: building def {w,d,h}, v: variant). Ground at y = 0, street
// door toward +Z.
//
// Colour: rendered walls ('plaster', 'mud') and roofs ('tiles', 'thatch') are authored near white, because every house
// instance takes its own lime / ochre / clay wash and its own batch of tiles (see buildings.js); the vertex colours here
// only carry what is painted (dados, trim, doors) and what is weathered (socles, soot, wet feet).
import {
  P, mix, shade, column, stairs, gable, gableEnds, hip, door, win, amphorae, amphora, basket, logPile, sack, fence, drystone,
  bush, cypress, smallTree, awning, stoneRing, rubble,
} from '../archkit.js';
import { hideShelter, oldRoundhouse } from './early.js';

const TAU = Math.PI * 2;
const SOCLE = 0x9a8f82;   // fieldstone footing: darker than the wall above
const SOCLE_D = 0x857a6e; // its damp foot
const WHITE = 0xffffff;
const TRIM = [P.madder, P.egypt, P.ochre, P.verd, P.black, P.cinnabar];

// ── building blocks ─────────────────────────────────────────────────────────────────────────────
/** A footing of stone under a w × d wall, sunk well into the ground and standing a little proud of the wall face. */
function socle(k, mat, x, z, w, d, top, o = {}) {
  k.box(mat, x, -1.3, z, w + 0.16, 1.3 + top, d + 0.16, { c: o.c ?? SOCLE, cTop: o.cTop ?? shade(SOCLE, 1.08) });
}
/**
 * Mono-pitch roof over a W × D (world) rectangle with its HIGH side toward dir ('n' −Z, 's' +Z, 'w' −X, 'e' +X), and the
 * two triangular wall ends under it. Returns nothing.
 */
function pent(k, rm, wm, x, y, z, W, D, rise, dir, o = {}) {
  const ry = dir === 'n' ? 0 : dir === 's' ? Math.PI : dir === 'w' ? Math.PI / 2 : -Math.PI / 2;
  const w = dir === 'n' || dir === 's' ? W : D, d = dir === 'n' || dir === 's' ? D : W;
  k.push(x, 0, z, ry);
  const ov = o.over ?? 0.3, sl = rise / d, hw = w / 2 + (o.overS ?? 0.22), z0 = -d / 2 - ov, z1 = d / 2 + (o.overL ?? ov);
  k.slab(rm, [-hw, y - (z1 - d / 2) * sl, z1], [hw, y - (z1 - d / 2) * sl, z1], [hw, y + rise + ov * sl, z0], [-hw, y + rise + ov * sl, z0], o.th ?? 0.14, { c: o.rc ?? WHITE, cBot: 0x7a6656 });
  if (o.ends !== false) for (const s of [-1, 1]) k.tri(wm, [s * w / 2, y, -d / 2], [s * w / 2, y, d / 2], [s * w / 2, y + rise, -d / 2], { c: o.c ?? WHITE, ds: true });
  if (o.ante && k.hi) { k.push(0, 0, z1); antefixRow(k, o.ante, -w / 2, w / 2, y - (z1 - d / 2) * sl, o.anteC); k.pop(); }
  k.pop();
}
/** Roof of a range. kind: 'gx' / 'gz' gable with the ridge along X / Z, 'n' 's' 'e' 'w' mono-pitch high toward that side, 'hip', 'flat'. */
function roofOn(k, kind, x, y, z, w, d, o = {}) {
  const rm = o.roofMat || 'tiles', wm = o.wall || 'mud', rc = o.rc ?? WHITE, th = rm === 'thatch' ? 0.34 : 0.14;
  if (kind === 'gx' || kind === 'gz') {
    const rot = kind === 'gx', span = rot ? d : w, rise = o.rise ?? span * (rm === 'thatch' ? 0.42 : 0.17);
    gableEnds(k, wm, x, y, z, w, d, rise, { rot, c: o.c ?? WHITE, th: 0.22 });
    gable(k, rm, x, y, z, w, d, rise, { rot, c: rc, over: o.over ?? (rm === 'thatch' ? 0.5 : 0.38), overG: o.overG ?? 0.3, th, cBot: 0x7a6656 });
    if (o.ante && rot && k.hi) { // antefixes along both eaves, pediment acroteria
      const ov = o.over ?? 0.38, ye = y - ov * (rise / (d / 2));
      for (const s of [-1, 1]) { k.push(x, 0, z + s * (d / 2 + ov), s > 0 ? 0 : Math.PI); antefixRow(k, o.ante, -w / 2, w / 2, ye, o.anteC); k.pop(); }
    }
    if (o.acro && k.hi) for (const s of [-1, 1]) {
      const ax = rot ? x + s * (w / 2 + 0.1) : x, az = rot ? z : z + s * (d / 2 + 0.1);
      k.lathe(o.acro, ax, y + rise - 0.05, az, [0.12, 0, 0.26, 0.24, 0.16, 0.5, 0, 0.78], 6, { flat: true, c: o.acroC });
    }
    return y + rise;
  }
  if (kind === 'n' || kind === 's' || kind === 'e' || kind === 'w') {
    const span = kind === 'n' || kind === 's' ? d : w, rise = o.rise ?? span * 0.2;
    pent(k, rm, wm, x, y, z, w, d, rise, kind, { rc, th, c: o.c, over: o.over, overL: o.overL, ante: o.ante, anteC: o.anteC, ends: o.ends });
    return y + rise;
  }
  if (kind === 'hip') { const rise = o.rise ?? Math.min(w, d) * 0.22; hip(k, rm, x, y, z, w, d, rise, { c: rc, over: o.over ?? 0.4, th, cBot: 0x7a6656 }); return y + rise; }
  // flat: a beaten-earth roof on poles, its parapet daubed with the wall, the pole ends showing under it
  k.box(wm, x, y, z, w + 0.12, 0.32, d + 0.12, { c: o.c ?? WHITE });
  k.box('soil', x, y + 0.1, z, w - 0.3, 0.24, d - 0.3, { c: 0x8a7a64 });
  if (k.hi) {
    const n = Math.max(2, Math.round(w / 0.7));
    for (let i = 0; i < n; i++) { const vx = x - w / 2 + (w * (i + 0.5)) / n; k.limb('wood', [vx, y - 0.16, z + d / 2 - 0.2], [vx, y - 0.16, z + d / 2 + 0.38], 0.07, 0.065, 5, { c: P.woodDark }); }
  }
  return y + 0.32;
}
/** A row of small antefixes along local x0..x1 at height y on the plane z = 0 (inside a pushed frame facing +Z). */
function antefixRow(k, mat, x0, x1, y, c) {
  const n = Math.max(2, Math.round((x1 - x0) / 0.8));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    k.extrude(mat, [x - 0.1, y, x + 0.1, y, x + 0.07, y + 0.18, x, y + 0.25, x - 0.07, y + 0.18], -0.03, 0.03, { c: c ?? WHITE });
  }
}
/**
 * One range of rooms: a stone socle, a rendered wall and a roof. o: {x, z, w, d, h (eaves above ground), y0 (floor),
 * wall, socle, sh (socle height), roof (see roofOn), c (wall vertex tint), ...roofOn options}. Returns the roof top.
 */
function range(k, o) {
  const x = o.x ?? 0, z = o.z ?? 0, y0 = o.y0 ?? 0.1, sh = o.sh ?? 0.55, wall = o.wall || 'mud';
  socle(k, o.socle || 'rough', x, z, o.w, o.d, y0 + sh, { c: o.cS });
  k.box(wall, x, y0 + sh, z, o.w, o.h - y0 - sh, o.d, { c: o.c ?? WHITE, noTop: o.roof !== 'flat' });
  if (o.dado && k.hi) { // painted dado band on the outer faces, just above the socle
    const dh = o.dadoH ?? 0.85, e = 0.03;
    for (const s of [-1, 1]) {
      k.box(wall, x, y0 + sh, z + s * (o.d / 2 + e / 2), o.w + 2 * e, dh, e, { c: o.dado, noTop: true });
      k.box(wall, x + s * (o.w / 2 + e / 2), y0 + sh, z, e, dh, o.d, { c: o.dado, noTop: true });
    }
  }
  if (o.band && k.hi) { // painted frieze band under the eaves
    const bh = 0.32, e = 0.035;
    for (const s of [-1, 1]) {
      k.box(wall, x, o.h - bh, z + s * (o.d / 2 + e / 2), o.w + 2 * e, bh, e, { c: o.band, noTop: true });
      k.box(wall, x + s * (o.w / 2 + e / 2), o.h - bh, z, e, bh, o.d, { c: o.band, noTop: true });
    }
  }
  return roofOn(k, o.roof || 'gx', x, o.h, z, o.w, o.d, { ...o, wall });
}
/** A court wall from (x0,z0) to (x1,z1) on a stone footing, capped with tiles or a rounded daub coping. */
function courtWall(k, mat, x0, z0, x1, z1, h, o = {}) {
  const len = Math.hypot(x1 - x0, z1 - z0); if (len < 0.25) return;
  const ry = Math.atan2(x1 - x0, z1 - z0), th = o.th ?? 0.42, sh = o.sh ?? 0.5, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  k.box(o.socle || 'rough', mx, -1.2, mz, th + 0.12, 1.2 + sh, len + 0.06, { ry, c: SOCLE, cTop: shade(SOCLE, 1.08) });
  k.box(mat, mx, sh, mz, th, h - sh, len, { ry, c: o.c ?? WHITE, noTop: !!o.cap });
  if (o.cap === 'tiles') k.box('tiles', mx, h, mz, th + 0.2, 0.12, len + 0.12, { ry, c: WHITE, t: [0.45, 1] });
  else if (o.cap) k.box(mat, mx, h, mz, th + 0.06, 0.1, len + 0.02, { ry, c: o.c ?? WHITE, t: [0.55, 1] });
}
/** A run of court wall with one gate in it: from (x0,z) to (x1,z) along X, gate centred at gx, gw wide. */
function gateWall(k, mat, x0, x1, z, h, gx, gw, o = {}) {
  courtWall(k, mat, x0, z, gx - gw / 2, z, h, o);
  courtWall(k, mat, gx + gw / 2, z, x1, z, h, o);
  for (const s of [-1, 1]) socle(k, o.socle || 'rough', gx + s * (gw / 2 + 0.22), z, 0.44, 0.56, h + 0.35, { c: o.cPost ?? SOCLE });
  k.box('wood', gx, h + 0.1, z, gw + 0.9, 0.2, 0.5, { c: P.woodDark });
  if (o.roof !== false) gable(k, 'tiles', gx, h + 0.3, z, gw + 1.2, 1.0, 0.32, { rot: true, c: WHITE, over: 0.12, overG: 0.1, th: 0.1 });
  door(k, gx, 0, z + 0.05, 0, gw - 0.1, Math.min(h, 2.1), { frame: 'wood', c: P.woodDark, leaf: o.open ? false : 'planks', cLeaf: o.leaf ?? P.woodGrey, lit: 0.1 });
}
/** A small, high window with a timber lintel. */
function slit(k, x, y, z, ry, w = 0.42, h = 0.5, o = {}) { win(k, x, y, z, ry, w, h, { bars: o.bars ?? true, frame: o.frame || 'wood', c: o.c ?? P.woodDark, lit: o.lit, shut: o.shut, cShut: o.cShut }); }
/** Earthen or paved court floor that also closes the ground under the house on a slope. */
function floorPad(k, mat, w, d, top = 0.06, c = 0x9a8a72) { k.box(mat, 0, -1.6, 0, w, 1.6 + top, d, { c }); }
/** A timber pastas: posts carrying a lean-to over the front of a range (posts along X at z, roof back to zb). */
function pastas(k, x0, x1, z, zb, h, n, o = {}) {
  const st = o.stone;
  for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / (n - 1);
    if (st) column(k, o.colMat || 'ashlar', x, 0.12, z, h - 0.12, 0.16, o.order || 'doric', { c: o.cCol ?? WHITE });
    else { k.box('rough', x, -0.2, z, 0.42, 0.42, 0.42, { c: SOCLE }); column(k, 'wood', x, 0.22, z, h - 0.22, 0.1, 'post', { c: P.woodDark }); }
  }
  k.beam('wood', x0 - 0.25, h, z, x1 + 0.25, h, z, 0.18, 0.2, { c: P.woodDark });
  const d = Math.abs(zb - z), mz = (z + zb) / 2;
  pent(k, 'tiles', o.wall || 'mud', (x0 + x1) / 2, h + 0.1, mz, x1 - x0 + 0.5, d, o.rise ?? 0.42, z > zb ? 'n' : 's', { ends: false, over: 0.35, ante: o.ante, anteC: o.anteC });
  k.box(o.floor || 'rough', (x0 + x1) / 2, 0, mz, x1 - x0 + 0.4, 0.13, d + 0.2, { c: o.cFloor ?? 0xb8aa96 });
}
/** Life in the court: jars, a hearth stone, a basket, a tethered pen or a tree. */
function yardLife(k, x, z, r, kind) {
  if (!k.hi) return;
  if (kind === 0) { amphorae(k, x, 0.06, z, 3, 0.35); basket(k, x + 0.9, 0.06, z + 0.4, 0.8, { fill: k.pick([0xb0453a, P.olive, 0xd0a040]), fillMat: 'linen' }); }
  else if (kind === 1) { smallTree(k, x, 0.06, z, 2.6 + r * 0.2, { c: P.olive }); k.box('rough', x + 0.9, 0.06, z + 0.2, 0.9, 0.42, 0.42, { c: SOCLE }); }
  else if (kind === 2) { k.rock('megalith', x, -0.05, z, 0.7, 0.32, 0.7, { n: 2.6, seg: 2 }); logPile(k, x - 0.9, 0.06, z - 0.3, 0.9, 3, 0.4, { r: 0.08 }); sack(k, x + 0.7, 0.06, z + 0.5, 0.5); }
  else { // vine pergola on four posts
    for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.cyl('wood', x + px * r * 0.5, 0.06, z + pz * r * 0.4, 0.06, 0.05, 2.3, 5, { c: P.woodDark });
    for (let i = 0; i < 4; i++) k.beam('wood', x - r * 0.6, 2.36, z - r * 0.45 + (i * r * 0.9) / 3, x + r * 0.6, 2.36, z - r * 0.45 + (i * r * 0.9) / 3, 0.06, 0.06, { c: P.woodDark });
    k.rock('leaf', x, 2.3, z, r * 1.3, 0.4, r, { n: 3, amp: 0.3, seg: 3, c: mix(P.green, P.olive, 0.4) });
  }
}

// ── I · Stone: wattle-and-daub huts under thatch (and the older hide shelters) ───────────────────
export function shelter(k, d, v) {
  if (v === 2) return hideShelter(k, d, 0);
  if (v === 3) return hideShelter(k, d, 3);
  const oval = v === 1, pit = v === 4, seg = k.seg(15, 8);
  const r = k.rr(1.75, 1.95), sx = oval ? 1.24 : 1, wh = pit ? 0.6 : k.rr(1.15, 1.35), rh = pit ? k.rr(2.0, 2.3) : k.rr(1.65, 1.95), y0 = 0.18;
  // fieldstone footing ring, its top a step proud of the daub
  k.lathe('rough', 0, -0.9, 0, [r + 0.2, 0, r + 0.16, 0.9 + y0, 0, 0.9 + y0], seg, { sx, wob: 0.04, c: SOCLE });
  if (k.hi) stoneRing(k, 'rough', 0, y0, 0, r + 0.12, 13, 0.3);
  // daub over wattle; where the daub has fallen the weave shows
  k.lathe('mud', 0, y0, 0, [r, 0, r * 0.97, wh], seg, { sx, wob: 0.035, c: WHITE });
  if (k.hi) for (let i = 0; i < 3; i++) { const a = k.rr(0.9, 5.4); k.lathe('wattle', 0, y0 + k.rr(0.15, 0.4), 0, [r * 1.01, 0, r * 0.99, wh * k.rr(0.35, 0.6)], 2, { sx, a0: a, a1: a + k.rr(0.25, 0.5), c: mix(P.reed, P.woodDark, 0.3) }); }
  // thatch: thick bell with a ragged eave and a smoke hole crown
  const ty = y0 + wh - 0.08, R = r + (pit ? 0.75 : 0.55);
  k.lathe('thatch', 0, ty, 0, [r * 0.9, 0.14, R, -0.24, R + 0.03, -0.06, r * 0.66, rh * 0.45, r * 0.22, rh * 0.87, 0.08, rh * 0.98, 0, rh], k.seg(15, 8), { sx, smooth: true, wob: 0.06, c: WHITE, cFn: (j) => (j < 2 ? 0x9a8a68 : j > 4 ? 0xbcae8a : WHITE) });
  k.cyl('thatch', 0, ty + rh - 0.2, 0, 0.26, 0.1, 0.26, 6, { c: 0x5a4a3a });
  // doorway: low, with a hood of thatch pulled forward over it
  const dz = r * 0.96, dh = pit ? 1.15 : Math.min(1.45, wh + 0.2), dy = pit ? -0.25 : y0;
  door(k, 0, dy, dz + 0.03, 0, 0.78, dh, { frame: 'wood', c: P.woodDark, leaf: v === 0 ? 'hide' : false, cLeaf: P.hideA, lit: 0.12 });
  k.slab('thatch', [-0.75, dy + dh + 0.12, dz + 0.75], [0.75, dy + dh + 0.12, dz + 0.75], [0.7, ty + 0.55, dz - 0.2], [-0.7, ty + 0.55, dz - 0.2], 0.2, { c: 0xc8b890, cBot: 0x6a5a44 });
  for (const s of [-1, 1]) k.limb('wood', [s * 0.62, 0, dz + 0.68], [s * 0.6, dy + dh + 0.12, dz + 0.68], 0.045, 0.04, 5, { c: P.woodDark });
  if (pit) k.box('rough', 0, -0.4, dz + 0.5, 1.1, 0.46, 0.9, { c: SOCLE });
  if (k.hi) { // a hurdle pen, firewood, a quern
    const s = k.pick([-1, 1]);
    fence(k, s * 1.4, 1.6, s * 2.4, 0.3, 0.9, { wattle: true });
    fence(k, s * 2.4, 0.3, s * 2.3, -1.4, 0.9, { wattle: true });
    logPile(k, -s * 1.9, 0, -1.0, 0.8, 3, 1.2, { r: 0.07 });
    k.rock('megalith', -s * 1.5, -0.05, 1.7, 0.6, 0.28, 0.6, { n: 2.6, seg: 2 });
    if (k.chance(0.5)) basket(k, -s * 0.9, 0, 2.15, 0.7, { fill: 0x8a3a4a, fillMat: 'linen' });
  }
}

// ── II · Bronze: apsidal, oval and flat-roofed houses of mudbrick on fieldstone ──────────────────
export function roundhouse(k, d, v) {
  if (v === 4) return oldRoundhouse(k, d, 0);
  const seg = k.seg(14, 7), wallMat = v === 3 ? 'plaster' : 'mud';
  if (v === 0 || v === 5) { // apsidal (0) or oval (5) house under thatch, a porch in front, a rubble-walled yard
    const W = v === 0 ? 4.0 : 4.6, zf = v === 0 ? 1.7 : 0.2, za = -0.4, R = W / 2, wh = 2.0, y0 = 0.12, sh = 0.55, rise = 2.1;
    if (v === 0) { // straight part with a gable front; the apse closes the back
      socle(k, 'rough', 0, (zf + za) / 2, W, zf - za, y0 + sh);
      k.box(wallMat, 0, y0 + sh, (zf + za) / 2, W, wh - y0 - sh, zf - za, { c: WHITE, noTop: true });
      k.lathe('rough', 0, -1.2, za, [R + 0.08, 0, R + 0.08, 1.2 + y0 + sh, 0, 1.2 + y0 + sh], seg, { a0: Math.PI / 2, a1: Math.PI * 1.5, c: SOCLE });
      k.lathe(wallMat, 0, y0 + sh, za, [R, 0, R, wh - y0 - sh], seg, { a0: Math.PI / 2, a1: Math.PI * 1.5, c: WHITE });
      // porch: the side walls run on as antae, two posts between them
      const zp = zf + 1.2;
      for (const s of [-1, 1]) { socle(k, 'rough', s * (R - 0.2), (zf + zp) / 2, 0.4, zp - zf, y0 + sh); k.box(wallMat, s * (R - 0.2), y0 + sh, (zf + zp) / 2, 0.4, wh - y0 - sh, zp - zf, { c: WHITE }); }
      for (const s of [-1, 1]) column(k, 'wood', s * 0.7, y0, zp - 0.15, wh - y0, 0.11, 'post', { c: P.woodDark });
      gableEnds(k, wallMat, 0, wh, (za + zp) / 2, W, zp - za, rise, { c: WHITE, th: 0.2 });
      gable(k, 'thatch', 0, wh, (za + zp) / 2 + 0.05, W, zp - za + 0.1, rise, { c: WHITE, over: 0.55, overG: 0.45, th: 0.34, cBot: 0x6a5a44 });
      k.lathe('thatch', 0, wh, za, [R + 0.55, -0.55 * (rise / R), R + 0.6, -0.3, R * 0.5, rise * 0.55, 0, rise + 0.08], seg, { a0: Math.PI / 2, a1: Math.PI * 1.5, smooth: true, c: WHITE, wob: 0.04, ends: [0, 0] });
      door(k, 0, y0, zf + 0.02, 0, 0.95, 1.7, { frame: 'wood', c: P.woodDark, leaf: 'planks', cLeaf: P.woodGrey });
      slit(k, R + 0.01, 1.35, za + 0.9, Math.PI / 2); slit(k, -R - 0.01, 1.35, za + 0.9, -Math.PI / 2);
      k.box('rough', 0, 0, zp - 0.4, W - 0.2, y0 + 0.05, 1.3, { c: 0xb0a490 });
    } else { // oval house: one long ellipse under a hipped thatch dome
      const sz = 1.45, r = 2.1;
      k.lathe('rough', 0, -1.2, -0.3, [r + 0.1, 0, r + 0.08, 1.2 + y0 + sh, 0, 1.2 + y0 + sh], seg, { sz, c: SOCLE });
      k.lathe(wallMat, 0, y0 + sh, -0.3, [r, 0, r * 0.98, wh - y0 - sh], seg, { sz, c: WHITE, wob: 0.02 });
      k.lathe('thatch', 0, wh - 0.06, -0.3, [r * 0.9, 0.12, r + 0.6, -0.3, r + 0.62, -0.1, r * 0.72, rise * 0.5, r * 0.25, rise * 0.92, 0, rise + 0.1], seg, { sz, smooth: true, c: WHITE, wob: 0.05 });
      door(k, 0, y0, -0.3 + r * sz - 0.02, 0, 0.95, 1.65, { frame: 'wood', c: P.woodDark, leaf: 'planks', cLeaf: P.woodGrey });
      k.slab('thatch', [-0.9, 2.0, 3.1], [0.9, 2.0, 3.1], [0.9, 2.5, 2.4], [-0.9, 2.5, 2.4], 0.16, { c: 0xc8b890 });
      for (const s of [-1, 1]) column(k, 'wood', s * 0.8, 0, 3.0, 2.02, 0.08, 'post', { c: P.woodDark });
    }
    // yard of drystone on one side, with a pen and a hearth
    const s = v === 0 ? 1 : -1;
    drystone(k, 'rough', s * (R + 0.2), -1.6, s * 3.3, -1.6, 1.0, 0.5);
    drystone(k, 'rough', s * 3.3, -1.6, s * 3.3, 2.9, 1.0, 0.5);
    drystone(k, 'rough', s * 3.3, 2.9, s * 1.6, 3.2, 1.0, 0.5);
    yardLife(k, s * 2.5, 0.6, 1, 2);
    if (k.hi) amphorae(k, -s * (R + 0.5), 0, 1.6, 2, 0.25);
    return;
  }
  if (v === 1 || v === 2) { // flat-roofed mudbrick house round a walled court (1), or two rooms in an L under flat roofs (2)
    const s = v === 1 ? 1 : -1;
    floorPad(k, 'soil', 6.6, 6.6, 0.06);
    const top = range(k, { x: -s * 0.4, z: -1.8, w: 5.6, d: 2.8, h: 2.7, roof: 'flat', wall: wallMat });
    range(k, { x: s * 2.05, z: 1.3, w: 2.4, d: 3.0, h: 2.45, roof: 'flat', wall: wallMat });
    door(k, -s * 0.9, 0.1, -0.39, 0, 0.9, 1.75, { frame: 'wood', c: P.woodDark, leaf: v === 1 ? 'planks' : false, cLeaf: P.woodGrey });
    door(k, s * 0.84, 0.1, 1.0, -s * Math.PI / 2, 0.85, 1.7, { frame: 'wood', c: P.woodDark, leaf: false });
    slit(k, -s * 2.6, 1.9, -3.21, Math.PI); slit(k, s * 3.26, 1.7, 1.6, s * Math.PI / 2);
    // court wall with a gate, a ladder to the roof, things drying up there
    gateWall(k, wallMat, -3.2, s > 0 ? 0.85 : -0.85, 3.15, 1.7, s > 0 ? -1.0 : 1.0, 1.1, { cap: true, roof: false });
    courtWall(k, wallMat, -s * 3.2, -0.4, -s * 3.2, 3.15, 1.7, { cap: true });
    if (k.hi) {
      k.limb('wood', [-s * 2.2, 0, -0.1], [-s * 2.2, top, -0.45], 0.05, 0.05, 4, { c: P.woodDark });
      k.limb('wood', [-s * 1.7, 0, -0.1], [-s * 1.7, top, -0.45], 0.05, 0.05, 4, { c: P.woodDark });
      for (let i = 1; i < 5; i++) k.beam('wood', -s * 2.2, (top * i) / 5, -0.1 - 0.07 * i, -s * 1.7, (top * i) / 5, -0.1 - 0.07 * i, 0.05, 0.05, { c: P.woodDark });
      // a reed shade on the roof
      for (const [px, pz] of [[0.6, -2.7], [2.0, -2.7], [0.6, -1.3], [2.0, -1.3]]) k.cyl('wood', -s * px, top, pz, 0.04, 0.04, 1.4, 4, { c: P.woodDark });
      k.slab('thatch', [-s * 0.4, top + 1.4, -1.1], [-s * 2.2, top + 1.4, -1.1], [-s * 2.2, top + 1.45, -2.9], [-s * 0.4, top + 1.45, -2.9], 0.08, { c: 0xc8b890 });
      amphorae(k, -s * 1.6, top, -1.9, 2, 0.3);
      yardLife(k, -s * 0.4, 1.6, 1, v === 1 ? 0 : 2);
    }
    return;
  }
  // v3 · the "house of tiles": a plastered range under a low tiled roof, a lean-to store and a tiled-coped court wall
  floorPad(k, 'soil', 6.8, 6.8, 0.06);
  range(k, { z: -1.6, w: 6.4, d: 3.2, h: 2.9, roof: 'gx', wall: 'plaster', rise: 0.75 });
  range(k, { x: -2.2, z: 1.5, w: 2.0, d: 2.8, h: 2.3, roof: 'w', wall: 'plaster', rise: 0.5 });
  door(k, 0.6, 0.1, 0.01, 0, 1.0, 1.95, { frame: 'wood', c: P.woodDark, leaf: 'planks', cLeaf: P.madder });
  slit(k, 2.2, 1.6, 0.01, 0, 0.5, 0.6, { shut: true, cShut: P.woodDark, bars: false });
  slit(k, -1.2, 1.9, -3.21, Math.PI); slit(k, 1.6, 1.9, -3.21, Math.PI);
  courtWall(k, 'plaster', 3.2, 0.0, 3.2, 3.2, 1.8, { cap: 'tiles' });
  gateWall(k, 'plaster', -1.2, 3.2, 3.2, 1.8, 1.4, 1.2, { cap: 'tiles' });
  yardLife(k, 1.6, 1.4, 1, 0);
}

// ── III · Iron: single-storey courtyard houses with a pastas, low tile roofs and a walled court ─────
export function stonehouse(k, d, v) {
  const s = v % 2 ? -1 : 1, X = 4.3, Z = 3.8;
  const wall = v === 0 || v === 3 || v === 4 ? 'mud' : 'plaster', rich = v === 1 || v === 2 || v === 5, u = v === 2 || v === 5;
  floorPad(k, 'soil', 2 * X + 0.2, 2 * Z + 0.2, 0.06, 0x9a8a72);
  const bd = 2.8, bz = -Z + bd / 2, bh = 3.1;
  // the main range across the back (north), its rooms opening south onto the court
  if (v === 3) { // half gabled, half flat-roofed with a ladder
    range(k, { x: -s * 1.6, z: bz, w: 5.4, d: bd, h: bh, roof: 'gx', wall, rise: 0.6 });
    range(k, { x: s * 2.75, z: bz, w: 3.1, d: bd, h: 2.8, roof: 'flat', wall });
  } else range(k, { z: bz, w: 2 * X, d: bd, h: bh, roof: v === 1 || v === 4 ? 'n' : 'gx', wall, rise: v === 1 || v === 4 ? 0.7 : 0.62 });
  // side wings falling into the court
  const ww = 2.3, wz = (-Z + bd + Z) / 2, wd = 2 * Z - bd;
  range(k, { x: s * (X - ww / 2), z: wz, w: ww, d: wd, h: 2.75, roof: s > 0 ? 'e' : 'w', wall, rise: 0.5 });
  if (u) range(k, { x: -s * (X - ww / 2), z: wz + 0.9, w: ww, d: wd - 1.8, h: 2.6, roof: s > 0 ? 'w' : 'e', wall, rise: 0.45 });
  // pastas in front of the main range
  const px0 = u ? -X + ww + 0.4 : -s * (X - 0.4), px1 = s * (X - ww - 0.4);
  if (rich) pastas(k, Math.min(px0, px1), Math.max(px0, px1), -Z + bd + 1.5, -Z + bd, 2.6, v === 5 ? 4 : 3, { stone: v === 5, wall, colMat: 'ashlar' });
  // doors from the court, few and small windows to the street
  for (const x of [-2.4, 0.2, 2.2]) if (Math.abs(x - s * (X - ww / 2)) > 1.6 && (!u || Math.abs(x + s * (X - ww / 2)) > 1.6)) door(k, x, 0.1, -Z + bd + 0.01, 0, 0.9, 1.9, { frame: 'wood', c: P.woodDark, leaf: k.chance(0.6) ? 'planks' : false, cLeaf: k.pick([P.woodGrey, P.madder, P.verd, P.indigo]) });
  door(k, s * (X - ww) - s * 0.01, 0.1, wz + 0.4, -s * Math.PI / 2, 0.85, 1.85, { frame: 'wood', c: P.woodDark, leaf: false });
  for (const x of [-2.6, 1.0, 3.2]) slit(k, x, 2.1, -Z - 0.01, Math.PI);
  slit(k, s * (X + 0.01), 1.9, wz + 1.2, s * Math.PI / 2);
  // street wall with the gate (a tiled hood over it on the richer houses)
  const gx = u ? 0 : -s * 0.6, x0 = u ? -X + ww : s > 0 ? -X : -(X - ww), x1 = u ? X - ww : s > 0 ? X - ww : X;
  gateWall(k, wall, x0, x1, Z - 0.21, 2.0, gx, 1.3, { cap: 'tiles', roof: rich, leaf: k.pick([P.woodGrey, P.madder, P.indigo]) });
  if (!u) courtWall(k, wall, -s * (X - 0.21), -Z + bd, -s * (X - 0.21), Z - 0.42, 2.0, { cap: 'tiles' });
  if (v === 2) { // a tower room (pyrgos) over the back corner: store and lookout
    const tx = -s * (X - 1.3), tz = -Z + 1.3;
    k.box(wall, tx, bh - 0.2, tz, 2.6, 2.6, 2.6, { c: WHITE, noTop: true });
    k.box('rough', tx, bh - 0.35, tz, 2.76, 0.3, 2.76, { c: SOCLE });
    hip(k, 'tiles', tx, bh + 2.4, tz, 2.6, 2.6, 0.75, { c: WHITE, over: 0.32, cBot: 0x7a6656 });
    for (let i = 0; i < 4; i++) slit(k, tx + Math.sin(i * Math.PI / 2) * 1.31, bh + 1.1, tz + Math.cos(i * Math.PI / 2) * 1.31, i * Math.PI / 2, 0.36, 0.5);
  }
  if (v === 4) { // a store room against the street wall
    range(k, { x: -s * 2.6, z: Z - 1.25, w: 3.0, d: 1.7, h: 2.3, roof: 's', wall, rise: 0.4 });
  }
  // hearth smoke hole, the court's furniture
  k.box('rough', s * 1.2, bh + 0.2, bz - 0.4, 0.55, 0.9, 0.55, { c: P.soot });
  yardLife(k, u ? 0 : -s * 1.4, 1.1, 1.6, v === 3 ? 3 : v % 3);
  if (k.hi) { k.cyl('rough', s * 0.3, 0.06, 2.6, 0.45, 0.42, 0.55, 8, { c: SOCLE }); k.cyl('water', s * 0.3, 0.6, 2.6, 0.34, 0.34, 0.02, 8, {}); }
}

// ── IV · Marble: stuccoed peristyle houses with painted trim ─────────────────────────────────────
export function domus(k, d, v) {
  const X = 5.8, Z = 5.3, y0 = 0.2, trim = TRIM[v % TRIM.length], band = TRIM[(v + 2) % TRIM.length];
  const order = v % 3 === 1 ? 'ionic' : 'doric', two = v === 1 || v === 3 || v === 5;
  floorPad(k, 'ashlar', 2 * X + 0.3, 2 * Z + 0.3, y0, 0xb8b0a2);
  const nd = 3.4, sd = 2.5, ed = 2.5, eh = 3.7, nh = two ? 6.6 : 4.2;
  const common = { wall: 'plaster', socle: 'ashlar', sh: 0.6, y0, dado: trim, band, cS: 0xb3a998 };
  // north range (the andron and the family rooms), south range on the street, east and west ranges
  range(k, { ...common, z: -Z + nd / 2, w: 2 * X, d: nd, h: nh, roof: v === 4 ? 'gx' : 'n', rise: v === 4 ? 0.7 : 0.85, ante: 'tiles' });
  range(k, { ...common, z: Z - sd / 2, w: 2 * X, d: sd, h: eh, roof: 's', rise: 0.7, ante: 'tiles' });
  for (const s of [-1, 1]) range(k, { ...common, x: s * (X - ed / 2), z: (-Z + nd + Z - sd) / 2, w: ed, d: 2 * Z - nd - sd, h: eh, roof: s > 0 ? 'e' : 'w', rise: 0.65, dado: false, band: false });
  // the peristyle: columns round the court, a paved walk, a pool or a garden in the middle
  const cx = X - ed - 0.55, cz0 = -Z + nd + 0.55, cz1 = Z - sd - 0.55, ch = eh - y0 - 0.2;
  const nx = 4, nz = 3;
  for (let i = 0; i < nx; i++) for (const zz of [cz0, cz1]) column(k, 'marble', -cx + (2 * cx * i) / (nx - 1), y0, zz, ch, 0.16, order, { c: WHITE });
  if (k.hi) for (let j = 1; j < nz; j++) for (const s of [-1, 1]) column(k, 'marble', s * cx, y0, cz0 + ((cz1 - cz0) * j) / nz, ch, 0.16, order, { c: WHITE });
  // the colonnade's own lean-to, between the columns and the ranges
  for (const [zz, zb] of [[cz0, -Z + nd], [cz1, Z - sd]]) { k.beam('marble', -cx - 0.2, y0 + ch, zz, cx + 0.2, y0 + ch, zz, 0.3, 0.26, { c: WHITE }); pent(k, 'tiles', 'plaster', 0, y0 + ch + 0.24, (zz + zb) / 2, 2 * cx + 0.4, Math.abs(zz - zb), 0.35, zz > zb ? 'n' : 's', { ends: false, over: 0.3, overS: 0.1 }); }
  const gw = 2 * cx - 1.2, gd = cz1 - cz0 - 1.2;
  if (v === 2 || v === 5) { k.box('marble', 0, y0, 0, gw * 0.55, 0.3, gd * 0.55, { c: WHITE }); k.box('water', 0, y0 + 0.28, 0, gw * 0.5, 0.02, gd * 0.5, {}); }
  else { k.box('soil', 0, y0 - 0.02, 0, gw, 0.08, gd, { c: 0x6a5a44 }); if (k.hi) { bush(k, -gw * 0.3, y0, 0, 0.55); bush(k, gw * 0.3, y0, 0.2, 0.5); smallTree(k, 0, y0, -gd * 0.15, 2.6, { c: P.olive }); } }
  // the street door under a porch (prothyron) with a painted pediment
  const pz = Z + 0.9;
  door(k, 0, y0, Z + 0.01, 0, 1.3, 2.4, { frame: 'marble', c: WHITE, cLeaf: trim, leaf: 'planks' });
  for (const s of [-1, 1]) column(k, 'marble', s * 1.25, y0, pz, 2.75, 0.17, order, { c: WHITE });
  k.box('marble', 0, y0 + 2.75, pz - 0.35, 3.2, 0.32, 1.4, { c: WHITE, cTop: WHITE });
  gable(k, 'tiles', 0, y0 + 3.07, pz - 0.35, 3.1, 1.3, 0.6, { c: WHITE, over: 0.15, overG: 0.12, th: 0.1 });
  k.extrude('plaster', [-1.5, y0 + 3.07, 1.5, y0 + 3.07, 0, y0 + 3.67], pz + 0.16, pz + 0.3, { c: trim });
  k.box('marble', 0, 0, pz - 0.2, 3.4, y0 + 0.02, 1.6, { c: WHITE });
  // few, high windows to the street; more on the upper floor
  for (const s of [-1, 1]) { slit(k, s * 3.6, y0 + 2.2, Z + 0.01, 0, 0.5, 0.6, { frame: 'marble', c: WHITE }); slit(k, s * (X + 0.01), y0 + 2.2, 0, s * Math.PI / 2, 0.5, 0.6, { frame: 'marble', c: WHITE }); }
  if (two) {
    for (const x of [-3.6, -1.2, 1.2, 3.6]) slit(k, x, y0 + 4.4, -Z - 0.01, Math.PI, 0.6, 0.95, { frame: 'marble', c: WHITE, shut: true, cShut: trim, bars: false });
    for (const x of [-3, 0, 3]) win(k, x, y0 + 4.2, -Z + nd + 0.01, 0, 0.8, 1.35, { arch: 0.5, frame: 'marble', c: WHITE });
    k.box('marble', 0, y0 + 3.95, -Z + nd + 0.3, 2 * X - 1.0, 0.14, 0.65, { c: WHITE, bot: true });
  }
  if (v === 2) { // a belvedere over the north-west corner
    const tx = -X + 1.6, tz = -Z + 1.6;
    k.box('plaster', tx, nh, tz, 3.0, 2.7, 3.0, { c: WHITE, noTop: true });
    k.box('plaster', tx, nh + 2.7 - 0.3, tz, 3.08, 0.3, 3.08, { c: band, noTop: true });
    hip(k, 'tiles', tx, nh + 2.7, tz, 3.0, 3.0, 0.8, { c: WHITE, over: 0.4, cBot: 0x7a6656 });
    for (let i = 0; i < 4; i++) win(k, tx + Math.sin(i * Math.PI / 2) * 1.51, nh + 0.9, tz + Math.cos(i * Math.PI / 2) * 1.51, i * Math.PI / 2, 0.7, 1.1, { arch: 0.5, frame: 'marble', c: WHITE });
  }
  if (k.hi) { amphorae(k, X - ed - 0.6, y0, cz1 - 0.2, 2, 0.2); k.box('marble', 2.8, 0, Z + 0.45, 1.5, 0.48, 0.45, { c: WHITE }); cypress(k, -X + 0.3, 0, Z + 0.6, 3.6); }
  k.box('rough', X - 1.4, eh + 0.1, 0.6, 0.5, 1.0, 0.5, { c: P.soot });
}

// ── V · Wonders: two-storey Hellenistic mansions in stucco, marble and gold ──────────────────────
export function insula(k, d, v) {
  const X = 6.3, Z = 6.3, y0 = 0.35, trim = TRIM[(v + 1) % TRIM.length], band = v % 2 ? P.egypt : P.cinnabar;
  floorPad(k, 'marble', 2 * X + 0.4, 2 * Z + 0.4, y0, 0xd8d0c2);
  const nd = 4.0, sd = 2.8, ed = 2.6, eh = 4.4, nh = 7.6;
  const common = { wall: 'plaster', socle: 'marble', sh: 0.95, y0, dado: v === 4 ? P.black : trim, dadoH: 1.0, band, cS: 0xe6dccb, ante: 'gold', anteC: WHITE };
  // the north range rises two storeys over the court, a gilded pediment on its ends
  range(k, { ...common, z: -Z + nd / 2, w: 2 * X, d: nd, h: nh, roof: 'gx', rise: 1.05, acro: 'gold' });
  // a marble string course between the storeys
  k.box('marble', 0, 4.1, -Z + nd / 2, 2 * X + 0.18, 0.24, nd + 0.18, { c: WHITE, bot: true });
  range(k, { ...common, z: Z - sd / 2, w: 2 * X, d: sd, h: eh, roof: 's', rise: 0.7 });
  for (const s of [-1, 1]) {
    if (v === 2 && s > 0) { // a roof garden over the east range
      range(k, { ...common, x: s * (X - ed / 2), z: (-Z + nd + Z - sd) / 2, w: ed, d: 2 * Z - nd - sd, h: eh, roof: 'flat', ante: false, band: false, dado: false });
      if (k.hi) { for (let i = 0; i < 3; i++) bush(k, s * (X - ed / 2), eh + 0.3, -1.2 + i * 1.3, 0.55); cypress(k, s * (X - 0.6), eh + 0.3, 1.6, 2.6); }
      for (const zz of [-1.6, 1.8]) k.cyl('wood', s * (X - ed + 0.3), eh + 0.3, zz, 0.06, 0.05, 2.1, 5, { c: P.woodDark });
      k.beam('wood', s * (X - ed + 0.3), eh + 2.4, -1.8, s * (X - ed + 0.3), eh + 2.4, 2.0, 0.1, 0.1, { c: P.woodDark });
      continue;
    }
    range(k, { ...common, x: s * (X - ed / 2), z: (-Z + nd + Z - sd) / 2, w: ed, d: 2 * Z - nd - sd, h: eh, roof: s > 0 ? 'e' : 'w', rise: 0.6, ante: false, dado: false });
  }
  // Rhodian peristyle: tall columns on the north side, the others shorter
  const cx = X - ed - 0.6, cz0 = -Z + nd + 0.6, cz1 = Z - sd - 0.6, chS = eh - y0 - 0.25, chN = 6.2 - y0;
  const order = v % 2 ? 'corinth' : 'ionic';
  for (let i = 0; i < 4; i++) {
    const x = -cx + (2 * cx * i) / 3;
    column(k, 'marble', x, y0, cz0, chN, 0.22, order, { c: WHITE, capMat: v >= 3 ? 'gold' : undefined });
    column(k, 'marble', x, y0, cz1, chS, 0.17, order, { c: WHITE });
  }
  if (k.hi) for (const s of [-1, 1]) for (let j = 1; j < 3; j++) column(k, 'marble', s * cx, y0, cz0 + ((cz1 - cz0) * j) / 3, chS, 0.17, order, { c: WHITE });
  k.beam('marble', -cx - 0.25, y0 + chN, cz0, cx + 0.25, y0 + chN, cz0, 0.42, 0.36, { c: WHITE });
  pent(k, 'tiles', 'plaster', 0, y0 + chN + 0.34, (cz0 - Z + nd) / 2, 2 * cx + 0.5, cz0 + Z - nd, 0.3, 'n', { ends: false, over: 0.35, overS: 0.1 });
  k.beam('marble', -cx - 0.2, y0 + chS, cz1, cx + 0.2, y0 + chS, cz1, 0.32, 0.28, { c: WHITE });
  pent(k, 'tiles', 'plaster', 0, y0 + chS + 0.27, (cz1 + Z - sd) / 2, 2 * cx + 0.4, Z - sd - cz1, 0.3, 's', { ends: false, over: 0.3, overS: 0.1 });
  // upper loggia windows over the court, shuttered windows to the street at the back
  for (const x of [-3.6, -1.2, 1.2, 3.6]) win(k, x, 4.7, -Z + nd + 0.01, 0, 0.9, 1.6, { arch: 0.5, frame: 'marble', c: WHITE, lit: 0.3 });
  for (const x of [-4.2, -1.4, 1.4, 4.2]) slit(k, x, 5.0, -Z - 0.01, Math.PI, 0.7, 1.1, { frame: 'marble', c: WHITE, shut: true, cShut: trim, bars: false });
  for (const s of [-1, 1]) slit(k, s * (X + 0.01), 5.0, -Z + nd / 2, s * Math.PI / 2, 0.7, 1.1, { frame: 'marble', c: WHITE, shut: true, cShut: trim, bars: false });
  // the court: marble paving, a basin, a statue on a plinth (or a garden)
  const gw = 2 * cx - 1.4, gd = cz1 - cz0 - 1.4;
  if (v === 1 || v === 5) { k.box('marble', 0, y0, 0, gw, 0.34, gd, { c: WHITE }); k.box('water', 0, y0 + 0.32, 0, gw - 0.4, 0.02, gd - 0.4, {}); }
  else { k.box('soil', 0, y0 - 0.02, 0, gw, 0.08, gd, { c: 0x5a4a38 }); if (k.hi) { bush(k, -gw * 0.32, y0, -gd * 0.2, 0.55); bush(k, gw * 0.32, y0, gd * 0.2, 0.55); cypress(k, gw * 0.35, y0, -gd * 0.3, 3.2); } }
  if (k.hi) { k.box('marble', 0, y0, 0, 0.8, 1.0, 0.8, { c: WHITE }); k.lathe('bronze', 0, y0 + 1.0, 0, [0.2, 0, 0.32, 0.3, 0.22, 0.9, 0.16, 1.5, 0.22, 1.7, 0, 1.9], 7, { smooth: true }); }
  // monumental street door: marble jambs, pilasters, a gilded pediment
  const pz = Z + 0.95;
  door(k, 0, y0, Z + 0.01, 0, 1.6, 2.9, { frame: 'marble', c: WHITE, cLeaf: P.woodDark, leaf: 'planks' });
  for (const s of [-1, 1]) column(k, 'marble', s * 1.45, y0, pz, 3.3, 0.2, order, { c: WHITE });
  k.box('marble', 0, y0 + 3.3, pz - 0.4, 3.7, 0.4, 1.5, { c: WHITE });
  k.box('plaster', 0, y0 + 3.3 + 0.1, pz + 0.36, 3.72, 0.2, 0.04, { c: band });
  gable(k, 'tiles', 0, y0 + 3.7, pz - 0.4, 3.6, 1.4, 0.7, { c: WHITE, over: 0.15, overG: 0.12, th: 0.1 });
  k.extrude('marble', [-1.75, y0 + 3.7, 1.75, y0 + 3.7, 0, y0 + 4.4], pz + 0.2, pz + 0.32, { c: WHITE });
  if (k.hi) k.lathe('gold', 0, y0 + 4.4, pz + 0.26, [0.1, 0, 0.24, 0.22, 0.14, 0.45, 0, 0.7], 6, { flat: true });
  k.box('marble', 0, 0, pz - 0.15, 3.9, y0 + 0.02, 1.9, { c: WHITE });
  for (const s of [-1, 1]) slit(k, s * 3.9, y0 + 2.5, Z + 0.01, 0, 0.55, 0.7, { frame: 'marble', c: WHITE });
  if (v === 3 || v === 0) { // a belvedere tower on the north-east corner with a gilded finial
    const tx = (v === 3 ? 1 : -1) * (X - 1.7), tz = -Z + 1.7, th = 3.3;
    k.box('plaster', tx, nh, tz, 3.2, th, 3.2, { c: WHITE, noTop: true });
    k.box('marble', tx, nh - 0.2, tz, 3.4, 0.3, 3.4, { c: WHITE });
    k.box('plaster', tx, nh + th - 0.3, tz, 3.26, 0.3, 3.26, { c: band, noTop: true });
    hip(k, 'tiles', tx, nh + th, tz, 3.2, 3.2, 0.9, { c: WHITE, over: 0.42, cBot: 0x7a6656 });
    if (k.hi) k.lathe('gold', tx, nh + th + 0.88, tz, [0.1, 0, 0.18, 0.3, 0, 0.75], 6, { flat: true });
    for (let i = 0; i < 4; i++) win(k, tx + Math.sin(i * Math.PI / 2) * 1.61, nh + 1.0, tz + Math.cos(i * Math.PI / 2) * 1.61, i * Math.PI / 2, 0.8, 1.35, { arch: 0.5, frame: 'marble', c: WHITE, lit: 0.3 });
  }
  if (v === 4) { // an exedra on the west side of the court: a curved marble bench under a half dome
    k.lathe('marble', -cx + 0.2, y0, 0, [1.4, 0, 1.4, 0.45, 1.0, 0.45, 1.0, 0.5], k.seg(10, 5), { a0: Math.PI * 1.0, a1: Math.PI * 2.0, c: WHITE });
  }
  for (const [cx2, cz2] of [[X - 1.5, Z - 1.4], [-X + 1.5, -Z + 1.2]]) k.box('rough', cx2, (cz2 < 0 ? nh : eh) + 0.2, cz2, 0.5, 1.0, 0.5, { c: P.soot });
  if (k.hi) { amphorae(k, X + 0.3, 0, Z - 0.6, 2, 0.25); cypress(k, -X - 0.2, 0, Z + 0.5, 4.2); cypress(k, X + 0.2, 0, Z + 0.5, 3.8); }
}
