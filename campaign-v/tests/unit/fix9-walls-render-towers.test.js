// Ring walls drawn by render/structures/walls.js: nothing on a wall floats.
//  · every tower and gate top stands on what is under it: each piece above a body's top rests on the top of a body,
//    cap or corbel (no gap), inside its edge (a thin cap or cornice may overhang by 0.4 m, nothing else may);
//  · every body and every piece standing on the land reaches the ground under its whole footprint (cross-slopes to 33°);
//  · on a sloping stretch the parapet merlons, the kerb and the string course follow the wall-walk.
// The walls are built into a Kit whose primitives are traced in world space (the Kit itself is restored after each
// build); the terrain is a tilted plane, so the ground under any point is known exactly. One mesh per material is used
// by every tier, the shadow pass and every distance (buildings.syncCustom: Kit lod 0), so this covers them all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Kit } from '../../src/render/structures/kit.js';
import { WORLD, heightAt } from '../../src/sim/world.js';
import { buildCustomModel } from '../../src/render/structures/walls.js';

const TAU = Math.PI * 2, GATES = [0, Math.PI / 2, Math.PI, Math.PI * 1.5];
const SPEC = { palisade: { h: 4, th: 0.5 }, stone_wall: { h: 7, th: 3.0 }, great_wall: { h: 11, th: 4.2 } };

/** A world whose land is a plane tilted `deg` degrees, falling toward the bearing phi, 300 m up at the origin. */
function planeWorld(deg, phi) {
  const G = WORLD.GRID, h = new Float32Array(G * G), t = Math.tan((deg * Math.PI) / 180), dx = Math.sin(phi), dz = Math.cos(phi);
  for (let iz = 0; iz < G; iz++) for (let ix = 0; ix < G; ix++) {
    const x = ix * WORLD.CELL - WORLD.HALF, z = iz * WORLD.CELL - WORLD.HALF;
    h[iz * G + ix] = 300 - t * (x * dx + z * dz);
  }
  return { grid: G, cell: WORLD.CELL, height: h, seaLevel: 0 };
}

/**
 * Build a ring at the origin and trace what it emits: `groups` are the towers and gates (a top-level 4-argument
 * push at a station or gate: x, ground, z, bearing), each with its pieces; `loose` are the pieces outside them (the
 * curtain's parapet). Box pieces: bottom and top corners; lathes: profile points round the axis; beams: 8 corners.
 */
