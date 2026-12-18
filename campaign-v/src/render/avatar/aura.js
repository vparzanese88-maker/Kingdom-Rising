// What surrounds the god: the nimbus behind the head (with the long rays of an epiphany and the crown of light of a
// level-up) and the bank of cloud the figure stands in. Two draw calls, both plain alpha/additive billboards.
import * as THREE from 'three';
import { ORDER } from './materials.js';

const NOISE = /* glsl */`
float auHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float auNoise(vec2 x) {
  vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(auHash(i), auHash(i + vec2(1.0, 0.0)), f.x), mix(auHash(i + vec2(0.0, 1.0)), auHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float auFbm(vec2 p) { return 0.55 * auNoise(p) + 0.3 * auNoise(p * 2.1 + 5.3) + 0.15 * auNoise(p * 4.3 + 1.7); }
`;

const HALO_VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const HALO_FRAG = /* glsl */`
varying vec2 vUv;
uniform vec3 uColor;
uniform float uTime;
uniform float uHalo;    // the standing nimbus (manifest)
uniform float uRays;    // long rays of the epiphany
uniform float uCrown;   // crown of light (level-up), 0..1
uniform float uCrownT;  // seconds since the level-up
uniform float uNimbus;  // nimbus radius as a fraction of the quad
${NOISE}
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  float a = atan(vUv.y, vUv.x);
  float q = r / uNimbus;
  // nimbus: a soft disc with a brighter rim
  float disc = exp(-q * q * 1.6) * 0.55 + exp(-pow((q - 1.0) / 0.09, 2.0)) * 0.5;
  // rays: uneven, slowly turning, strongest upward
  float bands = auNoise(vec2(a * 7.0 + uTime * 0.05, 1.3)) * 0.6 + auNoise(vec2(a * 19.0 - uTime * 0.08, 7.1)) * 0.4;
  float rays = pow(bands, 2.6) * exp(-r * 3.4) * smoothstep(0.6, 1.4, q) * (0.55 + 0.45 * sin(a));
  // crown of light: twelve spikes standing on the nimbus, and a ring that runs outward once
  float spike = pow(max(0.0, cos(a * 6.0 + 0.2)), 26.0) + 0.45 * pow(max(0.0, cos(a * 12.0 + 0.4)), 40.0);
  float crown = spike * smoothstep(0.85, 1.0, q) * exp(-(q - 1.0) * 1.7) * 1.6 + exp(-q * q * 0.9) * 0.4;
  float wave = exp(-pow((r - (uNimbus + uCrownT * 0.22)) / 0.035, 2.0)) * max(0.0, 1.0 - uCrownT * 0.4);
  float v = disc * uHalo + rays * uRays * 2.6 + (crown + wave * 1.5) * uCrown;
  v *= 1.0 - smoothstep(0.82, 1.0, r);
  gl_FragColor = vec4(uColor * v, 1.0);
}
`;

const MIST_VERT = /* glsl */`
attribute vec4 aPuff;   // xyz: offset from the god's feet (m), w: size (m)
attribute float aSeed;
uniform vec3 uBase;
uniform float uRing;
uniform float uScale;   // the god's stature (fraction of full height): the bank shrinks with it
uniform float uTime;
varying vec2 vUv;
varying float vSeed;
varying float vDepth;
varying float vHigh;
varying float vSteep;
void main() {
  vUv = uv * 2.0 - 1.0;
  vSeed = aSeed;
  float ang = uTime * 0.012 * (0.5 + aSeed) + aSeed * 6.283;
  float c = cos(ang), s = sin(ang);
  vec3 off = vec3(aPuff.x * c - aPuff.z * s, aPuff.y, aPuff.x * s + aPuff.z * c) * vec3(uRing, 1.0, uRing) * uScale;
  vec3 centre = uBase + off;
  vHigh = clamp(aPuff.y / 150.0, 0.0, 1.0);
  // seen from above, a puff lies against the land and reads as a stray fog patch: only puffs seen edge-on, against
  // the sky or the god himself, keep their body
  vec3 toC = centre - cameraPosition;
  vSteep = clamp(-toC.y / max(length(toC), 1.0), 0.0, 1.0);
  vec4 mv = viewMatrix * vec4(centre, 1.0);
  mv.xy += position.xy * aPuff.w * uScale * vec2(1.0, 0.62);
  vDepth = -mv.z / max(uScale, 0.05);
  gl_Position = projectionMatrix * mv;
}
`;
const MIST_FRAG = /* glsl */`
varying vec2 vUv;
varying float vSeed;
varying float vDepth;
varying float vHigh;
varying float vSteep;
uniform vec3 uLit;
uniform vec3 uShade;
uniform float uAlpha;
uniform float uTime;
${NOISE}
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  vec2 p = vUv * 1.6 + vec2(vSeed * 37.0 + uTime * 0.013, vSeed * 11.0);
  float n = auFbm(p);
  float body = smoothstep(1.0, 0.25, r + (n - 0.5) * 0.7);
  float a = body * (0.35 + 0.65 * n) * uAlpha * (1.0 - 0.55 * vHigh);
  a *= smoothstep(60.0, 320.0, vDepth);        // never a wall of fog in the face of a low camera
  a *= 1.0 - 0.8 * smoothstep(0.12, 0.42, vSteep);
  vec3 col = mix(uShade, uLit, clamp(0.45 + 0.5 * vUv.y + (n - 0.5) * 0.5, 0.0, 1.0));
  gl_FragColor = vec4(col, a);
}
`;

