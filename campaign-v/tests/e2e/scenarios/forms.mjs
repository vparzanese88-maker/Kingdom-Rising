// forms — the god descends into each of the 13 animal forms through the HUD's form picker (real clicks), moves the
// body with the keyboard, performs the form's act with its key, and ascends again with the descend key.
import { startPlay } from '../lib/play.mjs';
import { statsPng } from '../lib/png.mjs';

export default {
  name: 'forms',
  about: 'Descend into each of the 13 forms by the form picker, move with keys, act (E), ascend (F).',
  timeout: 3600000,
  async run(t) {
    await startPlay(t, { nostory: 1, time: 0.45 });
    const page = t.page;
    const setup = await t.ev(() => {
      const g = window.__game;
      g.sim.debug.unlockAll();
      g.debugAdvance(5);
      window.__formActs = [];
      window.__formChanges = [];
      g.events.on('form:action', (e) => window.__formActs.push({ form: e.form && (e.form.type || e.form.id), action: e.action && (e.action.id || e.action), n: e.n }));
      g.events.on('form:changed', (e) => window.__formChanges.push(e.form ? (e.form.type || e.form.kind) : null));
      return { forms: Object.keys(g.state.god.forms).filter((k) => g.state.god.forms[k]) };
    });
    t.equal(setup.forms.length, 13, 'after unlockAll all 13 forms are known');

    const results = [];
    const FORMS = ['eagle', 'owl', 'raven', 'swan', 'peacock', 'wolf', 'stag', 'bull', 'horse', 'lion', 'boar', 'serpent', 'dolphin'];
    for (const id of FORMS) {
      const mark = t.errorMark();
      const res = { id, descended: false, moved: 0, acted: false, ascended: false, camera: null };
      try {
        // the descent happens where the god is looking: water for the dolphin, open land for the others
        const spot = await t.ev((f) => (f === 'dolphin' ? window.__e2e.target('sea') : window.__e2e.target('land')), id);
        if (!t.check(!!spot, `${id}: a place to descend exists`)) { results.push(res); continue; }
        await t.lookAt(spot.x, spot.z, { dist: 180, pitch: 0.8 });
        await page.mouse.move(640, 330);
        await t.click('.eoh-descend');
        await t.until(() => { const p = document.querySelector('.eoh-formpicker'); return !!p && !p.hidden; }, null, { timeout: 15000, label: 'the form picker' });
        const name = await t.ev((f) => { const b = [...document.querySelectorAll('.eoh-formopt')].find((x) => /^Descend as /.test(x.getAttribute('aria-label') || '') && x.querySelector('.eoh-formopt-name') && x.querySelector('.eoh-formopt-name').textContent.toLowerCase() === f); return b ? b.getAttribute('aria-label') : null; }, id);
        if (!t.check(!!name, `${id}: the picker offers the form`)) { await t.key('Escape'); results.push(res); continue; }
        await t.click(`.eoh-formopt[aria-label="${name}"]`);
        res.descended = await t.untilSoft((f) => { const fm = window.__game.state.god.form; return !!fm && fm.type === f; }, id, { timeout: 20000 });
        t.check(res.descended, `${id}: clicking it in the picker puts the god in the body`, await t.ev(() => window.__game.state.god.form));
        if (!res.descended) { results.push(res); continue; }
        await t.frames(3);
        const s0 = await t.ev(() => { const f = window.__game.state.god.form; const rig = window.__game.engine.cameraRig; return { x: f.x, y: f.y, z: f.z, cam: rig.mode, hud: !!document.querySelector('.eoh-formhud, .eoh-form-hud, [data-form-hud]'), btn: (document.querySelector('.eoh-descend') || {}).textContent || '' }; });
        res.camera = s0.cam;
        t.check(s0.cam === 'follow', `${id}: the camera follows the body`, s0.cam);

        // walk / fly / swim forward with W (fliers also climb with Space), sprint with Shift
        await page.keyboard.down('KeyW');
        if (['eagle', 'owl', 'raven', 'swan'].includes(id)) await t.holdKey('Space', 2);
        await page.keyboard.down('ShiftLeft');
        await t.frames(5);
        await page.keyboard.up('ShiftLeft');
        await page.keyboard.up('KeyW');
        await t.frames(2);
        const s1 = await t.ev(() => { const f = window.__game.state.god.form; return { x: f.x, y: f.y, z: f.z }; });
        res.moved = +Math.hypot(s1.x - s0.x, s1.z - s0.z).toFixed(1);
        res.climbed = +(s1.y - s0.y).toFixed(1);
        t.check(res.moved > 2, `${id}: W (and Shift) moves the body`, { from: s0, to: s1 });
        t.check([s1.x, s1.y, s1.z].every(Number.isFinite), `${id}: the body's position stays finite`, s1);
        if (['eagle', 'wolf', 'serpent', 'dolphin'].includes(id)) await t.shot(`form-${id}`);

        // the form's act
        const n0 = await t.ev(() => window.__formActs.length);
        await t.key('KeyE');
        res.acted = await t.untilSoft((n) => window.__formActs.length > n, n0, { timeout: 15000 });
        t.check(res.acted, `${id}: E performs the form's act ('form:action')`, await t.ev(() => window.__formActs.slice(-1)));
        if (res.acted) res.action = await t.ev(() => window.__formActs[window.__formActs.length - 1].action);
        await t.frames(2);

        // ascend with the descend key
        await t.key('KeyF');
        res.ascended = await t.untilSoft(() => window.__game.state.god.form === null, null, { timeout: 15000 });
        t.check(res.ascended, `${id}: F ascends again`);
        await t.frames(2);
        const back = await t.ev(() => window.__game.engine.cameraRig.mode);
        t.check(back === 'divine', `${id}: the divine camera returns after ascending`, back);
      } catch (e) {
        t.check(false, `${id}: the form test ran to the end`, String(e.message).split('\n')[0]);
        await t.ev(() => { try { if (window.__game.state.god.form) window.__game.sim.ascend(); } catch (err) { /* ignore */ } }).catch(() => {});
        for (const k of ['KeyW', 'ShiftLeft', 'Space']) await page.keyboard.up(k).catch(() => {});
      }
      t.noErrorsSince(mark, `while in the ${id} form`);
      results.push(res);
    }
    t.data('forms', results);
    const ui = await t.ev(() => ({ bad: window.__e2e.badText(), nonFinite: window.__e2e.nonFinite() }));
    t.check(ui.bad.length === 0, 'no undefined / NaN / [object Object] in the interface after the forms', ui.bad);
    t.check(ui.nonFinite.length === 0, 'no non-finite numbers after the forms', ui.nonFinite);
    const png = await t.shot('after-forms');
    t.check(statsPng(png).lumaStd > 8, 'the view after ascending is a real picture');
  },
};
