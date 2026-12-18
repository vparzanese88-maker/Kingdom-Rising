// PANEL HOST — the HUD's panels (god, codex, civilization) live in ui-core's docked panel service
// (ui.registerPanel / togglePanel …). When that service is missing (the HUD running on its own in a test page)
// the same definitions are shown in a plain private frame so nothing is lost. Owner: hud.
import { icon } from '../icons.js';
import { el } from './util.js';

export function createPanelHost(ctx) {
  const { ui } = ctx;
  const native = !!(ui && typeof ui.registerPanel === 'function' && typeof ui.togglePanel === 'function');
  /** fallback only: name → def, and the open frames */
  const defs = new Map();
  const open = new Map();

  function closeLocal(name) {
    const p = open.get(name);
    if (!p) return false;
    open.delete(name);
    p.node.remove();
    try { if (p.def.onClose) p.def.onClose(); } catch (e) { console.error(`[hud] panel "${name}" onClose threw`, e); }
    return true;
  }
  function openLocal(name) {
    const def = defs.get(name);
    if (!def) return false;
    if (open.has(name)) return true;
    const side = def.side === 'left' ? 'left' : 'right';
    for (const [n, p] of [...open]) if (p.side === side) closeLocal(n);
    const body = el('div.eoo-panel-body');
    const node = el('section.eoo-panel-frame.eoo-frame.eoh-own-panel', { class: 'eoo-side-' + side + (def.wide ? ' eoo-wide' : ''), role: 'region', 'aria-label': def.title || name, dataset: { panel: name } },
      el('header.eoo-panel-head',
        def.icon ? el('span.eoo-panel-icon', { 'aria-hidden': 'true', html: icon(def.icon, 22) }) : null,
        el('h2.eoo-panel-title', def.title || name),
        el('button.eoo-icon-btn', { type: 'button', 'aria-label': `Close ${def.title || name}`, onclick: () => closeLocal(name) }, '✕')),
      body);
    open.set(name, { def, node, body, side });
    ctx.root.appendChild(node);
    try { def.render(body); } catch (e) { console.error(`[hud] panel "${name}" render threw`, e); body.textContent = 'This panel could not be shown.'; }
    try { if (def.onOpen) def.onOpen(); } catch (e) { console.error(`[hud] panel "${name}" onOpen threw`, e); }
    return true;
  }

  return {
    native,
    register(name, def) { if (native) ui.registerPanel(name, def); else defs.set(name, def); },
    has(name) { return native ? (typeof ui.hasPanel === 'function' ? !!ui.hasPanel(name) : true) : defs.has(name); },
    open(name) { return native ? ui.openPanel(name) : openLocal(name); },
    close(name) { return native ? ui.closePanel(name) : closeLocal(name); },
    toggle(name) { return native ? ui.togglePanel(name) : open.has(name) ? (closeLocal(name), false) : openLocal(name); },
    isOpen(name) { return native ? (typeof ui.isPanelOpen === 'function' ? !!ui.isPanelOpen(name) : false) : open.has(name); },
    /** fallback frames only: ui-core drives the update hooks of its own panels */
    update() {
      for (const [name, p] of open) {
        if (!p.def.update) continue;
        try { p.def.update(p.body); } catch (e) { console.error(`[hud] panel "${name}" update threw; it will not be updated again`, e); p.def = { ...p.def, update: null }; }
      }
    },
    destroy() { for (const n of [...open.keys()]) closeLocal(n); defs.clear(); },
  };
}
