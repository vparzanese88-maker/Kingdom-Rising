// PRAYERS list (right side) and EVENT FEED (left side): what mortals ask of you, and what the world is doing.
// Both collapse to a header; rows fly the camera to where it happened. Owner: hud.
import { TIME } from '../../sim/data/ages.js';
import { icon } from '../icons.js';
import { el, ico, esc, num, clamp, setText, setClass, setAttr, setFill, show, tipHtml, keyOf, flyTo, findEntity } from './util.js';
import { PRAYER_NAME } from './text.js';
import { POWER_BY_ID } from '../../sim/data/powers.js';

const FEED_KEEP = 50, FEED_SHOWN = 5;
const KINDS = { good: 1, bad: 1, info: 1, divine: 1, story: 1 };

// ── prayers ─────────────────────────────────────────────────────────────────────────────────────────────
export function createPrayers(ctx) {
  const { game } = ctx;
  const S = () => game.state;
  let collapsed = false;
  const count = el('span.eoh-count', '0');
  const list = el('div.eoh-prayer-list', { role: 'list' });
  const empty = el('div.eoh-side-empty', 'No one is praying. For now.');
  const chev = el('span.eoh-ico', { html: icon('ui:chevron-up', 14), 'aria-hidden': 'true' });
  const head = el('button.eoh-side-head', { type: 'button', 'aria-expanded': 'true', onclick: () => toggle() }, ico('ui:prayer', 16), el('span.eoh-side-title', 'Prayers'), count, chev);
  const node = el('section.eoh-side.eoh-prayers', { 'aria-label': 'Prayers' }, head, list, empty);
  ctx.tip(head, () => tipHtml('Prayers', `Key: ${esc(keyOf(game, 'panelPrayers', 'P'))}`, 'What your people ask of you. Answer with a fitting deed near the one who prays, or let the prayer go unanswered. Click a prayer to look there.'));

  /** id → row */
  const rows = new Map();
  let gen = 0;

  /** 'Answered by: Healing Light, Gentle Rain …' — the powers that plainly answer this kind (known ones first). */
  function answeredBy(p) {
    let list = [];
    try { list = game.sim && game.sim.api && game.sim.api.prayerAnswers ? game.sim.api.prayerAnswers(p, 6) || [] : []; } catch { list = []; }
    const names = [];
    for (const a of list) {
      const def = a && POWER_BY_ID[a.powerId];
      if (!def) continue;
      names.push(`<span class="eoh-answer${a.known ? ' known' : ' locked'}">${icon('power:' + def.id, 13)} ${esc(def.name)}${a.known ? '' : ' <i>(not yet yours)</i>'}</span>`);
    }
    if (!names.length) return '';
    return `<div class="eoh-tt-answers"><span>Answered by</span> ${names.join(', ')}</div><div class="eoh-tt-note">Cast it near the one who prays.</div>`;
  }

  function makeRow(p) {
    const fill = el('span.eoh-bar-fill');
    const text = el('span.eoh-prayer-text');
    const kind = PRAYER_NAME[p.kind] || 'A prayer';
    const btn = el('button.eoh-prayer', { type: 'button', role: 'listitem', dataset: { kind: p.kind } },
      el('span.eoh-prayer-ico', { html: icon('prayer:' + p.kind, 22), 'aria-hidden': 'true' }),
      el('span.eoh-prayer-main', el('span.eoh-prayer-kind', kind), text, el('span.eoh-bar.eoh-prayer-bar', fill)));
    btn.addEventListener('click', () => { flyTo(game, p.x, p.z, 160); const c = game.controller; if (c && typeof c.select === 'function' && p.personId !== null && p.personId !== undefined && findEntity(game, 'person', p.personId)) c.select({ kind: 'person', id: p.personId }); });
    const row = { p, btn, fill, text, leaving: false, gen: 0 };
    ctx.tip(btn, () => {
      const who = p.personId !== null && p.personId !== undefined ? findEntity(game, 'person', p.personId) : null;
      const left = Math.max(0, num(p.expires) - num(S().time.t)) / TIME.DAY_SECONDS;
      return tipHtml(esc(kind), who ? `from ${esc(who.name)}` : '', `“${esc(p.text)}”<div class="eoh-tt-row"><span>They will wait</span><b>${left >= 1 ? left.toFixed(1) + ' days' : Math.max(1, Math.round(left * 24)) + ' hours'}</b></div>${answeredBy(p)}<div class="eoh-tt-hint">Click to look there</div>`);
    });
    setText(text, p.text || kind);
    return row;
  }
  function leave(row, how) {
    if (row.leaving) return;
    row.leaving = true;
    row.btn.classList.add('leaving', how);
    row.btn.disabled = true;
    if (how === 'answered') row.btn.querySelector('.eoh-prayer-kind').textContent = 'Answered';
    else row.btn.querySelector('.eoh-prayer-kind').textContent = 'Unanswered';
    setTimeout(() => { row.btn.remove(); if (rows.get(row.p.id) === row) rows.delete(row.p.id); }, how === 'answered' ? 1400 : 900);
  }

  function tick() {
    const st = S();
    if (!st) return;
    const t = num(st.time.t), prayers = st.prayers || [];
    let open = 0;
    gen++;
    for (let i = 0; i < prayers.length; i++) {
      const p = prayers[i];
      const live = !p.answered && num(p.expires, Infinity) > t;
      let row = rows.get(p.id);
      if (live) {
        open++;
        if (!row) { row = makeRow(p); rows.set(p.id, row); list.appendChild(row.btn); }
        row.gen = gen;
        const span = Math.max(1, num(p.expires) - num(p.t0));
        const frac = clamp((num(p.expires) - t) / span, 0, 1);
        setFill(row.fill, frac);
        setClass(row.btn, 'urgent', frac < 0.25);
      } else if (row) { row.gen = gen; leave(row, p.answered ? 'answered' : 'expired'); }
    }
    // rows whose prayer has left the state altogether
    if (rows.size > open) for (const row of rows.values()) if (row.gen !== gen && !row.leaving) leave(row, row.p.answered ? 'answered' : 'expired');
    setText(count, open);
    setClass(count, 'some', open > 0);
    show(empty, !collapsed && rows.size === 0);
    setAttr(head, 'aria-label', `Prayers: ${open} waiting. ${collapsed ? 'Expand' : 'Collapse'}`);
  }

  function toggle(force) {
    collapsed = force === undefined ? !collapsed : !force;
    node.classList.toggle('collapsed', collapsed);
    head.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    chev.innerHTML = icon(collapsed ? 'ui:chevron-down' : 'ui:chevron-up', 14);
    list.hidden = collapsed;
    tick();
  }

  ctx.on('prayer:new', (e) => { tick(); const r = e && e.prayer && rows.get(e.prayer.id); if (r) { r.btn.classList.add('fresh'); setTimeout(() => r.btn.classList.remove('fresh'), 1600); } });
  ctx.on('prayer:answered', (e) => { const r = e && e.prayer && rows.get(e.prayer.id); if (r) leave(r, 'answered'); });
  ctx.on('prayer:expired', (e) => { const r = e && e.prayer && rows.get(e.prayer.id); if (r) leave(r, 'expired'); });

  return {
    el: node, tick, toggle, isOpen: () => !collapsed,
    reset() { for (const r of rows.values()) r.btn.remove(); rows.clear(); tick(); },
  };
}

