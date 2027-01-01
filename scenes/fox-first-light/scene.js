import './engine/wgsl_shake_boot.js';
import './ext/core.js';

import { Renderer } from './engine/renderer.js';
import { makeProbe } from './engine/probe.js';
import { restful } from './film/lod/rest.js';
import { deferPipelines, policy } from './engine/compile.js';
import { slimHook } from './engine/slim.js';
import { preload } from './engine/preload.js';
import { createPhysics } from './engine/physics.js';
import { applyTune } from './engine/tune.js';
import { CUT, SHOTS, shotIndex, TIMELINE, DURATION, sunDirection, baseHeight } from './world/layout.js';
import * as camera from './world/camera.js';
import { authoredCamera } from './world/camera.js';
import { resolveModules, STAGES, ADDED } from './modules/registry.js';
import { LOOK } from './world/look.js';
import { exOptions, exTune, exEarly, exStage, exCreate } from './ext/core.js';
import * as film from './film/core/host.js';

export const ENGINE_NAME = 'firstlight';

export async function mount(canvas, options = {}) {
  const t0 = performance.now();
  globalThis.__foxErrors = globalThis.__foxErrors || [];
  try {
    if (navigator.gpu)
      (Renderer.adapterP = navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })).catch(() => {});
  } catch {}
  if (options.preload !== false) preload();
  const filmOpts = await film.discover(options);
  const opts = {
    splatUndergrowth: true,
    autoplay: true,
    debug: false,
    capture: false,
    seed: 1,
    ...LOOK.options,
    ...exOptions(),
    ...filmOpts,
    ...options,
  };
  film.layoutOpts(opts);
  const r = await Renderer.create(canvas, opts);
  r.seed = opts.seed;
  if (opts.capture) {
    r.outFormat = 'rgba8unorm';
  }
  const world = {
    seed: opts.seed,
    terrain: { height: baseHeight },
    fox: null,
    motion: null,
    physics: null,
    timeline: TIMELINE,
    events: [],
  };
  const ctx = { renderer: r, device: r.device, world, options: opts, seed: opts.seed };
  world.physics = await createPhysics(ctx);
  r.sun.dir = sunDirection();
  const UNUSED_RE = /^(mbTile|mbNeigh|mbGather|flLut|flMeter|lodSkin|plume\.pw\.fszf|rfxOver|rockPlain|rockClay)/;
  policy.hold = (desc) => UNUSED_RE.test(desc?.label || '');
  const compiled = deferPipelines(r.device, true, opts.warmPipelines !== false);
  await exEarly(ctx);
  if (opts.slim !== false) slimHook();
  await film.early(ctx);
  for (const [name, load] of STAGES) r.stages[name] = await film.stage(name, () => exStage(name, load, r, ctx), r, ctx);
  const pp = r.stages.post?.params;
  if (pp) {
    if (LOOK.exposure != null) pp.exposure = LOOK.exposure;
    if (pp.grade) Object.assign(pp.grade, LOOK.grade, opts.grade || {});
  }
  await film.startWork(ctx);
  const loadTimes = {};
  const order = film.insert(await resolveModules(), ADDED);
  let gated = order.some((e) => e[0] === 'sky');
  for (const [name, load] of order) {
    const tm = performance.now();
    const C = await load(),
      A = world.physics.authored,
      kind = A?.kind(name, film.added(name) || ADDED.get(name));
    const m = kind ? await A.create(kind, name, () => C.create(ctx)) : await C.create(ctx);
    if (name === 'fox' && A) {
      A.bindBody();
      if (r.stages.post) camera.setCameraWorld?.(world);
    }
    if (name === 'fox') film.bindFox(ctx);
    loadTimes[name] = Math.round(performance.now() - tm);
    if (name === 'sky') gated = false;
    if (!gated) compiled.release();
    if (m) {
      m.name = m.name || name;
      r.addModule(m);
    }
  }
  {
    const tm = performance.now();
    await exCreate(ctx);
    loadTimes.ext = Math.round(performance.now() - tm);
    compiled.release();
  }
  await compiled();
  endTrim();
  film.finish(ctx);
  applyTune(r, world, film.unclaimed(LOOK.tune));
  applyTune(r, world, film.unclaimed(exTune()));
  applyTune(r, world, film.slotTune());
  applyTune(r, world, opts.tune);
  let W = canvas.clientWidth || canvas.width || 1280,
    H = canvas.clientHeight || canvas.height || 720;
  let dpr = opts.dpr || globalThis.devicePixelRatio || 1;
  if (opts.width) {
    W = opts.width;
    H = opts.height;
    dpr = opts.dpr || 1;
  }
  r.resize(W * dpr, H * dpr);
  await r.stages.post?.prepare?.();
  let capTex = null,
    capBuf = null;
  const ensureCap = () => {
    if (capTex && capTex.width === r.outW && capTex.height === r.outH) return;
    capTex?.destroy();
    capBuf?.destroy();
    capTex = r.device.createTexture({
      size: [r.outW, r.outH],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    const bpr = Math.ceil((r.outW * 4) / 256) * 256;
    capBuf = r.device.createBuffer({ size: bpr * r.outH, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  };
  const E = opts.fullClock ? { t0: 0, t1: DURATION } : CUT,
    trimmed = true,
    LEN = E.t1 - E.t0;
  let time = E.t0,
    playing = false,
    camOverride = null,
    last = performance.now(),
    raf = 0;
  let lastRenderedT = null,
    frameCount = 0;
  const cuts = SHOTS.length > 1;
  const fpsWin = [];
  let loadMs = 0,
    frames = 0;
  const DT = 1 / 60;
  const SEEK = 0.25;
  const onFrame = (t) => {
    const g = Math.round(t * 60) / 60;
    return Math.abs(g - t) < 1e-9 ? g : t;
  };
  const wrap = (t) =>
    trimmed
      ? onFrame(E.t0 + (t >= 0 && t < LEN ? t : ((t % LEN) + LEN) % LEN))
      : ((t % DURATION) + DURATION) % DURATION;
  const fovDeg = (v) => (v == null ? 40 : v < Math.PI ? (v * 180) / Math.PI : v);
  const camAt = (t) => {
    const c = camOverride || authoredCamera(t);
    const out = { position: c.position, target: c.target, fovY: (c.fovY * Math.PI) / 180, up: c.up };
    if (camOverride) {
      out.focusDist = c.focusDist;
      out.fStop = c.fStop;
    } else {
      out.filmFocus = c.focusDist;
      out.shotId = c.shotId;
      out.filmStop = c.fStop;
    }
    return out;
  };
  const isCut = (a, b) => {
    const dp = Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]);
    const fa = a.target.map((v, i) => v - a.position[i]),
      fb = b.target.map((v, i) => v - b.position[i]);
    const dd = (fa[0] * fb[0] + fa[1] * fb[1] + fa[2] * fb[2]) / (Math.hypot(...fa) * Math.hypot(...fb) || 1);
    const fr = Math.max(a.fovY, b.fovY) / Math.max(1e-3, Math.min(a.fovY, b.fovY));
    return dp > 1.0 || dd < 0.97 || fr > 1.25;
  };
  function renderOnce(t, dt, extra) {
    frames++;
    world.physics.sync(t);
    r.render(camAt(t), t, dt, extra);
  }
  function renderFrame() {
    if (opts.capture) {
      ensureCap();
      const cut = cuts && !camOverride && lastRenderedT !== null && shotIndex(time) !== shotIndex(lastRenderedT);
      const seq = !cut && lastRenderedT !== null && Math.abs(time - lastRenderedT - DT) < 1e-4;
      if (!seq) {
        r.resetHistory();
        const n = 12;
        r.frameIndex = Math.round(time / DT) - n;
        for (let i = n; i > 0; i--) {
          const tt = time - i * DT;
          if (trimmed || (cuts && !camOverride && shotIndex(time) > 0)) {
            renderOnce(Math.max(tt, E.t0, cuts && !camOverride ? SHOTS[shotIndex(time)].t0 : -Infinity), DT, {
              outView: capTex.createView(),
              jitterIdx: Math.round(time / DT) - i,
            });
            continue;
          }
          renderOnce(((tt % DURATION) + DURATION) % DURATION, DT, {
            outView: capTex.createView(),
            jitterIdx: Math.round(time / DT) - i,
          });
        }
      }
      renderOnce(time, DT, { outView: capTex.createView(), jitterIdx: Math.round(time / DT) });
      lastRenderedT = time;
      return;
    }
    const now = performance.now();
    let dt = DT;
    if (cuts && !camOverride && lastRenderedT !== null && shotIndex(time) !== shotIndex(lastRenderedT))
      r.resetHistory();
    if (lastRenderedT !== null && r.historyValid) {
      const d = time - lastRenderedT;
      if (d >= 0 && d <= SEEK) dt = d;
    }
    renderOnce(time, dt);
    lastRenderedT = time;
    frameCount++;
    fpsWin.push(now);
    while (fpsWin.length > 2 && now - fpsWin[0] > 1000) fpsWin.shift();
  }
  async function readPixels() {
    ensureCap();
    const bpr = Math.ceil((r.outW * 4) / 256) * 256;
    const enc = r.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: capTex }, { buffer: capBuf, bytesPerRow: bpr }, [r.outW, r.outH]);
    r.device.queue.submit([enc.finish()]);
    await capBuf.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(capBuf.getMappedRange());
    const out = new Uint8Array(r.outW * r.outH * 4);
    for (let y = 0; y < r.outH; y++) out.set(src.subarray(y * bpr, y * bpr + r.outW * 4), y * r.outW * 4);
    capBuf.unmap();
    return out;
  }
  let settleLeft = 0;
  function tick() {
    raf = 0;
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (playing) {
      time += dt;
      if (time >= E.t1) {
        time -= LEN;
        r.resetHistory();
      }
      renderFrame();
    } else if (opts.renderOnSet) {
      if (settleLeft > 0) {
        settleLeft--;
        renderFrame();
      }
    }
    schedule();
  }
  function schedule() {
    if (raf || opts.capture) return;
    if (playing || (opts.renderOnSet && settleLeft > 0)) raf = requestAnimationFrame(tick);
  }
  function changed() {
    if (!playing && opts.renderOnSet) {
      settleLeft = 16;
      schedule();
    }
  }
  const ctrl = {
    duration: LEN,
    sceneTime: (t) => (t == null ? time : onFrame(t + E.t0)),
    setTime(t) {
      const nt = wrap(t);
      if (nt === time) return;
      const d = nt - time;
      if (!opts.capture && (d < 0 || d > SEEK)) r.resetHistory();
      time = nt;
      changed();
    },
    getTime() {
      return time - E.t0;
    },
    setCamera(c) {
      const prev = camOverride || authoredCamera(time);
      let next = null;
      if (c) {
        next = {
          position: [...c.position],
          target: [...c.target],
          fovY: fovDeg(c.fovY),
          up: c.up ? [...c.up] : undefined,
        };
        const fd = c.focusDist ?? c.focusDistance;
        if (fd > 0) next.focusDist = fd;
        const fs = c.fStop ?? (c.aperture >= 0.7 ? c.aperture : undefined);
        if (fs > 0) next.fStop = fs;
      }
      const eff = next || authoredCamera(time);
      const same =
        !!next === !!camOverride &&
        eff.position.every((v, i) => v === prev.position[i]) &&
        eff.target.every((v, i) => v === prev.target[i]) &&
        eff.fovY === prev.fovY &&
        eff.focusDist === prev.focusDist &&
        eff.fStop === prev.fStop;
      camOverride = next;
      if (same) return;
      if (opts.capture) {
        r.resetHistory();
        lastRenderedT = null;
      } else if (isCut(prev, eff)) r.resetHistory();
      changed();
    },
    getCamera(t) {
      const c = authoredCamera(t == null ? time : onFrame(t + E.t0));
      const out = { position: [...c.position], target: [...c.target], fovY: c.fovY };
      if (c.focusDist) {
        out.focusDist = c.focusDist;
        out.focusDistance = c.focusDist;
      }
      if (c.fStop) out.fStop = c.fStop;
      return out;
    },
    play() {
      if (playing) return;
      playing = true;
      last = performance.now();
      schedule();
    },
    pause() {
      playing = false;
      if (raf && !opts.renderOnSet) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      changed();
    },
    renderFrame,
    settle(n = 16) {
      for (let i = 0; i < n; i++) renderFrame();
      return r.device.queue.onSubmittedWorkDone();
    },
    readPixels,
    resize(w, h, d = 1) {
      const pw = r.width,
        ph = r.height;
      r.resize(w * d, h * d);
      if (pw !== r.width || ph !== r.height) {
        lastRenderedT = null;
        changed();
      }
    },
    stats() {
      const n = fpsWin.length;
      const span = n > 1 ? (fpsWin[n - 1] - fpsWin[0]) / 1000 : 0;
      const fps = span > 0 ? (n - 1) / span : 0;
      return {
        fps,
        frameMs: fps ? 1000 / fps : 0,
        loadMs,
        frames,
        gpuMB: Math.round((r.gpuBytes || 0) / 1048576),
        gpuLimits: r.raisedLimits,
        moduleMs: loadTimes,
        physics: world.physics.mode,
      };
    },
    dispose() {
      playing = false;
      settleLeft = 0;
      cancelAnimationFrame(raf);
      raf = 0;
      r.dispose();
    },
    renderer: r,
    world,
    renderReference(spp = 64, shutter = 0) {
      ensureCap();
      const wrap = (t) => (trimmed ? Math.min(E.t1, Math.max(E.t0, t)) : ((t % DURATION) + DURATION) % DURATION);
      r.renderReference(camAt(time), time, spp, {
        outView: capTex.createView(),
        shutter,
        timeAt: (d) => wrap(time + d),
        camAt: (d) => camAt(camOverride ? time : wrap(time + d)),
      });
      lastRenderedT = null;
    },
    readTarget(which) {
      return r.readTarget(which);
    },
    getSceneState(tt) {
      const t = tt == null ? time : onFrame(tt + E.t0);
      const fox = world.fox?.evaluate?.(t);
      return { sunDir: [...r.sun.dir], camera: ctrl.getCamera(tt), fox: fox ? JSON.parse(JSON.stringify(fox)) : null };
    },
    tune(o) {
      const miss = applyTune(r, world, o);
      r.resetHistory();
      lastRenderedT = null;
      changed();
      return miss;
    },
    setDebug(o = {}) {
      Object.assign(r.settings, o);
      r.resetHistory();
      lastRenderedT = null;
      changed();
    },
    async gpuIdle() {
      await r.device.queue.onSubmittedWorkDone();
    },
  };
  restful(ctrl, r, world, opts, renderFrame, () => !!camOverride);
  ctrl.probe = makeProbe(ctrl, r, world, E);
  if (!opts.capture) {
    if (cuts && SHOTS.length > 1) {
      const savedT = time,
        savedFI = r.frameIndex;
      for (let i = 1; i < SHOTS.length; i++) {
        const st = Math.min(E.t1 - 0.05, Math.max(E.t0, SHOTS[i].t0 + 0.03));
        time = st;
        r.resetHistory();
        renderOnce(time, DT);
      }
      time = savedT;
      lastRenderedT = null;
      r.resetHistory();
      r.frameIndex = savedFI;
    }
    renderFrame();
    await r.device.queue.onSubmittedWorkDone();
  }
  loadMs = performance.now() - t0;
  if (!opts.capture) {
    playing = !!opts.autoplay;
    last = performance.now();
    if (!playing) changed();
    schedule();
  }
  return ctrl;
}

import { endTrim } from './modules/performance/snowtrim.js';
