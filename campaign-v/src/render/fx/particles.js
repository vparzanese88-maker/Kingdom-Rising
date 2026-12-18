// FX · GPU particle system.
// Stateless particles: the CPU only writes a particle once, at birth (position, velocity, lifetime, colours, physics);
// the vertex shader integrates drag, gravity, wind and turbulence in closed form from the particle's age. Two layers,
// each one instanced draw call over a ring buffer: LIT (alpha-blended smoke, dust, water, debris — tinted by the
// scene's light) and GLOW (additive fire, sparks, magic — HDR, feeds the bloom). Oldest particles are overwritten
// when a layer is full, so a catastrophe can never grow the frame cost past the budget.
import * as THREE from 'three';
import { ATLAS_COLS, ATLAS_ROWS } from './atlas.js';
import { rnd, rr, clamp, GLSL_OUTPUT, GLSL_FOG, FOG_PARS, premultiplied } from './common.js';

export const LIT = 0;
export const GLOW = 1;
const STRIDE = 28; // floats per particle

const VERT = /* glsl */`
attribute vec4 a0; // xyz birth position, w birth time
attribute vec4 a1; // xyz velocity, w lifetime
attribute vec4 a2; // colour at birth (rgb HDR, a)
attribute vec4 a3; // colour at death
attribute vec4 a4; // size0, size1, rot0, spin
attribute vec4 a5; // gravity (m/s² down), drag (1/s), wind factor, stretch (> 0 velocity-aligned · < 0 a puff that rests on the ground)
attribute vec4 a6; // atlas cell, fade-in fraction, turbulence (m), glow (0 lit … 1 self-lit)
uniform float uTime;
uniform vec3 uWind;
uniform vec3 uLight;
uniform vec3 uSun;       // direction to the key light (world)
uniform vec2 uGrid;
uniform float uAdditive;
varying vec2 vUv;
varying vec4 vCol;
varying float vShade;
${FOG_PARS}
void main() {
  float age = uTime - a0.w;
  float life = a1.w;
  float u = age / max(life, 1e-4);
  if (life <= 0.0 || u < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float k = max(a5.y, 0.02);
  float e = exp(-k * age);
  float f = (1.0 - e) / k;                 // ∫ e^(−kt)
  float g2 = (age - f) / k;                // displacement of a unit acceleration under drag
  vec3 p = a0.xyz + a1.xyz * f + uWind * (a5.z * (age - f)) + vec3(0.0, -a5.x, 0.0) * g2;
  float seed = fract(sin(dot(a0.xyz, vec3(12.9898, 78.233, 37.719)) + a0.w * 3.7) * 43758.5453);
  float tb = a6.z * min(age, 2.5);
  p += tb * vec3(sin(age * 1.7 + seed * 40.0), 0.5 * sin(age * 1.3 + seed * 23.0), cos(age * 1.9 + seed * 31.0));
  float ease = 1.0 - (1.0 - u) * (1.0 - u);
  float size = mix(a4.x, a4.y, ease);
  // a puff born on the ground swells upward, not into it: keeping its centre above its birth height stops the
  // billboard from being sliced by the terrain along a hard line (there is no scene depth to soften against)
  if (a5.w < 0.0) p.y = max(p.y, a0.y + size * 0.34);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec2 c = position.xy;
  vec2 off;
  if (a5.w > 0.0) {
    // velocity-aligned: stretch the quad along the on-screen direction of travel
    vec3 vel = a1.xyz * e + uWind * (a5.z * (1.0 - e)) + vec3(0.0, -a5.x, 0.0) * f;
    vec3 vv = (modelViewMatrix * vec4(vel, 0.0)).xyz;
    float sp = length(vv.xy);
    vec2 dir = sp > 1e-4 ? vv.xy / sp : vec2(0.0, 1.0);
    float len = size + min(sp * a5.w, size * 14.0);
    off = dir * (c.x * len) + vec2(-dir.y, dir.x) * (c.y * size);
  } else {
    float r = a4.z + a4.w * age;
    float cs = cos(r), sn = sin(r);
    off = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs) * size;
  }
  mv.xy += off;
  gl_Position = projectionMatrix * mv;
  // fake volume: the side of a lit puff that faces the sun is brighter, the far side sinks into its own shadow
  vec2 sv = (viewMatrix * vec4(uSun, 0.0)).xy;
  vShade = dot(off / max(size, 1e-4), sv) * 0.85 * (1.0 - a6.w) * (1.0 - uAdditive);
  float cell = floor(a6.x + 0.5);
  vec2 cxy = vec2(mod(cell, uGrid.x), floor(cell / uGrid.x));
  vUv = (cxy + vec2(position.x + 0.5, 0.5 - position.y)) / uGrid;
  vec4 col = mix(a2, a3, u);
  float env = smoothstep(0.0, max(a6.y, 1e-3), u) * smoothstep(1.0, 0.82, u);
  float dist = -mv.z;
  // dissolve particles the camera is about to fly through
  float nearFade = clamp((dist - size * 0.35) / (size * 0.9 + 1.5), 0.0, 1.0);
  vec3 rgb = col.rgb * mix(uLight, vec3(1.0), a6.w);
  vCol = vec4(rgb, col.a * env * nearFade);
  vFog = eooFogTerm(p);
}
`;
const FRAG = /* glsl */`
uniform sampler2D uMap;
uniform float uAdditive;
varying vec2 vUv;
varying vec4 vCol;
varying float vShade;
varying vec4 vFog;
void main() {
  vec4 t = texture2D(uMap, vUv);
  float a = t.a * vCol.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vCol.rgb * t.rgb * (a * clamp(1.0 + vShade, 0.45, 1.6)), a * (1.0 - uAdditive));
  ${GLSL_FOG}
  ${GLSL_OUTPUT}
}
`;

