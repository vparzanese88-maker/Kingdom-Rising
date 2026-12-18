// STRUCTURES · architectural vocabulary built on the geometry kit: column orders, stepped platforms, stairs,
// entablatures, pediments, roofs, doors, windows, megaliths, statues and the small props that give human scale.
// Every helper takes the Kit first and works in the kit's current transform.
import { shade, mix, rgb } from './kit.js';

const O = Object.freeze({});
const TAU = Math.PI * 2;

/** Tints (sRGB hex) that multiply the material albedo. Near-white = "as the material comes". */
export const P = {
  // stone weathering
  warm: 0xf0e4cf, cool: 0xd9dde0, lichen: 0xc4c7a0, moss: 0x8f9a6a, soot: 0x5a5048, damp: 0x9a948a, dark: 0x6f6a64, pale: 0xfff8ea,
  // paint and dye
  // (mineral pigments as they look after some seasons of sun: rich but chalky, never the saturation of new dye)
  ochre: 0xc08a46, madder: 0x9a4134, indigo: 0x3a5280, saffron: 0xd6a23e, teal: 0x3d8580, cream: 0xf0e4cc, rose: 0xd0a08e,
  egypt: 0x4a7196, cinnabar: 0xb04a34, verd: 0x5a9282, purple: 0x6a4374, black: 0x2e2a27,
  // organic
  terracotta: 0xd9825a, woodDark: 0x7a5a42, woodPale: 0xd9b88e, woodGrey: 0xa39a8c, hideA: 0xc09a70, hideB: 0x94704c, hideC: 0xdcc09a,
  straw: 0xe6cf8a, strawOld: 0xb09a68, reed: 0xbfae78, green: 0x7fae52, greenDark: 0x41703a, olive: 0x8a9a62, cypress: 0x2f5234,
  earth: 0x9a7a58,
  // light (linear multipliers for the self-lit materials)
  lamp: [1, 0.86, 0.62], lampDim: [0.4, 0.33, 0.24], hollow: [0.16, 0.14, 0.12], ember: [1, 0.55, 0.2], flame: [1, 0.8, 0.45],
  aether: [0.5, 0.95, 1.3], aetherHot: [0.9, 1.25, 1.4], aetherDeep: [0.25, 0.55, 1.2], sunGold: [1.3, 1.0, 0.45],
};

// ── columns ─────────────────────────────────────────────────────────────────────────────────────
/**
 * A column standing on y. h total height, r lower shaft radius. order: 'doric' | 'ionic' | 'corinth' | 'post' | 'aether'.
 * o: {c, cCap (capital tint), capMat}
 */
export function column(k, mat, x, y, z, h, r, order = 'doric', o = O) {
  // monumental shafts (temple and stoa scale) are fluted: 12 Doric / 14 Ionic and Corinthian channels with sharp
  // arrises (fewer than in stone, enough to read at city distance); house-scale columns keep 14 plain facets (the far
  // LOD 6) so a city of porches stays cheap
  const mono = k.hi && r >= 0.36 && order !== 'post' && order !== 'aether';
  const seg = k.hi ? (order === 'post' ? 8 : mono ? (order === 'doric' ? 24 : 28) : 14) : 6;
  // a monumental shaft of coursed 'ashlar' would show brick joints: it is drums of stuccoed limestone instead (both LODs)
  const stucco = mat === 'ashlar' && r >= 0.36 && order !== 'post' && order !== 'aether';
  const c = stucco ? mix(o.c, 0xeadfc8, 0.5) : o.c;
  if (stucco) mat = 'marble';
  if (k.lod >= 2 && order !== 'aether' && order !== 'post') { // the farthest LOD: a tapering six-sided shaft under its abacus
    const capH = order === 'corinth' ? r * 2.1 : r * 0.95;
    k.cyl(mat, x, y, z, r * 1.08, r * 0.86, h - capH * 0.4, 6, { c, capT: false });
    k.box(o.capMat || mat, x, y + h - capH * 0.4, z, r * 2.7, capH * 0.4, r * 2.7, { c: o.cCap ?? c });
    return;
  }
  if (order === 'post') { // plain timber or stone post with a bracket block
    k.cyl(mat, x, y, z, r, r * 0.9, h - r * 0.8, seg, { c, capT: false });
    k.box(o.capMat || mat, x, y + h - r * 0.8, z, r * 3, r * 0.8, r * 3, { c: o.cCap ?? c });
    return;
  }
  const baseH = order === 'doric' ? 0 : r * 0.55, capH = order === 'corinth' ? r * 2.1 : order === 'aether' ? r * 2.4 : r * 0.95;
  const sh = h - baseH - capH, top = order === 'doric' ? 0.78 : 0.84;
  if (baseH) {
    k.box(mat, x, y, z, r * 2.7, baseH * 0.35, r * 2.7, { c });
    // the far LOD keeps the plinth and a plain drum for the mouldings (a pixel or two at the distances it is seen from)
    if (k.hi) k.lathe(mat, x, y + baseH * 0.35, z, [r * 1.3, 0, r * 1.36, baseH * 0.2, r * 1.1, baseH * 0.38, r * 1.18, baseH * 0.52, r, baseH * 0.65], k.seg(12, 6), { c, smooth: true });
    else k.lathe(mat, x, y + baseH * 0.35, z, [r * 1.25, 0, r * 1.05, baseH * 0.65], 6, { c });
  }
  // shaft with entasis (the swell a third of the way up). One colour for the whole shaft: lathe colours are per
  // profile segment, so a darker foot painted a hard two-tone band across every colonnade; smooth blends the profile
  // normal across the entasis station for the same reason (the tapering upper drum would catch more sky).
  k.lathe(mat, x, y + baseH, z, k.hi ? [r, 0, r * 0.985, sh * 0.35, r * top, sh] : [r, 0, r * top, sh], seg, { c, smooth: mono, flat: order !== 'aether', flute: mono ? (order === 'doric' ? 0.07 : 0.09) : 0 });
  const cy = y + baseH + sh, cc = o.cCap ?? c, cm = o.capMat || mat;
  if (order === 'doric') {
    if (mono) { // the necking groove and the annulets under the echinus
      k.cyl(cm, x, cy - capH * 0.32, z, r * top * 0.97, r * top * 0.97, capH * 0.05, 12, { c: shade(cc, 0.6), capT: false });
      k.cyl(cm, x, cy + capH * 0.02, z, r * top * 1.06, r * top * 1.06, capH * 0.1, 12, { c: shade(cc, 0.92), capT: false });
    }
    k.lathe(cm, x, cy, z, [r * top, 0, r * top * 1.04, capH * 0.12, r * 1.28, capH * 0.55], k.seg(12, 6), { c: cc, smooth: true });
    k.box(cm, x, cy + capH * 0.55, z, r * 2.75, capH * 0.45, r * 2.75, { c: cc });
  } else if (order === 'ionic') {
    k.lathe(cm, x, cy, z, [r * top, 0, r * 1.05, capH * 0.35], k.seg(10, 6), { c: cc });
    if (k.hi) for (const s of [-1, 1]) { // volutes: scrolls lying front-to-back at each side
      k.push(x + s * r * 1.12, cy + capH * 0.42, z, 0, Math.PI / 2);
      k.cyl(cm, 0, -r * 1.15, 0, r * 0.42, r * 0.42, r * 2.3, 8, { c: cc, capB: true });
      k.pop();
    }
    k.box(cm, x, cy + capH * 0.62, z, r * 2.9, capH * 0.38, r * 2.6, { c: cc });
  } else if (order === 'corinth') {
    if (k.hi) k.lathe(cm, x, cy, z, [r * top, 0, r * 0.95, capH * 0.12, r * 0.9, capH * 0.3, r * 1.25, capH * 0.5, r * 0.98, capH * 0.52, r * 1.42, capH * 0.86], k.seg(10, 6), { c: cc });
    else k.lathe(cm, x, cy, z, [r * top, 0, r * 1.0, capH * 0.45, r * 1.42, capH * 0.86], 6, { c: cc }); // the bell alone
    k.box(cm, x, cy + capH * 0.86, z, r * 2.95, capH * 0.14, r * 2.95, { c: cc });
  } else { // aether: gold collar under a crystal bud
    k.lathe('gold', x, cy, z, [r * top, 0, r * 1.2, capH * 0.12, r * 1.2, capH * 0.22, r * 0.8, capH * 0.3], 8, {});
    k.crystal('crystal', x, cy + capH * 0.25, z, r * 0.95, capH * 0.75, { c: P.aether });
  }
}
/** n columns evenly spaced from (x0,z0) to (x1,z1), both ends included. */
export function colonnade(k, mat, x0, z0, x1, z1, n, y, h, r, order, o = O) {
  for (let i = 0; i < n; i++) { const t = n === 1 ? 0.5 : i / (n - 1); column(k, mat, x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t, h, r, order, o); }
}

