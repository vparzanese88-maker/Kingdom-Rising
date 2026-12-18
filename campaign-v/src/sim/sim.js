// The Simulation: owns the GameState and advances it. PURE JS — runs identically in the browser and in node tests.
//
// The sim is a thin shell around a list of SYSTEMS (see systems.js). Each system is an object:
//   { id, init?(sim), newGame?(sim, opts), step?(sim, dt), afterLoad?(sim), onSave?(sim) }
// onSave runs after serialize() has taken its snapshot: drop runtime caches there (never touch state).
// Systems attach cross-module functions to `sim.api` (e.g. sim.api.castPower) and debug helpers to `sim.debug`.
import { EventBus } from '../core/events.js';
import { RNG } from '../core/rng.js';
import { createState, STATE_VERSION } from './state.js';
import { generateWorld, WORLD } from './world.js';
import { TIME } from './data/ages.js';
import { SYSTEMS } from './systems.js';

const TREE_KINDS = ['oak', 'pine', 'olive', 'cypress', 'palm', 'crystal'];
export const MAX_STEP = 0.25; // largest dt (sim seconds) a single step() may take

export class Simulation {
  /** @param {EventBus} [events] shared bus; a private one is created if omitted (tests). */
  constructor(events) {
    this.events = events || new EventBus();
    /** @type {import('./state.js').GameState} */
    this.state = null;
    this.rng = new RNG(1);
    /** Cross-module function registry, filled in by systems during init(). */
    this.api = {};
    /** Debug / test helpers, filled in by systems during init(). */
    this.debug = {};
    this.systems = SYSTEMS;
    for (const s of this.systems) if (s.init) s.init(this);
  }

  /** Start a new civilization. opts: {seed, godId, peopleId, god?} (pass `god` to carry a god profile over). */
  newGame(opts) {
    this.state = createState(opts);
    this.rng = new RNG(this.state.seed ^ 0x51ed270b);
    for (const s of this.systems) if (s.newGame) s.newGame(this, opts);
    this.state.rngState = this.rng.s;
    this.events.emit('state:replaced', { state: this.state, reason: 'new' });
    return this.state;
  }

  /** Advance the world by dt simulated seconds (dt ≤ MAX_STEP; larger values are split). */
  step(dt) {
    if (!this.state) return;
    while (dt > 1e-6) {
      const h = Math.min(dt, MAX_STEP);
      this._advanceClock(h);
      for (const s of this.systems) if (s.step) s.step(this, h);
      dt -= h;
    }
    this.state.rngState = this.rng.s;
  }

  _advanceClock(h) {
    const T = this.state.time;
    T.t += h;
    T.dayPhase += h / TIME.DAY_SECONDS;
    if (T.dayPhase >= 1) {
      T.dayPhase -= 1; T.day++;
      const prevSeason = T.season, prevYear = T.year;
      T.year = 1 + Math.floor(T.day / TIME.DAYS_PER_YEAR);
      const natural = Math.floor((T.day % TIME.DAYS_PER_YEAR) / TIME.DAYS_PER_SEASON);
      T.season = T.seasonLock == null ? natural : T.seasonLock;
      this.events.emit('time:newDay', { day: T.day });
      if (T.season !== prevSeason) this.events.emit('time:newSeason', { season: T.season });
      if (T.year !== prevYear) this.events.emit('time:newYear', { year: T.year });
    }
  }

