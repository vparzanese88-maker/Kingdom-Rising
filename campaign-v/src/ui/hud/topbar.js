// TOP BAR — city & age, resources, civic meters, calendar, weather, time controls and panel toggles. Owner: hud.
import { AGES, TIME, RESOURCES } from '../../sim/data/ages.js';
import { PEOPLE_BY_ID } from '../../sim/data/peoples.js';
import { icon } from '../icons.js';
import { el, ico, esc, fmt, fmtSigned, num, clamp, setText, setHTML, setClass, setAttr, setFill, setStyle, show, tipHtml, keyOf, setting } from './util.js';
import { METERS, RES_TIP, WEATHER_NAME, SEASON_NAME } from './text.js';
import { ageChecklist, dayPhaseWord } from './civinfo.js';

const SAMPLE_EVERY = 4;     // sim-seconds between resource samples
const SAMPLE_WINDOW = 120;  // trend is measured over (up to) one day
const TREND_MIN_SPAN = 30; // sim-seconds of history before a rate is quoted as a number
const SPEEDS = TIME.SPEEDS.filter((s) => s > 0);
/** The meters that fold into one chip when the bar is short of room (Devotion and Dread always stay in view). */
export const SECONDARY_METERS = ['hubris', 'happiness', 'health'];

/** Frame-rate label: whole numbers from 10 fps up, one decimal below (never '0 fps' while frames still come). */
export function fpsLabel(fps) {
  const f = num(fps);
  if (!(f > 0)) return '0 fps';
  return (f < 10 ? (Math.round(f * 10) / 10).toFixed(1) : String(Math.round(f))) + ' fps';
}

