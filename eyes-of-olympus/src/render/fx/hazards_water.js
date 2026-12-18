// FX · hazards of water, earth and wind: wave, whirlpool, flood, deluge, spring, quake, chasm, tornado.
// Same renderer shape as hazards_fire.js: { create(F, h) → s, update(F, h, s, k, p), end(F, h, s) }.
import { C } from './atlas.js';
import { LIT, GLOW } from './particles.js';
import { STYLE } from './decals.js';
import { acquireMesh, releaseMesh, waveNarrow } from './meshes.js';
import { P } from './presets.js';
import { rnd, rr, rs, clamp, clamp01, fin, smoothstep, hash1, TAU } from './common.js';

// ─────────────────────────────────────────────────────────── wave ───────────────────────────────────────────────────────────
function waveFrame(h, p, o) {
  const d = h.data || {};
  let dx = fin(d.dirX, NaN), dz = fin(d.dirZ, NaN);
  const length = Math.max(40, fin(d.length, 600));
  if (!(dx === dx && dz === dz) || Math.hypot(dx, dz) < 1e-3) {
    const fx = fin(d.fromX, NaN), fz = fin(d.fromZ, NaN);
    if (fx === fx && fz === fz && Math.hypot(h.x - fx, h.z - fz) > 1) { dx = h.x - fx; dz = h.z - fz; } else { dx = 0; dz = -1; }
  }
  const dl = Math.hypot(dx, dz); dx /= dl; dz /= dl;
  const fromX = fin(d.fromX, h.x - dx * length * 0.5), fromZ = fin(d.fromZ, h.z - dz * length * 0.5);
  const trav = fin(d.travelled, p * length);
  o.dx = dx; o.dz = dz; o.u = clamp01(trav / length);
  o.cx = fromX + dx * trav; o.cz = fromZ + dz * trav;
  o.H = Math.max(3, fin(d.height, 14));
  return o;
}
/**
 * Crest height (m) the wave is drawn at for the sim's height Hs (m) and half-width hw (m): at most 0.6 hw for a wide
 * wave, 0.5 hw for a narrow surge (waveNarrow), which is drawn as a low swell running along its wound. Exported for tests.
 */
export function waveDrawHeight(Hs, hw) { return Math.min(Math.max(fin(Hs, 14) * 1.7, 14), Math.max(14, hw * (0.6 - 0.1 * waveNarrow(hw)))); }
/**
 * Size multiplier of the spray, churn and foam a crest of drawn height H throws (times F.far). It grows with the wave
 * but is capped: uncapped (0.8 + 0.06 H) a tall crest seen from the god's seat threw puffs well over 100 m across that
 * merged into one flat white blob over the surge. Exported for tests.
 */
