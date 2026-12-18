// EYES OF OLYMPUS — the icon set. Every glyph is original artwork written as inline SVG on a 24 × 24 grid,
// stroked / filled in `currentColor` so CSS tints it. Owner: hud.
//
//   icon(name, size = 24) → SVG markup string (class "eoo-icon"; aria-hidden — label the button, not the picture).
//                           `size` is in CSS pixels at interface scale 1: the markup carries --s so the HUD stylesheet
//                           can scale every icon with settings.uiScale (--eoo-scale).
//   iconNames()           → every canonical name (for tests / the contact sheet)
//   hasIcon(name)         → whether `name` resolves to a real glyph (unknown names render a neutral ring)
//
// NAMES
//   power:<id>      the 78 powers of data/powers.js (summon_* = the creature's head with a summoning star)
//   domain:<id>     sky sea earth life death fire beasts form
//   res:<id>        food wood stone metal marble knowledge aether
//   meter:<id>      faith fear hubris happiness health pop housing defense
//   god:<id>        the twelve sigils            form:<id>  the thirteen animal forms
//   creature:<id>   the seventeen creatures      fauna:<id> ordinary animals (aliases of form / power glyphs)
//   weather:<kind>  clear cloudy rain storm snow fog drought ash
//   prayer:<kind>   rain heal food protect fire sign mercy victory child calm
//   track:<id>      grace wrath wonder
//   stance:<id>     guard roam ravage follow     shape:<id>  beast tree stone restore host harvest
//   variant:<id>    spring summer autumn winter release heal burn (and stone metal marble aether, aliases of res:*)
//   kind:<id>       good bad info divine story   (event feed)
//   cat:<id>        building categories: house food industry faith knowledge defense civic travel wonder aether divine
//   ui:<id>         pause play speed save load settings close menu map codex chronicle civ god prayer eye descend ascend
//                   lock plus minus arrow-up|down|left|right chevron-up|down|left|right check warning info skull star
//                   search follow feed brush sun moon person expand drag heart hunger home work tip
//
// PATH DSL (kept tiny so ~230 glyphs stay readable): segments separated by "|"; the first character selects the kind —
//   M… stroked path · F… solid fill · S… stroke + soft fill · G… soft fill only · T… thin stroke · B… bold stroke
//   o cx cy r stroked circle · O cx cy r solid dot · Q cx cy r stroked circle with soft fill
//   prefix "=" draws the segment and its mirror image about x = 12; prefix "~" draws the mirror image only.
import { POWER_GLYPHS, SPARK } from './hud/iconset/powers.js';
import { GOD_GLYPHS, FORM_GLYPHS, CREATURE_GLYPHS } from './hud/iconset/beings.js';
import { DOMAIN_GLYPHS, RES_GLYPHS, METER_GLYPHS, WEATHER_GLYPHS, PRAYER_GLYPHS, TRACK_GLYPHS } from './hud/iconset/world.js';
import { UI_GLYPHS, STANCE_GLYPHS, SHAPE_GLYPHS, VARIANT_GLYPHS, KIND_GLYPHS, CAT_GLYPHS } from './hud/iconset/interface.js';

const SOFT = 'fill="currentColor" fill-opacity=".3"';
const MIRROR = '<g transform="translate(24 0) scale(-1 1)">';

function circle(args, attrs) {
  const n = args.trim().split(/[\s,]+/).map(Number);
  if (n.length < 3 || n.some((v) => !Number.isFinite(v))) return '';
  return `<circle cx="${n[0]}" cy="${n[1]}" r="${n[2]}" ${attrs}/>`;
}

function segment(s) {
  const k = s[0], r = s.slice(1);
  switch (k) {
    case 'M': case 'm': return `<path d="${s}"/>`;
    case 'F': return `<path d="${r}" fill="currentColor" stroke="none"/>`;
    case 'S': return `<path d="${r}" ${SOFT}/>`;
    case 'G': return `<path d="${r}" ${SOFT} stroke="none"/>`;
    case 'T': return `<path d="${r}" stroke-width="1"/>`;
    case 'B': return `<path d="${r}" stroke-width="2.5"/>`;
    case 'o': return circle(r, '');
    case 'O': return circle(r, 'fill="currentColor" stroke="none"');
    case 'Q': return circle(r, SOFT);
    default: return '';
  }
}