  // ── Player-facing verbs (implemented by systems through sim.api) ─────────────────────────────
  /**
   * Use a divine power. target: {x, z, y?, entity?: {kind:'person'|'building'|'creature'|'fauna', id}}.
   * opts: {dt?: seconds held this frame (channel powers), phase?: 'start'|'hold'|'end', shape?, stance?, ...}
   * Returns {ok:boolean, reason?:string}.
   */
  castPower(powerId, target, opts) { return this.api.castPower ? this.api.castPower(powerId, target || {}, opts || {}) : { ok: false, reason: 'unavailable' }; }
  /**
   * Whether the god may use this power. With no target: is it known? With a target ({x, z, entity?}): would it take hold
   * there? Returns {ok, reason?} — reason is a short human sentence ("Unlocks at level 6", "Cast it on the sea").
   * Nothing but knowledge and a sensible target ever limits a power: there are no cooldowns, charges or costs.
   */
  canCast(powerId, target) { return this.api.canCast ? this.api.canCast(powerId, target) : { ok: !!(this.state && this.state.god.unlocked[powerId]) }; }
  /** Descend into the world as an animal at (x,z). Returns {ok, form?, reason?}. */
  descend(formId, x, z) { return this.api.descend ? this.api.descend(formId, x, z) : { ok: false, reason: 'No body answers.' }; }
  /** Enter a creature. Returns {ok, form?, reason?}. */
  possess(creatureId) { return this.api.possess ? this.api.possess(creatureId) : { ok: false, reason: 'No body answers.' }; }
  /** Leave the animal/creature body and return to the heavens. Returns {ok, reason?}. */
  ascend() { return this.api.ascend ? this.api.ascend() : { ok: false, reason: 'You are not in the world.' }; }
  /** Drive the descended form in REAL time. input: {moveX,moveZ (−1..1, camera-relative already resolved to world), yaw, sprint, up, down, action} */
  stepForm(rdt, input) { if (this.api.stepForm) this.api.stepForm(rdt, input); }
  /** Answer a story beat. Returns true if the answer was taken. */
  choose(beatId, optionId) { return this.api.choose ? !!this.api.choose(beatId, optionId) : false; }
  /** Give an order to a god-owned creature. order: {x,z} | {stance} | {attack:{kind,id}}. Returns {ok, reason?}. */
  commandCreature(creatureId, order) {
    if (!this.api.commandCreature) return { ok: false, reason: 'No creature answers.' };
    const res = this.api.commandCreature(creatureId, order);
    return res && typeof res === 'object' ? res : { ok: res !== false };
  }
  /** The descended form's special act, now. Returns {ok, action?, reason?}. */
  formAction() { return this.api.formAction ? this.api.formAction() : { ok: false, reason: 'You are not in the world.' }; }
  /** Spend a skill point on an aspect. */
  buyAspect(aspectId) { return this.api.buyAspect ? this.api.buyAspect(aspectId) : { ok: false }; }

  // ── Persistence ───────────────────────────────────────────────────────────────────────────────
  /** → a JSON-serialisable snapshot of the whole run (including the god). */
  serialize() {
    const st = this.state;
    st.rngState = this.rng.s;
    const base = generateWorld(st.seed);
    const w = st.world;
    const world = {
      seed: w.seed, seaLevel: w.seaLevel, peak: w.peak, isles: w.isles, nodes: w.nodes,
      heightExact: packExact(w.height, base.height),
      fertilityExact: packExact(w.fertility, base.fertility),
      trees: packTrees(w.trees),
      // (the land's edit counters are part of the run: sculpt's 'noise' is seeded by heightVersion)
      heightVersion: w.heightVersion, treeVersion: w.treeVersion,
      extra: {},
    };
    for (const k of Object.keys(w)) if (!(k in world) && !['height', 'fertility', 'size', 'grid', 'cell', 'heightVersion', 'treeVersion'].includes(k)) world.extra[k] = w[k];
    const rest = {};
    for (const k of Object.keys(st)) if (k !== 'world') rest[k] = st[k];
    const snap = JSON.parse(JSON.stringify({ v: STATE_VERSION, world, rest }, (k, v) => (v === Infinity ? '__inf' : v === -Infinity ? '__ninf' : v)));
    // A save is a cache boundary: systems drop their runtime caches (spatial grids, cached read-models) so that this run
    // continues exactly as a copy loaded from the snapshot would (which starts with none).
    for (const s of this.systems) if (s.onSave) s.onSave(this);
    return snap;
  }

