// SOAK on the REAL simulation: a seeded "monkey god" (tests/unit/divine-soak-kit.js) casts random powers at random
// places, descends and steers random forms, possesses and commands creatures, buys aspects, answers omens at random
// and saves and reloads the world at random moments; when its people are gone it walks on to a new civilization.
// Nothing may throw or be logged as an error, no NaN or Infinity may enter the state (except the documented "for ever"
// durations), and the same seed must give the same world.
//
// The unit suite runs a short soak. The full soak (300 days on four seeds, about ten minutes per seed) runs with
//   EOO_SOAK=full node --test tests/unit/divine-soak.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { monkey } from './divine-soak-kit.js';

const FULL = process.env.EOO_SOAK === 'full';
const SEEDS = FULL ? [1, 2, 3, 4] : [1, 2];
const DAYS = FULL ? 300 : 25;

for (const seed of SEEDS) {
  test(`the monkey god, seed ${seed}, ${DAYS} days: nothing throws, nothing is logged, nothing goes non-finite`, { timeout: 0 }, () => {
    const r = monkey({ seed, days: DAYS, saveEvery: FULL ? [8, 40] : [3, 8] });
    assert.deepEqual(r.errors, [], 'nothing was caught and logged');
    assert.deepEqual(r.nonFinite, [], 'no NaN or stray Infinity in the state');
    assert.ok(r.casts > DAYS * 10, `${r.casts} casts`);
    assert.ok(r.descents > 0 && r.possessions > 0 && r.orders > 0, `descents ${r.descents}, possessions ${r.possessions}, orders ${r.orders}`);
    assert.ok(r.saves >= 2, `${r.saves} saves and loads`);
    assert.ok(r.maxHazards < 400 && r.maxCreatures < 400, `bounded: ${r.maxHazards} hazards, ${r.maxCreatures} creatures at most`);
    const s = JSON.parse(r.summary);
    assert.equal(s.endings.length, s.chronicle, 'one chronicle record for every tale told');
    assert.ok(s.level >= 1 && s.level <= 30);
  });
}

test('the same seed and the same monkey give the same world, saves and loads included', { timeout: 0 }, () => {
  const days = FULL ? 60 : 10;
  const a = monkey({ seed: 9, days, saveEvery: [2, 5] }), b = monkey({ seed: 9, days, saveEvery: [2, 5] });
  assert.ok(a.saves >= 1);
  assert.equal(a.summary, b.summary);
});
