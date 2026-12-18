// ENDING SCREEN — every ending is shown as what it is for a god: a completed work. The seal, the title, the
// chronicler's long epilogue (assembled by the sim from the god's path, the rival's and the hero's fate, the deeds),
// the statistics of the run, the god's history of peoples, and three ways onward:
//   shepherd a new people (pick one of the four peoples → game.nextCivilization({peopleId})),
//   keep watching this world, or return to the title (saved first, through ui.menus.exitToTitle, as the pause menu does).
// A line under the epilogue says where the end was written (ui.menus.fate): a fallen people stays fallen.
import { el, paragraphs } from './dom.js';
import { medallion, divider, emblem } from './ornaments.js';
import { PEOPLES } from '../../sim/data/peoples.js';
import { AGES } from '../../sim/data/ages.js';

const BONUS_WORDS = { knowledge: 'learning', stone: 'stonework', births: 'births', fish: 'fishing', travel: 'travel', wood: 'woodcraft', hunt: 'hunting', health: 'hardiness', farm: 'farming' };
function bonusText(bonus) {
  const up = [], down = [];
  for (const k in bonus) (bonus[k] >= 1 ? up : down).push(BONUS_WORDS[k] || k);
  return (up.length ? 'Gifted in ' + up.join(', ') : '') + (down.length ? (up.length ? ' · ' : '') + 'slow in ' + down.join(', ') : '');
}

