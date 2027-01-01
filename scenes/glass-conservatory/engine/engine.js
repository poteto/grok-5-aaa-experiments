import { createDevice } from './gpu.js';
import { Renderer } from './renderer.js';
import { makeRng, hashString } from './math.js';
import { PipelineBroker } from './pipeline-broker.js';

export async function createEngine(canvas, options = {}, boot = null) {
  const t0 = boot ? boot.t0 : performance.now();
  const { device, adapter, features } = boot || (await createDevice());
  const broker = boot
    ? boot.broker
    : options.renderer?.pipelineBroker === false
      ? null
      : new PipelineBroker(device, {
          debug: globalThis.BROKER_DEBUG,
          sideDevice: options.renderer?.sideWarm === false ? null : () => createDevice(true),
        });
  const renderer = new Renderer(device, canvas, options.renderer || {});
  renderer.broker = broker;
  const seed = options.seed ?? 1;
  const engine = {
    device,
    adapter,
    features,
    renderer,
    seed,
    options,
    modules: [],
    updaters: [],
    time: 0,
    loadMs: 0,
    rng: (name) => makeRng((seed * 7919) ^ hashString(String(name))),
    get env() {
      return renderer.env;
    },
    addObject: (o) => renderer.addObject(o),
    updateInstances: (o, a, c) => renderer.updateInstances(o, a, c),
    onUpdate: (fn) => engine.updaters.push(fn),
    addFeature: (f) => {
      renderer.features.push(f);
      f.init?.(renderer);
      if (renderer.w) f.resize?.(renderer.w, renderer.h);
      return f;
    },
    progress: options.onProgress || (() => {}),
  };
  engine.t0 = t0;
  return engine;
}

export async function buildModules(engine, modules, ctxExtra = {}) {
  try {
    await build(engine, modules, ctxExtra);
  } catch (e) {
    engine.renderer.broker?.stop();
    throw e;
  }
}
async function build(engine, modules, ctxExtra) {
  const ctx = {
    engine,
    device: engine.device,
    renderer: engine.renderer,
    rng: engine.rng,
    quality: engine.options.quality || 'high',
    ...ctxExtra,
  };
  let k = 0;
  engine.renderer.beginLoading();
  engine.loadLog = engine.loadLog || [];
  const names = modules.map((m) => m.name),
    tp = performance.now();
  for (const m of modules) if (m.setup) await m.setup(ctx);
  ctxExtra.preheat?.(ctx, names);
  engine.renderer.broker?.release();
  if (ctxExtra.preheat) engine.loadLog.push(`preheat: ${(performance.now() - tp).toFixed(0)} ms`);
  for (const m of modules) {
    const tm = performance.now();
    engine.renderer.building = m.name;
    const res = await m.build(ctx);
    if (res) {
      for (const o of res.objects || []) {
        const ob = engine.addObject(o);
        if (ob) {
          ob.module = m.name;
          if (res.onAdded) res.onAdded(ob, o);
        }
      }
      if (res.update) engine.onUpdate(res.update);
      engine.modules.push({ name: m.name, res });
      engine.renderer.startPipelines(m.name);
      engine.onModuleBuilt?.(m.name);
    }
    if (!res) engine.renderer.startPipelines(m.name);
    engine.renderer.building = null;
    engine.progress(++k / modules.length, m.name);
    engine.loadLog = engine.loadLog || [];
    engine.loadLog.push(`${m.name}: ${(performance.now() - tm).toFixed(0)} ms`);
    if (engine.options.onProgress) await new Promise((r) => setTimeout(r, 0));
    else if (engine.renderer.broker) await yieldNow();
  }
  const fin = engine.modules
    .filter((m) => m.res.finalize)
    .sort((a, b) => (a.res.finalizeOrder || 0) - (b.res.finalizeOrder || 0));
  engine.onModuleBuilt = null;
  let guestMs = 0;
  const run = async (m, during) => {
    const tm = performance.now(),
      g0 = guestMs;
    await m.res.finalize(ctx, during);
    const ms = performance.now() - tm - (guestMs - g0);
    engine.loadLog.push(`${m.name}.finalize: ${ms.toFixed(0)} ms`);
    return ms;
  };
  const host = fin.find((m) => m.res.hostsCpuWork);
  const guests = host ? fin.filter((m) => m.res.cpuOnly && fin.indexOf(m) < fin.indexOf(host)) : [];
  const runGuests = async () => {
    while (guests.length) {
      const ms = await run(guests.shift());
      guestMs += ms;
    }
  };
  globalThis.fastMark?.('fin');
  engine.renderer.broker?.fastNeed?.();
  if (engine.fastSync) await engine.fastSync();
  if (engine.renderer.broker?.lateDone && !engine.bakes?.expect('gi')) {
    const t = performance.now();
    await engine.renderer.broker.lateDone();
    engine.loadLog.push('images.wait: ' + (performance.now() - t).toFixed(0) + ' ms');
  }
  engine.renderer.broker?.hurryAll?.();
  for (const m of fin) {
    if (guests.includes(m)) continue;
    if (!m.res.noMaterialDraw) {
      await runGuests();
      await waitPipelines(engine);
    }
    await run(m, m === host && guests.length ? runGuests : undefined);
    if (m === host) await runGuests();
  }
  await waitPipelines(engine);
  for (const m of fin) if (!Object.isFrozen(m.res)) m.res.finalize = null;
}

