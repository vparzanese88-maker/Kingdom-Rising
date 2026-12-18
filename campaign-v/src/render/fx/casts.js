// FX · one-shot effects driven by events: the instant feedback of each divine power (the lasting part is the hazard's
// job), summon pillars, banish dissolves, metamorphosis swirls, resurrection, monuments, the level-up nova, the
// age-advance sweep, deaths, collapsing buildings, impacts — and the continuous feedback of channelled powers
// (earth dust and a glowing rim while sculpting; sparkles while a grove is raised).
import { POWER_BY_ID } from '../../sim/data/powers.js';
import { DOMAINS, GODS } from '../../sim/data/gods.js';
import { BUILDING_BY_ID } from '../../sim/data/buildings.js';
import { CREATURES } from '../../sim/data/creatures.js';
import { LIT, GLOW } from './particles.js';
import { STYLE } from './decals.js';
import { P } from './presets.js';
import { stoneImpact, meteorImpact } from './hazards_fire.js';
import { rnd, rr, rs, clamp, fin, linearRgb, rgb, TAU } from './common.js';

const DOMAIN_RGB = {};
for (const d of DOMAINS) DOMAIN_RGB[d.id] = rgb(d.color);
/** each god's aura colour (linear) — the colour of their own light when they descend or rise */
const GOD_RGB = {};
for (const g of GODS) if (g.palette && g.palette.aura) GOD_RGB[g.id] = linearRgb(g.palette.aura, [1, 1, 1]);
const CREATURE_BY_ID = Object.fromEntries(CREATURES.map((c) => [c.id, c]));
const GOLD = [1.0, 0.8, 0.38];
const SCULPT = { raise: 1, lower: 1, smooth: 1 };
const GLOBAL_BLESSINGS = { golden_age: 1, sig_hera: 1, sig_hermes: 1, sig_demeter: 1, manifest: 1 };
const _c = [1, 1, 1];
const _h = { x: 0, y: 0, z: 0 };

