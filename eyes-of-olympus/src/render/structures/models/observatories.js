// STRUCTURES · THE OBSERVATORY LINEAGE — the visual signature of the game.
//   I   stone_circle       megaliths aligned on the solstice sunrise, lintels, a heel stone
//   III gnomon_tower       a tall shadow-casting pier over a graduated stone court
//   IV  observatory        giant masonry instruments: the Great Dial (a triangular gnomon with quadrant wings),
//                          a meridian arch, a sighting bowl, a horizon drum, stairs that lead only to the sky
//   V   great_observatory  a whole precinct of such instruments, plus bronze armillary rings that slowly turn
// Original designs: the instruments are invented for this world, at monumental scale, with doors and steps at human
// scale so the size reads. The local +Z axis is the sighting axis (solstice sunrise / the low end of the dial).
import { P, mix, shade, megalith, rubble, stairs, stepped, courses, column, brazier, kerb, plinth, bush, cypress } from '../archkit.js';
import { pad } from './early.js';

const TAU = Math.PI * 2;

// ── I · the circle of sighting stones ───────────────────────────────────────────────────────────
function trilithon(k, x, z, ry, h, gap) {
  k.push(x, 0, z, ry);
  for (const s of [-1, 1]) megalith(k, s * gap / 2, 0, 1.45, h, 1.0, { lean: [0, 0], taper: 0.1, seg: 6, n: 6 });
  k.rock('megalith', 0, h - 0.06, 0, gap + 1.9, 0.85, 1.15, { n: 7, amp: 0.045, seg: k.seg(5, 3), c: P.cool, cTop: P.lichen });
  k.pop();
}
export function stone_circle(k, d, v) {
  const R = 7.7, n = 14, hL = 3.9;
  // a kerb of fieldstones marks the precinct, broken by the causeway on the sighting axis
  const nk = k.seg(34, 14);
  for (let i = 0; i < nk; i++) { const a = 0.22 + ((TAU - 0.44) * i) / (nk - 1), s = k.rr(0.45, 0.8); k.rock('rough', Math.sin(a) * 10.3, -0.3, Math.cos(a) * 10.3, s * 1.5, s * 0.8 + 0.3, s, { n: 3, seg: 2, ry: a + Math.PI / 2, c: mix(P.cool, P.warm, k.r()), cTop: P.lichen }); }
  // the ring: the sunrise half carries lintels, the far side is older, rougher, one stone fallen
  const lintel = (i) => { const a = ((i + 0.5) / n) * TAU; return Math.cos(a) > 0.2 && Math.abs(Math.sin(a)) > 0.2; };
  const fallen = v === 1 ? 6 : 8;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * TAU, x = Math.sin(a) * R, z = Math.cos(a) * R;
    const bears = lintel(i);
    if (i === fallen) { k.rock('megalith', x * 1.12, -0.25, z * 1.12, 1.1, 3.6, 1.7, { n: 6, amp: 0.07, seg: k.seg(5, 3), ry: a + 0.5, rx: Math.PI / 2 - 0.08, c: P.cool, cTop: P.lichen }); continue; }
    megalith(k, x, z, k.rr(1.45, 1.9), bears ? hL : k.rr(2.7, 4.3), k.rr(0.8, 1.05), { ry: a, lean: bears ? [0, 0] : undefined, taper: bears ? 0.08 : 0.2, seg: 6 });
  }
  for (let i = 0; i < n; i++) if (lintel(i) && lintel((i + 1) % n)) {
    const a = ((i + 1) / n) * TAU, rr = R * Math.cos(Math.PI / n);
    k.rock('megalith', Math.sin(a) * rr, hL - 0.08, Math.cos(a) * rr, 2 * R * Math.sin(Math.PI / n) + 0.9, 0.8, 1.1, { n: 7, amp: 0.045, seg: k.seg(5, 3), ry: a, c: mix(P.cool, P.warm, 0.4), cTop: P.lichen });
  }
  // inner horseshoe of three great trilithons, open to the sunrise
  trilithon(k, 0, -3.7, 0, 5.6, 2.3);
  trilithon(k, -3.5, -1.1, Math.PI / 2 - 0.5, 5.0, 2.2);
  trilithon(k, 3.5, -1.1, -Math.PI / 2 + 0.5, 5.0, 2.2);
  // altar slab, hearth-dark and flecked with ochre
  k.rock('megalith', 0, -0.15, 0.4, 2.9, 0.75, 1.4, { n: 6, amp: 0.05, seg: k.seg(4, 2), c: P.warm, cTop: 0xd9b090 });
  k.cyl('rough', 0, -0.3, 0.4, 3.4, 3.3, 0.36, k.seg(12, 7), { c: P.damp, wob: 0.05 });
  // the heel stone on the causeway, leaning toward the ring, and two notched fore-sights
  megalith(k, 0.35, 10.3, 1.7, 3.5, 1.2, { lean: [0.1, -0.75], taper: 0.3, seg: 6, amp: 0.1 });
  for (const s of [-1, 1]) megalith(k, s * 0.95, 6.1, 0.55, 1.5, 0.45, { lean: [0, 0], taper: 0.2, seg: 3, pack: false });
  // four station stones on the bank mark the turning points of the year
  for (const a of [0.95, 2.3, 3.98, 5.33]) megalith(k, Math.sin(a) * 10.3, Math.cos(a) * 10.3, 0.8, 1.7, 0.6, { ry: a, seg: 3 });
  if (k.hi) { rubble(k, 'rough', 0, 0, 9, 16, { s: [0.2, 0.45] }); k.rock('fire', 0.2, 0.55, 0.4, 0.3, 0.1, 0.3, { seg: 2, c: [0.5, 0.2, 0.06] }); }
}