export function waveSpraySize(H) { return 0.8 + Math.min(Math.max(H, 0), 30) * 0.025; }
const _wf = { dx: 0, dz: 1, cx: 0, cz: 0, u: 0, H: 10 };
export const wave = {
  create(F) { return { a1: 0, a2: 0, a3: 0, a4: 0, mesh: acquireMesh(F, 'wave'), lx: NaN, lz: NaN, speed: 30 }; },
  update(F, h, s, k, p) {
    const { ps } = F, w = waveFrame(h, p, _wf);
    const hw = Math.max(30, fin(h.r, 140));
    const env = smoothstep(0, 0.1, w.u) * (1 - smoothstep(0.8, 1, w.u)) * k;
    // drawn taller than the sim's number (from the god's seat a true-scale 12 m swell reads as a ripple), but never
    // taller than a body of water this wide can look: a narrow surge (Trident Strike's, along its wound) 70 m tall
    // stood up as a blue blade over the trench
    const H = waveDrawHeight(w.H, hw) * env;
    s.mesh.shape(w.cx, w.cz, w.dx, w.dz, hw, Math.max(0.2, H));
    s.mesh.u.uAlpha.value = clamp01(env * 3);
    // measured speed of the front (the sim owns the motion)
    if (s.lx === s.lx && F.rdt > 0) { const v = Math.hypot(w.cx - s.lx, w.cz - s.lz) / F.rdt; if (v < 200) s.speed += (v - s.speed) * 0.1; }
    s.lx = w.cx; s.lz = w.cz;
    const sp = Math.max(8, s.speed), px = -w.dz, pz = w.dx;
    const lod = F.lod(w.cx, w.cz), far = F.far(w.cx, w.cz), thL = ps.throttle(LIT);
    // spindrift torn off the crest
    let n = F.take(s, 'a1', hw * 0.55 * lod * env * thL, 14);
    for (let i = 0; i < n; i++) {
      const uu = rs(0.95), au = Math.abs(uu), taper = 1 - au * au * Math.sqrt(au), lag = -H * 1.6 * au * au;
      const x = w.cx + px * uu * hw + w.dx * lag, z = w.cz + pz * uu * hw + w.dz * lag, y = F.sy(x, z) + H * taper * rr(0.85, 1.05);
      ps.emit(P.SPRAY, x, y, z, w.dx * sp * 0.55 + rs(2), rr(1, 5), w.dz * sp * 0.55 + rs(2), far * waveSpraySize(H));
      if ((i & 1) === 0) ps.emit(P.DROPLET, x, y, z, w.dx * sp * rr(0.7, 1.2) + rs(3), rr(2, 9), w.dz * sp * rr(0.7, 1.2) + rs(3), far * 1.3);
    }
    // churn where the face meets the ground
    n = F.take(s, 'a2', hw * 0.3 * lod * env * thL, 8);
    for (let i = 0; i < n; i++) {
      const uu = rs(0.9), au = Math.abs(uu), lag = H * (0.9 - 1.6 * au * au);
      const x = w.cx + px * uu * hw + w.dx * lag, z = w.cz + pz * uu * hw + w.dz * lag;
      ps.emit(P.SPRAY, x, F.sy(x, z) + rr(0.5, 2.5), z, w.dx * sp * 0.8 + rs(2), rr(1, 4), w.dz * sp * 0.8 + rs(2), far * waveSpraySize(H) * 1.1);
    }
    // the wash it leaves behind: sheets of foam sliding after it, then draining back
    n = F.take(s, 'a3', hw * 0.28 * lod * env * thL, 8);
    for (let i = 0; i < n; i++) {
      const uu = rs(0.9), back = H * rr(3, 9);
      const x = w.cx + px * uu * hw - w.dx * back, z = w.cz + pz * uu * hw - w.dz * back;
      ps.emit(P.FOAM, x, F.sy(x, z) + 0.5, z, w.dx * rr(-3, 4), 0, w.dz * rr(-3, 4), far * waveSpraySize(H) * 1.2);
    }
  },
  end(F, h, s) {
    releaseMesh(s.mesh);
    // the last of it collapses into foam
    const w = waveFrame(h, 1, _wf), hw = Math.max(30, fin(h.r, 140)), px = -w.dz, pz = w.dx, far = F.far(w.cx, w.cz);
    // (a narrow surge leaves fewer, smaller sheets: 26 of them over its 90 m width lay as one white patch on the strike)
    const nar = waveNarrow(hw), nf = Math.round(26 - 14 * nar), fs = far * (1.4 - 0.5 * nar);
    for (let i = 0; i < nf; i++) { const uu = rs(0.9), x = w.cx + px * uu * hw + w.dx * rs(10), z = w.cz + pz * uu * hw + w.dz * rs(10); F.ps.emit(P.FOAM, x, F.sy(x, z) + 0.5, z, -w.dx * rr(1, 4), 0, -w.dz * rr(1, 4), fs); }
  },
};

// ─────────────────────────────────────────────────────────── whirlpool ───────────────────────────────────────────────────────────
export const whirlpool = {
  create(F) { return { a1: 0, a2: 0, phase: rnd() * 6, decal: F.decals.acquire(STYLE.WHIRLPOOL, 18) }; },
  update(F, h, s, k) {
    const { ps } = F, x = h.x, z = h.z, r = Math.max(15, fin(h.r, 90));
    s.phase += F.rdt * 2.4;
    s.decal.place(x, z, r, 0.9 + F.lift(x, z));
    s.decal.color(0.03, 0.2, 0.25); s.decal.color2(0.0, 0.012, 0.03);
    s.decal.params(s.phase, k, 0, 0); s.decal.alpha(1);
    const lod = F.lod(x, z), far = F.far(x, z), y = F.sea() + 1;
    // mist and foam flecks dragged round the rim
    let n = F.take(s, 'a1', r * 0.22 * lod * k * ps.throttle(LIT), 6);
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, d = r * rr(0.55, 0.98), tx = Math.sin(a), tz = -Math.cos(a), v = rr(6, 12);
      ps.emit(P.SPRAY, x + Math.cos(a) * d, y + rnd() * 1.5, z + Math.sin(a) * d, tx * v - Math.cos(a) * 3, rr(0.5, 2.5), tz * v - Math.sin(a) * 3, far * (0.8 + r * 0.012), 0.7);
    }
    n = F.take(s, 'a2', r * 0.1 * lod * k * ps.throttle(LIT), 3);
    for (let i = 0; i < n; i++) { const a = rnd() * TAU; ps.burst(P.DROPLET, 2, x + Math.cos(a) * r * 0.25, y, z + Math.sin(a) * r * 0.25, 0, 1, 0, 0.7, 3, 9, far, 2); }
  },
  end(F, h, s) { F.decals.release(s.decal); F.splash(h.x, F.sea() + 0.5, h.z, Math.max(15, fin(h.r, 90)) * 0.3, 30, F.far(h.x, h.z) * 1.5); },
};

