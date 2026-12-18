// STORY UI — the face of the campaign (src/sim/story). Owner: story.
//   createStoryUI(game, ui) → {update(rdt), isOpen(), openOmen(beatId?), openEnding(), openChronicle(), clear(),
//                              narrationVisible(), titleVisible()}
// ui.js creates it once, after the HUD (ui.story). It listens to the simulation's story events and shows them:
//   'story:beat'    kind 'title'  → age title card            with options → OMEN dialog (pauses, auto-opens;
//                   otherwise     → narration banner                          "an omen awaits" chip if left for later)
//   'story:choice'  the open omen turns over to show what came of it; a silent (timed-out) answer becomes a banner
//   'story:path'    a banner when the people come to know the god as shepherd, tyrant or absent
//   'story:ending'  the ending screen: epilogue, statistics, new people / keep watching / title
//   'tip'           a counsel card, only when no other module (the HUD) displays tips
//   'ui:powerSelected'  a city-killing power taken in hand for the first time → sim.api.warnPower (tip 'city_killer')
// and registers the CHRONICLE panel (ui.registerPanel 'chronicle', key J). Everything is driven from the sim's
// plain views (sim.api.storyBeat / storyPending / storyPath / storyEnding), so nothing here holds story state:
// after a load or a new world the UI simply re-reads it (a loaded world's waiting omen opens again when omens pause
// time). The story of the menu's backdrop world is never shown.
// URL switches: ?nostory=1 (or ?nohud=1) keeps the story UI silent; omens then resolve by silence.
// Narration never piles up: see narration.js and backlog.js (at most two cards wait; stale ones go to the Chronicle).
import './story.css';
import { el } from './dom.js';
import { emblem } from './ornaments.js';
import { createNarration } from './narration.js';
import { createOmenDialog } from './omen.js';
import { createEndingScreen } from './ending.js';
import { createChronicle } from './chronicle.js';
import { PATH_INFO } from '../../sim/story/path.js';
import { keyedTip } from '../../sim/story/tips.js';

const PATH_ICON = { shepherd: 'hands', tyrant: 'bolt', absent: 'star' };
const PATH_TONE = { shepherd: 'grace', tyrant: 'wrath', absent: 'wonder' };

