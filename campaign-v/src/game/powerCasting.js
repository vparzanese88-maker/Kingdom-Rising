// POWER TARGETING AND CASTING — arming a power, casting it on click, channelling while held. Owner: ui-core (controller).
// There are no cooldowns, charges or costs anywhere here: a known power may be used as often as the player likes.
// The one question asked of the player: the first time in a session a city-killing power (data/powers.js
// danger 'city') is about to fall where it would likely destroy the god's own people (sim.api.powerFootprint(…).lethal),
// a dialog asks "Strike anyway?" once — never again that session, and never at all once "Don't ask again" is ticked
// (setting askBeforeRuin). It is a question, not a block: there is no delay, cost or cooldown behind it.
import { POWER_BY_ID, defaultStance } from '../sim/data/powers.js';
import { pickEntity, nearestEntity, resolveEntity } from './picking.js';

export const STANCES = ['guard', 'roam', 'ravage'];
/** Powers that take a `shape` option, and the shapes each understands (first = default). */
export const POWER_SHAPES = {
  metamorph: ['beast', 'tree', 'stone', 'restore'],
  sig_hades: ['host', 'harvest'],
};
/** Powers that take a `variant` option (first = default). */
export const POWER_VARIANTS = {
  sig_apollo: ['heal', 'burn'],
  sig_demeter: ['spring', 'summer', 'autumn', 'winter', 'release'],
  ore_gift: ['stone', 'metal', 'marble', 'aether'],
};
// The player-facing variant names follow the resources they yield; the sim names two of them after the vein itself.
const SIM_VARIANT = { ore_gift: { metal: 'ore', aether: 'crystal' } };
// which entity kinds a unit-targeted power may be aimed at
const UNIT_KINDS = { hero: ['person'], banish: ['creature'], possess: ['creature'] };
const UNIT_RADIUS = 9; // metres around the click searched for a suitable target

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** aimRay: () => the pick ray of whatever the player aims with (mouse, or the pad's reticle). */
export function createPowerCasting(game, ctl, aimRay) {
  const target = { x: 0, y: 0, z: 0, entity: null };   // reused every cast
  const chanOpts = { dt: 0, phase: 'hold', scale: 1, shape: undefined, stance: 'guard', variant: undefined };
  let channel = null;        // {powerId, toggled} while a channel power is flowing
  let lastFailText = '', lastFailAt = 0, confirming = false;
  let ruinAsked = false;     // the ruinous-strike question was answered "strike" this session: never asked again

  const sim = () => game.sim;
  function fail(reason, fallback) {
    const text = reason && reason !== 'unavailable' ? String(reason) : fallback;
    const now = performance.now();
    if (text === lastFailText && now - lastFailAt < 1800) return; // a held channel must not spam
    lastFailText = text; lastFailAt = now;
    if (game.ui && game.ui.toast) game.ui.toast(text, 'warn');
  }
  function canCast(id) {
    try { const r = sim().canCast(id); return r && typeof r === 'object' ? r : { ok: !!r }; } catch (e) { console.warn('[controller] canCast threw', e); return { ok: false, reason: 'That power is not answering.' }; }
  }
  function shapeFor(id) { const list = POWER_SHAPES[id]; return list ? (list.includes(ctl.powerShape) ? ctl.powerShape : list[0]) : undefined; }
  function variantFor(id) {
    const list = POWER_VARIANTS[id];
    if (!list) return ctl.powerVariant || undefined;
    // Turn of the Seasons with no season picked: send none, so the sim turns the wheel one step per cast.
    if (id === 'sig_demeter' && !list.includes(ctl.powerVariant)) return undefined;
    const v = list.includes(ctl.powerVariant) ? ctl.powerVariant : list[0];
    const map = SIM_VARIANT[id];
    return map && map[v] ? map[v] : v;
  }
  // A summon takes its own temper (Host of Shades ravages) unless the player explicitly picked a stance.
  function stanceFor(id) {
    if (ctl.summonStanceChosen && STANCES.includes(ctl.summonStance)) return ctl.summonStance;
    return defaultStance(id) || (STANCES.includes(ctl.summonStance) ? ctl.summonStance : 'guard');
  }
  function optsFor(id) { return { shape: shapeFor(id), stance: stanceFor(id), variant: variantFor(id) }; }
  function aimAt(hit, entity) {
    target.x = hit.x; target.z = hit.z; target.y = Number.isFinite(hit.y) ? hit.y : 0; target.entity = entity || null;
    return target;
  }
  /** Where a power with no explicit target lands: under the cursor, else at the camera's focus. */
  function fallbackPoint() {
    if (ctl.hover) return ctl.hover;
    const rig = game.engine && game.engine.cameraRig;
    const f = rig && rig.focus;
    return { x: f && Number.isFinite(f.x) ? f.x : 0, y: f && Number.isFinite(f.y) ? f.y : 0, z: f && Number.isFinite(f.z) ? f.z : 0 };
  }
  function cast(id, tgt, opts) {
    let res;
    try { res = sim().castPower(id, tgt, opts); } catch (e) { console.error(`[controller] castPower("${id}") threw`, e); res = { ok: false, reason: 'That power faltered.' }; }
    if (!res || !res.ok) { fail(res && res.reason, `${(POWER_BY_ID[id] || {}).name || 'That power'} cannot be used there.`); return false; }
    return true;
  }

  async function castGlobal(def) {
    if (def.worldEnder) {
      if (confirming) return false;
      confirming = true;
      let choice = 'cancel';
      try {
        choice = await game.ui.modal({
          title: def.name, pause: true, alert: true, focus: 1,
          html: `<p>${esc(def.desc)}</p><p><strong>This will end the world you are watching.</strong> Every mortal, every city and every creature in it will be destroyed. It cannot be stopped once begun, and it cannot be undone.</p><p>You yourself lose nothing: this is one of the true endings, and afterwards you go on to a new people with all your power intact.</p>`,
          options: [{ id: 'cast', label: 'End this world', danger: true }, { id: 'cancel', label: 'Stay my hand', cancel: true }],
        });
      } catch (e) { console.warn('[controller] confirmation dialog failed', e); }
      confirming = false;
      if (choice !== 'cast') return false;
      const again = canCast(def.id);
      if (!again.ok) { fail(again.reason, `${def.name} is not yet yours to use.`); return false; }
    }
    return cast(def.id, aimAt(fallbackPoint(), null), optsFor(def.id));
  }

  /** The footprint of a ruinous strike that should be asked about first, or null (see the header). */
  function ruinousFootprint(id, x, z) {
    const def = POWER_BY_ID[id];
    if (ruinAsked || !def || def.worldEnder || def.danger !== 'city') return null;
    if (game.settings && game.settings.get && game.settings.get('askBeforeRuin') === false) return null;
    let fp = null;
    try { const api = sim().api; fp = api && api.powerFootprint ? api.powerFootprint(id, x, z) : null; } catch { fp = null; }
    return fp && fp.lethal ? fp : null;
  }
  /** Ask once, then strike at the very place that was aimed at (the target is copied before the dialog opens). */
  async function askThenCast(def, at, entity, fp) {
    if (confirming) return false;
    confirming = true;
    let choice = 'cancel', dontAsk = false;
    const people = fp.people === 1 ? 'one' : String(fp.people);
    try {
      choice = await game.ui.modal({
        title: def.name, pause: true, alert: true, focus: 1,
        html: `<p><strong>This will likely destroy your people. Strike anyway?</strong></p>`
          + `<p>${esc(people)} of your ${esc(String(fp.total))} people stand within its reach${fp.buildings ? `, with ${esc(String(fp.buildings))} of their buildings` : ''}.</p>`
          + `<p class="eoo-dim">Saving them and ending them are both your right. You will not be asked again this session.</p>`
          + `<label class="eoo-check"><input type="checkbox" data-dont-ask> Don't ask again</label>`,
        options: [{ id: 'cast', label: 'Strike', danger: true }, { id: 'cancel', label: 'Stay my hand', cancel: true }],
        onFinish: (id, dialog) => { const box = dialog && dialog.querySelector ? dialog.querySelector('[data-dont-ask]') : null; dontAsk = !!(box && box.checked); },
      });
    } catch (e) { console.warn('[controller] confirmation dialog failed', e); choice = 'cast'; }
    confirming = false;
    if (dontAsk && game.settings && game.settings.set) { try { game.settings.set('askBeforeRuin', false); } catch { /* optional */ } }
    if (choice !== 'cast') return false;
    ruinAsked = true;
    const again = canCast(def.id);
    if (!again.ok) { fail(again.reason, `${def.name} is not yet yours to use.`); return false; }
    return cast(def.id, aimAt(at, entity), optsFor(def.id));
  }
  /** Cast at `hit` (entity: a unit target), asking first if this is the session's first ruinous strike. */
  function strike(def, hit, entity) {
    const fp = ruinousFootprint(def.id, hit.x, hit.z);
    if (fp) { askThenCast(def, { x: hit.x, y: hit.y, z: hit.z }, entity, fp); return true; }
    return cast(def.id, aimAt(hit, entity), optsFor(def.id));
  }

  /** controller.selectPower(id|null). Returns true if the power was armed or cast. */
  function select(id) {
    if (id === null || id === undefined || id === '') { disarm(); return false; }
    const def = POWER_BY_ID[id];
    if (!def) { fail('', 'No such power.'); return false; }
    const can = canCast(id);
    if (!can.ok) { fail(can.reason, `${def.name} is not yet yours to use.`); return false; }
    if (def.target === 'none') { castGlobal(def); return true; }
    if (ctl.selectedPower === id) { disarm(); return false; } // pressing the same key again puts it away
    stopChannel();
    ctl.selectedPower = id;
    game.events.emit('ui:powerSelected', { powerId: id });
    return true;
  }
  /**
   * Arm a power without ever casting it on the spot — the gamepad's hotbar cycling. A world-wide power (rain, the
   * flood …) is held ready like any other and goes off on the next cast press (pad A or a click), not when the
   * player merely steps past it. Returns true if the power is now armed.
   */
  function arm(id) {
    const def = POWER_BY_ID[id];
    if (!def) return false;
    const can = canCast(id);
    if (!can.ok) { fail(can.reason, `${def.name} is not yet yours to use.`); return false; }
    if (ctl.selectedPower === id) return true;
    stopChannel();
    ctl.selectedPower = id;
    game.events.emit('ui:powerSelected', { powerId: id });
    return true;
  }
  function disarm() {
    stopChannel();
    if (ctl.selectedPower === null) return;
    ctl.selectedPower = null;
    game.events.emit('ui:powerSelected', { powerId: null });
  }

  function startChannel(id, toggled) {
    if (!ctl.hover) return;
    const o = optsFor(id);
    chanOpts.dt = 0; chanOpts.phase = 'start'; chanOpts.scale = ctl.brushScale; chanOpts.shape = o.shape; chanOpts.stance = o.stance; chanOpts.variant = o.variant;
    if (cast(id, aimAt(ctl.hover, null), chanOpts)) channel = { powerId: id, toggled };
  }
  function stopChannel() {
    if (!channel) return;
    const id = channel.powerId;
    channel = null;
    chanOpts.dt = 0; chanOpts.phase = 'end'; chanOpts.scale = ctl.brushScale;
    try { sim().castPower(id, aimAt(fallbackPoint(), null), chanOpts); } catch (e) { console.warn('[controller] ending a channel threw', e); }
  }

  /** The entity a unit-targeted power would strike for a click at `hit`. */
  function unitTarget(id, hit) {
    const kinds = UNIT_KINDS[id];
    const st = game.state;
    let ray = null;
    try { ray = aimRay ? aimRay() : game.engine.screenToRay ? game.engine.screenToRay(game.input.mouse.x, game.input.mouse.y) : null; } catch { ray = null; }
    const filter = id === 'hero' ? (kind, e) => e.alive && e.civId === 0 && !e.hero && !e.shape : id === 'possess' ? (kind, e) => e.alive && !e.possessed : null;
    return pickEntity(st, ray, hit, { kinds, filter }) || nearestEntity(st, hit.x, hit.z, UNIT_RADIUS, kinds, filter);
  }

  /**
   * Per-frame: react to the left button and the gamepad's cast button. `usable` is false while the pointer
   * is over the UI or a drag is in progress.
   * Returns true if this frame's click was consumed by a power.
   */
  function update(rdt, usable, inForm) {
    const id = ctl.selectedPower;
    const m = game.input.mouse;
    // in an animal body the pad's A button is "climb / flap", so the cast moves to the right stick's click there
    const padAction = inForm ? 'padFormCast' : 'padCast';
    const padCast = game.input.wasPressed(padAction), padHeld = game.input.isDown(padAction);
    if (!id) { if (channel) stopChannel(); return false; }
    const def = POWER_BY_ID[id];
    if (!def) { disarm(); return false; }
    const pressed = usable && ((m.pressed & 1) !== 0 || padCast);
    const held = (m.buttons & 1) !== 0 || padHeld;

    if (def.mode === 'channel') {
      const hold = game.settings.get('holdToChannel') !== false;
      if (hold) {
        if (!channel && pressed) startChannel(id, false);
        else if (channel && !held) stopChannel();
      } else if (pressed) {
        if (channel) stopChannel(); else startChannel(id, true);
      }
      if (channel && channel.powerId !== id) stopChannel();
      if (channel && ctl.hover && (channel.toggled || held)) {
        chanOpts.dt = rdt; chanOpts.phase = 'hold'; chanOpts.scale = ctl.brushScale;
        let res;
        try { res = sim().castPower(id, aimAt(ctl.hover, null), chanOpts); } catch (e) { console.error(`[controller] channel "${id}" threw`, e); res = { ok: false, reason: 'That power faltered.' }; }
        if (!res || !res.ok) { fail(res && res.reason, `${def.name} cannot reach there.`); channel = null; }
      }
      return pressed;
    }

    if (!pressed) return false;
    // a world-wide power armed from the pad's hotbar: the press releases it, wherever the ring points
    if (def.target === 'none') { disarm(); castGlobal(def); return true; }
    if (!ctl.hover) { fail('', 'Aim at the world to use that power.'); return true; }
    if (def.target === 'unit') {
      const ent = unitTarget(id, ctl.hover);
      if (!ent) { fail('', id === 'hero' ? 'Choose a mortal to anoint.' : 'There is nothing there for that power to take hold of.'); return true; }
      const e = resolveEntity(game, ent);
      strike(def, e && Number.isFinite(e.x) ? { x: e.x, y: Number.isFinite(e.y) ? e.y : ctl.hover.y, z: e.z } : ctl.hover, ent);
      return true;
    }
    if (confirming) return true;          // the question is up: a second click does not strike past it
    strike(def, ctl.hover, null);
    return true;
  }

  return { select, arm, disarm, update, stopChannel, cast, canCast, optsFor, isChannelling: () => !!channel, isAsking: () => confirming };
}
