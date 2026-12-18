// Art package B (the Titan): a sculpted, smooth head with no boxes; a crust of irregular domed basalt plates whose
// crack walls burn; rough (not mirror) rock; plates() defaults unchanged for every other caller.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RigBuilder, R } from '../../src/render/creatures/builder.js';
import { RIGS } from '../../src/render/creatures/registry.js';
import { CREATURE_BY_ID } from '../../src/sim/data/creatures.js';
import { createMaterials } from '../../src/render/materials.js';
import { makeMaterial } from '../../src/render/creatures/materials.js';

/** Build a rig while recording, per committed part: its primitive, slot, tris, whether faceted, and the bones it binds. */
function record(type, detail) {
  const rb = new RigBuilder(detail), parts = [], calls = { box: 0 };
  let cur = null;
  const commit = rb._commit.bind(rb);
  rb._commit = (slot, part, o, weld) => {
    const bones = new Set();
    for (let i = 0; i < part.SK.length; i += 3) { bones.add(rb.bones[part.SK[i]].name); if (part.SK[i + 2] > 0) bones.add(rb.bones[part.SK[i + 1]].name); }
    parts.push({ kind: cur, slot, tris: part.I.length / 3, facet: !!o.facet, column: cur === 'tube' && !!o.straight && o.seg === 6, bones });
    return commit(slot, part, o, weld);
  };
  for (const k of ['tube', 'plates', 'ball', 'box', 'lathe', 'extrude', 'torus', 'ribbon', 'mesh']) {
    const f = rb[k].bind(rb);
    rb[k] = (...a) => { if (k === 'box') calls.box++; const prev = cur; if (!cur) cur = k; try { return f(...a); } finally { cur = prev; } };
  }
  const info = RIGS[type].build(rb, CREATURE_BY_ID[type]) || {};
  const proto = rb.finish();
  return { rb, parts, calls, info, proto };
}

test('the Titan has no box parts and its head and jaw are smooth sculpts (only the basalt crown prisms are faceted)', () => {
  for (const d of [0.7, 1]) {
    const { parts, calls, proto } = record('titan', d);
    assert.equal(calls.box, 0, 'no rb.box anywhere on the Titan');
    const head = parts.filter((p) => !p.column && (p.bones.has('head') || p.bones.has('jaw')) && p.slot === 'rock');
    assert.ok(head.length >= 8, `the head is modelled from several parts (${head.length})`);
    const facetHead = head.filter((p) => p.facet).reduce((s, p) => s + p.tris, 0), allHead = head.reduce((s, p) => s + p.tris, 0);
    assert.equal(facetHead, 0, 'no flat-shaded part on the head or jaw');
    if (d === 1) assert.ok(allHead >= 2500 && allHead <= 7000, `head tris ~4-5k at High (${allHead})`);
    // the faceted share of the whole Titan (it was 71-77 %)
    let fac = 0, tot = 0;
    for (const p of parts) { tot += p.tris; if (p.facet) fac += p.tris; }
    assert.ok(fac / tot <= 0.25, `faceted share ${(100 * fac / tot).toFixed(1)} % <= 25 %`);
    // bones the sim and the animator rely on are still there, in their order
    const names = proto.bones.map((b) => b.name);
    for (const n of ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'jaw', 'rock', 'chL0', 'anR2']) assert.ok(names.includes(n), n);
    assert.deepEqual(proto.slots, ['magma', 'rock', 'flame', 'iron'], 'slot order unchanged');
  }
});

test('the Titan crust: irregular plates (several sizes), smooth domed tops, crack walls in the magma slot', () => {
  const { parts } = record('titan', 1);
  const plates = parts.filter((p) => p.kind === 'plates');
  const tops = plates.filter((p) => p.slot === 'rock'), walls = plates.filter((p) => p.slot === 'magma');
  assert.ok(tops.length >= 6 && walls.length === tops.length, 'every plates() call has a smooth top part and a skirt part');
  assert.ok(tops.every((p) => !p.facet), 'plate tops are smooth-shaded');
  // merged plates: with merge on, lattice lines are skipped, so the same lattice gives fewer, larger plates
  const crust = (merge) => {
    const rb = new RigBuilder(1);
    rb.bone('a', null, 0, 0, 0);
    rb.plates('rock', [R(0, 0, 0, 5, 5, 'a'), R(0, 10, 0, 5, 5, 'a'), R(0, 20, 0, 5, 5, 'a'), R(0, 30, 0, 5, 5, 'a')], { nu: 10, cellV: 1, grid: 3, smoothTop: true, merge, edgeSlot: 'glow', seed: 3 });
    const p = rb.finish();
    assert.deepEqual(p.slots, ['rock', 'glow']);
    return { top: p.geometry.groups[0].count / 3, wall: p.geometry.groups[1].count / 3 };
  };
  const one = crust(0), many = crust(0.5);
  const n1 = one.wall / 24;   // 1×1 plates at grid 3: 12 rim vertices, 24 wall triangles each
  assert.equal(n1, Math.round(n1), 'without merges every plate is 1×1');
  assert.ok(many.wall < one.wall, `merged: fewer crack walls (${many.wall} < ${one.wall})`);
  assert.ok(many.wall % 24 !== 0 || many.top !== one.top, 'merged: plates of more than one size');
});

