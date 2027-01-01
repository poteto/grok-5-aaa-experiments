import { normalizeCamera, exportCamera, makeView, halton, len, sub } from './math.js';
import { wrap, validateDescription, makeTimeline, History, CHANNELS } from './timeline.js';
import { Params, rng } from './params.js';
import { createWebGPU, Pipelines, runInChunks } from './gpu.js';

const isThenable = (x) => x && typeof x.then === 'function';
const now = () => performance.now();

export async function mountHost(canvas, options = {}, spec) {
  const t0 = spec.startedAt ?? now(),
    opts = { autoplay: true, debug: false, capture: false, seed: 1, ...(options || {}) };
  const D = spec.duration,
    unit = spec.fovUnit || 'deg',
    seed = opts.seed >>> 0;
  const meta = JSON.parse(
    JSON.stringify({
      cuts: [],
      depthKind: 'exact',
      ...(typeof spec.describe === 'function' ? spec.describe({ seed }) : spec.describe),
    }),
  );
  const authored = (t) => spec.camera(wrap(t, D)),
    subjectAt = (t) => {
      const s = spec.subject(wrap(t, D));
      return { position: Array.from(s.position).slice(0, 3), radius: s.radius };
    };
  const problems = validateDescription(meta, D, subjectAt);
  if (problems.length) throw new Error('Invalid scene description:\n' + problems.join('\n'));
  const timeline = makeTimeline({
    duration: D,
    cuts: meta.cuts,
    loop: meta.loop,
    beats: meta.beats,
    events: meta.events,
  });
  const errors = [],
    warnings = [],
    breakdown = { ...spec.breakdown },
    owned = [];
  const fail = (m) => {
    m = String(m?.message ?? m);
    if (errors.length < 100 && !errors.includes(m)) {
      errors.push(m);
      console.warn('[host] ' + m);
    }
  };
  const warn = (m) => {
    if (warnings.length < 200) warnings.push(m);
    if (opts.debug) console.warn('[host] ' + m);
  };
  const phase = async (name, f) => {
    const a = now();
    try {
      return await f();
    } finally {
      breakdown[name] = Math.round(now() - a);
    }
  };
  let dpr = +opts.dpr || 1,
    cssW = +opts.width,
    cssH = +opts.height;
  if (!(cssW > 0 && cssH > 0)) {
    if (canvas.clientWidth > 0 && canvas.clientHeight > 0) {
      cssW = canvas.clientWidth;
      cssH = canvas.clientHeight;
      dpr = +opts.dpr || Math.min(globalThis.devicePixelRatio || 1, 2);
    } else {
      cssW = canvas.width || 1280;
      cssH = canvas.height || 720;
      dpr = 1;
    }
  }
  const px = (v, s) => Math.max(1, Math.min(8192, Math.round(v * s)));
  let W = px(cssW, dpr),
    H = px(cssH, dpr);
  let applySize = null,
    gpu = null,
    eng = null,
    disposed = false,
    raf = 0;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    playing = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    const safe = (f) => {
      try {
        f();
      } catch (e) {
        fail(e);
      }
    };
    safe(() => eng?.dispose?.());
    for (const o of owned.reverse())
      safe(() =>
        typeof o === 'function' ? o() : o.dispose ? o.dispose() : o.terminate ? o.terminate() : o.destroy?.(),
      );
    ctx.pipelines?.dispose();
    safe(() => gpu?.dispose());
  };
  let playing = false,
    time = 0,
    override = null;
  const params = new Params(spec.params, { ...spec.savedParams, ...opts.params });
  const ctx = {
    canvas,
    options: opts,
    capture: !!opts.capture,
    debug: !!opts.debug,
    seed,
    duration: D,
    timeline,
    params,
    width: W,
    height: H,
    fovUnit: unit,
    meta,
    fail,
    warn,
    phase,
    camera: (t) => normalizeCamera(authored(t), unit),
    subject: subjectAt,
    rng: (salt = 0) => rng(seed, salt),
    own: (o) => {
      owned.push(o);
      return o;
    },
    workers: Math.max(1, (navigator.hardwareConcurrency || 4) >> 1),
  };
  try {
    if ((spec.api || 'webgpu') === 'webgpu') {
      gpu = await phase('device', () => createWebGPU(canvas, spec.gpu || {}, fail, ctx.capture));
      Object.assign(ctx, {
        adapter: gpu.adapter,
        device: gpu.device,
        format: gpu.format,
        memory: gpu.memory,
        features: gpu.features,
      });
      ctx.pipelines = new Pipelines(gpu.device, fail, {
        concurrency: 4,
        ...spec.pipelines,
        defer: !ctx.capture && spec.pipelines?.defer !== false && opts.deferPipelines !== false,
        checkLoops: !!(opts.debug || opts.checkLoops),
        onWarn: warn,
      });
      ctx.bake = (total, encode, o) => runInChunks(gpu.device, total, encode, o);
    }
    const setSize = () => {
      if (gpu || !spec.ownsCanvasSize) {
        canvas.width = W;
        canvas.height = H;
      }
    };
    setSize();
    gpu?.resize(W, H);
    applySize = setSize;
    eng = await phase('create', () => spec.create(ctx));
    if (!eng || typeof eng.render !== 'function')
      throw new Error('create(ctx) must return an object with render(frame)');
    if (!gpu && (typeof eng.gpuDone !== 'function' || typeof eng.readPixels !== 'function'))
      throw new Error("api 'none' needs gpuDone() and readPixels() on the engine");
    if (ctx.capture && typeof eng.readInspect !== 'function')
      throw new Error('capture mode needs readInspect(names) on the engine');
    if (gpu) {
      await phase('pipelines', () => ctx.pipelines.finishLoad());
      if (eng.loaded) await phase('loaded', () => eng.loaded());
      await ctx.pipelines.finishLoad();
    }
    eng.resize?.(W, H);
    if (errors.length) throw new Error(errors[0]);
  } catch (e) {
    dispose();
    throw e instanceof Error ? e : new Error(String(e));
  }
  const temporal = !!(eng.temporal ?? spec.temporal),
    nJitter = temporal ? (spec.jitter ?? 16) : 0;
  const stageSize = len(sub(meta.world.stage.max, meta.world.stage.min));
  const hist = new History(timeline, { stageSize, sceneCuts: spec.sceneCuts || [], ...spec.history });
  const proj = { near: Math.max(1e-4, stageSize * 1e-4), ...spec.projection };
  const gpuDone = async () => {
    await (eng.gpuDone ? eng.gpuDone() : gpu.done());
  };
  params.on((k, v, d) => {
    if (d.reset !== false) hist.force('param');
    eng.onParam?.(k, v);
  });
  const hooks = { pass: null, after: null };
  let last = null,
    frames = 0,
    busy = null,
    devView = null,
    inflight = 0,
    lastOverride = null;
  const st = { prev: 0, interval: 0, cpu: 0, gpu: 0, samples: new Float32Array(120) };
  const viewNow = () => {
    const c = override || normalizeCamera(authored(time), unit);
    if (!c) throw new Error(`camera(${time}) is invalid`);
    return makeView(c, W, H, { ...proj, ...(typeof spec.near === 'function' && { near: spec.near(c, time) }) });
  };
  function render(arg, present = true, settling = false) {
    if (disposed || gpu?.lost) return;
    if (busy) return busy.then(() => render(arg, present, settling));
    const a = now(),
      view = viewNow(),
      h = hist.step(time, view, !!override),
      shot = timeline.shot(time);
    const k = (h.accum % Math.max(1, nJitter)) + 1,
      step = typeof arg === 'number' && arg >= 0 && isFinite(arg) ? Math.min(arg, 0.25) : 1 / 60;
    const frame = {
      t: time,
      prevT: h.prevT,
      dt: h.dt,
      adaptDt: settling ? 1 / 20 : h.dt > 0 ? h.dt : step,
      continuous: h.continuous,
      historyValid: temporal && h.continuous,
      reset: h.reason,
      cut: h.cut,
      shot: shot.index,
      shotT: shot.local,
      accum: h.accum,
      index: frames,
      jitter: nJitter && h.accum > 0 ? [halton(k, 2) - 0.5, halton(k, 3) - 0.5] : [0, 0],
      view,
      prevView: h.prevView,
      override: !!override,
      still: h.continuous && h.dt === 0,
      settling,
      width: W,
      height: H,
      seed,
      capture: ctx.capture,
      debugView: devView,
      params: params.values,
      pass(name, fn, o) {
        return hooks.pass ? hooks.pass(frame, name, fn, o) : fn(frame.encoder);
      },
    };
    const used = override;
    gpu?.begin(frame);
    const finish = () => {
      gpu?.end(frame, present);
      eng.submitted?.(frame);
      last = frame;
      lastOverride = used;
      frames++;
      const b = now(),
        cpu = b - a;
      st.cpu = st.cpu ? st.cpu * 0.9 + cpu * 0.1 : cpu;
      if (st.prev && b - st.prev < 1000 && !settling) {
        const d = b - st.prev;
        st.interval = st.interval ? st.interval * 0.9 + d * 0.1 : d;
        st.samples[frames % 120] = d;
      }
      st.prev = b;
      if (gpu && inflight < 2 && present) {
        inflight++;
        gpu.done().then(
          () => {
            inflight--;
            const g = now() - a;
            st.gpu = st.gpu ? st.gpu * 0.9 + g * 0.1 : g;
          },
          () => inflight--,
        );
      }
      hooks.after?.(frame);
    };
    let r;
    frame.stamp = stamp;
    try {
      r = eng.render(frame);
    } catch (e) {
      hist.force('error');
      throw e;
    }
    if (!isThenable(r)) return finish();
    busy = Promise.resolve(r).then(
      () => {
        busy = null;
        if (!disposed) finish();
      },
      (e) => {
        busy = null;
        hist.force('error');
        throw e;
      },
    );
    return busy;
  }
  const stale = () => !last || last.t !== time || !!hist.forced || lastOverride !== override;
  async function settle(n = 16) {
    n = Math.max(0, Math.min(4096, Math.floor(+n || 0)));
    if (stale()) await render(0);
    if (temporal)
      for (let i = 0; i < n && !disposed; i++) {
        const end = i === n - 1 || hist.accum >= (spec.maxAccum || Infinity);
        await render(0, end || !!hooks.pass, true);
        if (end) break;
        if (i % 4 === 3) await gpuDone();
      }
    await gpuDone();
  }
  let clock = 0,
    stamp;
  function loop(ts) {
    raf = 0;
    if (!playing || disposed) return;
    raf = requestAnimationFrame(loop);
    if (busy || inflight >= 2) return;
    const el = Math.max(0, (ts - clock) / 1000);
    clock = ts;
    time = wrap(time + (el > 1 ? 1 / 60 : Math.min(el, 0.2)), D);
    try {
      stamp = ts;
      const r = render(Math.min(el, 0.2));
      if (isThenable(r)) r.catch(fail);
    } catch (e) {
      fail(e);
      playing = false;
    } finally {
      stamp = undefined;
    }
  }
  let loadMs = 0;
  const readInspect = async (names) => {
    if (!ctx.capture) throw new Error('inspect.read needs options.capture');
    names = [...new Set(names || meta.buffers)];
    for (const n of names) if (!meta.buffers.includes(n)) throw new Error(`buffer '${n}' is not provided`);
    if (busy) await busy;
    if (!last) await render(0);
    const f = last,
      r = await eng.readInspect(names, f),
      w = r?.width,
      h = r?.height;
    if (!(w > 0 && h > 0)) throw new Error('readInspect must return { width, height, ... }');
    const out = { width: w, height: h };
    for (const n of names) {
      let a = r[n];
      const need = w * h * CHANNELS[n];
      if (!a || a.length !== need) throw new Error(`buffer '${n}' has ${a?.length} values, expected ${need}`);
      if (!(a instanceof Float32Array)) a = Float32Array.from(a);
      out[n] = n === 'motion' && !f.continuous ? new Float32Array(need) : a;
    }
    return out;
  };
  const touch = () => {
    if (opts.renderOnSet && !playing) render();
  };
  const ctl = {
    duration: D,
    setTime(t) {
      time = wrap(t, D);
      touch();
    },
    getTime: () => time,
    setCamera(c) {
      if (c === null || c === undefined) override = null;
      else {
        const n = normalizeCamera(c, unit, last?.view.fov);
        if (n) override = n;
        else warn('setCamera ignored an unusable camera');
      }
      touch();
    },
    getCamera: (t = time) => exportCamera(authored(t)),
    play() {
      if (playing || disposed) return;
      playing = true;
      clock = now();
      st.prev = 0;
      raf = requestAnimationFrame(loop);
    },
    pause() {
      playing = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    },
    renderFrame: (dt) => render(dt),
    settle,
    resize(w, h, s = 1) {
      w = +w;
      h = +h;
      s = +s > 0 ? +s : 1;
      if (disposed || !(w > 0 && h > 0)) return;
      const nw = px(w, s),
        nh = px(h, s);
      cssW = w;
      cssH = h;
      dpr = s;
      if (nw === W && nh === H && (spec.ownsCanvasSize || (canvas.width === W && canvas.height === H))) return;
      W = ctx.width = nw;
      H = ctx.height = nh;
      applySize();
      gpu?.resize(W, H);
      eng.resize?.(W, H);
      last = null;
      hist.force('resize');
      touch();
    },
    stats() {
      const fps = st.interval ? 1000 / st.interval : 0,
        r = (x) => Math.round(x * 100) / 100;
      const p = ctx.pipelines?.report();
      return {
        fps: r(fps),
        frameMs: r(st.interval),
        cpuMs: r(st.cpu),
        loadMs,
        width: W,
        height: H,
        frames,
        initBreakdown: { ...breakdown },
        ...(gpu && {
          gpuMB: Math.round(gpu.memory.bytes / 1048576),
          pipelines: { total: p.total, ready: p.ready, pending: p.pending, failed: p.failed },
        }),
        errors: errors.slice(0, 5),
        ...eng.stats?.(last),
      };
    },
    dispose,
    resetHistory() {
      hist.force('reset');
      eng.resetHistory?.();
    },
    async readPixels() {
      if (busy) await busy;
      if (!last) await render(0);
      return eng.readPixels ? eng.readPixels() : gpu.readPixels();
    },
    async gpuDone() {
      if (busy) await busy;
      await gpuDone();
    },
    errors,
    inspect: {
      version: 1,
      describe: () => JSON.parse(JSON.stringify(meta)),
      read: readInspect,
      subject: subjectAt,
      history() {
        const h = { temporal, valid: !!(temporal && last && last.continuous) };
        const n = ctx.capture && last ? eng.nonFinite?.(last) : undefined;
        if (typeof n === 'number') h.nonFinite = n;
        return h;
      },
    },
    host: {
      version: 1,
      ctx,
      engine: eng,
      timeline,
      params,
      hooks,
      warnings,
      gpu,
      get frame() {
        return last;
      },
      get playing() {
        return playing;
      },
      get override() {
        return override;
      },
      samples: st.samples,
      latency: () => st.gpu,
      views: () => [...(eng.debugViews || [])],
      setDebugView(v = null) {
        const o =
          v === null || v === undefined || v === 'final' ? null : typeof v === 'string' ? { name: v } : { ...v };
        if (o && !(eng.debugViews || []).includes(o.name)) return false;
        devView = o;
        hist.force('view');
        return true;
      },
      get debugView() {
        return devView;
      },
    },
  };
  Object.defineProperty(ctl, 'host', { enumerable: false });
  try {
    if (eng.rehearse && gpu)
      await phase('rehearse', async () => {
        const was = override;
        try {
          await eng.rehearse(
            (t) => {
              time = wrap(t, D);
              return render(1 / 60, false);
            },
            gpuDone,
            (t, c) => {
              const a = normalizeCamera(authored(t), unit),
                s = subjectAt(t).position;
              override =
                c === null
                  ? was
                  : normalizeCamera(
                      typeof c === 'function'
                        ? c(
                            {
                              position: Array.from(a.position),
                              target: Array.from(a.target),
                              fovY: a.fov / (Math.PI / 180),
                            },
                            s,
                          )
                        : c,
                      'deg',
                    );
            },
          );
        } finally {
          override = was;
          time = 0;
          frames = 0;
          last = null;
          st.prev = 0;
          st.cpu = 0;
          st.interval = 0;
          st.samples.fill(0);
          hist.prev = null;
          hist.accum = 0;
          hist.force('start');
        }
      });
    await phase('firstFrame', async () => {
      await render(0);
      await gpuDone();
    });
    if (errors.length) throw new Error(errors[0]);
    hist.force('start');
  } catch (e) {
    dispose();
    throw e instanceof Error ? e : new Error(String(e));
  }
  loadMs = Math.round(now() - t0);
  st.prev = 0;
  ctx.pipelines?.startBackground();
  if (opts.autoplay) ctl.play();
  return ctl;
}
