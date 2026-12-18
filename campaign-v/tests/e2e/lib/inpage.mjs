// Helpers installed INSIDE the page before the game boots (page.addInitScript). They only read the game through
// window.__game — nothing here changes game code. Available to scenarios as window.__e2e in page.evaluate.
export function installE2E() {
  const G = () => window.__game;
  const S = () => window.__game.state;
  const HALF = 1536, CELL = 8;

  function heightAt(x, z) {
    const w = S().world, n = w.grid || 385;
    const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
    if (fx < 0 || fz < 0 || fx > n - 1 || fz > n - 1) return -80;
    const ix = Math.min(n - 2, Math.floor(fx)), iz = Math.min(n - 2, Math.floor(fz));
    const tx = fx - ix, tz = fz - iz, h = w.height, i = iz * n + ix;
    const a = h[i], b = h[i + 1], c = h[i + n], d = h[i + n + 1];
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  }
  const groundY = (x, z) => Math.max(heightAt(x, z), S().world.seaLevel || 0);
  const isLand = (x, z) => heightAt(x, z) > (S().world.seaLevel || 0) + 0.6;

  /** Spiral outwards from (x, z) for a point that passes `ok(px, pz)`. */
  function search(x, z, minR, maxR, ok) {
    for (let r = minR; r <= maxR; r += 12) {
      const steps = Math.max(8, Math.round((r * 6.28) / 24));
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * 6.283 + r * 0.37, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (Math.abs(px) > HALF - 60 || Math.abs(pz) > HALF - 60) continue;
        if (ok(px, pz)) return { x: px, z: pz, y: groundY(px, pz) };
      }
    }
    return null;
  }
  const clearOf = (list, px, pz, d) => !list.some((e) => Math.hypot(e.x - px, e.z - pz) < d);

  const api = {
    heightAt, groundY, isLand,
    /** A point of open, fairly level land near (x, z): no building within `clear` metres. */
    openLand(x, z, minR = 0, maxR = 900, clear = 40) {
      const st = S();
      return search(x, z, minR, maxR, (px, pz) => isLand(px, pz) && heightAt(px, pz) > 1.5 && isLand(px + 14, pz) && isLand(px - 14, pz) && isLand(px, pz + 14) && isLand(px, pz - 14)
        && Math.abs(heightAt(px + 10, pz) - heightAt(px - 10, pz)) < 6 && Math.abs(heightAt(px, pz + 10) - heightAt(px, pz - 10)) < 6 && clearOf(st.buildings, px, pz, clear));
    },
    /** A point of open sea at least `depth` metres deep near (x, z). */
    openSea(x, z, depth = 4, maxR = 2600) {
      const sea = S().world.seaLevel || 0;
      return search(x, z, 0, maxR, (px, pz) => heightAt(px, pz) < sea - depth && heightAt(px + 20, pz) < sea - depth && heightAt(px, pz + 20) < sea - depth);
    },
    /** A shore point: land with sea within `reach` metres. */
    shore(x, z, reach = 60, maxR = 2600) {
      const sea = S().world.seaLevel || 0;
      return search(x, z, 0, maxR, (px, pz) => {
        if (!isLand(px, pz)) return false;
        for (let a = 0; a < 6.28; a += 0.785) if (heightAt(px + Math.cos(a) * reach, pz + Math.sin(a) * reach) < sea - 1) return true;
        return false;
      });
    },
    /**
     * A sensible place (and, for unit powers, subject) to aim a power at. kind:
     *   city      inside the settlement, among its people        edge   the rim of the settlement
     *   land      open ground outside it                         far    open ground well away from it
     *   shore     dry land at the water's edge                   sea    open water
     *   person    a living adult citizen (not yet a hero)        creature   a living creature of the god's
     */
    target(kind) {
      const st = S(), c = st.civ.center, R = Math.max(40, st.civ.radius || 40);
      const at = (p, entity) => (p ? { x: p.x, z: p.z, y: groundY(p.x, p.z), entity: entity || null } : null);
      switch (kind) {
        case 'city': {
          const folk = st.people.filter((p) => p.alive && p.civId === 0 && Math.hypot(p.x - c.x, p.z - c.z) < R);
          let best = null, bestN = -1;
          for (const p of folk.slice(0, 60)) { const n = folk.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 25).length; if (n > bestN) { bestN = n; best = p; } }
          return at(best || c);
        }
        case 'edge': return at(search(c.x, c.z, R * 0.75, R * 1.3, (px, pz) => isLand(px, pz)) || c);
        case 'land': return at(api.openLand(c.x, c.z, R + 50, 1200, 45) || api.openLand(c.x, c.z, 60, 1500, 20));
        case 'far': return at(api.openLand(c.x, c.z, R + 320, 1800, 80) || api.openLand(c.x, c.z, R + 120, 1800, 40));
        case 'shore': return at(api.shore(c.x, c.z, 50));
        case 'sea': return at(api.openSea(c.x, c.z, 6));
        case 'person': {
          const list = st.people.filter((p) => p.alive && p.civId === 0 && !p.hero && !p.shape && p.role !== 'child');
          list.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
          const p = list[Math.min(3, list.length - 1)];
          return p ? at(p, { kind: 'person', id: p.id }) : null;
        }
        case 'creature': {
          const cr = st.creatures.filter((x) => x.alive !== false && x.owner === 'god' && !x.possessed);
          const x = cr[cr.length - 1];
          return x ? { x: x.x, z: x.z, y: x.y, entity: { kind: 'creature', id: x.id } } : null;
        }
        default: return at(c);
      }
    },
    civCenter() { const c = S().civ.center; return { x: c.x, z: c.z, y: groundY(c.x, c.z) }; },

    /** A compact, JSON-safe picture of the run, for comparing before / after. */
    summary() {
      const st = S(), civ = st.civ;
      const alive = st.people.filter((p) => p.alive !== false && p.civId === 0).length;
      return {
        mode: G().mode, paused: G().paused, speed: G().speed, seed: st.seed,
        t: st.time.t, day: st.time.day, year: st.time.year, season: st.time.season,
        god: st.god.id, level: st.god.level, xp: st.god.xp && typeof st.god.xp === 'object' ? { ...st.god.xp } : st.god.xp, form: st.god.form ? st.god.form.type : null,
        people: civ.peopleId, civName: civ.name, age: civ.age, alive: civ.alive, pop: civ.stats.pop, livingPeople: alive,
        buildings: st.buildings.filter((b) => b.civId === 0).length,
        built: st.buildings.filter((b) => b.civId === 0 && b.progress >= 1 && b.status !== 'site').length,
        sites: st.buildings.filter((b) => b.civId === 0 && (b.status === 'site' || b.progress < 1)).length,
        creatures: st.creatures.filter((c) => c.alive !== false).length, fauna: st.fauna.length, hazards: st.hazards.length,
        prayers: st.prayers.length, weather: st.weather.kind, forced: st.weather.forced ? st.weather.forced.kind : null,
        ending: st.story.ending, queue: st.story.queue.length, seaLevel: st.world.seaLevel,
        res: { ...civ.res },
      };
    },
    /** Sum and a cheap rolling checksum of terrain heights inside a disc. */
    terrainProbe(x, z, r) {
      let n = 0, sum = 0, min = Infinity, max = -Infinity;
      for (let dz = -r; dz <= r; dz += CELL) for (let dx = -r; dx <= r; dx += CELL) {
        if (dx * dx + dz * dz > r * r) continue;
        const h = heightAt(x + dx, z + dz);
        n++; sum += h; if (h < min) min = h; if (h > max) max = h;
      }
      return { n, mean: n ? sum / n : 0, min, max, centre: heightAt(x, z), range: max - min };
    },
    /** Snap a world coordinate onto the 8 m heightfield grid. */
    snap(v) { return Math.round((v + HALF) / CELL) * CELL - HALF; },
    /**
     * Height of the DRAWN terrain at a heightfield vertex: looks through the scene for mesh vertices standing on
     * that grid point and returns their world heights (the terrain chunk meshes; the sea plane is filtered out by
     * the caller comparing against the simulation's height).
     */
    meshHeightsAt(x, z) {
      const eng = G().engine, out = [];
      const gx = api.snap(x), gz = api.snap(z);
      eng.scene.updateMatrixWorld();
      eng.scene.traverse((o) => {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
        const pos = o.geometry.attributes.position;
        if (pos.count < 200 || pos.count > 400000) return;
        const geo = o.geometry;
        if (!geo.boundingSphere) return;
        const e = o.matrixWorld.elements;
        const c = geo.boundingSphere.center, cx = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12], cz = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14];
        const sc = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[8], e[9], e[10]));
        if (Math.hypot(cx - gx, cz - gz) > geo.boundingSphere.radius * sc + 1) return;
        const a = pos.array, st = pos.isInterleavedBufferAttribute ? pos.data.stride : pos.itemSize, off = pos.isInterleavedBufferAttribute ? pos.offset : 0, arr = pos.isInterleavedBufferAttribute ? pos.data.array : a;
        for (let i = 0; i < pos.count; i++) {
          const px = arr[i * st + off], py = arr[i * st + off + 1], pz = arr[i * st + off + 2];
          const wx = e[0] * px + e[4] * py + e[8] * pz + e[12];
          if (Math.abs(wx - gx) > 0.6) continue;
          const wz = e[2] * px + e[6] * py + e[10] * pz + e[14];
          if (Math.abs(wz - gz) > 0.6) continue;
          out.push(+(e[1] * px + e[5] * py + e[9] * pz + e[13]).toFixed(2));
          if (out.length > 24) return;
        }
      });
      return out;
    },
    /** Mean absolute height step between neighbouring grid points in a disc: a measure of roughness. */
    roughness(x, z, r) {
      let n = 0, sum = 0;
      for (let dz = -r; dz <= r; dz += CELL) for (let dx = -r; dx <= r; dx += CELL) {
        if (dx * dx + dz * dz > r * r) continue;
        const h = heightAt(x + dx, z + dz);
        sum += Math.abs(heightAt(x + dx + CELL, z + dz) - h) + Math.abs(heightAt(x + dx, z + dz + CELL) - h); n += 2;
      }
      return n ? sum / n : 0;
    },
    /** Non-finite numbers anywhere in the entity lists (a quick sanity scan). */
    nonFinite() {
      const st = S(), bad = [];
      const scan = (kind, list, keys) => { for (const e of list) for (const k of keys) if (e[k] !== undefined && e[k] !== null && typeof e[k] === 'number' && !Number.isFinite(e[k]) && !(k === 'dur' && e[k] === Infinity)) bad.push(`${kind}#${e.id}.${k}=${e[k]}`); };
      scan('person', st.people, ['x', 'z', 'health', 'hunger', 'faith', 'fear', 'age']);
      scan('building', st.buildings, ['x', 'z', 'y', 'hp', 'progress']);
      scan('creature', st.creatures, ['x', 'y', 'z', 'hp', 'heading']);
      scan('fauna', st.fauna, ['x', 'y', 'z', 'hp']);
      scan('hazard', st.hazards, ['x', 'y', 'z', 'r', 't0', 'dur']);
      for (const k of Object.keys(st.civ.res)) if (!Number.isFinite(st.civ.res[k])) bad.push(`civ.res.${k}=${st.civ.res[k]}`);
      for (const k of Object.keys(st.civ.stats)) if (typeof st.civ.stats[k] === 'number' && !Number.isFinite(st.civ.stats[k])) bad.push(`civ.stats.${k}=${st.civ.stats[k]}`);
      for (const k of ['level', 'skillPoints', 'alignment']) if (typeof st.god[k] === 'number' && !Number.isFinite(st.god[k])) bad.push(`god.${k}=${st.god[k]}`);
      if (st.god.xp && typeof st.god.xp === 'object') { for (const k of Object.keys(st.god.xp)) if (!Number.isFinite(st.god.xp[k])) bad.push(`god.xp.${k}=${st.god.xp[k]}`); }
      else if (!Number.isFinite(st.god.xp)) bad.push(`god.xp=${st.god.xp}`);
      for (const k of Object.keys(st.weather)) if (typeof st.weather[k] === 'number' && !Number.isFinite(st.weather[k])) bad.push(`weather.${k}=${st.weather[k]}`);
      for (const k of Object.keys(st.time)) if (typeof st.time[k] === 'number' && !Number.isFinite(st.time[k])) bad.push(`time.${k}=${st.time[k]}`);
      if (st.god.form) for (const k of ['x', 'y', 'z', 'heading']) if (!Number.isFinite(st.god.form[k])) bad.push(`god.form.${k}=${st.god.form[k]}`);
      return bad.slice(0, 20);
    },

    // ── DOM scans ──────────────────────────────────────────────────────────────────────────────────
    /** Text or labels in the UI that show a programming value instead of words. */
    badText(rootSel = '#ui-root', loose = false) {
      const root = document.querySelector(rootSel) || document.body;
      const BAD = loose ? /\bnull\b|\bInfinity\b|\bfunction\s*\(|=>/ : /\bundefined\b|\bNaN\b|\[object [A-Za-z]+\]/;
      const out = [];
      const where = (el) => { const parts = []; for (let e = el; e && e !== root && parts.length < 4; e = e.parentElement) parts.unshift(e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '')); return parts.join(' > '); };
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const p = n.parentElement;
        if (!p || /^(SCRIPT|STYLE)$/.test(p.tagName)) continue;
        const text = n.nodeValue;
        if (text && BAD.test(text)) out.push({ text: text.trim().slice(0, 120), where: where(p), attr: null });
      }
      for (const el of root.querySelectorAll('[aria-label],[title],[alt],[placeholder],[data-tip]')) {
        for (const a of ['aria-label', 'title', 'alt', 'placeholder', 'data-tip']) {
          const v = el.getAttribute(a);
          if (v && BAD.test(v)) out.push({ text: v.slice(0, 120), where: where(el), attr: a });
        }
      }
      return out.slice(0, 40);
    },
    /**
     * Visible UI elements that stick out of the viewport. An element clipped by a scrolling / hidden-overflow
     * ancestor is measured by the part that can actually be seen. `sel` limits the scan (default: framed UI pieces).
     */
    overflow(sel) {
      const vw = window.innerWidth, vh = window.innerHeight, tol = 1.5;
      const list = document.querySelectorAll(sel || '#ui-root .eoo-frame, #ui-root .eoo-panel-frame, #ui-root .eoo-menu, #ui-root button, #ui-root .eoh-top, #ui-root .eoh-bottom, #ui-root .eoh-plate, #ui-root [role="dialog"] > *, #ui-root .eoo-toast, #ui-root .eos-card, #ui-root .eoo-tooltip, #ui-root .eoh-formpicker, #ui-root .eoh-strip, #ui-root .eoh-side, #ui-root .eoh-insp');
      const out = [];
      for (const el of list) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
        let r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        let x0 = r.left, y0 = r.top, x1 = r.right, y1 = r.bottom, hidden = false;
        for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
          const ps = getComputedStyle(p);
          if (ps.display === 'none' || ps.visibility === 'hidden' || Number(ps.opacity) === 0 || p.hidden) { hidden = true; break; }
          if (/(auto|scroll|hidden|clip)/.test(ps.overflowX + ps.overflowY + ps.overflow)) {
            const pr = p.getBoundingClientRect();
            x0 = Math.max(x0, pr.left); y0 = Math.max(y0, pr.top); x1 = Math.min(x1, pr.right); y1 = Math.min(y1, pr.bottom);
          }
        }
        if (hidden || x1 - x0 < 1 || y1 - y0 < 1) continue;
        if (x0 < -tol || y0 < -tol || x1 > vw + tol || y1 > vh + tol) {
          out.push({ el: el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : ''), text: (el.textContent || '').trim().slice(0, 40),
            rect: [Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1)], viewport: [vw, vh] });
        }
      }
      return out.slice(0, 30);
    },
    /** Words that would betray a timed limit on powers, in visible UI text and labels. */
    limitWords(rootSel = '#ui-root') {
      const root = document.querySelector(rootSel) || document.body;
      // (a bare "charge" is the bull's attack, not a limit: only the plural / counted forms are suspicious)
      const RE = /\b(cool\s?-?downs?|mana|charges|\d+\s*charges?|charges? left|recharg\w*|energy|stamina|ready in|wait \d|seconds? left|uses? left)\b/i;
      const out = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const p = n.parentElement;
        if (!p || /^(SCRIPT|STYLE)$/.test(p.tagName)) continue;
        const m = n.nodeValue && n.nodeValue.match(RE);
        if (m) out.push({ word: m[0], text: n.nodeValue.trim().slice(0, 160) });
      }
      for (const el of root.querySelectorAll('[aria-label],[title]')) for (const a of ['aria-label', 'title']) { const v = el.getAttribute(a); const m = v && v.match(RE); if (m) out.push({ word: m[0], text: v.slice(0, 160) }); }
      return out.slice(0, 40);
    },
    /** What is on screen right now, in UI terms. */
    uiState() {
      const ui = G().ui;
      const top = ui.screens && ui.screens.top ? ui.screens.top() : null;
      return {
        screen: top ? top.id : null, screens: ui.screens && ui.screens.count ? ui.screens.count() : 0, modal: !!document.querySelector('#ui-root .eoo-layer-modal [role="dialog"], #ui-root .eoo-layer-modal [role="alertdialog"]'),
        modalOpen: ui.isModalOpen(), panels: [...document.querySelectorAll('#ui-root [data-panel]')].map((e) => e.dataset.panel), hudHidden: !!ui.hudHidden,
        hudVisible: !!document.querySelector('#ui-root .eoo-layer-hud:not(.eoo-hidden)'),
      };
    },
  };
  window.__e2e = api;
}

