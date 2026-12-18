// The Game: owns every subsystem and runs the frame loop. This file is the integration point —
// subsystem modules are created here through their factory functions (see docs/ARCHITECTURE.md §4).
//
// Frame loop, in short:
//   · one requestAnimationFrame loop; it stops while the tab is hidden and resumes without a time jump
//   · the simulation follows the wall clock at 1× … 16× through a small debt account: slow frames are caught up
//     in steps of at most MAX_STEP sim-seconds, inside a time budget, and debt beyond one frame's worth is
//     forgiven — so a slow machine slows the world down instead of spiralling
//   · every subsystem update is isolated: an exception is logged once per subsystem and the frame goes on
// Events emitted here: 'game:ready' {} · 'game:mode' {mode, reason?, camera?} · 'game:paused' {paused} ·
//   'game:speed' {speed} · 'game:visibility' {hidden} · 'game:error' {system, error, count} · 'save:written' {slot, meta}
//   · 'save:error' {slot, message} (also emitted by the save store)
import { EventBus } from './core/events.js';
import { createSettings } from './core/settings.js';
import { createSaveStore } from './core/save.js';
import { createInput } from './core/input.js';
import { Simulation, MAX_STEP } from './sim/sim.js';
import { STATE_VERSION } from './sim/state.js';
import { TIME } from './sim/data/ages.js';
import { createEngine } from './render/engine.js';
import { createStructures } from './render/structures.js';
import { createBeings } from './render/beings.js';
import { createCreatures } from './render/creatures.js';
import { createGodAvatar } from './render/godAvatar.js';
import { createFx } from './render/fx.js';
import { createAudio } from './audio/audio.js';
import { createUI } from './ui/ui.js';
import { createController } from './game/controller.js';
import { createPlacementView } from './render/placement.js';
import { createProgressTracker, UNSAVED_ACTS } from './game/progress.js';
import { createSimClock, isSnapshotLoadable, describeLoadFailure, AUTOSAVE_SECONDS } from './core/loop.js';
import { effectiveWorldId, hasFallen } from './core/worldId.js';

/** URL switches that are on/off: present (or =1/true/yes/on) means on; =0/false/no/off means off. */
const FLAG_PARAMS = ['autostart', 'nohud', 'nostory', 'noautosave', 'mute'];
/** Named times of day accepted by ?time= besides a number (state.time.dayPhase: 0 midnight · 0.25 sunrise · 0.5 noon · 0.75 sunset). */
const NAMED_TIMES = { midnight: 0, night: 0.02, dawn: 0.26, sunrise: 0.26, morning: 0.36, noon: 0.5, day: 0.5, afternoon: 0.62, dusk: 0.74, sunset: 0.74, evening: 0.8 };

/**
 * Tidy the URL switches (docs/ARCHITECTURE.md §4) so every module can read them plainly:
 *   flags become '1' or disappear (so ?nohud=0 really means "show the HUD");
 *   ?time= becomes a day phase in [0, 1) as a numeric string ('noon', 'dusk' … are accepted), or disappears if unusable.
 * The engine pins the visual time of day to params.time; the UI hides every overlay for params.nohud.
 */
export function normalizeParams(raw = {}) {
  const out = { ...raw };
  for (const k of FLAG_PARAMS) {
    if (!(k in out)) continue;
    const v = String(out[k]).trim().toLowerCase();
    if (v === '0' || v === 'false' || v === 'no' || v === 'off') delete out[k]; else out[k] = '1';
  }
  if ('time' in out) {
    const v = String(out.time).trim().toLowerCase();
    let p = v in NAMED_TIMES ? NAMED_TIMES[v] : v === '' ? NaN : Number(v);
    if (Number.isFinite(p)) { p = ((p % 1) + 1) % 1; out.time = String(+p.toFixed(4)); }
    else { if (v) console.warn(`[game] ?time=${raw.time} is not a day phase (0..1 or noon, dusk …); the sky follows the clock`); delete out.time; }
  }
  return out;
}

