// POST-PROCESSING — HDR scene target → (AO) → bloom → (god-rays) → one grade pass (tone map, look, vignette, grain)
// → (FXAA when the scene target is not multisampled). Owner: engine.
//
// The pipeline is a handful of full-screen passes run by hand (no EffectComposer ping-pong), so 'low' costs exactly
// one extra pass. Everything is quality-scaled through setQuality(preset).
//
// Look (the art direction lives in GRADE below): AgX tone mapping for soft, detail-holding darks and graceful
// highlight roll-off; then vibrance, a gentle S-curve with a lifted toe, cool shadows / warm highlights, vignette
// and a whisper of grain (which also dithers the dark gradients of the night sky).
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

const PREFILTER = /* glsl */`
varying vec2 vUv;
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThreshold; uniform float uKnee; uniform float uExposure;
vec3 tap( vec2 o ) { vec3 c = texture2D( tSrc, vUv + o * uTexel ).rgb; return clamp( c, vec3( 0.0 ), vec3( 160.0 ) ); }
float mx( vec3 c ) { return max( c.r, max( c.g, c.b ) ); }
void main() {
  vec3 a = tap( vec2( - 0.5, - 0.5 ) ), b = tap( vec2( 0.5, - 0.5 ) ), c = tap( vec2( - 0.5, 0.5 ) ), d = tap( vec2( 0.5, 0.5 ) );
  float wa = 1.0 / ( 1.0 + mx( a ) ), wb = 1.0 / ( 1.0 + mx( b ) ), wc = 1.0 / ( 1.0 + mx( c ) ), wd = 1.0 / ( 1.0 + mx( d ) ); // tames fireflies
  vec3 col = ( a * wa + b * wb + c * wc + d * wd ) / ( wa + wb + wc + wd );
  float br = mx( col ) * uExposure;
  float soft = clamp( br - uThreshold + uKnee, 0.0, 2.0 * uKnee );
  soft = soft * soft / ( 4.0 * uKnee + 1e-4 );
  float k = max( soft, br - uThreshold ) / max( br, 1e-4 );
  gl_FragColor = vec4( col * k * uExposure, 1.0 );
}`;
const DOWN = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel;
vec3 t( float x, float y ) { return texture2D( tSrc, vUv + vec2( x, y ) * uTexel ).rgb; }
void main() {
  vec3 col = t( 0.0, 0.0 ) * 0.125
    + ( t( - 2.0, - 2.0 ) + t( 2.0, - 2.0 ) + t( - 2.0, 2.0 ) + t( 2.0, 2.0 ) ) * 0.03125
    + ( t( 0.0, - 2.0 ) + t( - 2.0, 0.0 ) + t( 2.0, 0.0 ) + t( 0.0, 2.0 ) ) * 0.0625
    + ( t( - 1.0, - 1.0 ) + t( 1.0, - 1.0 ) + t( - 1.0, 1.0 ) + t( 1.0, 1.0 ) ) * 0.125;
  gl_FragColor = vec4( col, 1.0 );
}`;
const UP = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uWeight;
vec3 t( float x, float y ) { return texture2D( tSrc, vUv + vec2( x, y ) * uTexel ).rgb; }
void main() {
  vec3 col = t( 0.0, 0.0 ) * 4.0 + ( t( 0.0, - 1.0 ) + t( - 1.0, 0.0 ) + t( 1.0, 0.0 ) + t( 0.0, 1.0 ) ) * 2.0
    + t( - 1.0, - 1.0 ) + t( 1.0, - 1.0 ) + t( - 1.0, 1.0 ) + t( 1.0, 1.0 );
  gl_FragColor = vec4( col * ( uWeight / 16.0 ), 1.0 );
}`;
const RAY_MASK = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform sampler2D tDepth; uniform vec2 uSun; uniform float uAspect;
void main() {
  float sky = step( 0.999995, texture2D( tDepth, vUv ).x );
  vec3 c = min( texture2D( tSrc, vUv ).rgb, vec3( 14.0 ) );
  vec2 dv = ( vUv - uSun ) * vec2( uAspect, 1.0 );
  float w = smoothstep( 0.75, 0.0, length( dv ) );
  gl_FragColor = vec4( c * sky * w * w, 1.0 );
}`;
const RAY_BLUR = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uSun;
void main() {
  const int N = 28;
  vec2 delta = ( uSun - vUv ) * ( 0.92 / float( N ) );
  float j = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  vec2 p = vUv + delta * j;
  vec3 acc = vec3( 0.0 ); float w = 1.0, tw = 0.0;
  for ( int i = 0; i < N; i ++ ) { acc += texture2D( tSrc, p ).rgb * w; tw += w; w *= 0.955; p += delta; }
  gl_FragColor = vec4( acc / tw, 1.0 );
}`;

