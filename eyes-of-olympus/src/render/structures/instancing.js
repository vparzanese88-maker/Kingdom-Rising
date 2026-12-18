// STRUCTURES · pooled batches.
// A Batch places every copy of one model; its parts are instances in BatchedMesh pools shared by all models of the same
// material (see Pool below). Owners are plain records with
//   owner.base    THREE.Matrix4   world transform of the instance
//   owner.tint    THREE.Color     multiplies walls (seed variation, charring)
//   owner.accent  THREE.Color     multiplies roofs and cloth (rival colours); falls back to tint
//   owner.roof    THREE.Color?    multiplies roof tiles and thatch when there is no accent (per-house weathering)
//   owner.wall    THREE.Color?    multiplies plaster and mudbrick (per-house whitewash, ochre or clay); falls back to tint
//   owner.phase   number          animation phase offset        owner.param  number  model-specific (crop growth, oar stroke)
// and the batch stores the instance index back on the owner under a slot name, so one owner can sit in several batches.
import * as THREE from 'three';
import { ACCENT_KEYS, GLOW_KEYS, ROOF_KEYS, WALL_KEYS } from './mats.js';
import { blockHull } from './shadowgrid.js';

const _m = new THREE.Matrix4(), _a = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const WHITE = new THREE.Color(1, 1, 1);

/**
 * Local matrix of an animated group at time t.
 * spec: {pivot:[x,y,z], spin (rad/s about the group's own axis), tilt (rad), precess (rad/s: the tilted axis wanders),
 *        bob (m), bobHz, flicker (flame-like pulsing scale), grow (scale Y by owner.param), row (oar stroke, side ±1),
 *        sway (rad, gentle rocking), still: true → only recomputed when the owner is refreshed}
 */
export function animMatrix(out, spec, t, owner) {
  const ph = owner.phase || 0, pv = spec.pivot;
  let px = pv ? pv[0] : 0, py = pv ? pv[1] : 0, pz = pv ? pv[2] : 0;
  if (spec.bob) py += spec.bob * Math.sin(t * (spec.bobHz || 0.15) * Math.PI * 2 + ph);
  _q.identity();
  if (spec.precess || spec.tilt) {
    _q.setFromAxisAngle(Y, (spec.precess || 0) * t + ph);
    _q.multiply(_q2.setFromAxisAngle(X, spec.tilt || 0));
  }
  if (spec.spin) _q.multiply(_q2.setFromAxisAngle(Y, spec.spin * t + ph));
  if (spec.sway) _q.multiply(_q2.setFromAxisAngle(Z, spec.sway * Math.sin(t * 0.7 + ph)));
  _s.set(1, 1, 1);
  if (spec.flicker) {
    const f = spec.flicker;
    _s.set(1 + 0.14 * f * Math.sin(t * 9.1 + ph * 3), 1 + 0.22 * f * Math.sin(t * 12.7 + ph * 5) + 0.1 * f * Math.sin(t * 23.1 + ph), 1 + 0.14 * f * Math.sin(t * 10.3 + ph * 7));
    _q.multiply(_q2.setFromAxisAngle(Y, t * 1.9 + ph));
  }
  if (spec.grow) _s.y = Math.max(0.02, owner.param || 0);
  if (spec.row) { // oar bank: dip and sweep, only while under way
    const a = (owner.param || 0) > 0.15 ? 1 : 0, w = t * 2.4 + ph;
    _q.setFromEuler(_e.set(0, 0.22 * a * Math.sin(w) * spec.row, 0.16 * a * Math.cos(w) * spec.row, 'YXZ'));
  }
  return out.compose(_p.set(px, py, pz), _q, _s);
}