/** A stable id for a newly founded world (time + randomness; never read by the simulation). */
export function newWorldId() {
  return 'w' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 0x7fffffff).toString(36);
}

const SLOT_LIST_WAIT_MS = 1500;
/** Read the save slots once (store.list() never throws), giving up the wait after SLOT_LIST_WAIT_MS. */
export function readSlotsBeforeTitle(store, waitMs = SLOT_LIST_WAIT_MS) {
  if (!store || typeof store.list !== 'function') return Promise.resolve(null);
  let timer = null;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), waitMs); });
  return Promise.race([Promise.resolve(store.list()).catch(() => null), late]).finally(() => clearTimeout(timer));
}

export class Game {
  constructor(canvas, uiRoot, params = {}) {
    this.canvas = canvas;
    this.uiRoot = uiRoot;
    /** URL parameters (debug/test switches), plain object of strings, tidied by normalizeParams. */
    this.params = normalizeParams(params);
    this.events = new EventBus();
    /** 'menu' = title screen over a living backdrop world · 'play' = a run in progress */
    this.mode = 'menu';
    this.paused = false;
    /** time multiplier, one of TIME.SPEEDS (≥1). Pause is separate. */
    this.speed = 1;
    this.ready = false;
    this.frameCount = 0;
    this.fps = 60;
    /** true while the browser tab is hidden (the loop is stopped). */
    this.hidden = false;
    /** slot id the current run autosaves to / was loaded from (or null). */
    this.slot = null;
    /** {system: {count, first}} — exceptions caught in the frame loop, one console line per system. */
    this.errors = {};
    this._last = 0;
    this._autosaveT = 0;
    this._raf = 0;
    /** real seconds the last frame took (unclamped; systems get rdt ≤ 0.1). */
    this.realDt = 0;
    this.lastLoadError = null;
    this._run = 0;                 // bumped whenever the state is replaced: stale async loads check it
    this._saving = Promise.resolve();
    this._progress = createProgressTracker();   // what has changed since the last save (hasUnsavedProgress)
    this._clock = createSimClock({ maxStep: MAX_STEP });
    this._loop = (now) => { this._raf = 0; if (this.hidden) return; this.frame(now); this._raf = requestAnimationFrame(this._loop); };
  }

  get state() { return this.sim.state; }

  /** The day phase the picture is pinned to by ?time= (0..1), or null when the sky follows the clock. */
  get lockedTime() { const t = Number(this.params.time); return this.params.time !== undefined && Number.isFinite(t) ? t : null; }
  /** True when ?nohud=1 hides every interface overlay (HUD, story narration, toasts, captions) for clean screenshots. */
  get noHud() { return !!this.params.nohud; }