export function createStoryUI(game, ui) {
  if (game.__storyUI) return game.__storyUI; // idempotent: ui.js and a defensive caller may both ask
  ui = ui || game.ui || {};
  const host = ui.el || game.uiRoot || document.body;
  const events = game.events;
  const params = game.params || {};
  const silent = !!(params.nostory || params.nohud);

  const root = el('div.eos-root', { 'data-owner': 'story' });
  host.appendChild(root);

  const setting = (key, fallback) => { try { const v = game.settings && game.settings.get ? game.settings.get(key) : undefined; return v === undefined || v === null ? fallback : v; } catch (e) { return fallback; } };
  const api = () => (game.sim && game.sim.api) || {};
  const active = () => !silent && game.mode === 'play';
  const foreignModal = () => { try { return !!(ui.isModalOpen && ui.isModalOpen()); } catch (e) { return false; } };

  // ── services handed to the parts ───────────────────────────────────────────────────────────────
  let holds = 0, weHold = false;
  /** Stop the world while a story screen is up. Returns the function that lets it run again. */
  function holdTime(pause) {
    if (!pause) return () => {};
    holds++;
    if (game.mode === 'play' && !game.paused) { game.setPaused(true); weHold = true; }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      holds = Math.max(0, holds - 1);
      if (holds === 0 && weHold) { weHold = false; if (game.mode === 'play') game.setPaused(false); }
    };
  }

  /** Full-screen takeover: ui-core's screen stack when it is there, otherwise an overlay of our own. */
  function pushScreen(spec) {
    if (ui.screens && typeof ui.screens.push === 'function') return ui.screens.push(spec);
    const overlay = el('div.eos-overlay');
    spec.el.classList.add('eoo-screen', 'eoo-veil-' + (spec.veil || 'dark'));
    spec.el.setAttribute('role', 'dialog');
    spec.el.setAttribute('aria-modal', 'true');
    overlay.appendChild(spec.el);
    host.appendChild(overlay);
    const onKey = (e) => { if (e.key === 'Escape' && spec.onEscape) { e.preventDefault(); e.stopImmediatePropagation(); spec.onEscape(); } };
    window.addEventListener('keydown', onKey, true);
    let closed = false;
    const first = spec.el.querySelector('[data-autofocus]') || spec.el.querySelector('button');
    try { if (first) first.focus({ preventScroll: true }); } catch (e) { /* not focusable */ }
    return { id: spec.id, el: spec.el, close() {
      if (closed) return;
      closed = true;
      window.removeEventListener('keydown', onKey, true);
      overlay.remove();
      if (spec.onClose) spec.onClose();
    } };
  }

  const S = {
    game, ui, root, pushScreen, holdTime,
    autoPause: () => setting('autoPauseOmens', true) !== false,
    isPending: (id) => !!(game.state && game.state.story && game.state.story.queue.includes(id)),
    onDialogClosed() { chipT = 0; },
    openOmen: (id) => openOmen(id),
    openEnding: () => openEnding(),
    canMuteTips: !!(game.settings && typeof game.settings.set === 'function'),
    muteTips() { try { game.settings.set('showTips', false); } catch (e) { /* settings are optional */ } },
    /** The HUD's level-up / unlock banner is up: a new narration card waits for it. */
    hudBannerBusy: () => !!(ui.hud && typeof ui.hud.bannerBusy === 'function' && ui.hud.bannerBusy()),
  };

  const narration = createNarration(S);
  const omen = createOmenDialog(S);
  const ending = createEndingScreen(S);
  const chronicle = createChronicle(S);

  // ── the Chronicle panel ────────────────────────────────────────────────────────────────────────
  let fallbackPanel = null, fallbackBody = null, fallbackButton = null;
  const hasPanels = typeof ui.registerPanel === 'function';
  if (hasPanels) {
    try { ui.registerPanel('chronicle', chronicle.def); } catch (e) { console.error('[story] could not register the Chronicle panel', e); }
  } else if (!silent) {
    fallbackButton = el('button.eoo-btn.small.eos-fallback-open', { type: 'button', title: 'The Chronicle', hidden: true, onclick: () => openChronicle() },
      el('span', { html: emblem('scroll', 18) }), ' Chronicle');
    root.appendChild(fallbackButton);
  }
  function closeFallbackPanel() { if (fallbackPanel) { fallbackPanel.remove(); fallbackPanel = null; fallbackBody = null; if (fallbackButton) fallbackButton.hidden = !active(); } }
  function openChronicle() {
    if (hasPanels) { try { return ui.openPanel('chronicle'); } catch (e) { return false; } }
    if (fallbackPanel) { closeFallbackPanel(); return false; }
    fallbackBody = el('div');
    fallbackPanel = el('section.eos-fallback-panel.eoo-frame', { role: 'region', 'aria-label': 'Chronicle' },
      el('header', el('span', 'Chronicle'), el('button.eoo-btn.ghost.small', { type: 'button', onclick: () => closeFallbackPanel() }, 'Close')), fallbackBody);
    root.appendChild(fallbackPanel);
    if (fallbackButton) fallbackButton.hidden = true;
    chronicle.def.render(fallbackBody);
    return true;
  }

  // ── omens and endings ──────────────────────────────────────────────────────────────────────────
  let autoOmen = null, autoT = 0;   // an omen waiting to open by itself
  let endingT = -1;                 // countdown to the ending screen (real seconds), -1 = none
  let chipT = 0;

  function openOmen(beatId) {
    if (!active() || ending.isOpen()) return false;
    const a = api();
    let view = null;
    try {
      const pending = a.storyPending ? a.storyPending() : [];
      view = (beatId && pending.find((p) => p.id === beatId)) || pending[0] || null;
    } catch (e) { console.error('[story] could not read the pending omens', e); }
    if (!view) return false;
    autoOmen = null;
    return omen.show(view);
  }
  function openEnding() {
    if (!active()) return false;
    let view = null;
    try { view = api().storyEnding ? api().storyEnding() : null; } catch (e) { console.error('[story] could not read the ending', e); }
    if (!view) return false;
    endingT = -1;
    omen.close();
    return ending.show(view);
  }

  function dateOf(beat) { return beat && beat.year ? 'Year ' + beat.year : ''; }

  function onBeat(e) {
    const beat = e && e.beat;
    if (!beat || !active()) return;
    if (beat.kind === 'title') { narration.title(beat); return; }
    if (beat.options && beat.options.length) {
      chipT = 0;
      if (S.autoPause()) { autoOmen = beat.id; autoT = 0.9; } // a breath, so the world is seen before the question is put
      else narration.banner({ kind: 'beat', icon: beat.icon, kicker: 'An omen awaits', title: beat.title, seconds: 8,
        text: 'A question has been put to you. Open it from the omen seal, or from the Chronicle, when you are ready; leave it, and in time your silence will be the answer.' });
      return;
    }
    narration.banner({ kind: beat.kind, icon: beat.icon, title: beat.title, text: beat.text, date: dateOf(beat) });
  }

  function onChoice(e) {
    if (!e || !active()) return;
    chipT = 0;
    if (autoOmen === e.beatId) autoOmen = null;
    if (omen.onChoice(e)) return;
    let icon = 'eye';
    try { const v = api().storyBeat ? api().storyBeat(e.beatId) : null; if (v && v.icon) icon = v.icon; } catch (err) { /* keep the eye */ }
    narration.banner({ kind: e.silent ? 'silence' : 'choice', icon, title: e.title, tone: e.silent ? 'quiet' : e.tone,
      answer: (e.silent ? 'You gave no sign, and silence answered: ' : 'You answered: ') + (e.label || ''), text: e.result });
  }

  function onPath(e) {
    if (!e || !e.path || !active()) return;
    const info = PATH_INFO[e.path];
    if (!info) return;
    narration.banner({ kind: 'path', icon: PATH_ICON[e.path], tone: PATH_TONE[e.path], kicker: e.prev ? 'Their word for you has changed' : 'They have a word for you now',
      title: info.name, text: info.blurb, seconds: 12 });
  }

  function onEnding() {
    if (!active()) return;
    autoOmen = null;
    chipT = 0;
    endingT = 2.6; // let the last blow land and the last line be read
  }

  let tipListener = null;
  function onTip(e) {
    if (!e || !e.text || !active() || setting('showTips', true) === false) return;
    if (ui.hud && ui.hud.showsTips) return; // the HUD shows tips in its own box
    const others = events._m && events._m.get ? events._m.get('tip') : null;
    if (others && others.some((fn) => fn !== tipListener)) return; // (some other module displays them)
    const input = game.input;
    if (e.template && input && typeof input.bindingLabel === 'function') e = { ...e, text: keyedTip(e.template, (a) => input.bindingLabel(a)) };   // the player's own keys
    narration.tip(e);
  }
  tipListener = onTip;

  /** Forget everything on screen and read the story afresh (new world, loaded world, back to the menu). */
  function resync(e) {
    autoOmen = null; endingT = -1; chipT = 0;
    omen.close();
    ending.close();
    narration.clear();
    closeFallbackPanel();
    if (fallbackButton) fallbackButton.hidden = !active();
    root.hidden = !active();
    // A loaded world with an omen still waiting (open when the save was made, or about to open): with auto-pause on,
    // put the question again after a breath, as when it first came, so time never runs on past it unseen.
    if (e && e.reason === 'load' && active() && S.autoPause()) {
      try {
        const story = game.state && game.state.story;
        const pending = !story || story.ending ? [] : api().storyPending ? api().storyPending() : [];
        if (pending.length) { autoOmen = pending[0].id; autoT = 0.9; }
      } catch (err) { console.error('[story] could not read the pending omens', err); }
    }
  }

  events.on('story:beat', onBeat);
  events.on('story:choice', onChoice);
  // an omen whose question went away (e.g. a held people restored by other means) closes if it is open
  events.on('story:withdrawn', (e) => {
    if (!e) return;
    if (autoOmen === e.beatId) autoOmen = null;
    if (omen.isOpen() && omen.beatId() === e.beatId) omen.close();
    chipT = 0;
  });
  events.on('story:path', onPath);
  events.on('story:ending', onEnding);
  events.on('tip', onTip);
  // a power that can end a young people at a stroke is explained the first time the god takes it in hand, before the
  // click (the counsel itself is the sim's tip 'city_killer', shown by whoever shows tips)
  events.on('ui:powerSelected', (e) => {
    if (!e || !e.powerId || !active()) return;
    try { const a = api(); if (a.warnPower) a.warnPower(e.powerId); } catch (err) { /* counsel is optional */ }
  });
  events.on('state:replaced', resync);
  events.on('game:mode', resync);
  events.on('ui:hud', (e) => { root.hidden = !active() || !!(e && e.hidden); });

  // Narration keeps clear of an open side panel (the Chronicle itself is one) when the window is wide enough for both.
  function fitBesidePanels() {
    let left = 0, right = 0;
    const layer = ui.layers && ui.layers.panels;
    if (layer && layer.querySelector) {
      const total = host.clientWidth || window.innerWidth, hostLeft = host.getBoundingClientRect().left;
      const l = layer.querySelector('.eoo-side-left'), r = layer.querySelector('.eoo-side-right');
      if (l) left = Math.max(0, l.getBoundingClientRect().right - hostLeft);
      if (r) right = Math.max(0, hostLeft + total - r.getBoundingClientRect().left);
      const em = parseFloat(getComputedStyle(root).fontSize) || 15;
      if (left) left += 1.3 * em;   // the panel is still sliding in when the event arrives
      if (right) right += 1.3 * em;
      if (total - left - right < 30 * em) { left = 0; right = 0; } // too narrow to share: narration lies over the panel
    }
    root.style.setProperty('--eos-pad-left', Math.round(left) + 'px');
    root.style.setProperty('--eos-pad-right', Math.round(right) + 'px');
    // the banners at the bottom also keep clear of the HUD's own side columns (event feed, minimap, prayers)
    let sl = left, sr = right;
    const hostRect = host.getBoundingClientRect(), total = host.clientWidth || window.innerWidth;
    const lc = host.querySelector('.eoh-left-col'), rc = host.querySelector('.eoh-right-col');
    if (lc && lc.offsetParent) sl = Math.max(sl, lc.getBoundingClientRect().right - hostRect.left + 8);
    if (rc && rc.offsetParent) sr = Math.max(sr, hostRect.left + total - rc.getBoundingClientRect().left + 8);
    const em = parseFloat(getComputedStyle(root).fontSize) || 15;
    if (total - sl - sr < 26 * em) { sl = left; sr = right; } // no room between them: the banner may cover the HUD columns
    if (sl !== stackPad[0] || sr !== stackPad[1]) {
      stackPad = [sl, sr];
      root.style.setProperty('--eos-stack-left', Math.round(sl) + 'px');
      root.style.setProperty('--eos-stack-right', Math.round(sr) + 'px');
    }
  }
  let stackPad = [-1, -1];
  events.on('ui:panel', fitBesidePanels);
  window.addEventListener('resize', fitBesidePanels);

  // ── real-time tick (own animation frame: ui.update does not drive the story UI) ─────────────────
  const chips = { omens: 0, omenTitle: '', ended: false, endedTitle: '' };
  let lastNow = 0, errored = false;
  function tick(now) {
    if (now - lastNow < 4) return; // already ticked this frame (update() and the animation frame may both call)
    const rdt = lastNow ? Math.min(2, (now - lastNow) / 1000) : 0.016; // real time: reading timers must not stretch at low frame rates
    lastNow = now;
    if (!active()) return;
    const dialog = omen.isOpen() || ending.isOpen();
    narration.update(rdt, dialog || foreignModal());

    if (endingT >= 0 && !ending.isOpen()) {
      endingT -= rdt;
      if (endingT <= 0 && (omen.isOpen() || !foreignModal())) { if (!openEnding()) endingT = -1; } // an open omen gives way to the ending
    }
    if (autoOmen && !dialog && endingT < 0) {
      autoT -= rdt;
      if (autoT <= 0 && !foreignModal()) {
        const id = autoOmen;
        autoOmen = null;
        if (S.isPending(id)) openOmen(id);
      }
    }

    chipT -= rdt;
    if (chipT <= 0) {
      chipT = 0.5;
      const story = game.state && game.state.story;
      const queue = story ? story.queue : null;
      chips.omens = queue && !story.ending && !omen.isOpen() ? queue.length : 0;
      chips.omenTitle = '';
      chips.ended = !!(story && story.ending) && !ending.isOpen() && endingT < 0;
      chips.endedTitle = '';
      if (chips.omens) { try { const v = api().storyBeat ? api().storyBeat(queue[0]) : null; chips.omenTitle = v ? v.title : ''; } catch (e) { /* no title */ } }
      if (chips.ended) { try { const v = api().storyEnding ? api().storyEnding() : null; chips.endedTitle = v ? v.title : ''; } catch (e) { /* no title */ } }
      narration.setChips(chips);
      fitBesidePanels(); // (the HUD columns change width with the interface scale and the inspect panel)
      if (fallbackBody) chronicle.def.update(fallbackBody);
    }
  }
  function safeTick(now) {
    if (errored) return;
    try { tick(now); } catch (e) { errored = true; console.error('[story] the story UI stopped updating', e); }
  }
  // time spent in a hidden tab is not reading time
  document.addEventListener('visibilitychange', () => { lastNow = 0; });
  const loop = (now) => { safeTick(now); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);

  resync();
  const handle = {
    /** Optional: may be called once per frame; the story UI also runs on its own animation frame. */
    update() { safeTick(performance.now()); },
    /** A story dialog (omen or ending) is on screen. */
    isOpen: () => omen.isOpen() || ending.isOpen(),
    /** Open the dialog of a pending omen (the oldest if no id is given). Returns false if none is pending. */
    openOmen,
    /** Re-open the ending screen of a run that has ended. */
    openEnding,
    openChronicle,
    /** A narration card or an age title card is on screen (the HUD then keeps its own banners near the top). */
    narrationVisible: () => active() && !root.hidden && narration.visible(),
    /** An age title card is on screen (the HUD holds its level-up / unlock banners until it leaves). */
    titleVisible: () => active() && !root.hidden && narration.titleVisible(),
    clear: () => resync(),
    el: root,
  };
  game.__storyUI = handle;
  return handle;
}
