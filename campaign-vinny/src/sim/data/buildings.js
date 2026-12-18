// Building catalogue for the mortal civilization, by age. All architecture is original; scale and stonework
// take their cue from ancient megalithic observatories (sighting stones, gnomons, meridian walls, great dials).
//
// Fields
//   cat      category: house | food | industry | faith | knowledge | defense | civic | travel | wonder | aether | divine
//   age      minimum civ.age index to build
//   w, d, h  footprint width/depth and approximate height in metres (renderer + site finder)
//   cost     resources consumed while under construction
//   work     labour-seconds of builder work to complete
//   housing  people housed;  jobs / role: number of workers and the role they take
//   out      production per worker per day, e.g. { food: 6 }
//   fx       passive effects: faith, knowledge (per day), happiness, health, defense, storage
//   max      maximum number per civilization (omitted = unlimited)
//   upTo     id this building upgrades into when the next age arrives (houses, shrines, observatories, walls)
//   shape    'ring' = defensive ring wall centred on the city (b.data.radius); 'linear' = spans (b.data.x2,z2); else box
//   site     placement hint: 'coast' | 'hill' | 'forest' | 'ore' | 'stone' | 'marble' | 'crystal' | 'fertile' | 'center' | 'edge'
const B = (id, name, cat, age, w, d, h, o = {}) => ({ id, name, cat, age, w, d, h, cost: {}, work: 60, housing: 0, jobs: 0, role: null, out: null, fx: {}, hp: 200, ...o });

