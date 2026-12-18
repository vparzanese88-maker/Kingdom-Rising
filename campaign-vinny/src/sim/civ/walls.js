// Civ core · ring walls as the feet know them (fix 9). PURE JS.
// A ring wall ('palisade', 'stone_wall', 'great_wall': b.data.radius round b.x,b.z) is drawn by render/structures/walls.js
// station by station; this module rebuilds the same stations for the sim, so that where the picture shows wall, nobody
// walks: the gates (one shared function, gateAngles, used by the renderer too), the build front of a wall under
// construction (progress quantised to 1/16 as the renderer does), the hash of a ruin, the shore (no wall in the water)
// and the breaches battered into it (b.data.breaches, saved). Every mortal's step (nav.js stepMove, living/walkers.js
// moveToward, the party anchors, the creatures of beasts/ai.js) asks wallWay() for its next goal: straight on when no
// standing stretch is in the way, else through the best opening (a gate, a breach, an unbuilt span) — the mouth on its
// own side, then the mouth on the far side — or round the outside of the ring when both ends are outside. wallBlocks()
// is the last guard: a step that would cross a standing stretch is not taken.
// The model is derived from the state alone (cached per state, checked once per sim tick against a signature), so a
// saved and loaded run sees the same walls; old saves need nothing (gates are computed, breaches default to none).
import { heightAt } from '../world.js';
import { BUILDING_BY_ID } from '../data/buildings.js';

const TAU = Math.PI * 2;
export const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** The wall geometry the renderer draws with (th thickness, seg station spacing, gateW gate width, h height; metres). */
export const WALL_SPEC = {
  palisade: { h: 4, th: 0.5, seg: 4, gateW: 3.2 },
  stone_wall: { h: 7, th: 3.0, seg: 5, gateW: 4.4 },
  great_wall: { h: 11, th: 4.2, seg: 5.5, gateW: 6 },
};
const specOf = (type) => WALL_SPEC[type] || WALL_SPEC.stone_wall;
/** Construction progress as drawn: quantised to 1/16 (render syncCustom). */
export const WALL_STEPS = 16;
/** A stretch drawn at least this many metres high (at either end) stops a mortal; lower, it is rubble to climb. */
export const LOW = 1.2;
/** A road crossing within this many metres (along the wall) of a gate already chosen is bent to that gate (civ/roads.js). */
export const GATE_MERGE = 40;
/** At most this many gates from the roads; and no two gates further apart than a quarter turn. */
export const GATE_MAX = 12;

/** Half the angular width of a gate opening (radians) for a ring of radius R (the renderer's gHalf). */
export function gateHalf(type, R) {
  const S = specOf(type);
  return (S.gateW / 2 + (type === 'palisade' ? 0.4 : S.th * 0.9 + 1.2)) / R;
}

/** Where a road (a → b) crosses the circle of radius R round (cx, cz): its angle, or null when it does not. */
export function roadCrossing(r, cx, cz, R) {
  const ax = r.ax - cx, az = r.az - cz, bx = r.bx - cx, bz = r.bz - cz;
  const da = Math.hypot(ax, az), db = Math.hypot(bx, bz);
  if (!(Number.isFinite(da) && Number.isFinite(db)) || (da < R) === (db < R)) return null;
  const t = (R - da) / (db - da || 1);
  return Math.atan2(ax + (bx - ax) * t, az + (bz - az) * t);
}

/**
 * Where the gates go (shared by the sim and the renderer). A wall keeps the gates it was laid out with (b.data.gates,
 * fixed by fixGates when it is begun, extended or raised; a wall from an older save has none and gets them computed).
 * Then every place a road crosses the ring gets a gate unless one is near enough (the town's side streets, keys `s…`,
 * make none: they are cut short at the wall's faces): the town's routes are bent to any gate within GATE_MERGE metres
 * (civ/roads.js gateRoads); an avenue of the town plan (`main`) and a road laid by someone else only merge with a gate
 * whose towers they would run into, so a main avenue never ends at blank wall. With no gate at all, four on the wall's cardinal axes; then any stretch longer than a
 * quarter turn gets gates spaced evenly along it. gates[0] is where the renderer starts the ring and the build front.
 * Angles in radians (x = sin a · R, z = cos a · R), to 0.01.
 */
export function gateAngles(b, roads) {
  const R = (b.data && b.data.radius) || 100, kept = b.data && Array.isArray(b.data.gates) ? b.data.gates : null;
  const out = kept ? kept.slice() : [];
  const merge = GATE_MERGE / R, near = 2 * gateHalf(b.type, R) + 4 / R;
  let ends = null;
  if (roads) for (let i = 0, n = 0; i < roads.length && n < GATE_MAX; i++) {
    const r = roads[i];
    const street = typeof r.k === 'string' && r.k[0] === 's';
    if ((street && !r.main) || r.bridge) continue;             // the town's side streets end at the wall (gateRoads); no gate in the water
    let a = roadCrossing(r, b.x, b.z, R);
    if (a === null && street) {                                // an avenue that stops at the wall without crossing it
      const e = avenueStub(r, b, R, ends || (ends = roadEnds(roads)));
      if (e) a = e.a;
    }
    if (a === null) continue;
    const m = r.k === undefined || street ? near : merge;      // (an avenue goes through a gate where it meets the wall)
    if (out.every((g) => Math.abs(angDiff(g, a)) > m)) { out.push(a); n++; }
  }
  if (!out.length) for (let i = 0; i < 4; i++) out.push((b.rot || 0) + i * Math.PI / 2);
  // fill the long blank stretches
  const gap = Math.PI / 2 + 0.05;
  const sorted = out.map((a) => ((a % TAU) + TAU) % TAU).sort((p, q) => p - q), add = [];
  for (let i = 0; i < sorted.length; i++) {
    const a0 = sorted[i], a1 = i + 1 < sorted.length ? sorted[i + 1] : sorted[0] + TAU, span = a1 - a0;
    if (span <= gap) continue;
    const k = Math.ceil(span / gap) - 1;
    for (let j = 1; j <= k; j++) add.push(a0 + (span * j) / (k + 1));
  }
  for (let i = 0; i < add.length; i++) out.push(add[i] > Math.PI ? add[i] - TAU : add[i]);
  return out.map((a) => Math.round(a * 100) / 100);
}
/**
 * How many avenue ends (`main` roads, their bridges too) meet at each point (to the half metre): an avenue end met by
 * no other is where the avenue stops (a side street that meets it there does not carry it on).
 */
