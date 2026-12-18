// Final audit C1: the follow camera of a small ground form sat behind "a standing stone" and hid the body. The slab in
// the audit screenshot is the stone outcrop resource node (state.world.nodes, id 12425 at (299.6, 797.2), r 9.4 → a
// crag ~10 m wide and ~6 m tall) by the first hearth of seed 7: resource nodes, like the scattered rocks, were not
// considered by the follow camera at all. Two more causes hid small bodies near real standing stones: a body round
// the stone's foot is inside its 3 × 3 m plot, and buildingClearance ignored any building whose box held the body;
// and with the obstacle a metre or two from the body, pulling in in front of it was capped at 1.2 m + 18 % of the
// distance, which left the lens inside or behind it. Now nodes and rocks count, the stone is tested as the slab it is,
// and when pulling in cannot help the camera swings round or rises over the obstacle at once — at 30 fps and 1 fps.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildingClearance, rockClearance, nodeClearance, nodeProfile, sightBlock, findDodge, createCameraRig } from '../../src/render/cameraRig.js';
import { nodeModel } from '../../src/render/structures/nodes.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { FORM_BY_ID } from '../../src/sim/data/forms.js';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { heightAt } from '../../src/sim/world.js';
import { scatterRocks } from '../../src/render/vegetation/rocks.js';
import { treesInRadius } from '../../src/sim/civ/trees.js';

const flat = () => 0;
const defOf = (t) => BUILDING_BY_ID[t];

test('buildingClearance: a standing stone is its slab, not its plot — a body at its foot is still screened by it', () => {
  const stone = { x: 0, z: 0, rot: 0, type: 'standing_stone' };
  // body 1.6 m from the stone (inside the 3 × 3 plot), camera 11 m behind the stone, low
  const k = buildingClearance(0, 1.3, 1.6, 0, 4.6, -9.4, [stone], defOf, flat, 0.4);
  assert.ok(k < 0.1, `the slab right behind the body blocks the line (k ${k})`);
  // a line that crosses the plot beside the slab is clear
  assert.equal(buildingClearance(1.8, 1.3, 1.6, 1.8, 4.6, -9.4, [stone], defOf, flat, 0.4), 1, 'beside the slab');
  // over its top
  assert.equal(buildingClearance(0, 7, 1.6, 0, 12, -9.4, [stone], defOf, flat, 0.4), 1, 'a flier over its top');
  assert.ok(buildingClearance(0, 1.3, 1.0, 0, 4.6, -9.4, [stone], defOf, flat, 0.4) < 0.1, 'a body hugging it (inside the padded box)');
  // turned a quarter: the slab's broad face now runs along z, a line along x through the middle still hits it
  assert.ok(buildingClearance(1.6, 1.3, 0, -9.4, 4.6, 0, [{ ...stone, rot: Math.PI / 2 }], defOf, flat, 0.4) < 0.1);
});

test('rockClearance: a boulder between body and lens is entered where its core begins; over it, beside it, holding the body → clear', () => {
  const boulder = { x: 0, z: 5, s: 3, v: 0 };            // ≈ 2.5 m radius, ≈ 2.6 m high
  const k = rockClearance(0, 1, 0, 0, 3, 12, [boulder], flat);
  assert.ok(k > 0.1 && k < 0.3, `entered near its near face (k ${k})`);
  assert.equal(rockClearance(0, 1, 0, 0, 12, 12, [boulder], flat), 1, 'the line climbs over it');
  assert.equal(rockClearance(5, 1, 0, 5, 3, 12, [boulder], flat), 1, 'beside it');
  assert.equal(rockClearance(0, 1, 5, 0, 3, 17, [boulder], flat), 1, 'the body is in it (nothing to gain)');
  assert.equal(rockClearance(0, 1, 0, 0, 3, 12, [{ ...boulder, hidden: true }], flat), 1, 'tucked under a building');
  assert.equal(sightBlock(0, 1, 0, 0, 3, 12, [], [], [boulder], defOf, flat), k, 'sightBlock takes the rocks into account');
});

