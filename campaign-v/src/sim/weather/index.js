// WEATHER — natural weather by season, the god's forced weather, natural lightning, season helpers.
// PURE JS (runs in node). Owner: weather. See docs/ARCHITECTURE.md §9.2.
//
//   model.js      fronts planner + smooth field model on state.weather (the extra fields it keeps are listed there)
//   lightning.js  strikeLightning (the one place a bolt lands) + the storm's own bolts
//   seasons.js    daylight / growing-season helpers
//   profiles.js   design tables
//
// sim.api (attached in init)
//   setWeather(kind, seconds|Infinity, {byGod?}) → bool     forced weather (byGod: the god's own word): 'clear'|'cloudy'|'rain'|'storm'|'snow'|'fog'|'drought'|'ash'
//   clearForcedWeather()                          nature resumes
//   strikeLightning(x, z, {big?, byGod?, power?}) → {x, y, z}
//   setDarkness(level, holdSeconds?)              raise weather.darkness and keep it from fading for a while
//   setSunBoost(level, holdSeconds?)              same for weather.sunBoost (−1..1)
//   seasonName() → 'Spring'|'Summer'|'Autumn'|'Winter'      isWinter() → bool
//   daylight() → 0..1 (time of day + season, twilight included; weather does not enter)
//   growingFactor() → 0..1.5 crop growth multiplier (season, temperature, wetness, drought, snow cover, darkness)
//
// Events emitted: 'weather:changed' {kind, forced} · 'lightning' {x, y, z, big, byGod, shielded} ·
//                 'impact' {kind:'bolt', x, y, z, r, byGod}
import { ensureWeather, initWeather, stepWeather, setWeather, clearForcedWeather, setDarkness, setSunBoost } from './model.js';
import { strikeLightning, stepNaturalLightning } from './lightning.js';
import { seasonNameOf, seasonIndex, daylightOf, growingFactorOf, WINTER } from './seasons.js';
import { TIME } from '../data/ages.js';

const weatherSystem = {
  id: 'weather',

  init(sim) {
    const api = sim.api;
    api.setWeather = (kind, seconds, opts) => setWeather(sim, kind, seconds, opts);
    api.clearForcedWeather = () => clearForcedWeather(sim);
    api.strikeLightning = (x, z, opts) => strikeLightning(sim, x, z, opts);
    api.setDarkness = (level, holdSeconds) => setDarkness(sim, level, holdSeconds);
    api.setSunBoost = (level, holdSeconds) => setSunBoost(sim, level, holdSeconds);
    // Season helpers. Before a world exists they answer for a spring noon.
    api.seasonName = () => (sim.state ? seasonNameOf(sim.state.time) : TIME.SEASONS[0]);
    api.isWinter = () => !!sim.state && seasonIndex(sim.state.time) === WINTER;
    api.daylight = () => (sim.state ? daylightOf(sim.state.time) : 1);
    api.growingFactor = () => {
      if (!sim.state) return 1;
      ensureWeather(sim.state);
      return growingFactorOf(sim.state);
    };
  },

  newGame(sim) { initWeather(sim); },

  /** Saves from before this module (or hand-made states) get the planner fields filled in. */
  afterLoad(sim) { ensureWeather(sim.state); },

  step(sim, dt) {
    stepWeather(sim, dt);
    stepNaturalLightning(sim, dt);
  },
};

export const systems = [weatherSystem];
