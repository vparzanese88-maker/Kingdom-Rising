// BEASTS — the wilds of myth: now and then a benign creature of legend wanders into the far country on its own,
// so the open world is never empty of wonders even if the god summons nothing. (Hostile arrivals — raids of harpies,
// a minotaur at the gates — are the living world's threat director's business, not this file's.)
//
// Rules: nothing before the second day; at most a handful at once (more in later ages); always far from the city;
// each arrives with its catalogue temper (dryads tend groves, centaurs roam the meadows, a cyclops keeps to the hills,
// a gryphon nests by the sacred peak). They are owner 'wild' and emit the ordinary 'creature:spawned'.
// A visitor stays a while (STAY_DAYS, data.stayUntil), then wanders off toward the nearest edge of the map and is gone
// (data.departT; 'creature:removed' {reason: 'departed'}), so the far country keeps changing: what came first does not
// hold the places of what might come later. (A monster of the director's that has had its fill and gone back to the
// wilds is a visitor like any other from then on.)
// state.beasts.wilds = false switches this off (sim.api.setWildCreatures(false)).
// PURE JS. Deterministic (sim.rng only).
import { TIME } from '../data/ages.js';
import { heightAt, slopeAt } from '../world.js';
import { EDGE, TAU, clamp } from './util.js';
import { beastState, spawnCreature, removeCreature } from './registry.js';
import * as ops from './compat.js';

const CHECK_EVERY = TIME.DAY_SECONDS * 0.5;
export const STAY_DAYS = [6, 15];
const DEPART_DAYS = 1.5;            // on the road out at most this long, then simply gone
const isVisitor = (c) => c.alive && c.owner === 'wild' && c.stance !== 'ravage' && !c.possessed;

/** Visitors whose stay is over set off for the edge of the map; those who got there (or long on the road) are gone. */
function comeAndGo(sim) {
  const st = sim.state, t = st.time.t, DAY = TIME.DAY_SECONDS, L = st.creatures;
  for (let i = L.length - 1; i >= 0; i--) {
    const c = L[i];
    if (!isVisitor(c)) continue;
    const d = c.data || (c.data = {});
    if (!(d.stayUntil > 0)) { d.stayUntil = t + DAY * sim.rng.range(STAY_DAYS[0], STAY_DAYS[1]); continue; }
    if (d.departT > 0) {
      const ex = c.order ? c.order.x : c.x, ez = c.order ? c.order.z : c.z;
      if (Math.hypot(c.x - ex, c.z - ez) < 40 || Math.abs(c.x) > EDGE - 60 || Math.abs(c.z) > EDGE - 60 || t - d.departT > DAY * DEPART_DAYS) removeCreature(sim, c, 'departed');
      continue;
    }
    if (t < d.stayUntil) continue;
    // to the nearest edge of the map
    const ax = Math.abs(c.x), az = Math.abs(c.z);
    const ex = ax >= az ? Math.sign(c.x || 1) * (EDGE - 30) : c.x, ez = ax >= az ? c.z : Math.sign(c.z || 1) * (EDGE - 30);
    d.departT = t; c.target = null; c.order = { x: clamp(ex, -EDGE, EDGE), z: clamp(ez, -EDGE, EDGE) }; d.mode = 'idle'; d.think = 0;
  }
}

// [type, earliest civ age, count, site]
const VISITORS = [
  ['dryad', 0, 1, 'forest'],
  ['centaur', 0, 3, 'meadow'],
  ['pegasus', 1, 1, 'meadow'],
  ['cyclops', 2, 1, 'hill'],
  ['gryphon', 3, 1, 'peak'],
];

function siteOK(st, kind, x, z) {
  const w = st.world, h = heightAt(w, x, z);
  if (h < w.seaLevel + 3) return false;
  const slope = slopeAt(w, x, z);
  if (kind === 'hill') return h > 60 && slope < 0.9;
  if (kind === 'peak') return h > 120 && slope < 1.2;
  if (slope > 0.5 || h > 140) return false;
  if (kind === 'forest') {
    // somewhere with trees about
    const T = w.trees;
    let n = 0;
    for (let i = 0; i < T.length && n < 6; i += 3) { const dx = T[i].x - x, dz = T[i].z - z; if (dx * dx + dz * dz < 3600 && T[i].state === 0) n++; }
    return n >= 6 || T.length < 50;
  }
  return true;
}