// ─────────────────────────────────────────────────────────── flood / deluge ───────────────────────────────────────────────────────────
/** Rain curtains walking across the land around the camera's focus, and foam surging along the advancing shore. */
function drownedShores(F, s, k, heavy) {
  const { ps, sprites } = F, fx = F.focusX, fz = F.focusZ, sea = F.sea();
  const R = heavy ? 900 : 700, nC = heavy ? 12 : 8, H = 300;
  for (let i = 0; i < nC; i++) {
    // each curtain drifts downwind on its own lane and wraps round the focus
    const hx = hash1(i * 7 + 1), hz = hash1(i * 13 + 5), sp = 0.5 + hash1(i * 3 + 9);
    let ox = ((hx * 2 * R + F.windX * F.time * 2.5 * sp) % (2 * R)); if (ox < 0) ox += 2 * R;
    let oz = ((hz * 2 * R + F.windZ * F.time * 2.5 * sp) % (2 * R)); if (oz < 0) oz += 2 * R;
    const x = fx - R + ox, z = fz - R + oz;
    const edge = clamp01(1 - Math.max(Math.abs(ox - R), Math.abs(oz - R)) / R) * 3;
    const y = F.sy(x, z);
    sprites.beam(C.SHEET, x - F.windX * 4, y + H, z - F.windZ * 4, x + F.windX * 2, y - 4, z + F.windZ * 2, 190 + 120 * hx, 0.55, 0.62, 0.72, clamp01(edge) * (heavy ? 0.5 : 0.36) * k, 0.06);
  }
  // look for the waterline near the focus and let it boil
  const tries = heavy ? 46 : 30, th = ps.throttle(LIT);
  let budget = F.take(s, 'a1', (heavy ? 80 : 50) * k * th, 10);
  for (let i = 0; i < tries && budget > 0; i++) {
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * R * 0.85, x = fx + Math.cos(a) * d, z = fz + Math.sin(a) * d;
    const g = F.gy(x, z) - sea;
    if (g > 1.0 || g < -1.2) continue;
    budget--;
    const far = F.far(x, z);
    ps.emit(P.FOAM, x, sea + 0.35, z, rs(1.5), 0, rs(1.5), far * 0.8);
    if ((i & 3) === 0) ps.emit(P.SPRAY, x, sea + 0.6, z, rs(2), rr(1, 4), rs(2), far);
  }
}
export const flood = {
  create() { return { a1: 0 }; },
  update(F, h, s, k) { drownedShores(F, s, k, false); },
  end() {},
};
export const deluge = {
  create() { return { a1: 0, a2: 0 }; },
  update(F, h, s, k) {
    drownedShores(F, s, k, true);
    // sheets of rain close to the eye, slanting with the wind
    const { ps } = F, fx = F.focusX, fz = F.focusZ;
    const n = F.take(s, 'a2', 90 * k * ps.throttle(LIT), 10);
    for (let i = 0; i < n; i++) {
      const x = fx + rs(260), z = fz + rs(260);
      ps.emit(P.RAINFALL, x, F.sy(x, z) + rr(40, 90), z, F.windX * 1.5, -rr(55, 75), F.windZ * 1.5, F.far(x, z));
    }
  },
  end() {},
};

