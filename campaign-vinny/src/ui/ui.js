// UI CORE — the DOM interface over the canvas: layers, shared services, menus, and the glue that creates the
// in-game HUD (src/ui/hud, owner "hud") and the story UI (src/ui/story, owner "story"). Owner: ui-core.
//
// game.ui (see docs/ARCHITECTURE.md §7 and §9.5):
//   el                      the root element (#ui-root)       layers {hud, panels, modal, screen}
//   update(rdt)             once per frame
//   toast(text, kind?, opts?)                kinds: info | good | bad | warn | divine | story
//   modal({title, html|text, options:[{id,label,desc?,danger?,primary?,cancel?}], pause?, wide?}) → Promise<optionId>
//   confirm({title, text|html, yes?, no?, danger?, pause?}) → Promise<boolean>
//   showScreen({id, title, html, buttons:[{id,label}], onButton(id, handle), kicker?, veil?}) → {close()}
//        (a button press closes the screen unless onButton returns false)
//   registerPanel(name, {title, icon?, side?, wide?, render(el), update?(el)}) · openPanel(name) · closePanels()
//   togglePanel(name) · closePanel(name) · isPanelOpen(name?) · hasPanel(name)
//   tooltip(el, htmlOrFn) → detach()
//   isPointerOverUI() · isModalOpen() (a dialog or a full-screen menu owns the keyboard)
//   flyTo(x, z, dist?)      move the divine camera
//   hudHidden · setHudHidden(bool) · caption(text)
//   screens                 the screen stack (services/screens.js)       menus  (menus/index.js): showTitle, openPause …
//   openPauseMenu()         used by the controller on Esc
//   captureKeys(fn|null)    route every keydown to fn(e) (key rebinding); pass null to release
//   capturePad(fn|null)     route the next gamepad button presses to fn(buttonIndex) (pad rebinding); while set, the
//                           game ignores the pad (isModalOpen() is true); pass null to release
// Events emitted: 'ui:modal' {open} · 'ui:screen' {id, open} · 'ui:panel' {name, open} · 'ui:hud' {hidden}
import { h } from './services/dom.js';
import { createToasts } from './services/toast.js';
import { createModals } from './services/modal.js';
import { createScreens } from './services/screens.js';
import { createPanels } from './services/panels.js';
import { createTooltips } from './services/tooltip.js';
import { createCaptions } from './services/captions.js';
import { createPadNav } from './services/padnav.js';
import { createMenus } from './menus/index.js';
import { createHud } from './hud/index.js';
import { fpsLabel } from './hud/topbar.js';
import { createStoryUI } from './story/index.js';