const endKey = (x, z) => Math.round(x * 2) * 65536 + Math.round(z * 2);
export function roadEnds(roads) {
  const m = new Map();
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (!r.main) continue;
    for (const k of [endKey(r.ax, r.az), endKey(r.bx, r.bz)]) m.set(k, (m.get(k) || 0) + 1);
  }
  return m;
}
/**
 * Does avenue piece r stop (end e: 0 its a end, 1 its b end) within reach of ring wall b's line (radius R): closer to
 * it than the mouths of a gate (gateDepth), with no avenue piece going on from there? `ends` = roadEnds() of the list.
 */
export function avenueEndsAt(r, e, b, R, ends) {
  const x = e ? r.bx : r.ax, z = e ? r.bz : r.az;
  return Math.abs(Math.hypot(x - b.x, z - b.z) - R) < gateDepth(b.type) - 0.25 && ends.get(endKey(x, z)) === 1;
}
/**
 * An avenue piece of the town plan (`main`, key `s…`) that does not cross ring wall b (radius R) but stops within
 * reach of its line (avenueEndsAt): where it meets the wall {a (angle), x, z (that end), fx, fz (its other end)}, or
 * null. It gets a gate there and is led through it (civ/roads.js gateRoads), so no avenue ends at blank wall.
 */
export function avenueStub(r, b, R, ends) {
  if (!r.main || r.bridge || typeof r.k !== 'string' || r.k[0] !== 's') return null;
  for (let e = 0; e < 2; e++) {
    if (!avenueEndsAt(r, e, b, R, ends)) continue;
    const x = e ? r.bx : r.ax, z = e ? r.bz : r.az;
    return { a: Math.atan2(x - b.x, z - b.z), x, z, fx: e ? r.ax : r.bx, fz: e ? r.az : r.bz };
  }
  return null;
}
/**
 * Fix a ring wall's gates where the roads cross it now (b.data.gates): called when a wall is begun, moved out or raised
 * to a new kind, so its gates (and the stations the renderer starts from gates[0]) stay put while it stands.
 */
export function fixGates(st, b) {
  if (!b.data) return;
  delete b.data.gates;
  b.data.gates = gateAngles(b, st.roads);
  EPOCH++;
}
/** The mouths a road through a gate of this ring passes (m from the centreline, either side): clear of all drawn. */
export function gateDepth(type) {
  const F = footOf(type);
  let m = Math.max(F.wall[0], F.wall[1], F.gate[0], F.gate[1]);   // (F.gate[2] is a reach along the wall)
  if (F.tower) for (const T of F.tower) m = Math.max(m, T[0], T[1]);
  return m + BODY + 1.5;
}

/** Bumped when a wall changes in the middle of a tick (a section broken open or mended, new gates): the model is rebuilt. */
let EPOCH = 0;

// ── breaches ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** A section battered open: w = half its width along the wall (m), hp = the share of the wall's hit points it takes. */
export const BREACH = { palisade: { w: 3.5, hp: 0.25 }, stone_wall: { w: 5, hp: 0.2 }, great_wall: { w: 6.5, hp: 0.15 } };
const breachOf = (type) => BREACH[type] || BREACH.stone_wall;
/**
 * Damage the section of a ring wall at (x, z). b.data.breaches = [{a, w, hp, o}]: a its angle, w its half-width (m),
 * hp what it still holds, o = 1 once it is broken open (a breach: no wall stands there until it is mended whole).
 * The wall's own hit points are the caller's (hurtBuilding). Returns true when this blow broke the section open.
 */
export function wallDamage(b, x, z, amount) {
  const def = BUILDING_BY_ID[b.type];
  if (!def || def.shape !== 'ring' || !(amount > 0) || (b.status !== 'active' && b.status !== 'burning')) return false;
  const R = Math.max(12, b.data.radius || 100), a = Math.atan2(x - b.x, z - b.z), B = breachOf(b.type);
  const list = b.data.breaches || (b.data.breaches = []);
  let e = null;
  for (let i = 0; i < list.length; i++) if (Math.abs(angDiff(list[i].a, a)) * R < list[i].w) { e = list[i]; break; }
  if (!e) {
    if (list.length >= 24) return false;
    e = { a: Math.round(a * 1000) / 1000, w: B.w, hp: Math.round(b.maxHp * B.hp), o: 0 };
    list.push(e);
  }
  if (e.o) return false;
  e.hp = Math.max(0, Math.round((e.hp - amount) * 100) / 100);
  if (e.hp > 0) return false;
  e.o = 1; EPOCH++;
  return true;
}
/** Mend a ring wall's damaged sections by `amount` hit points, the one nearest (x, z) first; a section mended whole closes. */
export function wallMend(b, x, z, amount) {
  const list = b.data && b.data.breaches;
  if (!list || !list.length) return;
  if (b.hp >= b.maxHp) { delete b.data.breaches; EPOCH++; return; }
  const a = Math.atan2(x - b.x, z - b.z), full = Math.round(b.maxHp * breachOf(b.type).hp);
  let bi = 0, bd = Infinity;
  for (let i = 0; i < list.length; i++) { const d = Math.abs(angDiff(list[i].a, a)); if (d < bd) { bd = d; bi = i; } }
  const e = list[bi];
  e.hp = Math.round((e.hp + amount) * 100) / 100;
  if (e.hp >= full) { list.splice(bi, 1); if (!list.length) delete b.data.breaches; EPOCH++; }
}
/** The open breaches of a ring wall: [{a (radians), w (half-width, m)}] — for the renderer to leave a gap there. */
export function openBreaches(b) {
  const list = b.data && b.data.breaches, out = [];
  if (list) for (let i = 0; i < list.length; i++) if (list[i].o) out.push({ a: list[i].a, w: list[i].w });
  return out;
}
/** The nearest damaged section of a ring wall to (x, z), or null: {a, w, hp, o}. */
export function nearestSection(b, x, z) {
  const list = b.data && b.data.breaches;
  if (!list || !list.length) return null;
  const a = Math.atan2(x - b.x, z - b.z);
  let best = null, bd = Infinity;
  for (let i = 0; i < list.length; i++) { const d = Math.abs(angDiff(list[i].a, a)); if (d < bd) { bd = d; best = list[i]; } }
  return best;
}

// ── a creature's blow lands on a ring wall: where (set around the attack, read by hurtBuilding) ─────────────────────
const HIT = new WeakMap();
export function setWallHit(st, id, x, z) { if (id) HIT.set(st, { id, x, z }); else HIT.delete(st); }
export function wallHitFor(st, id) { const h = HIT.get(st); return h && h.id === id ? h : null; }