// ─────────────────────────────────────────────────────────── spring ───────────────────────────────────────────────────────────
export const spring = {
  create(F) { return { a1: 0, a2: 0, a3: 0, a4: 0, phase: rnd() * 6, pool: F.decals.acquire(STYLE.POOL, 19) }; },
  update(F, h, s, k) {
    const { ps } = F, x = h.x, z = h.z, R = Math.max(10, fin(h.r, 60)), pr = clamp(R * 0.1, 3.5, 8), y = F.sy(x, z);
    s.phase += F.rdt * 3.2;
    s.pool.place(x, z, pr, F.lift(x, z));
    s.pool.color(0.1, 0.4, 0.4); s.pool.color2(0.02, 0.17, 0.23);
    s.pool.params(s.phase, 1, 0, 0); s.pool.alpha(k);
    const lod = F.lod(x, z);
    if (lod < 0.3) return;                       // too far to see the play of water: the pool alone remains
    const far = F.far(x, z);
    let n = F.take(s, 'a1', 46 * lod * k * ps.throttle(LIT), 6);
    if (n > 0) ps.burst(P.DROPLET, n, x, y + 0.3, z, 0, 1, 0, 0.22, 4.5, 7.5, far * 0.7, 0.5);
    n = F.take(s, 'a2', 5 * lod * k * ps.throttle(LIT), 2);
    for (let i = 0; i < n; i++) ps.emit(P.SPRAY, x + rs(pr * 0.4), y + rr(0.5, 2), z + rs(pr * 0.4), rs(0.5), rr(0.5, 1.5), rs(0.5), far * 0.6, 0.5);
    n = F.take(s, 'a3', 4 * lod * k, 2);
    for (let i = 0; i < n; i++) F.glints(x + rs(pr), y + rr(0.2, 2.5), z + rs(pr), 1, 0.5, 0.7, 1.0, 0.95, far * 0.7);
    // now and then its blessing rolls out over the land it waters
    if (F.take(s, 'a4', 0.16 * k, 1) > 0) F.ring(x, z, pr, R, 3.5, 0.25, 0.9, 0.7, 0.22, 0.07);
  },
  end(F, h, s) { F.decals.release(s.pool); },
};

// ─────────────────────────────────────────────────────────── quake ───────────────────────────────────────────────────────────
export const quake = {
  create(F) { return { a1: 0, a2: 0, a3: 0, age: 0, cracks: F.decals.acquire(STYLE.CRACKS, 19) }; },
  update(F, h, s, k) {
    const { ps } = F, x = h.x, z = h.z, r = Math.max(20, fin(h.r, 160)), pw = clamp(fin(h.power, 1), 0.3, 2);
    s.age += F.rdt;
    s.cracks.place(x, z, r, F.lift(x, z));
    s.cracks.color(1.2, 0.5, 0.2);
    s.cracks.params(Math.min(1.15, 0.15 + s.age * 0.9), 0.0, clamp(r * 0.09, 6, 18), 0.9);
    s.cracks.alpha(k);
    const lod = F.lod(x, z), far = F.far(x, z);
    let n = F.take(s, 'a1', clamp(r * 0.09, 3, 18) * pw * k * lod * ps.throttle(LIT), 4);
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, d = Math.sqrt(rnd()) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (F.wet(px, pz)) { F.splash(px, F.sea(), pz, 3, 6, far); continue; }
      const gy = F.gy(px, pz);
      F.dustBurst(px, gy, pz, rr(3, 7), 5, far * rr(0.9, 1.6));
      ps.burst(P.CHUNK, 4, px, gy + 0.3, pz, 0, 1, 0, 0.7, 4, 11, far * 0.8, 2);
    }
    // a pall of dust shaken out of the whole area
    n = F.take(s, 'a2', clamp(r * 0.03, 1, 5) * k * lod * ps.throttle(LIT), 2);
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (!F.wet(px, pz)) ps.emit(P.DUST_BIG, px, F.gy(px, pz) + 2, pz, rs(2), rr(1, 3), rs(2), far * 0.7, 0.5); }
    if (F.take(s, 'a3', 3.4, 1) > 0) F.shake(0.38 * pw * k, 0.42, x, z, r * 5 + 700);
  },
  end(F, h, s) { F.decals.release(s.cracks); },
};

