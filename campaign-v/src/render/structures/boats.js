// STRUCTURES · boats and ships (state.boats). One instanced batch per kind; hulls ride the swell, oars sweep while
// under way, sky-ships fly on glowing aether sails. Bows point toward +Z.
import * as THREE from 'three';
import { heightAt } from '../../sim/world.js';
import { Kit } from './kit.js';
import { Batch } from './instancing.js';
import { P, mix, amphorae, basket, crate } from './archkit.js';
import { hull } from './hull.js';
import { RIVAL_COLORS } from './buildings.js';

const KINDS = ['raft', 'fishing', 'galley', 'trireme', 'skyship'];
const SIZE = { raft: 4.5, fishing: 7, galley: 17, trireme: 31, skyship: 24 };

function mastAndSail(k, x, z, h, w, sh, c, o = {}) {
  k.limb('wood', [x, o.y0 ?? 0, z], [x, h, z], 0.035 * Math.sqrt(h) + 0.03, 0.03, 6, { c: P.woodDark });
  k.limb('wood', [x - w / 2, h * 0.94, z + 0.12], [x + w / 2, h * 0.94, z + 0.12], 0.05, 0.04, 5, { c: P.woodDark });
  // a bellying square sail in three panels, with a dyed band
  const n = 4, y1 = h * 0.94, y0 = y1 - sh;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, b0 = Math.sin(t0 * Math.PI) * w * 0.14, b1 = Math.sin(t1 * Math.PI) * w * 0.14;
    const cc = o.band && (i === 1 || i === 2) ? o.band : c;
    k.quad(o.mat || 'linen', [x - w / 2 * 0.96, y0 + sh * t0, z + 0.14 + b0], [x + w / 2 * 0.96, y0 + sh * t0, z + 0.14 + b0], [x + w / 2 * 0.96, y0 + sh * t1, z + 0.14 + b1], [x - w / 2 * 0.96, y0 + sh * t1, z + 0.14 + b1], { c: cc, ds: true });
  }
  if (k.hi) for (const s of [-1, 1]) k.beam('linen', x + s * w / 2, y1, z + 0.1, x + s * (o.sheet ?? w * 0.45), o.deck ?? 0.6, z - h * 0.3, 0.025, 0.025, { c: 0x8a7a5a });
}
function oarBank(k, side, z0, z1, n, y, bx, len) {
  // authored around the pivot (the rail); the blade end sweeps
  k.group({ pivot: [side * bx, y, 0], row: side });
  for (let i = 0; i < n; i++) {
    const z = z0 + ((z1 - z0) * (i + 0.5)) / n;
    k.limb('wood', [0, 0, z], [side * len * 0.9, -y - 0.25, z - len * 0.12], 0.035, 0.03, 4, { c: P.woodPale });
    k.box('wood', side * len * 0.9, -y - 0.5, z - len * 0.12, 0.2, 0.5, 0.05, { c: P.woodPale, rz: side * 0.9 });
  }
  k.endGroup();
}

