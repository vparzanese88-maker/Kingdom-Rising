// Controller fixes: Esc shrinks the enlarged map before it opens the pause menu, and F9 asks before a quick load
// throws away progress made since the last save.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createController } from '../../src/game/controller.js';
import { EventBus } from '../../src/core/events.js';

function stubGame({ unsaved = false, quick = true, answer = true } = {}) {
  const pressed = new Set();
  const log = [];
  let mapLarge = false;
  const game = {
    mode: 'play', paused: false, speed: 1,
    events: new EventBus(),
    sim: { canCast: () => ({ ok: true }), castPower: () => ({ ok: true }) },
    input: { mouse: { x: 0, y: 0, dx: 0, dy: 0, wheel: 0, buttons: 0, pressed: 0 }, device: 'mouse', wasPressed: (a) => pressed.has(a), isDown: () => false, axis: () => 0, bindingLabel: () => 'F5' },
    settings: { get: () => undefined },
    engine: { cameraRig: { focus: { x: 0, y: 0, z: 0 }, mode: 'divine', pan() {}, rotate() {}, zoom() {}, limits: {} } },
    state: { god: { form: null, hotbar: [] }, people: [], creatures: [], fauna: [], buildings: [], rivals: [], world: {}, time: { t: 0 } },
    save: { list: async () => (quick ? [{ slot: 'quick' }] : [{ slot: 1 }]) },
    hasUnsavedProgress: () => unsaved,
    loadFromSlot: async (slot) => { log.push('load:' + slot); return true; },
    lastLoadError: null,
    setPaused() {}, togglePause() {}, setSpeed() {},
    ui: {
      hud: { isOpen: (n) => n === 'map' && mapLarge, toggle: (n) => { if (n === 'map') mapLarge = !mapLarge; log.push('toggle:' + n); } },
      closePanels: () => { log.push('closePanels'); return false; },
      openPauseMenu: () => log.push('pause'),
      confirm: async (o) => { log.push('confirm:' + o.title); return answer; },
      toast: (t) => log.push('toast:' + t),
      isPointerOverUI: () => false, isModalOpen: () => false,
    },
  };
  const ctl = createController(game);
  return { game, ctl, log, pressed, setMap: (v) => { mapLarge = v; }, isMap: () => mapLarge };
}

test('Esc shrinks the enlarged map first; the next Esc goes on down the ladder to the pause menu', () => {
  const { ctl, log, setMap, isMap } = stubGame();
  setMap(true);
  ctl.cancel();
  assert.equal(isMap(), false, 'the map is small again');
  assert.ok(!log.includes('pause'), 'no pause menu yet');
  ctl.cancel();
  assert.deepEqual(log.slice(-2), ['closePanels', 'pause']);
});

test('quick load asks first when there is unsaved progress, and loads only on yes', async () => {
  let h = stubGame({ unsaved: true, answer: false });
  await h.ctl.quickLoad();
  assert.ok(h.log.some((l) => l.startsWith('confirm:')), 'asked');
  assert.ok(!h.log.includes('load:quick'), 'kept playing on no');

  h = stubGame({ unsaved: true, answer: true });
  await h.ctl.quickLoad();
  assert.ok(h.log.includes('load:quick'), 'loaded on yes');
});

test('quick load does not ask when nothing would be lost, or when there is no quick save to go back to', async () => {
  let h = stubGame({ unsaved: false });
  await h.ctl.quickLoad();
  assert.ok(!h.log.some((l) => l.startsWith('confirm:')));
  assert.ok(h.log.includes('load:quick'));

  h = stubGame({ unsaved: true, quick: false });
  await h.ctl.quickLoad();
  assert.ok(!h.log.some((l) => l.startsWith('confirm:')), 'no dialog for an empty slot');
  assert.ok(h.log.includes('load:quick'), 'the load itself then says the slot is empty');
});
