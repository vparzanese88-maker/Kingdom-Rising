// Ground decals drape over the terrain, and re-drape only when their ground changes: a height edit elsewhere or a
// sea that stays below them leaves the drape as it is (in the world's end the land and sea change many times a
// second, and re-draping every decal each time cost more than the rest of the effects together). (No WebGL needed.)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createDecals, STYLE } from '../../src/render/fx/decals.js';
import { generateWorld, heightAt, sculpt } from '../../src/sim/world.js';

function setup() {
  const world = generateWorld(7);
  const game = { state: { world } };
  const fog = { uniforms: {}, vertex: (v) => v };
  const decals = createDecals(game, new THREE.Group(), { uTime: { value: 0 }, uLight: { value: new THREE.Vector3(1, 1, 1) } }, fog);
  return { world, game, decals };
}
/** a spot of dry land well above the sea */
function land(world) {
  for (let x = -600; x < 600; x += 40) for (let z = -600; z < 600; z += 40) {
    let lo = Infinity;
    for (let dx = -40; dx <= 40; dx += 10) for (let dz = -40; dz <= 40; dz += 10) lo = Math.min(lo, heightAt(world, x + dx, z + dz));
    if (lo > world.seaLevel + 8) return { x, z, lo };
  }
  throw new Error('no dry land');
}

test('a decal re-drapes only when an edit reaches its ground or the sea climbs over it', () => {
  const { world, decals } = setup();
  const { x, z, lo } = land(world);
  const d = decals.acquire(STYLE.RING);
  const pa = d.geo.attributes.position;
  d.place(x, z, 30);
  const v0 = pa.version;
  assert.ok(v0 > 0, 'draped once');
  const y = (i) => pa.array[i * 3 + 1];
  assert.ok(Math.abs(y(0) - (heightAt(world, pa.array[0], pa.array[2]) + 0.3)) < 1e-3, 'lies on the ground');

  // nothing changed: no work
  d.place(x, z, 30);
  assert.equal(pa.version, v0);

  // the land is reshaped far away (and the edit is announced): the drape holds
  const far = sculpt(world, x + 400, z + 400, 20, 'raise', 5);
  assert.ok(far);
  decals.heightChanged(far);
  d.place(x, z, 30);
  assert.equal(pa.version, v0, 'an edit 400 m away does not touch it');

  // the land under it is raised: it follows
  const near = sculpt(world, x, z, 15, 'raise', 6);
  decals.heightChanged(near);
  d.place(x, z, 30);
  assert.ok(pa.version > v0, 'an edit underneath re-drapes it');
  assert.ok(Math.abs(y(0) - (heightAt(world, pa.array[0], pa.array[2]) + 0.3)) < 1e-3, 'onto the new ground');
  const v1 = pa.version;

  // an edit nobody announced: the decal cannot know where it was, so it re-drapes to be safe
  sculpt(world, x + 400, z - 400, 20, 'raise', 5);
  d.place(x, z, 30);
  assert.ok(pa.version > v1);
  const v2 = pa.version;

  // the sea rises but stays below all of its ground: nothing to do
  let ground = Infinity;
  for (let i = 0; i < pa.count; i++) ground = Math.min(ground, y(i) - 0.3);
  assert.ok(ground > lo - 4);
  world.seaLevel = ground - 1;
  d.place(x, z, 30);
  assert.equal(pa.version, v2);
  // the sea climbs over part of it: the drape rides the water there
  world.seaLevel = ground + 1;
  d.place(x, z, 30);
  assert.ok(pa.version > v2);
  let onSea = 0;
  for (let i = 0; i < pa.count; i++) if (Math.abs(y(i) - (world.seaLevel + 0.3)) < 1e-3) onSea++;
  assert.ok(onSea > 0, 'some of it now lies on the water');

  // moving or growing always re-drapes
  const v3 = pa.version;
  d.place(x, z, 31);
  assert.ok(pa.version > v3);
  decals.dispose();
});

test('a decal on a new world never trusts the drape it had on the old one', () => {
  const a = setup(), b = generateWorld(8);
  const { x, z } = land(a.world);
  const d = a.decals.acquire(STYLE.GLOW), pa = d.geo.attributes.position;
  d.place(x, z, 20);
  const v0 = pa.version;
  b.heightVersion = a.world.heightVersion; b.seaLevel = a.world.seaLevel;
  a.game.state.world = b;
  d.place(x, z, 20);
  assert.ok(pa.version > v0);
  assert.ok(Math.abs(pa.array[1] - (Math.max(heightAt(b, pa.array[0], pa.array[2]), b.seaLevel) + 0.3)) < 1e-3);
  a.decals.dispose();
});

test('the tide of light (an overlay drawn without depth) carries no point glints that would float on roofs', () => {
  const { decals } = setup();
  const d = decals.acquire(STYLE.SWEEP);
  d.overlay(true);
  const mat = d.mesh.material, src = mat.fragmentShader;
  assert.equal(mat.defines.STYLE, STYLE.SWEEP);
  assert.equal(mat.depthTest, false, 'drawn over the scene');
  const a = src.indexOf('#elif STYLE == ' + STYLE.SWEEP), b = src.indexOf('#elif', a + 5);
  assert.ok(a > 0 && b > a, 'the sweep branch is found');
  const branch = src.slice(a, b);
  assert.ok(!/spark|pow\(fxNoise/.test(branch), 'no sparkle term in the sweep');
  assert.ok(/band/.test(branch) && /rgb\s*=/.test(branch), 'the band of light remains');
});
