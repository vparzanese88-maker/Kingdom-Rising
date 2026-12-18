// FLOATING FEEDBACK — experience numbers rising from the deed, a cast's note ('No one here needed healing') where it
// fell, the toast of a mark of renown, level-up and unlock banners (queued, never
// stacked), an age-advance banner when the story UI is absent, the tips box, a captions line when ui-core does
// not provide one, and the readout shown while the god walks the world as an animal. Owner: hud.
import { POWER_BY_ID } from '../../sim/data/powers.js';
import { FORM_BY_ID } from '../../sim/data/forms.js';
import { CREATURE_BY_ID } from '../../sim/data/creatures.js';
import { AGES } from '../../sim/data/ages.js';
import { heightAt } from '../../sim/world.js';
import { icon } from '../icons.js';
import { impactCaption } from '../services/captions.js';
import { el, ico, esc, num, clamp, setText, setHTML, show, keyOf, setting, surfaceY, toast } from './util.js';
import { TRACK_NAME, DOMAIN_BY_ID, formKicker } from './text.js';
import { keyedTip } from '../../sim/story/tips.js';

const MERGE_WINDOW = 700;   // ms: gains of the same track this close together become one number
const MAX_FLOATS = 14;

export function createFeedback(ctx) {
  const { game } = ctx;
  const S = () => game.state;

  // ── XP floats ─────────────────────────────────────────────────────────────────────────────────
  const floatLayer = el('div.eoh-floats', { 'aria-hidden': 'true' });
  /** live floats: {track, amount, born, node, text, sx, sy} */
  const floats = [];
  function screenPos(x, z) {
    const eng = game.engine;
    if (!eng || typeof eng.worldToScreen !== 'function' || !Number.isFinite(x) || !Number.isFinite(z)) return null;
    try {
      const p = eng.worldToScreen(x, surfaceY(S(), x, z) + 6, z);
      if (!p || p.visible === false || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
      const r = ctx.root.getBoundingClientRect();
      const sx = p.x - r.left, sy = p.y - r.top;
      if (sx < 20 || sy < 70 || sx > r.width - 20 || sy > r.height - 130) return null;
      return { x: sx, y: sy };
    } catch { return null; }
  }
  function onXp(e) {
    if (!e || !Number.isFinite(e.amount) || e.amount <= 0 || !ctx.visible()) return;
    const track = TRACK_NAME[e.track] ? e.track : 'wonder';
    const now = performance.now();
    const pos = screenPos(e.x, e.z);
    // merge with a recent float of the same track that sits close by (or that is also unplaced)
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      if (f.track !== track || now - f.born > MERGE_WINDOW) continue;
      if ((pos && f.placed && Math.hypot(pos.x - f.sx, pos.y - f.sy) < 90) || (!pos && !f.placed)) {
        f.amount += e.amount;
        f.text.textContent = `+${Math.round(f.amount)} ${TRACK_NAME[track]}`;
        return;
      }
    }
    while (floats.length >= MAX_FLOATS) { const old = floats.shift(); old.node.remove(); }
    const text = el('span', `+${Math.max(1, Math.round(e.amount))} ${TRACK_NAME[track]}`);
    const node = el('div.eoh-float.eoh-track-' + track, ico('track:' + track, 15), text);
    // gains with no place in the world rise from the lower middle of the view, staggered so they do not pile up
    const r = ctx.root.getBoundingClientRect();
    let unplaced = 0;
    for (let i = 0; i < floats.length; i++) if (!floats[i].placed) unplaced++;
    const sx = pos ? pos.x : r.width / 2 + ((unplaced % 3) - 1) * 120, sy = pos ? pos.y : r.height * 0.64 - (unplaced % 4) * 24;
    node.style.left = Math.round(sx) + 'px';
    node.style.top = Math.round(sy) + 'px';
    const f = { track, amount: e.amount, born: now, node, text, sx, sy, placed: !!pos };
    floats.push(f);
    floatLayer.appendChild(node);
    setTimeout(() => { node.remove(); const i = floats.indexOf(f); if (i >= 0) floats.splice(i, 1); }, 1900);
  }
  ctx.on('god:xp', onXp);

  // ── cast notes: a cast that touched no one says so where it fell ('No one here needed healing') ────────────
  let noteLast = '', noteAt = 0;
  function onCastNote(e) {
    if (!e || !e.note || !ctx.visible()) return;
    const now = performance.now();
    if (e.note === noteLast && now - noteAt < 2500) return;   // a held channel or a rapid repeat says it once
    noteLast = e.note; noteAt = now;
    const pos = screenPos(e.x, e.z), r = ctx.root.getBoundingClientRect();
    const node = el('div.eoh-float.eoh-float-note', { role: 'status' }, el('span', String(e.note)));
    node.style.left = Math.round(pos ? pos.x : r.width / 2) + 'px';
    node.style.top = Math.round(pos ? pos.y - 26 : r.height * 0.6) + 'px';
    floatLayer.appendChild(node);
    setTimeout(() => node.remove(), 3000);
  }
  ctx.on('power:cast', onCastNote);

  // ── renown: past level 30 every mark is told (and the god plate carries the title) ──────────────────────
  ctx.on('god:renown', (e) => {
    if (!e || !ctx.visible()) return;
    const n = num(e.renown) | 0;
    toast(game, `A mark of renown${n > 1 ? ` (${n})` : ''}: you are ${e.title || 'renowned'}.${e.point ? ' One more aspect point is yours.' : ''}`, 'divine');
  });

  // ── banners (level-up, unlocks, new age): one at a time ───────────────────────────────────────
  const banner = el('div.eoh-banner', { hidden: true, role: 'status', 'aria-live': 'polite' });
  const queue = [];
  let showing = null, bannerTimer = 0, deferSince = 0;
  const storyAsk = (fn) => { try { const su = (game.ui && game.ui.story) || (ctx.ui && ctx.ui.story); return !!(su && typeof su[fn] === 'function' && su[fn]()); } catch { return false; } };
  const TITLE_WAIT_MS = 15000;
  function nextBanner() {
    clearTimeout(bannerTimer);
    // an age title card holds the middle of the view: the banner waits for it to leave (at most TITLE_WAIT_MS)
    // instead of covering it; the story UI in turn holds a new title card while a banner is on screen
    if (queue.length && storyAsk('titleVisible')) {
      const now = performance.now();
      if (!deferSince) deferSince = now;
      if (now - deferSince < TITLE_WAIT_MS) {
        if (showing) { showing = null; banner.hidden = true; banner.className = 'eoh-banner'; }
        bannerTimer = setTimeout(nextBanner, 400);
        return;
      }
    }
    deferSince = 0;
    showing = queue.shift() || null;
    if (!showing) { banner.hidden = true; banner.className = 'eoh-banner'; return; }
    // while a story narration card (bottom centre) is up, the banner keeps to a compact strip under the top bar so
    // the two never sit over the middle of the view together
    const story = storyAsk('narrationVisible');
    banner.className = 'eoh-banner eoh-banner-' + showing.kind + (story ? ' eoh-banner-high' : '');
    banner.innerHTML = showing.html;
    banner.appendChild(dismissBtn);
    banner.hidden = false;
    held = false;
    // restart the entrance animation
    void banner.offsetWidth;
    banner.classList.add('in');
    seeThrough();
    holdFor(queue.length > 2 ? 1500 : showing.ms || 2800);
  }
  function holdFor(ms) {
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { if (held) return; banner.classList.remove('in'); banner.classList.add('out'); bannerTimer = setTimeout(nextBanner, 320); }, ms);
  }
  function enqueue(b) { if (!ctx.visible()) return; if (queue.length > 6) queue.splice(0, queue.length - 6); queue.push(b); if (!showing) nextBanner(); }
  // A banner never takes a click meant for the world (feedback.css: the card lets the pointer through, like the story's
  // narration cards): only its small Dismiss button catches the pointer, and hovering that holds the banner. While
  // the cursor passes over the card it turns almost transparent, so a power can be aimed through it.
  let held = false, px = -1, py = -1;
  const dismissBtn = el('button.eoh-banner-x', { type: 'button', 'aria-label': 'Dismiss', title: 'Dismiss (it also leaves by itself)', onclick: (e) => { e.stopPropagation(); held = false; clearTimeout(bannerTimer); nextBanner(); } }, ico('ui:close', 11));
  dismissBtn.addEventListener('pointerenter', () => { held = true; clearTimeout(bannerTimer); seeThrough(); });
  dismissBtn.addEventListener('pointerleave', () => { if (!held) return; held = false; seeThrough(); if (showing) holdFor(1400); });
  function seeThrough() {
    if (banner.hidden || px < 0) { banner.classList.remove('eoh-through'); return; }
    const r = banner.getBoundingClientRect();
    banner.classList.toggle('eoh-through', !held && px >= r.left && px <= r.right && py >= r.top && py <= r.bottom);
  }
  const onMove = (e) => { px = e.clientX; py = e.clientY; if (showing) seeThrough(); };
  document.addEventListener('pointermove', onMove, { passive: true, capture: true });

  ctx.on('god:levelup', (e) => {
    const level = num(e && e.level, S() ? S().god.level : 1);
    enqueue({ kind: 'level', ms: 3000, html: `<div class="eoh-banner-ico">${icon('ui:god', 34)}</div><div class="eoh-banner-text"><span class="eoh-banner-kicker">Your power grows</span><b>Level ${level}</b><span class="eoh-banner-sub">An aspect point is yours to spend.</span></div>` });
  });
  // unlocks that arrive together (a level usually brings several) share one card
  let pendingUnlocks = [], unlockTimer = 0;
  function flushUnlocks() {
    unlockTimer = 0;
    const list = pendingUnlocks; pendingUnlocks = [];
    if (!list.length) return;
    const cells = list.slice(0, 6).map((u) => {
      if (u.powerId && POWER_BY_ID[u.powerId]) { const p = POWER_BY_ID[u.powerId], d = DOMAIN_BY_ID[p.domain]; return `<div class="eoh-unlock" style="--dc:${d ? d.color : '#d8b45a'}"><span class="eoh-unlock-ico">${icon('power:' + p.id, 30)}</span><b>${esc(p.name)}</b><span>${esc(d ? d.name : '')} power</span></div>`; }
      if (u.formId && FORM_BY_ID[u.formId]) { const f = FORM_BY_ID[u.formId]; return `<div class="eoh-unlock" style="--dc:#f0e6c8"><span class="eoh-unlock-ico">${icon('form:' + f.id, 30)}</span><b>${esc(f.name)}</b><span>Animal form</span></div>`; }
      return '';
    }).join('');
    if (!cells) return;
    const extra = list.length > 6 ? `<span class="eoh-banner-sub">and ${list.length - 6} more in the codex</span>` : '';
    enqueue({ kind: 'unlock', ms: 2600 + Math.min(1400, list.length * 300), html: `<div class="eoh-banner-text"><span class="eoh-banner-kicker">${list.length === 1 ? 'A new gift is yours' : 'New gifts are yours'}</span><div class="eoh-unlocks">${cells}</div>${extra}</div>` });
  }
  ctx.on('god:unlock', (e) => { if (!e || (!e.powerId && !e.formId)) return; pendingUnlocks.push(e); if (!unlockTimer) unlockTimer = setTimeout(flushUnlocks, 180); });
  ctx.on('age:advanced', (e) => {
    if ((ctx.ui && ctx.ui.story) || (game.ui && game.ui.story)) return; // the story UI announces ages with its own ceremony
    const def = (e && e.def) || AGES[clamp(num(e && e.age) | 0, 0, AGES.length - 1)];
    enqueue({ kind: 'age', ms: 4200, html: `<div class="eoh-banner-ico eoh-banner-numeral">${esc(def.numeral)}</div><div class="eoh-banner-text"><span class="eoh-banner-kicker">A new age dawns</span><b>${esc(def.name)}</b><span class="eoh-banner-sub">${esc(def.blurb)}</span></div>` });
  });

  // ── tips ──────────────────────────────────────────────────────────────────────────────────────
  const tipTitle = el('span', 'A thought');
  const tipText = el('p.eoh-tipbox-text');
  const tipBox = el('aside.eoh-tipbox', { hidden: true, 'aria-label': 'Tip' },
    el('div.eoh-tipbox-head', ico('ui:tip', 16), tipTitle,
      el('button.eoh-btn.eoh-tipbox-x', { type: 'button', 'aria-label': 'Dismiss tip', onclick: () => hideTip(true) }, ico('ui:close', 12))),
    tipText,
    el('button.eoh-link.eoh-tipbox-off', { type: 'button', onclick: () => { try { if (game.settings && game.settings.set) game.settings.set('showTips', false); } catch { /* optional */ } hideTip(true); } }, 'No more tips'));
  const seenTips = new Set();
  let tipTimer = 0, tipId = null;
  function hideTip(dismissed) { clearTimeout(tipTimer); if (dismissed && tipId !== null) seenTips.add(tipId); tipId = null; tipBox.hidden = true; }
  ctx.on('tip', (e) => {
    if (!e || !e.text || !ctx.visible() || setting(game, 'showTips', true) === false) return;
    if (e.id !== undefined && seenTips.has(e.id)) return;
    tipId = e.id !== undefined ? e.id : null;
    setText(tipTitle, e.title || 'A thought');
    // a tip that names keys carries its template: fill it with the player's own bindings, not the defaults
    let text = e.text;
    if (e.template && game.input && typeof game.input.bindingLabel === 'function') {
      try { text = keyedTip(e.template, (a) => game.input.bindingLabel(a)); } catch { text = e.text; }
    }
    setText(tipText, text);
    tipBox.hidden = false;
    tipBox.classList.remove('in'); void tipBox.offsetWidth; tipBox.classList.add('in');
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => hideTip(false), 22000);
  });
  ctx.on('settings:changed', (e) => { if (e && e.key === 'showTips' && !e.value) hideTip(false); });

  // ── captions (only when ui-core has no caption service of its own) ────────────────────────────
  const caption = el('div.eoh-caption', { hidden: true, 'aria-live': 'off' });
  let capTimer = 0, capLast = '', capAt = 0;
  function say(text) {
    if (!text || !setting(game, 'captions', false) || !ctx.visible()) return;
    const now = performance.now();
    if (text === capLast && now - capAt < 1500) return;
    capLast = text; capAt = now;
    setText(caption, '[ ' + text + ' ]');
    caption.hidden = false;
    clearTimeout(capTimer);
    capTimer = setTimeout(() => { caption.hidden = true; }, 2600);
  }
  if (!(ctx.ui && typeof ctx.ui.caption === 'function')) {
    ctx.on('lightning', (p) => say(p && p.big ? 'a tremendous thunderclap' : 'thunder cracks'));
    ctx.on('impact', (p) => { const text = impactCaption(p); if (text) say(text); });
    ctx.on('prayer:new', () => say('a prayer rises: a soft chime'));
    ctx.on('age:advanced', () => say('a triumphant fanfare'));
    ctx.on('civ:died', () => say('silence, then a single mourning horn'));
  }

  // ── descended-form readout ────────────────────────────────────────────────────────────────────
  const formIcon = el('span.eoh-formhud-ico', { 'aria-hidden': 'true' });
  const formName = el('b.eoh-formhud-name');
  const formKick = el('span.eoh-formhud-kicker', 'You walk among them');
  const formAct = el('span.eoh-formhud-act');
  const formAsc = el('span.eoh-formhud-asc');
  const formAlt = el('span.eoh-formhud-num');
  const formAltLabel = el('i', 'Altitude');
  const formSpd = el('span.eoh-formhud-num');
  const formHud = el('div.eoh-formhud', { hidden: true, role: 'status' },
    formIcon, el('div.eoh-formhud-id', formName, formKick),
    el('div.eoh-formhud-keys', formAct, formAsc),
    el('div.eoh-formhud-read', el('span', formAltLabel, formAlt), el('span', el('i', 'Speed'), formSpd)));
  let formFor = '';
  function tickForm(st) {
    const f = st.god.form;
    show(formHud, !!f);
    if (!f) { formFor = ''; return; }
    const key = f.kind + ':' + f.type;
    if (formFor !== key) {
      formFor = key;
      const isCreature = f.kind === 'creature';
      const def = isCreature ? CREATURE_BY_ID[f.type] : FORM_BY_ID[f.type];
      formIcon.innerHTML = icon((isCreature ? 'creature:' : 'form:') + f.type, 30);
      setText(formName, def ? def.name : f.type);
      const act = !isCreature && def && def.action ? def.action : null;
      setHTML(formAct, `<kbd>${esc(keyOf(game, 'formAction', 'E'))}</kbd> ${esc(act ? act.name : isCreature ? 'Attack' : 'Act')}`);
      formAct.title = act ? act.desc : '';
      setHTML(formAsc, `<kbd>${esc(keyOf(game, 'descend', 'F'))}</kbd> to ascend`);
    }
    // height above whatever is beneath (land or sea), or depth below the waves for a body that is under them
    const sea = num(st.world.seaLevel);
    let land = 0;
    try { land = heightAt(st.world, f.x, f.z); } catch { land = 0; }
    const under = land < sea && num(f.y) < sea - 0.25;
    setText(formKick, formKicker(f.kind === 'creature' ? CREATURE_BY_ID[f.type] : FORM_BY_ID[f.type], f, under));
    setText(formAltLabel, under ? 'Depth' : 'Altitude');
    setText(formAlt, `${Math.max(0, Math.round(under ? sea - num(f.y) : num(f.y) - Math.max(land, sea)))} m`);
    const v = Math.hypot(num(f.vx), num(f.vy), num(f.vz));
    setText(formSpd, `${(v > 0.05 ? v : Math.abs(num(f.speed))).toFixed(1)} m/s`);
  }

  return {
    els: { floats: floatLayer, banner, tipBox, caption, formHud },
    tick() { const st = S(); if (st) tickForm(st); },
    reset() {
      for (const f of floats) f.node.remove();
      floats.length = 0; queue.length = 0; pendingUnlocks = [];
      clearTimeout(bannerTimer); clearTimeout(unlockTimer); unlockTimer = 0; showing = null; deferSince = 0; banner.hidden = true;
      hideTip(false); formFor = '';
    },
    bannerBusy() { return !!showing && !banner.hidden; },
    destroy() { clearTimeout(bannerTimer); clearTimeout(unlockTimer); clearTimeout(tipTimer); clearTimeout(capTimer); document.removeEventListener('pointermove', onMove, { capture: true }); },
  };
}
