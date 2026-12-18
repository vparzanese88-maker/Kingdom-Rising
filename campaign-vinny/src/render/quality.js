// QUALITY PRESETS — engine.quality is one of these objects (a copy, with `name`). Owner: engine.
// Other render modules read the numeric knobs and may listen for 'engine:quality' {name} to rebuild.
//
//   pixelRatio     cap on devicePixelRatio                    msaa          samples of the HDR scene target (0 → FXAA instead)
//   shadowSize     shadow map edge (px) per cascade           cascades      number of shadow cascades
//   shadowSoft     soft PCF filtering                         shadowStagger far cascades refresh every n-th frame
//   cloudSteps     ray-march steps of the cloud layer (0 = flat 2D clouds)       cloudLight   light taps per step
//   bloom / ao / godrays                                      post effects on/off (ao: 0 off, 1 half-res, 2 full-res)
//   textureQuality 1 = full-size procedural textures, 0.5 = half        anisotropy   max anisotropic filtering
//   treeDensity, grassDensity, waterQuality (0 flat · 1 waves · 2 + reflection/refraction detail), particles, lodBias
//                  multipliers for the natural-world / fx modules (lodBias > 1 keeps detail to greater distance)
//   viewDistance   metres; hint for culling small props
export const QUALITY_PRESETS = {
  low: {
    pixelRatio: 1, msaa: 0, shadowSize: 1024, cascades: 2, shadowSoft: false, shadowStagger: 3,
    cloudSteps: 0, cloudLight: 0, bloom: false, ao: 0, godrays: false, textureQuality: 0.5, anisotropy: 2,
    treeDensity: 0.45, grassDensity: 0, waterQuality: 0, particles: 0.4, lodBias: 0.6, viewDistance: 2200,
  },
  medium: {
    pixelRatio: 1.25, msaa: 4, shadowSize: 1536, cascades: 3, shadowSoft: true, shadowStagger: 2,
    cloudSteps: 8, cloudLight: 1, bloom: true, ao: 0, godrays: false, textureQuality: 1, anisotropy: 4,
    treeDensity: 0.75, grassDensity: 0.5, waterQuality: 1, particles: 0.7, lodBias: 0.85, viewDistance: 3200,
  },
  high: {
    pixelRatio: 1.5, msaa: 4, shadowSize: 2048, cascades: 3, shadowSoft: true, shadowStagger: 2,
    cloudSteps: 14, cloudLight: 2, bloom: true, ao: 1, godrays: true, textureQuality: 1, anisotropy: 8,
    treeDensity: 1, grassDensity: 1, waterQuality: 2, particles: 1, lodBias: 1, viewDistance: 4500,
  },
  ultra: {
    pixelRatio: 2, msaa: 4, shadowSize: 4096, cascades: 4, shadowSoft: true, shadowStagger: 1,
    cloudSteps: 22, cloudLight: 3, bloom: true, ao: 2, godrays: true, textureQuality: 1, anisotropy: 16,
    treeDensity: 1.25, grassDensity: 1.5, waterQuality: 2, particles: 1.5, lodBias: 1.4, viewDistance: 6000,
  },
};
export const QUALITY_NAMES = Object.keys(QUALITY_PRESETS);
export const isQualityName = (n) => typeof n === 'string' && Object.prototype.hasOwnProperty.call(QUALITY_PRESETS, n);
export function getPreset(name) { const n = isQualityName(name) ? name : 'medium'; return { name: n, ...QUALITY_PRESETS[n] }; }

/** True when WebGL is running on a CPU rasteriser (SwiftShader, llvmpipe …): only 'low' is sensible there. */
function isSoftwareRenderer(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
    return /swiftshader|llvmpipe|software|softpipe|basic render/i.test(r);
  } catch { return false; }
}

/**
 * "auto" quality: start from a guess, then watch real frame times for a short while and settle one step up or down.
 * `sample(frameMs)` is fed once per rendered frame; it returns a preset name when it wants a change, else null.
 * The probe runs once (after warm-up) and then stays quiet, so quality never flip-flops during play.
 */
export function createAutoQuality(gl) {
  const soft = isSoftwareRenderer(gl);
  let current = soft ? 'low' : 'high', n = 0, acc = 0, settled = soft, worst = 0;
  const WARMUP = 45, WINDOW = 90;
  return {
    initial: current,
    get settled() { return settled; },
    sample(ms) {
      if (settled || !(ms > 0)) return null;
      n++;
      if (n <= WARMUP) return null; // shader compiles and texture synthesis land here
      acc += Math.min(ms, 120); worst = Math.max(worst, ms);
      if (n < WARMUP + WINDOW) return null;
      const avg = acc / WINDOW;
      let next = current;
      if (avg > 30) next = 'low';
      else if (avg > 19) next = current === 'high' ? 'medium' : 'low';
      settled = true;
      if (next !== current) { current = next; return next; }
      return null;
    },
  };
}

/**
 * Dynamic resolution for "auto" quality, after the probe above has picked a tier. Fed one real frame time per
 * rendered frame; returns {scale} when the render resolution should change (scale multiplies the pixel ratio,
 * 0.55 … 1), or {tier} when even the smallest resolution is too slow for a while and a lighter preset is wanted.
 * Steps down quickly when frames are slow (about 2 s of evidence), creeps back up only after a long run of fast
 * frames, and leaves a gap between the two thresholds so it never oscillates.
 */
export function createDynamicResolution(tierName, opts = {}) {
  const TARGET = opts.targetMs || 22;          // aim for ~45 fps or better
  const MIN = opts.minScale || 0.55, STEP = 0.1;
  let tier = tierName, scale = 1, ema = TARGET, slowFor = 0, fastFor = 0, floorFor = 0, quiet = 1.5;
  const ORDER = ['low', 'medium', 'high', 'ultra'];
  return {
    get scale() { return scale; },
    get tier() { return tier; },
    /** Tell the controller which tier is active now (after a tier change it starts again at full resolution). */
    setTier(name) { if (name !== tier) { tier = name; scale = 1; slowFor = fastFor = floorFor = 0; quiet = 1.5; ema = TARGET; } },
    /** @param {number} ms real time of the last frame */
    sample(ms) {
      if (!(ms > 0)) return null;
      const dt = Math.min(ms, 250) / 1000;
      ema += (Math.min(ms, 120) - ema) * 0.06;
      if (quiet > 0) { quiet -= dt; return null; } // let a change settle before judging it
      if (ema > TARGET * 1.3) { slowFor += dt; fastFor = 0; } else if (ema < TARGET * 0.72) { fastFor += dt; slowFor = 0; } else { slowFor = Math.max(0, slowFor - dt); fastFor = Math.max(0, fastFor - dt); }
      if (scale <= MIN + 1e-6 && ema > TARGET * 1.6) floorFor += dt; else floorFor = 0;
      if (floorFor > 6) {
        const i = ORDER.indexOf(tier);
        floorFor = 0;
        if (i > 0) { tier = ORDER[i - 1]; scale = 1; slowFor = fastFor = 0; quiet = 2; return { tier }; }
      }
      if (slowFor > 2 && scale > MIN + 1e-6) { scale = Math.max(MIN, Math.round((scale - STEP) * 100) / 100); slowFor = 0; quiet = 1; return { scale }; }
      if (fastFor > 8 && scale < 1) { scale = Math.min(1, Math.round((scale + STEP) * 100) / 100); fastFor = 0; quiet = 1; return { scale }; }
      return null;
    },
  };
}