// ── the model ─────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * The ground the drawn pieces stand on, in metres from the wall's centreline (inward, outward), read off
 * render/structures/walls.js: the curtain with its batter (stone 0.7 m, great 0.35 m on the field side, 0.4 of that on
 * the town side) or the palisade's stakes and rails; the gate's bastions, towers, posts and open leaves (and how far
 * they reach along the wall either side of the gate's centre); the wall towers
 * ([inward, outward, half-width along the wall] by style: stone both styles, great square then round). `pass` is half
 * the clear width between a gate's open leaves less a body (m). A walker's body (BODY) is added on top.
 */
export const FOOT = {
  palisade: { wall: [0.45, 0.3], gate: [2.0, 1.3, 2.2], tower: null, pass: 0.38, every: 0 },
  stone_wall: { wall: [1.78, 2.2], gate: [2.4, 3.2, 6.8], tower: [[2.0, 3.4, 2.7], [2.0, 3.4, 2.7]], pass: 0.7, every: 58 },
  great_wall: { wall: [2.24, 2.45], gate: [3.5, 5.05, 10.0], tower: [[2.7, 4.5, 3.6], [3.5, 5.3, 4.4]], pass: 1.35, every: 46 },
};
const footOf = (type) => FOOT[type] || FOOT.stone_wall;
/** Half a mortal's width: nobody stands closer than this to a drawn face. */
export const BODY = 0.35;
/**
 * How far the masonry of a ring wall of this type reaches either side of its line (m): [inward, outward] — the curtain
 * with its batter, a gate's bastions or towers, the wall towers — whichever reaches furthest, anywhere round the ring.
 */
export function wallReach(type, chain = false) {
  let i = 0, o = 0;
  for (let t = type, guard = 0; t && guard < 6; guard++) {
    const F = footOf(t);
    i = Math.max(i, F.wall[0], F.gate[0]); o = Math.max(o, F.wall[1], F.gate[1]);
    if (F.tower) for (const T of F.tower) { i = Math.max(i, T[0]); o = Math.max(o, T[1]); }
    if (!chain) break;
    const def = BUILDING_BY_ID[t];
    t = def && BUILDING_BY_ID[def.upTo] && BUILDING_BY_ID[def.upTo].shape === 'ring' ? def.upTo : null;
  }
  return [i, o];
}
/** Ground kept clear between a ring wall's masonry and any building's footprint (m): a lane to walk along the wall. */
export const WALL_CLEAR = 2.5;
/**
 * Would a footprint reaching hd metres round (x, z) (its half-diagonal: any turn of it) stand on ring wall w's
 * masonry or within WALL_CLEAR of it? With `site` (a new building is sited: plan.js siteOk), the masonry of the
 * greatest wall this one may be raised to in place (a stone wall's line keeps room for the great wall's towers), and
 * the ground in front of its gates (the road's apron, out to the mouths the roads through it are bent to, gateDepth,
 * and as wide as the gate's flanks) count too. With site = 'gates' (a wall laid out, moved or raised: plan.js
 * wallRadiusFor, council.js clearRing) the aprons of its own gates count, but not the masonry of a wall it may become.
 */
export function onWallLine(w, x, z, hd, site = false) {
  const R = (w.data && w.data.radius) || 0;
  if (!(R > 0)) return false;
  const [ri, ro] = wallReach(w.type, site === true), d = Math.hypot(x - w.x, z - w.z);
  if (d + hd + WALL_CLEAR > R - ri && d - hd - WALL_CLEAR < R + ro) return true;
  if (!site) return false;
  return inApron(w, Array.isArray(w.data.gates) ? w.data.gates : gateAngles(w, null), x, z, hd);
}
/**
 * Would a footprint reaching hd metres round (x, z) stand in front of one of the gates G (angles) of ring wall w: on
 * the road's apron through it, out to past the mouths either side (gateDepth + 1.5 m) and as wide as the gate's
 * flanks and a lane?
 */
export function inApron(w, G, x, z, hd) {
  const R = (w.data && w.data.radius) || 0, d = Math.hypot(x - w.x, z - w.z), dep = gateDepth(w.type) + 1.5;
  if (!(R > 0) || d + hd < R - dep || d - hd > R + dep) return false;
  const a = Math.atan2(x - w.x, z - w.z), along = footOf(w.type).gate[2] + hd + WALL_CLEAR;
  for (let k = 0; k < G.length; k++) if (Math.abs(angDiff(G[k], a)) * R < along) return true;
  return false;
}
/**
 * The face of a ring wall's curtain on one side (-1 town, 1 field), in metres from its centreline, where someone working
 * at the wall stands (the menders, the raiders who batter it): just clear of the masonry.
 */
export function faceOffset(type, side) { return footOf(type).wall[side < 0 ? 0 : 1] + BODY + 0.4; }

/**
 * One ring as the feet know it: {id, b, cx, cz, R, h, N, start, gates, closed (Uint8Array(N): segment i, from station i
 * to i+1: 0 open, 1 curtain, 2 a gate's towers), bi/bo (Float32Array(N): the solid band of segment i reaches from
 * R - bi[i] to R + bo[i]), pass [{a, h}] (gate passages: angle and half-width in radians), runs [[i0, n]] (open
 * stretches), off (the mouths of the openings: R ± off, clear of everything drawn), rlo/rhi (no solid outside these
 * radii), Rp (seen from outside this radius, the band is clear by tangent), ri (inside this radius nothing stands)}.
 */
/**
 * The tallest a palisade's stakes stand (m, with their sharpened points) where f of the palisade is raised: the renderer
 * draws each stake (h ± 0.35) · f high (a ruin's up to 1.2 times that) with a 0.55 m point, none under 0.4 m. A row of
 * stakes whose points reach LOW is a fence, not rubble: the build front of a palisade stops a walker from a third of
 * the stakes' height less than a stone curtain's does.
 */
const stakeTop = (f, ruin) => { const h = f * (WALL_SPEC.palisade.h + 0.35) * (ruin ? 1.2 : 1); return h >= 0.4 ? h + 0.55 : 0; };
function buildModel(st, b, roads) {
  const def = BUILDING_BY_ID[b.type], S = specOf(b.type), F = footOf(b.type), w = st.world, sea = w.seaLevel;
  const R = Math.max(12, (b.data && b.data.radius) || 100), N = Math.max(12, Math.round((TAU * R) / S.seg));
  const ruin = b.status === 'ruin';
  const p = ruin ? 1 : b.status === 'site' ? Math.round(clamp01(b.progress ?? 0) * WALL_STEPS) / WALL_STEPS : 1;
  const gates = gateAngles(b, roads), gh = gateHalf(b.type, R);
  const start = gates.length ? gates[0] + gh : 0, seed = (b.seed | 0) % 1000;
  const br = openBreaches(b);
  // the gates whose towers stand (the renderer raises a gate once the build front has passed it, never in the water):
  // their towers close the whole gate opening but for the passage between the leaves
  const drawn = gates.map((ga) => {
    if (heightAt(w, b.x + Math.sin(ga) * R, b.z + Math.cos(ga) * R) < sea) return false;
    const frac = ((angDiff(ga, start) + TAU) % TAU) / TAU;
    return ruin || p >= 1 || p * 1.12 >= frac + 0.06;
  });
  const f = new Float32Array(N + 1), gate = new Uint8Array(N + 1), wet = new Uint8Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const a = start + (i / N) * TAU;
    let fi = Math.max(0, Math.min(1, (p * 1.12 - i / N) / 0.12));
    if (p >= 1) fi = 1;
    if (ruin) { const n = hash(i * 0.37 + seed) * 0.6 + hash(Math.floor(i / 5) + seed * 3) * 0.6; fi = n < 0.35 ? 0 : Math.min(0.85, n * 0.7); }
    for (let k = 0; k < br.length; k++) if (Math.abs(angDiff(br[k].a, a)) * R < br[k].w) { fi = 0; break; }
    f[i] = fi;
    wet[i] = heightAt(w, b.x + Math.sin(a) * R, b.z + Math.cos(a) * R) < sea ? 1 : 0;
    let g = 0;
    for (let k = 0; k < gates.length; k++) if (Math.abs(angDiff(gates[k], a)) < gh) { g = drawn[k] ? 2 : 1; break; }
    gate[i] = g;
  }
  // a stretch stands where what is drawn of it rises LOW metres or more at either end (lower is rubble to climb)
  // (the curtain of segment i rises from ha[i] at station i to hb[i] at station i+1, in metres: a ramp at a build front
  // or a ruin, where it is low enough to climb at one end and not the other)
  const closed = new Uint8Array(N), bi = new Float32Array(N), bo = new Float32Array(N), pal = b.type === 'palisade';
  const ha = new Float32Array(N), hb = new Float32Array(N);
  let anyClosed = false;
  for (let i = 0; i < N; i++) {
    let c = 0;
    if (gate[i] === 2) c = 2;                                   // the gate's towers (its passage is in ring.pass)
    else if (pal) { if (!gate[i] && !wet[i]) { ha[i] = hb[i] = stakeTop(f[i], ruin); c = ha[i] >= LOW ? 1 : 0; } }
    else if (!gate[i] && !(wet[i] && wet[i + 1])) { ha[i] = f[i] * S.h; hb[i] = (gate[i + 1] ? f[i] : f[i + 1]) * S.h; c = Math.max(ha[i], hb[i]) >= LOW ? 1 : 0; }
    closed[i] = c;
    if (!c) continue;
    anyClosed = true;
    bi[i] = F.wall[0]; bo[i] = F.wall[1];
  }
  // a standing gate's bastions or towers, as far along the wall as they reach (past the gate opening the curtain runs on)
  for (let k = 0; k < gates.length; k++) {
    if (!drawn[k]) continue;
    const ext = (F.gate[2] + BODY) / R, u0 = ((((gates[k] - ext - start) % TAU) + TAU) % TAU) / TAU * N;
    const n = Math.ceil(((2 * ext) / TAU) * N) + 1;
    for (let j = 0; j <= n; j++) {
      const i = (Math.floor(u0) + j) % N;
      if (closed[i]) { bi[i] = Math.max(bi[i], F.gate[0]); bo[i] = Math.max(bo[i], F.gate[1]); }
    }
  }
  // the towers along the curtain (the renderer's count and stations; none at a gate, in the water, on unfinished wall)
  if (F.tower && anyClosed) {
    const nT = Math.max(4, Math.round((TAU * R) / F.every));
    for (let j = 0; j < nT; j++) {
      const i = Math.round(((j + 0.5) / nT) * N) % N, a = start + (i / N) * TAU;
      // a ruin keeps a tower's stump (as the renderer draws it) where the hash spares it and the wall still stands at
      // its station and both neighbours; a standing wall has its towers where it is finished
      if (gate[i] || wet[i]) continue;
      if (ruin ? hash(j + seed) < 0.5 || !(f[i] > 0 && f[(i + N - 1) % N] > 0 && f[(i + 1) % N] > 0) : f[i] < 1) continue;
      if (gates.some((ga) => Math.abs(angDiff(ga, a)) < gh * 2.2)) continue;
      const T = F.tower[b.type === 'great_wall' ? j % 2 : 0];
      for (const s of [(i + N - 1) % N, i]) if (closed[s]) { bi[s] = Math.max(bi[s], T[0]); bo[s] = Math.max(bo[s], T[1]); }
    }
  }
  // the open stretches, as runs of segments (a run may wrap past segment N-1)
  const runs = [];
  let biMax = 0, boMax = 0;
  if (anyClosed) {
    let i0 = 0;
    while (!closed[i0]) i0++;                  // start just after a standing segment
    for (let k = 1; k <= N; k++) {
      const i = (i0 + k) % N;
      if (closed[i]) continue;
      let n = 0;
      while (n < N && !closed[(i + n) % N]) n++;
      runs.push([i, n]);
      k += n - 1;
    }
    for (let i = 0; i < N; i++) if (closed[i]) { if (bi[i] > biMax) biMax = bi[i]; if (bo[i] > boMax) boMax = bo[i]; }
  }
  const off = Math.max(biMax, boMax) + BODY + 1.5;
  // the passages through the standing gates: between the open leaves
  const pass = [], passSeg = new Uint8Array(N);
  for (let k = 0; k < gates.length; k++) if (drawn[k]) {
    pass.push({ a: gates[k], h: F.pass / R });
    // the segments the passage falls in (so the feet look up only that one)
    const u0 = ((((gates[k] - F.pass / R - start) % TAU) + TAU) % TAU) / TAU * N, n = Math.ceil(((2 * F.pass / R) / TAU) * N) + 1;
    for (let j = 0; j <= n; j++) passSeg[(Math.floor(u0) + j) % N] = pass.length;
  }
  return {
    id: b.id, b, cx: b.x, cz: b.z, R, h: def ? def.h : S.h, N, start, gates, closed, ha, hb, bi, bo, runs, pass, passSeg, anyClosed, off,
    rlo: R - biMax - BODY, rhi: R + boMax + BODY, Rp: R + boMax + BODY + 0.25, ri: R - biMax - BODY - 0.35, ro: R + off + 0.5,
    fo: faceOffset(b.type, 1), sig: '',
  };
}

