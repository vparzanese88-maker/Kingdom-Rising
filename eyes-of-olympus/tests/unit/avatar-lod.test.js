// The god's levels of detail: a coarse FAR meshing and the tier's NEAR meshing of the same god on one skeleton and one
// material set, the avatar drawing FAR in the corner of the divine view and NEAR once the figure fills the frame, and
// the two-sided translucent materials drawn in a single pass.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildFigure, buildLevel } from '../../src/render/avatar/figure.js';
import { createAvatarMaterials } from '../../src/render/avatar/materials.js';
import { createGodAvatar, LOD } from '../../src/render/godAvatar.js';
import { GODS, GOD_BY_ID } from '../../src/sim/data/gods.js';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';

const hardTris = (lv) => lv.colourMeshes.filter((m) => m.name.startsWith('god-hard')).reduce((s, m) => s + m.geometry.index.count / 3, 0);

test('LOD table: every tier has a FAR level coarser than its NEAR level, and FAR stays light at low', () => {
  for (const q of ['low', 'medium', 'high', 'ultra']) {
    assert.ok(LOD[q] && LOD[q].far > LOD[q].near && LOD[q].near >= 1, `${q}: far ${LOD[q].far} coarser than near ${LOD[q].near}`);
  }
  assert.ok(LOD.low.far >= 2 && LOD.medium.far > LOD.medium.near);
});

test('a second level shares the skeleton and the materials, is much lighter, and setLevel shows one level at a time', () => {
  for (const id of ['athena', 'hera']) {
    const god = GOD_BY_ID[id];
    const fig = buildFigure({}, god, LOD.low.far);
    const i = buildLevel({}, fig, LOD.low.near);
    assert.equal(i, 1);
    const [far, near] = fig.levels;
    assert.ok(far.triangles < near.triangles * 0.55, `${id}: far ${far.triangles} vs near ${near.triangles}`);
    assert.ok(far.triangles > 10000, `${id}: far is still a sculpted figure (${far.triangles})`);
    // round hard pieces (regalia, attributes) thin out on the coarse level
    assert.ok(hardTris(far) < hardTris(near), `${id}: hard pieces ${hardTris(far)} < ${hardTris(near)}`);
    for (const m of near.colourMeshes) {
      assert.equal(m.skeleton, fig.rig.skeleton, 'bound to the one skeleton');
      assert.ok(Object.values(fig.materials).includes(m.material), 'one material set');
    }
    assert.equal(fig.level, 0); assert.equal(fig.triangles, far.triangles);
    assert.ok(far.group.visible && !near.group.visible);
    fig.setLevel(1);
    assert.ok(!far.group.visible && near.group.visible);
    assert.equal(fig.triangles, near.triangles); assert.equal(fig.detail, LOD.low.near);
    // head hiding and shadow casting reach every level
    fig.setHeadVisible(false);
    for (const lv of fig.levels) for (const m of lv.headMeshes) assert.equal(m.visible, false);
    fig.setCastShadow(true);
    for (const lv of fig.levels) for (const m of lv.colourMeshes) assert.equal(m.castShadow, true);
    fig.dispose();
  }
});

test('two-sided translucent avatar materials draw in one pass (the depth pre-pass settles what shows)', () => {
  const m = createAvatarMaterials({}, GODS[0].palette);
  assert.equal(m.depth.forceSinglePass, true);
  assert.equal(m.cloth.forceSinglePass, true);
  assert.equal(m.hard.forceSinglePass, true);
});

test('the avatar draws FAR in the corner of the divine view and NEAR once the figure fills the frame', () => {
  const events = new EventBus();
  const sim = new Simulation(events);
  sim.newGame({ seed: 77, godId: 'apollo', peopleId: 'pedioi' });
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 30000);
  const rig = { mode: 'divine', focus: { x: 0, y: 20, z: 200 }, yaw: 0.6, pitch: 0.72, dist: 340 };
  const place = () => {
    const cp = Math.cos(rig.pitch), f = rig.focus;
    camera.position.set(f.x + Math.sin(rig.yaw) * cp * rig.dist, f.y + Math.sin(rig.pitch) * rig.dist, f.z + Math.cos(rig.yaw) * cp * rig.dist);
    camera.lookAt(f.x, f.y, f.z); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  };
  const scene = new THREE.Scene();
  const env = { sunDir: new THREE.Vector3(0.4, 0.8, 0.3).normalize(), sunColor: new THREE.Color(1, 0.95, 0.9), sunIntensity: 3, fogColor: new THREE.Color(0.6, 0.7, 0.8), skyColor: new THREE.Color(0.4, 0.5, 0.7), windDir: new THREE.Vector2(1, 0), windSpeed: 4, night: 0 };
  const game = {
    get state() { return sim.state; }, events, mode: 'play',
    engine: { scene, camera, cameraRig: rig, env, quality: { name: 'medium' } },
    controller: { hover: null, selectedPower: null, isChannelling: () => false },
  };
  const av = createGodAvatar(game);
  place();
  for (let i = 0; i < 40; i++) av.update(1 / 30, 1 / 30);
  let info = av.info();
  assert.ok(info.ready && info.framed);
  assert.equal(info.level, 0, 'FAR in the corner of the view');
  const farTris = info.triangles;
  // a long lens on a low camera: the god, standing beyond the focus at full height, fills the frame
  rig.pitch = 0.03; camera.fov = 14; place();
  for (let i = 0; i < 120; i++) { av.update(1 / 30, 1 / 30); place(); }
  info = av.info();
  assert.ok(!info.framed && info.seen > 0.5, `standing beyond the focus, in view (${info.seen})`);
  assert.equal(info.level, 1, 'NEAR when it fills the frame');
  assert.ok(info.triangles > farTris * 1.3, `NEAR is the finer meshing (${info.triangles} vs ${farTris})`);
  // and back to FAR with the ordinary lens
  camera.fov = 50; rig.pitch = 0.72; place();
  for (let i = 0; i < 60; i++) av.update(1 / 30, 1 / 30);
  assert.equal(av.info().level, 0);
  // the debug override
  av.forceLevel(1); av.update(1 / 30, 1 / 30);
  assert.equal(av.info().level, 1);
  av.forceLevel(null); av.update(1 / 30, 1 / 30);
  assert.equal(av.info().level, 0);
});
