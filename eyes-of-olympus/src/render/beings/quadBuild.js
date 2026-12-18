// Builds a four-legged animal from a QUAD_SPECS table, either as ONE skinned mesh set (the god's forms: smooth spine,
// neck and tail) or as RIGID per-bone pieces for instancing (fauna). Both use the same skeleton, so one pose solver
// (quadPose.js) animates either.
import { Geo, lin, noise2, resample } from './geo.js';
import { QUAD_SPECS } from './quadSpecs.js';

/** Bone indices of the quadruped skeleton. Legs are three bones each: [root joint, elbow/stifle, knee/hock]. */
export const QB = { root: 0, hips: 1, spine: 2, chest: 3, neck1: 4, neck2: 5, head: 6, jaw: 7, earL: 8, earR: 9, tail1: 10, tail2: 11, tail3: 12, FL: 13, FR: 16, HL: 19, HR: 22, N: 25 };
const PARENT = [-1, 0, 1, 2, 3, 4, 5, 6, 6, 6, 1, 10, 11, 3, 13, 14, 3, 16, 17, 1, 19, 20, 1, 22, 23];
const NAMES = ['root', 'hips', 'spine', 'chest', 'neck1', 'neck2', 'head', 'jaw', 'earL', 'earR', 'tail1', 'tail2', 'tail3', 'FL1', 'FL2', 'FL3', 'FR1', 'FR2', 'FR3', 'HL1', 'HL2', 'HL3', 'HR1', 'HR2', 'HR3'];

// Leg cross-sections per segment: [u along the segment, half width (x), radius forward, radius backward], in H units.
const LEG_F = [
  [[-0.25, 0.05, 0.09, 0.08], [0.3, 0.062, 0.1, 0.1], [0.8, 0.05, 0.075, 0.085], [1.12, 0.036, 0.05, 0.05]],
  [[-0.14, 0.04, 0.055, 0.06], [0.15, 0.046, 0.06, 0.072], [0.6, 0.032, 0.04, 0.042], [0.9, 0.03, 0.034, 0.034], [1.05, 0.033, 0.038, 0.034]],
  [[-0.05, 0.03, 0.036, 0.032], [0.12, 0.024, 0.026, 0.026], [0.62, 0.022, 0.024, 0.026], [0.76, 0.03, 0.032, 0.037], [0.86, 0.026, 0.03, 0.028], [0.9, 0.036, 0.05, 0.036], [1.0, 0.043, 0.062, 0.04]],
];
const LEG_H = [
  [[-0.22, 0.055, 0.11, 0.12], [0.3, 0.072, 0.13, 0.14], [0.75, 0.056, 0.1, 0.1], [1.1, 0.04, 0.06, 0.06]],
  [[-0.12, 0.045, 0.07, 0.07], [0.25, 0.046, 0.065, 0.076], [0.7, 0.03, 0.036, 0.04], [0.95, 0.028, 0.032, 0.037], [1.06, 0.03, 0.034, 0.04]],
  [[-0.06, 0.03, 0.034, 0.04], [0.1, 0.024, 0.026, 0.03], [0.62, 0.022, 0.024, 0.026], [0.76, 0.03, 0.032, 0.037], [0.86, 0.026, 0.03, 0.028], [0.9, 0.036, 0.05, 0.036], [1.0, 0.043, 0.062, 0.04]],
];
// the last segment of a pawed leg: wrist/hock → toes
const PAW = [[-0.05, 0.032, 0.036, 0.036], [0.3, 0.027, 0.03, 0.03], [0.72, 0.028, 0.032, 0.03], [0.86, 0.04, 0.06, 0.032], [0.95, 0.046, 0.085, 0.034], [1.0, 0.04, 0.075, 0.03]];

/** A head station table interpolated at zf (linear between stations): [zf, y, halfWidth, up, down]. */
function rowAt(st, zf) {
  let i = 0;
  while (i < st.length - 2 && st[i + 1][0] < zf) i++;
  const a = st[i], b = st[i + 1], t = Math.min(1, Math.max(0, (zf - a[0]) / Math.max(1e-6, b[0] - a[0])));
  return a.map((v, k) => v + (b[k] - v) * t);
}
const rat = (c, base) => [c[0] / base[0], c[1] / base[1], c[2] / base[2]];
const mixTo = (out, a, b, t, k) => { out[0] = (a[0] + (b[0] - a[0]) * t) * k; out[1] = (a[1] + (b[1] - a[1]) * t) * k; out[2] = (a[2] + (b[2] - a[2]) * t) * k; };
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * The fur texture is laid around a body like a sleeve: u around the girth (top to belly), v along the length, its hairs
 * lying along v. Where the body closes in on its rump and its chest that sleeve gathers to a point: the hairs converge
 * on the tail root in a sunburst, and the rings of the gathering sleeve read as stripes across the rump. On the faces
 * that look backward (forward at the chest) the texture is projected flat instead — u still top to bottom, v outward
 * from the midline — and blended in by how squarely the surface faces that way, so the hair lies evenly across them.
 * g: the builder; v0, i0: where the torso's vertices and indices begin; rump, chest: torso rows [y, z, halfWidth,
 * rDorsal, rVentral] where the ends begin; vScale: the loft's v per metre.
 */
function endMapping(g, v0, i0, rump, chest, vScale) {
  const n = g.count - v0, P = g.p, UV = g.uv;
  if (n <= 0) return;
  const N = new Float32Array(n * 3);
  for (let t = i0; t < g.idx.length; t += 3) {
    const a = g.idx[t], b = g.idx[t + 1], c = g.idx[t + 2];
    if (a < v0 || b < v0 || c < v0) continue;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { const j = (k - v0) * 3; N[j] += fx; N[j + 1] += fy; N[j + 2] += fz; }
  }
  // the loft winds its faces one way or the other: orient the normals outward (away from the body's axis)
  let out = 0;
  const zMid = (rump[1] + chest[1]) * 0.5;
  for (let i = 0; i < n; i++) out += N[i * 3] * P[(v0 + i) * 3] + N[i * 3 + 2] * (P[(v0 + i) * 3 + 2] - zMid);
  const sgn = out < 0 ? -1 : 1;
  for (const [end, dir] of [[rump, -1], [chest, 1]]) {
    const yTop = end[0] + end[3], yBot = end[0] - end[4], W = end[2];
    const W8 = new Float32Array(n);
    let acc = 0, wsum = 0;
    for (let i = 0; i < n; i++) {
      const j = i * 3, l = Math.hypot(N[j], N[j + 1], N[j + 2]) || 1, nz = (N[j + 2] * sgn) / l;
      const z = P[(v0 + i) * 3 + 2];
      if ((z - end[1]) * dir < 0) continue;            // only past the row where the end begins
      const w = sm(0.3, 0.85, nz * dir);
      W8[i] = w;
      if (w > 0.25 && w < 0.75) { acc += UV[(v0 + i) * 2 + 1] + dir * (W - Math.abs(P[(v0 + i) * 3])) * vScale; wsum++; }
    }
    if (!wsum) continue;
    const vSide = acc / wsum;
    for (let i = 0; i < n; i++) {
      const w = W8[i];
      if (!(w > 0)) continue;
      const k = v0 + i, x = P[k * 3], y = P[k * 3 + 1];
      const up = Math.min(1, Math.max(0, (yTop - y) / (yTop - yBot))), vp = vSide - dir * (W - Math.abs(x)) * vScale;
      UV[k * 2] += (up - UV[k * 2]) * w; UV[k * 2 + 1] += (vp - UV[k * 2 + 1]) * w;
    }
  }
}

/**
 * The god's form (skinned, detail 2) is one smooth body: the hip and shoulder roots sit deeper inside the trunk, a
 * little wider set, and the rump is filled out over the thigh tops. Fauna keep their tables as they are.
 */
function heroSpec(S) {
  const wid = S.wid.slice();
  wid[1] *= 1.3; wid[2] *= 1.12; wid[5] *= 1.04;
  return { ...S, wid, legX: [S.legX[0] * 1.08, S.legX[1] * 1.04], front: S.front.map((j, i) => (i === 0 ? [j[0], j[1] - 0.06] : j)) };
}
/** Rings × around per part of the god's form at each hero tier (0 Low, 1 Medium, 2 High/Ultra). */
export const HERO_SEG = {
  torso: [[30, 26], [40, 36], [56, 48]], neck: [[14, 24], [18, 30], [24, 36]], head: [[18, 18], [24, 24], [32, 32]],
  leg: [[26, 20], [34, 24], [44, 28]],
};

/**
 * @param {string} type  key of QUAD_SPECS
 * @param {{H:number, detail?:0|1|2, skinned?:boolean, hero?:0|1|2, colours?:Object, antlers?:boolean, mane?:boolean, dot?:boolean}} o
 *   skinned + detail 2: the god's form (one continuous body); hero: its tier (segment counts, HERO_SEG)
 *   dot: only the silhouette for animals a few pixels across ({type, H, whole}: ~150 triangles, no parts or bones)
 */
