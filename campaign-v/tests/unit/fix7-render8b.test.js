// Fix wave 7 (render 8), second pass after the verifier:
//   H1 the 'low' preset's frame-to-frame peak: the far shadow cascade (refreshed every third frame) no longer draws the
//      animated casting parts of the material pools (crops, sails, flags …) — the same rule as the walls and aqueducts;
//   H3 hearth fires: flames and decals draw in one pass (not three.js's back-then-front pair for transparent
//      double-sided materials); ground pools of firelight only for hearths in view and within POOL_REACH; the flame
//      gain follows the night exposure so a close-up flame at night keeps its orange instead of burning out pale.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Batch, gatePoolShadows } from '../../src/render/structures/instancing.js';
import { createDecals, STYLE } from '../../src/render/fx/decals.js';
import { POOL_REACH, poolFade, flameGain } from '../../src/render/fx/hearths.js';
import { generateWorld } from '../../src/sim/world.js';
import { readFileSync } from 'node:fs';

function part(w, h, d, mat) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.deleteAttribute('uv'); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  return { geo: g, mat };
}

test('H1: a pool\'s animated casting parts can be kept out of one cascade and are restored after', () => {
  const root = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ vertexColors: true }), wood = new THREE.MeshStandardMaterial({ vertexColors: true });
  const mats = { get: (k) => (k === 'wood' ? wood : stone) };
  const model = { r: 7, h: 9, groups: [{ parts: [part(10, 8, 10, 'stone')] }, { anim: { spin: 1, pivot: [0, 8, 0] }, parts: [part(9, 0.4, 1, 'wood')] }] };
  const batch = new Batch(root, model, mats);
  batch.add({ base: new THREE.Matrix4(), tint: new THREE.Color(1, 1, 1), phase: 0 });
  const pools = root.children.filter((c) => c.isBatchedMesh && c.name.startsWith('structures-pool'));
  const casting = pools.filter((p) => p.castShadow);
  assert.equal(casting.length, 1, 'the animated wood part casts from its pool (static stone through the proxy)');
  gatePoolShadows(root, false);
  assert.ok(pools.every((p) => !p.castShadow), 'gated: no pool casts');
  gatePoolShadows(root, true);
  assert.deepEqual(pools.map((p) => p.castShadow), pools.map((p) => p === casting[0]), 'restored exactly');
  gatePoolShadows(new THREE.Group(), false); // a root without pools: no-op
});

test('H1: the low far cascade is gated in structures.js by the walls\' rule', () => {
  const src = readFileSync(new URL('../../src/render/structures.js', import.meta.url), 'utf8');
  assert.match(src, /gatePoolShadows\(root, !\(q === 'low' && cs && \(cs\.i > 0 \|\| cs\.texel > 1\.5\)\)\)/);
  assert.match(src, /restore\(\) \{\s*gatePoolShadows\(root, true\)/);
});

test('H3: decals draw in a single pass (a double-sided transparent material would otherwise cost two calls)', () => {
  const game = { state: { world: generateWorld(7) } };
  const decals = createDecals(game, new THREE.Group(), { uTime: { value: 0 }, uLight: { value: new THREE.Vector3(1, 1, 1) } }, { uniforms: {}, vertex: (v) => v });
  for (const s of [STYLE.LIGHT, STYLE.RING]) {
    const d = decals.acquire(s);
    assert.equal(d.mat.side, THREE.DoubleSide);
    assert.equal(d.mat.forceSinglePass, true, `style ${s}`);
    decals.release(d);
  }
  const hs = readFileSync(new URL('../../src/render/fx/hearths.js', import.meta.url), 'utf8');
  assert.match(hs, /material\.forceSinglePass = true/, 'the flames too');
});

test('H3: firelight pools fade out with distance and are gone past POOL_REACH', () => {
  assert.ok(POOL_REACH[0] >= 350 && POOL_REACH[1] <= 700 && POOL_REACH[0] < POOL_REACH[1]);
  assert.equal(poolFade(0), 1);
  assert.equal(poolFade(POOL_REACH[0]), 1);
  assert.equal(poolFade(POOL_REACH[1]), 0);
  assert.equal(poolFade(1600), 0, 'a far rival hearth lays no pool');
  let prev = 1;
  for (let d = 0; d <= 800; d += 10) { const f = poolFade(d); assert.ok(f <= prev + 1e-12); prev = f; }
});

test('H3: the flame gain drops with the night exposure (keeps its colour) and is unchanged by day', () => {
  const day = flameGain(0, 0.8), night = flameGain(1, 1.75), nightRaw = flameGain(1, 1);
  assert.ok(Math.abs(day - 1.4) < 1e-9, 'day gain, exposure under 1 ignored');
  assert.ok(night < nightRaw * 0.7, 'divided by the opened-up night exposure');
  assert.ok(night * 1.75 < 0.75, 'after exposure the night flame stays below ~0.75 (orange, not white)');
  assert.ok(night > 0.2, 'but stays bright enough to read');
  assert.equal(flameGain(0.5, NaN), flameGain(0.5, 1));
});
