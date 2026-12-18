// THE IN-GAME HUD — everything on screen while the god is at work: top bar, god plate, hotbar and context strip,
// codex / godhood / civilization panels, prayers, event feed, inspect panel, minimap and floating feedback.
// Owner: hud.
//
//   createHud(game, ui) → { update(rdt), setVisible(bool), toggle(name), open(name), isOpen(name), has(name), destroy() }
//     name: 'god' | 'civ' | 'codex' | 'build' (Divine Plans) | 'council' (docked panels registered with ui.registerPanel) · 'chronicle' (the story
//           module's panel, when it exists) · 'prayers' (collapse the prayer list) · 'creatures' (unfold the
//           creature list) · 'map' (small / large minimap)
//
// The HUD only READS game.state, with one exception: state.god.hotbar (a UI preference kept in the god profile).
// Every widget is throttled to a few updates a second and writes to the DOM only when a value changed; the
// minimap overlay is the one thing drawn on its own faster clock. A widget that throws is reported once and the
// rest carry on.
//
// Events consumed: state:replaced · game:paused · game:speed · ui:powerSelected · ui:selection · ui:hotkey ·
//   form:changed · god:xp · god:levelup · god:unlock · god:renown (a toast) · power:cast (its note, as a float) ·
//   age:advanced · prayer:new/answered/expired · log · tip ·
//   settings:changed · world:heightChanged · world:seaLevel · world:treesChanged
//   (and lightning · impact · civ:died for captions, only when ui-core has no caption service)
//   · ui:placement · ui:placed · council:weights (the Divine Plans palette, the placing strip and the council)
// Events emitted: 'ui:hotbarChanged' {hotbar}
import './hud.css';
import './panels.css';
import './feedback.css';
import { el, tip as attachTip, show, setAttr, setClass, setStyle } from './util.js';
import { createPanelHost } from './panels.js';
import { createTopBar } from './topbar.js';
import { createGodPlate, registerGodPanel } from './godplate.js';
import { createHotbar } from './hotbar.js';
import { registerCodex } from './codex.js';
import { registerCivPanel } from './civpanel.js';
import { createPrayers, createFeed } from './side.js';
import { createCreatureList } from './creatures.js';
import { createInspect } from './inspect.js';
import { createMinimap } from './minimap.js';
import { createFeedback } from './feedback.js';
import { registerBuildPanels } from './build.js';
import { planFit, TOP_MAX, BOTTOM_MAX, TOP_COLLAPSE, BOTTOM_COLLAPSE, FIT_MIN } from './fit.js';

const TICK = 0.15;            // seconds between widget updates
const TIPBOX_EM = 19.6;       // the tips box's width plus its margin, in HUD em (see feedback.css)
const COL_MIN_EM = 16;        // height the side columns need between the bars (map header, map, prayer header), in HUD em
const BOTTOM_GAP = 6;         // px between the god plate and the hotbar, and the hotbar and the window's edge
const CHRONICLE_NAMES = ['chronicle', 'journal', 'story'];
const HOTKEY_PANELS = { codex: 'codex', panelGod: 'god', panelCiv: 'civ', panelChronicle: 'chronicle', buildPalette: 'build', panelCouncil: 'council' };

