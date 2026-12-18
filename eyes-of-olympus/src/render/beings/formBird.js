// The god as a bird: eagle, owl, raven, swan, peacock. One parametric skinned rig — body, three-bone neck, head and beak,
// three-bone wings carrying real rows of flight feathers (tertials, secondaries, primaries and their coverts), legs with
// toes, a fanning tail and, for the peacock, a train of eyed plumes that lifts and opens.
// Bind pose = flight: body level along +Z, wings spread along ±X, neck forward, legs straight down.
import * as THREE from 'three';
import { mat } from '../util.js';
import { Geo, lin, noise2 } from './geo.js';
import { Rig, heroTier } from './rig.js';
import { clamp, lerp, smooth01, ik2 } from './mx.js';

// Lengths in units of the form's size. stand = body pitch when perched (rad, negative = upright); neckG / neckA = bend of
// neck1..3 + head on the ground and in the air; flap = beats per second; up = how upright the neck carries the head.
const BIRDS = {
  eagle: { bl: 0.5, bd: 0.11, bw: 0.12, neck: 0.085, nr: 0.066, head: 0.076, beak: 0.085, beakD: 0.04, hook: 1, leg: 0.3, tail: 0.3, tailW: 0.5, chord: 0.5, stand: -0.9,
    neckG: [0.05, 0.15, 0.25, 0.42], neckA: [0.02, 0.03, 0.03, 0.06], flap: 2.4, slots: 0.55, up: 0.9, toes: 0.085, trousers: 1,
    beakC: '#e4b53a', footC: '#e0b030', eyeC: '#e8c84a' },
  owl: { bl: 0.52, bd: 0.15, bw: 0.16, neck: 0.06, nr: 0.125, head: 0.135, beak: 0.05, beakD: 0.04, hook: 1.2, leg: 0.2, tail: 0.2, tailW: 0.55, chord: 0.62, stand: -1.2,
    neckG: [0.1, 0.2, 0.35, 0.5], neckA: [0.05, 0.1, 0.1, 0.1], flap: 3.0, slots: 0.2, up: 0.95, toes: 0.07, trousers: 1, disc: 1, tufts: 1,
    beakC: '#8f8672', footC: '#b9aa8c', eyeC: '#f0a91e' },
  raven: { bl: 0.55, bd: 0.1, bw: 0.1, neck: 0.1, nr: 0.058, head: 0.066, beak: 0.105, beakD: 0.04, hook: 0.25, leg: 0.24, tail: 0.36, tailW: 0.42, chord: 0.5, stand: -0.5,
    neckG: [-0.1, 0.05, 0.2, 0.3], neckA: [0.02, 0.02, 0.02, 0.04], flap: 3.6, slots: 0.4, up: 0.75, toes: 0.08, trousers: 0.6,
    beakC: '#141418', footC: '#17171b', eyeC: '#2a2a30' },
  swan: { bl: 0.6, bd: 0.14, bw: 0.15, neck: 0.56, nr: 0.036, head: 0.05, beak: 0.085, beakD: 0.03, hook: 0, leg: 0.2, tail: 0.16, tailW: 0.4, chord: 0.46, stand: -0.12,
    neckG: [-0.95, -0.45, 0.45, 1.05], neckA: [-0.12, -0.04, 0.03, 0.1], flap: 2.6, slots: 0.25, up: 0.95, toes: 0.1, trousers: 0, web: 1, knob: 1,
    beakC: '#e0862a', footC: '#2a2a2e', eyeC: '#1a1a1e' },
  peacock: { bl: 0.48, bd: 0.115, bw: 0.105, neck: 0.3, nr: 0.034, head: 0.047, beak: 0.05, beakD: 0.024, hook: 0.2, leg: 0.42, tail: 0.3, tailW: 0.35, chord: 0.55, stand: -0.3,
    neckG: [-0.85, -0.3, 0.3, 0.85], neckA: [-0.4, -0.1, 0.1, 0.3], flap: 5, slots: 0.2, up: 0.95, toes: 0.09, trousers: 0.5, crest: 1, train: 1.55,
    beakC: '#c9c2ac', footC: '#8c8474', eyeC: '#1e1a16' },
};
const NT = 19;                                           // train rays (peacock)
// each wing: three arm bones (humerus, forearm, hand) and three leaf bones carrying their feather fans, so the fans can
// close and shorten when the wing folds without distorting the arm
const BI = { root: 0, body: 1, neck1: 2, neck2: 3, neck3: 4, head: 5, jaw: 6, tail: 7, LW: 8, RW: 14, LL: 20, RL: 23, train: 26 };
const sm = (a, b, x) => smooth01((x - a) / (b - a));
const mixc = (out, a, b, t, k) => { out[0] = (a[0] + (b[0] - a[0]) * t) * k; out[1] = (a[1] + (b[1] - a[1]) * t) * k; out[2] = (a[2] + (b[2] - a[2]) * t) * k; };

