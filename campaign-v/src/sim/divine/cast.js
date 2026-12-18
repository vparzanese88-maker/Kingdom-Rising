// DIVINE — castPower: the one door every divine power goes through.
//
// It checks the power is KNOWN (nothing else ever limits a god: no cooldowns, charges, mana or timers), resolves the
// target, runs the power's handler (./powers/*.js) inside the shared environment so that every effect is measured,
// then counts mastery, remembers the cast for the avatar and announces it.
//
// Channel powers (raise, lower, smooth, forest, scorch) are called every frame while held with opts.dt (real seconds)
// and opts.phase 'start' | 'hold' | 'end'; a missing phase is inferred. 'power:cast' is emitted on the start only.
//
// Events: 'power:cast' {powerId, x, y, z, radius, rank, opts, note} (note: e.g. 'No one here needed healing', else null) · 'deed' {type, x, z, r, amount, powerId, good, answers}
// PURE JS.
import { POWER_BY_ID } from '../data/powers.js';
import { clamp, fin, EDGE } from './env.js';
import { rankMult } from './god.js';
import { targetReason } from './targets.js';
import { SKY_POWERS } from './powers/sky.js';
import { SEA_POWERS } from './powers/sea.js';
import { EARTH_POWERS } from './powers/earth.js';
import { LIFE_POWERS } from './powers/life.js';
import { DEATH_POWERS } from './powers/death.js';
import { FIRE_POWERS } from './powers/fire.js';
import { BEAST_POWERS } from './powers/beasts.js';
import { FORM_POWERS } from './powers/form.js';
import { SIGNATURE_POWERS } from './powers/signatures.js';

export const HANDLERS = { ...SKY_POWERS, ...SEA_POWERS, ...EARTH_POWERS, ...LIFE_POWERS, ...DEATH_POWERS, ...FIRE_POWERS, ...BEAST_POWERS, ...FORM_POWERS, ...SIGNATURE_POWERS };

/**
 * @param {ReturnType<import('./env.js').createEnv>} E
 * @param {{refreshAegis:Function}} hazards
 */
