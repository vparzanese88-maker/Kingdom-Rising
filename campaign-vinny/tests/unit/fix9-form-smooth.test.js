// Fix 9: "the god descending creatures stutter and the camera movement with them is messed up". These tests drive
// the REAL frame path in node, in Game.frame() order: the fixed-step sim clock (createSimClock), formControl.update
// (the body moves in real time through sim.stepForm), cameraControl (the movement basis from last frame's camera),
// cameraRig.update (the follow camera) and the renderers (beings/forms.js for animal forms, creatures.js for a
// possessed creature). Frame times are seeded and uneven: 60 fps with 12–22 ms frames and 3 % of 33 ms hitches.
//
// What was wrong (every threshold below fails on the code before the fix; the old values in the comments were
// measured by this very file run against that code):
//   • the focus eased toward the body with a dt-dependent lag, so every uneven frame moved the body on screen;
//   • steering read the camera's yaw while the camera chased the body's heading (W+D spiralled), and three yaw
//     smoothers fought each other;
//   • the possessed creature's mesh was eased toward the body the camera already followed rigidly, and animated at
//     up to 3× real time at 4×–16× game speed;
//   • an obstacle pulled the camera in, swung it round or cut it back out in one frame (pops of 7–19 m).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Simulation, MAX_STEP } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { createSimClock } from '../../src/core/loop.js';
import { createCameraRig } from '../../src/render/cameraRig.js';
import { createFormControl } from '../../src/game/formControl.js';
import { createCameraControl } from '../../src/game/cameraControl.js';
import { createForms } from '../../src/render/beings/forms.js';
import { createCreatures } from '../../src/render/creatures.js';
import { RIGS } from '../../src/render/creatures/registry.js';
import { FORMS, FORM_BY_ID } from '../../src/sim/data/forms.js';
import { CREATURE_BY_ID } from '../../src/sim/data/creatures.js';

const PRINT = !!process.env.FIX9_PRINT;   // FIX9_PRINT=1 prints the measured values (how the thresholds were set)
const W_PX = 1920, H_PX = 1080;

// ── seeded uneven frame times ────────────────────────────────────────────────────────────────────────────────────
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function frameTimes(profile, secs, seed = 1234) {
  const r = mulberry(seed), out = [];
  for (let t = 0; t < secs;) {
    const dt = profile === 'jit60' ? (r() < 0.03 ? 0.0333 : 0.012 + r() * 0.010) : profile === 'p30' ? 1 / 30 : profile === 'p144' ? 1 / 144 : 1 / 60;
    out.push(dt); t += dt;
  }
  return out;
}

// ── metrics ──────────────────────────────────────────────────────────────────────────────────────────────────────
const wrapPi = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
const rms = (a) => (a.length ? Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length) : 0);
const mean = (a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
/** Per-frame increments minus smooth motion at the frame's own duration (a ±7-frame window's mean rate × dt). */
function residual(d, dt, W = 7) {
  return d.map((_, i) => {
    let sd = 0, st = 0;
    for (let j = Math.max(0, i - W); j <= Math.min(d.length - 1, i + W); j++) { sd += d[j]; st += dt[j]; }
    return d[i] - (sd / st) * dt[i];
  });
}
/** rows: {dt, sx, sy (px from the screen centre), cx, cy, cz (camera), bx, by, bz (drawn body), adt? (anim clock dt)}. */
function metrics(rows, skip = 1) {
  const F = rows.filter((r) => r.t > skip);
  const R = F.slice(1), dt = R.map((r) => r.dt);
  const jx = residual(R.map((r, i) => r.sx - F[i].sx), dt), jy = residual(R.map((r, i) => r.sy - F[i].sy), dt);
  const scr = jx.map((x, i) => Math.hypot(x, jy[i]));
  // camera jerk on uneven frames: each frame's camera step minus smooth motion over that frame's duration (cm)
  const kx = residual(R.map((r, i) => r.cx - F[i].cx), dt), ky = residual(R.map((r, i) => r.cy - F[i].cy), dt), kz = residual(R.map((r, i) => r.cz - F[i].cz), dt);
  const jerk = kx.map((x, i) => Math.hypot(x, ky[i], kz[i]) * 100);
  const dist = F.map((r) => Math.hypot(r.cx - r.bx, r.cy - r.by, r.cz - r.bz));
  let pops = 0, camJump = 0;
  for (let i = 1; i < F.length; i++) {
    if (Math.abs(dist[i] - dist[i - 1]) > 0.1 * dist[i - 1]) pops++;
    camJump = Math.max(camJump, Math.hypot(F[i].cx - F[i - 1].cx, F[i].cy - F[i - 1].cy, F[i].cz - F[i - 1].cz));
  }
  const yawRate = R.map((r, i) => wrapPi(r.yaw - F[i].yaw) / r.dt);
  const anim = F.filter((r) => Number.isFinite(r.adt)).map((r) => r.adt / r.dt);
  return {
    scrJitRms: rms(scr), scrJitMax: Math.max(...scr), jerkRms: rms(jerk), pops, camJump,
    offscreen: F.filter((r) => Math.abs(r.sx) > W_PX / 2 || Math.abs(r.sy) > H_PX / 2).length,
    minDist: Math.min(...dist), yawRateMean: mean(yawRate), animRatioMax: anim.length ? Math.max(...anim) : NaN,
    lagMax: Math.max(0, ...F.map((r) => (Number.isFinite(r.lag) ? r.lag : 0))),
  };
}
const show = (name, m) => { if (PRINT) console.log(name, Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Number.isFinite(v) ? +v.toFixed(3) : v]))); };

