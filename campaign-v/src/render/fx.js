// VISUAL EFFECTS for every divine power, hazard and omen, plus world-space UI decals. Owner: fx.
//
//   const fx = createFx(game)  →  { update(rdt, simDt), dispose(), debug }
//
// What is drawn, and from what:
//   state.hazards            every kind in ARCHITECTURE §9.3 (reconciled by id each frame; unknown kinds → a glowing ring)
//   'lightning' events        branching bolts from the god's hand (when a bolt power was just cast) or the cloud base
//   burning things            buildings with status 'burning', trees in state 1, people with burning > 0
//   live flames               structures.fires(): the great hearth, braziers, signal fires (fx/hearths.js)
//   state.prayers             columns of light with a glyph per kind
//   'power:cast' & friends    instant feedback, summon pillars, level-up nova, age sweep, impacts, deaths …
//   game.controller           targeting cursor (hover + selectedPower + brushScale) and selection ring
//
// Events consumed: state:replaced, lightning, impact, power:cast, prayer:answered, prayer:expired, god:levelup, god:unlock, age:advanced, person:died, creature:spawned,
//   creature:died, building:added, building:changed, building:removed, world:heightChanged, world:treesChanged,
//   ui:order {x, z, kind:'move'|'attack'}, form:changed (descend / possess / ascend transformation).
// Events emitted: none.
//
// Structure (src/render/fx/): atlas (procedural sprites) · particles (GPU, stateless) · sprites (immediate batch) ·
// lights (pooled point lights) · decals (terrain-draped) · lightning + boltpath · meshes (funnel, wave, dome, rainbow,
// gate, light cone) · context (shared toolkit + timed transients) · hazards_* (one renderer per hazard kind) ·
// burning · hearths (live flames + firelight) · prayers · cursor · casts (event one-shots).
import * as THREE from 'three';
import { createContext, attachLightning } from './fx/context.js';
import { HAZARD_FX, GENERIC_HAZARD_FX } from './fx/hazards.js';
import { createBurning } from './fx/burning.js';
import { createPrayers } from './fx/prayers.js';
import { createCursor } from './fx/cursor.js';
import { createCasts } from './fx/casts.js';
import { createHearths } from './fx/hearths.js';
import { meshMaterials, disposeMeshes } from './fx/meshes.js';
import { C } from './fx/atlas.js';
import { P } from './fx/presets.js';
import { rnd, rr, rs, clamp01, fin } from './fx/common.js';

const MAX_HAZARDS = 340;         // hazards examined per frame (the simulation's own hard cap is 320)
const MAX_SPREADING = 110;       // of those, how many self-multiplying patches (fire, lava) are drawn; the rest wait their turn
const SPREADING = { fire: 1, lava: 1 };
const MAX_QUEUE = 192;           // events buffered per frame
const BOLT_POWERS = { lightning: 1, sig_zeus: 1 };
const BOLT_RGB = [[0.72, 0.84, 1], [0.8, 0.7, 1], [1, 0.3, 0.15], [1, 0.85, 0.5]];

