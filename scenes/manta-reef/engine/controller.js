import { attachExtras } from '../modules/extras/index.js';
import { warmFilm } from '../modules/fast/warm.js';

import { Engine } from './engine.js';
import { geoBegin, geoAttach } from '../modules/geolod/core/index.js';
import { measureByOmission } from '../engine/profiler.js';

export async function createController(canvas, options, build) {
  const t0 = performance.now();
  if (options.width > 0 && options.height > 0) {
    const dpr = options.dpr || 1;
    canvas.width = Math.max(1, Math.round(options.width * dpr));
    canvas.height = Math.max(1, Math.round(options.height * dpr));
  }
  build.prefetch?.(options);
  const engine = await Engine.create(canvas, options);
  geoBegin(engine, options);
  const scene = await build(engine, options);
  await engine.afterBuild?.(scene);
  const extrasApi = await attachExtras(engine, options);
  const geo = await geoAttach(engine, scene, options);
  extrasApi?.join();
  engine.duration = scene.duration;
  let time = 0;
  let playing = false;
  let override = null;
  let last = performance.now();
  let raf = 0;
  let fpsAcc = 0,
    fpsN = 0,
    fpsT = performance.now();
  let lastRendered = null,
    lastCall = 0;
  const getCamera = (t) => scene.camera(t);
  const wrap = (t) => ((t % scene.duration) + scene.duration) % scene.duration;
  const fovDeg = (f) => (f == null ? 50 : f < Math.PI ? (f * 180) / Math.PI : f);
  const countFrame = (now) => {
    if (lastCall > 0) {
      const dt = (now - lastCall) / 1000;
      if (dt > 0 && dt < 0.5) {
        fpsAcc += dt;
        fpsN++;
      }
      if (now - fpsT > 500 && fpsN > 0) {
        engine.stats.fps = fpsN / Math.max(fpsAcc, 1e-6);
        engine.stats.frameMs = (fpsAcc / fpsN) * 1000;
        fpsAcc = 0;
        fpsN = 0;
        fpsT = now;
      }
    }
    lastCall = now;
  };
  const temporal = !!scene.temporal;
  let measured = null;
  const extras = (from, to) => {
    for (const k in from) if (!(k in to) && k !== 'up') to[k] = from[k];
    return to;
  };
  const apply = () => {
    engine.time = time;
    engine.cameraIsOverride = !!override;
    engine.setCamera(override || getCamera(time));
  };
  const tick = (now) => {
    if (!playing) return;
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    time = (time + dt) % scene.duration;
    apply();
    geo?.tick(now, dt);
    engine.clodLive = true;
    engine.renderFrame(dt);
    engine.clodLive = false;
    geo?.after();
    lastRendered = time;
    countFrame(now);
    scene.onFrame?.(engine.stats, time);
    raf = requestAnimationFrame(tick);
  };
  const ctrl = {
    duration: scene.duration,
    setTime(t) {
      time = wrap(t);
      apply();
      if (options.renderOnSet) ctrl.renderFrame();
    },
    getTime() {
      return time;
    },
    setCamera(cam) {
      override = cam
        ? extras(cam, {
            position: [...cam.position],
            target: [...cam.target],
            fovY: fovDeg(cam.fovY),
            up: cam.up ? [...cam.up] : undefined,
          })
        : null;
      apply();
      if (options.renderOnSet) ctrl.renderFrame();
    },
    getCamera(t) {
      const c = getCamera(wrap(t));
      const o = { position: [...c.position], target: [...c.target], fovY: c.fovY };
      if (c.up) o.up = [...c.up];
      return extras(c, o);
    },
    play() {
      if (playing) return;
      playing = true;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    },
    pause() {
      playing = false;
      cancelAnimationFrame(raf);
    },
    isPlaying() {
      return playing;
    },
    renderFrame() {
      apply();
      let dt = 1 / 60;
      if (lastRendered !== null) {
        const d = wrap(time - lastRendered);
        if (d > 0 && d < 0.25) dt = d;
      }
      engine.renderFrame(dt);
      lastRendered = time;
      if (!playing) countFrame(performance.now());
    },
    settle(n = 16) {
      globalThis.finetex?.rest?.();
      ctrl.renderFrame();
      if (temporal) for (let i = 1; i < Math.min(Math.max(1, Number(n) || 16), 60); i++) ctrl.renderFrame();
    },
    resize(w, h, dpr = 1) {
      engine.resize(Math.round(w * dpr), Math.round(h * dpr));
    },
    stats() {
      const s = {
        fps: engine.stats.fps,
        frameMs: engine.stats.frameMs,
        loadMs: engine.stats.loadMs,
        cpuMs: engine.stats.cpuMs,
        ...(scene.stats?.() || {}),
      };
      if (engine.profiler) {
        const p = engine.profiler.passes;
        if (p) s.passes = p;
        s.cpu = { ...engine.profiler.cpu };
      }
      if (!s.passes && measured) s.passes = { ...measured.passes };
      return s;
    },
    async measurePasses(o = {}) {
      const was = playing,
        t0 = time;
      ctrl.pause();
      try {
        measured = await measureByOmission(
          engine,
          (t) => {
            time = t;
            apply();
            engine.renderFrame(1 / 60);
          },
          o,
        );
      } finally {
        time = t0;
        apply();
        lastRendered = null;
        if (was) ctrl.play();
      }
      return measured;
    },
    sceneInfo(t = time) {
      return scene.sceneInfo?.(wrap(t)) || {};
    },
    isValidCamera(cam, t = time) {
      return scene.isValidCamera ? scene.isValidCamera(cam, wrap(t)) : true;
    },
    debugDepth() {
      return engine.readDepth();
    },
    debugInfo() {
      return scene.debugInfo?.() || {};
    },
    dispose() {
      ctrl.pause();
      engine.dispose();
      scene.dispose?.();
    },
    engine,
  };
  geo?.wrap(ctrl);
  if (scene.debug) {
    ctrl.debug = scene.debug;
    ctrl.look = scene.debug.look;
    if (options.tune) globalThis.__mantaReef = ctrl;
  }
  await warmFilm(engine, scene.duration, (t) => {
    engine.time = t;
    engine.cameraIsOverride = false;
    engine.setCamera(getCamera(t));
  });
  apply();
  engine.renderFrame(1 / 60);
  engine.renderFrame(1 / 60);
  engine.frameIndex = 1;
  await engine.device.queue.onSubmittedWorkDone();
  await geo?.warm();
  engine.stats.loadMs = performance.now() - t0;
  if (!engine.profiler && options.profile === 'passes') {
    await ctrl.measurePasses({ rounds: 1 });
    engine.renderFrame(1 / 60);
    await engine.device.queue.onSubmittedWorkDone();
  }
  if (options.autoplay !== false && !options.capture) ctrl.play();
  return ctrl;
}
