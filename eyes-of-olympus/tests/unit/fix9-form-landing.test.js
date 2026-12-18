// Fix 9, fourth round: a flier's touchdown (the possessed pegasus, the god's eagle, owl, raven and swan) set its height
// onto the ground in one step and cut its speed by half each step: up to 0.97 m down and 20-27 m/s lost in one 7 ms
// step at 144 Hz, a hop the follow camera then chased ("the god descending creatures stutter"). Landing is now a flare
// in the sim (stepFly, the `land` flag): the height eases down at most max(LAND_VMIN, dive) m/s and the speed bleeds
// off over a few tenths of a second. Deterministic: same seed, same inputs, same path; the flare is saved with the form.
// The descent itself never steps either: a dive is braked (LAND_A) from where it can still be stopped at the floor (a
// first flare stopped a 20-32 m/s dive at the skimming height in one step: the body jumped 58 px on screen in a frame),
// and a flare whose floor falls away under a released stick is given up rather than sunk down the cliff.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { FORMS } from '../../src/sim/data/forms.js';
import { heightAt, WORLD } from '../../src/sim/world.js';
import { paramsFor, stepBody } from '../../src/sim/beasts/formControl.js';

const PRINT = !!process.env.FIX9_PRINT;

function newSim() {
  const sim = new Simulation(new EventBus());
  sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  for (const f of FORMS) sim.state.god.forms[f.id] = true;
  return sim;
}
function take(sim, kind) {
  const c0 = sim.state.civ.center;
  if (kind.startsWith('pos:')) {
    const c = sim.api.spawnCreature(kind.slice(4), c0.x - 120, c0.z - 140, { owner: 'god', stance: 'guard', count: 1, scale: 1, silent: true });
    for (let i = 0; i < 5; i++) sim.step(0.1);
    sim.possess(c.id);
  } else sim.api.descend(kind, c0.x - 120, c0.z - 140);
  return sim.state.god.form;
}
/** Take off, climb 1.2 s, glide, then hold "down" from 1.6 s on until it stands; the worst step of the touchdown. */
function touchdown(kind, dt) {
  const sim = newSim(), f = take(sim, kind);
  assert.ok(f, `${kind}: a form`);
  let t = 0, landed = -1, drop = 0, loss = 0, py = f.y, ps = f.speed;
  const path = [];
  for (let i = 0; i < Math.round(8 / dt); i++) {
    sim.api.stepForm(dt, { moveX: 0, moveZ: 1, sprint: false, up: t < 1.2, down: t > 1.6, action: false });
    t += dt;
    if (t > 1.6 && landed < 0) { drop = Math.max(drop, py - f.y); loss = Math.max(loss, ps - f.speed); }
    if (landed < 0 && (f.grounded || f.swim)) landed = t;
    py = f.y; ps = f.speed;
    if (i % 24 === 0) path.push(+f.x.toFixed(6), +f.y.toFixed(6), +f.z.toFixed(6));
  }
  const ground = heightAt(sim.state.world, f.x, f.z);
  return { landed, drop, loss, y: f.y, ground, f, path };
}

const FLIERS = ['pos:pegasus', 'eagle', 'owl', 'raven', 'swan'];

test('a flier lands in a flare: at 144 Hz no step drops it more than 0.25 m or takes more than 2 m/s off its speed', () => {
  for (const kind of FLIERS) {
    const r = touchdown(kind, 1 / 144);
    if (PRINT) console.log(kind, 'landed', r.landed.toFixed(2), 'drop', r.drop.toFixed(3), 'loss', r.loss.toFixed(2));
    assert.ok(r.landed > 0 && r.landed < 7, `${kind}: lands (at ${r.landed.toFixed(2)} s)`);
    // (before: pegasus 0.97 m / 20.3 m/s, eagle 0.71 m / 26.5 m/s, owl 0.53 m, raven 0.50 m, swan 0.75 m in one step)
    assert.ok(r.drop <= 0.25, `${kind}: the touchdown dropped it ${r.drop.toFixed(3)} m in one 7 ms step`);
    assert.ok(r.loss <= 2, `${kind}: the touchdown took ${r.loss.toFixed(2)} m/s off its speed in one 7 ms step`);
    assert.ok(Math.abs(r.y - r.ground) < 0.02 || r.f.swim, `${kind}: stands on the ground (${r.y.toFixed(3)} vs ${r.ground.toFixed(3)})`);
    assert.equal(r.f.land, false, `${kind}: the flare is over once it stands`);
  }
});

test('the flare is frame-rate independent in its outcome and deterministic', () => {
  for (const kind of ['pos:pegasus', 'eagle']) {
    const a = touchdown(kind, 1 / 144), b = touchdown(kind, 1 / 144), c = touchdown(kind, 1 / 30);
    assert.deepEqual(a.path, b.path, `${kind}: same inputs, same path`);
    assert.ok(Math.abs(c.y - c.ground) < 0.02, `${kind}: at 30 Hz it stands on the ground too`);
    assert.ok(Math.abs(a.landed - c.landed) < 0.5, `${kind}: lands at about the same time at 144 and 30 Hz (${a.landed.toFixed(2)} vs ${c.landed.toFixed(2)} s)`);
  }
});

