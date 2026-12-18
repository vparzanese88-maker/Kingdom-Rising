// STRUCTURES · a lofted boat hull, shared by the boats and by the ships standing on the slips of the shipyard.
import { P } from './archkit.js';

/**
 * A lofted hull, waterline at y = 0. L length, B beam, fb freeboard amidships, dr draught. o: {c, cIn, rise (sheer at the
 * ends), full (0.4 slim … 0.75 tubby), n, m, mat, stern (0..1 how blunt the stern is)}
 */
export function hull(k, L, B, fb, dr, o = {}) {
  const n = o.n || k.seg(10, 6), m = o.m || k.seg(5, 3), mat = o.mat || 'planks', rise = o.rise ?? fb * 0.9, full = o.full ?? 0.55, stern = o.stern ?? 0.35;
  const P0 = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, z = -L / 2 + L * t, e = 2 * t - 1;
    const b = (B / 2) * Math.max(0.03, Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t * (1 - stern * 0.12) + stern * 0.06, 0.92))), full));
    const g = fb + rise * Math.pow(Math.abs(e), 2.4) * (e > 0 ? 1.15 : 0.85), ky = -dr * (1 - Math.pow(Math.abs(e), 3.5));
    const row = [];
    for (let j = 0; j <= m; j++) { const a = (j / m) * Math.PI / 2; row.push([b * Math.pow(Math.sin(a), 0.75), ky + (g - ky) * (1 - Math.pow(Math.cos(a), 1.5)), z]); }
    P0.push(row);
  }
  const c = o.c ?? P.woodDark, ci = o.cIn ?? P.woodPale;
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) for (const s of [-1, 1]) {
    const a = P0[i][j], b = P0[i + 1][j], c2 = P0[i + 1][j + 1], d = P0[i][j + 1];
    const q = (p) => [p[0] * s, p[1], p[2]], qi = (p) => [p[0] * s * 0.93, p[1] + 0.03, p[2]];
    if (s > 0) { k.quad(mat, q(a), q(b), q(c2), q(d), { c: j === m - 1 ? o.cRail ?? c : c }); k.quad(mat, qi(d), qi(c2), qi(b), qi(a), { c: ci }); }
    else { k.quad(mat, q(d), q(c2), q(b), q(a), { c: j === m - 1 ? o.cRail ?? c : c }); k.quad(mat, qi(a), qi(b), qi(c2), qi(d), { c: ci }); }
  }
  return P0;
}
