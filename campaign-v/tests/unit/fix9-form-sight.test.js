// Fix 9, second round: what the adversarial verifier found in the first fix of "the god descending creatures stutter
// and the camera movement with them is messed up", driven on the REAL frame path as in fix9-form-smooth.test.js
// (sim clock → formControl → cameraControl → renderer → cameraRig) with seeded frame times:
//   • the hidden-body guard still CUT the camera in one frame (10.8 m, onto the body: 1.1 m from a serpent) and a dodge
//     could swing back by 1.2 rad in one frame at 30 fps;
//   • the camera ran on the clamped rdt (≤ 0.1 s) while the body moves the whole real frame: at 1 fps the focus trailed
//     a climbing eagle (771 px off centre, off screen) and the trail lead was ~10× too long;
//   • turning the view with the mouse while running fed back into the steering (W + a 1.1 rad/s drag turned the view at
//     3 rad/s), and after a flick the latched basis left the body running 0.6 rad off the view.
// Every threshold below fails on the code before this round; the old values in the comments were measured by this file
// run against that code (same seeds, same frames).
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
import { FORMS, FORM_BY_ID } from '../../src/sim/data/forms.js';
import { CREATURE_BY_ID } from '../../src/sim/data/creatures.js';

const PRINT = !!process.env.FIX9_PRINT;   // FIX9_PRINT=1 prints the measured values
const W_PX = 1920, H_PX = 1080;
const show = (name, m) => { if (PRINT) console.log(name, JSON.stringify(Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Number.isFinite(v) ? +v.toFixed(3) : v])))); };
const wrapPi = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function frameTimes(profile, secs, seed = 99) {
  const r = mulberry(seed), out = [];
  for (let t = 0; t < secs;) {
    const dt = profile === 'jit60' ? (r() < 0.04 ? 1 / 30 : 0.012 + r() * 0.010) : profile === 'p30' ? 1 / 30 : profile === 'p1' ? 1 : 1 / 60;
    out.push(dt); t += dt;
  }
  return out;
}

function makeGame() {
  const events = new EventBus();
  const sim = new Simulation(events);
  sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  for (const f of FORMS) sim.state.god.forms[f.id] = true;
  const keys = { moveX: 0, moveZ: 0, sprint: false, formUp: false, formDown: false, formAction: false };
  const mouse = { buttons: 0, dx: 0, dy: 0, wheel: 0, inside: true, dragged: false };
  const camera = new THREE.PerspectiveCamera(50, W_PX / H_PX, 0.15, 30000);
  const engine = { camera, quality: { name: 'low' }, scene: new THREE.Scene(), groups: { beings: new THREE.Group() },
    env: { sunDir: new THREE.Vector3(0.3, 0.8, 0.2).normalize(), night: 0 } };
  const game = {
    events, sim, mode: 'play', paused: false, speed: 1, realDt: 1 / 60, ui: null, engine,
    get state() { return sim.state; },
    input: { axis: (n) => keys[n] || 0, isDown: (n) => !!keys[n], wasPressed: () => false, mouse, pad: null, device: 'keyboard' },
    settings: { get: (k) => (k === 'cameraSpeed' ? 1 : false) },
  };
  const rig = createCameraRig(game, engine); engine.cameraRig = rig;
  const probe = createCameraRig(game, { ...engine, camera: new THREE.PerspectiveCamera() });   // only its sightAt
  const camCtl = createCameraControl(game);
  const forms = createFormControl(game, { hover: null, lastForm: null }, camCtl);
  const clock = createSimClock({ maxStep: MAX_STEP, now: () => 0 });
  return { sim, st: sim.state, keys, mouse, camera, game, rig, probe, camCtl, forms, clock, ctl: null };
}
function frame(env, real, render) {
  const rdt = Math.min(0.1, Math.max(0.001, real));
  env.game.realDt = real;
  const simDt = env.clock.advance(real, 1, (h) => env.sim.step(h));
  env.forms.update(rdt, true);
  env.camCtl.update(rdt, 'form', null);
  const body = render(rdt, simDt);
  env.rig.update(rdt);
  return body;
}
/** The densest 30 m cell of trees near the first hearth (seed 7). */
function denseSpot(st) {
  const c = st.civ.center, cell = 30, cnt = new Map();
  for (const t of st.world.trees) { if (Math.hypot(t.x - c.x, t.z - c.z) > 500) continue; const k = Math.floor(t.x / cell) + ',' + Math.floor(t.z / cell); cnt.set(k, (cnt.get(k) || 0) + 1); }
  let best = null, bn = 0;
  for (const [k, n] of cnt) if (n > bn) { bn = n; best = k; }
  const [i, j] = best.split(',').map(Number);
  return { x: (i + 0.5) * cell, z: (j + 0.5) * cell };
}

