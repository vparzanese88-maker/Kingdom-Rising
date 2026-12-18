// HUD helpers: tiny DOM builder, diffing setters (touch the DOM only when a value changed), number formatting,
// a private tooltip fallback, camera helpers and state look-ups shared by every HUD widget. Owner: hud.
import { icon } from '../icons.js';
import { heightAt } from '../../sim/world.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escape text for HTML. */
export function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]); }
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const num = (v, d = 0) => (Number.isFinite(v) ? v : d);

/**
 * Create an element: el('button.eoh-btn', {type:'button', onclick, 'aria-label': 'x', html: '<svg…>'}, child, 'text')
 * attrs: on<event> functions → listeners · html → innerHTML · dataset object · style object/string · booleans toggle attributes.
 */
export function el(spec, attrs, ...children) {
  const m = /^([a-z0-9]+)?(.*)$/i.exec(spec);
  const node = document.createElement(m[1] || 'div');
  if (m[2]) for (const part of m[2].match(/[.#][^.#]+/g) || []) { if (part[0] === '.') node.classList.add(part.slice(1)); else node.id = part.slice(1); }
  if (attrs && (typeof attrs !== 'object' || attrs.nodeType || Array.isArray(attrs))) { children.unshift(attrs); attrs = null; }
  if (attrs) for (const k of Object.keys(attrs)) {
    const v = attrs[k];
    if (v === null || v === undefined) continue;
    if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'html') node.innerHTML = v;
    else if (k === 'class') { for (const c of String(v).split(/\s+/)) if (c) node.classList.add(c); }
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k === 'style') { if (typeof v === 'string') node.style.cssText = v; else Object.assign(node.style, v); }
    else if (v === true) node.setAttribute(k, '');
    else if (v === false) node.removeAttribute(k);
    else node.setAttribute(k, String(v));
  }
  add(node, children);
  return node;
}
function add(node, children) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) add(node, c);
    else node.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return node;
}
/** An icon wrapped in a span (so it can be sized / tinted by CSS). */
export function ico(name, size = 18, cls = '') { return el('span.eoh-ico' + (cls ? '.' + cls : ''), { html: icon(name, size), 'aria-hidden': 'true' }); }

// ── diffing setters: each remembers the last value on the node and only writes when it changed ──────────
export function setText(node, text) { const t = String(text ?? ''); if (node.__t !== t) { node.__t = t; node.textContent = t; } }
export function setHTML(node, html) { const t = String(html ?? ''); if (node.__h !== t) { node.__h = t; node.innerHTML = t; } }
export function setClass(node, cls, on) { on = !!on; const k = '__c_' + cls; if (node[k] !== on) { node[k] = on; node.classList.toggle(cls, on); } }
export function setAttr(node, name, value) { const k = '__a_' + name; const v = value === null || value === undefined || value === false ? null : String(value); if (node[k] !== v) { node[k] = v; if (v === null) node.removeAttribute(name); else node.setAttribute(name, v); } }
export function setStyle(node, prop, value) { const k = '__s_' + prop; if (node[k] !== value) { node[k] = value; node.style.setProperty(prop, value); } }
/** Set a bar's fill (0..1) through the --v custom property, quantised to 0.5 % so tiny changes do not touch the DOM. */
export function setFill(node, frac) { const v = Math.round(clamp(num(frac), 0, 1) * 200) / 2; if (node.__v !== v) { node.__v = v; node.style.setProperty('--v', v + '%'); } }
export function show(node, on) { on = !!on; if (node.__vis !== on) { node.__vis = on; node.hidden = !on; } }

// ── numbers ────────────────────────────────────────────────────────────────────────────────────────────
/** Compact number: 0–9999 as is, then 12.3k, 1.2M. */
export function fmt(v) {
  v = num(v);
  const a = Math.abs(v);
  if (a < 10000) return String(Math.round(v));
  if (a < 100000) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  if (a < 1e6) return Math.round(v / 1000) + 'k';
  return (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
}
export function fmtSigned(v, digits = 0) { v = num(v); const s = Math.abs(v) >= 100 ? fmt(Math.abs(v)) : Math.abs(v).toFixed(digits); return (v < 0 ? '−' : '+') + s; }
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
export function roman(n) { return ROMAN[n] || String(n); }
export function titleCase(s) { return String(s || '').replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()); }
export function plural(n, one, many) { return `${fmt(n)} ${Math.round(n) === 1 ? one : many || one + 's'}`; }