  async init() {
    this.settings = createSettings(this);
    // ?quality= holds only until the player chooses a quality in Settings (settings.set drops the override): from then
    // on the setting rules, so the engine (which prefers params.quality) must stop seeing the URL. This listener is
    // registered before the engine's, so the engine's own settings:changed handler already sees the setting.
    this.events.on('settings:changed', (e) => {
      if (e && e.key === 'quality' && this.params.quality !== undefined && !(this.settings.isOverridden && this.settings.isOverridden('quality'))) delete this.params.quality;
    });
    this.save = createSaveStore(this);
    // The slot list is read before the title first shows (store.peek() then holds it), so Continue and Load are on the
    // title from its first paint when saves exist. Waited for at most SLOT_LIST_WAIT_MS behind the boot screen (storage
    // that never answers is left to the title's own refresh).
    if (!this.params.autostart) await readSlotsBeforeTitle(this.save);
    // the god's own acts change the world even while time is paused: count them for hasUnsavedProgress()
    for (const type of UNSAVED_ACTS) this.events.on(type, () => this._progress.act());
    this.sim = new Simulation(this.events);
    // A world always exists: the title screen floats over a living backdrop run.
    this.sim.newGame({ seed: this._seedParam() || 20240917, godId: this.params.god || 'zeus', peopleId: this.params.people || 'pedioi' });
    this.input = createInput(this);
    this.engine = createEngine(this);
    this.structures = createStructures(this);
    this.beings = createBeings(this);
    this.creatures = createCreatures(this);
    this.godAvatar = createGodAvatar(this);
    this.fx = createFx(this);
    this.audio = createAudio(this);
    this.ui = createUI(this);
    this.controller = createController(this);
    this.placementView = createPlacementView(this);   // the ghost of what the god is placing (reads controller.placement)
    /** update order each frame (engine renders last) */
    this.systems = [this.input, this.controller, this.placementView, this.structures, this.beings, this.creatures, this.godAvatar, this.fx, this.audio, this.ui];
    this._systemNames = ['input', 'controller', 'placementView', 'structures', 'beings', 'creatures', 'godAvatar', 'fx', 'audio', 'ui'];
    this.ready = true;
    this.events.emit('game:ready', {});
    if (this.params.autostart) {
      this.startNewRun({ godId: this.params.god || 'zeus', peopleId: this.params.people || 'pedioi', seed: this._seedParam() || 4242, slot: null });
      if (this.params.speed) this.setSpeed(Number(this.params.speed));
    } else {
      this.events.emit('game:mode', { mode: 'menu' });
    }
    this._watchVisibility();
    this._last = performance.now();
    if (!this.hidden) this._raf = requestAnimationFrame(this._loop);
  }

  _seedParam() { const s = Number(this.params.seed); return Number.isFinite(s) && s > 0 ? s >>> 0 : 0; }

  // ── run lifecycle ─────────────────────────────────────────────────────────────────────────────
  /** Begin a brand-new god with a brand-new people. opts: {godId, peopleId, seed?, slot?, god?} */
  startNewRun(opts = {}) {
    const seed = (Number(opts.seed) >>> 0) || ((Math.random() * 0xffffffff) >>> 0) || 1;
    this._run++;
    this.sim.newGame({ seed, godId: opts.godId || 'zeus', peopleId: opts.peopleId || 'pedioi', god: opts.god });
    // every founded world gets a stable id: its saves are known by it wherever they are kept (menus/fate.js seals them all
    // when its people falls). Not read by the simulation, so determinism is untouched.
    this.state.worldId = newWorldId();
    this.slot = opts.slot ?? null;
    this._enterPlay('new');
    return this.state;
  }

  /** The current civilization is over (any ending): keep the god, found a new people on a new world. */
  nextCivilization(opts = {}) {
    const st = this.state;
    // the god walks on with everything they are; only the body they wore is left behind
    try { if (st.god.form) this.sim.ascend(); } catch (e) { this._report('sim', e); }
    const god = JSON.parse(JSON.stringify(st.god));
    // the world being left is sealed as it stands now, god's growth included, into every save that holds it (menus/fate.js)
    // — queued before the new world's own saves below, so those land after it
    const fate = this.ui && this.ui.menus && this.ui.menus.fate;
    if (fate && typeof fate.depart === 'function') { try { fate.depart(); } catch (e) { console.warn('[game] could not seal the world left behind', e); } }
    const next = this.startNewRun({ godId: god.id, peopleId: opts.peopleId || st.civ.peopleId, seed: opts.seed, slot: this.slot, god });
    // the god's growth is the one thing that outlives a people: write it down at once rather than at the next autosave
    if (!this.params.noautosave && this.settings.get('autosave') !== false) {
      const keep = (slot) => this.saveToSlot(slot).catch((e) => { if (!e || !e.friendly) console.warn('[game] could not save the new civilization', e); });
      keep('auto');
      if (typeof this.slot === 'number') keep(this.slot);
    }
    return next;
  }

