// FOCUS RETURN — where keyboard focus goes when a screen, a panel or a dialog closes. Owner: ui-core.
//
// A layer opened from the KEYBOARD (keys or a gamepad) hands focus back to the control that opened it, so a keyboard
// player carries on from where they were. A layer opened with the POINTER (mouse, touch, pen) hands focus back to the
// world instead (document.body): a mouse player never meant to leave focus on the HUD button they clicked, and while
// focus sits on a HUD control the game leaves Tab / Space / Enter to it (core/input.js), so Tab would not open the codex
// and Space would press the button again. A menu screen still open underneath keeps focus inside it either way (its
// focus trap needs it there).
//
//   noteInput('pointer' | 'keyboard')   record how the player last reached for the interface (padnav: 'keyboard')
//   lastInputKind()                     → 'pointer' | 'keyboard' — read when a layer opens
//   returnFocus(prev, byPointer, doc?)  → the element focused, or null when focus went back to the world

let lastInput = 'keyboard';

export function noteInput(kind) { lastInput = kind === 'pointer' ? 'pointer' : 'keyboard'; }
export function lastInputKind() { return lastInput; }

// every real press is seen before any handler acts on it (capture phase), so the screen it opens knows how it was opened
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('pointerdown', () => noteInput('pointer'), true);
  window.addEventListener('keydown', () => noteInput('keyboard'), true);
}

/** Is el inside a full-screen menu that is still showing? */
function inOpenScreen(el) {
  try { return !!(el && typeof el.closest === 'function' && el.closest('.eoo-screen:not([hidden])')); } catch { return false; }
}

/**
 * Hand focus back after a layer closes. prev: the element focused when it opened; byPointer: it was opened with the
 * pointer. Returns the element now focused, or null when focus went back to the world.
 */
export function returnFocus(prev, byPointer, doc = typeof document !== 'undefined' ? document : null) {
  const body = doc ? doc.body : null;
  const usable = !!prev && prev !== body && prev.isConnected !== false && typeof prev.focus === 'function';
  if (usable && (!byPointer || inOpenScreen(prev))) {
    try { prev.focus({ preventScroll: true }); return prev; } catch { /* detached */ }
  }
  const ae = doc ? doc.activeElement : null;
  if (ae && ae !== body && typeof ae.blur === 'function') { try { ae.blur(); } catch { /* ignore */ } }
  return null;
}
