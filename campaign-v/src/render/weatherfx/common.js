// WEATHER FX — shared pieces: the instanced quad, the engine's fog chunk (with a fallback), terrain height lookup
// for shaders, and small numeric helpers. Owner: vegetation.
import * as THREE from 'three';

export const clamp01 = (v) => (v > 0 ? (v < 1 ? v : 1) : 0);
export const fin = (v, d) => (Number.isFinite(v) ? v : d);
export const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Frame-rate independent approach of `cur` toward `target` (rate in 1/s). */
export const approach = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
/** Positive fractional part, safe for negative input. */
export const fract = (v) => v - Math.floor(v);

/** Deterministic 0..1 sequence for building particle attribute buffers. */
export function rand(seed) {
  let s = (seed | 0) || 1;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * An instanced unit quad (corner in [-1,1]²) with one vec4 per instance filled by `fill(i, out, rnd)`.
 * Returns the geometry; the instance attribute is called `aSeed`.
 */
export function quadInstances(count, seed, fill, dynamic = false) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const data = new Float32Array(count * 4), rnd = rand(seed), tmp = [0, 0, 0, 0];
  for (let i = 0; i < count; i++) { fill(i, tmp, rnd); data.set(tmp, i * 4); }
  const attr = new THREE.InstancedBufferAttribute(data, 4);
  if (dynamic) attr.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aSeed', attr);
  g.instanceCount = count;
  // Particles are positioned entirely in the shader: the mesh is never frustum-culled, so no bounds are needed.
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return g;
}

const FOG_FALLBACK = /* glsl */`
vec4 eooFogTerm(vec3 wp) { return vec4(0.0, 0.0, 0.0, 1.0); }
`;

/**
 * Engine coupling used by every weather shader:
 *   uniforms   the engine's shared uniforms (fog, noise …) or {} when the engine has none
 *   fogPars    GLSL defining `vec4 eooFogTerm(vec3 worldPos)` (rgb in-scatter, a transmittance); usable in vertex shaders
 *   ground     GLSL defining `float wfxGround(vec2 xz)` = terrain height, from the terrain's field texture when it exists,
 *              else a flat fallback height (`uWfxGround.z`, kept at the ground height under the camera focus)
 */
export function createShaderEnv(engine) {
  const sh = engine.shared;
  const hasFog = !!(sh && sh.uniforms && sh.glsl && typeof sh.glsl.pars === 'string' && sh.glsl.pars.includes('eooFogTerm'));
  const uWfxHeight = { value: null };
  const uWfxGround = { value: new THREE.Vector4(1, 0, 0, 0) }; // xy: uv = xz * x + y · z: fallback height · w: 1 when the texture is bound
  const uWfxSea = { value: 0 };
  const groundPars = /* glsl */`
uniform sampler2D uWfxHeight;
uniform vec4 uWfxGround;
uniform float uWfxSea;
float wfxGround(vec2 xz) {
  float h = uWfxGround.z;
  if (uWfxGround.w > 0.5) h = textureLod(uWfxHeight, xz * uWfxGround.x + uWfxGround.y, 0.0).r;
  return h;
}
`;
  // A 1×1 stand-in keeps the sampler valid while the terrain texture does not exist.
  const blank = new THREE.DataTexture(new Float32Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat, THREE.FloatType);
  blank.needsUpdate = true;
  uWfxHeight.value = blank;

  return {
    uniforms: hasFog ? sh.uniforms : {},
    fogPars: hasFog ? sh.glsl.pars : FOG_FALLBACK,
    groundPars,
    groundUniforms: { uWfxHeight, uWfxGround, uWfxSea },
    /** Re-read the terrain texture handle (it may appear later or be rebuilt) and the fallback values. */
    refresh(fallbackY, seaLevel) {
      const ht = engine.terrain && engine.terrain.heightTexture;
      const ok = !!(ht && ht.texture && ht.texture.isTexture && ht.map);
      if (ok) { uWfxHeight.value = ht.texture; uWfxGround.value.set(fin(ht.map.x, 1), fin(ht.map.y, 0), fallbackY, 1); }
      else { uWfxHeight.value = blank; uWfxGround.value.set(1, 0, fallbackY, 0); }
      uWfxSea.value = seaLevel;
    },
    dispose() { blank.dispose(); },
  };
}

/** Shared material options for translucent weather sprites. */
export function spriteMaterial(opts) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, fog: false, toneMapped: false,
    ...opts,
  });
  return m;
}

export function makeMesh(geometry, material, name, order) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
  mesh.castShadow = false; mesh.receiveShadow = false; mesh.renderOrder = order; mesh.visible = false;
  return mesh;
}
