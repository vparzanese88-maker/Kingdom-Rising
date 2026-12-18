// story ui: the narration backlog collapses when the world outruns the reader (16x speed, a fast-forward):
// at most two cards wait, stale cards are skipped, and the card on screen gives way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBacklog, BACKLOG } from '../../src/ui/story/backlog.js';

test('at most two cards wait; older ones are counted as sent to the Chronicle', () => {
  const b = createBacklog();
  for (let i = 0; i < 17; i++) b.push({ id: i }, i * 10);
  assert.equal(b.queue.length, BACKLOG.MAX_WAITING);
  assert.deepEqual(b.queue.map((c) => c.id), [15, 16], 'the newest cards wait');
  assert.equal(b.takeDropped(), 15);
  assert.equal(b.takeDropped(), 0, 'the count is handed over once');
});

test('a stale waiting card is skipped when its turn comes, but the newest always shows', () => {
  const b = createBacklog();
  b.push({ id: 'year1' }, 0);
  b.push({ id: 'year6' }, 5000);
  assert.equal(b.next(5010).id, 'year6');
  assert.equal(b.takeDropped(), 1);
  b.push({ id: 'old' }, 0);
  assert.equal(b.next(99999).id, 'old', 'alone, even an old card is shown (briefly)');
  assert.equal(b.next(99999), null);
});

test('the card on screen gives way to a backlog and to the passing of time, never below a glance', () => {
  const b = createBacklog();
  const card = { t: 100 };
  assert.equal(b.allowance(card, 1, 12, 110), 12, 'nothing waiting: the full reading time');
  b.push({}, 110);
  assert.equal(b.allowance(card, 1, 12, 110), BACKLOG.HURRY_ONE - 1);
  b.push({}, 111);
  assert.equal(b.allowance(card, 1, 12, 111), BACKLOG.HURRY_MORE - 1);
  b.clear();
  // a Year-1 card still up years later (a fast-forward ran on) leaves after a short glance
  assert.equal(b.allowance(card, 0.5, 12, 100 + 5 * 960), BACKLOG.MIN_SHOW - 0.5);
  assert.equal(b.allowance(card, 5, 12, 100 + 5 * 960), 0);
});

test('fast play: cards arriving every few real seconds at 16x never build a queue longer than two', () => {
  const b = createBacklog();
  let cur = null, shown = 0, left = 0, maxQ = 0, shownCount = 0;
  const dt = 0.1;
  for (let step = 0, t = 0; step < 3000; step++, t += dt * 16) {
    if (step % 30 === 0) b.push({ id: step }, t);           // a beat every 3 real seconds
    if (!cur) { cur = b.next(t); if (cur) { shown = 0; left = 10; shownCount++; } }
    else {
      shown += dt; left -= dt;
      left = Math.min(left, b.allowance(cur, shown, left, t));
      if (left <= 0) cur = null;
    }
    maxQ = Math.max(maxQ, b.queue.length);
  }
  assert.ok(maxQ <= BACKLOG.MAX_WAITING);
  assert.ok(shownCount >= 40, `cards keep flowing (${shownCount} shown)`);
});
