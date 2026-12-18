// SEA renderer (owner: terrain+sea).
//
// One ocean surface at state.world.seaLevel (followed every frame — floods and the deluge move it). It also IS the
// inland water: wherever the land lies (or is dug) below sea level the same surface shows, and the shader reads the
// terrain's exposure mask to keep ponds, rivers and coves calm, dark and foam-free while the open sea rolls.
// The look is in water/material.js; this file feeds it the weather, the sky and the camera.
//
// Returned object: update(rdt, simDt), onStateReplaced(), mesh, material,
//                  waveHeightAt(x, z) → metres above sea level of the visible swell at a point (for bobbing boats/swimmers)
// Listens to nothing (state is polled every frame). Emits nothing.
import * as THREE from 'three';
import { setup } from './util.js';
import { heightAt } from '../sim/world.js';
import { terrainOf, waterTier } from './terrain/shared.js';
import { createWaterMaterial, WAVE_COUNT } from './water/material.js';
import { createSeaGeometry } from './water/geometry.js';

const GRAVITY = 9.81;
// wavelengths (m) and headings relative to the wind (rad); ordered so that the first four alone span the spectrum
const WAVELENGTH = [61, 23, 97, 8.9, 37, 14.3];
const SPREAD = [0.0, 0.52, -0.3, -0.85, 0.34, 1.05];
const GRID = [[96, 56], [144, 88], [192, 120]]; // [segments, rings] per quality tier
const num = (v, d) => (typeof v === 'number' && v === v ? v : d);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function createWater(game, engine) {
  let wm = null, mesh = null, tier = -1, boundTerrain = null;
  const parent = engine.groups && engine.groups.world ? engine.groups.world : engine.scene;
  // smoothed weather so gusts and turning wind never make the waves jump
  const wind = { x: 0.56, z: 0.83, speed: 3, init: false };
  const waveAmp = new Float32Array(WAVE_COUNT);
  const tmpV = new THREE.Vector3();
  let clock = 0, sharp = 1;

  function build() {
    const terrain = terrainOf(engine);
    if (!terrain || !terrain.heightTexture) return false;
    release();
    boundTerrain = terrain;
    wm = createWaterMaterial(terrain.heightTexture, terrain.maskTexture);
    tier = waterTier(engine);
    wm.setQuality(tier);
    setup(engine, wm.material);
    mesh = new THREE.Mesh(createSeaGeometry(GRID[tier][0], GRID[tier][1]), wm.material);
    mesh.name = 'sea';
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.renderOrder = -1; // before other transparent things: spray, smoke and spirits composite over the water
    wm.uniforms.uWStep.value = (Math.PI * 2) / GRID[tier][0];
    parent.add(mesh);
    return true;
  }
  function release() {
    if (mesh) { parent.remove(mesh); mesh.geometry.dispose(); mesh = null; }
    if (wm) { wm.dispose(); wm = null; }
  }

  /** Fill the wave uniforms from the (smoothed) wind. Allocation-free. */
  function updateWaves(windSpeed) {
    const U = Math.max(0, windSpeed);
    // significant wave height and dominant wavelength of a young wind sea, tamed so storms stay playable
    const hs = Math.min(3.4, 0.07 + 0.017 * U * U);
    const peak = Math.max(7, Math.min(110, 0.55 * U * U + 5));
    let norm = 0;
    for (let i = 0; i < WAVE_COUNT; i++) {
      const d = Math.log(WAVELENGTH[i] / peak) / 0.95;
      // long swell never quite dies: a distant storm always sends some
      waveAmp[i] = Math.exp(-0.5 * d * d) + (WAVELENGTH[i] > 50 ? 0.12 : 0.03);
      norm += waveAmp[i] * waveAmp[i];
    }
    norm = 1 / Math.sqrt(norm);
    for (let i = 0; i < WAVE_COUNT; i++) {
      const L = WAVELENGTH[i], k = (Math.PI * 2) / L;
      const a = Math.min(hs * 0.5 * waveAmp[i] * norm, 0.05 * L); // never steeper than a breaking wave
      const ang = SPREAD[i], c = Math.cos(ang), s = Math.sin(ang);
      const dx = wind.x * c - wind.z * s, dz = wind.x * s + wind.z * c;
      wm.waves[i].set(dx * k, dz * k, a, Math.sqrt(GRAVITY * k));
      waveAmp[i] = a;
    }
  }

  const api = {
    get mesh() { return mesh; },
    get material() { return wm ? wm.material : null; },
    update(rdt) {
      const st = game.state;
      if (!st || !st.world) return;
      // (re)bind to the terrain renderer's textures; rebuild if the quality tier changed
      const terrain = terrainOf(engine);
      if (!wm || terrain !== boundTerrain || waterTier(engine) !== tier) { if (!build()) return; }
      const u = wm.uniforms, env = engine.env || {}, w = st.weather || {}, cam = engine.camera;
      const dt = num(rdt, 0.016);
      clock = typeof env.time === 'number' && env.time === env.time ? env.time : clock + dt;

      // ---- wind (smoothed). Direction: env.windDir (x, z) if the engine provides it, else weather.windDir as a heading.
      let tx, tz;
      if (env.windDir && typeof env.windDir.x === 'number' && (env.windDir.x !== 0 || env.windDir.y !== 0)) { tx = env.windDir.x; tz = env.windDir.y; }
      else { const a = num(w.windDir, 0.6); tx = Math.sin(a); tz = Math.cos(a); }
      const speed = Math.max(0, num(w.wind, num(env.windSpeed, 3)));
      if (!wind.init) { wind.x = tx; wind.z = tz; wind.speed = speed; wind.init = true; }
      const kd = Math.min(1, dt * 0.08), ks = Math.min(1, dt * 0.35);
      wind.x += (tx - wind.x) * kd; wind.z += (tz - wind.z) * kd; wind.speed += (speed - wind.speed) * ks;
      const wl = Math.hypot(wind.x, wind.z);
      if (wl > 1e-4) { wind.x /= wl; wind.z /= wl; } else { wind.x = 0.56; wind.z = 0.83; }
      const windN = clamp01(wind.speed / 22);
      updateWaves(wind.speed);
      sharp = 1.05 + 1.3 * windN;

      // ---- weather mood
      const rain = clamp01(num(w.rain, 0));
      const storm = clamp01(rain * 0.65 + Math.max(0, num(w.cloud, 0) - 0.55) * 1.3 + num(w.darkness, 0) * 0.5);
      const night = clamp01(num(env.night, 0));
      const sea = num(st.world.seaLevel, 0);
      u.uWParams.value.set(clock, sea, sharp, windN);
      u.uWWind.value.set(wind.x, wind.z, 0.1 + 0.5 * Math.pow(windN, 0.7), rain);
      const caps = clamp01((wind.speed - 7) / 9);
      u.uWMood.value.set(storm, caps * caps * (3 - 2 * caps), night, 1);

      // ---- sky and sun for the analytic reflection / scatter
      const horizon = env.fogColor && env.fogColor.isColor ? env.fogColor : (engine.scene && engine.scene.background && engine.scene.background.isColor ? engine.scene.background : null);
      if (horizon) u.uWHorizon.value.copy(horizon);
      const zen = env.zenithColor || env.skyColor || env.zenith;
      const sk = u.uWSky.value;
      if (zen && zen.isColor) { sk.x = zen.r; sk.y = zen.g; sk.z = zen.b; }
      else { const h = u.uWHorizon.value; sk.x = h.r * 0.32; sk.y = h.g * 0.46; sk.z = h.b * 0.80; } // a deeper, bluer zenith than the horizon haze
      // with a live environment map the standard IBL path reflects the real sky (clouds included); it is scaled by
      // scene.environmentIntensity, so the shader adds back the part that was dimmed away. Without one: analytic sky.
      const hasEnv = !!(engine.scene && engine.scene.environment);
      sk.w = hasEnv ? 0 : 1;
      const ei = hasEnv ? num(engine.scene.environmentIntensity, 1) : 1;
      u.uWEnvBoost.value = hasEnv ? Math.max(0, Math.min(4, 1 / Math.max(ei, 0.2) - 1)) : 0; // getIBLRadiance is already × ei
      const sun = engine.sun;
      if (sun && sun.isDirectionalLight) {
        tmpV.copy(sun.position); if (sun.target) tmpV.sub(sun.target.position);
        if (tmpV.lengthSq() > 1e-6) u.uWSunDir.value.copy(tmpV).normalize();
        u.uWSunCol.value.copy(sun.color).multiplyScalar(Math.max(0, num(sun.intensity, 1)) * (sun.visible === false ? 0 : 1));
      } else if (env.sunDir) {
        u.uWSunDir.value.copy(night > 0.5 && env.moonDir ? env.moonDir : env.sunDir);
        if (env.sunColor && env.sunColor.isColor) u.uWSunCol.value.copy(env.sunColor).multiplyScalar(num(env.sunIntensity, 1));
      }

      // ---- the grid follows the camera; its density follows the camera's height above the water
      if (cam) {
        const hgt = Math.abs(cam.position.y - sea);
        const inner = Math.max(5, Math.min(400, hgt * 0.22));
        const outer = Math.max(4000, Math.min(num(cam.far, 20000) * 0.985, 90000));
        u.uWGrid.value.set(inner, outer / inner + 1, cam.position.x, cam.position.z);
      }
    },
    onStateReplaced() { wind.init = false; },
    /** Height of the visible swell above sea level at a world position (same spectrum as the shader, without the shore surge). */
    waveHeightAt(x, z) {
      const st = game.state;
      if (!wm || !st || !st.world) return 0;
      const depth = st.world.seaLevel - heightAt(st.world, x, z);
      if (!(depth > 0.3)) return 0; // land, the waterline, or a NaN position
      const t = Math.min(1, (depth - 0.3) / 6.7), att = t * t * (3 - 2 * t); // open-water amplitude; the mask's shelter is not sampled on the CPU
      let h = 0;
      const count = wm.material.defines.WATER_WAVES; // the low tier draws fewer waves
      for (let i = 0; i < count; i++) {
        const wv = wm.waves[i];
        const along = -wv.y * x + wv.x * z, across = wv.x * x + wv.y * z;
        const m = 0.75 + 0.45 * Math.sin(along * 0.23 + across * 0.047 - wv.w * clock * 0.0235 + i * 2.4);
        const s = 0.5 + 0.5 * Math.sin(across - wv.w * clock + 0.6 * Math.sin(along * 0.11 + i * 1.7));
        h += wv.z * (2 * Math.pow(s, sharp) - 1) * m;
      }
      return h === h ? h * att : 0;
    },
    dispose() { release(); if (engine.water === api) engine.water = null; },
  };
  if (!engine.water) engine.water = api; // same convention as engine.terrain: boats read engine.water.waveHeightAt
  build();
  return api;
}
