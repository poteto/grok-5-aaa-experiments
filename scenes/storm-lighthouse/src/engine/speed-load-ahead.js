import { unpackU8 } from './zstd.js';
import { packLayers } from '../station/surface/mat-layers.js';

const D = globalThis.GPUDevice?.prototype;
const A = (globalThis.__speedLoadAhead ||= {
  stats: { started: 0, used: 0 },
  rec: globalThis.__slRecord ? { src: [], pipes: [], t0: performance.now(), late: false } : null,
});
const MIN = 24000;

const mods = new WeakMap(),
  lays = new WeakMap();
const hash = (s) => {
  let a = 2166136261,
    b = 0x9747b28c;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul((b + c) | 0, 0x5bd1e995);
    b ^= b >>> 13;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36);
};

const norm = (v) => {
  if (v === null || typeof v !== 'object') {
    if (typeof v === 'number' && !Number.isFinite(v)) throw 0;
    return typeof v === 'bigint' ? Number(v) : v;
  }
  if (Array.isArray(v) || ArrayBuffer.isView(v) || (typeof v[Symbol.iterator] === 'function' && !(v instanceof Map)))
    return Array.from(v, (x) => (x === undefined ? null : norm(x)));
  const p = Object.getPrototypeOf(v);
  if (p !== Object.prototype && p !== null) throw 0;
  const o = {};
  for (const k of Object.keys(v).sort()) if (v[k] !== undefined && k !== 'label') o[k] = norm(v[k]);
  return o;
};
const srcOf = (m) => {
  const q = mods.get(m);
  if (!q) throw 0;
  q.h ||= hash(q.code);
  return q;
};

function shape(d) {
  const L = lays.get(d?.layout);
  if (!L?.j) throw 0;
  const out = {},
    srcs = [];
  for (const k of Object.keys(d).sort()) {
    const v = d[k];
    if (v === undefined || k === 'label' || k === 'layout') continue;
    if (k === 'vertex' || k === 'fragment' || k === 'compute') {
      const { module, ...rest } = v;
      const q = srcOf(module);
      out[k] = { ...norm(rest), module: q.h };
      srcs.push(q);
    } else out[k] = norm(v);
  }
  return { key: L.j + JSON.stringify(out), d: out, L: L.v, srcs };
}

if (D && !A.hooked) {
  A.hooked = true;
  const csm = D.createShaderModule,
    cbl = D.createBindGroupLayout,
    cpl = D.createPipelineLayout;
  A.raw = { csm, cbl, cpl };
  D.createShaderModule = function (d, ...a) {
    const m = csm.call(this, d, ...a);
    if (A.on && typeof d?.code === 'string' && !d.compilationHints) mods.set(m, { code: d.code, label: d.label });
    return m;
  };
  D.createBindGroupLayout = function (d, ...a) {
    const l = cbl.call(this, d, ...a);
    if (A.on)
      try {
        lays.set(l, norm({ entries: d.entries }));
      } catch {}
    return l;
  };
  D.createPipelineLayout = function (d, ...a) {
    const l = cpl.call(this, d, ...a);
    if (A.on)
      try {
        const { bindGroupLayouts, ...rest } = d;
        const v = {
          ...norm(rest),
          g: Array.from(bindGroupLayouts, (g) => {
            if (g == null) return null;
            const e = lays.get(g);
            if (!e) throw 0;
            return e;
          }),
        };
        lays.set(l, { v, j: JSON.stringify(v) });
      } catch {}
    return l;
  };
  A.on = true;
}

const ready = new Map(),
  todo = [];
let dev = null,
  raw = null,
  busy = 0,
  host = 0,
  limit = 2,
  open = false;

