// STORY — the branching campaign: chapters by age, omens (choices with consequences), reactive beats, the three
// paths (shepherd · tyrant · absent), the Titan finale, seven endings (all of them wins) and contextual tips.
// Owner: story.  PURE simulation: state + events in, state + events out. No DOM, no Math.random, no Date.now.
//
// sim.api (attached here):
//   choose(beatId, optionId) → bool          answer a pending omen (also reachable as sim.choose)
//   storyBeat(beatId) → view|null            how a beat reads right now {id, kind, icon, chapter, numeral, ageName, chapterTitle,
//                                            title, text, options:[{id,label,hint,tone}], timeoutDays?, daysLeft?, blurb?, travel?, travelDesc?}
//   storyPending() → view[]                  omens awaiting an answer (state.story.queue)
//   storyPath() → {path, name, short, blurb, lean:{shepherd,tyrant,absent}}
//   storyChapter() → {index, numeral, ageName, title}
//   storyEnding() → ending view | null       {id, title, subtitle, tone, icon, kicker, survives, fate, path, epilogue[], stats[], canWatch, …}
//   showTip(id) → bool                       offer one of the tips (tips.js) now, if this god has not seen it
//   warnPower(powerId) → bool                the god took a power in hand: a city-killing one (data/powers.js danger
//                                            'city', or a world-ender) is explained once, before the click
// sim.debug.story = { trigger(beatId), setPath(path|null), endRun(endingId), wakeTitan(), ids(), tip(id) }
//
// Events emitted:
//   'story:beat'   {beat: view}                                   a beat is presented (kind 'title' = age title card)
//   'story:choice' {beatId, optionId, silent, title, label, result, tone}   an omen was answered (silent: by the long silence)
//   'story:path'   {path, prev}                                   the god's path changed
//   'story:titan'  {phase:'wake'|'fall'|'spared', x, z, id}       the finale
//   'story:ending' {endingId, ending: view}                       the run concluded (every ending is a win)
//   'tip' {id, title, text} · 'log' · 'god:xp' / 'god:unlock' (fallbacks when the divine module is absent)
// Events consumed: power:cast · deed · person:died · prayer:new/answered/expired · creature:spawned/died · form:changed · civ:died
//
// State: state.story {flags, done, queue, path, chapter, ending, journal} plus the story-owned extensions created by
// ensureStory() (scores, lean, run, marks, asked, titan, death, epilogue, …) and state.god.seenTips / state.god.chronicle.
import { AGES } from '../data/ages.js';
import { StoryCtx, ensureStory, PATHS, num } from './context.js';
import { isCityKiller } from './tracker.js';
import { BeatEngine, CHAPTER_TITLES } from './engine.js';
import { BEATS } from './beats/index.js';
import { installTracker, pollTracker } from './tracker.js';
import { updatePath, PATH_INFO } from './path.js';
import { wakeTitan, updateTitan } from './titan.js';
import { updateInterludes } from './interludes.js';
import { checkEndings, endRun, endingView, ENDINGS } from './endings.js';
import { updateTips, showTip, seedTips } from './tips.js';

const TICK = 1; // sim seconds between story ticks

// One story instance (context + engine) per Simulation: the system object itself is shared by every Simulation.
const INSTANCES = new WeakMap();

function begin(sim, fresh) {
  const st = sim.state, { ctx } = INSTANCES.get(sim);
  ensureStory(st);
  if (fresh) {
    st.story.chapter = ctx.age;
    st.story.chapterT = ctx.t;
    st.story.startLevel = ctx.level;   // the god's level when it came to this people (deed_ascendant)
    st.story.align0 = num(st.god && st.god.alignment);   // the god's name as this people first finds it (path.js weighs only what changes after)
    seedTips(ctx);
  }
  ctx.refresh();
}

const storySystem = {
  id: 'story',

  init(sim) {
    const ctx = new StoryCtx(sim);
    const engine = new BeatEngine(ctx, BEATS);
    INSTANCES.set(sim, { ctx, engine });
    const live = () => !!(sim.state && sim.state.story && sim.state.story.run);
    installTracker(sim, () => (live() ? ctx : null));

    sim.api.choose = (beatId, optionId) => (live() ? engine.choose(beatId, optionId, false) : false);
    sim.api.storyBeat = (beatId) => { const b = engine.byId[beatId]; return b && live() ? engine.view(b) : null; };
    sim.api.storyPending = () => (live() ? engine.pending() : []);
    sim.api.storyPath = () => {
      if (!live()) return { path: null, ...PATH_INFO.none, lean: { shepherd: 0, tyrant: 0, absent: 0 } };
      const p = ctx.story.path, info = PATH_INFO[p] || PATH_INFO.none;
      return { path: p, name: info.name, short: info.short, blurb: info.blurb, lean: { ...ctx.story.lean } };
    };
    sim.api.storyChapter = () => {
      const i = live() ? ctx.chapter : 0, a = AGES[Math.max(0, Math.min(AGES.length - 1, i))];
      return { index: i, numeral: a.numeral, ageName: a.name, title: CHAPTER_TITLES[i] || '' };
    };
    sim.api.storyEnding = () => (live() ? endingView(ctx) : null);
    sim.api.showTip = (id) => (live() && !ctx.story.ending ? showTip(ctx, id) : false);
    /** The god takes a power in hand (a UI reports the arming): one that can end a young people at a stroke is
     *  explained once, before the click (tip 'city_killer'). Returns true if the counsel was given now. */
    sim.api.warnPower = (powerId) => (live() && !ctx.story.ending && isCityKiller(powerId) ? showTip(ctx, 'city_killer') : false);

    sim.debug.story = {
      /** Present a beat now, whatever its trigger says. Returns the view (null if already resolved or unknown). */
      trigger(beatId) { const b = engine.byId[beatId]; if (!b || !live()) return null; ctx.refresh(); return engine.present(b); },
      /** Force the god's path ('shepherd' | 'tyrant' | 'absent'); null releases it. */
      setPath(p) { if (!live()) return; ctx.story.pathLock = PATHS.includes(p) ? p : null; ctx.refresh(); updatePath(ctx); },
      /** Conclude the run with a given ending id (see endings.js). */
      endRun(endingId) { if (!live()) return false; ctx.refresh(); return endRun(ctx, engine, endingId); },
      /** Open the sacred mountain now. Returns true while the Titan is awake. */
      wakeTitan() { if (!live()) return false; ctx.refresh(); ctx.flags.forceTitan = true; wakeTitan(ctx); return ctx.story.titan.state === 'awake'; },
      ids() { return BEATS.map((b) => b.id); },
      tip(id) { return live() ? showTip(ctx, id) : false; },
      endings: Object.keys(ENDINGS),
    };
  },

  newGame(sim) { begin(sim, true); },
  afterLoad(sim) { begin(sim, false); },

  step(sim) {
    const st = sim.state;
    if (!st) return;
    if (!st.story || !st.story.run) ensureStory(st);
    const story = st.story;
    if (st.time.t < story.nextTick) return;
    story.nextTick = st.time.t + TICK;
    const { ctx: c, engine } = INSTANCES.get(sim);
    try {
      c.refresh();
      pollTracker(c);
      updatePath(c);
      if (story.ending) return;
      updateTitan(c);
      checkEndings(c, engine);
      if (story.ending) return;
      engine.chapters();
      engine.timeouts();
      if (!engine.scan()) updateInterludes(c, engine);
      updateTips(c);
    } catch (e) {
      engine.warn('tick', e); // nothing in the story may ever stop the world
    }
  },
};

export const systems = [storySystem];
