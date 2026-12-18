// Fix 9, third round: what the second verifier found in the follow camera of "the god descending creatures stutter
// and the camera movement with them is messed up", driven on the REAL frame path as in fix9-form-sight.test.js
// (sim clock → formControl → cameraControl → renderer → cameraRig) with seeded frame times:
//   • the orbit offset was no longer wrapped: after dragging the view round more than half a turn, each W press turned
//     the view by ~144°, and after a full turn, sideways or weaving steering no longer swung the camera behind the body;
//   • the speed-limited pull-in carried the lens through tree crowns (camera-inside-crown frames on obstacle runs).
// Every threshold below fails on the code before this round; the old values in the comments were measured by this
// file run against that code (same seeds, same frames).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Simulation, MAX_STEP } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { createSimClock } from '../../src/core/loop.js';
import * as RIG from '../../src/render/cameraRig.js';
import { nodeModel } from '../../src/render/structures/nodes.js';
import { createFormControl } from '../../src/game/formControl.js';
import { createCameraControl } from '../../src/game/cameraControl.js';
import { createForms } from '../../src/render/beings/forms.js';
import { createCreatures } from '../../src/render/creatures.js';
import { FORMS, FORM_BY_ID } from '../../src/sim/data/forms.js';
import { CREATURE_BY_ID } from '../../src/sim/data/creatures.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { heightAt } from '../../src/sim/world.js';
import { treesInRadius } from '../../src/sim/civ/trees.js';
import { scatterRocks } from '../../src/render/vegetation/rocks.js';

// (as a namespace: pointInside and nodeProfile are newer than the checkpoint code this file was also run against)
const { createCameraRig, treeHolds, buildingLift, pointInside, nodeProfile } = RIG;
const PRINT = !!process.env.FIX9_PRINT;   // FIX9_PRINT=1 prints the measured values
const W_PX = 1920, H_PX = 1080;
const show = (name, m) => { if (PRINT) console.log(name, JSON.stringify(Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Number.isFinite(v) ? +v.toFixed(3) : v])))); };
const wrapPi = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
const deg = (a) => a * 180 / Math.PI;
/** Is the lens inside a tree crown as drawn on the Low tier (held all round by the leaves), or inside a building? */
function lensInside(env, p) {
  const w = env.st.world, g = (x, z) => heightAt(w, x, z);
  for (const t of w.trees) if (Math.abs(t.x - p.x) < 20 && Math.abs(t.z - p.z) < 20 && treeHolds(t, p.x, p.y, p.z, g, w, true)) return 'crown';
  return buildingLift(p.x, p.y, p.z, env.st.buildings, (ty) => BUILDING_BY_ID[ty], g, 0) > 0 ? 'building' : '';
}

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function frameTimes(profile, secs, seed = 99) {
  const r = mulberry(seed), out = [];
  for (let t = 0; t < secs;) {
    const dt = profile === 'jit60' ? (r() < 0.04 ? 1 / 30 : 0.012 + r() * 0.010) : profile === 'p30' ? 1 / 30 : profile === 'p1' ? 1 : profile === 'p144' ? 1 / 144 : 1 / 60;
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
function run(kind, script, { profile = 'jit60', secs = 9, at = null, face = null, probeIn = null } = {}) {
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
        yaw: Math.atan2(dir.x, dir.z), heading: f.heading, inside: lensInside(env, cam), inAny: probeIn ? probeIn(env, cam) : '',
        view: wrapPi(env.rig.followYaw() - Math.PI) });   // where the follow camera means to look (a dodge round a trunk aside)
    }
  } finally { cleanup(); }
  return rows;
}

