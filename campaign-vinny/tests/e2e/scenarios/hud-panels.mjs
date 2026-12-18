// hud-panels — every panel, the codex and the menus reachable in play are opened by click and by key; nothing
// sticks out of the viewport; no "undefined", "NaN" or "[object Object]" appears anywhere in the interface.
import { startPlay } from '../lib/play.mjs';

const PANELS = [
  { name: 'god', label: 'Your godhood', key: 'g' },
  { name: 'civ', label: 'Civilization', key: 'c' },
  { name: 'codex', label: 'Codex of powers', key: 'Tab' },
  { name: 'chronicle', label: 'Chronicle', key: 'j' },
];

export default {
  name: 'hud-panels',
  about: 'Opens every panel, the codex, the pickers and the pause-menu screens by click and by key; checks bounds and text.',
  timeout: 2700000,
  async run(t) {
    await startPlay(t, { nostory: 1 });
    const page = t.page;
    const scan = async (what) => {
      const r = await t.ev(() => ({ bad: window.__e2e.badText(), over: window.__e2e.overflow(), loose: window.__e2e.badText('#ui-root', true) }));
      t.check(r.bad.length === 0, `${what}: no "undefined" / "NaN" / "[object Object]" in the interface`, r.bad);
      t.check(r.over.length === 0, `${what}: nothing sticks out of the viewport`, r.over);
      if (r.loose.length) t.note(`${what}: suspicious text (null / Infinity / code): ${JSON.stringify(r.loose.slice(0, 4))}`);
    };
    const panels = () => t.ev(() => window.__e2e.uiState().panels);
    const parkMouse = () => page.mouse.move(640, 330);

    // a developed city and a seasoned god give the panels something to show
    const setup = await t.ev(() => {
      const g = window.__game;
      g.sim.debug.setAge(2);
      g.sim.debug.setLevel(9);
      g.debugAdvance(20);
      return { age: g.state.civ.age, level: g.state.god.level, sp: g.state.god.skillPoints, pop: g.state.civ.stats.pop, rivals: g.state.rivals.length, prayers: g.state.prayers.length };
    });
    t.check(setup.age === 2 && setup.level === 9, 'debug setup: an Iron Age city and a level 9 god', setup);
    await t.frames(3);
    await parkMouse();
    await scan('HUD at rest');
    await t.shot('hud');

    // ── the four docked panels: by their top-bar button, then by their key ──
    for (const p of PANELS) {
      const has = await t.ev((n) => window.__game.ui.hasPanel(n), p.name);
      if (!t.check(has, `a "${p.name}" panel is registered`)) continue;
      await t.click(`.eoh-toggle[aria-label="${p.label}"]`);
      const opened = await t.untilSoft((n) => window.__e2e.uiState().panels.includes(n), p.name, { timeout: 20000 });
      t.check(opened, `the ${p.name} panel opens from its top-bar button`, await panels());
      await t.frames(2);
      await parkMouse();
      const text = await t.ev((n) => { const el = document.querySelector(`[data-panel="${n}"]`); return el ? { len: el.innerText.trim().length, title: el.querySelector('.eoo-panel-title') ? el.querySelector('.eoo-panel-title').textContent : '', scrollable: el.querySelector('.eoo-panel-body') ? el.querySelector('.eoo-panel-body').scrollHeight > el.querySelector('.eoo-panel-body').clientHeight : false } : null; }, p.name);
      t.check(text && text.len > 60, `the ${p.name} panel has content`, text);
      await scan(`${p.name} panel (clicked open)`);
      await t.shot(`panel-${p.name}`);
      if (text && text.scrollable) {
        await t.ev((n) => { const b = document.querySelector(`[data-panel="${n}"] .eoo-panel-body`); b.scrollTop = b.scrollHeight; }, p.name);
        await t.frames(1);
        await scan(`${p.name} panel (scrolled to the end)`);
        await t.shot(`panel-${p.name}-end`);
      }
      const pressed = await t.ev((l) => document.querySelector(`.eoh-toggle[aria-label="${l}"]`).getAttribute('aria-pressed'), p.label);
      t.check(pressed === 'true', `the ${p.name} button shows as pressed while its panel is open`, pressed);
      await t.click(`.eoh-toggle[aria-label="${p.label}"]`);
      t.check(await t.untilSoft((n) => !window.__e2e.uiState().panels.includes(n), p.name, { timeout: 20000 }), `the ${p.name} panel closes from its button`);

      await parkMouse();
      await t.key(p.key === 'Tab' ? 'Tab' : 'Key' + p.key.toUpperCase());
      t.check(await t.untilSoft((n) => window.__e2e.uiState().panels.includes(n), p.name, { timeout: 20000 }), `the ${p.name} panel opens with its key (${p.key.toUpperCase()})`, await panels());
      await t.key('Escape');
      t.check(await t.untilSoft((n) => !window.__e2e.uiState().panels.includes(n), p.name, { timeout: 20000 }), `Esc closes the ${p.name} panel`);
      t.check(await t.ev(() => window.__e2e.uiState().screen === null), 'Esc on a panel does not also open the pause menu');
    }

    // close with the ✕ in the panel head
    await t.key('KeyG');
    await t.until(() => window.__e2e.uiState().panels.includes('god'), null, { timeout: 20000, label: 'the god panel' });
    await t.click('[data-panel="god"] .eoo-icon-btn');
    t.check(await t.untilSoft(() => !window.__e2e.uiState().panels.includes('god'), null, { timeout: 20000 }), 'the ✕ button closes a panel');

    // ── two panels at once (one per side) ──
    await t.key('KeyG'); await t.key('Tab');
    const both = await t.untilSoft(() => { const p = window.__e2e.uiState().panels; return p.includes('god') && p.includes('codex'); }, null, { timeout: 20000 });
    t.check(both, 'the godhood panel (left) and the codex (right) can be open together', await panels());
    await t.frames(2);
    await scan('god + codex open together');
    await t.shot('panels-both-sides');
    const apart = await t.ev(() => { const a = document.querySelector('[data-panel="god"]'), b = document.querySelector('[data-panel="codex"]'); if (!a || !b) return null; const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return { gap: Math.round(rb.left - ra.right), a: [ra.left, ra.right], b: [rb.left, rb.right] }; });
    t.check(apart && apart.gap >= 0, 'the two side panels do not overlap each other', apart);

    // ── the codex: filter, search, arm, assign ──
    const cards = () => t.ev(() => ({ all: document.querySelectorAll('[data-panel="codex"] [data-power]').length, known: document.querySelectorAll('[data-panel="codex"] [data-power].known').length, locked: document.querySelectorAll('[data-panel="codex"] [data-power].locked').length }));
    const c0 = await cards();
    t.check(c0.all === 78, 'the codex lists all 78 powers', c0);
    t.check(c0.known > 5 && c0.locked > 5, 'a level 9 god has both known and yet-to-come powers', c0);
    await t.click({ text: 'Known', within: '[data-panel="codex"]' });
    await t.frames(1);
    const c1 = await cards();
    t.check(c1.all === c0.known && c1.locked === 0, 'the "Known" filter shows only known powers', c1);
    await t.click({ text: 'Yet to come', within: '[data-panel="codex"]' });
    await t.frames(1);
    const c2 = await cards();
    t.check(c2.all === c0.locked && c2.known === 0, 'the "Yet to come" filter shows only locked powers', c2);
    await scan('codex, locked powers');
    await t.click({ text: 'All', within: '[data-panel="codex"] .eoh-seg' });
    await t.click('[data-panel="codex"] input[type="search"]');
    await page.keyboard.type('thunder');
    await t.frames(1);
    const c3 = await t.ev(() => [...document.querySelectorAll('[data-panel="codex"] [data-power]')].map((e) => e.dataset.power));
    t.check(c3.includes('lightning') && c3.length < 12, 'searching the codex for "thunder" narrows it to the Thunderbolt', c3);
    t.check(await t.ev(() => window.__game.state.time.t >= 0 && window.__game.controller.selectedPower === null), 'typing in the search field does not trigger power hotkeys');
    await t.click('[data-panel="codex"] [data-power="lightning"]');
    t.check(await t.untilSoft(() => window.__game.controller.selectedPower === 'lightning', null, { timeout: 15000 }), 'clicking a codex card arms that power');
    t.check(await t.ev(() => !!document.querySelector('[data-panel="codex"] [data-power="lightning"].armed')), 'the armed card is highlighted');
    await t.shot('codex-search-armed');
    // assign Thunderbolt to slot 9 with the "+" button
    await t.click('[data-panel="codex"] [data-assign="lightning"]');
    await t.frames(1);
    const assignBar = await t.visible('[data-panel="codex"] .eoh-assign-slot');
    t.check(assignBar, 'the "assign to a slot" bar appears');
    if (assignBar) {
      await t.click('[data-panel="codex"] .eoh-assign-slot[data-slot="8"]');
      await t.frames(1);
      t.equal(await t.ev(() => window.__game.state.god.hotbar[8]), 'lightning', 'the power is assigned to the chosen hotbar slot');
    }
    await scan('codex with the assign bar');
    // (no Escape here: keys are read on the next frame, and by then the cleanup below has already disarmed the power
    // and closed the panel, so the Escape would rightly open the pause menu; the panel-closing Escape is checked above)
    await t.ev(() => { const a = document.activeElement; if (a && a.blur) a.blur(); window.__game.controller.selectPower(null); window.__game.ui.closePanels(); });
    await t.frames(1);

    // ── the godhood panel: take an aspect ──
    await t.click('.eoh-toggle[aria-label="Your godhood"]');
    await t.until(() => window.__e2e.uiState().panels.includes('god'), null, { timeout: 20000, label: 'the god panel' });
    const buy = await t.ev(() => { const b = document.querySelector('[data-panel="god"] .eoh-buy:not([disabled])'); return b ? b.dataset.aspect : null; });
    if (t.check(!!buy, 'with skill points to spend, an aspect can be taken')) {
      const sp0 = await t.ev(() => window.__game.state.god.skillPoints);
      await t.click(`[data-panel="god"] .eoh-buy[data-aspect="${buy}"]`);
      await t.frames(2);
      const after = await t.ev((id) => ({ rank: window.__game.state.god.aspects[id] || 0, sp: window.__game.state.god.skillPoints }), buy);
      t.check(after.rank === 1 && after.sp === sp0 - 1, `taking "${buy}" raises its rank and spends one point`, { before: sp0, after });
      await scan('god panel after taking an aspect');
    }
    await t.ev(() => window.__game.ui.closePanels());

    // ── widgets toggled by key: prayers (P), map size (M), the whole HUD (H) ──
    await parkMouse();
    const w0 = await t.ev(() => ({ prayers: window.__game.ui.hud.isOpen('prayers'), map: window.__game.ui.hud.isOpen('map'), size: document.querySelector('.eoh-map').dataset.size }));
    await t.key('KeyP'); await t.frames(2);
    const w1 = await t.ev(() => ({ prayers: window.__game.ui.hud.isOpen('prayers') }));
    t.check(w1.prayers !== w0.prayers, 'P folds / unfolds the prayer list', [w0, w1]);
    await t.key('KeyP'); await t.frames(2);
    await t.key('KeyM'); await t.frames(2);
    const w2 = await t.ev(() => ({ map: window.__game.ui.hud.isOpen('map'), size: document.querySelector('.eoh-map').dataset.size }));
    t.check(w2.size !== w0.size, 'M switches the minimap size', [w0, w2]);
    await scan('large minimap');
    await t.shot('minimap-large');
    await t.click('.eoh-toggle[aria-label="Map"]'); await t.frames(2);
    t.equal(await t.ev(() => document.querySelector('.eoh-map').dataset.size), w0.size, 'the Map button switches the minimap back');
    await t.click('.eoh-toggle[aria-label="Prayers"]'); await t.frames(2);
    t.check((await t.ev(() => window.__game.ui.hud.isOpen('prayers'))) !== w0.prayers, 'the Prayers button folds / unfolds the prayer list');
    await t.click('.eoh-toggle[aria-label="Prayers"]'); await t.frames(1);
    await parkMouse();
    await t.key('KeyH');
    t.check(await t.untilSoft(() => window.__e2e.uiState().hudHidden && !window.__e2e.uiState().hudVisible, null, { timeout: 15000 }), 'H hides the HUD');
    await t.frames(1);
    await t.shot('hud-hidden');
    await t.key('KeyH');
    t.check(await t.untilSoft(() => !window.__e2e.uiState().hudHidden && window.__e2e.uiState().hudVisible, null, { timeout: 15000 }), 'H brings the HUD back');

    // ── the form picker ──
    await t.click('.eoh-descend');
    t.check(await t.untilSoft(() => { const p = document.querySelector('.eoh-formpicker'); return !!p && !p.hidden; }, null, { timeout: 15000 }), 'the Descend button opens the form picker');
    const forms = await t.ev(() => [...document.querySelectorAll('.eoh-formopt')].map((b) => ({ label: b.getAttribute('aria-label'), locked: b.classList.contains('locked') })));
    t.equal(forms.length, 13, 'the form picker offers all 13 animal forms');
    await scan('form picker');
    await t.shot('form-picker');
    await t.click('.eoh-descend');
    t.check(await t.untilSoft(() => document.querySelector('.eoh-formpicker').hidden, null, { timeout: 15000 }), 'the form picker closes again');

    // ── tooltips ──
    await page.mouse.move(1, 1);
    const slot = await t.ev(() => { const r = document.querySelector('.eoh-hotbar-row .eoh-slot[data-slot="0"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.move(slot.x - 3, slot.y - 3); await page.mouse.move(slot.x, slot.y);
    const tipShown = await t.untilSoft(() => { const tip = document.querySelector('.eoo-tooltip'); return !!tip && tip.getClientRects().length > 0 && tip.textContent.trim().length > 10 && !tip.hidden; }, null, { timeout: 20000 });
    t.check(tipShown, 'hovering a hotbar slot shows a tooltip');
    if (tipShown) { await scan('hotbar tooltip'); await t.shot('tooltip-slot'); }
    for (const sel of ['.eoh-age-medal', '.eoh-weather', '.eoh-plate']) {
      const c = await t.ev((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
      if (!c) { t.note(`no element for ${sel}`); continue; }
      await page.mouse.move(c.x - 2, c.y - 2); await page.mouse.move(c.x, c.y);
      await t.untilSoft(() => { const tip = document.querySelector('.eoo-tooltip'); return !!tip && tip.getClientRects().length > 0 && !tip.hidden; }, null, { timeout: 8000 });
      await scan(`tooltip of ${sel}`);
    }
    await parkMouse();

    // ── the inspect panel: a real click on a building, then every other kind of subject ──
    const b = await t.ev(() => { const g = window.__game, st = g.state; const list = st.buildings.filter((x) => x.civId === 0 && x.status === 'active' && x.progress >= 1); list.sort((p, q) => Math.hypot(p.x - st.civ.center.x, p.z - st.civ.center.z) - Math.hypot(q.x - st.civ.center.x, q.z - st.civ.center.z)); const x = list[0]; return x ? { id: x.id, type: x.type, x: x.x, z: x.z } : null; });
    if (t.check(!!b, 'there is a finished building to click')) {
      await t.clickWorld(b.x, b.z, { dist: 70, pitch: 1.0, tol: 12 });
      const sel = await t.untilSoft(() => !!window.__game.controller.selection, null, { timeout: 20000 });
      const selection = await t.ev(() => window.__game.controller.selection);
      t.check(sel, 'clicking in the city selects what is under the cursor', selection);
      await t.frames(2);
      const insp = await t.ev(() => { const e = document.querySelector('.eoh-inspect'); return e ? { hidden: e.hidden, text: e.innerText.trim().slice(0, 160) } : null; });
      t.check(insp && !insp.hidden && insp.text.length > 10, 'the inspect panel shows the selection', insp);
      await scan('inspect panel (clicked selection)');
      await t.shot('inspect-click');
    }
    const subjects = await t.ev(() => {
      const g = window.__game, st = g.state, c = st.civ.center;
      const spot = window.__e2e.openLand(c.x, c.z, 60, 500, 30) || { x: c.x + 80, z: c.z };
      const cr = g.sim.api.spawnCreature('gryphon', spot.x, spot.z, { owner: 'god', stance: 'guard' });
      const fa = g.sim.api.spawnFauna('deer', spot.x + 20, spot.z + 10, 1)[0];
      const p = st.people.find((x) => x.alive && x.civId === 0 && x.role !== 'child');
      const hero = st.people.find((x) => x.alive && x.civId === 0 && x.hero) || null;
      const site = st.buildings.find((x) => x.civId === 0 && x.status === 'site');
      const farm = st.buildings.find((x) => x.civId === 0 && x.type === 'farm');
      const temple = st.buildings.find((x) => x.civId === 0 && /shrine|temple/.test(x.type));
      const rival = st.rivals[0];
      const out = [];
      if (p) out.push({ kind: 'person', id: p.id });
      if (hero) out.push({ kind: 'person', id: hero.id });
      if (site) out.push({ kind: 'building', id: site.id });
      if (farm) out.push({ kind: 'building', id: farm.id });
      if (temple) out.push({ kind: 'building', id: temple.id });
      if (cr) out.push({ kind: 'creature', id: cr.id });
      if (fa) out.push({ kind: 'fauna', id: fa.id });
      if (rival) out.push({ kind: 'rival', id: rival.id });
      return out;
    });
    for (const s of subjects) {
      await t.ev((sel) => window.__game.controller.select(sel), s);
      await t.frames(2);
      const insp = await t.ev(() => { const e = document.querySelector('.eoh-inspect'); return e ? { hidden: e.hidden, text: e.innerText.trim().length } : null; });
      t.check(insp && !insp.hidden && insp.text > 10, `the inspect panel shows a ${s.kind}`, insp);
      await scan(`inspect panel (${s.kind})`);
      if (s.kind === 'creature' || s.kind === 'rival' || s.kind === 'person') await t.shot(`inspect-${s.kind}`);
    }
    t.check(['person', 'building', 'creature', 'fauna', 'rival'].every((k) => subjects.some((s) => s.kind === k)), 'every kind of subject was available to inspect', subjects.map((s) => s.kind));
    await t.click('.eoh-inspect .eoh-insp-btn[aria-label="Close"]');
    t.check(await t.untilSoft(() => window.__game.controller.selection === null, null, { timeout: 15000 }), 'the inspect panel\'s close button clears the selection');

    // ── context strips: sculpt brush, summon stance, metamorphosis shape, seasons chooser ──
    await t.ev(() => window.__game.sim.debug.unlockAll());
    for (const id of ['raise', 'summon_dryad', 'metamorph', 'ore_gift']) {
      await t.ev((p) => window.__game.controller.selectPower(p), id);
      await t.frames(2);
      t.equal(await t.ev(() => window.__game.controller.selectedPower), id, `${id} can be armed`);
      await scan(`context strip for ${id}`);
      if (id === 'raise' || id === 'metamorph') await t.shot(`strip-${id}`);
      await t.ev(() => window.__game.controller.selectPower(null));
    }

    // ── the docked settings panel (registered by the menus) ──
    const opened = await t.ev(() => window.__game.ui.openPanel('settings'));
    t.check(opened, 'the docked settings panel opens');
    await t.frames(2);
    await scan('docked settings panel');
    await t.shot('panel-settings');
    const hudButton = await t.ev(() => [...document.querySelectorAll('.eoo-hud button')].some((b) => /settings/i.test(b.getAttribute('aria-label') || b.textContent || '')));
    if (!hudButton) t.note('The docked "settings" panel is registered but no HUD button opens it; players reach Settings through the pause menu only.');
    await t.ev(() => window.__game.ui.closePanels());

    // ── the pause menu and the screens behind it ──
    await parkMouse();
    await t.click('.eoh-menu');
    await t.until(() => window.__e2e.uiState().screen === 'pause', null, { timeout: 20000, label: 'the pause menu from the HUD menu button' });
    await scan('pause menu');
    for (const item of [{ label: 'Save', id: 'slots' }, { label: 'Load', id: 'slots' }, { label: 'How to Play', id: null }]) {
      await t.click({ text: item.label, within: '.eoo-pause' });
      const ok = await t.untilSoft(() => window.__e2e.uiState().screen !== 'pause', null, { timeout: 20000 });
      t.check(ok, `"${item.label}" opens from the pause menu`);
      await t.frames(2);
      await scan(`pause → ${item.label}`);
      await t.shot(`pause-${item.label.toLowerCase().replace(/\s+/g, '-')}`);
      await t.key('Escape');
      await t.until(() => window.__e2e.uiState().screen === 'pause', null, { timeout: 20000, label: 'Esc back to the pause menu' });
    }
    await t.click({ text: 'Settings', within: '.eoo-pause' });
    await t.until(() => window.__e2e.uiState().screen === 'settings', null, { timeout: 20000, label: 'the settings screen' });
    const tabs = await t.ev(() => [...document.querySelectorAll('[data-screen="settings"] [role="tab"]')].map((b) => b.textContent.trim()));
    t.equal(tabs, ['Graphics', 'Audio', 'Controls', 'Accessibility', 'Gameplay'], 'settings has its five tabs');
    for (const tab of tabs) {
      await t.click({ text: tab, within: '[data-screen="settings"] [role="tablist"]', tag: '[role="tab"]' });
      await t.frames(1);
      await scan(`settings · ${tab}`);
      await t.shot(`settings-${tab.toLowerCase()}`);
    }
    await t.key('Escape');
    await t.until(() => window.__e2e.uiState().screen === 'pause', null, { timeout: 20000, label: 'Esc back to the pause menu' });
    await t.click({ text: 'Resume', within: '.eoo-pause' });
    await t.until(() => window.__e2e.uiState().screen === null, null, { timeout: 20000, label: 'Resume' });
    t.check(await t.ev(() => !window.__game.paused), 'Resume lets time run again');

    // ── other window sizes ──
    for (const size of [{ width: 1024, height: 640 }, { width: 1920, height: 1080 }]) {
      await page.setViewportSize(size);
      await t.frames(3);
      // Resume (clicked above) hands keyboard focus back to the HUD menu button, and while focus sits on a HUD control
      // Tab walks the controls instead of opening the codex; this block is about layout, so start with focus on the world
      await t.ev(() => { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); });
      await t.key('KeyG'); await t.key('Tab');
      const two = await t.untilSoft(() => { const p = window.__e2e.uiState().panels; return p.includes('god') && p.includes('codex'); }, null, { timeout: 20000 });
      t.check(two, `the godhood panel and the codex open together at ${size.width}×${size.height}`, await panels());
      await t.frames(2);
      await parkMouse();
      await scan(`HUD with panels at ${size.width}×${size.height}`);
      await t.shot(`hud-${size.width}x${size.height}`);
      await t.ev(() => window.__game.ui.closePanels());
      await t.frames(1);
      await scan(`HUD at rest at ${size.width}×${size.height}`);
    }
  },
};
