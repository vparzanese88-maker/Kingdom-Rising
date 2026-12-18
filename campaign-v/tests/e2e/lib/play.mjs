// Shared play routines for scenarios: starting a run, keeping story dialogs out of the way, common setups.

/** Boot straight into a run (URL autostart) and wait until the HUD world is live. */
export async function startPlay(t, params = {}) {
  await t.boot({ autostart: 1, god: 'zeus', people: 'pedioi', seed: 7, noautosave: 1, ...params });
  await t.until(() => window.__game.mode === 'play' && !!window.__game.state && window.__game.state.people.length > 0, null, { timeout: 120000, label: 'the run to start' });
  await t.frames(3);
}

/** State of the story dialogs. */
export function storyState(t) {
  return t.ev(() => {
    const s = window.__e2e.uiState();
    return { screen: s.screen, omen: s.screen === 'story-omen', ending: s.screen === 'story-ending', pending: window.__game.state.story.queue.slice(), answered: !!document.querySelector('.eos-answer') };
  });
}

/**
 * If an omen dialog is open, answer it the way a player would: press a number key, then Continue.
 * Returns {beatId, option} when one was answered, null otherwise.
 */
export async function answerOmen(t, pick = 1) {
  const st = await storyState(t);
  if (!st.omen) return null;
  if (!st.answered) {
    const before = st.pending.slice();
    // the dialog arms itself 350 ms after opening so a stray click cannot answer it
    await t.sleep(500);
    const n = await t.ev(() => document.querySelectorAll('.eos-option').length);
    const key = String(Math.max(1, Math.min(n || 1, pick)));
    await t.key(key);
    const turned = await t.untilSoft(() => !!document.querySelector('.eos-answer') || window.__e2e.uiState().screen !== 'story-omen', null, { timeout: 15000 });
    if (!turned) { // focus may not be inside the dialog: click the option instead
      await t.click(`.eos-option:nth-of-type(${key})`).catch(() => {});
      await t.untilSoft(() => !!document.querySelector('.eos-answer') || window.__e2e.uiState().screen !== 'story-omen', null, { timeout: 15000 });
    }
    st.answeredBeat = before[0] || null;
    st.key = key;
  }
  if ((await storyState(t)).omen) {
    await t.click({ text: 'Continue', within: '.eos-card' }).catch(() => {});
    await t.untilSoft(() => window.__e2e.uiState().screen !== 'story-omen', null, { timeout: 15000 });
  }
  return { beatId: st.answeredBeat || null, key: st.key || null };
}

/** Put an open omen away without answering ("Decide later"). */
export async function deferOmen(t) {
  const st = await storyState(t);
  if (!st.omen) return false;
  await t.key('Escape');
  return t.untilSoft(() => window.__e2e.uiState().screen !== 'story-omen', null, { timeout: 15000 });
}

/** Every power and form, a high level and skill points (the sim's own debug helper). */
export function unlockAll(t) {
  return t.ev(() => { const g = window.__game; g.sim.debug.unlockAll(); return { level: g.state.god.level, unlocked: Object.keys(g.state.god.unlocked).filter((k) => g.state.god.unlocked[k]).length, forms: Object.keys(g.state.god.forms).filter((k) => g.state.god.forms[k]).length }; });
}

/** Counters of everything that draws effects, to tell whether a cast produced something to look at. */
export function fxProbe(t) {
  return t.ev(() => {
    const g = window.__game, st = g.state;
    let fx = null;
    try { fx = g.fx && g.fx.debug && g.fx.debug.stats ? g.fx.debug.stats() : null; } catch (e) { fx = { error: String(e) }; }
    const burning = fx && fx.burning ? Object.values(fx.burning).reduce((a, b) => a + (Number(b) || 0), 0) : 0;
    return {
      hazards: st.hazards.length, hazardKinds: [...new Set(st.hazards.map((h) => h.kind))], creatures: st.creatures.filter((c) => c.alive !== false).length,
      fxHazards: fx ? fx.hazards : 0, transients: fx ? fx.transients : 0, decals: fx ? fx.decals : 0, sprites: fx ? fx.sprites : 0, lights: fx ? fx.lights : 0, bolts: fx ? fx.bolts : 0, burning,
      fxFailed: fx ? !!fx.failed : null, rigs: g.creatures && g.creatures.count ? g.creatures.count() : 0,
    };
  });
}