function buildBird(def, tier = 0) {
  const B = BIRDS[def.id] || BIRDS.eagle, s = def.size, id = def.id;
  const bl = B.bl * s, bd = B.bd * s, bw = B.bw * s, Y0 = B.leg * s, nl = B.neck * s, nr = B.nr * s, hr = B.head * s;
  const hs = Math.max(bw * 3, (def.wingspan || 1.4 * s) / 2 - bw * 0.7), wa = hs * 0.2, wb = hs * 0.3, wc = hs * 0.2, chord = B.chord * hs;
  const C = lin(def.color), A = lin(def.accent), DARK = [C[0] * 0.45, C[1] * 0.45, C[2] * 0.45];
  const beakC = lin(B.beakC), footC = lin(B.footC);
  // per-species plumage: body / head+neck / belly / flight feathers / tail
  let headC = C, bellyC = C, quillC = DARK, tailC = DARK, covC = C;
  if (id === 'eagle') { headC = A; tailC = A; quillC = [C[0] * 0.5, C[1] * 0.5, C[2] * 0.5]; }
  else if (id === 'owl') { bellyC = A; quillC = [C[0] * 0.7, C[1] * 0.7, C[2] * 0.7]; tailC = quillC; }
  else if (id === 'raven') { quillC = [C[0] * 0.8, C[1] * 0.8, C[2] * 0.85]; tailC = quillC; covC = [C[0] + A[0] * 0.25, C[1] + A[1] * 0.25, C[2] + A[2] * 0.3]; }
  else if (id === 'swan') { quillC = [C[0] * 0.96, C[1] * 0.96, C[2] * 0.97]; tailC = quillC; }
  else if (id === 'peacock') { bellyC = [C[0] * 0.6, C[1] * 0.6, C[2] * 0.7]; quillC = lin('#8a6a45'); covC = lin('#c9c0a8'); tailC = lin('#6b5a44'); }

  // ── joints ──
  const e0 = 0.25, nd = [Math.sin(e0), Math.cos(e0)];                       // neck direction [y, z] in the bind pose
  const N0 = [Y0 + bd * 0.25, bl * 0.44];
  const Hp = [N0[0] + nd[0] * nl, N0[1] + nd[1] * nl];
  const Sh = [bw * 0.72, Y0 + bd * 0.45, bl * 0.2], Tb = [Y0 + bd * 0.2, -bl * 0.42], hipX = bw * 0.55, tib = Y0 * 0.52;
  const defs = [
    { name: 'root', parent: -1, pos: [0, 0, 0] }, { name: 'body', parent: 0, pos: [0, Y0, 0] },
    { name: 'neck1', parent: 1, pos: [0, N0[0], N0[1]] }, { name: 'neck2', parent: 2, pos: [0, N0[0] + nd[0] * nl / 3, N0[1] + nd[1] * nl / 3] },
    { name: 'neck3', parent: 3, pos: [0, N0[0] + nd[0] * nl * 2 / 3, N0[1] + nd[1] * nl * 2 / 3] }, { name: 'head', parent: 4, pos: [0, Hp[0], Hp[1]] },
    { name: 'jaw', parent: 5, pos: [0, Hp[0] - hr * 0.25, Hp[1] + hr * 0.75] }, { name: 'tail', parent: 1, pos: [0, Tb[0], Tb[1]] },
  ];
  for (const sx of [1, -1]) {
    const i0 = defs.length, xs = [Sh[0], Sh[0] + wa, Sh[0] + wa + wb];
    for (let i = 0; i < 3; i++) defs.push({ name: 'w' + i, parent: i === 0 ? 1 : i0 + i - 1, pos: [sx * xs[i], Sh[1], Sh[2]] });
    for (let i = 0; i < 3; i++) defs.push({ name: 'f' + i, parent: i0 + i, pos: [sx * xs[i], Sh[1], Sh[2]] });
  }
  for (const sx of [1, -1]) defs.push({ name: 'l1', parent: 1, pos: [sx * hipX, Y0, 0] }, { name: 'l2', parent: defs.length, pos: [sx * hipX, Y0 - tib, 0] }, { name: 'l3', parent: defs.length + 1, pos: [sx * hipX, 0, 0] });
  const nTrain = B.train ? NT : 0;
  for (let i = 0; i < nTrain; i++) defs.push({ name: 'ray' + i, parent: BI.tail, pos: [0, Tb[0] + 0.01 * s, Tb[1] + 0.03 * s] });

  const plume = new Geo(true), quill = new Geo(true), hard = new Geo(true), eye = new Geo(true);
  const barred = id === 'owl' || id === 'peacock';
  const feath = (base, t, a, out) => {                                      // soft scalloped plumage shading
    const n = 0.86 + 0.2 * noise2(a * 23 + t * 3, t * 31) + (barred ? 0.1 * Math.sin(t * 46 + a * 9) : 0);
    out[0] = base[0] * n; out[1] = base[1] * n; out[2] = base[2] * n;
  };

  // ── body ──
  plume.bone = BI.body;
  plume.sag([[Y0 + bd * 0.15, -bl * 0.5, bw * 0.25, bd * 0.3, bd * 0.3], [Y0 + bd * 0.08, -bl * 0.3, bw * 0.78, bd * 0.8, bd * 0.72], [Y0, 0, bw, bd, bd * 1.05],
    [Y0 - bd * 0.02, bl * 0.24, bw * 0.96, bd * 0.98, bd * 1.12], [Y0 + bd * 0.1, bl * 0.42, bw * 0.66, bd * 0.72, bd * 0.86], [Y0 + bd * 0.2, bl * 0.52, bw * 0.36, bd * 0.42, bd * 0.44]],
  { n: [20, 24, 28][tier], seg: [24, 28, 32][tier], capS: true, capE: true, vScale: 1 / s, weights: (t, w) => { w[0] = BI.body; w[1] = BI.tail; w[2] = 0.6 * (1 - sm(0, 0.16, t)); },
    col: (t, sd, out, a) => { const c0 = sd > 0.62 ? bellyC : C; feath(c0, t, a, out); if (id === 'peacock' && t > 0.55) mixc(out, out, C, sm(0.55, 0.75, t), 1); if (id === 'eagle' && t > 0.86) mixc(out, out, A, sm(0.86, 0.98, t), 1); const k = 0.78 + 0.22 * (1 - sd); out[0] *= k; out[1] *= k; out[2] *= k; } });
  // ── neck and head (one loft so the plumage flows) ──
  const headLen = hr * 2.1, total = nl + headLen;
  const nrows = [], NR = 22;
  for (let i = 0; i <= NR; i++) {
    const t = i / NR, d = -nl * 0.12 + t * (total + nl * 0.12), inHead = d > nl;
    let r, rv;
    if (!inHead) { const u = clamp(d / nl, 0, 1); r = lerp(Math.min(bd * 0.55, nr * 1.9), nr, sm(0, B.neck > 0.2 ? 0.3 : 0.6, u)) * (1 - 0.08 * Math.sin(u * Math.PI)); rv = r; }
    else { const u = (d - nl) / headLen; r = hr * Math.sqrt(Math.max(0.03, 1 - Math.pow(u * 2 - 0.85, 2) * 0.75)) * (u > 0.8 ? 1 - (u - 0.8) * (B.disc ? 1.3 : 2.4) : 1); r = Math.max(r, nr * (1 - u) * 0.98); rv = r * 0.92; }
    const lift = inHead ? hr * 0.22 * Math.sin(clamp((d - nl) / headLen, 0, 1) * Math.PI) : 0;
    nrows.push([0, N0[0] + nd[0] * d + lift * nd[1], N0[1] + nd[1] * d - lift * nd[0], r * (inHead && B.disc ? 1.12 : 1), r, rv]);
  }
  const nFrac = nl / total;
  plume.loft(nrows, { n: [23, 30, 36][tier], seg: [16, 24, 28][tier], capE: true, vScale: 1 / s,
    weights: (t, w) => {
      const d = (-nl * 0.12 + t * (total + nl * 0.12)) / nl;
      if (d >= 1) { w[0] = BI.head; w[1] = BI.head; w[2] = 0; return; }
      const u = clamp(d, 0, 0.9999) * 3, i = Math.floor(u), f = u - i;
      if (f < 0.5) { w[0] = i === 0 ? BI.body : BI.neck1 + i - 1; w[1] = BI.neck1 + i; w[2] = 0.5 + 0.5 * sm(0, 0.5, f); } else { w[0] = BI.neck1 + i; w[1] = BI.neck1 + i + 1; w[2] = 0.5 * sm(0.5, 1, f); }
    },
    col: (t, sd, out, a) => {
      const neckT = clamp(t / nFrac, 0, 1);
      if (id === 'eagle') { feath(C, t, a, out); mixc(out, out, A, sm(0.1, 0.4, neckT), 1); }
      else if (id === 'owl') { feath(sd > 0.6 ? bellyC : C, t, a, out); if (t > nFrac + 0.25 && sd > 0.3) mixc(out, out, A, 0.75, 1 - 0.25 * Math.abs(Math.sin(a * 6.28 * 2))); }
      else feath(headC, t, a, out);
      const k = 0.82 + 0.18 * (1 - sd); out[0] *= k; out[1] *= k; out[2] *= k;
    } });
  // head axis frame
  const hpt = (f, up, x) => [x || 0, Hp[0] + nd[0] * f * headLen + nd[1] * up, Hp[1] + nd[1] * f * headLen - nd[0] * up];
  // ── beak: upper mandible on the head, lower on the jaw ──
  const bkl = B.beak * s, bkd = B.beakD * s, b0 = B.disc ? hpt(0.93, -hr * 0.12) : hpt(0.86, hr * 0.02);
  const up = [], lo = [];
  for (let i = 0; i <= 8; i++) {
    const u = i / 8, drop = B.hook * bkd * 1.5 * u * u * u, r = bkd * (1 - u * 0.86) * (B.web ? 0.8 : 1);
    up.push([0, b0[1] + nd[0] * u * bkl - drop * nd[1] + nd[1] * r * 0.4, b0[2] + nd[1] * u * bkl + drop * nd[0] - nd[0] * r * 0.4, r * (B.web ? 1.5 - u * 0.4 : 0.85), r * 0.9, r * 0.35]);
    if (u <= 0.82) lo.push([0, b0[1] + nd[0] * u * bkl - nd[1] * r * 0.5, b0[2] + nd[1] * u * bkl + nd[0] * r * 0.5, r * (B.web ? 1.4 - u * 0.4 : 0.7), r * 0.2, r * 0.55]);
  }
  hard.bone = BI.head;
  hard.loft(up, { seg: 10, capS: true, capE: true, col: (t, sd, out) => { mixc(out, beakC, id === 'eagle' || id === 'swan' ? beakC : [beakC[0] * 0.5, beakC[1] * 0.5, beakC[2] * 0.5], id === 'swan' ? 0 : sm(0.6, 1, t), 1 - 0.3 * sd); if (id === 'swan' && t < 0.22) mixc(out, out, [0.01, 0.01, 0.012], 1, 1); }, weights: (t, w) => { w[0] = BI.head; w[1] = BI.head; w[2] = 0; } });
  hard.loft(lo, { seg: 8, capS: true, capE: true, col: [beakC[0] * 0.8, beakC[1] * 0.8, beakC[2] * 0.8], weights: (t, w) => { w[0] = BI.jaw; w[1] = BI.jaw; w[2] = 0; } });
  if (B.knob) { const k = hpt(0.84, hr * 0.42); hard.ball(k, [bkd * 0.7, bkd * 0.6, bkd * 0.8], [0.012, 0.012, 0.014], { weights: (t, w) => { w[0] = BI.head; w[1] = BI.head; w[2] = 0; } }); }
  // ── eyes ──
  const iris = lin(B.eyeC), er = hr * (B.disc ? 0.24 : 0.17);
  for (const sx of [1, -1]) {
    const p = B.disc ? hpt(0.9, hr * 0.2, sx * hr * 0.36) : hpt(0.56, hr * 0.3, sx * hr * 0.86);
    const wt = { weights: (t, w) => { w[0] = BI.head; w[1] = BI.head; w[2] = 0; }, seg: 10, rings: 6 };
    eye.ball(p, [er, er, er], iris, wt);
    const q = B.disc ? [p[0], p[1] + nd[0] * er * 0.55, p[2] + nd[1] * er * 0.55] : [p[0] + sx * er * 0.55, p[1], p[2] + er * 0.2];
    eye.ball(q, [er * 0.62, er * 0.62, er * 0.62], [0.004, 0.004, 0.005], wt);
    if (id === 'eagle') plume.blade(hpt(0.4, hr * 0.62, sx * hr * 0.5), [0, nd[0] * 0.9, nd[1]], [sx, 0, 0], hr * 1.1, (t) => hr * 0.26 * (1 - t * 0.6), { n: 2, col: [A[0] * 0.8, A[1] * 0.8, A[2] * 0.8], weights: (t, w) => { w[0] = BI.head; w[1] = BI.head; w[2] = 0; } });
  }
  const hw = (t, w) => { w[0] = BI.head; w[1] = BI.head; w[2] = 0; };
  if (B.tufts) for (const sx of [1, -1]) quill.blade(hpt(0.42, hr * 0.8, sx * hr * 0.62), [sx * 0.35, 0.9, -0.2], [0.2, 0, 1], hr * 0.95, (t) => hr * 0.3 * (1 - t), { n: 3, col: DARK, weights: hw });
  if (B.crest) for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.16, p = hpt(0.42, hr * 0.85, (i - 3) * hr * 0.1); quill.blade(p, [a * 0.6, 0.94, -0.3], [1, 0, 0], hr * 1.9, (t) => hr * (t > 0.72 ? 0.2 * Math.sin((t - 0.72) / 0.28 * Math.PI) + 0.02 : 0.02), { n: 6, col: (t, k, out) => mixc(out, DARK, A, sm(0.7, 0.85, t), 1), weights: hw }); }

  // ── wings ──
  const wing = (sx, b1) => {
    const X = (x) => sx * (Sh[0] + x), sy = Sh[1], sz = Sh[2];
    // the arm: a flattened leading edge
    plume.loft([[X(-bw * 0.3), sy - 0.01 * s, sz, chord * 0.2, hs * 0.02, hs * 0.02], [X(wa * 0.5), sy, sz + chord * 0.02, chord * 0.2, hs * 0.024, hs * 0.02], [X(wa), sy, sz + chord * 0.03, chord * 0.17, hs * 0.02, hs * 0.017],
      [X(wa + wb), sy, sz + chord * 0.03, chord * 0.13, hs * 0.016, hs * 0.013], [X(wa + wb + wc * 0.7), sy, sz, chord * 0.08, hs * 0.01, hs * 0.009], [X(wa + wb + wc), sy, sz - chord * 0.03, chord * 0.03, hs * 0.005, hs * 0.005]],
    { n: 12, seg: 8, capE: true, col: (t, sd, out, a) => feath(covC, t, a, out),
      weights: (t, w) => { const x = t * (wa + wb + wc + bw * 0.3) - bw * 0.3; if (x < wa) { w[0] = b1; w[1] = b1 + 1; w[2] = 0.5 * sm(wa * 0.6, wa, x); } else if (x < wa + wb) { w[0] = b1 + 1; w[1] = b1 + 2; w[2] = 0.5 * sm(wa + wb * 0.75, wa + wb, x); if (x < wa + wb * 0.3) { w[0] = b1; w[1] = b1 + 1; w[2] = 0.5 + 0.5 * sm(wa, wa + wb * 0.3, x); } } else { w[0] = b1 + 2; w[1] = b1 + 2; w[2] = 0; } } });
    const feather = (bone, x, ang, len, hw2, shade, layer, slot) => {
      const dir = [sx * Math.sin(ang), 0, -Math.cos(ang)], side = [dir[2], 0, -dir[0]];
      const wfn = (t) => hw2 * (slot ? (t < 0.45 ? 1 : 1 - slot * sm(0.45, 0.7, t) * 0.62) : 1) * (t < 0.12 ? 0.5 + t * 4.2 : t > 0.82 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.82) / 0.18, 2))) * 0.9 + 0.1 * (1 - (t - 0.82) / 0.18) : 1);
      const cfn = (t, k, out) => { const band = barred ? 0.85 + 0.15 * Math.sin(t * 24 + x * 40) : 1; mixc(out, quillC, id === 'eagle' || id === 'raven' ? DARK : quillC, sm(0.55, 1, t) * 0.5, shade * band * (k === 0 ? 0.82 : 1)); if (id === 'swan') mixc(out, C, C, 0, 0.88 + 0.12 * (k === 0 ? 0.8 : 1) - 0.06 * t); };
      quill.blade([X(x), sy - layer, sz - chord * 0.04], dir, side, len, wfn, { n: 5, camber: 0.12, bend: 0.05, col: cfn, weights: (t, w) => { w[0] = bone; w[1] = bone; w[2] = 0; } });
      // covert over the base of each flight feather
      quill.blade([X(x), sy - layer + hs * 0.006, sz + chord * 0.02], dir, side, len * 0.46, (t) => hw2 * 1.25 * (t > 0.6 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.6) / 0.4, 2))) : 1), { n: 3, camber: 0.2, bend: 0.03, col: (t, k, out) => feath(covC, t + x * 3, k * 0.3 + x, out), weights: (t, w) => { w[0] = bone; w[1] = bone; w[2] = 0; } });
    };
    const nTe = 5, nSe = 11, nPr = 10;
    for (let i = 0; i < nTe; i++) feather(b1 + 3, wa * (i + 0.2) / nTe, -0.22 + 0.2 * i / nTe, chord * (0.9 + 0.08 * i / nTe), wa / nTe * 0.85, 0.92, hs * 0.001 * i, 0);
    for (let i = 0; i < nSe; i++) feather(b1 + 4, wa + wb * (i + 0.5) / nSe, 0.04 + 0.1 * i / nSe, chord * (0.96 + 0.06 * i / nSe), wb / nSe * 0.86, 1, hs * 0.001 * (nTe + i), 0);
    const tipLen = hs * 0.3 + chord * 0.12;
    for (let i = 0; i < nPr; i++) { const u = i / (nPr - 1); feather(b1 + 5, wa + wb + wc * u * 0.92, lerp(0.18, 1.4, Math.pow(u, 0.85)), lerp(chord * 1.04, tipLen, Math.pow(u, 0.7)), Math.max(wc / nPr * 1.25, chord * 0.085) * (1 - 0.2 * u), 1 - 0.12 * u, hs * 0.001 * (nTe + nSe + i), u > 0.4 ? B.slots : 0); }
  };
  wing(1, BI.LW); wing(-1, BI.RW);

  // ── tail fan ──
  const tw = (t, w) => { w[0] = BI.tail; w[1] = BI.tail; w[2] = 0; };
  const nTail = 9, tl = B.tail * s;
  for (let i = 0; i < nTail; i++) {
    const u = (i - (nTail - 1) / 2) / ((nTail - 1) / 2), ang = u * B.tailW, dir = [Math.sin(ang), 0, -Math.cos(ang)];
    const len = tl * (id === 'raven' ? 1 - 0.22 * u * u : id === 'eagle' ? 1 - 0.08 * u * u : 1 - 0.15 * u * u);
    quill.blade([u * bw * 0.3, Tb[0] - Math.abs(u) * 0.004 * s, Tb[1] + 0.02 * s], dir, [dir[2], 0, -dir[0]], len, (t) => tl * 0.11 * (t < 0.15 ? 0.6 + t * 2.6 : t > 0.86 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.86) / 0.14, 2))) : 1), { n: 4, camber: 0.1, bend: 0.03,
      col: (t, k, out) => mixc(out, tailC, tailC, 0, (k === 0 ? 0.85 : 1) * (barred ? 0.85 + 0.15 * Math.sin(t * 20) : 1) * (id === 'eagle' ? 1 : 1 - 0.25 * t)), weights: tw });
  }
  // tail coverts blending the fan into the rump
  plume.sag([[Tb[0] + bd * 0.05, Tb[1] + bl * 0.1, bw * 0.5, bd * 0.4, bd * 0.35], [Tb[0], Tb[1] - tl * 0.2, bw * 0.42, bd * 0.16, bd * 0.14], [Tb[0] - 0.002 * s, Tb[1] - tl * 0.42, bw * 0.2, bd * 0.05, bd * 0.05]], { n: 5, seg: 10, capE: true, col: (t, sd, out, a) => feath(id === 'eagle' ? A : C, t, a, out), weights: (t, w) => { w[0] = BI.body; w[1] = BI.tail; w[2] = sm(0, 0.5, t); } });

  // ── peacock train: every ray bone carries three eyed plumes ──
  const ocBlue = lin('#1b2f9c'), ocTeal = lin('#1fb7a6'), ocBronze = lin('#b0863a'), barb = [A[0] * 0.55, A[1] * 0.7, A[2] * 0.45];
  for (let i = 0; i < nTrain; i++) {
    const bone = BI.train + i, rw = (t, w) => { w[0] = bone; w[1] = bone; w[2] = 0; };
    for (let j = 0; j < 3; j++) {
      const len = B.train * s * [1, 0.78, 0.56][j] * (0.94 + 0.12 * noise2(i * 3.1, j * 7.7)), yaw = [0, 0.5, -0.5][j] * (Math.PI / NT) * 0.9;
      const dir = [Math.sin(yaw), 0, -Math.cos(yaw)], ew = 0.05 * s;
      quill.blade([0, Tb[0] + 0.012 * s + j * 0.002 * s, Tb[1] + 0.03 * s], dir, [dir[2], 0, -dir[0]], len,
        (t) => (t > 0.86 ? ew * Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.93) / 0.07, 2))) + 0.004 * s : 0.012 * s + 0.03 * s * sm(0.1, 0.6, t) * (0.7 + 0.3 * Math.sin(t * 60 + i))),
        { n: 14, camber: 0.04, bend: 0.02 + 0.015 * j, weights: rw,
          col: (t, k, out) => { if (t > 0.86) { if (k === 0) mixc(out, ocBlue, ocTeal, sm(0.9, 0.97, Math.abs(t - 0.93) * 2 + 0.86), 1.3); else mixc(out, ocBronze, barb, sm(0.95, 1, t), 1.15); } else mixc(out, barb, barb, 0, (k === 0 ? 1.25 : 0.8) * (0.8 + 0.4 * noise2(i * 5 + j, t * 40))); } });
    }
  }

  // ── legs ──
  for (const [sx, b1] of [[1, BI.LL], [-1, BI.RL]]) {
    const x = sx * hipX, lr = Math.max(0.012 * s, bd * 0.11);
    if (B.trousers) plume.loft([[x, Y0 + bd * 0.1, 0, bw * 0.42, bd * 0.5, bd * 0.5], [x, Y0 - tib * 0.45, 0, bw * 0.36 * B.trousers, bd * 0.42 * B.trousers, bd * 0.48 * B.trousers], [x, Y0 - tib * 0.98, 0, lr * 1.3, lr * 1.3, lr * 1.5]], { n: 6, seg: 10, capE: true, col: (t, sd, out, a) => feath(id === 'owl' ? bellyC : C, t, a, out), weights: (t, w) => { w[0] = BI.body; w[1] = b1; w[2] = sm(0, 0.35, t); } });
    else hard.cyl([x, Y0, 0], [x, Y0 - tib, 0], lr * 1.2, lr, footC, { seg: 8, weights: (t, w) => { w[0] = b1; w[1] = b1; w[2] = 0; } });
    hard.loft([[x, Y0 - tib * 0.92, 0, lr * 1.1, lr * 1.2, lr * 1.2], [x, Y0 - tib, 0, lr * 1.25, lr * 1.3, lr * 1.3], [x, Y0 * 0.2, 0, lr, lr, lr], [x, 0.012 * s, 0, lr * 1.2, lr * 1.3, lr * 1.2]], { seg: 8, capS: true, capE: true, col: (t, sd, out, a) => mixc(out, footC, footC, 0, 0.85 + 0.2 * (Math.floor(t * 14) % 2)), weights: (t, w) => { w[0] = b1 + 1; w[1] = b1 + 1; w[2] = 0; } });
    const fw = (t, w) => { w[0] = b1 + 2; w[1] = b1 + 2; w[2] = 0; }, tl2 = B.toes * s;
    const toes = [[0, 1, 1], [0.6, 0.85, 0.85], [-0.6, 0.85, 0.85], [0, -1, 0.6]];
    for (const [a, f, l] of toes) {
      const dx = Math.sin(a) * f, dz = Math.cos(a) * f, L2 = tl2 * l;
      hard.loft([[x, 0.014 * s, 0, lr, lr, lr], [x + dx * L2 * 0.6, 0.012 * s, dz * L2 * 0.6, lr * 0.8, lr * 0.8, lr * 0.8], [x + dx * L2, 0.008 * s, dz * L2, lr * 0.55, lr * 0.6, lr * 0.6], [x + dx * L2 * 1.28, 0.001, dz * L2 * 1.28, lr * 0.12, lr * 0.14, lr * 0.14]],
        { seg: 6, capE: true, hint: [dz, 0, -dx], col: (t, sd, out) => mixc(out, footC, [0.02, 0.02, 0.02], sm(0.72, 0.8, t), 1), weights: fw });
    }
    if (B.web) for (const a of [0.3, -0.3]) quill.blade([x, 0.01 * s, 0], [Math.sin(a), 0, Math.cos(a)], [Math.cos(a), 0, -Math.sin(a)], tl2 * 0.95, (t) => tl2 * 0.34 * t, { n: 2, camber: 0, col: [footC[0] * 0.9, footC[1] * 0.9, footC[2] * 0.9], weights: fw });
  }
  // ── folded wings: a smooth feathered shell along each flank (appended bones foldL / foldR), grown out of the body as
  // the wing closes, so a perched bird shows a folded wing instead of a pile of flat feather cards ──
  const FOLD0 = defs.length, fsg = [12, 16, 16][tier], fn = [10, 14, 14][tier], tl0 = B.tail * s;
  for (const sx of [1, -1]) {
    const bone = defs.length;
    defs.push({ name: sx > 0 ? 'foldL' : 'foldR', parent: BI.body, pos: [sx * bw * 0.7, Y0 + bd * 0.3, -bl * 0.05] });
    const X = (k) => sx * bw * k;
    plume.loft([
      [X(0.3), Y0 + bd * 0.3, -bl * 0.5 - tl0 * 0.6, 0.002 * s, 0.006 * s, 0.006 * s],
      [X(0.55), Y0 + bd * 0.36, -bl * 0.46, bd * 0.07, bd * 0.2, bd * 0.16],
      [X(0.84), Y0 + bd * 0.3, -bl * 0.16, bd * 0.12, bd * 0.42, bd * 0.36],
      [X(0.9), Y0 + bd * 0.34, bl * 0.1, bd * 0.12, bd * 0.4, bd * 0.32],
      [X(0.72), Y0 + bd * 0.46, bl * 0.26, bd * 0.06, bd * 0.16, bd * 0.12],
    ], { n: fn, seg: fsg, capS: true, capE: true, e: 2.4, vScale: 1 / s,
      weights: (t, w) => { w[0] = bone; w[1] = bone; w[2] = 0; },
      col: (t, sd, out, a) => { feath(covC, t, a, out); mixc(out, out, quillC, sm(0.42, 0.1, t) * 0.85, 1); if (id === 'swan') mixc(out, C, C, 0, 0.9 + 0.08 * t); } });
  }
  const upf = Math.max(0.35, Math.sin(-B.stand)), height = Y0 * 0.95 + bl * 0.5 * upf + (nl + headLen) * B.up * (B.neck > 0.2 ? 0.92 : upf);
  return { defs, plume: plume.build(), quill: quill.build(), hard: hard.build(), eye: eye.build(), B, s, Y0, tib, hipX, height, nTrain, FOLD0 };
}