export function buildQuad(type, o) {
  const skin = !!o.skinned && (o.detail === undefined ? 1 : o.detail) >= 2;   // the god's form: one smooth skinned body
  const S = skin ? heroSpec(QUAD_SPECS[type] || QUAD_SPECS.deer) : (QUAD_SPECS[type] || QUAD_SPECS.deer);
  const tier = skin ? Math.max(0, Math.min(2, o.hero | 0)) : 0;
  const H = o.H, detail = o.detail === undefined ? 1 : o.detail, hero = detail >= 2;
  const cdef = { ...S.col, ...(o.colours || {}) };
  const base = lin(cdef.base);
  const C = {};
  for (const k of Object.keys(cdef)) C[k] = rat(lin(cdef[k]), base);
  const ONE = [1, 1, 1], DARK = rat(lin('#0c0a09'), base), MOUTH = rat(lin('#5a2420'), base), TOOTH = rat(lin('#efe8d4'), base);
  const antlers = o.antlers !== undefined ? o.antlers : !!S.antlers, hasMane = o.mane !== undefined ? o.mane : !!S.mane;
  const L = S.L * H, re = S.re * H, ce = S.ce * H;
  const SEG = [6, 10, 26][detail], LSEG = [4, 6, 12][detail], HSEG = [6, 8, 18][detail];

  // ── skeleton (bind pose) ──
  const fx = S.legX[0] * H, hx = S.legX[1] * H;
  const FJ = S.front.map((j) => [j[0] * H, L / 2 + j[1] * H]), HJ = S.hind.map((j) => [j[0] * H, -L / 2 + j[1] * H]);
  const elev = (S.neck.elev * Math.PI) / 180, pitch = (S.head.pitch * Math.PI) / 180, nlen = S.neck.len * H, hlen = S.head.len * H;
  const Nb = [(S.top[6] + S.bot[6]) * 0.5 * H + (S.top[6] - S.bot[6]) * 0.12 * H, L / 2 + ce * 0.45];
  const Hj = [Nb[0] + Math.sin(elev) * nlen, Nb[1] + Math.cos(elev) * nlen];
  const hd = [-Math.sin(pitch), Math.cos(pitch)], hn = [Math.cos(pitch), Math.sin(pitch)];   // head axis and its dorsal normal, as [y, z]
  const headPt = (zf, yy) => [Hj[0] + hd[0] * zf * hlen + hn[0] * yy * H, Hj[1] + hd[1] * zf * hlen + hn[1] * yy * H];
  const droop = (S.tail.droop * Math.PI) / 180, tlen = S.tail.len * H;
  const Tb = [(S.top[0] * 0.45 + S.top[1] * 0.55) * H, -L / 2 - re * 0.82], td = [-Math.sin(droop), -Math.cos(droop)];
  const earBase = headPt(S.ear.z, S.head.st[0][3] * 0.8 + S.ear.up);
  const earX = S.head.st[1][2] * H * 0.72;
  const jawP = headPt(0.2, -S.head.st[1][4] * 0.55);
  const pos = new Array(QB.N);
  pos[QB.root] = [0, 0, 0]; pos[QB.hips] = [0, HJ[0][0], -L / 2]; pos[QB.spine] = [0, (S.top[3] * 0.7 + S.bot[3] * 0.3) * H, 0]; pos[QB.chest] = [0, (S.top[5] * 0.62 + S.bot[5] * 0.38) * H, L * 0.36];
  pos[QB.neck1] = [0, Nb[0], Nb[1]]; pos[QB.neck2] = [0, (Nb[0] + Hj[0]) / 2, (Nb[1] + Hj[1]) / 2]; pos[QB.head] = [0, Hj[0], Hj[1]]; pos[QB.jaw] = [0, jawP[0], jawP[1]];
  pos[QB.earL] = [earX, earBase[0], earBase[1]]; pos[QB.earR] = [-earX, earBase[0], earBase[1]];
  for (let i = 0; i < 3; i++) pos[QB.tail1 + i] = [0, Tb[0] + td[0] * tlen * i / 3, Tb[1] + td[1] * tlen * i / 3];
  for (let i = 0; i < 3; i++) { pos[QB.FL + i] = [fx, FJ[i][0], FJ[i][1]]; pos[QB.FR + i] = [-fx, FJ[i][0], FJ[i][1]]; pos[QB.HL + i] = [hx, HJ[i][0], HJ[i][1]]; pos[QB.HR + i] = [-hx, HJ[i][0], HJ[i][1]]; }
  const segInfo = (J) => { const len = [], ang = []; for (let i = 0; i < 3; i++) { const dy = J[i + 1][0] - J[i][0], dz = J[i + 1][1] - J[i][1]; len.push(Math.hypot(dy, dz)); ang.push(Math.atan2(dz, -dy)); } return { len, ang }; };
  const fInfo = segInfo(FJ), hInfo = segInfo(HJ);
  if (o.dot) return { type, H, spec: S, base, whole: dotSilhouette() };

  /**
   * The silhouette of the animal for its most distant level: body, neck, head and tail in a handful of four-sided rings,
   * each leg one tapering three-sided shaft from the shoulder (hip) to the hoof, and the horns or antlers as single
   * spikes — the shape and colours that still read at a few pixels, at a fifth of the far model's triangles.
   */
  function dotSilhouette() {
    const g = new Geo(false);
    const zs = [-L / 2 - re, -L * 0.3, L * 0.3, L / 2 + ce];
    const ti = [0, 2, 4, 7];
    g.sag(zs.map((z, i) => { const k = ti[i], hh = (S.top[k] - S.bot[k]) * 0.5 * H; return [(S.top[k] + S.bot[k]) * 0.5 * H, z, S.wid[k] * H, hh, hh]; }), {
      seg: 4, capS: true, capE: true, col: (t, sd, out) => mixTo(out, ONE, C.belly, sd > 0.6 ? 0.7 : 0, sd < 0.3 ? 0.85 : 1),
    });
    const r0 = S.neck.r0, r1 = S.neck.r1;
    g.sag([[Nb[0] - r0[2] * H * 0.25, Nb[1] - nlen * 0.22, r0[0] * H, r0[1] * H, r0[2] * H], [Hj[0], Hj[1], r1[0] * H * 0.9, r1[1] * H * 0.9, r1[2] * H * 0.9]], { seg: 4, capE: true, col: ONE });
    const st = S.head.st, hp0 = headPt(st[0][0], st[0][1]), hpm = headPt(st[1][0], st[1][1]), hp1 = headPt(st[st.length - 1][0], st[st.length - 1][1]);
    g.sag([[hp0[0], hp0[1], st[0][2] * H, st[0][3] * H, st[0][4] * H], [hpm[0], hpm[1], st[1][2] * H, st[1][3] * H, st[1][4] * H], [hp1[0], hp1[1], st[st.length - 1][2] * H * 0.8, st[st.length - 1][3] * H * 0.8, st[st.length - 1][4] * H * 0.8]], {
      seg: 4, capS: true, capE: true, col: C.face || ONE,
    });
    const tr = S.tail.r0 * H * (S.tail.kind === 'bushy' ? 1.6 : 1);
    g.sag([[Tb[0], Tb[1], tr, tr, tr], [Tb[0] + td[0] * tlen, Tb[1] + td[1] * tlen, tr * 0.5, tr * 0.5, tr * 0.5]], { seg: 3, capE: true, col: S.tail.kind === 'hair' && C.mane ? C.mane : ONE });
    const R = S.legR * H, pts = C.points || ONE;
    for (const [J, x, tab] of [[FJ, fx, LEG_F], [HJ, hx, LEG_H]]) {
      for (const sx of [-1, 1]) {
        g.loft([[x * sx, J[0][0], J[0][1], tab[0][1][1] * R, tab[0][1][2] * R, tab[0][1][3] * R], [x * sx, J[2][0], J[2][1], tab[2][1][1] * R, tab[2][1][2] * R, tab[2][1][3] * R], [x * sx, 0.004 * H, J[3][1], tab[2][6][1] * R, tab[2][6][2] * R, tab[2][6][3] * R]], {
          seg: 3, capE: true, col: (t, sd, out) => mixTo(out, ONE, pts, sm(0.3, 1, t), 1),
        });
      }
    }
    // horns and antlers: one spike each side, where they stand on the brow
    const hornC = C.horn || C.antler || TOOTH, top = headPt(0.02, st[0][3] * 0.75);
    const spike = S.horns === 'cattle' || S.horns === 'bull' ? [0.17, 0.12, 0.08, 0.022] : S.horns === 'goat' ? [0.06, 0.17, -0.15, 0.02] : antlers ? [0.25, 0.55, -0.05, 0.02] : null;
    if (spike) {
      const big = S.horns === 'bull' ? 1.5 : 1;
      for (const sx of [-1, 1]) {
        const x0 = st[0][2] * H * 0.6 * sx;
        g.loft([[x0, top[0], top[1], spike[3] * H * big, spike[3] * H * big, spike[3] * H * big], [x0 + sx * spike[0] * H * big, top[0] + spike[1] * H * big, top[1] + spike[2] * H * big, 0.004 * H, 0.004 * H, 0.004 * H]], { seg: 3, capS: true, col: hornC });
      }
    }
    return g.build();
  }

  // ── piece builders (all in model space, with skin weights) ──
  const pieces = {};
  const P = (name, chan) => { const k = name + ':' + chan; if (!pieces[k]) { pieces[k] = new Geo(true); pieces[k].piece = name; pieces[k].chan = chan; } return pieces[k]; };

  const coat = (t, s, out, u) => {
    // countershading: darker along the back, the belly colour underneath, soft mottling
    const k = (0.8 + 0.2 * sm(0, 0.45, s)) * (0.93 + 0.14 * noise2(u * 31 + 3, t * 23));
    mixTo(out, ONE, C.belly, sm(0.6, 0.92, s), k);
  };
  const wool = (a, t) => 1 + 0.07 * (noise2(a * 14, t * 16) - 0.5) + 0.04 * Math.cos(a * 44 + t * 30);

  // torso
  {
    const zs = [-L / 2 - re, -L / 2 - re * 0.35, -L * 0.3, 0, L * 0.3, L / 2, L / 2 + ce * 0.6, L / 2 + ce];
    const rows = zs.map((z, i) => { const hh = (S.top[i] - S.bot[i]) * 0.5 * H; return [(S.top[i] + S.bot[i]) * 0.5 * H, z, S.wid[i] * H, hh, hh]; });
    const zmin = zs[0], zlen = zs[7] - zs[0];
    // toward the rump and the chest the rings close in on the body's axis: anything keyed to the angle around it (the
    // coat mottling, the fur texture) would converge there into a sunburst, plainly seen from the follow camera behind
    // a god's animal form. Scale the angular coordinate with the closing ring so its density stays even.
    const endK = (t) => Math.min(1, Math.max(0.12, Math.min(t, 1 - t) / 0.16));
    const bodyG = P('body', 'fur'), bodyV0 = bodyG.count, bodyI0 = bodyG.idx.length;
    // the god's form: rounder sections and the muscles under the coat (shoulder blade, ribcage, flank, haunch)
    const anatomy = (a, t) => {
      const u = (zmin + t * zlen + L / 2) / L, sd = 1 - Math.abs(2 * a - 1), lat = Math.sin(Math.PI * sd);
      const g = (u0, w) => Math.exp(-(((u - u0) / w) ** 2)), band = (s0) => Math.exp(-(((sd - s0) / 0.15) ** 2));
      return (1 + 0.06 * g(0.78, 0.1) * band(0.25) - 0.05 * g(0.35, 0.12) * lat + 0.07 * g(0.12, 0.1) * lat + 0.04 * g(0.6, 0.15) * band(0.72)) * (S.wool ? wool(a, t) : 1);
    };
    bodyG.sag(rows, {
      n: skin ? HERO_SEG.torso[tier][0] : [7, 12, 30][detail], seg: skin ? HERO_SEG.torso[tier][1] : SEG, capS: true, capE: true,
      e: type === 'cattle' || type === 'bull' ? (skin ? 2.15 : 2.5) : (skin ? 2.05 : 2.25), vScale: 1 / H, vArc: true,
      rmod: skin ? anatomy : S.wool ? wool : undefined,
      weights: (t, w) => { const u = (zmin + t * zlen + L / 2) / L; if (u < 0.5) { w[0] = QB.hips; w[1] = QB.spine; w[2] = sm(0.12, 0.5, u); } else { w[0] = QB.spine; w[1] = QB.chest; w[2] = sm(0.5, 0.82, u); } },
      col: (t, s, out, a) => {
        coat(t, s, out, 0.5 + (a - 0.5) * endK(t));
        if (C.saddle) { const m = sm(0.42, 0.12, s) * sm(0.05, 0.2, t) * 0.85; mixTo(out, out, C.saddle, m, 1); }
        if (C.rump && t < 0.16 && s > 0.25) mixTo(out, out, C.rump, sm(0.16, 0.08, t) * sm(0.25, 0.4, s), 1);
        if (S.wool) { const k = 0.9 + 0.2 * noise2((0.5 + (a - 0.5) * endK(t)) * 26, t * 30); out[0] *= k; out[1] *= k; out[2] *= k; }
      },
    });
    endMapping(bodyG, bodyV0, bodyI0, rows[1], rows[6], 1 / H);
  }
  // neck
  {
    const r0 = S.neck.r0, r1 = S.neck.r1, ruff = 1 + (S.ruff || 0), rows = [];
    for (let i = 0; i <= 4; i++) {
      const t = i / 4, k = t * t * (3 - 2 * t), bulge = i === 0 ? 0.92 : 1;
      const arch = Math.sin(t * Math.PI) * nlen * (type === 'horse' ? 0.06 : 0.02);   // a crest: the neck arches upward a little
      rows.push([Nb[0] + Math.sin(elev) * nlen * t + Math.cos(elev) * arch - (i === 0 ? r0[2] * H * 0.25 : 0), Nb[1] + Math.cos(elev) * nlen * t - Math.sin(elev) * arch - (i === 0 ? nlen * 0.22 : 0),
        (r0[0] + (r1[0] - r0[0]) * k) * H * bulge * (1 + (ruff - 1) * (1 - t * t)) * (i === 4 ? 0.9 : 1), (r0[1] + (r1[1] - r0[1]) * k) * H * bulge * (1 + (ruff - 1) * (1 - t * t)) * (i === 4 ? 0.9 : 1), (r0[2] + (r1[2] - r0[2]) * k) * H * bulge * (1 + (ruff - 1) * (1 - t * t)) * (i === 4 ? 0.9 : 1)]);
    }
    // the god's form: the neck starts deeper inside the chest, open there (no cap to show as a collar)
    if (skin) { const r = rows[0]; rows.unshift([r[0] - Math.sin(elev) * nlen * 0.2 - r[4] * 0.2, r[1] - Math.cos(elev) * nlen * 0.2, r[2] * 0.9, r[3] * 0.9, r[4] * 0.9]); }
    P('neck', 'fur').sag(rows, {
      n: skin ? HERO_SEG.neck[tier][0] : [4, 6, 14][detail], seg: skin ? HERO_SEG.neck[tier][1] : Math.max(5, SEG - 2), capS: !skin, capE: true, e: 2.15, vScale: 1 / H, rmod: S.wool ? wool : undefined,
      weights: (t, w) => { if (t < 0.3) { w[0] = QB.chest; w[1] = QB.neck1; w[2] = sm(0.08, 0.3, t); } else if (t < 0.68) { w[0] = QB.neck1; w[1] = QB.neck2; w[2] = sm(0.3, 0.68, t); } else { w[0] = QB.neck2; w[1] = QB.head; w[2] = sm(0.72, 1.0, t) * 0.9; } },
      col: (t, s, out, a) => { coat(t, s, out, a + 5); if (C.saddle) mixTo(out, out, C.saddle, sm(0.4, 0.1, s) * 0.7, 1); if (C.face && t > 0.8) mixTo(out, out, C.face, sm(0.8, 0.95, t), 1); },
    });
    if (S.mane === 'lion' && hasMane) {
      // the mane: a deep shaggy collar from the withers to the cheeks
      const mrows = [];
      for (let i = 0; i <= 5; i++) {
        const t = -0.42 + (i / 5) * 1.5, k = Math.sin((i / 5) * Math.PI) ** 0.55;
        mrows.push([Nb[0] + Math.sin(elev) * nlen * t - (1 - i / 5) * 0.07 * H, Nb[1] + Math.cos(elev) * nlen * t, (0.05 + 0.2 * k) * H, (0.05 + 0.2 * k) * H, (0.06 + 0.27 * k) * H]);
      }
      P('neck', hero ? 'hair' : 'fur').sag(mrows, {
        n: skin ? [12, 16, 22][tier] : [5, 7, 16][detail], seg: skin ? [30, 36, 44][tier] : SEG, capS: true, capE: true, vScale: 1 / H,
        // the god's lion: heavy locks (lobes round and along the collar, ragged at the back), not a smooth ball
        rmod: skin ? (a, t) => { const lk = 0.5 + 0.5 * Math.sin(a * 6.2832 * 7 + 3 * noise2(t * 5, a * 3)), lt = 0.5 + 0.5 * Math.sin(t * 6.2832 * 2.5 + 2 * noise2(a * 9, 1));
          return 1 + 0.17 * lk * lk + 0.06 * lt + 0.06 * (noise2(a * 16, t * 12) - 0.5) - 0.12 * sm(0.75, 1, t) * (1 - lk); }
          : (a, t) => 1 + 0.1 * (noise2(a * 16, t * 12) - 0.5) + 0.05 * Math.cos(a * (hero ? 80 : 30)),
        weights: (t, w) => { if (t < 0.45) { w[0] = QB.chest; w[1] = QB.neck1; w[2] = sm(0.1, 0.45, t); } else { w[0] = QB.neck1; w[1] = QB.neck2; w[2] = sm(0.45, 0.9, t); } },
        col: skin ? (t, s, out, a) => { const lk = 0.5 + 0.5 * Math.sin(a * 6.2832 * 7 + 3 * noise2(t * 5, a * 3)), k = (0.55 + 0.35 * lk) * (0.85 + 0.35 * noise2(a * 60, t * 4));
          mixTo(out, C.mane, DARK, 0.35 * (1 - lk) + 0.25 * sm(0.3, 0, t), k); mixTo(out, out, ONE, sm(0.8, 1, t) * 0.3, 1); }
          : (t, s, out, a) => { const k = 0.7 + 0.6 * noise2(a * 40, t * 14); mixTo(out, C.mane, ONE, sm(0.75, 1, t) * 0.5 + 0.12 * sm(0.5, 0, s), k); },
      });
    }
    if (S.mane === 'horse' && hasMane) {
      if (hero) {
        const g = P('neck', 'hair');
        if (skin) {
          // the mane: a sheet lying on the crest and the left side of the neck (it was a row of locks buried in the neck
          // whose tips poked out as jagged teeth), stood off the coat and flaring at the hem, streaked along its strands
          const st = rows.slice(skin ? 1 : 0).map((r, i, all) => { const t = i / (all.length - 1), f = sm(0, 0.15, t) * sm(1.04, 0.85, t); return [r[0], r[1], r[2] * 1.08 + 0.006 * H, r[3] + (0.01 + 0.022 * f) * H, r[4]]; });
          g.sag(st, {
            n: HERO_SEG.neck[tier][0], seg: [10, 12, 16][tier], arc: [-0.035, 0.3], e: 2.15, capS: false, capE: false, vScale: 1 / H,
            rmod: (a, t) => 1 + 0.045 * sm(0.12, 0.3, a) + 0.03 * (noise2(a * 30, t * 6) - 0.5),
            weights: (t, w) => { if (t < 0.45) { w[0] = QB.neck1; w[1] = QB.neck2; w[2] = sm(0.1, 0.45, t); } else { w[0] = QB.neck2; w[1] = QB.head; w[2] = sm(0.65, 1, t) * 0.7; } },
            col: (t, s2, out, a) => { const k = (0.38 + 0.55 * noise2(a * 40, t * 2.5)) * (0.8 + 0.25 * noise2(a * 120, t * 8)) * (0.75 + 0.25 * sm(0, 0.06, a) * sm(0.3, 0.22, a)); mixTo(out, C.mane, C.mane, 0, k); },
          });
          for (let i = 0; i < 9; i++) {         // a few loose locks below the hem, so its edge is ragged, not ruled
            const t = 0.12 + (i / 8) * 0.78, k = t * t * (3 - 2 * t), up = (r0[1] + (r1[1] - r0[1]) * k) * H, side = (r0[0] + (r1[0] - r0[0]) * k) * H;
            const cy = Nb[0] + Math.sin(elev) * nlen * t + Math.cos(elev) * up * 0.45, cz = Nb[1] + Math.cos(elev) * nlen * t - Math.sin(elev) * up * 0.45;
            const wob = noise2(i * 3.1, 1) - 0.5, bone = t < 0.5 ? [QB.neck1, QB.neck2, sm(0.15, 0.5, t)] : [QB.neck2, QB.head, sm(0.6, 1, t) * 0.7];
            g.blade([side * 1.12 + 0.008 * H, cy, cz], [0.18, -0.97, -0.12 + wob * 0.25], [0, 0.25, 1], (0.07 + 0.05 * noise2(i, 7)) * H, (u) => 0.022 * H * (1 - u * 0.85), { n: 3, bend: 0.15, camber: 0.25, col: (u, k2, out) => mixTo(out, C.mane, C.mane, 0, 0.75 + 0.4 * noise2(i, u * 4)), weights: (u, w) => { w[0] = bone[0]; w[1] = bone[1]; w[2] = bone[2]; } });
          }
        } else {
          for (let i = 0; i < 26; i++) {       // locks falling to the left of the crest
            const t = 0.06 + (i / 25) * 0.9, k = t * t * (3 - 2 * t);
            const cy = Nb[0] + Math.sin(elev) * nlen * t + Math.cos(elev) * (r0[1] + (r1[1] - r0[1]) * k) * H * 0.96, cz = Nb[1] + Math.cos(elev) * nlen * t - Math.sin(elev) * (r0[1] + (r1[1] - r0[1]) * k) * H * 0.96;
            const wob = noise2(i * 3.1, 1) - 0.5, len = (0.2 + 0.1 * noise2(i, 7)) * H;
            const bone = t < 0.5 ? [QB.neck1, QB.neck2, sm(0.15, 0.5, t)] : [QB.neck2, QB.head, sm(0.6, 1, t) * 0.7];
            g.blade([0.012 * H, cy, cz], [0.5 + wob * 0.2, -0.82, -0.2 + wob * 0.3], [0, 0.3, 1], len, (u) => 0.03 * H * (1 - u * 0.75), { n: 4, bend: -0.2, camber: 0.3, col: (u, k2, out) => { const c = 0.8 + 0.5 * noise2(i, u * 4); mixTo(out, C.mane, C.mane, 0, c); }, weights: (u, w) => { w[0] = bone[0]; w[1] = bone[1]; w[2] = bone[2]; } });
          }
        }
        // forelock
        const fp = headPt(0.02, S.head.st[0][3] * 0.9);
        for (let i = -1; i <= 1; i++) g.blade([i * 0.02 * H, fp[0], fp[1]], [i * 0.25, hd[0] * 0.9 + 0.1, hd[1] * 0.9 + 0.25], [1, 0, 0], 0.17 * H, (u) => 0.025 * H * (1 - u * 0.8), { n: 3, bend: 0.3, col: C.mane, weights: (u, w) => { w[0] = QB.head; w[1] = QB.head; w[2] = 0; } });
      } else {
        const rows2 = [];
        for (let i = 0; i <= 3; i++) { const t = 0.05 + (i / 3) * 0.9, k = t * t * (3 - 2 * t), up = (r0[1] + (r1[1] - r0[1]) * k) * H; rows2.push([Nb[0] + Math.sin(elev) * nlen * t + Math.cos(elev) * up, Nb[1] + Math.cos(elev) * nlen * t - Math.sin(elev) * up, 0.02 * H, 0.035 * H, 0.05 * H]); }
        P('neck', 'fur').sag(rows2, { seg: 4, capS: true, capE: true, col: C.mane, weights: (t, w) => { w[0] = QB.neck1; w[1] = QB.neck1; w[2] = 0; } });
      }
    }
  }
  // bristle ridge of the boar (and the wolf's hackles when heroic)
  if (S.mane === 'ridge') {
    const g = P('body', hero ? 'hair' : 'fur');
    if (hero) {
      for (let i = 0; i < 34; i++) {
        const z = L / 2 + ce * 0.5 - (i / 33) * L * 0.95, u = (z + L / 2) / L, yTop = (S.top[5] + (S.top[3] - S.top[5]) * Math.min(1, Math.max(0, (L / 2 - z) / (L / 2)))) * H;
        g.blade([(noise2(i, 2) - 0.5) * 0.02 * H, yTop - 0.012 * H, z], [0, 0.9, -0.45], [1, 0, 0], (0.07 + 0.05 * noise2(i, 5)) * H * (0.5 + 0.5 * sm(0, 0.5, u)), (t) => 0.02 * H * (1 - t), { n: 2, col: C.mane, weights: (t, w) => { w[0] = u > 0.5 ? QB.chest : QB.spine; w[1] = w[0]; w[2] = 0; } });
      }
    } else {
      g.sag([[S.top[4] * H, L * 0.25, 0.02 * H, 0.03 * H, 0.03 * H], [S.top[5] * H + 0.02 * H, L / 2, 0.025 * H, 0.05 * H, 0.04 * H], [S.top[6] * H + 0.02 * H, L / 2 + ce * 0.6, 0.02 * H, 0.04 * H, 0.04 * H]], { seg: 4, capS: true, capE: true, col: C.mane, weights: (t, w) => { w[0] = QB.chest; w[1] = QB.chest; w[2] = 0; } });
    }
  }

  // head
  {
    const st = S.head.st, jawed = hero;
    const rows = st.map((r, i) => { const p = headPt(r[0], r[1]); return [p[0], p[1], r[2] * H, r[3] * H, r[4] * H * (jawed && !skin && r[0] > 0.25 ? 0.6 : 1)]; });
    const muzzleC = C.muzzle || C.belly, nose = type === 'wolf' || type === 'lion' || type === 'deer' || type === 'stag' || type === 'cattle' || type === 'bull' || type === 'goat' || type === 'sheep';
    // the god's form: ONE head loft from inside the neck to a domed muzzle, its lower half below the lip line skinned to
    // the jaw (the mouth opens in the same skin, its lip band painted as the mouth); a wet nose pad on the dome
    const LIP = 0.58, zOf = (r) => r[0] * hlen;
    let hrows = rows, tOfZ = null;
    if (skin) {
      const last = st[st.length - 1], tip = (zf, k) => { const p = headPt(zf, last[1]); return [p[0], p[1], last[2] * H * k, last[3] * H * k, last[4] * H * k]; };
      const back = headPt(-0.16, st[0][1]);
      hrows = [[back[0], back[1], st[0][2] * H * 0.82, st[0][3] * H * 0.82, st[0][4] * H * 0.82], ...rows, tip(1 + 0.015 * H / hlen, 0.6), tip(1 + 0.03 * H / hlen, 0.15)];
      const z0 = -0.16 * hlen, z1 = (1 + 0.03 * H / hlen) * hlen;
      tOfZ = (t) => (z0 + t * (z1 - z0)) / hlen;      // ≈ the station's zf (the stations are nearly evenly spread along the head)
    }
    const headZ = (t) => (tOfZ ? tOfZ(t) : t);
    const jawK = (t) => sm(0.14, 0.42, headZ(t));      // how much of the jaw's turn the lower face takes, back to front
    const headOpts = {
      n: skin ? HERO_SEG.head[tier][0] : [5, 8, 18][detail], seg: skin ? HERO_SEG.head[tier][1] : HSEG, capS: !skin, capE: true, e: 2.2, vScale: 1 / H,
      weights: (t, w) => { w[0] = QB.head; w[1] = QB.head; w[2] = 0; },
      col: (t0, s, out, a) => {
        const t = skin ? Math.min(1, Math.max(0, headZ(t0))) : t0;
        coat(t, s, out, a + 9);
        if (C.face) mixTo(out, out, C.face, 1, 1);
        else {
          if (t > 0.5) mixTo(out, out, muzzleC, sm(0.5, 0.8, t) * (C.muzzle ? 0.8 : 0.35), 1);
          if (C.saddle) mixTo(out, out, C.saddle, sm(0.4, 0.1, s) * sm(0.7, 0.4, t) * 0.6, 1);
        }
        if (type === 'horse' && o.blaze && s < 0.16 && t > 0.18 && t < 0.85) { out[0] = TOOTH[0]; out[1] = TOOTH[1]; out[2] = TOOTH[2]; }
        if (skin) {
          // the lips: a dark line that becomes the inside of the mouth when the jaw drops
          const zf = headZ(t0), lip = sm(0.06, 0.0, Math.abs(s - LIP)) * sm(0.24, 0.4, zf);
          if (lip > 0) mixTo(out, out, DARK, lip * 0.55, 1 - 0.3 * lip);
          if (zf > 1.0) mixTo(out, out, DARK, sm(1.0, 1.06, zf) * 0.5, 1);
        } else {
          if (nose && t > 0.93) mixTo(out, out, DARK, 0.85, 1);
          if (jawed && s > 0.94 && t > 0.3) mixTo(out, out, DARK, 0.6, 1);
        }
        if (!hero && detail === 1) { const side = Math.abs(a - 0.5); if (Math.abs(t - 0.3) < 0.07 && side > 0.16 && side < 0.3) mixTo(out, out, DARK, 0.9, 1); }   // painted eyes
      },
    };
    if (!skin) P('head', 'fur').sag(hrows, headOpts);
    else {
      // two sheets meeting at the lip line (their normals are welded smooth afterwards, so the closed head shows no seam):
      // the upper face on the head bone, the lower face turning with the jaw; a dark mouth inside, seen when it opens
      const segU = Math.round(headOpts.seg * LIP), segL = headOpts.seg - segU;
      P('head', 'fur').sag(hrows, { ...headOpts, seg: segU, arc: [-LIP / 2, LIP / 2] });
      P('head', 'fur').sag(hrows, { ...headOpts, seg: segL, arc: [LIP / 2, 1 - LIP / 2], weights: (t, w) => { w[0] = QB.head; w[1] = QB.jaw; w[2] = jawK(t); } });
      const mz0 = 0.26, mz1 = 0.96, mrows = [];
      for (let i = 0; i <= 6; i++) {
        const zf = mz0 + (mz1 - mz0) * (i / 6), r = rowAt(st, zf), p = headPt(zf, r[1]), k = 0.8 - 0.1 * (i / 6);
        mrows.push([p[0], p[1], r[2] * H * k, r[3] * H * k, r[4] * H * k]);
      }
      P('head', 'hair').sag(mrows, {
        n: 10, seg: 12, capS: true, capE: true, vScale: 1 / H,
        vweights: (t, a, sd, w) => { const zf = mz0 + (mz1 - mz0) * t; w[0] = QB.head; w[1] = QB.jaw; w[2] = sm(LIP - 0.15, LIP + 0.1, sd) * sm(0.2, 0.36, zf); },
        col: (t, sd, out) => mixTo(out, MOUTH, MOUTH, 0, 0.55 + 0.35 * t),
      });
    }
    if (skin) {
      // the nose pad (rhinarium): a small, flattened, wet ball on the front of the dome
      const last = st[st.length - 1], np = headPt(1 + 0.022 * H / hlen, last[1] + last[3] * 0.25), g = P('head', 'eye'), nw = last[2] * H * 0.62;
      g.bone = QB.head; g.ball([0, np[0], np[1]], [nw, last[3] * H * 0.42, nw * 0.62], DARK, { seg: 10, rings: 6 });
      // teeth for the meat-eaters: hidden inside the closed mouth, bared when the jaw drops
      if (type === 'wolf' || type === 'lion') {
        const gt = P('head', 'hard'), tl = (type === 'lion' ? 0.05 : 0.04) * H;
        for (const sx of [-1, 1]) {
          const up = headPt(0.84, st[3][1] + st[3][3] * 0.1), lo = headPt(0.78, st[3][1] - st[3][4] * 0.5), x = st[3][2] * H * 0.55 * sx, tu = tl * 0.75;
          gt.bone = QB.head; gt.loft([[x, up[0], up[1], 0.011 * H, 0.011 * H, 0.011 * H], [x, up[0] - tu, up[1] + tu * 0.1, 0.002 * H, 0.002 * H, 0.002 * H]], { seg: 5, col: TOOTH, capS: true });
          gt.bone = QB.jaw; gt.loft([[x * 0.86, lo[0], lo[1], 0.009 * H, 0.009 * H, 0.009 * H], [x * 0.86, lo[0] + tu * 0.8, lo[1] + tu * 0.1, 0.002 * H, 0.002 * H, 0.002 * H]], { seg: 5, col: TOOTH, capS: true, weights: (t, w) => { w[0] = QB.jaw; w[1] = QB.jaw; w[2] = 0; } });
        }
      }
    } else if (jawed) {
      // lower jaw: hinge under the eye, chin under the nose
      const jr = [];
      for (let i = 0; i <= 4; i++) {
        const zf = 0.16 + (i / 4) * 0.8, k = i / 4;
        const dn = st[1][4] + (st[3][4] - st[1][4]) * k, yc = st[1][1] + (st[4][1] - st[1][1]) * k - dn * 0.78;
        const p = headPt(zf, yc), w = (st[1][2] * 0.9 + (st[3][2] * 0.95 - st[1][2] * 0.9) * k) * H * (i === 4 ? 0.6 : 1);
        jr.push([p[0], p[1], w, dn * 0.26 * H, dn * 0.36 * H * (i === 4 ? 0.6 : 1)]);
      }
      P('head', 'fur').sag(jr, {
        n: 8, seg: Math.max(8, HSEG - 6), capS: true, capE: true, vScale: 1 / H,
        weights: (t, w) => { w[0] = QB.jaw; w[1] = QB.jaw; w[2] = 0; },
        col: (t, s, out, a) => { if (s < 0.22) { mixTo(out, MOUTH, MOUTH, 0, 1 + 0.4 * sm(0.3, 0, s)); } else { coat(t, 1, out, a); if (C.face) mixTo(out, out, C.face, 1, 1); else mixTo(out, out, muzzleC, 0.6, 1); } },
      });
      // teeth for the meat-eaters, tusks for the boar
      if (type === 'wolf' || type === 'lion') {
        const g = P('head', 'hard'), tl = (type === 'lion' ? 0.05 : 0.04) * H;
        for (const sx of [-1, 1]) {
          const up = headPt(0.86, st[3][1] - st[3][4] * 0.55), lo = headPt(0.8, st[3][1] - st[3][4] * 0.95), x = st[3][2] * H * 0.62 * sx;
          g.bone = QB.head; g.loft([[x, up[0], up[1], 0.012 * H, 0.012 * H, 0.012 * H], [x, up[0] - tl, up[1] + tl * 0.1, 0.002 * H, 0.002 * H, 0.002 * H]], { seg: 5, col: TOOTH, capS: true });
          g.bone = QB.jaw; g.loft([[x * 0.86, lo[0], lo[1], 0.01 * H, 0.01 * H, 0.01 * H], [x * 0.86, lo[0] + tl * 0.8, lo[1] + tl * 0.1, 0.002 * H, 0.002 * H, 0.002 * H]], { seg: 5, col: TOOTH, capS: true, weights: (t, w) => { w[0] = QB.jaw; w[1] = QB.jaw; w[2] = 0; } });
        }
      }
    }
    if (S.tusks) {
      const g = P('head', hero ? 'hard' : 'fur');
      for (const sx of [-1, 1]) {
        const b0 = headPt(0.74, st[2][1] - st[2][4] * 0.6), x = st[2][2] * H * 0.95 * sx, r = 0.016 * H;
        g.loft([[x, b0[0], b0[1], r, r, r], [x + sx * 0.03 * H, b0[0] + 0.03 * H, b0[1] + 0.035 * H, r * 0.8, r * 0.8, r * 0.8], [x + sx * 0.035 * H, b0[0] + 0.085 * H, b0[1] + 0.02 * H, r * 0.2, r * 0.2, r * 0.2]], { n: hero ? 6 : 3, seg: hero ? 6 : 4, col: C.tusk, capS: true, weights: (t, w) => { w[0] = hero ? QB.jaw : QB.head; w[1] = w[0]; w[2] = 0; } });
      }
    }
    // eyes
    if (hero) {
      const g = P('head', 'eye'), fr = type === 'wolf' || type === 'lion', er = (fr ? 0.017 : 0.02) * H;
      for (const sx of [-1, 1]) { const p = headPt(fr ? 0.36 : 0.3, st[1][1] + st[1][3] * (fr ? 0.42 : 0.3)); g.bone = QB.head; g.ball([st[1][2] * H * (fr ? 0.6 : 0.86) * sx, p[0], p[1]], [er, er, er], ONE, { seg: 8, rings: 6 }); }
    }
    // ears
    {
      const g = P('head', 'fur'), e = S.ear, el = e.len * H, ew = e.w * H, earRoot = headPt(S.ear.z, S.head.st[0][3] * 0.35);
      for (const sx of [-1, 1]) {
        const dir = [Math.sin(e.out) * sx, Math.cos(e.out) * hn[0] - 0.25 * hd[0], Math.cos(e.out) * hn[1] - 0.25 * hd[1]];
        const bx = earX * sx, bone = sx > 0 ? QB.earL : QB.earR;
        g.loft([[bx * 0.92, earRoot[0], earRoot[1], ew * 0.5, ew * 0.45, ew * 0.45], [bx, earBase[0], earBase[1], ew * 0.52, ew * 0.4, ew * 0.42], [bx + dir[0] * el * 0.45, earBase[0] + dir[1] * el * 0.45, earBase[1] + dir[2] * el * 0.45, ew * 0.62, ew * 0.2, ew * 0.26], [bx + dir[0] * el, earBase[0] + dir[1] * el, earBase[1] + dir[2] * el, ew * 0.08, ew * 0.05, ew * 0.05]], {
          n: hero ? 8 : 4, seg: hero ? 8 : 4, capE: true, hint: [0, hd[0], hd[1]],
          weights: (t, w) => { w[0] = QB.head; w[1] = bone; w[2] = sm(0.2, 0.55, t); },
          col: (t, s, out) => { if (C.face) mixTo(out, C.face, C.face, 0, 1); else mixTo(out, ONE, C.points, s < 0.5 ? 0.6 : 0.1, s < 0.5 ? 0.8 : 1); },
        });
      }
    }
    // horns and antlers
    const hornC = C.horn || C.antler || TOOTH;
    const hornW = (t, w) => { w[0] = QB.head; w[1] = QB.head; w[2] = 0; };
    const hp = headPt(0.02, st[0][3] * 0.75), hg = () => P('head', hero ? 'hard' : 'fur');
    if (S.horns === 'cattle' || S.horns === 'bull') {
      const big = S.horns === 'bull' ? 1.5 : 1, r = 0.024 * H * big;
      for (const sx of [-1, 1]) {
        const x0 = st[0][2] * H * 0.75 * sx;
        hg().loft([[x0, hp[0], hp[1], r, r, r], [x0 + sx * 0.11 * H * big, hp[0] + 0.02 * H, hp[1] + 0.02 * H, r * 0.9, r * 0.9, r * 0.9], [x0 + sx * 0.19 * H * big, hp[0] + 0.09 * H * big, hp[1] + 0.07 * H * big, r * 0.6, r * 0.6, r * 0.6], [x0 + sx * 0.17 * H * big, hp[0] + 0.2 * H * big, hp[1] + 0.12 * H * big, r * 0.08, r * 0.08, r * 0.08]],
          { n: hero ? 12 : 5, seg: hero ? 10 : 5, capS: true, weights: hornW, col: (t, s, out) => mixTo(out, hornC, DARK, sm(0.75, 1, t) * 0.6, 1) });
      }
    } else if (S.horns === 'goat') {
      const r = 0.02 * H;
      for (const sx of [-1, 1]) {
        const x0 = st[0][2] * H * 0.5 * sx;
        hg().loft([[x0, hp[0], hp[1], r, r * 1.3, r * 1.3], [x0 + sx * 0.02 * H, hp[0] + 0.1 * H, hp[1] - 0.04 * H, r * 0.85, r * 1.1, r * 1.1], [x0 + sx * 0.05 * H, hp[0] + 0.17 * H, hp[1] - 0.12 * H, r * 0.6, r * 0.8, r * 0.8], [x0 + sx * 0.09 * H, hp[0] + 0.18 * H, hp[1] - 0.21 * H, r * 0.1, r * 0.1, r * 0.1]],
          { n: hero ? 12 : 5, seg: hero ? 8 : 4, capS: true, weights: hornW, col: (t, s, out) => mixTo(out, hornC, hornC, 0, 0.8 + 0.4 * (Math.floor(t * 14) % 2)) });
      }
    }
    if (antlers) {
      // a main beam sweeping up, out and back, then forward; brow, bez and royal tines and a crown fork
      const g = hg(), u = H, r = 0.017 * H, n = hero ? 10 : 4, sg = hero ? 7 : 4;
      const ac = (t, s, out) => mixTo(out, hornC, TOOTH, sm(0.7, 1, t) * 0.7, 0.85 + 0.3 * noise2(t * 30, s * 5));
      for (const sx of [-1, 1]) {
        const x0 = st[0][2] * H * 0.55 * sx, y0 = hp[0], z0 = hp[1];
        const beam = [[x0, y0, z0, r, r, r], [x0 + sx * 0.07 * u, y0 + 0.14 * u, z0 - 0.05 * u, r * 0.95, r * 0.95, r * 0.95], [x0 + sx * 0.2 * u, y0 + 0.3 * u, z0 - 0.12 * u, r * 0.8, r * 0.8, r * 0.8],
          [x0 + sx * 0.27 * u, y0 + 0.46 * u, z0 - 0.08 * u, r * 0.62, r * 0.62, r * 0.62], [x0 + sx * 0.24 * u, y0 + 0.58 * u, z0 + 0.04 * u, r * 0.1, r * 0.1, r * 0.1]];
        g.loft(beam, { n: n + 4, seg: sg, capS: true, weights: hornW, col: ac });
        const tine = (at, dx, dy, dz, len) => { const b = beam[at]; g.loft([[b[0], b[1], b[2], r * 0.7, r * 0.7, r * 0.7], [b[0] + sx * dx * len * 0.5 * u, b[1] + dy * len * 0.4 * u, b[2] + dz * len * 0.6 * u, r * 0.5, r * 0.5, r * 0.5], [b[0] + sx * dx * len * u, b[1] + dy * len * u, b[2] + dz * len * u, r * 0.08, r * 0.08, r * 0.08]], { n: Math.max(3, n - 4), seg: Math.max(4, sg - 2), weights: hornW, col: ac }); };
        tine(0, 0.15, 0.55, 0.85, 0.2); tine(1, 0.3, 0.6, 0.8, 0.17); tine(2, 0.25, 0.85, 0.45, 0.2); tine(3, 0.5, 0.8, -0.3, 0.16); tine(3, -0.2, 0.95, 0.25, 0.14);
      }
    }
    if (S.beard) P('head', 'fur').sag((() => { const a = headPt(0.72, st[2][1] - st[2][4] * 1.05), b = headPt(0.66, st[2][1] - st[2][4] * 1.05 - 0.11); return [[a[0], a[1], 0.02 * H, 0.02 * H, 0.02 * H], [b[0], b[1], 0.012 * H, 0.012 * H, 0.012 * H]]; })(), { seg: 4, capS: true, capE: true, col: C.points, weights: (t, w) => { w[0] = hero ? QB.jaw : QB.head; w[1] = w[0]; w[2] = 0; } });
  }

  // tail
  {
    const kind = S.tail.kind, r0 = S.tail.r0 * H, r1 = S.tail.r1 * H, dock = kind === 'hair' ? 0.32 : 1;
    const rows = [];
    for (let i = 0; i <= 4; i++) {
      const t = i / 4, bush = kind === 'bushy' ? 1 + 0.9 * Math.sin(Math.min(1, t * 1.15) * Math.PI) : 1, r = (r0 + (r1 - r0) * t) * bush * (i === 4 ? 0.5 : 1);
      rows.push([Tb[0] + td[0] * tlen * t * dock - (i === 0 ? td[0] * r0 : 0), Tb[1] + td[1] * tlen * t * dock - (i === 0 ? td[1] * r0 * 2 : 0), r, r, r]);
    }
    const tw = (t, w) => { const u = t * dock * 3; if (u < 1) { w[0] = QB.tail1; w[1] = QB.tail2; w[2] = sm(0.3, 1, u); } else { w[0] = QB.tail2; w[1] = QB.tail3; w[2] = sm(1.2, 2, u); } };
    P('tail', 'fur').sag(rows, { n: [3, 5, 12][detail], seg: Math.max(4, LSEG), capE: true, capS: true, vScale: 1 / H, weights: tw, rmod: kind === 'bushy' && hero ? (a, t) => 1 + 0.08 * Math.cos(a * 60) : undefined,
      col: (t, s, out, a) => { coat(t, 0.3, out, a); if (kind === 'short' && C.rump && s < 0.5) mixTo(out, out, C.rump, 0.9, 1); if (kind === 'bushy' && t > 0.8) mixTo(out, out, DARK, 0.5, 1); if (kind === 'hair') mixTo(out, C.mane, C.mane, 0, 1); } });
    if (kind === 'tuft') {
      const e = [Tb[0] + td[0] * tlen, Tb[1] + td[1] * tlen], tc = C.mane || C.points;
      P('tail', 'fur').sag([[e[0] - td[0] * 0.02 * H, e[1] - td[1] * 0.02 * H, r1, r1, r1], [e[0] + td[0] * 0.06 * H, e[1] + td[1] * 0.06 * H, r1 * 2.6, r1 * 2.6, r1 * 2.6], [e[0] + td[0] * 0.15 * H, e[1] + td[1] * 0.15 * H, r1 * 0.3, r1 * 0.3, r1 * 0.3]], { n: hero ? 7 : 4, seg: LSEG, capE: true, col: tc, weights: (t, w) => { w[0] = QB.tail3; w[1] = QB.tail3; w[2] = 0; } });
    } else if (kind === 'hair') {
      const e = [Tb[0] + td[0] * tlen * dock, Tb[1] + td[1] * tlen * dock];
      if (hero) {
        const g = P('tail', 'hair');
        for (let i = 0; i < 22; i++) {
          const a = (i / 22) * Math.PI * 2, t0 = 0.25 + 0.75 * noise2(i, 3), by = Tb[0] + td[0] * tlen * dock * t0, bz = Tb[1] + td[1] * tlen * dock * t0;
          g.blade([Math.sin(a) * r0 * 0.6, by, bz + Math.cos(a) * r0 * 0.4], [Math.sin(a) * 0.16, -0.97, -0.2 + Math.cos(a) * 0.1], [Math.cos(a), 0, -Math.sin(a)], tlen * (0.62 + 0.3 * noise2(i, 9)), (u) => 0.03 * H * Math.sin(Math.PI * Math.min(1, u * 0.85 + 0.12)), { n: 5, camber: 0.3,
            col: (u, k, out) => mixTo(out, C.mane, C.mane, 0, 0.75 + 0.5 * noise2(i, u * 3)), weights: (u, w) => { if (u < 0.4) { w[0] = QB.tail2; w[1] = QB.tail3; w[2] = sm(0, 0.4, u); } else { w[0] = QB.tail3; w[1] = QB.tail3; w[2] = 0; } } });
        }
      } else P('tail', 'fur').sag([[e[0], e[1], r0 * 0.8, r0 * 0.8, r0 * 0.8], [e[0] - tlen * 0.3, e[1] - tlen * 0.1, r0 * 1.5, r0 * 1.2, r0 * 1.2], [e[0] - tlen * 0.7, e[1] - tlen * 0.14, r0 * 0.4, r0 * 0.3, r0 * 0.3]], { n: 4, seg: 4, capE: true, col: C.mane, weights: (t, w) => { w[0] = QB.tail3; w[1] = QB.tail3; w[2] = 0; } });
    }
  }

  // legs (left side; mirrored for the right)
  const legPiece = (J, x, tables, boneBase, names, hind) => {
    for (let k = 0; k < 3; k++) {
      const a = J[k], b = J[k + 1], dy = b[0] - a[0], dz = b[1] - a[1];
      const tab = k === 2 && S.foot === 'paw' ? PAW : tables[k], R = S.legR * H;
      // the hoof / paw sits flat: bend the last stations toward the ground plane
      const rows = tab.map((r) => { let y = a[0] + dy * r[0], z = a[1] + dz * r[0]; if (k === 2 && r[0] > 0.84) { y = Math.max(y, 0.0) + (1 - r[0]) * 0.02 * H; } return [x, Math.max(y, 0.004 * H), z, r[1] * R, r[2] * R, r[3] * R]; });
      const bone = boneBase + k, hoofC = C.hoof || DARK;
      P(names[k], 'fur').loft(rows, {
        n: hero ? rows.length * 2 + 2 : (detail === 0 ? Math.min(rows.length, 4) : undefined), seg: LSEG, capS: true, capE: true, vScale: 1 / H,
        weights: (t, w) => { w[0] = bone; w[1] = bone; w[2] = 0; },
        col: (t, s, out, aa) => {
          if (k === 0) coat(t, 0.45 + 0.3 * t, out, aa + (hind ? 2 : 4));
          else { const k2 = 0.9 + 0.2 * noise2(aa * 9, t * 11); mixTo(out, ONE, C.points, k === 1 ? sm(0.2, 1, t) : 1, k2); }
          if (C.saddle && k === 0) mixTo(out, out, C.saddle, 0.25 * (1 - t), 1);
          if (k === 2 && S.foot !== 'paw' && t > 0.86) mixTo(out, hoofC, hoofC, 0, 1);
          if (k === 2 && S.foot === 'paw' && t > 0.97 && s < 0.4) mixTo(out, out, DARK, 0.7, 1);
        },
      });
    }
  };
  /**
   * The god's form: ONE loft per leg from inside the trunk to the toes, skinned smoothly across the elbow / stifle and
   * the knee / hock (bone k blends into k + 1 over the last 35 % of segment k and the first 35 % of k + 1), so a joint
   * bends like a limb instead of hinging rigid, capped tubes. No caps inside the leg; the top is buried in the trunk.
   * Column 6 of each station is the chain parameter c = k + u (segment k, u along it).
   */
  const legSkin = (J, x, tables, boneBase, name, hind) => {
    const R = S.legR * H, hoofC = C.hoof || DARK, src = [];
    for (let k = 0; k < 3; k++) {
      const a = J[k], b = J[k + 1], dy = b[0] - a[0], dz = b[1] - a[1];
      const tab = k === 2 && S.foot === 'paw' ? PAW : tables[k];
      for (const r of tab) {
        if (k > 0 && r[0] < 0.08) continue;              // the overlap stations made a bead at each joint
        if (k < 2 && r[0] > 0.92) continue;
        let y = a[0] + dy * r[0], z = a[1] + dz * r[0];
        if (k === 2 && r[0] > 0.84) y = Math.max(y, 0.0) + (1 - r[0]) * 0.02 * H;
        // the root station sits inside the trunk, drawn in toward the midline: the thigh / shoulder swells out of the body
        const top = k === 0 && r[0] < 0.1, kx = k === 0 ? 0.6 + 0.4 * sm(-0.25, 1, r[0]) : 1, kr = top ? 0.62 : 1;
        src.push([x * kx, Math.max(y, 0.004 * H), z, r[1] * R * kr, r[2] * R * kr, r[3] * R * kr, k + Math.min(1, Math.max(0, r[0]))]);
      }
    }
    const [nR, around] = HERO_SEG.leg[tier], BLEND = 0.35;
    const rs = resample(src, nR, 3).rows;
    const cOf = (t) => rs[Math.round(t * (nR - 1))][6];
    P(name, 'fur').loft(rs, {
      seg: around, capS: false, capE: true, vScale: 1 / H,
      weights: (t, w) => {
        const c = cOf(t), k = Math.min(2, Math.floor(c)), f = c - k;
        if (f > 1 - BLEND && k < 2) { w[0] = boneBase + k; w[1] = boneBase + k + 1; w[2] = 0.5 * sm(1 - BLEND, 1, f); }
        else if (f < BLEND && k > 0) { w[0] = boneBase + k - 1; w[1] = boneBase + k; w[2] = 0.5 + 0.5 * sm(0, BLEND, f); }
        else { w[0] = boneBase + k; w[1] = w[0]; w[2] = 0; }
      },
      col: (t, s, out, aa) => {
        const c = cOf(t), k = Math.min(2, Math.floor(c)), u = c - k;
        if (k === 0) coat(u, 0.45 + 0.3 * u, out, aa + (hind ? 2 : 4));
        else { const k2 = 0.9 + 0.2 * noise2(aa * 9, u * 11); mixTo(out, ONE, C.points, k === 1 ? sm(0.2, 1, u) : 1, k2); }
        if (C.saddle && k === 0) mixTo(out, out, C.saddle, 0.25 * (1 - u), 1);
        if (k === 2 && S.foot !== 'paw' && u > 0.86) mixTo(out, hoofC, hoofC, 0, 1);
        if (k === 2 && S.foot === 'paw' && u > 0.97 && s < 0.4) mixTo(out, out, DARK, 0.7, 1);
      },
    });
  };
  if (skin) {
    legSkin(FJ, fx, LEG_F, QB.FL, 'f1', false);
    legSkin(HJ, hx, LEG_H, QB.HL, 'h1', true);
  } else {
    legPiece(FJ, fx, LEG_F, QB.FL, ['f1', 'f2', 'f3'], false);
    legPiece(HJ, hx, LEG_H, QB.HL, ['h1', 'h2', 'h3'], true);
  }

  const rest = {
    H, L, fx, hx, FJ, HJ, fLen: fInfo.len, fAng: fInfo.ang, hLen: hInfo.len, hAng: hInfo.ang, elev, pitch, nlen, hlen, Nb, Hj, Tb, droop, tlen,
    grazeDrop: Math.max(0.2, (Hj[0] - 0.16 * H) / Math.max(0.2 * H, nlen + hlen * 0.7)),     // how far the head must come down to reach the grass (≈ sine of the neck swing)
    headTop: Math.max(Hj[0] + S.head.st[0][3] * H, S.top[5] * H) + (antlers ? 0.6 * H : 0),
  };
  const bones = pos.map((p, i) => ({ name: NAMES[i], parent: PARENT[i], pos: p }));

  // ── assemble ──
  const out = { type, H, spec: S, rest, bones, base };
  const list = Object.values(pieces);
  if (o.skinned) {
    const chans = { fur: new Geo(true), hair: new Geo(true), hard: new Geo(true), eye: new Geo(true) };
    let trunk = null, headR = null;
    for (const g of list) {
      const c0 = chans[g.chan].count;
      chans[g.chan].merge(g);
      if (g.piece === 'body' && g.chan === 'fur') trunk = [c0, chans.fur.count];
      if (g.piece === 'head' && g.chan === 'fur') headR = [c0, chans.fur.count];
      if (/^[fh][123]$/.test(g.piece)) mirrorInto(chans[g.chan], g, 3);
    }
    for (const k of Object.keys(chans)) out[k] = chans[k].count ? chans[k].build() : null;
    if (skin && headR && out.fur) weldNormals(out.fur, headR[0], headR[1]);
    if (skin && trunk && out.fur) seamNormals(out.fur, trunk[0], trunk[1], H);
  } else {
    const order = { body: QB.hips, neck: QB.neck1, head: QB.head, tail: QB.tail1, f1: QB.FL, f2: QB.FL + 1, f3: QB.FL + 2, h1: QB.HL, h2: QB.HL + 1, h3: QB.HL + 2 };
    const parts = {}, whole = new Geo(false);
    for (const name of Object.keys(order)) {
      const g = new Geo(false), bp = pos[order[name]];
      for (const src of list) if (src.piece === name) { plain(g, src, -bp[0], -bp[1], -bp[2], false); plain(whole, src, 0, 0, 0, false); if (/^[fh][123]$/.test(name)) plain(whole, src, 0, 0, 0, true); }
      parts[name] = g.build();
    }
    out.parts = parts; out.whole = whole.build();
  }
  return out;
}