// ── platforms and stairs ────────────────────────────────────────────────────────────────────────
/** Stepped platform (crepidoma). The TOP is w × d; each lower step is `tr` wider all round. Returns the top y. o: {c, found} */
export function stepped(k, mat, x, y, z, w, d, n, sh = 0.3, tr = 0.4, o = O) {
  const N = k.hi ? n : Math.min(n, 2), H = n * sh;
  for (let i = 0; i < N; i++) {
    const e = (N - 1 - i) * tr * (n / N), y0 = y + (i * H) / N, f = i === 0 ? (o.found ?? 0) : 0;
    // the lower steps darker with rain-splash, earth and lichen; the treads paler where feet have worn them
    const wt = N > 1 ? 1 - i / (N - 1) : 0, c = wt > 0 ? mix(o.c, mix(P.damp, P.lichen, 0.3), 0.35 * wt) : o.c;
    k.box(mat, x, y0 - f, z, w + 2 * e, H / N + f, d + 2 * e, { c, cTop: o.cTop ?? (k.hi ? mix(o.c, P.pale, 0.35) : undefined) });
  }
  return y + H;
}
/**
 * A straight flight of n steps. (x,y,z) is the centre of its bottom edge; it climbs `rise` over `run` toward local −Z
 * (turn it with ry). o: {c, found (extend below y), walls: height of side parapets, wallMat, open (no solid mass below)}
 */
export function stairs(k, mat, x, y, z, w, run, rise, n, ry = 0, o = O) {
  k.push(x, y, z, ry);
  const N = k.hi ? n : Math.max(2, Math.ceil(n / 4)), tr = run / N, rs = rise / N, f = o.found ?? 0;
  for (let i = 0; i < N; i++) {
    if (o.open) k.box(mat, 0, i * rs, -(i + 0.5) * tr, w, rs, tr * 1.15, { c: o.c, bot: true });
    else k.box(mat, 0, -f, -(i + 0.5) * tr, w, (i + 1) * rs + f, tr, { c: o.c });
  }
  if (o.walls) {
    const wm = o.wallMat || mat, wt = 0.32;
    for (const s of [-1, 1]) {
      const xs = s * (w / 2 + wt / 2);
      // sloping parapet: a wedge under a coping
      k.push(xs, 0, 0, Math.PI / 2);
      k.extrude(wm, [0, -f, run, -f, run, rise + o.walls, 0, o.walls], -wt / 2, wt / 2, { c: o.c });
      k.pop();
    }
  }
  k.pop();
}
/** Wall with visible coursing: n stacked courses with small tint and inset variation. o: {c, t (top scale), bat (inset per course)} */
export function courses(k, mat, x, y, z, w, h, d, n, o = O) {
  const N = k.hi ? n : Math.max(1, Math.ceil(n / 3)), ch = h / N, t = o.t ?? 1;
  for (let i = 0; i < N; i++) {
    const s0 = 1 + (t - 1) * (i / N), s1 = 1 + (t - 1) * ((i + 1) / N), ins = k.hi ? k.rr(0, 0.035) : 0;
    k.box(mat, x, y + i * ch, z, w * s0 - ins, ch, d * s0 - ins, { c: o.c, t: s1 / s0, noTop: i < N - 1 && !k.hi ? true : false });
  }
}

