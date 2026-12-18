// The mortal peoples a god may choose to shepherd. All original.
// cloth: palette of garment colours (hex) used by the people renderer; trim: accent colour.
export const PEOPLES = [
  { id: 'aithrioi', name: 'Aithrioi', title: 'The Sky-Watchers', site: 'highland',
    blurb: 'Hill-folk who count the stars from high stone terraces. Quick to learn, slow to multiply.',
    bonus: { knowledge: 1.35, stone: 1.2, births: 0.9 },
    cloth: ['#c9c2b2', '#7f8fa6', '#4e5f7a', '#b9a16b', '#8a7f9c'], trim: '#d8b45a',
    cityNames: ['Astraia', 'Hypsele', 'Ouranopolis', 'Korythe', 'Petraion'] },
  { id: 'thalassioi', name: 'Thalassioi', title: 'Children of the Tide', site: 'coast',
    blurb: 'Fishers and wanderers of the shoreline. The sea feeds them, and the sea may take them.',
    bonus: { fish: 1.5, travel: 1.3, wood: 1.1 },
    cloth: ['#d7d2c4', '#3f7c8c', '#2d5a73', '#c26a4a', '#e0c27a'], trim: '#5fb7c4',
    cityNames: ['Halmyris', 'Kymaia', 'Pelagonia', 'Aktaion', 'Nesaia'] },
  { id: 'drymioi', name: 'Drymioi', title: 'Folk of the Deep Wood', site: 'forest',
    blurb: 'Hunters and woodwrights under old oaks. Hardy and wary, close to beasts and spirits.',
    bonus: { wood: 1.4, hunt: 1.4, health: 1.15 },
    cloth: ['#a99f86', '#5d7046', '#3f4f34', '#8a5a3a', '#6e6a4e'], trim: '#9bbf6a',
    cityNames: ['Dryope', 'Hylaia', 'Balanos', 'Arkadeia', 'Phegos'] },
  { id: 'pedioi', name: 'Pedioi', title: 'People of the Golden Plain', site: 'plain',
    blurb: 'Farmers of the broad river plain. Many hands, full granaries, and a great deal to lose.',
    bonus: { farm: 1.4, births: 1.25, knowledge: 0.9 },
    cloth: ['#e4dccb', '#c9a24c', '#a8553a', '#7b8a4f', '#d9c59a'], trim: '#e6b84f',
    cityNames: ['Chrysopedion', 'Sitonia', 'Eukarpia', 'Leimone', 'Aroura'] },
];
export const PEOPLE_BY_ID = Object.fromEntries(PEOPLES.map((p) => [p.id, p]));

// Syllable banks for original Greek-flavoured personal names. coinName() below is the one filtered
// generator: every name source should go through it.
export const NAME_PARTS = {
  m: { a: ['Ale', 'Dio', 'The', 'Kal', 'Nik', 'Phil', 'Xen', 'Ari', 'Leo', 'Eu', 'Pero', 'Myr', 'Agath', 'Hip', 'Lys', 'Dem', 'Kleo', 'Pan', 'Tim', 'Zen'],
       b: ['xios', 'medes', 'kles', 'andros', 'machos', 'phon', 'doros', 'stratos', 'laos', 'krates', 'genes', 'ippos', 'tor', 'on', 'eas', 'ias'] },
  f: { a: ['Ale', 'Dio', 'The', 'Kal', 'Nik', 'Phil', 'Xen', 'Ari', 'Leo', 'Eu', 'Myr', 'Agath', 'Lys', 'Dem', 'Kleo', 'Pan', 'Tim', 'Zen', 'Iph', 'Hel'],
       b: ['xia', 'medeia', 'kleia', 'andra', 'mache', 'phone', 'dora', 'strate', 'ope', 'krateia', 'geneia', 'ippe', 'nassa', 'one', 'eia', 'ante'] },
};

// Joins that make real words or ugly clusters. Whole names (lower case) that must never be coined:
export const NAME_BLOCK = new Set(['iphone', 'demon', 'demone', 'demons', 'panic', 'tion', 'lyson']);
const VOWELS = 'aeiouy';
/** True when a prefix + suffix join reads well: no doubled letter, no awkward hiatus, no consonant
 *  before x or before a doubled consonant start, no repeated syllable (Iph-phone), and nothing blocked. */
export function nameOk(a, b) {
  if (!a || !b) return false;
  const la = a[a.length - 1].toLowerCase(), fb = b[0].toLowerCase(), sb = (b[1] || '').toLowerCase();
  const va = VOWELS.includes(la), vb = VOWELS.includes(fb);
  if (la === fb) return false;                                              // Leo-on, Ale-eia
  if (va && vb && !((la === 'e' && fb === 'a') || (la === 'o' && fb === 'e') || (la === 'i' && fb === 'a'))) return false;
  if (!va && fb === 'x') return false;                                       // Dem-xios, Hel-xia
  if (!va && !vb && !VOWELS.includes(sb)) return false;                     // three consonants at the join
  if (la === 'h' && !vb) return false;                                       // Agath-medes, Iph-dora
  if (va && vb && VOWELS.includes(sb)) return false;                         // three vowels: Leo-eas, Dio-eia
  const tail = a.slice(-2).toLowerCase(), head = b.slice(0, 2).toLowerCase();
  if (tail === head) return false;                                          // Iph-phone
  return !NAME_BLOCK.has((a + b).toLowerCase());
}
/** An original personal name from a bank ({a: prefixes, b: suffixes}), filtered by nameOk. Deterministic
 *  through the rng given (needs pick or next/int). */
export function coinName(bank, rng) {
  const pick = (arr) => (rng.pick ? rng.pick(arr) : arr[Math.floor(rng.next() * arr.length)]);
  for (let tries = 0; tries < 24; tries++) {
    const a = pick(bank.a), b = pick(bank.b);
    if (nameOk(a, b)) return a + b;
  }
  // a safe pair always exists: a vowel-ending prefix with a consonant-led suffix
  const a = bank.a.find((x) => VOWELS.includes(x[x.length - 1].toLowerCase())) || bank.a[0];
  const b = bank.b.find((x) => nameOk(a, x)) || bank.b[0];
  return a + b;
}
