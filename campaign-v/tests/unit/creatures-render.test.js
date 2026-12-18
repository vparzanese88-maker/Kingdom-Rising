// Creature renderer against a stub engine (no WebGL): every creature type builds and poses without NaN in every
// animation, far creatures fall back to merged materials without a shadow pass while the largest on screen keep full
// detail, and the hydra shows as many heads as its data says.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCreatures } from '../../src/render/creatures.js';
import { CREATURES } from '../../src/sim/data/creatures.js';
import { generateWorld, heightAt } from '../../src/sim/world.js';

const ANIMS = ['idle', 'walk', 'run', 'fly', 'swim', 'attack', 'roar', 'cast', 'die', 'sleep'];

function makeGame() {
  const world = generateWorld(7);
  const state = { world, time: { t: 100 }, creatures: [], god: { id: 'zeus' } };
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 30000);
  const engine = {
    scene: new THREE.Scene(), groups: { beings: new THREE.Group() }, quality: { name: 'medium' }, camera,
    env: { sunDir: new THREE.Vector3(0.3, 0.8, 0.2).normalize(), night: 0 },
  };
  const handlers = {};
  const events = { on(t, f) { (handlers[t] || (handlers[t] = [])).push(f); return () => {}; }, emit(t, e) { for (const f of handlers[t] || []) f(e); } };
  return { engine, state, events, sim: { api: {} }, speed: 1 };
}
let nextId = 1;
function creature(state, type, x, z, o = {}) {
  const def = CREATURES.find((c) => c.id === type), w = state.world;
  const fly = def.loco === 'fly', swim = def.loco === 'swim';
  const c = { id: nextId++, type, x, z, y: swim ? w.seaLevel : Math.max(heightAt(w, x, z), w.seaLevel) + (fly ? def.height * 2 + 12 : 0), heading: 0, speed: 0,
    stance: def.temper, owner: 'god', hp: def.hp, maxHp: def.hp, scale: 1, anim: 'idle', target: null, possessed: false, alive: true, bornT: 0, data: {}, ...o };
  state.creatures.push(c);
  return c;
}
function look(cam, x, y, z, tx, ty, tz) { cam.position.set(x, y, z); cam.lookAt(tx, ty, tz); cam.updateMatrixWorld(); }
function bonesFinite(mesh) {
  for (const b of mesh.skeleton.bones) {
    for (const v of b.matrixWorld.elements) if (!Number.isFinite(v)) return b.name;
  }
  return null;
}

test('every creature type builds and poses without NaN in all ten animations', () => {
  const game = makeGame(), cr = createCreatures(game), st = game.state;
  const list = CREATURES.map((d, i) => creature(st, d.id, 200 + (i % 6) * 40, 300 + Math.floor(i / 6) * 40));
  look(game.engine.camera, 300, 250, 100, 300, 0, 340);
  for (const a of ANIMS) {
    for (const c of list) { c.anim = a; c.alive = a !== 'die'; }
    for (let f = 0; f < 6; f++) { st.time.t += 0.1; cr.update(0.1, 0.1); }
    for (const c of list) {
      const m = cr.getObject(c.id);
      assert.ok(m, `${c.type} has a rig`);
      m.updateMatrixWorld(true);
      assert.equal(bonesFinite(m), null, `${c.type} bones finite in ${a}`);
    }
  }
  assert.equal(cr.count(), CREATURES.length);
  cr.dispose();
});

test('far creatures draw merged materials with no shadow pass; the largest on screen keep full detail', () => {
  const game = makeGame(), cr = createCreatures(game), st = game.state, cam = game.engine.camera;
  const list = [];
  for (let i = 0; i < 30; i++) list.push(creature(st, ['minotaur', 'centaur', 'cyclops', 'spartos', 'chimera'][i % 5], 100 + (i % 6) * 30, 200 + Math.floor(i / 6) * 30));
  // close above one of them: only a handful are large enough on screen for full detail
  const c0 = list[0];
  look(cam, c0.x, heightAt(st.world, c0.x, c0.z) + 14, c0.z - 22, c0.x, heightAt(st.world, c0.x, c0.z) + 2, c0.z);
  for (let f = 0; f < 3; f++) cr.update(0.05, 0.05);
  const near = list.filter((c) => cr.getObject(c.id).castShadow);
  assert.ok(near.length >= 1 && near.length <= 8, `a few near rigs cast shadows (${near.length})`);
  assert.ok(near.includes(c0), 'the creature in front of the camera is in full detail');
  let farMerged = 0;
  for (const c of list) {
    const m = cr.getObject(c.id);
    if (!m.castShadow) { assert.ok(Array.isArray(m.material) && m.material.length < m.geometry.groups.length + 1); if (m.material.some((x) => x.name.startsWith('creature-far'))) farMerged++; }
  }
  assert.ok(farMerged >= 20, `distant creatures use merged materials (${farMerged})`);
  // from far away nothing is near; geometry draws fewer groups than the full rig
  look(cam, 2000, 1500, 2000, 150, 0, 250);
  for (let f = 0; f < 2; f++) cr.update(0.05, 0.05);
  for (const c of list) {
    const m = cr.getObject(c.id);
    assert.equal(m.castShadow, false);
    // a few pixels tall: every lit surface and the eyes' glow in one draw
    assert.equal(m.geometry.groups.length, 1, `${c.type} draws its body once when tiny (the chimera's small jet of flame included)`);
    m.updateMatrixWorld(true);
    assert.equal(bonesFinite(m), null);
  }
  // a distant creature that is hurt flashes in its far look: the flash does not drag it back into full detail
  const hurt = list[3], hm = cr.getObject(hurt.id), groupsFar = hm.geometry.groups.length;
  hurt.hp -= hurt.maxHp * 0.2;
  cr.update(0.05, 0.05);
  assert.equal(hm.castShadow, false);
  assert.equal(hm.geometry.groups.length, groupsFar);
  assert.equal(hm.material.length, groupsFar, 'the flash clones match the far draw groups');
  assert.ok(hm.material.every((m) => m.name.startsWith('creature-far')), 'and are clones of the far materials');
  for (let f = 0; f < 12; f++) cr.update(0.05, 0.05);
  assert.equal(hm.material, cr.getObject(list[8].id).material, 'after the flash it shares the far materials of its kind again');
  // a possessed creature is always in full detail (the follow camera sits on it)
  list[7].possessed = true;
  cr.update(0.05, 0.05);
  assert.equal(cr.getObject(list[7].id).castShadow, true);
  cr.dispose();
});

