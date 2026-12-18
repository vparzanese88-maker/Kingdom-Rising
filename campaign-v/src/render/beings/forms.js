// THE GOD'S ANIMAL FORM — state.god.form (kind 'animal') drawn as one high-detail skinned rig: bird, quadruped, serpent
// or dolphin. Creature forms (kind 'creature') belong to the creatures module and draw nothing here.
import * as THREE from 'three';
import { FORM_BY_ID } from '../../sim/data/forms.js';
import { GOD_BY_ID } from '../../sim/data/gods.js';
import { heightAt } from '../../sim/world.js';
import { createQuadForm } from './formQuad.js';
import { createBirdForm } from './formBird.js';
import { createSerpentForm, createDolphinForm } from './formSwim.js';
import { angDiff, clamp, smooth01 as smooth } from './mx.js';

const MAKERS = { quadruped: createQuadForm, bird: createBirdForm, serpent: createSerpentForm, dolphin: createDolphinForm };
const fin = (v, d) => (Number.isFinite(v) ? v : d);

export function createForms(game, group) {
  const engine = game.engine;
  let rig = null, key = '', warned = '';
  // transformation: the new body grows out of the god's light over APPEAR s (a dissolve over the bind pose, feet or head
  // first, with a bright edge of aura light and a whole-body flash: rig.js); a body given up comes apart into light from
  // the top down and rises a little over LEAVE s. Each frame advances them by at most STEP s, so even a machine drawing a
  // few frames a second shows the body forming in ≥ 9 steps instead of popping in whole.
  const APPEAR = 0.9, LEAVE = 0.75, STEP = 0.1, RISE = 1.5;
  const DROP_MIN = 0.25, DROP_K = 14, DROP_STILL = 0.15;   // a step of the body's height larger than this (m) in one frame is eased out at this rate (1/s), on frames shorter than DROP_STILL s
  let appear = 1, leaving = null, leaveT = 0, leaveY = 0, boost = 0;
  let heading = 0, lastX = 0, lastZ = 0, lastActT = NaN, actDur = 1, turn = 0, clock = 0, lastH = 0;
  let lastY = NaN, lastDy = 0, yOff = 0;   // (lastDy: the height's rate, m/s) a sudden drop of the body (a flier touching down) eased out (DROP_*)
  /** What the rigs read each frame (all smoothed / sanitised). */
  const ctx = { t: 0, x: 0, y: 0, z: 0, heading: 0, speed: 0, vy: 0, pitch: 0, roll: 0, turn: 0, lean: 0, grounded: true, swim: false, leap: false, flying: false,
    anim: 'idle', acting: false, actId: '', actP: 0, ground: 0, sea: 0, fresh: true, world: null };

  // a change of quality rebuilds the body in place at the new tier's detail (same place, heading and pose state)
  let rebuild = false, made = null;
  const onQuality = () => { rebuild = true; };
  if (game.events && game.events.on) game.events.on('engine:quality', onQuality);
  function rebuildInPlace() {
    rebuild = false;
    if (!rig || !made) return;
    let next = null;
    try { next = made.make(engine, made.def, made.aura); } catch (e) { next = null; }
    if (!next) return;
    const o = rig.object, n = next.object;
    n.position.copy(o.position); n.rotation.copy(o.rotation); n.scale.copy(o.scale);
    group.add(n);
    if (next.kit) {
      if (appear >= 1) next.kit.setRevealing(false);
      else if (rig.kit) for (const k of ['uReveal', 'uFlash', 'uAuraBoost']) next.kit.fx[k].value = rig.kit.fx[k].value;
    }
    rig.dispose();
    rig = next;
  }

  function drop() { if (rig) { rig.dispose(); rig = null; } key = ''; }
  function endLeave() { if (leaving) { leaving.dispose(); leaving = null; } }
  /** let the present body dissolve upward instead of vanishing */
  function release() {
    if (!rig) { key = ''; return; }
    endLeave();
    leaving = rig; leaveT = 0; rig = null; key = '';
    leaveY = leaving.object.position.y;
    if (leaving.kit) leaving.kit.setRevealing(true);
    leaveFx(0);
  }
  /** the light of the leaving body at u (0..1): it comes apart from the top, flaring, and rises at most RISE m */
  function leaveFx(u) {
    const o = leaving.object, fx = leaving.kit && leaving.kit.fx;
    o.scale.setScalar(1);
    o.position.y = leaveY + RISE * u * u;
    if (!fx) return;
    fx.uReveal.value = 1.02 - 1.06 * Math.pow(u, 1.3);
    fx.uFlash.value = 1.2 * smooth(u / 0.6);
    fx.uAuraBoost.value = 1.44 * smooth(u / 0.3);
  }
  function updateLeaving(dt) {
    if (!leaving) return;
    leaveT += Math.min(dt, STEP);
    const u = Math.min(1, leaveT / LEAVE);
    leaveFx(u);
    if (u >= 1) endLeave();
  }
  /** the light of the forming body at u = appear (0..1): built from the light up, a flash that fades over the first 45 % */
  function appearFx(u) {
    const kit = rig.kit, fx = kit && kit.fx;
    // scale only 0.85 → 1 with a slight overshoot (easeOutBack, ≤ 2 %): the body never shows as a miniature
    const b = u - 1, back = u >= 1 ? 1 : 1 + 2.70158 * b * b * b + 1.70158 * b * b;
    rig.object.scale.setScalar(0.85 + 0.15 * back);
    if (!fx) return;
    if (u >= 1) { kit.setRevealing(false); fx.uFlash.value = 0; fx.uAuraBoost.value = 0; return; }
    fx.uReveal.value = -0.02 + 1.1 * (1 - (1 - u) * (1 - u));
    const f = 1 - smooth(u / 0.45);
    fx.uFlash.value = 1.4 * f;
    fx.uAuraBoost.value = 1.44 * f;
  }

  function update(rdt) {
    const st = game.state, f = st && st.god ? st.god.form : null;
    const def = f && f.kind === 'animal' ? FORM_BY_ID[f.type] : null;
    updateLeaving(clamp(rdt, 0.0005, 0.1));
    if (!def || !Number.isFinite(f.x) || !Number.isFinite(f.z)) { if (rig) release(); return; }
    const k = def.id + '|' + st.god.id;
    if (k !== key) {
      release();
      const make = MAKERS[def.rig], god = GOD_BY_ID[st.god.id];
      const aura = god && god.palette && god.palette.aura ? god.palette.aura : '#ffe9a8';
      made = make ? { make, def, aura } : null; rebuild = false;
      try { rig = make ? make(engine, def, aura) : null; } catch (e) { rig = null; if (warned !== k) { warned = k; console.error('[beings] form ' + def.id + ' failed to build', e); } }
      key = k;
      if (!rig) return;
      group.add(rig.object);
      heading = fin(f.heading, 0); lastH = heading; lastX = f.x; lastZ = f.z; turn = 0; ctx.fresh = true;
      appear = 0; boost = 0;
      appearFx(0);
    }
    if (!rig) return;
    if (rebuild) rebuildInPlace();
    const dt = clamp(rdt, 0.0005, 0.1);
    clock += dt;
    const world = st.world, sea = world.seaLevel, ground = heightAt(world, f.x, f.z);
    const jump = Math.hypot(f.x - lastX, f.z - lastZ) > 40;
    // angDiff(a, b) is b − a. The drawn heading follows the body's (the arguments were swapped, so any turn of the
    // body pushed the drawn heading the other way, growing each frame: the body spun and twitched off its course).
    // While the body turns smoothly it is the exact first-order follower of a steadily turning target, so it trails
    // by ω/20 at any frame rate (a plain per-frame ease trails by an amount that changes with each frame's length).
    const target = fin(f.heading, heading), dF = angDiff(lastH, target);
    if (jump || ctx.fresh) heading = target;
    else if (Math.abs(dF) < 0.5) {
      const e = Math.exp(-dt * 20), c = (1 - e) / (dt * 20), y = lastH + angDiff(lastH, heading);
      heading = lastH + dF - dF * c + (y - lastH) * e;
    } else heading += angDiff(heading, target) * (1 - Math.exp(-dt * 20));   // a snap (the act aimed by the view)
    heading = lastH + angDiff(lastH, heading);                               // kept near the body's, unwound
    lastH = target;
    // the lean into a turn follows the body's own turn rate ω (0.165·ω is what the heading-error form was meant to
    // give at 60 fps; the leftover error divided by dt grew with the frame rate)
    const omega = Math.abs(dF) < 0.5 ? dF / dt : 0;   // (a snap is no turn)
    turn += (clamp(omega * 0.165, -1, 1) - turn) * (1 - Math.exp(-dt * 6));
    if (jump || ctx.fresh) turn = 0;
    lastX = f.x; lastZ = f.z;
    const speed = Number.isFinite(f.speed) ? Math.abs(f.speed) : Math.hypot(fin(f.vx, 0), fin(f.vz, 0));
    const actLeft = fin(f.actLeft, 0);
    if (f.actT !== lastActT) { lastActT = f.actT; actDur = actLeft > 0 ? actLeft : 1; }
    if (actLeft > actDur) actDur = actLeft;
    const yT = fin(f.y, Math.max(ground, sea));
    // (a flier touching down is set from its skimming height onto the ground in one step, ~0.9 m: drawn there at once
    // the body jumped on screen; the step is eased out over ~0.2 s, never a lag behind a steady climb or dive)
    // (only on smooth frames: at a few fps each frame is a still of its own, and an eased step lagged a climbing eagle
    // 207 px off the screen centre at 1 fps; a step is a move off the height's own steady rate by more than DROP_MIN)
    const rdtY = Math.max(Number.isFinite(rdt) ? rdt : 0, Number.isFinite(game.realDt) ? game.realDt : 0);   // (the real frame)
    if (jump || ctx.fresh || !Number.isFinite(lastY) || !(rdtY > 0) || rdtY >= DROP_STILL) { yOff = 0; lastDy = 0; } else {
      const dyT = yT - lastY;
      if (Math.abs(dyT) > DROP_MIN && Math.abs(dyT - lastDy * rdtY) > DROP_MIN) yOff -= dyT; else lastDy = dyT / rdtY;
      yOff *= Math.exp(-rdtY * DROP_K);
      if (Math.abs(yOff) < 1e-3) yOff = 0;
    }
    lastY = yT;
    ctx.t = clock; ctx.x = f.x; ctx.z = f.z; ctx.y = Math.max(yT + yOff, Math.min(yT, ground)); ctx.heading = heading;
    ctx.speed = speed; ctx.vy = fin(f.vy, 0); ctx.pitch = fin(f.pitch, 0); ctx.roll = fin(f.roll, 0); ctx.turn = turn;
    ctx.lean = clamp(turn * speed * 0.035, -0.3, 0.3);
    ctx.swim = !!f.swim || (def.loco !== 'fly' && def.loco !== 'swim' && ctx.y < sea - 0.02 && ground < sea - 0.3);
    ctx.grounded = !!f.grounded && !ctx.swim; ctx.leap = !!f.leap;
    ctx.flying = def.loco === 'fly' && !f.grounded && !f.swim;
    ctx.anim = typeof f.anim === 'string' ? f.anim : 'idle';
    ctx.acting = actLeft > 0; ctx.actId = f.actId || (def.action && def.action.id) || ''; ctx.actP = ctx.acting ? clamp(1 - actLeft / actDur, 0, 1) : 0;
    ctx.ground = ground; ctx.sea = sea; ctx.world = world;
    rig.object.position.set(ctx.x, ctx.y, ctx.z);
    rig.object.rotation.y = heading;
    if (appear < 1) {
      appear = Math.min(1, appear + Math.min(dt, STEP) / APPEAR);
      appearFx(appear);
    } else {
      if (rig.object.scale.x !== 1) rig.object.scale.setScalar(1);
      // the rim brightens while the form acts (bite, roar, dive …)
      const fx = rig.kit && rig.kit.fx;
      if (fx) { boost += ((ctx.acting ? 0.34 : 0) - boost) * (1 - Math.exp(-dt * 6)); fx.uAuraBoost.value = boost < 1e-3 ? 0 : boost; }
    }
    rig.update(ctx, dt);
    ctx.fresh = false;
  }

  return {
    update,
    object() { return rig ? rig.object : null; },
    height() { return rig ? rig.height : 1; },
    /** what the rig reads each frame (read-only; tests) */
    rigCtx() { return ctx; },
    /** 0..1 while a new body is forming (1 = whole) */
    appearing() { return rig ? appear : 1; },
    reset() { drop(); endLeave(); appear = 1; },
    dispose() { drop(); endLeave(); if (game.events && game.events.off) game.events.off('engine:quality', onQuality); },
  };
}
