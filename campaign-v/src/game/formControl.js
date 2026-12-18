// DESCENT — the god walking the mortal world as an animal (or wearing a creature). Owner: ui-core (controller).
// While state.god.form is set: movement keys drive sim.stepForm in REAL time (camera-relative; a long frame is walked in
// slices, FORM_SLICE / FORM_MAX_DT below, so the body keeps its speed at any frame rate), the camera rig
// follows the body, and F (or controller.ascend()) returns the god to the sky above the same spot: the view cuts to a
// pose above the treetops first (never a frame from inside a crown) and rises from there.
//
// The follow camera sits behind a heading WE give it (not the body's raw heading): it swings behind the body while
// the player runs forward or glides, turns only gently for sideways input, and holds still while the player runs
// toward the lens — otherwise camera-relative "back" would chase its own tail and the view would spin. This is the
// ONE yaw smoother of the follow camera (the rig takes the heading as it is, `smoothed: true`), and it is exact for a
// steadily turning body (`followAngle`), so the swing is the same at 30, 60 or 144 fps and with uneven frame times.
//
// Movement is camera-relative, but against the camera's own yaw (rig.followYaw(): behind the body plus the player's
// orbit, never a dodge round a tree, so an obstacle never steers the body), and that basis is LATCHED while the stick
// is held in one direction: holding W+D runs the body diagonally in a straight line while the camera swings in
// behind it, instead of the old feedback loop (the camera turns, so "diagonal" turns again: a ~1 rad/s spiral). It is
// taken afresh when the stick is let go or turned by more than LATCH_TURN, and every frame the player orbits the view.
// rig.followYaw() is the camera's TARGET (heading + orbit), not its eased yaw, so a re-latch after a flick puts the
// body square in the view. While the stick is held, the part of the heading's turn that an orbit caused is taken back
// out of the orbit offset (rig.rebaseYaw), so orbit-steering turns the view once, at the input rate, not twice.
import { GOD_BY_ID } from '../sim/data/gods.js';
import { FORM_BY_ID } from '../sim/data/forms.js';
import { CREATURE_BY_ID } from '../sim/data/creatures.js';
import { heightAt, WORLD } from '../sim/world.js';
import { BUILDING_BY_ID } from '../sim/data/buildings.js';

// The ascent starts from ASCENT_DIST metres at ASCENT_PITCH (about 51 m over the ground: above the tallest crowns,
// pines of up to ~25 m) and rises from there to the divine view.
export const ASCENT_DIST = 60, ASCENT_PITCH = 1.0;

// ── where a land form comes down ────────────────────────────────────────────────────────────────────────────────
// Asked to descend at the camera's focus (or the ground under the cursor), a body that walks is set down on the nearest
// open ground: dry, not steep, DESCENT_CLEAR metres clear of every building (HEARTH_CLEAR of the great hearth and its
// fire, which the city is built around) and out of any harmful hazard — never in the hearth or in a house, and its act
// (the horse's spring, the bull's rush) lands on open ground. Fliers and swimmers are placed by the simulation itself.
export const DESCENT_CLEAR = 4, HEARTH_CLEAR = 9, DESCENT_SEARCH = 96;
// The body moves in REAL time at any frame rate: a long frame (a slow machine, software WebGL) is walked in pieces of
// FORM_SLICE real seconds (stepForm sub-steps each piece with its terrain and collision checks), up to FORM_MAX_DT a
// frame — so down to 0.5 fps the eagle still covers its 34 m/s, and a stall of many seconds does not fling the body.
export const FORM_SLICE = 0.1, FORM_MAX_DT = 2;
// an orbit offset further round than this (radians) counts either way round: the body may turn either way to face it
export const ORBIT_EITHER = 2.8;
// while the stick is held, the camera heading's turn never swings the view further than this (radians) off the body's
// run (a turn toward it is always taken)
export const VIEW_OFF_MAX = Math.PI / 2;
export const LATCH_TURN = 0.5;   // radians the stick must turn before the movement basis is taken afresh from the camera
// The follow camera's heading turns toward the body's at these rates (1/s): while idle, running forward (or gliding),
// sideways, and toward the lens.
export const CAM_RATE = { idle: 2.2, forward: 3.4, side: 0.9, back: 0 };

const wrapA = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
/**
 * The camera heading y turned toward a body heading that went from a0 to a1 during dt, at rate k (1/s): an exact
 * first-order follow of a linearly turning target, so the lag behind a body turning at ω is ω/k at any frame length
 * (a plain y += (a1 − y)(1 − e^(−k·dt)) lags by an amount that changes with every frame time). k ≤ 0 holds y. Pure.
 */
