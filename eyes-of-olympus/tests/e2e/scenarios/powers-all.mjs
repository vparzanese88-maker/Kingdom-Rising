// powers-all — every power in the data table is granted, armed through the controller the way the HUD arms it
// (controller.selectPower, which is what a hotbar slot or codex card calls), and cast with a real mouse click on a
// sensible target; global powers fire on selection, world-enders through their confirmation dialog. For each power
// the scenario asserts that the cast was accepted ('power:cast' event), that no page error followed, and records
// whether something to look at appeared (hazards, effect objects, creatures, or a changed picture).
import { startPlay, unlockAll, fxProbe } from '../lib/play.mjs';
import { POWER_PLAN } from '../lib/powerPlan.mjs';
import { diffPng } from '../lib/png.mjs';

const CLIP = { x: 240, y: 90, width: 800, height: 470 };

export default {
  name: 'powers-all',
  about: 'Every power: granted, armed through the controller, cast at a sensible target; ok, no errors, effect recorded.',
  timeout: 4500000,
  async run(t) {
    await startPlay(t, { nostory: 1, time: 0.45 });
    const page = t.page;

    // ── a young god is refused what is not yet theirs ──
    const locked = await t.ev(() => {
      const g = window.__game;
      // toasts fade on a wall clock, and a crowded software renderer can take longer than that for two frames,
      // so every toast that appears is recorded as it is added
      window.__toastLog = [];
      new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) { const el = n.matches('.eoo-toast') ? [n] : [...n.querySelectorAll('.eoo-toast')]; for (const x of el) window.__toastLog.push(x.textContent.trim()); } }).observe(document.body, { childList: true, subtree: true, characterData: true });
      const r = { can: g.sim.canCast('volcano'), armed: g.controller.selectPower('volcano'), selected: g.controller.selectedPower, foreign: g.sim.canCast('sig_hades') };
      r.direct = g.sim.castPower('volcano', window.__e2e.target('land'), {});
      return r;
    });
    t.check(locked.can.ok === false && /level 15/i.test(locked.can.reason || ''), 'a level 1 god cannot yet cast Forge of Typhon, and is told when it unlocks', locked.can);
    t.check(locked.armed === false && locked.selected === null, 'the controller refuses to arm a locked power');
    t.check(locked.direct.ok === false, 'the simulation refuses a locked power too', locked.direct);
    t.check(locked.foreign.ok === false, 'another god\'s signature is not Zeus\'s to use', locked.foreign);
    await t.frames(2);
    const toast = await t.ev(() => [...window.__toastLog, ...[...document.querySelectorAll('.eoo-toast')].map((e) => e.textContent.trim())]);
    t.check(toast.some((x) => /level 15/i.test(x)), 'the refusal is explained in a toast', toast);

    // ── the stage: an Iron Age city, every power granted, a snapshot to return to ──
    const setup = await t.ev(() => {
      const g = window.__game;
      g.sim.debug.setAge(2);
      g.sim.debug.unlockAll();
      g.debugAdvance(20);
      window.__casts = [];
      g.events.on('power:cast', (e) => window.__casts.push({ id: e.powerId, x: e.x, z: e.z, r: e.radius }));
      window.__snap = g.sim.serialize();
      const POW = Object.keys(g.state.god.powers);
      return { powers: POW, pop: g.state.civ.stats.pop, buildings: g.state.buildings.length, cannot: POW.filter((id) => !g.sim.canCast(id).ok), defs: POW.map((id) => { const i = g.sim.api.powerInfo(id); return { id, radius: i ? i.radius : 0 }; }) };
    });
    await unlockAll(t);
    const defs = await t.ev(() => { // the data table itself, as bundled in the game
      const g = window.__game;
      return Object.keys(g.state.god.powers).map((id) => ({ id, radius: g.sim.api.powerRadius(id) }));
    });
    t.equal(setup.powers.length, 78, 'the data table holds 78 powers');
    t.check(setup.cannot.length === 0, 'after unlockAll every power can be cast', setup.cannot);
    const unplanned = setup.powers.filter((id) => !POWER_PLAN[id]);
    t.check(unplanned.length === 0, 'the test plan covers every power in the data table', unplanned);

    // E2E_POWERS=hero,quake re-runs only those powers (to check one fix without the whole 78-power hour);
    // such a run says so in its notes and is not a full pass of this scenario.
    const only = String(process.env.E2E_POWERS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const toCast = only.length ? setup.powers.filter((id) => only.includes(id)) : setup.powers;
    if (only.length) t.note(`partial run: only ${toCast.join(', ') || '(none matched)'} cast (E2E_POWERS)`);
    if (only.length) t.check(toCast.length === only.length, 'every power named in E2E_POWERS exists', only.filter((id) => !toCast.includes(id)));

    const results = [];
    let dirty = false;
    for (const id of toCast) {
      const plan = POWER_PLAN[id] || { at: 'land' };
      const mark = t.errorMark();
      const res = { id, at: plan.at, via: '', ok: false, reason: '', effect: 'none', errors: 0 };
      try {
        if (dirty) {
          await t.ev(() => { const g = window.__game; g.sim.load(window.__snap); g.setPaused(false); });
          await t.frames(2);
          dirty = false;
        }
        // something for the power to act on
        for (const pre of plan.prep || []) {
          const r = await t.ev(([p, kind]) => { const g = window.__game; const r = g.sim.castPower(p, window.__e2e.target(kind), { stance: 'guard' }); g.debugAdvance(2); return r; }, [pre, id === 'resurrect' ? 'city' : POWER_PLAN[pre].at]);
          if (!r.ok) t.note(`${id}: preparation ${pre} was refused (${r.reason})`);
        }
        const target = await t.ev((kind) => window.__e2e.target(kind === 'global' ? 'city' : kind), plan.at);
        if (!target) { res.reason = `no ${plan.at} target in this world`; results.push(res); t.check(false, `${id}: a ${plan.at} target exists`); continue; }
        const info = await t.ev((p) => { const g = window.__game, d = g.sim.api.powerInfo(p); return { radius: d ? d.radius : 0, uses: g.state.god.powers[p].uses, casts: window.__casts.length }; }, id);
        const dist = plan.at === 'global' ? 420 : Math.max(150, Math.min(520, (info.radius || 30) * 2.6));
        await t.lookAt(target.x, target.z, { dist, pitch: 0.8 });
        const fx0 = await fxProbe(t);
        // creature ids before the cast: a summon is judged by the creature it added, not by net counts (summons are
        // not dirty, so earlier creatures stay and may die meanwhile; a dead one keeps its rig while it collapses)
        const creatureIds0 = await t.ev(() => window.__game.state.creatures.map((c) => c.id));
        const shot0 = await page.screenshot({ clip: CLIP, timeout: 120000, animations: 'allow', caret: 'initial' });

        // ── cast ──
        const mode = await t.ev((p) => { const g = window.__game; const hit = [...document.querySelectorAll('[data-power]')]; return { armed: g.controller.selectPower(p), selected: g.controller.selectedPower }; }, id);
        if (plan.at === 'global') {
          res.via = 'controller (global)';
          if (plan.worldEnder) {
            const dialog = await t.untilSoft(() => !!document.querySelector('.eoo-layer-modal button'), null, { timeout: 20000 });
            t.check(dialog, `${id}: a world-ender asks for confirmation first`);
            if (dialog) {
              const text = await t.ev(() => document.querySelector('.eoo-layer-modal').innerText);
              t.check(/end the world|cannot be undone/i.test(text) && /lose nothing|true endings/i.test(text), `${id}: the confirmation says the world ends and the god loses nothing`, text.slice(0, 160));
              t.check(await t.ev(() => window.__game.paused), `${id}: time stands still while the question is asked`);
              if (id === 'deluge') await t.shot('confirm-world-ender');
              await t.click({ text: 'End this world', within: '.eoo-layer-modal' });
              await t.untilSoft(() => !window.__game.ui.isModalOpen(), null, { timeout: 20000 });
              res.via = 'controller (global, confirmed by click)';
            }
          }
        } else {
          t.check(mode.armed && mode.selected === id, `${id}: the controller arms it`, mode);
          const subject = plan.at === 'person' || plan.at === 'creature' ? await t.ev((kind) => window.__e2e.target(kind), plan.at) : target; // (it may have walked on)
          const aimed = await t.aim(subject.x, subject.z, subject.y);
          const hovered = await t.hoverNear(subject.x, subject.z, plan.at === 'person' || plan.at === 'creature' ? 8 : 25);
          if (!hovered) {
            // record why: where the cursor is, what lies under it, and where the ground hit is (diagnostic only)
            const why = await t.ev(([sx, sy, wx, wz]) => { const h = window.__game.controller.hover, el = document.elementFromPoint(sx, sy); return { cursor: [sx, sy], subject: [Math.round(wx), Math.round(wz)], hover: h ? [Math.round(h.x), Math.round(h.z)] : null, under: el ? `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}` : null }; }, [aimed.x, aimed.y, subject.x, subject.z]);
            t.note(`${id}: the cursor's ground hit was not near the intended target ${JSON.stringify({ ...why, onScreen: aimed.visible })}`);
          }
          await page.mouse.down();
          await t.frames(setup && (id === 'raise' || id === 'lower' || id === 'smooth' || id === 'forest' || id === 'scorch') ? 5 : 1);
          await page.mouse.up();
          res.via = 'controller + mouse';
          // The first city-killing strike of a session that would likely destroy the god's own people is asked about
          // once ("Strike anyway?", powerCasting.js askThenCast; never again that session). Answer it like a player:
          // check what it says, then click Strike. The cast must still land through the controller afterwards.
          await t.untilSoft(([p, n]) => { const m = document.querySelector('.eoo-layer-modal'); return (!!m && [...m.querySelectorAll('button')].some((b) => /^\s*strike\s*$/i.test(b.textContent))) || window.__casts.slice(n).some((c) => c.id === p); }, [id, info.casts], { timeout: 12000 });
          if (await t.ev(() => { const m = document.querySelector('.eoo-layer-modal'); return !!m && [...m.querySelectorAll('button')].some((b) => /^\s*strike\s*$/i.test(b.textContent)); })) {
            const text = await t.ev(() => document.querySelector('.eoo-layer-modal').innerText);
            t.check(/destroy your people/i.test(text) && /not be asked again/i.test(text), `${id}: the once-a-session ruinous-strike question explains itself`, text.slice(0, 200));
            t.check(await t.ev(() => window.__game.paused), `${id}: time stands still while the ruinous-strike question is asked`);
            t.note(`${id}: asked "Strike anyway?" (first ruinous strike of the session), answered Strike by click`);
            await t.shot(`ruin-question-${id}`);
            await t.click({ text: 'Strike', within: '.eoo-layer-modal', tag: 'button' });
            await t.untilSoft(() => !window.__game.ui.isModalOpen(), null, { timeout: 20000 });
            res.via = 'controller + mouse (ruin question answered Strike by click)';
          }
        }
        await t.untilSoft(([p, n]) => window.__casts.length > n && window.__casts.some((c, i) => i >= n && c.id === p), [id, info.casts], { timeout: 12000 });
        let cast = await t.ev(([p, n]) => ({ event: window.__casts.slice(n).find((c) => c.id === p) || null, uses: window.__game.state.god.powers[p].uses, toast: [...document.querySelectorAll('.eoo-toast')].map((e) => e.textContent.trim()).slice(-2) }), [id, info.casts]);
        res.ok = !!cast.event;
        if (!res.ok) {
          // the player's path did not land it: learn why from the simulation itself
          const direct = await t.ev(([p, kind]) => window.__game.sim.castPower(p, window.__e2e.target(kind === 'global' ? 'city' : kind), { phase: 'start', dt: 0.1, stance: 'guard' }), [id, plan.at]);
          res.reason = `controller path: no cast (toast: ${cast.toast.join(' / ') || 'none'}); sim.castPower → ${JSON.stringify(direct)}`;
          res.via += ' → failed; sim.castPower ' + (direct.ok ? 'ok' : 'refused');
          res.simOk = !!direct.ok;
        }
        await t.ev(() => { const g = window.__game; g.controller.selectPower(null); g.debugAdvance(1.5); });
        await t.frames(2);

        // ── what there is to see ──
        const fx1 = await fxProbe(t);
        const shot1 = await page.screenshot({ clip: CLIP, timeout: 120000, animations: 'allow', caret: 'initial' });
        const d = diffPng(shot0, shot1);
        const newKinds = fx1.hazardKinds.filter((k) => !fx0.hazardKinds.includes(k));
        const deltas = { hazards: fx1.hazards - fx0.hazards, fxHazards: fx1.fxHazards - fx0.fxHazards, transients: fx1.transients - fx0.transients, decals: fx1.decals - fx0.decals, sprites: fx1.sprites - fx0.sprites, lights: fx1.lights - fx0.lights, bolts: fx1.bolts - fx0.bolts, burning: fx1.burning - fx0.burning, creatures: fx1.creatures - fx0.creatures, rigs: fx1.rigs - fx0.rigs };
        const objects = [];
        if (deltas.fxHazards > 0) objects.push(`hazard fx ×${deltas.fxHazards}${newKinds.length ? ' (' + newKinds.join(', ') + ')' : ''}`);
        else if (deltas.hazards > 0) objects.push(`hazard in state ×${deltas.hazards} (not yet drawn)`);
        if (deltas.rigs > 0) objects.push(`creature rig ×${deltas.rigs}`);
        for (const k of ['transients', 'decals', 'sprites', 'lights', 'bolts', 'burning']) if (deltas[k] > 0) objects.push(`${k} +${deltas[k]}`);
        res.effect = objects.length ? objects.join('; ') : d.changedFraction > 0.03 ? 'picture only' : 'none';
        res.picture = +d.changedFraction.toFixed(4);
        res.fxFailed = fx1.fxFailed;

        // ── power-specific truths ──
        const after = plan.after || '';
        if (res.ok && after.startsWith('weather:')) t.equal(await t.ev(() => window.__game.state.weather.kind), after.slice(8), `${id}: the weather is now ${after.slice(8)}`);
        if (res.ok && after === 'creature') {
          const born = await t.ev((ids0) => { const g = window.__game, old = new Set(ids0); return g.state.creatures.filter((c) => !old.has(c.id)).map((c) => ({ id: c.id, type: c.type || c.kind, alive: c.alive !== false, finite: Number.isFinite(c.x) && Number.isFinite(c.z), rig: !!(g.creatures && g.creatures.getObject && g.creatures.getObject(c.id)) })); }, creatureIds0);
          res.born = born;
          t.check(born.some((c) => c.alive && c.finite), `${id}: a creature walks the world`, { born, deltas });
          t.check(born.length > 0 && born.filter((c) => c.alive).every((c) => c.rig), `${id}: the creature is drawn (a rig exists)`, { born, deltas });
        }
        if (res.ok && after === 'banished') t.check(deltas.creatures < 0, `${id}: the creature is gone`, deltas);
        // (the mortal under the cursor is anointed; people walk, so that may not be the one first chosen as the target)
        if (res.ok && after === 'hero') {
          const h = await t.ev(([e, n]) => { const st = window.__game.state; const c = window.__casts.slice(n).find((x) => x.id === 'hero'); const heroes = st.people.filter((p) => p.alive && p.hero); const near = c ? heroes.filter((p) => Math.hypot(p.x - c.x, p.z - c.z) < 30) : []; return { first: !!st.people.find((p) => p.id === e.id && p.hero), heroes: heroes.length, nearCast: near.map((p) => p.id) }; }, [target.entity, info.casts]);
          t.check(h.first || h.nearCast.length > 0, `${id}: a mortal where the power landed is now a hero`, h);
        }
        if (res.ok && after === 'manifest') t.check(await t.ev(() => window.__game.state.god.manifest === true), `${id}: the god stands manifest`);
        if (res.ok && after === 'possessed') {
          t.check(await t.ev(() => !!window.__game.state.god.form && window.__game.state.god.form.kind === 'creature'), `${id}: the god wears the creature`);
          await t.ev(() => window.__game.controller.ascend());
        }
        if (plan.worldEnder && res.ok) {
          const doomed = await t.ev(() => ({ flag: window.__game.state.story.flags.worldEnded, hazards: window.__game.state.hazards.map((h) => h.kind) }));
          t.check(doomed.flag === id, `${id}: the world's end is recorded`, doomed.flag);
          await t.shot(`world-ender-${id}`);
        }
        if (['judgement', 'volcano', 'meteor', 'tornado', 'sig_athena', 'tartarus', 'sig_hades', 'rainbow', 'summon_dragon', 'summon_kraken'].includes(id)) await t.shot(`cast-${id}`);
      } catch (e) {
        res.reason = 'test step threw: ' + String(e.message).split('\n')[0];
        await t.ev(() => { try { window.__game.controller.selectPower(null); } catch (err) { /* ignore */ } }).catch(() => {});
        await page.mouse.up().catch(() => {});
      }
      const errs = t.errorsSince(mark);
      res.errors = errs.length;
      if (errs.length) res.errorText = errs[0].text.split('\n')[0].slice(0, 200);
      t.check(res.ok, `${id}: cast accepted (${res.via})`, res.reason);
      t.check(errs.length === 0, `${id}: no page error`, errs.map((e) => e.text.split('\n')[0]).slice(0, 2));
      results.push(res);
      dirty = dirty || !!plan.dirty || !res.ok || errs.length > 0;
    }

    t.data('powers', results);
    const none = results.filter((r) => r.ok && r.effect === 'none').map((r) => r.id);
    const pictureOnly = results.filter((r) => r.ok && r.effect === 'picture only').map((r) => r.id);
    const withObject = results.filter((r) => r.ok && r.effect !== 'none' && r.effect !== 'picture only').map((r) => r.id);
    t.data('visibleEffect', { withEffectObject: withObject.length, pictureOnly, none });
    t.note(`${withObject.length} of ${results.length} powers produced an effect object; picture changed only: ${pictureOnly.join(', ') || '—'}; nothing detected: ${none.join(', ') || '—'}`);
    t.check(results.every((r) => r.fxFailed !== true), 'the effects renderer never switched itself off', results.filter((r) => r.fxFailed).map((r) => r.id));
    const bad = await t.ev(() => window.__e2e.nonFinite());
    t.check(bad.length === 0, 'no non-finite numbers after every power', bad);
  },
};
