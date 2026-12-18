// Materials for creature slots. Surfaces come from the engine's procedural PBR library through mat() and are
// cloned so each creature TYPE owns a vertex-coloured variant (shared by all its instances). An instance only gets
// private clones while it needs per-instance effects (damage flash, possession tint, death dissolve).
//
// Slot spec (declared by each rig module in `materials`):
//   { lib: 'fur'|'feather'|'scales'|'skin'|'bronze'|'bone'|'obsidian'|'crystal'|'lava'|'bark'|'leaf'|…   library name (kind 'std')
//     kind: 'std' (default) | 'glow' (unlit, vertex-coloured, HDR-boosted: eyes, magma, furnace)
//           | 'lava' (lit dark crust whose vertex colour is the heat: emissive = colour × boost × a flowing noise × a
//             fresnel lift, so magma glows hotter in the cracks and at grazing angles and slowly churns; uLavaTime is one
//             shared uniform (lavaTime) advanced once per frame by the creature manager)
//           | 'flame' (additive, double-sided) | 'ghost' (translucent lit) | 'mist' (soft alpha, double-sided)
//     side: 2 for double-sided, rough, metal, emissive, emissiveIntensity, opacity, boost, flat,
//     envSpec (0..1 scale of the sky reflection: keeps black stone black), rim (true | hex) and warm (hex): the organic
//     fresnel rim and wrapped, warm-shadowed diffuse of organicPatch(), tint and lib (for 'lava': the crust's colour
//     and library surface, default 'lava') }
import * as THREE from 'three';
import { mat, setup } from '../util.js';

/** Clone a library material, keeping any shader patch the engine's library put on it. */
function cloneLib(engine, base) {
  const m = base.clone();
  if (Object.prototype.hasOwnProperty.call(base, 'onBeforeCompile')) {
    m.onBeforeCompile = base.onBeforeCompile;
    if (Object.prototype.hasOwnProperty.call(base, 'customProgramCacheKey')) m.customProgramCacheKey = base.customProgramCacheKey;
  } else setup(engine, m);
  return m;
}

/** The one clock of every lava material (seconds; advanced once per frame by creatures.js). */
export const lavaTime = { value: 0 };

const LAVA_PARS = /* glsl */`
uniform float uLavaTime;
uniform float uLavaBoost;
varying vec3 vLavaP;
float lavaH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float lavaN(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(lavaH(i), lavaH(i + vec3(1.0, 0.0, 0.0)), f.x), mix(lavaH(i + vec3(0.0, 1.0, 0.0)), lavaH(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(lavaH(i + vec3(0.0, 0.0, 1.0)), lavaH(i + vec3(1.0, 0.0, 1.0)), f.x), mix(lavaH(i + vec3(0.0, 1.0, 1.0)), lavaH(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
`;
/**
 * Make a (cloned) standard material a lava surface. The heat lives in the vertex colour: it no longer tints the
 * albedo (a dark crust) but becomes the emission, modulated by two octaves of noise flowing against each other in the
 * body's own space (so the pattern moves with the creature, not through it), the library's lava emissive texture and
 * a fresnel lift. Per-material uniform uLavaBoost (userData.lavaU, copied by clone()) carries flash and death dimming.
 */
