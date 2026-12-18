// FX · hearth fires: the live flames of the buildings (the great hearth, braziers, signal fires, the lighthouse lantern,
// torch-bearing statues). The structure models only mark where a fire burns (Kit.flame → structures.fires()); here
// every flame in reach is drawn as layered, soft, additive flame tongues (one instanced draw for all of them) whose
// shape and colour come from scrolling noise: a white-yellow heart, orange body and deep red licking tips that flicker
// and lean in the wind, with a faint halo round the heart. Embers rise from them through the GPU particles, a thin
// smoke from the great hearth, and by night the firelight falls on the ground and walls around it:
//   · 'medium' and up: a request to the pooled point lights (fx/lights.js; unshadowed, so no extra shadow pass) plus
//     a soft multiplied pool of light on the ground (decals STYLE.LIGHT);
//   · 'low': only the pool on the ground (no extra light in the shaders).
// Cost: one draw call for every flame (5 quads = 10 triangles each, at most MAX_FLAMES; drawn in a single pass although
// double-sided), one call per lit hearth pool (≤ MAX_POOLS, night only, ~1.5 k triangles each, only for hearths in view
// within POOL_REACH), and a few particles a second.
import * as THREE from 'three';
import { STYLE } from './decals.js';
import { P } from './presets.js';
import { rr, rs, clamp, clamp01, smoothstep, GLSL_NOISE, GLSL_OUTPUT, GLSL_FOG, FOG_PARS, premultiplied } from './common.js';

export const MAX_FLAMES = 96;
export const MAX_POOLS = 3;
/** Ground pools of firelight: full strength out to POOL_REACH[0] m from the eye, gone at POOL_REACH[1] (pure fade). */
export const POOL_REACH = [420, 620];
export function poolFade(d) { return 1 - smoothstep(POOL_REACH[0], POOL_REACH[1], d); }
/**
 * Brightness of the flames (pure): by day the eye is stopped down to the sun and the fire reads dimmer; at night the
 * grade's exposure is opened up several times, and a flame left at its daytime level burns out to a pale peach-white
 * after the filmic tone map. The gain is divided by the exposure above 1, so the body stays a saturated orange and only
 * the heart reaches white. night 0..1, exposure: engine.env.exposure.
 */
export function flameGain(night, exposure) {
  const e = Number.isFinite(exposure) && exposure > 1 ? exposure : 1;
  return (1.4 - 0.95 * smoothstep(0.15, 0.85, night)) / Math.pow(e, 0.85);
}
/** Kinds of flame (render/structures/kit.js FLAME). */
const HEARTH = 0;

/**
 * Tongues of one flame: [x offset (× flame width), width, height, phase, heat bias, halo]. A tall main body, a hotter
 * narrow core, two shorter side licks, and a halo quad (the soft glow of the heart).
 */
export const TONGUES = [
  [0, 1.0, 1.0, 0.13, 0, 0],
  [-0.26, 0.62, 0.7, 0.47, -0.05, 0],
  [0.28, 0.58, 0.64, 0.79, -0.05, 0],
  [0.02, 0.5, 0.62, 0.31, 0.32, 0],
  [0, 1, 1, 0, 0, 1],
];

/**
 * How far from the camera (m) a flame of this kind and height is drawn (embers and light within shorter reaches).
 * The great hearth reads from the divine views as a glowing spark at the city's heart; a brazier only from the street.
 */
export function flameReach(kind, size) {
  return kind === HEARTH ? 2600 : clamp(140 + size * 160, 160, 1400);
}

/**
 * Firelight of a flame at night (pure): {intensity (candela, pool light), range (m), pool (ground pool radius, m)}.
 * The great hearth lights the ground and the walls round it out to ~22 m; a brazier a few metres.
 */
export function firelight(kind, size) {
  const s = Math.max(0.2, size);
  if (kind === HEARTH) return { intensity: 3 * s * s, range: 18 + s * 3, pool: 14 + s * 3 };
  return { intensity: 4 * s * s, range: 4 + s * 5, pool: 0 };
}

/** Flicker of the firelight (0.7 .. 1.15), from time t (s) and the flame's seed: the sum of a few unrelated sines. */
export function flicker(t, seed) {
  const p = seed * 40;
  return 0.93 + 0.11 * Math.sin(t * 8.3 + p) + 0.07 * Math.sin(t * 13.7 + p * 1.7) + 0.04 * Math.sin(t * 21.1 + p * 2.3);
}

