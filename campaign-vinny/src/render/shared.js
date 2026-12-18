// SHARED SHADER STATE — one set of uniforms + GLSL chunks that every material in the game shares, and the
// `setupMaterial` patch that injects them. Owner: engine.
//
// What a patched material gets:
//   · cascaded sun/moon shadows (three's CSM shader chunk, driven by lighting.js)
//   · drifting cloud shadows on the direct light
//   · height-aware exponential fog + aerial perspective tinted toward the sun, and the summit mist band
//   · (library surfaces only) macro weathering in world space, rain wetness and settled snow
//
// Custom shaders that cannot be patched use the same pieces by hand through `engine.shared`:
//   uniforms: { ...engine.shared.uniforms, ...yours }          (the uniform objects are shared: values stay live)
//   fragment: engine.shared.glsl.pars  then  col = eooFog(col, worldPos);   sun *= eooCloudShadow(worldPos);
// (`cameraPosition` and `viewMatrix` are three.js built-ins of ShaderMaterial.)
import * as THREE from 'three';
import { CSMShader } from 'three/examples/jsm/csm/CSMShader.js';
import { synthNoiseTile } from './textures.js';

/** Cloud pattern: one repeat of the noise tile in metres, and the weights of its channels (kept in sync with GLSL). */
const CLOUD_PATTERN_M = 9000;
const CLOUD_W = [0.3, 0.45, 0.25];

const PARS = /* glsl */`
#ifndef EOO_SHARED_PARS
#define EOO_SHARED_PARS
uniform float uEooTime;
uniform vec3 uEooSunDir;       // unit vector toward the key light (sun by day, moon by night)
uniform vec3 uEooFogColor;     // haze colour at the horizon
uniform vec3 uEooFogSunColor;  // haze colour looking toward the key light
uniform vec4 uEooFog;          // x density at sea level (1/m) · y height falloff (1/m) · z sea level · w uniform aerial density (1/m)
uniform vec4 uEooFog2;         // x sun-glow exponent · y max opacity · z,w unused
uniform sampler2D uEooNoise;   // tileable fbm tile (r,g,b,a = 2,4,8,16 cells)
uniform vec4 uEooCloud;        // x coverage threshold · y shadow strength · z 1/pattern size (1/m) · w cloud base altitude (m)
uniform vec4 uEooCloudOfs;     // xy wind drift of the pattern (uv) · zw drift of the detail layer
uniform vec4 uEooMist;         // xy summit xz · z band centre height · w density (1/m), 0 = off
uniform vec4 uEooMist2;        // x band radius · y half thickness · z,w unused
uniform vec3 uEooMistColor;
uniform vec4 uEooWeather;      // x wetness · y snow cover · z lightning flash · w night (0..1)

/** Cloud cover 0..1 at a pattern uv (the same field the sky's cloud layer is built on). */
float eooCloudCover(vec2 uv) {
  vec4 n = texture2D(uEooNoise, uv);
  return smoothstep(uEooCloud.x, uEooCloud.x + 0.11, n.r * ${CLOUD_W[0]} + n.g * ${CLOUD_W[1]} + n.b * ${CLOUD_W[2]});
}
/** Fraction of direct light left at a world position after cloud shadows (1 = full sun). */
float eooCloudShadow(vec3 wp) {
  float t = (uEooCloud.w - wp.y) / max(uEooSunDir.y, 0.22);
  vec2 uv = (wp.xz + uEooSunDir.xz * t) * uEooCloud.z + uEooCloudOfs.xy;
  return 1.0 - eooCloudCover(uv) * uEooCloud.y;
}
/** Fog between the camera and a world position: rgb = in-scattered light, a = transmittance. */
vec4 eooFogTerm(vec3 wp) {
  vec3 v = wp - cameraPosition;
  float d = length(v);
  vec3 dir = v / max(d, 1e-3);
  float k = uEooFog.y * v.y;
  float integ = abs(k) > 1e-3 ? (1.0 - exp(-k)) / k : 1.0 - 0.5 * k;
  float od = uEooFog.x * exp(-uEooFog.y * max(cameraPosition.y - uEooFog.z, -30.0)) * d * integ + uEooFog.w * d;
  float fog = min(1.0 - exp(-od), uEooFog2.y);
  float sunAmt = pow(max(dot(dir, uEooSunDir), 0.0), uEooFog2.x);
  vec3 fogCol = mix(uEooFogColor, uEooFogSunColor, sunAmt);
  float mist = 0.0;
  if (uEooMist.w > 0.0) {
    float y0 = uEooMist.z - uEooMist2.y, y1 = uEooMist.z + uEooMist2.y;
    float ta = 0.0, tb = d;
    if (abs(dir.y) > 1e-4) {
      float t0 = (y0 - cameraPosition.y) / dir.y, t1 = (y1 - cameraPosition.y) / dir.y;
      ta = max(min(t0, t1), 0.0); tb = min(max(t0, t1), d);
    } else if (cameraPosition.y < y0 || cameraPosition.y > y1) { tb = -1.0; }
    if (tb > ta) {
      float len = tb - ta, acc = 0.0;
      for (int i = 0; i < 2; i++) {
        vec3 p = cameraPosition + dir * (ta + len * (0.25 + 0.5 * float(i)));
        float rad = 1.0 - smoothstep(0.5, 1.0, length(p.xz - uEooMist.xy) / uEooMist2.x);
        if (rad > 0.0) {
          float vy = (p.y - uEooMist.z) / uEooMist2.y;
          vec4 n = textureLod(uEooNoise, p.xz * 0.0011 + uEooCloudOfs.xy * 5.0, 0.0);
          acc += rad * (1.0 - vy * vy) * smoothstep(0.4, 0.68, n.g * 0.55 + n.b * 0.45);
        }
      }
      mist = 1.0 - exp(-acc * 0.5 * len * uEooMist.w);
    }
  }
  return vec4(uEooMistColor * mist * (1.0 - fog) + fogCol * fog, (1.0 - mist) * (1.0 - fog));
}
vec3 eooFog(vec3 color, vec3 wp) { vec4 f = eooFogTerm(wp); return color * f.a + f.rgb; }
#endif
`;