function lavaPatch(m, boost) {
  m.userData.lavaU = { value: boost };
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = function (shader, renderer) {
    const self = this && this.isMaterial ? this : m;
    if (prev) prev.call(self, shader, renderer);
    shader.uniforms.uLavaTime = lavaTime;
    shader.uniforms.uLavaBoost = self.userData.lavaU || { value: boost };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLavaP;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n\tvLavaP = transformed;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + LAVA_PARS)
      .replace('#include <color_fragment>', '')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
  {
    vec3 lp = vLavaP * 0.15;
    float lt = uLavaTime;
    float fl = 0.6 * lavaN(lp + vec3(0.0, -lt * 0.09, lt * 0.04)) + 0.4 * lavaN(lp * 2.3 + vec3(lt * 0.07, lt * 0.05, 0.0) + 5.3);
    float tex = clamp(max(max(totalEmissiveRadiance.r, totalEmissiveRadiance.g), totalEmissiveRadiance.b), 0.0, 1.5);
    float fres = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
    #ifdef USE_COLOR
      vec3 heat = vColor.rgb;
    #else
      vec3 heat = vec3(1.0, 0.35, 0.05);
    #endif
    totalEmissiveRadiance = heat * uLavaBoost * (0.55 + 0.6 * fl) * mix(0.6, 1.0, fres) * mix(0.7, 1.2, tex);
  }`);
  };
  m.customProgramCacheKey = function () { return 'eooLava|' + (prevKey ? prevKey.call(this) : ''); };
  return m;
}

/**
 * Opt-in `envSpec` (0..1): scale the environment (sky) reflection of a lit material. A black rough stone under a bright
 * sky otherwise reads pale grey from its 4 % sky sheen alone (material.envMapIntensity is ignored while the scene's
 * environment lights it), so dark basalt needs this to stay dark.
 */
function envSpecPatch(m, k) {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey, K = Number(k).toFixed(3);
  m.onBeforeCompile = function (shader, renderer) {
    if (prev) prev.call(this && this.isMaterial ? this : m, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n\treflectedLight.indirectSpecular *= ' + K + ';');
  };
  m.customProgramCacheKey = function () { return 'eooEnv' + K + '|' + (prevKey ? prevKey.call(this) : ''); };
  return m;
}

/** Night 0..1, shared by every creature material with a rim (advanced once per frame by creatures.js). */
export const creatureNight = { value: 0 };

const WRAP_DIFFUSE = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );';
/**
 * Opt-in organic response for skin, hide, fur and scales (spec flags):
 *   rim: true | hex — a soft fresnel rim of that colour, pow(1 - N·V, 3) × 0.25, tone-mapped and faded out at night;
 *   warm: hex — wrapped diffuse ((N·L + 0.5) / 1.5)² whose shadow side is tinted toward this colour (light scattered
 *   under the skin), so big bodies stop reading as clay or plastic. +1 program per flag set; 0 tris, 0 draws.
 */
function organicPatch(m, spec) {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  const rimC = spec.rim ? new THREE.Color(spec.rim === true ? 0xffdcb4 : spec.rim) : null, warmC = spec.warm !== undefined ? new THREE.Color(spec.warm) : null;
  const v3 = (c) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
  const key = 'eooOrg|' + (rimC ? rimC.getHexString() : '-') + '|' + (warmC ? warmC.getHexString() : '-');
  m.onBeforeCompile = function (shader, renderer) {
    if (prev) prev.call(this && this.isMaterial ? this : m, shader, renderer);
    let fs = shader.fragmentShader;
    if (warmC && fs.includes('#include <lights_physical_pars_fragment>')) {
      const chunk = THREE.ShaderChunk.lights_physical_pars_fragment;
      if (chunk.includes(WRAP_DIFFUSE)) {
        fs = fs.replace('#include <lights_physical_pars_fragment>', chunk.replace(WRAP_DIFFUSE, `{
		float eooNL = dot( geometryNormal, directLight.direction );
		float eooW = saturate( ( eooNL + 0.5 ) / 1.5 ); eooW *= eooW;
		vec3 eooTint = mix( ${v3(warmC)}, vec3( 1.0 ), saturate( eooNL * 2.0 ) );
		reflectedLight.directDiffuse += eooW * eooTint * directLight.color * BRDF_Lambert( material.diffuseColor );
	}`));
      }
    }
    if (rimC) {
      shader.uniforms.uEooNight = creatureNight;
      fs = fs.replace('#include <common>', '#include <common>\nuniform float uEooNight;')
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
	totalEmissiveRadiance += ${v3(rimC)} * pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 3.0 ) * 0.25 * ( 1.0 - uEooNight );`);
    }
    shader.fragmentShader = fs;
  };
  m.customProgramCacheKey = function () { return key + '|' + (prevKey ? prevKey.call(this) : ''); };
  return m;
}

