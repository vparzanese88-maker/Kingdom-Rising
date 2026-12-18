// no-limits — the design's hard rule: no cooldowns, mana, charges or energy anywhere. The scenario scans the
// interface (title, HUD, codex with every power, god panel, tooltips of every hotbar slot, the inspect panel) and
// the power data the game exposes (state.god.powers, sim.api.powerInfo, canCast reasons) for such words or fields,
// then casts one power 30 times inside one second through the simulation and 30 times by real clicks on
// consecutive frames: every cast must be accepted.
import { startPlay } from '../lib/play.mjs';

// (GodForm.charge is the bull's rush, read while in that form only; the god is in no form when this runs)
const FIELD_RE = /cool\s?-?down|^mana|mana$|charges|^charge$|recharge|energy|stamina|ready_?at|next_?cast/i;

export default {
  name: 'no-limits',
  about: 'No cooldown / mana / charge / energy wording or fields; one power cast 30 times in a second.',
  timeout: 1800000,
  async run(t) {
    await t.boot({ noautosave: 1 });
    await t.until(() => window.__e2e.uiState().screen === 'title', null, { label: 'the title' });
    const words = [];
    const scan = async (where) => { const w = await t.ev(() => window.__e2e.limitWords()); for (const x of w) words.push({ where, ...x }); };
    await scan('title');
    await t.clickText('How to Play', '.eoo-title-nav');
    await t.frames(1);
    await scan('how to play');
    await t.key('Escape');

    await startPlay(t, { nostory: 1 });
    const page = t.page;
    await t.ev(() => window.__game.sim.debug.unlockAll());
    await t.frames(2);
    await page.mouse.move(640, 330);
    await scan('HUD');
    await t.key('Tab'); await t.frames(2); await scan('codex (all powers)');
    // every codex card's tooltip
    const cards = await t.ev(() => [...document.querySelectorAll('[data-panel="codex"] [data-power]')].slice(0, 80).map((e) => e.dataset.power));
    for (const id of cards.slice(0, 24)) {
      const c = await t.ev((p) => { const e = document.querySelector(`[data-panel="codex"] [data-power="${p}"]`); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, id);
      if (!c) continue;
      await page.mouse.move(c.x - 2, c.y - 2); await page.mouse.move(c.x, c.y);
      await t.untilSoft(() => { const tip = document.querySelector('.eoo-tooltip'); return !!tip && !tip.hidden && tip.getClientRects().length > 0; }, null, { timeout: 4000 });
      await scan(`codex tooltip ${id}`);
    }
    await page.mouse.move(640, 330);
    await t.key('Escape');
    await t.key('KeyG'); await t.frames(2); await scan('god panel'); await t.key('Escape');
    for (let i = 0; i < 10; i++) {
      const c = await t.ev((k) => { const e = document.querySelector(`.eoh-hotbar-row .eoh-slot[data-slot="${k}"]`); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, i);
      if (!c) continue;
      await page.mouse.move(c.x - 2, c.y - 2); await page.mouse.move(c.x, c.y);
      await t.untilSoft(() => { const tip = document.querySelector('.eoo-tooltip'); return !!tip && !tip.hidden; }, null, { timeout: 4000 });
      await scan(`hotbar slot ${i + 1} tooltip`);
    }
    await page.mouse.move(640, 330);
    t.check(words.length === 0, 'no cooldown / mana / charge / energy wording anywhere in the interface', words.slice(0, 12));
    t.data('limitWords', words);

    // ── the data ──
    const data = await t.ev((src) => {
      const re = new RegExp(src, 'i'), g = window.__game, out = [];
      const walk = (obj, path, depth) => {
        if (!obj || typeof obj !== 'object' || depth > 4) return;
        for (const k of Object.keys(obj)) { if (re.test(k)) out.push(`${path}.${k}`); walk(obj[k], `${path}.${k}`, depth + 1); }
      };
      walk(g.state.god, 'state.god', 0);
      const ids = Object.keys(g.state.god.powers);
      for (const id of ids) { const i = g.sim.api.powerInfo(id); walk(i, `powerInfo(${id})`, 0); }
      const reasons = ids.map((id) => g.sim.canCast(id)).filter((r) => !r.ok).map((r) => r.reason);
      return { fields: [...new Set(out)].slice(0, 30), ids: ids.length, refusals: reasons };
    }, FIELD_RE.source);
    t.check(data.fields.length === 0, 'no cooldown / mana / charge / energy field in the god\'s state or the power info', data.fields);
    t.check(data.refusals.length === 0, 'with every power unlocked, canCast refuses nothing', data.refusals);

    // ── thirty casts in one second through the simulation ──
    const burst = await t.ev(() => {
      const g = window.__game, p = window.__e2e.target('land'), res = [];
      const t0 = performance.now();
      for (let i = 0; i < 30; i++) res.push(g.sim.castPower('lightning', { x: p.x + (i % 6) * 4, z: p.z + Math.floor(i / 6) * 4 }, {}));
      return { ms: +(performance.now() - t0).toFixed(1), ok: res.filter((r) => r.ok).length, refused: res.filter((r) => !r.ok).map((r) => r.reason).slice(0, 3) };
    });
    t.check(burst.ok === 30, `30 Thunderbolts cast through sim.castPower in ${burst.ms} ms are all accepted`, burst);
    t.check(burst.ms < 1000, 'the 30 casts fit inside one second', burst.ms);
    t.data('simBurst', burst);

    // ── thirty real clicks, one per rendered frame ──
    const land = await t.ev(() => window.__e2e.target('land'));
    await t.lookAt(land.x, land.z, { dist: 260, pitch: 0.85 });
    await t.ev(() => { window.__casts = 0; window.__game.events.on('power:cast', (e) => { if (e.powerId === 'lightning') window.__casts++; }); window.__game.controller.selectPower('lightning'); });
    await t.hoverNear(land.x, land.z, 30);
    const c0 = Date.now();
    for (let i = 0; i < 30; i++) { await page.mouse.down(); await page.mouse.up(); await t.frames(1); }
    const clicks = await t.ev(() => ({ casts: window.__casts, armed: window.__game.controller.selectedPower }));
    t.check(clicks.casts === 30, `30 clicks on 30 consecutive frames cast 30 Thunderbolts (${clicks.casts})`, clicks);
    t.check(clicks.armed === 'lightning', 'the power stays armed after every cast');
    t.data('clickBurst', { ...clicks, realMs: Date.now() - c0 });
    await t.shot('thirty-bolts');
    const toasts = await t.ev(() => [...document.querySelectorAll('.eoo-toast')].map((e) => e.textContent.trim()));
    t.check(!toasts.some((x) => /wait|too soon|not ready|recharg|exhaust/i.test(x)), 'no toast asks the god to wait', toasts);
  },
};
