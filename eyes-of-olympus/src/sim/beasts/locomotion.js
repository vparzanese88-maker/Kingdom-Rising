// BEASTS — how creature bodies move: walkers follow the ground and steer round deep water and cliffs, fliers bank and
// hold altitude over the terrain (and can land), swimmers keep to water deep enough to carry them.
// Each mover turns its heading at a limited rate and eases its speed, so motion is always smooth.
// Creature fields written: x, y, z, heading, speed; data.air (fliers: airborne), data.bank (roll, rad; positive when
// turning toward increasing heading), data.pitch (nose up, rad), data.swim (walker out of its depth).
// PURE JS, no allocation.
import { STAGGER_SPEED } from './elder.js';
import { heightAt } from '../world.js';
import { clamp, approach, turnToward, angDiff, smooth, EDGE, GRAVITY } from './util.js';
import { cruiseAlt, wadeDepth, minSwimDepth, turnRate, sideOf, BANE } from './traits.js';

// Aegis domes standing this step (refreshed once per sim step by the AI): creatures that mean harm cannot enter them.
const AEGIS = [];
export function refreshAegis(state) {
  AEGIS.length = 0;
  const H = state.hazards;
  for (let i = 0; i < H.length; i++) if (H[i].kind === 'aegis') AEGIS.push(H[i]);
}
export function inAegis(x, z) {
  for (let i = 0; i < AEGIS.length; i++) { const h = AEGIS[i], dx = h.x - x, dz = h.z - z; if (dx * dx + dz * dz < h.r * h.r) return true; }
  return false;
}

// Whisker angles tried, in order, when the straight line is blocked (the remembered side is tried first).
const WHISK = [0.5, 1.0, 1.6, 2.3];

function walkable(world, x, z, hNow, probe, wade, maxClimb, barred) {
  if (x < -EDGE || x > EDGE || z < -EDGE || z > EDGE) return false;
  const h = heightAt(world, x, z);
  if (world.seaLevel - h > wade) return false;
  const rise = (h - hNow) / probe;
  if (rise > maxClimb || rise < -maxClimb * 1.4) return false;
  if (barred && inAegis(x, z)) return false;
  return true;
}

/**
 * Walk toward (gx,gz) at up to `want` m/s. Returns true once within arriveR.
 */
export function moveWalk(sim, c, def, dt, gx, gz, want, arriveR) {
  const st = sim.state, world = st.world, d = c.data;
  if (d.staggerUntil > st.time.t && !d.leave) want *= STAGGER_SPEED;   // the Titan of the finale, reeling from a heavy blow (elder.js)
  const size = def.height * c.scale;
  const dx = gx - c.x, dz = gz - c.z, dist = Math.hypot(dx, dz);
  const accel = Math.max(3, def.speed * 1.6);
  const hNow = heightAt(world, c.x, c.z);
  const wade = wadeDepth(c, def);
  const swimming = world.seaLevel - hNow > wade;
  d.swim = swimming;
  if (dist <= arriveR) {
    c.speed = approach(c.speed, 0, accel * 2 * dt);
    if (c.speed > 0.01) advance(c, world, dt, size, wade);
    return true;
  }
  let wantH = Math.atan2(dx, dz);
  let top = Math.min(want, dist * 1.4 + 0.4);
  if (swimming) top = Math.min(top, def.speed * 0.4);
  else {
    // Feel ahead for water too deep or ground too steep, and veer round it.
    const probe = clamp(size * 1.2, 3, 14) + c.speed * 0.6;
    const maxClimb = size > 20 ? 3.5 : size > 6 ? 1.9 : 1.25;
    const barred = sideOf(c) === BANE && AEGIS.length > 0 && !inAegis(c.x, c.z);
    if (!walkable(world, c.x + Math.sin(wantH) * probe, c.z + Math.cos(wantH) * probe, hNow, probe, wade, maxClimb, barred)) {
      const side = d.av === -1 ? -1 : 1;
      let found = false;
      for (let k = 0; k < WHISK.length && !found; k++) {
        for (let s = 0; s < 2 && !found; s++) {
          const sg = s === 0 ? side : -side, a = wantH + WHISK[k] * sg;
          if (walkable(world, c.x + Math.sin(a) * probe, c.z + Math.cos(a) * probe, hNow, probe, wade, maxClimb, barred)) { wantH = a; d.av = sg; found = true; }
        }
      }
      if (!found) top = 0;
      else top *= 0.8;
    }
  }
  const tr = turnRate(c, def);
  const off = Math.abs(angDiff(c.heading, wantH));
  c.heading = turnToward(c.heading, wantH, tr * dt);
  // slow into sharp turns, never stall completely
  const align = off > 1.4 ? 0.2 : 1 - off * 0.5;
  c.speed = approach(c.speed, top * align, (c.speed < top * align ? accel : accel * 2) * dt);
  advance(c, world, dt, size, wade);
  return false;
}
function advance(c, world, dt, size, wade) {
  c.x = clamp(c.x + Math.sin(c.heading) * c.speed * dt, -EDGE, EDGE);
  c.z = clamp(c.z + Math.cos(c.heading) * c.speed * dt, -EDGE, EDGE);
  settleWalker(c, world, size, wade);
}
/** Put a walker's feet on the ground (or float it when out of its depth). */
function settleWalker(c, world, size, wade) {
  const h = heightAt(world, c.x, c.z);
  c.y = world.seaLevel - h > wade ? world.seaLevel - size * 0.6 : h;
}
/** Bring a walker to rest. */
export function haltWalk(sim, c, def, dt) {
  c.speed = approach(c.speed, 0, Math.max(6, def.speed * 3) * dt);
  settleWalker(c, sim.state.world, def.height * c.scale, wadeDepth(c, def));
}

