(() => {
  const G = globalThis;
  let q = [];
  const f = (b) => {
    try {
      if (b && b.byteLength && b.transfer) {
        b.transfer(0);
      }
    } catch {}
  };
  G.__mf = (...a) => {
    for (const v of a) {
      const b = v && (ArrayBuffer.isView(v) ? v.buffer : v);
      if (b && b.byteLength) q ? q.push([new WeakRef(b)]) : f(b);
    }
  };
  G.__mfEnd = () => {
    const l = q || [];
    q = null;
    for (const [w] of l) f(w.deref());
  };
})();
// Joined film: the exterior and the interior stay whole behind one controller.
// The exterior lives at the build root, the interior in its own realm under inside/.
import './join/early.js';
import { warm as WARM0, alt as ALT, mods as MODS } from './join/hooks.js';
import * as EXT from './ext-scene.js';
import cfg from './join/config.js';
import * as LOAD from './join/load.js';
import { timeline } from './join/timeline.js';
import { surface } from './join/surface.js';
import { sampler } from './join/cams.js';
import { openInterior, ENTRY } from './join/host.js';
import { lifecycle, background } from './join/life.js';
import { spreader } from './join/spread.js';

const WARM = cfg.opt?.warm === false || cfg.opt?.warm === 'off' ? null : WARM0;

const now = () => performance.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BROKEN = {};
const thenable = (r) => !!r && typeof r.then === 'function';
const px = (w, h, d) => [
  Math.max(16, Math.round((w || 1280) * (d || 1))),
  Math.max(16, Math.round((h || 720) * (d || 1))),
];
const num = (v, d = 0) => (Number.isFinite(+v) && v !== null && v !== undefined ? +v : d);
const list = (v) =>
  Array.isArray(v)
    ? v
    : typeof v === 'number'
      ? Array.from({ length: Math.min(v, 1000) }, () => ({}))
      : v && typeof v === 'object'
        ? Object.entries(v).map(([label, x]) => (x && typeof x === 'object' ? { label, ...x } : { label, error: x }))
        : [];