// ── entablature, pediment, roofs ────────────────────────────────────────────────────────────────
/** Architrave + frieze + cornice over a w × d rectangle, bottom at y, total height h. Returns top y. o: {c, cFrieze, ov, tri (triglyph spacing)} */
export function entab(k, mat, x, y, z, w, d, h, o = O) {
  const a = h * 0.36, f = h * 0.4, co = h * 0.24, ov = o.ov ?? h * 0.22, big = k.hi && h >= 0.9;
  k.box(mat, x, y, z, w, a, d, { c: o.c, noTop: true });
  if (big) {
    // the architrave: three stepped fasciae for the Ionic look (no triglyphs), a taenia band on top for both
    if (!o.tri) for (let i = 1; i <= 2; i++) k.box(mat, x, y + a * (i / 3), z, w + 0.05 * i, a / 3, d + 0.05 * i, { c: shade(o.c, 1 - 0.03 * i), noTop: true });
    k.box(mat, x, y + a - 0.08, z, w + 0.12, 0.1, d + 0.12, { c: shade(o.c, 1.04), bot: true });
  }
  k.box(mat, x, y + a, z, w - 0.06, f, d - 0.06, { c: o.cFrieze ?? o.c, noTop: true });
  if (k.hi && o.tri) {
    // triglyphs (with their dark channels) over every column and between, metopes carved in relief on the two fronts
    const tc = o.cTri ?? shade(o.cFrieze ?? 0xffffff, 0.8), gc = shade(tc, 0.55), rc = o.cMetope ?? 0xfff4e2, tw = o.tri * 0.3;
    const nx = Math.max(2, Math.round(w / o.tri)), nz = Math.max(2, Math.round(d / o.tri));
    for (let i = 0; i <= nx; i++) for (const s of [-1, 1]) {
      const tx = x - w / 2 + (w * i) / nx, tz = z + s * (d / 2);
      k.box(mat, tx, y + a, tz, tw, f, 0.12, { c: tc, noTop: true });
      if (big) for (const g of [-1, 1]) k.box(mat, tx + g * tw * 0.17, y + a + f * 0.06, tz + s * 0.065, tw * 0.1, f * 0.82, 0.02, { c: gc, noTop: true });
      if (big && i < nx && (s > 0 || nx <= 10)) relief(k, mat, tx + w / nx / 2, y + a + f * 0.1, tz, (w / nx - tw) * 0.62, f * 0.78, s > 0 ? 0 : Math.PI, i, rc);
    }
    for (let i = 1; i < nz; i++) for (const s of [-1, 1]) k.box(mat, x + s * (w / 2), y + a, z - d / 2 + (d * i) / nz, 0.12, f, tw, { c: tc, noTop: true });
  } else if (big && o.frieze !== false) {
    // a continuous Ionic frieze: a procession in low relief along the front (scenes spaced out on long fronts)
    const n = Math.max(3, Math.min(12, Math.round(w / (f * 1.1)))), rc = o.cMetope ?? 0xfff4e2, pw = Math.min(w / n, f * 1.6);
    for (let i = 0; i < n; i++) relief(k, mat, x - w / 2 + (w * (i + 0.5)) / n, y + a + f * 0.1, z + d / 2 - 0.03, pw * 0.8, f * 0.8, 0, i + 3, rc);
  }
  // the cornice with its shadowed soffit (mutules), and the sima gutter with lion-head spouts along the flanks
  k.box(mat, x, y + a + f, z, w + 2 * ov, co, d + 2 * ov, { c: o.c, bot: true });
  if (big) {
    k.box(mat, x, y + a + f - 0.07, z, w + 2 * ov - 0.25, 0.07, d + 2 * ov - 0.25, { c: shade(o.c, 0.55), bot: true, noTop: true });
    const sy = y + a + f + co, sc = o.cSima ?? o.cFrieze ?? o.c;
    for (const s of [-1, 1]) {
      k.box(mat, x + s * (w / 2 + ov - 0.06), sy, z, 0.12, co * 0.45, d + 2 * ov, { c: sc });
      const nl = Math.max(2, Math.round(d / 3.2));
      for (let i = 0; i < nl; i++) k.box(mat, x + s * (w / 2 + ov + 0.03), sy + co * 0.06, z - d / 2 + (d * (i + 0.5)) / nl, 0.22, co * 0.3, 0.22, { c: shade(o.c, 0.9) });
    }
  }
  return y + h;
}
/**
 * A panel of low relief in a frieze or metope: one to three figures suggested by a few massy shapes (combat, a rider,
 * a procession, one standing over the fallen) — at a distance, the play of light and shadow that carving makes.
 * (x,y,z): bottom centre on the face; faces +Z, then turned by ry.
 */
export function relief(k, mat, x, y, z, w, h, ry, seed, c = 0xfff4e2) {
  k.push(x, y, z, ry);
  const v = Math.imul(seed + 1, 2654435761) >>> 30, d = Math.min(0.14, w * 0.12);
  const body = (bx, bh, lean, s) => { // a draped body, a head, a reaching arm
    k.box(mat, bx, 0, d / 2, w * 0.2 * s, bh * 0.78, d, { c, t: [0.75, 1], lean: [lean * bh * 0.25, 0] });
    k.box(mat, bx + lean * bh * 0.3, bh * 0.8, d / 2, w * 0.11 * s, bh * 0.18, d * 1.1, { c });
    k.beam(mat, bx + lean * bh * 0.2, bh * 0.66, d * 0.6, bx + lean * bh * 0.2 + (lean >= 0 ? 1 : -1) * w * 0.2, bh * 0.82, d * 0.6, w * 0.05, w * 0.05, { c });
  };
  if (v === 0) { body(-w * 0.18, h, 0.5, 1); body(w * 0.18, h * 0.92, -0.45, 1); }
  else if (v === 1) { // a rider: the horse's barrel, neck and legs, the rider upon it
    k.box(mat, 0, h * 0.27, d / 2, w * 0.62, h * 0.28, d, { c });
    k.box(mat, w * 0.3, h * 0.42, d / 2, w * 0.12, h * 0.34, d, { c, lean: [w * 0.08, 0] });
    for (const lx of [-0.24, 0.22]) k.box(mat, w * lx, 0, d / 2, w * 0.06, h * 0.28, d, { c });
    body(-w * 0.04, h * 0.52, 0.2, 0.9);
  } else if (v === 2) { body(-w * 0.26, h, 0.2, 0.9); body(0, h * 0.97, 0.1, 0.9); body(w * 0.26, h, -0.15, 0.9); }
  else { body(-w * 0.12, h, 0.6, 1.1); k.rock(mat, w * 0.2, 0, d / 2, w * 0.38, h * 0.3, d * 1.2, { c, seg: 2, n: 2.4, amp: 0.05 }); }
  k.pop();
}
/**
 * Pediment facing +Z: triangular gable w wide, `rise` tall, front face at z. `depth` thick (extends toward −Z).
 * o: {c, cTym (tympanum paint), acro: material of the acroteria (e.g. 'gold') | false, relief: true adds sculpture hints}
 */
