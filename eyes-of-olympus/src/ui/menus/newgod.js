// NEW GOD — three steps: choose a god, choose a people, found the world (seed + save slot). Owner: ui-core.
import { h, formatDate } from '../services/dom.js';
import { menuFrame, radioCards, safeIcon, rule } from './frame.js';
import { GODS, GOD_BY_ID, DOMAINS } from '../../sim/data/gods.js';
import { PEOPLES, PEOPLE_BY_ID } from '../../sim/data/peoples.js';
import { POWER_BY_ID } from '../../sim/data/powers.js';
import { FORM_BY_ID } from '../../sim/data/forms.js';
import { AGES } from '../../sim/data/ages.js';
import { parseSeed } from './seed.js';

const DOMAIN_BY_ID = Object.fromEntries(DOMAINS.map((d) => [d.id, d]));
const SITE = { highland: 'High stone terraces', coast: 'A sheltered shore', forest: 'The deep oak wood', plain: 'The broad river plain' };
const HOMELAND = {
  highland: 'They make their first hearth on high ground. Stone lies close to hand and the sky is near; good soil is a walk away.',
  coast: 'They make their first hearth beside the sea. Nets and rafts come early; so do storms, and whatever the tide brings.',
  forest: 'They make their first hearth under old trees. Timber and game are plentiful; open fields must be won from the wood.',
  plain: 'They make their first hearth on open farmland by the river. Easy to feed, easy to reach, and hard to defend.',
};
const BONUS = {
  knowledge: 'Learning', stone: 'Quarrying', births: 'Births', fish: 'Fishing', travel: 'Travel and trade', wood: 'Woodcutting',
  hunt: 'Hunting', health: 'Health', farm: 'Farming', metal: 'Mining', faith: 'Devotion', defense: 'Defence',
};

function domainChip(id, affinity) {
  const d = DOMAIN_BY_ID[id];
  if (!d) return null;
  return h('span.eoo-chip', { style: `--chip:${d.color}` }, h('span.eoo-chip-dot', { 'aria-hidden': 'true' }), d.name, affinity ? h('span.eoo-chip-num', ` ×${affinity}`) : null);
}

