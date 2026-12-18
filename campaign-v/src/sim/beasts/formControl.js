// BEASTS — the physical controller of the god's descended body (animal form or possessed creature). REAL time.
//
// One small physics model per locomotion:
//   walk     accelerate, turn toward the stick, follow the terrain, slow on steep ground, jump (up), swim slowly when out of depth
//   slither  as walk without the jump; climbs steeper ground and swims well
//   fly      on the ground: hop about, take off with up. In the air: flap to climb (up), dive (down), bank into turns,
//            glide in a lazy circle when the stick is released, skim over terrain and water, land by diving onto ground
//   swim     keep to the water: surface cruising, dive (down), leap clear of the waves (up); beaches slow and stop it
// Fields written on the form: x, y, z, heading, pitch, roll, vx, vy, vz, speed, grounded, swim, anim, land (a flier
// touching down: it flies the last of the way down, see stepFly).
// No randomness. No allocation.
import { FORM_BY_ID } from '../data/forms.js';
import { CREATURE_BY_ID } from '../data/creatures.js';
import { heightAt } from '../world.js';
import { clamp, approach, turnToward, angDiff, smooth, EDGE, GRAVITY, fin } from './util.js';
import { minSwimDepth, turnRate } from './traits.js';
import { aspect } from './compat.js';

/** Controller parameters for the current body (SHARED scratch object, refilled by paramsFor). */
const P = {
  loco: 'walk', size: 1, speed: 6, sprint: 14, accel: 20, decel: 30, turn: 5, jump: 7, gravity: GRAVITY, wade: 0.5, float: 0.5,
  swimSpeed: 2, maxSlope: 1.5, climb: 8, dive: 20, clear: 0.5, canFloat: false, groundSpeed: 2, minDepth: 1.2, maxDive: 12, leap: 9, ceiling: 700,
};

/** Fill and return the parameter block for a form. `creature` is the possessed creature (or null). */
export function paramsFor(state, f, creature) {
  if (f.kind === 'creature') {
    const def = CREATURE_BY_ID[f.type] || CREATURE_BY_ID.dryad;
    const scale = creature ? fin(creature.scale, 1) : 1;
    const size = def.height * scale;
    P.loco = def.loco; P.size = size; P.gravity = GRAVITY; P.canFloat = false; P.ceiling = 700;
    if (def.loco === 'fly') {
      P.speed = def.speed * 0.7; P.sprint = def.speed * 1.3; P.accel = def.speed * 0.9; P.decel = def.speed * 0.7;
      P.turn = turnRate({ scale }, def) * 1.3; P.climb = 6 + def.speed * 0.3; P.dive = def.speed; P.clear = size * 0.3 + 0.3; P.groundSpeed = Math.min(6, 1.5 + size * 0.6);
      P.wade = size * 0.4; P.float = size * 0.5; P.swimSpeed = 2; P.maxSlope = 2; P.jump = 0;
    } else if (def.loco === 'swim') {
      P.speed = def.speed; P.sprint = def.speed * 1.6; P.accel = def.speed * 0.8; P.decel = def.speed; P.turn = clamp(turnRate({ scale }, def) * 1.6, 0.5, 3);
      P.minDepth = minSwimDepth({ scale }, def); P.float = 0; P.maxDive = 0; P.leap = 0;
    } else {
      P.speed = def.speed * 0.65; P.sprint = def.speed * 1.25; P.accel = P.sprint * (size > 8 ? 0.8 : 1.8); P.decel = P.sprint * (size > 8 ? 1.4 : 3);
      P.turn = clamp(turnRate({ scale }, def) * 1.6, 0.5, 5); P.jump = size > 6 ? 0 : 5.5 + size; P.wade = size * 0.45; P.float = size * 0.6;
      P.swimSpeed = P.speed * 0.45; P.maxSlope = size > 20 ? 4 : size > 6 ? 2.2 : 1.5;
    }
    return P;
  }
  const def = FORM_BY_ID[f.type] || FORM_BY_ID.eagle;
  const k = 1 + 0.2 * aspect(state, 'swift_descent');   // Swift Descent
  const size = def.size;
  P.loco = def.loco === 'slither' ? 'slither' : def.loco; P.size = size; P.speed = def.speed * k; P.sprint = def.sprint * k; P.gravity = GRAVITY; P.canFloat = false; P.ceiling = 700;
  if (def.loco === 'fly') {
    P.accel = P.sprint * 0.9; P.decel = P.sprint * 0.6; P.turn = 2.4; P.climb = 5 + P.speed * 0.25; P.dive = P.sprint * 0.8; P.clear = size * 0.35 + 0.25;
    P.groundSpeed = 1.2 + size; P.canFloat = f.type === 'swan'; P.wade = 0.15; P.float = size * 0.25; P.swimSpeed = 1.6 + size; P.maxSlope = 2; P.jump = 0;
  } else if (def.loco === 'swim') {
    P.accel = P.sprint * 1.2; P.decel = P.sprint * 0.9; P.turn = 3.2; P.minDepth = 1.2; P.float = 0.55 * size; P.maxDive = 14; P.leap = 10.5;
  } else if (def.loco === 'slither') {
    P.accel = P.sprint * 2.5; P.decel = P.sprint * 3.5; P.turn = 5; P.jump = 0; P.wade = 0.15; P.float = 0.1; P.swimSpeed = P.speed * 0.9; P.maxSlope = 2.4;
  } else {
    P.accel = P.sprint * 2.2; P.decel = P.sprint * 3.5; P.turn = 5.6 / Math.sqrt(Math.max(0.5, size)); P.jump = 6 + size * 1.2; P.wade = size * 0.55; P.float = size * 0.5;
    P.swimSpeed = P.speed * 0.4; P.maxSlope = 1.5;
    if (f.type === 'peacock') { P.jump = 7; P.gravity = GRAVITY * 0.45; }   // a fluttering, floating leap
  }
  return P;
}