export function createCasts(F, burning) {
  const game = F.game;
  // channelled power in progress
  const ch = { id: null, x: 0, z: 0, r: 40, last: -10, acc: 0, acc2: 0, rim: null };
  const lastStatus = new Map();   // building id → last seen status
  let deaths = 0;                 // soul wisps spent this frame
  let announced = -10;            // F.time of the last level-up announcement
  const last = { on: false, x: 0, y: 0, z: 0, size: 2 };   // where the god's present body is

  /** quick ring in a domain colour */
  function pulse(x, z, r, c, strength = 1) {
    if (r > 1) F.ring(x, z, r * 0.08, r, 0.75, c[0] * 2.2 * strength, c[1] * 2.2 * strength, c[2] * 2.2 * strength, 0.9, 0.03);
  }
  function handRay(x, y, z, c, width) {
    F.hand(x, y, z, _h);
    F.ray(_h.x, _h.y, _h.z, x, y, z, 0.5, c[0], c[1], c[2], width);
  }
  function civCentre() { const cc = game.state.civ && game.state.civ.center; return cc && cc.x === cc.x ? cc : { x: F.focusX, z: F.focusZ }; }
  function overCity(c, dur) {
    const cc = civCentre(), R = clamp(fin(game.state.civ && game.state.civ.radius, 150) + 240, 260, 1100);
    F.sweep(cc.x, cc.z, R, dur, Math.atan2(F.sunZ, F.sunX) + Math.PI, c[0], c[1] * 0.85, c[2] * 0.6, 0.4);
    // the tide of light is the message; a few motes rise only round the hearth (a whole city of them reads as confetti)
    F.wellUp(cc.x, F.sy(cc.x, cc.z), cc.z, Math.min(R * 0.3, 70), dur * 0.8, 16, c[0], c[1], c[2], F.far(cc.x, cc.z) * 0.6);
  }

  /** boulders, falling towers, giants' fists, a quake's first jolt: dust, rubble, a low thump
   * (the burst itself stays the size of a falling thing however wide the event says its reach is) */
  function defaultImpact(x, y, z, r, far, lod) {
    const sc = clamp(r / 10, 0.5, 3), rb = Math.min(r, 45);
    if (F.wet(x, z)) F.splash(x, y, z, rb * 0.5, Math.round(30 * lod) + 8, far * sc);
    else {
      F.dustBurst(x, y, z, rb * 0.7, Math.round(14 * lod) + 5, far * sc);
      F.debris(x, y, z, Math.round(12 * lod) + 4, 8 + rb * 0.8, far * sc * 0.7);
      F.ring(x, z, r * 0.2, r * 1.6, 0.6, 0.9, 0.8, 0.6, 0.5, 0.06);
    }
    F.shake(clamp(r * 0.015, 0.05, 0.6), 0.4, x, z, 600 + r * 12);
  }
  const trident = { x: 0, z: 0, t: -10, r: 0 };   // the last Trident Strike's blow (its quake is staged by the cast)

  const api = {
    /** 'power:cast' */
    power(e) {
      const id = e.powerId, def = POWER_BY_ID[id];
      if (!def) return;
      const x = fin(e.x, NaN), z = fin(e.z, NaN);
      const c = DOMAIN_RGB[def.domain] || GOLD;
      if (def.mode === 'channel') { ch.id = id; ch.last = F.time; ch.r = fin(e.radius, def.radius) || def.radius; if (x === x && z === z) { ch.x = x; ch.z = z; } return; }
      if (GLOBAL_BLESSINGS[id]) { overCity(id === 'sig_demeter' ? DOMAIN_RGB.life : GOLD, 4); if (id === 'golden_age') F.flash(0.2, 0xffe6a8); return; }
      if (id === 'world_end') { F.flash(0.8, 0xff5030); F.shake(1, 2.5, F.focusX, F.focusZ, 1e9); return; }
      if (!(x === x && z === z)) return;
      const y = fin(e.y, F.sy(x, z)), r = fin(e.radius, def.radius) || 0, far = F.far(x, z), lod = F.lod(x, z), ps = F.ps;
      switch (id) {
        case 'lightning': case 'sig_zeus': case 'judgement': case 'tornado': case 'wave': case 'whirlpool': case 'meteor':
        case 'firestorm': case 'scorch': case 'petrify': case 'terror': case 'tartarus': case 'sig_hades': case 'sig_apollo':
          break;                                              // the bolt / hazard speaks for itself
        case 'heal':
          pulse(x, z, r, GOLD); handRay(x, y, z, GOLD, 4 * far);
          F.wellUp(x, y, z, r * 0.9, 1.6, 90, 1, 0.85, 0.5, far);
          break;
        case 'harvest':
          pulse(x, z, r, [1, 0.72, 0.2]);
          for (let i = 0, n = Math.round(40 * lod) + 8; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r; ps.emit(P.CHAFF, x + Math.cos(a) * d, F.sy(x + Math.cos(a) * d, z + Math.sin(a) * d) + rnd() * 2, z + Math.sin(a) * d, -Math.sin(a) * 5, rr(2, 6), Math.cos(a) * 5, far); }
          break;
        case 'spring':
          pulse(x, z, r, DOMAIN_RGB.sea);
          ps.burst(P.DROPLET, Math.round(60 * lod) + 12, x, y + 0.5, z, 0, 1, 0, 0.35, 8, 20, far, 1.5);
          ps.burst(P.SPRAY, 10, x, y + 1, z, 0, 1, 0, 0.6, 2, 9, far * 0.9, 2);
          break;
        case 'fire':
          for (let i = 0, n = Math.round(18 * lod) + 5; i < n; i++) ps.emit(P.FLAME, x + rs(r * 0.5), y + rnd() * 1.5, z + rs(r * 0.5), rs(1), rr(2, 6), rs(1), far * 1.2);
          F.sparks(x, y + 0.5, z, 16, 16, far);
          F.flashLight(x, y + 4, z, 1, 0.5, 0.15, 3000, 120, 0.7);
          handRay(x, y, z, DOMAIN_RGB.fire, 2.5 * far);
          break;
        case 'forge': case 'sig_hephaestus': {
          pulse(x, z, r, DOMAIN_RGB.fire);
          F.flashLight(x, y + 20, z, 1, 0.6, 0.25, 4 * r * r + 4000, r * 2.5 + 60, 0.8);
          // every anvil in reach rings at once
          const api2 = game.sim && game.sim.api;
          let bs = null;
          if (api2 && api2.buildingsInRadius) { try { bs = api2.buildingsInRadius(x, z, r); } catch (err) { bs = null; } }
          if (bs && bs.length) for (let i = 0; i < bs.length && i < 12; i++) { const b = bs[i], d2 = BUILDING_BY_ID[b.type]; F.fountain(b.x, fin(b.y, F.sy(b.x, b.z)) + (d2 ? d2.h : 4), b.z, 2.2, 60, 16, 1, 0.7, 0.4); }
          else F.fountain(x, y + 1, z, 2.2, 110, 22, 1, 0.7, 0.4);
          // the god's anvil: the ground under the stroke glows like a hearth bed and cools over a few seconds, a
          // short heat column stands over it, and a hammer-ring of sparks runs out across the works
          F.glow(x, z, Math.max(10, r * 0.55), 4.5, 1.0, 0.42, 0.1, 0.55, 2.4);
          F.pillar(x, y, z, 55 * far, 2.4 * far, 2.4, 1, 0.55, 0.2, 0.45);
          F.ring(x, z, 2, Math.max(r, 12) * 0.9, 1.6, 2.2, 1.1, 0.35, 0.8, 0.025);
          F.embers(x, y + 1, z, Math.round(24 * lod) + 6, Math.max(4, r * 0.25), far);
          F.smoke(x, y + 1, z, 4.5, 2.5, 1.1 * far, false);
          break;
        }
        case 'ore_gift':
          pulse(x, z, Math.max(r, 12), DOMAIN_RGB.earth);
          F.dustBurst(x, y, z, 6, 10, far); F.debris(x, y, z, 10, 10, far * 0.8);
          F.glints(x, y + 1, z, 14, r * 0.6 + 3, 1, 0.95, 0.8, far * 1.2);
          break;
        case 'quake': F.dustBurst(x, y, z, 20, 24, far * 2); break;
        case 'volcano':
          // in the sea the cast boils the water (a white burst of steam over a splash), on land it throws up dust
          if (F.wet(x, z)) {
            F.splash(x, y, z, 30, Math.round(40 * lod) + 10, far * 2);
            for (let i = 0, n = Math.round(24 * lod) + 6; i < n; i++) ps.emit(P.SMOKE, x + rs(24), y + rr(0.5, 4), z + rs(24), rs(3), rr(8, 20), rs(3), far * rr(2, 3.4), 0.85, 4.4, 5.0, 5.6);
          } else F.dustBurst(x, y, z, 40, 40, far * 3);
          F.shake(0.8, 1.5, x, z, 2500); F.flash(0.3, 0xff8040); break;
        case 'hero':
          F.pillar(x, y, z, 120 * far, 2.2 * far, 2.2, 1, 0.82, 0.4, 1);
          F.swirl(x, y, z, 2.5 * far, 8 * far, 1.6, 1, 0.85, 0.45);
          handRay(x, y, z, GOLD, 3 * far);
          break;
        case 'resurrect':
          pulse(x, z, r, [0.9, 0.95, 1.1]);
          F.souls(x, y, z, r * 0.8, 2.6, -1, 1.0, 1.05, 1.3);
          F.pillar(x, y, z, 220, 6 * far, 2.4, 0.9, 0.95, 1.1, 0.7);
          F.glow(x, z, r, 2.6, 0.9, 0.95, 1.1, 0.5, 1.5);
          break;
        case 'reap':
          F.ring(x, z, Math.max(r, 8) * 1.2, 0.5, 0.7, 0.3, 0.02, 0.5, 1, 0.09, 3);
          F.souls(x, y, z, Math.max(r, 6) * 0.6, 1.4, 1, 0.75, 0.7, 1.3);
          for (let i = 0; i < 10; i++) ps.emit(P.SHADOW, x + rs(r * 0.6), y + rr(1, 4), z + rs(r * 0.6), rs(2), rr(0, 1), rs(2), far);
          break;
        case 'plague': case 'curse':
          F.ring(x, z, r * 0.08, r, 1.0, 0.25, 0.4, 0.05, 0.9, 0.06, 2);
          break;
        case 'herd': {
          // a gift of herds: the meadow they are given to warms with a soft green-gold light for a few seconds, a slow
          // ring opens across it and dust and chaff lift where the animals come trotting in (they graze here a while)
          const R = Math.max(r, 14);
          pulse(x, z, R, DOMAIN_RGB.beasts, 0.6);
          F.glow(x, z, R * 1.1, 4.5, 0.55, 0.85, 0.28, 0.4, 2.8);
          F.ring(x, z, 2, R * 1.15, 2.6, 1.2, 1.5, 0.6, 0.7, 0.03);
          F.dustBurst(x, y, z, R * 0.45, Math.round(12 * lod) + 4, far);
          F.wellUp(x, y, z, R * 0.7, 3.2, 10, 0.95, 1.0, 0.55, far * 0.7);
          for (let i = 0, n = Math.round(16 * lod) + 4; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * R; ps.emit(P.CHAFF, x + Math.cos(a) * d, F.sy(x + Math.cos(a) * d, z + Math.sin(a) * d) + rnd(), z + Math.sin(a) * d, -Math.sin(a) * 2, rr(1, 3), Math.cos(a) * 2, far * 0.8); }
          F.glints(x, y + 1.5, z, 6, R * 0.5, 1, 0.9, 0.6, far);
          break;
        }
        case 'wolves': {
          // the pack arrives out of shadow: the light drains from the ground in a dark ring closing on the spot, smoky
          // shapes rise and thin, and the howl goes out as two pale rings over the land
          const R = Math.max(r, 14);
          F.ring(x, z, R * 1.35, 3, 2.6, 0.06, 0.05, 0.1, 0.85, 0.14, 0.85);
          F.glow(x, z, R * 0.7, 3.6, 0.14, 0.17, 0.32, 0.22, 2.5);
          for (let i = 0, n = Math.round(14 * lod) + 5; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * R * 0.8; ps.emit(P.SHADOW, x + Math.cos(a) * d, F.sy(x + Math.cos(a) * d, z + Math.sin(a) * d) + rr(0.5, 2), z + Math.sin(a) * d, rs(1.5), rr(0.6, 2), rs(1.5), far); }
          F.smoke(x, y + 0.5, z, 3, 3, 1.2 * far, true);
          // the howl: thin and cold, a sound made visible, not a white dome over the land
          F.ring(x, z, 3, R * 3.2, 1.8, 0.4, 0.46, 0.7, 0.24, 0.01);
          F.ring(x, z, 3, R * 4.4, 2.6, 0.32, 0.38, 0.6, 0.15, 0.008);
          F.dustBurst(x, y, z, 6, 6, far);
          break;
        }
        case 'banish': {
          // returned to myth: the creature's place is closed by a ring of pale light drawn inward, what it was rises
          // in a spiral of motes and souls up a brief column, and the ground is left clean
          F.swirl(x, y, z, 3 * far, 14 * far, 1.8, 0.85, 0.8, 1.2);
          F.ring(x, z, 16 * far, 0.5, 1.1, 1.6, 1.5, 2.2, 0.9, 0.05);
          F.ring(x, z, 2, 24 * far, 0.9, 1.2, 1.15, 1.7, 0.6, 0.03);
          F.pillar(x, y, z, 140 * far, 2.6 * far, 2.2, 0.75, 0.8, 1.15, 0.7);
          F.souls(x, y, z, 4 * far, 1.8, 1, 0.85, 0.9, 1.3);
          F.glow(x, z, 9 * far, 2.6, 0.7, 0.75, 1.1, 0.5, 2);
          F.flashLight(x, y + 6, z, 0.8, 0.85, 1.2, 2e4, 90, 0.8);
          break;
        }
        case 'metamorph':
          pulse(x, z, Math.max(r, 8), DOMAIN_RGB.form);
          F.swirl(x, y, z, Math.max(3, r * 0.6) * far, 9 * far, 1.5, 0.5, 1.0, 0.9);
          F.swirl(x, y + 1, z, Math.max(2, r * 0.4) * far, 11 * far, 1.5, 1.0, 0.5, 0.95);
          F.glints(x, y + 2, z, 12, r + 2, 1, 0.95, 0.8, far);
          break;
        case 'possess':
          F.swirl(x, y, z, 2.5 * far, 8 * far, 1.0, 0.95, 0.9, 0.75);
          handRay(x, y, z, DOMAIN_RGB.form, 2.5 * far);
          break;
        case 'monument':
          F.dustRise(x, y, z, 6, 34, 2.6);
          F.pillar(x, y, z, 260, 5 * far, 2.6, 1, 0.82, 0.42, 0.9);
          F.ring(x, z, 4, 60, 1.2, 2, 1.6, 0.8, 0.8, 0.035);
          F.shake(0.3, 1.4, x, z, 900);
          break;
        case 'sig_ares':
          F.dustBurst(x, y, z, Math.max(r, 12) * 0.5, 22, far * 1.4);
          F.sparks(x, y + 0.5, z, 26, 14, far, 1, 0.8, 0.5);
          pulse(x, z, r, [1, 0.3, 0.15]);
          break;
        case 'sig_poseidon':
          F.ring(x, z, 6, r, 1.0, 1.2, 2.6, 2.6, 1, 0.03);
          F.ring(x, z, 3, r * 0.6, 1.6, 0.5, 1.4, 1.5, 0.8, 0.08);
          // (the dust settles in a few seconds and is sized so the struck hearth still shows through it)
          F.dustBurst(x, y, z, 26, 22, far * 1.8); F.debris(x, y, z, 26, 30, far * 1.5);
          // the sea is still on its way along the wound (its arrival splashes): a strike on land throws earth, not water
          // (a strike on the sea splashes: see impact 'trident')
          F.shake(0.9, 1.3, x, z, 2600); F.flash(0.35, 0xbff5f0);
          break;
        case 'shades': case 'sig_artemis': case 'sig_athena':
          pulse(x, z, r, c);
          break;
        default:
          // summons are announced by 'creature:spawned'; everything else gets the domain's pulse and the reaching hand
          if (def.creature && id.indexOf('summon_') === 0) break;
          pulse(x, z, r, c);
          if (def.align === 'grace') handRay(x, y, z, c, 3 * far);
      }
    },

    /** 'creature:spawned' */
    creatureSpawned(c) {
      if (!c || !(c.x === c.x && c.z === c.z)) return;
      const now = game.state.time.t;
      if (now - fin(c.bornT, now) > 3) return;                 // not a birth (e.g. listed by a load)
      const def = CREATURE_BY_ID[c.type];
      const col = linearRgb((def && (def.glow || def.accent)) || '#ffffff', _c);
      const size = Math.max(1.6, (def ? def.height : 3) * fin(c.scale, 1)), far = F.far(c.x, c.z);
      const gy = F.sy(c.x, c.z);
      const grand = c.owner === 'god' ? 1 : 0.55;
      F.pillar(c.x, gy, c.z, clamp(size * 10, 40, 420) * grand * far, clamp(size * 0.45, 1.4, 16) * far, 1.7, col[0], col[1], col[2], grand);
      F.ring(c.x, c.z, size * 0.3, size * 2.6 + 8 * far, 1.0, col[0] * 2.2, col[1] * 2.2, col[2] * 2.2, grand, 0.04);
      F.swirl(c.x, gy, c.z, (size * 0.8 + 1.5) * Math.max(1, far * 0.7), size * 1.5 + 5, 1.3, col[0], col[1], col[2]);
      if (size > 6) {
        // something that heavy arriving is felt: the ground (or the water) answers
        const sc = clamp(size * 0.09, 0.7, 2.2) * far;
        if (F.wet(c.x, c.z)) F.splash(c.x, gy, c.z, size * 0.6, 22, sc);
        else F.dustBurst(c.x, gy, c.z, size * 0.7, 12, sc);
        F.shake(clamp(size * 0.012, 0.05, 0.7), 0.8, c.x, c.z, 1500);
      }
    },
    /** 'creature:died' */
    creatureDied(c) {
      if (!c || !(c.x === c.x && c.z === c.z)) return;
      const def = CREATURE_BY_ID[c.type];
      const col = linearRgb((def && (def.glow || def.accent)) || '#cfd6e6', _c);
      const size = Math.max(1.6, (def ? def.height : 3) * fin(c.scale, 1)), far = F.far(c.x, c.z), y = fin(c.y, F.sy(c.x, c.z));
      // it comes apart into the stuff of myth and drifts up
      F.motes(c.x, y + size * 0.4, c.z, Math.round(clamp(size * 5, 12, 60) * F.lod(c.x, c.z)) + 6, size * 0.6, col[0], col[1], col[2], far * clamp(size * 0.18, 0.8, 2.5), 2.4);
      F.glints(c.x, y + size * 0.5, c.z, 6, size * 0.5, col[0], col[1], col[2], far);
      F.ring(c.x, c.z, size * 1.6, 0.4, 0.8, col[0] * 1.6, col[1] * 1.6, col[2] * 1.6, 0.7, 0.05);
      if (y - F.sy(c.x, c.z) < 3) F.dustBurst(c.x, F.sy(c.x, c.z), c.z, size * 0.7, 8, clamp(size * 0.15, 0.8, 3) * far);
    },
    /** 'person:died' — a small pale wisp goes up */
    personDied(p) {
      if (!p || deaths >= 10 || !(p.x === p.x && p.z === p.z)) return;
      if (F.lod(p.x, p.z) < 0.3) return;
      deaths++;
      F.ps.emit(P.SOUL, p.x, F.sy(p.x, p.z) + 1.2, p.z, rs(0.5), rr(3.5, 6.5), rs(0.5), F.far(p.x, p.z) * 0.55, 0.7);
    },
    /** 'building:changed' / 'building:added' */
    building(b) {
      if (!b || b.id === undefined) return;
      const prev = lastStatus.get(b.id);
      lastStatus.set(b.id, b.status);
      if (b.status === 'burning') { burning.noteBuilding(b); if (prev && prev !== 'burning') F.sparks(b.x, fin(b.y, F.sy(b.x, b.z)) + 2, b.z, 10, 10, F.far(b.x, b.z)); return; }
      if (!prev || prev === b.status) return;
      const def = BUILDING_BY_ID[b.type];
      if (!def || def.shape === 'ring' || def.shape === 'linear') return;
      const side = Math.sqrt(Math.max(16, def.w * def.d)), y = fin(b.y, F.sy(b.x, b.z)), far = F.far(b.x, b.z), lod = F.lod(b.x, b.z);
      if (b.status === 'ruin') {
        // it comes down: a rolling skirt of dust, flying rubble, a slow pall
        F.dustBurst(b.x, y, b.z, side * 0.6, Math.round(18 * lod) + 6, clamp(side * 0.14, 0.8, 3) * far);
        F.debris(b.x, y + def.h * 0.4, b.z, Math.round(14 * lod) + 4, 6 + side * 0.4, far * clamp(side * 0.08, 0.6, 1.6));
        for (let i = 0, n = Math.round(5 * lod) + 2; i < n; i++) F.ps.emit(P.DUST_BIG, b.x + rs(side * 0.4), y + rnd() * def.h, b.z + rs(side * 0.4), rs(2), rr(1, 4), rs(2), far * clamp(side * 0.05, 0.4, 1.2));
        if (prev === 'burning') F.smoke(b.x, y + 1, b.z, 10, 5, clamp(side * 0.12, 0.8, 2.4), true);
        F.shake(clamp(side * 0.008, 0.03, 0.25), 0.35, b.x, b.z, 500);
      } else if (prev === 'site' && b.status === 'active') {
        F.glints(b.x, y + def.h, b.z, 6, side * 0.5, 1, 0.9, 0.6, far);
      }
    },
    buildingRemoved(b) { if (b) lastStatus.delete(b.id); },
    /**
     * 'form:changed' — descending, the god's light pours from the colossus down to where the body forms and gathers into
     * it; ascending, the body comes apart into light that rises back to the god. Possession lands on the creature.
     */
    formChanged(e) {
      const f = e && e.form;
      const g = game.state.god, gd = g && GOD_RGB[g.id], c = gd || GOLD;
      const av = game.godAvatar;
      let head = null;
      if (av && av.headPosition) { try { head = av.headPosition(); } catch (err) { head = null; } }
      if (f && f.x === f.x && f.z === f.z) {
        const x = f.x, z = f.z, gy = F.sy(x, z), y = Math.max(gy, fin(f.y, gy)), far = F.far(x, z);
        const size = f.kind === 'creature' ? 6 : 2;
        if (head && head.y === head.y) F.ray(head.x, head.y, head.z, x, y + size, z, 1.1, c[0] * 1.6, c[1] * 1.6, c[2] * 1.6, 5 * far);
        else F.pillar(x, gy, z, 420, 3 * far, 1.4, c[0], c[1], c[2], 0.9);
        F.pillar(x, gy, z, 160, (size * 0.9 + 1) * far, 1.3, c[0], c[1], c[2], 0.85);
        F.swirl(x, y, z, (size * 0.9 + 1.2) * far, size * 3 + 4, 1.4, c[0], c[1], c[2]);
        F.glints(x, y + size, z, 14, size * 1.5 + 2, c[0] * 1.3, c[1] * 1.3, c[2] * 1.3, far);
        F.ring(x, z, 1, size * 5 + 10, 1.0, c[0] * 2, c[1] * 2, c[2] * 2, 0.8, 0.05);
        F.flashLight(x, y + 6, z, c[0], c[1], c[2], 2.4e4 * size, 90 + size * 12, 0.9);
        F.dustBurst(x, gy, z, size * 2 + 2, 10, far * 0.8);
        last.on = true; last.x = x; last.y = y; last.z = z; last.size = size;
      } else if (last.on) {
        // ascend: the body unravels upward toward the god
        const x = last.x, y = last.y, z = last.z, far = F.far(x, z), size = last.size;
        F.motes(x, y + size * 0.5, z, Math.round(30 * F.lod(x, z)) + 10, size + 1, c[0], c[1], c[2], far * 1.2, 2.2);
        F.pillar(x, F.sy(x, z), z, 260, (size + 1) * far, 1.6, c[0], c[1], c[2], 0.9);
        if (head && head.y === head.y) F.ray(x, y + size, z, head.x, head.y, head.z, 1.3, c[0] * 1.6, c[1] * 1.6, c[2] * 1.6, 4 * far);
        F.ring(x, z, size * 4 + 8, 1, 0.9, c[0] * 2, c[1] * 2, c[2] * 2, 0.7, 0.05);
        F.flashLight(x, y + 6, z, c[0], c[1], c[2], 1.6e4 * size, 80 + size * 10, 0.8);
        last.on = false;
      }
    },
    /** keep the present body's place, so that an ascent knows where to rise from */
    trackForm() {
      const f = game.state.god && game.state.god.form;
      if (f && f.x === f.x && f.z === f.z) { const gy = F.sy(f.x, f.z); last.on = true; last.x = f.x; last.z = f.z; last.y = Math.max(gy, fin(f.y, gy)); last.size = f.kind === 'creature' ? 6 : 2; }
    },
    /** 'god:levelup' */
    levelUp() {
      const cc = civCentre(), y = F.sy(cc.x, cc.z), far = F.far(cc.x, cc.z);
      // several levels at once (a new age's XP) are one announcement, not a stack of novas and shafts
      if (F.time - announced < 1.5) return;
      announced = F.time;
      F.nova(cc.x, y, cc.z, 1250, 3.4, GOLD[0], GOLD[1], GOLD[2]);
      // a brief, slender gleam over the hearth that fades from the top down: never a standing searchlight
      F.pillar(cc.x, y, cc.z, 170, 2.6 * Math.min(far, 3), 1.4, 1, 0.85, 0.5, 0.32);
      F.wellUp(cc.x, y, cc.z, 45, 2.4, 18, 1, 0.85, 0.45, far * 0.6);
      F.flash(0.16, 0xffe2a0);
    },
    /** 'god:unlock' */
    unlock(e) {
      const def = e && e.powerId ? POWER_BY_ID[e.powerId] : null;
      const c = (def && DOMAIN_RGB[def.domain]) || GOLD, cc = civCentre(), y = F.sy(cc.x, cc.z), far = F.far(cc.x, cc.z);
      // the HUD banner names the gift; over the city only a few glints in its domain's colour (a shaft per unlock
      // stacked into searchlights when a level brought several gifts at once)
      F.glints(cc.x, y + 12, cc.z, 8, 30, c[0], c[1], c[2], far * 1.2);
    },
    /** 'age:advanced' — a tide of golden light crosses the city */
    ageAdvanced() {
      overCity(GOLD, 5);
      const bs = game.state.buildings || [];
      const step = Math.max(1, Math.floor(bs.length / 40));
      for (let i = 0; i < bs.length; i += step) { const b = bs[i], d = BUILDING_BY_ID[b.type]; if (b.civId === 0 && d && d.shape !== 'ring') F.glints(b.x, fin(b.y, F.sy(b.x, b.z)) + d.h + 1, b.z, 1, 2, 1, 0.85, 0.5, F.far(b.x, b.z) * 0.8); }
      F.flash(0.12, 0xffe2a0);
    },
    /** 'impact' {kind, x, y, z, r}; claimedMeteor: a meteor hazard is already staging this one */
    impact(e, claimedMeteor) {
      const x = fin(e.x, NaN), z = fin(e.z, NaN);
      if (!(x === x && z === z)) return;
      const y = fin(e.y, F.sy(x, z)), r = clamp(fin(e.r, 10), 1, 400), far = F.far(x, z), lod = F.lod(x, z);
      switch (e.kind) {
        case 'bolt': case 'lightning': break;                     // staged by the bolt itself
        // Trident Strike's blow is staged by its cast (rings, a dust burst sized to the hearth, debris). It comes first,
        // before the sim cuts the trench, so its height says whether the trident struck land or sea: only a strike on
        // the sea splashes (after the trench is cut the struck place is always wet). Through the default below it, and
        // through the quake it starts (the next impact, same place), it threw two more reach-sized bursts (× 3: spray
        // or dust puffs 50-70 m across) that hid the struck hearth under one pale cloud.
        case 'trident':
          trident.x = x; trident.z = z; trident.t = F.time; trident.r = r;
          if (y <= F.sea() + 0.3) F.splash(x, y, z, 14, Math.round(40 * lod) + 10, far * 1.3);
          break;
        case 'quake':
          if (F.time - trident.t < 0.5 && Math.hypot(x - trident.x, z - trident.z) < 1 + trident.r * 0.1) break;
          defaultImpact(x, y, z, r, far, lod);
          break;
        case 'meteor': if (!claimedMeteor) meteorImpact(F, x, y, z, r); break;
        case 'firestone': case 'bomb': stoneImpact(F, x, y, z, clamp(r / 6, 0.6, 3)); break;
        case 'worldend':
          // the first blow of the end: a blood-red front races out across the realm (the cast and the hazard stage the rest)
          F.shake(0.6, 2, x, z, 1e9);
          F.nova(x, y, z, 1400, 4.5, 1.0, 0.22, 0.1);
          break;
        case 'wave':
          // the crest breaking where it lands: sized to a crest, not to the whole reach of the wave (a reach-sized
          // splash, × the far boost, was one white blob a hundred metres across at the end of the trident's wound)
          // A narrow surge (Trident Strike's, r ≈ 45) lands as a lip of spray, not a white dome over the strike: its
          // splash throws fewer and smaller puffs than a 140 m wall's
          F.splash(x, y, z, Math.min(r * 0.5, 20), Math.round((50 * lod + 10) * clamp(r / 140, 0.4, 1)), far * clamp(r / 60, 0.7, 1.6));
          F.shake(0.25, 0.5, x, z, 900);
          break;
        default: defaultImpact(x, y, z, r, far, lod);
      }
    },
    /** 'world:heightChanged' — while sculpting, the changed rect tells exactly where the hand is working */
    heightChanged(rect) {
      if (!ch.id || !SCULPT[ch.id] || !rect || F.time - ch.last > 0.6) return;
      ch.last = F.time;
      ch.x = (rect.x0 + rect.x1) * 0.5; ch.z = (rect.z0 + rect.z1) * 0.5;
      const half = Math.max(rect.x1 - rect.x0, rect.z1 - rect.z0) * 0.5;
      if (half > 4) ch.r = half;
    },
    treesChanged() { if (ch.id === 'forest' && F.time - ch.last < 0.6) ch.last = F.time; },

    /** continuous feedback for the channelled power in progress */
    update() {
      deaths = 0;
      if (!ch.id) return;
      // the button still held on the same power keeps the channel alive even on frames where nothing changed
      const ctl = game.controller, inp = game.input;
      if (ctl && ctl.selectedPower === ch.id && inp && inp.mouse && (inp.mouse.buttons & 1) && F.time - ch.last < 0.6) {
        ch.last = F.time;
        if (ctl.hover && ctl.hover.x === ctl.hover.x && !SCULPT[ch.id]) { ch.x = ctl.hover.x; ch.z = ctl.hover.z; }
      }
      const live = F.time - ch.last < 0.22;
      if (!live) {
        if (ch.rim) { F.decals.release(ch.rim); ch.rim = null; }
        if (F.time - ch.last > 1) ch.id = null;
        return;
      }
      const { ps } = F, x = ch.x, z = ch.z, r = Math.max(6, ch.r), lod = F.lod(x, z), far = F.far(x, z);
      if (SCULPT[ch.id]) {
        if (!ch.rim) ch.rim = F.decals.acquire(STYLE.RING, 21);
        ch.rim.place(x, z, r * 1.04, F.lift(x, z) + 0.15);
        ch.rim.color(2.4, 1.7, 0.8); ch.rim.params(0.94, 0.022, 0.12, 0); ch.rim.alpha(0.7 + 0.3 * Math.sin(F.time * 9));
        const up = ch.id === 'raise' ? 1 : ch.id === 'lower' ? -0.3 : 0.2;
        let n = F.take(ch, 'acc', clamp(r * 0.9, 14, 60) * lod * ps.throttle(LIT), 8);
        for (let i = 0; i < n; i++) {
          // most of the dust boils up along the rim where the ground is tearing
          const a = rnd() * TAU, d = r * (rnd() < 0.6 ? rr(0.82, 1.02) : Math.sqrt(rnd())), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
          if (F.wet(px, pz)) { if ((i & 1) === 0) ps.emit(P.SPRAY, px, F.sea() + 0.5, pz, rs(2), rr(1, 5), rs(2), far); continue; }
          ps.emit(P.DUST, px, F.gy(px, pz) + 0.5, pz, Math.cos(a) * rr(0, 3), rr(0.5, 3.5) * (0.6 + up), Math.sin(a) * rr(0, 3), far * (0.9 + r * 0.012), 1, 0.95, 0.88, 0.75);
        }
        n = F.take(ch, 'acc2', clamp(r * 0.4, 6, 24) * lod * ps.throttle(LIT), 4);
        for (let i = 0; i < n; i++) { const a = rnd() * TAU, px = x + Math.cos(a) * r * rr(0.7, 1), pz = z + Math.sin(a) * r * rr(0.7, 1); if (!F.wet(px, pz)) ps.emit(P.CHUNK, px, F.gy(px, pz) + 0.4, pz, rs(3), rr(3, 9), rs(3), far * 0.6); }
      } else if (ch.id === 'forest') {
        let n = F.take(ch, 'acc', clamp(r * 0.8, 12, 50) * lod * ps.throttle(GLOW), 8);
        for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; ps.emit(P.MOTE, px, F.sy(px, pz) + rnd() * 2, pz, rs(0.4), rr(1.5, 4.5), rs(0.4), far * 0.8, 1, 0.5, 1.0, 0.3); }
        n = F.take(ch, 'acc2', clamp(r * 0.25, 4, 16) * lod * ps.throttle(GLOW), 3);
        for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r; F.glints(x + Math.cos(a) * d, F.sy(x + Math.cos(a) * d, z + Math.sin(a) * d) + rr(1, 9), z + Math.sin(a) * d, 1, 1, 0.8, 1.0, 0.5, far); }
      }
    },
    reset() { if (ch.rim) { F.decals.release(ch.rim); ch.rim = null; } ch.id = null; ch.last = -10; lastStatus.clear(); last.on = false; },
  };
  return api;
}
