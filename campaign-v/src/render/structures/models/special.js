// STRUCTURES · things not built by mortal hands in the ordinary way: the god's monument, old ruins, and two utility models.
import { P, mix, shade, rgb, rubble, megalith, door, win, gable, gableEnds, bush, column, banner } from '../archkit.js';
import { GOD_BY_ID } from '../../../sim/data/gods.js';
import { pad } from './early.js';

const TAU = Math.PI * 2;
const circ = (cx, cy, r, a0 = 0, a1 = TAU, n = 14) => { const p = []; for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return p; };
/** God sigils as polylines in a box x ∈ [−1,1], y ∈ [0,4]. Original glyphs drawn from each god's attribute. */
const SIGILS = {
  zeus: () => [[[0.55, 4], [-0.45, 2.3], [0.3, 2.3], [-0.55, 0]], [[-0.95, 3.4], [-0.6, 2.9]], [[0.95, 1.2], [0.6, 0.7]], [[-0.9, 0.9], [-0.7, 0.5]], [[0.9, 3.1], [0.7, 3.5]]],
  hera: () => [[[0, 0], [0, 3.1]], [[-0.55, 3.1], [0.55, 3.1]], [[-0.55, 3.1], [-0.6, 3.9], [-0.25, 3.45], [0, 4], [0.25, 3.45], [0.6, 3.9], [0.55, 3.1]], circ(0, 1.5, 0.42), circ(0, 1.5, 0.14, 0, TAU, 6)],
  poseidon: () => [[[0, 0], [0, 4]], [[-0.8, 3.9], [-0.8, 2.6], [0.8, 2.6], [0.8, 3.9]], [[-1, 3.6], [-0.8, 3.95], [-0.6, 3.6]], [[0.6, 3.6], [0.8, 3.95], [1, 3.6]], [[-0.2, 3.65], [0, 4], [0.2, 3.65]], [[-0.4, 0.6], [0.4, 0.6]]],
  demeter: () => [[[0, 0], [0, 4]], ...[1.3, 1.9, 2.5, 3.1].flatMap((y) => [[[0, y], [-0.55, y + 0.55]], [[0, y], [0.55, y + 0.55]]]), [[-0.5, 0.5], [0, 0.9], [0.5, 0.5]]],
  athena: () => [circ(-0.47, 2.85, 0.36), circ(0.47, 2.85, 0.36), circ(-0.47, 2.85, 0.1, 0, TAU, 5), circ(0.47, 2.85, 0.1, 0, TAU, 5), [[-0.95, 3.6], [0, 3.15], [0.95, 3.6]], [[-0.2, 2.3], [0, 1.8], [0.2, 2.3]], circ(0, 1.9, 1.0, Math.PI * 1.15, Math.PI * 1.85, 8), [[0, 1.3], [0, 0]]],
  apollo: () => [circ(0, 2.5, 0.6), ...Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * TAU; return [[Math.cos(a) * 0.82, 2.5 + Math.sin(a) * 0.82], [Math.cos(a) * (i % 2 ? 1.0 : 1.35), 2.5 + Math.sin(a) * (i % 2 ? 1.0 : 1.35)]]; }), [[-0.5, 0.2], [0.5, 0.2]], [[-0.3, 0.2], [-0.3, 0.9]], [[0, 0.2], [0, 1.0]], [[0.3, 0.2], [0.3, 0.9]]],
  artemis: () => [circ(0.1, 2.7, 0.9, Math.PI * 0.42, Math.PI * 1.58, 14), circ(0.55, 2.7, 0.72, Math.PI * 0.6, Math.PI * 1.4, 10), [[-0.9, 0.3], [0.9, 1.5]], [[0.9, 1.5], [0.45, 1.5]], [[0.9, 1.5], [0.75, 1.05]], [[-0.9, 0.3], [-0.95, 0.75]], [[-0.9, 0.3], [-0.5, 0.25]]],
  ares: () => [[[0, 1.0], [-0.22, 1.3], [-0.2, 3.5], [0, 4], [0.2, 3.5], [0.22, 1.3], [0, 1.0]], [[-0.7, 1.0], [0.7, 1.0]], [[0, 1.0], [0, 0.25]], circ(0, 0.12, 0.14, 0, TAU, 6), [[0, 1.5], [0, 3.4]]],
  aphrodite: () => [circ(0, 2.9, 0.78), circ(0, 2.9, 0.5), [[0, 2.12], [0, 0]], [[-0.45, 1.0], [0.45, 1.0]], [[-0.25, 0], [0.25, 0]]],
  hephaestus: () => [[[0, 0], [0, 2.9]], [[-0.85, 2.9], [0.85, 2.9], [0.85, 3.9], [-0.85, 3.9], [-0.85, 2.9]], [[-0.5, 1.0], [-0.9, 0.4], [-0.3, 0.4]], [[0.5, 1.0], [0.9, 0.4], [0.3, 0.4]]],
  hermes: () => [[[0, 0], [0, 4]], [[0, 3.55], [-0.95, 3.95], [-0.5, 3.4], [0, 3.2]], [[0, 3.55], [0.95, 3.95], [0.5, 3.4], [0, 3.2]], [[-0.4, 0.5], [0.4, 1.15], [-0.4, 1.8], [0.4, 2.45], [-0.25, 2.95]], [[0.4, 0.5], [-0.4, 1.15], [0.4, 1.8], [-0.4, 2.45], [0.25, 2.95]], circ(0, 4, 0.14, 0, TAU, 6)],
  hades: () => [[[0, 0], [0, 2.5]], [[-0.62, 4], [-0.62, 2.9], [0, 2.5], [0.62, 2.9], [0.62, 4]], circ(0, 1.1, 0.5, Math.PI, TAU, 8), [[-0.5, 1.1], [0.5, 1.1]], [[-0.8, 0.2], [0.8, 0.2]]],
};