const idleBob = (f, dt) => { f.vx = 0; f.vz = 0; f.speed = approach(fin(f.speed), 0, 30 * dt); };

/** Advance the body by dt real seconds (dt ≤ ~0.035; the caller sub-steps). input is already sanitised. */
export function stepBody(world, f, inp, dt) {
  if (P.loco === 'fly') stepFly(world, f, inp, dt);
  else if (P.loco === 'swim') stepSwim(world, f, inp, dt);
  else stepWalk(world, f, inp, dt, P.speed, P.sprint, P.jump);
  f.x = clamp(f.x, -EDGE, EDGE); f.z = clamp(f.z, -EDGE, EDGE);
}

// ── walkers (and the serpent, and birds on the ground) ─────────────────────────────────────────────────────────────
function stepWalk(world, f, inp, dt, speed, sprint, jump) {
  const sea = world.seaLevel;
  const mag = Math.min(1, Math.hypot(inp.moveX, inp.moveZ));
  const hHere = heightAt(world, f.x, f.z);
  const swimming = sea - hHere > P.wade;
  const charging = f.charge > 0;
  let top = (inp.sprint ? sprint : speed) * mag;
  let wantH = f.heading;
  if (mag > 0.05) wantH = Math.atan2(inp.moveX, inp.moveZ);
  if (charging) { top = sprint * 1.7; wantH = f.heading; }
  if (swimming) top = Math.min(top, P.swimSpeed * (inp.sprint ? 1.4 : 1));
  // turn: quick at a walk, wider at a gallop, sluggish in the air
  const sp0 = fin(f.speed);
  const off = angDiff(f.heading, wantH);
  const turn = P.turn * (f.grounded || swimming ? 1 : 0.35) / (1 + 0.6 * sp0 / Math.max(1, sprint));
  if (mag > 0.05 && !charging) f.heading = turnToward(f.heading, wantH, turn * dt);
  // speed along the heading: ease off through a sharp turn
  let target = mag > 0.05 || charging ? top * (0.3 + 0.7 * Math.max(0, Math.cos(off))) : 0;
  const sh = Math.sin(f.heading), ch = Math.cos(f.heading);
  if (f.grounded && !swimming) {
    // the slope under the feet
    const rise = (heightAt(world, f.x + sh * 1.5, f.z + ch * 1.5) - hHere) / 1.5;
    if (rise > P.maxSlope) target = 0;                               // a wall of rock
    else if (rise > 0.35) target *= clamp(1 - (rise - 0.35) * 0.55, 0.3, 1);
    else if (rise < -0.5) target *= 1.08;
  }
  const rate = charging ? P.accel * 3 : (sp0 < target ? P.accel : P.decel) * (f.grounded || swimming ? 1 : 0.25);   // a charge is an explosion of speed
  const sp = approach(sp0, target, rate * dt);
  f.speed = sp;
  f.vx = sh * sp; f.vz = ch * sp;
  let nx = f.x + f.vx * dt, nz = f.z + f.vz * dt;
  if (f.grounded && !swimming && (heightAt(world, nx, nz) - hHere) / Math.max(0.05, sp * dt) > P.maxSlope * 1.3) { nx = f.x; nz = f.z; f.speed = 0; }
  f.x = nx; f.z = nz;
  const ground = heightAt(world, f.x, f.z);
  const afloat = sea - ground > P.wade;
  if (afloat && f.y <= sea + 0.05) {
    // out of its depth: float
    f.grounded = false; f.swim = true;
    f.y = approach(f.y, sea - P.float, 4 * dt); f.vy = 0;
  } else if (f.grounded) {
    f.swim = false;
    if (inp.up && jump > 0 && !afloat) { f.vy = jump; f.grounded = false; f.y = ground + 0.02; }
    else if (afloat) { f.grounded = false; }
    else { f.y = ground; f.vy = 0; }
  } else {
    // airborne (jump, or stepping off into the sea)
    f.swim = false;
    f.vy = fin(f.vy) - P.gravity * dt;
    f.y += f.vy * dt;
    const floor = afloat ? sea - P.float : ground;
    if (f.y <= floor) { f.y = floor; f.vy = 0; if (afloat) f.swim = true; else f.grounded = true; }
  }
  f.pitch = approach(fin(f.pitch), 0, 4 * dt); f.roll = approach(fin(f.roll), 0, 4 * dt);   // (a bird that just landed levels out)
  f.anim = f.swim ? 'swim' : sp < 0.25 ? 'idle' : sp > speed * 1.15 || !f.grounded ? 'run' : 'walk';
}