function makeLayer(capacity, atlas, additive, shared, fog) {
  const data = new Float32Array(capacity * STRIDE);
  const ib = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1);
  ib.setUsage(THREE.DynamicDrawUsage);
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  for (let i = 0; i < 7; i++) geo.setAttribute('a' + i, new THREE.InterleavedBufferAttribute(ib, 4, i * 4));
  geo.instanceCount = 0;
  const mat = premultiplied(new THREE.ShaderMaterial({
    vertexShader: fog.vertex(VERT), fragmentShader: FRAG,
    uniforms: {
      ...fog.uniforms,
      uTime: shared.uTime, uWind: shared.uWind, uLight: shared.uLight, uSun: shared.uSun,
      uGrid: { value: new THREE.Vector2(ATLAS_COLS, ATLAS_ROWS) }, uMap: { value: atlas }, uAdditive: { value: additive ? 1 : 0 },
    },
    depthTest: true, side: THREE.DoubleSide,
  }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = additive ? 31 : 30;
  mesh.matrixAutoUpdate = false;
  return { data, ib, geo, mat, mesh, capacity, head: 0, high: 0, dirtyFrom: -1, dirtyCount: 0, wrapped: false, lifeSum: 0, pressure: 0, throttle: 1, frameSpawn: 0, frameCap: Math.max(64, Math.floor(capacity * 0.04)) };
}

/**
 * @param {THREE.Texture} atlas
 * @param {number} scale  budget multiplier (engine.quality.particles)
 */
export function createParticles(atlas, scale, fog) {
  const s = clamp(scale || 1, 0.2, 3);
  const shared = {
    uTime: { value: 0 }, uWind: { value: new THREE.Vector3() }, uLight: { value: new THREE.Vector3(1, 1, 1) }, uSun: { value: new THREE.Vector3(0.4, 0.8, 0.4) },
  };
  const layers = [makeLayer(Math.round(9000 * s), atlas, false, shared, fog), makeLayer(Math.round(14000 * s), atlas, true, shared, fog)];
  const group = new THREE.Group();
  group.name = 'fx-particles';
  group.add(layers[0].mesh, layers[1].mesh);

  const ps = {
    group, shared, layers,
    /** particles alive right now is not tracked on the CPU; `throttle(layer)` tells emitters to thin out when a layer saturates */
    throttle(layer) { return layers[layer].throttle; },
    /**
     * Spawn one particle from a preset (see presets.js).
     * @param p preset  @param scale size multiplier  @param aMul alpha multiplier  @param tr,tg,tb colour tint
     */
    emit(p, x, y, z, vx, vy, vz, scale = 1, aMul = 1, tr = 1, tg = 1, tb = 1) {
      const L = layers[p.layer];
      if (L.frameSpawn >= L.frameCap) return;
      L.frameSpawn++;
      const i = L.head, o = i * STRIDE, d = L.data;
      const life = rr(p.life[0], p.life[1]);
      const s0 = rr(p.s0[0], p.s0[1]) * scale;
      const br = 1 - p.cv * rnd();
      d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = shared.uTime.value;
      d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life;
      const c0 = p.c0, c1 = p.c1;
      d[o + 8] = c0[0] * br * tr; d[o + 9] = c0[1] * br * tg; d[o + 10] = c0[2] * br * tb; d[o + 11] = c0[3] * aMul;
      d[o + 12] = c1[0] * br * tr; d[o + 13] = c1[1] * br * tg; d[o + 14] = c1[2] * br * tb; d[o + 15] = c1[3] * aMul;
      d[o + 16] = s0; d[o + 17] = s0 * rr(p.grow[0], p.grow[1]);
      d[o + 18] = p.rot ? rnd() * 6.2832 : (rnd() * 2 - 1) * p.tilt; d[o + 19] = rr(p.spin[0], p.spin[1]);
      d[o + 20] = p.grav; d[o + 21] = p.drag; d[o + 22] = p.wind; d[o + 23] = p.ground ? -1 : p.stretch;
      d[o + 24] = p.cells ? p.cells[(rnd() * p.cells.length) | 0] : p.cell; d[o + 25] = p.fadeIn; d[o + 26] = p.turb; d[o + 27] = p.glow;
      if (L.dirtyFrom < 0) L.dirtyFrom = i;
      L.dirtyCount++;
      L.head = i + 1;
      if (L.head >= L.capacity) { L.head = 0; L.wrapped = true; }
      if (L.head > L.high) L.high = L.head;
      L.lifeSum += life;
    },
    /** n particles thrown out in a cone around (dx,dy,dz) (unit) with half-angle `spread` rad and speed in [v0,v1]. */
    burst(p, n, x, y, z, dx, dy, dz, spread, v0, v1, scale = 1, jitter = 0, tr = 1, tg = 1, tb = 1) {
      // build an orthonormal frame around the axis
      let ax = -dz, az = dx;                 // axis × (0,1,0)
      const ay = 0;
      let al = Math.hypot(ax, az);
      if (al < 1e-3) { ax = 1; az = 0; al = 1; }
      ax /= al; az /= al;
      const bx = dy * az - dz * ay, by = dz * ax - dx * az, bz = dx * ay - dy * ax;
      for (let i = 0; i < n; i++) {
        const th = Math.acos(1 - rnd() * (1 - Math.cos(spread))), ph = rnd() * 6.2832;
        const st = Math.sin(th), ct = Math.cos(th), cp = Math.cos(ph) * st, sp = Math.sin(ph) * st;
        const v = rr(v0, v1);
        const ux = dx * ct + ax * cp + bx * sp, uy = dy * ct + ay * cp + by * sp, uz = dz * ct + az * cp + bz * sp;
        ps.emit(p, x + (rnd() - 0.5) * jitter, y + (rnd() - 0.5) * jitter * 0.4, z + (rnd() - 0.5) * jitter, ux * v, uy * v, uz * v, scale, 1, tr, tg, tb);
      }
    },
    /** Kill everything (new game / load). */
    clear() {
      for (const L of layers) { L.data.fill(0); L.head = 0; L.high = 0; L.wrapped = false; L.dirtyFrom = -1; L.dirtyCount = 0; L.lifeSum = 0; L.pressure = 0; L.throttle = 1; L.ib.clearUpdateRanges(); L.ib.needsUpdate = true; L.geo.instanceCount = 0; }
    },
    /** Call at the start of a frame, before any emitter runs. */
    begin(time) { shared.uTime.value = time; },
    /** Call once per frame after all emitters ran: uploads the newly written slice of each ring buffer. */
    flush(rdt) {
      for (const L of layers) {
        if (L.dirtyCount > 0) {
          const from = L.dirtyFrom, n = L.dirtyCount;
          if (from + n <= L.capacity) L.ib.addUpdateRange(from * STRIDE, n * STRIDE);
          else { L.ib.addUpdateRange(from * STRIDE, (L.capacity - from) * STRIDE); L.ib.addUpdateRange(0, (from + n - L.capacity) * STRIDE); }
          L.ib.needsUpdate = true;
          L.dirtyFrom = -1; L.dirtyCount = 0;
        }
        L.geo.instanceCount = L.wrapped ? L.capacity : L.high;
        // steady-state population ≈ Σ lifetimes spawned per second; ease emitters off as it nears capacity
        const perSec = L.lifeSum / Math.max(rdt, 1e-3);
        L.pressure += (perSec / L.capacity - L.pressure) * Math.min(1, rdt * 3);
        L.throttle = L.pressure > 0.75 ? clamp(0.75 / L.pressure, 0.15, 1) : 1;
        L.lifeSum = 0; L.frameSpawn = 0;
      }
    },
    dispose() {
      for (const L of layers) { L.geo.dispose(); L.mat.dispose(); }
      group.removeFromParent();
    },
  };
  return ps;
}

/** Fill in defaults so every preset has every field the emitter reads (keeps emit() branch-free). */
export function preset(o) {
  return {
    layer: GLOW, cell: 0, life: [1, 1], s0: [1, 1], grow: [1, 1], c0: [1, 1, 1, 1], c1: [1, 1, 1, 0], cv: 0, grav: 0, drag: 0.5, wind: 0,
    stretch: 0, ground: false, rot: true, tilt: 0, spin: [0, 0], fadeIn: 0.1, turb: 0, glow: 1, cells: null, ...o,
  };
}