// ── tooltips: ui.tooltip when ui-core provides it, otherwise a private floating tip ────────────────────────
let fallbackTip = null;
function ensureFallbackTip(host) {
  if (fallbackTip && fallbackTip.node.isConnected) return fallbackTip;
  const node = el('div.eoh-tip', { role: 'tooltip', hidden: true });
  (host || document.body).appendChild(node);
  fallbackTip = { node, anchor: null, timer: 0 };
  return fallbackTip;
}
function fallbackAttach(host, target, content) {
  const T = ensureFallbackTip(host);
  const open = () => {
    let html = '';
    try { html = typeof content === 'function' ? content(target) : content; } catch { html = ''; }
    if (!html) return;
    T.anchor = target; T.node.innerHTML = html; T.node.hidden = false;
    const a = target.getBoundingClientRect(), t = T.node.getBoundingClientRect();
    let top = a.top - t.height - 8;
    if (top < 6) top = a.bottom + 8;
    if (top + t.height > window.innerHeight - 6) top = Math.max(6, window.innerHeight - t.height - 6);
    T.node.style.left = Math.round(clamp(a.left + a.width / 2 - t.width / 2, 6, window.innerWidth - t.width - 6)) + 'px';
    T.node.style.top = Math.round(top) + 'px';
  };
  const close = () => { clearTimeout(T.timer); T.timer = 0; if (T.anchor === target || !T.anchor) { T.anchor = null; T.node.hidden = true; } };
  const enter = () => { clearTimeout(T.timer); T.timer = setTimeout(open, 300); };
  target.addEventListener('pointerenter', enter);
  target.addEventListener('pointerleave', close);
  target.addEventListener('pointerdown', close);
  target.addEventListener('focus', open);
  target.addEventListener('blur', close);
  return () => { close(); target.removeEventListener('pointerenter', enter); target.removeEventListener('pointerleave', close); target.removeEventListener('pointerdown', close); target.removeEventListener('focus', open); target.removeEventListener('blur', close); };
}
/** Attach a tooltip (HTML string or function returning HTML). Returns a detach function. */
export function tip(ctx, target, content) {
  const ui = ctx.ui || (ctx.game && ctx.game.ui);
  if (ui && typeof ui.tooltip === 'function') { try { const d = ui.tooltip(target, content); return typeof d === 'function' ? d : () => {}; } catch { /* fall through to the private tip */ } }
  return fallbackAttach(ctx.root, target, content);
}
/** Build tooltip HTML: a title, optional subtitle and body lines. */
export function tipHtml(title, sub, body) {
  return `<div class="eoh-tt"><div class="eoh-tt-title">${title}</div>${sub ? `<div class="eoh-tt-sub">${sub}</div>` : ''}${body ? `<div class="eoh-tt-body">${body}</div>` : ''}</div>`;
}

// ── game look-ups ──────────────────────────────────────────────────────────────────────────────────────
/** The key bound to an input action ("Tab", "G" …), or the fallback when ui-core's input is not there. */
export function keyOf(game, action, fallback) {
  try { const l = game.input && game.input.bindingLabel ? game.input.bindingLabel(action) : null; if (l && l !== '—') return String(l).split(' / ')[0]; } catch { /* use fallback */ }
  return fallback;
}
/** Move the divine camera to a place. */
export function flyTo(game, x, z, dist) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return;
  try {
    if (game.ui && typeof game.ui.flyTo === 'function') { game.ui.flyTo(x, z, dist); return; }
    const rig = game.engine && game.engine.cameraRig;
    if (rig && rig.flyTo) rig.flyTo(Number.isFinite(dist) ? { x, z, dist } : { x, z }, 1.2);
  } catch (e) { console.warn('[hud] flyTo failed', e); }
}
/** Terrain or sea height at a place (for projecting world positions to the screen). */
export function surfaceY(state, x, z) {
  try { const w = state.world; return Math.max(heightAt(w, x, z), w.seaLevel || 0); } catch { return 0; }
}
const LISTS = { person: 'people', building: 'buildings', creature: 'creatures', fauna: 'fauna', rival: 'rivals', hazard: 'hazards', prayer: 'prayers' };
/** Find an entity by kind and id (sim.api.getById when present, else a scan of the state list). */
export function findEntity(game, kind, id) {
  const st = game.state;
  if (!st || id === undefined || id === null) return null;
  try { const f = game.sim && game.sim.api && game.sim.api.getById; if (f) { const e = f(kind, id); if (e) return e; } } catch { /* scan instead */ }
  const list = st[LISTS[kind]];
  if (!Array.isArray(list)) return null;
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}
/** Wrap fn so it runs at most once every `ms` milliseconds (for per-frame panel update hooks). */
export function throttle(fn, ms) { let last = -1e9; return (arg) => { const n = performance.now(); if (n - last >= ms) { last = n; fn(arg); } }; }
/** A setting with a default for when settings (or the key) is missing. */
export function setting(game, key, def) {
  try { const v = game.settings && game.settings.get ? game.settings.get(key) : undefined; return v === undefined ? def : v; } catch { return def; }
}
/** Toast through ui-core when present. */
export function toast(game, text, kind) { try { if (game.ui && game.ui.toast) game.ui.toast(text, kind); } catch { /* optional */ } }
