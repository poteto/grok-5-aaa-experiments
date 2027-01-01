import { installTrim as __l1trim } from './l1trim.js';
/*load8b*/ import { onlyLoad8b } from './load8b.js';
/*/load8b*/ /*load8*/ import { onlyLoad8 } from './load8.js';
/*/load8*/

import { AHEAD } from './ahead-data.js';
import { SETTINGS } from '../outside/host/registry.js';
import { primePipelines } from './prime.js';
import { later } from './l1later.js';
import { hash as __hash } from './memo.js';
import * as __P from './l1pipe.js';
const S = (globalThis[Symbol.for('of.ahead')] ||= {
  on: false,
  raw: {},
  ids: new WeakMap(),
  n: 0,
  dev: null,
  jobs: new Map(),
  stats: null,
});
const NO = Symbol('no');
const plain = (v) => {
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};
const KINDS = ['Compute', 'Render'];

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
function modId(code) {
  if (AHEAD?.keys && !S.rec) {
    let i = S.mods.get(code);
    if (i === undefined) {
      i = 'm' + __hash(code);
      S.mods.set(code, i);
    }
    return i;
  }
  let i = S.mods.get(code);
  if (i === undefined) {
    i = 'm' + S.mods.size;
    S.mods.set(code, i);
  }
  return i;
}
function install() {
  if (S.on || typeof GPUDevice === 'undefined') return S.on;
  const D = GPUDevice.prototype,
    R = S.raw;
  S.mods = new Map();
  for (const n of [
    'createShaderModule',
    'createBindGroupLayout',
    'createPipelineLayout',
    ...KINDS.flatMap((k) => [`create${k}PipelineAsync`, `create${k}Pipeline`]),
  ])
    R[n] = D[n];
  D.createShaderModule = function (d) {
    if (this === S.dev && S.known && d && typeof d.code === 'string' && !d.compilationHints) {
      const id = modId(d.code);
      if (S.known.has(id)) {
        const m = __P.standIn(this, R.createShaderModule, d, S.known.get(id));
        S.ids.set(m, id);
        return m;
      }
    }
    const m = R.createShaderModule.call(this, d);
    __P.note(m, d);
    if (this === S.dev && d && typeof d.code === 'string' && !d.compilationHints) S.ids.set(m, modId(d.code));
    return m;
  };
  for (const [n, p] of [
    ['createBindGroupLayout', 'b'],
    ['createPipelineLayout', 'p'],
  ])
    D[n] = function (d) {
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
    D[A] = function (d) {
      if (this !== S.dev) return __P.miss(this, R, K, d);
      const k = keyOf(K, d);
      if (S.rec) return S.rec.add(this, K, k, d, false);
      const j = k && S.jobs.get(k);
      if (!j) {
        const again = k && S.again?.get(k);
        if (again) return again();
        if (S.stats) {
          S.stats.missed++;
          if (S.stats.misses.length < 60) S.stats.misses.push(d?.label || d?.compute?.entryPoint || '?');
        }
        S.miss?.();
        return __P.miss(this, R, K, d);
      }
      S.jobs.delete(k);
      S.stats.hits++;
      return j.get().catch((e) => {
        if (e?.l1done) throw e;
        return __P.miss(this, R, K, d);
      });
    };
    D[Y] = function (d) {
      if (this !== S.dev) return R[Y].call(this, __P.orig(this, R, d));
      const k = keyOf(K, d);
      if (S.rec) return S.rec.add(this, K, k, d, true);
      const j = k && S.jobs.get(k);
      if (j?.p) {
        S.jobs.delete(k);
        S.stats.hits++;
        return j.p;
      }
      if (j && !j.started) (S.jobs.delete(k), (j.gone = true));
      if (j?.now) return j.now();
      const sn = k && S.again?.get(k);
      if (sn) return sn.now();
      return R[Y].call(this, __P.orig(this, R, d));
    };
  }
  return (S.on = true);
}
if (AHEAD || globalThis.__aheadRecord) install();