function trace(world, o) {
  const P = Kit.prototype, saved = { push: P.push, pop: P.pop, _box: P._box, beam: P.beam, lathe: P.lathe, arch: P.arch };
  const groups = [], loose = [];
  let cur = null;
  const sink = () => (cur ? cur.pieces : loose);
  P.push = function (...a) {
    if (this.stack.length === 0 && a.length === 4) { cur = { x: a[0], g: a[1], z: a[2], a: a[3], pieces: [] }; groups.push(cur); }
    return saved.push.apply(this, a);
  };
  P.pop = function () { const r = saved.pop.call(this); if (this.stack.length === 0) cur = null; return r; };
  P._box = function (mat, x, y, z, w, h, d, op) {
    let tx = 1, tz = 1; if (op && op.t !== undefined) { if (typeof op.t === 'number') tx = tz = op.t; else [tx, tz] = op.t; }
    const lx = op && op.lean ? op.lean[0] : 0, lz = op && op.lean ? op.lean[1] : 0, C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    sink().push({ kind: 'box', mat, h,
      bot: C.map(([u, v]) => this.pt(x + (u * w) / 2, y, z + (v * d) / 2)),
      top: C.map(([u, v]) => this.pt(x + lx + (u * w * tx) / 2, y + h, z + lz + (v * d * tz) / 2)) });
    return saved._box.call(this, mat, x, y, z, w, h, d, op);
  };
  P.beam = function (mat, ax, ay, az, bx, by, bz, w, h = w, op) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz);
    if (len > 1e-5) {
      saved.push.call(this, ax, ay, az, Math.atan2(dx, dz), -Math.asin(Math.max(-1, Math.min(1, dy / len))), 0);
      const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      sink().push({ kind: 'beam', mat, bot: [...C.map(([u]) => this.pt((u * w) / 2, -h / 2, 0)), ...C.map(([u]) => this.pt((u * w) / 2, -h / 2, len))],
        top: [...C.map(([u]) => this.pt((u * w) / 2, h / 2, 0)), ...C.map(([u]) => this.pt((u * w) / 2, h / 2, len))] });
      saved.pop.call(this);
    }
    return saved.beam.call(this, mat, ax, ay, az, bx, by, bz, w, h, op);
  };
  P.lathe = function (mat, x, y, z, prof, seg, op) {
    const pts = [];
    for (let j = 0; j < prof.length / 2; j++) pts.push({ r: prof[j * 2], y: this.pt(x, y + prof[j * 2 + 1], z)[1] });
    // its feet: the lowest profile points (r > 0) round the axis, in world space while the Kit's matrix is live
    let lo = Infinity; for (let j = 0; j < prof.length / 2; j++) if (prof[j * 2] > 1e-6) lo = Math.min(lo, prof[j * 2 + 1]);
    const feet = [];
    for (let j = 0; j < prof.length / 2; j++) if (prof[j * 2] > 1e-6 && prof[j * 2 + 1] === lo) for (let i = 0; i < seg; i++) { const a = (i / seg) * TAU, r = prof[j * 2]; feet.push(this.pt(x + Math.sin(a) * r, y + lo, z + Math.cos(a) * r)); }
    sink().push({ kind: 'lathe', mat, axis: this.pt(x, 0, z), seg, pts, feet });
    return saved.lathe.call(this, mat, x, y, z, prof, seg, op);
  };
  P.arch = function (mat, x, y, z, wallW, wallH, thick, openW, openH, op) {
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    sink().push({ kind: 'arch', mat, bot: C.map(([u, v]) => this.pt(x + (u * wallW) / 2, y, z + (v * thick) / 2)) });
    return saved.arch.call(this, mat, x, y, z, wallW, wallH, thick, openW, openH, op);
  };
  try {
    buildCustomModel('ring', world, { x: 0, z: 0, seed: 11 }, { gates: GATES, seed: 11, accent: 0xc9b27a, progress: 1, ruin: false, soot: 0, ...o });
  } finally { Object.assign(P, saved); }
  return { groups, loose };
}

const minY = (pts) => Math.min(...pts.map((q) => q[1]));
const maxY = (pts) => Math.max(...pts.map((q) => q[1]));
const pieceBottom = (p) => (p.kind === 'lathe' ? Math.min(...p.pts.map((q) => q.y)) : minY(p.bot));
const pieceTop = (p) => (p.kind === 'lathe' ? Math.max(...p.pts.map((q) => q.y)) : maxY(p.top));

/** Signed distance of (x,z) outside a convex polygon (negative inside). */
function outside(poly, x, z) {
  let cx = 0, cz = 0; for (const q of poly) { cx += q[0] / poly.length; cz += q[2] / poly.length; }
  let worst = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ez = b[2] - a[2], l = Math.hypot(ex, ez) || 1;
    let nx = ez / l, nz = -ex / l; if (nx * (cx - a[0]) + nz * (cz - a[2]) > 0) { nx = -nx; nz = -nz; } // outward
    worst = Math.max(worst, nx * (x - a[0]) + nz * (z - a[2]));
  }
  return worst;
}

/** The flat tops a piece offers: a box's top face; each level ring of a lathe profile (an n-gon: its inscribed circle). */
function supportsOf(p) {
  if (p.kind === 'box' && Math.abs(maxY(p.top) - minY(p.top)) < 1e-6) return [{ y: p.top[0][1], out: (x, z) => outside(p.top, x, z) }];
  if (p.kind !== 'lathe') return [];
  const out = [];
  for (let j = 0; j + 1 < p.pts.length; j++) {
    const a = p.pts[j], b = p.pts[j + 1];
    if (Math.abs(a.y - b.y) < 1e-6) { const r = Math.max(a.r, b.r) * Math.cos(Math.PI / p.seg); out.push({ y: a.y, out: (x, z) => Math.hypot(x - p.axis[0], z - p.axis[2]) - r }); }
  }
  return out;
}

