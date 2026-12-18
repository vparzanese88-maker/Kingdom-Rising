// VEGETATION (owner: vegetation) — trees, ground cover (grass, wildflowers, bushes, reeds) and rocks.
// Created by the engine: createVegetation(game, engine) → { update(rdt, simDt), onStateReplaced() }.
//
// Reads:   state.world.trees / treeVersion / height / fertility / seaLevel, state.time.season, state.weather
//          (snowCover, drought, wind), engine.env (windDir, windSpeed, time, snow), engine.quality
//          (name, treeDensity, grassDensity, lodBias), engine.camera, engine.cameraRig.focus.
// Listens: 'world:treesChanged', 'world:heightChanged' {x0,z0,x1,z1}, 'state:replaced' (through onStateReplaced).
// Emits nothing. Debug: the returned object exposes `stats` (instance counts, rebuild / fill timings).
import * as THREE from 'three';
import { createVegMaterials } from './vegetation/vegMaterials.js';
import { createTrees } from './vegetation/trees.js';
import { createGroundCover } from './vegetation/groundcover.js';
import { createRocks } from './vegetation/rocks.js';

export function createVegetation(game, engine) {
  const mats = createVegMaterials(engine);
  const trees = createTrees(game, engine, mats);
  const cover = createGroundCover(game, engine, mats);
  const rocks = createRocks(game, engine, mats);
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), cam = new THREE.Vector3();
  let windClock = 0;
  // per-cascade shadow culling of the tree LODs (lighting.js calls cull before each cascade, the engine restores after the scene pass)
  const culler = {
    cull: (lo, hi, cs) => { trees.shadowCull(lo, hi, cs); cover.shadowCull(lo, hi, cs); },
    restore: () => { trees.shadowRestore(); cover.shadowRestore(); },
  };
  (engine.shadowCullers || (engine.shadowCullers = [])).push(culler);

  function update(rdt) {
    const camera = engine.camera, st = game.state;
    if (!camera || !st) return;
    const env = engine.env || {}, w = st.weather || {};
    // the camera is moved by the engine after the modules update: these are last frame's matrices (margins cover it)
    cam.setFromMatrixPosition(camera.matrixWorld);
    pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pm);
    const speed = Number.isFinite(env.windSpeed) ? env.windSpeed : (w.wind || 3);
    let wx = env.windDir ? env.windDir.x : Math.sin(w.windDir || 0), wz = env.windDir ? env.windDir.y : Math.cos(w.windDir || 0);
    const wl = Math.hypot(wx, wz) || 1; wx /= wl; wz /= wl;
    const strength = Math.min(2.4, Math.max(0.06, speed / 10));
    windClock += rdt * (0.55 + strength * 0.75);
    if (windClock > 1e4) windClock -= 1e4;
    mats.shared.uVegCam.value.copy(cam);
    mats.shared.uVegWind.value.set(wx, wz, strength, windClock);
    mats.shared.uVegEnv.value.set(Math.min(1, Math.max(env.snow || 0, w.snowCover || 0)), Number.isFinite(env.time) ? env.time % 1000 : windClock, w.drought || 0, 0);
    trees.setShadowSplit(engine.lighting && engine.lighting.firstReach > 0 ? engine.lighting.firstReach : 0);
    trees.update(rdt, cam, frustum);
    rocks.update(rdt, cam, frustum);
    cover.update(rdt, cam, camera);
  }

  const api = {
    update,
    onStateReplaced() { trees.reset(); rocks.reset(); cover.reset(); },
    /** Live counters for profiling: {trees:{trees,near,mid,far,stumps,rebuildMs,fillMs,…}, rocks:{…}, cover:{…}}. */
    get stats() { return { trees: trees.stats, rocks: rocks.stats, cover: cover.stats }; },
    dispose() {
      const i = engine.shadowCullers ? engine.shadowCullers.indexOf(culler) : -1;
      if (i >= 0) engine.shadowCullers.splice(i, 1);
      trees.dispose(); rocks.dispose(); cover.dispose(); mats.dispose();
    },
  };
  engine.vegetation = api; // same convention as engine.terrain: lets tools and tests read the module's stats
  return api;
}
