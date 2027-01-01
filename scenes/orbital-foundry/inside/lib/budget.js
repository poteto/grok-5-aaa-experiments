//
//
//
import { HOST, PLAN, OPTS } from './budget-plan.js';
import * as core from './budget-core.js';

const G = globalThis;
export const { SPLIT, mapQ, mapQLog } = core;
export function optionsFromUrl(search) {
  const o = {};
  try {
    const u = new URLSearchParams(search ?? G.location?.search ?? '');
    for (const k of ['q', 'reserve', 'k'])
      if (u.has(k)) {
        const v = u.get(k);
        o[k] = v.includes('=')
          ? Object.fromEntries(
              v.split(',').map((p) => {
                const [a, x] = p.split('=');
                return [a, +x];
              }),
            )
          : +v;
      }
    if (u.get('capture') === '1') o.capture = true;
    if (u.get('budget') === '0') o.off = true;
    if (u.has('budgetPlan')) Object.assign(o, { q: 0, log: false, test: false, inject: null });
    if (u.has('res')) o.resolution = u.get('res');
    if (u.has('onCut')) o.onCut = u.get('onCut').split(',').filter(Boolean);
    if (u.has('budgetLog')) o.log = u.get('budgetLog') !== '0';
    if (u.has('budgetTest')) o.test = u.get('budgetTest') !== '0';
    if (u.has('inject')) {
      const v = u.get('inject');
      o.inject = /x$/.test(v) ? { scale: parseFloat(v) } : +v;
    }
  } catch {}
  return o;
}
function readOpts() {
  const o = { ...(OPTS || {}), ...optionsFromUrl() },
    C = G.__cfg || {};
  if (C.q != null) o.q = C.q;
  if (C.reserve != null) o.reserve = C.reserve;
  if (typeof C.budget === 'number') o.q = C.budget;
  else if (C.budget && typeof C.budget === 'object') Object.assign(o, C.budget);
  return o;
}
export function createBudget(opt = {}) {
  const o = { host: HOST || 'out', plan: PLAN, ...opt };
  o.opts = { ...readOpts(), ...(opt.opts || {}) };
  if (o.opts.tune) o.tuning = { ...o.opts.tune, ...(opt.tuning || {}) };
  for (const k of ['targetMs', 'limitMs']) if (o.opts[k] != null && o[k] == null) o[k] = o.opts[k];
  return core.createBudget(o);
}

const KEY = 'of-budget-k-' + HOST;
const store = {
  get() {
    try {
      return +G.localStorage?.getItem(KEY) || 0;
    } catch {
      return 0;
    }
  },
  set(v) {
    try {
      G.localStorage?.setItem(KEY, String(v));
    } catch {}
  },
};

export const budget = G.__budget?.add ? G.__budget : (G.__budget = createBudget());
const now = () => performance.now();
//
if (budget._begin) budget._begin(false);
else if (!('warming' in budget)) {
  try {
    budget.warming = true;
    budget._begin = (c) => {
      try {
        budget.warming = true;
        budget.capture = !!c;
      } catch {}
    };
  } catch {}
}
const r2 = (v) => (v == null ? '' : Math.round(v * 100) / 100);

//
const COLS = [
  'frame',
  'wall',
  'host',
  'shot',
  't',
  'frameMs',
  'gpuMs',
  'cpuMs',
  'inFlight',
  'plannedMs',
  'estMs',
  'q',
  'plannedQ',
  'k',
  'state',
  'cut',
  'free',
  'injectMs',
  'left',
  'view',
];
function makeLog(max = 7200) {
  let rows = [],
    n = 0;
  const names = new Set();
  return {
    push(r) {
      r.frame = n++;
      for (const k in r.per) names.add(k);
      rows.push(r);
      if (rows.length > max + 600) rows = rows.slice(-max);
      return r;
    },
    rows: () => rows.slice(-max),
    clear() {
      rows = [];
    },
    csv(list = rows.slice(-max)) {
      const N = [...new Set([...names, ...list.flatMap((r) => Object.keys(r.per || {}))])];
      return (
        [
          COLS.concat(N.map((k) => 'q_' + k)).join(','),
          ...list.map((r) =>
            COLS.map((c) => r[c] ?? '')
              .concat(N.map((k) => r.per?.[k] ?? ''))
              .join(','),
          ),
        ].join('\n') + '\n'
      );
    },
  };
}

