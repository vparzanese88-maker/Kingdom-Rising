// BEAT ENGINE — presents data-driven beats (see beats/*.js), holds omens until the god answers, lets a long
// silence answer for the god, and keeps the journal. All progress lives in state.story:
//   done[beatId]  = chosen option id ('' for beats without a choice)  → a beat can never fire twice
//   queue         = ids of omens that have been put to the god and still await an answer
//   asked[beatId] = sim time the omen was put
//   journal       = [{day, year, title, text, kind, chapter, beatId, choice?}]   kind: title|beat|deed|omen|choice|silence|ending
//   silenced[beatId] = 1 when the omen was answered by the long silence, not by the god
//
// BEAT (data):
//   { id, chapter (age index 0..5, or null = any age), kind: 'title'|'beat'|'deed'|'omen'|'finale', icon, title,
//     days?: minimum days into the chapter, after?: beat id(s) that must be resolved first, late?: may still fire in a later chapter,
//     urgent?: ignores pacing, when(c) → bool, text: string | (c) → string, onPresent?(c), effect?(c) (beats without options),
//     xp?: [track, amount], timeoutDays?: number,
//     options?: [{ id, label, hint, tone: 'grace'|'wrath'|'wonder'|'quiet', when?(c), lean?: {shepherd?, tyrant?, absent?},
//                  xp?: [track, amount], effect?(c), result: string | (c) → string, silent?: true }],
//     stale?(c) → bool: an omen whose question has gone away is withdrawn unanswered ('story:withdrawn' {beatId}) }
// The option marked `silent` is what a long silence resolves to (default: the last option).
import { AGES } from '../data/ages.js';
import { num, DAY } from './context.js';

export const OMEN_TIMEOUT_DAYS = 8;     // one full year without a sign
/** The words that open a silent answer, true to how long the omen actually waited. */
export function silenceLead(days) {
  if (days >= OMEN_TIMEOUT_DAYS) return 'A full year passed and you gave no sign. The silence was taken for an answer.';
  if (days <= 1) return 'The day ran out and you gave no sign. The silence was taken for an answer.';
  return 'The days ran out and you gave no sign. The silence was taken for an answer.';
}
const GAP_AFTER_BEAT = 55;              // sim seconds between two presented beats
const GAP_AFTER_OMEN = 70;
const GAP_AFTER_CHOICE = 25;
const JOURNAL_CAP = 400;

export const CHAPTER_TITLES = ['The First Fire', 'The Furrow and the Shrine', 'Walls and Oaths', 'The Measure of Heaven', 'The Bright Noon', 'What Sleeps Beneath'];

export class BeatEngine {
  /** @param {import('./context.js').StoryCtx} c  @param {Array<object>} beats */
  constructor(c, beats) {
    this.c = c;
    this.beats = beats;
    this.byId = Object.create(null);
    for (const b of beats) {
      if (this.byId[b.id]) throw new Error('duplicate story beat id: ' + b.id);
      this.byId[b.id] = b;
    }
    this._warned = Object.create(null);
  }

  warn(where, e) {
    if (this._warned[where]) return;
    this._warned[where] = true;
    if (typeof console !== 'undefined') console.warn('[story] ' + where + ' failed:', e && e.message ? e.message : e);
  }

