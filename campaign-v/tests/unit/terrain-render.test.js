// Terrain + sea renderer: the CPU-side pieces (noise synthesis, data packing, chunk bookkeeping, sea mesh).
// The GPU side is verified with tools/shot.mjs screenshots.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld, sculpt, WORLD } from '../../src/sim/world.js';
import { fbmField, ridgedField, worleyField, buildNoiseRGBA, buildDetailLayers, buildWaterRGBA } from '../../src/render/terrain/noise.js';
import { packField, packExposure, packTrees, createTerrainData, MASK_SIZE } from '../../src/render/terrain/data.js';
import { buildIndices, createChunks, CHUNK_CELLS, FLOOR_Y } from '../../src/render/terrain/chunks.js';
import { createSeaGeometry } from '../../src/render/water/geometry.js';
import { terrainOf, registerTerrain, qualityTier } from '../../src/render/terrain/shared.js';

/** Mean absolute step across the wrap seam vs. across an interior line, for a square field. */
function seamRatio(f, size) {
  let wrap = 0, inner = 0;
  for (let y = 0; y < size; y++) {
    wrap += Math.abs(f[y * size] - f[y * size + size - 1]);
    inner += Math.abs(f[y * size + 40] - f[y * size + 41]);
  }
  return wrap / Math.max(inner, 1e-9);
}

