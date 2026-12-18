// STRUCTURES · roads and trodden ground. state.roads = [{id, ax, az, bx, bz, tier}] → ONE merged ribbon mesh draped on
// the terrain, drawn with one material whose shader picks the surface per vertex (aKind):
//   0  footpath / lane: a worn line of bare, sun-baked earth with tufts of dry grass along its ragged edges
//   1  cart road: packed earth and gravel with two darker ruts, soft verges, a grass crown out in the country
//   2  paved street: fitted limestone flags with a crown, raised kerbs, dust blown over the edges, wheel-polish
//   3  trodden earth: the dusty shoulders of the paved streets, and the skirt of beaten ground and contact shadow round
//      the foot of every building (so nothing stands on pristine lawn)
// The sim raises every street of an age to the same tier; the renderer reads a hierarchy into it so a town does not
// look like one sheet of cobbles: the main axes and the streets round the centre are paved, the middle wards get
// gravel cart streets, the outer wards packed-earth lanes, and the roads out to the works are paved only inside the
// town. Unpaved roads meander a little (their ends stay put so junctions still meet) and their width breathes.
// aRoad per vertex = (across: −1..1 from the centre line, per-road random, rural 0/1).
// Rebuilt (throttled) when the road list or the building footprints change, or the terrain under them moves.
import * as THREE from 'three';
import { heightAt } from '../../sim/world.js';
import { mat, setup } from '../util.js';
import { defOf } from './models/index.js';

// cross-sections: [offset across (m), lift (m), brightness, alpha]
const SECTIONS = [
  [[-0.95, 0.05, 0.9, 0], [-0.5, 0.07, 0.92, 0.85], [0, 0.08, 1.02, 1], [0.5, 0.07, 0.92, 0.85], [0.95, 0.05, 0.9, 0]],
  [[-1.9, 0.05, 0.9, 0], [-1.3, 0.08, 0.92, 0.9], [-0.92, 0.07, 0.62, 1], [-0.55, 0.1, 0.98, 1], [0, 0.11, 1.04, 1], [0.55, 0.1, 0.98, 1], [0.92, 0.07, 0.62, 1], [1.3, 0.08, 0.92, 0.9], [1.9, 0.05, 0.9, 0]],
  [[-2.75, -0.35, 0.5, 1], [-2.75, 0.3, 0.78, 1], [-2.4, 0.3, 0.86, 1], [-2.4, 0.13, 0.58, 1], [-1.95, 0.15, 0.78, 1], [-1.1, 0.17, 0.92, 1], [0, 0.2, 0.97, 1], [1.1, 0.17, 0.92, 1], [1.95, 0.15, 0.78, 1], [2.4, 0.13, 0.58, 1], [2.4, 0.3, 0.86, 1], [2.75, 0.3, 0.78, 1], [2.75, -0.35, 0.5, 1]],
];
// a packed-earth lane through the outer wards (kind 0, wider than a footpath)
const LANE = [[-1.75, 0.05, 0.9, 0], [-1.2, 0.07, 0.94, 0.8], [-0.6, 0.08, 1.0, 1], [0, 0.08, 1.04, 1], [0.6, 0.08, 1.0, 1], [1.2, 0.07, 0.94, 0.8], [1.75, 0.05, 0.9, 0]];
// the dusty shoulders either side of a highway (kind 3)
const SHOULDER = [[2.7, 0.04, 0.62, 0.85], [3.5, 0.04, 0.85, 0.45], [4.4, 0.03, 0.95, 0]];
const KIND = [0, 1, 2];
const FALLBACK = { road_dirt: 0x8a7352, road_paved: 0x9c968a, gravel: 0x8f8a80 };
// building skirts: [offset outward from the footprint edge (m), brightness, alpha]
const SKIRT = [[-0.5, 0.5, 0.9], [0.35, 0.62, 0.78], [1.3, 0.86, 0.32], [2.4, 0.95, 0]];
const NO_SKIRT = new Set(['farm', 'pasture', 'harbor', 'shipyard', 'fisher_hut', 'sky_dock', 'floating_sanctum', 'campfire', 'standing_stone', 'statue', 'colossus_statue']);

