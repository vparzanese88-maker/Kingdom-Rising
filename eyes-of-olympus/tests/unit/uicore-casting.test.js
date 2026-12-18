// Power casting from the controller's side, against a stub game: keys cast world-wide powers at once, the pad's
// hotbar only arms them (A releases them), point powers wait for a target, world-enders ask first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPowerCasting } from '../../src/game/powerCasting.js';
import { EventBus } from '../../src/core/events.js';

function stubGame() {
  const casts = [];
  const pressed = new Set(), held = new Set();
  const modals = [];
  const game = {
    events: new EventBus(),
    sim: { canCast: () => ({ ok: true }), castPower: (id, t, o) => { casts.push({ id, x: t.x, z: t.z, phase: o && o.phase }); return { ok: true }; } },
    input: { mouse: { pressed: 0, buttons: 0, x: 0, y: 0 }, wasPressed: (a) => pressed.has(a), isDown: (a) => held.has(a) },
    settings: { get: () => undefined },
    ui: { toast: () => {}, modal: (o) => { modals.push(o); return Promise.resolve(game.answer || 'cancel'); } },
    engine: { cameraRig: { focus: { x: 5, y: 0, z: 7 } } },
    state: { people: [], creatures: [], fauna: [], buildings: [], rivals: [] },
  };
  const ctl = { selectedPower: null, hover: { x: 1, y: 2, z: 3 }, brushScale: 1, summonStance: 'guard', powerShape: 'beast', powerVariant: null };
  const casting = createPowerCasting(game, ctl, () => null);
  return { game, ctl, casting, casts, pressed, held, modals };
}

test('a key on a world-wide power casts it at once; arming it (pad hotbar) waits for the cast button', async () => {
  const { ctl, casting, casts, pressed } = stubGame();
  casting.select('rain');
  await Promise.resolve();
  assert.deepEqual(casts.map((c) => c.id), ['rain']);
  assert.equal(ctl.selectedPower, null, 'nothing stays armed after a world-wide power');

  casts.length = 0;
  assert.equal(casting.arm('rain'), true);
  assert.equal(ctl.selectedPower, 'rain');
  casting.update(0.016, true, false);
  assert.equal(casts.length, 0, 'stepping onto it does not cast it');
  pressed.add('padCast');
  casting.update(0.016, true, false);
  await Promise.resolve();
  assert.deepEqual(casts.map((c) => c.id), ['rain']);
  assert.equal(ctl.selectedPower, null);
});

test('an armed point power casts where the aim is, and stays armed for the next cast', () => {
  const { ctl, casting, casts, pressed } = stubGame();
  casting.arm('lightning');
  pressed.add('padCast');
  casting.update(0.016, true, false);
  assert.deepEqual(casts.map((c) => [c.id, c.x, c.z]), [['lightning', 1, 3]]);
  assert.equal(ctl.selectedPower, 'lightning');
});

test('a world-ender armed from the pad still asks before anything happens', async () => {
  const { game, ctl, casting, casts, pressed, modals } = stubGame();
  casting.arm('world_end');
  pressed.add('padCast');
  casting.update(0.016, true, false);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(modals.length, 1);
  assert.equal(casts.length, 0, 'declined: nothing is cast');
  game.answer = 'cast';
  casting.arm('world_end');
  casting.update(0.016, true, false);
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(casts.map((c) => c.id), ['world_end']);
  assert.equal(ctl.selectedPower, null);
});
