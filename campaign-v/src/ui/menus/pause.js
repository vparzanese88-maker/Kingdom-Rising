// PAUSE MENU — Esc in play. Time stops while it is open. Owner: ui-core.
import { h } from '../services/dom.js';
import { rule } from './frame.js';
import { GOD_BY_ID } from '../../sim/data/gods.js';
import { AGES } from '../../sim/data/ages.js';

export function openPause(game, ui, menus) {
  const wasPaused = game.paused;
  game.setPaused(true);
  const st = game.state;
  const god = st ? GOD_BY_ID[st.god.id] : null;
  const where = st ? [god ? god.name : '', st.civ.name || 'An unnamed people', (AGES[st.civ.age] || AGES[0]).name, 'Year ' + st.time.year].filter(Boolean).join(' · ') : '';
  const btn = (label, onclick, extra) => h('button.eoo-btn.eoo-title-btn', { type: 'button', onclick, class: extra && extra.cls ? extra.cls : '', 'data-autofocus': extra && extra.focus ? '' : null }, h('span.eoo-btn-label', label), extra && extra.sub ? h('span.eoo-btn-desc', extra.sub) : null);
  let exiting = false;
  // the slot the world keeps to can change while the menu is open (Save → Save here on another slot): the line follows it
  const keepingTo = () => (typeof game.slot === 'number' ? `Keeping to slot ${game.slot}` : 'Not yet kept in a slot');
  const saveBtn = btn('Save', () => menus.openSlots('save'), { sub: keepingTo() });
  const saveSub = saveBtn.querySelector('.eoo-btn-desc');
  const refreshSave = () => { if (saveSub) saveSub.textContent = keepingTo(); };
  const offs = [
    game.events.on('ui:screen', refreshSave),                                  // back from the Save / Load screen
    game.events.on('save:written', () => Promise.resolve().then(refreshSave)),   // (the slot is taken just after the write)
  ];
  const el = h('div', { 'aria-label': 'Pause menu' },
    h('div.eoo-menu.eoo-frame.eoo-pause',
      h('div.eoo-meander', { 'aria-hidden': 'true' }),
      h('div.eoo-kicker', 'The world holds its breath'),
      h('h1.eoo-menu-title', 'Paused'),
      h('p.eoo-pause-where', where),
      rule(),
      h('nav.eoo-title-nav', { 'aria-label': 'Pause menu' },
        btn('Resume', () => resume(), { focus: true, cls: 'primary' }),
        saveBtn,
        btn('Load', () => menus.openSlots('load')),
        btn('Settings', () => menus.openSettings()),
        btn('How to Play', () => menus.openHowTo()),
        btn('Exit to Title', () => exit(), { sub: game.settings.get('autosave') ? 'Your world is saved first' : 'Autosave is off: you will be asked' }))));
  const handle = ui.screens.push({ id: 'pause', el, veil: 'dim', onEscape: () => resume(), onClose: () => { for (const off of offs) if (typeof off === 'function') off(); if (!exiting && game.mode === 'play' && !wasPaused) game.setPaused(false); } });
  function resume() { handle.close(); }
  async function exit() {
    if (exiting) return;
    await menus.exitToTitle({ onCommit: () => { exiting = true; } });
  }
  return handle;
}