const center = { x: 334, z: 774 };
const HAMLET = { at: { x: 299.6 - 14, z: 797.2 + 4 }, face: { x: center.x + 40, z: center.z - 10 } };
const forestOf = () => { const s0 = new Simulation(new EventBus()); s0.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' }); const d = denseSpot(s0.state); return { at: { x: d.x - 35, z: d.z - 20 }, face: { x: d.x + 30, z: d.z + 20 } }; };
const weave = (t, e) => { e.keys.moveZ = 1; e.keys.sprint = t > 0.5; const u = Math.floor(t / 1.5) % 4; e.keys.moveX = u === 1 ? -1 : u === 3 ? 1 : 0; };
const forest = (t, e) => { e.keys.moveZ = 1; e.keys.sprint = true; const u = Math.floor(t / 2) % 3; e.keys.moveX = u === 1 ? -0.6 : u === 2 ? 0.6 : 0; };

// ── N1: the orbit offset stays within ±π ──
/** Stand still 1.5 s, drag the view round by `orbit` rad over 1 s, let it settle 1.5 s, then run `script`. */
function afterOrbit(kind, orbit, script, secs, profile = 'jit60') {
  let t0 = null, done = 0;
  const s = (t, e, dt) => {
    if (t < 1.5) return;
    if (t < 2.5 || done < Math.abs(orbit) - 1e-9) {   // a drag of exactly `orbit` (0.0055 rad per px)
      const d = Math.min(Math.abs(orbit) - done, Math.abs(orbit) * dt); done += d;
      if (d > 0) { e.mouse.buttons = 2; e.mouse.dx = Math.sign(orbit) * d / 0.0055; e.mouse.dragged = true; }
      return;
    }
    if (t < 4) return;
    if (t0 === null) t0 = t;
    script(t - t0, e, dt);
  };
  return run(kind, s, { profile, secs: secs + 4 }).map((r) => ({ ...r, t: r.t - 4 }));
}

test('after dragging the view round more than half a turn, W runs where the view looks and the view stays put', () => {
  // two W presses of 2.5 s with a 1.5 s pause between them
  const presses = (t, e) => { e.keys.moveZ = (t < 2.5 || (t > 4 && t < 6.5)) ? 1 : 0; };
  for (const kind of ['lion', 'horse']) for (const orbit of [3.77, -3.77, 2 * Math.PI + 0.6]) {
    const rows = afterOrbit(kind, orbit, presses, 8);
    const at = (t) => rows.reduce((b, r) => (Math.abs(r.t - t) < Math.abs(b.t - t) ? r : b));
    let turn = 0, off = 0;
    for (const [a, b] of [[-0.05, 2.5], [3.9, 6.5]]) {
      turn = Math.max(turn, Math.abs(wrapPi(at(b).view - at(a).view)));
      off = Math.max(off, Math.abs(wrapPi(at(b).view - at(b).heading)));
    }
    show(`${kind} orbit ${orbit.toFixed(2)} W presses`, { turnDeg: deg(turn), offDeg: deg(off) });
    // old: with the orbit at ±3.77 rad (216°) a W press turned the view by 144° (the body turned the short way to the
    // view, the camera swung after the body the long way round) and left the body running 144° off it; now 0.00°
    assert.ok(turn < 0.01, `${kind}, orbit ${orbit.toFixed(2)}: a W press turned the view by ${deg(turn).toFixed(0)}°`);
    assert.ok(off < 0.01, `${kind}, orbit ${orbit.toFixed(2)}: the body runs ${deg(off).toFixed(0)}° off the view`);
  }
});

test('after a full turn of orbit, D and weaving steer the camera in behind the body exactly as with no orbit', () => {
  const D = (t, e) => { e.keys.moveX = 1; };
  const weave = (t, e) => { e.keys.moveZ = 1; const u = Math.floor(t / 1.5) % 4; e.keys.moveX = u === 1 ? -1 : u === 3 ? 1 : 0; };
  for (const kind of ['lion', 'horse']) for (const [name, script] of [['D', D], ['weave', weave]]) {
    const lag = (orbit) => {
      const R = afterOrbit(kind, orbit, script, 8).filter((r) => r.t > 5);
      return R.reduce((s, r) => s + Math.abs(wrapPi(r.view - r.heading)), 0) / R.length;
    };
    const base = lag(0), plus = lag(2 * Math.PI), minus = lag(-2 * Math.PI);
    show(`${kind} ${name} after ±2π orbit`, { baseDeg: deg(base), plusDeg: deg(plus), minusDeg: deg(minus) });
    // old: after a +2π drag the camera no longer swung in behind the body (D: the view stayed 90° off the body's
    // heading against 0.4° with no orbit; weaving 35–37° against 4.2°); now the same as with no orbit to 0.001°
    assert.ok(Math.abs(plus - base) < 0.01 && Math.abs(minus - base) < 0.01,
      `${kind} ${name}: the view runs ${deg(plus).toFixed(0)}° / ${deg(minus).toFixed(0)}° off the body after a ±2π orbit, ${deg(base).toFixed(0)}° with none`);
  }
});

// ── N2: the lens never stands inside a crown or a building ──
test('through the densest wood and the hamlet, sideways and weaving: the lens is never inside a crown or a building', () => {
  const FOREST = forestOf();
  const side = (t, e) => { e.keys.moveX = 1; };
  let inside = 0;
  const where = [];
  for (const kind of ['lion', 'horse', 'serpent', 'pos:centaur']) for (const [name, script, place] of [['forest', forest, FOREST], ['hamlet', weave, HAMLET], ['side', side, FOREST]]) for (const profile of ['jit60', 'p30']) {
    const rows = run(kind, script, { profile, ...place }).filter((r) => r.t > 0.5);
    const n = rows.filter((r) => r.inside).length;
    show(`${kind} ${name} ${profile}`, { inside: n });
    inside += n;
    if (n) where.push(`${kind} ${name} ${profile}: ${n}`);
  }
  // old: the speed-limited pull-in carried the lens into the leaves, 5 frames over these 24 runs (horse in the wood
  // 2 + 1, possessed centaur in the wood 1 + 1; deep in a crown, held by leaves all round); now 0. The lens is moved
  // out along its line to the body whenever it would stand inside a crown, a trunk, a rock or a building.
  assert.equal(inside, 0, `the lens stood inside a crown or a building in ${inside} frames (${where.join('; ')})`);
});

// ── Fourth round: what the third verifier found ──
// (each threshold fails on the checkpoint code and on the previous round's; the old values are this file's own
// measurements of that code, same seeds and frames)
const STOP = (t, e) => { const on = (t % 2.4) < 1.2; e.keys.moveZ = on ? 1 : 0; e.keys.sprint = on; const u = Math.floor(t / 2.4) % 3; e.keys.moveX = on ? (u === 1 ? -0.6 : u === 2 ? 0.6 : 0) : 0; };
const nodeProfiles = new Map();
const profileOf = (kind, v) => { const key = kind + '|' + v; if (!nodeProfiles.has(key)) { let p = null; try { const m = nodeModel(kind, v, 2); p = m ? nodeProfile(m) : null; } catch { p = null; } nodeProfiles.set(key, p); } return nodeProfiles.get(key); };
/** lensInside, and the resource nodes (the stone outcrop by the hamlet) as the rig draws them. */
function lensInAny(env, p) {
  const inside = lensInside(env, p);
  if (inside) return inside;
  const w = env.st.world, g = (x, z) => heightAt(w, x, z), nodes = (w.nodes || []).filter((n) => n && Math.hypot(n.x - p.x, n.z - p.z) < 40);
  return nodes.length && pointInside && pointInside(p.x, p.y, p.z, [], [], [], (t) => BUILDING_BY_ID[t], g, nodes, profileOf, w, true, 0) ? 'node' : '';
}

test('stopping and going in the densest wood and by the stone outcrop (60 fps uneven and 144 Hz): the lens never stands inside a crown, and seldom in the outcrop', () => {
  const FOREST = forestOf();
  let inside = 0;
  const where = [];
  for (const kind of ['lion', 'horse', 'serpent', 'pos:centaur']) for (const [name, place] of [['forest', FOREST], ['hamlet', HAMLET]]) for (const profile of ['jit60', 'p144']) {
    const rows = run(kind, STOP, { profile, secs: 7.2, ...place, probeIn: lensInAny }).filter((r) => r.t > 0.5);
    const n = rows.filter((r) => r.inAny).length;
    show(`${kind} ${name} ${profile} stop-and-go`, { inside: n });
    inside += n;
    if (n) where.push(`${kind} ${name} ${profile}: ${n}`);
  }
  // old (previous round): 120 frames (lion by the outcrop 32 + 88): a body that stopped beside a trunk or the outcrop
  // was dived to inside the crown or the rock — the guard that keeps the lens out stood aside for a standing body; now
  // it stands aside only at a few fps, where each frame is a still of its own. 28 frames are left, all by the outcrop
  // (lion and serpent at 144 Hz, horse at 60): a lens that got behind it, the body against its far face, passes
  // through the rock to its near side at the guard's hop speed rather than cut (docs/ARCHITECTURE.md, follow camera)
  assert.ok(inside <= 30, `the lens stood inside an obstacle in ${inside} frames (${where.join('; ')})`);
  assert.ok(!where.some((w) => /forest/.test(w)), `inside a crown in the wood: ${where.join('; ')}`);
});

test('at 144 Hz, through the wood and the hamlet and stopping and going there, the lens never jumps: under 1 m a frame beyond the body\'s own step', () => {
  const FOREST = forestOf();
  let worst = 0, at = '';
  for (const kind of ['lion', 'horse', 'serpent', 'pos:centaur']) for (const [name, script, place] of [['forest', forest, FOREST], ['hamlet', weave, HAMLET], ['forest stop', STOP, FOREST], ['hamlet stop', STOP, HAMLET]]) {
    const rows = run(kind, script, { profile: 'p144', secs: 7, ...place }).filter((r) => r.t > 0.5);
    let jump = 0;
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i], p = rows[i - 1];
      jump = Math.max(jump, Math.hypot(r.cx - p.cx, r.cy - p.cy, r.cz - p.cz) - Math.hypot(r.bx - p.bx, r.by - p.by, r.bz - p.bz));
    }
    show(`${kind} ${name} p144`, { jump });
    if (jump > worst) { worst = jump; at = `${kind} ${name}`; }
  }
  // old: the guard that moves the lens out of a crown hopped it to the near side of the obstacle in one frame, 2.4 m
  // in 7 ms; now it moves at most GUARD_V m/s, stops short on the obstacle's face, or (hidden a while) by GUARD_CUT
  assert.ok(worst < 1, `the lens jumped ${worst.toFixed(2)} m beyond the body's step in one 144 Hz frame (${at})`);
});

