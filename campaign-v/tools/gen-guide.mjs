// Generates docs/PLAYER_GUIDE.md from the game's own data and source. Run: node gen.mjs
import fs from 'node:fs';

// Regenerates docs/PLAYER_GUIDE.md from the game's own data:  node tools/gen-guide.mjs
const ROOT = new URL('..', import.meta.url).pathname;
const R = ROOT + 'src/';
const imp = (m) => import(R + m);
const src = (f) => fs.readFileSync(R + f, 'utf8');
function grab(f, re, what) {
  const m = src(f).match(re);
  if (!m) throw new Error(`not found: ${what} in ${f}`);
  return m[1];
}
/** Evaluate `const NAME = <literal>` from a source file (plain object / array literals only). */
function literal(f, name) {
  const t = src(f);
  const i = t.indexOf('const ' + name + ' =');
  if (i < 0) throw new Error(`no const ${name} in ${f}`);
  let j = t.indexOf('=', i) + 1;
  while (/\s/.test(t[j])) j++;
  const open = t[j], close = open === '[' ? ']' : '}';
  let depth = 0, k = j, inStr = null;
  for (; k < t.length; k++) {
    const ch = t[k];
    if (inStr) { if (ch === '\\') { k++; continue; } if (ch === inStr) inStr = null; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { inStr = ch; continue; }
    if (ch === open) depth++;
    else if (ch === close) { depth--; if (depth === 0) break; }
  }
  return Function('return (' + t.slice(j, k + 1) + ')')();
}

const { GODS, DOMAINS } = await imp('sim/data/gods.js');
const P = await imp('sim/data/powers.js');
const { POWERS, POWER_BY_ID, ASPECTS, LEVEL_CAP, xpForLevel, MASTERY_USES, RENOWN_XP, RENOWN_TITLES, STARTING_POWERS, defaultStance } = P;
const { FORMS, FORM_BY_ID } = await imp('sim/data/forms.js');
const { CREATURES, CREATURE_BY_ID } = await imp('sim/data/creatures.js');
const { AGES, TIME, RESOURCES } = await imp('sim/data/ages.js');
const { BUILDINGS, BUILDING_BY_ID } = await imp('sim/data/buildings.js');
const { PEOPLES } = await imp('sim/data/peoples.js');
const { ENDINGS, endingWeight } = await imp('sim/story/endings.js');
const { buildReach } = await imp('sim/civ/will.js');
const { EMPHASES, EMPHASIS_NAME, EMPHASIS_DESC, WEIGHT_MIN, WEIGHT_MAX } = await imp('sim/civ/emphasis.js');
const { ROAD_STRETCH, TARGET_TIER, roadStretchCost } = await imp('sim/civ/roads.js');
const { ACTIONS, PAD_DEFAULTS, PAD_ACTIONS, keyLabel, padButtonLabel } = await imp('core/input.js');
const { SETTINGS_SCHEMA } = await imp('core/settings.js');
const { SAVE_SLOTS, PLAYER_SLOTS, slotLabel } = await imp('core/save.js');
const { AUTOSAVE_SECONDS } = await imp('core/loop.js');
const { QUALITY_PRESETS } = await imp('render/quality.js');
const T = await imp('ui/hud/text.js');
const { youngMult, rankMult } = await imp('sim/divine/god.js');
const { PATIENCE_GRACE, PATIENCE_RATE, PATIENCE_FLOOR } = await imp('sim/civ/ages.js');
const { OMEN_TIMEOUT_DAYS, CHAPTER_TITLES } = await imp('sim/story/engine.js');
const { PATH_INFO } = await imp('sim/story/path.js');
const { BEATS } = await imp('sim/story/beats/index.js');
const E = await imp('sim/beasts/elder.js');
const RA = await imp('sim/beasts/rampage.js');
const { LINGER_DAYS } = await imp('sim/story/titan.js');
const { TIPS } = await imp('sim/story/tips.js');

// constants that are not exported: read from the source so the guide follows the code
const MAX_OPEN = +grab('sim/living/prayers.js', /const MAX_OPEN = (\d+)/, 'MAX_OPEN');
const WEARY_DAYS = +grab('sim/story/titan.js', /const WEARY_DAYS = (\d+)/, 'WEARY_DAYS');
const SIDED_WEARY_DAYS = +grab('sim/story/titan.js', /const SIDED_WEARY_DAYS = (\d+)/, 'SIDED_WEARY_DAYS');
const BROKEN_HP = +grab('sim/story/titan.js', /const BROKEN_HP = ([\d.]+)/, 'BROKEN_HP');
const BROKEN_DAYS = +grab('sim/story/titan.js', /const BROKEN_DAYS = (\d+)/, 'BROKEN_DAYS');
const STAGGER_S = +grab('sim/beasts/elder.js', /STAGGER_S = (\d+)/, 'STAGGER_S');
const STAGGER = +grab('sim/beasts/elder.js', /const STAGGER = ([\d.]+)/, 'STAGGER');
const RAZE_REFUND = +grab('sim/civ/buildings.js', /Math\.floor\(def\.cost\[k\] \* ([\d.]+)\)/, 'raze refund');
const AUTO_LOW_MS = +grab('render/quality.js', /if \(avg > (\d+)\) next = 'low'/, 'auto low threshold');
const AUTO_STEP_MS = +grab('render/quality.js', /else if \(avg > (\d+)\) next = current === 'high'/, 'auto step threshold');
const DYN_TARGET = +grab('render/quality.js', /opts\.targetMs \|\| (\d+)/, 'dyn target');
const DYN_MIN = +grab('render/quality.js', /opts\.minScale \|\| ([\d.]+)/, 'dyn min');
const AUTO_START_SOFT = grab('render/quality.js', /let current = soft \? '(\w+)' : '\w+'/, 'auto start soft');
const AUTO_START = grab('render/quality.js', /let current = soft \? '\w+' : '(\w+)'/, 'auto start');
const HOLD_SLOT_ORDER = SAVE_SLOTS.map(slotLabel);
const MOUSE = literal('ui/menus/howto.js', 'MOUSE');
const BONUS = literal('ui/menus/newgod.js', 'BONUS');
const SITE = literal('ui/menus/newgod.js', 'SITE');
const HOMELAND = literal('ui/menus/newgod.js', 'HOMELAND');
const BLESS_BY_CAT = literal('game/controller.js', 'BLESS_BY_CAT');
const ROAD_SNAP = +grab('sim/civ/will.js', /export function snapRoad\(sim, x, z, r = (\d+)\)/, 'road snap');
const ROAD_MIN = +grab('sim/civ/will.js', /if \(len < (\d+)\) return no\('Too short/, 'road min');
const ROAD_MAX = +grab('sim/civ/will.js', /if \(len > (\d+)\) return no\('Too long/, 'road max');
const REACH_MIN = +grab('sim/civ/will.js', /return Math\.max\((\d+), townRadius\(sim\)/, 'reach min');
const REACH_ADD = +grab('sim/civ/will.js', /townRadius\(sim\) \+ (\d+) \+/, 'reach add');
const REACH_AGE = +grab('sim/civ/will.js', /townRadius\(sim\) \+ \d+ \+ (\d+) \*/, 'reach per age');
const OMEN_KEYS = src('ui/story/omen.js').includes("e.key >= '1' && e.key <= '9'") ? '1 to 9' : null;
if (!OMEN_KEYS) throw new Error('omen keys changed');
const BRUSH_MIN = grab('game/controller.js', /brushScale\s+([\d.]+) … [\d.]+/, 'brush min');
const BRUSH_MAX = grab('game/controller.js', /brushScale\s+[\d.]+ … ([\d.]+)/, 'brush max');

// ── helpers ──────────────────────────────────────────────────────────────────────────────────────
const fmt = (n) => Number(n).toLocaleString('en');
const table = (head, rows) => ['| ' + head.join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|', ...rows.map((r) => '| ' + r.join(' | ') + ' |')].join('\n');
const DOM = Object.fromEntries(DOMAINS.map((d) => [d.id, d.name]));
const RES = Object.fromEntries(RESOURCES.map((r) => [r.id, r.name.toLowerCase()]));
const cleanDesc = (d) => d.replace(/\s*\(opts[^)]*\)/g, '').trim();
const TRACK = { grace: 'Grace', wrath: 'Wrath', wonder: 'Wonder' };
const AIM = { point: 'a place', unit: 'one being', none: 'the whole land' };
const USE = { instant: 'click', channel: 'hold' };
const reach = (p) => (p.radius > 0 ? p.radius + ' m' : '—');
const kb = (codes) => codes.map((c) => '`' + keyLabel(c) + '`').join(' or ');
const pct = (v) => { const x = Math.round(v * 1000) / 10; return (Number.isInteger(x) ? x : x.toFixed(1)) + '%'; };
const TENTHS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const useOf = (p) => (p.target === 'none' ? 'at once' : USE[p.mode]);
const noDot = (t) => t.replace(/[.\s]+$/, '');
const cost = (c) => Object.keys(c || {}).length ? Object.entries(c).map(([k, v]) => `${v} ${RES[k] || k}`).join(', ') : 'free';
const ageName = (i) => AGES[i].name;
const powerName = (id) => (POWER_BY_ID[id] ? POWER_BY_ID[id].name : id);
const sacredOf = Object.fromEntries(GODS.map((g) => [g.sacredForm, g.name]));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const listAnd = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

// sanity: every god's hotbar holds only level-1 powers and its own signature
for (const g of GODS) for (const id of g.hotbar) {
  const p = POWER_BY_ID[id];
  if (!p || (p.signature && p.god !== g.id) || (!p.signature && p.level > 1)) throw new Error(`hotbar of ${g.id}: ${id} is not known from the start`);
}

const out = [];
const w = (...lines) => out.push(...lines);

// ── title ────────────────────────────────────────────────────────────────────────────────────────
w(`# Eyes of Olympus: Player Guide`, '',
  `You are a god of ancient Greece, as tall as the mountains, watching a small people try to live. They gather, build,`,
  `pray, quarrel and grow on their own, from hide shelters to a magical capital of crystal and light. You can help`,
  `them, test them, ignore them or end them. Nothing you do has a cost, a cooldown or a charge, and there is no wrong`,
  `way to play: keeping a people alive through the six ages is a victory, and so is ending them on purpose.`, '',
  `This guide covers everything from the first click to the last ending. The tables are generated from the game's own`,
  `data, so names and numbers match what you see in play. Key names are the defaults; you can change any of them in`,
  `**Settings → Controls**, and the in-game How to Play screen always shows your current keys.`, '');

const SECTIONS = [
  ['getting-started', 'Getting started'],
  ['the-title-menu-and-saving', 'The title menu and saving'],
  ['choosing-a-god-and-a-people', 'Choosing a god and a people'],
  ['camera-and-controls', 'Camera and controls'],
  ['a-tour-of-the-screen', 'A tour of the screen'],
  ['your-powers', 'Your powers'],
  ['experience-levels-and-growth', 'Experience, levels and growth'],
  ['animal-forms-walking-among-them', 'Animal forms: walking among them'],
  ['creatures-of-legend', 'Creatures of legend'],
  ['weather', 'Weather'],
  ['reshaping-the-land', 'Reshaping the land'],
  ['divine-plans-and-the-council', 'Divine Plans and the Council'],
  ['the-six-ages', 'The six ages'],
  ['prayers-and-the-life-of-the-city', 'Prayers and the life of the city'],
  ['the-story-omens-and-choices', 'The story, omens and choices'],
  ['the-titan', 'The Titan'],
  ['endings', 'Endings'],
  ['when-a-people-falls', 'When a people falls'],
  ['settings-and-accessibility', 'Settings and accessibility'],
  ['performance', 'Performance'],
  ['faq', 'FAQ'],
];
w('## Contents', '', ...SECTIONS.map(([a, t], i) => `${i + 1}. [${t}](#${a})`), '');

// ── 1. getting started ──────────────────────────────────────────────────────────────────────────
w('## Getting started', '',
  `1. **Open \`index.html\`.** A double-click on the file is enough: there is nothing to install, no server and no`,
  `   internet connection. Use a recent desktop browser with WebGL 2 (Chrome, Edge, Firefox or Safari).`,
  `2. The page runs the prebuilt game in the \`dist/\` folder next to it (\`dist/game.js\` and \`dist/game.css\`).`,
  `   Keep \`index.html\` and \`dist/\` together if you copy the game somewhere. The \`dist/\` build is refreshed for`,
  `   every release, so a fresh copy of the release folder is always complete.`,
  `3. Sound starts after your first click or key press (browsers do not let a page make sound before that; a gamepad`,
  `   button counts too).`,
  `4. Choose **New God**, pick a god, a people and (if you like) a world seed, and the world rises.`, '',
  `The game never touches the network. Everything you see and hear is made by the game's own code while it runs.`, '');

// ── 2. title menu and saving ────────────────────────────────────────────────────────────────────
w('## The title menu and saving', '',
  'The title screen floats over a living world. Its buttons:', '',
  table(['Button', 'What it does'], [
    ['**Continue**', 'Loads your most recent save (shown with its god, city, age and year). Only appears once a save exists.'],
    ['**New God**', 'Starts a new run in three steps: the god, the people, the world (see below).'],
    ['**Load**', 'Opens the save slots. Only appears once a save exists.'],
    ['**Settings**', 'Graphics, audio, controls, accessibility and gameplay options.'],
    ['**How to Play**', 'The core ideas in brief, and every control with your current keys.'],
    ['**Credits**', 'Who made what. The only third-party code is three.js (MIT licence).'],
  ]), '',
  `In play, \`${keyLabel('Escape')}\` (when nothing else is open) brings up the **pause menu**: Resume, Save, Load, Settings,`,
  'How to Play and Exit to Title. Time stops while it is open.', '',
  `### The ${SAVE_SLOTS.length} save slots`, '',
  `There are ${SAVE_SLOTS.length} slots: ${listAnd(HOLD_SLOT_ORDER.map((s) => '**' + s + '**'))}.`, '',
  table(['Slot', 'How it is filled'], [
    ['**Autosave**', `Written every ${AUTOSAVE_SECONDS / 60} real minutes of play, when you exit to the title, and (as a last attempt) when the page is closed, as long as **Settings → Gameplay → Autosave** is on (it is by default).`],
    ['**Quick save**', `\`${keyLabel('F5')}\` saves here in a moment; \`${keyLabel('F9')}\` loads it back (you are asked first if that would throw away unsaved progress).`],
    [`**Slot ${PLAYER_SLOTS[0]}** to **Slot ${PLAYER_SLOTS[PLAYER_SLOTS.length - 1]}**`, 'Your own slots. Each new run is kept in the numbered slot you pick when you found the world (the first free one is chosen for you); the autosave also writes to it. Use **Save** in the pause menu to keep a copy in any slot.'],
  ]), '',
  'Each slot card shows the god and level, the city, the people, the age, the year, the number of souls and their',
  'fate. From the Save/Load screen you can also **Export** a slot to a `.json` file in your downloads and **Import** a',
  'file back (into a chosen slot, or the first free one), on this computer or another. Overwriting or deleting a slot',
  'always asks first.', '',
  'Saves live inside your browser (IndexedDB, falling back to localStorage). If the browser refuses both, for example in',
  'some private windows, the game keeps the save in memory for this session only and tells you so: export it before you',
  'close the tab. Saves belong to the browser you play in; use Export and Import to move them.', '');

// ── 3. choosing ─────────────────────────────────────────────────────────────────────────────────
w('## Choosing a god and a people', '',
  '**New God** has three steps: *Who are you?* (the god), *Whom will you watch over?* (the people) and *Where does it',
  'begin?* (the world seed and the save slot). The seed is optional: any word or number will do, the same seed always',
  'raises the same land, and **Cast lots** rolls a random one.', '',
  '### The twelve gods', '',
  'Every god can learn every power except the other gods\' signatures. What differs is the **signature power** (known',
  'from the first moment and only theirs), the **sacred animal** (the one form known from the start), the **domains**',
  'in which their experience comes faster (the multiplier applies to experience earned with powers of that domain),',
  'and the ten powers on their starting hotbar.', '',
  table(['God', 'Faster experience in', 'Signature power', 'Sacred animal', 'Starting hotbar (keys 1 to 0)'],
    GODS.map((g) => [
      `**${g.name}**, ${g.epithet}`,
      Object.entries(g.affinity).map(([d, v]) => `${DOM[d]} ×${v}`).join(', '),
      POWER_BY_ID[g.signature].name,
      FORM_BY_ID[g.sacredForm].name,
      g.hotbar.map(powerName).join(' · '),
    ])), '',
  'The signature powers in full:', '',
  table(['God', 'Signature', 'Aim', 'Reach', 'Feeds', 'What it does'],
    GODS.map((g) => { const p = POWER_BY_ID[g.signature]; return [g.name, `**${p.name}**`, AIM[p.target], reach(p), TRACK[p.align], cleanDesc(p.desc)]; })), '',
  '### The four peoples', '',
  'Every people begins with hide shelters around a single fire. Their homeland and nature shape the early game.', '',
  table(['People', 'Homeland', 'Nature', 'About them'],
    PEOPLES.map((p) => [
      `**${p.name}**, ${p.title}`,
      `${SITE[p.site] || p.site}. ${HOMELAND[p.site] || ''}`,
      Object.entries(p.bonus).map(([k, v]) => `${v >= 1 ? '+' : '−'}${Math.round(Math.abs(v - 1) * 100)}% ${BONUS[k] || k}`).join(', '),
      p.blurb,
    ])), '');

// ── 4. controls ─────────────────────────────────────────────────────────────────────────────────
const CTX = { divine: 'in the sky', form: 'in an animal body', any: '' };
const groups = [];
for (const a of ACTIONS) {
  let g = groups.find((x) => x.name === a.group);
  if (!g) { g = { name: a.group, rows: [] }; groups.push(g); }
  if (/^slot\d+$/.test(a.id)) {
    if (a.id === 'slot1') {
      const s = ACTIONS.filter((x) => /^slot\d+$/.test(x.id));
      g.rows.push(['Hotbar powers 1 to 10', `${s.map((x) => '`' + keyLabel(x.keys[0]) + '`').join(' ')} (or the number pad)`, '']);
    }
    continue;
  }
  g.rows.push([a.label, kb(a.keys), CTX[a.context]]);
}
const padRows = Object.keys(PAD_DEFAULTS).map(Number).sort((a, b) => a - b).map((i) => {
  const id = PAD_DEFAULTS[i];
  const a = PAD_ACTIONS.find((x) => x.id === id);
  return ['`' + padButtonLabel(i) + '`' + (/stick/.test(padButtonLabel(i)) ? ' (press)' : ''), a ? a.label : id];
});
w('## Camera and controls', '',
  '### Mouse', '',
  table(['Mouse', 'What it does'], MOUSE.map(([what, how]) => [what, how])), '',
  '`Ctrl` + wheel turns the building in hand too. The wheel zooms toward the point under the cursor. **Settings → Controls** has *Invert zoom*, *Camera speed* and',
  '*Pan at screen edges* (off by default).', '',
  '### Keyboard', '',
  'Every action has room for two keys. Some keys mean one thing in the sky and another in an animal body; the third',
  'column says where a key applies when it matters.', '');
for (const g of groups) w(`**${g.name}**`, '', table(['Action', 'Keys', 'Where'], g.rows), '');
w(`\`${keyLabel('Space')}\` pauses time while you are in the sky and climbs, flaps or jumps in a body. \`${keyLabel('ShiftLeft')}\` held`,
  'raises a building by divine will while you place one, and sprints in a body. In the sky `E` turns the camera; in a',
  'body it is the animal\'s own act.', '',
  'With a power armed, `Esc` puts it away. With nothing armed, it closes, in order: the building or road in your hand',
  '(the first end of a road, then the tool), the enlarged map, open panels, your selection, and finally opens the pause',
  'menu.', '',
  '### Gamepad', '',
  'A standard gamepad works on its own, menus included (d-pad or left stick to move, `A` to choose, `B` to go back).',
  'The **left stick** pans the view (or moves your animal), the **right stick** turns and tilts, and the **triggers**',
  '(`LT`/`RT`) zoom; these keep their roles. While the pad is in use, a reticle marks the centre of the view: that is',
  'where powers land and what `A` selects. The buttons, by default:', '',
  table(['Button', 'Action'], padRows), '',
  'With a building in hand, `A` places it, `X` switches between ordaining and raising, the d-pad left and right turn it',
  'and `B` puts it away. Every button except the triggers can be rebound in **Settings → Controls → Gamepad**; the',
  'Divine Plans, Council, map, prayers and other panels can be given any free button there.', '');

// ── 5. HUD ──────────────────────────────────────────────────────────────────────────────────────
const TOGGLES = [['God', 'panelGod'], ['Civilization', 'panelCiv'], ['Codex', 'codex'], ['Divine Plans', 'buildPalette'], ['Council', 'panelCouncil'], ['Chronicle', 'panelChronicle'], ['Prayers', 'panelPrayers'], ['Map', 'panelMap']];
const keyOfAction = (id) => keyLabel(ACTIONS.find((a) => a.id === id).keys[0]);
w('## A tour of the screen', '',
  `\`${keyOfAction('toggleHud')}\` hides the whole interface and brings it back, for when you only want to watch. Hover over`,
  'almost anything for a tooltip.', '',
  '**Top bar, left: the city and its age.** The city\'s name and an age medal with its numeral. The bar under it fills',
  'toward the next age; hover to see the checklist of what the next age asks for, and click to open the Civilization',
  'panel.', '',
  `**Top bar, middle: stores and mood.** The seven stores (${RESOURCES.map((r) => r.name).join(', ')}) with an arrow`,
  'showing whether each is rising or falling, then the people and their housing. Hover a store for its daily change;',
  'the food tooltip warns when the stores are full (more food spoils) or nearly empty. Below are five meters, each out',
  'of 100:', '',
  table(['Meter', 'What it tells you'], T.METERS.map((m) => [`**${m.name}**`, m.tip])), '',
  `**Top bar, right: time and panels.** A dial for the time of day, the date (Divine Year and season) and the weather`,
  '(hover for temperature, wind, cloud, drought and snow, and whether this weather is your doing). Then the pause button,',
  `the speeds ${TIME.SPEEDS.filter((s) => s > 0).map((s) => s + '×').join(', ')}, and buttons for the panels:`,
  TOGGLES.map(([n, id]) => `${n} (\`${keyOfAction(id)}\`)`).join(', ') + ', and the Menu.', '',
  `A day lasts ${TIME.DAY_SECONDS} seconds at 1× (two real minutes); there are ${TIME.DAYS_PER_SEASON} days to a season and ${TIME.DAYS_PER_YEAR} days`,
  `to a year (${TIME.SEASONS.join(', ')}). This is your own count of years: mortals keep theirs, and a long mortal life`,
  'spans some twenty of yours.', '',
  '**Left column.** The **inspect panel** for whatever you have selected (a mortal, a building, a creature, an animal or',
  'a rival town), with a button to follow it with the camera, and below it the **event feed**: what the world is doing.',
  'Click an entry that has a place to fly there.', '',
  '**Right column.** The **minimap** (click or drag on it to move the view; `M` enlarges it), the **prayers** list and',
  'the **creature list** (every creature of legend abroad, yours first; click a row to select it and fly to it). On the',
  'map, markers differ by shape as well as colour: guard ▲, roam ●, ravage ◆, prayer ✦, rival town ◇.', '',
  '**Bottom left: the god plate.** Your god, level and the three experience tracks. Click it, or press `G`, for the',
  'God panel (see [Experience, levels and growth](#experience-levels-and-growth)).', '',
  '**Bottom centre: the hotbar.** Ten power slots (`1` to `0`), the **Descend** button with its form picker, and the',
  '**Codex** button. Drag powers from the codex onto the bar to arrange it. When a power is armed, a **context strip**',
  'appears above the bar: the brush size for flowing powers, the stance for summons, the shape or variant for powers',
  'that have one, and a button to put the power away.', '',
  '**Panels.** The **Codex** (`Tab`) lists every power by domain, searchable, plus the bestiary of creatures; click a',
  'power to arm it, drag it onto the hotbar, or use its **+** button to put it in a slot. The **Civilization** panel (`C`) is the people at a glance: the road through the six ages, what',
  'they have built, what they do all day, and their neighbours. The **Chronicle** (`J`) holds the story so far.',
  '**Divine Plans** (`B`) and the **Council** (`K`) are described [below](#divine-plans-and-the-council).', '',
  '**Floating feedback.** Experience numbers rise from your deeds; level-ups, new powers and new forms get a banner;',
  'occasional tips appear in a small box (they can be switched off); story narration appears as cards at the bottom',
  'centre and age title cards announce each new age.', '');

// ── 6. powers ───────────────────────────────────────────────────────────────────────────────────
w('## Your powers', '',
  '**There are no cooldowns, no mana, no charges and no waiting.** Every power you know can be used as often as you',
  'like, whenever you like. Levels decide which powers you know; use and aspects decide how strong they are.', '',
  '### Using a power', '',
  `1. Arm it: press its hotbar key, click it on the hotbar, or click it in the codex (\`${keyOfAction('codex')}\`).`,
  '2. Aim and use it. Powers come in three kinds of aim:',
  '   - **A place**: click the land or sea. A ring shows the reach.',
  '   - **One being**: click a mortal, creature or building (it falls back to the nearest within a few metres).',
  '   - **The whole land**: these act the moment you choose them; there is nothing to aim.',
  '3. Most powers act **once per click**. A few **flow while you hold** the button: Raise Land, Sink Land, Level Ground,',
  `   Sacred Grove and Glare of Helios. \`[\` and \`]\` change the size of your hand for these (from ×${BRUSH_MIN} to ×${BRUSH_MAX}).`,
  '   If holding is awkward, turn off **Settings → Accessibility → Hold to channel**: then one click starts the flow',
  '   and another stops it.',
  '4. Right click or `Esc` puts the power away.', '',
  'Some powers ask one more question in the context strip before you use them:', '',
  table(['Power', 'Choices'], [
    ...Object.entries(T.SHAPES).map(([id, list]) => [powerName(id), list.map((s) => `**${s.name}**: ${s.tip}`).join('<br>')]),
    ...Object.entries(T.VARIANTS).map(([id, list]) => [powerName(id), list.map((s) => `**${s.name}**: ${s.tip}${Number.isFinite(s.minAge) ? ` Useful from the ${ageName(s.minAge)}.` : ''}`).join('<br>')]),
    ['Every summon', 'The stance of the creature: **Guard**, **Roam** or **Ravage** (see [Creatures of legend](#creatures-of-legend)).'],
  ]), '',
  'Turn of the Seasons cast with no season chosen turns the wheel one step.', '',
  '### The powers by domain', '',
  '*Level* is the god level at which a power becomes known. *Reach* is the base radius; it grows with mastery and some',
  'aspects. *Feeds* is the experience track the deed earns. Summoning powers are listed under',
  '[Creatures of legend](#creatures-of-legend); signatures are listed with [the gods](#the-twelve-gods).', '');
for (const d of DOMAINS) {
  const list = POWERS.filter((p) => p.domain === d.id && !p.signature && !p.id.startsWith('summon_')).sort((a, b) => a.level - b.level);
  if (!list.length) continue;
  w(`#### ${d.name}`, '', table(['Power', 'Level', 'Aim', 'Use', 'Reach', 'Feeds', 'What it does'], list.map((p) => [
    `**${p.name}**${p.worldEnder ? ' (ends the world)' : p.ultimate ? ' (ultimate)' : ''}`, String(p.level), AIM[p.target], useOf(p), reach(p), TRACK[p.align], cleanDesc(p.desc),
  ])), '');
  if (d.id === 'beasts') w(`Summoning powers also belong to this domain: ${POWERS.filter((p) => p.domain === 'beasts' && p.id.startsWith('summon_')).length} of them, one per creature.`, '');
}
const enders = POWERS.filter((p) => p.worldEnder).map((p) => `**${p.name}** (level ${p.level})`);
w(`${listAnd(enders)} end the world: the people are gone for good, and the run ends with the Kataklysm ending (a win).`,
  'The game says so plainly in the tooltip before you use them.', '');

// ── 7. XP ───────────────────────────────────────────────────────────────────────────────────────
const levelRows = [];
for (let n = 1; n <= LEVEL_CAP; n++) {
  const pw = n === 1 ? STARTING_POWERS : POWERS.filter((p) => !p.signature && p.level === n).map((p) => p.id);
  const fm = FORMS.filter((f) => f.level === n);
  levelRows.push([String(n), fmt(xpForLevel(n)), pw.map(powerName).join(', ') || '—', fm.map((f) => f.name).join(', ') || '—']);
}
const masteryRows = MASTERY_USES.map((u, i) => [String(i + 1), u === 0 ? 'from the first use' : `${u} uses`, `+${Math.round((rankMult(i + 1) - 1) * 100)}%`]);
w('## Experience, levels and growth', '',
  'Only the god grows. Mortals have only what they build and what you leave them.', '',
  '### Three tracks', '',
  table(['Track', 'Earned by'], T.TRACKS.map((t) => [`**${t.name}**`, t.blurb])), '',
  'Every deed, gentle or terrible, earns experience on one of the three tracks, and each power\'s *Feeds* column says',
  'which. Experience comes from **what a deed actually changes in the world**, not from the click: a healing that heals',
  'no one earns nothing. Answered prayers, finished works, omens answered, ages reached and endings all pay too.', '',
  '**Your level comes from the total of all three tracks**, so you can rise by any road: a merciful god, a terrible',
  'one and a builder all reach the same powers. The tracks matter for how the world sees you (they pull your',
  'alignment toward mercy or wrath) and for the story.', '',
  'Experience is multiplied by:', '',
  `- your god's **domain affinity** when the deed is done with a power of that domain (for example Zeus ×${GODS.find((g) => g.id === 'zeus').affinity.sky} with sky powers);`,
  `- the **young god** boost: ×${youngMult(1)} at level 1, easing to ×1 at level 6, so the first unlocks arrive within minutes (it never applies to killing, or to the reward for an ending);`,
  '- the aspects Mythmaker (all experience), Reaper (deaths you cause) and The God Who Answers (answered prayers).', '',
  `### Levels (cap ${LEVEL_CAP})`, '',
  `The total experience needed to reach level *n* is 60 × (*n* − 1)^1.9, rounded. Each level brings one **skill point**`,
  'and whatever powers and forms that level opens. Your god\'s signature power and sacred animal are known from the start',
  'whatever the level.', '',
  table(['Level', 'Total XP', 'New powers', 'New animal forms'], levelRows), '',
  `**Beyond level ${LEVEL_CAP}** you keep growing in *renown*: every further ${fmt(RENOWN_XP)} experience is a mark of renown, which`,
  'brings one more skill point (while there are aspect ranks left to buy) and a title the chronicle uses:',
  RENOWN_TITLES.map((t) => '*' + t + '*').join(', ') + ', and after that "Renowned *n* times over".', '',
  '### Mastery', '',
  'Each power ranks up with use. Mastery is progress, not a charge: the pips you see under a power only count toward',
  'its next rank.', '',
  table(['Rank', 'Reached after', 'Reach and strength'], masteryRows), '',
  '### Aspects', '',
  'Skill points buy **aspects**, lasting talents, in the God panel (`G`). The panel also shows your deeds, your animal',
  'forms (click a known one to descend as it) and the chronicle of the peoples you have watched over.', '',
  table(['Tree', 'Aspect', 'Ranks', 'Effect'], ASPECTS.map((a) => [TRACK[a.tree], `**${a.name}**`, String(a.max), a.desc])), '');

// ── 8. forms ────────────────────────────────────────────────────────────────────────────────────
const LOCO = { fly: 'flies', walk: 'walks', slither: 'slithers', swim: 'swims' };
const REACT = { awe: 'awe (devotion rises)', fear: 'fear (dread rises)', neutral: 'nothing in particular' };
const formKeys = ['panForward', 'panLeft', 'panBack', 'panRight'].map((id) => '`' + keyOfAction(id) + '`').join(' ');
w('## Animal forms: walking among them', '',
  `Press \`${keyOfAction('descend')}\` (or the **Descend** button) to leave the sky and walk, fly or swim the world as an animal, at the`,
  `place under the cursor (or the centre of the view). Press \`${keyOfAction('descend')}\` again to ascend whenever you wish. \`${keyOfAction('descend')}\``,
  'takes the form you used last, or your sacred animal; to choose another, open the picker on the Descend button or click',
  'a known form in the God panel.', '',
  `In a body: ${formKeys} move (relative to the camera), \`Shift\` runs, \`Space\` climbs, flaps or jumps, \`X\` or \`Ctrl\``,
  'descends or dives, `E` is the animal\'s own act, and a right drag looks around. Your body moves in real time whatever',
  'the game speed. Your powers still work: arm one and click as usual.', '',
  'Fliers arrive in the air above the spot; the dolphin goes to the nearest deep water; walkers land on the nearest clear',
  'ground. Mortals who notice you react as the table says, and once in a while one of them recognises what you are.', '',
  table(['Form', 'Level', 'Moves', 'Speed / run (m/s)', 'Mortals feel', 'Its act (E)', 'Sacred to'], FORMS.map((f) => [
    `**${f.name}**`, String(f.level), LOCO[f.loco] || f.loco, `${f.speed} / ${f.sprint}`, REACT[f.reaction] || f.reaction, `**${f.action.name}**: ${f.action.desc}`, sacredOf[f.id] || '—',
  ])), '',
  'Every god knows their sacred animal from the start; the others open at the level shown. The aspect **Many Forms**',
  'gives you every form at once, and **Swift Descent** makes them faster.', '',
  `**Possess Creature** (level ${POWER_BY_ID.possess.level}) lets you enter a creature of legend and wear it the same way; \`${keyOfAction('descend')}\` leaves it.`, '');

// ── 9. creatures ────────────────────────────────────────────────────────────────────────────────
const summons = POWERS.filter((p) => p.id.startsWith('summon_')).sort((a, b) => a.level - b.level);
const otherCreatures = CREATURES.filter((c) => !summons.some((p) => p.creature === c.id));
const bringers = (cid) => POWERS.filter((p) => p.creature === cid && !p.id.startsWith('summon_')).map((p) => `${p.name}${p.god ? ' (' + GODS.find((g) => g.id === p.god).name + ')' : ''}`);
w('## Creatures of legend', '',
  'Summoning powers call a creature of myth into the world where you click. Before you click, the context strip lets you',
  'choose its **stance**; if you choose nothing, it takes the default shown below.', '',
  table(['Stance', 'Meaning'], [...T.STANCES, T.FOLLOW_STANCE].map((s) => [`**${s.name}**`, s.tip + (s.id === 'follow' ? ' Only for a creature already in the world.' : '')])), '',
  table(['Creature', 'Summon at level', 'Default stance', 'Height', 'Health', 'Damage', 'Moves', 'Notes'], summons.map((p) => {
    const c = CREATURE_BY_ID[p.creature];
    const notes = [c.desc];
    if (c.pack) notes.push(`Comes as a flock of ${c.pack}.`);
    if (/Cast on the sea/.test(p.desc)) notes.push('Must be cast on the sea.');
    return [`**${c.name}**`, String(p.level), T.STANCES.find((s) => s.id === defaultStance(p.id)).name, `${c.height} m`, fmt(c.hp), String(c.dmg), c.loco, notes.join(' ')];
  })), '',
  '**Giving orders.** Click one of your creatures (or its row in the creature list) to select it. The inspect panel then',
  'offers the four stances, a switch to **order them together** (every creature of that kind that serves you), and',
  '**Possess** and **Banish**. With a creature selected, right click the ground to send it there, or right click an enemy',
  'to set it on them (`X` on a gamepad).', '',
  '**Leashes slip.** A creature whose nature is to ravage may turn on mortals even when set to guard. Command it back,',
  'banish it, or take the aspect **Shepherd of Monsters**, under which guards never turn on mortals.', '',
  `**Banish** (level ${POWER_BY_ID.banish.level}) returns any creature you summoned, or any monster, to myth.`, '',
  'Some creatures cannot be summoned from the codex:', '',
  table(['Creature', 'How it appears', 'Health', 'About'], otherCreatures.map((c) => [
    `**${c.name}**`, c.id === 'titan' ? 'The finale (see [The Titan](#the-titan))' : listAnd(bringers(c.id)) || 'the wild', fmt(c.hp), c.desc,
  ])), '',
  'Wild monsters also come out of the wild on their own. Your soldiers will fight them; so can your powers, your own',
  'creatures, or you in person.', '');

// ── 10. weather ─────────────────────────────────────────────────────────────────────────────────
const wx = POWERS.filter((p) => ['rain', 'clear', 'fog', 'storm', 'snow', 'rainbow'].includes(p.id));
w('## Weather', '',
  `The sky has weather of its own, following the seasons: ${Object.entries(T.WEATHER_NAME).filter(([k]) => k !== 'ash').map(([, v]) => v).join(', ').toLowerCase()}; and ash falls after an eruption. You can overrule it:`, '',
  table(['Power', 'Level', 'Effect'], wx.map((p) => [`**${p.name}**`, String(p.level), cleanDesc(p.desc)])), '',
  'Weather you call holds for a few days, longer as your mastery of that power grows, and then the season takes the sky',
  'back; call it again whenever you like. The weather tooltip in the top bar tells you when the weather is your doing.', '',
  `Demeter's **${POWER_BY_ID.sig_demeter.name}** goes further: it holds a season (spring, summer, autumn or winter) until you`,
  `release it. Apollo's **${POWER_BY_ID.sig_apollo.name}** drives night into day.`, '',
  'Rain matters: it waters the crops and slows fire, and your own rain puts fire out. Drought, snow and storms all bite',
  'into the harvest.', '');

// ── 11. land ────────────────────────────────────────────────────────────────────────────────────
const land = ['raise', 'lower', 'smooth', 'forest', 'fertile', 'spring', 'ore_gift', 'quake', 'meteor', 'volcano'].map((id) => POWER_BY_ID[id]);
w('## Reshaping the land', '',
  'The land is yours to sculpt, from the first minute.', '',
  table(['Power', 'Level', 'Use', 'Reach', 'Effect'], land.map((p) => [`**${p.name}**`, String(p.level), useOf(p), reach(p), cleanDesc(p.desc)])), '',
  `- Hold the button to keep shaping; \`[\` and \`]\` set the size of your hand (×${BRUSH_MIN} to ×${BRUSH_MAX}).`,
  '- Sink land below the sea to make harbours, lakes and moats; raise it out of the sea to make causeways and islands.',
  '- Level Ground makes fine building land. The city levels its own building sites too.',
  '- Veins of the Earth seeds stone from the start, ore from the ' + ageName(T.VARIANTS.ore_gift.find((v) => v.id === 'ore').minAge) + ', marble from the ' + ageName(T.VARIANTS.ore_gift.find((v) => v.id === 'marble').minAge) + ' and crystal from the ' + ageName(T.VARIANTS.ore_gift.find((v) => v.id === 'crystal').minAge) + '. You may give a gift early; it simply lies unworked until they can use it.',
  '- The aspect **World-Shaper** makes sculpting faster and wider; **Aftershock** widens earthquakes, falling stars and waves.', '');

// ── 12. Divine plans & council ──────────────────────────────────────────────────────────────────
const tierWord = ['a trodden path', 'a cart road', 'a paved road'];
const stoneCost = cost(roadStretchCost(0)), laterCost = cost(roadStretchCost(1));
w('## Divine Plans and the Council', '',
  'The city runs itself: its council of elders decides what to build and who works where. You may take a hand in that as',
  'much or as little as you like. **A god who never opens these panels leaves the city exactly as it would have been.**',
  'None of it costs you anything or has a cooldown; the city pays for what it is asked to build.', '',
  `### Divine Plans (\`${keyOfAction('buildPalette')}\`)`, '',
  'The palette lists every building of the current age and earlier, grouped by kind, with its cost, size and what it',
  'does; later buildings are shown locked with the age that brings them. Click one to take it in your hand: a ghost',
  'shows where it would stand (green where it can, red where it cannot, gold when raising), with the reason in the strip',
  'at the bottom of the screen. Then choose how it comes to be:', '',
  '- **Ordain** (a sacred plan): the city builds it before anything else, with its own builders and its own stores, and',
  '  waits for materials like any site. The people grumble a little (devotion dips, dread rises) if they are hungry or',
  '  sleeping without roofs and you ask for something that is not food or homes; they take pride in a building of faith.',
  '  When they finish it you earn Wonder experience.',
  `- **Raise by divine will** (choose it in the palette, or hold \`${keyOfAction('placeRaise')}\` while you click): it stands complete at once, at no`,
  '  cost to the city. A Wonder deed: bigger works earn more, and each further work raised on the same day earns a little',
  '  less (never nothing).', '',
  `A new building faces the hearth until you turn it: \`${keyOfAction('rotatePlacement')}\`, or \`Alt\`/\`Ctrl\` + wheel in 15° steps. Left click places it and keeps`,
  'the tool in hand for the next one; right click or `Esc` puts it away.', '',
  'Where a building may stand:', '',
  `- within the people's reach: ${REACH_MIN} paces from the hearth at the least, and more as the town grows (the town's radius + ${REACH_ADD}, + ${REACH_AGE} per age);`,
  '- not in water, not on ground that is too steep, not over another building, a ruin or a resource;',
  '- fields and folds of the city make way; uneven ground under the footprint is levelled;',
  '- buildings that need a place say so: shore buildings need open water beside them, the woodcutter needs woods close by, quarries and mines need their vein (stone, ore, marble or crystal), fields need good soil;',
  '- ring walls (Palisade, City Wall, Great Wall) always stand round the city centre, and a city has one: raise it to the next wall instead;',
  '- buildings with a limit (for example one Agora) say so in the palette.', '',
  '**Roads.** **Lay a road** in the palette, then click where it begins and where it ends; each click carries on from the',
  `last, and ends join any road within ${ROAD_SNAP} paces. A road is ${ROAD_MIN} to ${ROAD_MAX} paces long, cannot cross open water or`,
  'climb too steeply, and must stay within reach of the city. **Ordained**, the builders lay it a stretch of',
  `${ROAD_STRETCH} paces at a time, paying ${stoneCost} a stretch in the ${ageName(0)} and ${laterCost} after; it is ${tierWord[TARGET_TIER[0]]} in the ${ageName(0)},`,
  `${tierWord[TARGET_TIER[1]]} in the ${ageName(1)} and the ${ageName(2)}, and ${tierWord[TARGET_TIER[3]]} from the ${ageName(3)}. **Raised**, it is paved at once.`, '',
  '### Acting on a single building', '',
  'Select any building of your people (left click, with no power armed). The inspect panel offers:', '',
  table(['Verb', 'What happens'], [
    ['**Demolish**', `The citizens tear it down over a while, and ${TENTHS[Math.round(RAZE_REFUND * 10)]} tenths of its cost go back to the stores. You can spare it until the last stone is gone. An unfinished site is **abandoned** instead (what was brought to it is returned), and a ruin is **cleared**. The Great Hearth cannot be put out.`],
    ['**Upgrade now**', 'By divine will it becomes its next form at once (a Hide Shelter becomes a Roundhouse, and so on), at no cost to the city. A Wonder deed. The next form must belong to an age the people have reached.'],
    ['**Prioritise repair**', 'It is mended before anything else. A ruin is rebuilt; an unfinished site is hurried.'],
    ['**Bless**', 'Pours your best known blessing for that kind of building on it and its neighbours (the first of the list that you know): ' + Object.entries(BLESS_BY_CAT).map(([cat, ids]) => `${(T.CAT_NAME[cat] || cat).toLowerCase()}: ${ids.map(powerName).join(', else ')}`).join('; ') + '.'],
  ]), '',
  `### The Council (\`${keyOfAction('panelCouncil')}\`)`, '',
  'The Council panel shows what the council wants most right now (and how many it has against how many it wants), the',
  'works you have ordained and what they are still waiting for, buildings being torn down, and seven sliders: your',
  `emphasis on each of the council's concerns, from ${pct(WEIGHT_MIN)} to ${pct(WEIGHT_MAX)}. **100% is the council's own judgement.** Higher`,
  'means they want more of it, and sooner; lower means less, and later. They still keep themselves fed and housed.', '',
  table(['Concern', 'Covers'], EMPHASES.map((k) => [`**${EMPHASIS_NAME[k]}**`, EMPHASIS_DESC[k]])), '',
  '**Leave them be** hands everything back to the council: your emphases are set aside (and kept for later) and nothing',
  'you ordained jumps the queue. Ordaining or raising anything, or moving a slider, takes up your hand again.', '');

// ── 13. ages ────────────────────────────────────────────────────────────────────────────────────
const bname = (id) => BUILDING_BY_ID[id].name;
w('## The six ages', '',
  'A people climbs through six ages as it grows in numbers, knowledge and great works. Each age brings new buildings, a',
  'new way to travel and a new chapter of the story. Hover the age medal in the top bar to see what is still missing.', '',
  table(['Age', 'Travel', 'People', 'Knowledge', 'Buildings needed', 'Other'], AGES.map((a, i) => {
    const r = a.requires;
    if (!r) return [`${a.numeral}. **${a.name}**`, a.travel, '—', '—', 'the final age', '—'];
    return [`${a.numeral}. **${a.name}**`, a.travel, fmt(r.pop), fmt(r.knowledge), r.buildings.map(bname).join(', '), r.aether ? `${r.aether} aether` : '—'];
  })), '',
  'The figures are what a people must have to **leave** that age for the next. A later form of a building counts for the',
  `one it grew from. A small city left to itself is not stuck for ever: once everything except the number of people is in`,
  `place, the crowd an age asks for starts to shrink after ${PATIENCE_GRACE} days, by ${(PATIENCE_RATE * 100).toFixed(2)}% a day, down to ${pct(PATIENCE_FLOOR)} of the figure.`, '',
  ...AGES.map((a) => `- **${a.name}.** ${a.blurb} *${a.travelDesc}*`), '',
  '### Buildings by age', '',
  '*Labour* is builder-seconds of work. *Provides* lists homes, jobs, production per worker per day and lasting effects.',
  '*Grows into* is the building\'s next form: the city rebuilds it so once that form\'s age has come, and **Upgrade now** does it at once.', '');
const FXW = (k, v) => k === 'storage' ? `stores ${v} food` : k === 'travel' ? 'trade and travel' : k === 'knowledge' ? `+${v} knowledge a day` : `${T.FX_NAME[k] || k} +${v}`;
const NEEDS = { coast: 'shore', forest: 'woods', ore: 'ore vein', stone: 'stone', marble: 'marble', crystal: 'crystal vein', fertile: 'good soil' };
for (let i = 0; i < AGES.length; i++) {
  const list = BUILDINGS.filter((b) => b.age === i && b.cat !== 'divine');
  w(`<details><summary><b>${AGES[i].numeral}. ${AGES[i].name}</b> (${list.length} buildings)</summary>`, '',
    table(['Building', 'Kind', 'Cost', 'Labour', 'Provides', 'Needs', 'Limit', 'Grows into'], list.map((b) => {
      const prov = [];
      if (b.housing) prov.push(`homes for ${b.housing}`);
      if (b.jobs) prov.push(`${b.jobs} ${(T.ROLE_NAME[b.role] || b.role).toLowerCase()}${b.jobs > 1 ? 's' : ''}`);
      if (b.out) prov.push(Object.entries(b.out).map(([k, v]) => `${v} ${RES[k]}`).join(' + ') + ' per worker');
      for (const [k, v] of Object.entries(b.fx || {})) prov.push(FXW(k, v));
      return [`**${b.name}**`, T.CAT_NAME[b.cat] || b.cat, cost(b.cost), String(b.work), prov.join('; ') || '—', NEEDS[b.site] || '—', b.max ? String(b.max) : '—', b.upTo ? '→ ' + bname(b.upTo) : '—'];
    })), '', '</details>', '');
}
w(`${bname('citadel').startsWith('The ') ? '' : 'The '}**${bname('citadel')}** is the crown of the magical capital, and its completion wakes what sleeps under the mountain.`, '');

// ── 14. prayers & city life ─────────────────────────────────────────────────────────────────────
w('## Prayers and the life of the city', '',
  `Mortals pray for things they really need. Up to ${MAX_OPEN} prayers can be open at once; they appear in the prayers list`,
  `(\`${keyOfAction('panelPrayers')}\` folds it) and on the map. A prayer is **answered** when a fitting deed lands near the person praying (or`,
  'anywhere, for deeds that cover the whole land) before it expires: rain for rain, healing for the sick, a harvest or a',
  'herd for hunger, and so on. Answered prayers earn experience and devotion. Ignored prayers expire, costing a little',
  'devotion and feeding hubris; a prayer whose need went away by itself expires with no penalty. You never have to answer.', '',
  'The kinds of prayer: ' + Object.values(T.PRAYER_NAME).join(', ').toLowerCase() + '.', '',
  'The city lives on its own: people are born, work, fall sick, grow old and die; the council builds; the stores rise and',
  'fall. **Other peoples share the world**: they may trade, raid, ally or make war with yours, and your powers reach them',
  'too. Fire spreads through forest, field and roof as it pleases. Sickness passes from hand to hand. None of it waits for',
  'you, and all of it reacts to you: kindness breeds devotion, terror breeds dread, and both change how the people live.', '');

// ── 15. story ───────────────────────────────────────────────────────────────────────────────────
const omens = BEATS.filter((b) => b.kind === 'omen');
const urg = BEATS.filter((b) => b.timeoutDays).map((b) => b.timeoutDays);
const URG_MIN = Math.min(...urg), URG_MAX = Math.max(...urg);
const fix = (s) => s.replace(/\{rival\}/g, 'the rival').replace(/\{hero\}/g, 'the hero');
w('## The story, omens and choices', '',
  'A chronicler tells the tale of your people in six chapters, one per age:', '',
  ...CHAPTER_TITLES.map((t, i) => `${i + 1}. **${AGES[i].name}**: ${t}`), '',
  'Each chapter opens with a title card. Narration cards appear at the bottom of the screen as things happen, and when the',
  'chronicle has been quiet for a while the chronicler writes a short interlude about how the city is doing. Many of your',
  'own deeds are noticed too: the first bolt, the first healing, the first descent, a plague, a famine, a monster slain.', '',
  '### Omens', '',
  `An **omen** is a question only you can answer, with two to four answers, each with a short hint of what it will do.`,
  `The world pauses while the omen is open (unless you turn off **Settings → Gameplay → Pause for omens**). Click an`,
  `answer or press ${OMEN_KEYS}. **Decide later** (or \`Esc\`) closes it unanswered: an "omen awaits" seal stays above the`,
  'hotbar, and the Chronicle lists it with the days left. Once you answer, the card turns over and tells you what came of',
  'it.', '',
  `If you never answer, **silence answers for you** with the omen's quiet option: after ${OMEN_TIMEOUT_DAYS} days (one year) for most omens,`,
  `after ${URG_MIN === URG_MAX ? plural(URG_MIN, 'day') : URG_MIN + ' to ' + URG_MAX + ' days'} for the urgent ones (the finale and a few others). Silence is a real answer: it shapes the story like`,
  'any other.', '',
  'Every answer has real effects: stores, devotion, dread and hubris, the weather, buildings damaged or finished, the',
  'rival\'s mood, the fate of a hero, or a power or form unlocked. Many omens follow threads through several chapters: a',
  'rival city, a child marked by the gods, a voice in the temple, a king who grows too proud.', '',
  '<details><summary>The omens, by chapter (titles only, no outcomes)</summary>', '',
  table(['Chapter', 'Omen', 'Answers (the last in italics is what silence chooses)'], omens.map((b) => {
    const silent = b.options.find((o) => o.silent) || b.options[b.options.length - 1];
    return [b.chapter === null || b.chapter === undefined ? 'any' : AGES[b.chapter].name, fix(b.title), b.options.map((o) => (o === silent ? `*${fix(o.label)}*` : fix(o.label))).join(' / ')];
  })), '', '</details>', '',
  '### What the people call you', '',
  'From your deeds and answers the chronicler works out what kind of god you are to this people. It changes whenever you',
  'do, and it changes the wording of later chapters, the choices of the finale and the ending.', '',
  table(['Path', 'The people know you as', 'In the chronicler\'s words'], ['shepherd', 'tyrant', 'absent', 'none'].map((k) => [`**${PATH_INFO[k].name}**`, PATH_INFO[k].short, PATH_INFO[k].blurb])), '',
  'Mercy, answered prayers, healing and devotion lead toward the Shepherd; harsh answers, slaughter, cataclysms and',
  'dread toward the Tyrant; silence, ignored prayers, long quiet and the people\'s hubris toward the Absent. The',
  'Chronicle (`J`) shows the chapter, your path in words with the three leanings, pending omens, the journal by chapter,',
  'the peoples you watched before and every tip given so far.', '');

// ── 16. titan ───────────────────────────────────────────────────────────────────────────────────
const titan = CREATURE_BY_ID.titan;
const wakes = omens.find((b) => b.id === 'titan_wakes'), lastNight = omens.find((b) => b.id === 'titan_last_night'), kneels = omens.find((b) => b.id === 'titan_parley');
const bind = wakes.options.find((o) => o.id === 'bind');
const BIND_FEAR = +(String(bind.when).match(/fear >= (\d+)/) || [])[1];
if (!BIND_FEAR || !/path === 'tyrant'/.test(String(bind.when))) throw new Error('bind condition changed');
w('## The Titan', '',
  `In the ${ageName(AGES.length - 1)} the sacred mountain wakes. When the Aetherion is finished (or you laid its capstone yourself) and`,
  'the mountain has given its warnings, or simply once the final age has run long enough, a Titan stands up out of the',
  `mountain: ${titan.height} metres tall, older than the gods, walking toward the light of the capital. This is the finale.`, '',
  `**${wakes.title}** asks what you are, now that it matters:`, '',
  ...wakes.options.map((o) => `- *${noDot(o.label)}*: ${noDot(o.hint)}.${o === bind ? ` (Offered only when the people call you the Tyrant, or their Dread is ${BIND_FEAR} or more.)` : ''}${o.silent ? ' This is what silence chooses.' : ''}`), '',
  `If you stand with the city or stand aside, **${lastNight.title}** comes as it nears the walls:`, '',
  ...lastNight.options.map((o) => `- *${noDot(o.label)}*: ${noDot(o.hint)}.${o.silent ? ' This is what silence chooses.' : ''}`), '',
  `If you side with the Titan, **${kneels.title}** asks what becomes of the city:`, '',
  ...kneels.options.map((o) => `- *${noDot(o.label)}*: ${noDot(o.hint)}.${o.silent ? ' This is what silence chooses.' : ''}`), '',
  '### Fighting it', '',
  `The Titan is hard whatever your level, but never through time: every blow lands at once, as often as you like. What makes it hard:`, '',
  `- **Great strength**: ${fmt(titan.hp)} health, and no single blow cuts much deeper than ${pct(E.BLOW)} of it.`,
  '- **Elder hide**: it hardens against any kind of harm that keeps hurting it (bolts, fire, earth, sea, wind, death, the pit, beasts) and forgets as other harm lands. **Vary your attacks**: a god who mixes powers wears it down several times faster than one who repeats one. Thunderbolts and the Gate of Tartarus are resisted outright as well.',
  `- **Stone armour**: at two thirds and at one third of its strength it girds itself in stone worth ${pct(E.GIRD_HP)} of its strength, which must be broken before its flesh is touched again. In its last third it hurls mountains twice as often.`,
  `- **Staggered**: a heavy blow (at least ${pct(STAGGER)} of its strength) makes it reel for ${STAGGER_S} seconds, holding its ground and hurling nothing. A god who keeps striking keeps it from the walls.`,
  `- **The word**: Banish and Possess are refused until it is worn down to ${pct(E.WORD_HP)} of its strength; the refusal tells you where it stands.`, '',
  'Your creatures and the city\'s own defenders fight it too. It does not destroy the whole city: it brings down at most',
  `${pct(RA.RAZE_DAY.titan)} of the standing buildings in a day and ${pct(RA.RAZE_TITAN_ALL)} in all, then, having made its point, walks back to its mountain.`,
  `It also turns back after ${LINGER_DAYS} days in the city with no one fighting it, after ${WEARY_DAYS} days of stalemate, or (from the ${BROKEN_DAYS}th day) once`,
  `the defenders have worn it below ${pct(BROKEN_HP)} of its strength while you have not struck it for a while. While you keep fighting it, it fights on`,
  `to the end. If you sided with it, these limits are lifted: that ruin is your will (it gives up only after ${SIDED_WEARY_DAYS} days).`, '',
  'However the Titan leaves the world, felled, banished or turned back, the trial is over and the tale goes on to its ending.', '');

// ── 17. endings ─────────────────────────────────────────────────────────────────────────────────
const WHEN = {
  apotheosis: 'The Titan is gone and your people endure, and they know you as the **Shepherd**.',
  dread_throne: 'The Titan is gone and your people endure, and they know you as the **Tyrant**.',
  free_city: 'The Titan is gone and your people endure, and they know you as the **Absent**.',
  titan_pact: 'You sided with the Titan and stayed its hand: the city lives on beneath two thrones.',
  titanomachy: 'You sided with the Titan and the city was unmade.',
  kataklysm: 'You ended your people yourself, or used a power that ends the world.',
  lost_people: 'Your people died of anything else: famine, plague, monsters, the Titan.',
};
const wt = (days, age) => endingWeight({ runDays: () => days, age });
w('## Endings', '',
  '**Every ending is a victory.** Saving your people is a win; so is ending them on purpose; so is letting them fall.',
  'A people\'s end is a finished work, never a punishment.', '',
  table(['Ending', 'Reached when', 'Reward', 'The people'], Object.values(ENDINGS).map((e) => [
    `**${e.title}**: ${e.subtitle}`, WHEN[e.id] || '', `${fmt(e.xp[1])} ${TRACK[e.xp[0]] || e.xp[0]}`, e.survives ? 'endure' : 'are gone',
  ])), '',
  `The reward is weighted by the life it closes: from a twentieth to the whole of it, as 0.05 + days lived ÷ 25 + age × 0.16.`,
  `A people that lived about a month (24 days) gives all of it; a camp of shelters ended at once gives`,
  `${pct(wt(0, 0))}, and one that lasted a week in the ${ageName(0)} ${pct(wt(7, 0))}. Ending a people is always worth something, but it is not the fastest road to level ${LEVEL_CAP}.`, '',
  'The three survival endings are told over the city as it really is. If fewer than 70% of the people or of the standing',
  'buildings came through the Titan\'s trial, the epilogue counts the cost; below 30% it is a remnant among ruins, with',
  `its own titles: ${['apotheosis', 'dread_throne', 'free_city'].map((id) => `*${ENDINGS[id].title}: ${literal('sim/story/endings.js', 'PYRRHIC')[id].subtitle}*`).join(', ')}.`, '',
  'The ending screen shows an epilogue written from your run (your path, the name the people gave you, the rival, the',
  'hero, the king, the Titan), the run\'s statistics, and your chronicle of peoples. Then you choose:', '',
  '- **Shepherd a new people**: pick one of the four peoples; you keep every level and power.',
  '- **Keep watching over them** (or **Walk the silent world** when they are gone, unless the world itself was unmade).',
  '- **Return to the title**: the world is saved first (or, with autosave off, you are asked).', '');

// ── 18. a people falls ──────────────────────────────────────────────────────────────────────────
w('## When a people falls', '',
  'When the last of your people dies, by your hand or by misfortune, the run reaches its ending (Kataklysm, The Lost',
  'People, or Titanomachy if you sided with the Titan) and **the loss is permanent**. The moment it happens the ended world is written into the run\'s own numbered',
  'slot, into the autosave (when autosave is on, or when it holds this same run) and into the quick save (when it holds',
  'this same run), so Continue and `F9` cannot bring them back. Saves you made yourself in other numbered slots are yours',
  'and are left alone; the ending card tells you where the end was written.', '',
  '**You are not lessened.** Your god moves on to a new people with everything it has become: level, experience on all',
  'three tracks, skill points and aspects, every power and its mastery, every animal form, renown, deeds and the',
  'chronicle of the peoples you have watched over. Choose **Shepherd a new people** on the ending screen, pick one of the',
  'four peoples, and a new world rises (with a new seed) in the same save slot. Only the body you were wearing is left',
  'behind.', '');

// ── 19. settings ────────────────────────────────────────────────────────────────────────────────
const sv = src('ui/menus/settingsView.js');
const tabsOf = {};
for (const name of ['graphics', 'audio', 'controls', 'accessibility', 'gameplay']) {
  const i = sv.indexOf(`function ${name}(el)`);
  const j = sv.indexOf('\n  function ', i + 10);
  tabsOf[name] = sv.slice(i, j < 0 ? sv.length : j);
}
const defWord = (k) => {
  const s = SETTINGS_SCHEMA[k];
  if (!s) return '';
  if (s.type === 'boolean') return s.def ? 'on' : 'off';
  if (s.type === 'number') return k === 'cameraSpeed' ? '×' + s.def : pct(s.def);
  return String(s.def);
};
const rowsOf = (name) => {
  const rows = [];
  const re = /(tg|sl)\('(\w+)', '([^']*)', (?:'([^']*)'|null)/g;
  let m;
  while ((m = re.exec(tabsOf[name]))) {
    const s = SETTINGS_SCHEMA[m[2]];
    const range = s && s.type === 'number' ? ` (${m[2] === 'cameraSpeed' ? '×' + s.min + ' to ×' + s.max : pct(s.min) + ' to ' + pct(s.max)})` : '';
    rows.push([`**${m[3]}**`, ((m[4] || '') + range).trim(), defWord(m[2])]);
  }
  return rows;
};
const qOpts = SETTINGS_SCHEMA.quality.options.map((o) => o[0].toUpperCase() + o.slice(1)).join(', ');
w('## Settings and accessibility', '',
  'Settings are reached from the title screen or the pause menu, and are kept in your browser. **Reset all settings**',
  '(Gameplay tab) returns everything, key bindings included, to the defaults; saved worlds are not touched.', '',
  '**Graphics**', '',
  table(['Setting', 'What it does', 'Default'], [[`**Quality**`, `${qOpts}. Auto measures your machine and settles on the best level that stays smooth (see [Performance](#performance)).`, SETTINGS_SCHEMA.quality.def[0].toUpperCase() + SETTINGS_SCHEMA.quality.def.slice(1)], ...rowsOf('graphics')]), '',
  '**Audio**', '',
  table(['Setting', 'What it does', 'Default'], rowsOf('audio')), '',
  '**Controls**', '',
  table(['Setting', 'What it does', 'Default'], rowsOf('controls')), '',
  'Below these, every keyboard action can be given up to two keys (choose a key, press its replacement; `Esc` cancels,',
  '`Backspace` clears; a key taken from another action is named), and every gamepad button can be rebound. Each list',
  'has its own reset button.', '',
  '**Accessibility**', '',
  table(['Setting', 'What it does', 'Default'], [...rowsOf('accessibility'),
    [`**Colour vision**`, 'Standard, Protan, Deutan or Tritan: adjusts the good / bad / warning colours. Icons and words always accompany colour.', 'Standard']]), '',
  '**Gameplay**', '',
  table(['Setting', 'What it does', 'Default'], rowsOf('gameplay')), '',
  'Other help for different needs: the whole game can be played with a keyboard alone (once focus is inside a menu or',
  'panel, `Tab` walks its controls and `Space` or `Enter` presses the focused one) or with a gamepad alone; any key can be moved; time can be paused or',
  'slowed at any moment and powers still work while it is paused; omens wait for you; and `H` clears the screen.', '');

// ── 20. performance ─────────────────────────────────────────────────────────────────────────────
const Q = QUALITY_PRESETS;
const qn = Object.keys(Q);
const post = (q) => [q.bloom && 'bloom', q.ao === 1 && 'half-res ambient occlusion', q.ao === 2 && 'full-res ambient occlusion', q.godrays && 'god rays'].filter(Boolean).join(', ') || 'none';
w('## Performance', '',
  'The game draws a living island with weather, water, thousands of trees and a whole city, so it asks a fair amount of',
  'the graphics card. The quality tiers:', '',
  table(['', ...qn.map((n) => `**${n[0].toUpperCase() + n.slice(1)}**`)], [
    ['Resolution (max pixel ratio)', ...qn.map((n) => '×' + Q[n].pixelRatio)],
    ['Anti-aliasing', ...qn.map((n) => (Q[n].msaa ? Q[n].msaa + '× MSAA' : 'FXAA'))],
    ['Shadows', ...qn.map((n) => `${Q[n].shadowSize} px, ${Q[n].cascades} cascades`)],
    ['Clouds', ...qn.map((n) => (Q[n].cloudSteps ? `volumetric (${Q[n].cloudSteps} steps)` : 'flat'))],
    ['Post effects', ...qn.map((n) => post(Q[n]))],
    ['Textures', ...qn.map((n) => (Q[n].textureQuality >= 1 ? 'full size' : 'half size'))],
    ['Trees / grass / particles', ...qn.map((n) => `${Q[n].treeDensity} / ${Q[n].grassDensity} / ${Q[n].particles}`)],
    ['Water', ...qn.map((n) => ['flat', 'waves', 'waves, reflections'][Q[n].waterQuality])],
    ['View distance', ...qn.map((n) => fmt(Q[n].viewDistance) + ' m')],
  ]), '',
  `**Auto** (the default) starts at ${AUTO_START[0].toUpperCase() + AUTO_START.slice(1)} (or ${AUTO_START_SOFT[0].toUpperCase() + AUTO_START_SOFT.slice(1)} if the browser is drawing without a graphics card), watches the`,
  `frame times for a few seconds once the world has warmed up, and settles once: an average frame slower than`,
  `${AUTO_LOW_MS} ms drops straight to Low, slower than ${AUTO_STEP_MS} ms steps one tier down. After that it adjusts the`,
  `render resolution between ${pct(DYN_MIN)} and 100% to aim for about ${DYN_TARGET} ms a frame, and drops a tier if even the lowest`,
  'resolution stays too slow. It never flips back and forth during play.', '',
  'Tips:', '',
  '- If the game stutters, choose **Low** or **Medium** yourself; Low is meant to stay usable on integrated graphics.',
  '- Turn on **Show frame rate** (Graphics) to see what a change does.',
  '- Make sure the browser uses your graphics card (hardware acceleration on), and close other heavy tabs.',
  '- **Miniature focus** off saves a little.',
  '- At high game speeds (8× and 16×) the simulation does more work per second. On a slow machine the world simply runs',
  '  slower than asked rather than freezing; drop to a lower speed if the picture suffers.',
  '- A large **Interface size** or **Text size** is safe on a small window: the HUD first hides a few extras (such as the', '  calendar and city name), then shrinks as a whole rather than pushing a control off the screen.', '');

// ── 21. FAQ ─────────────────────────────────────────────────────────────────────────────────────
w('## FAQ', '',
  '**Do any powers have cooldowns, mana or charges?**',
  'No. None, ever. Levels decide what you know; use and aspects decide how strong it is.', '',
  '**Can I lose?**',
  'No. Every ending is a win, including the ones where your people die. A people\'s end is final, but your god goes on',
  'with everything it has learned.', '',
  '**My people died. Can I load an older save?**',
  'Not the autosave, quick save or the run\'s own slot: the end is written into them at once. A copy you saved yourself in',
  'another numbered slot is still there. But you lose nothing by going on: your levels, powers and forms carry over.', '',
  '**Why can\'t I use another god\'s signature power?**',
  'Signatures belong to their god alone. Every other power can be learned by any god.', '',
  '**A power is greyed out with a lock.**',
  `It opens at a higher level. The tooltip says which; the [levels table](#levels-cap-${LEVEL_CAP}) lists them all.`, '',
  '**My people are stuck in an age.**',
  'Hover the age medal in the top bar for the checklist. Usually they lack a building (ordain or raise it from Divine',
  'Plans), knowledge (Whisper of the Muse and buildings of learning help) or people (food, homes and Blessing of the',
  `Hearth help). If only the crowd is missing, the requirement eases after ${PATIENCE_GRACE} days.`, '',
  '**The people grumble when I ordain something.**',
  'They are hungry or short of homes and you asked for something else. Ordain food or homes first, raise the building by',
  'divine will instead (it costs them nothing), or ignore it: grumbling is mild.', '',
  '**I set a monster to guard and it attacked my people.**',
  'Ravaging creatures can slip the leash. Give the order again, banish it, or take the Shepherd of Monsters aspect.', '',
  '**Where are my saves, and can I move them?**',
  'In your browser\'s storage. Use Export on the Save/Load screen to get a file, and Import on any other browser or',
  'computer.', '',
  '**Does the game need the internet?**',
  'No. It never touches the network.', '',
  '**There is no sound.**',
  'Click or press a key once: browsers start sound only after that. Then check **Mute everything** and the volumes in',
  'Settings → Audio.', '',
  '**I pressed `H` and everything vanished.**',
  'That hides the interface. Press `H` again.', '',
  '**I changed my keys and forgot them.**',
  'Settings → Controls → Reset keys to defaults. The How to Play screen always shows your current keys.', '');

const md = out.join('\n').replace(/\n{3,}/g, '\n\n');
fs.writeFileSync(ROOT + 'docs/PLAYER_GUIDE.md', md);
console.log('wrote', md.length, 'chars,', md.split('\n').length, 'lines');
