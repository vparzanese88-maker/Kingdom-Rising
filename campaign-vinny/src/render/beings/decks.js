// BEINGS · the decks of the bridges, as structures draws them (structures/roads.js deckProfile), so that people and
// beasts crossing a bridge stand on its deck instead of wading in the river under it. The sim already treats a deck as
// dry ground (sim/civ/nav.js onBridge); this only finds the height it is drawn at.
//
//   deckLookup(game) → { sync(), y(x, z) }   one shared instance per game (people and fauna both use it)
//     sync()   rebuild if the roads, the land (heightVersion) or the sea changed; cheap when nothing did
//     y(x, z)  the walking surface of a drawn deck at (x, z), or NaN where there is none
//
// The lookup is a sparse map of 1 m cells covering only the wet stretches of roads that cross water, so a world without
// bridges costs one size check per figure.
import { heightAt, WORLD } from '../../sim/world.js';
import { deckProfile } from '../structures/roads.js';
import { createGroundRef } from '../structures/groundRef.js';

/** Half the deck's width (structures/roads.js BRIDGE_W) plus a little: the sim's deck cells reach a few metres wide. */
export const DECK_HALF = 3.4;
/** Metres the walking surface lies above deck.at(t) (the slab top, roads.js bridge() T, plus the paving). */
export const DECK_TOP = 0.1;
const CELL = 1, SPAN = Math.ceil(WORLD.SIZE / CELL) + 8, OFF = WORLD.HALF + 4 * CELL;
/** Shortest time between two rebuilds while the land keeps changing (a sculpting stroke). */
const SETTLE_MS = 250;

/** Same test as structures/roads.js: does a road cross water anywhere along it? */
export function overWater(world, r, len) {
  const n = Math.max(2, Math.ceil(len / 6));
  for (let i = 0; i <= n; i++) { const t = i / n; if (heightAt(world, r.ax + (r.bx - r.ax) * t, r.az + (r.bz - r.az) * t) < world.seaLevel + 0.1) return true; }
  return false;
}
export function roadsSignature(roads) {
  let h = roads.length;
  for (let i = 0; i < roads.length; i++) { const r = roads[i]; h = (Math.imul(h, 31) + ((r.ax * 7 + r.az * 13 + r.bx * 17 + r.bz * 19) | 0) + (r.bridge ? 4099 : 0)) | 0; }
  return h;
}

/**
 * Build the deck map of a world's roads. gone(x, z) (optional): ground torn away, where structures hides the deck.
 * Returns { cells: Map<key, y>, x0, z0, x1, z1 } (bounds in world metres; empty bounds when no deck).
 */
export function buildDecks(world, roads, gone = null) {
  const cells = new Map(), sea = world.seaLevel;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const r of roads || []) {
    const dx = r.bx - r.ax, dz = r.bz - r.az, len = Math.hypot(dx, dz);
    if (!(len > 0.5) || !Number.isFinite(len) || len > 1e4) continue;
    if (!r.bridge && !overWater(world, r, len)) continue;
    const ux = dx / len, uz = dz / len, nx = uz, nz = -ux;
    const deck = deckProfile(world, r, len, ux, uz);
    if (!deck) continue;
    for (let t = -2; t <= len + 2; t += 0.5) {
      const lift = deck.at(t);
      if (!(lift > 0.05)) continue;
      const cx = r.ax + ux * t, cz = r.az + uz * t;
      if (gone && gone(cx, cz)) continue;
      const y = sea + lift + DECK_TOP;
      for (let o = -DECK_HALF; o <= DECK_HALF + 1e-6; o += 0.5) {
        const x = cx + nx * o, z = cz + nz * o;
        const key = Math.floor((z + OFF) / CELL) * SPAN + Math.floor((x + OFF) / CELL);
        const old = cells.get(key);
        if (old === undefined || y > old) cells.set(key, y);
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
    }
  }
  return { cells, x0: x0 - CELL, z0: z0 - CELL, x1: x1 + CELL, z1: z1 + CELL };
}

/** Height of the deck surface at (x, z) in a map from buildDecks, or NaN. */
export function deckAt(map, x, z) {
  if (!map.cells.size || x < map.x0 || x > map.x1 || z < map.z0 || z > map.z1) return NaN;
  const y = map.cells.get(Math.floor((z + OFF) / CELL) * SPAN + Math.floor((x + OFF) / CELL));
  return y === undefined ? NaN : y;
}

export function createDecks(game) {
  const ground = createGroundRef(game);
  let map = { cells: new Map(), x0: 0, z0: 0, x1: -1, z1: -1 };
  let wRef = null, hv = NaN, sea = NaN, sig = NaN, frame = -1, pending = false, lastBuild = -Infinity;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const api = {
    builds: 0,
    sync() {
      const st = game.state, w = st && st.world;
      if (!w) { map.cells.clear(); return; }
      const f = game.frameCount;
      if (f !== undefined && f === frame) return;      // people and fauna share it: once a frame
      frame = f === undefined ? -1 : f;
      ground.edited();                                  // takes the reference the first time a world is seen
      const roads = st.roads || [];
      const s = roadsSignature(roads), h = w.heightVersion | 0;
      if (w !== wRef || s !== sig || w.seaLevel !== sea) { pending = true; lastBuild = -Infinity; }   // at once
      else if (h !== hv) pending = true;                                                             // once settled
      if (!pending || now() - lastBuild < SETTLE_MS) return;
      pending = false; lastBuild = now();
      wRef = w; sig = s; hv = h; sea = w.seaLevel;
      const torn = ground.edited();
      map = buildDecks(w, roads, torn ? (x, z) => ground.gone(x, z) : null);
      api.builds++;
    },
    y(x, z) { return deckAt(map, x, z); },
    get size() { return map.cells.size; },
    reset() { ground.reset(); wRef = null; sig = NaN; hv = NaN; frame = -1; pending = false; map = { cells: new Map(), x0: 0, z0: 0, x1: -1, z1: -1 }; },
  };
  return api;
}

const SHARED = new WeakMap();
/** The deck lookup shared by everything that draws beings for this game. */
export function deckLookup(game) {
  let d = SHARED.get(game);
  if (!d) { d = createDecks(game); SHARED.set(game, d); }
  return d;
}