const ROAD_VS_PARS = /* glsl */`
attribute float aKind; attribute vec3 aRoad; varying float vKind; varying vec3 vRW; varying vec3 vRoad;
`;
const ROAD_VS = /* glsl */`
vKind = aKind; vRoad = aRoad; vRW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
`;
const ROAD_FS_PARS = /* glsl */`
uniform sampler2D uPavM; uniform sampler2D uPavN; uniform sampler2D uPavR; uniform sampler2D uGrav;
uniform vec3 uDirtC; uniform vec3 uPavC; uniform vec3 uGravC; uniform vec3 uGrassC; uniform float uHasPav;
varying float vKind; varying vec3 vRW; varying vec3 vRoad;
#define RKP ( uHasPav * ( 1.0 - step( 0.5, abs( vKind - 2.0 ) ) ) )
float rdH( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float rdN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( rdH( i ), rdH( i + vec2( 1.0, 0.0 ) ), f.x ), mix( rdH( i + vec2( 0.0, 1.0 ) ), rdH( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
float rdGrass = 0.0;
vec4 roadAlbedo( vec2 uv ) {
  float kP = RKP, kE = 1.0 - step( 0.5, vKind ), kG = 1.0 - step( 0.5, abs( vKind - 1.0 ) ), kA = step( 2.5, vKind );
  float ac = abs( vRoad.x ), rnd = vRoad.y;
  vec3 dirt = texture2D( map, uv ).rgb * uDirtC;
  float n1 = rdN( vRW.xz * 0.45 ), n2 = rdN( vRW.xz * 1.9 + 3.7 ), n3 = rdN( vRW.xz * 0.11 + rnd * 17.0 );
  // packed earth: sun-bleached and darker trodden patches, each road its own tone of the local soil
  dirt *= ( 0.8 + 0.3 * n1 ) * ( 0.9 + 0.2 * rnd );
  dirt = mix( dirt, dirt * vec3( 1.16, 1.1, 0.98 ), kE * smoothstep( 0.55, 0.0, ac ) * 0.45 );   // the worn, pale crown
  dirt = mix( dirt, dirt * vec3( 0.74, 0.7, 0.66 ), kE * smoothstep( 0.45, 0.8, n2 ) * 0.35 );
  vec3 grav = texture2D( uGrav, vRW.xz / 1.5 ).rgb * uGravC;
  dirt = mix( dirt, grav, clamp( kG * ( 0.25 + 0.5 * smoothstep( 0.3, 0.75, n2 ) ) + kA * 0.18 * n2, 0.0, 1.0 ) );
  dirt = mix( dirt, dirt * vec3( 0.78, 0.72, 0.64 ), kA * 0.35 );
  // paving: warm limestone flags, stone to stone tone, grime, old wheel-polish down the middle and dust blown over
  // the edges from the shoulders
  vec3 pav = texture2D( uPavM, uv ).rgb * uPavC * ( 0.9 + 0.2 * rnd );
  pav *= 0.84 + 0.24 * n2;
  pav = mix( pav, pav * vec3( 0.62, 0.56, 0.48 ), smoothstep( 0.5, 0.85, n1 ) * 0.5 );
  pav = mix( pav, pav * vec3( 1.08, 1.04, 0.98 ), smoothstep( 0.62, 0.9, rdN( vRW.xz * 0.9 + 11.0 ) ) * 0.4 * smoothstep( 0.6, 0.1, ac ) );
  // sun-baked: a film of the local dust over everything, thicker toward the kerbs and in drifts along the street
  pav = mix( pav, uDirtC * texture2D( map, uv * 0.7 ).rgb * 1.05, clamp( 0.22 + smoothstep( 0.4, 0.85, ac + 0.35 * ( n3 - 0.5 ) ) * 0.6 + smoothstep( 0.55, 0.95, n3 ) * 0.4, 0.0, 0.85 ) );
  vec3 col = mix( dirt, pav, kP );
  // dry grass: tufts creeping in over the ragged edges of lanes and cart roads, a grass crown between the ruts of
  // country roads, a few clumps on the outer skirts of the trodden ground
  float tuft = smoothstep( 0.55, 0.85, ac + 0.45 * ( n2 - 0.5 ) + 0.25 * ( n1 - 0.5 ) ) * ( kE + kG * 0.8 + kA * 0.5 );
  tuft = max( tuft, kG * vRoad.z * smoothstep( 0.2, 0.05, ac + 0.12 * ( n2 - 0.5 ) ) );
  rdGrass = tuft;
  vec3 grass = uGrassC * ( 0.75 + 0.5 * rdN( vRW.xz * 3.1 + 5.0 ) ) * mix( vec3( 1.0 ), vec3( 1.25, 1.1, 0.75 ), n1 );
  col = mix( col, grass, tuft * ( 1.0 - kP ) );
  return vec4( col, 1.0 );
}
// ragged, soft edges: the verge alpha is eaten into by noise so no road ends on a ruled line
float rdEdge( float a ) {
  float n = rdN( vRW.xz * 0.7 + vRoad.y * 9.0 ) * 0.65 + rdN( vRW.xz * 2.3 ) * 0.35;
  float hard = RKP * step( 0.86, abs( vRoad.x ) );   // the kerb stones stay solid
  return mix( clamp( a * 1.7 - 0.7 * n, 0.0, 1.0 ), a, hard );
}
`;
function roadCompile(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + ROAD_VS_PARS)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + ROAD_VS);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\n' + ROAD_FS_PARS)
    .replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'roadAlbedo( vMapUv )'))
    .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.a = rdEdge( diffuseColor.a );')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix( roughnessFactor, 0.95, rdGrass );')
    .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', 'vec3 mapN = mix( texture2D( normalMap, vNormalMapUv ).xyz, texture2D( uPavN, vNormalMapUv ).xyz, RKP ) * 2.0 - 1.0;'))
    .replace('#include <roughnessmap_fragment>', THREE.ShaderChunk.roughnessmap_fragment.replace('texture2D( roughnessMap, vRoughnessMapUv )', 'mix( texture2D( roughnessMap, vRoughnessMapUv ), texture2D( uPavR, vRoughnessMapUv ), RKP )'));
}

