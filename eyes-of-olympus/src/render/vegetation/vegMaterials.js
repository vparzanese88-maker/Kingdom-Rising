// Materials for everything that grows: one shader patch shared by bark, leaf cards, far canopies, bushes and stumps.
//
// The patch (installed BEFORE the engine's setup(), which chains it) adds to a MeshStandardMaterial / MeshDepthMaterial:
//   vertex    · per-instance LOD band: an instance is drawn only while uVegBand.x ≤ distance(instance, camera) < uVegBand.y,
//               so neighbouring LOD meshes hand over per tree, exactly, with no CPU work per frame
//             · optional thinning of far instances (uVegBand.z = share kept beyond uVegBand.w metres) and a soft far
//               edge (uVegFade) for ground cover, which also sinks under snow
//             · wind: the whole plant leans with slow travelling gusts, twigs and leaves flutter (aSway weights)
//             · leafless instances (aInst.y ≈ 0) drop their leaf geometry
//   fragment  · seasonal recolouring of leaves per tree (uVegHueA/B, uVegSeason), leaf drop through the alpha cut-off,
//               charring and flickering embers on burning trees, snow on upward faces, crystal glow
// Per-instance attribute aInst = (random 0..1, leaf amount 0..1, char 0..1, embers 0..1).
import * as THREE from 'three';
import { mat, setup } from '../util.js';

const VERT_PARS = /* glsl */`
attribute vec4 aInst;
attribute vec4 aSway;
uniform vec3 uVegCam;
uniform vec4 uVegWind;
uniform vec4 uVegBand;
uniform vec4 uVegEnv;
uniform float uVegFade;
varying vec4 vVegInst;
varying vec4 vVegMisc;
varying vec3 vVegPos;
`;

const VERT_MAIN = /* glsl */`
#ifdef USE_INSTANCING
{
  vec3 vegO = instanceMatrix[3].xyz;
  float vegD = distance(vegO, uVegCam);
  // uVegFade = 1 / metres over which instances shrink away before the band's far edge (huge = hard hand-over)
  float vegVis = step(uVegBand.x, vegD) * clamp((uVegBand.y - vegD) * uVegFade, 0.0, 1.0);
  #ifdef VEG_GROUND
    vegVis *= 1.0 - 0.85 * uVegEnv.x; // ground cover sinks under settling snow
  #endif
  vegVis *= step(fract(aInst.x * 57.31), mix(1.0, uVegBand.z, smoothstep(uVegBand.w, uVegBand.w * 2.0, vegD)));
  float vegLeafV = step(0.4, aSway.w), vegSolidV = step(0.2, aSway.w) * (1.0 - step(0.75, aSway.w));
  vegVis *= mix(1.0, step(0.02, aInst.y), vegLeafV);
  float vegS = sqrt(max(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), 1e-8));
  float vegT = uVegWind.w, vegPh = aInst.x * 6.2831;
  float vegGust = 0.55 + 0.45 * sin(dot(vegO.xz, uVegWind.xy) * 0.035 - vegT * 1.1 + vegPh * 0.3) + 0.22 * sin(vegT * 2.3 + vegPh);
  vec3 vegW = vec3(uVegWind.x, 0.0, uVegWind.y) * (vegGust * uVegWind.z * aSway.x);
  float vegFp = vegT * 3.1 + aSway.z * 6.2831 + vegPh;
  vegW += vec3(sin(vegFp), 0.6 * sin(vegFp * 1.31 + 1.7), cos(vegFp * 0.83)) * (aSway.y * (0.25 + uVegWind.z) * 0.07);
  transformed += (vegW * mat3(instanceMatrix)) / vegS;
  transformed *= vegVis;
  vVegInst = aInst;
  vVegMisc = vec4(vegLeafV, normalize(mat3(instanceMatrix) * normal).y, vegSolidV, 0.0);
  vVegPos = (instanceMatrix * vec4(transformed, 1.0)).xyz;
}
#else
  vVegInst = vec4(0.5, 1.0, 0.0, 0.0);
  vVegMisc = vec4(step(0.4, aSway.w), normal.y, step(0.2, aSway.w) * (1.0 - step(0.75, aSway.w)), 0.0);
  vVegPos = transformed;
#endif
`;