export function createEndingScreen(S) {
  let open = null; // {handle, release, card, view}

  function close() {
    if (!open) return;
    const o = open; open = null;
    try { o.handle.close(); } catch (e) { /* already gone */ }
    o.release();
    S.onDialogClosed();
  }

  function chronicleList(list) {
    if (!list || !list.length) return null;
    return [el('h2.eos-section', 'Your chronicle of peoples'),
      el('ol.eos-past', list.map((r, i) => el('li' + (i === list.length - 1 ? '.tone-gold' : '.tone-quiet'),
        el('div.eos-past-name', (r.name || 'A people') + (r.people && r.people !== r.name ? ' of the ' + r.people : '')),
        el('div.eos-past-ending', r.endingTitle || r.ending || ''),
        el('div.eos-past-fate', [r.fate, AGES[r.age] ? 'reached the ' + AGES[r.age].name : null, r.years ? r.years + (r.years === 1 ? ' year' : ' years') : null].filter(Boolean).join(' · ')))))];
  }

  function mainView(o) {
    const v = o.view, game = S.game;
    const watchLabel = v.survives ? 'Keep watching over them' : 'Walk the silent world';
    const badge = v.id === 'lost_people' ? 'A god\'s victory · the people are gone' : 'A god\'s victory';   // every ending is a victory
    const body = el('div.eos-card-body',
      el('div.eos-prose', v.epilogue.map((p) => el('p', p))),
      el('h2.eos-section', 'The count of ' + (v.civName || 'this people')),
      el('div.eos-stats', v.stats.map((s) => el('div.eos-stat', el('span.eos-stat-label', s.label), el('span.eos-stat-value', s.value)))),
      chronicleList(v.chronicle));
    const next = el('button.eoo-btn.primary', { type: 'button', 'data-autofocus': true, onclick: () => pickerView(o) },
      el('span.eoo-btn-label', 'Shepherd a new people'), el('span.eoo-btn-desc', 'You keep every level and power'));
    const watch = v.canWatch ? el('button.eoo-btn', { type: 'button', onclick: () => close() },
      el('span.eoo-btn-label', watchLabel), el('span.eoo-btn-desc', 'This world goes on turning')) : null;
    const quit = el('button.eoo-btn.ghost', { type: 'button', onclick: () => leave() },
      el('span.eoo-btn-label', 'Return to the title'));
    // where the end is written: a fallen people cannot be called back by loading, and the god's growth is kept
    const where = writtenInto();
    const sealed = endingNote(v);   // the fate keeper's own sentence (a fallen people: every save of the world is sealed)
    const note = sealed ? el('p.eos-ending-note', sealed) : where ? el('p.eos-ending-note', (v.survives ? 'This ending is written into ' : 'Their fall is written into ') + where + (/autosave/.test(where) ? ', and over any quick save of this world' : ', and over any autosave or quick save of this world')
      + (v.survives ? '. ' : ', so Continue and quick load cannot call them back. ') + 'Your levels and powers go on with you.') : null;
    o.card.textContent = '';
    o.card.append(...[   // (native append writes a null as the text "null": the note is left out when there is none)
      el('div.eoo-meander', { 'aria-hidden': 'true' }),
      el('div.eos-victory', el('span', { html: emblem('laurel', 16) }), badge),
      el('div.eos-medallion', { html: medallion(v.icon, 96) }),
      el('h1.eos-card-title', { id: 'eos-ending-title' }, v.title),
      el('div.eos-card-sub', v.subtitle),
      el('div.eos-ending-kicker', v.kicker),
      el('div', { html: divider(280) }),
      body,
      note,
      el('div.eos-card-actions', next, watch, quit)].filter(Boolean));
    try { next.focus({ preventScroll: true }); } catch (e) { /* not attached yet */ }
  }

  function endingNote(v) {
    try { const f = S.ui && S.ui.menus && S.ui.menus.fate; return f && typeof f.endingNote === 'function' ? String(f.endingNote(v) || '') : ''; } catch (e) { return ''; }
  }

  function writtenInto() {
    let list = [];
    try { const f = S.ui && S.ui.menus && S.ui.menus.fate; list = f && f.slotsFor ? f.slotsFor() : []; } catch (e) { list = []; }
    return list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] : list[0] || '';
  }

  /** Return to the title the way the pause menu does: the world is saved first (or the player is asked). */
  let leaving = false;
  async function leave() {
    if (leaving) return;
    const game = S.game, menus = S.ui && S.ui.menus;
    leaving = true;
    try {
      if (menus && typeof menus.exitToTitle === 'function') { await menus.exitToTitle(); return; }   // (the card closes with the screens)
      close();
      game.exitToMenu();
    } catch (e) { console.error('[story] could not return to the title', e); }
    finally { leaving = false; }
  }

  function pickerView(o) {
    const game = S.game, last = game.state && game.state.civ ? game.state.civ.peopleId : null;
    const cards = PEOPLES.map((p, i) => el('button.eos-people', { type: 'button', style: '--trim:' + p.trim, 'data-people': p.id, 'data-autofocus': i === 0,
      onclick: () => { close(); try { game.nextCivilization({ peopleId: p.id }); } catch (e) { console.error('[story] nextCivilization failed', e); } } },
      el('span.eos-people-emblem', { html: emblem(p.site, 44) }),
      el('span.eos-people-name', p.name),
      el('span.eos-people-title', p.title),
      el('span.eos-people-blurb', p.blurb),
      el('span.eos-people-note', bonusText(p.bonus) + (p.id === last ? ' · the people you just watched' : ''))));
    o.card.textContent = '';
    o.card.append(
      el('div.eoo-meander', { 'aria-hidden': 'true' }),
      el('div.eos-card-kicker', el('span', 'A new world'), el('span', 'The same god')),
      el('h1.eos-card-title', { id: 'eos-ending-title' }, 'Whom will you watch?'),
      el('div.eos-card-sub', 'Somewhere a small fire has just been lit by people who do not yet know your name.'),
      el('div', { html: divider(280) }),
      el('div.eos-card-body', el('div.eos-peoples', cards)),
      el('div.eos-card-actions', el('button.eoo-btn.ghost', { type: 'button', onclick: () => mainView(o) }, 'Back')));
    const first = o.card.querySelector('.eos-people');
    try { if (first) first.focus({ preventScroll: true }); } catch (e) { /* not attached yet */ }
  }

  function show(view) {
    if (!view) return false;
    if (open) close();
    const card = el('div.eos-card.eos-ending.eoo-frame.tone-' + (view.tone || 'gold'), { role: 'document' });
    const screen = el('div', { 'aria-labelledby': 'eos-ending-title' }, card);
    const release = S.holdTime(true);
    const entry = { handle: null, release, card, view };
    open = entry;
    mainView(entry);
    // (the dim veil: the world stays in sight behind the card, and no full-screen blur is paid for on slow machines)
    entry.handle = S.pushScreen({ id: 'story-ending', el: screen, veil: 'dim', onEscape: view.canWatch ? () => { if (open === entry) close(); } : null,
      onClose: () => { if (open === entry) { open = null; entry.release(); S.onDialogClosed(); } } });
    return true;
  }

  return { show, close, isOpen: () => !!open };
}
