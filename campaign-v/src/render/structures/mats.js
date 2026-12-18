// STRUCTURES · material keys.
// Models name materials by short keys; this file maps them to the engine's procedural PBR library (through mat())
// and owns the handful of self-lit materials whose brightness follows the time of day (windows, fires, aether light).
import * as THREE from 'three';
import { mat, setup } from '../util.js';

/** key → [library name, metres covered by one texture tile] */
const LIB = {
  megalith: ['stone_megalith', 4], ashlar: ['stone_ashlar', 2.5], cyclo: ['cyclopean', 4], rough: ['stone_rough', 3],
  marble: ['marble', 3], marblep: ['marble_polished', 3], plaster: ['plaster', 3], mud: ['mudbrick', 1.6], wattle: ['wattle', 1.2],
  wood: ['wood', 1.2], planks: ['wood_planks', 1.2], thatch: ['thatch', 2], tiles: ['terracotta_tiles', 1.6],
  bronze: ['bronze', 1], patina: ['bronze_patina', 1], gold: ['gold', 1], iron: ['iron', 1],
  linen: ['cloth_linen', 0.35], wool: ['cloth_wool', 0.4], hide: ['leather', 0.5],
  soil: ['soil', 2], plough: ['ploughed', 4], crops: ['crops', 2], sand: ['sand', 2], gravel: ['gravel', 1.5],
  crystal: ['crystal', 1], obsidian: ['obsidian', 1.5], leaf: ['leaf', 0.4], bark: ['bark', 1.5],
  dirt: ['road_dirt', 3], paved: ['road_paved', 3],
};
/** metres per texture tile for every key (self-lit materials are untextured). */
export const TILE = Object.fromEntries(Object.entries(LIB).map(([k, v]) => [k, v[1]]));

/** key → linear mean albedo [r,g,b] of the library texture (filled in when the engine's library is present). */
export const MEAN = {};
/**
 * Far level of detail: look-alike materials are folded into one (their tint is corrected by the ratio of the mean
 * albedos), which removes about a third of the draw calls of a distant town. Only keys of the same tint role are merged.
 */
export const FAR_ALIAS = {
  planks: 'wood', bark: 'wood', wattle: 'wood', hide: 'wood', cyclo: 'rough', megalith: 'rough', marblep: 'marble', mud: 'plaster',
  wool: 'linen', plough: 'soil', dirt: 'soil', gravel: 'sand', patina: 'bronze', iron: 'bronze',
};

/** Material keys whose instances take the accent tint (rival roofs and cloth, the ripeness of crops) rather than the wall tint. */
export const ACCENT_KEYS = new Set(['tiles', 'thatch', 'linen', 'wool', 'crops']);
/** Roof keys: per-instance roof weathering (owner.roof) unless a rival accent overrides it. */
export const ROOF_KEYS = new Set(['tiles', 'thatch']);
/** Rendered wall finishes: per-instance whitewash / ochre / clay colour (owner.wall) on houses. */
export const WALL_KEYS = new Set(['plaster', 'mud']);
/** Self-lit keys: never tinted, never shadow-casting. */
export const GLOW_KEYS = new Set(['win', 'fire', 'glow', 'beam', 'beamN', 'sigil', 'water']);

/**
 * Surface classes that get the procedural weathering layer (see DETAIL_FS): 1 lime plaster / stucco, 2 mudbrick and daub,
 * 3 stone, 4 marble, 5 terracotta tiles, 6 thatch, 7 timber. Other keys keep the plain library surface.
 */
const DETAIL = {
  plaster: 1, mud: 2, wattle: 7, ashlar: 3, rough: 3, cyclo: 3, megalith: 3, paved: 3, marble: 4, marblep: 4,
  tiles: 5, thatch: 6, wood: 7, planks: 7, bark: 7,
};
/** How strongly the ground skirt (rising damp, splash and dust near the foot of a wall) shows, per class. */
const SKIRT = [0, 0.62, 0.55, 0.45, 0.42, 0, 0.3, 0.5];

