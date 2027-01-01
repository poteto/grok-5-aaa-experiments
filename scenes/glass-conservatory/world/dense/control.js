import * as B from './budget/index.js';
import { PLAN } from './plan.js';
import * as levers from './levers.js';
import { estimator } from './timing.js';
import { spare } from './spare.js';

const STARTS = [0, 6, 10, 15.8, 21.4];

const onPath = (a, b) => {
  if (!a || !b || b.free) return false;
  if (
    Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]) > 0.05 ||
    Math.abs(a.fovY / b.fovY - 1) > 0.03
  )
    return false;
  const ax = a.target[0] - b.position[0],
    ay = a.target[1] - b.position[1],
    az = a.target[2] - b.position[2],
    bx = b.target[0] - b.position[0],
    by = b.target[1] - b.position[1],
    bz = b.target[2] - b.position[2];
  return (ax * bx + ay * by + az * bz) / (Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz) || 1) > 0.999;
};
function make(engine, o = {}) {
  const url = B.optionsFromUrl();
  const capture = !!engine.options?.capture || !!url.capture;
  let plan = PLAN.plan || undefined;
  if (plan && PLAN.free) {
    const F = PLAN.free,
      more = (F.shots || []).map((s) => (capture ? s : { ...s, min: -1 }));
    if (capture)
      more.push({
        name: 'free',
        start: 1e6,
        end: 1e6 + 1,
        min: -1,
        max: 1,
        keys: [
          {
            t: 0,
            q: F.q,
            ms: F.ms,
            p95: F.ms,
            curve: [
              [-1, F.ms - 1, F.ms - 1],
              [0, F.ms - 0.5, F.ms - 0.5],
              [1, F.ms, F.ms],
            ],
          },
        ],
      });
    plan = { ...plan, shots: [...plan.shots, ...more] };
  }
  return B.createBudget({
    targetMs: 15.5,
    limitMs: 16.7,
    reserveMs: PLAN.reserve,
    plan,
    key: 'glass-conservatory',
    tuning: PLAN.tuning,
    ...url,
    capture,
    ...o,
  });
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const along = (v, p) => {
  if (!v.from) return 0;
  let d = 0,
    l = 0;
  for (let i = 0; i < 3; i++) {
    const e = v.p[i] - v.from[i];
    d += (p[i] - v.from[i]) * e;
    l += e * e;
  }
  return Math.min(1, Math.max(0, d / (l || 1)));
};
const lerp3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const away = (v, c) => {
  if (!v.from) return Math.max(dist(v.p, c.position), dist(v.at, c.target));
  const k = along(v, c.position);
  return Math.max(dist(lerp3(v.from, v.p, k), c.position), dist(lerp3(v.fromAt, v.at, k), c.target));
};

export function viewAt(c, t) {
  let best = null,
    bd = 0.3;
  for (const v of PLAN.free?.views || []) {
    if (!v.name || Math.abs(v.t - t) > 3) continue;
    if (v.from && along(v, c.position) > 0.8) continue;
    const d = away(v, c);
    if (d < bd) {
      bd = d;
      best = v;
    }
  }
  return best;
}
const viewT = (v, c) => v.start + (v.from ? along(v, c.position) * v.len : 0);
const texCost = () => ({
  ...(PLAN.cost?.textures ? { cost: PLAN.cost.textures } : {}),
  weight: PLAN.weight?.textures ?? 1.5,
});
export async function ready(engine, r, D, ctrl) {
  try {
    levers.release(engine, r);
  } catch (e) {
    D.log.push('release: ' + (e?.stack || e));
  }
  if (!PLAN.plan && !D.query.has('budget') && !D.query.has('q')) return;
  const path = r.spdPath || ((t) => ctrl.getCamera(t));
  if (D.stillShots) D.stillShots = D.stillShots.filter((id) => r.spdStill?.shots?.some((s) => s.id === id && s.on));
  const b = (D.budget = make(engine));
  const url = B.optionsFromUrl(),
    steady = !!engine.options?.capture || !!url.capture || url.q != null || !!url.off;
  let timer = (D.timer = null);
  const est = (D.est = estimator(PLAN.estimate || {}));
  if (url.k != null) est.k = url.k;
  let shot = -1,
    free = false,
    force = true,
    scaleTo = r.scale,
    fixed = url.q != null,
    quiet = 0,
    known = null,
    prevT = -1,
    prevC = null,
    filling = 0,
    fillLeft = 0,
    repeat = false,
    rested = false;
  const cuts = [];
  const apply = (jump) => {
    if (jump) for (const f of cuts) f();
  };
  const handles = (D.handles = {}),
    specs = (D.specs = {});
  const reg = (c) => {
    specs[c.name] = c;
    return (handles[c.name] = b.add(c));
  };
  for (const c of levers.consumers(engine, r, D, {
    scale: (s) => {
      scaleTo = s;
    },
    onCut: (f) => cuts.push(f),
  }))
    reg(c);
  if (D.ownsGi) {
    const add = b.add;
    b.add = (c) => (c?.name === 'gi' ? handles.gi : add(c));
  }
  const T = engine.fine || r.fine;
  if (T?.quality) {
    let ahead = null,
      at = -1e9;
    const view = {
      add: (c) => reg({ ...c, min: -1, max: 1, rate: 0.5 }),
      get generating() {
        return steady || fixed || filling > 0 || b.generating;
      },
      spareMs: () => (filling > 0 && !steady && !fixed ? 1.3 : steady || fixed ? 1 : b.spareMs()),
      ahead: (s) => {
        if (free) return null;
        const n = performance.now();
        if (!ahead || n - at > 250) {
          at = n;
          ahead = b.ahead(s);
          if (ahead && !(+ahead.shot >= 0)) ahead = b.ahead(0);
        }
        return ahead;
      },
    };
    if (T.attach) T.attach(view, texCost());
    else view.add({ ...T.quality, ...texCost() });
  }
  const ease = (D.spare = D.query.get('spare') === '0' ? null : spare(engine));
  const render = ctrl.renderFrame;
  let wall = performance.now(),
    dead = false,
    armed = false,
    last = -1;
  r.frameHooks.unshift((c, t) => {
    if (!armed || dead || !c) return;
    armed = false;
    try {
      const a = path(t),
        id = a.shot ?? 0,
        off = !onPath(a, c),
        R = r.temporal;
      if (ease && (off !== free || force)) ease.set(off);
      const resized = R.reset && R.reason === 'resize',
        seek = R.reset && R.reason !== 'cut' && !resized;
      let cut = id !== last || off !== free || force || seek || (off && R.reset && R.reason === 'cut');
      if (cut) known = off ? viewAt(c, t) : null;
      else if (known && away(known, c) > 1.2) {
        known = null;
        cut = true;
      } else if (off && !steady && !known) {
        const v = viewAt(c, t);
        if (v && !v.from) {
          known = v;
          cut = true;
        }
      }
      const now = performance.now(),
        gap = now - wall,
        dt = Math.min(0.1, Math.max(0, gap / 1000));
      wall = now;
      const again =
        !cut &&
        !resized &&
        timer &&
        prevT === t &&
        prevC &&
        prevC[0] === c.position[0] &&
        prevC[1] === c.position[1] &&
        prevC[2] === c.position[2] &&
        prevC[3] === c.target[0] &&
        prevC[4] === c.target[1] &&
        prevC[5] === c.target[2] &&
        prevC[6] === c.fovY;
      prevT = t;
      prevC = [c.position[0], c.position[1], c.position[2], c.target[0], c.target[1], c.target[2], c.fovY];
      if (again && !D.feedStill) {
        repeat = true;
        return;
      }
      if (timer && !cut && ((gap > 100 && gap > 4 * Math.max(16.7, b.measuredMs || 0)) || gap > 250 || rested)) {
        timer.flush?.();
        quiet = Math.max(quiet, 2);
        est.cut();
      }
      rested = false;
      shot = id;
      free = off;
      last = id;
      force = false;
      if (cut || resized) {
        timer?.flush?.();
        quiet = 6;
        est.cut();
      } else if (quiet > 0 && --quiet === 0) timer?.flush?.();
      if (cut) {
        fillLeft = off && T?.stats ? 2 : 0;
        filling = 0;
      }
      if (fillLeft > 0) {
        fillLeft -= dt;
        const was = filling;
        filling = T?.stats?.pending > 0 || T?.wake || cut ? 0.2 : Math.max(0, filling - dt);
        if (fillLeft <= 0) filling = 0;
        if (was > 0 && !filling) {
          timer?.flush?.();
          quiet = Math.max(quiet, 3);
          est.cut();
        }
      }
      if (burst && timer && !cut) return;
      const m = timer && !burst ? timer.read() : { gpuMs: null };
      if (timer && (quiet > 0 || cut || filling > 0)) {
        m.gpuMs = null;
        m.missed = false;
        m.saturated = false;
        if (fillLeft > 0) {
          m.inFlight = Math.min(m.inFlight || 0, 1);
          m.frameMs = Math.min(m.frameMs || 0, 16.7);
          m.cpuMs = Math.min(m.cpuMs || 0, 8);
        }
      } else if (timer && m.gpuMs != null) {
        m.rawMs = timer.rawMs;
        est.follow(b.k);
        m.gpuMs = est.read(m, timer.rawMs, cut ? null : b.expectedMs());
      } else if (timer) est.read(m, 0, null);
      const f = {
        ...m,
        t: known ? viewT(known, c) : t,
        dt: steady ? R.dt || 0 : dt,
        shot: known ? known.name : off ? 'free' : id,
        cut,
        triangles: r.stats.triangles,
        pages: T?.stats?.live || 0,
      };
      b.frame(f);
      D.frames = (D.frames || 0) + 1;
      D.onFrame?.(b, f);
      apply(cut);
    } catch (e) {
      dead = true;
      D.log.push('control: ' + (e?.stack || e));
    }
  });
  let burst = false;
  const settle = ctrl.settle;
  if (settle)
    ctrl.settle = function () {
      burst = true;
      const was = T?.always,
        fill = !!T && !was && !steady && !dead && free && (T.stats?.pending > 0 || T.busy);
      try {
        if (fill) {
          T.always = true;
          T.dirty = true;
        }
        return settle.apply(this, arguments);
      } finally {
        if (fill) T.always = was;
        burst = false;
        timer?.flush?.();
        quiet = Math.max(quiet, 2);
      }
    };
  const stamp = () => {
    const s = engine.frameStamp;
    engine.frameStamp = 0;
    return s || undefined;
  };
  ctrl.renderFrame = function () {
    if (scaleTo !== r.scale && !dead) {
      r.scale = scaleTo;
      r.resize(r.ow, r.oh);
      ctrl.resetHistory('resize');
    }
    if (!timer && !steady && !dead) timer = D.timer = B.createGpuTimer(engine.device, PLAN.timer || {});
    armed = true;
    const T = burst ? null : timer;
    repeat = false;
    T?.begin(stamp());
    try {
      const o = render.apply(this, arguments);
      D.extra?.();
      return o;
    } finally {
      armed = false;
      T?.end();
      if (repeat) rested = true;
    }
  };
  D.fix = (q, res, at) => {
    fixed = q != null;
    b.setFixed(q, res, at);
    force = true;
  };
  D.stats = () => ({
    ...b.stats(),
    dense: D.drawn(),
    free,
    shot,
    view: known?.name || null,
    scale: r.scale,
    still: !!r.spdStill?.live,
  });
  const stats0 = ctrl.stats;
  if (stats0)
    ctrl.stats = function () {
      const o = stats0.apply(this, arguments);
      if (o && !dead) {
        const s = b.stats();
        o.budget = {
          q: +s.q.toFixed(3),
          ms: +s.measuredMs.toFixed(2),
          k: +s.k.toFixed(3),
          state: s.state,
          live: !!timer,
          frames: D.frames || 0,
          missed: s.missed,
          step: s.resolution.step,
        };
      }
      return o;
    };
  D.probe = async (id = PLAN.probe?.shot ?? 0, quick = false) => {
    if (steady || !b.measureK || !PLAN.plan) return null;
    const t0 = ctrl.getTime(),
      P = PLAN.probe || {},
      at = P.shot === id && P.t != null ? P.t : STARTS[id] + 0.5,
      ref = (P.shot === id && P.ratio) || 1;
    const Q = engine.device.queue;
    const got = [];
    const scaled = {
      probe: async (fn, k) => {
        if (got.length === 3 && Math.abs(got[1] - got[2]) < 0.1 * Math.min(got[1], got[2]))
          return Math.min(got[1], got[2]);
        if (!got.length) k = Math.ceil(k / 2);
        await Q.onSubmittedWorkDone();
        const s = performance.now();
        for (let i = 0; i < k; i++) fn(i);
        await Q.onSubmittedWorkDone();
        const v = (performance.now() - s) / k / ref;
        got.push(v);
        return v;
      },
    };
    shot = id;
    free = false;
    ease?.set(false);
    let n = 0;
    try {
      const draw = (i, t) => {
        if (i === 0) apply(true);
        ctrl.setTime(t + (n++ % 24) / 120);
        render.call(ctrl);
        D.extra?.();
      };
      const once = () => ((got.length = 0), b.measureK(scaled, draw, { shot: id, t: at, frames: 12 }));
      let k = null;
      if (quick) {
        let v = 0,
          c = 0;
        const short = {
          probe: async (fn) => {
            if (c > 1) return v;
            const m = c++ ? 8 : 3;
            await Q.onSubmittedWorkDone();
            const s = performance.now();
            for (let i = 0; i < m; i++) fn(i);
            await Q.onSubmittedWorkDone();
            return (v = (performance.now() - s) / m / ref);
          },
        };
        k = await b.measureK(short, draw, { shot: id, t: at, frames: 8 });
        if (k == null) return null;
        if (!(v > 0) || k > 1.06) k = null;
      }
      if (k == null) k = await once();
      for (let i = 0; i < 2 && k > 1.06; i++) {
        const k2 = await once();
        if (k2 == null) break;
        const done = k2 > k * 0.97;
        k = Math.min(k, k2);
        b.setK(k);
        if (done) break;
      }
      if (k != null) est.k = k;
      return k;
    } finally {
      ctrl.setTime(t0);
      ctrl.resetHistory('init');
      force = true;
      last = -1;
    }
  };
  if (!steady && url.k == null) D.k0 = await D.probe(undefined, true);
  const dispose = ctrl.dispose;
  ctrl.dispose = function () {
    dead = true;
    try {
      timer?.dispose?.();
    } catch {}
    return dispose.apply(this, arguments);
  };
}
