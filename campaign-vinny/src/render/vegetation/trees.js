// TREES — up to ~18k trees from state.world.trees drawn with a handful of InstancedMeshes.
//
// Three levels of detail per species (see treeModels.js). Which LOD a tree shows is decided PER TREE ON THE GPU: every
// LOD mesh carries a distance band (uVegBand) and collapses instances outside it, so the hand-over is exact and free.
//   far   trees of every 64 m cell in view beyond the mid band (thinned with distance on the lower presets)
//   mid   trees of the 64 m cells within the mid band that are in view (or close enough to cast shadows into view)
//   near  trees of the cells around the camera
// The CPU only gathers candidate cells when the camera has moved a few metres or the set of visible cells changed;
// nothing is done per tree per frame, and nothing outside the view is ever sent to the GPU.
//
// Changes are picked up three ways: 'world:treesChanged' / world.treeVersion (full diff, in place when only fields
// changed, otherwise a rebuild that takes a few ms for 18k trees), a rolling scan of ~1500 trees per frame (catches
// state/scale edits nobody announced, e.g. saplings growing), and 'world:heightChanged' rects / sea level moves.
import * as THREE from 'three';
import { heightAt, WORLD } from '../../sim/world.js';
import { KINDS, buildTreeModel, buildStump, buildFarShadow, buildFarCrown, FAR_CROWN_SEG_LOW, TREE_INFO } from './treeModels.js';
import { makeLeafTexture } from './leafTextures.js';
import { hash1 } from './geo.js';

const CELL = 64, NC = Math.ceil(WORLD.SIZE / CELL), HALF = WORLD.HALF;
const RS_ALIVE = 0, RS_BURNING = 1, RS_SNAG = 2, RS_STUMP = 3, RS_HIDDEN = 4, RS_DROWNED = 5;
const KIND_INDEX = Object.fromEntries(KINDS.map((k, i) => [k, i]));
const LEAN = [0.05, 0.035, 0.1, 0.012, 0.07, 0.05, 0.04, 0.08, 0.06]; // random lean per species (shear of the up axis)
const K_OAK = KIND_INDEX.oak, K_PINE = KIND_INDEX.pine, K_OLIVE = KIND_INDEX.olive, K_CYPRESS = KIND_INDEX.cypress, K_PALM = KIND_INDEX.palm;
const K_PLANE = KIND_INDEX.plane, K_FIG = KIND_INDEX.fig, K_SHRUB = KIND_INDEX.shrub;

/**
 * The species drawn for a simulation tree. The sim knows six kinds and puts palms on most low ground in the south,
 * which made every coastal town a palm oasis. The Aegean look wants olive, cypress, plane, fig, pine and flowering
 * shrubs, with palms only now and then right on a warm shore, so the renderer substitutes (deterministically per tree
 * id, from the tree's height above the sea and the ground's fertility). Pure: exported for tests.
 * @param {number} simKind index into KINDS of the sim's kind · @param {number} id tree id
 * @param {number} above height above the sea (m) · @param {number} fert fertility 0..1
 * @param {boolean} [lite] low preset: no render-only species (plane, fig, shrub) · @returns {number} index into KINDS
 */
export function renderKindFor(simKind, id, above, fert, lite = false) {
  const r = hash1(id, 21), r2 = hash1(id, 23);
  if (lite) {
    // the low preset keeps to the six sim species (fewer draw calls): palms still give way to olives and cypresses
    if (simKind === K_PALM && !(above < 2.6 && r < 0.22)) return r2 < 0.6 ? K_OLIVE : r2 < 0.85 ? K_CYPRESS : K_PINE;
    return simKind;
  }
  if (simKind === K_PALM) {
    if (above < 2.6 && r < 0.22) return K_PALM;                    // the odd date palm on the beach
    return r2 < 0.42 ? K_OLIVE : r2 < 0.6 ? K_FIG : r2 < 0.8 ? K_SHRUB : r2 < 0.94 ? K_CYPRESS : K_PINE;
  }
  if (simKind === K_OAK && above < 70) {
    if (fert > 0.5 && r < 0.3) return K_PLANE;                     // planes by water and in the valleys
    if (r > 0.3 && r < 0.42) return K_FIG;
    if (r > 0.42 && r < 0.5) return K_SHRUB;
  }
  if (simKind === K_OLIVE && above < 50) {
    if (r < 0.1) return K_FIG;
    if (r < 0.16) return K_SHRUB;
  }
  return simKind;
}
const HEIGHTS = KINDS.map((k) => TREE_INFO[k].height);