export function createHud(game, ui) {
  const mount = (ui && ui.layers && ui.layers.hud) || (ui && ui.el) || game.uiRoot || document.getElementById('ui-root') || document.body;
  const root = el('div.eoo-hud', { hidden: true });
  const offs = [];
  const reported = new Set();
  const report = (what, e) => { if (reported.has(what)) return; reported.add(what); console.error(`[hud] ${what} threw; it is skipped from now on until the next world`, e); };

  let visible = true, acc = TICK, compact = 0, tight = 0, fitted = false, fpsKnown = false, fit = 1;
  let prayers = null, minimap = null, bestiary = null, hotbar = null;

  const ctx = {
    game, ui, root,
    /** Subscribe to a game event; the HUD unsubscribes everything on destroy. A throwing handler never reaches the emitter. */
    on(type, fn) {
      const safe = (p) => { try { fn(p); } catch (e) { report(`the "${type}" handler`, e); } };
      const off = game.events.on(type, safe);
      offs.push(typeof off === 'function' ? off : () => { if (game.events.off) game.events.off(type, safe); });
    },
    tip: (target, content) => attachTip(ctx, target, content),
    visible: () => visible && !root.hidden,
    uiHasFps() { if (!fpsKnown) fpsKnown = !!(ui && ui.el && ui.el.querySelector('.eoo-fps')); return fpsKnown; },
    /** How far the HUD is shrunk below the chosen interface size to fit the window (1 = not at all). */
    fit: () => fit,
  };
  ctx.panels = createPanelHost(ctx);

  const chronicleName = () => CHRONICLE_NAMES.find((n) => ctx.panels.has(n)) || null;
  ctx.hud = {
    has(name) { return name === 'prayers' ? !!prayers : name === 'creatures' ? !!bestiary : name === 'map' ? !!minimap : name === 'chronicle' ? chronicleName() !== null : ctx.panels.has(name); },
    isOpen(name) {
      if (name === 'prayers') return !!prayers && prayers.isOpen();
      if (name === 'creatures') return !!bestiary && bestiary.isOpen();
      if (name === 'map') return !!minimap && minimap.isOpen();
      if (name === 'chronicle') { const n = chronicleName(); return n !== null && ctx.panels.isOpen(n); }
      return ctx.panels.isOpen(name);
    },
    toggle(name) {
      if (name === 'prayers') { if (prayers) prayers.toggle(); return; }
      if (name === 'creatures') { if (bestiary) bestiary.toggle(); return; }
      if (name === 'map') { if (minimap) minimap.toggle(); return; }
      const n = name === 'chronicle' ? chronicleName() : name;
      if (n !== null && ctx.panels.has(n)) ctx.panels.toggle(n);
    },
    open(name) {
      if (name === 'prayers') { if (prayers) prayers.toggle(true); return; }
      if (name === 'creatures') { if (bestiary) bestiary.toggle(true); return; }
      if (name === 'map') { if (minimap && !minimap.isOpen()) minimap.toggle(); return; }
      const n = name === 'chronicle' ? chronicleName() : name;
      if (n !== null && ctx.panels.has(n)) ctx.panels.open(n);
    },
  };

  // ── widgets ───────────────────────────────────────────────────────────────────────────────────
  const widgets = [];
  function make(name, factory) {
    try { const w = factory(); if (w) { w.name = name; widgets.push(w); } return w || null; } catch (e) { console.error(`[hud] the ${name} failed to start`, e); return null; }
  }
  const topbar = make('top bar', () => createTopBar(ctx));
  const plate = make('god plate', () => createGodPlate(ctx));
  hotbar = make('hotbar', () => createHotbar(ctx));
  const inspect = make('inspect panel', () => createInspect(ctx));
  const feed = make('event feed', () => createFeed(ctx));
  minimap = make('minimap', () => createMinimap(ctx));
  prayers = make('prayer list', () => createPrayers(ctx));
  bestiary = make('creature list', () => createCreatureList(ctx));
  const feedback = make('floating feedback', () => createFeedback(ctx));
  const placing = make('placing strip', () => registerBuildPanels(ctx));   // also registers the 'build' and 'council' panels
  for (const [name, register] of [['godhood panel', registerGodPanel], ['codex', registerCodex], ['civilization panel', registerCivPanel]]) {
    try { register(ctx); } catch (e) { console.error(`[hud] the ${name} failed to register`, e); }
  }

  const leftCol = el('div.eoh-col.eoh-left-col', inspect && inspect.el, feed && feed.el);
  const rightCol = el('div.eoh-col.eoh-right-col', minimap && minimap.el, prayers && prayers.el, bestiary && bestiary.el);
  const fx = feedback ? feedback.els : null;
  if (hotbar && fx) hotbar.el.insertBefore(fx.formHud, hotbar.el.firstChild);
  for (const node of [topbar && topbar.el, leftCol, rightCol, plate && plate.el, hotbar && hotbar.el, placing && placing.el, fx && fx.tipBox, fx && fx.floats, fx && fx.caption, fx && fx.banner, !hotbar && fx ? fx.formHud : null]) if (node) root.appendChild(node);
  mount.appendChild(root);

  // ── panel keys the controller cannot route itself (the map and the prayer list are widgets, not panels) ──
  ctx.on('ui:hotkey', (e) => {
    const action = e && e.action;
    if (action === 'panelMap') { if (!ctx.panels.has('map')) ctx.hud.toggle('map'); }
    else if (action === 'panelPrayers') { if (!ctx.panels.has('prayers') && !ctx.panels.has('prayer')) ctx.hud.toggle('prayers'); }
    else if (!ctx.panels.native && HOTKEY_PANELS[action]) ctx.hud.toggle(HOTKEY_PANELS[action]);
  });

  // ── layout that depends on what else is on screen ─────────────────────────────────────────────
  const panelLayer = () => (ctx.panels.native && ui.layers && ui.layers.panels) || root;
  // Measuring forces the browser to lay the page out at once, so it is done only when something can have moved:
  // for a short while after a docked panel opens or closes (it slides in), and for the top bar every couple of
  // seconds (a number gaining a digit) or after the window or the interface scale changed.
  let panelSig = '', panelSettle = 0, barCheck = 0;
  function layout() {
    // a docked panel takes the place of the column on its side: the inspect panel steps aside, the rest hides
    const layer = panelLayer();
    const left = layer.querySelector('.eoo-panel-frame.eoo-side-left');
    const right = layer.querySelector('.eoo-panel-frame.eoo-side-right');
    const sig = (left ? left.dataset.panel || left.className : '') + '|' + (right ? right.dataset.panel || right.className : '');
    if (sig !== panelSig) { panelSig = sig; panelSettle = 8; }
    setClass(root, 'eoh-left-open', !!left);
    setClass(root, 'eoh-right-open', !!right);
    if (left && panelSettle > 0) setStyle(root, '--eoh-left', Math.round(left.getBoundingClientRect().right - root.getBoundingClientRect().left) + 'px');
    if (panelSettle > 0) panelSettle--;
    // every couple of seconds: does it all still fit (a digit gained in the stores, a longer level line on the god
    // plate)? If not, fit afresh (the hotbar's step aside is re-measured here too)
    if (fitted && --barCheck <= 0) {
      barCheck = 14;
      const ok = topFits() && placeBottom();
      if (!ok && (compact < TOP_MAX || tight < BOTTOM_MAX || fit > FIT_MIN)) relax();
    }
    // after the window or the interface scale changed: fit the HUD to the window (see fitPass)
    if (!fitted) { barCheck = 14; fitPass(); fitted = true; }
  }

  // ── fitting the HUD to the window ─────────────────────────────────────────────────────────────
  // The player's interface and text sizes are honoured as far as the window allows: the HUD first collapses
  // detail (into tooltips and a tighter arrangement: fit.js lists the steps), and only then shrinks as a whole in
  // small steps (--eoh-fit) rather than push a control off screen; the last-resort steps (the city's name, the god
  // plate's name) go only once it has shrunk well below the chosen size. Widths and heights only change with the
  // window, the interface / text size or the god, so this runs once after one of them changes (a few forced layouts).
  const fitHost = (game.uiRoot && game.uiRoot.style) ? game.uiRoot : root;
  function setFit(f) {
    fit = f;
    const v = f >= 1 ? '' : f.toFixed(3);
    if (fitHost.style.getPropertyValue('--eoh-fit') === v) return;
    if (!v) fitHost.style.removeProperty('--eoh-fit'); else fitHost.style.setProperty('--eoh-fit', v);
  }
  // data-compact / data-tight say how far each ladder went; data-shed lists every step taken (hud.css matches
  // [data-shed~='c3'] and so on, so each step keeps those before it)
  function setShed() {
    const t = [];
    for (let i = 1; i <= compact; i++) t.push('c' + i);
    for (let i = 1; i <= tight; i++) t.push('t' + i);
    setAttr(root, 'data-shed', t.length ? t.join(' ') : null);
  }
  function setCompact(n) { compact = n; setAttr(root, 'data-compact', n > 0 ? n : null); setShed(); }
  function setTight(n) { tight = n; setAttr(root, 'data-tight', n > 0 ? n : null); setShed(); }
  function shedTop(max) {
    if (!topbar) return;
    const bar = topbar.el;
    while (compact < max && bar.scrollWidth > bar.clientWidth + 1) setCompact(compact + 1);
  }
  const hudEm = () => parseFloat(getComputedStyle(root).fontSize) || 13;
  /**
   * The bottom row: the hotbar sits centred, unless the god plate needs the room, when it steps aside to the right
   * (--eoh-bottom-shift); it must clear the plate, the window's edges and (unfolded) the tips box. Sets the shift.
   */
  function placeBottom() {
    root.style.removeProperty('--eoh-bottom-shift');
    if (!plate || !hotbar) return true;
    const row = hotbar.el.querySelector('.eoh-hotbar-row');
    if (!row) return true;
    const rr = row.getBoundingClientRect(), pr = plate.el.getBoundingClientRect(), hr = root.getBoundingClientRect();
    if (rr.top < hr.top) return false;
    const shift = Math.max(0, Math.ceil(pr.right + BOTTOM_GAP - rr.left));
    const right = hr.right - BOTTOM_GAP - (tight > 0 ? 0 : hudEm() * TIPBOX_EM);
    if (rr.left + shift < hr.left || rr.right + shift > right + 1) return false;
    if (shift > 0) root.style.setProperty('--eoh-bottom-shift', shift + 'px');
    return true;
  }
  function topFits() { return !topbar || topbar.el.scrollWidth <= topbar.el.clientWidth + 1; }
  /** Room between the top bar and the hotbar for the map and the prayer list (the columns span exactly that). */
  function columnsFit() {
    const h = leftCol.getBoundingClientRect().height;
    return !(h > 0) || h / hudEm() >= COL_MIN_EM;
  }
  const probe = {
    top(f, c) { setFit(f); setCompact(c); return topFits(); },
    bottom(f, t) { setFit(f); setTight(t); return placeBottom(); },
    columns(f) { setFit(f); return columnsFit(); },
  };
  function fitPass() {
    const plan = planFit(probe);
    setFit(plan.fit); setCompact(plan.compact); setTight(plan.tight);
    placeBottom();
    // content that outgrows this later (a digit, a longer level line) is caught by the check in layout()
  }
  const relax = () => { fitted = false; panelSettle = 8; acc = TICK; };
  window.addEventListener('resize', relax);
  ctx.on('settings:changed', (e) => { if (!e || e.key === 'uiScale' || e.key === 'textSize' || e.key === 'dyslexicFont' || e.key === undefined) relax(); });
  ctx.on('state:replaced', relax);   // another god: another name on the plate

  function resetAll() {
    reported.clear();
    for (const w of widgets) { try { if (w.reset) w.reset(); } catch (e) { report(`resetting the ${w.name}`, e); } }
    acc = TICK;
  }
  ctx.on('state:replaced', resetAll);
  if (game.state) resetAll();

  return {
    /** Called once per rendered frame with real (unscaled) seconds. */
    update(rdt) {
      const on = visible && !!game.state;
      show(root, on);
      if (!on) return;
      const dt = Number.isFinite(rdt) && rdt > 0 ? Math.min(rdt, 0.5) : 0.016;
      if (minimap && !reported.has('the minimap')) { try { minimap.frame(dt); } catch (e) { report('the minimap', e); } }
      // Every widget refreshes TICK seconds apart, but their turns are staggered across frames (each starts at its
      // own phase), so no single frame pays for the whole HUD. A forced refresh (acc >= TICK) updates them all.
      const all = acc >= TICK;
      acc += dt;
      for (let i = 0; i < widgets.length; i++) {
        const w = widgets[i];
        if (w._phase === undefined) w._phase = (i / widgets.length) * TICK;
        w._phase += dt;
        if (!all && w._phase < TICK) continue;
        w._phase = all ? (i / widgets.length) * TICK * 0.5 : Math.min(w._phase - TICK, TICK * 0.5);
        if (reported.has('the ' + w.name)) continue;
        try { w.tick(); } catch (e) { report('the ' + w.name, e); }
      }
      if (acc < TICK) return;
      acc = 0;
      if (!ctx.panels.native) ctx.panels.update();
      try { layout(); } catch (e) { report('the layout pass', e); }
    },
    /** The HUD displays 'tip' events in its own box (the story UI then leaves them alone). */
    showsTips: true,
    /** A level-up / unlock / age banner is on screen (the story narration waits for it). */
    bannerBusy: () => !!(feedback && feedback.bannerBusy && feedback.bannerBusy()),
    setVisible(v) { visible = !!v; show(root, visible && !!game.state); if (visible) acc = TICK; },
    /** Take a power in hand the way a click on its slot does (opens the mode chooser where the power has modes). */
    armPower: (id) => (ctx.armPower ? ctx.armPower(id, false) : false),
    /** How the HUD fits the window: {fit, compact, tight} (for tests and screenshots). */
    fitInfo: () => ({ fit, compact, tight }),
    /** Debug: try a fit (and soft shedding) and say what does not fit; the next layout pass fits afresh. */
    debugFit(f) {
      setFit(f); setCompact(0); setTight(0); shedTop(TOP_COLLAPSE);
      let t = 0; while (!placeBottom() && t < BOTTOM_COLLAPSE) setTight(++t);
      const r = { fit: f, top: topFits(), bottom: placeBottom(), columns: columnsFit(), compact, tight, maxCompact: TOP_MAX, maxTight: BOTTOM_MAX };
      r.ok = r.top && r.bottom && r.columns;
      relax();
      return r;
    },
    toggle: (name) => ctx.hud.toggle(name),
    open: (name) => ctx.hud.open(name),
    isOpen: (name) => ctx.hud.isOpen(name),
    has: (name) => ctx.hud.has(name),
    destroy() {
      for (const off of offs.splice(0)) { try { off(); } catch { /* already gone */ } }
      window.removeEventListener('resize', relax);
      if (fitHost !== root) fitHost.style.removeProperty('--eoh-fit');
      for (const w of widgets) { try { if (w.destroy) w.destroy(); } catch (e) { console.warn(`[hud] the ${w.name} did not shut down cleanly`, e); } }
      ctx.panels.destroy();
      root.remove();
    },
  };
}
