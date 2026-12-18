// DIVINE — what a power would reach if cast here: the honest read a UI shows before the click (the ring, the wound
// from the shore, and how many of the god's own people stand in it). Nothing here limits or delays a power: it only
// tells. PURE JS.
//
//   powerFootprint(powerId, x, z) → {
//     powerId, x, z, r,                 the ring (metres; the power's current reach at its rank and aspects)
//     danger: 'city'|null,              the power can end a young people at a stroke (data/powers.js `danger`)
//     worldEnder: bool, global: bool,   (a global power reaches everyone)
//     path: null | {ax, az, bx, bz, w}, Trident Strike: the wound the earth splits along, from the nearest shore (a,
//                                       out at sea) to the strike (b), and the half-width w the sea that follows it sweeps
//     people, total, share,             living mortals of the god's people inside the ring or on the path / all of them
//     buildings,                        standing buildings of theirs inside it
//     lethal: bool                      a 'city' power whose reach holds most of the people (share ≥ 0.5, or ≥ 8 of them)
//   }
import { POWER_BY_ID } from '../data/powers.js';
import { heightAt } from '../world.js';
import { nearestShore } from './hazards/sea.js';
import { rankMult } from './god.js';
import { tridentWaveR } from './powers/signatures.js';
import { clamp, fin, EDGE } from './env.js';

/** Distance from (px,pz) to the segment a→b. */
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

export function createFootprint(sim, god) {
  let memo = null; // the last answer: a cursor resting on one spot asks every frame

  function compute(powerId, x, z) {
    const st = sim.state, def = POWER_BY_ID[powerId];
    if (!st || !def) return null;
    x = clamp(fin(x), -EDGE, EDGE); z = clamp(fin(z), -EDGE, EDGE);
    const r = god.powerRadius(powerId), global = def.target === 'none';
    const out = { powerId, x, z, r, danger: def.danger || (def.worldEnder ? 'city' : null), worldEnder: !!def.worldEnder, global,
      path: null, people: 0, total: 0, share: 0, buildings: 0, lethal: false };
    if (powerId === 'sig_poseidon') {
      const w = st.world, land = heightAt(w, x, z) > w.seaLevel + 0.3;
      const sea = land ? nearestShore(w, x, z, true) : null;
      const m = rankMult(god.rankOf(powerId));
      if (sea) out.path = { ax: sea.x, az: sea.z, bx: x, bz: z, w: tridentWaveR(r, m) };
    }
    const inReach = (px, pz) => global || Math.hypot(px - x, pz - z) <= r
      || (out.path && segDist(px, pz, out.path.ax, out.path.az, out.path.bx, out.path.bz) <= out.path.w);
    for (const p of st.people) {
      if (!p.alive || p.civId !== 0) continue;
      out.total++;
      if (inReach(p.x, p.z)) out.people++;
    }
    for (const b of st.buildings) if (b.civId === 0 && b.status !== 'ruin' && inReach(b.x, b.z)) out.buildings++;
    out.share = out.total ? out.people / out.total : 0;
    out.lethal = out.danger === 'city' && out.people > 0 && (out.share >= 0.5 || out.people >= 8);
    return out;
  }

  /** The footprint of a power cast at (x, z) now (see the header). null for an unknown power or no world. */
  return function powerFootprint(powerId, x, z) {
    const st = sim.state;
    if (!st) return null;
    const key = powerId + '|' + god.powerRadius(powerId);
    if (memo && memo.key === key && memo.state === st && memo.t === st.time.t && memo.hv === st.world.heightVersion
      && Math.abs(memo.x - x) < 1 && Math.abs(memo.z - z) < 1) return memo.out;
    const out = compute(powerId, x, z);
    memo = { key, state: st, t: st.time.t, hv: st.world.heightVersion, x, z, out };
    return out;
  };
}