/**
 * Fly toward (gx,gz). `alt` is the height to hold above the surface; alt < 0 asks the flier to land at the goal.
 * `orbit` makes it circle the goal instead of threading it. Returns true while within arriveR (or landed).
 */
export function moveFly(sim, c, def, dt, gx, gz, want, alt, arriveR, orbit) {
  const st = sim.state, world = st.world, d = c.data;
  const ground = heightAt(world, c.x, c.z), surf = ground > world.seaLevel ? ground : world.seaLevel;
  let landing = alt < 0;
  if (landing && ground <= world.seaLevel + 0.2) { landing = false; alt = cruiseAlt(c, def); orbit = true; }  // nowhere to perch on the sea
  const dx = gx - c.x, dz = gz - c.z, dist = Math.hypot(dx, dz);
  if (!d.air) {
    // perched
    if (landing && dist <= Math.max(arriveR, 12)) { c.speed = approach(c.speed, 0, 12 * dt); c.y = ground; d.bank = 0; d.pitch = 0; return true; }
    d.air = true; c.speed = Math.max(c.speed, def.speed * 0.35); c.y = Math.max(c.y, surf + 0.4);
  }
  const tr = turnRate(c, def);
  const minSpeed = def.speed * 0.42;
  let top = clamp(want, minSpeed, def.speed * 1.15);
  let wantH = Math.atan2(dx, dz);
  const orbitR = Math.max(arriveR, (c.speed / tr) * 1.25);
  if (landing) {
    // glide in: bleed speed and height together over the last stretch
    top = clamp(dist * 0.5 + 1.5, 1.5, top);
    alt = clamp((dist - 2) * 0.35, 0, cruiseAlt(c, def));
  } else if (orbit && dist < orbitR * 1.6) {
    // circle the goal: steer along the tangent, nudged in or out to hold the radius
    const turnSign = d.orb === -1 ? -1 : 1;
    wantH += turnSign * (Math.PI / 2 + clamp((dist - orbitR) / orbitR, -0.6, 0.6));
    top = Math.max(minSpeed, Math.min(top, def.speed * 0.6));
  }
  const before = c.heading;
  c.heading = turnToward(c.heading, wantH, tr * dt);
  const turned = angDiff(before, c.heading) / Math.max(dt, 1e-4);
  c.speed = approach(c.speed, top, def.speed * (c.speed < top ? 0.8 : 1.2) * dt);
  let nx = clamp(c.x + Math.sin(c.heading) * c.speed * dt, -EDGE, EDGE);
  let nz = clamp(c.z + Math.cos(c.heading) * c.speed * dt, -EDGE, EDGE);
  if (AEGIS.length && sideOf(c) === BANE && inAegis(nx, nz) && !inAegis(c.x, c.z)) {
    // an Aegis turns a hostile flier aside
    c.heading = turnToward(c.heading, c.heading + Math.PI * 0.5, tr * 2 * dt);
    nx = c.x; nz = c.z;
  }
  c.x = nx; c.z = nz;
  // altitude: look a second ahead so ridges are climbed before they arrive
  const aheadX = c.x + Math.sin(c.heading) * c.speed * 1.2, aheadZ = c.z + Math.cos(c.heading) * c.speed * 1.2;
  const gHere = heightAt(world, c.x, c.z), gAhead = heightAt(world, aheadX, aheadZ);
  const sHere = gHere > world.seaLevel ? gHere : world.seaLevel;
  const floor = Math.max(sHere, gAhead, world.seaLevel);
  const targetY = floor + alt;
  const prevY = c.y;
  c.y = approach(c.y, targetY, (c.y < targetY ? def.speed * 0.55 + 4 : def.speed * 0.7 + 3) * dt);
  if (c.y < sHere + (landing ? 0 : 0.5)) c.y = sHere + (landing ? 0 : 0.5);
  const k = smooth(5, dt);
  d.bank += (clamp(Math.atan((turned * c.speed) / GRAVITY), -1.1, 1.1) - d.bank) * k;
  d.pitch += (clamp(Math.atan2((c.y - prevY) / Math.max(dt, 1e-4), Math.max(c.speed, 2)), -0.9, 0.9) - d.pitch) * k;
  if (landing && dist < Math.max(arriveR, 3) && c.y - sHere < 0.6) {
    d.air = false; c.y = gHere; c.speed = Math.min(c.speed, 1.5); d.bank = 0; d.pitch = 0;
    return true;
  }
  // a flier cannot stop on a point: once it is wheeling over the goal it has arrived
  return dist <= (orbit ? orbitR * 1.6 : arriveR);
}

