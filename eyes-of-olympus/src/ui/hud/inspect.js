// INSPECT PANEL — whatever the god has singled out (controller.selection): a mortal, a building, a creature,
// an animal or a rival town. Built once per selection, then updated in place a few times a second. Owner: hud.
//
// Nothing a player clicks may move under the cursor: in every view the rows that come and go with the moment (status
// chips, "Hunting", "Posted at", the works still needed, a task line) sit BELOW the buttons and links, and every row
// above them is shown for the whole life of the selection (the person's task line keeps its height when it is empty).
// Within a button row the button that comes and goes most is last. (Fix 7 U1: the stance row jumped ~21 px as "Posted
// at" came and went, and a click meant for Roam landed on Follow.)
import { AGES, TIME } from '../../sim/data/ages.js';
import { BUILDING_BY_ID } from '../../sim/data/buildings.js';
import { CREATURE_BY_ID, FAUNA_BY_ID } from '../../sim/data/creatures.js';
import { POWER_BY_ID } from '../../sim/data/powers.js';
import { icon, hasIcon } from '../icons.js';
import { el, ico, esc, fmt, num, clamp, setText, setHTML, setClass, setAttr, setFill, setStyle, show, tipHtml, flyTo, findEntity, surfaceY, toast, titleCase } from './util.js';
import { PEOPLE_GONE } from '../../game/planRules.js';
import { ROLE_NAME, CAT_NAME, STATUS_NAME, RELATION_NAME, OWNER_NAME, FX_NAME, STANCES, FOLLOW_STANCE, STANCE_NAME, deathCause } from './text.js';

const STANCE_WORD = { guard: 'stand guard', roam: 'roam free', ravage: 'ravage', follow: 'follow you' };

function statBar(label, iconName, cls) {
  const fill = el('span.eoh-bar-fill');
  const val = el('span.eoh-stat-val');
  const row = el('div.eoh-statbar' + (cls ? '.' + cls : ''), ico(iconName, 15), el('span.eoh-stat-name', label), el('span.eoh-bar', fill), val);
  return { row, set(frac, text) { setFill(fill, frac); setText(val, text); setAttr(row, 'aria-label', `${label}: ${text}`); }, cls(name, on) { setClass(row, name, on); } };
}
function kv(label) {
  const v = el('span.eoh-kv-v');
  const row = el('div.eoh-kv', el('span.eoh-kv-k', label), v);
  return { row, v, set(text) { setText(v, text); }, html(h) { setHTML(v, h); }, show(on) { show(row, on); } };
}
function chips() {
  const node = el('div.eoh-flags');
  return { node, set(list) { setHTML(node, list.map((c) => `<span class="eoh-flag ${c.cls || ''}">${c.icon ? icon(c.icon, 13) : ''}${esc(c.text)}</span>`).join('')); show(node, list.length > 0); } };
}

