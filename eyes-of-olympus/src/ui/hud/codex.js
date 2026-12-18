// POWER CODEX panel: every power grouped by domain, searchable; click to arm, drag onto the hotbar or assign to a
// slot; and the bestiary of creatures that may be summoned. Owner: hud.
import { POWERS, POWER_BY_ID } from '../../sim/data/powers.js';
import { DOMAINS, GOD_BY_ID } from '../../sim/data/gods.js';
import { CREATURES } from '../../sim/data/creatures.js';
import { icon } from '../icons.js';
import { el, esc, num, fmt, roman, setClass, keyOf, throttle } from './util.js';
import { DOMAIN_BY_ID, powerStatus, powerTooltip, usageTag, TRACK_NAME, STANCE_NAME, DANGER_LINE } from './text.js';

const SLOT_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const LOCO = { walk: 'Walks', fly: 'Flies', swim: 'Swims' };

export function registerCodex(ctx) {
  const { game } = ctx;
  const S = () => game.state;
  let view = null; // {wrap, list, search, assignBar, sig}
  let filter = 'all', query = '', assigning = null;

  const isSummon = (p) => p.id.startsWith('summon_');
  function visiblePowers() {
    const g = S().god;
    return POWERS.filter((p) => !(p.signature && p.god !== g.id)); // other gods' signatures have a section of their own
  }
  /** The card shows only the rank ("Rank II") so the line stays short; the hover title spells out the progress
   *  ("14 / 25 uses to rank III", or "Fully mastered"): mastery grows with use alone. */
  function masteryNote(st) { return `Rank ${roman(st.rank)}`; }
  function masteryTitle(st) {
    return Number.isFinite(st.nextRankAt) ? `${fmt(Math.min(st.uses, st.nextRankAt))} / ${fmt(st.nextRankAt)} uses to rank ${roman(st.rank + 1)}` : 'Fully mastered';
  }
  function matches(p, st) {
    if (filter === 'known' && !st.known) return false;
    if (filter === 'locked' && st.known) return false;
    if (!query) return true;
    const d = DOMAIN_BY_ID[p.domain];
    return (p.name + ' ' + p.desc + ' ' + (d ? d.name : '') + ' ' + (TRACK_NAME[p.align] || '')).toLowerCase().includes(query);
  }

  function cardHtml(p, st, slot) {
    const lockNote = st.known ? `${masteryNote(st)} · ${usageTag(p)}` : st.reason;
    return `<div class="eoh-pcard ${st.known ? 'known' : 'locked'}${p.ultimate ? ' ultimate' : ''}" data-power="${p.id}" role="button" tabindex="0" aria-label="${esc(p.name)}${st.known ? '' : ', locked: ' + esc(st.reason)}">
      <span class="eoh-pcard-ico">${icon('power:' + p.id, 30)}${st.known ? '' : `<span class="eoh-lock">${icon('ui:lock', 12)}</span>`}${slot >= 0 ? `<span class="eoh-pcard-slot" title="On the bar, slot ${SLOT_KEYS[slot]}">${SLOT_KEYS[slot]}</span>` : ''}</span>
      <span class="eoh-pcard-main"><b>${esc(p.name)}${p.signature ? ` <i class="eoh-tag">Signature</i>` : p.worldEnder ? ' <i class="eoh-tag danger">World-ender</i>' : p.ultimate ? ' <i class="eoh-tag">Ultimate</i>' : ''}</b>
        <span class="eoh-pcard-meta">${st.known ? '' : icon('ui:lock', 11) + ' '}<span class="eoh-pcard-meta-t"${st.known ? ` title="${esc(masteryTitle(st))}"` : ''}>${esc(lockNote)}</span></span>
        <span class="eoh-pcard-desc">${esc(p.desc.replace(/\s*\(opts\.[^)]*\)/, ''))}</span>${p.danger === 'city' && !p.worldEnder ? `<span class="eoh-pcard-danger">${icon('ui:warning', 11)} ${esc(DANGER_LINE)}</span>` : ''}</span>
      ${st.known ? `<button type="button" class="eoh-btn eoh-pcard-assign" data-assign="${p.id}" aria-label="Assign ${esc(p.name)} to a slot" title="Assign to a slot">${icon('ui:plus', 12)}</button>` : ''}
    </div>`;
  }

  function creatureHtml(c, p, st, slot) {
    const stat = (k, v) => `<span class="eoh-stat"><i>${k}</i><b>${v}</b></span>`;
    return `<div class="eoh-pcard eoh-ccard ${st.known ? 'known' : 'locked'}" data-power="${p.id}" role="button" tabindex="0" aria-label="${esc(p.name)}${st.known ? '' : ', locked: ' + esc(st.reason)}">
      <span class="eoh-pcard-ico">${icon('creature:' + c.id, 34)}${st.known ? '' : `<span class="eoh-lock">${icon('ui:lock', 12)}</span>`}${slot >= 0 ? `<span class="eoh-pcard-slot">${SLOT_KEYS[slot]}</span>` : ''}</span>
      <span class="eoh-pcard-main"><b>${esc(c.name)}${c.pack ? ` <i class="eoh-tag">Pack of ${c.pack}</i>` : ''}</b>
        <span class="eoh-pcard-meta">${st.known ? '' : icon('ui:lock', 11) + ' '}<span class="eoh-pcard-meta-t"${st.known ? ` title="${esc(masteryTitle(st))}"` : ''}>${st.known ? `${esc(masteryNote(st))} · summon at will` : esc(st.reason)}</span></span>
        <span class="eoh-pcard-desc">${esc(c.desc)}</span>
        <span class="eoh-stats">${stat('Health', c.hp)}${stat('Might', c.dmg)}${stat('Speed', c.speed)}${stat('Reach', c.range + ' m')}${stat('Height', c.height + ' m')}${stat(LOCO[c.loco] || 'Moves', '')}${stat('By nature', STANCE_NAME[c.temper] ? STANCE_NAME[c.temper].toLowerCase() : c.temper)}</span></span>
      ${st.known ? `<button type="button" class="eoh-btn eoh-pcard-assign" data-assign="${p.id}" aria-label="Assign ${esc(p.name)} to a slot" title="Assign to a slot">${icon('ui:plus', 12)}</button>` : ''}
    </div>`;
  }

  function listHtml() {
    const g = S().god, hb = g.hotbar || [];
    const powers = visiblePowers();
    let html = '', shown = 0;
    for (const d of DOMAINS) {
      const all = powers.filter((p) => p.domain === d.id && !isSummon(p));
      if (!all.length) continue;
      let known = 0, cards = '';
      for (const p of all) {
        const st = powerStatus(game, p.id);
        if (st.known) known++;
        if (!matches(p, st)) continue;
        cards += cardHtml(p, st, hb.indexOf(p.id)); shown++;
      }
      if (!cards) continue;
      html += `<section class="eoh-codex-domain" style="--dc:${d.color}"><h4>${icon('domain:' + d.id, 18)}<span>${esc(d.name)}</span><em>${known} / ${all.length} known</em></h4><div class="eoh-pcards">${cards}</div></section>`;
    }
    // the bestiary
    let cards = '', known = 0, total = 0;
    for (const c of CREATURES) {
      const p = POWER_BY_ID['summon_' + c.id];
      if (!p) continue;
      total++;
      const st = powerStatus(game, p.id);
      if (st.known) known++;
      if (!matches({ ...p, name: p.name + ' ' + c.name, desc: p.desc + ' ' + c.desc }, st)) continue;
      cards += creatureHtml(c, p, st, hb.indexOf(p.id)); shown++;
    }
    if (cards) { const d = DOMAIN_BY_ID.beasts; html += `<section class="eoh-codex-domain eoh-bestiary" style="--dc:${d.color}"><h4>${icon('creature:gryphon', 18)}<span>Creatures of Myth</span><em>${known} / ${total} known</em></h4><div class="eoh-pcards">${cards}</div></section>`; }
    // the signatures of the other eleven: each god keeps one power no other may wield
    if (filter !== 'known') {
      let sigs = '', n = 0;
      for (const p of POWERS) {
        if (!p.signature || p.god === g.id) continue;
        n++;
        const owner = GOD_BY_ID[p.god];
        const st = powerStatus(game, p.id);
        if (st.known) continue; // (a debug unlock: it is then listed with its domain above)
        if (query && !(p.name + ' ' + p.desc + ' ' + (owner ? owner.name : '')).toLowerCase().includes(query)) continue;
        sigs += `<div class="eoh-pcard locked foreign" data-power="${p.id}" role="button" tabindex="0" aria-label="${esc(p.name)}, the signature of ${esc(owner ? owner.name : 'another god')}">
          <span class="eoh-pcard-ico">${icon('power:' + p.id, 30)}<span class="eoh-lock">${icon('ui:lock', 12)}</span></span>
          <span class="eoh-pcard-main"><b>${esc(p.name)} <i class="eoh-tag">${esc(owner ? owner.name : 'Signature')}</i></b>
            <span class="eoh-pcard-meta">${icon('ui:lock', 11)} <span class="eoh-pcard-meta-t">${esc(st.reason)}</span></span>
            <span class="eoh-pcard-desc">${esc(p.desc.replace(/\s*\(opts\.[^)]*\)/, ''))}</span></span></div>`;
        shown++;
      }
      if (sigs) html += `<section class="eoh-codex-domain eoh-foreign" style="--dc:#a9a595"><h4>${icon('ui:god', 18)}<span>Signatures of the other gods</span><em>${n} not yours</em></h4><div class="eoh-pcards">${sigs}</div></section>`;
    }
    if (!shown) html = '<p class="eoh-empty">Nothing in the codex answers to that.</p>';
    return html;
  }

  function signature() {
    const g = S().god;
    let ranks = 0;
    for (const k in g.powers) ranks += num(g.powers[k] && g.powers[k].rank, 1) * 1000 + num(g.powers[k] && g.powers[k].uses);
    return `${g.id}|${g.level}|${Object.keys(g.unlocked || {}).filter((k) => g.unlocked[k]).length}|${ranks}|${(g.hotbar || []).join(',')}|${filter}|${query}`;
  }

  function renderAssign() {
    if (!view) return;
    const b = view.assignBar;
    if (!assigning) { b.hidden = true; return; }
    const p = POWER_BY_ID[assigning], hb = S().god.hotbar || [];
    b.hidden = false;
    b.innerHTML = `<span class="eoh-assign-label">Slot for <b>${esc(p.name)}</b>:</span>` + SLOT_KEYS.map((k, i) => {
      const cur = hb[i] && POWER_BY_ID[hb[i]];
      return `<button type="button" class="eoh-btn eoh-assign-slot${hb[i] === assigning ? ' on' : ''}" data-slot="${i}" aria-label="Slot ${k}${cur ? ', now ' + esc(cur.name) : ', empty'}" title="${cur ? esc(cur.name) : 'Empty'}"><i>${k}</i>${cur ? icon('power:' + cur.id, 18) : ''}</button>`;
    }).join('') + `<button type="button" class="eoh-btn eoh-assign-cancel" data-slot="-1" aria-label="Cancel">${icon('ui:close', 12)}</button>`;
  }

  function refresh(force) {
    if (!view) return;
    const sig = signature();
    if (force || sig !== view.sig) {
      view.sig = sig;
      // the panel body is the scroller: keep its place while the cards are rebuilt
      const scroller = view.wrap.parentNode;
      const top = scroller ? scroller.scrollTop : 0;
      view.list.innerHTML = listHtml();
      if (scroller) scroller.scrollTop = top;
      for (const node of view.list.querySelectorAll('[data-power]')) ctx.tip(node, () => powerTooltip(game, node.dataset.power, { hint: 'Click to arm · drag onto the bar' }));
      renderAssign();
    }
    const sel = ctx.selectedPower ? ctx.selectedPower() : null;
    if (sel !== view.sel) {
      view.sel = sel;
      for (const node of view.list.querySelectorAll('[data-power]')) setClass(node, 'armed', node.dataset.power === sel);
    }
  }

  function render(body) {
    body.textContent = '';
    const search = el('input.eoh-input', { type: 'search', placeholder: 'Search powers…', 'aria-label': 'Search powers', value: query, spellcheck: 'false' });
    search.addEventListener('input', () => { query = search.value.trim().toLowerCase(); refresh(); });
    // typing in the search field must not reach the game's key bindings
    search.addEventListener('keydown', (e) => { if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation(); });
    const filters = el('div.eoh-seg', { role: 'radiogroup', 'aria-label': 'Show' });
    for (const [id, label] of [['all', 'All'], ['known', 'Known'], ['locked', 'Yet to come']]) {
      const b = el('button.eoh-btn.eoh-seg-btn' + (filter === id ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': filter === id ? 'true' : 'false', onclick: () => {
        filter = id;
        for (const c of filters.children) { const on = c === b; c.classList.toggle('on', on); c.setAttribute('aria-checked', on ? 'true' : 'false'); }
        refresh();
      } }, label);
      filters.appendChild(b);
    }
    const assignBar = el('div.eoh-assign', { hidden: true, role: 'group', 'aria-label': 'Choose a slot' });
    assignBar.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-slot]');
      if (!b) return;
      const i = Number(b.dataset.slot);
      if (i >= 0 && assigning && ctx.assignSlot) ctx.assignSlot(i, assigning);
      assigning = null; refresh(true);
    });
    const list = el('div.eoh-codex-list');
    list.addEventListener('click', (e) => {
      if (ctx.isDraggingPower && ctx.isDraggingPower()) return;
      const a = e.target.closest && e.target.closest('[data-assign]');
      if (a) { assigning = assigning === a.dataset.assign ? null : a.dataset.assign; renderAssign(); return; }
      const card = e.target.closest && e.target.closest('[data-power]');
      if (card && ctx.armPower) { ctx.armPower(card.dataset.power, false); refresh(); }
    });
    list.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const card = e.target.closest && e.target.closest('[data-power]');
      if (card && e.target === card && ctx.armPower) { e.preventDefault(); ctx.armPower(card.dataset.power, false); refresh(); }
    });
    list.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (e.target.closest && e.target.closest('[data-assign]'))) return;
      const card = e.target.closest && e.target.closest('.eoh-pcard.known');
      if (card && ctx.beginPowerDrag) ctx.beginPowerDrag(e, card.dataset.power);
    });
    const hint = el('p.eoh-codex-hint', { html: `Click a power to take it in hand, or drag it onto the bar. Keys <kbd>1</kbd>–<kbd>0</kbd> arm the bar; <kbd>${esc(keyOf(game, 'codex', 'Tab'))}</kbd> opens this codex; <kbd>${esc(keyOf(game, 'buildPalette', 'B'))}</kbd> the Divine Plans, to build for the city. No power ever needs to rest.` });
    const wrap = el('div.eoh-panel.eoh-codex', el('div.eoh-codex-tools', search, filters), assignBar, hint, list);
    body.appendChild(wrap);
    try { wrap.style.setProperty('--pad', getComputedStyle(body).paddingTop || '0px'); } catch { /* the search row simply sits a little lower */ }
    view = { wrap, list, search, assignBar, sig: '', sel: undefined };
    refresh(true);
  }

  ctx.panels.register('codex', { title: 'Codex of Powers', icon: 'ui:codex', side: 'right', wide: true, render, update: throttle(() => refresh(false), 300), onClose: () => { view = null; assigning = null; } });
  ctx.on('ui:hotbarChanged', () => refresh(false));
  ctx.on('ui:powerSelected', () => refresh(false));
}

