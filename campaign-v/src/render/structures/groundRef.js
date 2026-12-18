// STRUCTURES · the ground as it lay when this world was first seen, so the works can tell land the god tore away
// (the pit of Tartarus, a quake, the deepest sculpting) from land that was always low (shores, rivers, harbours).
// One copy of the heightfield per world (385² floats, about 0.6 MB), taken on first use after a state replacement.
//
//   createGroundRef(game) → { reset(), sunk(x, z), gone(x, z), lostWater(x, z) }
import { heightAt } from '../../sim/world.js';

/** Metres sunk below the reference that count as torn-away ground even where it stays above the sea. */
export const GONE_SINK = 10;

export function createGroundRef(game) {
  let refWorld = null, ref = null, refHV = -1;
  const view = { grid: 0, height: null };

  function sync() {
    const w = game.state && game.state.world;
    if (!w || !w.height || !w.grid) return null;
    if (w !== refWorld || !ref || ref.length !== w.height.length) {
      refWorld = w; ref = Float32Array.from(w.height); refHV = w.heightVersion | 0;
      view.grid = w.grid; view.height = ref;
    }
    return w;
  }

  const api = {
    reset() { refWorld = null; ref = null; refHV = -1; },
    /** True once the land has been edited since the reference was taken (nothing can be gone before that). */
    edited() { const w = sync(); return !!w && (w.heightVersion | 0) !== refHV; },
    /** How far the ground at (x, z) lies below where it lay when the world was first seen (≤ 0: risen or unchanged). */
    sunk(x, z) {
      const w = sync(); if (!w) return 0;
      if ((w.heightVersion | 0) === refHV) return 0;
      return heightAt(view, x, z) - heightAt(w, x, z);
    },
    /** Dry land that now lies under the sea level because it was torn away (a pit opened below the sea). */
    lostWater(x, z) {
      const w = sync(); if (!w || (w.heightVersion | 0) === refHV) return false;
      const sea = w.seaLevel || 0;
      return heightAt(w, x, z) < sea - 0.3 && heightAt(view, x, z) > sea + 0.2;
    },
    /** The ground under (x, z) is gone: drowned by the tearing, or sunk GONE_SINK m or more. */
    gone(x, z) {
      const w = sync(); if (!w || (w.heightVersion | 0) === refHV) return false;
      const h = heightAt(w, x, z), h0 = heightAt(view, x, z), sea = w.seaLevel || 0;
      return (h < sea - 0.3 && h0 > sea + 0.2) || h0 - h >= GONE_SINK;
    },
  };
  return api;
}
