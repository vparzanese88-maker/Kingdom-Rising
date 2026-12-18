// boot-title — the page loads cleanly, makes no network request beyond its own three files, and shows the title screen.
import { statsPng } from '../lib/png.mjs';

export default {
  name: 'boot-title',
  about: 'Loads with zero errors and zero outside requests; the title screen and its menus work.',
  timeout: 420000,
  async run(t) {
    await t.boot({});
    await t.frames(4);

    // ── the title screen is what the player sees ──
    const info = await t.ev(() => {
      const g = window.__game, q = (s) => document.querySelector(s);
      const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
      return {
        mode: g.mode, ui: window.__e2e.uiState(), title: document.title,
        name: q('.eoo-title-name') ? q('.eoo-title-name').textContent.replace(/\s+/g, ' ').trim() : null,
        nameVisible: vis(q('.eoo-title-name')),
        buttons: [...document.querySelectorAll('.eoo-title-nav button')].filter(vis).map((b) => b.textContent.trim()),
        bootGone: !q('#boot') || getComputedStyle(q('#boot')).opacity === '0',
        bootError: q('#boot-error') ? q('#boot-error').textContent : '',
        canvas: { w: g.canvas.width, h: g.canvas.height }, webgl2: !!(g.engine.renderer.capabilities && g.engine.renderer.capabilities.isWebGL2),
        focus: document.activeElement ? document.activeElement.textContent.trim() : null,
        lang: document.documentElement.lang,
      };
    });
    t.equal(info.mode, 'menu', 'the game starts in menu mode');
    t.equal(info.ui.screen, 'title', 'the title screen is the top screen');
    t.check(info.nameVisible && /Eyes\s*of\s*Olympus/i.test(info.name || ''), 'the title reads "Eyes of Olympus"', info.name);
    t.equal(info.title, 'Eyes of Olympus', 'the document title is the game\'s name');
    t.equal(info.lang, 'en', 'the page declares English');
    for (const label of ['New God', 'Settings', 'How to Play', 'Credits']) t.check(info.buttons.includes(label), `the title menu offers "${label}"`, info.buttons);
    t.check(!info.buttons.includes('Continue'), 'a fresh browser has nothing to continue', info.buttons);
    t.check(info.ui.hudVisible === false, 'the HUD is hidden behind the title screen');
    t.check(info.bootError === '', 'no boot error is shown', info.bootError);
    t.check(info.canvas.w > 300 && info.canvas.h > 200, 'the canvas has a real size', info.canvas);
    t.check(info.focus === 'New God', 'keyboard focus starts on "New God"', info.focus);
    await t.until(() => !document.getElementById('boot'), null, { timeout: 30000, label: 'the boot overlay to go away' });

    // ── a living world is drawn behind it ──
    const f0 = await t.ev(() => ({ f: window.__game.frameCount, t: window.__game.state.time.t }));
    await t.frames(6);
    const f1 = await t.ev(() => ({ f: window.__game.frameCount, t: window.__game.state.time.t }));
    t.check(f1.t > f0.t, 'the backdrop world keeps simulating behind the menu', [f0, f1]);
    const png = await t.shot('title');
    const st = statsPng(png);
    t.check(st.lumaStd > 12 && st.darkFraction < 0.9, 'the title screenshot is a real picture (not blank or black)', st);
    t.data('titleImage', { luma: +st.luma.toFixed(1), lumaStd: +st.lumaStd.toFixed(1) });

    // ── nothing was fetched from anywhere but the page's own files ──
    const origin = new URL(t.baseUrl).origin;
    const reqs = t.requests.filter((r) => !/^(data|blob|about):/.test(r.url));
    const local = (u) => (t.opts.dist ? u.startsWith('file:') : u.startsWith(origin + '/'));
    const outside = reqs.filter((r) => !local(r.url));
    t.check(outside.length === 0, 'no request leaves the page\'s own origin', outside.map((r) => r.url));
    const names = reqs.filter((r) => local(r.url)).map((r) => { const p = new URL(r.url).pathname.split('/'); const f = p.pop(); return p[p.length - 1] === 'dist' ? 'dist/' + f : f || 'index.html'; });
    const expected = ['index.html', 'dist/game.css', 'dist/game.js'];
    const extra = names.filter((n) => !expected.includes(n));
    t.check(extra.length === 0, 'only index.html, dist/game.js and dist/game.css are loaded', names);
    for (const e of expected) t.check(names.includes(e), `${e} was loaded`, names);
    t.data('requests', names);
    const noRemote = await t.ev(() => [...document.querySelectorAll('link[href],script[src],img[src],audio[src],video[src],source[src],iframe[src]')].map((e) => e.getAttribute('href') || e.getAttribute('src')).filter((u) => /^(https?:)?\/\//.test(u)));
    t.check(noRemote.length === 0, 'the document references no remote URL', noRemote);
    const fonts = await t.ev(() => [...document.fonts].map((f) => f.family));
    t.check(fonts.length === 0, 'no web font is declared (system fonts only)', fonts);

    // ── the other title entries open and close ──
    await t.clickText('How to Play', '.eoo-title-nav');
    await t.until(() => window.__e2e.uiState().screen !== 'title', null, { label: 'the How to Play screen' });
    const howto = await t.ev(() => ({ screen: window.__e2e.uiState().screen, text: document.querySelector('.eoo-layer-screen').innerText.length, bad: window.__e2e.badText(), over: window.__e2e.overflow() }));
    t.check(howto.text > 400, 'How to Play has real text', howto.text);
    t.check(howto.bad.length === 0, 'How to Play shows no undefined / NaN / [object Object]', howto.bad);
    t.check(howto.over.length === 0, 'How to Play fits the viewport', howto.over);
    await t.shot('howto');
    await t.key('Escape');
    await t.until(() => window.__e2e.uiState().screen === 'title', null, { label: 'Esc to return to the title' });

    await t.clickText('Credits', '.eoo-title-nav');
    await t.until(() => window.__e2e.uiState().screen !== 'title', null, { label: 'the Credits screen' });
    const credits = await t.ev(() => ({ text: document.querySelector('.eoo-layer-screen').innerText, bad: window.__e2e.badText(), over: window.__e2e.overflow() }));
    t.check(/three\.js/i.test(credits.text) && /MIT/i.test(credits.text), 'Credits names three.js and its MIT licence', credits.text.slice(0, 200));
    t.check(/Permission is hereby granted/i.test(credits.text), 'Credits carries the MIT notice text');
    t.check(credits.bad.length === 0, 'Credits shows no undefined / NaN / [object Object]', credits.bad);
    t.check(credits.over.length === 0, 'Credits fits the viewport', credits.over);
    await t.shot('credits');
    await t.clickText('Back', '.eoo-layer-screen');
    await t.until(() => window.__e2e.uiState().screen === 'title', null, { label: 'Back to return to the title' });

    const title = await t.ev(() => ({ bad: window.__e2e.badText(), over: window.__e2e.overflow() }));
    t.check(title.bad.length === 0, 'the title shows no undefined / NaN / [object Object]', title.bad);
    t.check(title.over.length === 0, 'the title fits the viewport', title.over);
  },
};
