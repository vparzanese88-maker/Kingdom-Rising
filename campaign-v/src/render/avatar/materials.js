// Materials of the colossal god. Every surface is a MeshStandardMaterial (so the engine's lights, tone mapping and
// material patches keep working) extended through onBeforeCompile with the things that make the figure read as a
// living, mountain-sized presence:
//   · subsurface warmth and a sky-lit rim on the marble-flesh, an analytic sky reflection on metal
//   · slow wind sway of cloth and hair in the vertex shader (aAux.x = how free the vertex is)
//   · stars and cloud wisps drifting through the drapery
//   · presence states: ethereal (unseen by mortals), manifest (solid, radiant), descended (a starry silhouette)
//   · aerial perspective (haze with distance and toward the feet), dissolution into the cloud sea, and fading of
//     whatever would cover the centre of the screen when the camera is low
// A matching depth-only material draws first so the translucent figure never shows its own insides.
//
// Vertex attributes used by all avatar geometry: position, normal, color (albedo tint × baked occlusion),
// aAux (x sway, y glow, z metalness, w roughness), skinIndex, skinWeight.
import * as THREE from 'three';
import { setup } from '../util.js';

const HAIR_FLOW = /* glsl */`
// the direction the hair runs at a bind-pose point: swept back over the crown, falling on the sides, down the beard
vec3 avHairT(vec3 p) {
  vec3 d = p - vec3(0.0, 1.69, 0.005);
  vec3 back = normalize(vec3(d.x * 2.2, -0.35 - d.y * 2.0, -1.0));
  vec3 fall = normalize(vec3(d.x * 1.4, -1.0, d.z * 0.6));
  return normalize(mix(fall, back, smoothstep(-0.015, 0.05, d.y) * smoothstep(-0.03, 0.02, d.z + 0.06)));
}
`;

const DECL_VERT = /* glsl */`
attribute vec4 aAux;
varying vec3 vAvT;
${HAIR_FLOW}
varying vec3 vAvW;
varying vec3 vAvM;
varying vec4 vAvAux;
varying vec3 vAvClip;
uniform float uAvTime;
uniform vec3 uAvWind;
`;

// model-space bind position drives all procedural detail (so it does not swim when the figure moves)
const BEGIN_VERT = /* glsl */`
#include <begin_vertex>
vAvM = transformed;
vAvAux = aAux;
#ifdef AV_HAIR
vAvT = normalize((modelViewMatrix * vec4(avHairT(transformed), 0.0)).xyz);
#else
vAvT = vec3(0.0, 1.0, 0.0);
#endif
{
  float avSw = aAux.x * uAvWind.z;
  float avPh = uAvTime * 0.55 + transformed.y * 3.1 + transformed.x * 2.3 + transformed.z * 1.7;
  float avGust = 0.5 + 0.5 * sin(avPh) + 0.3 * sin(avPh * 2.3 + 1.7);
  transformed += vec3(uAvWind.x, 0.0, uAvWind.y) * (avGust * avSw) + normal * (sin(avPh * 1.7 + transformed.z * 5.0) * avSw * 0.3);
}
`;

const PROJECT_VERT = /* glsl */`
#include <project_vertex>
vAvW = (modelMatrix * vec4(transformed, 1.0)).xyz;
vAvClip = gl_Position.xyw;
`;

