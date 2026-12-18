// Final audit C1, second round: the follow camera must keep the body in view next to trees and rocks AS THEY ARE
// DRAWN. It used to model a tree by its sim kind (a sim palm: a thin crown from 75 % of its height) while trees.js
// draws many sim palms as olives, figs, shrubs or cypresses, so an olive-drawn palm 3.2 m from a serpent hid it
// completely; and it tested rocks as cylinders the size of their solid core, while the drawn rocks reach 35-63 % wider.
// Now the rig tests voxel maps of the very models drawn (trees: the species trees.js renderKindFor picks, with its
// size jitter, turn and lean; rocks: the shape rocks.js draws, with its tilt). These tests do not go through the rig's
// own model: they ray-cast the real geometry, placed with an instance matrix written out here as trees.js / rocks.js
// write it, against the line from the lens to the focus.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCameraRig, sightClearance, rockClearance, treePlacement, treeHolds, ROCK_REACH, rockReach, TREE_REACH, treeProfile } from '../../src/render/cameraRig.js';
import { renderKindFor } from '../../src/render/vegetation/trees.js';
import { KINDS, buildTreeModel } from '../../src/render/vegetation/treeModels.js';
import { scatterRocks, buildRock } from '../../src/render/vegetation/rocks.js';
import { hash1 } from '../../src/render/vegetation/geo.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { FORM_BY_ID } from '../../src/sim/data/forms.js';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { heightAt } from '../../src/sim/world.js';

const MAT = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const KI = Object.fromEntries(KINDS.map((k, i) => [k, i]));
const LEAN = [0.05, 0.035, 0.1, 0.012, 0.07, 0.05, 0.04, 0.08, 0.06];   // trees.js, per KINDS entry
const ROCK_SHAPES = [[1, 0.78, 0.9], [1.3, 0.55, 0.95], [0.8, 1.3, 0.75]];
const models = new Map();
const treeModel = (k) => { if (!models.has(k)) models.set(k, buildTreeModel(KINDS[k])); return models.get(k); };
const rockGeos = new Map();
const rockGeo = (v, big) => { const key = v * 2 + (big ? 1 : 0); if (!rockGeos.has(key)) rockGeos.set(key, big ? buildRock(101 + v * 17, 3, ROCK_SHAPES[v]) : buildRock(301 + v * 29, 1, ROCK_SHAPES[v])); return rockGeos.get(key); };
const fertility = (w, x, z) => {
  const F = w.fertility, G = w.grid;
  if (!F || !G) return 0.5;
  const c = (v) => Math.max(0, Math.min(G - 1, v));
  const f = F[c(Math.round((z + w.size / 2) / w.cell)) * G + c(Math.round((x + w.size / 2) / w.cell))];
  return f === f ? f : 0.5;
};

