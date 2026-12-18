// Divine Plans on the god's side of the click (src/game/planRules.js, src/game/placement.js, the controller's building
// verbs) over the real civ sim: the ghost is red with the city's reason, and the click refused, wherever a road would
// run through the Great Hearth or a house, begin inside one, or a building would stand on the god's road; and once a
// people has fallen the tools say no one is left instead of reporting work that will never be done.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlacement } from '../../src/game/placement.js';
import { createController } from '../../src/game/controller.js';
import { buildingAt, PEOPLE_GONE } from '../../src/game/planRules.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { makeSim, run } from './civ-kit.js';

function harness(seed = 7) {
  const sim = makeSim({ seed });
  run(sim, 30);
  const pressed = new Set(), held = new Set(), toasts = [];
  const mouse = { clicked: 0, wheel: 0, wheelMod: 0, x: 0, y: 0 };
  const game = {
    events: sim.events, sim, get state() { return sim.state; }, mode: 'play',
    input: { mouse, wasPressed: (a) => pressed.has(a), isDown: (a) => held.has(a) },
    ui: { toast: (t, k) => toasts.push([t, k]) },
  };
  const ctl = { hover: null, selectedPower: null, selectPower: () => {} };
  const P = createPlacement(game, ctl);
  const frame = (o = {}) => { mouse.clicked = o.click ? 1 : 0; const r = P.update(0.2, true, false); mouse.clicked = 0; return r; };
  const at = (x, z) => { ctl.hover = { x, y: 0, z }; };
  return { sim, game, ctl, P, toasts, frame, at };
}
/** A stretch of open ground in reach where a 50 m raised road is accepted: its middle. */
function openStretch(sim) {
  const c = sim.state.civ.center;
  for (let d = 70; d < 240; d += 15) for (let k = 0; k < 16; k++) {
    const a = k * 0.39, x = Math.round(c.x + Math.cos(a) * d), z = Math.round(c.z + Math.sin(a) * d);
    if (!sim.api.canLayRoad(x - 25, z, x + 25, z, { snap: false }).ok) continue;
    if (!sim.api.canPlace('shelter', x, z + 30, 0).ok) continue;
    return { x, z };
  }
  throw new Error('no open stretch');
}

test('buildingAt: inside a turned footprint, not beside it; fields, walls and gone rubble do not count', () => {
  const B = (type, x, z, rot = 0, extra = {}) => ({ id: x * 100 + z, type, x, z, rot, status: 'active', data: {}, ...extra });
  const w = BUILDING_BY_ID.shelter.w, d = BUILDING_BY_ID.shelter.d;
  const st = { buildings: [B('shelter', 0, 0), B('shelter', 100, 0, Math.PI / 4), B('farm', 200, 0), B('campfire', 300, 0, 0, { status: 'ruin', data: { raw: 1 } })] };
  assert.equal(buildingAt(st, 0, 0).type, 'shelter');
  assert.equal(buildingAt(st, w / 2 + 0.5, 0).type, 'shelter', 'within the margin');
  assert.equal(buildingAt(st, w / 2 + 3, 0), null, 'beside it');
  assert.equal(buildingAt(st, 100 + (w / 2 + 0.5) * Math.SQRT1_2, -(w / 2 + 0.5) * Math.SQRT1_2) !== null, true, 'along its turned axis');
  assert.equal(buildingAt(st, 100 + Math.hypot(w, d) / 2 + 1.5, 0), null, 'past its turned corner');
  assert.equal(buildingAt(st, 200, 0), null, 'a field');
  assert.equal(buildingAt(st, 300, 0), null, 'rubble');
});

test('a road\'s first end inside a house is red, and the click does not take it', () => {
  const h = harness();
  const st = h.sim.state;
  const home = st.buildings.find((b) => b.civId === 0 && b.type !== 'campfire' && !BUILDING_BY_ID[b.type].shape && b.status !== 'ruin');
  assert.ok(home, 'a house stands');
  assert.ok(h.P.beginRoad());
  h.at(home.x, home.z); h.frame();
  const inside = buildingAt(st, h.P.x, h.P.z);
  assert.ok(inside, 'the (snapped) first end lies inside a building');
  assert.equal(h.P.ok, false);
  assert.match(h.P.reason, new RegExp('^Begin the road beside the ' + inside.name));
  h.frame({ click: true });
  assert.equal(h.P.road, null, 'no first end');
});