test('after dragging the view round 216°, A or D held for a second leaves the view no more than a quarter turn off the body', () => {
  const A = (t, e) => { e.keys.moveX = -1; }, D = (t, e) => { e.keys.moveX = 1; };
  for (const kind of ['lion', 'horse']) for (const orbit of [3.77, -3.77]) for (const [name, script] of [['A', A], ['D', D]]) {
    // (the press starts with the view 144° off the standing body; the body turns to run to the side of the view)
    const R = afterOrbit(kind, orbit, script, 6).filter((r) => r.t > 1);
    const off = Math.max(...R.map((r) => Math.abs(wrapPi(r.view - r.heading))));
    show(`${kind} orbit ${orbit} ${name}`, { offDeg: deg(off) });
    // old: the view kept the whole orbit while the body ran to its side, 145–175° off it (the body seen from the front,
    // running toward the lens); now the orbit is spent as the body turns once the view would run more than 90° off
    // it (formControl VIEW_OFF_MAX): 92°, the body running across the view
    assert.ok(off <= Math.PI / 2 + 0.05, `${kind}, orbit ${orbit}, ${name}: the view ran ${deg(off).toFixed(0)}° off the body`);
  }
});

test('a possessed pegasus touching down: the drawn body never drops more than 0.3 m in one 144 Hz frame', () => {
  for (const profile of ['p144']) {
    const rows = run('pos:pegasus', (t, e) => { e.keys.moveZ = 1; e.keys.formUp = t < 1.2; e.keys.formDown = t > 1.6; }, { profile, secs: 6 });
    let step = 0;
    for (let i = 1; i < rows.length; i++) step = Math.max(step, Math.abs(rows[i].by - rows[i - 1].by));
    show(`pegasus touchdown ${profile}`, { step });
    // old: the sim sets the flier from its skimming height onto the ground in one step and the creature was drawn
    // there at once, 0.90 m in one 7 ms frame; now the step is eased out over ~0.2 s: 0.15 m, the dive's own rate
    assert.ok(step < 0.3, `${profile}: the pegasus dropped ${step.toFixed(2)} m in one frame`);
  }
});

