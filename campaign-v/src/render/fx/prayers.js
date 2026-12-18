// FX · prayers. Every open prayer in state.prayers is a soft column of light rising from the petitioner, with slow
// ascending motes and a small floating glyph that tells its kind — readable from the god's seat, never garish.
// Answered: a bright upward burst. Expired (or vanished unanswered): the column dims and gutters out.
import { C, PRAYER_GLYPH } from './atlas.js';
import { GLOW } from './particles.js';
import { P } from './presets.js';
import { rr, rs, clamp, clamp01, fin } from './common.js';

/** Column colour per kind (linear rgb). */
const KIND_COLOR = {
  rain: [0.4, 0.68, 1.0], heal: [1.0, 0.85, 0.5], food: [0.95, 0.8, 0.3], protect: [0.68, 0.84, 1.0], fire: [1.0, 0.5, 0.2],
  sign: [0.9, 0.85, 1.0], mercy: [0.82, 0.72, 1.0], victory: [1.0, 0.36, 0.26], child: [1.0, 0.6, 0.76], calm: [0.48, 0.95, 0.84],
};
const DEFAULT_COLOR = [1.0, 0.92, 0.75];
const MAX_SHOWN = 72;
// Only the most pressing prayers raise a column of light (urgency, nearness to where the god is looking); the rest
// show just their small glyph, so a devout city reads as a few clear petitions instead of a forest of searchlights.
const MAX_BEAMS = 8;