const yieldNow = () =>
  new Promise((r) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => {
      c.port1.close();
      r();
    };
    c.port2.postMessage(0);
  });
async function waitPipelines(engine) {
  const L = engine.renderer.pipeLoader;
  if (!L.on) {
    await engine.renderer.broker?.finish();
    return;
  }
  const t = performance.now();
  const B = engine.renderer.broker;
  B?.release();
  B?.hurryAll?.();
  if (B?.lateDone) {
    await B.lateDone();
    engine.loadLog.push('images.wait: ' + (performance.now() - t).toFixed(0) + ' ms');
  }
  await L.flush();
  L.finish();
  await B?.finish();
  engine.loadLog.push(`pipelines.wait: ${(performance.now() - t).toFixed(0)} ms`);
}

export const SEEK_THRESHOLD = 0.25;
const CUT_DIST = 1.5;
const CUT_COS = Math.cos((35 * Math.PI) / 180);
const CUT_FOV = 0.25;

function camFwd(c) {
  const d = [c.target[0] - c.position[0], c.target[1] - c.position[1], c.target[2] - c.position[2]];
  const l = Math.hypot(d[0], d[1], d[2]) || 1;
  return [d[0] / l, d[1] / l, d[2] / l];
}
export function isCameraCut(a, b) {
  if (a.shot !== undefined && b.shot !== undefined && a.shot !== b.shot) return true;
  if (
    Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]) > CUT_DIST
  )
    return true;
  const fa = camFwd(a),
    fb = camFwd(b);
  if (fa[0] * fb[0] + fa[1] * fb[1] + fa[2] * fb[2] < CUT_COS) return true;
  return Math.abs(a.fovY - b.fovY) / Math.max(a.fovY, 1e-3) > CUT_FOV;
}
function sameCamera(a, b) {
  for (let k = 0; k < 3; k++) if (a.position[k] !== b.position[k] || a.target[k] !== b.target[k]) return false;
  return a.fovY === b.fovY;
}

export function timelineDelta(a, b, duration) {
  let dt = b - a;
  if (dt < 0 && dt + duration <= SEEK_THRESHOLD) dt += duration;
  return dt;
}

