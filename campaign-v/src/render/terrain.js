// TERRAIN renderer (owner: terrain+sea).
//
// The 385 × 385 heightfield (state.world.height) drawn as 8 × 8 chunk meshes with frustum culling and distance LOD,
// shaded by a procedural PBR material (see terrain/material.js). The god sculpts the land every frame while a mouse
// button is held, so edits are PARTIAL: a 'world:heightChanged' rect only rewrites the touched vertices, texels of
// the field texture and chunk bounds (tens of microseconds for a typical brush).
//
// Returned object (also reachable through terrainOf(engine) from terrain/shared.js and as engine.terrain):
//   update(rdt, simDt), onStateReplaced()
//   heightTexture  { texture, map, size, worldSize, fullFloat }
//        texture: RGBA float DataTexture, one texel per heightfield vertex, bilinear, clamped
//                 R = height (m) · G = dh/dx · B = dh/dz (rise over run) · A = fertility 0..1
//                 → normal = normalize(vec3(-G, 1, -B))
//        map:     THREE.Vector4 — uv = worldXZ * map.x + map.y ;  map.z = one texel (1/385) ;  map.w = cell size (8 m)
//   maskTexture    { texture, map }   256² RGBA8 over the same square:  uv = worldXZ * map.x + map.y
//                 R = living tree cover · G = burnt/dead tree cover · B = water exposure (0 sheltered/inland … 1 open sea)
//   settlement     { texture, map, stats }  town mask (terrain/settle.js): R wall feet · G settled ground · B roads · A tree
//                 canopies, over a 1 km window round the town:  uv = worldXZ * map.x + map.yz  (map.w = 1 when in use)
//   material       the shared terrain material          group   the THREE.Group holding the chunk meshes
//   stats          { lastEditMs, edits, chunksTouched }  (cost of the most recent partial update, for profiling)
//
// Listens to: 'world:heightChanged' {x0,z0,x1,z1} · 'world:treesChanged' · 'world:seaLevel' · 'state:replaced' ·
// 'building:added' / 'building:removed' / 'roads:changed' (settlement mask; status changes are caught by a 1 s check) ·
// optional 'world:fertilityChanged' {x0,z0,x1,z1} (fertility is otherwise picked up by a rolling scan within ~0.5 s).
// Emits nothing.
import * as THREE from 'three';
import { WORLD } from '../sim/world.js';
import { setup } from './util.js';
import { createTerrainData } from './terrain/data.js';
import { createChunks, FLOOR_Y, shadowCasts } from './terrain/chunks.js';
import { createTerrainMaterial } from './terrain/material.js';
import { createSettlement } from './terrain/settle.js';
import { registerTerrain, qualityTier } from './terrain/shared.js';

const LOD_DETAIL = [0.6, 0.85, 1.0]; // LOD distance scale per tier when the preset has no lodBias
const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);

