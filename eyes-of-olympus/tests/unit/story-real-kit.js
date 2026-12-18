// Shared driver for the campaign tests on the REAL simulation (not a test file itself).
// A grown capital of the last age is made once per test file; each scenario loads it and plays a god of one temper
// through the omens, the Titan and whatever comes after, the way a player would: casting powers and answering omens.
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { TIME } from '../../src/sim/data/ages.js';

export const DAY = TIME.DAY_SECONDS;

let SNAP = null;
/** A fresh copy of the grown last-age capital (seed 7, Zeus, every power known). */
export function capital() {
  if (!SNAP) {
    const base = new Simulation();
    base.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
    base.debug.setAge(5);
    base.debug.unlockAll();
    for (let i = 0; i < 40; i++) base.step(0.25);
    SNAP = base.serialize();
  }
  const sim = new Simulation();
  sim.load(SNAP);
  return sim;
}

export const citizens = (st) => st.people.filter((p) => p.alive && p.civId === 0);
export const titanOf = (st) => st.creatures.find((c) => c.type === 'titan' && c.alive);

/** Watch a run: endings, answers, XP for the ending, console errors. Call done() at the end. */
export function watch(sim) {
  const w = { endings: [], choices: [], endingXp: 0, errors: [] };
  sim.events.on('story:ending', (e) => w.endings.push(e));
  sim.events.on('story:choice', (e) => w.choices.push(e));
  sim.events.on('god:xp', (e) => { if (e.reason === 'ending') w.endingXp += e.amount; });
  const ce = console.error;
  console.error = (...a) => w.errors.push(a.join(' '));
  w.done = () => { console.error = ce; };
  return w;
}

/**
 * Play `days` of the run as a god of the given temper, or until the run ends.
 *   shepherd  answers prayers with the fitting gift, heals and blesses; picks the gentle answer to every omen
 *   tyrant    strikes the city with bolts and terror while it is large; picks the cruel answer
 *   absent    does nothing at all: every omen goes unanswered and is settled by the long silence
 * `titan` names the answer to the Titan's waking ('defend' | 'bind' | 'join' | 'aside'); `parley` the answer when the
 * city kneels ('mercy' | 'none'); `slay` keeps throwing Zeus' own bolt at the Titan while it walks.
 */
export function play(sim, w, { temper, days, titan, parley, slay }) {
  const st = sim.state, tone = { shepherd: 'grace', tyrant: 'wrath' }[temper];
  let next = st.time.t;
  const end = st.time.t + days * DAY;
  while (st.time.t < end && !w.endings.length) {
    if (temper !== 'absent') {
      for (const v of sim.api.storyPending()) {
        let o = null;
        if (v.id === 'titan_wakes' && titan) o = titan;
        else if (v.id === 'titan_parley' && parley) o = parley;
        else o = (v.options.find((x) => x.tone === tone) || v.options[0]).id;
        assert.equal(sim.choose(v.id, o), true, `${v.id}: ${o}`);
      }
    }
    if (st.time.t >= next) {
      next = st.time.t + 4;
      const c = st.civ.center, T = titanOf(st);
      if (slay && T) sim.castPower('sig_zeus', { x: T.x, z: T.z });
      else if (temper === 'shepherd') {
        const pr = st.prayers[0];
        if (pr) sim.castPower({ rain: 'rain', heal: 'heal', food: 'harvest', fire: 'hearth' }[pr.kind] || 'rainbow', { x: pr.x, z: pr.z });
        else sim.castPower(['heal', 'rainbow', 'harvest', 'hearth'][Math.floor(st.time.t / 4) % 4], { x: c.x, z: c.z });
      } else if (temper === 'tyrant') {
        const ps = citizens(st);
        if (ps.length > 250) { const p = ps[Math.floor(st.time.t) % ps.length]; sim.castPower(['lightning', 'terror'][Math.floor(st.time.t / 4) % 2], { x: p.x, z: p.z }); }
      }
    }
    sim.step(0.25);
  }
}

const SCOLDING = /\b(fail(ed|ure|s)?|game over|you lost|defeat(ed)?|shame(ful)?|should have|disappoint\w*|your fault|you let them down|too bad|try again)\b/i;
/** The run ended exactly once, as expected, with one chronicle record, a reward, and words that never scold. */
export function assertEnding(sim, w, id) {
  const st = sim.state;
  assert.deepEqual(w.endings.map((e) => e.endingId), [id], `the run ended as ${id} (got ${w.endings.map((e) => e.endingId)})`);
  assert.equal(st.story.ending, id);
  const recs = st.god.chronicle.filter((r) => r.seed === st.seed);
  assert.equal(recs.length, 1, 'one chronicle record for this people');
  assert.equal(recs[0].ending, id);
  assert.ok(w.endingXp > 0, 'every ending rewards the god');
  const v = w.endings[0].ending;
  for (const text of [v.title, v.subtitle, v.fate, v.kicker, ...v.epilogue]) {
    assert.equal(typeof text, 'string');
    assert.doesNotMatch(text, SCOLDING, `"${text}" reads as a failure`);
    assert.doesNotMatch(text, /\{\w+\}|undefined|NaN/, `"${text}" has an unfilled blank`);
  }
  assert.deepEqual(w.errors, [], 'nothing was logged as an error');
}
