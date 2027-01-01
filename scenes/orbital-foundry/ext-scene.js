import { zDone as __zDone } from './lib/l1z.js';
import * as __L1 from './lib/l1snap.js';
import { begin as __budgetBegin } from './lib/budget.js';
import { attach as __budgetAttach } from './lib/budget.js';
import { closeAttach as __closeAttach } from './lib/close_split.js'; // close
import { startAhead } from './lib/ahead.js';
import { track as __mem, gpuMB as __gpuMB } from './lib/l1mem.js';
import { failed as __failed } from './lib/l1pipe.js';
import * as __gen from './lib/l1gen.js';
import { ahead as __ahead, begin as __begin, start as __start } from './lib/l1bake.js';
/*load8b*/ import { startLoad8b } from './lib/load8b.js';
/*/load8b*/ import './outside/host/defaults.js';
/*load8*/ import { startLoad8 } from './lib/load8.js';
/*/load8*/ import { guardMount } from './lib/loadguard.js';
import { freeMem } from './lib/freemem.js'; //
import { texDevice } from './lib/texkit.js'; // texkit
import './lib/lockmat.js'; //
import { createRenderer } from './lib/renderer.js';
import { CONFIG } from './lib/config.js';
import { DEBUG_VIEWS } from './lib/glue.js';
import { fastOn, fetchAhead } from './lib/fastload.js';
import { headStart } from './lib/headstart.js';

function parseUse(s) {
  const o = {};
  for (const kv of (s || '').split(',').filter(Boolean)) {
    const [k, v] = kv.split(':');
    o[k] =
      v === 'off' || v === '0' || v === 'false'
        ? ['sky', 'materials', 'lighting', 'grade', 'fx'].includes(k)
          ? v
          : false
        : v;
  }
  return o;
}

