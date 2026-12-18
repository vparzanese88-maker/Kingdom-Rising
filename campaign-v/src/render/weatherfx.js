// WEATHER PARTICLE EFFECTS — rain (streaks + splashes), snow, ash fall, valley mist, wind-blown dust and leaves.
// Owner: vegetation.   Lightning bolts, clouds, fog density and wet/snowy surfaces belong to other modules.
//
// Everything is driven by state.weather (rain, snow, fog, wind, windDir, drought, darkness, wetness, snowCover) and
// state.time (dayPhase for dawn mist, season for leaf colours), read every frame and eased so that weather the sim
// switches abruptly still arrives as a front. Particle volumes are camera-relative and world-anchored
// (see weatherfx/precip.js), sized in layers so the effects read both at eye level and from the divine view.
// Particle counts scale with engine.quality.particles.
//
//   createWeatherFx(game, engine) → { update(rdt, simDt), onStateReplaced(), dispose(), stats }
import * as THREE from 'three';
import { heightAt } from '../sim/world.js';
import { createShaderEnv, approach, clamp01, fin, smooth } from './weatherfx/common.js';
import { createPrecip } from './weatherfx/precip.js';
import { createSplashes } from './weatherfx/splashes.js';
import { createMist } from './weatherfx/mist.js';
import { easeDt } from './easing.js';

// Render order: after the fx module's world effects, mist first (it is the farthest and softest), precipitation last.
const ORDER = { mist: 35, dust: 36, splash: 37, leaves: 38, ash: 39, snow: 40, rain: 41 };

const RAIN_LAYERS = [
  { box: 26, count: 2600, size: 0.0045, length: 0.55, minPx: 0.55, opacity: 0.55 },
  { box: 96, count: 4200, size: 0.012, length: 1.3, minPx: 0.55, opacity: 0.45 },
  { box: 380, count: 6000, size: 0.05, length: 3.4, minPx: 0.5, opacity: 0.3 },
  { box: 1500, boxY: 700, count: 9000, size: 0.2, length: 9, minPx: 0.5, opacity: 0.2 },
];
const SNOW_LAYERS = [
  { box: 20, count: 4200, size: 0.016, minPx: 1.0, swirl: 0.12, opacity: 0.95 },
  { box: 72, count: 7000, size: 0.035, minPx: 0.95, swirl: 0.3, opacity: 0.9 },
  { box: 300, count: 9000, size: 0.11, minPx: 0.9, swirl: 0.9, opacity: 0.9 },
  { box: 1300, boxY: 600, count: 12000, size: 0.45, minPx: 0.9, swirl: 2.5, opacity: 0.9 },
];
const ASH_LAYERS = [
  { box: 24, count: 1300, size: 0.016, minPx: 1.0, swirl: 0.2, opacity: 0.95 },
  { box: 90, count: 2800, size: 0.04, minPx: 0.95, swirl: 0.5, opacity: 0.9 },
  { box: 420, count: 4200, size: 0.14, minPx: 0.9, swirl: 1.4, opacity: 0.85 },
];
const DUST_LAYERS = [
  { box: 84, boxY: 6, count: 300, size: 2.2, length: 2.2, minPx: 1, opacity: 0.11 },
  { box: 460, boxY: 20, count: 460, size: 10, length: 11, minPx: 1, opacity: 0.12 },
  { box: 1700, boxY: 55, count: 400, size: 38, length: 34, minPx: 1, opacity: 0.12 },
];
// Leaves are sparse and small, and only blow where there are trees to shed them (see `grove` below): from the city
// height a few hundred sunlit leaves read as golden confetti over the whole frame. minPx is kept low so distant leaves
// fade out instead of being widened into flecks.
const LEAF_LAYERS = [
  { box: 44, boxY: 13, count: 90, size: 0.06, minPx: 0.6, swirl: 0.5, opacity: 0.9 },
  { box: 150, boxY: 24, count: 110, size: 0.07, minPx: 0.45, swirl: 1.3, opacity: 0.7 },
];
const GROVE_R = 70;           // m round the point in view where trees are counted
const GROVE_FULL = 30;        // living trees within GROVE_R for the full leaf fall

// Leaf litter colours per season (linear RGB albedo): [a, b] mixed per leaf.
const LEAF_COLORS = [
  [[0.07, 0.13, 0.03], [0.13, 0.15, 0.04]],   // spring
  [[0.06, 0.11, 0.03], [0.16, 0.14, 0.05]],   // summer
  [[0.33, 0.12, 0.02], [0.3, 0.2, 0.035]],    // autumn
  [[0.12, 0.075, 0.035], [0.19, 0.13, 0.06]], // winter
];

