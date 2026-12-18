// performance — a late city (Age of Wonders) is rendered at quality low and medium from a typical divine viewpoint.
// For each tier the scenario records, over a run of real frames: draw calls and triangles of the whole frame
// (renderer.info, shadows and post passes included) and of the scene pass alone (engine.stats), the average real
// frame time, the engine's CPU time per frame, and the average time of one sim.step at 8×.
// It fails only when a draw-call budget is exceeded by more than 2× (low 250, medium 450). Software WebGL on a
// shared machine makes frame times meaningless as pass / fail numbers; they are recorded for the report.
import { startPlay } from '../lib/play.mjs';

const BUDGET = { low: 250, medium: 450 };
const FRAMES = 30;

export default {
  name: 'performance',
  about: 'Draw calls, triangles, frame and sim-step times at low and medium in a late city; fails only past 2× the call budget.',
  exclusive: true,
  timeout: 1800000,
  async run(t) {
    const out = {};
    for (const tier of ['low', 'medium']) {
      t.quality = tier;
      await startPlay(t, { nostory: 1, quality: tier, time: 0.45 });
      const setup = await t.ev(() => {
        const g = window.__game;
        g.sim.debug.setAge(4);
        g.debugAdvance(30);
        const st = g.state;
        return { age: st.civ.age, buildings: st.buildings.filter((b) => b.civId === 0).length, people: st.people.filter((p) => p.alive).length, trees: st.world.trees ? st.world.trees.length : null, radius: st.civ.radius };
      });
      t.check(setup.age === 4, `${tier}: the city is in the Age of Wonders`, setup);
      const c = await t.ev(() => window.__e2e.civCenter());
      await t.ev(([x, z, r]) => { const g = window.__game; g.setSpeed(8); g.engine.cameraRig.flyTo({ x, z, dist: Math.max(300, Math.min(600, r * 2)), pitch: 0.65, yaw: 0.8 }, 0); }, [c.x, c.z, setup.radius || 150]);
      await t.page.mouse.move(640, 330);
      await t.frames(8); // shaders compiled, caches warm
      await t.ev(() => {
        const g = window.__game, eng = g.engine, info = eng.renderer.info;
        const P = window.__perf = { frames: [], calls: [], tris: [], sceneCalls: [], sceneTris: [], cpu: [], sim: [], last: performance.now() };
        const render = eng.render;
        eng.__origRender = render;
        eng.render = function (rdt, simDt) {
          const t0 = performance.now();
          const r = render.call(this, rdt, simDt);
          P.cpu.push(performance.now() - t0);
          P.calls.push(info.render.calls); P.tris.push(info.render.triangles);
          P.sceneCalls.push(eng.stats.drawCalls); P.sceneTris.push(eng.stats.triangles);
          const now = performance.now(); P.frames.push(now - P.last); P.last = now;
          return r;
        };
        const step = g.sim.step;
        g.sim.__origStep = step;
        g.sim.step = function (h) { const t0 = performance.now(); const r = step.call(this, h); P.sim.push(performance.now() - t0); return r; };
      });
      await t.frames(FRAMES, 900000);
      const m = await t.ev(() => {
        const g = window.__game, P = window.__perf;
        g.engine.render = g.engine.__origRender; g.sim.step = g.sim.__origStep;
        const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
        const max = (a) => (a.length ? Math.max(...a) : 0);
        const frames = P.frames.slice(1);
        return {
          frames: frames.length, calls: { avg: Math.round(avg(P.calls)), max: max(P.calls) }, triangles: { avg: Math.round(avg(P.tris)), max: max(P.tris) },
          sceneCalls: { avg: Math.round(avg(P.sceneCalls)), max: max(P.sceneCalls) }, sceneTriangles: { avg: Math.round(avg(P.sceneTris)) },
          frameMs: +avg(frames).toFixed(1), fps: +(1000 / Math.max(1, avg(frames))).toFixed(2), engineCpuMs: +avg(P.cpu).toFixed(1),
          simStepMs: +avg(P.sim).toFixed(3), simStepMaxMs: +max(P.sim).toFixed(2), simSteps: P.sim.length,
          programs: g.engine.stats.programs, geometries: g.engine.stats.geometries, textures: g.engine.stats.textures, quality: g.engine.quality || g.settings.get('quality'),
          heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
        };
      });
      out[tier] = { ...m, city: setup };
      t.check(m.frames >= FRAMES - 2, `${tier}: ${FRAMES} frames were measured`, m.frames);
      t.check(m.calls.avg <= BUDGET[tier] * 2, `${tier}: draw calls per frame (${m.calls.avg} avg, ${m.calls.max} max) are within 2× the budget of ${BUDGET[tier]}`, m.calls);
      if (m.calls.avg > BUDGET[tier]) t.note(`${tier}: average draw calls ${m.calls.avg} exceed the budget of ${BUDGET[tier]} (not yet 2×)`);
      t.check(m.simSteps > 0, `${tier}: the simulation stepped during the measurement`, m.simSteps);
      t.note(`${tier}: ${m.calls.avg} calls (scene ${m.sceneCalls.avg}), ${(m.triangles.avg / 1000).toFixed(0)}k triangles, ${m.frameMs} ms/frame (software WebGL), engine CPU ${m.engineCpuMs} ms, sim step ${m.simStepMs} ms`);
      await t.ev(() => window.__game.setSpeed(1));
      await t.shot(`city-${tier}`);
    }
    t.data('performance', out);
    t.data('budgets', BUDGET);
  },
};