const CACHE = new WeakMap();
const EMPTY = [];
/** Note that the ground changed (civ/index.js 'world:heightChanged'): the shore under the walls is looked at again. */
export function wallsTerrainChanged(st) { const m = CACHE.get(st); if (m) m.sig = ''; }
/**
 * A fingerprint of every road, in order: its ends (to the centimetre), its id and what kind of road it is (laid by
 * someone else, a route, a side street or an avenue), since where and how each crosses a ring decides its gates. A road
 * edited anywhere in the list, not only at its ends, changes it.
 */
export function roadsSig(roads) {
  let h = 0x811c9dc5 ^ roads.length;
  const mix = (v) => { h = Math.imul(h ^ (v | 0), 0x01000193); h ^= h >>> 15; };
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i], k = r.k;
    mix(Math.round(r.ax * 100)); mix(Math.round(r.az * 100)); mix(Math.round(r.bx * 100)); mix(Math.round(r.bz * 100)); mix(r.id);
    mix((typeof k === 'string' ? k.charCodeAt(0) : 1) * 4 + (r.main ? 2 : 0) + (r.bridge ? 1 : 0));
  }
  return `${roads.length}:${h >>> 0}`;
}
/** The ring walls of the world that stop someone somewhere, as of this sim tick. */
export function wallRings(st) {
  let m = CACHE.get(st);
  if (!m) { m = { t: NaN, sig: '', rings: EMPTY, ep: 0 }; CACHE.set(st, m); }
  const t = st.time ? st.time.t : 0;
  if (m.t === t && m.sig && m.ep === EPOCH) return m.rings;
  m.t = t; m.ep = EPOCH;
  const B = st.buildings;
  let sig = '', list = null;
  for (let i = 0; i < B.length; i++) {
    const b = B[i], def = BUILDING_BY_ID[b.type];
    if (!def || def.shape !== 'ring') continue;
    (list || (list = [])).push(b);
    const br = b.data && b.data.breaches, gs = b.data && b.data.gates;
    let bs = 0;
    if (br) for (let k = 0; k < br.length; k++) if (br[k].o) bs += br[k].a * 1000 + k;
    sig += `${b.id},${b.type},${b.status},${b.status === 'site' ? Math.round(clamp01(b.progress ?? 0) * WALL_STEPS) : WALL_STEPS},${(b.data && b.data.radius) || 100},${b.x},${b.z},${b.rot || 0},${b.seed | 0},${bs},${Array.isArray(gs) ? gs.join('/') : '-'};`;
  }
  if (!list) { m.sig = 'none'; m.rings = EMPTY; return EMPTY; }
  const roads = st.roads || EMPTY;
  sig += `|${roadsSig(roads)}|${st.world.seaLevel}|${st.world.heightVersion | 0}`;
  if (sig === m.sig) return m.rings;
  m.sig = sig;
  const rings = [];
  for (let i = 0; i < list.length; i++) { const r = buildModel(st, list[i], roads); if (r.anyClosed) rings.push(r); }
  m.rings = rings;
  return rings;
}
/** The model of one ring wall building (or null when nothing of it stands in anyone's way). */
export function wallRing(st, id) {
  const rings = wallRings(st);
  for (let i = 0; i < rings.length; i++) if (rings[i].id === id) return rings[i];
  return null;
}

