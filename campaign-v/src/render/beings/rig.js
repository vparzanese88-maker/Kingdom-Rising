// A small skinned-rig kit for the god's animal forms: bones from a flat definition list, one skeleton shared by every
// material channel of the animal, and the divine light — inside each channel's own material, not as a second shell.
//
// Every channel gets a per-rig CLONE of its (shared, cached) library material, patched once with:
//   · a faint tone-mapped fresnel rim in the god's aura colour (glow channels only), dimmed at night, brighter while the
//     form acts — it lights the silhouette of the one body, never the seams between its parts;
//   · the transformation: a light dissolve over the bind pose (EOO_REVEAL, defined only while the body forms or
//     leaves) that discards what has not formed yet, with a bright edge of aura light, plus a whole-body flash.
// All the clones share the uniform objects in `rig.fx`, so forms.js drives every channel (and the shadow) at once.
import * as THREE from 'three';

/** The hero tier of the god's form from the quality preset: 0 Low, 1 Medium, 2 High / Ultra (segment counts). */
export function heroTier(engine) {
  const q = engine && engine.quality && engine.quality.name;
  return q === 'high' || q === 'ultra' ? 2 : q === 'medium' ? 1 : 0;
}

/** Rest gain of the fresnel rim in daylight (× (1 − 0.67·night) in the shader). */
export const AURA_REST = 0.06;

const FX_PARS = /* glsl */`
varying vec3 vEooBind;
uniform vec3 uAuraColor;
uniform vec3 uEdgeColor;
uniform vec3 uFlashColor;
uniform float uAuraGain;
uniform float uAuraBoost;
uniform float uFlash;
uniform float uReveal;
uniform vec4 uRevealAxis;   // xyz: the axis the body forms along (bind pose, model space); w unused
uniform vec3 uRevealSpan;   // x: axis value where it starts · y: 1 / its length · z: noise frequency (1/m)
float eooHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float eooNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(eooHash(i), eooHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(eooHash(i + vec3(0.0, 1.0, 0.0)), eooHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(eooHash(i + vec3(0.0, 0.0, 1.0)), eooHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(eooHash(i + vec3(0.0, 1.0, 1.0)), eooHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
/** 0..1: when this point of the body forms (low first): mostly the axis gradient, broken up by noise */
float eooRevealN(vec3 p) {
  float g = clamp((dot(p, uRevealAxis.xyz) - uRevealSpan.x) * uRevealSpan.y, 0.0, 1.0);
  return eooNoise(p * uRevealSpan.z) * 0.35 + g * 0.65;
}
`;
const FX_FRAG = /* glsl */`
{
  #ifdef EOO_REVEAL
  float eooN = eooRevealN(vEooBind);
  if (eooN > uReveal) discard;
  float eooD = uReveal - eooN, eooE = smoothstep(0.06, 0.0, eooD);
  totalEmissiveRadiance += uEdgeColor * (1.3 * eooE * eooE);                       // a coloured glowing band (keeps its hue)
  totalEmissiveRadiance += uFlashColor * (2.5 * smoothstep(0.014, 0.0, eooD));     // and a thin hot core at the very edge
  #endif
  float eooF = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
  totalEmissiveRadiance += uFlashColor * (uFlash * (0.06 + 1.4 * eooF));           // light held in the body, mostly at its rim
  #ifdef EOO_AURA
  float eooNight = 0.0;
  #ifdef EOO_SHARED
  eooNight = uEooWeather.w;
  #endif
  totalEmissiveRadiance += uAuraColor * (eooF * (uAuraGain * (1.0 - 0.67 * eooNight) + uAuraBoost));
  #endif
}
`;
const DEPTH_FRAG = /* glsl */`
  #ifdef EOO_REVEAL
  if (eooRevealN(vEooBind) > uReveal) discard;
  #endif
`;

function linkUniforms(shader, fx) { for (const k in fx) shader.uniforms[k] = fx[k]; }
function patchVertex(vs) {
  return vs.replace('#include <common>', '#include <common>\nvarying vec3 vEooBind;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvEooBind = position;');
}

