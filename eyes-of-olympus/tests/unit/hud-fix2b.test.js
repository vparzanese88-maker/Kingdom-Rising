// HUD text fixes: death causes read as prose, the descended-body readout says how the body moves, the frame-rate
// label keeps a decimal on a slow machine, and tips name the player's own keys.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deathCause, formKicker } from '../../src/ui/hud/text.js';
import { fpsLabel } from '../../src/ui/hud/topbar.js';
import { FORM_BY_ID } from '../../src/sim/data/forms.js';
import { CREATURE_BY_ID } from '../../src/sim/data/creatures.js';
import { keyedTip } from '../../src/sim/story/tips.js';

test('a dead mortal shows how they died in words, never the raw cause code', () => {
  assert.equal(deathCause('battle'), 'Fell in battle');
  assert.equal(deathCause('age'), 'Died of old age');
  assert.equal(deathCause('beast'), 'Taken by a beast');
  assert.equal(deathCause('culled'), 'Struck down by the gods');
  assert.equal(deathCause('plague'), 'Died of the plague');
  assert.equal(deathCause('the Wild Hunt'), 'Taken by the Wild Hunt');
  assert.match(deathCause('harpy'), /^Slain by an? /);
  assert.equal(deathCause(undefined), 'Dead');
  assert.equal(deathCause('zzz_unknown_code'), 'Dead');
  // every cause the sim is known to write reads as a sentence, not as the code itself
  for (const c of ['battle', 'strife', 'soldiers', 'age', 'beast', 'predator', 'hunted', 'venom', 'plague', 'miasma', 'fire', 'sunfire', 'lightning',
    'drowned', 'drowning', 'flood', 'wave', 'meteor', 'quake', 'lava', 'eruption', 'tornado', 'hunger', 'starved', 'starvation', 'famine', 'cold',
    'curse', 'petrified', 'petrify', 'culled', 'divine', 'reaped', 'tartarus', 'banished', 'harm', 'exodus']) {
    const s = deathCause(c);
    assert.notEqual(s, c, c);
    assert.match(s, /^[A-Z][a-z]/, c);
  }
});

test('the animal-form readout says fly / swim / slither / walk by how the body moves', () => {
  assert.equal(formKicker(FORM_BY_ID.eagle, { grounded: false }, false), 'You fly above them');
  assert.equal(formKicker(FORM_BY_ID.eagle, { grounded: true }, false), 'You alight among them');
  assert.equal(formKicker(FORM_BY_ID.dolphin, {}, true), 'You swim beneath them');
  assert.equal(formKicker(FORM_BY_ID.serpent, {}, false), 'You slither among them');
  assert.equal(formKicker(FORM_BY_ID.horse, { grounded: true }, false), 'You walk among them');
  assert.equal(formKicker(CREATURE_BY_ID.pegasus, { kind: 'creature', grounded: false }, false), 'You fly above them');
  assert.equal(formKicker(null, null, false), 'You walk among them');
});

test('the frame-rate label keeps one decimal below 10 fps (never "0 fps" while frames come)', () => {
  assert.equal(fpsLabel(0.6), '0.6 fps');
  assert.equal(fpsLabel(0.04), '0.0 fps');
  assert.equal(fpsLabel(9.96), '10.0 fps');
  assert.equal(fpsLabel(12.4), '12 fps');
  assert.equal(fpsLabel(60), '60 fps');
  assert.equal(fpsLabel(NaN), '0 fps');
});

test('a tip template is filled with the player\'s own bindings (the HUD tip box uses this)', () => {
  const tpl = 'Press {key:descend} to walk the world, {key:quickSave} to save.';
  const out = keyedTip(tpl, (a) => ({ descend: 'G', quickSave: 'F6 / Ctrl+S' })[a]);
  assert.equal(out, 'Press G to walk the world, F6 to save.');
});