  /**
   * Has the world in play changed since it was last saved (any slot, the autosave included), loaded or begun?
   * True once more than UNSAVED_GRACE (10) sim-seconds have passed or the god has acted since then. Used to ask before a
   * load throws that progress away. Always false outside 'play'.
   */
  hasUnsavedProgress() { return this.mode === 'play' && this._progress.unsaved(this.state); }

  _enterPlay(reason, camera) {
    this._progress.mark(this.state);
    this.mode = 'play';
    this._clock.reset();
    this._autosaveT = 0;
    if (this.paused) { this.paused = false; this.events.emit('game:paused', { paused: false }); }
    if (this.speed !== 1) { this.speed = 1; this.events.emit('game:speed', { speed: 1 }); }
    this.events.emit('game:mode', { mode: 'play', reason, camera: camera || null });
  }

  /** Where the divine camera is looking, for saves (null while the engine is not up). */
  _cameraPose() {
    const rig = this.engine && this.engine.cameraRig;
    const f = rig && rig.focus;
    if (!f || ![f.x, f.z, rig.yaw, rig.pitch, rig.dist].every(Number.isFinite)) return null;
    return { x: f.x, z: f.z, yaw: rig.yaw, pitch: rig.pitch, dist: rig.dist };
  }

  /**
   * The record a save of the world as it stands now would write: {meta, snap, state, markT, markActs} (state and the
   * marks are for the progress tracker; save.write stores meta and snap). Synchronous: the snapshot is taken at once.
   * Throws a friendly Error (also toasted and emitted as 'save:error') when the world cannot be serialised.
   */
  snapshotRecord(slot, name) {
    const st = this.state;
    const meta = {
      slot, name: name || '', savedAt: Date.now(), godId: st.god.id, level: st.god.level,
      civName: st.civ.name, peopleId: st.civ.peopleId, age: st.civ.age, year: st.time.year, day: st.time.day, pop: st.civ.stats.pop,
      alive: st.civ.alive, ending: st.story.ending, camera: this._cameraPose(),
      home: typeof slot === 'number' ? slot : (typeof this.slot === 'number' ? this.slot : null),
      worldId: typeof st.worldId === 'string' ? st.worldId : null,
    };
    let snap;
    try { snap = this.sim.serialize(); }
    catch (e) {
      console.error('[game] the world could not be serialised', e);
      const err = new Error('This world could not be written down. Nothing was saved.'); err.friendly = true;
      this.events.emit('save:error', { slot, message: err.message });
      if (this.ui && this.ui.toast) this.ui.toast(err.message, 'bad');
      throw err;
    }
    return { meta, snap, state: st, markT: Number(st.time.t) || 0, markActs: this._progress.acts };
  }

  /** Run fn() on the save queue: writes land in the order they were asked for, whatever the storage backend is doing. */
  queueSave(fn) {
    const job = this._saving.then(fn);
    this._saving = job.catch(() => {});
    return job;
  }

  /** Write a record from snapshotRecord() into a slot now (callers outside the save queue use saveToSlot). → stored meta */
  storeRecord(slot, rec) {
    return this.save.write(slot, { meta: rec.meta, snap: rec.snap }).then((stored) => {
      const out = stored && typeof stored === 'object' ? stored : rec.meta;
      if (rec.state && rec.state === this.state) this._progress.mark(rec.state, rec.markT, rec.markActs);   // the world as it stood when it was serialised
      this.events.emit('save:written', { slot, meta: out });
      return out;
    });
  }

  /** Save the current run. slot: 'auto' | 'quick' | 1..6. Resolves to the stored meta; rejects with a friendly Error. */
  saveToSlot(slot, name) {
    let rec;
    try { rec = this.snapshotRecord(slot, name); } catch (e) { return Promise.reject(e); }
    return this.queueSave(() => this.storeRecord(slot, rec));
  }

