// FX · the shared context `F` handed to every effect: the render primitives (particles, sprites, lights, decals,
// bolts), per-frame facts (camera, wind, scene light, quality) and a library of small reusable bursts and timed
// "transients" (expanding rings, cooling scorch marks, pillars of light, lingering smoke …).
import * as THREE from 'three';
import { heightAt } from '../../sim/world.js';
import { createAtlas, C } from './atlas.js';
import { createParticles, LIT, GLOW } from './particles.js';
import { createSprites } from './sprites.js';
import { createLights } from './lights.js';
import { createDecals, STYLE } from './decals.js';
import { createLightning } from './lightning.js';
import { P } from './presets.js';
import { rnd, rr, rs, clamp, clamp01, fin, TAU, createFog, sparkleKeep } from './common.js';

// transient kinds
const T_RING = 1, T_GLOW = 2, T_SCORCH = 3, T_LIGHT = 4, T_PILLAR = 5, T_SMOKE = 6, T_MUSHROOM = 7, T_SOULS = 8, T_SWIRL = 9,
  T_FOUNTAIN = 10, T_SWEEP = 11, T_ORDER = 12, T_MOTES = 13, T_NOVA = 14, T_DUSTRISE = 15, T_RAY = 16;
const MAX_TRANSIENTS = 160;
const MAX_SCORCH = 8;            // scorch marks alive at once (each fades over its own duration)
const LIGHTS_BY_QUALITY = { low: 2, medium: 4, high: 6, ultra: 8 };

/** Overlay decals (no depth test) only while the view looks down on the land: from the follow camera or a low
 *  divine pitch, a big disc's far side would paint over the hills and walls in front of it. */
let rigRef = null;
function lookingDown() { const r = rigRef; return !r || (r.mode !== 'follow' && !(r.pitch < 0.55)); }

