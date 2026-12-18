// The Mission OS on the player's desk: Program, Rocket Builder, Launch Control, Moon Ops.
import { S, dateStr, money, changed, save, toast, news } from './state.js';
import { ENGINES, CARGO, CARGO_ORDER, DEST, DV_MARKS, SITES, MILESTONES, FUELS } from './data.js';
import { analyze, maxPayload, defaultDesign, cargoMass } from './rocket.js';
import { click } from './audio.js';
import { fmtT } from './launch.js';

const $ = (s, r = document) => r.querySelector(s);
const put = (el, html) => { if (el && el._h !== html) { el._h = html; el.innerHTML = html; return true; } return false; };
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

export const PRESETS = {
  light: { name: 'Light lifter', d: defaultDesign() },
  heavy: { name: 'Heavy (27 engines)', d: { s1: { engine: 'kestrel', n: 27, prop: 1230, reuse: false }, s2: { engine: 'kestrelV', n: 1, prop: 120 }, s3: { on: true, engine: 'aegis', n: 4, prop: 12 }, cargo: {}, dest: 'surf', insure: false } },
  super: { name: 'Super heavy (Condor)', lock: 'condor', d: { s1: { engine: 'condor', n: 33, prop: 3400, reuse: true }, s2: { engine: 'condorV', n: 6, prop: 1200 }, s3: { on: true, engine: 'hydra', n: 4, prop: 40 }, cargo: {}, dest: 'surf', insure: false } },
};

export function objective(moon) {
  const built = (k) => S.moon.built.some((b) => b.kind === k);
  const done = (k) => S.moon.built.some((b) => b.kind === k && b.done);
  const have = (k) => built(k) || (S.moon.cargo[k] || 0) > 0;
  if (!S.orbit.mapper) return 'Design a rocket and put a Lunar Mapper satellite into lunar orbit.';
  if (!S.site) return 'Open Moon Ops and choose where to build the base.';
  if (SITES[S.site].relay && !S.orbit.relay) return 'Launch a Lunar Relay satellite. At the pole, robots need it to hear us.';
  if (!S.moon.rovers) return 'Land builder robots on the Moon (Rocket Builder: destination Lunar surface).';
  if (!have('solar')) return 'Land solar arrays and have the robots put them up.';
  if (!have('battery')) return 'Land a battery bank to ride out the shadows.';
  if (!have('sinter')) return 'Land a regolith sintering kit and build a landing pad.';
  if (!have('hab') || !have('ecls')) return 'Land a habitat and a life support unit. They are heavy: you will need the Condor super heavy.';
  if (SITES[S.site].ice && !have('drill')) return 'Land an ice extractor and build it on the ice in the shadowed crater.';
  if (!have('isru')) return 'Land an electrolysis plant to make oxygen' + (SITES[S.site].ice ? ' from lunar water.' : ' from regolith.');
  if (!have('depot')) return 'Land a propellant depot so crews can refuel for the trip home.';
  if (moon && !S.milestones.crew) { const c = moon.checklist().find((x) => !x.ok); if (c) return 'Crew-ready checklist: ' + c.label + '.'; }
  if (S.milestones.crew) return 'The base is ready for crew! Next chapter: fly there yourself (coming in the next update).';
  return done('hab') ? 'Finish the crew-ready checklist in Moon Ops.' : 'Keep building the base.';
}

const FACTS = [
  'The rocket equation: Δv = Isp × g₀ × ln(full mass ÷ empty mass). Doubling Δv takes far more than double the propellant.',
  'Reaching low Earth orbit takes about 9.3 km/s once gravity and air drag are paid for. Going on to land on the Moon takes about 15.2 km/s in total.',
  'Craters near the lunar south pole never see sunlight. They are colder than −230 °C and hold water ice, found by NASA\'s LCROSS impact and LRO.',
  'Ridges near the south pole are sunlit up to 90% of the time, because the Sun circles just above the horizon there.',
  'Lunar dust is sharp, glassy and electrostatic. Rocket exhaust blasts it sideways at over 1 km/s, so bases need landing pads.',
  'Splitting water makes oxygen to breathe and hydrogen and oxygen for rockets. Water is the most valuable thing on the Moon.',
  'A lunar day lasts 29.5 Earth days. At the equator that means about 14 days of sunlight and 14 days of darkness at −170 °C.',
  'Regolith piled on a habitat shields the crew from cosmic rays and solar flares. About 2–3 m of it cuts the dose a lot.',
];