export function makeMaterial(engine, spec) {
  const kind = spec.kind || 'std';
  let m;
  if (kind === 'std') {
    // Everything goes through the library's own options so its albedo / roughness-map normalisation stays intact;
    // the library material is shared and must not be mutated, so each creature type works on a clone.
    const opts = { vertexColors: true, color: spec.tint !== undefined ? spec.tint : 0xffffff };
    if (spec.rough !== undefined) opts.roughness = spec.rough;
    if (spec.metal !== undefined) opts.metalness = spec.metal;
    if (spec.emissive !== undefined) { opts.emissive = spec.emissive; opts.emissiveIntensity = spec.emissiveIntensity === undefined ? 1 : spec.emissiveIntensity; }
    if (spec.side === 2) opts.side = THREE.DoubleSide;
    if (spec.flat) opts.flatShading = true;
    let base = null;
    try { base = mat(engine, spec.lib || 'skin', opts); } catch (e) { base = null; }
    if (!base || !base.isMaterial) { base = new THREE.MeshStandardMaterial({ color: opts.color, roughness: spec.rough === undefined ? 0.8 : spec.rough, metalness: spec.metal || 0 }); }
    m = cloneLib(engine, base);
    m.vertexColors = true;
  } else if (kind === 'lava') {
    let base = null;
    const lib = spec.lib || 'lava';
    const opts = { vertexColors: true, color: spec.tint !== undefined ? spec.tint : 0x2a160e, roughness: spec.rough === undefined ? 0.6 : spec.rough };
    if (lib === 'lava') { opts.emissive = 0xffffff; opts.emissiveIntensity = 1; }
    try { base = mat(engine, lib, opts); } catch (e) { base = null; }
    if (!base || !base.isMaterial) base = new THREE.MeshStandardMaterial({ color: opts.color, roughness: opts.roughness });
    m = cloneLib(engine, base);
    m.vertexColors = true; m.emissive.setRGB(1, 1, 1); m.emissiveIntensity = 1;
    lavaPatch(m, spec.boost === undefined ? 1.6 : spec.boost);
  } else if (kind === 'glow') {
    m = new THREE.MeshBasicMaterial({ vertexColors: true });
    m.color.setScalar(spec.boost === undefined ? 1.6 : spec.boost);
    setup(engine, m);
  } else if (kind === 'flame') {
    m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    m.color.setScalar(spec.boost === undefined ? 1.2 : spec.boost);
    m.opacity = spec.opacity === undefined ? 1 : spec.opacity;
    setup(engine, m);
  } else if (kind === 'ghost') {
    m = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: spec.opacity === undefined ? 0.6 : spec.opacity, roughness: 1, metalness: 0 });
    m.emissive.set(spec.emissive === undefined ? 0x8a9bff : spec.emissive); m.emissiveIntensity = spec.emissiveIntensity === undefined ? 0.6 : spec.emissiveIntensity;
    setup(engine, m);
  } else { // mist
    m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: spec.opacity === undefined ? 0.5 : spec.opacity, depthWrite: false });
    if (spec.additive) m.blending = THREE.AdditiveBlending;
    setup(engine, m);
  }
  if (spec.envSpec !== undefined && (kind === 'std' || kind === 'lava')) envSpecPatch(m, spec.envSpec);
  if ((spec.rim || spec.warm !== undefined) && kind === 'std') organicPatch(m, spec);
  if (spec.side === 2) m.side = THREE.DoubleSide;
  m.userData.creatureKind = kind;
  m.userData.baseOpacity = m.opacity;
  return m;
}

/** Build the shared material array for a prototype, in slot order. */
export function makeMaterials(engine, slotNames, specs) {
  return slotNames.map((n) => makeMaterial(engine, specs[n] || { lib: n }));
}

/** Private copies for one instance (for flash / tint / dissolve). */
export function cloneMaterials(engine, mats) {
  return mats.map((src) => {
    const m = src.clone();
    if (Object.prototype.hasOwnProperty.call(src, 'onBeforeCompile')) {
      m.onBeforeCompile = src.onBeforeCompile;
      if (Object.prototype.hasOwnProperty.call(src, 'customProgramCacheKey')) m.customProgramCacheKey = src.customProgramCacheKey;
    } else setup(engine, m);
    m.userData.creatureKind = src.userData.creatureKind;
    m.userData.baseOpacity = src.userData.baseOpacity;
    return m;
  });
}

export function disposeMaterials(mats) { for (const m of mats) m.dispose(); }
