// MENUS — title screen, new-god flow, load/save slots, pause menu, settings, how to play, credits. Owner: ui-core.
//
//   const menus = createMenus(game, ui)
//   menus.showTitle()            (also shown automatically whenever game.mode becomes 'menu')
//   menus.openNewGod() · menus.openSlots('load'|'save') · menus.openSettings(tab?) · menus.openHowTo() · menus.openCredits()
//   menus.openCampaignM()        an empty Campaign M screen (title and Back only)
//   menus.openPause() · menus.isPauseOpen()
//   menus.startRun({godId, peopleId, seed?, slot?})   start a run and save it at once
//   menus.loadSlot(slot) → Promise<bool>              load with friendly failure handling
//   menus.autosave(announce?) → Promise               write the autosave (and the run's own slot) now
//   menus.exitToTitle({onCommit?}) → Promise<bool>    leave the run for the title, saving first (Settings → Autosave
//                                                      off: asks Save and exit / Exit without saving / Stay); used by
//                                                      the pause menu and the ending card
//   menus.fate                                        the fate keeper (fate.js): a people's end is written at once;
//                                                      a fallen people's every save is sealed (and sealed again with
//                                                      the god's growth before a load or leaving: fate.settle())
//   menus.update(rdt)
import './menus.css';
import { h } from '../services/dom.js';
import { menuFrame } from './frame.js';
import { createTitleScreen } from './title.js';
import { openNewGod } from './newgod.js';
import { openSlots } from './slots.js';
import { openPause } from './pause.js';
import { openHowTo } from './howto.js';
import { openCredits } from './credits.js';
import { createSettingsView } from './settingsView.js';
import { createFateKeeper } from './fate.js';
import { createExitToTitle } from './leave.js';

export function createMenus(game, ui) {
  let title = null, loading = false;
  const fate = createFateKeeper(game, ui);
  let exitToTitle = null;

  const menus = {
    showTitle() {
      if (!title) title = createTitleScreen(game, ui, menus);
      if (!ui.screens.has('title')) ui.screens.push({ id: 'title', el: title.el, veil: 'clear', onEscape: null });
      title.refresh();
    },
    openNewGod() { return openNewGod(game, ui, menus); },
    openSlots(mode) { return openSlots(game, ui, menus, mode); },
    openHowTo() { return openHowTo(game, ui); },
    openCredits() { return openCredits(game, ui); },
    /** Campaign M: an empty screen for now (title, Back, nothing else). */
    openCampaignM() {
      const frame = menuFrame({ title: 'Campaign M', narrow: true, onBack: () => handle.close() });
      frame.foot.append(h('span.eoo-foot-hint'), h('button.eoo-btn.primary', { type: 'button', 'data-autofocus': '', onclick: () => handle.close() }, 'Back'));
      const handle = ui.screens.push({ id: 'campaign-m', el: frame.el, veil: 'dark', onEscape: () => handle.close() });
      return handle;
    },
    openSettings(tab) {
      const frame = menuFrame({ title: 'Settings', kicker: 'Changes apply at once and are remembered', wide: true, onBack: () => handle.close() });
      const view = createSettingsView(game, ui, { tab });
      frame.body.append(view.el);
      frame.body.classList.add('eoo-flush');
      frame.foot.append(h('span.eoo-foot-hint', 'Stored in this browser only.'), h('button.eoo-btn.primary', { type: 'button', onclick: () => handle.close() }, 'Done'));
      const handle = ui.screens.push({ id: 'settings', el: frame.el, veil: 'dark', onEscape: () => handle.close(), onClose: () => view.dispose() });
      return handle;
    },
    openPause() {
      if (game.mode !== 'play' || ui.isModalOpen()) return null;
      ui.closePanels();
      return openPause(game, ui, menus);
    },
    isPauseOpen() { return ui.screens.has('pause'); },

    async startRun(opts) {
      try {
        game.startNewRun(opts);
      } catch (e) {
        console.error('[menus] could not start a run', e);
        ui.toast('The world could not be raised. Try another seed.', 'bad');
        return false;
      }
      if (opts.slot !== null && opts.slot !== undefined) {
        try { await game.saveToSlot(opts.slot); } catch (e) { if (!e || !e.friendly) ui.toast('The new world could not be saved to its slot.', 'warn'); }
      }
      return true;
    },

    async loadSlot(slot) {
      if (loading) return false;
      loading = true;
      try {
        // a fallen people is being sealed into its saves this very moment (fate.js): let it finish first, so no slot is
        // read from before the end; and a fallen world in play is sealed with the god as they are now, so the load
        // cannot set the god back (as F9 does)
        try { await fate.settle(); } catch { /* the lock reports its own failure */ }
        // during play, progress since the last save would be lost: ask first, as F9 does (controller.confirmLoseProgress)
        const ctl = game.controller;
        if (game.mode === 'play' && ctl && typeof ctl.confirmLoseProgress === 'function'
          && !(await ctl.confirmLoseProgress(slot, `Load ${game.save.slotLabel(slot)}?`))) return false;
        const ok = await game.loadFromSlot(slot);
        if (!ok) {
          // the game sets a specific sentence for damaged saves and saves from a newer version; an empty slot has none
          const err = game.lastLoadError;
          if (err && err.slot === slot && err.message) ui.toast(err.message, err.reason === 'newer' ? 'bad' : 'warn');
          else ui.toast(`${game.save.slotLabel(slot)} is empty.`, 'warn');
          if (title) title.refresh();
          return false;
        }
        ui.toast(`${game.save.slotLabel(slot)} loaded.`, 'good');
        return true;
      } catch (e) {
        console.error('[menus] load failed', e);
        ui.toast('That save is damaged and could not be loaded.', 'bad');
        return false;
      } finally { loading = false; }
    },

    async autosave(announce) {
      if (game.mode !== 'play' || !game.state) return false;
      try {
        await game.saveToSlot('auto');
        if (typeof game.slot === 'number') await game.saveToSlot(game.slot);
        if (announce) ui.toast('World saved.', 'good');
        return true;
      } catch (e) { if (!e || !e.friendly) ui.toast('The world could not be saved.', 'bad'); return false; }
    },

    exitToTitle: (opts) => exitToTitle(opts),

    fate,

    // (the frame loop honours Settings → Autosave itself; nothing to do per frame)
    update() {},
  };

  exitToTitle = createExitToTitle(game, ui, menus, fate);

  // The docked settings panel (reachable from the HUD while playing).
  let panelView = null;
  ui.registerPanel('settings', {
    title: 'Settings', icon: 'ui:settings', side: 'right', wide: true,
    render(el) { panelView = createSettingsView(game, ui, {}); el.append(panelView.el); },
    onClose() { if (panelView) panelView.dispose(); panelView = null; },
  });

  game.events.on('game:mode', (p) => {
    ui.screens.closeAll();
    if (game.mode === 'menu') menus.showTitle();
  });
  game.events.on('save:written', () => { if (title && game.mode === 'menu') title.refresh(); });
  game.events.on('save:removed', () => { if (title) title.refresh(); });
  game.events.on('save:imported', () => { if (title) title.refresh(); });
  // Leaving the page mid-run: one last autosave attempt (best effort; storage writes may not finish).
  // (a fallen world is sealed with the god as they are, autosave on or off: fate.settle)
  window.addEventListener('pagehide', () => {
    if (game.mode !== 'play') return;
    if (game.settings.get('autosave') && !game.params.noautosave) menus.autosave(false);
    fate.settle();
  });
  if (game.mode === 'menu') menus.showTitle();
  return menus;
}
