// HOW TO PLAY — the controls (generated from the current bindings) and the core ideas. Owner: ui-core.
import { h } from '../services/dom.js';
import { menuFrame } from './frame.js';

// The core ideas; key names come from the player's current bindings (key(action, fallback)).
const concepts = (key) => [
  ['You are a god', 'You stand in the sky, as tall as the mountains. Below, a small people is trying to live. Watch them, help them, test them, or end them: the choice is always yours, and no choice is the wrong one.'],
  ['They live without you', 'The mortals gather, build, quarrel, pray and grow on their own, from stone shelters toward a capital of marble and aether. They notice what you do. Kindness breeds devotion, terror breeds fear, and both change how they live.'],
  ['Power without limit', 'Nothing you can do has a cost, a charge or a waiting time. Arm a power from the hotbar or the codex and use it as often as you like. Some powers strike once per click; others, like raising land, flow for as long as you hold the button.'],
  ['Deeds make you greater', 'Every deed, gentle or terrible, earns experience in Grace, Wrath or Wonder. Levels reveal new powers, animal forms and aspects. Only the god grows: the mortals have only what they build, and what you leave them.'],
  ['Build by your will', `Press ${key('buildPalette', 'B')} for the Divine Plans. Ordain a building and the city builds it before anything else, with its own hands and stores; it waits for what it needs, and the people grumble a little if it is not what they lack, but take pride in a temple. Hold ${key('placeRaise', 'Shift')}, or choose Raise by divine will, and it stands complete at once, free: a Wonder deed. Lay roads the same way, two clicks apiece.`],
  ['Guide the council', `Press ${key('panelCouncil', 'K')} for the council. Its elders decide what to build and who works where. Lean on their seven concerns with the sliders, or leave them be. Select any building of theirs to demolish it, raise it to its next form, have it mended first, or bless it. Leave it all alone and the city runs exactly as it always has.`],
  ['Prayers and omens', 'Mortals pray for rain, healing, victory, mercy. Answer or ignore them as you please. From time to time the story will put a decision before you, and what you decide bends the tale that follows.'],
  ['Walk among them', `Press ${key('descend', 'F')} to descend as your sacred animal (or choose any form you know in your Godhood panel, ${key('panelGod', 'G')}) to see the world at the height of a mortal, and to act with claw, wing or hoof. Press ${key('descend', 'F')} again to ascend whenever you wish. Summoned creatures obey you: select one and send it where you will.`],
  ['Every ending is a victory', 'Guide your people through the ages to an undying city, or let them fall, or unmake the world with your own hand. Each is a true ending. When a people is gone, it is gone for good; you are not. You go on to the next, with all you have learned.'],
];
const MOUSE = [
  ['Left click', 'Use the armed power, place the building or road in hand, or select a mortal, creature, beast or building'],
  ['Hold left button', 'Keep a flowing power going (raise land, grow forest, sunfire)'],
  ['Right drag', 'Rotate and tilt the view; look around in animal form'],
  ['Right click', 'Put the armed power or the building in hand away, or send a selected creature (ground: go there; enemy: attack)'],
  ['Middle drag', 'Slide the view across the land'],
  ['Mouse wheel', 'Zoom between the heavens and the rooftops'],
  ['Alt + wheel', 'Turn the building in hand'],
];

export function openHowTo(game, ui) {
  const frame = menuFrame({ title: 'How to Play', kicker: 'A short guide for a new god', wide: true, onBack: () => handle.close() });
  const input = game.input;
  const key = (action, fallback) => { let l = ''; try { l = input && input.bindingLabel ? input.bindingLabel(action) : ''; } catch { l = ''; } return l && l !== '—' ? l.split(' / ')[0] : fallback; };
  const CONCEPTS = concepts(key);
  const groups = [];
  if (input && input.ACTIONS) {
    let cur = null;
    for (const a of input.ACTIONS) {
      if (!cur || cur.name !== a.group) { cur = { name: a.group, rows: [] }; groups.push(cur); }
      // collapse the ten hotbar slots into one row
      if (/^slot\d+$/.test(a.id)) { if (a.id === 'slot1') cur.rows.push(['Hotbar powers 1 to 10', `${input.bindingLabel('slot1').split(' / ')[0]}–${input.bindingLabel('slot10').split(' / ')[0]}`]); continue; }
      cur.rows.push([a.label, input.bindingLabel(a.id)]);
    }
  }
  const keyCells = (text) => text.split(' / ').map((k, i) => [i ? h('span.eoo-dim', ' or ') : null, h('kbd.eoo-kbd', k)]);
  const table = (caption, rows, keys) => h('table.eoo-keys',
    h('caption', caption),
    h('tbody', rows.map(([what, how]) => h('tr', h('th', { scope: 'row' }, what), h('td', keys ? keyCells(how) : how)))));
  frame.body.append(h('div.eoo-howto',
    h('section.eoo-howto-concepts', { 'aria-label': 'The game in brief' }, CONCEPTS.map(([title, text]) => h('article.eoo-concept', h('h3.eoo-section-title', title), h('p', text)))),
    h('section.eoo-howto-controls', { 'aria-label': 'Controls' },
      table('Mouse', MOUSE.map(([a, b]) => [b, a]), true),
      groups.map((g) => table(g.name, g.rows, true)),
      h('p.eoo-field-desc', 'Keys can be changed under Settings, Controls. A gamepad works too: sticks to move and turn, triggers to zoom, A to cast, Start to pause; with a building in hand, A places it, X switches between ordaining and raising, and the d-pad turns it.'))));
  frame.foot.append(h('span.eoo-foot-hint', 'Tips appear as you play and can be switched off in Settings.'), h('button.eoo-btn.primary', { type: 'button', 'data-autofocus': '', onclick: () => handle.close() }, 'Understood'));
  const handle = ui.screens.push({ id: 'howto', el: frame.el, veil: 'dark', onEscape: () => handle.close() });
  return handle;
}
