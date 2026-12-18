// ui-core: settings store (validation, defaults, URL overrides, events). Runs in node: no localStorage, no DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSettings, SETTINGS_SCHEMA } from '../../src/core/settings.js';
import { EventBus } from '../../src/core/events.js';

const fakeGame = (params = {}) => ({ params, events: new EventBus(), uiRoot: null });

test('defaults cover every documented key', () => {
  const s = createSettings(fakeGame());
  for (const key of ['quality', 'masterVolume', 'musicVolume', 'sfxVolume', 'ambienceVolume', 'mute', 'uiScale', 'textSize', 'highContrast', 'colorblind',
    'reduceFlashing', 'reduceMotion', 'captions', 'holdToChannel', 'edgePan', 'invertZoom', 'cameraSpeed', 'showTips', 'autosave', 'autoPauseOmens', 'askBeforeRuin',
    'showFps', 'tiltShift', 'lockTimeOfDay', 'dyslexicFont', 'keybindings']) {
    assert.notEqual(s.get(key), undefined, key + ' has a default');
    assert.ok(key in SETTINGS_SCHEMA, key + ' is in the schema');
  }
  assert.equal(s.get('quality'), 'auto');
  assert.equal(s.get('holdToChannel'), true);
  assert.deepEqual(s.get('keybindings'), {});
});

test('set validates, clamps and emits settings:changed', () => {
  const game = fakeGame();
  const s = createSettings(game);
  const seen = [];
  game.events.on('settings:changed', (p) => seen.push(p));
  assert.equal(s.set('uiScale', 9), 1.5);
  assert.equal(s.set('uiScale', 0.1), 0.8);
  assert.equal(s.set('masterVolume', 'loud'), 0.8, 'garbage falls back to the default');
  assert.equal(s.set('quality', 'potato'), 'auto');
  assert.equal(s.set('quality', 'ultra'), 'ultra');
  assert.equal(s.set('colorblind', 'deutan'), 'deutan');
  assert.equal(s.set('mute', 'true'), true);
  assert.equal(s.data.quality, 'ultra');
  assert.ok(seen.some((p) => p.key === 'quality' && p.value === 'ultra'));
  const n = seen.length;
  s.set('quality', 'ultra');
  assert.equal(seen.length, n, 'no event when nothing changed');
});

test('URL parameters override for the session until the player chooses', () => {
  const s = createSettings(fakeGame({ quality: 'low', mute: '1' }));
  assert.equal(s.get('quality'), 'low');
  assert.equal(s.get('mute'), true);
  assert.equal(s.isOverridden('quality'), true);
  s.set('quality', 'high');
  assert.equal(s.get('quality'), 'high');
  assert.equal(s.isOverridden('quality'), false);
  assert.equal(createSettings(fakeGame({ quality: 'nonsense' })).get('quality'), 'auto');
});

test('reset restores defaults', () => {
  const s = createSettings(fakeGame());
  s.set('cameraSpeed', 2); s.set('keybindings', { pause: ['KeyP'] }); s.set('highContrast', true);
  s.reset();
  assert.equal(s.get('cameraSpeed'), 1);
  assert.deepEqual(s.get('keybindings'), {});
  assert.equal(s.get('highContrast'), false);
});
