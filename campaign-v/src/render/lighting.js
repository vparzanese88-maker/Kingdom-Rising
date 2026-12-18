// LIGHTING — the key light (sun by day, moon by night) with cascaded shadow maps fitted to the orbit camera,
// sky hemisphere light, and image-based lighting prefiltered from the live sky. Owner: engine.
//
// Cascades: N directional lights (three's CSM shader chunk picks one per fragment by view depth). Each cascade is
// a bounding sphere of a slice of the view frustum → rotation-invariant size, snapped to shadow texels → stable.
// The split distances follow the camera's distance to its focus, so resolution tracks what is on screen from a
// 15 m close-up to the 2.5 km god's-eye view. Far cascades refresh every few frames (staggered).
import * as THREE from 'three';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function createLighting(engine, shared, atmo, sky) {
  const { renderer, scene, camera } = engine;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  hemi.name = 'skyLight';
  scene.add(hemi);

  /** @type {THREE.DirectionalLight[]} */
  const lights = [];
  const casc = []; // per cascade: {r, cx, cy, cz, period, valid}
  let mapSize = 2048, stagger = 2, fade = true, frame = 0, forceAll = true;
  const far = [0, 0, 0, 0];
  const lx = new THREE.Vector3(), ly = new THREE.Vector3(), lz = new THREE.Vector3(), fwd = new THREE.Vector3(), cen = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0), ALT = new THREE.Vector3(0, 0, 1);

  // ── per-cascade receiver volumes ──
  // A caster matters to a cascade only if its shadow can land on what that cascade shades: the slice of the view frustum
  // between its split depths. Each cascade keeps that slice as six planes (inward normals) plus the light direction, and
  // `test(x, y, z, r, h)` answers whether a caster (sphere at x,y,z of radius r, standing h metres above the ground)
  // can throw its shadow into the slice: the sphere swept away from the light down to the ground (a capsule) is tested
  // against the planes. A cascade that refreshes only every few frames gets a margin (the camera may turn meanwhile).
  function makeCascade(i) {
    const planes = [];
    for (let k = 0; k < 6; k++) planes.push(new THREE.Plane());
    const c = {
      i, r: 0, x: 0, y: 0, z: 0, valid: false, lo: 0, hi: 1e9, n: 0, f: 1e9, texel: 1, margin: 0, count: 1,
      planes, dx: 0, dy: 1, dz: 0, open: true,
      /** Can a caster (sphere centre x,y,z, radius r, top h m above the ground) shadow anything this cascade shades? */
      test(x, y, z, r, h) {
        if (c.open) return true;
        const L = Math.min(600, Math.max(0, h) / Math.max(c.dy, 0.08)), ex = -c.dx * L, ey = -c.dy * L, ez = -c.dz * L, m = -(r + c.margin);
        for (let k = 0; k < 6; k++) {
          const p = planes[k], nx = p.normal.x, ny = p.normal.y, nz = p.normal.z;
          const d0 = nx * x + ny * y + nz * z + p.constant;
          if (d0 < m && d0 + nx * ex + ny * ey + nz * ez < m) return false;
        }
        return true;
      },
    };
    return c;
  }
  const projView = new THREE.Matrix4(), viewFr = new THREE.Frustum();

  function setQuality(q) {
    const n = clamp(q.cascades | 0, 1, 4);
    mapSize = q.shadowSize; stagger = Math.max(1, q.shadowStagger | 0); fade = n > 1 && q.shadowSoft;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = q.shadowSoft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    while (lights.length > n) { const l = lights.pop(); scene.remove(l.target); scene.remove(l); l.shadow.dispose(); l.dispose(); casc.pop(); }
    while (lights.length < n) {
      const l = new THREE.DirectionalLight(0xffffff, 1);
      l.name = 'key' + lights.length; l.castShadow = true; l.shadow.autoUpdate = false; l.shadow.needsUpdate = true;
      scene.add(l); scene.add(l.target);
      lights.push(l); casc.push(makeCascade(lights.length - 1));
      // between the cascades' shadow renders: let modules hide meshes this cascade cannot see (see engine.shadowCullers)
      const c = casc[casc.length - 1], upd = l.shadow.updateMatrices;
      l.shadow.updateMatrices = function (light) {
        upd.call(this, light);
        const cl = engine.shadowCullers;
        if (cl) for (let k = 0; k < cl.length; k++) cl[k].cull(c.lo, c.hi, c);
      };
    }
    for (const l of lights) {
      if (l.shadow.mapSize.x !== mapSize) { l.shadow.mapSize.set(mapSize, mapSize); if (l.shadow.map) { l.shadow.map.dispose(); l.shadow.map = null; } }
      l.shadow.radius = 1.2;
    }
    shared.setCascades(n, fade);
    for (const m of shared.patched) m.needsUpdate = true; // shadow filter type is baked into the programs
    engine.sun = lights[0];
    forceAll = true;
  }

  /** Fit the cascades to the camera. `D` = camera distance to what it looks at (m). */
  function fitCascades(D) {
    const N = lights.length, dir = atmo.keyDir;
    const maxFar = N === 1 ? clamp(D * 3.2 + 80, 220, 5600) : clamp(D * 22, 520, 5600);
    far[0] = N === 1 ? maxFar : Math.min(maxFar * 0.6, D * 1.45 + 26);
    for (let i = 1; i < N; i++) far[i] = i === N - 1 ? maxFar : far[0] * Math.pow(maxFar / far[0], i / (N - 1));
    shared.csmUniforms.eooCsmFar.value = maxFar;
    const cu = shared.csmUniforms.CSM_cascades.value;
    for (let i = 0; i < N; i++) cu[i].set(i === 0 ? 0 : far[i - 1] / maxFar, far[i] / maxFar);

    // light basis (stable against the camera)
    lz.copy(dir);
    lx.crossVectors(Math.abs(lz.y) > 0.97 ? ALT : UP, lz).normalize();
    ly.crossVectors(lz, lx);
    camera.updateMatrixWorld();
    camera.getWorldDirection(fwd);
    projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    viewFr.setFromProjectionMatrix(projView);
    const camF = fwd.dot(camera.position);
    const th = Math.tan(camera.fov * Math.PI / 360), k2 = th * th * (1 + camera.aspect * camera.aspect);
    const margin = Math.min(4500, 650 / Math.max(dir.y, 0.12));
    // how far (m, horizontally) a ~20 m caster's shadow can reach at this sun height, plus its own height
    const reachL = Math.min(220, 20 * Math.sqrt(Math.max(0, 1 - dir.y * dir.y)) / Math.max(dir.y, 0.09)) + 30;
    for (let i = 0; i < N; i++) {
      const period = i === 0 ? 1 : i === 1 ? stagger : stagger * 2;
      let n = i === 0 ? camera.near : far[i - 1], f = far[i];
      if (fade) { n -= 0.13 * n * n / maxFar; f += 0.13 * f * f / maxFar; }
      const zc = Math.min(f, 0.5 * (n + f) * (1 + k2));
      let r = zc >= f ? f * Math.sqrt(k2) : Math.sqrt((f - zc) * (f - zc) + f * f * k2);
      r = Math.pow(1.07, Math.ceil(Math.log(r) / Math.log(1.07))); // quantised so zooming does not resize every frame
      cen.copy(camera.position).addScaledVector(fwd, zc);
      const c = casc[i], l = lights[i];
      const jumped = !c.valid || Math.abs(cen.x - c.x) + Math.abs(cen.y - c.y) + Math.abs(cen.z - c.z) > c.r * 0.35 || r !== c.r;
      if (!(forceAll || jumped || (frame + i) % period === 0)) continue;
      const texel = 2 * r / mapSize;
      const px = Math.floor(cen.dot(lx) / texel) * texel, py = Math.floor(cen.dot(ly) / texel) * texel, pz = cen.dot(lz);
      cen.set(0, 0, 0).addScaledVector(lx, px).addScaledVector(ly, py).addScaledVector(lz, pz);
      c.x = cen.x; c.y = cen.y; c.z = cen.z; c.r = r; c.valid = true;
      // the camera distances of the casters this cascade needs: its receivers lie between view depth n and f (so camera
      // distance n .. f·√(1+k2)); a caster can throw its shadow onto them from up to `reachL` farther or nearer
      c.lo = n - reachL; c.hi = f * Math.sqrt(1 + k2) + reachL;
      // its receiver volume: the view frustum's four sides, cut at depths n and f
      c.n = n; c.f = f; c.texel = texel; c.count = N; c.dx = dir.x; c.dy = dir.y; c.dz = dir.z;
      for (let k = 0; k < 4; k++) c.planes[k].copy(viewFr.planes[k]);
      c.planes[4].normal.copy(fwd); c.planes[4].constant = -(camF + n);
      c.planes[5].normal.copy(fwd).negate(); c.planes[5].constant = camF + f;
      // slack for what the camera may do before this map is drawn again; a sliver for the sun's own drift
      c.margin = (period > 1 ? 0.3 * r : 0.04 * r) + 2 * texel;
      c.open = false;
      const back = r + margin;
      l.target.position.copy(cen); l.target.updateMatrixWorld();
      l.position.copy(cen).addScaledVector(lz, back); l.updateMatrixWorld();
      const sc = l.shadow.camera;
      sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 1; sc.far = back + r + 60; sc.updateProjectionMatrix();
      l.shadow.normalBias = texel * 1.7;
      l.shadow.bias = -0.6 * texel / sc.far - 0.000004;
      l.shadow.needsUpdate = true;
    }
    forceAll = false; frame++;
    api.firstReach = casc[0] && casc[0].valid ? casc[0].hi : 0;
  }

  // ── image-based lighting from the live sky ──
  const cubeRT = new THREE.WebGLCubeRenderTarget(64, { type: THREE.HalfFloatType, generateMipmaps: false, depthBuffer: false });
  const cubeCam = new THREE.CubeCamera(0.5, 10, cubeRT);
  let pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = [null, null];
  let envCur = 0, envAge = 1e9, envValid = false;
  const sig = { phase: -1, cloud: -1, gloom: -1, dark: -1, fog: -1 };
  function refreshEnv(w) {
    cubeCam.position.copy(camera.position);
    cubeCam.update(renderer, sky.envScene);
    const next = 1 - envCur;
    envRT[next] = pmrem.fromCubemap(cubeRT.texture, envRT[next] || null);
    scene.environment = envRT[next].texture;
    envCur = next; envAge = 0; envValid = true;
    sig.phase = atmo.phase; sig.cloud = w.cloud; sig.gloom = atmo.gloom; sig.dark = w.darkness; sig.fog = w.fog;
  }
  function envStale(w) {
    if (!envValid) return true;
    let dp = Math.abs(atmo.phase - sig.phase); dp = Math.min(dp, 1 - dp);
    // near sunrise and sunset the light changes fastest: refresh more finely there
    const twilight = 1 - Math.min(1, Math.abs(atmo.sunDir.y) * 3);
    return dp > 0.012 - 0.008 * twilight || Math.abs(w.cloud - sig.cloud) > 0.06 || Math.abs(atmo.gloom - sig.gloom) > 0.06 || Math.abs(w.darkness - sig.dark) > 0.04 || Math.abs(w.fog - sig.fog) > 0.08;
  }

  const api = {
    hemi, lights,
    /** Outer reach (m from the camera) of the first shadow cascade: trees beyond it are bucketed apart (vegetation). */
    firstReach: 0,
    setQuality,
    forceShadows() { forceAll = true; },
    invalidateEnv() { envValid = false; },
    /** After a restored WebGL context all GPU-side products must be rebuilt. */
    restore() { pmrem.dispose(); pmrem = new THREE.PMREMGenerator(renderer); envRT[0] = envRT[1] = null; envValid = false; forceAll = true; },
    /** @param rdt real seconds · w smoothed weather · D camera-to-focus distance · flashColor THREE.Color|null · fl flash 0..1 */
    update(rdt, w, D, fl, flashColor) {
      // key light
      const I = atmo.keyIntensity;
      for (const l of lights) { l.color.copy(atmo.keyColor); l.intensity = I; }
      fitCascades(D);
      // sky hemisphere: a third of the sky fill plus the ground bounce (the IBL below adds reflections and the rest of the sky)
      hemi.color.copy(atmo.hemiSky).multiplyScalar(0.35); hemi.groundColor.copy(atmo.hemiGround).multiplyScalar(0.7); hemi.intensity = 1;
      if (flashColor && fl > 0) { hemi.color.r = Math.max(0, hemi.color.r + (flashColor.r - 0.8) * fl * 1.6); hemi.color.g = Math.max(0, hemi.color.g + (flashColor.g - 0.85) * fl * 1.6); hemi.color.b = Math.max(0, hemi.color.b + (flashColor.b - 1) * fl * 1.6); }
      scene.environmentIntensity = 0.5 * atmo.envIntensity;
      // shared uniforms
      const u = shared.uniforms;
      u.uEooSunDir.value.copy(atmo.keyDir);
      u.uEooFogColor.value.copy(atmo.fogColor); u.uEooFogSunColor.value.copy(atmo.fogSunColor);
      u.uEooFog.value.set(atmo.fogDensity, atmo.fogFalloff, engine.seaLevel || 0, atmo.fogAerial);
      u.uEooFog2.value.set(atmo.fogSunPow, 1, 0, 0);
      // environment probe: amortised — at most a few times a second, only when the sky has changed noticeably
      envAge += rdt;
      if ((envAge > 0.3 && envStale(w)) || !envValid) refreshEnv(w);
    },
    dispose() { pmrem.dispose(); cubeRT.dispose(); for (const r of envRT) if (r) r.dispose(); },
  };
  return api;
}