export function createPrayers(F) {
  const game = F.game;
  const recs = new Map();       // prayer id → record
  const pool = [];
  const top = new Float64Array(MAX_BEAMS);
  let stamp = 0;
  function score(r) {
    const pr = r.pr, d = Math.hypot(r.x - F.focusX, r.z - F.focusZ);
    return fin(pr.urgency, 1) + 2.5 / (1 + d / 120) + (r.id % 97) * 1e-6;
  }

  function findPerson(id) {
    if (id === null || id === undefined) return null;
    const api = game.sim && game.sim.api;
    if (api && api.getById) { try { const p = api.getById('person', id); if (p) return p; } catch (e) { /* fall through */ } }
    const ppl = game.state.people;
    for (let i = 0; i < ppl.length; i++) if (ppl[i].id === id) return ppl[i];
    return null;
  }
  function get(pr) {
    let r = recs.get(pr.id);
    if (r) return r;
    r = pool.pop() || { id: 0, pr: null, person: null, seen: 0, fade: 0, out: 0, outDur: 1, done: false, acc: 0, x: 0, y: 0, z: 0, retry: 0 };
    r.id = pr.id; r.pr = pr; r.person = findPerson(pr.personId); r.fade = 0; r.out = 0; r.done = false; r.acc = 0; r.retry = 0;
    r.x = fin(pr.x, 0); r.z = fin(pr.z, 0); r.y = F.sy(r.x, r.z);
    recs.set(pr.id, r);
    return r;
  }
  function answered(r) {
    if (r.done) return;
    r.done = true; r.out = 1e-4; r.outDur = 0.6;
    const c = KIND_COLOR[r.pr.kind] || DEFAULT_COLOR, far = F.far(r.x, r.z);
    // the god has heard: the column flares and the prayer goes up in a rush of light
    F.pillar(r.x, r.y + 0.5, r.z, 80 * far, 1.6 * far, 1.3, c[0] * 0.5 + 0.6, c[1] * 0.5 + 0.6, c[2] * 0.5 + 0.5, 0.8);
    for (let i = 0; i < 12; i++) F.ps.emit(P.MOTE, r.x + rs(1.2), r.y + rr(0.5, 6), r.z + rs(1.2), rs(1.5), rr(9, 26), rs(1.5), far * 1.1, 1, c[0] + 0.3, c[1] + 0.3, c[2] + 0.3);
    F.glints(r.x, r.y + 3, r.z, 8, 2.5, c[0] + 0.4, c[1] + 0.4, c[2] + 0.4, far);
  }
  function expired(r) { if (!r.done) { r.done = true; r.out = 1e-4; r.outDur = 1.8; } }

  return {
    get count() { return recs.size; },
    onAnswered(pr) { const r = pr && recs.get(pr.id); if (r) answered(r); },
    onExpired(pr) { const r = pr && recs.get(pr.id); if (r) expired(r); },
    update() {
      const st = game.state, list = st.prayers || [], now = st.time.t, dt = F.rdt;
      const { sprites, ps } = F;
      stamp++;
      const n = Math.min(list.length, MAX_SHOWN);
      for (let i = 0; i < n; i++) {
        const pr = list[i];
        if (!pr || pr.id === undefined) continue;
        const known = recs.has(pr.id);
        if (!known && (pr.answered || fin(pr.expires, Infinity) <= now)) continue;   // already over when we first saw it
        const r = get(pr);
        r.pr = pr; r.seen = stamp;
        if (pr.answered) answered(r);
      }
      // the beam threshold: the MAX_BEAMS-th best score among the open prayers (no allocation: a small sorted buffer)
      top.fill(-Infinity);
      for (const r of recs.values()) {
        if (r.out > 0 || !r.pr) continue;
        const sc = score(r);
        if (sc <= top[MAX_BEAMS - 1]) continue;
        let j = MAX_BEAMS - 1;
        while (j > 0 && top[j - 1] < sc) { top[j] = top[j - 1]; j--; }
        top[j] = sc;
      }
      const beamMin = top[MAX_BEAMS - 1];
      for (const r of recs.values()) {
        const pr = r.pr;
        if (r.seen !== stamp && !r.done) { if (pr.answered) answered(r); else expired(r); }
        // stay with the petitioner
        if (!r.person && pr.personId != null && (r.retry -= dt) <= 0) { r.person = findPerson(pr.personId); r.retry = 2; }
        const p = r.person;
        if (p && p.id === pr.personId && p.alive !== false && p.x === p.x) { r.x = p.x; r.z = p.z; } else if (pr.x === pr.x && pr.z === pr.z && !p) { r.x = pr.x; r.z = pr.z; }
        r.y = F.sy(r.x, r.z);
        r.fade = Math.min(1, r.fade + dt * 1.2);
        let vis = r.fade;
        if (r.out > 0) {
          r.out += dt;
          const u = r.out / r.outDur;
          if (u >= 1) { recs.delete(r.id); r.pr = null; r.person = null; pool.push(r); continue; }
          vis *= (1 - u) * (r.outDur > 1 ? 0.45 + 0.55 * Math.abs(Math.sin(r.out * 9)) : 1);     // an unanswered prayer gutters like a lamp
        }
        const dist = F.dist(r.x, r.y, r.z);
        if (dist > 5200 || vis <= 0.01) continue;
        const c = KIND_COLOR[pr.kind] || DEFAULT_COLOR;
        // urgency: the light thins as the prayer nears its end unheard
        const span = fin(pr.expires, now + 60) - fin(pr.t0, now - 1);
        const left = span > 0 ? clamp01((fin(pr.expires, now + 60) - now) / span) : 1;
        const urge = 0.6 + 0.4 * Math.min(1, left * 3);
        const breath = 0.86 + 0.14 * Math.sin(F.time * 1.5 + r.id * 1.7);
        const a = vis * urge * breath;
        // a thread of light, not a searchlight: thin, soft, fading upward, and only for the prayers that matter most now
        const beam = r.out > 0 || score(r) >= beamMin;
        // (from the divine height a thread must stay a couple of pixels wide and a little brighter, or the city's
        // petitions vanish altogether: farB lifts the far threads and glyphs)
        const farB = Math.min(1, dist / 600);
        const w = Math.max(0.9, dist * 0.0036), H = clamp(26 + dist * 0.05, 30, 120);
        const x = r.x, y = r.y, z = r.z;
        if (beam) {
          sprites.beam(C.BEAM, x, y + 0.3, z, x, y + H, z, w * 1.5, c[0], c[1], c[2], 0.12 * a, 1, 0.6);
          sprites.beam(C.BEAM, x, y + 0.3, z, x, y + H * 0.7, z, w * 0.45, c[0] + 0.4, c[1] + 0.4, c[2] + 0.4, (0.3 + 0.2 * farB) * a, 1, 0.7);
          sprites.add(C.BLOB, x, y + 0.6, z, w * 2.6, c[0], c[1], c[2], 0.2 * a);
        }
        // the glyph hovers above the head, a little higher from afar so it clears roofs and trees
        const gs = Math.max(1.8, dist * (0.012 + 0.008 * farB)) * (beam ? 1 : 0.85), gy = y + 4 + gs * 1.2 + Math.sin(F.time * 1.2 + r.id) * 0.3;
        sprites.add(C.BLOB, x, gy, z, gs * 1.8, c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, (beam ? 0.24 : 0.14 + 0.1 * farB) * a);
        sprites.add(PRAYER_GLYPH[pr.kind] || C.G_SIGN, x, gy, z, gs, c[0] * 1.2 + 0.6, c[1] * 1.2 + 0.6, c[2] * 1.2 + 0.6, (beam ? 0.9 : 0.6 + 0.35 * farB) * a);
        if (r.out === 0 && beam) {
          const k = F.take(r, 'acc', 1.2 * F.lod(x, z) * ps.throttle(GLOW), 2);
          for (let j = 0; j < k; j++) ps.emit(P.MOTE, x + rs(w * 0.6), y + rr(0.5, 3), z + rs(w * 0.6), rs(0.2), rr(2.2, 5), rs(0.2), F.far(x, z) * 0.7, 0.9, c[0] + 0.2, c[1] + 0.2, c[2] + 0.2);
        }
      }
    },
    reset() { for (const r of recs.values()) { r.pr = null; r.person = null; pool.push(r); } recs.clear(); },
  };
}