// Weathering layer, injected into the library's standard shader. Everything is procedural and world-anchored, offset by
// a per-instance seed taken from the instance origin, so two copies of one model never stain alike. Model space (vSLoc)
// has the ground at y = 0, which gives the skirt; world normals give lichen on tops and rain streaks down walls.
const DETAIL_VS_PARS = /* glsl */`
varying vec3 vSWorld; varying vec3 vSOrigin; varying vec3 vSLoc; varying vec3 vSNrm;
`;
const DETAIL_VS = /* glsl */`
{
  mat4 sM = modelMatrix;
  #ifdef USE_BATCHING
  sM = modelMatrix * batchingMatrix;
  #endif
  #ifdef USE_INSTANCING
  sM = sM * instanceMatrix;
  #endif
  vSWorld = (sM * vec4(transformed, 1.0)).xyz;
  vSOrigin = sM[3].xyz;
  vSLoc = transformed;
  vSNrm = normalize(mat3(sM) * objectNormal);
}
`;
const DETAIL_FS_PARS = /* glsl */`
varying vec3 vSWorld; varying vec3 vSOrigin; varying vec3 vSLoc; varying vec3 vSNrm;
float sH(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float sN(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sH(i), sH(i + vec3(1.0, 0.0, 0.0)), f.x), mix(sH(i + vec3(0.0, 1.0, 0.0)), sH(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(sH(i + vec3(0.0, 0.0, 1.0)), sH(i + vec3(1.0, 0.0, 1.0)), f.x), mix(sH(i + vec3(0.0, 1.0, 1.0)), sH(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
float sF(vec3 p) { return sN(p) * 0.55 + sN(p * 2.13 + 3.1) * 0.3 + sN(p * 4.7 + 7.7) * 0.15; }
`;
const DETAIL_FS = /* glsl */`
{
  float sSeed = sH(floor(vSOrigin * 0.37) + 0.5);
  vec3 sq = vSWorld - vSOrigin + vec3(sSeed * 91.0, sSeed * 37.0, sSeed * 53.0);
  vec3 sn = normalize(vSNrm);
  float sVert = 1.0 - abs(sn.y), sUp = max(sn.y, 0.0);
  vec2 sT = normalize(sn.xz + vec2(1e-4, 0.0));
  float sAlong = dot(sq.xz, vec2(-sT.y, sT.x));               // horizontal coordinate along a wall face
  float sBig = sF(sq * 0.33), sMid = sN(sq * 1.4 + 4.0);
  float sStreak = smoothstep(0.5, 0.88, sN(vec3(sAlong * 3.1, sq.y * 0.22, sSeed * 7.0))) * sVert;
  vec3 sc = diffuseColor.rgb;
#if S_KIND == 1
  // lime plaster: coats of uneven age, rain runs, and patches where the skim has fallen off the mudbrick core
  sc *= 0.86 + 0.22 * sBig;
  sc = mix(sc, sc * vec3(0.74, 0.7, 0.64), sStreak * 0.55);
  float sPatch = smoothstep(0.67, 0.71, sF(sq * 1.25 + 11.0)) * sVert;
  sc = mix(sc, vec3(0.42, 0.31, 0.2) * (0.75 + 0.5 * sMid), sPatch * 0.7);
#elif S_KIND == 2
  // mudbrick and daub: mostly under a smooth clay render (the colour of the brick, without its courses); the bricks show
  // where the render has fallen away, most often low down; re-daubed lighter patches, darker eroded runs
  #ifdef USE_MAP
  vec3 sFlat = texture2D(map, vMapUv, 7.0).rgb * diffuse * vColor.rgb * (1.04 + 0.1 * sMid);
  float sRend = smoothstep(0.3, 0.4, sF(sq * 0.42 + 1.3) + clamp(vSLoc.y, 0.0, 2.5) * 0.06);
  // the render is a paler, duller clay than the fired-looking brick under it
  sFlat = mix(sFlat, vec3(dot(sFlat, vec3(0.3, 0.5, 0.2))) * vec3(1.12, 1.0, 0.84), 0.35) * 1.08;
  sc = mix(sc, sFlat, sRend * 0.9);
  // and it is smooth: the brick courses of the normal map only show where it has fallen away
  normal = normalize(mix(normal, nonPerturbedNormal, sRend * 0.85));
  #endif
  sc *= 0.84 + 0.26 * sBig;
  float sDaub = smoothstep(0.6, 0.66, sF(sq * 0.7 + 5.0));
  sc = mix(sc, sc * vec3(1.18, 1.1, 0.98), sDaub * 0.6);
  sc = mix(sc, sc * vec3(0.7, 0.64, 0.58), sStreak * 0.5);
#elif S_KIND == 3
  // stone: tonal weathering, lichen on what faces the sky, black crust where rain runs down
  sc *= 0.82 + 0.3 * sBig;
  float sLich = smoothstep(0.6, 0.78, sF(sq * 0.7 + 5.0)) * (0.3 + 0.7 * sUp);
  sc = mix(sc, sc * vec3(0.92, 0.95, 0.66), sLich * 0.55);
  sc *= 1.0 - sStreak * 0.3;
#elif S_KIND == 4
  // marble: never pure white; a honey patina, grey rain streaks, dust in the hollows
  sc *= vec3(0.98, 0.93, 0.84) * (0.86 + 0.16 * sBig);
  sc *= 1.0 - sStreak * 0.24;
  sc = mix(sc, sc * vec3(0.9, 0.92, 0.76), smoothstep(0.68, 0.82, sF(sq * 0.6 + 2.0)) * sUp * 0.4);
  // laid in courses: fine bed and head joints on the walls (drums on the columns), staggered, gone at a distance
  {
    float cY = vSLoc.y / 0.68, row = floor(cY), cX = sAlong / 1.35 + row * 0.47;
    float wY = fwidth(cY), wX = fwidth(cX);
    float jY = 1.0 - smoothstep(0.0, max(wY * 1.3, 0.02), min(fract(cY), 1.0 - fract(cY)));
    float jX = 1.0 - smoothstep(0.0, max(wX * 1.3, 0.012), min(fract(cX), 1.0 - fract(cX)));
    float jFade = (1.0 - smoothstep(0.06, 0.28, wY)) * smoothstep(0.55, 0.85, sVert);
    sc *= 1.0 - max(jY, jX * 0.8) * 0.32 * jFade;
  }
#elif S_KIND == 5
  // terracotta tiles: every tile fired a little differently; a few replaced, a few blackened, lichen in the damp
  #ifdef USE_MAP
  vec2 sId = floor(vMapUv * vec2(4.0, 3.0));
  float sTa = sH(vec3(sId, sSeed * 13.0)), sTb = sH(vec3(sId + 17.0, sSeed * 5.0 + 3.0));
  sc *= 0.78 + 0.4 * sTa;
  sc = mix(sc, sc * vec3(1.16, 0.86, 0.7), step(0.84, sTb) * 0.7);
  sc = mix(sc, sc * vec3(0.52, 0.5, 0.5), step(0.95, sTb) * 0.8);
  #endif
  sc *= 0.86 + 0.24 * sBig;
  sc = mix(sc, sc * vec3(0.78, 0.84, 0.6), smoothstep(0.6, 0.8, sF(sq * 0.55 + 9.0)) * 0.55);
#elif S_KIND == 6
  // thatch: silvered by the weather in patches, moss where it stays damp
  sc *= 0.8 + 0.32 * sBig;
  float sAge = smoothstep(0.42, 0.8, sF(sq * 0.45 + 2.0));
  sc = mix(sc, vec3(dot(sc, vec3(0.33))) * vec3(0.95, 0.92, 0.86), sAge * 0.55);
  sc = mix(sc, sc * vec3(0.7, 0.85, 0.5), smoothstep(0.66, 0.82, sF(sq * 0.9 + 6.0)) * sUp * 0.5);
#elif S_KIND == 7
  // timber: weathered silver-grey where exposed, darker with age in the grain
  float sGrey = smoothstep(0.38, 0.8, sF(sq * 0.6)) * 0.5;
  sc = mix(sc, vec3(dot(sc, vec3(0.3, 0.36, 0.34))) * vec3(1.0, 0.97, 0.93), sGrey);
  sc *= 0.82 + 0.28 * sMid;
#endif
#ifdef S_SKIRT
  // the foot of every wall: rising damp, rain splash and dust from the street
  float sY = vSLoc.y + (sN(sq * 1.9) - 0.5) * 0.4;
  float sSk = (1.0 - smoothstep(0.0, 1.15, sY)) * (0.4 + 0.6 * sVert);
  sc = mix(sc, sc * vec3(0.52, 0.44, 0.36), sSk * float(S_SKIRT));
#endif
  diffuseColor.rgb = sc;
}
`;