/** Compile a glyph spec (DSL string) into SVG child markup. */
function compile(spec) {
  let out = '';
  for (let s of spec.split('|')) {
    s = s.trim();
    if (!s) continue;
    if (s[0] === '=') { const m = segment(s.slice(1)); out += m + MIRROR + m + '</g>'; }
    else if (s[0] === '~') out += MIRROR + segment(s.slice(1)) + '</g>';
    else out += segment(s);
  }
  return out;
}

// ── registry ────────────────────────────────────────────────────────────────────────────────────
/** name → DSL spec (string) or {raw: svg-inner-markup}. */
const REG = new Map();
const put = (prefix, table) => { for (const id of Object.keys(table)) if (table[id]) REG.set(prefix + ':' + id, table[id]); };
put('power', POWER_GLYPHS);
put('god', GOD_GLYPHS);
put('form', FORM_GLYPHS);
put('creature', CREATURE_GLYPHS);
put('domain', DOMAIN_GLYPHS);
put('res', RES_GLYPHS);
put('meter', METER_GLYPHS);
put('weather', WEATHER_GLYPHS);
put('prayer', PRAYER_GLYPHS);
put('track', TRACK_GLYPHS);
put('ui', UI_GLYPHS);
put('stance', STANCE_GLYPHS);
put('shape', SHAPE_GLYPHS);
put('variant', VARIANT_GLYPHS);
put('kind', KIND_GLYPHS);
put('cat', CAT_GLYPHS);

// Summoning powers: the creature itself, drawn a little smaller, under a summoning star.
const NOT_SUMMONED = { shade: 1, spartos: 1, titan: 1 }; // these arrive through story and signature powers only
for (const id of Object.keys(CREATURE_GLYPHS)) {
  if (NOT_SUMMONED[id]) continue;
  REG.set('power:summon_' + id, { raw: `<g transform="translate(0 3.2) scale(.86)">${compile(CREATURE_GLYPHS[id])}</g>${compile(SPARK)}` });
}

// Aliases: a second name for an existing glyph.
const ALIASES = {
  'weather:rain': 'power:rain', 'weather:storm': 'power:storm', 'weather:snow': 'power:snow', 'weather:fog': 'power:fog',
  'fauna:deer': 'form:stag', 'fauna:boar': 'form:boar', 'fauna:goat': 'power:herd', 'fauna:sheep': 'power:herd', 'fauna:cattle': 'form:bull',
  'fauna:horse': 'form:horse', 'fauna:wolf': 'form:wolf', 'fauna:lion': 'form:lion', 'fauna:gull': 'form:eagle',
  'meter:devotion': 'meter:faith', 'meter:dread': 'meter:fear', 'meter:soldiers': 'meter:defense', 'meter:knowledge': 'res:knowledge',
  'variant:stone': 'res:stone', 'variant:metal': 'res:metal', 'variant:marble': 'res:marble', 'variant:aether': 'res:aether',
  'ui:panel-god': 'ui:god', 'ui:panel-civ': 'ui:civ', 'ui:rival': 'ui:civ', 'ui:building': 'ui:home',
};
for (const a of Object.keys(ALIASES)) if (REG.has(ALIASES[a])) REG.set(a, REG.get(ALIASES[a]));

const NEUTRAL = '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>';
const compiled = new Map();

function inner(name) {
  let m = compiled.get(name);
  if (m !== undefined) return m;
  const spec = REG.get(name);
  m = spec === undefined ? NEUTRAL : typeof spec === 'string' ? compile(spec) : spec.raw;
  compiled.set(name, m);
  return m;
}

/**
 * SVG markup for an icon.
 * @param {string} name  e.g. 'power:lightning', 'res:food', 'ui:pause' (unknown names give a neutral ring)
 * @param {number} [size=24] rendered width/height in CSS pixels
 */
export function icon(name, size = 24) {
  const s = Number.isFinite(size) && size > 0 ? size : 24;
  return `<svg class="eoo-icon" width="${s}" height="${s}" style="--s:${s}px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner(String(name))}</svg>`;
}

/** Whether a name resolves to a drawn glyph. */
export function hasIcon(name) { return REG.has(String(name)); }

/** Every icon name, canonical names first (aliases included at the end). */
export function iconNames() {
  const out = [];
  for (const k of REG.keys()) if (!(k in ALIASES)) out.push(k);
  for (const k of Object.keys(ALIASES)) if (REG.has(k)) out.push(k);
  return out;
}