async function __txMount(canvas, options = {}) {
  return guardMount(mountGuarded, canvas, options);
}
async function mountGuarded(canvas, options, __guard) {
  const t0 = performance.now();
  const o = { autoplay: true, debug: false, capture: false, seed: 1, dpr: 1, ...options };
  __budgetBegin(o.capture);
  if (!navigator.gpu) throw new Error('WebGPU is not available');
  const G = globalThis.__cfg || {},
    use = {
      ...parseUse(new URLSearchParams(globalThis.location?.search || '').get('use')),
      ...(G.use || {}),
      ...(o.use || {}),
    };
  const cfg = { ...CONFIG, ...(G.config || {}), ...(G.plan ? { plan: G.plan } : {}) };
  /*load8b*/ startLoad8b(cfg);
  /*/load8b*/ /*load8*/ startLoad8(cfg); /*/load8*/
  const early = headStart(cfg, use, o.seed);
  __L1.ready.then(() => __gen.start(__L1.gen()));
  let gpuErr = null;
  const open = async () => {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('No WebGPU adapter');
    const L = adapter.limits,
      want = {
        maxStorageBuffersPerShaderStage: 10,
        maxStorageTexturesPerShaderStage: 8,
        maxColorAttachmentBytesPerSample: 128,
        maxSampledTexturesPerShaderStage: 16,
        maxStorageBufferBindingSize: 512 << 20,
        maxBufferSize: 1024 << 20,
      };
    const device = await adapter.requestDevice(
      texDevice(
        adapter,
        Object.fromEntries(
          Object.entries(want)
            .filter(([k]) => L[k] !== undefined)
            .map(([k, v]) => [k, Math.min(v, L[k])]),
        ),
      ),
    );
    const aheadEnd = startAhead(device, cfg, { seed: o.seed, use });
    __mem(device);
    __guard.open(device, aheadEnd);
    device.onuncapturederror = (e) => {
      if (!gpuErr) console.error('GPU: ' + e.error.message);
      gpuErr = e.error.message;
    };
    const ctx = canvas.getContext('webgpu'),
      format = navigator.gpu.getPreferredCanvasFormat();
    return { device, ctx, format, aheadEnd };
  };
  const devP = open();
  let engP = null;
  if (fastOn(cfg) && fastOn(cfg).earlyStart !== false) {
    devP.catch(() => {});
    fetchAhead(cfg);
    await __L1.ready;
    engP = createRenderer(null, navigator.gpu.getPreferredCanvasFormat(), cfg, {
      seed: o.seed,
      use,
      deviceP: devP.then((x) => x.device),
    });
    engP.catch(() => {});
  }
  const { device, ctx, format, aheadEnd } = await devP;
  await __L1.ready;
  if (!engP) await __L1.readyLate;
  const px = (w, h, d) => [
    Math.max(16, Math.round((w || 1280) * (d || 1))),
    Math.max(16, Math.round((h || 720) * (d || 1))),
  ];
  [canvas.width, canvas.height] = px(o.width || canvas.clientWidth, o.height || canvas.clientHeight, o.dpr);
  ctx.configure({ device, format, alphaMode: 'opaque' });
  let eng;
  try {
    eng = await (engP || createRenderer(device, format, cfg, { seed: o.seed, use }));
  } finally {
    early?.stop();
  }
  __guard.enter('ready');
  if (__guard.sent()) await __guard.sent();
  eng.resize(canvas.width, canvas.height);
  if (eng.ready) await eng.ready;
  aheadEnd();
  __zDone();
  __gen.stop();
  __guard.enter('warmup');
  __start();
  const D = eng.film.duration,
    clampT = (t) => Math.min(D, Math.max(0, +t || 0));
  let time = 0,
    override = null,
    playing = false,
    raf = 0,
    last = 0,
    drawn = false,
    disposed = false;
  const getCamera = (t) => {
    const c = eng.camAt(clampT(t), canvas.width / canvas.height);
    return { position: [...c.position], target: [...c.target], up: [...c.up], fovY: c.fovY };
  };
  const cam = () => override || getCamera(time);
  const draw = () => {
    if (disposed) return;
    const t0 = performance.now();
    eng.render(time, cam(), o.capture ? null : ctx.getCurrentTexture().createView(), false, !!override);
    drawn = true;
    __ahead(time, undefined, performance.now() - t0);
  };
  const st = { fps: 0, frameMs: 0, gpuMs: 0, passes: {} };
  const quick = !!fastOn(cfg) && fastOn(cfg).quickWarm !== false,
    probe = !G.noProbe && !o.noWarm;
  //
  if (!o.noWarm)
    for (const w of [
      ...eng.film.shots.flatMap((s) => [0.3, 0.6, 0.9].map((u) => s.start + s.duration * u)),
      ...eng.film.cuts.flatMap((c) => [c + 0.05, c + 0.1]),
    ]) {
      eng.render(w, getCamera(w), null);
      if (!quick) await device.queue.onSubmittedWorkDone();
    }
  eng.render(1, getCamera(1), null);
  if (!quick) await device.queue.onSubmittedWorkDone();
  if (gpuErr) throw new Error('GPU error: ' + gpuErr);
  if (probe) {
    if (quick) {
      eng.render(1 + 1 / 60, getCamera(1 + 1 / 60), null);
      await device.queue.onSubmittedWorkDone();
      if (gpuErr) throw new Error('GPU error: ' + gpuErr);
    } else
      for (let i = 0; i < 2; i++) {
        eng.render(1 + i / 60, getCamera(1 + i / 60), null);
        await device.queue.onSubmittedWorkDone();
      }
    const nb = quick ? 3 : 6,
      b0 = performance.now();
    for (let i = 0; i < nb; i++) eng.render(1.1 + i / 60, getCamera(1.1 + i / 60), null);
    await device.queue.onSubmittedWorkDone();
    st.gpuMs = st.frameMs = +((performance.now() - b0) / nb).toFixed(2);
    const p = await eng.render(1.2, getCamera(1.2), null, true),
      tot = Object.values(p).reduce((a, b) => a + b, 0) || 1;
    for (const k in p) st.passes[k] = +((p[k] / tot) * st.gpuMs).toFixed(2);
    Object.assign(st, await eng.counters());
    st.triangles = st.mesh?.triangles || 0;
  } else if (quick) {
    await device.queue.onSubmittedWorkDone();
    if (gpuErr) throw new Error('GPU error: ' + gpuErr);
  }
  eng.reset();
  __begin();
  __ahead(0, 8);
  let fa = 0,
    fn = 0;
  const tick = (now) => {
    if (!playing) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    time += dt;
    if (time > D) {
      time = 0;
      eng.reset();
    }
    fa += dt;
    fn++;
    if (fa > 0.5) {
      st.fps = +(fn / fa).toFixed(1);
      st.frameMs = +((fa * 1000) / fn).toFixed(2);
      fa = 0;
      fn = 0;
    }
    draw();
    raf = requestAnimationFrame(tick);
  };
  __budgetAttach(eng, device, o.capture);
  __closeAttach(eng, o.capture);
  const ctl = {
    duration: D,
    cuts: eng.film.cuts,
    debugEncoding: { depth: 'log24:24', depthSpace: 'radial', normals: 'world-xyz*0.5+0.5' },
    setTime(t) {
      time = clampT(t);
      drawn = false;
    },
    setCamera(c) {
      drawn = false;
      if (!c || !c.position || !c.target) {
        override = null;
        return;
      }
      override = {
        position: Array.from(c.position, Number),
        target: Array.from(c.target, Number),
        up: c.up ? Array.from(c.up, Number) : [0, 1, 0],
        fovY: Math.min(150, Math.max(2, +c.fovY || 40)),
      };
    },
    getCamera,
    play() {
      if (playing || o.capture || disposed) return;
      playing = true;
      last = 0;
      raf = requestAnimationFrame(tick);
    },
    pause() {
      playing = false;
      cancelAnimationFrame(raf);
    },
    renderFrame() {
      draw();
    },
    resize(w, h, dpr = 1) {
      const [a, b] = px(w, h, dpr);
      if (a === canvas.width && b === canvas.height) return;
      canvas.width = a;
      canvas.height = b;
      eng.resize(a, b);
      drawn = false;
    },
    stats() {
      return { ...st, gpuMB: __gpuMB(), failedPipelines: __failed().slice(), failedPipelineCount: __failed().length };
    },
    dispose() {
      ctl.pause();
      disposed = true;
      try {
        __guard.dispose();
        eng.dispose();
      } finally {
        device.destroy();
      }
    },
    async captureFrame() {
      if (!drawn) {
        await eng.settle(time, cam());
        draw();
      }
      drawn = false;
      return eng.read();
    },
    async settle(n) {
      await eng.settle(time, cam());
      for (let i = 0; i < Math.min(n | 0, 64); i++) draw();
      await device.queue.onSubmittedWorkDone();
    },
    resetHistory() {
      eng.reset();
      drawn = false;
    },
    debugViews() {
      return DEBUG_VIEWS.slice(0, 6);
    },
    setDebugView(v) {
      eng.setDebug(v);
      drawn = false;
    },
    getSceneInfo() {
      return { bounds: eng.scene.bounds, landmarks: eng.scene.landmarks };
    },
  };
  if (o.debug) {
    ctl.engine = eng;
    ctl.counters = () => eng.counters();
    ctl.profile = () => eng.render(time, cam(), null, true, !!override);
  }
  st.loadMs = Math.round(performance.now() - t0);
  st.snap = __L1.stats;
  st.loadBreakdown = eng.loadBreakdown;
  if (o.autoplay && !o.capture) ctl.play();
  else if (!o.capture) draw();
  await freeMem(cfg, eng); //
  return ctl;
}
import { hookMount as __txMountHook } from './lib/texkit_host.js';
export async function mount(...a) {
  return __txMountHook(__txMount, ...a);
} // texkit host
import './lib/budget-merged.js';