function topProblems(group) {
  const ps = group.pieces, bodies = ps.filter((p) => (p.kind === 'box' || p.kind === 'lathe') && pieceBottom(p) < group.g - 0.5);
  if (!bodies.length) return { checked: 0, bad: [] };
  const bodyTop = Math.max(...bodies.map(pieceTop)), sup = [];
  for (const p of ps) for (const s of supportsOf(p)) sup.push({ p, ...s });
  const bad = []; let checked = 0;
  for (const p of ps) {
    if (p.kind !== 'box' || bodies.includes(p) || minY(p.bot) < bodyTop - 0.01) continue;
    checked++;
    const y = minY(p.bot), allow = p.h < 0.6 ? 0.4 : 0.03;
    const ok = sup.some((s) => s.p !== p && Math.abs(s.y - y) <= 0.02 && p.bot.every((q) => s.out(q[0], q[2]) <= allow));
    if (!ok) {
      const near = sup.filter((s) => s.p !== p && s.y <= y + 0.02).sort((a, b) => b.y - a.y)[0];
      bad.push(`${p.mat} ${p.bot.length}-corner piece at y ${(y - group.g).toFixed(2)} above the ground: ` + (near ? `nearest top below at ${(near.y - group.g).toFixed(2)}, overhang ${Math.max(...p.bot.map((q) => near.out(q[0], q[2]))).toFixed(2)} m` : 'nothing below'));
    }
  }
  return { checked, bad };
}

const CASES = [];
for (const type of ['stone_wall', 'great_wall']) for (const deg of [0, 17, 33]) for (const phi of [0.35, 1.2]) CASES.push({ type, deg, phi });

test('every tower and gate top stands on its body (both stone wall types, flat and sloped)', () => {
  const fails = [];
  let towersChecked = 0;
  for (const { type, deg, phi } of CASES) {
    const world = planeWorld(deg, phi), { groups } = trace(world, { type, radius: 110 });
    assert.ok(groups.length >= 8, `${type}: towers and gates traced (${groups.length})`);
    for (const gr of groups) {
      const { checked, bad } = topProblems(gr);
      if (checked) towersChecked++;
      for (const b of bad) fails.push(`${type} ${deg}° tower/gate at bearing ${gr.a.toFixed(2)}: ${b}`);
    }
  }
  assert.ok(towersChecked >= 40, `tops checked on ${towersChecked} towers and gates`);
  assert.deepEqual(fails.slice(0, 12), [], `${fails.length} pieces float or overhang`);
});

test('every tower style is checked: round, square ashlar, crenellated cyclopean, timber-topped (their tops seated)', () => {
  // the four styles alternate round the ring (great: square/round; stone: crenellated/timber); look for each one's top
  const seen = new Set();
  for (const type of ['stone_wall', 'great_wall']) {
    const { groups } = trace(planeWorld(17, 0.35), { type, radius: 110 });
    for (const gr of groups) {
      const bodies = gr.pieces.filter((p) => (p.kind === 'box' || p.kind === 'lathe') && pieceBottom(p) < gr.g - 0.5);
      const style = bodies.length === 2 ? 'gate' : type === 'great_wall' ? (bodies[0].kind === 'lathe' ? 'round' : 'square')
        : gr.pieces.some((p) => p.mat === 'planks') ? 'timber' : 'crenellated';
      const { checked, bad } = topProblems(gr);
      if (checked) seen.add(style);
      assert.deepEqual(bad, [], `${type} ${style}`);
    }
  }
  for (const s of ['round', 'square', 'crenellated', 'timber', 'gate']) assert.ok(seen.has(s), `${s} checked`);
});

