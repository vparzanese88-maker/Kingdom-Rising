// The Divine Plans tool from the controller's side (src/game/placement.js) on the real civ sim: the ghost's verdict
// follows the cursor, a click ordains, Shift (or the toggle) raises, R turns, the road tool takes two clicks and
// chains, Esc steps back; and the key bindings and HUD helpers it relies on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlacement } from '../../src/game/placement.js';
import { ACTIONS, PAD_ACTIONS } from '../../src/core/input.js';
import { BUILDINGS, BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { EMPHASES } from '../../src/sim/civ/emphasis.js';
import { CAT_ORDER, CAT_COLOR, EMPHASIS_ICON, costHtml, effectWords } from '../../src/ui/hud/build.js';
import { hasIcon } from '../../src/ui/icons.js';
import { makeSim, run } from './civ-kit.js';

function harness(seed = 7) {
  const sim = makeSim({ seed });
  const pressed = new Set(), held = new Set(), toasts = [];
  const mouse = { clicked: 0, wheel: 0, wheelMod: 0, x: 0, y: 0 };
  const game = {
    events: sim.events, sim, get state() { return sim.state; }, mode: 'play',
    input: { mouse, wasPressed: (a) => pressed.has(a), isDown: (a) => held.has(a) },
    ui: { toast: (t, k) => toasts.push([t, k]) },
  };
  const ctl = { hover: null, selectedPower: null, selectPower: () => {} };
  const P = createPlacement(game, ctl);
  const frame = (o = {}) => { mouse.clicked = o.click ? 1 : o.right ? 2 : 0; const r = P.update(0.2, true, false); pressed.clear(); mouse.clicked = 0; return r; };
  const at = (x, z) => { ctl.hover = { x, y: 0, z }; };
  return { sim, game, ctl, P, pressed, held, toasts, frame, at };
}
function spot(sim, type, dmin = 40) {
  const c = sim.state.civ.center;
  for (let d = dmin; d < 260; d += 8) for (let k = 0; k < 24; k++) {
    const a = k * 0.2618 + d * 0.01, x = Math.round(c.x + Math.cos(a) * d), z = Math.round(c.z + Math.sin(a) * d);
    // the tool turns a building to face the hearth: test the spot the way it will be placed
    const rot = Math.round(Math.atan2(c.x - x, c.z - z) / (Math.PI / 12)) * (Math.PI / 12);
    if (sim.api.canPlace(type, x, z, rot).ok) return { x, z };
  }
  throw new Error('no spot for ' + type);
}

test('the build, council, rotate and raise keys are bound, and do not collide in their context', () => {
  const byId = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));
  assert.deepEqual(byId.buildPalette.keys, ['KeyB']);
  assert.deepEqual(byId.panelCouncil.keys, ['KeyK']);
  assert.deepEqual(byId.rotatePlacement.keys, ['KeyR']);
  assert.ok(byId.placeRaise.keys.includes('ShiftLeft'));
  for (const id of ['buildPalette', 'panelCouncil', 'rotatePlacement', 'placeRaise']) {
    const me = byId[id];
    for (const other of ACTIONS) {
      if (other.id === id) continue;
      const same = me.context === 'any' || other.context === 'any' || me.context === other.context;
      if (same) for (const k of me.keys) assert.ok(!other.keys.includes(k), `${id} and ${other.id} both use ${k}`);
    }
  }
  assert.ok(PAD_ACTIONS.some((a) => a.id === 'buildPalette') && PAD_ACTIONS.some((a) => a.id === 'panelCouncil'), 'the pad can be given the two panels');
});

