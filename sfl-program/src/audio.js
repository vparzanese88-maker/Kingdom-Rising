// Synthesized sound: control-room ambience, console beeps, rocket roar, sonic booms, cheering.
// The Director's briefing is spoken with the browser's speech voice.
let ctx = null, master = null, roomGain = null, rocketGain = null, rocketFilter = null, cheerGain = null;

function noiseBuffer(sec = 2, brown = false) {
  const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate); const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
  return b;
}
function loopNoise(brown, dest) { const s = ctx.createBufferSource(); s.buffer = noiseBuffer(3, brown); s.loop = true; s.connect(dest); s.start(); return s; }

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = 0.8;
  const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
  // room tone
  roomGain = ctx.createGain(); roomGain.gain.value = 0; roomGain.connect(master);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320; lp.connect(roomGain);
  loopNoise(true, lp);
  const hum = ctx.createOscillator(); hum.frequency.value = 60; const hg = ctx.createGain(); hg.gain.value = 0.012; hum.connect(hg); hg.connect(roomGain); hum.start();
  // rocket
  rocketGain = ctx.createGain(); rocketGain.gain.value = 0; rocketGain.connect(master);
  rocketFilter = ctx.createBiquadFilter(); rocketFilter.type = 'lowpass'; rocketFilter.frequency.value = 900; rocketFilter.connect(rocketGain);
  loopNoise(true, rocketFilter);
  const crackle = ctx.createBiquadFilter(); crackle.type = 'bandpass'; crackle.frequency.value = 1400; crackle.Q.value = 0.6;
  const cg = ctx.createGain(); cg.gain.value = 0.25; crackle.connect(cg); cg.connect(rocketFilter);
  loopNoise(false, crackle);
  // crowd
  cheerGain = ctx.createGain(); cheerGain.gain.value = 0; cheerGain.connect(master);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.8; bp.connect(cheerGain);
  loopNoise(false, bp);
}

let beepT = 0;
export function setRoom(on, dt) {
  if (!ctx) return;
  roomGain.gain.value += ((on ? 0.22 : 0) - roomGain.gain.value) * Math.min(1, dt * 2);
  if (on) { beepT -= dt; if (beepT < 0) { beepT = 1.5 + Math.random() * 5; beep(600 + Math.random() * 1400, 0.06, 0.025); } }
}

export function beep(f = 880, len = 0.08, vol = 0.08) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(vol, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + len);
  o.connect(g); g.connect(master); o.start(); o.stop(ctx.currentTime + len + 0.02);
}
export function click() { beep(1800, 0.03, 0.05); }

// level: 0..1 loudness, muffle: 0 (close) .. 1 (far, only the rumble)
export function setRocket(level, muffle = 0, dt = 0.016) {
  if (!ctx) return;
  rocketGain.gain.value += (level * 0.9 - rocketGain.gain.value) * Math.min(1, dt * 3);
  rocketFilter.frequency.value = 180 + (1 - muffle) * 1600;
}
export function boom(vol = 1) {
  if (!ctx) return;
  const s = ctx.createBufferSource(); s.buffer = noiseBuffer(3, true);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol * 1.6, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 2.8);
  s.connect(f); f.connect(g); g.connect(master); s.start();
}
export function cheer(sec = 4) {
  if (!ctx) return;
  const t = ctx.currentTime;
  cheerGain.gain.cancelScheduledValues(t);
  cheerGain.gain.setValueAtTime(0, t); cheerGain.gain.linearRampToValueAtTime(0.35, t + 0.4); cheerGain.gain.linearRampToValueAtTime(0.25, t + sec * 0.6); cheerGain.gain.linearRampToValueAtTime(0, t + sec);
  // applause clicks
  for (let i = 0; i < sec * 60; i++) {
    const when = t + Math.random() * sec;
    const s = ctx.createBufferSource(); s.buffer = clickBuf();
    const g = ctx.createGain(); g.gain.value = 0.05 + Math.random() * 0.06; s.playbackRate.value = 0.7 + Math.random() * 0.6;
    s.connect(g); g.connect(master); s.start(when);
  }
}
let cb = null;
function clickBuf() { if (cb) return cb; cb = ctx.createBuffer(1, ctx.sampleRate * 0.03, ctx.sampleRate); const d = cb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.004)); return cb; }

/* ---------- Speech ---------- */
let voice = null, speechOn = true;
export function setSpeech(on) { speechOn = on; if (!on) speechSynthesis?.cancel(); }
function pickVoice() {
  if (voice || !window.speechSynthesis) return voice;
  const vs = speechSynthesis.getVoices();
  voice = vs.find((v) => /en-US/i.test(v.lang) && /(Guy|David|Daniel|Alex|Male|Google US English)/i.test(v.name)) || vs.find((v) => /en-US/i.test(v.lang)) || vs.find((v) => /^en/i.test(v.lang)) || null;
  return voice;
}
if (window.speechSynthesis) speechSynthesis.onvoiceschanged = () => { voice = null; pickVoice(); };
let speaking = 0;
export function say(text, onEnd) {
  if (!speechOn || !window.speechSynthesis) { setTimeout(() => onEnd?.(), 1500 + text.length * 55); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice(); if (v) u.voice = v;
  u.rate = 1.0; u.pitch = 0.9;
  speaking = 1;
  let ended = false; const done = () => { if (ended) return; ended = true; speaking = 0; onEnd?.(); };
  u.onend = done; u.onerror = done;
  u.onboundary = () => { speaking = 1; };
  speechSynthesis.speak(u);
  setTimeout(() => { if (!ended && !speechSynthesis.speaking) done(); }, 2000 + text.length * 90);
}
export function stopSpeech() { window.speechSynthesis?.cancel(); speaking = 0; }
export function talking() { return speaking; }