// ─────────────────────────────────────────────────────────── chasm ───────────────────────────────────────────────────────────
// The sim carves the pit inside 0.85 r and, where the ground is low, heaves a torn lip up round it (crest near 0.58 r,
// see sim/divine/hazards/earth.js pitPlan). The glowing throat is drawn inside that crest only: a decal reaching past it
// would paint the outer fall of the lip as well, and from a low camera the pit would read as a glowing mound.
export const CHASM_DECAL_R = 0.6, CHASM_LIP_R = 0.58;
export const chasm = {
  create(F) { return { a1: 0, a2: 0, a3: 0, a4: 0, ph: rnd() * 10, lastOpen: 0, pit: F.decals.acquire(STYLE.CHASM, 19) }; },
  update(F, h, s, k, p) {
    const { ps, lights } = F, x = h.x, z = h.z, r = Math.max(15, fin(h.r, 130));
    const open = clamp01(fin(h.data && h.data.open, smoothstep(0, 0.2, p) * (1 - smoothstep(0.85, 1, p)))) * (k > 0.999 ? 1 : Math.max(k, 0.0));
    const opening = open > s.lastOpen + 1e-4;
    s.lastOpen = open;
    s.pit.place(x, z, r * CHASM_DECAL_R, F.lift(x, z));
    s.pit.color(3.2, 0.45, 0.06);
    s.pit.params(Math.max(0.001, open), 1, 0, 0);
    s.pit.alpha(open > 0.01 ? 1 : 0);
    if (open < 0.02) return;
    const lod = F.lod(x, z), far = F.far(x, z), rim = r * open * 0.86, lip = r * open * CHASM_LIP_R, gy = F.sy(x, z);
    // the lip crumbles and falls in (from its crest, not from the outer slope)
    let n = F.take(s, 'a1', clamp(rim * 0.5, 4, 40) * (opening ? 2.2 : 0.6) * lod * ps.throttle(LIT), 10);
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, px = x + Math.cos(a) * lip, pz = z + Math.sin(a) * lip, y = F.sy(px, pz);
      ps.emit(P.CHUNK, px, y + 0.5, pz, -Math.cos(a) * rr(2, 8), rr(1, 6), -Math.sin(a) * rr(2, 8), far * rr(0.8, 2.2));
      if ((i & 1) === 0) ps.emit(P.DUST, px, y + 0.5, pz, Math.cos(a) * rr(0, 3), rr(0.5, 2.5), Math.sin(a) * rr(0, 3), far * 1.6);
    }
    // smoke and cinders breathing out of the deep
    n = F.take(s, 'a2', clamp(rim * 0.12, 2, 12) * lod * ps.throttle(LIT), 4);
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * lip * 0.8; ps.emit(P.SMOKE_DARK, x + Math.cos(a) * d, gy - 2, z + Math.sin(a) * d, rs(1.5), rr(4, 9), rs(1.5), far * clamp(rim / 30, 0.8, 2.5), 0.8); }
    n = F.take(s, 'a3', clamp(rim * 0.5, 4, 40) * lod * ps.throttle(GLOW), 8);
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * lip * 0.85; ps.emit(P.EMBER, x + Math.cos(a) * d, gy - 1, z + Math.sin(a) * d, rs(2), rr(6, 16), rs(2), far * 1.4); }
    const fl = 0.8 + 0.2 * Math.sin(F.time * 4 + s.ph) * Math.sin(F.time * 2.7);
    lights.add(x, gy + 6, z, 1, 0.22, 0.05, (1500 + rim * rim * 2) * fl * open, r * 3 + 60);
    if (opening && F.take(s, 'a4', 3, 1) > 0) F.shake(0.3, 0.4, x, z, r * 5 + 600);
  },
  end(F, h, s) { F.decals.release(s.pit); F.dustBurst(h.x, F.sy(h.x, h.z), h.z, 14, 18, 2.5); },
};

