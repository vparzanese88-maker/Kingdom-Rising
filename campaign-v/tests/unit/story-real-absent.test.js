// THE CAMPAIGN on the REAL simulation, part 3: the absent god. The god does nothing at all; every omen times out and
// is settled by the long silence; the city meets the Titan with its own machines and outlasts it: The Free City.
import test from 'node:test';
import assert from 'node:assert/strict';
import { capital, watch, play, assertEnding, DAY } from './story-real-kit.js';

test('the absent god: omens fall silent, the Titan wearies and turns back, and the city walks on alone: The Free City', () => {
  const sim = capital(), st = sim.state, w = watch(sim);
  try {
    const asked = new Map(); sim.events.on('story:beat', (e) => { if (e.beat.options && e.beat.options.length) asked.set(e.beat.id, st.time.t); });
    play(sim, w, { temper: 'absent', days: 3 });
    assert.ok(sim.debug.story.trigger('titan_wakes'));
    play(sim, w, { temper: 'absent', days: 40 });
    // every omen put to the god went unanswered and was settled by the silence, in its own time
    assert.ok(w.choices.length >= 2, `${w.choices.length} omens`);
    for (const c of w.choices) {
      assert.equal(c.silent, true, `${c.beatId} was settled by the silence`);
      const t0 = asked.get(c.beatId);
      if (t0 !== undefined) assert.ok(st.time.t - t0 >= DAY, `${c.beatId} waited at least a day for an answer`);
    }
    assert.ok(w.choices.some((c) => c.beatId === 'titan_wakes' && c.optionId === 'aside'));
    assert.equal(st.story.queue.length, 0, 'no omen is left hanging');
    assert.equal(st.story.path, 'absent');
    assert.equal(st.story.titan.state, 'fallen'); assert.ok(!st.story.titan.byGod);
    assertEnding(sim, w, 'free_city');
  } finally { w.done(); }
});