test('noise fields are tileable and normalised', () => {
  const size = 128;
  for (const f of [fbmField(size, 4, 5, 1), ridgedField(size, 4, 4, 2), worleyField(size, 8, 3).f1]) {
    let lo = Infinity, hi = -Infinity;
    for (const v of f) { assert.ok(Number.isFinite(v)); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    assert.ok(lo >= -1e-6 && hi <= 1.5, `range ${lo}..${hi}`);
    assert.ok(seamRatio(f, size) < 2.5, `seam ratio ${seamRatio(f, size)}`);
  }
});

test('texture builders return complete RGBA data', () => {
  assert.equal(buildNoiseRGBA(64).length, 64 * 64 * 4);
  assert.equal(buildWaterRGBA(64).length, 64 * 64 * 4);
  const d = buildDetailLayers(64);
  assert.equal(d.length, 64 * 64 * 4 * 4);
  // every layer carries a usable normal (centred near 128) and some contrast in its height channel
  for (let l = 0; l < 4; l++) {
    let sx = 0, lo = 255, hi = 0;
    const base = l * 64 * 64 * 4;
    for (let i = 0; i < 64 * 64; i++) { sx += d[base + i * 4]; lo = Math.min(lo, d[base + i * 4 + 2]); hi = Math.max(hi, d[base + i * 4 + 2]); }
    assert.ok(Math.abs(sx / (64 * 64) - 127.5) < 12, `layer ${l} normal bias`);
    assert.ok(hi - lo > 120, `layer ${l} height contrast ${hi - lo}`);
  }
});

function flatWorld(h = 10) {
  const G = WORLD.GRID;
  return { seed: 1, size: WORLD.SIZE, grid: G, cell: WORLD.CELL, height: new Float32Array(G * G).fill(h), fertility: new Float32Array(G * G).fill(0.5), seaLevel: 0, heightVersion: 1, treeVersion: 1, trees: [] };
}

test('packField writes height, slopes and clamped fertility; guards NaN', () => {
  const w = flatWorld(0), G = w.grid;
  for (let iz = 0; iz < G; iz++) for (let ix = 0; ix < G; ix++) w.height[iz * G + ix] = ix * 4 - iz * 2; // dh/dx = 0.5, dh/dz = -0.25 per metre
  w.fertility[5 * G + 5] = 7; w.fertility[5 * G + 6] = -3;
  w.height[9 * G + 9] = NaN;
  const out = new Float32Array(G * G * 4);
  packField(out, w, 0, 0, G - 1, G - 1);
  for (const [ix, iz] of [[0, 0], [100, 200], [G - 1, G - 1], [0, G - 1]]) {
    const o = (iz * G + ix) * 4;
    assert.equal(out[o], ix * 4 - iz * 2);
    assert.ok(Math.abs(out[o + 1] - 0.5) < 1e-6);
    assert.ok(Math.abs(out[o + 2] + 0.25) < 1e-6);
  }
  assert.equal(out[(5 * G + 5) * 4 + 3], 1);
  assert.equal(out[(5 * G + 6) * 4 + 3], 0);
  assert.equal(out[(9 * G + 9) * 4], 0);
  for (const v of out) assert.ok(Number.isFinite(v));
});

test('exposure mask: open sea is exposed, ponds and land are sheltered', () => {
  const w = flatWorld(10), G = w.grid, M = MASK_SIZE;
  // the western third is sea; a 40 m pond sits far inland
  for (let iz = 0; iz < G; iz++) for (let ix = 0; ix < 128; ix++) w.height[iz * G + ix] = -20;
  for (let iz = 190; iz < 195; iz++) for (let ix = 300; ix < 305; ix++) w.height[iz * G + ix] = -2;
  const rgba = new Uint8Array(M * M * 4);
  packExposure(rgba, w, new Float32Array(M * M), new Float32Array(M * M), M);
  const at = (ix, iz) => rgba[(Math.floor(iz * M / G) * M + Math.floor(ix * M / G)) * 4 + 2];
  assert.equal(at(30, 190), 255, 'open sea');
  assert.equal(at(302, 192), 0, 'pond');
  assert.equal(at(250, 100), 0, 'dry land');
  assert.ok(at(127, 190) > 0 && at(127, 190) < 255, 'the shoreline is in between');
});

test('tree mask separates living and burnt cover and ignores stumps and bad data', () => {
  const w = flatWorld(10), M = MASK_SIZE;
  w.trees = [];
  for (let i = 0; i < 12; i++) w.trees.push({ id: i, x: 100 + i, z: 100, kind: 'oak', scale: 1, state: 0 });
  for (let i = 0; i < 12; i++) w.trees.push({ id: 20 + i, x: -600 + i, z: 300, kind: 'pine', scale: 1, state: 2 });
  w.trees.push({ id: 99, x: 900, z: 900, kind: 'oak', scale: 1, state: 3 }, { id: 100, x: NaN, z: 0, kind: 'oak', scale: 1, state: 0 }, null);
  const rgba = new Uint8Array(M * M * 4);
  packTrees(rgba, w, new Float32Array(M * M * 2), M);
  const at = (x, z, ch) => rgba[(Math.floor((z + WORLD.HALF) * M / WORLD.SIZE) * M + Math.floor((x + WORLD.HALF) * M / WORLD.SIZE)) * 4 + ch];
  assert.ok(at(105, 100, 0) > 150 && at(105, 100, 1) === 0);
  assert.ok(at(-595, 300, 1) > 150 && at(-595, 300, 0) === 0);
  assert.equal(at(900, 900, 0), 0);
});

test('LOD index buffer: every level is in range and coarser levels are smaller', () => {
  const { array, lods } = buildIndices();
  const verts = (CHUNK_CELLS + 1) ** 2 + 4 * (CHUNK_CELLS + 1);
  for (const i of array) assert.ok(i < verts);
  assert.equal(lods.length, 4);
  assert.equal(lods[0].count, CHUNK_CELLS * CHUNK_CELLS * 6 + 4 * CHUNK_CELLS * 6);
  for (let l = 1; l < lods.length; l++) { assert.ok(lods[l].count < lods[l - 1].count); assert.equal(lods[l].start, lods[l - 1].start + lods[l - 1].count); }
});

test('chunks mirror the heightfield and update only what a sculpt touches', () => {
  const world = generateWorld(11);
  const chunks = createChunks(null);
  chunks.setWorld(world);
  assert.equal(chunks.chunks.length, 64);
  const G = world.grid, n = CHUNK_CELLS + 1;
  const check = () => {
    for (const ch of chunks.chunks) {
      for (const [lx, lz] of [[0, 0], [17, 31], [CHUNK_CELLS, CHUNK_CELLS], [CHUNK_CELLS, 3]]) {
        const o = (lz * n + lx) * 3;
        assert.equal(ch.positions[o + 1], world.height[(ch.iz0 + lz) * G + ch.ix0 + lx]);
        assert.equal(ch.positions[o], (ch.ix0 + lx) * WORLD.CELL - WORLD.HALF);
        assert.equal(ch.positions[o + 2], (ch.iz0 + lz) * WORLD.CELL - WORLD.HALF);
      }
      assert.ok(ch.geo.boundingSphere.radius > 270 && Number.isFinite(ch.geo.boundingSphere.center.y));
      assert.ok(ch.maxY >= ch.minY);
    }
  };
  check();
  // rim skirts reach the abyssal floor, interior skirts hang just below the surface
  const first = chunks.chunks[0];
  assert.equal(first.positions[(n * n) * 3 + 1], FLOOR_Y);                       // north skirt of the north-west chunk
  assert.ok(first.positions[(n * n + n) * 3 + 1] > FLOOR_Y);                     // its south skirt is interior
  // a brush in the middle of a chunk touches exactly one chunk
  const rect = sculpt(world, -1536 + 24 * 8 + 384, -1536 + 24 * 8 + 384, 60, 'raise', 20);
  const toIdx = (v) => Math.round((v + WORLD.HALF) / WORLD.CELL);
  assert.equal(chunks.updateHeights(toIdx(rect.x0), toIdx(rect.z0), toIdx(rect.x1), toIdx(rect.z1)), 1);
  check();
  // a brush on a chunk corner touches the four chunks that share it, skirts included
  const r2 = sculpt(world, -1536 + 384 * 3, -1536 + 384 * 3, 40, 'lower', 15);
  assert.equal(chunks.updateHeights(toIdx(r2.x0), toIdx(r2.z0), toIdx(r2.x1), toIdx(r2.z1)), 4);
  check();
  const c = chunks.chunks[2 * 8 + 2]; // its south-east corner is the brush centre
  assert.equal(c.positions[(n * n + n + CHUNK_CELLS) * 3 + 1], world.height[(c.iz0 + CHUNK_CELLS) * G + c.ix0 + CHUNK_CELLS] - 28);
  // LOD selection never throws and coarsens with distance
  chunks.selectLod({ x: -1400, y: 30, z: -1400 }, 1);
  assert.equal(chunks.chunks[0].lod, 0);
  assert.ok(chunks.chunks[63].lod >= 2);
  chunks.dispose();
});

test('terrain data texture: partial updates and the fertility scan work without a renderer', () => {
  const world = generateWorld(5);
  const data = createTerrainData(null);
  data.setWorld(world);
  const G = world.grid;
  assert.equal(data.texture.image.width, G);
  assert.equal(data.map.z, 1 / G);
  // uv of a vertex must be its texel centre
  const uv = (-WORLD.HALF + 8 * 10) * data.map.x + data.map.y;
  assert.ok(Math.abs(uv - (10 + 0.5) / G) < 1e-6);
  const v0 = data.texture.version;
  sculpt(world, 0, 0, 50, 'raise', 10);
  data.updateHeights(185, 185, 199, 199);
  assert.ok(data.texture.version > v0);
  world.fertility.fill(0.9);
  const v1 = data.texture.version;
  for (let i = 0; i < 40; i++) data.scanFertility(14);
  assert.ok(data.texture.version > v1);
  const v2 = data.texture.version;
  for (let i = 0; i < 40; i++) data.scanFertility(14); // nothing changed any more
  assert.equal(data.texture.version, v2);
  data.rebuildMask(true, true);
  data.dispose();
});

test('sea geometry: indices in range, every triangle faces up', () => {
  const geo = createSeaGeometry(24, 10);
  const pos = geo.attributes.position.array, idx = geo.index.array;
  const P = (i) => { const r = pos[i * 3 + 1] * 10; return [pos[i * 3] * r, pos[i * 3 + 2] * r]; };
  assert.equal(idx.length % 3, 0);
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]];
    assert.ok(a < pos.length / 3 && b < pos.length / 3 && c < pos.length / 3);
    const [ax, az] = P(a), [bx, bz] = P(b), [cx, cz] = P(c);
    // y component of (b-a) × (c-a) for points in the XZ plane
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    assert.ok(ny > 0, `triangle ${t / 3} faces down`);
  }
});

