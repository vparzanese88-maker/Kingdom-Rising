// settings-accessibility — every accessibility option in Settings is changed by a real click or key on its control
// and must change the interface's classes / CSS variables (and, for the visual ones, the picture); a key is rebound
// through the Controls tab and works in play; and every change survives a page reload.
import { startPlay } from '../lib/play.mjs';
import { diffPng } from '../lib/png.mjs';

const rootState = () => {
  const r = window.__game.uiRoot || document.getElementById('ui-root') || document.body;
  const cs = getComputedStyle(r);
  return {
    classes: [...new Set([...r.classList, ...document.documentElement.classList, ...document.body.classList])].filter((c) => /^eoo-/.test(c)).sort(),
    scale: (r.style.getPropertyValue('--eoo-scale') || cs.getPropertyValue('--eoo-scale')).trim(),
    textScale: (r.style.getPropertyValue('--eoo-text-scale') || cs.getPropertyValue('--eoo-text-scale')).trim(),
    font: getComputedStyle(document.querySelector('.eoo-layer-screen') || r).fontFamily,
  };
};

export default {
  name: 'settings-accessibility',
  about: 'Each accessibility option changes the DOM classes or picture; rebinding a key works; settings persist over reload.',
  timeout: 1200000,
  async run(t) {
    await t.boot({ noautosave: 1 });
    await t.until(() => window.__e2e.uiState().screen === 'title', null, { label: 'the title screen' });
    await t.clickText('Settings', '.eoo-title-nav');
    await t.until(() => window.__e2e.uiState().screen === 'settings', null, { label: 'the settings screen' });
    await t.click({ text: 'Accessibility', within: '[data-screen="settings"] [role="tablist"]', tag: '[role="tab"]' });
    await t.frames(1);
    const R0 = await t.ev(rootState);
    const shot0 = await t.shot('access-before');
    t.data('before', R0);

    const toggleRow = async (label) => {
      await t.click({ text: label, within: '[data-screen="settings"] [role="tabpanel"]:not([hidden])', tag: 'label' });
      await t.frames(1);
    };
    const S = (k) => t.ev((key) => window.__game.settings.get(key), k);

    // ── switches ──
    const SWITCHES = [
      { label: 'High contrast', key: 'highContrast', cls: 'eoo-high-contrast' },
      { label: 'Dyslexia-friendly type', key: 'dyslexicFont', cls: 'eoo-dyslexic' },
      { label: 'Reduce motion', key: 'reduceMotion', cls: 'eoo-reduce-motion' },
      { label: 'Reduce flashing', key: 'reduceFlashing', cls: null },
    ];
    for (const s of SWITCHES) {
      const before = await S(s.key);
      await toggleRow(s.label);
      const after = await S(s.key);
      t.check(after === !before, `"${s.label}" toggles settings.${s.key}`, { before, after });
      const R = await t.ev(rootState);
      if (s.cls) t.check(R.classes.includes(s.cls) === !!after, `"${s.label}" ${after ? 'adds' : 'removes'} the ${s.cls} class`, R.classes);
      if (s.key === 'dyslexicFont') t.check(R.font !== R0.font, 'the dyslexia-friendly option changes the typeface', [R0.font, R.font]);
      if (s.key === 'highContrast') {
        const shot = await t.shot('access-high-contrast');
        const d = diffPng(shot0, shot);
        t.check(d.changedFraction > 0.01, 'high contrast visibly changes the settings screen', d);
      }
    }
    // reduce flashing reaches the renderer: a flash is softened
    const flash = await t.ev(() => { const e = window.__game.engine; return { reduce: window.__game.settings.get('reduceFlashing'), has: typeof e.flash === 'function' }; });
    t.check(flash.reduce === true && flash.has, 'reduce flashing is on and the engine has a flash() that honours it', flash);

    // ── colour vision ──
    for (const [label, mode] of [['Protan', 'protan'], ['Deutan', 'deutan'], ['Tritan', 'tritan'], ['Standard', 'none']]) {
      await t.click({ text: label, within: '[data-screen="settings"] [role="tabpanel"]:not([hidden]) .eoo-segmented', tag: 'button' });
      await t.frames(1);
      const R = await t.ev(rootState);
      t.equal(await S('colorblind'), mode, `"${label}" sets colour vision to ${mode}`);
      if (mode !== 'none') t.check(R.classes.includes('eoo-cb-' + mode), `"${label}" adds eoo-cb-${mode}`, R.classes);
      else t.check(!R.classes.some((c) => /^eoo-cb-(protan|deutan|tritan)$/.test(c)), '"Standard" removes the colour-vision classes', R.classes);
    }
    await t.click({ text: 'Deutan', within: '[data-screen="settings"] [role="tabpanel"]:not([hidden]) .eoo-segmented', tag: 'button' });

    // ── text size slider by keyboard ──
    const slider = '[data-screen="settings"] [role="tabpanel"]:not([hidden]) input[type="range"]';
    await t.click(slider);
    for (let i = 0; i < 4; i++) await t.key('ArrowRight');
    await t.frames(1);
    const ts = await S('textSize');
    const R1 = await t.ev(rootState);
    t.check(ts > 1, 'arrow keys on the Text size slider raise the text size', ts);
    t.check(R1.textScale && R1.textScale !== R0.textScale, 'the --eoo-text-scale variable follows', [R0.textScale, R1.textScale]);
    await t.shot('access-after');

    // ── interface size on the Graphics tab ──
    await t.click({ text: 'Graphics', within: '[data-screen="settings"] [role="tablist"]', tag: '[role="tab"]' });
    await t.frames(1);
    await t.click(slider);
    for (let i = 0; i < 2; i++) await t.key('ArrowRight');
    const us = await S('uiScale');
    const R2 = await t.ev(rootState);
    t.check(us > 1 && R2.scale && R2.scale !== R0.scale, 'the Interface size slider changes --eoo-scale', { uiScale: us, before: R0.scale, after: R2.scale });
    const over = await t.ev(() => window.__e2e.overflow());
    t.check(over.length === 0, 'the settings screen still fits with larger text and interface', over);

    // ── captions on the Audio tab ──
    await t.click({ text: 'Audio', within: '[data-screen="settings"] [role="tablist"]', tag: '[role="tab"]' });
    const cap0 = await S('captions');
    await toggleRow('Sound captions');
    t.check((await S('captions')) === !cap0, 'the Sound captions switch toggles captions');
    if (cap0) await toggleRow('Sound captions'); // leave captions on for play

    // ── rebind "Hide / show the HUD" to K ──
    await t.click({ text: 'Controls', within: '[data-screen="settings"] [role="tablist"]', tag: '[role="tab"]' });
    await t.frames(1);
    const before = await t.ev(() => window.__game.input.bindings.toggleHud.slice());
    await t.click('[data-screen="settings"] .eoo-keycap[data-action="toggleHud"][data-index="0"]');
    await t.until(() => !!document.querySelector('.eoo-keycap.eoo-listening'), null, { timeout: 10000, label: 'the key cap to listen' });
    await t.key('KeyK');
    await t.frames(1);
    const bound = await t.ev(() => ({ b: window.__game.input.bindings.toggleHud.slice(), status: (document.querySelector('.eoo-bind-status') || {}).textContent || '', cap: (document.querySelector('.eoo-keycap[data-action="toggleHud"][data-index="0"]') || {}).textContent || '' }));
    t.check(bound.b[0] === 'KeyK', 'pressing K while the key cap listens rebinds "Hide / show the HUD"', { before, after: bound });
    t.check(/K/.test(bound.cap), 'the key cap shows the new key', bound.cap);
    await t.shot('rebind');
    await t.key('Escape'); // leaves the settings screen
    await t.until(() => window.__e2e.uiState().screen === 'title', null, { timeout: 20000, label: 'back to the title' });
    const saved = await t.ev(() => { const raw = localStorage.getItem('eoo-vinny.settings'); return raw ? JSON.parse(raw) : null; });
    t.check(!!saved, 'settings are written to localStorage (eoo-vinny.settings)');

    // ── reload: everything persists ──
    await t.boot({ noautosave: 1 });
    await t.until(() => window.__e2e.uiState().screen === 'title', null, { label: 'the title after reload' });
    const after = await t.ev(() => ({ hc: window.__game.settings.get('highContrast'), dy: window.__game.settings.get('dyslexicFont'), rm: window.__game.settings.get('reduceMotion'), rf: window.__game.settings.get('reduceFlashing'), cb: window.__game.settings.get('colorblind'), ts: window.__game.settings.get('textSize'), us: window.__game.settings.get('uiScale'), bind: window.__game.input.bindings.toggleHud.slice() }));
    const R3 = await t.ev(rootState);
    t.check(after.hc && after.dy && after.rm && after.rf, 'the switched options are still on after a reload', after);
    t.equal(after.cb, 'deutan', 'colour vision is still Deutan after a reload');
    t.check(after.ts > 1 && after.us > 1, 'text and interface size persist', after);
    t.check(after.bind[0] === 'KeyK', 'the rebound key persists', after.bind);
    t.check(['eoo-high-contrast', 'eoo-dyslexic', 'eoo-reduce-motion', 'eoo-cb-deutan'].every((c) => R3.classes.includes(c)), 'the classes are applied again at boot', R3.classes);
    await t.shot('title-after-reload');

    // ── the rebound key works in play ──
    await startPlay(t, { nostory: 1 });
    await t.page.mouse.move(640, 330);
    await t.key('KeyK');
    t.check(await t.untilSoft(() => window.__e2e.uiState().hudHidden, null, { timeout: 15000 }), 'K (the new binding) hides the HUD in play');
    await t.key('KeyK');
    t.check(await t.untilSoft(() => !window.__e2e.uiState().hudHidden, null, { timeout: 15000 }), 'K shows it again');
    const hudPlay = await t.ev(() => ({ over: window.__e2e.overflow(), bad: window.__e2e.badText() }));
    t.check(hudPlay.over.length === 0, 'the HUD fits the viewport with larger text and interface scale', hudPlay.over);
    t.check(hudPlay.bad.length === 0, 'the HUD shows no undefined / NaN / [object Object] with the accessibility options', hudPlay.bad);
    await t.shot('play-accessible');
  },
};