// ── the frame path ───────────────────────────────────────────────────────────────────────────────────────────────
function makeGame(speed) {
  const events = new EventBus();
  const sim = new Simulation(events);
  sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  for (const f of FORMS) sim.state.god.forms[f.id] = true;
  const keys = { moveX: 0, moveZ: 0, sprint: false, formUp: false, formDown: false, formAction: false };
  const camera = new THREE.PerspectiveCamera(50, W_PX / H_PX, 0.15, 30000);
  const engine = { camera, quality: { name: 'low' }, scene: new THREE.Scene(), groups: { beings: new THREE.Group() },
    env: { sunDir: new THREE.Vector3(0.3, 0.8, 0.2).normalize(), night: 0 } };
  const game = {
    events, sim, mode: 'play', paused: false, speed, realDt: 1 / 60, ui: null, engine,
    get state() { return sim.state; },
    input: { axis: (n) => keys[n] || 0, isDown: (n) => !!keys[n], wasPressed: () => false,
      mouse: { buttons: 0, dx: 0, dy: 0, wheel: 0, inside: false }, pad: null, device: 'keyboard' },
    settings: { get: (k) => (k === 'cameraSpeed' ? 1 : false) },
  };
  const rig = createCameraRig(game, engine); engine.cameraRig = rig;
  const camCtl = createCameraControl(game);
  const ctl = { hover: null, lastForm: null };
  const forms = createFormControl(game, ctl, camCtl);
  const clock = createSimClock({ maxStep: MAX_STEP, now: () => 0 });   // the step budget never cuts: deterministic
  return { sim, st: sim.state, keys, camera, game, rig, camCtl, ctl, forms, clock };
}
/** One frame of real seconds `real`, in Game.frame() order; `render` draws the body and returns its {x, y, z} (centre). */
function frame(env, real, speed, render) {
  const rdt = Math.min(0.1, Math.max(0.001, real));
  env.game.realDt = real;
  const simDt = env.clock.advance(real, speed, (h) => env.sim.step(h));
  env.forms.update(rdt, true);
  env.camCtl.update(rdt, 'form', null);
  const body = render(rdt, simDt);
  env.rig.update(rdt);
  return body;
}
function record(env, rows, t, dt, body, extra = {}) {
  const v = new THREE.Vector3(body.x, body.y, body.z).project(env.camera), dir = new THREE.Vector3();
  env.camera.getWorldDirection(dir);
  const c = env.camera.position;
  rows.push({ t, dt, sx: v.x * W_PX / 2, sy: v.y * H_PX / 2, cx: c.x, cy: c.y, cz: c.z, bx: body.x, by: body.y, bz: body.z, yaw: Math.atan2(dir.x, dir.z), ...extra });
}