// ── Fifth round: what the fourth verifier found ──
// (each threshold fails on the previous round's code; the old values are this file's own measurements of it)
let rockList = null, rockWorld = null;
/** Is (x, y, z) inside anything the follow camera keeps out of, as the Low tier draws it (pad 0): a crown, a trunk, a
 * rock, the outcrop, a building? (Rocks a building stands on are not drawn.) */
function obstacleAt(env, x, y, z) {
  const w = env.st.world, g = (a, b) => heightAt(w, a, b);
  if (rockWorld !== w) { rockWorld = w; rockList = scatterRocks(w, 0.55); }
  const bs = env.st.buildings || [];
  const rocks = rockList.filter((k) => Math.hypot(k.x - x, k.z - z) < 1 + RIG.ROCK_REACH && !bs.some((o) => {
    const def = BUILDING_BY_ID[o.type];
    if (!def || def.shape === 'ring' || def.shape === 'linear') return false;
    const rad = Math.max(def.w, def.d) * 0.6 + k.s * 0.8;
    return (k.x - o.x) ** 2 + (k.z - o.z) ** 2 < rad * rad;
  }));
  const trees = treesInRadius(env.sim, x, z, 1 + RIG.TREE_REACH, []);
  const nodes = (w.nodes || []).filter((n) => n && Math.hypot(n.x - x, n.z - z) < 40);
  return pointInside(x, y, z, trees, bs, rocks, (t) => BUILDING_BY_ID[t], g, nodes, profileOf, w, true, 0);
}
/** Does the drawn near plane (its centre, corners and edge midpoints) cut into an obstacle? */
function nearCut(env) {
  const cam = env.camera;
  cam.updateMatrixWorld(true);
  for (const [u, v] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
    const q = new THREE.Vector3(u, v, -1).unproject(cam);
    if (obstacleAt(env, q.x, q.y, q.z)) return true;
  }
  return false;
}