export function createUI(game) {
  const root = game.uiRoot;
  root.classList.add('eoo-ui');
  root.setAttribute('role', 'application');
  root.setAttribute('aria-label', 'Eyes of Olympus');
  game.settings.apply();

  const layers = {
    hud: h('div.eoo-layer.eoo-layer-hud'),
    panels: h('div.eoo-layer.eoo-layer-panels'),
    modal: h('div.eoo-layer.eoo-layer-modal'),
    screen: h('div.eoo-layer.eoo-layer-screen'),
  };
  root.append(layers.hud, layers.panels, layers.screen, layers.modal);
  // ?nohud=1: no overlays over the world while playing (HUD, narration, toasts, captions, fps); menus still work
  if (game.params.nohud) root.classList.add('eoo-nohud');

  // The HUD, panels, toasts and tooltips grow a little with a large window (15 px layout unit at 1280x720, about
  // 19 px at 1920x1080), on top of the interface-size setting; the menu layers have their own, steeper rule.
  function fitViewport() {
    const w = window.innerWidth || 1280, hgt = window.innerHeight || 720;
    const px = Math.min(19, Math.max(15, 0.0055 * hgt + 0.003 * w + 7.2));
    root.style.setProperty('--eoo-vscale', (px / 15).toFixed(3));
  }
  fitViewport();
  window.addEventListener('resize', fitViewport);

  const toasts = createToasts(game, root);
  const modals = createModals(game, layers.modal);
  const screens = createScreens(game, layers.screen);
  const panels = createPanels(game, layers.panels);
  const tooltips = createTooltips(game, root);
  const captions = createCaptions(game, root);
  const fpsEl = h('div.eoo-fps', { 'aria-hidden': 'true', hidden: true });
  root.appendChild(fpsEl);

  // ── pointer-over-UI tracking ──────────────────────────────────────────────────────────────────
  // The root lets pointer events fall through to the canvas; UI elements opt back in. So "over the UI"
  // simply means the pointer's target lives inside the root.
  let overUI = false, lastTarget = null, lastX = -1, lastY = -1;
  const inUI = (t) => !!(t && t !== root && t.nodeType === 1 && root.contains(t));
  function trackPointer(e) { lastTarget = e.target; lastX = e.clientX; lastY = e.clientY; overUI = inUI(e.target); }
  document.addEventListener('pointermove', trackPointer, true);
  document.addEventListener('pointerdown', trackPointer, true);
  document.addEventListener('pointerover', trackPointer, true);
  function isPointerOverUI() {
    if (screens.count() || modals.isOpen()) return true;
    // the element under a resting pointer may have been removed (or a new one may have appeared) since the last move
    if (lastTarget && !lastTarget.isConnected && lastX >= 0) { lastTarget = document.elementFromPoint(lastX, lastY); overUI = inUI(lastTarget); }
    return overUI;
  }
  // Mouse players never need keyboard focus to linger on the HUD button they just clicked (Space must pause,
  // not press it again). Keyboard players keep their focus: this only follows real pointer clicks.
  document.addEventListener('click', (e) => {
    if (!e.detail || !(layers.hud.contains(e.target) || layers.panels.contains(e.target))) return;
    setTimeout(() => {
      const ae = document.activeElement;
      if (!ae || ae === document.body || !(layers.hud.contains(ae) || layers.panels.contains(ae))) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) || ae.isContentEditable) return;
      ae.blur();
    }, 0);
  }, true);

  // ── keyboard: dialogs and menus own the keys while they are up ────────────────────────────────
  let keyCapture = null;
  window.addEventListener('keydown', (e) => {
    if (keyCapture) { e.preventDefault(); e.stopImmediatePropagation(); try { keyCapture(e); } catch (err) { console.error(err); } return; }
    if (e.key === 'Escape') tooltips.hide();
    let used = false;
    if (modals.isOpen()) used = modals.onKey(e);
    else if (screens.count()) used = screens.onKey(e);
    // A consumed key must not reach the game's input as well (Esc would close the dialog AND open the pause menu).
    if (used) e.stopImmediatePropagation();
  }, true);
  const padNav = createPadNav(() => modals.root() || screens.root(), () => { if (!modals.cancel()) screens.escape(); });

  // first gesture unlocks audio (browsers keep WebAudio suspended until then)
  const unlockAudio = () => {
    try { if (game.audio && game.audio.resume) game.audio.resume(); } catch (e) { console.warn('[ui] audio resume failed', e); }
    window.removeEventListener('pointerdown', unlockAudio, true); window.removeEventListener('keydown', unlockAudio, true);
  };
  window.addEventListener('pointerdown', unlockAudio, true);
  window.addEventListener('keydown', unlockAudio, true);

  let hud = null, menus = null, hudHidden = false, fpsT = 0;
  function refreshHud() {
    const show = game.mode === 'play' && !game.params.nohud && !hudHidden;
    try { if (hud && hud.setVisible) hud.setVisible(show); } catch (e) { console.error('[ui] hud.setVisible threw', e); }
    layers.hud.classList.toggle('eoo-hidden', !show);
    layers.panels.classList.toggle('eoo-hidden', game.mode !== 'play');
  }

  const ui = {
    el: root, layers, screens,
    toast(text, kind, opts) { return toasts.show(text, kind, opts); },
    modal(opts) { return modals.open(opts); },
    confirm(o = {}) {
      return modals.open({ title: o.title || 'Are you sure?', text: o.text, html: o.html, pause: o.pause, alert: true,
        options: [{ id: 'yes', label: o.yes || 'Yes', danger: !!o.danger, primary: !o.danger }, { id: 'no', label: o.no || 'Cancel', cancel: true }], focus: o.danger ? 1 : 0 }).then((id) => id === 'yes');
    },
    showScreen(opts) { return screens.generic(opts || {}); },
    registerPanel(name, def) { panels.register(name, def); },
    openPanel(name) { return panels.open(name); },
    closePanel(name) { return panels.close(name); },
    closePanels() { return panels.closeAll(); },
    togglePanel(name) { return panels.toggle(name); },
    isPanelOpen(name) { return panels.isOpen(name); },
    hasPanel(name) { return panels.has(name); },
    tooltip(el, htmlOrFn) { return tooltips.attach(el, htmlOrFn); },
    isPointerOverUI,
    isModalOpen() { return modals.isOpen() || screens.count() > 0 || padNav.capturing; },
    flyTo(x, z, dist) {
      const rig = game.engine && game.engine.cameraRig;
      if (!rig || !rig.flyTo || !Number.isFinite(x) || !Number.isFinite(z)) return;
      const t = { x, z };
      if (Number.isFinite(dist)) t.dist = dist;
      try { rig.flyTo(t, 1.2); } catch (e) { console.warn('[ui] flyTo failed', e); }
    },
    caption(text) { captions.show(text); },
    get hudHidden() { return hudHidden; },
    setHudHidden(b) {
      b = !!b;
      if (b === hudHidden) return;
      hudHidden = b;
      refreshHud();
      game.events.emit('ui:hud', { hidden: hudHidden });
      if (hudHidden && game.mode === 'play') toasts.show(`Interface hidden. Press ${game.input ? game.input.bindingLabel('toggleHud') : 'H'} to bring it back.`, 'info');
    },
    captureKeys(fn) { keyCapture = typeof fn === 'function' ? fn : null; },
    capturePad(fn) { padNav.setCapture(fn); },
    openPauseMenu() { if (menus) menus.openPause(); },
    update(rdt) {
      try { if (hud && hud.update) hud.update(rdt); } catch (e) { if (!ui._hudErr) { ui._hudErr = true; console.error('[ui] hud.update threw', e); } }
      panels.update();
      tooltips.update();
      padNav.update(rdt);
      if (menus) menus.update(rdt);
      fpsT -= rdt;
      if (fpsT <= 0) {
        fpsT = 0.5;
        const on = !!game.settings.get('showFps');
        if (fpsEl.hidden === on) fpsEl.hidden = !on;
        if (on) fpsEl.textContent = fpsLabel(game.fps);   // one decimal below 10 fps, like the HUD's own counter
      }
    },
    _hudErr: false,
  };
  game.ui = ui; // (game.js assigns the same object again) lets modules created below reach the services at once

  try { hud = createHud(game, ui); } catch (e) { console.error('[ui] the HUD failed to start', e); }
  try { ui.story = createStoryUI(game, ui); } catch (e) { console.error('[ui] the story UI failed to start', e); }
  ui.hud = hud;
  menus = createMenus(game, ui);
  ui.menus = menus;

  game.events.on('game:mode', () => {
    panels.closeAll();
    tooltips.hide();
    if (game.mode !== 'play' && hudHidden) { hudHidden = false; game.events.emit('ui:hud', { hidden: false }); }
    refreshHud();
  });
  game.events.on('state:replaced', () => { tooltips.hide(); });
  refreshHud();
  return ui;
}
