// BEASTS — the god in the mortal world: descending as an animal, wearing a creature, and going home again.
//
//   descend(formId, x, z)   only forms the god knows (state.god.forms, or the Many Forms aspect)
//   possess(creatureId)     wear a living creature: its own mind sleeps and its body follows the god
//   ascend()                leave the body; a possessed creature wakes where it stands
//   stepForm(rdt, input)    REAL-time controller (see formControl.js). input = {moveX, moveZ, sprint, up, down, action, yaw};
//                           moveX/moveZ are world-space −1..1. The body faces where it moves. `yaw` (optional, radians,
//                           the heading the player is looking along: x = sin, z = cos) aims the special act: a body
//                           standing or treading water with no stick input turns to face it as the act begins, so a bite,
//                           a rush or a breath lands where the player looks. Omitted or non-finite: the act goes straight ahead.
//   formAction()            the form's special act now (also triggered by input.action; see formActions.js)
//
// Mortals react to the animal by its nature: while citizens are near, a low-rate 'deed' is emitted in SIM time —
//   {type:'sign', good:true} for forms that inspire awe, {type:'terror', good:false} for forms that frighten,
//   with {x, z, r, amount: witnesses, powerId:null, answers, form, passive:true}.
// Events: 'form:changed' {form} on descend / possess (null on ascend or when the worn creature dies).
// PURE JS. No randomness in the controller.
import { FORM_BY_ID } from '../data/forms.js';
import { CREATURE_BY_ID } from '../data/creatures.js';
import { heightAt } from '../world.js';
import { clamp, fin, clampEdge, depthAt, findSpot, wrapAngle } from './util.js';
import { sideOf, BANE } from './traits.js';
import { creatureById } from './registry.js';
import { forgetTarget } from './ai.js';
import { paramsFor, stepBody } from './formControl.js';
import { performFormAction, ram } from './formActions.js';
import * as ops from './compat.js';
import { refusesWord } from './elder.js';
import { withArticle } from '../story/grammar.js';

const SIGN_PERIOD = 8;   // sim-seconds between "the animal was seen" deeds
const INP = { moveX: 0, moveZ: 0, sprint: false, up: false, down: false, action: false };
const NO_INPUT = { moveX: 0, moveZ: 0, sprint: false, up: false, down: false, action: false };

const landOK = (w, x, z) => heightAt(w, x, z) > w.seaLevel + 0.4;
let needDepth = 2.5;
const seaOK = (w, x, z) => depthAt(w, x, z) >= needDepth;

// a landing place: not inside a building's footprint (the great hearth included) nor in a harmful hazard
const SAFE_HAZARDS = new Set(['aegis', 'spring', 'sunray', 'bless', 'charis', 'golden', 'harvest', 'grove']);
function clearAt(st, x, z, size) {
  let blocked = false;
  ops.forBuildings(st, x, z, size * 0.6 + 1.2, () => { blocked = true; });
  if (blocked) return false;
  const H = st.hazards || [];
  for (let i = 0; i < H.length; i++) {
    const h = H[i]; if (!h || SAFE_HAZARDS.has(h.kind)) continue;
    const r = fin(h.r, 0) + size * 0.5 + 1;
    if ((h.x - x) ** 2 + (h.z - z) ** 2 < r * r) return false;
  }
  return true;
}
/** The nearest clear dry spot to (x,z) within 60 m, on rings of 3 m (deterministic); null if (x,z) itself is clear. */
function clearLanding(st, x, z, size) {
  const w = st.world;
  if (clearAt(st, x, z, size)) return null;
  for (let r = 3; r <= 60; r += 3) {
    const n = Math.max(8, Math.round(r * 1.2));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, px = clampEdge(x + Math.sin(a) * r), pz = clampEdge(z + Math.cos(a) * r);
      if (landOK(w, px, pz) && clearAt(st, px, pz, size)) return { x: px, z: pz };
    }
  }
  return null;
}

function newForm(st, kind, type, creatureId, x, y, z, heading) {
  return { kind, type, creatureId, x, y, z, heading, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, speed: 0, anim: 'idle', grounded: true, swim: false, leap: false, land: false,
    actT: -1e9, actLeft: 0, actAnim: 'act', actId: '', charge: 0, held: false, t0: st.time.t, sigT: st.time.t - SIGN_PERIOD + 2 };
}