// ── shared instruments ──────────────────────────────────────────────────────────────────────────
/**
 * The Great Dial: a triangular gnomon wall with a stair up its edge, pierced by arches, flanked by two quadrant
 * wings whose graduated marble faces lie in the plane of the celestial equator.
 * o: {y0, zLow, zHigh, H, th (thickness), R (wing radius), nc (courses), arches, archH, wingW}
 */
function greatDial(k, o) {
  const { y0, zLow, zHigh, H, th, R } = o, run = zLow - zHigh, nc = k.hi ? o.nc : Math.ceil(o.nc / 3);
  const ch = H / nc, archH = Math.max(1, Math.round(o.archH / ch)) * ch, uLow = -zLow, uHigh = -zHigh;
  const uL = (y) => uLow + (uHigh - uLow) * (y / H);
  const archLen = o.arches * o.archBay, uA = uHigh - archLen - 1.2;
  const stone = () => mix(P.warm, P.cool, k.r() * 0.7);
  // the wall, laid in visible courses
  k.push(0, y0, 0, Math.PI / 2);
  for (let i = 0; i < nc; i++) {
    const ya = i * ch, yb = (i + 1) * ch, lower = yb <= archH + 1e-6;
    const ue = lower ? uA : uHigh, ins = k.hi ? k.rr(0, 0.05) : 0;
    if (uL(ya) < ue) k.extrude('ashlar', [uL(ya), ya, ue, ya, ue, yb, Math.min(ue, uL(yb)), yb], -th / 2 + ins, th / 2 - ins, { c: stone() });
    if (lower) k.box('ashlar', uHigh - 0.6, ya, 0, 1.2, ch, th - ins * 2, { c: stone() });
  }
  k.arcade('ashlar', uA, uHigh - 1.2, 0, 0, o.arches, archH, th - 0.08, archH - 1.0, { pier: 0.36, c: P.warm, noEnds: true });
  // string courses and back buttresses give the great back wall its relief
  for (const f of [0.34, 0.67]) k.box('ashlar', uHigh + 0.12, H * f, 0, 0.5, 0.45, th + 0.5, { c: P.pale });
  for (const s of [-1, 1]) k.box('ashlar', uHigh + 0.55, -0.5, s * (th / 2 - 0.55), 1.5, H * 0.55, 1.1, { t: [0.35, 1], lean: [-0.48, 0], c: P.warm });
  k.pop();
  // the shadow-casting edges: pale graduated marble kerbs up both sides of the stair
  for (const s of [-1, 1]) k.beam('marble', s * (th / 2 - 0.3), y0 + 0.3, zLow + 0.2, s * (th / 2 - 0.3), y0 + H + 0.3, zHigh, 0.6, 0.85, { c: P.pale });
  stairs(k, 'ashlar', 0, y0, zLow, th - 1.25, run, H, Math.round(H / 0.31), 0, { open: true, c: P.warm });
  if (k.hi) { // hour marks let into the kerbs
    const nt = Math.round(H / 1.6);
    for (let i = 1; i < nt; i++) for (const s of [-1, 1]) { const t = i / nt; k.box('bronze', s * (th / 2 - 0.3), y0 + H * t + 0.72, zLow + (zHigh - zLow) * t, 0.62, 0.05, 0.14, { rx: Math.atan2(H, run) }); }
  }
  // summit: a sighting kiosk, open to every horizon
  const ty = y0 + H, tz = zHigh + 0.2, kw = th + 0.7;
  k.box('ashlar', 0, ty - 0.45, tz, kw, 0.45, 3.2, { c: P.pale, bot: true });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) column(k, 'marble', sx * (kw / 2 - 0.4), ty, tz + sz * 1.15, 2.3, 0.2, 'doric');
  k.box('ashlar', 0, ty + 2.3, tz, kw, 0.3, 3.1, { c: P.pale, bot: true });
  k.lathe('bronze', 0, ty + 2.6, tz, [0.7, 0, 0.3, 0.35, 0.08, 0.5, 0.08, 1.0, 0, 1.25], 4, { flat: true, a0: Math.PI / 4, a1: Math.PI / 4 + TAU });
  k.push(0, ty + 3.75, tz, 0, -Math.PI / 2); k.torus('bronze', 0, 0, 0, 0.42, 0.045, 12, 5); k.pop();
  // quadrant wings
  const tilt = Math.atan2(H, run), sy = Math.sin(tilt), cy = Math.cos(tilt), wingW = o.wingW ?? th * 0.82;
  const Cy = y0 + 0.4 + cy * (R + 0.45), Cz = zLow - (Cy - y0) * (run / H);
  const dA = Math.asin(Math.min(0.9, (th / 2 + 0.2) / R)), ns = k.seg(18, 8);
  k.push(0, Cy, Cz, 0, tilt);
  for (const s of [-1, 1]) {
    const a0 = s > 0 ? Math.PI / 2 : Math.PI + dA, a1 = s > 0 ? Math.PI - dA : Math.PI * 1.5;
    k.push(0, 0, 0, 0, -Math.PI / 2);
    k.torus('ashlar', 0, 0, 0, R, 0, ns, 4, { sq: [0.9, wingW], a0, a1, caps: true, c: P.warm });
    k.torus('marble', 0, 0, 0, R - 0.47, 0, ns, 4, { sq: [0.07, wingW * 0.82], a0: a0 + 0.01, a1: a1 - 0.01, c: P.pale }); // the graduated face
    if (k.hi) { const nt = 18; for (let i = 1; i < nt; i++) { const a = a0 + ((a1 - a0) * i) / nt; k.torus('bronze', 0, 0, 0, R - 0.52, 0, 1, 4, { sq: [0.05, wingW * (i % 3 ? 0.3 : 0.6)], a0: a, a1: a + 0.006 }); } }
    k.pop();
    // masonry carrying the arc down to the terrace
    const F = [], Bk = [];
    for (let i = 0; i <= ns; i++) { const a = a0 + ((a1 - a0) * i) / ns, r = R + 0.42; F.push(k.pt(r * Math.sin(a), r * Math.cos(a), wingW / 2 - 0.12)); Bk.push(k.pt(r * Math.sin(a), r * Math.cos(a), -wingW / 2 + 0.12)); }
    k.raw(() => {
      const c = P.warm, g = y0 - 0.4;
      for (let i = 0; i < ns; i++) {
        k.quad('ashlar', [F[i][0], g, F[i][2]], [F[i + 1][0], g, F[i + 1][2]], F[i + 1], F[i], { c, ds: true });
        k.quad('ashlar', [Bk[i][0], g, Bk[i][2]], [Bk[i + 1][0], g, Bk[i + 1][2]], Bk[i + 1], Bk[i], { c, ds: true });
      }
      const e = s > 0 ? 0 : ns; // the tall outer end
      k.quad('ashlar', [F[e][0], g, F[e][2]], [Bk[e][0], g, Bk[e][2]], Bk[e], F[e], { c: P.pale, ds: true });
      // a stair pier at the wing tip, with a doorway for scale
      const tx = F[e][0], tzz = (F[e][2] + Bk[e][2]) / 2, tyy = F[e][1];
      k.box('ashlar', tx + s * 0.9, y0 - 0.4, tzz, 1.8, tyy - y0 + 1.3, wingW + 0.8, { c: P.warm, t: [0.85, 0.9] });
      k.box('ashlar', tx + s * 0.9, tyy + 0.9, tzz, 2.1, 0.35, wingW + 1.1, { c: P.pale, bot: true });
      k.quad('win', [tx + s * 1.82, y0, tzz + s * 0.55], [tx + s * 1.82, y0, tzz - s * 0.55], [tx + s * 1.8, y0 + 2.1, tzz - s * 0.55], [tx + s * 1.8, y0 + 2.1, tzz + s * 0.55], { c: P.hollow, ds: true });
    });
  }
  k.pop();
  return { tipY: Cy, tipZ: Cz };
}

