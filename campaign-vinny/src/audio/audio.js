// AUDIO — the whole sound of Eyes of Olympus, synthesized live with the Web Audio API. No audio files exist:
// every waveform is computed in code (see wavegen.js). This file is the facade the game talks to:
//
//   const audio = createAudio(game)
//   audio.update(rdt, simDt)        every frame (after fx, before ui)
//   audio.resume()                  call on the first user gesture (browsers forbid sound before one); idempotent
//   audio.play(sfxId, {x?, z?, volume?, size?})   play a sound effect; ids are listed in sfxmap.js, e.g.
//        'ui:hover' 'ui:click' 'ui:open' 'ui:close' 'ui:error' 'ui:save' 'ui:select' · 'power:<powerId>' ·
//        'beast:<creatureId>' · 'thunder' · 'impact:<kind>' · 'prayer:new' · 'unlock' · 'omen' …  → boolean
//   audio.debug                     { stats(), render(opts) } dev helpers (offline render = the mix self-test)
//
// Parts: director.js (reads the world → moods) → palettes.js (moods → score spec) → composer.js (spec → notes) →
// music.js (look-ahead scheduler) → orchestra.js (synth voices) · ambience.js + beds.js (continuous beds) ·
// sfx.js + sfxdesigns.js + sfxkit.js (effects) · graph.js (buses, reverbs, master) · stingers.js (fanfares, endings).
//
// Events consumed: state:replaced, power:cast, lightning, impact, hazard:added, weather:changed, prayer:*, god:xp,
//   god:levelup, god:unlock, god:mastery, god:aspect, age:advanced, civ:died, story:ending, story:beat, story:titan,
//   threat:omen, building:*, person:died, creature:*, form:changed, world:heightChanged, world:treesChanged,
//   save:written, save:error, ui:powerSelected, ui:panel, ui:screen, ui:modal, settings:changed.
// Events emitted: 'audio:caption' {text}  — a short description of an important sound. Lines the HUD does not
//   already caption from the world events themselves are also handed to game.ui.caption(text).
//
// Silent-safe by construction: nothing is built before resume(); if there is no AudioContext, or mute is set
// (?mute=1 or the "mute" setting), every method is a cheap no-op (captions are still emitted: they are for players
// who cannot hear). The context is suspended while the tab is hidden.
import { AudioGraph } from './graph.js';
import { MusicEngine } from './music.js';
import { Ambience } from './ambience.js';
import { SfxEngine } from './sfx.js';
import { Director } from './director.js';
import { renderOffline } from './offline.js';
import { metaFor, powerSfxId, beastSfxId, impactSfxId, isChannel } from './sfxmap.js';
import { POWER_BY_ID } from '../sim/data/powers.js';
import { CREATURE_BY_ID } from '../sim/data/creatures.js';
import { hashString } from '../core/rng.js';
import { sliderToGain, hearingRadius, groundNearness, attenuation, thunderDelay, clamp, clamp01, num, RateLimiter } from './mixmath.js';

/** Sample rate of the live audio context (see build()). */
export const AUDIO_RATE = 32000;
const DEFAULT_VOLUME = { masterVolume: 0.8, musicVolume: 0.7, sfxVolume: 0.8, ambienceVolume: 0.7 };
// sounds the HUD's own caption line already describes from the same world events
const HUD_CAPTIONED = /^(thunder|impact:|weather:|prayer:new|prayer:answered|form:)/;
// Sounds for hazards that no power cast announced (the world, a creature, the Titan, a story beat): every one of the
// canonical hazard kinds reuses the voice of the power that makes it, a little quieter. Long-lived kinds also hold
// a loop while near (HAZARD_LOOPS in sfxmap.js) and fire feeds the ambience's fire bed.
export const HAZARD_ONSET = {
  fire: 'power:fire', lava: 'power:volcano', tornado: 'power:tornado', meteor: 'power:meteor', firestorm: 'power:firestorm',
  wave: 'power:wave', whirlpool: 'power:whirlpool', flood: 'power:flood', quake: 'power:quake', volcano: 'power:volcano',
  miasma: 'power:plague', blessing: 'power:heal', curse: 'power:curse', terror: 'power:terror', petrify: 'power:petrify',
  chasm: 'power:tartarus', aegis: 'power:sig_athena', spring: 'power:spring', hunt: 'power:sig_artemis', gate: 'power:sig_hades',
  sunbeam: 'power:sig_apollo', sunray: 'power:scorch', judgement: 'power:judgement', worldend: 'power:world_end', deluge: 'power:deluge',
};
const ONSET_AFTER_CAST = 1.2;   // real seconds: a god-made hazard this soon after a cast was already voiced by the cast