// ── fliers ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// Touching down is flown, not set down, and the descent's speed never steps: a descent toward its floor (the ground or
// the water it lands on; the skimming height when it does not land) is braked at LAND_A m/s² so that it arrives at
// LAND_VMIN m/s (0 at the skimming height). The braking starts where the dive can still be stopped at LAND_A (a dive
// stopped at the skimming height in one step moved the body 66 px on screen in one frame, and cut 20-32 m/s of
// descent to 4-8 m/s in one step); the last P.clear metres are let down no faster than height / LAND_T (~0.2 s for the
// last metre) while the speed bleeds off at LAND_K (1/s). A flare whose floor falls away (a cliff edge) with the stick
// released is given up: the bird glides on instead of sinking down the cliff.
const LAND_A = 60, LAND_BRAKE = LAND_A * 1.5, LAND_UP = 30, LAND_T = 0.1, LAND_VMIN = 2, LAND_K = 5, LAND_GIVE = 1;
function stepFly(world, f, inp, dt) {
  const sea = world.seaLevel;
  if (f.grounded || f.swim) {
    if (f.land) f.land = false;
    const ground = heightAt(world, f.x, f.z);
    if (inp.up) {
      // spring into the air
      f.grounded = false; f.swim = false;
      f.vy = P.climb * 0.9; f.speed = Math.max(fin(f.speed), P.speed * 0.45); f.y = Math.max(f.y, Math.max(ground, sea) + 0.1);
      f.anim = 'fly';
      return;
    }
    stepWalk(world, f, inp, dt, P.groundSpeed, P.groundSpeed * 1.8, 0);
    return;
  }
  const mag = Math.min(1, Math.hypot(inp.moveX, inp.moveZ));
  let sp = fin(f.speed);
  const y0 = f.y;
  // heading: bank-limited turn toward the stick; hands off = a wide soaring circle
  const before = f.heading;
  const maxRate = Math.min(P.turn, (GRAVITY * 1.9) / Math.max(sp, 3));
  if (mag > 0.05) f.heading = turnToward(f.heading, Math.atan2(inp.moveX, inp.moveZ), maxRate * dt);
  else if (!inp.up && !inp.down) f.heading = turnToward(f.heading, f.heading + 1, 0.22 * dt);
  const turned = angDiff(before, f.heading) / dt;
  // climb, dive or hold
  const vyT = inp.up ? P.climb : inp.down ? -P.dive : 0;
  f.vy = approach(fin(f.vy), vyT, (inp.down ? 30 : 22) * dt);
  // airspeed: cruise on the stick, sprint when asked, gain in the dive, lose a little in the climb; never stall
  let target = inp.sprint ? P.sprint : mag > 0.05 ? P.speed : P.speed * 0.8;
  if (inp.down) target = Math.max(target, P.sprint * 1.2);
  if (inp.up) target *= 0.85;
  sp = approach(sp, target, (sp < target ? P.accel : P.decel) * dt);
  f.speed = sp;
  f.vx = Math.sin(f.heading) * sp; f.vz = Math.cos(f.heading) * sp;
  f.x += f.vx * dt; f.z += f.vz * dt;
  const ground = heightAt(world, f.x, f.z), water = ground <= sea, surf = water ? sea : ground, skimY = surf + P.clear;
  const flaring = f.land === true;
  // (a touch-down once begun goes on to the ground unless the bird climbs away: f.land)
  const settle = (inp.down || (!inp.up && (flaring || (f.vy < -2 && mag < 0.05)))) && (!water || P.canFloat);
  if (settle) {
    // (vStop: the descent that, braked at LAND_A, stops at the floor, taken at the END of this step — the same profile at
    // 30 and at 144 Hz)
    const floor = water ? sea - P.float : ground, h = Math.max(0, y0 - floor), adt = LAND_A * dt, vStop = Math.sqrt(adt * adt + 2 * LAND_A * h) - adt;
    let v = -fin(f.vy);   // the speed of descent (m/s)
    if (flaring && !inp.down && h > P.clear + LAND_GIVE && v < vStop * 0.9) f.land = false;   // the floor fell away
    else if (flaring || h - Math.max(0, v) * dt <= P.clear || v >= vStop) {
      f.land = true;
      // the descent eases toward vT: braked at up to LAND_BRAKE, gathered at LAND_UP, never faster than the dive
      const vT = Math.min(Math.max(LAND_VMIN, Math.min(vStop, h / (LAND_T + dt))), Math.max(LAND_VMIN, P.dive));
      v = v > vT ? Math.max(vT, v - LAND_BRAKE * dt) : Math.min(vT, Math.max(0, v) + LAND_UP * dt);
      f.y = Math.max(floor, y0 - v * dt);
      f.vy = (f.y - y0) / dt;
      if (h <= P.clear) {
        // the last of the way: the speed bleeds off
        f.speed = sp * Math.exp(-LAND_K * dt);
        f.vx = Math.sin(f.heading) * f.speed; f.vz = Math.cos(f.heading) * f.speed;
      }
      const k = smooth(10, dt);
      f.roll = fin(f.roll) * (1 - k); f.pitch = fin(f.pitch) * (1 - k);
      if (f.y - floor < 0.005) {
        f.y = floor; f.vy = 0; f.land = false;
        f.grounded = !water; f.swim = water;
        f.anim = water ? 'swim' : 'walk';
      } else f.anim = 'glide';
      return;
    }
  } else if (flaring) f.land = false;
  // not landing: a descent toward the skimming height is braked to arrive there level
  if (f.vy < 0 && !settle) {
    const hs = y0 - skimY;
    if (hs > 0) { const adt = LAND_A * dt, vS = Math.sqrt(adt * adt + 2 * LAND_A * hs) - adt; if (-f.vy > vS) f.vy = -Math.max(vS, -f.vy - LAND_BRAKE * dt); }
  }
  f.y += f.vy * dt;
  // ridges ahead are climbed before they arrive
  const ahead = Math.max(heightAt(world, f.x + f.vx * 0.8, f.z + f.vz * 0.8), sea);
  if (f.y < ahead + P.clear && !inp.down) f.vy = Math.max(f.vy, Math.min(P.climb * 1.5, (ahead + P.clear - f.y) / 0.5));
  if (f.y <= skimY) {
    // skim (a touch-down given up part-way rises back to the skimming height at the climb rate, not in one step)
    f.y = flaring ? Math.max(surf + 0.05, Math.min(skimY, Math.max(f.y, y0 + P.climb * dt))) : skimY;
    if (f.vy < 0) f.vy = 0;
  }
  if (f.y > sea + P.ceiling) { f.y = sea + P.ceiling; if (f.vy > 0) f.vy = 0; }
  const k = smooth(6, dt);
  f.roll = fin(f.roll) + (clamp(Math.atan((turned * sp) / GRAVITY), -1.15, 1.15) - fin(f.roll)) * k;
  f.pitch = fin(f.pitch) + (clamp(Math.atan2(f.vy, Math.max(sp, 2)), -1.2, 1.0) - fin(f.pitch)) * k;
  // wings beat to climb, to gather speed and to hold a hard turn; otherwise they are spread
  f.anim = inp.up || sp < target - 1.5 || (mag > 0.05 && !inp.down && Math.abs(turned) > 0.9) || (inp.sprint && !inp.down) ? 'fly' : 'glide';
}

