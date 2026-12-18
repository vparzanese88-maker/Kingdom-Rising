// GOD PLATE (bottom-left) and the GOD PANEL: who you are, how you have grown, and what you may yet become. Owner: hud.
import { GOD_BY_ID } from '../../sim/data/gods.js';
import { FORMS } from '../../sim/data/forms.js';
import { ASPECTS, xpForLevel, LEVEL_CAP, RENOWN_XP, renownTitle } from '../../sim/data/powers.js';
import { AGES } from '../../sim/data/ages.js';
import { PEOPLE_BY_ID } from '../../sim/data/peoples.js';
import { icon } from '../icons.js';
import { el, ico, esc, fmt, num, clamp, setText, setHTML, setAttr, setFill, setStyle, show, tipHtml, keyOf, toast, titleCase, throttle } from './util.js';
import { TRACKS, DOMAIN_BY_ID, deedLabel, sortedDeeds, alignmentWord } from './text.js';

/** Level progress from lifetime XP. */
function levelProgress(god) {
  const total = num(god.xp && god.xp.grace) + num(god.xp && god.xp.wrath) + num(god.xp && god.xp.wonder);
  const level = Math.max(1, num(god.level, 1) | 0);
  if (level >= LEVEL_CAP) {
    // past the cap the bar measures renown: every RENOWN_XP more experience is a mark (one more skill point, a title)
    const renown = Math.max(0, num(god.renown) | 0), over = Math.max(0, total - xpForLevel(LEVEL_CAP) - renown * RENOWN_XP);
    return { total, level, frac: clamp(over / RENOWN_XP, 0, 1), into: Math.min(RENOWN_XP, Math.round(over)), span: RENOWN_XP, capped: true, renown, title: renownTitle(renown) };
  }
  const a = xpForLevel(level), b = xpForLevel(level + 1);
  return { total, level, frac: clamp((total - a) / Math.max(1, b - a), 0, 1), into: Math.max(0, Math.round(total - a)), span: b - a, capped: false };
}

// the plate's three track numbers have room for four characters: 999 · 9.9k · 15k (the tooltip keeps fmt)
function plateNum(v) {
  v = num(v);
  if (Math.abs(v) < 1000) return String(Math.round(v));
  if (Math.abs(v) < 9950) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return fmt(Math.round(v / 1000) * 1000);
}

