// FX · hazards of fire and stone: fire, lava, firestorm, sunray, sunbeam, volcano, meteor.
// Every renderer is { create(F, h) → s, update(F, h, s, k, p), end(F, h, s) } where h is the live state.hazards entry,
// s is this renderer's private state, k is the 0..1 fade envelope and p the hazard's progress 0..1 in sim time.
import { C } from './atlas.js';
import { LIT, GLOW } from './particles.js';
import { STYLE } from './decals.js';
import { acquireMesh, releaseMesh } from './meshes.js';
import { P } from './presets.js';
import { rnd, rr, rs, clamp, clamp01, fin, TAU } from './common.js';

/** A falling burning stone (firestorm, volcano bombs, world's end). Plain pooled objects, simulated on the CPU. */
export function makeStones(n) {
  const a = [];
  for (let i = 0; i < n; i++) a.push({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, gy: 0, size: 1, acc: 0, acc2: 0, grav: 0 });
  return a;
}
/** Launch a stone that falls on (tx,tz) from high up along a slanting path, arriving in `T` seconds. */
export function dropStone(F, stones, tx, tz, size, T) {
  for (let i = 0; i < stones.length; i++) {
    const s = stones[i];
    if (s.on) continue;
    const H = rr(380, 520), a = 0.9 + rs(0.5), slant = H * rr(0.25, 0.55);
    s.on = true; s.gy = F.sy(tx, tz); s.size = size; s.grav = 0;
    s.x = tx + Math.cos(a) * slant; s.y = s.gy + H; s.z = tz + Math.sin(a) * slant;
    s.vx = (tx - s.x) / T; s.vy = -H / T; s.vz = (tz - s.z) / T;
    return s;
  }
  return null;
}
/** Hurl a stone out of (x,y,z) on a ballistic arc (volcanic bombs). */
function lobStone(stones, x, y, z, vx, vy, vz, size, grav, gy) {
  for (let i = 0; i < stones.length; i++) {
    const s = stones[i];
    if (s.on) continue;
    s.on = true; s.x = x; s.y = y; s.z = z; s.vx = vx; s.vy = vy; s.vz = vz; s.size = size; s.grav = grav; s.gy = gy;
    return s;
  }
  return null;
}
/** Advance stones: glowing head, fire and smoke trail, and a burst where each lands. */
export function updateStones(F, stones, k = 1) {
  const { ps, sprites, lights } = F, dt = F.rdt;
  for (let i = 0; i < stones.length; i++) {
    const s = stones[i];
    if (!s.on) continue;
    s.vy -= s.grav * dt;
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    if (s.grav > 0) s.gy = F.sy(s.x, s.z);
    const far = F.far(s.x, s.z), lod = F.lod(s.x, s.z), sz = s.size * far;
    if (s.y <= s.gy) {
      s.on = false;
      stoneImpact(F, s.x, s.gy, s.z, s.size);
      continue;
    }
    sprites.add(C.BLOB, s.x, s.y, s.z, sz * 5, 4.5, 2.0, 0.5, 0.95 * k);
    sprites.add(C.FLARE, s.x, s.y, s.z, sz * 9, 3, 1.6, 0.6, 0.7 * k, s.x * 0.1);
    let n = F.take(s, 'acc', 70 * lod * ps.throttle(GLOW), 8);
    for (let j = 0; j < n; j++) { const f = rnd() * dt; ps.emit(P.TRAIL_FIRE, s.x - s.vx * f + rs(sz * 0.4), s.y - s.vy * f + rs(sz * 0.4), s.z - s.vz * f + rs(sz * 0.4), s.vx * 0.12, s.vy * 0.12, s.vz * 0.12, sz); }
    n = F.take(s, 'acc2', 22 * lod * ps.throttle(LIT), 4);
    for (let j = 0; j < n; j++) ps.emit(P.TRAIL_SMOKE, s.x + rs(sz), s.y + rs(sz), s.z + rs(sz), s.vx * 0.05, s.vy * 0.05, s.vz * 0.05, sz * 1.3);
    lights.add(s.x, s.y, s.z, 1, 0.5, 0.15, 1500 * s.size * k, 90 + s.size * 20);
  }
}
/** The burst where a burning stone lands (also used for boulders). */
export function stoneImpact(F, x, y, z, size) {
  const { ps } = F, far = F.far(x, z), lod = F.lod(x, z);
  const wet = F.wet(x, z);
  if (wet) { F.splash(x, y, z, 4 * size, Math.round(26 * lod) + 6, size * far); ps.burst(P.SPRAY, 8, x, y + 1, z, 0, 1, 0, 0.5, 6, 16, size * far * 1.4, 3); return; }
  ps.burst(P.FIREBALL, Math.round(8 * lod) + 3, x, y + 1.5 * size, z, 0, 1, 0, 1.2, 3, 12 * size, size * far * 0.8, 2 * size);
  F.sparks(x, y + 0.5, z, Math.round(26 * lod) + 6, 26 + 6 * size, far * (0.8 + size * 0.25));
  F.debris(x, y, z, Math.round(8 * lod) + 2, 16 + 5 * size, far * size * 0.7, true);
  F.dustBurst(x, y, z, 6 * size, Math.round(8 * lod) + 3, far * size * 0.9);
  F.flashLight(x, y + 4, z, 1, 0.55, 0.2, 3500 * size * size, 120 + 30 * size, 0.6);
  F.scorch(x, z, 4.5 * size, 9, 1);
  F.smoke(x, y + 1, z, 5, 4, 1.2 * size, true);
  F.shake(0.1 * size, 0.25, x, z, 500);
}

