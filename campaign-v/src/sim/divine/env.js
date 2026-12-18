// DIVINE — the shared environment handed to every power handler and hazard kind.
//
// It bundles the compat ops with the god's bookkeeping, so that EVERY way the god can hurt or help the world goes
// through one set of helpers that (a) respect the Aegis, (b) respect the Mercy aspect, (c) measure what really happened
// and (d) turn that into experience and lifetime deed counters. Power and hazard code never mutates mortals directly.
//
// Extra events emitted here: 'world:fertilityChanged' {x0,z0,x1,z1} (soil richness edited in that world rect).
// PURE JS. Deterministic (sim.rng only).
import { heightAt, sculpt as sculptWorld, WORLD } from '../world.js';
import { POWER_BY_ID } from '../data/powers.js';
import { BUILDING_BY_ID } from '../data/buildings.js';
import { FAUNA_BY_ID, CREATURE_BY_ID } from '../data/creatures.js';
import { minSwimDepth } from '../beasts/traits.js';
import { createOps } from './compat.js';
import { createGod } from './god.js';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const fin = (v, d = 0) => (typeof v === 'number' && v === v && v !== Infinity && v !== -Infinity ? v : d);
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const EDGE = WORLD.HALF - 12;
/** A city this large or larger gives a death its full weight in XP (see peopleWeight). */
export const KILL_FULL_POP = 50;
const G = WORLD.GRID, C = WORLD.CELL, HALF = WORLD.HALF;
/** Water depth (m) a fish shoal lives in: the band worldgen scatters them in (civ/worldgen.js). */
const FISH_DEPTH_MIN = 3, FISH_DEPTH_MAX = 32;

