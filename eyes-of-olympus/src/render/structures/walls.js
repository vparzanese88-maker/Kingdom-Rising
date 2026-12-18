// STRUCTURES · works that follow the land instead of sitting on a footprint:
//   ring walls ("palisade", "stone_wall", "great_wall": b.data.radius around b.x,b.z) draped over the terrain with towers
//   and gates, rising with construction progress; and the "aqueduct" (b.x,b.z → b.data.x2,z2) as arcades stepping
//   across the country. Each is one merged mesh per material, rebuilt when its signature changes.
import { Kit } from './kit.js';
import { heightAt } from '../../sim/world.js';
import { P, mix, shade, merlons, hip, banner, brazier, door, megalith, column, pediment } from './archkit.js';

const TAU = Math.PI * 2;
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** Where the gates go: one function shared with the sim, whose mortals walk through exactly these (sim/civ/walls.js). */
import { gateAngles, openBreaches, LOW } from '../../sim/civ/walls.js';
export { gateAngles };

/**
 * What a ring wall's drawing depends on beyond its building record: its gates (the sim's gateAngles, from the roads)
 * and its open breaches (the sim's openBreaches, b.data.breaches). `sig` changes whenever either does, so the custom
 * model (buildings.js syncCustom) is rebuilt when a road moves a gate, or a breach is battered open or mended.
 */
export function ringInput(b, roads) {
  const gates = gateAngles(b, roads), breaches = openBreaches(b);
  let sig = gates.join(',') + '|';
  for (let i = 0; i < breaches.length; i++) sig += breaches[i].a + ':' + breaches[i].w + ',';
  return { gates, breaches, sig };
}

const SPEC = {
  palisade: { h: 4, th: 0.5, seg: 4, gateW: 3.2, towerEvery: 0, mat: 'wood' },
  stone_wall: { h: 7, th: 3.0, seg: 5, gateW: 4.4, towerEvery: 58, mat: 'cyclo' },
  great_wall: { h: 11, th: 4.2, seg: 5.5, gateW: 6, towerEvery: 46, mat: 'ashlar' },
};

/**
 * Build a ring wall in a Kit whose origin is (b.x, 0, b.z): y values are absolute world heights.
 * @param o {type, radius, progress 0..1, ruin, soot 0..1, gates: number[], seed, accent: hex|null,
 *           breaches: [{a (radians), w (half-width along the wall, m)}] (the sim's open breaches, ringInput)}
 * What is drawn is what the sim's feet meet (sim/civ/walls.js buildModel, read station by station from the same rules):
 *  · a gate whose towers stand (raised: the build front has passed it, not in the water) is an opening gHalf either
 *    side of its centre, and the curtain runs right up to that edge on both sides (a stretch reaching into an opening
 *    is cut at its edge, never drawn on into it nor short of it); the gate's own structure stands in the opening;
 *  · a gate not yet raised is drawn as the sim walks it: the stretches from its stations on are open;
 *  · a breach takes the wall at its stations to the ground (f 0) and the stretches on either side ramp up from there,
 *    as the sim's height along a stretch does; a little low rubble lies in the gap;
 *  · a ruin keeps broken stumps of some of its towers (no tops), where its stretches still stand either side.
 */
