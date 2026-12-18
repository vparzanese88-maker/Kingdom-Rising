// STRUCTURES — everything mortals build, and what the land offers them: buildings in every state (site, active,
// burning, ruin, blessed), ring walls and aqueducts draped on the terrain, roads, boats and sky-ships, resource nodes.
//
//   createStructures(game) → { update(rdt, simDt), getBuildingObject(id), stats(), dispose() }
//
// Draw-call budget: every finished building, ruin, boat and resource node is drawn through BatchedMesh pools, one per
// (material, shadow-casting, animated) — a few dozen calls for a whole capital — plus three road ribbons and the merged
// meshes of sites, ring walls and aqueducts. See src/render/structures/* for the kit, the models and the managers.
import * as THREE from 'three';
import { createMats } from './structures/mats.js';
import { createBuildings } from './structures/buildings.js';
import { createRoads } from './structures/roads.js';
import { createBoats, disposeBoatModels } from './structures/boats.js';
import { createNodes, disposeNodeModels } from './structures/nodes.js';
import { disposeModels } from './structures/models/index.js';
import { poolStats, disposePools, getShadowProxy, gatePoolShadows } from './structures/instancing.js';
import { createGroundRef } from './structures/groundRef.js';

export function createStructures(game) {
  const engine = game.engine;
  const root = new THREE.Group();
  root.name = 'structures';
  const parent = (engine.groups && engine.groups.structures) || engine.scene;
  if (parent) parent.add(root);

  const mats = createMats(engine);
  // the ground as it lay when the world was first seen: works over land the god tore away are hidden, not left hanging
  const ground = createGroundRef(game);
  const parts = {};
  const make = (name, fn) => { try { parts[name] = fn(); } catch (e) { console.error('[structures] ' + name + ' failed to start', e); parts[name] = null; } };
  make('buildings', () => createBuildings(game, engine, root, mats, ground));
  make('roads', () => createRoads(game, engine, root, ground));
  make('boats', () => createBoats(game, engine, root, mats, ground));
  make('nodes', () => createNodes(game, engine, root, mats));

  // per-cascade shadow culling (lighting.js calls cull before each cascade's shadow render, the engine restores after
  // the scene pass): the buildings' shadow proxy draws only what can shadow that cascade's part of the view, and the
  // ring walls, aqueducts and sites only when their bounds can
  const culler = {
    cull(lo, hi, cs) {
      const pr = getShadowProxy(root);
      const q = engine.quality ? engine.quality.name : 'medium';
      if (pr) {
        // detailed shadows only up close (the street view); the town seen from above casts from the distant models
        const p = engine.camera.position;
        pr.fineFirst = q !== 'low'; pr.fineDist = q === 'medium' ? 75 : q === 'high' ? 130 : 180;
        pr.camX = p.x; pr.camY = p.y; pr.camZ = p.z;
        // block hulls once a cascade texel spans this share of a hull cell (the hull is off by under a cell)
        pr.boxTexels = q === 'low' || q === 'medium' ? 0.3 : 1;
        pr.cull(cs);
      }
      // the walls and aqueducts skip the coarsest cascades, where their shadow is a texel or two wide ('low': only the
      // first cascade casts them, 'medium' the first two; and at 'low' not at all once that cascade's texel passes
      // 1.5 m, as when the whole island is in view: a 2-texel line for a tenth of the low triangle budget)
      if (parts.buildings && parts.buildings.shadowCull) parts.buildings.shadowCull(cs, q === 'low' ? 0 : q === 'medium' ? 1 : 99, q === 'low' ? 1.5 : Infinity);
      // the animated parts that cast from the material pools (crops, sails, flags …) by the same rule at 'low': a
      // texel or two of shadow for ~9 k triangles in the far cascade, which refreshes every third frame and so set the
      // low preset's frame-to-frame peak
      gatePoolShadows(root, !(q === 'low' && cs && (cs.i > 0 || cs.texel > 1.5)));
    },
    restore() {
      gatePoolShadows(root, true);
      const pr = getShadowProxy(root); if (pr) pr.restore();
      if (parts.buildings && parts.buildings.shadowRestore) parts.buildings.shadowRestore();
    },
  };
  (engine.shadowCullers || (engine.shadowCullers = [])).push(culler);

  let rt = 0, failed = 0;
  const each = (fn) => { for (const k in parts) { const p = parts[k]; if (p) { try { fn(p, k); } catch (e) { report(k, e); } } } };
  function report(name, e) { if (failed++ < 8) console.error('[structures] ' + name, e); }

  // ── events (the per-frame reconciliation does not depend on them; they only make reactions immediate) ──
  const offs = [];
  const on = (name, fn) => {
    const ev = game.events; if (!ev || !ev.on) return;
    const handler = (p) => { try { fn(p || {}); } catch (e) { report(name, e); } };
    const off = ev.on(name, handler);
    offs.push(typeof off === 'function' ? off : () => ev.off && ev.off(name, handler));
  };
  on('state:replaced', () => { ground.reset(); each((p) => p.clear && p.clear()); });
  on('world:heightChanged', (r) => {
    const rect = Number.isFinite(r.x0) ? r : { x0: -1e9, z0: -1e9, x1: 1e9, z1: 1e9 };
    each((p) => p.markTerrain && p.markTerrain(rect));
  });
  on('world:seaLevel', () => { each((p) => p.markTerrain && p.markTerrain({ x0: -1e9, z0: -1e9, x1: 1e9, z1: 1e9 })); });
  on('ui:selection', (s) => { if (parts.buildings) parts.buildings.select(s && s.kind === 'building' ? s.id : null); });

  function update(rdt, simDt) {
    const dt = Number.isFinite(rdt) && rdt > 0 ? Math.min(rdt, 0.25) : 0;
    rt += dt;
    const st = game.state; if (!st) return;
    ground.edited(); // takes the reference on the first frame of a world, before anything can tear it
    const env = engine.env || {};
    const night = Number.isFinite(env.night) ? env.night : 0;
    const t = st.time && Number.isFinite(st.time.t) ? st.time.t : rt;
    try { mats.update(night, rt); } catch (e) { report('mats', e); }
    if (parts.buildings) { try { parts.buildings.update(t, rt); } catch (e) { report('buildings', e); } }
    if (parts.roads) { try { parts.roads.update(dt); } catch (e) { report('roads', e); } }
    if (parts.boats) { try { parts.boats.update(rt); } catch (e) { report('boats', e); } }
    if (parts.nodes) { try { parts.nodes.update(dt, rt); } catch (e) { report('nodes', e); } }
  }

  return {
    update,
    /** Object3D at a building's base (userData {id,type,w,d,h,kind}); the real mesh group for sites, walls and aqueducts. */
    getBuildingObject(id) { try { return parts.buildings ? parts.buildings.getBuildingObject(id) : null; } catch { return null; } },
    /**
     * Live flames of the finished buildings (braziers, the great hearth, signal fires …; Kit.flame), for the fx module's
     * hearth fires: fills `out` with [x, y, z, size, kind, seed] per flame, at most `max`, nearest first when there are
     * more, those within reach(kind, size) metres of (cx, cy, cz). Returns the count.
     */
    fires(out, max, cx, cy, cz, reach) { try { return parts.buildings ? parts.buildings.fires(out, max, cx, cy, cz, reach) : 0; } catch (e) { report('fires', e); return 0; } },
    /** Counts for the debug overlay and perf tests. */
    stats() {
      const out = {}; each((p) => { if (p.stats) Object.assign(out, p.stats()); });
      const ps = poolStats(root); out.pooledDraws = ps.draws; out.pooledInstances = ps.instances; out.pooledVertices = ps.vertices;
      const pr = getShadowProxy(root); if (pr) { out.shadowCasters = pr.list.length; out.shadowDrawn = pr.stats.drawn; out.shadowFine = pr.stats.fine; }
      return out;
    },
    root,
    dispose() {
      for (const off of offs) { try { off(); } catch { /* already gone */ } }
      const ci = engine.shadowCullers ? engine.shadowCullers.indexOf(culler) : -1;
      if (ci >= 0) engine.shadowCullers.splice(ci, 1);
      each((p) => p.dispose && p.dispose());
      disposePools(root); disposeModels(); disposeBoatModels(); disposeNodeModels(); mats.dispose();
      if (root.parent) root.parent.remove(root);
    },
  };
}