/**
 * @param {number} puffs  how many cloud billboards (quality-scaled)
 * @returns {{group: THREE.Group, update: Function, dispose: Function}}
 */
export function createAura(puffs = 26) {
  const group = new THREE.Group();
  group.name = 'god-aura';

  const haloU = { uColor: { value: new THREE.Color(1, 1, 1) }, uTime: { value: 0 }, uHalo: { value: 0 }, uRays: { value: 0 }, uCrown: { value: 0 }, uCrownT: { value: 0 }, uNimbus: { value: 0.12 } };
  const haloMat = new THREE.ShaderMaterial({ vertexShader: HALO_VERT, fragmentShader: HALO_FRAG, uniforms: haloU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  haloMat.userData.eooNoSetup = true;
  const haloGeo = new THREE.PlaneGeometry(2, 2);
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.name = 'god-halo'; halo.frustumCulled = false; halo.renderOrder = ORDER.HALO_BACK; halo.visible = false;
  group.add(halo);

  // the cloud bank: two loose rings of puffs about the legs, a few riding higher
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2);
  geo.setAttribute('position', quad.attributes.position); geo.setAttribute('uv', quad.attributes.uv); geo.setIndex(quad.index);
  const puff = new Float32Array(puffs * 4), seeds = new Float32Array(puffs);
  let seed = 9;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < puffs; i++) {
    const a = (i / puffs) * Math.PI * 2 + rnd() * 0.5, ring = i % 3;
    const rad = ring === 0 ? 70 + rnd() * 50 : ring === 1 ? 150 + rnd() * 70 : 240 + rnd() * 110;
    puff[i * 4] = Math.cos(a) * rad; puff[i * 4 + 2] = Math.sin(a) * rad;
    puff[i * 4 + 1] = ring === 0 ? 30 + rnd() * 95 : 10 + rnd() * 55;
    puff[i * 4 + 3] = (ring === 0 ? 120 : 170) + rnd() * 110;
    seeds[i] = rnd();
  }
  geo.setAttribute('aPuff', new THREE.InstancedBufferAttribute(puff, 4));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  geo.instanceCount = puffs;
  const mistU = { uBase: { value: new THREE.Vector3() }, uTime: { value: 0 }, uLit: { value: new THREE.Color(1, 1, 1) }, uShade: { value: new THREE.Color(0.6, 0.65, 0.75) }, uAlpha: { value: 0 }, uRing: { value: 1 }, uScale: { value: 1 } };
  const mistMat = new THREE.ShaderMaterial({ vertexShader: MIST_VERT, fragmentShader: MIST_FRAG, uniforms: mistU, transparent: true, depthWrite: false, toneMapped: false, fog: false });
  mistMat.userData.eooNoSetup = true;
  const mist = new THREE.Mesh(geo, mistMat);
  mist.name = 'god-mist'; mist.frustumCulled = false; mist.renderOrder = ORDER.MIST;
  group.add(mist);

  const _v = new THREE.Vector3();
  return {
    group,
    /**
     * @param {object} p {camera, head: Vector3 (world), base: Vector3 (world, the god's feet), headSize: metres, scale (stature, 1 = full),
     *   spread (reach of the rays and the crown's ring, 1 = full),
     *   color: THREE.Color, time, halo 0..1, rays 0..1, crown 0..1, crownT seconds, mist 0..1, lit: Color, shade: Color}
     */
    update(p) {
      const show = p.halo > 0.004 || p.rays > 0.004 || p.crown > 0.004;
      halo.visible = show;
      if (show) {
        const size = p.headSize * (p.rays > 0.02 || p.crown > 0.02 ? 16 * (p.spread > 0 ? p.spread : 1) : 7);
        // stand the disc behind the head as the camera sees it
        _v.copy(p.head).sub(p.camera.position);
        const d = _v.length() || 1;
        halo.position.copy(p.head).addScaledVector(_v, (p.headSize * 0.9) / d);
        halo.quaternion.copy(p.camera.quaternion);
        halo.scale.setScalar(size);
        haloU.uNimbus.value = (p.headSize * 1.35) / size;
        haloU.uColor.value.copy(p.color);
        haloU.uTime.value = p.time; haloU.uHalo.value = p.halo; haloU.uRays.value = p.rays; haloU.uCrown.value = p.crown; haloU.uCrownT.value = p.crownT;
      }
      // from high above (the divine view) the bank thins toward a fifth and draws in about the legs
      const ks = p.scale > 0.01 ? p.scale : 1;
      const cp = p.camera.position, up = (cp.y - p.base.y) / ks, far = Math.hypot(cp.x - p.base.x, cp.z - p.base.z) / ks;
      const hi = Math.min(1, Math.max(0, (up - 250) / 350)), fr = Math.min(1, Math.max(0, (far - 2200) / 1800));
      const thin = 1 - 0.8 * Math.max(hi * hi * (3 - 2 * hi), fr * fr * (3 - 2 * fr));
      mist.visible = p.mist * thin > 0.004;
      mistU.uBase.value.copy(p.base); mistU.uTime.value = p.time; mistU.uAlpha.value = p.mist * 0.5 * thin;
      mistU.uRing.value = 1 - 0.35 * hi; mistU.uScale.value = ks;
      mistU.uLit.value.copy(p.lit); mistU.uShade.value.copy(p.shade);
    },
    dispose() {
      if (group.parent) group.parent.remove(group);
      haloGeo.dispose(); haloMat.dispose(); quad.dispose(); geo.dispose(); mistMat.dispose();
    },
  };
}