// ── geometry ──────────────────────────────────────────────────────────────────────────────────────────────────────
const segAt = (ring, a) => { const u = (((a - ring.start) % TAU) + TAU) % TAU; return Math.min(ring.N - 1, Math.floor((u / TAU) * ring.N)); };
/** Is the curtain at angle a (in segment i) drawn LOW metres high or more? (Along a ramp, the height between stations.) */
const highAt = (ring, i, a) => {
  if (ring.closed[i] !== 1) return true;
  const A = ring.ha[i], B = ring.hb[i];
  if (A >= LOW && B >= LOW) return true;
  const u = ((((a - ring.start) % TAU) + TAU) % TAU) / TAU * ring.N - i;
  return A + (B - A) * Math.min(1, Math.max(0, u)) >= LOW;
};
const angleOf = (ring, x, z) => Math.atan2(x - ring.cx, z - ring.cz);
const sideOf = (ring, x, z) => ((x - ring.cx) ** 2 + (z - ring.cz) ** 2 < ring.R * ring.R ? -1 : 1);
const inPass = (ring, a) => { const P = ring.pass; for (let i = 0; i < P.length; i++) if (Math.abs(angDiff(P[i].a, a)) < P[i].h) return P[i]; return null; };
/** Does a wall stand at this angle of the ring? (A gate's passage is open; the rest of the gate is its towers.) */
export function standsAt(ring, a) { const i = segAt(ring, a); return ring.closed[i] !== 0 && !passAt(ring, i, a) && highAt(ring, i, a); }
/** Is angle a (in segment i) in a gate's passage? */
function passAt(ring, i, a) { const k = ring.passSeg[i]; if (!k) return false; const P = ring.pass[k - 1]; return Math.abs(angDiff(P.a, a)) < P.h; }
/**
 * How deep (m) the point (x, z) is inside something drawn of this ring (a body's width counted), 0 when it is clear:
 * the solid band of a standing segment from R - bi - BODY to R + bo - BODY, gate passages open right through.
 */
export function solidDepth(ring, x, z, margin = 0) {
  const dx = x - ring.cx, dz = z - ring.cz, r2 = dx * dx + dz * dz, rl = ring.rlo - margin, rh = ring.rhi + margin;
  if (r2 <= rl * rl || r2 >= rh * rh) return 0;
  const a = Math.atan2(dx, dz), i = segAt(ring, a);
  if (!ring.closed[i] || passAt(ring, i, a) || !highAt(ring, i, a)) return 0;
  const r = Math.sqrt(r2), lo = ring.R - ring.bi[i] - BODY - margin, hi = ring.R + ring.bo[i] + BODY + margin;
  return r > lo && r < hi ? Math.min(r - lo, hi - r) : 0;
}
/** The way out of the masonry for someone standing in it: the point just clear of the nearer face, straight out. */
function faceOut(ring, x, z) {
  const dx = x - ring.cx, dz = z - ring.cz, r = Math.hypot(dx, dz) || 1, i = segAt(ring, Math.atan2(dx, dz));
  const lo = ring.R - ring.bi[i] - BODY, hi = ring.R + ring.bo[i] + BODY, rt = r - lo < hi - r ? lo - 0.2 : hi + 0.2;
  return { x: ring.cx + (dx / r) * rt, z: ring.cz + (dz / r) * rt };
}

/**
 * Nobody stays inside the masonry: anyone standing where a wall now stands (it rose round a sleeper, a gate's towers
 * went up over a worker, someone was set down on the line) steps out to the nearer face. Cheap: only those within a
 * ring's band are looked at. Called once a tick before the people move (civ/index.js).
 */
