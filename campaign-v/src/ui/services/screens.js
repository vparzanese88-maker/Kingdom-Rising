// SCREENS — full-screen takeovers (title, menus, story cards, endings) kept as a stack: only the top one shows. Owner: ui-core.
//   screens.push({id, el, onEscape?, veil?: 'clear'|'dim'|'dark', onClose?}) → handle {id, el, close()}
//   screens.generic({id, title, html, buttons:[{id,label,primary?,danger?}], onButton, kicker?, veil?}) → handle   (ui.showScreen)
//   screens.top() · screens.has(id) · screens.close(id) · screens.closeAll()
// Pushing a screen with the id of one already on the stack replaces it. Focus moves into the new screen; when it closes
// focus goes back into the screen below, or, with none left, to where it was if the screen was opened from the keyboard
// and to the world if it was opened with the pointer (services/focus.js).
import { h, esc, focusFirst, trapTab, moveFocus } from './dom.js';
import { lastInputKind, returnFocus } from './focus.js';

let uid = 0;

export function createScreens(game, layer) {
  const stack = []; // {id, el, onEscape, onClose, prevFocus, byPointer}

  function refresh() {
    stack.forEach((s, i) => { s.el.hidden = i !== stack.length - 1; });
    layer.classList.toggle('eoo-open', stack.length > 0);
    game.events.emit('ui:screen', { id: stack.length ? stack[stack.length - 1].id : null, open: stack.length > 0 });
  }
  function remove(entry, restoreFocus) {
    const i = stack.indexOf(entry);
    if (i < 0) return;
    const wasTop = i === stack.length - 1;
    stack.splice(i, 1);
    entry.el.remove();
    try { if (entry.onClose) entry.onClose(); } catch (e) { console.error('[ui] screen onClose threw', e); }
    refresh();
    if (wasTop && restoreFocus) {
      const top = stack[stack.length - 1];
      const back = entry.prevFocus;
      try {
        if (top) { if (back && back.isConnected && back.focus && top.el.contains(back)) back.focus({ preventScroll: true }); else focusFirst(top.el); }
        else returnFocus(back, entry.byPointer);   // keyboard: back to the control that opened it · pointer: back to the world
      } catch { /* ignore */ }
    }
  }

  function push(spec) {
    const id = spec.id || 'screen-' + (++uid);
    const old = stack.find((s) => s.id === id);
    const prevFocus = old ? old.prevFocus : document.activeElement;
    const byPointer = old ? old.byPointer : lastInputKind() === 'pointer';
    if (old) remove(old, false);
    const el = spec.el;
    el.classList.add('eoo-screen', 'eoo-veil-' + (spec.veil || 'dark'));
    el.dataset.screen = id;
    if (!el.hasAttribute('role')) el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    const entry = { id, el, onEscape: spec.onEscape, onClose: spec.onClose, prevFocus, byPointer };
    stack.push(entry);
    layer.appendChild(el);
    refresh();
    focusFirst(el);
    return { id, el, close() { remove(entry, true); } };
  }

  /** The generic story screen behind ui.showScreen. */
  function generic(o) {
    const titleId = 'eoo-screen-title-' + (++uid);
    const buttons = Array.isArray(o.buttons) && o.buttons.length ? o.buttons : [{ id: 'close', label: 'Continue' }];
    let handle = null;
    const press = (id) => {
      let keep = false;
      // The screen closes when a button is pressed unless the handler returns false (it may also call close() itself).
      if (typeof o.onButton === 'function') { try { keep = o.onButton(id, handle) === false; } catch (e) { console.error('[ui] showScreen onButton threw', e); } }
      if (!keep && handle) handle.close();
    };
    const row = h('div.eoo-card-actions');
    buttons.forEach((b, i) => row.appendChild(h('button.eoo-btn', { type: 'button', class: (b.primary || (i === 0 && !buttons.some((x) => x.primary)) ? 'primary ' : '') + (b.danger ? 'danger' : ''), dataset: { button: String(b.id) }, 'data-autofocus': i === 0 ? '' : null, onclick: () => press(b.id) }, b.label ?? String(b.id))));
    const el = h('div', { 'aria-labelledby': titleId },
      h('div.eoo-story-card.eoo-frame',
        h('div.eoo-meander', { 'aria-hidden': 'true' }),
        o.kicker ? h('div.eoo-kicker', o.kicker) : null,
        h('h1.eoo-story-title', { id: titleId, html: esc(o.title || '') }),
        h('div.eoo-rule', { 'aria-hidden': 'true' }, h('span')),
        h('div.eoo-story-body', { html: o.html || '' }),
        row));
    const cancel = buttons.find((b) => ['close', 'cancel', 'back', 'continue', 'ok'].includes(String(b.id))) || (buttons.length === 1 ? buttons[0] : null);
    handle = push({ id: o.id, el, veil: o.veil || 'dark', onEscape: cancel ? () => press(cancel.id) : null, onClose: o.onClose });
    return handle;
  }

  return {
    push, generic,
    top() { return stack.length ? stack[stack.length - 1] : null; },
    has(id) { return stack.some((s) => s.id === id); },
    count() { return stack.length; },
    close(id) { const s = stack.find((x) => x.id === id); if (s) remove(s, true); },
    closeAll() { while (stack.length) remove(stack[stack.length - 1], false); if (document.activeElement && document.activeElement.blur && document.activeElement !== document.body) document.activeElement.blur(); },
    /** Keyboard handling while a screen is up. Returns true if the event was consumed. */
    onKey(e) {
      const top = stack[stack.length - 1];
      if (!top) return false;
      if (e.key === 'Escape') { if (top.onEscape) top.onEscape(); e.preventDefault(); return true; }
      if (trapTab(top.el, e)) return true;
      const tag = (e.target && e.target.tagName) || '';
      const type = (e.target && e.target.type) || '';
      const horizontalNative = tag === 'SELECT' || tag === 'TEXTAREA' || (tag === 'INPUT' && type !== 'checkbox' && type !== 'radio' && type !== 'button');
      if (e.key.startsWith('Arrow')) {
        const dir = e.key.slice(5).toLowerCase();
        // sliders and text fields keep left/right (and selects keep up/down) for themselves
        if (horizontalNative && (dir === 'left' || dir === 'right' || tag === 'SELECT' || tag === 'TEXTAREA')) return false;
        moveFocus(top.el, dir); e.preventDefault(); return true;
      }
      return false;
    },
    escape() { const top = stack[stack.length - 1]; if (top && top.onEscape) { top.onEscape(); return true; } return false; },
    root() { const top = stack[stack.length - 1]; return top ? top.el : null; },
  };
}