export function createTopBar(ctx) {
  const { game } = ctx;
  const S = () => game.state;

  // ── left: city and age ────────────────────────────────────────────────────────────────────────
  const numeral = el('span.eoh-age-numeral');
  const medal = el('button.eoh-age-medal', { type: 'button', 'aria-label': 'Age and what the next age requires', onclick: () => ctx.panels.toggle('civ') }, numeral);
  const city = el('span.eoh-city');
  const people = el('span.eoh-people');
  const ageName = el('span.eoh-age-name');
  const travel = el('span.eoh-travel');
  const ageFill = el('span.eoh-bar-fill');
  const ageBar = el('div.eoh-bar.eoh-age-bar', { role: 'progressbar', 'aria-label': 'Progress toward the next age', 'aria-valuemin': '0', 'aria-valuemax': '100' }, ageFill);
  const left = el('div.eoh-top-left',
    medal,
    el('div.eoh-cityblock', el('div.eoh-cityline', city, people), el('div.eoh-ageline', ageName, travel), ageBar));
  ctx.tip(medal, ageTip);
  ctx.tip(ageBar, ageTip);
  ctx.tip(travel, () => { const a = AGES[clamp(num(S().civ.travel) | 0, 0, AGES.length - 1)]; return tipHtml('Travel: ' + esc(a.travel), '', esc(a.travelDesc)); });

  function ageTip() {
    const st = S();
    const c = ageChecklist(st);
    if (c.final) return tipHtml(esc(c.cur.name), 'The final age', esc(c.cur.blurb));
    const rows = c.items.map((it) => {
      const amount = it.kind === 'building' ? (it.ok ? 'built' : it.have > 0 ? `${Math.round(it.have * 100)}% raised` : 'not yet built') : `${fmt(it.have)} / ${fmt(it.need)}`;
      return `<div class="eoh-check ${it.ok ? 'ok' : 'no'}">${icon(it.ok ? 'ui:check' : 'ui:minus', 13)}<span>${esc(it.label)}${it.eased ? ` <i class="eoh-dim" title="The age asked for ${fmt(it.full)}; a city that has all else waits a while, then fewer will do">(eased from ${fmt(it.full)})</i>` : ''}</span><b>${amount}</b></div>`;
    }).join('');
    return tipHtml(esc(c.cur.name), esc(c.cur.blurb), `<div class="eoh-tt-head">To enter the ${esc(c.next.name)}</div>${rows}<div class="eoh-tt-note">Unlocks travel: ${esc(c.next.travel)}</div>`);
  }

  // ── middle: resources, population, meters ─────────────────────────────────────────────────────
  const resRow = el('div.eoh-res-row', { role: 'list', 'aria-label': 'Stores' });
  const res = {};
  for (const r of RESOURCES) {
    const val = el('span.eoh-res-val', '0');
    const trend = el('span.eoh-res-trend', { 'aria-hidden': 'true' });
    const chip = el('div.eoh-res', { role: 'listitem', tabindex: '0', dataset: { res: r.id } }, ico('res:' + r.id, 18), val, trend);
    res[r.id] = { chip, val, trend, samples: [], rate: 0, span: 0, name: r.name, warn: '' };
    resRow.appendChild(chip);
    ctx.tip(chip, () => resTip(r.id));
  }
  const popVal = el('span.eoh-res-val', '0');
  const popChip = el('div.eoh-res.eoh-pop', { role: 'listitem', tabindex: '0' }, ico('meter:pop', 18), popVal);
  resRow.appendChild(el('span.eoh-sep'));
  resRow.appendChild(popChip);
  ctx.tip(popChip, popTip);

  const meterRow = el('div.eoh-meter-row', { role: 'list', 'aria-label': 'The mood of the people' });
  const meters = {};
  for (const m of METERS) {
    const val = el('span.eoh-meter-val', '0');
    const fill = el('span.eoh-bar-fill');
    const node = el('div.eoh-meter', { role: 'listitem', tabindex: '0', dataset: { meter: m.id } },
      ico('meter:' + m.id, 18),
      el('div.eoh-meter-body', el('div.eoh-meter-head', el('span.eoh-meter-name', m.name), val), el('div.eoh-bar.eoh-meter-bar', fill)));
    meters[m.id] = { node, val, fill };
    meterRow.appendChild(node);
    ctx.tip(node, () => tipHtml(`${esc(m.name)}: ${Math.round(num(S().civ.stats[m.id]))} / 100`, '', esc(m.tip)));
  }
  // When the window is short of room for the chosen size (hud.css, data-shed c4) the secondary meters fold into this
  // one chip; its tooltip lists them, and it carries the warning when one of them is at a bad level.
  const SECONDARY = METERS.filter((m) => SECONDARY_METERS.includes(m.id));
  const moreVal = el('span.eoh-meter-val', String(SECONDARY.length));
  const moreChip = el('div.eoh-meter.eoh-meter-more', { role: 'listitem', tabindex: '0', 'aria-label': SECONDARY.map((m) => m.name).join(', ') }, ico('ui:plus', 14), moreVal);
  meterRow.appendChild(moreChip);
  ctx.tip(moreChip, () => {
    const st = S().civ.stats;
    const rows = SECONDARY.map((m) => `<div class="eoh-tt-row"><span>${icon('meter:' + m.id, 13)} ${esc(m.name)}</span><b>${Math.round(num(st[m.id]))} / 100</b></div>`).join('');
    return tipHtml(SECONDARY.map((m) => esc(m.name)).join(', '), 'The mood of the people', rows + '<div class="eoh-tt-note">A larger window, or a smaller interface or text size, shows them in the bar again.</div>');
  });
  const mid = el('div.eoh-top-mid', resRow, meterRow);

  function resTip(id) {
    const st = S(), r = res[id], v = num(st.civ.res[id]);
    let body = esc(RES_TIP[id] || '');
    body += `<div class="eoh-tt-row"><span>In store</span><b>${Math.floor(v).toLocaleString('en')}</b></div>`;
    // a per-day figure only once there is a fair stretch of time behind it; before that, just the direction
    body += `<div class="eoh-tt-row"><span>Change</span><b>${Math.abs(r.rate) < 0.05 ? 'steady' : r.span >= TREND_MIN_SPAN ? fmtSigned(r.rate, 1) + ' per day' : r.rate > 0 ? 'rising' : 'falling'}</b></div>`;
    if (id === 'food') {
      body += `<div class="eoh-tt-row"><span>Storage</span><b>${fmt(num(st.civ.storage))}</b></div>`;
      if (r.warn === 'full') body += '<div class="eoh-tt-warn">' + icon('ui:warning', 13) + ' The stores are full: more food will spoil. They need granaries.</div>';
      if (r.warn === 'low') body += '<div class="eoh-tt-warn">' + icon('ui:warning', 13) + ' The stores are nearly empty. Hunger is coming.</div>';
    }
    return tipHtml(esc(r.name), '', body);
  }
  function popTip() {
    const s = S().civ.stats;
    const row = (a, b) => `<div class="eoh-tt-row"><span>${a}</span><b>${b}</b></div>`;
    let body = row('People', fmt(num(s.pop))) + row('Housing', fmt(num(s.housing))) + row('Adults / children', `${fmt(num(s.adults))} / ${fmt(num(s.children))}`)
      + row('Soldiers', fmt(num(s.soldiers))) + row('Sick', fmt(num(s.sick))) + row('Births / deaths', `${fmt(num(s.births))} / ${fmt(num(s.deaths))}`) + row('Greatest number', fmt(num(s.peakPop)));
    if (num(s.pop) > num(s.housing)) body += '<div class="eoh-tt-warn">' + icon('ui:warning', 13) + ' Some sleep without a roof. They need more homes.</div>';
    return tipHtml('People and homes', '', body);
  }

  // ── right: calendar, weather, time controls, panel toggles ────────────────────────────────────
  const dialSpin = el('span.eoh-dial-spin', { html: '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><circle class="eoh-dial-sun" cx="14" cy="24" r="3.4"/><path class="eoh-dial-moon" d="M15.6 1.2a3.4 3.4 0 1 0 1.6 5.8 2.9 2.9 0 0 1-1.6-5.8Z"/></svg>' });
  const dial = el('div.eoh-dial', { tabindex: '0', role: 'img', 'aria-label': 'Time of day' }, dialSpin, el('span.eoh-dial-ground'));
  const dateText = el('span.eoh-date');
  const weatherIcon = el('span.eoh-ico.eoh-weather-ico', { 'aria-hidden': 'true' });
  const weatherName = el('span.eoh-weather-name');
  const weather = el('div.eoh-weather', { tabindex: '0' }, weatherIcon, weatherName);
  const fpsEl = el('span.eoh-fps', { hidden: true });
  const dateRow = el('div.eoh-date-row', dial, dateText, el('span.eoh-sep'), weather, fpsEl);
  ctx.tip(dial, dateTip); ctx.tip(dateText, dateTip);
  ctx.tip(weather, weatherTip);

  function dateTip() {
    const t = S().time;
    const dayOfYear = (num(t.day) % TIME.DAYS_PER_YEAR) + 1;
    // the calendar is the god's own count of years (a year every 8 days); mortals keep theirs, so a mortal of 40
    // in Divine Year 3 is no contradiction (see sim/civ/people.js on ageing)
    const lock = t.seasonLock !== null && t.seasonLock !== undefined ? 'The season is held fast by divine will. ' : '';
    return tipHtml(`Divine Year ${num(t.year, 1)}, ${SEASON_NAME[t.season] || ''}`, `${dayPhaseWord(t.dayPhase)} · day ${dayOfYear} of ${TIME.DAYS_PER_YEAR}`,
      lock + 'Your count of years: two days to a season, four seasons to a year. Mortals keep their own count, and a long mortal life spans some twenty of your years.');
  }
  function weatherTip() {
    const w = S().weather;
    const row = (a, b) => `<div class="eoh-tt-row"><span>${a}</span><b>${b}</b></div>`;
    let body = row('Air', `${Math.round(num(w.temp))} °C`) + row('Wind', `${Math.round(num(w.wind))} m/s`) + row('Cloud', `${Math.round(num(w.cloud) * 100)}%`);
    if (num(w.drought) > 0.05) body += row('Drought', `${Math.round(w.drought * 100)}%`);
    if (num(w.snowCover) > 0.05) body += row('Snow on the ground', `${Math.round(w.snowCover * 100)}%`);
    if (w.forced) body += '<div class="eoh-tt-note">This weather is your doing' + (Number.isFinite(w.forced.until) ? '; it will pass.' : ' and will stay until you change it.') + '</div>';
    return tipHtml(esc(WEATHER_NAME[w.kind] || w.kind), '', body);
  }

  const pauseBtn = el('button.eoh-btn.eoh-speed.eoh-pause', { type: 'button', 'aria-label': 'Pause', onclick: () => { if (game.togglePause) game.togglePause(); } }, ico('ui:pause', 14));
  ctx.tip(pauseBtn, () => tipHtml(game.paused ? 'Resume time' : 'Pause time', `Key: ${esc(keyOf(game, 'pause', 'Space'))}`, 'The world stops; your powers do not.'));
  const speedBtns = SPEEDS.map((s) => {
    const b = el('button.eoh-btn.eoh-speed', { type: 'button', 'aria-label': `Speed ${s} times`, onclick: () => { if (game.setPaused) game.setPaused(false); if (game.setSpeed) game.setSpeed(s); } }, el('span.eoh-speed-n', s + '×'));
    ctx.tip(b, () => tipHtml(s === 1 ? 'Normal speed' : `${s}× speed`, `Slower / faster: ${esc(keyOf(game, 'slower', ','))} ${esc(keyOf(game, 'faster', '.'))}`, ''));
    return { s, b };
  });
  const speedGroup = el('div.eoh-speeds', { role: 'group', 'aria-label': 'Flow of time' }, pauseBtn, speedBtns.map((x) => x.b));

  const toggles = [
    { name: 'god', icon: 'ui:god', label: 'Your godhood', action: 'panelGod', key: 'G' },
    { name: 'civ', icon: 'ui:civ', label: 'Civilization', action: 'panelCiv', key: 'C' },
    { name: 'codex', icon: 'ui:codex', label: 'Codex of powers', action: 'codex', key: 'Tab' },
    { name: 'build', icon: 'ui:building', label: 'Divine Plans: build', action: 'buildPalette', key: 'B', desc: 'Ordain buildings for the city to build, or raise them at once by divine will; lay roads.' },
    { name: 'council', icon: 'cat:civic', label: 'The Council', action: 'panelCouncil', key: 'K', desc: 'What the city wants, and how much weight it gives each of its concerns.' },
    { name: 'chronicle', icon: 'ui:chronicle', label: 'Chronicle', action: 'panelChronicle', key: 'J' },
    { name: 'prayers', icon: 'ui:prayer', label: 'Prayers', action: 'panelPrayers', key: 'P' },
    { name: 'map', icon: 'ui:map', label: 'Map', action: 'panelMap', key: 'M' },
  ];
  for (const t of toggles) {
    t.btn = el('button.eoh-btn.eoh-toggle', { type: 'button', 'aria-label': t.label, 'aria-pressed': 'false', onclick: () => ctx.hud.toggle(t.name) }, ico(t.icon, 17));
    ctx.tip(t.btn, () => tipHtml(esc(t.label), `Key: ${esc(keyOf(game, t.action, t.key))}`, t.desc ? esc(t.desc) : ''));
  }
  const menuBtn = el('button.eoh-btn.eoh-toggle.eoh-menu', { type: 'button', 'aria-label': 'Menu', onclick: openMenu }, ico('ui:menu', 17));
  ctx.tip(menuBtn, () => tipHtml('Menu', `Key: ${esc(keyOf(game, 'cancel', 'Esc'))}`, 'Save, load, settings, leave.'));
  function openMenu() {
    const ui = game.ui;
    if (ui && ui.openPauseMenu) ui.openPauseMenu();
    else if (ui && ui.menus && ui.menus.openPause) ui.menus.openPause();
    else if (game.togglePause) game.togglePause();
  }
  const ctlRow = el('div.eoh-ctl-row', speedGroup, el('div.eoh-toggles', { role: 'group', 'aria-label': 'Panels' }, toggles.map((t) => t.btn), menuBtn));
  const right = el('div.eoh-top-right', dateRow, ctlRow);

  const node = el('div.eoh-top', { role: 'toolbar', 'aria-label': 'City, stores and time' }, left, mid, right);

  // ── updating ──────────────────────────────────────────────────────────────────────────────────
  let lastSampleT = -1e9;
  function sample(st) {
    const t = num(st.time.t);
    if (t < lastSampleT) { for (const id in res) res[id].samples.length = 0; lastSampleT = -1e9; } // time went backwards: a different run
    if (t - lastSampleT < SAMPLE_EVERY) return;
    lastSampleT = t;
    for (const id in res) {
      const r = res[id], v = num(st.civ.res[id]);
      r.samples.push(t, v);
      while (r.samples.length > 2 && t - r.samples[0] > SAMPLE_WINDOW) r.samples.splice(0, 2);
      const dt = t - r.samples[0];
      r.rate = dt >= SAMPLE_EVERY ? ((v - r.samples[1]) / dt) * TIME.DAY_SECONDS : 0;
      r.span = dt;
    }
  }

  function tick() {
    const st = S();
    if (!st) return;
    const civ = st.civ, stats = civ.stats;
    // city & age
    const pdef = PEOPLE_BY_ID[civ.peopleId];
    setText(city, civ.name || (pdef ? pdef.cityNames[0] : 'The Settlement'));
    const D = civ.alive !== false && st.living && st.living.deaths;
    const held = !!(D && D.held);
    setText(people, (pdef ? pdef.name : '') + (held ? (D.heldStone ? ' · held in stone' : ' · held in other shapes') : ''));
    setClass(node, 'eoh-civ-held', held);
    const age = AGES[clamp(num(civ.age) | 0, 0, AGES.length - 1)];
    setText(numeral, age.numeral);
    setText(ageName, age.name);
    const tr = AGES[clamp(num(civ.travel) | 0, 0, AGES.length - 1)];
    setText(travel, tr.travel);
    const chk = ageChecklist(st);
    setFill(ageFill, chk.frac);
    setAttr(ageBar, 'aria-valuenow', Math.round(chk.frac * 100));
    setClass(node, 'eoh-civ-dead', civ.alive === false);

    // resources
    sample(st);
    for (const id in res) {
      const r = res[id], v = num(civ.res[id]);
      setText(r.val, fmt(Math.floor(v)));
      const dir = r.rate > 0.5 ? 'up' : r.rate < -0.5 ? 'down' : 'flat';
      if (r.dir !== dir) { r.dir = dir; r.trend.className = 'eoh-res-trend ' + dir; r.trend.textContent = dir === 'up' ? '▲' : dir === 'down' ? '▼' : '–'; }
      let warn = '';
      if (id === 'food') {
        const cap = num(civ.storage);
        if (cap > 0 && v >= cap * 0.97) warn = 'full';
        else if (num(stats.pop) > 0 && (v < num(stats.pop) * 0.5 || (r.rate < -0.5 && v / -r.rate < 1.5))) warn = 'low';
      }
      if (r.warn !== warn) { r.warn = warn; setClass(r.chip, 'warn', !!warn); setAttr(r.chip, 'data-warn', warn || null); }
      setAttr(r.chip, 'aria-label', `${r.name}: ${Math.floor(v)}${dir === 'up' ? ', rising' : dir === 'down' ? ', falling' : ''}${warn === 'full' ? ', stores full' : warn === 'low' ? ', running out' : ''}`);
    }
    const pop = num(stats.pop), housing = num(stats.housing);
    setText(popVal, `${fmt(pop)} / ${fmt(housing)}`);
    setClass(popChip, 'warn', pop > housing);
    setAttr(popChip, 'aria-label', `People ${pop}, housing ${housing}`);

    // meters
    for (const m of METERS) {
      const w = meters[m.id], v = clamp(num(stats[m.id]), 0, 100);
      setText(w.val, Math.round(v));
      setFill(w.fill, v / 100);
      setAttr(w.node, 'aria-label', `${m.name} ${Math.round(v)} of 100`);
      const level = (m.id === 'fear' || m.id === 'hubris') ? (v >= 70 ? 'high' : '') : (v <= 25 ? 'low' : '');
      setAttr(w.node, 'data-level', level || null);
    }
    let moreLevel = null;
    for (const m of SECONDARY) if (meters[m.id].node.getAttribute('data-level')) moreLevel = 'high';
    setAttr(moreChip, 'data-level', moreLevel);
    setAttr(moreChip, 'aria-label', SECONDARY.map((m) => `${m.name} ${Math.round(clamp(num(stats[m.id]), 0, 100))}`).join(', '));

    // calendar & weather
    const T = st.time;
    setText(dateText, `Divine Year ${num(T.year, 1)} · ${SEASON_NAME[T.season] || ''}`);
    const deg = Math.round((((num(T.dayPhase) % 1) + 1) % 1) * 360);
    setStyle(dialSpin, 'transform', `rotate(${deg}deg)`);
    const night = T.dayPhase < 0.23 || T.dayPhase > 0.77;
    setClass(dial, 'night', night);
    const wk = st.weather.kind;
    if (weatherIcon.__k !== wk) { weatherIcon.__k = wk; weatherIcon.innerHTML = icon('weather:' + wk, 18); }
    setText(weatherName, WEATHER_NAME[wk] || wk);
    setClass(weather, 'forced', !!st.weather.forced);

    // time controls
    const paused = !!game.paused;
    setClass(pauseBtn, 'on', paused);
    setAttr(pauseBtn, 'aria-pressed', paused ? 'true' : 'false');
    if (pauseBtn.__p !== paused) { pauseBtn.__p = paused; setHTML(pauseBtn.firstChild, icon(paused ? 'ui:play' : 'ui:pause', 14)); setAttr(pauseBtn, 'aria-label', paused ? 'Resume' : 'Pause'); }
    for (const x of speedBtns) { const on = game.speed === x.s; setClass(x.b, 'on', on && !paused); setClass(x.b, 'held', on && paused); setAttr(x.b, 'aria-pressed', on ? 'true' : 'false'); }

    // panel toggles
    for (const t of toggles) {
      const pressed = ctx.hud.isOpen(t.name);
      setClass(t.btn, 'on', pressed);
      setAttr(t.btn, 'aria-pressed', pressed ? 'true' : 'false');
      if (t.name === 'chronicle') show(t.btn, ctx.hud.has('chronicle'));
    }

    // fps: while the HUD is up it shows the frame rate here (hud.css hides ui-core's corner counter, which would sit
    // on the hotbar); a slow machine gets one decimal, so 0.6 fps does not read '0 fps'
    const wantFps = !!setting(game, 'showFps', false);
    show(fpsEl, wantFps);
    if (wantFps) setText(fpsEl, fpsLabel(game.fps));
  }

  ctx.on('game:paused', tick);
  ctx.on('game:speed', tick);

  return {
    el: node, tick,
    reset() { for (const id in res) { res[id].samples.length = 0; res[id].rate = 0; res[id].span = 0; } lastSampleT = -1e9; tick(); },
  };
}
