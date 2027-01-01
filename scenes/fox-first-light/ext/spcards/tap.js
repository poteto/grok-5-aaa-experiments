export const TAP = (globalThis.__spcardsTap ||= (() => {
  const T = {
    on: true,
    code: new WeakMap(),
    pipes: new Map(),
    byDesc: new Map(),
    byLabel: new Map(),
    layouts: new WeakMap(),
    bgl: new WeakMap(),
    groups: new WeakMap(),
    raw: null,
    mir: new Map(),
    watchW: false,
  };
  const D = globalThis.GPUDevice?.prototype,
    Q = globalThis.GPUQueue?.prototype;
  if (!D || !Q) return T;
  const raw = (T.raw = {
    mod: D.createShaderModule,
    rp: D.createRenderPipeline,
    rpa: D.createRenderPipelineAsync,
    cpa: D.createComputePipelineAsync,
  });
  D.createShaderModule = function (d) {
    const m = raw.mod.call(this, d);
    if (T.on && m && typeof d?.code === 'string') T.code.set(m, d.code);
    return m;
  };
  const wanted = (d) =>
    T.on &&
    d &&
    d.vertex &&
    d.fragment &&
    d.layout &&
    d.layout !== 'auto' &&
    !(d.vertex.buffers && [...d.vertex.buffers].some(Boolean));
  const entry = (d) => {
    let e = T.byDesc.get(d);
    if (!e) {
      e = { d, label: d.label || d.fragment.module?.label || '', p: null };
      T.byDesc.set(d, e);
      const l = T.byLabel.get(e.label);
      if (l) l.push(e);
      else T.byLabel.set(e.label, [e]);
    }
    return e;
  };
  T.entry = entry;
  T.wanted = wanted;
  D.createRenderPipeline = function (d) {
    const p = raw.rp.call(this, d);
    if (wanted(d)) {
      const e = entry(d);
      e.p = p;
      T.pipes.set(p, e);
    }
    return p;
  };
  D.createRenderPipelineAsync = function (d) {
    if (!wanted(d)) return raw.rpa.call(this, d);
    const e = entry(d);
    return raw.rpa.call(this, d).then((p) => {
      e.p = p;
      T.pipes.set(p, e);
      return p;
    });
  };
  const pl = D.createPipelineLayout;
  D.createPipelineLayout = function (d) {
    const l = pl.call(this, d);
    if (T.on && d?.bindGroupLayouts) T.layouts.set(l, [...d.bindGroupLayouts]);
    return l;
  };
  const bl = D.createBindGroupLayout;
  D.createBindGroupLayout = function (d) {
    const l = bl.call(this, d);
    if (T.on && d?.entries)
      try {
        T.bgl.set(
          l,
          [...d.entries].map((e) => ({ ...e })),
        );
      } catch {}
    return l;
  };
  const bg = D.createBindGroup;
  D.createBindGroup = function (d) {
    const g = bg.call(this, d);
    if (T.on && d?.entries)
      try {
        T.groups.set(g, {
          layout: d.layout,
          entries: [...d.entries].map((e) => ({
            binding: e.binding,
            resource: e.resource?.buffer
              ? { buffer: e.resource.buffer, offset: e.resource.offset, size: e.resource.size }
              : e.resource,
          })),
        });
      } catch {}
    return g;
  };
  const cb = D.createBuffer;
  D.createBuffer = function (d) {
    if (T.on && d && d.usage & (16 | 128) && !(d.usage & 7) && d.size <= 256e6)
      return cb.call(this, { ...d, usage: d.usage | 4 });
    return cb.call(this, d);
  };
  const wb = Q.writeBuffer;
  Q.writeBuffer = function (b, off, data, o, n) {
    if (T.watchW && b && data) {
      const m = T.mir.get(b);
      if (m)
        try {
          const es = data.BYTES_PER_ELEMENT || 1,
            a = (o || 0) * es,
            len = n !== undefined ? n * es : data.byteLength - a;
          if ((off || 0) + len <= m.u.length) {
            m.u.set(new Uint8Array(data.buffer || data, (data.byteOffset || 0) + a, len), off || 0);
            m.n++;
            m.len = Math.max(m.len, (off || 0) + len);
          }
        } catch {}
    }
    return n === undefined
      ? o === undefined
        ? wb.call(this, b, off, data)
        : wb.call(this, b, off, data, o)
      : wb.call(this, b, off, data, o, n);
  };
  return T;
})());

export function watchStandIns(dev) {
  if (!TAP.raw || !Object.hasOwn(dev, 'createRenderPipeline')) return;
  const f = dev.createRenderPipeline;
  dev.createRenderPipeline = function (d) {
    const p = f.call(this, d);
    try {
      if (p && TAP.wanted(d) && !TAP.pipes.has(p)) TAP.pipes.set(p, TAP.entry(d));
    } catch {}
    return p;
  };
}
export function entryOf(p) {
  if (!p) return null;
  let e = TAP.pipes.get(p);
  if (e) return e;
  const F = globalThis.__spfHooks?.pipes?.get?.(p);
  if (F?.d) {
    e = TAP.byDesc.get(F.d);
    if (!e && F.M?.code) {
      e = { d: F.d, label: F.label || '', p };
      TAP.byDesc.set(F.d, e);
      if (F.d.fragment?.module) TAP.code.set(F.d.fragment.module, F.M.code);
      if (F.V?.code && F.d.vertex?.module) TAP.code.set(F.d.vertex.module, F.V.code);
    }
    if (e) {
      TAP.pipes.set(p, e);
      return e;
    }
  }
  if (p.label && !(globalThis.GPURenderPipeline && p instanceof GPURenderPipeline)) {
    const l = TAP.byLabel.get(p.label);
    if (l?.length === 1) {
      TAP.pipes.set(p, l[0]);
      return l[0];
    }
  }
  return null;
}
export function mirror(b) {
  let m = TAP.mir.get(b);
  if (!m) {
    const u = new Uint8Array(Math.ceil(b.size / 4) * 4);
    m = { u, f: new Float32Array(u.buffer), w: new Uint32Array(u.buffer), n: 0, len: 0 };
    TAP.mir.set(b, m);
    TAP.watchW = true;
  }
  return m;
}
export const makeModule = (dev, code, label) => TAP.raw.mod.call(dev, { code, label });

export const makePipe = (dev, d) =>
  TAP.raw.rpa.call(dev, d).then((p) => {
    const T = [];
    try {
      const view = (format) => {
        const t = dev.createTexture({ size: [4, 4], format, usage: GPUTextureUsage.RENDER_ATTACHMENT });
        T.push(t);
        return t.createView();
      };
      const desc = {
        colorAttachments: [...(d.fragment?.targets || [])].map((t) =>
          t ? { view: view(t.format), loadOp: 'clear', storeOp: 'discard' } : null,
        ),
      };
      if (d.depthStencil)
        desc.depthStencilAttachment = {
          view: view(d.depthStencil.format),
          depthClearValue: 0,
          depthLoadOp: 'clear',
          depthStoreOp: 'discard',
        };
      const e = dev.createCommandEncoder(),
        q = e.beginRenderPass(desc);
      q.setPipeline(p);
      q.end();
      dev.queue.submit([e.finish()]);
    } catch {}
    for (const t of T) t.destroy();
    return p;
  });
export const makeComp = (dev, d) => TAP.raw.cpa.call(dev, d);