test('a building in hand: the verdict follows the cursor, a click ordains it, and it stays in hand', () => {
  const { sim, P, at, frame, game } = harness();
  const placed = [];
  game.events.on('ui:placed', (e) => placed.push(e));
  assert.equal(P.begin('temple'), false, 'a later age’s building cannot be taken in hand');
  assert.equal(P.begin('shelter'), true);
  assert.equal(P.active, true);
  const c = sim.state.civ.center;
  at(c.x, c.z);                              // on the hearth
  frame();
  assert.equal(P.valid, true);
  assert.equal(P.ok, false);
  assert.match(P.reason, /overlap/i);
  const s = spot(sim, 'shelter');
  at(s.x, s.z);
  frame();
  assert.equal(P.ok, true, P.reason);
  assert.ok(Math.abs(Math.sin(P.rot) * 1 - (c.x - P.x) / Math.hypot(c.x - P.x, c.z - P.z)) < 0.3, 'it faces the hearth');
  const before = sim.state.buildings.length;
  assert.equal(frame({ click: true }), true, 'the click is the tool’s');
  assert.equal(sim.state.buildings.length, before + 1);
  const b = sim.state.buildings[sim.state.buildings.length - 1];
  assert.equal(b.type, 'shelter');
  assert.equal(b.data.ordained, 1);
  assert.ok(b.progress < 1, 'ordained: the city builds it');
  assert.equal(placed.length, 1);
  assert.equal(placed[0].ok, true);
  assert.equal(placed[0].raise, false);
  assert.equal(P.active, true, 'still in hand for the next one');
  frame();
  assert.equal(P.ok, false, 'the same spot is now taken');
});

test('Shift held or the toggle raises it complete; R turns it; Esc and right-click put it away', () => {
  const { sim, P, at, frame, held, pressed, game } = harness(23);
  const modes = [];
  game.events.on('ui:placement', (e) => modes.push(e.raise));
  P.begin('shelter');
  const s = spot(sim, 'shelter');
  at(s.x, s.z);
  frame();
  const r0 = P.rot;
  pressed.add('rotatePlacement');
  frame();
  assert.ok(Math.abs(P.rot - r0 - Math.PI / 4) < 1e-6, 'R turns it an eighth');
  P.rotate(-1);
  frame();
  assert.ok(Math.abs(P.rot - r0) < 1e-6);
  held.add('placeRaise');
  frame();
  assert.equal(P.raise, true);
  assert.equal(modes.at(-1), true);
  frame({ click: true });
  const b = sim.state.buildings[sim.state.buildings.length - 1];
  assert.equal(b.progress, 1, 'raised: complete at once');
  assert.equal(b.data.raised, 1);
  held.clear();
  frame();
  assert.equal(P.raise, false, 'letting go of Shift goes back to ordaining');
  P.setRaise(true);
  frame();
  assert.equal(P.raise, true, 'the toggle holds it');
  P.setRaise(false);
  // right-click puts it away
  frame({ right: true });
  assert.equal(P.active, false);
  // so does Esc (the controller's cancel ladder calls cancelStep)
  P.begin('shelter');
  assert.equal(P.cancelStep(), true);
  assert.equal(P.active, false);
  // arming a power puts the building away
  P.begin('shelter');
  game.events.emit('ui:powerSelected', { powerId: 'lightning' });
  assert.equal(P.active, false);
});

test('the road tool: two clicks lay it (ordained or raised), the next stretch chains on, Esc drops the first end', () => {
  const { sim, P, at, frame, held } = harness(7);
  const c = sim.state.civ.center;
  P.beginRoad();
  assert.equal(P.kind, 'road');
  // a clear stretch of land: try a few directions
  let a = null, b = null;
  for (let k = 0; k < 16 && !a; k++) {
    const ang = k * 0.39, ax = Math.round(c.x + Math.cos(ang) * 60), az = Math.round(c.z + Math.sin(ang) * 60), bx = Math.round(c.x + Math.cos(ang) * 110), bz = Math.round(c.z + Math.sin(ang) * 110);
    if (sim.api.canLayRoad(ax, az, bx, bz).ok) { a = { x: ax, z: az }; b = { x: bx, z: bz }; }
  }
  assert.ok(a, 'some clear ground for a road');
  at(a.x, a.z); frame(); frame({ click: true });
  assert.ok(P.road, 'the first end is set');
  assert.equal(P.cancelStep(), true);
  assert.equal(P.road, null, 'Esc drops the first end');
  assert.equal(P.active, true, '… but keeps the tool');
  at(a.x, a.z); frame(); frame({ click: true });
  at(b.x, b.z); frame();
  assert.equal(P.ok, true, P.reason);
  assert.ok(P.len > 40);
  frame({ click: true });
  const will = sim.state.civ.will;
  assert.equal(will.roads.length, 1, 'an ordained road plan');
  assert.ok(P.road && Math.abs(P.road.ax - P.bx) < 1e-6, 'the next stretch starts where this one ended');
  // a raised stretch from there
  held.add('placeRaise');
  const n0 = sim.state.roads.length;
  const back = { x: Math.round((a.x + b.x) / 2 + (b.z - a.z) * 0.6), z: Math.round((a.z + b.z) / 2 - (b.x - a.x) * 0.6) };
  at(back.x, back.z); frame();
  if (P.ok) { frame({ click: true }); assert.ok(sim.state.roads.length > n0, 'raised: paved at once'); assert.ok(sim.state.roads.slice(n0).every((r) => r.g === 1)); }
  // the builders lay the ordained one
  run(sim, 240);
  assert.equal(will.roads.length, 0, 'the ordained road was laid within two days');
});