// ─────────────────────────────────────────────────────────── fire ───────────────────────────────────────────────────────────
export const fire = {
  create(F) { return { a1: 0, a2: 0, a3: 0, a4: 0, ph: rnd() * 10, decal: F.decals.acquire(STYLE.EMBER, 19) }; },
  update(F, h, s, k) {
    const { ps, lights } = F, x = h.x, z = h.z, r = Math.max(3, fin(h.r, 12)), pw = clamp(fin(h.power, 1), 0.3, 2);
    const lod = F.lod(x, z), far = F.far(x, z);
    const fs = clamp(0.75 + r * 0.03, 0.8, 2.6) * far;
    const rate = clamp(r * r * 0.55, 14, 260) * lod * pw * k;
    let n = F.take(s, 'a1', rate * ps.throttle(GLOW), 28);
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, d = Math.sqrt(rnd()) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      const gy = F.gy(px, pz);
      if (gy <= F.sea()) continue;
      ps.emit(P.FLAME, px, gy + rr(0.2, 1.4) * fs, pz, rs(0.6), rr(1.5, 4.5) * fs, rs(0.6), fs);
      if ((i & 3) === 0) ps.emit(P.FLAME_CORE, px, gy + 0.6 * fs, pz, 0, rr(1, 2.5), 0, fs);
    }
    n = F.take(s, 'a2', rate * 0.22 * ps.throttle(GLOW), 8);
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; ps.emit(P.EMBER, px, F.sy(px, pz) + rr(1, 4), pz, rs(1.5), rr(3, 9), rs(1.5), far); }
    // the pall: thick, dark, rolling downwind
    n = F.take(s, 'a3', clamp(r * 0.55, 3, 30) * lod * pw * k * ps.throttle(LIT), 6);
    const big = r > 22 ? P.SMOKE_DARK : P.SMOKE;
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r * 0.8, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; ps.emit(big, px, F.sy(px, pz) + rr(2, 6) * fs, pz, rs(1), rr(2, 5) * Math.sqrt(fs), rs(1), fs * (1 + r * 0.02)); }
    const fl = 0.75 + 0.25 * Math.sin(F.time * 11 + s.ph) * Math.sin(F.time * 7.3 + s.ph * 2);
    lights.add(x, F.sy(x, z) + 4 + r * 0.4, z, 1, 0.46, 0.13, (60 + 0.5 * (r + 8) * (r + 8)) * fl * k * pw, r * 4 + 45);
    s.decal.place(x, z, r * 1.18, F.lift(x, z));
    s.decal.color(1.7, 0.36, 0.04); s.decal.color2(1.4, 0.8, 0.22);
    s.decal.params(0.9 * k, 0.8, 4, 0);
    s.decal.alpha(k);
  },
  end(F, h, s) {
    F.decals.release(s.decal);
    const r = Math.max(3, fin(h.r, 12));
    F.scorch(h.x, h.z, r * 1.18, 12, 0.6);
    F.smoke(h.x, F.sy(h.x, h.z) + 1, h.z, 8, clamp(r * 0.4, 2, 12), clamp(0.8 + r * 0.04, 1, 2.5), false);
  },
};