export function createCaster(E, hazards) {
  const sim = E.sim, god = E.god;
  /** the channel being held, if any (runtime only): {powerId, x, z, …handler scratch} */
  let session = null;

  function run(def, x, z, target, opts, phase, dt, entity) {
    const st = sim.state, rank = god.rankOf(def.id);
    let r = god.powerRadius(def.id);
    if (def.mode === 'channel') r *= clamp(fin(opts.scale, 1), 0.25, 4);
    const c = {
      E, sim, st, ops: E.ops, rng: sim.rng, def, id: def.id, x, z, r, rank, m: rankMult(rank), opts, target, entity, phase, dt, session,
      /** announce the deed to the mortals — only if any are there to be touched by it or to see it (global powers always) */
      deed(type, amount, good, answers, reach) {
        if (reach > 0 && !E.ops.people(c.x, c.z, reach + 250).some((p) => p.alive)) return;
        E.deed(type, c.x, c.z, Math.max(0, fin(reach)), amount, good, answers);
      },
    };
    hazards.refreshAegis();
    E.begin(def.id, true, false);
    let res;
    try { res = HANDLERS[def.id](c); } catch (err) {
      console.error(`[divine] power "${def.id}" failed`, err);
      res = { ok: false, reason: 'The power slipped from your hand', error: String(err && err.message || err) };
    } finally { E.ops.flushTrees(); E.done(); }
    // (handlers return shared result objects such as `ok`: copy before writing this cast's facts on it)
    res = !res || res.ok === undefined ? { ok: true } : { ...res };
    res.x = c.x; res.z = c.z; res.radius = r; res.rank = rank;
    if (c.note) res.note = c.note;   // a cast that touched no one says so (a UI may show it as a caption)
    return res;
  }

  function announce(def, res, opts) {
    const st = sim.state;
    god.bumpMastery(def.id);
    god.deed('casts');
    E.emit('power:cast', { powerId: def.id, x: res.x, y: E.ground(res.x, res.z), z: res.z, radius: res.radius, rank: res.rank, opts, note: res.note || null });
    st.god.lastCast = { x: res.x, z: res.z, t: st.time.t, powerId: def.id };
  }

  /** Release a held channel (the hand moved on to something else, or the state was replaced). */
  function endSession(silent) {
    const s = session;
    if (!s) return;
    if (!silent && sim.state) { const def = POWER_BY_ID[s.powerId]; if (def) run(def, s.x, s.z, { x: s.x, z: s.z }, s.opts || {}, 'end', 0, null); }
    session = null;
  }

  /** Resolve a target to a place and (optionally) an entity. Returns {x, z, entity} or {reason}. */
  function aim(def, target) {
    const st = sim.state;
    let entity = null;
    if (target.entity && target.entity.kind != null && target.entity.id != null) entity = E.ops.getById(target.entity.kind, target.entity.id);
    let x = fin(target.x, NaN), z = fin(target.z, NaN);
    if ((x !== x || z !== z) && entity) { x = fin(entity.x, NaN); z = fin(entity.z, NaN); }
    if (x !== x || z !== z) {
      if (def.target !== 'none') return { reason: def.target === 'unit' ? 'Choose a target' : 'Choose a place' };
      x = st.civ.center.x; z = st.civ.center.z;
    }
    return { x: clamp(x, -EDGE, EDGE), z: clamp(z, -EDGE, EDGE), entity };
  }

  /**
   * May the god use this power — and, if a target is given, would it take hold there? The only things that can ever
   * say no are "not known yet" and "that is no place for it". {ok, reason?}; reason is a short human sentence.
   */
  function canCast(powerId, target) {
    const can = god.canCast(powerId);
    if (!can.ok || target == null || typeof target !== 'object') return can;
    const def = POWER_BY_ID[powerId];
    const at = aim(def, target);
    if (at.reason) return { ok: false, reason: at.reason };
    const why = targetReason(E, def, at.x, at.z, at.entity, rankMult(god.rankOf(powerId)), god.powerRadius(powerId));
    return why ? { ok: false, reason: why } : { ok: true };
  }

  /**
   * Use a divine power. target: {x, z, y?, entity?: {kind, id}} · opts: {dt?, phase?, shape?, stance?, variant?, scale?}
   * @returns {{ok:boolean, reason?:string}}
   */
  function castPower(powerId, target, opts) {
    const def = POWER_BY_ID[powerId];
    if (!sim.state) return { ok: false, reason: 'No world' };
    const can = god.canCast(powerId);
    if (!can.ok) return can;
    if (!HANDLERS[powerId]) return { ok: false, reason: 'This power has no form yet' };
    target = target || {}; opts = opts || {};
    const st = sim.state;
    const at = aim(def, target);
    if (at.reason) return { ok: false, reason: at.reason };
    const { x, z, entity } = at;
    if (def.mode !== 'channel') {
      const why = targetReason(E, def, x, z, entity, rankMult(god.rankOf(powerId)), god.powerRadius(powerId));
      if (why) return { ok: false, reason: why };
    }

    if (def.mode === 'channel') {
      let phase = opts.phase;
      const held = !!session && session.powerId === powerId;
      if (phase !== 'start' && phase !== 'hold' && phase !== 'end') phase = held ? 'hold' : 'start';
      if (phase === 'hold' && !held) phase = 'start';                   // a hold that never had a start begins the stroke
      if (phase === 'end' && !held) return { ok: true };
      if (phase === 'start') { endSession(false); session = { powerId, x, z, opts }; }
      session.x = x; session.z = z; session.opts = opts;
      const dt = phase === 'end' ? 0 : clamp(fin(opts.dt, 1 / 60), 0, 0.1);
      const res = run(def, x, z, target, opts, phase, dt, entity);
      if (phase === 'start' && res.ok) announce(def, res, opts);
      else if (res.ok && st.god.lastCast) { st.god.lastCast.x = x; st.god.lastCast.z = z; st.god.lastCast.t = st.time.t; st.god.lastCast.powerId = powerId; }
      if (phase === 'end' || !res.ok) session = null;
      return res.ok ? { ok: true } : { ok: false, reason: res.reason };
    }

    const res = run(def, x, z, target, opts, 'instant', 0, entity);
    if (!res.ok) return res.error ? { ok: false, reason: res.reason, error: res.error } : { ok: false, reason: res.reason };
    announce(def, res, opts);
    return res.note ? { ok: true, note: res.note } : { ok: true };
  }

  return { castPower, canCast, endSession };
}
