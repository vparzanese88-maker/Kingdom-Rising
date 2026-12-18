// Animal forms the god can DESCEND into and walk/fly/swim the mortal world.
// rig: procedural rig family used by the renderer. loco: movement model used by the sim.
// speed / sprint in m/s. level: god level at which the form unlocks (a god's sacredForm is always unlocked).
// reaction: how mortals react when they notice the animal ('awe' raises faith, 'fear' raises fear).
// action: the form's special act (E key) — { id, name, desc }.
export const FORMS = [
  { id: 'eagle', name: 'Eagle', rig: 'bird', loco: 'fly', size: 1.0, wingspan: 2.2, speed: 16, sprint: 34, level: 2, reaction: 'awe',
    action: { id: 'screech', name: 'Screech', desc: 'A cry from heaven: mortals look up in awe; beasts scatter.' }, color: '#5a4630', accent: '#efe7d6' },
  { id: 'owl', name: 'Owl', rig: 'bird', loco: 'fly', size: 0.55, wingspan: 1.2, speed: 10, sprint: 20, level: 3, reaction: 'awe',
    action: { id: 'whisper', name: 'Whisper Wisdom', desc: 'Scholars nearby are struck by insight.' }, color: '#8a7a62', accent: '#d9d0bd' },
  { id: 'raven', name: 'Raven', rig: 'bird', loco: 'fly', size: 0.6, wingspan: 1.2, speed: 12, sprint: 24, level: 3, reaction: 'neutral',
    action: { id: 'omen', name: 'Omen', desc: 'Mortals read your flight as prophecy: devotion or dread, as their hearts lean.' }, color: '#15161c', accent: '#3a3f58' },
  { id: 'swan', name: 'Swan', rig: 'bird', loco: 'fly', size: 1.1, wingspan: 2.3, speed: 11, sprint: 22, level: 4, reaction: 'awe',
    action: { id: 'grace', name: 'Grace', desc: 'Calms quarrels and fear among those who see you.' }, color: '#f2f0ea', accent: '#e0a24a' },
  { id: 'peacock', name: 'Peacock', rig: 'bird', loco: 'walk', size: 1.0, wingspan: 1.4, speed: 4, sprint: 9, level: 4, reaction: 'awe',
    action: { id: 'display', name: 'Hundred Eyes', desc: 'Fan your train: all nearby are transfixed and their loyalty renewed.' }, color: '#1f5fa8', accent: '#3fbf8a' },
  { id: 'wolf', name: 'Wolf', rig: 'quadruped', loco: 'walk', size: 0.9, speed: 7, sprint: 16, level: 2, reaction: 'fear',
    action: { id: 'bite', name: 'Savage', desc: 'Tear at a mortal or beast in front of you.' }, color: '#6b6a68', accent: '#c9c6bf' },
  { id: 'stag', name: 'Stag', rig: 'quadruped', loco: 'walk', size: 1.5, speed: 8, sprint: 18, level: 2, reaction: 'awe',
    action: { id: 'verdure', name: 'Verdant Step', desc: 'Flowers and saplings spring where you stand; the land grows fertile.' }, color: '#8a6a45', accent: '#e9e0cc' },
  { id: 'bull', name: 'Bull', rig: 'quadruped', loco: 'walk', size: 1.7, speed: 6, sprint: 14, level: 5, reaction: 'awe',
    action: { id: 'charge', name: 'Charge', desc: 'Smash through walls, mortals and monsters alike.' }, color: '#e9e4d8', accent: '#b9a16b' },
  { id: 'horse', name: 'Horse', rig: 'quadruped', loco: 'walk', size: 1.7, speed: 9, sprint: 22, level: 3, reaction: 'awe',
    action: { id: 'rear', name: 'Strike the Earth', desc: 'Rear and strike: a spring bursts from the ground.' }, color: '#2b2a2e', accent: '#cfd6dc' },
  { id: 'lion', name: 'Lion', rig: 'quadruped', loco: 'walk', size: 1.3, speed: 7, sprint: 17, level: 6, reaction: 'fear',
    action: { id: 'roar', name: 'Roar', desc: 'All nearby flee in terror.' }, color: '#b8924e', accent: '#6e4a22' },
  { id: 'boar', name: 'Boar', rig: 'quadruped', loco: 'walk', size: 1.0, speed: 6, sprint: 15, level: 4, reaction: 'fear',
    action: { id: 'gore', name: 'Gore', desc: 'Gore whatever stands in front of you and trample crops.' }, color: '#4a3a30', accent: '#d9d0bd' },
  { id: 'serpent', name: 'Serpent', rig: 'serpent', loco: 'slither', size: 0.5, length: 4, speed: 5, sprint: 10, level: 3, reaction: 'neutral',
    action: { id: 'venom', name: 'Venom or Cure', desc: 'Bite a mortal: the faithful are healed, the faithless sicken.' }, color: '#3f5a2e', accent: '#d9c36a' },
  { id: 'dolphin', name: 'Dolphin', rig: 'dolphin', loco: 'swim', size: 1.0, length: 2.6, speed: 10, sprint: 20, level: 5, reaction: 'awe',
    action: { id: 'guide', name: 'Guide the Fleet', desc: 'Fishers and ships near you are blessed with safe passage and full nets.' }, color: '#5d7f96', accent: '#dfe8ec' },
];
export const FORM_BY_ID = Object.fromEntries(FORMS.map((f) => [f.id, f]));
