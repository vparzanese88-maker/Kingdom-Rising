// NARRATION — everything the chronicler says without stopping the world:
//   · banners for beats without a choice and for the outcome of a long silence (top centre, under the top bar and
//     clear of toasts and the HUD's banner strip; one at a time, queued, on screen long enough to read). A card never
//     takes a click meant for the world: only its Dismiss button catches the pointer (hovering it holds the card), and
//     the card turns almost transparent while the cursor passes over it, so a power can be aimed through it.
//     When the world outruns the reader
//     (16×, a fast-forward) the backlog collapses (backlog.js): at most two cards wait, older ones go straight to the
//     Chronicle, and a card whose moment has long passed leaves at once. A card also waits while the HUD shows its
//     level-up / unlock banner, so the two never sit over the middle of the view together.
//   · age title cards ("II · AGE OF BRONZE": the chapter, the age blurb, the new way to travel). A title card waits
//     while the HUD shows a level-up / unlock banner, and the HUD holds its banners while a title card is up.
//   · tips (a small "counsel" card; only when no other module displays the 'tip' event)
//   · chips: "an omen awaits" and "the tale is told"
import { el, readingSeconds } from './dom.js';
import { emblem, medallion, divider } from './ornaments.js';
import { createBacklog } from './backlog.js';

const TONE_BY_KIND = { beat: 'gold', deed: 'wonder', finale: 'wrath', choice: 'gold', silence: 'quiet', path: 'gold', ending: 'gold' };
const KICKER = { beat: 'The Chronicle', deed: 'Your deed', finale: 'The Titan', silence: 'Your silence', path: 'The Chronicle', choice: 'Your answer' };

