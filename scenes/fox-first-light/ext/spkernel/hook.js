export const H = (globalThis.__spkHooks ||= (() => {
  const h = {
    code: new WeakMap(),
    pipes: new Map(),
    groups: new WeakMap(),
    mir: new Map(),
    watch: /^(heroU|\w*Inert|frame)$/,
    run: null,
    sub: null,
    off: false,
    defer: null,
    lazy: [],
    odd: null,
  };
  const D = globalThis.GPUDevice?.prototype,
    Q = globalThis.GPUQueue?.prototype,
    C = globalThis.GPUComputePassEncoder?.prototype;
  if (!D || !Q || !C) return h;
  const mk = D.createShaderModule,
    mine = new WeakMap();
  h.make = function (d) {
    const m = mk.call(this, d);
    if (h.final && d && typeof d.code === 'string' && /^spkStrand\./.test(d.label || '')) mine.set(m, d.code);
    return m;
  };
  D.createShaderModule = function (d) {
    const m = mk.call(this, d);
    if (d?.label === 'heroStrand' && typeof d.code === 'string') {
      h.code.set(m, d.code);
      if (h.keep)
        try {
          h.keep(d.code);
        } catch {}
    }
    return m;
  };
  const kern = (d, dev) => {
    const c = d?.compute && h.code.get(d.compute.module);
    return c && d.layout && d.layout !== 'auto' ? { code: c, desc: d, dev } : null;
  };
  const seen = (p, k) => {
    if (k) h.pipes.set(p, k);
    return p;
  };
  const cs = (h.cs = D.createComputePipeline),
    ca = (h.ca0 = D.createComputePipelineAsync);
  h.make0 = mk;
  h.ca = function (d) {
    const c = h.final && d?.compute && mine.get(d.compute.module);
    if (c) {
      let p = null;
      try {
        p = h.final(this, d, c);
      } catch {}
      if (p) return p;
    }
    return ca.call(this, d);
  };
  D.createComputePipeline = function (d) {
    return seen(cs.call(this, d), kern(d, this));
  };
  D.createComputePipelineAsync = function (d) {
    const k = kern(d, this);
    if (!k) return ca.call(this, d);
    if (h.defer && h.defer(k)) {
      const L = {
        k,
        pipe: null,
        job: null,
        used: 0,
        ms: 0,
        get() {
          L.used++;
          return (L.pipe ||= cs.call(k.dev, d));
        },
        start() {
          const t0 = performance.now();
          return (L.job ||= L.pipe
            ? Promise.resolve(L.pipe)
            : ca.call(k.dev, d).then(
                (p) => {
                  L.ms = Math.round(performance.now() - t0);
                  return (L.pipe ||= p);
                },
                (e) => {
                  console.warn('[spkernel] host kernel:', e?.message || e);
                },
              ));
        },
      };
      const p = { label: d.label || '', getBindGroupLayout: (i) => L.get().getBindGroupLayout(i) };
      k.lazy = L;
      h.lazy.push(L);
      h.pipes.set(p, k);
      let hold = false;
      if (h.met)
        try {
          hold = !!h.met(L);
        } catch {}
      if (h.standby && !hold)
        try {
          L.start();
        } catch {
          L.job = null;
        }
      return Promise.resolve(p);
    }
    return ca.call(this, d).then((q) => seen(q, k));
  };
  h.spare = new Map();
  h.wide = false;
  h.adopt = (b) => {
    const M = h.spare.get(b);
    if (!M) return null;
    h.spare.delete(b);
    M.spare = false;
    h.mir.set(b, M);
    return M;
  };
  h.mirror = (b) => {
    let M = h.mir.get(b) || h.adopt(b);
    if (M) return M;
    const u = new Uint32Array(b.size >> 2);
    M = { b, u, f: new Float32Array(u.buffer), u8: new Uint8Array(u.buffer), lost: false, on: null };
    h.mir.set(b, M);
    return M;
  };
  const cb = D.createBuffer;
  h.prints = null;
  const filled = new WeakMap(),
    BP = globalThis.GPUBuffer?.prototype;
  h.held = null;
  h.rows = new Map();
  h.rowsOn = false;
  const heldOf = new WeakMap();
  if (BP?.getMappedRange && BP.unmap) {
    const gm = BP.getMappedRange,
      um = BP.unmap;
    BP.getMappedRange = function (...a) {
      const m = gm.apply(this, a);
      if (h.prints && filled.has(this) && !a[0]) filled.set(this, m);
      if (h.held && heldOf.has(this) && !a[0]) heldOf.set(this, m);
      return m;
    };
    BP.unmap = function () {
      if (h.held && heldOf.has(this)) {
        const m = heldOf.get(this);
        heldOf.delete(this);
        if (m)
          try {
            const c = globalThis.__spshareW?.cap?.get?.(this)?.mem;
            h.held.set(this, c && c.byteLength === m.byteLength ? c : m.slice(0));
            if (h.keep && h.lastCode) h.keep(h.lastCode);
          } catch {}
      }
      if (h.prints && filled.has(this)) {
        const m = filled.get(this);
        filled.delete(this);
        if (m)
          try {
            const u = new Uint32Array(m, 0, m.byteLength >> 2),
              st = Math.max(1, (u.length / 8192) | 0) | 1;
            let a = 0x811c9dc5 | 0,
              b = u.length | 0;
            for (let i = 0; i < u.length; i += st) {
              a = Math.imul(a ^ u[i], 0x01000193);
              b = Math.imul((b + u[i]) | 0, 0x85ebca6b);
              b ^= b >>> 13;
            }
            h.prints.set(this, [a, b]);
          } catch {}
      }
      return um.call(this);
    };
  }
  D.createBuffer = function (d) {
    const b = cb.call(this, d);
    if (h.prints && d?.mappedAtCreation && d.usage & 0x80 && d.size >= 65536) filled.set(b, null);
    if (
      h.held &&
      d?.mappedAtCreation &&
      d.usage & 0x80 &&
      !(d.usage & 0x30) &&
      d.size >= 65536 &&
      d.size <= 256 << 20 &&
      /^hero(Pts|Heads)$/.test(d.label || '')
    )
      heldOf.set(b, null);
    if (d?.label && !h.off && !d.mappedAtCreation && h.watch.test(d.label) && d.size <= 4 << 20) h.mirror(b);
    else if (
      h.wide &&
      !h.off &&
      d &&
      !d.mappedAtCreation &&
      d.usage & 0x40 &&
      d.size >= 1024 &&
      d.size <= 65536 &&
      h.spare.size < 48
    ) {
      const u = new Uint32Array(d.size >> 2);
      h.spare.set(b, {
        b,
        u,
        f: new Float32Array(u.buffer),
        u8: new Uint8Array(u.buffer),
        lost: false,
        on: null,
        spare: true,
      });
    }
    return b;
  };
  const bg = D.createBindGroup;
  D.createBindGroup = function (d) {
    const g = bg.call(this, d),
      E = d?.entries;
    if (E && (h.mir.size || h.spare.size) && E.length >= 1)
      for (let i = 0; i < E.length; i++) {
        const b = E[i]?.resource?.buffer;
        if (b && ((h.mir.has(b) && b.label !== 'frame') || (h.spare.size && h.spare.has(b)))) {
          h.groups.set(g, d);
          break;
        }
      }
    if (h.wide && E && E.length >= 3 && E.length <= 24 && !h.groups.has(g)) {
      const b = E[0]?.resource?.buffer;
      if (b && b.usage & 0x80) h.groups.set(g, d);
    }
    return g;
  };
  const wb = Q.writeBuffer;
  Q.writeBuffer = function (b, off, data, o, n) {
    if (h.tap)
      try {
        h.tap(b, off, data, o, n);
      } catch {}
    if (h.rows.size || h.held?.size) {
      const R = h.rows.get(b),
        A = h.held?.get(b);
      if (R || A)
        try {
          const e = data.BYTES_PER_ELEMENT || 1,
            a = (o || 0) * e,
            len = n !== undefined ? n * e : data.byteLength - a,
            src = new Uint8Array(data.buffer || data, (data.byteOffset || 0) + a, len);
          if (A && off + len <= A.byteLength) new Uint8Array(A).set(src, off);
          if (R) R.put(off, src);
        } catch {
          if (R) R.lost = true;
        }
    }
    const M = (h.mir.size ? h.mir.get(b) : null) || (h.spare.size ? h.spare.get(b) : null);
    if (M) {
      try {
        const e = data.BYTES_PER_ELEMENT || 1,
          a = (o || 0) * e,
          len = n !== undefined ? n * e : data.byteLength - a;
        if (off + len <= M.u8.length) {
          M.u8.set(new Uint8Array(data.buffer || data, (data.byteOffset || 0) + a, len), off);
          if (M.on) M.on(off, len);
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
  const E = globalThis.GPUCommandEncoder?.prototype;
  if (E)
    for (const k of ['copyBufferToBuffer', 'clearBuffer']) {
      const f = E[k];
      if (f)
        E[k] = function (...a) {
          if (h.mir.size || h.spare.size) {
            const q = k === 'clearBuffer' ? a[0] : typeof a[1] === 'number' ? a[2] : a[1],
              M = h.mir.get(q) || h.spare.get(q);
            if (M) M.lost = true;
            const R = h.rows.size && h.rows.get(q);
            if (R) R.lost = true;
            if (h.held) h.held.delete(q);
          }
          return f.apply(this, a);
        };
    }
  const sp = (h.sp = C.setPipeline),
    sb = (h.sb = C.setBindGroup),
    dw = (h.dw = C.dispatchWorkgroups),
    di = (h.di = C.dispatchWorkgroupsIndirect);
  h.bg = bg;
  h.cb = cb;
  h.wb = wb;
  const real = (p, k) => (k?.lazy ? k.lazy.get() : p);
  C.setPipeline = function (p) {
    const k = h.pipes.size ? h.pipes.get(p) : undefined;
    if (h.ask) {
      h.ask.k = k || null;
      return;
    }
    let s = this.__spk;
    if (k && (h.run || k.lazy)) {
      s ||= this.__spk = { g: [], k: null, p: null, held: false };
      s.k = k;
      s.p = p;
      s.held = !!k.lazy;
      if (s.held) return;
    } else if (s) {
      s.k = null;
      s.held = false;
    }
    return sp.call(this, p);
  };
  const behind = new WeakMap();
  h.behind = (dev, p) => {
    if (!p || typeof p !== 'object') return null;
    if (behind.has(p)) return behind.get(p);
    let k = null;
    try {
      dev.pushErrorScope('validation');
      try {
        const c = dev.createCommandEncoder().beginComputePass();
        h.ask = { k: null };
        c.setPipeline(p);
        k = h.ask.k;
        h.ask = null;
        c.end();
      } finally {
        h.ask = null;
        dev.popErrorScope().catch(() => {});
      }
    } catch {
      k = null;
    }
    behind.set(p, k);
    return k;
  };
  C.setBindGroup = function (i, g, ...a) {
    if (h.run)
      (this.__spk ||= { g: [], k: null, p: null, held: false }).g[i] =
        a.length && (a.length > 1 ? a[2] : a[0]?.length) ? null : g;
    return a.length ? sb.call(this, i, g, ...a) : sb.call(this, i, g);
  };
  C.dispatchWorkgroups = function (x, y, z) {
    const s = this.__spk;
    if (s && s.k) {
      if (h.run && (y ?? 1) === 1 && (z ?? 1) === 1) {
        if (h.run(this, s, x)) {
          s.held = true;
          return;
        }
      } else if (h.run && h.odd) h.odd('dispatch of another shape');
      if (s.held) {
        sp.call(this, real(s.p, s.k));
        s.held = false;
      }
    }
    return dw.call(this, x, y ?? 1, z ?? 1);
  };
  if (di)
    C.dispatchWorkgroupsIndirect = function (...a) {
      const s = this.__spk;
      if (s && s.k && h.run && h.odd) h.odd('indirect dispatch');
      if (s && s.k && s.held) {
        sp.call(this, real(s.p, s.k));
        s.held = false;
      }
      return di.apply(this, a);
    };
  return h;
})());

export const API = (globalThis.__spk ||= (() => {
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
  for (const k of ['foxes', 'fox', 'fold', 'build', 'compile', 'park', 'prove'])
    A[k] = (...a) =>
      A.impl?.[k]
        ? A.impl[k](...a)
        : k === 'foxes'
          ? []
          : k === 'build' || k === 'compile' || k === 'prove'
            ? Promise.resolve(null)
            : null;
  Object.defineProperty(A, 'on', { get: () => !!A.impl?.on(), enumerable: true });
  A.raw = {
    shader: H.make0 || H.make,
    pipe: H.ca0 || H.ca,
    pipeSync: H.cs,
    group: H.bg,
    buf: H.cb,
    write: H.wb,
    setP: H.sp,
    setG: H.sb,
    go: H.dw,
    goI: H.di,
  };
  const q = globalThis.__spkUse;
  if (Array.isArray(q)) for (const u of q) A.use(u);
  globalThis.__spkUse = {
    push: (...u) => {
      u.forEach(A.use);
      return A.users.length;
    },
  };
  return A;
})());