/**
 * Run `kind` (an animal form id, or 'pos:<creature>' possessed) with script(t, env, dt) for `secs` real seconds of
 * `profile` frames, from `at` facing `face`. Each row: screen position of the drawn body's middle, camera, body, the
 * lens → body-middle line (probe.sightAt: hidden if < 1), view yaw, body heading.
 */
function run(kind, script, { profile = 'jit60', secs = 9, at = null, face = null } = {}) {
  const env = makeGame(), { st, sim } = env;
  const c0 = st.civ.center;
  let render, cleanup = () => {};
  if (kind.startsWith('pos:')) {
    const type = kind.slice(4);
    env.game.creatures = createCreatures(env.game);
    const p = at || { x: c0.x + 30, z: c0.z + 30 };
    const c = sim.api.spawnCreature(type, p.x, p.z, { owner: 'god', stance: 'guard', count: 1, scale: 1, silent: true });
    for (let i = 0; i < 5; i++) sim.step(0.1);
    if (face) c.heading = Math.atan2(face.x - c.x, face.z - c.z);
    sim.possess(c.id);
    assert.equal(st.god.form && st.god.form.kind, 'creature');
    const h = CREATURE_BY_ID[type].height * (c.scale || 1);
    render = (rdt, simDt) => { env.game.creatures.update(rdt, simDt); const q = env.game.creatures.getObject(c.id).position; return { x: q.x, y: q.y + h * 0.5, z: q.z }; };
    cleanup = () => env.game.creatures.dispose();
  } else {
    const drawn = createForms(env.game, new THREE.Group());
    const fc = { hover: at || (FORM_BY_ID[kind].loco === 'swim' ? { x: 334, z: 1184 } : { x: c0.x - 120, z: c0.z - 140 }), lastForm: null };
    env.forms = createFormControl(env.game, fc, env.camCtl);
    assert.ok(env.forms.descend(kind), 'descend ' + kind);
    if (face) st.god.form.heading = Math.atan2(face.x - st.god.form.x, face.z - st.god.form.z);
    render = (rdt) => { drawn.update(rdt); const o = drawn.object(), f = st.god.form; return o ? { x: o.position.x, y: o.position.y + drawn.height() * 0.5, z: o.position.z } : { x: f.x, y: f.y, z: f.z }; };
  }
  const rows = [];
  try {
    for (let i = 0; i < 90; i++) frame(env, 1 / 60, render);
    let t = 0;
    for (const dt of frameTimes(profile, secs)) {
      Object.assign(env.keys, { moveX: 0, moveZ: 0, sprint: false, formUp: false, formDown: false });
      Object.assign(env.mouse, { buttons: 0, dx: 0, dy: 0, dragged: false });
      script(t, env, dt);
      const body = frame(env, dt, render);
      t += dt;
      const f = st.god.form;
      if (!f) break;
      const cam = env.camera.position, v = new THREE.Vector3(body.x, body.y, body.z).project(env.camera), dir = new THREE.Vector3();
      env.camera.getWorldDirection(dir);
      rows.push({ t, dt, sx: v.x * W_PX / 2, sy: v.y * H_PX / 2, behind: v.z > 1, cx: cam.x, cy: cam.y, cz: cam.z, bx: body.x, by: body.y, bz: body.z,
        fx: env.rig.focus.x, fy: env.rig.focus.y, fz: env.rig.focus.z, hidden: env.probe.sightAt(cam.x, cam.y, cam.z, body.x, body.y, body.z) < 1,
        yaw: Math.atan2(dir.x, dir.z), heading: f.heading });
    }
  } finally { cleanup(); }
  return rows;
}

