// Polygonises the sculpted anatomy into the avatar's skin parts: a body mesh, two fine hand meshes (the left is
// meshed, the right is its mirror) and a head mesh that is densest over the face. All three are cut from the SAME
// field, so they meet without a visible seam; a sliver of overlap hides the joins.
import { polygonise, skinFromSculpt, axis, axisVar } from './sdf.js';
import { NECK_CUT, HEAD_C, wristPlaneL } from './anatomy.js';
import { partFromSurface, mirrorPart } from './parts.js';

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Mirror twin of every bone (…L ↔ …R). */
export function mirrorBoneMap(names) {
  const map = new Uint16Array(names.length);
  for (let i = 0; i < names.length; i++) {
    const n = names[i], last = n[n.length - 1];
    const twin = last === 'L' ? n.slice(0, -1) + 'R' : last === 'R' ? n.slice(0, -1) + 'L' : n;
    const j = names.indexOf(twin);
    map[i] = j >= 0 ? j : i;
  }
  return map;
}

/**
 * Sculpted ambient occlusion: how enclosed a surface point is, sampled from the field along the normal.
 * extra: optional second field (hair, helmet) that also shades the skin.
 */
export function bakeOcclusion(part, field, scale = 1, strength = 1) {
  const steps = [0.012 * scale, 0.03 * scale, 0.06 * scale, 0.1 * scale];
  const wts = [0.9, 0.7, 0.5, 0.35];
  for (let v = 0; v < part.n; v++) {
    const x = part.pos[v * 3], y = part.pos[v * 3 + 1], z = part.pos[v * 3 + 2];
    const nx = part.nor[v * 3], ny = part.nor[v * 3 + 1], nz = part.nor[v * 3 + 2];
    let occ = 0;
    for (let s = 0; s < 4; s++) {
      const h = steps[s];
      const d = field(x + nx * h, y + ny * h, z + nz * h);
      occ += Math.max(0, h - d) / h * wts[s];
    }
    const ao = Math.max(0.28, 1 - occ * 0.42 * strength);
    part.col[v * 3] *= ao; part.col[v * 3 + 1] *= ao * (0.97 + 0.03 * ao); part.col[v * 3 + 2] *= ao * (0.94 + 0.06 * ao);
  }
  return part;
}

/**
 * @param {import('./sdf.js').Sculpt} S  the frozen figure sculpt
 * @param {object} B build   @param {number} detail  1 = full detail, larger = coarser
 * @param {(x,y,z)=>number} [occluder]  extra field (hair / helmet) included in the head's baked occlusion
 * @returns {{body, handL, handR, head}} parts (a generator: yields between the meshes and their occlusion bakes)
 */
export function* skinSteps(S, B, names, detail, occluder, hairHex = 0x3a2c20) {
  const full = (x, y, z) => S.eval(x, y, z);
  const bb = S.bounds(0xffff, 0.02);
  const wp = wristPlaneL(B);
  const beyondWrist = (x, y, z) => {
    const ax = Math.abs(x);
    return (ax - wp.p[0]) * wp.n[0] + (y - wp.p[1]) * wp.n[1] + (z - wp.p[2]) * wp.n[2];
  };
  const handC = [wp.wrist[0] + wp.n[0] * 0.09, wp.wrist[1] + wp.n[1] * 0.09, wp.wrist[2]];
  const nearHand = (x, y, z) => { const dx = Math.abs(x) - handC[0], dy = y - handC[1], dz = z - handC[2]; return dx * dx + dy * dy + dz * dz < 0.2 * 0.2; };

  // Seams: each mesh dives a few millimetres under its neighbour just before it ends, so the cut edge is never seen.
  const tuck = (t) => 0.005 * sm(0, 1, t);

  // ── body (everything below the jaw, without the hands); the legs, lost in cloud, are meshed more coarsely ──
  const cb = 0.016 * detail, cl = 0.028 * detail;
  const bodyField = (x, y, z) => {
    let d = full(x, y, z);
    if (y > NECK_CUT - 0.05) d = Math.max(d + tuck((y - (NECK_CUT - 0.014)) / 0.014), y - NECK_CUT);
    if (nearHand(x, y, z)) { const s = beyondWrist(x, y, z); d = Math.max(d + tuck((s + 0.008) / 0.008), s); }
    return d;
  };
  const bm = polygonise(bodyField, axis(bb.min[0], bb.max[0], cb), axisVar(bb.min[1], NECK_CUT + 0.03, (y) => cl + (cb - cl) * sm(0.42, 0.6, y)), axis(bb.min[2], bb.max[2], cb), full);
  const body = partFromSurface(bm, skinFromSculpt(S, bm.positions));
  yield 'torso';
  bakeOcclusion(body, full);
  yield 'body';

  // ── left hand (fine), mirrored for the right ──
  const ch = 0.0056 * detail;
  const handField = (x, y, z) => { const s = beyondWrist(x, y, z); return Math.max(full(x, y, z) + tuck((-0.014 - s) / 0.01), -0.026 - s); };
  const w = wp.wrist;
  const hm = polygonise(handField, axis(w[0] - 0.09, w[0] + 0.2, ch), axis(w[1] - 0.21, w[1] + 0.09, ch), axis(w[2] - 0.075, w[2] + 0.15, ch), full);
  const handL = partFromSurface(hm, skinFromSculpt(S, hm.positions));
  bakeOcclusion(handL, full, 0.35);
  const handR = mirrorPart(handL, mirrorBoneMap(names));
  yield 'hands';

  // ── head: densest over the face, finest along the eye line and the mouth line ──
  const fine = 0.0037 * detail, mid = 0.006 * detail, coarse = 0.011 * detail, xfine = 0.0026 * detail;
  const eyeY = HEAD_C[1] + 0.007, mouthY = HEAD_C[1] - 0.066;
  const hx = axisVar(-0.11, 0.11, (x) => fine + (mid - fine) * sm(0.048, 0.062, Math.abs(x)));
  const hy = axisVar(NECK_CUT - 0.04, 1.835, (y) => {
    const band = y > 1.65 ? fine + (coarse - fine) * sm(1.735, 1.76, y) : fine + (mid - fine) * (1 - sm(1.572, 1.59, y));
    const lines = Math.max(1 - sm(0.007, 0.014, Math.abs(y - eyeY)), 1 - sm(0.008, 0.015, Math.abs(y - mouthY)));
    return band + (xfine - band) * lines;
  });
  const hz = axisVar(-0.13, 0.155, (z) => (z > 0 ? fine + (mid - fine) * (1 - sm(0.03, 0.05, z)) : mid + (coarse - mid) * (1 - sm(-0.055, -0.035, z))));
  const headField = (x, y, z) => Math.max(full(x, y, z) + tuck(((NECK_CUT - 0.018) - y) / 0.014), NECK_CUT - 0.034 - y);
  const hd = polygonise(headField, hx, hy, hz, full);
  const head = partFromSurface(hd, skinFromSculpt(S, hd.positions));
  yield 'head';
  bakeOcclusion(head, occluder ? (x, y, z) => Math.min(full(x, y, z), occluder(x, y, z)) : full, 0.45, 1.15);
  tintFace(head, B, hairHex);
  return { body, handL, handR, head };
}