export function buildDesk(ctx) {
  const view = $('#view');
  let tab = 'program', key = '', lastRefresh = 0;
  const D = () => (S.design ||= defaultDesign());

  for (const b of document.querySelectorAll('#nav button')) b.onclick = () => { click(); setTab(b.dataset.tab); };
  $('#bStand').onclick = () => ctx.onStand();

  function setTab(t) {
    tab = t; key = '';
    for (const b of document.querySelectorAll('#nav button')) b.classList.toggle('sel', b.dataset.tab === t);
    ctx.onTab?.(t);
    render();
  }

  function render() {
    view.innerHTML = '';
    if (tab === 'program') renderProgram();
    else if (tab === 'build') renderBuild();
    else if (tab === 'launch') renderLaunch();
    else if (tab === 'moon') renderMoon();
    refresh(true);
  }

  /* ---------------- Program ---------------- */
  function renderProgram() {
    view.innerHTML = `<div class="panel" id="pProg"><div class="col">
      <h2>Program overview</h2>
      <div class="objective"><small class="hint">CURRENT OBJECTIVE</small><br><b id="pObj"></b></div>
      <h3>Milestones and sponsors</h3><div id="pMs"></div>
      <h3>Science brief</h3>${FACTS.map((f) => `<div class="fact">• ${f}</div>`).join('')}
    </div><div class="col">
      <h3>Finances</h3><div class="kv" id="pFin"></div>
      <h3>Mission log</h3><div class="news" id="pNews"></div>
    </div></div>`;
  }

  /* ---------------- Rocket Builder ---------------- */
  function engineOptions(stage, sel) {
    return Object.entries(ENGINES).filter(([, e]) => e.stages.includes(stage)).map(([k, e]) => {
      const locked = e.unlock && !S.unlocks[e.unlock];
      return `<option value="${k}" ${k === sel ? 'selected' : ''} ${locked ? 'disabled' : ''}>${e.name}${locked ? ' (locked)' : ''} · ${FUELS[e.fuel].name}</option>`;
    }).join('');
  }
  function stageHTML(i, st, title) {
    const e = ENGINES[st.engine];
    const pr = i === 1 ? [20, 4000, 5] : i === 2 ? [2, 1500, 1] : [0.5, 80, 0.5];
    return `<div class="stage" data-s="${i}">
      <div class="hd"><span>${title}</span>${i === 1 ? `<label class="hint"><input type="checkbox" data-k="reuse" ${st.reuse ? 'checked' : ''}> Reusable (lands itself)</label>` : ''}${i === 3 ? `<label class="hint"><input type="checkbox" data-k="on" ${st.on ? 'checked' : ''}> Fitted</label>` : ''}</div>
      <div class="ctrl"><label>Engine</label><select data-k="engine" style="grid-column:2/4">${engineOptions(i, st.engine)}</select></div>
      <div class="hint" style="margin:-2px 0 4px">${esc(e.note)} ${e.thrustSL ? Math.round(e.thrustSL) + ' kN sea level,' : ''} ${Math.round(e.thrustVac)} kN vacuum, Isp ${e.ispVac} s.</div>
      <div class="ctrl"><label>Engines</label><input type="range" data-k="n" min="1" max="${e.max}" step="1" value="${Math.min(st.n, e.max)}"><output>${st.n}</output></div>
      <div class="ctrl"><label>Propellant</label><input type="range" data-k="prop" min="${pr[0]}" max="${pr[1]}" step="${pr[2]}" value="${st.prop}"><output>${st.prop} t</output></div>
    </div>`;
  }
  function renderBuild() {
    const d = D();
    const presets = Object.entries(PRESETS).map(([k, p]) => `<button class="btn small" data-preset="${k}" ${p.lock && !S.unlocks[p.lock] ? 'disabled title="Unlocks with a sponsor milestone"' : ''}>${p.name}${p.lock && !S.unlocks[p.lock] ? ' 🔒' : ''}</button>`).join('');
    const cargo = CARGO_ORDER.map((k) => { const c = CARGO[k]; return `<div class="cargo" title="${esc(c.desc)}"><span>${c.icon}</span><span>${c.name}</span><span class="m">${c.mass} t · ${money(c.cost)}</span><button class="btn small" data-c="${k}" data-d="-1">−</button><span class="n" id="cn_${k}">${d.cargo[k] || 0}</span><button class="btn small" data-c="${k}" data-d="1">+</button></div>`; }).join('');
    view.innerHTML = `
      <div class="panel" id="pBuildSum"><h2>Flight analysis</h2><div id="sumBody"></div></div>
      <div class="panel" id="pBuild">
        <h2>Rocket builder</h2>
        <div class="presets">${presets}</div>
        <div class="ctrl"><label>Destination</label><select id="dest" style="grid-column:2/4">${Object.entries(DEST).map(([k, v]) => `<option value="${k}" ${k === d.dest ? 'selected' : ''}>${v.name} · needs ${(v.need / 1000).toFixed(1)} km/s</option>`).join('')}</select></div>
        <div id="stages">${stageHTML(1, d.s1, 'Stage 1 · booster')}${stageHTML(2, d.s2, 'Stage 2 · upper stage')}${stageHTML(3, d.s3, 'Stage 3 · transfer / lander')}</div>
        <h3>Cargo manifest</h3>${cargo}
        <label class="hint" style="display:block;margin-top:10px"><input type="checkbox" id="insure" ${d.insure ? 'checked' : ''}> Launch insurance (10% of cargo value, refunds cargo if the flight fails)</label>
      </div>
      <div id="dvWrap"><span class="hint">DELTA-V BUDGET (each colour is a stage; dashed lines are what each destination needs)</span><div id="dvBar"></div></div>
      <button class="btn go" id="launchBtn">LAUNCH</button>`;
    let rebuildT = 0;
    const rebuild3D = () => { clearTimeout(rebuildT); rebuildT = setTimeout(() => ctx.site.setDesign(D()), 120); };
    view.querySelectorAll('.stage').forEach((el) => {
      const i = +el.dataset.s, st = d['s' + i];
      el.querySelectorAll('[data-k]').forEach((inp) => {
        inp.oninput = inp.onchange = () => {
          const k = inp.dataset.k;
          if (inp.type === 'checkbox') st[k] = inp.checked;
          else if (k === 'engine') { st.engine = inp.value; st.n = Math.min(st.n, ENGINES[st.engine].max); key = ''; renderBuildSoon(); }
          else { st[k] = +inp.value; inp.nextElementSibling.textContent = st[k] + (k === 'prop' ? ' t' : ''); }
          rebuild3D(); refresh(true); save();
        };
      });
    });
    $('#dest').onchange = (e) => { d.dest = e.target.value; refresh(true); save(); };
    $('#insure').onchange = (e) => { d.insure = e.target.checked; refresh(true); };
    view.querySelectorAll('[data-c]').forEach((b) => b.onclick = () => {
      click(); const k = b.dataset.c; d.cargo[k] = Math.max(0, Math.min(12, (d.cargo[k] || 0) + +b.dataset.d));
      if (!d.cargo[k]) delete d.cargo[k];
      $('#cn_' + k).textContent = d.cargo[k] || 0; refresh(true); save();
    });
    view.querySelectorAll('[data-preset]').forEach((b) => b.onclick = () => {
      click(); const p = JSON.parse(JSON.stringify(PRESETS[b.dataset.preset].d));
      p.cargo = d.cargo; p.insure = d.insure;
      S.design = p; ctx.site.setDesign(p); render(); save();
    });
    $('#launchBtn').onclick = () => {
      const a = analyze(D());
      if (!canLaunch(a).ok) return;
      ctx.onLaunch(D(), a); setTab('launch');
    };
  }
  let soon = 0;
  function renderBuildSoon() { clearTimeout(soon); soon = setTimeout(() => { if (tab === 'build') render(); }, 10); }
  function canLaunch(a) {
    const flying = ctx.site.flight && !['done', 'failed'].includes(ctx.site.flight.phase);
    if (flying) return { ok: false, why: 'A flight is in progress' };
    if (!a.ok) return { ok: false, why: 'Fix the design first' };
    if (S.money < a.cost.total) return { ok: false, why: 'Not enough budget (' + money(a.cost.total) + ')' };
    if (D().dest === 'surf' && !S.site) return { ok: false, why: 'Pick a landing site in Moon Ops first' };
    return { ok: true };
  }
  function refreshBuild() {
    const d = D(), a = analyze(d);
    const sb = $('#sumBody'); if (!sb) return;
    const mp = maxPayload(d, d.dest);
    const pct = (x) => (x * 100).toFixed(1) + '%';
    put(sb, `<div class="kv">
      <span>Liftoff mass</span><span>${a.mass.toFixed(0)} t</span>
      <span>Height</span><span>${(ctx.site.rocket?.userData.height || 0).toFixed(0)} m</span>
      <span>Liftoff thrust/weight</span><span class="${a.twr < 1.15 ? 'bad' : 'good'}">${a.twr.toFixed(2)}</span>
      <span>Stage 1 Δv</span><span>${a.s1.dv.toFixed(0)} m/s</span>
      <span>Stage 2 Δv</span><span>${a.s2.dv.toFixed(0)} m/s</span>
      ${a.s3 ? `<span>Stage 3 Δv</span><span>${a.s3.dv.toFixed(0)} m/s</span><span>Lander T/W on the Moon</span><span class="${a.twr3 < 1.2 && d.dest === 'surf' ? 'bad' : ''}">${a.twr3.toFixed(2)}</span>` : ''}
      <span>Total Δv</span><span class="${a.dv >= a.need ? 'good' : 'bad'}">${a.dv.toFixed(0)} / ${a.need} m/s</span>
      <span>Cargo</span><span>${cargoMass(d.cargo).toFixed(1)} t</span>
      <span>Max cargo to ${DEST[d.dest].short}</span><span>${mp.toFixed(1)} t</span>
    </div>
    <h3>Cost</h3><div class="kv">
      <span>Rocket hardware</span><span>${money(a.cost.s1 + a.cost.s2 + a.cost.s3)}</span>
      <span>Propellant</span><span>${money(a.cost.prop)}</span>
      <span>Range and pad crew</span><span>${money(a.cost.ops)}</span>
      <span>Cargo</span><span>${money(a.cost.cargo)}</span>
      ${a.cost.insure ? `<span>Insurance</span><span>${money(a.cost.insure)}</span>` : ''}
      <span><b>Total</b></span><span><b>${money(a.cost.total)}</b></span>
      ${a.refund ? `<span>Booster value if it lands</span><span class="good">+${money(a.refund)}</span>` : ''}
    </div>
    <h3>Odds</h3><div class="kv"><span>Reach space safely</span><span>${pct(1 - a.pFail)}</span>${a.pLand ? `<span>Booster landing</span><span>${pct(a.pLand)}</span>` : ''}</div>
    ${a.errors.map((e) => `<div class="msg e">✖ ${esc(e)}</div>`).join('')}${a.warns.map((e) => `<div class="msg w">⚠ ${esc(e)}</div>`).join('')}`);
    // Δv bar
    const bar = $('#dvBar'); const max = Math.max(a.dv, 16200) * 1.03;
    let x = 0, h = '';
    const cols = ['#5dd0ff', '#a594ff', '#ffd24a'];
    a.stages.forEach((s, i) => { h += `<div class="seg" style="left:${x / max * 100}%;width:${s.dv / max * 100}%;background:${cols[i]}">S${i + 1} ${(s.dv / 1000).toFixed(2)} km/s</div>`; x += s.dv; });
    for (const m of DV_MARKS) h += `<div class="mk ${m.at === a.need ? 'need' : ''}" style="left:${m.at / max * 100}%">${m.label}</div>`;
    put(bar, h);
    const lb = $('#launchBtn'), cl = canLaunch(a);
    lb.disabled = !cl.ok; lb.textContent = cl.ok ? 'LAUNCH · ' + money(a.cost.total) : cl.why.toUpperCase();
  }

  /* ---------------- Launch Control ---------------- */
  function renderLaunch() {
    view.innerHTML = `
      <div id="bigTime"></div><div id="bigStatus"></div>
      <canvas id="traj" hidden></canvas>
      <div class="panel" id="pTele"><h2>Telemetry</h2><div class="kv" id="tele"></div><h3>Flight events</h3><div class="events" id="evts"></div></div>
      <div class="panel" id="pCam">
        <span class="hint">Camera</span>${['auto', 'pad', 'track', 'chase', 'booster', 'lz', 's2'].map((c) => `<button class="btn small" data-cam="${c}">${{ auto: 'Auto', pad: 'Pad', track: 'Tracking', chase: 'Chase', booster: 'Booster', lz: 'Landing zone', s2: 'Upper stage' }[c]}</button>`).join('')}
        <span class="hint" style="margin-left:12px">Speed</span>${[1, 2, 5, 10].map((w) => `<button class="btn small" data-warp="${w}">${w}×</button>`).join('')}
      </div>
      <div class="panel" id="result" hidden></div>`;
    view.querySelectorAll('[data-cam]').forEach((b) => b.onclick = () => { click(); const f = ctx.site.flight; if (f) f.view = b.dataset.cam; });
    view.querySelectorAll('[data-warp]').forEach((b) => b.onclick = () => { click(); const f = ctx.site.flight; if (f) f.setWarp(+b.dataset.warp); });
  }
  function refreshLaunch() {
    const f = ctx.site.flight;
    const tele = $('#tele'); if (!tele) return;
    if (!f) {
      $('#bigTime').textContent = ''; $('#bigStatus').textContent = 'No vehicle on the pad';
      tele.innerHTML = '<span>Status</span><span>Standing by</span>';
      put($('#evts'), '<div class="hint">Design a rocket in the Rocket Builder and press LAUNCH. The flight plays out here and on the big screen in the control room.</div>');
      $('#traj').hidden = true; $('#result').hidden = true; return;
    }
    $('#bigTime').textContent = fmtT(f.t);
    $('#bigStatus').textContent = f.status;
    tele.innerHTML = `<span>Vehicle</span><span>${esc(DEST[f.d.dest].short)} mission</span>
      <span>${f.phase === 'descent' ? 'Height above the Moon' : f.phase === 'transfer' ? 'Distance from Earth' : 'Altitude'}</span><span>${f.phase === 'descent' ? f.alt.toFixed(0) + ' m' : (f.alt / 1000).toFixed(f.alt > 1e6 ? 0 : 1) + ' km'}</span>
      <span>Speed</span><span>${(f.vel * 3.6).toFixed(0)} km/h</span>
      <span>Speed</span><span>${(f.vel / 1000).toFixed(2)} km/s</span>
      ${f.booster && f.booster.land ? `<span>Booster</span><span>${esc(f.status2 || '')}</span>` : ''}
      <span>Time warp</span><span>${f.warp}×</span>`;
    put($('#evts'), f.events.map((e) => `<div><b>${fmtT(e.t)}</b>${esc(e.text)}</div>`).join(''));
    view.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('on', f.view === b.dataset.cam));
    view.querySelectorAll('[data-warp]').forEach((b) => b.classList.toggle('on', f.warp === +b.dataset.warp));
    const tr = $('#traj'); tr.hidden = !(f.phase === 'coast' || f.phase === 'transfer');
    if (!tr.hidden) drawTraj(tr, f);
    const res = $('#result');
    if ((f.phase === 'done' || f.phase === 'failed') && res.hidden) {
      res.hidden = false;
      res.innerHTML = `<h1 class="${f.ok ? 'good' : 'bad'}">${f.ok ? 'MISSION SUCCESS' : 'MISSION FAILED'}</h1><p>${esc(f.result)}</p>${f.summary ? `<p class="hint">${esc(f.summary)}</p>` : ''}<button class="btn go" id="resOk">Continue</button>`;
      $('#resOk').onclick = () => { click(); ctx.onFlightClosed(); key = ''; render(); };
    }
  }
  function drawTraj(c, f) {
    if (c.width !== c.clientWidth || c.height !== c.clientHeight) { c.width = c.clientWidth; c.height = c.clientHeight; }
    const g = c.getContext('2d'), W = c.width, H = c.height;
    g.fillStyle = '#01060d'; g.fillRect(0, 0, W, H);
    const ex = Math.min(170, W * 0.18), ey = H / 2 + 20, mx = W - Math.min(150, W * 0.16), my = H / 2 - 40;
    g.strokeStyle = 'rgba(93,208,255,.15)'; g.setLineDash([4, 6]); g.beginPath(); g.arc(ex, ey, mx - ex + 10, -0.5, 0.5); g.stroke(); g.setLineDash([]);
    // Earth and Moon
    const eg = g.createRadialGradient(ex - 15, ey - 15, 5, ex, ey, 60); eg.addColorStop(0, '#6fb3ff'); eg.addColorStop(1, '#123f78'); g.fillStyle = eg; g.beginPath(); g.arc(ex, ey, 56, 0, 7); g.fill();
    const mg = g.createRadialGradient(mx - 5, my - 5, 2, mx, my, 18); mg.addColorStop(0, '#f2f2ee'); mg.addColorStop(1, '#8d8d88'); g.fillStyle = mg; g.beginPath(); g.arc(mx, my, 18, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.arc(ex, ey, 70, 0, 7); g.stroke();
    // transfer path: from parking orbit to a loop around the Moon
    const P = (p) => { if (p < 0.85) { const q = p / 0.85; const x = ex + 70 + (mx - ex - 110) * q; const y = ey + Math.sin(q * Math.PI) * -150 + (my - ey) * q; return [x, y]; } const q = (p - 0.85) / 0.15; const a = Math.PI + q * Math.PI * 1.6; return [mx + Math.cos(a) * 40, my + Math.sin(a) * 40]; };
    g.strokeStyle = '#ffd24a'; g.lineWidth = 2; g.setLineDash([8, 6]); g.beginPath();
    for (let i = 0; i <= 100; i++) { const [x, y] = P(i / 100); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); g.setLineDash([]); g.lineWidth = 1;
    const p = f.phase === 'coast' ? 0 : f.transferP;
    if (f.phase === 'coast') { const a = performance.now() / 600; g.fillStyle = '#fff'; g.beginPath(); g.arc(ex + Math.cos(a) * 70, ey + Math.sin(a) * 70, 6, 0, 7); g.fill(); }
    else { const [x, y] = P(p); g.fillStyle = '#fff'; g.shadowColor = '#ffd24a'; g.shadowBlur = 14; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.shadowBlur = 0; }
    g.fillStyle = '#dbe9f7'; g.font = '20px Share Tech Mono, monospace';
    g.fillText('EARTH', ex - 32, ey + 90); g.fillText('MOON', mx - 26, my + 46);
    g.fillStyle = '#ffd24a'; g.font = 'bold 22px Barlow Condensed, sans-serif';
    g.fillText(f.phase === 'coast' ? 'PARKING ORBIT · 200 km · preparing trans-lunar injection' : 'TRANS-LUNAR COAST', 30, 40);
    g.fillStyle = '#8aa3bd'; g.font = '18px Share Tech Mono, monospace';
    if (f.phase === 'transfer') { g.fillText('Distance from Earth  ' + Math.round(6578 + 377822 * Math.min(1, p / 0.85)).toLocaleString() + ' km', 30, H - 60); g.fillText('Mission elapsed     day ' + (p * DEST[f.d.dest].days).toFixed(1), 30, H - 32); }
  }

  /* ---------------- Moon Ops ---------------- */
  function moonKey() { return !S.orbit.mapper ? 'none' : !S.site ? 'sites' : 'base'; }
  let selSite = 'ridge';
  function renderMoon() {
    const k = moonKey();
    if (k === 'none') {
      view.innerHTML = `<div class="panel" id="moonMsg"><h2>No lunar imagery yet</h2><p>This is the best our ground telescopes can do. To plan a base we need a <b>Lunar Mapper satellite</b> in lunar orbit: its laser altimeter maps the terrain, its cameras track the sunlight, and its neutron spectrometer finds the hidden water ice.</p><p class="hint">Rocket Builder → add a Lunar Mapper → destination Lunar orbit → LAUNCH.</p></div>`;
      return;
    }
    if (k === 'sites') {
      view.innerHTML = `<div class="panel" id="pSites"><h2>Choose the base site</h2><p class="hint">The Lunar Mapper has surveyed three candidate sites. Drag to turn the Moon; click a green marker or a card. The choice is permanent.</p>
        ${Object.entries(SITES).map(([key, s]) => `<div class="site ${key === selSite ? 'sel' : ''}" data-site="${key}"><h4>${s.name} <span class="hint">${s.lat}</span></h4>
          <div class="kv"><span>Sunlight</span><span>${Math.round(s.sun * 100)}%${s.night ? ' (14-day nights)' : ''}</span><span>Water ice</span><span class="${s.ice ? 'good' : 'bad'}">${s.ice ? 'Yes, in a shadowed crater' : 'None'}</span><span>Earth in view</span><span>${s.relay ? 'Often hidden: needs the relay' : 'Always'}</span><span>Terrain</span><span>${s.rough > 1 ? 'Rugged' : s.rough > 0.5 ? 'Hilly' : 'Flat'}</span></div>
          <p class="hint">${esc(s.desc)}</p>${key === selSite ? `<button class="btn go" data-choose="${key}">Build the base here</button>` : ''}</div>`).join('')}</div>`;
      view.querySelectorAll('[data-site]').forEach((el) => el.onclick = (e) => {
        if (e.target.dataset.choose) { click(); S.site = e.target.dataset.choose; news('Base site chosen: ' + SITES[S.site].name + '. The mapper is retasked to watch it.', 'good'); save(); changed(); key = ''; render(); return; }
        selSite = el.dataset.site; key = ''; render();
      });
      return;
    }
    view.innerHTML = `
      <div id="moonBar"><button class="btn small" id="iceBtn">❄ Ice map</button><button class="btn small" id="homeBtn">⌂ Landing zone</button><span class="hint">Drag: pan · Right-drag: rotate · Wheel: zoom · R: turn the building · Right-click: cancel</span></div>
      <div class="panel" id="pCargo"><h2>${esc(SITES[S.site].name)}</h2><div id="link"></div><h3>Cargo on the surface</h3><div id="inv"></div><h3>Under construction</h3><div id="jobs"></div></div>
      <div class="panel" id="pBase"><h2>Base status</h2><div id="power"></div><h3>Resources</h3><div class="kv" id="res"></div><h3>Crew-ready checklist</h3><div id="chk"></div></div>`;
    $('#iceBtn').onclick = () => { click(); ctx.moon.showIce(!ctx.moon.iceShown); $('#iceBtn').classList.toggle('on', ctx.moon.iceShown); };
    $('#homeBtn').onclick = () => { click(); ctx.moon.focusOn(0, 20); };
    $('#iceBtn').classList.toggle('on', ctx.moon.iceShown);
  }
  function refreshMoon() {
    const k = moonKey();
    if (k !== key.split(':')[1]) { key = 'moon:' + k; renderMoon(); }
    if (k !== 'base') { const sel = ctx.moon.selected; if (sel && sel !== selSite) { selSite = sel; ctx.moon.selected = null; renderMoon(); } return; }
    const m = ctx.moon, st = m.stats, site = SITES[S.site];
    put($('#link'), `<div class="kv"><span>Builder robots</span><span>${S.moon.rovers || 0}</span><span>Command link</span><span class="${st.commLink ? 'good' : 'bad'}">${st.commLink ? (site.relay ? 'Via relay satellite' : 'Direct to Earth') : 'NO LINK: launch a relay'}</span></div>`);
    const inv = CARGO_ORDER.filter((c) => CARGO[c].dest === 'surf' && c !== 'rover' && (S.moon.cargo[c] || 0) > 0);
    const invChanged = put($('#inv'), inv.length ? inv.map((c) => `<div class="inv"><span>${CARGO[c].icon}</span><span>${CARGO[c].name}</span><span class="hint">×${S.moon.cargo[c]}</span><button class="btn small" data-place="${c}" ${!S.moon.rovers ? 'disabled title="Needs a builder robot"' : ''}>Place</button></div>`).join('') : '<div class="hint">Nothing waiting. Land cargo with a rocket to the Lunar surface.</div>');
    if (invChanged) $('#inv').querySelectorAll('[data-place]').forEach((b) => b.onclick = () => { click(); m.startPlacing(b.dataset.place); toast('Click the ground to place the ' + CARGO[b.dataset.place].name.toLowerCase() + '. R turns it, right-click cancels.'); });
    const jobs = S.moon.built.filter((b) => !b.done);
    put($('#jobs'), jobs.length ? jobs.map((j) => `<div style="font-size:13px">${CARGO[j.kind].icon} ${CARGO[j.kind].name} ${Math.floor(j.progress * 100)}%<div class="pbar"><i style="width:${j.progress * 100}%"></i></div></div>`).join('') : '<div class="hint">No jobs. Place cargo for the robots to build.</div>');
    const bp = st.cap ? (st.kwh / st.cap * 100) : 0;
    put($('#power'), `<div class="kv"><span>Sun</span><span class="${st.lit ? 'good' : 'warnc'}">${st.lit ? 'Shining' : site.night ? 'Lunar night' : 'Behind the hills'}</span>
      <span>Solar output</span><span>${st.prod.toFixed(0)} / ${(st.capKw || 0).toFixed(0)} kW</span><span>Demand</span><span>${st.cons.toFixed(0)} kW</span>
      <span>Battery</span><span>${st.kwh.toFixed(0)} / ${st.cap} kWh</span></div><div class="pbar"><i style="width:${bp}%;background:${bp < 20 ? 'var(--red)' : 'var(--green)'}"></i></div>${st.offline ? '<div class="msg e">Brownout: not enough power. Equipment is offline.</div>' : ''}`);
    put($('#res'), `<span>Water</span><span>${(S.moon.water || 0).toFixed(0)} kg ${st.waterRate ? '(+' + st.waterRate + '/h)' : ''}</span><span>Oxygen</span><span>${(S.moon.o2 || 0).toFixed(0)} kg</span><span>Hydrogen</span><span>${(S.moon.h2 || 0).toFixed(0)} kg</span>`);
    put($('#chk'), m.checklist().map((c) => `<div class="chk ${c.ok ? 'good' : ''}">${c.ok ? '✔' : '○'} ${c.label}${c.info ? ` <span class="hint">(${c.info})</span>` : ''}</div>`).join('') + (S.milestones.crew ? '<div class="msg w" style="margin-top:8px">Base ready for crew. The next chapter, flying there yourself, comes in the next update.</div>' : ''));
  }

  /* ---------------- refresh loop ---------------- */
  function refresh(force) {
    const now = performance.now();
    if (!force && now - lastRefresh < 200) return;
    lastRefresh = now;
    $('#bDate').textContent = dateStr(S.hours);
    $('#bMoney').textContent = money(S.money);
    $('#bMonthly').textContent = money(S.monthly);
    $('#bRep').textContent = S.rep.toFixed(0);
    $('#bMoney').style.color = S.money < 0 ? 'var(--red)' : '';
    for (const b of document.querySelectorAll('#nav button')) if (b.dataset.tab === 'moon') b.classList.toggle('locked', !S.orbit.mapper);
    if (tab === 'program') {
      if (!$('#pObj')) return;
      $('#pObj').textContent = objective(ctx.moon);
      put($('#pMs'), Object.entries(MILESTONES).map(([k, m]) => `<div class="ms"><span class="ic ${S.milestones[k] ? 'good' : ''}">${S.milestones[k] ? '✔' : '○'}</span><span style="flex:1">${m.name}<br><span class="hint">${m.sponsor}: ${money(m.bonus)} + ${money(m.monthly)}/month</span></span></div>`).join(''));
      put($('#pFin'), `<span>Budget</span><span>${money(S.money)}</span><span>Monthly funding</span><span>${money(S.monthly * (0.8 + S.rep / 250))}</span><span>Reputation</span><span>${S.rep.toFixed(0)} / 100</span><span>Sponsors</span><span>${S.sponsors.length}</span><span>Launches</span><span>${S.launches} (${S.fails} failed)</span><span>Boosters landed</span><span>${S.boosterLandings}</span><span>Satellites at the Moon</span><span>${S.orbit.mapper + S.orbit.relay}</span>`);
      put($('#pNews'), S.news.length ? S.news.map((n) => `<div><span>${dateStr(n.t)}</span>${esc(n.text)}</div>`).join('') : '<div class="hint">Nothing yet.</div>');
    } else if (tab === 'build') refreshBuild();
    else if (tab === 'launch') refreshLaunch();
    else if (tab === 'moon') refreshMoon();
  }

  return {
    get tab() { return tab; }, setTab, refresh, render,
    open() { ctx.site.setDesign(D()); setTab(tab); },
  };
}