// ── the 'low' preset's distant crowns ──
// At 'low' the high divine views (1400 m and more over the city, the island in view) show ~4000 crowns: a fifth of the
// 0.5 M-triangle frame. Beyond CROWN_THIN[0] m the share of crowns drawn eases down to CROWN_THIN[2] of what the far
// thinning keeps, at CROWN_THIN[1] m; the crowns kept grow to cover the canopy the others left (area kept, so a wood
// stays a wood, not a sprinkle), and a crown near its own threshold shrinks away instead of popping (crownFadeScale).
// Other presets keep every crown (their budgets have the room).
export const CROWN_THIN = { low: [650, 1600, 0.5] };
const CROWN_FADE = 0.15;      // share of a crown's keep threshold over which it shrinks to nothing
const CROWN_GROW_MAX = 1.4;   // widest a kept crown grows (canopy area kept up to a keep share of 1 / 1.4²)
/** Share (0..1) of the far-thinned crowns kept at distance d (m) for thinning [start, end, min]; 1 without one. Pure. */
export function crownKeep(d, thin) {
  if (!thin || !(d > thin[0])) return 1;
  const t = Math.min(1, (d - thin[0]) / Math.max(1, thin[1] - thin[0])), e = t * t * (3 - 2 * t);
  return 1 + (thin[2] - 1) * e;
}
/** Scale of a crown whose hash `frac` (0..1) is kept below `keep`: 1 well inside, falling to 0 at the threshold. Pure. */
export function crownFadeScale(frac, keep) {
  if (!(keep > 0) || frac >= keep) return 0;
  const t = Math.min(1, (keep - frac) / (keep * CROWN_FADE));
  return t * t * (3 - 2 * t);
}
/** How much wider a kept crown is drawn when only `share` (0..1] of the crowns stay: canopy area kept, capped. Pure. */
export function crownGrow(share) { return share >= 1 ? 1 : Math.min(CROWN_GROW_MAX, 1 / Math.sqrt(Math.max(share, 1e-3))); }
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// seasonal leaf looks: [hueA, hueB, recolour amount, per-tree spread, leaf drop]  (season 0 spring · 1 summer · 2 autumn · 3 winter)
const SEASONS = {
  oak: [[0x6c8c3a, 0x627f3c, 0.28, 0.2, 0], [0x5d7f38, 0x55793a, 0.06, 0.1, 0], [0xcf9a2a, 0xa2461c, 0.82, 0.5, 0.1], [0x6b5a45, 0x57483a, 0.9, 0.2, 0.37]],
  olive: [[0x8a966a, 0x8a966a, 0.1, 0.1, 0], [0x7d8a63, 0x7d8a63, 0, 0, 0], [0x7d8a63, 0x7d8a63, 0, 0, 0], [0x70795d, 0x70795d, 0.2, 0.1, 0.03]],
  pine: [[0x55763a, 0x55763a, 0.12, 0.1, 0], [0x44632f, 0x44632f, 0, 0, 0], [0x44632f, 0x44632f, 0, 0, 0], [0x3a5430, 0x3a5430, 0.15, 0.1, 0]],
  cypress: [[0x314c26, 0x314c26, 0, 0, 0], [0x314c26, 0x314c26, 0, 0, 0], [0x314c26, 0x314c26, 0, 0, 0], [0x314c26, 0x314c26, 0, 0, 0]],
  palm: [[0x55782f, 0x55782f, 0, 0, 0], [0x55782f, 0x55782f, 0, 0, 0], [0x6a7a34, 0x6a7a34, 0.15, 0.1, 0], [0x6a7a34, 0x6a7a34, 0.2, 0.1, 0]],
  plane: [[0x6e9040, 0x6a8a3e, 0.28, 0.2, 0], [0x5f8040, 0x5a7a3c, 0.06, 0.1, 0], [0xc9a23a, 0x9a6a2a, 0.8, 0.5, 0.08], [0x6b5a45, 0x57483a, 0.9, 0.2, 0.4]],
  fig: [[0x55743a, 0x55743a, 0.2, 0.1, 0], [0x465e2e, 0x465e2e, 0.1, 0.1, 0], [0x8a8a34, 0x6a6a2a, 0.45, 0.4, 0.06], [0x5a5a40, 0x4c4a38, 0.8, 0.2, 0.45]],
  shrub: [[0x4a6a30, 0x4a6a30, 0.08, 0.1, 0], [0x3e5a2c, 0x3e5a2c, 0, 0.1, 0], [0x3e5a2c, 0x46562c, 0.1, 0.2, 0], [0x3a4c2c, 0x3a4c2c, 0.15, 0.1, 0.02]],
  bush: [[0x5f7f3a, 0x6c8640, 0.28, 0.3, 0], [0x5d7f38, 0x6a7a40, 0.1, 0.3, 0], [0x9a8a3a, 0x8a5a2a, 0.5, 0.6, 0.04], [0x5d5a40, 0x4c4a38, 0.6, 0.3, 0.16]],
};
const DRY = new THREE.Color(0xa3924e);

