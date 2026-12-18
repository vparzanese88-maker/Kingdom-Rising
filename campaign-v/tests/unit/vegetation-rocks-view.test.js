// Rocks are gathered per view: only rocks in (or just around) the camera's view reach the GPU, the big ones in a
// fine near LOD and a coarse far LOD, and the instance buffers are rewritten only when the camera moves or turns.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRocks } from '../../src/render/vegetation/rocks.js';
import { createVegMaterials } from '../../src/render/vegetation/vegMaterials.js';
import { generateWorld } from '../../src/sim/world.js';

function setup(quality = 'high') {
  const world = generateWorld(7);
  const listeners = {};
  const game = { state: { world, buildings: [] }, events: { on(n, f) { (listeners[n] ||= []).push(f); return () => {}; }, emit(n, e) { for (const f of listeners[n] || []) f(e); } } };
  const engine = { scene: new THREE.Scene(), quality: { name: quality, lodBias: 1 } };
  const rocks = createRocks(game, engine, createVegMaterials(engine));
  return { world, game, engine, rocks };
}
function view(pos, target) {
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 1, 30000);
  cam.position.copy(pos); cam.lookAt(target); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  return { pos: cam.position.clone(), f };
}
const drawn = (rocks) => rocks.group.children.reduce((s, m) => s + (m.visible ? m.count : 0), 0);

test('rocks: only the view is drawn, big rocks switch LOD with distance, and nothing is redone while still', () => {
  const { rocks } = setup('high');
  const v = view(new THREE.Vector3(0, 400, 600), new THREE.Vector3(0, 0, 0));
  rocks.update(0.016, v.pos, v.f);
  const st = rocks.stats;
  assert.ok(st.rocks > 300, `scatter made ${st.rocks} rocks`);
  const n1 = drawn(rocks);
  assert.ok(n1 > 0, 'something is drawn');
  assert.ok(n1 < st.rocks * 0.6, `view culling: ${n1} of ${st.rocks} drawn`);
  assert.ok(st.far > 0, 'distant big rocks use the coarse LOD');
  const fills = st.fills;
  rocks.update(0.016, v.pos, v.f);
  assert.equal(rocks.stats.fills, fills, 'a still camera does not regather');
  // turn round: a different set of rocks
  const back = view(new THREE.Vector3(0, 400, 600), new THREE.Vector3(0, 0, 1400));
  rocks.update(0.016, back.pos, back.f);
  assert.equal(rocks.stats.fills, fills + 1, 'turning the camera regathers');
  // every instance written is a finite transform inside the world
  for (const m of rocks.group.children) {
    const a = m.instanceMatrix.array;
    for (let i = 0; i < m.count * 16; i++) assert.ok(Number.isFinite(a[i]));
    assert.ok(m.count <= m.instanceMatrix.count, 'within capacity');
  }
});

test('rocks: low quality draws fewer, and a building tucks the rocks under it away', () => {
  const hi = setup('high'), lo = setup('low');
  const v = view(new THREE.Vector3(200, 350, 500), new THREE.Vector3(0, 0, 0));
  hi.rocks.update(0.016, v.pos, v.f); lo.rocks.update(0.016, v.pos, v.f);
  assert.ok(drawn(lo.rocks) < drawn(hi.rocks), `low ${drawn(lo.rocks)} < high ${drawn(hi.rocks)}`);
  assert.ok(lo.rocks.stats.drawnSmall <= hi.rocks.stats.drawnSmall);
  const sizes = lo.rocks.group.children.map((m) => m.geometry.attributes.position.count);
  assert.ok(Math.min(...sizes) <= Math.max(...sizes) / 4, 'the far LOD is much lighter than the near one');
  // a house on the nearest drawn rock: after the obstacle pass that rock is gone from the buffers
  const { rocks, game } = lo;
  const before = drawn(rocks);
  const m = rocks.group.children.find((c) => c.visible && c.count > 0), a = m.instanceMatrix.array;
  game.state.buildings.push({ id: 1, type: 'roundhouse', x: a[12], z: a[14] });
  game.events.emit('building:added', {});
  rocks.update(0.6, v.pos, v.f); rocks.update(0.6, v.pos, v.f);
  assert.ok(drawn(rocks) < before, `rocks under the house tucked away (${before} → ${drawn(rocks)})`);
});