const GRADE = /* glsl */`
varying vec2 vUv;
uniform sampler2D tScene; uniform sampler2D tBloom; uniform sampler2D tAO; uniform sampler2D tRays; uniform sampler2D tDepth;
uniform vec2 uTexel; uniform float uBloom; uniform float uAO; uniform float uRays; uniform float uTime;
uniform float uVignette; uniform float uGrain; uniform float uTilt; uniform float uNight; uniform float uVibrance; uniform float uContrast;
uniform vec3 uShadowTint; uniform vec3 uHighTint; uniform float uFade; uniform float uMidSat; uniform float uToe;
#include <tonemapping_pars_fragment>
float eooHash( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
vec3 sceneTap( vec2 uv ) { return texture2D( tScene, uv ).rgb; }
void main() {
  vec3 c = sceneTap( vUv );
  #ifdef EOO_TILT
    // tilt-shift: a soft blur growing toward the top and bottom of the frame (miniature-on-a-table feel)
    float ta = uTilt * smoothstep( 0.24, 0.5, abs( vUv.y - 0.47 ) );
    if ( ta > 0.01 ) {
      vec2 r = uTexel * ta * 3.6 * ( 1.0 / max( uTexel.y * 720.0, 0.25 ) );
      float a0 = eooHash( gl_FragCoord.xy ) * 6.2831;
      vec3 acc = c;
      for ( int i = 0; i < 7; i ++ ) {
        float a = a0 + float( i ) * 2.3998, rad = sqrt( ( float( i ) + 0.5 ) / 7.0 );
        acc += sceneTap( vUv + vec2( cos( a ), sin( a ) ) * rad * r );
      }
      c = acc / 8.0;
    }
  #endif
  #ifdef EOO_AO
    float ao = texture2D( tAO, vUv ).r;
    float isSky = step( 0.999995, texture2D( tDepth, vUv ).x );
    c *= mix( 1.0, mix( ao, 1.0, isSky ), uAO );
  #endif
  c *= toneMappingExposure;
  #ifdef EOO_BLOOM
    c += texture2D( tBloom, vUv ).rgb * uBloom;
  #endif
  #ifdef EOO_RAYS
    c += texture2D( tRays, vUv ).rgb * uRays * toneMappingExposure;
  #endif
  c = max( c, vec3( 0.0 ) );
  // filmic tone map (AgX): exposure is already applied above
  c = AgXToneMapping( c / max( toneMappingExposure, 1e-4 ) );
  c = clamp( c, 0.0, 1.0 );
  // ── the look ──
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  // vibrance: lift muted colours more than already-saturated ones
  float sat = max( c.r, max( c.g, c.b ) ) - min( c.r, min( c.g, c.b ) );
  c = mix( vec3( l ), c, 1.0 + uVibrance * ( 1.0 - sat ) );
  // richer mid-tones: saturation lifted most where the eye reads colour best (not in the deep shadows or the highlights)
  float lp = sqrt( l );
  c = max( mix( vec3( l ), c, 1.0 + uMidSat * 4.0 * lp * ( 1.0 - lp ) * ( 1.0 - 0.7 * uNight ) ), vec3( 0.0 ) );
  // moonlight drains colour toward blue (as the eye does in the dark); what is bright at night (a fire, the ground and
  // walls it lights, a lit window) is seen in colour, so the drain gives way with luminance
  c = mix( c, l * vec3( 0.78, 0.92, 1.22 ), 0.22 * uNight * ( 1.0 - smoothstep( 0.18, 0.5, l ) ) );
  // split toning: cool shadows, warm highlights
  c *= mix( uShadowTint, uHighTint, smoothstep( 0.0, 0.65, l ) );
  // display encoding, then a gentle S-curve around mid grey with a lifted toe so the darks stay readable
  c = pow( clamp( c, 0.0, 1.0 ), vec3( 1.0 / 2.2 ) );
  vec3 s = c * c * ( 3.0 - 2.0 * c );
  c = mix( c, s, uContrast );
  c = c * ( 1.0 - uToe ) + uToe * ( 1.0 - c ) * ( 1.0 - c );
  // vignette
  vec2 q = vUv - 0.5;
  c *= 1.0 - uVignette * smoothstep( 0.18, 0.85, dot( q, q ) * 1.6 );
  // grain (also dithers banding in dark gradients)
  float g = eooHash( gl_FragCoord.xy + fract( uTime ) * 61.7 ) - 0.5;
  c += g * uGrain * ( 0.55 + 0.9 * ( 1.0 - l ) );
  c *= uFade;
  gl_FragColor = vec4( clamp( c, 0.0, 1.0 ), 1.0 );
}`;

