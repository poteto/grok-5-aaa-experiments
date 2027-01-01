import '../../join-share/files.js';
// Starts compiling the pipelines this interior is known to ask for as soon as its GPU device exists.
// Sits beneath every wrapper on the device. A later request with exactly the same source, layouts and settings
// receives the pipeline started early; any other request compiles as before.
// Early pipelines are built from source pruned to what their entry points reach. Pipelines that no recorded
// frame binds are compiled only if something binds them.
// Pruning and stand-in modules follow l1pipe.js and l1later.js.

export function hash(s) {
  let a = 0x811c9dc5,
    b = 5381,
    c = 0x9747b28c;
  for (let i = 0; i < s.length; i++) {
    const x = s.charCodeAt(i);
    a = Math.imul(a ^ x, 16777619);
    b = (Math.imul(b, 33) + x) | 0;
    c = Math.imul(c ^ x, 0x5bd1e995);
    c ^= c >>> 15;
  }
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36) + '.' + (c >>> 0).toString(36) + '.' + s.length;
}

const NO = Symbol('no');
const plain = (v) => {
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};
const KINDS = ['Compute', 'Render'],
  STAGES = ['vertex', 'fragment', 'compute'];
const NAMES = [
  'createShaderModule',
  'createBindGroupLayout',
  'createPipelineLayout',
  ...KINDS.flatMap((k) => [`create${k}PipelineAsync`, `create${k}Pipeline`]),
];
const EARLY = Symbol.for('of.pipesEarly');
const S = {
  on: false,
  raw: {},
  ids: new WeakMap(),
  mods: new Map(),
  dev: null,
  jobs: new Map(),
  rec: null,
  stats: null,
  taken: false,
  foreign: false,
};

function canon(v) {
  if (typeof v === 'function') throw NO;
  if (v === null || v === undefined || typeof v !== 'object') {
    if (typeof v === 'number' && !Number.isFinite(v)) throw NO;
    return JSON.stringify(v ?? null);
  }
  const i = S.ids.get(v);
  if (i !== undefined) return JSON.stringify(i);
  if (Array.isArray(v) || (ArrayBuffer.isView(v) && !(v instanceof DataView)))
    return '[' + Array.from(v, canon).join(',') + ']';
  if (!plain(v)) throw NO;
  return (
    '{' +
    Object.keys(v)
      .filter((k) => k !== 'label' && v[k] !== undefined)
      .sort()
      .map((k) => JSON.stringify(k) + ':' + canon(v[k]))
      .join(',') +
    '}'
  );
}
const keyOf = (p, v) => {
  try {
    return p + canon(v);
  } catch {
    return null;
  }
};
const modId = (code) => {
  let i = S.mods.get(code);
  if (i === undefined) {
    i = 'm' + hash(code);
    S.mods.set(code, i);
  }
  return i;
};
const labelOf = (d) =>
  String(d?.label || d?.compute?.entryPoint || d?.fragment?.entryPoint || d?.vertex?.entryPoint || '');

// ---- modules handed to the engine in place of the original source
const STAND = new WeakMap();
let dummy = 0;
function standIn(dev, d, get) {
  let m = get();
  if (!m || STAND.has(m))
    m = S.raw.createShaderModule.call(dev, { code: `const jf_stand = ${++dummy};`, label: d.label || '' });
  STAND.set(m, { code: d.code, label: d.label || '', m: null, make: S.raw.createShaderModule });
  return m;
}
function orig(dev, d) {
  let out = d;
  for (const s of STAGES) {
    const x = d?.[s]?.module && STAND.get(d[s].module);
    if (!x) continue;
    if (out === d) out = { ...d };
    x.m ||= x.make.call(dev, { code: x.code, label: x.label });
    out[s] = { ...d[s], module: x.m };
  }
  return out;
}

// ---- stand-ins for pipelines nobody binds
const L = new WeakMap(),
  B = new WeakMap();
