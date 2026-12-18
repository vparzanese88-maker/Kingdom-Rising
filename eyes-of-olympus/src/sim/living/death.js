// LIVING WORLD — CIVILIZATION DEATH: keeps a rolling tally of how the player's people die (and whether the god did
// it), and decides when the civilization is over: nobody left alive, or too few to ever recover (fewer than two fertile
// adults of opposite sex and no children). Then civ.alive = false and 'civ:died' {cause, byGod} fires exactly once.
// Failure is permanent for the civilization — never for the god.
//
// A people turned wholly into other shapes (Gorgon's Gaze, Metamorphosis) is not dead: it is HELD — in stone, in
// bark, in hide — for as long as it takes, until the god gives it back its shape or lets it go ('civ:held'). Mortals in
// other shapes also count toward a remnant's hope for census.HELD_DAYS, so a half-petrified village is not given up.
//
// sim.api:  civSummary() → {name, people, age, years, peakPop, fate, held, stone (held mostly in stone)}
//           letShapedGo({byGod?=true, silent?}) → {ok, reason?}   the god lets a held people go: the civilization ends (cause 'stone')
import { AGES, TIME } from '../data/ages.js';
import { PEOPLE_BY_ID } from '../data/peoples.js';
import { living, DAY, num } from './util.js';
import { log, setMod } from './compat.js';
import { census, staleCensus } from './census.js';

const RECENT = 240;               // deaths remembered for attribution
const FATES = {
  plague: 'carried off by plague', starvation: 'starved', hunger: 'starved', famine: 'starved', battle: 'fell to the spears of its enemies', raid: 'fell to raiders',
  beast: 'was devoured by beasts', cold: 'froze in a winter without end', strife: 'tore itself apart', exodus: 'scattered in terror', fire: 'burned',
  flood: 'drowned', stone: 'was left in stone by its god', drowned: 'drowned', quake: 'was buried by the shaking earth', age: 'grew old and was not replaced', creature: 'was destroyed by monsters',
};

function tally(L) {
  // dominant cause and the god's share among the remembered deaths and departures
  const D = L.deaths, counts = {}, t = D.recent.length ? D.recent[D.recent.length - 1].t : 0;
  let god = 0, n = 0;
  for (let i = D.recent.length - 1; i >= 0; i--) {
    const r = D.recent[i];
    if (t - r.t > DAY * 12 && n >= 20) break;
    counts[r.cause] = (counts[r.cause] || 0) + 1; n++;
    if (r.byGod) god++;
  }
  let cause = 'unknown', best = 0;
  for (const k in counts) if (counts[k] > best) { best = counts[k]; cause = k; }
  return { cause, byGod: n > 0 && god / n > 0.5, n };
}

function fateOf(st, L) {
  const D = L.deaths;
  if (st.civ.alive) {
    if (D.held) return D.heldStone ? 'held in stone' : 'held in other shapes';
    const k = st.civ.stats.pop, peak = Math.max(num(D.peakPop), num(st.civ.stats.peakPop));
    return k < peak * 0.4 ? 'dwindling' : k >= peak * 0.9 ? 'flourishing' : 'enduring';
  }
  if (D.diedByGod) return D.cause === 'exodus' ? 'driven out by its own god' : D.cause === 'stone' ? FATES.stone : 'destroyed by its god';
  return FATES[D.cause] || 'perished';
}

function civSummary(sim) {
  const st = sim.state;
  if (!st) return null;
  const L = living(st), civ = st.civ, people = PEOPLE_BY_ID[civ.peopleId];
  const endDay = L.deaths.died ? num(L.deaths.diedDay, st.time.day) : st.time.day;
  return {
    name: civ.name || 'the nameless people', people: people ? people.name : civ.peopleId, age: civ.age, ageName: AGES[civ.age] ? AGES[civ.age].name : '',
    years: Math.max(0, Math.floor((endDay - num(civ.foundedDay)) / TIME.DAYS_PER_YEAR)), peakPop: Math.max(num(L.deaths.peakPop), num(civ.stats.peakPop)),
    fate: fateOf(st, L), alive: !!civ.alive, held: !!(civ.alive && L.deaths.held), stone: !!(civ.alive && L.deaths.held && L.deaths.heldStone), cause: L.deaths.cause, byGod: !!L.deaths.diedByGod, deaths: L.deaths.total, deathsByGod: L.deaths.byGod,
  };
}

