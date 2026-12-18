// Pooled structure draws: parts of one material share one BatchedMesh whether they cast a shadow or not, and whether
// they are animated or not; the shadow pass draws only the parts that cast, the main pass draws them all; removing
// owners frees their instances and the pool stops casting once no casting part is left. (No WebGL needed.)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Batch, poolStats, disposePools, getShadowProxy } from '../../src/render/structures/instancing.js';

function part(w, h, d, mat) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.deleteAttribute('uv'); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  return { geo: g, mat };
}

function owner(x) {
  return { base: new THREE.Matrix4().makeTranslation(x, 0, 0), tint: new THREE.Color(1, 1, 1), phase: 0 };
}

test('one pool per material serves casting, non-casting and animated parts; static shadows go through the proxy', () => {
  const root = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ vertexColors: true }), wood = new THREE.MeshStandardMaterial({ vertexColors: true });
  const mats = { get: (k) => (k === 'wood' ? wood : stone) };
  const model = {
    r: 7, h: 9,
    groups: [
      { parts: [part(10, 8, 10, 'stone'), part(0.4, 0.4, 0.4, 'stone'), part(6, 1, 6, 'wood')] },
      { anim: { spin: 1, pivot: [0, 8, 0] }, parts: [part(3, 0.3, 0.3, 'wood')] },
      { anim: { spin: 0.2, pivot: [0, 9, 0] }, parts: [part(9, 0.4, 1, 'wood')] },
    ],
  };
  // the distant model: one block
  const lo = { r: 7, h: 8, groups: [{ parts: [part(10, 8, 10, 'stone')] }] };
  const batch = new Batch(root, model, mats, { lo });
  const owners = [owner(0), owner(30), owner(60)];
  for (const o of owners) batch.add(o);
  // two materials → two pools, one call each in the main pass
  assert.deepEqual(poolStats(root), { draws: 2, instances: 15, vertices: 5 * 36 });
  const pools = root.children.filter((c) => c.isBatchedMesh && c.name.startsWith('structures-pool'));
  assert.equal(pools.length, 2);
  const sPool = pools.find((p) => p.material === stone), wPool = pools.find((p) => p.material === wood);
  // static parts never cast from their pools; the big animated sail still does (from the wood pool)
  assert.ok(!sPool.castShadow, 'the stone pool has no animated caster');
  assert.ok(wPool.castShadow, 'the wood pool casts its animated sail');

  const renderer = { coordinateSystem: THREE.WebGLCoordinateSystem };
  const cam = new THREE.OrthographicCamera(-500, 500, 500, -500, -500, 500);
  cam.position.set(0, 100, 0); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const drawn = (mesh, shadow) => {
    if (shadow) mesh.onBeforeShadow(renderer, mesh, cam, cam, mesh.geometry, null);
    else mesh.onBeforeRender(renderer, null, cam, mesh.geometry, mesh.material);
    return mesh._multiDrawCount;
  };
  assert.equal(drawn(sPool, false), 6);
  assert.equal(drawn(wPool, false), 9);
  assert.equal(drawn(wPool, true), 3, 'only the sails in the wood pool shadow pass');
  assert.equal(drawn(wPool, false), 9, 'the main pass still draws the parts the shadow pass hid');

  // the shadow proxy: the static casting parts of each model merged (block + platform; the knob is too small), and
  // the distant model's lighter proxy beside it
  const proxy = getShadowProxy(root);
  assert.ok(proxy && proxy.list.length === 3);
  assert.equal(proxy.vUsed, 2 * 36 + 36);
  assert.equal(proxy.mesh.visible, false, 'invisible to the main pass');
  proxy.cull(undefined);
  assert.equal(proxy.mesh.visible, true);
  assert.equal(drawn(proxy.mesh, true), 3, 'no cascade information: every building, one proxy each');
  const lodOf = (o) => (proxy.mesh.getVisibleAt(o['bi#'].hi) ? 'hi' : proxy.mesh.getVisibleAt(o['bi#'].lo) ? 'lo' : '-');
  assert.deepEqual(owners.map(lodOf), ['lo', 'lo', 'lo']);
  // first cascade: the detailed proxy; a cascade whose receivers only the first two buildings can shadow
  proxy.cull({ i: 0, texel: 0.2, test: (x) => x < 40 });
  assert.deepEqual(owners.map(lodOf), ['hi', 'hi', '-']);
  assert.equal(drawn(proxy.mesh, true), 2);
  proxy.cull({ i: 2, texel: 1, test: () => true });
  assert.deepEqual(owners.map(lodOf), ['lo', 'lo', 'lo']);
  // too small for the cascade's texels: skipped
  proxy.cull({ i: 2, texel: 10, test: () => true });
  assert.equal(drawn(proxy.mesh, true), 0);
  proxy.restore();
  assert.equal(proxy.mesh.visible, false);

  // the animated beam turns; the static parts stay put
  const before = new THREE.Matrix4(), after = new THREE.Matrix4(), still = new THREE.Matrix4();
  const beamId = owners[0]['bi$'][3], platId = owners[0]['bi$'][2];
  wPool.getMatrixAt(beamId, before); wPool.getMatrixAt(platId, still);
  batch.update(1.3);
  wPool.getMatrixAt(beamId, after);
  assert.ok(!after.equals(before), 'the animated part moved');
  const s2 = new THREE.Matrix4(); wPool.getMatrixAt(platId, s2);
  assert.ok(s2.equals(still), 'the static part in the same pool did not');

  // removing owners frees instances (and their proxies); with no caster left a pool stops casting
  batch.remove(owners[1]); batch.remove(owners[2]);
  assert.equal(poolStats(root).instances, 5);
  assert.equal(proxy.list.length, 1);
  assert.equal(drawn(wPool, true), 1);
  batch.clear();
  assert.equal(poolStats(root).draws, 0);
  assert.equal(proxy.list.length, 0);
  assert.ok(!wPool.castShadow && !wPool.visible);
  disposePools(root);
  assert.equal(root.children.length, 0);
});

