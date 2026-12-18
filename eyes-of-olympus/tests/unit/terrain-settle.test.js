// Terrain: the settlement mask painted from buildings, roads and trees (trodden ground, contact shade).
import test from 'node:test';
import assert from 'node:assert/strict';
import { paintSettlement, createSettlement, SETTLE_SIZE, SETTLE_SPAN } from '../../src/render/terrain/settle.js';

const S = SETTLE_SIZE, T = SETTLE_SPAN / SETTLE_SIZE;
const at = (px, ox, oz, x, z, c) => px[((Math.floor((z - oz) / T)) * S + Math.floor((x - ox) / T)) * 4 + c];
const state = () => ({
  civ: { center: { x: 100, z: -40 } },
  buildings: [
    { id: 1, type: 'stonehouse', x: 100, z: -40, rot: 0.4, status: 'active', data: {} },
    { id: 2, type: 'farm', x: 180, z: -40, rot: 0, status: 'active', data: {} },
    { id: 3, type: 'stonehouse', x: 0, z: 0, rot: 0, status: 'active', data: { show: 1 } }, // a debug exhibit: ignored
  ],
  roads: [{ id: 1, ax: 60, az: 10, bx: 160, bz: 10, tier: 1 }],
  world: { trees: [{ id: 5, x: 60, z: -90, kind: 'oak', scale: 1, state: 0 }, { id: 6, x: 70, z: -90, kind: 'oak', scale: 1, state: 3 }] },
});

test('buildings, roads and trees land in their channels; the rim stays empty', () => {
  const px = new Uint8Array(S * S * 4), ox = -412, oz = -552;
  const n = paintSettlement(px, state(), ox, oz);
  assert.equal(n, 4, 'house, field, road, one living tree (the exhibit and the stump are skipped)');
  assert.ok(at(px, ox, oz, 100, -40, 0) > 200, 'house footprint: contact channel');
  assert.ok(at(px, ox, oz, 100, -40, 1) > 200, 'house footprint: settled channel');
  assert.ok(at(px, ox, oz, 106, -40, 1) > 0 && at(px, ox, oz, 130, -40, 1) === 0, 'the yard fades out within metres');
  assert.equal(at(px, ox, oz, 180, -40, 0), 0, 'a flat field casts no contact shade');
  assert.ok(at(px, ox, oz, 110, 10, 2) > 200 && at(px, ox, oz, 110, 30, 2) === 0, 'road channel');
  assert.ok(at(px, ox, oz, 60, -90, 3) > 150 && at(px, ox, oz, 70, -90, 3) < at(px, ox, oz, 60, -90, 3), 'canopy under the living tree only');
  assert.equal(at(px, ox, oz, 0, 0, 0), 0, 'debug exhibits are not part of the town');
  for (let i = 0; i < S; i++) for (const [x, y] of [[i, 0], [0, i], [i, S - 1], [S - 1, i]]) for (let c = 0; c < 4; c++) assert.equal(px[(y * S + x) * 4 + c], 0);
});

test('the window follows the town and repaints only when something changed', () => {
  const s = createSettlement(), st = state();
  s.update(st, 0.016, 1);
  assert.equal(s.map.w, 1);
  // uv of the town centre lies inside the window
  const u = 100 * s.map.x + s.map.y, v = -40 * s.map.x + s.map.z;
  assert.ok(u > 0.3 && u < 0.7 && v > 0.3 && v < 0.7, `${u},${v}`);
  const ver = s.texture.version;
  for (let i = 0; i < 200; i++) s.update(st, 0.016, 1);
  assert.equal(s.texture.version, ver, 'idle: no re-upload');
  st.buildings.push({ id: 9, type: 'stonehouse', x: 130, z: -60, rot: 0, status: 'site', data: {} });
  for (let i = 0; i < 200; i++) s.update(st, 0.016, 1);
  assert.ok(s.texture.version > ver, 'a new building is picked up by the periodic check');
  s.update({ buildings: [], roads: [], world: { trees: [] } }, 1, 1); s.markDirty(); s.update({ buildings: [], roads: [], world: { trees: [] } }, 1, 1);
  assert.equal(s.map.w, 0, 'no town: the mask is off');
  s.dispose();
});