export function createContext(game) {
  const engine = game.engine;
  const root = new THREE.Group();
  root.name = 'fx';
  ((engine.groups && engine.groups.fx) || engine.scene).add(root);
  const atlas = createAtlas();
  const quality = clamp(fin(engine.quality && engine.quality.particles, 1), 0.25, 2.5);
  const fog = createFog(engine);
  const ps = createParticles(atlas, quality, fog);
  root.add(ps.group);
  const uLight = ps.shared.uLight;
  const sprites = createSprites(atlas, 900, uLight, fog);
  root.add(sprites.mesh);
  const lights = createLights(root, LIGHTS_BY_QUALITY[engine.quality && engine.quality.name] || 4);
  const decals = createDecals(game, root, { uTime: ps.shared.uTime, uLight }, fog);
  const size = new THREE.Vector2();

  const F = {
    game, engine, root, atlas, ps, sprites, lights, decals, fog, bolts: null,
    /** real seconds since the fx module started · this frame's real dt · this frame's simulated dt */
    time: 0, rdt: 0.016, simDt: 0,
    cam: new THREE.Vector3(0, 800, 800), focusX: 0, focusZ: 0,
    windX: 0, windZ: 0,
    /** scene light estimate (linear rgb) used to tint lit particles; night 0..1 */
    light: uLight.value, night: 0,
    sunX: 0.4, sunY: 0.8, sunZ: 0.3,
    quality, reduce: false,
    /** number of running timed effects (debug) */
    get transients() { let n = 0; for (const t of trans) if (t.on) n++; return n; },

    // ── world queries ──
    world() { return game.state.world; },
    gy(x, z) { return heightAt(game.state.world, x, z); },
    sy(x, z) { const w = game.state.world, h = heightAt(w, x, z); return h > w.seaLevel ? h : w.seaLevel; },
    sea() { return game.state.world.seaLevel; },
    wet(x, z) { const w = game.state.world; return heightAt(w, x, z) <= w.seaLevel; },
    dist(x, y, z) { return Math.hypot(x - F.cam.x, y - F.cam.y, z - F.cam.z); },
    /** emission-rate multiplier for something at (x,z): thins with distance and when the particle budget is tight */
    lod(x, z) {
      const d = Math.hypot(x - F.cam.x, z - F.cam.z, F.cam.y * 0.8);
      return d > 5200 ? 0 : clamp(650 / d, 0.2, 1);
    },
    /** particle size boost so distant effects stay readable from the god's seat */
    far(x, z) {
      const d = Math.hypot(x - F.cam.x, z - F.cam.z, F.cam.y * 0.8);
      return Math.pow(clamp(d / 170, 1, 7), 0.6);
    },
    /** decal lift (m) that hides z-fighting at a distance */
    lift(x, z) { return 0.25 + Math.hypot(x - F.cam.x, z - F.cam.z, F.cam.y) * 0.0016; },
    /** integer number of things to emit this frame for a continuous `rate` (per second); o[k] carries the remainder */
    take(o, k, rate, cap = 40) {
      const a = (o[k] || 0) + rate * F.rdt;
      const n = a | 0;
      o[k] = a - n;
      return n > cap ? cap : n;
    },
    flash(intensity, color) { if (engine.flash) { try { engine.flash(F.reduce ? intensity * 0.35 : intensity, color); } catch (e) { /* engine not ready */ } } },
    /** camera shake that fades with distance from the event; reach = distance (m) at which it is no longer felt */
    shake(amount, seconds, x, z, reach = 1500) {
      const rig = engine.cameraRig;
      if (!rig || !rig.shake) return;
      const d = Math.min(Math.hypot(x - F.focusX, z - F.focusZ), Math.hypot(x - F.cam.x, z - F.cam.z));
      const a = amount * clamp01(1 - d / reach);
      if (a > 0.004) { try { rig.shake(a, seconds); } catch (e) { /* ignore */ } }
    },
    /** Where bolts leave the god: the avatar's hand, else a point high above the target, toward the sacred peak. */
    hand(tx, ty, tz, out) {
      const av = game.godAvatar;
      let h = null;
      if (av && av.handPosition) { try { h = av.handPosition(); } catch (e) { h = null; } }
      if (h && h.x === h.x && h.y === h.y && h.z === h.z && (h.x !== 0 || h.y !== 0 || h.z !== 0)) { out.x = h.x; out.y = h.y; out.z = h.z; return out; }
      const pk = game.state.world.peak || { x: 0, z: 0 };
      let dx = pk.x - tx, dz = pk.z - tz;
      const dl = Math.hypot(dx, dz) || 1;
      dx /= dl; dz /= dl;
      const reach = Math.min(260, dl * 0.5);
      out.x = tx + dx * reach; out.y = ty + 520; out.z = tz + dz * reach;
      return out;
    },

    // ── instant bursts ──
    sparks(x, y, z, n, speed, scale = 1, tr = 1, tg = 1, tb = 1) { ps.burst(P.SPARK, n, x, y, z, 0, 1, 0, 1.25, speed * 0.35, speed, scale, 0.5, tr, tg, tb); },
    embers(x, y, z, n, spread, scale = 1) { for (let i = 0; i < n; i++) ps.emit(P.EMBER, x + rs(spread), y + rnd() * 2, z + rs(spread), rs(2), rr(2, 7), rs(2), scale); },
    /** a low rolling ring of dust thrown outward from (x,z) plus a few puffs lofted from the middle */
    dustBurst(x, y, z, r, n, scale = 1, tr = 1, tg = 1, tb = 1) {
      for (let i = 0; i < n; i++) {
        const a = rnd() * TAU, d = r * rr(0.15, 0.6), v = r * rr(0.5, 1.4);
        ps.emit(P.DUST, x + Math.cos(a) * d, y + rr(0.3, 1.5), z + Math.sin(a) * d, Math.cos(a) * v, rr(0.5, 3) * scale, Math.sin(a) * v, scale, 1, tr, tg, tb);
      }
    },
    smokePuff(x, y, z, n, spread, scale = 1, dark = false) {
      const p = dark ? P.SMOKE_DARK : P.SMOKE;
      for (let i = 0; i < n; i++) ps.emit(p, x + rs(spread), y + rnd() * spread * 0.5, z + rs(spread), rs(1.5), rr(1.5, 5), rs(1.5), scale);
    },
    debris(x, y, z, n, speed, scale = 1, hot = false) { ps.burst(hot ? P.CHUNK_HOT : P.CHUNK, n, x, y + 0.5, z, 0, 1, 0, 1.0, speed * 0.4, speed, scale, 1.5); },
    splash(x, y, z, r, n, scale = 1) {
      ps.burst(P.DROPLET, n, x, y + 0.3, z, 0, 1, 0, 0.9, 6 + r * 0.3, 12 + r * 0.9, scale, r * 0.6);
      // a wide splash throws more puffs over a wider area, not ever bigger ones (they merged into a flat sheet)
      for (let i = 0; i < n * 0.4; i++) ps.emit(P.SPRAY, x + rs(r * 0.6), y + rnd() * 2, z + rs(r * 0.6), rs(3), rr(3, 9), rs(3), scale * Math.min(1.6, 1 + r * 0.04));
    },
    motes(x, y, z, n, spread, r, g, b, scale = 1, up = 1.2) { for (let i = 0; i < n; i++) ps.emit(P.MOTE, x + rs(spread), y + rnd() * spread * 0.3, z + rs(spread), rs(0.6), rr(0.4, 1.6) * up, rs(0.6), scale, 1, r, g, b); },
    glints(x, y, z, n, spread, r, g, b, scale = 1) {
      for (let i = 0; i < n; i++) {
        const px = x + rs(spread), py = y + rnd() * spread * 0.6, pz = z + rs(spread), keep = sparkleKeep(F.dist(px, py, pz));
        if (keep < 1 && rnd() > keep) continue;
        ps.emit(P.GLINT, px, py, pz, rs(1), rr(0, 2), rs(1), scale, 0.5 + 0.5 * keep, r, g, b);
      }
    },

    // ── timed effects ──
    /** expanding ground ring; cover > 0 makes it a dark, occluding pulse instead of light */
    ring(x, z, r0, r1, dur, r, g, b, alpha = 1, width = 0.05, cover = 0) { const t = spawn(T_RING, x, 0, z, dur); if (!t) return; t.a = r0; t.b = r1; t.c = alpha; t.d = width; t.e = cover; t.cr = r; t.cg = g; t.cb = b; t.decal = decals.acquire(STYLE.RING); },
    /** soft ground glow that blooms then fades */
    glow(x, z, radius, dur, r, g, b, alpha = 1, falloff = 2) { const t = spawn(T_GLOW, x, 0, z, dur); if (!t) return; t.a = radius; t.c = alpha; t.d = falloff; t.cr = r; t.cg = g; t.cb = b; t.decal = decals.acquire(STYLE.GLOW); },
    /** a scorch mark that glows, cools and leaves soot for a while */
    scorch(x, z, radius, dur, heat = 1) {
      // at most MAX_SCORCH marks lie on the land at once: a new one takes the place of the oldest
      let n = 0, old = null;
      for (let i = 0; i < MAX_TRANSIENTS; i++) { const o = trans[i]; if (o.on && o.type === T_SCORCH) { n++; if (!old || o.t / o.dur > old.t / old.dur) old = o; } }
      if (n >= MAX_SCORCH && old) kill(old);
      const t = spawn(T_SCORCH, x, 0, z, dur); if (!t) return; t.a = radius; t.c = heat; t.decal = decals.acquire(STYLE.EMBER, 19);
    },
    /** a point light that decays to nothing */
    flashLight(x, y, z, r, g, b, intensity, range, dur) {
      // reduce-flashing: a softer glow that swells and dies over at least half a second instead of a hard strobe
      if (F.reduce) { intensity *= 0.35; dur = Math.max(dur, 0.5); }
      const t = spawn(T_LIGHT, x, y, z, dur); if (!t) return; t.a = intensity; t.b = range; t.cr = r; t.cg = g; t.cb = b;
    },
    /** a column of light with a flare at its foot */
    pillar(x, y, z, height, width, dur, r, g, b, alpha = 1) { const t = spawn(T_PILLAR, x, y, z, dur); if (!t) return; t.a = height; t.b = width; t.c = alpha; t.cr = r; t.cg = g; t.cb = b; },
    /** lingering smoke column (dark = oily black) */
    smoke(x, y, z, dur, rate, scale = 1, dark = false) { const t = spawn(T_SMOKE, x, y, z, dur); if (!t) return; t.a = rate; t.b = scale; t.c = dark ? 1 : 0; },
    /** rising, mushrooming dust/ash cloud after a great impact */
    mushroom(x, y, z, radius, dur = 5) { const t = spawn(T_MUSHROOM, x, y, z, dur); if (!t) return; t.a = radius; },
    /** souls: dir = −1 descending into (x,z) from the sky, +1 rising out of it */
    souls(x, y, z, radius, dur, dir, r = 0.9, g = 1.0, b = 1.4) { const t = spawn(T_SOULS, x, y, z, dur); if (!t) return; t.a = radius; t.b = dir; t.cr = r; t.cg = g; t.cb = b; },
    /** upward spiral of motes (metamorphosis, banishment, summoning) */
    swirl(x, y, z, radius, height, dur, r, g, b) { const t = spawn(T_SWIRL, x, y, z, dur); if (!t) return; t.a = radius; t.b = height; t.cr = r; t.cg = g; t.cb = b; },
    /** a fountain of sparks */
    fountain(x, y, z, dur, rate, speed, r = 1, g = 1, b = 1) { const t = spawn(T_FOUNTAIN, x, y, z, dur); if (!t) return; t.a = rate; t.b = speed; t.cr = r; t.cg = g; t.cb = b; },
    /** a band of light that travels across a disc of ground */
    sweep(x, z, radius, dur, heading, r, g, b, alpha = 1) { const t = spawn(T_SWEEP, x, 0, z, dur); if (!t) return; t.a = radius; t.b = heading; t.c = alpha; t.cr = r; t.cg = g; t.cb = b; t.decal = decals.acquire(STYLE.SWEEP, 29); t.decal.overlay(true); },
    /** creature order marker: kind 0 move · 1 attack */
    order(x, z, kind) { const t = spawn(T_ORDER, x, 0, z, 1.1); if (!t) return; t.a = kind; t.decal = decals.acquire(STYLE.ORDER, 22); },
    /** motes welling up over a disc for a while */
    wellUp(x, y, z, radius, dur, rate, r, g, b, scale = 1) { const t = spawn(T_MOTES, x, y, z, dur); if (!t) return; t.a = radius; t.b = rate; t.c = scale; t.cr = r; t.cg = g; t.cb = b; },
    /** the level-up nova: ring racing over the land, a crown of falling stars */
    nova(x, y, z, radius, dur, r, g, b) { const t = spawn(T_NOVA, x, y, z, dur); if (!t) return; t.a = radius; t.cr = r; t.cg = g; t.cb = b; t.decal = decals.acquire(STYLE.RING, 29); t.decal.overlay(radius > 400); },
    /** a brief ray of light from A to B (the god's hand reaching down) */
    ray(ax, ay, az, bx, by, bz, dur, r, g, b, width = 3) { const t = spawn(T_RAY, bx, by, bz, dur); if (!t) return; t.a = ax; t.b = ay; t.c = az; t.d = width; t.cr = r; t.cg = g; t.cb = b; },
    /** dust climbing the sides of something rising out of the ground */
    dustRise(x, y, z, radius, height, dur) { const t = spawn(T_DUSTRISE, x, y, z, dur); if (!t) return; t.a = radius; t.b = height; },

    /** per-frame setup */
    begin(rdt, simDt) {
      F.rdt = rdt; F.simDt = simDt; F.time += rdt;
      const cam = engine.camera;
      if (cam) { cam.updateMatrixWorld(); F.cam.setFromMatrixPosition(cam.matrixWorld); }
      const rig = engine.cameraRig; rigRef = rig || null;
      if (rig && rig.focus && rig.focus.x === rig.focus.x) { F.focusX = rig.focus.x; F.focusZ = rig.focus.z; } else { F.focusX = F.cam.x; F.focusZ = F.cam.z; }
      const env = engine.env || {}, wth = game.state.weather || {};
      // wind: prefer the renderer's (already smoothed) wind, else the simulation's heading-style direction
      const ws = fin(env.windSpeed, fin(wth.wind, 3));
      if (env.windDir && env.windDir.x === env.windDir.x) { F.windX = env.windDir.x * ws; F.windZ = env.windDir.y * ws; }
      else { const wd = fin(wth.windDir, 0.6); F.windX = Math.sin(wd) * ws; F.windZ = Math.cos(wd) * ws; }
      ps.shared.uWind.value.set(F.windX, 0, F.windZ);
      // scene light for lit particles: sun (or moon) + sky
      const night = clamp01(fin(env.night, 0));
      F.night = night;
      const sc = env.sunColor, am = env.ambient;
      const si = clamp(fin(env.sunIntensity, 2.5), 0, 6) * 0.3;
      const dark = 1 - clamp01(fin(wth.darkness, 0)) * 0.7;
      let lr = 0.03 + (sc ? sc.r : 1) * si + (am ? am.r : 0.5) * 0.5, lg = 0.035 + (sc ? sc.g : 1) * si + (am ? am.g : 0.5) * 0.5, lb = 0.05 + (sc ? sc.b : 1) * si + (am ? am.b : 0.5) * 0.5;
      const mx = Math.max(lr, lg, lb, 1e-3), cap = 1.25 / Math.max(mx, 1.25);
      uLight.value.set(clamp(lr * cap * dark, 0.02, 1.25), clamp(lg * cap * dark, 0.022, 1.25), clamp(lb * cap * dark, 0.03, 1.25));
      if (env.sunDir && env.sunDir.y === env.sunDir.y) { F.sunX = env.sunDir.x; F.sunY = env.sunDir.y; F.sunZ = env.sunDir.z; }
      ps.shared.uSun.value.set(F.sunX, F.sunY, F.sunZ);
      // by day the eye is stopped down: firelight that floods a night scene barely shows under the sun
      lights.gain = 0.45 + 0.55 * night;
      F.reduce = !!(game.settings && game.settings.get && game.settings.get('reduceFlashing'));
      ps.begin(F.time); sprites.begin(); lights.begin();
    },
    /** per-frame upload */
    end() {
      ps.flush(F.rdt); sprites.flush(); lights.flush(F.cam);
    },
    /** drawing-buffer height in px */
    viewHeight() { engine.renderer.getDrawingBufferSize(size); return size.y; },
    updateTransients,
    clearTransients() { for (const t of trans) if (t.on) kill(t); },
    dispose() {
      F.clearTransients();
      if (F.bolts) F.bolts.dispose();
      ps.dispose(); sprites.dispose(); lights.dispose(); decals.dispose(); atlas.dispose();
      root.removeFromParent();
    },
  };

  // ── transient pool ──
  const trans = [];
  for (let i = 0; i < MAX_TRANSIENTS; i++) trans.push({ on: false, type: 0, t: 0, dur: 1, x: 0, y: 0, z: 0, a: 0, b: 0, c: 0, d: 0, e: 0, cr: 1, cg: 1, cb: 1, decal: null, acc: 0, acc2: 0, seed: 0 });
  function spawn(type, x, y, z, dur) {
    if (!(x === x && z === z) || !(dur > 0)) return null;
    for (let i = 0; i < MAX_TRANSIENTS; i++) {
      const t = trans[i];
      if (!t.on) { t.on = true; t.type = type; t.t = 0; t.dur = dur; t.x = x; t.y = y; t.z = z; t.a = t.b = t.c = t.d = t.e = 0; t.acc = t.acc2 = 0; t.decal = null; t.seed = rnd(); return t; }
    }
    return null;
  }
  function kill(t) { if (t.decal) { decals.release(t.decal); t.decal = null; } t.on = false; }

  function updateTransients() {
    const dt = F.rdt;
    for (let i = 0; i < MAX_TRANSIENTS; i++) {
      const t = trans[i];
      if (!t.on) continue;
      t.t += dt;
      const u = t.t / t.dur;
      if (u >= 1) { kill(t); continue; }
      const d = t.decal;
      switch (t.type) {
        case T_RING: {
          const e = 1 - (1 - u) * (1 - u);
          const R = t.b * 1.08;
          d.place(t.x, t.z, R, F.lift(t.x, t.z));
          d.color(t.cr, t.cg, t.cb);
          d.params(clamp01((t.a + (t.b - t.a) * e) / R), t.d, 0.35, t.e);
          d.alpha(t.c * (1 - u) * Math.min(1, u * 12));
          break;
        }
        case T_GLOW: {
          d.place(t.x, t.z, t.a, F.lift(t.x, t.z));
          d.color(t.cr, t.cg, t.cb);
          d.params(t.d, 0.25, 0.06, 0);
          d.alpha(t.c * Math.min(1, u * 8) * (1 - u) * (1 - u));
          break;
        }
        case T_SCORCH: {
          d.place(t.x, t.z, t.a, F.lift(t.x, t.z));
          // the embers die in the first seconds; the soot then fades slowly over the rest of the mark's life
          const heat = t.c * Math.pow(Math.max(0, 1 - t.t / Math.min(t.dur, 8)), 2.2);
          d.color(1.7, 0.36, 0.04); d.color2(1.4, 0.8, 0.22);
          d.params(heat, 0.85, 2, 0);
          d.alpha(Math.min(1, (1 - u) * (t.dur > 12 ? 1.6 : 4)));
          if (heat > 0.08) lights.add(t.x, F.sy(t.x, t.z) + 2 + t.a * 0.3, t.z, 1, 0.42, 0.1, heat * t.a * t.a * 2.5, t.a * 5 + 12);
          break;
        }
        case T_LIGHT: {
          const k = (1 - u) * (1 - u);
          lights.add(t.x, t.y, t.z, t.cr, t.cg, t.cb, t.a * k, t.b);
          break;
        }
        case T_PILLAR: {
          const env = Math.min(1, u * 7) * (1 - u) * (1 - u) * t.c;
          const w = t.b * (0.7 + 0.5 * u), h = t.a * (0.4 + 0.6 * Math.min(1, u * 5));
          sprites.beam(C.BEAM, t.x, t.y, t.z, t.x, t.y + h, t.z, w * 2.2, t.cr, t.cg, t.cb, 0.55 * env, 1, 0.5);
          sprites.beam(C.BEAM, t.x, t.y, t.z, t.x, t.y + h * 0.8, t.z, w * 0.6, t.cr * 2 + 1, t.cg * 2 + 1, t.cb * 2 + 1, 0.9 * env, 1, 0.6);
          sprites.add(C.FLARE, t.x, t.y + t.b * 0.5, t.z, t.b * 3.2 * (0.6 + u), t.cr * 2, t.cg * 2, t.cb * 2, env, t.seed * 6 + F.time * 0.5);
          sprites.add(C.BLOB, t.x, t.y + t.b * 0.5, t.z, t.b * 4, t.cr, t.cg, t.cb, 0.4 * env);
          lights.add(t.x, t.y + t.b * 2, t.z, t.cr, t.cg, t.cb, env * t.b * t.b * 70, t.b * 14 + 30);
          break;
        }
        case T_SMOKE: {
          const n = F.take(t, 'acc', t.a * (1 - u) * F.lod(t.x, t.z) * ps.throttle(LIT), 6);
          const p = t.c ? P.SMOKE_DARK : P.SMOKE;
          for (let k = 0; k < n; k++) ps.emit(p, t.x + rs(t.b), t.y + rnd() * t.b, t.z + rs(t.b), rs(0.8), rr(1.5, 4) * Math.sqrt(t.b), rs(0.8), t.b);
          break;
        }
        case T_MUSHROOM: {
          // stem: fast dark column; cap: a slow-swelling torus of dust riding on it
          const R = t.a, lod = F.lod(t.x, t.z) * ps.throttle(LIT), sc = R * 0.045 * F.far(t.x, t.z);
          const stemTop = R * 2.4 * Math.min(1, u * 2.2);
          let n = F.take(t, 'acc', 18 * (1 - u * 0.7) * lod, 10);
          for (let k = 0; k < n; k++) ps.emit(P.DUST_BIG, t.x + rs(R * 0.22), t.y + rnd() * stemTop, t.z + rs(R * 0.22), rs(2), rr(6, 14) * (1 - u), rs(2), sc, 0.7, 0.6, 0.56, 0.54);
          n = F.take(t, 'acc2', 20 * (1 - u) * lod, 10);
          for (let k = 0; k < n; k++) {
            const a = rnd() * TAU, rad = R * (0.35 + 0.5 * u) * rr(0.6, 1.1);
            ps.emit(P.DUST_BIG, t.x + Math.cos(a) * rad, t.y + stemTop * rr(0.85, 1.1), t.z + Math.sin(a) * rad, Math.cos(a) * 5, rr(1, 5), Math.sin(a) * 5, sc * 1.4, 0.75, 0.68, 0.62, 0.58);
          }
          break;
        }
        case T_SOULS: {
          const n = F.take(t, 'acc', (8 + t.a * 0.25) * (1 - u * 0.6) * F.lod(t.x, t.z) * ps.throttle(GLOW), 8);
          for (let k = 0; k < n; k++) {
            const a = rnd() * TAU, d2 = Math.sqrt(rnd()) * t.a;
            const px = t.x + Math.cos(a) * d2, pz = t.z + Math.sin(a) * d2, gy = F.sy(px, pz);
            if (t.b < 0) ps.emit(P.SOUL, px + rs(6), gy + rr(45, 90), pz + rs(6), rs(1.5), -rr(16, 26), rs(1.5), F.far(px, pz), 1, t.cr, t.cg, t.cb);
            else ps.emit(P.SOUL, px, gy + 1, pz, rs(2), rr(5, 12), rs(2), F.far(px, pz), 1, t.cr, t.cg, t.cb);
          }
          break;
        }
        case T_SWIRL: {
          const n = F.take(t, 'acc', 70 * F.lod(t.x, t.z) * ps.throttle(GLOW), 12);
          const sc = F.far(t.x, t.z);
          for (let k = 0; k < n; k++) {
            const a = t.t * 7 + rnd() * TAU * 0.35 + (k & 1) * Math.PI, rad = t.a * (1 - u * 0.6) * rr(0.8, 1.1), hh = t.b * u * rr(0.7, 1.1);
            const tx = -Math.sin(a), tz = Math.cos(a);
            ps.emit(P.MOTE, t.x + Math.cos(a) * rad, t.y + hh, t.z + Math.sin(a) * rad, tx * 5, rr(1.5, 4), tz * 5, sc * 0.9, 1, t.cr, t.cg, t.cb);
            if ((k & 3) === 0) ps.emit(P.GLINT, t.x + Math.cos(a) * rad, t.y + hh, t.z + Math.sin(a) * rad, tx * 2, 1, tz * 2, sc, 1, t.cr, t.cg, t.cb);
          }
          break;
        }
        case T_FOUNTAIN: {
          const n = F.take(t, 'acc', t.a * (1 - u * u) * F.lod(t.x, t.z) * ps.throttle(GLOW), 14);
          if (n > 0) ps.burst(P.SPARK, n, t.x, t.y, t.z, 0, 1, 0, 0.55, t.b * 0.5, t.b, F.far(t.x, t.z), 0.6, t.cr, t.cg, t.cb);
          lights.add(t.x, t.y + 3, t.z, 1, 0.6, 0.25, 260 * (1 - u), 60);
          break;
        }
        case T_SWEEP: {
          d.overlay(lookingDown()); // from a low camera the far side of a big disc painted over everything near it (the golden band)
          d.place(t.x, t.z, t.a, F.lift(t.x, t.z));
          d.color(t.cr, t.cg, t.cb);
          d.params(t.b, -1.25 + 2.5 * u, 0.09, 1);
          d.alpha(t.c * Math.min(1, u * 6) * Math.min(1, (1 - u) * 5));
          break;
        }
        case T_ORDER: {
          const R = clamp(F.dist(t.x, F.sy(t.x, t.z), t.z) * 0.02, 2.5, 26);
          d.place(t.x, t.z, R, F.lift(t.x, t.z) + 0.1);
          if (t.a > 0.5) d.color(2.6, 0.5, 0.3); else d.color(1.6, 2.2, 1.0);
          d.params(t.a, u, 0.04, 0);
          d.alpha(1);
          break;
        }
        case T_MOTES: {
          const n = F.take(t, 'acc', t.b * (1 - u * 0.5) * F.lod(t.x, t.z) * ps.throttle(GLOW), 10);
          const sc = t.c * F.far(t.x, t.z);
          for (let k = 0; k < n; k++) {
            const a = rnd() * TAU, d2 = Math.sqrt(rnd()) * t.a, px = t.x + Math.cos(a) * d2, pz = t.z + Math.sin(a) * d2, py = F.sy(px, pz) + rnd() * 2;
            const keep = sparkleKeep(F.dist(px, py, pz));
            if (keep < 1 && rnd() > keep) continue;
            ps.emit(P.MOTE, px, py, pz, rs(0.5), rr(1, 3.5), rs(0.5), sc * (0.6 + 0.4 * keep), 0.5 + 0.5 * keep, t.cr, t.cg, t.cb);
          }
          break;
        }
        case T_NOVA: {
          const e = 1 - Math.pow(1 - u, 2.5), R = t.a;
          d.overlay(t.a > 400 && lookingDown());
          d.place(t.x, t.z, R, F.lift(t.x, t.z) + 0.3);
          d.color(t.cr * 2.2, t.cg * 2.2, t.cb * 2.2);
          d.params(e * 0.97, 0.018 + 0.03 * (1 - u), 0.5, 0);
          d.alpha((1 - u) * Math.min(1, u * 10));
          // a crown of stars showering at the wave front
          // (sparse: the ring decal carries the wave; the stars only sparkle on its crest, low to the ground)
          const n = F.take(t, 'acc', 26 * (1 - u) * ps.throttle(GLOW), 6);
          for (let k = 0; k < n; k++) {
            const a = rnd() * TAU, rad = R * e * rr(0.95, 1.0), px = t.x + Math.cos(a) * rad, pz = t.z + Math.sin(a) * rad, py = F.sy(px, pz) + rr(1, 9);
            const keep = sparkleKeep(F.dist(px, py, pz));
            if (keep < 1 && rnd() > keep) continue;
            ps.emit(P.GLINT_FALL, px, py, pz, Math.cos(a) * 4, rr(1, 4), Math.sin(a) * 4, F.far(px, pz) * 0.8, 0.5 + 0.5 * keep, t.cr, t.cg, t.cb);
          }
          break;
        }
        case T_RAY: {
          const env = Math.min(1, u * 10) * (1 - u) * (1 - u);
          sprites.beam(C.BEAM, t.x, t.y, t.z, t.a, t.b, t.c, t.d * 3, t.cr, t.cg, t.cb, 0.35 * env, 1, 2.5);
          sprites.beam(C.BEAM, t.x, t.y, t.z, t.a, t.b, t.c, t.d, t.cr + 1, t.cg + 1, t.cb + 1, 0.7 * env, 1, 1.5);
          break;
        }
        case T_DUSTRISE: {
          const n = F.take(t, 'acc', 34 * (1 - u) * F.lod(t.x, t.z) * ps.throttle(LIT), 8);
          for (let k = 0; k < n; k++) {
            const a = rnd() * TAU;
            ps.emit(P.DUST, t.x + Math.cos(a) * t.a, t.y + rnd() * t.b * u, t.z + Math.sin(a) * t.a, Math.cos(a) * rr(1, 5), rr(0.5, 3), Math.sin(a) * rr(1, 5), 1 + t.a * 0.12);
            if ((k & 1) === 0) ps.emit(P.CHUNK, t.x + Math.cos(a) * t.a, t.y + rnd() * t.b * u, t.z + Math.sin(a) * t.a, Math.cos(a) * rr(2, 7), rr(1, 6), Math.sin(a) * rr(2, 7), 0.8);
          }
          break;
        }
      }
    }
  }
  return F;
}

/** Create the lightning pool on a context (kept separate so the strike callback can use the finished context). */
export function attachLightning(F, onStrike) {
  F.bolts = createLightning(F.root, onStrike);
  return F.bolts;
}