// ── pooled draws ────────────────────────────────────────────────────────────────────────────────
// Every placed part of every model is an instance in one BatchedMesh per material (and whether it takes shadows): a
// whole city of fifty building types draws in a few dozen calls instead of one call per (type, variant, LOD, material).
// Whether a part casts a shadow is decided per instance: the shadow pass leaves the small fittings out, so one pool
// serves both and costs one main-pass call. Animated parts share the pool of their material; their matrices are
// re-written each frame, which re-uploads only that pool's small matrix texture.
const POOLS = new WeakMap();   // root → Map(key → Pool)
class Pool {
  constructor(root, material, receive) {
    this.root = root; this.material = material; this.receive = receive;
    this.geoIds = new Map(); this.vCap = 4096; this.vUsed = 0; this.iCap = 64; this.live = 0;
    this.castLive = 0; this.noCast = new Set();
    const m = new THREE.BatchedMesh(this.iCap, this.vCap, this.vCap * 2, material);
    m.frustumCulled = false;   // the whole-batch sphere is never recomputed; instances are culled one by one instead
    m.sortObjects = false; m.matrixAutoUpdate = false; m.castShadow = false; m.receiveShadow = receive; m.visible = false;
    m.name = 'structures-pool:' + (material.name || material.type);
    // the shadow pass draws only the instances that cast: the others are hidden while its draw list is made
    const nc = this.noCast, base = THREE.BatchedMesh.prototype.onBeforeRender;
    m.onBeforeShadow = function (renderer, object, camera, shadowCamera, geometry, depthMaterial) {
      for (const id of nc) this.setVisibleAt(id, false);
      base.call(this, renderer, null, shadowCamera, geometry, depthMaterial);
      for (const id of nc) this.setVisibleAt(id, true);
    };
    this.mesh = m; root.add(m);
  }
  geo(g) {
    let id = this.geoIds.get(g);
    if (id !== undefined) return id;
    const n = g.attributes.position.count;
    if (this.vUsed + n > this.vCap) { let c = this.vCap; while (c < this.vUsed + n) c *= 2; this.mesh.setGeometrySize(c, c * 2); this.vCap = c; }
    id = this.mesh.addGeometry(g);
    this.vUsed += n; this.geoIds.set(g, id);
    return id;
  }
  add(geoId, cast) {
    if (this.live >= this.iCap) { this.iCap *= 2; this.mesh.setInstanceCount(this.iCap); }
    this.live++; this.mesh.visible = true;
    const id = this.mesh.addInstance(geoId);
    if (cast) { this.castLive++; this.mesh.castShadow = true; } else this.noCast.add(id);
    return id;
  }
  remove(id) {
    if (id < 0) return;
    this.mesh.deleteInstance(id);
    if (!this.noCast.delete(id) && --this.castLive <= 0) { this.castLive = 0; this.mesh.castShadow = false; }
    if (--this.live <= 0) { this.live = 0; this.mesh.visible = false; }
  }
  dispose() { this.root.remove(this.mesh); this.mesh.dispose(); this.geoIds.clear(); this.noCast.clear(); }
}
function poolFor(root, material, receive) {
  let map = POOLS.get(root);
  if (!map) { map = new Map(); POOLS.set(root, map); }
  const key = material.uuid + (receive ? '|r' : '|-');
  let p = map.get(key);
  if (!p) { p = new Pool(root, material, receive); map.set(key, p); }
  return p;
}
/**
 * Per shadow cascade: let the pools' own casting instances (the animated parts the shadow proxy leaves out: crops,
 * sails, flags, wheels …) cast into this cascade or not. allow = false for a coarse cascade whose texels are wider than
 * those parts ('low' far cascade); pass true again to restore. Never allocates.
 */
export function gatePoolShadows(root, allow) {
  const map = POOLS.get(root);
  if (map) for (const p of map.values()) p.mesh.castShadow = allow && p.castLive > 0;
}
/** Draw calls the pools under a root issue in the main pass (pools with at least one instance), and live instances. */
export function poolStats(root) {
  let draws = 0, instances = 0, vertices = 0;
  const map = POOLS.get(root);
  if (map) for (const p of map.values()) if (p.live > 0) { draws++; instances += p.live; vertices += p.vUsed; }
  return { draws, instances, vertices };
}
/** Free every pool under a root (on dispose). */
export function disposePools(root) {
  const pr = PROXIES.get(root); if (pr) { pr.dispose(); PROXIES.delete(root); }
  const map = POOLS.get(root); if (!map) return; for (const p of map.values()) p.dispose(); map.clear(); POOLS.delete(root);
}