/** Called every sim step; does real work twice a day. */
export function stepWilds(sim) {
  const st = sim.state, bs = beastState(st), t = st.time.t;
  if (bs.wilds === false) return;
  if (!(bs.wildT > 0)) bs.wildT = TIME.DAY_SECONDS * 1.25;
  if (t < bs.wildT) return;
  bs.wildT = t + CHECK_EVERY * sim.rng.range(0.8, 1.4);
  const civ = st.civ;
  comeAndGo(sim);
  if (!civ.alive) return;
  let wild = 0;
  const L = st.creatures;
  for (let i = 0; i < L.length; i++) if (isVisitor(L[i]) && !(L[i].data && L[i].data.departT > 0)) wild++;
  const cap = 3 + civ.age;
  if (wild >= cap || L.length > 60 || !sim.rng.chance(0.45)) return;
  const options = VISITORS.filter((v) => v[1] <= civ.age);
  const pick = sim.rng.pick(options);
  const peak = st.world.peak || { x: 0, z: 0 };
  for (let k = 0; k < 14; k++) {
    let x, z;
    if (pick[3] === 'peak') { const [dx, dz] = sim.rng.disc(220); x = peak.x + dx; z = peak.z + dz; }
    else { const a = sim.rng.range(0, TAU), r = civ.radius + sim.rng.range(380, 900); x = civ.center.x + Math.sin(a) * r; z = civ.center.z + Math.cos(a) * r; }
    x = clamp(x, -EDGE, EDGE); z = clamp(z, -EDGE, EDGE);
    if (Math.hypot(x - civ.center.x, z - civ.center.z) < civ.radius + 300 || !siteOK(st, pick[3], x, z)) continue;
    const c = spawnCreature(sim, pick[0], x, z, { owner: 'wild', count: pick[2] });
    if (c) {
      // the band stays (and leaves) together
      const stay = t + TIME.DAY_SECONDS * sim.rng.range(STAY_DAYS[0], STAY_DAYS[1]);
      for (let i = 0; i < L.length; i++) { const o = L[i]; if (o.id >= c.id && o.type === c.type && o.owner === 'wild' && !(o.data && o.data.stayUntil > 0)) (o.data || (o.data = {})).stayUntil = stay; }
      const line = arrivalWords(bs, pick[0], t);
      if (line) ops.log(sim, line, 'info', x, z);
    }
    return;
  }
}

/** What the people say when a kind of wild visitor comes back (told in turn, so no one line is worn out). */
export const WORDS = {
  dryad: ['Woodcutters speak of a green woman among the far trees.',
    'A charcoal-burner came home pale: a tree on the far slope turned its head to watch him go.',
    'The far woods are tended again. Someone is singing to the oaks at dusk, and it is not a shepherd.',
    'Offerings of honey are being left at the edge of the old forest. Something there has been taking them.'],
  centaur: ['Hoofprints, and arrows fletched with no bird the hunters know: centaurs have come down to the meadows.',
    'Hunters heard laughter and galloping on the plain at night. The centaurs are back on the grass.',
    'A wine-jar went missing from a farm on the edge of the fields. Hoofprints led away from it: centaurs again.',
    'Bowstrings twang beyond the meadows, and no hunter of the city is out. The horse-folk have returned.'],
  pegasus: ['A white horse was seen on the wind above the far fields.',
    'Shepherds swear a winged horse came down to drink at the high spring, and went up again like a gull.',
    'A white feather longer than a man\'s arm was found in the far pasture. The children fight over who saw it fall.',
    'Wings, white ones, too big for any bird, crossing the hills at dawn. The pegasus has come back.'],
  cyclops: ['Something very large is moving boulders in the hills.',
    'Sheep are missing from the high pastures, and the stones of a whole sheepfold have been stacked into a giant\'s seat.',
    'A single great eye was seen shining in a hillside cave. The goatherds have moved their flocks down.',
    'Rocks the size of houses have been rolled across the hill road overnight. One of the one-eyed is about.'],
  gryphon: ['A gryphon has made its nest below the sacred peak.',
    'A shadow with an eagle\'s wings and a lion\'s tail crossed the high slopes. The gryphon has come home to the peak.',
    'Gold-bright feathers among the rocks below the summit: a gryphon is nesting there again.',
    'The goats will not graze near the peak this season. Something up there screams like an eagle and roars like a lion.'],
};
/** How long the same kind of visitor goes untold after it has been told (more of them simply come and go quietly). */
export const WORDS_GAP_DAYS = 18;

/** The line for a visitor's arrival, or '' if this kind was told of lately. Rotates through the kind's lines. */
export function arrivalWords(bs, type, t) {
  const bank = WORDS[type];
  if (!bank) return '';
  const told = bs.wildTold || (bs.wildTold = {});
  const e = told[type] || (told[type] = { t: -1e9, n: 0 });
  if (t - e.t < WORDS_GAP_DAYS * TIME.DAY_SECONDS) return '';
  const line = bank[e.n % bank.length];
  e.t = t; e.n++;
  return line;
}