let laterOn = false;
// pipelines the engine's own priming can leave alone: already drawn here, or deferred
const DONE = new WeakSet();
globalThis.__pipesDone = (p) => !!p && DONE.has(p);
const real = (x) => {
  if (!x.p) {
    if (globalThis.__pipesPhase !== 'debug') S.stats?.laterUsed.push(x.label);
    x.p = x.make.call(x.dev, x.desc());
  }
  return x.p;
};
const obj = (P, props) => {
  const o = Object.create(P);
  for (const k in props) Object.defineProperty(o, k, { value: props[k], writable: true, configurable: true });
  return o;
};
function installLater() {
  if (laterOn) return;
  laterOn = true;
  for (const C of [
    globalThis.GPUComputePassEncoder,
    globalThis.GPURenderPassEncoder,
    globalThis.GPURenderBundleEncoder,
  ]) {
    if (!C) continue;
    const P = C.prototype,
      sp = P.setPipeline,
      sg = P.setBindGroup;
    P.setPipeline = function (p) {
      const x = p && L.get(p);
      return sp.call(this, x ? real(x) : p);
    };
    P.setBindGroup = function (i, g) {
      const y = g && B.get(g);
      if (y) g = y.g ||= y.make();
      return arguments.length === 2 ? sg.call(this, i, g) : sg.apply(this, [i, g, ...[].slice.call(arguments, 2)]);
    };
  }
  const D = GPUDevice.prototype,
    cg = D.createBindGroup;
  D.createBindGroup = function (d) {
    const y = d && d.layout && d.layout.__jfLater;
    if (!y) return cg.call(this, d);
    const dev = this,
      e = { ...d, entries: [...d.entries] },
      o = obj(GPUBindGroup.prototype, { label: d.label || '' });
    B.set(o, { g: null, make: () => cg.call(dev, { ...e, layout: real(y.x).getBindGroupLayout(y.i) }) });
    return o;
  };
}
function later(dev, K, label, desc) {
  installLater();
  const x = { dev, label, desc, p: null, make: S.raw[`create${K}Pipeline`] };
  const o = obj(globalThis[`GPU${K}Pipeline`].prototype, {
    label,
    getBindGroupLayout: (i) =>
      x.p ? x.p.getBindGroupLayout(i) : obj(GPUBindGroupLayout.prototype, { label: '', __jfLater: { x, i } }),
  });
  L.set(o, x);
  DONE.add(o);
  return o;
}

// ---- one pipeline drawn as several
const PARTS = new WeakMap(),
  CUR = new WeakMap();
let partsOn = false;
function installParts() {
  if (partsOn) return;
  partsOn = true;
  const P = GPURenderPassEncoder.prototype,
    set = P.setPipeline,
    draw = P.draw;
  P.setPipeline = function (p) {
    const t = PARTS.get(p);
    if (t) CUR.set(this, t);
    else CUR.delete(this);
    return set.call(this, p);
  };
  P.draw = function () {
    const t = CUR.get(this);
    draw.apply(this, arguments);
    if (!t) return;
    for (let i = 1; i < t.length; i++) {
      set.call(this, t[i]);
      draw.apply(this, arguments);
    }
    set.call(this, t[0]);
  };
}
function join(list) {
  if (list.length > 1) {
    installParts();
    PARTS.set(list[0], list);
  }
  return list[0];
}

// ---- hooks
function hooks(R) {
  const H = {};
  H.createShaderModule = function (d) {
    const ok = this === S.dev && d && typeof d.code === 'string' && !d.compilationHints;
    if (ok && S.known) {
      const id = modId(d.code),
        m0 = S.known.get(id);
      if (m0) {
        const m = m0.pruned ? standIn(this, d, m0.get) : m0.get();
        if (m) {
          S.ids.set(m, id);
          return m;
        }
      }
    }
    const m = R.createShaderModule.call(this, d);
    if (ok) S.ids.set(m, modId(d.code));
    return m;
  };
  for (const [n, p] of [
    ['createBindGroupLayout', 'b'],
    ['createPipelineLayout', 'p'],
  ])
    H[n] = function (d) {
      const l = R[n].call(this, d);
      if (this === S.dev) {
        const k = keyOf(p, d);
        if (k) S.ids.set(l, k);
      }
      return l;
    };
  for (const K of KINDS) {
    const A = `create${K}PipelineAsync`,
      Y = `create${K}Pipeline`;
    const miss = (dev, d) => {
      if (S.stats && S.live) {
        S.stats.missed++;
        if (S.stats.misses.length < 20) S.stats.misses.push(labelOf(d));
      }
      return orig(dev, d);
    };
    H[A] = function (d) {
      if (this !== S.dev) return R[A].call(this, orig(this, d));
      const k = keyOf(K, d);
      if (S.rec) return S.rec(this, K, k, d, false);
      let j = k && S.jobs.get(k);
      if (j?.gated && !S.fitOk) j = null;
      if (!j || (j.given && !j.again)) {
        if (j?.q && j.share) {
          S.stats.hits++;
          return j.q.catch(() => R[A].call(this, orig(this, d)));
        }
        return R[A].call(this, miss(this, d));
      }
      if (j.given) return j.again();
      j.given = true;
      S.stats.hits++;
      if (S.holdAsk && (j.heavy || (S.holdAny && j.rel))) S.open();
      return j.get().catch(() => R[A].call(this, orig(this, d)));
    };
    H[Y] = function (d) {
      if (this !== S.dev) return R[Y].call(this, orig(this, d));
      const k = keyOf(K, d);
      if (S.rec) return S.rec(this, K, k, d, true);
      const j = k && S.jobs.get(k);
      if (j && !j.given) {
        if (j.p) {
          j.given = true;
          S.stats.hits++;
          return j.p;
        }
        if (j.now) {
          j.given = true;
          S.stats.hits++;
          return j.now();
        }
      }
      if (j?.p && j.share) {
        S.stats.hits++;
        return j.p;
      }
      if (j?.now) return j.now();
      return R[Y].call(this, miss(this, d));
    };
  }
  return H;
}

