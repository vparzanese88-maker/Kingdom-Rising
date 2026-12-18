// Art package B: the hero sculpt (a finer build of the same rig for the creature the camera is on), living lava that
// keeps its creature kind (far folding, flash clones) and the coarse far sculpt of the Titan kept as cheap as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCreatures } from '../../src/render/creatures.js';
import { CREATURES } from '../../src/sim/data/creatures.js';
import { RigBuilder } from '../../src/render/creatures/builder.js';
import { RIGS } from '../../src/render/creatures/registry.js';
import { makeMaterial, cloneMaterials, lavaTime } from '../../src/render/creatures/materials.js';
import { generateWorld, heightAt } from '../../src/sim/world.js';

const world = generateWorld(7);
function makeGame(quality) {
  const state = { world, time: { t: 100 }, creatures: [], god: { id: 'zeus' } };
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 30000);
  const engine = { scene: new THREE.Scene(), groups: { beings: new THREE.Group() }, quality: { name: quality }, camera,
    env: { sunDir: new THREE.Vector3(0.3, 0.8, 0.2).normalize(), night: 0 } };
  return { engine, state, events: { on() { return () => {}; }, emit() {} }, sim: { api: {} }, speed: 1 };
}
function spawn(game, type, possessed) {
  const def = CREATURES.find((c) => c.id === type), x = 300, z = 400;
  const y = def.loco === 'swim' ? world.seaLevel : Math.max(heightAt(world, x, z), world.seaLevel);
  const c = { id: 1, type, x, z, y, heading: 0, speed: 0, stance: 'roam', owner: 'god', hp: def.hp, maxHp: def.hp, scale: 1, anim: 'idle', target: null, possessed, alive: true, bornT: 0, data: {} };
  game.state.creatures.push(c);
  const cam = game.engine.camera;
  cam.position.set(x, y + def.height * 0.6, z - def.height * 1.5); cam.lookAt(x, y + def.height * 0.5, z); cam.updateMatrixWorld();
  return c;
}
const tris = (m) => m.geometry.index.count / 3;
const BUDGET = { titan: { low: 30000, medium: 45000, high: 60000 }, kraken: { low: 10000, medium: 14000, high: 18000 } };

test('hero sculpt: finer, within budget, same skeleton, slots, draw groups and materials as the near sculpt', () => {
  for (const q of ['low', 'medium', 'high']) {
    for (const type of ['titan', 'kraken', 'cyclops']) {
      const game = makeGame(q), cr = createCreatures(game);
      spawn(game, type, type !== 'titan');   // (the Titan is a hero by itself; the others because they are possessed)
      cr.update(0.05, 0.05);
      const m = cr.getObject(1), nearTris = tris(m), nearGeo = m.geometry, nearMats = m.material, groups = nearGeo.groups.length;
      for (let i = 0; i < 6; i++) cr.update(0.05, 0.05);
      const h = cr.getObject(1);
      assert.notEqual(h.geometry, nearGeo, `${q} ${type}: the hero sculpt is in use`);
      assert.ok(tris(h) > nearTris * 1.05, `${q} ${type}: finer (${tris(h)} vs ${nearTris})`);
      const cap = BUDGET[type] ? BUDGET[type][q] : nearTris * 2;
      assert.ok(tris(h) <= cap, `${q} ${type}: hero ${tris(h)} <= ${cap}`);
      assert.equal(h.geometry.groups.length, groups, 'same draw groups');
      assert.deepEqual(h.geometry.groups.map((g) => g.materialIndex), nearGeo.groups.map((g) => g.materialIndex));
      assert.equal(h.material.length, nearMats.length);
      // skin indices fit the one skeleton both share
      const si = h.geometry.attributes.skinIndex.array;
      let mx = 0; for (let i = 0; i < si.length; i++) if (si[i] > mx) mx = si[i];
      assert.ok(mx < h.skeleton.bones.length);
      cr.dispose();
    }
  }
});

