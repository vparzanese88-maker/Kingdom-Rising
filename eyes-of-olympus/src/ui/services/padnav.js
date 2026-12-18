// GAMEPAD MENU NAVIGATION — while a dialog or full-screen menu is open, the d-pad / left stick moves focus,
// A activates the focused control and B goes back. (In play, the gamepad is read by core/input.js instead.) Owner: ui-core.
import { moveFocus } from './dom.js';
import { noteInput } from './focus.js';

const REPEAT_FIRST = 0.38, REPEAT_NEXT = 0.14;

export function createPadNav(getRoot, onBack) {
  let prevMask = 0, dirHeld = '', dirTimer = 0;
  let capture = null, capPrev = 0;   // pad-button capture (Settings → Controls → Gamepad rebinding)
  return {
    /** Route the next fresh button press (standard-mapping index 0..15) to fn(index) instead of navigating; null releases. */
    setCapture(fn) {
      capture = typeof fn === 'function' ? fn : null;
      capPrev = 0xffff;                       // buttons held when capture starts or ends do not count
      prevMask = 0xffff;
    },
    get capturing() { return !!capture; },
    /** rdt: real seconds. Does nothing unless getRoot() returns the element that currently owns the keyboard. */
    update(rdt) {
      if (capture) {
        let gp = null;
        try { const pads = navigator.getGamepads ? navigator.getGamepads() : null; if (pads) for (let i = 0; i < pads.length; i++) if (pads[i] && pads[i].connected && pads[i].buttons.length >= 10) { gp = pads[i]; break; } } catch { gp = null; }
        if (!gp) return;
        let mask = 0;
        for (let i = 0; i < gp.buttons.length && i < 16; i++) if (gp.buttons[i] && gp.buttons[i].pressed) mask |= 1 << i;
        const pressed = mask & ~capPrev;
        capPrev = mask;
        if (pressed) for (let i = 0; i < 16; i++) if (pressed & (1 << i)) { const fn = capture; try { fn(i); } catch (e) { console.error(e); } break; }
        return;
      }
      const root = getRoot();
      if (!root) { prevMask = 0xffff; dirHeld = ''; return; } // swallow buttons still held when a menu opens
      let gp = null;
      try { const pads = navigator.getGamepads ? navigator.getGamepads() : null; if (pads) for (let i = 0; i < pads.length; i++) if (pads[i] && pads[i].connected && pads[i].buttons.length >= 10) { gp = pads[i]; break; } } catch { gp = null; }
      if (!gp) { prevMask = 0; return; }
      const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      const dir = b(12) || ay < -0.6 ? 'up' : b(13) || ay > 0.6 ? 'down' : b(14) || ax < -0.6 ? 'left' : b(15) || ax > 0.6 ? 'right' : '';
      if (dir) {
        noteInput('keyboard');   // a gamepad player navigates like a keyboard player (focus is handed back on close)
        if (dir !== dirHeld) { dirHeld = dir; dirTimer = REPEAT_FIRST; step(root, dir); }
        else { dirTimer -= rdt; if (dirTimer <= 0) { dirTimer = REPEAT_NEXT; step(root, dir); } }
      } else dirHeld = '';
      const mask = (b(0) ? 1 : 0) | (b(1) ? 2 : 0) | (b(9) ? 4 : 0);
      const pressed = mask & ~prevMask;
      prevMask = mask;
      if (pressed) noteInput('keyboard');
      if (pressed & 1) { const el = document.activeElement; if (el && root.contains(el) && el.click) el.click(); }
      else if (pressed & 2) onBack();
    },
  };
}
function step(root, dir) {
  const el = document.activeElement;
  // sliders and selects: left/right changes the value
  if (el && root.contains(el) && (dir === 'left' || dir === 'right')) {
    if (el.tagName === 'INPUT' && el.type === 'range') { if (dir === 'left') el.stepDown(); else el.stepUp(); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return; }
    if (el.tagName === 'SELECT') { const n = el.options.length; el.selectedIndex = Math.max(0, Math.min(n - 1, el.selectedIndex + (dir === 'left' ? -1 : 1))); el.dispatchEvent(new Event('change', { bubbles: true })); return; }
  }
  moveFocus(root, dir);
}
