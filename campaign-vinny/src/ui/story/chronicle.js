// THE CHRONICLE PANEL (ui.registerPanel 'chronicle', key J): where the god stands in the tale.
//   · the current chapter and year · the god's path in words, with the three leanings (named as the paths are, and
//     told apart from the god plate's Grace–Wrath word, which weighs deeds rather than the people's story)
//   · omens still awaiting an answer · the journal of beats and choices, chapter by chapter (newest first)
//   · the god's past civilizations (state.god.chronicle) · the counsel (tips) already given, to read again
import { el } from './dom.js';
import { emblem } from './ornaments.js';
import { AGES, TIME } from '../../sim/data/ages.js';
import { TIPS } from '../../sim/story/tips.js';
import { PATH_INFO } from '../../sim/story/path.js';

const PATH_TONE = { shepherd: 'grace', tyrant: 'wrath', absent: 'wonder' };
const KIND_TONE = { title: 'gold', beat: 'gold', deed: 'wonder', finale: 'wrath', omen: 'gold', choice: 'grace', silence: 'quiet', ending: 'gold' };
const KIND_WORD = { title: 'Chapter', beat: 'Chronicle', deed: 'Deed', finale: 'The Titan', omen: 'Omen', choice: 'Your answer', silence: 'Your silence', ending: 'Ending' };
const CHAPTER_NAMES = ['The First Fire', 'The Furrow and the Shrine', 'Walls and Oaths', 'The Measure of Heaven', 'The Bright Noon', 'What Sleeps Beneath'];

function dateOf(e) {
  const season = TIME.SEASONS[Math.floor(((e.day || 0) % TIME.DAYS_PER_YEAR) / TIME.DAYS_PER_SEASON)] || '';
  return 'Year ' + (e.year || 1) + (season ? ' · ' + season : '');
}