// ─────────────────────────────────────────────────────────── lava ───────────────────────────────────────────────────────────
export const lava = {
  create(F) { return { a1: 0, a2: 0, a3: 0, ph: rnd() * 10, decal: F.decals.acquire(STYLE.LAVA, 19) }; },
  update(F, h, s, k) {
    const { ps, lights } = F, x = h.x, z = h.z, r = Math.max(4, fin(h.r, 20));
    const vx = fin(h.data && h.data.vx, 0), vz = fin(h.data && h.data.vz, 0);
    const lod = F.lod(x, z), far = F.far(x, z);
    s.decal.place(x, z, r * 1.12, F.lift(x, z));
    s.decal.color(1.15, 0.17, 0.015); s.decal.color2(1.7, 0.62, 0.08);
    s.decal.params(clamp(vx, -6, 6) + 0.3, clamp(vz, -6, 6) + 0.2, k, 0.62);
    s.decal.alpha(k);
    // spitting gobbets
    let n = F.take(s, 'a1', clamp(r * 0.5, 3, 24) * lod * k * ps.throttle(GLOW), 8);
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r * 0.8, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; ps.burst(P.SPARK, 2, px, F.sy(px, pz) + 0.5, pz, 0, 1, 0, 0.6, 4, 13, far * 1.2, 0.5, 1, 0.75, 0.5); }
    // heat shimmer: dim wavering veils of light lifting off the flow
    n = F.take(s, 'a2', clamp(r * 0.4, 2, 16) * lod * k * ps.throttle(GLOW), 5);
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r * 0.85, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; ps.emit(P.SHIMMER, px, F.sy(px, pz) + 1, pz, rs(0.5), rr(2, 4), rs(0.5), far * (1 + r * 0.02)); }
    n = F.take(s, 'a3', clamp(r * 0.14, 1, 7) * lod * k * ps.throttle(LIT), 3);
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; ps.emit(P.SMOKE_DARK, px, F.sy(px, pz) + 2, pz, rs(1), rr(1.5, 3.5), rs(1), far * 0.9, 0.55); }
    const fl = 0.85 + 0.15 * Math.sin(F.time * 5 + s.ph);
    lights.add(x, F.sy(x, z) + 5 + r * 0.2, z, 1, 0.36, 0.08, (70 + 0.45 * (r + 8) * (r + 8)) * fl * k, r * 3.5 + 40);
  },
  end(F, h, s) {
    F.decals.release(s.decal);
    // a flow that ran into the sea leaves no scorch on the water: it goes up in steam
    if (F.wet(h.x, h.z)) { steam(F, s, 'a1', h.x, h.z, Math.max(4, fin(h.r, 20)), 400, 1); return; }
    F.scorch(h.x, h.z, Math.max(4, fin(h.r, 20)) * 1.1, 14, 0.8);
  },
};

// ─────────────────────────────────────────────────────────── firestorm ───────────────────────────────────────────────────────────
export const firestorm = {
  create() { return { a1: 0, stones: makeStones(18) }; },
  update(F, h, s, k) {
    const r = Math.max(20, fin(h.r, 150)), pw = clamp(fin(h.power, 1), 0.3, 2);
    const n = F.take(s, 'a1', clamp(r / 13, 2.5, 14) * pw * k, 3);
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r; dropStone(F, s.stones, h.x + Math.cos(a) * d, h.z + Math.sin(a) * d, rr(0.8, 1.7), rr(1.2, 1.8)); }
    updateStones(F, s.stones, 1);
    // the sky above glows sullenly
    F.lights.add(h.x, F.sy(h.x, h.z) + 120, h.z, 1, 0.4, 0.12, 9000 * k, 500);
  },
  end() {},
};

