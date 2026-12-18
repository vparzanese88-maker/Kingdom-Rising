// OFFLINE RENDER — builds the complete audio graph on an OfflineAudioContext, plays a scripted scene through the
// same engines the game uses, and measures the result. This is how the mix is verified without ears: no NaN or
// infinite samples, no clipping, no silence where there should be sound, and a sane balance between the score,
// the ambience and the effects. Exposed as game.audio.debug.render(opts).
import { AudioGraph } from './graph.js';
import { MusicEngine } from './music.js';
import { Ambience, ambienceLevels } from './ambience.js';
import { SfxEngine } from './sfx.js';
import { buildSpec } from './palettes.js';
import { analyse, gainToDb } from './mixmath.js';

/**
 * @param {object} o
 * @param {number} [o.seconds=10]
 * @param {number} [o.sampleRate=44100]
 * @param {object} [o.score]     {scene:'title'|'age', age, godId, moods, chamber} → the score plays for the whole render
 * @param {number} [o.seed=7]
 * @param {Array<[number,string,object?]>} [o.stingers]  [time, kind, opts]
 * @param {Array<object>} [o.notes]   raw orchestra notes {t, inst, midi, dur, vel, art?, vowel?} (instrument checks)
 * @param {object} [o.ambience]  listener snapshot for ambienceLevels() (see ambience.js); adds a few birds/owls/hammers
 * @param {Array<[number,string,object?]>} [o.sfx]  [time, id, playOptions]
 * @param {string[]} [o.loops]   sfx loop beds held at full level (e.g. ['sculpt'])
 * @param {{music?:number, sfx?:number, ambience?:number}} [o.volumes]  bus gains (default 1)
 * @param {boolean} [o.wave]     also return the rendered left channel (Float32Array)
 * @returns {Promise<{seconds, peak, peakDb, rms, rmsDb, bad, silentSeconds, loudestSecondDb, quietestSecondDb, voices, wave?}>}
 */
export async function renderOffline(o = {}) {
  const OAC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!OAC) throw new Error('OfflineAudioContext unavailable');
  const seconds = o.seconds || 10, sr = o.sampleRate || 44100;
  const ctx = new OAC(2, Math.ceil(seconds * sr), sr);
  const graph = new AudioGraph(ctx);
  const vol = o.volumes || {};
  graph.musicVol.gain.value = vol.music ?? 1; graph.sfxVol.gain.value = vol.sfx ?? 1; graph.ambVol.gain.value = vol.ambience ?? 1;
  const music = new MusicEngine(graph, o.seed || 7);
  let voices = 0;
  if (o.score) {
    const spec = buildSpec(o.score);
    music.setSpec(spec); music.updateLevels(); music.pump(seconds);
    voices = music.orch.notesPlayed;
  }
  if (o.notes) for (const n of o.notes) { music.orch.note({ role: 'stinger', ...n }, n.t || 0); voices++; }
  if (o.stingers) {
    if (!music.spec) music.setSpec(buildSpec({ scene: 'title' }));
    // stingers are scheduled relative to "now" (0 offline): shift their events by the requested time
    for (const [t, kind, opts] of o.stingers) {
      const orig = music.orch.note.bind(music.orch);
      music.orch.note = (e, when) => orig(e, when + t);
      music.stinger(kind, opts || {});
      music.orch.note = orig;
    }
  }
  if (o.ambience) {
    const amb = new Ambience(graph);
    amb.snap = { ...amb.snap, ...o.ambience };
    amb.levels = ambienceLevels(amb.snap);
    amb.applyLevels(0, 1, o.score ? buildSpec(o.score).tonic : 50);
    const lv = amb.levels;
    for (let t = 0.5; t < seconds; t += 1.7) {
      if (lv.birds > 0.05) amb._bird(t, lv.birds);
      if (lv.city > 0.08) amb._hammer(t + 0.6, lv.city, amb.snap.age);
    }
    if (lv.owls > 0.2) amb._owl(1.2, lv.owls);
    if (lv.city > 0.12 && amb.snap.age >= 3) amb._templeBell(2, lv.city, amb.snap.age, 50);
  }
  let sfxPlayed = 0;
  if (o.sfx || o.loops) {
    const sfx = new SfxEngine(graph);
    for (const [t, id, opts] of o.sfx || []) { if (sfx.play(id, { ...(opts || {}), delay: t })) sfxPlayed++; sfx.rate.reset(); sfx.starts.length = 0; }
    for (const kind of o.loops || []) if (sfx.loops[kind]) sfx.loops[kind].set(1, 0, 0.1);
  }
  const buf = await ctx.startRendering();
  const l = buf.getChannelData(0), r = buf.getChannelData(1);
  const a = analyse(l), b = analyse(r);
  // second-by-second loudness (both channels): silence and balance checks
  let silent = 0, loud = -200, quiet = 0;
  const win = sr;
  for (let s = 0; s + win <= l.length; s += win) {
    let sum = 0;
    for (let i = s; i < s + win; i++) sum += l[i] * l[i] + r[i] * r[i];
    const db = gainToDb(Math.sqrt(sum / (2 * win)));
    if (db < -70) silent++;
    if (db > loud) loud = db;
    if (db < quiet) quiet = db;
  }
  const peak = Math.max(a.peak, b.peak), rms = Math.sqrt((a.rms * a.rms + b.rms * b.rms) / 2);
  const out = {
    seconds, peak: +peak.toFixed(4), peakDb: +gainToDb(peak).toFixed(1), rms: +rms.toFixed(5), rmsDb: +gainToDb(rms).toFixed(1),
    bad: a.bad + b.bad, silentSeconds: silent, loudestSecondDb: +loud.toFixed(1), quietestSecondDb: +quiet.toFixed(1), voices, sfxPlayed,
  };
  if (o.wave) out.wave = l;
  return out;
}