const BUILD = {
  raft(k) {
    for (let i = 0; i < 6; i++) k.limb('bark', [-1.25 + i * 0.5, 0.05, -2 + k.rr(-0.15, 0.15)], [-1.25 + i * 0.5, 0.05, 2 + k.rr(-0.15, 0.15)], 0.25, 0.23, 6, { c: mix(P.woodDark, P.woodPale, k.r()), capT: true, capB: true });
    for (const z of [-1.3, 1.3]) k.beam('wood', -1.5, 0.3, z, 1.5, 0.3, z, 0.12, 0.1, { c: P.woodDark });
    k.limb('wood', [0, 0.2, 0.3], [0, 2.6, 0.3], 0.05, 0.035, 5, { c: P.woodDark }); k.limb('wood', [-0.9, 2.4, 0.33], [0.9, 2.4, 0.33], 0.035, 0.03, 4, { c: P.woodDark });
    k.quad('hide', [-0.85, 0.9, 0.4], [0.85, 0.9, 0.4], [0.85, 2.4, 0.36], [-0.85, 2.4, 0.36], { c: P.hideC, ds: true });
    basket(k, -0.6, 0.3, -1.1, 0.9, { fill: 0x9aa2a8, fillMat: 'linen' }); k.limb('wood', [1.2, 0.35, -1.9], [0.9, 1.5, 1.2], 0.03, 0.025, 4, { c: P.woodPale });
  },
  fishing(k) {
    hull(k, 6.6, 2.1, 0.55, 0.45, { c: mix(P.woodDark, P.indigo, 0.25), cRail: P.cream, rise: 0.7, full: 0.6 });
    for (const z of [-1.6, 0, 1.5]) k.box('planks', 0, 0.28, z, 1.7, 0.06, 0.3, { c: P.woodPale, bot: true });
    k.limb('wood', [0, -0.2, 0.6], [0, 4.2, 0.5], 0.06, 0.04, 5, { c: P.woodDark });
    k.limb('wood', [0, 4.6, -1.6], [0, 1.2, 2.8], 0.04, 0.03, 4, { c: P.woodDark }); // lateen yard
    k.tri('linen', [0, 4.5, -1.5], [0.25, 1.3, 2.7], [0.5, 1.0, -1.9], { c: P.cream, ds: true });
    k.limb('wood', [0.7, 0.7, -3.0], [1.0, -0.9, -3.6], 0.035, 0.03, 4, { c: P.woodPale }); k.box('wood', 1.0, -1.3, -3.6, 0.06, 0.6, 0.3, { c: P.woodPale });
    k.rock('linen', -0.2, 0.25, -1.0, 1.2, 0.35, 1.0, { n: 2.4, seg: 2, c: 0x7a7662 }); basket(k, 0.3, 0.3, 1.3, 0.8, { fill: 0x9aa2a8, fillMat: 'linen' });
    k.quad('win', [-0.16, 0.3, 3.05], [-0.16, 0.3, 2.75], [-0.3, 0.55, 2.7], [-0.3, 0.55, 3.0], { c: [0.9, 0.9, 0.9], ds: true });
  },
  galley(k) {
    hull(k, 16.5, 4.4, 1.3, 1.1, { c: mix(P.woodDark, P.black, 0.3), cRail: P.madder, rise: 1.6, full: 0.62 });
    k.box('planks', 0, 0.75, -5.6, 3.0, 0.08, 4.0, { c: P.woodPale, bot: true }); k.box('planks', 0, 0.75, 5.6, 2.6, 0.08, 3.4, { c: P.woodPale, bot: true });
    for (let i = 0; i < 5; i++) k.box('planks', 0, 0.6, -3 + i * 1.5, 4.0, 0.07, 0.3, { c: P.woodPale, bot: true });
    mastAndSail(k, 0, 0.6, 10.5, 8.0, 6.2, P.cream, { band: P.madder, deck: 1.3, sheet: 2.0 });
    // curled stern-post and upright stem with an eye
    k.limb('wood', [0, 1.6, -8.0], [0, 4.2, -8.7], 0.16, 0.1, 6, { c: P.woodDark }); k.limb('wood', [0, 4.2, -8.7], [0, 4.6, -7.6], 0.1, 0.05, 5, { c: P.woodDark });
    k.limb('wood', [0, 1.8, 8.0], [0, 3.6, 8.5], 0.14, 0.1, 6, { c: P.woodDark });
    for (const s of [-1, 1]) k.quad('win', [s * 0.75, 1.7, 7.0], [s * 0.6, 1.7, 7.5], [s * 0.6, 2.05, 7.5], [s * 0.75, 2.05, 7.0], { c: [0.95, 0.95, 0.9], ds: true });
    for (const s of [-1, 1]) { k.limb('wood', [s * 1.5, 1.9, -6.9], [s * 2.2, -1.2, -8.0], 0.05, 0.04, 4, { c: P.woodPale }); k.box('wood', s * 2.25, -1.9, -8.05, 0.08, 0.9, 0.4, { c: P.woodPale }); }
    if (k.hi) { amphorae(k, 0, 0.62, -1.5, 5, 1.0); for (let i = 0; i < 3; i++) crate(k, k.rr(-0.9, 0.9), 0.62, 2.2 + i * 0.7, 0.65); }
    k.box('linen', 0, 1.9, -5.8, 2.4, 0.06, 2.6, { c: P.saffron, bot: true }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl('wood', sx * 1.1, 0.8, -5.8 + sz * 1.2, 0.04, 0.04, 1.1, 4, { c: P.woodDark });
    for (const s of [-1, 1]) oarBank(k, s, -4.5, 4.5, k.hi ? 6 : 3, 1.25, 2.15, 4.2);
  },
  trireme(k) {
    hull(k, 30, 4.6, 1.6, 1.0, { c: mix(P.woodDark, P.black, 0.45), cRail: P.cinnabar, rise: 2.2, full: 0.46, n: k.seg(14, 8) });
    k.box('planks', 0, 1.7, 0, 3.2, 0.1, 22, { c: P.woodPale, bot: true });
    // outriggers with a row of shields
    for (const s of [-1, 1]) {
      k.beam('wood', s * 2.55, 1.35, -9.5, s * 2.55, 1.35, 9.5, 0.22, 0.3, { c: P.woodDark });
      if (k.hi) for (let i = 0; i < 9; i++) { k.push(s * 2.7, 1.55, -8 + i * 2, s * Math.PI / 2, Math.PI / 2); k.lathe('bronze', 0, 0, 0, [0.42, 0, 0.36, 0.05, 0, 0.1], 8, { smooth: true, c: i % 2 ? 0xffffff : 0xf2c4a2 }); k.pop(); }
    }
    // bronze ram, painted eye, upswept stern
    k.push(0, -0.35, 15.2, 0, Math.PI / 2); k.lathe('bronze', 0, 0, 0, [0.62, -1.6, 0.5, 0.2, 0.18, 1.5, 0, 1.9], 6, { sz: 0.6 }); k.pop();
    for (const s of [-1, 1]) for (const yy of [-0.2, 0.25]) k.box('bronze', s * 0.2, yy - 0.35, 16.2, 0.4, 0.1, 1.4, {});
    k.limb('wood', [0, 2.6, 14.3], [0, 4.6, 15.1], 0.18, 0.1, 6, { c: P.woodDark });
    for (const s of [-1, 1]) k.quad('win', [s * 0.72, 1.6, 13.0], [s * 0.5, 1.6, 13.9], [s * 0.5, 2.15, 13.9], [s * 0.72, 2.15, 13.0], { c: [0.95, 0.95, 0.9], ds: true });
    const stern = [[0, 2.6, -14.2], [0, 5.2, -15.6], [0, 6.9, -15.0], [0, 7.4, -13.4]];
    for (let i = 0; i < 3; i++) k.limb('wood', stern[i], stern[i + 1], 0.2 - i * 0.04, 0.16 - i * 0.04, 6, { c: P.woodDark });
    if (k.hi) for (const a of [-0.35, 0.35]) k.limb('gold', stern[3], [a * 2, 7.9, -12.2], 0.05, 0.02, 4);
    for (const s of [-1, 1]) { k.limb('wood', [s * 1.6, 2.2, -12.5], [s * 2.4, -1.3, -14.2], 0.06, 0.05, 4, { c: P.woodPale }); k.box('wood', s * 2.45, -2.2, -14.3, 0.08, 1.1, 0.5, { c: P.woodPale }); }
    mastAndSail(k, 0, 1.5, 13.5, 11, 7.5, P.cream, { band: P.indigo, deck: 1.9, sheet: 2.2, y0: 1.7 });
    k.limb('wood', [0, 1.7, 9.5], [0, 6.5, 10.6], 0.09, 0.06, 5, { c: P.woodDark }); k.quad('linen', [-1.8, 3.4, 10.4], [1.8, 3.4, 10.4], [1.8, 6.0, 10.7], [-1.8, 6.0, 10.7], { c: P.cream, ds: true });
    for (const s of [-1, 1]) { oarBank(k, s, -10, 0, k.hi ? 10 : 4, 1.2, 2.55, 5.4); oarBank(k, s, 0, 10, k.hi ? 10 : 4, 1.2, 2.55, 5.4); }
  },
  skyship(k) {
    // a gilded hull with no water under it: crystal keel, aether-sails like fins, lantern at the prow
    hull(k, 22, 5.0, 1.7, 2.0, { c: mix(P.woodPale, 0xffffff, 0.4), cRail: 0xe8c060, rise: 2.4, full: 0.55, mat: 'planks' });
    k.box('planks', 0, 1.2, 0, 3.8, 0.1, 15, { c: P.woodPale, bot: true });
    for (let i = 0; i < 7; i++) k.beam('gold', -2.3, 1.72, -7.5 + i * 2.5, 2.3, 1.72, -7.5 + i * 2.5, 0.08, 0.08, {});
    k.push(0, -1.6, 0, 0, Math.PI); k.crystal('crystal', 0, 0, 0, 0.9, 3.4, { c: P.aether }); k.pop();
    for (const z of [-5.5, 5.5]) { k.push(0, -1.3, z, 0, Math.PI); k.crystal('crystal', 0, 0, 0, 0.5, 1.9, { c: P.aetherDeep }); k.pop(); }
    k.crystal('glow', 0, -3.4, 0, 0.3, 2.4, { c: P.aether });
    // cabin with a crystal roof, and the prow lantern
    k.box('marblep', 0, 1.3, -6.2, 3.0, 1.9, 4.2, { c: P.pale }); k.push(0, 3.2, -6.2, Math.PI / 4); k.lathe('crystal', 0, 0, 0, [2.2, 0, 1.6, 0.7, 0, 1.3], 4, { flat: true, c: P.aether }); k.pop();
    for (const s of [-1, 1]) k.quad('glow', [s * 1.52, 1.9, -7.4], [s * 1.52, 1.9, -5.0], [s * 1.52, 2.7, -5.0], [s * 1.52, 2.7, -7.4], { c: P.aether, ds: true });
    k.limb('gold', [0, 2.6, 10.2], [0, 4.4, 11.6], 0.09, 0.05, 5); k.rock('glow', 0, 4.2, 11.6, 0.7, 0.7, 0.7, { n: 2, amp: 0, seg: 2, c: P.aetherHot });
    k.limb('gold', [0, 1.3, 1.0], [0, 12.5, 0.4], 0.14, 0.07, 6);
    k.rock('glow', 0, 12.3, 0.4, 0.8, 0.8, 0.8, { n: 2, amp: 0, seg: 2, c: P.aetherHot });
    // the sails: membranes of light on gold spars, swaying
    for (const s of [-1, 1]) {
      k.group({ pivot: [s * 2.3, 2.0, 0.5], sway: 0.09 * s });
      const tip = [s * 9.5, 3.2, -2.0];
      for (const zz of [-6, -1.5, 3.5, 7.5]) k.limb('gold', [0, 0, zz * 0.25], [tip[0] * (1 - Math.abs(zz) * 0.03), tip[1] + (zz > 0 ? 0.6 : 0), zz * 1.25], 0.07, 0.03, 4);
      const pts = [-6, -1.5, 3.5, 7.5].map((zz) => [[0, 0, zz * 0.25], [tip[0] * (1 - Math.abs(zz) * 0.03), tip[1] + (zz > 0 ? 0.6 : 0), zz * 1.25]]);
      for (let i = 0; i < 3; i++) k.quad('glow', pts[i][0], pts[i + 1][0], pts[i + 1][1], pts[i][1], { c: i === 1 ? P.aether : P.aetherDeep, ds: true });
      k.endGroup();
    }
    k.group({ pivot: [0, 2.2, 0.4], sway: 0.03 });
    for (let i = 0; i < 3; i++) k.quad('glow', [-3.6 + i * 0.3, 2.2 + i * 2.8, 0.2], [3.6 - i * 0.3, 2.2 + i * 2.8, 0.2], [3.2 - i * 0.3, 4.6 + i * 2.8, 0.5], [-3.2 + i * 0.3, 4.6 + i * 2.8, 0.5], { c: i % 2 ? P.aetherDeep : P.aether, ds: true });
    for (let i = 0; i < 4; i++) k.limb('gold', [-3.7 + i * 0.3, 2.1 + i * 2.8, 0.15], [3.7 - i * 0.3, 2.1 + i * 2.8, 0.15], 0.06, 0.05, 4);
    k.endGroup();
  },
};

const models = new Map();
function modelOf(kind) {
  let m = models.get(kind);
  if (!m) {
    const k = new Kit(77 + KINDS.indexOf(kind) * 131, 0);
    k.aoOn = false;
    try { (BUILD[kind] || BUILD.fishing)(k); } catch (e) { console.error('[structures] boat "' + kind + '" failed', e); }
    m = k.build(); m.key = 'boat:' + kind; models.set(kind, m);
  }
  return m;
}
export function disposeBoatModels() { for (const m of models.values()) for (const g of m.groups) for (const p of g.parts) p.geo.dispose(); models.clear(); }

const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _s0 = new THREE.Vector3(1e-4, 1e-4, 1e-4);
const WHITE = new THREE.Color(1, 1, 1);

export function createBoats(game, engine, root, mats, ground = null) {
  const recs = new Map(), batches = new Map();
  let stamp = 0;
  const waveAt = () => (engine.water && typeof engine.water.waveHeightAt === 'function' ? engine.water.waveHeightAt : null);

  function batchFor(kind) { let b = batches.get(kind); if (!b) { b = new Batch(root, modelOf(kind), mats, { cap: 8 }); batches.set(kind, b); } return b; }

  return {
    update(rt) {
      const st = game.state; if (!st) return;
      const list = st.boats || [], world = st.world, sea = world.seaLevel, wave = waveAt();
      stamp++;
      for (let i = 0; i < list.length; i++) {
        const b = list[i]; if (!b) continue;
        const kind = BUILD[b.kind] ? b.kind : 'fishing';
        let rec = recs.get(b.id);
        if (!rec || rec.kind !== kind || rec.civId !== (b.civId | 0)) {
          if (rec) rec.batch.remove(rec);
          const civ = b.civId | 0;
          rec = { kind, civId: civ, base: new THREE.Matrix4(), tint: WHITE, accent: civ >= 1 ? new THREE.Color(RIVAL_COLORS[(civ - 1) % RIVAL_COLORS.length]).lerp(WHITE, 0.2) : null, phase: (b.id * 2.399) % 6.283, param: 0, bi: -1, batch: batchFor(kind), stamp: 0, y: NaN };
          recs.set(b.id, rec); rec.batch.add(rec);
        }
        rec.stamp = stamp;
        const x = Number.isFinite(b.x) ? b.x : 0, z = Number.isFinite(b.z) ? b.z : 0, hd = Number.isFinite(b.heading) ? b.heading : 0, sz = SIZE[kind];
        let y, pitch, roll;
        if (kind === 'skyship') {
          const floor = Math.max(heightAt(world, x, z), sea) + 14;
          y = Math.max(Number.isFinite(b.y) && b.y > sea + 6 ? b.y : floor + 26, floor) + Math.sin(rt * 0.5 + rec.phase) * 0.8;
          pitch = Math.sin(rt * 0.37 + rec.phase) * 0.025; roll = Math.sin(rt * 0.29 + rec.phase * 2) * 0.04;
        } else {
          const sw = wave ? wave(x, z) : 0, w = Number.isFinite(sw) ? sw : 0;
          const k = 2.2 / Math.sqrt(sz);
          y = sea + w + Math.sin(rt * 0.9 * k + rec.phase) * 0.12 * k;
          pitch = Math.sin(rt * 0.8 * k + rec.phase * 1.7) * 0.035 * k; roll = Math.sin(rt * 1.1 * k + rec.phase * 2.3) * 0.05 * k;
        }
        rec.param = Math.abs(b.speed || 0);
        _q.setFromEuler(_e.set(pitch, hd, roll, 'YXZ'));
        // a hull over ground the god tore out from under the sea (a Tartarus pit) is not left riding the old sea surface
        const lost = kind !== 'skyship' && !!(ground && ground.lostWater(x, z));
        rec.base.compose(_p.set(x, y, z), _q, lost ? _s0 : _s);
        rec.batch.refresh(rec, rt);
      }
      if (recs.size !== list.length) for (const [id, rec] of recs) if (rec.stamp !== stamp) { rec.batch.remove(rec); recs.delete(id); }
      for (const b of batches.values()) b.update(rt);
    },
    clear() { recs.clear(); for (const b of batches.values()) b.clear(); },
    dispose() { recs.clear(); for (const b of batches.values()) b.dispose(); batches.clear(); },
    stats() { let n = 0; for (const b of batches.values()) if (b.count) n += b.parts.length; return { boats: recs.size, boatDraws: n }; },
  };
}
