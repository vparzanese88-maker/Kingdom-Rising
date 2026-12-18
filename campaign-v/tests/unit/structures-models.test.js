// Architecture: every building type has its own procedural model that builds cleanly at both levels of detail, in every
// variant, as a ruin and as a construction site; ring walls and aqueducts drape on real terrain; the kit's primitives
// face outward. (Pure geometry: no WebGL needed.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDINGS } from '../../src/sim/data/buildings.js';
import { GODS } from '../../src/sim/data/gods.js';
import { generateWorld } from '../../src/sim/world.js';
import { Kit } from '../../src/render/structures/kit.js';
import { getModel, getRuin, variantCount, hasModel } from '../../src/render/structures/models/index.js';
import { clipGeometry } from '../../src/render/structures/clip.js';
import { siteStep, SITE_STEPS } from '../../src/render/structures/site.js';
import { buildCustomModel, gateAngles } from '../../src/render/structures/walls.js';
import { animMatrix } from '../../src/render/structures/instancing.js';
import * as THREE from 'three';

function measure(model) {
  let tris = 0, bad = 0, parts = 0, ymin = Infinity, ymax = -Infinity, rmax = 0;
  for (const g of model.groups) for (const p of g.parts) {
    parts++;
    const pos = p.geo.attributes.position.array, pv = g.anim && g.anim.pivot ? g.anim.pivot : [0, 0, 0];
    assert.ok(p.geo.attributes.normal && p.geo.attributes.uv && p.geo.attributes.color, `${p.mat}: normals, uvs and colours`);
    tris += pos.length / 9;
    for (let i = 0; i < pos.length; i += 3) {
      if (!Number.isFinite(pos[i]) || !Number.isFinite(pos[i + 1]) || !Number.isFinite(pos[i + 2])) { bad++; continue; }
      ymin = Math.min(ymin, pos[i + 1] + pv[1]); ymax = Math.max(ymax, pos[i + 1] + pv[1]);
      if (!g.anim) rmax = Math.max(rmax, Math.abs(pos[i]), Math.abs(pos[i + 2]));
    }
    const n = p.geo.attributes.normal.array;
    for (let i = 0; i < n.length; i++) if (!Number.isFinite(n[i])) bad++;
  }
  return { tris, bad, parts, ymin, ymax, rmax };
}

test('every building type has a dedicated model', () => {
  for (const def of BUILDINGS) if (!def.shape) assert.ok(hasModel(def.id), `no model for ${def.id}`);
  assert.ok(hasModel('ruin') && hasModel('divine_monument'));
});

test('models build without errors, NaN or runaway size, in every variant and LOD', () => {
  const errors = []; const orig = console.error; console.error = (...a) => errors.push(a.join(' '));
  try {
    for (const def of BUILDINGS) {
      if (def.shape) continue;
      for (let v = 0; v < variantCount(def.id); v++) {
        const hi = measure(getModel(def.id, v, 0, def.id === 'divine_monument' ? 'zeus' : ''));
        const lo = measure(getModel(def.id, v, 1, def.id === 'divine_monument' ? 'zeus' : ''));
        assert.equal(hi.bad, 0, `${def.id} v${v}: NaN`); assert.equal(lo.bad, 0, `${def.id} v${v} lod1: NaN`);
        assert.ok(hi.tris > 60, `${def.id} v${v} is more than a box (${hi.tris} tris)`);
        assert.ok(hi.tris < 24000, `${def.id} v${v} stays within the triangle budget (${hi.tris})`);
        assert.ok(lo.tris <= hi.tris * 0.75 || hi.tris < 1200, `${def.id} v${v}: the far LOD is lighter (${lo.tris} vs ${hi.tris})`);
        // the model fills its footprint and reaches roughly its stated height, without spilling far outside
        const half = Math.max(def.w, def.d) / 2;
        assert.ok(hi.rmax <= half * 1.25 + 2.2, `${def.id} v${v} spills outside its footprint (${hi.rmax.toFixed(1)} > ${half})`);
        assert.ok(hi.ymax > def.h * 0.45 && hi.ymax < def.h * 1.35 + 3, `${def.id} v${v} height ${hi.ymax.toFixed(1)} vs stated ${def.h}`);
        assert.ok(hi.ymin <= 0.05, `${def.id} v${v} reaches the ground`);
      }
    }
  } finally { console.error = orig; }
  assert.deepEqual(errors, []);
});

