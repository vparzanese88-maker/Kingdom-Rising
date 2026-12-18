// People's levels of detail against a stub engine (no WebGL): a crowd strung out from the camera falls into near, mid,
// far and dot figures by distance; the dot silhouette is the lightest; and the per-cascade shadow culling lets each
// level cast only into the cascades its tier allows (mid figures never at low), restoring everything afterwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createPeople } from '../../src/render/beings/people.js';
import { buildPeopleGeometry, buildPeopleMidLite } from '../../src/render/beings/peopleGeo.js';
import { generateWorld, heightAt } from '../../src/sim/world.js';

const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

function makeGame(quality) {
  const world = generateWorld(7);
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 30000);
  const engine = { scene: new THREE.Scene(), groups: { beings: new THREE.Group() }, quality: { name: quality }, camera, env: { windSpeed: 3 } };
  const state = { world, people: [], boats: [], civ: { peopleId: 'pedioi' } };
  return { engine, state, events: { on() {} } };
}

/** A line of walkers running away from a camera that looks along +X from just above the ground. */
function crowd(game) {
  const w = game.state.world, cam = game.engine.camera;
  const x0 = 0, z0 = 0, gy = Math.max(heightAt(w, x0, z0), w.seaLevel);
  cam.position.set(x0, gy + 8, z0); cam.lookAt(x0 + 100, gy + 2, z0); cam.updateMatrixWorld();
  let id = 1;
  for (const d of [6, 10, 14, 18, 60, 70, 80, 120, 140, 180, 220, 400, 500, 700, 900]) {
    for (let k = -1; k <= 1; k++) {
      game.state.people.push({ id: id++, x: x0 + d, z: z0 + k * 2, heading: 0, role: k === 0 ? 'soldier' : 'farmer', sex: k < 0 ? 'f' : 'm', age: 30, look: {}, anim: 'walk', speed: 1.2, alive: true, civId: 0 });
    }
  }
}

test('the dot silhouette is the lightest figure', () => {
  const G = buildPeopleGeometry();
  assert.ok(tris(G.dotBody) + tris(G.dotHead) <= 0.6 * (tris(G.farBody) + tris(G.farHead)), 'dot at most 60% of the far figure');
  assert.ok(tris(G.farBody) + tris(G.farHead) < tris(G.torsoMid) + tris(G.headMid), 'far lighter than mid');
});

test('the mid level is about half as heavy at low quality, and the batches switch with the tier', () => {
  const G = buildPeopleGeometry(), L = buildPeopleMidLite();
  const sum = (o) => Object.keys(L).reduce((s, k) => s + tris(o[k]), 0);
  assert.ok(sum(L) < sum(G) * 0.6, `lite mid ${sum(L)} vs ${sum(G)}`);
  const game = makeGame('low');
  crowd(game);
  const group = game.engine.groups.beings, people = createPeople(game, group);
  people.update(1 / 30, 1 / 30);
  const has = (g) => { let f = false; group.traverse((o) => { if (o.isInstancedMesh && o.count > 0 && tris(o.geometry) === tris(g)) f = true; }); return f; };
  assert.ok(has(L.skirtMid) && !has(G.skirtMid), 'low draws the lite mid skirt');
  game.engine.quality.name = 'high';
  people.update(1 / 30, 1 / 30);
  assert.ok(has(G.skirtMid) && !has(L.skirtMid), 'high draws the full mid skirt');
  people.dispose();
});

test('a crowd falls into near, mid, far and dot figures by distance, every tier', () => {
  for (const q of ['low', 'medium', 'high']) {
    const game = makeGame(q);
    crowd(game);
    const group = game.engine.groups.beings, people = createPeople(game, group);
    for (let i = 0; i < 3; i++) people.update(1 / 30, 1 / 30);
    const s = people.stats;
    assert.ok(s.near > 0 && s.mid > 0 && s.far > 0 && s.dot > 0, `${q}: every level used (${JSON.stringify(s)})`);
    assert.equal(s.near + s.mid + s.far + s.dot + s.culled, game.state.people.length, `${q}: everyone accounted for`);
    // the dot batches hold exactly the dot figures, and never cast
    const meshes = {};
    group.traverse((o) => { if (o.isInstancedMesh) meshes[o.geometry.uuid] = o; });
    const G = Object.values(meshes);
    const dot = G.filter((m) => m.count === s.dot && !m.castShadow);
    assert.ok(dot.length >= 2, `${q}: dot body and head batches`);
    people.dispose();
  }
});

test('per-cascade shadow culling: near and mid figures cast only where their tier allows, and everything is restored', () => {
  const cases = [
    // tier, cascade index, near casts, mid casts
    ['low', 0, true, false], ['low', 1, false, false],
    ['medium', 0, true, true], ['medium', 1, true, false], ['medium', 2, false, false],
    ['high', 0, true, true], ['high', 1, true, false],
  ];
  for (const [q, ci, nearCasts, midCasts] of cases) {
    const game = makeGame(q);
    crowd(game);
    const group = game.engine.groups.beings, people = createPeople(game, group);
    for (let i = 0; i < 3; i++) people.update(1 / 30, 1 / 30);
    const byName = {};
    group.traverse((o) => { if (o.isInstancedMesh) byName[o.geometry.uuid] = o; });
    const G = buildPeopleGeometry(), lite = buildPeopleMidLite();
    const find = (g) => Object.values(byName).find((m) => tris(m.geometry) === tris(g) && m.count > 0);
    const head = find(G.head), headMid = find(q === 'low' ? lite.headMid : G.headMid), farBody = find(G.farBody);
    assert.ok(head && headMid && farBody, `${q}: near, mid and far figures drawn`);
    const engine = game.engine;
    assert.ok(engine.shadowCullers && engine.shadowCullers.length === 1, 'registered a shadow culler');
    engine.shadowCullers[0].cull(0, 400, { i: ci });
    assert.equal(head.visible, nearCasts, `${q} cascade ${ci}: near figures cast = ${nearCasts}`);
    assert.equal(headMid.visible, midCasts, `${q} cascade ${ci}: mid figures cast = ${midCasts}`);
    // a cascade that starts beyond every near and mid figure draws none of them
    engine.shadowCullers[0].cull(5000, 9000, { i: 0 });
    assert.equal(head.visible, false); assert.equal(headMid.visible, false);
    engine.shadowCullers[0].restore();
    assert.ok(head.visible && headMid.visible && farBody.visible, 'restored for the next pass');
    people.dispose();
    assert.equal(engine.shadowCullers.length, 0, 'unregistered on dispose');
  }
});

test('every fauna species has a dot silhouette: a quarter of the far model or less, the same size, sound numbers', async () => {
  const { buildQuad } = await import('../../src/render/beings/quadBuild.js');
  const { QUAD_SPECS } = await import('../../src/render/beings/quadSpecs.js');
  for (const k of Object.keys(QUAD_SPECS)) {
    const far = buildQuad(k, { H: 1.4, detail: 0 }).whole, dot = buildQuad(k, { H: 1.4, dot: true }).whole;
    assert.ok(tris(dot) * 4 <= tris(far), `${k}: dot ${tris(dot)} vs far ${tris(far)}`);
    for (const v of dot.attributes.position.array) assert.ok(Number.isFinite(v));
    far.computeBoundingBox(); dot.computeBoundingBox();
    const a = far.boundingBox, b = dot.boundingBox;
    assert.ok(Math.abs(a.max.y - b.max.y) < 0.25 && Math.abs(a.min.z - b.min.z) < 0.2 && Math.abs(a.max.z - b.max.z) < 0.2, `${k}: same height and length`);
  }
});