/** The tree as trees.js draws it (rebuild + writeTree): meshes of its near model, or null (stump, under the sea). */
function treeMeshes(t, w, ground, lite) {
  const st = (t.state | 0) > 3 ? 0 : t.state | 0;
  if (st === 3) return null;
  const id = t.id | 0, Y = ground(t.x, t.z);
  const k = w ? renderKindFor(KI[t.kind] ?? 0, id, Y - (w.seaLevel || 0), fertility(w, t.x, t.z), lite) : KI[t.kind] ?? 0;
  if (w && w.seaLevel - Y > 0.5) return null;
  const SC = Math.max(0.05, Math.min(4, +t.scale || 1));
  const s = SC * (0.86 + 0.28 * hash1(id, 7)), sy = s * (0.9 + 0.22 * hash1(id, 13)), rot = hash1(id, 1) * 6.2831853, c = Math.cos(rot), sn = Math.sin(rot), lean = LEAN[k];
  const M = new THREE.Matrix4().fromArray([c * s, 0, -sn * s, 0, (hash1(id, 3) - 0.5) * 2 * lean * sy, sy, (hash1(id, 5) - 0.5) * 2 * lean * sy, 0, sn * s, 0, c * s, 0, t.x, Y, t.z, 1]);
  const m = treeModel(k), out = [];
  for (const g of st === 2 ? [m.near.bark] : [m.near.bark, m.near.leaf]) {
    const mesh = new THREE.Mesh(g, MAT); mesh.matrixAutoUpdate = false; mesh.matrix.copy(M); mesh.userData.what = `tree ${id} (${t.kind} drawn as ${KINDS[k]})`;
    out.push(mesh);
  }
  return out;
}
/** The rock as rocks.js draws it (scatterRocks + writeRock): big ones their near shape, small ones the small shape. */
function rockMesh(r, ground) {
  const y = ground(r.x, r.z), s = r.s, c = Math.cos(r.rot) * s, sn = Math.sin(r.rot) * s;
  const M = new THREE.Matrix4().fromArray([c, 0, -sn, 0, r.tilt * s, s, r.tilt * 0.6 * s, 0, sn, 0, c, 0, r.x, y - r.s * 0.12, r.z, 1]);
  const mesh = new THREE.Mesh(rockGeo(r.v, r.s >= 4.5), MAT); mesh.matrixAutoUpdate = false; mesh.matrix.copy(M);
  mesh.userData.what = `rock s ${r.s.toFixed(1)} v ${r.v} at (${r.x.toFixed(0)}, ${r.z.toFixed(0)})`;
  return mesh;
}
const ray = new THREE.Raycaster();
/** First face of `scene` the segment a → b meets, as {d (from a), what}, or null; `spare` metres at b are not tested. */
function firstHit(scene, a, b, spare = 0) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  ray.set(a, d.normalize()); ray.near = 0; ray.far = Math.max(0.001, L - spare);
  const hs = ray.intersectObject(scene, true);
  return hs.length ? { d: hs[0].distance, what: hs[0].object.userData.what } : null;
}
/** Is p walled in by `scene` (faces within r in nearly every direction: inside a crown or a cleft)? */
function walledIn(scene, p, r = 1.0, share = 0.85) {
  let near = 0, all = 0;
  for (const pitch of [-0.6, 0, 0.4, 0.8, 1.2, 1.57]) for (let a = 0; a < 16; a++) {
    ray.set(p, new THREE.Vector3(Math.sin(a * 0.3927) * Math.cos(pitch), Math.sin(pitch), Math.cos(a * 0.3927) * Math.cos(pitch))); ray.near = 0; ray.far = r;
    if (ray.intersectObject(scene, true).length) near++;
    all++;
  }
  return near > all * share;
}

function world(seed, quality) {
  const events = new EventBus();
  const sim = new Simulation(events);
  sim.newGame({ seed, godId: 'zeus', peopleId: 'pedioi' });
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 30000);
  const game = { events, sim, mode: 'play', get state() { return sim.state; } };
  const rig = createCameraRig(game, { camera, quality: { name: quality } });
  const w = sim.state.world, ground = (x, z) => heightAt(w, x, z);
  const rocks = scatterRocks(w, quality === 'low' ? 0.55 : quality === 'medium' ? 0.8 : 1).filter((r) => !sim.state.buildings.some((b) => {
    const d = BUILDING_BY_ID[b.type];
    if (!d || d.shape === 'ring' || d.shape === 'linear') return false;
    const rad = Math.max(d.w, d.d) * 0.6 + r.s * 0.8;
    return (r.x - b.x) ** 2 + (r.z - b.z) ** 2 < rad * rad;
  }));
  return { sim, rig, camera, w, ground, rocks, lite: quality === 'low' };
}
/** The drawn trees and rocks within R of (x, z), as one ray-cast scene. */
function sceneAround(env, x, z, R) {
  const scene = new THREE.Group();
  for (const t of env.w.trees) if (Math.hypot(t.x - x, t.z - z) < R) for (const m of treeMeshes(t, env.w, env.ground, env.lite) || []) scene.add(m);
  for (const r of env.rocks) if (Math.hypot(r.x - x, r.z - z) < R + r.s * 2) scene.add(rockMesh(r, env.ground));
  scene.updateMatrixWorld(true);
  return scene;
}
const sizeOf = (id) => { const d = FORM_BY_ID[id]; return Math.max(d.size || 1, (d.wingspan || 0) * 0.5, (d.length || 0) * 0.4); };
const lensAndFocus = (env) => [env.camera.position.clone(), new THREE.Vector3(env.rig.focus.x, env.rig.focus.y, env.rig.focus.z)];