function record(device) {
  const t0 = performance.now(),
    out = (globalThis.__aheadRec = { mods: [], pipes: [], skipped: [] });
  const seen = new Set();
  S.rec = {
    add(dev, K, k, d, sync) {
      const label = d?.label || d?.compute?.entryPoint || d?.fragment?.entryPoint || '';
      const e = k && !seen.has(k) ? { k, label, t: Math.round(performance.now() - t0), ms: 0, sync, ok: true } : null;
      if (!k) out.skipped.push(label);
      if (e) {
        seen.add(k);
        out.pipes.push(e);
      }
      const a = performance.now();
      if (sync) return S.raw[`create${K}Pipeline`].call(dev, d);
      const r = S.raw[`create${K}PipelineAsync`].call(dev, d);
      if (e)
        r.then(
          () => {
            e.ms = Math.round(performance.now() - a);
          },
          () => {
            e.ok = false;
          },
        );
      return r;
    },
  };
  const L = device.limits;
  out.dump = () =>
    JSON.stringify({
      mods: [...S.mods.keys()],
      pipes: out.pipes,
      skipped: out.skipped,
      limits: {
        maxColorAttachmentBytesPerSample: L.maxColorAttachmentBytesPerSample,
        maxStorageBuffersPerShaderStage: L.maxStorageBuffersPerShaderStage,
        maxStorageTexturesPerShaderStage: L.maxStorageTexturesPerShaderStage,
        maxSampledTexturesPerShaderStage: L.maxSampledTexturesPerShaderStage,
      },
      features: [...device.features].filter((f) => /compression|float32|unorm16|subgroups|f16/.test(f)),
    });
}

function unpack(C) {
  const lines = [];
  return C.mods.map((m) => {
    const L = [];
    for (const r of m) {
      if (typeof r === 'string') {
        for (const l of r.split('\n')) L.push(l);
      } else {
        const src = lines[r[0]];
        for (let i = 0; i < r[2]; i++) L.push(src[r[1] + i]);
      }
    }
    lines.push(L);
    return L.join('\n');
  });
}

const C_ALT = 'duller';
const HARMLESS = new Set(['formStrength', 'outside', 'noProbe']);
const tuned = (G) =>
  Object.keys(G || {}).some(
    (k) =>
      /*load8b*/ !onlyLoad8b(k, G[k]) &&
      /*/load8b*/ /*load8*/ !onlyLoad8(k, G[k]) &&
      /*/load8*/ !HARMLESS.has(k) &&
      G[k] !== undefined &&
      !(k === 'alt' && G[k] === C_ALT),
  ) || Object.keys(G?.outside || {}).length > 0;