/**
 * A scriptable "standard mapping" gamepad, installed before the game boots (page.addInitScript(installFakeGamepad)).
 * Playwright has no gamepad device, so the Gamepad API itself is stood in for: navigator.getGamepads() returns
 * one pad whose buttons and axes the test sets through window.__pad.
 */
export function installFakeGamepad() {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
  const pad = { id: 'E2E Standard Gamepad (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons, vibrationActuator: null };
  window.__pad = {
    pad,
    press(i, value = 1) { buttons[i].pressed = value > 0.5; buttons[i].touched = value > 0; buttons[i].value = value; pad.timestamp = performance.now(); },
    release(i) { buttons[i].pressed = false; buttons[i].touched = false; buttons[i].value = 0; pad.timestamp = performance.now(); },
    axis(i, v) { pad.axes[i] = v; pad.timestamp = performance.now(); },
    reset() { for (let i = 0; i < buttons.length; i++) { buttons[i].pressed = false; buttons[i].touched = false; buttons[i].value = 0; } pad.axes = [0, 0, 0, 0]; },
  };
  try { Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value: () => [pad, null, null, null] }); }
  catch (e) { navigator.getGamepads = () => [pad, null, null, null]; }
  window.addEventListener('load', () => { try { const ev = new Event('gamepadconnected'); ev.gamepad = pad; window.dispatchEvent(ev); } catch (e) { /* not needed by the game */ } });
}
