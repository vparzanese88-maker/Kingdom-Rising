// STRUCTURES · the building manager: reconciles state.buildings with what is drawn.
//   · finished buildings and ruins are instances in shared batches (one InstancedMesh per model part)
//   · construction sites, ring walls and aqueducts are per-building merged meshes, rebuilt at milestones
//   · burning chars the instance tint and adds an ember shell; blessing and selection add a rim (overlay batches)
// Reconciliation runs every frame by id and is cheap: a handful of comparisons per building.
import * as THREE from 'three';
import { heightAt } from '../../sim/world.js';
import { Batch, OverlayBatch, shellGeometry, createOverlayMaterial } from './instancing.js';
import { getModel, getRuin, variantCount, defOf, hasModel } from './models/index.js';
import { buildSite, siteStep, disposeGroup } from './site.js';
import { buildCustomModel, ringInput } from './walls.js';
import { GLOW_KEYS } from './mats.js';

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3();
const _box = new THREE.Box3();
const UP = new THREE.Vector3(0, 1, 0);
const CHAR = new THREE.Color(0.13, 0.115, 0.105);
/** Accent colours of rival towns (roofs, awnings, banners), by civId − 1. */
export const RIVAL_COLORS = [0xb8402e, 0x3558a8, 0xd9a02a, 0x2f8f86, 0x7a3f8f, 0x4a4a52];
const TILT = new Set(['farm', 'pasture']);
const COASTAL = new Set(['harbor', 'shipyard', 'fisher_hut']);
// LOD 1 from (150 m + 9 radii) × this ('low' 0.33: its 0.5M-triangle budget in the close views of a grown city)
const LOD_Q = { low: 0.33, medium: 0.75, high: 1.6, ultra: 2.4 };
// the farthest LOD (Kit lod 2: half-tessellated turnings, columns as plain shafts) from this many times the LOD 1 distance
const LOD2_K = { low: 1.8, medium: 2.8, high: 3, ultra: 3.5 };
/** Wall washes of houses (lime white, whitewash, ochres, pink lime, clay, grey lime) and roof tile batches (sRGB). */
const WALL_WASH = [0xf7f3ea, 0xf3e6cf, 0xeccf9f, 0xdcaa6c, 0xefd2c0, 0xc9a582, 0xe2dfd6, 0xf1e2c4];
const ROOF_FIRE = [0xffffff, 0xf4dccb, 0xffe2c8, 0xd9c9bf, 0xffd0b0, 0xeec0a0];
const h01 = (n) => { const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

export function createBuildings(game, engine, root, mats, ground = null) {
  const recs = new Map();      // id → record
  const batches = new Map();   // model.key → Batch
  const overlays = new Map();  // model.key → OverlayBatch
  const overlayMat = createOverlayMaterial();
  let order = [], orderDirty = true, lodCursor = 0, stamp = 0, selectedId = null, customBudget = 0;
  let dirty = null;            // union of terrain rects edited since the last frame
  let lastRoadSig = '';

  // lo: the distant model of the same building, whose lighter shadow proxy the far shadow cascades draw
  function batchFor(model, cap, lo) { let b = batches.get(model.key); if (!b) { b = new Batch(root, model, mats, { cap, lo }); batches.set(model.key, b); } return b; }
  const loOf = (rec, lod) => (rec.kind === 'model' && lod === 0 ? getModel(rec.type, rec.variant, 1, rec.extra) : null);
  function overlayFor(model) { let o = overlays.get(model.key); if (!o) { o = new OverlayBatch(root, shellGeometry(model), overlayMat); overlays.set(model.key, o); } return o; }

  function classify(b, def) {
    if (def.shape === 'ring' || def.shape === 'linear') return 'custom';
    if (b.status === 'site' && (b.progress ?? 1) < 1) return 'site';
    return b.status === 'ruin' || b.type === 'ruin' ? 'ruin' : 'model';
  }
  function modelOf(rec, lod) { return rec.kind === 'ruin' ? getRuin(rec.type, rec.variant, rec.extra) : getModel(rec.type, rec.variant, lod, rec.extra); }

  /** Direction (heading) toward the nearest water within reach, or null. */
  function waterFacing(world, x, z, reach) {
    for (const d of [reach, reach * 1.7, reach * 2.6]) {
      let sx = 0, sz = 0, n = 0;
      for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; if (heightAt(world, x + Math.sin(a) * d, z + Math.cos(a) * d) < world.seaLevel - 0.2) { sx += Math.sin(a); sz += Math.cos(a); n++; } }
      if (n && Math.hypot(sx, sz) > 0.3) return Math.atan2(sx, sz);
    }
    return null;
  }

  /** Compute rec.base (world matrix) from the building and the terrain under it. */
  function place(rec, b) {
    const world = game.state.world, def = rec.def;
    rec.x = b.x; rec.z = b.z; rec.rot = b.rot || 0; rec.fl = b.floating ? 1 : 0; rec.dirtyY = false;
    let y = heightAt(world, b.x, b.z);
    if (!Number.isFinite(y)) y = Number.isFinite(b.y) ? b.y : 0;
    let yaw = rec.rot + rec.yawJ;
    if (rec.kind === 'custom') { rec.y = 0; rec.base.makeTranslation(b.x, 0, b.z); return; }
    _q.setFromAxisAngle(UP, yaw);
    if (TILT.has(rec.type)) { // fields and folds lie on the slope
      const e = Math.max(def.w, def.d) * 0.45;
      const hx1 = heightAt(world, b.x + e, b.z), hx0 = heightAt(world, b.x - e, b.z), hz1 = heightAt(world, b.x, b.z + e), hz0 = heightAt(world, b.x, b.z - e);
      let dx = (hx1 - hx0) / (2 * e), dz = (hz1 - hz0) / (2 * e);
      const sl = Math.hypot(dx, dz); if (sl > 0.4) { dx *= 0.4 / sl; dz *= 0.4 / sl; }
      _n.set(-dx, 1, -dz).normalize();
      _q2.setFromUnitVectors(UP, _n); _q.premultiply(_q2);
      y = (y * 2 + hx0 + hx1 + hz0 + hz1) / 6;
    } else if (COASTAL.has(rec.type) || def.site === 'coast') {
      const wa = COASTAL.has(rec.type) ? waterFacing(world, b.x, b.z, Math.max(def.w, def.d) * 0.6 + 6) : null;
      if (wa !== null) { yaw = wa; _q.setFromAxisAngle(UP, yaw); }
      y = Math.max(y, world.seaLevel + (COASTAL.has(rec.type) ? 0.7 : 0.3));
    }
    if (b.floating && rec.type !== 'floating_sanctum' && rec.type !== 'citadel') y += 9; // levitated by aether
    rec.y = y; rec.yaw = yaw;
    // a building whose ground the god tore away under the sea went down with it: drawn no more (not left standing on
    // the water, nor drawn at the bottom of a drowned pit). What floats by aether keeps floating.
    rec.lost = !b.floating && !!(ground && ground.lostWater(b.x, b.z));
    const k = rec.lost ? 1e-4 : 1;
    rec.base.compose(_p.set(b.x, y, b.z), _q, _s.set(rec.scale * rec.sx * k, rec.scale * rec.sy * k, rec.scale * rec.sz * k));
    if (rec.anchor) { rec.anchor.position.set(b.x, y, b.z); rec.anchor.quaternion.copy(_q); rec.anchor.updateMatrixWorld(true); }
    if (rec.site) { rec.site.matrix.copy(rec.base); rec.site.matrixWorldNeedsUpdate = true; rec.site.visible = !rec.lost; }
    if (rec.banner) placeBanner(rec);
  }
  function placeBanner(rec) {
    const def = rec.def;
    rec.banner.base.copy(rec.base).multiply(new THREE.Matrix4().makeTranslation(def.w / 2 + 0.6, 0, def.d / 2 + 0.6));
    const bb = batches.get(rec.banner.key); if (bb) bb.refresh(rec.banner);
  }

  function setup(rec, b, kind) {
    const def = defOf(b.type);
    rec.b = b; rec.type = b.type; rec.kind = kind; rec.civId = b.civId | 0; rec.seed = b.seed | 0; rec.def = def;
    rec.variant = Math.abs(rec.seed) % variantCount(b.type);
    rec.extra = b.type === 'divine_monument' ? (game.state.god && game.state.god.id) || 'zeus' : '';
    rec.phase = h01(rec.seed + 0.5) * 6.283;
    const house = def.cat === 'house';
    rec.scale = house ? 0.96 + h01(rec.seed * 3.1) * 0.09 : 1;
    // houses: a slightly different footprint, height and set-out each, so a street is not a row of clones
    rec.sx = house ? 0.94 + h01(rec.seed * 2.3) * 0.1 : 1; rec.sz = house ? 0.94 + h01(rec.seed * 4.9) * 0.1 : 1;
    rec.sy = house ? 0.92 + h01(rec.seed * 6.1) * 0.18 : 1; rec.yawJ = house ? (h01(rec.seed * 8.3) - 0.5) * 0.12 : 0;
    // per-building tint: brightness and a little warm/cool drift
    const unique = def.max === 1 || !hasModel(b.type);
    const br = unique ? 1 : 0.88 + 0.18 * h01(rec.seed * 1.7), wm = unique ? 0 : (h01(rec.seed * 5.3) - 0.5) * 0.09;
    rec.baseTint.setRGB(br * (1 + wm), br, br * (1 - wm));
    rec.accent = null;
    if (rec.civId >= 1) { rec.accentBase = new THREE.Color(RIVAL_COLORS[(rec.civId - 1) % RIVAL_COLORS.length]); rec.accent = rec.accentBase.clone().lerp(new THREE.Color(1, 1, 1), 0.25); rec.baseTint.lerp(rec.accentBase, 0.07); }
    rec.tint.copy(rec.baseTint);
    // rendered walls of houses take a wash of their own; tiled and thatched roofs of common buildings a batch colour
    if (house) { const w = h01(rec.seed * 9.7), k = 0.8 + 0.13 * h01(rec.seed * 3.7); (rec.wallBase || (rec.wallBase = new THREE.Color())).setHex(WALL_WASH[Math.floor(w * WALL_WASH.length) % WALL_WASH.length]).multiplyScalar(k); rec.wall = rec.wallBase.clone(); } else { rec.wallBase = null; rec.wall = null; }
    if (!unique) { const r = h01(rec.seed * 11.3), k = 0.84 + 0.2 * h01(rec.seed * 13.1); (rec.roofBase || (rec.roofBase = new THREE.Color())).setHex(ROOF_FIRE[Math.floor(r * ROOF_FIRE.length) % ROOF_FIRE.length]).multiplyScalar(k); rec.roof = rec.roofBase.clone(); } else { rec.roofBase = null; rec.roof = null; }
    rec.sig = -1; rec.siteStep = -1; rec.customSig = ''; rec.lod = 0; rec.param = 0; rec.fx[0] = rec.fx[1] = rec.fx[2] = 0;
    rec.radius = Math.max(def.w, def.d, def.h * 0.6, 4) * 0.75 + (def.shape === 'ring' ? (b.data && b.data.radius) || 100 : 0) + (def.shape === 'linear' ? Math.hypot((b.data?.x2 ?? b.x) - b.x, (b.data?.z2 ?? b.z) - b.z) : 0);
    place(rec, b);
    if (kind === 'model' || kind === 'ruin') {
      rec.lod = kind === 'model' ? lodFor(rec, 0) : 0;
      const model = modelOf(rec, rec.lod);
      rec.batch = batchFor(model, def.cat === 'house' ? 16 : 4, loOf(rec, rec.lod)); rec.batch.add(rec);
      if (rec.civId >= 1 && kind === 'model' && (def.cat === 'civic' || def.cat === 'faith' || def.cat === 'defense' || def.cat === 'wonder' || rec.seed % 4 === 0) && def.h > 2.5) {
        const bm = getModel('_banner', 0, 0);
        rec.banner = { base: new THREE.Matrix4(), tint: new THREE.Color(1, 1, 1), accent: rec.accentBase, phase: rec.phase, key: bm.key };
        placeBanner(rec); batchFor(bm, 8).add(rec.banner);
      }
    }
    orderDirty = true;
  }
  function teardown(rec) {
    if (rec.batch) { rec.batch.remove(rec); rec.batch = null; }
    if (rec.obatch) { rec.obatch.remove(rec); rec.obatch = null; }
    if (rec.banner) { const bb = batches.get(rec.banner.key); if (bb) bb.remove(rec.banner); rec.banner = null; }
    if (rec.site) { disposeGroup(rec.site); rec.site = null; }
    if (rec.custom) { disposeGroup(rec.custom); rec.custom = null; }
  }

  function lodFor(rec, cur) {
    const cam = engine.camera.position, d = Math.hypot(cam.x - rec.x, cam.y - rec.y, cam.z - rec.z);
    const q = engine.quality && engine.quality.name, thr = (150 + rec.radius * 9) * (LOD_Q[q] || 1), thr2 = thr * (LOD2_K[q] || 2.8);
    const h = (lvl) => (cur >= lvl ? 0.88 : 1.12); // hysteresis: a level is held a little past its threshold
    return d > thr2 * h(2) ? 2 : d > thr * h(1) ? 1 : 0;
  }
  function setLod(rec, lod) {
    if (rec.kind !== 'model' || lod === rec.lod) return;
    rec.batch.remove(rec);
    const hadOverlay = !!rec.obatch; if (hadOverlay) { rec.obatch.remove(rec); rec.obatch = null; }
    rec.lod = lod;
    const model = modelOf(rec, lod);
    rec.batch = batchFor(model, rec.def.cat === 'house' ? 16 : 4, loOf(rec, lod)); rec.batch.add(rec);
    if (hadOverlay) { rec.obatch = overlayFor(model); rec.obatch.add(rec); }
  }

  /** Crop colour: bare earth → green → gold; stubble in winter. */
  function cropColor(out, growth, season) {
    const g = Math.max(0, Math.min(1, growth));
    if (season === 3) return out.setRGB(0.62, 0.56, 0.42);
    if (g < 0.2) out.setRGB(0.42, 0.5, 0.26); else if (g < 0.65) out.setRGB(0.36, 0.6, 0.24); else { const t = Math.min(1, (g - 0.65) / 0.35); out.setRGB(0.36 + 0.56 * t, 0.6 + 0.12 * t, 0.24 + 0.06 * t); }
    if (season === 2) out.lerp(_tmpC.setRGB(0.95, 0.66, 0.28), 0.35);
    return out;
  }
  const _tmpC = new THREE.Color();

  /** Burning, damage, blessing, selection and model parameters of an instanced building. */
  function syncState(rec, b, t, season) {
    const burning = b.status === 'burning', fire = burning ? Math.max(0.15, Math.min(1, b.fire ?? 0.5)) : 0;
    const dmg = b.maxHp > 0 ? Math.max(0, Math.min(1, 1 - (b.hp ?? b.maxHp) / b.maxHp)) : 0;
    const char = rec.kind === 'ruin' ? 0 : Math.min(1, fire * 0.7 + dmg * (burning ? 0.5 : 0.28));
    const bless = (b.blessedUntil || 0) > t ? Math.min(1, ((b.blessedUntil || 0) - t) / 4) : 0;
    const sel = selectedId === b.id ? 1 : 0;
    let pq = 0;
    if (rec.type === 'farm') pq = Math.round(Math.max(0, Math.min(1.05, b.data && Number.isFinite(b.data.growth) ? b.data.growth : 0.5)) * 40) + season * 64;
    const sig = Math.round(char * 15) + Math.round(fire * 12) * 16 + Math.round(bless * 8) * 256 + sel * 4096 + pq * 8192;
    if (sig === rec.sig) return;
    rec.sig = sig;
    rec.tint.copy(rec.baseTint).lerp(CHAR, char * 0.9);
    if (rec.wallBase) rec.wall.copy(rec.wallBase).lerp(CHAR, char * 0.9);
    if (rec.roofBase) rec.roof.copy(rec.roofBase).lerp(CHAR, char * 0.9);
    if (rec.type === 'farm') {
      const g = (pq % 64) / 40;
      rec.param = season === 3 ? Math.min(g, 0.18) : g;
      rec.accent = cropColor(rec.cropC || (rec.cropC = new THREE.Color()), g, season);
    } else if (rec.accentBase) rec.accent.copy(rec.accentBase).lerp(_tmpC.setRGB(1, 1, 1), 0.25).lerp(CHAR, char * 0.9);
    rec.batch.refresh(rec, engine.env ? engine.env.time : 0);
    rec.fx[0] = bless; rec.fx[1] = fire; rec.fx[2] = sel;
    const want = bless > 0 || fire > 0 || sel > 0;
    if (want && !rec.obatch) { rec.obatch = overlayFor(rec.batch.model); rec.obatch.add(rec); }
    else if (!want && rec.obatch) { rec.obatch.remove(rec); rec.obatch = null; }
    else if (rec.obatch) rec.obatch.refresh(rec);
  }

  function syncSite(rec, b) {
    const step = siteStep(b.progress);
    if (step === rec.siteStep) return;
    rec.siteStep = step;
    if (rec.site) disposeGroup(rec.site);
    const model = getModel(rec.type, rec.variant, 0, rec.extra);
    rec.site = buildSite(model, rec.def, step, mats, rec.seed);
    rec.site.matrix.copy(rec.base); rec.site.matrixWorldNeedsUpdate = true; rec.site.visible = !rec.lost;
    root.add(rec.site);
  }

  function syncCustom(rec, b) {
    const linear = rec.def.shape === 'linear', dat = b.data || {};
    const STEPS = 16, prog = b.status === 'site' ? Math.round(Math.max(0, Math.min(1, b.progress ?? 0)) * STEPS) : STEPS;
    const ruin = b.status === 'ruin', soot = b.status === 'burning' ? Math.round((b.fire ?? 0.5) * 3) : 0;
    // a ring is redrawn when its gates (from the roads) or its open breaches change (walls.js ringInput, the sim's own)
    const ring = linear ? null : ringInput(b, game.state.roads);
    const sig = (linear ? 'L' + Math.round(dat.x2 ?? b.x + 200) + ',' + Math.round(dat.z2 ?? b.z) : 'R' + Math.round(dat.radius || 100)) + '|' + prog + '|' + (ruin ? 1 : 0) + soot + '|' + rec.terrainStamp + '|' + (linear ? '' : ring.sig);
    if (sig === rec.customSig) return;
    if (rec.custom && customBudget <= 0) return; // at most one heavy rebuild per frame
    customBudget--;
    rec.customSig = sig;
    const world = game.state.world;
    const o = linear
      ? { x2: (dat.x2 ?? b.x + 200) - b.x, z2: (dat.z2 ?? b.z) - b.z, h: rec.def.h, progress: prog / STEPS, ruin, soot: soot / 3, seed: rec.seed % 1000 }
      : { type: rec.type, radius: dat.radius || 100, progress: prog / STEPS, ruin, soot: soot / 3, gates: ring.gates, breaches: ring.breaches, seed: rec.seed % 1000, accent: rec.civId >= 1 ? RIVAL_COLORS[(rec.civId - 1) % RIVAL_COLORS.length] : rec.type === 'palisade' ? null : 0xc9b27a };
    // stretches whose ground was torn away fall with it (the sim ruins a wall line that sank; the drawing breaks at once)
    if (ground && ground.edited()) o.sunk = (x, z) => ground.sunk(x, z);
    const model = buildCustomModel(linear ? 'linear' : 'ring', world, b, o);
    if (rec.custom) disposeGroup(rec.custom);
    const g = new THREE.Group();
    // as with pooled models, only the parts that shape the silhouette take a shadow pass: here the bulk materials (the
    // curtain, the tower roofs), by their share of the whole; trims, banners, gilding and the walkway paving do not
    let whole = 0;
    for (const grp of model.groups) for (const part of grp.parts) whole += part.geo.attributes.position.count;
    for (const grp of model.groups) for (const part of grp.parts) {
      const mesh = new THREE.Mesh(part.geo, mats.get(part.mat));
      mesh.name = 'structures-custom:' + part.mat;
      const glow = GLOW_KEYS.has(part.mat), n = part.geo.attributes.position.count;
      // only the bulk materials cast (a part with under 5 % of the vertices is trim: its shadow is lost in the bulk's)
      mesh.castShadow = !glow && part.mat !== 'paved' && (n >= whole * 0.05 || n >= 4000); mesh.receiveShadow = !glow; mesh.matrixAutoUpdate = false;
      g.add(mesh);
    }
    g.matrixAutoUpdate = false; g.matrix.makeTranslation(b.x, 0, b.z); g.matrixWorldNeedsUpdate = true;
    rec.custom = g; root.add(g);
    // its bounds, for the per-cascade shadow cull
    _box.makeEmpty();
    for (const m of g.children) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); _box.union(m.geometry.boundingBox); }
    if (!_box.isEmpty()) { _box.getCenter(_p); _box.getSize(_s); rec.cb = [b.x + _p.x, _p.y, b.z + _p.z, Math.hypot(_s.x, _s.y, _s.z) / 2, _s.y]; } else rec.cb = null;
  }

  /** Per-frame reconciliation. t = sim time, rt = real time (animation). */
  function update(t, rt) {
    const st = game.state; if (!st) return;
    const list = st.buildings || [], season = st.time ? st.time.season | 0 : 0;
    stamp++; customBudget = 1;
    const dr = dirty; dirty = null;
    for (let i = 0; i < list.length; i++) {
      const b = list[i]; if (!b) continue;
      let rec = recs.get(b.id);
      const def = defOf(b.type), kind = classify(b, def);
      if (!rec) {
        rec = { id: b.id, b, base: new THREE.Matrix4(), tint: new THREE.Color(), baseTint: new THREE.Color(), accent: null, accentBase: null, wall: null, wallBase: null, roof: null, roofBase: null, sx: 1, sy: 1, sz: 1, yawJ: 0, fx: [0, 0, 0], bi: -1, oi: -1, batch: null, obatch: null, site: null, custom: null, banner: null, anchor: null, terrainStamp: 0, stamp: 0 };
        recs.set(b.id, rec); setup(rec, b, kind);
      } else if (rec.b !== b || rec.kind !== kind || rec.type !== b.type || rec.civId !== (b.civId | 0) || rec.seed !== (b.seed | 0)) { teardown(rec); setup(rec, b, kind); }
      rec.stamp = stamp;
      if (dr && b.x + rec.radius > dr.x0 && b.x - rec.radius < dr.x1 && b.z + rec.radius > dr.z0 && b.z - rec.radius < dr.z1) { rec.dirtyY = true; rec.terrainStamp++; }
      if (rec.dirtyY || b.x !== rec.x || b.z !== rec.z || (b.rot || 0) !== rec.rot || (b.floating ? 1 : 0) !== rec.fl) {
        place(rec, b);
        if (rec.batch) rec.batch.refresh(rec, rt);
        if (rec.obatch) rec.obatch.refresh(rec);
        if (kind === 'custom') rec.terrainStamp++;
      }
      if (kind === 'site') syncSite(rec, b);
      else if (kind === 'custom') syncCustom(rec, b);
      else syncState(rec, b, t, season);
    }
    // sweep what the state no longer holds
    if (recs.size !== list.length || orderDirty) {
      for (const [id, rec] of recs) if (rec.stamp !== stamp) { teardown(rec); recs.delete(id); orderDirty = true; }
    }
    if (orderDirty) { order = [...recs.values()]; orderDirty = false; lodCursor = 0; }
    // level of detail: a slice of the city each frame
    const nL = Math.min(order.length, 90);
    for (let i = 0; i < nL; i++) { lodCursor = (lodCursor + 1) % order.length; const rec = order[lodCursor]; if (rec.kind === 'model') setLod(rec, lodFor(rec, rec.lod)); }
    overlayMat.uniforms.uTime.value = rt;
    // the eye is dark-adapted at night: the same shimmer needs far less light
    const night = engine.env && Number.isFinite(engine.env.night) ? Math.max(0, Math.min(1, engine.env.night)) : 0;
    overlayMat.uniforms.uGain.value = 1 - 0.72 * night;
    for (const b of batches.values()) b.update(rt);
    for (const o of overlays.values()) o.update();
  }

  function clear() {
    for (const rec of recs.values()) teardown(rec);
    recs.clear(); order = []; orderDirty = true; dirty = null;
    for (const b of batches.values()) b.clear();
    for (const o of overlays.values()) o.clear();
  }
  function dispose() { clear(); for (const b of batches.values()) b.dispose(); for (const o of overlays.values()) o.dispose(); batches.clear(); overlays.clear(); overlayMat.dispose(); }

  /**
   * A scene-graph handle for a building: an Object3D at its base (y = ground), rotated like the building, with
   * userData {id, type, w, d, h, kind}. Sites and ring walls return their actual mesh group. null if unknown.
   */
  function getBuildingObject(id) {
    const rec = recs.get(id); if (!rec) return null;
    if (rec.site) return rec.site;
    if (rec.custom) return rec.custom;
    if (!rec.anchor) {
      rec.anchor = new THREE.Object3D();
      rec.anchor.position.set(rec.x, rec.y, rec.z); rec.anchor.quaternion.setFromAxisAngle(UP, rec.yaw ?? rec.rot);
      rec.anchor.updateMatrixWorld(true);
    }
    const m = rec.batch ? rec.batch.model : null;
    rec.anchor.userData = { id, type: rec.type, w: rec.def.w, d: rec.def.d, h: m ? m.h : rec.def.h, kind: rec.kind };
    return rec.anchor;
  }

  /**
   * The live flames of the finished buildings in reach (Kit.flame in their models, at the level of detail drawn), in
   * world space: writes [x, y, z, size, kind, seed] per flame into `out` (Float32Array, 6 per flame), at most `max`,
   * nearest first when there are more; `reach(kind, size)` → metres from (cx, cy, cz) within which a flame is wanted.
   * Returns the count. Ruins, sites and buildings lost to the sea have none.
   */
  function fires(out, max, cx, cy, cz, reach) {
    let n = 0, worst = -1, worstD = -1;
    for (let i = 0; i < order.length; i++) {
      const rec = order[i];
      if (rec.kind !== 'model' || rec.lost || !rec.batch) continue;
      const f = rec.batch.model.fires;
      if (!f) continue;
      const e = rec.base.elements, sy = Math.hypot(e[4], e[5], e[6]);
      for (let j = 0; j + 4 < f.length; j += 5) {
        const lx = f[j], ly = f[j + 1], lz = f[j + 2];
        const x = e[0] * lx + e[4] * ly + e[8] * lz + e[12], y = e[1] * lx + e[5] * ly + e[9] * lz + e[13], z = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
        const size = f[j + 3] * sy, kind = f[j + 4];
        const d = Math.hypot(x - cx, y - cy, z - cz);
        if (!(d < reach(kind, size))) continue;
        let slot = n;
        if (n >= max) { // full: replace the farthest if this one is nearer
          if (worst < 0) { worstD = -1; for (let k = 0; k < n; k++) { const o = k * 6, dk = Math.hypot(out[o] - cx, out[o + 1] - cy, out[o + 2] - cz); if (dk > worstD) { worstD = dk; worst = k; } } }
          if (d >= worstD) continue;
          slot = worst; worst = -1;
        } else n++;
        const o = slot * 6;
        out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = size; out[o + 4] = kind; out[o + 5] = h01(rec.seed * 0.37 + j * 1.618);
      }
    }
    return n;
  }

  /** Before one shadow cascade renders: hide the merged meshes (walls, aqueducts, sites) that cannot shadow its slice. */
  /** Before one cascade's shadow render: custom meshes and sites only where they can shadow its receivers (custom
   * meshes not at all beyond cascade `customMax`, nor in a cascade whose texel is wider than `customTexel` m). */
  function shadowCull(cs, customMax = 99, customTexel = Infinity) {
    if (!cs) return;
    const cam = engine.camera.position;
    for (let i = 0; i < order.length; i++) {
      const rec = order[i];
      if (rec.custom) {
        const c = rec.cb;
        let vis = cs.i <= customMax && !(cs.texel > customTexel) && (!c || cs.test(c[0], c[1], c[2], c[3], c[4]));
        if (vis && c && rec.def.shape === 'ring') {
          // a ring wall's bounds hold the whole town: test the ring itself against the cascade's caster distances
          const R = (rec.b.data && rec.b.data.radius) || 100, d = Math.hypot(cam.x - rec.x, cam.z - rec.z);
          const reach = c[4] / Math.max(cs.dy, 0.08) + 12;
          vis = Math.abs(R - d) - reach <= cs.hi && Math.hypot(R + d + reach, cam.y - c[1]) >= cs.lo;
        }
        rec.custom.visible = vis;
      }
      if (rec.site) rec.site.visible = !rec.lost && cs.test(rec.x, rec.y + rec.def.h * 0.5, rec.z, rec.radius + rec.def.h * 0.5, rec.def.h);
    }
  }
  function shadowRestore() {
    for (let i = 0; i < order.length; i++) { const rec = order[i]; if (rec.custom) rec.custom.visible = true; if (rec.site) rec.site.visible = !rec.lost; }
  }

  return {
    update, clear, dispose, getBuildingObject, shadowCull, shadowRestore, fires,
    markTerrain(r) { if (!r) return; dirty = dirty ? { x0: Math.min(dirty.x0, r.x0), z0: Math.min(dirty.z0, r.z0), x1: Math.max(dirty.x1, r.x1), z1: Math.max(dirty.z1, r.z1) } : { x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1 }; },
    select(id) { selectedId = id; },
    stats() { let inst = 0, draws = 0; for (const b of batches.values()) if (b.count) { inst += b.count; draws += b.parts.length; } let ov = 0; for (const o of overlays.values()) if (o.count) ov++; let custom = 0; for (const r of recs.values()) { if (r.site) custom += r.site.children.length; if (r.custom) custom += r.custom.children.length; } return { buildings: recs.size, batches: batches.size, instances: inst, partInstances: draws, overlayDraws: ov, meshDraws: custom }; },
  };
}