test('a form saved mid-flare loads and lands on the same path', () => {
  const dt = 1 / 144;
  const run = (cut) => {
    let sim = newSim(); take(sim, 'eagle');
    let t = 0; const out = [];
    for (let i = 0; i < Math.round(6 / dt); i++) {
      if (i === cut) { const snap = JSON.parse(JSON.stringify(sim.serialize())); const s2 = new Simulation(new EventBus()); s2.load(snap); sim = s2; }
      const f = sim.state.god.form;
      if (i === cut && cut > 0) assert.equal(f.land, true, 'cut taken mid-flare');
      sim.api.stepForm(dt, { moveX: 0, moveZ: 1, sprint: false, up: t < 1.2, down: t > 1.6, action: false });
      t += dt;
      if (i % 12 === 0) out.push(+f.x.toFixed(6), +f.y.toFixed(6), +f.z.toFixed(6), +f.speed.toFixed(6));
    }
    return out;
  };
  // find a step inside the flare
  const sim = newSim(), f = take(sim, 'eagle'); let t = 0, cut = -1;
  for (let i = 0; i < Math.round(6 / dt) && cut < 0; i++) { sim.api.stepForm(dt, { moveX: 0, moveZ: 1, sprint: false, up: t < 1.2, down: t > 1.6, action: false }); t += dt; if (f.land) cut = i + 1; }
  assert.ok(cut > 0, 'the eagle flares');
  assert.deepEqual(run(cut + 5), run(-1));
});

/** The worst change of the descent rate (m/s) from one step to the next, from the dive to the touchdown. */
function descentSteps(kind, hz) {
  const dt = 1 / hz, sim = newSim(), f = take(sim, kind);
  let t = 0, py = f.y, pvy = 0, worst = 0;
  for (let i = 0; i < Math.round(8 / dt); i++) {
    sim.api.stepForm(dt, { moveX: 0, moveZ: 1, sprint: false, up: t < 1.2, down: t > 1.6, action: false });
    t += dt;
    const vy = (f.y - py) / dt;
    if (t > 1.7) worst = Math.max(worst, Math.abs(vy - pvy));
    py = f.y; pvy = vy;
    if (t > 1.7 && f.grounded) break;
  }
  return { worst, grounded: f.grounded };
}

test('the dive is braked into the flare: the descent rate never changes by more than 2.5 m/s in one step (144, 60, 30 Hz)', () => {
  for (const kind of FLIERS) for (const hz of [144, 60, 30]) {
    const r = descentSteps(kind, hz);
    if (PRINT) console.log(kind, hz, 'worst descent-rate step', r.worst.toFixed(2));
    // (before: the dive stopped in one step at the skimming height — 10-27 m/s; set onto the ground — 18-119 m/s)
    assert.ok(r.grounded, `${kind} at ${hz} Hz: lands`);
    assert.ok(r.worst <= 2.5, `${kind} at ${hz} Hz: the descent rate changed by ${r.worst.toFixed(2)} m/s in one step`);
  }
});

test('a flare over a cliff edge with the stick released is given up: the bird glides on, it does not sink down the cliff', () => {
  // a plateau 20 m high whose edge falls to 0 m over 16 m (x 0…16); the eagle dives from 12 m above it, holding "down"
  // until 1 m short of the edge, then lets go: the flare begun on the plateau is carried over the edge
  const sim = newSim(), G = WORLD.GRID, H = new Float32Array(G * G);
  for (let iz = 0; iz < G; iz++) for (let ix = 0; ix < G; ix++) { const x = ix * WORLD.CELL - WORLD.HALF; H[iz * G + ix] = x <= 0 ? 20 : x >= 16 ? 0 : 20 - 20 * x / 16; }
  const world = { grid: G, height: H, seaLevel: -50 };
  const f = { kind: 'animal', type: 'eagle', x: -30, y: 32, z: 0, heading: Math.PI / 2, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, speed: 15, anim: 'fly', grounded: false, swim: false, leap: false, land: false };
  paramsFor(sim.state, f, null);
  const dt = 1 / 144;
  let flared = false, minAbove = Infinity, worst = 0, py = f.y, pvy = 0;
  for (let i = 0; i < Math.round(4 / dt); i++) {
    stepBody(world, f, { moveX: 1, moveZ: 0, sprint: false, up: false, down: f.x < -1, action: false }, dt);
    const vy = (f.y - py) / dt; if (i > 0) worst = Math.max(worst, Math.abs(vy - pvy)); py = f.y; pvy = vy;
    if (f.land) flared = true;
    if (f.x > 16 && f.x < 40) minAbove = Math.min(minAbove, f.y - heightAt(world, f.x, f.z));
  }
  if (PRINT) console.log('cliff: flared', flared, 'lowest past the foot', minAbove.toFixed(2), 'worst descent-rate step', worst.toFixed(2));
  assert.ok(flared, 'the eagle began its flare on the plateau');
  assert.ok(!f.grounded && f.x > 40, `it flew on past the cliff (x ${f.x.toFixed(1)}, grounded ${f.grounded})`);
  assert.ok(minAbove > 15, `past the foot of the cliff it stays up (${minAbove.toFixed(2)} m above the ground)`);
  assert.ok(worst <= 2.5, `the descent rate changed by ${worst.toFixed(2)} m/s in one step`);
});