const DECL_FRAG = /* glsl */`
varying vec3 vAvT;
${HAIR_FLOW}
varying vec3 vAvW;
varying vec3 vAvM;
varying vec4 vAvAux;
varying vec3 vAvClip;
uniform float uAvTime;
uniform float uAvPresence;
uniform float uAvEthereal;
uniform float uAvStarry;
uniform vec3 uAvAura;
uniform vec3 uAvHaze;
uniform vec3 uAvSky;
uniform vec3 uAvSunDir;
uniform vec3 uAvSunCol;
uniform vec4 uAvMist;      // x: fully dissolved below (world y) · y: solid above · z: haze top · w: noise amplitude (m)
uniform float uAvMistF;    // mist noise frequency per world metre (follows the figure's stature)
uniform vec4 uAvFx;        // x: rim strength · y: self-luminance floor · z: glow gain · w: radiance (level-up / epiphany)
uniform vec4 uAvView;      // x: centre fade 0..1 · y: aspect · z: near fade start (m) · w: near fade end (m)
uniform vec3 uAvAir;       // x: haze per metre · y: extra haze low down · z: storm darkening 0..1
uniform vec3 uAvCloth;     // x: stars · y: cloud wisps · z: storm mantle flicker
float avHash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float avNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(avHash(i), avHash(i + vec3(1,0,0)), f.x), mix(avHash(i + vec3(0,1,0)), avHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(avHash(i + vec3(0,0,1)), avHash(i + vec3(1,0,1)), f.x), mix(avHash(i + vec3(0,1,1)), avHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float avFbm(vec3 p) { return 0.5 * avNoise(p) + 0.3 * avNoise(p * 2.03 + 7.1) + 0.2 * avNoise(p * 4.1 + 3.3); }
float avStars(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float h = avHash(i);
  vec3 o = 0.25 + 0.5 * vec3(avHash(i + 1.3), avHash(i + 7.1), avHash(i + 3.7));
  float d = length(f - o);
  return smoothstep(0.16, 0.0, d) * step(0.8, h) * (0.55 + 0.45 * sin(uAvTime * (0.8 + h * 2.5) + h * 40.0));
}
// shared by the colour pass and the depth pre-pass: how much of the figure exists at this fragment
float avBodyAlpha(out float mistN) {
  mistN = avFbm(vAvW * uAvMistF + vec3(uAvTime * 0.02, -uAvTime * 0.013, uAvTime * 0.011));
  float a = smoothstep(uAvMist.x, uAvMist.y, vAvW.y + (mistN - 0.5) * uAvMist.w);
  a *= smoothstep(uAvView.z, uAvView.w, vAvClip.z);
  return a * uAvPresence;
}
// a low camera must still see the land: whatever of the figure stands across the middle of the view thins (colour pass only)
float avCentreThin() {
  vec2 sc = vAvClip.xy / max(vAvClip.z, 1e-4);
  sc.x *= uAvView.y;
  return mix(1.0, mix(0.38, 1.0, smoothstep(0.05, 0.9, length(sc))), uAvView.x);
}
`;

// albedo detail (after vertex colour has been applied)
const COLOR_FRAG = /* glsl */`
#include <color_fragment>
#ifdef AV_SKIN
{
  // living marble: faint veining and mottling under the surface
  float avVein = avFbm(vAvM * vec3(9.0, 6.0, 9.0) + 3.0);
  float avFine = avNoise(vAvM * 70.0);
  diffuseColor.rgb *= 0.93 + 0.11 * avVein + 0.03 * avFine;
}
#endif
#ifdef AV_HAIR
{
  // locks and fibres: noise stretched along the flow of the hair
  vec3 avT = avHairT(vAvM);
  vec3 avP = vAvM - vec3(0.0, 1.69, 0.005);
  float avAl = dot(avP, avT);
  vec3 avQ = avP - avT * avAl;
  // fade each octave out before it gets finer than a pixel (no mip-maps for procedural detail)
  float avPx = length(fwidth(vAvM));
  float avClump = mix(0.5, avNoise(avQ * 60.0 + avAl * 2.5), 1.0 - smoothstep(0.004, 0.012, avPx));
  float avFib = mix(0.5, avNoise(avQ * 240.0 + avAl * 6.0), 1.0 - smoothstep(0.0012, 0.004, avPx));
  diffuseColor.rgb *= (0.62 + 0.56 * avClump) * (0.84 + 0.3 * avFib);
  // sun-bleached tips and lighter ends of the lifted locks
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.08, 1.0), smoothstep(0.55, 0.9, avClump) * 0.6);
}
#endif
#ifdef AV_CLOTH
{
  float avWeave = avNoise(vAvM * vec3(150.0, 40.0, 150.0));
  diffuseColor.rgb *= 0.9 + 0.16 * avWeave;
}
#endif
`;

const ROUGH_FRAG = /* glsl */`
#include <roughnessmap_fragment>
#ifdef AV_HARD
roughnessFactor = clamp(vAvAux.w, 0.05, 1.0);
#endif
`;
const METAL_FRAG = /* glsl */`
#include <metalnessmap_fragment>
#ifdef AV_HARD
metalnessFactor = clamp(vAvAux.z, 0.0, 1.0) * 0.7;
#endif
`;