  // ── views ────────────────────────────────────────────────────────────────────────────────────
  options(beat) {
    const c = this.c, out = [];
    if (!beat.options) return out;
    for (const o of beat.options) {
      let ok = true;
      if (o.when) { try { ok = !!o.when(c); } catch (e) { ok = false; this.warn(beat.id + '.' + o.id + '.when', e); } }
      if (ok) out.push(o);
    }
    // an omen must always be answerable
    if (!out.length) out.push(beat.options[beat.options.length - 1]);
    return out;
  }
  resolveText(beat, text) {
    const c = this.c;
    try { return c.fmt(typeof text === 'function' ? text(c) : text); } catch (e) { this.warn(beat.id + '.text', e); return ''; }
  }
  /** A plain, serialisable description of a beat as it reads right now (what 'story:beat' carries). */
  view(beat) {
    const c = this.c, st = c.state;
    const chapter = beat.chapter == null ? c.chapter : beat.chapter;
    const age = AGES[Math.max(0, Math.min(AGES.length - 1, chapter))];
    const v = {
      id: beat.id, kind: beat.kind || 'beat', icon: beat.icon || 'eye', chapter,
      numeral: age.numeral, ageName: age.name, chapterTitle: CHAPTER_TITLES[chapter] || '',
      title: this.resolveText(beat, beat.title), text: this.resolveText(beat, beat.text),
      day: st.time.day, year: st.time.year, path: c.path, options: [],
    };
    if (beat.kind === 'title') { v.blurb = age.blurb; v.travel = age.travel; v.travelDesc = age.travelDesc; }
    if (beat.options) {
      for (const o of this.options(beat)) v.options.push({ id: o.id, label: this.resolveText(beat, o.label), hint: this.resolveText(beat, o.hint || ''), tone: o.tone || 'quiet' });
      v.timeoutDays = num(beat.timeoutDays, OMEN_TIMEOUT_DAYS);
      const asked = c.story.asked[beat.id];
      v.daysLeft = asked === undefined ? v.timeoutDays : Math.max(0, v.timeoutDays - (c.t - asked) / DAY);
    }
    return v;
  }
  pending() {
    const out = [], q = this.c.story.queue;
    for (let i = 0; i < q.length; i++) { const b = this.byId[q[i]]; if (b) out.push(this.view(b)); }
    return out;
  }

  // ── journal ──────────────────────────────────────────────────────────────────────────────────
  journal(kind, title, text, beat, choice) {
    const c = this.c, st = c.state, j = c.story.journal;
    const e = { day: st.time.day, year: st.time.year, title, text, kind, chapter: c.chapter, beatId: beat ? beat.id : null };
    if (choice) e.choice = choice;
    j.push(e);
    if (j.length > JOURNAL_CAP) j.splice(0, j.length - JOURNAL_CAP);
    return e;
  }

  // ── eligibility ──────────────────────────────────────────────────────────────────────────────
  eligible(beat) {
    const c = this.c, story = c.story;
    if (c.did(beat.id) || story.queue.indexOf(beat.id) >= 0) return false;
    if (beat.chapter != null) {
      if (beat.chapter > story.chapter) return false;
      if (beat.chapter < story.chapter && !beat.late) return false;
    }
    if (beat.after) {
      if (typeof beat.after === 'string') { if (!c.did(beat.after)) return false; }
      else for (let i = 0; i < beat.after.length; i++) if (!c.did(beat.after[i])) return false;
    }
    if (beat.days != null && beat.chapter === story.chapter && c.chapterDays() < beat.days) return false;
    if (!beat.when) return true;
    try { return !!beat.when(c); } catch (e) { this.warn(beat.id + '.when', e); return false; }
  }

  /** One scan per story tick: present at most one newly eligible beat. */
  scan() {
    const c = this.c, story = c.story, t = c.t;
    const paced = t >= story.nextBeatT;
    const omenWaiting = story.queue.length > 0;
    // the age's title card opens its chapter: nothing else is told before it (chapters() presents it)
    const card = this.byId['title_' + story.chapter];
    if (card && !c.did(card.id)) return null;
    for (let i = 0; i < this.beats.length; i++) {
      const b = this.beats[i];
      if (b.kind === 'title') continue; // title cards are presented by the chapter clock
      if (!b.urgent) {
        if (!paced) continue;
        if (b.options && omenWaiting) continue; // one question at a time
      }
      if (!this.eligible(b)) continue;
      this.present(b);
      return b;
    }
    return null;
  }

  // ── presenting ───────────────────────────────────────────────────────────────────────────────
  /** Put a beat before the god. Beats without options resolve at once. Returns the emitted view (or null). */
  present(beat) {
    const c = this.c, story = c.story;
    if (!beat || c.did(beat.id) || story.queue.indexOf(beat.id) >= 0 || story.ending) return null;
    if (beat.onPresent) { try { beat.onPresent(c); } catch (e) { this.warn(beat.id + '.onPresent', e); } }
    const hasOptions = !!(beat.options && beat.options.length);
    if (hasOptions) {
      story.queue.push(beat.id);
      story.asked[beat.id] = c.t;
      story.run.omens++;
    } else {
      story.done[beat.id] = '';
      if (beat.effect) { try { beat.effect(c); } catch (e) { this.warn(beat.id + '.effect', e); } }
      if (beat.xp) c.xp(beat.xp[0], beat.xp[1], 'chronicle');
    }
    const v = this.view(beat);
    this.journal(hasOptions ? 'omen' : (beat.kind || 'beat'), v.title, v.text, beat);
    story.nextBeatT = c.t + (hasOptions ? GAP_AFTER_OMEN : beat.kind === 'title' ? 12 : GAP_AFTER_BEAT);
    story.lastWordT = c.t;
    if (hasOptions) c.log('An omen awaits your answer: ' + v.title, 'story');
    c.sim.events.emit('story:beat', { beat: v });
    return v;
  }