function overWater(world, r, len) {
  const n = Math.max(2, Math.ceil(len / 6));
  for (let i = 0; i <= n; i++) { const t = i / n; if (heightAt(world, r.ax + (r.bx - r.ax) * t, r.az + (r.bz - r.az) * t) < world.seaLevel + 0.1) return true; }
  return false;
}
// Bridges: a road over water is carried on a stone deck that climbs off each bank to BRIDGE_CLEAR m over the water.
const BRIDGE_CLEAR = 2.2, BRIDGE_STEP = 2, BRIDGE_PAD = 10, BRIDGE_W = 3.1;
/**
 * The deck under a road that crosses water: lift above the sea along the road (0 on dry ground, climbing off each
 * bank), sampled every BRIDGE_STEP m from BRIDGE_PAD m before the start to BRIDGE_PAD m past the end (so a span split
 * into several road pieces meets at the same height). Returns null for a road that never leaves dry land.
 */
export function deckProfile(world, r, len, ux, uz) {
  const sea = world.seaLevel, n = Math.ceil((len + 2 * BRIDGE_PAD) / BRIDGE_STEP), t0 = -BRIDGE_PAD;
  const wet = new Uint8Array(n + 1), lift = new Float32Array(n + 1);
  let any = false;
  for (let i = 0; i <= n; i++) {
    const t = t0 + i * BRIDGE_STEP;
    if (heightAt(world, r.ax + ux * t, r.az + uz * t) < sea + 0.1) { wet[i] = 1; if (t > -2 && t < len + 2) any = true; }
  }
  if (!any) return null;
  let d = 1e9;
  for (let i = 0; i <= n; i++) { d = wet[i] ? d + BRIDGE_STEP : 0; lift[i] = d; }
  d = 1e9;
  for (let i = n; i >= 0; i--) { d = wet[i] ? d + BRIDGE_STEP : 0; lift[i] = wet[i] ? Math.min(BRIDGE_CLEAR, 0.4 + Math.min(lift[i], d) * 0.5) : 0; }
  return {
    t0, n, wet, lift,
    at(t) {
      const f = Math.min(n, Math.max(0, (t - t0) / BRIDGE_STEP)), i = Math.min(n - 1, Math.floor(f)), k = f - i;
      return lift[i] + (lift[i + 1] - lift[i]) * k;
    },
  };
}
function hash01(i) { let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; }

/**
 * How a road should LOOK: 0 footpath · 1 earth lane · 2 gravel cart road · 3 paved street. The sim's tier is the
 * ceiling (a path is never drawn paved); within it the main axes and the inner wards are paved, the middle wards get
 * gravel and the outer wards earth lanes, with a per-road random edge so the wards do not form rings.
 */
export function visualClass(r, c, townR) {
  const tier = Math.max(0, Math.min(2, r.tier | 0));
  if (tier === 0) return 0;
  // the town plan's back alleys stay earth lanes whatever the age (a footpath while the town has only paths)
  if (r.alley) return tier >= 1 ? 1 : 0;
  const h = hash01(r.id | 0);
  const d = c ? Math.hypot((r.ax + r.bx) / 2 - c.x, (r.az + r.bz) / 2 - c.z) / townR : 0;
  const routed = typeof r.k === 'string' && r.k[0] === 'r';
  if (tier === 1) return r.main || routed || d < 0.55 + 0.25 * h ? 2 : 1;
  // an Aegean town paved its main streets and the ground round its heart; the rest stayed beaten earth and gravel
  if (r.main) return 3;
  if (routed) return d < 0.5 ? 3 : 2;
  if (d < 0.2 + 0.2 * h) return 3;
  if (d < 0.55 + 0.25 * h) return 2;
  return 1;
}

