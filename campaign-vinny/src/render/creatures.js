// MYTHOLOGICAL CREATURES — renderer for state.creatures (owner: creatures).
//
// Every creature type is an original procedural skinned rig (src/render/creatures/*): one SkinnedMesh per creature,
// geometry + inverse bind matrices shared per type, animated purely by posing bones each frame from the creature's
// `anim` value with eased cross-fades, distance-driven gaits, target tracking and secondary motion.
// This file is the manager: reconcile by id, smooth interpolation of sim positions, stance rings, damage flash,
// possession tint, death → dissolve, flier banking and ground shadows, spark effects, anchors for other modules.
//
// API (game.creatures):
//   update(rdt, simDt)
//   getObject(id) → THREE.Object3D | null            the creature's root (a SkinnedMesh; userData = {kind:'creature', id})
//   getAnchor(id, out?) → {x,y,z} | null             world position of the head / mouth (fire breath, speech, bolts)
//   getAnchorDir(id, out?) → {x,y,z} | null          unit world direction the head is facing
//   pick(origin, dir, maxDist?) → {id, dist} | null  nearest creature hit by a ray (bounding spheres) — for the controller
//   count() → number of live rigs       dispose()
// Events consumed: 'state:replaced'. Events emitted: none.
import * as THREE from 'three';
import { CREATURE_BY_ID } from '../sim/data/creatures.js';
import { GOD_BY_ID } from '../sim/data/gods.js';
import { heightAt } from '../sim/world.js';
import { RigBuilder, instantiate, resetPose } from './creatures/builder.js';
import { makeMaterials, cloneMaterials, disposeMaterials, lavaTime, creatureNight } from './creatures/materials.js';
import { setup } from './util.js';
import { createSparks } from './creatures/sparks.js';
import { createMarks } from './creatures/marks.js';
import { RIGS } from './creatures/registry.js';

const ANIMS = ['idle', 'walk', 'run', 'fly', 'swim', 'attack', 'roar', 'cast', 'die', 'sleep'];
const DETAIL = { low: 0.7, medium: 0.85, high: 1, ultra: 1.2 };
// Level of detail. The creatures largest on screen (at most NEAR_MAX, and at least NEAR_PX pixels tall) are drawn with
// every material and cast real shadows; the rest draw every lit surface in one merged vertex-coloured material with
// no shadow pass, and the smaller they are on screen the less often their skeleton is re-posed.
const NEAR_MAX = { low: 3, medium: 6, high: 10, ultra: 14 };
const NEAR_PX = 70;
const TINY_PX = 36;      // below this an eye's glow is a pixel or two: it folds into the body's draw
// Far creatures smaller than COARSE_PX (every far creature at low quality) also swap to a coarser sculpt of the same
// rig (half the detail: fewer rings and segments, same bones, same slots), sharing the full prototype's skeleton
// layout and materials. A crowd of monsters (a busy battle, the showcase) then costs roughly a third less.
const COARSE_PX = 60;
const COARSE_K = 0.5;
// Hero detail: the creature the camera is on gets a finer sculpt of the same rig (same bones, slots and materials, so
// it swaps like the coarse one): the possessed creature, the Titan, and the largest creature on screen above HERO_PX.
// Built in idle time (or between frames in a host without requestIdleCallback), never in the middle of a frame; until
// it is ready the near sculpt stands in. HERO_MAX caps its triangles per tier [low, medium, high, ultra]; other types
// are capped at 2x their near sculpt.
const HERO_K = { low: 1.6, medium: 1.6, high: 2.0, ultra: 2.0 };
const HERO_PX = 360;
const HERO_MAX = { titan: [30000, 45000, 60000, 60000], kraken: [10000, 14000, 18000, 18000] };
const TIER_I = { low: 0, medium: 1, high: 2, ultra: 3 };
const TAU = Math.PI * 2;
// a worn flier's height stepping more than DROP_MIN m in one frame (a touchdown) is eased out at DROP_K (1/s)
const DROP_MIN = 0.25, DROP_K = 14, DROP_STILL = 0.15;   // (not on frames of DROP_STILL s or longer: each is a still)
const wrap = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const fin = (v, d) => (Number.isFinite(v) ? v : d);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _col = new THREE.Color(), _aura = new THREE.Color();
const _sphere = new THREE.Sphere(), _ray = new THREE.Ray();
const GOLD = new THREE.Color(1.0, 0.72, 0.26), RED = new THREE.Color(1.0, 0.13, 0.08);
const FLASH_HURT = new THREE.Color(1.0, 0.55, 0.4), FLASH_HEAL = new THREE.Color(0.75, 1.0, 0.6);