  /** The god answers an omen. `silent` = the long silence answered instead. Returns true if the answer was taken. */
  choose(beatId, optionId, silent) {
    const c = this.c, story = c.story;
    const qi = story.queue.indexOf(beatId);
    const beat = this.byId[beatId];
    if (qi < 0 || !beat || !beat.options || story.ending) return false;
    const avail = this.options(beat);
    let opt = null;
    for (const o of avail) if (o.id === optionId) opt = o;
    if (!opt) return false;
    story.queue.splice(qi, 1);
    delete story.asked[beatId];
    story.done[beatId] = opt.id;
    story.marks['ans_' + beatId] = c.t;
    if (silent) { story.run.silences++; c.lean('absent', 5); } else { story.run.choices++; story.marks.lastSign = c.t; }
    // which answers were the silence's (an epilogue must not credit the god with a choice it never made)
    if (silent) (story.silenced || (story.silenced = {}))[beatId] = 1; else if (story.silenced) delete story.silenced[beatId];
    if (opt.lean) for (const p in opt.lean) c.lean(p, opt.lean[p]);
    if (opt.effect) { try { opt.effect(c); } catch (e) { this.warn(beatId + '.' + opt.id + '.effect', e); } }
    if (opt.xp && !silent) c.xp(opt.xp[0], opt.xp[1], 'omen');
    const label = this.resolveText(beat, opt.label);
    let result = this.resolveText(beat, opt.result || '');
    if (silent) result = silenceLead(num(beat.timeoutDays, OMEN_TIMEOUT_DAYS)) + ' ' + result;
    const title = this.resolveText(beat, beat.title);
    this.journal(silent ? 'silence' : 'choice', title, result, beat, label);
    story.nextBeatT = Math.max(story.nextBeatT, c.t + GAP_AFTER_CHOICE);
    story.lastWordT = c.t;
    c.sim.events.emit('story:choice', { beatId, optionId: opt.id, silent: !!silent, title, label, result, tone: opt.tone || 'quiet' });
    return true;
  }

  /** Omens left unanswered for a long while answer themselves. */
  timeouts() {
    const c = this.c, story = c.story, q = story.queue;
    for (let i = 0; i < q.length; i++) {
      const beat = this.byId[q[i]];
      if (!beat) { q.splice(i, 1); i--; continue; } // a beat from an older version of the campaign
      // the question went away by other means (e.g. the god woke a held people with a cast): withdraw it, unanswered
      let stale = false;
      if (beat.stale) { try { stale = !!beat.stale(c); } catch (e) { this.warn(beat.id + '.stale', e); } }
      if (stale) { q.splice(i, 1); i--; delete story.asked[beat.id]; c.sim.events.emit('story:withdrawn', { beatId: beat.id }); continue; }
      const asked = num(story.asked[beat.id], c.t);
      if (story.asked[beat.id] === undefined) story.asked[beat.id] = c.t;
      if (c.t - asked < num(beat.timeoutDays, OMEN_TIMEOUT_DAYS) * DAY) continue;
      const avail = this.options(beat);
      let pick = avail[avail.length - 1];
      for (const o of avail) if (o.silent) pick = o;
      this.choose(beat.id, pick.id, true);
      return; // one per tick
    }
  }

  /** The age changed (or the run began): move the chapter and show its title card. */
  chapters() {
    const c = this.c, story = c.story;
    const age = c.age;
    if (age > story.chapter) {
      story.chapter = age;
      story.chapterT = c.t;
    }
    const title = this.byId['title_' + story.chapter];
    if (title && !c.did(title.id) && (story.chapter > 0 || c.t >= 3)) this.present(title);
  }
}