// ── event feed ──────────────────────────────────────────────────────────────────────────────────────────
export function createFeed(ctx) {
  const { game } = ctx;
  const S = () => game.state;
  let expanded = false, collapsed = false;
  /** newest last: {text, kind, x, z, year, node} */
  const items = [];
  const list = el('div.eoh-feed-list', { role: 'log', 'aria-live': 'polite', 'aria-label': 'Recent events' });
  const more = el('span.eoh-feed-more');
  const chev = el('span.eoh-ico', { html: icon('ui:chevron-up', 14), 'aria-hidden': 'true' });
  const head = el('button.eoh-side-head.eoh-feed-head', { type: 'button', 'aria-expanded': 'false', onclick: () => cycle() }, ico('ui:feed', 15), el('span.eoh-side-title', 'Events'), more, chev);
  const node = el('section.eoh-side.eoh-feed', { 'aria-label': 'Event feed' }, list, head);
  ctx.tip(head, () => tipHtml('Events', '', 'What has lately happened in the world. Click the header to show more, fewer or none; click an event to look at the place.'));

  function makeNode(it) {
    const kind = KINDS[it.kind] ? it.kind : 'info';
    const located = Number.isFinite(it.x) && Number.isFinite(it.z);
    const n = el(located ? 'button.eoh-feed-item' : 'div.eoh-feed-item', { class: 'k-' + kind, type: located ? 'button' : null },
      el('span.eoh-feed-ico', { html: icon('kind:' + kind, 14), 'aria-hidden': 'true' }), el('span.eoh-feed-text', it.text));
    if (located) { n.classList.add('located'); n.title = 'Look there'; n.addEventListener('click', () => flyTo(game, it.x, it.z, 180)); }
    return n;
  }
  function push(it, fresh) {
    if (!it || !it.text) return;
    const last = items[items.length - 1];
    if (last && last.text === it.text && fresh) { // the same line again: count it instead of repeating it
      last.n = (last.n || 1) + 1;
      let badge = last.node.querySelector('.eoh-feed-n');
      if (!badge) { badge = el('span.eoh-feed-n'); last.node.appendChild(badge); }
      badge.textContent = '×' + last.n;
      return;
    }
    it.node = makeNode(it);
    if (fresh) { it.node.classList.add('fresh'); setTimeout(() => it.node && it.node.classList.remove('fresh'), 2400); }
    items.push(it);
    list.appendChild(it.node);
    while (items.length > FEED_KEEP) { const old = items.shift(); old.node.remove(); }
    layout();
  }
  function layout() {
    const shown = collapsed ? 0 : expanded ? items.length : FEED_SHOWN;
    for (let i = 0; i < items.length; i++) { const on = i >= items.length - shown; if (items[i].shown !== on) { items[i].shown = on; items[i].node.hidden = !on; } }
    node.classList.toggle('expanded', expanded && !collapsed);
    node.classList.toggle('collapsed', collapsed);
    const hidden = Math.max(0, items.length - shown);
    setText(more, collapsed ? `${items.length} hidden` : expanded ? 'showing all' : hidden ? `+${hidden} earlier` : '');
    chev.innerHTML = icon(collapsed ? 'ui:chevron-up' : expanded ? 'ui:chevron-down' : 'ui:chevron-up', 14);
    head.setAttribute('aria-expanded', expanded && !collapsed ? 'true' : 'false');
    setAttr(head, 'aria-label', collapsed ? 'Events hidden. Show the latest' : expanded ? 'Events: showing all. Hide' : 'Events: showing the latest. Show all');
    if (expanded) list.scrollTop = list.scrollHeight;
  }
  /** latest five → all → hidden → latest five */
  function cycle() {
    if (collapsed) { collapsed = false; expanded = false; } else if (!expanded) expanded = true; else { expanded = false; collapsed = true; }
    layout();
  }

  function reset() {
    for (const it of items) it.node.remove();
    items.length = 0;
    const log = (S() && S().log) || [];
    for (const e of log.slice(-FEED_KEEP)) push({ text: e.text, kind: e.kind, x: e.x, z: e.z }, false);
    layout();
  }
  ctx.on('log', (e) => { if (e) push({ text: e.text, kind: e.kind, x: e.x, z: e.z }, true); });

  return { el: node, tick() {}, reset, toggle: cycle, isOpen: () => !collapsed };
}
