// ATMOSPHERE MODEL (CPU side) — turns time of day, season and weather into every light and colour the renderer
// needs: sun / moon directions, key-light colour, sky scattering parameters, ambient, fog, exposure. Owner: engine.
//
// The same scattering formula lives twice: `skyRadiance()` here (to derive fog / ambient colours) and
// `eooAtmosphere()` in sky.js GLSL (to draw the dome). Keep them in sync.
//
// Units: light "intensity" follows three.js (a white Lambert surface facing a light of intensity I has radiance I/π).
import * as THREE from 'three';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

/** Rayleigh optical depth at the zenith per channel, and the constants shared with the GLSL. */
export const SKY = { BETA_R: [0.0487, 0.1134, 0.278], RAY_K: 2.5, MIE_K: 0.75, MIE_G: 0.76, LATITUDE: 38 * Math.PI / 180 };

/**
 * Half the length of the day as a fraction of dayPhase, by season index. MUST match HALF_DAY in
 * src/sim/weather/seasons.js (sim.api.daylight): sunrise is at 0.5 − half, sunset at 0.5 + half.
 */
export const HALF_DAY = [0.25, 0.275, 0.25, 0.22];
/** Half day length for a fraction of the year (0 = start of spring), eased between the season centres. */
export function halfDayAt(yearFrac) {
  const f = (((yearFrac % 1) + 1) % 1) * 4 + 3.5, i = Math.floor(f), k = sstep(0.35, 0.65, f - i); // the change happens round the turn of the season
  return mix(HALF_DAY[i % 4], HALF_DAY[(i + 1) % 4], k);
}
/**
 * The sun's hour angle for a time of day: π/2 at noon, 0 at sunrise, π at sunset, −π/2 at midnight. Day and night
 * are stretched separately so sunrise and sunset fall exactly where the simulation's daylight() puts them.
 */
export function sunAngle(phase, yearFrac) {
  const half = halfDayAt(yearFrac);
  let d = phase - 0.5; d -= Math.round(d);                       // −0.5..0.5 around noon
  const ad = Math.abs(d);
  const x = ad <= half ? ad / half : 1 + (ad - half) / (0.5 - half); // 0 noon · 1 horizon · 2 midnight
  return Math.PI * 0.5 + (d < 0 ? -1 : 1) * x * Math.PI * 0.5;
}

