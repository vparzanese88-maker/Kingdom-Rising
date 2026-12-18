// The follow camera keeps the god's body in view: a tree between the lens and the body is found along the sight
// line (the rig then pulls in in front of it), and the ascent starts above the treetops (formControl).
import test from 'node:test';
import assert from 'node:assert/strict';
import { sightClearance } from '../../src/render/cameraRig.js';
import { createFormControl, ASCENT_DIST, ASCENT_PITCH } from '../../src/game/formControl.js';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { heightAt } from '../../src/sim/world.js';

const flat = () => 0;

test('sightClearance: a clear line is 1; an oak half way along blocks it where its crown is entered', () => {
  // body at the origin (1 m up), camera 12 m behind and 4 m up
  assert.equal(sightClearance(0, 1, 0, 0, 5, 12, [], flat), 1);
  const oak = { x: 0, z: 6, kind: 'oak', scale: 1, state: 0 };
  const k = sightClearance(0, 1, 0, 0, 5, 12, [oak], flat);
  assert.ok(k > 0 && k < 0.5, `entered before the middle: ${k}`);
  // a trunk is thin: a pine 1.5 m to the side of the line, below its crown, does not block it
  const pineAside = { x: 1.5, z: 3, kind: 'pine', scale: 1, state: 0 };
  assert.equal(sightClearance(0, 1, 0, 0, 1.2, 12, [pineAside], flat), 1);
  // …but a pine right on the line does
  assert.ok(sightClearance(0, 1, 0, 0, 1.2, 12, [{ x: 0, z: 4, kind: 'pine', scale: 1, state: 0 }], flat) < 0.4);
});

test('sightClearance ignores what cannot be helped or is not there: a crown over the body, stumps, trees behind the camera, a line above the treetops', () => {
  assert.equal(sightClearance(0, 5, 0, 0, 9, 12, [{ x: 1, z: 1, kind: 'oak', scale: 1, state: 0 }], flat), 1, 'the body is inside this crown (a bird in an oak)');
  assert.equal(sightClearance(0, 1, 0, 0, 5, 12, [{ x: 0, z: 6, kind: 'oak', scale: 1, state: 3 }], flat), 1, 'a stump');
  assert.equal(sightClearance(0, 1, 0, 0, 5, 12, [{ x: 0, z: 20, kind: 'oak', scale: 1, state: 0 }], flat), 1, 'beyond the camera');
  assert.equal(sightClearance(0, 30, 0, 0, 40, 12, [{ x: 0, z: 6, kind: 'oak', scale: 1, state: 0 }], flat), 1, 'a flier over the crowns');
  // ground height counts: the same oak on a 25 m bank now reaches the line of a body 30 m up
  assert.ok(sightClearance(0, 30, 0, 0, 34, 12, [{ x: 0, z: 6, kind: 'oak', scale: 1, state: 0 }], () => 25) < 1);
});

function formHarness() {
  const sim = new Simulation(new EventBus());
  sim.newGame({ seed: 4242, godId: 'zeus', peopleId: 'pedioi' });
  const flights = [];
  const rig = {
    mode: 'divine', yaw: 0.4, pitch: 0.3, dist: 12, focus: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 },
    follow(fn) { this.followFn = fn || null; if (fn) this.mode = 'follow'; },
    flyTo(t, s) { flights.push({ ...t, s }); },
  };
  const game = { mode: 'play', sim, get state() { return sim.state; }, engine: { cameraRig: rig }, input: { axis: () => 0, isDown: () => false, wasPressed: () => false }, ui: null };
  const ctl = { hover: null, lastForm: null };
  const camera = { right: { x: 1, z: 0 }, fwd: { x: 0, z: -1 } };
  return { sim, game, rig, flights, forms: createFormControl(game, ctl, camera) };
}

test('ascending cuts the camera to a pose above the treetops at once, then rises to the divine view', () => {
  const { sim, game, rig, flights, forms } = formHarness();
  const c = sim.state.civ.center;
  const f = { kind: 'animal', type: 'horse', x: c.x + 30, z: c.z + 30, y: 0, heading: 0 };
  f.y = heightAt(sim.state.world, f.x, f.z);
  sim.state.god.form = f;
  forms.update(0.016, true);
  assert.equal(rig.mode, 'follow');
  rig.position.y = f.y + 3;                         // the follow camera sits low, among the trunks
  sim.state.god.form = null;                        // ascended
  forms.update(0.016, true);
  assert.equal(flights.length, 1, 'the cut happens on the very frame the body is left');
  const cut = flights[0];
  assert.equal(cut.s, 0, 'a cut, not a flight through the crowns');
  assert.equal(cut.x, f.x); assert.equal(cut.z, f.z);
  assert.equal(cut.pitch, ASCENT_PITCH);
  assert.ok(cut.dist >= ASCENT_DIST && cut.dist * Math.sin(cut.pitch) > 40, 'above the tallest crowns');
  forms.update(0.016, true); forms.update(0.016, true);
  assert.equal(flights.length, 2, 'then the rise');
  assert.ok(flights[1].s > 0 && flights[1].dist > cut.dist);
  void game;
});

test('a flier high in the air starts its ascent no lower than its camera already is', () => {
  const { sim, rig, flights, forms } = formHarness();
  const c = sim.state.civ.center;
  const ground = Math.max(heightAt(sim.state.world, c.x, c.z), sim.state.world.seaLevel);
  sim.state.god.form = { kind: 'animal', type: 'eagle', x: c.x, z: c.z, y: ground + 120, heading: 0 };
  forms.update(0.016, true);
  rig.position.y = ground + 130;
  sim.state.god.form = null;
  forms.update(0.016, true);
  const cut = flights[0];
  assert.ok(cut.dist * Math.sin(cut.pitch) >= 129, `starts at its own height: ${cut.dist * Math.sin(cut.pitch)}`);
});