  /** Replace the current state with a snapshot produced by serialize(). */
  load(snap) {
    if (!snap || !snap.world || !snap.rest) throw new Error('Not a valid save');
    const data = JSON.parse(JSON.stringify(snap), (k, v) => (v === '__inf' ? Infinity : v === '__ninf' ? -Infinity : v));
    const world = generateWorld(data.world.seed);
    // exact float32 cells (current saves) or the older quantised deltas (1/50 m, 1/200)
    if (data.world.heightExact !== undefined) unpackExact(world.height, data.world.heightExact); else unpackDelta(world.height, data.world.heightDelta, 50);
    if (data.world.fertilityExact !== undefined) unpackExact(world.fertility, data.world.fertilityExact); else unpackDelta(world.fertility, data.world.fertilityDelta, 200);
    world.seaLevel = data.world.seaLevel || 0;
    world.peak = data.world.peak; world.isles = data.world.isles || []; world.nodes = data.world.nodes || [];
    world.trees = unpackTrees(data.world.trees);
    if (Number.isFinite(data.world.heightVersion)) world.heightVersion = data.world.heightVersion;
    if (Number.isFinite(data.world.treeVersion)) world.treeVersion = data.world.treeVersion;
    Object.assign(world, data.world.extra || {});
    this.state = { ...data.rest, world };
    this.rng = new RNG(1); this.rng.s = this.state.rngState >>> 0;
    for (const s of this.systems) if (s.afterLoad) s.afterLoad(this);
    this.events.emit('state:replaced', { state: this.state, reason: 'load' });
    return this.state;
  }
}

// ── compact encodings ───────────────────────────────────────────────────────────────────────────
function b64(bytes) {
  let s = '';
  const u8 = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'binary').toString('base64');
}
function unb64(str) {
  const s = typeof atob === 'function' ? atob(str) : Buffer.from(str, 'base64').toString('binary');
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}
/**
 * Sparse exact copy of the cells that differ from a regenerated base Float32Array: runs of [start(uint32), count(uint32),
 * float32 × count] (unchanged cells inside a run are stored too: short gaps are cheaper than a new run). A reloaded world is
 * bit-identical to the saved one, so a loaded run continues exactly as the uninterrupted one would.
 */