const VERT = /* glsl */`
attribute vec4 aT;   // tongue: x offset, width, height, phase
attribute vec2 aU;   // heat bias, halo
attribute vec4 iA;   // base x, y, z, height of the flame (m)
attribute vec4 iB;   // seed, kind, strength (0..1), minimum height on screen (px)
uniform float uTime;
uniform vec3 uWind;
uniform float uViewH;
varying vec2 vUv;
varying vec3 vInfo;
varying float vHalo;
${FOG_PARS}
void main() {
  vec3 base = iA.xyz;
  vec3 toCam = cameraPosition - base;
  float dist = max(length(toCam), 1e-3);
  vec3 V = toCam / dist;
  // never smaller than a few pixels: from the god's height the great hearth stays a live spark at the city's heart
  float pxPerM = projectionMatrix[1][1] * uViewH * 0.5 / dist;
  float S = max(iA.w, iB.w / max(pxPerM, 1e-4));
  float seed = iB.x;
  // up axis: the world's up, leaning toward the screen's up as the eye looks down on the fire
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float down = clamp(V.y, 0.0, 1.0);
  vec3 ax = normalize(mix(vec3(0.0, 1.0, 0.0), camUp, down * down * 0.85));
  vec3 rt = cross(ax, V);
  float rl = length(rt);
  rt = rl > 1e-4 ? rt / rl : vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec2 c = position.xy; // x -0.5 .. 0.5, y 0 .. 1
  vec3 p;
  if (aU.y > 0.5) {
    vec3 up2 = normalize(cross(V, rt));
    p = base + ax * S * 0.3 + (rt * c.x + up2 * (c.y - 0.5)) * S * 2.4;
  } else {
    float ph = aT.w * 6.2831 + seed * 40.0, t = uTime;
    float fl = 1.0 + 0.16 * sin(t * 8.3 + ph) + 0.09 * sin(t * 13.7 + ph * 1.7) + 0.05 * sin(t * 21.0 + ph * 2.3);
    float h = S * aT.z * fl;
    float w = S * 0.5 * aT.y * (1.0 + 0.08 * sin(t * 6.1 + ph * 1.3));
    float sway = (sin(t * 3.1 + ph) * 0.1 + sin(t * 5.3 + ph * 0.7) * 0.05) * c.y * c.y;
    p = base + rt * (c.x * w + aT.x * S * 0.5 + sway * S) + ax * c.y * h * mix(1.0, 0.8, down);
    vec3 wd = vec3(uWind.x, 0.0, uWind.z);
    float ws = length(wd);
    if (ws > 1e-3) p += (wd / ws) * min(ws / 14.0, 0.7) * c.y * c.y * h * 0.55;
  }
  // brought a little toward the eye, so the logs and the rim of the bowl do not slice the fire
  p += V * S * 0.28;
  vUv = vec2(c.x * 2.0, c.y);
  vInfo = vec3(seed * 13.0 + aT.w * 7.0, aU.x, iB.z);
  vHalo = aU.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vFog = eooFogTerm(p);
}
`;

const FRAG = /* glsl */`
uniform float uTime;
uniform float uGain;
uniform float uOcc;
varying vec2 vUv;
varying vec3 vInfo;
varying float vHalo;
varying vec4 vFog;
${GLSL_NOISE}
void main() {
  float seed = vInfo.x;
  vec3 col;
  float occ = 0.0;
  if (vHalo > 0.5) {
    vec2 q = vec2(vUv.x, vUv.y * 2.0 - 1.0);
    float r2 = dot(q, q);
    float I = exp(-r2 * 5.0) * (1.0 - smoothstep(0.55, 1.0, r2)) * (0.9 + 0.1 * sin(uTime * 9.0 + seed * 3.0));
    col = vec3(1.0, 0.38, 0.08) * I * 0.16;
  } else {
    float y = vUv.y, x = vUv.x, t = uTime;
    // two noises rising through the flame: the slow one bends the body, the quick one tears licks off its edges
    float n = fxFbm(vec2(x * 1.3 + seed, y * 1.9 - t * 2.4) * 1.6);
    float n2 = fxNoise(vec2(x * 3.1 - seed * 0.7, y * 4.7 - t * 4.3));
    float xd = x + (n - 0.5) * 1.1 * y + (n2 - 0.5) * 0.35 * y;
    // a teardrop, widest a fifth of the way up, narrowing to a ragged point
    float prof = pow(clamp(1.0 - y, 0.0, 1.0), 0.75) * (0.5 + 0.5 * smoothstep(0.0, 0.25, y));
    float body = 1.0 - smoothstep(prof * 0.3, prof * 0.95 + 0.02, abs(xd));
    float tip = 1.0 - smoothstep(0.4, 1.0, y + (n - 0.5) * 0.6 + (n2 - 0.5) * 0.25);
    float I = body * tip * smoothstep(0.0, 0.08, y);
    float heat = clamp(I * (1.2 - y) + vInfo.y * I, 0.0, 1.0);
    col = mix(vec3(0.5, 0.035, 0.006), vec3(1.0, 0.27, 0.03), smoothstep(0.04, 0.32, heat));
    col = mix(col, vec3(1.0, 0.6, 0.15), smoothstep(0.4, 0.75, heat));
    col = mix(col, vec3(1.0, 0.9, 0.66), smoothstep(0.84, 1.0, heat));
    // the cooler outer flame keeps some brightness of its own, so the red-orange tips still read beside the hot heart
    col *= I * (0.45 + 0.85 * heat);
    // the body hides a little of what is behind it: added onto a grey moonlit ground (and through the filmic tone map)
    // a purely additive flame reads as pale peach; this keeps its own orange and red
    occ = uOcc * I * (1.0 - 0.6 * heat);
  }
  col *= uGain * vInfo.z;
  occ *= vInfo.z;
  if (max(col.r, max(col.g, col.b)) < 0.0015) discard;
  gl_FragColor = vec4(col, occ);
  ${GLSL_FOG}
  ${GLSL_OUTPUT}
}
`;

