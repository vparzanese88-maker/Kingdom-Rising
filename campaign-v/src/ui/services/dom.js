// Tiny DOM helpers shared by the UI core (services and menus). Owner: ui-core.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' };
/** Escape text for use inside HTML markup. */
export function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]); }

/**
 * Create an element.  h('button.eoo-btn.primary#go', {type: 'button', onclick: fn, 'aria-label': 'Go'}, 'Go', child, [more])
 * attrs: on<event> functions become listeners · `html` sets innerHTML · `class` appends classes · `dataset` object ·
 * `style` string or object · true/false toggle boolean attributes · null/undefined are skipped.
 * children: strings/numbers (text), nodes, arrays, null/false (skipped).
 */
export function h(spec, attrs, ...children) {
  const m = /^([a-z0-9]+)?(.*)$/i.exec(spec);
  const el = document.createElement(m[1] || 'div');
  if (m[2]) for (const part of m[2].match(/[.#][^.#]+/g) || []) { if (part[0] === '.') el.classList.add(part.slice(1)); else el.id = part.slice(1); }
  if (attrs && (typeof attrs !== 'object' || attrs.nodeType || Array.isArray(attrs))) { children.unshift(attrs); attrs = null; }
  if (attrs) for (const k of Object.keys(attrs)) {
    const v = attrs[k];
    if (v === null || v === undefined) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'class') { for (const c of String(v).split(/\s+/)) if (c) el.classList.add(c); }
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style') { if (typeof v === 'string') el.style.cssText = v; else Object.assign(el.style, v); }
    else if (v === true) el.setAttribute(k, '');
    else if (v === false) el.removeAttribute(k);
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}
export function append(el, children) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
/** Visible, enabled, tabbable descendants of root in DOM order. */
export function focusables(root, includeRoving) {
  if (!root) return [];
  const out = [];
  // includeRoving: also members of radio groups / tab lists that are skipped by Tab (tabindex −1) but reachable with arrows
  for (const el of root.querySelectorAll(includeRoving ? FOCUSABLE + ', [role="radio"]:not([disabled])' : FOCUSABLE)) {
    if (el.closest('[hidden], [inert]')) continue;
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') continue;
    out.push(el);
  }
  return out;
}
/** Focus the element marked data-autofocus inside root, else the first focusable, else root itself. */
export function focusFirst(root) {
  if (!root) return;
  const pref = root.querySelector('[data-autofocus]');
  const target = (pref && !pref.disabled && pref) || focusables(root)[0] || root;
  if (target === root && !root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1');
  try { target.focus({ preventScroll: true }); } catch { /* detached */ }
}
/** Keep Tab / Shift+Tab inside root. Call from a keydown handler; returns true if it handled the event. */
export function trapTab(root, e) {
  if (e.key !== 'Tab') return false;
  const list = focusables(root);
  if (!list.length) { e.preventDefault(); return true; }
  const first = list[0], last = list[list.length - 1], cur = document.activeElement;
  if (!root.contains(cur)) { e.preventDefault(); first.focus(); return true; }
  if (e.shiftKey && cur === first) { e.preventDefault(); last.focus(); return true; }
  if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); return true; }
  return false;
}
/**
 * Spatial navigation: move focus from the active element to the nearest focusable in a direction
 * ('up' | 'down' | 'left' | 'right') inside root. Returns true if focus moved.
 */
export function moveFocus(root, dir) {
  const list = focusables(root, true);
  if (!list.length) return false;
  const cur = document.activeElement;
  if (!cur || !root.contains(cur)) { list[0].focus(); return true; }
  const a = cur.getBoundingClientRect();
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bestScore = Infinity;
  for (const el of list) {
    if (el === cur) continue;
    const b = el.getBoundingClientRect();
    const bx = b.left + b.width / 2, by = b.top + b.height / 2;
    let along, across;
    // distance along the axis of travel is measured edge to edge, so wide neighbours are not penalised
    if (dir === 'down') { along = b.top - a.bottom; across = overlapGap(a.left, a.right, b.left, b.right, ax, bx); if (by <= ay + 1) continue; }
    else if (dir === 'up') { along = a.top - b.bottom; across = overlapGap(a.left, a.right, b.left, b.right, ax, bx); if (by >= ay - 1) continue; }
    else if (dir === 'right') { along = b.left - a.right; across = overlapGap(a.top, a.bottom, b.top, b.bottom, ay, by); if (bx <= ax + 1) continue; }
    else { along = a.left - b.right; across = overlapGap(a.top, a.bottom, b.top, b.bottom, ay, by); if (bx >= ax - 1) continue; }
    const score = Math.max(0, along) + across * 3;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (!best) return false;
  best.focus();
  if (best.scrollIntoView) best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return true;
}
// 0 when the two spans overlap on the cross axis, otherwise the distance between their centres
function overlapGap(a0, a1, b0, b1, ac, bc) { return a0 < b1 - 2 && b0 < a1 - 2 ? 0 : Math.abs(ac - bc); }

/** Format a timestamp as a short local date and time ("14 Mar 2026, 21:07"). */
export function formatDate(ms) {
  if (!ms) return 'unknown date';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return 'unknown date';
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getDate()} ${M[d.getMonth()]} ${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
}
