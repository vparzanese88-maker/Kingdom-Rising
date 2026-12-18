// TOASTS — short, self-dismissing notices stacked at the top of the screen. Owner: ui-core.
//   toasts.show(text, kind?, {ms?, html?}) → {dismiss()}      kinds: info | good | bad | warn | divine | story
// Colour is never the only signal: each kind carries its own glyph. Repeating the same text within a short
// while refreshes the existing toast instead of stacking a copy.
import { h } from './dom.js';

const GLYPH = { info: '◆', good: '✦', bad: '✕', warn: '▲', divine: '☼', story: '❧' };
const LABEL = { info: 'Notice', good: 'Good news', bad: 'Trouble', warn: 'Warning', divine: 'Divine', story: 'Story' };
const MAX_VISIBLE = 5;

export function createToasts(game, root) {
  const el = h('div.eoo-toasts', { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'false' });
  root.appendChild(el);
  const live = []; // {text, kind, node, timer}

  function dismiss(t) {
    const i = live.indexOf(t);
    if (i < 0) return;
    live.splice(i, 1);
    clearTimeout(t.timer);
    t.node.classList.add('eoo-leaving');
    setTimeout(() => t.node.remove(), 260);
  }
  function arm(t, ms) { clearTimeout(t.timer); t.timer = setTimeout(() => dismiss(t), ms); }

  function show(text, kind = 'info', opts = {}) {
    const str = String(text ?? '').trim();
    if (!str) return { dismiss() {} };
    if (!GLYPH[kind]) kind = 'info';
    const ms = opts.ms || Math.min(9000, 2600 + str.length * 55);
    const same = live.find((t) => t.text === str && t.kind === kind);
    if (same) { arm(same, ms); same.node.classList.remove('eoo-pulse'); void same.node.offsetWidth; same.node.classList.add('eoo-pulse'); return { dismiss: () => dismiss(same) }; }
    const body = h('span.eoo-toast-text');
    if (opts.html) body.innerHTML = str; else body.textContent = str;
    const node = h('div.eoo-toast', { class: 'eoo-toast-' + kind },
      h('span.eoo-toast-glyph', { 'aria-hidden': 'true' }, GLYPH[kind]),
      h('span.eoo-sr', LABEL[kind] + ': '), body);
    const t = { text: str, kind, node, timer: 0 };
    live.push(t);
    el.appendChild(node);
    while (live.length > MAX_VISIBLE) dismiss(live[0]);
    arm(t, ms);
    return { dismiss: () => dismiss(t) };
  }
  return { el, show, clear() { while (live.length) dismiss(live[0]); } };
}
