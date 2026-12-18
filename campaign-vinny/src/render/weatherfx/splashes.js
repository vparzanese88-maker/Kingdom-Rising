// WEATHER FX — rain splashes: short-lived rings and droplet crowns where rain meets the ground or the water around
// the viewer. A fixed ring buffer of instances; each frame a few slots are re-seeded on the CPU (terrain height
// lookup) and only that slice of the buffer is uploaded. Owner: vegetation.
import * as THREE from 'three';
import { quadInstances, spriteMaterial, makeMesh, rand, clamp01 } from './common.js';

const LIFE = 0.34;        // seconds a splash lives
const CLOCK_WRAP = 2048;  // the birth clock wraps here to keep float32 time exact (live splashes simply end)

const VERT = (shEnv) => /* glsl */`
attribute vec4 aSeed;     // xyz world position of the impact · w birth time
uniform vec4 uParams;     // x clock · y opacity · z 1/life · w viewport height (px)
varying vec3 vUvA;        // xy quad uv · z age 0..1
varying vec4 vFog;
varying vec2 vKind;       // x 0 ring / 1 crown · y alpha (life × size compensation)
${shEnv.fogPars}
void main() {
  float age = (uParams.x - aSeed.w) * uParams.z;
  float live = step(0.0, age) * step(age, 1.0);
  float k = fract(aSeed.x * 12.9898 + aSeed.z * 78.233);
  float size = 0.6 + 0.8 * fract(k * 43.7);
  vec3 p = aSeed.xyz;
  vec3 toCam = cameraPosition - p;
  float d = max(length(toCam), 1e-3);
  // keep a splash at least ~1.5 px across so it reads as a flicker at a distance, dimmer in proportion
  float pxPerM = projectionMatrix[1][1] * uParams.w * 0.5 / d;
  vec3 wp;
  float grow;
  if (k < 0.55) {
    // flat ring spreading on the surface
    float rad = (0.03 + 0.17 * sqrt(clamp(age, 0.0, 1.0))) * size;
    grow = clamp(0.8 / max(rad * pxPerM, 1e-4), 1.0, 2.5);
    wp = p + vec3(position.x, 0.0, position.y) * rad * grow;
    vKind.x = 0.0;
  } else {
    // droplet crown: an upright billboard that jumps and falls back
    vec2 fl = normalize(vec2(toCam.z, -toCam.x) + 1e-5);
    float h = (0.05 + 0.12 * sin(clamp(age, 0.0, 1.0) * 3.14159)) * size;
    float w = (0.035 + 0.05 * age) * size;
    grow = clamp(0.8 / max(w * pxPerM, 1e-4), 1.0, 2.5);
    wp = p + vec3(fl.x, 0.0, fl.y) * (position.x * w * grow) + vec3(0.0, (position.y * 0.5 + 0.5) * h * grow, 0.0);
    vKind.x = 1.0;
  }
  wp = mix(p, wp, live);
  vUvA = vec3(position.xy, age);
  vFog = eooFogTerm(p);
  vKind.y = live / (grow * grow);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const FRAG = /* glsl */`
