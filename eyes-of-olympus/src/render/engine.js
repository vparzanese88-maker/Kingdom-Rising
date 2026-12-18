// RENDER ENGINE CORE — renderer, sky, clouds, lighting, shadows, fog, post-processing, camera, materials, quality.
// Contract: docs/ARCHITECTURE.md §6 (+ §9.4). Owner: engine.
//
// The natural-world modules are created here through their factories createX(game, engine) →
// {update(rdt, simDt), onStateReplaced()}: terrain, water, vegetation, weatherfx (other owners).
//
// ── engine fields beyond the §6 contract ─────────────────────────────────────────────────────────────────────
//   env            sunDir/sunColor/sunIntensity describe the KEY LIGHT (sun by day, moon by night: the light that
//                  casts the shadows, same as engine.sun). Extras: trueSunDir (astronomical sun, may be below the
//                  horizon), keyIsMoon, daylight 0..1, exposure, cloud, rain, fog, storm, darkness, flash, seaLevel,
//                  fogSunColor, skyColor (zenith-ish ambient), groundColor, sunrise / sunset (dayPhase of each for the
//                  season on screen; the same day length sim.api.daylight() uses).
//   quality        active preset (see quality.js); `engine:quality` {name} is emitted when it changes
//   shared         { uniforms, glsl: { pars }, noiseTex, setupMaterial } — fog / cloud-shadow chunks for custom shaders (shared.js)
//   setupMaterial(material, opts?)   patch a material for cascaded shadows, fog, cloud shadows (idempotent)
//   shadowCullers  [{cull(lo, hi), restore()}] modules may push: cull() runs before each shadow cascade renders with the
//                  distances from the camera that cascade spans (hide meshes it cannot see); restore() after the scene pass
//   stats          { drawCalls, triangles, frameMs, fps, cpuMs, programs, geometries, textures, resolutionScale }
//                  (resolutionScale < 1 while 'auto' quality is lowering the render resolution to hold the frame rate)
//   visualDayPhase the smoothed time of day on screen (== env.dayPhase)
//   atmosphere, lighting, sky, post   sub-systems (debugging / advanced use)
//   terrain, water, vegetation, weatherfx   the natural-world modules publish themselves here (stats, sampling helpers)
//
// Events emitted: 'engine:quality' {name} · 'engine:resize' {width, height, pixelRatio} · 'engine:contextlost' {} · 'engine:contextrestored' {}
// Events consumed: 'state:replaced', 'settings:changed', 'lightning', 'impact' (camera rig)
import * as THREE from 'three';
import { raycastTerrain } from '../sim/world.js';
import { TIME } from '../sim/data/ages.js';
import { createTerrain } from './terrain.js';
import { createWater } from './water.js';
import { createVegetation } from './vegetation.js';
import { createWeatherFx } from './weatherfx.js';
import { createShared } from './shared.js';
import { createMaterials } from './materials.js';
import { createAtmosphere } from './atmosphere.js';
import { createSky } from './sky.js';
import { createCloudState } from './clouds.js';
import { createLighting } from './lighting.js';
import { createPost } from './post.js';
import { createCameraRig } from './cameraRig.js';
import { easeDt, easeWeather } from './easing.js';
import { getPreset, isQualityName, createAutoQuality, createDynamicResolution } from './quality.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const num = (v, d) => (Number.isFinite(v) ? v : d);

