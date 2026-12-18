// hud: the icon set covers every thing the game can name, each power has its own picture, and bad input is safe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { icon, hasIcon, iconNames } from '../../src/ui/icons.js';
import { POWERS } from '../../src/sim/data/powers.js';
import { GODS, DOMAINS } from '../../src/sim/data/gods.js';
import { FORMS } from '../../src/sim/data/forms.js';
import { CREATURES, FAUNA } from '../../src/sim/data/creatures.js';
import { RESOURCES } from '../../src/sim/data/ages.js';
import { BUILDINGS } from '../../src/sim/data/buildings.js';

const body = (name) => icon(name).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
const NEUTRAL = body('no:such-icon');

test('every power has a glyph, and no two powers share one', () => {
  assert.equal(POWERS.length, 78);
  const seen = new Map();
  for (const p of POWERS) {
    const name = 'power:' + p.id;
    assert.ok(hasIcon(name), `missing ${name}`);
    const b = body(name);
    assert.notEqual(b, NEUTRAL, `${name} falls back to the neutral glyph`);
    assert.ok(!seen.has(b), `${name} is drawn exactly like ${seen.get(b)}`);
    seen.set(b, name);
  }
});

test('domains, resources, gods, forms, creatures and fauna are all covered', () => {
  const need = [
    ...DOMAINS.map((d) => 'domain:' + d.id), ...RESOURCES.map((r) => 'res:' + r.id), ...GODS.map((g) => 'god:' + g.id),
    ...FORMS.map((f) => 'form:' + f.id), ...CREATURES.map((c) => 'creature:' + c.id), ...FAUNA.map((f) => 'fauna:' + f.id),
    ...[...new Set(BUILDINGS.map((b) => b.cat))].map((c) => 'cat:' + c),
  ];
  assert.equal(GODS.length, 12); assert.equal(FORMS.length, 13); assert.equal(CREATURES.length, 17);
  for (const n of need) assert.ok(hasIcon(n), `missing ${n}`);
  for (const group of [GODS.map((g) => 'god:' + g.id), FORMS.map((f) => 'form:' + f.id), CREATURES.map((c) => 'creature:' + c.id), RESOURCES.map((r) => 'res:' + r.id), DOMAINS.map((d) => 'domain:' + d.id)]) {
    assert.equal(new Set(group.map(body)).size, group.length, `duplicate drawings within ${group[0].split(':')[0]}:*`);
  }
});

test('meters, weather, prayers, tracks, stances, shapes, variants, feed kinds and UI glyphs exist', () => {
  const lists = {
    meter: ['faith', 'fear', 'hubris', 'happiness', 'health', 'pop', 'housing', 'defense'],
    weather: ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog', 'drought', 'ash'],
    prayer: ['rain', 'heal', 'food', 'protect', 'fire', 'sign', 'mercy', 'victory', 'child', 'calm'],
    track: ['grace', 'wrath', 'wonder'],
    stance: ['guard', 'roam', 'ravage'],
    shape: ['beast', 'tree', 'stone', 'restore', 'host', 'harvest'],
    variant: ['spring', 'summer', 'autumn', 'winter', 'release', 'heal', 'burn', 'stone', 'metal', 'marble', 'aether'],
    kind: ['good', 'bad', 'info', 'divine', 'story'],
    ui: ['pause', 'play', 'speed', 'save', 'load', 'settings', 'close', 'menu', 'map', 'codex', 'chronicle', 'civ', 'god', 'prayer', 'eye', 'descend', 'ascend', 'lock',
      'plus', 'minus', 'arrow-up', 'arrow-down', 'arrow-left', 'arrow-right', 'chevron-up', 'chevron-down', 'chevron-left', 'chevron-right', 'check', 'warning', 'info',
      'skull', 'star', 'search', 'follow', 'feed', 'brush', 'sun', 'moon', 'person', 'expand', 'heart', 'hunger', 'home', 'work', 'tip'],
  };
  for (const prefix of Object.keys(lists)) for (const id of lists[prefix]) assert.ok(hasIcon(`${prefix}:${id}`), `missing ${prefix}:${id}`);
});

test('icon() returns well-formed, currentColor SVG at the size asked for', () => {
  const s = icon('power:lightning', 30);
  assert.match(s, /^<svg class="eoo-icon" width="30" height="30" [^>]*viewBox="0 0 24 24"[^>]*stroke="currentColor"[^>]*aria-hidden="true"[^>]*>.+<\/svg>$/);
  assert.ok(!/NaN|undefined|null/.test(s));
  assert.match(icon('res:food'), /width="24" height="24"/);
});

test('unknown names and bad sizes give a neutral glyph instead of throwing', () => {
  for (const bad of ['', 'power:not-a-power', 'nonsense', undefined, null, 42]) {
    const s = icon(bad);
    assert.match(s, /^<svg /);
    assert.equal(s.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, ''), NEUTRAL);
  }
  assert.equal(hasIcon('power:not-a-power'), false);
  for (const size of [0, -5, NaN, Infinity, 'big']) assert.match(icon('ui:pause', size), /width="24" height="24"/);
});

test('iconNames() lists every glyph once, and every listed glyph compiles to clean path data', () => {
  const names = iconNames();
  assert.ok(names.length >= 240, `only ${names.length} icons`);
  assert.equal(new Set(names).size, names.length);
  for (const p of POWERS) assert.ok(names.includes('power:' + p.id));
  for (const n of names) {
    const b = body(n);
    assert.ok(b.length > 10, `${n} is empty`);
    assert.ok(!/NaN|undefined|null|\.\.|--\d*-/.test(b), `${n} has malformed geometry`);
    for (const m of b.matchAll(/ d="([^"]+)"/g)) assert.match(m[1], /^[Mm][0-9a-zA-Z .,-]+$/, `${n} has a bad path: ${m[1]}`);
  }
});