// ─────────────────────────────────────────────────────────── sunray (Glare of Helios, channelled) ───────────────────────────────────────────────────────────
export const sunray = {
  create(F) { return { a1: 0, a2: 0, a3: 0, glare: F.decals.acquire(STYLE.GLOW, 21), burn: F.decals.acquire(STYLE.EMBER, 19) }; },
  update(F, h, s, k) {
    const { ps, sprites, lights } = F, x = h.x, z = h.z, r = Math.max(6, fin(h.r, 26)), y = F.sy(x, z);
    // the beam comes down the real sun's direction when the sun is up, else from the zenith
    let dx = F.sunX, dy = F.sunY, dz = F.sunZ;
    if (!(dy > 0.3)) { dx = 0.18; dy = 1; dz = 0.1; }
    const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
    const L = 2600, fl = 0.85 + 0.15 * Math.sin(F.time * 31) * Math.sin(F.time * 17.3);
    sprites.beam(C.BEAM, x, y, z, x + dx * L, y + dy * L, z + dz * L, r * 3.4, 1.0, 0.72, 0.32, 0.5 * k, 1, 0.5);
    sprites.beam(C.BEAM, x, y, z, x + dx * L, y + dy * L, z + dz * L, r * 1.5, 2.2, 1.7, 0.9, 0.85 * k * fl, 1, 0.6);
    sprites.beam(C.BEAM, x, y, z, x + dx * L, y + dy * L, z + dz * L, r * 0.5, 6, 5.4, 4, k * fl, 1, 0.7);
    sprites.add(C.BLOB, x, y + 1, z, r * 4.5, 3, 2.2, 1.1, 0.9 * k * fl);
    sprites.add(C.FLARE, x, y + 1.5, z, r * 5, 4, 3.6, 2.6, 0.8 * k, F.time * 0.7);
    s.glare.place(x, z, r * 2.6, F.lift(x, z) + 0.1);
    s.glare.color(3.5, 2.6, 1.2); s.glare.params(2.2, 0.15, 0.2, 0); s.glare.alpha(k * fl);
    s.burn.place(x, z, r * 1.1, F.lift(x, z));
    s.burn.color(3.4, 1.0, 0.15); s.burn.color2(4, 3, 1.5); s.burn.params(k, 0.9, 6, 0); s.burn.alpha(k);
    const lod = F.lod(x, z), far = F.far(x, z);
    if (!F.wet(x, z)) {
      let n = F.take(s, 'a1', 60 * lod * k * ps.throttle(GLOW), 10);
      for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r * 0.8; ps.emit(P.FLAME, x + Math.cos(a) * d, F.sy(x + Math.cos(a) * d, z + Math.sin(a) * d) + 0.4, z + Math.sin(a) * d, rs(1), rr(2, 5), rs(1), far * 1.1); }
      if (F.take(s, 'a2', 26 * lod * k, 4) > 0) F.sparks(x + rs(r * 0.5), y + 0.5, z + rs(r * 0.5), 5, 20, far);
      n = F.take(s, 'a3', 9 * lod * k * ps.throttle(LIT), 3);
      for (let i = 0; i < n; i++) ps.emit(P.SMOKE, x + rs(r * 0.6), y + 2, z + rs(r * 0.6), rs(1), rr(3, 7), rs(1), far * 1.3);
    } else {
      const n = F.take(s, 'a1', 30 * lod * k * ps.throttle(LIT), 6);
      for (let i = 0; i < n; i++) ps.emit(P.SPRAY, x + rs(r * 0.7), y + 0.5, z + rs(r * 0.7), rs(2), rr(4, 10), rs(2), far * 1.5);  // the sea boils to steam
    }
    lights.add(x, y + 12, z, 1, 0.85, 0.55, 4500 * k * fl, 220);
  },
  end(F, h, s) { F.decals.release(s.glare); F.decals.release(s.burn); F.scorch(h.x, h.z, Math.max(6, fin(h.r, 26)) * 1.1, 10, 0.9); },
};