// ─────────────────────────────────────────────────────────── tornado ───────────────────────────────────────────────────────────
const N_DEBRIS = 30;
export const tornado = {
  create(F) {
    const deb = [];
    for (let i = 0; i < N_DEBRIS; i++) deb.push({ ang: rnd() * TAU, h: rnd() * 0.8, out: rr(1.02, 1.5), rise: rr(0.05, 0.16), size: rr(0.9, 2.6), spin: rs(5), cell: rnd() < 0.3 ? C.CHAFF : C.CHUNK });
    return { a1: 0, a2: 0, a3: 0, a4: 0, deb, funnel: acquireMesh(F, 'funnel'), lx: 0, lz: 0 };
  },
  update(F, h, s, k) {
    const { ps, sprites } = F, x = h.x, z = h.z, r = Math.max(8, fin(h.r, 30));
    const y = F.sy(x, z), H = clamp(r * 8.5, 170, 340), R = r * 0.72;
    // the top trails behind the direction of travel
    const vx = fin(h.data && h.data.vx, 0), vz = fin(h.data && h.data.vz, 0);
    let lx = -vx * 7, lz = -vz * 7;
    const ll = Math.hypot(lx, lz), lmax = H * 0.4;
    if (ll > lmax) { lx *= lmax / ll; lz *= lmax / ll; }
    s.lx += (lx - s.lx) * Math.min(1, F.rdt * 2); s.lz += (lz - s.lz) * Math.min(1, F.rdt * 2);
    const u = s.funnel.u;
    u.uBase.value.set(x, y - 1, z); u.uHeight.value = H; u.uRadius.value = R; u.uLean.value.set(s.lx, s.lz); u.uAlpha.value = k;
    const far = F.far(x, z), lod = F.lod(x, z);
    // things it has torn loose, riding the wall of the funnel
    for (let i = 0; i < N_DEBRIS; i++) {
      const d = s.deb[i];
      d.ang += (3.4 - 2.0 * d.h) * F.rdt;
      d.h += d.rise * F.rdt;
      if (d.h > 0.85) { d.h = 0; d.ang = rnd() * TAU; }
      const rad = R * (0.16 + 0.5 * d.h + 1.9 * d.h * d.h * d.h) * d.out;
      const px = x + s.lx * d.h * d.h + Math.cos(d.ang) * rad, pz = z + s.lz * d.h * d.h + Math.sin(d.ang) * rad;
      const a = k * Math.min(1, d.h * 12) * (1 - smoothstep(0.7, 0.85, d.h));
      sprites.add(d.cell, px, y + d.h * H, pz, d.size * far * 1.6, 0.2, 0.17, 0.14, a, d.ang * d.spin, 0);
    }
    // the skirt of dust it drags along the ground
    let n = F.take(s, 'a1', 55 * lod * k * ps.throttle(LIT), 8);
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, d = R * rr(0.4, 2.2), tx = -Math.sin(a), tz = Math.cos(a), v = rr(8, 20);
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      ps.emit(P.DUST, px, F.sy(px, pz) + rr(0.5, 3), pz, tx * v + Math.cos(a) * 2 + vx, rr(1, 7), tz * v + Math.sin(a) * 2 + vz, far * (1 + r * 0.03));
    }
    n = F.take(s, 'a2', 7 * lod * k * ps.throttle(LIT), 2);
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = R * rr(1, 3); ps.emit(P.DUST_BIG, x + Math.cos(a) * d, y + rr(2, 10), z + Math.sin(a) * d, -Math.sin(a) * 9 + vx, rr(2, 6), Math.cos(a) * 9 + vz, far * 0.7, 0.6); }
    // loose dust wound round the column gives the wall its soft, boiling edge
    n = F.take(s, 'a4', 26 * lod * k * ps.throttle(LIT), 4);
    for (let i = 0; i < n; i++) {
      const hh = rnd() * 0.6, a = rnd() * TAU, rad = R * (0.16 + 0.5 * hh + 1.9 * hh * hh * hh) * 1.05, sp = 16 - 8 * hh;
      ps.emit(P.DUST_BIG, x + s.lx * hh * hh + Math.cos(a) * rad, y + hh * H, z + s.lz * hh * hh + Math.sin(a) * rad, -Math.sin(a) * sp + vx, rr(3, 9), Math.cos(a) * sp + vz, far * (0.5 + hh), 0.5, 0.8, 0.8, 0.82);
    }
    n = F.take(s, 'a3', 16 * lod * k * ps.throttle(LIT), 3);
    for (let i = 0; i < n; i++) { const a = rnd() * TAU; ps.emit(P.CHUNK, x + Math.cos(a) * R, y + 1, z + Math.sin(a) * R, -Math.sin(a) * 14 + vx, rr(8, 20), Math.cos(a) * 14 + vz, far * rr(0.6, 1.2)); }
  },
  end(F, h, s) { releaseMesh(s.funnel); F.dustBurst(h.x, F.sy(h.x, h.z), h.z, 20, 20, 3); },
};
