// DIVINE — the god's progression: three XP tracks, levels, unlocks, skill points, aspects and per-power mastery.
//
// Only the god grows. XP always comes from EFFECT (what a deed actually changed in the world), never from the click.
// There are no cooldowns, charges, mana or timers anywhere in here: progression decides what is known and how strong.
//
// Past level 30 the god keeps growing in renown (data/powers.js RENOWN_XP): each mark is one more skill point and a title.
// Events emitted: 'god:xp' {track, amount, reason, x?, z?} · 'god:levelup' {level} · 'god:unlock' {powerId?|formId?}
//                 'god:renown' {renown, title} (a mark of renown past the level cap; one more skill point)
//                 'god:aspect' {aspectId, rank} (a skill point was spent) · 'god:mastery' {powerId, rank} (a power ranked up)
// PURE JS.
import { POWERS, POWER_BY_ID, ASPECT_BY_ID, ASPECTS, MASTERY_USES, LEVEL_CAP, xpForLevel, renownForXp, renownTitle } from '../data/powers.js';
import { GOD_BY_ID } from '../data/gods.js';
import { FORMS } from '../data/forms.js';

export const TRACKS = ['grace', 'wrath', 'wonder'];
const RANK_STEP = 0.15;            // each mastery rank: +15% radius and magnitude
const MAX_RANK = MASTERY_USES.length;

// Which powers each radius aspect widens.
const GENTLE = new Set(['heal', 'harvest', 'rainbow', 'fertile', 'fertility', 'inspire', 'hearth', 'spring', 'sea_bounty', 'resurrect', 'sig_aphrodite', 'sig_apollo', 'sig_athena']);
const AFTERSHOCK = new Set(['quake', 'meteor', 'wave', 'sig_poseidon', 'tartarus']);
const SHAPER = new Set(['raise', 'lower', 'smooth']);
const ARCHITECT = new Set(['forge', 'sig_hephaestus', 'monument']);

const fin = (v, d = 0) => (typeof v === 'number' && v === v && v !== Infinity && v !== -Infinity ? v : d);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export const totalXp = (g) => fin(g.xp.grace) + fin(g.xp.wrath) + fin(g.xp.wonder);
/** Level reached with a lifetime XP total (1..LEVEL_CAP). */
export function levelForXp(total) {
  let n = 1;
  while (n < LEVEL_CAP && total >= xpForLevel(n + 1)) n++;
  return n;
}
/** Mastery rank (1..5) for a number of casts. */
/**
 * A young god learns fast: deeds count for more over the first five levels (x2.5 at level 1, easing to x1 at level 6),
 * so the first unlocks arrive within minutes even while the tribe is a handful of people.
 */
export function youngMult(level) { return level < 6 ? 1 + 0.3 * (6 - Math.max(1, fin(level, 1))) : 1; }
export function rankForUses(uses) {
  let r = 1;
  for (let i = 1; i < MASTERY_USES.length; i++) if (uses >= MASTERY_USES[i]) r = i + 1;
  return r;
}
/** Radius / magnitude multiplier of a mastery rank. */
export const rankMult = (rank) => 1 + RANK_STEP * (clamp(fin(rank, 1), 1, MAX_RANK) - 1);

/**
 * @param {import('../sim.js').Simulation} sim
 * @param {{acting:string|null}} env  shared divine environment (env.acting = power id whose effects are being applied)
 */