// ─────────────────────────────────────────────────────────── sunbeam (Chariot of the Sun) ───────────────────────────────────────────────────────────
export const sunbeam = {
  create(F) { return { a1: 0, a2: 0, a3: 0, cone: acquireMesh(F, 'cone'), glow: F.decals.acquire(STYLE.GLOW, 21), burn: null }; },
  update(F, h, s, k) {
    const { ps, sprites, lights } = F, x = h.x, z = h.z, r = Math.max(20, fin(h.r, 120)), y = F.sy(x, z);
    const burn = !!(h.data && h.data.variant === 'burn');
    const H = clamp(r * 2.4, 160, 340);
    const cr = 1.0, cg = burn ? 0.7 : 0.8, cb = burn ? 0.36 : 0.42, I = burn ? 1.5 : 1.0;
    s.cone.set(x, y - 2, z, r * 1.02, H + 2, cr * I * 0.9, cg * I * 0.9, cb * I * 0.9, k);
    // the lowered sun itself
    const oy = y + H, pulse = 1 + 0.04 * Math.sin(F.time * 2.3);
    sprites.add(C.BLOB, x, oy, z, 150 * pulse, cr * 1.2 * I, cg * 1.2 * I, cb * 1.2 * I, 0.7 * k);
    sprites.add(C.FLARE, x, oy, z, 260 * pulse, cr * 2 * I, cg * 2 * I, cb * 2 * I, 0.8 * k, F.time * 0.05);
    sprites.add(C.BLOB, x, oy, z, 56, 6 * I, 5.6 * I, (burn ? 5 : 4) * I, k);
    s.glow.place(x, z, r * 1.15, F.lift(x, z) + 0.1);
    s.glow.color(cr * I, cg * I, cb * I); s.glow.params(1.2, 0.2, 0.03, 0); s.glow.alpha(k * (burn ? 0.6 : 0.5));
    const lod = F.lod(x, z), far = F.far(x, z);
    if (burn) {
      if (!s.burn) s.burn = F.decals.acquire(STYLE.EMBER, 19);
      s.burn.place(x, z, r, F.lift(x, z)); s.burn.color(1.7, 0.36, 0.04); s.burn.color2(1.4, 0.8, 0.22); s.burn.params(0.75 * k, 0.75, 3, 0); s.burn.alpha(k);
      let n = F.take(s, 'a1', clamp(r * 0.9, 20, 120) * lod * k * ps.throttle(GLOW), 16);
      for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (!F.wet(px, pz)) ps.emit(P.FLAME, px, F.gy(px, pz) + 0.5, pz, rs(1), rr(2, 5), rs(1), far * 1.3); }
      n = F.take(s, 'a2', clamp(r * 0.12, 3, 14) * lod * k * ps.throttle(LIT), 4);
      for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; ps.emit(P.SMOKE, px, F.sy(px, pz) + 3, pz, rs(1), rr(3, 6), rs(1), far * 1.8); }
    } else {
      let n = F.take(s, 'a1', clamp(r * 0.5, 12, 70) * lod * k * ps.throttle(GLOW), 10);
      for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; ps.emit(P.MOTE, px, F.sy(px, pz) + rnd() * 3, pz, rs(0.4), rr(1, 3), rs(0.4), far * 1.1, 1, 1, 0.82, 0.42); }
      n = F.take(s, 'a2', 5 * lod * k, 2);
      for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r; F.glints(x + Math.cos(a) * d, F.sy(x + Math.cos(a) * d, z + Math.sin(a) * d) + rr(1, 8), z + Math.sin(a) * d, 1, 1, 1, 0.9, 0.55, far * 1.4); }
    }
    lights.add(x, y + H * 0.45, z, cr, cg * 0.92, cb * 0.85, (burn ? 70000 : 30000) * k, r * 2.6 + H);
  },
  end(F, h, s) { releaseMesh(s.cone); F.decals.release(s.glow); if (s.burn) { F.decals.release(s.burn); F.scorch(h.x, h.z, Math.max(20, fin(h.r, 120)), 12, 0.5); } },
};

// ─────────────────────────────────────────────────────────── volcano ───────────────────────────────────────────────────────────
/**
 * How far molten rock may be painted around (x,z) before it would lie on the sea: the mean, over 8 rays, of the
 * distance to the first wet sample (8 m steps), capped at `maxR`. 0 when the point itself is under water.
 * Exported for tests (a decal drapes on max(ground, sea), so anything past the shore is painted flat on the water).
 */
