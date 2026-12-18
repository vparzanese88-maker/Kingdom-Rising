// Fix 7 (shell) S3: a screen, panel or dialog opened with the POINTER hands focus back to the world when it closes (so
// Tab opens the codex and Space does not press the HUD button again); one opened from the KEYBOARD hands it back to the
// control that opened it; a menu screen still open underneath keeps focus inside it either way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { noteInput, lastInputKind, returnFocus } from '../../src/ui/services/focus.js';

function fakeDoc() {
  const doc = { body: { name: 'body' }, activeElement: null };
  doc.activeElement = doc.body;
  const el = (name, { inScreen = false, connected = true } = {}) => ({
    name, isConnected: connected, blurred: 0,
    focus() { doc.activeElement = this; },
    blur() { this.blurred++; if (doc.activeElement === this) doc.activeElement = doc.body; },
    closest(sel) { return inScreen && /eoo-screen/.test(sel) ? { name: 'screen' } : null; },
  });
  return { doc, el };
}

test('the input kind follows the last press', () => {
  noteInput('pointer'); assert.equal(lastInputKind(), 'pointer');
  noteInput('keyboard'); assert.equal(lastInputKind(), 'keyboard');
  noteInput('gamepad'); assert.equal(lastInputKind(), 'keyboard', 'a gamepad navigates like a keyboard');
});

test('opened with the pointer from the HUD: focus goes back to the world, not to the Menu button', () => {
  const { doc, el } = fakeDoc();
  const menuBtn = el('menu');
  doc.activeElement = menuBtn;                    // a mouse click focuses the button it lands on
  assert.equal(returnFocus(menuBtn, true, doc), null);
  assert.equal(doc.activeElement, doc.body, 'the world has the keys again (Tab → codex, Space → pause)');
  assert.equal(menuBtn.blurred, 1);
});

test('opened from the keyboard: focus returns to the control that opened it', () => {
  const { doc, el } = fakeDoc();
  const menuBtn = el('menu');
  assert.equal(returnFocus(menuBtn, false, doc), menuBtn);
  assert.equal(doc.activeElement, menuBtn);
  // nothing to return to (opened with Esc from the world, or the control is gone): the world
  const gone = el('gone', { connected: false });
  doc.activeElement = el('dialog button');
  assert.equal(returnFocus(gone, false, doc), null);
  assert.equal(doc.activeElement, doc.body);
  assert.equal(returnFocus(doc.body, false, doc), null);
  assert.equal(returnFocus(null, false, doc), null);
});

test('a dialog over a menu screen gives focus back inside the screen even when it was clicked open', () => {
  const { doc, el } = fakeDoc();
  const overwrite = el('Overwrite', { inScreen: true });
  assert.equal(returnFocus(overwrite, true, doc), overwrite);
  assert.equal(doc.activeElement, overwrite);
});