uniform vec3 uColor;
uniform vec4 uParams;
varying vec3 vUvA;
varying vec4 vFog;
varying vec2 vKind;
void main() {
  float age = vUvA.z, a;
  if (vKind.x < 0.5) {
    float r = length(vUvA.xy);
    a = smoothstep(0.55, 0.82, r) * (1.0 - smoothstep(0.86, 1.0, r)) * (1.0 - age);
  } else {
    // a few droplets fanning out: a parabola-shaped crown with gaps
    float x = vUvA.x, y = vUvA.y * 0.5 + 0.5;
    float crown = 1.0 - smoothstep(0.0, 0.35, abs(y - (0.25 + 0.75 * x * x)));
    float gaps = 0.45 + 0.55 * step(0.2, fract(x * 3.0 + 0.5));
    a = crown * gaps * (1.0 - smoothstep(0.75, 1.0, abs(x))) * (1.0 - age * age);
  }
  a *= uParams.y * vKind.y;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor * vFog.a + vFog.rgb, a);
}
`;

export function createSplashes(shEnv, parent, order) {
  const MAX = 900;
  const uniforms = {
    ...shEnv.uniforms,
    uParams: { value: new THREE.Vector4(0, 1, 1 / LIFE, 1080) },
    uColor: { value: new THREE.Color(1, 1, 1) },
  };
  const material = spriteMaterial({ uniforms, vertexShader: VERT(shEnv), fragmentShader: FRAG });
  const geometry = quadInstances(MAX, 77, (i, out) => { out[0] = 0; out[1] = -1e4; out[2] = 0; out[3] = -1e3; }, true);
  const attr = geometry.getAttribute('aSeed'), data = attr.array;
  const mesh = makeMesh(geometry, material, 'weather:splashes', order);
  parent.add(mesh);
  const rnd = rand(4242);
  let clock = 0, head = 0, debt = 0, pool = MAX, idle = 0;

  function clear() { for (let i = 0; i < MAX; i++) data[i * 4 + 3] = -1e3; attr.clearUpdateRanges(); attr.needsUpdate = true; }

  return {
    mesh,
    /**
     * @param {number} dt
     * @param {object} view     {cam, dir, dist, viewportH, groundAt, seaLevel}
     * @param {number} rain     0..1
     * @param {number} quality  engine.quality.particles
     */
    update(dt, view, rain, quality) {
      clock += dt;
      if (clock > CLOCK_WRAP) { clock -= CLOCK_WRAP; clear(); }
      const gx = view.cam.x + view.dir.x * Math.min(view.dist, 10), gz = view.cam.z + view.dir.z * Math.min(view.dist, 10);
      const ground = Math.max(view.groundAt(gx, gz), view.seaLevel);
      const above = view.cam.y - ground;
      // splashes are a close-range detail: fade them out as the camera rises
      // (from higher up, a splash enlarged to stay a pixel wide reads as a field of white rings, not as rain)
      const want = clamp01(rain * 1.4) * clamp01(1 - (above - 18) / 32);
      if (want <= 0.01) {
        debt = 0;
        idle += dt;
        if (idle > LIFE) mesh.visible = false;
        uniforms.uParams.value.x = clock;
        return;
      }
      idle = 0;
      mesh.visible = true;
      pool = Math.max(60, Math.min(MAX, Math.round(520 * Math.min(1.5, Math.max(0.2, quality)))));
      geometry.instanceCount = pool;
      if (head >= pool) head = 0;
      debt += (pool / LIFE) * want * dt;
      let n = Math.min(48, Math.floor(debt));
      debt -= n;
      if (debt > 48) debt = 0;
      const radius = 5 + Math.min(26, above * 0.8 + 9);
      attr.clearUpdateRanges();
      const start = head;
      for (let i = 0; i < n; i++) {
        const a = rnd() * 6.2831853, rr = radius * Math.pow(rnd(), 0.62);
        const x = gx + Math.cos(a) * rr, z = gz + Math.sin(a) * rr;
        const o = head * 4;
        data[o] = x; data[o + 1] = Math.max(view.groundAt(x, z), view.seaLevel) + 0.03; data[o + 2] = z;
        data[o + 3] = clock - rnd() * dt; // spread births inside the frame
        head = head + 1 >= pool ? 0 : head + 1;
      }
      if (n > 0) {
        if (head > start) attr.addUpdateRange(start * 4, (head - start) * 4);
        else { attr.addUpdateRange(start * 4, (pool - start) * 4); if (head > 0) attr.addUpdateRange(0, head * 4); }
        attr.needsUpdate = true;
      }
      uniforms.uParams.value.x = clock; uniforms.uParams.value.w = view.viewportH;
    },
    setLook(color, opacity) { uniforms.uColor.value.copy(color); uniforms.uParams.value.y = opacity; },
    reset() { clear(); debt = 0; mesh.visible = false; },
    dispose() { parent.remove(mesh); geometry.dispose(); material.dispose(); },
  };
}
