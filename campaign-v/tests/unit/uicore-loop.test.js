// The frame loop's pure helpers: the simulation clock (rate holding without spiralling) and save sanity checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimClock, isSnapshotLoadable, describeLoadFailure, MAX_REAL_FRAME } from '../../src/core/loop.js';

const run = (clock, frames, real, speed, cost = 0, t = { now: 0 }) => {
  let sim = 0, steps = 0, maxH = 0;
  for (let i = 0; i < frames; i++) sim += clock.advance(real, speed, (h) => { steps++; maxH = Math.max(maxH, h); t.now += cost; });
  return { sim, steps, maxH };
};

test('sim clock: every speed holds its rate at 60, 30 and 10 fps', () => {
  for (const speed of [1, 2, 4, 8, 16]) for (const fps of [60, 30, 10]) {
    const clock = createSimClock({ maxStep: 0.25, now: () => 0 });
    const frames = fps * 10, r = run(clock, frames, 1 / fps, speed);
    assert.ok(Math.abs(r.sim - 10 * speed) < 1e-6, `speed ${speed} at ${fps} fps simulated ${r.sim}`);
    assert.ok(r.maxH <= 0.25 + 1e-9, 'no step exceeds MAX_STEP');
  }
});

test('sim clock: at 16× a 60 fps frame takes few steps and a 4 fps frame at most the cap', () => {
  const a = run(createSimClock({ now: () => 0 }), 60, 1 / 60, 16);
  assert.ok(a.steps <= 60 * 3, `60 fps used ${a.steps} steps`);
  const b = run(createSimClock({ now: () => 0 }), 4, 0.25, 16);
  assert.equal(b.steps, 4 * 16);
  assert.ok(Math.abs(b.sim - 16) < 1e-6);
});

test('sim clock: frames slower than 4 fps slow the world instead of piling up', () => {
  const clock = createSimClock({ now: () => 0 });
  const r = run(clock, 10, 1.0, 16);                       // ten one-second frames
  assert.ok(Math.abs(r.sim - 10 * MAX_REAL_FRAME * 16) < 1e-6);
  assert.equal(clock.debt, 0);
});

test('sim clock: an expensive simulation never spirals — debt stays bounded and each frame stays inside its budget', () => {
  const t = { now: 0 };
  const clock = createSimClock({ budgetMs: 20, now: () => t.now });
  let worst = 0;
  for (let i = 0; i < 500; i++) {
    const before = t.now;
    clock.advance(1 / 30, 16, () => { t.now += 15; });     // each step costs 15 ms: the machine cannot keep 16×
    worst = Math.max(worst, t.now - before);
    assert.ok(clock.debt <= MAX_REAL_FRAME * 16 + 1e-9, 'debt is capped');
  }
  assert.ok(worst <= 20 + 15 + 1e-9, `a frame spent ${worst} ms in the sim`);
});

test('sim clock: reset forgets the debt; zero or negative time does nothing', () => {
  const t = { now: 0 };
  const clock = createSimClock({ budgetMs: 1, now: () => t.now });
  clock.advance(0.25, 16, () => { t.now += 5; });
  assert.ok(clock.debt > 0);
  clock.reset();
  assert.equal(clock.debt, 0);
  let called = 0;
  assert.equal(clock.advance(0, 4, () => called++), 0);
  assert.equal(clock.advance(-1, 4, () => called++), 0);
  assert.equal(clock.advance(0.016, 0, () => called++), 0);
  assert.equal(called, 0);
});

test('snapshot check: accepts a real one, names newer and damaged ones', () => {
  const good = { v: 1, world: { seed: 7 }, rest: { god: {}, civ: {}, time: {}, people: [], buildings: [] } };
  assert.deepEqual(isSnapshotLoadable(good, 1), { ok: true });
  assert.equal(isSnapshotLoadable({ ...good, v: 2 }, 1).reason, 'newer');
  assert.equal(isSnapshotLoadable(null, 1).reason, 'damaged');
  assert.equal(isSnapshotLoadable({ world: {}, rest: {} }, 1).reason, 'damaged');
  assert.equal(isSnapshotLoadable({ ...good, rest: { ...good.rest, people: 'x' } }, 1).reason, 'damaged');
  assert.equal(isSnapshotLoadable({ ...good, world: { seed: 'abc' } }, 1).reason, 'damaged');
  assert.equal(isSnapshotLoadable({ ...good, v: undefined }, 1).ok, true, 'a save without a version is tried');
});

test('load failure sentences are friendly and name the slot', () => {
  assert.match(describeLoadFailure('newer', 'Slot 3'), /^Slot 3 .*newer version/);
  assert.match(describeLoadFailure('damaged', 'Autosave'), /^Autosave is damaged/);
  assert.match(describeLoadFailure('whatever'), /^That save/);
});
