// TITLE SCREEN — floats over the living backdrop world. Owner: ui-core.
import { h } from '../services/dom.js';
import { rule, safeIcon } from './frame.js';
import { GOD_BY_ID } from '../../sim/data/gods.js';
import { AGES } from '../../sim/data/ages.js';
import { continueChoice } from '../../core/worldId.js';

// The game's mark: an open eye beneath a rising sun-crown. Original artwork, drawn here.
const EYE_MARK = `<svg class="eoo-title-mark" viewBox="0 0 120 64" width="120" height="64" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
  <g stroke-width="1.2" opacity=".85"><path d="M60 4v9M42 8l3 8M78 8l-3 8M26 16l6 7M94 16l-6 7"/></g>
  <path d="M8 40C24 22 42 16 60 16s36 6 52 24c-16 14-34 20-52 20S24 54 8 40Z" stroke-width="1.6"/>
  <circle cx="60" cy="38" r="12.5" stroke-width="1.6"/><circle cx="60" cy="38" r="5" fill="currentColor" stroke="none"/>
  <path d="M22 40c12-9 25-13 38-13s26 4 38 13" stroke-width=".9" opacity=".6"/>
</svg>`;

export function createTitleScreen(game, ui, menus) {
  const nav = h('nav.eoo-title-nav', { 'aria-label': 'Main menu' });
  const el = h('div.eoo-title', { 'aria-label': 'Eyes of Olympus: main menu' },
    h('div.eoo-title-brand',
      h('div', { html: EYE_MARK }),
      h('h1.eoo-title-name', { 'aria-label': 'Eyes of Olympus' }, h('span', 'Eyes'), h('span.eoo-title-of', 'of'), h('span', 'Olympus')),
      rule(),
      h('p.eoo-title-sub', 'A living world beneath a watching god'),
      h('p.eoo-title-sub', { style: 'color:#f0c96a;letter-spacing:.35em;margin-top:.4em' }, 'Campaign V')),
    nav,
    h('p.eoo-title-foot', 'An original work · Plays entirely offline · Every ending is yours to choose'));

  const button = (label, onclick, extra) => h('button.eoo-btn.eoo-title-btn', { type: 'button', onclick, class: extra && extra.primary ? 'primary' : '', 'data-autofocus': extra && extra.focus ? '' : null },
    h('span.eoo-btn-label', label), extra && extra.sub ? h('span.eoo-btn-desc', { html: extra.sub }) : null);

  let token = 0, drawn = null;
  /** The fallen-world list, if the store can tell it now (Continue passes over a sealed world's save). */
  const sealedNow = () => { try { return game.save && game.save.sealedNow ? game.save.sealedNow() : null; } catch { return null; } };
  async function refresh() {
    const mine = ++token;
    let metas = [];
    try { metas = await game.save.list(); } catch { metas = []; }
    if (mine !== token) return;
    draw(metas);
  }
  /** Lay out the menu for this slot list (Continue and Load only when there are saves). */
  function draw(metas) {
    // Continue: the newest save of a people still living, else the newest of all (core/worldId.js continueChoice)
    const latest = continueChoice(metas, sealedNow());
    const sig = latest ? [latest.slot, latest.savedAt, latest.godId, latest.civName, latest.age, latest.year].join('|') : '';
    if (sig === drawn) return;   // the same menu: leave it (and the focus) as it is
    drawn = sig;
    const hadFocus = nav.contains(document.activeElement);
    nav.textContent = '';
    if (latest) {
      const god = GOD_BY_ID[latest.godId];
      // two lines, each cut with an ellipsis only if a name is very long: who and whose people, then when
      const esc = (s) => String(s).replace(/[&<>]/g, '');
      const who = `${esc(god ? god.name : 'A god')} · ${esc(latest.civName || 'an unnamed people')}`;
      const when = `${esc((AGES[latest.age] || AGES[0]).name)} · Year ${esc(latest.year)}`;
      nav.append(button('Continue', () => menus.loadSlot(latest.slot), { primary: true, focus: true, sub: `<span class="eoo-btn-line"><span class="eoo-inline-icon">${safeIcon('god:' + latest.godId, 16)}</span> ${who}</span><span class="eoo-btn-line">${when}</span>` }));
    }
    nav.append(button('New God', () => menus.openNewGod(), { focus: !latest, primary: !latest }));
    if (latest) nav.append(button('Load', () => menus.openSlots('load')));
    nav.append(button('Main Game', () => { location.href = '../eyes-of-olympus/index.html'; }));
    nav.append(button('Settings', () => menus.openSettings()), button('How to Play', () => menus.openHowTo()), button('Credits', () => menus.openCredits()));
    if (hadFocus || document.activeElement === document.body || document.activeElement === el) { const f = nav.querySelector('[data-autofocus]') || nav.querySelector('button'); if (f) f.focus({ preventScroll: true }); }
  }
  // A first, synchronous pass, so the screen is never empty: from the slot list the store already holds (Game.init
  // reads it before the title first shows), so Continue and Load are there from the first paint when saves exist.
  draw((game.save && typeof game.save.peek === 'function' && game.save.peek()) || []);
  return { el, refresh };
}