//
export function createGpuTimer(device) {
  const Q = device.queue;
  let fl = 0,
    last = 0,
    t0 = 0,
    prev = 0,
    out = [],
    dead = false,
    latest = {};
  return {
    begin() {
      const a = now();
      const f = { a, fm: prev ? a - prev : 0, fl };
      prev = a;
      t0 = f;
      return f;
    },
    end(tag) {
      const f = t0,
        s = now();
      f.s = s;
      fl++;
      //
      queueMicrotask(() =>
        Q.onSubmittedWorkDone().then(
          () => {
            fl--;
            if (dead) return;
            const d = now();
            const x = {
              gpuMs: d - Math.max(s, last),
              cpuMs: s - f.a,
              inFlight: f.fl,
              frameMs: f.fm,
              latMs: d - f.a,
              ...(tag || {}),
            };
            last = d;
            latest = x;
            out.push(x);
            if (out.length > 30) out.shift();
            tag?.done?.(x);
          },
          () => {
            fl--;
          },
        ),
      );
      return s - f.a;
    },
    take() {
      const o = out;
      out = [];
      return o;
    },
    read() {
      return latest;
    },
    get inFlight() {
      return fl;
    },
    async probe(fn, n = 3) {
      await Q.onSubmittedWorkDone();
      const a = now();
      for (let i = 0; i < n; i++) await fn(i);
      await Q.onSubmittedWorkDone();
      return (now() - a) / n;
    },
    dispose() {
      dead = true;
      out = [];
    },
  };
}

//
function hub() {
  try {
    const top = G.joinRealm && G.parent && G.parent !== G ? G.parent : G;
    const h = (top.__budgetHosts ||= {});
    Object.defineProperty(h, '$', { value: h.$ || {}, configurable: true });
    return h;
  } catch {
    return Object.defineProperty({}, '$', { value: {} });
  }
}

export function begin(capture) {
  budget._begin?.(!!capture);
}