function buildRing(k, world, bx, bz, o) {
  const S = SPEC[o.type] || SPEC.stone_wall, R = Math.max(12, o.radius), sea = world.seaLevel;
  const N = Math.max(12, Math.round((TAU * R) / S.seg)), p = o.ruin ? 1 : Math.max(0, Math.min(1, o.progress));
  k.aoOn = false;
  if (o.soot) { const s = 1 - o.soot * 0.7; k.tint = [s, s * 0.97, s * 0.95]; }
  const gates = o.gates || [], gHalf = (S.gateW / 2 + (o.type === 'palisade' ? 0.4 : S.th * 0.9 + 1.2)) / R;
  const start = gates.length ? gates[0] + gHalf : 0, br = o.breaches || [];
  // a gate is raised once the wall front has passed it (never in the water): the sim's `drawn`
  const raised = gates.map((ga) => {
    if (heightAt(world, bx + Math.sin(ga) * R, bz + Math.cos(ga) * R) < sea) return false;
    const frac = ((angDiff(ga, start) + TAU) % TAU) / TAU;
    return o.ruin || p >= 1 || p * 1.12 >= frac + 0.06;
  });
  const gateAt = (a) => { for (let k = 0; k < gates.length; k++) if (Math.abs(angDiff(gates[k], a)) < gHalf) return k; return -1; };
  const place = (a) => { const sx = Math.sin(a), cz = Math.cos(a), x = sx * R, z = cz * R, g = heightAt(world, bx + x, bz + z), torn = o.sunk ? o.sunk(bx + x, bz + z) >= 4 : false; return { a, sx, cz, x, z, g, torn, wet: g < sea || torn }; };
  // stations round the ring
  const st = [];
  for (let i = 0; i <= N; i++) {
    const s = place(start + (i / N) * TAU);
    // how much of the wall stands here: construction advances round the ring with a rising front
    let f = Math.max(0, Math.min(1, (p * 1.12 - i / N) / 0.12));
    if (p >= 1) f = 1;
    if (o.ruin) { const n = hash(i * 0.37 + o.seed) * 0.6 + hash(Math.floor(i / 5) + o.seed * 3) * 0.6; f = n < 0.35 ? 0 : Math.min(0.85, n * 0.7); }
    // a section battered open (the sim's breach: its stations stand no wall)
    for (let k = 0; k < br.length; k++) if (Math.abs(angDiff(br[k].a, s.a)) * R < br[k].w) { f = 0; break; }
    // ground the god tore away (sunk 4 m or more) leaves a breach: nothing of the wall stands over the hole
    if (s.torn) f = 0;
    const gk = gateAt(s.a);
    st.push({ ...s, f, gk, gate: gk >= 0, key: i % N });
  }
  /**
   * What is drawn of stretch i (station i to i+1): [{P, Q, fP, fQ}] pieces, each from P to Q with the wall standing
   * fP and fQ of its height at their ends (linear between, as the sim's ha/hb; the palisade's stakes keep fP). The
   * openings of raised gates are cut out of it, at their edges (stations made there: edge true).
   */
  const pal = o.type === 'palisade';
  const pieces = (i) => {
    const A = st[i], B = st[i + 1];
    if (A.gate && !raised[A.gk]) return [];          // an opening not yet raised: the sim walks it from its stations on
    // from a raised gate's opening on to the next station the sim has the gate's own masonry (solid whatever the
    // wall's state there): the stretch from the opening's edge is drawn at least that high (a ruin's or a breach's
    // stump against the gate), never as an open gap beside it
    const fLo = (LOW + 0.3) / S.h, fA = A.gate ? Math.max(A.f, B.f, fLo) : A.f;
    const fB = pal ? fA : B.gate ? fA : A.gate ? Math.max(B.f, fLo) : B.f, da = B.a - A.a;
    let spans = [[0, da]];
    for (let k = 0; k < gates.length; k++) {
      if (!raised[k]) continue;
      const c = angDiff(gates[k], A.a), c0 = c - gHalf, c1 = c + gHalf;
      if (c1 <= 0 || c0 >= da) continue;
      const out = [];
      for (const [u0, u1] of spans) { if (c0 > u0) out.push([u0, Math.min(u1, c0)]); if (c1 < u1) out.push([Math.max(u0, c1), u1]); }
      spans = out.filter(([u0, u1]) => u1 - u0 > 1e-7);
    }
    const at = (u) => {
      if (u <= 0) return [A, fA];
      if (u >= da) return [B, fB];
      return [{ ...place(A.a + u), edge: true, key: -1 }, fA + (fB - fA) * (u / da)];
    };
    return spans.map(([u0, u1]) => { const [P, fP] = at(u0), [Q, fQ] = at(u1); return { P, Q, fP, fQ }; });
  };
  const all = [];
  for (let i = 0; i < N; i++) for (const pc of pieces(i)) all.push(pc);
  const stone = () => mix(P.warm, P.cool, k.r() * 0.8);
  // Everything that stands on the land is grounded by its whole footprint, not by the one point it is placed at.
  // groundRel: the lowest ground under a footprint (local centre cx,cz ± hw,hd in the current frame; 3 × 3 samples),
  // relative to y0, the frame's own height (the station or gate ground).
  const groundRel = (cx, cz, hw, hd, y0) => {
    let m = Infinity;
    for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) { const q = k.pt(cx + u * hw, 0, cz + v * hd); m = Math.min(m, heightAt(world, bx + q[0], bz + q[2])); }
    return m - y0;
  };
  // a body's foot: 3 m into the ground at its centre, and 1.2 m below the lowest ground under it on a cross-slope
  const footY = (cx, cz, hw, hd, y0) => Math.min(-3, groundRel(cx, cz, hw, hd, y0) - 1.2);
  // a tapered body (box t) whose faces run through (y -3, w × d) and (y top, w·t × d·t) whatever depth its foot
  // reaches: a deeper foot only lengthens the faces underground, so the body above the land and its top are unchanged
  const body = (mat, x, z, w, d, top, t, base, o2) => {
    const s = 1 + ((1 - t) * (-3 - base)) / (top + 3);
    k.box(mat, x, base, z, w * s, top - base, d * s, { ...o2, t: t / s });
  };
  // the half-depth of such a body's face at height y (windows are laid on the face, not in the air in front of it)
  const faceAt = (half, top, t, y) => half * (1 - ((1 - t) * (y + 3)) / (top + 3));
  if (o.type === 'palisade') {
    // sharpened trunks, shoulder to shoulder, lashed to two rails on the inside
    for (const { P: A, Q: B, fP: fa } of all) {
      if (A.wet || B.torn || fa <= 0) continue;
      // a stake every 0.44 m from A on, the last one at a cut edge itself (the opening is clear of every stake)
      const len = R * (B.a - A.a), n = Math.max(1, Math.round(len / 0.44)), last = B.edge ? n : n - 1;
      for (let j = 0; j <= last; j++) {
        const t = j / n, a = A.a + (B.a - A.a) * t, x = Math.sin(a) * R, z = Math.cos(a) * R, g = A.g + (B.g - A.g) * t;
        if (g < sea) continue; // the shore: no stakes standing in the water
        const r = k.rr(0.17, 0.24), h = (S.h + k.rr(-0.35, 0.35)) * (o.ruin ? fa * k.rr(0.5, 1.2) : fa);
        if (h < 0.4) continue;
        const jr = k.rr(-0.05, 0.05); // set in or out a little (never along the wall: the last stakes stand at an opening's edge)
        k.lathe('wood', x + Math.sin(a) * jr, g - 1, z + Math.cos(a) * jr, [r, 0, r * 0.9, h + 1, 0, h + 1 + (o.ruin ? 0.1 : 0.55)], 4, { c: mix(P.woodDark, P.woodGrey, k.r()), a0: a, a1: a + TAU });
      }
      if (fa >= 1 && !B.wet && !o.ruin && (B.edge || B.f >= 1)) for (const hh of [1.3, 3.0]) k.beam('wood', A.sx * (R - 0.3), A.g + hh, A.cz * (R - 0.3), B.sx * (R - 0.3), B.g + hh, B.cz * (R - 0.3), 0.12, 0.12, { c: P.woodDark });
    }
  } else {
    const great = o.type === 'great_wall', bat = great ? 0.35 : 0.7, hw = S.th / 2;
    const drawn = all.filter(({ P: A, Q: B, fP, fQ }) => !((A.wet && B.wet) || A.torn || B.torn || (fP <= 0 && fQ <= 0)));
    // where two drawn pieces meet at one station at one height the masonry runs on; anywhere else its end is closed
    const joins = (a, b) => a.Q.key >= 0 && a.Q.key === b.P.key && a.fQ === b.fP;
    for (let pi = 0; pi < drawn.length; pi++) {
      const { P: A, Q: B, fP: fa, fQ: fb } = drawn[pi], prev = drawn[(pi + drawn.length - 1) % drawn.length], next = drawn[(pi + 1) % drawn.length];
      const ta = A.g + S.h * fa, tb = B.g + S.h * fb, ba = A.g - 3, bb = B.g - 3;
      const P4 = (s, r, y) => [s.sx * (R + r), y, s.cz * (R + r)];
      const c = stone(), m = S.mat;
      // outer and inner faces in two lifts so the masonry reads in courses of colour, then the wall-walk
      const mid = great ? 0.5 : 0.45;
      const oa0 = P4(A, hw + bat, ba), ob0 = P4(B, hw + bat, bb), oa1 = P4(A, hw + bat * (1 - mid), ba + (ta - ba) * mid), ob1 = P4(B, hw + bat * (1 - mid), bb + (tb - bb) * mid), oa2 = P4(A, hw, ta), ob2 = P4(B, hw, tb);
      k.quad(m, oa0, ob0, ob1, oa1, { c: shade(c, 0.9) }); k.quad(m, oa1, ob1, ob2, oa2, { c });
      const ia0 = P4(A, -hw - bat * 0.4, ba), ib0 = P4(B, -hw - bat * 0.4, bb), ia2 = P4(A, -hw, ta), ib2 = P4(B, -hw, tb);
      k.quad(m, ib0, ia0, ia2, ib2, { c: shade(c, 0.86) });
      k.quad(great ? 'paved' : m, oa2, ob2, ib2, ia2, { c: shade(c, 0.95) });
      // broken or unfinished ends
      if (o.ruin || drawn.length < 2 || !joins(prev, drawn[pi])) k.quad(m, ia0, oa0, oa2, ia2, { c, ds: true });
      if (o.ruin || drawn.length < 2 || fb <= 0 || !joins(drawn[pi], next)) k.quad(m, ob0, ib0, ib2, ob2, { c, ds: true });
      if (fa >= 1 && fb >= 1 && !o.ruin) {
        // parapet: merlons on the field side, a low kerb on the town side
        // The wall-walk slopes from ta to tb with the land, so every piece on it follows that slope: a merlon stands on
        // the walk under its lower end (its top level, its uphill end set into the walk), and the kerb and the string
        // course are beams laid from station to station (a level box at the mean height floats at its downhill end).
        const ya = ta, yb = tb, da = B.a - A.a, n = Math.max(1, Math.round(((great ? 3 : 2) * R * da) / S.seg));
        for (let j = 0; j < n; j++) {
          const t = (j + 0.5) / n, a = A.a + da * t, rr = R + hw - 0.3, len = ((R * da) / n) * (great ? 0.52 : 0.62);
          const ht = (len / (2 * rr * Math.abs(da) || 1)) * 1.02, rise = Math.abs(yb - ya) * 2 * ht; // half its length as a fraction of the stretch
          const yy = ya + (yb - ya) * t - rise / 2;
          k.box(m, Math.sin(a) * rr, yy, Math.cos(a) * rr, len, (great ? 1.5 : k.rr(0.9, 1.3)) + rise, 0.6, { ry: a, c: great ? P.pale : stone() });
        }
        if (great) {
          const run = (r, y0, y1, w, h, col) => { // a beam along the stretch at radius r, from height y0 to y1, 1 % longer at each end
            const ax = A.sx * r, az = A.cz * r, bx2 = B.sx * r, bz2 = B.cz * r, ex = (bx2 - ax) * 0.01, ez = (bz2 - az) * 0.01, ey = (y1 - y0) * 0.01;
            k.beam(m, ax - ex, y0 - ey, az - ez, bx2 + ex, y1 + ey, bz2 + ez, w, h, { c: col });
          };
          run(R - hw + 0.25, ya + 0.45, yb + 0.45, 0.45, 0.9, c); // the kerb on the town side
          run(R + hw + 0.12, ya - 0.175, yb - 0.175, 0.3, 0.35, P.pale); // the string course under the parapet
        }
      }
    }
    // towers
    const nT = Math.max(4, Math.round((TAU * R) / S.towerEvery));
    for (let j = 0; j < nT; j++) {
      const i = Math.round(((j + 0.5) / nT) * N) % N, s = st[i];
      if (s.gate || s.wet) continue;
      if (gates.some((ga) => Math.abs(angDiff(ga, s.a)) < gHalf * 2.2)) continue;
      // a ruin keeps the stump of every other tower or so (hash), where the wall still stands at its station and at
      // both neighbours (so the stretches either side are solid to the feet the whole way round it); a standing wall
      // has its towers where it is finished
      const stump = !!o.ruin;
      if (stump ? hash(j + o.seed) < 0.5 || !(s.f > 0 && st[(i + N - 1) % N].f > 0 && st[i + 1].f > 0) : s.f < 1) continue;
      // a stump is broken off above the ruined wall-walk, lower than the tower stood (its top: a few fallen courses)
      const stumpH = S.h * s.f + 0.8 + 1.8 * hash(j * 3.7 + o.seed * 1.3);
      k.push(s.x, s.g, s.z, s.a);
      if (stump) {
        const round = great && j % 2 === 1, mat = great ? 'ashlar' : 'cyclo', zc = great ? 0.9 : 0.7;
        let half; // the half-width (square) or inscribed radius (round) of the stump's broken top
        if (round) {
          const tr = 3.9, n = k.seg(16, 8), base = footY(0, zc, tr + 0.5, tr + 0.5, s.g), rTop = tr + ((tr * 0.96 - tr) * (stumpH - 1)) / (S.h + 3.2 - 1);
          k.lathe(mat, 0, 0, zc, [...(base < -3 ? [tr + 0.5, base] : []), tr + 0.5, -3, tr, 1, rTop, stumpH, 0, stumpH], n, { c: stone() });
          half = rTop * Math.cos(Math.PI / n) * Math.SQRT1_2;
        } else {
          const tw = great ? 7.2 : 5.4, tt = great ? 0.97 : 0.84, thFull = S.h + (great ? 4.2 : 2.2);
          // the same taper as the whole tower's body, cut off at stumpH
          const t = 1 - ((1 - tt) * (stumpH + 3)) / (thFull + 3);
          body(mat, 0, zc, tw, tw, stumpH, t, footY(0, zc, tw / 2, tw / 2, s.g), { c: stone() });
          half = (tw * t) / 2;
        }
        // the broken top: two or three blocks of the last course left standing on it, inside its edge
        const nb = 2 + (hash(j * 5.1 + o.seed) < 0.5 ? 1 : 0);
        for (let q = 0; q < nb; q++) {
          const w = half * (0.45 + 0.25 * hash(j * 7 + q * 1.9 + o.seed)), u = q === 0 ? -1 : q === 1 ? 1 : 0, v = q === 2 ? 1 : -1 + 2 * hash(j + q * 3.3);
          const cx = u * (half - w / 2 - 0.08), czz = zc + v * (half - w / 2 - 0.08);
          k.box(mat, cx, stumpH, czz, w, 0.6 + 1.2 * hash(j * 2.3 + q + o.seed), w, { c: stone() });
        }
      } else if (great && j % 2 === 0) { // square ashlar tower: cornice, crenellated parapet, a guard room under a low tiled roof
        const tw = 7.2, th = S.h + 4.2, zc = 0.9, tt = 0.97, ch = (tw + 0.5) / 2, mt = 0.55, e = ch - mt / 2 - 0.02;
        body('ashlar', 0, zc, tw, tw, th, tt, footY(0, zc, tw / 2, tw / 2, s.g), { c: stone() });
        k.box('ashlar', 0, th, zc, tw + 0.5, 0.45, tw + 0.5, { c: P.pale, bot: true });
        for (let l = 0; l < 2; l++) for (const sx of [-1.4, 1.4]) {
          const y0 = th - 5.5 + l * 3.4, y1 = th - 4.3 + l * 3.4, z0 = zc + faceAt(tw / 2, th, tt, y0) + 0.02, z1 = zc + faceAt(tw / 2, th, tt, y1) + 0.02;
          k.quad('win', [sx - 0.16, y0, z0], [sx + 0.16, y0, z0], [sx + 0.16, y1, z1], [sx - 0.16, y1, z1], { c: P.hollow });
        }
        if (!o.ruin) {
          // the merlons stand on the cornice, inside its edge
          const yy = th + 0.45, mo = { h: 1.3, sp: 1.55, th: mt, c: P.pale };
          merlons(k, 'ashlar', -e, zc + e, e, zc + e, yy, mo); merlons(k, 'ashlar', -e, zc - e, e, zc - e, yy, mo);
          merlons(k, 'ashlar', -e, zc - e, -e, zc + e, yy, mo); merlons(k, 'ashlar', e, zc - e, e, zc + e, yy, mo);
          k.box('ashlar', 0, yy, zc - 0.6, 3.8, 2.3, 3.4, { c: stone() });
          hip(k, 'tiles', 0, yy + 2.3, zc - 0.6, 3.8, 3.4, 0.75, { c: 0xe8d2c0, over: 0.35 });
          k.quad('win', [-0.4, yy + 0.2, zc - 0.6 + 1.72], [0.4, yy + 0.2, zc - 0.6 + 1.72], [0.4, yy + 1.9, zc - 0.6 + 1.72], [-0.4, yy + 1.9, zc - 0.6 + 1.72], { c: P.lampDim });
        }
      } else if (great) { // round ashlar tower with a corbelled, crenellated fighting top
        // the profile is in the tower's own heights (ground 0): a battered foot from the foundation, the shaft to th, the
        // corbel out to tr + 0.4 and its flat cap at capY, on which the merlons stand
        const tr = 3.9, th = S.h + 3.2, zc = 0.9, n = k.seg(16, 8), rc = tr + 0.4, capY = th + 0.9;
        const base = footY(0, zc, tr + 0.5, tr + 0.5, s.g);
        k.lathe('ashlar', 0, 0, zc, [...(base < -3 ? [tr + 0.5, base] : []), tr + 0.5, -3, tr, 1, tr * 0.96, th, rc, th + 0.5, rc, capY, 0, capY], n, { c: stone() });
        if (!o.ruin) {
          // 14 merlons, broad face outward, wholly on the cap: their outer corners inside the circle the n-sided cap encloses
          const nm = 14, mw = 1.05, mt = 0.55, rIn = rc * Math.cos(Math.PI / n), rr = Math.sqrt(rIn * rIn - (mw / 2) ** 2) - mt / 2 - 0.03;
          for (let m = 0; m < nm; m++) { const a = (m / nm) * TAU; k.box('ashlar', Math.sin(a) * rr, capY, zc + Math.cos(a) * rr, mw, 1.3, mt, { ry: a, c: P.pale }); }
          // slit windows on the shaft's facets just under the corbel (a point at angle a on the n-gon of radius r(y))
          const rAt = (y) => tr + ((tr * 0.96 - tr) * (y - 1)) / (th - 1), fw = TAU / n;
          const on = (a, y) => { const fc = (Math.floor(a / fw) + 0.5) * fw, r = (rAt(y) * Math.cos(Math.PI / n)) / Math.cos(a - fc) + 0.02; return [Math.sin(a) * r, y, zc + Math.cos(a) * r]; };
          for (let w = 0; w < 4; w++) { const a = -0.9 + w * 0.6; k.quad('win', on(a - 0.04, th - 1.4), on(a + 0.04, th - 1.4), on(a + 0.04, th), on(a - 0.04, th), { c: P.hollow }); }
        }
      } else if (j % 2 === 0) { // squared cyclopean tower with a crenellated top
        const tw = 5.4, th = S.h + 2.2, zc = 0.7, tt = 0.84, cw = tw * tt + 0.3, mt = 0.6, e = cw / 2 - mt / 2 - 0.02;
        body('cyclo', 0, zc, tw, tw, th, tt, footY(0, zc, tw / 2, tw / 2, s.g), { c: stone() });
        if (!o.ruin) {
          k.box('cyclo', 0, th, zc, cw, 0.35, cw, { c: stone(), bot: true });
          const mo = { h: 1.1, sp: 1.4, th: mt };
          merlons(k, 'cyclo', -e, zc + e, e, zc + e, th + 0.35, mo); merlons(k, 'cyclo', -e, zc - e, e, zc - e, th + 0.35, mo);
          merlons(k, 'cyclo', -e, zc - e, -e, zc + e, th + 0.35, mo); merlons(k, 'cyclo', e, zc - e, e, zc + e, th + 0.35, mo);
        }
      } else { // squared cyclopean base under a timber fighting-top and a tiled roof
        const tw = 5.4, th = S.h + 2.6, zc = 0.7, tt = 0.84, W = tw + 0.7;
        body('cyclo', 0, zc, tw, tw, th, tt, footY(0, zc, tw / 2, tw / 2, s.g), { c: stone() });
        if (!o.ruin) {
          // the overhanging hoarding rests on a corbelled course that flares from the shaft out to its full width (a
          // wide timber box on the narrower tapered shaft with nothing under its overhang reads as a floating top)
          const cb = 1.1, wb = 2 * faceAt(tw / 2, th, tt, th - cb);
          k.box('cyclo', 0, th - cb, zc, wb, cb, wb, { t: W / wb, c: P.cool });
          k.box('planks', 0, th, zc, W, 2.1, W, { c: P.woodDark, bot: true });
          for (const sx of [-1, 1]) k.quad('win', [sx * 1.2 - 0.3, th + 0.9, zc + W / 2 + 0.02], [sx * 1.2 + 0.3, th + 0.9, zc + W / 2 + 0.02], [sx * 1.2 + 0.3, th + 1.5, zc + W / 2 + 0.02], [sx * 1.2 - 0.3, th + 1.5, zc + W / 2 + 0.02], { c: P.lampDim });
          hip(k, 'tiles', 0, th + 2.1, zc, W, W, 1.2, { c: 0xe8d2c0, over: 0.4 });
        }
      }
      k.pop();
    }
  }
  // the rubble of each breach: low stones (a palisade: fallen stakes) strewn in the gap, none of them LOW (1.2 m) high,
  // so it reads as climbed over, as the sim walks it; none in a raised gate's opening, none in the water
  br.forEach((e, bi) => {
    const nR = Math.max(3, Math.round(e.w / (pal ? 1.4 : 1.1)));
    for (let q = 0; q < nR; q++) {
      const h1 = hash(bi * 31.7 + q * 7.13 + o.seed), h2 = hash(bi * 17.3 + q * 3.71 + o.seed * 0.7), h3 = hash(bi * 5.9 + q * 11.3 + o.seed * 1.9);
      const a = e.a + ((((q + 0.5) / nR) * 2 - 1) * e.w * 0.85) / R, rr = R + (h1 - 0.5) * (S.th + (pal ? 1.2 : 2.4));
      const ga = gateAt(a);
      if (ga >= 0 && raised[ga]) continue;
      const x = Math.sin(a) * rr, z = Math.cos(a) * rr, g = heightAt(world, bx + x, bz + z);
      if (g < sea) continue;
      if (pal) k.beam('wood', x - Math.cos(a + h2 * 2) * 1.4, g + 0.18, z + Math.sin(a + h2 * 2) * 1.4, x + Math.cos(a + h2 * 2) * 1.4, g + 0.18, z - Math.sin(a + h2 * 2) * 1.4, 0.36, 0.36, { c: mix(P.woodDark, P.woodGrey, h3) });
      else k.rock(S.mat, x, g - 0.2, z, 0.8 + 0.9 * h2, 0.55 + 0.25 * h3, 0.7 + 0.7 * h1, { ry: h2 * TAU, n: o.type === 'great_wall' ? 5 : 3, amp: 0.1, seg: 2, seed: (bi * 97 + q) | 0, c: stone() });
    }
  });
  // gates
  gates.forEach((ga, gi) => {
    // a gate is raised once the wall front has passed it (and never in the water)
    if (!raised[gi]) return;
    const g = heightAt(world, bx + Math.sin(ga) * R, bz + Math.cos(ga) * R);
    k.push(Math.sin(ga) * R, g, Math.cos(ga) * R, ga);
    const gw = S.gateW;
    // the lowest ground under a piece's footprint, relative to the gate's own ground g (the ring centreline): on a
    // cross-slope the downhill post, bastion or tower reaches down to it
    const low = (cx, cz, hw, hd) => groundRel(cx, cz, hw, hd, g);
    // a leaf standing open (centre lx,lz, turned ry): its foot on the lowest ground under its ends and edges
    const leaf = (mat, lx, y, lz, w, h, d, ry, c) => { k.push(lx, 0, lz, ry); const yl = Math.min(y, low(0, 0, w / 2, d / 2) + y); k.box(mat, 0, yl, 0, w, h, d, { c }); k.pop(); };
    if (o.type === 'palisade') {
      for (const s of [-1, 1]) for (const [pz, r0, r1, h] of [[0, 0.3, 0.26, S.h + 2.4], [-1.8, 0.2, 0.18, S.h + 2.2]]) {
        const px = s * (gw / 2 + 0.3), y0 = Math.min(-1, low(px, pz, r0, r0) - 1);
        k.cyl('wood', px, y0, pz, r0, r1, h - 1 - y0, pz === 0 ? 7 : 6, { c: P.woodDark });
      }
      if (!o.ruin) {
        k.limb('wood', [-gw / 2 - 0.9, S.h + 0.9, 0], [gw / 2 + 0.9, S.h + 0.9, 0], 0.2, 0.2, 6, { c: P.woodDark });
        k.box('planks', 0, S.h + 0.2, -0.9, gw + 1.6, 0.14, 2.4, { c: P.woodGrey, bot: true }); // lookout over the gate
        for (const s of [-1, 1]) leaf('planks', s * gw * 0.36, 0.1, 0.5, gw * 0.5, S.h - 0.6, 0.12, s * 1.1, P.woodGrey); // leaves standing open
        if (o.accent != null) banner(k, gw / 2 + 0.3, S.h + 1.2, 0, 2.6, o.accent);
      }
    } else if (o.type === 'stone_wall') {
      // two tapered bastions, each under a cap slab that carries its merlons, brazier and banner
      const bw = S.th + 1.6, bh = S.h + 1.6, bd = S.th + 2.6, bt = 0.86, cw = bw * bt + 0.3, cd = bd * bt + 0.3, cy = bh + 0.3;
      for (const s of [-1, 1]) {
        const cx = s * (gw / 2 + bw / 2);
        body('cyclo', cx, 0.4, bw, bd, bh, bt, Math.min(-3, low(cx, 0.4, bw / 2, bd / 2) - 1.2), { c: stone() });
      }
      if (!o.ruin) {
        k.rock('megalith', 0, S.h - 1.6, 0.4, gw + 2.4, 1.5, S.th + 1.2, { n: 7, amp: 0.04, seg: 4, c: P.cool, cTop: P.pale }); // the great lintel
        k.rock('megalith', 0, S.h - 0.2, 0.4, gw + 0.4, 1.5, S.th * 0.8, { n: 4, amp: 0.05, seg: 3, taper: 0.5, c: P.warm }); // relieving triangle stone
        for (const s of [-1, 1]) {
          const cx = s * (gw / 2 + bw / 2), ex = cw / 2 - 0.27, zf = 0.4 + cd / 2 - 0.27; // merlons 0.5 thick, inside the cap's edges
          leaf('planks', s * gw * 0.38, 0.05, 1.2, gw * 0.5, S.h - 2.0, 0.16, s * 1.05, P.woodDark);
          k.box('cyclo', cx, bh, 0.4, cw, 0.3, cd, { c: P.cool, bot: true });
          merlons(k, 'cyclo', cx - ex, zf, cx + ex, zf, cy, { sp: 1.5, h: 1.0 });
          brazier(k, cx, cy, 0.4, 0.4, 0.9);
        }
        if (o.accent != null) for (const s of [-1, 1]) banner(k, s * (gw / 2 + bw - 0.5), cy, 1.2, 3.2, o.accent);
      }
    } else {
      const tw = 7, th = S.h + 6.5, td = tw + 1.5, tt = 0.92, cw = tw * tt + 0.6, cd = td * tt + 0.6;
      for (const s of [-1, 1]) {
        const cx = s * (gw / 2 + tw / 2);
        body('ashlar', cx, 0.8, tw, td, th, tt, Math.min(-3, low(cx, 0.8, tw / 2, td / 2) - 1.2), { c: stone() });
        if (!o.ruin) {
          k.box('ashlar', cx, th, 0.8, cw, 0.5, cd, { c: P.pale, bot: true });
          // merlons (0.5 thick) on the cap, inside its edges
          const e = cw / 2 - 0.27, ez = cd / 2 - 0.27;
          merlons(k, 'ashlar', cx - e, 0.8 + ez, cx + e, 0.8 + ez, th + 0.5, { h: 1.4, sp: 1.7 }); merlons(k, 'ashlar', cx - e, 0.8 - ez, cx + e, 0.8 - ez, th + 0.5, { h: 1.4, sp: 1.7 });
          merlons(k, 'ashlar', cx + s * e, 0.8 - ez, cx + s * e, 0.8 + ez, th + 0.5, { h: 1.4, sp: 1.7 });
          // windows on the tapered field face
          for (let l = 0; l < 3; l++) {
            const y0 = 5 + l * 4, y1 = 6.5 + l * 4, z0 = 0.8 + faceAt(td / 2, th, tt, y0) + 0.02, z1 = 0.8 + faceAt(td / 2, th, tt, y1) + 0.02;
            k.quad('win', [cx - 0.22, y0, z0], [cx + 0.22, y0, z0], [cx + 0.22, y1, z1], [cx - 0.22, y1, z1], { c: P.lampDim });
          }
          brazier(k, cx, th + 0.5, 0.8, 0.6, 1.2);
          if (o.accent != null) banner(k, cx + s * 2, th + 0.5, 2.5, 4.5, o.accent);
        }
      }
      if (!o.ruin) {
        // the monumental gate: a marble-faced arch under a pediment, bronze leaves folded back. The arch and the columns
        // reach down to the lowest ground under them (their tops stay where they were), so on a slope no foot hangs.
        const ay = Math.min(0, low(0, 0.8, (gw + 0.1) / 2, (S.th + 0.8) / 2) - 0.1);
        k.arch('marble', 0, ay, 0.8, gw + 0.1, S.h + 2.5 - ay, S.th + 0.8, gw - 1.4, S.h - 1.6 - ay, { c: P.pale });
        for (const s of [-1, 1]) {
          const px = s * (gw / 2 - 0.1), pz = 0.8 + S.th / 2 + 0.8, py = Math.min(0, low(px, pz, 0.6, 0.6) - 0.1);
          column(k, 'marble', px, py, pz, S.h - 1.2 - py, 0.5, 'doric', { c: P.pale });
        }
        k.box('marble', 0, S.h - 1.2, 0.8 + S.th / 2 + 0.75, gw + 1.4, 1.1, 1.4, { c: P.pale, bot: true });
        pediment(k, 'marble', 0, S.h - 0.1, 0.8 + S.th / 2 + 1.45, gw + 1.6, 2.0, 1.4, { cTym: P.egypt, acro: 'gold' });
        for (const s of [-1, 1]) leaf('bronze', s * (gw / 2 - 0.85), 0.05, 0.8 - S.th / 2 - 0.9, 0.2, S.h - 2.6, gw * 0.44, s * 0.25);
      }
    }
    k.pop();
  });
}

