// Mythological creatures. Concepts are from public-domain myth; every design in this game is original.
// rig: procedural rig family for the renderer. loco: 'walk' | 'fly' | 'swim'.
// height: approx. shoulder/standing height in metres. level: god level at which SUMMONING unlocks (0 = never summonable).
// temper: default stance when it appears in the wild ('guard' protects mortals, 'roam' ignores, 'ravage' attacks).
export const CREATURES = [
  { id: 'dryad', name: 'Dryad', rig: 'humanoid', loco: 'walk', height: 2.2, hp: 80, dmg: 4, speed: 4, range: 30, level: 1, temper: 'guard',
    desc: 'A spirit of the grove. Regrows forests, heals the land and soothes mortals.', color: '#7fa65a', accent: '#e8f0c0', glow: '#bfe88a' },
  { id: 'pegasus', name: 'Pegasus', properName: true, rig: 'quadruped', wings: true, loco: 'fly', height: 2.0, hp: 160, dmg: 14, speed: 20, range: 6, level: 2, temper: 'guard',
    desc: 'The winged horse. Springs rise where its hooves strike; its presence lifts every heart.', color: '#f2f0ea', accent: '#cfd6e6', glow: '#ffffff' },
  { id: 'centaur', name: 'Centaur', rig: 'centaur', loco: 'walk', height: 2.6, hp: 220, dmg: 22, speed: 12, range: 40, level: 3, temper: 'roam',
    desc: 'Archer of the high meadows. Teaches hunters, or raids herds.', color: '#7a5a3c', accent: '#caa98a' },
  { id: 'harpy', name: 'Harpy Flock', rig: 'bird', humanHead: true, loco: 'fly', height: 1.6, hp: 70, dmg: 10, speed: 18, range: 4, level: 3, temper: 'ravage', pack: 5,
    desc: 'Snatchers. They foul granaries and carry off the unwary.', color: '#5c5348', accent: '#a89a86' },
  { id: 'minotaur', name: 'Minotaur', rig: 'humanoid', head: 'bull', loco: 'walk', height: 4.2, hp: 520, dmg: 45, speed: 7, range: 5, level: 5, temper: 'ravage',
    desc: 'Bull-headed terror. Breaks doors, walls and soldiers.', color: '#5a3a2a', accent: '#d9d0bd' },
  { id: 'gryphon', name: 'Gryphon', rig: 'quadruped', wings: true, head: 'eagle', loco: 'fly', height: 2.6, hp: 380, dmg: 38, speed: 22, range: 6, level: 6, temper: 'guard',
    desc: 'Lion and eagle in one. A sleepless guardian of treasure and temples.', color: '#b8924e', accent: '#f1e9d6' },
  { id: 'cyclops', name: 'Cyclops', rig: 'humanoid', head: 'cyclops', loco: 'walk', height: 11, hp: 1400, dmg: 90, speed: 6, range: 70, level: 8, temper: 'roam',
    desc: 'One-eyed giant. Hurls boulders; builds walls for those he likes.', color: '#8f7f6a', accent: '#5a5046' },
  { id: 'cerberus', name: 'Cerberus', properName: true, rig: 'quadruped', heads: 3, loco: 'walk', height: 3.4, hp: 900, dmg: 70, speed: 13, range: 6, level: 9, temper: 'guard',
    desc: 'The three-headed hound. Nothing passes it — in either direction.', color: '#1c1a1f', accent: '#7d6bd0', glow: '#8a6bff' },
  { id: 'chimera', name: 'Chimera', rig: 'quadruped', heads: 2, tail: 'serpent', loco: 'walk', height: 3.0, hp: 800, dmg: 65, speed: 12, range: 35, level: 10, temper: 'ravage',
    desc: 'Lion, goat and serpent; breathes fire across fields and roofs.', color: '#a37a40', accent: '#ff8a3a', glow: '#ff7a2a' },
  { id: 'phoenix', name: 'Phoenix', rig: 'bird', loco: 'fly', height: 3.0, hp: 600, dmg: 40, speed: 26, range: 30, level: 11, temper: 'guard', fire: true,
    desc: 'The undying bird. Burns what it must; ashes it leaves grow twice as green. Reborn when slain.', color: '#e0662a', accent: '#ffd45a', glow: '#ffae3a' },
  { id: 'hydra', name: 'Hydra', rig: 'hydra', heads: 7, loco: 'walk', height: 9, hp: 2400, dmg: 110, speed: 5, range: 18, level: 13, temper: 'ravage',
    desc: 'Many-headed swamp serpent. Its breath is plague; its heads regrow.', color: '#3f5a45', accent: '#9bbf6a', glow: '#b7ff6a' },
  { id: 'colossus', name: 'Bronze Colossus', rig: 'humanoid', metal: true, loco: 'walk', height: 26, hp: 5000, dmg: 220, speed: 5, range: 14, level: 14, temper: 'guard',
    desc: 'A walking bronze guardian, furnace-hearted. Circles the city and crushes its enemies.', color: '#b07a3a', accent: '#ffb35a', glow: '#ff9a3a' },
  { id: 'kraken', name: 'Kraken', rig: 'kraken', loco: 'swim', height: 30, hp: 4000, dmg: 180, speed: 8, range: 60, level: 16, temper: 'ravage',
    desc: 'The deep made flesh. Drags fleets under and tears harbours apart.', color: '#3a4f5a', accent: '#9fd0d9' },
  { id: 'dragon', name: 'Drakon', rig: 'dragon', loco: 'fly', height: 9, hp: 3200, dmg: 160, speed: 24, range: 60, level: 18, temper: 'ravage', fire: true,
    desc: 'Sleepless serpent of the sky. Its fire leaves only glass.', color: '#3a2a2a', accent: '#c8452a', glow: '#ff5a2a' },
  // Not summonable from the menu — they appear through story, signature powers or the wild.
  { id: 'shade', name: 'Shade', rig: 'humanoid', spectral: true, loco: 'walk', height: 1.9, hp: 60, dmg: 16, speed: 6, range: 3, level: 0, temper: 'ravage',
    desc: 'A dead mortal called back without its heart.', color: '#6a6f8a', accent: '#b8c0ff', glow: '#8a9bff' },
  { id: 'spartos', name: 'Earthborn', rig: 'humanoid', armored: true, loco: 'walk', height: 2.1, hp: 180, dmg: 30, speed: 7, range: 3, level: 0, temper: 'guard',
    desc: 'A warrior sprung from sown dragon teeth.', color: '#8a6a45', accent: '#b08d57' },
  { id: 'titan', name: 'Titan', rig: 'humanoid', titan: true, loco: 'walk', height: 90, hp: 60000, dmg: 900, speed: 6, range: 60, level: 0, temper: 'ravage',
    desc: 'One of the elder powers, chained beneath the mountain since before the gods. It remembers. It hardens against any blow it has taken over and over (vary the attack), girds itself in stone at two thirds and one third of its strength, and will not be banished or possessed until it is broken to a quarter.', color: '#4a3f3a', accent: '#ff6a2a', glow: '#ff5a1a' },
];
export const CREATURE_BY_ID = Object.fromEntries(CREATURES.map((c) => [c.id, c]));

