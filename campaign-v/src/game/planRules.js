// PLAN RULES — the little the Divine Plans tool judges on the god's side of the click. Owner: ui-core (feature: build &
// manage). Pure: reads state, never writes it. Everything else is the city's own verdict (sim.api.canPlace /
// canLayRoad: no road through a building, no building on the god's roads, no second road over the same ground).
//
//   buildingAt(st, x, z, margin = 1)   → {id, type, name, ruin} of the building whose footprint holds (x, z), or null.
//                                        Fields and folds, walls and ruins left as rubble do not count (a road may run
//                                        over them), as in civ/will.js. The road tool's first end: a road cannot begin
//                                        inside a building, so the ghost is red there before the first click.
//   PEOPLE_GONE                        the words for what no one is left to do once a people has fallen
import { BUILDING_BY_ID } from '../sim/data/buildings.js';

export const PEOPLE_GONE = {
  build: 'No one is left to build it.',
  road: 'No one is left to walk it.',
  demolish: 'No one is left to tear it down.',
  cancelDemolish: 'No one is left: it stands as it is.',
  prioritiseRepair: 'No one is left to mend it.',
  works: 'No one is left to finish them.',
  council: 'The council is no more: no one is left to plan the city.',
};

const SOFT = { farm: 1, pasture: 1 };   // as civ/plan.js: fields and folds give way

export function buildingAt(st, x, z, margin = 1) {
  if (!st || !Array.isArray(st.buildings) || !Number.isFinite(x) || !Number.isFinite(z)) return null;
  for (const b of st.buildings) {
    if (Math.abs(b.x - x) > 60 || Math.abs(b.z - z) > 60) continue;
    const def = BUILDING_BY_ID[b.type];
    if (!def || def.shape || SOFT[b.type] || (b.data && b.data.out) || (b.status === 'ruin' && b.data && b.data.raw)) continue;
    // the footprint turned by the building's heading (three.js rotation.y; the model faces +Z), as civ/will.js
    const rot = Number.isFinite(b.rot) ? b.rot : 0, c = Math.cos(rot), s = Math.sin(rot), dx = x - b.x, dz = z - b.z;
    if (Math.abs(dx * c - dz * s) <= def.w / 2 + margin && Math.abs(dx * s + dz * c) <= def.d / 2 + margin) return { id: b.id, type: b.type, name: def.name, ruin: b.status === 'ruin' };
  }
  return null;
}
