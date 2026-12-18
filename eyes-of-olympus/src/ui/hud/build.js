// DIVINE PLANS and THE COUNCIL — the city-builder half of the god's hand. Owner: hud (feature: build & manage).
//
// 'build' panel (key B, top-bar button): every building of the current age and earlier, grouped by category, with
//   cost, size and what it does; later ages' buildings shown locked with the age that brings them. A click takes the
//   building in hand (controller.beginPlacement); the ghost (render/placement.js) shows where it can stand. The mode
//   switch chooses ORDAIN (the city builds it first, with its own hands and stores) or RAISE BY DIVINE WILL (complete
//   at once, free; Shift held does the same); the road tool lays a road between two clicks.
// 'council' panel (key K, top-bar button): what the council wants now, the god's emphases on its seven concerns
//   (sliders the council's planning really uses; 100% everywhere is the council's own judgement), the works the god
//   has ordained and what they still wait for, and "Leave them be".
// The placing strip (bottom centre while a building or road is in hand): what is in hand, Ordain / Raise, why it
//   cannot stand where the cursor is, and the keys.
// Nothing here has a cooldown or costs the god anything.
import { BUILDINGS, BUILDING_BY_ID } from '../../sim/data/buildings.js';
import { AGES } from '../../sim/data/ages.js';
import { roadStretchCost, ROAD_STRETCH } from '../../sim/civ/roads.js';
import { EMPHASES, EMPHASIS_NAME, EMPHASIS_DESC, EMPHASIS_OF, WEIGHT_MAX } from '../../sim/civ/emphasis.js';
import { icon } from '../icons.js';
import { el, ico, esc, fmt, num, clamp, setText, setHTML, setClass, setAttr, show, tipHtml, keyOf, throttle, flyTo } from './util.js';
import { CAT_NAME, ROLE_NAME, FX_NAME } from './text.js';
import { PEOPLE_GONE } from '../../game/planRules.js';

export const CAT_ORDER = ['house', 'food', 'industry', 'faith', 'knowledge', 'defense', 'civic', 'travel', 'wonder', 'aether'];
export const CAT_COLOR = { house: '#d9b27a', food: '#9fcf6a', industry: '#c79a6b', faith: '#f0d36e', knowledge: '#8fb8e8', defense: '#d58a7a', civic: '#c9a6e0', travel: '#7fc9c4', wonder: '#ffd98a', aether: '#a9d7ff' };
export const EMPHASIS_ICON = { food: 'cat:food', housing: 'cat:house', faith: 'cat:faith', defence: 'cat:defense', knowledge: 'cat:knowledge', trade: 'cat:industry', beauty: 'cat:civic' };
const SITE_WORD = { coast: 'on the shore', forest: 'near woods', stone: 'by stone', ore: 'by an ore vein', marble: 'by marble', crystal: 'by a crystal vein', fertile: 'on good soil' };

/** "12 wood · 4 stone" as icon chips. */
export function costHtml(cost, have) {
  const keys = Object.keys(cost || {}).filter((k) => num(cost[k]) > 0);
  if (!keys.length) return '<span class="eoh-dim">nothing</span>';
  return keys.map((k) => `<span class="eoh-cost${have && num(have[k]) < cost[k] ? ' short' : ''}">${icon('res:' + k, 13)}${fmt(Math.ceil(cost[k]))}</span>`).join('');
}
/** What a building is for, in a few words: homes, jobs, what it makes, its effects. */
export function effectWords(d) {
  const out = [];
  if (num(d.housing) > 0) out.push(`Homes for ${d.housing}`);
  if (num(d.jobs) > 0) out.push(`${d.jobs} ${(ROLE_NAME[d.role] || d.role || 'worker').toLowerCase()}${d.jobs === 1 ? '' : 's'}`);
  if (d.out) for (const k in d.out) out.push(`${d.out[k]} ${k} each a day`);
  for (const k in d.fx || {}) if (d.fx[k]) out.push(`${FX_NAME[k] || k} +${d.fx[k]}`);
  return out;
}