test('the camera places trees as trees.js draws them: the drawn species (sim palms as olives on Low), size jitter, turn and lean', () => {
  const env = world(7, 'low');
  const t = env.w.trees.find((q) => q.id === 12355);
  assert.ok(t && t.kind === 'palm', 'tree 12355 of seed 7 is a sim palm');
  const p = treePlacement(t, env.ground, env.w, true);
  assert.equal(KINDS[p.k], KINDS[renderKindFor(KI.palm, 12355, env.ground(t.x, t.z) - env.w.seaLevel, fertility(env.w, t.x, t.z), true)]);
  assert.equal(KINDS[p.k], 'olive', 'drawn as an olive on Low');
  // the placement is the instance matrix trees.js writes
  let checked = 0;
  for (const q of env.w.trees.slice(0, 400)) {
    const ms = treeMeshes(q, env.w, env.ground, true), pl = treePlacement(q, env.ground, env.w, true);
    assert.equal(!ms, !pl, `tree ${q.id}: tested exactly when drawn`);
    if (!ms) continue;
    const e = ms[0].matrix.elements, mine = [pl.c * pl.s, 0, -pl.sn * pl.s, 0, pl.hx, pl.sy, pl.hz, 0, pl.sn * pl.s, 0, pl.c * pl.s, 0, pl.x, pl.y, pl.z, 1];
    for (let i = 0; i < 16; i++) assert.ok(Math.abs(e[i] - mine[i]) < 1e-4, `tree ${q.id} matrix[${i}]`);
    assert.ok(ms[0].userData.what.endsWith(KINDS[pl.k] + ')'), `tree ${q.id}: same species`);
    checked++;
  }
  assert.ok(checked > 300);
  // the reach constants hold every drawn tree and rock
  // (the sim grows trees to scale 1.6; trees.js adds up to 14 % size, 12 % height and leans the up axis by LEAN)
  for (let k = 0; k < KINDS.length; k++) {
    const P = treeProfile(k), s = 1.6 * 1.14, sy = s * 1.12;
    assert.ok(P.reach * s + 2 * LEAN[k] * sy * P.y1 < TREE_REACH, `${KINDS[k]} within TREE_REACH`);
  }
  for (const r of scatterRocks(env.w, 1)) assert.ok(rockReach(r) < ROCK_REACH, `rock s ${r.s} within ROCK_REACH`);
});