export function divine_monument(k, d, v, godId) {
  const god = GOD_BY_ID[godId] || GOD_BY_ID.zeus, aura = rgb(parseInt((god.palette.aura || '#ffe9a8').slice(1), 16));
  const glow = [aura[0] * 1.5 + 0.1, aura[1] * 1.5 + 0.1, aura[2] * 1.5 + 0.1];
  // a plinth of raw rock thrust up through the ground
  pad(k, 'megalith', 9.6, 9.6, 4, 0.9, { c: P.cool });
  k.rock('megalith', 0, -0.3, 0, 8.2, 2.3, 8.2, { n: 5, amp: 0.1, seg: k.seg(5, 3), c: P.cool, cTop: P.pale });
  rubble(k, 'megalith', 0, 0, 5.6, 14, { s: [0.5, 1.4], c: P.cool });
  // the monolith: one seamless dark stone, thirty metres, with a gold tip
  const y0 = 1.6, H = 27.2, hx = 2.15, hz = 1.45, tp = 0.34;
  k.rock('obsidian', 0, y0 - 1.2, 0, hx * 2, H + 1.2, hz * 2, { n: 9, amp: 0.02, freq: 1.1, seg: k.seg(8, 4), taper: tp, c: 0xd8d8e6 });
  k.lathe('gold', 0, y0 + H - 0.25, 0, [hx * (1 - tp) * 1.0, 0, 0, 2.2], 4, { flat: true, a0: Math.PI / 4, a1: Math.PI / 4 + TAU, sz: (hz / hx) });
  // the sigil, cut into both broad faces, faintly alight
  const strokes = (SIGILS[god.id] || SIGILS.zeus)(), sx = 1.25, sy = 3.0, by = y0 + 7.5;
  const zf = (y) => hz * (1 - tp * ((y - (y0 - 1.2)) / (H + 1.2))) * 0.985 + 0.05;
  for (const face of [1, -1]) for (const s of strokes) for (let i = 0; i + 1 < s.length; i++) {
    const ax = s[i][0] * sx * face, ay = by + s[i][1] * sy, bx = s[i + 1][0] * sx * face, byy = by + s[i + 1][1] * sy;
    k.beam('sigil', ax, ay, zf(ay) * face, bx, byy, zf(byy) * face, 0.24, 0.1, { c: glow });
  }
  // a band of small marks near the foot, and a ring of light where stone meets stone
  if (k.hi) for (let i = 0; i < 9; i++) { const x = (i - 4) * 0.42; for (const face of [1, -1]) k.box('sigil', x * face, y0 + 3.2 + (i % 3) * 0.12, zf(y0 + 3.3) * face, 0.1, 0.55 - (i % 2) * 0.2, 0.08, { c: shade(glow, 0.6) }); }
  k.torus('sigil', 0, y0 + 0.75, 0, 3.0, 0, k.seg(24, 10), 4, { sq: [0.16, 0.1], c: shade(glow, 0.7) });
}