export function pediment(k, mat, x, y, z, w, rise, depth, o = O) {
  const hw = w / 2, rk = Math.max(0.18, rise * 0.14);
  // tympanum, recessed
  k.extrude(mat, [x - hw + rk, y, x + hw - rk, y, x, y + rise - rk * 0.6], z - depth, z - 0.25, { c: o.cTym ?? o.c, capA: false });
  // raking cornices
  const zc = z - depth / 2;
  for (const s of [-1, 1]) k.beam(mat, x + s * (hw + rk * 0.35), y + rk * 0.3, zc, x, y + rise + rk * 0.3, zc, depth + 0.2, rk, { c: o.c });
  if (k.hi && o.relief) {
    // the pedimental sculpture: a god standing at the apex, figures striding and turning to either side as the gable
    // falls, one kneeling, and reclining figures filling the angles — each sized to the room under the raking cornice
    const m = o.reliefMat || mat, rc = o.cRelief ?? 0xfff6e6, dep = Math.min(0.3, Math.max(0.16, depth * 0.3)), zf = z - 0.25 + dep / 2;
    const room = (f) => Math.max(0.2, (1 - f) * (rise - rk) * 0.94);   // height free under the cornice at fraction f of the half-width
    const fig = (fx, fh, lean, s) => {
      const bw = fh * 0.24;
      k.box(m, fx, y, zf, bw * 1.2, fh * 0.46, dep, { c: rc, t: [0.8, 0.9], lean: [lean * fh * 0.1, 0] });                                  // legs, drapery
      k.box(m, fx + lean * fh * 0.1, y + fh * 0.46, zf, bw, fh * 0.34, dep * 0.9, { c: rc, t: [1.15, 0.9], lean: [lean * fh * 0.08, 0] });   // torso
      k.rock(m, fx + lean * fh * 0.19, y + fh * 0.79, zf, fh * 0.13, fh * 0.17, dep * 0.8, { c: rc, n: 2.2, seg: 2, amp: 0.03 });            // head
      k.beam(m, fx + lean * fh * 0.12, y + fh * 0.72, zf + dep * 0.2, fx + s * fh * 0.3, y + fh * (lean ? 0.52 : 0.92), zf + dep * 0.2, fh * 0.06, fh * 0.06, { c: rc });
    };
    fig(x, room(0) * 0.86, 0, 1);
    for (const s of [-1, 1]) {
      fig(x + s * hw * 0.2, room(0.24) * 0.9, -s * 0.35, s);
      fig(x + s * hw * 0.38, room(0.44) * 0.9, s * 0.55, s);
      const kh = room(0.6);
      k.box(m, x + s * hw * 0.57, y, zf, kh * 0.55, kh * 0.42, dep, { c: rc, t: [0.7, 0.9] });                                                // kneeling
      k.rock(m, x + s * hw * 0.57 - s * kh * 0.06, y + kh * 0.4, zf, kh * 0.26, kh * 0.34, dep * 0.8, { c: rc, n: 2.2, seg: 2 });
      const rh = room(0.78);
      k.rock(m, x + s * hw * 0.78, y, zf, hw * 0.26, rh * 0.62, dep, { c: rc, n: 2.6, seg: 2, amp: 0.06 });                                   // reclining
      k.rock(m, x + s * hw * 0.69, y + rh * 0.4, zf, rh * 0.3, rh * 0.36, dep * 0.8, { c: rc, n: 2.2, seg: 2 });
    }
  }
  if (o.acro !== false) {
    const am = o.acro || mat, s = Math.max(0.3, rise * 0.22);
    k.lathe(am, x, y + rise + rk * 0.4, z - depth / 2, [s * 0.18, 0, s * 0.5, s * 0.5, s * 0.34, s * 0.9, 0, s * 1.4], 6, { flat: true });
    if (k.hi) for (const sd of [-1, 1]) k.lathe(am, x + sd * (hw - 0.1), y + rk, z - depth / 2, [s * 0.14, 0, s * 0.34, s * 0.4, 0, s * 0.95], 5, { flat: true });
  }
}
/**
 * Gable roof over a w × d rectangle whose wall-top is y. Ridge along Z (o.rot = true: along X). Returns the ridge y.
 * o: {over (eave overhang), overG (gable overhang), th, c, cBot, rot, ridge: false to omit the ridge cap, matBot}
 */
export function gable(k, mat, x, y, z, w, d, rise, o = O) {
  if (o.rot) { k.push(x, 0, z, Math.PI / 2); gable(k, mat, 0, y, 0, d, w, rise, { ...o, rot: false }); k.pop(); return y + rise; }
  const ov = o.over ?? 0.35, og = o.overG ?? 0.25, th = o.th ?? 0.16, hw = w / 2, sl = rise / hw;
  const xe = hw + ov, ye = y - ov * sl, yr = y + rise, z0 = z - d / 2 - og, z1 = z + d / 2 + og;
  const so = { c: o.c, cBot: o.cBot ?? 0x8a7460, matBot: o.matBot };
  k.slab(mat, [x - xe, ye, z0], [x - xe, ye, z1], [x, yr, z1], [x, yr, z0], th, so);
  k.slab(mat, [x + xe, ye, z1], [x + xe, ye, z0], [x, yr, z0], [x, yr, z1], th, so);
  if (o.ridge !== false && k.hi) k.beam(mat, x, yr + 0.02, z0 - 0.03, x, yr + 0.02, z1 + 0.03, 0.3, 0.16, { c: shade(o.c ?? 0xffffff, 0.82) });
  return yr;
}
/** The triangular wall under a gable roof (both ends). */
export function gableEnds(k, mat, x, y, z, w, d, rise, o = O) {
  if (o.rot) { k.push(x, 0, z, Math.PI / 2); gableEnds(k, mat, 0, y, 0, d, w, rise, { ...o, rot: false }); k.pop(); return; }
  const hw = w / 2, th = o.th ?? 0.3;
  for (const s of [-1, 1]) k.extrude(mat, [x - hw, y, x + hw, y, x, y + rise], z + s * (d / 2) - (s > 0 ? th : 0), z + s * (d / 2) + (s > 0 ? 0 : th), { c: o.c });
}
/** Hipped roof (pyramid when w ≈ d). Returns the ridge y. o: {over, th, c, cBot} */
export function hip(k, mat, x, y, z, w, d, rise, o = O) {
  if (d > w) { k.push(x, 0, z, Math.PI / 2); hip(k, mat, 0, y, 0, d, w, rise, o); k.pop(); return y + rise; }
  const ov = o.over ?? 0.35, th = o.th ?? 0.16, hw = w / 2 + ov, hd = d / 2 + ov, sl = rise / (d / 2);
  const ye = y - ov * sl, yr = y + rise, rl = Math.max(0, w / 2 - d / 2); // half ridge length
  const so = { c: o.c, cBot: o.cBot ?? 0x8a7460 };
  k.slab(mat, [x - hw, ye, z + hd], [x + hw, ye, z + hd], [x + rl, yr, z], [x - rl, yr, z], th, so);
  k.slab(mat, [x + hw, ye, z - hd], [x - hw, ye, z - hd], [x - rl, yr, z], [x + rl, yr, z], th, so);
  k.slab(mat, [x + hw, ye, z + hd], [x + hw, ye, z - hd], [x + rl, yr, z], [x + rl, yr, z], th, so);
  k.slab(mat, [x - hw, ye, z - hd], [x - hw, ye, z + hd], [x - rl, yr, z], [x - rl, yr, z], th, so);
  return yr;
}
/** Mono-pitch roof: high edge at −Z (y + rise), low edge at +Z (y). o: {over, th, c, cBot, ry} */
export function shed(k, mat, x, y, z, w, d, rise, o = O) {
  if (o.ry) { k.push(x, 0, z, o.ry); shed(k, mat, 0, y, 0, w, d, rise, { ...o, ry: 0 }); k.pop(); return; }
  const ov = o.over ?? 0.3, hw = w / 2 + ov, sl = rise / d, z0 = z - d / 2 - ov, z1 = z + d / 2 + ov;
  k.slab(mat, [x - hw, y - ov * sl, z1], [x + hw, y - ov * sl, z1], [x + hw, y + rise + ov * sl, z0], [x - hw, y + rise + ov * sl, z0], o.th ?? 0.14, { c: o.c, cBot: o.cBot ?? 0x8a7460, matBot: o.matBot });
}
/** Conical thatch (or tile, or crystal) roof with a soft bell curve and a thick, slightly ragged eave. o: {c, wob, seg, cap} */
export function cone(k, mat, x, y, z, r, h, o = O) {
  const seg = o.seg ?? k.seg(16, 8);
  k.lathe(mat, x, y, z, [r * 0.86, 0.1, r, -0.16, r * 1.01, 0.04, r * 0.6, h * 0.42, r * 0.2, h * 0.86, r * 0.07, h * 0.97, 0, h], seg, { c: o.c, smooth: true, wob: o.wob ?? 0.05, cFn: o.cFn });
}