test('models are cached and variants differ', () => {
  assert.equal(getModel('roundhouse', 1, 0), getModel('roundhouse', 1, 0));
  assert.equal(getModel('roundhouse', 5, 0), getModel('roundhouse', 5 % variantCount('roundhouse'), 0));
  const a = measure(getModel('stonehouse', 0, 0)), b = measure(getModel('stonehouse', 1, 0));
  assert.notEqual(a.tris, b.tris);
});

test('the monument carries a different sigil for every god', () => {
  const seen = new Set();
  for (const g of GODS) {
    const m = getModel('divine_monument', 0, 0, g.id);
    const sig = m.groups.flatMap((gr) => gr.parts).find((p) => p.mat === 'sigil');
    assert.ok(sig, `${g.id}: glowing sigil`);
    const pos = sig.geo.attributes.position.array; let h = 0;
    for (let i = 0; i < pos.length; i += 7) h = (h * 31 + Math.round(pos[i] * 100)) | 0;
    seen.add(pos.length + ':' + h);
  }
  assert.equal(seen.size, GODS.length);
});

test('ruins are lower than the building they were, and still stand on the ground', () => {
  for (const id of ['roundhouse', 'stonehouse', 'temple', 'insula', 'great_temple', 'lighthouse', 'citadel']) {
    const full = measure(getModel(id, 0, 0)), ruin = measure(getRuin(id, 0));
    assert.equal(ruin.bad, 0);
    assert.ok(ruin.tris > 50, `${id} ruin has substance`);
    assert.ok(ruin.ymax < full.ymax * 0.8, `${id} ruin ${ruin.ymax.toFixed(1)} vs ${full.ymax.toFixed(1)}`);
    assert.ok(getRuin(id, 0).groups.every((g) => !g.anim), 'nothing floats or turns in a ruin');
  }
});

test('construction clipping keeps only what is below the rising line', () => {
  const m = getModel('temple', 0, 0);
  assert.equal(siteStep(0), 0); assert.equal(siteStep(1), SITE_STEPS); assert.equal(siteStep(NaN), 0);
  let last = 0;
  for (const cut of [1, 4, 8, 30]) {
    let tris = 0, top = -Infinity;
    for (const p of m.groups[0].parts) { const g = clipGeometry(p.geo, (x, y) => y - cut, 0); if (!g) continue; const a = g.attributes.position.array; tris += a.length / 9; for (let i = 1; i < a.length; i += 3) top = Math.max(top, a[i]); }
    assert.ok(top <= cut + 1e-3, `nothing above ${cut} (got ${top})`);
    assert.ok(tris >= last, 'more of the building as it rises'); last = tris;
  }
});

test('ring walls and aqueducts drape on the terrain', () => {
  const world = generateWorld(7);
  const b = { id: 1, type: 'stone_wall', x: 0, z: 200, data: { radius: 150 } };
  const gates = gateAngles(b, [{ ax: 0, az: 200, bx: 400, bz: 260, tier: 1 }]);
  assert.ok(gates.length >= 1 && gates.every(Number.isFinite));
  let prev = 0;
  for (const progress of [0.25, 0.6, 1]) {
    const s = measure(buildCustomModel('ring', world, b, { type: 'stone_wall', radius: 150, progress, ruin: false, soot: 0, gates, seed: 3, accent: 0xc9b27a }));
    assert.equal(s.bad, 0); assert.ok(s.tris > prev, 'the wall grows with progress'); prev = s.tris;
  }
  for (const type of ['palisade', 'great_wall']) assert.equal(measure(buildCustomModel('ring', world, { ...b, type }, { type, radius: 120, progress: 1, ruin: false, soot: 0, gates, seed: 3, accent: null })).bad, 0);
  assert.equal(measure(buildCustomModel('ring', world, b, { type: 'stone_wall', radius: 150, progress: 1, ruin: true, soot: 0, gates, seed: 3, accent: null })).bad, 0);
  const aq = measure(buildCustomModel('linear', world, { id: 2, type: 'aqueduct', x: 0, z: 200, data: {} }, { x2: 240, z2: -60, h: 14, progress: 1, ruin: false, soot: 0, seed: 1 }));
  assert.equal(aq.bad, 0); assert.ok(aq.tris > 500);
});