export function dryRadius(F, x, z, maxR) {
  if (F.wet(x, z)) return 0;
  let sum = 0;
  for (let k = 0; k < 8; k++) {
    const ca = Math.cos(k * TAU / 8), sa = Math.sin(k * TAU / 8);
    let d = 8;
    for (; d <= maxR; d += 8) if (F.wet(x + ca * d, z + sa * d)) break;
    sum += Math.min(maxR, d - 8);
  }
  return sum / 8;
}
const STEAM_TINT = [4.4, 5.0, 5.6];   // SMOKE tinted to white steam
/** Steam where molten rock meets the sea (a submarine vent, a lava front reaching the water). */
function steam(F, s, key, x, z, r, rate, k) {
  const { ps } = F, lod = F.lod(x, z), far = F.far(x, z), y = F.sea();
  const n = F.take(s, key, rate * lod * k * ps.throttle(LIT), 6);
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * r;
    ps.emit(P.SMOKE, x + Math.cos(a) * d, y + rr(0.5, 3), z + Math.sin(a) * d, rs(2), rr(6, 16), rs(2), far * rr(1.6, 2.8), 0.85, STEAM_TINT[0], STEAM_TINT[1], STEAM_TINT[2]);
  }
}
export const volcano = {
  create(F) { return { a1: 0, a2: 0, a3: 0, a4: 0, a5: 0, a6: 0, ph: rnd() * 10, dry: -1, dryT: 0, bombs: makeStones(14), lavaD: F.decals.acquire(STYLE.LAVA, 19), glow: F.decals.acquire(STYLE.GLOW, 21) }; },
  update(F, h, s, k) {
    const { ps, sprites, lights } = F, x = h.x, z = h.z, r = Math.max(40, fin(h.r, 180)), pw = clamp(fin(h.power, 1), 0.4, 2);
    const y = F.sy(x, z);                       // the cone is real terrain (the sim raises it) — the vent rides on its summit
    const lod = F.lod(x, z), far = F.far(x, z);
    const vent = r * 0.16, surge = 0.7 + 0.3 * Math.sin(F.time * 0.9 + s.ph) * Math.sin(F.time * 0.37 + s.ph * 3);
    // the dry land round the vent (re-measured a few times a second while the island grows): lava is only ever
    // painted on rock, never as a raft on the sea
    s.dryT -= F.rdt;
    if (s.dry < 0 || s.dryT <= 0) { s.dry = dryRadius(F, x, z, r * 0.5); s.dryT = 0.4; }
    const sub = s.dry <= 0;
    if (sub) {
      // the vent is still under the sea: the water boils — a white column of steam, a little ash, no fire
      steam(F, s, 'a1', x, z, vent * 1.6, 26 * pw * surge, k);
      const n = F.take(s, 'a6', 3 * pw * k * lod * ps.throttle(LIT), 2);
      for (let i = 0; i < n; i++) ps.emit(P.ASH, x + rs(vent), y + rr(4, 12), z + rs(vent), rs(4), rr(20, 34) * surge, rs(4), far * rr(0.6, 0.9));
      if (F.take(s, 'a4', 1.2 * k, 1) > 0) F.splash(x + rs(vent), y, z + rs(vent), vent * 0.8, Math.round(18 * lod) + 4, far * 1.6);
    } else {
      // towering ash plume
      let n = F.take(s, 'a1', 11 * pw * k * lod * ps.throttle(LIT), 4);
      for (let i = 0; i < n; i++) ps.emit(P.ASH, x + rs(vent), y + rr(4, 20), z + rs(vent), rs(5), rr(32, 52) * surge, rs(5), far * rr(0.8, 1.3));
      // lava fountains
      n = F.take(s, 'a2', 150 * pw * k * lod * surge * ps.throttle(GLOW), 26);
      if (n > 0) ps.burst(P.SPARK, n, x, y + 3, z, 0, 1, 0, 0.42, 30, 78 * surge + 12, far * 3.2, vent * 0.8, 1, 0.8, 0.6);
      n = F.take(s, 'a3', 22 * pw * k * lod * ps.throttle(GLOW), 6);
      for (let i = 0; i < n; i++) ps.emit(P.FIREBALL, x + rs(vent), y + rr(2, 14), z + rs(vent), rs(4), rr(10, 28), rs(4), far * rr(1.2, 2.2));
      // bombs
      if (F.take(s, 'a4', 1.6 * pw * k, 2) > 0) {
        const a = rnd() * TAU, hv = rr(18, 52), g = 22;
        lobStone(s.bombs, x + rs(vent * 0.5), y + 6, z + rs(vent * 0.5), Math.cos(a) * hv, rr(55, 85), Math.sin(a) * hv, rr(1.2, 2.4), g, y);
      }
      // a young island still steams where its hot flanks meet the sea
      if (s.dry < r * 0.45) steam(F, s, 'a6', x, z, Math.max(vent, s.dry * 1.1), 8 * pw, k);
    }
    updateStones(F, s.bombs, 1);
    // molten summit and flanks, never past the shore; the glow under the ash spreads a little onto the water
    const lavaR = sub ? 0 : Math.min(r * 0.5, s.dry * 0.92);
    const lk = lavaR > 6 ? k : 0;
    s.lavaD.place(x, z, Math.max(6, lavaR), F.lift(x, z));
    s.lavaD.color(1.15, 0.17, 0.015); s.lavaD.color2(1.7, 0.62, 0.08); s.lavaD.params(0.5, 0.4, lk, 0.4); s.lavaD.alpha(lk);
    const glowR = sub ? r * 0.35 : Math.min(r * 1.3, Math.max(r * 0.35, s.dry * 1.6));
    s.glow.place(x, z, glowR, F.lift(x, z) + 0.2);
    s.glow.color(1.6, 0.4, 0.06); s.glow.params(1.8, 0.35, 0.02, 0); s.glow.alpha((sub ? 0.15 : 0.55) * k * (0.5 + 0.5 * F.night + 0.3 * surge));
    if (!sub) sprites.add(C.BLOB, x, y + 18, z, r * 0.9, 1.6, 0.45, 0.07, 0.4 * k * surge);
    const fl = 0.8 + 0.2 * Math.sin(F.time * 9 + s.ph);
    if (!sub) lights.add(x, y + 40, z, 1, 0.38, 0.1, 110000 * k * fl * pw, r * 3.2);
    lights.add(x, y + 260, z, 1, 0.3, 0.08, (sub ? 60000 : 240000) * k * surge, r * 4);     // ash-lit underglow
    if (F.take(s, 'a5', 1.5 * k, 1) > 0) F.shake(0.08 * pw, 0.7, x, z, 1400);
  },
  end(F, h, s) {
    F.decals.release(s.lavaD); F.decals.release(s.glow);
    const r = Math.max(40, fin(h.r, 180)), dry = dryRadius(F, h.x, h.z, r * 0.5);
    if (dry > 8) F.scorch(h.x, h.z, Math.min(r * 0.5, dry * 0.92), 20, 0.9);   // (never a scorch mark on the sea)
    F.smoke(h.x, F.sy(h.x, h.z) + 4, h.z, 14, 10, 6, true);
  },
};