  /**
   * Load a run. Resolves true on success; false when the slot is empty, damaged, from a newer version of the
   * game, or when another run was started while the save was being read. Never throws and never leaves a
   * half-loaded world behind: on failure the world that was running keeps running.
   */
  async loadFromSlot(slot) {
    const run = this._run;
    let rec = null;
    try { rec = await this.save.read(slot); } catch (e) { console.warn('[game] save could not be read', e); rec = null; }
    if (run !== this._run) return false;
    this.lastLoadError = null;
    if (!rec) {
      // empty is not an error; something stored but unusable deserves a sentence
      let status = 'empty';
      try { if (this.save.status) status = await this.save.status(slot); } catch { status = 'empty'; }
      if (run !== this._run) return false;
      return status === 'damaged' ? this._loadFailed(slot, 'damaged', null) : false;
    }
    const verdict = isSnapshotLoadable(rec.snap, STATE_VERSION);
    if (!verdict.ok) return this._loadFailed(slot, verdict.reason, null);
    // a save of a fallen people from before their fall (an imported file, a slot the seal could not reach) never loads:
    // their fall is final (ui/menus/fate.js records it, core/save.js keeps the list)
    let sealed = false;
    try { sealed = !hasFallen(rec.snap.rest) && !!this.save.isSealed && (await this.save.isSealed(effectiveWorldId(rec.snap))); } catch { sealed = false; }
    if (run !== this._run) return false;
    if (sealed) return this._loadFailed(slot, 'fallen', null);
    const before = { state: this.sim.state, rng: this.sim.rng };
    try {
      this.sim.load(rec.snap);
      const st = this.sim.state;
      if (!st || !st.god || !st.civ || !st.time || !st.world || !Array.isArray(st.people)) throw new Error('snapshot is missing its core tables');
    } catch (e) {
      // put the old world back exactly as it was and tell every renderer to rebuild from it
      const replaced = this.sim.state !== before.state;
      this.sim.state = before.state; this.sim.rng = before.rng;
      if (replaced) this.events.emit('state:replaced', { state: before.state, reason: 'load' });
      return this._loadFailed(slot, 'damaged', e);
    }
    this._run++;
    // a world from before world ids gets one now, the same for every load of it (core/worldId.js legacyWorldId), so the
    // saves made from it are all known as the one world (its older saves still by seed, god, people and city)
    if (typeof this.state.worldId !== 'string' || !this.state.worldId) this.state.worldId = effectiveWorldId({ world: this.state.world, rest: this.state }) || newWorldId();
    // a run loaded from the autosave or quick save goes on keeping to the numbered slot it belongs to
    const home = rec.meta && typeof rec.meta.home === 'number' ? rec.meta.home : null;
    this.slot = slot === 'auto' || slot === 'quick' ? home : slot;
    this._enterPlay('load', rec.meta && rec.meta.camera);
    return true;
  }

  _loadFailed(slot, reason, error) {
    const message = describeLoadFailure(reason, this.save && this.save.slotLabel ? this.save.slotLabel(slot) : 'That save');
    if (error) console.warn(`[game] load of slot ${slot} failed (${reason})`, error);
    /** {slot, reason: 'damaged'|'newer'|'fallen', message} for the last failed load (null after a clean one) — menus may read it. */
    this.lastLoadError = { slot, reason, message };
    // (no toast here: the caller — the load menu, the quick-load key — shows lastLoadError.message in its own words)
    this.events.emit('save:error', { slot, message, reason });
    return false;
  }

  exitToMenu() {
    try { if (this.state && this.state.god && this.state.god.form) this.sim.ascend(); } catch (e) { this._report('sim', e); }
    this.mode = 'menu';
    this._clock.reset();
    if (this.paused) { this.paused = false; this.events.emit('game:paused', { paused: false }); }
    if (this.speed !== 1) { this.speed = 1; this.events.emit('game:speed', { speed: 1 }); }
    this.events.emit('game:mode', { mode: 'menu' });
  }