test('shared registry and quality tiers', () => {
  const engine = { quality: { name: 'low' } }, terrain = {};
  assert.equal(terrainOf(engine), null);
  registerTerrain(engine, terrain);
  assert.equal(terrainOf(engine), terrain);
  assert.equal(qualityTier(engine), 0);
  assert.equal(qualityTier({ quality: { name: 'medium' } }), 1);
  assert.equal(qualityTier({ quality: { name: 'ultra' } }), 2);
  assert.equal(qualityTier({}), 2);
  assert.equal(qualityTier(null), 2);
});

test('the sea builds on the terrain textures, follows the wind and reports wave heights safely', async () => {
  const THREE = await import('three');
  const { createWater } = await import('../../src/render/water.js');
  const world = generateWorld(11);
  const data = createTerrainData(null);
  data.setWorld(world);
  const scene = new THREE.Scene();
  const engine = { scene, groups: { world: scene }, camera: new THREE.PerspectiveCamera(), quality: { name: 'high', waterQuality: 2 }, env: null };
  registerTerrain(engine, { heightTexture: { texture: data.texture, map: data.map }, maskTexture: { texture: data.mask, map: data.maskMap } });
  const game = { state: { world, weather: { wind: 14, windDir: 0.6 }, time: {} } };
  const water = createWater(game, engine);
  assert.equal(engine.water, water);
  for (let i = 0; i < 5; i++) water.update(0.1, 0.1);
  assert.equal(water.mesh.name, 'sea');
  assert.equal(scene.children.length, 1);
  // open sea: a finite swell of plausible size, and it moves
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < 400; i++) { const h = water.waveHeightAt(-1500 + i * 0.9, -1500 - i * 0.4); assert.ok(Number.isFinite(h)); min = Math.min(min, h); max = Math.max(max, h); }
  assert.ok(max > 0.15 && min < -0.15 && max < 6 && min > -6, `swell range ${min}..${max}`);
  const before = water.waveHeightAt(-1500, -1500);
  for (let i = 0; i < 5; i++) water.update(0.1, 0.1);
  assert.notEqual(water.waveHeightAt(-1500, -1500), before);
  // land and nonsense positions are flat
  assert.equal(water.waveHeightAt(world.peak.x, world.peak.z), 0);
  assert.equal(water.waveHeightAt(NaN, 2), 0);
  // a calm day is nearly flat; the low tier still answers
  game.state.weather.wind = 0;
  for (let i = 0; i < 400; i++) water.update(0.25, 0.25);
  assert.ok(Math.abs(water.waveHeightAt(-1500, -1500)) < 0.25);
  engine.quality = { name: 'low', waterQuality: 0 };
  water.update(0.1, 0.1);
  assert.ok(Number.isFinite(water.waveHeightAt(-1500, -1500)));
  water.dispose();
  assert.equal(engine.water, null);
  assert.equal(scene.children.length, 0);
});