export function createCreatures(game) {
  const engine = game.engine;
  const group = new THREE.Group();
  group.name = 'creatures';
  ((engine.groups && engine.groups.beings) || engine.scene).add(group);

  /** @type {Map<number, object>} */
  const insts = new Map();
  const orphans = [];            // rigs whose creature left the state: finishing their death / fading out
  const protos = new Map();      // `${type}|${detail}` → prototype
  const broken = new Set();      // types whose build or animate threw (logged once, then skipped)
  let lastState = null, frame = 0, detail = 1, tier = 'high';
  const heroQ = [];              // prototypes whose hero sculpt is wanted and not built yet
  let heroCb = 0;                // an idle callback is pending

  const surface = (x, z) => { const w = game.state.world; return Math.max(heightAt(w, x, z), w.seaLevel); };
  const sparks = createSparks(engine, group);
  const marks = createMarks(engine, group, surface);

  function currentDetail() {
    const q = engine.quality;
    const name = (q && (q.name || q)) || (game.settings && game.settings.get && game.settings.get('quality')) || 'high';
    tier = DETAIL[name] ? name : 'high';
    return DETAIL[name] || 1;
  }

  function getProto(type) {
    const key = type + '|' + detail;
    let p = protos.get(key);
    if (p) return p;
    const mod = RIGS[type], def = CREATURE_BY_ID[type];
    if (!mod || !def || broken.has(type)) return null;
    try {
      const rb = new RigBuilder(detail);
      const info = mod.build(rb, def) || {};
      p = rb.finish();
      const h = def.height;
      p.info = { anchor: 'head', anchorOff: [0, 0, 0], ringR: h * 0.6, shadowR: h * 0.8, stride: [h * 0.9, h * 1.5], dieTime: 2.6, linger: 2.5, fadeTime: 2.5, blend: 6, slope: false, headH: h, ...info };
      p.materials = makeMaterials(engine, p.slots, mod.materials || {});
      p.mod = mod; p.def = def; p.type = type;
      protos.set(key, p);
      return p;
    } catch (e) {
      broken.add(type);
      console.error('[creatures] failed to build rig "' + type + '"', e);
      return null;
    }
  }

  /**
   * Coarse sculpt of a prototype (built on first need): {geometry, materials, def} usable with the prototype's own
   * skeleton, or null when the rig does not get cheaper or its bones or slots would not line up.
   */
  function coarseOf(p) {
    if (p.coarse !== undefined) return p.coarse;
    p.coarse = null;
    try {
      const rb = new RigBuilder(detail * COARSE_K);
      p.mod.build(rb, p.def);
      const c = rb.finish();
      if (!sameRig(c, p) || c.tris > p.tris * 0.85) { c.geometry.dispose(); return null; }
      c.geometry.boundingBox = p.geometry.boundingBox; c.geometry.boundingSphere = p.geometry.boundingSphere;
      p.coarse = { geometry: c.geometry, materials: p.materials, def: p.def, tris: c.tris, ref: p };
    } catch (e) { p.coarse = null; }
    return p.coarse;
  }

  /** A finished rig with the prototype's bones (names, parents, rest positions) and slots, or null. */
  function sameRig(c, p) {
    return c.slots.length === p.slots.length && c.slots.every((n, i) => n === p.slots[i]) && c.bones.length === p.bones.length &&
      c.bones.every((b, i) => { const r = p.bones[i]; return b.name === r.name && b.parent === r.parent && Math.abs(b.x - r.x) + Math.abs(b.y - r.y) + Math.abs(b.z - r.z) < 1e-4; });
  }
  /** The hero sculpt of a prototype when built (null when it cannot be or is not ready yet: then it is queued). */
  function heroOf(p) {
    if (p.hero !== undefined) return p.hero;
    if (!p.heroWanted) {
      p.heroWanted = true; heroQ.push(p);
      if (!heroCb && typeof globalThis.requestIdleCallback === 'function') { heroCb = 1; globalThis.requestIdleCallback(() => { heroCb = 0; buildHeroes(1); }, { timeout: 1500 }); }
    }
    return null;
  }
  // One build attempt per call (a titan takes ~0.1 s): over its cap the next attempt is queued at a smaller detail.
  function buildHeroes(max) {
    for (let n = 0; n < max && heroQ.length; n++) {
      const p = heroQ.shift();
      if (p.hero !== undefined || protos.get(p.type + '|' + detail) !== p) continue;   // (stale: the tier changed since)
      const cap = HERO_MAX[p.type] ? HERO_MAX[p.type][TIER_I[tier] || 0] : p.tris * 2;
      // triangles grow about as detail²: start where the cap allows, then correct from what the build really cost
      const kMax = detail * (HERO_K[tier] || 1.6);
      let k = p.heroK || Math.min(kMax, detail * Math.sqrt(cap / p.tris) * 0.97);
      p.heroTries = (p.heroTries || 0) + 1;
      let c = null;
      try {
        const rb = new RigBuilder(k);
        p.mod.build(rb, p.def);
        c = rb.finish();
      } catch (e) { c = null; }
      if (c && sameRig(c, p) && c.tris <= p.tris * 1.05 && k < kMax * 0.99 && p.heroTries < 4) {
        // (fixed-size parts make the cost grow slower than detail²: try again higher, under the cap)
        const k2 = Math.min(kMax, k * Math.sqrt(cap / c.tris) * 0.97);
        c.geometry.dispose();
        if (k2 > k * 1.02) { p.heroK = k2; heroQ.push(p); continue; }
        p.hero = null; continue;
      }
      if (!c || !sameRig(c, p) || c.tris <= p.tris * 1.05) { if (c) c.geometry.dispose(); p.hero = null; continue; }
      if (c.tris > cap) {
        c.geometry.dispose();
        if (p.heroTries >= 4) { p.hero = null; continue; }
        p.heroK = k * Math.sqrt(cap / c.tris) * 0.96; heroQ.push(p);
        continue;
      }
      c.geometry.boundingBox = p.geometry.boundingBox; c.geometry.boundingSphere = p.geometry.boundingSphere;
      p.hero = { geometry: c.geometry, materials: p.materials, def: p.def, tris: c.tris, detail: k, ref: p };
    }
    if (heroQ.length && typeof globalThis.requestIdleCallback === 'function' && !heroCb) { heroCb = 1; globalThis.requestIdleCallback(() => { heroCb = 0; buildHeroes(1); }, { timeout: 1500 }); }
  }

  /**
   * Far version of a prototype: the same skinned vertex buffers with every lit surface in one draw. `tiny` (a few
   * dozen pixels on screen) also folds small glows such as eyes into that draw; large glows (magma, furnace) stay.
   */
  function farOf(p, tiny) {
    const slot = tiny ? 'tiny' : 'far';
    if (p[slot] !== undefined) return p[slot];
    p[slot] = null;
    try {
      const g = p.geometry, mats = p.materials, idx = g.index && g.index.array;
      if (!idx) return null;
      // a coarse sculpt folds by the full rig's proportions, so its far look keeps the same draws (a titan's magma)
      const refN = new Map();
      if (p.ref) for (const gr of p.ref.geometry.groups) refN.set(gr.materialIndex, (refN.get(gr.materialIndex) || 0) + gr.count);
      const N = (gr) => (p.ref ? refN.get(gr.materialIndex) || 0 : gr.count);
      // Every lit surface folds into one plain vertex-coloured standard material (metal or not, by which covers more),
      // every unlit glow into one, and each see-through kind (ghost, mist, flame) into one per blending and side.
      // When tiny, small parts also fold into the main body: a few pixels of eye or flame do not earn a draw call.
      const std = [], glow = [], see = new Map();
      let metalN = 0, dullN = 0, boost = 0;
      for (const gr of g.groups) {
        const m = mats[gr.materialIndex], kind = m && m.userData.creatureKind;
        if (kind === 'std') { std.push(gr); if (m.metalness > 0.5) metalN += N(gr); else dullN += N(gr); }
        else if (kind === 'glow' || kind === 'lava') { glow.push(gr); boost = Math.max(boost, kind === 'lava' ? m.userData.lavaU.value : m.color.r); }   // (far away lava folds back to a plain glow)
        else {
          const key = (kind || '?') + '|' + (m ? m.blending : 0) + '|' + (m ? m.side : 0);
          if (!see.has(key)) see.set(key, { kind, list: [], mats: new Map(), n: 0 });
          const b = see.get(key);
          b.list.push(gr); b.n += N(gr); b.mats.set(m, (b.mats.get(m) || 0) + N(gr));
        }
      }
      let glowN = 0; for (const gr of glow) glowN += N(gr);
      const stdN = metalN + dullN;
      // the dominant body: the lit surfaces, or for a creature made of ghostly stuff its largest see-through part
      let main = null;
      if (tiny && !stdN) for (const b of see.values()) if (b.kind === 'ghost' && (!main || b.n > main.n)) main = b;
      const mainN = stdN || (main ? main.n : 0);
      if (tiny && mainN) {
        const into = stdN ? std : main.list;
        if (glowN < 0.12 * mainN) { into.push(...glow); glow.length = 0; }
        // a flame that is a real share of the figure (the phoenix's) keeps its additive glow; wisps of mist do not
        for (const [key, b] of see) if (b !== main && b.n < (b.kind === 'flame' ? 0.05 : 0.35) * mainN) { into.push(...b.list); if (main) main.n += b.n; see.delete(key); }
      }
      const draws = (std.length ? 1 : 0) + (glow.length ? 1 : 0) + see.size;
      if (g.groups.length - draws < 1) return null;
      const ng = new THREE.BufferGeometry();
      for (const name in g.attributes) ng.setAttribute(name, g.attributes[name]);
      const out = new idx.constructor(idx.length), fm = [];
      let o = 0;
      const put = (list, material) => {
        if (!list.length) return;
        const start = o;
        for (const gr of list) { out.set(idx.subarray(gr.start, gr.start + gr.count), o); o += gr.count; }
        ng.addGroup(start, o - start, fm.length); fm.push(material);
      };
      const tag = (m, kind) => { m.name = 'creature-far:' + p.def.id; m.userData.creatureKind = kind; m.userData.baseOpacity = m.opacity; m.userData.farOwn = true; setup(engine, m); return m; };
      if (std.length) {
        const metallic = metalN > dullN;
        put(std, tag(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: metallic ? 0.42 : 0.78, metalness: metallic ? 0.8 : 0.05 }), 'std'));
      }
      if (glow.length) { const m = new THREE.MeshBasicMaterial({ vertexColors: true }); m.color.setScalar(boost || 1.6); put(glow, tag(m, 'glow')); }
      for (const b of see.values()) {
        if (b.mats.size === 1 && b.list.length === b.mats.size) { put(b.list, b.mats.keys().next().value); continue; }
        // one material standing for several of a kind: the largest one's look, its opacity weighted by area
        let big = null, bigN = -1, op = 0, tot = 0;
        for (const [m, n] of b.mats) { if (n > bigN) { big = m; bigN = n; } op += m.opacity * n; tot += n; }
        const m = big.clone();
        if (Object.prototype.hasOwnProperty.call(big, 'onBeforeCompile')) {
          m.onBeforeCompile = big.onBeforeCompile;
          if (Object.prototype.hasOwnProperty.call(big, 'customProgramCacheKey')) m.customProgramCacheKey = big.customProgramCacheKey;
        }
        m.opacity = tot ? op / tot : big.opacity;
        put(b.list, tag(m, b.kind));
      }
      ng.setIndex(new THREE.BufferAttribute(out, 1));
      ng.boundingBox = g.boundingBox; ng.boundingSphere = g.boundingSphere;
      p[slot] = { geometry: ng, materials: fm };
    } catch (e) { p[slot] = null; }
    return p[slot];
  }
  /**
   * Switch an instance between its full and its far (or tiny) look. While it wears private material clones (a hurt
   * flash, a death fade) its look is held, since the clones match the draw groups it had when they were made.
   */
  function setLod(inst, near, tiny = false, coarse = false, hero = false) {
    const p = inst.proto, H = near && hero ? heroOf(p) : null;
    if (inst.near === near && near) {
      // near ↔ hero: the same draw groups and materials, so it may swap even while the instance wears private clones
      const want = H || p;
      if (inst.set !== want) { inst.set = want; inst.mesh.geometry = want.geometry; }
      return;
    }
    if (inst.near === near && inst.tiny === tiny && inst.coarse === coarse) return;
    if (inst.own) return;
    const src = (!near && coarse && coarseOf(p)) || p;
    const far = near ? null : farOf(src, tiny) || farOf(src, false) || (src !== p ? src : null);
    inst.near = near; inst.tiny = tiny; inst.coarse = coarse;
    inst.set = far || H || p;                  // {geometry, materials}: the prototype itself is the full set
    inst.mesh.geometry = inst.set.geometry; inst.mesh.material = inst.set.materials;
    inst.mesh.castShadow = near && !p.info.noShadow;
  }

  function createInstance(c) {
    const proto = getProto(c.type);
    if (!proto) return null;
    const rig = instantiate(proto, proto.materials);
    const mesh = rig.mesh;
    mesh.name = 'creature:' + c.type;
    mesh.userData.kind = 'creature'; mesh.userData.id = c.id;
    mesh.castShadow = !proto.info.noShadow; mesh.receiveShadow = !proto.info.noShadow;
    mesh.rotation.order = 'YXZ';
    group.add(mesh);
    const w = {};
    for (const a of ANIMS) w[a] = 0;
    const st = game.state;
    const age = st && Number.isFinite(c.bornT) ? st.time.t - c.bornT : 99;
    const inst = {
      id: c.id, c, def: proto.def, mod: proto.mod, proto, info: proto.info, rig, mesh, own: null, baseEm: null,
      x: 0, y: 0, z: 0, heading: 0, inited: false, speed: 0, cyc: (c.id * 0.37) % 1, turn: 0, climb: 0, roll: 0, pitch: 0, alt: 0,
      lookYaw: 0, lookPitch: 0, w, anim: '', prev: 'idle', animT: 0, t: (c.id * 1.618) % 20, seed: ((c.id * 0.754877666) % 1 + 1) % 1,
      lastHp: fin(c.hp, 1), flash: 0, flashHeal: false, dieT: 0, fade: 0, appear: age < 1.5 ? 0 : 1, orphan: false, banishT: 0, seen: 0, tinted: false,
      near: true, tiny: false, coarse: false, set: null, px: 1e9, poseEvery: 1, poseAcc: 0, posed: false,
      A: { dt: 0, t: 0, w, anim: 'idle', prev: 'idle', at: 0, cyc: 0, speed: 0, lookYaw: 0, lookPitch: 0, turn: 0, climb: 0, hp: 1, die: 0, dieT: 0, seed: 0, born: 99, alt: 0,
        airborne: 0, scale: 1, rootY: 0, rootPitch: 0, rootRoll: 0, glow: 1, c: null },
    };
    inst.A.seed = inst.seed;
    return inst;
  }

  function ensureOwn(inst) {
    if (inst.own) return inst.own;
    inst.own = cloneMaterials(engine, (inst.set || inst.proto).materials);
    inst.baseEm = inst.own.map((m) => (m.emissive ? { c: m.emissive.clone(), i: m.emissiveIntensity, col: m.color.clone(), lava: m.userData.lavaU ? m.userData.lavaU.value : 0 } : { c: null, i: 0, col: m.color.clone(), lava: 0 }));
    inst.mesh.material = inst.own;
    return inst.own;
  }
  function releaseOwn(inst) {
    if (!inst.own) return;
    inst.mesh.material = (inst.set || inst.proto).materials;
    disposeMaterials(inst.own);
    inst.own = null; inst.baseEm = null; inst.tinted = false;
  }
  function destroy(inst) {
    group.remove(inst.mesh);
    if (inst.own) disposeMaterials(inst.own);
    inst.own = null;
    inst.rig.skeleton.dispose();
  }
  function clearAll() {
    for (const inst of insts.values()) destroy(inst);
    for (const inst of orphans) destroy(inst);
    insts.clear(); orphans.length = 0;
    sparks.clear();
  }
  function disposeProtos() {
    for (const p of protos.values()) {
      p.geometry.dispose(); disposeMaterials(p.materials);
      for (const f of [p.far, p.tiny]) if (f) { f.geometry.dispose(); for (const m of f.materials) if (m.userData.farOwn) m.dispose(); }
      if (p.hero) p.hero.geometry.dispose();
      const c = p.coarse;
      if (c) { c.geometry.dispose(); for (const f of [c.far, c.tiny]) if (f) { f.geometry.dispose(); for (const m of f.materials) if (m.userData.farOwn) m.dispose(); } }
    }
    protos.clear(); heroQ.length = 0;
  }

  game.events.on('state:replaced', () => { clearAll(); lastState = null; });

  // ── per-instance update ────────────────────────────────────────────────────────────────────────
  const targetPos = { x: 0, y: 0, z: 0, ok: false };
  function resolveTarget(tg, world) {
    targetPos.ok = false;
    if (!tg) return targetPos;
    let e = null;
    if (tg.kind && tg.kind !== 'point' && tg.id !== undefined && tg.id !== null) {
      const api = game.sim && game.sim.api;
      try { e = api && api.getById ? api.getById(tg.kind, tg.id) : null; } catch (err) { e = null; }
    }
    const x = e && Number.isFinite(e.x) ? e.x : tg.x, z = e && Number.isFinite(e.z) ? e.z : tg.z;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return targetPos;
    targetPos.x = x; targetPos.z = z;
    targetPos.y = e && Number.isFinite(e.y) && tg.kind === 'creature' ? e.y : Math.max(heightAt(world, x, z), world.seaLevel);
    targetPos.ok = true;
    return targetPos;
  }

  const fxCtx = {
    sparks, inst: null,
    /** World position of a point given in a bone's local frame. */
    world(bone, out, ox = 0, oy = 0, oz = 0) { return out.set(ox, oy, oz).applyMatrix4(bone.matrixWorld).applyMatrix4(fxCtx.inst.mesh.matrixWorld); },
    /** World direction of a bone-local direction (unit length). */
    dir(bone, out, dx = 0, dy = 0, dz = 1) { return out.set(dx, dy, dz).transformDirection(bone.matrixWorld).transformDirection(fxCtx.inst.mesh.matrixWorld); },
  };

  function updateInst(inst, rdt, simDt, st) {
    const c = inst.c, def = inst.def, info = inst.info, world = st.world, A = inst.A;
    const s = clamp(fin(c.scale, 1), 0.05, 40);
    // the worn body (the god's) lives in real time like the god's animal form: stepForm moves it every frame in real
    // seconds whatever the game speed, so its animation clock is real time too (was up to 3× at 4×–16× speed)
    const adt = inst.orphan ? Math.min(rdt, 0.1) : (c.possessed ? rdt : (simDt > 0 ? Math.min(rdt * 3, Math.max(simDt, rdt)) : 0));
    const loco = def.loco;

    // ── position / heading interpolation ──
    const tx = fin(c.x, inst.x), tz = fin(c.z, inst.z);
    let moved = 0;
    if (!inst.inited) { inst.x = tx; inst.z = tz; inst.heading = fin(c.heading, 0); } else {
      const dx = tx - inst.x, dz = tz - inst.z, d = Math.hypot(dx, dz);
      if (c.possessed) { inst.x = tx; inst.z = tz; moved = d; }   // moved every frame by stepForm: drawn where it is (the follow camera looks at that very spot)
      else if (d > Math.max(40, def.speed * 4) * Math.max(1, game.speed || 1)) { inst.x = tx; inst.z = tz; } else {
        const k = 1 - Math.exp(-rdt * 14);
        inst.x += dx * k; inst.z += dz * k; moved = d * k;
      }
      const dh = wrap(fin(c.heading, inst.heading) - inst.heading), step = dh * (1 - Math.exp(-rdt * (info.turnRate || 8)));
      inst.heading = wrap(inst.heading + step);
      inst.turn += (step / Math.max(rdt, 1e-3) - inst.turn) * (1 - Math.exp(-rdt * 5));
    }
    const ground = heightAt(world, inst.x, inst.z), sea = world.seaLevel, floor = Math.max(ground, sea);
    let y;
    if (loco === 'swim') y = sea;
    else if (loco === 'fly') {
      const ty = Math.max(fin(c.y, floor + def.height * 2), floor);
      if (!inst.inited) { y = ty; inst.yOff = 0; inst.lastDy = 0; } else if (c.possessed) {
        // (moved every frame by stepForm and drawn where it is — but a touchdown sets the body from its skimming height
        // onto the ground in one step, ~0.9 m: that step is eased out over ~0.2 s, never a lag behind a climb or dive)
        // (only on smooth frames, as in beings/forms.js; a step is a move off the height's steady rate by > DROP_MIN)
        const dyT = ty - (inst.ty === undefined ? ty : inst.ty);
        const rY = Math.max(rdt > 0 ? rdt : 0, game && Number.isFinite(game.realDt) ? game.realDt : 0);   // (the real frame)
        if (!(rY > 0) || rY >= DROP_STILL) { inst.yOff = 0; inst.lastDy = 0; } else {
          if (Math.abs(dyT) > DROP_MIN && Math.abs(dyT - (inst.lastDy || 0) * rY) > DROP_MIN) inst.yOff = (inst.yOff || 0) - dyT; else inst.lastDy = dyT / rY;
          inst.yOff = (inst.yOff || 0) * Math.exp(-rY * DROP_K);
          if (Math.abs(inst.yOff) < 1e-3) inst.yOff = 0;
        }
        y = Math.max(ty + inst.yOff, floor);
      } else { y = inst.y + (ty - inst.y) * (1 - Math.exp(-rdt * 10)); if (y < floor) y = floor; }
      inst.ty = ty;
    } else y = Math.max(ground, sea - def.height * s * (info.wade === undefined ? 0.55 : info.wade));
    const dy = inst.inited ? y - inst.y : 0;
    inst.y = y; inst.alt = y - floor;
    inst.climb += (dy / Math.max(rdt, 1e-3) - inst.climb) * (1 - Math.exp(-rdt * 4));
    inst.inited = true;

    // ── animation state ──
    let anim = c.anim;
    if (!c.alive || inst.orphan === 'die') anim = 'die';
    if (!(anim in inst.w)) anim = loco === 'fly' && inst.alt > 1 ? 'fly' : loco === 'swim' ? 'swim' : 'idle';
    if (anim !== inst.anim) { inst.prev = inst.anim || anim; if (!inst.anim) inst.w[anim] = 1; inst.anim = anim; inst.animT = 0; }
    inst.animT += adt; inst.t += adt;
    if (adt > 0) {
      const k = 1 - Math.exp(-adt * (anim === 'die' ? info.blend * 1.5 : info.blend));
      let sum = 0;
      for (let i = 0; i < ANIMS.length; i++) { const a = ANIMS[i]; inst.w[a] += ((a === anim ? 1 : 0) - inst.w[a]) * k; sum += inst.w[a]; }
      if (sum > 1e-4) for (let i = 0; i < ANIMS.length; i++) inst.w[ANIMS[i]] /= sum;
    }
    // locomotion cycle: distance driven, with a nominal pace when the sim reports a moving anim but no displacement
    const movedM = moved / s;
    const speedNow = movedM / Math.max(rdt, 1e-3);
    inst.speed += (speedNow - inst.speed) * (1 - Math.exp(-rdt * 6));
    const stride = info.stride[0] + (info.stride[1] - info.stride[0]) * clamp(inst.w.run + inst.w.fly, 0, 1);
    let effSpeed = inst.speed;
    const isLoco = anim === 'walk' || anim === 'run' || anim === 'fly' || anim === 'swim';
    if (isLoco && inst.speed < def.speed * 0.08 && adt > 0) {
      effSpeed = c.speed > 0.05 ? c.speed : def.speed * (anim === 'walk' ? 0.38 : anim === 'swim' ? 0.5 : anim === 'fly' ? 0.8 : 1);
      inst.cyc += (effSpeed * adt) / stride;
    } else if (adt > 0) inst.cyc += movedM / stride;
    if (inst.cyc > 1e4) inst.cyc -= 1e4;

    // death / dissolve
    const dying = anim === 'die';
    if (dying) inst.dieT += adt; else if (inst.dieT > 0) { inst.dieT = 0; inst.fade = 0; inst.mesh.visible = true; if (inst.own) restoreAlpha(inst); }
    let fade = dying ? clamp((inst.dieT - info.dieTime - info.linger) / info.fadeTime, 0, 1) : 0;
    if (inst.orphan === 'fade') { inst.banishT += rdt; fade = Math.max(fade, inst.banishT / 0.9); }
    inst.fade = clamp(fade, 0, 1);
    if (inst.appear < 1) inst.appear = Math.min(1, inst.appear + rdt / 0.7);

    // target tracking (head / eyes follow what the creature is after)
    let ly = 0, lp = 0;
    if (!dying && c.target) {
      const tp = resolveTarget(c.target, world);
      if (tp.ok) {
        const dx = tp.x - inst.x, dz = tp.z - inst.z, d = Math.hypot(dx, dz);
        if (d > 0.5) {
          ly = clamp(wrap(Math.atan2(dx, dz) - inst.heading), -1.3, 1.3);
          lp = clamp(Math.atan2(tp.y + 1 - (inst.y + info.headH * s), d), -0.9, 0.7);
        }
      }
    }
    const lk = 1 - Math.exp(-Math.max(adt, 0) * 4);
    inst.lookYaw += (ly - inst.lookYaw) * lk; inst.lookPitch += (lp - inst.lookPitch) * lk;

    // hp feedback
    const hp = fin(c.hp, inst.lastHp), maxHp = Math.max(1, fin(c.maxHp, def.hp));
    if (hp < inst.lastHp - maxHp * 0.002) { inst.flash = 1; inst.flashHeal = false; } else if (hp > inst.lastHp + maxHp * 0.02) { inst.flash = Math.max(inst.flash, 0.7); inst.flashHeal = true; }
    inst.lastHp = hp;
    if (inst.flash > 0) inst.flash = Math.max(0, inst.flash - rdt / 0.35);

    // ── pose ──
    A.dt = adt; A.t = inst.t; A.anim = anim; A.prev = inst.prev; A.at = inst.animT; A.cyc = inst.cyc; A.speed = effSpeed;
    A.lookYaw = inst.lookYaw; A.lookPitch = inst.lookPitch; A.turn = inst.turn; A.climb = inst.climb / s; A.hp = clamp(hp / maxHp, 0, 1);
    A.dieT = inst.dieT; A.die = clamp(inst.dieT / info.dieTime, 0, 1); A.alt = inst.alt / s; A.airborne = clamp(inst.alt / (def.height * s * 0.6), 0, 1);
    A.born = Number.isFinite(c.bornT) ? st.time.t - c.bornT : 99; A.scale = s; A.rootY = 0; A.rootPitch = 0; A.rootRoll = 0; A.glow = 1; A.c = c;
    // small or off-screen creatures are re-posed every 2nd–6th frame (with the time they missed); the root still moves every frame
    inst.poseAcc += adt;
    const pose = !inst.posed || inst.poseEvery <= 1 || (frame + inst.id) % inst.poseEvery === 0 || dying || inst.flash > 0;
    if (pose) {
      A.dt = inst.poseAcc; inst.poseAcc = 0; inst.posed = true;
      resetPose(inst.rig.bones);
      if (!broken.has(c.type)) {
        try { inst.mod.animate(inst.rig, A, def, info); } catch (e) { broken.add(c.type); resetPose(inst.rig.bones); console.error('[creatures] animate failed for "' + c.type + '"', e); }
      }
      inst.rig.updatePose();
    }

    // root transform: bank into turns, pitch with climb (fliers) or slope (long-bodied walkers)
    let roll = 0, pitch = 0;
    if (loco === 'fly' && inst.alt > 0.5) {
      roll = clamp(-inst.turn * 0.5, -0.75, 0.75) * A.airborne;
      pitch = clamp(-inst.climb / Math.max(4, effSpeed * s) * 0.8, -0.6, 0.6) * A.airborne;
    } else {
      roll = clamp(-inst.turn * 0.07, -0.12, 0.12) * clamp(effSpeed / Math.max(1, def.speed * 0.5), 0, 1);
      if (info.slope && loco !== 'swim') {
        const L = info.slope * s, sh = Math.sin(inst.heading), ch = Math.cos(inst.heading);
        const hf = Math.max(heightAt(world, inst.x + sh * L, inst.z + ch * L), sea - def.height * s), hb = Math.max(heightAt(world, inst.x - sh * L, inst.z - ch * L), sea - def.height * s);
        pitch = clamp(Math.atan2(hb - hf, 2 * L), -0.45, 0.45);
      }
    }
    const rk = 1 - Math.exp(-rdt * 5);
    inst.roll += (roll - inst.roll) * rk; inst.pitch += (pitch - inst.pitch) * rk;
    const ap = inst.appear, grow = ap >= 1 ? 1 : 1 - Math.pow(1 - ap, 3) * 0.85;
    const mesh = inst.mesh;
    mesh.position.set(inst.x, inst.y + fin(A.rootY, 0) * s, inst.z);
    mesh.rotation.set(inst.pitch + fin(A.rootPitch, 0), inst.heading, inst.roll + fin(A.rootRoll, 0));
    mesh.scale.setScalar(s * grow);
    mesh.visible = inst.fade < 1;
    mesh.updateMatrix(); mesh.matrixWorld.multiplyMatrices(group.matrixWorld, mesh.matrix);   // for anchors and sparks this frame

    // ── per-instance material effects (private clones only while needed) ──
    const needTint = inst.flash > 0.01 || c.possessed || inst.fade > 0 || A.glow < 0.999;
    if (needTint) {
      const own = ensureOwn(inst), be = inst.baseEm;
      _col.setRGB(0, 0, 0);
      if (inst.flash > 0.01) _col.copy(inst.flashHeal ? FLASH_HEAL : FLASH_HURT).multiplyScalar(inst.flash * 0.9);
      if (c.possessed) { godAura(st, _aura); const k = 0.28 + 0.14 * Math.sin(inst.t * 3); _col.r += _aura.r * k; _col.g += _aura.g * k; _col.b += _aura.b * k; }   // (THREE.Color has no addScaledVector)
      const glowK = clamp(fin(A.glow, 1), 0, 1);
      for (let i = 0; i < own.length; i++) {
        const m = own[i], kind = m.userData.creatureKind, b = be[i];
        if (kind === 'std' || kind === 'ghost') {
          if (b.c) {
            const bi = b.i * (kind === 'std' ? glowK : 1);
            m.emissive.copy(b.c).multiplyScalar(bi).add(_col); m.emissiveIntensity = 1;
          }
        } else if (kind === 'lava') m.userData.lavaU.value = b.lava * (1 + inst.flash * 0.8) * glowK;
        else m.color.copy(b.col).multiplyScalar((1 + inst.flash * 0.8) * glowK);
        if (inst.fade > 0) {
          if (kind === 'std' || kind === 'glow' || kind === 'lava') { if (!m.alphaHash) { m.alphaHash = true; m.needsUpdate = true; } m.opacity = 1 - inst.fade; } else m.opacity = m.userData.baseOpacity * (1 - inst.fade);
        }
      }
      inst.tinted = true;
    } else if (inst.tinted) { releaseOwn(inst); }

    // ── ground marks ──
    if (!dying && inst.fade <= 0 && !inst.orphan && (inst.px > 9 || c.possessed)) {   // (a ring a few pixels wide reads as noise)
      const r = info.ringR * s * grow;
      if (c.possessed) { godAura(st, _aura); marks.ring(inst.x, inst.z, r * 1.08, _aura.r, _aura.g, _aura.b, 0.75 + 0.2 * Math.sin(inst.t * 3), false, true, inst.t * 0.3); } else if (c.stance === 'guard' || c.stance === 'follow') marks.ring(inst.x, inst.z, r, GOLD.r, GOLD.g, GOLD.b, c.stance === 'guard' ? 0.5 : 0.32, false, false, 0);
      else if (c.stance === 'ravage') marks.ring(inst.x, inst.z, r, RED.r, RED.g, RED.b, 0.62, true, false, inst.t * 0.25);
    }
    if (loco === 'fly' && inst.alt > 0.6 && inst.fade < 1) {
      const env = engine.env, sd = env && env.sunDir, night = env ? fin(env.night, 0) : 0;
      let ox = 0, oz = 0;
      if (sd && sd.y > 0.08) { const k = Math.min(inst.alt / sd.y, inst.alt * 4); ox = -sd.x * k; oz = -sd.z * k; }
      marks.blob(inst.x + ox, inst.z + oz, info.shadowR * s * (1 + inst.alt * 0.004), 0.42 * (1 - night * 0.7) * (1 - inst.fade) / (1 + inst.alt / (60 + def.height * 12)));
    } else if (!inst.near && loco !== 'swim' && inst.fade < 1 && inst.px > 3) {
      // in far detail there is no shadow pass: a soft contact shadow keeps it standing on the ground
      const night = engine.env ? fin(engine.env.night, 0) : 0;
      marks.blob(inst.x, inst.z, info.shadowR * s * 0.8, 0.38 * (1 - night * 0.7) * (1 - inst.fade));
    }

    // ── spark effects ──
    if (pose && inst.mod.fx && A.dt > 0 && inst.fade < 1 && !broken.has(c.type) && inst.px > 6) {
      fxCtx.inst = inst;
      try { inst.mod.fx(inst.rig, A, fxCtx, def, info); } catch (e) { broken.add(c.type); console.error('[creatures] fx failed for "' + c.type + '"', e); }
    }
  }

  // ── level of detail: on-screen size from the camera, then the largest few stay in full detail ──
  const _frustum = new THREE.Frustum(), _pm = new THREE.Matrix4(), ranked = [];
  function chooseLod() {
    const cam = engine.camera;
    ranked.length = 0;
    if (!cam || !cam.isPerspectiveCamera) { for (const inst of insts.values()) { inst.px = 1e9; inst.poseEvery = 1; setLod(inst, true); } return; }
    const qn = (engine.quality && (engine.quality.name || engine.quality)) || 'medium';
    const nearMax = NEAR_MAX[qn] || 8;
    const H = (engine.renderer && engine.renderer.domElement && engine.renderer.domElement.clientHeight) || 720;
    const f = H / (2 * Math.tan((cam.fov * Math.PI) / 360));
    cam.updateMatrixWorld();
    _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_pm);
    const cp = cam.position;
    for (const inst of insts.values()) {
      const c = inst.c, s = clamp(fin(c.scale, 1), 0.05, 40), h = inst.def.height * s;
      const x = inst.inited ? inst.x : fin(c.x, 0), z = inst.inited ? inst.z : fin(c.z, 0), y = inst.inited ? inst.y : cp.y;
      const d = Math.max(1, Math.hypot(x - cp.x, y + h * 0.5 - cp.y, z - cp.z));
      _sphere.center.set(x, y + h * 0.5, z); _sphere.radius = h * 1.2 + 4;
      const seen = _frustum.intersectsSphere(_sphere);
      inst.px = seen ? (h / d) * f : 0;
      // pose rate: every frame when large or possessed; rarer as it shrinks; seldom when off screen
      inst.poseEvery = c.possessed || inst.px > 160 ? 1 : inst.px > 70 ? 2 : inst.px > 30 ? 3 : seen ? 4 : 8;
      ranked.push(inst);
    }
    ranked.sort((a, b) => b.px - a.px);
    for (let i = 0; i < ranked.length; i++) {
      const inst = ranked[i];
      // the possessed creature is always in full detail: the follow camera sits on it
      if (inst.c.possessed && !inst.near && inst.own) releaseOwn(inst);
      const near = !!inst.c.possessed || (i < nearMax && inst.px >= NEAR_PX);
      const hero = near && (!!inst.c.possessed || !!inst.def.titan || (i === 0 && inst.px > HERO_PX));
      setLod(inst, near, inst.px < TINY_PX, qn === 'low' || inst.px < COARSE_PX, hero);
    }
  }

  function restoreAlpha(inst) {
    for (const m of inst.own) { if (m.alphaHash) { m.alphaHash = false; m.needsUpdate = true; } m.opacity = m.userData.baseOpacity; }
  }
  function godAura(st, out) {
    const g = st.god && GOD_BY_ID[st.god.id];
    return out.set((g && g.palette && g.palette.aura) || '#ffe9a8');
  }

  function findInst(id) {
    const i = insts.get(id);
    return i || null;
  }

  return {
    group,
    update(rdt, simDt) {
      const st = game.state;
      if (!st || !st.world) return;
      if (st !== lastState) { clearAll(); lastState = st; }
      const d = currentDetail();
      if (d !== detail) { clearAll(); disposeProtos(); detail = d; }
      rdt = clamp(fin(rdt, 0.016), 0.0005, 0.25); simDt = Math.max(0, fin(simDt, 0));
      frame++;
      lavaTime.value = (lavaTime.value + rdt) % 3600;   // the one clock of every creature's flowing lava
      creatureNight.value = engine.env ? clamp(fin(engine.env.night, 0), 0, 1) : 0;   // (organic rims fade out at night)
      const list = st.creatures || [];
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c || c.id === undefined) continue;
        let inst = insts.get(c.id);
        if (!inst) { inst = createInstance(c); if (!inst) continue; insts.set(c.id, inst); }
        if (inst.c !== c) inst.c = c;
        inst.seen = frame;
      }
      for (const inst of insts.values()) {
        if (inst.seen === frame) continue;
        insts.delete(inst.id);
        // gone from the state: let a dying creature finish its collapse, fade anything else out quickly
        inst.orphan = inst.dieT > 0 || !inst.c.alive ? 'die' : 'fade';
        orphans.push(inst);
      }
      chooseLod();
      marks.begin(insts.size + 1, insts.size + 1);
      for (const inst of insts.values()) updateInst(inst, rdt, simDt, st);
      for (let i = orphans.length - 1; i >= 0; i--) {
        const inst = orphans[i];
        updateInst(inst, rdt, simDt, st);
        if (inst.fade >= 1) { destroy(inst); orphans.splice(i, 1); }
      }
      marks.end();
      sparks.update(simDt > 0 ? rdt : 0);
      // hero sculpts are built in idle time; a host without idle callbacks builds one between frames
      if (heroQ.length && typeof globalThis.requestIdleCallback !== 'function') buildHeroes(1);
    },
    getObject(id) { const i = findInst(id); return i ? i.mesh : null; },
    getAnchor(id, out) {
      const i = findInst(id);
      if (!i) return null;
      const o = out || { x: 0, y: 0, z: 0 }, b = i.rig.b[i.info.anchor] || i.rig.bones[0], off = i.info.anchorOff;
      _v.set(off[0], off[1], off[2]).applyMatrix4(b.matrixWorld).applyMatrix4(i.mesh.matrixWorld);
      o.x = _v.x; o.y = _v.y; o.z = _v.z;
      return o;
    },
    getAnchorDir(id, out) {
      const i = findInst(id);
      if (!i) return null;
      const o = out || { x: 0, y: 0, z: 0 }, b = i.rig.b[i.info.anchor] || i.rig.bones[0];
      _v.set(0, 0, 1).transformDirection(b.matrixWorld).transformDirection(i.mesh.matrixWorld);
      o.x = _v.x; o.y = _v.y; o.z = _v.z;
      return o;
    },
    pick(origin, dir, maxDist = 1e5) {
      _ray.origin.set(origin.x, origin.y, origin.z); _ray.direction.set(dir.x, dir.y, dir.z).normalize();
      let best = null, bestD = maxDist;
      for (const inst of insts.values()) {
        if (!inst.mesh.visible) continue;
        const s = inst.mesh.scale.x;
        _sphere.center.copy(inst.proto.center).multiplyScalar(s).applyAxisAngle(_v2.set(0, 1, 0), inst.heading).add(inst.mesh.position);
        _sphere.radius = Math.max(1.2, inst.proto.radius * s * 0.75);
        const hit = _ray.intersectSphere(_sphere, _v);
        if (hit) { const d = hit.distanceTo(_ray.origin); if (d < bestD) { bestD = d; best = inst.id; } }
      }
      return best === null ? null : { id: best, dist: bestD };
    },
    count() { return insts.size; },
    dispose() { clearAll(); disposeProtos(); sparks.dispose(); marks.dispose(); if (group.parent) group.parent.remove(group); },
  };
}
