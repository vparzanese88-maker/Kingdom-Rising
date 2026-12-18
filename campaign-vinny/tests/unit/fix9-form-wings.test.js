// Fix 9, third round: the wing beat of a flying creature (pegasus, gryphon, dragon, harpy, phoenix — summoned or
// possessed) was drawn as sin(A.t * flapHz(climb) * TAU). The beat quickens in a climb, so every frame the climb rate
// changed, the wings jumped by A.t * Δhz beats: tens of seconds into a flight a gentle climb threw them to a random
// spot of the beat each frame ("the creatures stutter"). The beat phase is now integrated from the frame time
// (cyclePh in creatures/anim.js): a change of rate changes the speed of the beat, never its position.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCreatures } from '../../src/render/creatures.js';
import * as ANIM from '../../src/render/creatures/anim.js';
import { CREATURES } from '../../src/sim/data/creatures.js';
import { generateWorld, heightAt } from '../../src/sim/world.js';

// (as a namespace, so the fliers' test below also runs, and fails, on the code before cyclePh existed)
const { cyclePh } = ANIM;
const PRINT = !!process.env.FIX9_PRINT;   // FIX9_PRINT=1 prints the measured values
const FLIERS = ['pegasus', 'gryphon', 'dragon', 'harpy', 'phoenix'];
const WING = ['w0L', 'w1L', 'w2L', 'w0R', 'w1R', 'w2R'];

function makeGame() {
  const world = generateWorld(7);
  const state = { world, time: { t: 100 }, creatures: [], god: { id: 'zeus' } };
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 30000);
  const engine = {
    scene: new THREE.Scene(), groups: { beings: new THREE.Group() }, quality: { name: 'medium' }, camera,
    env: { sunDir: new THREE.Vector3(0.3, 0.8, 0.2).normalize(), night: 0 },
  };
  const events = { on() { return () => {}; }, emit() {} };
  return { engine, state, events, sim: { api: {} }, speed: 1 };
}

/** Flies one creature level, then climbs harder and harder, then holds the climb; returns per frame the largest
 * change of any element of a wing bone's local rotation-and-shear matrix and the phase of the flight it fell in. */
function fly(type, id, dt = 1 / 60) {
  const game = makeGame(), st = game.state, cr = createCreatures(game), w = st.world;
  const def = CREATURES.find((c) => c.id === type);
  const x = 300, z = 300, y0 = Math.max(heightAt(w, x, z), w.seaLevel) + 60;
  const c = { id, type, x, z, y: y0, heading: 0, speed: 9, stance: 'guard', owner: 'god', hp: def.hp, maxHp: def.hp, scale: 1,
    anim: 'fly', target: null, possessed: true, alive: true, bornT: 0, data: {} };
  st.creatures.push(c);
  game.engine.camera.position.set(x - 30, y0 + 10, z - 30); game.engine.camera.lookAt(x, y0, z); game.engine.camera.updateMatrixWorld();
  const rows = [];
  let prev = null, t = 0;
  try {
    while (t < 9) {
      // level for 3 s, the climb rate ramps 0 → 7 m/s over 3 s, then held for 3 s
      const vy = t < 3 ? 0 : t < 6 ? 7 * (t - 3) / 3 : 7;
      c.y += vy * dt; c.z += c.speed * dt; st.time.t += dt; t += dt;
      cr.update(dt, dt);
      const m = cr.getObject(c.id);
      const bones = m.skeleton.bones.filter((b) => WING.includes(b.name));
      assert.equal(bones.length, 6, `${type} has six wing bones`);
      // wing bones take hand-written local matrices (rotation × shear, creatures/wings.js): compare their 3×3 parts
      const now = bones.map((b) => [0, 1, 2, 4, 5, 6, 8, 9, 10].map((e) => b.matrix.elements[e]));
      if (prev) {
        let jump = 0;
        for (let i = 0; i < now.length; i++) for (let a = 0; a < 9; a++) jump = Math.max(jump, Math.abs(now[i][a] - prev[i][a]));
        rows.push({ t, jump, stage: t < 3 ? 'level' : t < 6 ? 'ramp' : 'held' });
      }
      prev = now;
    }
  } finally { cr.dispose(); }
  return rows;
}

test('cyclePh: a beat that quickens moves on at its own speed; the phase never jumps when the rate changes', () => {
  assert.equal(typeof cyclePh, 'function', 'creatures/anim.js exports cyclePh');
  const A = { t: 47.3, dt: 1 / 60 };
  let last = cyclePh(A, 'ph', 1.15), worst = 0;
  for (let i = 0; i < 600; i++) {
    const hz = 1.15 + 0.5 * Math.min(1, i / 300);                      // the rate climbs 1.15 → 1.65 Hz over 5 s
    const p = cyclePh(A, 'ph', hz);
    let d = p - last; if (d < 0) d += 1;                               // wraps at 1
    worst = Math.max(worst, Math.abs(d - hz * A.dt));
    last = p; A.t += A.dt;
  }
  // old: sin(A.t * hz * TAU) moved by A.t * Δhz extra: 47.3 s × 0.0017 Hz = 0.08 beat per frame on top of the beat
  assert.ok(worst < 1e-9, `the phase strayed ${worst} beat from rate × dt`);
  const B = { t: 12, dt: 0 };
  const p0 = cyclePh(B, 'ph', 2); B.dt = 0; assert.equal(cyclePh(B, 'ph', 3), p0, 'paused (dt 0): the wings hold still');
  assert.ok(Math.abs(p0 - ((12 * 2) % 1)) < 1e-12, 'the first pose is where A.t × hz put it');
});

test('a flying creature that climbs harder and harder: the wings beat faster, they never jump (pegasus, gryphon, dragon, harpy, phoenix)', () => {
  for (const [n, type] of FLIERS.entries()) {
    const rows = fly(type, 12 + n);       // ids 12–16 start the animation clock 19.4, 1.0, 2.7, 4.3, 5.9 s in
    const held = Math.max(...rows.filter((r) => r.stage === 'held' && r.t > 7).map((r) => r.jump));
    const ramp = Math.max(...rows.filter((r) => r.stage === 'ramp').map((r) => r.jump));
    if (PRINT) console.log(type, JSON.stringify({ held: +held.toFixed(4), ramp: +ramp.toFixed(4), ratio: +(ramp / held).toFixed(2) }));
    // the fastest the wings legitimately move in a frame is at the top beat rate (held climb); while the rate rises
    // they must stay within that (plus the slow change of stroke size and pitch with the climb)
    // old: pegasus 0.542 in a frame on the ramp against 0.141 at the top beat rate (3.9×), gryphon 1.7×, dragon 2.0×,
    // harpy 2.3×, phoenix 2.5×; now 0.98–1.00× for all five
    assert.ok(ramp < held * 1.1, `${type}: a wing bone matrix moved ${ramp.toFixed(3)} in one frame while the climb grew (${held.toFixed(3)} at the top beat rate)`);
  }
});