// ── openings ────────────────────────────────────────────────────────────────────────────────────
/**
 * A doorway applied to a wall face. (x,y,z) = centre of the threshold on the wall surface; ry = outward direction.
 * o: {frame: material ('wood'), leaf: material | false (open, dark), c (frame tint), cLeaf, lit (0..1 night glow), arch}
 */
export function door(k, x, y, z, ry, w = 1.1, h = 2.05, o = O) {
  k.push(x, y, z, ry);
  const f = o.frame || 'wood', t = Math.max(0.12, w * 0.12), lit = o.lit ?? 0.22, hw = w / 2;
  k.quad('win', [-hw, 0, 0.03], [hw, 0, 0.03], [hw, h, 0.03], [-hw, h, 0.03], { c: [lit, lit * 0.85, lit * 0.6] });
  if (o.arch) { // round fanlight above
    const n = k.seg(6, 3);
    for (let i = 0; i < n; i++) { const a0 = (Math.PI * i) / n, a1 = (Math.PI * (i + 1)) / n; k.tri('win', [0, h, 0.03], [Math.cos(a0) * hw, h + Math.sin(a0) * hw, 0.03], [Math.cos(a1) * hw, h + Math.sin(a1) * hw, 0.03], { c: [lit, lit * 0.85, lit * 0.6] }); }
    if (k.hi) { k.push(0, h, 0.08, 0, -Math.PI / 2); k.torus(f, 0, 0, 0, hw + t / 2, 0, 8, 4, { sq: [t, 0.2], a0: -Math.PI / 2, a1: Math.PI / 2, c: o.c, caps: true }); k.pop(); }
  }
  if (o.leaf !== false) {
    const lm = o.leaf || 'planks';
    if (k.hi && w > 1.5) { for (const s of [-1, 1]) k.box(lm, s * hw * 0.52, 0.02, 0.05, hw * 0.94, h * 0.985, 0.07, { c: o.cLeaf }); } else k.box(lm, -hw * 0.06, 0.02, 0.05, w * 0.86, h * 0.985, 0.06, { c: o.cLeaf });
  }
  for (const s of [-1, 1]) k.box(f, s * (hw + t / 2), 0, 0.07, t, h, 0.2, { c: o.c });
  if (!o.arch) k.box(f, 0, h, 0.08, w + t * 2.6, t * 1.25, 0.24, { c: o.c });
  k.pop();
}
/**
 * A window applied to a wall face; (x,y,z) = centre of its sill line. o: {frame, c, shut (shutters), cShut, lit, arch (pointed/round head), bars}
 */
export function win(k, x, y, z, ry, w = 0.7, h = 1, o = O) {
  k.push(x, y, z, ry);
  const hw = w / 2, lit = o.lit ?? (k.r() < 0.72 ? k.rr(0.4, 1) : 0.05), c = [lit, lit * 0.88, lit * 0.66];
  k.quad('win', [-hw, 0, 0.03], [hw, 0, 0.03], [hw, h, 0.03], [-hw, h, 0.03], { c });
  if (o.arch) k.tri('win', [-hw, h, 0.03], [hw, h, 0.03], [0, h + w * (o.arch === true ? 0.9 : o.arch), 0.03], { c });
  if (k.hi) {
    const f = o.frame || 'wood';
    k.box(f, 0, -0.09, 0.06, w + 0.26, 0.09, 0.2, { c: o.c });
    if (!o.arch) k.box(f, 0, h, 0.05, w + 0.2, 0.1, 0.16, { c: o.c });
    if (o.bars) k.box(f, 0, 0, 0.04, 0.05, h, 0.04, { c: o.c });
    if (o.shut) { const sw = w * 0.5; for (const s of [-1, 1]) k.box('planks', s * (hw + sw / 2 + 0.02), 0, 0.035, sw, h, 0.05, { c: o.cShut ?? P.woodDark }); }
  }
  k.pop();
}
/** A row of n windows along a wall face from local x0 to x1 (in the frame given by px,pz,ry). */
export function winRow(k, px, y, pz, ry, x0, x1, n, w, h, o = O) {
  k.push(px, 0, pz, ry);
  for (let i = 0; i < n; i++) win(k, x0 + ((x1 - x0) * (i + 0.5)) / n, y, 0, 0, w, h, o);
  k.pop();
}

// ── megaliths and rubble ────────────────────────────────────────────────────────────────────────
/** An upright megalith, sunk into the ground, with a weathered crown and (hi) packing stones. o: {mat, n, amp, taper, ry, lean, c, pack} */
export function megalith(k, x, z, w, h, d, o = O) {
  const m = o.mat || 'megalith';
  k.rock(m, x, (o.y ?? 0) - 0.8, z, w, h + 0.8, d, {
    n: o.n ?? 5.5, amp: o.amp ?? 0.075, freq: o.freq ?? 1.35, seg: k.seg(o.seg ?? 5, 3), taper: o.taper ?? 0.14, ry: o.ry ?? 0,
    lean: o.lean ?? [k.rr(-0.06, 0.06) * h, k.rr(-0.06, 0.06) * h], c: o.c ?? mix(P.cool, P.warm, k.r()), cTop: o.cTop ?? P.pale,
  });
  if (k.hi && o.pack !== false) for (let i = 0; i < 3; i++) { const a = k.rr(0, TAU), rr = Math.max(w, d) * 0.55; k.rock('rough', x + Math.sin(a) * rr, (o.y ?? 0) - 0.12, z + Math.cos(a) * rr, k.rr(0.3, 0.6), k.rr(0.25, 0.4), k.rr(0.3, 0.5), { seg: 2, ry: a }); }
}
/** Scattered rubble / fieldstones inside radius r. o: {c, s: [min,max] size, y} */
export function rubble(k, mat, x, z, r, n, o = O) {
  const s = o.s || [0.25, 0.7], N = k.hi ? n : Math.ceil(n / 3);
  for (let i = 0; i < N; i++) {
    const a = k.rr(0, TAU), d = Math.sqrt(k.r()) * r, sz = k.rr(s[0], s[1]);
    k.rock(mat, x + Math.sin(a) * d, (o.y ?? 0) - sz * 0.2, z + Math.cos(a) * d, sz * k.rr(0.8, 1.4), sz * k.rr(0.5, 0.8), sz * k.rr(0.7, 1.2), { seg: 2, n: k.rr(2.4, 4), ry: a, c: o.c });
  }
}
/** A ring of n fieldstones of radius r around (x,z). */
export function stoneRing(k, mat, x, y, z, r, n, s = 0.4, o = O) {
  const N = k.hi ? n : Math.ceil(n / 2);
  for (let i = 0; i < N; i++) { const a = (i / N) * TAU + k.rr(-0.1, 0.1), sz = s * k.rr(0.75, 1.3); k.rock(mat, x + Math.sin(a) * r, y - sz * 0.22, z + Math.cos(a) * r, sz * 1.3, sz * 0.75, sz, { seg: 2, n: 3, ry: a, c: o.c ?? mix(P.cool, P.warm, k.r()) }); }
}