export function attach(eng, device, capture) {
  const b = budget,
    O = readOpts(),
    cap = !!capture || !!O.capture;
  if (b._detach) b._detach();
  if (b._attach) b._attach(cap, 'paced');
  else
    try {
      b.warming = false;
    } catch {}
  const R = eng.render,
    S = eng.settle,
    X = eng.reset,
    Z = eng.resize,
    D = eng.dispose;
  const timer = cap || !device ? null : createGpuTimer(device),
    log = makeLog();
  const H = hub();
  H[b.host] = b;
  const peers = () => Object.values(H).filter((p) => p && p !== b);
  let last = null,
    cut = false,
    gap = false,
    wall = 0,
    cam = null,
    test = null,
    testP = null,
    names = [],
    saved = 0,
    epoch = 0,
    burst = 0,
    run = 0;
  const remember = !cap && O.k == null && O.remember === true;
  if (remember && b._setK) {
    const k = store.get();
    if (k > 0.7 && k < 2) b._setK(k);
  }
  const planned = () => (b._planned ? b._planned() : (b.stats().plannedMs ?? 0));
  const loadTest = () =>
    (testP ||= import('./budget-test.js')
      .then((m) => m.setup({ b, eng, device, capture: cap, opts: O, plan: PLAN }))
      .then((x) => (test = x)));
  const own = (v) => {
    saved = Infinity;
    return loadTest().then((x) => x.inject(v));
  };
  b._inject = own;
  b._log = log;
  b._eng = eng;
  b._device = device;
  b.hosts = H;
  //
  b.inject = (v) => {
    for (const p of peers()) if (b.host === 'out') p._inject?.(v);
    return own(v);
  };
  b.test = (o) => loadTest().then((x) => x.consumers(o));
  b.log = (o) => {
    if (o === 'clear') {
      log.clear();
      for (const p of peers()) p._log?.clear();
      return [];
    }
    const all = o === 'all' || o?.all || (o === 'csv' && peers().length);
    const rows = all
      ? [
          log,
          ...peers()
            .map((p) => p._log)
            .filter(Boolean),
        ]
          .flatMap((l) => l.rows())
          .sort((x, y) => x.wall - y.wall)
      : log.rows();
    return o === 'csv' || o?.csv ? log.csv(rows) : rows;
  };
  b.csv = () => b.log('csv');
  //
  b.summary = (rows = log.rows()) => {
    const G2 = new Map(),
      avg = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 1000) / 1000 : null);
    for (const r of rows) {
      const k = r.view || (r.free ? r.shot + ':free' : r.shot);
      if (!G2.has(k)) G2.set(k, []);
      G2.get(k).push(r);
    }
    const o = {};
    for (const [k, R] of G2) {
      const per = {},
        cper = {},
        fm = R.slice(1)
          .map((r) => +r.frameMs)
          .filter((v) => v > 0 && v < 400),
        ms = avg(fm);
      for (const n of Object.keys(R[R.length - 1].per || {})) {
        per[n] = avg(R.map((r) => r.per[n] ?? 0));
        if (R[0].cper) cper[n] = avg(R.map((r) => r.cper?.[n] ?? 0));
      }
      o[k] = {
        host: R[0].host,
        shot: R[0].shot,
        view: R[0].view || null,
        frames: R.length,
        fps: ms ? Math.round(10000 / ms) / 10 : null,
        liveMs: avg(R.map((r) => r.estMs).filter((v) => v !== '')),
        gpuMs: avg(R.map((r) => r.gpuMs).filter((v) => v !== '')),
        liveQ: avg(R.map((r) => r.q)),
        captureQ: avg(R.map((r) => +r.plannedQ || 0)),
        maxGap: Math.round(Math.max(...R.map((r) => Math.abs(r.q - (+r.plannedQ || 0)))) * 1000) / 1000,
        per,
        capturePer: cper,
      };
    }
    return o;
  };
  //
  //
  let tape = null,
    tapeAt = null;
  b.replay = (rows) => {
    tapeAt = null;
    tape = rows
      ? rows
          .filter((r) => r && r.per && (!r.host || r.host === b.host))
          .slice()
          .sort((x, y) => x.t - y.t)
      : null;
    if (!tape?.length) {
      tape = null;
      b.fix(null);
      return 0;
    }
    return tape.length;
  };
  const follow = (t, free) => {
    let lo = 0,
      hi = tape.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      tape[m].t < t ? (lo = m + 1) : (hi = m);
    }
    let r = tape[lo];
    if (lo > 0 && t - tape[lo - 1].t < r.t - t) r = tape[lo - 1];
    if (!!r.free !== !!free) {
      let d = 1e9;
      for (const x of tape)
        if (!!x.free === !!free && Math.abs(x.t - t) < d) {
          d = Math.abs(x.t - t);
          r = x;
        }
    }
    const s = { ...r.per, '*': r.q },
      key = JSON.stringify(s);
    if (key !== tapeAt) {
      tapeAt = key;
      b.fix(s);
    }
  };
  const origin = G.performance?.timeOrigin || 0;
  const jumped = (c) => {
    if (!c?.position) return false;
    const p = cam;
    cam = { p: [...c.position], g: [...c.target], f: c.fovY };
    if (!p) return false;
    const d = Math.hypot(c.position[0] - p.p[0], c.position[1] - p.p[1], c.position[2] - p.p[2]),
      L = Math.hypot(c.target[0] - c.position[0], c.target[1] - c.position[1], c.target[2] - c.position[2]);
    return d > Math.max(2, L * 0.25) || Math.abs(c.fovY - p.f) / p.f > 0.15;
  };
  const record = (t, fm, fl, isCut) => {
    if (O.log === false) return null;
    if (!names.length || (log.n = (log.n || 0) + 1) % 30 === 0)
      names = b._consumers ? b._consumers().map((c) => c.name) : Object.keys(b.stats().perConsumer || {});
    let per;
    if (b.perQ) per = b.perQ();
    else {
      per = {};
      for (const n of names) per[n] = Math.round(b.qOf(n) * 1000) / 1000;
    }
    const cq = !cap && !tape && b.captureQ ? b.captureQ() : null;
    const st = b._S;
    return log.push({
      wall: Math.round(origin + now()),
      host: b.host,
      shot: b.shot,
      t: Math.round(t * 10000) / 10000,
      frameMs: r2(fm),
      gpuMs: '',
      cpuMs: '',
      inFlight: fl,
      plannedMs: r2(planned()),
      estMs: st?.est != null ? r2(st.est) : '',
      q: Math.round(+b.q * 1000) / 1000,
      plannedQ: b._pq ? Math.round(b._pq() * 1000) / 1000 : '',
      k: b._k ? Math.round((b._kc ? b._kc() : b._k()) * 1000) / 1000 : '',
      state: b.state ?? '',
      cut: isCut ? 1 : 0,
      free: b.free ? 1 : 0,
      injectMs: test ? r2(test.ms()) : 0,
      left: r2(b.left?.() ?? b.spareMs?.()),
      view: b.viewId || '',
      per,
      ...(cq ? { cper: cq.per } : {}),
    });
  };
  const film = (t) => {
    try {
      return eng.camAt(t, eng.__txh?.aspect?.() || 16 / 9);
    } catch {
      return null;
    }
  };
  const isFree = (t, c) => {
    const f = film(t);
    if (!f || !c?.position) return false;
    const d = (x, y) => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
    return d(f.position, c.position) > 1e-4 || d(f.target, c.target) > 1e-4 || Math.abs(f.fovY - c.fovY) > 1e-4;
  };
  const look = (t, c, free) => {
    //
    if (free === undefined && c && b.viewAt?.(c, t) && isFree(t, c)) free = true;
    if (tape) follow(t, free);
    return free ? { free: true, cam: c, film: film(t) } : { free: false, cam: null };
  };
  eng.render = function (t, c, target, profile, free) {
    if (profile) return R.call(this, t, c, target, profile, free);
    const dt = last == null ? 0 : t - last,
      shot0 = b.shot;
    if (cap || !timer) {
      b.frame({ t, dt, ...look(t, c, free), cut });
      cut = false;
      last = t;
      if (test) c = test.cam(c);
      if (O.log === true || test) record(t, 0, 0, false);
      return R.call(this, t, c, target, profile, free);
    }
    const a = now(),
      fm = wall ? a - wall : 0;
    wall = a;
    //
    if (fm > 400) {
      gap = 2;
      epoch++;
      run = 0;
    }
    //
    if (H.$.active !== b.host) {
      if (!H.$.active || ++run > 4) {
        if (H.$.active) {
          gap = 2;
          epoch++;
        }
        H.$.active = b.host;
        run = 0;
      } else {
        gap = true;
        epoch++;
        if (run === 1 && b._setK && H.$.k) b._setK(H.$.k);
      }
    } else run = 0;
    //
    if (burst > 0) {
      if (fm < 6 || burst > 64) {
        gap = true;
        epoch++;
        burst = Math.min(burst, 64) - 1;
      } else burst = 0;
    }
    const jump = jumped(c) && !!free;
    if (jump) {
      gap = true;
      epoch++;
    }
    const samples = timer.take().filter((s) => s.epoch === epoch);
    const isCut = cut || dt < -0.05 || dt > 0.25;
    if (isCut) epoch++;
    const f = { t, dt, shot: undefined, cut, ...look(t, c, free), frameMs: fm, gap, jump, inFlight: timer.inFlight };
    if (b._attach) f.samples = isCut ? [] : samples;
    else {
      const s = samples[samples.length - 1];
      f.gpuMs = s ? s.gpuMs : null;
      f.cpuMs = s?.cpuMs;
      f.shot = b.shot;
    }
    cut = gap = false;
    last = t;
    b.frame(f);
    if (H.$.active === b.host && b._seen?.() > 60) {
      H.$.k = b._k();
      if (remember && a - saved > 5000) {
        saved = a;
        store.set(H.$.k.toFixed(3));
      }
    }
    const fr = timer.begin();
    const row = record(t, fm, fr.fl, isCut || shot0 !== b.shot);
    if (test) c = test.cam(c);
    const r = R.call(this, t, c, target, profile, free);
    if (test) test.burn(planned());
    const cpu = timer.end({
      planned: planned(),
      epoch,
      done:
        row &&
        ((x) => {
          row.gpuMs = r2(x.gpuMs);
        }),
    });
    if (row) row.cpuMs = r2(cpu);
    return r;
  };
  if (S)
    eng.settle = function (t, c, ...a) {
      if (cap || cut || last == null || Math.abs(t - last) > 0.25) {
        b.frame({
          t,
          cut,
          ...look(t, c, isFree(t, c) || (c && b.viewAt?.(c, t) && b.viewAt(c, t) === b.viewId) || false),
        });
        if (cap) {
          cut = false;
          last = t;
        }
      }
      if (!cap) {
        gap = true;
        epoch++;
        burst = 65;
      }
      return S.call(this, t, test ? test.cam(c) : c, ...a);
    };
  if (X)
    eng.reset = function (...a) {
      cut = true;
      return X.apply(this, a);
    };
  if (Z)
    eng.resize = function (...a) {
      gap = true;
      epoch++;
      return Z.apply(this, a);
    };
  b._detach = () => {
    timer?.dispose();
    test?.dispose();
    if (H[b.host] === b) delete H[b.host];
  };
  if (D)
    eng.dispose = function (...a) {
      b._detach();
      return D.apply(this, a);
    };
  if (O.test) loadTest().then((x) => x.consumers(O.test === true ? {} : O.test));
  if (O.inject != null) own(O.inject);
}