/** Faint life in the marble: rose on the lips, warmth on the cheeks, brows and lash lines in the colour of the hair. */
function tintFace(head, B, hairHex) {
  const c = HEAD_C;
  const female = B.sex === 'f';
  const hr = ((hairHex >> 16) & 255) / 255, hg = ((hairHex >> 8) & 255) / 255, hb = (hairHex & 255) / 255;
  // brows read darker than very fair hair, and lashes darker still
  const bl = Math.min(1, 0.55 / Math.max(0.2, (hr + hg + hb) / 3));
  const br = Math.min(1, hr * bl * 0.9), bg = Math.min(1, hg * bl * 0.9), bbl = Math.min(1, hb * bl * 0.9);
  for (let v = 0; v < head.n; v++) {
    const x = head.pos[v * 3] - c[0], y = head.pos[v * 3 + 1] - c[1], z = head.pos[v * 3 + 2] - c[2];
    if (z < 0.03) continue;
    const ax = Math.abs(x);
    const lip = 1 - sm(0.75, 1.15, Math.hypot(x / 0.027, (y + 0.067) / 0.0125, (z - 0.094) / 0.014));
    const cheek = 1 - sm(0.3, 1, Math.hypot((ax - 0.04) / 0.03, (y + 0.03) / 0.03, (z - 0.065) / 0.03));
    const lipAmt = lip * (female ? 0.5 : 0.3), ck = cheek * (female ? 0.1 : 0.06);
    let r = head.col[v * 3] * (1 - lipAmt * 0.1 + ck * 0.3), g = head.col[v * 3 + 1] * (1 - lipAmt * 0.5 - ck * 0.4), b = head.col[v * 3 + 2] * (1 - lipAmt * 0.42 - ck * 0.4);
    // eyebrow: an arch along the brow ridge, full at the inner end, thinning toward the temple
    const t = (ax - 0.012) / 0.042;
    if (t > -0.1 && t < 1.1 && z > 0.06) {
      const arch = 0.0262 + 0.004 * Math.sin(Math.min(1, Math.max(0, t)) * 2.6) - 0.004 * t;
      const w = (female ? 0.0024 : 0.0034) * (1.15 - 0.55 * t);
      const brow = (1 - sm(w * 0.6, w * 1.6, Math.abs(y - arch))) * sm(-0.1, 0.08, t) * (1 - sm(0.85, 1.1, t)) * (female ? 0.55 : 0.75);
      r += (br - r) * brow; g += (bg - g) * brow; b += (bbl - b) * brow;
    }
    // lash line: the upper rim of the eye opening
    const e = (ax - 0.0318) / 0.0152;
    if (Math.abs(e) < 1.1 && z > 0.07) {
      const rim = 0.0064 + 0.0052 * Math.sqrt(Math.max(0, 1 - e * e)) + 0.001;
      const lash = (1 - sm(0.0008, 0.0026, Math.abs(y - rim))) * (1 - sm(0.8, 1.1, Math.abs(e))) * 0.6;
      r *= 1 - lash; g *= 1 - lash; b *= 1 - lash * 0.9;
    }
    head.col[v * 3] = r; head.col[v * 3 + 1] = g; head.col[v * 3 + 2] = b;
  }
}