function make(e, S) {
  const g = e.L.g.map((x) => (x ? A.raw.cbl.call(dev, x) : null));
  const { g: _, ...rest } = e.L;
  const d = { ...e.d, label: e.label, layout: A.raw.cpl.call(dev, { ...rest, bindGroupLayouts: g }) };
  const M = new Map();
  for (const k of ['vertex', 'fragment', 'compute'])
    if (d[k]) {
      const h = d[k].module;
      let m = M.get(h);
      if (!m) M.set(h, (m = A.raw.csm.call(dev, { code: S[h], label: e.label })));
      d[k] = { ...d[k], module: m };
    }
  return d;
}
const begin = (e) => {
  if (e.job) return e.job;
  busy++;
  A.stats.started++;
  try {
    e.d0 = make(e, A.S);
    e.job = raw[e.kind].call(dev, e.d0);
  } catch (err) {
    e.job = Promise.reject(err);
  }
  e.job
    .then(
      (p) => {
        if (e.kind === 'R') A.warm?.(p, e.d0, e.n);
      },
      () => {},
    )
    .finally(() => {
      busy--;
      pump();
    });
  return e.job;
};
function pump() {
  while (open && todo.length && busy < limit + (host ? 0 : 2)) {
    const e = todo.shift();
    if (!e.job) begin(e);
  }
}

A.wrap = (kind, f) =>
  function (d, ...a) {
    if (!A.on || a.length || (dev && this !== dev)) return f.call(this, d, ...a);
    const st = d?.compute || d?.fragment || d?.vertex,
      q = st && mods.get(st.module);
    const big = q && q.code.length >= MIN;
    if (A.rec) {
      const job = f.call(this, d);
      if (big && A.rec.late)
        try {
          const s = shape(d),
            R = A.rec;
          for (const x of s.srcs) if (!R.src.some((y) => y[0] === x.h)) R.src.push([x.h, x.code]);
          R.pipes.push({
            kind,
            label: d.label || q.label || '',
            key: s.key,
            d: s.d,
            L: s.L,
            t: Math.round(performance.now() - R.t0),
            late: R.late,
            n: q.code.length,
          });
        } catch {}
      return job;
    }
    if (big && ready.size) {
      let e = null;
      try {
        const s = shape(d);
        e = ready.get(kind + s.key);
        if (e) ready.delete(kind + s.key);
      } catch {}
      if (e) {
        A.stats.used++;
        return begin(e).catch(() => f.call(this, d));
      }
    }
    const job = f.call(this, d);
    if (open || todo.length) {
      host++;
      const end = () => {
        host--;
        if (!host) pump();
      };
      job.then(end, end);
    }
    return job;
  };

function relayer(J) {
  for (const h in J.src) {
    const c = J.src[h].includes('var texA:') && packLayers(J.src[h]);
    if (!c) continue;
    const g = hash(c);
    J.src[g] = c;
    delete J.src[h];
    for (const e of J.pipes) {
      if (!e.key.includes(h)) continue;
      e.key = e.key.split(h).join(g);
      for (const k of ['vertex', 'fragment', 'compute']) if (e.d[k]?.module === h) e.d[k] = { ...e.d[k], module: g };
    }
  }
  return J;
}

A.start = (device, R, file, n) => {
  dev = device;
  raw = R;
  limit = n || 4;
  A.loaded = fetch(new URL('../../assets/speed-load/' + file, import.meta.url))
    .then(async (r) => {
      if (!r.ok) throw new Error('missing');
      return JSON.parse(new TextDecoder().decode(await unpackU8(await r.arrayBuffer())));
    })
    .then((J) => {
      if (!A.on) return;
      relayer(J);
      A.S = J.src;
      for (const e of J.pipes) {
        ready.set(e.kind + e.key, e);
        todo.push(e);
      }
      pump();
    })
    .catch(() => {});
};
A.go = (n) => {
  open = true;
  if (n) limit = n;
  pump();
};

A.stop = () => {
  open = false;
  todo.length = 0;
  ready.clear();
  A.S = null;
  A.on = false;
  A.warm = null;
};