// ── shadow proxies ──────────────────────────────────────────────────────────────────────────────
// The shadow passes do not draw the material pools. Every placed building also has an instance in ONE depth-only
// BatchedMesh per root, the shadow proxy, whose geometry is the model's static casting parts merged into a single
// position-only mesh. So a whole city costs one call per cascade, and each cascade picks per building:
//   · nothing, when the building's shadow cannot fall into the slice of the view that cascade shades (engine.shadowCullers
//     hand each cascade's receiver volume, see lighting.js) or when it is under a few texels of that cascade's map;
//   · the detailed proxy in the first cascade for buildings near the camera;
//   · a block hull (shadowgrid.js, a tenth of the triangles or less) where the cascade's texels are as large as its cells;
//   · the distant model's proxy (a third to a fifth of the triangles) everywhere else.
// The proxy is visible only while the shadow maps are drawn (cull → restore), so the main pass never sees it.
const PROXIES = new WeakMap(); // root → ShadowProxy
const _sgeo = new WeakMap();   // model → merged casting geometry (or null)
export class ShadowProxy {
  constructor(root) {
    const mat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    mat.name = 'structures-shadow'; mat.userData.eooNoSetup = true;
    this.root = root; this.material = mat;
    this.geoIds = new Map(); this.vCap = 8192; this.vUsed = 0; this.iCap = 128; this.live = 0;
    this.list = [];            // entries {owner, hi, lo, box, cell, r, h, idx}
    const m = new THREE.BatchedMesh(this.iCap, this.vCap, this.vCap * 2, mat);
    m.frustumCulled = false; m.sortObjects = false; m.matrixAutoUpdate = false;
    m.castShadow = true; m.receiveShadow = false; m.visible = false;
    m.name = 'structures-shadow-proxy';
    this.mesh = m; root.add(m);
    this.stats = { drawn: 0, fine: 0, skipped: 0, coarse: 0 };
    this.fineFirst = true;     // the first cascade draws the detailed proxies (off at 'low')…
    this.fineDist = 1e9;       // …for buildings within this distance (m) of the camera at (camX, camY, camZ)
    this.camX = 0; this.camY = 0; this.camZ = 0;
    this.boxTexels = 1;        // block hulls where a cascade texel is at least this many hull cells (Infinity: never)
  }
  geo(g) {
    let id = this.geoIds.get(g);
    if (id !== undefined) return id;
    const n = g.attributes.position.count;
    if (this.vUsed + n > this.vCap) { let c = this.vCap; while (c < this.vUsed + n) c *= 2; this.mesh.setGeometrySize(c, c * 2); this.vCap = c; }
    id = this.mesh.addGeometry(g);
    this.vUsed += n; this.geoIds.set(g, id);
    return id;
  }
  _inst(geoId) {
    if (this.live >= this.iCap) { this.iCap *= 2; this.mesh.setInstanceCount(this.iCap); }
    this.live++;
    return this.mesh.addInstance(geoId);
  }
  /**
   * Add an owner: hiGeo / loGeo / boxGeo position-only geometries (loGeo, boxGeo may be null), cell: the block hull's
   * cell size (model units). r, h: radius and height (model units).
   */
  add(owner, hiGeo, loGeo, r, h, boxGeo = null, cell = 1) {
    const hi = this._inst(this.geo(hiGeo)), lo = loGeo && loGeo !== hiGeo ? this._inst(this.geo(loGeo)) : -1;
    const box = boxGeo ? this._inst(this.geo(boxGeo)) : -1;
    const e = { owner, hi, lo, box, cell, r, h, idx: this.list.length };
    this.list.push(e);
    this.place(e);
    return e;
  }
  place(e) {
    this.mesh.setMatrixAt(e.hi, e.owner.base);
    if (e.lo >= 0) this.mesh.setMatrixAt(e.lo, e.owner.base);
    if (e.box >= 0) this.mesh.setMatrixAt(e.box, e.owner.base);
  }
  remove(e) {
    if (!e || this.list[e.idx] !== e) return;
    this.mesh.deleteInstance(e.hi); this.live--;
    if (e.lo >= 0) { this.mesh.deleteInstance(e.lo); this.live--; }
    if (e.box >= 0) { this.mesh.deleteInstance(e.box); this.live--; }
    const last = this.list.pop();
    if (last !== e) { this.list[e.idx] = last; last.idx = e.idx; }
    e.idx = -1;
  }
  /**
   * Before one cascade's shadow render. cs: the cascade (lighting.js: {i, test(x,y,z,r,h), texel}) or undefined (draw
   * every building with its distant proxy). Never allocates.
   */
  cull(cs) {
    const list = this.list, mesh = this.mesh;
    mesh.visible = list.length > 0;
    let drawn = 0, fine = 0, skipped = 0, coarse = 0;
    const minSize = cs ? 2.5 * cs.texel : 0, first = cs ? cs.i === 0 && this.fineFirst : false;
    const fd2 = this.fineDist * this.fineDist, cx = this.camX, cy = this.camY, cz = this.camZ;
    for (let k = 0; k < list.length; k++) {
      const e = list[k], m = e.owner.base.elements;
      const sx = Math.hypot(m[0], m[1], m[2]), sy = Math.hypot(m[4], m[5], m[6]);
      const h = e.h * sy, r = e.r * sx;
      let vis = true;
      if (cs) {
        if (2 * Math.max(r, h) < minSize) vis = false;
        else vis = cs.test(m[12], m[13] + h * 0.5, m[14], Math.hypot(r, h * 0.5), h);
      }
      // 0 nothing · 1 block hull · 2 distant model · 3 detailed model (each falling back to what the entry has)
      let lv = 0;
      if (vis) {
        if (e.box >= 0 && cs && cs.texel >= e.cell * sx * this.boxTexels) lv = 1;
        else if (e.lo >= 0 && !(first && (m[12] - cx) * (m[12] - cx) + (m[13] - cy) * (m[13] - cy) + (m[14] - cz) * (m[14] - cz) < fd2)) lv = 2;
        else lv = 3;
      }
      mesh.setVisibleAt(e.hi, lv === 3 || (lv === 2 && e.lo < 0));
      if (e.lo >= 0) mesh.setVisibleAt(e.lo, lv === 2);
      if (e.box >= 0) mesh.setVisibleAt(e.box, lv === 1);
      if (vis) { drawn++; if (lv === 1) coarse++; else if (lv === 3 && e.lo >= 0) fine++; } else skipped++;
    }
    this.stats.drawn = drawn; this.stats.fine = fine; this.stats.skipped = skipped; this.stats.coarse = coarse;
  }
  restore() { this.mesh.visible = false; }
  dispose() { this.root.remove(this.mesh); this.mesh.dispose(); this.material.dispose(); this.geoIds.clear(); this.list.length = 0; }
}
/** The shadow proxy of a root (created on first use). */
export function shadowProxyFor(root) {
  let p = PROXIES.get(root);
  if (!p) { p = new ShadowProxy(root); PROXIES.set(root, p); }
  return p;
}
/** The shadow proxy of a root, if one was made. */
export function getShadowProxy(root) { return PROXIES.get(root) || null; }
function partSize(geo) { if (!geo.boundingBox) geo.computeBoundingBox(); const bb = geo.boundingBox; return Math.hypot(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z); }
/** Does a part of a model cast a shadow? Only the parts that shape the silhouette: small fittings would only cost work. */
function castsShadow(p, whole) {
  return !GLOW_KEYS.has(p.mat) && p.mat !== 'crystal' && (partSize(p.geo) >= whole * 0.3 || p.geo.attributes.position.count >= 900);
}
function wholeSize(model) { let whole = 0; for (const g of model.groups) for (const p of g.parts) whole = Math.max(whole, partSize(p.geo)); return whole; }
const _sbox = new WeakMap();   // model → {geo, cell}: block hull of its casting geometry
/** The block hull (shadowgrid.js) of a model's static casting parts, cached per model: {geo|null, cell}. */
export function shadowBlocks(model) {
  let b = _sbox.get(model);
  if (!b) { const g = shadowGeometry(model); b = g ? blockHull(g.attributes.position.array) : { geo: null, cell: 1 }; _sbox.set(model, b); }
  return b;
}
/** One position-only geometry holding every static casting part of a model (null if nothing casts). Cached per model. */
export function shadowGeometry(model) {
  if (_sgeo.has(model)) return _sgeo.get(model);
  const whole = wholeSize(model), src = [];
  let n = 0;
  for (const g of model.groups) { if (g.anim) continue; for (const p of g.parts) if (castsShadow(p, whole)) { src.push(p.geo); n += p.geo.attributes.position.count; } }
  let geo = null;
  if (n > 0) {
    const pos = new Float32Array(n * 3);
    let o = 0;
    for (const g of src) {
      const a = g.attributes.position, ix = g.index;
      if (ix) for (let i = 0; i < ix.count; i++) { const v = ix.getX(i); pos[o++] = a.getX(v); pos[o++] = a.getY(v); pos[o++] = a.getZ(v); }
      else { pos.set(a.array.subarray(0, a.count * 3), o); o += a.count * 3; }
    }
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(o === pos.length ? pos : pos.slice(0, o), 3));
    geo.computeBoundingSphere(); geo.computeBoundingBox();
  }
  _sgeo.set(model, geo);
  return geo;
}