/*                                                                                                            */
export function startAhead(device, config, o = {}) {
  const G = globalThis.__cfg || {},
    pc = { ...(config?.perfConfig || {}), ...(G.perfConfig || {}) };
  if (globalThis.__aheadRecord) {
    if (install()) {
      S.dev = device;
      S.mods = new Map();
      record(device);
    }
    return () => {
      S.dev = null;
    };
  }
  const C = AHEAD;
  if (
    !C ||
    !S.on ||
    S.dev ||
    pc.ahead === false ||
    pc.lean === false ||
    pc.fastLoad === false ||
    config?.preload === false ||
    globalThis.__recordPipes ||
    globalThis.__lightBake ||
    /*load8*/ (!onlyLoad8('config', G.config) &&
      /*/load8*/ /*load8b*/ !onlyLoad8b('config', G.config) &&
      /*/load8b*/ G.config) ||
    G.plan
  )
    return () => {};
  const L = device.limits;
  if (
    Object.entries(C.limits || {}).some(([k, v]) => (L[k] || 0) < v) ||
    (C.features || []).some((f) => !device.features.has(f))
  )
    return () => {};
  if (C.format && navigator.gpu.getPreferredCanvasFormat() !== C.format) return () => {};
  globalThis.__l1guard = device;
  if (o.seed !== undefined && o.seed !== (C.seed ?? 1)) return () => {};
  const other = tuned(G) || Object.keys(o.use || {}).length > 0;
  const stats = (globalThis.__ahead = S.stats = { started: 0, hits: 0, missed: 0, misses: [], other });
  let unprime = null;
  S.dev = device;
  S.jobs = new Map();
  S.mods = new Map();
  let live = true,
    queue = [],
    flying = 0,
    misses = 0;
  const end = () => {
    if (!live) return;
    live = false;
    stats.unused = S.jobs.size;
    S.dev = null;
    S.known = null;
    S.again = null;
    S.jobs = new Map();
    S.mods = new Map();
    S.miss = null;
    queue = [];
    unprime?.();
    unprime = null;
  };
  try {
    const go = () => {
      if (!live) return;
      const mods = unpack(C),
        made = [];
      const F = {
        queue: device.queue,
        pushErrorScope: (f) => device.pushErrorScope(f),
        popErrorScope: () => device.popErrorScope(),
      };
      for (const n of ['createBindGroup', 'createBuffer', 'createTexture', 'createSampler', 'createCommandEncoder'])
        F[n] = (d) => device[n](d);
      for (const n in S.raw) F[n] = (d) => S.raw[n].call(device, d);
      F.createRenderPipelineAsync = (d) => d.$q;
      unprime = pc.prime !== false && pc.aheadPrime !== false ? primePipelines(F) : null;
      const build = (v, X) => {
        if (v === null || typeof v !== 'object') {
          if (typeof v === 'string' && v[0] === 'b' && v[1] === '{') return lay(v, 'createBindGroupLayout');
          if (typeof v === 'string' && v[0] === 'p' && v[1] === '{') return lay(v, 'createPipelineLayout');
          return v;
        }
        if (Array.isArray(v)) return v.map((x) => build(x, X));
        const r = {};
        for (const k in v) r[k] = k === 'module' ? null : build(v[k], X);
        return r;
      };
      const mod = (i) => {
        if (!made[i]) {
          device.pushErrorScope('validation');
          try {
            made[i] = F.createShaderModule({ code: mods[i], label: 'ahead' });
          } finally {
            device.popErrorScope().catch(() => {});
          }
        }
        return made[i];
      };
      const desc = (k, K, X, label, m) => {
        const d = build(JSON.parse(k.slice(K.length)), X);
        d.label = label;
        for (const s of ['vertex', 'fragment', 'compute']) if (d[s]) d[s].module = mod(m ?? X.m[s]);
        return d;
      };
      const lays = new Map(),
        lay = (k, n) => {
          let l = lays.get(k);
          if (!l) {
            const d = build(JSON.parse(k.slice(1)));
            lays.set(k, (l = F[n](d)));
          }
          return l;
        };
      const ids = C.keys.map((h) => 'm' + h),
        reid = (s) => s.replace(/"m(\d+)"/g, (_, i) => '"' + ids[+i] + '"');
      S.known = new Map();
      S.again = new Map();
      const prime = (d, q) => {
        if (unprime) F.createRenderPipelineAsync({ ...d, $q: q }).catch(() => {});
      };
      C.pipes.forEach(([k, label, late, warm, lz, X], idx) => {
        if (other && late) return;
        for (const m of k.matchAll(/"module":"m(\d+)"/g))
          if (!S.known.has(ids[+m[1]])) S.known.set(ids[+m[1]], () => mod(Object.values(X.m)[0]));
        const K = k.startsWith('Compute') ? 'Compute' : 'Render',
          key = reid(k);
        const job = {
          idx,
          label,
          K,
          late,
          dev: device,
          raw: S.raw,
          X,
          desc: (m) => desc(k, K, X, label, m),
          prime: warm && K === 'Render' ? prime : null,
        };
        if (lz && !other && !globalThis.__l1opt?.nolater) {
          stats.later = (stats.later || 0) + 1;
          S.jobs.set(key, {
            started: true,
            p: null,
            get: () => Promise.resolve(later(device, label, S.raw.createComputePipeline, () => job.desc())),
          });
          return;
        }
        const j = {
          started: false,
          p: null,
          gone: false,
          now: () => __P.now(job),
          get() {
            if (j.q) return j.q;
            j.started = true;
            stats.started++;
            j.q = __P.build(job).then((p) => (j.p = p));
            j.q.catch((e) => globalThis.__loadGuard?.aheadFailed?.(e));
            return j.q;
          },
        };
        S.jobs.set(key, j);
        queue.push(j);
        const again = () => __P.build({ ...job, prime: null });
        again.now = j.now;
        S.again.set(key, again);
      });
      const most = globalThis.__l1opt?.width || pc.aheadWidth || C.width || 1000;
      const pump = () => {
        while (live && flying < most && queue.length) {
          const j = queue.shift();
          if (j.started || j.gone) continue;
          flying++;
          j.get()
            .finally(() => {
              flying--;
              pump();
            })
            .catch(() => {});
        }
      };
      S.miss = () => {
        if (++misses > 12 && stats.hits < misses / 3) queue = [];
      };
      pump();
    };
    if (C.from && JSON.stringify(SETTINGS?.from || {}) !== C.from) {
      stats.stale = true;
      end();
    } else go();
  } catch (e) {
    console.warn('early pipelines skipped: ' + e.message);
    end();
  }
  return end;
}
__l1trim();
