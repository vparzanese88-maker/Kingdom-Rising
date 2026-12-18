// new-god-flow — from the title screen to a running world using only real clicks and typing, for four gods.
const SAMPLE = [
  { god: 'zeus', godName: 'Zeus', people: 'pedioi', peopleName: 'Pedioi', seed: '7' },
  { god: 'poseidon', godName: 'Poseidon', people: 'thalassioi', peopleName: 'Thalassioi', seed: 'olympus' },
  { god: 'athena', godName: 'Athena', people: 'aithrioi', peopleName: 'Aithrioi', seed: '' },
  { god: 'hades', godName: 'Hades', people: 'drymioi', peopleName: 'Drymioi', seed: '424242' },
];

export default {
  name: 'new-god-flow',
  about: 'Title → god → people → seed → play by real clicks, for 4 gods; the HUD comes up each time.',
  timeout: 2700000,
  async run(t) {
    await t.boot({ noautosave: 1 });
    for (let i = 0; i < SAMPLE.length; i++) {
      const s = SAMPLE[i];
      const mark = t.errorMark();
      await t.until(() => window.__e2e.uiState().screen === 'title', null, { label: 'the title screen' });
      await t.clickText('New God', '.eoo-title-nav');
      await t.until(() => window.__e2e.uiState().screen === 'newgod', null, { label: 'the New God screen' });

      // I · the god
      const gods = await t.ev(() => [...document.querySelectorAll('.eoo-god-card')].map((b) => b.getAttribute('aria-label')));
      if (i === 0) t.equal(gods.length, 12, 'twelve gods are offered');
      await t.click(`.eoo-god-card[aria-label^="${s.godName},"]`);
      const detail = await t.ev(() => ({ name: document.querySelector('.eoo-god-detail .eoo-god-name').textContent, checked: document.querySelector('.eoo-god-card[aria-checked="true"]').getAttribute('aria-label'), bad: window.__e2e.badText(), over: window.__e2e.overflow() }));
      t.equal(detail.name, s.godName, `the detail pane shows ${s.godName}`);
      t.check(detail.checked.startsWith(s.godName), `${s.godName}'s card is the chosen one`, detail.checked);
      t.check(detail.bad.length === 0, `god step (${s.god}) shows no undefined / NaN / [object Object]`, detail.bad);
      t.check(detail.over.length === 0, `god step (${s.god}) fits the viewport`, detail.over);
      if (i === 0) await t.shot('step1-god');
      await t.clickText('Choose a people', '.eoo-menu-foot');

      // II · the people
      await t.until(() => document.querySelectorAll('.eoo-people-card').length > 0, null, { label: 'the people step' });
      if (i === 0) t.equal(await t.ev(() => document.querySelectorAll('.eoo-people-card').length), 4, 'four peoples are offered');
      await t.click(`.eoo-people-card[aria-label^="${s.peopleName},"]`);
      const step2 = await t.ev(() => ({ bad: window.__e2e.badText(), over: window.__e2e.overflow() }));
      t.check(step2.bad.length === 0, `people step (${s.people}) shows no undefined / NaN / [object Object]`, step2.bad);
      t.check(step2.over.length === 0, `people step (${s.people}) fits the viewport`, step2.over);
      if (i === 0) await t.shot('step2-people');
      await t.clickText('Found the world', '.eoo-menu-foot');

      // III · the world
      await t.until(() => !!document.querySelector('#eoo-seed'), null, { label: 'the world step' });
      if (s.seed) { await t.click('#eoo-seed'); await t.page.keyboard.type(s.seed); }
      const step3 = await t.ev(() => ({ you: [...document.querySelectorAll('.eoo-world-summary .eoo-god-name')].map((e) => e.textContent), slots: document.querySelectorAll('.eoo-slot-mini').length, note: document.querySelector('.eoo-slot-note').textContent, seed: document.querySelector('#eoo-seed').value, bad: window.__e2e.badText(), over: window.__e2e.overflow() }));
      t.equal(step3.you, [s.godName, s.peopleName], 'the summary names the chosen god and people');
      t.equal(step3.seed, s.seed, 'the seed field holds what was typed');
      t.equal(step3.slots, 6, 'six save slots are offered');
      t.check(step3.bad.length === 0, `world step (${s.god}) shows no undefined / NaN / [object Object]`, step3.bad);
      t.check(step3.over.length === 0, `world step (${s.god}) fits the viewport`, step3.over);
      if (i === 0) await t.shot('step3-world');
      await t.clickText('Begin', '.eoo-menu-foot');

      // play
      await t.until(() => window.__game.mode === 'play' && window.__e2e.uiState().screens === 0, null, { timeout: 180000, label: `the ${s.god} run to start` });
      await t.frames(4);
      const play = await t.ev(() => {
        const g = window.__game, st = g.state, q = (x) => document.querySelector(x);
        const vis = (el) => !!el && el.getClientRects().length > 0;
        return {
          sum: window.__e2e.summary(), slot: g.slot, ui: window.__e2e.uiState(),
          top: vis(q('.eoh-top')), plate: q('.eoh-plate') ? q('.eoh-plate').textContent : '', hotbar: [...document.querySelectorAll('.eoh-hotbar-row .eoh-slot[data-slot]')].length,
          hotbarIds: st.god.hotbar.slice(), unlocked: Object.keys(st.god.unlocked).filter((k) => st.god.unlocked[k]),
          canSig: g.sim.canCast('sig_' + st.god.id), rig: g.engine.cameraRig.mode, people: st.people.length, buildings: st.buildings.length,
          bad: window.__e2e.badText('.eoo-layer-hud'), over: window.__e2e.overflow(), nonFinite: window.__e2e.nonFinite(),
        };
      });
      t.equal(play.sum.god, s.god, `the run's god is ${s.god}`);
      t.equal(play.sum.people, s.people, `the run's people are ${s.people}`);
      if (/^\d+$/.test(s.seed)) t.equal(play.sum.seed, Number(s.seed), 'a numeric seed is used as typed');
      else t.check(play.sum.seed > 0, 'the world has a seed', play.sum.seed);
      t.check(play.ui.hudVisible && play.top, `the HUD is up for ${s.god}`);
      t.check(play.plate.includes(s.godName), `the god plate names ${s.godName}`, play.plate.slice(0, 80));
      t.equal(play.hotbar, 10, 'the hotbar has ten slots');
      t.check(play.hotbarIds.filter(Boolean).length >= 5, 'the hotbar starts with powers on it', play.hotbarIds);
      t.check(play.canSig.ok === true, `${s.godName}'s signature power is usable from the first moment`, play.canSig);
      t.check(play.people > 0 && play.buildings > 0, 'a founding band and its first hearth exist', { people: play.people, buildings: play.buildings });
      t.check(play.sum.civName && play.sum.civName.length > 1, 'the settlement has a name', play.sum.civName);
      t.equal(play.rig, 'divine', 'the camera is the god\'s');
      t.check(typeof play.slot === 'number', 'the run is tied to a save slot', play.slot);
      t.check(play.bad.length === 0, `the HUD (${s.god}) shows no undefined / NaN / [object Object]`, play.bad);
      t.check(play.over.length === 0, `the HUD (${s.god}) fits the viewport`, play.over);
      t.check(play.nonFinite.length === 0, 'the new world has only finite numbers', play.nonFinite);
      await t.shot(`play-${s.god}`);
      t.noErrorsSince(mark, `while founding ${s.god}'s world`);

      // back to the title through the pause menu
      await t.until(() => !window.__game.ui.isModalOpen(), null, { timeout: 30000, label: 'no dialog in the way' }).catch(() => {});
      await t.page.mouse.move(640, 300);
      await t.key('Escape');
      const paused = await t.untilSoft(() => window.__e2e.uiState().screen === 'pause', null, { timeout: 20000 });
      if (!paused) { await t.key('Escape'); await t.until(() => window.__e2e.uiState().screen === 'pause', null, { timeout: 20000, label: 'the pause menu on Esc' }); }
      t.check(await t.ev(() => window.__game.paused), 'time stops while the pause menu is open');
      if (i === 0) await t.shot('pause-menu');
      await t.clickText('Exit to Title', '.eoo-pause');
      await t.until(() => window.__game.mode === 'menu', null, { timeout: 60000, label: 'the return to the title' });
    }
    // every run was saved to its own slot on the way
    await t.until(() => [...document.querySelectorAll('.eoo-title-nav button')].some((b) => /Continue/.test(b.textContent)), null, { timeout: 20000, label: 'Continue to appear on the title' });
    const saves = await t.ev(async () => (await window.__game.save.list()).map((m) => ({ slot: m.slot, god: m.godId })));
    t.check(SAMPLE.every((s) => saves.some((m) => m.god === s.god && typeof m.slot === 'number')), 'each of the four runs sits in a numbered save slot', saves);
    await t.shot('title-with-continue');
  },
};
