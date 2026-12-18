// THE TITAN — the elder power under the sacred mountain. The story wakes it when the Aetherion is completed
// (or the final age has run long enough), follows its march on the capital and notices its fall.
//   story.titan = { state: 'asleep'|'awake'|'fallen'|'spared', id: creatureId|null, wakeT, wakePop, abstract, fallT?,
//                   slain? (killed), byGod? (killed by the god's own hand), unmade? (banished at a word), weary? (turned back),
//                   wakeStand, wakeHousing (the city as it found it), homeX/homeZ (where it rose), cityT (first in the city),
//                   leaveT (turned back toward the mountain) }
// A Titan no one is fighting does not stall in the ruins: glutted on its share of the city (beasts/rampage.js), or left
// alone inside it for LINGER_DAYS, it turns and walks back to the mountain (creature data.leave) and goes under it.
// However the Titan leaves the world — slain by anyone, banished from any entry point, worn out — the trial is over
// ('fallen') and the campaign goes on to its ending; a god who sided with it and then removes it has changed sides.
// The creature itself belongs to the beasts module: spawnCreature('titan', x, z, {owner:'titan', stance:'ravage'}), with
// data.trial = true: the Titan of the finale endures (beasts/elder.js: sixty thousand hit points, hardens against a blow
// repeated, girds itself in stone at two thirds and one third, and is banished or possessed only once worn to a quarter —
// nothing in it is measured by the clock).
// If that module is missing the trial is resolved "abstractly" after a few days so the campaign can never deadlock.
// Events emitted: 'story:titan' {phase: 'wake'|'fall'|'spared', x, z, id}
import { num, DAY } from './context.js';
import { heightAt } from '../world.js';
import { glutted } from '../beasts/rampage.js';

const ABSTRACT_DAYS = 3;     // no creature in the world: the trial is decided off-stage after this long
const WEARY_DAYS = 24;       // a Titan that can neither win nor be beaten turns back to the mountain
export const LINGER_DAYS = 3;  // a Titan left alone in the city this long (no one fighting it) has made its point and turns back
const LEAVE_DAYS = 4;        // … and is gone under the mountain once it gets there, or after this long on the road at most
const HOME_R = 90;           // metres from where it rose that count as 'back at the mountain'
const SIDED_WEARY_DAYS = 40; // even with the god beside it: a city it cannot break in this long has earned its walls
const BROKEN_HP = 0.6;       // without the god at its side, a Titan worn below this share of its strength …
const BROKEN_DAYS = 4;       // … after this many days of siege turns back while the city still stands — unless the god is
                             //   fighting it (struck it within the last day: creature data.godT), when the fight goes on to its end

/** Open the mountain. Safe to call more than once. */
export function wakeTitan(c) {
  const T = c.story.titan;
  if (T.state !== 'asleep') return;
  const st = c.state, world = st.world, peak = world.peak || { x: 0, z: 0 }, ctr = c.center;
  // step off the summit toward the city until there is ground a giant can stand on
  let dx = ctr.x - peak.x, dz = ctr.z - peak.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
  let x = peak.x, z = peak.z;
  for (let s = 120; s <= 360; s += 60) {
    const px = peak.x + dx * Math.min(s, d * 0.5), pz = peak.z + dz * Math.min(s, d * 0.5);
    x = px; z = pz;
    if (heightAt(world, px, pz) > num(world.seaLevel) + 2) break;
  }
  let cr = null;
  const api = c.sim.api;
  if (api.spawnCreature) { try { cr = api.spawnCreature('titan', x, z, { owner: 'titan', stance: 'ravage', data: { marchX: ctr.x, marchZ: ctr.z, trial: true } }) || null; } catch (e) { cr = null; } }
  T.state = 'awake'; T.id = cr ? cr.id : null; T.abstract = !cr; T.wakeT = c.t; T.wakePop = c.pop; T.slain = false;
  // the city as the Titan found it (endings.js measures what is left against it) and where it will go back to
  T.wakeStand = standingOf(st); T.wakeHousing = num(st.civ.stats && st.civ.stats.housing);
  T.homeX = x; T.homeZ = z; T.cityT = null; T.leaveT = null;
  c.hazard('quake', peak.x, peak.z, { r: 420, dur: 40, power: 0.8, source: 'titan' });
  c.weather('ash', 2);
  c.faithFear(0, 12);
  c.sim.events.emit('story:titan', { phase: 'wake', x, z, id: T.id });
}

/** The city's standing buildings (not ruins). */
export function standingOf(st) {
  let n = 0;
  const B = st.buildings || [];
  for (let i = 0; i < B.length; i++) { const b = B[i]; if (b && b.civId === 0 && b.status !== 'ruin' && b.type !== 'ruin') n++; }
  return n;
}

