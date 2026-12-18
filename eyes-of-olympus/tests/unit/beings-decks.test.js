// People and beasts crossing a bridge stand on its drawn deck, not in the river under it: the sim walks them dry over a
// deck (nav.js onBridge), so the renderer looks up the deck height structures/roads.js draws (deckProfile) in a sparse
// map rebuilt only when the roads, the land or the sea change. (No WebGL needed.)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { generateWorld, WORLD } from '../../src/sim/world.js';
import { deckProfile } from '../../src/render/structures/roads.js';
import { buildDecks, deckAt, createDecks, deckLookup, DECK_TOP } from '../../src/render/beings/decks.js';
import { createPeople } from '../../src/render/beings/people.js';
import { createFauna } from '../../src/render/beings/fauna.js';

/** A flat bank (2 m) cut by a 30 m channel (-3 m) along x = 40..70; the sea at 0. */
function channelWorld() {
  const base = generateWorld(11), grid = base.grid, height = new Float32Array(grid * grid);
  for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) { const x = i * WORLD.CELL - WORLD.HALF; height[j * grid + i] = x > 40 && x < 70 ? -3 : 2; }
  return { ...base, height, seaLevel: 0, heightVersion: 1 };
}
const BRIDGE = { id: 5, ax: 0, az: 0, bx: 110, bz: 0, tier: 2, main: 1, k: 's1,0,2,0', bridge: 1 };

test('the deck map follows the drawn deck: over the water at its height, nothing on dry land or beside it', () => {
  const world = channelWorld(), map = buildDecks(world, [BRIDGE]);
  const prof = deckProfile(world, BRIDGE, 110, 1, 0);
  const mid = deckAt(map, 55, 0);
  assert.ok(Math.abs(mid - (world.seaLevel + prof.at(55) + DECK_TOP)) < 0.3, `mid-span deck ${mid}`);
  assert.ok(mid > 1.5, 'well clear of the water');
  assert.ok(deckAt(map, 55, 2.5) > 1.5 && deckAt(map, 55, -2.5) > 1.5, 'the whole width of the deck');
  assert.ok(Number.isNaN(deckAt(map, 55, 9)), 'nothing in the river beside the bridge');
  assert.ok(Number.isNaN(deckAt(map, 10, 0)), 'nothing on the dry approach');
  assert.ok(Number.isNaN(deckAt(map, 500, 500)), 'nothing far away');
  // a dry road has no deck; a world without bridges has an empty map
  const dry = buildDecks(world, [{ id: 6, ax: -100, az: 0, bx: -40, bz: 0, tier: 2 }]);
  assert.equal(dry.cells.size, 0);
  assert.ok(Number.isNaN(deckAt(dry, -70, 0)));
  // a road over the water that is not flagged a bridge is still drawn on a deck, so it is still walked on one
  const ford = buildDecks(world, [{ ...BRIDGE, bridge: 0 }]);
  assert.ok(deckAt(ford, 55, 0) > 1.5);
});

test('ground the god tore away takes the deck with it (structures hides the bridge there)', () => {
  const world = channelWorld();
  const map = buildDecks(world, [BRIDGE], (x) => x > 50 && x < 60);
  assert.ok(Number.isNaN(deckAt(map, 55, 0)), 'no deck over the torn stretch');
  assert.ok(deckAt(map, 45, 0) > 0.5, 'the rest of the deck stands');
});

test('the lookup is cached: rebuilt on a road or sea change at once, on a land change once it settles', async () => {
  const world = channelWorld();
  const game = { state: { world, roads: [BRIDGE] }, frameCount: 0 };
  const d = createDecks(game);
  d.sync();
  assert.equal(d.builds, 1);
  assert.ok(d.y(55, 0) > 1.5);
  for (let i = 1; i < 20; i++) { game.frameCount = i; d.sync(); }
  assert.equal(d.builds, 1, 'nothing changed: no rebuild');
  game.frameCount++; game.state.roads = []; d.sync();
  assert.equal(d.builds, 2, 'roads changed');
  assert.ok(Number.isNaN(d.y(55, 0)), 'the bridge is gone');
  game.frameCount++; game.state.roads = [BRIDGE]; d.sync();
  assert.equal(d.builds, 3);
  // a sculpting stroke: heightVersion ticks every frame, the map is rebuilt at most every quarter second
  for (let i = 0; i < 5; i++) { game.frameCount++; world.heightVersion++; d.sync(); }
  assert.equal(d.builds, 3, 'not rebuilt mid-stroke');
  await new Promise((r) => setTimeout(r, 300));
  game.frameCount++; d.sync();
  assert.equal(d.builds, 4, 'rebuilt once the land settled');
  // shared per game between people and fauna
  assert.equal(deckLookup(game), deckLookup(game));
  assert.notEqual(deckLookup(game), deckLookup({ state: game.state }));
});

/** Lowest instance origin drawn by any batch under the group (a figure's feet are near its root). */
function drawnYs(group) {
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), ys = [];
  group.traverse((o) => { if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); v.setFromMatrixPosition(m); ys.push(v.y); } });
  return ys;
}
function makeGame(roads, people) {
  const world = channelWorld();
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 30000);
  camera.position.set(55, 12, -25); camera.lookAt(55, 1, 0); camera.updateMatrixWorld();
  const engine = { scene: new THREE.Scene(), groups: { beings: new THREE.Group() }, quality: { name: 'medium' }, camera, env: { windSpeed: 0 } };
  return { engine, state: { world, roads, people, boats: [], fauna: [], civ: { peopleId: 'pedioi' } }, events: { on() {} }, frameCount: 1 };
}

test('a walker on the deck is drawn standing on it; without the bridge it would be swimming in the channel', () => {
  for (const withBridge of [true, false]) {
    const walker = { id: 1, x: 55, z: 0.5, heading: 0, role: 'farmer', sex: 'm', age: 30, look: {}, anim: 'walk', speed: 1.2, alive: true, civId: 0 };
    const game = makeGame(withBridge ? [BRIDGE] : [], [walker]);
    const group = game.engine.groups.beings, people = createPeople(game, group);
    people.update(1 / 30, 1 / 30);
    const ys = drawnYs(group);
    assert.ok(ys.length > 0, 'the walker is drawn');
    const lo = Math.min(...ys);
    if (withBridge) assert.ok(lo > 1.4, `on the deck (lowest part at ${lo.toFixed(2)} m)`);
    else assert.ok(lo < 0, `in the water without a bridge (${lo.toFixed(2)} m)`);
    people.dispose();
  }
});

test('a beast crossing the bridge walks on the deck too', () => {
  const game = makeGame([BRIDGE], []);
  game.state.fauna = [{ id: 9, type: 'deer', x: 55, z: 0, heading: 0, anim: 'walk', speed: 1, alive: true }];
  const group = game.engine.groups.beings, fauna = createFauna(game, group);
  const planes = new Float64Array(24);   // no culling planes: everything passes
  fauna.begin(1 / 30, 1 / 30); fauna.update(1 / 30, 1 / 30, planes); fauna.end();
  const ys = drawnYs(group);
  assert.ok(ys.length > 0, 'the deer is drawn');
  assert.ok(Math.min(...ys) > 1.4, `on the deck (${Math.min(...ys).toFixed(2)} m)`);
  fauna.dispose();
});