// fine relief the mesh cannot carry: pleat lines in cloth, carved strands in hair
const NORMAL_FRAG = /* glsl */`
#include <normal_fragment_maps>
#if defined(AV_CLOTH) || defined(AV_HAIR)
{
  #ifdef AV_CLOTH
    float avH = avNoise(vec3(vAvM.x * 46.0, vAvM.y * 3.0, vAvM.z * 46.0)) * 0.7 + avNoise(vAvM * vec3(110.0, 9.0, 110.0)) * 0.3;
    float avBs = 0.012;
  #else
    vec3 avT = avHairT(vAvM);
    vec3 avP = vAvM - vec3(0.0, 1.69, 0.005);
    float avAl = dot(avP, avT);
    vec3 avQ = avP - avT * avAl;
    float avPxN = length(fwidth(vAvM));
    float avH = avNoise(avQ * 60.0 + avAl * 2.5) * 0.65 * (1.0 - smoothstep(0.004, 0.012, avPxN))
              + avNoise(avQ * 240.0 + avAl * 6.0) * 0.35 * (1.0 - smoothstep(0.0012, 0.004, avPxN));
    float avBs = 0.011;
  #endif
  vec3 avPx = dFdx(-vViewPosition), avPy = dFdy(-vViewPosition);
  float avHx = dFdx(avH), avHy = dFdy(avH);
  vec3 avR1 = cross(avPy, normal), avR2 = cross(normal, avPx);
  float avDet = dot(avPx, avR1);
  // model units are human metres: scale the relief by the on-screen size of a model metre so it holds at any distance
  float avK = avBs * length(avPx) / max(length(dFdx(vAvM)), 1e-6);
  vec3 avG = sign(avDet) * (avHx * avR1 + avHy * avR2) * avK;
  normal = normalize(abs(avDet) * normal - avG);
}
#endif
`;