export function createPost(engine) {
  const renderer = engine.renderer;
  const quad = new FullScreenQuad(null);
  const mk = (frag, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const LEVELS = 6;
  let w = 2, h = 2, q = null;
  let rtScene = null, rtLdr = null, rtRayA = null, rtRayB = null, gtao = null;
  const bloomRT = [];
  const matPre = mk(PREFILTER, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1.5 }, uKnee: { value: 0.5 }, uExposure: { value: 1 } });
  const matDown = mk(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
  const matUp = mk(UP, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uWeight: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  const matMask = mk(RAY_MASK, { tSrc: { value: null }, tDepth: { value: null }, uSun: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: 1 } });
  const matRay = mk(RAY_BLUR, { tSrc: { value: null }, uSun: { value: new THREE.Vector2(0.5, 0.5) } });
  const gradeU = {
    tScene: { value: null }, tBloom: { value: null }, tAO: { value: null }, tRays: { value: null }, tDepth: { value: null },
    uTexel: { value: new THREE.Vector2() }, uBloom: { value: 0.16 }, uAO: { value: 0.85 }, uRays: { value: 0 }, uTime: { value: 0 },
    uVignette: { value: 0.3 }, uGrain: { value: 0.018 }, uTilt: { value: 0 }, uNight: { value: 0 }, uVibrance: { value: 0.34 }, uContrast: { value: 0.34 },
    // deep cool shadows, warm sunlight; the toe is lifted only a touch so shade stays soft but dark
    uShadowTint: { value: new THREE.Vector3(0.915, 0.972, 1.095) }, uHighTint: { value: new THREE.Vector3(1.045, 1.0, 0.935) }, uFade: { value: 1 },
    uMidSat: { value: 0.16 }, uToe: { value: 0.011 },
  };
  let matGrade = mk(GRADE, gradeU, { defines: {} });
  const matFxaa = mk(FXAAShader.fragmentShader, { tDiffuse: { value: null }, resolution: { value: new THREE.Vector2() } });
  matFxaa.vertexShader = FXAAShader.vertexShader;
  const sunNdc = new THREE.Vector3(), camDir = new THREE.Vector3();

  function disposeTargets() {
    for (const t of [rtScene, rtLdr, rtRayA, rtRayB, ...bloomRT]) if (t) { if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); }
    bloomRT.length = 0; rtScene = rtLdr = rtRayA = rtRayB = null;
    if (gtao) { gtao.dispose(); gtao = null; }
  }
  function build() {
    disposeTargets();
    if (!q) return;
    const needDepth = q.ao > 0 || q.godrays;
    rtScene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: q.msaa | 0, depthBuffer: true, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    rtScene.texture.name = 'eoo.scene';
    if (needDepth) { rtScene.depthTexture = new THREE.DepthTexture(w, h); rtScene.depthTexture.minFilter = rtScene.depthTexture.magFilter = THREE.NearestFilter; }
    const half = (d) => new THREE.WebGLRenderTarget(Math.max(2, Math.round(w / d)), Math.max(2, Math.round(h / d)), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    if (q.bloom) for (let i = 0; i < LEVELS; i++) { if (Math.min(w, h) / (2 << i) < 4) break; bloomRT.push(half(2 << i)); }
    if (q.godrays) { rtRayA = half(4); rtRayB = half(4); }
    if (!(q.msaa > 0)) rtLdr = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    if (q.ao > 0) {
      try {
        const aw = q.ao >= 2 ? w : Math.round(w / 2), ah = q.ao >= 2 ? h : Math.round(h / 2);
        gtao = new GTAOPass(engine.scene, engine.camera, aw, ah);
        gtao.setGBuffer(rtScene.depthTexture, undefined);
        gtao.output = GTAOPass.OUTPUT.Off;
        gtao.updateGtaoMaterial({ radius: 3, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: q.ao >= 2 ? 12 : 8, distanceFallOff: 1, screenSpaceRadius: false });
        gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1, rings: 2, samples: q.ao >= 2 ? 12 : 8 });
      } catch (e) { console.warn('[engine] ambient occlusion unavailable', e); gtao = null; }
    }
    const defs = {};
    if (bloomRT.length) defs.EOO_BLOOM = 1;
    if (gtao) defs.EOO_AO = 1;
    if (q.godrays) defs.EOO_RAYS = 1;
    if (tilt) defs.EOO_TILT = 1;
    matGrade.dispose();
    matGrade = mk(GRADE, gradeU, { defines: defs });
    gradeU.uTexel.value.set(1 / w, 1 / h);
    matFxaa.uniforms.resolution.value.set(1 / w, 1 / h);
  }
  let tilt = false;

  function pass(material, target) {
    renderer.setRenderTarget(target);
    quad.material = material;
    quad.render(renderer);
  }

  return {
    get sceneTarget() { return rtScene; },
    get depthTexture() { return rtScene ? rtScene.depthTexture : null; },
    gradeUniforms: gradeU,
    setQuality(preset) { q = preset; build(); },
    setSize(pw, ph) { pw = Math.max(2, pw | 0); ph = Math.max(2, ph | 0); if (pw === w && ph === h && rtScene) return; w = pw; h = ph; build(); },
    setTiltShift(on) { on = !!on; if (on !== tilt) { tilt = on; if (q) build(); } },
    restore() { build(); },
    /**
     * Render the frame. look: {exposure, night 0..1, tilt 0..1, rays: {dir:Vector3, strength}, fade 0..1, aoRadius}
     * Returns nothing; engine.stats are read by the caller from renderer.info after the scene pass via onScene().
     */
    render(scene, camera, time, look, onScene) {
      if (!rtScene) return;
      const prevAuto = renderer.autoClear;
      renderer.autoClear = true;
      renderer.toneMappingExposure = look.exposure;
      renderer.setRenderTarget(rtScene);
      renderer.render(scene, camera);
      if (onScene) onScene();
      renderer.autoClear = false;
      // ambient occlusion
      if (gtao) {
        gtao.updateGtaoMaterial({ radius: look.aoRadius });
        gtao.render(renderer, null, rtScene);
        gradeU.tAO.value = gtao.gtaoMap; gradeU.tDepth.value = rtScene.depthTexture;
      }
      // bloom: prefilter → blur down the mip chain → tent-filter back up, accumulating
      if (bloomRT.length) {
        matPre.uniforms.tSrc.value = rtScene.texture; matPre.uniforms.uTexel.value.set(1 / w, 1 / h); matPre.uniforms.uExposure.value = look.exposure;
        pass(matPre, bloomRT[0]);
        for (let i = 1; i < bloomRT.length; i++) { matDown.uniforms.tSrc.value = bloomRT[i - 1].texture; matDown.uniforms.uTexel.value.set(1 / bloomRT[i - 1].width, 1 / bloomRT[i - 1].height); pass(matDown, bloomRT[i]); }
        for (let i = bloomRT.length - 1; i > 0; i--) { matUp.uniforms.tSrc.value = bloomRT[i].texture; matUp.uniforms.uTexel.value.set(1 / bloomRT[i].width, 1 / bloomRT[i].height); matUp.uniforms.uWeight.value = 1.15; pass(matUp, bloomRT[i - 1]); }
        gradeU.tBloom.value = bloomRT[0].texture;
      }
      // god-rays: shafts streaming from the sun through gaps in cloud and past mountains
      let rays = 0;
      if (rtRayA && look.rays && look.rays.strength > 0.002) {
        camera.getWorldDirection(camDir);
        const facing = camDir.dot(look.rays.dir);
        if (facing > 0.15) {
          sunNdc.copy(camera.position).addScaledVector(look.rays.dir, 10000).project(camera);
          const sx = sunNdc.x * 0.5 + 0.5, sy = sunNdc.y * 0.5 + 0.5;
          const off = Math.max(Math.abs(sunNdc.x), Math.abs(sunNdc.y));
          rays = look.rays.strength * Math.min(1, (facing - 0.15) * 3) * Math.max(0, 1 - Math.max(0, off - 1) * 1.6);
          if (rays > 0.002) {
            matMask.uniforms.tSrc.value = rtScene.texture; matMask.uniforms.tDepth.value = rtScene.depthTexture; matMask.uniforms.uSun.value.set(sx, sy); matMask.uniforms.uAspect.value = w / h;
            pass(matMask, rtRayA);
            matRay.uniforms.tSrc.value = rtRayA.texture; matRay.uniforms.uSun.value.set(sx, sy);
            pass(matRay, rtRayB);
            gradeU.tRays.value = rtRayB.texture;
          }
        }
      }
      gradeU.uRays.value = rays;
      gradeU.tScene.value = rtScene.texture;
      gradeU.uTime.value = time; gradeU.uNight.value = look.night; gradeU.uTilt.value = look.tilt; gradeU.uFade.value = look.fade;
      if (rtLdr) {
        pass(matGrade, rtLdr);
        matFxaa.uniforms.tDiffuse.value = rtLdr.texture;
        pass(matFxaa, null);
      } else pass(matGrade, null);
      renderer.autoClear = prevAuto;
    },
    dispose() { disposeTargets(); quad.dispose(); for (const m of [matPre, matDown, matUp, matMask, matRay, matGrade, matFxaa]) m.dispose(); },
  };
}