export function createTerrain(game, engine) {
  const renderer = engine.renderer;
  const data = createTerrainData(renderer);
  const settle = createSettlement();
  const tmat = createTerrainMaterial(data, renderer, settle);
  tmat.setQuality(qualityTier(engine));
  setup(engine, tmat.material);
  const chunks = createChunks(tmat.material);
  const group = new THREE.Group();
  group.name = 'terrain';
  group.add(chunks.group);

  // The abyssal plain: far below the deepest sea bed and reaching past the horizon, so neither a drained sea nor
  // the rim of the map can ever show a hole.
  const floorMat = setup(engine, new THREE.MeshStandardMaterial({ color: 0x0a1216, roughness: 1, metalness: 0 }));
  floorMat.name = 'abyss';
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), floorMat);
  floor.name = 'abyss';
  floor.scale.set(140000, 1, 140000);
  floor.position.y = FLOOR_Y;
  floor.frustumCulled = false;
  group.add(floor);
  (engine.groups && engine.groups.world ? engine.groups.world : engine.scene).add(group);

  let world = null;
  let tier = qualityTier(engine);
  let heightVersion = -1, treeVersion = -1, seaAtMask = 0;
  let treesDirty = false, exposureDirty = false, maskTimer = 0, treeTimer = 0;
  let seasonSnap = true;
  // pending edit rectangle, inclusive grid indices (empty when x1 < x0)
  const dirty = { x0: 1, z0: 1, x1: 0, z1: 0 };
  const stats = { lastEditMs: 0, edits: 0, chunksTouched: 0 };

  function markDirty(r) {
    if (!r) return;
    const G = WORLD.GRID, C = WORLD.CELL, H = WORLD.HALF;
    let x0 = Math.floor((Math.min(r.x0, r.x1) + H) / C), x1 = Math.ceil((Math.max(r.x0, r.x1) + H) / C);
    let z0 = Math.floor((Math.min(r.z0, r.z1) + H) / C), z1 = Math.ceil((Math.max(r.z0, r.z1) + H) / C);
    if (!(x0 === x0 && x1 === x1 && z0 === z0 && z1 === z1)) { x0 = 0; z0 = 0; x1 = G - 1; z1 = G - 1; } // malformed rect: refresh all
    x0 = Math.max(0, x0); z0 = Math.max(0, z0); x1 = Math.min(G - 1, x1); z1 = Math.min(G - 1, z1);
    if (x0 > x1 || z0 > z1) return;
    if (dirty.x1 < dirty.x0) { dirty.x0 = x0; dirty.z0 = z0; dirty.x1 = x1; dirty.z1 = z1; }
    else { dirty.x0 = Math.min(dirty.x0, x0); dirty.z0 = Math.min(dirty.z0, z0); dirty.x1 = Math.max(dirty.x1, x1); dirty.z1 = Math.max(dirty.z1, z1); }
  }

  function rebuild() {
    const st = game.state;
    if (!st || !st.world || !st.world.height || st.world === world) return; // same world object: nothing was replaced
    world = st.world;
    data.setWorld(world);
    chunks.setWorld(world);
    heightVersion = world.heightVersion; treeVersion = world.treeVersion; seaAtMask = world.seaLevel;
    treesDirty = exposureDirty = false; maskTimer = 0; treeTimer = 0;
    dirty.x0 = 1; dirty.x1 = 0;
    seasonSnap = true;
  }

  const offs = [
    game.events.on('world:heightChanged', (r) => { if (game.state && game.state.world === world) markDirty(r); }),
    game.events.on('world:treesChanged', () => { treesDirty = true; }),
    game.events.on('world:seaLevel', () => { exposureDirty = true; }),
    game.events.on('world:fertilityChanged', () => { /* the rolling scan picks it up; nothing to do */ }),
    game.events.on('state:replaced', () => { settle.markDirty(); rebuild(); }),
    game.events.on('building:added', () => settle.markDirty()),
    game.events.on('building:removed', () => settle.markDirty()),
    game.events.on('roads:changed', () => settle.markDirty()),
  ];

  // per-cascade shadow cull: a chunk casts into a cascade only if its relief can throw a shadow into the part of the
  // view that cascade shades (lighting.js hands the receiver volume); restored after the scene pass
  const culler = {
    cull(lo, hi, cs) {
      if (!cs || !world) return;
      const sea = world.seaLevel || 0;
      // ground only casts where it turns its back on the sun (shadowCasts): at midday that leaves the cliffs and
      // mountain faces on the far side of the light
      for (const ch of chunks.chunks) {
        if (!ch.mesh.castShadow) continue;
        const b = ch.geo.boundingSphere;
        ch.mesh.visible = shadowCasts(ch, cs.dx, cs.dy, cs.dz) && cs.test(b.center.x, b.center.y, b.center.z, b.radius, Math.max(0, ch.maxY - Math.max(sea, ch.minY - 60)));
      }
    },
    restore() { for (const ch of chunks.chunks) ch.mesh.visible = true; },
  };
  (engine.shadowCullers || (engine.shadowCullers = [])).push(culler);

  const api = {
    group, material: tmat.material, stats,
    heightTexture: { texture: data.texture, map: data.map, size: WORLD.GRID, worldSize: WORLD.SIZE, fullFloat: data.fullFloat },
    maskTexture: { texture: data.mask, map: data.maskMap },
    settlement: settle,
    update(rdt) {
      const st = game.state;
      if (!st || !st.world) return;
      if (st.world !== world) rebuild();
      if (!world) return;

      // quality may change at runtime
      const t = qualityTier(engine);
      if (t !== tier) { tier = t; tmat.setQuality(t); }
      chunks.setCastShadow(tier > 0);

      // ---- partial height edits
      if (world.heightVersion !== heightVersion) {
        // edited without an event: fall back to refreshing everything once
        if (dirty.x1 < dirty.x0) { dirty.x0 = 0; dirty.z0 = 0; dirty.x1 = WORLD.GRID - 1; dirty.z1 = WORLD.GRID - 1; }
        heightVersion = world.heightVersion;
      }
      if (dirty.x1 >= dirty.x0) {
        const t0 = now();
        data.updateHeights(dirty.x0, dirty.z0, dirty.x1, dirty.z1);
        stats.chunksTouched = chunks.updateHeights(dirty.x0, dirty.z0, dirty.x1, dirty.z1);
        dirty.x0 = 1; dirty.x1 = 0;
        exposureDirty = true;
        stats.lastEditMs = now() - t0; stats.edits++;
      }

      // ---- fertility: rolling scan (no event exists for it)
      data.scanFertility(tier > 0 ? 14 : 7);

      // ---- mask: tree cover and water exposure, debounced
      if (world.treeVersion !== treeVersion) { treeVersion = world.treeVersion; treesDirty = true; }
      if (Math.abs(world.seaLevel - seaAtMask) > 0.2) exposureDirty = true;
      maskTimer -= rdt; treeTimer -= rdt;
      if (treeTimer <= 0) { treesDirty = true; treeTimer = 5; } // burning / felling changes tree.state without a version bump
      if (maskTimer <= 0 && (treesDirty || exposureDirty)) {
        data.rebuildMask(treesDirty, exposureDirty);
        if (exposureDirty) seaAtMask = world.seaLevel;
        treesDirty = exposureDirty = false;
        maskTimer = 0.3;
      }

      // ---- settlement mask (trodden ground, gardens, contact shade): repainted when the town changes
      settle.update(st, rdt, world.treeVersion);

      // ---- per-frame uniforms and LOD
      const env = engine.env || null;
      tmat.update(st, env, env && typeof env.time === 'number' ? env.time : 0, seasonSnap ? 1 : Math.min(1, rdt * 0.5));
      seasonSnap = false;
      const q = engine.quality;
      const detail = q && typeof q.lodBias === 'number' && q.lodBias > 0 ? q.lodBias : LOD_DETAIL[tier] * (q && q.name === 'ultra' ? 1.4 : 1);
      if (engine.camera) chunks.selectLod(engine.camera.position, detail, world.seaLevel);
    },
    onStateReplaced() { rebuild(); },
    dispose() {
      for (const off of offs) off();
      const ci = engine.shadowCullers ? engine.shadowCullers.indexOf(culler) : -1;
      if (ci >= 0) engine.shadowCullers.splice(ci, 1);
      group.removeFromParent();
      chunks.dispose(); data.dispose(); tmat.dispose(); settle.dispose();
      floor.geometry.dispose(); floorMat.dispose();
      if (engine.terrain === api) engine.terrain = null;
    },
  };
  registerTerrain(engine, api);
  if (!engine.terrain) engine.terrain = api;
  rebuild();
  return api;
}
