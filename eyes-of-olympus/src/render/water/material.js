// The sea surface material: a MeshStandardMaterial extended through onBeforeCompile (lights, sun/moon glitter through
// the scene's directional light, shadows, fog, tone mapping and engine patches all keep working; code is only ever
// APPENDED next to the standard includes).
//
// What the shader adds:
//   · a camera-centred polar grid stretched to the horizon (vertex stage), displaced by a spectrum of wind waves
//     that die out in shallow and sheltered water, plus a slow surge that washes up and down the beaches
//   · per-pixel analytic wave normals (independent of mesh resolution) + animated ripple normal maps + rain rings;
//     waves too small for a pixel are folded into roughness instead of aliasing, so the far sea glitters broadly
//   · water colour and clarity from the depth of the sea bed (terrain field texture): transparent at the waterline,
//     turquoise over sand, deep ultramarine offshore; sheltered inland water is darker, greener and calm
//   · shore foam with wave wash, whitecaps in strong wind, storm darkening
//   · Fresnel reflection of an analytic sky when the scene has no environment map (uWSky.w)
import * as THREE from 'three';
import { getWaterTexture, getNoiseTexture } from '../terrain/textures.js';
/**
 * Metres of sea kept over the world's rim row where the water reads it outside the world (see wSeaBed): about as deep
 * as a natural rim, so the sea beyond an untouched world looks the same (the sim keeps new land off the rim anyway).
 */
export const WATER_RIM_DEPTH = 12;

export const WAVE_COUNT = 6;

const COMMON = /* glsl */`
uniform vec4 uWWave[ ${WAVE_COUNT} ];   // xy = wave vector (rad/m) · z = amplitude (m) · w = angular speed (rad/s)
uniform vec4 uWParams;                  // x time · y sea level · z crest sharpness (≥1) · w wind 0..1
uniform sampler2D uTField;              // terrain: R height · A fertility
uniform sampler2D uTMask;               // B = water exposure
uniform vec4 uTMap;
uniform vec2 uTMaskMap;
// The sea bed under (x,z): the field texture inside the world; outside it the texture repeats its rim row, so the rim's
// height is kept at least RIM metres under the sea there (land raised on the rim once drew a straight strip without
// water from the island to the horizon). uv = xz * uTMap.x + uTMap.y; texel centres span [0.5/G, 1 − 0.5/G].
float wSeaBed( vec2 xz ) {
  vec2 uv = xz * uTMap.x + uTMap.y;
  float h = texture2D( uTField, clamp( uv, 0.0, 1.0 ) ).r;
  vec2 lim = vec2( 0.5 * uTMap.z );
  vec2 out2 = max( lim - uv, uv - ( 1.0 - lim ) );
  if ( max( out2.x, out2.y ) > 0.0 ) h = min( h, uWParams.y - ${WATER_RIM_DEPTH.toFixed(1)} );
  return h;
}
varying vec3 vWPos;

// Sum of the wave spectrum at p. foot = size of the sampling footprint (m): waves it cannot resolve are faded
// out and their slope variance is returned in 'lost' instead. Returns height; slope = d(height)/d(xz).
float wWaves( vec2 p, float foot, out vec2 slope, out float lost ) {
  float h = 0.0; slope = vec2( 0.0 ); lost = 0.0;
  for ( int i = 0; i < WATER_WAVES; i ++ ) {
    vec4 w = uWWave[ i ];
    float k = length( w.xy );
    float keep = 1.0 - smoothstep( 0.18, 0.55, foot * k * 0.159 );
    // a short-crested sea: crests bend a little and swell and fade along their length, so none is ruler-straight
    vec2 kp = vec2( -w.y, w.x );
    float along = dot( kp, p ), across = dot( w.xy, p ), fi = float( i );
    float bph = along * 0.11 + fi * 1.7;
    float mph = along * 0.23 + across * 0.047 - w.w * uWParams.x * 0.0235 + fi * 2.4;
    float m = 0.75 + 0.45 * sin( mph );
    float th = across - w.w * uWParams.x + 0.6 * sin( bph );
    float s = 0.5 + 0.5 * sin( th );
    float sp = pow( max( s, 1e-4 ), uWParams.z - 1.0 );
    float prof = 2.0 * sp * s - 1.0;
    h += w.z * prof * m * keep;
    vec2 g = ( w.xy + kp * ( 0.066 * cos( bph ) ) ) * ( w.z * uWParams.z * sp * cos( th ) * m )
           + ( kp * 0.23 + w.xy * 0.047 ) * ( w.z * prof * 0.45 * cos( mph ) );
    slope += g * keep;
    float ak = w.z * k;
    lost += 0.33 * ak * ak * ( 1.0 - keep * keep );
  }
  return h;
}
// the slow surge that carries the waterline up and down a beach
float wSurge( vec2 p ) {
  return sin( uWParams.x * 0.75 + p.x * 0.019 + p.y * 0.023 + 2.0 * sin( p.x * 0.0071 - p.y * 0.0053 ) )
       + 0.4 * sin( uWParams.x * 1.9 + p.x * 0.11 - p.y * 0.07 );
}
`;