/** The instance colour of a part by its role: 1 cloth and crops, 2 roofs, 3 rendered walls, 0 everything else. */
function colorOf(role, o) {
  if (role === 1) return o.accent || o.tint || WHITE;
  if (role === 2) return o.accent || o.roof || o.tint || WHITE;
  if (role === 3) return o.wall || o.tint || WHITE;
  return o.tint || WHITE;
}

export class Batch {
  /**
   * Every placed copy of one model. Each model part is an instance in the shared pool of its material.
   * @param {THREE.Object3D} root  @param {{groups:Array}} model  @param {{get:Function}} mats
   * @param {{slot?:string, cap?:number, shadows?:boolean, ds?:boolean}} [o]
   */
  constructor(root, model, mats, o = {}) {
    this.root = root; this.model = model; this.slot = o.slot || 'bi'; this.ids = this.slot + '$';
    this.count = 0; this.owners = [];
    this.parts = [];      // {pool, geoId, cast, anim, still, role, glow}
    this.hasAnim = false;
    this.shadows = o.shadows !== false;
    // only the parts that matter to the silhouette cast shadows: small fittings would only cost shadow-pass work. The
    // static ones cast through the root's shadow proxy (one merged mesh per model, a lighter one from `o.lo`, the
    // distant model, for the far cascades); only animated casting parts still cast from their material pools.
    this.proxy = this.shadows && o.proxy !== false ? shadowProxyFor(root) : null;
    this.pslot = this.slot + '#';
    this.shadowHi = this.proxy ? shadowGeometry(model) : null;
    this.shadowLo = this.proxy && o.lo && o.lo !== model ? shadowGeometry(o.lo) : null;
    if (!this.shadowHi) this.proxy = null;
    // the block hull, from the distant model (the same outline), kept only where it is much lighter than that
    const blocks = this.proxy ? shadowBlocks(this.shadowLo ? o.lo : model) : null;
    const lighter = (this.shadowLo || this.shadowHi) ? (this.shadowLo || this.shadowHi).attributes.position.count : 0;
    this.shadowBox = blocks && blocks.geo && blocks.geo.attributes.position.count < lighter * 0.6 ? blocks.geo : null;
    this.shadowCell = blocks ? blocks.cell : 1;
    this.shadowR = model.r || 1; this.shadowH = model.h || 1;
    const whole = wholeSize(model);
    for (const g of model.groups) for (const p of g.parts) {
      const glow = GLOW_KEYS.has(p.mat);
      const cast = this.shadows && castsShadow(p, whole) && (!this.proxy || !!g.anim);
      const anim = g.anim && !g.anim.still ? g.anim : null;
      const material = o.ds ? mats.get(p.mat, true) : mats.get(p.mat, false, true);
      const pool = poolFor(root, material, !glow);
      const role = glow ? 0 : ROOF_KEYS.has(p.mat) ? 2 : ACCENT_KEYS.has(p.mat) ? 1 : WALL_KEYS.has(p.mat) ? 3 : 0;
      this.parts.push({ pool, geoId: pool.geo(p.geo), cast, anim, still: g.anim && g.anim.still ? g.anim : null, role, glow });
      if (anim) this.hasAnim = true;
    }
  }
  add(owner) {
    const i = this.count++;
    this.owners[i] = owner; owner[this.slot] = i;
    const ids = owner[this.ids] || (owner[this.ids] = []);
    ids.length = this.parts.length;
    for (let k = 0; k < this.parts.length; k++) { const p = this.parts[k]; ids[k] = p.pool.add(p.geoId, p.cast); }
    if (this.proxy) owner[this.pslot] = this.proxy.add(owner, this.shadowHi, this.shadowLo, this.shadowR, this.shadowH, this.shadowBox, this.shadowCell);
    this.refresh(owner);
    return i;
  }
  remove(owner) {
    const i = owner[this.slot];
    if (i === undefined || i < 0 || this.owners[i] !== owner) return;
    const ids = owner[this.ids];
    if (ids) for (let k = 0; k < this.parts.length; k++) { this.parts[k].pool.remove(ids[k]); ids[k] = -1; }
    if (this.proxy && owner[this.pslot]) { this.proxy.remove(owner[this.pslot]); owner[this.pslot] = null; }
    const last = --this.count;
    if (i !== last) { const mv = this.owners[last]; this.owners[i] = mv; mv[this.slot] = i; }
    this.owners.length = last; owner[this.slot] = -1;
  }
  /** Re-write matrices and colours of one owner (after it moved, changed tint or param). */
  refresh(owner, t = 0) {
    const i = owner[this.slot], ids = owner[this.ids];
    if (i === undefined || i < 0 || !ids) return;
    for (let k = 0; k < this.parts.length; k++) {
      const p = this.parts[k], mesh = p.pool.mesh, id = ids[k];
      const spec = p.anim || p.still;
      if (spec) { animMatrix(_a, spec, t, owner); _m.multiplyMatrices(owner.base, _a); mesh.setMatrixAt(id, _m); }
      else mesh.setMatrixAt(id, owner.base);
      if (!p.glow) mesh.setColorAt(id, colorOf(p.role, owner));
    }
    const pe = this.proxy && owner[this.pslot];
    if (pe) this.proxy.place(pe);
  }
  /** Per-frame: advance animated groups. */
  update(t) {
    if (this.count === 0 || !this.hasAnim) return;
    for (let k = 0; k < this.parts.length; k++) {
      const p = this.parts[k];
      if (!p.anim) continue;
      const mesh = p.pool.mesh;
      for (let i = 0; i < this.count; i++) { const o = this.owners[i]; animMatrix(_a, p.anim, t, o); _m.multiplyMatrices(o.base, _a); mesh.setMatrixAt(o[this.ids][k], _m); }
    }
  }
  clear() {
    for (let i = 0; i < this.count; i++) {
      const o = this.owners[i], ids = o && o[this.ids];
      if (ids) for (let k = 0; k < this.parts.length; k++) { this.parts[k].pool.remove(ids[k]); ids[k] = -1; }
      if (o && this.proxy && o[this.pslot]) { this.proxy.remove(o[this.pslot]); o[this.pslot] = null; }
      if (o) o[this.slot] = -1;
    }
    this.owners.length = 0; this.count = 0;
  }
  /** The pools (and the GPU copies of the geometry) are shared and freed by disposePools(root). */
  dispose() { this.clear(); this.parts.length = 0; }
}