export async function mount(canvas, options = {}) {
  const t0 = now();
  const o = { autoplay: true, debug: false, capture: false, seed: 1, dpr: 1, ...options };
  const TL = timeline(cfg),
    D = TL.duration;
  let [W, Hh] = px(o.width || canvas.clientWidth, o.height || canvas.clientHeight, o.dpr);
  const S = surface(canvas);
  S.size(W, Hh);
  const warm = !o.capture && !o.noWarm;
  const hostOpts = (k) => ({
    ...options,
    autoplay: false,
    width: W,
    height: Hh,
    dpr: 1,
    ...(!o.capture && cfg.expose?.[k] ? { debug: true } : {}),
  });
  const J = {
    at: cfg.at,
    from: cfg.from,
    len: cfg.len,
    ready: false,
    extLoadMs: 0,
    intLoadMs: 0,
    firstFrameMs: 0,
    totalMs: 0,
    waitMs: 0,
    heldMs: 0,
    extGpuMB: 0,
    intGpuMB: 0,
    active: 'ext',
    error: null,
    skipped: false,
    crossings: [],
  };
  const errors = [];
  const report = (m) => {
    m = 'interior: ' + String(m).slice(0, 300);
    if (errors.length < 50 && !errors.includes(m)) errors.push(m);
  };
  const HOOKS = [['load', LOAD], ...MODS];
  const L = lifecycle(HOOKS);
  // The worker host and the hooks that load behind playback go together. Without them, with `--load wait`, or
  // once the worker host fails, the interior loads in its iframe and mount waits for it.
  const X = cfg.opt || {};
  let useAlt =
    typeof ALT?.openInterior === 'function' && cfg.load !== 'wait' && X.worker !== false && X.worker !== 'off';
  if (useAlt)
    try {
      useAlt = typeof ALT.wanted === 'function' ? !!ALT.wanted(cfg, o) : !o.capture || X.wcapture === true;
    } catch (e) {
      useAlt = false;
      L.bad('host-alt', 'wanted', e);
    }
  const inFrame = cfg.load === 'behind' || X.bgframe === true;
  if (!useAlt && !(inFrame && cfg.load !== 'wait' && !o.capture)) L.drop(background);
  J.host = useAlt ? 'worker' : 'iframe';
  J.fallback = null;
  J.load = cfg.load;
  const hookUrls = () => L.names().map((n) => [n, new URL('./join/' + n + '.js', import.meta.url).href]);
  let { plan, gates } = await L.plan(cfg, o);
  if (cfg.load === 'wait') {
    plan = { ...plan, start: 'after', waitMs: Infinity };
    gates = [];
  }
  const start = plan.start || 'with';
  let waitMs = plan.waitMs === undefined ? Infinity : +plan.waitMs;
  if (o.capture) waitMs = Infinity;
  const primes = (k) => warm && plan.prime !== false && plan.prime?.[k] !== false;
  let ext = null,
    int = null,
    host = null,
    disposed = false,
    failed = null;
  let mounted = false,
    time = 0,
    shown = 0,
    playing = false,
    raf = 0,
    last = 0,
    debugView,
    free = null,
    needReset = false;
  const fallbackCam = sampler(cfg);
  // ---- hosts
  const wrap = (name, ctl, H, w = H.el.width, h = H.el.height) => ({
    name,
    ctl,
    H,
    device: H.device || null,
    engine: ctl.engine || ctl.joinEngine || null,
    w,
    h,
    cam: null,
  });
  const fit = (h) => {
    if (h.w !== W || h.h !== Hh) {
      h.ctl.resize(W, Hh, 1);
      h.w = W;
      h.h = Hh;
    }
  };
  const prime = async (h, t) => {
    if (!primes(h.name) || !h.H.el) return;
    h.H.live = false;
    try {
      h.ctl.resetHistory?.();
      for (let i = 0; i < 3; i++) {
        h.ctl.setTime(t + i / 60);
        await h.ctl.renderFrame();
      }
      await h.H.idle();
    } finally {
      h.ctl.resetHistory?.();
      h.t = undefined;
      h.H.drop();
      h.H.live = true;
    }
  };
  const resumeAt = TL.tail ? cfg.at : 0;
  // ---- streamed textures: fill the idle host's pages for the shot it will be entered at
  const LEAD = 1.5;
  J.stream = { prepared: 0, errors: [] };
  const streamOf = (h) => {
    const c = h.ctl;
    if (typeof h.A?.prepare === 'function') return (t) => h.A.prepare(t);
    if (typeof c.prepareStream === 'function') return (t) => c.prepareStream(t);
    const g = (h.A ? h.A.win : globalThis)?.__stream;
    if (typeof g?.prepare === 'function') return (t) => g.prepare(t);
    const s = (c.engine || c.joinEngine)?.stream || c.stream;
    return typeof s?.prepare === 'function' ? (t) => s.prepare(t) : null;
  };
  const hostOf = (host) => (host === 'ext' ? ext : host === 'int' ? int : host);
  const prepare = (host, t) => {
    const h = hostOf(host);
    if (o.capture || disposed || !h || (h !== ext && h !== int)) return Promise.resolve();
    const s = streamOf(h);
    if (!s) return Promise.resolve();
    if (h.prepped && h.prepped.t === t) return h.prepped.p;
    const bad = (e) => {
      if (disposed) return;
      const m = String(e?.message || e).slice(0, 200);
      if (J.stream.errors.length < 8) J.stream.errors.push(h.name + ': ' + m);
      console.warn('join: stream prepare failed: ' + m);
    };
    let p;
    try {
      J.stream.prepared++;
      p = Promise.resolve(s(t)).then(() => {}, bad);
    } catch (e) {
      bad(e);
      p = Promise.resolve();
    }
    h.prepped = { t, p };
    return p;
  };
  // The next crossing after joined time t: [seconds until it, host entered, that host's time].
  const upcoming = (t) => {
    const s = TL.seg(t);
    if (s === 0) return [cfg.at - t, int, cfg.from];
    if (s === 1) return [TL.end - t, ext, resumeAt];
    return [D - t + cfg.at, int, cfg.from];
  };
  const prepareAhead = (t, lead = LEAD) => {
    const [left, h, lt] = upcoming(t);
    if (h && left <= lead) return prepare(h, lt);
  };
  const hidden = (host, t) => {
    const h = hostOf(host);
    if (!h || disposed || (h !== ext && h !== int)) return;
    if (!h.H.el) {
      const A = typeof h.A?.hidden === 'function' ? h.A : host;
      if (h === int && typeof A?.hidden === 'function') {
        h.stale = true;
        h.t = undefined;
        return Promise.resolve(A.hidden(t)).catch(() => {});
      }
      return;
    }
    fit(h);
    h.H.live = false;
    h.stale = true;
    h.ahead = null;
    try {
      if (h.cam) {
        h.ctl.setCamera(null);
        h.cam = null;
      }
      h.ctl.setTime(t);
      h.t = undefined;
      return h.ctl.renderFrame();
    } finally {
      h.H.live = true;
    }
  };
  // Draws the frame an idle host will be entered with, ahead of time. The crossing then only copies it.
  const prerender = (host, t, { tolerance = 0.05 } = {}) => {
    const h = hostOf(host);
    if (o.capture || !h || disposed || (h !== ext && h !== int) || !h.H.show || (mounted && h === pick(time)?.h))
      return false;
    if (free && (free.world === h.name || !free.world)) return false;
    fit(h);
    h.H.live = false;
    try {
      if (h.cam) {
        h.ctl.setCamera(null);
        h.cam = null;
      }
      h.ctl.resetHistory?.();
      h.ctl.setTime(t);
      h.t = t;
      h.ctl.renderFrame();
      h.stale = false;
      h.ahead = { t, tolerance, w: W, h: Hh, view: debugView };
      return true;
    } finally {
      h.H.live = true;
    }
  };
  // ---- optional warmer (join/warm.js), live mode only
  let warmer = null;
  const unhook = (e) => {
    console.warn('join: warmer off: ' + (e?.message || e));
    try {
      (warmer || holder)?.dispose?.();
    } catch {}
    warmer = holder = null;
  };
  let holder = null;
  const wctx = () => ({
    cfg,
    opts: o,
    timeline: TL,
    ext,
    get int() {
      return int;
    },
    hidden,
    prerender,
    prepare,
    now,
  });
  const makeWarmer = async () => {
    if (!warm || warmer || typeof WARM?.warmer !== 'function') return;
    try {
      warmer = await WARM.warmer(wctx());
    } catch (e) {
      unhook(e);
    }
  };
  const warmStep = async (k) => {
    if (warmer?.[k])
      try {
        await warmer[k]();
      } catch (e) {
        unhook(e);
      }
  };
  // ---- interior
  let started = false,
    delayT = 0,
    settleReady,
    goneOn = false,
    hurried = false,
    goOn,
    gotDevice;
  const joinReady = new Promise((r) => {
    settleReady = r;
  });
  let usable = joinReady;
  let loadError = null;
  const ownsFn = L.find('owns'),
    memFn = MODS.map(([, m]) => m.gpuMB)
      .filter((f) => typeof f === 'function')
      .pop();
  const owns = (d) => {
    try {
      return !!ownsFn?.(d) || (!!EH.device && d === EH.device);
    } catch {
      return false;
    }
  };
  const ctx = {
    cfg,
    opts: o,
    plan,
    timeline: TL,
    canvas,
    now,
    shared: {},
    get ext() {
      return ext;
    },
    get int() {
      return int;
    },
    extDevice: new Promise((r) => {
      gotDevice = r;
    }),
    get win() {
      return int?.A.win || host?.win || null;
    },
    get host() {
      return host;
    },
    ready: joinReady,
    resumed: new Promise((r) => {
      goOn = r;
    }),
    start: () => startInt(),
    time: () => time,
    state: () => ({
      started,
      ready: !!int,
      failed: !!failed,
      resumed: goneOn,
      urgent: hurried,
      disposed,
      heldMs: J.heldMs,
    }),
    hidden,
    prerender,
    prepare,
    report: (m) => {
      m = String(m).slice(0, 300);
      if (errors.length < 50 && !errors.includes(m)) errors.push(m);
    },
    hookError: L.bad,
  };
  // Resolves when the exterior has finished a load stage ('scene', 'meshes', 'sky', 'lighting', 'ready', 'warmup').
  function stageDone(name) {
    return new Promise((r) => {
      const look = () => {
        const g = globalThis.__loadGuard;
        if (ext || disposed || g?.done?.includes(name)) r();
        else setTimeout(look, 50);
      };
      look();
    });
  }
  ctx.stage = stageDone;
  const resume = () => {
    if (goneOn || disposed) return;
    goneOn = true;
    L.fire('resume', ctx);
    goOn();
  };
  // Something is waiting for the interior.
  const need = () => {
    startInt();
    resume();
    if (!hurried && !int && !failed && !disposed) {
      hurried = true;
      L.fire('urgent', ctx);
    }
    return usable;
  };
  let extDone, gaveUp;
  const extUp = new Promise((r) => {
      extDone = r;
    }),
    gave = new Promise((r) => {
      gaveUp = r;
    });
  const fellBack = (why) => {
    if (!useAlt) return;
    useAlt = false;
    J.host = 'iframe';
    J.fallback = why.slice(0, 200);
    console.warn('join: worker host unavailable, loading the interior in an iframe: ' + J.fallback);
    L.drop(background, ctx);
    waitMs = Infinity;
    gaveUp();
  };
  // A worker host that dies while in use is replaced by the iframe once.
  const lost = (h, e) => {
    if (!h.alt || !useAlt) return fail(e);
    usable = new Promise((r) => {
      settleReady = r;
    });
    int = null;
    J.ready = false;
    shown = -1;
    try {
      h.ctl.dispose?.();
    } catch {}
    dropRealm();
    fellBack(String(e?.message || e));
    started = false;
    startInt();
  };
  const dropRealm = () => {
    try {
      host?.close();
    } catch {}
    host = null;
  };
  const startInt = () => {
    if (started || disposed) return;
    started = true;
    clearTimeout(delayT);
    const a = now(),
      w0 = W,
      h0 = Hh;
    J.intStartMs ??= Math.round(a - t0);
    (async () => {
      const args = {
        cfg,
        opts: hostOpts('int'),
        make: (win) => S.host(win, W, Hh),
        report,
        ctx,
        canvas,
        size: () => [W, Hh],
        entry: ENTRY,
        hooks: hookUrls().map((x) => x[1]),
        present: S.guarded(() => !disposed && shown === 1),
        owns,
      };
      const std = () =>
        openInterior({
          ...args,
          hooks: hookUrls(),
          opened: L.has('opened')
            ? (h) => {
                host = h;
                return L.run('opened', ctx);
              }
            : null,
        });
      let A = null,
        alt = false;
      if (useAlt) {
        args.fallback = (_, why) => {
          fellBack(String(why?.message || why || 'worker host gave up'));
          let inner = null,
            shut = false;
          const ready = extUp.then(() => {
            if (shut || disposed) throw new Error('disposed');
            inner = std();
            return inner.ready;
          });
          ready.catch(() => {});
          return {
            ready,
            get win() {
              return inner?.win || null;
            },
            close() {
              shut = true;
              inner?.close();
            },
          };
        };
        try {
          host = await ALT.openInterior(args);
          if (disposed) {
            dropRealm();
            return;
          }
          if (!host) fellBack('declined');
          else A = await host.ready;
          if (host && typeof A?.ctl?.renderFrame !== 'function') throw new Error('worker host returned no controller');
          alt = !!A && useAlt;
        } catch (e) {
          if (disposed) return;
          A = null;
          dropRealm();
          fellBack(String(e?.message || e));
        }
      }
      if (!A) {
        // Before the first frame the iframe loads after the exterior, as it always has.
        if (J.fallback && !ext) await extUp;
        if (disposed) return;
        host = std();
        A = await host.ready;
      }
      const ctl = A.ctl;
      const H = A.surface || {
        device: A.device || null,
        live: true,
        drop() {},
        idle: () => (A.device ? A.device.queue.onSubmittedWorkDone().catch(() => {}) : Promise.resolve()),
      };
      if (disposed) {
        try {
          ctl.dispose();
        } catch {}
        return;
      }
      const h = A.surface ? wrap('int', ctl, H) : wrap('int', ctl, H, w0, h0);
      h.A = A;
      h.alt = alt;
      if (A.device) h.device = A.device;
      H.live = true;
      if (debugView !== undefined) ctl.setDebugView?.(debugView);
      fit(h);
      await prime(h, cfg.from);
      if (disposed) {
        try {
          ctl.dispose();
        } catch {}
        return;
      }
      fit(h);
      if (debugView !== undefined) ctl.setDebugView?.(debugView);
      ctl.resetHistory?.();
      h.device?.lost?.then((i) => {
        if (!disposed && i.reason !== 'destroyed' && int === h)
          lost(h, new Error('interior GPU device lost: ' + (i.message || i.reason)));
      });
      A.failed?.then?.((e) => {
        if (!disposed && int === h) lost(h, e || new Error('worker host failed'));
      });
      int = h;
      J.ready = true;
      J.intLoadMs = Math.round(now() - a);
      J.totalMs = Math.round(now() - t0);
      if (mounted) prepareAhead(time, Infinity);
      L.fire('intReady', ctx);
      settleReady(true);
    })().catch((e) => {
      if (!disposed) fail(e);
    });
  };
  const fail = (e) => {
    if (failed || disposed) return;
    failed = loadError = e;
    J.error = String(e?.message || e);
    report(J.error);
    J.ready = false;
    J.skipped = !o.capture;
    J.totalMs = Math.round(now() - t0);
    console.error(
      'join: the interior failed' + (o.capture ? ': ' : '; continuing with the exterior alone. ') + J.error,
    );
    const h = int;
    int = null;
    if (h)
      try {
        h.ctl.dispose();
      } catch {}
    dropRealm();
    settleReady(false);
  };
  const EH = S.host(globalThis, W, Hh, (d) => gotDevice(d));
  await L.run('setup', ctx);
  if (o.capture) resume();
  if (start === 'with') startInt();
  else if (start === 'delay') delayT = setTimeout(startInt, Math.max(0, num(plan.delayMs)));
  else if (start === 'stage') {
    // beside the exterior, once it has finished a stage of its own load
    delayT = setTimeout(startInt, num(plan.delayMs, 9000));
    stageDone(plan.stage || 'meshes').then(startInt);
  }
  // ---- exterior
  let bake = null;
  if (cfg.bake && warm && plan.bake !== false)
    import('./lib/l1bake.js').then(
      (m) => {
        bake = m.ahead || null;
      },
      () => {},
    );
  try {
    const ctl = await EXT.mount(EH.el, hostOpts('ext'));
    ext = wrap('ext', ctl, EH);
    J.extLoadMs = Math.round(now() - t0);
    EH.live = true;
    extDone();
    if (start === 'after' || start === 'stage' || start === 'manual') startInt();
    if (warm) {
      await prime(ext, resumeAt);
      if (bake) bake(resumeAt, 4);
    }
    await L.run('extReady', ctx);
    // A warmer that asks for it is made now, while the interior may still be loading.
    if (WARM?.early || WARM?.extReady) {
      await makeWarmer();
      await warmStep('extReady');
    } else if (warm && typeof WARM?.hold === 'function' && !J.ready && !failed)
      try {
        holder = WARM.hold(wctx());
      } catch (e) {
        console.warn('join: warmer hold failed: ' + (e?.message || e));
      }
    const w0 = now();
    // An exterior left idle while the interior loads loses its GPU residency and its first frame then takes
    // about a second. Without a warmer, an occasional off-screen frame of the opening keeps it resident.
    let keepT = 0,
      keeping = null;
    if (warm && !WARM && !J.ready && !failed && plan.keep !== false && X.keep !== false)
      keepT = setInterval(() => {
        if (keeping || J.ready || failed || disposed) return;
        try {
          hidden(ext, 0);
          keeping = ext.H.idle().then(() => {
            keeping = null;
          });
        } catch {
          clearInterval(keepT);
        }
      }, 500);
    try {
      await waitFor();
    } finally {
      clearInterval(keepT);
      if (keeping) await keeping;
    }
    J.waitMs = Math.round(now() - w0);
    if (o.capture && loadError) throw loadError;
  } catch (e) {
    L.fire('dispose', ctx);
    extDone();
    try {
      (warmer || holder)?.dispose?.();
    } catch {}
    warmer = holder = null;
    disposed = true;
    clearTimeout(delayT);
    settleReady(false);
    try {
      int?.ctl.dispose?.();
    } catch {}
    dropRealm();
    try {
      ext?.ctl.dispose();
    } catch {}
    throw e;
  }
  async function waitFor() {
    const w0 = now();
    if (gates.length && !o.capture) {
      startInt();
      const all = [Promise.all(gates.map((g) => L.gate(g, ctx))), joinReady, gave];
      if (Number.isFinite(plan.gateMs)) all.push(sleep(plan.gateMs));
      await Promise.race(all);
      J.gateMs = Math.round(now() - w0);
    }
    if (!J.ready && !failed && J.fallback && !started) startInt();
    if (!J.ready && !failed && waitMs > 0) {
      if (Number.isFinite(waitMs)) {
        await Promise.race([joinReady, sleep(waitMs), gave]);
        if (J.fallback) {
          startInt();
          await joinReady;
        }
      } else {
        startInt();
        resume();
        await joinReady;
      }
    }
  }
  if (!o.capture) {
    const p = prepareAhead(0, Infinity);
    if (p) await Promise.race([p, sleep(3000)]);
  }
  await makeWarmer();
  await warmStep('ready');
  // Hand over with the GPU queues drained, so queued load work does not land on the first frames.
  if (warm && plan.drain !== false) await Promise.race([Promise.all([ext.H.idle(), int?.H.idle()]), sleep(3000)]);
  if (int) J.totalMs = Math.max(J.totalMs, Math.round(now() - t0));
  // ---- drawing
  // Which host shows time t, and at which of its own seconds.
  const pick = (t) => {
    const s = TL.seg(t);
    if (s !== 1) return { h: ext, s, lt: TL.local(t) };
    if (int) return { h: int, s, lt: TL.local(t) };
    if (failed) return { h: ext, s: 3, lt: cfg.at };
    return null;
  };
  const camKey = (c) =>
    JSON.stringify([Array.from(c.position), Array.from(c.target), c.up ? Array.from(c.up) : null, c.fovY]);
  const enter = () => {
    const p = pick(time);
    if (!p) return null;
    const { h, s, lt } = p;
    fit(h);
    const A = h.ahead;
    h.ahead = null;
    if (
      A &&
      (s !== shown || needReset) &&
      lt >= A.t - 1e-6 &&
      lt - A.t <= A.tolerance &&
      A.w === W &&
      A.h === Hh &&
      A.view === debugView &&
      !(free && (free.world === h.name || !free.world))
    ) {
      p.crossed = s !== shown;
      p.ahead = true;
      shown = s;
      needReset = false;
      prep = 0;
      h.stale = false;
      h.prepped = null;
      J.active = h.name;
      return p;
    }
    if (A) h.stale = true;
    if (s !== shown || needReset) {
      if (s !== shown) p.crossed = true;
      h.ctl.resetHistory?.();
      shown = s;
      needReset = false;
      prep = 0;
    } else if (h.stale) h.ctl.resetHistory?.();
    h.stale = false;
    h.prepped = null;
    J.active = h.name;
    if (free && !free.world) free.world = h.name;
    const c = free && free.world === h.name ? free : null;
    if (h.cam !== c) {
      h.ctl.setCamera(c ? c.cam : null);
      h.cam = c;
    }
    if (h.t !== lt) {
      h.ctl.setTime(lt);
      h.t = lt;
    }
    return p;
  };
  let prep = 0;
  const relay = (h, f) => (h.A?.relay ? h.A.relay(f) : f());
  let held = false,
    lastT = 0;
  const pr = cfg.opt?.stage ?? cfg.opt?.prerender ?? plan.stage ?? plan.prerender,
    stage = warm && pr !== false;
  const draw = () => {
    if (disposed) return;
    const p = enter();
    if (!p) return need().then(() => draw());
    const a = now();
    let r;
    if (p.h.alt) {
      const h = p.h,
        dead = (e) => {
          if (int === h && !disposed) lost(h, e);
        };
      try {
        r = relay(h, () => h.ctl.renderFrame());
      } catch (e) {
        dead(e);
        return draw();
      }
      if (thenable(r))
        r = Promise.resolve(r).then(
          (v) => v,
          (e) => {
            dead(e);
            return BROKEN;
          },
        );
    } else r = relay(p.h, () => (p.ahead && p.h.H.show() ? undefined : p.h.ctl.renderFrame()));
    if (p.crossed && !o.capture) {
      J.crossings.push({ t: +time.toFixed(3), to: p.h.name, ms: +(now() - a).toFixed(2) });
      if (J.crossings.length > 16) J.crossings.shift();
    }
    // While inside, keep preparing the motion of the exterior shot that follows.
    if (p.h === int && bake && prep < 90) {
      prep++;
      bake(resumeAt, 0.5);
    }
    if (!o.capture) prepareAhead(time);
    // Switching the exterior to its next shot costs 10-40 ms of CPU, mostly level-of-detail selection. While a
    // warmer keeps the exterior resident, that switch is made early and off screen, in slices. The crossing
    // itself then draws an ordinary frame.
    const step = time - lastT;
    lastT = time;
    if (
      p.h === int &&
      stage &&
      (pr || warmer) &&
      warmer?.prerender !== false &&
      warmer?.stage !== false &&
      step > 0 &&
      step < 0.25
    ) {
      if (!ext.staged && !ext.ahead && (time - cfg.at > 0.5 || TL.end - time < 1.5)) {
        const job = (ext.staged = { wait: 0, next: null, ok: !ext.prepped });
        const q = prepare(ext, resumeAt);
        if (globalThis.__hitch5s) job.ok = false;
        if (ext.prepped)
          q.then(() => {
            job.ok = true;
          });
      }
      const job = ext.staged;
      if (job && job.ok && !job.done && --job.wait <= 0 && !ext.ahead) {
        job.wait = 3;
        setTimeout(() => {
          if (disposed || ext.staged !== job || job.done || pick(time)?.h !== int || ext.ahead) return;
          const b = now();
          try {
            if (free && free.world !== 'int') job.done = true;
            else if (job.next === null) {
              const S2 = spreader(globalThis);
              job.next =
                (S2 &&
                  S2.begin(() => {
                    ext.ctl.resetHistory?.();
                    hidden(ext, resumeAt);
                  })) ||
                false;
            } else if (job.next) {
              if (!job.next()) job.next = false;
            } else if (job.next === false) {
              job.next = 0;
              hidden(ext, resumeAt);
            } else {
              job.done = true;
              if (pr === 'show') prerender(ext, resumeAt);
              else hidden(ext, resumeAt + 1 / 60);
            }
          } catch (e) {
            job.done = true;
            console.warn('join: prerender: ' + (e?.message || e));
          }
          J.stagedMs = Math.max(J.stagedMs || 0, +(now() - b).toFixed(1));
        }, 0);
      }
    }
    if (p.h === ext) ext.staged = null;
    if (warmer || L.framed || p.h.A?.present) {
      const t = time,
        cpuMs = now() - a,
        wasHeld = held;
      const hook = () => {
        if (disposed) return;
        p.h.A?.present?.();
        try {
          warmer?.frame?.(t, p.h.name);
        } catch (e) {
          unhook(e);
        }
        if (L.framed) L.frame(t, { active: p.h.name, local: p.lt, cpuMs, playing, ready: !!int, held: wasHeld });
      };
      if (thenable(r))
        return Promise.resolve(r).then((v) => {
          if (v === BROKEN) return draw();
          hook();
          return v;
        });
      hook();
    }
    if (p.h.alt && thenable(r)) return r.then((v) => (v === BROKEN ? draw() : v));
    return r;
  };
  const withHost = async (f) => {
    const q = pick(time);
    if (q?.h.ahead) {
      q.h.ahead = null;
      q.h.stale = true;
    }
    let p = enter();
    while (!p) {
      if (disposed) return;
      await need();
      if (disposed) return;
      p = enter();
    }
    return f(p.h);
  };
  // ---- clock
  const st = { fps: 0, frameMs: num(ext.ctl.stats?.().frameMs) };
  let fa = 0,
    fn = 0,
    busy = false;
  const tick = (ts) => {
    if (!playing) return;
    raf = requestAnimationFrame(tick);
    if (busy) return;
    const dt = last ? Math.min(0.1, Math.max(0, (ts - last) / 1000)) : 0;
    last = ts;
    let t = time + dt;
    if (t > D) {
      t = 0;
      needReset = true;
    }
    held = false;
    if (TL.seg(t) === 1 && !int) {
      // Only a failed interior is skipped. A late one holds the clock for as long as it takes.
      if (failed) {
        if (TL.tail) t = TL.end;
        else {
          t = 0;
          needReset = true;
        }
      } else {
        need();
        held = true;
        J.heldMs += dt * 1000;
        t = TL.seg(time) === 0 ? time : Math.max(0, cfg.at - 1e-4);
      }
    }
    time = t;
    {
      const p = pick(t);
      if (p) {
        p.h.ctl.setTime(p.lt);
        p.h.t = p.lt;
      }
    }
    fa += dt;
    fn++;
    if (fa > 0.5) {
      st.fps = +(fn / fa).toFixed(1);
      st.frameMs = +((fa * 1000) / fn).toFixed(2);
      fa = 0;
      fn = 0;
    }
    const r = draw();
    if (thenable(r)) {
      busy = true;
      Promise.resolve(r)
        .catch((e) => console.error(e))
        .finally(() => {
          busy = false;
        });
    }
  };
  const active = () => pick(time)?.h || ext;
  const ctl = {
    duration: D,
    cuts: TL.cuts.slice(),
    debugEncoding: ext.ctl.debugEncoding,
    joinReady,
    setTime(t) {
      time = TL.clamp(t);
      const p = pick(time);
      if (p) {
        p.h.ctl.setTime(p.lt);
        p.h.t = p.lt;
      }
    },
    // A free camera belongs to the world of the first frame drawn with it. In the other world the authored view shows.
    setCamera(c) {
      if (!c || !c.position || !c.target) {
        free = null;
        return;
      }
      const k = camKey(c);
      if (free && free.k === k) {
        const h = free.world === 'int' ? int : free.world === 'ext' ? ext : null;
        if (h && h.cam === free) h.ctl.setCamera(free.cam);
        return;
      }
      free = {
        k,
        cam: {
          ...c,
          position: Array.from(c.position, Number),
          target: Array.from(c.target, Number),
          ...(c.up ? { up: Array.from(c.up, Number) } : {}),
        },
        world: null,
      };
    },
    getCamera(t) {
      t = TL.clamp(t === undefined ? time : t);
      if (TL.seg(t) !== 1) {
        fit(ext);
        return ext.ctl.getCamera(TL.local(t));
      }
      if (int) {
        fit(int);
        return int.ctl.getCamera(TL.local(t));
      }
      if (failed) return ext.ctl.getCamera(cfg.at);
      return fallbackCam(TL.local(t));
    },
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
      return draw();
    },
    resize(w, h, dpr = 1) {
      const [a, b] = px(w, h, dpr);
      if (a === W && b === Hh) return;
      W = a;
      Hh = b;
      S.size(W, Hh);
      // Live: both at once, so the next cut does not pay for it. Capture: the idle host follows when entered.
      if (o.capture) fit(active());
      else {
        fit(ext);
        if (int) fit(int);
      }
    },
    stats() {
      const e = ext.ctl.stats?.() || {},
        i = int ? int.ctl.stats?.() || {} : {};
      const a = active() === int ? i : e;
      let eg = num(e.gpuMB),
        ig = int ? num(i.gpuMB, num(int.A.gpuMB?.())) : 0,
        tg;
      if (memFn)
        try {
          const m = memFn(ctx) || {};
          eg = num(m.ext, eg);
          ig = num(m.int, ig);
          tg = m.total;
        } catch {}
      const fp = [...list(e.failedPipelines), ...list(i.failedPipelines)];
      Object.assign(J, { extGpuMB: eg, intGpuMB: ig, active: active().name, heldMs: +J.heldMs.toFixed(1) });
      const out = {
        ...e,
        ...a,
        fps: num(st.fps),
        frameMs: num(st.frameMs),
        loadMs: J.firstFrameMs,
        gpuMB: num(tg, eg + ig),
        failedPipelines: fp,
        failedPipelineCount: fp.length,
        errors: [...list(e.errors), ...list(i.errors), ...errors],
        join: {
          ...J,
          hookErrors: L.errors.slice(),
          hooks: L.stats(ctx),
          crossings: J.crossings.slice(),
          stream: { prepared: J.stream.prepared, errors: J.stream.errors.slice(), ext: e.stream, int: i.stream },
        },
      };
      if (a.stream === undefined) delete out.stream;
      return out;
    },
    dispose() {
      if (disposed) return;
      ctl.pause();
      L.fire('dispose', ctx);
      disposed = true;
      clearTimeout(delayT);
      settleReady(false);
      try {
        (warmer || holder)?.dispose?.();
      } catch {}
      warmer = holder = null;
      // Each host is closed on its own; the interior's devices and workers go with its realm in any case.
      try {
        int?.ctl.dispose?.();
      } catch (e) {
        console.warn('join: interior dispose: ' + (e?.message || e));
      } finally {
        int = null;
        J.ready = false;
        dropRealm();
      }
      try {
        ext.ctl.dispose();
      } catch (e) {
        console.warn('join: exterior dispose: ' + (e?.message || e));
        try {
          EH.device?.destroy();
        } catch {}
      } finally {
        S.release();
      }
    },
    captureFrame() {
      return withHost(async (h) => {
        const f = await h.ctl.captureFrame();
        const d = f?.data;
        // hand back an array of the caller's realm
        if (
          d &&
          ArrayBuffer.isView(d) &&
          !(d instanceof Uint8Array) &&
          !(d instanceof Uint8ClampedArray) &&
          d.BYTES_PER_ELEMENT === 1
        )
          return {
            ...f,
            data: new (d[Symbol.toStringTag] === 'Uint8ClampedArray' ? Uint8ClampedArray : Uint8Array)(
              d.buffer,
              d.byteOffset,
              d.length,
            ),
          };
        return f;
      });
    },
    settle(n) {
      return withHost((h) => h.ctl.settle?.(n));
    },
    resetHistory() {
      ext.ctl.resetHistory?.();
      int?.ctl.resetHistory?.();
    },
    debugViews() {
      return Array.from(ext.ctl.debugViews());
    },
    setDebugView(v) {
      debugView = v;
      ext.ctl.setDebugView(v);
      int?.ctl.setDebugView(v);
    },
    getSceneInfo() {
      return active().ctl.getSceneInfo();
    },
  };
  if (o.debug) {
    const norm = (l) =>
      Array.from(l || [], (s) => ({ id: s.id ?? s.name, start: s.start, duration: s.duration ?? s.end - s.start }));
    const shots = () =>
      TL.shots(norm(ext.ctl.engine?.film?.shots || cfg.extShots), norm(int?.ctl.engine?.film?.shots || cfg.intShots));
    const cache = new Map();
    const view = (target, over) =>
      new Proxy(target, {
        get(t, k) {
          if (Object.prototype.hasOwnProperty.call(over, k)) return over[k]();
          const v = Reflect.get(t, k, t);
          return typeof v === 'function' && !v.prototype ? v.bind(t) : v;
        },
        set(t, k, v) {
          return Reflect.set(t, k, v, t);
        },
      });
    const engine = () => {
      const e = active().ctl.engine;
      if (!e) return e;
      const key = e;
      let c = cache.get(key);
      if (!c || c.ready !== !!int) {
        const all = shots();
        const film = view(e.film || {}, { shots: () => all });
        c = { ready: !!int, v: view(e, { film: () => film }) };
        cache.set(key, c);
      }
      return c.v;
    };
    Object.defineProperty(ctl, 'engine', { get: engine, enumerable: true });
    ctl.hosts = {
      get ext() {
        return ext.ctl;
      },
      get int() {
        return int?.ctl || null;
      },
    };
    ctl.counters = () => active().ctl.counters?.();
    ctl.profile = () => withHost((h) => h.ctl.profile?.());
  }
  mounted = true;
  if (!o.capture) {
    const r = draw();
    if (thenable(r)) await r;
    if (warm && plan.drain !== false) await Promise.race([active().H.idle(), sleep(3000)]);
  }
  J.firstFrameMs = Math.round(now() - t0);
  if (o.autoplay && !o.capture) ctl.play();
  globalThis.__mfEnd?.();
  if (!goneOn) setTimeout(resume, 0);
  return ctl;
}
