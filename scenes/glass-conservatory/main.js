import { begin as denseBegin, ready as denseReady } from './world/dense/index.js';
import { begin as fineBegin, install as fineInstall } from './world/fine/index.js';

import { createEngine, buildModules, makeController } from './engine/engine.js';
import { MODULES, setupEnvironment, startGeneration, afterLoad } from './world/index.js';
import { cameraAt, DURATION } from './world/camera.js';
import { DENSITY } from './world/air.js';
import { makeClearance } from './world/clearance.js';
import { startPreheat, fetchPlan, prepareLoad } from './engine/up/load/preheat.js';
import { cachesReady, cachesDone } from './engine/spd/load/cache-hooks.js';
import { warmSave, installSave } from './engine/spd/save/index.js';
import { foldWhile } from './engine/spd/mem/fold.js';
export { DURATION };

export async function mount(canvas, options = {}, boot = null) {
  const q = (() => {
    try {
      return new URLSearchParams(location.search);
    } catch {
      return new URLSearchParams();
    }
  })();
  const opts = { ...options, tune: {} };
  for (const [k, v] of q) if (k.startsWith('t.') && !k.startsWith('t.fast')) opts.tune[k.slice(2)] = isNaN(+v) ? v : +v;
  const plain = !Object.keys(opts.tune).length && !options.debug && !options.capture;
  opts.renderer = {
    ...(options.renderer || {}),
    density: DENSITY,
    tune: opts.tune,
    ...(opts.tune.scale ? { scale: opts.tune.scale } : {}),
    ...(opts.tune.pre === 0 ? { prepass: false } : {}),
  };
  const engine = await createEngine(canvas, opts, boot ? await boot.ready : null).catch((e) => {
    boot?.abort();
    throw e;
  });
  const mark = (n) => {
    boot?.mark(n);
    globalThis.__fastRec?.mark(n);
  };
  try {
    const r = engine.renderer;
    r.resize(
      Math.round((options.width || canvas.clientWidth || 1280) * (options.dpr || 1)),
      Math.round((options.height || canvas.clientHeight || 720) * (options.dpr || 1)),
    );
    engine.genOpts = { seed: engine.seed, draft: !!opts.tune.draft };
    for (const [k, v] of Object.entries(opts.tune)) if (k.startsWith('gen.')) engine.genOpts[k.slice(4)] = v;
    if (opts.tune.only) engine.only = String(opts.tune.only).split(',');
    startGeneration(engine);
    engine.planJob = fetchPlan();
    await cachesReady(engine);
    mark('caches');
    await setupEnvironment(engine, r);
    denseBegin(engine, r);
    fineBegin(engine, r);
    mark('env');
    await prepareLoad(engine);
    await buildModules(engine, MODULES, {
      preheat: () => {
        startPreheat(engine);
        warmSave(engine, r);
      },
    });
    mark('built');
    boot?.data?.needAll(true);
    await r.post.ready;
    await afterLoad(engine, r);
    await fineInstall(engine, r);
    mark('after');
    if (opts.tune.dbg) r.env.debugView = opts.tune.dbg;
    if (opts.tune.exp) r.env.exposure *= opts.tune.exp;
    if (opts.tune.gis) r.env.giStrength = opts.tune.gis;
    const ctrl = makeController(engine, { duration: DURATION, cameraAt, canvas });
    ctrl.device = engine.device;
    ctrl.clearance = makeClearance(r);
    ctrl.simState = engine.simState;
    ctrl.fence = () => engine.device.queue.onSubmittedWorkDone();
    const dispose = ctrl.dispose;
    ctrl.dispose = () => {
      engine.workers.forEach((w) => w.terminate());
      dispose();
    };
    ctrl.setTime(0);
    ctrl.renderFrame();
    const wait = plain && r.gs ? foldWhile(engine, r) : (p) => p;
    await wait(ctrl.fence());
    mark('first');
    await wait(installSave(engine, r, cameraAt, DURATION, ctrl));
    mark('save');
    if (r.broker?.bindRest) {
      await r.broker.bindRest();
      r.broker.bindRest = null;
    }
    if (!options.capture) {
      ctrl.resetHistory('init');
      for (let i = 0; i < 12; i++) {
        ctrl.renderFrame();
        await wait(ctrl.fence());
      }
    }
    wait.stop?.();
    ctrl.resetHistory('init');
    await denseReady(engine, r, ctrl);
    engine.loadMs = performance.now() - engine.t0;
    cachesDone(engine);
    mark('done');
    boot?.end();
    r.broker?.shaders?.release();
    engine.boot = boot;
    if (options.autoplay !== false && !options.capture) ctrl.play();
    return ctrl;
  } catch (e) {
    boot?.end();
    cachesDone(engine);
    engine.workers?.forEach((w) => w.terminate());
    engine.device.destroy();
    throw e instanceof Error ? e : new Error(String(e));
  }
}