export function createAudio(game) {
  const events = game.events;
  const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
  const director = new Director();
  const captionGate = new RateLimiter();
  const listener = { x: 0, z: 0, camDist: 600, R: hearingRadius(600), rightX: 1, rightZ: 0, alt: 0.3, ground: 0.4 };

  let ctx = null, graph = null, music = null, ambience = null, sfx = null;
  let unavailable = !AC, wanted = false, pumpTimer = 0, suspendTimer = 0;
  let clock = 0;                      // real seconds since creation (for our own rate limits; no Date.now)
  let lastFrameAt = 0, frameAvg = 0.016;
  let completed = new Set(), ruined = new Set();
  let lastCastRef = null, lastCastT = -1, lastCastX = 0, lastCastZ = 0;
  let channelPower = null, channelSeenAt = -10;
  let lastSummonAt = -10, lastStormCastAt = -10, lastCastAt = -10;
  const pendingOnsets = [];           // god-made hazards waiting to see whether a cast voiced them
  let pendingLament = -1, civDiedByGod = false;
  let uiStamp = 0;                    // counts interface sounds (see the click listener)

  const setting = (key) => {
    let v;
    try { v = game.settings && game.settings.get ? game.settings.get(key) : undefined; } catch { v = undefined; }
    return v;
  };
  const volume = (key) => { const v = setting(key); return clamp01(num(typeof v === 'string' ? Number(v) : v, DEFAULT_VOLUME[key])); };
  const muted = () => {
    const p = game.params && game.params.mute;
    if (p && p !== '0' && p !== 'false') return true;
    const m = setting('mute');
    return m === true || m === 'true' || m === 1;
  };
  const running = () => !!ctx && ctx.state === 'running' && !muted();
  const scoreSeed = () => {
    const st = game.sim && game.sim.state;
    return st ? ((num(st.seed, 1) ^ hashString(String(st.god && st.god.id))) >>> 0) || 1 : 1;
  };

  // Bus faders are relative to their defaults (default slider = unity: the mix is balanced there); the master
  // fader sits after the limiter and never exceeds 1, so the output can never clip whatever the sliders say.
  const busGain = (key) => sliderToGain(volume(key)) / sliderToGain(DEFAULT_VOLUME[key]);
  function applyVolumes(immediate) {
    if (!graph) return;
    const t = ctx.currentTime, tau = immediate ? 0.005 : 0.06;
    graph.master.gain.setTargetAtTime(muted() ? 0 : Math.pow(volume('masterVolume'), 1.5), t, tau);
    graph.musicVol.gain.setTargetAtTime(busGain('musicVolume'), t, tau);
    graph.sfxVol.gain.setTargetAtTime(busGain('sfxVolume'), t, tau);
    graph.ambVol.gain.setTargetAtTime(busGain('ambienceVolume'), t, tau);
  }

  function build() {
    try {
      // CPU budget (measured: the whole engine, audio thread included, in CPU seconds per second of play):
      //  · 32 kHz instead of the device's 44.1/48 kHz cuts every node's work by about a quarter; everything the
      //    orchestra plays lies well under its 16 kHz ceiling. The 'ultra' quality setting keeps the device rate.
      //  · 'balanced' latency (≈10–20 ms buffers): a click 15 ms late is not heard as late.
      const opts = { latencyHint: 'balanced' };
      if (setting('quality') !== 'ultra') opts.sampleRate = AUDIO_RATE;
      try { ctx = new AC(opts); } catch { ctx = new AC({ latencyHint: 'balanced' }); }   // a browser without sampleRate choice
      graph = new AudioGraph(ctx);
      music = new MusicEngine(graph, scoreSeed());
      ambience = new Ambience(graph);
      sfx = new SfxEngine(graph);
      sfx.listener = listener;
      applyVolumes(true);
      // a wake-up (not a clock) so the look-ahead stays fed when frames stall; timing itself is on the audio clock
      pumpTimer = setInterval(() => { if (running() && music.spec) { try { music.pump(ctx.currentTime + lookAhead()); } catch (e) { console.warn('[audio] pump failed', e); } } }, 200);
    } catch (e) {
      console.warn('[audio] unavailable:', e && e.message ? e.message : e);
      unavailable = true; ctx = null; graph = null; music = null; ambience = null; sfx = null;
    }
  }

  const hidden = () => typeof document !== 'undefined' && document.hidden;
  function resume() {
    if (unavailable) return;
    wanted = true;
    if (muted()) return;
    if (!ctx) build();
    if (!ctx) return;
    if (suspendTimer) { clearTimeout(suspendTimer); suspendTimer = 0; }
    if (ctx.state === 'suspended' && !hidden()) { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
    applyVolumes(false);
  }
  function suspendSoon(ms) {
    if (!ctx) return;
    if (suspendTimer) clearTimeout(suspendTimer);
    suspendTimer = setTimeout(() => { suspendTimer = 0; if (ctx && ctx.state === 'running' && (hidden() || muted())) { const p = ctx.suspend(); if (p && p.catch) p.catch(() => {}); } }, ms);
  }

  // first-gesture safety net (the UI also calls resume())
  if (typeof window !== 'undefined' && !unavailable) {
    const once = () => { window.removeEventListener('pointerdown', once, true); window.removeEventListener('keydown', once, true); window.removeEventListener('touchstart', once, true); resume(); };
    window.addEventListener('pointerdown', once, true); window.addEventListener('keydown', once, true); window.addEventListener('touchstart', once, true);
    document.addEventListener('visibilitychange', () => { if (hidden()) suspendSoon(120); else if (wanted) resume(); });
    // interface feedback without asking anything of the UI code: every button clicks, and ticks softly under the pointer
    const control = (e) => (e.target && e.target.closest ? e.target.closest('button, [role="button"], [role="tab"], select, input[type="checkbox"], input[type="range"]') : null);
    let hovered = null;
    document.addEventListener('click', (e) => { // voiced a tick later, and only if the click did not already open, close or select something
      if (!control(e)) return;
      const stamp = uiStamp;
      setTimeout(() => { if (uiStamp === stamp) trigger('ui:click'); }, 0);
    }, true);
    document.addEventListener('pointerover', (e) => { const el = control(e); if (el && el !== hovered) trigger('ui:hover'); hovered = el; }, true);
    // some browsers already allow sound (a previous gesture on this origin): start right away, silently, if so
    try { if (navigator.userActivation && navigator.userActivation.hasBeenActive) resume(); } catch { /* not supported */ }
  }

  const lookAhead = () => clamp(0.25 + frameAvg * 3, 0.3, 1.6);

  // ── captions ──
  // Every important sound is announced as 'audio:caption' {text}. The HUD's caption line (game.ui.caption) already
  // describes a few world events itself (thunder, impacts, weather, prayers, ages, level-ups, forms); for those we
  // only emit the event, for everything else we also hand the line to the HUD so it is actually shown.
  function caption(text, gap = 4, shownByHud = false) {
    if (!text || !captionGate.ok(text, clock, gap)) return;
    events.emit('audio:caption', { text });
    if (shownByHud) return;
    try { if (game.ui && game.ui.caption) game.ui.caption(text.replace(/^\[|\]$/g, '')); } catch { /* the HUD is not up yet */ }
  }
  /** Play a sound (if the engine is live) and caption it (always, when it would be audible). */
  function trigger(id, opts) {
    const meta = metaFor(id);
    if (!meta) return false;
    if (meta.ui) uiStamp++;
    if (meta.caption) {
      let audible = true;
      if (!meta.ui && !meta.global && opts && Number.isFinite(opts.x) && Number.isFinite(opts.z)) {
        audible = Math.max(meta.floor, attenuation(Math.hypot(opts.x - listener.x, opts.z - listener.z), listener.R * meta.far)) > 0.08;
      }
      if (audible) caption(meta.caption, 4, HUD_CAPTIONED.test(id));
    }
    if (!running() || !sfx) return false;
    try { return sfx.play(id, opts); } catch (e) { console.warn('[audio] play failed:', id, e); return false; }
  }
  function stinger(kind, opts, text) {
    if (text) caption(text, 2, kind === 'fanfare' || kind === 'levelUp' || kind === 'lament');
    if (!running() || !music) return;
    try { music.stinger(kind, opts); } catch (e) { console.warn('[audio] stinger failed:', kind, e); }
  }

  // ── event wiring (handlers never throw; they run whether or not the engine is live) ──
  const on = (type, fn) => events.on(type, (p) => { try { fn(p || {}); } catch (e) { console.warn('[audio] handler failed:', type, e); } });

  on('state:replaced', () => {
    completed = new Set(); ruined = new Set();
    const st = game.sim && game.sim.state;
    for (const b of (st && st.buildings) || []) if (b.progress >= 1) completed.add(b.id);
    lastCastRef = st && st.god ? st.god.lastCast : null; lastCastT = lastCastRef ? num(lastCastRef.t, -1) : -1;
    channelPower = null; pendingLament = -1; civDiedByGod = false; pendingOnsets.length = 0;
    director.reset();
    if (music) music.reset(scoreSeed());
    if (sfx) sfx.reset();
    if (ambience) ambience.reset();
  });
  on('power:cast', (e) => {
    const id = e.powerId, def = POWER_BY_ID[id];
    if (!def) return;
    director.onCast(id);
    lastCastAt = clock;
    if (def.creature) lastSummonAt = clock;
    if (id === 'storm' || id === 'judgement') lastStormCastAt = clock;
    if (isChannel(id)) { channelPower = id; channelSeenAt = clock; if (sfx) sfx.channelPulse(id, e.x, e.z); }
    trigger(powerSfxId(id), { x: e.x, z: e.z });
  });
  on('lightning', (e) => {
    const d = Math.hypot(num(e.x) - listener.x, num(e.z) - listener.z);
    trigger(e.big ? 'thunder:big' : 'thunder', { x: e.x, z: e.z, delay: thunderDelay(d) });
  });
  on('impact', (e) => trigger(impactSfxId(e.kind), { x: e.x, z: e.z, size: num(e.r, 20) / 20 }));
  // A god-made hazard is normally voiced by the cast that made it ('power:cast' arrives just after 'hazard:added'),
  // so its onset waits for the next frame and is dropped if a cast came with it. Anything else sounds at once.
  const hazardOnset = (h) => trigger(HAZARD_ONSET[h.kind] || 'impact:generic', { x: h.x, z: h.z, volume: 0.7 });
  on('hazard:added', (e) => {
    const h = e.h; if (!h) return;
    if (h.source === 'god') { if (pendingOnsets.length < 16) pendingOnsets.push({ h, at: clock }); }
    else hazardOnset(h);
  });
  on('weather:changed', (e) => { if (e.kind === 'storm' && clock - lastStormCastAt > 3) trigger('weather:storm'); });
  on('prayer:new', (e) => trigger('prayer:new', e.prayer ? { x: e.prayer.x, z: e.prayer.z } : undefined));
  on('prayer:answered', (e) => { director.onPrayerAnswered(); trigger('prayer:answered', e.prayer ? { x: e.prayer.x, z: e.prayer.z } : undefined); });
  on('prayer:expired', (e) => trigger('prayer:expired', e.prayer ? { x: e.prayer.x, z: e.prayer.z } : undefined));
  on('god:xp', (e) => trigger('xp', { step: e.track === 'grace' ? 7 : e.track === 'wrath' ? -5 : 0 }));
  on('god:unlock', () => trigger('unlock'));
  on('god:levelup', () => stinger('levelUp', {}, '[A radiant flourish: the god grows in power]'));
  on('age:advanced', (e) => stinger('fanfare', { age: num(e.age, 0) }, `[Fanfare: ${e.def && e.def.name ? e.def.name : 'a new age'}]`));
  on('civ:died', (e) => { civDiedByGod = !!e.byGod; pendingLament = clock + 1.5; }); // an ending may follow at once: it takes precedence
  on('story:ending', (e) => {
    pendingLament = -1;
    const st = game.sim && game.sim.state, view = e.ending || null;
    // the ending's own verdict when it is given ({survives, tone}); otherwise read it from the world and the id
    const survives = view && typeof view.survives === 'boolean' ? view.survives : !!(st && st.civ && st.civ.alive !== false);
    const wrathful = view && view.tone ? view.tone === 'wrath' : (!survives && (civDiedByGod || /unmak|destroy|doom|wrath|ruin|ash|apocal|tyrant|kata|titanom/i.test(String(e.endingId || ''))));
    if (wrathful) stinger('triumph', { dark: true }, '[A dark triumph: drums and brass]');
    else if (survives) stinger('triumph', {}, '[Triumphal music]');
    else stinger('elegy', {}, '[An elegy for a vanished people]');
  });
  on('story:beat', () => trigger('omen'));
  on('threat:omen', () => trigger('omen'));
  on('story:titan', (e) => { if (e.phase === 'wake') trigger('beast:titan', { x: e.x, z: e.z }); else if (e.phase === 'fall') trigger('beast:death', { x: e.x, z: e.z, size: 8 }); });
  on('god:mastery', () => trigger('unlock'));
  on('god:aspect', () => trigger('unlock'));
  on('building:added', (e) => {
    const b = e.b; if (!b) return;
    if (b.progress >= 1) completed.add(b.id);
    if (b.civId === 0) trigger('build:start', { x: b.x, z: b.z });
  });
  on('building:changed', (e) => {
    const b = e.b; if (!b) return;
    if (b.progress >= 1 && b.status === 'active' && !completed.has(b.id)) { completed.add(b.id); trigger('build:done', { x: b.x, z: b.z }); }
    if (b.status === 'ruin' && !ruined.has(b.id)) { ruined.add(b.id); trigger('build:collapse', { x: b.x, z: b.z }); }
  });
  on('building:removed', (e) => {
    const b = e.b; if (!b) return;
    completed.delete(b.id);
    if (!ruined.delete(b.id)) trigger('build:collapse', { x: b.x, z: b.z });
  });
  on('person:died', (e) => {
    const p = e.p; if (!p) return;
    const st = game.sim && game.sim.state;
    if (p.civId === 0) director.onDeath(st && st.civ && st.civ.stats ? st.civ.stats.pop : 50);
    trigger('death', { x: p.x, z: p.z });
  });
  on('creature:spawned', (e) => {
    const c = e.c; if (!c || clock - lastSummonAt < 0.8) return; // a summoning power already voiced it
    trigger(beastSfxId(c.type), { x: c.x, z: c.z, size: num(c.scale, 1) });
  });
  on('creature:died', (e) => {
    const c = e.c; if (!c) return;
    const def = CREATURE_BY_ID[c.type];
    trigger('beast:death', { x: c.x, z: c.z, size: (def ? num(def.height, 3) : 3) / 3 * num(c.scale, 1) });
  });
  on('form:changed', (e) => trigger(e.form ? 'form:descend' : 'form:ascend'));
  on('save:written', () => trigger('ui:save'));
  on('save:error', () => trigger('ui:error'));
  on('ui:panel', (e) => trigger(e.open ? 'ui:open' : 'ui:close'));
  on('ui:screen', (e) => trigger(e.open ? 'ui:open' : 'ui:close'));
  on('ui:modal', (e) => { if (e.open) trigger('ui:open'); });
  on('ui:powerSelected', (e) => { if (e.powerId) trigger('ui:select'); });
  on('world:heightChanged', () => { if (channelPower && channelPower !== 'forest' && channelPower !== 'scorch') channelSeenAt = clock; });
  on('world:treesChanged', () => { if (channelPower === 'forest') channelSeenAt = clock; });
  on('settings:changed', (e) => {
    if (e.key === 'mute') {
      if (muted()) { applyVolumes(false); suspendSoon(300); } else if (wanted) resume();
    } else if (e.key && /Volume$/.test(e.key)) applyVolumes(false);
  });

  /** Where the god's ear is: the camera focus (or the animal body), how far the eye is from it, and which way is right. */
  function updateListener(state) {
    const eng = game.engine, rig = eng && eng.cameraRig, cam = eng && eng.camera;
    const form = state && state.god && state.god.form;
    let x = 0, z = 0, dist = 600;
    if (rig && rig.focus) { x = num(rig.focus.x); z = num(rig.focus.z); dist = num(rig.dist, 600); }
    if (form) { x = num(form.x, x); z = num(form.z, z); dist = Math.min(dist, 60); }
    else if (cam && cam.position && rig && rig.focus) {
      const d = Math.hypot(cam.position.x - x, cam.position.y - num(rig.focus.y), cam.position.z - z);
      if (Number.isFinite(d) && d > 1) dist = d;
    }
    listener.x = x; listener.z = z; listener.camDist = dist;
    listener.R = hearingRadius(dist);
    listener.alt = clamp01((dist - 80) / 1800);
    listener.ground = groundNearness(dist);
    const m = cam && cam.matrixWorld && cam.matrixWorld.elements;
    if (m && Number.isFinite(m[0]) && Number.isFinite(m[2]) && (m[0] !== 0 || m[2] !== 0)) { listener.rightX = m[0]; listener.rightZ = m[2]; }
    else if (rig && Number.isFinite(rig.yaw)) { listener.rightX = Math.cos(rig.yaw); listener.rightZ = -Math.sin(rig.yaw); }
  }

  /** Is a channelled power still being held? Signs: fresh casts recorded on the god, terrain/tree edits, the sunray. */
  function trackChannel(state) {
    const lc = state && state.god ? state.god.lastCast : null;
    if (lc && (lc !== lastCastRef || num(lc.t, -1) !== lastCastT || lc.x !== lastCastX || lc.z !== lastCastZ)) {
      lastCastRef = lc; lastCastT = num(lc.t, -1); lastCastX = lc.x; lastCastZ = lc.z;
      if (isChannel(lc.powerId)) { channelPower = lc.powerId; channelSeenAt = clock; }
    }
    if (!channelPower) return;
    if (channelPower === 'scorch' && state && state.hazards) { // the glare is re-positioned every frame while held
      for (let i = 0; i < state.hazards.length; i++) if (state.hazards[i].kind === 'sunray') { channelSeenAt = clock; break; }
    }
    // the mouse still down with the same power selected bridges frames in which no sign arrived
    const ctl = game.controller, mouse = game.input && game.input.mouse;
    const held = ctl && ctl.selectedPower === channelPower && mouse && (mouse.buttons & 1);
    if (clock - channelSeenAt < 0.02 || (held && clock - channelSeenAt < 0.6)) { if (sfx) sfx.channelPulse(channelPower); director.onChannel(frameAvg); }
    else if (clock - channelSeenAt > 1) channelPower = null;
  }

  let padRetryAt = 0;
  function update(rdt) {
    const dt = clamp(num(rdt, 0.016), 0, 0.25);
    clock += dt;
    // a player on a gamepad alone never clicks or types: treat the pad as the first gesture (browsers that do not
    // count it leave the context suspended, and the next try comes a moment later)
    if (!unavailable && game.input && game.input.device === 'gamepad' && (!ctx || ctx.state === 'suspended') && clock >= padRetryAt && !hidden()) {
      padRetryAt = clock + 2;
      resume();
    }
    // real frame spacing (the game clamps rdt): drives the scheduler's look-ahead
    const nowMs = typeof performance !== 'undefined' ? performance.now() : 0;
    if (lastFrameAt) frameAvg += (clamp((nowMs - lastFrameAt) / 1000, 0.001, 2) - frameAvg) * 0.15;
    lastFrameAt = nowMs;
    const state = game.sim ? game.sim.state : null;
    updateListener(state);
    const spec = director.update(dt, state, game.mode);
    for (let i = 0; i < pendingOnsets.length; i++) { const p = pendingOnsets[i]; if (Math.abs(lastCastAt - p.at) > ONSET_AFTER_CAST) hazardOnset(p.h); }
    pendingOnsets.length = 0;
    if (pendingLament > 0 && clock >= pendingLament) { pendingLament = -1; stinger('lament', {}, '[A long lament for a fallen people]'); }
    trackChannel(state);
    if (!running()) return;
    try {
      const paused = !!game.paused && game.mode === 'play';
      graph.musicDuck.gain.setTargetAtTime(paused ? 0.32 : 1, ctx.currentTime, 0.25);
      music.setSpec(spec);
      music.updateLevels();
      music.pump(ctx.currentTime + lookAhead());
      sfx.key = music.key;
      ambience.update(dt, state, listener, { night: director.moods.night, paused, tonic: music.key });
      sfx.update(dt, state, { paused, frameHold: frameAvg * 2.5 });
    } catch (e) {
      console.warn('[audio] update failed', e);
    }
  }

  const debug = {
    /** Live numbers for tests and the debug overlay. */
    stats() {
      return {
        available: !unavailable, built: !!ctx, state: ctx ? ctx.state : 'none', muted: muted(), sampleRate: ctx ? ctx.sampleRate : 0,
        time: ctx ? +ctx.currentTime.toFixed(3) : 0,
        musicVoices: music ? music.orch.ledger.activeAt(ctx.currentTime) : 0, musicQueued: music ? music.orch.ledger.size : 0, sfxVoices: sfx ? sfx.world.size + sfx.uiVoices.size : 0,
        bars: music ? music.barsScheduled : 0, notes: music ? music.orch.notesPlayed : 0, voicesDropped: music ? music.orch.ledger.dropped : 0,
        sfxPlayed: sfx ? sfx.played : 0, sfxSuppressed: sfx ? sfx.suppressed : 0, channelling: sfx ? sfx.channelling : null,
        spec: director.spec ? director.spec.key : '', bpm: director.spec ? Math.round(director.spec.bpm) : 0,
        moods: { ...director.moods }, ambience: ambience ? { ...ambience.levels } : null,
        beds: ambience ? Object.keys(ambience.beds).filter((k) => ambience.beds[k].active) : [],
        loops: sfx ? Object.keys(sfx.loops).filter((k) => sfx.loops[k].active) : [],
        lookAhead: +lookAhead().toFixed(3),
      };
    },
    /** Offline render + measurement of a scripted scene (see offline.js). */
    render: (opts) => renderOffline(opts),
    director,
  };

  return {
    update,
    resume,
    /** Play a sound effect by id (see sfxmap.js). opts: {x, z, volume, size}. Returns whether a voice started. */
    play(sfxId, opts) { return trigger(String(sfxId), opts); },
    debug,
    /** Stop the engine for good (tests / hot reload). */
    dispose() {
      if (pumpTimer) clearInterval(pumpTimer);
      if (suspendTimer) clearTimeout(suspendTimer);
      if (ctx && ctx.close) { const p = ctx.close(); if (p && p.catch) p.catch(() => {}); }
      ctx = null; graph = null; music = null; ambience = null; sfx = null; wanted = false;
    },
  };
}
