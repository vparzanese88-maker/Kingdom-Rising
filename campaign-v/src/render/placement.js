// RENDER · the ghost of what the god is placing (Divine Plans): a translucent box the size and height of the building,
// its footprint outlined on the ground, green where it can stand and red where it cannot; the god's road drawn as a
// ribbon over the land from its first end to the cursor; a ring wall as a circle around the city; and the faint edge
// of the people's reach. Also a column of golden light where a work is raised by divine will.
//
//   const view = createPlacementView(game)      view.update(rdt)  (a system, after the controller)
// Reads game.controller.placement (src/game/placement.js) defensively; draws nothing when it is absent or idle.
// Also the roads the god has ordained that the builders have yet to pave (state.civ.will.roads), as faint gold ribbons.
// Listens: 'building:raised' {b} (the column of light).
import * as THREE from 'three';
import { heightAt } from '../sim/world.js';
import { BUILDING_BY_ID } from '../sim/data/buildings.js';

const OK = new THREE.Color(0x6fe58a), BAD = new THREE.Color(0xff5646), RAISE = new THREE.Color(0xffd773), REACH = new THREE.Color(0xe8c46a);
const LOOP_MAX = 512, RIB_MAX = 360;
const LIFT = 0.35;

export function createPlacementView(game) {
  const engine = game.engine;
  const parent = (engine && engine.groups && engine.groups.fx) || (engine && engine.scene);
  const root = new THREE.Group();
  root.name = 'placement';
  root.visible = false;
  if (parent) parent.add(root);

  const ground = (x, z) => {
    const st = game.state;
    if (!st || !st.world) return 0;
    try { return Math.max(heightAt(st.world, x, z), st.world.seaLevel); } catch { return 0; }
  };

  // the building: a translucent box with bright edges (the height hint)
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  boxGeo.translate(0, 0.5, 0);
  const boxMat = new THREE.MeshBasicMaterial({ color: OK, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  const box = new THREE.Mesh(boxGeo, boxMat);
  box.renderOrder = 30;
  const edgeMat = new THREE.LineBasicMaterial({ color: OK, transparent: true, opacity: 0.9, depthWrite: false });
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(boxGeo), edgeMat);
  edges.renderOrder = 31;
  box.add(edges);
  // the front of the building: a short arrow on the ground in front of its door
  const arrowGeo = new THREE.BufferGeometry();
  arrowGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 0, 0, 1.5], 3));
  const arrowMat = new THREE.MeshBasicMaterial({ color: OK, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
  const arrow = new THREE.Mesh(arrowGeo, arrowMat);
  arrow.renderOrder = 31;
  root.add(box, arrow);

  // a draped outline on the ground (footprint, ring wall)
  function makeLoop(color, opacity) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LOOP_MAX * 3), 3));
    g.setDrawRange(0, 0);
    const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    const l = new THREE.LineLoop(g, m);
    l.frustumCulled = false; l.renderOrder = 32;
    root.add(l);
    return l;
  }
  const outline = makeLoop(OK, 1);
  const outline2 = makeLoop(OK, 0.6);       // a second line a hair outside: reads thicker at a distance
  const reach = makeLoop(REACH, 0.35);

  function drapeRect(line, x, z, w, d, rot, grow) {
    const pos = line.geometry.attributes.position, a = pos.array;
    const c = Math.cos(rot), s = Math.sin(rot), hw = w / 2 + grow, hd = d / 2 + grow;
    const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    let n = 0;
    for (let k = 0; k < 4; k++) {
      const [u0, v0] = corners[k], [u1, v1] = corners[(k + 1) % 4];
      const len = Math.hypot(u1 - u0, v1 - v0), steps = Math.max(1, Math.min(60, Math.ceil(len / 1.5)));
      for (let i = 0; i < steps && n < LOOP_MAX; i++) {
        const t = i / steps, u = u0 + (u1 - u0) * t, v = v0 + (v1 - v0) * t;
        // local (u along +X, v along +Z) turned by rot, as three.js turns the model
        const wx = x + u * c + v * s, wz = z - u * s + v * c;
        a[n * 3] = wx; a[n * 3 + 1] = ground(wx, wz) + LIFT; a[n * 3 + 2] = wz; n++;
      }
    }
    pos.needsUpdate = true; line.geometry.setDrawRange(0, n); line.geometry.computeBoundingSphere();
    line.visible = true;
  }
  function drapeCircle(line, x, z, r) {
    const pos = line.geometry.attributes.position, a = pos.array;
    const n = Math.max(24, Math.min(LOOP_MAX, Math.ceil((Math.PI * 2 * r) / 4)));
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2, wx = x + Math.cos(t) * r, wz = z + Math.sin(t) * r;
      a[i * 3] = wx; a[i * 3 + 1] = ground(wx, wz) + LIFT + 0.2; a[i * 3 + 2] = wz;
    }
    pos.needsUpdate = true; line.geometry.setDrawRange(0, n); line.geometry.computeBoundingSphere();
    line.visible = true;
  }

  // the road: a ribbon over the land
  const ribGeo = new THREE.BufferGeometry();
  ribGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RIB_MAX * 2 * 3), 3));
  const idx = [];
  for (let i = 0; i < RIB_MAX - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  ribGeo.setIndex(idx);
  const ribMat = new THREE.MeshBasicMaterial({ color: OK, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide });
  const ribbon = new THREE.Mesh(ribGeo, ribMat);
  ribbon.frustumCulled = false; ribbon.renderOrder = 30;
  root.add(ribbon);
  function drapeRoad(ax, az, bx, bz, width) {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.5) { ribbon.visible = false; return; }
    const a = ribGeo.attributes.position.array;
    const n = Math.max(2, Math.min(RIB_MAX, Math.ceil(len / 2) + 1));
    const px = -(bz - az) / len * width / 2, pz = (bx - ax) / len * width / 2;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), cx = ax + (bx - ax) * t, cz = az + (bz - az) * t;
      const lx = cx + px, lz = cz + pz, rx = cx - px, rz = cz - pz;
      a[i * 6] = lx; a[i * 6 + 1] = ground(lx, lz) + LIFT; a[i * 6 + 2] = lz;
      a[i * 6 + 3] = rx; a[i * 6 + 4] = ground(rx, rz) + LIFT; a[i * 6 + 5] = rz;
    }
    ribGeo.attributes.position.needsUpdate = true;
    ribGeo.setDrawRange(0, (n - 1) * 6);
    ribGeo.computeBoundingSphere();
    ribbon.visible = true;
  }
  // roads the god has ordained and the builders have yet to finish: faint gold ribbons, always shown
  const PLAN_MAX = 8;
  const plans = [];
  for (let i = 0; i < PLAN_MAX; i++) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RIB_MAX * 2 * 3), 3));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: RAISE, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
    m.frustumCulled = false; m.renderOrder = 29; m.visible = false;
    if (parent) parent.add(m);
    plans.push(m);
  }
  let planSig = '';
  function drapeOnto(mesh, ax, az, bx, bz, width) {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.5) { mesh.visible = false; return; }
    const g = mesh.geometry, a = g.attributes.position.array;
    const n = Math.max(2, Math.min(RIB_MAX, Math.ceil(len / 2) + 1));
    const px = -(bz - az) / len * width / 2, pz = (bx - ax) / len * width / 2;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), cx = ax + (bx - ax) * t, cz = az + (bz - az) * t;
      const lx = cx + px, lz = cz + pz, rx = cx - px, rz = cz - pz;
      a[i * 6] = lx; a[i * 6 + 1] = ground(lx, lz) + LIFT; a[i * 6 + 2] = lz;
      a[i * 6 + 3] = rx; a[i * 6 + 4] = ground(rx, rz) + LIFT; a[i * 6 + 5] = rz;
    }
    g.attributes.position.needsUpdate = true; g.setDrawRange(0, (n - 1) * 6); g.computeBoundingSphere();
    mesh.visible = true;
  }
  function updatePlans() {
    const st = game.state, w = st && st.civ && st.civ.will;
    const list = w && Array.isArray(w.roads) && !w.leave && game.mode === 'play' ? w.roads : [];
    const sig = list.map((r) => `${r.id}:${Math.floor(r.done)}`).join('|') + (st ? st.world.heightVersion : '');
    if (sig === planSig) return;
    planSig = sig;
    for (let i = 0; i < PLAN_MAX; i++) {
      const r = list[i];
      if (!r) { plans[i].visible = false; continue; }
      // only what is still to be laid: from the paved part's end to the far end
      const f = r.len > 0 ? Math.min(1, r.done / r.len) : 0;
      drapeOnto(plans[i], r.ax + (r.bx - r.ax) * f, r.az + (r.bz - r.az) * f, r.bx, r.bz, 5);
    }
  }

  // the snap marker: a small ring at the cursor's end of the road
  const dotGeo = new THREE.RingGeometry(1.6, 2.4, 24);
  dotGeo.rotateX(-Math.PI / 2);
  const dotMat = new THREE.MeshBasicMaterial({ color: OK, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
  const dotA = new THREE.Mesh(dotGeo, dotMat), dotB = new THREE.Mesh(dotGeo, dotMat);
  dotA.renderOrder = dotB.renderOrder = 33;
  root.add(dotA, dotB);

  // columns of light where works were raised
  const colGeo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
  colGeo.translate(0, 0.5, 0);
  const columns = [];
  function raiseColumn(b) {
    if (!parent || !b) return;
    const def = BUILDING_BY_ID[b.type] || { w: 8, d: 8, h: 6 };
    const r = def.shape === 'ring' ? 14 : Math.max(4, 0.55 * Math.hypot(def.w || 8, def.d || 8));
    const mat = new THREE.MeshBasicMaterial({ color: RAISE, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const m = new THREE.Mesh(colGeo, mat);
    m.position.set(b.x, ground(b.x, b.z) - 1, b.z);
    m.scale.set(r, 90, r);
    m.renderOrder = 34;
    root.parent ? root.parent.add(m) : parent.add(m);
    columns.push({ m, t: 0, r });
    if (columns.length > 12) { const old = columns.shift(); old.m.removeFromParent(); old.m.material.dispose(); }
  }
  if (game.events) game.events.on('state:replaced', () => { planSig = '#'; for (const c of columns.splice(0)) { c.m.removeFromParent(); c.m.material.dispose(); } });
  if (game.events) game.events.on('building:raised', (p) => { try { raiseColumn(p && p.b); } catch (e) { /* a missing world just shows nothing */ } });

  let seen = -1, pulse = 0;
  function colour(c) {
    boxMat.color.copy(c); edgeMat.color.copy(c); arrowMat.color.copy(c);
    outline.material.color.copy(c); outline2.material.color.copy(c); ribMat.color.copy(c); dotMat.color.copy(c);
  }

  function update(rdt) {
    // the columns of light: flare, then fade and thin
    for (let i = columns.length - 1; i >= 0; i--) {
      const c = columns[i];
      c.t += rdt;
      const k = c.t / 2.6;
      if (k >= 1) { c.m.removeFromParent(); c.m.material.dispose(); columns.splice(i, 1); continue; }
      c.m.material.opacity = (k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88) * 0.55;
      const s = c.r * (1 - 0.6 * k);
      c.m.scale.set(s, 90 + 60 * k, s);
    }
    try { updatePlans(); } catch (e) { /* no world yet */ }
    const ctl = game.controller, P = ctl && ctl.placement;
    const on = !!(P && P.active && game.mode === 'play' && game.state);
    if (!on) { root.visible = false; seen = -1; return; }
    root.visible = true;
    pulse += rdt;
    const glow = 0.85 + 0.15 * Math.sin(pulse * 5);
    boxMat.opacity = (P.ok ? 0.2 : 0.26) * glow;
    // the people's reach, always shown while the hand is out
    const st = game.state, c0 = st.civ && st.civ.center;
    if (P.seq === seen) return;
    seen = P.seq;
    const api = game.sim && game.sim.api;
    const R = api && api.buildReach ? api.buildReach() : 0;
    if (c0 && R > 0) drapeCircle(reach, c0.x, c0.z, R); else reach.visible = false;
    if (!P.valid) { arrow.visible = box.visible = outline.visible = outline2.visible = ribbon.visible = dotA.visible = dotB.visible = false; return; }
    colour(P.ok ? (P.raise ? RAISE : OK) : BAD);
    if (P.kind === 'road') {
      box.visible = outline.visible = outline2.visible = arrow.visible = false;
      dotB.visible = true; dotB.position.set(P.x, ground(P.x, P.z) + LIFT + 0.1, P.z);
      if (P.road) {
        dotA.visible = true; dotA.position.set(P.road.ax, ground(P.road.ax, P.road.az) + LIFT + 0.1, P.road.az);
        drapeRoad(P.road.ax, P.road.az, Number.isFinite(P.bx) && P.len ? P.bx : P.x, Number.isFinite(P.bz) && P.len ? P.bz : P.z, 6);
      } else { dotA.visible = false; ribbon.visible = false; }
      return;
    }
    ribbon.visible = dotA.visible = dotB.visible = false;
    if (P.ring) {
      box.visible = outline2.visible = arrow.visible = false;
      drapeCircle(outline, P.x, P.z, P.ring);
      return;
    }
    const y = ground(P.x, P.z);
    box.visible = true;
    box.position.set(P.x, y - 0.4, P.z);
    box.rotation.set(0, P.rot || 0, 0);
    box.scale.set(Math.max(1, P.w), Math.max(1.5, P.h || 4) + 0.4, Math.max(1, P.d));
    // the front (the door side) of the building: a little arrow on the ground before it
    const r = P.rot || 0, fx = Math.sin(r), fz = Math.cos(r), off = P.d / 2 + 1.2, ax = P.x + fx * off, az = P.z + fz * off, as = Math.max(1.2, Math.min(3, P.w / 5));
    arrow.visible = true;
    arrow.position.set(ax, ground(ax, az) + LIFT + 0.05, az);
    arrow.rotation.set(0, r, 0);
    arrow.scale.set(as, 1, as);
    drapeRect(outline, P.x, P.z, P.w, P.d, P.rot || 0, 0);
    drapeRect(outline2, P.x, P.z, P.w, P.d, P.rot || 0, 0.25);
  }

  return { update, root, plans };
}
