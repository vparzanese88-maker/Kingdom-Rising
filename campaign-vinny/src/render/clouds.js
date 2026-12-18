// CLOUDS — the ray-marched cloud layer (GLSL used inside the sky dome shader) and the CPU state that drives it,
// the cloud shadows on the land (shared uniforms) and the mist band round the sacred summit. Owner: engine.
//
// One tileable noise tile (shared.uniforms.uEooNoise) shapes everything: its low channels make the weather map
// (where clouds are), which the sky marches as a slab between two shells of a small "planet" so the layer dips
// behind the horizon, and which every material samples along the sun ray for cloud shadows — so a shadow on the
// ground always has its cloud above it.
import * as THREE from 'three';

/** Cloud base altitude (m). The divine camera always stays below it. */
const CLOUD_BASE = 3300;

export const CLOUD_SHADER = /* glsl */`
uniform vec3 uCloudSun;       // light on the clouds (colour × strength)
uniform vec3 uCloudAmbTop;
uniform vec3 uCloudAmbBot;
uniform vec3 uCloudLightDir;
uniform vec4 uCloudP;         // x base altitude (m) · y thickness (m) · z extinction (1/m) · w storm 0..1
const float EOO_RP = 60000.0; // radius of the little planet the layer wraps (bends clouds down to the horizon)
float eooHG( float mu, float g ) { return ( 1.0 - g * g ) / pow( 1.0 + g * g - 2.0 * g * mu, 1.5 ); }
/** Density 0..1 of the layer at a point (hf = height fraction in the layer). deep: 0 at a thin edge … 1 in a core. */
float eooCloudDensity( vec2 xz, float hf, float lod, bool detail, out float deep ) {
  vec2 uv = xz * uEooCloud.z + uEooCloudOfs.xy;
  vec4 n = textureLod( uEooNoise, uv, lod );
  float f = n.r * 0.3 + n.g * 0.45 + n.b * 0.25;
  // billows: a mid-scale push on the weather map, sheared with height so towers lean and overhang
  vec4 m = textureLod( uEooNoise, uv * 4.0 + vec2( hf * 0.07, - hf * 0.05 ) + uEooCloudOfs.zw * 0.25, lod );
  f += ( m.g * 0.6 + m.b * 0.4 - 0.5 ) * 0.15;
  float h = clamp( hf, 0.0, 1.0 );
  float e = f - uEooCloud.x - h * sqrt( h ) * mix( 0.24, 0.07, uCloudP.w );   // tops are narrower than bases; storms tower
  deep = clamp( e * 4.5, 0.0, 1.0 );
  float base = smoothstep( 0.0, 0.15, e ) * smoothstep( 0.0, 0.07, hf ) * smoothstep( 1.0, 0.78, hf );
  if ( base <= 0.002 || ! detail ) return base;
  vec4 dn = textureLod( uEooNoise, uv * 15.0 + vec2( hf * 0.31, - hf * 0.23 ) + uEooCloudOfs.zw, lod );
  float k = ( dn.b * 0.55 + dn.a * 0.45 ) * 0.56;                              // wisps eaten out of the edges
  return clamp( ( base - k ) / ( 1.0 - k ), 0.0, 1.0 );
}
/** Clouds along a view direction: rgb = light scattered toward the eye, a = transmittance of what lies behind. */
vec4 eooClouds( vec3 d ) {
  if ( d.y < 0.012 ) return vec4( 0.0, 0.0, 0.0, 1.0 );
  float camY = max( cameraPosition.y, 0.0 );
  float r0 = EOO_RP + camY, b = r0 * d.y;
  float rb = EOO_RP + max( uCloudP.x, camY + 50.0 ), rt = rb + uCloudP.y;
  float t0 = - b + sqrt( max( b * b - r0 * r0 + rb * rb, 0.0 ) );
  float mu = dot( d, uCloudLightDir );
  float phase = mix( 1.0, min( eooHG( mu, 0.62 ), 7.0 ), 0.45 );
  float curve = ( 1.0 - d.y * d.y ) / ( 2.0 * EOO_RP );
  float horizon = smoothstep( 0.012, 0.075, d.y );
  float deep, dd;
  #if EOO_CLOUD_STEPS > 0
    float t1 = - b + sqrt( max( b * b - r0 * r0 + rt * rt, 0.0 ) );
    float tEnd = min( t1, t0 + uCloudP.y * 4.5 );
    float dt = ( tEnd - t0 ) / float( EOO_CLOUD_STEPS );
    float t = t0 + dt * ( 0.15 + 0.7 * fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) );
    float lod = clamp( log2( max( t0 * 0.0014 / 35.0, 1.0 ) ), 0.0, 5.0 );
    float od = min( uCloudP.z * dt, 1.6 );   // optical depth of one full-density step, capped so several samples blend (no slicing)
    float T = 1.0;
    vec3 L = vec3( 0.0 );
    for ( int i = 0; i < EOO_CLOUD_STEPS; i ++ ) {
      vec2 xz = cameraPosition.xz + d.xz * t;
      float hf = ( camY + d.y * t + t * t * curve - uCloudP.x ) / uCloudP.y;
      float dens = eooCloudDensity( xz, hf, lod, true, deep );
      if ( dens > 0.004 ) {
        float hfc = clamp( hf, 0.0, 1.0 );
        float dl = deep * ( 1.0 - hfc ) * uCloudP.y * 0.12;   // cloud overhead
        #if EOO_CLOUD_LIGHT > 0
          for ( int j = 1; j <= EOO_CLOUD_LIGHT; j ++ ) {
            float sl = uCloudP.y * 0.17 * float( j );
            dl += eooCloudDensity( xz + uCloudLightDir.xz * sl, hf + uCloudLightDir.y * sl / uCloudP.y, lod + 1.0, false, dd ) * uCloudP.y * 0.17;
          }
        #else
          dl += dens * ( 1.0 - hfc ) * uCloudP.y * 0.3;
        #endif
        // Beer's law with a soft multiple-scattering floor so cores stay grey rather than black
        float tau = dl * uCloudP.z;
        float beer = max( exp( - tau ), 0.32 * exp( - tau * 0.2 ) );
        vec3 amb = mix( uCloudAmbBot * ( 0.4 + 1.0 * ( 1.0 - deep ) * ( 1.0 - deep ) ), uCloudAmbTop, smoothstep( 0.0, 0.9, hfc ) );
        vec3 S = uCloudSun * beer * phase + amb;
        float a = 1.0 - exp( - dens * od );
        L += T * a * S;
        T *= 1.0 - a;
        if ( T < 0.02 ) { T = 0.0; break; }
      }
      t += dt;
    }
    vec4 fg = eooFogTerm( cameraPosition + d * min( mix( t0, tEnd, 0.25 ), 9000.0 ) );
    L = L * fg.a + fg.rgb * ( 1.0 - T );
    return vec4( L * horizon, mix( 1.0, T, horizon ) );
  #else
    // flat clouds: one sample of the weather map on the layer's lower third, shaded by the cover toward the light
    float rm = rb + uCloudP.y * 0.3;
    float t = - b + sqrt( max( b * b - r0 * r0 + rm * rm, 0.0 ) );
    float lod = clamp( log2( max( t * 0.0014 / 35.0, 1.0 ) ), 0.0, 5.0 );
    vec2 xz = cameraPosition.xz + d.xz * t;
    float c = eooCloudDensity( xz, 0.3, lod, true, deep );
    float c2 = eooCloudDensity( xz + uCloudLightDir.xz * 420.0, 0.5, lod, false, dd );
    float shade = clamp( 1.0 - c2 * 0.6 - deep * 0.35, 0.0, 1.0 );
    vec3 S = uCloudSun * ( 0.18 + 0.82 * shade ) * phase + mix( uCloudAmbBot * ( 0.4 + 1.0 * ( 1.0 - deep ) * ( 1.0 - deep ) ), uCloudAmbTop, shade * 0.6 );
    float a = smoothstep( 0.0, 0.5, c ) * 0.94;
    vec4 fg = eooFogTerm( cameraPosition + d * min( t, 9000.0 ) );
    S = S * fg.a + fg.rgb;
    return vec4( S * a * horizon, 1.0 - a * horizon );
  #endif
}
`;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * CPU side: drifts the pattern with the wind, converts weather into coverage / thickness / shadow strength and
 * places the summit mist band. Writes shared uniforms; returns the `uCloudP` vector for the sky shader.
 */