function install() {
  if (S.on || typeof GPUDevice === 'undefined') return S.on;
  const D = GPUDevice.prototype,
    R = S.raw;
  for (const n of NAMES) R[n] = D[n];
  const H = hooks(R);
  // layers/reflect asks whether the method beneath hands code on unchanged
  H.createShaderModule.reflectLate = true;
  H.createShaderModule.reflectThrough = R.createShaderModule.reflectLate
    ? !!R.createShaderModule.reflectThrough
    : /\[native code\]/.test(Function.prototype.toString.call(R.createShaderModule));
  for (const n of NAMES) D[n] = H[n];
  return (S.on = true);
}

// A device lent by another realm (or wrapped on the instance) does not pass through this realm's prototype.
function adopt(dev) {
  if (dev instanceof GPUDevice && !NAMES.some((n) => Object.hasOwn(dev, n))) return;
  S.foreign = true;
  const R = {};
  for (const n of NAMES) R[n] = dev[n];
  S.raw = R;
  const H = hooks(R);
  for (const n of NAMES)
    dev[n] = function (d) {
      return H[n].call(dev, d);
    };
  const W = globalThis[Symbol.for('of.gpuwatch')];
  if (W?.make) {
    const mk = W.make;
    W.make = function (d) {
      return this === dev ? H.createShaderModule.call(dev, d) : mk.call(this, d);
    };
  }
}

function onDevice(fn) {
  const A = GPUAdapter.prototype,
    rd = A.requestDevice;
  A.requestDevice = async function (...a) {
    const d = await rd.apply(this, a);
    if (!S.taken) {
      S.taken = true;
      try {
        await fn(d, a[0]);
      } catch (e) {
        console.warn('join-fast: early pipelines skipped: ' + e.message);
        S.dev = null;
      }
    }
    return d;
  };
}

const LIMITS = [
  'maxColorAttachmentBytesPerSample',
  'maxStorageBuffersPerShaderStage',
  'maxStorageTexturesPerShaderStage',
  'maxSampledTexturesPerShaderStage',
];

