// Unsaved progress (src/game/progress.js, behind game.hasUnsavedProgress()): a load asks first only when the world
// in play changed since it was last saved, loaded or begun.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createProgressTracker, UNSAVED_ACTS, UNSAVED_GRACE } from '../../src/game/progress.js';

test('a world just begun, loaded or saved has nothing to lose; time passing or an act of the god does', () => {
  const p = createProgressTracker();
  const st = { time: { t: 100 } };
  assert.equal(p.unsaved(st), true, 'never marked');
  p.mark(st);
  assert.equal(p.unsaved(st), false);
  st.time.t += UNSAVED_GRACE - 1;
  assert.equal(p.unsaved(st), false, 'a moment of watching is not progress');
  st.time.t += 2;
  assert.equal(p.unsaved(st), true, 'the world moved on');
  p.mark(st);
  p.act();
  assert.equal(p.unsaved(st), true, 'a cast while paused counts');
  assert.equal(p.unsaved({ time: { t: 0 } }), true, 'another world than the one marked');
  assert.equal(p.unsaved(null), false);
});

test('a save marks the world as it was when serialised, not when the write finished', () => {
  const p = createProgressTracker();
  const st = { time: { t: 50 } };
  const t0 = st.time.t, n0 = p.acts;
  p.act();                         // the god acts while the write is in flight
  st.time.t += 3;
  p.mark(st, t0, n0);              // the write lands
  assert.equal(p.unsaved(st), true, 'the act after serialising is not in the save');
});

test('the counted acts are the god\'s own verbs', () => {
  for (const e of ['power:cast', 'building:ordained', 'building:raised', 'road:ordained', 'council:weights', 'form:changed']) assert.ok(UNSAVED_ACTS.includes(e), e);
});