const OUT_FRAG = /* glsl */`
{
  vec3 avV = normalize(vViewPosition);
  float avNdv = saturate(dot(normal, avV));
  float avFres = pow(1.0 - avNdv, 2.6);
  vec3 avSunV = normalize((viewMatrix * vec4(uAvSunDir, 0.0)).xyz);
  float avSunN = dot(normal, avSunV);
  #ifdef AV_SKIN
    // subsurface warmth: light wraps past the terminator and glows through edges turned to the sun
    float avWrap = saturate((avSunN + 0.55) / 1.55) - saturate(avSunN);
    outgoingLight += diffuseColor.rgb * uAvSunCol * vec3(1.0, 0.4, 0.26) * avWrap * 0.5;
    float avBack = pow(saturate(dot(-avV, avSunV)), 3.0) * avFres;
    outgoingLight += diffuseColor.rgb * uAvSunCol * vec3(1.0, 0.5, 0.32) * avBack * 0.7;
    // polished marble-flesh: a soft sheen of the sky and light held just under the surface
    vec3 avRs = inverseTransformDirection(reflect(-avV, normal), viewMatrix);
    vec3 avSkyR = mix(uAvHaze * 0.35, uAvSky, smoothstep(-0.3, 0.6, avRs.y));
    float avOcc = 1.0;
    #ifdef USE_COLOR
      avOcc = smoothstep(0.3, 0.9, max(vColor.r, vColor.g));
    #endif
    outgoingLight += avSkyR * (0.035 + 0.22 * avFres) * avOcc;
    outgoingLight += diffuseColor.rgb * vec3(1.0, 0.8, 0.66) * 0.07 * (0.6 + 0.4 * avOcc);
  #endif
  #ifdef AV_HAIR
  {
    // strand highlights run across the flow of the hair (two lobes: white glint, coloured sheen)
    vec3 avTv = normalize(vAvT - normal * dot(vAvT, normal) + 1e-5);
    vec3 avHv = normalize(avSunV + avV);
    float avTH = dot(avTv, avHv);
    float avSinTH = sqrt(max(0.0, 1.0 - avTH * avTH));
    float avLit = saturate(avSunN * 1.6 + 0.25);
    float avOccH = 1.0;
    #ifdef USE_COLOR
      avOccH = smoothstep(0.25, 0.8, max(vColor.r, vColor.g));
    #endif
    float avTH2 = avTH + 0.18;
    float avSin2 = sqrt(max(0.0, 1.0 - avTH2 * avTH2));
    outgoingLight += uAvSunCol * (pow(avSinTH, 90.0) * 0.22 + diffuseColor.rgb * pow(avSin2, 22.0) * 0.55) * avLit * avOccH;
  }
  #endif
  #ifdef AV_HARD
    // bronze and gold mirror the sky even where the engine supplies no environment map
    vec3 avRw = inverseTransformDirection(reflect(-avV, normal), viewMatrix);
    vec3 avEnv = mix(uAvHaze * 0.3, uAvSky, smoothstep(-0.35, 0.5, avRw.y)) + uAvSunCol * pow(saturate(dot(avRw, uAvSunDir)), 40.0) * 1.6;
    outgoingLight += diffuseColor.rgb * avEnv * vAvAux.z * (0.55 + 0.45 * avFres);
  #endif
  outgoingLight += diffuseColor.rgb * uAvFx.y;
  #ifdef USE_COLOR
    outgoingLight += vColor.rgb * vAvAux.y * uAvFx.z;
  #endif
  // the sky catches the silhouette
  vec3 avRimCol = mix(uAvSky, uAvAura, 0.45) * (0.35 + 0.65 * saturate(avSunN + 0.6));
  #if defined(AV_SKIN) && defined(USE_COLOR)
    // creases (nostrils, lids, lips) face away from the eye too, but they are occluded: only the true silhouette catches the sky
    avRimCol *= smoothstep(0.42, 0.85, max(vColor.r, vColor.g));
  #endif
  outgoingLight += avRimCol * avFres * uAvFx.x;
  // epiphany / level-up: the whole figure brims with its aura
  outgoingLight += uAvAura * uAvFx.w * (0.1 + 0.9 * avFres) + diffuseColor.rgb * uAvAura * uAvFx.w * 0.35;

  float avStar = avStars(vAvM * 34.0 + vec3(uAvTime * 0.02, uAvTime * 0.03, 0.0));
  #ifdef AV_CLOTH
    float avWisp = avFbm(vAvM * vec3(2.6, 1.5, 2.6) + vec3(uAvTime * 0.035, uAvTime * 0.01, uAvTime * 0.02));
    float avVeil = smoothstep(0.45, 0.8, avWisp);
    outgoingLight += uAvAura * avStar * uAvCloth.x * 1.6;
    outgoingLight = mix(outgoingLight, outgoingLight * 0.82 + uAvSky * 0.3, avVeil * uAvCloth.y);
    // storm mantle: sheet lightning glimmering inside the cloth
    float avFl = pow(max(0.0, sin(uAvTime * 0.7 + avWisp * 9.0) * sin(uAvTime * 1.9 + vAvM.y * 3.0)), 12.0);
    outgoingLight += uAvAura * avFl * avVeil * uAvCloth.z * 2.5;
  #endif
  outgoingLight *= 1.0 - 0.3 * uAvAir.z;

  float avMistN;
  float avA = avBodyAlpha(avMistN) * avCentreThin();
  // ETHEREAL — unseen by mortals: washed with sky light, edges breaking up into mist
  float avEdge = smoothstep(0.02, 0.5, avNdv + (avMistN - 0.5) * 0.45);
  outgoingLight = mix(outgoingLight, outgoingLight * 0.88 + uAvHaze * 0.12 + uAvAura * (0.05 + 0.3 * avFres), uAvEthereal);
  avA *= mix(1.0, 0.6 + 0.36 * avEdge, uAvEthereal);
  // DESCENDED — the god's attention is below: only a dim constellation remains
  vec3 avNight = vec3(0.012, 0.02, 0.05) + uAvAura * (0.035 + 0.22 * avFres) + (uAvAura * 0.5 + 0.7) * avStar * 2.2
               + (uAvAura * 0.4 + 0.5) * avStars(vAvM * 61.0 - vec3(0.0, uAvTime * 0.015, 3.0)) * 1.2;
  outgoingLight = mix(outgoingLight, avNight, uAvStarry);
  avA *= mix(1.0, 0.5 + 0.3 * avFres, uAvStarry);
  // aerial perspective: something this large stands half in the sky
  float avHz = 1.0 - exp(-vAvClip.z * uAvAir.x);
  avHz = saturate(avHz + uAvAir.y * (1.0 - smoothstep(uAvMist.x, uAvMist.z, vAvW.y)));
  outgoingLight = mix(outgoingLight, uAvHaze, avHz * (1.0 - 0.8 * uAvStarry));   // the constellation keeps its night against a hazy sky
  diffuseColor.a *= avA;
}
#include <opaque_fragment>
`;

const DEPTH_FRAG = /* glsl */`
{
  float avMistN;
  float avA = avBodyAlpha(avMistN);
  if (avA < 0.28 + 0.4 * avMistN) discard;
}
#include <opaque_fragment>
`;

