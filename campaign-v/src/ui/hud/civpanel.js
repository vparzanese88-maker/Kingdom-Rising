// CIVILIZATION PANEL: the people at a glance, the road through the six ages, what they have built, what they do
// all day, and their neighbours. Owner: hud.
import { AGES, TIME } from '../../sim/data/ages.js';
import { PEOPLE_BY_ID } from '../../sim/data/peoples.js';
import { BUILDING_BY_ID } from '../../sim/data/buildings.js';
import { icon } from '../icons.js';
import { el, esc, fmt, fmtSigned, num, clamp, flyTo, findEntity, throttle, plural } from './util.js';
import { METERS, ROLE_NAME, CAT_NAME, RELATION_NAME } from './text.js';
import { ageChecklist, buildingCounts, roleCounts } from './civinfo.js';

const CAT_ORDER = ['house', 'food', 'industry', 'civic', 'faith', 'knowledge', 'defense', 'travel', 'aether', 'wonder', 'divine'];

export function registerCivPanel(ctx) {
  const { game } = ctx;
  const S = () => game.state;
  let sections = null;
  /** The living world's account of the people (fate, held in other shapes), or null. */
  const civSummary = () => { try { const a = game.sim && game.sim.api; return a && a.civSummary ? a.civSummary() : null; } catch (e) { return null; } };

  function overviewHtml(st) {
    const civ = st.civ, s = civ.stats, pdef = PEOPLE_BY_ID[civ.peopleId] || { name: '', title: '', blurb: '' };
    const years = Math.max(0, (num(st.time.day) - num(civ.foundedDay)) / TIME.DAYS_PER_YEAR);
    const leader = civ.leaderId !== null && civ.leaderId !== undefined ? findEntity(game, 'person', civ.leaderId) : null;
    const cell = (k, v, ic) => `<div class="eoh-cell">${ic ? icon(ic, 16) : ''}<b>${v}</b><span>${k}</span></div>`;
    const gauges = METERS.map((m) => { const v = clamp(num(s[m.id]), 0, 100); return `<div class="eoh-cv-meter" data-meter="${m.id}" title="${esc(m.tip)}">${icon('meter:' + m.id, 16)}<span>${m.name}</span><div class="eoh-bar"><span class="eoh-bar-fill" style="--v:${v.toFixed(0)}%"></span></div><b>${Math.round(v)}</b></div>`; }).join('');
    const sum = civSummary();
    const state = civ.alive === false ? `<div class="eoh-cv-dead">${icon('ui:skull', 16)} This people is no more${sum && sum.fate ? `: it ${esc(sum.fate)}` : ''}.</div>`
      : sum && sum.held ? `<div class="eoh-cv-held">${icon(sum.stone ? 'power:petrify' : 'power:metamorph', 16)} Every one of them is ${sum.stone ? 'held in stone' : 'held in other shapes'}. They are not dead: they wait for you to give them back their shape, or to let them go.</div>`
      : civ.atWar ? `<div class="eoh-cv-war">${icon('power:fury', 16)} The city is at war.</div>` : '';
    return `<div class="eoh-cv-head"><h3>${esc(civ.name || 'The Settlement')}</h3><div class="eoh-cv-people">${esc(pdef.name)}${pdef.title ? ' · ' + esc(pdef.title) : ''}</div><p>${esc(pdef.blurb)}</p>${state}</div>
      <div class="eoh-cells">
        ${cell('People', fmt(num(s.pop)), 'meter:pop')}${cell('Homes for', fmt(num(s.housing)), 'meter:housing')}${cell('Soldiers', fmt(num(s.soldiers)), 'power:fury')}${cell('Defence', fmt(num(s.defense)), 'meter:defense')}
        ${cell('Adults', fmt(num(s.adults)))}${cell('Children', fmt(num(s.children)))}${cell('Sick', fmt(num(s.sick)))}${cell('Most ever', fmt(num(s.peakPop)))}
        ${cell('Births', fmt(num(s.births)))}${cell('Deaths', fmt(num(s.deaths)))}${cell('Food / day', fmtSigned(num(s.foodPerDay), 0))}${cell('Storage', fmt(num(civ.storage)))}
        ${cell('Divine years', years.toFixed(1))}${cell('Leader', leader ? esc(leader.name) : '—')}
      </div>
      <div class="eoh-cv-meters">${gauges}</div>`;
  }

  function roadmapHtml(st) {
    const civ = st.civ, age = clamp(num(civ.age) | 0, 0, AGES.length - 1);
    const chk = ageChecklist(st);
    const steps = AGES.map((a, i) => `<li class="${i < age ? 'past' : i === age ? 'now' : 'future'}" ${i === age ? 'aria-current="step"' : ''} title="${esc(a.blurb)}">
        <span class="eoh-road-num">${a.numeral}</span><b>${esc(a.name.replace('Age of ', ''))}</b><span class="eoh-road-travel">${esc(a.travel)}</span>${i < age ? `<i class="eoh-road-done">${icon('ui:check', 11)}</i>` : ''}</li>`).join('');
    let need = '';
    if (chk.final) need = '<p class="eoh-road-final">They have reached the last age. What remains is to endure, or to end.</p>';
    else {
      need = `<div class="eoh-road-need"><div class="eoh-road-needhead">To enter the ${esc(chk.next.name)} <span class="eoh-dim">(${Math.round(chk.frac * 100)}%)</span></div>` + chk.items.map((it) => {
        const amount = it.kind === 'building' ? (it.ok ? 'built' : it.have > 0 ? `${Math.round(it.have * 100)}% raised` : 'not yet built') : `${fmt(it.have)} / ${fmt(it.need)}`;
        return `<div class="eoh-check ${it.ok ? 'ok' : 'no'}">${icon(it.ok ? 'ui:check' : 'ui:minus', 13)}<span>${esc(it.label)}${it.eased ? ` <i class="eoh-dim" title="The age asked for ${fmt(it.full)}; a city that has all else waits a while, then fewer will do">(eased from ${fmt(it.full)})</i>` : ''}</span><b>${amount}</b></div>`;
      }).join('') + `<div class="eoh-road-unlock">${icon('ui:lock', 12)} Unlocks travel: <b>${esc(chk.next.travel)}</b>. ${esc(chk.next.travelDesc)}</div></div>`;
    }
    return `<ol class="eoh-road">${steps}</ol><p class="eoh-road-blurb">${esc(AGES[age].blurb)}</p>${need}`;
  }

  function buildingsHtml(st) {
    const c = buildingCounts(st);
    if (!c.total && !c.sites) return '<p class="eoh-empty">Nothing stands here yet.</p>';
    const rows = CAT_ORDER.filter((k) => c.byCat[k]).map((cat) => {
      const types = Object.keys(c.byType).filter((t) => (BUILDING_BY_ID[t] ? BUILDING_BY_ID[t].cat : 'civic') === cat).sort((a, b) => c.byType[b] - c.byType[a])
        .map((t) => `${esc(BUILDING_BY_ID[t] ? BUILDING_BY_ID[t].name : t)}${c.byType[t] > 1 ? ' ×' + c.byType[t] : ''}`).join(', ');
      return `<div class="eoh-bcat">${icon('cat:' + cat, 18)}<b>${c.byCat[cat]}</b><span class="eoh-bcat-name">${CAT_NAME[cat] || cat}</span><span class="eoh-bcat-types">${types}</span></div>`;
    }).join('');
    const extra = [c.sites ? plural(c.sites, 'building site') : '', c.ruins ? plural(c.ruins, 'ruin') : ''].filter(Boolean).join(' · ');
    return rows + (extra ? `<div class="eoh-sec-note">${extra}</div>` : '');
  }

  function rolesHtml(st) {
    const r = roleCounts(st);
    if (!r.total) return '<p class="eoh-empty">No one lives here.</p>';
    const keys = Object.keys(r.byRole).sort((a, b) => r.byRole[b] - r.byRole[a]);
    const max = r.byRole[keys[0]] || 1;
    return '<div class="eoh-roles">' + keys.map((k) => `<div class="eoh-role"><span>${esc(ROLE_NAME[k] || k)}</span><div class="eoh-bar"><span class="eoh-bar-fill" style="--v:${((r.byRole[k] / max) * 100).toFixed(0)}%"></span></div><b>${r.byRole[k]}</b></div>`).join('') + '</div>';
  }

  function rivalsHtml(st) {
    const list = st.rivals || [];
    if (!list.length) return '<p class="eoh-empty">No other people is known on these shores.</p>';
    return '<div class="eoh-rivals">' + list.map((r) => {
      const rel = r.alive === false ? 'destroyed' : r.relation;
      const a = clamp(num(r.attitude), -100, 100);
      return `<button type="button" class="eoh-rival rel-${rel}" data-rival="${r.id}" aria-label="${esc(r.name)}: ${RELATION_NAME[rel] || rel}">
        <span class="eoh-rival-ico">${icon(rel === 'war' ? 'power:fury' : rel === 'destroyed' ? 'ui:skull' : 'ui:civ', 20)}</span>
        <span class="eoh-rival-main"><b>${esc(r.name)}</b><span>${RELATION_NAME[rel] || rel} · ${fmt(num(r.pop))} people · strength ${fmt(num(r.strength))}</span>
          <span class="eoh-align-scale"><span class="eoh-align-mid"></span><span class="eoh-align-needle" style="left:${(50 + a / 2).toFixed(1)}%"></span></span></span></button>`;
    }).join('') + '</div>';
  }

  const SECS = [
    { id: 'overview', title: '', html: overviewHtml },
    { id: 'road', title: 'The road of ages', html: roadmapHtml },
    { id: 'buildings', title: 'What they have built', html: buildingsHtml },
    { id: 'roles', title: 'How they spend their days', html: rolesHtml },
    { id: 'rivals', title: 'Other peoples', html: rivalsHtml },
  ];

  function render(body) {
    body.textContent = '';
    const wrap = el('div.eoh-panel.eoh-civpanel');
    sections = SECS.map((s) => {
      const content = el('div.eoh-sec-body');
      wrap.appendChild(el('section.eoh-sec.eoh-sec-' + s.id, s.title ? el('h4.eoh-sec-title', s.title) : null, content));
      return { def: s, content, html: null };
    });
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-rival]');
      if (!b) return;
      const r = findEntity(game, 'rival', Number(b.dataset.rival));
      if (!r) return;
      flyTo(game, r.x, r.z, 420);
      if (ctx.select) ctx.select({ kind: 'rival', id: r.id });
    });
    body.appendChild(wrap);
    update();
  }
  /** Sections are rebuilt as strings and only written to the DOM when the string differs. */
  function update() {
    const st = S();
    if (!st || !sections) return;
    for (const s of sections) {
      let html = '';
      try { html = s.def.html(st); } catch (e) { html = '<p class="eoh-empty">Unknown.</p>'; if (!s.err) { s.err = true; console.error('[hud] civ panel section threw', e); } }
      if (html !== s.html) { s.html = html; s.content.innerHTML = html; }
    }
  }
  ctx.panels.register('civ', { title: 'Civilization', icon: 'ui:civ', side: 'left', wide: true, render, update: throttle(update, 500), onClose: () => { sections = null; } });
}
