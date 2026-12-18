// gamepad — Playwright has no gamepad device, so the Gamepad API is stood in for before the game boots
// (installFakeGamepad: navigator.getGamepads() returns one "standard" pad whose buttons and sticks the test sets).
// The game's own polling, mapping and controller code are exercised unchanged: the left stick pans, the bumpers walk
// the hotbar, A casts the armed power at the reticle, B cancels, Y descends and ascends, the left stick moves the
// animal body, Start pauses.
import { installFakeGamepad } from '../lib/inpage.mjs';
import { startPlay } from '../lib/play.mjs';

export default {
  name: 'gamepad',
  about: 'A stand-in standard gamepad drives panning, the hotbar, casting, cancel, descend/ascend, form movement and pause.',
  timeout: 1800000,
  async run(t) {
    await t.context.addInitScript(installFakeGamepad);
    await startPlay(t, { nostory: 1, time: 0.5 });
    const page = t.page;
    const pad = (fn, ...args) => t.ev(([f, a]) => window.__pad[f](...a), [fn, args]);
    const tap = async (i, frames = 2) => { await pad('press', i); await t.frames(frames); await pad('release', i); await t.frames(2); };
    const stub = await t.ev(() => ({ pads: navigator.getGamepads().filter(Boolean).length, mapping: navigator.getGamepads()[0].mapping }));
    t.check(stub.pads === 1 && stub.mapping === 'standard', 'the stand-in pad is visible to the page', stub);
    await page.mouse.move(640, 330);
    await t.ev(() => window.__game.sim.debug.setLevel(6));

    // ── left stick pans ──
    const f0 = await t.ev(() => { const f = window.__game.engine.cameraRig.focus; return { x: f.x, z: f.z }; });
    await pad('axis', 0, 0.9);
    await t.frames(10);
    await pad('axis', 0, 0);
    await t.frames(2);
    const f1 = await t.ev(() => { const f = window.__game.engine.cameraRig.focus; return { x: f.x, z: f.z, device: window.__game.input.device, connected: window.__game.input.pad && window.__game.input.pad.connected }; });
    t.check(Math.hypot(f1.x - f0.x, f1.z - f0.z) > 3, 'the left stick pans the divine camera', { f0, f1 });
    t.check(f1.device === 'gamepad', 'the input reports the gamepad as the device in use', f1.device);

    // ── right stick turns ──
    const y0 = await t.ev(() => window.__game.engine.cameraRig.yaw);
    await pad('axis', 2, 0.9); await t.frames(8); await pad('axis', 2, 0); await t.frames(2);
    const y1 = await t.ev(() => window.__game.engine.cameraRig.yaw);
    t.check(Math.abs(y1 - y0) > 0.05, 'the right stick turns the camera', [y0, y1]);

    // ── bumpers walk the hotbar; A casts at the reticle; B puts the power away ──
    const bar = await t.ev(() => window.__game.state.god.hotbar.slice());
    await tap(5);
    const s1 = await t.ev(() => window.__game.controller.selectedPower);
    await tap(5);
    const s2 = await t.ev(() => window.__game.controller.selectedPower);
    t.check(!!s1 && !!s2 && s1 !== s2, 'RB arms the next power on the hotbar', { bar, s1, s2 });
    await tap(4);
    t.equal(await t.ev(() => window.__game.controller.selectedPower), s1, 'LB goes back to the previous power');
    // arm the Thunderbolt and aim the centre of the view at open land
    const land = await t.ev(() => window.__e2e.target('land'));
    await t.lookAt(land.x, land.z, { dist: 220, pitch: 0.85 });
    await t.ev(() => { window.__casts = []; window.__game.events.on('power:cast', (e) => window.__casts.push(e.powerId)); const c = window.__game.controller; c.selectPower(null); c.selectPower('lightning'); });
    t.equal(await t.ev(() => window.__game.controller.selectedPower), 'lightning', 'the Thunderbolt is armed for the pad cast');
    await tap(0, 3);
    const cast = await t.untilSoft(() => window.__casts.includes('lightning'), null, { timeout: 15000 });
    t.check(cast, 'A casts the armed power at the reticle', await t.ev(() => window.__casts));
    await t.shot('pad-cast');
    await t.ev(() => { const c = window.__game.controller; if (c.selectedPower !== 'lightning') c.selectPower('lightning'); });
    await tap(1);
    t.equal(await t.ev(() => window.__game.controller.selectedPower), null, 'B puts the armed power away');

    // ── Y descends, the left stick moves the body, Y ascends ──
    await tap(3, 3);
    const inForm = await t.untilSoft(() => !!window.__game.state.god.form, null, { timeout: 15000 });
    t.check(inForm, 'Y descends into an animal form', await t.ev(() => window.__game.state.god.form && window.__game.state.god.form.type));
    if (inForm) {
      const p0 = await t.ev(() => { const f = window.__game.state.god.form; return { x: f.x, z: f.z }; });
      await pad('axis', 1, -1); await t.frames(10); await pad('axis', 1, 0); await t.frames(2);
      const p1 = await t.ev(() => { const f = window.__game.state.god.form; return { x: f.x, z: f.z }; });
      t.check(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 1.5, 'the left stick moves the animal body', { p0, p1 });
      await t.shot('pad-form');
      await tap(3, 3);
      t.check(await t.untilSoft(() => window.__game.state.god.form === null, null, { timeout: 15000 }), 'Y ascends again');
    }

    // ── Start pauses and resumes time ──
    const paused0 = await t.ev(() => window.__game.paused);
    await tap(9);
    const paused1 = await t.ev(() => window.__game.paused);
    t.check(paused1 !== paused0, 'Start pauses time', [paused0, paused1]);
    await tap(9);
    t.equal(await t.ev(() => window.__game.paused), paused0, 'Start resumes time');
    await t.ev(() => window.__pad.reset());
    const bad = await t.ev(() => window.__e2e.badText());
    t.check(bad.length === 0, 'no undefined / NaN / [object Object] after gamepad play', bad);
    t.note('Playwright cannot emulate a physical gamepad; navigator.getGamepads() was replaced by a scripted standard-mapping pad (tests/e2e/lib/inpage.mjs installFakeGamepad). The game\'s polling and mapping code ran unchanged.');
  },
};