test('nodeClearance: the real crag model between body and lens screens it; a used-up node, a fish shoal, a line beside or over it → clear', () => {
  const profiles = new Map();
  const profileOf = (kind, v) => { const key = kind + v; if (!profiles.has(key)) profiles.set(key, nodeProfile(nodeModel(kind, v, 0))); return profiles.get(key); };
  const crag = { id: 3, x: 0, z: 6, kind: 'stone', r: 9, amount: 500 };   // scale 1.5: up to ~9 m across, ~6 m tall
  const k = nodeClearance(0, 1, -4, 0, 4, 16, [crag], flat, profileOf);
  assert.ok(k > 0 && k < 0.5, `the line enters the crag (k ${k})`);
  assert.equal(nodeClearance(0, 1, -4, 0, 4, 16, [{ ...crag, amount: 0 }], flat, profileOf), 1, 'used up: no longer drawn');
  assert.equal(nodeClearance(0, 1, -4, 0, 4, 16, [{ ...crag, kind: 'fish' }], flat, profileOf), 1, 'a shoal of fish');
  assert.equal(nodeClearance(20, 1, -4, 20, 4, 16, [crag], flat, profileOf), 1, 'beside it');
  assert.equal(nodeClearance(0, 12, -4, 0, 16, 16, [crag], flat, profileOf), 1, 'over it');
  assert.equal(sightBlock(0, 1, -4, 0, 4, 16, [], [], [], defOf, flat, [crag], profileOf), k, 'sightBlock takes the nodes into account');
  // the voxel map follows the model: a crag over 3 m tall at scale 1, nothing far out
  const P = profileOf('stone', 0);
  assert.ok(P.reach > 3 && P.reach < 9.3, `reach ${P.reach}`);
  assert.ok(P.y1 > 3, 'a crag stands over 3 m at scale 1');
});

test('findDodge: the cheapest clear pose, else the one that keeps the lens furthest out', () => {
  // a wall straight behind the body blocks every pose with |yaw| < 0.5 at 0 added pitch, clears from pitch 0.6 up
  const pose = (y, p, out) => { out.x = Math.sin(y) * 10; out.z = Math.cos(y) * 10; out.y = 1 + Math.sin(0.3 + p) * 10; return out; };
  const block = (x, y, z) => (Math.abs(Math.atan2(x, z)) < 0.5 && y < 7.5 ? 0.1 : 1);
  const span = (x, y, z) => Math.hypot(x, y - 1, z);
  const out = {};
  findDodge(pose, block, span, 3, { yaw: 0, pitch: 0 }, out);
  assert.equal(out.ok, true);
  assert.ok(Math.abs(out.yaw) > 0.5 || out.pitch >= 0.6, `the dodge clears it (${out.yaw}, ${out.pitch})`);
  assert.ok(Math.abs(out.yaw) <= 0.45 + 1e-9 || out.pitch === 0, 'a small dodge, not a far one');
  findDodge(pose, () => 0.2, span, 3, null, out);
  assert.equal(out.ok, false, 'nothing clear anywhere');
});

// ── the real rig on the real world (seed 7), following a form the way formControl asks it to ──────────────────
function setup() {
  const events = new EventBus();
  const sim = new Simulation(events);
  sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 30000);
  const game = { events, sim, mode: 'play', get state() { return sim.state; } };
  const rig = createCameraRig(game, { camera });
  const w = sim.state.world, ground = (x, z) => heightAt(w, x, z);
  return { sim, rig, camera, w, ground };
}
const sizeOf = (id) => { const d = FORM_BY_ID[id]; return Math.max(d.size || 1, (d.wingspan || 0) * 0.5, (d.length || 0) * 0.4); };

/** Follow a static body of form `id` at (x, z) facing `heading` for n frames of rdt seconds; returns the target. */
function followBody(env, id, x, z, heading, rdt, n) {
  const size = sizeOf(id), tgt = { x, y: env.ground(x, z), z, heading, size, flying: false };
  env.rig.follow(() => tgt, { dist: Math.max(7, size * 7), pitch: 0.3, height: size * 0.8 });
  for (let i = 0; i < n; i++) env.rig.update(rdt);
  return tgt;
}

/** Independent check: does the segment p→q pass through an oriented box (centre, rot, half extents, y range)? */
function segHitsBox(p, q, b, hw, hd, y0, y1) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  const loc = (v) => { const dx = v.x - b.x, dz = v.z - b.z; return { x: dx * c - dz * s, y: v.y, z: dx * s + dz * c }; };
  const a = loc(p), e = loc(q);
  let t0 = 0, t1 = 1;
  for (const [o, d, lo, hi] of [[a.x, e.x - a.x, -hw, hw], [a.y, e.y - a.y, y0, y1], [a.z, e.z - a.z, -hd, hd]]) {
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return false; continue; }
    let u = (lo - o) / d, v = (hi - o) / d;
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u); t1 = Math.min(t1, v);
    if (t0 > t1) return false;
  }
  return true;
}