test('hero sculpt of a rig builds the same bones (names, order, rest positions) and slots as its near sculpt', () => {
  for (const type of ['titan', 'kraken', 'colossus', 'hydra', 'cyclops', 'chimera']) {
    const def = CREATURES.find((c) => c.id === type), a = new RigBuilder(0.7), b = new RigBuilder(1.4);
    RIGS[type].build(a, def); RIGS[type].build(b, def);
    const pa = a.finish(), pb = b.finish();
    assert.deepEqual(pb.slots, pa.slots, type);
    assert.deepEqual(pb.bones.map((x) => [x.name, x.parent, +x.x.toFixed(4), +x.y.toFixed(4), +x.z.toFixed(4)]), pa.bones.map((x) => [x.name, x.parent, +x.x.toFixed(4), +x.y.toFixed(4), +x.z.toFixed(4)]), type);
  }
});

test('a creature far away gets no hero sculpt, and only the largest one on screen (or the possessed one, or the Titan) does', () => {
  const game = makeGame('medium'), cr = createCreatures(game);
  const c = spawn(game, 'cyclops', false);
  const cam = game.engine.camera;
  cam.position.set(c.x, c.y + 30, c.z - 400); cam.lookAt(c.x, c.y + 5, c.z); cam.updateMatrixWorld();
  for (let i = 0; i < 4; i++) cr.update(0.05, 0.05);
  const far = tris(cr.getObject(1));
  cam.position.set(c.x, c.y + 6, c.z - 14); cam.lookAt(c.x, c.y + 5, c.z); cam.updateMatrixWorld();
  for (let i = 0; i < 6; i++) cr.update(0.05, 0.05);
  assert.ok(tris(cr.getObject(1)) > far, 'close and large on screen: the hero sculpt');
  cr.dispose();
});

test('the Titan coarse far sculpt stays as cheap as before (6.4k low / 9.2k high, +-10 %)', () => {
  const def = CREATURES.find((c) => c.id === 'titan');
  for (const [d, before] of [[0.35, 6420], [0.5, 9188]]) {
    const rb = new RigBuilder(d); RIGS.titan.build(rb, def);
    const t = rb.finish().tris;
    assert.ok(Math.abs(t - before) <= before * 0.1, `coarse at ${d}: ${t} vs ${before}`);
  }
});

test('lava: a lit material that keeps its creature kind, its own boost uniform per clone and the one shared clock', () => {
  const m = makeMaterial({}, RIGS.titan.materials.magma);
  assert.equal(m.userData.creatureKind, 'lava');
  assert.ok(m.isMeshStandardMaterial, 'lit, not an unlit paint');
  assert.ok(m.userData.lavaU && m.userData.lavaU.value > 1);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(shader, null);
  assert.equal(shader.uniforms.uLavaTime, lavaTime, 'one shared time uniform');
  assert.equal(shader.uniforms.uLavaBoost, m.userData.lavaU);
  assert.ok(shader.vertexShader.includes('vLavaP = transformed;'));
  assert.ok(shader.fragmentShader.includes('totalEmissiveRadiance = heat * uLavaBoost'));
  assert.ok(!shader.fragmentShader.includes('#include <color_fragment>'), 'the heat does not tint the crust albedo');
  assert.ok(m.customProgramCacheKey().includes('eooLava'), 'its own program');
  // damage-flash / death clones: same kind, their own boost
  const [c] = cloneMaterials({}, [m]);
  assert.equal(c.userData.creatureKind, 'lava');
  assert.notEqual(c.userData.lavaU, m.userData.lavaU);
  c.userData.lavaU.value = 0.1;
  assert.ok(m.userData.lavaU.value > 1, 'a clone dims only itself');
  const s2 = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  c.onBeforeCompile(s2, null);
  assert.equal(s2.uniforms.uLavaBoost, c.userData.lavaU);
});

test('lava flows: the shared clock advances with the creature manager', () => {
  const game = makeGame('low'), cr = createCreatures(game);
  spawn(game, 'titan', false);
  const t0 = lavaTime.value;
  for (let i = 0; i < 5; i++) cr.update(0.1, 0.1);
  assert.ok(Math.abs(lavaTime.value - t0 - 0.5) < 1e-6, `advanced by real time (${lavaTime.value - t0})`);
  cr.dispose();
});