/** Steer animal form `id` with `script(t, keys)` for `secs` real seconds; the drawn body (beings/forms.js) is measured. */
function runForm(id, script, { profile = 'jit60', speed = 1, secs = 8, at = null, face = null } = {}) {
  const env = makeGame(speed), { st, keys } = env;
  const group = new THREE.Group(), drawn = createForms(env.game, group);
  const c = st.civ.center;
  env.ctl.hover = at || (FORM_BY_ID[id].loco === 'swim' ? { x: 334, z: 1184 } : { x: c.x - 120, z: c.z - 140 });
  assert.ok(env.forms.descend(id), 'descend ' + id);
  if (face) st.god.form.heading = Math.atan2(face.x - st.god.form.x, face.z - st.god.form.z);
  const render = (rdt) => {
    drawn.update(rdt);
    const o = drawn.object(), h = drawn.height(), f = st.god.form;
    return o ? { x: o.position.x, y: o.position.y + h * 0.5, z: o.position.z } : { x: f.x, y: f.y, z: f.z };
  };
  for (let i = 0; i < 90; i++) frame(env, 1 / 60, speed, render);      // 1.5 s settling, not measured
  const rows = [];
  let t = 0;
  for (const dt of frameTimes(profile, secs)) {
    Object.assign(keys, { moveX: 0, moveZ: 0, sprint: false, formUp: false, formDown: false });
    script(t, keys);
    const body = frame(env, dt, speed, render);
    t += dt;
    if (!st.god.form) break;
    record(env, rows, t, dt, body);
  }
  return rows;
}

/** Possess a creature of `type` and steer it; the possessed mesh (render/creatures.js) and its rig's animate() dt are measured. */
function runCreature(type, script, { profile = 'jit60', speed = 1, secs = 8, at = null, heading = null } = {}) {
  const env = makeGame(speed), { st, sim, keys } = env;
  env.game.creatures = createCreatures(env.game);
  const c0 = st.civ.center, p = at || { x: c0.x + 30, z: c0.z + 30 };
  const c = sim.api.spawnCreature(type, p.x, p.z, { owner: 'god', stance: 'guard', count: 1, scale: 1, silent: true });
  assert.ok(c, 'spawned ' + type);
  for (let i = 0; i < 5; i++) sim.step(0.1);
  if (heading !== null) c.heading = heading;
  sim.possess(c.id);
  assert.equal(st.god.form && st.god.form.kind, 'creature', 'possessed');
  const mod = RIGS[type], orig = mod.animate, log = { dt: NaN };
  mod.animate = function (r, A, ...rest) { if (A.c && A.c.possessed) log.dt = A.dt; return orig.call(this, r, A, ...rest); };
  const h = CREATURE_BY_ID[type].height * (c.scale || 1);
  const render = (rdt, simDt) => {
    log.dt = NaN;
    env.game.creatures.update(rdt, simDt);
    const m = env.game.creatures.getObject(c.id).position;
    return { x: m.x, y: m.y + h * 0.5, z: m.z };
  };
  const rows = [];
  try {
    for (let i = 0; i < 30; i++) frame(env, 1 / 60, speed, render);
    let t = 0;
    for (const dt of frameTimes(profile, secs)) {
      Object.assign(keys, { moveX: 0, moveZ: 0, sprint: false, formUp: false, formDown: false });
      script(t, keys);
      const body = frame(env, dt, speed, render);
      t += dt;
      if (!st.god.form) break;
      record(env, rows, t, dt, body, { adt: log.dt, lag: Math.hypot(body.x - st.god.form.x, body.z - st.god.form.z) });
    }
  } finally { mod.animate = orig; env.game.creatures.dispose(); }
  return rows;
}

const straight = (t, k) => { k.moveZ = 1; k.sprint = true; };
const wPlusD = (t, k) => { k.moveZ = 1; k.moveX = t < 1 ? 0 : 1; k.sprint = true; };

// Thresholds: every "old" value below is what this file measured on the code before fix 9 (same seeds, same frames).
test('an animal walker (lion), uneven 60 fps: the body sits still on screen, the camera does not jerk, W+D does not spiral', () => {
  const m = metrics(runForm('lion', straight));
  show('lion straight jit60', m);
  // old: scrJitRms 0.30 px, camera jerk 1.14 cm rms (the focus eased with a lag that changed with each frame's dt).
  // now: 0.05 px, 0.03 cm.
  assert.ok(m.scrJitRms < 0.15, `screen jitter ${m.scrJitRms.toFixed(3)} px rms`);
  assert.ok(m.jerkRms < 0.3, `camera jerk ${m.jerkRms.toFixed(3)} cm rms`);
  assert.equal(m.pops, 0, 'no distance pops on open ground');
  assert.equal(m.offscreen, 0);
  const t = metrics(runForm('lion', wPlusD));
  show('lion W+D jit60', t);
  // W+D held: the old camera chased the heading while the stick read the camera's yaw, so the pair spiralled for as
  // long as the keys were held (old yawRateMean −1.06 rad/s, a full circle every 6 s; scrJitRms 0.87 px). now: −0.12
  // rad/s and 0.14 px: the latched movement basis makes it a wide arc.
  assert.ok(Math.abs(t.yawRateMean) < 0.4, `the view turns at ${t.yawRateMean.toFixed(2)} rad/s while W+D is held`);
  assert.ok(t.scrJitRms < 0.5, `screen jitter on the turn ${t.scrJitRms.toFixed(3)} px rms`);
  assert.equal(t.offscreen, 0);
});

