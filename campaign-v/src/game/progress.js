// UNSAVED PROGRESS — has the world in play changed since it was last saved, loaded or begun? Owner: ui-core.
// Used by game.hasUnsavedProgress() (src/game.js) so a load can ask before it throws progress away. Pure.
//
//   createProgressTracker({grace?}) → { act(), mark(state), unsaved(state) }
//     act()           the god did something (a cast, a plan, a form …): counts even while time is paused
//     mark(state)     the world as it stands now is safe (written to a save, just loaded, just begun);
//                     takes the state object and reads state.time.t
//     unsaved(state)  true when `state` is not the marked world, or more than `grace` sim-seconds or any act
//                     happened since the mark

/** The god's own acts: any of them since the last save is unsaved progress, even while time is paused. */
export const UNSAVED_ACTS = ['power:cast', 'form:changed', 'building:ordained', 'building:raised', 'road:ordained', 'council:weights', 'god:aspect', 'creature:order', 'story:choice'];
/** Sim-seconds of play after a save, a load or a new start before the world counts as changed. */
export const UNSAVED_GRACE = 10;

export function createProgressTracker(opts = {}) {
  const grace = Number.isFinite(opts.grace) ? opts.grace : UNSAVED_GRACE;
  let acts = 0, m = null;
  const timeOf = (st) => Number(st && st.time && st.time.t) || 0;
  return {
    act() { acts++; },
    /** Mark `state` as saved as of sim time t (default: now) and act count n (default: now). */
    mark(state, t = timeOf(state), n = acts) { m = state ? { state, t, acts: n } : null; },
    /** The current act count (to mark a save with the count at the moment it was serialised). */
    get acts() { return acts; },
    unsaved(state) {
      if (!state) return false;
      if (!m || m.state !== state) return true;
      return acts !== m.acts || timeOf(state) - m.t > grace;
    },
  };
}
