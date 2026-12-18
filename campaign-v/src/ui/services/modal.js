// MODALS — a queued dialog service. Owner: ui-core.
//   modals.open({title, html | text, options: [{id, label, desc?, danger?, primary?, cancel?}], pause?, wide?, icon?, onFinish?}) → Promise<optionId>
// onFinish(optionId, dialogEl) runs just before the dialog leaves, so a caller can read inputs it put in `html`.
// One dialog shows at a time; further requests wait their turn. Focus is trapped inside the dialog and restored
// afterwards (to the world instead when it was asked for with the pointer and nothing but the world was under it:
// services/focus.js). Esc picks the option flagged `cancel` (or with id cancel/close/no/back/dismiss, or the only option).
// `pause: true` pauses a run in play while the dialog is up and resumes it afterwards (if it was running).
import { h, esc, focusFirst, trapTab, moveFocus } from './dom.js';
import { lastInputKind, returnFocus } from './focus.js';

const CANCEL_IDS = ['cancel', 'close', 'no', 'back', 'dismiss', 'later'];
let uid = 0;

export function createModals(game, layer) {
  const queue = [];
  let current = null; // {opts, resolve, node, prevFocus, byPointer, unpause}

  function cancelOption(options) {
    return options.find((o) => o.cancel) || options.find((o) => CANCEL_IDS.includes(String(o.id))) || (options.length === 1 ? options[0] : null);
  }

  function showNext() {
    if (current || !queue.length) return;
    const entry = queue.shift();
    const o = entry.opts;
    const options = Array.isArray(o.options) && o.options.length ? o.options : [{ id: 'ok', label: 'Continue' }];
    const titleId = 'eoo-modal-title-' + (++uid), bodyId = 'eoo-modal-body-' + uid;
    const choices = options.some((op) => op.desc); // story-style: tall buttons with a description
    const body = h('div.eoo-modal-body', { id: bodyId });
    if (o.html !== undefined && o.html !== null) body.innerHTML = String(o.html);
    else if (o.text !== undefined && o.text !== null) for (const para of String(o.text).split(/\n{2,}/)) body.appendChild(h('p', para));
    const buttons = h('div.eoo-modal-options', { class: choices ? 'eoo-choices' : 'eoo-row' });
    options.forEach((op, i) => {
      const btn = h('button.eoo-btn', { type: 'button', class: (op.danger ? 'danger ' : '') + (op.primary ? 'primary ' : '') + (choices ? 'eoo-choice' : ''), dataset: { option: String(op.id) }, onclick: () => finish(op.id) },
        h('span.eoo-btn-label', op.label ?? String(op.id)), op.desc ? h('span.eoo-btn-desc', op.desc) : null);
      if (i === (o.focus ?? (options.findIndex((x) => x.primary) >= 0 ? options.findIndex((x) => x.primary) : 0))) btn.setAttribute('data-autofocus', '');
      buttons.appendChild(btn);
    });
    const dialog = h('div.eoo-modal.eoo-frame', { role: o.alert ? 'alertdialog' : 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, 'aria-describedby': bodyId, class: o.wide ? 'eoo-wide' : '' },
      h('div.eoo-meander', { 'aria-hidden': 'true' }),
      h('h2.eoo-modal-title', { id: titleId, html: (o.icon ? `<span class="eoo-modal-icon" aria-hidden="true">${o.icon}</span>` : '') + esc(o.title || '') }),
      body, buttons);
    const node = h('div.eoo-modal-backdrop', dialog);
    current = { ...entry, options, node, dialog, prevFocus: document.activeElement, byPointer: lastInputKind() === 'pointer', unpause: false };
    if (o.pause && game.mode === 'play' && !game.paused) { game.setPaused(true); current.unpause = true; }
    layer.appendChild(node);
    layer.classList.add('eoo-open');
    focusFirst(dialog);
    game.events.emit('ui:modal', { open: true });
  }

  function finish(id) {
    const c = current;
    if (!c) return;
    current = null;
    if (typeof c.opts.onFinish === 'function') { try { c.opts.onFinish(id, c.dialog); } catch (e) { console.warn('[modal] onFinish threw', e); } }
    c.node.remove();
    if (!queue.length) layer.classList.remove('eoo-open');
    if (c.unpause && game.mode === 'play') game.setPaused(false);
    try { returnFocus(c.prevFocus, c.byPointer); } catch { /* ignore */ }
    game.events.emit('ui:modal', { open: !!queue.length });
    c.resolve(id);
    showNext();
  }

  return {
    open(opts) { return new Promise((resolve) => { queue.push({ opts: opts || {}, resolve }); showNext(); }); },
    isOpen() { return !!current; },
    /** Keyboard handling while a dialog is up. Returns true if the event was consumed. */
    onKey(e) {
      if (!current) return false;
      if (e.key === 'Escape') { const c = cancelOption(current.options); if (c) finish(c.id); e.preventDefault(); return true; }
      if (trapTab(current.dialog, e)) return true;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '');
      if (!typing && e.key.startsWith('Arrow')) { moveFocus(current.dialog, e.key.slice(5).toLowerCase()); e.preventDefault(); return true; }
      return false;
    },
    /** Pick the cancel option of the dialog on top, if it has one (gamepad B). */
    cancel() { if (!current) return false; const c = cancelOption(current.options); if (c) finish(c.id); return !!c; },
    root() { return current ? current.dialog : null; },
  };
}