test('HUD helpers: every category and emphasis has a colour and an icon; costs and effects read in words', () => {
  for (const d of BUILDINGS) if (d.cat !== 'divine') { assert.ok(CAT_ORDER.includes(d.cat), d.cat); assert.ok(CAT_COLOR[d.cat]); assert.ok(hasIcon('cat:' + d.cat)); }
  for (const e of EMPHASES) assert.ok(hasIcon(EMPHASIS_ICON[e]), e);
  const html = costHtml({ wood: 12, stone: 4 }, { wood: 20, stone: 1 });
  assert.match(html, /12/);
  assert.match(html, /class="eoh-cost short"[^]*4/, 'what the stores lack is marked');
  assert.match(costHtml({}), /nothing/);
  const words = effectWords(BUILDING_BY_ID.farm).join(' · ');
  assert.match(words, /farmer|worker/i);
  assert.match(effectWords(BUILDING_BY_ID.shelter).join(' '), /Homes for/);
});

test('the ghost (render/placement.js) follows the tool: a box the size of the building, green or red, and ordained roads shown', async () => {
  const { createPlacementView } = await import('../../src/render/placement.js');
  const { sim, game, ctl, P, at, frame } = harness(7);
  game.controller = ctl;
  ctl.placement = P;
  const view = createPlacementView(game);           // no engine: draws into detached groups
  view.update(0.016);
  assert.equal(view.root.visible, false, 'nothing in hand: nothing drawn');
  P.begin('shelter');
  const s = spot(sim, 'shelter');
  at(s.x, s.z); frame();
  view.update(0.016);
  assert.equal(view.root.visible, true);
  const box = view.root.children.find((o) => o.isMesh && o.geometry.type === 'BoxGeometry');
  assert.ok(box.visible);
  const d = BUILDING_BY_ID.shelter;
  assert.equal(box.scale.x, d.w); assert.equal(box.scale.z, d.d);
  assert.ok(box.material.color.g > box.material.color.r, 'green where it can stand');
  const c = sim.state.civ.center;
  at(c.x, c.z); frame();
  view.update(0.016);
  assert.equal(P.ok, false);
  assert.ok(box.material.color.r > box.material.color.g, 'red where it cannot');
  P.end();
  view.update(0.016);
  assert.equal(view.root.visible, false, 'the tool put away: the ghost goes');
  // a road the god ordained shows as a ribbon until the builders have laid it
  assert.ok(view.plans.every((m) => !m.visible));
  let laid = false;
  for (let k = 0; k < 16 && !laid; k++) { const ang = k * 0.39; laid = sim.api.layRoad(c.x + Math.cos(ang) * 60, c.z + Math.sin(ang) * 60, c.x + Math.cos(ang) * 110, c.z + Math.sin(ang) * 110, {}).ok; }
  assert.ok(laid, 'a road was ordained');
  view.update(0.016);
  assert.equal(view.plans.filter((m) => m.visible).length, 1);
  run(sim, 240);
  view.update(0.016);
  assert.ok(view.plans.every((m) => !m.visible), 'laid: the ribbon goes');
  // a raised work gets its column of light, which fades
  game.events.emit('building:raised', { b: sim.state.buildings[sim.state.buildings.length - 1] });
  for (let i = 0; i < 8; i++) view.update(0.5);
});
