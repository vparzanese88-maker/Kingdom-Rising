// Minimal DOM helpers for the story UI (kept local so the story UI stands on its own if other UI services are absent).
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' };
export function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]); }

/** el('button.eos-option.tone-grace', {type:'button', onclick: fn, html?: '<svg…>'}, ...children) */
export function el(spec, attrs, ...children) {
  const m = /^([a-z0-9]+)?(.*)$/i.exec(spec);
  const node = document.createElement(m[1] || 'div');
  if (m[2]) for (const part of m[2].match(/[.#][^.#]+/g) || []) { if (part[0] === '.') node.classList.add(part.slice(1)); else node.id = part.slice(1); }
  if (attrs && (typeof attrs !== 'object' || attrs.nodeType || Array.isArray(attrs))) { children.unshift(attrs); attrs = null; }
  if (attrs) for (const k of Object.keys(attrs)) {
    const v = attrs[k];
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'html') node.innerHTML = v;
    else if (k === 'class') { for (const c of String(v).split(/\s+/)) if (c) node.classList.add(c); }
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, String(v));
  }
  add(node, children);
  return node;
}
export function add(node, children) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) add(node, c);
    else node.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return node;
}
/** Text → <p> elements (blank lines separate paragraphs). */
export function paragraphs(text, cls) {
  return String(text || '').split(/\n{2,}/).filter((s) => s.trim()).map((s) => el('p' + (cls ? '.' + cls : ''), s.trim()));
}
/** Seconds a text needs on screen to be read comfortably. */
export function readingSeconds(text, min = 7, max = 22) {
  const words = String(text || '').split(/\s+/).length;
  return Math.max(min, Math.min(max, 3.5 + words * 0.36));
}
export const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
