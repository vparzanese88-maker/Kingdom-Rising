// SKY DOME — atmosphere (Rayleigh + Mie look), sun disc, moon, stars and galactic band, and the ray-marched cloud
// layer, all in one shader drawn on a camera-centred sphere at the far plane (after the opaque scene, so hidden
// pixels cost nothing). Owner: engine.
//
// A second, cheaper variant of the same shader (no discs, no stars, flat clouds) renders into a small cube map
// that lighting.js prefilters into the scene's image-based lighting.
import * as THREE from 'three';
import { SKY } from './atmosphere.js';
import { CLOUD_SHADER } from './clouds.js';

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 );
  gl_Position = p.xyww; // pinned to the far plane
}
`;

const ATMOSPHERE = /* glsl */`
uniform vec3 uSunDir;      // astronomical sun
uniform vec3 uSunLow;      // reddened sunlight feeding the horizon band
uniform vec3 uSunHigh;     // sunlight feeding the upper air
uniform vec3 uNightZen;
uniform vec3 uNightHor;
uniform float uTauM;       // haze optical depth at the zenith
uniform float uSkyDim;
const vec3 EOO_BETA_R = vec3( ${SKY.BETA_R[0]}, ${SKY.BETA_R[1]}, ${SKY.BETA_R[2]} );
/** Clear-sky radiance. Mirrors skyRadiance() in atmosphere.js. */
vec3 eooAtmosphere( vec3 d ) {
  float hc = max( d.y, 0.0 );
  float am = 1.0 / ( hc + 0.045 );                       // relative air mass: 1 overhead, ~22 at the horizon
  float mu = dot( d, uSunDir );
  vec3 sat = 1.0 - exp( - EOO_BETA_R * am );             // blue overhead, saturating to white toward the horizon
  vec3 light = mix( uSunLow, uSunHigh, 1.0 - exp( - hc * 5.0 ) );
  float pR = 0.75 * ( 1.0 + mu * mu );
  const float g = ${SKY.MIE_G};
  float pM = ( 1.0 - g * g ) / pow( 1.0 + g * g - 2.0 * g * mu, 1.5 ) * 0.25;
  vec3 ray = light * pR * sat * mix( 1.0, 0.46, sat.g ) * ${SKY.RAY_K.toFixed(2)};
  vec3 mie = uSunLow * ( pM + 0.3 ) * ( 1.0 - exp( - uTauM * am ) ) * ${SKY.MIE_K.toFixed(2)};
  return ( ray + mie + mix( uNightHor, uNightZen, sqrt( hc ) ) ) * uSkyDim;
}
`;

const CELESTIAL = /* glsl */`
uniform vec3 uSunDisc;     // HDR radiance of the solar disc
uniform vec3 uMoonDir;
uniform vec3 uMoonX;
uniform vec3 uMoonY;
uniform vec3 uMoonColor;
uniform float uStars;
uniform mat3 uStarMat;     // rotation of the celestial sphere
vec3 eooHash3( vec3 p ) {
  p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
  p += dot( p, p.yxz + 33.33 );
  return fract( ( p.xxy + p.yxx ) * p.zyx );
}
vec3 eooStarLayer( vec3 d, float scale, float density, float radius ) {
  vec3 p = d * scale, ip = floor( p ), fp = fract( p );
  vec3 h = eooHash3( ip );
  if ( h.z > density ) return vec3( 0.0 );
  float dist = length( fp - ( 0.5 + ( h - 0.5 ) * 0.6 ) );
  float mag = pow( fract( h.x * 17.3 + h.y * 5.1 ), 7.0 ) * 0.95 + 0.05;          // few bright, many faint
  float tw = 0.72 + 0.28 * sin( uEooTime * ( 1.5 + h.y * 4.5 ) + h.x * 50.0 );    // twinkle
  vec3 tint = mix( vec3( 1.0, 0.8, 0.58 ), vec3( 0.68, 0.8, 1.0 ), fract( h.x * 9.7 ) );
  return tint * mag * tw * smoothstep( radius, radius * 0.25, dist );
}
vec3 eooNightSky( vec3 d ) {
  vec3 s = uStarMat * d;
  // the galaxy: a band of unresolved light with dark dust lanes, and denser stars along it
  float lat = dot( s, vec3( 0.36, 0.48, 0.8 ) );
  float band = exp( - lat * lat * 14.0 );
  vec2 guv = vec2( atan( s.z, s.x ) * 0.6, lat * 1.6 + s.y * 0.2 );
  vec4 gn = texture2D( uEooNoise, guv * 0.55 );
  vec4 gn2 = texture2D( uEooNoise, guv * 1.9 + 0.31 );
  float dust = smoothstep( 0.42, 0.62, gn.g * 0.6 + gn2.b * 0.4 );
  vec3 col = vec3( 0.42, 0.5, 0.78 ) * band * ( 0.25 + gn.b * 0.9 ) * mix( 1.0, 0.25, dust * band ) * 0.02;
  col += vec3( 0.75, 0.55, 0.5 ) * band * band * gn2.g * 0.006;
  col += eooStarLayer( s, 58.0, 0.1 + band * 0.08, 0.14 ) * 2.6;
  col += eooStarLayer( s, 131.0, 0.26 + band * 0.3, 0.2 ) * 0.9;
  col += eooStarLayer( s.zxy, 233.0, 0.3 + band * 0.4, 0.26 ) * 0.32;
  return col;
}
vec3 eooMoon( vec3 d ) {
  const float MR = 0.027;
  float cm = dot( d, uMoonDir );
  vec3 col = uMoonColor * ( 0.05 * pow( max( cm, 0.0 ), 900.0 ) + 0.012 * pow( max( cm, 0.0 ), 60.0 ) ); // soft glow
  if ( cm > 0.999 ) {
    vec2 q = vec2( dot( d, uMoonX ), dot( d, uMoonY ) ) / MR;
    float r2 = dot( q, q );
    if ( r2 < 1.0 ) {
      float z = sqrt( 1.0 - r2 );
      vec3 n = vec3( q, z );
      vec3 L = normalize( vec3( dot( uSunDir, uMoonX ), dot( uSunDir, uMoonY ), - dot( uSunDir, uMoonDir ) ) );
      float lit = smoothstep( - 0.1, 0.4, dot( n, L ) );
      vec4 mn = texture2D( uEooNoise, q * 0.16 + 0.27 );
      float maria = smoothstep( 0.38, 0.62, mn.g * 0.65 + mn.b * 0.35 );
      float crater = smoothstep( 0.6, 0.75, texture2D( uEooNoise, q * 0.7 + 0.11 ).a );
      float albedo = mix( 0.5, 1.0, maria ) * ( 1.0 - crater * 0.12 );
      col += uMoonColor * albedo * lit * ( 0.55 + 0.45 * pow( z, 0.4 ) ) * smoothstep( 1.0, 0.92, r2 );
    }
  }
  return col;
}
vec3 eooSun( vec3 d ) {
  const float SR = 0.0125; // stylised: a little larger than life
  float cs = dot( d, uSunDir );
  float a = acos( clamp( cs, - 1.0, 1.0 ) );
  float disc = smoothstep( SR, SR * 0.86, a );
  float limb = 0.65 + 0.35 * sqrt( max( 1.0 - ( a / SR ) * ( a / SR ), 0.0 ) );
  return uSunDisc * ( disc * limb + 0.012 * pow( max( cs, 0.0 ), 1800.0 ) );
}
`;

const FRAG = /* glsl */`
varying vec3 vDir;
uniform float uFlash;
EOO_SHARED_PARS_HERE
${ATMOSPHERE}
#ifndef EOO_ENV
${CELESTIAL}
#endif
${CLOUD_SHADER}
void main() {
  vec3 d = normalize( vDir );
  vec3 col = eooAtmosphere( d );
  #ifndef EOO_ENV
    float aboveHorizon = smoothstep( - 0.03, 0.02, d.y );
    if ( uStars > 0.002 && d.y > - 0.03 ) col += eooNightSky( d ) * uStars * aboveHorizon * smoothstep( 0.0, 0.18, d.y + 0.03 );
    col += eooMoon( d ) * aboveHorizon;
    col += eooSun( d ) * aboveHorizon;
  #else
    // below the horizon the environment sees dim ground bounce, not sky
    col = mix( col * vec3( 0.34, 0.3, 0.26 ), col, smoothstep( - 0.25, 0.02, d.y ) );
  #endif
  col += vec3( 0.55, 0.6, 0.8 ) * uFlash * ( 0.35 + 0.65 * smoothstep( - 0.1, 0.5, d.y ) );
  // haze toward the horizon — the same fog the land receives, so sky and far sea meet seamlessly
  vec3 far = cameraPosition + d * 24000.0;
  vec4 clouds = eooClouds( d );
  col = eooFog( col, far );
  // the last few degrees above the horizon thicken into plain haze (the far sea fades to the same colour)
  vec3 hz = mix( uEooFogColor, uEooFogSunColor, pow( max( dot( d, uEooSunDir ), 0.0 ), uEooFog2.x ) );
  col = mix( col, hz, ( 1.0 - smoothstep( -0.004, 0.05, d.y ) ) * 0.8 );
  col = col * clouds.a + clouds.rgb;
  gl_FragColor = vec4( max( col, vec3( 0.0 ) ), 1.0 );
}
`;

export function createSky(engine, shared, atmo) {
  const uniforms = {
    ...shared.uniforms,
    uSunDir: { value: atmo.sunDir }, uSunLow: { value: atmo.sunLow }, uSunHigh: { value: atmo.sunHigh },
    uNightZen: { value: atmo.nightZen }, uNightHor: { value: atmo.nightHor }, uTauM: { value: 0.04 }, uSkyDim: { value: 1 },
    uSunDisc: { value: atmo.sunDisc }, uMoonDir: { value: atmo.moonDir }, uMoonX: { value: new THREE.Vector3(1, 0, 0) }, uMoonY: { value: new THREE.Vector3(0, 0, 1) },
    uMoonColor: { value: atmo.moonColor }, uStars: { value: 0 }, uStarMat: { value: new THREE.Matrix3() }, uFlash: { value: 0 },
    uCloudSun: { value: atmo.cloudSun }, uCloudAmbTop: { value: atmo.cloudAmbTop }, uCloudAmbBot: { value: atmo.cloudAmbBot }, uCloudLightDir: { value: atmo.cloudLightDir },
    uCloudP: { value: new THREE.Vector4(1800, 1400, 1, 0) },
  };
  const frag = FRAG.replace('EOO_SHARED_PARS_HERE', shared.glsl.pars);
  const geo = new THREE.IcosahedronGeometry(1, 4);
  function makeMaterial(defines) {
    const m = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: frag, defines, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, toneMapped: false });
    m.userData.eooNoSetup = true;
    return m;
  }
  let material = makeMaterial({ EOO_CLOUD_STEPS: 0, EOO_CLOUD_LIGHT: 0 });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false; mesh.renderOrder = 9000; mesh.matrixAutoUpdate = false; mesh.name = 'sky';

  // environment variant in its own tiny scene (rendered to a cube map by lighting.js)
  const envScene = new THREE.Scene();
  const envMesh = new THREE.Mesh(geo, makeMaterial({ EOO_ENV: 1, EOO_CLOUD_STEPS: 0, EOO_CLOUD_LIGHT: 0 }));
  envMesh.frustumCulled = false;
  envScene.add(envMesh);

  const axis = new THREE.Vector3(0, Math.sin(SKY.LATITUDE), -Math.cos(SKY.LATITUDE)), m4 = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0), alt = new THREE.Vector3(1, 0, 0);

  return {
    mesh, envScene, uniforms,
    setQuality(q) {
      const steps = q.cloudSteps | 0, light = q.cloudLight | 0;
      if (material.defines.EOO_CLOUD_STEPS !== steps || material.defines.EOO_CLOUD_LIGHT !== light) {
        material.dispose();
        material = makeMaterial({ EOO_CLOUD_STEPS: steps, EOO_CLOUD_LIGHT: light });
        mesh.material = material;
      }
    },
    update(flash, cloudP) {
      uniforms.uTauM.value = atmo.tauM; uniforms.uSkyDim.value = atmo.skyDim; uniforms.uStars.value = atmo.stars; uniforms.uFlash.value = flash;
      m4.makeRotationAxis(axis, -atmo.starAngle); uniforms.uStarMat.value.setFromMatrix4(m4);
      const mx = uniforms.uMoonX.value, my = uniforms.uMoonY.value;
      mx.crossVectors(Math.abs(atmo.moonDir.y) > 0.98 ? alt : up, atmo.moonDir).normalize(); my.crossVectors(atmo.moonDir, mx).normalize();
      uniforms.uCloudP.value.copy(cloudP);
    },
    dispose() { geo.dispose(); material.dispose(); envMesh.material.dispose(); },
  };
}