function buildGeometry() {
  const nT = TONGUES.length;
  const pos = new Float32Array(nT * 4 * 3), at = new Float32Array(nT * 4 * 4), au = new Float32Array(nT * 4 * 2), idx = [];
  const corners = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]];
  for (let i = 0; i < nT; i++) {
    const T = TONGUES[i];
    for (let k = 0; k < 4; k++) {
      const v = i * 4 + k;
      pos[v * 3] = corners[k][0]; pos[v * 3 + 1] = corners[k][1]; pos[v * 3 + 2] = 0;
      at[v * 4] = T[0]; at[v * 4 + 1] = T[1]; at[v * 4 + 2] = T[2]; at[v * 4 + 3] = T[3];
      au[v * 2] = T[4]; au[v * 2 + 1] = T[5];
    }
    const b = i * 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aT', new THREE.BufferAttribute(at, 4));
  g.setAttribute('aU', new THREE.BufferAttribute(au, 2));
  g.setIndex(idx);
  const iA = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLAMES * 4), 4), iB = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLAMES * 4), 4);
  iA.setUsage(THREE.DynamicDrawUsage); iB.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iA', iA); g.setAttribute('iB', iB);
  g.instanceCount = 0;
  return g;
}

export function createHearths(F) {
  const { game, engine, ps, lights, decals } = F;
  const geo = buildGeometry();
  const uniforms = { ...F.fog.uniforms, uTime: { value: 0 }, uWind: ps.shared.uWind, uViewH: { value: 720 }, uGain: { value: 1 }, uOcc: { value: 0.3 } };
  const material = premultiplied(new THREE.ShaderMaterial({ vertexShader: F.fog.vertex(VERT), fragmentShader: FRAG, uniforms, side: THREE.DoubleSide, depthTest: true }));
  material.name = 'fx-hearth-flames';
  material.forceSinglePass = true; // additive and unlit: the back-then-front second pass of a double-sided material buys nothing
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'fx-hearths';
  mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 32; mesh.visible = false;
  F.root.add(mesh);

  const list = new Float32Array(MAX_FLAMES * 6);
  const acc = new Float32Array(MAX_FLAMES * 2);   // ember and smoke emission remainders, per slot
  const pools = [];                                // ground pools of light for the nearest hearths at night
  const stats = { flames: 0, hearths: 0, lightRequests: 0, pools: 0 };
  const cand = new Float32Array(MAX_FLAMES * 2);   // hearths that may lay a pool this frame: [index, distance]
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), sphere = new THREE.Sphere();
  const iA = geo.attributes.iA.array, iB = geo.attributes.iB.array;
  let t = 0;
  const reach = flameReach;

  function update() {
    const st = game.structures;
    const dt = F.rdt;
    t += dt;
    uniforms.uTime.value = t;
    uniforms.uViewH.value = F.viewHeight();
    const night = F.night, q = (engine.quality && engine.quality.name) || 'medium', low = q === 'low';
    // by day the eye is stopped down to the sun: the same fire reads dimmer; at night it must not burn out to white
    uniforms.uGain.value = flameGain(night, engine.env && engine.env.exposure);
    uniforms.uOcc.value = 0.3 + 0.5 * smoothstep(0.15, 0.85, night);
    const n = st && st.fires ? st.fires(list, MAX_FLAMES, F.cam.x, F.cam.y, F.cam.z, reach) : 0;
    let hearths = 0, lit = 0, poolN = 0, nc = 0;
    const cam = engine.camera;
    if (cam && night > 0.02) { pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(pv); }
    for (let i = 0; i < n; i++) {
      const o = i * 6, x = list[o], y = list[o + 1], z = list[o + 2], size = list[o + 3], kind = list[o + 4], seed = list[o + 5];
      const d = Math.hypot(x - F.cam.x, y - F.cam.y, z - F.cam.z), R = reach(kind, size);
      // fade out over the last fifth of the reach
      const str = clamp01((R - d) / (R * 0.2));
      iA[i * 4] = x; iA[i * 4 + 1] = y; iA[i * 4 + 2] = z; iA[i * 4 + 3] = size;
      iB[i * 4] = seed; iB[i * 4 + 1] = kind; iB[i * 4 + 2] = str; iB[i * 4 + 3] = kind === HEARTH ? 5 : 1.5;
      if (kind === HEARTH) hearths++;
      // embers drifting up (and a thin smoke from a great hearth), only where they can be seen
      const lod = F.lod(x, z), near = d < (kind === HEARTH ? 700 : 160);
      if (near && lod > 0) {
        const far = Math.min(F.far(x, z), 3), k = str * lod * F.quality;
        const ne = F.take(acc, i * 2, (kind === HEARTH ? 7 : 0.9 * size) * k, 4);
        for (let e = 0; e < ne; e++) ps.emit(P.EMBER, x + rs(size * 0.18), y + size * rr(0.15, 0.5), z + rs(size * 0.18), rs(0.5), rr(1.2, 2.6), rs(0.5), (kind === HEARTH ? 0.32 : 0.18) * far);
        if (kind === HEARTH) {
          const ns = F.take(acc, i * 2 + 1, 0.7 * k, 2);
          for (let e = 0; e < ns; e++) ps.emit(P.SMOKE, x + rs(0.4), y + size * 0.9, z + rs(0.4), rs(0.3), rr(1, 2), rs(0.3), 0.35 * far, 0.22);
        }
      }
      // firelight after dark
      if (night > 0.02 && str > 0) {
        const L = firelight(kind, size), fl = flicker(t, seed);
        if (!low && d < 900) { lights.add(x, y + size * 0.55, z, 1.0, 0.5, 0.18, L.intensity * fl * str, L.range); lit++; }
        // a ground pool only where it can be seen: in view and near enough to matter (a far rival village's hearth
        // would cost a draw for a few pixels)
        if (kind === HEARTH && L.pool > 0 && d < POOL_REACH[1]) {
          sphere.center.set(x, y, z); sphere.radius = L.pool + 4;
          if (!cam || frustum.intersectsSphere(sphere)) { cand[nc * 2] = i; cand[nc * 2 + 1] = d; nc++; }
        }
      }
    }
    // the nearest few hearths in view lay their pools
    for (; poolN < MAX_POOLS && nc > 0; poolN++) {
      let b = 0;
      for (let k = 1; k < nc; k++) if (cand[k * 2 + 1] < cand[b * 2 + 1]) b = k;
      const i = cand[b * 2], d = cand[b * 2 + 1];
      nc--; cand[b * 2] = cand[nc * 2]; cand[b * 2 + 1] = cand[nc * 2 + 1];
      const o = i * 6, x = list[o], z = list[o + 2], size = list[o + 3], kind = list[o + 4], seed = list[o + 5];
      const L = firelight(kind, size), fl = flicker(t, seed), R = reach(kind, size), str = clamp01((R - d) / (R * 0.2));
      let p = pools[poolN];
      if (!p) { p = pools[poolN] = decals.acquire(STYLE.LIGHT, 21); if (p.mesh) p.mesh.name = 'fx-hearth-pool'; }
      p.place(x, z, L.pool, F.lift(x, z) + 0.05);
      p.color(1.0, 0.43, 0.13);
      p.params(0.4, 0.1, 0.08, 0);
      // the pool carries all of the firelight at 'low'; above it the point light lights ground and walls as well
      p.alpha((low ? 2.6 : 0.9) * smoothstep(0.05, 0.6, night) * str * fl * poolFade(d));
    }
    for (let i = poolN; i < pools.length; i++) pools[i].alpha(0);
    geo.instanceCount = n;
    mesh.visible = n > 0;
    if (n > 0) { geo.attributes.iA.clearUpdateRanges(); geo.attributes.iB.clearUpdateRanges(); geo.attributes.iA.addUpdateRange(0, n * 4); geo.attributes.iB.addUpdateRange(0, n * 4); geo.attributes.iA.needsUpdate = true; geo.attributes.iB.needsUpdate = true; }
    stats.flames = n; stats.hearths = hearths; stats.lightRequests = lit; stats.pools = poolN;
  }

  function release(p) { if (p.mesh) p.mesh.name = ''; decals.release(p); }

  return {
    update, stats, material,
    reset() { acc.fill(0); for (const p of pools) release(p); pools.length = 0; geo.instanceCount = 0; mesh.visible = false; },
    dispose() { for (const p of pools) release(p); pools.length = 0; mesh.removeFromParent(); geo.dispose(); material.dispose(); },
  };
}