// ── overlay: blessing shimmer, ember glow, selection rim ────────────────────────────────────────
const OVERLAY_VS = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 aFx;
varying vec3 vFx; varying vec3 vWp; varying vec3 vN;
void main() {
  vFx = aFx;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWp = wp.xyz;
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}`;
const OVERLAY_FS = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uTime; uniform float uGain;
varying vec3 vFx; varying vec3 vWp; varying vec3 vN;
float h31(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
void main() {
  #include <logdepthbuf_fragment>
  vec3 V = cameraPosition - vWp; float dist = length(V); V /= max(dist, 1e-3);
  float fr = pow(1.0 - abs(dot(normalize(vN), V)), 2.4);
  vec3 col = vec3(0.0);
  // blessing: a gold rim and a slow band of light climbing the walls
  float band = pow(0.5 + 0.5 * sin(vWp.y * 0.8 - uTime * 1.5 + vWp.x * 0.11 + vWp.z * 0.07), 14.0);
  float mote = step(0.992, h31(floor(vWp * 5.0) + floor(uTime * 2.0)));
  col += vFx.x * vec3(1.0, 0.76, 0.34) * (fr * 0.45 + 0.03 + 0.34 * band + 0.6 * mote) * uGain;
  // burning: ember veins crawling over the charred surface
  float n = n3(vWp * 1.15) * 0.62 + n3(vWp * 3.7 + vec3(0.0, -uTime * 0.45, 0.0)) * 0.38;
  float e = smoothstep(0.72 - 0.2 * vFx.y, 0.9, n + 0.07 * sin(uTime * 3.1 + vWp.x * 2.3 + vWp.z * 1.7));
  col += vFx.y * (e * vec3(2.3, 0.6, 0.08) + vec3(0.1, 0.022, 0.003)) * mix(1.0, uGain, 0.5);
  // selection: a calm pale rim
  col += vFx.z * vec3(1.0, 0.94, 0.78) * (fr * 0.6 + 0.07 + 0.045 * sin(uTime * 3.6)) * uGain;
  col *= exp(-dist * 0.00035);
  gl_FragColor = vec4(col, 1.0);
}`;