function camMetrics(rows, skip = 0.5) {
  const F = rows.filter((r) => r.t > skip);
  let cut = 0, minFocus = Infinity, hidden = 0, run = 0, longest = 0, off = 0;
  for (let i = 0; i < F.length; i++) {
    const r = F[i];
    minFocus = Math.min(minFocus, Math.hypot(r.cx - r.fx, r.cy - r.fy, r.cz - r.fz));
    if (r.behind || Math.abs(r.sx) > W_PX / 2 || Math.abs(r.sy) > H_PX / 2) off++;
    if (r.hidden) { hidden += r.dt; run += r.dt; longest = Math.max(longest, run); } else run = 0;
    if (i === 0) continue;
    const p = F[i - 1];
    // how far the lens moved in this frame beyond the body's own step: a cut when it is metres
    const cs = Math.hypot(r.cx - p.cx, r.cy - p.cy, r.cz - p.cz), bs = Math.hypot(r.bx - p.bx, r.by - p.by, r.bz - p.bz);
    cut = Math.max(cut, cs - bs);
  }
  return { cut, minFocus, hidden, longest, off };
}

const center = { x: 334, z: 774 };
const HAMLET = { at: { x: 299.6 - 14, z: 797.2 + 4 }, face: { x: center.x + 40, z: center.z - 10 } };
const forestOf = () => { const s0 = new Simulation(new EventBus()); s0.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' }); const d = denseSpot(s0.state); return { at: { x: d.x - 35, z: d.z - 20 }, face: { x: d.x + 30, z: d.z + 20 } }; };
const weave = (t, e) => { e.keys.moveZ = 1; e.keys.sprint = t > 0.5; const u = Math.floor(t / 1.5) % 4; e.keys.moveX = u === 1 ? -1 : u === 3 ? 1 : 0; };
const forest = (t, e) => { e.keys.moveZ = 1; e.keys.sprint = true; const u = Math.floor(t / 2) % 3; e.keys.moveX = u === 1 ? -0.6 : u === 2 ? 0.6 : 0; };

test('through the densest wood and the hamlet (serpent, horse, possessed centaur; uneven 60 and 30 fps): the camera never cuts and never lands on the body', () => {
  const FOREST = forestOf();
  let cut = 0, minFocus = Infinity, off = 0, hidden = 0, longest = 0;
  for (const kind of ['serpent', 'horse', 'pos:centaur']) for (const [script, place] of [[forest, FOREST], [weave, HAMLET]]) for (const profile of ['jit60', 'p30']) {
    const m = camMetrics(run(kind, script, { profile, ...place }));
    show(`${kind} ${script === forest ? 'forest' : 'hamlet'} ${profile}`, m);
    cut = Math.max(cut, m.cut); minFocus = Math.min(minFocus, m.minFocus); off += m.off; hidden += m.hidden; longest = Math.max(longest, m.longest);
  }
  // old: the hidden-body guard cut the camera 10.6 m beyond the body's own step in one frame (the serpent in the wood,
  // uneven 60 fps) and 12.5 m (the centaur in the wood, 30 fps); the lens ended 0.5 m from the serpent's focus.
  // now: at most 2.7 m beyond the body in a frame (the LENS_V limit at 30 fps), never nearer the focus than 1.5 m.
  assert.ok(cut < 3, `the camera moved ${cut.toFixed(2)} m beyond the body in one frame`);
  assert.ok(minFocus > 1.4, `the lens came within ${minFocus.toFixed(2)} m of the focus`);
  assert.equal(off, 0, 'the body stays on screen');
  // the body may be hidden briefly while the lens moves round a trunk (it never cuts): old 10.5 s over these 108 s;
  // now 8.0 s, mostly with the body's own middle inside a crown or a bush or against the crag, the longest stretch
  // 0.82 s (7.2 s and 0.8 s in the first round, whose lens stood in the leaves meanwhile: fix9-form-orbit.test.js)
  assert.ok(hidden < 8.5, `the body was hidden ${hidden.toFixed(2)} s in all`);
  assert.ok(longest < 1, `the body was hidden ${longest.toFixed(2)} s in one stretch`);
});

test('at 1 fps the follow camera runs on the real frame time: a climbing eagle and a running lion stay near the screen centre', () => {
  const climb = (t, e) => { e.keys.moveZ = 1; e.keys.sprint = true; e.keys.formUp = t < 1.2; };
  for (const [kind, script] of [['eagle', climb], ['lion', (t, e) => { e.keys.moveZ = 1; e.keys.sprint = true; }]]) {
    const rows = run(kind, script, { profile: 'p1', secs: 12 });
    const far = Math.max(...rows.filter((r) => r.t > 0.5).map((r) => Math.hypot(r.sx, r.sy)));
    const m = camMetrics(rows);
    show(kind + ' 1 fps', { far, ...m });
    // old: the focus height eased on the clamped 0.1 s, so the eagle climbing at 1 fps was 771 px off centre (off
    // screen one frame); the lead (TRAIL) came from a velocity measured over 0.1 s of a 1 s step: the lion 171 px.
    // now: 48 px and 25 px.
    assert.ok(far < 200, `${kind}: the body was ${far.toFixed(0)} px off the screen centre`);
    assert.equal(m.off, 0, `${kind}: the body stays on screen`);
  }
});

test('turning the view while running: it turns at the drag rate, and the body runs where the view looks', () => {
  const drag = (t, e, dt) => { e.keys.moveZ = 1; e.keys.sprint = true; if (t > 0.7) { e.mouse.buttons = 2; e.mouse.dx = 200 * dt; e.mouse.dragged = true; } };
  for (const kind of ['lion', 'horse']) {
    const rows = run(kind, drag, { profile: 'jit60', secs: 6 });
    const R = rows.filter((r) => r.t > 1.5), yawRate = R.slice(1).reduce((s, r, i) => s + wrapPi(r.yaw - R[i].yaw), 0) / (R[R.length - 1].t - R[0].t);
    show(kind + ' W + drag', { yawRate });
    // old: W with a 200 px/s right-drag (1.1 rad/s of orbit) turned the view at 2.9–3.0 rad/s: the body turned to run
    // where the view looked, the camera swung after the body AND kept the orbit offset on top. now: 1.1 rad/s.
    assert.ok(Math.abs(Math.abs(yawRate) - 1.1) < 0.15, `${kind}: the view turned at ${yawRate.toFixed(2)} rad/s for a 1.1 rad/s drag`);
  }
  // a 0.6 rad flick of the view while running: the body ends up running where the view looks
  let flicked = false;
  const flick = (t, e) => { e.keys.moveZ = t > 0.2 ? 1 : 0; if (!flicked && t > 1) { e.mouse.buttons = 2; e.mouse.dx = 0.6 / 0.0055; e.mouse.dragged = true; flicked = true; } };
  const rows = run('lion', flick, { profile: 'jit60', secs: 6 });
  const last = rows[rows.length - 1];
  show('lion flick', { diff: wrapPi(last.yaw - last.heading) });
  // old: the movement basis was latched from the view before the flick had reached it: the body kept running 0.60 rad
  // off the view for as long as W was held. now: 0.00.
  assert.ok(Math.abs(wrapPi(last.yaw - last.heading)) < 0.05, `the body runs ${wrapPi(last.yaw - last.heading).toFixed(2)} rad off the view`);
});
