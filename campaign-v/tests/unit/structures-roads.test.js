// Roads read as a hierarchy, not one sheet of cobbles: the sim raises every street of an age to the same tier, and the
// renderer draws the main axes and inner wards paved, the middle wards as gravel cart streets, the outer wards as earth
// lanes; unpaved roads wander a little but their ends stay on the junctions. (No WebGL needed.)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { generateWorld, WORLD } from '../../src/sim/world.js';
import { createRoads, visualClass, deckProfile } from '../../src/render/structures/roads.js';

test('visual class: paved centre and main axes, gravel middle wards, earth lanes at the edge; the sim tier is a ceiling', () => {
  const c = { x: 0, z: 0 }, R = 200;
  const road = (id, x, tier, extra = {}) => ({ id, ax: x - 10, az: 0, bx: x + 10, bz: 0, tier, ...extra });
  assert.equal(visualClass(road(1, 20, 2), c, R), 3, 'an inner street is paved');
  assert.equal(visualClass(road(2, 190, 2), c, R), 1, 'an outer-ward street is an earth lane');
  assert.equal(visualClass(road(3, 190, 2, { main: 1 }), c, R), 3, 'the main axes are paved all the way');
  assert.equal(visualClass(road(4, 300, 2, { k: 'r12:0' }), c, R), 2, 'a road out to the works is gravel beyond the town');
  for (let id = 0; id < 40; id++) assert.equal(visualClass(road(id, 20, 0), c, R), 0, 'a path is never drawn paved');
  // the ward boundaries are decided per road, so the wards do not form rings
  const mid = new Set(); for (let id = 0; id < 60; id++) mid.add(visualClass(road(id, 60, 2), c, R));
  assert.ok(mid.has(2) && mid.has(3), 'between centre and middle wards: gravel, with paving reaching out unevenly');
  const out = new Set(); for (let id = 0; id < 60; id++) out.add(visualClass(road(id, 130, 2), c, R));
  assert.ok(out.has(2) && out.has(1), 'between middle and outer wards: gravel and earth lanes mixed');
});

test('the ribbon carries per-vertex road data and its unpaved ends stay on the junctions', () => {
  const world = generateWorld(11);
  const state = {
    world, time: { t: 0 }, civ: { center: { x: 0, z: 0 } }, buildings: [],
    roads: [
      { id: 1, ax: -30, az: 0, bx: 30, bz: 0, tier: 2, main: 1, k: 's0,0,1,0' },
      { id: 2, ax: 150, az: -40, bx: 150, bz: 40, tier: 2, k: 's9,0,9,1' },
      { id: 3, ax: 160, az: 60, bx: 230, bz: 60, tier: 0 },
    ],
  };
  const root = new THREE.Group(), roads = createRoads({ state }, { quality: { name: 'high' } }, root);
  roads.update(0.016);
  let mesh = null; root.traverse((o) => { if (o.isMesh) mesh = o; });
  assert.ok(mesh, 'one merged ribbon');
  const g = mesh.geometry, rd = g.attributes.aRoad, p = g.attributes.position.array, kind = g.attributes.aKind.array;
  assert.equal(rd.itemSize, 3);
  assert.equal(rd.count, g.attributes.position.count);
  for (let i = 0; i < rd.array.length; i++) assert.ok(Number.isFinite(rd.array[i]) && Math.abs(rd.array[i]) <= 1.0001, 'across −1..1, random 0..1, rural 0/1');
  assert.deepEqual([...new Set(kind)].sort(), [0, 2, 3], 'paved main axis with shoulders, and an earth lane / path');
  // the earth vertices of road 3 (z ≈ 60): its centre line bows between the ends but never strays far
  let maxOff = 0;
  for (let i = 0; i < kind.length; i++) if (kind[i] === 0 && p[i * 3] > 165 && p[i * 3] < 225 && Math.abs(rd.array[i * 3]) < 0.01) maxOff = Math.max(maxOff, Math.abs(p[i * 3 + 2] - 60));
  assert.ok(maxOff < 2.5, `a path meanders gently (${maxOff.toFixed(2)} m)`);
  roads.dispose();
});

test('the town plan\'s back alleys stay earth lanes whatever the age', () => {
  const c = { x: 0, z: 0 }, R = 200;
  for (let id = 0; id < 30; id++) {
    assert.equal(visualClass({ id, ax: 0, az: 0, bx: 10, bz: 0, tier: 2, alley: 1 }, c, R), 1, 'a paved-age alley is an earth lane');
    assert.equal(visualClass({ id, ax: 0, az: 0, bx: 10, bz: 0, tier: 1, alley: 1 }, c, R), 1);
    assert.equal(visualClass({ id, ax: 0, az: 0, bx: 10, bz: 0, tier: 0, alley: 1 }, c, R), 0, 'a footpath while the town has only paths');
  }
});

test('a road over water is carried on a stone bridge whose deck climbs off both banks', () => {
  // a flat bank cut by a 30 m channel along x = 40..70
  const base = generateWorld(11), grid = base.grid, height = new Float32Array(grid * grid);
  for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) { const x = i * WORLD.CELL - WORLD.HALF; height[j * grid + i] = x > 40 && x < 70 ? -3 : 2; }
  const world = { ...base, height, seaLevel: 0, heightVersion: 1 };
  const r = { id: 5, ax: 0, az: 0, bx: 110, bz: 0, tier: 2, main: 1, k: 's1,0,2,0', bridge: 1 };
  const d = deckProfile(world, r, 110, 1, 0);
  assert.ok(d, 'the crossing has a deck');
  assert.equal(d.at(10), 0, 'no deck on dry land');
  assert.ok(d.at(55) > 1.5 && d.at(55) <= 2.21, `the deck stands clear of the water mid-span (${d.at(55).toFixed(2)} m)`);
  assert.equal(deckProfile(world, { id: 6, ax: -100, az: 0, bx: -40, bz: 0, tier: 2 }, 60, 1, 0), null, 'a dry road has none');
  const state = { world, time: { t: 0 }, civ: { center: { x: 0, z: 0 } }, buildings: [], roads: [r] };
  const root = new THREE.Group(), roads = createRoads({ state }, { quality: { name: 'high' } }, root);
  roads.update(0.016);
  const names = []; root.traverse((o) => { if (o.isMesh) names.push(o.name); });
  assert.ok(names.includes('structures:bridges'), 'a stone bridge mesh is built');
  assert.equal(roads.stats().bridgeMeshes, 1);
  // the paving runs level across the deck, well above the water
  let ribbon = null; root.traverse((o) => { if (o.name === 'structures:roads') ribbon = o; });
  const p = ribbon.geometry.attributes.position.array;
  let minMid = Infinity; for (let i = 0; i < p.length; i += 3) if (p[i] > 50 && p[i] < 60) minMid = Math.min(minMid, p[i + 1]);
  assert.ok(minMid > 1.2, `the street over the channel rides the deck (${minMid.toFixed(2)} m)`);
  roads.dispose();
  assert.equal(root.children.length, 0, 'dispose takes the bridge away too');
});
