// FX · hazards of life, death and spirit: blessing (ten flavours), miasma, curse, terror, petrify, aegis, hunt, gate,
// judgement, worldend — and the generic glowing ring every unknown hazard kind falls back to.
// Same renderer shape as hazards_fire.js; optional hooks: onHit(F,h,s,x,y,z) (something struck inside the hazard),
// onLightning(F,h,s) (a real bolt landed inside it).
import { C } from './atlas.js';
import { LIT, GLOW } from './particles.js';
import { STYLE } from './decals.js';
import { acquireMesh, releaseMesh } from './meshes.js';
import { P } from './presets.js';
import { makeStones, dropStone, updateStones } from './hazards_fire.js';
import { rnd, rr, rs, clamp, clamp01, fin, smoothstep, hash1, TAU } from './common.js';

// random point in a disc → module temporaries (no allocation)
let _px = 0, _pz = 0;
function inDisc(x, z, r) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r; _px = x + Math.cos(a) * d; _pz = z + Math.sin(a) * d; }

// ─────────────────────────────────────────────────────────── blessing ───────────────────────────────────────────────────────────
// ground glow colour per type (linear)
const BLESS_COL = {
  heal: [1.0, 0.82, 0.45], harvest: [1.0, 0.7, 0.2], hearth: [1.0, 0.45, 0.12], rainbow: [0.8, 0.9, 1.0], fertility: [1.0, 0.5, 0.6],
  inspire: [0.55, 0.7, 1.0], fury: [1.0, 0.12, 0.06], charis: [1.0, 0.55, 0.5], fertile: [0.35, 1.0, 0.25], bounty: [0.15, 0.7, 1.0],
};
const N_BANNERS = 16;
/**
 * Radius (m) of a blessing's pool of light (a STYLE.LIGHT decal, which multiplies the ground) for a blessing of radius
 * r. By day it spreads over the blessed ground; at night (night 0..1) it gathers into the warm glow of a hearth fire,
 * 18-48 m, as the land round it goes dark. Water blessings keep their full spread. Pure: exported for tests.
 */
export function blessGlowRadius(r, night, water = false) {
  const day = r * 1.05;
  if (water) return day;
  const n = clamp01(night), hearth = clamp(r * 0.5, 18, 48);
  return day + (Math.min(day, hearth) - day) * n;
}
/**
 * Peak brightening of a blessing's pool of light (the ground is multiplied by 1 + gain · colour at its heart) for a
 * flavour strength ga: a warm wash by day (about ×1.7 at the heart of a harvest blessing: at ×1.4 the sunlit ground
 * barely showed it) and a few times the moonlight at night (unchanged: ×5.5 ga).
 */
export function blessGlowGain(ga, night) { return ga * (2.2 + 3.3 * clamp01(night)); }
/**
 * Share of a blessing's point light kept at night: the eye is dark-adapted, so the daytime strength (meant to show
 * against the sun) blew the ground under it out to a flat disc; the pool on the ground is the LIGHT decal's job, the
 * point light only catches walls, people and trees.
 */
export function blessLightScale(night) { return 1 - 0.75 * clamp01(night); }
/**
 * Soft shafts of light standing in a blessed place, each slowly brightening and fading on its own beat and leaning
 * toward the sun — what makes a gentle aura readable from the god's seat in full daylight.
 */
