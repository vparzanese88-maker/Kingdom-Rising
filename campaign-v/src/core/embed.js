// EMBED GUARD — the game shown inside another page's iframe (itch.io, a claude.ai artifact, any web portal).
//
// A wheel turn or a scrolling key the game does not use is passed on by the browser to the page around the frame:
// on itch.io, a turn of the wheel over a menu or a HUD panel scrolled the game's itch.io page down by 1600 px and the
// game out of sight (tools/check-itch.mjs). The game's own page never scrolls (html/body overflow hidden), so:
//   · a wheel turn is let through only where a box under the pointer can still scroll that way (a long panel, the
//     codex list); everywhere else its default is prevented. The world view's zoom handles its own wheel
//     (core/input.js) and stays as it is;
//   · the page-scrolling keys (arrows, Space, Page Up/Down, Home, End) are stopped from scrolling anything outside
//     when they are not meant for a control: the key itself still reaches the game's input (preventing the default
//     does not stop the event);
//   · CSS `overscroll-behavior: none` on the page (index.html) and `contain` on the scrolling boxes (ui/styles.css)
//     keep a scroll that reaches a box's end from running on into the page around the frame.
// Ctrl + wheel (the browser's zoom, and pinch on a touchpad) is left alone.

const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'PageUp', 'PageDown', 'Home', 'End']);
const OWN_KEYS_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A', 'SUMMARY']);

/**
 * Can el, or a box it sits in, still scroll by (dx, dy)? style(e) → {overflowX, overflowY} (getComputedStyle in the
 * page; a stub in the tests). Stops at the page's root: the game page itself never scrolls.
 */
export function canScroll(el, dx, dy, style = (e) => getComputedStyle(e)) {
  for (let e = el; e && e.parentElement; e = e.parentElement) {
    let s;
    try { s = style(e); } catch { continue; }
    if (dy && /(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1) {
      if (dy < 0 ? e.scrollTop > 0.5 : e.scrollTop + e.clientHeight < e.scrollHeight - 1) return true;
    }
    if (dx && /(auto|scroll)/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1) {
      if (dx < 0 ? e.scrollLeft > 0.5 : e.scrollLeft + e.clientWidth < e.scrollWidth - 1) return true;
    }
  }
  return false;
}

/** Does this key event belong to a control (typing, a focused button or list) rather than to the page? */
export function keyForControl(e) {
  const t = e.target;
  if (!t || !t.tagName) return false;
  if (OWN_KEYS_TAGS.has(t.tagName) || t.isContentEditable) return true;
  const role = t.getAttribute ? t.getAttribute('role') || '' : '';
  if (/^(button|link|listbox|option|menuitem|tab|slider|spinbutton|textbox|combobox|radio|checkbox|switch|gridcell|treeitem)$/.test(role)) return true;
  return false;
}

/** Install the guards on win (the game's window). Returns an uninstall function. */
export function installEmbedGuard(win = globalThis.window) {
  if (!win || !win.addEventListener) return () => {};
  const style = (e) => win.getComputedStyle(e);
  const onWheel = (e) => {
    if (e.ctrlKey || e.defaultPrevented) return;
    if (!canScroll(e.target, e.deltaX, e.deltaY, style)) e.preventDefault();
  };
  const onKey = (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !SCROLL_KEYS.has(e.code)) return;
    if (keyForControl(e)) return;
    const dy = e.code === 'ArrowUp' || e.code === 'PageUp' || e.code === 'Home' ? -1 : e.code === 'ArrowLeft' || e.code === 'ArrowRight' ? 0 : 1;
    const dx = e.code === 'ArrowLeft' ? -1 : e.code === 'ArrowRight' ? 1 : 0;
    if (!canScroll(e.target, dx, dy, style)) e.preventDefault();
  };
  win.addEventListener('wheel', onWheel, { passive: false });
  win.addEventListener('keydown', onKey);
  return () => { win.removeEventListener('wheel', onWheel, { passive: false }); win.removeEventListener('keydown', onKey); };
}