/** A sighting bowl: a concave marble hemisphere-cap engraved with altitude rings, set in a drum with a stair to the rim. */
function bowl(k, x, y0, z, r, o = {}) {
  const dh = r * 0.78, ro = r + 0.95, ry = o.ry || 0;
  k.push(x, y0, z, ry);
  k.box('ashlar', 0, -0.4, 0, ro * 2 + 1.1, 0.85, ro * 2 + 1.1, { c: P.warm });
  k.lathe('ashlar', 0, 0.45, 0, [ro, 0, ro * 0.985, dh - 0.3, ro + 0.1, dh - 0.3, ro + 0.1, dh, r, dh], k.seg(24, 12), { c: mix(P.warm, P.cool, 0.4) });
  // the bowl: a spherical cap; alternate pale and shadowed bands read as engraved altitude circles
  const prof = [], nr = k.seg(10, 5), depth = dh - 0.25, rs = (r * r + depth * depth) / (2 * depth);
  for (let i = 0; i <= nr; i++) { const t = i / nr, rr = r * (1 - t), yy = -(Math.sqrt(Math.max(0, rs * rs - rr * rr)) - (rs - depth)); prof.push(Math.max(rr, 0), dh + yy); }
  k.lathe('marble', 0, 0.45, 0, prof, k.seg(24, 12), { smooth: true, cFn: (j) => (j % 2 ? P.pale : 0xcfc6b4) });
  // cross-wires and the pierced plate that throws the sun's image
  for (const a of [0, Math.PI / 2]) k.beam('bronze', -Math.sin(a) * r, 0.45 + dh + 0.06, -Math.cos(a) * r, Math.sin(a) * r, 0.45 + dh + 0.06, Math.cos(a) * r, 0.05, 0.05);
  k.cyl('bronze', 0, 0.45 + dh + 0.03, 0, 0.3, 0.3, 0.05, 8, {});
  stairs(k, 'ashlar', 0, 0.45, ro + 2.6, 1.7, 2.6, dh, Math.round(dh / 0.24), 0, { c: P.warm, walls: 0.5 });
  if (k.hi) for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; k.box('marble', Math.sin(a) * (r + 0.5), 0.45 + dh, Math.cos(a) * (r + 0.5), 0.16, 0.05, 0.7, { ry: a, c: P.pale }); }
  k.pop();
}