/** Recording side, used by prep. */
export function record() {
  install();
  const out = { pipes: [], skipped: [], phase: 'load' },
    byKey = new Map(),
    of = new WeakMap();
  const t0 = performance.now();
  for (const C of [GPURenderPassEncoder, GPUComputePassEncoder, GPURenderBundleEncoder]) {
    const f = C.prototype.setPipeline;
    C.prototype.setPipeline = function (p) {
      const e = of.get(p);
      if (e && !e.use[out.phase]) {
        if (out.phase === 'load' && /prime\.js/.test(new Error().stack)) e.use.prime = 1;
        else e.use[out.phase] = 1;
      }
      return f.call(this, p);
    };
  }
  Error.stackTraceLimit = 30;
  onDevice((dev, desc) => {
    S.dev = dev;
    out.limits = Object.fromEntries(LIMITS.map((k) => [k, dev.limits[k]]));
    out.features = [...dev.features];
    out.desc = JSON.parse(
      JSON.stringify({
        requiredLimits: desc?.requiredLimits || {},
        requiredFeatures: [...(desc?.requiredFeatures || [])],
      }),
    );
    out.format = navigator.gpu.getPreferredCanvasFormat();
    S.rec = (d0, K, k, d, sync) => {
      const label = labelOf(d);
      if (!k) {
        out.skipped.push(label);
        return S.raw[`create${K}Pipeline${sync ? '' : 'Async'}`].call(d0, d);
      }
      let e = byKey.get(k);
      if (!e) {
        e = {
          k,
          K,
          label,
          t: Math.round(performance.now() - t0),
          ms: 0,
          sync,
          ok: true,
          phase: out.phase,
          use: {},
          n: 0,
        };
        byKey.set(k, e);
        out.pipes.push(e);
      }
      e.n++;
      const a = performance.now();
      if (sync) {
        const p = S.raw[`create${K}Pipeline`].call(d0, d);
        of.set(p, e);
        return p;
      }
      const r = S.raw[`create${K}PipelineAsync`].call(d0, d);
      r.then(
        (p) => {
          e.ms = Math.max(e.ms, Math.round(performance.now() - a));
          of.set(p, e);
        },
        () => {
          e.ok = false;
        },
      );
      return r;
    };
  });
  out.isResolve = (p) => (of.get(p)?.label === 'mr_resolve' ? 'res' : null);
  out.dump = () => ({ ...out, dump: undefined, isResolve: undefined, mods: [...S.mods].map(([c, i]) => [i, c]) });
  return out;
}

/** Builds descriptors from recorded keys on `dev`. */
function builder(dev, C, F) {
  const made = new Map(),
    lays = new Map();
  const make = (id, code) => {
    let m = made.get(id);
    if (!m && code !== undefined) {
      dev.pushErrorScope('validation');
      try {
        m = F.createShaderModule({ code, label: 'ahead' });
      } finally {
        dev.popErrorScope().catch(() => {});
      }
      made.set(id, m);
    }
    return m;
  };
  const mod = (id) => make(id, C.mods?.[id]);
  const src = (i) => make('#' + i, C.src[i]);
  const lay = (k, n) => {
    let l = lays.get(k);
    if (!l) {
      l = F[n](build(JSON.parse(k.slice(1))));
      lays.set(k, l);
    }
    return l;
  };
  const build = (v) => {
    if (v === null || typeof v !== 'object') {
      if (typeof v === 'string' && v[1] === '{') {
        if (v[0] === 'b') return lay(v, 'createBindGroupLayout');
        if (v[0] === 'p') return lay(v, 'createPipelineLayout');
      }
      return v;
    }
    if (Array.isArray(v)) return v.map(build);
    const r = {};
    for (const k in v) r[k] = k === 'module' ? v[k] : build(v[k]);
    return r;
  };
  const desc = (e, over) => {
    const d = { ...build(JSON.parse(e.k.slice(e.K.length))), label: e.label };
    for (const s of STAGES)
      if (d[s]) {
        const i = over ?? e.m?.[s];
        d[s].module = i !== undefined ? src(i) : mod(d[s].module);
      }
    return d;
  };
  return { mod, src, desc };
}

function facade(dev, R) {
  const F = {
    queue: dev.queue,
    pushErrorScope: (f) => dev.pushErrorScope(f),
    popErrorScope: () => dev.popErrorScope(),
  };
  for (const n of ['createBindGroup', 'createBuffer', 'createTexture', 'createSampler', 'createCommandEncoder'])
    F[n] = (d) => dev[n](d);
  for (const n of NAMES) F[n] = (d) => (R?.[n] || dev[n]).call(dev, d);
  F.createRenderPipelineAsync = (d) => d.$q;
  F.compile = (K, d) => (R?.[`create${K}PipelineAsync`] || dev[`create${K}PipelineAsync`]).call(dev, d);
  return F;
}

const fits = (dev, C) =>
  !Object.entries(C.limits || {}).some(([k, v]) => (dev.limits[k] || 0) < v) &&
  !(C.features || []).some((f) => !dev.features.has(f)) &&
  (!C.format || navigator.gpu.getPreferredCanvasFormat() === C.format);