export function clearMasonry(st) {
  const rings = wallRings(st);
  if (!rings.length) return;
  const P = st.people;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (!p.alive || p.shape) continue;
    for (let k = 0; k < rings.length; k++) {
      const ring = rings[k], dx = p.x - ring.cx, dz = p.z - ring.cz, r2 = dx * dx + dz * dz;
      if (r2 <= ring.rlo * ring.rlo || r2 >= ring.rhi * ring.rhi || !(solidDepth(ring, p.x, p.z) > 0)) continue;
      const o = faceOut(ring, p.x, p.z);
      p.x = o.x; p.z = o.z;
      break;
    }
  }
}

/** The way ahead is looked at with the masonry this much thicker than the guard on each step holds it to. */
const LOOK = 0.12;
/** Samples along a way through the band (m apart): finer than the thinnest stretch of wall a way can meet (1.4 m). */
const SAMPLE = 0.4;
/**
 * Where along a → a + (dx, dz)·t, t in [0, tmax], the way first runs into something standing of this ring: t, or -1.
 * Only the parts of the way inside the ring's band are looked at (two circles), a sample every SAMPLE metres. A way that
 * starts inside the masonry counts from where it has come out of it (the way out is never blocked by where it starts).
 */
function bandHit(ring, ax, az, dx, dz, tmax, margin = 0) {
  const A = dx * dx + dz * dz;
  if (!(A > 1e-12)) return -1;
  const fx = ax - ring.cx, fz = az - ring.cz, B = 2 * (fx * dx + fz * dz), C = fx * fx + fz * fz, rh = ring.rhi + margin, rl = ring.rlo - margin;
  let d = B * B - 4 * A * (C - rh * rh);
  if (d <= 0) return -1;
  let sq = Math.sqrt(d);
  const u0 = Math.max(0, (-B - sq) / (2 * A)), u1 = Math.min(tmax, (-B + sq) / (2 * A));
  if (!(u1 > u0)) return -1;
  // the part inside the inner circle is clear
  let v0 = Infinity, v1 = -Infinity;
  d = B * B - 4 * A * (C - rl * rl);
  if (d > 0) { sq = Math.sqrt(d); v0 = (-B - sq) / (2 * A); v1 = (-B + sq) / (2 * A); }
  const L = Math.sqrt(A);
  let free = !(u0 <= 0 && solidDepth(ring, ax, az, margin) > 0);
  const whole = v1 <= u0 || v0 >= u1;
  for (let part = 0; part < 2; part++) {
    let s0, s1;
    if (whole) { if (part) break; s0 = u0; s1 = u1; }
    else if (part) { s0 = v1; s1 = u1; } else { s0 = u0; s1 = v0; }
    if (!(s1 > s0) && !(whole && s1 === s0)) continue;
    const n = Math.min(600, Math.max(1, Math.ceil(((s1 - s0) * L) / SAMPLE)));
    for (let k = 0; k <= n; k++) {
      const t = s0 + ((s1 - s0) * k) / n, x = ax + dx * t, z = az + dz * t;
      if (solidDepth(ring, x, z, margin) > 0) { if (free) return t; } else free = true;
    }
  }
  return -1;
}

/**
 * The first place on the way a → b where it runs into a standing stretch, over every ring a body of height `size`
 * cannot step over: {ring, t (0..1 along the way), a (angle)} or null.
 */
const CUT = { ring: null, t: 0, a: 0 };
export function firstCut(rings, ax, az, bx, bz, size = 0, tmax = 1) {
  let best = null, bt = Infinity;
  const dx = bx - ax, dz = bz - az;
  for (let i = 0; i < rings.length; i++) {
    const ring = rings[i];
    if (size > ring.h * 1.5) continue;
    const t = bandHit(ring, ax, az, dx, dz, Math.min(tmax, bt), LOOK);
    if (t >= 0 && t < bt) { bt = t; best = ring; }
  }
  if (!best) return null;
  CUT.ring = best; CUT.t = bt; CUT.a = angleOf(best, ax + dx * bt, az + dz * bt);
  return CUT;
}
/**
 * Would the step a → b run into something standing of a ring wall? (The last guard behind every mortal's step.) From
 * inside the masonry (a wall raised round someone) only a step that brings them nearer its face is allowed.
 */
export function wallBlocks(st, ax, az, bx, bz, size = 0) {
  const rings = wallRings(st);
  for (let i = 0; i < rings.length; i++) {
    const ring = rings[i];
    if (size > ring.h * 1.5) continue;
    const d0 = solidDepth(ring, ax, az);
    if (d0 > 0) { const d1 = solidDepth(ring, bx, bz); if (d1 > 0 && d1 >= d0 - 1e-4) return true; continue; }
    if (bandHit(ring, ax, az, bx - ax, bz - az, 1) >= 0) return true;
  }
  return false;
}
const ringCut = (ring, ax, az, bx, bz) => bandHit(ring, ax, az, bx - ax, bz - az, 1, LOOK) >= 0;
const ROTS = [0.5, -0.5, 1.0, -1.0, 1.5, -1.5].map((a) => [Math.cos(a), Math.sin(a)]);
const SLIDE = { x: 0, z: 0 };
/**
 * A step of `len` along (ux, uz) that the guard refuses (it would graze a tower's corner or a gate's flank the way ahead
 * passed by): the nearest turn of it (up to 1.5 rad either side) that runs clear, as a unit vector {x, z}, or null.
 */
export function slideStep(st, x, z, ux, uz, len, size = 0) {
  for (let k = 0; k < ROTS.length; k++) {
    const c = ROTS[k][0], s = ROTS[k][1], rx = ux * c - uz * s, rz = ux * s + uz * c;
    if (!wallBlocks(st, x, z, x + rx * len, z + rz * len, size)) { SLIDE.x = rx; SLIDE.z = rz; return SLIDE; }
  }
  return null;
}

/** Walking distance between two points on the same side of the ring (round the outside when the line would cut it). */
function sideCost(ring, ax, az, bx, bz, side) {
  const d = Math.hypot(bx - ax, bz - az);
  if (side < 0 || !ringCut(ring, ax, az, bx, bz)) return d;
  const ra = Math.hypot(ax - ring.cx, az - ring.cz), rb = Math.hypot(bx - ring.cx, bz - ring.cz);
  return Math.abs(ra - ring.ro) + Math.abs(rb - ring.ro) + ring.ro * Math.abs(angDiff(angleOf(ring, ax, az), angleOf(ring, bx, bz)));
}
const dryAt = (st, x, z) => heightAt(st.world, x, z) > st.world.seaLevel - 0.3;
/**
 * The best opening for someone at (x, z) on side `se` heading to (gx, gz) on the other side: the angle of the mouth, or
 * null when the ring has none that can be walked to. Each open stretch offers the point of it nearest the crossing (a
 * segment in from its broken ends) or its middle; the cheapest whole way (here → mouth → far mouth → there) wins.
 */