/** Old ruins (type "ruin"): what is left when a people is gone. */
export function ruin(k, d, v) {
  const stone = v === 1 ? 'marble' : v === 2 ? 'megalith' : 'ashlar', tint = () => mix(0x8a8478, 0xb0a898, k.r());
  const wall = (x0, z0, x1, z1, hMax, th = 0.6) => { // a wall broken off in steps
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(len / (k.hi ? 0.8 : 2))), ry = Math.atan2(x1 - x0, z1 - z0);
    let h = hMax * k.rr(0.5, 1);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; h = Math.max(0.25, Math.min(hMax, h + k.rr(-0.7, 0.5))); k.box(stone, x0 + (x1 - x0) * t, -0.4, z0 + (z1 - z0) * t, th, h + 0.4, len / n + 0.02, { ry, c: tint() }); }
  };
  if (v === 1) { // a temple platform with stumps of columns
    k.box('marble', 0, -0.6, 0, 7, 1.0, 5.4, { c: tint() }); k.box('marble', 0.3, 0.4, 0.2, 5.8, 0.3, 4.4, { c: tint(), ry: 0.02 });
    for (let i = 0; i < 6; i++) { const x = -2.4 + (i % 3) * 2.4, z = i < 3 ? -1.6 : 1.6, h = k.rr(0.5, 2.9); k.cyl('marble', x, 0.7, z, 0.34, 0.31, h, k.seg(10, 6), { flat: true, c: tint() }); }
    k.push(1.6, 0.35, 3.4, 0.5, Math.PI / 2); column(k, 'marble', 0, 0, 0, 3.4, 0.34, 'doric', { c: tint() }); k.pop();
  } else if (v === 2) { // a fallen ring of stones
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.3; if (i % 3 === 1) k.rock('megalith', Math.sin(a) * 3.2, -0.2, Math.cos(a) * 3.2, 0.9, 2.6, 1.2, { n: 6, rx: Math.PI / 2 - 0.1, ry: a + 1, seg: k.seg(4, 2), c: tint() }); else megalith(k, Math.sin(a) * 2.9, Math.cos(a) * 2.9, 1.1, k.rr(1.2, 2.6), 0.7, { ry: a, c: tint() }); }
  } else { // a house or hall: two walls and a corner, perhaps a doorway still standing
    const w = 6.4, dd = 5.2;
    wall(-w / 2, -dd / 2, w / 2, -dd / 2, 2.8); wall(-w / 2, -dd / 2, -w / 2, dd / 2, 2.4); wall(w / 2, -dd / 2, w / 2, dd * 0.1, 1.6);
    if (v === 3) { k.arch(stone, 0.4, -0.3, dd / 2, 3, 3.1, 0.6, 1.3, 2.4, { c: tint() }); wall(-w / 2, dd / 2, -1.1, dd / 2, 1.2); } else wall(-w / 2, dd / 2, w * 0.1, dd / 2, 1.3);
    k.box('soil', 0, -0.3, 0, w - 0.4, 0.33, dd - 0.4, { c: 0x8a7a66 });
  }
  rubble(k, stone, 0, 0, 3.6, 16, { s: [0.25, 0.8], c: 0x9a9488 });
  rubble(k, 'rough', 0, 0, 4, 8, { s: [0.2, 0.5], c: 0x7a7468 });
  if (k.hi) for (let i = 0; i < 4; i++) bush(k, k.rr(-3.2, 3.2), 0, k.rr(-3, 3), k.rr(0.3, 0.6), { c: mix(P.olive, P.moss, k.r()) });
}

/** A standard on a pole, tinted per rival town by the manager. */
export function banner_prop(k) { banner(k, 0, 0, 0, 5.2, 0xffffff); k.lathe('bronze', 0, 5.2, 0, [0.06, 0, 0.16, 0.14, 0, 0.5], 5, {}); }

/** Fallback for a building type this renderer does not know: a plain stone house scaled to the footprint. */
export function generic(k, d, v) {
  const w = Math.max(3, d.w * 0.85), dd = Math.max(3, d.d * 0.85), wh = Math.max(2.4, d.h * 0.62), rise = Math.max(0.8, d.h - wh);
  pad(k, 'rough', w + 0.4, dd + 0.4, 2, 0.25);
  k.box('ashlar', 0, 0.25, 0, w, wh, dd, { c: mix(P.warm, P.cool, k.r()) });
  gableEnds(k, 'ashlar', 0, 0.25 + wh, 0, w, dd, rise, { rot: w > dd });
  gable(k, 'tiles', 0, 0.25 + wh, 0, w, dd, rise, { rot: w > dd });
  door(k, 0, 0.25, dd / 2, 0, 1.1, 2.05);
  for (const s of [-1, 1]) win(k, s * w * 0.3, 1.5, dd / 2, 0, 0.7, 0.9, { shut: true });
}
