import { buildWorld } from './core/world.js';
import { makeLive } from './core/live.js';
import { basis } from './core/gpu.js';
import { tracks } from './parts/index.js';
import * as EXT from './core/ext.js';
import { SHOW } from './show.js';
import * as SS from './parts/shotset.js';
import { startPrefetch, disposeWorkerPool } from './snap/fast-plates.js';
import { loadBin } from './core/mesh.js';

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
import * as __dense from './parts/dense/control.js';
const vec = (v) => {
  if (!v || typeof v !== 'object' || !(v.length >= 3)) return null;
  const o = [+v[0], +v[1], +v[2]];
  return o.every(Number.isFinite) ? o : null;
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const scaleFov = (f, k) => 2 * Math.atan(Math.tan(f / 2) * k);

const LIST = (Array.isArray(SS.SHOTS) ? SS.SHOTS : []).map((q, k) => ({ q, k })).filter(({ q }) => q && +q.dur > 0);
const NEW = LIST.map(({ q, k }) => String(q.name ?? 'shot' + k));
const choose = () => {
  SHOW.views = NEW.slice();
};

async function build(canvas, opts) {
  const S = await buildWorld(opts),
    TR = tracks(S),
    rend = TR.map((k) => k.renderer)
      .filter(Boolean)
      .pop();
  choose();
  if (!S.shotset && typeof SS.shotCam === 'function') {
    S.cameras ||= {};
    LIST.forEach(({ q, k }, i) => {
      if (S.cameras[NEW[i]]) return;
      const from = +q.from || 0,
        rate = q.rate === undefined ? 1 : +q.rate;
      S.cameras[NEW[i]] = () => (t) => SS.shotCam(k, rate ? (t - from) / rate : 0);
    });
    S.shotset = {
      SHOTS: LIST.map(({ q }) => q),
      DURATION: LIST.reduce((a, { q }) => a + +q.dur, 0),
      shotCam: SS.shotCam,
      shotTime:
        SS.shotTime ||
        ((i, s) => (+SS.SHOTS[i].from || 0) + (SS.SHOTS[i].rate === undefined ? 1 : +SS.SHOTS[i].rate) * s),
    };
  }
  const stock = EXT.chainRenderers ? EXT.chainRenderers(TR, rend, makeLive) : makeLive;
  const R = await (rend ? rend(canvas, S, opts, stock) : stock(canvas, S, opts));
  return { S, R };
}

export async function mount(canvas, given = {}) {
  const t0 = performance.now();
  const opts = { ...given, quality: given.quality ?? 'live' };
  delete opts.view;
  let __dq = null;
  try {
    __dq = __dense.prepare(opts);
  } catch (e) {
    console.warn('frame budget off: ' + e);
  }
  if (opts.stall2 !== 0 && opts.stall2 !== false && !opts.clay && !opts.preview) {
    let fired = false;
    const go = () => {
      if (!fired) {
        fired = true;
        startPrefetch();
      }
    };
    globalThis.__onPreheatStarted = go;
    loadBin(new URL('./core/speed-host-pipes.bin', import.meta.url))
      .then(() => setTimeout(go, 80))
      .catch(() => go());
  }
  choose();
  const { S, R } = await build(canvas, opts);
  const K = S.kitchen || null;
  const DURATION = LIST.reduce((a, { q }) => a + +q.dur, 0);
  const seg = [],
    cams = [];
  {
    let t0s = 0;
    LIST.forEach(({ q, k }, i) => {
      const dur = +q.dur,
        from = num(+q.from) && q.from !== null && q.from !== undefined ? +q.from : 0,
        rate = q.rate !== undefined && q.rate !== null && num(+q.rate) ? +q.rate : 1;
      const when = (s) => Math.max(0, from + rate * s);
      cams.push((s) => SS.shotCam(k, s));
      seg.push({ name: NEW[i], k: i, t0: t0s, t1: t0s + dur, from, rate, at: when });
      t0s += dur;
    });
  }
  const N = seg.length;
  const shots = seg.map((g) => ({ t0: g.t0, t1: g.t1, name: g.name, from: g.from, rate: g.rate }));
  let held = null;
  const at = (x) => {
    const t = num(x) ? clamp(x, 0, DURATION) : 0;
    let i = 0;
    while (i < N - 1 && t >= seg[i + 1].t0 - 1e-9) i++;
    const g = seg[i],
      s = clamp(t - g.t0, 0, g.t1 - g.t0);
    return { i, s, t: held !== null ? held : g.at(s) };
  };
  let W = 0,
    H = 0,
    aspect = 16 / 9,
    top = 1,
    __rk = 1;
  const cap = given.maxPixels ?? SHOW.maxPixels;
  const size = (w, h, dpr) => {
    w = num(+w) && +w > 0 ? +w : 1280;
    h = num(+h) && +h > 0 ? +h : 720;
    dpr = num(+dpr) && +dpr > 0 ? +dpr : 1;
    let pw = w * dpr,
      ph = h * dpr;
    if (cap > 0) {
      top = Math.max(top, dpr);
      const lim = cap * (dpr / top) ** 2,
        k = Math.sqrt(lim / (pw * ph));
      if (k < 0.995) {
        pw *= k;
        ph *= k;
      }
    }
    const k = Math.max(1, 64 / Math.min(pw, ph)),
      m = Math.min(1, 4096 / Math.max(pw * k, ph * k));
    W = Math.max(16, Math.round(pw * k * m));
    H = Math.max(16, Math.round(ph * k * m));
    aspect = W / H;
    R.resize(Math.max(16, Math.round(W * __rk)), Math.max(16, Math.round(H * __rk)));
  };
  size(given.width || canvas.width || 1280, given.height || canvas.height || 720, given.width ? given.dpr || 1 : 1);
  const authored = (i, s) => {
    let c = null;
    const g = seg[i];
    try {
      c = cams[g.k](s);
    } catch (e) {
      c = null;
    }
    if (!c || !vec(c.position) || !vec(c.target) || !(c.fovY > 0)) c = SS.shotCam(g.k, 0);
    return c;
  };
  const fit = (c) =>
    aspect < 0.999 ? { ...c, fovY: Math.min(2.6, scaleFov(c.fovY, 1 / aspect)), squareFov: c.fovY } : c;
  const focusOf = (t, c) => (c.focusDistance > 0 ? c.focusDistance : dist(c.position, c.target));
  const memo = new Map();
  const publicCam = (x) => {
    const { i, s, t } = at(x),
      key = i + ':' + s;
    let m = memo.get(key);
    if (!m) {
      const c = authored(i, s);
      m = { c, focus: focusOf(t, c) };
      if (memo.size > 2000) memo.clear();
      memo.set(key, m);
    }
    const c = fit(m.c),
      o = { position: vec(c.position), target: vec(c.target), fovY: c.fovY, focusDistance: m.focus, shot: i };
    for (const k in c) if (!(k in o) && k !== 'up' && k !== 'squareFov' && typeof c[k] !== 'function') o[k] = c[k];
    if (vec(c.up)) o.up = vec(c.up);
    return o;
  };
  let t = 0,
    free = null;
  const current = () => {
    const s = at(t),
      a = authored(s.i, s.s),
      c = fit(a);
    if (!free) return { ...s, cam: c };
    const p = free.position || vec(c.position),
      q = free.target || vec(c.target),
      fov = free.fovY || c.fovY;
    if (
      !free.extra &&
      dist(p, c.position) < 1e-6 &&
      dist(q, c.target) < 1e-6 &&
      Math.abs(fov - c.fovY) < 1e-6 &&
      (!free.focus ||
        Math.abs(free.focus - publicCam(t).focusDistance) < 1e-4 ||
        Math.abs(free.focus - (a.focusDistance || 0)) < 1e-4)
    )
      return { ...s, cam: c };
    const cam = { ...c, position: p, target: q, fovY: fov, focusDistance: free.focus || dist(p, q) };
    delete cam.path;
    delete cam.shift;
    delete cam.roll;
    delete cam.up;
    if (free.extra) {
      delete cam.view;
      delete cam.setup;
      delete cam.lens;
      delete cam.look;
      delete cam.calm;
      delete cam.calmT;
      Object.assign(cam, free.extra);
    }
    if (free.up) cam.up = free.up;
    if (aspect < 0.999) cam.squareFov = scaleFov(fov, aspect);
    else delete cam.squareFov;
    return { ...s, cam };
  };
  const streams = [];
  const watch = (o) => {
    if (!o || typeof o !== 'object') return;
    let st = null;
    try {
      st = typeof o.store === 'function' ? o.store() : o.store && typeof o.store === 'object' ? o.store : null;
    } catch (e) {
      st = null;
    }
    const src =
      st && typeof st.has === 'function' && typeof st.readyAt === 'function'
        ? st
        : typeof o.has === 'function' && typeof o.readyAt === 'function'
          ? o
          : null;
    if (src) {
      if (!streams.some((s) => s.src === src))
        streams.push({ src, has: (x) => src.has(x), wait: (x) => src.readyAt(x), over: false });
      return;
    }
    if (typeof o.readyAt === 'function') return;
    let r = null;
    try {
      r = typeof o.ready === 'function' ? null : o.ready;
    } catch (e) {
      r = null;
    }
    if (r && typeof r.then === 'function') {
      const s = { src: o, has: () => s.over, wait: () => r, over: false };
      streams.push(s);
    }
  };
  if (K) {
    watch(K.fire);
    if (K.fgpu && typeof K.fgpu.readyAt === 'function') watch(K.fgpu);
    watch(K.food);
  }
  for (const o of [].concat(S.streams || [], R.streams || [])) watch(o);
  for (const s of streams)
    Promise.resolve()
      .then(() => s.src.ready)
      .catch(() => {})
      .then(() => {
        s.over = true;
      });
  await new Promise((r) => setTimeout(r, 0));
  const streaming = !!(S.prod ? S.prod.stream : K && K.O && K.O.fireOpts && K.O.fireOpts.stream);
  const missing = (x) => {
    let L = null;
    for (const s of streams) {
      if (s.over) continue;
      let ok = true;
      try {
        ok = s.has(x);
      } catch (e) {
        ok = true;
      }
      if (!ok)
        (L ||= []).push(
          Promise.resolve()
            .then(() => s.wait(x))
            .then(
              (v) => {
                if (v === false || !s.has(x)) s.over = true;
              },
              () => {
                s.over = true;
              },
            ),
        );
    }
    return L && Promise.all(L);
  };
  let last = null,
    cuts = 0,
    waits = 0;
  const reset = () => {
    cuts++;
    const call = (o) => {
      if (!o) return;
      for (const k of ['resetHistory', 'resetTemporal'])
        if (typeof o[k] === 'function') {
          try {
            o[k]();
          } catch (e) {
            /* optional */
          }
          return;
        }
    };
    call(R);
    for (const p of R.passes || []) call(p);
    shim.taaReset = false;
  };
  let frameMs = 0,
    cpuMs = 0,
    doneAt = 0,
    drawn = 0,
    inflight = 0,
    disposed = false,
    shown = null;
  let __bud = null;
  if (__dq)
    try {
      __bud = __dense.start(__dq, {
        S,
        R,
        shots,
        scale: (k) => {
          __rk = k;
          R.resize(Math.max(16, Math.round(W * k)), Math.max(16, Math.round(H * k)));
          reset();
        },
      });
    } catch (e) {
      console.warn('frame budget off: ' + e);
    }
  const sync = () => (R.sync ? Promise.resolve(R.sync()) : Promise.resolve());
  const draw = (f) => {
    if (disposed) return null;
    if (
      shim.taaReset ||
      (last &&
        (held !== null
          ? Math.abs(f.t - last.t) > 0.25 || dist(f.cam.position, last.cam.position) > 1
          : f.i !== last.i || f.s < last.s || f.s - last.s > 0.25 || dist(f.cam.position, last.cam.position) > 1))
    )
      reset();
    last = f;
    if (__bud) {
      const pl = S.speed && S.speed.plates;
      __bud.before(t, f.i, !(pl && pl.matches && pl.matches(f.cam, f.t)), cuts !== __bud.cuts, __bud.still, f.cam);
      __bud.cuts = cuts;
    }
    const a = performance.now();
    const out = R.draw(f.t, f.cam);
    const cpu = performance.now() - a;
    if (__bud) __bud.after();
    drawn++;
    shown = { t, free, W, H };
    if (R.sync && inflight < 4) {
      inflight++;
      sync().then(
        () => {
          inflight--;
          const b = performance.now(),
            ms = Math.max(cpu, b - Math.max(a, doneAt));
          doneAt = b;
          if (ms < 1000) {
            frameMs = frameMs ? frameMs * 0.9 + ms * 0.1 : ms;
            cpuMs = cpuMs ? cpuMs * 0.9 + cpu * 0.1 : cpu;
          }
        },
        () => {
          inflight--;
        },
      );
    }
    return out;
  };
  const render = () => {
    if (disposed) return undefined;
    const f = current(),
      w = missing(f.t);
    if (w) {
      waits++;
      return w.then(() => render());
    }
    const pl = S.speed && S.speed.plates;
    if (pl && pl.prebaked && typeof pl.ensureShot === 'function') {
      const matched = pl.matches(f.cam, f.t);
      if (matched) {
        const sReady = pl.shots().some((s) => s.name === seg[f.i]?.name);
        if (!sReady) return pl.ensureShot(f.cam, f.t).then(() => render());
      } else if (S.stall2 && S.stall2.needsFullLive && S.stall2.needsFullLive()) {
        return S.stall2.ensureFullLive().then(() => render());
      }
    }
    draw(f);
    return undefined;
  };
  const flare = () => {
    const m = SHOW.flare;
    if (!m) return null;
    const i = clamp(m.shot || 0, 0, N - 1),
      g = seg[i],
      len = g.t1 - g.t0;
    let x = m.x,
      y = m.y,
      s = m.size;
    try {
      const c = fit(authored(i, m.t + m.span / 2)),
        B = basis(c),
        th = Math.tan(c.fovY / 2);
      let w = vec(m.at);
      try {
        const M = K.drive.wok(g.at(m.t));
        if (M && M.length >= 12 && [M[3], M[7], M[11]].every(num)) w = [M[3], M[7], M[11]];
      } catch (e) {}
      if (vec(m.pos)) w = vec(m.pos);
      let b = [9, 9, -9, -9];
      const add = (p, r) => {
        const d = [p[0] - c.position[0], p[1] - c.position[1], p[2] - c.position[2]],
          dt = (v) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2],
          z = dt(B.f);
        if (z < 0.1) return;
        const u = 0.5 + dt(B.r) / z / th / aspect / 2,
          v = 0.5 - dt(B.u) / z / th / 2,
          e = r / z / th / 2;
        b = [
          Math.min(b[0], u - e / aspect),
          Math.min(b[1], v - e),
          Math.max(b[2], u + e / aspect),
          Math.max(b[3], v + e),
        ];
      };
      add(w, 0.22);
      add([w[0], w[1] + 0.3, w[2]], 0.25);
      add([w[0], w[1] + 0.6, w[2]], 0.2);
      if (b[2] > b[0]) {
        x = (b[0] + b[2]) / 2;
        y = (b[1] + b[3]) / 2;
        s = Math.max((b[2] - b[0]) * 1.1, ((b[3] - b[1]) * 1.05) / (4 / 3));
      }
    } catch (e) {}
    const r3 = (v) => Math.round(v * 1000) / 1000;
    return {
      id: 'oil-flare',
      team: 'kitchen',
      what: 'Hot oil catches fire in the wok and flames rise from its rim',
      cause: 'Oil left heating over a fierce burner',
      t: r3(g.t0 + m.t),
      span: r3(Math.min(m.span, len - m.t)),
      x: r3(clamp(x, 0.05, 0.95)),
      y: r3(clamp(y, 0.05, 0.95)),
      size: r3(clamp(s, 0.3, 0.6)),
      kind: m.kind,
    };
  };
  const hooks = {};
  for (const p of R.passes || [])
    for (const k of Object.keys(p || {}))
      if (typeof p[k] === 'function' && k !== 'resize' && k !== 'dispose')
        (hooks[k] ||= []).push({ owner: p.name || 'pass' });
  const shim = { settings: { dofScale: 1 }, lights: (R.host && R.host.L) || S.lights || [], hooks, taaReset: false };
  const warmShots = [...seg.keys()].slice(1).concat(0);
  for (const i of warmShots) {
    const c = fit(authored(i, 0));
    R.draw(seg[i].at(0), c);
  }
  {
    for (const i of [0, 1]) {
      if (i < seg.length) {
        const g = seg[i],
          s = Math.min(1.8, (g.t1 - g.t0) * 0.6);
        R.draw(g.at(s), fit(authored(i, s)));
      }
    }
    R.draw(seg[0].at(0), fit(authored(0, 0)));
  }
  await sync();
  if (__bud) {
    const g = seg[0],
      c = fit(authored(0, 0));
    if (await __bud.probe((s) => R.draw(g.at(s), fit(authored(0, s))), W * H)) {
      R.draw(g.at(0), c);
      await sync();
    }
  }
  disposeWorkerPool();
  const loadMs = performance.now() - t0;
  let playing = false,
    prev = 0;
  const loop = async (now) => {
    if (!playing) return;
    t = (t + Math.min(0.1, Math.max(0, (now - prev) / 1000))) % DURATION;
    prev = now;
    await render();
    if (inflight > 1) await sync();
    if (playing) requestAnimationFrame(loop);
  };
  const ctrl = {
    duration: DURATION,
    world: S,
    R,
    renderer: shim,
    ctx: {
      shots,
      sceneTime: (x) => at(x).t,
      holdScene: (x) => {
        held = num(x) ? Math.max(0, x) : null;
        shown = null;
      },
    },
    setTime(x) {
      t = num(+x) ? clamp(+x, 0, DURATION) : 0;
      if (given.renderOnSet) render();
    },
    setCamera(k) {
      if (!k || typeof k !== 'object') {
        free = null;
        return;
      }
      try {
        const p = vec(k.position);
        let q = vec(k.target);
        if (!p && !q) {
          free = null;
          return;
        }
        if (p && q && dist(p, q) < 1e-4) q = [p[0] - 1, p[1], p[2]];
        let fov = +k.fovY;
        if (fov > Math.PI && fov < 180) fov = (fov * Math.PI) / 180;
        fov = fov > 0 && Number.isFinite(fov) ? clamp(fov, 0.02, 2.8) : 0;
        let up = vec(k.up);
        if (up) {
          const l = Math.hypot(...up);
          up = l > 1e-6 ? up.map((v) => v / l) : null;
          if (up && p && q) {
            const d = dist(p, q),
              c = Math.abs(((q[0] - p[0]) * up[0] + (q[1] - p[1]) * up[1] + (q[2] - p[2]) * up[2]) / d);
            if (c > 0.999) up = null;
          }
        }
        const fd = +(k.focusDistance ?? k.focusDist);
        free = {
          position: p,
          target: q,
          fovY: fov,
          focus: fd > 0 && Number.isFinite(fd) ? clamp(fd, 0.05, 1000) : 0,
          up,
        };
        if (k.free === true) {
          const e = {};
          for (const n in k)
            if (
              !['free', 'position', 'target', 'fovY', 'focusDistance', 'focusDist', 'up', 't', 'shot'].includes(n) &&
              k[n] !== undefined
            )
              e[n] = k[n];
          if (e.aperture !== undefined || e.shutter !== undefined)
            e.lens = {
              ...(e.aperture !== undefined ? { aperture: e.aperture } : {}),
              ...(e.shutter !== undefined ? { shutter: e.shutter } : {}),
              ...(e.lens || {}),
            };
          free.extra = e;
        }
      } catch (e) {
        free = null;
      }
    },
    getCamera(x = t) {
      return publicCam(x);
    },
    renderFrame: render,
    settle() {
      if (!shown || shown.t !== t || shown.free !== free || shown.W !== W || shown.H !== H) return render();
    },
    async captureFrame() {
      if (S.prod && S.prod.quality !== 'live' && R.capture) {
        const f = current();
        return R.capture(f.t, f.cam);
      }
      for (let w = missing(current().t); w; w = missing(current().t)) await w;
      const f = current();
      if (R.api && R.api.read) {
        if (__bud) __bud.still = true;
        let out;
        try {
          out = draw(f);
        } finally {
          if (__bud) __bud.still = false;
        }
        if (out) return R.api.read(out);
      }
      if (__bud) {
        const pl = S.speed && S.speed.plates;
        __bud.before(t, f.i, !(pl && pl.matches && pl.matches(f.cam, f.t)), true, true, f.cam);
      }
      return R.capture(f.t, f.cam);
    },
    sync,
    play() {
      if (!playing && !disposed) {
        playing = true;
        prev = performance.now();
        requestAnimationFrame(loop);
      }
    },
    pause() {
      playing = false;
    },
    setParticles(on) {
      R.particles = on;
    },
    resize(w, h, dpr = 1) {
      if (!disposed) size(w, h, dpr);
    },
    stats() {
      const s = at(t);
      return {
        frameMs: +frameMs.toFixed(2),
        cpuMs: +cpuMs.toFixed(2),
        fps: frameMs ? +(1000 / frameMs).toFixed(1) : 0,
        loadMs: Math.round(loadMs),
        width: W,
        height: H,
        quality: (S.prod && S.prod.quality) || opts.quality,
        streaming,
        waits,
        cuts,
        drawn,
        shot: seg[s.i].name,
        ...(__bud ? { budget: __bud.stats() } : {}),
      };
    },
    interactions() {
      const f = flare();
      return f ? [f] : [];
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const k of ['__fine', '__fineProduce']) {
        const o = globalThis[k];
        if (o && o.dispose) {
          try {
            o.dispose();
          } catch (e) {}
        }
      }
      playing = false;
      memo.clear();
      if (__bud) __bud.dispose();
      R.dispose();
    },
  };
  if (given.autoplay) ctrl.play();
  return ctrl;
}
