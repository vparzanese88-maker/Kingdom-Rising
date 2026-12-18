// Hair and beards, sculpted the way a marble-carver does them: solid masses following the skull, cut by the hairline,
// with locks and curls carved into the surface. Long hair that falls onto the back is weighted from head to chest so
// it stays on the shoulders when the head turns.
import { Sculpt, polygonise, skinFromSculpt, axis, noise3, pruneMesh } from './sdf.js';
import { HEAD_C } from './anatomy.js';
import { partFromSurface } from './parts.js';
import { bakeOcclusion } from './skin.js';

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * @param {string|null} style  curls | mane | wild | sleek | bun | knot | long | flowing | cropped
 * @param {string|null} beard  full | wild | short | pointed | null
 * @param {object} B build      @param {string[]} names  skeleton bone names
 * @param {{underHelm?:boolean}} [o]  underHelm: no hair on the crown (a helmet covers it)
 */
export function sculptHair(style, beard, B, names, o = {}) {
  const S = new Sculpt(names);
  const c = HEAD_C;
  const hs = B.sex === 'm' ? 1 : 0.97;
  const P = (x, y, z) => [c[0] + x, c[1] + y, c[2] + z];
  const hd = (extra) => ({ bone: 'head', fall: 0.06, side: 0, ...extra });
  let amp = 0.0045, curl = false;
  const cell = 0.0068;

  if (style) {
    const tight = style === 'sleek' || style === 'bun' || style === 'knot' || style === 'cropped' ? 0.0105 : style === 'curls' ? 0.0125 : 0.014;
    if (!o.underHelm) {
      S.ell(P(0, 0.034, -0.014), [(0.076 + tight) * hs, 0.08 + tight, (0.095 + tight) * hs], hd({ k: 0.02 }));
    } else {
      // only what shows beneath a helmet: the nape and temples
      S.ell(P(0, -0.02, -0.05), [(0.07 + tight) * hs, 0.05, 0.062 * hs], hd({ k: 0.02 }));
    }
    if (style === 'curls') { curl = true; amp = 0.0065; S.ell(P(0, 0.06, 0.05), [0.06, 0.03, 0.04], hd({ k: 0.02 })); }
    if (style === 'cropped') { curl = true; amp = 0.003; }
    if (style === 'mane') {
      amp = 0.006;
      S.ell(P(0, 0.07, 0.03), [0.07, 0.04, 0.06], hd({ k: 0.03 }));                       // swept-up forelock (anastole)
      S.ell(P(0, -0.06, -0.07), [0.085, 0.085, 0.05], hd({ k: 0.03 }));                   // mass on the nape
      S.sym('cone', P(0.078, 0.0, -0.02), P(0.085, -0.115, -0.01), 0.034, 0.03, hd({ k: 0.03, side: 0 }));
      S.sym('cone', P(0.07, -0.08, -0.05), P(0.1, 1.5 - c[1], -0.03), 0.034, 0.024, { bone: 'head', bone2: 'chest', k: 0.03, fall: 0.06, side: 0 });
      S.cone(P(0, -0.09, -0.085), [0, 1.42, -0.105], 0.05, 0.03, { bone: 'head', bone2: 'chest', k: 0.03, fall: 0.06 });
    }
    if (style === 'wild') {
      amp = 0.007;
      S.ell(P(0, -0.05, -0.07), [0.08, 0.08, 0.045], hd({ k: 0.03 }));
      // heavy wet locks clinging to neck and shoulders
      const locks = [[0.07, -0.02, 0.105, 0.03], [0.085, -0.05, 0.12, -0.02], [0.06, -0.085, 0.085, -0.07], [0.025, -0.1, 0.03, -0.11]];
      for (const [x0, z0, x1, z1] of locks) S.sym('cone', P(x0, -0.03, z0), [x1, 1.46, z1], 0.026, 0.012, { bone: 'head', bone2: 'chest', k: 0.02, fall: 0.06, side: 0 });
      S.sym('cone', P(0.05, 0.05, 0.07), P(0.075, -0.045, 0.058), 0.02, 0.008, hd({ k: 0.015, side: 0 }));  // strands across the temples
      S.cone(P(0.01, 0.07, 0.07), P(-0.02, 0.025, 0.092), 0.018, 0.007, hd({ k: 0.012 }));                   // one over the brow
    }
    if (style === 'sleek') {
      amp = 0.003;
      S.ell(P(0, -0.075, -0.06), [0.072, 0.09, 0.036], hd({ k: 0.03 }));
      S.sym('cone', P(0.074, -0.01, -0.03), [0.09, 1.49, -0.035], 0.028, 0.018, { bone: 'head', bone2: 'chest', k: 0.03, fall: 0.06, side: 0 });
    }
    if (style === 'bun') {
      amp = 0.0035;
      S.ell(P(0, -0.012, -0.112), [0.044, 0.04, 0.04], hd({ k: 0.012 }));
      S.sym('cone', P(0.05, 0.062, 0.06), P(0.079, -0.01, -0.02), 0.014, 0.014, hd({ k: 0.012, side: 0 }));   // rolled waves framing the brow
    }
    if (style === 'knot') {
      amp = 0.0035;
      S.ell(P(0, 0.082, -0.075), [0.034, 0.032, 0.034], hd({ k: 0.01 }));
      S.cone(P(0, 0.07, -0.1), P(0, -0.03, -0.125), 0.02, 0.01, hd({ k: 0.012 }));
      S.sym('cone', P(0.046, 0.066, 0.058), P(0.08, -0.004, -0.024), 0.013, 0.012, hd({ k: 0.012, side: 0 }));   // swept back from the brow
    }
    if (style === 'long' || style === 'flowing') {
      amp = style === 'flowing' ? 0.0065 : 0.005;
      S.ell(P(0, -0.05, -0.065), [0.078, 0.08, 0.045], hd({ k: 0.03 }));
      S.cone(P(0, -0.08, -0.07), [0, 1.3, -0.125], 0.062, 0.045, { bone: 'head', bone2: 'chest', k: 0.03, fall: 0.07 });
      S.sym('cone', P(0.06, -0.06, -0.055), [0.085, 1.36, -0.1], 0.04, 0.026, { bone: 'head', bone2: 'chest', k: 0.03, fall: 0.07, side: 0 });
      S.sym('cone', P(0.05, 0.062, 0.058), P(0.08, -0.02, -0.01), 0.015, 0.016, hd({ k: 0.014, side: 0 }));
      if (style === 'flowing') {
        // a heavy lock brought forward over the left shoulder, and tendrils by the cheeks
        S.cone(P(0.07, -0.05, -0.03), [0.115, 1.475, 0.035], 0.03, 0.026, { bone: 'head', bone2: 'chest', k: 0.02, fall: 0.07 });
        S.cone([0.115, 1.475, 0.035], [0.1, 1.31, 0.085], 0.026, 0.014, { bone: 'chest', k: 0.02, fall: 0.07 });
        S.cone([0, 1.3, -0.125], [0.02, 1.12, -0.12], 0.045, 0.02, { bone: 'chest', bone2: 'spine', k: 0.03, fall: 0.07 });
      }
    }
    // the hairline: carve the face free, and the ears when the hair is worn short or bound up
    const low = style === 'wild' ? 0.004 : 0;
    S.ell(P(0, -0.052 - low, 0.092), [0.079, 0.108, 0.072], { sub: true, k: 0.012 });
    S.ell(P(0, -0.13, 0.06), [0.07, 0.07, 0.08], { sub: true, k: 0.012 });
    if (style === 'curls' || style === 'cropped' || style === 'bun' || style === 'knot') S.sym('ell', P(0.082, -0.012, -0.004), [0.024, 0.033, 0.023], { sub: true, k: 0.01, side: 0 });
  }

  if (beard) {
    const bd = (extra) => ({ bone: 'head', fall: 0.05, side: 0, ...extra });
    const big = beard === 'full' || beard === 'wild';
    const len = beard === 'wild' ? 0.05 : beard === 'full' ? 0.03 : beard === 'pointed' ? 0.022 : 0.006;
    const th = big ? 0.014 : 0.008;
    // along the jaw from ear to chin, the chin mass, and the moustache
    S.sym('cone', P(0.062, -0.03, 0.0), P(0.045, -0.08, 0.03), 0.016 + th * 0.5, 0.02 + th, bd({ k: 0.02 }));
    S.sym('cone', P(0.045, -0.08, 0.03), P(0.012, -0.105 - len * 0.5, 0.066), 0.02 + th, 0.022 + th, bd({ k: 0.02 }));
    S.ell(P(0, -0.108 - len * 0.6, 0.064), [0.03 + th, 0.024 + len, 0.026 + th * 0.8], bd({ k: 0.02 }));
    S.sym('ell', P(0.03, -0.074, 0.062), [0.02, 0.018, 0.018 + th * 0.5], bd({ k: 0.018 }));
    // the moustache: two thick wings from under the nose, sweeping down past the corners of the mouth into the beard
    // (thick enough for the hair's cells: a thinner one broke up into flakes lying between the lips)
    S.sym('cone', P(0.003, -0.0478, 0.0985), P(0.027, -0.066, 0.0815), 0.0082, 0.0074, bd({ k: 0.007 }));
    if (beard === 'wild') for (const [x, z, l] of [[0.0, 0.07, 0.1], [0.022, 0.06, 0.085], [-0.02, 0.062, 0.09], [0.04, 0.04, 0.07], [-0.042, 0.04, 0.065]]) S.cone(P(x, -0.12, z), P(x * 1.25, -0.13 - l, z + 0.012), 0.016, 0.005, bd({ k: 0.012 }));
    if (beard === 'pointed') S.cone(P(0, -0.12, 0.07), P(0, -0.165, 0.078), 0.018, 0.005, bd({ k: 0.012 }));
    // the mouth stays free
    S.ell(P(0, -0.0665, 0.104), [0.021, 0.0075, 0.014], { sub: true, k: 0.006 });
  }

  // carved locks
  const beardCurl = beard === 'full' || beard === 'short';
  S.post = (x, y, z, d) => {
    if (d > 0.02 || d < -0.02) return d;
    const lx = x - c[0], ly = y - c[1], lz = z - c[2];
    const inBeard = beard && lz > 0.0 && ly < -0.035;
    const isCurl = inBeard ? beardCurl : curl;
    const a = inBeard ? (beard === 'short' ? 0.003 : 0.0055) : amp;
    if (isCurl) {
      const f = inBeard ? 62 : 54;
      return d + a * (1 - 2 * noise3(x * f + 3.1, y * f, z * f + 7.7)) * 0.9;
    }
    // straight / wavy strands: swept back over the crown, falling in waves below
    const top = inBeard ? 0 : sm(-0.03, 0.045, ly);
    const sweep = Math.cos(lx * 170 + 2.4 * Math.sin(Math.atan2(ly + 0.02, lz - 0.02) * 4.0 + lx * 20));
    const fall = Math.cos(Math.atan2(lx, lz) * (inBeard ? 26 : 17) + 2.2 * Math.sin(y * 34 + lx * 9));
    const g = fall + (sweep - fall) * top;
    return d + a * (0.5 - 0.5 * g) * (0.5 - 0.5 * g) * 1.6 - a * 0.4;
  };
  S.cell = cell * (style === 'long' || style === 'flowing' || style === 'mane' || style === 'wild' ? 1.28 : 1);
  return S.freeze();
}

