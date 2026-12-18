// DIVINE hazards — fire and stone: fire, lava, firestorm, meteor, volcano, sunbeam, sunray.
// See ../hazards.js for the spec shape. PURE JS.
import { heightAt, cellIndex, volcanoPlan, volcanoSite } from '../../world.js';
import { clamp, fin, smooth, EDGE } from '../env.js';
import { BUILDING_BY_ID } from '../../data/buildings.js';

const TAU = Math.PI * 2;
const live = (b) => b.status !== 'ruin';
/** How wet the world is for a flame: 0 bone dry … 1 drenched. */
export const dampness = (W) => Math.max(fin(W.rain), fin(W.snow) * 0.7, fin(W.snowCover) * 0.5, fin(W.wetness) * 0.5);
/** Is the wet weather the god's own command (forced rain, storm or snow)? Only that quenches a god's fire in full. */
export const willedWet = (W) => !!(W.forced && W.forced.byGod && (W.forced.kind === 'rain' || W.forced.kind === 'storm' || W.forced.kind === 'snow'));
/**
 * The wetness a flame feels. A fire the god kindled burns through nature's rain at a third of its bite (it hisses and
 * spreads less, but it burns); rain the god commands puts any fire out. The end of the world ignores the weather.
 */
export function flameWet(E, h) {
  if (h.data.doom || E.doom) return 0;
  const W = E.state.weather, wet = dampness(W);
  return E.byGod && !willedWet(W) ? wet * 0.3 : wet;
}
const MAX_FIRES = 72;
/** Seconds the forced ash outlasts an eruption (then the weather lets the darkness fade). */
export const ASH_TAIL = 30;
/** world.volcanoes keeps the newest this many ({x, z, r = cone radius, rs = shelf radius}). */
export const MAX_VOLCANOES = 24;

/** Is there anything to burn around (x,z)? Living trees, or grass on soil that is not soaked. */
function fuelAt(E, x, z, r) {
  const w = E.state.world, h = heightAt(w, x, z);
  if (h < w.seaLevel + 0.3) return 0;
  let fuel = 0;
  const ts = E.ops.trees(x, z, r);
  for (let i = 0; i < ts.length && fuel < 6; i++) if (ts[i].state === 0) fuel++;
  const fert = w.fertility[cellIndex(w, x, z)];
  if (fert > 0.18 && h < 260) fuel += fert * 2;
  return fuel;
}

/** A burning stone / ember lands: everything close is hurt and set alight. Shared by firestorm, volcano and the world's end. */
export function fireStone(E, x, z, power, big) {
  const R = big ? 16 : 10;
  E.impact('firestone', x, z, R);
  const ps = E.ops.people(x, z, R);
  for (let i = 0; i < ps.length; i++) { const p = ps[i]; if (p.alive) { p.burning = Math.max(fin(p.burning), 4); E.hurt(p, (45 + 40 * E.rng.next()) * power, 'firestorm'); } }
  const bs = E.ops.buildings(x, z, R + 6, live);
  for (let i = 0; i < bs.length; i++) { E.wreck(bs[i], (90 + fin(bs[i].maxHp) * 0.12) * power, 'firestorm'); E.ignite(bs[i], 0.6); }
  const cs = E.ops.creatures(x, z, R + 4);
  for (let i = 0; i < cs.length; i++) if (cs[i].alive) E.maul(cs[i], 120 * power, 'firestorm');
  E.burnTrees(x, z, R, 0.8);
  if (E.rng.chance(big ? 0.7 : 0.3)) E.spawn('fire', x, z, { r: 10 + (big ? 6 : 0), dur: 22, power: 0.9 * power, source: E.byGod ? 'god' : 'world' });
}