// Surface weathering for library materials (MeshStandardMaterial only). EOO_SURFACE is the strength (0..1).
const SURFACE = /* glsl */`
#ifdef EOO_SURFACE
{
  vec3 eooN = inverseTransformDirection(normal, viewMatrix);
  vec4 eooM = texture2D(uEooNoise, eooWorldPos.xz * 0.0137 + eooWorldPos.y * 0.0061);
  vec4 eooM2 = texture2D(uEooNoise, eooWorldPos.xz * 0.0021 + 0.37);
  float eooMac = eooM.g * 0.55 + eooM.a * 0.2 + eooM2.g * 0.25;
  diffuseColor.rgb *= 1.0 + (eooMac - 0.5) * 0.62 * float(EOO_SURFACE);
  float eooUp = clamp(eooN.y, 0.0, 1.0);
  float eooWet = uEooWeather.x * (0.3 + 0.7 * eooUp) * float(EOO_SURFACE);
  diffuseColor.rgb *= 1.0 - 0.38 * eooWet;
  roughnessFactor *= 1.0 - 0.6 * eooWet;
  float eooSnow = uEooWeather.y * smoothstep(0.3, 0.7, eooN.y + (eooM.b - 0.5) * 0.6) * float(EOO_SURFACE);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.96), eooSnow);
  roughnessFactor = mix(roughnessFactor, 0.78, eooSnow);
}
#endif
`;

/** three's CSM lighting chunk with our uniform names and the cloud-shadow term on every directional light. */
function buildLightChunks() {
  const occ = '\n#ifdef EOO_SHARED\n\t\tdirectLight.color *= eooSunOcc;\n#endif\n';
  let frag = CSMShader.lights_fragment_begin
    .replace(/cameraNear/g, 'eooCsmNear').replace(/shadowFar/g, 'eooCsmFar')
    .replace(/getDirectionalLightInfo\( directionalLight, directLight \);/g, (m) => m + occ)
    .replace(/getDirectionalLightInfo\( directionalLights\[0\], directLight \);/g, (m) => m + occ);
  frag = '\n#ifdef EOO_SHARED\nfloat eooSunOcc = eooCloudShadow( eooWorldPos );\n#endif\n' + frag;
  const pars = CSMShader.lights_pars_begin.replace(/cameraNear/g, 'eooCsmNear').replace(/shadowFar/g, 'eooCsmFar');
  return { frag, pars };
}

