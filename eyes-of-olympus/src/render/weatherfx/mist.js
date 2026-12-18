// WEATHER FX — mist wisps pooling in the low ground at dawn, after rain at night and in fog weather.
// Owner: vegetation.
//
// Each wisp is a soft ELLIPSOID of haze (wide, shallow). Its low-poly hull is rasterised (front faces, depth-tested,
// so hills in front hide it and the part of the hull that is underground never draws); the fragment shader intersects
// the view ray with the exact ellipsoid and turns the path length through it into opacity. A wisp therefore looks
// volumetric from the divine view (a soft patch filling a valley) and from eye level (a low bank with a feathered
// top) alike. Where the terrain rises through a wisp the haze feathers out against the ground, using the terrain's
// height texture when the terrain module provides one. A wisp dissolves as the camera walks into it — up close the
// engine's own fog carries the atmosphere.
//
// Wisps live at "sites": hollows and low shores found once from the heightfield. A slot fades in at a site, drifts
// with the wind for a minute or so, fades out and moves to another site.
import * as THREE from 'three';
import { heightAt, WORLD } from '../../sim/world.js';
import { spriteMaterial, makeMesh, rand, clamp01, fin, fract } from './common.js';

const MAX_WISPS = 140;

/** Tileable soft noise (two octaves of value noise) for breaking up the wisps. */
function makeNoise(size = 96) {
  const rnd = rand(9173);
  const lattice = (n) => { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; };
  const l1 = lattice(6), l2 = lattice(13);
  const sample = (l, n, u, v) => {
    const x = u * n, y = v * n, x0 = Math.floor(x), y0 = Math.floor(y);
    let fx = x - x0, fy = y - y0; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = l[(y0 % n) * n + (x0 % n)], b = l[(y0 % n) * n + ((x0 + 1) % n)], c = l[((y0 + 1) % n) * n + (x0 % n)], d = l[((y0 + 1) % n) * n + ((x0 + 1) % n)];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const data = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    data[y * size + x] = Math.round(255 * clamp01(sample(l1, 6, u, v) * 0.65 + sample(l2, 13, u, v) * 0.35));
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Find places where mist would pool: land (or near-shore water) that lies low and is hollow relative to its
 * surroundings. Deterministic for a given heightfield. Returns a Float32Array of x,z pairs.
 */
export function findMistSites(world) {
  const sea = fin(world && world.seaLevel, 0), half = WORLD.SIZE * 0.5 - 120, STEP = 72, RING = 170;
  const out = [];
  const spare = []; // lowest land, in case the map has no hollows at all
  for (let z = -half; z <= half; z += STEP) {
    for (let x = -half; x <= half; x += STEP) {
      const h = heightAt(world, x, z);
      if (!(h > sea - 2.5) || h > sea + 150) continue;
      let sum = 0, land = 0;
      for (let k = 0; k < 8; k++) {
        const a = k * 0.785398, hh = heightAt(world, x + Math.cos(a) * RING, z + Math.sin(a) * RING);
        sum += hh; if (hh > sea + 0.5) land++;
      }
      if (land < 3) continue; // open sea
      const hollow = sum / 8 - h;
      const low = 1 - clamp01((h - sea) / 70);
      const score = hollow / 11 + low * 0.3 + (land < 8 ? 0.22 : 0);
      if (score > 0.62) out.push(x, z);
      else if (h > sea + 0.5 && low > 0.6) spare.push(x, z);
    }
  }
  if (out.length < 40) for (let i = 0; i < spare.length && out.length < 80; i += 2) out.push(spare[i], spare[i + 1]);
  return new Float32Array(out);
}

const VERT = (shEnv) => /* glsl */`
attribute vec4 aSeed;     // xyz ellipsoid centre · w horizontal radius (m)
attribute vec4 aMisc;     // x opacity · y random · z vertical radius (m) · w unused
varying vec3 vWorld;
varying vec4 vCentre;
varying vec4 vMisc;
varying vec4 vFog;
${shEnv.fogPars}
void main() {
  vec3 c = aSeed.xyz;
  float R = aSeed.w;
  vec3 radii = vec3(R, aMisc.z, R);
  // distance of the camera in ellipsoid space (1 = on the surface): the wisp is gone before the camera enters the hull
  float s = length((cameraPosition - c) / radii);
  float a = aMisc.x * smoothstep(1.2, 2.0, s);
  vec3 wp = c + position * radii * step(0.004, a);
  vWorld = wp;
  vCentre = vec4(c, R);
  vMisc = vec4(a, aMisc.y, aMisc.z, 0.0);
  vFog = eooFogTerm(c);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const FRAG = (shEnv) => /* glsl */`
uniform vec3 uColor;
uniform vec4 uMist;        // xy noise drift · z density (1/m) · w unused
uniform sampler2D uMistNoise;
varying vec3 vWorld;
varying vec4 vCentre;
varying vec4 vMisc;
varying vec4 vFog;
${shEnv.groundPars}
void main() {
  vec3 ro = cameraPosition, rd = normalize(vWorld - cameraPosition);
  vec3 inv = vec3(1.0 / vCentre.w, 1.0 / vMisc.z, 1.0 / vCentre.w);
  vec3 o = (ro - vCentre.xyz) * inv, dd = rd * inv;
  float a = dot(dd, dd), b = dot(o, dd), c = dot(o, o) - 1.0;
  float disc = b * b - a * c;
  if (disc <= 0.0) discard;
  float sq = sqrt(disc);
  float t0 = (-b - sq) / a, t1 = (-b + sq) / a;
  if (t1 <= 0.0) discard;
  float inside = (t1 - max(t0, 0.0)) / max(t1 - t0, 1e-4);
  // optical depth of a soft ball (density 1 − r²) along the chord
  float m = clamp(disc / a, 0.0, 1.0);
  float tau = uMist.z * 1.3333 * m * sqrt(m) / sqrt(a) * inside;
  vec3 mid = ro + rd * (0.5 * (max(t0, 0.0) + t1));
  float n1 = texture2D(uMistNoise, mid.xz * 0.0046 + uMist.xy + vMisc.y).r;
  float n2 = texture2D(uMistNoise, mid.xz * 0.013 - uMist.xy * 1.7 + vMisc.y * 3.1).r;
  tau *= 0.3 + 1.1 * smoothstep(0.2, 0.9, n1 * 0.7 + n2 * 0.3);
  // feather against rising ground and open water level
  float h = mid.y - max(wfxGround(mid.xz), uWfxSea);
  tau *= smoothstep(-vMisc.z * 0.45, vMisc.z * 0.35, h);
  float alpha = (1.0 - exp(-tau)) * vMisc.x * 0.72;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uColor * vFog.a + vFog.rgb, alpha * (0.35 + 0.65 * vFog.a));
}
`;

export function createMist(game, shEnv, parent, order) {
  // hull: an icosphere scaled so that its faces stay outside the unit sphere
  const hull = new THREE.IcosahedronGeometry(1.1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', hull.getAttribute('position'));
  if (hull.index) geometry.setIndex(hull.index);
  const seed = new Float32Array(MAX_WISPS * 4), misc = new Float32Array(MAX_WISPS * 4);
  const aSeed = new THREE.InstancedBufferAttribute(seed, 4), aMisc = new THREE.InstancedBufferAttribute(misc, 4);
  aSeed.setUsage(THREE.DynamicDrawUsage); aMisc.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aSeed', aSeed); geometry.setAttribute('aMisc', aMisc);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  const noise = makeNoise();
  const uniforms = {
    ...shEnv.uniforms, ...shEnv.groundUniforms,
    uColor: { value: new THREE.Color(1, 1, 1) },
    uMist: { value: new THREE.Vector4(0, 0, 0.02, 0) },
    uMistNoise: { value: noise },
  };
  const material = spriteMaterial({ uniforms, vertexShader: VERT(shEnv), fragmentShader: FRAG(shEnv), side: THREE.FrontSide });
  const mesh = makeMesh(geometry, material, 'weather:mist', order);
  parent.add(mesh);

  // per-slot constants
  const rnd = rand(31337);
  const slotLife = new Float32Array(MAX_WISPS), slotOff = new Float32Array(MAX_WISPS), slotRnd = new Float32Array(MAX_WISPS * 4);
  for (let i = 0; i < MAX_WISPS; i++) {
    slotLife[i] = 55 + rnd() * 50; slotOff[i] = rnd() * 200;
    for (let k = 0; k < 4; k++) slotRnd[i * 4 + k] = rnd();
  }
  // Slots are ranked by a random threshold: the amount of mist decides how many of them are awake.
  let sites = new Float32Array(0), world = null, clock = 0, driftX = 0, driftZ = 0;

  const hash = (a, b) => { let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296; };

  function ensureSites() {
    const w = game.state && game.state.world;
    if (w === world) return;
    world = w;
    sites = w && w.height ? findMistSites(w) : new Float32Array(0);
  }

  return {
    mesh,
    get siteCount() { return sites.length / 2; },
    /**
     * @param {number} dt
     * @param {number} amount   0..1 how much mist the weather calls for
     * @param {number} quality  engine.quality.particles
     * @param {number} wx       wind velocity x (m/s)
     * @param {number} wz
     * @param {number} seaLevel
     */
    update(dt, amount, quality, wx, wz, seaLevel) {
      ensureSites();
      clock += dt;
      // noise scrolls with the wind so the texture of the haze streams the same way the wisps drift
      driftX = fract(driftX + wx * dt * 0.0046 * 0.6); driftZ = fract(driftZ + wz * dt * 0.0046 * 0.6);
      const nSites = sites.length >> 1;
      if (amount < 0.02 || nSites === 0) { mesh.visible = false; return; }
      const count = Math.min(MAX_WISPS, Math.max(12, Math.round(90 * Math.min(1.5, Math.max(0.2, quality)))));
      const w = game.state.world;
      const drift = Math.min(1.6, Math.hypot(wx, wz) * 0.22) / Math.max(1e-3, Math.hypot(wx, wz)); // wisps creep, the wind does not carry them off
      let n = 0;
      for (let i = 0; i < count; i++) {
        const r0 = slotRnd[i * 4], r1 = slotRnd[i * 4 + 1], r2 = slotRnd[i * 4 + 2], r3 = slotRnd[i * 4 + 3];
        const awake = clamp01((amount * 1.15 - r0) * 5);
        if (awake <= 0) continue;
        const T = slotLife[i], tt = (clock + slotOff[i]) / T, cycle = Math.floor(tt), age = tt - cycle;
        const env = Math.sin(age * Math.PI); // fade in and out over the slot's life
        const s = Math.min(nSites - 1, Math.floor(hash(i, cycle) * nSites)) * 2;
        const jx = (hash(i * 3 + 1, cycle) - 0.5) * 110, jz = (hash(i * 3 + 2, cycle) - 0.5) * 110;
        const travel = (age - 0.5) * T;
        const x = sites[s] + jx + wx * drift * travel, z = sites[s + 1] + jz + wz * drift * travel;
        const R = 70 + r1 * 110, thick = 7 + r2 * 13 + amount * 6;
        const base = Math.max(heightAt(w, x, z), seaLevel);
        const o = n * 4;
        seed[o] = x; seed[o + 1] = base + thick * 0.3; seed[o + 2] = z; seed[o + 3] = R;
        misc[o] = awake * env * env * (0.55 + 0.45 * r3); misc[o + 1] = r3; misc[o + 2] = thick; misc[o + 3] = 0;
        n++;
      }
      if (n === 0) { mesh.visible = false; return; }
      geometry.instanceCount = n;
      aSeed.clearUpdateRanges(); aSeed.addUpdateRange(0, n * 4); aSeed.needsUpdate = true;
      aMisc.clearUpdateRanges(); aMisc.addUpdateRange(0, n * 4); aMisc.needsUpdate = true;
      uniforms.uMist.value.set(driftX, driftZ, 0.016 + amount * 0.022, 0);
      mesh.visible = true;
    },
    setColor(c) { uniforms.uColor.value.copy(c); },
    reset() { world = null; mesh.visible = false; },
    dispose() { parent.remove(mesh); geometry.dispose(); material.dispose(); noise.dispose(); },
  };
}
