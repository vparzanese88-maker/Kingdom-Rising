// Fix 9 (form stutter): the clocks and smoothers under the descended forms' motion. Each test fails on the code before
// the fix; the old values are in the comments.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { follow1, springTo, createCameraRig } from '../../src/render/cameraRig.js';
import { followAngle, createFormControl } from '../../src/game/formControl.js';
import { createCameraControl } from '../../src/game/cameraControl.js';
import { createForms } from '../../src/render/beings/forms.js';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { createSimClock } from '../../src/core/loop.js';
import { FORMS } from '../../src/sim/data/forms.js';

const wrapPi = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const jit60 = (seed = 7) => { const r = mulberry(seed); return () => (r() < 0.03 ? 0.0333 : 0.012 + r() * 0.010); };

test('follow1: the lag behind a steadily moving target is v/k at 30, 60, 144 fps and on uneven frames (a plain ease is not)', () => {
  const v = 15, k = 8;
  for (const next of [() => 1 / 30, () => 1 / 60, () => 1 / 144, jit60()]) {
    let t = 0, y = -v / k, ease = -v / k, worst = 0, worstEase = 0;   // settled from the start
    while (t < 3) {
      const dt = next(), a0 = v * t, a1 = v * (t + dt);
      y = follow1(y, a0, a1, k, dt);
      ease += (a1 - ease) * (1 - Math.exp(-k * dt));                 // the old per-frame ease toward the new target
      t += dt;
      if (t > 1.5) { worst = Math.max(worst, Math.abs(a1 - y - v / k)); worstEase = Math.max(worstEase, Math.abs(a1 - ease - v / k)); }
    }
    assert.ok(worst < 1e-6, `follow1 lag error ${worst}`);
    // the plain ease lags v/k − v·dt/2 or so: 0.11 m less at 60 fps, 0.25 m at 30 fps — and it changes every uneven frame
    assert.ok(worstEase > 0.03, `(the ease it replaces is off by ${worstEase.toFixed(3)} m)`);
  }
  assert.equal(follow1(3, 1, 2, 0, 0.1), 3, 'no rate: unchanged');
});

test('followAngle: the camera heading follows a turning body the same way at any frame rate, across ±π', () => {
  const k = 3.4, w = 1.2;                    // the body turns 1.2 rad/s, across the ±π seam several times
  const at = (next) => {
    let t = 0, y = 3.0, h = 3.0;
    while (t < 6) { const dt = Math.min(next(), 6 - t), h1 = wrapPi(h + w * dt); y = followAngle(y, h, h1, k, dt); h = h1; t += dt; }
    return { y, h };
  };
  const ref = at(() => 1 / 60);
  for (const next of [() => 1 / 30, () => 1 / 144, jit60(3)]) {
    const r = at(next);
    assert.ok(Math.abs(wrapPi(r.h - ref.h)) < 1e-9);
    assert.ok(Math.abs(wrapPi(r.y - ref.y)) < 1e-6, `same camera heading at the same moment (${r.y} vs ${ref.y})`);
  }
  assert.ok(Math.abs(wrapPi(ref.h - ref.y) - w / k) < 1e-6, 'it trails the body by ω/k');
});

test('springTo: a critically damped dodge swing — no overshoot, the same pose at the same moment at any frame rate', () => {
  const run = (next) => {
    const o = { y: 0 }, v = { y: 0 }, path = [];
    let t = 0;
    while (t < 1.5) { const dt = Math.min(next(), 1.5 - t); springTo(o, v, 'y', 1.35, 9, dt); t += dt; path.push(o.y); }
    return { y: o.y, max: Math.max(...path) };
  };
  const ref = run(() => 1 / 60);
  for (const next of [() => 1 / 30, () => 1 / 144, jit60(5), () => 0.1]) {
    const r = run(next);
    assert.ok(Math.abs(r.y - ref.y) < 1e-6, `${r.y} vs ${ref.y}`);
    assert.ok(r.max <= 1.35 + 1e-9, 'never past the target');
  }
  assert.ok(ref.y > 1.34, 'there in 1.5 s');
  // half a second in, partway: a swing, not a cut (the old dodge was applied in one frame)
  const o = { y: 0 }, v = { y: 0 };
  for (let i = 0; i < 6; i++) springTo(o, v, 'y', 1.35, 9, 1 / 60);
  assert.ok(o.y > 0.05 && o.y < 0.6, `0.1 s in: ${o.y.toFixed(3)} rad`);
});

// ── the real frame path, for the act aimed by the view and the possessed creature's act ─────────────────────────
function makeGame(speed = 1) {
  const events = new EventBus(), sim = new Simulation(events);
  sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  for (const f of FORMS) sim.state.god.forms[f.id] = true;
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.15, 30000);
  const engine = { camera, quality: { name: 'low' }, scene: new THREE.Scene(), groups: { beings: new THREE.Group() } };
  const keys = { moveX: 0, moveZ: 0, formAction: false };
  const game = { events, sim, mode: 'play', paused: false, speed, realDt: 1 / 60, engine, ui: null, get state() { return sim.state; },
    input: { axis: (n) => keys[n] || 0, isDown: (n) => !!keys[n], wasPressed: (n) => !!keys[n], mouse: { buttons: 0, dx: 0, dy: 0, wheel: 0 }, pad: null },
    settings: { get: (k) => (k === 'cameraSpeed' ? 1 : false) } };
  const rig = createCameraRig(game, engine); engine.cameraRig = rig;
  const cc = createCameraControl(game), ctl = { hover: null, lastForm: null };
  const forms = createFormControl(game, ctl, cc);
  const clock = createSimClock({ maxStep: 0.25, now: () => 0 });
  const frame = (real = 1 / 60) => { game.realDt = real; clock.advance(real, speed, (h) => sim.step(h)); forms.update(real, true); cc.update(real, 'form', null); rig.update(real); };
  return { sim, st: sim.state, camera, rig, forms, ctl, keys, frame, game };
}
const look = (camera) => { const d = new THREE.Vector3(); camera.getWorldDirection(d); return Math.atan2(d.x, d.z); };