const PHYS_KEYS = ['sheen', 'sheenRoughness', 'clearcoat', 'clearcoatRoughness', 'iridescence', 'iridescenceIOR', 'roughness'];
/**
 * A physical copy of a library material (same maps, colour and engine patch) with a surface response the standard
 * model lacks: sheen for fur and down, clearcoat for wet skin and scales, iridescence for a raven's plumage.
 */
function physical(src, o) {
  const p = new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(p, src);
  p.defines = { STANDARD: '', PHYSICAL: '' };
  for (const k of PHYS_KEYS) if (o[k] !== undefined) p[k] = o[k];
  if (o.sheenColor !== undefined) p.sheenColor.set(o.sheenColor);
  if (o.iridescenceThicknessRange) p.iridescenceThicknessRange = o.iridescenceThicknessRange.slice();
  return p;
}
const FLAT_FRAG = /* glsl */`
#ifdef EOO_FLAT
  diffuseColor.rgb = mix(uFlatColor, diffuseColor.rgb, uFlatK);   // a light coat: the painted texture's swirls halved
#endif
`;

/**
 * The rig's clone of a library material, patched for the rim and the dissolve (see the header).
 * surface (optional): physical response {sheen, sheenRoughness, sheenColor, clearcoat, clearcoatRoughness,
 * iridescence, iridescenceIOR, iridescenceThicknessRange, roughness} and/or {flatten (0..1), flatColor}: a light coat's
 * albedo pulled that far toward its plain colour.
 */
function fxMaterial(engine, src, fx, glow, surface) {
  const phys = surface && (surface.sheen || surface.clearcoat || surface.iridescence);
  const m = phys ? physical(src, surface) : src.clone();
  if (!phys && surface && surface.roughness !== undefined) m.roughness = surface.roughness;
  m.name = (src.name || src.type) + '|form';
  const flat = surface && surface.flatten > 0 ? { uFlatK: { value: 1 - surface.flatten }, uFlatColor: { value: new THREE.Color(surface.flatColor !== undefined ? surface.flatColor : src.color) } } : null;
  const surf = src.defines && src.defines.EOO_SURFACE !== undefined ? Number(src.defines.EOO_SURFACE) : 0;
  m.defines = { ...(m.defines || {}), EOO_REVEAL: '' };
  if (glow) m.defines.EOO_AURA = '';
  if (flat) m.defines.EOO_FLAT = '';
  if (m.userData) { delete m.userData.eooSetup; m.userData.eooForm = true; }
  m.onBeforeCompile = (shader) => {
    linkUniforms(shader, fx);
    if (flat) linkUniforms(shader, flat);
    shader.vertexShader = patchVertex(shader.vertexShader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + FX_PARS + (flat ? 'uniform vec3 uFlatColor;\nuniform float uFlatK;\n' : ''))
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + FLAT_FRAG)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FX_FRAG);
  };
  m.customProgramCacheKey = () => 'eooForm2';
  if (engine && engine.setupMaterial) engine.setupMaterial(m, surf > 0 ? { surface: surf } : undefined);
  return m;
}
/** The shadow caster's depth material: dissolves with the body. */
function fxDepth(fx) {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  d.name = 'formDepth';
  d.defines = { EOO_REVEAL: '' };
  d.onBeforeCompile = (shader) => {
    linkUniforms(shader, fx);
    shader.vertexShader = patchVertex(shader.vertexShader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + FX_PARS)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + DEPTH_FRAG);
  };
  d.customProgramCacheKey = () => 'eooFormDepth2';
  return d;
}

