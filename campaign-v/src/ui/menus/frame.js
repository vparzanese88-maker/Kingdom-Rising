// Shared building blocks for the menu screens. Owner: ui-core.
import { h } from '../services/dom.js';
import { icon } from '../icons.js';

/** icon() from the HUD's icon set, never throwing (the set may still be growing). */
export function safeIcon(name, size) {
  try { return icon(name, size) || ''; } catch { return ''; }
}

/**
 * The standard framed menu: header (back button, kicker, title, optional step trail), scrolling body, footer.
 * opts: {title, kicker?, steps?: string[], step?: number, wide?, narrow?, onBack?, backLabel?}
 * → {el, body, foot, head, setStep(i), setTitle(text, kicker?)}
 */
export function menuFrame(opts) {
  const titleId = 'eoo-menu-title-' + Math.random().toString(36).slice(2, 8);
  const kicker = h('div.eoo-kicker', opts.kicker || '');
  const title = h('h1.eoo-menu-title', { id: titleId }, opts.title || '');
  const trail = h('ol.eoo-steps', { 'aria-label': 'Steps' });
  const body = h('div.eoo-menu-body');
  const foot = h('footer.eoo-menu-foot');
  const back = opts.onBack ? h('button.eoo-btn.ghost.eoo-back', { type: 'button', onclick: () => opts.onBack() }, h('span', { 'aria-hidden': 'true' }, '‹ '), opts.backLabel || 'Back') : null;
  const head = h('header.eoo-menu-head', h('div.eoo-menu-head-side', back), h('div.eoo-menu-titles', kicker, title), h('div.eoo-menu-head-side.eoo-right', opts.steps ? trail : null));
  const frame = h('div.eoo-menu.eoo-frame', { class: opts.wide ? 'eoo-wide' : opts.narrow ? 'eoo-narrow' : '' }, head, h('div.eoo-meander', { 'aria-hidden': 'true' }), body, foot);
  const el = h('div', { 'aria-labelledby': titleId }, frame);
  function setStep(i) {
    trail.textContent = '';
    (opts.steps || []).forEach((label, k) => {
      trail.appendChild(h('li', { class: k === i ? 'eoo-current' : k < i ? 'eoo-done' : '', 'aria-current': k === i ? 'step' : null },
        h('span.eoo-step-num', { 'aria-hidden': 'true' }, ['I', 'II', 'III', 'IV', 'V'][k] || String(k + 1)), h('span.eoo-step-label', label)));
    });
  }
  if (opts.steps) setStep(opts.step || 0);
  kicker.hidden = !opts.kicker;
  return {
    el, frame, body, foot, head, setStep,
    setTitle(text, k) { title.textContent = text; if (k !== undefined) { kicker.textContent = k; kicker.hidden = !k; } },
  };
}

/** A gold rule with a diamond at its centre. */
export function rule() { return h('div.eoo-rule', { 'aria-hidden': 'true' }, h('span')); }

/**
 * Radio-group behaviour for a set of cards: the focused card is the chosen one (arrow keys are handled by the
 * screen's spatial navigation), click and focus both choose.
 * items: [{value, el}] — each el should be a <button type="button">. Returns {set(value), get()}.
 */
export function radioCards(container, items, initial, onChange) {
  container.setAttribute('role', 'radiogroup');
  let value = initial;
  function paint() {
    for (const it of items) {
      const on = it.value === value;
      it.el.setAttribute('role', 'radio');
      it.el.setAttribute('aria-checked', on ? 'true' : 'false');
      it.el.tabIndex = on || (value === undefined || value === null) ? 0 : -1;
      it.el.classList.toggle('eoo-selected', on);
    }
    // keep at least one card reachable with Tab
    if (!items.some((it) => it.value === value) && items[0]) for (const it of items) it.el.tabIndex = 0;
  }
  function set(v, silent) { if (v === value) return; value = v; paint(); if (!silent) onChange(v); }
  for (const it of items) {
    it.el.addEventListener('focus', () => set(it.value));
    it.el.addEventListener('click', () => set(it.value));
  }
  paint();
  return { set, get: () => value };
}