export function createEngine(game) {
  const canvas = game.canvas;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping; // tone mapping happens in the grade pass (post.js)
  renderer.info.autoReset = false;
  renderer.setClearColor(0x000000, 1);
  const gl = renderer.getContext();

  const scene = new THREE.Scene();
  scene.name = 'world';
  const camera = new THREE.PerspectiveCamera(50, 1, 1, 30000);
  camera.position.set(600, 900, 1200);
  const groups = { world: new THREE.Group(), structures: new THREE.Group(), beings: new THREE.Group(), fx: new THREE.Group() };
  for (const k in groups) { groups[k].name = k; scene.add(groups[k]); }

  const env = {
    sunDir: new THREE.Vector3(0.5, 0.7, 0.3).normalize(), sunColor: new THREE.Color(1, 0.95, 0.87), sunIntensity: 3, moonDir: new THREE.Vector3(-0.5, 0.6, -0.3).normalize(),
    ambient: new THREE.Color(0.4, 0.45, 0.55), night: 0, dayPhase: 0.3, fogColor: new THREE.Color(0.6, 0.7, 0.8), windDir: new THREE.Vector2(1, 0), windSpeed: 3,
    time: 0, wetness: 0, snow: 0, sunrise: 0.25, sunset: 0.75,
    trueSunDir: new THREE.Vector3(0.5, 0.7, 0.3).normalize(), keyIsMoon: false, daylight: 1, exposure: 1, cloud: 0.25, rain: 0, fog: 0, storm: 0, darkness: 0, flash: 0, seaLevel: 0,
    fogSunColor: new THREE.Color(0.8, 0.75, 0.7), skyColor: new THREE.Color(0.4, 0.5, 0.7), groundColor: new THREE.Color(0.2, 0.18, 0.15),
  };

  const engine = {
    renderer, scene, camera, groups, env,
    sun: null, cameraRig: null, materials: null, shared: null, quality: getPreset('medium'),
    stats: { drawCalls: 0, triangles: 0, frameMs: 16.7, fps: 60, cpuMs: 0, programs: 0, geometries: 0, textures: 0, resolutionScale: 1 },
    visualDayPhase: 0.3, seaLevel: 0,
    setupMaterial(material, opts) { return shared.setupMaterial(material, opts); },
    screenToRay, pickGround, worldToScreen, flash, setQuality, render,
    /** Skip the easing of sky, weather and exposure on the next frame (after a time jump, for screenshots and tests). */
    settle() { snapNext = true; lighting.forceShadows(); lighting.invalidateEnv(); for (const m of modules) if (m.settle) guard(m._name + '.settle', () => m.settle()); },
  };

  const shared = createShared(engine);
  engine.shared = shared;
  const materials = createMaterials(engine);
  engine.materials = materials;
  const atmo = createAtmosphere();
  const sky = createSky(engine, shared, atmo);
  scene.add(sky.mesh);
  const cloudState = createCloudState(shared);
  const lighting = createLighting(engine, shared, atmo, sky);
  const post = createPost(engine);
  const rig = createCameraRig(game, engine);
  Object.assign(engine, { cameraRig: rig, atmosphere: atmo, lighting, sky, post });

  // ── quality ──────────────────────────────────────────────────────────────────────────────────────────────
  let auto = null, dynres = null, resScale = 1, viewW = 0, viewH = 0;
  const MAX_DPR = 2; // never render more than 2 device pixels per CSS pixel, whatever the screen claims
  function wantedQuality() {
    // ?quality= rules only while the setting is still overridden by the URL: once the player picks a quality in
    // Settings (settings.set clears the override), the setting rules for the rest of the session
    const st = game.settings, p = game.params && game.params.quality;
    const urlRules = st && typeof st.isOverridden === 'function' ? st.isOverridden('quality') : !st;
    if (urlRules && isQualityName(p)) return p;
    const s = st && st.get && st.get('quality');
    return isQualityName(s) ? s : 'auto';
  }
  function applyQuality(name, isAuto) {
    const q = getPreset(name);
    q.auto = !!isAuto;
    const changed = engine.quality.name !== q.name || !engine.sun;
    engine.quality = q;
    materials.configure({ textureQuality: q.textureQuality, maxAnisotropy: Math.min(q.anisotropy, renderer.capabilities.getMaxAnisotropy()) });
    sky.setQuality(q);
    lighting.setQuality(q);
    post.setQuality(q);
    post.setTiltShift(tiltWanted());
    resize(true);
    if (changed) game.events.emit('engine:quality', { name: q.name });
  }
  /** Switch preset live: 'low' | 'medium' | 'high' | 'ultra' | 'auto'. */
  function setQuality(name) {
    resScale = 1;
    if (name === 'auto' || !isQualityName(name)) {
      auto = createAutoQuality(gl);
      dynres = createDynamicResolution(auto.initial);
      applyQuality(auto.initial, true);
    } else { auto = null; dynres = null; applyQuality(name, false); }
  }
  const tiltWanted = () => !!(game.settings && game.settings.get && game.settings.get('tiltShift')) && engine.quality.name !== 'low';

  function resize(force) {
    const w = Math.max(1, window.innerWidth | 0), h = Math.max(1, window.innerHeight | 0);
    const pr = Math.max(0.35, Math.min(engine.quality.pixelRatio || 1, window.devicePixelRatio || 1, MAX_DPR) * resScale);
    if (!force && w === viewW && h === viewH && pr === renderer.getPixelRatio()) return;
    viewW = w; viewH = h;
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    post.setSize(Math.round(w * pr), Math.round(h * pr));
    game.events.emit('engine:resize', { width: w, height: h, pixelRatio: pr });
  }
  window.addEventListener('resize', () => resize(false));

  // ── picking helpers ──────────────────────────────────────────────────────────────────────────────────────
  const ndc = new THREE.Vector3(), pv = new THREE.Vector3();
  function screenToRay(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    const rw = r.width || viewW || 1, rh = r.height || viewH || 1;
    const origin = camera.position.clone();
    ndc.set(((clientX - r.left) / rw) * 2 - 1, -((clientY - r.top) / rh) * 2 + 1, 0.5).unproject(camera);
    const dir = ndc.clone().sub(origin);
    if (dir.lengthSq() < 1e-12) camera.getWorldDirection(dir); else dir.normalize();
    return { origin, dir };
  }
  function pickGround(clientX, clientY) {
    const w = game.state && game.state.world;
    if (!w) return null;
    const { origin: o, dir: d } = screenToRay(clientX, clientY);
    return raycastTerrain(w, o.x, o.y, o.z, d.x, d.y, d.z, 14000);
  }
  function worldToScreen(x, y, z) {
    pv.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    const inFront = pv.z < 0;
    pv.applyMatrix4(camera.projectionMatrix);
    const r = canvas.getBoundingClientRect();
    const rw = r.width || viewW || 1, rh = r.height || viewH || 1;
    return { x: r.left + (pv.x * 0.5 + 0.5) * rw, y: r.top + (-pv.y * 0.5 + 0.5) * rh, visible: inFront && pv.z < 1 && Math.abs(pv.x) < 1.1 && Math.abs(pv.y) < 1.1 };
  }

  // ── lightning flash ──────────────────────────────────────────────────────────────────────────────────────
  const flashColor = new THREE.Color(0.8, 0.85, 1);
  let flashI = 0, flashT = 10, flashSlow = false, flashNow = 0;
  /** Briefly light sky and scene. intensity ≈ 0..1 (a near bolt = 1). Honours the reduce-flashing setting. */
  function flash(intensity = 1, color) {
    const slow = !!(game.settings && game.settings.get && game.settings.get('reduceFlashing'));
    const I = clamp(num(intensity, 1), 0, 2.5) * (slow ? 0.2 : 1);
    if (!(I > 0)) return;
    // never strobe: a new flash may only take over once the last one has mostly faded, unless it is much stronger
    const minGap = slow ? 1.4 : 0.34;
    if (flashT < minGap && I < flashNow * 1.6) return;
    flashI = I; flashT = 0; flashSlow = slow;
    if (color !== undefined && color !== null) { try { flashColor.set(color); } catch { flashColor.setRGB(0.8, 0.85, 1); } } else flashColor.setRGB(0.8, 0.85, 1);
  }
  function flashEnvelope(rdt) {
    flashT += rdt;
    if (flashT > 3) { flashNow = 0; return 0; }
    const t = flashT;
    // normal: a strike and one softer return stroke; reduced: a single slow swell
    flashNow = flashSlow ? flashI * (t < 0.3 ? t / 0.3 : Math.exp(-(t - 0.3) * 2.4))
      : flashI * (Math.exp(-t * 12) + 0.45 * Math.exp(-Math.pow((t - 0.16) / 0.05, 2)));
    if (flashNow < 0.003) flashNow = 0;
    return flashNow;
  }
  game.events.on('lightning', (e) => {
    if (!e) return;
    const d = Math.hypot(num(e.x, 0) - rig.focus.x, num(e.z, 0) - rig.focus.z);
    flash((e.big ? 1 : 0.6) * clamp(1.15 - d / 2600, 0.25, 1));
  });

  // ── time of day shown on screen, and eased weather ───────────────────────────────────────────────────────
  let vPhase = -1, yearFrac = 0.1, snapNext = true;
  const ws = { cloud: 0.25, rain: 0, snow: 0, fog: 0, storm: 0, darkness: 0, sunBoost: 0, ash: 0, wetness: 0, snowCover: 0, wind: 3, wx: 1, wz: 0 };
  const MAX_RATE = 1 / 28; // the sky never turns faster than one visual day per 28 real seconds
  function lockedPhase() {
    const p = game.params ? Number(game.params.time) : NaN;
    if (game.params && game.params.time !== undefined && game.params.time !== '' && Number.isFinite(p)) return ((p % 1) + 1) % 1;
    const s = game.settings && game.settings.get ? game.settings.get('lockTimeOfDay') : null;
    if (typeof s === 'number' && Number.isFinite(s)) return ((s % 1) + 1) % 1;
    return s === true ? -2 : -1; // -2: hold whatever is showing now · -1: not locked
  }
  function updateClock(rdt, simDt) {
    const st = game.state, tm = st.time;
    const target = ((num(tm.dayPhase, 0.3) % 1) + 1) % 1;
    const lock = lockedPhase();
    if (lock >= 0) vPhase = lock;
    else if (vPhase < 0 || snapNext) vPhase = target;
    else if (lock === -1) {
      let d = target - vPhase; d -= Math.round(d);
      const simRate = rdt > 0 ? (simDt / rdt) / TIME.DAY_SECONDS : 0;
      if (simRate <= MAX_RATE * 1.05) vPhase += clamp(d, -MAX_RATE * 2 * rdt, MAX_RATE * 2 * rdt); // track the true hour (easing after jumps)
      else vPhase += MAX_RATE * rdt;                                                               // time-lapse: stately, never strobing
      vPhase = ((vPhase % 1) + 1) % 1;
    }
    const seasonLock = tm.seasonLock;
    const yf = seasonLock !== null && seasonLock !== undefined && Number.isFinite(seasonLock) ? (seasonLock + 0.5) / 4
      : (((num(tm.day, 0) + target) / (TIME.DAYS_PER_YEAR || 8)) % 1 + 1) % 1;
    if (snapNext) yearFrac = yf; else { let d = yf - yearFrac; d -= Math.round(d); yearFrac = (((yearFrac + d * (1 - Math.exp(-rdt * 0.5))) % 1) + 1) % 1; }
  }
  // the drawn weather follows the sim's in REAL time (game.realDt, capped): at 1 fps the clamped frame time made it lag
  // by tens of seconds (easing.js)
  function updateWeather(rdt) { easeWeather(ws, game.state.weather, easeDt(rdt, game.realDt), snapNext); }

  // ── natural-world modules (other owners) ─────────────────────────────────────────────────────────────────
  setQuality(wantedQuality());
  const modules = [];
  for (const [name, make] of [['terrain', createTerrain], ['water', createWater], ['vegetation', createVegetation], ['weatherfx', createWeatherFx]]) {
    try { const m = make(game, engine); if (m) { m._name = name; modules.push(m); } } catch (e) { console.error('[engine] ' + name + ' failed to start', e); }
  }
  const warned = new Set();
  function guard(name, fn) { try { fn(); } catch (e) { if (!warned.has(name)) { warned.add(name); console.error('[engine] ' + name, e); } } }

  game.events.on('state:replaced', () => {
    snapNext = true;
    lighting.forceShadows(); lighting.invalidateEnv();
    for (const m of modules) if (m.onStateReplaced) guard(m._name + '.onStateReplaced', () => m.onStateReplaced());
  });
  game.events.on('settings:changed', (e) => {
    if (!e) return;
    if (e.key === 'quality') setQuality(wantedQuality());
    else if (e.key === 'tiltShift') post.setTiltShift(tiltWanted());
  });

  // ── context loss ─────────────────────────────────────────────────────────────────────────────────────────
  let contextLost = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); contextLost = true; game.events.emit('engine:contextlost', {}); });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    shared.noiseTex.needsUpdate = true; materials.restore(); lighting.restore(); post.restore();
    game.events.emit('engine:contextrestored', {});
  });

  // ── the frame ────────────────────────────────────────────────────────────────────────────────────────────
  const look = { exposure: 1, night: 0, tilt: 0, fade: 1, aoRadius: 3, rays: { dir: new THREE.Vector3(), strength: 0 } };
  const wind = { x: 1, z: 0, speed: 3 };
  const stats = engine.stats;
  let frame = 0, sweepT = 0, fadeIn = 0;
  function captureStats() {
    stats.drawCalls = renderer.info.render.calls; stats.triangles = renderer.info.render.triangles;
    // the shadow pass is over: undo whatever the per-cascade cullers hid (before the AO pass draws the scene again)
    const cl = engine.shadowCullers;
    if (cl) for (let k = 0; k < cl.length; k++) cl[k].restore();
  }

  function render(rdt, simDt) {
    rdt = clamp(num(rdt, 0.016), 0.0005, 0.25); simDt = Math.max(0, num(simDt, 0));
    if (contextLost || !game.state) return;
    const t0 = performance.now();
    frame++;
    if (viewW !== (window.innerWidth | 0) || viewH !== (window.innerHeight | 0)) resize(false);
    const st = game.state, world = st.world;
    env.time += rdt;
    shared.uniforms.uEooTime.value = env.time;
    engine.seaLevel = env.seaLevel = num(world.seaLevel, 0);

    updateClock(rdt, simDt);
    updateWeather(rdt);
    snapNext = false;
    const fl = flashEnvelope(rdt);

    guard('cameraRig', () => rig.update(rdt));
    atmo.update(vPhase, yearFrac, ws, fl);
    wind.x = ws.wx; wind.z = ws.wz; wind.speed = ws.wind;
    const drift = simDt > 0 ? Math.min(3, Math.max(1, simDt / rdt)) : 0;
    cloudState.update(rdt, drift, ws, wind, atmo, world.peak || { x: 0, z: 0, h: 300 }, env.seaLevel);
    sky.update(fl, cloudState.cloudP);
    const D = Math.max(8, Math.hypot(camera.position.x - rig.focus.x, camera.position.y - rig.focus.y, camera.position.z - rig.focus.z));
    lighting.update(rdt, ws, D, fl, flashColor);
    shared.uniforms.uEooWeather.value.set(ws.wetness, ws.snowCover, fl, atmo.night);

    // publish the environment for everyone else
    env.sunDir.copy(atmo.keyDir); env.sunColor.copy(atmo.keyColor); env.sunIntensity = atmo.keyIntensity; env.moonDir.copy(atmo.moonDir);
    env.trueSunDir.copy(atmo.sunDir); env.keyIsMoon = atmo.keyIsMoon;
    env.ambient.copy(atmo.ambient); env.skyColor.copy(atmo.hemiSky); env.groundColor.copy(atmo.hemiGround);
    env.night = atmo.night; env.daylight = atmo.daylight; env.sunrise = 0.5 - atmo.halfDay; env.sunset = 0.5 + atmo.halfDay; env.dayPhase = engine.visualDayPhase = vPhase; env.exposure = atmo.exposure;
    env.fogColor.copy(atmo.fogColor); env.fogSunColor.copy(atmo.fogSunColor);
    env.windDir.set(ws.wx, ws.wz); env.windSpeed = ws.wind; env.wetness = ws.wetness; env.snow = ws.snowCover;
    env.cloud = ws.cloud; env.rain = ws.rain; env.fog = ws.fog; env.storm = ws.storm; env.darkness = ws.darkness; env.flash = fl;

    for (const m of modules) guard(m._name + '.update', () => m.update(rdt, simDt));

    // safety net: patch materials nobody passed through setup() (see shared.sweep)
    sweepT -= rdt;
    if (frame < 4 || sweepT <= 0) { sweepT = 0.75; shared.sweep(scene); }

    // the look
    fadeIn = Math.min(1, fadeIn + rdt * 1.6);
    look.exposure = atmo.exposure; look.night = atmo.night; look.fade = fadeIn;
    look.tilt = rig.mode === 'follow' ? 0 : clamp((rig.dist - 120) / 800, 0, 1) * clamp((rig.pitch - 0.3) / 0.45, 0, 1) * 0.8; // miniature feel only when looking down from afar
    look.aoRadius = clamp(D * 0.035, 1.2, 45);
    look.rays.dir.copy(atmo.keyIsMoon ? atmo.moonDir : atmo.sunDir);
    look.rays.strength = atmo.keyIsMoon ? 0.05 * atmo.night : 0.13 * clamp(atmo.keyIntensity / 2.5, 0, 1) * (1 - ws.fog * 0.5) * (0.6 + 0.8 * (1 - clamp(atmo.sunDir.y * 2.2, 0, 1)));

    renderer.info.reset();
    guard('render', () => post.render(scene, camera, env.time, look, captureStats));

    stats.frameMs += (rdt * 1000 - stats.frameMs) * 0.08; stats.fps = 1000 / Math.max(0.1, stats.frameMs);
    stats.cpuMs += (performance.now() - t0 - stats.cpuMs) * 0.08;
    stats.programs = renderer.info.programs ? renderer.info.programs.length : 0; stats.geometries = renderer.info.memory.geometries; stats.textures = renderer.info.memory.textures;
    if (auto && game.frameCount > 3) {
      if (!auto.settled) { const next = auto.sample(rdt * 1000); if (next) { applyQuality(next, true); dynres.setTier(next); } }
      else if (dynres) {
        // after the probe: dynamic resolution, and a lighter tier if even the smallest resolution stays too slow
        const ch = dynres.sample(rdt * 1000);
        if (ch && ch.tier) { resScale = 1; applyQuality(ch.tier, true); }
        else if (ch && ch.scale) { resScale = ch.scale; resize(true); }
      }
    }
    stats.resolutionScale = resScale;
  }

  return engine;
}
