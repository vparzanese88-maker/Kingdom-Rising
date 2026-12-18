// STORY CONTEXT — the one object every beat, tip and ending receives (`c`).
// It reads the game state defensively (other modules may be stubs or mid-change) and offers the small set of
// world-changing operations story effects are allowed to use. Every operation goes through `sim.api.*` when the
// owning module provides it and falls back to a direct, schema-true state change when it does not, so a story
// effect always has a mechanical consequence and never throws. PURE JS: no DOM, no Math.random, no Date.now.
import { TIME, AGES } from '../data/ages.js';
import { PEOPLE_BY_ID, NAME_PARTS, coinName } from '../data/peoples.js';
import { GOD_BY_ID } from '../data/gods.js';
import { FORM_BY_ID } from '../data/forms.js';
import { CREATURE_BY_ID } from '../data/creatures.js';
import { article, fillArticles } from './grammar.js';

export const DAY = TIME.DAY_SECONDS;
export const PATHS = ['shepherd', 'tyrant', 'absent'];
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
/** 'a' or 'an' for a word (see grammar.js). */
export { article };
/** The plain lower-case name of a shape the god may wear (an animal form or a possessed creature); 'animal' if unknown. */
export function formNameOf(kind, type) {
  if (!type) return 'animal';
  const d = kind === 'creature' ? CREATURE_BY_ID[type] || FORM_BY_ID[type] : FORM_BY_ID[type] || CREATURE_BY_ID[type];
  return d ? String(d.name).toLowerCase() : 'animal';
}

/** Fields the story adds to state.story at run time (the typedef in state.js lists the first seven). */
export function ensureStory(state) {
  if (!state.story || typeof state.story !== 'object') state.story = {};
  const s = state.story;
  if (!s.flags || typeof s.flags !== 'object') s.flags = {};
  if (!s.done || typeof s.done !== 'object') s.done = {};
  if (!Array.isArray(s.queue)) s.queue = [];
  if (!Array.isArray(s.journal)) s.journal = [];
  if (s.path === undefined) s.path = null;
  if (s.ending === undefined) s.ending = null;
  s.chapter = num(s.chapter, 0);
  // ── story-owned extensions ──
  /** choice-driven leanings (added to by omen options) */
  if (!s.scores) s.scores = { shepherd: 0, tyrant: 0, absent: 0 };
  /** total leanings (choices + deeds + the people's hearts), recomputed every story tick */
  if (!s.lean) s.lean = { shepherd: 0, tyrant: 0, absent: 0 };
  /** per-run counters fed by events (see tracker.js) */
  if (!s.run) s.run = {};
  const r = s.run;
  for (const k of ['casts', 'good', 'bad', 'slain', 'died', 'slainFoes', 'prayers', 'answered', 'ignored', 'summoned', 'descents',
    'monstersSlain', 'omens', 'silences', 'choices', 'wildSeen', 'heroes', 'killCasts']) r[k] = num(r[k], 0);
  if (!r.cast || typeof r.cast !== 'object') r.cast = {};
  /** key → sim time of the first occurrence */
  if (!s.marks) s.marks = {};
  /** beatId → sim time an omen was put to the god (for the long silence) */
  if (!s.asked) s.asked = {};
  if (!s.titan) s.titan = { state: 'asleep', id: null, wakeT: 0, wakePop: 0, abstract: false };
  s.nextTick = num(s.nextTick, 0);
  s.nextBeatT = num(s.nextBeatT, 0);
  s.nextTipT = num(s.nextTipT, 0);
  s.chapterT = num(s.chapterT, 0);
  if (s.death === undefined) s.death = null;       // {cause, byGod, t} once the civilization is extinct
  if (s.chronicled === undefined) s.chronicled = false;
  if (s.endT === undefined) s.endT = null;
  if (s.pathLock === undefined) s.pathLock = null; // debug: force a path
  if (s.align0 === undefined) s.align0 = 0;        // the god's alignment when this people began (path.js)
  return s;
}