export function followAngle(y, a0, a1, k, dt) {
  if (!(k > 0) || !(dt > 0) || !Number.isFinite(y)) return y;
  const a1u = a0 + wrapA(a1 - a0), yu = a0 + wrapA(y - a0);
  const e = Math.exp(-k * dt), c = (1 - e) / (k * dt);
  return wrapA(a1u - (a1u - a0) * c + (yu - a0) * e);
}

/** Real seconds the body should move this frame: the frame's own real length (game.realDt), within [rdt, FORM_MAX_DT]. */
export function formFrameDt(rdt, real) {
  const r = typeof rdt === 'number' && rdt > 0 ? rdt : 0;
  const t = typeof real === 'number' && Number.isFinite(real) && real > r ? real : r;
  return Math.min(FORM_MAX_DT, t);
}
const SAFE_HAZARDS = new Set(['aegis', 'spring', 'sunray', 'bless', 'blessing', 'charis', 'golden', 'harvest', 'grove', 'rainbow']);
const EDGE = WORLD.HALF - 24;
const fin = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Distance from (x,z) to a building's footprint, conservatively (a box is taken at its half diagonal). */
export function footprintDistance(b, x, z) {
  const def = BUILDING_BY_ID[b.type] || null;
  const d = b.data || {};
  if (def && def.shape === 'ring') return Math.abs(Math.hypot(x - b.x, z - b.z) - fin(d.radius, 0)) - 2;
  if (def && def.shape === 'linear' && Number.isFinite(d.x2) && Number.isFinite(d.z2)) {
    const vx = d.x2 - b.x, vz = d.z2 - b.z, l2 = vx * vx + vz * vz;
    const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - b.x) * vx + (z - b.z) * vz) / l2)) : 0;
    return Math.hypot(x - (b.x + vx * t), z - (b.z + vz * t)) - Math.max(2, fin(def.w, 4) * 0.5);
  }
  const half = def ? Math.hypot(fin(def.w, 4), fin(def.d, 4)) * 0.5 : 5;
  return Math.hypot(x - b.x, z - b.z) - half;
}

/**
 * Where a land form should be set down when asked for (x, z): {x, z, moved}. The spot itself if it is open ground,
 * else the nearest open spot on rings round it (deterministic), else (x, z) unchanged (the simulation then finds its
 * own landing). Fliers and swimmers: (x, z) unchanged.
 */
export function descentSpot(state, x, z, formId) {
  const def = FORM_BY_ID[formId];
  const out = { x, z, moved: false };
  if (!state || !state.world || !def || def.loco === 'fly' || def.loco === 'swim' || !Number.isFinite(x) || !Number.isFinite(z)) return out;
  const w = state.world, sea = fin(w.seaLevel, 0);
  const reach = Math.max(fin(def.size, 1), fin(def.length, 0) * 0.5) * 1.2;   // the body's own extent round its centre
  const far = DESCENT_SEARCH + 90;   // (the largest box, the Aetherion, is ~50 m from centre to corner)
  // (box buildings far beyond the search cannot matter; ring walls and long spans are always looked at)
  const near = (state.buildings || []).filter((b) => {
    if (!b || b.status === 'ruin' || b.type === 'ruin' || !Number.isFinite(b.x) || !Number.isFinite(b.z)) return false;
    const def = BUILDING_BY_ID[b.type];
    return (def && (def.shape === 'ring' || def.shape === 'linear')) || (Math.abs(b.x - x) < far && Math.abs(b.z - z) < far);
  });
  const hazards = (state.hazards || []).filter((h) => h && !SAFE_HAZARDS.has(h.kind) && Number.isFinite(h.x) && Number.isFinite(h.z));
  const dry = (px, pz) => heightAt(w, px, pz) > sea + 0.6;
  function open(px, pz) {
    if (Math.abs(px) > EDGE || Math.abs(pz) > EDGE) return false;
    const h0 = heightAt(w, px, pz);
    if (!(h0 > sea + 0.6)) return false;
    for (const [dx, dz] of [[reach, 0], [-reach, 0], [0, reach], [0, -reach]]) {
      if (!dry(px + dx, pz + dz)) return false;
      if (Math.abs(heightAt(w, px + dx * 1.5, pz + dz * 1.5) - h0) > 1.2 + reach * 0.6) return false;   // not a cliff or a steep bank
    }
    for (const b of near) {
      const need = (b.type === 'campfire' ? HEARTH_CLEAR : DESCENT_CLEAR) + reach;
      if (footprintDistance(b, px, pz) < need) return false;
    }
    for (const h of hazards) {
      const r = fin(h.r, 0) + reach + 2;
      if ((h.x - px) ** 2 + (h.z - pz) ** 2 < r * r) return false;
    }
    return true;
  }
  if (open(x, z)) return out;
  for (let r = 4; r <= DESCENT_SEARCH; r += 4) {
    const n = Math.max(10, Math.round(r * 1.1));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (open(px, pz)) { out.x = px; out.z = pz; out.moved = true; return out; }
    }
  }
  return out;
}