const VERT_PARS = COMMON + /* glsl */`
uniform vec4 uWGrid;                    // x inner scale (m) · y radius ratio · zw camera xz
uniform float uWStep;                   // angular step of the grid (rad)
varying float vWAtten;
`;

const VERT_BEGIN = /* glsl */`
{
  float wRad = uWGrid.x * ( pow( uWGrid.y, position.y ) - 1.0 );
  vec2 wXZ = uWGrid.zw + position.xz * wRad;
  float wTerr = wSeaBed( wXZ );
  float wExpo = texture2D( uTMask, clamp( wXZ * uTMaskMap.x + uTMaskMap.y, 0.0, 1.0 ) ).b;
  float wDepth = uWParams.y - wTerr;
  // waves need depth and fetch; a floor keeps a faint swell even on a pond
  float wAtt = smoothstep( 0.3, 7.0, wDepth ) * ( 0.05 + 0.95 * wExpo );
  vec2 wSl; float wLost;
  float wH = wWaves( wXZ, wRad * uWStep * 1.6 + 0.2, wSl, wLost ) * wAtt;
  float wShore = ( 1.0 - smoothstep( 0.8, 4.5, wDepth ) ) * smoothstep( 0.02, 0.25, wExpo );
  wH += wSurge( wXZ ) * wShore * ( 0.07 + 0.3 * uWParams.w );
  transformed = vec3( wXZ.x, uWParams.y + wH, wXZ.y );
  vWPos = transformed;
  vWAtten = wAtt;
}
`;

const FRAG_PARS = COMMON + /* glsl */`
uniform sampler2D uWTex;                // RG ripple normal · B foam lace · A breakup
uniform sampler2D uTNoise;
uniform vec4 uWWind;                    // xy wind direction (unit) · z ripple strength · w rain 0..1
uniform vec4 uWMood;                    // x storm 0..1 · y whitecap amount · z night 0..1 · w foam amount
uniform vec4 uWSky;                     // rgb zenith colour · w analytic reflection amount (0 when an env map is used)
uniform vec3 uWHorizon;                 // horizon / fog colour
uniform float uWEnvBoost;               // extra environment reflection (see FRAG_LIGHTS_END)
uniform vec3 uWSunDir;                  // toward the sun (or moon at night)
uniform vec3 uWSunCol;                  // its colour × intensity
varying float vWAtten;
vec3 wNw; float wRough; float wFoam; float wFres; float wDepthF; vec3 wScatter;

float wHash( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1030 ) ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x ); }
// expanding rings where raindrops land (two staggered lattices); returns a slope offset
vec2 wRain( vec2 p, float t ) {
  vec2 acc = vec2( 0.0 );
  for ( int l = 0; l < 2; l ++ ) {
    vec2 q = p * ( l == 0 ? 1.9 : 2.9 ) + float( l ) * 17.3;
    vec2 c = floor( q ), f = fract( q ) - 0.5;
    float h1 = wHash( c + float( l ) * 7.1 ), h2 = wHash( c * 1.7 + 3.1 );
    vec2 d = f - ( vec2( h1, h2 ) - 0.5 ) * 0.5;
    float ph = fract( t * ( 0.9 + 0.6 * h1 ) + h2 );
    float r = length( d ), ring = ph * 0.4;
    float w = sin( ( r - ring ) * 55.0 ) * smoothstep( 0.07, 0.0, abs( r - ring ) ) * ( 1.0 - ph );
    acc += d / max( r, 1e-3 ) * w;
  }
  return acc;
}
`;