function packExact(cur, base) {
  const runs = [], n = cur.length;
  let i = 0, bytes = 4;
  while (i < n) {
    if (cur[i] === base[i]) { i++; continue; }
    let j = i, gap = 0, end = i;
    while (j < n && gap < 3) { if (cur[j] !== base[j]) { gap = 0; end = j; } else gap++; j++; }
    runs.push(i, end - i + 1); bytes += 8 + (end - i + 1) * 4;
    i = end + 1;
  }
  const buf = new ArrayBuffer(bytes), dv = new DataView(buf);
  dv.setUint32(0, runs.length / 2, true); let o = 4;
  for (let r = 0; r < runs.length; r += 2) {
    const start = runs[r], cnt = runs[r + 1];
    dv.setUint32(o, start, true); dv.setUint32(o + 4, cnt, true); o += 8;
    for (let k = 0; k < cnt; k++) { dv.setFloat32(o, cur[start + k], true); o += 4; }
  }
  return b64(new Uint8Array(buf));
}
function unpackExact(target, str) {
  if (!str) return;
  const u8 = unb64(str), dv = new DataView(u8.buffer);
  const n = dv.getUint32(0, true); let o = 4;
  for (let r = 0; r < n; r++) {
    const start = dv.getUint32(o, true), cnt = dv.getUint32(o + 4, true); o += 8;
    for (let k = 0; k < cnt && start + k < target.length; k++) { target[start + k] = dv.getFloat32(o, true); o += 4; }
  }
}
/** Older saves: sparse delta vs. a regenerated base array: runs of [start(uint32), count(uint32), int16 × count], quantised by `scale`. */
function packDelta(cur, base, scale) {
  const out = [];
  const n = cur.length;
  let i = 0;
  while (i < n) {
    if (Math.round((cur[i] - base[i]) * scale) === 0) { i++; continue; }
    let j = i, gap = 0, end = i;
    while (j < n && gap < 8) { if (Math.round((cur[j] - base[j]) * scale) !== 0) { gap = 0; end = j; } else gap++; j++; }
    out.push(i, end - i + 1);
    for (let k = i; k <= end; k++) out.push(Math.max(-32768, Math.min(32767, Math.round((cur[k] - base[k]) * scale))) & 0xffff);
    i = end + 1;
  }
  // layout: Uint32 stream; int16 values stored one per uint32 slot for simplicity → re-pack tightly
  const runs = [];
  for (let p = 0; p < out.length;) { const start = out[p++], cnt = out[p++]; runs.push({ start, vals: out.slice(p, p + cnt) }); p += cnt; }
  let bytes = 4; for (const r of runs) bytes += 8 + r.vals.length * 2;
  const buf = new ArrayBuffer(bytes), dv = new DataView(buf);
  dv.setUint32(0, runs.length, true); let o = 4;
  for (const r of runs) { dv.setUint32(o, r.start, true); dv.setUint32(o + 4, r.vals.length, true); o += 8; for (const v of r.vals) { dv.setUint16(o, v, true); o += 2; } }
  return b64(new Uint8Array(buf));
}
function unpackDelta(target, str, scale) {
  if (!str) return;
  const u8 = unb64(str), dv = new DataView(u8.buffer);
  const n = dv.getUint32(0, true); let o = 4;
  for (let r = 0; r < n; r++) {
    const start = dv.getUint32(o, true), cnt = dv.getUint32(o + 4, true); o += 8;
    for (let k = 0; k < cnt; k++) { target[start + k] += dv.getInt16(o, true) / scale; o += 2; }
  }
}
/**
 * Trees are packed at 11 bytes each (positions to 1/32767 of the half-map, about 5 cm; scale to 1/100). The packing is
 * lossy, so the live trees are snapped to exactly what a load will read back: the run that was saved and its reloaded
 * copy then stand among the same trees (an errand to a tree 2 cm away is a different errand) and continue identically.
 */
function packTrees(trees) {
  const buf = new ArrayBuffer(trees.length * 11), dv = new DataView(buf);
  let o = 0;
  for (const t of trees) {
    const qx = Math.max(-32768, Math.min(32767, Math.round((t.x / WORLD.HALF) * 32767)));
    const qz = Math.max(-32768, Math.min(32767, Math.round((t.z / WORLD.HALF) * 32767)));
    const kind = Math.max(0, TREE_KINDS.indexOf(t.kind)), qs = Math.max(0, Math.min(255, Math.round(t.scale * 100))), state = (t.state | 0) & 255;
    dv.setUint32(o, t.id, true);
    dv.setInt16(o + 4, qx, true);
    dv.setInt16(o + 6, qz, true);
    dv.setUint8(o + 8, kind);
    dv.setUint8(o + 9, qs);
    dv.setUint8(o + 10, state);
    o += 11;
    // the saved run keeps exactly what the snapshot holds
    t.x = (qx / 32767) * WORLD.HALF; t.z = (qz / 32767) * WORLD.HALF; t.kind = TREE_KINDS[kind]; t.scale = qs / 100; t.state = state;
  }
  return b64(new Uint8Array(buf));
}
function unpackTrees(str) {
  if (!str) return [];
  const u8 = unb64(str), dv = new DataView(u8.buffer), out = [];
  for (let o = 0; o + 11 <= u8.length; o += 11) {
    out.push({ id: dv.getUint32(o, true), x: (dv.getInt16(o + 4, true) / 32767) * WORLD.HALF, z: (dv.getInt16(o + 6, true) / 32767) * WORLD.HALF,
      kind: TREE_KINDS[dv.getUint8(o + 8)] || 'oak', scale: dv.getUint8(o + 9) / 100, state: dv.getUint8(o + 10) });
  }
  return out;
}