export function createBirdForm(engine, def, auraColor) {
  const g = buildBird(def, heroTier(engine)), B = g.B, s = g.s, id = def.id;
  const rig = new Rig(g.defs, { aura: auraColor, engine, axis: [0, 0, -1] });   // forms head first
  rig.setSize(Math.max(s, (def.wingspan || 1.4 * s) * 0.6));
  const k = 3 / Math.max(0.5, s);
  // plumage: down's soft sheen (swan, owl), a raven's oily iridescence; a white swan loses half the texture's swirls
  const plumeFx = id === 'raven' ? { iridescence: 0.35, iridescenceIOR: 1.3, iridescenceThicknessRange: [250, 450] }
    : id === 'swan' || id === 'owl' ? { sheen: 0.3, sheenRoughness: 0.55, sheenColor: 0xffffff, flatten: id === 'swan' ? 0.5 : 0, flatColor: 0xffffff } : null;
  rig.add(g.plume, mat(engine, 'feather', { color: 0xffffff, vertexColors: true, repeat: [k, k] }), true, true, plumeFx);
  rig.add(g.quill, mat(engine, 'feather', { color: 0xffffff, vertexColors: true, repeat: [1, 2], side: THREE.DoubleSide }), false);
  rig.add(g.hard, mat(engine, 'bone', { color: 0xffffff, vertexColors: true, roughness: 0.4 }), false);
  rig.add(g.eye, mat(engine, 'obsidian', { color: 0xffffff, vertexColors: true, roughness: 0.06 }), false, false);
  const b = rig.bones;
  for (const i of [BI.LW, BI.RW]) b[i].rotation.order = 'ZYX';
  for (let i = 0; i < g.nTrain; i++) b[BI.train + i].rotation.order = 'ZXY';
  b[BI.head].rotation.order = 'YXZ';
  const Y0 = g.Y0, tib = g.tib, tar = Y0 - tib, ik = [0, 0];
  let air = -1, flapPh = 0, flapAmt = 0, walkPh = 0, hipY = Y0, disp = 0, moveK = 0;
  const FOLD = id === 'swan' ? [-0.62, 1.12, -2.35, 2.5] : [-0.9, 1.18, -2.42, 2.55];   // shoulder roll, sweep, elbow, wrist

  return {
    object: rig.group,
    kit: rig,
    height: g.height,
    update(c, dt) {
      const t = c.t, v = c.speed, aloft = c.flying || (!c.grounded && !c.swim);
      if (air < 0) air = aloft ? 1 : 0;
      air += ((aloft ? 1 : 0) - air) * (1 - Math.exp(-dt * (aloft ? 7 : 5)));
      const a = smooth01(air), gnd = 1 - a;
      const acting = c.acting, p = c.actP, env = acting ? Math.sin(Math.PI * clamp(p, 0, 1)) : 0, hold = acting ? smooth01(p / 0.18) * (1 - smooth01((p - 0.8) / 0.2)) : 0;
      const wantFlap = !aloft ? 0 : c.anim === 'glide' ? 0.06 : 1;
      flapAmt += (wantFlap - flapAmt) * (1 - Math.exp(-dt * 4));
      flapPh += dt * B.flap * (1 + clamp(c.vy * 0.04, -0.2, 0.35)) * 6.2832;
      if (flapPh > 6283.2) flapPh -= 6283.2;
      const sw = Math.sin(flapPh), cw = Math.cos(flapPh), upst = Math.max(0, cw);
      moveK += ((c.grounded && v > 0.15 ? 1 : 0) - moveK) * (1 - Math.exp(-dt * 8));
      const stride = 1.15 * Y0;
      if (c.grounded) walkPh += (v * dt) / stride;
      walkPh -= Math.floor(walkPh);
      const wantDisp = acting && c.actId === 'display' ? 1 : 0;
      disp += (wantDisp * hold - disp) * (1 - Math.exp(-dt * 6));

      // ── body ──
      const breathe = Math.sin(t * 2.1), swimK = c.swim ? 1 : 0;
      const tuck = clamp((-c.pitch - 0.3) / 0.6, 0, 1) * (1 - flapAmt);
      let pitchG = B.stand * (1 - 0.75 * swimK) + moveK * -B.stand * 0.25 + disp * 0.12;
      if (acting && c.actId === 'screech') pitchG -= 0.18 * hold;
      if (acting && c.actId === 'omen') pitchG += 0.25 * hold * (0.6 + 0.4 * Math.sin(p * 18));
      const pitch = pitchG * gnd + (-c.pitch * 0.9 + 0.04 - 0.05 * sw * flapAmt) * a;
      hipY = Y0 * (0.93 - 0.02 * moveK * Math.cos(walkPh * 12.566)) + (c.swim ? 0.06 * s + 0.012 * s * Math.sin(t * 1.7) : 0);
      b[BI.body].position.y = hipY * gnd + (Y0 - 0.035 * s * sw * flapAmt) * a;
      b[BI.body].rotation.set(pitch, 0, -c.roll * a + 0.03 * moveK * Math.sin(walkPh * 6.2832) * gnd);

      // ── neck and head: hold the head level whatever the body does ──
      const glance = Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1.3), bob = moveK * gnd * 0.14 * Math.sin(walkPh * 12.566);
      let extra = 0, jaw = 0, headRoll = 0, headYaw = c.turn * 0.45 + gnd * (1 - moveK) * 0.5 * glance;
      if (acting) {
        if (c.actId === 'screech') { extra = -0.5 * hold; jaw = 0.55 * hold * (0.75 + 0.25 * Math.sin(t * 40)); }
        else if (c.actId === 'omen') { jaw = 0.4 * hold * Math.max(0, Math.sin(p * 18)); extra = -0.15 * hold; }
        else if (c.actId === 'whisper') { headRoll = 0.55 * hold * Math.sin(p * 6.5); headYaw += 0.9 * Math.sin(p * 9.4) * hold; }
        else if (c.actId === 'grace') { extra = 0.35 * hold; }
        else if (c.actId === 'display') { extra = -0.12 * hold; }
      }
      const comp = -(pitch - (B.stand * gnd)) * gnd * 0.9;       // counter the body's lean so the gaze stays level
      for (let i = 0; i < 3; i++) b[BI.neck1 + i].rotation.x = B.neckG[i] * gnd + B.neckA[i] * a + (comp + extra) * 0.22 + (i === 1 ? bob : i === 2 ? -bob : 0);
      b[BI.head].rotation.set(B.neckG[3] * gnd + (B.neckA[3] + c.pitch * 0.5) * a + (comp + extra) * 0.34, headYaw * (id === 'owl' ? 1.6 : 1), headRoll);
      b[BI.jaw].rotation.x = jaw;

      // ── wings ──
      const grace = acting && c.actId === 'grace' ? hold : 0, shriek = acting && c.actId === 'screech' ? hold * gnd : 0, droop = disp * 0.5;
      const open = Math.max(a, shriek * 0.55, grace * 0.22);
      for (let side = 0; side < 2; side++) {
        const sx = side === 0 ? 1 : -1, i0 = side === 0 ? BI.LW : BI.RW, w1 = b[i0], w2 = b[i0 + 1], w3 = b[i0 + 2];
        const flapZ = 0.1 + 0.72 * sw * flapAmt - 0.08 * flapAmt + (1 - flapAmt) * 0.06 * Math.sin(t * 0.9 + side) + shriek * 0.5;
        const sweepA = 0.1 + 0.25 * upst * flapAmt + 0.55 * tuck, elbowA = -(0.2 + 0.4 * upst * flapAmt + 1.0 * tuck), wristA = 0.25 + 0.6 * upst * flapAmt + 1.05 * tuck;
        const rollF = FOLD[0] + grace * 0.55 - droop * 0.3;
        w1.rotation.set(0.16 * cw * flapAmt * open, sx * lerp(FOLD[1], sweepA, open), sx * lerp(rollF, flapZ, open));
        w2.rotation.y = sx * lerp(FOLD[2] + grace * 0.25, elbowA, open);
        w3.rotation.y = sx * lerp(FOLD[3] - grace * 0.2, wristA, open);
        w3.rotation.z = sx * -0.32 * cw * flapAmt * open;
        const f1 = b[i0 + 3], f2 = b[i0 + 4], f3 = b[i0 + 5], shut = 1 - open;
        f1.rotation.y = -sx * FOLD[1] * shut; f1.scale.z = lerp(0.6, 1, open);
        f2.rotation.y = sx * 1.0 * shut; f2.scale.x = lerp(0.15, 1, open); f2.scale.z = lerp(0.82, 1, open);
        f3.scale.z = lerp(0.5, 1, open); f3.scale.x = lerp(0.15, 1, open);
        // folded, the wing is drawn by its shell: the feathered arm draws in under it toward the shoulder
        b[g.FOLD0 + side].scale.setScalar(Math.max(1e-3, sm(0.35, 0.1, open)));
        w1.scale.setScalar(lerp(0.22, 1, sm(0.1, 0.4, open)));
      }

      // ── tail ──
      const brake = clamp(-c.vy * 0.05, 0, 0.6) + (aloft && v < 4 ? 0.4 : 0);
      const tailX = lerp(0.3 + pitchG * -0.25, -0.05 - brake * 0.3 + 0.05 * sw * flapAmt, a) - disp * 0.5;
      b[BI.tail].rotation.x = tailX;
      b[BI.tail].rotation.z = -c.roll * 0.3 * a + c.turn * 0.25;
      b[BI.tail].scale.x = lerp(0.62, 1.15 + brake, a);
      for (let i = 0; i < g.nTrain; i++) {
        const u = (i - (NT - 1) / 2) / ((NT - 1) / 2), ray = b[BI.train + i];
        const shimmer = disp * 0.03 * Math.sin(t * 23 + i * 1.7);
        ray.rotation.set(lerp(-0.1 + 0.07 * Math.abs(u) + 0.03 * Math.sin(t * 1.3 + i) * moveK, 1.42 - pitch - tailX + shimmer, disp), u * 0.13 * (1 - disp), u * 1.72 * disp);
      }

      // ── legs ──
      const thB = pitch, hip = b[BI.body].position.y, foldLeg = id === 'swan' || id === 'peacock' ? 0 : 1;
      for (let side = 0; side < 2; side++) {
        const b1 = side === 0 ? BI.LL : BI.RL;
        let fz = 0, lift = 0;
        if (moveK > 0.01) {
          const u = (walkPh + side * 0.5) % 1, duty = 0.6;
          if (u < duty) fz = (0.5 - u / duty) * stride * duty;
          else { const q = (u - duty) / (1 - duty); fz = (-0.5 + smooth01(q)) * stride * duty; lift = Math.sin(Math.PI * q) * 0.22 * Y0; }
          fz *= moveK; lift *= moveK;
        }
        const reach = c.swim ? 0.55 : 1;
        ik2(ik, -(hip * reach) + lift, fz + (c.swim ? 0.25 * Y0 * Math.sin(t * 3 + side * 3.14) : 0), tib, tar, -1);
        const g1 = -ik[0] - thB, g2 = -ik[1], g3 = ik[0] + ik[1] - lift * 2.2 / Math.max(0.05, Y0);
        const a1 = foldLeg ? 1.25 - thB * 0.2 : 1.42, a2 = foldLeg ? -2.2 : -0.12, a3 = foldLeg ? 1.4 : 0.9;
        b[b1].rotation.x = lerp(g1, a1, a); b[b1 + 1].rotation.x = lerp(g2, a2, a); b[b1 + 2].rotation.x = lerp(g3, a3, a);
      }
      b[BI.root].position.y = 0.004 * s * breathe * gnd;
    },
    dispose() { rig.dispose(); },
  };
}