function patch(material, kind, uniforms, depthOnly) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = function (shader, renderer) {
    if (prev) prev.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + DECL_VERT)
      .replace('#include <begin_vertex>', BEGIN_VERT)
      .replace('#include <project_vertex>', PROJECT_VERT);
    let f = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + DECL_FRAG);
    if (depthOnly) f = f.replace('#include <opaque_fragment>', DEPTH_FRAG);
    else {
      f = f.replace('#include <color_fragment>', COLOR_FRAG)
        .replace('#include <roughnessmap_fragment>', ROUGH_FRAG)
        .replace('#include <metalnessmap_fragment>', METAL_FRAG)
        .replace('#include <normal_fragment_maps>', NORMAL_FRAG)
        .replace('#include <opaque_fragment>', OUT_FRAG);
    }
    shader.fragmentShader = f;
  };
  const prevKey = material.customProgramCacheKey ? material.customProgramCacheKey.bind(material) : null;
  material.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|avatar:' + kind + (depthOnly ? ':depth' : '');
  return material;
}

/**
 * Render order. The whole figure lives in the transparent queue, just after the sea (−1): first a depth pre-pass, then the
 * halo behind the head, the colour pass and the mist. Drawn after the sea and the sky, a figure that is fading, thinned
 * or ethereal shows the real sea and sky through it (drawn before them, the depth it wrote cut a hole in the sea and
 * hid the sky, which showed as a hard line at the horizon across a thinned figure).
 */
export const ORDER = { DEPTH: -0.8, HALO_BACK: -0.7, COLOR: -0.6, MIST: -0.5 };

/**
 * Create the material set for one god.
 * @returns {{skin, cloth, hair, hard, depth, uniforms}}
 */
export function createAvatarMaterials(engine, palette) {
  const uniforms = {
    uAvTime: { value: 0 },
    uAvWind: { value: new THREE.Vector3(1, 0, 0.012) },
    uAvPresence: { value: 1 },
    uAvEthereal: { value: 1 },
    uAvStarry: { value: 0 },
    uAvAura: { value: new THREE.Color(palette.aura) },
    uAvHaze: { value: new THREE.Color(0x8fb4d9) },
    uAvSky: { value: new THREE.Color(0x9fc0e8) },
    uAvSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3).normalize() },
    uAvSunCol: { value: new THREE.Color(1, 0.95, 0.85) },
    uAvMist: { value: new THREE.Vector4(-20, 120, 260, 60) },
    uAvMistF: { value: 0.011 },
    uAvFx: { value: new THREE.Vector4(0.5, 0.02, 2.0, 0) },
    uAvView: { value: new THREE.Vector4(0, 1.78, 20, 120) },
    uAvAir: { value: new THREE.Vector3(0.00028, 0.4, 0) },
    uAvCloth: { value: new THREE.Vector3(0.6, 0.35, 0) },
  };
  const make = (kind, opts) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: true, ...opts });
    m.name = 'avatar-' + kind;
    m.defines = { ...(m.defines || {}), ['AV_' + kind.toUpperCase()]: '' };
    m.fog = false; // the figure does its own aerial perspective (it must stay readable a kilometre and more away)
    setup(engine, m);
    return patch(m, kind, uniforms, false);
  };
  const skin = make('skin', { color: new THREE.Color(palette.skin), roughness: 0.56, metalness: 0 });
  const cloth = make('cloth', { color: 0xffffff, roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
  const hair = make('hair', { color: new THREE.Color(palette.hair), roughness: 0.5, metalness: 0.05 });
  const hard = make('hard', { color: 0xffffff, roughness: 0.5, metalness: 0, side: THREE.DoubleSide });
  // Two-sided and transparent, three.js would draw cloth and hard pieces twice (back faces, then front faces). The depth
  // pre-pass has already settled which surface shows at each pixel, so one pass gives the same picture at half the cost.
  cloth.forceSinglePass = true; hard.forceSinglePass = true;
  const depth = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, depthWrite: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
  depth.name = 'avatar-depth';
  depth.fog = false;
  depth.userData.eooNoSetup = true; // nothing to light, fog or shadow: keep the engine's material sweep off it
  depth.forceSinglePass = true;     // it only writes depth: drawing back and front faces in two passes would gain nothing
  patch(depth, 'depth', uniforms, true);
  return { skin, cloth, hair, hard, depth, uniforms };
}

export function disposeAvatarMaterials(set) {
  for (const k of ['skin', 'cloth', 'hair', 'hard', 'depth']) if (set[k]) set[k].dispose();
}