/** A horizon drum: an open cylinder of slotted masonry round a central pillar; observers read azimuth through the slots. */
function horizonDrum(k, x, y0, z, r, h, o = {}) {
  const n = 12, th = Math.max(0.6, r * 0.16), seg = k.seg(3, 2);
  k.push(x, y0, z, o.ry || 0);
  k.lathe('ashlar', 0, -0.4, 0, [r + 0.25, 0, r + 0.2, 1.25, r, 1.25, r - th, 1.25, r - th, 0.4], k.seg(24, 12), { c: P.warm });
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU + 0.07, a1 = ((i + 1) / n) * TAU - 0.07;
    if (i === 0) continue; // the doorway
    k.lathe('ashlar', 0, 0.85, 0, [r, 0, r, h - 1.6, r - th, h - 1.6, r - th, 0], seg, { a0, a1, ends: [r - th / 2, (h - 1.6) / 2], c: mix(P.warm, P.cool, k.r()) });
    if (k.hi) k.lathe('marble', 0, 0.85, 0, [r - th - 0.02, h - 1.7, r - th - 0.02, 0.1], seg, { a0: a0 + 0.02, a1: a1 - 0.02, c: P.pale }); // graduated inner faces
  }
  k.lathe('ashlar', 0, h - 0.75, 0, [r + 0.12, 0, r + 0.12, 0.6, r - th - 0.1, 0.6, r - th - 0.1, 0], k.seg(24, 12), { c: P.pale, a0: TAU / n, a1: TAU });
  // central pillar and the radial slabs of the floor, alternately raised
  k.cyl('ashlar', 0, 0, 0, 0.5, 0.42, h - 0.3, k.seg(10, 6), { c: P.pale });
  k.lathe('bronze', 0, h - 0.3, 0, [0.5, 0, 0.2, 0.2, 0.06, 0.3, 0, 0.9], 6, {});
  for (let i = 0; i < n; i += 2) { const a = ((i + 0.5) / n) * TAU; k.box('marble', Math.sin(a) * (r - th) * 0.55, 0.8, Math.cos(a) * (r - th) * 0.55, (r - th) * 0.5, 0.14, (r - th) * 0.86, { ry: a, c: P.pale, t: [1, 1], bot: true }); }
  k.pop();
}

/** A meridian wall: a thick wall on the north–south line pierced by great arches in which bronze sighting rings hang. */
function meridianWall(k, x, y0, z, len, h, arches, o = {}) {
  const th = 1.3, bay = len / arches;
  k.push(x, y0, z, (o.ry ?? 0) + Math.PI / 2);
  k.box('ashlar', 0, -0.4, 0, len + 0.8, 0.9, th + 0.9, { c: P.warm });
  k.arcade('ashlar', -len / 2, len / 2, 0.5, 0, arches, h - 0.5, th, h * 0.66, { pier: 0.42, c: mix(P.warm, P.cool, 0.3) });
  k.box('ashlar', 0, h, 0, len + 0.5, 0.4, th + 0.45, { c: P.pale, bot: true });
  for (let i = 0; i < arches; i++) {
    const cx = -len / 2 + bay * (i + 0.5), R = bay * 0.29;
    // graduated marble arc above each opening, and the hanging ring
    for (const s of [-1, 1]) { k.push(cx, 0.5 + h * 0.66 - R, s * (th / 2 + 0.04), 0, -Math.PI / 2); k.torus('marble', 0, 0, 0, R + 0.55, 0, k.seg(12, 6), 4, { sq: [0.5, 0.1], a0: -Math.PI / 2, a1: Math.PI / 2, c: P.pale }); k.pop(); }
    k.push(cx, 0.5 + h * 0.66 - R * 1.15, 0, 0, -Math.PI / 2); k.torus('bronze', 0, 0, 0, R * 0.72, 0.07, k.seg(16, 8), 5); k.pop();
    k.beam('bronze', cx, 0.5 + h * 0.66 - R * 0.4, 0, cx, 0.5 + h * 0.66 - 0.05, 0, 0.05, 0.05);
  }
  // a stair climbing one face to the wall-walk
  stairs(k, 'ashlar', len / 2 - 0.2, 0, th / 2 + 0.75, 1.3, len * 0.8, h, Math.round(h / 0.27), Math.PI / 2, { c: P.warm });
  k.pop();
}

