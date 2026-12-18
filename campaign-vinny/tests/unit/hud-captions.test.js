// ui: the caption log (Settings → Captions) never floods the screen: repeats count up, constant sounds are
// rate-limited, at most three lines show, and lines expire.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCaptionLog, impactCaption } from '../../src/ui/services/captions.js';

test('a repeated sound counts up on its own line instead of adding lines', () => {
  const log = createCaptionLog();
  assert.ok(log.push('Thunder', 0));
  for (let t = 1000; t <= 3000; t += 1000) log.push('Thunder', t);
  const lines = log.lines(3000);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].count, 4);
  assert.equal(log.push('Thunder', 3100).count, 4, 'a burst within a moment is one sound');
});

test('at most three lines, the oldest giving way, and every line expires', () => {
  const log = createCaptionLog();
  ['A gryphon screams', 'The sea surges', 'War horn', 'A bell tolls'].forEach((t, i) => log.push(t, i * 10));
  assert.deepEqual(log.lines(50).map((l) => l.text), ['The sea surges', 'War horn', 'A bell tolls']);
  assert.equal(log.lines(10000).length, 0);
});

test('the same sound after its line is gone waits a few seconds; constant sounds wait longer', () => {
  const log = createCaptionLog();
  log.push('Harpies shriek', 0);
  assert.equal(log.lines(3500).length, 0);
  assert.equal(log.push('Harpies shriek', 3600), null, 'held back: it was just captioned');
  assert.ok(log.push('Harpies shriek', 4100));
  log.push('Footsteps', 0);
  assert.equal(log.push('Footsteps', 6000), null);
  assert.equal(log.push('Footsteps', 11000), null);
  assert.ok(log.push('Footsteps', 12500));
  assert.equal(log.push('', 0), null);
});

test('impacts are captioned by kind; footfalls, charges, arrows and bolts are not', () => {
  assert.equal(impactCaption({ kind: 'step', minor: true }), '');
  assert.equal(impactCaption({ kind: 'charge', minor: true }), '');
  assert.equal(impactCaption({ kind: 'arrow', minor: true }), '');
  assert.equal(impactCaption({ kind: 'bolt' }), '', 'the lightning event already captions a bolt');
  assert.equal(impactCaption({ kind: 'meteor' }), 'a star strikes the earth');
  assert.equal(impactCaption({ kind: 'boulder' }), 'a boulder crashes down');
  assert.equal(impactCaption({ kind: 'fall' }), 'a giant falls with a crash');
  assert.equal(impactCaption({ kind: 'something-new' }), 'a heavy impact');
  assert.equal(impactCaption(null), '');
});