/** Can the swimmer be at (x,z)? Deep enough — or, when stranded, at least deeper than where it lies now. */
function wet(world, x, z, depthHere) {
  const dd = world.seaLevel - heightAt(world, x, z);
  return dd >= P.minDepth || dd > depthHere + 0.02;
}

// ── swimmers ───────────────────────────────────────────────────────────────────────────────────────────────────────
function stepSwim(world, f, inp, dt) {
  const sea = world.seaLevel;
  const mag = Math.min(1, Math.hypot(inp.moveX, inp.moveZ));
  let sp = fin(f.speed);
  f.grounded = false; f.swim = true;
  if (f.leap) {
    // clear of the water: a ballistic arc, nose following the curve
    f.vy = fin(f.vy) - GRAVITY * dt;
    const nx = f.x + f.vx * dt, nz = f.z + f.vz * dt;
    if (sea - heightAt(world, nx, nz) >= P.minDepth) { f.x = nx; f.z = nz; } else { f.vx = 0; f.vz = 0; f.speed = 0; }
    f.y += f.vy * dt;
    f.pitch = clamp(Math.atan2(f.vy, Math.max(sp, 2)), -1.3, 1.3);
    if (f.y <= sea - P.float && f.vy < 0) { f.leap = false; f.y = sea - P.float; f.vy = -2; }
    f.anim = 'swim';
    return;
  }
  const depth = sea - heightAt(world, f.x, f.z);
  if (mag > 0.05) f.heading = turnToward(f.heading, Math.atan2(inp.moveX, inp.moveZ), P.turn * dt);
  const sh = Math.sin(f.heading), ch = Math.cos(f.heading);
  // the shelving beach ahead slows the swimmer to a nudge
  const depthAhead = sea - heightAt(world, f.x + sh * (2 + sp * 0.4), f.z + ch * (2 + sp * 0.4));
  const shelf = clamp((depthAhead - P.minDepth) / (P.minDepth * 1.5 + 1), 0.12, 1);
  const target = (inp.sprint ? P.sprint : P.speed) * mag * shelf;
  sp = approach(sp, target, (sp < target ? P.accel : P.decel) * dt);
  let nx = f.x + sh * sp * dt, nz = f.z + ch * sp * dt;
  if (!wet(world, nx, nz, depth)) {
    // slide along the shore rather than stick to it
    if (wet(world, nx, f.z, depth)) nz = f.z; else if (wet(world, f.x, nz, depth)) nx = f.x; else { nx = f.x; nz = f.z; }
    sp *= Math.max(0, 1 - 4 * dt);
  }
  f.vx = (nx - f.x) / dt; f.vz = (nz - f.z) / dt;
  f.x = nx; f.z = nz; f.speed = sp;
  const bed = heightAt(world, f.x, f.z);
  const top = sea - P.float;
  const deepest = Math.max(sea - P.maxDive, bed + P.size * 0.5);
  if (inp.up && P.leap > 0 && f.y > top - 0.7 && sp > P.speed * 0.5 && sea - bed > P.minDepth + 0.5) {
    // burst through the surface
    f.leap = true; f.vy = P.leap * (0.75 + 0.25 * Math.min(1, sp / P.sprint)); f.y = top + 0.01;
    f.anim = 'swim';
    return;
  }
  const wantY = inp.down && P.maxDive > 0 ? Math.min(top, deepest) : top;
  const prevY = f.y;
  f.y = approach(f.y, wantY, (inp.down ? 7 : 5) * dt);
  if (f.y < bed + P.size * 0.3) f.y = Math.min(top, bed + P.size * 0.3);   // never burrow into the sea bed
  if (bed > top) f.y = bed;                                               // beached: lying on the sand
  f.vy = (f.y - prevY) / dt;
  const k = smooth(6, dt);
  f.pitch = fin(f.pitch) + (clamp(Math.atan2(f.vy, Math.max(sp, 3)), -1, 1) - fin(f.pitch)) * k;
  f.roll = approach(fin(f.roll), 0, 3 * dt);
  f.anim = sp > 0.4 || Math.abs(f.vy) > 0.5 ? 'swim' : 'idle';
  if (mag < 0.05 && sp < 0.05) idleBob(f, dt);
}