test('the voxel maps never let a line slip through a drawn face: ray casts on every tree species and rock shape', () => {
  // random lines past randomly placed trees / rocks: wherever the real faces stop the line, the clearance says the
  // line is blocked no later than that. Left out: a focus right by a face (the flank rule decides there) and one the
  // rig takes as held all round by a crown (a bird deep in it: the line's stretch inside the crown is not tested) —
  // and such a focus must really be among leaves (faces within 1.5 m in at least a third of all directions).
  let seed = 12345;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  const flat = () => 0;
  let hits = 0, lines = 0, held = 0;
  for (let k = 0; k < KINDS.length; k++) {
    for (let n = 0; n < 6; n++) {
      const t = { id: 1000 + k * 37 + n * 101, x: 0, z: 0, kind: KINDS[k], scale: 0.6 + rnd(), state: 0 };
      const meshes = treeMeshes(t, null, flat, false), scene = new THREE.Group();
      for (const m of meshes) scene.add(m);
      scene.updateMatrixWorld(true);
      for (let i = 0; i < 60; i++) {
        const a = rnd() * 6.283, b = a + Math.PI + (rnd() - 0.5) * 1.6, ra = 4 + rnd() * 8, rb = 4 + rnd() * 10;
        const f = new THREE.Vector3(Math.sin(a) * ra, 0.5 + rnd() * 12, Math.cos(a) * ra), c = new THREE.Vector3(Math.sin(b) * rb, rnd() * 14, Math.cos(b) * rb);
        if (walledIn(scene, f, 0.8, 0.05)) continue;
        if (treeHolds(t, f.x, f.y, f.z, flat)) {
          assert.ok(walledIn(scene, f, 1.5, 0.33), `${KINDS[k]} #${n} line ${i}: held, but not among leaves`);
          held++;
          continue;
        }
        const h = firstHit(scene, f, c);
        lines++;
        if (!h) continue;
        hits++;
        const kk = sightClearance(f.x, f.y, f.z, c.x, c.y, c.z, [t], flat);
        assert.ok(kk * f.distanceTo(c) <= h.d + 1e-6, `${KINDS[k]} #${n} line ${i}: faces at ${h.d.toFixed(2)} m, clearance says ${(kk * f.distanceTo(c)).toFixed(2)} m`);
      }
    }
  }
  for (let v = 0; v < 3; v++) for (const big of [false, true]) {
    for (let n = 0; n < 6; n++) {
      const r = { x: 0, z: 0, s: big ? 4.5 + rnd() * 9 : 0.5 + rnd() * 3.9, v, rot: rnd() * 6.283, tilt: (rnd() - 0.5) * 0.5 };
      const scene = new THREE.Group(); scene.add(rockMesh(r, flat)); scene.updateMatrixWorld(true);
      for (let i = 0; i < 60; i++) {
        const a = rnd() * 6.283, b = a + Math.PI + (rnd() - 0.5) * 1.6, ra = r.s * (1.2 + rnd() * 1.5), rb = r.s * (1.2 + rnd() * 2);
        const f = new THREE.Vector3(Math.sin(a) * ra, rnd() * r.s * 1.2, Math.cos(a) * ra), c = new THREE.Vector3(Math.sin(b) * rb, rnd() * r.s * 2, Math.cos(b) * rb);
        if (walledIn(scene, f, 0.8, 0.05)) continue;
        const h = firstHit(scene, f, c);
        lines++;
        if (!h) continue;
        hits++;
        const kk = rockClearance(f.x, f.y, f.z, c.x, c.y, c.z, [r], flat);
        assert.ok(kk * f.distanceTo(c) <= h.d + 1e-6, `rock v ${v} ${big ? 'big' : 'small'} #${n} line ${i}: faces at ${h.d.toFixed(2)} m, clearance says ${(kk * f.distanceTo(c)).toFixed(2)} m`);
      }
    }
  }
  assert.ok(lines > 900 && hits > 250 && held < lines * 0.1, `${lines} lines, ${hits} of them meeting faces, ${held} foci held`);
});

test('the verifier case (seed 7, Low): a serpent at (251.5, 1057.8) heading 2.97 by tree 12355, an olive-drawn palm, stays in view', () => {
  const env = world(7, 'low');
  const scene = sceneAround(env, 251.5, 1057.8, 45);
  for (const id of ['serpent', 'wolf', 'lion', 'bull']) {
    for (const rdt of [1, 1 / 30]) {
      const size = sizeOf(id), tgt = { x: 251.5, y: env.ground(251.5, 1057.8), z: 1057.8, heading: 2.97, size, flying: false };
      env.rig.follow(() => tgt, { dist: Math.max(7, size * 7), pitch: 0.3, height: size * 0.8 });
      for (let i = 0; i < (rdt === 1 ? 8 : 120); i++) env.rig.update(rdt);
      const [cam, f] = lensAndFocus(env);
      const h = firstHit(scene, cam, f, 0.3);
      assert.equal(h, null, `${id} at rdt ${rdt.toFixed(3)}: ${h && h.what} ${h && h.d.toFixed(2)} m from the lens (${cam.distanceTo(f).toFixed(2)} m away)`);
      // the rig pulls in in front of an obstacle no nearer than 1.2 m + 18 % of its distance (else it swings round)
      assert.ok(cam.distanceTo(f) >= 1.2 + 0.18 * Math.max(7, size * 7) - 0.05, `${id}: the camera keeps its distance (${cam.distanceTo(f).toFixed(2)} m)`);
      env.rig.follow(null); env.rig.update(rdt);
    }
  }
});

/**
 * Walk a body round obstacles at 1 fps (the speed of a body trotting round them) and check the lens → focus line
 * against the drawn trees and rocks every frame. Returns {checked, misses: [...]}; a focus walled in by faces within
 * 1 m (a body in a crown or a cleft, where no camera spot helps) is not counted.
 */