export class Rig {
  /**
   * @param {Array<{name:string,parent:number,pos:number[]}>} defs  bind-pose joints in model space (parents before children)
   * @param {{aura:number|string, engine?:Object, axis?:number[], push?:number}} o  aura colour; the engine (to patch
   *   the cloned materials for shadows and fog); the axis the body forms along in the dissolve (default: feet up);
   *   push is accepted and ignored (it was the thickness of the old additive shell)
   */
  constructor(defs, o) {
    this.group = new THREE.Group();
    this.bones = defs.map((d) => { const b = new THREE.Bone(); b.name = d.name; return b; });
    this.rest = defs.map((d) => d.pos);
    defs.forEach((d, i) => {
      const b = this.bones[i], p = d.parent >= 0 ? defs[d.parent].pos : [0, 0, 0];
      b.position.set(d.pos[0] - p[0], d.pos[1] - p[1], d.pos[2] - p[2]);
      (d.parent >= 0 ? this.bones[d.parent] : this.group).add(b);
    });
    this.group.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);
    this.engine = o.engine || null;
    // the dissolve's edge: the god's hue, vivid (a pale aura would burn to plain white); gold for a colourless one.
    // The flash is tinted the same way, so the body never reads as white plaster while it forms.
    const aura = new THREE.Color(o.aura), hsl = aura.getHSL({}), gold = new THREE.Color('#ffc65a');
    const edge = hsl.s < 0.12 ? gold.clone() : new THREE.Color().setHSL(hsl.h, Math.max(0.9, hsl.s), 0.55).lerp(gold, 0.12);
    const flash = new THREE.Color(1, 0.96, 0.85).lerp(edge, 0.7);
    const ax = new THREE.Vector3().fromArray(o.axis || [0, 1, 0]).normalize();
    /** uniforms shared by every channel of this rig (and its shadow): forms.js drives the transformation through them */
    this.fx = {
      uAuraColor: { value: aura }, uEdgeColor: { value: edge }, uFlashColor: { value: flash },
      uAuraGain: { value: AURA_REST }, uAuraBoost: { value: 0 }, uFlash: { value: 0 }, uReveal: { value: 1 },
      uRevealAxis: { value: new THREE.Vector4(ax.x, ax.y, ax.z, 0) }, uRevealSpan: { value: new THREE.Vector3(0, 1, 2.5) },
    };
    this.revealing = true;   // materials are born with EOO_REVEAL (the body forms first); setRevealing(false) once whole
    this.depth = fxDepth(this.fx);
    this.span = [Infinity, -Infinity];
    this.meshes = [];
    this.materials = [];
    this.geometries = [];
  }

  /**
   * Add one material channel. glow: its surface carries the aura rim (skip for fine hair, feathers' undersides, eyes);
   * surface: an optional physical response or light-coat flattening (see fxMaterial).
   */
  add(geometry, material, glow = true, cast = true, surface = null) {
    if (!geometry) return null;
    this.geometries.push(geometry);
    const m = fxMaterial(this.engine, material, this.fx, glow, surface);
    this.materials.push(m);
    const mesh = new THREE.SkinnedMesh(geometry, m);
    mesh.castShadow = cast; mesh.receiveShadow = true; mesh.frustumCulled = false;
    if (cast && this.revealing) mesh.customDepthMaterial = this.depth;
    this.group.add(mesh); mesh.bind(this.skeleton, new THREE.Matrix4());
    this.meshes.push(mesh);
    // the dissolve spans the whole body along its axis (bind pose)
    const P = geometry.attributes.position, a = this.fx.uRevealAxis.value;
    for (let i = 0; i < P.count; i++) {
      const d = P.getX(i) * a.x + P.getY(i) * a.y + P.getZ(i) * a.z;
      if (d < this.span[0]) this.span[0] = d;
      if (d > this.span[1]) this.span[1] = d;
    }
    const len = Math.max(1e-3, this.span[1] - this.span[0]), s = this.fx.uRevealSpan.value;
    s.set(this.span[0], 1 / len, 2.5 / Math.max(0.25, this.size || len));
    return mesh;
  }

  /** Body size (m) the dissolve's noise is scaled to (2.5 cells across it); set by the form before or after add(). */
  setSize(h) { this.size = h; const s = this.fx.uRevealSpan.value; s.z = 2.5 / Math.max(0.25, h); }

  /** Switch the dissolve code on (forming / leaving) or off (whole: it then costs nothing). Recompiles at most once. */
  setRevealing(on) {
    on = !!on;
    if (on === this.revealing) return;
    this.revealing = on;
    for (const m of this.materials) {
      if (on) m.defines.EOO_REVEAL = ''; else delete m.defines.EOO_REVEAL;
      m.needsUpdate = true;
    }
    for (const mesh of this.meshes) mesh.customDepthMaterial = on && mesh.castShadow ? this.depth : undefined;
    if (!on) this.fx.uReveal.value = 1;
  }

  dispose() {
    if (this.group.parent) this.group.parent.remove(this.group);
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.depth.dispose();
    this.skeleton.dispose();
    this.meshes.length = 0; this.geometries.length = 0; this.materials.length = 0;
  }
}