/** Put a possessed creature back in charge of itself. */
function release(sim, f) {
  if (!f || f.kind !== 'creature') return;
  const c = creatureById(sim.state, f.creatureId);
  if (!c) return;
  c.possessed = false;
  if (!c.alive) return;
  const d = c.data || (c.data = {});
  // it wakes where the god left it, and takes that place for its own
  c.homeX = c.x; c.homeZ = c.z; c.order = null;
  if (d.post) d.post = { x: c.x, z: c.z };
  d.think = 0; d.mode = 'idle'; d.rest = 0; d.bank = 0; d.pitch = 0; d.ward = 0;
  d.air = CREATURE_BY_ID[c.type] && CREATURE_BY_ID[c.type].loco === 'fly' ? !f.grounded : false;
  forgetTarget(c);
}

/** Descend into the world as an animal at (x,z). Returns {ok, form?, reason?}. */
export function descend(sim, formId, x, z) {
  const st = sim.state;
  if (!st) return { ok: false, reason: 'There is no world to descend to.' };
  const def = FORM_BY_ID[formId];
  if (!def) return { ok: false, reason: 'Unknown form.' };
  const god = st.god;
  if (!(god.forms && god.forms[formId]) && !(ops.aspect(st, 'many_forms') > 0)) return { ok: false, reason: `The ${def.name} form unlocks at level ${def.level}.` };
  if (god.form) release(sim, god.form);
  const w = st.world;
  let px = clampEdge(fin(x, st.civ.center.x)), pz = clampEdge(fin(z, st.civ.center.z));
  let py, grounded = true, swim = false;
  // face the city, so the first thing the god sees on arriving is the people
  let heading = Math.atan2(st.civ.center.x - px, st.civ.center.z - pz);
  if (Math.hypot(st.civ.center.x - px, st.civ.center.z - pz) < 5) heading = 0;
  if (def.loco === 'swim') {
    needDepth = 2.5;
    const s = findSpot(w, px, pz, seaOK, 3200, 24);
    if (s) { px = s.x; pz = s.z; }
    py = w.seaLevel - 0.55 * def.size; grounded = false; swim = true;
  } else if (def.loco === 'fly') {
    py = Math.max(heightAt(w, px, pz), w.seaLevel) + 28; grounded = false;
  } else {
    if (depthAt(w, px, pz) > 0.3) { const s = findSpot(w, px, pz, landOK, 480, 16); if (s) { px = s.x; pz = s.z; } }
    const fx = px, fz = pz, clear = clearLanding(st, px, pz, fin(def.size, 1));
    if (clear) { px = clear.x; pz = clear.z; heading = Math.atan2(fx - px, fz - pz); }    // a few steps off, looking at where it meant to be
    const g = heightAt(w, px, pz);
    if (g > w.seaLevel - def.size * 0.55) py = g; else { py = w.seaLevel - def.size * 0.5; grounded = false; swim = true; }
  }
  const f = newForm(st, 'animal', formId, null, px, py, pz, wrapAngle(heading));
  f.grounded = grounded; f.swim = swim;
  if (def.loco === 'fly') { f.speed = def.speed * 0.8; f.vx = Math.sin(f.heading) * f.speed; f.vz = Math.cos(f.heading) * f.speed; f.anim = 'glide'; }
  else if (swim) f.anim = 'swim';
  god.form = f;
  ops.countDeed(st, 'descents');
  ops.log(sim, `You descend into the world as ${withArticle(def.name.toLowerCase())}.`, 'divine', px, pz);
  sim.events.emit('form:changed', { form: f });
  return { ok: true, form: f };
}