export function registerBuildPanels(ctx) {
  const { game } = ctx;
  const S = () => game.state;
  const C = () => game.controller || null;
  const api = () => (game.sim && game.sim.api) || {};
  const P = () => { const c = C(); return c && c.placement ? c.placement : null; };

  // ── Divine Plans ──────────────────────────────────────────────────────────────────────────────
  let bview = null;
  function modeSeg() {
    const seg = el('div.eoh-seg.eoh-build-mode', { role: 'radiogroup', 'aria-label': 'How it is built' });
    const mk = (raise, label, ic) => {
      const b = el('button.eoh-btn.eoh-seg-btn', { type: 'button', role: 'radio', dataset: { mode: raise ? 'raise' : 'ordain' }, onclick: () => { const p = P(); if (p) p.setRaise(raise); syncMode(); } }, ico(ic, 14), el('span', label));
      ctx.tip(b, () => (raise
        ? tipHtml('Raise by divine will', `Or hold ${esc(keyOf(game, 'placeRaise', 'Shift'))} while you click`, 'It stands complete at once, at no cost to the city: a Wonder deed that earns experience. As often as you like.')
        : tipHtml('Ordain', 'A sacred plan', 'The city builds it before anything else, with its own builders and its own stores; it waits for materials like any site. The people grumble a little if it is not what they lack, and take pride in a temple.')));
      seg.appendChild(b);
      return b;
    };
    mk(false, 'Ordain', 'ui:work');
    mk(true, 'Raise by divine will', 'ui:star');
    return seg;
  }
  function syncMode() {
    const p = P(), raise = !!(p && p.raiseToggle);
    for (const root of [bview && bview.wrap, strip]) {
      if (!root) continue;
      for (const b of root.querySelectorAll('.eoh-build-mode [data-mode]')) { const on = (b.dataset.mode === 'raise') === raise; setClass(b, 'on', on); setAttr(b, 'aria-checked', on ? 'true' : 'false'); }
    }
  }

  function cardHtml(c, age) {
    const locked = c.age > age;
    const full = !locked && !c.ok;
    const sub = locked ? `Unlocks in the ${AGES[clamp(c.age, 0, AGES.length - 1)].name}` : full ? c.reason : `${c.w} × ${c.d} m${SITE_WORD[c.site] ? ' · ' + SITE_WORD[c.site] : ''}${c.max !== undefined ? ` · ${c.count} / ${c.max}` : c.count ? ` · ${c.count} standing` : ''}`;
    const fx = effectWords(c);
    return `<div class="eoh-pcard eoh-bcard ${locked ? 'locked' : full ? 'full' : 'known'}" data-build="${c.id}" role="button" tabindex="0" aria-label="${esc(c.name)}${locked ? ', locked: ' + esc(sub) : full ? ', ' + esc(c.reason) : ''}">
      <span class="eoh-pcard-ico">${icon('cat:' + c.cat, 26)}${locked ? `<span class="eoh-lock">${icon('ui:lock', 12)}</span>` : ''}</span>
      <span class="eoh-pcard-main"><b>${esc(c.name)}</b>
        <span class="eoh-pcard-meta">${locked ? icon('ui:lock', 11) + ' ' : ''}<span class="eoh-pcard-meta-t">${esc(sub)}</span></span>
        <span class="eoh-bcard-cost">${costHtml(c.cost, locked ? null : S().civ.res)}</span>
        <span class="eoh-pcard-desc">${esc(c.desc)}</span>
        ${fx.length ? `<span class="eoh-bcard-fx">${esc(fx.join(' · '))}</span>` : ''}</span>
    </div>`;
  }
  function listHtml() {
    const cat = api().buildCatalog ? api().buildCatalog() : [];
    const age = num(S().civ.age) | 0;
    let html = '';
    for (const k of CAT_ORDER) {
      const all = cat.filter((c) => c.cat === k);
      if (!all.length) continue;
      const open = all.filter((c) => c.age <= age), next = all.filter((c) => c.age > age);
      // later ages: only the next few, so the list stays a palette and not a catalogue
      const shown = open.concat(next.slice(0, Math.max(1, 3 - open.length)));
      html += `<section class="eoh-codex-domain" style="--dc:${CAT_COLOR[k]}"><h4>${icon('cat:' + k, 18)}<span>${esc(CAT_NAME[k] || k)}</span><em>${open.length} of ${all.length} known</em></h4><div class="eoh-pcards">${shown.map((c) => cardHtml(c, age)).join('')}</div></section>`;
    }
    return html || '<p class="eoh-empty">The people cannot build anything now.</p>';
  }
  function bsig() {
    const st = S(), c = st.civ;
    let n = 0;
    for (const b of st.buildings) if (b.civId === 0) n += b.status === 'site' ? 3 : 1;
    // stores only by tens, so the cost colours follow without rebuilding every tick
    return `${c.age}|${n}|${st.buildings.length}|${Object.keys(c.res).map((k) => Math.floor(num(c.res[k]) / 10)).join(',')}`;
  }
  function refreshBuild(force) {
    if (!bview || !S()) return;
    const sig = bsig();
    if (force || sig !== bview.sig) {
      bview.sig = sig;
      const scroller = bview.wrap.parentNode, top = scroller ? scroller.scrollTop : 0;
      bview.list.innerHTML = listHtml();
      if (scroller) scroller.scrollTop = top;
      for (const node of bview.list.querySelectorAll('[data-build]')) ctx.tip(node, () => buildTip(node.dataset.build));
      bview.armed = undefined;
    }
    const p = P(), armed = p && p.active ? (p.kind === 'road' ? '#road' : p.type) : null;
    if (armed !== bview.armed) {
      bview.armed = armed;
      for (const node of bview.list.querySelectorAll('[data-build]')) setClass(node, 'armed', node.dataset.build === armed);
      setClass(bview.roadBtn, 'on', armed === '#road');
    }
    syncMode();
  }
  function buildTip(id) {
    const d = BUILDING_BY_ID[id];
    if (!d) return '';
    const can = api().canPlace ? api().canPlace(id) : { ok: false };
    const row = (a, b) => `<div class="eoh-tt-row"><span>${a}</span><b>${b}</b></div>`;
    let body = esc(d.desc || '');
    body += row('Cost to the city', costHtml(d.cost, S().civ.res)) + row('Size', `${d.w} × ${d.d} m, ${d.h} m tall`) + row('Labour', `${fmt(d.work)}`);
    const fx = effectWords(d);
    if (fx.length) body += row('Gives', esc(fx.join(' · ')));
    if (d.upTo && BUILDING_BY_ID[d.upTo]) body += row('Grows into', esc(BUILDING_BY_ID[d.upTo].name));
    if (EMPHASIS_OF[id]) body += row('Council concern', esc(EMPHASIS_NAME[EMPHASIS_OF[id]]));
    if (!can.ok) body += `<div class="eoh-tt-warn">${icon('ui:lock', 13)} ${esc(can.reason || '')}</div>`;
    else body += '<div class="eoh-tt-note">Click to take it in hand, then click the land. Raised by divine will it is free; ordained, the city pays and builds.</div>';
    return tipHtml(esc(d.name), `${esc(CAT_NAME[d.cat] || d.cat)} · ${esc(AGES[d.age].name)}`, body);
  }
  function take(id) {
    const c = C();
    if (!c || !c.beginPlacement) return;
    const p = P();
    if (p && p.active && p.type === id) { c.endPlacement(); refreshBuild(); return; }
    c.beginPlacement(id);
    refreshBuild();
  }
  function renderBuild(body) {
    body.textContent = '';
    const roadBtn = el('button.eoh-btn.eoh-road-btn', { type: 'button', onclick: () => { const c = C(), p = P(); if (!c) return; if (p && p.active && p.kind === 'road') c.endPlacement(); else c.beginRoad(); refreshBuild(); } }, ico('ui:arrow-right', 14), el('span', 'Lay a road'));
    ctx.tip(roadBtn, () => tipHtml('Lay a road', 'Click where it begins, then where it ends', 'Ends join the nearest road within ten paces. Ordained, builders pave it a stretch at a time from the stores; raised by divine will, it is paved at once. Each click carries on from the last; right-click or Esc to stop.'));
    const hint = el('p.eoh-codex-hint', { html: `Click a building, then the land: <b>green</b>, it can stand there; <b>red</b>, the reason is shown. <kbd>${esc(keyOf(game, 'rotatePlacement', 'R'))}</kbd> or <kbd>Alt</kbd> + wheel turns it; hold <kbd>${esc(keyOf(game, 'placeRaise', 'Shift'))}</kbd> to raise it by divine will; <kbd>Esc</kbd> or right-click puts it away. No cost to you, no waiting.` });
    const list = el('div.eoh-codex-list');
    list.addEventListener('click', (e) => { const card = e.target.closest && e.target.closest('[data-build]'); if (card && !card.classList.contains('locked')) take(card.dataset.build); });
    list.addEventListener('keydown', (e) => { if (e.key !== 'Enter' && e.key !== ' ') return; const card = e.target.closest && e.target.closest('[data-build]'); if (card && e.target === card && !card.classList.contains('locked')) { e.preventDefault(); take(card.dataset.build); } });
    const works = el('div.eoh-works');
    const wrap = el('div.eoh-panel.eoh-codex.eoh-build', el('div.eoh-codex-tools', modeSeg(), roadBtn), hint, works, list);
    body.appendChild(wrap);
    bview = { wrap, list, roadBtn, works, sig: '', armed: undefined };
    refreshBuild(true);
    refreshWorks(works, 4);
  }
  ctx.panels.register('build', { title: 'Divine Plans', icon: 'ui:building', side: 'right', wide: true, render: renderBuild, update: throttle(() => { refreshBuild(false); if (bview) refreshWorks(bview.works, 4); }, 300), onClose: () => { bview = null; } });

  // ── the works in hand (shared by both panels) ───────────────────────────────────────────────────
  function refreshWorks(node, max) {
    if (!node || !S()) return;
    const v = api().councilView ? api().councilView() : null;
    if (!v) { setHTML(node, ''); show(node, false); return; }
    // a fallen people: what was ordained will never be finished, and no one tears anything down (the council's own word)
    if (v.alive === false) {
      const n = v.plans.length + v.roads.length + v.razing.length;
      setHTML(node, n ? `<h5>Your works in hand</h5><p class="eoh-empty">${esc(PEOPLE_GONE.works)}</p>` : '');
      show(node, n > 0);
      return;
    }
    const rows = [];
    for (const p of v.plans.slice(0, max || 99)) {
      const need = Object.keys(p.need);
      rows.push(`<div class="eoh-work" data-fly="${p.x},${p.z}" role="button" tabindex="0"><span class="eoh-work-name">${icon('ui:star', 12)} ${esc(p.name)}</span><span class="eoh-work-bar"><span style="width:${Math.round(p.progress * 100)}%"></span></span><span class="eoh-work-need">${need.length ? costHtml(p.need, S().civ.res) : '<span class="eoh-dim">building</span>'}${p.waiting ? ` <span class="eoh-wait">waiting for ${esc(p.waiting)}</span>` : ''}</span></div>`);
    }
    for (const r of v.roads.slice(0, max || 99)) rows.push(`<div class="eoh-work" data-fly="${r.x},${r.z}" role="button" tabindex="0"><span class="eoh-work-name">${icon('ui:arrow-right', 12)} Road, ${fmt(r.len)} paces</span><span class="eoh-work-bar"><span style="width:${Math.round(r.frac * 100)}%"></span></span><span class="eoh-work-need">${costHtml(r.cost, S().civ.res)} a stretch${r.waiting ? ` <span class="eoh-wait">waiting for ${esc(r.waiting)}</span>` : ''}</span></div>`);
    for (const r of v.razing.slice(0, max || 99)) rows.push(`<div class="eoh-work razing" data-fly="${r.x},${r.z}" role="button" tabindex="0"><span class="eoh-work-name" title="Being torn down">${icon('ui:minus', 12)} ${esc(r.name)}</span><span class="eoh-work-bar"><span style="width:${Math.round(r.progress * 100)}%"></span></span><span class="eoh-work-need"><span class="eoh-dim">being torn down</span></span></div>`);
    const html = rows.length ? `<h5>Your works in hand</h5>${rows.join('')}` : '';
    setHTML(node, html);
    show(node, rows.length > 0);
    if (!node.__wired) {
      node.__wired = true;
      node.addEventListener('click', (e) => { const w = e.target.closest && e.target.closest('[data-fly]'); if (w) { const [x, z] = w.dataset.fly.split(',').map(Number); flyTo(game, x, z); } });
    }
  }

  // ── The council ───────────────────────────────────────────────────────────────────────────────
  let cview = null;
  const pct = (w) => `${Math.round(w * 100)}%`;
  const wordOf = (w) => (w <= 0.05 ? 'ignored' : w < 0.75 ? 'less' : w <= 1.05 ? 'their own judgement' : w < 1.75 ? 'more' : 'far more');
  function renderCouncil(body) {
    body.textContent = '';
    const leaveBtn = el('button.eoh-btn.eoh-leave', { type: 'button', role: 'switch', 'aria-checked': 'false', onclick: () => { const v = api().councilView && api().councilView(); if (api().setLeaveBe) api().setLeaveBe(!(v && v.leave)); refreshCouncil(true); } }, ico('ui:check', 13), el('span', 'Leave them be'));
    ctx.tip(leaveBtn, () => tipHtml('Leave them be', 'The council decides everything itself', 'Your emphases are set aside (and kept for later) and nothing you ordain jumps the queue. Ordaining or raising anything, or moving a slider, takes up your hand again.'));
    const resetBtn = el('button.eoh-btn', { type: 'button', onclick: () => { const w = {}; for (const k of EMPHASES) w[k] = 1; if (api().setCouncilWeights) api().setCouncilWeights(w); refreshCouncil(true); } }, el('span', 'Their own judgement'));
    ctx.tip(resetBtn, () => tipHtml('Their own judgement', '', 'Every slider back to 100%: the council plans exactly as it would without you.'));
    const sliders = el('div.eoh-council-sliders', { role: 'group', 'aria-label': 'Your emphasis on the council' });
    const rows = {};
    for (const k of EMPHASES) {
      const val = el('output.eoh-cs-val');
      const input = el('input.eoo-slider.eoh-cs-range', { type: 'range', min: '0', max: String(WEIGHT_MAX * 100), step: '25', value: '100', 'aria-label': `Emphasis on ${EMPHASIS_NAME[k]}`, dataset: { em: k } });
      const paint = () => { const v = Number(input.value) / 100; setText(val, `${pct(v)}`); input.style.setProperty('--fill', (Number(input.value) / (WEIGHT_MAX * 100)) * 100 + '%'); setAttr(input, 'aria-valuetext', `${pct(v)}, ${wordOf(v)}`); };
      input.addEventListener('input', paint);
      input.addEventListener('change', () => { if (api().setCouncilWeights) api().setCouncilWeights({ [k]: Number(input.value) / 100 }); paint(); refreshCouncil(true); });
      input.addEventListener('keydown', (e) => { if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation(); });
      const row = el('div.eoh-cs-row', { style: `--dc:${CAT_COLOR[EMPHASIS_ICON[k].slice(4)] || '#d8b45a'}` }, ico(EMPHASIS_ICON[k], 16), el('span.eoh-cs-name', EMPHASIS_NAME[k]), input, val);
      ctx.tip(row, () => tipHtml(esc(EMPHASIS_NAME[k]), `${pct(Number(input.value) / 100)}: ${wordOf(Number(input.value) / 100)}`, esc(EMPHASIS_DESC[k]) + '<div class="eoh-tt-note">100% is the council\'s own judgement. Higher: they want more of it, and sooner; lower: less, and later. They still keep themselves fed and housed.</div>'));
      sliders.appendChild(row);
      rows[k] = { input, paint };
    }
    const wants = el('div.eoh-council-wants');
    const works = el('div.eoh-works');
    const intro = el('p.eoh-codex-hint', { text: 'The council of elders plans the city every few moments: what to build next, who works where. Lean on their concerns here; they will follow, a little grudgingly where it goes against their needs.' });
    const wrap = el('div.eoh-panel.eoh-council', intro, el('div.eoh-codex-tools', leaveBtn, resetBtn), sliders, el('h5', 'What the council wants now'), wants, works);
    body.appendChild(wrap);
    cview = { wrap, rows, wants, works, leaveBtn, resetBtn, sliders, sig: '' };
    refreshCouncil(true);
  }
  function refreshCouncil(force) {
    if (!cview || !S()) return;
    const v = api().councilView ? api().councilView() : null;
    if (!v) return;
    const gone = v.alive === false;
    setClass(cview.wrap, 'eoh-council-gone', gone);
    for (const b of [cview.leaveBtn, cview.resetBtn]) if (b) b.disabled = gone;
    for (const k of EMPHASES) cview.rows[k].input.disabled = gone;
    if (gone) {
      if (cview.sig !== 'gone') { cview.sig = 'gone'; setHTML(cview.wants, `<p class="eoh-empty">${esc(PEOPLE_GONE.council)}</p>`); }
      refreshWorks(cview.works);
      return;
    }
    setClass(cview.leaveBtn, 'on', v.leave);
    setAttr(cview.leaveBtn, 'aria-checked', v.leave ? 'true' : 'false');
    setClass(cview.sliders, 'idle', v.leave);
    for (const k of EMPHASES) {
      const r = cview.rows[k];
      if (document.activeElement === r.input && !force) continue;
      const want = String(Math.round(num(v.weights[k], 1) * 100));
      if (r.input.value !== want) r.input.value = want;
      r.paint();
    }
    const sig = v.wants.map((w) => w.type + w.pri + ':' + w.have).join('|');
    if (force || sig !== cview.sig) {
      cview.sig = sig;
      const top = Math.max(1, ...v.wants.map((w) => w.pri));
      setHTML(cview.wants, v.wants.length ? v.wants.map((w) => {
        const d = BUILDING_BY_ID[w.type];
        const cat = d ? d.cat : 'civic';
        return `<div class="eoh-want" style="--dc:${CAT_COLOR[cat] || '#d8b45a'}">${icon('cat:' + cat, 14)}<span class="eoh-want-name">${esc(w.name)}${w.food ? ' <i class="eoh-dim">(food)</i>' : ''}</span><span class="eoh-want-bar"><span style="width:${Math.round(clamp(w.pri / top, 0.05, 1) * 100)}%"></span></span><span class="eoh-want-have">${fmt(num(w.have))} → ${fmt(num(w.want))}</span>${w.emphasis ? `<span class="eoh-want-em" title="${esc(EMPHASIS_NAME[w.emphasis])}">${icon(EMPHASIS_ICON[w.emphasis], 12)}</span>` : ''}</div>`;
      }).join('') : '<p class="eoh-empty">The council wants for nothing just now.</p>');
    }
    refreshWorks(cview.works);
  }
  ctx.panels.register('council', { title: 'The Council', icon: 'cat:civic', side: 'right', wide: false, render: renderCouncil, update: throttle(() => refreshCouncil(false), 400), onClose: () => { cview = null; } });
  ctx.on('council:weights', () => refreshCouncil(true));

  // ── the placing strip ───────────────────────────────────────────────────────────────────────────
  const stripIco = el('span.eoh-strip-ico', { 'aria-hidden': 'true' });
  const stripName = el('b.eoh-strip-name');
  const stripCost = el('span.eoh-strip-cost');
  const stripWhy = el('span.eoh-strip-why', { role: 'status', 'aria-live': 'polite' });
  const stripKeys = el('span.eoh-strip-keys');
  const stripClose = el('button.eoh-btn.eoh-insp-btn', { type: 'button', 'aria-label': 'Put it away', onclick: () => { const c = C(); if (c && c.endPlacement) c.endPlacement(); } }, ico('ui:close', 12));
  const strip = el('div.eoh-place-strip', { hidden: true, role: 'region', 'aria-label': 'Placing' },
    el('div.eoh-strip-top', stripIco, stripName, stripCost, stripClose), el('div.eoh-strip-mid', modeSeg()), stripWhy, stripKeys);
  let stripSeq = -1;
  function tick() {
    const p = P();
    const on = !!(p && p.active && S());
    show(strip, on);
    if (!on) { stripSeq = -1; return; }
    if (p.seq === stripSeq) return;
    stripSeq = p.seq;
    syncMode();
    setClass(strip, 'bad', p.valid && !p.ok);
    setClass(strip, 'raise', p.raise);
    if (p.kind === 'road') {
      if (stripIco.__k !== 'road') { stripIco.__k = 'road'; stripIco.innerHTML = icon('ui:arrow-right', 22); }
      setText(stripName, p.raise ? 'A road, raised by divine will' : 'A road, ordained');
      const segs = p.road && p.len ? Math.ceil(p.len / ROAD_STRETCH) : 0;
      const per = roadStretchCost(num(S().civ.age) | 0);
      const cost = {}; for (const k in per) cost[k] = per[k] * segs;
      setHTML(stripCost, p.raise ? '<span class="eoh-dim">free</span>' : segs ? costHtml(cost, S().civ.res) : '');
      setText(stripWhy, !p.valid ? 'Point at the land.' : p.ok ? (p.road ? `${fmt(p.len)} paces. Click to lay it.` : p.reason) : p.reason);
      setHTML(stripKeys, `Click: ${p.road ? 'end here' : 'begin here'} · <kbd>${esc(keyOf(game, 'placeRaise', 'Shift'))}</kbd> raise · right-click / <kbd>Esc</kbd> ${p.road ? 'start again' : 'put away'}`);
      return;
    }
    const d = BUILDING_BY_ID[p.type];
    if (!d) return;
    if (stripIco.__k !== d.cat) { stripIco.__k = d.cat; stripIco.innerHTML = icon('cat:' + d.cat, 22); }
    setText(stripName, d.name);
    setHTML(stripCost, p.raise ? '<span class="eoh-dim">free, complete at once</span>' : costHtml(d.cost, S().civ.res));
    setText(stripWhy, !p.valid ? 'Point at the land where it shall stand.' : p.ok ? (p.raise ? 'Click to raise it here.' : 'Click to ordain it here.') : p.reason);
    setHTML(stripKeys, `<kbd>${esc(keyOf(game, 'rotatePlacement', 'R'))}</kbd> / <kbd>Alt</kbd>+wheel turn · <kbd>${esc(keyOf(game, 'placeRaise', 'Shift'))}</kbd> raise · right-click / <kbd>Esc</kbd> put away`);
  }
  ctx.on('ui:placement', () => { stripSeq = -1; tick(); refreshBuild(false); });
  ctx.on('ui:placed', (e) => { if (e && e.ok) { refreshBuild(true); if (bview) refreshWorks(bview.works, 4); } });
  ctx.on('state:replaced', () => { if (bview) refreshBuild(true); if (cview) refreshCouncil(true); });
  return { el: strip, tick, reset() { stripSeq = -1; tick(); } };
}