// ── props ───────────────────────────────────────────────────────────────────────────────────────
export function amphora(k, x, y, z, s = 1, o = O) {
  k.lathe('mud', x, y, z, [0.07 * s, 0, 0.2 * s, 0.22 * s, 0.25 * s, 0.48 * s, 0.19 * s, 0.72 * s, 0.08 * s, 0.86 * s, 0.11 * s, 0.96 * s, 0.06 * s, 0.94 * s], k.seg(8, 5), { c: o.c ?? mix(P.terracotta, P.ochre, k.r() * 0.5), smooth: true });
}
export function amphorae(k, x, y, z, n, spread = 0.5, o = O) {
  const N = k.hi ? n : Math.min(n, 2);
  for (let i = 0; i < N; i++) amphora(k, x + k.rr(-spread, spread), y, z + k.rr(-spread, spread), k.rr(0.8, 1.25), o);
}
export function basket(k, x, y, z, s = 1, o = O) {
  k.lathe('wattle', x, y, z, [0.2 * s, 0, 0.3 * s, 0.32 * s, 0.26 * s, 0.34 * s, 0.24 * s, 0.26 * s, 0, 0.26 * s], 8, { c: o.c ?? P.reed });
  if (o.fill) k.rock(o.fillMat || 'leaf', x, y + 0.2 * s, z, 0.44 * s, 0.22 * s, 0.44 * s, { seg: 2, c: o.fill });
}
/** A log lying on the ground along direction ry. */
export function log(k, x, y, z, len, r, ry = 0, o = O) {
  const dx = Math.sin(ry) * len / 2, dz = Math.cos(ry) * len / 2;
  k.limb(o.mat || 'bark', [x - dx, y + r, z - dz], [x + dx, y + r, z + dz], r, r * 0.92, k.seg(7, 5), { c: o.c, capT: true });
}
/** A stacked pile of logs (rows × layers). */
export function logPile(k, x, y, z, len, rows, ry = 0, o = O) {
  const r = o.r ?? 0.16; k.push(x, y, z, ry);
  for (let l = 0, n = rows; n > 0 && l < (k.hi ? 4 : 2); l++, n--) for (let i = 0; i < n; i++) log(k, (i - (n - 1) / 2) * r * 2.05, l * r * 1.75, 0, len * k.rr(0.9, 1), r * k.rr(0.85, 1.05), 0, { c: mix(P.woodDark, P.woodPale, k.r()), mat: o.mat });
  k.pop();
}
/** Squared building blocks stacked ready for use. */
export function blockStack(k, mat, x, y, z, n, s = 0.7, o = O) {
  const N = k.hi ? n : Math.min(n, 2);
  for (let i = 0; i < N; i++) { const l = Math.floor(i / 3), j = i % 3; k.box(mat, x + (j - 1) * s * 1.08 + k.rr(-0.05, 0.05), y + l * s * 0.62, z + k.rr(-0.08, 0.08), s, s * 0.6, s * k.rr(0.8, 1.1), { ry: k.rr(-0.12, 0.12), c: o.c }); }
}
export function crate(k, x, y, z, s = 0.6, o = O) { k.box('planks', x, y, z, s, s * 0.8, s, { ry: k.rr(0, 1.5), c: o.c ?? mix(P.woodDark, P.woodPale, k.r()) }); }
export function sack(k, x, y, z, s = 0.5, o = O) { k.rock('linen', x, y - 0.03, z, s, s * 0.7, s * 0.8, { seg: 2, n: 2.4, ry: k.rr(0, 3), c: o.c ?? 0xcdbd9a }); }
/** Tripod brazier with a live fire. s ≈ bowl radius. */
export function brazier(k, x, y, z, s = 0.4, h = 1.1, o = O) {
  const m = o.mat || 'bronze';
  if (k.hi) for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; k.limb(m, [x + Math.sin(a) * s * 0.9, y, z + Math.cos(a) * s * 0.9], [x + Math.sin(a) * s * 0.3, y + h, z + Math.cos(a) * s * 0.3], 0.035, 0.03, 4); }
  else k.cyl(m, x, y, z, s * 0.25, s * 0.2, h, 4);
  k.lathe(m, x, y + h - s * 0.1, z, [s * 0.2, 0, s * 0.85, s * 0.3, s, s * 0.55, s * 0.86, s * 0.5, 0, s * 0.4], k.seg(10, 6), { smooth: true });
  // the coal bed glows in the bowl; the flame itself is drawn live by the fx module (Kit.flame → fx/hearths.js)
  k.rock('fire', x, y + h + s * 0.25, z, s * 1.3, s * 0.6, s * 1.3, { seg: 2, c: P.ember, amp: 0.2 });
  k.flame(x, y + h + s * 0.35, z, s * 2.3, 1);
}
/** Post-and-rail fence from (x0,z0) to (x1,z1). o: {wattle: true for woven hurdles, c} */
export function fence(k, x0, z0, x1, z1, h = 1.1, o = O) {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / (k.hi ? 1.8 : 4))), ry = Math.atan2(x1 - x0, z1 - z0);
  for (let i = 0; i <= n; i++) { const t = i / n; k.cyl('wood', x0 + (x1 - x0) * t, -0.2, z0 + (z1 - z0) * t, 0.06, 0.05, h + 0.2 + k.rr(0, 0.1), 5, { c: o.c ?? P.woodGrey }); }
  if (o.wattle) k.box('wattle', (x0 + x1) / 2, 0.08, (z0 + z1) / 2, 0.07, h * 0.82, len, { ry, c: o.cW ?? P.reed });
  else for (const yy of [h * 0.45, h * 0.85]) k.beam('wood', x0, yy, z0, x1, yy, z1, 0.07, 0.05, { c: o.c ?? P.woodGrey });
}
/** A dry-stone wall of rounded stones. */
export function drystone(k, mat, x0, z0, x1, z1, h = 1, th = 0.6, o = O) {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / (k.hi ? 1.7 : 5))), ry = Math.atan2(x1 - x0, z1 - z0);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    k.rock(mat, x0 + (x1 - x0) * t, -0.25, z0 + (z1 - z0) * t, th * k.rr(0.9, 1.2), h * k.rr(0.9, 1.15) + 0.25, (len / n) * 1.12, { ry, n: 4, amp: 0.13, seg: k.seg(3, 2), freq: 2.6, c: o.c ?? mix(P.cool, P.warm, k.r()), cTop: P.pale });
  }
}
export function bush(k, x, y, z, r, o = O) { k.rock('leaf', x, y - r * 0.15, z, r * 2, r * k.rr(1.1, 1.5), r * 2, { n: 2.2, amp: 0.22, freq: 2.4, seg: k.seg(3, 2), c: o.c ?? mix(P.green, P.greenDark, k.r()), cTop: 0xffffd0 }); }
export function cypress(k, x, y, z, h, o = O) {
  k.cyl('bark', x, y, z, h * 0.035, h * 0.03, h * 0.16, 5, {});
  k.lathe('leaf', x, y + h * 0.1, z, [h * 0.05, 0, h * 0.13, h * 0.16, h * 0.12, h * 0.45, h * 0.06, h * 0.75, 0, h * 0.9], k.seg(8, 5), { c: o.c ?? P.cypress, smooth: true, wob: 0.12 });
}
export function smallTree(k, x, y, z, h, o = O) {
  k.limb('bark', [x, y, z], [x + k.rr(-0.2, 0.2), y + h * 0.5, z + k.rr(-0.2, 0.2)], h * 0.06, h * 0.035, 5);
  const n = k.hi ? 3 : 1;
  for (let i = 0; i < n; i++) k.rock(o.mat || 'leaf', x + k.rr(-0.25, 0.25) * h, y + h * k.rr(0.45, 0.62), z + k.rr(-0.25, 0.25) * h, h * k.rr(0.5, 0.75), h * k.rr(0.35, 0.5), h * k.rr(0.5, 0.75), { n: 2.2, amp: 0.25, freq: 2.2, seg: k.seg(3, 2), c: o.c ?? mix(P.olive, P.greenDark, k.r()), cTop: 0xffffd8 });
}
/** Pole with a hanging cloth banner. */
export function banner(k, x, y, z, h, c, o = O) {
  k.cyl('wood', x, y, z, 0.07, 0.05, h, 5, { c: P.woodDark });
  k.beam('wood', x, y + h * 0.96, z, x + h * 0.26, y + h * 0.96, z, 0.05, 0.05, { c: P.woodDark });
  k.slab(o.mat || 'linen', [x + 0.03, y + h * 0.5, z], [x + h * 0.25, y + h * 0.54, z + 0.05], [x + h * 0.25, y + h * 0.95, z], [x + 0.03, y + h * 0.95, z], 0.03, { c, cBot: c, cEdge: c });
}
/** A cloth awning on two front poles projecting from a wall face at (x,y,z) facing ry. */
export function awning(k, x, y, z, ry, w, proj, c, o = O) {
  k.push(x, y, z, ry);
  k.slab(o.mat || 'linen', [-w / 2, -proj * 0.35, proj], [w / 2, -proj * 0.35, proj], [w / 2, 0, 0], [-w / 2, 0, 0], 0.04, { c, cBot: shade(c, 0.75), cEdge: c });
  if (k.hi && o.poles !== false) for (const s of [-1, 1]) k.cyl('wood', s * (w / 2 - 0.08), -y, proj - 0.08, 0.04, 0.04, y - proj * 0.35, 4, { c: P.woodDark });
  k.pop();
}
/** A market stall: counter, goods and a dyed awning. */
export function stall(k, x, y, z, ry, w, c) {
  k.push(x, y, z, ry);
  k.box('planks', 0, 0, 0, w, 0.85, 0.9, { c: mix(P.woodDark, P.woodPale, k.r()) });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl('wood', sx * (w / 2 - 0.06), 0, sz * 0.75, 0.045, 0.04, sz > 0 ? 2.0 : 2.5, 4, { c: P.woodDark });
  k.slab('linen', [-w / 2 - 0.15, 1.98, 0.95], [w / 2 + 0.15, 1.98, 0.95], [w / 2 + 0.15, 2.52, -0.9], [-w / 2 - 0.15, 2.52, -0.9], 0.04, { c, cBot: shade(c, 0.7), cEdge: c });
  if (k.hi) {
    for (let i = 0; i < 3; i++) { const gx = (i - 1) * w * 0.3; if (k.chance(0.5)) basket(k, gx, 0.85, 0, 0.7, { fill: k.pick([0xc94a3a, 0xe0b040, 0x7a9a3a, 0x8a4a8a]), fillMat: 'linen' }); else amphora(k, gx, 0.85, 0, 0.55); }
  }
  k.pop();
}
/** A glowing lamp orb (aether age). */
export function orb(k, x, y, z, r, c = P.aether) { k.rock('glow', x, y - r, z, r * 2, r * 2, r * 2, { n: 2, amp: 0, seg: 2, c }); }
/** A cluster of crystals splaying out of the ground. o: {c, glow: add an inner glow core, mat} */
export function crystals(k, x, y, z, r, h, n, o = O) {
  const N = k.hi ? n : Math.max(1, Math.ceil(n / 2)), m = o.mat || 'crystal';
  for (let i = 0; i < N; i++) {
    const a = k.rr(0, TAU), d = i === 0 ? 0 : k.rr(0.3, 1) * r, hh = h * (i === 0 ? 1 : k.rr(0.35, 0.8)), tilt = i === 0 ? k.rr(0, 0.12) : k.rr(0.2, 0.6);
    k.crystal(m, x + Math.sin(a) * d * 0.6, y - 0.2, z + Math.cos(a) * d * 0.6, r * k.rr(0.22, 0.36) * (hh / h + 0.4), hh, { ry: a, rx: tilt, c: o.c ?? mix(P.aether, P.aetherDeep, k.r()) });
  }
  if (o.glow !== false) k.crystal('glow', x, y, z, r * 0.16, h * 0.82, { c: o.cGlow ?? P.aether });
}