test('tiny creatures: the ghost draws once, the phoenix keeps its flame and the titan its magma', () => {
  const game = makeGame(), cr = createCreatures(game), st = game.state, cam = game.engine.camera;
  const types = ['shade', 'phoenix', 'titan', 'kraken', 'dragon'];
  const list = types.map((t, i) => creature(st, t, 200 + i * 40, 300));
  // close: the full rigs, several draws each
  const full = {};
  for (const c of list) { look(cam, c.x, c.y + 10, c.z - 30, c.x, c.y + 4, c.z); cr.update(0.05, 0.05); full[c.type] = cr.getObject(c.id).geometry.groups.length; }
  look(cam, 3000, 2200, 3000, 280, 0, 300);
  for (let f = 0; f < 2; f++) cr.update(0.05, 0.05);
  const kinds = (c) => { const m = cr.getObject(c.id); return m.geometry.groups.map((g) => m.material[g.materialIndex].userData.creatureKind).join(','); };
  const got = Object.fromEntries(list.map((c) => [c.type, kinds(c)]));
  assert.ok(full.shade >= 3, `the shade's full rig has ghost, mist and glow draws (${full.shade})`);
  assert.equal(got.shade, 'ghost', 'its shroud, mist and eyes fold into one translucent draw');
  assert.equal(got.phoenix, 'std,flame');
  assert.equal(got.titan, 'std,glow');
  assert.equal(got.kraken, 'std');
  assert.equal(got.dragon, 'std');
  for (const c of list) {
    const m = cr.getObject(c.id);
    for (const x of m.material) assert.ok(Number.isFinite(x.opacity) && x.opacity > 0 && x.opacity <= 1, `${c.type} opacity ${x.opacity}`);
    m.updateMatrixWorld(true);
    assert.equal(bonesFinite(m), null);
  }
  // middle distance: the shade's two ghost materials still share one draw, the mist and eyes keep theirs
  const sh = list[0];
  look(cam, sh.x, sh.y + 40, sh.z - 220, sh.x, sh.y, sh.z);
  for (let f = 0; f < 2; f++) cr.update(0.05, 0.05);
  const mid = cr.getObject(sh.id);
  assert.equal(mid.castShadow, false);
  assert.equal(kinds(sh).split(',').filter((k) => k === 'ghost').length, 1, kinds(sh));
  cr.dispose();
});

test('the hydra shows data.heads heads and grows new ones', () => {
  const game = makeGame(), cr = createCreatures(game), st = game.state, cam = game.engine.camera;
  const h = creature(st, 'hydra', 300, 300, { data: { heads: 7 } });
  look(cam, 300, 80, 240, 300, 0, 300);
  for (let f = 0; f < 3; f++) cr.update(0.05, 0.05);
  const m = cr.getObject(h.id);
  const shown = () => { let n = 0; for (const b of m.skeleton.bones) if (/^n\d+_0$/.test(b.name) && b.scale.x > 0.5) n++; return n; };
  assert.equal(shown(), 7);
  h.data.heads = 11;
  for (let f = 0; f < 60; f++) { st.time.t += 0.1; cr.update(0.1, 0.1); }
  assert.equal(shown(), 11, 'two quarters of its life lost: eleven heads');
  h.data.heads = 99;
  for (let f = 0; f < 60; f++) { st.time.t += 0.1; cr.update(0.1, 0.1); }
  assert.equal(shown(), 13, 'capped at the necks the rig carries');
  m.updateMatrixWorld(true);
  assert.equal(bonesFinite(m), null);
  cr.dispose();
});