// Ordinary wild and domestic animals that live in the world (the "fauna" list in the state).
export const FAUNA = [
  { id: 'deer', name: 'Deer', rig: 'quadruped', height: 1.1, speed: 9, hp: 30, wild: true, food: 30, color: '#8a6a45' },
  { id: 'boar', name: 'Wild Boar', rig: 'quadruped', height: 0.8, speed: 8, hp: 45, wild: true, food: 40, color: '#4a3a30' },
  { id: 'goat', name: 'Goat', rig: 'quadruped', height: 0.8, speed: 6, hp: 25, wild: false, food: 20, color: '#c9c2b2' },
  { id: 'sheep', name: 'Sheep', rig: 'quadruped', height: 0.8, speed: 5, hp: 25, wild: false, food: 22, color: '#e4dccb' },
  { id: 'cattle', name: 'Cattle', rig: 'quadruped', height: 1.4, speed: 5, hp: 70, wild: false, food: 70, color: '#7a5a3c' },
  { id: 'horse', name: 'Horse', rig: 'quadruped', height: 1.6, speed: 12, hp: 60, wild: true, food: 50, color: '#5a4030' },
  { id: 'wolf', name: 'Wolf', rig: 'quadruped', height: 0.8, speed: 11, hp: 40, wild: true, predator: true, dmg: 12, food: 10, color: '#6b6a68' },
  { id: 'lion', name: 'Lion', rig: 'quadruped', height: 1.1, speed: 12, hp: 90, wild: true, predator: true, dmg: 24, food: 20, color: '#b8924e' },
  { id: 'gull', name: 'Gull', rig: 'bird', height: 0.3, speed: 10, hp: 5, wild: true, flying: true, food: 2, color: '#e8e8e8' },
];
export const FAUNA_BY_ID = Object.fromEntries(FAUNA.map((f) => [f.id, f]));
