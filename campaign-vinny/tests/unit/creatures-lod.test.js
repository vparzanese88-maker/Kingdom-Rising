// Creature level of detail: far creatures that are small on screen (every far creature at low quality) swap to a
// coarser sculpt of the same rig, which shares the full rig's skeleton layout and materials, keeps the far look's draw
// kinds, and goes back to the full sculpt when the camera comes close.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCreatures } from '../../src/render/creatures.js';
import { CREATURES } from '../../src/sim/data/creatures.js';
import { generateWorld, heightAt } from '../../src/sim/world.js';

function makeGame(quality) {
  const world = generateWorld(7);
  const state = { world, time: { t: 100 }, creatures: [], god: { id: 'zeus' } };
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 30000);
  const engine = {
    scene: new THREE.Scene(), groups: { beings: new THREE.Group() }, quality: { name: quality }, camera,
    env: { sunDir: new THREE.Vector3(0.3, 0.8, 0.2).normalize(), night: 0 },
  };
  const events = { on() { return () => {}; }, emit() {} };
  return { engine, state, events, sim: { api: {} }, speed: 1 };
}
let nextId = 1;
function creature(state, type, x, z) {
  const def = CREATURES.find((c) => c.id === type), w = state.world;
  const fly = def.loco === 'fly', swim = def.loco === 'swim';
  const c = { id: nextId++, type, x, z, y: swim ? w.seaLevel : Math.max(heightAt(w, x, z), w.seaLevel) + (fly ? def.height * 2 + 12 : 0), heading: 0, speed: 0,
    stance: def.temper, owner: 'god', hp: def.hp, maxHp: def.hp, scale: 1, anim: 'walk', target: null, possessed: false, alive: true, bornT: 0, data: {} };
  state.creatures.push(c);
  return c;
}
function look(cam, x, y, z, tx, ty, tz) { cam.position.set(x, y, z); cam.lookAt(tx, ty, tz); cam.updateMatrixWorld(); }
const tris = (m) => { let n = 0; for (const g of m.geometry.groups) n += g.count; return n / 3; };
const kinds = (m) => m.geometry.groups.map((g) => m.material[g.materialIndex].userData.creatureKind).join(',');

test('distant small creatures draw a coarser sculpt with the same draws and bones; close ones the full one', () => {
  const game = makeGame('medium'), cr = createCreatures(game), st = game.state, cam = game.engine.camera;
  const list = CREATURES.map((d, i) => creature(st, d.id, 200 + (i % 6) * 40, 300 + Math.floor(i / 6) * 40));
  // close to each in turn: full sculpt
  const full = {};
  for (const c of list) {
    look(cam, c.x, c.y + 10, c.z - 30, c.x, c.y + 4, c.z); cr.update(0.05, 0.05);
    const m = cr.getObject(c.id);
    full[c.type] = { tris: tris(m), pos: m.geometry.attributes.position.count };
  }
  // far above, mid-sized on screen (tiny and not): every type cheaper, same draw kinds as without the coarse swap
  look(cam, 2600, 1900, 2600, 280, 0, 340);
  for (let f = 0; f < 3; f++) cr.update(0.05, 0.05);
  let cheaper = 0, total = 0, totalFull = 0;
  for (const c of list) {
    const m = cr.getObject(c.id);
    assert.equal(m.castShadow, false);
    const t = tris(m);
    total += t; totalFull += full[c.type].tris;
    if (t < full[c.type].tris * 0.9) cheaper++;
    m.updateMatrixWorld(true);
    for (const b of m.skeleton.bones) for (const v of b.matrixWorld.elements) assert.ok(Number.isFinite(v), `${c.type} bones finite`);
    for (const x of m.material) assert.ok(x && Number.isFinite(x.opacity), `${c.type} has a material for every draw`);
    // skin indices stay inside the shared skeleton
    const si = m.geometry.attributes.skinIndex.array;
    let mx = 0; for (let i = 0; i < si.length; i++) if (si[i] > mx) mx = si[i];
    assert.ok(mx < m.skeleton.bones.length, `${c.type} skin indices fit its skeleton`);
  }
  assert.ok(cheaper >= list.length * 0.7, `most types draw fewer triangles far away (${cheaper}/${list.length})`);
  assert.ok(total < totalFull * 0.8, `a far crowd costs less (${total} vs ${totalFull})`);
  const titan = list.find((c) => c.type === 'titan'), phoenix = list.find((c) => c.type === 'phoenix');
  assert.equal(kinds(cr.getObject(titan.id)), 'std,glow', 'the titan keeps its magma glow in the coarse far look');
  assert.equal(kinds(cr.getObject(phoenix.id)), 'std,flame', 'the phoenix keeps its flame');
  // back up close: the full sculpt again
  const c0 = list[0];
  look(cam, c0.x, c0.y + 10, c0.z - 30, c0.x, c0.y + 4, c0.z); cr.update(0.05, 0.05);
  assert.equal(tris(cr.getObject(c0.id)), full[c0.type].tris);
  cr.dispose();
});

test('at low quality every far creature is coarse, even mid-sized ones; at high only the small ones', () => {
  for (const [q, expectCoarse] of [['low', true], ['high', false]]) {
    const game = makeGame(q), cr = createCreatures(game), st = game.state, cam = game.engine.camera;
    // a file of centaurs walking away from the camera: more of them large on screen than NEAR_MAX keeps in full detail
    const list = [];
    for (let i = 0; i < 20; i++) list.push(creature(st, 'centaur', 300, 400 + i * 1.2));
    const c0 = list[0], h = CREATURES.find((d) => d.id === 'centaur').height;
    look(cam, 300, c0.y + h * 0.6, 390, 300, c0.y + h * 0.5, 430);
    for (let f = 0; f < 3; f++) cr.update(0.05, 0.05);
    const nearT = Math.max(...list.map((c) => tris(cr.getObject(c.id))));
    const far = list.filter((c) => !cr.getObject(c.id).castShadow);
    assert.ok(far.length >= 1, `${q}: some centaurs are far`);
    // mid-sized far ones: well above the small threshold on screen (720 px viewport, 50 degree field of view)
    const fpx = 720 / (2 * Math.tan((50 * Math.PI) / 360));
    const midFar = far.filter((c) => (h / Math.hypot(c.x - cam.position.x, c.z - cam.position.z)) * fpx > 66);
    assert.ok(midFar.length >= 1, `${q}: some far centaurs are still mid-sized on screen`);
    for (const c of midFar) {
      const t = tris(cr.getObject(c.id));
      if (expectCoarse) assert.ok(t < nearT * 0.9, `${q}: mid-sized far centaur is coarse (${t} vs ${nearT})`);
      else assert.equal(t, nearT, `${q}: mid-sized far centaur keeps the full sculpt`);
    }
    cr.dispose();
  }
});
