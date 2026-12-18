// CAPTIONS — when the "captions" setting is on, important sounds are described in a line of text at the foot of
// the screen (for deaf and hard-of-hearing players, or for playing muted). Owner: ui-core.
//   captions.show(text)        any module may caption its own sounds through ui.caption(text)
// Up to three lines at once; a sound repeated while its line is up counts up (×3) instead of flooding the screen,
// and constant sounds (steps, wings, crowds) are captioned at most every twelve seconds.
// Built-in captions follow world events (thunder, impacts, weather, prayers, ages, level-ups).
import { h } from './dom.js';

const WEATHER = { clear: 'the wind dies away', cloudy: 'wind rising', rain: 'rain begins to fall', storm: 'a storm breaks', snow: 'snow falls, muffling the land', fog: 'the world goes quiet in the fog', drought: 'dry wind, cicadas', ash: 'ash hisses down' };

/** What an 'impact' event sounds like, by its kind. Minor impacts (a giant's footfall, a charge, an arrow) and bolts
 *  (already captioned through the 'lightning' event) are not captioned. */
const IMPACT = {
  meteor: 'a star strikes the earth', wave: 'the sea crashes ashore', splash: 'a great splash', boulder: 'a boulder crashes down',
  fall: 'a giant falls with a crash', quake: 'the ground rumbles', firestone: 'burning stones crash down', landslide: 'a landslide roars',
  forge: 'a divine hammer rings', furrow: 'the earth tears open', judgement: 'a storm of thunderbolts', masterbolt: 'a world-shaking thunderbolt',
  metamorph: 'a shimmer of changing shapes', monument: 'stone rises with a groan', petrify: 'a hiss of turning stone', reap: 'a scythe sweeps',
  steam: 'steam bursts with a hiss', summon: 'a beast arrives with a roar', trident: 'a trident strikes the earth', veins: 'rock splits open',
  worldend: 'the world cracks apart', banish: 'a thunderous banishing',
};
/** Caption for an 'impact' event payload, or '' when it should not be captioned. Shared with the HUD feedback. */
export function impactCaption(p) {
  if (!p || p.minor === true || p.kind === 'step' || p.kind === 'bolt') return '';
  return IMPACT[p.kind] || 'a heavy impact';
}

/** Kinds of sound that repeat constantly (steps, wings, crowds, weather beds): captioned at most once every 12 s. */
const NOISY = /\b(foot ?steps?|steps|hooves|wings?|flapping|chatter|crowd|murmur|birdsong|chirp|crickets?|cicadas?|waves lap|surf|rain patters|hammering|chopping|splash)/i;
const MAX_LINES = 3, LIFE_MS = 3200, SAME_GAP_MS = 4000, NOISY_GAP_MS = 12000;

/**
 * The caption logic without the DOM (also used by the unit tests). `now` is in milliseconds.
 * push(text, now) → the line that now shows it, or null when it was held back; lines(now) → visible lines, oldest
 * first: {text, count, until}. A repeat of a line still on screen counts up (×2, ×3) instead of adding a line.
 */
export function createCaptionLog() {
  let lines = [];
  const lastAt = new Map();
  return {
    push(text, now) {
      text = String(text || '').trim();
      if (!text) return null;
      const live = lines.find((l) => l.text === text && l.until > now);
      if (live) {
        // the same sound again while its line is still up: count it, keep it a little longer, never re-add it
        if (now - live.at >= 900) { live.count++; live.at = now; live.until = now + LIFE_MS; }
        return live;
      }
      const prev = lastAt.get(text);
      if (prev !== undefined && now - prev < (NOISY.test(text) ? NOISY_GAP_MS : SAME_GAP_MS)) return null;
      lastAt.set(text, now);
      if (lastAt.size > 200) lastAt.clear();
      lines = lines.filter((l) => l.until > now);
      const line = { text, count: 1, at: now, until: now + LIFE_MS };
      lines.push(line);
      while (lines.length > MAX_LINES) lines.shift();
      return line;
    },
    lines(now) { lines = lines.filter((l) => l.until > now); return lines.slice(); },
    clear() { lines = []; lastAt.clear(); },
  };
}

export function createCaptions(game, root) {
  const el = h('div.eoo-captions', { 'aria-live': 'off', hidden: true });
  root.appendChild(el);
  const log = createCaptionLog();
  let timer = 0;

  function render() {
    clearTimeout(timer);
    const now = performance.now();
    const lines = log.lines(now);
    el.textContent = '';
    for (const l of lines) el.appendChild(h('span.eoo-caption-line', '[ ' + l.text + (l.count > 1 ? ' ×' + l.count : '') + ' ]'));
    el.hidden = lines.length === 0;
    if (lines.length) timer = setTimeout(render, Math.max(50, Math.min(...lines.map((l) => l.until)) - now + 20));
  }
  function show(text) {
    if (!game.settings.get('captions') || !text) return;
    if (log.push(text, performance.now())) render();
  }
  const ev = game.events;
  ev.on('lightning', (p) => show(p && p.big ? 'a tremendous thunderclap' : 'thunder cracks'));
  ev.on('impact', (p) => { const text = impactCaption(p); if (text) show(text); });
  ev.on('weather:changed', (p) => { if (game.mode === 'play' && p && WEATHER[p.kind]) show(WEATHER[p.kind]); });
  ev.on('prayer:new', () => show('a prayer rises: a soft chime'));
  ev.on('prayer:answered', () => show('grateful voices'));
  ev.on('age:advanced', () => show('a triumphant fanfare'));
  ev.on('god:levelup', () => show('a swelling chord: your power grows'));
  ev.on('civ:died', () => show('silence, then a single mourning horn'));
  ev.on('form:changed', (p) => { if (game.mode === 'play') show(p && p.form ? 'a rush of wind as you descend' : 'a rising shimmer as you ascend'); });
  ev.on('settings:changed', (p) => { if (p && p.key === 'captions' && !p.value) { log.clear(); render(); } });
  ev.on('game:mode', () => { log.clear(); render(); });
  return { el, show };
}
