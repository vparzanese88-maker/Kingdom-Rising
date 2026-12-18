// FX · shared helpers: a private fast RNG (never the simulation's), small math, colour conversion and GLSL chunks.
// Owner: fx. Nothing here allocates per call.
import * as THREE from 'three';

// ── private xorshift RNG (render-only randomness; the simulation's RNG must never be touched from here) ──
let _s = 0x2545f491;
/** uniform [0,1) */
export function rnd() { _s ^= _s << 13; _s ^= _s >>> 17; _s ^= _s << 5; return (_s >>> 0) / 4294967296; }
/** uniform [a,b) */
export function rr(a, b) { return a + (b - a) * rnd(); }
/** uniform [-a,a) */
export function rs(a) { return (rnd() * 2 - 1) * a; }
/** deterministic hash of an integer → [0,1) (stable per-entity variation) */
export function hash1(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export function smoothstep(a, b, x) { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }
/** finite-or-fallback */
export const fin = (v, d) => (typeof v === 'number' && v === v && v !== Infinity && v !== -Infinity ? v : d);
export const TAU = Math.PI * 2;
/**
 * Share of decorative sparkle (announcement glints, welling motes) kept at `dist` metres from the camera. They are
 * sized to read from the god's seat; a camera down in the street would otherwise sit inside the shower and see the
 * near ones as a pepper of bright flecks. 1 from 140 m out, down to SPARKLE_NEAR_KEEP within 45 m.
 */
export const SPARKLE_NEAR_KEEP = 0.2;
export function sparkleKeep(dist) { return dist >= 140 ? 1 : dist <= 45 ? SPARKLE_NEAR_KEEP : SPARKLE_NEAR_KEEP + (1 - SPARKLE_NEAR_KEEP) * smoothstep(45, 140, dist); }

const _c = new THREE.Color();
/** sRGB hex string / number → linear [r,g,b] written into `out` (array of 3). */
export function linearRgb(hex, out) {
  try { _c.set(hex); } catch (e) { _c.set(0xffffff); }
  out[0] = _c.r; out[1] = _c.g; out[2] = _c.b;
  return out;
}
/** new linear colour triple from an sRGB hex (allocation — init time only). */
export const rgb = (hex) => linearRgb(hex, [0, 0, 0]);

/** Value-noise / fbm for fragment shaders (no textures). */
export const GLSL_NOISE = /* glsl */`
float fxHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float fxNoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fxHash(i), fxHash(i + vec2(1.0, 0.0)), f.x), mix(fxHash(i + vec2(0.0, 1.0)), fxHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fxFbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * fxNoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }
`;

/** Tail of every fx fragment shader: tone mapping + output colour space, so effects are right with or without post. */
export const GLSL_OUTPUT = /* glsl */`
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

/** Premultiplied-alpha blending: out = src.rgb + dst·(1 − src.a). A fragment with a = 0 is purely additive. */
export function premultiplied(material) {
  material.transparent = true;
  material.depthWrite = false;
  material.blending = THREE.CustomBlending;
  material.blendEquation = THREE.AddEquation;
  material.blendSrc = THREE.OneFactor;
  material.blendDst = THREE.OneMinusSrcAlphaFactor;
  material.blendSrcAlpha = THREE.OneFactor;
  material.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  return material;
}

/** Marker a vertex shader carries where the engine's fog declarations are spliced in (see createFog). */
export const FOG_PARS = '//#fog-pars';
/** Fragment line applying the per-vertex fog term to a premultiplied colour (in-scatter only where the fragment covers). */
export const GLSL_FOG = 'gl_FragColor.rgb = gl_FragColor.rgb * vFog.a + vFog.rgb * gl_FragColor.a;';
/**
 * The engine's height fog / aerial perspective for hand-written shaders (engine.shared, ARCHITECTURE section 6).
 * `uniforms` are the engine's live uniform objects to merge into a material; `vertex(src)` splices the GLSL in at
 * FOG_PARS and declares `varying vec4 vFog` (rgb in-scattered light, a transmittance) for `vFog = eooFogTerm(worldPos)`.
 * Without an engine fog it yields a no-op, so every shader compiles the same way.
 */
export function createFog(engine) {
  const sh = engine && engine.shared;
  const ok = !!(sh && sh.uniforms && sh.glsl && typeof sh.glsl.pars === 'string' && sh.glsl.pars.includes('eooFogTerm'));
  const pars = (ok ? sh.glsl.pars : 'vec4 eooFogTerm(vec3 wp) { return vec4(0.0, 0.0, 0.0, 1.0); }') + '\nvarying vec4 vFog;\n';
  return { uniforms: ok ? sh.uniforms : {}, vertex(src) { return src.replace(FOG_PARS, pars); } };
}
