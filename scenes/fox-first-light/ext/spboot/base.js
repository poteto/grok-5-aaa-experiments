const WATCHERS = [
  '__spkHooks',
  '__spfHooks',
  '__spstillTap',
  '__spshareW',
  '__spdrawSeen',
  '__spfleshWire',
  '__spgTap',
  '__spvlitTap',
];

export const G = (globalThis.__spbootHooks ||= (() => {
  const g = {
    ok: false,
    on: false,
    n: 0,
    out: 0,
    kb: 0,
    sent: 0,
    flushes: 0,
    ms: 0,
    staged: true,
    dev: null,
    none: {
      label: 'spbootNone',
      getBindGroupLayout() {
        throw new Error('no pipeline');
      },
    },
    asked: [],
    watch: false,
  };
  for (const k of ['start', 'stop', 'flush', 'later']) g[k] = () => {};
  const D = globalThis.GPUDevice?.prototype,
    Q = globalThis.GPUQueue?.prototype,
    B = globalThis.GPUBuffer?.prototype,
    E = globalThis.GPUCommandEncoder?.prototype;
  const RP = globalThis.GPURenderPassEncoder?.prototype,
    CP = globalThis.GPUComputePassEncoder?.prototype;
  if (!D || !Q || !B || !E || !RP || !CP) return g;
  if (
    [
      Q.writeBuffer,
      Q.submit,
      B.destroy,
      B.mapAsync,
      D.createBuffer,
      D.createCommandEncoder,
      Q.onSubmittedWorkDone,
      RP.setPipeline,
      CP.setPipeline,
      E.finish,
    ].some((f) => typeof f !== 'function')
  )
    return g;
  if (
    WATCHERS.some((k) => globalThis[k]) ||
    Object.keys(globalThis).some((k) => /^__sp\w*(Hooks|Tap|Seen|Wire|W)$/.test(k))
  ) {
    g.why = 'other watchers sit beneath';
    return g;
  }
  const wb = Q.writeBuffer,
    sb = Q.submit,
    de = B.destroy,
    ma = B.mapAsync,
    cb = D.createBuffer,
    ce = D.createCommandEncoder,
    ow = Q.onSubmittedWorkDone,
    cbb = E.copyBufferToBuffer,
    gmr = B.getMappedRange,
    um = B.unmap;
  const put = (q, b, off, data, o, n) =>
    n === undefined
      ? o === undefined
        ? wb.call(q, b, off, data)
        : wb.call(q, b, off, data, o)
      : wb.call(q, b, off, data, o, n);
  const held = new Map();
  let bytes = 0,
    timer = 0;
  const spans = (R) => {
    if (R.length > 1) R.sort((x, y) => x[0] - y[0]);
    const o = [];
    for (let i = 0; i < R.length;) {
      const a = R[i][0];
      let e = R[i][1];
      for (i++; i < R.length && R[i][0] <= e; i++) if (R[i][1] > e) e = R[i][1];
      o.push([a, e]);
    }
    return o;
  };
  const plain = (b, H, L) => {
    for (const [a, e] of L) {
      g.out++;
      g.sent += (e - a) / 1024;
      wb.call(H.q, b, a, H.u, a - H.base, e - a);
    }
  };
  const flush = (g.flush = () => {
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    if (!held.size) return;
    const t0 = performance.now();
    const all = [...held].map(([b, H]) => [b, H, spans(H.r)]);
    held.clear();
    bytes = 0;
    g.flushes++;
    let total = 0;
    for (const [, , L] of all) for (const [a, e] of L) total += e - a;
    const dev = g.dev,
      q = all[0][1].q;
    let done = false;
    if (
      g.staged &&
      dev &&
      cbb &&
      gmr &&
      um &&
      total >= 1 << 20 &&
      dev.queue === q &&
      total <= (dev.limits?.maxBufferSize || 0) &&
      all.every((x) => x[1].q === q)
    ) {
      let st = null;
      try {
        st = cb.call(dev, { size: total, usage: 4 | 2, mappedAtCreation: true, label: 'spbootStage' });
        const u = new Uint8Array(gmr.call(st)),
          enc = ce.call(dev);
        let at = 0;
        for (const [b, H, L] of all)
          for (const [a, e] of L) {
            u.set(H.u.subarray(a - H.base, e - H.base), at);
            cbb.call(enc, st, at, b, a, e - a);
            at += e - a;
          }
        um.call(st);
        sb.call(q, [fin.call(enc)]);
        done = true;
        g.sent += total / 1024;
        for (const x of all) g.out += x[2].length;
        const s = st;
        ow.call(q).then(
          () => de.call(s),
          () => {},
        );
      } catch {
        g.staged = false;
        try {
          if (st) de.call(st);
        } catch {}
      }
    }
    if (!done)
      for (const [b, H, L] of all)
        try {
          plain(b, H, L);
        } catch (e) {
          console.warn('[spboot] write:', e?.message || e);
        }
    g.ms += performance.now() - t0;
  });
  const room = (b, q, at, len) => {
    let H = held.get(b);
    if (H && (at < H.base || at + len > H.base + H.u.length)) {
      const base = Math.min(H.base, at),
        end = Math.max(H.base + H.u.length, at + len);
      if (end - base > 32 << 20) {
        held.delete(b);
        bytes -= H.u.length;
        plain(b, H, spans(H.r));
        H = null;
      } else {
        const u = new Uint8Array(end - base);
        u.set(H.u, H.base - base);
        bytes += u.length - H.u.length;
        H.u = u;
        H.base = base;
      }
    }
    if (!H) {
      const whole = b.size <= 4 << 20,
        base = whole ? 0 : at,
        size = whole ? b.size : Math.min(b.size - at, Math.max(len, 1 << 20));
      held.set(b, (H = { q, base, u: new Uint8Array(size), r: [] }));
      bytes += size;
    }
    return H;
  };
  Q.writeBuffer = function (b, off, data, o, n) {
    if (!g.on) {
      if (held.size && held.has(b)) flush();
      return put(this, b, off, data, o, n);
    }
    const at = off === undefined ? 0 : off,
      es = data?.BYTES_PER_ELEMENT || 1,
      a = (o || 0) * es,
      len = n !== undefined ? n * es : data?.byteLength - a;
    if (
      !b ||
      typeof at !== 'number' ||
      !(len > 0) ||
      len > 16 << 20 ||
      at % 4 ||
      len % 4 ||
      !(at + len <= b.size) ||
      !(a + len <= data.byteLength) ||
      !(b.usage & 8) ||
      (b.mapState && b.mapState !== 'unmapped')
    ) {
      flush();
      return put(this, b, off, data, o, n);
    }
    let H;
    try {
      H = room(b, this, at, len);
      H.u.set(new Uint8Array(data.buffer || data, (data.byteOffset || 0) + a, len), at - H.base);
    } catch {
      flush();
      return put(this, b, off, data, o, n);
    }
    g.n++;
    g.kb += len / 1024;
    const R = H.r,
      e = at + len;
    let hit = false;
    for (let i = R.length - 1; i >= 0 && i >= R.length - 6; i--) {
      const x = R[i];
      if (at <= x[1] && e >= x[0]) {
        if (at < x[0]) x[0] = at;
        if (e > x[1]) x[1] = e;
        hit = true;
        break;
      }
    }
    if (!hit) {
      R.push([at, e]);
      if (R.length > 512) H.r = spans(R);
    }
    if (bytes > 128 << 20) flush();
  };
  B.destroy = function () {
    if (held.size) {
      const H = held.get(this);
      if (H) {
        bytes -= H.u.length;
        held.delete(this);
      }
    }
    return de.call(this);
  };
  B.mapAsync = function (...x) {
    if (held.size && held.has(this)) flush();
    return ma.apply(this, x);
  };
  const tiny = new WeakSet(),
    idle = new WeakSet(),
    encs = new WeakMap(),
    fin = E.finish;
  const TX = globalThis.GPUTexture?.prototype,
    ct = D.createTexture,
    cv = TX?.createView;
  if (ct && cv) {
    D.createTexture = function (d) {
      const t = ct.call(this, d);
      if (d?.label === 'warm' && t) tiny.add(t);
      return t;
    };
    TX.createView = function (...a) {
      const v = cv.apply(this, a);
      if (tiny.has(this) && v) tiny.add(v);
      return v;
    };
  }
  const br = E.beginRenderPass,
    bc = E.beginComputePass;
  const live = () => g.on || held.size > 0;
  E.beginRenderPass = function (d) {
    if (live()) {
      const v = d?.depthStencilAttachment?.view || d?.colorAttachments?.[0]?.view;
      if (v && tiny.has(v)) {
        if (!encs.has(this)) encs.set(this, 1);
      } else encs.set(this, 0);
    }
    return br.call(this, d);
  };
  E.beginComputePass = function (d) {
    if (live()) encs.set(this, 0);
    return d === undefined ? bc.call(this) : bc.call(this, d);
  };
  for (const k of [
    'copyBufferToBuffer',
    'copyBufferToTexture',
    'copyTextureToBuffer',
    'clearBuffer',
    'resolveQuerySet',
  ]) {
    const f = E[k];
    if (typeof f === 'function')
      E[k] = function (...a) {
        if (live()) encs.set(this, 0);
        return f.apply(this, a);
      };
  }
  E.finish = function (...a) {
    const c = fin.apply(this, a);
    if (live() && c && encs.get(this) === 1) idle.add(c);
    return c;
  };
  Q.submit = function (l) {
    if (held.size) {
      let skip = false;
      try {
        skip = l?.length > 0 && Array.prototype.every.call(l, (c) => idle.has(c));
      } catch {}
      if (!skip) flush();
    }
    return sb.call(this, l);
  };
  g.start = () => {
    g.on = true;
  };
  g.stop = () => {
    g.on = false;
    flush();
  };
  g.later = (ms = 30) => {
    g.on = false;
    if (held.size && !timer) timer = setTimeout(flush, ms);
  };
  for (const X of [RP, CP]) {
    const sp = X.setPipeline;
    X.setPipeline = function (p) {
      if (p === g.none) return;
      return sp.call(this, p);
    };
  }
  g.join = null;
  {
    const cm = D.createShaderModule,
      bg = D.createBindGroup,
      cpa = D.createComputePipelineAsync,
      sp = CP.setPipeline;
    if ([cm, bg, cpa, D.createBindGroupLayout, D.createPipelineLayout].every((f) => typeof f === 'function')) {
      const codes = (g.codes = new WeakMap());
      g.below = () => ({ mod: cm, cpa });
      D.createShaderModule = function (d) {
        const m = cm.call(this, d);
        if (g.join && m && typeof d?.code === 'string' && d.code.length <= 12000 && /^sp/.test(d.label || ''))
          codes.set(m, d.code);
        return m;
      };
      D.createBindGroup = function (d) {
        const J = g.joined;
        return bg.call(this, (J && J.bind(d)) || d);
      };
      CP.setPipeline = function (p) {
        const J = g.joined;
        return sp.call(this, (J && p && J.pipe(p)) || p);
      };
    }
  }
  for (const [k, c] of [
    ['createRenderPipelineAsync', 0],
    ['createComputePipelineAsync', 1],
  ]) {
    const f = D[k];
    if (typeof f !== 'function') return g;
    D[k] = function (d) {
      if (c && g.join && d && this === g.joinDev) {
        const code = g.codes.get(d.compute?.module);
        const j = code && g.join.take(d, code);
        if (j) return j;
      }
      if (!g.watch || !d) return f.call(this, d);
      const e = { d, c, dev: this, label: d.label || '', done: false, p: null };
      g.asked.push(e);
      let pr;
      try {
        pr = f.call(this, d);
      } catch (x) {
        e.done = true;
        throw x;
      }
      e.job = pr.then(
        (p) => {
          e.done = true;
          e.p = p;
        },
        () => {
          e.done = true;
        },
      );
      return pr;
    };
  }
  g.ok = true;
  return g;
})());