export function createFormControl(game, ctl, camera) {
  const stepInput = { moveX: 0, moveZ: 0, sprint: false, up: false, down: false, action: false, yaw: 0 };  // reused
  const followTarget = { x: 0, y: 0, z: 0, heading: 0, size: 1, mid: 0.5, flying: false };                    // reused
  let active = false;      // were we in a form last frame?
  let lastX = 0, lastZ = 0;
  let camHeading = 0;      // the heading the follow camera sits behind
  let latched = false, latchYaw = 0, latchStick = 0, lastOrbit = NaN;   // the movement basis held while the stick is
  let riseIn = 0;          // frames until the ascent fly-out is issued (the rig settles first)
  const wrapPi = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };

  const form = () => (game.state && game.state.god ? game.state.god.form : null);
  function sizeOf(f) {
    if (f.kind === 'creature') { const d = CREATURE_BY_ID[f.type]; return d ? d.height : 3; }
    const d = FORM_BY_ID[f.type];
    return d ? Math.max(d.size || 1, (d.wingspan || 0) * 0.5, (d.length || 0) * 0.4) : 1;
  }
  /** Height of the body's middle over its feet (the follow camera keeps the line to it clear, not only to the head):
   * the drawn animal body's own height when the renderer has it, else a guess from the rig's build. */
  const MID_K = { serpent: 0.25, dolphin: 0.3, bird: 0.4 };
  function midOf(f, size) {
    if (f.kind === 'creature') { const d = CREATURE_BY_ID[f.type]; return d ? d.height * 0.5 : size * 0.5; }
    let h = NaN;
    try { h = game.beings && typeof game.beings.formHeight === 'function' ? game.beings.formHeight() : NaN; } catch { h = NaN; }
    if (Number.isFinite(h) && h > 0.05 && h < size * 4) return h * 0.5;
    const d = FORM_BY_ID[f.type];
    return size * ((d && MID_K[d.rig]) || 0.5);
  }
  function isFlier(f) {
    const d = f.kind === 'creature' ? CREATURE_BY_ID[f.type] : FORM_BY_ID[f.type];
    return !!(d && d.loco === 'fly');
  }
  /** Called by the rig every frame while following. */
  function getTarget() {
    const f = form();
    if (!f) return null;
    followTarget.x = f.x; followTarget.y = f.y; followTarget.z = f.z; followTarget.heading = camHeading;
    followTarget.size = sizeOf(f); followTarget.mid = midOf(f, followTarget.size); followTarget.flying = isFlier(f) && !f.grounded;
    return followTarget;
  }

  const followOpts = (size) => ({ dist: Math.max(7, size * 7), pitch: 0.3, height: size * 0.8, smoothed: true });
  function enter(f) {
    active = true; riseIn = 0;
    lastX = f.x; lastZ = f.z;
    camHeading = Number.isFinite(f.heading) ? f.heading : 0;
    const rig = game.engine && game.engine.cameraRig;
    const size = sizeOf(f);
    latched = false;
    try { if (rig && rig.follow) { rig.follow(getTarget, followOpts(size)); rig.mode = 'follow'; } } catch (e) { console.warn('[controller] cameraRig.follow failed', e); }
    if (f.kind === 'animal') ctl.lastForm = f.type;
  }
  function leave() {
    active = false;
    const rig = game.engine && game.engine.cameraRig;
    try {
      if (rig) {
        if (rig.follow) rig.follow(null);
        rig.mode = 'divine';
        // cut straight to a pose above the treetops over the body (same bearing), so not one frame of the ascent is
        // taken from inside a crown or a wall; the rise to the divine height then starts from there
        if (rig.flyTo) rig.flyTo(ascentPose(rig), 0);
      }
    } catch (e) { console.warn('[controller] could not restore the divine camera', e); }
    riseIn = 2;
  }
  /** Where the ascent starts: over the spot the body left, high enough to clear any tree, looking down. */
  function ascentPose(rig) {
    // a flier high in the air does not drop to the treetops first: start at least as high as the camera already is
    let dist = ASCENT_DIST;
    const w = game.state && game.state.world, p = rig.position;
    if (w && p && Number.isFinite(p.y)) {
      let ground = 0;
      try { ground = Math.max(heightAt(w, lastX, lastZ), Number(w.seaLevel) || 0); } catch { ground = 0; }
      dist = Math.min(240, Math.max(ASCENT_DIST, (p.y - ground) / Math.sin(ASCENT_PITCH)));
    }
    return { x: lastX, z: lastZ, yaw: Number.isFinite(rig.yaw) ? rig.yaw : 0, pitch: ASCENT_PITCH, dist };
  }
  function rise() {
    const rig = game.engine && game.engine.cameraRig;
    try { if (rig && rig.flyTo && rig.mode === 'divine') rig.flyTo({ x: lastX, z: lastZ, dist: 240, pitch: 0.85 }, 1.4); } catch (e) { console.warn('[controller] could not restore the divine camera', e); }
  }

  /** The form the god takes when none is named: the last one used, else the sacred animal. */
  function defaultForm() {
    const god = game.state.god;
    if (ctl.lastForm && FORM_BY_ID[ctl.lastForm] && (god.forms[ctl.lastForm] || (god.aspects && god.aspects.many_forms))) return ctl.lastForm;
    const def = GOD_BY_ID[god.id];
    return (def && def.sacredForm) || 'eagle';
  }

  function descend(formId) {
    if (!game.state || game.mode !== 'play') return false;
    if (form()) return true;
    const id = formId && FORM_BY_ID[formId] ? formId : defaultForm();
    const rig = game.engine && game.engine.cameraRig;
    const want = ctl.hover || (rig && rig.focus) || { x: 0, z: 0 };
    // a walking body comes down on open ground near there, not in the hearth or a house
    let at = want;
    try { at = descentSpot(game.state, Number(want.x), Number(want.z), id); } catch (e) { console.warn('[controller] could not choose a landing', e); }
    let res;
    try { res = game.sim.descend(id, at.x, at.z); } catch (e) { console.error('[controller] descend threw', e); res = { ok: false }; }
    if (!form()) {
      const name = FORM_BY_ID[id] ? FORM_BY_ID[id].name.toLowerCase() : 'animal';
      if (game.ui) game.ui.toast((res && res.reason && res.reason !== 'unavailable' ? res.reason : `You cannot take the shape of the ${name} here.`), 'warn');
      return false;
    }
    return true;
  }
  function ascend() {
    if (!form()) return false;
    try { game.sim.ascend(); } catch (e) { console.error('[controller] ascend threw', e); }
    return !form();
  }

  /** Per-frame. Returns true while the god is in a body. */
  function update(rdt, takeInput) {
    const f = form();
    if (!f) {
      if (active) leave();
      else if (riseIn > 0 && --riseIn === 0) rise();
      return false;
    }
    if (!active) enter(f);
    lastX = f.x; lastZ = f.z;
    const input = game.input;
    const rig = game.engine && game.engine.cameraRig;
    // something else (a cinematic, a fly-to) may have taken the rig: take it back
    if (rig && rig.mode !== 'follow' && rig.follow && takeInput) { try { rig.follow(getTarget, followOpts(sizeOf(f))); rig.mode = 'follow'; } catch { /* ignore */ } }
    let mx = 0, mz = 0;
    if (takeInput) { mx = input.axis('moveX'); mz = input.axis('moveZ'); }
    // the camera's own yaw (no dodge); a rig without followYaw (or not yet following): the live camera's basis
    let camYaw = rig && typeof rig.followYaw === 'function' ? rig.followYaw() : NaN;
    if (!Number.isFinite(camYaw)) camYaw = Math.atan2(-camera.fwd.x, -camera.fwd.z);
    const orbit = rig && typeof rig.followOrbit === 'function' ? rig.followOrbit() : 0;
    const stick = Math.abs(mx) >= 0.1 || Math.abs(mz) >= 0.1;
    if (!stick) latched = false;
    else {
      const ang = Math.atan2(mx, mz);
      if (!latched || Math.abs(wrapPi(ang - latchStick)) > LATCH_TURN || orbit !== lastOrbit) { latched = true; latchYaw = camYaw; latchStick = ang; }
    }
    const by = latched ? latchYaw : camYaw, fwx = -Math.sin(by), fwz = -Math.cos(by);   // forward; right = (−fwz, fwx)
    let wx = -fwz * mx + fwx * mz, wz = fwx * mx + fwz * mz;
    const len = Math.hypot(wx, wz);
    if (len > 1) { wx /= len; wz /= len; }
    stepInput.moveX = wx; stepInput.moveZ = wz;
    stepInput.yaw = wrapPi(camYaw + Math.PI);   // where the camera looks (aims the act while standing)
    stepInput.sprint = takeInput && input.isDown('sprint');
    stepInput.up = takeInput && input.isDown('formUp');
    stepInput.down = takeInput && input.isDown('formDown');
    stepInput.action = takeInput && input.wasPressed('formAction');
    // the whole real length of this frame, in slices: the act is pressed once, in the first slice
    const fdt = formFrameDt(rdt, game.realDt);
    const n = Math.max(1, Math.ceil(fdt / FORM_SLICE - 1e-9)), h = fdt / n;
    const h0 = f.heading, aimed = stepInput.action && !stick;
    try {
      for (let i = 0; i < n; i++) {
        if (i === 1) stepInput.action = false;
        game.sim.stepForm(h, stepInput);
        if (form() !== f) break;   // the body was left (or its creature died) part-way through the frame
      }
    } catch (e) { if (!update.warned) { update.warned = true; console.error('[controller] stepForm threw', e); } }
    // where the camera wants to sit: behind the body when it runs away from the lens or drifts on its own,
    // barely turning for sideways input, not at all while the body comes toward the lens
    const g = form();
    if (g && Number.isFinite(g.heading)) {
      if (aimed && g === f && Math.abs(wrapPi(g.heading - h0)) > 1e-6) {
        // the act turned the standing body to face where the camera looks: the camera stays put (its reference moves
        // with the body and the orbit offset is used up), instead of swinging on by that offset again
        const d = wrapPi(g.heading - camHeading);
        camHeading = wrapPi(g.heading);
        if (rig && typeof rig.rebaseYaw === 'function') { try { rig.rebaseYaw(d); } catch { /* ignore */ } }
      } else {
        const rate = !stick ? CAM_RATE.idle : mz > 0.25 ? CAM_RATE.forward : mz < -0.25 ? CAM_RATE.back : CAM_RATE.side;
        const c0 = camHeading;
        camHeading = followAngle(camHeading, g === f && Number.isFinite(h0) ? h0 : g.heading, g.heading, rate, fdt);
        // running with the view orbited round: the body turns to run where the view looks (the basis came from it), and
        // as the camera heading follows the body the orbit offset is used up by as much, so the view stays where the
        // player put it (else it swung on by the offset again: the orbit fed back into the steering, a spiral)
        // (the orbit taken within ±π, as the body turns the short way; one near half a turn may be met either way round)
        let o = wrapPi(orbit);
        const d = wrapPi(camHeading - c0);
        if (o * d < 0 && Math.abs(o) > ORBIT_EITHER) o -= Math.sign(o) * Math.PI * 2;
        let r = 0;
        if (stick && o * d > 0) r = Math.sign(o) * Math.min(Math.abs(d), Math.abs(o));
        else if (stick && d !== 0) {
          // (a turn away from the orbit: the view goes with the camera heading, as with no orbit, but it never swings
          // round to look against the body's run by more than a right angle: after an orbit of 216°, A or D left the
          // view looking along the run toward the lens, 145° off; the part of the turn that would do that stays put)
          const e0 = Math.abs(wrapPi(c0 + o - g.heading)), e1 = Math.abs(wrapPi(c0 + o + d - g.heading)), lim = Math.max(e0, VIEW_OFF_MAX);
          if (e1 > lim + 1e-9) r = e0 >= VIEW_OFF_MAX || e1 - e0 < 1e-9 ? d : d * (e1 - lim) / (e1 - e0);
        }
        if (r !== 0 && rig && typeof rig.rebaseYaw === 'function') {
          try { rig.rebaseYaw(r); } catch { /* ignore */ }
        }
      }
    }
    lastOrbit = rig && typeof rig.followOrbit === 'function' ? rig.followOrbit() : 0;   // (after any rebase: the player's own orbit changes re-take the basis)
    return true;
  }
  update.warned = false;

  return { update, descend, ascend, getTarget, isActive: () => active, reset() { riseIn = 0; if (active) { active = false; const rig = game.engine && game.engine.cameraRig; try { if (rig && rig.follow) rig.follow(null); } catch { /* ignore */ } } } };
}
