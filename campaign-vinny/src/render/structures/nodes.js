// STRUCTURES · resource nodes (state.world.nodes): what the land offers before anyone builds on it.
// stone outcrops, rusty ore veins with a metallic glint, white marble faces, glowing crystal clusters, berry thickets,
// fish shoals (ripples, leaping fish, wheeling gulls) and springs. Instanced per kind and variant; exhausted nodes vanish.
import * as THREE from 'three';
import { heightAt } from '../../sim/world.js';
import { Kit } from './kit.js';
import { Batch } from './instancing.js';
import { P, mix, bush, crystals, rubble } from './archkit.js';

const TAU = Math.PI * 2;
const BASE_R = 6;            // models are authored for a node of this visual radius
const VARIANTS = 3;

// LOD 2 (`lite`, the 'low' tier's only model, see createNodes): the same silhouette with the scatter left out
// (rubble, berries, nuggets, spare fish and ripples). A city's 130-odd nodes then cost ~45k triangles instead of ~77k.
const lite = (k) => k.lod >= 2;

const BUILD = {
  stone(k) {
    const n0 = k.ri(4, 6), n = lite(k) ? 3 : n0;
    k.rock('megalith', 0, -1.2, 0, 6.5, 4.2 + k.rr(0, 1.2), 5.2, { n: 3.2, amp: 0.17, freq: 1.5, seg: k.seg(5, 3), c: mix(P.cool, P.warm, k.r()), cTop: P.lichen, ry: k.rr(0, 3) });
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + k.rr(-0.3, 0.3), d = k.rr(2.4, 4.6), s = k.rr(1.2, 2.8); k.rock(i % 2 ? 'rough' : 'megalith', Math.sin(a) * d, -0.5, Math.cos(a) * d, s * 1.3, s * k.rr(0.6, 1.1), s, { n: k.rr(2.6, 4), amp: 0.16, seg: k.seg(4, 2), ry: a, c: mix(P.cool, P.warm, k.r()), cTop: P.lichen }); }
    if (!lite(k)) rubble(k, 'rough', 0, 0, 5.5, 10, { s: [0.3, 0.8] });
  },
  ore(k) {
    k.rock('rough', 0, -1.2, 0, 6.2, 3.8 + k.rr(0, 1), 4.8, { n: 3, amp: 0.2, freq: 1.7, seg: k.seg(5, 3), c: 0x8a5e48, cTop: 0x6a5a50, ry: k.rr(0, 3) });
    for (let i = 0; i < 4; i++) { const a = k.rr(0, TAU), d = k.rr(2.2, 4.2), s = k.rr(1.0, 2.2); k.rock('rough', Math.sin(a) * d, -0.4, Math.cos(a) * d, s * 1.2, s * 0.8, s, { n: 3, amp: 0.2, seg: k.seg(3, 2), ry: a, c: mix(0x9a5e40, 0x5a4a44, k.r()) }); }
    // the vein: bright nuggets breaking the surface
    const m = k.hi ? 16 : lite(k) ? 4 : 6;
    for (let i = 0; i < m; i++) { const a = k.rr(0, TAU), el = k.rr(0.15, 1.2), rr = 2.5 * Math.cos(el * 0.8); k.rock(i % 3 ? 'bronze' : 'iron', Math.sin(a) * rr * 1.1, 0.2 + Math.sin(el) * 2.4, Math.cos(a) * rr * 0.9, k.rr(0.25, 0.6), k.rr(0.2, 0.4), k.rr(0.25, 0.5), { n: 3.5, seg: 1, c: i % 3 ? 0xffd9a8 : 0xd0d4dc, center: true }); }
    if (!lite(k)) rubble(k, 'rough', 0, 0, 5.2, 9, { s: [0.25, 0.6], c: 0x9a6248 });
  },
  marble(k) {
    // a natural outcrop: a weathered grey shoulder of the hill with bright marble breaking out of it in bedded, split blocks
    k.rock('rough', 0, -2.6, -0.8, 7.4, 4.6 + k.rr(0, 0.8), 5.2, { n: 3.2, amp: 0.17, freq: 1.5, seg: k.seg(5, 3), c: mix(P.cool, P.pale, 0.35), cTop: P.lichen, ry: k.rr(-0.3, 0.3) });
    for (let i = 0; i < 6; i++) {
      const x = -3 + i * 1.2 + k.rr(-0.4, 0.4), h = k.rr(1.6, 3.4), w = k.rr(1.3, 2.3);
      k.rock('marble', x, -2.4, k.rr(-0.6, 1.3), w, h + 2.4, k.rr(1.5, 2.6), { n: k.rr(4.5, 7), amp: 0.07, freq: 2.2, seg: k.seg(3, 2), ry: k.rr(-0.35, 0.35), rz: k.rr(-0.12, 0.12), rx: k.rr(-0.1, 0.1), c: mix(P.pale, P.cool, k.r() * 0.5), cTop: 0xffffff });
    }
    for (let i = 0; i < (lite(k) ? 3 : 5); i++) { const a = k.rr(0, TAU), d = k.rr(2.8, 4.8), sz = k.rr(0.7, 1.4); k.rock('marble', Math.sin(a) * d, -0.5, Math.cos(a) * d + 1, sz * 1.3, sz, sz, { n: k.rr(4, 6), amp: 0.08, seg: k.seg(2, 1), ry: k.rr(0, 3), rx: k.rr(-0.3, 0.3), c: 0xffffff }); }
    if (!lite(k)) rubble(k, 'marble', 0, 1.5, 4.6, 10, { s: [0.25, 0.7], c: 0xffffff });
  },
  crystal(k) {
    k.rock('obsidian', 0, -1, 0, 5.6, 2.2, 5, { n: 2.8, amp: 0.2, seg: k.seg(4, 3), c: 0x9aa0b0, ry: k.rr(0, 3) });
    crystals(k, 0, 0.6, 0, 2.4, k.rr(5, 7), 7, {});
    const nc = lite(k) ? 3 : 4;
    for (let i = 0; i < nc; i++) { const a = (i / nc) * TAU + k.rr(-0.4, 0.4), d = k.rr(2.6, 4.4); crystals(k, Math.sin(a) * d, 0, Math.cos(a) * d, 1.1, k.rr(1.6, 3.2), 4, { c: i % 2 ? P.aether : P.aetherDeep }); }
  },
  berries(k) {
    const n0 = k.ri(5, 7), n = lite(k) ? 4 : n0, berry = [0xa8243a, 0x6a2a6a, 0xc8404a];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + k.rr(-0.3, 0.3), d = i === 0 ? 0 : k.rr(1.6, 4.4), r = k.rr(0.9, 1.6), x = Math.sin(a) * d, z = Math.cos(a) * d;
      bush(k, x, 0, z, r, { c: mix(P.greenDark, P.green, k.r()) });
      const m = k.hi ? 9 : lite(k) ? 2 : 3, bc = k.pick(berry);
      for (let j = 0; j < m; j++) { const b = k.rr(0, TAU), el = k.rr(0.2, 1.3); k.rock('linen', x + Math.sin(b) * Math.cos(el) * r * 0.95, r * 0.25 + Math.sin(el) * r * 1.1, z + Math.cos(b) * Math.cos(el) * r * 0.95, 0.24, 0.24, 0.24, { n: 2, amp: 0, seg: 1, c: bc, center: true }); }
    }
  },
  fish(k) {
    // spreading rings on the surface
    for (let i = 0; i < (lite(k) ? 2 : 3); i++) { const a = k.rr(0, TAU), d = k.rr(0, 3.5), R = k.rr(1.2, 2.6); k.torus('beam', Math.sin(a) * d, 0.06, Math.cos(a) * d, R, 0, k.seg(14, 8), 4, { sq: [0.11, 0.02], c: [0.42, 0.52, 0.56] }); }
    // the shoal circles just under the surface, a few fish breaking it
    k.group({ spin: 0.45 });
    const n = k.hi ? 18 : lite(k) ? 5 : 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + k.rr(-0.2, 0.2), d = k.rr(1.6, 4.2), leap = i % 4 === 0;
      k.push(Math.sin(a) * d, leap ? 0.26 : -0.1, Math.cos(a) * d, a + Math.PI / 2, leap ? -0.6 : 0);
      k.rock('iron', 0, 0, 0, 0.11, 0.2, 0.58, { n: 2.2, amp: 0, seg: lite(k) ? 1 : 2, c: [1.5, 1.6, 1.7], center: true });
      k.tri('iron', [0, 0.01, -0.26], [0, 0.15, -0.48], [0, -0.13, -0.48], { c: [1.3, 1.4, 1.5], ds: true });
      k.pop();
    }
    k.endGroup();
    // gulls wheel overhead
    k.group({ pivot: [0, 9, 0], spin: -0.55, tilt: 0.08, precess: 0.1 });
    for (let i = 0; i < (k.hi ? 4 : 2); i++) {
      const a = (i / 4) * TAU + k.rr(-0.4, 0.4), d = k.rr(4, 7.5), y = k.rr(-2, 3);
      k.push(Math.sin(a) * d, y, Math.cos(a) * d, a - Math.PI / 2, 0, 0.25);
      k.rock('linen', 0, 0, 0, 0.18, 0.16, 0.6, { n: 2.2, amp: 0, seg: 1, c: 0xffffff, center: true });
      for (const s of [-1, 1]) k.tri('linen', [0, 0.04, 0.16], [s * 0.85, 0.22, 0.02], [0, 0.04, -0.14], { c: 0xf4f4f4, ds: true });
      k.pop();
    }
    k.endGroup();
  },
  spring(k) {
    k.rock('rough', 0, -0.8, -1.8, 4.6, 3.2, 2.6, { n: 2.8, amp: 0.18, seg: k.seg(4, 3), c: P.damp, cTop: P.moss, ry: k.rr(-0.3, 0.3) });
    const n = k.seg(11, 6);
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU, s = k.rr(0.7, 1.2); k.rock('rough', Math.sin(a) * 2.5, -0.35, Math.cos(a) * 2.2 + 0.6, s * 1.3, s * 0.7, s, { n: 3, seg: 2, ry: a, c: mix(P.damp, P.moss, k.r() * 0.6) }); }
    k.cyl('soil', 0, -0.6, 0.6, 2.5, 2.4, 0.62, k.seg(12, 6), { c: 0x4a4a40, sz: 0.88 });
    k.cyl('water', 0, 0.05, 0.6, 2.35, 2.35, 0.02, k.seg(12, 6), { sz: 0.88 });
    // the source: a thread of bright water down the rock, and a run-off
    k.quad('water', [-0.18, 1.5, -0.95], [0.18, 1.5, -0.95], [0.26, 0.08, -0.35], [-0.26, 0.08, -0.35], { c: [2.2, 2.6, 2.8] });
    k.quad('water', [-0.3, 0.07, 2.5], [0.3, 0.07, 2.5], [0.4, 0.0, 5.2], [-0.4, 0.0, 5.2], {});
    // reeds and ferns
    const m = k.hi ? 9 : lite(k) ? 2 : 3;
    for (let i = 0; i < m; i++) { const a = k.rr(0.8, 5.5), d = k.rr(2.4, 3.3); k.rock('leaf', Math.sin(a) * d, 0, Math.cos(a) * d + 0.6, 0.5, k.rr(0.9, 1.8), 0.5, { n: 2.2, amp: 0.3, seg: 2, taper: 0.5, c: mix(P.green, P.reed, k.r()) }); }
  },
};
const KINDS = Object.keys(BUILD);