function shafts(F, id, age, x, z, r, c, k, n, tall) {
  const { sprites } = F, far = F.far(x, z);
  for (let i = 0; i < n; i++) {
    const e = Math.sin(age * (0.3 + 0.25 * hash1(i * 1.9 + 4)) + hash1(i + id) * TAU);
    if (e <= 0.05) continue;
    const a = hash1(i * 7.3 + id) * TAU, d = r * (0.15 + 0.75 * Math.sqrt(hash1(i * 3.1 + id * 1.7)));
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, gy = F.sy(px, pz), hh = tall * (0.7 + 0.6 * hash1(i * 5.5)) * far;
    sprites.beam(C.BEAM, px, gy, pz, px + F.sunX * hh * 0.3, gy + hh, pz + F.sunZ * hh * 0.3, (3 + r * 0.04) * far, c[0] * 1.3, c[1] * 1.3, c[2] * 1.3, 0.3 * k * e * e, 1, 2.6);
  }
}
export const blessing = {
  create(F, h) {
    const type = (h.data && h.data.type) || 'heal';
    // the glow is light falling on the ground (multiplied into it), not a coat of paint laid over it
    const s = { type, a1: 0, a2: 0, a3: 0, a4: 0, age: 0, glow: F.decals.acquire(STYLE.LIGHT, 21), ring: null, bow: null, col: BLESS_COL[type] || [1, 1, 1] };
    if (type === 'hearth' || type === 'fury' || type === 'fertile' || type === 'bounty') s.ring = F.decals.acquire(STYLE.RING, 21);
    if (type === 'rainbow') s.bow = acquireMesh(F, 'rainbow');
    return s;
  },
  update(F, h, s, k) {
    const { ps, sprites, lights } = F, x = h.x, z = h.z, r = Math.max(8, fin(h.r, 60)), y = F.sy(x, z);
    const lod = F.lod(x, z), far = F.far(x, z), thG = ps.throttle(GLOW), thL = ps.throttle(LIT), c = s.col;
    s.age += F.rdt;
    const breathe = 0.8 + 0.2 * Math.sin(s.age * 1.6);
    const water = s.type === 'bounty';
    s.glow.place(x, z, blessGlowRadius(r, F.night, water), F.lift(x, z) + (water ? 0.8 : 0.05));
    s.glow.color(c[0], c[1], c[2]); s.glow.params(0.42, 0.14, 0.05, 0);
    let ga = 0.34;
    const area = clamp(r * 0.55, 8, 70);
    switch (s.type) {
      case 'harvest': {
        // chaff and gold dust caught in a slow whirl
        let n = F.take(s, 'a1', area * 0.45 * lod * k * thL, 6);
        for (let i = 0; i < n; i++) {
          inDisc(x, z, r);
          const dx = _px - x, dz = _pz - z, dl = Math.hypot(dx, dz) || 1, v = rr(2.5, 6);
          ps.emit(P.CHAFF, _px, F.sy(_px, _pz) + rr(0.3, 2), _pz, (-dz / dl) * v, rr(1.2, 3.5), (dx / dl) * v, far);
        }
        n = F.take(s, 'a2', area * 0.4 * lod * k * thG, 6);
        for (let i = 0; i < n; i++) { inDisc(x, z, r); ps.emit(P.MOTE, _px, F.sy(_px, _pz) + rnd() * 2, _pz, rs(0.5), rr(0.8, 2.4), rs(0.5), far * 0.8, 1, 1, 0.72, 0.2); }
        shafts(F, h.id, s.age, x, z, r, c, k, 5, 18);
        ga = 0.4;
        break;
      }
      case 'hearth': {
        // a ring of embers, as if the whole place were one banked hearth
        const R = r * 0.86;
        let n = F.take(s, 'a1', clamp(R * 0.7, 10, 80) * lod * k * thG, 10);
        for (let i = 0; i < n; i++) {
          const a = rnd() * TAU, px = x + Math.cos(a) * R * rr(0.97, 1.03), pz = z + Math.sin(a) * R * rr(0.97, 1.03), gy = F.sy(px, pz);
          ps.emit(P.EMBER, px, gy + rr(0.2, 1.5), pz, rs(0.8), rr(1.5, 5), rs(0.8), far);
          if ((i & 3) === 0) ps.emit(P.FLAME, px, gy + 0.3, pz, 0, rr(1, 2.5), 0, far * 0.6);
        }
        s.ring.place(x, z, r, F.lift(x, z) + 0.05);
        s.ring.color(3.0, 0.9, 0.15); s.ring.params(0.86, 0.022, 0.25, 0); s.ring.alpha(k * breathe);
        lights.add(x, y + 6 + r * 0.25, z, 1, 0.5, 0.18, (300 + r * r * 0.35) * k * breathe * blessLightScale(F.night), r * 2.2 + 30);
        ga = 0.2;
        break;
      }
      case 'rainbow': {
        // the bow stands square to the sun, feet in the ground, a little mist in the air beneath it
        const sx = F.sunX, sz = F.sunZ;
        const o = s.bow.object;
        o.position.set(x, y - r * 0.05, z);
        o.rotation.set(0, Math.atan2(sx, sz) || 0, 0);
        o.scale.setScalar(r);
        s.bow.u.uAlpha.value = k * 0.95 * smoothstep(0, 1.5, s.age);
        const n = F.take(s, 'a1', area * 0.3 * lod * k * thG, 5);
        for (let i = 0; i < n; i++) { inDisc(x, z, r); F.glints(_px, F.sy(_px, _pz) + rr(1, 12), _pz, 1, 1, 0.9, 0.95, 1, far * 0.8); }
        ga = 0.16;
        break;
      }
      case 'fertility': {
        let n = F.take(s, 'a1', area * 0.8 * lod * k * thL, 10);
        for (let i = 0; i < n; i++) { inDisc(x, z, r); const w = rnd() < 0.35 ? 1.4 : 1; ps.emit(P.PETAL, _px, F.sy(_px, _pz) + rr(5, 15), _pz, rs(1.5), -rr(0.2, 1.2), rs(1.5), far, 1, 1, w, w); }
        n = F.take(s, 'a2', area * 0.25 * lod * k * thG, 4);
        for (let i = 0; i < n; i++) { inDisc(x, z, r); ps.emit(P.MOTE, _px, F.sy(_px, _pz) + rnd() * 2, _pz, rs(0.3), rr(0.5, 1.6), rs(0.3), far * 0.8, 1, 1, 0.55, 0.65); }
        shafts(F, h.id, s.age, x, z, r, c, k, 5, 18);
        break;
      }
      case 'inspire': {
        let n = F.take(s, 'a1', area * 0.5 * lod * k * thG, 8);
        for (let i = 0; i < n; i++) { inDisc(x, z, r); ps.emit(P.GLYPH, _px, F.sy(_px, _pz) + rr(1.5, 5), _pz, rs(0.6), rr(0.6, 1.8), rs(0.6), far * 1.15); }
        n = F.take(s, 'a2', area * 0.4 * lod * k * thG, 5);
        for (let i = 0; i < n; i++) { inDisc(x, z, r); ps.emit(P.MOTE, _px, F.sy(_px, _pz) + rnd() * 3, _pz, rs(0.6), rr(0.6, 2), rs(0.6), far * 0.6, 1, 0.6, 0.75, 1.1); }
        shafts(F, h.id, s.age, x, z, r, c, k, 6, 30);
        ga = 0.26;
        break;
      }
      case 'fury': {
        // red banners of light standing over the muster ground, snapping in an unfelt wind
        for (let i = 0; i < N_BANNERS; i++) {
          const a = hash1(i * 11 + h.id) * TAU, d = r * (0.25 + 0.7 * hash1(i * 5 + h.id * 3)), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
          const gy = F.sy(px, pz), hh = (14 + 16 * hash1(i * 17 + 2)) * far, ph = s.age * (2 + hash1(i) * 2) + i;
          const fl = 0.6 + 0.4 * Math.sin(ph * 3.1) * Math.sin(ph * 1.7 + 1);
          const sway = Math.sin(ph) * 2.2;
          sprites.beam(C.BEAM, px, gy, pz, px + sway, gy + hh, pz + Math.cos(ph * 0.8) * 2.2, 2.4 * far, 3.4, 0.25, 0.1, 0.75 * k * fl, 1, 2.2);
          sprites.beam(C.BEAM, px, gy, pz, px + sway * 0.6, gy + hh * 0.6, pz, 0.8 * far, 5, 1.6, 0.8, 0.8 * k * fl, 1, 1);
        }
        const n = F.take(s, 'a1', area * 0.7 * lod * k * thG, 8);
        for (let i = 0; i < n; i++) { inDisc(x, z, r); ps.emit(P.EMBER, _px, F.sy(_px, _pz) + rnd(), _pz, rs(1), rr(4, 10), rs(1), far, 1, 1.2, 0.35, 0.3); }
        const pulse = (s.age * 0.7) % 1;
        s.ring.place(x, z, r, F.lift(x, z) + 0.05);
        s.ring.color(2.4, 0.22, 0.09); s.ring.params(0.2 + 0.78 * pulse, 0.055, 0.3, 0); s.ring.alpha(k * (1 - pulse) * 0.8);
        lights.add(x, y + 10 + r * 0.15, z, 1, 0.12, 0.05, (400 + r * r * 0.4) * k * breathe * blessLightScale(F.night), r * 2.2 + 30);
        ga = 0.4;
        break;
      }
      case 'charis': {
        let n = F.take(s, 'a1', area * 0.16 * lod * k * thG, 4);
        for (let i = 0; i < n; i++) { inDisc(x, z, r); ps.emit(P.HAZE, _px, F.sy(_px, _pz) + rr(2, 8), _pz, rs(0.6), rr(0.1, 0.6), rs(0.6), far * clamp(r / 60, 1, 3), 1, 1.0, 0.5, 0.42); }
        n = F.take(s, 'a2', area * 0.6 * lod * k * thL, 8);
        for (let i = 0; i < n; i++) { inDisc(x, z, r); ps.emit(P.PETAL, _px, F.sy(_px, _pz) + rr(4, 14), _pz, rs(1.5), -rr(0.2, 1.2), rs(1.5), far, 1, 1, 0.8, 0.75); }
        n = F.take(s, 'a3', area * 0.2 * lod * k * thG, 4);
        for (let i = 0; i < n; i++) { inDisc(x, z, r); F.glints(_px, F.sy(_px, _pz) + rr(1, 6), _pz, 1, 1, 1, 0.75, 0.55, far * 0.7); }
        shafts(F, h.id, s.age, x, z, r, c, k, 5, 20);
        ga = 0.3;
        break;
      }
      case 'fertile':
      case 'bounty': {
        // a pulse of colour running out over the ground (or the water), again and again
        const pulse = (s.age * 0.45) % 1, e = 1 - (1 - pulse) * (1 - pulse);
        s.ring.place(x, z, r, F.lift(x, z) + (water ? 0.9 : 0.05));
        s.ring.color(c[0] * 2.2, c[1] * 2.2, c[2] * 2.2); s.ring.params(0.04 + 0.93 * e, 0.035, 0.55, 0); s.ring.alpha(k * (1 - pulse) * 0.9);
        const n = F.take(s, 'a1', area * 0.6 * lod * k * thG, 8);
        for (let i = 0; i < n; i++) {
          inDisc(x, z, r);
          if (water) { if (F.wet(_px, _pz)) F.glints(_px, F.sea() + 0.4, _pz, 1, 0.5, 0.6, 0.9, 1.0, far * 0.9); }
          else ps.emit(P.MOTE, _px, F.sy(_px, _pz) + rnd(), _pz, rs(0.3), rr(0.5, 2), rs(0.3), far * 0.7, 1, 0.45, 1.0, 0.3);
        }
        ga = 0.2;
        break;
      }
      default: {
        // heal (and anything unnamed): soft gold-white motes rising through a gentle glow
        let n = F.take(s, 'a1', area * 1.0 * lod * k * thG, 12);
        for (let i = 0; i < n; i++) { inDisc(x, z, r); ps.emit(P.MOTE, _px, F.sy(_px, _pz) + rnd() * 2, _pz, rs(0.4), rr(0.8, 2.6), rs(0.4), far * rr(0.7, 1.1), 1, c[0] * 1.05, c[1] * 1.0, c[2] * 0.9 + 0.15); }
        n = F.take(s, 'a2', area * 0.12 * lod * k * thG, 3);
        for (let i = 0; i < n; i++) { inDisc(x, z, r); F.glints(_px, F.sy(_px, _pz) + rr(1, 7), _pz, 1, 1, 1, 0.92, 0.7, far * 0.8); }
        shafts(F, h.id, s.age, x, z, r, c, k, 7, 26);
        lights.add(x, y + 8 + r * 0.25, z, c[0], c[1], c[2], (300 + r * r * 0.3) * k * breathe * blessLightScale(F.night), r * 2 + 30);
        ga = 0.42;
      }
    }
    s.glow.alpha(blessGlowGain(ga, F.night) * k * breathe);
    // every aura breathes outward now and then, whatever its kind
    if (!s.ring && F.take(s, 'a4', 0.36 * k, 1) > 0) F.ring(x, z, r * 0.1, r, 2.8, c[0], c[1], c[2], 0.3, 0.08);
  },
  end(F, h, s) { F.decals.release(s.glow); if (s.ring) F.decals.release(s.ring); if (s.bow) releaseMesh(s.bow); },
};