export function createRoads(game, engine, root, ground = null) {
  let bridgeMesh = null, bridgeMat = null;
  const bP = [], bU = [], bC = [], bI = [];
  let mesh = null, material = null, sig = '', bsig = 0, dirtyT = -1, bbox = null, clock = 0, checkT = 0, pendingB = -1, lastB = -1;
  const accP = [], accU = [], accC = [], accK = [], accR = [], accI = [];
  // per-ribbon values read by vert()
  let curAcross = 1, curRnd = 0, curRural = 0;

  function lib(name) {
    const src = mat(engine, name, { vertexColors: true });
    return src && src.isMeshStandardMaterial ? src : null;
  }
  function getMaterial() {
    if (material) return material;
    // the library keeps a surface's mean colour on the material and only the detail in its maps: take both
    const dirt = lib('road_dirt'), pav = lib('road_paved'), grav = lib('gravel');
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false });
    const lin = (src, name) => (src ? src.color.clone() : new THREE.Color(FALLBACK[name]));
    if (dirt) {
      m.map = dirt.map; m.normalMap = dirt.normalMap; m.roughnessMap = dirt.roughnessMap;
      m.roughness = dirt.roughness; m.metalness = dirt.metalness; m.normalScale.copy(dirt.normalScale);
    } else { m.roughness = 1; m.metalness = 0; }
    m.color.set(0xffffff);
    m.userData.roadUniforms = {
      uPavM: { value: pav && pav.map ? pav.map : null }, uPavN: { value: pav && pav.normalMap ? pav.normalMap : null }, uPavR: { value: pav && pav.roughnessMap ? pav.roughnessMap : null },
      uGrav: { value: grav && grav.map ? grav.map : (dirt ? dirt.map : null) },
      // paving warmed toward sun-baked limestone; dry summer grass for the verges (linear)
      uDirtC: { value: lin(dirt, 'road_dirt') }, uPavC: { value: lin(pav, 'road_paved').multiplyScalar(0.95).multiply(new THREE.Color(1.12, 1.0, 0.8)) }, uGravC: { value: lin(grav, 'gravel') },
      uGrassC: { value: new THREE.Color(0.12, 0.125, 0.05) },
      uHasPav: { value: pav && pav.map && dirt && dirt.map ? 1 : 0 },
    };
    if (!m.map) m.color.copy(lin(dirt, 'road_dirt')); // no library: plain earth (the shader is not used without a map)
    else { const u = m.userData.roadUniforms; m.onBeforeCompile = (shader) => roadCompile(shader, u); m.customProgramCacheKey = () => 'eooRoads1'; }
    // a decal on the land: never fight the terrain for depth, and let soft verges blend
    m.polygonOffset = true; m.polygonOffsetFactor = -3; m.polygonOffsetUnits = -6;
    m.name = 'structures:roads';
    setup(engine, m);
    return (material = m);
  }

  function signature(roads) {
    let h = roads.length;
    for (let i = 0; i < roads.length; i++) { const r = roads[i]; h = (Math.imul(h, 31) + ((r.ax * 7 + r.az * 13 + r.bx * 17 + r.bz * 19) | 0) + (r.tier | 0) * 977) | 0; }
    return roads.length + ':' + h;
  }
  /** Allocation-free hash of the footprints that get a skirt. */
  function buildingSig(list) {
    let h = list ? list.length : 0;
    if (list) for (let i = 0; i < list.length; i++) { const b = list[i]; h = (Math.imul(h, 31) + ((b.x * 7 + b.z * 13 + (b.rot || 0) * 101) | 0) + (b.floating ? 7919 : 0) + b.type.length * 131 + b.type.charCodeAt(0)) | 0; }
    return h;
  }
  function grow(x0, z0, x1, z1) {
    bbox = bbox || { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
    bbox.x0 = Math.min(bbox.x0, x0); bbox.x1 = Math.max(bbox.x1, x1); bbox.z0 = Math.min(bbox.z0, z0); bbox.z1 = Math.max(bbox.z1, z1);
  }
  function vert(x, y, z, u, v, br, a, kind, across) { accP.push(x, y, z); accU.push(u, v); accC.push(br, br, br, a); accK.push(kind); accR.push(across, curRnd, curRural); }

  /**
   * A ribbon along a road with the given cross-section; mirror = also emit the section mirrored (shoulders).
   * wander: lateral meander amplitude (m, signed; zero at both ends), breathe: width variation (fraction).
   */
  function ribbon(world, r, sec, kind, len, ux, uz, n, ext, tile, vOff, endFade, mirror, wander = 0, breathe = 0, deck = null) {
    const sea = world.seaLevel, nx = uz, nz = -ux, ns = sec.length, span = Math.abs(sec[ns - 1][0]) || 1, ph = curRnd * 37.0;
    for (const side of mirror ? [1, -1] : [1]) {
      const base = accP.length / 3;
      for (let i = 0; i <= n; i++) {
        const t = -ext + ((len + 2 * ext) * i) / n, f = Math.min(1, Math.max(0, t / len));
        // a gentle bow plus a slower second wave, pinned at both ends so that junctions still meet
        const lat = wander ? wander * Math.sin(Math.PI * f) * (0.8 + 0.2 * Math.sin(f * 9.4 + ph)) + wander * 0.25 * Math.sin(Math.PI * 2 * f + ph) * Math.sin(Math.PI * f) : 0;
        const wid = 1 + (breathe ? breathe * Math.sin(t * 0.21 + ph) * Math.sin(t * 0.083 + ph * 0.7) : 0);
        const cx = r.ax + ux * t + nx * lat, cz = r.az + uz * t + nz * lat;
        // ground the god tore away (a pit below the sea, a chasm) takes the road with it: the ribbon follows the
        // torn ground down, unseen, instead of lying across the hole at the old height or on the water
        const lost = !!(tornGround && ground.gone(cx, cz));
        // on a bridge the street runs level across the deck
        const dk = deck && !lost ? deck.at(t) : 0, onDeck = dk > 0.05, dy = sea + dk;
        const hc = lost ? heightAt(world, cx, cz) : Math.max(heightAt(world, cx, cz), sea + 0.2, onDeck ? dy : -Infinity);
        for (let j = 0; j < ns; j++) {
          const s = sec[j], off = s[0] * side * wid, x = cx + nx * off, z = cz + nz * off;
          // edges follow the land exactly; the paved bed is levelled a little toward the centre line
          const h = lost ? heightAt(world, x, z) : onDeck ? Math.max(hc, heightAt(world, x, z)) : Math.max(heightAt(world, x, z), sea + 0.2), y = (kind === 2 ? hc * 0.5 + h * 0.5 : h) + s[1];
          vert(x, y, z, off * tile + 0.5, t * tile + vOff, s[2], lost || (endFade && (i === 0 || i === n)) ? 0 : s[3], kind, (s[0] / span) * curAcross);
        }
      }
      for (let i = 0; i < n; i++) for (let j = 0; j < ns - 1; j++) {
        const a = base + i * ns + j, b = a + 1, c = a + ns, d = c + 1;
        if (side > 0) accI.push(a, c, b, b, c, d); else accI.push(a, b, c, b, d, c);
      }
    }
  }
  /** One flat quad of the bridge mesh (corners in order), planar uvs from (u, v) pairs, a brightness. */
  function bquad(a, b, c, d, ua, ub, uc, ud, br) {
    const base = bP.length / 3;
    for (const [p, u] of [[a, ua], [b, ub], [c, uc], [d, ud]]) { bP.push(p[0], p[1], p[2]); bU.push(u[0], u[1]); bC.push(br, br * 0.985, br * 0.96); }
    bI.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  /**
   * The stone bridge under a road over water: a deck slab with parapets along the span, and square piers with
   * pointed cutwaters standing in the water every few metres. Only the wet stretch is built.
   */
  function bridge(world, r, len, ux, uz, ext, deck) {
    const sea = world.seaLevel, nx = uz, nz = -ux, W = BRIDGE_W, Wi = W - 0.35, T = 0.08, under = 0.85, par = 0.8;
    const ts = [];
    for (let i = 0; i <= deck.n; i++) { const t = deck.t0 + i * BRIDGE_STEP; if (t >= -ext - 0.01 && t <= len + ext + 0.01 && (deck.lift[i] > 0.05 || (i > 0 && deck.lift[i - 1] > 0.05) || (i < deck.n && deck.lift[i + 1] > 0.05))) ts.push(t); }
    if (ts.length < 2) return;
    const P = (t, off, y) => [r.ax + ux * t + nx * off, y, r.az + uz * t + nz * off];
    const br0 = 0.88 + 0.12 * hash01((r.id | 0) + 77);
    for (let k = 0; k < ts.length - 1; k++) {
      const t0 = ts[k], t1 = ts[k + 1];
      if (t1 - t0 > BRIDGE_STEP + 0.01) continue;
      // the deck keeps level with the street over the water and sinks into the banks at either end
      const y0 = sea + deck.at(t0) + T, y1 = sea + deck.at(t1) + T, b0 = y0 - under, b1 = y1 - under;
      const br = br0 * (0.93 + 0.07 * hash01((r.id | 0) * 31 + k));
      for (const sd of [1, -1]) {
        const o = W * sd, oi = Wi * sd;
        // outer face: from the soffit up to the parapet coping
        const A = P(t0, o, b0), B = P(t1, o, b1), C = P(t1, o, y1 + par), D = P(t0, o, y0 + par);
        if (sd > 0) bquad(A, B, C, D, [t0 / 3, b0 / 3], [t1 / 3, b1 / 3], [t1 / 3, (y1 + par) / 3], [t0 / 3, (y0 + par) / 3], br * 0.92);
        else bquad(B, A, D, C, [t1 / 3, b1 / 3], [t0 / 3, b0 / 3], [t0 / 3, (y0 + par) / 3], [t1 / 3, (y1 + par) / 3], br * 0.92);
        // inner face of the parapet and its coping
        const E = P(t0, oi, y0), F = P(t1, oi, y1), G = P(t1, oi, y1 + par), H = P(t0, oi, y0 + par);
        if (sd > 0) bquad(F, E, H, G, [t1 / 3, y1 / 3], [t0 / 3, y0 / 3], [t0 / 3, (y0 + par) / 3], [t1 / 3, (y1 + par) / 3], br * 0.85);
        else bquad(E, F, G, H, [t0 / 3, y0 / 3], [t1 / 3, y1 / 3], [t1 / 3, (y1 + par) / 3], [t0 / 3, (y0 + par) / 3], br * 0.85);
        if (sd > 0) bquad(H, G, C, D, [t0 / 3, 0], [t1 / 3, 0], [t1 / 3, 0.12], [t0 / 3, 0.12], br * 1.05);
        else bquad(G, H, D, C, [t1 / 3, 0], [t0 / 3, 0], [t0 / 3, 0.12], [t1 / 3, 0.12], br * 1.05);
      }
      // deck top (under the paving ribbon) and soffit
      bquad(P(t0, -Wi, y0), P(t1, -Wi, y1), P(t1, Wi, y1), P(t0, Wi, y0), [t0 / 3, -Wi / 3], [t1 / 3, -Wi / 3], [t1 / 3, Wi / 3], [t0 / 3, Wi / 3], br);
      bquad(P(t0, W, b0), P(t1, W, b1), P(t1, -W, b1), P(t0, -W, b0), [t0 / 3, W / 3], [t1 / 3, W / 3], [t1 / 3, -W / 3], [t0 / 3, -W / 3], br * 0.6);
    }
    // piers: every third station that stands in water, down to the bed (or a little below the surface in deep water)
    for (let i = 1; i < deck.n; i++) {
      const t = deck.t0 + i * BRIDGE_STEP;
      if (!deck.wet[i] || deck.lift[i] < 1.2 || t < -ext || t > len + ext || (Math.round(t / BRIDGE_STEP) % 4) !== 0) continue;
      const top = sea + deck.lift[i] + T - under, x = r.ax + ux * t, z = r.az + uz * t;
      const bed = Math.max(heightAt(world, x, z), sea - 7) - 0.4, hw = 0.8, ho = W * 0.92, nose = 1.3;
      const br = br0 * 0.82;
      const c = (a, o, y) => [x + ux * a + nx * o, y, z + uz * a + nz * o];
      // two flat sides along the road and a pointed cutwater at each end across it
      for (const sa of [1, -1]) {
        const a = hw * sa;
        const q = [c(a, -ho, bed), c(a, ho, bed), c(a, ho, top), c(a, -ho, top)];
        if (sa > 0) bquad(q[0], q[1], q[2], q[3], [-ho / 3, bed / 3], [ho / 3, bed / 3], [ho / 3, top / 3], [-ho / 3, top / 3], br);
        else bquad(q[1], q[0], q[3], q[2], [ho / 3, bed / 3], [-ho / 3, bed / 3], [-ho / 3, top / 3], [ho / 3, top / 3], br);
      }
      for (const so of [1, -1]) {
        const tip = so * (ho + nose), edge = so * ho;
        for (const sa of [1, -1]) {
          const A = c(hw * sa, edge, bed), B = c(0, tip, bed), C = c(0, tip, top), D = c(hw * sa, edge, top);
          if (sa * so > 0) bquad(A, B, C, D, [0, bed / 3], [0.45, bed / 3], [0.45, top / 3], [0, top / 3], br * 0.95);
          else bquad(B, A, D, C, [0.45, bed / 3], [0, bed / 3], [0, top / 3], [0.45, top / 3], br * 0.95);
        }
      }
    }
    grow(Math.min(r.ax, r.bx) - 6, Math.min(r.az, r.bz) - 6, Math.max(r.ax, r.bx) + 6, Math.max(r.az, r.bz) + 6);
  }
  function buildBridges() {
    if (bridgeMesh) { root.remove(bridgeMesh); bridgeMesh.geometry.dispose(); bridgeMesh = null; }
    if (!bI.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bP), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bU), 2));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(bC), 3));
    geo.setIndex(bP.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(bI), 1) : new THREE.BufferAttribute(new Uint16Array(bI), 1));
    geo.computeVertexNormals(); geo.computeBoundingSphere();
    bridgeMat = bridgeMat || mat(engine, 'stone_ashlar', { vertexColors: true, side: THREE.DoubleSide });
    bridgeMesh = new THREE.Mesh(geo, bridgeMat);
    bridgeMesh.name = 'structures:bridges';
    bridgeMesh.castShadow = true; bridgeMesh.receiveShadow = true; bridgeMesh.matrixAutoUpdate = false;
    root.add(bridgeMesh);
  }
  /** The skirt of trodden earth and contact shadow round a building's footprint. */
  function skirt(world, b) {
    const def = defOf(b.type);
    if (!def || def.shape || b.floating || NO_SKIRT.has(b.type) || !(def.w > 1.5) || !(def.d > 1.5)) return;
    if (tornGround && ground.gone(b.x, b.z)) return;
    const sea = world.seaLevel, hx = def.w / 2, hz = def.d / 2, yaw = b.rot || 0, cs = Math.cos(yaw), sn = Math.sin(yaw);
    // perimeter stations shared by every ring, so the rings stitch into quads
    const nX = Math.max(1, Math.ceil(def.w / 2.6)), nZ = Math.max(1, Math.ceil(def.d / 2.6)), per = 2 * (nX + nZ);
    const base = accP.length / 3;
    curRnd = hash01(b.id | 0); curRural = 0;
    for (let ri = 0; ri < SKIRT.length; ri++) {
      const [off, br, al] = SKIRT[ri], ax = hx + off, az = hz + off;
      for (let k = 0; k < per; k++) {
        let lx, lz;
        if (k < nX) { lx = -ax + (2 * ax * k) / nX; lz = -az; } else if (k < nX + nZ) { lx = ax; lz = -az + (2 * az * (k - nX)) / nZ; } else if (k < 2 * nX + nZ) { lx = ax - (2 * ax * (k - nX - nZ)) / nX; lz = az; } else { lx = -ax; lz = az - (2 * az * (k - 2 * nX - nZ)) / nZ; }
        const x = b.x + lx * cs + lz * sn, z = b.z - lx * sn + lz * cs, h = heightAt(world, x, z);
        vert(x, Math.max(h, sea + 0.15) + 0.05, z, x / 3, z / 3, br, h < sea ? 0 : al, 3, ri / (SKIRT.length - 1));
      }
    }
    for (let ri = 0; ri < SKIRT.length - 1; ri++) for (let k = 0; k < per; k++) {
      const a = base + ri * per + k, b2 = base + ri * per + ((k + 1) % per), c = a + per, d = b2 + per;
      accI.push(a, b2, c, b2, d, c);
    }
    grow(b.x - hx - 3, b.z - hz - 3, b.x + hx + 3, b.z + hz + 3);
  }

  let segLen = 3.2, tornGround = false;
  function rebuild() {
    const st = game.state, world = st.world, roads = st.roads || [];
    // 'low' drapes the ribbons in coarser steps (about half the triangles; the terrain cells are 8 m anyway)
    segLen = engine.quality && engine.quality.name === 'low' ? 6 : 3.2;
    accP.length = accU.length = accC.length = accK.length = accR.length = accI.length = 0;
    bP.length = bU.length = bC.length = bI.length = 0;
    bbox = null;
    tornGround = !!(ground && ground.edited());
    // the town's extent, from its own street grid (streets carry keys 's…'; routed roads 'r…')
    const c = st.civ && st.civ.center && Number.isFinite(st.civ.center.x) ? st.civ.center : null;
    let townR = 0;
    if (c) for (const r of roads) if (typeof r.k === 'string' && r.k[0] === 's') townR = Math.max(townR, Math.hypot((r.ax + r.bx) / 2 - c.x, (r.az + r.bz) / 2 - c.z));
    townR = Math.max(60, townR);
    for (const r of roads) {
      const dx = r.bx - r.ax, dz = r.bz - r.az, len = Math.hypot(dx, dz);
      if (!(len > 0.5) || !Number.isFinite(len)) continue;
      // a road that crosses water is a stone causeway or bridge deck, whatever its class on land
      const wetRoad = !!r.bridge || overWater(world, r, len);
      const look = wetRoad ? 3 : visualClass(r, c, townR), tier = look === 3 ? 2 : look === 2 ? 1 : 0;
      const sec = look === 1 ? LANE : SECTIONS[tier], tile = 1 / 3;
      const ux = dx / len, uz = dz / len, n = Math.max(1, Math.ceil(len / segLen));
      grow(Math.min(r.ax, r.bx) - 5, Math.min(r.az, r.bz) - 5, Math.max(r.ax, r.bx) + 5, Math.max(r.az, r.bz) + 5);
      const vOff = ((r.id | 0) % 17) * 0.37;
      curRnd = hash01(r.id | 0); curAcross = 1;
      const mid = c ? Math.hypot((r.ax + r.bx) / 2 - c.x, (r.az + r.bz) / 2 - c.z) : 0;
      curRural = tier === 1 && c && mid > townR + 25 ? 1 : 0;
      // unpaved roads wander and breathe; paving was laid to a line
      const wander = tier === 2 ? 0 : (curRnd - 0.5) * 2 * Math.min(look === 0 ? 1.6 : 1.1, len * 0.035);
      const breathe = tier === 2 ? 0 : look === 2 ? 0.1 : 0.16;
      // the ribbon runs a little past both ends so that joints overlap
      const ext = sec[sec.length - 1][0] * 0.6;
      const deck = wetRoad ? deckProfile(world, r, len, ux, uz) : null;
      ribbon(world, r, sec, KIND[tier], len, ux, uz, n, ext, tile, vOff, tier < 2, false, wander, breathe, deck);
      if (tier === 2 && !deck) ribbon(world, r, SHOULDER, 3, len, ux, uz, n, ext, tile, vOff, true, true);
      if (deck) bridge(world, r, len, ux, uz, ext, deck);
    }
    for (const b of st.buildings || []) skirt(world, b);
    buildBridges();
    if (mesh) { root.remove(mesh); mesh.geometry.dispose(); mesh = null; }
    if (!accI.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(accP), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(accU), 2));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(accC), 4));
    geo.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(accK), 1));
    geo.setAttribute('aRoad', new THREE.BufferAttribute(new Float32Array(accR), 3));
    geo.setIndex(accP.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(accI), 1) : new THREE.BufferAttribute(new Uint16Array(accI), 1));
    geo.computeVertexNormals(); geo.computeBoundingSphere();
    mesh = new THREE.Mesh(geo, getMaterial());
    mesh.name = 'structures:roads';
    mesh.receiveShadow = true; mesh.castShadow = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 1;
    root.add(mesh);
  }

  return {
    update(rdt) {
      const st = game.state; if (!st) return;
      clock += rdt;
      const s = signature(st.roads || []) + (engine.quality && engine.quality.name === 'low' ? '|lo' : '');
      if (s !== sig) { sig = s; dirtyT = -1; pendingB = -1; bsig = buildingSig(st.buildings); rebuild(); return; }
      if (dirtyT >= 0 && clock - dirtyT > 0.35) { dirtyT = -1; pendingB = -1; bsig = buildingSig(st.buildings); rebuild(); return; } // let a sculpting stroke settle
      // footprints: checked a few times a second; a change is applied once the town has been quiet for a moment
      if (clock - checkT > 0.4) {
        checkT = clock;
        const h = buildingSig(st.buildings);
        if (h !== bsig) { bsig = h; lastB = clock; if (pendingB < 0) pendingB = clock; }
        if (pendingB >= 0 && (clock - lastB > 0.7 || clock - pendingB > 4)) { pendingB = -1; rebuild(); }
      }
    },
    markTerrain(r) { if (bbox && r && r.x1 > bbox.x0 && r.x0 < bbox.x1 && r.z1 > bbox.z0 && r.z0 < bbox.z1 && dirtyT < 0) dirtyT = clock; },
    clear() {
      sig = ''; bsig = 0; if (mesh) { root.remove(mesh); mesh.geometry.dispose(); mesh = null; } bbox = null;
      if (bridgeMesh) { root.remove(bridgeMesh); bridgeMesh.geometry.dispose(); bridgeMesh = null; }
    },
    dispose() { this.clear(); if (material) material.dispose(); material = null; },
    stats() { return { roadMeshes: mesh ? 1 : 0, bridgeMeshes: bridgeMesh ? 1 : 0 }; },
  };
}