// Runs right after <map_fragment>.
const FRAG_SURFACE = /* glsl */`
{
  vec3 P = vWPos;
  float t = uWParams.x;
  float terr = wSeaBed( P.xz );
  float expo = texture2D( uTMask, clamp( P.xz * uTMaskMap.x + uTMaskMap.y, 0.0, 1.0 ) ).b;
  float depth = P.y - terr;                              // water column under this pixel (m)
  if ( depth <= 0.0 ) discard;
  wDepthF = depth;
  float still = uWParams.y - terr;                       // depth below the undisturbed level
  vec3 V = normalize( cameraPosition - P );
  float camD = length( cameraPosition - P );
  float wind = uWParams.w;

  // ---- waves: analytic normal, filtered to the pixel footprint
  float foot = max( length( dFdx( P.xz ) ), length( dFdy( P.xz ) ) );
  vec2 slope; float lost;
  float att = smoothstep( 0.3, 7.0, still ) * ( 0.05 + 0.95 * expo );
  float waveH = wWaves( P.xz, foot, slope, lost ) * att;
  slope *= att; lost *= att * att;

  // ---- ripples: wind-driven capillary detail from scrolling normal maps
  vec2 wd = uWWind.xy;
  vec2 wperp = vec2( -wd.y, wd.x );
  float calm = 0.25 + 0.75 * expo;
  vec4 r1 = texture2D( uWTex, P.xz * ( 1.0 / 9.3 ) + wd * t * 0.055 );
  vec2 rip = ( r1.rg * 2.0 - 1.0 );
  #if WATER_Q > 0
    vec4 r2 = texture2D( uWTex, P.zx * ( 1.0 / 3.7 ) - ( wd * 0.7 + wperp * 0.5 ).yx * t * 0.085 + 0.37 );
    rip += ( r2.rg * 2.0 - 1.0 ).yx * 0.8;
  #endif
  #if WATER_Q > 1
    vec4 r3 = texture2D( uWTex, P.xz * ( 1.0 / 41.0 ) + ( wd * 0.6 - wperp * 0.4 ) * t * 0.021 + 0.71 );
    rip += ( r3.rg * 2.0 - 1.0 ) * 0.9;
  #endif
  float ripK = uWWind.z * calm;
  slope += rip * ripK;
  // rain: rings up close, a general roughening further out
  float rain = uWWind.w;
  #if WATER_Q > 0
    if ( rain > 0.01 ) slope += wRain( P.xz, t ) * rain * 0.45 * ( 1.0 - smoothstep( 25.0, 90.0, camD ) );
  #endif
  wNw = normalize( vec3( -slope.x, 1.0, -slope.y ) );

  // roughness: glassy base + the slope variance of everything a pixel can no longer resolve
  float far = 1.0 - exp( -camD / 260.0 );
  float var = lost + ripK * ripK * 0.11 * far + rain * rain * 0.004;
  float alpha0 = 0.045 + 0.05 * wind;
  wRough = clamp( pow( alpha0 * alpha0 + 2.0 * var, 0.25 ), 0.05, 0.7 );

  // ---- body colour: what the water column scatters back, by depth
  float storm = uWMood.x;
  vec3 shallow = vec3( 0.045, 0.340, 0.330 );
  vec3 mid = vec3( 0.012, 0.150, 0.250 );
  vec3 deep = vec3( 0.004, 0.036, 0.105 );
  vec3 body = mix( shallow, mid, 1.0 - exp( -depth * 0.16 ) );
  body = mix( body, deep, 1.0 - exp( -max( depth - 4.0, 0.0 ) * 0.045 ) );
  // sheltered inland water: darker, greener, tannin-stained
  float inland = ( 1.0 - smoothstep( 0.0, 0.35, expo ) );
  body = mix( body, vec3( 0.014, 0.060, 0.045 ), inland * 0.85 );
  // large-scale drifts of colour so the open sea is never one flat tone
  float drift = texture2D( uTNoise, P.xz * ( 1.0 / 2300.0 ) + wd * t * 0.0006 ).r;
  body *= 0.82 + 0.4 * drift;
  // storm: slate grey-green, churned
  body = mix( body, vec3( tLumaW( body ) ) * vec3( 0.75, 0.95, 0.95 ) + vec3( 0.004, 0.012, 0.012 ), storm * 0.65 );
  body *= 1.0 - storm * 0.25;

  // ---- opacity: clear at the waterline, opaque in deep water (the terrain below is already tinted by depth)
  float opacityW = 1.0 - exp( -depth * mix( mix( 0.30, 0.55, storm ), 2.4, inland ) );
  opacityW *= smoothstep( 0.0, 0.12, depth );

  // ---- foam
  float fo = uWMood.w;
  vec4 f1 = texture2D( uWTex, P.xz * ( 1.0 / 5.3 ) + wd * t * 0.03 );
  #if WATER_Q > 0
    vec4 f2 = texture2D( uWTex, P.zx * ( 1.0 / 19.0 ) - wd.yx * t * 0.017 + 0.23 );
    float lace = max( f1.b, f2.b * 0.9 );
    float brk = f2.a;
  #else
    float lace = f1.b;
    float brk = f1.a;
  #endif
  float shoreE = smoothstep( 0.02, 0.3, expo );
  // foam is a density (0..1) that progressively reveals a lace pattern, so thin foam thins into strands, not dots
  // a bright edge right at the waterline (everywhere, even on ponds, but faint there)
  float dens = ( 1.0 - smoothstep( 0.0, 0.12 + 0.4 * shoreE, depth ) ) * ( 0.1 + 0.9 * shoreE );
  // wash: lines of foam riding in over the shallows, sharp at the front, dissolving behind
  float washPh = fract( ( still * ( 2.4 - 1.0 * wind ) + t * 0.6 + brk * 0.9 + drift * 6.0 ) * 0.159 );
  float bands = smoothstep( 0.0, 0.05, washPh ) * ( 1.0 - smoothstep( 0.05, 0.4, washPh ) );
  float washLine = bands * ( 1.0 - smoothstep( 0.4, 2.4 + 2.6 * wind, still ) ) * smoothstep( 0.03, 0.25, still ) * shoreE;
  // whitecaps: crests of the resolved waves, speckled statistically where waves are sub-pixel
  float amp = max( uWWave[ 0 ].z * 2.2, 0.05 );
  float crest = smoothstep( 0.6, 1.15, waveH / amp + ( brk - 0.5 ) * 0.5 );
  float caps = crest * uWMood.y * att;
  caps += uWMood.y * smoothstep( 0.66, 0.86, texture2D( uTNoise, P.xz * ( 1.0 / 190.0 ) + wd * t * 0.01 ).g ) * smoothstep( 2.0, 8.0, foot ) * expo * 0.3;
  dens = max( dens, caps * 0.85 ) * fo;
  // once the lace is smaller than a pixel it averages out: show plain coverage instead of thresholding mush
  float reveal = smoothstep( 1.0 - dens, 1.25 - dens, lace );
  float sub = smoothstep( 0.12, 0.6, foot );
  wFoam = mix( reveal, dens * 0.7, sub ) * smoothstep( 0.0, 0.08, dens );
  // the wash lines themselves stay continuous along the shore; the lace only frays them
  wFoam = clamp( max( wFoam, washLine * fo * mix( 0.25 + 0.75 * smoothstep( 0.15, 0.7, lace ), 0.6, sub ) * 0.85 ), 0.0, 1.0 );

  vec3 foamCol = vec3( 0.86, 0.90, 0.92 ) * ( 1.0 - storm * 0.2 );
  diffuseColor.rgb = mix( body, foamCol, wFoam );
  diffuseColor.a = max( opacityW, wFoam );
  wRough = mix( wRough, 0.9, wFoam );

  // Fresnel (Schlick, water F0 = 0.02); kept for the analytic sky and for opacity at grazing angles
  // (unresolved wave slopes keep the mean facet from ever being seen edge-on, so the far sea never turns to mirror)
  float ndv = clamp( dot( wNw, V ), 0.0, 1.0 );
  wFres = 0.02 + 0.98 * pow( 1.0 - max( ndv, 0.13 + 0.1 * wind ), 5.0 );

  // light scattered through the backs of waves when looking toward the sun
  float thru = pow( clamp( dot( V, -uWSunDir ) * 0.5 + 0.5, 0.0, 1.0 ), 4.0 );
  float lift = clamp( waveH / amp * 0.5 + 0.5, 0.0, 1.0 );
  wScatter = vec3( 0.02, 0.30, 0.26 ) * uWSunCol * thru * lift * lift * 0.22 * att * ( 1.0 - wFoam ) * smoothstep( 1.0, 6.0, depth );
}
`;