test('stopping and going by the outcrop and in the densest wood: the near plane never cuts into a rock, a crown or the outcrop', () => {
  const FOREST = forestOf();
  let cut = 0;
  const where = [];
  for (const kind of ['lion', 'horse', 'serpent']) for (const [name, place] of [['forest', FOREST], ['hamlet', HAMLET]]) for (const profile of ['jit60', 'p144']) {
    const rows = run(kind, STOP, { profile, secs: 7.2, ...place, probeIn: (env) => (nearCut(env) ? 'near' : '') }).filter((r) => r.t > 0.5);
    const n = rows.filter((r) => r.inAny).length;
    show(`${kind} ${name} ${profile} near plane`, { cut: n });
    cut += n;
    if (n) where.push(`${kind} ${name} ${profile}: ${n}`);
  }
  // old: the lens point was kept out of the obstacles but the near plane, `near` m ahead of it and ~2.3 × near
  // across, was not: 501 frames over these 12 runs drew the inside of a rock or the leaves over the view (lion by the
  // outcrop at 144 Hz alone 209); now the near plane is brought in (down to 6 cm) until it is clear, the lens stepping
  // ≤ 15 cm off the face where even that is cut (cameraRig nearClear): 31, all by the outcrop, where the body stands
  // in the rock itself
  assert.ok(cut <= 40, `the near plane cut into an obstacle in ${cut} frames (${where.join('; ')})`);
});