  setPaused(p) { if (this.paused !== !!p) { this.paused = !!p; this._clock.reset(); this.events.emit('game:paused', { paused: this.paused }); } }
  togglePause() { this.setPaused(!this.paused); }
  setSpeed(mult) {
    const speeds = TIME.SPEEDS.filter((s) => s > 0);
    const want = Number(mult);
    let best = speeds[0];
    if (Number.isFinite(want)) for (const s of speeds) if (Math.abs(s - want) < Math.abs(best - want)) best = s;
    if (best !== this.speed) { this.speed = best; this._clock.reset(); this.events.emit('game:speed', { speed: best }); }
  }

  // ── frame loop ────────────────────────────────────────────────────────────────────────────────
  _watchVisibility() {
    if (typeof document === 'undefined') return;
    const onVis = () => {
      const hidden = !!document.hidden;
      if (hidden === this.hidden) return;
      this.hidden = hidden;
      if (hidden) {
        if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
      } else {
        this._last = performance.now();   // the time spent away never reaches the simulation
        this._clock.reset();
        if (!this._raf) this._raf = requestAnimationFrame(this._loop);
      }
      this.events.emit('game:visibility', { hidden });
    };
    document.addEventListener('visibilitychange', onVis);
    this.hidden = !!document.hidden;
  }

  /** Log an exception from a subsystem once; count the rest. */
  _report(system, error) {
    let rec = this.errors[system];
    if (!rec) {
      rec = this.errors[system] = { count: 0, first: String(error && error.stack ? error.stack : error) };
      console.error(`[game] ${system} failed during the frame (further errors from it are counted, not logged)`, error);
    }
    rec.count++;
    if (rec.count === 1 || rec.count % 600 === 0) this.events.emit('game:error', { system, error, count: rec.count });
  }

  frame(now) {
    const real = Math.max(0, (now - this._last) / 1000);
    this._last = now;
    // what the subsystems animate with: real seconds, kept in a sane range so one long stall cannot fling things
    const rdt = Math.min(0.1, Math.max(0.001, real));
    /** this frame's real seconds, unclamped (the god's body walks in real time at any frame rate: formControl.js) */
    this.realDt = real;
    this.frameCount++;
    // frames per second, smoothed over about half a second of wall time (so it is honest at 5 fps as well as at 144)
    if (real > 0) this.fps += (1 / Math.max(real, 0.001) - this.fps) * (1 - Math.exp(-Math.min(real, 2) / 0.5));

    // the simulation
    let simDt = 0;
    const running = this.mode === 'menu' || (this.mode === 'play' && !this.paused);
    if (running) {
      const speed = this.mode === 'menu' ? 1 : this.speed;
      try { simDt = this._clock.advance(real, speed, (h) => this.sim.step(h)); }
      catch (e) { this._clock.reset(); this._report('sim', e); }
    }

    // everything that follows the state, each in its own guard
    const systems = this.systems, names = this._systemNames;
    for (let i = 0; i < systems.length; i++) {
      const s = systems[i];
      if (!s || !s.update) continue;
      try { s.update(rdt, simDt); } catch (e) { this._report(names[i], e); }
    }
    try { this.engine.render(rdt, simDt); } catch (e) { this._report('engine', e); }

    // autosave every three real minutes of play (Settings → Autosave; ?noautosave=1 for tests)
    if (this.mode === 'play' && !this.params.noautosave && this.settings.get('autosave') !== false) {
      this._autosaveT += real < 1 ? real : 1;
      if (this._autosaveT >= AUTOSAVE_SECONDS) {
        this._autosaveT = 0;
        if (this.state && this.state.civ) this.saveToSlot('auto').catch((e) => { if (!e || !e.friendly) console.warn('[game] autosave failed', e); });
      }
    } else this._autosaveT = 0;
  }

  /** Test helper: advance the simulation by `seconds` of sim time immediately (no rendering). */
  debugAdvance(seconds) { let left = Number(seconds) || 0; while (left > 1e-9) { const h = Math.min(MAX_STEP, left); this.sim.step(h); left -= h; } }
}
