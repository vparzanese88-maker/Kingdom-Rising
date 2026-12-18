// OMEN DIALOG — a decision put to the god: the seal of the omen, the chronicler's account, and two to four answers,
// each with a short hint of its consequence. Time stands still while it is open (unless the player turned that off).
// After an answer the same card shows what came of it. "Decide later" (or Esc) closes it without answering: the world
// runs on and the "omen awaits" chip stays until the god answers, or silence answers for them when the omen's time runs out (a year for most; a day or two for the urgent ones).
import { el, paragraphs, ROMAN } from './dom.js';
import { medallion, divider } from './ornaments.js';

export function createOmenDialog(S) {
  let open = null; // {beatId, handle, release, card, view, answered, armedAt}

  function close() {
    if (!open) return;
    const o = open; open = null;
    try { o.handle.close(); } catch (e) { /* already gone */ }
    o.release();
    S.onDialogClosed();
  }

  function choose(optionId) {
    if (!open || open.answered || performance.now() < open.armedAt) return; // a click meant for the world must not answer an omen
    const sim = S.game.sim, id = open.beatId;
    let ok = false;
    try { ok = sim.api.choose ? sim.api.choose(id, optionId) !== false : (sim.choose(id, optionId), true); } catch (e) { console.error('[story] choose failed', e); }
    // 'story:choice' normally arrives synchronously and turns the card over; if the omen was no longer open, just close
    if (open && open.beatId === id && !open.answered) { if (!ok || !S.isPending(id)) close(); }
  }

  function head(view, kicker) {
    return [
      el('div.eoo-meander', { 'aria-hidden': 'true' }),
      el('div.eos-card-kicker', kicker.map((k) => el('span', k))),
      el('div.eos-medallion', { html: medallion(view.icon, 96) }),
      el('h1.eos-card-title', { id: 'eos-omen-title' }, view.title),
      el('div', { html: divider(280) }),
    ];
  }

  function show(view) {
    if (!view || !view.options || !view.options.length) return false;
    if (open) { if (open.beatId === view.id) return true; close(); }
    const tone = view.kind === 'finale' || view.icon === 'titan' ? 'wrath' : 'gold';
    // focus rests on the card, not on an answer: a key already on its way down (Space, Enter) must not choose for the god
    const card = el('div.eos-card.eoo-frame.tone-' + tone, { role: 'document', tabindex: '-1', 'data-autofocus': true });
    const left = Number.isFinite(view.daysLeft) ? Math.max(0, Math.ceil(view.daysLeft)) : null;
    const optionButtons = view.options.map((o, i) => el('button.eos-option.tone-' + (o.tone || 'quiet'), { type: 'button', 'data-option': o.id, onclick: () => choose(o.id) },
      el('span.eos-option-mark', { 'aria-hidden': 'true' }, ROMAN[i] || String(i + 1)),
      el('span.eos-option-label', o.label),
      o.hint ? el('span.eos-option-hint', o.hint) : null));
    card.append(...head(view, ['Omen', (view.numeral ? view.numeral + ' · ' : '') + (view.ageName || ''), 'Year ' + view.year]),
      el('div.eos-card-body.eos-prose', paragraphs(view.text)),
      el('div.eos-options', { role: 'group', 'aria-label': 'Your answer' }, optionButtons),
      el('div.eos-card-foot',
        el('span', left === null ? 'Leave it unanswered and silence will answer for you.'
          : left <= 0 ? (Number(view.timeoutDays) >= 8 ? 'The year is nearly out' : 'Time is nearly out') + ': silence is about to answer for you.'
          : `Leave it unanswered and, in ${left} ${left === 1 ? 'day' : 'days'}, silence will answer for you.`),
        el('button.eoo-btn.ghost.small', { type: 'button', onclick: () => close() }, 'Decide later')));
    const screen = el('div', { 'aria-labelledby': 'eos-omen-title' }, card);
    screen.addEventListener('keydown', (e) => {
      if (!open || open.answered || e.ctrlKey || e.metaKey || e.altKey) return;
      const n = e.key >= '1' && e.key <= '9' ? Number(e.key) : 0;
      if (n >= 1 && n <= view.options.length) { e.preventDefault(); e.stopPropagation(); choose(view.options[n - 1].id); }
    });
    const release = S.holdTime(S.autoPause());
    const entry = { beatId: view.id, handle: null, release, card, view, answered: false, armedAt: performance.now() + 350 };
    open = entry;
    entry.handle = S.pushScreen({ id: 'story-omen', el: screen, veil: 'dim', onEscape: () => { if (open === entry) close(); },
      onClose: () => { if (open === entry) { open = null; entry.release(); S.onDialogClosed(); } } });
    return true;
  }

  /** 'story:choice' for the omen on screen: turn the card over and show what came of the answer. */
  function onChoice(e) {
    if (!open || open.beatId !== e.beatId) return false;
    const o = open, view = o.view;
    o.answered = true;
    const tone = e.tone || 'gold';
    const cont = el('button.eoo-btn.primary', { type: 'button', 'data-autofocus': true, onclick: () => close() }, 'Continue');
    o.card.textContent = '';
    o.card.append(...head(view, [e.silent ? 'Your silence' : 'Your answer', (view.numeral ? view.numeral + ' · ' : '') + (view.ageName || ''), 'Year ' + view.year]),
      el('div.eos-card-body',
        el('div.eos-answer.tone-' + tone, el('div.eos-answer-kicker', e.silent ? 'You gave no sign' : 'You answered'), el('div.eos-answer-label', e.label || '')),
        el('div.eos-prose', paragraphs(e.result))),
      el('div.eos-card-actions', cont));
    try { cont.focus({ preventScroll: true }); } catch (err) { /* not focusable yet */ }
    return true;
  }

  return { show, close, onChoice, isOpen: () => !!open, beatId: () => (open ? open.beatId : null) };
}