// ─────────────────────────────────────────────────────────── miasma ───────────────────────────────────────────────────────────
export const miasma = {
  create(F) { return { a1: 0, a2: 0, stain: F.decals.acquire(STYLE.GLOW, 19) }; },
  update(F, h, s, k) {
    const { ps } = F, x = h.x, z = h.z, r = Math.max(8, fin(h.r, 60));
    const lod = F.lod(x, z), far = F.far(x, z);
    s.stain.place(x, z, r * 1.1, F.lift(x, z));
    s.stain.color(0.2, 0.34, 0.03); s.stain.params(1.1, 0.85, 0.07, 0); s.stain.alpha(0.5 * k);
    // low fog that creeps outward and pools, never rising above a man's head
    let n = F.take(s, 'a1', clamp(r * 0.4, 5, 36) * lod * k * ps.throttle(LIT), 8);
    for (let i = 0; i < n; i++) {
      inDisc(x, z, r * 0.9);
      const dx = _px - x, dz = _pz - z, dl = Math.hypot(dx, dz) || 1;
      ps.emit(P.MIASMA, _px, F.sy(_px, _pz) + rr(0.8, 2.6), _pz, (dx / dl) * rr(0.2, 1.4), rr(-0.05, 0.12), (dz / dl) * rr(0.2, 1.4), far * clamp(r / 60, 0.7, 2));
    }
    n = F.take(s, 'a2', clamp(r * 0.15, 2, 10) * lod * k * ps.throttle(LIT), 3);
    for (let i = 0; i < n; i++) { inDisc(x, z, r); ps.emit(P.FLAKE, _px, F.sy(_px, _pz) + rr(1, 5), _pz, rs(1.5), rs(0.8), rs(1.5), far * 0.8, 1, 0.2, 0.3, 0.1); }
  },
  end(F, h, s) { F.decals.release(s.stain); },
};

