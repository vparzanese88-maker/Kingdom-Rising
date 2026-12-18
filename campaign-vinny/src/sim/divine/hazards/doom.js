// DIVINE hazards — the end: worldend. Sky, sea and earth turn on the mortals all at once, escalating over about a
// minute and a half; when phase reaches 1 nothing mortal is left alive anywhere, and the hazard stays as the dead world.
// (The other world-ender, the deluge, lives in ./sea.js.)  See ../hazards.js for the spec shape. PURE JS.
import { heightAt } from '../../world.js';
import { clamp, fin, smooth, EDGE } from '../env.js';
import { fireStone } from './elements.js';
import { divineBolt } from './sky.js';
import { drownPass, seaBase } from './sea.js';

const live = (b) => b.status !== 'ruin';

/** A place worth destroying: a random living mortal or standing building; failing that, somewhere near the city. */
function pickTarget(E) {
  const st = E.state, rng = E.rng, P = st.people, B = st.buildings;
  for (let k = 0; k < 6; k++) {
    if (rng.chance(0.5) && P.length) { const p = P[Math.floor(rng.next() * P.length)]; if (p.alive) return p; }
    else if (B.length) { const b = B[Math.floor(rng.next() * B.length)]; if (b.status !== 'ruin') return b; }
  }
  const [dx, dz] = rng.disc(Math.max(200, fin(st.civ.radius, 150) * 1.5));
  return { x: clamp(st.civ.center.x + dx, -EDGE, EDGE), z: clamp(st.civ.center.z + dz, -EDGE, EDGE) };
}

/** The last act: no mortal thing is left alive, anywhere. Returns true when it is finished. */
function extinguishLife(E, cause) {
  const st = E.state;
  let taken = 0, left = 0;
  const P = st.people;
  for (let i = 0; i < P.length; i++) { if (!P[i].alive) continue; if (taken < 80 && E.slay(P[i], cause)) taken++; else left++; }
  const B = st.buildings;
  for (let i = 0, n = 0; i < B.length && n < 40; i++) if (live(B[i])) { if (E.raze(B[i], cause)) n++; else left++; }
  for (let i = 0; i < B.length; i++) if (live(B[i])) { left++; break; }
  if (left) return false;
  for (const f of st.fauna) if (f.alive) E.cull(f, cause);
  for (const c of st.creatures) if (c.alive && !c.possessed) E.maul(c, fin(c.maxHp, 100) * 100 + 1, cause);
  for (const r of st.rivals) if (r.alive) { E.ops.adjustRival(r.id, { pop: 0, relation: 'destroyed' }); r.alive = false; r.relation = 'destroyed'; r.pop = 0; }
  st.boats.length = 0;
  return true;
}

