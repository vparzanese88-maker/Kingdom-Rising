// Fix 7 (shell 8) U4: the god's animal body moves in real time at any frame rate. At ~0.6 fps the eagle (34 m/s on the
// wing) used to cover ~30 m in 8 real seconds, because every frame was clamped to 0.1 s; a long frame is now walked in
// slices (each still sub-stepped with its terrain checks), up to two seconds a frame (0.5 fps). Real Simulation, real form control.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../../src/core/events.js';
import { Simulation } from '../../src/sim/sim.js';
import { heightAt } from '../../src/sim/world.js';
import { createFormControl, formFrameDt, FORM_MAX_DT, FORM_SLICE } from '../../src/game/formControl.js';

function rig(formId, x = 0, z = 200, seed = 4242) {
  const sim = new Simulation(new EventBus());
  sim.newGame({ seed, godId: 'zeus', peopleId: 'pedioi' });
  sim.state.god.aspects.many_forms = 1;
  const res = sim.descend(formId, x, z);
  assert.equal(res.ok, true, `descend ${formId}: ${res.reason || ''}`);
  const keys = { moveZ: 1, moveX: 0, sprint: true, action: false };
  const game = {
    sim, mode: 'play', realDt: 0, engine: null, ui: null,
    get state() { return sim.state; },
    input: { axis: (a) => keys[a] || 0, isDown: (a) => !!keys[a], wasPressed: (a) => (a === 'formAction' ? keys.action : false) },
  };
  // the camera looks north (+z): "forward" is +z
  const camera = { right: { x: -1, z: 0 }, fwd: { x: 0, z: 1 } };
  const fc = createFormControl(game, {}, camera);
  /** Play `seconds` of real time at `fps` frames a second, the way Game.frame hands time out (rdt ≤ 0.1, realDt raw). */
  const play = (seconds, fps) => {
    const real = 1 / fps;
    for (let t = 0; t < seconds - 1e-9; t += real) { game.realDt = real; fc.update(Math.min(0.1, real), true); }
  };
  return { sim, game, fc, keys, play, at: () => ({ x: sim.state.god.form.x, z: sim.state.god.form.z }) };
}
const dist = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);

test('formFrameDt: the frame’s real length, never less than rdt, at most two seconds', () => {
  assert.equal(formFrameDt(0.016, 0.016), 0.016);
  assert.equal(formFrameDt(0.1, 1.6), 1.6);
  assert.equal(formFrameDt(0.1, 12), FORM_MAX_DT, 'a long stall does not fling the body');
  assert.equal(formFrameDt(0.1, undefined), 0.1, 'no frame clock (tests, tools): rdt as before');
  assert.equal(formFrameDt(0.1, NaN), 0.1);
  assert.equal(formFrameDt(0.05, 0), 0.05);
  assert.equal(FORM_SLICE, 0.1);
});

test('the eagle covers the same ground in 8 real seconds at 0.6 fps as at 60 fps', () => {
  const fast = rig('eagle'), slow = rig('eagle');
  const a0 = fast.at(), b0 = slow.at();
  fast.play(8, 60);
  slow.play(8, 0.625);                                  // five frames of 1.6 s
  const dFast = dist(a0, fast.at()), dSlow = dist(b0, slow.at());
  assert.ok(dFast > 150, `the eagle flies far in 8 s at 60 fps: ${dFast.toFixed(1)} m`);
  assert.ok(dSlow > 0.85 * dFast && dSlow < 1.15 * dFast, `at 0.6 fps it covers ${dSlow.toFixed(1)} m against ${dFast.toFixed(1)} m (was ~30 m)`);
});

test('a walking form keeps its pace too, and stays on the ground (terrain checked in every slice)', () => {
  const fast = rig('horse', 40, 260), slow = rig('horse', 40, 260);
  const a0 = fast.at(), b0 = slow.at();
  fast.play(4, 60);
  slow.play(4, 1);                                      // four frames of 1 s
  const dFast = dist(a0, fast.at()), dSlow = dist(b0, slow.at());
  assert.ok(dFast > 20, `the horse runs in 4 s: ${dFast.toFixed(1)} m`);
  assert.ok(dSlow > 0.8 * dFast && dSlow < 1.2 * dFast, `at 1 fps it covers ${dSlow.toFixed(1)} m against ${dFast.toFixed(1)} m`);
  const f = slow.sim.state.god.form, w = slow.sim.state.world;
  const ground = heightAt(w, f.x, f.z);
  if (!f.swim) assert.ok(f.y >= ground - 0.5 && f.y < ground + 3, `on the ground: y ${f.y} ground ${ground}`);
});

test('one long frame: sliced into steps of at most FORM_SLICE, the act pressed only once, nothing past the cap', () => {
  const r = rig('eagle');
  const calls = [];
  const step = r.sim.stepForm.bind(r.sim);
  r.sim.stepForm = (dt, inp) => { calls.push({ dt, action: inp.action }); return step(dt, inp); };
  r.keys.action = true;
  r.game.realDt = 1.6; r.fc.update(0.1, true);
  let total = calls.reduce((s, c) => s + c.dt, 0);
  assert.ok(Math.abs(total - 1.6) < 1e-9, `the whole 1.6 s frame is walked: ${total}`);
  assert.ok(calls.every((c) => c.dt <= FORM_SLICE + 1e-9), 'every slice ≤ FORM_SLICE');
  assert.equal(calls.filter((c) => c.action).length, 1, 'the act is pressed once, not once per slice');
  calls.length = 0;
  r.game.realDt = 9; r.fc.update(0.1, true);          // a stall of nine seconds
  total = calls.reduce((s, c) => s + c.dt, 0);
  assert.ok(Math.abs(total - FORM_MAX_DT) < 1e-9, `a stall moves the body at most FORM_MAX_DT: ${total}`);
  calls.length = 0; r.keys.action = false;
  r.game.realDt = 1 / 60; r.fc.update(1 / 60, true);
  assert.equal(calls.length, 1, 'a normal frame is one call, as before');
});

test('leaving the body part-way through a long frame stops the slices', () => {
  const r = rig('eagle');
  let n = 0;
  const step = r.sim.stepForm.bind(r.sim);
  r.sim.stepForm = (dt, inp) => { n++; step(dt, inp); if (n === 2) r.sim.ascend(); };
  r.game.realDt = 1; r.fc.update(0.1, true);
  assert.equal(n, 2);
  assert.equal(r.sim.state.god.form, null);
});