/**
 * Polygonise a hair sculpt. bodyField: the figure's field (hair shades and is shaded by the body).
 * cover: optional field of something worn over the hair (a helmet, as a solid): no hair grows through it.
 */
export function buildHair(S, detail, bodyField, cover = null) {
  if (S.count === 0) return null;
  const bb = S.bounds(0xffff, 0.012);
  const cell = S.cell * detail;
  const field = cover ? (x, y, z) => Math.max(S.eval(x, y, z), -cover(x, y, z) - 0.002) : (x, y, z) => S.eval(x, y, z);
  const m = polygonise(field, axis(bb.min[0], bb.max[0], cell), axis(bb.min[1], bb.max[1], cell), axis(bb.min[2], bb.max[2], cell));
  if (m.vertexCount === 0) return null;
  pruneMesh(m, 40);   // no loose flakes (thin locks and the moustache's tips can come apart into specks)
  const part = partFromSurface(m, skinFromSculpt(S, m.positions), { rough: 0.5 });
  // hair that falls free sways a little at its ends
  for (let v = 0; v < part.n; v++) part.aux[v * 4] = 0.25 * sm(HEAD_C[1] - 0.1, HEAD_C[1] - 0.32, part.pos[v * 3 + 1]);
  bakeOcclusion(part, (x, y, z) => Math.min(field(x, y, z), bodyField(x, y, z)), 0.5, 1.1);
  return part;
}