/** @param {import('../sim.js').Simulation} sim */
export function createEnv(sim) {
  const ops = createOps(sim);
  const E = {
    sim, ops,
    /** power id whose effects are being applied right now (a cast, or a hazard that came from one) */
    acting: null,
    /** false while a hazard that did not come from the god (creature, titan, world) is being stepped: no XP, byGod=false */
    byGod: true,
    /** true while a world-ender acts: the Aegis and Mercy no longer hold */
    doom: false,
    /** live aegis hazards (rebuilt by the hazard engine) */
    aegis: [],
    /** set by the hazard engine */
    spawn: null, expire: null, remove: null,
    get state() { return sim.state; },
    get rng() { return sim.rng; },
    get t() { return sim.state.time.t; },
    emit(type, payload) { sim.events.emit(type, payload); },
  };
  // Lifetime deed counters are the god's record of the god's own works: what a wildfire, a monster's quake or the
  // Titan's tread destroys is never written there (protection and mercy are the god's doing whatever the threat was).
  const core = createGod(sim, E), OWN_WHATEVER_THE_SOURCE = { shielded: 1, spared: 1 };
  const god = E.god = { ...core, deed(key, n) { if (E.byGod || OWN_WHATEVER_THE_SOURCE[key]) core.deed(key, n); } };
  E.aspect = god.aspect;

  // ── experience: queued per (track, reason) and flushed once per cast / hazard tick ──────────────
  const pending = new Map();
  /** Queue XP for the god (ignored for effects that are not the god's doing). */
  E.xp = (track, amount, reason, x, z, kill) => {
    if (!E.byGod || !(amount > 0)) return;
    const key = track + '|' + reason;
    let e = pending.get(key);
    if (!e) { e = { track, reason, amount: 0, x, z, kill: kill === 'ruin' ? 'ruin' : !!kill }; pending.set(key, e); }
    e.amount += amount; e.x = x; e.z = z;
  };
  E.flushXp = () => {
    if (!pending.size) return;
    for (const e of pending.values()) god.award(e.track, e.amount, e.reason, e.x, e.z, { kill: e.kill === true, ruin: e.kill === 'ruin', prayer: false });
    pending.clear();
  };
  /** The XP track the acting power feeds. */
  E.track = () => { const d = E.acting ? POWER_BY_ID[E.acting] : null; return d ? d.align : 'wrath'; };
  /** Start / finish applying effects on behalf of a power (finish flushes XP while the affinity still applies). */
  E.begin = (powerId, byGod = true, doom = false) => { E.acting = powerId || null; E.byGod = byGod; E.doom = doom; };
  E.done = () => { E.flushXp(); E.acting = null; E.byGod = true; E.doom = false; };

  // ── protection ───────────────────────────────────────────────────────────────────────────────────
  E.isProtected = (x, z) => {
    const A = E.aegis;
    for (let i = 0; i < A.length; i++) { const h = A[i], dx = x - h.x, dz = z - h.z; if (dx * dx + dz * dz <= h.r * h.r) return true; }
    return false;
  };
  const shielded = (x, z) => {
    if (E.doom || !E.aegis.length || !E.isProtected(x, z)) return false;
    god.deed('shielded');
    return true;
  };
  /** Ground under a benevolent aura (Mercy spares the dying there). */
  E.isBlessed = (x, z) => {
    const H = sim.state.hazards;
    for (let i = 0; i < H.length; i++) {
      const h = H[i];
      if (h.kind !== 'blessing' && h.kind !== 'spring' && h.kind !== 'aegis' && !(h.kind === 'sunbeam' && h.data.variant !== 'burn')) continue;
      const dx = x - h.x, dz = z - h.z;
      if (dx * dx + dz * dz <= h.r * h.r) return true;
    }
    return false;
  };

  // ── mortals ──────────────────────────────────────────────────────────────────────────────────────
  let ownKills = 0;                      // > 0 while one of the helpers below is doing the killing (see E.creditKill)
  function creditKill(p, hostile) {
    god.deed('slain');
    if (hostile) {
      god.deed('hostilesSlain');
      E.xp(E.track(), 3, 'raiders slain', p.x, p.z, true);
      E.xp('grace', 4, 'defended the people', p.x, p.z, false);
    } else E.xp(E.track(), (p.hero ? 25 : 4) * peopleWeight(p), 'mortals slain', p.x, p.z, true);
  }
  // A life weighs in the god's ledger by what it was to its people: wiping out a tribe of sixteen is a smaller deed
  // than humbling a city of hundreds, so a death counts less while the people it belonged to is small.
  let popT = -1, popN = 0, popS = null;
  function peopleWeight(p) {
    if (p.civId !== 0) return 1;
    const st = sim.state;
    if (popT !== st.time.t || popS !== st) {
      popT = st.time.t; popS = st; popN = 0;
      const P = st.people;
      for (let i = 0; i < P.length; i++) if (P[i].alive && P[i].civId === 0) popN++;
    }
    return clamp((popN + 1) / KILL_FULL_POP, 0.3, 1);
  }
  /** Hurt a mortal. Returns true if they died of it. */
  E.hurt = (p, amount, cause) => {
    if (!p || !p.alive || !(amount > 0)) return false;
    if (p.civId === 0 && shielded(p.x, p.z)) return false;
    if (!E.doom && p.civId === 0 && amount >= fin(p.health, 100) && god.aspect('mercy') > 0 && E.isBlessed(p.x, p.z)) {
      p.health = Math.min(fin(p.health, 100), 6); god.deed('spared');
      return false;
    }
    const foe = p.civId !== 0 && ops.isHostile(p);
    ownKills++;
    try { ops.damagePerson(p, amount, cause, E.byGod); } finally { ownKills--; }
    if (p.alive) return false;
    creditKill(p, foe);
    return true;
  };
  /** Kill a mortal outright (the Aegis still protects its own). Returns true if they died. */
  E.slay = (p, cause) => {
    if (!p || !p.alive) return false;
    if (p.civId === 0 && shielded(p.x, p.z)) return false;
    const foe = p.civId !== 0 && ops.isHostile(p);
    ownKills++;
    try { ops.killPerson(p, cause, E.byGod); } finally { ownKills--; }
    if (p.alive) return false;
    creditKill(p, foe);
    return true;
  };
  /**
   * A mortal died by the god's hand through ANOTHER module (the weather's bolt, a possessed beast, an animal form):
   * the deed still counts. Deaths dealt by the helpers above are already counted and are ignored here.
   */
  E.creditKill = (p) => {
    if (ownKills > 0 || !p) return;
    const acting = E.acting;
    creditKill(p, p.civId !== 0 && (p.role === 'raider' || p.role === 'soldier'));
    if (acting === null) E.flushXp();
  };
  /** Send everyone in the circle running from its centre, with a jolt of fear. Returns how many ran. */
  E.scare = (x, z, r, seconds, fear) => {
    const t = E.t, list = ops.people(x, z, r);
    let n = 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p.alive || p.shape === 'stone' || p.shape === 'tree') continue;
      if (p.civId === 0 && E.isProtected(p.x, p.z)) continue;
      p.urge = { kind: 'flee', until: t + seconds, x, z };
      if (p.civId !== 0) p.fear = clamp(fin(p.fear) + fear, 0, 100);
      n++;
    }
    // a cast of the god's announces a deed, and the witnesses' fear follows from that (see ops.sway); the fear of a
    // monster's quake or a wildfire has no deed behind it and is applied here
    if (fear) { if (E.byGod && E.acting) ops.sway({ x, z, r }, 0, fear); else ops.adjustFaith({ x, z, r }, 0, fear); }
    return n;
  };

  // ── buildings ────────────────────────────────────────────────────────────────────────────────────
  const fallen = (b) => b.status === 'ruin' || fin(b.hp) <= 0;
  function creditRaze(b) {
    const def = BUILDING_BY_ID[b.type];
    if (!def || b.type === 'ruin') return;
    god.deed('razed');
    E.xp(E.track(), (2 + Math.sqrt(fin(b.maxHp, def.hp)) * 0.5) * clamp(fin(b.progress, 1), 0.2, 1), 'buildings razed', b.x, b.z, 'ruin');
  }
  /** Damage a building. Returns true if it fell. */
  E.wreck = (b, amount, cause) => {
    if (!b || fallen(b) || !(amount > 0)) return false;
    if (b.civId === 0 && shielded(b.x, b.z)) return false;
    ops.damageBuilding(b, amount, cause, E.byGod);
    if (!fallen(b)) return false;
    creditRaze(b);
    return true;
  };
  E.raze = (b, cause) => {
    if (!b || fallen(b)) return false;
    if (b.civId === 0 && shielded(b.x, b.z)) return false;
    ops.destroyBuilding(b, cause, E.byGod);
    if (!fallen(b)) return false;
    creditRaze(b);
    return true;
  };
  E.ignite = (b, intensity) => {
    if (!b || fallen(b)) return false;
    if (b.civId === 0 && shielded(b.x, b.z)) return false;
    const was = b.status === 'burning';
    ops.igniteBuilding(b, intensity);
    if (!was && b.status === 'burning') { god.deed('burned'); if (b.type === 'farm' && b.data) b.data.growth = 0; }
    return true;
  };

  // ── creatures and animals ────────────────────────────────────────────────────────────────────────
  function creditCreature(c) {
    if (c.owner === 'god') { E.xp(E.track(), 1, 'creature unmade', c.x, c.z, true); return; }
    const worth = Math.sqrt(Math.max(1, fin(c.maxHp, 100))) * 2;
    god.deed('monstersSlain');
    // the creature module itself rewards the god for casting the Titan down (one reward for one deed)
    if (c.type === 'titan' && sim.api.killCreature) return;
    if (c.stance === 'ravage' || c.owner === 'titan') { E.xp(E.track(), worth * 0.5, 'monster slain', c.x, c.z, true); E.xp('grace', worth * 0.5, 'monster slain', c.x, c.z, true); }
    else E.xp(E.track(), worth, 'monster slain', c.x, c.z, true);
  }
  const guardian = (c) => c.owner === 'god' && c.stance !== 'ravage';
  /** Damage a creature. Returns true if it died. */
  E.maul = (c, amount, cause) => {
    if (!c || !c.alive || !(amount > 0)) return false;
    if (guardian(c) && shielded(c.x, c.z)) return false;
    ops.damageCreature(c, amount, cause, E.byGod);
    if (c.alive) return false;
    creditCreature(c);
    return true;
  };
  E.cull = (f, cause) => {
    if (!f || !f.alive) return false;
    if (shielded(f.x, f.z)) return false;
    ops.killFauna(f, cause);
    if (f.alive) return false;
    const fd = FAUNA_BY_ID[f.type];
    E.xp(E.track(), fd && fd.predator ? 1.5 : 0.4, 'beasts slain', f.x, f.z, true);
    return true;
  };

  // ── forest ───────────────────────────────────────────────────────────────────────────────────────
  /** Set living trees alight with a per-tree chance. Returns the number ignited. */
  E.burnTrees = (x, z, r, chance) => {
    const list = ops.trees(x, z, r), rng = sim.rng;
    let n = 0;
    for (let i = 0; i < list.length; i++) { const t = list[i]; if (t.state === 0 && (chance >= 1 || rng.next() < chance) && !shielded(t.x, t.z)) { ops.igniteTree(t); n++; } }
    if (n) { E.xp(E.track(), n * 0.1, 'forest burned', x, z, false); god.deed('treesBurned', n); }
    return n;
  };
  /** Kill (snag) or uproot (remove) trees with a per-tree chance. Returns the number felled. */
  E.fellTrees = (x, z, r, chance, uproot) => {
    const list = ops.trees(x, z, r), rng = sim.rng;
    let n = 0, gone = null;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t.state >= 2 && !uproot) continue;
      if (!(chance >= 1 || rng.next() < chance) || shielded(t.x, t.z)) continue;
      if (t.state < 2) n++;
      if (uproot) (gone || (gone = [])).push(t); else ops.killTree(t);
    }
    if (gone) ops.removeTrees(gone);
    if (n) { E.xp(E.track(), n * 0.08, 'forest laid waste', x, z, false); god.deed('treesFelled', n); }
    return n;
  };

  // ── land ─────────────────────────────────────────────────────────────────────────────────────────
  const sculptHp = [];
  /** world.sculpt + the 'world:heightChanged' event. Returns the dirty rect or null. */
  E.sculpt = (x, z, r, mode, amount, target) => {
    if (!(r > 0) || amount !== amount) return null;
    // a wrathful power cannot break ground under the Aegis (deliberate terraforming and the world's end still can)
    if (!E.doom && E.aegis.length && E.acting && POWER_BY_ID[E.acting] && POWER_BY_ID[E.acting].align === 'wrath' && E.isProtected(x, z)) return null;
    // the civ core topples buildings whose ground moves (on 'world:heightChanged'): what falls to the god's sculpting is the god's deed
    const stood = E.byGod && E.acting ? ops.buildings(x, z, r + 12, (b) => !fallen(b)) : null;
    // ground that can sink: what stands on it is measured first (roads and wall lines by the civ core, mortals here)
    const lowers = mode !== 'raise' && mode !== 'volcano', w = sim.state.world;
    const snap = lowers && sim.api.groundSnapshot ? sim.api.groundSnapshot(x, z, r) : null;
    let feet = null;
    if (lowers) {
      const ps = ops.people(x, z, r);
      for (let i = 0; i < ps.length; i++) if (ps[i].alive) (feet || (feet = [])).push(ps[i], heightAt(w, ps[i].x, ps[i].z));
    }
    let hp0 = null;
    if (stood) { hp0 = sculptHp; hp0.length = 0; for (let i = 0; i < stood.length; i++) hp0.push(fin(stood[i].hp)); }
    const rect = sculptWorld(w, x, z, r, mode, amount, target);
    // the god's own hand moved this ground: what it cracks or topples is the god's deed (the civ core reads rect.byGod)
    if (rect) { rect.byGod = !!(E.byGod && E.acting); E.emit('world:heightChanged', rect); }
    if (stood) {
      let harm = 0;
      for (let i = 0; i < stood.length; i++) {
        const b = stood[i];
        if (fallen(b)) creditRaze(b);
        if (b.civId === 0 && BUILDING_BY_ID[b.type]) harm += Math.max(0, hp0[i] - fin(b.hp)) / Math.max(1, fin(b.maxHp, 100));
      }
      // homes cracked or brought down under the people's feet: they feel it as harm, not as a wonder of the land
      if (harm > 0.01) E.deed('ruin', x, z, r + 60, harm * 20, false);
    }
    if (rect && snap) { const got = sim.api.groundSettle(snap); for (let i = 0; i < got.walls.length; i++) E.raze(got.walls[i], 'earth'); }
    if (rect && feet) fallInto(feet, w);
    return rect;
  };
  /**
   * Mortals whose ground drops from under them fall. The drop is added up over the strokes of one quick heave
   * (p.fallD metres since p.fallT; a pause of FALL_WINDOW seconds starts a new count), so ground lowered slowly is
   * ridden down while ground torn away (a chasm, a deep brush stroke) throws them: FALL_DEATH metres kills (into
   * Tartarus the body is lost too), FALL_HURT wounds. The death is the god's when the stroke is (E.slay credits it).
   */
  const FALL_HURT = 3, FALL_DEATH = 7, FALL_WINDOW = 1;
  function fallInto(feet, w) {
    const pit = E.acting === 'tartarus', t = E.t;
    for (let i = 0; i < feet.length; i += 2) {
      const p = feet[i], step = feet[i + 1] - heightAt(w, p.x, p.z);
      if (!p.alive || !(step > 0.05) || p.shape === 'tree') continue;
      const drop = (t - fin(p.fallT, -1e9) <= FALL_WINDOW ? fin(p.fallD) : 0) + step;
      p.fallD = drop; p.fallT = t;
      if (drop < FALL_HURT) continue;
      if (drop >= FALL_DEATH) { if (E.slay(p, pit ? 'tartarus' : 'fall') && pit) { p.lost = true; p.deadT = t - 1e6; } }
      else if (drop - step < FALL_HURT) E.hurt(p, (drop - FALL_HURT + 1) * 18, 'fall');   // wounded once per heave
    }
  }
  /**
   * After the land moved: buildings ride the new ground (and fall if it sank beneath the sea), drowned trees die,
   * the sea floor loses its soil and new land gets a thin one (not when `bare`: fresh volcanic rock stays barren).
   */
  E.settle = (x, z, r, bare = false) => {
    const st = sim.state, w = st.world, sea = w.seaLevel;
    const bs = ops.buildings(x, z, r + 12);
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i], def = BUILDING_BY_ID[b.type];
      if (def && (def.shape === 'ring' || def.shape === 'linear')) continue;
      const ny = heightAt(w, b.x, b.z);
      if (Math.abs(ny - fin(b.y)) > 0.05) b.y = ny;
      if (ny < sea - 1.2 && !fallen(b)) E.raze(b, 'drowned');
    }
    const ts = ops.trees(x, z, r + 4);
    let gone = null;
    for (let i = 0; i < ts.length; i++) { const t = ts[i]; if (heightAt(w, t.x, t.z) < sea - 0.6) (gone || (gone = [])).push(t); }
    if (gone) ops.removeTrees(gone);
    let dirty = false;
    E.cells(x, z, r, (i) => {
      const h = w.height[i], f = w.fertility[i];
      if (h <= sea && f > 0) { w.fertility[i] = 0; dirty = true; }
      else if (!bare && h > sea + 1.5 && h < sea + 80 && f < 0.12) { w.fertility[i] = 0.2; dirty = true; }
    });
    if (dirty) E.fertilityChanged(x, z, r);
  };
  /**
   * Sea life the land rose under (a volcano born in the sea) is not left inside it: a fish shoal on what is now dry or
   * barely wet ground moves to the nearest water deep enough for it (or is gone), and a swimming creature stranded in
   * shallows it cannot swim is carried to the nearest deep water (or, with none near, dies in the eruption).
   * Deterministic: no RNG. Only the volcano calls it (the god's brushes leave sea life as they always have).
   */
  E.rehomeSeaLife = (x, z, r) => {
    const w = sim.state.world, sea = w.seaLevel, nodes = w.nodes;
    let moved = false;
    if (nodes) {
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        if (n.kind !== 'fish' || (n.x - x) * (n.x - x) + (n.z - z) * (n.z - z) > r * r) continue;
        if (heightAt(w, n.x, n.z) <= sea - FISH_DEPTH_MIN) continue;
        const s = nearestWater(w, n.x, n.z, FISH_DEPTH_MIN, FISH_DEPTH_MAX, r + 260);
        if (s) { n.x = s.x; n.z = s.z; } else nodes.splice(i, 1);
        moved = true;
      }
    }
    if (moved) E.emit('world:nodesChanged', {});
    const cs = ops.creatures(x, z, r);
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i], def = CREATURE_BY_ID[c.type];
      if (!c.alive || !def || def.loco !== 'swim') continue;
      const need = minSwimDepth(c, def);
      if (sea - heightAt(w, c.x, c.z) >= need) continue;
      const s = nearestWater(w, c.x, c.z, need + 1, Infinity, r + 600);
      if (s) { c.x = s.x; c.z = s.z; if (c.tx !== undefined) { c.tx = s.x; c.tz = s.z; } c.y = Math.min(fin(c.y, sea), sea); }
      else E.maul(c, 1e6, 'eruption');
    }
  };
  /** The nearest point (spiral search, 16 m rings) whose water depth lies in [dmin, dmax], or null within maxR. */
  function nearestWater(w, x, z, dmin, dmax, maxR) {
    const sea = w.seaLevel;
    for (let rr = 16; rr <= maxR; rr += 16) {
      const n = Math.max(8, Math.floor((Math.PI * 2 * rr) / 16));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, px = x + Math.sin(a) * rr, pz = z + Math.cos(a) * rr;
        if (px < -EDGE || px > EDGE || pz < -EDGE || pz > EDGE) continue;
        const dep = sea - heightAt(w, px, pz);
        if (dep >= dmin && dep <= dmax) return { x: px, z: pz };
      }
    }
    return null;
  }
  /** Visit every heightfield vertex within r of (x,z): fn(index, weight 1 centre → 0 rim, d 0..1). */
  E.cells = (x, z, r, fn) => {
    const cx = (x + HALF) / C, cz = (z + HALF) / C, rr = r / C;
    const x0 = Math.max(0, Math.floor(cx - rr)), x1 = Math.min(G - 1, Math.ceil(cx + rr));
    const z0 = Math.max(0, Math.floor(cz - rr)), z1 = Math.min(G - 1, Math.ceil(cz + rr));
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const d = Math.hypot(ix - cx, iz - cz) / rr;
      if (d < 1) fn(iz * G + ix, (1 - d * d) * (1 - d * d), d);
    }
  };
  /** Like cells, for harm done to the soil: vertices under an Aegis are passed over (unless a world-ender acts). */
  E.blight = (x, z, r, fn) => {
    if (E.doom || !E.aegis.length) { E.cells(x, z, r, fn); return; }
    E.cells(x, z, r, (i, wt, d) => { if (!E.isProtected((i % G) * C - HALF, Math.floor(i / G) * C - HALF)) fn(i, wt, d); });
  };
  E.fertilityChanged = (x, z, r) => E.emit('world:fertilityChanged', { x0: x - r, z0: z - r, x1: x + r, z1: z + r });
  /** Enrich (delta > 0) or sour (delta < 0) the soil of the land in a circle. Returns the summed absolute change. */
  E.enrich = (x, z, r, delta, cap = 1) => {
    const w = sim.state.world, sea = w.seaLevel;
    let sum = 0;
    E.cells(x, z, r, (i, wt) => {
      if (w.height[i] <= sea) return;
      const f = w.fertility[i];
      const nf = delta >= 0 ? Math.max(f, Math.min(cap, f + delta * (0.35 + 0.65 * wt))) : Math.max(0, f + delta * (0.35 + 0.65 * wt));
      if (nf !== f) { w.fertility[i] = nf; sum += Math.abs(nf - f); }
    });
    if (sum > 0.01) E.fertilityChanged(x, z, r);
    return sum;
  };

  // ── announcements ────────────────────────────────────────────────────────────────────────────────
  E.ground = (x, z) => { const w = sim.state.world; return Math.max(heightAt(w, x, z), w.seaLevel); };
  E.impact = (kind, x, z, r) => E.emit('impact', { kind, x, y: E.ground(x, z), z, r });
  /**
   * Tell the world what the god just did to (or in sight of) mortals.
   * type: short verb · amount: rough size of the effect · good: benevolent? · answers: prayer kinds this could answer.
   * r = 0 means "everywhere" (the global powers). Types in use (the living world keys its reactions on them):
   *   heal food water rain clear bless sign resurrect hearth child inspire grow create protect banish
   *   shape creature summon fury fog storm snow wolves
   *   smite fire quake flood wave maelstrom meteor eruption plague terror transform ruin doom
   */
  E.deed = (type, x, z, r, amount, good, answers) => E.emit('deed', { type, x, z, r, amount: fin(amount), powerId: E.acting, good: good == null ? null : !!good, answers: answers || [] });
  E.log = (text, kind, x, z) => ops.log(text, kind, x, z);
  return E;
}