// ─────────────────────────────────────────────────────────── curse ───────────────────────────────────────────────────────────
export const curse = {
  create(F) { return { a1: 0, a2: 0, age: 0, veins: F.decals.acquire(STYLE.TENDRILS, 19) }; },
  update(F, h, s, k) {
    const { ps } = F, x = h.x, z = h.z, r = Math.max(8, fin(h.r, 100));
    s.age += F.rdt;
    const reach = Math.min(1.12, 0.12 + s.age * 0.45);
    s.veins.place(x, z, r, F.lift(x, z));
    s.veins.color(0.5, 0.12, 0.75); s.veins.color2(0.05, 0.045, 0.055);
    s.veins.params(reach, 0.5 + 0.3 * Math.sin(s.age * 2.2), Math.round(clamp(r * 0.11, 7, 15)), 0);
    s.veins.alpha(k);
    const lod = F.lod(x, z), far = F.far(x, z), rr2 = r * Math.min(1, reach);
    // grey breath leaving the soil; ash settling
    let n = F.take(s, 'a1', clamp(r * 0.2, 3, 22) * lod * k * ps.throttle(LIT), 5);
    for (let i = 0; i < n; i++) { inDisc(x, z, rr2); ps.emit(P.WISP, _px, F.sy(_px, _pz) + 0.3, _pz, rs(0.5), rr(0.5, 2), rs(0.5), far); }
    n = F.take(s, 'a2', clamp(r * 0.25, 3, 26) * lod * k * ps.throttle(LIT), 5);
    for (let i = 0; i < n; i++) { inDisc(x, z, rr2); ps.emit(P.FLAKE, _px, F.sy(_px, _pz) + rr(3, 10), _pz, rs(0.8), -rr(0.3, 1), rs(0.8), far); }
  },
  end(F, h, s) { F.decals.release(s.veins); },
};

// ─────────────────────────────────────────────────────────── terror ───────────────────────────────────────────────────────────
const N_SHADES = 9;
export const terror = {
  create() {
    const sh = [];
    for (let i = 0; i < N_SHADES; i++) sh.push({ t: rnd() * 1.2, dur: rr(0.5, 1.1), ang: rnd() * TAU, r0: rnd() * 0.5, r1: rr(0.6, 1.1), size: rr(5, 9) });
    return { a1: 0, a2: 0, sh };
  },
  update(F, h, s, k) {
    const { ps, sprites } = F, x = h.x, z = h.z, r = Math.max(8, fin(h.r, 80));
    const far = F.far(x, z), lod = F.lod(x, z);
    // the dark pulse
    if (F.take(s, 'a1', 0.95 * k, 1) > 0) F.ring(x, z, r * 0.06, r, 1.25, 0.1, 0.0, 0.18, 1, 0.055, 2.2);
    // shapes glimpsed at the edge of sight, gone before they can be named
    for (let i = 0; i < N_SHADES; i++) {
      const sh = s.sh[i];
      sh.t += F.rdt;
      if (sh.t > sh.dur) { sh.t = -rnd() * 0.8; sh.dur = rr(0.45, 1.0); sh.ang = rnd() * TAU; sh.r0 = rnd() * 0.45; sh.r1 = sh.r0 + rr(0.3, 0.6); sh.size = rr(5, 9); }
      if (sh.t < 0) continue;
      const u = sh.t / sh.dur, d = r * (sh.r0 + (sh.r1 - sh.r0) * u), px = x + Math.cos(sh.ang) * d, pz = z + Math.sin(sh.ang) * d;
      const a = Math.sin(u * Math.PI);
      sprites.add(C.SHADE, px, F.sy(px, pz) + sh.size * far * 0.55, pz, sh.size * far, 0.01, 0.0, 0.03, 0.8 * a * k, Math.sin(sh.t * 9 + i) * 0.15, 0);
    }
    const n = F.take(s, 'a2', clamp(r * 0.15, 3, 14) * lod * k * ps.throttle(LIT), 4);
    for (let i = 0; i < n; i++) { inDisc(x, z, r * 0.8); ps.emit(P.SHADOW, _px, F.sy(_px, _pz) + rr(1, 4), _pz, rs(3), rr(0, 1.5), rs(3), far * clamp(r / 80, 0.7, 1.6)); }
  },
  end() {},
};