export function createAtmosphere() {
  const A = {
    phase: 0.3,                              // the (smoothed) visual time of day actually shown
    sunDir: new THREE.Vector3(0, 1, 0),      // astronomical sun
    moonDir: new THREE.Vector3(0, -1, 0),
    keyDir: new THREE.Vector3(0, 1, 0),      // toward the shadow-casting light (sun by day, moon by night)
    keyColor: new THREE.Color(1, 1, 1), keyIntensity: 3, keyIsMoon: false,
    night: 0, daylight: 1, gloom: 0, exposure: 1, halfDay: 0.25,
    sunLow: new THREE.Vector3(), sunHigh: new THREE.Vector3(), tauM: 0.04,
    nightZen: new THREE.Vector3(), nightHor: new THREE.Vector3(), skyDim: 1,
    sunDisc: new THREE.Vector3(), moonColor: new THREE.Vector3(), stars: 0, starAngle: 0,
    hemiSky: new THREE.Color(), hemiGround: new THREE.Color(), ambient: new THREE.Color(),
    fogColor: new THREE.Color(), fogSunColor: new THREE.Color(), fogDensity: 0.00006, fogFalloff: 1 / 260, fogAerial: 0.000008, fogSunPow: 8,
    cloudSun: new THREE.Vector3(), cloudAmbTop: new THREE.Vector3(), cloudAmbBot: new THREE.Vector3(), cloudLightDir: new THREE.Vector3(0, 1, 0),
    mistColor: new THREE.Color(), envIntensity: 1,
  };
  const T = [0, 0, 0], c0 = [0, 0, 0], c1 = [0, 0, 0], c2 = [0, 0, 0], d = new THREE.Vector3();

  /** Sun transmittance through the air for a sine of elevation; `k` scales the reddening. */
  function transmittance(sy, k, out) {
    const s = Math.max(sy, 0), deg = Math.asin(Math.min(1, s)) * 180 / Math.PI;
    const m = Math.min(12, 1 / (s + 0.15 * Math.pow(deg + 3.885, -1.253)));
    for (let i = 0; i < 3; i++) out[i] = Math.exp(-(SKY.BETA_R[i] * 0.5 + 0.04) * m * k);
    return out;
  }

  /** Clear-sky radiance in a direction (no clouds, no discs). Mirrors eooAtmosphere() in sky.js. */
  function skyRadiance(dx, dy, dz, out) {
    const hc = Math.max(dy, 0), am = 1 / (hc + 0.045);
    const mu = dx * A.sunDir.x + dy * A.sunDir.y + dz * A.sunDir.z;
    const lm = 1 - Math.exp(-hc * 5), pR = 0.75 * (1 + mu * mu), g = SKY.MIE_G;
    const pM = (1 - g * g) / Math.pow(1 + g * g - 2 * g * mu, 1.5) * 0.25;
    const extM = Math.exp(-A.tauM * am), nz = Math.sqrt(hc), comp = mix(1, 0.46, 1 - Math.exp(-SKY.BETA_R[1] * am));
    const lo = [A.sunLow.x, A.sunLow.y, A.sunLow.z], hi = [A.sunHigh.x, A.sunHigh.y, A.sunHigh.z];
    const nh = [A.nightHor.x, A.nightHor.y, A.nightHor.z], nzn = [A.nightZen.x, A.nightZen.y, A.nightZen.z];
    for (let i = 0; i < 3; i++) {
      const light = mix(lo[i], hi[i], lm);
      const ray = light * pR * (1 - Math.exp(-SKY.BETA_R[i] * am)) * comp * SKY.RAY_K;
      const mie = lo[i] * (pM + 0.3) * (1 - extM) * SKY.MIE_K;
      out[i] = (ray + mie + mix(nh[i], nzn[i], nz)) * A.skyDim;
    }
    return out;
  }

  /**
   * Recompute everything.
   * @param {number} phase   visual time of day 0..1
   * @param {number} yearFrac 0..1 through the year (0 = start of spring)
   * @param {object} w       smoothed weather: {cloud, rain, snow, fog, storm, darkness, sunBoost, ash}
   * @param {number} flash   current lightning flash 0..1+
   */
  function update(phase, yearFrac, w, flash) {
    // Apollo's sunBoost > 0 drags the hour toward noon (night into day); < 0 dims the sun.
    const boost = clamp(w.sunBoost || 0, -1, 1);
    let p = phase;
    if (boost > 0) { let dd = 0.5 - p; dd -= Math.round(dd); p += dd * boost * 0.9; }
    A.phase = phase;
    const a = sunAngle(p, yearFrac);
    A.halfDay = halfDayAt(yearFrac);
    const maxElev = (53 + 19 * Math.sin((yearFrac - 0.125) * Math.PI * 2)) * Math.PI / 180; // highest in midsummer
    const s = Math.sin(a);
    A.sunDir.set(Math.cos(a), s * Math.sin(maxElev), s * Math.cos(maxElev)).normalize();
    const am = a + Math.PI * 1.04, me = 48 * Math.PI / 180, sm = Math.sin(am);
    A.moonDir.set(Math.cos(am) * 0.94 + 0.2, sm * Math.sin(me), -sm * Math.cos(me) * 0.7 + 0.25).normalize();
    const sy = A.sunDir.y, my = A.moonDir.y;
    const dim = 1 + Math.min(0, boost) * 0.85;
    const dark = clamp(w.darkness || 0, 0, 1), cloud = clamp(w.cloud || 0, 0, 1);
    const gloom = clamp(clamp((cloud - 0.55) * 1.7, 0, 1) * 0.6 + (w.rain || 0) * 0.25 + (w.storm || 0) * 0.3, 0, 1);
    A.gloom = gloom;
    A.night = 1 - sstep(-0.22, 0.02, sy);
    A.daylight = sstep(-0.08, 0.12, sy);
    A.starAngle = phase * Math.PI * 2 + yearFrac * Math.PI * 2;

    // ── key light: sun, handing over to the moon through a moment of darkness at dusk and dawn ──
    transmittance(sy, 1, T);
    const sunVis = sstep(-0.075, 0.03, sy);
    const moonVis = sstep(-0.075, -0.15, sy) * sstep(-0.03, 0.1, my);
    const weatherDim = (1 - 0.5 * gloom) * (1 - 0.88 * dark) * dim;
    if (sy > -0.075) {
      const peak = Math.max(T[0], T[1], T[2], 1e-4);
      A.keyDir.copy(A.sunDir); A.keyIsMoon = false;
      A.keyColor.setRGB(T[0] / peak, T[1] / peak, T[2] / peak);
      A.keyIntensity = 5.4 * Math.pow(peak, 0.8) * sunVis * weatherDim;
    } else {
      A.keyDir.copy(A.moonDir); A.keyIsMoon = true;
      A.keyColor.setRGB(0.5, 0.66, 1.0);
      A.keyIntensity = 0.62 * moonVis * (1 - 0.55 * gloom) * (1 - 0.8 * dark);
    }
    if (A.keyDir.y < 0.04) { A.keyDir.y = 0.04; A.keyDir.normalize(); } // never light from below the horizon

    // ── sky scattering inputs ──
    transmittance(Math.max(sy, 0), 1.25, c0);                       // reddened light feeding the horizon band
    const twLow = sstep(-0.2, 0.01, sy), twHigh = sstep(-0.3, -0.02, sy);
    const warm = 1 - sstep(0.0, 0.45, sy);                           // low sun: the horizon band turns peach, not olive
    A.sunLow.set(c0[0] * twLow * dim, c0[1] * twLow * mix(1, 0.7, warm) * dim, c0[2] * twLow * mix(1, 1.3, warm) * dim);
    transmittance(Math.max(sy, 0.05), 0.12, c1);
    const blue = 1 - sstep(-0.12, 0.08, sy);                         // blue hour: the upper air turns deep ultramarine
    A.sunHigh.set(c1[0] * twHigh * mix(1, 0.5, blue) * dim, c1[1] * twHigh * mix(1, 0.72, blue) * dim, c1[2] * twHigh * mix(1, 1.1, blue) * dim);
    A.tauM = 0.035 + (w.fog || 0) * 0.25 + (w.rain || 0) * 0.08 + cloud * 0.03;
    const moonUp = sstep(-0.05, 0.25, my) * A.night;
    A.nightZen.set(0.0032, 0.0056, 0.0135).multiplyScalar(1 + moonUp * 1.3);
    A.nightHor.set(0.0075, 0.0115, 0.022).multiplyScalar(1 + moonUp * 1.1);
    A.skyDim = (1 - 0.7 * gloom) * (1 - 0.92 * dark);
    // overcast and ash take the colour out of the sky
    if (w.ash > 0) { A.sunHigh.x *= 1 + 0.5 * w.ash; A.sunHigh.z *= 1 - 0.6 * w.ash; A.sunLow.z *= 1 - 0.5 * w.ash; }
    const discVis = sstep(-0.05, 0.0, sy) * dim * (1 - 0.9 * dark);
    A.sunDisc.set(T[0], T[1], T[2]).multiplyScalar(90 * discVis);
    A.moonColor.set(0.8, 0.86, 1.0).multiplyScalar((0.12 + 0.88 * A.night) * 2.4 * sstep(-0.06, 0.04, my) * (1 - 0.8 * dark));
    A.stars = A.night * A.night * (1 - dark) * (1 - 0.6 * gloom);

    // ── ambient (hemisphere) from the sky itself ──
    skyRadiance(0, 1, 0, c0);
    d.set(-A.sunDir.z, 0, A.sunDir.x); if (d.lengthSq() < 1e-6) d.set(1, 0, 0); d.normalize();
    skyRadiance(d.x * 0.92, 0.38, d.z * 0.92, c1);
    skyRadiance(d.x, 0.03, d.z, c2);
    const fl = Math.max(0, flash || 0);
    let sr = (c0[0] * 0.45 + c1[0] * 0.55), sg = (c0[1] * 0.45 + c1[1] * 0.55), sb = (c0[2] * 0.45 + c1[2] * 0.55);
    // under cloud the sky light greys out (the cloud deck is the light source)
    const lum = sr * 0.3 + sg * 0.5 + sb * 0.2, ov = cloud * cloud * 0.85;
    sr = mix(sr, lum * 1.05, ov); sg = mix(sg, lum * 1.05, ov); sb = mix(sb, lum * 1.12, ov);
    // hemiSky = irradiance from the whole sky on an up-facing surface (≈ π × mean sky radiance) plus a floor of
    // starlight / airglow so nights stay readable; hemiGround = light bounced up off the land. lighting.js gives
    // the hemisphere light a share of these (the prefiltered sky environment supplies the rest of the sky fill),
    // for a key : fill of roughly 4.5 : 1 at noon.
    const AMB = 3.0, nf = A.night * (1 - 0.6 * dark) * (1 + 0.5 * moonUp);
    // the fill is the sky's colour pulled a third of the way to grey: the raw zenith blue (blue ≈ 4 × red) turns every
    // pale surface in shade — scree in a gully, a boulder's flank — into blue-white patches that read as haze
    const hl = sr * 0.2126 + sg * 0.7152 + sb * 0.0722, hs = 0.36;
    const hr = mix(sr, hl, hs), hg = mix(sg, hl, hs), hb = mix(sb, hl * 1.05, hs);
    A.hemiSky.setRGB(hr * AMB + 0.115 * nf + fl * 4.6, hg * AMB + 0.177 * nf + fl * 4.9, hb * AMB + 0.33 * nf + fl * 5.7);
    const keyUp = Math.max(A.keyDir.y, 0) * A.keyIntensity * 0.5;
    A.hemiGround.setRGB(0.3 * (keyUp * A.keyColor.r + A.hemiSky.r * 0.5), 0.26 * (keyUp * A.keyColor.g + A.hemiSky.g * 0.5), 0.21 * (keyUp * A.keyColor.b + A.hemiSky.b * 0.5));
    A.ambient.setRGB((A.hemiSky.r + A.hemiGround.r) * 0.5, (A.hemiSky.g + A.hemiGround.g) * 0.5, (A.hemiSky.b + A.hemiGround.b) * 0.5);

    // ── fog & aerial perspective: the horizon's own colour, warmer toward the key light ──
    const fogW = clamp(w.fog || 0, 0, 1), rain = clamp(w.rain || 0, 0, 1), snow = clamp(w.snow || 0, 0, 1);
    let fr = c2[0], fg = c2[1], fb = c2[2];
    const fl2 = fr * 0.3 + fg * 0.5 + fb * 0.2, fgrey = clamp(cloud * 0.6 + fogW * 0.5 + rain * 0.3, 0, 0.9);
    fr = mix(fr, fl2 * 0.9, fgrey); fg = mix(fg, fl2 * 1.01, fgrey); fb = mix(fb, fl2 * 1.14, fgrey); // overcast haze stays a cool blue-grey, never neutral
    const slate = clamp(w.storm || 0, 0, 1) * 0.22; // storm haze leans slate-blue
    fr *= 1 - slate; fg *= 1 - slate * 0.5;
    A.fogColor.setRGB(fr + fl * 0.5, fg + fl * 0.52, fb + fl * 0.6);
    d.set(A.sunDir.x, 0, A.sunDir.z); if (d.lengthSq() < 1e-6) d.set(1, 0, 0); d.normalize();
    skyRadiance(d.x * 0.985, 0.05, d.z * 0.985, c1);
    const cap = Math.max(fl2 * 3.5, 0.02), l1 = Math.max(c1[0], c1[1], c1[2], 1e-5), sc = Math.min(1, cap / l1) * (1 - fgrey * 0.8);
    A.fogSunColor.setRGB(mix(fr, c1[0] * sc, 1 - fgrey * 0.5) + fl * 0.5, mix(fg, c1[1] * sc, 1 - fgrey * 0.5) + fl * 0.52, mix(fb, c1[2] * sc, 1 - fgrey * 0.5) + fl * 0.6);
    // dawn mist pools in the valleys for a while around sunrise
    const dawn = Math.exp(-Math.pow((p - (0.505 - A.halfDay)) / 0.045, 2)) * (1 - gloom);
    // fog grows faster than linearly: the light fog that rides along with rain and snow (0.1–0.3) is a soft haze, a
    // fog front (0.7+) closes the view at eye level to a few hundred metres.
    // Fog weather is a GROUND fog: dense at sea level and in the valleys, gone within a few dozen metres of height
    // (scale height ~50 m), with very little uniform haze. From the god's height the eye looks down through a thin
    // layer, so the city reads as silhouettes in the white (about a third veiled at full fog) while low shores,
    // valleys and the distance — seen through the layer at a grazing angle — vanish into it; hills stand out of it.
    const fogK = Math.pow(fogW, 1.6), fogLow = Math.min(1, fogW * 1.25);
    A.fogDensity = 0.00006 + fogK * 0.007 + rain * 0.00028 + snow * 0.00038 + dawn * 0.0007 + dark * 0.0004;
    A.fogFalloff = 1 / mix(mix(mix(260, 50, fogLow), 110, dawn * 0.9 * (1 - fogLow)), 420, Math.max(rain, snow) * (1 - fogW));
    A.fogAerial = 0.000009 + rain * 0.00005 + snow * 0.000055 + fogK * 0.00005 + dark * 0.00005;
    A.fogSunPow = mix(9, 4, fogW);

    // ── clouds ──
    const kI = A.keyIntensity / Math.max(weatherDim, 0.05) * (A.keyIsMoon ? 1 : (1 - 0.88 * dark) * dim); // clouds catch the light above the gloom
    // just after sunset the cloud tops still catch the sun: keep a warm low light on them through twilight
    const after = (1 - sunVis) * twLow;
    A.cloudSun.set(A.keyColor.r * kI * 0.4 + A.sunLow.x * after * 1.1, A.keyColor.g * kI * 0.4 + A.sunLow.y * after * 0.8, A.keyColor.b * kI * 0.4 + A.sunLow.z * after * 0.6);
    if (A.keyIsMoon && after > 0.01) A.cloudLightDir.set(A.sunDir.x, 0.06, A.sunDir.z).normalize(); else A.cloudLightDir.copy(A.keyDir);
    const stormDark = 1 - 0.55 * clamp((w.storm || 0) + rain * 0.5, 0, 1);
    A.cloudAmbTop.set(sr * 1.25 + fl * 1.5, sg * 1.25 + fl * 1.55, sb * 1.3 + fl * 1.8);
    A.cloudAmbBot.set((sr * 0.55 + c2[0] * 0.25) * stormDark + fl * 1.2, (sg * 0.55 + c2[1] * 0.25) * stormDark + fl * 1.25, (sb * 0.58 + c2[2] * 0.25) * stormDark + fl * 1.5);
    A.mistColor.setRGB(A.keyColor.r * A.keyIntensity * 0.14 + sr * 1.1 + fl, A.keyColor.g * A.keyIntensity * 0.14 + sg * 1.1 + fl, A.keyColor.b * A.keyIntensity * 0.14 + sb * 1.15 + fl * 1.1);

    // ── exposure: gentle adaptation (brighter eyes at dusk and night; a little darker and moodier under heavy cloud) ──
    const golden = sstep(0.32, 0.0, sy) * sstep(-0.1, 0.02, sy);
    A.exposure = mix(1.75, 0.8, sstep(-0.2, 0.12, sy)) * (1 + 0.16 * golden) * (1 - 0.06 * gloom * A.daylight) * (1 - 0.25 * dark);
    A.envIntensity = 1;
    return A;
  }

  A.update = update;
  A.skyRadiance = skyRadiance;
  return A;
}