test('the eagle, uneven 60 fps, W+D: the bird stays put on screen and the view does not spiral', () => {
  const fly = (t, k) => { k.moveZ = 1; k.moveX = t < 1 ? 0 : 1; k.sprint = true; k.formUp = t < 1.5; };
  const m = metrics(runForm('eagle', fly));
  show('eagle turn jit60', m);
  // old: scrJitRms 1.55 px, camera jerk 2.15 cm rms, yawRateMean −0.99 rad/s. now: 0.11 px, 0.27 cm, −0.12 rad/s.
  assert.ok(m.scrJitRms < 0.5, `screen jitter ${m.scrJitRms.toFixed(3)} px rms`);
  assert.ok(m.jerkRms < 1, `camera jerk ${m.jerkRms.toFixed(3)} cm rms`);
  assert.ok(Math.abs(m.yawRateMean) < 0.4, `the view turns at ${m.yawRateMean.toFixed(2)} rad/s while W+D is held`);
  assert.equal(m.offscreen, 0);
  assert.equal(m.pops, 0);
});

test('a possessed centaur at 4× game speed, uneven 60 fps: drawn where the body is, animated on real time', () => {
  const m = metrics(runCreature('centaur', straight, { speed: 4 }), 1.5);
  show('centaur straight jit60 4x', m);
  // old: the mesh was eased toward the body the camera follows rigidly (lagMax ≈ 1 m behind it, a lag that changes
  // with each frame's dt) and the rig animated at up to 3.00× real time at 4× speed (animRatioMax 3.00), so the legs
  // ran away from the ground. now: lag 0, ratio 1.00, scrJitRms 0.04 px (old 0.10).
  assert.ok(m.lagMax < 0.01, `the drawn centaur is ${m.lagMax.toFixed(3)} m from the body`);
  assert.ok(m.animRatioMax < 1.05, `the rig's animation clock ran at ${m.animRatioMax.toFixed(2)}× real time`);
  assert.ok(m.scrJitRms < 0.08, `screen jitter ${m.scrJitRms.toFixed(3)} px rms`);
  assert.equal(m.offscreen, 0);
});

test('a run through the hamlet past houses, trees and the crag: the camera moves round them, no pops or jumps', () => {
  // the body comes down by the crag west of the first hearth and weaves east through the hamlet (W, W+A, W, W+D …)
  const weave = (t, k) => { k.moveZ = 1; k.sprint = t > 0.5; const u = Math.floor(t / 1.5) % 4; k.moveX = u === 1 ? -1 : u === 3 ? 1 : 0; };
  let pops = 0, jump = 0, off = 0, minD = Infinity, jit = 0;
  for (const id of ['lion', 'horse']) {
    const center = makeGame(1).st.civ.center;
    const m = metrics(runForm(id, weave, { at: { x: 299.6 - 14, z: 797.2 + 4 }, face: { x: center.x + 40, z: center.z - 10 }, secs: 8 }));
    show(id + ' city jit60', m);
    pops += m.pops; jump = Math.max(jump, m.camJump); off += m.offscreen; minD = Math.min(minD, m.minDist); jit = Math.max(jit, m.scrJitRms);
  }
  // old (lion + horse): 28 frames with the camera distance jumping > 10 % (instant pull-ins, swings and cuts back
  // out), camJump 11.6 m in one frame, the body off screen 8 frames, the lens 0.99 m from it, scrJitRms 79 px.
  // now: 7 pops, camJump 1.6 m, 0 off screen, 1.95 m, 2.6 px — the pull-in is speed-limited and the dodge a spring
  // (the second round pulls in faster while the body is hidden — 10-20 % a frame for a few frames, which this counts
  // as pops — so the body is hidden less; fix9-form-sight.test.js checks that it still never cuts).
  assert.ok(pops <= 8, `${pops} frames with the camera distance changing by > 10 %`);
  assert.ok(jump < 4, `the camera jumped ${jump.toFixed(2)} m in one frame`);
  assert.equal(off, 0, 'the body stays on screen');
  assert.ok(minD > 1.2, `the camera stays off the body (${minD.toFixed(2)} m)`);
  assert.ok(jit < 6, `screen jitter ${jit.toFixed(2)} px rms`);
});