function chooseOpening(st, ring, x, z, gx, gz, se, aCross) {
  let best = null, bc = Infinity;
  const seg = TAU / ring.N, nR = ring.runs.length;
  for (let r = 0; r < nR + ring.pass.length; r++) {
    if (r >= nR) { const pa = ring.pass[r - nR].a; tryOpening(pa); continue; }
    const [i0, n] = ring.runs[r];
    const mid = runAngle(ring, i0, n);
    const cands = [mid];
    if (n >= 4) {
      // the point of a wide opening nearest the crossing, a segment in from either end
      const a0 = ring.start + (i0 + 1) * seg, span = (n - 2) * seg;
      const u = ((aCross - a0) % TAU + TAU) % TAU;
      cands.push(u <= span ? a0 + u : u - span < TAU - u ? a0 + span : a0);
    }
    for (let k = 0; k < cands.length; k++) tryOpening(cands[k]);
  }
  return best;
  function tryOpening(a) {
    const s = Math.sin(a), c = Math.cos(a);
    const m1x = ring.cx + s * (ring.R + se * ring.off), m1z = ring.cz + c * (ring.R + se * ring.off);
    const m2x = ring.cx + s * (ring.R - se * ring.off), m2z = ring.cz + c * (ring.R - se * ring.off);
    const cost = sideCost(ring, x, z, m1x, m1z, se) + 2 * ring.off + sideCost(ring, m2x, m2z, gx, gz, -se);
    if (cost >= bc || !dryAt(st, m1x, m1z) || !dryAt(st, m2x, m2z)) return;
    bc = cost; best = a;
  }
}
/** The angle of the stretch run (centre of segments i0 … i0+n-1). */
const runAngle = (ring, i0, n) => ring.start + ((i0 + n / 2) / ring.N) * TAU;

const OUT = { x: 0, z: 0, rest: 0, blocked: false, end: false };
const at = (ring, a, r) => { OUT.x = ring.cx + Math.sin(a) * r; OUT.z = ring.cz + Math.cos(a) * r; return OUT; };
/**
 * Outside the ring, toward angle aGoal (in direction dir): a goal on the circle ro, as far round as a straight step
 * from here clears the band (the tangents to the circle Rp). Close under the wall, first straight out from it.
 */
function outerLeg(ring, x, z, dir, aGoal) {
  const re = Math.hypot(x - ring.cx, z - ring.cz), ae = angleOf(ring, x, z), ro = ring.ro, Rp = ring.Rp;
  const delta = ((angDiff(aGoal, ae) * dir) % TAU + TAU) % TAU;
  if (re < Rp + 0.05) { at(ring, ae, ro); OUT.rest = ro * delta; return OUT; }
  const phi = Math.min(delta, (Math.acos(Math.min(1, Rp / re)) + Math.acos(Math.min(1, Rp / ro))) * 0.95, 0.9);
  at(ring, ae + dir * phi, ro);
  OUT.rest = ro * (delta - phi);
  return OUT;
}
/**
 * Inside the ring, to the point at angle a, radius r: in from the wall to the circle ri (nothing stands inside it),
 * round on it, then out to the point. (A chord inside the circle ri never leaves it.)
 */
function innerLeg(ring, x, z, a, r) {
  const re = Math.hypot(x - ring.cx, z - ring.cz), ae = angleOf(ring, x, z), ri = ring.ri;
  if (re > ri + 0.3) { at(ring, ae, ri); OUT.rest = ri * Math.abs(angDiff(a, ae)) + Math.max(0, r - ri); return OUT; }
  at(ring, a, Math.min(r, ri));
  OUT.rest = Math.max(0, r - ri);
  return OUT;
}
/** On this side of the ring, the next goal on the way to (tx, tz) that no standing stretch is in the way of. */
function sideLeg(ring, x, z, tx, tz, s) {
  if (!ringCut(ring, x, z, tx, tz)) { OUT.x = tx; OUT.z = tz; OUT.rest = 0; return OUT; }
  const a = angleOf(ring, tx, tz);
  if (s > 0) return outerLeg(ring, x, z, angDiff(a, angleOf(ring, x, z)) >= 0 ? 1 : -1, a);
  return innerLeg(ring, x, z, a, Math.hypot(tx - ring.cx, tz - ring.cz));
}

/** Close enough to a mouth to step through. */
const MOUTH = 1.0;
/**
 * The next goal for a walker at e (x, z) heading for (gx, gz), round the ring walls. `hold` keeps the way chosen
 * (hold.wv = [ring id, mode (1 to the near mouth, 2 through the opening, 3 round the outside), angle (or direction),
 * side, gx, gz]; plain numbers, saved with the walker). Returns null when the way is clear (go straight on), else
 * {x, z, rest (metres still to go beyond it), blocked (no way through: stand), end (this is the goal itself, moved out
 * of the masonry to its face: arrive there)} — a shared object, read it at once.
 * `size` (a creature's height) steps over walls lower than size / 1.5.
 */
