// story — an omen is presented (sim.debug.story.trigger), its dialog pauses time and is answered with a number key;
// the answer is recorded and changes the run. Then the run is concluded through sim.debug.story.endRun, the ending
// screen is read, "Shepherd a new people" is clicked and a people chosen: the god's level, powers and chronicle
// carry over into the new world.
import { startPlay, answerOmen, storyState } from '../lib/play.mjs';

export default {
  name: 'story',
  about: 'Omen answered by key; an ending reached through sim.debug.story.endRun; new people; the god carries over.',
  timeout: 1200000,
  async run(t) {
    await startPlay(t, { time: 0.5 });
    const page = t.page;
    // the opening title card and any first omen: let them come and answer them like a player
    await t.frames(4);
    for (let i = 0; i < 3; i++) { const a = await answerOmen(t, 1); if (!a) break; t.note(`an opening omen was answered: ${a.beatId}`); }

    const pick = await t.ev(() => {
      const g = window.__game, ids = g.sim.debug.story.ids();
      const omens = ids.map((id) => g.sim.api.storyBeat(id)).filter((v) => v && v.kind === 'omen' && v.options && v.options.length >= 2);
      const done = g.state.story.done || {};
      const fresh = omens.filter((v) => !(Array.isArray(done) ? done.includes(v.id) : done[v.id]));
      return { count: omens.length, ids: fresh.map((v) => v.id).slice(0, 6), first: fresh[0] ? { id: fresh[0].id, title: fresh[0].title, options: fresh[0].options.map((o) => o.label) } : null };
    });
    t.check(pick.count >= 10, 'the campaign has a good number of omens with choices', pick.count);
    t.assert(!!pick.first, 'an unanswered omen is available to present', pick);
    t.data('omen', pick.first);

    // ── an omen: presented, pauses, answered with key 2 ──
    const mark = t.errorMark();
    const before = await t.ev(() => ({ choices: (window.__game.state.story.journal || []).length, xp: JSON.stringify(window.__game.state.god.xp), paused: window.__game.paused }));
    await t.ev(() => { window.__choices = []; window.__game.events.on('story:choice', (e) => window.__choices.push(e)); });
    const view = await t.ev((id) => window.__game.sim.debug.story.trigger(id), pick.first.id);
    t.check(!!view, 'sim.debug.story.trigger presents the omen', view && view.id);
    const opened = await t.untilSoft(() => window.__e2e.uiState().screen === 'story-omen', null, { timeout: 30000 });
    t.check(opened, 'the omen dialog opens');
    if (opened) {
      const dlg = await t.ev(() => ({ paused: window.__game.paused, title: (document.querySelector('.eos-card-title') || {}).textContent || '', options: [...document.querySelectorAll('.eos-option')].map((o) => o.textContent.trim().slice(0, 60)), bad: window.__e2e.badText(), over: window.__e2e.overflow() }));
      t.check(dlg.paused, 'time stands still while the omen waits (Pause for omens is on by default)');
      t.check(dlg.options.length >= 2, 'the omen offers at least two answers', dlg.options);
      t.check(dlg.bad.length === 0, 'the omen dialog shows no undefined / NaN / [object Object]', dlg.bad);
      t.check(dlg.over.length === 0, 'the omen dialog fits the viewport', dlg.over);
      await t.shot('omen');
      const a = await answerOmen(t, 2);
      t.check(!!a && a.key === '2', 'the omen was answered by pressing 2', a);
      const ch = await t.ev(() => window.__choices.slice());
      t.check(ch.some((c) => c.beatId === pick.first.id && !c.silent), 'the answer is recorded as the god\'s choice (story:choice)', ch.map((c) => [c.beatId, c.optionId, c.silent]));
      t.check(await t.ev(() => window.__e2e.uiState().screen !== 'story-omen' && !window.__game.paused), 'the dialog closes and time runs again');
    }
    t.noErrorsSince(mark, 'during the omen');

    // ── an ending through the debug helper ──
    const pre = await t.ev(() => { const g = window.__game; g.sim.debug.setLevel(7); const st = g.state; return { level: st.god.level, unlocked: Object.keys(st.god.unlocked).filter((k) => st.god.unlocked[k]).length, god: st.god.id, people: st.civ.peopleId, civName: st.civ.name, seed: st.seed, chronicle: (st.god.chronicle || []).length, endings: g.sim.debug.story.endings }; });
    t.check(pre.endings.length >= 7, 'seven endings exist', pre.endings);
    const endingId = pre.endings.includes('apotheosis') ? 'apotheosis' : pre.endings[0];
    const ended = await t.ev((id) => window.__game.sim.debug.story.endRun(id), endingId);
    t.check(ended === true, `sim.debug.story.endRun('${endingId}') concludes the run`, ended);
    const shown = await t.untilSoft(() => window.__e2e.uiState().screen === 'story-ending', null, { timeout: 60000 });
    t.check(shown, 'the ending screen appears');
    if (shown) {
      await t.frames(2);
      const scr = await t.ev(() => ({
        title: (document.querySelector('#eos-ending-title') || {}).textContent || '', victory: (document.querySelector('.eos-victory') || {}).textContent || '',
        buttons: [...document.querySelectorAll('.eos-card-actions button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()), text: (document.querySelector('.eos-ending') || document.body).innerText,
        bad: window.__e2e.badText(), over: window.__e2e.overflow(), ending: window.__game.state.story.ending,
      }));
      t.equal(scr.ending, endingId, 'state.story.ending records the ending');
      t.check(scr.title.length > 2, 'the ending has a title', scr.title);
      t.check(/victory|triumph|win|laurel/i.test(scr.victory + ' ' + scr.text.slice(0, 400)), 'the ending screen presents it as a win', scr.victory);
      t.check(!/game over|defeat|you lose/i.test(scr.text), 'the ending screen never says "game over" or "defeat"');
      t.check(scr.buttons.some((b) => /Shepherd a new people/.test(b)), 'the ending offers a new people', scr.buttons);
      t.check(scr.bad.length === 0, 'the ending screen shows no undefined / NaN / [object Object]', scr.bad);
      t.check(scr.over.length === 0, 'the ending screen fits the viewport', scr.over);
      await t.shot('ending');
      await t.click({ text: 'Shepherd a new people', within: '.eos-card-actions' });
      await t.until(() => document.querySelectorAll('.eos-people').length > 0, null, { timeout: 20000, label: 'the people picker' });
      const peoples = await t.ev(() => [...document.querySelectorAll('.eos-people')].map((b) => b.dataset.people));
      t.check(peoples.length === 4, 'four peoples are offered', peoples);
      await t.shot('people-picker');
      const next = peoples.find((p) => p !== pre.people) || peoples[0];
      await t.click(`.eos-people[data-people="${next}"]`);
      const started = await t.untilSoft((p) => window.__game.mode === 'play' && window.__game.state.civ.peopleId === p && !window.__game.state.story.ending && window.__e2e.uiState().screen !== 'story-ending', next, { timeout: 120000 });
      t.check(started, `a new world begins with the ${next}`);
      await t.frames(3);
      const post = await t.ev(() => { const st = window.__game.state; return { level: st.god.level, unlocked: Object.keys(st.god.unlocked).filter((k) => st.god.unlocked[k]).length, god: st.god.id, people: st.civ.peopleId, civName: st.civ.name, seed: st.seed, chronicle: (st.god.chronicle || []).length, alive: st.civ.alive, paused: window.__game.paused, pop: st.people.length }; });
      t.equal(post.god, pre.god, 'the same god watches the new world');
      t.check(post.level >= pre.level, 'the god\'s level carries over', { before: pre.level, after: post.level });
      t.check(post.unlocked >= pre.unlocked, 'the god keeps every power', { before: pre.unlocked, after: post.unlocked });
      t.check(post.chronicle === pre.chronicle + 1, 'the finished people is written into the god\'s chronicle', { before: pre.chronicle, after: post.chronicle });
      t.check(post.seed !== pre.seed || post.civName !== pre.civName, 'it is a new world', { before: [pre.seed, pre.civName], after: [post.seed, post.civName] });
      t.check(post.alive && post.pop > 0 && !post.paused, 'the new people live and time runs', post);
      const hud = await t.ev(() => ({ visible: window.__e2e.uiState().hudVisible, bad: window.__e2e.badText() }));
      t.check(hud.visible, 'the HUD is back for the new world');
      t.check(hud.bad.length === 0, 'the new world\'s HUD shows no undefined / NaN / [object Object]', hud.bad);
      await t.shot('new-world');
      // the chronicle panel lists the past people
      await page.mouse.move(640, 330);
      await t.key('KeyJ');
      if (await t.untilSoft(() => window.__e2e.uiState().panels.includes('chronicle'), null, { timeout: 15000 })) {
        // the list of past peoples is a folded <details>: open it the way a player does
        const head = await t.ev(() => { const s = [...document.querySelectorAll('[data-panel="chronicle"] summary')].find((x) => /Peoples you have watched/.test(x.textContent)); return s ? s.textContent.trim() : null; });
        t.check(/\(1\)/.test(head || ''), 'the Chronicle counts one people watched before', head);
        if (head) { await t.click({ text: 'Peoples you have watched', within: '[data-panel="chronicle"]', tag: 'summary' }); await t.frames(1); }
        const txt = await t.ev(() => document.querySelector('[data-panel="chronicle"]').innerText);
        t.check(txt.includes(pre.civName), 'the Chronicle panel remembers the previous people by name', pre.civName);
        await t.shot('chronicle');
        await t.key('Escape');
      } else t.check(false, 'J opens the Chronicle panel');
    }
    const st = await storyState(t);
    t.note(`final story screen: ${st.screen}`);
  },
};