// Compiles one entry and, for a render pipeline that frames draw, takes its first draw at once.
function one(F, Bd, e, primed, over, gate) {
  let q;
  try {
    const d = Bd.desc(e, over);
    q = F.compile(e.K, d);
    if (primed && e.K === 'Render' && e.prime !== false)
      F.createRenderPipelineAsync({ ...d, $q: gate ? Promise.all([q, gate]).then((x) => x[0]) : q }).catch(() => {});
  } catch (x) {
    q = Promise.reject(x);
  }
  q.catch(() => {});
  return q;
}
function compile(F, Bd, e, primed, gate) {
  if (!e.parts) return one(F, Bd, e, primed, undefined, gate);
  const q = Promise.all(e.parts.map((i) => one(F, Bd, e, primed, i, gate)));
  q.catch(() => {});
  return q;
}

/** `dataP` resolves to the recorded set. `prime` is lib/prime.js's primePipelines, or null. */
export function start(dataP, stats, prime, opt = {}) {
  if (!install()) return () => {};
  let unprime = null,
    ended = false;
  Object.assign(stats, { started: 0, hits: 0, missed: 0, misses: [], later: 0, laterUsed: [], pruned: 0, adopted: 0 });
  S.stats = stats;
  onDevice((dev) => {
    adopt(dev);
    S.dev = dev;
    S.live = true;
    return dataP
      .then((C) => {
        if (!C || ended) return;
        if (!fits(dev, C)) {
          stats.off = 'device';
          return;
        }
        const F = facade(dev, S.raw),
          Bd = builder(dev, C, F);
        const pre = dev[EARLY] && dev[EARLY].key === C.key ? dev[EARLY].jobs : null;
        try {
          unprime = prime && !opt.noprime ? prime(F) : null;
        } catch {
          unprime = null;
        }
        S.known = new Map();
        for (const id in C.mods || {}) S.known.set(id, { get: () => Bd.mod(id) });
        for (const id in C.stand || {}) S.known.set(id, { pruned: true, get: () => Bd.src(C.stand[id]) });
        const all = [];
        // Heavy first draws hold the GPU queue. They may wait until the engine has passed its own setup waits.
        const mode = opt.hold ?? C.hold ?? 0;
        let open = () => {},
          gate = null;
        if (mode) {
          gate = new Promise((r) => {
            open = r;
          });
          if (typeof mode === 'number') setTimeout(open, mode);
        }
        S.open = open;
        S.holdAsk = mode === 'ask' || mode === 'askany';
        S.holdAny = mode === 'askany';
        for (let e of C.pipes) {
          if (e.parts && (S.foreign || opt.nosplit)) continue;
          const desc = () => Bd.desc(e);
          if (e.parts) stats.split = e.parts.length;
          if (e.m) stats.pruned++;
          if (e.later && !opt.nolater && !S.foreign && !opt.stale) {
            stats.later++;
            const now = () => later(dev, e.K, e.label, desc);
            S.jobs.set(e.k, {
              now,
              label: e.label,
              again: () => Promise.resolve(now()),
              get: () => Promise.resolve(now()),
            });
            continue;
          }
          const j = {
            p: null,
            q: null,
            label: e.label,
            share: true,
            gated: !!e.gated,
            heavy: !!e.heavy,
            rel: !!e.rel,
            get() {
              if (j.q) return j.q;
              stats.started++;
              const had = pre?.get(e.k);
              if (had) stats.adopted++;
              j.q = (had || compile(F, Bd, e, !!unprime, e.heavy ? gate : null)).then((p) => {
                if (Array.isArray(p)) p = e.parts ? join(p) : null;
                if (!p) throw new Error('shape');
                if ((unprime || had) && e.K === 'Render') DONE.add(p);
                return (j.p = p);
              });
              j.q.catch(() => {});
              return j.q;
            },
            now: () =>
              e.parts
                ? join(e.parts.map((i) => S.raw.createRenderPipeline.call(dev, Bd.desc(e, i))))
                : S.raw[`create${e.K}Pipeline`].call(dev, desc()),
          };
          S.jobs.set(e.k, j);
          if (e.later && opt.stale) continue;
          all.push(j.get().catch(() => {}));
        }
        stats.startMs = Math.round(performance.now() - (stats.t0 || 0));
        const hold = globalThis.__pipesHold;
        if (hold) {
          const done = Promise.all(all)
            .then(() => dev.queue.onSubmittedWorkDone())
            .catch(() => {});
          return Promise.resolve(typeof hold === 'function' ? hold(done, dev) : hold).catch(() => {});
        }
      })
      .catch((e) => console.warn('join-fast: early pipelines skipped: ' + e.message));
  });
  return () => {
    if (ended) return;
    ended = true;
    S.live = false;
    stats.unused = [...S.jobs.values()].filter((j) => !j.given).length;
    if (opt.verify) stats.unusedLabels = [...S.jobs.values()].filter((j) => !j.given).map((j) => j.label);
    S.dev = null;
    S.known = null;
    S.jobs = new Map();
    S.mods = new Map();
    const u = unprime;
    unprime = null;
    if (S.open) {
      S.open();
      S.open = null;
      setTimeout(() => {
        try {
          u?.();
        } catch {}
      }, 0);
    } else
      try {
        u?.();
      } catch {}
  };
}