test('bodies and every piece standing on the land reach the ground under their whole footprint (cross-slopes to 33°)', () => {
  const fails = [];
  for (const type of ['palisade', 'stone_wall', 'great_wall']) for (const deg of [17, 25, 33]) for (const phi of [0, 0.4, 0.785, 1.2]) {
    const world = planeWorld(deg, phi), { groups } = trace(world, { type, radius: 110 });
    for (const gr of groups) for (const p of gr.pieces) {
      if (p.kind === 'beam' || pieceBottom(p) > gr.g + 0.5) continue; // only what stands on (or in) the land
      const pts = p.kind === 'lathe' ? p.feet : p.bot;
      for (const q of pts) {
        const over = q[1] - heightAt(world, q[0], q[2]);
        if (over > 0.15) { fails.push(`${type} ${deg}° phi ${phi}: ${p.kind} ${p.mat} at bearing ${gr.a.toFixed(2)} hangs ${over.toFixed(2)} m above the ground`); break; }
      }
    }
  }
  assert.deepEqual(fails.slice(0, 12), [], `${fails.length} feet in the air`);
});

test('on a sloping stretch the parapet merlons, the kerb and the string course follow the wall-walk', () => {
  const fails = [];
  for (const type of ['stone_wall', 'great_wall']) for (const deg of [17, 25]) {
    const world = planeWorld(deg, 0.7), S = SPEC[type], R = 110, hw = S.th / 2, { loose } = trace(world, { type, radius: R });
    // the walk at a point: the wall top S.h above the ground under the ring centreline at that bearing (stations 5 m
    // apart follow this to within a few cm on a plane)
    const walk = (x, z) => { const l = Math.hypot(x, z) || 1; return heightAt(world, (x / l) * R, (z / l) * R) + S.h; };
    let merlons = 0, kerbs = 0, strings = 0;
    for (const p of loose) {
      if (p.kind !== 'box' && p.kind !== 'beam') continue;
      let cx = 0, cz = 0; for (const q of p.bot) { cx += q[0] / p.bot.length; cz += q[2] / p.bot.length; }
      const off = Math.hypot(cx, cz) - R, base = Math.min(...p.bot.map((q) => q[1] - walk(q[0], q[2])));
      if (base < -3) continue; // not on the walk
      const hang = Math.max(...p.bot.map((q) => q[1] - walk(q[0], q[2])));
      if (off > hw) { // the string course: under the wall top, along its whole length
        strings++;
        const above = Math.max(...p.top.map((q) => q[1] - walk(q[0], q[2])));
        if (above > 0.05 || above < -0.6) fails.push(`${type} ${deg}°: string course top ${above.toFixed(2)} m from the wall top`);
      } else if (off < 0) { kerbs++; if (hang > 0.05) fails.push(`${type} ${deg}°: kerb end ${hang.toFixed(2)} m above the walk`); }
      else { merlons++; if (hang > 0.05) fails.push(`${type} ${deg}°: merlon end ${hang.toFixed(2)} m above the walk`); }
      if (off <= hw && base < -0.6 * (deg > 20 ? 2.2 : 1.6)) fails.push(`${type} ${deg}°: a parapet piece sunk ${(-base).toFixed(2)} m into the walk`);
    }
    assert.ok(merlons > 50, `${type}: merlons traced (${merlons})`);
    if (type === 'great_wall') assert.ok(kerbs > 50 && strings > 50, `great wall kerb (${kerbs}) and string course (${strings}) traced`);
  }
  assert.deepEqual(fails.slice(0, 12), [], `${fails.length} parapet pieces off the walk`);
});

test('a wall being built and a ruined wall: whatever towers stand keep their tops seated, nothing hangs', () => {
  for (const type of ['stone_wall', 'great_wall']) for (const st of [{ progress: 0.55 }, { progress: 1, ruin: true }]) {
    const world = planeWorld(17, 0.35), { groups } = trace(world, { type, radius: 110, ...st });
    for (const gr of groups) {
      assert.deepEqual(topProblems(gr).bad, [], `${type} ${JSON.stringify(st)}`);
      for (const p of gr.pieces) {
        if (p.kind === 'beam' || pieceBottom(p) > gr.g + 0.5) continue;
        for (const q of p.kind === 'lathe' ? p.feet : p.bot) assert.ok(q[1] - heightAt(world, q[0], q[2]) <= 0.15, `${type} ${JSON.stringify(st)}: a foot hangs`);
      }
    }
  }
});