// ─────────────────────────────────────────────────────────── petrify ───────────────────────────────────────────────────────────
export const petrify = {
  create(F, h) {
    const r = Math.max(8, fin(h.r, 45)), young = F.game.state.time.t - fin(h.t0, 0) < 1.5;
    if (young) {
      // the gaze: one cold flash racing outward
      F.ring(h.x, h.z, r * 0.05, r, 0.7, 2.4, 2.5, 2.8, 1, 0.05);
      F.ring(h.x, h.z, r * 0.02, r * 0.85, 1.1, 0.9, 0.95, 1.1, 0.7, 0.12);
      F.flash(0.3, 0xc8d2dc);
      F.flashLight(h.x, F.sy(h.x, h.z) + 10, h.z, 0.75, 0.82, 1, 20000, r * 4, 0.7);
    }
    return { a1: 0, frost: F.decals.acquire(STYLE.GLOW, 19) };
  },
  update(F, h, s, k, p) {
    const { ps } = F, x = h.x, z = h.z, r = Math.max(8, fin(h.r, 45));
    s.frost.place(x, z, r * 1.05, F.lift(x, z));
    s.frost.color(0.5, 0.54, 0.6); s.frost.params(0.7, 0.6, 0.12, 0); s.frost.alpha(0.5 * k * (1 - 0.6 * p));
    const n = F.take(s, 'a1', clamp(r * 0.5, 5, 30) * F.lod(x, z) * k * (1 - 0.7 * p) * ps.throttle(LIT), 6);
    const far = F.far(x, z);
    for (let i = 0; i < n; i++) { inDisc(x, z, r); ps.emit(P.FLAKE, _px, F.sy(_px, _pz) + rr(1, 7), _pz, rs(0.5), -rr(0.2, 1), rs(0.5), far, 1, 1.3, 1.35, 1.45); }
  },
  end(F, h, s) { F.decals.release(s.frost); },
};

// ─────────────────────────────────────────────────────────── aegis ───────────────────────────────────────────────────────────
export const aegis = {
  create(F) {
    const dome = acquireMesh(F, 'dome');
    dome.reset();
    return { a1: 0, age: 0, dome, ring: F.decals.acquire(STYLE.RING, 21) };
  },
  update(F, h, s, k) {
    const x = h.x, z = h.z, r = Math.max(20, fin(h.r, 260));
    s.age += F.rdt;
    const grow = 1 - Math.pow(1 - clamp01(s.age / 1.4), 3);
    const R = r * (0.35 + 0.65 * grow);
    const o = s.dome.object;
    // the rim is sunk a little so the shield meets rolling ground without a gap
    s.cy = F.sy(x, z) - R * 0.12;
    o.position.set(x, s.cy, z); o.scale.setScalar(R * 1.008);
    s.R = R;
    s.dome.u.uHex.value = clamp(r / 8, 9, 34);
    s.dome.u.uColor.value.set(0.62, 0.8, 1.15);
    s.dome.u.uAlpha.value = k * (0.55 + 0.2 * grow);
    s.ring.place(x, z, R * 1.03, F.lift(x, z) + 0.1);
    s.ring.color(1.3, 1.6, 2.2); s.ring.params(0.965, 0.012, 0.06, 0); s.ring.alpha(k * 0.9);
    // slow sparks walking the rim
    const n = F.take(s, 'a1', clamp(r * 0.06, 2, 14) * F.lod(x, z) * k * F.ps.throttle(GLOW), 3);
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, px = x + Math.cos(a) * R, pz = z + Math.sin(a) * R; F.ps.emit(P.MOTE, px, F.sy(px, pz) + rnd() * 3, pz, 0, rr(1, 4), 0, F.far(px, pz), 1, 0.7, 0.9, 1.3); }
  },
  onHit(F, h, s, x, y, z) {
    if (!s.R) return;
    const dx = x - h.x, dy = Math.max(0, y - s.cy), dz = z - h.z;
    s.dome.hit(dx, dy + s.R * 0.15, dz, F.time);
    // the blow is turned: a spray of pale sparks from the skin of the shield
    const l = Math.hypot(dx, dy, dz) || 1, sx = h.x + (dx / l) * s.R, sy = s.cy + Math.max(0.1, dy / l) * s.R, sz = h.z + (dz / l) * s.R;
    F.sparks(sx, sy, sz, 20, 26, F.far(sx, sz) * 1.3, 0.6, 0.85, 1.4);
    F.flashLight(sx, sy, sz, 0.6, 0.8, 1, 30000, 260, 0.5);
  },
  end(F, h, s) { releaseMesh(s.dome); F.decals.release(s.ring); },
};