/** Enter a creature and wear it. Returns {ok, form?, reason?}. */
export function possess(sim, creatureId) {
  const st = sim.state;
  if (!st) return { ok: false, reason: 'There is no world.' };
  const c = typeof creatureId === 'object' && creatureId ? creatureId : creatureById(st, creatureId);
  const def = c ? CREATURE_BY_ID[c.type] : null;
  if (!c || !c.alive || !def) return { ok: false, reason: 'There is no living creature there to enter.' };
  const god = st.god;
  if (god.form && god.form.kind === 'creature' && god.form.creatureId === c.id) return { ok: true, form: god.form };
  const refused = refusesWord(c, 'possess');   // the Titan of the finale, while its strength holds
  if (refused) return { ok: false, reason: refused };
  if (god.form) release(sim, god.form);
  const d = c.data || (c.data = {});
  c.possessed = true; c.order = null; d.frozen = false; d.cmd = null; d.aggro = null; d.fleeT = 0;
  forgetTarget(c);
  const f = newForm(st, 'creature', c.type, c.id, c.x, c.y, c.z, wrapAngle(fin(c.heading)));
  const surf = Math.max(heightAt(st.world, c.x, c.z), st.world.seaLevel);
  if (def.loco === 'fly') { f.grounded = !d.air && c.y - surf < 1; if (!f.grounded) { f.speed = Math.max(fin(c.speed), def.speed * 0.5); f.anim = 'fly'; } }
  else if (def.loco === 'swim') { f.grounded = false; f.swim = true; f.speed = fin(c.speed); f.anim = 'swim'; }
  else { f.speed = fin(c.speed); f.grounded = true; f.y = heightAt(st.world, c.x, c.z); }
  god.form = f;
  ops.countDeed(st, 'possessions');
  ops.log(sim, `You enter the ${def.name.toLowerCase()} and wear it like a garment.`, 'divine', c.x, c.z);
  sim.events.emit('form:changed', { form: f });
  return { ok: true, form: f };
}

/** Leave the body and return to the heavens. */
export function ascend(sim) {
  const st = sim.state;
  if (!st || !st.god.form) return { ok: false, reason: 'You are not in the world.' };
  const f = st.god.form;
  release(sim, f);
  st.god.form = null;
  sim.events.emit('form:changed', { form: null });
  return { ok: true };
}

function wornCreature(st, f) { return f.kind === 'creature' ? creatureById(st, f.creatureId) : null; }

const ANIM_TO_CREATURE = { idle: 'idle', walk: 'walk', run: 'run', fly: 'fly', glide: 'fly', swim: 'swim', attack: 'attack', act: 'cast' };
function syncCreature(st, f, c) {
  const def = CREATURE_BY_ID[c.type], d = c.data || (c.data = {});
  c.x = f.x; c.z = f.z; c.heading = f.heading; c.speed = fin(f.speed);
  // the form's y is the body's y for walkers and fliers; a swimming creature rides at the surface
  c.y = def && def.loco === 'swim' ? st.world.seaLevel : f.y;
  d.bank = fin(f.roll); d.pitch = fin(f.pitch); d.air = def && def.loco === 'fly' ? !(f.grounded || f.swim) : false;
  // the act shows for as long as it lasts in REAL seconds (f.actLeft), as the body acts: at 4×–16× a sim-time hold
  // flashed by in a fraction of that
  if (f.actLeft > 0) c.anim = f.actAnim === 'attack' ? 'attack' : 'cast';
  else if (!(st.time.t < d.animT)) c.anim = ANIM_TO_CREATURE[f.anim] || 'idle';
}

/** The form's special act, now. Returns {ok, action?, n?, reason?}. */
export function formAction(sim) {
  const st = sim.state, f = st && st.god.form;
  if (!f) return { ok: false, reason: 'You are not in the world.' };
  const c = wornCreature(st, f);
  if (f.kind === 'creature' && (!c || !c.alive)) return { ok: false, reason: 'The body is gone.' };
  const res = performFormAction(sim, f);
  const now = st.god.form;   // the act may have ended the possession (the worn creature can die of what it does)
  if (now === f && c && c.alive) c.anim = f.actAnim === 'attack' ? 'attack' : 'cast';   // (held while f.actLeft runs: syncCreature)
  return res;
}

/**
 * Drive the descended body for rdt REAL seconds. Safe to call with no form, with a missing or partial input,
 * while the game is paused, and at any frame rate.
 */