export function createCloudState(shared) {
  const u = shared.uniforms, cloudP = new THREE.Vector4(CLOUD_BASE, 1500, 0.0036, 0);
  let ox = 0.13, oz = 0.41, dx = 0, dz = 0;
  return {
    cloudP,
    /**
     * @param rdt real seconds · drift 0..n time scale of the drift (0 when the world is paused)
     * @param w smoothed weather {cloud, storm, rain, fog} · wind {x, z, speed}
     */
    update(rdt, drift, w, wind, atmo, peak, seaLevel) {
      const sp = (4 + wind.speed * 9) * drift; // visual metres per second: quick enough that shadows visibly travel
      ox -= wind.x * sp * rdt / shared.CLOUD_PATTERN_M; oz -= wind.z * sp * rdt / shared.CLOUD_PATTERN_M;
      dx -= wind.x * sp * rdt * 1.9 / shared.CLOUD_PATTERN_M * 7 + rdt * drift * 0.0011; dz -= wind.z * sp * rdt * 1.9 / shared.CLOUD_PATTERN_M * 7;
      ox -= Math.floor(ox); oz -= Math.floor(oz); dx -= Math.floor(dx); dz -= Math.floor(dz);
      u.uEooCloudOfs.value.set(ox, oz, dx, dz);
      const cover = clamp01(w.cloud), storm = clamp01(w.storm + w.rain * 0.4);
      cloudP.y = 1300 + storm * 1500 + cover * 300;
      cloudP.z = 0.0034 + storm * 0.0035;
      cloudP.w = storm;
      // key light dimmed under a cloud (never to black: the land must stay readable), softer under the moon and as the deck closes
      const strength = (0.66 - cover * cover * 0.12) * (atmo.keyIsMoon ? 0.7 : 1);
      u.uEooCloud.value.set(shared.coverThreshold(cover * 0.98), cover < 0.02 ? 0 : strength, 1 / shared.CLOUD_PATTERN_M, cloudP.x + cloudP.y * 0.3);
      // the cloud sea round the summit: a faint veil hugging the peak in fair weather (a wider one drifts out over the
      // lowland and reads as fog patches on a clear day), swelling into a full collar with cloud, fog and storm
      const ph = Math.max(120, peak.h - seaLevel), veil = clamp01((cover - 0.3) / 0.4);
      const thick = veil * veil * (3 - 2 * veil);
      u.uEooMist.value.set(peak.x, peak.z, seaLevel + ph * (0.66 - thick * 0.04 - storm * 0.08), 0.00035 + thick * 0.0028 + storm * 0.003 + clamp01(w.fog) * 0.003);
      u.uEooMist2.value.set(200 + ph * 0.3 + thick * (130 + ph * 0.15 + 320) + storm * 450, 18 + ph * 0.03 + thick * (8 + ph * 0.015 + 24) + storm * 45, 0, 0);
      u.uEooMistColor.value.copy(atmo.mistColor);
    },
  };
}