test('kit primitives face outward and animation matrices stay finite', () => {
  const k = new Kit(3, 0);
  k.box('ashlar', 0, 0, 0, 2, 3, 4); k.cyl('marble', 5, 0, 0, 1, 0.8, 4, 12); k.dome('gold', -5, 0, 0, 2, 2, 12); k.rock('rough', 0, 0, 8, 2, 2, 2);
  const m = k.build();
  for (const p of m.groups[0].parts) {
    const pos = p.geo.attributes.position.array, nor = p.geo.attributes.normal.array; let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < pos.length; i += 3) { cx += pos[i]; cy += pos[i + 1]; cz += pos[i + 2]; } cx /= pos.length / 3; cy /= pos.length / 3; cz /= pos.length / 3;
    let inward = 0;
    for (let i = 0; i < pos.length; i += 9) {
      const mx = (pos[i] + pos[i + 3] + pos[i + 6]) / 3 - cx, my = (pos[i + 1] + pos[i + 4] + pos[i + 7]) / 3 - cy, mz = (pos[i + 2] + pos[i + 5] + pos[i + 8]) / 3 - cz;
      if (mx * nor[i] + my * nor[i + 1] + mz * nor[i + 2] < -1e-3) inward++;
    }
    assert.equal(inward, 0, `${p.mat}: inward faces`);
  }
  const out = new THREE.Matrix4();
  for (const spec of [{ spin: 1 }, { pivot: [0, 5, 0], bob: 1, tilt: 0.4, precess: 0.2 }, { flicker: 1 }, { grow: true }, { row: 1 }, { sway: 0.1 }]) {
    for (const t of [0, 1.7, 1e5]) { animMatrix(out, spec, t, { phase: 1.3, param: 0.6 }); assert.ok(out.elements.every(Number.isFinite)); }
  }
});