export class StoryCtx {
  /** @param {import('../sim.js').Simulation} sim */
  constructor(sim) {
    this.sim = sim;
    this._tick = -1;      // cache stamp (story tick time)
    this._types = {};     // building type → 1 (exists, not a ruin) | 2 (complete and standing), civ 0 only
    this._pop = 0;
    this._sick = 0;
  }

  // ── plain reads ───────────────────────────────────────────────────────────────────────────────
  get state() { return this.sim.state; }
  get story() { return this.sim.state.story; }
  get civ() { return this.sim.state.civ; }
  get god() { return this.sim.state.god; }
  get flags() { return this.sim.state.story.flags; }
  get run() { return this.sim.state.story.run; }
  get t() { return num(this.sim.state.time.t); }
  get day() { return num(this.sim.state.time.day); }
  get year() { return num(this.sim.state.time.year, 1); }
  get season() { return num(this.sim.state.time.season); }
  get age() { return clamp(num(this.civ.age) | 0, 0, AGES.length - 1); }
  get chapter() { return this.story.chapter; }
  get path() { return this.story.path; }
  get level() { return num(this.god.level, 1); }
  get faith() { return num(this.civ.stats && this.civ.stats.faith); }
  get fear() { return num(this.civ.stats && this.civ.stats.fear); }
  get hubris() { return num(this.civ.stats && this.civ.stats.hubris); }
  get food() { return num(this.civ.res && this.civ.res.food); }
  get aether() { return num(this.civ.res && this.civ.res.aether); }
  get alive() { return this.civ.alive !== false; }
  get center() { return this.civ.center || { x: 0, z: 0 }; }
  /** Days since the current chapter (age) began. */
  chapterDays() { return (this.t - this.story.chapterT) / DAY; }
  /** Days since the run began. */
  runDays() { return this.t / DAY; }
  /** Days since the god last used any power (since the run began if never). */
  /** Days since the god last gave any sign: a power used, or an omen answered (a silence is no sign). */
  quietDays() {
    const a = this.story.marks.lastCast, b = this.story.marks.lastSign;
    const m = Math.max(a === undefined ? 0 : a, b === undefined ? 0 : b);
    return (this.t - m) / DAY;
  }
  did(beatId) { return Object.prototype.hasOwnProperty.call(this.story.done, beatId); }
  /** The option chosen for a beat (undefined if not answered). */
  chose(beatId) { return this.story.done[beatId]; }
  /** How many times the god has used a power this run. */
  casts(powerId) { return num(this.run.cast[powerId]); }
  castsAny(ids) { let n = 0; for (let i = 0; i < ids.length; i++) n += num(this.run.cast[ids[i]]); return n; }
  /** Record the first time something happened; returns true the first time. */
  mark(key) { if (this.story.marks[key] === undefined) { this.story.marks[key] = this.t; return true; } return false; }
  /** Seconds since a mark (Infinity if it never happened). */
  since(key) { const m = this.story.marks[key]; return m === undefined ? Infinity : this.t - m; }
  daysSince(key) { return this.since(key) / DAY; }