export function openNewGod(game, ui, menus) {
  const sel = { godId: game.settings.get('lastGod') || 'zeus', peopleId: game.settings.get('lastPeople') || 'pedioi', seedText: '', slot: null };
  if (!GOD_BY_ID[sel.godId]) sel.godId = 'zeus';
  if (!PEOPLE_BY_ID[sel.peopleId]) sel.peopleId = 'pedioi';
  let step = 0, metas = [], busy = false, slotChosen = false, repaintSlots = null;
  // what the numbered slots hold now (so step III can show what would be overwritten)
  game.save.list().then((list) => {
    metas = list.filter((m) => typeof m.slot === 'number');
    if (!slotChosen) sel.slot = null; // re-pick the first free slot now that we know which are taken
    if (step === 2 && repaintSlots) repaintSlots();
  }).catch(() => {});
  const TITLES = [['Who are you?', 'Choose your godhead'], ['Whom will you watch over?', 'Choose a people'], ['Where does it begin?', 'Found the world']];
  const frame = menuFrame({ title: '', kicker: '', wide: true, steps: ['The god', 'The people', 'The world'], onBack: () => back() });
  const next = h('button.eoo-btn.primary', { type: 'button', onclick: () => forward() }, 'Continue');
  const hint = h('span.eoo-foot-hint');
  frame.foot.append(hint, next);
  const handle = ui.screens.push({ id: 'newgod', el: frame.el, veil: 'dark', onEscape: () => back() });

  function back() { if (busy) return; if (step === 0) handle.close(); else show(step - 1); }
  function forward() { if (busy) return; if (step < 2) show(step + 1); else begin(); }
  function show(i) {
    step = i;
    repaintSlots = null;
    frame.setStep(i);
    frame.setTitle(TITLES[i][1], TITLES[i][0]);
    frame.body.textContent = '';
    frame.body.scrollTop = 0;
    [stepGod, stepPeople, stepWorld][i]();
  }

  // ── I · the god ────────────────────────────────────────────────────────────────────────────────
  function stepGod() {
    const grid = h('div.eoo-god-grid', { 'aria-label': 'The twelve gods' });
    const detail = h('article.eoo-god-detail', { 'aria-live': 'polite' });
    const items = GODS.map((g) => ({
      value: g.id,
      el: h('button.eoo-card.eoo-god-card', { type: 'button', style: `--aura:${g.palette.aura}`, 'aria-label': `${g.name}, ${g.epithet}` },
        h('span.eoo-sigil', { 'aria-hidden': 'true', html: safeIcon('god:' + g.id, 40) }),
        h('span.eoo-card-name', g.name),
        h('span.eoo-card-sub', g.epithet.split(',')[0]),
        h('span.eoo-chips', g.domains.map((d) => domainChip(d)))),
    }));
    for (const it of items) grid.append(it.el);
    function paint(id) {
      const g = GOD_BY_ID[id];
      if (!g) return;
      const sig = POWER_BY_ID[g.signature], form = FORM_BY_ID[g.sacredForm];
      const opening = g.hotbar.filter((p) => p !== g.signature).slice(0, 5).map((p) => (POWER_BY_ID[p] ? POWER_BY_ID[p].name : null)).filter(Boolean);
      detail.style.setProperty('--aura', g.palette.aura);
      detail.textContent = '';
      detail.append(
        h('header.eoo-god-head',
          h('span.eoo-sigil.eoo-big', { 'aria-hidden': 'true', html: safeIcon('god:' + g.id, 64) }),
          h('div', h('h2.eoo-god-name', g.name), h('p.eoo-god-epithet', g.epithet))),
        h('div.eoo-chips', Object.keys(g.affinity).map((d) => domainChip(d, g.affinity[d]))),
        h('p.eoo-god-blurb', g.blurb),
        h('dl.eoo-facts',
          h('dt', h('span.eoo-fact-icon', { 'aria-hidden': 'true', html: safeIcon('power:' + g.signature, 20) }), 'Signature power'),
          h('dd', h('strong', sig ? sig.name : '—'), sig ? h('span', sig.desc.replace(/\s*\(opts[^)]*\)/, '')) : null),
          h('dt', h('span.eoo-fact-icon', { 'aria-hidden': 'true', html: safeIcon('form:' + g.sacredForm, 20) }), 'Sacred animal'),
          h('dd', h('strong', form ? form.name : '—'), form ? h('span', `Descend and walk among them. ${form.action.name}: ${form.action.desc}`) : null),
          h('dt', h('span.eoo-fact-icon', { 'aria-hidden': 'true', html: safeIcon('ui:powers', 20) }), 'Also known from the first day'),
          h('dd', h('span', opening.join(' · ') + ' — and every other power comes with experience.'))));
    }
    radioCards(grid, items, sel.godId, (v) => { sel.godId = v; paint(v); });
    paint(sel.godId);
    frame.body.append(h('div.eoo-god-layout', grid, detail));
    hint.textContent = 'Experience in a god’s own domains comes faster. Every power but the other gods’ signatures is yours to learn.';
    next.textContent = 'Choose a people';
    const cur = items.find((it) => it.value === sel.godId);
    if (cur) cur.el.focus({ preventScroll: true });
  }

  // ── II · the people ────────────────────────────────────────────────────────────────────────────
  function stepPeople() {
    const row = h('div.eoo-people-grid', { 'aria-label': 'The four peoples' });
    const items = PEOPLES.map((p) => {
      const bonuses = Object.keys(p.bonus).map((k) => {
        const v = p.bonus[k], up = v >= 1, pc = Math.round(Math.abs(v - 1) * 100);
        return h('li', { class: up ? 'eoo-up' : 'eoo-down' }, h('span.eoo-bonus-mark', { 'aria-hidden': 'true' }, up ? '▲' : '▼'), h('span.eoo-bonus-num', `${up ? '+' : '−'}${pc}%`), ' ', BONUS[k] || k);
      });
      return {
        value: p.id,
        el: h('button.eoo-card.eoo-people-card', { type: 'button', style: `--trim:${p.trim}`, 'aria-label': `${p.name}, ${p.title}` },
          h('span.eoo-swatches', { 'aria-hidden': 'true' }, p.cloth.map((c) => h('i', { style: `background:${c}` }))),
          h('span.eoo-card-name', p.name),
          h('span.eoo-card-sub', p.title),
          h('span.eoo-people-site', SITE[p.site] || p.site),
          h('span.eoo-people-blurb', p.blurb),
          h('span.eoo-people-traits', h('span.eoo-people-label', 'Their nature'), h('ul.eoo-bonuses', { 'aria-label': 'Strengths and weaknesses' }, bonuses)),
          h('span.eoo-people-home', h('span.eoo-people-label', 'Their homeland'), HOMELAND[p.site] || ''),
          h('span.eoo-people-cities', 'Their cities bear names like ' + p.cityNames.slice(0, 3).join(', ') + '.')),
      };
    });
    for (const it of items) row.append(it.el);
    radioCards(row, items, sel.peopleId, (v) => { sel.peopleId = v; });
    frame.body.append(row);
    hint.textContent = 'They begin with stone shelters and a single fire. What they become is between you and them.';
    next.textContent = 'Found the world';
    const cur = items.find((it) => it.value === sel.peopleId);
    if (cur) cur.el.focus({ preventScroll: true });
  }

  // ── III · the world ────────────────────────────────────────────────────────────────────────────
  function stepWorld() {
    const g = GOD_BY_ID[sel.godId], p = PEOPLE_BY_ID[sel.peopleId];
    const seed = h('input.eoo-input', { id: 'eoo-seed', type: 'text', maxlength: 40, autocomplete: 'off', spellcheck: 'false', placeholder: 'Random if empty', value: sel.seedText, 'aria-describedby': 'eoo-seed-desc',
      oninput: (e) => { sel.seedText = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); forward(); } } });
    const slots = h('div.eoo-slot-pick', { 'aria-label': 'Save slot' });
    const note = h('p.eoo-slot-note', { role: 'status' });
    function paintNote() {
      const m = metas.find((x) => x.slot === sel.slot);
      note.textContent = m ? `Slot ${sel.slot} holds ${(GOD_BY_ID[m.godId] || {}).name || 'a god'} and ${m.civName || 'an unnamed people'} (year ${m.year}). Founding here will overwrite them.` : `Slot ${sel.slot} is empty. Your world will be kept here.`;
      note.classList.toggle('eoo-warn', !!m);
    }
    function paintSlots() {
      slots.textContent = '';
      if (sel.slot === null) sel.slot = game.save.PLAYER_SLOTS.find((s) => !metas.some((m) => m.slot === s)) || 1;
      const items = game.save.PLAYER_SLOTS.map((s) => {
        const m = metas.find((x) => x.slot === s);
        return {
          value: s,
          el: h('button.eoo-card.eoo-slot-mini', { type: 'button', class: m ? 'eoo-used' : 'eoo-free', 'aria-label': m ? `Slot ${s}: ${(GOD_BY_ID[m.godId] || {}).name || 'a god'}, ${m.civName || 'unnamed'}, year ${m.year}. Will be overwritten.` : `Slot ${s}: empty` },
            h('span.eoo-slot-num', 'Slot ' + s),
            m ? h('span.eoo-slot-mini-body', h('span.eoo-sigil.eoo-small', { 'aria-hidden': 'true', html: safeIcon('god:' + m.godId, 22) }),
              h('span', h('strong', `${(GOD_BY_ID[m.godId] || {}).name || 'A god'} · Lv ${m.level}`), h('br'), `${m.civName || 'Unnamed'} · ${(AGES[m.age] || AGES[0]).name}`, h('br'), h('span.eoo-dim', formatDate(m.savedAt))))
              : h('span.eoo-slot-mini-body.eoo-dim', 'Empty'),
            m ? h('span.eoo-slot-flag', '▲ Will be overwritten') : null),
        };
      });
      for (const it of items) slots.append(it.el);
      radioCards(slots, items, sel.slot, (v) => { sel.slot = v; slotChosen = true; paintNote(); });
      paintNote();
    }
    repaintSlots = paintSlots;
    frame.body.append(h('div.eoo-world-layout',
      h('section.eoo-world-summary',
        h('div.eoo-summary-pair',
          h('span.eoo-sigil.eoo-big', { 'aria-hidden': 'true', style: `--aura:${g.palette.aura}`, html: safeIcon('god:' + g.id, 56) }),
          h('div', h('div.eoo-kicker', 'You are'), h('h2.eoo-god-name', g.name), h('p.eoo-god-epithet', g.epithet))),
        rule(),
        h('div.eoo-summary-pair',
          h('span.eoo-swatches.eoo-tall', { 'aria-hidden': 'true' }, p.cloth.map((c) => h('i', { style: `background:${c}` }))),
          h('div', h('div.eoo-kicker', 'Watching over'), h('h2.eoo-god-name', p.name), h('p.eoo-god-epithet', p.title))),
        h('div.eoo-seed-field',
          h('label.eoo-field-label', { for: 'eoo-seed' }, 'World seed ', h('span.eoo-dim', '(optional)')),
          h('div.eoo-seed-row', seed, h('button.eoo-btn', { type: 'button', 'aria-label': 'Roll a random seed', onclick: () => { sel.seedText = String(((Math.random() * 0xffffffff) >>> 0) || 1); seed.value = sel.seedText; } }, 'Cast lots')),
          h('p.eoo-field-desc', { id: 'eoo-seed-desc' }, 'The same seed always raises the same land: any word or number will do.'))),
      h('section.eoo-world-slots', h('h3.eoo-section-title', 'Keep this world in'), slots, note)));
    paintSlots();
    hint.textContent = '';
    next.textContent = 'Begin';
    next.focus({ preventScroll: true });
  }
  async function begin() {
    if (busy) return;
    const used = metas.find((m) => m.slot === sel.slot);
    if (used && !(await ui.confirm({ title: `Overwrite slot ${sel.slot}?`, text: `${(GOD_BY_ID[used.godId] || {}).name || 'A god'} and ${used.civName || 'an unnamed people'} (year ${used.year}) will be lost for good.`, yes: 'Overwrite', danger: true }))) return;
    busy = true; next.disabled = true; next.textContent = 'The world is rising…';
    game.settings.set('lastGod', sel.godId); game.settings.set('lastPeople', sel.peopleId);
    // let the button repaint before the (synchronous) world generation
    await new Promise((r) => setTimeout(r, 30));
    await menus.startRun({ godId: sel.godId, peopleId: sel.peopleId, seed: parseSeed(sel.seedText) || undefined, slot: sel.slot });
    busy = false;
  }

  show(0);
  return handle;
}