/** Average the normals of vertices at the same place within a..b (the two sheets of a head meeting at its lips). */
export function weldNormals(geo, a, b) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, seen = new Map();
  for (let i = a; i < b; i++) {
    const k = P[i * 3].toFixed(5) + ',' + P[i * 3 + 1].toFixed(5) + ',' + P[i * 3 + 2].toFixed(5), j = seen.get(k);
    if (j === undefined) { seen.set(k, i); continue; }
    let x = N[i * 3] + N[j * 3], y = N[i * 3 + 1] + N[j * 3 + 1], z = N[i * 3 + 2] + N[j * 3 + 2];
    const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    N[i * 3] = N[j * 3] = x; N[i * 3 + 1] = N[j * 3 + 1] = y; N[i * 3 + 2] = N[j * 3 + 2] = z;
  }
  geo.attributes.normal.needsUpdate = true;
}

/**
 * Where a leg, the neck or the tail enters the trunk the two surfaces cross at a crease, lit as a hard seam. Bend the
 * normals of the limb's vertices near the trunk's surface (within ~0.035 H of a trunk vertex) up to 70 % toward the
 * trunk's own, so the shading flows across the join. b0..b1: the trunk's vertex range. A spatial hash: a few ms.
 */
export function seamNormals(geo, b0, b1, H) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, n = P.length / 3;
  const cell = 0.04 * H, R = 0.035 * H, grid = new Map();
  const key = (x, y, z) => ((Math.floor(x / cell) + 1024) * 2048 + (Math.floor(y / cell) + 1024)) * 2048 + (Math.floor(z / cell) + 1024);
  for (let i = b0; i < b1; i++) { const k = key(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); }
  let moved = 0;
  for (let i = 0; i < n; i++) {
    if (i >= b0 && i < b1) continue;
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
    let best = -1, bd = R * R;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const l = grid.get(((cx + dx + 1024) * 2048 + (cy + dy + 1024)) * 2048 + (cz + dz + 1024));
      if (!l) continue;
      for (const j of l) { const ex = P[j * 3] - x, ey = P[j * 3 + 1] - y, ez = P[j * 3 + 2] - z, d = ex * ex + ey * ey + ez * ez; if (d < bd) { bd = d; best = j; } }
    }
    if (best < 0) continue;
    const w = 0.7 * sm(R, R * 0.5, Math.sqrt(bd));
    let nx = N[i * 3] + (N[best * 3] - N[i * 3]) * w, ny = N[i * 3 + 1] + (N[best * 3 + 1] - N[i * 3 + 1]) * w, nz = N[i * 3 + 2] + (N[best * 3 + 2] - N[i * 3 + 2]) * w;
    const l = Math.hypot(nx, ny, nz) || 1;
    N[i * 3] = nx / l; N[i * 3 + 1] = ny / l; N[i * 3 + 2] = nz / l;
    moved++;
  }
  geo.attributes.normal.needsUpdate = true;
  return moved;
}