  /** Refresh the per-tick caches (building types, living population). Called once per story tick. */
  refresh() {
    const st = this.state;
    this._tick = st.time.t;
    const types = this._types;
    for (const k in types) types[k] = 0;
    const bs = st.buildings || [];
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      if (!b || num(b.civId) !== 0 || b.status === 'ruin') continue;
      const done = num(b.progress) >= 1 && b.status !== 'site';
      if (done) types[b.type] = 2; else if (!types[b.type]) types[b.type] = 1;
    }
    let pop = 0, sick = 0;
    const ps = st.people || [];
    for (let i = 0; i < ps.length; i++) { const p = ps[i]; if (p && p.alive && num(p.civId) === 0) { pop++; if (num(p.sick) > 0) sick++; } }
    this._pop = Math.max(pop, 0);
    this._sick = sick;
  }
  /** Living mortals of the god's people (the larger of the civ's own count and what is actually in the world). */
  get pop() { return Math.max(this._pop, num(this.civ.stats && this.civ.stats.pop)); }
  get sick() { return Math.max(this._sick, num(this.civ.stats && this.civ.stats.sick)); }
  /** A building of this type exists (being built or standing). */
  has(type) { return num(this._types[type]) >= 1; }
  /** A building of this type stands complete. */
  built(type) { return this._types[type] === 2; }
  /** First building of a type (complete ones preferred), or null. */
  building(type) {
    const bs = this.state.buildings || []; let any = null;
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      if (!b || b.type !== type || num(b.civId) !== 0 || b.status === 'ruin') continue;
      if (num(b.progress) >= 1 && b.status !== 'site') return b;
      if (!any) any = b;
    }
    return any;
  }

  // ── the cast of the chronicle ──────────────────────────────────────────────────────────────────
  /** The rival settlement the story follows (nearest living one when first asked); null if the world has none. */
  rival() {
    const st = this.state, f = this.flags, list = st.rivals || [];
    if (f.rivalId != null) { for (let i = 0; i < list.length; i++) if (list[i] && list[i].id === f.rivalId) return list[i]; }
    let best = null, bd = Infinity; const c = this.center;
    for (let i = 0; i < list.length; i++) {
      const r = list[i]; if (!r || r.alive === false || r.relation === 'destroyed') continue;
      const d = (num(r.x) - c.x) ** 2 + (num(r.z) - c.z) ** 2;
      if (d < bd) { bd = d; best = r; }
    }
    if (best) { f.rivalId = best.id; f.rivalName = best.name || 'the far city'; }
    return best;
  }
  rivalAlive() { const r = this.rival(); return !!r && r.alive !== false && r.relation !== 'destroyed'; }
  /** Change the followed rival. attitude/pop are deltas; relation is absolute ('peace'|'war'|'ally'|'vassal'|'destroyed'). */
  rivalAdjust(d) {
    const r = this.rival(); if (!r) return;
    const api = this.sim.api;
    if (api.adjustRival) { try { api.adjustRival(r.id, d); } catch (e) { /* neighbour not ready */ } } else {
      if (d.attitude) r.attitude = clamp(num(r.attitude) + d.attitude, -100, 100);
      if (d.pop) r.pop = Math.max(0, Math.round(num(r.pop) + d.pop));
    }
    if (d.relation && r.relation !== d.relation) r.relation = d.relation;
    if (d.relation === 'destroyed') { r.alive = false; r.pop = 0; r.strength = 0; }
    const civ = this.civ;
    if (!api.adjustRival) civ.atWar = (this.state.rivals || []).some((x) => x && x.alive !== false && x.relation === 'war');
  }

  person(id) {
    if (id == null) return null;
    const ps = this.state.people || [];
    for (let i = 0; i < ps.length; i++) if (ps[i] && ps[i].id === id) return ps[i];
    return null;
  }
  /** The marked mortal of the hero arc (may be dead, or no longer in the world). */
  hero() { return this.person(this.flags.heroId); }
  heroLives() { const h = this.hero(); return h ? !!h.alive : !this.flags.heroDead && !!this.flags.heroName; }
  /** Choose the child of the hero arc: a living child of the people old enough to walk out alone to the
   *  high places (6 to 12, nearest 9 first; deterministic), else the youngest of 5 or more, else just a name. */
  chooseHero() {
    const f = this.flags;
    if (f.heroName) return;
    const ps = this.state.people || []; let best = null, bestScore = Infinity;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i]; if (!p || !p.alive || num(p.civId) !== 0 || p.shape) continue;
      const a = num(p.age, 30);
      const score = a >= 6 && a <= 12 ? Math.abs(a - 9) : a >= 5 && a < 6 ? 10 + (6 - a) : a > 12 && a < 16 ? 20 + a : Infinity;
      if (score < bestScore || (score === bestScore && best && p.id < best.id)) { best = p; bestScore = score; }
    }
    if (best) { f.heroId = best.id; f.heroName = best.name || this.makeName(best.sex); f.heroSex = best.sex === 'm' ? 'm' : 'f'; }
    else { f.heroSex = this.sim.rng.chance(0.5) ? 'm' : 'f'; f.heroName = this.makeName(f.heroSex); f.heroId = null; }
    f.heroYear = this.year;
  }
  /** Adopt an existing mortal as the story's hero (when the god anoints one by hand). */
  adoptHero(p) {
    if (!p) return;
    const f = this.flags;
    f.heroId = p.id; f.heroName = p.name || this.makeName(p.sex); f.heroSex = p.sex === 'm' ? 'm' : 'f';
    f.heroDead = p.alive ? undefined : (p.cause || 'fate');
    if (f.heroYear === undefined) f.heroYear = this.year;
  }
  markHero() { const h = this.hero(); if (h && h.alive) h.hero = true; }
  /** End the hero's life. byGod: the god's own hand. */
  killHero(cause, byGod) {
    const h = this.hero();
    if (h && h.alive) this.kill(h, cause, byGod);
    this.flags.heroDead = cause;
  }
  kill(p, cause, byGod) {
    if (!p || !p.alive) return;
    const api = this.sim.api;
    if (api.killPerson) { try { api.killPerson(p, cause, { byGod: !!byGod }); return; } catch (e) { /* fall through */ } }
    p.alive = false; p.anim = 'dead'; p.deadT = this.t; p.cause = cause; p.speed = 0;
    this.sim.events.emit('person:died', { p, cause, byGod: !!byGod });
  }
  /** The ruler's name: always the civ's living leader when it has one (the ruler changes as rulers die);
   *  otherwise the last ruler named while they live, else a name coined for this people. */
  kingName() {
    const f = this.flags;
    const l = this.person(this.civ.leaderId);
    if (l && l.alive && l.name) { f.kingId = l.id; f.kingName = l.name; f.kingSex = l.sex === 'f' ? 'f' : 'm'; return f.kingName; }
    const was = f.kingId != null ? this.person(f.kingId) : null;
    if (!f.kingName || (f.kingId != null && !(was && was.alive))) {
      f.kingId = null; f.kingSex = this.sim.rng.chance(0.5) ? 'f' : 'm'; f.kingName = this.makeName(f.kingSex);
    }
    return f.kingName;
  }
  /** The living mortal the story last named as ruler (or the civ's leader). */
  king() {
    this.kingName();
    const k = this.person(this.flags.kingId);
    if (k && k.alive) return k;
    const l = this.person(this.civ.leaderId);
    return l && l.alive ? l : null;
  }
  /** Put a mortal of the people on the throne (the old ruler steps aside, or does not survive it). */
  crown(p) {
    if (!p || !p.alive || num(p.civId) !== 0) return;
    const civ = this.civ;
    civ.leaderId = p.id; p.role = 'leader'; p.workId = null;
    if (civ.flags) civ.flags.hadLeader = 1;
    const f = this.flags; f.kingId = p.id; f.kingName = p.name || f.kingName; f.kingSex = p.sex === 'f' ? 'f' : 'm';
  }
  /** An original Greek-flavoured name from the shared syllable banks (uses the sim RNG: deterministic). */
  makeName(sex) {
    return coinName(NAME_PARTS[sex === 'm' ? 'm' : 'f'], this.sim.rng);
  }
  /** The Titan's creature object while it walks the world. */
  titan() {
    const id = this.story.titan.id; if (id == null) return null;
    const cs = this.state.creatures || [];
    for (let i = 0; i < cs.length; i++) if (cs[i] && cs[i].id === id) return cs[i];
    return null;
  }
  titanAwake() { return this.story.titan.state === 'awake'; }
  /** More of the people than there are beds for (the HUD marks the count with '!'). */
  housingShort() { const s = this.civ.stats; return !!s && num(s.pop) > num(s.housing) && num(s.housing) >= 0 && this.alive; }
  /** Metres between the Titan and the city centre (Infinity when it is not in the world). */
  titanDistance() {
    const tc = this.titan(); if (!tc || !tc.alive) return Infinity;
    const c = this.center; return Math.hypot(num(tc.x) - c.x, num(tc.z) - c.z);
  }
  /** Living mortals of the people within r metres of a point. */
  near(x, z, r) {
    const ps = this.state.people || [], r2 = r * r; let n = 0;
    for (let i = 0; i < ps.length; i++) { const p = ps[i]; if (p && p.alive && num(p.civId) === 0 && (p.x - x) ** 2 + (p.z - z) ** 2 <= r2) n++; }
    return n;
  }

  // ── words ──────────────────────────────────────────────────────────────────────────────────────
  get godName() { const g = GOD_BY_ID[this.god.id]; return g ? g.name : 'Deathless One'; }
  get cityName() { return this.civ.name || 'the settlement'; }
  get peopleName() { const p = PEOPLE_BY_ID[this.civ.peopleId]; return p ? p.name : 'your people'; }
  /**
   * The shape the god wears among them: the current form, else the last one worn this run (a beat written about a
   * descent may be read after the god has risen: it names the horse the girl saw, not 'animal').
   */
  get formName() {
    const f = this.god.form, fl = this.flags;
    return f ? formNameOf(f.kind, f.type) : formNameOf(fl.lastFormKind, fl.lastForm);
  }
  /** Pick a text by the god's current path. */
  byPath(o) { const p = this.path; return (p && o[p]) || o.none || o.shepherd || ''; }
  /** Fill {tokens} in a text. */
  fmt(text) {
    if (typeof text !== 'string' || text.indexOf('{') < 0) return text || '';
    // {a:key} / {A:key}: any token with its article ('{a:form}' → 'an eagle', '{A:monster}' → 'A hydra')
    if (text.indexOf(':') >= 0) text = fillArticles(text, (k) => this.token(k));
    return text.replace(/\{(\w+)\}/g, (m, k) => { const v = this.token(k); return v === undefined ? m : v; });
  }
  /** The value of one {token} (undefined if unknown). */
  token(k) {
    const f = this.flags, male = f.heroSex === 'm';
    const self = this;
    const kmale = () => { self.kingName(); return f.kingSex !== 'f'; };
    switch (k) {
      case 'god': return self.godName;
      case 'city': return self.cityName;
      case 'people': return self.peopleName;
      case 'hero': return f.heroName || 'the marked one';
      case 'rival': if (!f.rivalName) self.rival(); return f.rivalName || 'the people beyond the ridge';
      case 'king': return self.kingName();
      case 'voice': return f.voiceName || 'the girl';
      case 'form': return self.formName;
      case 'aform': return article(self.formName) + ' ' + self.formName;
      // the shape the Stranger omen saw (remembered when it was presented), else the god's shape now
      case 'stranger': { const s = f.strangerForm; return s ? formNameOf(s.kind, s.type) : self.formName; }
      case 'age': return AGES[self.age].name;
      case 'he': return male ? 'he' : 'she';
      case 'He': return male ? 'He' : 'She';
      case 'him': return male ? 'him' : 'her';
      case 'his': return male ? 'his' : 'her';
      case 'His': return male ? 'His' : 'Her';
      case 'khe': return kmale() ? 'he' : 'she';
      case 'kHe': return kmale() ? 'He' : 'She';
      case 'khim': return kmale() ? 'him' : 'her';
      case 'khis': return kmale() ? 'his' : 'her';
      case 'kHis': return kmale() ? 'His' : 'Her';
      case 'monarch': return kmale() ? 'king' : 'queen';
      case 'Monarch': return kmale() ? 'King' : 'Queen';
      default: return undefined;
    }
  }

  // ── operations (the mechanical consequences of story) ─────────────────────────────────────────
  /** Lean the god toward a path (omen options). */
  lean(path, n) { const s = this.story.scores; if (path in s) s[path] = num(s[path]) + n; }
  /** Award experience on a track ('grace'|'wrath'|'wonder'). */
  xp(track, amount, reason) {
    if (!(amount > 0)) return;
    const api = this.sim.api, c = this.center;
    if (api.awardXp) { try { api.awardXp(track, amount, reason || 'story', c.x, c.z); return; } catch (e) { /* fall through */ } }
    const xp = this.god.xp || (this.god.xp = { grace: 0, wrath: 0, wonder: 0 });
    xp[track] = num(xp[track]) + amount;
    this.sim.events.emit('god:xp', { track, amount, reason: reason || 'story', x: c.x, z: c.z });
  }
  /** Add (or with a negative amount, take) a resource. */
  res(kind, amount) {
    const api = this.sim.api;
    if (api.addResource) { try { return api.addResource(kind, amount); } catch (e) { /* fall through */ } }
    const r = this.civ.res || (this.civ.res = {});
    r[kind] = Math.max(0, num(r[kind]) + amount);
    return r[kind];
  }
  /** Shift devotion and dread across the whole people. */
  faithFear(dFaith, dFear) {
    const api = this.sim.api;
    // the civ-wide figures move at once (the next census recomputes them from the mortals' own hearts)
    const s = this.civ.stats;
    s.faith = clamp(num(s.faith) + dFaith, 0, 100); s.fear = clamp(num(s.fear) + dFear, 0, 100);
    if (api.adjustFaith) { try { api.adjustFaith(null, dFaith, dFear); return; } catch (e) { /* fall through */ } }
    const ps = this.state.people || [];
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i]; if (!p || !p.alive || num(p.civId) !== 0) continue;
      p.faith = clamp(num(p.faith) + dFaith, 0, 100); p.fear = clamp(num(p.fear) + dFear, 0, 100);
    }
  }
  /** Shift the people's pride in themselves. */
  pride(d) { const s = this.civ.stats; s.hubris = clamp(num(s.hubris) + d, 0, 100); }
  joy(d) { const s = this.civ.stats; s.happiness = clamp(num(s.happiness, 60) + d, 0, 100); }
  /** A named civ multiplier (see Civ.mods in state.js) lasting `days` (omit for the rest of the run). */
  mod(name, mult, days) {
    const mods = this.civ.mods || (this.civ.mods = {});
    const m = { ...mult };
    if (days > 0) m.until = this.t + days * DAY;
    mods['story_' + name] = m;
  }
  /** Teach the god a power ahead of its level (a boon). Returns true if it was new. */
  unlockPower(powerId) {
    const u = this.god.unlocked || (this.god.unlocked = {});
    if (u[powerId]) return false;
    u[powerId] = true;
    this.sim.events.emit('god:unlock', { powerId });
    return true;
  }
  unlockForm(formId) {
    const f = this.god.forms || (this.god.forms = {});
    if (f[formId] || !FORM_BY_ID[formId]) return false;
    f[formId] = true;
    this.sim.events.emit('god:unlock', { formId });
    return true;
  }
  /** A line in the HUD's event feed. */
  log(text, kind) {
    const api = this.sim.api, c = this.center, k = kind || 'story';
    if (api.logEvent) { try { api.logEvent(text, k, c.x, c.z); return; } catch (e) { /* fall through */ } }
    const st = this.state;
    if (!Array.isArray(st.log)) st.log = [];
    st.log.push({ day: st.time.day, year: st.time.year, text, kind: k });
    if (st.log.length > 200) st.log.splice(0, st.log.length - 200);
    this.sim.events.emit('log', { text, kind: k, x: c.x, z: c.z });
  }
  weather(kind, days) { const api = this.sim.api; if (api.setWeather) { try { api.setWeather(kind, days * DAY); } catch (e) { /* neighbour not ready */ } } }
  // story hazards are the world's doing unless a beat says otherwise (spawnHazard's own default is 'god', which
  // would credit or blame the god and makes the audio hold the onset sound for a cast that never comes)
  hazard(kind, x, z, opts) { const api = this.sim.api; if (api.spawnHazard) { try { return api.spawnHazard(kind, x, z, { source: 'world', ...(opts || {}) }); } catch (e) { /* neighbour not ready */ } } return null; }
  /** A bolt from the god's own hand at a place. */
  bolt(x, z, big) {
    const api = this.sim.api;
    if (api.strikeLightning) { try { api.strikeLightning(x, z, { big: !!big, byGod: true }); return; } catch (e) { /* fall through */ } }
    this.sim.events.emit('lightning', { x, y: 0, z, big: !!big });
  }
  /** Raise a monument bearing the god's sign beside the heart of the city. */
  monument() {
    const api = this.sim.api, c = this.center;
    if (!api.spawnBuilding) return null;
    const a = this.sim.rng.range(0, Math.PI * 2);
    for (let k = 0; k < 6; k++) {
      const d = 34 + k * 14, x = c.x + Math.sin(a + k) * d, z = c.z + Math.cos(a + k) * d;
      try { const b = api.spawnBuilding('divine_monument', x, z, { civId: 0, complete: true }); if (b) return b; } catch (e) { return null; }
    }
    return null;
  }
  damageBuilding(b, fraction) {
    if (!b) return;
    const api = this.sim.api, amount = num(b.maxHp, 200) * fraction;
    if (api.damageBuilding) { try { api.damageBuilding(b, amount, 'divine', { byGod: true }); return; } catch (e) { /* fall through */ } }
    b.hp = Math.max(1, num(b.hp, 200) - amount);
    this.sim.events.emit('building:changed', { b });
  }
  completeBuilding(b) {
    if (!b || num(b.progress) >= 1) return;
    const api = this.sim.api;
    if (api.completeBuilding) { try { api.completeBuilding(b); return; } catch (e) { /* fall through */ } }
    b.progress = 1; b.status = 'active'; b.hp = num(b.maxHp, b.hp);
    this.sim.events.emit('building:changed', { b });
  }
  /** Sicken up to n healthy mortals (deterministic pick). */
  infect(n, severity) {
    const ps = this.state.people || [], api = this.sim.api, rng = this.sim.rng; let left = n;
    for (let i = 0; i < ps.length && left > 0; i++) {
      const p = ps[i]; if (!p || !p.alive || num(p.civId) !== 0 || num(p.sick) > 0 || p.shape) continue;
      if (!rng.chance(0.2)) continue;
      if (api.infectPerson) { try { api.infectPerson(p, severity); } catch (e) { p.sick = severity; } } else p.sick = severity;
      left--;
    }
  }
  /** Lift sickness from the whole people. Returns how many were cured. */
  cureAll() {
    const ps = this.state.people || [], api = this.sim.api; let n = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i]; if (!p || !p.alive || num(p.civId) !== 0 || !(num(p.sick) > 0)) continue;
      if (api.curePerson) { try { api.curePerson(p); } catch (e) { p.sick = 0; } } else p.sick = 0;
      n++;
    }
    return n;
  }
  /** The god's hand closes on the sick (at most `cap`). Returns how many died. */
  cullSick(cap) {
    const ps = this.state.people || []; let n = 0;
    for (let i = 0; i < ps.length && n < cap; i++) {
      const p = ps[i]; if (!p || !p.alive || num(p.civId) !== 0 || !(num(p.sick) > 0)) continue;
      this.kill(p, 'culled', true); n++;
    }
    return n;
  }
  damageCreature(cr, fraction) {
    if (!cr || !cr.alive) return;
    const api = this.sim.api, amount = num(cr.maxHp, 1000) * fraction;
    if (api.damageCreature) { try { api.damageCreature(cr, amount, 'divine', { byGod: true }); return; } catch (e) { /* fall through */ } }
    cr.hp = Math.max(1, num(cr.hp, 1000) - amount);
  }
}