export function createInspect(ctx) {
  const { game } = ctx;
  const S = () => game.state;
  const C = () => game.controller || null;
  let localSel = null, cur = null; // cur: {kind, id, view, entity}
  let following = false;

  const titleIco = el('span.eoh-insp-ico', { 'aria-hidden': 'true' });
  const title = el('span.eoh-insp-title');
  const sub = el('span.eoh-insp-sub');
  const followBtn = el('button.eoh-btn.eoh-insp-btn', { type: 'button', 'aria-pressed': 'false', 'aria-label': 'Follow with the camera', onclick: () => setFollow(!following) }, ico('ui:follow', 15));
  const gotoBtn = el('button.eoh-btn.eoh-insp-btn', { type: 'button', 'aria-label': 'Look there', onclick: () => { const e = cur && cur.entity; if (e) flyTo(game, e.x, e.z); } }, ico('ui:eye', 15));
  const closeBtn = el('button.eoh-btn.eoh-insp-btn', { type: 'button', 'aria-label': 'Close', onclick: () => select(null) }, ico('ui:close', 13));
  const body = el('div.eoh-insp-body');
  const node = el('section.eoh-inspect', { hidden: true, 'aria-label': 'Selection' },
    el('header.eoh-insp-head', titleIco, el('div.eoh-insp-heading', title, sub), followBtn, gotoBtn, closeBtn), body);
  ctx.tip(followBtn, () => tipHtml(following ? 'Stop following' : 'Follow', '', 'Keep the camera on this one as it moves.'));
  ctx.tip(gotoBtn, () => tipHtml('Look there', '', 'Bring the camera to this place.'));

  function selection() { const c = C(); return c && c.selection !== undefined ? c.selection : localSel; }
  function select(sel) {
    const c = C();
    if (c && typeof c.select === 'function') { try { c.select(sel); } catch (e) { console.error('[hud] select threw', e); } }
    else { if (c) c.selection = sel; localSel = sel; game.events.emit('ui:selection', sel); }
    tick();
  }
  ctx.select = select;

  function setFollow(on) {
    following = !!on && !!cur;
    const rig = game.engine && game.engine.cameraRig;
    try {
      if (rig && typeof rig.follow === 'function') {
        if (following) { const sel = cur; rig.follow(() => { const e = sel.entity; return e ? { x: num(e.x), y: Number.isFinite(e.y) ? e.y : surfaceY(S(), e.x, e.z), z: num(e.z) } : null; }, {}); }
        else rig.follow(null);
      }
    } catch (e) { console.warn('[hud] camera follow failed', e); }
    setClass(followBtn, 'on', following);
    setAttr(followBtn, 'aria-pressed', following ? 'true' : 'false');
  }

  const buildingName = (id) => { const b = id !== null && id !== undefined ? findEntity(game, 'building', id) : null; const d = b && BUILDING_BY_ID[b.type]; return d ? d.name : null; };
  const linkBuilding = (id, name) => (name ? `<button type="button" class="eoh-link" data-select="building:${id}">${esc(name)}</button>` : '<span class="eoh-dim">none</span>');

  // ── views ─────────────────────────────────────────────────────────────────────────────────────
  function personView() {
    const task = el('div.eoh-insp-task');
    const health = statBar('Health', 'meter:health', 'good'), hunger = statBar('Hunger', 'ui:hunger', 'warn'), faith = statBar('Devotion', 'meter:faith', 'faith'), fear = statBar('Dread', 'meter:fear', 'fear');
    const home = kv('Home'), work = kv('Work'), flags = chips();
    // the status chips (carrying, sick, moved to…) come and go: below the Home / Work links
    body.append(task, health.row, hunger.row, faith.row, fear.row, home.row, work.row, flags.node);
    return {
      icon: 'ui:person',
      update(p, st) {
        const child = num(p.age) < 14;
        setText(title, p.name || 'A mortal');
        setText(sub, `${child ? (p.sex === 'f' ? 'Girl' : 'Boy') : p.sex === 'f' ? 'Woman' : 'Man'}, ${Math.floor(num(p.age))} · ${ROLE_NAME[p.role] || titleCase(p.role)}`);
        // the task line keeps its place (and height) when there is no task, so the links below it never move
        setText(task, p.alive === false ? deathCause(p.cause) : p.task ? titleCase(p.task) : '\u00a0');
        health.set(num(p.health) / 100, Math.round(num(p.health)));
        hunger.set(num(p.hunger) / 100, num(p.hunger) >= 85 ? 'starving' : num(p.hunger) >= 55 ? 'hungry' : 'fed');
        hunger.cls('bad', num(p.hunger) >= 85);
        faith.set(num(p.faith) / 100, Math.round(num(p.faith)));
        fear.set(num(p.fear) / 100, Math.round(num(p.fear)));
        home.html(linkBuilding(p.homeId, buildingName(p.homeId)));
        work.html(linkBuilding(p.workId, buildingName(p.workId)));
        const f = [];
        if (p.alive === false) f.push({ text: 'Dead', icon: 'ui:skull', cls: 'bad' });
        if (p.hero) f.push({ text: 'Hero', icon: 'ui:star', cls: 'divine' });
        if (num(p.sick) > 0) f.push({ text: 'Sick', icon: 'power:plague', cls: 'bad' });
        if (num(p.burning) > 0) f.push({ text: 'Burning', icon: 'domain:fire', cls: 'bad' });
        if (p.shape) f.push({ text: 'Turned to ' + p.shape, icon: 'shape:' + p.shape, cls: 'wonder' });
        if (p.carry && p.carry.kind) f.push({ text: `Carrying ${p.carry.kind}`, icon: hasIcon('res:' + p.carry.kind) ? 'res:' + p.carry.kind : null });
        if (p.urge && p.urge.kind && num(p.urge.until) > num(st.time.t)) f.push({ text: 'Moved to ' + p.urge.kind, cls: 'info' });
        if (p.civId !== 0) { const r = findEntity(game, 'rival', p.civId); f.push({ text: r ? `Of ${r.name}` : 'Stranger', icon: 'ui:civ', cls: p.role === 'raider' ? 'bad' : 'info' }); }
        flags.set(f);
      },
    };
  }

  function buildingView() {
    const desc = el('p.eoh-insp-desc');
    const flags = chips();
    const hp = statBar('Condition', 'meter:defense', 'good'), build = statBar('Built', 'ui:work', 'gold'), raze = statBar('Razing', 'ui:warning', 'warn');
    const workers = kv('Workers'), residents = kv('Residents'), makes = kv('Produces'), effects = kv('Effects'), needs = kv('Still needs');
    // the god's hand on this building: free, at any time, as often as the god likes
    const api = () => (game.sim && game.sim.api) || {};
    const verb = (name, fallback) => () => {
      const c = C();
      if (c && typeof c[name] === 'function') { try { c[name](); } catch (e) { console.error('[hud] ' + name + ' threw', e); } }
      else if (fallback) fallback();
      tick();
    };
    // is the people gone? The council's own word (councilView().alive), asked at most once a second (it weighs its wants)
    const goneMemo = { t: -1e9, v: false, civ: null, alive: null };
    const peopleGone = (fresh) => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now(), st = S(), civ = st && st.civ;
      if (fresh || now - goneMemo.t > 1000 || civ !== goneMemo.civ || !!(civ && civ.alive) !== goneMemo.alive) {
        goneMemo.t = now; goneMemo.civ = civ; goneMemo.alive = !!(civ && civ.alive);
        const A = api();
        let v = null;
        try { v = A.councilView ? A.councilView() : null; } catch (e) { v = null; }
        goneMemo.v = v ? v.alive === false : !!(st && st.civ && st.civ.alive === false);
      }
      return goneMemo.v;
    };
    const direct = (fn) => () => { const b = cur && cur.entity, A = api(); if (!b || !A[fn]) return; if (peopleGone(true) && PEOPLE_GONE[fn]) { toast(game, PEOPLE_GONE[fn], 'warn'); return; } const r = A[fn](b); if (!r || !r.ok) toast(game, (r && r.reason) || 'Nothing happened.', 'warn'); };
    const demolishBtn = el('button.eoh-btn.eoh-action.danger', { type: 'button', onclick: verb('demolishSelected', direct('demolish')) }, ico('ui:minus', 15), el('span', 'Demolish'));
    const spareBtn = el('button.eoh-btn.eoh-action', { type: 'button', onclick: verb('spareSelected', direct('cancelDemolish')) }, ico('ui:heart', 15), el('span', 'Spare it'));
    const upgradeBtn = el('button.eoh-btn.eoh-action.divine', { type: 'button', onclick: verb('upgradeSelected', direct('upgradeNow')) }, ico('ui:arrow-up', 15), el('span', 'Upgrade now'));
    const repairBtn = el('button.eoh-btn.eoh-action', { type: 'button', onclick: verb('repairSelected', direct('prioritiseRepair')) }, ico('ui:work', 15), el('span', 'Prioritise repair'));
    const blessBtn = el('button.eoh-btn.eoh-action.divine', { type: 'button', onclick: verb('blessSelected') }, ico('track:grace', 15), el('span', 'Bless'));
    const blessPower = () => { const c = C(), b = cur && cur.entity; return c && c.blessChoice && b ? c.blessChoice(b) : null; };
    ctx.tip(demolishBtn, () => tipHtml('Demolish', 'The citizens tear it down', 'Builders take it apart over a while; four tenths of what it cost goes back to the stores. An unfinished site is abandoned and what was brought to it returned. You can spare it until the last stone is gone.'));
    ctx.tip(spareBtn, () => tipHtml('Spare it', '', 'Tell the citizens to stop tearing it down.'));
    ctx.tip(upgradeBtn, () => { const b = cur && cur.entity, r = b && api().upgradeInfo ? api().upgradeInfo(b) : null; return tipHtml('Upgrade now, by divine will', r && r.def ? `Becomes the ${esc(r.def.name)}` : '', r && !r.ok ? esc(r.reason || '') : 'It becomes its next form at once, at no cost to the city. A Wonder deed: it earns experience.'); });
    ctx.tip(repairBtn, () => tipHtml('Prioritise repair', '', 'Builders mend it before anything else, faster than usual. A ruin is rebuilt as a sacred plan; an unfinished site is hurried.'));
    ctx.tip(blessBtn, () => { const id = blessPower(); return tipHtml('Bless it', id ? `With ${esc((POWER_BY_ID[id] || {}).name || id)}` : 'You know no blessing yet', 'Pours one of your blessings on this building and those around it: homes are blessed with children, fields with harvest, workshops with tireless craft, temples with a rainbow, the rest with Healing Light.'); });
    // a fallen people: no one is left to tear down, spare or mend (the god's own hand, upgrade and bless, still works)
    const goneNote = el('p.eoh-insp-hint.eoh-insp-gone', { hidden: true }, 'No one is left to tear it down or mend it.');
    // Demolish and Spare take turns in the first place; Repair (shown while it is hurt) comes and goes most: last
    const godRow = el('div.eoh-insp-actions.eoh-insp-will', demolishBtn, spareBtn, blessBtn, upgradeBtn, repairBtn, goneNote);
    // rows shown for the whole selection (they depend on the kind of building only) above the god's buttons; what comes
    // and goes (status chips, the works, the razing, what a site still needs) below them
    body.append(desc, hp.row, workers.row, residents.row, makes.row, effects.row, godRow, flags.node, build.row, needs.row, raze.row);
    return {
      icon: 'ui:home',
      update(b, st) {
        const def = BUILDING_BY_ID[b.type] || { name: titleCase(b.type), cat: 'civic', desc: '', jobs: 0, housing: 0, fx: {}, age: 0 };
        setText(title, def.name);
        setText(sub, `${CAT_NAME[def.cat] || titleCase(def.cat)} · ${AGES[clamp(def.age | 0, 0, AGES.length - 1)].name}`);
        if (titleIco.__k !== def.cat) { titleIco.__k = def.cat; titleIco.innerHTML = icon('cat:' + def.cat, 26); }
        setText(desc, def.desc || '');
        const maxHp = Math.max(1, num(b.maxHp, num(def.hp, 1)));
        hp.set(num(b.hp) / maxHp, `${fmt(Math.max(0, num(b.hp)))} / ${fmt(maxHp)}`);
        hp.cls('bad', num(b.hp) / maxHp < 0.35);
        const site = b.status === 'site';
        show(build.row, site);
        if (site) build.set(num(b.progress), Math.round(num(b.progress) * 100) + '%');
        // what an unfinished site still waits for
        const need = site && b.data && b.data.need ? Object.keys(b.data.need).filter((k) => num(b.data.need[k]) >= 1) : [];
        needs.show(need.length > 0);
        if (need.length) needs.html(need.map((k) => `<span class="eoh-need${num(st.civ.res[k]) < 1 ? ' short' : ''}">${icon('res:' + k, 13)}${fmt(Math.ceil(b.data.need[k]))}</span>`).join(' ') + (need.some((k) => num(st.civ.res[k]) < 1) ? ' <span class="eoh-dim">waiting for the stores</span>' : ''));
        const razing = !!(b.data && b.data.raze !== undefined);
        show(raze.row, razing);
        if (razing) raze.set(num(b.data.raze), Math.round(num(b.data.raze) * 100) + '%');
        const mine = b.civId === 0 && !(b.data && b.data.out);
        show(godRow, mine);
        if (mine) {
          const hearth = b.type === 'campfire' && b.status !== 'ruin';
          const gone = peopleGone();
          demolishBtn.disabled = gone; spareBtn.disabled = gone; repairBtn.disabled = gone;
          show(goneNote, gone && !hearth);
          show(demolishBtn, !razing && !hearth);
          setText(demolishBtn.lastChild, b.status === 'ruin' ? 'Clear the ruins' : site && !(b.data && b.data.up) ? 'Abandon the works' : 'Demolish');
          show(spareBtn, razing);
          const up = api().upgradeInfo ? api().upgradeInfo(b) : { ok: false };
          show(upgradeBtn, !!(up.ok || up.def));
          upgradeBtn.disabled = !up.ok;
          setText(upgradeBtn.lastChild, up.def ? `Upgrade to ${up.def.name}` : 'Upgrade now');
          const hurt = b.status === 'ruin' || site || num(b.hp) < num(b.maxHp, 1) || b.status === 'burning';
          show(repairBtn, hurt && !razing && !(b.data && b.data.repairFirst) && !(site && b.data && b.data.ordained));
          setText(repairBtn.lastChild, b.status === 'ruin' ? 'Rebuild it first' : site ? 'Build it first' : 'Prioritise repair');
          show(blessBtn, b.status !== 'ruin');
          const bp = blessPower();
          blessBtn.disabled = !bp;
          setText(blessBtn.lastChild, bp ? `Bless (${(POWER_BY_ID[bp] || {}).name || bp})` : 'Bless');
        }
        const f = [{ text: STATUS_NAME[b.status] || titleCase(b.status), cls: b.status === 'burning' || b.status === 'ruin' ? 'bad' : b.status === 'site' ? 'info' : 'good', icon: b.status === 'burning' ? 'domain:fire' : b.status === 'ruin' ? 'ui:warning' : b.status === 'site' ? 'ui:work' : 'ui:check' }];
        if (num(b.blessedUntil) > num(st.time.t)) f.push({ text: `Blessed (${((b.blessedUntil - st.time.t) / TIME.DAY_SECONDS).toFixed(1)} days)`, icon: 'track:grace', cls: 'divine' });
        if (b.floating) f.push({ text: 'Floating', icon: 'res:aether', cls: 'wonder' });
        if (b.data && b.data.ordained && b.progress < 1) f.push({ text: 'Ordained by you', icon: 'ui:star', cls: 'divine' });
        if (b.data && b.data.raised) f.push({ text: 'Raised by your will', icon: 'ui:star', cls: 'divine' });
        if (b.data && b.data.raze !== undefined) f.push({ text: 'Being torn down', icon: 'ui:warning', cls: 'bad' });
        if (b.data && b.data.repairFirst) f.push({ text: 'Mended first', icon: 'ui:work', cls: 'info' });
        if (b.civId !== 0) { const r = findEntity(game, 'rival', b.civId); f.push({ text: r ? `Of ${r.name}` : 'Foreign', icon: 'ui:civ', cls: 'info' }); }
        flags.set(f);
        // who lives and works here (a scan of the people list, a few times a second, only while a building is selected)
        let nWork = 0, nHome = 0;
        const people = st.people || [];
        for (let i = 0; i < people.length; i++) { const p = people[i]; if (!p.alive) continue; if (p.workId === b.id) nWork++; if (p.homeId === b.id) nHome++; }
        workers.show(num(def.jobs) > 0);
        if (def.jobs) workers.set(`${nWork} / ${def.jobs} ${(ROLE_NAME[def.role] || def.role || 'worker').toLowerCase()}${def.jobs === 1 ? '' : 's'}`);
        residents.show(num(def.housing) > 0);
        if (def.housing) residents.set(`${nHome} / ${def.housing}`);
        const out = def.out ? Object.keys(def.out).map((k) => `${def.out[k]} ${k}`).join(', ') : '';
        makes.show(!!out);
        if (out) makes.set(`${out} per worker each day`);
        const fx = Object.keys(def.fx || {}).map((k) => `${FX_NAME[k] || titleCase(k)} +${def.fx[k]}`).join(' · ');
        effects.show(!!fx);
        if (fx) effects.set(fx);
      },
    };
  }

  function creatureView() {
    const desc = el('p.eoh-insp-desc');
    const flags = chips();
    const hp = statBar('Vigour', 'meter:health', 'good');
    const target = kv('Hunting'), post = kv('Posted at');
    let wholePack = false;
    /** The god's living creatures of the same kind as the selected one (itself included). */
    const kin = (c) => (S().creatures || []).filter((o) => o.alive !== false && o.owner === 'god' && o.type === c.type);
    const refused = (r, fallback) => { if (r && r.ok === false) { toast(game, r.reason && r.reason !== 'unavailable' ? r.reason : fallback, 'warn'); return true; } return false; };
    function order(stanceId) {
      const c = cur && cur.entity;
      if (!c) return;
      const list = wholePack ? kin(c) : [c];
      let done = 0, why = null;
      for (const o of list) {
        let r = null;
        try { r = game.sim.commandCreature(o.id, { stance: stanceId }); } catch (e) { console.error('[hud] commandCreature threw', e); r = { ok: false, reason: 'The order went astray.' }; }
        if (r && r.ok === false) why = why || r; else done++;
      }
      if (!done) refused(why || { ok: false }, 'It will not take that order.');
      else if (list.length > 1) toast(game, `${done} of them now ${STANCE_WORD[stanceId] || stanceId}.`, 'info');
      tick();
    }
    const stanceRow = el('div.eoh-insp-stances', { role: 'radiogroup', 'aria-label': 'Stance' });
    const stanceBtns = STANCES.concat([FOLLOW_STANCE]).map((s) => {
      const b = el('button.eoh-btn.eoh-choice-btn', { type: 'button', role: 'radio', 'aria-checked': 'false', onclick: () => order(s.id) }, ico('stance:' + s.id, 15), el('span', s.name));
      ctx.tip(b, () => tipHtml(esc(s.name), '', esc(s.tip)));
      stanceRow.appendChild(b);
      return { id: s.id, b };
    });
    const packBtn = el('button.eoh-btn.eoh-pack-btn', { type: 'button', 'aria-pressed': 'false', onclick: () => { wholePack = !wholePack; tick(); } }, ico('ui:check', 12), el('span'));
    ctx.tip(packBtn, () => tipHtml('Order them together', '', 'When this is on, a stance you choose is given to every creature of this kind that serves you.'));
    const possess = el('button.eoh-btn.eoh-action', { type: 'button', onclick: () => {
      const c = cur && cur.entity, ctl = C();
      if (!c) return;
      try {
        // the controller's shortcut only knows the god's own creatures; any living creature may be worn
        if (c.owner === 'god' && ctl && typeof ctl.possessSelected === 'function') { ctl.possessSelected(); return; }
        const can = game.sim.canCast ? game.sim.canCast('possess') : { ok: true };
        if (refused(can, 'You cannot yet wear a creature’s body.')) return;
        const r = game.sim.castPower('possess', { x: c.x, y: c.y, z: c.z, entity: { kind: 'creature', id: c.id } }, {});
        if (refused(r, 'It will not be worn.')) return;
        if (!S().god.form) refused(game.sim.possess(c.id), 'It will not be worn.');
      } catch (e) { console.error('[hud] possess threw', e); }
    } }, ico('power:possess', 16), el('span', 'Possess'), el('span.eoh-action-lock', { hidden: true, 'aria-hidden': 'true', html: icon('ui:lock', 12) }));
    const banish = el('button.eoh-btn.eoh-action.danger', { type: 'button', onclick: () => {
      const c = cur && cur.entity, ctl = C();
      if (!c) return;
      try {
        if (ctl && typeof ctl.banishSelected === 'function') ctl.banishSelected();
        else { const can = game.sim.canCast ? game.sim.canCast('banish') : { ok: true }; if (refused(can, 'You cannot banish that yet.')) return; refused(game.sim.castPower('banish', { x: c.x, z: c.z, y: c.y, entity: { kind: 'creature', id: c.id } }, {}), 'It will not go.'); }
      } catch (e) { console.error('[hud] banish threw', e); }
    } }, ico('power:banish', 16), el('span', 'Banish'));
    const whyNot = (id) => { try { const r = game.sim.canCast(id); return r && r.ok === false ? r.reason || '' : ''; } catch { return ''; } };
    ctx.tip(possess, () => { const why = whyNot('possess'); return tipHtml('Possess', why ? esc(why) : '', 'Enter this creature and wear it like a garment.'); });
    ctx.tip(banish, () => { const why = whyNot('banish'); return tipHtml('Banish', why ? esc(why) : '', 'Unmake this creature and return it to myth.'); });
    const actions = el('div.eoh-insp-actions', possess, banish);
    const orderHint = el('p.eoh-insp-hint');
    // the stance buttons, the pack toggle and Possess / Banish come first; "Hunting", "Posted at" and the status chips
    // come and go every few seconds, so they sit below everything the player clicks
    body.append(desc, hp.row, stanceRow, packBtn, actions, orderHint, flags.node, target.row, post.row);
    const targetName = (t) => {
      if (!t) return '';
      if (t.kind === 'point') return 'a place it was sent to';
      const e = t.id !== undefined && t.id !== null ? findEntity(game, t.kind, t.id) : null;
      if (!e) return '';
      if (t.kind === 'person') return e.name || 'a mortal';
      if (t.kind === 'building') return (BUILDING_BY_ID[e.type] || { name: 'a building' }).name;
      if (t.kind === 'creature') return (CREATURE_BY_ID[e.type] || { name: 'a creature' }).name;
      if (t.kind === 'fauna') return (FAUNA_BY_ID[e.type] || { name: 'an animal' }).name;
      return '';
    };
    return {
      icon: 'ui:eye',
      update(c) {
        const def = CREATURE_BY_ID[c.type] || { name: titleCase(c.type), desc: '', hp: 100 };
        setText(title, def.name);
        setText(sub, `${OWNER_NAME[c.owner] || titleCase(c.owner)} · ${STANCE_NAME[c.stance] || titleCase(c.stance)}`);
        if (titleIco.__k !== c.type) { titleIco.__k = c.type; titleIco.innerHTML = icon('creature:' + c.type, 26); }
        setText(desc, def.desc || '');
        const maxHp = Math.max(1, num(c.maxHp, def.hp));
        hp.set(num(c.hp) / maxHp, `${fmt(Math.max(0, num(c.hp)))} / ${fmt(maxHp)}`);
        hp.cls('bad', num(c.hp) / maxHp < 0.35);
        const alive = c.alive !== false, mine = c.owner === 'god' && alive;
        const prey = alive ? targetName(c.target) : '';
        target.show(!!prey);
        if (prey) target.set(prey);
        post.show(mine && !!c.order);
        if (mine && c.order) post.set('on its way where you sent it');
        show(stanceRow, mine);
        for (const s of stanceBtns) { const on = c.stance === s.id; setClass(s.b, 'on', on); setAttr(s.b, 'aria-checked', on ? 'true' : 'false'); }
        const n = mine ? kin(c).length : 0;
        show(packBtn, n > 1);
        if (n > 1) { setText(packBtn.lastChild, `Order all ${n} of its kind together`); setClass(packBtn, 'on', wholePack); setAttr(packBtn, 'aria-pressed', wholePack ? 'true' : 'false'); }
        show(actions, alive);
        possess.disabled = !!c.possessed;
        // not yet known: it looks locked (still clickable: the click says when it unlocks)
        const lockedWhy = c.possessed ? '' : whyNot('possess');
        setClass(possess, 'locked', !!lockedWhy);
        setAttr(possess, 'aria-disabled', lockedWhy ? 'true' : null);
        setAttr(possess, 'aria-label', lockedWhy ? `Possess (locked: ${lockedWhy})` : null);
        show(possess.lastChild, !!lockedWhy);
        show(orderHint, mine && !c.possessed);
        if (mine) setText(orderHint, 'Right-click the ground to send it there, or an enemy to set it hunting.');
        const f = [];
        if (!alive) f.push({ text: 'Slain', icon: 'ui:skull', cls: 'bad' });
        if (c.possessed) f.push({ text: 'You are within it', icon: 'power:possess', cls: 'divine' });
        if (c.data && c.data.turned) f.push({ text: 'Slipped its leash', icon: 'ui:warning', cls: 'bad' });
        if (c.type === 'hydra' && c.data && num(c.data.heads) > 0) f.push({ text: `${c.data.heads} heads`, cls: 'wonder' });
        if (num(c.scale, 1) > 1.05) f.push({ text: `${Math.round(c.scale * 100)}% size`, cls: 'wonder' });
        if (c.anim === 'attack' || c.anim === 'roar') f.push({ text: 'Fighting', cls: 'bad' });
        else if (c.anim === 'sleep') f.push({ text: 'Sleeping', cls: 'info' });
        flags.set(f);
      },
    };
  }

  function faunaView() {
    const flags = chips();
    const hp = statBar('Vigour', 'meter:health', 'good');
    const pen = kv('Kept at'), food = kv('Yields');
    body.append(hp.row, pen.row, food.row, flags.node);   // (grazing / running chips change all the time: last)
    return {
      icon: 'domain:beasts',
      update(f) {
        const def = FAUNA_BY_ID[f.type] || { name: titleCase(f.type), hp: 30, wild: true };
        setText(title, def.name);
        setText(sub, f.penId !== null && f.penId !== undefined ? 'Livestock' : def.predator ? 'Wild predator' : def.wild ? 'Wild animal' : 'Stray livestock');
        const ic = 'fauna:' + f.type;
        if (titleIco.__k !== ic) { titleIco.__k = ic; titleIco.innerHTML = icon(hasIcon(ic) ? ic : 'domain:beasts', 26); }
        hp.set(num(f.hp) / Math.max(1, num(def.hp, 30)), fmt(Math.max(0, num(f.hp))));
        const name = buildingName(f.penId);
        pen.show(!!name);
        if (name) pen.html(linkBuilding(f.penId, name));
        food.show(num(def.food) > 0);
        food.set(`${def.food} food`);
        const list = [];
        if (f.alive === false) list.push({ text: 'Dead', icon: 'ui:skull', cls: 'bad' });
        if (def.predator) list.push({ text: 'Dangerous to mortals', icon: 'ui:warning', cls: 'bad' });
        if (f.anim === 'graze') list.push({ text: 'Grazing', cls: 'good' }); else if (f.anim === 'run') list.push({ text: 'Running', cls: 'info' }); else if (f.anim === 'attack') list.push({ text: 'Attacking', cls: 'bad' });
        flags.set(list);
      },
    };
  }

  function rivalView() {
    const flags = chips();
    const needle = el('span.eoh-align-needle');
    const attWord = el('b.eoh-att-word');
    const att = el('div.eoh-attitude', el('span.eoh-att-end', 'Hostile'), el('div.eoh-align-scale', el('span.eoh-align-mid'), needle), el('span.eoh-att-end', 'Friendly'), attWord);
    const pop = kv('People'), strength = kv('Strength'), age = kv('Age');
    body.append(flags.node, el('div.eoh-kv-k.eoh-att-label', 'How they regard your people'), att, pop.row, strength.row, age.row);
    return {
      icon: 'ui:civ',
      update(r) {
        setText(title, r.name || 'A rival town');
        setText(sub, 'Rival town');
        const a = clamp(num(r.attitude), -100, 100);
        setStyle(needle, 'left', (50 + a / 2).toFixed(1) + '%');
        setText(attWord, (a >= 50 ? 'Warm' : a >= 15 ? 'Cordial' : a > -15 ? 'Wary' : a > -50 ? 'Cold' : 'Hateful') + ` (${a > 0 ? '+' : ''}${Math.round(a)})`);
        pop.set(fmt(num(r.pop)));
        strength.set(fmt(num(r.strength)));
        age.set(AGES[clamp(num(r.age) | 0, 0, AGES.length - 1)].name);
        const rel = r.alive === false ? 'destroyed' : r.relation;
        flags.set([{ text: RELATION_NAME[rel] || titleCase(rel), cls: rel === 'war' || rel === 'destroyed' ? 'bad' : rel === 'ally' || rel === 'vassal' ? 'good' : 'info', icon: rel === 'war' ? 'power:fury' : rel === 'destroyed' ? 'ui:skull' : rel === 'ally' ? 'ui:check' : 'ui:civ' }]);
      },
    };
  }

  const VIEWS = { person: personView, building: buildingView, creature: creatureView, fauna: faunaView, rival: rivalView };

  body.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-select]');
    if (!b) return;
    const [kind, id] = b.dataset.select.split(':');
    const ent = findEntity(game, kind, Number(id));
    if (ent) { select({ kind, id: Number(id) }); flyTo(game, ent.x, ent.z); }
  });

  function tick() {
    const st = S();
    if (!st) return;
    const sel = selection();
    const valid = sel && VIEWS[sel.kind];
    if (!valid) {
      if (cur) { if (following) setFollow(false); cur = null; body.textContent = ''; }
      show(node, false);
      return;
    }
    if (!cur || cur.kind !== sel.kind || cur.id !== sel.id) {
      if (following) setFollow(false);
      body.textContent = '';
      titleIco.__k = null;
      cur = { kind: sel.kind, id: sel.id, view: null, entity: null };
      cur.view = VIEWS[sel.kind]();
      titleIco.innerHTML = icon(cur.view.icon, 26);
      titleIco.__k = cur.view.icon;
      show(followBtn, sel.kind !== 'building' && sel.kind !== 'rival');
    }
    const ent = findEntity(game, sel.kind, sel.id);
    if (!ent) { // gone from the world: leave the last reading up, dimmed, and let go of the camera
      if (following) setFollow(false);
      setClass(node, 'gone', true);
      cur.entity = null;
      show(node, true);
      return;
    }
    setClass(node, 'gone', false);
    cur.entity = ent;
    try { cur.view.update(ent, st); } catch (e) { if (!cur.err) { cur.err = true; console.error('[hud] inspect update threw', e); } }
    if (following && ent.alive === false) setFollow(false);
    show(node, true);
  }

  ctx.on('ui:selection', (sel) => { if (!C() || C().selection === undefined) localSel = sel || null; tick(); });

  return { el: node, tick, reset() { if (following) setFollow(false); localSel = null; cur = null; body.textContent = ''; tick(); } };
}
