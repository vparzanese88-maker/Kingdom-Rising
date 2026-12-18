// civ-death — the god destroys their own civilization on purpose. Destructive powers are cast at the city, then
// every survivor is struck down by the god (sim.api.killPerson with byGod). The living world must declare the
// people extinct ('civ:died'), the story must end the run as a WIN (Kataklysm), the ending screen must say so,
// and the god must walk on to a new people with every level and power.
import { startPlay } from '../lib/play.mjs';

export default {
  name: 'civ-death',
  about: 'Destroy the civilization on purpose: the ending is a win screen and the god continues with a new people.',
  timeout: 1800000,
  async run(t) {
    await startPlay(t, { time: 0.5 });
    const pre = await t.ev(() => {
      const g = window.__game;
      g.sim.debug.unlockAll();
      g.debugAdvance(5);
      window.__died = null; window.__ending = null;
      g.events.on('civ:died', (e) => { window.__died = { cause: e.cause, byGod: e.byGod }; });
      g.events.on('story:ending', (e) => { window.__ending = e.endingId; });
      const st = g.state;
      return { level: st.god.level, unlocked: Object.keys(st.god.unlocked).filter((k) => st.god.unlocked[k]).length, god: st.god.id, people: st.civ.peopleId, civName: st.civ.name, pop: st.people.filter((p) => p.alive && p.civId === 0).length, chronicle: (st.god.chronicle || []).length };
    });
    t.check(pre.pop > 5, 'there is a people to destroy', pre.pop);

    // destructive powers through the controller's own verbs
    const c = await t.ev(() => window.__e2e.civCenter());
    await t.lookAt(c.x, c.z, { dist: 320, pitch: 0.8 });
    const casts = await t.ev(() => {
      const g = window.__game, out = {};
      for (const id of ['firestorm', 'plague', 'quake', 'meteor']) out[id] = g.sim.castPower(id, window.__e2e.target('city'), {}).ok;
      return out;
    });
    t.check(Object.values(casts).every(Boolean), 'firestorm, plague, quake and meteor are accepted on the city', casts);
    // the picture of the burning city is taken before the days are advanced: a young village dies at once, and
    // after the advance the ending screen would already cover it
    await t.frames(3);
    await t.shot('city-burning');
    await t.ev(() => window.__game.debugAdvance(8));
    const mid = await t.ev(() => window.__game.state.people.filter((p) => p.alive && p.civId === 0).length);
    t.note(`after four destructive powers ${mid} of ${pre.pop} mortals were still alive`);

    // the last of them, by the god's hand
    const mark = t.errorMark();
    await t.ev(() => {
      const g = window.__game;
      for (const p of g.state.people.slice()) if (p.alive && p.civId === 0) g.sim.api.killPerson(p, 'lightning', { byGod: true });
    });
    const died = await t.untilSoft(() => { window.__game.debugAdvance(2); return !!window.__died; }, null, { timeout: 60000, polling: 500 });
    t.check(died, 'the living world declares the civilization dead (civ:died)', await t.ev(() => ({ alive: window.__game.state.civ.alive, pop: window.__game.state.people.filter((p) => p.alive && p.civId === 0).length })));
    if (died) t.check(await t.ev(() => window.__died.byGod === true), 'the death is credited to the god', await t.ev(() => window.__died));
    const ended = await t.untilSoft(() => { window.__game.debugAdvance(1); return !!window.__ending; }, null, { timeout: 60000, polling: 500 });
    t.check(ended, 'the story concludes the run (story:ending)');
    const endingId = await t.ev(() => window.__ending);
    t.check(endingId === 'kataklysm', 'destroying one\'s own people on purpose ends as Kataklysm', endingId);
    t.check(await t.ev(() => window.__game.state.civ.alive === false), 'state.civ.alive is false');
    const shown = await t.untilSoft(() => window.__e2e.uiState().screen === 'story-ending', null, { timeout: 60000 });
    t.check(shown, 'the ending screen appears');
    if (!shown) return;
    await t.frames(2);
    const scr = await t.ev(() => ({
      title: (document.querySelector('#eos-ending-title') || {}).textContent || '', victory: (document.querySelector('.eos-victory') || {}).textContent || '',
      buttons: [...document.querySelectorAll('.eos-card-actions button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()), text: (document.querySelector('.eos-ending') || document.body).innerText,
      bad: window.__e2e.badText(), over: window.__e2e.overflow(),
    }));
    t.check(scr.victory.trim().length > 0, 'the ending carries the victory badge', scr.victory);
    t.check(!/game over|defeat|you lose|you have failed/i.test(scr.text), 'nothing on the ending screen calls it a defeat', scr.text.slice(0, 300));
    t.check(scr.buttons.some((b) => /Shepherd a new people/.test(b)), 'the ending offers a new people', scr.buttons);
    t.check(scr.bad.length === 0, 'the ending screen shows no undefined / NaN / [object Object]', scr.bad);
    t.check(scr.over.length === 0, 'the ending screen fits the viewport', scr.over);
    t.data('ending', { id: endingId, title: scr.title, victory: scr.victory.trim(), buttons: scr.buttons });
    await t.shot('ending-kataklysm');
    t.noErrorsSince(mark, 'while the civilization died');

    await t.click({ text: 'Shepherd a new people', within: '.eos-card-actions' });
    await t.until(() => document.querySelectorAll('.eos-people').length > 0, null, { timeout: 20000, label: 'the people picker' });
    await t.click('.eos-people[data-people="thalassioi"]');
    const started = await t.untilSoft(() => window.__game.mode === 'play' && window.__game.state.civ.alive && window.__game.state.civ.peopleId === 'thalassioi' && !window.__game.state.story.ending, null, { timeout: 120000 });
    t.check(started, 'a new world begins with the Thalassioi');
    await t.frames(3);
    const post = await t.ev(() => { const st = window.__game.state; return { level: st.god.level, unlocked: Object.keys(st.god.unlocked).filter((k) => st.god.unlocked[k]).length, god: st.god.id, pop: st.people.filter((p) => p.alive && p.civId === 0).length, chronicle: (st.god.chronicle || []).length, last: (st.god.chronicle || []).slice(-1)[0] || null }; });
    t.equal(post.god, pre.god, 'the same god continues');
    t.check(post.level >= pre.level && post.unlocked >= pre.unlocked, 'the god keeps level and powers', { pre, post });
    t.check(post.pop > 0, 'the new people are alive', post.pop);
    t.check(post.chronicle === pre.chronicle + 1 && post.last && post.last.ending === 'kataklysm', 'the destroyed people is remembered in the chronicle', post.last);
    await t.shot('after-new-people');
  },
};