const FRAG_PARS = /* glsl */`
uniform vec4 uVegEnv;
uniform vec3 uVegHueA;
uniform vec3 uVegHueB;
uniform vec4 uVegSeason;
uniform vec2 uVegGlow;
varying vec4 vVegInst;
varying vec4 vVegMisc;
varying vec3 vVegPos;
`;

const FRAG_COLOR = /* glsl */`
{
  float vegLeaf = vVegMisc.x;
  const vec3 VEG_LUM = vec3(0.3, 0.59, 0.11);
  float vegLum = dot(diffuseColor.rgb, VEG_LUM);
  #ifdef VEG_GROUND
    // ground cover: aInst.z places the plant between the lush hue (A) and the dry hue (B); drought pushes everything dry.
    // The texture / vertex colour only contributes its luminance (blade shading), uVegSeason.w normalises it.
    vec3 vegHue = mix(uVegHueA, uVegHueB, clamp(vVegInst.z + uVegEnv.z * 0.6, 0.0, 1.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, vegHue * (vegLum * uVegSeason.w), vegLeaf);
    diffuseColor.rgb *= mix(1.0, 0.8 + 0.4 * fract(vVegInst.x * 11.7), vegLeaf);
  #else
    vec3 vegHue = mix(uVegHueA, uVegHueB, fract(vVegInst.x * 7.31));
    float vegAmt = clamp(uVegSeason.x + (fract(vVegInst.x * 3.17) - 0.5) * uVegSeason.y, 0.0, 1.0) * vegLeaf;
    diffuseColor.rgb = mix(diffuseColor.rgb, vegHue * (vegLum / max(dot(vegHue, VEG_LUM), 0.02)), vegAmt);
    diffuseColor.rgb *= mix(1.0, 0.84 + 0.32 * fract(vVegInst.x * 11.7), vegLeaf);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.018, 0.017) + vegLum * 0.07, clamp(vVegInst.z, 0.0, 1.0) * 0.94);
  #endif
  float vegSnow = uVegEnv.x * smoothstep(0.15, 0.7, vVegMisc.y) * (0.55 + 0.45 * vegLeaf);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.96), clamp(vegSnow, 0.0, 1.0));
}
`;

// "Solid" parts (far trunks, canopy cores) ignore the leaf texture: vertex colour only, opaque. Canopy cores vanish
// once the crown has dropped most of its leaves (winter).
const FRAG_MAP_PRE = /* glsl */`
vec4 vegPre = diffuseColor;
`;
const FRAG_MAP_POST = /* glsl */`
diffuseColor = mix(diffuseColor, vec4(vegPre.rgb, vegPre.a * (1.0 - step(0.2, uVegSeason.z) * vVegMisc.x)), vVegMisc.z);
`;

const FRAG_ALPHA = /* glsl */`
diffuseColor.a -= vVegMisc.x * (uVegSeason.z * (0.75 + 0.5 * fract(vVegInst.x * 5.3)) + (1.0 - vVegInst.y) * 0.5);
#ifndef DEPTH_PACKING
  // foliage right at the lens dissolves instead of smearing across the view (the camera may pass through a crown)
  diffuseColor.a -= vVegMisc.x * (1.0 - smoothstep(0.8, 2.6, length(vViewPosition))) * 0.9;
#endif
`;