const models = new Map();
function modelOf(kind, variant, lod) {
  const key = 'node:' + kind + '|' + variant + '|' + lod;
  let m = models.get(key);
  if (!m) {
    const k = new Kit(9001 + KINDS.indexOf(kind) * 977 + variant * 131, lod);
    if (kind === 'fish') k.aoOn = false;
    try { BUILD[kind](k); } catch (e) { console.error('[structures] node "' + kind + '" failed', e); }
    m = k.build(); m.key = key; models.set(key, m);
  }
  return m;
}
/** The shared model of a node kind (variant 0..2) at a level of detail (0 near, 1 far, 2 the 'low' tier's lite model). */
export function nodeModel(kind, variant, lod) { return BUILD[kind] ? modelOf(kind, variant, lod) : null; }
export const NODE_KINDS = KINDS;
export function disposeNodeModels() { for (const m of models.values()) for (const g of m.groups) for (const p of g.parts) p.geo.dispose(); models.clear(); }

const _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const WHITE = new THREE.Color(1, 1, 1);

export function createNodes(game, engine, root, mats) {
  const recs = new Map(), batches = new Map();
  let stamp = 0, acc = 1, force = true, seaSeen = NaN, verSeen = -1;
  // the detailed model only near the camera; a node switches when the camera passes its threshold. 'low' draws the
  // lite model (LOD 2) everywhere: the nodes were a sixth of its triangle budget in the island view.
  const NEAR = { medium: 260, high: 420, ultra: 640 };
  function lodFor(rec) {
    const q = engine.quality && engine.quality.name, near = NEAR[q] || 0;
    if (q === 'low') return 2;
    if (!near || !engine.camera) return 1;
    const c = engine.camera.position, d = Math.hypot(c.x - rec.x, c.y - rec.y, c.z - rec.z);
    return d > near * (rec.lod === 1 ? 0.88 : 1.12) ? 1 : 0;
  }

  function batchFor(model) { let b = batches.get(model.key); if (!b) { b = new Batch(root, model, mats, { cap: 8 }); batches.set(model.key, b); } return b; }
  function place(rec, n, world) {
    const water = n.kind === 'fish';
    const y = water ? world.seaLevel : heightAt(world, n.x, n.z);
    const s = Math.max(0.35, Math.min(3, (Number.isFinite(n.r) && n.r > 0 ? n.r : BASE_R) / BASE_R));
    _q.setFromAxisAngle(UP, water ? 0 : (n.id * 1.731) % TAU);
    rec.base.compose(_p.set(n.x, Number.isFinite(y) ? y : 0, n.z), _q, _s.set(s, s, s));
    rec.x = n.x; rec.y = Number.isFinite(y) ? y : 0; rec.z = n.z;
  }
  function sync(replaceAll) {
    const st = game.state; if (!st || !st.world) return;
    const world = st.world, list = world.nodes || [];
    stamp++;
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      if (!n || !BUILD[n.kind] || !(n.amount > 0) || !Number.isFinite(n.x) || !Number.isFinite(n.z)) continue;
      let rec = recs.get(n.id);
      if (!rec || rec.kind !== n.kind) {
        if (rec) rec.batch.remove(rec);
        rec = { kind: n.kind, base: new THREE.Matrix4(), tint: WHITE, accent: null, phase: (n.id * 0.917) % TAU, param: 0, bi: -1, batch: null, stamp: 0, x: 0, y: 0, z: 0, lod: -1, variant: Math.abs(n.id | 0) % VARIANTS };
        place(rec, n, world);
        rec.lod = lodFor(rec);
        rec.batch = batchFor(modelOf(n.kind, rec.variant, rec.lod)); rec.batch.add(rec);
        recs.set(n.id, rec);
      } else if (replaceAll || rec.x !== n.x || rec.z !== n.z) { place(rec, n, world); rec.batch.refresh(rec); }
      const lod = lodFor(rec);
      if (lod !== rec.lod) { rec.batch.remove(rec); rec.lod = lod; rec.batch = batchFor(modelOf(rec.kind, rec.variant, lod)); rec.batch.add(rec); }
      rec.stamp = stamp;
    }
    for (const [id, rec] of recs) if (rec.stamp !== stamp) { rec.batch.remove(rec); recs.delete(id); }
  }

  return {
    update(rdt, rt) {
      const st = game.state; if (!st || !st.world) return;
      acc += rdt;
      const sea = st.world.seaLevel, ver = st.world.heightVersion | 0;
      if (sea !== seaSeen) { seaSeen = sea; force = true; }
      if (force || acc > 0.6) { const all = force || ver !== verSeen; verSeen = ver; acc = 0; force = false; sync(all); }
      for (const b of batches.values()) b.update(rt);
    },
    markTerrain() { force = true; },
    clear() { recs.clear(); for (const b of batches.values()) b.clear(); force = true; },
    dispose() { recs.clear(); for (const b of batches.values()) b.dispose(); batches.clear(); },
    stats() {
      let n = 0; const byLod = [0, 0, 0];
      for (const b of batches.values()) if (b.count) n += b.parts.length;
      for (const r of recs.values()) byLod[r.lod]++;
      return { nodes: recs.size, nodeDraws: n, byLod };
    },
  };
}