export function createGodPlate(ctx) {
  const { game } = ctx;
  const S = () => game.state;

  const sigil = el('span.eoh-sigil', { 'aria-hidden': 'true' });
  const levelBadge = el('span.eoh-level-badge');
  const name = el('span.eoh-god-name');
  const epithet = el('span.eoh-god-epithet');
  const xpFill = el('span.eoh-bar-fill');
  const xpText = el('span.eoh-xp-text');
  const tracks = {};
  const trackRow = el('div.eoh-tracks');
  for (const t of TRACKS) {
    const fill = el('span.eoh-bar-fill');
    const val = el('span.eoh-track-val', '0');
    tracks[t.id] = { fill, val };
    trackRow.appendChild(el('div.eoh-track.eoh-track-' + t.id, { title: '' }, ico('track:' + t.id, 13), el('div.eoh-bar.eoh-track-bar', fill), val));
  }
  const needle = el('span.eoh-align-needle');
  const align = el('div.eoh-align', ico('track:wrath', 12, 'eoh-track-wrath'), el('div.eoh-align-scale', el('span.eoh-align-mid'), needle), ico('track:grace', 12, 'eoh-track-grace'));
  const points = el('span.eoh-points', { hidden: true });
  const node = el('button.eoh-plate', { type: 'button', 'aria-label': 'Your godhood', onclick: () => ctx.hud.toggle('god') },
    el('span.eoh-sigil-wrap', sigil, levelBadge),
    el('span.eoh-plate-main',
      el('span.eoh-plate-head', name, epithet),
      el('span.eoh-xp-row', el('span.eoh-bar.eoh-xp-bar', xpFill), xpText),
      trackRow, align),
    points);
  ctx.tip(node, () => {
    const g = S().god, def = GOD_BY_ID[g.id] || {}, lp = levelProgress(g);
    const rows = TRACKS.map((t) => `<div class="eoh-tt-row eoh-track-${t.id}"><span>${icon('track:' + t.id, 13)} ${t.name}</span><b>${fmt(num(g.xp[t.id]))}</b></div>`).join('');
    return tipHtml(`${esc(def.name || g.id)}, level ${lp.level}`, lp.capped ? `${fmt(lp.into)} / ${fmt(lp.span)} experience to the next mark of renown` : `${fmt(lp.into)} / ${fmt(lp.span)} experience to level ${lp.level + 1}`,
      rows + `<div class="eoh-tt-row"><span>Your deeds weigh as</span><b>${alignmentWord(g.alignment)}</b></div>`
      + (lp.capped ? `<div class="eoh-tt-row"><span>Renown</span><b>${lp.renown ? `${lp.renown} · ${esc(lp.title)}` : 'none yet'}</b></div><div class="eoh-tt-note">At the height of godhood you still grow: each mark of renown is a new title, and an aspect point while any aspect is left to buy.</div>` : '')
      + (num(g.skillPoints) > 0 ? `<div class="eoh-tt-note">${icon('ui:star', 13)} ${g.skillPoints} aspect point${g.skillPoints === 1 ? '' : 's'} to spend.</div>` : '')
      + `<div class="eoh-tt-hint">Click or press ${esc(keyOf(game, 'panelGod', 'G'))} to open</div>`);
  });

  let sigilFor = '';
  function tick() {
    const st = S();
    if (!st) return;
    const g = st.god, def = GOD_BY_ID[g.id] || { name: titleCase(g.id), epithet: '', palette: {} };
    if (sigilFor !== g.id) {
      sigilFor = g.id;
      sigil.innerHTML = icon('god:' + g.id, 40);
      node.style.setProperty('--aura', (def.palette && def.palette.aura) || '#d8b45a');
    }
    setText(name, def.name);
    const lp = levelProgress(g);
    setText(epithet, def.epithet);
    setText(levelBadge, lp.level);
    setFill(xpFill, lp.frac);
    setText(xpText, lp.capped ? `Level ${lp.level} · Renown ${lp.renown}` : `Level ${lp.level} · ${fmt(lp.into)} / ${fmt(lp.span)}`);
    // past the cap the epithet gives way to the title renown has won
    if (lp.capped && lp.renown > 0) setText(epithet, lp.title);
    const total = Math.max(1, lp.total);
    for (const t of TRACKS) { const v = num(g.xp[t.id]); setFill(tracks[t.id].fill, v / total); setText(tracks[t.id].val, plateNum(v)); }
    setStyle(needle, 'left', (50 + clamp(num(g.alignment), -100, 100) / 2).toFixed(1) + '%');
    const sp = num(g.skillPoints) | 0;
    show(points, sp > 0);
    if (sp > 0) { setHTML(points, icon('ui:star', 12) + '<b>' + sp + '</b>'); setAttr(points, 'aria-label', `${sp} aspect points to spend`); }
    setAttr(node, 'aria-label', `${def.name}, level ${lp.level}. Open your godhood`);
  }

  return { el: node, tick, reset() { sigilFor = ''; tick(); } };
}