export function makeController(engine, { duration, cameraAt, canvas }) {
  const r = engine.renderer;
  r.spdPath = cameraAt;
  const opts = engine.options || {};
  const capture = !!opts.capture;
  const renderOnSet = opts.renderOnSet !== false;
  let playing = false,
    raf = 0,
    last = 0,
    camOverride = null,
    t = 0;
  const fpsWin = [];
  let frameMs = 0;
  let prev = null;
  let pendingReset = 'init';
  let settling = false,
    warming = false;
  const wrap = (nt) => (nt >= 0 && nt < duration ? nt : ((nt % duration) + duration) % duration);
  const hasTemporal = () => true;
  void r;
  const resolveCam = (tt) => {
    const base = cameraAt(tt);
    if (!camOverride) return base;
    const cam = { ...base, ...camOverride };
    if (camOverride.fovY == null) cam.fovY = base.fovY;
    if (camOverride.focusDistance == null)
      cam.focusDistance = Math.hypot(...cam.position.map((v, k) => v - cam.target[k]));
    if (camOverride.fStop == null) cam.fStop = Math.max(base.fStop || 4, 5.6);
    return engine.freeCamera && !sameCamera(base, cam) ? engine.freeCamera(cam, base, camOverride) : cam;
  };
  const T = r.temporal;
  function drawFrame(tt, cam) {
    for (const u of engine.updaters) u(tt, engine);
    let reason = pendingReset,
      dt = 0;
    if (!reason && prev) {
      dt = timelineDelta(prev.t, tt, duration);
      if (dt < -1e-6 || dt > SEEK_THRESHOLD) reason = 'seek';
      else if (isCameraCut(prev.cam, cam)) reason = 'cut';
    } else if (!reason) reason = 'init';
    if (reason) {
      T.reset = true;
      T.reason = reason;
      T.frames = 0;
      T.dt = 0;
      T.still = false;
      T.prevViewProj = null;
      T.prevCam = null;
      T.prevTime = tt;
      T.resets++;
      for (const f of r.features) f.resetHistory?.(reason, r);
    } else {
      T.reset = false;
      T.reason = null;
      T.dt = Math.max(0, dt);
      T.still = dt === 0 && sameCamera(prev.cam, cam);
      T.prevViewProj = prev.viewProj;
      T.prevCam = prev.cam;
      T.prevTime = prev.t;
    }
    T.capture = capture;
    T.warming = warming;
    T.accumulating = hasTemporal();
    pendingReset = null;
    r.render(cam, tt);
    T.frames++;
    prev = {
      t: tt,
      cam: { position: [...cam.position], target: [...cam.target], fovY: cam.fovY, shot: cam.shot },
      viewProj: r.viewProj.slice(),
    };
  }
  function captureWarmup() {
    const n = r.captureWarmupFrames ?? 16;
    const step = 1 / 60;
    warming = true;
    const now = resolveCam(t),
      cs = now.shot;
    const camFor = sameCamera(now, cameraAt(t)) ? (wt) => (wt === t ? now : cameraAt(wt)) : resolveCam;
    for (let k = n; k >= 1; k--) {
      let wt = t - k * step;
      if (wt < 0 || camFor(wt).shot !== cs) wt = t;
      drawFrame(wt, camFor(wt));
    }
    warming = false;
  }
  const ctrl = {
    duration,
    setTime(nt) {
      if (!Number.isFinite(nt)) return;
      t = wrap(nt);
      engine.time = t;
    },
    getTime() {
      return t;
    },
    setCamera(c) {
      if (!c) {
        camOverride = null;
        return;
      }
      camOverride = { ...c, position: [...c.position], target: [...c.target] };
      if (c.fovY != null && c.fovY >= Math.PI) camOverride.fovY = (c.fovY * Math.PI) / 180;
    },
    getCamera(nt) {
      const c = cameraAt(wrap(Number.isFinite(nt) ? nt : t));
      return { ...c, position: [...c.position], target: [...c.target], fovY: c.fovY };
    },
    play() {
      if (playing) return;
      playing = true;
      last = performance.now();
      const tick = (now) => {
        if (!playing) return;
        engine.frameStamp = now;
        const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
        last = now;
        ctrl.setTime(t + dt);
        ctrl.renderFrame();
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    },
    pause() {
      playing = false;
      cancelAnimationFrame(raf);
    },
    renderFrame() {
      const st = performance.now();
      const cam = resolveCam(t);
      if (capture && hasTemporal()) {
        let needWarm = !!pendingReset || !prev;
        if (!needWarm) {
          const dt = timelineDelta(prev.t, t, duration);
          needWarm = dt < -1e-6 || dt > SEEK_THRESHOLD || isCameraCut(prev.cam, cam) || (opts.captureStrict && dt > 0);
        }
        if (needWarm) {
          pendingReset = pendingReset || 'seek';
          captureWarmup();
        }
      }
      drawFrame(t, cam);
      frameMs = performance.now() - st;
      if (!settling) {
        const now = performance.now();
        fpsWin.push(now);
        while (fpsWin.length > 2 && now - fpsWin[0] > 1000) fpsWin.shift();
      }
    },
    settle(n = 16) {
      const cam = resolveCam(t);
      const fresh = prev && !pendingReset && prev.t === t && sameCamera(prev.cam, cam);
      if (!hasTemporal()) {
        if (!fresh) ctrl.renderFrame();
        return;
      }
      settling = true;
      try {
        for (let k = 0; k < n; k++) ctrl.renderFrame();
      } finally {
        settling = false;
      }
    },
    resetHistory(reason = 'seek') {
      pendingReset = reason;
    },
    resize(w, h, dpr = 1) {
      const pw = r.ow,
        ph = r.oh;
      r.resize(Math.round(w * dpr), Math.round(h * dpr));
      if (r.ow !== pw || r.oh !== ph) pendingReset = 'resize';
      if (renderOnSet) ctrl.renderFrame();
    },
    stats() {
      const n = fpsWin.length;
      const live = n > 1 && performance.now() - fpsWin[n - 1] < 1000;
      const fps = live ? (n - 1) / Math.max(1e-3, (fpsWin[n - 1] - fpsWin[0]) / 1000) : 0;
      return {
        fps: +fps.toFixed(1),
        frameMs: +frameMs.toFixed(2),
        loadMs: Math.round(engine.loadMs),
        ...r.stats,
        historyResets: T.resets,
        historyFrames: T.frames,
      };
    },
    dispose() {
      ctrl.pause();
      for (const m of engine.modules) m.res.dispose?.();
      for (const f of r.features) f.dispose?.();
      r.removeAll();
      engine.device.destroy();
    },
    engine,
  };
  return ctrl;
}