const FRAG_NORMAL = /* glsl */`
normal = normalize( ( viewMatrix * vec4( wNw, 0.0 ) ).xyz ) * faceDirection;
`;

// After the light loop: analytic sky reflection (when no environment map supplies one) and forward scatter.
const FRAG_LIGHTS_END = /* glsl */`
{
  vec3 wV = normalize( cameraPosition - vWPos );
  vec3 wR = reflect( -wV, wNw );
  wR.y = abs( wR.y );
  float up = clamp( max( wR.y, 0.08 ), 0.0, 1.0 );
  vec3 sky = mix( uWHorizon, uWSky.rgb, pow( up, 0.42 ) );
  // rough water reflects a blurred, slightly darker sky
  reflectedLight.indirectSpecular += sky * wFres * ( 1.0 - 0.45 * wRough ) * uWSky.w * ( 1.0 - wFoam );
  #ifdef USE_ENVMAP
    // the scene dims its environment for ambient light; a mirror-like sea must still reflect the sky at full strength
    reflectedLight.indirectSpecular += getIBLRadiance( geometryViewDir, geometryNormal, wRough ) * wFres * uWEnvBoost * ( 1.0 - wFoam );
  #endif
  totalEmissiveRadiance += wScatter;
}
`;

// Before <opaque_fragment>: bright reflections must stay visible even where the water body is nearly clear.
const FRAG_OPAQUE = /* glsl */`
diffuseColor.a = clamp( max( diffuseColor.a, dot( totalSpecular, vec3( 0.35 ) ) * smoothstep( 0.0, 0.1, wDepthF ) ), 0.0, 1.0 );
{
  // the far sea dissolves into the horizon haze, the same colour the sky dome fades to at its horizon, so the two
  // meet in a soft band instead of a ruled line
  float wFar = smoothstep( 5000.0, 27000.0, length( cameraPosition - vWPos ) );
  outgoingLight = mix( outgoingLight, uWHorizon, wFar * wFar * 0.9 );
  diffuseColor.a = mix( diffuseColor.a, 1.0, wFar );
}
`;