/** Star-stairs: a steep freestanding flight that climbs to a bare landing in the sky. Climbs toward local −Z. */
function starStair(k, x, y0, z, ry, w, run, rise, o = {}) {
  k.push(x, y0, z, ry);
  stairs(k, 'ashlar', 0, -0.4, 0, w, run, rise + 0.4, Math.round(rise / 0.3), 0, { c: mix(P.warm, P.cool, 0.3), walls: 0.75, found: 0 });
  // the landing, an arch through the mass below it, a bronze sighting post
  k.box('ashlar', 0, -0.4, -run - 1.3, w + 0.64, rise + 0.4, 2.6, { c: P.warm });
  k.box('ashlar', 0, rise, -run - 1.3, w + 1.1, 0.3, 3.0, { c: P.pale, bot: true });
  for (const s of [-1, 1]) k.box('ashlar', s * (w / 2 + 0.38), rise + 0.3, -run - 1.3, 0.3, 0.8, 3.0, { c: P.pale });
  k.cyl('bronze', 0, rise + 0.3, -run - 2.2, 0.06, 0.05, 1.7, 5, {}); k.push(0, rise + 2.2, -run - 2.2, Math.PI / 2, -Math.PI / 2); k.torus('bronze', 0, 0, 0, 0.3, 0.035, 10, 4); k.pop();
  if (rise > 6) for (const s of [-1, 1]) k.quad('win', [s * (w / 2 + 0.34), 0, -run * 0.72 + s * 0.7], [s * (w / 2 + 0.34), 0, -run * 0.72 - s * 0.7], [s * (w / 2 + 0.34), 2.3, -run * 0.72 - s * 0.7], [s * (w / 2 + 0.34), 2.3, -run * 0.72 + s * 0.7], { c: P.hollow });
  k.pop();
}

/** A paved masonry terrace with inlaid marble sighting lines. Returns its top y. */
function terrace(k, w, d, h, o = {}) {
  pad(k, 'ashlar', w, d, o.depth ?? 4, h, { c: P.warm });
  // great flagstones (not street cobbles), a pale marble border, and the meridian let into the floor in bronze along
  // the sighting axis, with marble cross-bars every few metres
  // (dressed limestone slabs in the marble pool: coursed 'ashlar' here read as a brick floor, the same as the walls)
  k.box('marble', 0, h, 0, w - 0.9, 0.06, d - 0.9, { c: shade(mix(P.warm, P.damp, 0.2), 0.86), noSides: true });
  if (k.hi) {
    for (const s of [-1, 1]) { k.box('marble', 0, h, s * (d / 2 - 0.75), w - 0.9, 0.08, 0.6, { c: P.pale }); k.box('marble', s * (w / 2 - 0.75), h, 0, 0.6, 0.08, d - 2.1, { c: P.pale }); }
    k.box('bronze', 0, h + 0.005, 0, 0.16, 0.07, d - 1.6, { c: 0xc8a878 });
    const nb = Math.round(d / 3);
    for (let i = 1; i < nb; i++) k.box('marble', 0, h + 0.004, -d / 2 + (d * i) / nb, i % 2 ? 0.9 : 1.6, 0.075, 0.12, { c: P.pale });
  }
  k.box('ashlar', 0, h - 0.35, 0, w + 0.4, 0.35, d + 0.4, { c: P.pale, noTop: true, bot: true });
  return h + 0.06;
}