/** Copy a (skinned) builder into a plain one with an offset; optionally mirrored across X. */
function plain(dst, src, dx, dy, dz, mirror) {
  const base = dst.count, sx = mirror ? -1 : 1;
  for (let i = 0; i < src.p.length; i += 3) dst.p.push(src.p[i] * sx + dx, src.p[i + 1] + dy, src.p[i + 2] + dz);
  for (const v of src.c) dst.c.push(v);
  for (const v of src.uv) dst.uv.push(v);
  for (let i = 0; i < src.idx.length; i += 3) { if (mirror) dst.idx.push(src.idx[i] + base, src.idx[i + 2] + base, src.idx[i + 1] + base); else dst.idx.push(src.idx[i] + base, src.idx[i + 1] + base, src.idx[i + 2] + base); }
}
/** Append the X-mirror of a skinned builder, with its bone indices shifted (left leg → right leg). */
function mirrorInto(dst, src, boneShift) {
  const base = dst.count;
  for (let i = 0; i < src.p.length; i += 3) dst.p.push(-src.p[i], src.p[i + 1], src.p[i + 2]);
  for (const v of src.c) dst.c.push(v);
  for (const v of src.uv) dst.uv.push(v);
  for (let i = 0; i < src.si.length; i += 4) dst.si.push(src.si[i] + boneShift, src.si[i + 1] + boneShift, 0, 0);
  for (const v of src.sw) dst.sw.push(v);
  for (let i = 0; i < src.idx.length; i += 3) dst.idx.push(src.idx[i] + base, src.idx[i + 2] + base, src.idx[i + 1] + base);
}