test('a small form behind a standing stone: the camera → body line is clear (30 fps and 1 fps)', () => {
  const env = setup();
  const stone = env.sim.state.buildings.find((b) => b.type === 'standing_stone');
  assert.ok(stone, 'the starting hamlet has its standing stone');
  const g = env.ground(stone.x, stone.z);
  let cases = 0;
  for (const rdt of [1 / 30, 1]) {
    for (const id of ['serpent', 'wolf', 'boar', 'lion', 'bull']) {
      for (const off of [1.2, 1.6, 2, 3, 4.5]) {
        for (const heading of [0, 0.9, 2.2, 4]) {
          // the body stands `off` metres in front of the stone, facing away: the camera's resting place is behind it
          const bx = stone.x + Math.sin(heading) * off, bz = stone.z + Math.cos(heading) * off;
          const tgt = followBody(env, id, bx, bz, heading, rdt, rdt === 1 ? 6 : 90);
          const cam = env.camera.position, f = env.rig.focus;
          const body = { x: tgt.x, y: tgt.y + tgt.size * 0.4, z: tgt.z };
          // the slab as drawn (≤ 1.5 × 0.85 m, turned ≤ 0.3 rad, ≤ 4.9 m tall): an independent box round it
          const why = `${id} ${off} m in front, heading ${heading}, rdt ${rdt.toFixed(3)}: cam ${cam.toArray().map((v) => v.toFixed(1))}`;
          assert.ok(!segHitsBox(cam, body, stone, 0.8, 0.55, g - 0.5, g + 4.9), `the stone hides the body — ${why}`);
          assert.ok(!segHitsBox(cam, f, stone, 0.8, 0.55, g - 0.5, g + 4.9), `the stone hides the focus — ${why}`);
          assert.ok(cam.distanceTo(f) >= 1.2, `the camera stays off the body (${cam.distanceTo(f).toFixed(2)} m) — ${why}`);
          cases++;
          env.rig.follow(null); env.rig.update(rdt);
        }
      }
    }
  }
  assert.equal(cases, 200);
});

/** The node's model as render/structures/nodes.js places it, for ray casts. */
function nodeMesh(n, ground) {
  const m = nodeModel(n.kind, Math.abs(n.id | 0) % 3, 0), grp = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  for (const g of m.groups) for (const p of g.parts) grp.add(new THREE.Mesh(p.geo, mat));
  const s = Math.max(0.35, Math.min(3, n.r / 6));
  grp.position.set(n.x, ground(n.x, n.z), n.z); grp.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (n.id * 1.731) % (Math.PI * 2)); grp.scale.setScalar(s);
  grp.updateMatrixWorld(true);
  return grp;
}
const ray = new THREE.Raycaster();
const rayHits = (obj, a, b, spare = 0) => { const d = new THREE.Vector3().subVectors(b, a), L = d.length(); ray.set(a, d.normalize()); ray.far = Math.max(0.01, L - spare); return ray.intersectObject(obj, true).length > 0; };
/** Is p walled in by the model (rock within 1.5 m in nearly every direction: in a cleft, or inside it)? */
const buried = (obj, p) => {
  let near = 0, all = 0;
  for (const pitch of [0, 0.4, 0.8, 1.2, 1.57]) for (let a = 0; a < 16; a++) {
    ray.set(p, new THREE.Vector3(Math.sin(a * 0.3927) * Math.cos(pitch), Math.sin(pitch), Math.cos(a * 0.3927) * Math.cos(pitch))); ray.far = 1.5;
    if (ray.intersectObject(obj, true).length) near++;
    all++;
  }
  return near > all * 0.85 || inside(obj, p);
};
/** Is p inside one of the model's closed parts (an odd number of crossings on 4 of 5 long upward rays: the part is closed above the ground)? */
const inside = (obj, p) => {
  for (const part of obj.children) {
    let odd = 0;
    for (let a = 0; a < 5; a++) {
      ray.set(p, new THREE.Vector3(Math.sin(a * 1.3), 0.15 + 0.2 * a, Math.cos(a * 1.3)).normalize()); ray.far = 200;
      if (ray.intersectObject(part, false).length % 2) odd++;
    }
    if (odd >= 4) return true;
  }
  return false;
};