// ── III · gnomon tower ──────────────────────────────────────────────────────────────────────────
export function gnomon_tower(k, d, v) {
  const y0 = terrace(k, 14, 14, 0.5, { depth: 3 }), pz = -3.6, H = k.rr(16.4, 17.4);
  kerb(k, 'ashlar', 0, y0, 0, 13.6, 13.6, 0.55, 0.45, { c: P.warm });
  stairs(k, 'ashlar', 0, 0, 7 + 0.9, 3.4, 0.9, 0.56, 3, 0, { c: P.pale, found: 1 });
  k.box('paved', 0, y0 + 0.5, 6.58, 3.2, 0.1, 0.5, { c: P.pale });
  // the pier: stepped plinth, a tapering coursed shaft with string courses, a bronze cap and sighting ring
  // (a three-step crepidoma under it, so the pier rises from a monument and not from the pavement)
  const py = stepped(k, 'ashlar', 0, y0, pz, 3.4, 2.7, 3, 0.4, 0.38, { c: P.warm });
  k.box('ashlar', 0, py, pz, 3.0, 0.5, 2.4, { c: P.pale });
  courses(k, 'ashlar', 0, py + 0.5, pz, 2.5, H - 1.7, 1.85, 13, { t: 0.58, c: mix(P.warm, P.cool, 0.35) });
  for (const f of [0.36, 0.7]) { const s = 1 + (0.58 - 1) * f; k.box('ashlar', 0, py + 0.5 + (H - 1.7) * f, pz, 2.5 * s + 0.3, 0.3, 1.85 * s + 0.3, { c: P.pale, bot: true }); }
  const ty = py + H - 1.2;
  // cornice, a marble pyramidion with a gilded tip, and the pierced bronze sun-plate that throws a spot of light
  // down onto the meridian line at noon
  k.box('ashlar', 0, ty, pz, 1.9, 0.3, 1.5, { c: P.pale, bot: true });
  k.lathe('marble', 0, ty + 0.3, pz, [0.95, 0, 0.75, 0.25, 0.08, 1.9], 4, { flat: true, a0: Math.PI / 4, a1: Math.PI / 4 + TAU, c: P.pale });
  k.lathe('gold', 0, ty + 2.05, pz, [0.13, 0, 0, 0.35], 4, { flat: true, a0: Math.PI / 4, a1: Math.PI / 4 + TAU });
  k.beam('bronze', 0, ty - 0.4, pz + 0.95, 0, ty - 0.4, pz + 2.1, 0.12, 0.12);
  k.push(0, ty - 0.4, pz + 2.25); k.torus('bronze', 0, 0, 0, 0.55, 0.1, k.seg(16, 8), 5); k.cyl('bronze', 0, -0.03, 0, 0.42, 0.42, 0.06, k.seg(12, 6), { capB: true }); k.pop();
  // the analemma: the figure-eight the noon spot traces over a year, inlaid in bronze across the meridian
  if (k.hi) {
    const n = 28, az = 2.2, ah = 3.6, ax = 0.8;
    let px = 0, pzz = 0;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * TAU, x = ax * Math.sin(2 * t), z = az + ah * Math.sin(t);
      if (i) k.beam('bronze', px, y0 + 0.02, pzz, x, y0 + 0.02, z, 0.07, 0.04, {});
      px = x; pzz = z;
    }
  }
  // a sighting slot high in the shaft
  for (const s of [-1, 1]) k.quad('win', [-0.12 * s, py + H * 0.74, pz + s * 0.64], [0.12 * s, py + H * 0.74, pz + s * 0.64], [0.12 * s, py + H * 0.74 + 1.3, pz + s * 0.62], [-0.12 * s, py + H * 0.74 + 1.3, pz + s * 0.62], { c: [0.03, 0.03, 0.03] });
  // the meridian: a marble line across the court, crossed by graduations, with bronze studs at the solstices
  k.box('marble', 0, y0, 1.6, 0.5, 0.04, 9.2, { c: P.pale });
  const nt = k.seg(22, 8);
  for (let i = 0; i < nt; i++) { const z = -2.6 + (8.6 * i) / (nt - 1); k.box('marble', 0, y0, z, i % 4 === 0 ? 2.4 : 1.1, 0.035, 0.1, { c: P.pale }); }
  for (const z of [-1.9, 1.3, 5.6]) k.cyl('bronze', 0, y0, z, 0.3, 0.3, 0.07, 8, {});
  // two hour-walls: low graduated arcs on which the shadow's edge is read
  for (const [R, hh] of [[5.9, 1.0], [8.4, 0.7]]) {
    k.torus('ashlar', 0, y0 + hh / 2, pz, R, 0, k.seg(20, 10), 4, { sq: [0.62, hh], a0: -0.92, a1: 0.92, caps: true, c: P.warm });
    k.torus('marble', 0, y0 + hh + 0.03, pz, R, 0, k.seg(20, 10), 4, { sq: [0.5, 0.06], a0: -0.9, a1: 0.9, c: P.pale });
    if (k.hi) for (let i = -6; i <= 6; i++) { const a = i * 0.14; k.box('bronze', Math.sin(a) * R, y0 + hh + 0.06, pz + Math.cos(a) * R, 0.05, 0.02, 0.5, { ry: a }); }
  }
  // the observer's stair hugging the pier, to a platform under the first string course
  const px = 2.2;
  k.box('ashlar', px, y0, pz, 1.9, 3.9, 2.6, { c: P.warm }); k.box('ashlar', px, y0 + 3.9, pz, 2.1, 0.25, 2.8, { c: P.pale, bot: true });
  stairs(k, 'ashlar', px + 0.25, y0, pz + 1.3 + 4.4, 1.2, 4.4, 3.9, 14, 0, { c: P.warm, walls: 0.6 });
  for (const s of [-1, 1]) k.box('ashlar', px + 0.95, y0 + 4.15, pz + s * 1.2, 0.2, 0.8, 0.2, {});
  // solstice fore-sights on the court's edge and marker stones at the corners
  for (const s of [-1, 1]) megalith(k, s * 4.9, 5.6, 0.7, 2.3, 0.55, { y: y0, lean: [0, 0], taper: 0.25, pack: false, seg: 4, c: P.cool });
  for (const s of [-1, 1]) megalith(k, s * 6.1, -6.1, 0.6, 1.3, 0.5, { y: y0, lean: [0, 0], pack: false, seg: 3 });
  if (k.hi) brazier(k, -3.2, y0, 5.9, 0.3, 1.0);
}

