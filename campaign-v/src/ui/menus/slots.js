// SAVE SLOTS SCREEN — load / save / delete / export / import. Owner: ui-core.
//   openSlots(game, ui, menus, 'load' | 'save')
import { h, formatDate } from '../services/dom.js';
import { menuFrame, safeIcon } from './frame.js';
import { GOD_BY_ID } from '../../sim/data/gods.js';
import { PEOPLE_BY_ID } from '../../sim/data/peoples.js';
import { AGES } from '../../sim/data/ages.js';
import { metaFallen } from '../../core/worldId.js';

// a fallen people reads as fallen whatever ending was told (every save of their world is sealed: menus/fate.js) —
// dead, or an ending they do not survive (Titanomachy can end with the city still standing)
// `sealed`: the world is on the fallen-world list (a save of it from before the fall, which will not load)
export const ENDING_WORDS = (m, sealed = false) => (sealed || metaFallen(m) ? 'They have fallen' : m.ending ? 'The tale is told' : 'They endure');

export function openSlots(game, ui, menus, mode = 'load') {
  const saving = mode === 'save';
  const frame = menuFrame({ title: saving ? 'Save the World' : 'Load a World', kicker: saving ? 'Choose where to keep it' : 'Return to a world you have watched', wide: true, onBack: () => handle.close() });
  const grid = h('div.eoo-slot-grid');
  const status = h('span.eoo-foot-hint', { role: 'status' });
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-hidden': 'true', tabindex: '-1' });
  let importTarget;
  file.addEventListener('change', async () => {
    const f = file.files && file.files[0];
    file.value = '';
    if (!f) return;
    try {
      const meta = await game.save.importFile(f, importTarget);
      ui.toast(`Imported into ${game.save.slotLabel(meta.slot)}.`, 'good');
      await refresh(meta.slot);
    } catch (e) {
      if (!e || !e.friendly) ui.toast('That file could not be imported.', 'bad');
      status.textContent = e && e.friendly && e.message ? e.message : 'That file could not be imported.';   // (stays after the toast fades)
    }
  });
  frame.body.append(grid, file);
  frame.foot.append(status, h('button.eoo-btn', { type: 'button', onclick: () => { importTarget = undefined; file.click(); } }, 'Import a save file…'));
  const handle = ui.screens.push({ id: 'slots', el: frame.el, veil: 'dark', onEscape: () => handle.close() });

  function card(slot, m, sealed = false) {
    const label = game.save.slotLabel(slot);
    const numbered = typeof slot === 'number';
    const actions = h('div.eoo-card-actions');
    const el = h('article.eoo-card.eoo-slot-card', { class: (m ? 'eoo-used' : 'eoo-free') + (game.slot === slot && game.mode === 'play' ? ' eoo-current' : ''), 'aria-label': label, dataset: { slot: String(slot) } });
    el.append(h('header.eoo-slot-head', h('span.eoo-slot-num', label), game.slot === slot && game.mode === 'play' ? h('span.eoo-slot-tag', 'This world') : null));
    if (m) {
      const god = GOD_BY_ID[m.godId], people = PEOPLE_BY_ID[m.peopleId], age = AGES[m.age] || AGES[0];
      el.style.setProperty('--aura', god ? god.palette.aura : 'var(--eoo-gold)');
      el.append(
        h('div.eoo-slot-who',
          h('span.eoo-sigil', { 'aria-hidden': 'true', html: safeIcon('god:' + m.godId, 36) }),
          h('div', h('div.eoo-card-name', god ? god.name : 'Unknown god'), h('div.eoo-card-sub', `Level ${m.level}`))),
        h('dl.eoo-slot-facts',
          h('dt', 'City'), h('dd', m.civName || 'Unnamed'),
          h('dt', 'People'), h('dd', people ? people.name : '—'),
          h('dt', 'Age'), h('dd', `${age.numeral} · ${age.name}`),
          h('dt', 'Year'), h('dd', String(m.year)),
          h('dt', 'Souls'), h('dd', m.pop.toLocaleString('en')),
          h('dt', 'Fate'), h('dd', { class: m.alive && !m.ending && !sealed ? 'eoo-alive' : 'eoo-ended' }, h('span', { 'aria-hidden': 'true' }, m.alive && !m.ending && !sealed ? '● ' : '○ '), ENDING_WORDS(m, sealed))),
        h('div.eoo-slot-date', 'Saved ' + formatDate(m.savedAt)));
    } else {
      el.append(h('div.eoo-slot-empty', h('span.eoo-slot-empty-mark', { 'aria-hidden': 'true' }, '◇'), numbered ? 'Empty' : slot === 'auto' ? 'No autosave yet' : 'No quick save yet'));
    }
    if (saving) {
      if (numbered) actions.append(h('button.eoo-btn.primary', { type: 'button', 'aria-label': `Save to ${label}`, onclick: () => saveHere(slot, m) }, m ? 'Overwrite' : 'Save here'));
    } else if (m) {
      actions.append(h('button.eoo-btn.primary', { type: 'button', 'aria-label': `Load ${label}`, onclick: () => menus.loadSlot(slot) }, 'Load'));
    }
    if (m) {
      actions.append(
        h('button.eoo-btn.small', { type: 'button', 'aria-label': `Export ${label} to a file`, onclick: async () => { if (await game.save.exportSlot(slot)) status.textContent = `${label} exported to your downloads.`; } }, 'Export'),
        h('button.eoo-btn.small.danger', { type: 'button', 'aria-label': `Delete ${label}`, onclick: () => del(slot, m) }, 'Delete'));
    } else if (numbered && !saving) {
      actions.append(h('button.eoo-btn.small', { type: 'button', 'aria-label': `Import a save file into ${label}`, onclick: () => { importTarget = slot; file.click(); } }, 'Import here'));
    }
    el.append(actions);
    return el;
  }

  async function saveHere(slot, existing) {
    if (existing && game.slot !== slot && !(await ui.confirm({ title: `Overwrite ${game.save.slotLabel(slot)}?`, text: `${(GOD_BY_ID[existing.godId] || {}).name || 'A god'} and ${existing.civName || 'an unnamed people'} (year ${existing.year}) will be replaced by the world you are watching now.`, yes: 'Overwrite', danger: true }))) return;
    try {
      await game.saveToSlot(slot);
      game.slot = slot;
      ui.toast(`Saved to ${game.save.slotLabel(slot)}.`, 'good');
      status.textContent = `Saved to ${game.save.slotLabel(slot)}.`;
      await refresh(slot);
    } catch (e) { if (!e || !e.friendly) ui.toast('The world could not be saved.', 'bad'); }
  }
  async function del(slot, m) {
    if (!(await ui.confirm({ title: `Delete ${game.save.slotLabel(slot)}?`, text: `${(GOD_BY_ID[m.godId] || {}).name || 'A god'} and ${m.civName || 'an unnamed people'} (year ${m.year}) will be erased. This cannot be undone.`, yes: 'Delete', danger: true }))) return;
    await game.save.remove(slot);
    if (game.slot === slot && game.mode !== 'play') game.slot = null;
    status.textContent = `${game.save.slotLabel(slot)} deleted.`;
    await refresh(slot);
  }

  async function refresh(focusSlot) {
    let metas = [];
    try { metas = await game.save.list(); } catch { metas = []; }
    let fallen = new Set();
    try { if (game.save.sealedWorlds) fallen = await game.save.sealedWorlds(); } catch { fallen = new Set(); }
    grid.textContent = '';
    const order = saving ? game.save.PLAYER_SLOTS : game.save.SLOTS;
    for (const slot of order) {
      const m = metas.find((x) => String(x.slot) === String(slot)) || null;
      grid.append(card(slot, m, !!(m && m.worldId && fallen.has(m.worldId))));
    }
    if (!metas.length && !saving) status.textContent = 'No worlds have been saved yet.';
    const target = (focusSlot !== undefined && grid.querySelector(`[data-slot="${focusSlot}"] button`)) || grid.querySelector('button.primary') || grid.querySelector('button');
    if (target && (frame.el.contains(document.activeElement) || document.activeElement === document.body)) target.focus({ preventScroll: true });
  }
  refresh();
  return handle;
}