// ── statues ─────────────────────────────────────────────────────────────────────────────────────
/**
 * A standing human figure of total height h facing +Z, feet at (x,y,z). Cast in `mat`.
 * o: {pose: 'spear' | 'torch' | 'orator' | 'archer', spread (half distance between the feet as a fraction of h), c,
 *     cloak: material | false, crown: material | false, shield: material | false, attr: material of the held attribute}
 */
export function figure(k, mat, x, y, z, h, o = O) {
  const c = o.c, sp = (o.spread ?? 0.045) * h, seg = k.seg(8, 5), pose = o.pose || 'spear', attr = o.attr || mat;
  k.push(x, y, z);
  const hipY = h * 0.5, shY = h * 0.81;
  for (const s of [-1, 1]) { // legs: thigh, shin, foot
    const kx = s * sp * 0.85, fx = s * sp;
    k.limb(mat, [s * h * 0.05, hipY, 0], [kx, h * 0.27, h * 0.012 * s], h * 0.058, h * 0.044, seg, { c });
    k.limb(mat, [kx, h * 0.27, h * 0.012 * s], [fx, h * 0.035, 0], h * 0.044, h * 0.03, seg, { c });
    k.rock(mat, fx, 0, h * 0.03, h * 0.06, h * 0.04, h * 0.14, { seg: 2, n: 3, c, amp: 0.02 });
  }
  // kilt / tunic skirt, torso, neck, head
  k.lathe(mat, 0, hipY - h * 0.1, 0, [h * 0.105 + sp * 0.5, 0, h * 0.085, h * 0.12, h * 0.07, h * 0.14], seg, { c, sz: 0.72 });
  k.lathe(mat, 0, hipY, 0, [h * 0.078, 0, h * 0.068, h * 0.09, h * 0.098, h * 0.26, h * 0.1, h * 0.3, h * 0.04, h * 0.335], seg, { c, sz: 0.62, smooth: true });
  k.cyl(mat, 0, h * 0.83, 0, h * 0.028, h * 0.026, h * 0.04, 6, { c });
  k.rock(mat, 0, h * 0.86, h * 0.004, h * 0.095, h * 0.125, h * 0.11, { n: 2.3, amp: 0.02, seg: k.seg(3, 2), c });
  const arm = (s, ex, ey, ez, hx, hy, hz) => {
    const S = [s * h * 0.105, shY, 0], E = [s * ex * h, ey * h, ez * h], H = [s * hx * h, hy * h, hz * h];
    k.limb(mat, S, E, h * 0.036, h * 0.03, seg, { c }); k.limb(mat, E, H, h * 0.03, h * 0.022, seg, { c });
    k.rock(mat, H[0], H[1] - h * 0.018, H[2], h * 0.04, h * 0.04, h * 0.04, { seg: 2, n: 2.4, amp: 0.02, c });
    return H;
  };
  let R, L;
  if (pose === 'torch') { // right arm raised high holding a fire-bowl, left arm low holding a spear
    R = arm(1, 0.15, 0.93, 0.02, 0.13, 1.07, 0.03);
    L = arm(-1, 0.15, 0.66, 0.03, 0.17, 0.54, 0.09);
    k.lathe(attr, R[0], R[1], R[2], [h * 0.012, 0, h * 0.016, h * 0.05, h * 0.05, h * 0.085, h * 0.058, h * 0.11, 0, h * 0.1], seg, {});
    k.rock('fire', R[0], R[1] + h * 0.1, R[2], h * 0.085, h * 0.05, h * 0.085, { seg: 2, c: P.ember, amp: 0.2 });
    k.flame(R[0], R[1] + h * 0.11, R[2], h * 0.15, 2);
    k.limb(attr, [L[0], 0.02 * h, L[2]], [L[0], h * 1.02, L[2]], h * 0.011, h * 0.009, 5);
    k.lathe(attr, L[0], h * 1.02, L[2], [h * 0.012, 0, h * 0.026, h * 0.03, 0, h * 0.1], 4, { flat: true });
  } else if (pose === 'orator') {
    R = arm(1, 0.16, 0.74, 0.1, 0.1, 0.86, 0.2);
    L = arm(-1, 0.14, 0.66, 0.02, 0.13, 0.52, 0.06);
  } else if (pose === 'archer') {
    L = arm(-1, 0.2, 0.8, 0.14, 0.24, 0.82, 0.3);
    R = arm(1, 0.2, 0.78, -0.04, 0.06, 0.8, 0.06);
    k.push(L[0], L[1], L[2] - h * 0.2, 0, 0, Math.PI / 2); k.torus(attr, 0, 0, 0, h * 0.2, h * 0.008, 8, 4, { a0: -0.9, a1: 0.9 }); k.pop();
  } else { // spear and shield
    R = arm(1, 0.17, 0.72, 0.06, 0.2, 0.78, 0.14);
    L = arm(-1, 0.16, 0.66, 0.05, 0.17, 0.6, 0.13);
    k.limb(attr, [R[0], 0.02 * h, R[2] + h * 0.02], [R[0], h * 1.1, R[2] - h * 0.02], h * 0.011, h * 0.009, 5);
    k.lathe(attr, R[0], h * 1.1, R[2] - h * 0.02, [h * 0.012, 0, h * 0.028, h * 0.03, 0, h * 0.11], 4, { flat: true });
    if (o.shield !== false) { k.push(L[0] - h * 0.02, L[1] + h * 0.03, L[2] + h * 0.03, -0.35, Math.PI / 2); k.lathe(o.shield || attr, 0, 0, 0, [h * 0.14, 0, h * 0.12, h * 0.022, h * 0.03, h * 0.04, 0, h * 0.04], k.seg(12, 6), { smooth: true }); k.pop(); }
  }
  if (o.cloak !== false) { // cloak hanging from the shoulders
    const cm = o.cloak || mat;
    k.slab(cm, [-h * 0.12, h * 0.36, -h * 0.1], [h * 0.12, h * 0.36, -h * 0.1], [h * 0.1, shY + h * 0.01, -h * 0.045], [-h * 0.1, shY + h * 0.01, -h * 0.045], h * 0.012, { c: o.cCloak ?? c, cBot: o.cCloak ?? c, cEdge: o.cCloak ?? c });
  }
  if (o.crown) { // radiate crown
    const n = k.hi ? 9 : 5;
    for (let i = 0; i < n; i++) { const a = (i / (n - 1) - 0.5) * 2.6; k.limb(o.crown, [Math.sin(a) * h * 0.045, h * 0.955, Math.cos(a) * h * 0.02 - h * 0.01], [Math.sin(a) * h * 0.12, h * 1.0 + Math.cos(a) * h * 0.035, -h * 0.01], h * 0.009, 0.001, 4); }
  } else if (o.crest !== false && pose === 'spear') { // helmet crest
    k.push(0, h * 0.925, 0, 0, 0, Math.PI / 2); k.torus(mat, 0, 0, 0, h * 0.075, 0, k.seg(8, 4), 4, { sq: [h * 0.05, h * 0.014], a0: 0.25, a1: 2.7, c, caps: true }); k.pop();
  }
  k.pop();
}