export function createTrees(game, engine, mats) {
  const group = new THREE.Group();
  group.name = 'trees';
  (engine.groups && engine.groups.world ? engine.groups.world : engine.scene).add(group);
  const maxAniso = engine.renderer && engine.renderer.capabilities ? Math.min(8, engine.renderer.capabilities.getMaxAnisotropy()) : 1;

  // LOD bands (uniform objects shared by every material of that LOD)
  const bands = {
    near: { value: new THREE.Vector4(0, 90, 1, 1e9) },
    mid: { value: new THREE.Vector4(90, 500, 1, 1e9) },
    far: { value: new THREE.Vector4(500, 1e9, 1, 700) },
  };
  const cfg = { nearEnd: 90, farStart: 500, margin: 12, shadowKeep: 140, stumpEnd: 420, sig: '', split: 1e9, lite: false, crownStart: 1e9, crownAt: 1e9, midCoarse: false, crownThin: null };

  // ── models, textures, materials (built once) ──
  const textures = {};
  const kinds = KINDS.map((kind) => {
    const model = buildTreeModel(kind);
    const crystal = kind === 'crystal';
    if (!crystal) textures[kind] = makeLeafTexture(kind, maxAniso);
    const mk = (band) => ({
      bark: crystal ? mats.crystal(band, true) : mats.bark(band),
      leaf: crystal ? mats.crystal(band, false) : mats.leaf(band, kind, textures[kind]),
      barkDepth: mats.depth(band, null, null),
      leafDepth: mats.depth(band, kind, crystal ? null : textures[kind]),
    });
    // the crown that stands in for the far model in the shadow maps and beyond cfg.crownStart: the mean colour of the
    // leaf texture (linear), a shade darker for the gaps between the far model's cards
    const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const avg = !crystal && textures[kind] && textures[kind].userData.avgSRGB;
    const crown = buildFarShadow(model.far, avg ? avg.map((c) => lin(c) * 0.62) : [0.04, 0.065, 0.025]); // as dark as the foliage's self-shaded mass
    // what the most distant trees show on screen: a shaded cap with a leafy, alpha-cut rim and a trunk (treeModels.js)
    const crownRgb = avg ? avg.map((c) => lin(c) * 0.8) : [0.05, 0.08, 0.035];
    const crownView = crystal ? null : buildFarCrown(model.far, crownRgb, kind);
    // the 'low' preset's lighter crown (18 triangles instead of 24)
    const crownViewLow = crystal ? null : buildFarCrown(model.far, crownRgb, kind, FAR_CROWN_SEG_LOW);
    return {
      kind, model, count: 0, cap: 0, crown, crownView, crownViewLow, crowns: !crystal,
      matNear: mk(bands.near), matMid: mk(bands.mid),
      matFar: crystal ? mats.crystalFar(bands.far) : mats.leaf(bands.far, kind, textures[kind]),
      farDepth: mats.depth(bands.far, kind, crystal ? null : textures[kind]),
      near: null, mid: null, far: null, far2: null, far3: null,
    };
  });
  const stumpGeo = buildStump();
  // stumps use their own band so they can be drawn out to the mid range with one mesh
  const stump = { mat: null, inst: null, mesh: null, cap: 0, count: 0, band: { value: new THREE.Vector4(0, 420, 1, 1e9) } };
  stump.mat = mats.bark(stump.band);

  // ── per-tree arrays ──
  let n = 0, capTrees = 0;
  let X, Y, Z, SC, RND, KIND, SK, ST, RS, ID, M, A;
  const cellStart = new Int32Array(NC * NC + 1), cellFill = new Int32Array(NC * NC), cellY = new Float32Array(NC * NC);
  let cellItems = new Int32Array(0), cellOf = new Int32Array(0);
  let maxTreeY = 0;
  let world = null, treeVersion = -1, seaApplied = 0;
  let structuralDirty = true, diffDirty = false, lodDirty = true, rebuildCooldown = 0, scanCursor = 0;
  const lastFill = new THREE.Vector3(1e9, 1e9, 1e9);
  let lastSig = 0;
  const pendingRects = [];
  const stats = { trees: 0, near: 0, mid: 0, far: 0, crowns: 0, stumps: 0, rebuildMs: 0, fillMs: 0, rebuilds: 0, fills: 0 };
  const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);

  function ensureTreeCapacity(count) {
    if (count <= capTrees) return;
    capTrees = Math.ceil(count * 1.3) + 256;
    const grow = (Old, Type, per) => { const a = new Type(capTrees * per); if (Old) a.set(Old.subarray(0, Math.min(Old.length, a.length))); return a; };
    X = grow(X, Float32Array, 1); Y = grow(Y, Float32Array, 1); Z = grow(Z, Float32Array, 1); SC = grow(SC, Float32Array, 1); RND = grow(RND, Float32Array, 1);
    KIND = grow(KIND, Uint8Array, 1); SK = grow(SK, Uint8Array, 1); ST = grow(ST, Uint8Array, 1); RS = grow(RS, Uint8Array, 1); ID = grow(ID, Float64Array, 1);
    M = grow(M, Float32Array, 16); A = grow(A, Float32Array, 4);
    cellItems = new Int32Array(capTrees); cellOf = new Int32Array(capTrees);
  }

  function makeInst(capacity) {
    const im = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
    const ia = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    im.setUsage(THREE.DynamicDrawUsage); ia.setUsage(THREE.DynamicDrawUsage);
    return { im, ia };
  }
  function makeMesh(geometry, material, inst, depthMat) {
    // a shallow geometry: shares the model's vertex buffers, owns only the per-instance attribute
    const g = new THREE.BufferGeometry();
    for (const name in geometry.attributes) g.setAttribute(name, geometry.attributes[name]);
    g.setIndex(geometry.index);
    g.boundingSphere = geometry.boundingSphere; g.boundingBox = geometry.boundingBox;
    g.setAttribute('aInst', inst.ia);
    const mesh = new THREE.InstancedMesh(g, material, 0);
    mesh.instanceMatrix = inst.im;
    mesh.count = 0;
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true; mesh.castShadow = true;
    if (depthMat) mesh.customDepthMaterial = depthMat;
    mesh.visible = false;
    group.add(mesh);
    return mesh;
  }
  function disposeMesh(mesh) {
    if (!mesh) return;
    group.remove(mesh);
    // release only what the shallow geometry owns (aInst); the model's vertex buffers are shared and stay alive
    for (const name of Object.keys(mesh.geometry.attributes)) if (name !== 'aInst') mesh.geometry.deleteAttribute(name);
    mesh.geometry.setIndex(null);
    mesh.geometry.dispose();
    mesh.dispose();
  }
  function allocKind(K, capacity) {
    for (const lod of ['near', 'mid', 'far', 'far2', 'far3']) if (K[lod]) { disposeMesh(K[lod].bark); disposeMesh(K[lod].leaf); disposeMesh(K[lod].mesh); disposeMesh(K[lod].shadow); }
    K.cap = capacity;
    const mk = (model, m) => {
      const inst = makeInst(capacity);
      return { inst, bark: makeMesh(model.bark, m.bark, inst, m.barkDepth), leaf: makeMesh(model.leaf, m.leaf, inst, m.leafDepth), count: 0 };
    };
    K.near = mk(K.model.near, K.matNear);
    K.mid = mk(K.model.mid, K.matMid);
    // past the first cascade, mid trees throw the far model's shadow (same instances, the mid band's depth material)
    K.mid.shadow = makeMesh(K.model.far, K.matMid.leaf, K.mid.inst, K.matMid.leafDepth);
    // far trees: the far model on screen; in the shadow maps a 12-triangle crown (model.farShadow) drawn from the same
    // instances by a mesh that is visible only while the shadow maps render (shadowCull → shadowRestore)
    const inst = makeInst(capacity);
    K.far = { inst, mesh: makeMesh(K.model.far, K.matFar, inst, K.farDepth), shadow: makeMesh(K.crown, K.matFar, inst, K.farDepth), count: 0 };
    // far trees beyond the first shadow cascade's reach go in a second bucket, so that cascade never draws them
    const inst2 = makeInst(capacity);
    K.far2 = { inst: inst2, mesh: makeMesh(K.model.far, K.matFar, inst2, K.farDepth), shadow: makeMesh(K.crown, K.matFar, inst2, K.farDepth), count: 0 };
    K.far.mesh.castShadow = K.far2.mesh.castShadow = false;
    // the most distant trees (beyond cfg.crownStart) are drawn as a crown (model.crownView: a shaded cap, a leafy rim and a
    // stem, ~24 triangles); in the shadow maps they cast the 12-triangle crown, like the far buckets
    const inst3 = makeInst(capacity), g3 = crownGeo(K);
    K.far3 = { inst: inst3, geo: g3, mesh: makeMesh(g3, K.matFar, inst3, K.farDepth), shadow: makeMesh(K.crown, K.matFar, inst3, K.farDepth), count: 0 };
    K.far3.mesh.castShadow = false;
    applyShadowFlags();
  }
  /** The crown model drawn on screen beyond cfg.crownStart: the lighter one at 'low'. */
  function crownGeo(K) { return (cfg.lite && K.crownViewLow) || K.crownView || K.crown; }
  /** After a preset change: swap the far3 crowns' drawn model (same instances). */
  function swapCrowns() {
    for (const K of kinds) {
      if (!K.far3 || K.far3.geo === crownGeo(K)) continue;
      const vis = K.far3.mesh.visible, count = K.far3.mesh.count;
      disposeMesh(K.far3.mesh);
      K.far3.geo = crownGeo(K);
      K.far3.mesh = makeMesh(K.far3.geo, K.matFar, K.far3.inst, K.farDepth);
      K.far3.mesh.castShadow = false; K.far3.mesh.count = count; K.far3.mesh.visible = vis;
    }
  }
  function allocStumps(capacity) {
    if (stump.mesh) disposeMesh(stump.mesh);
    stump.cap = capacity;
    stump.inst = makeInst(capacity);
    stump.mesh = makeMesh(stumpGeo, stump.mat, stump.inst, null);
    stump.mesh.castShadow = false;
  }

  function applyShadowFlags() {
    const name = (engine.quality && engine.quality.name) || 'medium';
    // low keeps its budget (the terrain darkens the forest floor under the tree mask instead); from medium up every LOD
    // casts, so trees seen from the divine height stand on their shadows instead of floating
    const midCast = name !== 'low', farCast = name !== 'low';
    for (const K of kinds) {
      if (!K.near) continue;
      K.near.bark.castShadow = K.near.leaf.castShadow = true;
      K.mid.bark.castShadow = K.mid.leaf.castShadow = K.mid.shadow.castShadow = midCast;
      K.far.shadow.castShadow = farCast; K.far2.shadow.castShadow = farCast; K.far3.shadow.castShadow = farCast;
    }
  }

  /** Read engine.quality → LOD distances. Returns true when something changed. */
  function readQuality() {
    const q = engine.quality || {};
    const name = q.name || 'medium';
    const bias = clamp(Number(q.lodBias) || 1, 0.4, 3), dens = clamp(q.treeDensity === undefined ? 1 : Number(q.treeDensity) || 0, 0.2, 2);
    const sig = name + '|' + bias + '|' + dens;
    if (sig === cfg.sig) return false;
    cfg.sig = sig;
    const lite = name === 'low';
    if (lite !== cfg.lite) { cfg.lite = lite; structuralDirty = true; swapCrowns(); } // the species mix differs: rebuild
    const base = { low: [36, 230], medium: [58, 350], high: [88, 500], ultra: [125, 680] }[name] || [58, 350];
    const k = bias * clamp(dens, 0.6, 1.25);
    // floors: the simplified models are not meant to be seen from a few metres, whatever the preset
    cfg.nearEnd = Math.max(30, base[0] * k); cfg.farStart = Math.max(130, base[1] * k);
    cfg.stumpEnd = Math.min(cfg.farStart, 420);
    cfg.shadowKeep = cfg.nearEnd + 70;
    bands.near.value.set(0, cfg.nearEnd, 1, 1e9);
    bands.mid.value.set(cfg.nearEnd, cfg.farStart, 1, 1e9);
    // far thinning: the share kept eases from 1 at .w to .z at twice that ('low' thins sooner and further: the forest
    // floor's darkening under the tree mask keeps woods reading as woods)
    bands.far.value.set(cfg.farStart, 1e9, lite ? 0.33 : clamp(dens, 0.3, 1), (lite ? 360 : 650) * bias);
    // 'medium': the mid-distance trees cast their far model's shadow in every cascade (the mid model only at 'high' up)
    cfg.midCoarse = name === 'medium';
    cfg.crownStart = Math.max(cfg.farStart + 100, { low: 330, medium: 560, high: 900, ultra: 1500 }[name] || 560);
    cfg.crownThin = CROWN_THIN[name] || null;
    stump.band.value.set(0, cfg.stumpEnd, 1, 1e9);
    applyShadowFlags();
    lodDirty = true;
    return true;
  }

  // ── per-tree derived data ──
  function renderState(i, sea) {
    let rs = ST[i] > 3 ? 0 : ST[i];
    const depth = sea - Y[i];
    if (depth > 0.5) {
      if (rs === RS_STUMP || depth > HEIGHTS[KIND[i]] * SC[i] * 0.75) rs = RS_HIDDEN;
      else if (rs === RS_ALIVE || rs === RS_BURNING) rs = RS_DROWNED;
    }
    return rs;
  }
  function writeTree(i) {
    const o = i * 16, a = i * 4, rs = RS[i], r = RND[i], id = ID[i] | 0;
    for (let k = 0; k < 16; k++) M[o + k] = 0;
    M[o + 12] = X[i]; M[o + 13] = Y[i]; M[o + 14] = Z[i]; M[o + 15] = 1;
    A[a] = r; A[a + 1] = 0; A[a + 2] = 0; A[a + 3] = 0;
    if (rs === RS_HIDDEN || rs === RS_STUMP) return;
    const s = SC[i] * (0.86 + 0.28 * hash1(id, 7)), sy = s * (0.9 + 0.22 * hash1(id, 13));
    const rot = r * 6.2831853, c = Math.cos(rot), sn = Math.sin(rot), lean = LEAN[KIND[i]];
    M[o] = c * s; M[o + 2] = -sn * s;
    M[o + 4] = (hash1(id, 3) - 0.5) * 2 * lean * sy; M[o + 5] = sy; M[o + 6] = (hash1(id, 5) - 0.5) * 2 * lean * sy;
    M[o + 8] = sn * s; M[o + 10] = c * s;
    if (rs === RS_ALIVE) A[a + 1] = 1;
    else if (rs === RS_BURNING) { A[a + 1] = 0.45; A[a + 2] = 0.72; A[a + 3] = 1; }
    else if (rs === RS_SNAG) { A[a + 2] = 1; }
    else if (rs === RS_DROWNED) { A[a + 2] = 0.4; }
  }
  const fertility = (w, x, z) => {
    const F = w.fertility, G = w.grid;
    if (!F || !G) return 0.5;
    const ix = clamp(Math.round((x + HALF) / w.cell), 0, G - 1), iz = clamp(Math.round((z + HALF) / w.cell), 0, G - 1);
    const f = F[iz * G + ix];
    return f === f ? f : 0.5;
  };
  const cellIndexOf = (x, z) => clamp(Math.floor((z + HALF) / CELL), 0, NC - 1) * NC + clamp(Math.floor((x + HALF) / CELL), 0, NC - 1);

  // ── full rebuild from state ──
  function rebuild() {
    const t0 = now();
    world = game.state.world;
    const trees = world.trees || [];
    treeVersion = world.treeVersion; seaApplied = world.seaLevel;
    n = trees.length;
    ensureTreeCapacity(n);
    for (const K of kinds) K.count = 0;
    cellFill.fill(0);
    maxTreeY = -1e9;
    let stumps = 0;
    for (let i = 0; i < n; i++) {
      const t = trees[i];
      const sk = KIND_INDEX[t.kind] ?? 0;
      const x = +t.x || 0, z = +t.z || 0;
      X[i] = x; Z[i] = z; Y[i] = heightAt(world, x, z);
      const k = renderKindFor(sk, t.id | 0, Y[i] - (world.seaLevel || 0), fertility(world, x, z), cfg.lite);
      SC[i] = clamp(+t.scale || 1, 0.05, 4); KIND[i] = k; SK[i] = sk; ST[i] = t.state | 0; ID[i] = t.id;
      RND[i] = hash1(t.id | 0, 1);
      RS[i] = renderState(i, seaApplied);
      if (RS[i] === RS_STUMP) stumps++;
      kinds[k].count++;
      const c = cellIndexOf(x, z);
      cellOf[i] = c; cellFill[c]++;
      if (Y[i] > maxTreeY) maxTreeY = Y[i];
    }
    // counting sort of tree indices into cells
    let acc = 0;
    for (let c = 0; c < NC * NC; c++) { cellStart[c] = acc; acc += cellFill[c]; cellFill[c] = 0; cellY[c] = 0; }
    cellStart[NC * NC] = acc;
    for (let i = 0; i < n; i++) { const c = cellOf[i]; cellItems[cellStart[c] + cellFill[c]++] = i; cellY[c] += Y[i]; }
    for (let c = 0; c < NC * NC; c++) if (cellFill[c]) cellY[c] /= cellFill[c];
    // GPU buffers
    for (const K of kinds) if (K.count > K.cap || !K.far) allocKind(K, Math.max(64, Math.ceil(K.count * 1.3) + 32));
    if (stumps > stump.cap || !stump.mesh) allocStumps(Math.max(64, Math.ceil(stumps * 1.5) + 64));
    for (let i = 0; i < n; i++) writeTree(i);
    structuralDirty = false; diffDirty = false; lodDirty = true; scanCursor = 0; pendingRects.length = 0;
    stats.trees = n; stats.rebuilds++; stats.rebuildMs = now() - t0;
  }

  /** Re-read one tree's mutable fields. Returns 2 if the array changed structurally, 1 if the tree changed in place, 0 otherwise. */
  function diffTree(i, t) {
    if (!t || t.id !== ID[i] || (KIND_INDEX[t.kind] ?? 0) !== SK[i] || t.x !== X[i] && Math.abs(t.x - X[i]) > 0.01 || t.z !== Z[i] && Math.abs(t.z - Z[i]) > 0.01) return 2;
    const st = t.state | 0, sc = clamp(+t.scale || 1, 0.05, 4);
    if (st === ST[i] && Math.abs(sc - SC[i]) < 0.012) return 0;
    const wasStump = RS[i] === RS_STUMP;
    ST[i] = st; SC[i] = sc;
    RS[i] = renderState(i, seaApplied);
    if (RS[i] === RS_STUMP && !wasStump) stumpsMayGrow = true;
    writeTree(i);
    lodDirty = true;
    return 1;
  }
  let stumpsMayGrow = false;
  function diffAll() {
    const trees = game.state.world.trees || [];
    if (trees.length !== n) { structuralDirty = true; return; }
    for (let i = 0; i < n; i++) if (diffTree(i, trees[i]) === 2) { structuralDirty = true; return; }
    diffDirty = false;
  }
  function rollingScan(budget) {
    const trees = game.state.world.trees || [];
    if (trees.length !== n) { structuralDirty = true; return; }
    for (let k = 0; k < budget && n > 0; k++) {
      if (scanCursor >= n) scanCursor = 0;
      if (diffTree(scanCursor, trees[scanCursor]) === 2) { structuralDirty = true; return; }
      scanCursor++;
    }
  }
  function ensureStumpCapacity() {
    if (!stumpsMayGrow) return;
    stumpsMayGrow = false;
    let stumps = 0;
    for (let i = 0; i < n; i++) if (RS[i] === RS_STUMP) stumps++;
    if (stumps > stump.cap) allocStumps(Math.ceil(stumps * 1.5) + 64);
  }

  function refreshRect(r) {
    const cx0 = clamp(Math.floor((r.x0 - 10 + HALF) / CELL), 0, NC - 1), cx1 = clamp(Math.floor((r.x1 + 10 + HALF) / CELL), 0, NC - 1);
    const cz0 = clamp(Math.floor((r.z0 - 10 + HALF) / CELL), 0, NC - 1), cz1 = clamp(Math.floor((r.z1 + 10 + HALF) / CELL), 0, NC - 1);
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      const c = cz * NC + cx;
      for (let j = cellStart[c]; j < cellStart[c + 1]; j++) {
        const i = cellItems[j], y = heightAt(world, X[i], Z[i]);
        if (Math.abs(y - Y[i]) < 0.02) continue;
        Y[i] = y; if (y > maxTreeY) maxTreeY = y;
        RS[i] = renderState(i, seaApplied);
        writeTree(i);
        lodDirty = true;
      }
    }
  }
  function refreshSea(sea) {
    seaApplied = sea;
    for (let i = 0; i < n; i++) {
      const rs = renderState(i, sea);
      if (rs !== RS[i]) { RS[i] = rs; writeTree(i); lodDirty = true; }
    }
  }

  // ── near / mid candidate gathering ──
  const sphere = new THREE.Sphere();
  function pushInst(L, cap, i) {
    if (L.count >= cap) return;
    const dm = L.inst.im.array, da = L.inst.ia.array, d = L.count * 16, o = i * 16, e = L.count * 4, a = i * 4;
    for (let k = 0; k < 16; k++) dm[d + k] = M[o + k];
    da[e] = A[a]; da[e + 1] = A[a + 1]; da[e + 2] = A[a + 2]; da[e + 3] = A[a + 3];
    L.count++;
  }
  /** pushInst with the crown's footprint (x, z axes) scaled by sxz and its height by sy. */
  function pushScaled(L, cap, i, sxz, sy) {
    if (L.count >= cap) return;
    const dm = L.inst.im.array, da = L.inst.ia.array, d = L.count * 16, o = i * 16, e = L.count * 4, a = i * 4;
    for (let k = 0; k < 3; k++) { dm[d + k] = M[o + k] * sxz; dm[d + 4 + k] = M[o + 4 + k] * sy; dm[d + 8 + k] = M[o + 8 + k] * sxz; }
    dm[d + 3] = M[o + 3]; dm[d + 7] = M[o + 7]; dm[d + 11] = M[o + 11];
    for (let k = 12; k < 16; k++) dm[d + k] = M[o + k];
    da[e] = A[a]; da[e + 1] = A[a + 1]; da[e + 2] = A[a + 2]; da[e + 3] = A[a + 3];
    L.count++;
  }
  function pushStump(i) {
    if (stump.count >= stump.cap) return;
    const dm = stump.inst.im.array, da = stump.inst.ia.array, d = stump.count * 16, e = stump.count * 4;
    const id = ID[i] | 0, s = SC[i] * kinds[KIND[i]].model.stumpR * (0.85 + 0.3 * hash1(id, 7)), rot = RND[i] * 6.2831853, c = Math.cos(rot) * s, sn = Math.sin(rot) * s;
    for (let k = 0; k < 16; k++) dm[d + k] = 0;
    dm[d] = c; dm[d + 2] = -sn; dm[d + 5] = s * (0.8 + 0.5 * hash1(id, 9)); dm[d + 8] = sn; dm[d + 10] = c;
    dm[d + 12] = X[i]; dm[d + 13] = Y[i]; dm[d + 14] = Z[i]; dm[d + 15] = 1;
    da[e] = RND[i]; da[e + 1] = 0; da[e + 2] = KIND[i] === 5 ? 0 : 0.05; da[e + 3] = 0;
    stump.count++;
  }
  function commit(L, meshes) {
    const im = L.inst.im, ia = L.inst.ia;
    if (L.count > 0) {
      im.clearUpdateRanges(); ia.clearUpdateRanges();
      im.addUpdateRange(0, L.count * 16); ia.addUpdateRange(0, L.count * 4);
      im.needsUpdate = true; ia.needsUpdate = true;
    }
    for (const m of meshes) { m.count = L.count; m.visible = L.count > 0; }
  }

  // per-cell view flags
  const V_RANGE = 1, V_VIEW = 2, V_FAR = 4;
  const cellFlag = new Uint8Array(NC * NC);
  function updateLod(cam, frustum) {
    const camX = cam.x, camY = cam.y, camZ = cam.z;
    const R = cfg.farStart + cfg.margin + 2, CR = CELL * 0.71;
    const farMin = cfg.farStart - cfg.margin, thinW = bands.far.value.w, keep = bands.far.value.z;
    // 1 · classify every cell that holds trees: within the near/mid range, in view, and/or showing its far models
    let sig = 7;
    if (n > 0) {
      for (let cz = 0; cz < NC; cz++) for (let cx = 0; cx < NC; cx++) {
        const c = cz * NC + cx;
        if (cellStart[c] === cellStart[c + 1]) continue;
        const ccx = (cx + 0.5) * CELL - HALF, ccz = (cz + 0.5) * CELL - HALF, cy = cellY[c] + 8;
        const dx = ccx - camX, dz = ccz - camZ, dy = cy - camY;
        const dh = Math.sqrt(dx * dx + dz * dz) - CR, d3 = Math.sqrt(dx * dx + dy * dy + dz * dz);
        let vis = 0;
        if (dh <= R && Math.abs(dy) <= R + 60) {
          vis = V_RANGE;
          if (dh <= cfg.shadowKeep) vis |= V_VIEW; // close enough to throw a shadow into view
        }
        if ((vis & V_VIEW) === 0 || d3 + CR + 40 > farMin) {
          // the frustum is last frame's: the margin grows with distance so a quick turn of the camera finds trees waiting
          sphere.center.set(ccx, cy, ccz); sphere.radius = CR + 30 + d3 * 0.07;
          if (frustum.intersectsSphere(sphere)) { if (vis & V_RANGE) vis |= V_VIEW; if (d3 + CR + 40 > farMin) vis |= V_FAR; }
        }
        cellFlag[c] = vis;
        if (vis) sig = (Math.imul(sig, 31) + c * 8 + vis) | 0;
      }
    }
    const moved = Math.abs(camX - lastFill.x) + Math.abs(camY - lastFill.y) + Math.abs(camZ - lastFill.z) > cfg.margin * 0.5;
    if (!lodDirty && sig === lastSig && !moved && Math.abs(splitWanted - cfg.split) < 1) return;
    const t0 = now();
    lodDirty = false; lastSig = sig; lastFill.set(camX, camY, camZ);
    for (const K of kinds) { if (K.near) { K.near.count = 0; K.mid.count = 0; K.far.count = 0; K.far2.count = 0; K.far3.count = 0; } }
    const split = cfg.split = splitWanted, crownAt = cfg.crownAt = cfg.crownStart;
    stump.count = 0;
    if (n > 0) {
      const nearMax = cfg.nearEnd + cfg.margin, midMin = cfg.nearEnd - cfg.margin, midMax = cfg.farStart + cfg.margin, stumpMax = cfg.stumpEnd + cfg.margin;
      const thin = keep < 0.999, crownThin = cfg.crownThin;
      for (let c = 0, nc = NC * NC; c < nc; c++) {
        if (cellStart[c] === cellStart[c + 1]) continue;
        const vis = cellFlag[c];
        if (!vis) continue;
        const inView = (vis & V_VIEW) !== 0, far = (vis & V_FAR) !== 0, inRange = (vis & V_RANGE) !== 0;
        for (let j = cellStart[c], e = cellStart[c + 1]; j < e; j++) {
          const i = cellItems[j], rs = RS[i];
          if (rs === RS_HIDDEN) continue;
          const dx = X[i] - camX, dy = Y[i] - camY, dz = Z[i] - camZ, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (rs === RS_STUMP) { if (inView && d < stumpMax) pushStump(i); continue; }
          const K = kinds[KIND[i]];
          if (inRange && d < nearMax) pushInst(K.near, K.cap, i);
          if (inView && d > midMin && d < midMax) pushInst(K.mid, K.cap, i);
          if (far && d > farMin) {
            // the same thinning the shader applies (share kept eases from 1 at uVegBand.w to uVegBand.z at twice that),
            // done here so a tree the shader would collapse is never submitted
            let kd = 1;
            const h = RND[i] * 57.31, frac = h - Math.floor(h);
            if (thin && d > thinW) {
              const t = Math.min(1, (d - thinW) / thinW);
              kd = 1 + (keep - 1) * t * t * (3 - 2 * t);
              if (frac > kd) continue;
            }
            if (d > crownAt && K.crowns) {
              // 'low': fewer, wider crowns far out (CROWN_THIN); one near its threshold shrinks away
              const share = crownThin ? crownKeep(d, crownThin) : 1;
              if (share < 1) {
                const kk = kd * share;
                if (frac > kk) continue;
                const f = crownFadeScale(frac, kk), g = crownGrow(share);
                pushScaled(K.far3, K.cap, i, f * g, f * Math.sqrt(g));
              } else pushInst(K.far3, K.cap, i);
            } else pushInst(d > split ? K.far2 : K.far, K.cap, i);
          }
        }
      }
    }
    let nearN = 0, midN = 0, farN = 0, crownN = 0;
    for (const K of kinds) {
      if (!K.near) continue;
      commit(K.near, [K.near.bark, K.near.leaf]); commit(K.mid, [K.mid.bark, K.mid.leaf]); commit(K.far, [K.far.mesh]); commit(K.far2, [K.far2.mesh]);
      commit(K.far3, [K.far3.mesh]);
      K.far.shadow.count = K.far.count; K.far2.shadow.count = K.far2.count; K.far3.shadow.count = K.far3.count; K.mid.shadow.count = K.mid.count; // their visibility belongs to the shadow cull
      nearN += K.near.count; midN += K.mid.count; farN += K.far.count + K.far2.count + K.far3.count; crownN += K.far3.count;
    }
    if (stump.mesh) commit(stump, [stump.mesh]);
    stats.near = nearN; stats.mid = midN; stats.far = farN; stats.crowns = crownN; stats.stumps = stump.count; stats.fills++; stats.fillMs = now() - t0;
  }

  // ── seasons ──
  const cur = {}; // kind → smoothed [amount, spread, drop]
  const tmpA = new THREE.Color(), tmpB = new THREE.Color();
  function updateSeason(rdt, snap) {
    const st = game.state;
    const season = clamp((st.time && st.time.season) | 0, 0, 3), drought = clamp((st.weather && st.weather.drought) || 0, 0, 1);
    const k = snap ? 1 : Math.min(1, rdt * 0.6);
    for (const kind in SEASONS) {
      const u = mats.seasonOf(kind), row = SEASONS[kind][season];
      tmpA.setHex(row[0]); tmpB.setHex(row[1]);
      let amount = row[2];
      const dry = drought * 0.55;
      if (dry > 0.01) { const f = dry / (dry + amount + 1e-4); tmpA.lerp(DRY, f); tmpB.lerp(DRY, f); amount = Math.max(amount, dry); }
      const a = u.uVegHueA.value, b = u.uVegHueB.value, s = u.uVegSeason.value;
      a.x += (tmpA.r - a.x) * k; a.y += (tmpA.g - a.y) * k; a.z += (tmpA.b - a.z) * k;
      b.x += (tmpB.r - b.x) * k; b.y += (tmpB.g - b.y) * k; b.z += (tmpB.b - b.z) * k;
      s.x += (amount - s.x) * k; s.y += (row[3] - s.y) * k; s.z += (row[4] + drought * 0.06 - s.z) * k;
      cur[kind] = s;
    }
  }

  // ── events ──
  const offs = [];
  const on = (name, fn) => { const off = game.events.on(name, fn); offs.push(typeof off === 'function' ? off : () => game.events.off && game.events.off(name, fn)); };
  on('world:treesChanged', () => { diffDirty = true; });
  on('world:heightChanged', (r) => {
    if (!r || !Number.isFinite(r.x0 + r.z0 + r.x1 + r.z1)) { pendingRects.length = 0; pendingRects.push({ x0: -HALF, z0: -HALF, x1: HALF, z1: HALF }); return; }
    if (pendingRects.length > 24) { pendingRects.length = 0; pendingRects.push({ x0: -HALF, z0: -HALF, x1: HALF, z1: HALF }); return; }
    pendingRects.push({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1 });
  });

  let seasonSnap = true, qualityTimer = 0;
  readQuality();

  // ── per-cascade shadow culling (called by lighting.js between the cascades' shadow renders) ──
  // Each cascade only draws the LOD meshes whose distance band overlaps the part of the view it covers, measured as
  // distance from the camera [lo, hi]. The instanced meshes are not frustum culled, so without this every cascade drew
  // every tree in view. splitWanted is the outer reach of the first cascade (quantised so it rarely changes).
  let splitWanted = 1e9;
  function setShadowSplit(reach) {
    // past the first cascade's reach (+ the cull pad, so far2 never draws into that cascade); quantised to 40 m
    const r = reach > 0 ? Math.max(cfg.farStart + 40, Math.ceil((reach + PAD + 2) / 40) * 40) : 1e9;
    if (Math.abs(r - splitWanted) >= 1) splitWanted = r;
  }
  const PAD = 25;
  function shadowCull(lo, hi, cs) {
    const coarse = !!cs && (cs.i > 0 || cfg.midCoarse);
    for (const K of kinds) {
      if (!K.near) continue;
      const n = lo <= cfg.nearEnd + PAD, m = lo <= cfg.farStart + PAD && hi >= cfg.nearEnd - PAD;
      const f = lo <= cfg.split + PAD && hi >= cfg.farStart - PAD, f2 = hi >= cfg.split - PAD;
      K.near.bark.visible = K.near.leaf.visible = n && K.near.count > 0;
      K.mid.bark.visible = K.mid.leaf.visible = m && !coarse && K.mid.count > 0;
      K.mid.shadow.visible = m && coarse && K.mid.count > 0 && K.mid.shadow.castShadow;
      K.far.shadow.visible = f && K.far.count > 0 && K.far.shadow.castShadow;
      K.far2.shadow.visible = f2 && K.far2.count > 0 && K.far2.shadow.castShadow;
      K.far3.shadow.visible = hi >= cfg.crownAt - PAD && K.far3.count > 0 && K.far3.shadow.castShadow;
    }
  }
  function shadowRestore() {
    for (const K of kinds) {
      if (!K.near) continue;
      K.near.bark.visible = K.near.leaf.visible = K.near.count > 0;
      K.mid.bark.visible = K.mid.leaf.visible = K.mid.count > 0;
      K.far.shadow.visible = K.far2.shadow.visible = K.far3.shadow.visible = K.mid.shadow.visible = false;
    }
  }

  return {
    group, stats, textures, bands, cfg,
    setShadowSplit, shadowCull, shadowRestore,
    /** @param {THREE.Vector3} cam main camera position  @param {THREE.Frustum} frustum */
    update(rdt, cam, frustum) {
      const st = game.state;
      if (!st || !st.world) return;
      qualityTimer -= rdt;
      if (qualityTimer <= 0) { qualityTimer = 0.5; readQuality(); }
      rebuildCooldown -= rdt;
      if (st.world !== world) structuralDirty = true;
      else if (st.world.treeVersion !== treeVersion) { treeVersion = st.world.treeVersion; diffDirty = true; }
      if (!structuralDirty && diffDirty) diffAll();
      if (!structuralDirty) rollingScan(1500);
      if (structuralDirty && (rebuildCooldown <= 0 || st.world !== world)) { rebuild(); rebuildCooldown = 0.2; seasonSnap = st.world !== world || seasonSnap; }
      if (st.world !== world) return;
      if (pendingRects.length) { for (const r of pendingRects) refreshRect(r); pendingRects.length = 0; }
      if (Math.abs(st.world.seaLevel - seaApplied) > 0.15) refreshSea(st.world.seaLevel);
      ensureStumpCapacity();
      updateSeason(rdt, seasonSnap); seasonSnap = false;
      updateLod(cam, frustum);
    },
    /** New state object: drop everything and rebuild on the next update. */
    reset() { structuralDirty = true; world = null; seasonSnap = true; rebuildCooldown = 0; },
    dispose() {
      for (const off of offs) off();
      for (const K of kinds) {
        for (const lod of ['near', 'mid', 'far', 'far2', 'far3']) if (K[lod]) { disposeMesh(K[lod].bark); disposeMesh(K[lod].leaf); disposeMesh(K[lod].mesh); disposeMesh(K[lod].shadow); }
        if (K.model._fs) K.model._fs.dispose();
        K.crown.dispose(); if (K.crownView) K.crownView.dispose(); if (K.crownViewLow) K.crownViewLow.dispose();
        for (const lod of ['near', 'mid']) for (const g of [K.model[lod].bark, K.model[lod].leaf]) g.dispose();
        K.model.far.dispose();
      }
      if (stump.mesh) disposeMesh(stump.mesh);
      stumpGeo.dispose();
      for (const k in textures) textures[k].dispose();
      (group.parent || engine.scene).remove(group);
    },
  };
}