export function wallWay(st, e, hold, gx, gz, size = 0) {
  const rings = wallRings(st);
  let wv = hold.wv;
  if (!rings.length) { if (wv) hold.wv = null; return null; }
  OUT.blocked = false; OUT.end = false;
  if (!wv) {
    // the common case: walker and goal both well inside every ring (a chord inside a circle stays inside it)
    let far = true;
    for (let i = 0; i < rings.length && far; i++) {
      const ring = rings[i], rl = ring.rlo - LOOK - 0.05;
      if ((e.x - ring.cx) ** 2 + (e.z - ring.cz) ** 2 >= rl * rl || (gx - ring.cx) ** 2 + (gz - ring.cz) ** 2 >= rl * rl) far = false;
    }
    if (far) return null;
  }
  let end = false;
  for (let i = 0; i < rings.length; i++) {
    const ring = rings[i];
    if (size > ring.h * 1.5) continue;
    // standing in the masonry (the wall rose round them, or they were set down there): out by the nearer face first
    if (solidDepth(ring, e.x, e.z) > 0) {
      const o = faceOut(ring, e.x, e.z);
      OUT.x = o.x; OUT.z = o.z; OUT.rest = Math.hypot(gx - o.x, gz - o.z);
      return OUT;
    }
    // a goal in the masonry (a slot, a spot at the wall) is reached at the face on the walker's own side
    if (solidDepth(ring, gx, gz) > 0) {
      const a = angleOf(ring, gx, gz), i0 = segAt(ring, a), s = sideOf(ring, e.x, e.z);
      const r = s < 0 ? ring.R - ring.bi[i0] - BODY - 0.15 : ring.R + ring.bo[i0] + BODY + 0.15;
      gx = ring.cx + Math.sin(a) * r; gz = ring.cz + Math.cos(a) * r; end = true;
    }
  }
  if (wv && (!Array.isArray(wv) || wv.length < 6 || Math.abs(wv[4] - gx) + Math.abs(wv[5] - gz) > 16)) wv = null;   // a new errand
  else if (wv) { wv[4] = gx; wv[5] = gz; }
  for (let guard = 0; guard < 4; guard++) {
    if (wv) {
      let ring = null;
      for (let i = 0; i < rings.length; i++) if (rings[i].id === wv[0]) { ring = rings[i]; break; }
      if (!ring || size > ring.h * 1.5) { wv = null; continue; }
      const mode = wv[1];
      if (mode === 3) {
        if (sideOf(ring, gx, gz) < 0 || sideOf(ring, e.x, e.z) < 0) { wv = null; continue; }
        outerLeg(ring, e.x, e.z, wv[2], angleOf(ring, gx, gz));
        // round far enough that the goal's bearing is in sight: is the straight way clear now?
        if (OUT.rest < 1e-6 && !firstCut(rings, e.x, e.z, gx, gz, size)) { wv = null; continue; }
        OUT.rest += Math.abs(Math.hypot(gx - ring.cx, gz - ring.cz) - ring.ro);
        hold.wv = wv;
        return OUT;
      }
      const a = wv[2], s = wv[3];
      if (standsAt(ring, a)) { wv = null; continue; }        // the opening was closed (mended, rebuilt)
      const sa = Math.sin(a), ca = Math.cos(a);
      const m1x = ring.cx + sa * (ring.R + s * ring.off), m1z = ring.cz + ca * (ring.R + s * ring.off);
      const m2x = ring.cx + sa * (ring.R - s * ring.off), m2z = ring.cz + ca * (ring.R - s * ring.off);
      const here = sideOf(ring, e.x, e.z);
      if (mode === 1) {
        if (here !== s) { wv = null; continue; }
        if (Math.hypot(m1x - e.x, m1z - e.z) < MOUTH) { wv[1] = 2; continue; }
        const rest = 2 * ring.off + Math.hypot(gx - m2x, gz - m2z);
        sideLeg(ring, e.x, e.z, m1x, m1z, s);
        OUT.rest += rest;
        hold.wv = wv;
        return OUT;
      }
      // mode 2: through, on the line of the opening (first onto it, sideways, then straight on through)
      const re = Math.hypot(e.x - ring.cx, e.z - ring.cz);
      const past = here === -s && Math.abs(re - ring.R) > ring.off - 1.2;
      if (past || Math.hypot(m2x - e.x, m2z - e.z) < MOUTH) { wv = null; continue; }
      const o = angDiff(angleOf(ring, e.x, e.z), a) * re, ps = inPass(ring, a), hp = ps ? ps.h * ring.R : 1;
      let rt = re;
      if (Math.abs(o) <= Math.max(0.1, hp * 0.5)) rt = s > 0 ? Math.max(ring.R - ring.off, re - 1.5) : Math.min(ring.R + ring.off, re + 1.5);
      at(ring, a, rt);
      OUT.rest = Math.abs(rt - (ring.R - s * ring.off)) + Math.hypot(gx - m2x, gz - m2z);
      hold.wv = wv;
      return OUT;
    }
    // a fresh look along the straight way
    const cut = firstCut(rings, e.x, e.z, gx, gz, size);
    if (!cut) break;
    const ring = cut.ring, aCross = cut.a, se = sideOf(ring, e.x, e.z), sg = sideOf(ring, gx, gz);
    if (se !== sg) {
      const a = chooseOpening(st, ring, e.x, e.z, gx, gz, se, aCross);
      if (a === null) { if (hold.wv) hold.wv = null; OUT.x = e.x; OUT.z = e.z; OUT.rest = 0; OUT.blocked = true; return OUT; }
      wv = [ring.id, 1, Math.round(a * 1e4) / 1e4, se, gx, gz];
    } else if (se > 0) {
      wv = [ring.id, 3, angDiff(angleOf(ring, gx, gz), angleOf(ring, e.x, e.z)) >= 0 ? 1 : -1, 1, gx, gz];
    } else {
      // both inside, a tower or a gate's flank in the way along the town face: in, round and out again
      if (hold.wv) hold.wv = null;
      innerLeg(ring, e.x, e.z, angleOf(ring, gx, gz), Math.hypot(gx - ring.cx, gz - ring.cz));
      OUT.rest = Math.hypot(gx - OUT.x, gz - OUT.z);
      return OUT;
    }
  }
  if (hold.wv) hold.wv = null;
  if (end) { OUT.x = gx; OUT.z = gz; OUT.rest = 0; OUT.end = true; return OUT; }
  return null;
}

/** Which side of ring b (building) is (x, z) on: -1 inside, 1 outside. */
export function ringSide(b, x, z) { const R = (b.data && b.data.radius) || 100; return (x - b.x) ** 2 + (z - b.z) ** 2 < R * R ? -1 : 1; }
/** The mouth of the opening at angle a of ring model `ring` on side s (-1 inside, 1 outside). */
export function mouthOf(ring, a, s) { return { x: ring.cx + Math.sin(a) * (ring.R + s * ring.off), z: ring.cz + Math.cos(a) * (ring.R + s * ring.off) }; }
/** The nearest open stretch to angle a, measured along the wall: {a, d (metres)} or null. */
export function nearestOpening(ring, a) {
  let best = null, bd = Infinity;
  for (let r = 0; r < ring.runs.length; r++) {
    const [i0, n] = ring.runs[r], seg = TAU / ring.N, a0 = ring.start + i0 * seg, a1 = a0 + n * seg;
    const u = ((a - a0) % TAU + TAU) % TAU;
    let d, at;
    if (u <= n * seg) { d = 0; at = a; } else { const d0 = TAU - u, d1 = u - n * seg; if (d0 < d1) { d = d0; at = a0 + seg * Math.min(0.5, n / 2); } else { d = d1; at = a1 - seg * Math.min(0.5, n / 2); } }
    if (d * ring.R < bd) { bd = d * ring.R; best = { a: at, d: d * ring.R }; }
  }
  for (let k = 0; k < ring.pass.length; k++) {
    const d = Math.abs(angDiff(ring.pass[k].a, a)) * ring.R;
    if (d < bd) { bd = d; best = { a: ring.pass[k].a, d }; }
  }
  return best;
}