/** @param {{texture:THREE.Texture,map:THREE.Vector4}} field @param {{texture:THREE.Texture,map:THREE.Vector2}} mask */
export function createWaterMaterial(field, mask) {
  const waves = [];
  for (let i = 0; i < WAVE_COUNT; i++) waves.push(new THREE.Vector4(0.05, 0, 0, 1));
  const uniforms = {
    uWWave: { value: waves },
    uWParams: { value: new THREE.Vector4(0, 0, 1, 0) },
    uWGrid: { value: new THREE.Vector4(6, 3000, 0, 0) },
    uWStep: { value: 0.04 },
    uWTex: { value: getWaterTexture() },
    uTNoise: { value: getNoiseTexture() },
    uTField: { value: field.texture },
    uTMask: { value: mask.texture },
    uTMap: { value: field.map },
    uTMaskMap: { value: mask.map },
    uWWind: { value: new THREE.Vector4(1, 0, 0.3, 0) },
    uWMood: { value: new THREE.Vector4(0, 0, 0, 1) },
    uWSky: { value: new THREE.Vector4(0.2, 0.4, 0.8, 1) },
    uWHorizon: { value: new THREE.Color(0.6, 0.75, 0.9) },
    uWEnvBoost: { value: 0 },
    uWSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3) },
    uWSunCol: { value: new THREE.Color(1, 1, 1) },
  };
  // physical material for the index of refraction: water reflects 2 % head-on (F0 = 0.02), not the 4 % of the standard model
  const material = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0, ior: 1.333, transparent: true, side: THREE.DoubleSide });
  material.name = 'sea';
  material.defines = { WATER_Q: 2, WATER_WAVES: WAVE_COUNT };
  let quality = -1;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = vec3( 0.0, 1.0, 0.0 );')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_BEGIN);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nfloat tLumaW( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }\n' + FRAG_PARS)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + FRAG_SURFACE)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = wRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_NORMAL)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FRAG_LIGHTS_END)
      .replace('#include <opaque_fragment>', FRAG_OPAQUE + '\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => 'eoo-sea-q' + quality;
  return {
    material, uniforms, waves,
    /** q: 0 low · 1 medium · 2 high/ultra */
    setQuality(q) {
      if (q === quality) return;
      quality = q;
      material.defines.WATER_Q = q;
      material.defines.WATER_WAVES = q === 0 ? 4 : WAVE_COUNT;
      material.needsUpdate = true;
    },
    dispose() { material.dispose(); },
  };
}