export function createOverlayMaterial() {
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uGain: { value: 1 } }, vertexShader: OVERLAY_VS, fragmentShader: OVERLAY_FS,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  m.userData.eooNoSetup = true; // unlit additive shell: fades with distance by itself
  return m;
}
/** One geometry holding every opaque static part of a model (positions + normals only). */
export function shellGeometry(model) {
  let n = 0; const src = [];
  for (const g of model.groups) { if (g.anim) continue; for (const p of g.parts) if (!GLOW_KEYS.has(p.mat)) { src.push(p.geo); n += p.geo.attributes.position.count; } }
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
  let o = 0;
  for (const g of src) { pos.set(g.attributes.position.array, o); nrm.set(g.attributes.normal.array, o); o += g.attributes.position.array.length; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.computeBoundingSphere();
  return geo;
}
/** Instanced additive shell over the buildings that are blessed, burning or selected. Owners carry owner.fx = [bless, fire, select]. */
export class OverlayBatch {
  constructor(root, shell, material) {
    this.root = root; this.material = material; this.shell = shell;
    this.cap = 0; this.count = 0; this.owners = []; this.mesh = null; this.dirty = false;
    this._grow(4);
  }
  _grow(cap) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.shell.attributes.position); geo.setAttribute('normal', this.shell.attributes.normal);
    geo.boundingSphere = this.shell.boundingSphere;
    const fx = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); fx.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFx', fx);
    const mesh = new THREE.InstancedMesh(geo, this.material, cap);
    mesh.matrixAutoUpdate = false; mesh.count = this.count; mesh.renderOrder = 3; mesh.visible = this.count > 0;
    if (this.mesh) {
      mesh.instanceMatrix.array.set(this.mesh.instanceMatrix.array.subarray(0, this.count * 16));
      fx.array.set(this.mesh.geometry.attributes.aFx.array.subarray(0, this.count * 3));
      this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.dispose();
    }
    this.mesh = mesh; this.cap = cap; this.root.add(mesh); this.dirty = true;
  }
  add(owner) {
    if (this.count >= this.cap) this._grow(this.cap * 2);
    const i = this.count++; this.owners[i] = owner; owner.oi = i;
    this.mesh.count = this.count; this.mesh.visible = true;
    this.refresh(owner);
  }
  refresh(owner) {
    const i = owner.oi; if (i === undefined || i < 0) return;
    owner.base.toArray(this.mesh.instanceMatrix.array, i * 16); this.mesh.instanceMatrix.needsUpdate = true;
    const a = this.mesh.geometry.attributes.aFx; a.array[i * 3] = owner.fx[0]; a.array[i * 3 + 1] = owner.fx[1]; a.array[i * 3 + 2] = owner.fx[2]; a.needsUpdate = true;
    this.dirty = true;
  }
  remove(owner) {
    const i = owner.oi; if (i === undefined || i < 0 || this.owners[i] !== owner) return;
    const last = --this.count;
    if (i !== last) {
      const mv = this.owners[last]; this.owners[i] = mv; mv.oi = i;
      this.mesh.instanceMatrix.array.copyWithin(i * 16, last * 16, last * 16 + 16); this.mesh.instanceMatrix.needsUpdate = true;
      const a = this.mesh.geometry.attributes.aFx; a.array.copyWithin(i * 3, last * 3, last * 3 + 3); a.needsUpdate = true;
    }
    this.owners.length = last; owner.oi = -1;
    this.mesh.count = this.count; this.mesh.visible = this.count > 0; this.dirty = true;
  }
  update() { if (this.dirty && this.count) { this.dirty = false; this.mesh.computeBoundingSphere(); } }
  clear() { for (const o of this.owners) if (o) o.oi = -1; this.owners.length = 0; this.count = 0; this.mesh.count = 0; this.mesh.visible = false; }
  dispose() { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.dispose(); this.owners.length = 0; }
}
