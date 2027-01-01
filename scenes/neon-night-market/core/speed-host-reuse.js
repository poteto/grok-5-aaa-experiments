const N = {};
let H = null;
let W = null;
const ids = new WeakMap();

function canon(v, key) {
  if (v === undefined) return undefined;
  const t = typeof v;
  if (v === null || t === 'string' || t === 'boolean') return v;
  if (t === 'number') {
    if (!Number.isFinite(v)) throw new Error('number');
    return v;
  }
  if (t === 'bigint') return Number(v);
  if (t !== 'object') throw new Error(t);
  const r = ids.get(v);
  if (r !== undefined) return r;
  if (ArrayBuffer.isView(v)) return Array.from(v, (x) => canon(x, ''));
  if (Array.isArray(v) || (!(v instanceof Map) && typeof v[Symbol.iterator] === 'function'))
    return Array.from(v, (x) => {
      const c = canon(x, '');
      return c === undefined ? null : c;
    });
  if (v instanceof Map) v = Object.fromEntries(v);
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) throw new Error('opaque');
  const o = {};
  for (const k of Object.keys(v).sort()) {
    if (k === 'label' && key !== 'constants') continue;
    const c = canon(v[k], k);
    if (c !== undefined) o[k] = c;
  }
  return o;
}
const keyOf = (v) => JSON.stringify(canon(v, ''));
const on = (d, desc) => H !== null && d === H.d && !!desc;

function find(d, k, desc) {
  if (!on(d, desc)) return null;
  let e = null;
  try {
    const s = desc.compute || desc.vertex;
    if (s && s.module && ids.has(s.module)) {
      const L = H.pipes.get(k + keyOf(desc));
      if (L && L.length) e = L[0];
    }
  } catch (err) {
    e = null;
  }
  if (!e) H.info.missed++;
  return e;
}
const take = (h, e) => {
  const L = h.pipes.get(e.key);
  L.shift();
  if (!L.length) h.pipes.delete(e.key);
  e.taken = true;
};
const give = (h, v, label) => {
  h.info.given++;
  if (label)
    try {
      v.label = label;
    } catch (err) {
      /* cosmetic */
    }
  return v;
};
const labelOf = (desc) => (typeof desc.label === 'string' ? desc.label : '');

if (typeof GPUDevice !== 'undefined' && GPUDevice.prototype && !GPUDevice.prototype.__speedReuse)
  try {
    const P = GPUDevice.prototype;
    for (const n of [
      'createShaderModule',
      'createBindGroupLayout',
      'createPipelineLayout',
      'createRenderPipeline',
      'createComputePipeline',
      'createRenderPipelineAsync',
      'createComputePipelineAsync',
    ])
      N[n] = P[n];
    const mod = N.createShaderModule;
    P.createShaderModule = function (desc) {
      const m = mod.call(this, desc);
      if (W && W.d === this && m && desc && typeof desc.code === 'string' && desc.code.length > 50000)
        W.seen.set(m, { label: desc.label || '' });
      if (on(this, desc) && m && typeof desc.code === 'string' && desc.compilationHints === undefined) {
        const i = H.mods.get(desc.code);
        if (i !== undefined) ids.set(m, { $m: i });
      }
      return m;
    };
    for (const [n, kind, tag] of [
      ['createBindGroupLayout', 'bgl', '$b'],
      ['createPipelineLayout', 'pl', '$p'],
    ]) {
      const f = N[n];
      P[n] = function (desc) {
        const o = f.call(this, desc);
        if (W && W.d === this && o && desc) W.seen.set(o, desc);
        if (on(this, desc) && o)
          try {
            const i = H[kind].get(keyOf(desc));
            if (i !== undefined) ids.set(o, { [tag]: i });
          } catch (e) {
            /* unknown */
          }
        return o;
      };
    }
    for (const [n, k] of [
      ['createRenderPipelineAsync', 'r'],
      ['createComputePipelineAsync', 'c'],
    ]) {
      const f = N[n];
      P[n] = function (desc) {
        const e = find(this, k, desc);
        if (!e || !e.p) {
          const p = f.call(this, desc);
          if (W && k === 'r' && W.d === this)
            try {
              const s = W.seen.get(desc.vertex.module),
                pl = W.seen.get(desc.layout);
              if (s && pl) {
                const L = Array.from(pl.bindGroupLayouts);
                W.f(
                  desc,
                  p,
                  L,
                  L.map((l) => W.seen.get(l)),
                  s.label,
                );
              }
            } catch (err) {
              /* optional */
            }
          return p;
        }
        const h = H,
          label = labelOf(desc);
        take(h, e);
        if (e.v) return Promise.resolve(give(h, e.v, label));
        return e.p.then((v) => (v ? give(h, v, label) : f.call(this, desc)));
      };
    }
    for (const [n, k] of [
      ['createRenderPipeline', 'r'],
      ['createComputePipeline', 'c'],
    ]) {
      const f = N[n];
      P[n] = function (desc) {
        const e = find(this, k, desc);
        if (!e || !e.v) return f.call(this, desc);
        take(H, e);
        return give(H, e.v, labelOf(desc));
      };
    }
    if (typeof GPUShaderModule !== 'undefined') {
      const S = GPUShaderModule.prototype,
        info = S.getCompilationInfo;
      S.getCompilationInfo = function () {
        const r = H && ids.get(this);
        return r && H.good.has(r.$m) ? Promise.resolve({ messages: [] }) : info.call(this);
      };
    }
    Object.defineProperty(P, '__speedReuse', { value: true });
  } catch (e) {
    H = null;
  }

export const native = (d, n, desc) => (N[n] ? N[n].call(d, desc) : d[n](desc));

export function openReuse(d, M, info) {
  if (!N.createShaderModule) return null;
  info.given = 0;
  info.missed = 0;
  const table = (L) => {
    const m = new Map();
    L.forEach((x, i) => {
      try {
        const k = keyOf(x);
        if (!m.has(k)) m.set(k, i);
      } catch (e) {
        /* skip */
      }
    });
    return m;
  };
  const h = { d, info, mods: new Map(), bgl: table(M.bgl), pl: table(M.pl), pipes: new Map(), good: new Set() };
  M.mods.forEach((m, i) => {
    if (!h.mods.has(m.code)) h.mods.set(m.code, i);
  });
  H = h;
  return {
    entry(q) {
      const e = {
        key: q.k + keyOf(q.d),
        p: null,
        v: null,
        taken: false,
        mods: [q.d.compute, q.d.vertex, q.d.fragment]
          .filter((s) => s && s.module && s.module.$m !== undefined)
          .map((s) => s.module.$m),
      };
      const L = h.pipes.get(e.key);
      if (L) L.push(e);
      else h.pipes.set(e.key, [e]);
      return e;
    },
    ok(e) {
      for (const i of e.mods) h.good.add(i);
    },
    close() {
      if (H === h) H = null;
    },
  };
}

export function watchPipes(d, f) {
  const w = (W = { d, f, seen: new WeakMap() });
  return () => {
    if (W === w) W = null;
  };
}
