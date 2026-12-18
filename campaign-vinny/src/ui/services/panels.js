// PANELS — docked side panels (god, civilization, chronicle, settings …). Owner: ui-core.
//   panels.register(name, {title, icon?, side?: 'left'|'right', wide?, render(el), update?(el), onOpen?(), onClose?()})
//   panels.open(name) · panels.close(name) · panels.closeAll() · panels.toggle(name) · panels.isOpen(name) · panels.openNames()
// Panels are not draggable: each docks to its side between the top bar and the hotbar, one open per side
// (opening another on the same side replaces it). render(el) is called on every open with an empty body element;
// update(el) is called every frame while the panel is open.
// Events emitted: 'ui:panel' {name, open}
import { h, focusFirst } from './dom.js';
import { lastInputKind } from './focus.js';
import { icon } from '../icons.js';

export function createPanels(game, layer) {
  const defs = new Map();
  const open = new Map(); // name → {def, node, body, side, prevFocus, byPointer}

  function close(name, restoreFocus = true) {
    const p = open.get(name);
    if (!p) return false;
    open.delete(name);
    p.node.remove();
    try { if (p.def.onClose) p.def.onClose(); } catch (e) { console.error(`[ui] panel "${name}" onClose threw`, e); }
    // focus goes back to the control that opened the panel when it was opened from the keyboard; a panel opened with the
    // pointer leaves focus with the world (services/focus.js)
    if (restoreFocus) { try { if (!p.byPointer && p.prevFocus && p.prevFocus.isConnected && p.prevFocus !== document.body) p.prevFocus.focus({ preventScroll: true }); else if (p.node.contains(document.activeElement) || document.activeElement === document.body) { if (document.activeElement.blur) document.activeElement.blur(); } } catch { /* ignore */ } }
    game.events.emit('ui:panel', { name, open: false });
    return true;
  }

  function openPanel(name) {
    const def = defs.get(name);
    if (!def) { console.warn(`[ui] no panel named "${name}" is registered`); return false; }
    if (open.has(name)) { focusFirst(open.get(name).node); return true; }
    const side = def.side === 'left' ? 'left' : 'right';
    for (const [n, p] of [...open]) if (p.side === side) close(n, false);
    const titleId = 'eoo-panel-title-' + name.replace(/[^a-z0-9_-]/gi, '');
    const body = h('div.eoo-panel-body');
    let iconHtml = '';
    if (def.icon) { try { iconHtml = String(def.icon).trim().startsWith('<') ? def.icon : icon(def.icon, 22); } catch { iconHtml = ''; } }
    const node = h('section.eoo-panel-frame.eoo-frame', { class: 'eoo-side-' + side + (def.wide ? ' eoo-wide' : ''), role: 'region', 'aria-labelledby': titleId, dataset: { panel: name } },
      h('header.eoo-panel-head',
        iconHtml ? h('span.eoo-panel-icon', { 'aria-hidden': 'true', html: iconHtml }) : null,
        h('h2.eoo-panel-title', { id: titleId }, def.title || name),
        h('button.eoo-icon-btn', { type: 'button', 'aria-label': `Close ${def.title || name}`, title: 'Close (Esc)', onclick: () => close(name) }, '✕')),
      body);
    const entry = { def, node, body, side, prevFocus: document.activeElement, byPointer: lastInputKind() === 'pointer' };
    open.set(name, entry);
    layer.appendChild(node);
    try { def.render(body); } catch (e) { console.error(`[ui] panel "${name}" render threw`, e); body.textContent = 'This panel could not be shown.'; }
    try { if (def.onOpen) def.onOpen(); } catch (e) { console.error(`[ui] panel "${name}" onOpen threw`, e); }
    game.events.emit('ui:panel', { name, open: true });
    return true;
  }

  return {
    register(name, def) {
      if (!name || !def || typeof def.render !== 'function') { console.warn('[ui] registerPanel needs a name and a render(el) function'); return; }
      const wasOpen = open.has(name);
      if (wasOpen) close(name, false);
      defs.set(name, def);
      if (wasOpen) openPanel(name);
    },
    has(name) { return defs.has(name); },
    open: openPanel,
    close,
    closeAll() { let any = false; for (const n of [...open.keys()]) any = close(n, false) || any; if (any && document.activeElement && document.activeElement.blur && layer.contains(document.activeElement)) document.activeElement.blur(); return any; },
    toggle(name) { return open.has(name) ? (close(name), false) : openPanel(name); },
    isOpen(name) { return name === undefined ? open.size > 0 : open.has(name); },
    openNames() { return [...open.keys()]; },
    update() {
      for (const [name, p] of open) {
        if (!p.def.update) continue;
        try { p.def.update(p.body); } catch (e) { console.error(`[ui] panel "${name}" update threw; it will not be updated again`, e); p.def = { ...p.def, update: null }; }
      }
    },
  };
}