// ─────────────────────────────────────────────────────────── hunt ───────────────────────────────────────────────────────────
const N_HOUNDS = 8, N_ARROWS = 6;
export const hunt = {
  create(F) {
    const arrows = [];
    for (let i = 0; i < N_ARROWS; i++) arrows.push({ t: -rnd() * 1.5, dur: 0.6, ax: 0, az: 0, bx: 0, bz: 0, acc: 0 });
    return { a1: 0, a2: 0, age: 0, ang: rnd() * TAU, arrows, ring: F.decals.acquire(STYLE.RING, 21), hacc: new Float32Array(N_HOUNDS) };
  },
  update(F, h, s, k) {
    const { ps, sprites } = F, x = h.x, z = h.z, r = Math.max(20, fin(h.r, 180));
    s.age += F.rdt;
    // the pack runs where the sim says; without an angle it simply circles
    const da = fin(h.data && h.data.angle, NaN);
    if (da === da) { let d = da - s.ang; d -= Math.round(d / TAU) * TAU; s.ang += d * Math.min(1, F.rdt * 8); } else s.ang += F.rdt * 0.9;
    const far = F.far(x, z), lod = F.lod(x, z), thG = ps.throttle(GLOW);
    const hl = 6.5 * far;                                     // hound length (m), stretched for the god's-eye view
    for (let i = 0; i < N_HOUNDS; i++) {
      const lag = i * 0.085 + hash1(i * 7) * 0.05, a = s.ang - lag, rad = r * (0.62 + 0.3 * hash1(i * 13 + 1) + 0.04 * Math.sin(s.age * 2 + i));
      const px = x + Math.cos(a) * rad, pz = z + Math.sin(a) * rad;
      const tx = -Math.sin(a), tz = Math.cos(a);
      const gait = s.age * 9 + i * 1.7, bound = Math.abs(Math.sin(gait)) * 1.4 * far;
      const y = F.sy(px, pz) + 1.6 * far + bound;
      const pitch = Math.cos(gait) * 0.12;
      const fl = 0.8 + 0.2 * Math.sin(s.age * 13 + i * 3);
      sprites.beam(C.HOUND, px - tx * hl * 0.5, y - pitch * hl, pz - tz * hl * 0.5, px + tx * hl * 0.5, y + pitch * hl, pz + tz * hl * 0.5, hl * 0.85, 1.5, 1.9, 2.6, 0.9 * k * fl, 0.9);
      sprites.add(C.BLOB, px, y, pz, hl * 1.6, 0.45, 0.6, 1.0, 0.35 * k);
      // moon-silver spoor
      s.hacc[i] += 16 * lod * thG * F.rdt;
      while (s.hacc[i] >= 1) { s.hacc[i] -= 1; ps.emit(P.MOTE, px - tx * hl * 0.4 + rs(1), y + rs(0.8), pz - tz * hl * 0.4 + rs(1), -tx * 2, rr(0, 1), -tz * 2, far * 0.9, 1, 0.6, 0.78, 1.25); }
    }
    // silver arrows loosed across the circle
    for (let i = 0; i < N_ARROWS; i++) {
      const ar = s.arrows[i];
      ar.t += F.rdt;
      if (ar.t > ar.dur) {
        ar.t = -rr(0.2, 1.6); ar.dur = rr(0.45, 0.8);
        const a0 = s.ang + rs(0.5), a1 = rnd() * TAU, d1 = Math.sqrt(rnd()) * r * 0.8;
        ar.ax = x + Math.cos(a0) * r * 0.8; ar.az = z + Math.sin(a0) * r * 0.8; ar.bx = x + Math.cos(a1) * d1; ar.bz = z + Math.sin(a1) * d1;
      }
      if (ar.t < 0) continue;
      const u = ar.t / ar.dur, px = ar.ax + (ar.bx - ar.ax) * u, pz = ar.az + (ar.bz - ar.az) * u;
      const L = Math.hypot(ar.bx - ar.ax, ar.bz - ar.az) || 1, dx = (ar.bx - ar.ax) / L, dz = (ar.bz - ar.az) / L;
      const arc = Math.sin(u * Math.PI) * L * 0.12, slope = Math.cos(u * Math.PI) * 0.38;
      const y = F.sy(px, pz) + 3 + arc, al = 9 * far;
      sprites.beam(C.ARROW, px - dx * al * 0.5, y - slope * al * 0.5, pz - dz * al * 0.5, px + dx * al * 0.5, y + slope * al * 0.5, pz + dz * al * 0.5, 2.2 * far, 2.4, 2.8, 3.4, k, 1);
      sprites.beam(C.STREAK, px - dx * al * 2.6, y - slope * al * 2.6, pz - dz * al * 2.6, px, y, pz, 1.5 * far, 0.8, 1.1, 1.8, 0.7 * k, 1);
      if (u > 0.92 && ar.acc === 0) { ar.acc = 1; F.glints(ar.bx, F.sy(ar.bx, ar.bz) + 1, ar.bz, 4, 1.5, 0.7, 0.85, 1.3, far); } else if (u < 0.5) ar.acc = 0;
    }
    s.ring.place(x, z, r * 1.02, F.lift(x, z) + 0.05);
    s.ring.color(0.9, 1.15, 1.7); s.ring.params(0.965, 0.008, 0.03, 0); s.ring.alpha(0.4 * k);
  },
  end(F, h, s) { F.decals.release(s.ring); },
};