test('the act aimed by the view while standing, after orbiting the camera: the body turns to the view, the view stays put', () => {
  const env = makeGame();
  env.ctl.hover = { x: 214, z: 634 };
  assert.ok(env.forms.descend('lion'));
  for (let i = 0; i < 120; i++) env.frame();
  env.rig.rotate(0.6, 0);                                // the player orbits the follow camera (right-drag)
  for (let i = 0; i < 120; i++) env.frame();
  const view = look(env.camera);
  for (let n = 0; n < 3; n++) {
    env.keys.formAction = true; env.frame(); env.keys.formAction = false;
    const h = env.st.god.form.heading;
    // the body snaps to face where the camera looks
    assert.ok(Math.abs(wrapPi(h - view)) < 0.02, `act ${n + 1}: the body faces the view (${h.toFixed(3)} vs ${view.toFixed(3)})`);
    for (let i = 0; i < 240; i++) env.frame();
    // old: the orbit offset was applied twice (the heading snapped to the view AND the camera kept its offset from the
    // heading), so the view swung on by the orbit (34° per act). now: < 1°.
    assert.ok(Math.abs(wrapPi(look(env.camera) - view)) < 0.02, `act ${n + 1}: the view drifted ${(wrapPi(look(env.camera) - view) * 57.3).toFixed(1)}°`);
  }
});

test('a possessed creature at 4× game speed shows its act for the act\'s real duration (it flashed by in a quarter of it)', () => {
  const env = makeGame(4), { sim, st } = env;
  env.game.creatures = null;
  const c0 = st.civ.center;
  const c = sim.api.spawnCreature('minotaur', c0.x + 30, c0.z + 30, { owner: 'god', stance: 'guard', count: 1, scale: 1, silent: true });
  assert.ok(c);
  sim.possess(c.id);
  assert.equal(st.god.form && st.god.form.kind, 'creature');
  for (let i = 0; i < 30; i++) env.frame();
  env.keys.formAction = true; env.frame(); env.keys.formAction = false;
  const f = st.god.form, dur = f.actLeft + 1 / 60;
  assert.ok(dur > 0.2, `the act runs ${dur.toFixed(2)} s`);
  let shown = 0;
  for (let i = 0; i < 240; i++) { env.frame(); if (c.anim === 'attack' || c.anim === 'cast') shown += 1 / 60; }
  // old: d.animT was set in SIM seconds (0.8 × the act), so at 4× the act showed 0.2 × its real length. now ≈ all of it.
  assert.ok(shown > dur * 0.8 && shown < dur + 0.1, `shown ${shown.toFixed(2)} s of a ${dur.toFixed(2)} s act`);
});

test('the drawn animal body faces where it goes while turning, and leans by the turn rate, the same at 30, 60 and 144 fps', () => {
  // beings/forms.js eased the drawn heading with angDiff's arguments swapped (angDiff(a, b) is b − a): any turn of the
  // body pushed the drawn heading the other way, more each frame, so a turning body spun and twitched off its course.
  // And the lean used the heading error left after easing divided by dt, which changed with the frame rate.
  const w = 0.8;                                      // the body turns at 0.8 rad/s
  const at = (fps) => {
    const env = makeGame();
    env.ctl.hover = { x: 214, z: 634 };
    assert.ok(env.forms.descend('horse'));
    const group = new THREE.Group(), drawn = createForms(env.game, group);
    const f = env.st.god.form;
    let worst = 0;
    for (let t = 0; t < 2; t += 1 / fps) {
      f.heading = wrapPi(f.heading + w / fps); drawn.update(1 / fps);
      if (t > 0.5) worst = Math.max(worst, Math.abs(wrapPi(drawn.object().rotation.y - f.heading)));
    }
    return { lean: drawn.rigCtx().turn, worst, trail: wrapPi(f.heading - drawn.object().rotation.y) };
  };
  const r30 = at(30), r60 = at(60), r144 = at(144);
  for (const r of [r30, r60, r144]) {
    // old: the drawn heading 2.4–2.9 rad off the body's after 2 s. now: it trails by ω/20 = 0.04 rad at every rate.
    assert.ok(r.worst < 0.05, `the drawn body is ${r.worst.toFixed(3)} rad off its heading`);
    assert.ok(Math.abs(r.trail - w / 20) < 1e-3, `it trails by ${r.trail.toFixed(4)} rad`);
    // old lean: 0.058 / 0.089 / 0.036 at 30 / 60 / 144 fps. now 0.165 · ω = 0.132 at each.
    assert.ok(Math.abs(r.lean - 0.165 * w) < 0.005, `lean ${r.lean.toFixed(3)}`);
  }
});