export function stepForm(sim, rdt, input) {
  const st = sim.state, f = st && st.god.form;
  if (!f) return;
  rdt = clamp(fin(rdt, 0), 0, 0.1);
  if (rdt <= 0) return;
  const c = wornCreature(st, f);
  if (f.kind === 'creature' && (!c || !c.alive)) { st.god.form = null; if (c) c.possessed = false; sim.events.emit('form:changed', { form: null }); return; }
  const src = input || NO_INPUT;
  INP.moveX = clamp(fin(src.moveX, 0), -1, 1); INP.moveZ = clamp(fin(src.moveZ, 0), -1, 1);
  INP.sprint = !!src.sprint; INP.up = !!src.up; INP.down = !!src.down; INP.action = !!src.action;
  // remember a good pose in case anything goes non-finite
  const sx = f.x, sy = f.y, sz = f.z, sh = f.heading;
  paramsFor(st, f, c);
  const n = Math.max(1, Math.ceil(rdt / 0.034)), h = rdt / n;
  for (let i = 0; i < n; i++) stepBody(st.world, f, INP, h);
  if (!Number.isFinite(f.x) || !Number.isFinite(f.y) || !Number.isFinite(f.z) || !Number.isFinite(f.heading)) {
    f.x = sx; f.y = sy; f.z = sz; f.heading = fin(sh); f.vx = 0; f.vy = 0; f.vz = 0; f.speed = 0; f.pitch = 0; f.roll = 0;
  }
  // the bull's rush ends in a second impact
  if (f.charge > 0) { f.charge -= rdt; if (f.charge <= 0) { f.charge = 0; ram(sim, f, false); } }
  if (c) syncCreature(st, f, c);
  // the special act: once per press, or again as soon as the last one has played out while the key is held
  if (INP.action && (!f.held || !(f.actLeft > 0))) {
    // aimed by the player's view when the body is not being steered (and is not on the wing or mid-rush)
    const still = Math.hypot(INP.moveX, INP.moveZ) < 0.05 && (f.grounded || f.swim) && !(f.charge > 0);
    if (still && typeof src.yaw === 'number' && Number.isFinite(src.yaw)) { f.heading = wrapAngle(src.yaw); if (c) syncCreature(st, f, c); }
    formAction(sim);
  }
  f.held = INP.action;
  if (st.god.form !== f) return;
  if (f.actLeft > 0) { f.actLeft -= rdt; if (f.actLeft > 0) f.anim = f.actAnim; else f.actLeft = 0; }
}

/** Sim-time upkeep for the form: keep possession consistent, and let nearby mortals notice the animal. */
export function stepFormSim(sim) {
  const st = sim.state, f = st.god.form;
  if (!f) return;
  const c = wornCreature(st, f);
  if (f.kind === 'creature') {
    if (!c || !c.alive) { st.god.form = null; if (c) c.possessed = false; sim.events.emit('form:changed', { form: null }); return; }
    c.possessed = true;
  }
  const t = st.time.t;
  if (t - f.sigT < SIGN_PERIOD) return;
  f.sigT = t;
  let awe = true, neutral = false, size = 1;
  if (c) {
    const def = CREATURE_BY_ID[c.type];
    size = def ? def.height * c.scale : 2;
    awe = !(sideOf(c) === BANE || (def && def.temper === 'ravage'));
  } else {
    const def = FORM_BY_ID[f.type];
    if (!def) return;
    size = def.size; awe = def.reaction === 'awe'; neutral = def.reaction !== 'awe' && def.reaction !== 'fear';
  }
  if (neutral) return;   // a raven or a snake is only an omen when it chooses to be
  const r = 45 + size * 6;
  const n = ops.countCitizens(st, f.x, f.z, r);
  if (!n) return;
  sim.events.emit('deed', { type: awe ? 'sign' : 'terror', x: f.x, z: f.z, r, amount: n, powerId: null, good: awe, answers: awe ? ['sign'] : [], form: f.type, passive: true });
}

/** After a load: make sure the saved form still refers to something real. */
export function repairForm(sim) {
  const st = sim.state, f = st.god.form;
  if (!f) return;
  const bad = !Number.isFinite(f.x) || !Number.isFinite(f.z) || (f.kind === 'creature' ? !CREATURE_BY_ID[f.type] : !FORM_BY_ID[f.type]);
  const c = wornCreature(st, f);
  if (bad || (f.kind === 'creature' && (!c || !c.alive))) { st.god.form = null; if (c) c.possessed = false; return; }
  if (c) c.possessed = true;
  if (!Number.isFinite(f.y)) f.y = Math.max(heightAt(st.world, f.x, f.z), st.world.seaLevel);
  f.heading = wrapAngle(fin(f.heading)); f.actLeft = fin(f.actLeft); f.charge = fin(f.charge); f.sigT = fin(f.sigT, st.time.t);
}