/**
 * Compiles and first-draws the recorded set before the interior mounts.
 * With `device`, the pipelines stay on that device and the interior takes them over when it is given the same one.
 * Without, a device of its own is used and released: the browser's caches keep the work.
 */
export async function compileAhead(C, prime, { device = null, width = 0, draw = true, signal = null } = {}) {
  const own = !device;
  let dev = device;
  if (own) {
    const ad = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!ad) return { count: 0, failed: 0 };
    const was = S.taken;
    S.taken = true;
    try {
      dev = await ad.requestDevice(C.desc || {});
    } finally {
      S.taken = was;
    }
  }
  if (!fits(dev, C)) {
    if (own) dev.destroy();
    return { count: 0, failed: 0, off: 'device' };
  }
  const F = facade(dev, !S.foreign && S.on && dev instanceof GPUDevice ? S.raw : null),
    Bd = builder(dev, C, F);
  let un = null;
  try {
    un = prime && draw ? prime(F) : null;
  } catch {}
  const jobs = new Map();
  if (!own) dev[EARLY] = { key: C.key, jobs };
  const list = C.pipes.filter((e) => !e.later);
  let i = 0,
    failed = 0,
    count = 0;
  const one = (e) => {
    const q = compile(F, Bd, e, !!un);
    jobs.set(e.k, q);
    count++;
    return q.catch(() => {
      failed++;
      jobs.delete(e.k);
    });
  };
  if (width > 0)
    await Promise.all(
      Array.from({ length: width }, async () => {
        while (i < list.length && !signal?.aborted) {
          await one(list[i++]);
          if (un) await dev.queue.onSubmittedWorkDone();
        }
      }),
    );
  else await Promise.all(list.map(one));
  await dev.queue.onSubmittedWorkDone().catch(() => {});
  try {
    un?.();
  } catch {}
  if (own) dev.destroy();
  return { count, failed };
}

/** Compiles and first-draws the recorded set on a device of its own, so the browser's caches hold it. */
export async function preheat(C, prime) {
  return (await compileAhead(C, prime)).count;
}

export async function fetchSet(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  let b = await r.arrayBuffer();
  const u = new Uint8Array(b);
  if (u[0] === 0x1f && u[1] === 0x8b)
    b = await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return /*warm-in*/ __warmIn(/*/warm-in*/ JSON.parse(new TextDecoder().decode(b)) /*warm-in*/); /*/warm-in*/
}

// ---- the split resolve holds only for the part table it was made from
export function fitKey(src, scene, noChars = globalThis.__pipesChars === false) {
  let a = 0x811c9dc5,
    b = 0x9747b28c;
  for (const u of [scene.tab, scene.cfg])
    for (let i = 0; i < u.length; i++) {
      a = Math.imul(a ^ u[i], 16777619);
      b = Math.imul(b ^ u[i], 0x5bd1e995);
      b ^= b >>> 15;
    }
  return (
    hash(src) +
    ':' +
    (a >>> 0).toString(36) +
    '.' +
    (b >>> 0).toString(36) +
    ':' +
    scene.parts +
    (scene.rigid ? 'r' : '') +
    (noChars ? 'n' : '')
  );
}
export function fitCache(list, stats) {
  return (src, scene) => {
    let ok = false;
    try {
      ok = list.includes(fitKey(src, scene));
    } catch {}
    S.fitOk = ok;
    if (ok) stats.fit = (stats.fit || 0) + 1;
    else stats.fitMiss = (stats.fitMiss || 0) + 1;
  };
}
/*warm-in*/ import { warm as __warmIn } from '../../lib/warm_in.js'; /*/warm-in*/
