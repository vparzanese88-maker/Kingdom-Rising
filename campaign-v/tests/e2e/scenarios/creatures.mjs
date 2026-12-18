// creatures — every creature type in the data table is brought into the world: the summonable ones with their
// summon power armed through the controller and a real click on the ground, the rest (shades, earthborn, the Titan)
// through sim.api.spawnCreature. Each one is checked to exist, be drawn and be finite; one is given a move order by
// selecting it and right-clicking the ground, a stance through the inspect panel, then possessed (inspect panel
// "Possess"), steered with W and left with F; another is banished with the inspect panel's "Banish".
import { startPlay } from '../lib/play.mjs';

const SUMMONED = ['dryad', 'pegasus', 'centaur', 'harpy', 'minotaur', 'gryphon', 'cyclops', 'cerberus', 'chimera', 'phoenix', 'hydra', 'colossus', 'kraken', 'dragon'];

export default {
  name: 'creatures',
  about: 'Summon each of the 17 creature types (14 by their summon power, shades, earthborn and the Titan by spawnCreature), order one, possess one, banish one.',
  timeout: 3600000,
  async run(t) {
    await startPlay(t, { nostory: 1, time: 0.45 });
    const page = t.page;
    const setup = await t.ev(() => {
      const g = window.__game;
      g.sim.debug.unlockAll();
      g.sim.api.setWildCreatures?.(false);
      g.debugAdvance(5);
      // every type the beasts module knows, read from its own showcase (then removed again)
      const c = g.state.civ.center;
      const show = g.sim.debug.showcaseCreatures ? g.sim.debug.showcaseCreatures(c.x + 2000, c.z) : [];
      const types = [...new Set(show.map((s) => s.type))];
      for (const s of show) { const cr = g.state.creatures.find((x) => x.id === s.id); if (cr) g.sim.api.banishCreature(cr); }
      g.debugAdvance(0.5);
      // every death and removal is kept, so a creature that is gone before it can be looked at says why
      window.__crDeaths = [];
      g.events.on('creature:died', (e) => window.__crDeaths.push({ ev: 'died', id: e.c && e.c.id, type: e.c && e.c.type, cause: e.cause, byGod: e.byGod, t: +g.state.time.t.toFixed(1) }));
      g.events.on('creature:removed', (e) => window.__crDeaths.push({ ev: 'removed', id: e.c && e.c.id, type: e.c && e.c.type, reason: e.reason, t: +g.state.time.t.toFixed(1) }));
      return { types, left: g.state.creatures.length };
    });
    t.data('typesInGame', setup.types);
    const types = setup.types;
    t.check(types.length === 17, `the game knows 17 creature types, the Titan included (showcase lists ${setup.types.length})`, setup.types);

    const results = [];
    for (const type of [...new Set([...SUMMONED, ...types])]) {
      const mark = t.errorMark();
      const res = { type, via: '', ok: false, drawn: false };
      try {
        if (!SUMMONED.includes(type)) {
          // a 60-hp shade or an earthborn set down beside the ravaging hydra or drakon summoned before it is torn apart
          // within a frame or two (guard and ravage stances fight, whoever owns them): clear the field first, and let
          // the banished bodies dissolve out of the picture
          const cleared = await t.ev(() => { const g = window.__game, L = g.state.creatures.filter((c) => c.alive !== false); for (const c of L) g.sim.api.banishCreature(c); if (L.length) g.debugAdvance(12); return L.map((c) => c.type + ':' + c.stance); });
          if (cleared.length) { t.note(`before the ${type}: banished ${cleared.join(', ')}`); await t.frames(4); }
        }
        const n0 = await t.ev((ty) => ({ all: window.__game.state.creatures.filter((c) => c.alive !== false && c.type === ty).length, rigs: window.__game.creatures && window.__game.creatures.count ? window.__game.creatures.count() : null }), type);
        if (SUMMONED.includes(type)) {
          const spot = await t.ev((ty) => window.__e2e.target(ty === 'kraken' ? 'sea' : 'land'), type);
          if (!t.check(!!spot, `${type}: a place to summon it exists`)) { results.push(res); continue; }
          await t.lookAt(spot.x, spot.z, { dist: 220, pitch: 0.85 });
          const armed = await t.ev((p) => window.__game.controller.selectPower(p), 'summon_' + type);
          t.check(armed !== false && (await t.ev(() => window.__game.controller.selectedPower)) === 'summon_' + type, `${type}: the controller arms summon_${type}`);
          await t.hoverNear(spot.x, spot.z, 30);
          await page.mouse.down(); await page.mouse.up();
          res.via = 'summon power + click';
          await t.frames(2);
          await t.ev(() => window.__game.controller.selectPower(null));
        } else {
          res.spawn = await t.ev((ty) => { const g = window.__game, p = window.__e2e.target('land'); const c = g.sim.api.spawnCreature(ty, p.x, p.z, { owner: 'god', stance: 'guard' }); const cc = g.state.civ.center; return { x: +p.x.toFixed(1), z: +p.z.toFixed(1), id: c && c.id, fromCity: +Math.hypot(p.x - cc.x, p.z - cc.z).toFixed(0), t: +g.state.time.t.toFixed(1), others: g.state.creatures.filter((o) => o.alive !== false && o !== c).map((o) => ({ type: o.type, owner: o.owner, stance: o.stance, d: +Math.hypot(o.x - p.x, o.z - p.z).toFixed(0) })), hazards: (g.state.hazards || []).map((h) => ({ kind: h.kind, d: +Math.hypot(h.x - p.x, h.z - p.z).toFixed(0), r: h.r })) }; }, type);
          res.via = 'sim.api.spawnCreature';
        }
        res.ok = await t.untilSoft(([ty, n]) => window.__game.state.creatures.filter((c) => c.alive !== false && c.type === ty).length > n, [type, n0.all], { timeout: 15000 });
        t.check(res.ok, `${type}: it appears in the world (${res.via})`);
        if (res.ok) {
          await t.frames(3);
          const info = await t.ev((ty) => {
            const g = window.__game, list = g.state.creatures.filter((c) => c.alive !== false && c.type === ty), c = list[list.length - 1];
            if (!c) return { gone: true, t: +g.state.time.t.toFixed(1), all: g.state.creatures.filter((x) => x.type === ty).map((x) => ({ id: x.id, alive: x.alive, hp: x.hp, cause: x.data && x.data.cause })), deaths: window.__crDeaths.filter((d) => d.type === ty) };
            const obj = g.creatures && g.creatures.getObject ? g.creatures.getObject(c.id) : undefined;
            return { id: c.id, x: c.x, y: c.y, z: c.z, owner: c.owner, stance: c.stance, hp: c.hp, rigs: g.creatures && g.creatures.count ? g.creatures.count() : null, rig: obj === undefined ? undefined : !!obj && obj.visible !== false, finite: [c.x, c.y, c.z, c.hp].every(Number.isFinite) };
          }, type);
          if (!t.check(!info.gone, `${type}: it is still in the world three frames after it appeared`, info)) throw new Error(`the ${type} was gone three frames after it appeared`);
          // its own rig, looked up by id (a bare rig count also moves as earlier, banished creatures dissolve away)
          res.drawn = info.rig !== undefined ? info.rig : info.rigs === null ? null : info.rigs > (n0.rigs || 0);
          t.check(info.finite, `${type}: position and health are finite`, info);
          t.check(res.drawn !== false, `${type}: the creature renderer draws it (it has a visible rig of its own)`, { id: info.id, rig: info.rig, rigsBefore: n0.rigs, rigsAfter: info.rigs });
          res.id = info.id;
          await t.lookAt(info.x, info.z, { dist: type === 'kraken' || type === 'colossus' || type === 'titan' ? 160 : 60, pitch: 0.55 });
          await t.frames(2);
          if (['minotaur', 'hydra', 'kraken', 'dragon', 'titan', 'shade'].includes(type)) await t.shot(`creature-${type}`);
        }
      } catch (e) {
        t.check(false, `${type}: the creature test ran to the end`, String(e.message).split('\n')[0]);
        await t.ev(() => window.__game.controller.selectPower(null)).catch(() => {});
      }
      t.noErrorsSince(mark, `while bringing in the ${type}`);
      results.push(res);
      // keep the world from filling with monsters that wreck it: every few, banish what is there
      if (results.length % 5 === 0) await t.ev(() => { const g = window.__game; for (const c of g.state.creatures.slice()) if (c.alive !== false) g.sim.api.banishCreature(c); g.debugAdvance(0.5); });
    }
    t.data('creatures', results);
    await t.ev(() => { const g = window.__game; for (const c of g.state.creatures.slice()) if (c.alive !== false) g.sim.api.banishCreature(c); g.debugAdvance(0.5); });
    // banished creatures leave the picture too, once any death or banishing animation has had time to play
    await t.ev(() => window.__game.debugAdvance(12));
    await t.frames(4);
    const left = await t.ev(() => { const g = window.__game; return { living: g.state.creatures.filter((c) => c.alive !== false).map((c) => c.type), rigs: g.creatures && g.creatures.count ? g.creatures.count() : null }; });
    t.check(left.rigs === null || left.rigs <= left.living.length, 'after every creature is banished and 12 s pass, no creature rig is left drawn', left);

    // ── order: select a centaur by clicking it, right-click the ground ──
    const mark = t.errorMark();
    const cen = await t.ev(() => { const g = window.__game, p = window.__e2e.openLand(g.state.civ.center.x, g.state.civ.center.z, 120, 900, 60); const c = g.sim.api.spawnCreature('centaur', p.x, p.z, { owner: 'god', stance: 'guard' }); g.sim.api.commandCreature(c.id, { stance: 'guard' }); return { id: c.id, x: c.x, z: c.z }; });
    // time stands still while aiming, so the centaur cannot wander out from under the cursor
    await t.ev(() => window.__game.setPaused(true));
    await t.lookAt(cen.x, cen.z, { dist: 60, pitch: 0.75 });
    const live = await t.ev((id) => { const c = window.__game.state.creatures.find((x) => x.id === id); return { x: c.x, y: c.y, z: c.z }; }, cen.id);
    await t.lookAt(live.x, live.z, { dist: 60, pitch: 0.75 });
    const at = await t.aim(live.x, live.z, live.y + 1.4);
    await t.frames(2);
    await page.mouse.down(); await page.mouse.up();
    let selected = await t.untilSoft((id) => { const s = window.__game.controller.selection; return !!s && s.kind === 'creature' && s.id === id; }, cen.id, { timeout: 15000 });
    if (!selected) { await t.shot('centaur-click-missed'); t.note(`clicked at screen ${at.x},${at.y} (the centaur's chest, visible: ${at.visible}); selection: ${JSON.stringify(await t.ev(() => window.__game.controller.selection))}`); }
    await t.ev(() => window.__game.setPaused(false));
    if (!selected) { t.note('clicking the centaur did not select it; selected through controller.select instead'); await t.ev((id) => window.__game.controller.select({ kind: 'creature', id }), cen.id); }
    t.check(selected, 'clicking a creature selects it');
    await t.frames(2);
    const inspect = await t.ev(() => { const e = document.querySelector('.eoh-inspect'); return e ? { hidden: e.hidden, text: e.innerText.slice(0, 200) } : null; });
    t.check(inspect && !inspect.hidden && /centaur/i.test(inspect.text), 'the inspect panel shows the centaur', inspect);
    await t.shot('creature-selected');
    // frame both the centaur and the spot (60 m from the camera the spot would lie off-screen), then point at the spot
    const dest = await t.ev((c) => window.__e2e.openLand(c.x + 40, c.z + 40, 0, 300, 10), live);
    await t.lookAt((live.x + dest.x) / 2, (live.z + dest.z) / 2, { dist: 150, pitch: 0.85 });
    const destAt = await t.aim(dest.x, dest.z);
    const hovered = await t.hoverNear(dest.x, dest.z, 25);
    if (!hovered) t.note(`the cursor at ${destAt.x},${destAt.y} did not hover the ordered spot: ${JSON.stringify(await t.ev(() => window.__game.controller.hover))}`);
    await t.ev(() => { window.__orders = []; window.__game.events.on('creature:order', (e) => window.__orders.push(e.order)); });
    await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
    const ordered = await t.untilSoft(() => window.__orders.length > 0, null, { timeout: 10000 });
    t.check(ordered, 'right-clicking the ground gives the selected creature a move order', await t.ev(() => window.__orders));
    const d0 = Math.hypot(dest.x - live.x, dest.z - live.z);
    await t.ev(() => window.__game.debugAdvance(6));
    await t.frames(2);
    const after = await t.ev((id) => { const c = window.__game.state.creatures.find((x) => x.id === id); return c ? { x: c.x, z: c.z } : null; }, cen.id);
    const d1 = after ? Math.hypot(dest.x - after.x, dest.z - after.z) : Infinity;
    t.check(d1 < d0 - 10, 'the centaur walks towards the ordered spot', { before: +d0.toFixed(1), after: +d1.toFixed(1) });
    // a stance through the inspect panel
    const stanceBtn = await t.ev(() => { const b = [...document.querySelectorAll('.eoh-insp-stances button')].find((x) => /roam|wander/i.test(x.textContent)); return b ? b.textContent.trim() : null; });
    if (t.check(!!stanceBtn, 'the inspect panel offers stances')) {
      // The panel's "Posted at" and "Hunting" rows come and go as the centaur arrives or picks a foe, which moves the
      // stance buttons by a row; at a few frames a second that can happen between finding the button and pressing it.
      // A player gives orders with time stopped too: pause so the panel holds still, then demand the very stance chosen.
      await t.ev(() => window.__game.setPaused(true));
      await t.frames(2);
      await t.ev(() => { const s = window.__game.sim; window.__cmdLog = []; if (!s.__cmdWrapped) { const f = s.commandCreature.bind(s); s.__cmdWrapped = true; s.commandCreature = (id, o) => { const r = f(id, o); window.__cmdLog.push({ id, o, r }); return r; }; } });
      const want = stanceBtn.toLowerCase();
      const hit = await t.click({ text: stanceBtn, within: '.eoh-insp-stances' });
      await t.frames(2);
      const post = await t.ev((id) => { const c = window.__game.state.creatures.find((x) => x.id === id); return { stance: c.stance, cmds: window.__cmdLog, sel: window.__game.controller.selection }; }, cen.id);
      await t.ev(() => window.__game.setPaused(false));
      t.data('stanceClick', { hit, post });
      t.check(post.stance === want, `choosing "${stanceBtn}" in the inspect panel gives the creature that stance`, post);
    }
    t.noErrorsSince(mark, 'while ordering the centaur');

    // ── possess through the inspect panel, steer it, leave it ──
    await t.ev((id) => window.__game.controller.select({ kind: 'creature', id }), cen.id);
    await t.frames(2);
    await t.click({ text: 'Possess', within: '.eoh-inspect' });
    const possessed = await t.untilSoft((id) => { const f = window.__game.state.god.form; return !!f && f.kind === 'creature' && f.creatureId === id; }, cen.id, { timeout: 15000 });
    t.check(possessed, '"Possess" in the inspect panel puts the god inside the creature', await t.ev(() => window.__game.state.god.form));
    if (possessed) {
      const p0 = await t.ev(() => { const f = window.__game.state.god.form; return { x: f.x, z: f.z }; });
      await t.holdKey('KeyW', 10);
      const p1 = await t.ev(() => { const f = window.__game.state.god.form; return { x: f.x, z: f.z }; });
      t.check(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 2, 'W moves the possessed creature', { p0, p1 });
      await t.shot('possessed-centaur');
      await t.key('KeyF');
      t.check(await t.untilSoft(() => window.__game.state.god.form === null, null, { timeout: 15000 }), 'F leaves the creature');
      t.check(await t.ev((id) => { const c = window.__game.state.creatures.find((x) => x.id === id); return !!c && c.alive !== false && !c.possessed; }, cen.id), 'the creature lives on after the god leaves it');
    }

    // ── banish through the inspect panel ──
    const doomed = await t.ev(() => { const g = window.__game, p = window.__e2e.target('land'); const c = g.sim.api.spawnCreature('minotaur', p.x, p.z, { owner: 'god', stance: 'guard' }); g.controller.select({ kind: 'creature', id: c.id }); return c.id; });
    await t.frames(2);
    await t.click({ text: 'Banish', within: '.eoh-inspect' });
    // banish may ask for confirmation
    await t.untilSoft((id) => window.__game.ui.isModalOpen() || !window.__game.state.creatures.some((c) => c.id === id && c.alive !== false), doomed, { timeout: 30000 });
    if (await t.ev(() => window.__game.ui.isModalOpen())) { t.note('banishing asked for confirmation'); await t.click({ text: 'Banish', within: '.eoo-layer-modal' }).catch(() => {}); }
    const gone = await t.untilSoft((id) => !window.__game.state.creatures.some((c) => c.id === id && c.alive !== false), doomed, { timeout: 15000 });
    t.check(gone, '"Banish" in the inspect panel removes the creature');
    const bad = await t.ev(() => ({ nf: window.__e2e.nonFinite(), text: window.__e2e.badText() }));
    t.check(bad.nf.length === 0, 'no non-finite numbers after the creatures', bad.nf);
    t.check(bad.text.length === 0, 'no undefined / NaN / [object Object] after the creatures', bad.text);
  },
};