/** Patch a standard material's shader with the weathering layer of class `kind`. */
function detailCompile(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + DETAIL_VS_PARS)
    .replace('#include <project_vertex>', '#include <project_vertex>\n' + DETAIL_VS);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + DETAIL_FS_PARS)
    .replace('#include <lights_physical_fragment>', DETAIL_FS + '\n#include <lights_physical_fragment>');
}

export function createMats(engine) {
  const cache = new Map();
  // adopt the library's own pattern sizes when it is present (must happen before any model is generated)
  const info = engine && engine.materials && engine.materials.info;
  if (info) for (const k of Object.keys(LIB)) {
    let i = null; try { i = info(LIB[k][0]); } catch { i = null; }
    if (i && i.tile > 0) TILE[k] = i.tile;
    if (i && Number.isFinite(i.color)) { const c = new THREE.Color(i.color); MEAN[k] = [Math.max(0.02, c.r), Math.max(0.02, c.g), Math.max(0.02, c.b)]; }
  }
  const own = {
    // window panes and door slits: near-black by day, warm lamplight at night (vertex colour = per-window brightness)
    win: new THREE.MeshBasicMaterial({ vertexColors: true }),
    // open fire, embers, forge mouths, braziers: always burning
    fire: new THREE.MeshBasicMaterial({ vertexColors: true }),
    // aether light: crystal cores, lamp orbs, rune lines
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    // god sigils carved into monuments (vertex colour = the god's aura)
    sigil: new THREE.MeshBasicMaterial({ vertexColors: true }),
    // shafts and membranes of light
    beam: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    // the lighthouse beam: only at night
    beamN: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    // still water in basins, pools and wells
    water: new THREE.MeshStandardMaterial({ color: 0x1b4f5c, roughness: 0.06, metalness: 0.35, vertexColors: true }),
  };
  // twins of the self-lit materials for the batched (BatchedMesh) draws: a material shared between batched and plain
  // meshes would make three.js switch shader programs back and forth inside every frame
  const ownB = {};
  for (const k of Object.keys(own)) { ownB[k] = own[k].clone(); ownB[k].name = 'structures-batched:' + k; }
  for (const m of [...Object.values(own), ...Object.values(ownB)]) { m.fog = true; setup(engine, m); }
  own.beam.fog = false; own.beamN.fog = false; ownB.beam.fog = false; ownB.beamN.fog = false;

  /**
   * Material for a key. `ds` → double-sided variant (construction sites show the inside of cut walls).
   * `batched` → the twin used only by the pooled BatchedMesh draws (same look, its own shader program variant).
   */
  function get(key, ds = false, batched = false) {
    if (own[key]) return batched ? ownB[key] : own[key];
    const id = ds ? key + '/ds' : batched ? key + '/b' : key;
    let m = cache.get(id);
    if (!m) {
      const lib = LIB[key] || LIB.ashlar;
      // envMapIntensity 0.999 only makes the library hand out a separate (otherwise identical) material instance
      m = mat(engine, lib[0], ds ? { vertexColors: true, side: THREE.DoubleSide } : batched ? { vertexColors: true, envMapIntensity: 0.999 } : { vertexColors: true });
      const kind = DETAIL[key];
      if (kind && m && m.isMeshStandardMaterial) { m = detailed(m, kind, ds || batched ? SKIRT[kind] : 0, id); owned.push(m); }
      cache.set(id, m);
    }
    return m;
  }
  /**
   * Our own copy of a library surface (same maps, colour and finish) carrying the weathering layer. The library's
   * instance is left untouched; the copy goes through the engine's setup like the library's own materials.
   */
  function detailed(src, kind, skirt, id) {
    const m = src.clone();
    m.userData = {}; m.defines = { STANDARD: '', S_KIND: kind };
    if (skirt > 0) m.defines.S_SKIRT = skirt.toFixed(2);
    m.name = 'structures:' + id;
    m.onBeforeCompile = detailCompile;
    m.customProgramCacheKey = () => 'eooStructDetail' + kind + (skirt > 0 ? 's' : '');
    if (engine && engine.setupMaterial) engine.setupMaterial(m, { surface: 1 }); else setup(engine, m);
    return m;
  }
  const owned = [];

  /** Per-frame: drive the self-lit materials. night 0..1, t real seconds. */
  function update(night, t) {
    const n = Math.max(0, Math.min(1, night));
    const lamp = n * n * (3 - 2 * n);
    const fl = 0.86 + 0.09 * Math.sin(t * 11.3) + 0.05 * Math.sin(t * 23.7 + 1.3);
    own.win.color.setRGB(0.035 + 2.6 * lamp * (0.94 + 0.06 * Math.sin(t * 7.1)), 0.03 + 1.55 * lamp, 0.028 + 0.55 * lamp);
    own.fire.color.setRGB(3.4 * fl, 1.25 * fl * fl, 0.22 * fl);
    const pulse = 0.82 + 0.18 * Math.sin(t * 1.7);
    const g = (0.75 + 1.35 * lamp) * pulse;
    own.glow.color.setRGB(g, g, g);
    const sg = (0.55 + 1.1 * lamp) * (0.8 + 0.2 * Math.sin(t * 0.9));
    own.sigil.color.setRGB(sg, sg, sg);
    own.beam.opacity = (0.16 + 0.3 * lamp) * (0.9 + 0.1 * Math.sin(t * 2.3));
    own.beamN.opacity = 0.045 * lamp;
    for (const k in ownB) { ownB[k].color.copy(own[k].color); ownB[k].opacity = own[k].opacity; }
  }
  update(0, 0);

  function dispose() { for (const m of [...Object.values(own), ...Object.values(ownB), ...owned]) m.dispose(); owned.length = 0; cache.clear(); }
  return { get, update, dispose, own };
}