// ── IV · the stone observatory ──────────────────────────────────────────────────────────────────
export function observatory(k, d, v) {
  const y0 = terrace(k, 34, 34, 1.0);
  stairs(k, 'ashlar', 0, 0, 17 + 1.6, 7, 1.6, 1.06, 5, 0, { c: P.pale, found: 2 });
  for (const s of [-1, 1]) { plinth(k, 'ashlar', s * 4.6, 0, 17.9, 1.5, 1.9, 1.5, { found: 2 }); brazier(k, s * 4.6, 1.9, 17.9, 0.42, 1.0); }
  // inlaid rings and radial sighting lines centred under the dial
  k.torus('marble', 0, y0 + 0.02, 1.5, 14.6, 0, k.seg(40, 16), 4, { sq: [0.35, 0.05], c: P.pale });
  if (k.hi) for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; k.box('marble', Math.sin(a) * 15.5, y0, 1.5 + Math.cos(a) * 15.5, 0.14, 0.04, 1.6, { ry: a, c: P.pale }); }
  greatDial(k, { y0, zLow: 10.5, zHigh: -8.8, H: 20, th: 3.3, R: 10.6, nc: 12, arches: 2, archBay: 3.8, archH: 6.2 });
  bowl(k, -11.3, y0, -11.4, 3.1, { ry: 0 });
  horizonDrum(k, 11.4, y0, -11.2, 4.3, 5.2);
  meridianWall(k, -12.6, y0, 9.6, 9.5, 8.2, 1);
  starStair(k, 8.6, y0, 11.4, -Math.PI / 2, 2.3, 5.4, 9.2);
  // solstice obelisks at the front corners, a low parapet round the terrace
  for (const s of [-1, 1]) { k.box('marble', s * 15.6, y0, 15.6, 0.9, 5.4, 0.9, { t: 0.55, c: P.pale }); k.lathe('bronze', s * 15.6, y0 + 5.4, 15.6, [0.25, 0, 0, 0.6], 4, { flat: true, a0: Math.PI / 4, a1: Math.PI / 4 + TAU }); }
  for (const [x0, z0, x1, z1] of [[-17, -17, 17, -17], [-17, -17, -17, 17], [17, -17, 17, 17], [-17, 17, -4, 17], [4, 17, 17, 17]]) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    k.box('ashlar', (x0 + x1) / 2 * (1 - 0.3 / 17), y0, (z0 + z1) / 2 * (1 - 0.3 / 17), x0 === x1 ? 0.45 : len - 0.6, 0.85, x0 === x1 ? len - 0.6 : 0.45, { c: P.warm });
  }
  if (k.hi) { cypress(k, -15.4, y0, 2, 5.5); cypress(k, 15.4, y0, 2.5, 6); bush(k, 15.2, y0, 6, 0.6); }
}