/**
 * Build an aqueduct in a Kit whose origin is (b.x, 0, b.z); y absolute. o: {x2, z2 (relative to the origin), h, progress, ruin, soot, seed}
 */
function buildAqueduct(k, world, bx, bz, o) {
  k.aoOn = false;
  if (o.soot) { const s = 1 - o.soot * 0.6; k.tint = [s, s, s]; }
  const dx = o.x2, dz = o.z2, L = Math.hypot(dx, dz);
  if (L < 6) return;
  const ux = dx / L, uz = dz / L, ry = Math.atan2(-uz, ux), bay = 7.2, n = Math.max(1, Math.round(L / bay)), bl = L / n, th = 2.4;
  const gr = [], torn = [];
  for (let i = 0; i <= n; i++) { gr.push(heightAt(world, bx + ux * bl * i, bz + uz * bl * i)); torn.push(o.sunk ? o.sunk(bx + ux * bl * i, bz + uz * bl * i) >= 4 : false); }
  // the channel falls evenly from end to end, and never dips into the land
  const yA = gr[0] + o.h, yB = gr[n] + o.h * 0.75;
  let lift = 0;
  for (let i = 0; i <= n; i++) lift = Math.max(lift, gr[i] + 3 - (yA + (yB - yA) * (i / n)));
  const top = (i) => yA + (yB - yA) * (i / n) + lift;
  const p = o.ruin ? 1 : Math.max(0, Math.min(1, o.progress)), built = Math.ceil(n * Math.min(1, p * 1.05));
  const stone = () => mix(P.warm, P.cool, k.r() * 0.8);
  const hash1 = (i) => { const x = Math.sin((i + o.seed) * 91.7) * 43758.5; return x - Math.floor(x); };
  for (let i = 0; i < built; i++) {
    const g0 = Math.min(gr[i], gr[i + 1]), ty = (top(i) + top(i + 1)) / 2, base = g0 - 2.5, H = ty - base;
    // a bay whose ground was torn away is gone (the channel above it with it): no arches hanging over a pit
    if (torn[i] || torn[i + 1]) continue;
    const gone = o.ruin && hash1(i) < 0.4, partial = !o.ruin && i === built - 1 && p < 1;
    const cx = ux * bl * (i + 0.5), cz = uz * bl * (i + 0.5);
    k.push(cx, 0, cz, ry);
    // piers with spreading feet at both ends of the bay
    for (const s of [-1, 1]) if (s < 0 || i === built - 1) k.box('ashlar', s * bl / 2, base, 0, 1.9, (gone ? H * 0.4 : H) - 0.6, th + 0.9, { t: [0.8, 0.86], c: stone() });
    if (!gone && !partial) {
      if (H > 19) { // two tiers
        const hl = (H - 2.5) * 0.6;
        k.arch('ashlar', 0, base + 2.5, 0, bl, hl, th, bl * 0.7, hl - 1.1, { c: stone(), noEnds: true });
        k.box('ashlar', 0, base + 2.5 + hl, 0, bl + 0.02, 0.4, th + 0.5, { c: P.pale, bot: true });
        k.arcade('ashlar', -bl / 2, bl / 2, base + 2.9 + hl, 0, 2, H - hl - 2.9 - 1.3, th * 0.86, H - hl - 2.9 - 2.5, { c: stone(), pier: 0.34, noEnds: true });
      } else if (H > 5.5) k.arch('ashlar', 0, base + 2.5, 0, bl, H - 2.5 - 1.3, th, bl * 0.7, H - 2.5 - 2.5, { c: stone(), noEnds: true });
      else k.box('ashlar', 0, base, 0, bl, H - 1.3, th, { c: stone() });
      // the water channel: a covered trough between two kerbs, on a projecting cornice
      const y0 = top(i) - ty, y1 = top(i + 1) - ty;
      k.box('ashlar', 0, ty - 1.3, 0, bl + 0.04, 0.35, th + 0.55, { c: P.pale, bot: true });
      for (const s of [-1, 1]) k.quad('ashlar', [-bl / 2, ty - 0.95, s * (th / 2)], [bl / 2, ty - 0.95, s * (th / 2)], [bl / 2, ty + y1, s * (th / 2)], [-bl / 2, ty + y0, s * (th / 2)], { c: stone(), ds: true });
      k.quad('ashlar', [-bl / 2, ty + y0, th / 2], [bl / 2, ty + y1, th / 2], [bl / 2, ty + y1, th / 2 - 0.5], [-bl / 2, ty + y0, th / 2 - 0.5], { c: P.pale });
      k.quad('ashlar', [-bl / 2, ty + y0, -th / 2 + 0.5], [bl / 2, ty + y1, -th / 2 + 0.5], [bl / 2, ty + y1, -th / 2], [-bl / 2, ty + y0, -th / 2], { c: P.pale });
      k.quad('water', [-bl / 2, ty + y0 - 0.25, th / 2 - 0.5], [bl / 2, ty + y1 - 0.25, th / 2 - 0.5], [bl / 2, ty + y1 - 0.25, -th / 2 + 0.5], [-bl / 2, ty + y0 - 0.25, -th / 2 + 0.5], { c: [0.7, 0.85, 0.9] });
    } else if (partial) { // timber centring under an arch not yet closed
      for (const s of [-1, 1]) k.limb('wood', [s * bl * 0.3, base + 2.5, 0], [0, Math.max(base + 4, ty - 3), 0], 0.12, 0.1, 5, { c: P.woodPale });
      k.box('planks', 0, Math.max(base + 4, ty - 3), 0, bl * 0.7, 0.15, th + 1, { c: P.woodPale, bot: true });
    }
    k.pop();
  }
  // the city end: a distribution basin with a spout; the far end: the intake
  if (p >= 1 && !o.ruin) {
    k.push(dx + ux * 3.2, gr[n], dz + uz * 3.2, ry);
    k.box('ashlar', 0, -2.5, 0, 6, 3.4, 6, { c: stone() }); k.box('ashlar', 0, 0.9, 0, 6.4, 0.3, 6.4, { c: P.pale, bot: true });
    k.box('water', 0, 1.0, 0, 5, 0.22, 5, { c: [0.7, 0.85, 0.9] });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('ashlar', sx * 2.85, 1.2, sz * 2.85, 0.7, 0.5, 0.7, { c: P.pale });
    k.box('ashlar', -2.9, 0, 0, 1.6, top(n) - gr[n] - 0.6, th, { c: stone() }); // the last pier, down which the water falls
    k.quad('water', [-2.0, top(n) - gr[n] - 0.5, 0.5], [-2.0, top(n) - gr[n] - 0.5, -0.5], [-2.05, 1.1, -0.5], [-2.05, 1.1, 0.5], { c: [0.9, 1.0, 1.05], ds: true });
    k.pop();
    megalith(k, -ux * 2, -uz * 2, 1.4, 2.4, 1.0, { y: gr[0], c: P.cool });
  }
}

/** Convenience: run a builder into a fresh Kit and return the built model. */
export function buildCustomModel(kind, world, b, o) {
  const k = new Kit(((b.seed | 0) ^ 0x5bd1e995) >>> 0 || 3, 0);
  if (kind === 'linear') buildAqueduct(k, world, b.x, b.z, o); else buildRing(k, world, b.x, b.z, o);
  return k.build();
}