export const ELEMENT_HAZARDS = {
  // ── fire: grows, feeds on trees and roofs, leaps downwind over dry ground, drowns in rain ─────────
  fire: {
    every: 0.5,
    init(h, E) {
      const st = E.state, w = st.world;
      if (heightAt(w, h.x, h.z) < w.seaLevel - 0.1) return false;
      if (!h.data.doom && !E.doom && E.isProtected(h.x, h.z)) return false;     // nothing catches under the Aegis
      let fires = 0;
      for (const o of st.hazards) {
        if (o.kind !== 'fire' || !(o.dur > 0)) continue;
        fires++;
        const dx = o.x - h.x, dz = o.z - h.z;
        if (dx * dx + dz * dz < (o.r * 0.6) * (o.r * 0.6)) {           // feed the blaze already here instead of stacking patches
          o.power = Math.min(2.5, Math.max(o.power, h.power) + 0.1);
          o.dur = Math.max(o.dur, (st.time.t - o.t0) + h.dur * 0.6);
          return o;
        }
      }
      if (fires >= MAX_FIRES) return false;
      const d = h.data;
      d.r0 = h.r; d.gen = fin(d.gen); h.r = d.r0 * 0.5;
      return undefined;
    },
    tick(h, E, dt, age) {
      const st = E.state, W = st.weather, w = st.world, d = h.data, rng = E.rng, ops = E.ops;
      const wet = flameWet(E, h);
      if (wet > 0.12) h.power -= wet * 0.3 * dt;                      // rain puts a fire out in a few seconds
      if (h.power <= 0.08 || heightAt(w, h.x, h.z) < w.seaLevel - 0.1) { E.expire(h); return; }
      const prog = age / h.dur, scorch = E.byGod ? E.aspect('scorched_earth') : 0;
      const hot = h.power * (1 + 0.25 * scorch);
      // (Scorched Earth: the god's fire also reaches 15% wider per rank)
      h.r = fin(d.r0, 14) * (1 + 0.15 * scorch) * (0.5 + 0.65 * smooth(0, 0.3, prog)) * (1 - 0.6 * smooth(0.75, 1, prog));
      // forest: living trees catch, burning ones burn out to snags
      const ts = ops.trees(h.x, h.z, h.r);
      let lit = 0, fuel = 0;
      for (let i = 0; i < ts.length; i++) {
        const t = ts[i];
        if (t.state === 0) { fuel++; if (rng.next() < 0.4 * dt * hot && !E.isProtected(t.x, t.z)) { ops.igniteTree(t); lit++; } }
        else if (t.state === 1) { fuel += 0.5; if (rng.next() < 0.16 * dt) ops.killTree(t); }
      }
      if (lit) { E.xp(E.track(), lit * 0.1, 'forest burned', h.x, h.z, false); E.god.deed('treesBurned', lit); }
      // roofs and mortals
      const bs = ops.buildings(h.x, h.z, h.r + 5, live);
      for (let i = 0; i < bs.length; i++) {
        const b = bs[i], bd = BUILDING_BY_ID[b.type];
        if (bd && bd.fireproof) continue;                                 // the Great Hearth: a fire cannot burn a fire
        if (b.status !== 'burning' && rng.next() < 0.6 * dt * hot) E.ignite(b, 0.4 * hot);
        E.wreck(b, (4 + fin(b.maxHp) * 0.012) * dt * hot, 'fire');
      }
      const ps = ops.people(h.x, h.z, h.r);
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        if (!p.alive || E.isProtected(p.x, p.z)) continue;
        p.burning = Math.max(fin(p.burning), 3);
        if (!E.hurt(p, 9 * dt * hot, 'fire') && p.shape == null) p.urge = { kind: 'flee', until: E.t + 8, x: h.x, z: h.z };
      }
      const fs = ops.fauna(h.x, h.z, h.r);
      for (let i = 0; i < fs.length; i++) if (fs[i].alive && rng.next() < 0.3 * dt) E.cull(fs[i], 'fire');
      // spread: an ember jumps, mostly downwind, onto anything that can burn
      const maxGen = 5 + scorch * 2;
      if (prog < 0.8 && d.gen < maxGen) {
        const dry = (1 - wet) * (1 + fin(W.drought) * 0.8);
        const chance = 0.17 * dry * (0.4 + Math.min(1, fuel / 4)) * (1 + 0.35 * scorch) * dt;
        if (rng.next() < chance) {
          const windy = Math.min(1, fin(W.wind) / 12);
          const ang = fin(W.windDir) + rng.gauss() * (1.5 - windy * 1.1);
          const dist = fin(d.r0, 14) * rng.range(1.1, 1.9);
          const nx = h.x + Math.sin(ang) * dist, nz = h.z + Math.cos(ang) * dist;
          if (Math.abs(nx) < EDGE && Math.abs(nz) < EDGE && !E.isProtected(nx, nz) && fuelAt(E, nx, nz, fin(d.r0, 14)) > 0.6) {
            E.spawn('fire', nx, nz, { r: fin(d.r0, 14) * rng.range(0.85, 1.2), dur: h.dur * rng.range(0.75, 1.05), power: Math.max(0.5, h.power * 0.93), source: h.source, data: { gen: d.gen + 1, powerId: d.powerId } });
          }
        }
      }
    },
    end(h, E) {
      // whatever still burns here burns out; the ash feeds the soil, so the forest can come back
      const ts = E.ops.trees(h.x, h.z, fin(h.data.r0, h.r) * 1.1);
      for (let i = 0; i < ts.length; i++) if (ts[i].state === 1) E.ops.killTree(ts[i]);
      const w = E.state.world;
      E.cells(h.x, h.z, fin(h.data.r0, h.r), (i, wt) => { if (w.height[i] > w.seaLevel) w.fertility[i] = Math.min(1, w.fertility[i] + 0.03 * wt); });
    },
  },

  // ── lava: runs downhill, burns all it touches, cools into new rock ────────────────────────────────
  lava: {
    every: 0.5,
    init(h) { const d = h.data; d.vx = fin(d.vx); d.vz = fin(d.vz); d.r0 = h.r; },
    move(h, E, dt) {
      const w = E.state.world, d = h.data, e = 8;
      const gx = (heightAt(w, h.x + e, h.z) - heightAt(w, h.x - e, h.z)) / (2 * e);
      const gz = (heightAt(w, h.x, h.z + e) - heightAt(w, h.x, h.z - e)) / (2 * e);
      const slope = Math.hypot(gx, gz);
      let tvx = d.vx * 0.9, tvz = d.vz * 0.9;
      if (slope > 0.01) { const sp = Math.min(8, 1.5 + slope * 14); tvx = (-gx / slope) * sp; tvz = (-gz / slope) * sp; }
      const k = Math.min(1, dt * 1.5);
      d.vx += (tvx - d.vx) * k; d.vz += (tvz - d.vz) * k;
      h.x = clamp(h.x + d.vx * dt, -EDGE, EDGE); h.z = clamp(h.z + d.vz * dt, -EDGE, EDGE);
      h.y = Math.max(heightAt(w, h.x, h.z), w.seaLevel);
    },
    tick(h, E, dt, age) {
      const w = E.state.world, d = h.data, ops = E.ops;
      if (heightAt(w, h.x, h.z) < w.seaLevel - 0.5) {                 // reached the sea: steam, and a little more island
        E.sculpt(h.x, h.z, h.r * 1.3, 'raise', 2.2);
        E.impact('steam', h.x, h.z, h.r);
        E.expire(h); return;
      }
      h.r = fin(d.r0, 16) * (1 - 0.45 * smooth(0.7, 1, age / h.dur));
      E.burnTrees(h.x, h.z, h.r * 1.2, 1);
      const bs = ops.buildings(h.x, h.z, h.r + 6, live);
      for (let i = 0; i < bs.length; i++) { E.ignite(bs[i], 0.9); E.wreck(bs[i], (70 + fin(bs[i].maxHp) * 0.1) * dt * h.power, 'lava'); }
      const ps = ops.people(h.x, h.z, h.r);
      for (let i = 0; i < ps.length; i++) if (ps[i].alive) { ps[i].burning = Math.max(fin(ps[i].burning), 5); E.hurt(ps[i], 80 * dt * h.power, 'lava'); }
      const cs = ops.creatures(h.x, h.z, h.r);
      for (let i = 0; i < cs.length; i++) if (cs[i].alive && !(cs[i].y > h.y + 12)) E.maul(cs[i], 90 * dt * h.power, 'lava');
      const fs = ops.fauna(h.x, h.z, h.r);
      for (let i = 0; i < fs.length; i++) E.cull(fs[i], 'lava');
      E.blight(h.x, h.z, h.r, (i) => { w.fertility[i] = 0; });           // basalt: nothing grows here for a long time
      if (E.rng.next() < 0.1 * dt) { const a = E.rng.range(0, TAU); E.spawn('fire', h.x + Math.cos(a) * h.r * 1.4, h.z + Math.sin(a) * h.r * 1.4, { r: 10, dur: 24, power: 0.9, source: h.source }); }
    },
    end(h, E) {
      const w = E.state.world;
      if (heightAt(w, h.x, h.z) > w.seaLevel - 0.5) { E.sculpt(h.x, h.z, fin(h.data.r0, 16), 'raise', 1.4); E.fertilityChanged(h.x, h.z, fin(h.data.r0, 16)); }
    },
  },

  // ── firestorm: burning stones fall like hail ──────────────────────────────────────────────────────
  firestorm: {
    every: 0.3,
    tick(h, E, dt, age) {
      const rng = E.rng, ramp = smooth(0, 0.15, age / h.dur) * (1 - smooth(0.85, 1, age / h.dur));
      // rain and snow quench the stones as they fall: the storm of fire thins, and in a downpour it gutters out
      // (the end of the world burns on regardless)
      const wet = flameWet(E, h);
      if (wet > 0.12) { h.power -= wet * 0.12 * dt; if (h.power <= 0.2) { E.expire(h); return; } }
      // about 4 stones a second over a 150 m circle at full strength, more for wider storms
      let n = (3.5 + h.r / 50) * dt * h.power * (0.3 + 0.7 * ramp) * (1 - 0.6 * wet);
      n = Math.floor(n) + (rng.next() < n % 1 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const [dx, dz] = rng.disc(h.r), x = h.x + dx, z = h.z + dz, big = rng.chance(0.15);
        fireStone(E, x, z, h.power, big);
        if (big && heightAt(E.state.world, x, z) > E.state.world.seaLevel) E.sculpt(x, z, 14, 'crater', 1.6);
      }
    },
  },

  // ── meteor: falls, then strikes ───────────────────────────────────────────────────────────────────
  meteor: {
    every: 0.1,
    init(h, E) {
      const d = h.data, a = E.rng.range(0, TAU);
      d.phase = 'fall'; d.fallTime = fin(d.fallTime, 2.4);
      d.fromX = h.x + Math.cos(a) * 620; d.fromZ = h.z + Math.sin(a) * 620; d.fromY = h.y + 1500;
      h.dur = Math.max(h.dur, d.fallTime + 6);
    },
    tick(h, E, dt, age) {
      const d = h.data;
      if (d.phase !== 'fall' || age < d.fallTime) return;
      d.phase = 'impact';
      const st = E.state, w = st.world, ops = E.ops, rng = E.rng, R = h.r, pw = h.power;
      const onLand = heightAt(w, h.x, h.z) > w.seaLevel + 0.5;
      E.impact('meteor', h.x, h.z, R * 2);
      // shock: death at the centre, falling off to twice the radius
      const ps = ops.people(h.x, h.z, R * 2.2);
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i]; if (!p.alive) continue;
        const dd = Math.hypot(p.x - h.x, p.z - h.z) / R;
        if (dd < 0.9) E.slay(p, 'meteor'); else if (!E.hurt(p, 140 * pw * (1 - (dd - 0.9) / 1.3), 'meteor') && p.shape == null) p.urge = { kind: 'flee', until: st.time.t + 20, x: h.x, z: h.z };
      }
      const bs = ops.buildings(h.x, h.z, R * 2.2, live);
      for (let i = 0; i < bs.length; i++) {
        const b = bs[i], dd = Math.hypot(b.x - h.x, b.z - h.z) / R;
        if (dd < 1) E.raze(b, 'meteor'); else { E.wreck(b, (900 + fin(b.maxHp) * 0.6) * pw * (1 - (dd - 1) / 1.2), 'meteor'); if (rng.chance(0.5)) E.ignite(b, 0.7); }
      }
      const cs = ops.creatures(h.x, h.z, R * 1.6);
      for (let i = 0; i < cs.length; i++) if (cs[i].alive) E.maul(cs[i], 3500 * pw * (1 - Math.hypot(cs[i].x - h.x, cs[i].z - h.z) / (R * 1.7)), 'meteor');
      const fs = ops.fauna(h.x, h.z, R * 1.5);
      for (let i = 0; i < fs.length; i++) E.cull(fs[i], 'meteor');
      E.sculpt(h.x, h.z, R * 0.95, 'crater', R * 0.3 * Math.min(1.6, pw));
      h.y = Math.max(heightAt(w, h.x, h.z), w.seaLevel);
      E.fellTrees(h.x, h.z, R, 1, true);                               // vaporised
      E.fellTrees(h.x, h.z, R * 1.5, 0.6, false);                      // flattened
      E.burnTrees(h.x, h.z, R * 2, 0.5);
      E.settle(h.x, h.z, R * 1.1);
      if (onLand) {
        E.blight(h.x, h.z, R * 0.9, (i) => { w.fertility[i] *= 0.15; });
        E.fertilityChanged(h.x, h.z, R);
        const n = 4 + Math.round(pw * 2);
        for (let k = 0; k < n; k++) { const a = (k / n) * TAU + rng.range(0, 0.6); E.spawn('fire', h.x + Math.cos(a) * R * 1.15, h.z + Math.sin(a) * R * 1.15, { r: 14, dur: 30, power: 1, source: h.source }); }
        // the star itself: a lode of star-metal at the bottom of the bowl, for whoever survives
        ops.addNode('ore', h.x, h.z, Math.round(500 * pw), Math.max(6, R * 0.14));
        E.god.deed('starsFallen');
      } else {
        E.impact('splash', h.x, h.z, R * 1.5);
      }
    },
  },

  // ── volcano: a cone is born, lava runs, ash takes the sun ─────────────────────────────────────────
  // The mountain grows toward a fixed plan (world.volcanoPlan, stored on the hazard so a loaded game grows on): a
  // concave stratovolcano about 1.2·r wide at its foot; a vent in the sea first builds a lava shield just under the
  // water, so a volcanic island with a beach rises out of the sea instead of a needle of rock.
  volcano: {
    every: 0.5,
    init(h, E) {
      const d = h.data, w = E.state.world;
      d.height = 0; d.target = fin(d.target, 150 * Math.min(1.8, h.power)); d.lavaT = 0;
      // (cast right by the rim of the world, the vent moves in a little, well inside the power's ring, and the plan
      // makes the mountain small enough to sink under the sea before the rim)
      const at = volcanoSite(h.x, h.z, h.r);
      h.x = at.x; h.z = at.z; h.y = Math.max(heightAt(w, h.x, h.z), w.seaLevel);
      d.plan = volcanoPlan(w, h.x, h.z, d.target, h.r * 1.2);
      d.sub = heightAt(w, h.x, h.z) < w.seaLevel ? 1 : 0;
      // the world remembers its volcanoes (the minimap paints their fresh rock as basalt, not as dry ochre)
      const vs = w.volcanoes || (w.volcanoes = []);
      vs.push({ x: Math.round(h.x), z: Math.round(h.z), r: Math.round(d.plan.rc), rs: Math.round(fin(d.plan.rs)) });
      if (vs.length > MAX_VOLCANOES) vs.splice(0, vs.length - MAX_VOLCANOES);
      E.impact('quake', h.x, h.z, h.r * 2);
      E.scare(h.x, h.z, h.r * 2.5, 40, 30);
    },
    tick(h, E, dt, age) {
      const st = E.state, w = st.world, d = h.data, rng = E.rng, ops = E.ops;
      const prog = age / h.dur, cone = h.r * 0.6;
      // (a game saved before volcanoes had plans grows on with a plan made where it stands)
      if (!d.plan) d.plan = volcanoPlan(w, h.x, h.z, Math.max(1, fin(d.target, 150) - fin(d.height)), h.r * 1.2);
      const plan = d.plan, reach = fin(plan.reach, h.r);
      // the cone grows over the first 40% of the eruption
      if (d.height < d.target) {
        // nothing survives on the growing mountain
        const ps = ops.people(h.x, h.z, cone * 0.8);
        for (let i = 0; i < ps.length; i++) if (ps[i].alive) E.hurt(ps[i], 60 * dt, 'eruption');
        const bs = ops.buildings(h.x, h.z, cone * 0.85, live);
        for (let i = 0; i < bs.length; i++) { E.ignite(bs[i], 1); E.wreck(bs[i], (150 + fin(bs[i].maxHp) * 0.2) * dt, 'eruption'); }
        const add = Math.min(d.target - d.height, (d.target / (h.dur * 0.4)) * dt);
        d.height += add;
        const rect = E.sculpt(h.x, h.z, reach, 'volcano', Math.min(1, d.height / d.target), plan);
        if (d.height >= d.target) d.cratered = true;   // (the caldera is part of the plan: it deepens as the mountain grows)
        // the forest on the mountain's body goes under the rock (charred stumps never stand on a fresh cone)
        E.fellTrees(h.x, h.z, plan.rc * 0.72, 1, true);
        if (rect) {
          // what the land did this tick is settled only where it rose (the whole reach once more at the end)
          const rr = Math.min(reach, Math.max(Math.hypot(rect.x0 - h.x, rect.z0 - h.z), Math.hypot(rect.x1 - h.x, rect.z0 - h.z),
            Math.hypot(rect.x0 - h.x, rect.z1 - h.z), Math.hypot(rect.x1 - h.x, rect.z1 - h.z)));
          E.settle(h.x, h.z, rr, true);
          E.rehomeSeaLife(h.x, h.z, rr + 20);
          // fresh rock: nothing grows on the new mountain for a long while
          E.blight(h.x, h.z, Math.min(plan.rc, rr), (i, wt) => { if (wt > 0.02) w.fertility[i] = 0; });
        }
        h.y = Math.max(heightAt(w, h.x, h.z), w.seaLevel);
        E.burnTrees(h.x, h.z, plan.rc, 0.5 * dt);
      }
      d.sub = heightAt(w, h.x, h.z) < w.seaLevel ? 1 : 0;   // the vent still under the sea (the renderer boils the water)
      // lava breaks out of the summit and runs (not while the vent is still under the sea)
      d.lavaT = fin(d.lavaT) + dt;
      if (d.lavaT >= 3 && prog > 0.08 && prog < 0.85 && !d.sub) {
        d.lavaT = 0;
        // (over the caldera's rim: a flow that pooled in the crater would fill it in)
        const a = rng.range(0, TAU), out = d.plan ? d.plan.rc * 0.26 : cone * 0.25;
        E.spawn('lava', h.x + Math.cos(a) * out, h.z + Math.sin(a) * out, { r: 16 + rng.range(0, 8), dur: 40, power: h.power, source: h.source, data: { vx: Math.cos(a) * 4, vz: Math.sin(a) * 4 } });
      }
      // bombs thrown far and wide
      const active = smooth(0.03, 0.15, prog) * (1 - smooth(0.8, 1, prog));
      if (rng.next() < 1.6 * dt * active) { const [dx, dz] = rng.disc(h.r * 1.6); fireStone(E, h.x + dx, h.z + dz, h.power, rng.chance(0.4)); }
      // ash (the darkness itself is driven from the hazard list by the sky driver in ../index.js); it outlasts the
      // eruption by half a minute, then the sky clears on its own
      if (!d.ash && prog > 0.05) { d.ash = true; if (!(st.story.flags && st.story.flags.worldEnded)) ops.setWeather('ash', h.dur + ASH_TAIL); }
    },
    end(h, E) {
      const plan = h.data.plan, reach = plan ? fin(plan.reach, h.r) : h.r * 0.7, w = E.state.world;
      if (plan) E.blight(h.x, h.z, plan.rc, (i, wt) => { if (wt > 0.02 && w.height[i] > w.seaLevel) w.fertility[i] = 0; });
      E.fertilityChanged(h.x, h.z, reach);
      E.settle(h.x, h.z, reach, true);
      E.rehomeSeaLife(h.x, h.z, reach + 20);
    },
  },

  // ── sunbeam: Apollo brings the sun low over one place ─────────────────────────────────────────────
  sunbeam: {
    every: 1,
    init(h, E) {
      const d = h.data;
      d.variant = d.variant === 'burn' ? 'burn' : 'heal';
      for (const o of E.state.hazards) {
        if (o.kind !== 'sunbeam' || o.data.variant !== d.variant || !(o.dur > 0)) continue;
        if (Math.hypot(o.x - h.x, o.z - h.z) < o.r * 0.5) { o.t0 = E.t; o.r = Math.max(o.r, h.r); o.power = Math.max(o.power, h.power); return o; }
      }
      return undefined;
    },
    tick(h, E, dt) {
      const st = E.state, w = st.world, ops = E.ops, d = h.data, rng = E.rng;
      const ps = ops.people(h.x, h.z, h.r);
      if (d.variant === 'heal') {
        let mended = 0;
        for (let i = 0; i < ps.length; i++) {
          const p = ps[i]; if (!p.alive || p.civId !== 0) continue;
          const before = fin(p.health, 100);
          ops.healPerson(p, 6 * dt * h.power);
          if (p.sick > 0 && rng.next() < 0.25 * dt) { ops.cure(p); mended += 4; }
          mended += Math.max(0, fin(p.health, 100) - before) * 0.03;
        }
        if (mended > 0) E.xp('grace', mended, 'healed by the sun', h.x, h.z, false);
        const bs = ops.buildings(h.x, h.z, h.r, (b) => b.type === 'farm' && b.status === 'active');
        for (let i = 0; i < bs.length; i++) { const b = bs[i]; b.data.growth = Math.min(1, fin(b.data.growth) + 0.08 * dt); b.blessedUntil = Math.max(fin(b.blessedUntil), st.time.t + 20); }
        st.weather.snowCover = Math.max(0, fin(st.weather.snowCover) - 0.01 * dt);
      } else {
        for (let i = 0; i < ps.length; i++) { const p = ps[i]; if (!p.alive) continue; p.burning = Math.max(fin(p.burning), 2); if (!E.hurt(p, 14 * dt * h.power, 'sunfire') && p.shape == null) p.urge = { kind: 'flee', until: st.time.t + 6, x: h.x, z: h.z }; }
        const bs = ops.buildings(h.x, h.z, h.r, live);
        for (let i = 0; i < bs.length; i++) { if (rng.next() < 0.12 * dt) E.ignite(bs[i], 0.5); if (bs[i].type === 'farm' && bs[i].data) bs[i].data.growth = 0; }
        E.burnTrees(h.x, h.z, h.r, 0.05 * dt);
        if (rng.next() < 0.25 * dt) { const [dx, dz] = rng.disc(h.r * 0.9); E.spawn('fire', h.x + dx, h.z + dz, { r: 12, dur: 26, power: 1, source: h.source }); }
        E.blight(h.x, h.z, h.r, (i, wt) => { w.fertility[i] = Math.max(0, w.fertility[i] - 0.004 * dt * wt); });
      }
    },
  },

  // ── sunray: the channelled Glare of Helios. The power handler moves it and burns; here it only guards against a lost release ──
  sunray: {
    every: 0.25,
    init(h, E) { if (fin(h.data.last, NaN) !== h.data.last) h.data.last = E.t; },
    tick(h, E) { if (E.t - fin(h.data.last, h.t0) > 0.75) E.expire(h); },
  },
};