const FRAG_EMISSIVE = /* glsl */`
{
  // embers: slow-crawling glowing seams in the char (smooth in space, so no blocky cells)
  vec3 vegQ = vVegPos * 3.3;
  float vegH = 0.5 + 0.5 * sin(vegQ.x + 1.3 * sin(vegQ.y * 2.1 + uVegEnv.y * 0.35)) * sin(vegQ.y * 1.7 + 1.2 * sin(vegQ.z * 1.9) + uVegEnv.y * 0.6) * sin(vegQ.z * 1.3 + vVegInst.x * 30.0);
  float vegFl = 0.6 + 0.4 * sin(uVegEnv.y * 6.0 + vVegInst.x * 40.0 + vegQ.y * 2.0);
  totalEmissiveRadiance *= 1.0 + uVegGlow.y * sin(uVegEnv.y * 1.3 + vVegInst.x * 6.2831 + vVegPos.y * 0.6);
  totalEmissiveRadiance += vec3(1.0, 0.3, 0.04) * (vVegInst.w * smoothstep(0.55, 0.95, vegH) * vegFl * 3.0);
  #if defined( USE_COLOR ) && !defined( VEG_GROUND )
    totalEmissiveRadiance += vColor.rgb * (uVegGlow.x * (1.0 - clamp(vVegInst.z, 0.0, 1.0)));
  #endif
}
`;

/** Bent leaf-card normals must not be flipped on back faces: both sides of a card shade as the crown's surface. */
const FRAG_NOFLIP = /* glsl */`
normal = normalize(vNormal);
nonPerturbedNormal = normal;
`;

/** Cards seen edge-on would show as hard streaks: thin them out through the alpha test as they turn away from the eye. */
const FRAG_EDGE = /* glsl */`
{
  vec3 vegFn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  diffuseColor.a *= mix(smoothstep(0.04, 0.3, abs(dot(vegFn, normalize(vViewPosition)))), 1.0, vVegMisc.z);
}
`;

function inject(src, anchor, code, before) {
  return src.includes(anchor) ? src.replace(anchor, before ? code + '\n' + anchor : anchor + '\n' + code) : src;
}

/**
 * Install the vegetation patch on a material. `uniforms`: {name: {value}} objects (shared ones are passed by reference,
 * so one update per frame reaches every material). flags: {noflip}. Call setup(engine, m) AFTER this.
 */
export function vegPatch(m, uniforms, flags = {}) {
  const key = 'veg6|' + (flags.noflip ? 'n' : '-') + (flags.ground ? 'g' : '-') + (m.isMeshDepthMaterial ? 'd' : 'c');
  const def = flags.ground ? '#define VEG_GROUND\n' : '';
  m.onBeforeCompile = function (shader) {
    if (shader.vertexShader.includes('uVegBand')) return;
    for (const k in uniforms) shader.uniforms[k] = uniforms[k];
    let vs = shader.vertexShader, fs = shader.fragmentShader;
    vs = inject(vs, '#include <common>', def + VERT_PARS);
    vs = inject(vs, '#include <begin_vertex>', VERT_MAIN);
    fs = inject(fs, '#include <common>', def + FRAG_PARS);
    fs = inject(fs, '#include <map_fragment>', FRAG_MAP_PRE, true);
    fs = inject(fs, '#include <map_fragment>', FRAG_MAP_POST);
    fs = inject(fs, '#include <alphatest_fragment>', FRAG_ALPHA, true);
    if (!m.isMeshDepthMaterial) {
      fs = inject(fs, '#include <color_fragment>', FRAG_COLOR);
      fs = inject(fs, '#include <emissivemap_fragment>', FRAG_EMISSIVE);
      if (flags.noflip) {
        fs = inject(fs, '#include <normal_fragment_begin>', FRAG_NOFLIP);
        fs = inject(fs, '#include <alphatest_fragment>', FRAG_EDGE, true);
      }
    }
    shader.vertexShader = vs; shader.fragmentShader = fs;
  };
  m.customProgramCacheKey = function () { return key; };
  return m;
}

/** A new standard material that borrows the maps and constants of a library material (never mutates the shared one). */
export function derive(engine, name, over = {}) {
  const b = mat(engine, name) || {};
  const m = new THREE.MeshStandardMaterial({
    color: b.color ? b.color.clone() : new THREE.Color(0x888888), roughness: b.roughness ?? 0.9, metalness: b.metalness ?? 0,
    map: b.map || null, normalMap: b.normalMap || null, roughnessMap: b.roughnessMap || null, metalnessMap: b.metalnessMap || null,
  });
  if (b.normalScale && m.normalMap) m.normalScale.copy(b.normalScale);
  if (b.emissive) { m.emissive.copy(b.emissive); m.emissiveIntensity = b.emissiveIntensity ?? 1; m.emissiveMap = b.emissiveMap || null; }
  Object.assign(m, over);
  return m;
}

