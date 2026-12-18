// The embed guard (src/core/embed.js): inside another page's iframe (itch.io), the wheel and the page-scrolling keys
// scroll a box of the game that can still scroll, and are otherwise kept from scrolling the page around the game.
// The browser check of the same is tools/check-itch.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canScroll, keyForControl, installEmbedGuard } from '../../src/core/embed.js';

/** A chain of stub elements, innermost first: each {overflowY, scrollTop, clientHeight, scrollHeight, ...}. */
function chain(...specs) {
  const els = specs.map((s) => ({ scrollTop: 0, scrollLeft: 0, clientHeight: 100, scrollHeight: 100, clientWidth: 100, scrollWidth: 100, overflowX: 'visible', overflowY: 'visible', ...s }));
  const html = { tagName: 'HTML', parentElement: null };
  els.forEach((e, i) => { e.parentElement = els[i + 1] || html; });
  return els[0];
}
const style = (e) => ({ overflowX: e.overflowX || 'visible', overflowY: e.overflowY || 'visible' });

test('a box with room to scroll takes the wheel; at its end, or with nothing to scroll, the wheel goes nowhere', () => {
  const inList = chain({}, { overflowY: 'auto', scrollHeight: 400, scrollTop: 0 }, { overflowY: 'hidden', scrollHeight: 900 });
  assert.equal(canScroll(inList, 0, 100, style), true, 'down, in a long list at its top');
  assert.equal(canScroll(inList, 0, -100, style), false, 'up, at its top: nothing to scroll (an overflow:hidden box does not count)');
  const atEnd = chain({ overflowY: 'auto', scrollHeight: 400, scrollTop: 300 });
  assert.equal(canScroll(atEnd, 0, 100, style), false, 'down, at its end');
  assert.equal(canScroll(atEnd, 0, -100, style), true, 'up, at its end');
  assert.equal(canScroll(chain({}, {}), 0, 100, style), false, 'the world and the HUD: nothing scrolls');
  const wide = chain({ overflowX: 'scroll', scrollWidth: 300 });
  assert.equal(canScroll(wide, 100, 0, style), true, 'sideways in a wide box');
  assert.equal(canScroll(wide, -100, 0, style), false, 'sideways, at its left edge');
});

test('keys meant for a control are left to it', () => {
  const el = (tagName, role = null, extra = {}) => ({ target: { tagName, getAttribute: (a) => (a === 'role' ? role : null), ...extra } });
  for (const t of ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A']) assert.equal(keyForControl(el(t)), true, t);
  assert.equal(keyForControl(el('DIV', 'listbox')), true, 'a list with its own arrow keys');
  assert.equal(keyForControl(el('DIV', null, { isContentEditable: true })), true, 'an editable box');
  assert.equal(keyForControl(el('CANVAS')), false, 'the world view');
  assert.equal(keyForControl(el('BODY')), false, 'the page');
});

test('installed, the guard prevents the default of a stray wheel or key and never stops the event', () => {
  const handlers = {};
  const win = { addEventListener: (type, fn) => { handlers[type] = fn; }, removeEventListener: (type) => { delete handlers[type]; }, getComputedStyle: style };
  const off = installEmbedGuard(win);
  const ev = (o) => ({ defaultPrevented: false, prevented: 0, stopped: 0, preventDefault() { this.prevented++; this.defaultPrevented = true; }, stopPropagation() { this.stopped++; }, ...o });
  const world = { tagName: 'CANVAS', getAttribute: () => null, ...chain({}) };
  const list = chain({ overflowY: 'auto', scrollHeight: 500 });
  list.tagName = 'DIV'; list.getAttribute = () => null;

  let e = ev({ target: world, deltaX: 0, deltaY: 120 }); handlers.wheel(e);
  assert.equal(e.prevented, 1, 'wheel over the world: no page scroll');
  e = ev({ target: list, deltaX: 0, deltaY: 120 }); handlers.wheel(e);
  assert.equal(e.prevented, 0, 'wheel over a long list: it scrolls');
  e = ev({ target: world, deltaX: 0, deltaY: 120, ctrlKey: true }); handlers.wheel(e);
  assert.equal(e.prevented, 0, 'ctrl + wheel: the browser zoom is left alone');
  for (const code of ['ArrowDown', 'Space', 'PageDown', 'End', 'ArrowLeft']) {
    e = ev({ target: world, code }); handlers.keydown(e);
    assert.equal(e.prevented, 1, `${code} on the world: no page scroll`);
    assert.equal(e.stopped, 0, `${code} still reaches the game`);
  }
  e = ev({ target: { tagName: 'BUTTON', getAttribute: () => null, ...chain({}) }, code: 'Space' }); handlers.keydown(e);
  assert.equal(e.prevented, 0, 'Space on a focused button presses it');
  e = ev({ target: world, code: 'KeyW' }); handlers.keydown(e);
  assert.equal(e.prevented, 0, 'other keys are not touched');
  off();
  assert.deepEqual(Object.keys(handlers), [], 'uninstalls');
});