test('the road tool turns red over a building and refuses the click; nothing is paved', () => {
  const h = harness();
  const st = h.sim.state, c = st.civ.center;
  assert.ok(h.P.beginRoad());
  h.P.setRaise(true);
  h.at(c.x - 60, c.z); h.frame({ click: true });
  assert.ok(h.P.road, 'the first end is set');
  h.at(c.x + 60, c.z); h.frame();
  assert.equal(h.P.ok, false, 'the ghost is red');
  assert.match(h.P.reason, /in the way/);
  const roads0 = st.roads.length;
  h.frame({ click: true });
  assert.equal(st.roads.length, roads0, 'no road was laid');
  assert.match(h.toasts[h.toasts.length - 1][0], /in the way/);
});

test('a building over the god\'s raised road is red and refused, and the same road is not laid twice', () => {
  const h = harness();
  const st = h.sim.state, A = h.sim.api;
  const s = openStretch(h.sim);
  assert.ok(A.layRoad(s.x - 25, s.z, s.x + 25, s.z, { raise: true, snap: false }).ok, 'a raised road is laid');
  assert.ok(h.P.begin('shelter'));
  h.P.setRaise(true);
  h.at(s.x, s.z); h.frame();
  assert.equal(h.P.ok, false, 'the ghost is red over the road');
  assert.match(h.P.reason, /road/i);
  const n0 = st.buildings.length;
  h.frame({ click: true });
  assert.equal(st.buildings.length, n0, 'nothing was raised on the road');
  assert.match(h.toasts[h.toasts.length - 1][0], /road/i);
  // the same road again: refused, nothing stacked
  const r0 = st.roads.length;
  assert.equal(A.layRoad(s.x - 25, s.z, s.x + 25, s.z, { raise: true, snap: false }).ok, false);
  assert.equal(st.roads.length, r0);
});

function controllerOn(sim) {
  const log = [];
  const game = {
    mode: 'play', paused: false, speed: 1, events: sim.events, sim, get state() { return sim.state; },
    input: { mouse: { x: 0, y: 0, dx: 0, dy: 0, wheel: 0, buttons: 0, pressed: 0, clicked: 0 }, device: 'mouse', wasPressed: () => false, isDown: () => false, axis: () => 0, bindingLabel: () => 'F5' },
    settings: { get: () => undefined },
    engine: { cameraRig: { focus: { x: 0, y: 0, z: 0 }, mode: 'divine', pan() {}, rotate() {}, zoom() {}, limits: {} } },
    save: { list: async () => [] }, hasUnsavedProgress: () => false, setPaused() {}, togglePause() {}, setSpeed() {},
    ui: { toast: (t) => log.push(t), isPointerOverUI: () => false, isModalOpen: () => false, closePanels: () => false, openPauseMenu() {} },
  };
  return { ctl: createController(game), log };
}

test('a fallen people: Demolish says no one is left (no "razing"), and so do the road tool and repair', () => {
  const sim = makeSim({ seed: 7 });
  run(sim, 30);
  const st = sim.state;
  const house = st.buildings.find((b) => b.civId === 0 && b.type !== 'campfire' && b.status !== 'ruin' && b.progress >= 1);
  assert.ok(house, 'a finished building');
  const { ctl, log } = controllerOn(sim);
  // alive: demolish works as before
  ctl.select({ kind: 'building', id: house.id });
  // the people fall
  for (const p of st.people) if (p.civId === 0) p.alive = false;
  st.civ.alive = false;
  const r = ctl.demolishSelected();
  assert.equal(r.ok, false);
  assert.equal(log[log.length - 1], PEOPLE_GONE.demolish);
  assert.equal(house.data.raze, undefined, 'nothing is condemned');
  assert.ok(!log.some((l) => /begin to tear down/.test(l)));
  ctl.repairSelected();
  assert.equal(log[log.length - 1], PEOPLE_GONE.prioritiseRepair);
  assert.equal(ctl.beginRoad(), false, 'the road tool does not open');
  assert.equal(log[log.length - 1], PEOPLE_GONE.road);
});