export function createChronicle(S) {
  let sig = '';

  function signature() {
    const st = S.game.state; if (!st || !st.story) return 'none';
    const s = st.story, lean = s.lean || {};
    return [s.journal.length, s.path, s.queue.join(','), s.ending, s.chapter, st.time.year, (st.god.chronicle || []).length,
      Math.round((lean.shepherd || 0) / 4), Math.round((lean.tyrant || 0) / 4), Math.round((lean.absent || 0) / 4)].join('|');
  }

  function pathBlock(api) {
    const p = api.storyPath ? api.storyPath() : { path: null, name: 'Unwritten', blurb: '', lean: {} };
    const lean = p.lean || {}, max = Math.max(60, lean.shepherd || 0, lean.tyrant || 0, lean.absent || 0);   // (a people's first impressions read as faint, not as a full bar)
    const row = (key, word) => [el('span', word), el('div.eos-lean-bar.tone-' + PATH_TONE[key], el('div.eos-lean-fill', { style: 'transform:scaleX(' + Math.max(0.02, Math.min(1, (lean[key] || 0) / max)).toFixed(3) + ')' }))];
    // (Your path is the people's story of you: their devotion, dread and hubris. It is not the Grace–Wrath scale on the
    // god plate, which weighs the god's own deeds; the note says so, so the two words never seem to contradict.)
    return el('div.eos-path.tone-' + (PATH_TONE[p.path] || 'gold'),
      el('div.eos-path-kicker', 'Your path in the tale'),
      el('div.eos-path-name', p.name || 'Unwritten'),
      el('p.eos-path-blurb', p.blurb || ''),
      el('div.eos-lean', { role: 'img', 'aria-label': 'Which way your path leans: the Shepherd, the Tyrant or the Absent' },
        row('shepherd', PATH_INFO.shepherd.name), row('tyrant', PATH_INFO.tyrant.name), row('absent', PATH_INFO.absent.name)),
      el('p.eos-path-note', 'Your path follows how this people lives with you: their devotion, their dread, their pride. The Grace and Wrath scale on your god plate weighs your own deeds, and may read otherwise.'));
  }

  function entryNode(e) {
    const tone = KIND_TONE[e.kind] || 'gold';
    return el('article.eos-entry.kind-' + e.kind + '.tone-' + tone,
      el('div.eos-entry-meta', (KIND_WORD[e.kind] || 'Chronicle') + ' · ' + dateOf(e)),
      el('h4.eos-entry-title', e.title || ''),
      e.choice ? el('p.eos-entry-choice', (e.kind === 'silence' ? 'Silence chose: ' : 'You chose: ') + e.choice) : null,
      el('p.eos-entry-text', e.text || ''));
  }

  function render(body) {
    const game = S.game, st = game.state;
    body.textContent = '';
    if (!st || !st.story) { body.appendChild(el('p.eos-empty', 'Nothing has been written yet.')); return; }
    const story = st.story, api = game.sim.api || {};
    const age = AGES[Math.max(0, Math.min(AGES.length - 1, story.chapter || 0))];
    const wrap = el('div.eos-chron');
    wrap.append(
      el('div.eos-chron-head',
        el('div.eos-chron-age', age.numeral + ' · ' + age.name),
        el('div.eos-chron-chapter', CHAPTER_NAMES[story.chapter] || ''),
        el('div.eos-chron-date', (st.civ.name ? st.civ.name + ' · ' : '') + 'Year ' + st.time.year)),
      pathBlock(api));

    if (story.ending && api.storyEnding) {
      const e = api.storyEnding();
      if (e) wrap.appendChild(el('div.eos-pending', el('div', el('div.eos-pending-title', e.title + ' · ' + e.subtitle), el('div.eos-pending-sub', 'The tale of this people is told.')),
        el('button.eoo-btn.small', { type: 'button', onclick: () => S.openEnding() }, 'Epilogue')));
    }
    const pending = api.storyPending ? api.storyPending() : [];
    for (const p of pending) {
      const left = Number.isFinite(p.daysLeft) ? Math.ceil(p.daysLeft) : null;
      wrap.appendChild(el('div.eos-pending',
        el('div', el('div.eos-pending-title', p.title), el('div.eos-pending-sub', 'An omen awaits your answer' + (left !== null ? ' · ' + left + (left === 1 ? ' day' : ' days') + ' until silence answers' : ''))),
        el('button.eoo-btn.small.primary', { type: 'button', onclick: () => S.openOmen(p.id) }, 'Answer')));
    }

    // journal, grouped by chapter, newest first
    const byChapter = new Map();
    for (const e of story.journal) { const ch = e.chapter || 0; if (!byChapter.has(ch)) byChapter.set(ch, []); byChapter.get(ch).push(e); }
    const chapters = [...byChapter.keys()].sort((a, b) => b - a);
    if (!chapters.length) wrap.appendChild(el('p.eos-empty', 'The first page is still blank. Watch a while.'));
    chapters.forEach((ch, i) => {
      const a = AGES[Math.max(0, Math.min(AGES.length - 1, ch))];
      const d = el('details', { open: i === 0 }, el('summary', a.numeral + ' · ' + (CHAPTER_NAMES[ch] || a.name)));
      const list = byChapter.get(ch);
      for (let k = list.length - 1; k >= 0; k--) d.appendChild(entryNode(list[k]));
      wrap.appendChild(d);
    });

    // the god's history of civilizations
    const past = st.god.chronicle || [];
    const pd = el('details', { open: past.length > 0 && !chapters.length }, el('summary', 'Peoples you have watched (' + past.length + ')'));
    if (!past.length) pd.appendChild(el('p.eos-empty', 'This is the first people you have watched. Whatever becomes of them will be written here, and will go with you to the next.'));
    else pd.appendChild(el('ol.eos-past', past.map((r) => el('li.tone-gold',
      el('div.eos-past-name', (r.name || 'A people') + (r.people && r.people !== r.name ? ' of the ' + r.people : '')),
      el('div.eos-past-ending', r.endingTitle || r.ending || ''),
      el('div.eos-past-fate', [r.fate, AGES[r.age] ? 'reached the ' + AGES[r.age].name : null, r.years ? r.years + (r.years === 1 ? ' year' : ' years') : null].filter(Boolean).join(' · '))))));
    wrap.appendChild(pd);

    // counsel already given
    const seen = TIPS.filter((t) => story.flags['tip_' + t.id]);
    if (seen.length) {
      wrap.appendChild(el('details', el('summary', 'Counsel given (' + seen.length + ')'),
        el('ul.eos-counsel', seen.map((t) => el('li', el('b', t.title + '. '), t.text)))));
    }
    body.appendChild(wrap);
  }

  const def = {
    title: 'Chronicle', icon: emblem('scroll', 22), side: 'right', wide: true,
    render(body) { sig = signature(); render(body); },
    update(body) { const s = signature(); if (s !== sig) { sig = s; const top = body.scrollTop; render(body); body.scrollTop = top; } },
  };
  return { def, render };
}