// ─────────────────────────────────────────────────────────── gate ───────────────────────────────────────────────────────────
export const gate = {
  create(F, h) {
    const young = F.game.state.time.t - fin(h.t0, 0) < 2;
    return { a1: 0, a2: 0, a3: 0, age: young ? 0 : 5, ph: rnd() * 10, mesh: acquireMesh(F, 'gate'), glow: F.decals.acquire(STYLE.GLOW, 21), dusted: !young };
  },
  update(F, h, s, k) {
    const { ps, lights } = F, x = h.x, z = h.z, r = Math.max(20, fin(h.r, 110)), y = F.sy(x, z);
    s.age += F.rdt;
    const tall = clamp(r * 0.34, 22, 46), S = tall / 2.3;
    const rise = 1 - Math.pow(1 - clamp01(s.age / 1.6), 3);
    // the doorway looks toward the city it has come for
    const cc = (F.game.state.civ && F.game.state.civ.center) || { x: 0, z: 0 };
    let fx = cc.x - x, fz = cc.z - z;
    if (Math.hypot(fx, fz) < 1) { fx = 0; fz = 1; }
    const yaw = Math.atan2(fx, fz);
    const o = s.mesh.object;
    o.position.set(x, y - tall * (1 - rise) - 0.5, z); o.rotation.set(0, yaw, 0); o.scale.setScalar(S);
    s.mesh.u.uAlpha.value = k * rise;
    if (!s.dusted) { s.dusted = true; F.dustRise(x, y, z, S * 1.1, tall, 1.8); F.shake(0.3, 1.2, x, z, 900); }
    s.glow.place(x, z, r * 0.7, F.lift(x, z) + 0.05);
    s.glow.color(0.6, 0.15, 1.5); s.glow.params(1.6, 0.5, 0.06, 0); s.glow.alpha(0.6 * k * rise);
    const lod = F.lod(x, z), far = F.far(x, z), thG = ps.throttle(GLOW);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);     // the gate's local +X in the world
    // violet fire licking up the jambs and along the lintel
    let n = F.take(s, 'a1', 46 * lod * k * rise * thG, 8);
    for (let i = 0; i < n; i++) {
      const side = rnd() < 0.5 ? -1 : 1, top = rnd() < 0.3;
      const lx = top ? rs(0.8) * S : side * 0.62 * S, ly = top ? 2.25 * S : rnd() * 2.1 * S;
      ps.emit(P.VIOLET_FLAME, x + rx * lx + rs(0.4), y + ly, z + rz * lx + rs(0.4), 0, rr(1, 3), 0, S * 0.3 * Math.max(1, far * 0.7));
    }
    // souls: a host pours out of the door — or the living are drawn in
    const harvest = !!(h.data && h.data.shape === 'harvest');
    n = F.take(s, 'a2', 9 * lod * k * rise * thG, 4);
    for (let i = 0; i < n; i++) {
      if (harvest) {
        const a = rnd() * TAU, d = r * rr(0.5, 1), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, py = F.sy(px, pz) + rr(2, 8), T = rr(2.6, 3.6);
        ps.emit(P.SOUL, px, py, pz, (x - px) / T, (y + tall * 0.5 - py) / T + 1, (z - pz) / T, far * 1.1, 1, 1.1, 0.8, 1.4);
      } else {
        const a = yaw + rs(1.1), v = rr(5, 11);
        ps.emit(P.SOUL, x + rx * rs(0.35) * S, y + rr(0.3, 1.6) * S, z + rz * rs(0.35) * S, Math.sin(a) * v, rr(0.5, 3), Math.cos(a) * v, far * 1.1, 1, 0.8, 0.85, 1.5);
      }
    }
    n = F.take(s, 'a3', 4 * lod * k * ps.throttle(LIT), 2);
    for (let i = 0; i < n; i++) ps.emit(P.SHADOW, x + rs(S), y + rnd() * 2, z + rs(S), rs(2), rr(0, 1), rs(2), far);
    const fl = 0.8 + 0.2 * Math.sin(F.time * 7 + s.ph);
    lights.add(x + Math.sin(yaw) * 6, y + tall * 0.5, z + Math.cos(yaw) * 6, 0.55, 0.2, 1, 9000 * k * rise * fl, r * 1.6 + 60);
  },
  end(F, h, s) { releaseMesh(s.mesh); F.decals.release(s.glow); F.dustBurst(h.x, F.sy(h.x, h.z), h.z, 10, 14, 2); },
};

// ─────────────────────────────────────────────────────────── judgement ───────────────────────────────────────────────────────────
export const judgement = {
  create(F) { return { a1: 0, a2: 0, a3: 0, lastReal: -100, born: F.time, ring: F.decals.acquire(STYLE.RING, 21) }; },
  update(F, h, s, k) {
    const { ps, lights } = F, x = h.x, z = h.z, r = Math.max(30, fin(h.r, 220)), y = F.sy(x, z);
    const far = F.far(x, z), lod = F.lod(x, z);
    s.ring.place(x, z, r * 1.03, F.lift(x, z) + 0.05);
    s.ring.color(1.5, 1.3, 2.6); s.ring.params(0.965, 0.012, 0.1, 0); s.ring.alpha(k * (0.6 + 0.4 * Math.sin(F.time * 17)));
    // the sim throws the real bolts (each arrives as a 'lightning' event). If none have come lately, the storm
    // must still be seen: throw harmless ones of our own.
    if (F.time - s.lastReal > 0.7 && F.time - s.born > 0.25) {
      const dur = fin(h.dur, 8);
      const n = F.take(s, 'a1', clamp(100 / Math.max(2, dur), 5, 16) * k, 2);
      for (let i = 0; i < n; i++) {
        inDisc(x, z, r);
        const gy = F.sy(_px, _pz);
        F.bolts.strike(_px + rs(90), gy + rr(520, 680), _pz + rs(90), _px, gy, _pz, { style: 1, cosmetic: true });
      }
    }
    // a lid of black cloud boiling over the place, lit from within
    let n = F.take(s, 'a2', 9 * lod * k * ps.throttle(LIT), 3);
    for (let i = 0; i < n; i++) { inDisc(x, z, r * 1.1); ps.emit(P.SMOKE_DARK, _px, y + rr(430, 520), _pz, rs(6), rs(1.5), rs(6), far * rr(7, 12), 0.9, 0.12, 0.2, 0.5); }
    if (!F.reduce && F.take(s, 'a3', 5 * k, 1) > 0) { inDisc(x, z, r * 0.8); F.flashLight(_px, y + 380, _pz, 0.7, 0.7, 1, 6e5, 900, 0.22); }
    lights.add(x, y + 60, z, 0.6, 0.55, 1, 8000 * k, r * 3);
  },
  onLightning(F, h, s) { s.lastReal = F.time; },
  end(F, h, s) { F.decals.release(s.ring); },
};