export function createNarration(S) {
  const { root } = S;
  const titleHost = el('div', { 'aria-live': 'polite' });
  const stack = el('div.eos-stack');
  const chipRow = el('div.eos-chip-row');
  const tipHost = el('div', { style: 'display:contents' });
  const bannerHost = el('div.eos-top', { role: 'status', 'aria-live': 'polite' });
  stack.append(chipRow, tipHost);
  root.append(titleHost, bannerHost, stack);

  // the cursor passing over a card makes it see-through (the card itself lets every click fall through to the world)
  let px = -1, py = -1;
  const overCard = (node) => { if (px < 0) return false; const r = node.getBoundingClientRect(); return px >= r.left && px <= r.right && py >= r.top && py <= r.bottom; };
  const onMove = (e) => { px = e.clientX; py = e.clientY; if (cur) bannerHost.classList.toggle('eos-through', !cur.hover && overCard(cur.node)); };
  document.addEventListener('pointermove', onMove, { passive: true, capture: true });
  // keep the card clear of what else lives under the top bar: toasts and the HUD's banner strip
  let placeT = 0;
  function place(rdt) {
    placeT -= rdt;
    if (placeT > 0) return;
    placeT = 0.2;
    const host = root.parentElement || document.body;
    let low = 0;
    for (const sel of ['.eoo-toasts', '.eoh-banner']) {
      for (const n of host.querySelectorAll(sel)) {
        if (n.hidden || !n.offsetParent || !n.childElementCount && !n.textContent) continue;
        const r = n.getBoundingClientRect();
        if (r.height > 2 && r.top < window.innerHeight * 0.45) low = Math.max(low, r.bottom);
      }
    }
    const prev = parseFloat(bannerHost.style.getPropertyValue('--eos-top-shift')) || 0;
    const natural = bannerHost.getBoundingClientRect().top - prev;      // where the card sits with nothing to avoid
    const shift = low ? Math.max(0, Math.round(low + 6 - natural)) : 0;
    if (Math.abs(prev - shift) > 1) bannerHost.style.setProperty('--eos-top-shift', shift + 'px');
  }

  // ── banners ──────────────────────────────────────────────────────────────────────────────────
  const backlog = createBacklog();
  const queue = backlog.queue;
  const simT = () => { const st = S.game && S.game.state; return st && st.time ? st.time.t : 0; };
  const hudBusy = () => { try { return !!(S.hudBannerBusy && S.hudBannerBusy()); } catch (e) { return false; } };
  let cur = null; // {node, timerEl, moreEl, left, total, shown, hover, t, unseen}

  // unseen: cards sent to the Chronicle without being shown since this card appeared (or just before it)
  function moreText(unseen) {
    const parts = [];
    if (queue.length) parts.push('+' + queue.length + ' more');
    if (unseen) parts.push(unseen + ' in the Chronicle');
    return parts.join(' · ');
  }
  function showNext() {
    if (cur || !queue.length || title || hudBusy()) return; // an age title card or a HUD banner has the stage
    const b = backlog.next(simT());
    if (!b) return;
    const unseen = backlog.takeDropped();
    const tone = b.tone || TONE_BY_KIND[b.kind] || 'gold';
    const timerEl = el('div.eos-banner-timer');
    const moreEl = el('span.eos-banner-more', { title: 'Earlier entries are kept in the Chronicle (J)' }, moreText(unseen));
    const closeBtn = el('button.eos-banner-dismiss', { type: 'button', title: 'Dismiss (hover to keep it a while longer; it also leaves by itself)' }, 'Dismiss');
    const node = el('div.eos-banner.tone-' + tone,
      el('div.eos-banner-emblem', { html: emblem(b.icon || 'eye', 30) }),
      el('div.eos-banner-kicker', (b.kicker || KICKER[b.kind] || 'The Chronicle') + (b.date ? ' · ' + b.date : '')),
      el('div.eos-banner-close', moreEl, closeBtn),
      el('h3.eos-banner-title', b.title || ''),
      b.answer ? el('p.eos-banner-answer', b.answer) : null,
      el('p.eos-banner-text', b.text || ''),
      timerEl);
    const total = b.seconds || readingSeconds((b.title || '') + ' ' + (b.text || ''));
    cur = { node, timerEl, moreEl, moreSig: moreEl.textContent, left: total, total, shown: 0, hover: false, t: b.t, unseen };
    const mine = cur;
    closeBtn.addEventListener('pointerenter', () => { mine.hover = true; bannerHost.classList.remove('eos-through'); });
    closeBtn.addEventListener('pointerleave', () => { mine.hover = false; });
    closeBtn.addEventListener('click', () => dismiss(mine));
    bannerHost.appendChild(node);
    bannerHost.classList.toggle('eos-through', overCard(node));
  }
  function dismiss(b) {
    if (!b || b.gone) return;
    b.gone = true;
    b.node.classList.add('eos-leaving');
    setTimeout(() => b.node.remove(), 420);
    if (cur === b) { cur = null; gap = queue.length ? 0.35 : 0.5; bannerHost.classList.remove('eos-through'); }
  }
  let gap = 0;

  // ── title card ─────────────────────────────────────────────────────────────────────────────
  let title = null; // {node, left, shown, t}
  // a title card that arrives while the HUD shows a level-up / unlock banner waits for it (at most TITLE_WAIT s), so
  // the two never cover the middle of the view together
  let pendingTitle = null; // {beat, t, waited}
  const TITLE_WAIT = 12;
  function queueTitle(beat) {
    if (hudBusy()) { pendingTitle = { beat, t: simT(), waited: 0 }; return; }
    pendingTitle = null;
    showTitle(beat);
  }
  function showTitle(beat, t) {
    hideTitle(true);
    const node = el('div.eos-titlecard',
      el('div.eos-medallion', { html: medallion(beat.icon || 'laurel', 96) }),
      el('div.eos-title-numeral', beat.numeral || ''),
      el('h2.eos-title-age', beat.ageName || ''),
      el('div.eos-title-chapter', beat.title || beat.chapterTitle || ''),
      el('div', { html: divider(280) }),
      el('p.eos-title-text', beat.text || beat.blurb || ''),
      beat.travel ? el('div.eos-title-travel', el('b', 'Travel'), beat.travel + (beat.travelDesc ? ': ' + beat.travelDesc : '')) : null);
    titleHost.appendChild(node);
    title = { node, left: readingSeconds((beat.text || '') + ' ' + (beat.travelDesc || ''), 8, 13), shown: 0, t: t == null ? simT() : t };
  }
  function hideTitle(now) {
    if (!title) return;
    const t = title; title = null;
    if (now) { t.node.remove(); return; }
    t.node.classList.add('eos-leaving');
    setTimeout(() => t.node.remove(), 1350);
  }

  // ── tips ───────────────────────────────────────────────────────────────────────────────────
  const tips = [];
  let tip = null; // {node, left}
  function showNextTip() {
    if (tip || !tips.length || title) return;
    const t = tips.shift();
    const node = el('div.eos-tip', { role: 'note' },
      el('span.eos-tip-mark', { 'aria-hidden': 'true' }, 'i'),
      el('div.eos-tip-body', t.title ? el('b', t.title) : null, t.text),
      el('div.eos-tip-actions',
        el('button.eos-link', { type: 'button', onclick: () => dismissTip() }, 'Dismiss'),
        S.canMuteTips ? el('button.eos-link', { type: 'button', title: 'You can turn counsel back on in Settings', onclick: () => { S.muteTips(); tips.length = 0; dismissTip(); } }, 'No more tips') : null));
    tipHost.appendChild(node);
    tip = { node, left: readingSeconds(t.text, 9, 18), hover: false };
    const mine = tip;
    node.addEventListener('pointerenter', () => { mine.hover = true; });
    node.addEventListener('pointerleave', () => { mine.hover = false; });
  }
  function dismissTip() {
    if (!tip) return;
    const t = tip; tip = null;
    t.node.classList.add('eos-leaving');
    setTimeout(() => t.node.remove(), 320);
  }

  // ── chips ──────────────────────────────────────────────────────────────────────────────────
  let chipSig = '';
  function setChips(o) {
    const sig = (o.omens || 0) + '|' + (o.omenTitle || '') + '|' + (o.ended ? o.endedTitle : '');
    if (sig === chipSig) return;
    chipSig = sig;
    chipRow.textContent = '';
    if (o.omens > 0) {
      chipRow.appendChild(el('button.eos-chip', { type: 'button', title: o.omenTitle || '', onclick: () => S.openOmen() },
        el('span', { html: emblem('eye', 20) }), 'An omen awaits', o.omens > 1 ? el('span.eos-chip-count', '×' + o.omens) : null));
    }
    if (o.ended) {
      chipRow.appendChild(el('button.eos-chip.eos-chip-ended', { type: 'button', onclick: () => S.openEnding() },
        el('span', { html: emblem('laurel', 20) }), 'The tale is told', el('span.eos-chip-count', o.endedTitle || '')));
    }
  }

  return {
    /** Queue a narration banner. b: {kind, icon, title, text, answer?, kicker?, tone?, date?, seconds?} */
    banner(b) { if (b && (b.text || b.title)) { backlog.push(b, simT()); showNext(); } },
    title: queueTitle,
    tip(t) { if (t && t.text) { tips.push(t); showNextTip(); } },
    setChips,
    /** Drop everything on screen and queued (new world, menu). */
    clear() {
      backlog.clear(); tips.length = 0; pendingTitle = null;
      if (cur) { cur.node.remove(); cur = null; }
      bannerHost.classList.remove('eos-through');
      if (tip) { tip.node.remove(); tip = null; }
      hideTitle(true);
      chipSig = ''; chipRow.textContent = '';
    },
    busy() { return !!cur || queue.length > 0; },
    /** A narration card or an age title card is on screen now. */
    visible() { return !!cur || !!title; },
    /** An age title card is on screen now (it holds the middle of the view). */
    titleVisible() { return !!title; },
    /** Real-time tick. `held` = a dialog is open (banners wait behind it). */
    update(rdt, held) {
      const now = simT();
      if (cur) place(rdt);
      if (pendingTitle) {
        pendingTitle.waited += rdt;
        if (!hudBusy() || pendingTitle.waited >= TITLE_WAIT) { const p = pendingTitle; pendingTitle = null; showTitle(p.beat, p.t); }
      }
      if (title) {
        title.left -= rdt; title.shown += rdt;
        // an age card whose moment is long past (a fast-forward ran on) gives way quickly
        if (title.left <= 0 || (now - title.t > 360 && title.shown > 2.5)) hideTitle(false);
      }
      if (held) return;
      if (cur) {
        cur.shown += rdt;
        if (!cur.hover) cur.left -= rdt;
        // a backlog or a stale moment shortens the card (never below a short glance; hovering still holds it)
        const allow = backlog.allowance(cur, cur.shown, cur.left, now);
        if (!cur.hover && allow < cur.left) cur.left = allow;
        const f = Math.max(0, cur.left / cur.total);
        cur.timerEl.style.transform = 'scaleX(' + f.toFixed(3) + ')';
        cur.unseen += backlog.takeDropped();
        const sig = moreText(cur.unseen);
        if (sig !== cur.moreSig) { cur.moreSig = sig; cur.moreEl.textContent = sig; }
        if (cur.left <= 0) dismiss(cur);
      } else if (queue.length) { gap -= rdt; if (gap <= 0) showNext(); }
      if (tip) { if (!tip.hover) tip.left -= rdt; if (tip.left <= 0) dismissTip(); } else if (tips.length) showNextTip();
    },
  };
}