export function createFx(game) {
  const F = createContext(game);
  const _hand = { x: 0, y: 0, z: 0 };

  // ── what happens where a bolt lands ──
  attachLightning(F, (b) => {
    const x = b.x, y = b.y, z = b.z, far = F.far(x, z), lod = F.lod(x, z), c = BOLT_RGB[b.style] || BOLT_RGB[0];
    const wet = F.wet(x, z);
    // only a god's own bolt brands the land: storms strike all day long and the meadows would fill with rings
    const ws = game.state && game.state.weather, soaked = !!ws && ws.wetness > 0.5;
    const marks = !b.cosmetic && !b.natural && !soaked;
    if (b.big) {
      if (!b.cosmetic) { F.flash(1, 0xe6eeff); F.shake(1, 1.3, x, z, 3200); }
      F.flashLight(x, y + 60, z, c[0], c[1], c[2], 1.8e6, 1500, 1.0);
      F.ps.burst(P.SPARK, Math.round(150 * lod) + 30, x, y + 1, z, 0, 1, 0, 1.3, 25, 95, far * 2.2, 6, c[0] * 1.1, c[1] * 1.2, c[2] * 1.6);
      F.ps.burst(P.FIREBALL, Math.round(16 * lod) + 6, x, y + 5, z, 0, 1, 0, 1.2, 6, 30, far * 2.4, 6, 0.8, 0.9, 1.5);
      F.ring(x, z, 6, 190, 1.0, c[0] * 2.4, c[1] * 2.6, c[2] * 3.4, b.natural ? 0.5 : 1, 0.03);
      if (marks) F.ring(x, z, 3, 110, 1.7, c[0], c[1], c[2] * 1.5, 0.7, 0.09);
      if (wet) F.splash(x, y, z, 20, Math.round(90 * lod) + 20, far * 2.6);
      else {
        F.debris(x, y, z, Math.round(36 * lod) + 8, 46, far * 1.5, true);
        F.dustBurst(x, y, z, 26, Math.round(30 * lod) + 8, far * 2.6);
        if (marks) F.scorch(x, z, 36, 30, 1);
        F.mushroom(x, y, z, 30, 4);
        F.smoke(x, y + 2, z, 9, 8, 3, true);
      }
    } else {
      if (!b.cosmetic) { F.flash(0.55, 0xdde8ff); F.shake(0.28, 0.4, x, z, 1100); }
      F.flashLight(x, y + 22, z, c[0], c[1], c[2], 1.5e5, 460, 0.4);
      F.sparks(x, y + 0.5, z, Math.round(34 * lod) + 8, 30, far * 1.2, c[0] * 1.1, c[1] * 1.2, c[2] * 1.6);
      if (wet) { F.splash(x, y, z, 4, Math.round(24 * lod) + 6, far); F.ps.burst(P.SPRAY, 6, x, y + 1, z, 0, 1, 0, 0.5, 4, 12, far * 1.3, 2); }
      else {
        if (marks) F.scorch(x, z, 5.5, 30, 1);
        F.dustBurst(x, y, z, 4, Math.round(7 * lod) + 3, far);
        F.smoke(x, y + 1, z, 2.6, 6, 0.9, false);
        if (lod > 0.4) F.debris(x, y, z, 5, 12, far * 0.6, true);
      }
    }
  });

  const burning = createBurning(F);
  const prayers = createPrayers(F);
  const cursor = createCursor(F);
  const casts = createCasts(F, burning);
  const hearths = createHearths(F);

  // ── hazards: reconciled against state.hazards by id, every frame ──
  const hz = new Map();            // id → record
  const hzPool = [];
  let spreading = 0;               // live fire + lava records
  let stamp = 0;
  const warned = new Set();
  function endHazard(rec) {
    try { rec.def.end(F, rec.h, rec.s); } catch (e) { warn(rec.h.kind, e); }
    if (SPREADING[rec.h.kind] && spreading > 0) spreading--;
    hz.delete(rec.id); rec.h = null; rec.s = null; rec.def = null;
    hzPool.push(rec);
  }
  function warn(kind, e) { if (!warned.has(kind)) { warned.add(kind); console.error('[fx] hazard "' + kind + '" renderer failed', e); } }
  function updateHazards() {
    const st = game.state, list = st.hazards || [], now = st.time.t, dt = F.rdt;
    stamp++;
    const n = Math.min(list.length, MAX_HAZARDS);
    for (let i = 0; i < n; i++) {
      const h = list[i];
      if (!h || h.id === undefined || !(h.x === h.x && h.z === h.z)) continue;
      let rec = hz.get(h.id);
      if (!rec) {
        // a wildfire may be hundreds of patches: draw a bounded number so a rare, important hazard is never crowded out
        if (SPREADING[h.kind]) { if (spreading >= MAX_SPREADING) continue; spreading++; }
        const def = HAZARD_FX[h.kind] || GENERIC_HAZARD_FX;
        rec = hzPool.pop() || { id: 0, h: null, s: null, def: null, seen: 0, age: 0, dying: 0, broken: false };
        rec.id = h.id; rec.h = h; rec.def = def; rec.age = 0; rec.dying = 0; rec.broken = false;
        try { rec.s = def.create(F, h); } catch (e) { warn(h.kind, e); rec.s = null; rec.broken = true; }
        hz.set(h.id, rec);
      }
      rec.h = h; rec.seen = stamp;
    }
    for (const rec of hz.values()) {
      const h = rec.h;
      let k = 1;
      if (rec.seen !== stamp) {
        // gone from the state: let it fade for a breath instead of popping
        rec.dying += dt;
        k = 1 - rec.dying / 0.45;
        if (k <= 0 || rec.broken) { endHazard(rec); continue; }
      }
      if (rec.broken) continue;
      rec.age += dt;
      const dur = fin(h.dur, Infinity), t0 = fin(h.t0, now);
      const p = dur < 1e9 && dur > 0 ? clamp01((now - t0) / dur) : 0;
      if (dur < 1e9) k *= clamp01((t0 + dur - now) / 1.2 + 0.02);
      k *= Math.min(1, rec.age / 0.45 + 0.05);
      try { rec.def.update(F, h, rec.s, clamp01(k), p); } catch (e) { warn(h.kind, e); rec.broken = true; }
    }
  }
  function clearHazards() { for (const rec of Array.from(hz.values())) endHazard(rec); }
  /** hazard records of a kind containing (x,z); calls fn(rec) for each */
  function eachHazardAt(kind, x, z, pad, fn) {
    for (const rec of hz.values()) {
      const h = rec.h;
      if (!h || h.kind !== kind || rec.broken) continue;
      if (Math.hypot(h.x - x, h.z - z) <= fin(h.r, 0) + pad) fn(rec);
    }
  }

  // ── event queue: handlers only record; the work is done inside update() where the frame context is valid ──
  const queue = [];
  for (let i = 0; i < MAX_QUEUE; i++) queue.push({ type: '', e: null });
  let qn = 0;
  const offs = [];
  const listen = (type) => offs.push(game.events.on(type, (e) => { if (qn < MAX_QUEUE) { const q = queue[qn++]; q.type = type; q.e = e; } }));
  for (const t of ['lightning', 'impact', 'power:cast', 'prayer:answered', 'prayer:expired', 'god:levelup', 'god:unlock', 'age:advanced',
    'person:died', 'creature:spawned', 'creature:died', 'building:added', 'building:changed', 'building:removed',
    'world:heightChanged', 'world:treesChanged', 'ui:order', 'form:changed']) listen(t);
  // height edits are noted at once (not queued): ground decals keep their drape unless an edit reaches them
  offs.push(game.events.on('world:heightChanged', (e) => { try { F.decals.heightChanged(e); } catch (err) { /* decals not ready */ } }));
  let replaced = false;
  offs.push(game.events.on('state:replaced', () => { replaced = true; qn = 0; }));

  // bolts and casts seen this frame (so a bolt can be traced back to the hand that threw it)
  const boltEv = [], castEv = [];
  function throwBolts() {
    if (!boltEv.length) { castEv.length = 0; return; }
    let godCast = null;
    for (const c of castEv) if (BOLT_POWERS[c.powerId]) godCast = c;
    const lc = game.state.god && game.state.god.lastCast;
    let first = null, thrown = 0;
    for (const e of boltEv) {
      if (thrown >= 10) break;
      const x = fin(e.x, NaN), z = fin(e.z, NaN);
      if (!(x === x && z === z)) continue;
      const y = fin(e.y, F.sy(x, z)), big = !!e.big;
      let style = 0, inJudgement = false;
      eachHazardAt('judgement', x, z, 30, (rec) => { inJudgement = true; if (rec.def.onLightning) rec.def.onLightning(F, rec.h, rec.s); });
      eachHazardAt('aegis', x, z, 0, (rec) => { if (rec.def.onHit) rec.def.onHit(F, rec.h, rec.s, x, y + 400, z); });
      if (inJudgement) style = 1;
      const byGod = !inJudgement && ((godCast && Math.hypot(fin(godCast.x, x) - x, fin(godCast.z, z) - z) < 600)
        || (lc && BOLT_POWERS[lc.powerId] && Math.abs(fin(lc.t, -1e9) - game.state.time.t) < 0.3 && Math.hypot(lc.x - x, lc.z - z) < 600));
      let b;
      if (byGod && first && !big) {
        // forked lightning: later strikes of the same cast split off the first channel
        b = F.bolts.strike(first.fx, first.fy, first.fz, x, y, z, { style, quick: true });
      } else if (byGod) {
        F.hand(x, y, z, _hand);
        b = F.bolts.strike(_hand.x, _hand.y, _hand.z, x, y, z, { big, style });
        if (!first) first = b;
      } else {
        // from the cloud base
        b = F.bolts.strike(x + rs(big ? 260 : 170), y + rr(560, 760) * (big ? 1.25 : 1), z + rs(big ? 260 : 170), x, y, z, { big, style, natural: !inJudgement && e.byGod !== true });
      }
      if (b) thrown++;
    }
    boltEv.length = 0; castEv.length = 0;
  }
  function drawBolts() {
    // while a channel is lit it throws light on the land and a hard glare where it stands
    const bs = F.bolts.bolts;
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      if (!b.active || b.main < 0.06 || !b.struck) continue;
      const c = BOLT_RGB[b.style] || BOLT_RGB[0], m = Math.min(1.2, b.main), far = F.far(b.x, b.z);
      F.lights.add(b.x, b.y + (b.big ? 70 : 26), b.z, c[0], c[1], c[2], (b.big ? 1.2e6 : 1.2e5) * m, b.big ? 1400 : 480);
      const sz = (b.big ? 150 : 34) * far * (0.6 + 0.4 * m);
      F.sprites.add(C.FLARE, b.x, b.y + 2, b.z, sz, c[0] * 5, c[1] * 5, c[2] * 5, Math.min(1, m), rnd() * 0.4);
      F.sprites.add(C.BLOB, b.x, b.y + 2, b.z, sz * 0.6, c[0] * 3, c[1] * 3, c[2] * 3, Math.min(1, m) * 0.8);
    }
  }

  function drain() {
    for (let i = 0; i < qn; i++) {
      const q = queue[i], e = q.e;
      q.e = null;
      if (!e) continue;
      try {
        switch (q.type) {
          case 'lightning': boltEv.push(e); break;
          case 'power:cast': castEv.push(e); casts.power(e); cursor.castPulse(e.powerId); break;
          case 'impact': {
            let claimed = false;
            if (e.kind === 'meteor') eachHazardAt('meteor', fin(e.x, 0), fin(e.z, 0), 40, () => { claimed = true; });
            casts.impact(e, claimed);
            eachHazardAt('aegis', fin(e.x, 0), fin(e.z, 0), 0, (rec) => { if (rec.def.onHit) rec.def.onHit(F, rec.h, rec.s, e.x, fin(e.y, F.sy(e.x, e.z)), e.z); });
            break;
          }
          case 'prayer:answered': prayers.onAnswered(e.prayer); break;
          case 'prayer:expired': prayers.onExpired(e.prayer); break;
          case 'god:levelup': casts.levelUp(e); break;
          case 'god:unlock': casts.unlock(e); break;
          case 'age:advanced': casts.ageAdvanced(e); break;
          case 'person:died': casts.personDied(e.p); break;
          case 'creature:spawned': casts.creatureSpawned(e.c); break;
          case 'creature:died': casts.creatureDied(e.c); break;
          case 'building:added': case 'building:changed': casts.building(e.b); break;
          case 'building:removed': casts.buildingRemoved(e.b); break;
          case 'world:heightChanged': casts.heightChanged(e); break;
          case 'world:treesChanged': casts.treesChanged(); break;
          case 'ui:order': if (e.x === e.x && e.z === e.z) F.order(e.x, e.z, e.kind === 'attack' ? 1 : 0); break;
          case 'form:changed': casts.formChanged(e); break;
        }
      } catch (err) { if (!warned.has(q.type)) { warned.add(q.type); console.error('[fx] handler for "' + q.type + '" failed', err); } }
    }
    qn = 0;
  }

  function resetAll() {
    clearHazards();
    F.clearTransients();
    F.bolts.clear();
    F.ps.clear();
    burning.reset(); prayers.reset(); cursor.reset(); casts.reset(); hearths.reset();
    boltEv.length = 0; castEv.length = 0;
  }

  // ── shader pre-warming: draw one hidden triangle with every fx material for the first few frames, so the first
  //    thunderbolt of the game does not stall on a shader compile ──
  let warm = new THREE.Group();
  let warmFrames = 4;
  {
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -9000, 0, 0.01, -9000, 0, 0, -9000, 0.01]), 3));
    const mats = [...F.decals.materials(), ...meshMaterials(F), F.bolts.material(), hearths.material];
    for (const m of mats) { const mesh = new THREE.Mesh(tri, m); mesh.frustumCulled = false; warm.add(mesh); }
    F.root.add(warm);
  }

  let failed = false, disposed = false;
  return {
    /** @param rdt real seconds  @param simDt simulated seconds (0 when paused) */
    update(rdt, simDt) {
      if (failed || disposed || !game.state) return;
      try {
        if (replaced) { replaced = false; resetAll(); }
        if (warm && --warmFrames <= 0) { warm.removeFromParent(); warm.children[0].geometry.dispose(); warm = null; }
        F.begin(Math.min(0.1, Math.max(0, fin(rdt, 0.016))), fin(simDt, 0));
        drain();
        casts.trackForm();
        throwBolts();
        F.bolts.update(F.rdt, F.engine.camera, F.viewHeight(), F.reduce);
        drawBolts();
        updateHazards();
        burning.update();
        // the live flames of the buildings (their own guard: a fault there must not take every effect down)
        try { hearths.update(); } catch (e) { if (!warned.has('hearths')) { warned.add('hearths'); console.error('[fx] hearth fires failed', e); } }
        prayers.update();
        casts.update();
        F.updateTransients();
        cursor.update();
        F.end();
      } catch (e) {
        // never take the frame loop down: report once, then stay quiet
        failed = true;
        console.error('[fx] update failed; visual effects disabled', e);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const off of offs) off();
      resetAll();
      if (warm) warm.removeFromParent();
      disposeMeshes();
      hearths.dispose();
      F.dispose();
    },
    /** live counters for tests and the debug overlay */
    debug: {
      context: F,
      stats() {
        return { hazards: hz.size, transients: F.transients, decals: F.decals.active, sprites: F.sprites.count, lights: F.lights.count,
          prayers: prayers.count, burning: burning.counts, hearths: hearths.stats, bolts: F.bolts.bolts.filter((b) => b.active).length,
          throttle: [F.ps.throttle(0), F.ps.throttle(1)], failed };
      },
    },
  };
}