export const BUILDINGS = [
  // ── I · Age of Stone ────────────────────────────────────────────────────────────
  B('shelter', 'Hide Shelter', 'house', 0, 5, 5, 3, { cost: { wood: 6 }, work: 40, housing: 4, hp: 80, upTo: 'roundhouse', desc: 'Bent saplings, hides and a ring of fieldstones.' }),
  B('campfire', 'Great Hearth', 'civic', 0, 6, 6, 2, { cost: { wood: 4, stone: 2 }, work: 20, max: 1, site: 'center', fx: { happiness: 4 }, hp: 600, fireproof: true, desc: 'The fire at the centre of the camp. Everything begins here.' }),   // a ring of stones round a fire: a rank-I Thunderbolt scorches it (about 480 of its 600) but does not bring it down, and fire cannot set a fire alight
  B('forager_hut', "Forager's Lean-to", 'food', 0, 5, 4, 3, { cost: { wood: 5 }, work: 30, jobs: 4, role: 'forager', out: { food: 5 }, hp: 70, desc: 'Baskets, drying racks and digging sticks.' }),
  B('storage_pit', 'Storage Pit', 'civic', 0, 5, 5, 1.5, { cost: { wood: 3, stone: 4 }, work: 30, fx: { storage: 150 }, hp: 90, upTo: 'granary', desc: 'A stone-lined pit that keeps food through winter.' }),
  B('standing_stone', 'Standing Stone', 'faith', 0, 3, 3, 5, { cost: { stone: 8 }, work: 60, fx: { faith: 2 }, hp: 300, upTo: 'shrine', desc: 'A single raised stone, daubed with ochre. The first prayer.' }),
  B('stone_circle', 'Circle of Sighting Stones', 'knowledge', 0, 22, 22, 6, { cost: { stone: 30, wood: 6 }, work: 240, max: 1, jobs: 2, role: 'scholar', out: { knowledge: 4 }, fx: { faith: 1 }, hp: 600, upTo: 'gnomon_tower', site: 'hill', desc: 'Megaliths aligned to the solstice sunrise. The first calendar.' }),

  // ── II · Age of Bronze ──────────────────────────────────────────────────────────
  B('roundhouse', 'Roundhouse', 'house', 1, 7, 7, 4.5, { cost: { wood: 10, stone: 6 }, work: 70, housing: 6, hp: 140, upTo: 'stonehouse', desc: 'Wattle walls on a stone footing under a conical thatch.' }),
  B('farm', 'Tilled Field', 'food', 1, 22, 16, 1, { cost: { wood: 6 }, work: 60, jobs: 4, role: 'farmer', out: { food: 9 }, hp: 60, site: 'fertile', desc: 'Barley, emmer and beans in ploughed strips.' }),
  B('pasture', 'Herder’s Fold', 'food', 1, 18, 14, 1.5, { cost: { wood: 10 }, work: 50, jobs: 2, role: 'herder', out: { food: 7 }, hp: 60, site: 'edge', desc: 'Drystone pen for sheep, goats and cattle.' }),
  B('fisher_hut', 'Fisher’s Hut', 'food', 1, 6, 5, 3.5, { cost: { wood: 10 }, work: 50, jobs: 3, role: 'fisher', out: { food: 8 }, hp: 90, site: 'coast', upTo: 'harbor', desc: 'Nets, reed boats and a smoking rack on the strand.' }),
  B('woodcutter', 'Woodcutter’s Yard', 'industry', 1, 8, 7, 3.5, { cost: { wood: 6, stone: 2 }, work: 50, jobs: 3, role: 'woodcutter', out: { wood: 6 }, hp: 100, site: 'forest', desc: 'Felling axes, a sawpit and stacked timber.' }),
  B('quarry', 'Stone Quarry', 'industry', 1, 14, 12, 3, { cost: { wood: 10 }, work: 80, jobs: 4, role: 'miner', out: { stone: 5 }, hp: 200, site: 'stone', desc: 'Stepped benches cut into a rock face.' }),
  B('granary', 'Granary', 'civic', 1, 8, 8, 6, { cost: { wood: 14, stone: 12 }, work: 110, fx: { storage: 500 }, hp: 220, desc: 'A raised beehive store that keeps damp and vermin out.' }),
  B('potter', 'Potter’s Kiln', 'industry', 1, 7, 7, 4, { cost: { wood: 8, stone: 10 }, work: 90, jobs: 2, role: 'crafter', out: { knowledge: 2 }, fx: { happiness: 2 }, hp: 150, upTo: 'smithy', desc: 'Clay, wheel and kiln: jars, tablets, and the first bronze.' }),
  B('shrine', 'Shrine', 'faith', 1, 7, 7, 5, { cost: { stone: 20, wood: 8 }, work: 140, jobs: 1, role: 'priest', fx: { faith: 5 }, hp: 300, upTo: 'temple', desc: 'An altar under a small stone canopy. Offerings smoke at dawn.' }),
  B('palisade', 'Palisade', 'defense', 1, 0, 0, 4, { cost: { wood: 60 }, work: 300, max: 1, shape: 'ring', fx: { defense: 20 }, hp: 600, upTo: 'stone_wall', desc: 'A ring of sharpened trunks around the village.' }),
  B('watchtower', 'Watchtower', 'defense', 1, 5, 5, 10, { cost: { wood: 16, stone: 6 }, work: 90, jobs: 1, role: 'soldier', fx: { defense: 6 }, hp: 220, site: 'edge', desc: 'A timber lookout with a signal fire.' }),
  B('well', 'Well', 'civic', 1, 4, 4, 2.5, { cost: { stone: 12 }, work: 60, fx: { health: 3 }, hp: 200, desc: 'Clean water close to home.' }),

  // ── III · Age of Iron ───────────────────────────────────────────────────────────
  B('stonehouse', 'Stone House', 'house', 2, 9, 8, 6, { cost: { stone: 18, wood: 10 }, work: 110, housing: 9, hp: 260, upTo: 'domus', desc: 'Squared stone, a courtyard, a tiled roof.' }),
  B('smithy', 'Smithy', 'industry', 2, 9, 8, 6, { cost: { stone: 20, wood: 12 }, work: 130, jobs: 3, role: 'crafter', out: { metal: 2, knowledge: 1 }, hp: 260, desc: 'Bellows, bloomery and anvil. Needs ore from the mines.' }),
  B('mine', 'Mine', 'industry', 2, 12, 10, 5, { cost: { wood: 24, stone: 8 }, work: 150, jobs: 5, role: 'miner', out: { metal: 3 }, hp: 260, site: 'ore', desc: 'Timbered adits driven into an ore-bearing hill.' }),
  B('market', 'Agora', 'civic', 2, 26, 22, 5, { cost: { stone: 40, wood: 30 }, work: 260, max: 1, jobs: 6, role: 'trader', fx: { happiness: 8, storage: 300 }, hp: 400, site: 'center', desc: 'An open square of stalls and awnings; news travels here first.' }),
  B('barracks', 'Barracks', 'defense', 2, 16, 10, 6, { cost: { stone: 30, wood: 20, metal: 10 }, work: 200, jobs: 12, role: 'soldier', fx: { defense: 25 }, hp: 420, desc: 'Drill yard and armoury for the city’s spearmen.' }),
  B('stone_wall', 'City Wall', 'defense', 2, 0, 0, 7, { cost: { stone: 160, wood: 20 }, work: 700, max: 1, shape: 'ring', fx: { defense: 60 }, hp: 2200, upTo: 'great_wall', desc: 'Cyclopean masonry with gates on the main roads.' }),
  B('harbor', 'Harbour', 'travel', 2, 26, 18, 6, { cost: { wood: 50, stone: 30 }, work: 300, max: 2, jobs: 8, role: 'fisher', out: { food: 10 }, fx: { travel: 1 }, hp: 420, site: 'coast', upTo: 'shipyard', desc: 'Moles, slipways and galleys: fishing fleets and sea trade.' }),
  B('temple', 'Temple', 'faith', 2, 12, 18, 10, { cost: { stone: 70, wood: 20, metal: 6 }, work: 380, jobs: 3, role: 'priest', fx: { faith: 12, happiness: 3 }, hp: 700, upTo: 'great_temple', desc: 'A columned hall on a stepped platform, facing the sunrise.' }),
  B('gnomon_tower', 'Gnomon Tower', 'knowledge', 2, 14, 14, 16, { cost: { stone: 80, wood: 14, metal: 4 }, work: 420, max: 2, jobs: 4, role: 'scholar', out: { knowledge: 6 }, hp: 800, upTo: 'observatory', site: 'hill', desc: 'A tall shadow-casting pier and a graduated stone court that measures the year.' }),
  B('healer', 'House of Healing', 'civic', 2, 10, 9, 6, { cost: { stone: 30, wood: 16 }, work: 180, jobs: 2, role: 'priest', fx: { health: 12 }, hp: 300, desc: 'Herbs, clean beds and a sacred spring.' }),

  // ── IV · Age of Marble ──────────────────────────────────────────────────────────
  B('domus', 'Villa', 'house', 3, 12, 11, 7, { cost: { stone: 30, wood: 12, marble: 8 }, work: 170, housing: 12, hp: 380, upTo: 'insula', desc: 'Whitewashed walls round a peristyle garden.' }),
  B('great_temple', 'Great Temple', 'faith', 3, 22, 40, 20, { cost: { marble: 140, stone: 100, metal: 20 }, work: 900, max: 2, jobs: 6, role: 'priest', fx: { faith: 30, happiness: 8 }, hp: 1800, site: 'hill', desc: 'A marble peristyle temple with a painted pediment, visible from the sea.' }),
  B('amphitheater', 'Theatre', 'civic', 3, 44, 36, 14, { cost: { stone: 160, marble: 40 }, work: 700, max: 1, fx: { happiness: 20, knowledge: 3 }, hp: 1500, site: 'hill', desc: 'A hillside bowl of stone seats. Tragedy, comedy and hymns to you.' }),
  B('academy', 'Academy', 'knowledge', 3, 26, 20, 9, { cost: { stone: 90, marble: 40, wood: 20 }, work: 600, max: 2, jobs: 8, role: 'scholar', out: { knowledge: 8 }, hp: 900, desc: 'Colonnaded walks where philosophers argue about the nature of gods.' }),
  B('aqueduct', 'Aqueduct', 'civic', 3, 6, 6, 14, { cost: { stone: 200 }, work: 800, max: 1, shape: 'linear', fx: { health: 18, happiness: 6 }, hp: 1600, desc: 'Arcaded channel bringing mountain water to the city fountains.' }),
  B('marble_quarry', 'Marble Quarry', 'industry', 3, 16, 14, 5, { cost: { wood: 30, metal: 10 }, work: 220, jobs: 5, role: 'miner', out: { marble: 4 }, hp: 300, site: 'marble', desc: 'White blocks sawn from the mountain and sledged to the city.' }),
  B('stoa', 'Stoa', 'civic', 3, 34, 8, 7, { cost: { stone: 60, marble: 30 }, work: 320, fx: { happiness: 6, storage: 300 }, hp: 700, site: 'center', desc: 'A long shaded colonnade of shops and conversation.' }),
  B('observatory', 'Stone Observatory', 'knowledge', 3, 34, 34, 22, { cost: { stone: 220, marble: 60, metal: 20 }, work: 1100, max: 1, jobs: 8, role: 'scholar', out: { knowledge: 12 }, fx: { faith: 3 }, hp: 2400, upTo: 'great_observatory', site: 'hill', desc: 'Monumental masonry instruments: a giant sundial ramp, meridian arcs and sighting bowls.' }),
  B('shipyard', 'Shipyard', 'travel', 3, 34, 22, 8, { cost: { wood: 120, stone: 50, metal: 20 }, work: 520, max: 1, jobs: 10, role: 'trader', out: { food: 6 }, fx: { travel: 1 }, hp: 700, site: 'coast', desc: 'Ship-sheds for triremes. Colonies and far trade.' }),
  B('statue', 'Hero’s Statue', 'civic', 3, 4, 4, 7, { cost: { marble: 20, metal: 6 }, work: 160, fx: { happiness: 3, faith: 1 }, hp: 300, desc: 'Bronze on a marble plinth.' }),
  B('great_wall', 'Great Wall', 'defense', 3, 0, 0, 11, { cost: { stone: 320, marble: 40 }, work: 1200, max: 1, shape: 'ring', fx: { defense: 140 }, hp: 5000, desc: 'Ashlar curtain walls with towers and a monumental gate.' }),

  // ── V · Age of Wonders ──────────────────────────────────────────────────────────
  B('insula', 'Insula', 'house', 4, 13, 13, 14, { cost: { stone: 50, wood: 30, marble: 10 }, work: 240, housing: 22, hp: 520, upTo: 'aether_manor', desc: 'Four storeys of apartments over ground-floor shops.' }),
  B('great_library', 'Great Library', 'knowledge', 4, 36, 28, 18, { cost: { marble: 200, stone: 150, wood: 60 }, work: 1300, max: 1, jobs: 12, role: 'scholar', out: { knowledge: 14 }, hp: 2000, desc: 'Every scroll in the known world, copied and shelved.' }),
  B('colossus_statue', 'Colossus', 'wonder', 4, 14, 14, 42, { cost: { metal: 220, marble: 80, stone: 80 }, work: 1500, max: 1, fx: { faith: 20, happiness: 15, defense: 20 }, hp: 3000, site: 'coast', desc: 'A bronze giant in your likeness — or their king’s — bestriding the harbour.' }),
  B('lighthouse', 'Pharos', 'wonder', 4, 16, 16, 60, { cost: { marble: 160, stone: 220, metal: 40 }, work: 1500, max: 1, fx: { travel: 1, happiness: 8 }, hp: 3000, site: 'coast', desc: 'A three-tiered tower whose mirror-fire is seen a day’s sail away.' }),
  B('great_observatory', 'Great Observatory', 'knowledge', 4, 56, 56, 34, { cost: { stone: 400, marble: 200, metal: 80 }, work: 2200, max: 1, jobs: 14, role: 'scholar', out: { knowledge: 18 }, fx: { faith: 4 }, hp: 4200, site: 'hill', desc: 'A city of instruments: the great equinoctial dial, star-stairs, armillary rings of bronze.' }),
  B('hippodrome', 'Hippodrome', 'civic', 4, 90, 34, 10, { cost: { stone: 260, marble: 60, wood: 80 }, work: 1200, max: 1, fx: { happiness: 30 }, hp: 2200, site: 'edge', desc: 'Chariots, dust and forty thousand voices.' }),
  B('palace', 'Palace', 'civic', 4, 40, 34, 16, { cost: { marble: 220, stone: 200, metal: 60, wood: 60 }, work: 1600, max: 1, fx: { happiness: 6, defense: 30 }, hp: 3200, site: 'center', desc: 'Terraced halls and hanging gardens for the ruler of a great city.' }),

  // ── VI · Age of Aether ──────────────────────────────────────────────────────────
  B('aether_manor', 'Aether Manor', 'house', 5, 14, 14, 18, { cost: { marble: 60, aether: 10, metal: 20 }, work: 300, housing: 30, hp: 800, desc: 'White towers roofed in luminous crystal; lamps that need no oil.' }),
  B('aether_well', 'Aether Well', 'aether', 4, 12, 12, 12, { cost: { stone: 80, metal: 60, marble: 40 }, work: 600, jobs: 4, role: 'mage', out: { aether: 3 }, hp: 900, site: 'crystal', desc: 'A bronze-ribbed shaft over a crystal vein, drawing up the bright air of the heavens.' }),
  B('aether_spire', 'Aether Spire', 'aether', 5, 12, 12, 70, { cost: { marble: 200, aether: 60, metal: 80 }, work: 1400, jobs: 4, role: 'mage', out: { knowledge: 10, aether: 2 }, fx: { defense: 40 }, hp: 2600, desc: 'A crystal-crowned tower that drinks starlight and wards the city.' }),
  B('floating_sanctum', 'Floating Sanctum', 'faith', 5, 26, 26, 30, { cost: { marble: 260, aether: 120 }, work: 1800, max: 2, jobs: 6, role: 'priest', fx: { faith: 45, happiness: 12 }, hp: 2600, desc: 'A temple torn free of the ground, turning slowly above its own reflection pool.' }),
  B('sky_dock', 'Sky Dock', 'travel', 5, 30, 20, 40, { cost: { wood: 200, metal: 120, aether: 80 }, work: 1500, max: 1, jobs: 8, role: 'trader', fx: { travel: 1, happiness: 8 }, hp: 2000, desc: 'A mooring mast for sky-ships with aether-sails.' }),
  B('aether_gate', 'Aether Gate', 'travel', 5, 16, 6, 18, { cost: { marble: 120, aether: 100, metal: 60 }, work: 1200, max: 3, fx: { travel: 1 }, hp: 1800, desc: 'A standing ring of marble and light. Step through and be elsewhere.' }),
  B('crystal_garden', 'Crystal Garden', 'civic', 5, 22, 22, 8, { cost: { aether: 40, marble: 40 }, work: 500, fx: { happiness: 14, health: 10 }, hp: 600, desc: 'Singing crystal trees among real ones.' }),
  B('arcane_academy', 'Arcane Academy', 'knowledge', 5, 32, 28, 26, { cost: { marble: 240, aether: 100, metal: 60 }, work: 1700, max: 1, jobs: 12, role: 'mage', out: { knowledge: 22 }, hp: 2600, desc: 'Where mortals learn, at last, to do small versions of what you do.' }),
  B('citadel', 'The Aetherion', 'wonder', 5, 70, 70, 120, { cost: { marble: 600, aether: 400, metal: 300, stone: 400 }, work: 5000, max: 1, fx: { faith: 30, happiness: 30, defense: 200 }, hp: 12000, site: 'center', desc: 'The crown of the magical capital: a citadel of floating rings around a pillar of light. Its completion wakes what sleeps under the mountain.' }),

  // ── Raised by the god's own hand ────────────────────────────────────────────────
  B('divine_monument', 'Divine Monument', 'divine', 0, 12, 12, 30, { work: 1, fx: { faith: 25 }, hp: 5000, desc: 'A monolith raised by the god in a single breath, carved with their sign.' }),
  B('ruin', 'Ruin', 'divine', 0, 8, 8, 3, { work: 1, hp: 1, desc: 'Fallen stones. Someone lived here once.' }),
];
export const BUILDING_BY_ID = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]));