/** Swim toward (gx,gz), keeping to water deep enough for this body. Returns true once within arriveR. */
export function moveSwim(sim, c, def, dt, gx, gz, want, arriveR) {
  const world = sim.state.world, d = c.data;
  const dx = gx - c.x, dz = gz - c.z, dist = Math.hypot(dx, dz);
  const accel = Math.max(2, def.speed * 0.9);
  c.y = world.seaLevel;
  if (dist <= arriveR) { c.speed = approach(c.speed, 0, accel * 2 * dt); glide(c, world, dt, minSwimDepth(c, def)); return true; }
  const need = minSwimDepth(c, def);
  let wantH = Math.atan2(dx, dz), top = Math.min(want, dist * 0.8 + 0.5);
  const probe = clamp(def.height * c.scale * 0.6, 8, 30) + c.speed;
  const deepHere = world.seaLevel - heightAt(world, c.x, c.z);
  if (!swimmable(world, c.x + Math.sin(wantH) * probe, c.z + Math.cos(wantH) * probe, need, deepHere)) {
    const side = d.av === -1 ? -1 : 1;
    let found = false;
    for (let k = 0; k < WHISK.length && !found; k++) {
      for (let s = 0; s < 2 && !found; s++) {
        const sg = s === 0 ? side : -side, a = wantH + WHISK[k] * sg;
        if (swimmable(world, c.x + Math.sin(a) * probe, c.z + Math.cos(a) * probe, need, deepHere)) { wantH = a; d.av = sg; found = true; }
      }
    }
    if (!found) top = 0;
  }
  c.heading = turnToward(c.heading, wantH, turnRate(c, def) * dt);
  c.speed = approach(c.speed, top, (c.speed < top ? accel : accel * 2) * dt);
  glide(c, world, dt, need);
  return false;
}
// Water counts as swimmable when deep enough — or, for a stranded swimmer, when it is at least deeper than here.
function swimmable(world, x, z, need, deepHere) {
  if (x < -EDGE || x > EDGE || z < -EDGE || z > EDGE) return false;
  const depth = world.seaLevel - heightAt(world, x, z);
  return depth >= need || (deepHere < need && depth > deepHere + 0.2);
}
function glide(c, world, dt, need) {
  const nx = clamp(c.x + Math.sin(c.heading) * c.speed * dt, -EDGE, EDGE);
  const nz = clamp(c.z + Math.cos(c.heading) * c.speed * dt, -EDGE, EDGE);
  const here = world.seaLevel - heightAt(world, c.x, c.z), there = world.seaLevel - heightAt(world, nx, nz);
  if (there >= need * 0.8 || there > here) { c.x = nx; c.z = nz; } else c.speed *= 0.5;
  c.y = world.seaLevel;
}