// ── V · the great observatory ───────────────────────────────────────────────────────────────────
function miniDial(k, x, y0, z, ry, h) {
  k.push(x, y0, z, ry);
  k.push(0, 0, 0, Math.PI / 2); k.extrude('ashlar', [-1.4, 0, 1.3, 0, 1.3, h], -0.4, 0.4, { c: mix(P.warm, P.cool, k.r()) }); k.pop();
  k.beam('marble', 0, 0.08, 1.45, 0, h + 0.08, -1.3, 0.5, 0.14, { c: P.pale });
  k.push(0, h * 0.42, 0.1, 0, Math.atan2(h, 2.7));
  k.push(0, 0, 0, 0, -Math.PI / 2);
  for (const s of [-1, 1]) k.torus('marble', 0, 0, 0, 1.25, 0, k.seg(6, 3), 4, { sq: [0.14, 0.5], a0: s > 0 ? Math.PI / 2 : Math.PI + 0.35, a1: s > 0 ? Math.PI - 0.35 : Math.PI * 1.5, caps: true, c: P.pale });
  k.pop(); k.pop();
  k.box('ashlar', 0, -0.3, 0, 3.0, 0.42, 3.3, { c: P.warm });
  k.pop();
}
export function great_observatory(k, d, v) {
  const y0 = terrace(k, 56, 56, 1.5, { depth: 5 }), H = 28;
  // precinct parapet with corner pylons, and the processional stair
  for (const [x0, z0, x1, z1] of [[-28, -28, 28, -28], [-28, -28, -28, 28], [28, -28, 28, 28], [-28, 28, -6, 28], [6, 28, 28, 28]]) {
    const len = Math.hypot(x1 - x0, z1 - z0), f = 1 - 0.35 / 28;
    k.box('ashlar', (x0 + x1) / 2 * f, y0, (z0 + z1) / 2 * f, x0 === x1 ? 0.6 : len - 0.7, 1.05, x0 === x1 ? len - 0.7 : 0.6, { c: P.warm });
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.box('ashlar', sx * 26.6, 0, sz * 26.6, 3.4, 6.2, 3.4, { t: 0.82, c: P.warm }); k.box('ashlar', sx * 26.6, 6.2, sz * 26.6, 3.2, 0.4, 3.2, { c: P.pale, bot: true }); brazier(k, sx * 26.6, 6.6, sz * 26.6, 0.6, 1.2); }
  stairs(k, 'ashlar', 0, 0, 28 + 2.4, 11, 2.4, 1.56, 7, 0, { c: P.pale, found: 3 });
  // the great equinoctial dial
  greatDial(k, { y0, zLow: 9, zHigh: -18, H, th: 4.4, R: 15, nc: 16, arches: 3, archBay: 4.2, archH: 7.4, wingW: 3.4 });
  k.torus('marble', 0, y0 + 0.02, -2, 20.5, 0, k.seg(56, 20), 4, { sq: [0.45, 0.05], c: P.pale });
  if (k.hi) for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU; k.box('marble', Math.sin(a) * 21.6, y0, -2 + Math.cos(a) * 21.6, 0.16, 0.04, 1.8, { ry: a, c: P.pale }); }
  // meridian wall with twin arches; star-stairs of two azimuths
  meridianWall(k, -23, y0, -2, 15, 11.5, 2);
  starStair(k, 22.5, y0, 6.5, 0, 2.8, 10, 14.5);
  starStair(k, 17.5, y0, -22.5, Math.PI / 2 + 0.35, 2.2, 5, 7.2);
  // bowls and horizon drums
  bowl(k, -19.5, y0, 19.5, 3.9, { ry: 0.4 }); bowl(k, 20.5, y0, 20.5, 3.0, { ry: -0.5 });
  horizonDrum(k, -18.5, y0, -21, 4.8, 6.4); horizonDrum(k, -8.2, y0, -23.2, 3.0, 4.6, { ry: 1 });
  // the twelve houses: an oval of small dials round the armillary, evenly spaced, each turned toward it and cut for its
  // own slice of the sky; the slot toward the processional stair is left open as the way in
  for (let i = 0; i < 12; i++) { const a = Math.PI + ((i + 1) / 13) * TAU; miniDial(k, Math.sin(a) * 11, y0, 19.3 - Math.cos(a) * 7.5, a + Math.PI + (i - 5.5) * 0.04, 1.7 + ((i * 7) % 5) * 0.42); }
  // the armillary: a stepped round plinth, a fixed horizon ring on four bronze legs, a gold sun
  const ax = 0, az = 19.3, ay = y0 + 1.5 + 5.3;
  k.lathe('marble', ax, y0, az, [4.6, 0, 4.6, 0.5, 4.0, 0.5, 4.0, 1.0, 3.4, 1.0, 3.4, 1.5, 0, 1.5], k.seg(24, 12), { c: P.pale });
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.78; k.limb('bronze', [ax + Math.sin(a) * 2.9, y0 + 1.5, az + Math.cos(a) * 2.9], [ax + Math.sin(a) * 4.5, ay, az + Math.cos(a) * 4.5], 0.16, 0.1, 6); }
  k.torus('bronze', ax, ay, az, 4.55, 0, k.seg(36, 16), 4, { sq: [0.5, 0.16] });
  k.push(ax, ay, az, 0.3, -Math.PI / 2); k.torus('bronze', 0, 0, 0, 4.55, 0, k.seg(36, 16), 4, { sq: [0.16, 0.42] }); k.pop(); // the meridian ring
  k.rock('gold', ax, ay - 0.6, az, 1.2, 1.2, 1.2, { n: 2, amp: 0, seg: k.seg(4, 3) });
  // the moving rings: equator, ecliptic and the colure, each turning at its own pace
  const ring = (R, sq, tilt, precess, spin, m = 'bronze') => { k.group({ pivot: [ax, ay, az], tilt, precess, spin }); k.torus(m, 0, 0, 0, R, 0, k.seg(36, 16), 4, { sq }); if (k.hi) for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; k.box('gold', Math.sin(a) * R, sq[1] / 2, Math.cos(a) * R, 0.14, 0.05, sq[0] + 0.06, { ry: a }); } k.endGroup(); };
  ring(4.15, [0.36, 0.14], 0.66, 0.05, 0.11);
  ring(3.7, [0.3, 0.12], 1.07, -0.08, 0.07, 'patina');
  ring(3.25, [0.12, 0.3], Math.PI / 2, 0.14, 0, 'bronze');
  // the star tower: a round keep with a slotted bronze dome
  const tx = 20.5, tz = -8;
  k.lathe('ashlar', tx, y0 - 0.4, tz, [4.6, 0, 4.4, 1.2, 4.0, 1.2, 3.6, 13.5, 3.9, 13.8, 3.9, 14.4, 3.5, 14.4], k.seg(20, 10), { c: mix(P.warm, P.cool, 0.4) });
  k.dome('patina', tx, y0 + 14, tz, 3.5, 3.3, k.seg(20, 10), { a0: 0.16, a1: TAU - 0.16 });
  k.quad('win', [tx - 0.5, y0 + 14.1, tz + 3.52], [tx + 0.5, y0 + 14.1, tz + 3.52], [tx + 0.3, y0 + 16.9, tz + 1.3], [tx - 0.3, y0 + 16.9, tz + 1.3], { c: P.hollow });
  k.push(tx, y0, tz, Math.PI); k.arch('ashlar', 0, 0, 4.3, 2.6, 3.4, 0.5, 1.3, 2.4, { c: P.pale }); k.quad('win', [-0.65, 0, 4.2], [0.65, 0, 4.2], [0.65, 1.9, 4.2], [-0.65, 1.9, 4.2], { c: P.lampDim }); k.pop();
  if (k.hi) for (let i = 0; i < 5; i++) { const a = 1 + i * 1.1; k.quad('win', [tx + Math.sin(a - 0.07) * 3.86, y0 + 4 + i * 1.9, tz + Math.cos(a - 0.07) * 3.86], [tx + Math.sin(a + 0.07) * 3.86, y0 + 4 + i * 1.9, tz + Math.cos(a + 0.07) * 3.86], [tx + Math.sin(a + 0.07) * 3.82, y0 + 5.3 + i * 1.9, tz + Math.cos(a + 0.07) * 3.82], [tx + Math.sin(a - 0.07) * 3.82, y0 + 5.3 + i * 1.9, tz + Math.cos(a - 0.07) * 3.82], { c: P.lamp }); }
  if (k.hi) { for (const [x, z, h] of [[-25, 9, 7], [-25, 13, 6], [25, -15, 7.5], [12, 25.5, 5], [-12, 25.5, 5.5]]) cypress(k, x, y0, z, h); }
}