function walkRound(env, obstacles, forms) {
  let checked = 0;
  const misses = [];
  for (const o of obstacles) {
    const scene = sceneAround(env, o.x, o.z, o.R + 40);
    for (const id of forms) for (const mode of ['tangent', 'outward', 'inward']) {
      const size = sizeOf(id), tgt = { x: 0, y: 0, z: 0, heading: 0, size, flying: false };
      let a = 0;
      const place = () => {
        tgt.x = o.x + Math.sin(a) * o.R; tgt.z = o.z + Math.cos(a) * o.R; tgt.y = env.ground(tgt.x, tgt.z);
        tgt.heading = mode === 'tangent' ? a + Math.PI / 2 : mode === 'outward' ? a : a + Math.PI;
      };
      place();
      env.rig.follow(() => tgt, { dist: Math.max(7, size * 7), pitch: 0.3, height: size * 0.8 });
      for (let i = 0; i < 20; i++) {
        a += 0.35; place();
        env.rig.update(1);
        if (i < 2 || env.ground(tgt.x, tgt.z) < env.w.seaLevel + 0.3) continue;
        const [cam, f] = lensAndFocus(env);
        if (walledIn(scene, f)) continue;
        checked++;
        const h = firstHit(scene, cam, f, 0.3);
        if (h) misses.push(`${id} ${mode} round ${o.what} at a = ${a.toFixed(2)}: ${h.what}, ${h.d.toFixed(2)} of ${cam.distanceTo(f).toFixed(2)} m`);
      }
      env.rig.follow(null); env.rig.update(1);
    }
  }
  return { checked, misses };
}

test('moving bodies round the biggest rocks near the first hearth (seeds 7 and 3, Low and High, 1 fps): no drawn rock or tree in the line', () => {
  let checked = 0;
  const misses = [];
  for (const [seed, q] of [[7, 'low'], [3, 'low'], [7, 'high']]) {
    const env = world(seed, q);
    const hb = env.sim.state.buildings.find((b) => /hearth|campfire/.test(b.type)) || env.sim.state.buildings[0];
    const big = env.rocks.filter((r) => r.s > 2 && Math.hypot(r.x - hb.x, r.z - hb.z) < 300 && env.ground(r.x, r.z) > env.w.seaLevel + 1).sort((p, q2) => q2.s - p.s).slice(0, 3);
    const r = walkRound(env, big.map((k) => ({ x: k.x, z: k.z, R: k.s * 1.3 + 1, what: `rock s ${k.s.toFixed(1)} (seed ${seed} ${q})` })), ['serpent', 'wolf', 'bull']);
    checked += r.checked; misses.push(...r.misses);
  }
  assert.ok(checked > 400, `${checked} frames checked`);
  assert.deepEqual(misses, [], `${misses.length} of ${checked} frames with the line blocked`);
});

test('moving bodies round trees near the first hearth (seed 7, Low, 1 fps): no drawn tree or rock in the line', () => {
  const env = world(7, 'low');
  const hb = env.sim.state.buildings.find((b) => /hearth|campfire/.test(b.type)) || env.sim.state.buildings[0];
  // trees of every drawn species near the hearth, sim palms drawn as something else first
  const near = env.w.trees.filter((t) => (t.state | 0) < 2 && Math.hypot(t.x - hb.x, t.z - hb.z) < 300 && env.ground(t.x, t.z) > env.w.seaLevel + 1);
  const pick = [], seen = new Set();
  for (const t of near) {
    const p = treePlacement(t, env.ground, env.w, true);
    const key = t.kind + '>' + KINDS[p.k];
    if (seen.has(key)) continue;
    seen.add(key); pick.push(t);
  }
  assert.ok(pick.some((t) => t.kind === 'palm'), 'a sim palm drawn as another species is among them');
  const r = walkRound(env, pick.slice(0, 6).map((t) => ({ x: t.x, z: t.z, R: 3.2, what: `tree ${t.id} ${t.kind}` })), ['serpent', 'wolf', 'bull']);
  assert.ok(r.checked > 200, `${r.checked} frames checked`);
  assert.deepEqual(r.misses, [], `${r.misses.length} of ${r.checked} frames with the line blocked`);
});
