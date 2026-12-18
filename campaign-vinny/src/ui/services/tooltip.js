// TOOLTIPS — one shared floating tip with smart placement. Owner: ui-core.
//   tooltips.attach(el, htmlOrFn) → detach()
// htmlOrFn: HTML string, or a function (el) → HTML string evaluated each time the tip opens (return '' for no tip).
// Shows after a short hover delay or at once on keyboard focus; hides on leave, blur, press or Esc.
// Prefers to sit above its anchor, flips below when there is no room, and never leaves the viewport.
import { h } from './dom.js';

const SHOW_DELAY = 320;
let uid = 0;

export function createTooltips(game, root) {
  const tip = h('div.eoo-tooltip', { role: 'tooltip', id: 'eoo-tooltip', hidden: true });
  root.appendChild(tip);
  const content = new WeakMap();
  let anchor = null, timer = 0;

  function place() {
    if (!anchor || !anchor.isConnected) { hide(); return; }
    const a = anchor.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight, gap = 8, pad = 6;
    tip.style.left = '0px'; tip.style.top = '0px';
    const t = tip.getBoundingClientRect();
    let top = a.top - t.height - gap, below = false;
    if (top < pad) { top = a.bottom + gap; below = true; }
    if (top + t.height > vh - pad) {
      // neither above nor below fits: sit beside the anchor
      top = Math.max(pad, Math.min(vh - t.height - pad, a.top + a.height / 2 - t.height / 2));
      const right = a.right + gap + t.width <= vw - pad;
      tip.style.left = Math.round(right ? a.right + gap : Math.max(pad, a.left - gap - t.width)) + 'px';
      tip.style.top = Math.round(top) + 'px';
      tip.dataset.side = right ? 'right' : 'left';
      return;
    }
    const left = Math.max(pad, Math.min(vw - t.width - pad, a.left + a.width / 2 - t.width / 2));
    tip.style.left = Math.round(left) + 'px';
    tip.style.top = Math.round(top) + 'px';
    tip.dataset.side = below ? 'below' : 'above';
  }
  function show(el) {
    const src = content.get(el);
    let html = '';
    try { html = typeof src === 'function' ? src(el) : src; } catch (e) { console.error('[ui] tooltip function threw', e); html = ''; }
    if (!html) { hide(); return; }
    anchor = el;
    tip.innerHTML = String(html);
    tip.hidden = false;
    // tips for controls inside menus and dialogs must float above those layers
    tip.classList.toggle('eoo-tooltip-top', !!el.closest('.eoo-layer-screen, .eoo-layer-modal'));
    el.setAttribute('aria-describedby', 'eoo-tooltip');
    place();
  }
  function hide() {
    clearTimeout(timer); timer = 0;
    if (anchor) anchor.removeAttribute('aria-describedby');
    anchor = null;
    tip.hidden = true;
  }
  const onEnter = (e) => { const el = e.currentTarget; clearTimeout(timer); timer = setTimeout(() => show(el), SHOW_DELAY); };
  const onLeave = (e) => { if (anchor === e.currentTarget || timer) hide(); };
  const onFocus = (e) => { const el = e.currentTarget; if (el.matches(':focus-visible')) show(el); };

  function attach(el, htmlOrFn) {
    if (!el || !el.addEventListener) return () => {};
    const had = content.has(el);
    content.set(el, htmlOrFn);
    if (had) { if (anchor === el) show(el); return () => detach(el); }
    el.dataset.eooTip = String(++uid);
    el.addEventListener('pointerenter', onEnter);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('pointerdown', onLeave);
    el.addEventListener('focus', onFocus);
    el.addEventListener('blur', onLeave);
    return () => detach(el);
  }
  function detach(el) {
    if (!content.has(el)) return;
    content.delete(el);
    el.removeEventListener('pointerenter', onEnter);
    el.removeEventListener('pointerleave', onLeave);
    el.removeEventListener('pointerdown', onLeave);
    el.removeEventListener('focus', onFocus);
    el.removeEventListener('blur', onLeave);
    if (anchor === el) hide();
  }
  window.addEventListener('scroll', () => { if (anchor) hide(); }, true);
  window.addEventListener('resize', () => { if (anchor) hide(); });
  return {
    attach, detach, hide,
    isOpen: () => !!anchor,
    /** Called every frame: drop the tip if its anchor vanished (panel re-rendered, element removed). */
    update() { if (anchor && !anchor.isConnected) hide(); },
  };
}