export const DOOM_HAZARDS = {
  worldend: {
    every: 0.25,
    init(h, E) {
      const st = E.state, d = h.data;
      for (const o of st.hazards) if (o.kind === 'worldend' && o.dur > 0) return o;
      d.doom = true; d.phase = 0;
      d.span = fin(d.span, 90);                                        // seconds from the first tremor to the silence
      d.base = seaBase(E); d.level = st.world.seaLevel;
      d.acc = { bolt: 0, quake: 0, stone: 0, star: 0, wind: 0, drown: 0 };
      d.stage = 0;
      h.x = st.civ.center.x; h.z = st.civ.center.z; h.y = E.ground(h.x, h.z);
      // no shelter holds against this
      for (const o of st.hazards) if (o.kind === 'aegis' || o.kind === 'blessing' || o.kind === 'spring') E.expire(o);
      E.ops.setWeather('storm', Infinity);
      const P = st.people, t = st.time.t;
      for (let i = 0; i < P.length; i++) { const p = P[i]; if (p.alive && p.shape == null) { p.urge = { kind: i % 3 ? 'flee' : 'cower', until: t + d.span + 60, x: h.x, z: h.z }; p.fear = 100; } }
      return undefined;
    },
    tick(h, E, dt, age) {
      const st = E.state, w = st.world, d = h.data, rng = E.rng, a = d.acc || (d.acc = { bolt: 0, quake: 0, stone: 0, star: 0, wind: 0, drown: 0 });
      const ph = d.phase = clamp(age / d.span, 0, 1);
      const src = { source: 'god', data: { powerId: d.powerId, doom: true } };
      if (d.finished) {
        // the dead world: only the storm is left
        a.bolt += dt;
        if (a.bolt > 3) { a.bolt = 0; const [dx, dz] = rng.disc(900); E.ops.strikeLightning(clamp(h.x + dx, -EDGE, EDGE), clamp(h.z + dz, -EDGE, EDGE), { byGod: true, big: rng.chance(0.3) }); }
        return;
      }
      // ── sky: bolts, from a few to a storm of them
      a.bolt += dt * (0.8 + 7 * ph);
      while (a.bolt >= 1) { a.bolt -= 1; const tg = pickTarget(E); divineBolt(E, tg.x + rng.range(-8, 8), tg.z + rng.range(-8, 8), { r: 13, m: 1 + 0.5 * ph, big: rng.chance(0.2 + 0.3 * ph), crater: rng.chance(0.25) }); }
      // ── earth: quakes roll through the settled land
      a.quake += dt;
      if (a.quake > 9 - 5 * ph) { a.quake = 0; const tg = pickTarget(E); E.spawn('quake', tg.x, tg.z, { r: 220, dur: 6, power: 1 + ph, ...src }); }
      // ── wind: funnels walk the fields
      if (ph > 0.15) { a.wind += dt; if (a.wind > 14) { a.wind = 0; const tg = pickTarget(E); E.spawn('tornado', tg.x + rng.range(-80, 80), tg.z + rng.range(-80, 80), { r: 36, dur: 40, power: 1.5, ...src }); } }
      // ── fire: burning stones on everything that still stands
      if (ph > 0.22) { a.stone += dt * (1 + 5 * ph); while (a.stone >= 1) { a.stone -= 1; const tg = pickTarget(E); fireStone(E, tg.x + rng.range(-20, 20), tg.z + rng.range(-20, 20), 1.4, rng.chance(0.3)); } }
      // ── stars fall
      if (ph > 0.35) { a.star += dt; if (a.star > 6.5 - 3 * ph) { a.star = 0; const tg = pickTarget(E); E.spawn('meteor', tg.x + rng.range(-60, 60), tg.z + rng.range(-60, 60), { r: 80, power: 1.3, ...src }); } }
      // ── sea: the tide comes in over the wreck
      if (ph > 0.45) {
        d.level = Math.max(fin(d.level), d.base + 38 * smooth(0.45, 1, ph));
        a.drown += dt; if (a.drown >= 1) { drownPass(E, d, a.drown); a.drown = 0; }
      }
      // ── set pieces
      if (d.stage < 1 && ph > 0.3) { d.stage = 1; E.spawn('firestorm', h.x, h.z, { r: Math.max(260, fin(st.civ.radius, 150) * 1.4), dur: 40, power: 1.5, ...src }); }
      if (d.stage < 2 && ph > 0.55) {
        d.stage = 2;
        const [dx, dz] = rng.disc(160);
        if (heightAt(w, h.x + dx, h.z + dz) > w.seaLevel - 20) E.spawn('volcano', h.x + dx, h.z + dz, { r: 200, dur: 60, power: 1.4, ...src });
      }
      if (d.stage < 3 && ph > 0.78) { d.stage = 3; E.spawn('chasm', h.x, h.z, { r: Math.max(180, fin(st.civ.radius, 150)), dur: 26, power: 1.5, ...src }); }
      // ── silence
      if (ph >= 1 && extinguishLife(E, 'the end of the world')) {
        d.finished = true;
        E.log('It is finished. Nothing mortal remains. The world is yours alone.', 'divine');
        E.impact('worldend', h.x, h.z, 1500);
      }
    },
    end(h, E) {
      // only reachable through removeHazard: the sea goes back, the dead stay dead
      const st = E.state;
      for (const o of st.hazards) if (o !== h && o.data && o.data.level !== undefined && o.dur > 0) return;
      const base = fin(h.data.base);
      if (st.world.seaLevel !== base) { st.world.seaLevel = base; E.emit('world:seaLevel', { level: base }); }
    },
  },
};
