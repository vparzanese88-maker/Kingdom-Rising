// NARRATION BACKLOG — the pure rules that keep the chronicler from piling cards on the screen when the world runs
// faster than anyone can read (16× speed, a fast-forward, a long omen pause). No DOM: the unit tests use it as is.
//
//   · at most MAX_WAITING cards wait behind the one on screen; older ones go straight to the Chronicle (they are
//     already in state.story.journal), and are counted so the card can say so
//   · a waiting card more than STALE_SIM sim-seconds old when its turn comes is skipped (the newest always shows)
//   · the card on screen gives way sooner when others wait: it keeps at most HURRY_ONE / HURRY_MORE real seconds
//   · a card whose moment is more than STALE_SIM sim-seconds past leaves after MIN_SHOW seconds even with nothing
//     waiting (a Year-1 card is never still up in Year 6)
export const BACKLOG = { MAX_WAITING: 2, STALE_SIM: 360, MIN_SHOW: 2.5, HURRY_ONE: 7, HURRY_MORE: 4.5 };

export function createBacklog(rules = BACKLOG) {
  const R = { ...BACKLOG, ...rules };
  const queue = [];
  let dropped = 0;
  return {
    queue,
    /** Add a card (any object) stamped with the sim time `t` it belongs to. */
    push(card, t) {
      card.t = Number.isFinite(t) ? t : 0;
      queue.push(card);
      while (queue.length > R.MAX_WAITING) { queue.shift(); dropped++; }
    },
    /** The next card to show at sim time `t`, skipping stale ones (never the newest), or null. */
    next(t) {
      while (queue.length > 1 && Number.isFinite(t) && t - queue[0].t > R.STALE_SIM) { queue.shift(); dropped++; }
      return queue.shift() || null;
    },
    /** Cards sent to the Chronicle unseen since the last call. */
    takeDropped() { const n = dropped; dropped = 0; return n; },
    get dropped() { return dropped; },
    /**
     * Real seconds the card on screen may still stay. card: {t}; shown: seconds it has been up; left: its own
     * reading time still to run; t: sim time now.
     */
    allowance(card, shown, left, t) {
      let limit = left;
      if (queue.length >= 2) limit = Math.min(limit, R.HURRY_MORE - shown);
      else if (queue.length === 1) limit = Math.min(limit, R.HURRY_ONE - shown);
      if (card && Number.isFinite(t) && t - card.t > R.STALE_SIM) limit = Math.min(limit, R.MIN_SHOW - shown);
      return Math.max(0, limit);
    },
    clear() { queue.length = 0; dropped = 0; },
  };
}