const V3 = (r, g, b) => new THREE.Vector3(r, g, b);

/**
 * Create the shared uniform block and the material factory used by trees.js / groundcover.js.
 * shared: uVegCam (main camera position), uVegWind (xy = wind direction in world xz, z = strength 0..~2, w = time),
 *         uVegEnv (x snow 0..1, y time, z drought 0..1, w unused).
 */
export function createVegMaterials(engine) {
  const shared = {
    uVegCam: { value: new THREE.Vector3() },
    uVegWind: { value: new THREE.Vector4(1, 0, 0.3, 0) },
    uVegEnv: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  const all = [], depthAll = [];
  const season = {}; // kind → {uVegHueA, uVegHueB, uVegSeason} shared by every LOD of that species
  function seasonOf(kind) {
    if (!season[kind]) season[kind] = { uVegHueA: { value: V3(0.3, 0.4, 0.1) }, uVegHueB: { value: V3(0.3, 0.4, 0.1) }, uVegSeason: { value: new THREE.Vector4(0, 0, 0, 1) } };
    return season[kind];
  }
  const NEUTRAL = seasonOf('none');
  const HARD = { value: 1e6 };
  function finish(m, band, kind, glow, flags) {
    const u = { ...shared, uVegBand: band, uVegFade: (flags && flags.fade) || HARD, ...(kind ? seasonOf(kind) : NEUTRAL), uVegGlow: { value: new THREE.Vector2(glow ? glow[0] : 0, glow ? glow[1] : 0) } };
    vegPatch(m, u, flags);
    setup(engine, m);
    all.push(m);
    return m;
  }
  return {
    shared, season, seasonOf,
    /** Wood: library bark with baked vertex shading. */
    bark(band) { return finish(derive(engine, 'bark', { vertexColors: true }), band, null, null); },
    /** Alpha-cut leaf cards with bent normals (matte: a glossier leaf glints white against a low sun or the moon). opts: {ground: ground-cover colouring, fade: {value: 1/m} soft far edge}. */
    leaf(band, kind, map, opts) {
      return finish(new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, roughness: 0.8, metalness: 0 }), band, kind, null, { noflip: true, ...(opts || {}) });
    },
    /** Loose stones and boulders: library stone with baked vertex shading. */
    stone(band, opts) { return finish(derive(engine, 'stone_rough', { vertexColors: true }), band, null, null, opts); },

    /** Crystal wood / shards: the library crystal, faceted. */
    crystal(band, dark) {
      const m = derive(engine, 'crystal', { vertexColors: true, flatShading: true });
      if (dark) { m.emissiveIntensity = (m.emissiveIntensity || 1) * 0.25; m.roughness = 0.25; }
      return finish(m, band, null, [dark ? 0.15 : 0.9, 0.22]);
    },
    /** Far crystal trees: one faceted mesh, vertex colours carry the glow. */
    crystalFar(band) {
      return finish(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.3, metalness: 0 }), band, null, [1.1, 0.22]);
    },
    /** Shadow-pass twin of a material (same wind, LOD band and leaf drop, so shadows match what is drawn). */
    depth(band, kind, map, opts) {
      const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: map || null, alphaTest: map ? 0.5 : 0, side: map ? THREE.DoubleSide : THREE.FrontSide });
      vegPatch(m, { ...shared, uVegBand: band, uVegFade: (opts && opts.fade) || HARD, ...(kind ? seasonOf(kind) : NEUTRAL), uVegGlow: { value: new THREE.Vector2() } }, opts || {});
      depthAll.push(m);
      return m;
    },
    dispose() { for (const m of all) m.dispose(); for (const m of depthAll) m.dispose(); all.length = 0; depthAll.length = 0; },
  };
}
