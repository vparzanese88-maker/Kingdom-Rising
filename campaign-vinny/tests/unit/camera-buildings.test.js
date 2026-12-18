// The camera never stands inside a building: the orbiting (divine) camera rises over the roof of a building it would
// stand within (street views at age IV ended up inside a temple), and the follow camera of a descended body pulls in
// in front of a wall between it and the body.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildingLift, buildingClearance, createCameraRig } from '../../src/render/cameraRig.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { heightAt } from '../../src/sim/world.js';

const flat = () => 0;
const DEFS = { hall: { w: 10, d: 20, h: 8 }, ring: { w: 4, d: 4, h: 6, shape: 'ring' } };
const defOf = (t) => DEFS[t];

test('buildingLift: inside a footprint below the roof → the rise that clears it; outside, above, or a ring wall → 0', () => {
  const hall = { x: 0, z: 0, rot: 0, type: 'hall' };
  const top = 8 * 1.25;                                   // a little over the catalogue height (ridges, finials)
  assert.ok(Math.abs(buildingLift(0, 4, 0, [hall], defOf, flat, 2) - (top + 2 - 4)) < 1e-9);
  assert.equal(buildingLift(12, 4, 0, [hall], defOf, flat, 2), 0, 'beside it');
  assert.equal(buildingLift(0, top + 2.5, 0, [hall], defOf, flat, 2), 0, 'over the roof');
  assert.ok(buildingLift(0, 4, 11.5, [hall], defOf, flat, 2) > 0, 'its long side runs along z');
  // turned a quarter: the long side now runs along x
  const turned = { ...hall, rot: Math.PI / 2 };
  assert.ok(buildingLift(11.5, 4, 0, [turned], defOf, flat, 2) > 0);
  assert.equal(buildingLift(0, 4, 11.5, [turned], defOf, flat, 2), 0);
  // the ground it stands on counts, and so does a building floated up by aether
  assert.equal(buildingLift(0, 4, 0, [hall], defOf, () => 30, 2), 0, 'the point is under the hill the hall stands on');
  assert.ok(buildingLift(0, 18, 0, [{ ...hall, floating: true }], defOf, flat, 2) > 0, 'a floating hall reaches higher');
  assert.equal(buildingLift(0, 2, 0, [{ x: 0, z: 0, rot: 0, type: 'ring' }], defOf, flat, 2), 0, 'no inside to a ring wall');
  assert.equal(buildingLift(0, 2, 0, [], defOf, flat, 2), 0);
});

test('buildingClearance: where the sight line from the body to the camera enters a building', () => {
  const hall = { x: 0, z: 0, rot: 0, type: 'hall' };
  // body 20 m south of the hall, camera 20 m north of it, both low: the line runs through the hall
  const k = buildingClearance(0, 1, -20, 0, 5, 20, [hall], defOf, flat, 0.4);
  const nearFace = -(20 * 0.5 * 1.12 + 0.4);              // the grown box's south face
  assert.ok(Math.abs(k - (nearFace + 20) / 40) < 1e-9, `entered at ${k}`);
  assert.equal(buildingClearance(0, 1, -20, 0, 30, 20, [hall], defOf, flat, 0.4) < 1, true, 'a line climbing steeply still clips the near eave');
  assert.equal(buildingClearance(0, 25, -20, 0, 30, 20, [hall], defOf, flat, 0.4), 1, 'a flier over the roofs');
  assert.equal(buildingClearance(20, 1, -20, 20, 5, 20, [hall], defOf, flat, 0.4), 1, 'a line beside it');
  assert.equal(buildingClearance(0, 1, 0, 0, 5, 30, [hall], defOf, flat, 0.4), 1, 'the body is inside it (nothing to gain)');
});

test('the divine camera at street height over an age-IV city never stands inside a building', () => {
  const events = new EventBus();
  const sim = new Simulation(events);
  sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  sim.debug.setAge(4);
  const w = sim.state.world, surface = (x, z) => Math.max(heightAt(w, x, z), w.seaLevel);
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 30000);
  const game = { events, sim, mode: 'play', get state() { return sim.state; } };
  const engine = { camera };
  const rig = createCameraRig(game, engine);
  // the tallest box buildings of the city
  const tall = sim.state.buildings.filter((b) => { const d = BUILDING_BY_ID[b.type]; return d && !d.shape && d.h >= 9 && b.status !== 'ruin'; })
    .sort((a, b) => BUILDING_BY_ID[b.type].h - BUILDING_BY_ID[a.type].h).slice(0, 6);
  assert.ok(tall.length >= 3, `an age-IV city has tall buildings (${tall.length})`);
  const pitch = 0.3, dist = 40;
  for (const b of tall) {
    const def = BUILDING_BY_ID[b.type];
    // aim so that the bare orbit pose would put the lens in the middle of the building, a few metres up
    const yaw = 0.7, fx = b.x - Math.sin(yaw) * Math.cos(pitch) * dist, fz = b.z - Math.cos(yaw) * Math.cos(pitch) * dist;
    rig.mode = 'divine';
    rig.flyTo({ x: fx, z: fz, dist, pitch, yaw }, 0);
    for (let i = 0; i < 6; i++) rig.update(1 / 30);
    const p = camera.position;
    const bare = surface(fx, fz) + Math.sin(pitch) * dist;
    assert.ok(bare < surface(b.x, b.z) + def.h, `${b.type}: the bare orbit would be inside (${bare.toFixed(1)} < ${(surface(b.x, b.z) + def.h).toFixed(1)})`);
    assert.equal(buildingLift(p.x, p.y, p.z, sim.state.buildings, (t) => BUILDING_BY_ID[t], surface, 0), 0, `${b.type}: the camera is out of every building`);
    assert.ok(p.y > surface(b.x, b.z) + def.h, `${b.type}: over its roof`);
  }
});