/** A weathered plinth block with base and cap mouldings. Returns the top y. */
export function plinth(k, mat, x, y, z, w, h, d, o = O) {
  k.box(mat, x, y - (o.found ?? 0), z, w * 1.14, h * 0.16 + (o.found ?? 0), d * 1.14, { c: o.c });
  k.box(mat, x, y + h * 0.16, z, w, h * 0.7, d, { c: o.c });
  k.box(mat, x, y + h * 0.86, z, w * 1.1, h * 0.14, d * 1.1, { c: o.c, bot: true });
  return y + h;
}
/** Low parapet / kerb around a rectangle. o: {gap: [side, centre, width] one opening; c} */
export function kerb(k, mat, x, y, z, w, d, h, th, o = O) {
  for (const s of [-1, 1]) {
    k.box(mat, x, y, z + s * (d / 2 - th / 2), w, h, th, { c: o.c });
    k.box(mat, x + s * (w / 2 - th / 2), y, z, th, h, d - th * 2, { c: o.c });
  }
}
/** Crenellations along a straight wall-top from (x0,z0) to (x1,z1). */
export function merlons(k, mat, x0, z0, x1, z1, y, o = O) {
  const len = Math.hypot(x1 - x0, z1 - z0), sp = o.sp ?? 1.6, n = Math.max(1, Math.round(len / sp)), ry = Math.atan2(x1 - x0, z1 - z0);
  if (!k.hi) { k.box(mat, (x0 + x1) / 2, y, (z0 + z1) / 2, o.th ?? 0.5, (o.h ?? 0.9) * 0.6, len, { ry, c: o.c }); return; }
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; k.box(mat, x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t, o.th ?? 0.5, o.h ?? 0.9, (len / n) * 0.55, { ry, c: o.c }); }
}
export { rgb, mix, shade };
