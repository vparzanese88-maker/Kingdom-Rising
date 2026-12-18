// FIT — how the HUD honours the interface and text sizes the player chose in a window that may be too small for them.
// Owner: hud. Pure (no DOM): index.js measures, this decides.
//
// The HUD has two ladders of "shedding", each a step at a time:
//   top bar (data-compact, hud.css):
//     1  meter names, the people's name and the weather's name go to their tooltips
//     2  trend arrows, the way of travel and the meter bars go to their tooltips
//     3  the bar stacks: stores in a compact two-row strip, meters in two rows, the speeds beside the calendar dial
//        (the date itself goes to the dial's tooltip), the panel buttons beneath
//     4  the secondary meters (hubris, joy, health) fold into one "+3" chip whose tooltip lists them; Devotion and
//        Dread stay in view
//     5  (a last resort) the city's name and age line go; the age medal stays
//   bottom row (data-tight, hud.css):
//     1  the god plate keeps its sigil, the god's name and the level, and drops the epithet, tracks and scale; the
//        tips box moves up out of the bottom row; the hotbar steps aside (right) when the plate needs the room
//     2  the power slots get smaller
//     3  (a last resort) the god plate folds to its sigil (the level badge stays on it)
// Steps up to COLLAPSE only move detail into a tooltip or a tighter arrangement; nothing is lost. Steps past it drop
// something from view and are used only once the HUD has already shrunk below DROP_BELOW.
//
// planFit picks the LARGEST fit (a factor on the chosen size, --eoh-fit) at which the HUD fits with collapsing
// alone, and at that fit the least shedding; only when even DROP_BELOW does not fit does it allow the last-resort
// steps. So a larger chosen size is never shown smaller than a smaller one would be (the fit is chosen per
// window, never against a fixed budget), and detail is collapsed before anything shrinks.

export const FIT_MIN = 0.5;          // the smallest fit to the window
export const FIT_STEP = 0.025;
export const DROP_BELOW = 0.8;       // below this fit the last-resort steps may be used
export const TOP_COLLAPSE = 4;       // top-bar steps that only collapse detail…
export const TOP_MAX = 5;            // …and the last resort
export const BOTTOM_COLLAPSE = 2;
export const BOTTOM_MAX = 3;

/** The fits tried, largest first: 1, 1 - STEP, … FIT_MIN (rounded to 3 decimals). */
export function fitLadder(min = FIT_MIN, step = FIT_STEP) {
  const out = [];
  for (let i = 0; ; i++) {
    const f = Math.round((1 - i * step) * 1000) / 1000;
    if (f < min - 1e-9) break;
    out.push(f);
  }
  if (out[out.length - 1] > min) out.push(min);
  return out;
}

/**
 * Choose the fit and the shedding.
 *   probe.top(f, c) → bool       the top bar fits at fit f with compact step c
 *   probe.bottom(f, t) → bool    the bottom row fits at fit f with tight step t
 *   probe.columns(f) → bool      the side columns have their room between the bars at fit f
 * → {fit, compact, tight}
 * Feasibility is taken to be monotonic in f (smaller is never worse), so the search is a binary search over the
 * ladder: a handful of measurements, not dozens.
 */
export function planFit(probe, o = {}) {
  const ladder = fitLadder(o.min, o.step);
  const dropBelow = o.dropBelow ?? DROP_BELOW;
  const cCol = o.topCollapse ?? TOP_COLLAPSE, cMax = o.topMax ?? TOP_MAX;
  const tCol = o.bottomCollapse ?? BOTTOM_COLLAPSE, tMax = o.bottomMax ?? BOTTOM_MAX;
  const cache = new Map();
  const memo = (k, fn) => { if (!cache.has(k)) cache.set(k, !!fn()); return cache.get(k); };
  const top = (f, c) => memo(`t${f}:${c}`, () => probe.top(f, c));
  const bottom = (f, t) => memo(`b${f}:${t}`, () => probe.bottom(f, t));
  const columns = (f) => memo(`c${f}`, () => probe.columns(f));
  const least = (ok, max) => { for (let n = 0; n <= max; n++) if (ok(n)) return n; return -1; };
  const fitsAt = (f, cm, tm) => columns(f) && top(f, cm) && bottom(f, tm);
  // the largest fit in ladder[lo..hi] that fits with shedding up to (cm, tm), or -1
  function search(lo, hi, cm, tm) {
    if (lo > hi) return -1;
    if (fitsAt(ladder[lo], cm, tm)) return lo;
    if (!fitsAt(ladder[hi], cm, tm)) return -1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (fitsAt(ladder[mid], cm, tm)) hi = mid; else lo = mid; }
    return hi;
  }
  const split = ladder.findIndex((f) => f < dropBelow - 1e-9);
  const lastCollapse = split < 0 ? ladder.length - 1 : split - 1;
  let i = search(0, lastCollapse, cCol, tCol), cm = cCol, tm = tCol;
  if (i < 0 && split >= 0) { i = search(split, ladder.length - 1, cMax, tMax); cm = cMax; tm = tMax; }
  if (i < 0) return { fit: ladder[ladder.length - 1], compact: cMax, tight: tMax };
  const f = ladder[i];
  return { fit: f, compact: least((c) => top(f, c), cm), tight: least((t) => bottom(f, t), tm) };
}