test('plates() with default options is byte-identical to before (golden hashes)', () => {
  const run = (o, detail) => {
    const rb = new RigBuilder(detail);
    rb.bone('a', null, 0, 0, 0); rb.bone('b', 'a', 0, 2, 0);
    const rings = [R(0, 0, 0, 1, 0.8, 'a'), R(0.2, 1, 0.1, 1.2, 1, ['a', 'b', 0.5]), R(0, 2, 0, 0.9, null, 'b'), R(0, 3, -0.2, 0.6, null, 'b')];
    rb.plates('rock', rings, o);
    const p = rb.finish();
    const pos = p.geometry.attributes.position.array, col = p.geometry.attributes.color.array, nor = p.geometry.attributes.normal.array;
    let h = 0; for (let i = 0; i < pos.length; i++) h = (h * 31 + Math.round(pos[i] * 1e4)) | 0;
    let hc = 0; for (let i = 0; i < col.length; i++) hc = (hc * 31 + Math.round(col[i] * 1e4)) | 0;
    let hn = 0; for (let i = 0; i < nor.length; i++) hn = (hn * 31 + Math.round(nor[i] * 1e4)) | 0;
    return { tris: p.tris, verts: pos.length / 3, h, hc, hn };
  };
  assert.deepEqual(run({}, 1), { tris: 576, verts: 1728, h: 49922132, hc: 1871416800, hn: -2070205130 });
  assert.deepEqual(run({ nu: 7, cellV: 2, gap: 0.11, lift: 0.02, thick: 0.13, jitter: 0.36, skip: 0.02, seed: 21, col: 0x554433, edgeCol: 0x7a1c05, up: [0, 0, 1] }, 0.7),
    { tris: 288, verts: 864, h: 433435556, hc: 905200640, hn: -127043555 });
});

test('the Titan rock is rough basalt, not a mirror: effective roughness >= 0.7', () => {
  const engine = {};
  engine.materials = createMaterials(engine);
  const spec = RIGS.titan.materials.rock;
  const m = makeMaterial(engine, spec);
  const lib = engine.materials.info(spec.lib);
  assert.ok(m.roughness * lib.roughness >= 0.7, `effective roughness ${(m.roughness * lib.roughness).toFixed(2)}`);
  assert.equal(m.flatShading, false);
  assert.equal(m.userData.creatureKind, 'std');
});

test('the Titan is sculpted finer where it matters: segment counts grow with size (sizeSeg) only where enabled', () => {
  const a = new RigBuilder(1), b = new RigBuilder(1);
  b.sizeSeg = true;
  for (const rb of [a, b]) { rb.bone('x', null, 0, 0, 0); rb.tube('s', [R(0, 0, 0, 6, 6, 'x'), R(0, 10, 0, 6, 6, 'x')], { seg: 10 }); rb.tube('s', [R(0, 0, 0, 0.5, 0.5, 'x'), R(0, 1, 0, 0.5, 0.5, 'x')], { seg: 10 }); }
  const pa = a.finish(), pb = b.finish();
  assert.ok(pb.tris > pa.tris * 1.5, `big tubes get more segments (${pb.tris} vs ${pa.tris})`);
  // the small tube is unchanged: a default builder and a sizeSeg one agree on it
  const c = new RigBuilder(1), d = new RigBuilder(1); d.sizeSeg = true;
  for (const rb of [c, d]) { rb.bone('x', null, 0, 0, 0); rb.tube('s', [R(0, 0, 0, 0.5, 0.5, 'x'), R(0, 1, 0, 0.5, 0.5, 'x')], { seg: 10 }); }
  assert.equal(c.finish().tris, d.finish().tris);
});