export function createGod(sim, env) {
  const G = () => sim.state.god;
  const emit = (t, p) => sim.events.emit(t, p);
  const aspect = (id) => { const g = sim.state && sim.state.god; return g && g.aspects ? fin(g.aspects[id]) : 0; };

  /** Bring a god profile (new, loaded, or carried over from an older civilization) up to the current tables. */
  function ensure() {
    const g = G();
    if (!g.xp) g.xp = { grace: 0, wrath: 0, wonder: 0 };
    for (const t of TRACKS) g.xp[t] = Math.max(0, fin(g.xp[t]));
    g.aspects = g.aspects || {}; g.powers = g.powers || {}; g.unlocked = g.unlocked || {}; g.forms = g.forms || {}; g.deeds = g.deeds || {};
    g.skillPoints = Math.max(0, fin(g.skillPoints)); g.alignment = clamp(fin(g.alignment), -100, 100);
    for (const p of POWERS) {
      const m = g.powers[p.id] || (g.powers[p.id] = { uses: 0, rank: 1 });
      m.uses = Math.max(0, fin(m.uses)); m.rank = rankForUses(m.uses);
    }
    g.level = clamp(Math.max(fin(g.level, 1), levelForXp(totalXp(g))), 1, LEVEL_CAP);
    // marks of renown already earned (an older profile is credited them, with their skill points)
    const ren = renownForXp(totalXp(g));
    if (!(fin(g.renown) >= 0) || g.renown === undefined) g.renown = 0;
    if (g.level >= LEVEL_CAP && g.renown < ren) { g.skillPoints += Math.max(0, Math.min(ren - g.renown, aspectRoom(g))); g.renown = ren; }
    grantUnlocks(g.level, true);
    const def = GOD_BY_ID[g.id];
    if (def) { g.unlocked[def.signature] = true; g.forms[def.sacredForm] = true; }
    if (aspect('many_forms') > 0) for (const f of FORMS) g.forms[f.id] = true;
  }

  /** Aspect ranks not yet bought nor covered by unspent skill points. */
  function aspectRoom(g) {
    let room = 0;
    for (const a of ASPECTS) room += Math.max(0, a.max - fin(g.aspects[a.id]));
    return room - fin(g.skillPoints);
  }

  /** Everything a level opens: ordinary powers by level, animal forms by FORMS[].level. */
  function grantUnlocks(level, silent) {
    const g = G();
    for (const p of POWERS) {
      if (p.signature || p.level > level || g.unlocked[p.id]) continue;
      g.unlocked[p.id] = true;
      if (!silent) emit('god:unlock', { powerId: p.id });
    }
    for (const f of FORMS) {
      if (f.level > level || g.forms[f.id]) continue;
      g.forms[f.id] = true;
      if (!silent) emit('god:unlock', { formId: f.id });
    }
  }

  function checkLevel() {
    const g = G(), target = levelForXp(totalXp(g));
    while (g.level < target) {
      g.level++;
      g.skillPoints++;
      emit('god:levelup', { level: g.level });
      grantUnlocks(g.level, false);
    }
    if (g.level < LEVEL_CAP) return;
    const ren = renownForXp(totalXp(g));
    while (fin(g.renown) < ren) {
      g.renown = fin(g.renown) + 1;
      const point = aspectRoom(g) > 0;   // a skill point while any aspect rank is still to be had
      if (point) g.skillPoints++;
      const title = renownTitle(g.renown);
      emit('god:renown', { renown: g.renown, title, point });
      if (sim.api.logEvent && ren - g.renown < 3) sim.api.logEvent(`Your renown grows: ${GOD_BY_ID[g.id] ? GOD_BY_ID[g.id].name : 'the god'}, ${title}.${point ? ' (A new skill point.)' : ''}`, 'divine');
    }
  }

  /**
   * Grant experience. Applies the domain affinity of the acting power, Mythmaker, Reaper (deaths) and
   * The God Who Answers (prayers); moves the rolling alignment; levels up.
   * @param {'grace'|'wrath'|'wonder'} track
   * @param {number} amount  base XP before multipliers
   * @param {string} [reason]  short label for the HUD feed
   * @param {{kill?:boolean, ruin?:boolean, prayer?:boolean}} [o]  internal hints (external callers are classified by `reason`);
   *   kills and razings never get the young god's boost (a life is weighed by its people instead: env.js peopleWeight)
   * @returns {number} XP actually granted
   */
  function award(track, amount, reason, x, z, o) {
    if (!sim.state) return 0;
    const g = G();
    amount = fin(amount);
    if (!(amount > 0)) return 0;
    if (!TRACKS.includes(track)) track = 'wonder';
    const why = reason || '';
    const kill = o ? !!o.kill : /slain|slay|kill|death|reap/i.test(why);
    const prayer = o ? !!o.prayer : /prayer/i.test(why);
    const ruin = o ? !!o.ruin : /razed|ruin/i.test(why);
    // (the young god's quick start is for learning the world, not for a short cut through a massacre: kills, and the
    // homes knocked down with them, never get it)
    let mult = (1 + 0.08 * aspect('mythmaker')) * (kill || ruin ? 1 : youngMult(g.level));
    const acting = env.acting ? POWER_BY_ID[env.acting] : null;
    const gd = GOD_BY_ID[g.id];
    if (acting && gd && gd.affinity && gd.affinity[acting.domain]) mult *= gd.affinity[acting.domain];
    if (kill) mult *= 1 + 0.25 * aspect('reaper');
    if (prayer) mult *= 1 + 0.3 * aspect('answering_god');
    const amt = amount * mult;
    g.xp[track] = fin(g.xp[track]) + amt;
    // rolling alignment: every deed pulls the needle toward its pole in proportion to its weight
    const pull = clamp(amt / 400, 0, 0.25);
    const pole = track === 'grace' ? 100 : track === 'wrath' ? -100 : g.alignment * 0.9;
    g.alignment = clamp(g.alignment + (pole - g.alignment) * pull, -100, 100);
    const ev = { track, amount: amt, reason: why };
    if (x === x && z === z && x !== undefined && z !== undefined) { ev.x = x; ev.z = z; }
    emit('god:xp', ev);
    checkLevel();
    return amt;
  }

  /** Count one use of a power; returns the (possibly new) rank. */
  function bumpMastery(powerId) {
    const g = G();
    const m = g.powers[powerId] || (g.powers[powerId] = { uses: 0, rank: 1 });
    m.uses++;
    const r = rankForUses(m.uses);
    if (r !== m.rank) { m.rank = r; emit('god:mastery', { powerId, rank: r }); }
    return m.rank;
  }
  const rankOf = (powerId) => { const m = sim.state ? G().powers[powerId] : null; return m ? clamp(fin(m.rank, 1), 1, MAX_RANK) : 1; };

  /** Radius / magnitude multiplier from aspects alone, for a power. */
  function aspectRadius(powerId) {
    let m = 1;
    if (GENTLE.has(powerId)) m *= 1 + 0.2 * aspect('gentle_hand');
    if (AFTERSHOCK.has(powerId)) m *= 1 + 0.2 * aspect('aftershock');
    if (SHAPER.has(powerId)) m *= 1 + 0.3 * aspect('world_shaper');
    if (ARCHITECT.has(powerId)) m *= 1 + 0.25 * aspect('architect');
    return m;
  }
  /** Effective area radius of a power in metres (0 for single-target and global powers). */
  function powerRadius(powerId) {
    const def = POWER_BY_ID[powerId];
    if (!def || !sim.state) return 0;
    return def.radius * rankMult(rankOf(powerId)) * aspectRadius(powerId);
  }

  /** {ok, reason?}: a power is castable iff it is known. Nothing else ever limits a god. */
  function canCast(powerId) {
    const def = POWER_BY_ID[powerId];
    if (!def) return { ok: false, reason: 'No such power' };
    if (!sim.state) return { ok: false, reason: 'No world' };
    const g = G();
    if (g.unlocked[powerId]) return { ok: true };
    if (def.signature) { const owner = GOD_BY_ID[def.god]; return { ok: false, reason: `Only ${owner ? owner.name : 'another god'} wields this` }; }
    return { ok: false, reason: `Unlocks at level ${def.level}` };
  }

  function powerInfo(powerId) {
    const def = POWER_BY_ID[powerId];
    if (!def || !sim.state) return { unlocked: false, reason: 'No such power', rank: 1, uses: 0, nextRankAt: null, radius: 0, magnitude: 1 };
    const g = G(), m = g.powers[powerId] || { uses: 0, rank: 1 }, can = canCast(powerId);
    const rank = rankForUses(m.uses);
    return { unlocked: can.ok, reason: can.ok ? '' : can.reason, rank, uses: m.uses, nextRankAt: rank < MAX_RANK ? MASTERY_USES[rank] : null,
      radius: powerRadius(powerId), magnitude: rankMult(rank) };
  }

  /** Spend one skill point on an aspect (respecting its maximum rank). */
  function buyAspect(aspectId) {
    const def = ASPECT_BY_ID[aspectId];
    if (!def) return { ok: false, reason: 'No such aspect' };
    if (!sim.state) return { ok: false, reason: 'No world' };
    const g = G(), cur = fin(g.aspects[aspectId]);
    if (cur >= def.max) return { ok: false, reason: 'Already mastered' };
    if (g.skillPoints < 1) return { ok: false, reason: 'No skill points' };
    g.skillPoints--;
    g.aspects[aspectId] = cur + 1;
    if (aspectId === 'many_forms') for (const f of FORMS) if (!g.forms[f.id]) { g.forms[f.id] = true; emit('god:unlock', { formId: f.id }); }
    emit('god:aspect', { aspectId, rank: cur + 1 });
    return { ok: true, rank: cur + 1 };
  }

  /** Debug: put the god at exactly level n (XP is raised or lowered to match), with everything that level opens. */
  function setLevel(n) {
    const g = G();
    n = clamp(Math.round(fin(n, 1)), 1, LEVEL_CAP);
    const need = xpForLevel(n), have = totalXp(g);
    if (have < need || levelForXp(have) > n) {
      const scale = have > 0 ? need / have : 0;
      if (have > 0) for (const t of TRACKS) g.xp[t] *= scale; else for (const t of TRACKS) g.xp[t] = need / 3;
      // floating point: make sure the total is not a hair under the threshold
      const short = need - totalXp(g); if (short > 0) g.xp.wonder += short + 1e-6;
    }
    if (n > g.level) { g.skillPoints += n - g.level; }
    const rose = n > g.level;
    g.level = n;
    if (rose) emit('god:levelup', { level: n });
    grantUnlocks(n, false);
    return g.level;
  }
  /** Debug: know every power (all signatures included) and every form; grant a point for every aspect rank. */
  function unlockAll() {
    const g = G();
    for (const p of POWERS) if (!g.unlocked[p.id]) { g.unlocked[p.id] = true; emit('god:unlock', { powerId: p.id }); }
    for (const f of FORMS) if (!g.forms[f.id]) { g.forms[f.id] = true; emit('god:unlock', { formId: f.id }); }
    let need = 0; for (const a of ASPECTS) need += a.max - fin(g.aspects[a.id]);
    if (g.skillPoints < need) g.skillPoints = need;
  }
  const deed = (key, n = 1) => { const d = G().deeds; d[key] = fin(d[key]) + n; };

  return { ensure, award, bumpMastery, rankOf, powerRadius, powerInfo, canCast, buyAspect, setLevel, unlockAll, aspect, deed, checkLevel };
}
