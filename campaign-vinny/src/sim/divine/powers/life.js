// DIVINE powers — Life: heal, harvest, forest (channel), fertility, inspire, hero, resurrect, golden_age.
// One small handler per power: (c) → {ok, reason?}. PURE JS.
import { heightAt } from '../../world.js';
import { BUILDING_BY_ID } from '../../data/buildings.js';
import { fin } from '../env.js';
import { ok, no, mine, live, isHouse, census, setMod, blessAll } from './common.js';
import { pickPerson } from '../targets.js';

const THINKERS = { scholar: 1, crafter: 1, priest: 1, mage: 1, leader: 1 };

export const LIFE_POWERS = {
  // Healing Light: mend wounds, cure sickness, lift fear
  heal(c) {
    const { E, ops, x, z, r, m } = c;
    let restored = 0, cured = 0, saved = 0, touched = 0;
    for (const p of ops.people(x, z, r, mine)) {
      const before = fin(p.health, 100);
      ops.healPerson(p, 60 * m);
      const gain = Math.max(0, fin(p.health, 100) - before);
      restored += gain;
      if (before < 25 && gain > 0) saved++;
      if (p.sick > 0) { ops.cure(p); if (!(p.sick > 0)) cured++; }
      if (p.burning > 0) { p.burning = 0; saved++; }
      if (gain > 0 || cured) touched++;
      if (p.urge && (p.urge.kind === 'flee' || p.urge.kind === 'cower')) p.urge = null;
    }
    for (const cr of ops.creatures(x, z, r)) if (cr.alive && cr.owner === 'god' && cr.hp < cr.maxHp) { restored += Math.min(100, cr.maxHp - cr.hp) * 0.3; cr.hp = Math.min(cr.maxHp, cr.hp + cr.maxHp * 0.5 * m); }
    ops.sway({ x, z, r }, 3, -30);
    E.spawn('blessing', x, z, { r, dur: 12, power: m, data: { type: 'heal' } });
    E.god.deed('healed', touched); E.god.deed('cured', cured); E.god.deed('saved', saved);
    E.xp('grace', restored * 0.03 + cured * 5 + saved * 5, saved ? 'saved the dying' : 'healed the people', x, z, false);
    c.deed('heal', restored * 0.1 + cured * 5 + saved * 10, true, touched ? ['heal', 'mercy'] : [], r);
    if (!touched && !restored) c.note = ops.people(x, z, r, mine).length ? 'No one here needed healing' : 'There is no one here to heal';
    return ok;
  },

  // Bountiful Harvest: fields ripen at once and stores fill with grain
  harvest(c) {
    const { E, ops, st, x, z, r, m } = c;
    let food = 0, farms = 0, civHere = false;
    for (const b of ops.buildings(x, z, r, live)) {
      if (b.civId !== 0) continue;
      civHere = true;
      const def = BUILDING_BY_ID[b.type];
      if (b.type === 'farm' && b.status === 'active') { const g = fin(b.data.growth); b.data.growth = 1; farms++; food += (30 + 30 * (1 - g)) * m; }
      else if (def && def.cat === 'food' && b.status === 'active') food += 12 * m;
    }
    if (civHere) food += 20 * m;                                        // the store-pits fill of themselves
    const { pop, hungry } = census(c);
    const stock = fin(st.civ.res.food);
    const scarce = pop > 0 && stock < pop * 3;
    // grain heaped on full barns is a small deed: past a season's stores (20 meals a head) the experience thins out
    const plenty = stock / Math.max(40, pop * 20);
    if (food > 0) ops.addResource('food', food);
    // the starving within reach eat at once
    let fed = 0;
    for (const p of ops.people(x, z, r, mine)) if (p.hunger > 50) { if (p.hunger > 70) fed++; p.hunger = Math.max(10, p.hunger - 60); }
    E.spawn('blessing', x, z, { r, dur: 60 * (1 + 0.5 * E.aspect('evergreen')), power: m, data: { type: 'harvest' } });
    E.god.deed('fed', food); if (fed) E.god.deed('saved', fed);
    let xp = food * 0.05 * (scarce ? 3 : 1) * (plenty > 1 ? Math.max(0.1, 1 / plenty) : 1) + fed * 3;
    if (scarce && food > 0) xp += Math.min(150, hungry * 2);
    E.xp('grace', Math.min(320, xp + (civHere ? 0 : 0.3)), scarce && food > 0 ? 'fed the starving' : 'a bountiful harvest', x, z, false);
    c.deed('food', food, true, food > 0 ? ['food', 'mercy'] : [], r);
    if (!civHere && !fed) c.note = 'No fields or stores of theirs here to fill';
    return ok;
  },

  // Sacred Grove: hold to raise a forest from bare ground
  forest(c) {
    const { E, ops, st, x, z, r, m, dt, phase, session: s } = c, w = st.world;
    if (phase === 'start') { s.acc = 0; s.grown = 0; s.thickT = 0; s.deedT = 10; }
    if (dt > 0) {
      const green = E.aspect('evergreen');
      s.acc += 24 * m * (1 + 0.5 * green) * (r / 50) * (r / 50) * dt;
      // a grove is as dense as one tree to every ~55 m²; past that, holding only thickens what stands
      const room = Math.max(0, Math.floor((Math.PI * r * r) / 55) - ops.trees(x, z, r).length);
      const n = Math.min(Math.floor(s.acc), room);
      if (s.acc >= 1) s.acc -= Math.floor(s.acc);
      if (n > 0) {
        const added = ops.growTrees(x, z, r, n);
        if (added > 0) { s.grown += added; E.god.deed('treesGrown', added); E.xp('wonder', added * 0.12, 'raised a forest', x, z, false); }
      }
      s.thickT += dt; s.deedT += dt;
      if (s.thickT > 0.25) {
        // saplings shoot up and burnt snags put out new leaves
        const k = s.thickT * 0.35 * (1 + 0.5 * green) * m; let revived = 0;
        for (const t of ops.trees(x, z, r)) {
          if (t.state === 0 && t.scale < 1) { t.scale = Math.min(1, t.scale + k); ops.touchTrees(); }
          else if (t.state >= 2 && heightAt(w, t.x, t.z) > w.seaLevel && c.rng.chance(0.25)) { t.state = 0; t.scale = Math.max(0.3, t.scale * 0.5); revived++; ops.touchTrees(); }
        }
        if (revived) { E.god.deed('treesGrown', revived); E.xp('wonder', revived * 0.15, 'healed the forest', x, z, false); }
        s.thickT = 0;
      }
      if (s.deedT > 3) { s.deedT = 0; c.deed('grow', s.grown, true, ['sign'], r); }
    }
    return ok;
  },

  // Blessing of the Hearth: homes beneath the hand will soon be loud with children
  fertility(c) {
    const { E, ops, x, z, r, m } = c;
    const houses = ops.buildings(x, z, r, (b) => isHouse(b) && b.status === 'active' && b.civId === 0);
    const before = c.st.hazards.length;
    E.spawn('blessing', x, z, { r, dur: 90, power: m, data: { type: 'fertility' } });
    const fresh = c.st.hazards.length > before;
    E.xp('grace', fresh ? Math.min(60, 0.3 + houses.length * 3) : 0.3, 'blessed the hearths', x, z, false);
    c.deed('child', houses.length * 3, true, houses.length ? ['child'] : [], r);
    if (!houses.length) c.note = 'No homes of theirs here to bless';
    return ok;
  },

  // Whisper of the Muse: scholars, crafters and poets are seized by ideas
  inspire(c) {
    const { E, ops, x, z, r, m } = c;
    let thinkers = 0, halls = 0;
    for (const p of ops.people(x, z, r, mine)) if (THINKERS[p.role]) thinkers++;
    for (const b of ops.buildings(x, z, r, live)) { const d = BUILDING_BY_ID[b.type]; if (d && d.cat === 'knowledge' && b.status === 'active') halls++; }
    if (thinkers) ops.addResource('knowledge', thinkers * 4 * m * ops.learnRate());   // diminishing returns, as for the city's own study
    const before = c.st.hazards.length;
    E.spawn('blessing', x, z, { r, dur: 90, power: m, data: { type: 'inspire' } });
    const fresh = c.st.hazards.length > before;
    E.xp('grace', Math.min(70, 0.3 + thinkers * 1.5 + (fresh ? halls * 3 : 0)), 'whispered to the wise', x, z, false);
    c.deed('inspire', thinkers * 4, true, thinkers ? ['sign'] : [], r);
    if (!thinkers && !halls) c.note = 'No scholars or crafters here to inspire';
    return ok;
  },

  // Anoint a Hero: pour a spark of yourself into one mortal
  hero(c) {
    const { E, ops, st, x, z } = c;
    const p = pickPerson(E, x, z, c.entity, c.m);
    if (!p) return no('Choose a mortal');
    if (p.hero) return no(`${p.name || 'This one'} already carries your spark`);
    p.hero = true; p.health = 100; p.sick = 0; p.fear = 0; p.faith = 100; p.burning = 0;
    if (p.age < 16) p.age = 16;
    p.urge = { kind: 'cheer', until: st.time.t + 10 };
    c.x = p.x; c.z = p.z;
    ops.sway({ x: p.x, z: p.z, r: 120 * c.m }, 6 * c.m, 0);
    if (p.civId === 0) st.civ.stats.hubris = Math.min(100, fin(st.civ.stats.hubris) + 2);
    E.god.deed('heroes');
    E.log(`${p.name || 'A mortal'} has been touched by the god. Great deeds will follow.`, 'divine', p.x, p.z);
    E.xp('wonder', 30, 'anointed a hero', p.x, p.z, false);
    c.deed('sign', 40 * c.m, true, ['sign', 'victory'], 120 * c.m);       // mastery: the anointing is seen further off
    return ok;
  },

  // Breath of Life: call the newly dead back to their bodies
  resurrect(c) {
    const { E, ops, st, x, z, r } = c;
    let raised = 0;
    for (const p of ops.corpses(x, z, r)) {
      if (p.shape === 'stone') continue;
      if (heightAt(st.world, p.x, p.z) < st.world.seaLevel - 1) continue;      // not into the sea that took them
      if (ops.revivePerson(p) && p.alive) { raised++; p.urge = { kind: 'pray', until: st.time.t + 20 }; p.faith = 100; }
    }
    // the breath of life also wakes those turned to stone, trees or beasts in the circle
    let woken = 0;
    for (const p of ops.people(x, z, r, mine)) if (p.shape) { ops.transformPerson(p, null); if (!p.shape) { woken++; p.urge = { kind: 'pray', until: st.time.t + 20 }; } }
    if (woken) { E.god.deed('restored', woken); E.xp('grace', Math.min(300, woken * 5), 'gave back their shape', x, z, false); }
    raised += woken;
    if (raised) {
      ops.sway({ x, z, r: r + 100 }, 12, -10);
      if (raised - woken) { E.god.deed('raised', raised - woken); E.xp('grace', Math.min(450, (raised - woken) * 12), 'called back the dead', x, z, false); }
      const dead = raised - woken;
      if (dead) E.log(dead === 1 ? 'One who was dead draws breath again.' : `${dead} who were dead draw breath again.`, 'divine', x, z);
      if (woken) E.log(woken === 1 ? 'One who was stone draws breath again.' : `${woken} who were stone, or wood, or beast, draw breath again.`, 'divine', x, z);
    } else E.xp('grace', 0.3, 'breathed on empty ground', x, z, false);
    c.deed('resurrect', raised * 30, true, raised ? ['mercy', 'heal', 'sign'] : [], r + 100);
    return ok;
  },

  // Golden Age: for a year no sickness takes hold (save the god's own), no crop fails and every hand is skilled
  golden_age(c) {
    const { E, ops, st, m } = c, YEAR = 960;
    const fresh = setMod(c, 'golden', { work: 1.5, health: 2, farm: 1.5, knowledge: 1.5, births: 1.3, hunger: 0.8, sickness: 0 }, YEAR * m);
    let cured = 0;
    for (const p of st.people) { if (!mine(p)) continue; if (p.sick > 0) { ops.cure(p); cured++; } if (p.health < 100) ops.healPerson(p, 100); }
    for (const b of st.buildings) if (b.type === 'farm' && b.civId === 0 && b.status === 'active' && b.data) b.data.growth = 1;
    blessAll(c, YEAR * m);
    for (const h of st.hazards) if ((h.kind === 'miasma' || h.kind === 'curse') && !h.data.doom) E.expire(h);
    ops.sway(null, 15, -20);
    const { pop } = census(c);
    if (fresh) { E.god.deed('goldenAges'); E.log('A Golden Age begins. For a year no sickness will take hold, no crop will fail, and every hand is skilled.', 'divine'); }
    E.xp('grace', fresh ? 150 + pop * 0.6 + cured * 4 : 1 + cured * 4, 'a golden age', c.x, c.z, false);
    c.deed('bless', 300, true, ['heal', 'food', 'sign', 'calm'], 0);
    return ok;
  },
};
