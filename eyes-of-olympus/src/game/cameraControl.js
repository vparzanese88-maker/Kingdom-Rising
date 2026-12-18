// CAMERA CONTROL — turns input into motion of engine.cameraRig (see ARCHITECTURE §6). Owner: ui-core (controller).
// Conventions (the stub rig and the engine share them): rig.pan(dx, dz) in world metres; rig.rotate(dYaw, dPitch)
// in radians, larger pitch = looking more steeply down; rig.zoom(factor) multiplies the distance.
// The camera's own basis is read from engine.camera each frame, so panning is always screen-relative
// whatever yaw convention the rig uses.

const EDGE_PX = 6;

export function createCameraControl(game) {
  const right = { x: 1, z: 0 }, fwd = { x: 0, z: -1 };
  let zg = null;   // the wheel-zoom gesture in progress (see zoomAbout)

  /** Refresh the ground-plane basis (right, forward) from the live camera. */
  function updateBasis() {
    const cam = game.engine && game.engine.camera;
    const e = cam && cam.matrixWorld && cam.matrixWorld.elements;
    if (!e) return;
    const rx = e[0], rz = e[2], l = Math.hypot(rx, rz);
    if (l > 1e-4 && Number.isFinite(l)) { right.x = rx / l; right.z = rz / l; fwd.x = right.z; fwd.z = -right.x; }
  }

  /**
   * Zoom by `factor`, keeping the ground point under the cursor where it is on screen (zoom in: the view slides
   * toward the cursor; zoom out: away from it). Falls back to a plain zoom at the limits or without an anchor.
   * A run of wheel notches is one gesture: the anchor, and the focus and distance the gesture started from, are
   * kept for its whole length, so the result does not depend on how far the damped camera has got in between.
   */
  function zoomAbout(rig, factor, anchor, dist) {
    const lim = rig.limits || {};
    const minD = lim.MIN_DIST > 0 ? lim.MIN_DIST : 15, maxD = lim.MAX_DIST > 0 ? lim.MAX_DIST : 2500;
    const now = performance.now(), m = game.input.mouse, f = rig.focus;
    const fresh = !zg || now - zg.at > 450 || Math.abs(m.x - zg.mx) + Math.abs(m.y - zg.my) > 6 || !f;
    if (fresh) {
      const ok = anchor && f && Number.isFinite(anchor.x) && Number.isFinite(anchor.z) && Math.hypot(anchor.x - f.x, anchor.z - f.z) < dist * 4;
      zg = { at: now, mx: m.x, my: m.y, ax: ok ? anchor.x : NaN, az: ok ? anchor.z : NaN, fx: f ? f.x : 0, fz: f ? f.z : 0, d0: dist, want: dist, px: 0, pz: 0 };
    }
    zg.at = now;
    const next = Math.min(maxD, Math.max(minD, zg.want * factor));
    zg.want = next;
    rig.zoom(factor);
    if (!Number.isFinite(zg.ax)) return;
    // where the focus must be for the anchor to keep its place on screen at the new distance
    const k = next / zg.d0;
    const wantPx = (zg.ax - zg.fx) * (1 - k), wantPz = (zg.az - zg.fz) * (1 - k);
    const dx = wantPx - zg.px, dz = wantPz - zg.pz;
    if (Math.abs(dx) + Math.abs(dz) > 1e-3) { rig.pan(dx, dz); zg.px = wantPx; zg.pz = wantPz; }
  }

  /**
   * rdt: real seconds. mode: 'divine' (free camera) or 'form' (camera follows the animal body: no panning).
   * anchor: the ground point under the cursor ({x, z} | null) — the wheel zooms toward it.
   * Returns true while the player is dragging the view (the controller then leaves clicks alone).
   */
  function update(rdt, mode, anchor) {
    const rig = game.engine && game.engine.cameraRig;
    if (!rig) return false;
    updateBasis();
    const input = game.input, m = input.mouse, S = game.settings;
    const speed = S.get('cameraSpeed') || 1;
    const dist = Number.isFinite(rig.dist) && rig.dist > 0 ? rig.dist : 400;
    let dragging = false;
    try {
      if (mode === 'divine') {
        let ax = input.axis('panX'), az = input.axis('panZ');
        if (S.get('edgePan') && m.inside && !m.buttons && document.hasFocus() && !(game.ui && game.ui.isPointerOverUI && game.ui.isPointerOverUI())) {
          if (m.x <= EDGE_PX) ax -= 1; else if (m.x >= window.innerWidth - 1 - EDGE_PX) ax += 1;
          if (m.y <= EDGE_PX) az += 1; else if (m.y >= window.innerHeight - 1 - EDGE_PX) az -= 1;
        }
        if (ax || az) {
          const step = Math.max(12, dist) * 1.05 * speed * rdt;
          rig.pan((right.x * ax + fwd.x * az) * step, (right.z * ax + fwd.z * az) * step);
        }
        // middle-drag: grab the ground and slide it
        if ((m.buttons & 4) && (m.dx || m.dy)) {
          const mpp = (dist * 0.95) / Math.max(200, window.innerHeight); // metres per pixel at the focus (50° lens)
          rig.pan((-right.x * m.dx + fwd.x * m.dy * 1.3) * mpp, (-right.z * m.dx + fwd.z * m.dy * 1.3) * mpp);
          dragging = true;
        }
      }
      // keys / right stick: turn and tilt
      const rot = input.axis('rotate'), tilt = input.axis('tilt');
      if ((rot && mode === 'divine') || (mode === 'form' && input.pad && input.pad.rx) || tilt) {
        const r = mode === 'form' ? (input.pad ? input.pad.rx : 0) : rot; // Q/E are free for other uses in animal form
        rig.rotate(-r * 1.7 * speed * rdt, -tilt * 1.1 * speed * rdt);
      }
      // right-drag: orbit (grab the world and turn it)
      if ((m.buttons & 2) && (m.dx || m.dy)) { rig.rotate(-m.dx * 0.0055, -m.dy * 0.0042); dragging = dragging || m.dragged; }
      // zoom: wheel, keys, triggers
      if (m.wheel) {
        const factor = Math.exp(Math.max(-600, Math.min(600, m.wheel)) * 0.0011 * (S.get('invertZoom') ? -1 : 1));
        zoomAbout(rig, factor, mode === 'divine' && rig.mode === 'divine' ? anchor : null, dist);
      }
      const z = input.axis('zoom');
      if (z) rig.zoom(Math.exp(-z * 1.5 * rdt));
    } catch (e) {
      if (!update.warned) { update.warned = true; console.warn('[controller] camera rig call failed', e); }
    }
    return dragging;
  }
  update.warned = false;

  return { right, fwd, update, updateBasis };
}