/**
 * Send the Titan back toward its mountain (its creature walks there: beasts/ai.js reads data.leave). Logged once.
 * `why`: 'glutted' (it has broken its share of the city) · 'linger' (left alone in the ruins) · 'weary' · 'broken'.
 */
function turnBack(c, cr, why) {
  const T = c.story.titan;
  if (T.leaveT != null) return;
  T.leaveT = c.t;
  const hx = Number.isFinite(T.homeX) ? T.homeX : num(c.state.world.peak && c.state.world.peak.x), hz = Number.isFinite(T.homeZ) ? T.homeZ : num(c.state.world.peak && c.state.world.peak.z);
  const d = cr.data || (cr.data = {});
  d.leave = { x: hx, z: hz }; d.marchX = undefined; d.marchZ = undefined; d.think = 0;
  c.log(why === 'broken' ? 'The Titan, bleeding stone, turns its back on the walls and limps toward the mountain.'
    : why === 'weary' ? 'The Titan stands a long while among the walls it could not break, then turns back toward the mountain.'
    : 'The Titan has broken what it came to break. It turns from the city and walks back toward the mountain.', 'divine', cr.x, cr.z);
}

/** The god stays the Titan's hand: it stops ravaging and stands guard as the god's own. */
export function spareCity(c) {
  const T = c.story.titan, cr = c.titan();
  if (cr && cr.alive) { cr.owner = 'god'; cr.stance = 'guard'; cr.target = null; }
  T.state = 'spared';
  c.sim.events.emit('story:titan', { phase: 'spared', x: cr ? cr.x : 0, z: cr ? cr.z : 0, id: T.id });
}

/** Once per story tick while the run is live. */
export function updateTitan(c) {
  const T = c.story.titan;
  if (T.state !== 'awake') return;
  const cr = c.titan(), awakeDays = (c.t - T.wakeT) / DAY;
  let fallen = false, home = false;
  if (cr && cr.alive) {
    // with the god at its side its ruin is the god's will, and unbounded (beasts/rampage.js)
    const d = cr.data || (cr.data = {});
    d.unbound = !!c.flags.sided;
    if (c.flags.sided && d.leave) { d.leave = null; T.leaveT = null; }
  }
  if (T.abstract) fallen = awakeDays >= ABSTRACT_DAYS && !c.flags.sided;
  else if (T.slain || !cr || !cr.alive) fallen = true;
  else if (c.flags.sided) {
    if (awakeDays >= SIDED_WEARY_DAYS) home = true;
  } else {
    const fighting = c.t - num(cr.data && cr.data.godT, -1e9) < DAY * 0.5;
    const inCity = Math.hypot(num(cr.x) - c.center.x, num(cr.z) - c.center.z) < num(c.state.civ.radius, 80) + 40;
    if (inCity && T.cityT == null) T.cityT = c.t;
    if (T.leaveT == null) {
      // it goes back to its mountain: glutted on the city's share it may break, left alone in the city for days,
      // worn down by the defenders, or at a stalemate — and that too is a victory for those still standing
      if (awakeDays >= WEARY_DAYS) turnBack(c, cr, 'weary');
      else if (glutted(c.sim, cr)) turnBack(c, cr, 'glutted');
      else if (T.cityT != null && !fighting && (c.t - T.cityT) / DAY >= LINGER_DAYS) turnBack(c, cr, 'linger');
      else if (awakeDays >= BROKEN_DAYS && cr.hp < cr.maxHp * BROKEN_HP && c.pop > 0 && !fighting) turnBack(c, cr, 'broken');
    }
    if (T.leaveT != null) {
      const hx = num(T.homeX, cr.x), hz = num(T.homeZ, cr.z);
      if (Math.hypot(cr.x - hx, cr.z - hz) < HOME_R || (c.t - T.leaveT) / DAY >= LEAVE_DAYS) home = true;
    }
  }
  if (home) {
    // back under the mountain
    T.weary = true; fallen = true;
    const api = c.sim.api;
    if (api.banishCreature) { try { api.banishCreature(cr); } catch (e) { cr.alive = false; } } else { cr.alive = false; cr.deadT = c.t; cr.anim = 'die'; }
  }
  if (fallen) {
    T.state = 'fallen'; T.fallT = c.t;
    // (when it was killed in the world, the beasts module has already told of the fall)
    const line = T.weary ? 'The mountain closes over the Titan. It will sleep another age.' : T.unmade ? 'The Titan is unmade at a word, and the dark under the mountain takes it back.' : T.slain ? '' : 'The Titan has fallen.';
    if (line) c.log(line, 'divine');
    c.sim.events.emit('story:titan', { phase: 'fall', x: cr ? cr.x : 0, z: cr ? cr.z : 0, id: T.id });
  }
}
