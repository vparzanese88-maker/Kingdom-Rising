// BEASTS — the elder endurance of the Titan of the finale (data.trial, set by the story when the mountain opens).
//
// The god's power is unlimited, and nothing here limits the god: no power tires, none runs dry, and nothing in here is
// measured by the clock — there is no "so much a day", nothing a god must wait out. The Titan is hard to fell because of
// WHAT it is, and how the god fights it decides how fast it falls:
//   · Mountain-strong  sixty thousand hit points (data/creatures.js): a lesser monster's death a hundred times over.
//   · Elder hide       it hardens against whatever keeps hurting it: each kind of harm (bolts, fire, the earth, the sea,
//                      the wind, death, beasts) is blunted by how much of that kind it has taken (data.hab, a share of
//                      its strength): after HAB_K of it, that kind tells half as much, then a third … Harm of OTHER kinds
//                      wears that hardening off again (each VARIETY of its strength taken another way strips e⁻¹ of it).
//                      Thunderbolts have broken Titans before: they start at BOLT_RESIST; the pit of Tartarus, its old
//                      prison, at PIT_RESIST. A god who varies the attack
//                      keeps it bleeding at full rate; one who repeats a single blow bleeds it slower and slower.
//                      Mortal arms are too small to teach it anything.
//   · No single blow   past BLOW of its strength, one blow's harm tells only logarithmically: the pit of Tartarus
//                      opening under it hurts it terribly, but does not end it at a stroke.
//   · Staggered        a heavy blow of the god's (≥ STAGGER of its strength, before all of this) staggers it: for STAGGER_S
//                      seconds it walks at STAGGER_SPEED (it holds its ground) and throws nothing. A god who keeps
//                      striking holds it where it stands, out of the city. (It never stops it turning back: data.leave.)
//   · Its share        like every monster of the world it breaks at most a share of the city a day, and in all
//                      (rampage.js); glutted, or left alone in the ruins for days, it goes back to its mountain (story/titan.js).
//   · Three phases     a blow that would carry it past two thirds or one third of its strength stops at the line; there
//                      it girds itself in the mountain's stone, an armour of GIRD_HP of its strength that must be broken
//                      before the flesh is reached again (blows on the stone are not blunted by the hide). In the last
//                      third it throws twice as often.
//   · The word         banish and possession take it only once it is worn down to WORD_HP of its strength (a state, not
//                      a wait: the refusal says how far there is to go).
// Story blows ('divine': the omens' scripted strikes) are the tale's own and pass untouched.
//
// Creature data used: trial (bool), hab {family: share of maxHp}, phase (1..3), girdHp (stone armour left, hp),
// staggerUntil, godT (sim time the god last struck it: the story lets a Titan no one is fighting turn back), taken {family: hp}.
// Events: 'log' via ops; 'creature:roar' {c} at each new phase. PURE JS, deterministic (no randomness at all).
import * as ops from './compat.js';

export const DAY_S = 120;
const STAGGER = 0.015, STAGGER_S = 5;
export const STAGGER_SPEED = 0;     // reeling, it holds its ground: a god who keeps striking holds it where it stands
export const HAB_K = 0.015;         // a kind of harm that has taken this share of its strength tells half as much
export const VARIETY = 0.1;         // each share this large taken another way strips e⁻¹ of every other kind's hardening
export const BLOW = 0.015;          // no single blow cuts much deeper than this share of a mountain: past it, harm tells
                                    //   logarithmically (twice BLOW's worth of harm past it adds BLOW × ln 3, and so on)
export const BOLT_RESIST = 0.6;     // thunderbolts: it has borne them before
export const PIT_RESIST = 0.6;      // the pit of Tartarus: it was chained down there for an age, and climbs out again
export const GIRD_HP = 0.06;        // the stone armour it girds at each line, as a share of its strength
export const WORD_HP = 0.25;        // banish / possession take it only at or below this share of its strength
const PHASE_AT = [1, 0.66, 0.33];

const FAMILY = {
  lightning: 'bolt', masterbolt: 'bolt', judgement: 'bolt',
  fire: 'fire', firestorm: 'fire', lava: 'fire', sunfire: 'fire', burning: 'fire', breath: 'fire',
  earthquake: 'earth', quake: 'earth', tartarus: 'pit', petrified: 'earth', meteor: 'earth', landslide: 'earth', boulder: 'earth',
  wave: 'sea', maelstrom: 'sea', drowned: 'sea', flood: 'sea',
  tornado: 'wind',
  reaped: 'death', 'the Hunt': 'death',
  soldiers: 'mortal', battle: 'mortal', arrow: 'mortal', siege: 'mortal', tower: 'mortal', aether: 'mortal',
  form: 'beast', bite: 'beast', gore: 'beast', creature: 'beast',
};
export const familyOf = (cause) => FAMILY[cause] || (typeof cause === 'string' && cause ? cause : 'other');
const fin = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Is this the Titan of the finale, still hostile? */
export const isTrialTitan = (c) => !!c && c.type === 'titan' && c.owner === 'titan' && !!(c.data && c.data.trial);

