// The six ages of a mortal civilization. Index is the canonical age number (civ.age).
// `requires` are the conditions to ADVANCE OUT of this age into the next one.
export const AGES = [
  { id: 'stone', index: 0, name: 'Age of Stone', numeral: 'I',
    blurb: 'Hide shelters and fieldstone hearths. Fire is new; the sky is full of questions.',
    travel: 'Footpaths', travelDesc: 'Mortals walk worn trails between hearth and forage.',
    requires: { pop: 28, knowledge: 100, buildings: ['stone_circle'] }, threat: 0.15 },   // knowledge 100: about eleven to fourteen days of a band's learning, so the Age of Bronze is never a matter of a lucky few births
  { id: 'bronze', index: 1, name: 'Age of Bronze', numeral: 'II',
    blurb: 'Roundhouses, tilled fields and the first shrines. Clay, copper and the plough.',
    travel: 'Cart roads & river rafts', travelDesc: 'Ox-carts on packed roads; rafts hug the shore.',
    requires: { pop: 80, knowledge: 320, buildings: ['shrine', 'granary', 'potter'] }, threat: 0.3 },
  { id: 'iron', index: 2, name: 'Age of Iron', numeral: 'III',
    blurb: 'Walls of stone, a market, a harbour. Gnomon towers measure the turning year.',
    travel: 'Galleys', travelDesc: 'Oared galleys cross open water: fishing fleets, trade and raids.',
    requires: { pop: 170, knowledge: 1100, buildings: ['temple', 'gnomon_tower', 'market'] }, threat: 0.5 },
  { id: 'marble', index: 3, name: 'Age of Marble', numeral: 'IV',
    blurb: 'A true polis: colonnades, theatre, academy, and a great stone observatory.',
    travel: 'Paved highways & triremes', travelDesc: 'Paved roads bind the land; triremes found colonies on far isles.',
    requires: { pop: 300, knowledge: 2800, buildings: ['great_temple', 'observatory', 'academy'] }, threat: 0.7 },
  { id: 'wonders', index: 4, name: 'Age of Wonders', numeral: 'V',
    blurb: 'A metropolis of libraries, colossi and a lighthouse that outshines the moon.',
    travel: 'Grand fleets & sky-lifts', travelDesc: 'Great fleets and counterweighted sky-lifts climb the mountains.',
    requires: { pop: 460, knowledge: 6500, buildings: ['great_observatory', 'great_library'], aether: 40 }, threat: 0.85 },   // knowledge 6500: a modestly helped city learns 70-90 a day here, so the Age of Aether comes between about day 150 and 180 (an unhelped one waits on its numbers: see civ/ages.js popNeed)
  { id: 'aether', index: 5, name: 'Age of Aether', numeral: 'VI',
    blurb: 'The magical capital. Crystal spires drink starlight; sanctums float; gates fold distance.',
    travel: 'Aether gates & sky-ships', travelDesc: 'Gates fold the world; sky-ships sail the upper air.',
    requires: null, threat: 1.0 },
];
export const AGE_BY_ID = Object.fromEntries(AGES.map((a) => [a.id, a]));
export const FINAL_AGE = AGES.length - 1;

// Calendar. One full day/night cycle = DAY_SECONDS of simulated time at 1× speed.
export const TIME = {
  DAY_SECONDS: 120,
  DAYS_PER_SEASON: 2,
  SEASONS: ['Spring', 'Summer', 'Autumn', 'Winter'],
  DAYS_PER_YEAR: 8,
  SPEEDS: [0, 1, 2, 4, 8, 16],
  START_PHASE: 0.3, // dayPhase: 0 midnight, 0.25 sunrise, 0.5 noon, 0.75 sunset
};

export const RESOURCES = [
  { id: 'food', name: 'Food' },
  { id: 'wood', name: 'Wood' },
  { id: 'stone', name: 'Stone' },
  { id: 'metal', name: 'Metal' },
  { id: 'marble', name: 'Marble' },
  { id: 'knowledge', name: 'Knowledge' },
  { id: 'aether', name: 'Aether' },
];