// ─────────────────────────────────────────────────────────── meteor ───────────────────────────────────────────────────────────
/** The full impact of a fallen star (also triggered by 'impact' events with kind 'meteor' that no hazard claimed). */
export function meteorImpact(F, x, y, z, r) {
  const { ps } = F, far = F.far(x, z), lod = F.lod(x, z), sc = clamp(r / 70, 0.4, 3);
  F.flash(0.9, 0xfff0d0);
  F.shake(0.9 * Math.min(1.5, sc), 1.6, x, z, 2600);
  F.flashLight(x, y + 30 * sc, z, 1, 0.75, 0.45, 1.5e6 * sc * sc, 900 * sc, 1.6);
  F.flashLight(x, y + 12, z, 1, 0.4, 0.1, 4e4 * sc, 400 * sc, 6);
  const wet = F.wet(x, z);
  ps.burst(P.FIREBALL, Math.round(34 * lod) + 10, x, y + 8 * sc, z, 0, 1, 0, 1.4, 8, 46 * sc, far * sc * 3.2, 10 * sc);
  ps.burst(P.FIREBALL, Math.round(14 * lod) + 5, x, y + 20 * sc, z, 0, 1, 0, 0.5, 20, 60 * sc, far * sc * 4.2, 6 * sc);
  ps.burst(P.SPARK, Math.round(130 * lod) + 30, x, y + 2, z, 0, 1, 0, 1.35, 30, 120 * sc, far * 2.6, 6 * sc);
  ps.burst(P.CHUNK_HOT, Math.round(40 * lod) + 10, x, y + 2, z, 0, 1, 0, 1.1, 24, 70 * sc, far * sc * 1.6, 8 * sc);
  ps.burst(P.CHUNK, Math.round(40 * lod) + 10, x, y + 2, z, 0, 1, 0, 1.2, 18, 58 * sc, far * sc * 1.4, 8 * sc);
  // ground-hugging base surge
  for (let i = 0, n = Math.round(40 * lod) + 12; i < n; i++) {
    const a = rnd() * TAU, v = rr(18, 46) * sc;
    ps.emit(P.DUST_BIG, x + Math.cos(a) * r * 0.3, y + rr(1, 5), z + Math.sin(a) * r * 0.3, Math.cos(a) * v, rr(0, 4), Math.sin(a) * v, far * sc * 0.9);
  }
  if (wet) F.splash(x, y, z, r * 0.5, Math.round(80 * lod) + 20, far * sc * 2.4);
  F.ring(x, z, r * 0.2, r * 3.2, 1.5, 3, 2.2, 1.4, 1, 0.035);
  F.ring(x, z, r * 0.1, r * 2.0, 2.4, 1.6, 0.6, 0.2, 0.8, 0.09);
  F.mushroom(x, y, z, r, 6);
}
export const meteor = {
  create(F, h) {
    const d = h.data || {};
    // the sim may add the hazard when the star is already down (loaded game): only stage the impact if we saw it fall
    return { a1: 0, a2: 0, a3: 0, a4: 0, hit: d.phase === 'impact', sawFall: d.phase !== 'impact', age: 0, px: NaN, py: 0, pz: 0, crater: null, ph: rnd() * 10 };
  },
  update(F, h, s, k) {
    const { ps, sprites, lights } = F, d = h.data || {}, x = h.x, z = h.z, r = Math.max(15, fin(h.r, 70));
    const gy = F.sy(x, z), time = F.game.state.time.t;
    const fallTime = Math.max(0.2, fin(d.fallTime, 2.5));
    const u = (time - fin(h.t0, time)) / fallTime;
    const falling = d.phase === 'fall' || (d.phase === undefined && u < 1);
    s.age += F.rdt;
    if (falling && u < 1 && !s.hit) {
      const fx0 = fin(d.fromX, x + 700), fy0 = fin(d.fromY, gy + 1500), fz0 = fin(d.fromZ, z - 500);
      const e = clamp01(u), hx = fx0 + (x - fx0) * e, hy = fy0 + (gy - fy0) * e, hz = fz0 + (z - fz0) * e;
      const far = F.far(hx, hz), size = clamp(r / 70, 0.5, 2.5) * far;
      const fl = 0.85 + 0.15 * Math.sin(F.time * 40);
      sprites.add(C.BLOB, hx, hy, hz, 46 * size, 2.5, 2.3, 1.6, 0.9);
      sprites.add(C.FLARE, hx, hy, hz, 120 * size * fl, 5, 4.4, 3.2, 1, F.time * 0.6);
      sprites.add(C.BLOB, hx, hy, hz, 16 * size, 9, 8.5, 7, 1);
      // a long incandescent wake behind the head
      const dl = Math.hypot(fx0 - x, fy0 - gy, fz0 - z) || 1, ux = (fx0 - x) / dl, uy = (fy0 - gy) / dl, uz = (fz0 - z) / dl;
      const tail = Math.min(dl * e, 420);
      sprites.beam(C.BEAM, hx, hy, hz, hx + ux * tail, hy + uy * tail, hz + uz * tail, 30 * size, 3.6, 2.0, 0.7, 0.8, 1, 0.25);
      sprites.beam(C.BEAM, hx, hy, hz, hx + ux * tail * 0.5, hy + uy * tail * 0.5, hz + uz * tail * 0.5, 10 * size, 7, 6, 4, 0.9, 1, 0.3);
      if (s.px === s.px) {
        const mvx = hx - s.px, mvy = hy - s.py, mvz = hz - s.pz;
        let n = F.take(s, 'a1', 120 * ps.throttle(GLOW), 14);
        for (let i = 0; i < n; i++) { const f = rnd(); ps.emit(P.TRAIL_FIRE, hx - mvx * f + rs(4 * size), hy - mvy * f + rs(4 * size), hz - mvz * f + rs(4 * size), rs(3), rs(3), rs(3), size * 3.2); }
        n = F.take(s, 'a2', 40 * ps.throttle(LIT), 6);
        for (let i = 0; i < n; i++) { const f = rnd(); ps.emit(P.TRAIL_SMOKE, hx - mvx * f + rs(5 * size), hy - mvy * f + rs(5 * size), hz - mvz * f + rs(5 * size), rs(2), rs(2), rs(2), size * 4); }
        n = F.take(s, 'a3', 50 * ps.throttle(GLOW), 6);
        for (let i = 0; i < n; i++) ps.emit(P.EMBER, hx + rs(6 * size), hy + rs(6 * size), hz + rs(6 * size), ux * 30 + rs(8), uy * 30 + rs(8), uz * 30 + rs(8), size * 2);
      }
      s.px = hx; s.py = hy; s.pz = hz;
      lights.add(hx, hy, hz, 1, 0.85, 0.6, 4e5 * fl, 700);
      return;
    }
    if (!s.hit) {
      s.hit = true;
      if (s.sawFall) meteorImpact(F, x, gy, z, r);
    }
    // aftermath: a glowing crater breathing smoke for the rest of the hazard's life
    if (!s.crater) s.crater = F.decals.acquire(STYLE.EMBER, 19);
    s.crater.place(x, z, r * 0.9, F.lift(x, z));
    s.crater.color(1.8, 0.4, 0.05); s.crater.color2(1.6, 0.95, 0.3);
    s.crater.params(0.95 * k, 0.9, 2, 0); s.crater.alpha(k);
    const lod = F.lod(x, z), far = F.far(x, z);
    let n = F.take(s, 'a4', 7 * k * lod * ps.throttle(LIT), 3);
    for (let i = 0; i < n; i++) ps.emit(P.SMOKE_DARK, x + rs(r * 0.4), gy + 2, z + rs(r * 0.4), rs(2), rr(4, 9), rs(2), far * clamp(r / 40, 0.8, 2.4));
    n = F.take(s, 'a1', 16 * k * lod * ps.throttle(GLOW), 4);
    for (let i = 0; i < n; i++) ps.emit(P.EMBER, x + rs(r * 0.5), gy + 1, z + rs(r * 0.5), rs(2), rr(4, 12), rs(2), far * 1.5);
    lights.add(x, gy + 10, z, 1, 0.4, 0.1, (6000 + r * r * 3) * k * (0.85 + 0.15 * Math.sin(F.time * 6 + s.ph)), r * 4);
  },
  end(F, h, s) { if (s.crater) { F.decals.release(s.crater); F.scorch(h.x, h.z, Math.max(15, fin(h.r, 70)) * 0.9, 16, 0.7); } },
};
