// THE CAMPAIGN on the REAL simulation, part 2: siding with the Titan. When the city kneels the god may spare it
// (the Two Thrones) or let the Titan finish it (the Elder Dawn). Both are endings, and both are wins.
import test from 'node:test';
import assert from 'node:assert/strict';
import { capital, watch, play, assertEnding, citizens } from './story-real-kit.js';

test('sided with the Titan, and the kneeling city spared: Titanomachy, the Two Thrones', () => {
  const sim = capital(), st = sim.state, w = watch(sim);
  try {
    play(sim, w, { temper: 'shepherd', days: 1 });
    assert.ok(sim.debug.story.trigger('titan_wakes'));
    play(sim, w, { temper: 'shepherd', days: 20, titan: 'join', parley: 'mercy' });
    assert.equal(st.story.flags.sided, true);
    assert.ok(w.choices.some((c) => c.beatId === 'titan_parley' && c.optionId === 'mercy'), 'the city knelt and was spared');
    assert.equal(st.story.titan.state, 'spared');
    assertEnding(sim, w, 'titan_pact');
    assert.ok(citizens(st).length > 50, 'the city lives beneath two thrones');
  } finally { w.done(); }
});

test('sided with the Titan, and no mercy: Titanomachy, the Elder Dawn', () => {
  const sim = capital(), st = sim.state, w = watch(sim);
  try {
    play(sim, w, { temper: 'tyrant', days: 1 });
    assert.ok(sim.debug.story.trigger('titan_wakes'));
    play(sim, w, { temper: 'tyrant', days: 30, titan: 'join', parley: 'none' });
    assert.ok(w.choices.some((c) => c.beatId === 'titan_parley' && c.optionId === 'none'));
    assertEnding(sim, w, 'titanomachy');
  } finally { w.done(); }
});
