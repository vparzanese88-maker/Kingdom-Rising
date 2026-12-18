// Fix 7 (shell 8) U5: a god's direct weather command is seen within a few sim-seconds (Gentle Rain visibly falls about
// two to three seconds after the cast), while nature's own fronts keep their slow build-up. Real Simulation, real casts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';

function world(seed = 7) {
  const sim = new Simulation(new EventBus());
  sim.newGame({ seed, godId: 'zeus', peopleId: 'pedioi' });
  sim.debug.unlockAll();
  for (let i = 0; i < 40; i++) sim.step(0.25);          // ten seconds of a fair spring morning
  const w = sim.state.weather;
  w.frontUntil = sim.state.time.t + 1000;              // keep nature fair underneath for the length of a test
  return sim;
}
const run = (sim, seconds) => { for (let i = 0; i < seconds * 4; i++) sim.step(0.25); };

test('Gentle Rain: rain is falling visibly within three sim-seconds of the cast (it was ~0.01 for many seconds)', () => {
  const sim = world(), w = sim.state.weather;
  assert.ok(w.rain < 0.01 && w.cloud < 0.4, `a fair sky to start with: cloud ${w.cloud} rain ${w.rain}`);
  assert.equal(sim.castPower('rain').ok, true);
  assert.equal(w.forced.kind, 'rain'); assert.equal(w.forced.byGod, true);
  run(sim, 1);
  assert.ok(w.rain > 0.02, `the first drops after one second: ${w.rain}`);
  run(sim, 2);
  assert.ok(w.rain > 0.25, `rain after three seconds: ${w.rain}`);
  assert.ok(w.cloud > 0.6, `heavy cloud after three seconds: ${w.cloud}`);
  run(sim, 37);
  assert.ok(w.rain > 0.4 && w.rain < 0.65, `still a gentle rain once settled: ${w.rain}`);
  assert.ok(w.lightning < 0.02, 'gentle rain carries no thunder');
});

test('storm, fog, snow and clear skies by the god all show within a few sim-seconds', () => {
  let sim = world(), w = sim.state.weather;
  assert.equal(sim.castPower('storm', { x: 0, z: 200 }).ok, true);
  run(sim, 3);
  assert.ok(w.rain > 0.6 && w.lightning > 0.6 && w.wind > 12, `storm after 3 s: rain ${w.rain} lightning ${w.lightning} wind ${w.wind}`);

  sim = world(); w = sim.state.weather;
  assert.equal(sim.castPower('fog', { x: 0, z: 200 }).ok, true);
  run(sim, 2);
  assert.ok(w.fog > 0.6, `fog after 2 s: ${w.fog}`);

  sim = world(); w = sim.state.weather;                 // spring, ~15 °C: the god's snow must chill the air first
  assert.ok(w.temp > 10, `a mild day: ${w.temp}`);
  assert.equal(sim.castPower('snow', { x: 0, z: 200 }).ok, true);
  run(sim, 7);
  assert.ok(w.snow > 0.3, `snow falling after 7 s: snow ${w.snow} temp ${w.temp}`);
  run(sim, 2);
  assert.ok(w.snow > 0.6, `heavy snow after 9 s: ${w.snow}`);

  sim = world(); w = sim.state.weather;
  sim.api.setWeather('storm', 200, { byGod: true });
  run(sim, 40);
  assert.ok(w.cloud > 0.95 && w.rain > 0.9);
  assert.equal(sim.castPower('clear', { x: 0, z: 200 }).ok, true);
  run(sim, 4);
  assert.ok(w.cloud < 0.3, `the sky parts within four seconds: cloud ${w.cloud}`);
  run(sim, 8);
  assert.ok(w.rain < 0.1, `and the rain stops: ${w.rain}`);
});

test('what dies away under a command keeps its pace: snow thins over seconds under Clear Skies, not at once', () => {
  const sim = world(), w = sim.state.weather;
  sim.api.setWeather('snow', 200, { byGod: true });
  run(sim, 60);
  assert.ok(w.snow > 0.7 && w.temp < 0, `snowing: ${w.snow} at ${w.temp} °C`);
  sim.api.setWeather('clear', 100, { byGod: true });
  run(sim, 1);
  assert.ok(w.snow > 0.3, `the snowfall thins out over seconds: ${w.snow}`);
});

test('natural fronts stay slow: a natural rain front takes many seconds to build', () => {
  const sim = world(), w = sim.state.weather;
  w.nextKind = 'rain'; w.frontUntil = sim.state.time.t;    // nature's own rain front begins now
  run(sim, 0.25);
  assert.equal(w.natural, 'rain'); assert.equal(w.forced, null);
  run(sim, 3);
  assert.ok(w.rain < 0.05, `a natural front is not there yet after 3 s: ${w.rain}`);
  assert.ok(w.cloud < 0.5, `nor its cloud: ${w.cloud}`);
});

test('the faster onset is deterministic and survives a save in the middle of it', () => {
  const a = world(9), b = world(9);
  a.castPower('rain'); b.castPower('rain');
  run(a, 1.5); run(b, 1.5);
  const snap = JSON.parse(JSON.stringify(b.serialize()));
  const c = new Simulation(new EventBus()); c.load(snap);
  run(a, 3); run(b, 3); run(c, 3);
  for (const k of ['cloud', 'rain', 'snow', 'fog', 'wind', 'temp', 'lightning', 'wetness']) {
    assert.equal(a.state.weather[k], b.state.weather[k], k);
    assert.equal(c.state.weather[k], b.state.weather[k], `${k} after a load`);
  }
});
