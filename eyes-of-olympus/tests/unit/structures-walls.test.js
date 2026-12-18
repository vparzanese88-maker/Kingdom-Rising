// Ring walls and aqueducts are custom meshes, one per material. Only the bulk materials (the curtain stone, the tower
// roofs, the gatehouse) take a shadow pass; trims, banners, gilding, the gates' bronze and the walkway paving do not,
// so a late-age city's walls cost a few shadow draws rather than one per material.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createStructures } from '../../src/render/structures.js';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';

test('custom walls cast shadows only from their bulk materials', () => {
  const events = new EventBus(), sim = new Simulation(events);
  sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  sim.debug.setAge(5);
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 30000);
  const c = sim.state.civ.center;
  camera.position.set(c.x + 250, 300, c.z + 250); camera.lookAt(c.x, 0, c.z); camera.updateMatrixWorld();
  const scene = new THREE.Scene(), groups = { structures: new THREE.Group() }; scene.add(groups.structures);
  const game = { engine: { scene, groups, camera, quality: { name: 'medium' }, env: { night: 0, time: 0 } }, events, sim, get state() { return sim.state; } };
  const S = createStructures(game);
  // one heavy custom rebuild per frame: give every wall its turn
  for (let i = 0; i < 12; i++) S.update(1 / 30, 1 / 30);
  const walls = sim.state.buildings.filter((b) => b.type === 'great_wall' || b.type === 'aqueduct');
  assert.ok(walls.length >= 1, 'the Aether-age city has walls or an aqueduct');
  for (const b of walls) {
    const g = S.getBuildingObject(b.id);
    const meshes = g.children.filter((m) => m.isMesh);
    assert.ok(meshes.length >= 2, `${b.type} draws its materials`);
    const byMat = Object.fromEntries(meshes.map((m) => [m.name.replace('structures-custom:', ''), m]));
    assert.equal(byMat.ashlar && byMat.ashlar.castShadow, true, `${b.type}: the curtain casts`);
    for (const k of ['paved', 'linen', 'gold', 'water', 'fire', 'win']) if (byMat[k]) assert.equal(byMat[k].castShadow, false, `${b.type}: ${k} does not cast`);
    const casting = meshes.filter((m) => m.castShadow).length;
    assert.ok(casting <= Math.ceil(meshes.length / 2), `${b.type}: ${casting} of ${meshes.length} materials cast`);
  }
  S.dispose();
});

test("at 'low' the walls stop casting once the first cascade's texel is wider than 1.5 m (the whole island in view)", () => {
  const events = new EventBus(), sim = new Simulation(events);
  sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  sim.debug.setAge(5);
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 30000);
  const c = sim.state.civ.center;
  camera.position.set(c.x + 250, 300, c.z + 250); camera.lookAt(c.x, 0, c.z); camera.updateMatrixWorld();
  const scene = new THREE.Scene(), groups = { structures: new THREE.Group() }; scene.add(groups.structures);
  const engine = { scene, groups, camera, quality: { name: 'low' }, env: { night: 0, time: 0 } };
  const game = { engine, events, sim, get state() { return sim.state; } };
  const S = createStructures(game);
  for (let i = 0; i < 12; i++) S.update(1 / 30, 1 / 30);
  const walls = sim.state.buildings.filter((b) => b.type === 'great_wall' || b.type === 'aqueduct').map((b) => S.getBuildingObject(b.id)).filter(Boolean);
  assert.ok(walls.length >= 1);
  const culler = engine.shadowCullers[engine.shadowCullers.length - 1];
  const cascade = (texel) => ({ i: 0, texel, lo: 0, hi: 1e9, dy: 0.6, dx: 0.5, dz: 0.5, test: () => true });
  const shown = () => walls.filter((g) => g.visible).length;
  culler.cull(0, 1e9, cascade(0.4)); assert.equal(shown(), walls.length, 'a close view: the walls cast');
  culler.restore();
  culler.cull(0, 1e9, cascade(2.2)); assert.equal(shown(), 0, 'the whole island: no wall shadow at low');
  culler.restore(); assert.equal(shown(), walls.length, 'restored for the scene pass');
  engine.quality = { name: 'medium' };
  culler.cull(0, 1e9, cascade(2.2)); assert.equal(shown(), walls.length, 'medium keeps them');
  culler.restore();
  S.dispose();
});