export function createShared(engine) {
  const NS = 256;
  const noiseData = synthNoiseTile(NS);
  const noiseTex = new THREE.DataTexture(noiseData, NS, NS, THREE.RGBAFormat, THREE.UnsignedByteType);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = THREE.LinearFilter; noiseTex.minFilter = THREE.LinearMipmapLinearFilter; noiseTex.generateMipmaps = true;
  noiseTex.colorSpace = THREE.NoColorSpace; noiseTex.needsUpdate = true;

  // Quantiles of the cloud field → exact coverage control (threshold for "fraction c of the sky is cloud").
  const vals = new Float32Array(NS * NS);
  for (let i = 0, j = 0; i < vals.length; i++, j += 4) vals[i] = (noiseData[j] * CLOUD_W[0] + noiseData[j + 1] * CLOUD_W[1] + noiseData[j + 2] * CLOUD_W[2]) / 255;
  vals.sort();
  const quant = new Float32Array(65);
  for (let i = 0; i <= 64; i++) quant[i] = vals[Math.min(vals.length - 1, Math.floor((i / 64) * (vals.length - 1)))];
  /** Threshold of the cloud field above which lies the given fraction (0..1) of the sky. */
  function coverThreshold(cover) {
    const c = Math.min(1, Math.max(0, cover)), f = (1 - c) * 64, i = Math.min(63, Math.floor(f)), t = f - i;
    const q = quant[i] + (quant[i + 1] - quant[i]) * t;
    return q - 0.055 - c * 0.07; // centre the soft edge; push fully closed at c → 1
  }

  const uniforms = {
    uEooTime: { value: 0 },
    uEooSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3).normalize() },
    uEooFogColor: { value: new THREE.Color(0.5, 0.6, 0.7) },
    uEooFogSunColor: { value: new THREE.Color(0.8, 0.7, 0.6) },
    uEooFog: { value: new THREE.Vector4(0.00012, 1 / 320, 0, 0.000012) },
    uEooFog2: { value: new THREE.Vector4(8, 1, 0, 0) },
    uEooNoise: { value: noiseTex },
    uEooCloud: { value: new THREE.Vector4(coverThreshold(0.25), 0.7, 1 / CLOUD_PATTERN_M, 1800) },
    uEooCloudOfs: { value: new THREE.Vector4(0, 0, 0, 0) },
    uEooMist: { value: new THREE.Vector4(0, 0, 300, 0) },
    uEooMist2: { value: new THREE.Vector4(700, 60, 0, 0) },
    uEooMistColor: { value: new THREE.Color(0.8, 0.85, 0.9) },
    uEooWeather: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  const csmUniforms = { CSM_cascades: { value: [new THREE.Vector2(0, 1)] }, eooCsmNear: { value: 0 }, eooCsmFar: { value: 1000 } };
  const csm = { cascades: 0, fade: false };

  // Install the lighting chunks once (global, like three's CSM does). Unpatched materials are unaffected: every
  // addition is behind USE_CSM / EOO_SHARED defines.
  const chunks = buildLightChunks();
  THREE.ShaderChunk.lights_fragment_begin = chunks.frag;
  THREE.ShaderChunk.lights_pars_begin = chunks.pars;

  /** every live patched material (so cascade count changes can be pushed to them) */
  const patched = new Set();

  function applyCsmDefines(m) {
    const d = m.defines;
    let changed = false;
    if (csm.cascades > 0) {
      if (d.USE_CSM !== 1) { d.USE_CSM = 1; changed = true; }
      if (d.CSM_CASCADES !== csm.cascades) { d.CSM_CASCADES = csm.cascades; changed = true; }
      if (csm.fade && d.CSM_FADE === undefined) { d.CSM_FADE = ''; changed = true; }
      if (!csm.fade && d.CSM_FADE !== undefined) { delete d.CSM_FADE; changed = true; }
    } else if (d.USE_CSM !== undefined) { delete d.USE_CSM; delete d.CSM_CASCADES; delete d.CSM_FADE; changed = true; }
    return changed;
  }

  const MAIN_RE = /void\s+main\s*\(\s*\)\s*\{/;
  function patchShader(shader, m, noFog) {
    for (const k in uniforms) shader.uniforms[k] = uniforms[k];
    for (const k in csmUniforms) shader.uniforms[k] = csmUniforms[k];
    let vs = shader.vertexShader, fs = shader.fragmentShader;
    if (!MAIN_RE.test(fs) || fs.includes('eooWorldPos')) return;
    const lit = fs.includes('#include <lights_fragment_begin>'); // lit shaders always carry vViewPosition
    let wp;
    if (lit) wp = '( ( - vViewPosition ) * mat3( viewMatrix ) + cameraPosition )';
    else if (vs.includes('#include <fog_vertex>') && MAIN_RE.test(vs)) {
      vs = vs.replace(MAIN_RE, (s) => 'varying vec3 vEooWorldPos;\n' + s)
        .replace('#include <fog_vertex>', '#include <fog_vertex>\n\tvEooWorldPos = mvPosition.xyz * mat3( viewMatrix ) + cameraPosition;');
      fs = fs.replace(MAIN_RE, (s) => 'varying vec3 vEooWorldPos;\n' + s);
      wp = 'vEooWorldPos';
    } else return; // nothing to hook on: the shader uses engine.shared by hand (or not at all)
    fs = fs.replace(MAIN_RE, (s) => PARS + s + '\n\tvec3 eooWorldPos = ' + wp + ';\n');
    if (m.defines && m.defines.EOO_SURFACE !== undefined && fs.includes('#include <lights_physical_fragment>')) {
      fs = fs.replace('#include <lights_physical_fragment>', SURFACE + '\n#include <lights_physical_fragment>');
    }
    if (!noFog) {
      const fogCode = m.blending === THREE.AdditiveBlending || m.blending === THREE.MultiplyBlending
        ? '\n\tgl_FragColor.rgb *= eooFogTerm( eooWorldPos ).a;\n'
        : '\n\tgl_FragColor.rgb = eooFog( gl_FragColor.rgb, eooWorldPos );\n';
      if (fs.includes('#include <tonemapping_fragment>')) fs = fs.replace('#include <tonemapping_fragment>', fogCode + '#include <tonemapping_fragment>');
      else if (fs.includes('#include <fog_fragment>')) fs = fs.replace('#include <fog_fragment>', fogCode + '#include <fog_fragment>');
    }
    shader.vertexShader = vs; shader.fragmentShader = fs;
  }

  /**
   * Patch a material for the engine's shadows, fog and cloud shadows. Idempotent. Returns the material.
   * opts.surface (0..1): strength of the world-space weathering / wetness / snow block (library surfaces).
   * A material may opt out entirely with `material.userData.eooNoSetup = true`, or of fog with `material.fog = false`.
   */
  function setupMaterial(m, opts) {
    if (!m || !m.isMaterial || m.isRawShaderMaterial) return m;
    const ud = m.userData || (m.userData = {});
    if (ud.eooSetup || ud.eooNoSetup) return m;
    ud.eooSetup = true;
    if (m.isShaderMaterial) {
      const src = String(m.fragmentShader || '');
      if (!src.includes('fog_fragment') && !src.includes('lights_fragment_begin') && !src.includes('tonemapping_fragment')) return m;
    }
    if (m.isMeshDepthMaterial || m.isMeshDistanceMaterial || m.isShadowMaterial) return m;
    m.defines = m.defines || {};
    m.defines.EOO_SHARED = 1;
    if (opts && opts.surface > 0 && m.isMeshStandardMaterial) m.defines.EOO_SURFACE = Number(opts.surface).toFixed(2);
    applyCsmDefines(m);
    const prev = m.onBeforeCompile;
    const ownKey = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey : null;
    const prevKey = ownKey ? null : String(prev);
    const noFog = m.fog === false || ud.eooFog === false;
    m.onBeforeCompile = function (shader, renderer) {
      if (prev) prev.call(m, shader, renderer);
      patchShader(shader, m, noFog);
    };
    m.customProgramCacheKey = function () { return 'eoo2|' + (noFog ? 'n' : 'f') + m.blending + '|' + (ownKey ? ownKey.call(m) : prevKey); };
    patched.add(m);
    m.addEventListener('dispose', onDispose);
    if (m.version > 0) m.needsUpdate = true; // it was already compiled without the patch
    return m;
  }
  function onDispose(e) { patched.delete(e.target); e.target.removeEventListener('dispose', onDispose); }

  /** Called by lighting when the cascade layout changes: updates defines on every patched material. */
  function setCascades(n, fade) {
    csm.cascades = n; csm.fade = !!fade;
    const arr = csmUniforms.CSM_cascades.value;
    while (arr.length < Math.max(1, n)) arr.push(new THREE.Vector2());
    arr.length = Math.max(1, n);
    for (const m of patched) if (applyCsmDefines(m)) m.needsUpdate = true;
  }

  /**
   * Find materials in the scene that nobody passed through setup() and patch them (amortised safety net: with
   * cascades active an unpatched lit material would receive every cascade light at once).
   */
  function sweep(root) {
    let n = 0;
    root.traverse((o) => {
      const mat = o.material;
      if (!mat) return;
      if (Array.isArray(mat)) { for (const mm of mat) if (mm && !(mm.userData && (mm.userData.eooSetup || mm.userData.eooNoSetup))) { setupMaterial(mm); n++; } }
      else if (!(mat.userData && (mat.userData.eooSetup || mat.userData.eooNoSetup))) { setupMaterial(mat); n++; }
    });
    return n;
  }

  return {
    uniforms, csmUniforms, noiseTex, coverThreshold,
    glsl: { pars: PARS, surface: SURFACE },
    setupMaterial, setCascades, sweep, patched,
    CLOUD_PATTERN_M,
  };
}
