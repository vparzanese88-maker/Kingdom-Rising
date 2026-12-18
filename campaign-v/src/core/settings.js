// SETTINGS — persistent player preferences (localStorage "eoo-vinny.settings") with validation, URL overrides and
// accessibility classes applied to the UI root. Owner: ui-core.
//
//   const settings = createSettings(game)
//   settings.get(key) → value            settings.set(key, value) → validated value (persists, emits 'settings:changed' {key, value})
//   settings.data                        the live, effective values (read-only for everyone else)
//   settings.defaults                    default values           settings.schema  {key: {type, def, min?, max?, options?}}
//   settings.reset(keys?)                back to defaults (all keys, or the listed ones)
//   settings.apply()                     re-apply the CSS classes / variables on the UI root
//
// URL overrides (session only, never persisted): ?quality=low|medium|high|ultra|auto   ?mute=1
// Classes on the UI root: eoo-high-contrast · eoo-reduce-motion · eoo-dyslexic · eoo-cb-<protan|deutan|tritan>
// CSS variables on the UI root: --eoo-scale (uiScale) · --eoo-text-scale (textSize)
// Events emitted: 'settings:changed' {key, value}

const STORAGE_KEY = 'eoo-vinny.settings';

const num = (def, min, max) => ({ type: 'number', def, min, max });
const bool = (def) => ({ type: 'boolean', def });
const pick = (def, options) => ({ type: 'enum', def, options });

/** The schema: every key the game understands, its type, default and limits. */
export const SETTINGS_SCHEMA = {
  // graphics
  quality: pick('auto', ['auto', 'low', 'medium', 'high', 'ultra']),
  tiltShift: bool(true),
  lockTimeOfDay: bool(false),
  showFps: bool(false),
  // audio
  masterVolume: num(0.8, 0, 1),
  musicVolume: num(0.7, 0, 1),
  sfxVolume: num(0.8, 0, 1),
  ambienceVolume: num(0.7, 0, 1),
  mute: bool(false),
  captions: bool(false),
  // interface & accessibility
  uiScale: num(1, 0.8, 1.5),
  textSize: num(1, 0.9, 1.4),
  highContrast: bool(false),
  colorblind: pick('none', ['none', 'protan', 'deutan', 'tritan']),
  reduceFlashing: bool(false),
  reduceMotion: bool(false),
  dyslexicFont: bool(false),
  // controls
  holdToChannel: bool(true),
  edgePan: bool(false),
  invertZoom: bool(false),
  cameraSpeed: num(1, 0.4, 2.5),
  keybindings: { type: 'object', def: {} },
  padBindings: { type: 'object', def: {} },
  // gameplay
  showTips: bool(true),
  autosave: bool(true),
  autoPauseOmens: bool(true),
  askBeforeRuin: bool(true),     // ask once a session before a strike that would likely destroy the god's own people
};

function validate(key, value) {
  const s = SETTINGS_SCHEMA[key];
  if (!s) return value; // unknown keys are stored as given (forward compatibility)
  switch (s.type) {
    case 'number': {
      const n = Number(value);
      if (!Number.isFinite(n)) return s.def;
      return Math.min(s.max, Math.max(s.min, n));
    }
    case 'boolean': return value === true || value === 'true' || value === 1 || value === '1';
    case 'enum': return s.options.includes(value) ? value : s.def;
    case 'object': return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    default: return value;
  }
}

function readStored() {
  try {
    const raw = globalThis.localStorage ? globalThis.localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return {};
    const obj = JSON.parse(raw);
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
  } catch { return {}; }
}

export function createSettings(game) {
  const params = (game && game.params) || {};
  const defaults = {};
  for (const k of Object.keys(SETTINGS_SCHEMA)) {
    const d = SETTINGS_SCHEMA[k].def;
    defaults[k] = d && typeof d === 'object' ? {} : d;
  }

  // `stored` is what the player chose (persisted); `data` is what the game uses (stored + URL overrides).
  const stored = { ...defaults };
  const raw = readStored();
  for (const k of Object.keys(raw)) stored[k] = validate(k, raw[k]);

  const overrides = {};
  if (params.quality && SETTINGS_SCHEMA.quality.options.includes(params.quality)) overrides.quality = params.quality;
  if (params.mute !== undefined && params.mute !== '0' && params.mute !== 'false') overrides.mute = true;

  const data = { ...stored, ...overrides };
  let persistWarned = false;

  function persist() {
    try {
      if (globalThis.localStorage) globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    } catch (e) {
      if (!persistWarned) { persistWarned = true; console.warn('[settings] could not persist settings', e); }
    }
  }

  /** Reflect the accessibility / scale settings on the UI root element. */
  function apply() {
    const root = game && game.uiRoot;
    if (!root || !root.classList) return;
    root.classList.toggle('eoo-high-contrast', !!data.highContrast);
    root.classList.toggle('eoo-reduce-motion', !!data.reduceMotion);
    root.classList.toggle('eoo-dyslexic', !!data.dyslexicFont);
    for (const m of ['protan', 'deutan', 'tritan']) root.classList.toggle('eoo-cb-' + m, data.colorblind === m);
    root.style.setProperty('--eoo-scale', String(data.uiScale));
    root.style.setProperty('--eoo-text-scale', String(data.textSize));
  }

  const settings = {
    data, defaults, schema: SETTINGS_SCHEMA,
    get(key) { return data[key]; },
    set(key, value) {
      const v = validate(key, value);
      const same = typeof v !== 'object' && data[key] === v && stored[key] === v;
      stored[key] = v;
      delete overrides[key]; // an explicit choice in this session beats the URL
      data[key] = v;
      if (same) return v;
      persist();
      apply();
      if (game && game.events) game.events.emit('settings:changed', { key, value: v });
      return v;
    },
    /** Reset every key (or just the listed ones) to its default. */
    reset(keys) {
      for (const k of keys || Object.keys(SETTINGS_SCHEMA)) {
        const d = SETTINGS_SCHEMA[k] ? SETTINGS_SCHEMA[k].def : undefined;
        settings.set(k, d && typeof d === 'object' ? {} : d);
      }
    },
    /** True when the value of `key` comes from the URL for this session. */
    isOverridden(key) { return key in overrides; },
    apply,
  };
  apply();
  return settings;
}