export const deathSystem = {
  id: 'living-death',
  init(sim) {
    sim.api.civSummary = () => civSummary(sim);
    sim.api.letShapedGo = (opts) => {
      const st = sim.state;
      if (!st || !st.civ.alive) return { ok: false, reason: 'There is no people left to let go.' };
      const L = living(st);
      if (!L.deaths.held) return { ok: false, reason: 'They are not held: some of them still walk in their own shape.' };
      finish(sim, L, { cause: 'stone', byGod: !(opts && opts.byGod === false), silent: !!(opts && opts.silent) });
      return { ok: true };
    };
    sim.events.on('person:died', (e) => {
      const st = sim.state, p = e && e.p;
      if (!st || !p || p.civId !== 0) return;
      const D = living(st).deaths, cause = e.cause || p.cause || 'unknown';
      D.recent.push({ t: st.time.t, cause, byGod: !!e.byGod });
      if (D.recent.length > RECENT) D.recent.splice(0, D.recent.length - RECENT);
      D.byCause[cause] = (D.byCause[cause] || 0) + 1;
      D.total++; if (e.byGod) D.byGod++;
      staleCensus(sim);
    });
    // another system may pronounce the end itself (the world's end): take note, never announce it a second time
    sim.events.on('civ:died', (e) => {
      const st = sim.state;
      if (!st) return;
      const D = living(st).deaths;
      if (D.died) return;
      D.died = true; D.cause = (e && e.cause) || 'unknown'; D.diedByGod = !!(e && e.byGod); D.diedDay = st.time.day;
    });
    sim.events.on('civ:exodus', (e) => {
      const st = sim.state;
      if (!st || !e) return;
      const D = living(st).deaths;
      for (let i = 0; i < Math.min(e.count, 60); i++) D.recent.push({ t: st.time.t, cause: 'exodus', byGod: !!e.byGod });
      if (D.recent.length > RECENT) D.recent.splice(0, D.recent.length - RECENT);
    });
  },
  newGame(sim) { living(sim.state); },
  afterLoad(sim) { living(sim.state); },
  step(sim) {
    const st = sim.state, L = living(st), D = L.deaths, t = st.time.t, civ = st.civ;
    if (t < num(D.tickT)) return;
    D.tickT = t + 2;
    if (D.died || !civ.alive) {
      if (!civ.alive && !D.died && D.everPop > 0) finish(sim, L);       // killed off by another system's decree: still record it once
      return;
    }
    const k = census(sim);
    if (k.pop > D.everPop) D.everPop = k.pop;
    if (k.pop > D.peakPop) D.peakPop = k.pop;
    if (D.everPop <= 0) return;                                           // never founded: nothing to mourn
    const fertile = k.fertileM >= 1 && k.fertileF >= 1;
    if (k.pop === 0 && k.inert > 0) { hold(sim, D, k); return; }     // every one of them in another shape: held, not dead
    if (D.held) unhold(sim, D, k);
    if (k.pop === 0) { finish(sim, L); return; }
    // a remnant with no couple and no children is finished — unless newcomers join it within a day and a half, or some
    // of its own, in other shapes for now, may yet be given back
    if (fertile || k.children > 0 || k.held > 0) D.hopelessT = 0;
    else if (!D.hopelessT) D.hopelessT = t;
    else if (t - D.hopelessT > DAY * 1.5) finish(sim, L);
  },
};

/** Every mortal of the people is in another shape: the city waits, held, for the god's word (it does not die). */
function hold(sim, D, k) {
  D.hopelessT = 0;
  D.heldStone = k.stone * 2 >= k.inert;
  if (D.held) return;
  const st = sim.state, civ = st.civ, name = civ.name || 'The city';
  D.held = true; D.heldT = st.time.t;
  log(sim, D.heldStone
    ? `Every one of the people of ${name} stands in stone. They are not dead: they are held, and will wait as long as it takes, until you give them back their shape, or let them go.`
    : `Not one of the people of ${name} walks in their own shape. They are not dead: they are held, until you give them back their shape, or let them go.`, 'story', civ.center.x, civ.center.z);
  sim.events.emit('civ:held', { held: true, count: k.inert, stone: D.heldStone });
}
function unhold(sim, D, k) {
  const st = sim.state, civ = st.civ;
  D.held = false; D.heldT = 0;
  log(sim, `${civ.name || 'The city'} breathes again: ${k.pop === 1 ? 'one of its people walks' : k.pop + ' of its people walk'} in their own shape once more.`, 'story', civ.center.x, civ.center.z);
  sim.events.emit('civ:held', { held: false, count: k.pop, stone: false });
}

function finish(sim, L, over) {
  const st = sim.state, D = L.deaths, civ = st.civ;
  const v = over ? { cause: over.cause, byGod: !!over.byGod, silent: !!over.silent, n: 1 } : tally(L);
  D.held = false;
  D.died = true; D.cause = v.cause; D.diedByGod = v.byGod; D.diedDay = st.time.day;
  civ.alive = false; civ.atWar = false;
  for (const key of ['fear', 'devotion', 'mood', 'hubris']) setMod(st, key, null);
  const name = civ.name || 'The city';
  log(sim, v.cause === 'stone' ? `${name} is no more. ${v.byGod && !v.silent ? 'You let them go, and they' : 'No word came to wake them, and they'} stand where they were changed, and will stand so until the hills wear down.`
    : v.byGod ? `${name} is no more. The last of its people are gone, and it was your hand that ended them.`
    : `${name} is no more. ${v.n ? 'It ' + (FATES[v.cause] || 'perished') + '.' : 'Its people are gone.'} The hearths are cold.`, 'story', civ.center.x, civ.center.z);
  sim.events.emit('civ:died', { cause: v.cause, byGod: v.byGod });
}
