export const H = (globalThis.__spfHooks ||= (() => {
  const h = {
    on: true,
    mods: new WeakMap(),
    pipes: new Map(),
    groups: new WeakMap(),
    mir: new Map(),
    layouts: new WeakMap(),
    pick: null,
    rec: null,
    sub: null,
    quiet: null,
    defer: null,
    lazy: [],
    nmod: 0,
    adopted: [],
    late: null,
    lateWants: null,
    lateMod: null,
  };
  const D = globalThis.GPUDevice?.prototype,
    Q = globalThis.GPUQueue?.prototype,
    B = globalThis.GPUBuffer?.prototype;
  const E = globalThis.GPUCommandEncoder?.prototype;
  if (!D || !Q || !E || !globalThis.GPURenderPassEncoder || !globalThis.GPUComputePassEncoder) return h;
  const raw = (h.raw = {});
  const KINDS = [
    'createShaderModule',
    'createRenderPipeline',
    'createRenderPipelineAsync',
    'createComputePipeline',
    'createComputePipelineAsync',
  ];
  for (const k of KINDS) raw[k] = D[k];
  const seenMod = (m, d) => {
    if ((h.on || (h.lateMod && d && h.lateMod(d))) && m && d && typeof d.code === 'string' && !h.mods.has(m))
      h.mods.set(m, { id: h.nmod++, code: d.code, label: d.label || '' });
    return m;
  };
  h.seenMod = seenMod;
  const info = (d, c, dev) => {
    if (!d || !watchOn(d) || !d.layout || d.layout === 'auto') return null;
    const st = c ? d.compute : d.fragment,
      M = st && h.mods.get(st.module);
    if (!M) return null;
    return {
      p: null,
      d,
      c,
      dev,
      M,
      V: c ? null : h.mods.get(d.vertex?.module) || null,
      label: d.label || M.label,
      entry: st.entryPoint || '',
      L: null,
      lazy: null,
    };
  };
  const note = (h.note = (p, k) => {
    if (k && p && !h.pipes.has(p)) {
      k.p = p;
      h.pipes.set(p, k);
      if (h.late)
        try {
          h.late(k);
        } catch {}
    }
    return p;
  });
  const watchOn = (d) => h.on || (h.late && d && h.lateWants?.(d));
  const wrap = (kind, f, outer) => {
    let w;
    if (kind === 'createShaderModule')
      w = function (d) {
        return seenMod(f.call(this, d), d);
      };
    else {
      const c = kind.includes('Compute') ? 1 : 0;
      if (!kind.endsWith('Async'))
        w = function (d) {
          const p = f.call(this, d);
          return watchOn(d) ? note(p, info(d, c, this)) : p;
        };
      else
        w = function (d) {
          if (!watchOn(d)) return f.call(this, d);
          const k = info(d, c, this);
          if (!k) return f.call(this, d);
          if (outer && h.defer && h.defer(k)) {
            const sync = raw[kind.slice(0, -5)];
            const L = (k.lazy = {
              k,
              pipe: null,
              job: null,
              get() {
                return (L.pipe ||= sync.call(k.dev, d));
              },
              start() {
                return (L.job ||= L.pipe
                  ? Promise.resolve(L.pipe)
                  : f.call(k.dev, d).then(
                      (p) => (L.pipe ||= p),
                      (e) => {
                        console.warn('[spfold] ' + k.label + ':', e?.message || e);
                      },
                    ));
              },
            });
            const p = { label: d.label || '', getBindGroupLayout: (i) => L.get().getBindGroupLayout(i) };
            h.lazy.push(L);
            note(p, k);
            return Promise.resolve(p);
          }
          return f.call(this, d).then((p) => note(p, k));
        };
    }
    w.__spf = 1;
    return w;
  };
  for (const k of KINDS) D[k] = wrap(k, raw[k], true);
  const watch = (f) => {
    const w = function (d) {
      const out = arguments.length > 1 ? f.apply(this, arguments) : f.call(this, d);
      if (!(h.on || h.late) || !d || typeof d !== 'object' || !out) return out;
      if (typeof d.code === 'string') return seenMod(out, d);
      if (!(d.compute || d.fragment)) return out;
      const k = info(d, d.compute ? 1 : 0, this);
      if (!k) return out;
      if (typeof out.then === 'function') return out.then((p) => note(p, k));
      return note(out, k);
    };
    w.__spf = 1;
    return w;
  };
  const HANDLE =
    /^(make|mk|mod|shader|raw\w*|makeShader|createShader\w*|(c|comp|compute|r|render)?_?(a?sync|pipe\w*)|create(Render|Compute)Pipeline(Async)?)$/i;
  h.adopt = (deep) => {
    for (const g of Object.keys(globalThis)) {
      if (!/^__sp/.test(g) || /^__sp(fHooks|k|fold)/.test(g)) continue;
      const T = globalThis[g];
      if (!T || typeof T !== 'object') continue;
      for (const o of [T, T.raw, T.R]) {
        if (!o || typeof o !== 'object' || Object.isFrozen(o) || Array.isArray(o)) continue;
        for (const key of Object.keys(o)) {
          const f = o[key];
          if (typeof f !== 'function' || f.__spf || f.length > 1) continue;
          const kind = KINDS.includes(f.name) ? f.name : KINDS.includes(key) ? key : null;
          if (
            !kind &&
            (!HANDLE.test(key) || /native code/.test(String(f)) || !(o !== T || /tap|hook|base|final|raw/i.test(g)))
          )
            continue;
          if (deep && (f.name === 'createShaderModule' || (key === 'raw' && Array.isArray(T.edits))))
            raw.createShaderModule = f;
          try {
            o[key] = watch(f);
            h.adopted.push(g + '.' + key);
          } catch {}
        }
      }
    }
  };
  h.adopt(true);
  const bgl = D.createBindGroupLayout;
  D.createBindGroupLayout = function (d) {
    const l = bgl.call(this, d);
    if (h.on && d?.entries) {
      const dyn = [];
      for (const e of d.entries) if (e?.buffer?.hasDynamicOffset) dyn.push(e.binding);
      if (dyn.length)
        h.layouts.set(
          l,
          dyn.sort((x, y) => x - y),
        );
    }
    return l;
  };
  const mirror = (h.mirror = (b) => {
    let M = h.mir.get(b);
    if (M) return M;
    const u = new Uint32Array(b.size >> 2);
    M = {
      b,
      u,
      f: new Float32Array(u.buffer),
      u8: new Uint8Array(u.buffer),
      lost: false,
      ver: 0,
      on: null,
      wrote: 0,
      id: 0,
    };
    h.mir.set(b, M);
    return M;
  });
  const cb = D.createBuffer;
  D.createBuffer = function (d) {
    const b = cb.call(this, d);
    if (h.on && d && d.usage & 64 && d.size <= 1 << 20) {
      const M = mirror(b);
      if (d.mappedAtCreation) M.mapping = true;
    }
    return b;
  };
  if (B) {
    const gm = B.getMappedRange,
      um = B.unmap;
    B.getMappedRange = function (o, n) {
      const m = n === undefined ? (o === undefined ? gm.call(this) : gm.call(this, o)) : gm.call(this, o, n);
      const M = h.mir.size ? h.mir.get(this) : null;
      if (M?.mapping) (M.maps ||= []).push([o || 0, m]);
      return m;
    };
    B.unmap = function () {
      const M = h.mir.size ? h.mir.get(this) : null;
      if (M?.mapping) {
        try {
          for (const [o, m] of M.maps || []) M.u8.set(new Uint8Array(m, 0, Math.min(m.byteLength, M.u8.length - o)), o);
          M.wrote++;
          M.ver++;
        } catch {
          M.lost = true;
        }
        M.mapping = false;
        M.maps = null;
      }
      return um.call(this);
    };
    const de = B.destroy;
    if (de)
      B.destroy = function () {
        if (h.mir.size) {
          const M = h.mir.get(this);
          if (M) {
            M.lost = true;
            h.mir.delete(this);
          }
        }
        return de.call(this);
      };
  }
  const bg = D.createBindGroup;
  D.createBindGroup = function (d) {
    const g = bg.call(this, d),
      L = d?.entries;
    if (L && h.mir.size) {
      let G = null;
      for (const e of L) {
        const q = e?.resource,
          b = q?.buffer || (q instanceof GPUBuffer ? q : null);
        if (!b) continue;
        const M = h.mir.get(b);
        if (!M) continue;
        G ||= { e: [], dyn: h.layouts.get(d.layout) || null };
        const off = q.buffer ? q.offset || 0 : 0;
        G.e[e.binding] = { M, off, size: (q.buffer && q.size) || b.size - off, dyn: -1 };
      }
      if (G) {
        if (G.dyn)
          G.dyn.forEach((k, j) => {
            if (G.e[k]) G.e[k].dyn = j;
          });
        h.groups.set(g, G);
      }
    }
    return g;
  };
  const wb = Q.writeBuffer;
  Q.writeBuffer = function (b, off, data, o, n) {
    const M = h.mir.size ? h.mir.get(b) : null;
    if (M) {
      try {
        const e = data.BYTES_PER_ELEMENT || 1,
          a = (o || 0) * e,
          len = n !== undefined ? n * e : data.byteLength - a;
        if (off + len <= M.u8.length) {
          M.u8.set(new Uint8Array(data.buffer || data, (data.byteOffset || 0) + a, len), off);
          M.ver++;
          M.wrote++;
          if (M.on) M.on(M);
        } else M.lost = true;
      } catch {
        M.lost = true;
      }
    }
    return n === undefined
      ? o === undefined
        ? wb.call(this, b, off, data)
        : wb.call(this, b, off, data, o)
      : wb.call(this, b, off, data, o, n);
  };
  const sub = Q.submit;
  Q.submit = function (l) {
    if (h.sub) h.sub();
    return sub.call(this, l);
  };
  for (const k of ['copyBufferToBuffer', 'clearBuffer']) {
    const f = E[k];
    if (f)
      E[k] = function (...a) {
        if (h.mir.size) {
          const M = h.mir.get(k === 'clearBuffer' ? a[0] : typeof a[1] === 'number' ? a[2] : a[1]);
          if (M) M.lost = true;
        }
        return f.apply(this, a);
      };
  }
  const br = E.beginRenderPass,
    bc = E.beginComputePass;
  E.beginRenderPass = function (d) {
    const p = br.call(this, d);
    if (h.quiet && h.quiet(d)) p.__spq = 1;
    return p;
  };
  E.beginComputePass = function (d) {
    const p = d === undefined ? bc.call(this) : bc.call(this, d);
    if (h.quiet && h.quiet(null)) p.__spq = 1;
    return p;
  };
  const real = (k) => (k.lazy ? k.lazy.get() : k.p);
  h.real = real;
  const state = () => ({ g: [], o: [], k: null, now: null });
  for (const [X, calls] of [
    [GPURenderPassEncoder.prototype, ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect']],
    [GPUComputePassEncoder.prototype, ['dispatchWorkgroups', 'dispatchWorkgroupsIndirect']],
  ]) {
    const sp = X.setPipeline,
      sb = X.setBindGroup;
    X.setPipeline = function (p) {
      let s = this.__spf;
      if (!h.live) return sp.call(this, p);
      const k = h.pipes.get(p);
      if (!k || !(k.L || k.lazy || h.rec)) {
        if (s) s.k = null;
        return sp.call(this, p);
      }
      s ||= this.__spf = state();
      s.k = k;
      if ((h.quiet && (this.__spq || (h.only && k.claim))) || (h.mute && k.lazy && !k.lazy.pipe)) {
        s.now = null;
        return;
      }
      const q = k.L && h.pick ? h.pick(k, s) : null;
      if (q) {
        s.now = q;
        return sp.call(this, q);
      }
      if (k.lazy && !k.lazy.pipe) {
        s.now = null;
        return;
      }
      s.now = real(k);
      return sp.call(this, s.now);
    };
    X.setBindGroup = function (i, g, a, b, c) {
      const r = arguments.length > 2 ? sb.apply(this, arguments) : sb.call(this, i, g);
      if (!h.live) return r;
      const s = (this.__spf ||= state());
      s.g[i] = g;
      s.o[i] =
        c !== undefined ? (c ? Array.prototype.slice.call(a, b, b + c) : null) : a && a.length ? Array.from(a) : null;
      const k = s.k;
      if (k && k.L && h.pick && !(h.quiet && (this.__spq || (h.only && k.claim)))) {
        const q = h.pick(k, s) || (k.lazy && !k.lazy.pipe ? null : real(k));
        if (q !== s.now) {
          s.now = q;
          if (q) sp.call(this, q);
        }
      }
      return r;
    };
    for (const m of calls) {
      const f = X[m];
      if (!f) continue;
      X[m] = function (a, b, c, d, e) {
        if (h.live) {
          const s = this.__spf;
          if (s && s.k) {
            if (h.rec) h.rec(s.k, s, m, a, b);
            if (this.__spq || (h.mute && !s.now) || (h.only && s.k.claim)) return;
            if (!s.now) {
              s.now = real(s.k);
              sp.call(this, s.now);
            }
          } else if (this.__spq) return;
        }
        return f.apply(this, arguments);
      };
    }
  }
  const RB = globalThis.GPURenderBundleEncoder?.prototype;
  if (RB?.setPipeline) {
    const sp = RB.setPipeline;
    RB.setPipeline = function (p) {
      const z = h.lazy.length ? h.pipes.get(p) : null;
      return sp.call(this, z?.lazy ? z.lazy.get() : p);
    };
  }
  h.live = false;
  return h;
})());

export const API = (globalThis.__spfold ||= (() => {
  const A = { version: 1, users: [], impl: null, isReady: false, compiling: null };
  A.reset = () => {
    A.settle?.(false);
    A.impl = null;
    A.isReady = false;
    A.ready = new Promise((f) => {
      A.settle = f;
    });
  };
  A.done = (ok) => {
    A.isReady = !!ok;
    const f = A.settle;
    A.settle = null;
    f?.(!!ok);
  };
  A.reset();
  A.use = (u) => {
    if (!u || typeof u !== 'object') return () => {};
    if (!A.users.includes(u)) A.users.push(u);
    A.impl?.join?.(u);
    return () => {
      const i = A.users.indexOf(u);
      if (i >= 0) A.users.splice(i, 1);
    };
  };
  for (const k of ['units', 'fold', 'build'])
    A[k] = (...a) => (A.impl ? A.impl[k](...a) : k === 'units' ? [] : k === 'build' ? Promise.resolve(null) : null);
  A.enabled = (f) => !!A.impl?.enabled(f);
  Object.defineProperty(A, 'on', { get: () => !!A.impl?.on(), enumerable: true });
  A.raw = H.raw || {};
  const q = globalThis.__spfoldUse;
  if (Array.isArray(q)) for (const u of q) A.use(u);
  globalThis.__spfoldUse = {
    push: (...u) => {
      u.forEach(A.use);
      return A.users.length;
    },
  };
  return A;
})());

const OPTS = ['max', 'share', 'any', 'vs', 'least', 'facts', 'skip', 'min'];
const hits = (m, label) =>
  m instanceof RegExp ? m.test(label) : typeof m === 'function' ? !!m(label) : [].concat(m || []).includes(label);
export function claimed(label, d, code) {
  for (const u of API.users) {
    if (!u.claim) continue;
    try {
      let c;
      if (typeof u.claim === 'function') {
        c = u.claim(label, d, code);
        if (c === false) c = { family: false };
      } else {
        const f = Object.keys(u.claim).find((f) => {
          const m = u.claim[f];
          return hits(m && typeof m === 'object' && 'match' in m ? m.match : m, label);
        });
        if (f) {
          const m = u.claim[f];
          c = m && typeof m === 'object' && 'match' in m ? { ...m, family: f } : f;
        }
      }
      if (!c) continue;
      const o = { defer: u.defer !== false, u };
      for (const k of OPTS) if (u[k] !== undefined) o[k] = u[k];
      return Object.assign(o, typeof c === 'string' ? { family: c } : c);
    } catch (e) {
      console.warn('[spfold] ' + (u.name || 'user') + ' claim:', e?.message || e);
    }
  }
  return null;
}

export const taken = (f) => API.users.some((u) => u.own === false || [].concat(u.take || []).includes(f));
