// FRAME-LOOP HELPERS — the pure parts of src/game.js, kept here so they can be tested in node. Owner: game shell.
//
//   createSimClock(opts)       turns real frame time and a speed multiplier into simulation steps
//   isSnapshotLoadable(snap, version) → {ok, reason?}      cheap sanity check before a save replaces the world
//   describeLoadFailure(reason, label) → a friendly sentence for the player
//   AUTOSAVE_SECONDS           real seconds of play between autosaves

export const AUTOSAVE_SECONDS = 180;

/** The longest real frame the simulation tries to catch up on. Below 4 fps the world slows down instead. */
export const MAX_REAL_FRAME = 0.25;
/** Step length the clock aims for when a frame needs several steps (sim seconds). */
const PREFERRED_STEP = 0.1;

/**
 * A debt account between the wall clock and the simulation.
 *   clock.advance(realSeconds, speed, step) → sim-seconds actually simulated this frame
 * `step(h)` is called with 0 < h ≤ maxStep as many times as needed. The call stops early when it has used its
 * time budget; what is left stays in the account (never more than one slow frame's worth), so the world keeps its
 * rate whenever the machine can afford it and simply runs slower — never further and further behind — when it cannot.
 * opts: {maxStep = 0.25, maxSteps = 16, budgetMs = 28, now = performance.now}
 */
export function createSimClock(opts = {}) {
  const maxStep = opts.maxStep > 0 ? opts.maxStep : 0.25;
  const maxSteps = opts.maxSteps > 0 ? opts.maxSteps : 16;
  const budgetMs = opts.budgetMs > 0 ? opts.budgetMs : 28;
  const now = opts.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  let debt = 0;
  return {
    /** Sim-seconds owed and not yet simulated. */
    get debt() { return debt; },
    /** Forget what is owed (pause, speed change, new world, tab shown again). */
    reset() { debt = 0; },
    advance(real, speed, step) {
      if (!(real > 0) || !(speed > 0)) return 0;
      const cap = MAX_REAL_FRAME * speed;
      debt += Math.min(real, MAX_REAL_FRAME) * speed;
      if (debt > cap) debt = cap;
      if (debt < 1e-6) return 0;
      let n = Math.ceil(debt / PREFERRED_STEP);
      if (n > maxSteps) n = maxSteps;
      let h = debt / n;
      if (h > maxStep) h = maxStep;
      const t0 = now();
      let done = 0;
      for (let i = 0; i < n; i++) {
        step(h);            // (an exception leaves the account as it is; the caller resets it)
        done += h; debt -= h;
        if (i + 1 < n && now() - t0 > budgetMs) break;
      }
      if (debt < 1e-9) debt = 0;
      return done;
    },
  };
}

/**
 * Is this snapshot worth handing to Simulation.load()? Catches the cases that deserve their own message:
 * not a save at all, a save from a newer version of the game, a save with its core tables missing.
 */
export function isSnapshotLoadable(snap, version) {
  if (!snap || typeof snap !== 'object' || !snap.world || typeof snap.world !== 'object' || !snap.rest || typeof snap.rest !== 'object') return { ok: false, reason: 'damaged' };
  const v = Number(snap.v);
  if (Number.isFinite(v) && Number.isFinite(version) && v > version) return { ok: false, reason: 'newer' };
  const r = snap.rest;
  if (!r.god || typeof r.god !== 'object' || !r.civ || typeof r.civ !== 'object' || !r.time || typeof r.time !== 'object') return { ok: false, reason: 'damaged' };
  if (!Array.isArray(r.people) || !Array.isArray(r.buildings)) return { ok: false, reason: 'damaged' };
  if (!Number.isFinite(Number(snap.world.seed))) return { ok: false, reason: 'damaged' };
  return { ok: true };
}

/** A sentence for the player. label: "Slot 3", "Autosave" … */
export function describeLoadFailure(reason, label) {
  const what = label || 'That save';
  if (reason === 'newer') return `${what} was made by a newer version of Eyes of Olympus and cannot be opened by this one.`;
  if (reason === 'empty') return `${what} is empty.`;
  if (reason === 'fallen') return `${what} holds a people from before their fall. Their fall is sealed, so no save can call them back.`;
  return `${what} is damaged and could not be loaded. The world you were watching is untouched.`;
}