test('the shadow proxy draws a block hull where a cascade texel is as large as its cells', () => {
  const root = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ vertexColors: true });
  const mats = { get: () => stone };
  const fine = (w, h, d) => { const p = part(w, h, d, 'stone'); const g = new THREE.BoxGeometry(w, h, d, 8, 8, 8).toNonIndexed(); g.translate(0, h / 2, 0); p.geo = g; return p; };
  const model = { r: 8, h: 10, groups: [{ parts: [fine(12, 10, 12)] }] };
  const lo = { r: 8, h: 10, groups: [{ parts: [fine(12, 10, 12)] }] };
  const batch = new Batch(root, model, mats, { lo });
  assert.ok(batch.shadowBox, 'a block hull, much lighter than the distant model');
  const o = owner(0);
  batch.add(o);
  const proxy = getShadowProxy(root), e = o['bi#'];
  assert.ok(e.box >= 0 && e.cell >= 1);
  const lodOf = () => (proxy.mesh.getVisibleAt(e.hi) ? 'hi' : proxy.mesh.getVisibleAt(e.lo) ? 'lo' : proxy.mesh.getVisibleAt(e.box) ? 'box' : '-');
  proxy.cull({ i: 0, texel: 0.2, test: () => true });
  assert.equal(lodOf(), 'hi');
  proxy.cull({ i: 1, texel: e.cell * 0.5, test: () => true });
  assert.equal(lodOf(), 'lo');
  proxy.cull({ i: 1, texel: e.cell, test: () => true });
  assert.equal(lodOf(), 'box');
  assert.equal(proxy.stats.coarse, 1);
  proxy.boxTexels = Infinity;
  proxy.cull({ i: 1, texel: e.cell, test: () => true });
  assert.equal(lodOf(), 'lo', 'block hulls off');
  batch.remove(o);
  assert.equal(proxy.list.length, 0);
  assert.equal(proxy.live, 0, 'all three instances freed');
  disposePools(root);
});