// ─────────────────────────────────────────────────────────── worldend ───────────────────────────────────────────────────────────
const N_TEARS = 7;
export const worldend = {
  create() {
    const tears = [];
    for (let i = 0; i < N_TEARS; i++) tears.push({ t: -rnd() * 3, dur: 1.5, x: 0, z: 0, w: 20, ph: rnd() * 10, acc: 0 });
    return { a1: 0, a2: 0, a3: 0, a4: 0, a5: 0, stones: makeStones(22), tears };
  },
  update(F, h, s, k) {
    const { ps, sprites, lights } = F;
    const phase = clamp01(fin(h.data && h.data.phase, 0.5)), I = (0.3 + 0.7 * phase) * k;
    // it happens everywhere; show it wherever the god is looking
    const cx = F.focusX, cz = F.focusZ, R = 900;
    // falling fire
    let n = F.take(s, 'a1', (1.5 + 6 * phase) * k, 2);
    for (let i = 0; i < n; i++) { inDisc(cx, cz, R); dropStone(F, s.stones, _px, _pz, rr(1, 2.4), rr(1.3, 2)); }
    updateStones(F, s.stones, 1);
    // bolts the colour of blood
    n = F.take(s, 'a2', (0.5 + 2.2 * phase) * k, 1);
    for (let i = 0; i < n; i++) {
      inDisc(cx, cz, R);
      const gy = F.sy(_px, _pz);
      F.bolts.strike(_px + rs(160), gy + rr(700, 950), _pz + rs(160), _px, gy, _pz, { style: 2, big: rnd() < 0.25 * phase, cosmetic: true });
    }
    // the tearing light: seams of the sky splitting open from the ground to the vault
    for (let i = 0; i < N_TEARS; i++) {
      const t = s.tears[i];
      t.t += F.rdt;
      if (t.t > t.dur) { t.t = -rr(0.3, 4) / (0.3 + phase); t.dur = rr(1.2, 2.6); inDisc(cx, cz, R); t.x = _px; t.z = _pz; t.w = rr(14, 34); }
      if (t.t < 0 || t.x === 0) continue;
      const u = t.t / t.dur, env = Math.min(1, u * 8) * (1 - u) * I;
      const fl = F.reduce ? 0.8 : 0.6 + 0.4 * Math.sin(F.time * 23 + t.ph) * Math.sin(F.time * 37 + i);
      const gy = F.sy(t.x, t.z), lean = Math.sin(t.ph) * 160, far = F.far(t.x, t.z);
      sprites.beam(C.BEAM, t.x, gy, t.z, t.x + lean, gy + 1700, t.z + Math.cos(t.ph) * 160, t.w * 3.5 * far, 3.2, 0.25, 0.1, 0.55 * env, 1, 0.5);
      sprites.beam(C.BEAM, t.x, gy, t.z, t.x + lean, gy + 1700, t.z + Math.cos(t.ph) * 160, t.w * 0.9 * far, 7, 4.5, 3.4, 0.95 * env * fl, 1, 0.4);
      sprites.add(C.BLOB, t.x, gy + 4, t.z, t.w * 6 * far, 3.5, 0.5, 0.2, 0.8 * env);
      lights.add(t.x, gy + 40, t.z, 1, 0.25, 0.12, 1.2e5 * env, 600);
      if (F.take(t, 'acc', 30 * env * ps.throttle(GLOW), 4) > 0) ps.burst(P.SPARK, 4, t.x, gy + 1, t.z, 0, 1, 0, 0.9, 14, 50, far * 2, t.w * 0.5, 1, 0.5, 0.4);
    }
    // the land itself coming apart in dust
    n = F.take(s, 'a3', (3 + 8 * phase) * k * ps.throttle(LIT), 3);
    for (let i = 0; i < n; i++) { inDisc(cx, cz, R * 0.8); if (!F.wet(_px, _pz)) ps.emit(P.DUST_BIG, _px, F.gy(_px, _pz) + 2, _pz, rs(4), rr(3, 9), rs(4), rr(1, 1.8), 0.7); }
    if (F.take(s, 'a4', 1.6 * k, 1) > 0) F.shake(0.14 + 0.3 * phase, 0.8, cx, cz, 3000);
  },
  end() {},
};

// ─────────────────────────────────────────────────────────── unknown kinds ───────────────────────────────────────────────────────────
export const generic = {
  create(F) { return { a1: 0, age: 0, ring: F.decals.acquire(STYLE.RING, 21), glow: F.decals.acquire(STYLE.GLOW, 21) }; },
  update(F, h, s, k) {
    const x = h.x, z = h.z, r = Math.max(5, fin(h.r, 40));
    s.age += F.rdt;
    const br = 0.75 + 0.25 * Math.sin(s.age * 2.4);
    s.ring.place(x, z, r * 1.04, F.lift(x, z) + 0.05);
    s.ring.color(2.2, 1.9, 1.2); s.ring.params(0.96, 0.018, 0.14, 0); s.ring.alpha(k * br);
    s.glow.place(x, z, r, F.lift(x, z));
    s.glow.color(1.0, 0.85, 0.5); s.glow.params(1.5, 0.3, 0.05, 0); s.glow.alpha(0.22 * k * br);
    const n = F.take(s, 'a1', clamp(r * 0.25, 3, 20) * F.lod(x, z) * k * F.ps.throttle(GLOW), 4);
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; F.ps.emit(P.MOTE, px, F.sy(px, pz) + rnd(), pz, 0, rr(0.8, 2.5), 0, F.far(px, pz), 1, 1, 0.9, 0.6); }
  },
  end(F, h, s) { F.decals.release(s.ring); F.decals.release(s.glow); },
};