/** Reason the god's word fails on this creature now ('banish' | 'possess'), or null. */
export function refusesWord(c, what) {
  if (!isTrialTitan(c) || !(c.alive)) return null;
  const share = fin(c.hp) / fin(c.maxHp, 1);
  if (share <= WORD_HP) return null;
  const now = Math.ceil(share * 100), need = Math.round(WORD_HP * 100);
  return what === 'possess'
    ? `Its will is older than yours while the mountain's strength is in it. Break it to ${need}% (it stands at ${now}%), and you may wear it.`
    : `The mountain holds it while its strength is above ${need}% (it stands at ${now}%). Break it that far, and the word will take it.`;
}

/** Is the Titan girded in stone now? (`t` is accepted for older callers; the armour lasts until it is broken.) */
export const girded = (c) => fin(c.data && c.data.girdHp) > 0;

/**
 * How much of `amount` actually tells on a trial Titan; also keeps its books (hab, taken, armour) and turns its phases.
 * Returns the damage to apply to its hit points (≥ 0). Call only for isTrialTitan(c).
 */
export function elderDamage(sim, c, amount, cause, byGod) {
  const st = sim.state, t = st.time.t, d = c.data, max = fin(c.maxHp, 1);
  if (cause === 'divine') return amount;
  amount = fin(amount);
  if (!(amount > 0)) return 0;
  if (byGod) { d.godT = t; if (amount >= STAGGER * max) d.staggerUntil = Math.max(fin(d.staggerUntil), t + STAGGER_S); }
  const fam = familyOf(cause);
  // the stone armour of a phase takes the blow first, whole
  let dmg = amount;
  if (fin(d.girdHp) > 0) {
    const onStone = Math.min(fin(d.girdHp), dmg);
    d.girdHp = fin(d.girdHp) - onStone; dmg -= onStone;
    if (!(d.girdHp > 0)) { d.girdHp = 0; ops.log(sim, 'The Titan\'s girding of stone breaks away in slabs. The elder flesh is bare again.', 'good', c.x, c.z); }
    if (!(dmg > 0)) return 0;
  }
  // hide: how much of this kind it has learned to bear, and the old acquaintance with thunderbolts
  const hab = d.hab && typeof d.hab === 'object' ? d.hab : (d.hab = {});
  if (fam !== 'mortal') dmg /= 1 + fin(hab[fam]) / HAB_K;
  if (fam === 'bolt') dmg *= BOLT_RESIST;
  else if (fam === 'pit') dmg *= PIT_RESIST;
  // a mountain is not cut in two at a stroke: the part of one blow past BLOW of its strength tells less and less
  const blow = BLOW * max;
  let eff = dmg <= blow ? dmg : blow + blow * Math.log(1 + (dmg - blow) / blow);
  if (!(eff > 0)) return 0;
  // phases: a blow that crosses into the next third stops at the line, and the Titan girds itself there
  const phase = Math.max(1, Math.min(3, fin(d.phase, 1)));
  if (phase < 3) {
    const line = PHASE_AT[phase] * max;
    if (fin(c.hp) - eff <= line) {
      eff = Math.max(0, fin(c.hp) - line);
      d.phase = phase + 1;
      d.girdHp = GIRD_HP * max;
      d.animT = t + 2.5; c.anim = 'roar';
      ops.log(sim, d.phase === 2
        ? 'The Titan tears stone from the mountain\'s flank and girds itself in it. It is not finished.'
        : 'The Titan roars, and the mountain answers: it girds itself again, and its throws come faster now.', 'bad', c.x, c.z);
      sim.events.emit('creature:roar', { c });
    }
  }
  if (fam !== 'mortal' && eff > 0) {
    // it learns this kind of harm … and what it learned of the others is shaken loose by it
    const share = eff / max, strip = Math.exp(-share / VARIETY);
    for (const f in hab) if (f !== fam) { hab[f] *= strip; if (hab[f] < 1e-4) delete hab[f]; }
    hab[fam] = fin(hab[fam]) + share;
  }
  const taken = d.taken && typeof d.taken === 'object' ? d.taken : (d.taken = {});
  taken[fam] = Math.round(fin(taken[fam]) + eff);
  return eff;
}