// ── the god panel ───────────────────────────────────────────────────────────────────────────────────────
export function registerGodPanel(ctx) {
  const { game } = ctx;
  const S = () => game.state;
  /** Sections re-render independently when their signature changes, so hovering a button is not disturbed by XP ticking up. */
  let sections = null;

  function headHtml(g) {
    const def = GOD_BY_ID[g.id] || { name: titleCase(g.id), epithet: '', blurb: '', domains: [] };
    const lp = levelProgress(g);
    const doms = (def.domains || []).map((d) => { const D = DOMAIN_BY_ID[d]; return `<span class="eoh-chip" style="--dc:${D ? D.color : '#d8b45a'}">${icon('domain:' + d, 14)} ${esc(D ? D.name : d)}</span>`; }).join('');
    const tr = TRACKS.map((t) => `<div class="eoh-gp-track eoh-track-${t.id}" title="${esc(t.blurb)}">${icon('track:' + t.id, 18)}<div><b>${fmt(num(g.xp[t.id]))}</b><span>${t.name}</span></div></div>`).join('');
    const a = clamp(num(g.alignment), -100, 100);
    return `<div class="eoh-gp-head" style="--aura:${(def.palette && def.palette.aura) || '#d8b45a'}">
      <div class="eoh-gp-portrait">${icon('god:' + g.id, 64)}</div>
      <div class="eoh-gp-id"><h3>${esc(def.name)}</h3><div class="eoh-gp-epithet">${esc(def.epithet)}</div><p>${esc(def.blurb)}</p><div class="eoh-chips">${doms}</div></div>
    </div>
    <div class="eoh-gp-level"><div class="eoh-gp-levelnum"><span>Level</span><b>${lp.level}</b></div>
      <div class="eoh-gp-levelbar"><div class="eoh-bar eoh-xp-bar"><span class="eoh-bar-fill" style="--v:${(lp.frac * 100).toFixed(1)}%"></span></div>
      <div class="eoh-gp-levelnote">${lp.capped ? `At the height of godhood. Renown ${lp.renown}${lp.renown ? ` (${esc(lp.title)})` : ''} · ${fmt(lp.into)} / ${fmt(lp.span)} toward the next mark` : `${fmt(lp.into)} / ${fmt(lp.span)} experience toward level ${lp.level + 1}`} · ${fmt(lp.total)} in all</div></div></div>
    <div class="eoh-gp-tracks">${tr}</div>
    <div class="eoh-gp-align"><span class="eoh-track-wrath">${icon('track:wrath', 15)} Wrath</span>
      <div class="eoh-align-scale big"><span class="eoh-align-mid"></span><span class="eoh-align-needle" style="left:${(50 + a / 2).toFixed(1)}%"></span></div>
      <span class="eoh-track-grace">Grace ${icon('track:grace', 15)}</span><b>${alignmentWord(a)} (${a > 0 ? '+' : ''}${Math.round(a)})</b></div>`;
  }

  function deedsHtml(g) {
    const keys = sortedDeeds(g.deeds);
    if (!keys.length) return '<p class="eoh-empty">You have done nothing yet that mortals will remember. The world is waiting.</p>';
    return '<div class="eoh-deeds">' + keys.map((k) => `<div class="eoh-deed"><b>${fmt(g.deeds[k])}</b><span>${esc(deedLabel(k))}</span></div>`).join('') + '</div>';
  }

  function aspectsHtml(g) {
    const sp = num(g.skillPoints) | 0;
    const cols = TRACKS.map((t) => {
      const cards = ASPECTS.filter((a) => a.tree === t.id).map((a) => {
        const rank = num(g.aspects && g.aspects[a.id]) | 0;
        let pips = '';
        for (let i = 0; i < a.max; i++) pips += `<i class="${i < rank ? 'on' : ''}"></i>`;
        const maxed = rank >= a.max;
        const btn = maxed ? '<span class="eoh-aspect-max">' + icon('ui:check', 12) + ' Complete</span>'
          : `<button type="button" class="eoh-btn eoh-buy" data-aspect="${a.id}" ${sp > 0 ? '' : 'disabled'} aria-label="Take ${esc(a.name)}, rank ${rank + 1} of ${a.max}">${icon('ui:plus', 12)}<span>${rank ? 'Deepen' : 'Take'}</span></button>`;
        return `<div class="eoh-aspect ${rank ? 'owned' : ''} ${maxed ? 'maxed' : ''}"><div class="eoh-aspect-head"><b>${esc(a.name)}</b><span class="eoh-pips" role="img" aria-label="Rank ${rank} of ${a.max}">${pips}</span></div><p>${esc(a.desc)}</p>${btn}</div>`;
      }).join('');
      return `<div class="eoh-aspect-col eoh-track-${t.id}"><h4>${icon('track:' + t.id, 16)} ${t.name}</h4>${cards}</div>`;
    }).join('');
    const note = sp > 0 ? `<span class="eoh-points-inline">${icon('ui:star', 13)} ${sp} point${sp === 1 ? '' : 's'} to spend</span>` : '<span class="eoh-dim">Each level brings one point.</span>';
    return `<div class="eoh-sec-note">${note}</div><div class="eoh-aspect-grid">${cols}</div>`;
  }

  function formsHtml(g) {
    const def = GOD_BY_ID[g.id] || {};
    const list = FORMS.slice().sort((a, b) => (a.id === def.sacredForm ? -1 : b.id === def.sacredForm ? 1 : a.level - b.level));
    return '<div class="eoh-forms">' + list.map((f) => {
      const known = !!(g.forms && g.forms[f.id]);
      const note = f.id === def.sacredForm ? 'Sacred form' : known ? 'Known' : `Level ${f.level}`;
      const title = esc(f.action.name + ': ' + f.action.desc);
      // a known form is a button: walk the world as it (the same as Descend with that form chosen)
      if (known) return `<button type="button" class="eoh-form known" data-form="${esc(f.id)}" title="${title}" aria-label="Descend as the ${esc(f.name)}"><span class="eoh-form-ico">${icon('form:' + f.id, 28)}</span><b>${esc(f.name)}</b><span>${note}</span></button>`;
      return `<div class="eoh-form locked" title="${title}"><span class="eoh-form-ico">${icon('form:' + f.id, 28)}<span class="eoh-lock">${icon('ui:lock', 12)}</span></span><b>${esc(f.name)}</b><span>${note}</span></div>`;
    }).join('') + '</div>';
  }

  function chronicleHtml(g) {
    const list = g.chronicle || [];
    if (!list.length) return '<p class="eoh-empty">No people has yet passed into your chronicle. This is your first.</p>';
    return '<ol class="eoh-chronicle">' + list.map((c) => {
      const age = AGES[clamp(num(c.age) | 0, 0, AGES.length - 1)];
      const pdef = PEOPLE_BY_ID[c.people];
      return `<li><b>${esc(c.name || 'A nameless people')}</b><span>${esc(pdef ? pdef.name : c.people || '')} · reached the ${esc(age.name)} · ${fmt(num(c.years))} divine year${num(c.years) === 1 ? '' : 's'}</span><em>${esc(c.fate || c.ending || '')}</em></li>`;
    }).join('') + '</ol>';
  }

  const SECS = [
    { id: 'head', title: '', sig: (g) => `${g.id}|${g.level}|${Math.round(num(g.xp.grace))}|${Math.round(num(g.xp.wrath))}|${Math.round(num(g.xp.wonder))}|${Math.round(num(g.alignment))}|${num(g.renown)}`, html: headHtml },
    { id: 'aspects', title: 'Aspects', sig: (g) => `${g.skillPoints}|${JSON.stringify(g.aspects || {})}`, html: aspectsHtml },
    { id: 'deeds', title: 'Deeds', sig: (g) => JSON.stringify(g.deeds || {}), html: deedsHtml },
    { id: 'forms', title: 'Animal forms', sig: (g) => `${g.id}|${Object.keys(g.forms || {}).filter((k) => g.forms[k]).join(',')}`, html: formsHtml },
    { id: 'chronicle', title: 'Chronicle of past peoples', sig: (g) => `${(g.chronicle || []).length}`, html: chronicleHtml },
  ];

  /** A form cell was clicked: descend as that form (the panel closes so the world is in view). */
  function descendAs(formId) {
    const st = S(), ctl = game.controller;
    if (!st || !ctl || typeof ctl.descend !== 'function') return;
    if (st.god.form) { toast(game, `Ascend first (${keyOf(game, 'descend', 'F')}), then take another shape.`, 'info'); return; }
    let ok = false;
    try { ok = ctl.descend(formId) !== false; } catch (err) { console.error('[hud] descend threw', err); }
    if (ok && S().god.form) ctx.panels.close('god');
  }

  function render(body) {
    body.textContent = '';
    const wrap = el('div.eoh-panel.eoh-godpanel');
    sections = SECS.map((s) => {
      const content = el('div.eoh-sec-body');
      const sec = el('section.eoh-sec.eoh-sec-' + s.id, s.title ? el('h4.eoh-sec-title', s.title) : null, content);
      wrap.appendChild(sec);
      return { def: s, content, sig: null };
    });
    wrap.addEventListener('click', (e) => {
      const fb = e.target.closest && e.target.closest('[data-form]');
      if (fb) { descendAs(fb.dataset.form); return; }
      const b = e.target.closest && e.target.closest('[data-aspect]');
      if (!b || b.disabled) return;
      let r = null;
      try { r = game.sim.buyAspect(b.dataset.aspect); } catch (err) { console.error('[hud] buyAspect threw', err); }
      if (r && r.ok === false) toast(game, r.reason || 'That aspect cannot be taken now.', 'warn');
      update(body);
    });
    body.appendChild(wrap);
    update(body);
  }
  function update() {
    const st = S();
    if (!st || !sections) return;
    const g = st.god;
    for (const s of sections) {
      let sig = '';
      try { sig = s.def.sig(g); } catch { sig = 'x'; }
      if (sig === s.sig) continue;
      s.sig = sig;
      s.content.innerHTML = s.def.html(g);
    }
  }
  ctx.panels.register('god', { title: 'Your Godhood', icon: 'ui:god', side: 'left', wide: true, render, update: throttle(update, 250), onClose: () => { sections = null; } });
}