test('the audit case: a serpent by the stone outcrop near the first hearth (seed 7) stays in view (ray cast on the real model)', () => {
  const env = setup();
  const crag = env.w.nodes.find((n) => n.kind === 'stone' && Math.hypot(n.x - 299.6, n.z - 797.2) < 2);
  assert.ok(crag, 'the outcrop of the audit screenshot');
  const mesh = nodeMesh(crag, env.ground);
  let n = 0, skipped = 0;
  for (const rdt of [1 / 30, 1]) {
    // where the e2e serpent ended (301.98, 790.35, heading 2.04), and rings of spots round the crag's foot
    const spots = [{ x: 301.98, z: 790.35, h: 2.043 }];
    for (let a = 0; a < 16; a++) for (const dd of [0.55, 0.75, 0.95]) { const ang = a * Math.PI / 8, d = crag.r * dd; spots.push({ x: crag.x + Math.sin(ang) * d, z: crag.z + Math.cos(ang) * d, h: ang + (a % 2 ? 0.7 : -0.7) }); }
    for (const p of spots) {
      const tgt = followBody(env, 'serpent', p.x, p.z, p.h, rdt, rdt === 1 ? 6 : 90);
      const cam = env.camera.position.clone(), f = env.rig.focus, head = new THREE.Vector3(f.x, f.y, f.z);
      env.rig.follow(null); env.rig.update(rdt);
      if (buried(mesh, head)) { skipped++; continue; }                 // the body is in a cleft of the crag, or inside its rock: nothing to see
      assert.ok(!rayHits(mesh, cam, head, 0.3), `the crag hides the serpent at (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) rdt ${rdt.toFixed(3)}: cam ${cam.toArray().map((v) => v.toFixed(1))}`);
      assert.ok(!buried(mesh, cam), 'the lens is not walled in by the crag');
      assert.ok(cam.distanceTo(head) >= 1.2, 'the camera stays off the body');
      n++;
    }
  }
  assert.ok(n >= 80 && skipped < 20, `${n} poses checked, ${skipped} with the body inside the crag`);
});

test('every form near buildings, rocks, outcrops and trees of the real world: the follow line stays clear', () => {
  const env = setup();
  const st = env.sim.state, w = env.w;
  const rocks = scatterRocks(w, 1);
  // spots next to houses, the hearth, the stone, rocks that are not under buildings, and trees
  const spots = [];
  for (const b of st.buildings.slice(0, 12)) { const d = BUILDING_BY_ID[b.type]; if (d && !d.shape) spots.push({ x: b.x, z: b.z, r: Math.max(d.w, d.d) * 0.5 + 1.2 }); }
  for (const r of rocks.filter((k) => k.s > 1.5 && heightAt(w, k.x, k.z) > 2).slice(0, 10)) spots.push({ x: r.x, z: r.z, r: r.s * 1.1 + 0.8 });
  for (const t of (w.trees || []).filter((t) => (t.state | 0) < 2).slice(0, 8)) spots.push({ x: t.x, z: t.z, r: 1.5 });
  for (const n of w.nodes.filter((n) => n.kind !== 'fish' && heightAt(w, n.x, n.z) > 2).slice(0, 12)) spots.push({ x: n.x, z: n.z, r: n.r * 0.7 });
  const ground = (x, z) => heightAt(w, x, z);
  const profiles = new Map();
  const profileOf = (kind, v) => { const key = kind + v; if (!profiles.has(key)) profiles.set(key, nodeProfile(nodeModel(kind, v, 0))); return profiles.get(key); };
  let checked = 0;
  for (const id of ['serpent', 'wolf', 'peacock', 'boar', 'lion', 'stag', 'horse', 'bull']) {
    for (const s of spots) {
      for (const heading of [0.4, 2.5, 4.6]) {
        const bx = s.x + Math.sin(heading) * s.r, bz = s.z + Math.cos(heading) * s.r;
        if (heightAt(w, bx, bz) < w.seaLevel + 0.5) continue;
        followBody(env, id, bx, bz, heading, 1, 5);           // 1 fps
        const cam = env.camera.position, f = env.rig.focus;
        // the line from the lens to the focus over the body: nothing the rig knows of stands in it
        const trees = treesInRadius(env.sim, (cam.x + f.x) / 2, (cam.z + f.z) / 2, cam.distanceTo(f) / 2 + 10, []);
        const near = rocks.filter((k) => Math.hypot(k.x - f.x, k.z - f.z) < cam.distanceTo(f) + 20 && !st.buildings.some((b) => { const d = BUILDING_BY_ID[b.type]; return d && !d.shape && Math.hypot(k.x - b.x, k.z - b.z) < Math.max(d.w, d.d) * 0.6 + k.s * 0.8; }));
        const k = sightBlock(f.x, f.y, f.z, cam.x, cam.y, cam.z, trees, st.buildings, near, defOf, ground, w.nodes, profileOf, w, false);
        // a body standing inside a tree's crown or a house is the one thing no camera spot can help
        if (k < 1) {
          const enclosed = sightBlock(f.x, f.y, f.z, f.x + (cam.x - f.x) * 0.02, f.y + (cam.y - f.y) * 0.02, f.z + (cam.z - f.z) * 0.02, trees, st.buildings, near, defOf, ground, w.nodes, profileOf, w, false) < 1;
          assert.ok(enclosed || cam.distanceTo(f) <= 1.3, `${id} at (${bx.toFixed(1)}, ${bz.toFixed(1)}) heading ${heading}: line blocked at ${k.toFixed(2)}`);
        }
        checked++;
        env.rig.follow(null); env.rig.update(1);
      }
    }
  }
  assert.ok(checked > 300, `${checked} poses checked`);
});
