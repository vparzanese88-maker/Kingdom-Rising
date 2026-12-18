// Living world · civil strife flares and settles: a city that riots again and again wearies of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSim, village, run, DAY } from './living-kit.js';
import { living, riotWeariness } from '../../src/sim/living/util.js';

function proudCity(seed = 21) {
  const sim = makeSim({ seed });
  village(sim, { pop: 120, soldiers: 6, food: 6000, houses: 24 });
  sim.state.civ.age = 4;
  run(sim, DAY);
  return sim;
}

test('a riot humbles a proud city the more for the riots before it, and weariness fades with time', () => {
  const sim = proudCity(), st = sim.state, s = st.civ.stats, D = living(st).director;
  assert.equal(riotWeariness(st), 0, 'a city that never rioted is not weary');
  s.hubris = 86;
  assert.equal(sim.debug.spawnThreat('strife').ok, true);
  const drop1 = 86 - s.hubris;
  assert.ok(drop1 >= 18, `first riot humbles by ${drop1}`);
  assert.ok(Math.abs(riotWeariness(st) - 1) < 1e-9, 'one riot, freshly remembered');
  s.hubris = 86;
  assert.equal(sim.debug.spawnThreat('strife').ok, true);
  const drop2 = 86 - s.hubris;
  // 18 for any riot, 9 more per remembered riot, 8 more when a faction went into exile
  assert.ok(drop2 >= 18 + 9 * 0.99, `a second riot humbles more (${drop1} → ${drop2})`);
  const w = riotWeariness(st);
  assert.ok(w > 1.9 && w <= 2, `weariness ${w}`);
  assert.ok(Math.abs(riotWeariness(st, D.riotT + DAY * 30) - w / 2) < 1e-9, 'half of it is gone after thirty days');
});

test('after a riot, pride grows back slowly', () => {
  const grow = (rioted) => {
    const sim = proudCity(33), st = sim.state, D = living(st).director;
    st.civ.stats.hubris = 50;
    if (rioted) { D.riots = 1; D.riotT = st.time.t; }
    run(sim, DAY * 3);
    return st.civ.stats.hubris - 50;
  };
  const calm = grow(false), after = grow(true);
  assert.ok(calm > 1, `an absent god's prosperous city grows proud (${calm.toFixed(1)} in three days)`);
  assert.ok(after < calm * 0.6, `but slower just after a riot (${after.toFixed(1)} vs ${calm.toFixed(1)})`);
});