export function createWeatherFx(game, engine) {
  const group = new THREE.Group();
  group.name = 'weatherfx';
  group.matrixAutoUpdate = false;
  engine.scene.add(group);

  const shEnv = createShaderEnv(engine);
  const rain = createPrecip(shEnv, group, { name: 'rain', mode: 'streak', order: ORDER.rain, layers: RAIN_LAYERS, seed: 101 });
  const snow = createPrecip(shEnv, group, { name: 'snow', mode: 'flake', order: ORDER.snow, layers: SNOW_LAYERS, seed: 202 });
  const ash = createPrecip(shEnv, group, { name: 'ash', mode: 'flake', order: ORDER.ash, layers: ASH_LAYERS, seed: 303 });
  const dust = createPrecip(shEnv, group, { name: 'dust', mode: 'puff', ground: true, order: ORDER.dust, layers: DUST_LAYERS, seed: 404 });
  const leaves = createPrecip(shEnv, group, { name: 'leaves', mode: 'leaf', ground: true, order: ORDER.leaves, layers: LEAF_LAYERS, seed: 505 });
  const splashes = createSplashes(shEnv, group, ORDER.splash);
  const mist = createMist(game, shEnv, group, ORDER.mist);

  // eased weather (what is drawn) — snapped on the first frame and after a state replacement
  const cur = { rain: 0, snow: 0, ash: 0, mist: 0, dust: 0, leaves: 0 };
  let snap = true, clock = 0;
  // how wooded the ground in view is (0..1), re-counted a few times a second
  let grove = 0, groveT = 0;
  function countGrove(trees, x, z) {
    let n = 0;
    const r2 = GROVE_R * GROVE_R;
    for (let i = 0; i < trees.length; i++) { const t = trees[i]; if (t.state !== 0) continue; const dx = t.x - x, dz = t.z - z; if (dx * dx + dz * dz < r2 && ++n >= GROVE_FULL) break; }
    return n / GROVE_FULL;
  }

  const view = {
    cam: new THREE.Vector3(), dir: new THREE.Vector3(0, -1, 0), dist: 100, time: 0, viewportH: 1080, seaLevel: 0,
    groundAt(x, z) { const w = game.state && game.state.world; const h = w ? heightAt(w, x, z) : 0; return h === h ? h : 0; },
  };
  const vel = new THREE.Vector3();
  const light = new THREE.Color(), sky = new THREE.Color(), cA = new THREE.Color(), cB = new THREE.Color();
  const stats = { rain: 0, snow: 0, ash: 0, mist: 0, dust: 0, leaves: 0, mistSites: 0, grove: 0 };

  /** Dawn bump of state.time.dayPhase (0.25 = sunrise): mist gathers before sunrise and burns off by mid-morning. */
  function dawnAmount(phase) { return smooth(0.17, 0.225, phase) * (1 - smooth(0.285, 0.36, phase)); }

  function update(rdt) {
    const state = game.state;
    const dt = Math.min(0.1, Math.max(0, fin(rdt, 0)));
    if (!state || !state.weather || !state.world) { group.visible = false; return; }
    group.visible = true;
    const W = state.weather, env = engine.env || {}, q = fin(engine.quality && engine.quality.particles, 1);
    clock = (clock + dt) % 4096;

    // ── view ────────────────────────────────────────────────────────────────────────────────────────────────
    const camera = engine.camera;
    view.cam.setFromMatrixPosition(camera.matrixWorld);
    const focus = engine.cameraRig && engine.cameraRig.focus;
    if (focus && Number.isFinite(focus.x) && Number.isFinite(focus.y) && Number.isFinite(focus.z)) {
      view.dir.set(focus.x - view.cam.x, focus.y - view.cam.y, focus.z - view.cam.z);
      view.dist = view.dir.length();
      if (view.dist > 0.5) view.dir.multiplyScalar(1 / view.dist); else { camera.getWorldDirection(view.dir); view.dist = 50; }
    } else { camera.getWorldDirection(view.dir); view.dist = 200; }
    if (!Number.isFinite(view.cam.x + view.cam.y + view.cam.z + view.dir.x + view.dir.y + view.dir.z)) return;
    view.time = clock;
    view.viewportH = (engine.renderer && engine.renderer.domElement && engine.renderer.domElement.height) || 1080;
    view.seaLevel = fin(state.world.seaLevel, 0);
    const focusGround = view.groundAt(view.cam.x + view.dir.x * Math.min(view.dist, 60), view.cam.z + view.dir.z * Math.min(view.dist, 60));
    shEnv.refresh(Math.max(focusGround, view.seaLevel), view.seaLevel);

    // ── weather inputs ──────────────────────────────────────────────────────────────────────────────────────
    const ws = Math.min(28, Math.max(0, fin(env.windSpeed, fin(W.wind, 3))));
    let wx, wz;
    if (env.windDir && Number.isFinite(env.windDir.x) && Number.isFinite(env.windDir.y)) { wx = env.windDir.x; wz = env.windDir.y; }
    else { const a = fin(W.windDir, 0); wx = Math.cos(a); wz = Math.sin(a); }
    const wl = Math.hypot(wx, wz) || 1; wx /= wl; wz /= wl;
    const rainT = clamp01(fin(W.rain, 0)), snowT = clamp01(fin(W.snow, 0));
    const fog = clamp01(fin(W.fog, 0)), drought = clamp01(fin(W.drought, 0)), dark = clamp01(fin(W.darkness, 0));
    const wet = clamp01(fin(W.wetness, 0)), cover = clamp01(fin(W.snowCover, 0));
    const gale = smooth(6, 17, ws), breeze = smooth(2, 9, ws);
    // the engine's visual day phase (it may lag or be pinned for screenshots) keeps mist in step with the light
    const phase = fin(env.dayPhase, fin(state.time && state.time.dayPhase, 0.5)), season = (fin(state.time && state.time.season, 1) | 0) & 3;
    const night = clamp01(fin(env.night, 0));
    const calm = 1 - smooth(5, 13, ws);
    const dawnPhase = phase - (fin(env.sunrise, 0.25) - 0.25); // the season moves the sunrise; the mist moves with it
    const mistT = clamp01(Math.max(smooth(0.2, 0.75, fog) * 1.1, dawnAmount(dawnPhase) * (0.8 - 0.6 * drought) * calm, night * wet * 0.45 * calm) * (1 - 0.5 * rainT));
    // dust needs ground that has really dried out: a gale over a meadow still wet from the storm raises none (seen from
    // the divine height, dust puffs over green land read as brown stains)
    const dry = (1 - rainT) * (1 - wet) * (1 - wet) * (1 - cover);
    const dustT = clamp01((drought * 0.6 * breeze + gale * 0.55 * (0.25 + 0.75 * drought)) * dry);
    const trees = state.world.trees;
    if ((groveT -= dt) <= 0 || snap) {
      groveT = 0.4;
      const fx = view.cam.x + view.dir.x * Math.min(view.dist, 120), fz = view.cam.z + view.dir.z * Math.min(view.dist, 120);
      grove = trees && trees.length ? countGrove(trees, fx, fz) : 0;
    }
    const wooded = smooth(0.15, 1, grove);
    const leavesT = clamp01(gale * 0.8 + (season === 2 ? breeze * 0.35 : 0) + drought * breeze * 0.15) * wooded * (1 - 0.6 * cover);
    const ashT = smooth(0.3, 0.85, dark);

    if (snap) { cur.rain = rainT; cur.snow = snowT; cur.ash = ashT; cur.mist = mistT; cur.dust = dustT; cur.leaves = leavesT; snap = false; }
    else {
      // eased over the frame's REAL length (easing.js): at 1 fps the clamped dt held a god's rain back for tens of seconds
      const et = easeDt(dt, game.realDt);
      cur.rain = approach(cur.rain, rainT, 0.9, et); cur.snow = approach(cur.snow, snowT, 0.7, et);
      cur.ash = approach(cur.ash, ashT, 0.4, et); cur.mist = approach(cur.mist, mistT, 0.25, et);
      cur.dust = approach(cur.dust, dustT, 0.5 + 2.5 * cur.rain, et);   // rain lays the dust within a second or two
      cur.leaves = approach(cur.leaves, leavesT, 0.6, et);
    }

    // ── light reaching the particles (scene-linear, same scale as the lit world) ────────────────────────────
    if (env.skyColor && env.sunColor) {
      const sunUp = Math.max(0, fin(env.sunDir && env.sunDir.y, 0.5)) * 0.6 + 0.25;
      const si = fin(env.sunIntensity, 3) * sunUp;
      light.setRGB((env.skyColor.r * 0.72 + env.sunColor.r * si) * 0.3183, (env.skyColor.g * 0.72 + env.sunColor.g * si) * 0.3183, (env.skyColor.b * 0.72 + env.sunColor.b * si) * 0.3183);
      sky.copy(env.fogColor || env.skyColor);
    } else { light.setRGB(0.6, 0.62, 0.66); sky.setRGB(0.5, 0.55, 0.62); }

    // ── rain ────────────────────────────────────────────────────────────────────────────────────────────────
    vel.set(wx * ws * 0.6, -(7.5 + 3 * cur.rain), wz * ws * 0.6);
    cA.setRGB(light.r * 0.55 + sky.r * 0.6, light.g * 0.55 + sky.g * 0.6, light.b * 0.55 + sky.b * 0.6);
    rain.setColors(cA);
    rain.update(dt, view, cur.rain, q, vel, 0.55 + 0.45 * cur.rain);
    splashes.setLook(cA, 0.3);
    splashes.update(dt, view, cur.rain, q);

    // ── snow ────────────────────────────────────────────────────────────────────────────────────────────────
    vel.set(wx * ws * 0.75, -(1.15 + 0.5 * cur.snow), wz * ws * 0.75);
    cA.setRGB(light.r * 0.95, light.g * 0.95, light.b * 0.97); cB.setRGB(light.r * 0.8, light.g * 0.82, light.b * 0.88);
    snow.setColors(cA, cB);
    snow.update(dt, view, cur.snow, q, vel, 1);

    // ── ash ─────────────────────────────────────────────────────────────────────────────────────────────────
    vel.set(wx * ws * 0.6, -0.75, wz * ws * 0.6);
    // pale flakes against the gloom: a small floor keeps them readable when the sky is blotted out
    cA.setRGB(light.r * 0.2 + 0.012, light.g * 0.195 + 0.012, light.b * 0.19 + 0.012); cB.setRGB(light.r * 0.6 + 0.035, light.g * 0.59 + 0.034, light.b * 0.57 + 0.033);
    ash.setColors(cA, cB);
    ash.update(dt, view, cur.ash, q, vel, 1);

    // ── dust and leaves (ground-hugging) ────────────────────────────────────────────────────────────────────
    vel.set(wx * ws * 0.85, 0.35 + 0.05 * ws, wz * ws * 0.85);
    cA.setRGB(light.r * 0.56, light.g * 0.46, light.b * 0.33); cB.setRGB(light.r * 0.44, light.g * 0.37, light.b * 0.28);
    dust.setColors(cA, cB);
    dust.update(dt, view, cur.dust, q, vel, 0.5 + 0.5 * cur.dust);
    vel.set(wx * ws * 0.8, -0.5 + 0.06 * ws, wz * ws * 0.8);
    const lc = LEAF_COLORS[season];
    cA.setRGB(light.r * lc[0][0], light.g * lc[0][1], light.b * lc[0][2]); cB.setRGB(light.r * lc[1][0], light.g * lc[1][1], light.b * lc[1][2]);
    leaves.setColors(cA, cB);
    leaves.update(dt, view, cur.leaves, q, vel, 1);

    // ── mist ────────────────────────────────────────────────────────────────────────────────────────────────
    cA.setRGB(light.r * 0.42 + sky.r * 0.5, light.g * 0.42 + sky.g * 0.5, light.b * 0.44 + sky.b * 0.5);
    mist.setColor(cA);
    mist.update(dt, cur.mist, q, wx * ws, wz * ws, view.seaLevel);

    stats.rain = cur.rain; stats.snow = cur.snow; stats.ash = cur.ash; stats.mist = cur.mist; stats.dust = cur.dust; stats.leaves = cur.leaves;
    stats.mistSites = mist.siteCount; stats.grove = grove;
  }

  const api = {
    update,
    onStateReplaced() { snap = true; mist.reset(); splashes.reset(); },
    /** Drop the easing for one frame (engine.settle(): after a time or weather jump). */
    settle() { snap = true; },
    /** Eased effect strengths 0..1 as drawn this frame (for profiling and tests). */
    stats,
    dispose() {
      for (const p of [rain, snow, ash, dust, leaves, splashes, mist]) p.dispose();
      shEnv.dispose();
      if (group.parent) group.parent.remove(group);
    },
  };
  engine.weatherfx = api; // same convention as engine.terrain: lets tools and tests read the module's stats
  return api;
}