test('boats, resource nodes and roads reconcile against the state without a renderer', async () => {
  const { createBoats } = await import('../../src/render/structures/boats.js');
  const { createNodes } = await import('../../src/render/structures/nodes.js');
  const { createRoads } = await import('../../src/render/structures/roads.js');
  const world = generateWorld(11);
  const state = {
    world, time: { t: 0, season: 0 },
    boats: ['raft', 'fishing', 'galley', 'trireme', 'skyship', 'unknown_kind'].map((kind, i) => ({ id: i + 1, kind, civId: i % 2, x: i * 30, z: 40, y: NaN, heading: i, speed: i })),
    roads: [0, 1, 2].map((tier) => ({ id: tier + 1, ax: -60, az: tier * 20, bx: 80, bz: tier * 25 + 10, tier })),
  };
  world.nodes = ['stone', 'ore', 'marble', 'crystal', 'berries', 'fish', 'spring', 'bogus'].flatMap((kind, i) => [0, 1, 2].map((v) => ({ id: i * 3 + v + 1, kind, x: i * 25 - 80, z: v * 30 - 30, r: 3 + v * 4, amount: 50 })));
  const engine = { quality: { name: 'high' }, env: { night: 0, time: 0 }, camera: { position: new THREE.Vector3(0, 80, 120) } };
  const lib = new Map();
  const mats = { get(key, ds) { const id = key + (ds ? '|ds' : ''); let m = lib.get(id); if (!m) { m = new THREE.MeshStandardMaterial(); lib.set(id, m); } return m; } };
  const game = { state };
  const finite = (root) => {
    let n = 0;
    root.traverse((o) => {
      if (o.isBatchedMesh) {
        const m = new THREE.Matrix4();
        let live = 0;
        for (let i = 0; i < o._instanceInfo.length; i++) if (o._instanceInfo[i].active) { live++; o.getMatrixAt(i, m); for (const v of m.elements) assert.ok(Number.isFinite(v), 'pooled instance matrices are finite'); }
        n += live ? 1 : 0;
      } else if (o.isInstancedMesh) { for (let i = 0; i < o.count * 16; i++) assert.ok(Number.isFinite(o.instanceMatrix.array[i]), 'instance matrices are finite'); n += o.count ? 1 : 0; }
      else if (o.isMesh) { const p = o.geometry.attributes.position.array; for (let i = 0; i < p.length; i++) assert.ok(Number.isFinite(p[i]), 'road vertices are finite'); n++; }
    });
    return n;
  };

  const rootB = new THREE.Group(), boats = createBoats(game, engine, rootB, mats);
  for (let f = 0; f < 3; f++) boats.update(f * 0.5);
  assert.equal(boats.stats().boats, 6);
  assert.ok(finite(rootB) >= 4, 'boat parts are drawn');
  state.boats.length = 2; boats.update(2);
  assert.equal(boats.stats().boats, 2, 'boats that left the state are removed');

  const rootN = new THREE.Group(), nodes = createNodes(game, engine, rootN, mats);
  nodes.update(0.016, 0);
  assert.equal(nodes.stats().nodes, 21, 'every known node kind is shown, unknown kinds are skipped');
  assert.ok(finite(rootN) >= 5);
  for (const n of world.nodes) if (n.kind === 'ore') n.amount = 0;
  nodes.markTerrain(); nodes.update(0.016, 1);
  assert.equal(nodes.stats().nodes, 18, 'exhausted nodes vanish');

  const rootR = new THREE.Group(), roads = createRoads(game, engine, rootR);
  roads.update(0.016);
  assert.equal(roads.stats().roadMeshes, 1, 'every tier in one merged ribbon mesh (one draw)');
  assert.equal(finite(rootR), 1);
  const kinds = () => { let m = null; rootR.traverse((o) => { if (o.isMesh) m = o; }); return m ? new Set(m.geometry.attributes.aKind.array) : new Set(); };
  assert.deepEqual([...kinds()].sort(), [0, 1, 2, 3], 'path, cart road, paving and the dusty shoulders of the highway');
  // buildings get a skirt of trodden earth, applied once the town has been quiet for a moment
  state.roads.length = 0; state.buildings = [{ id: 9, type: 'stonehouse', x: 10, z: 10, rot: 0.4 }, { id: 10, type: 'farm', x: 60, z: 10 }];
  roads.update(0.016);
  assert.equal(roads.stats().roadMeshes, 1);
  assert.deepEqual([...kinds()], [3], 'only the skirt of the house remains (fields get none)');
  state.buildings = []; for (let i = 0; i < 6; i++) roads.update(0.5);
  assert.equal(roads.stats().roadMeshes, 0);
  boats.dispose(); nodes.dispose(); roads.dispose();
});

test('the farthest LOD keeps every material and the outline of the distant model, with fewer triangles', () => {
  const box = (m) => { const out = {}; for (const g of m.groups) for (const p of g.parts) { p.geo.computeBoundingBox(); (out[p.mat] || (out[p.mat] = new THREE.Box3())).union(p.geo.boundingBox); } return out; };
  const tris = (m) => { let n = 0; for (const g of m.groups) for (const p of g.parts) n += p.geo.attributes.position.count / 3; return n; };
  let t1 = 0, t2 = 0;
  for (const b of BUILDINGS) {
    if (!hasModel(b.id)) continue;
    const a = getModel(b.id, 0, 1), c = getModel(b.id, 0, 2), A = box(a), C = box(c);
    t1 += tris(a); t2 += tris(c);
    assert.ok(tris(c) <= tris(a), `${b.id}: no heavier than LOD 1`);
    for (const k in A) {
      assert.ok(C[k], `${b.id}: ${k} kept`);
      const d = Math.max(A[k].min.distanceTo(C[k].min), A[k].max.distanceTo(C[k].max));
      assert.ok(d < 0.75, `${b.id}: ${k} bounds moved ${d.toFixed(2)} m`);
    }
  }
  assert.ok(t2 < t1 * 0.97, `lighter overall (${t2} vs ${t1})`);
});
