export const TAP = (globalThis.__spcrustTap ||= (() => {
  const T = {
    on: true,
    code: new WeakMap(),
    pipes: new Map(),
    byDesc: new Map(),
    byLabel: new Map(),
    layouts: new WeakMap(),
    groups: new WeakMap(),
    raw: null,
    watchW: false,
    mir: new Map(),
    waits: [],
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
  const wanted = (d) => T.on && d && d.vertex && d.fragment && d.layout && d.layout !== 'auto' && d.depthStencil;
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
  const bg = D.createBindGroup;
  D.createBindGroup = function (d) {
    const g = bg.call(this, d);
    if (T.on && g && d?.entries)
      try {
        const b = [];
        for (const e of d.entries)
          if (e?.resource?.buffer)
            b.push({
              b: e.resource.buffer,
              off: e.resource.offset || 0,
              size: e.resource.size || e.resource.buffer.size - (e.resource.offset || 0),
              i: e.binding,
            });
        if (b.length) T.groups.set(g, b);
      } catch {}
    return g;
  };
  const wb = Q.writeBuffer;
  Q.writeBuffer = function (b, off, data, o, n) {
    if (T.watchW && b && data) {
      const m = T.mir.get(b);
      if (m)
        try {
          const es = data.BYTES_PER_ELEMENT || 1,
            a = (o || 0) * es,
            len = n !== undefined ? n * es : data.byteLength - a,
            at = (off || 0) - m.off;
          if (at >= 0 && at < m.u.length) {
            m.u.set(
              new Uint8Array(data.buffer || data, (data.byteOffset || 0) + a, Math.min(len, m.u.length - at)),
              at,
            );
            m.n++;
            m.len = at + len;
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
const fromFold = (p) => {
  const F = globalThis.__spfHooks?.pipes?.get?.(p);
  if (!F?.d) return null;
  let e = TAP.byDesc.get(F.d);
  if (!e && F.M?.code) {
    e = TAP.entry(F.d);
    e.p ||= p;
    if (F.d.fragment?.module && !TAP.code.has(F.d.fragment.module)) TAP.code.set(F.d.fragment.module, F.M.code);
    if (F.V?.code && F.d.vertex?.module && !TAP.code.has(F.d.vertex.module)) TAP.code.set(F.d.vertex.module, F.V.code);
  }
  return e || null;
};

export function takeHeld(dev) {
  try {
    const L = globalThis.__spfHooks?.lazy;
    if (!TAP.on || !TAP.entry || !Array.isArray(L)) return;
    for (const Z of L) {
      const F = Z?.k;
      if (!F?.p || F.c || F.dev !== dev || !TAP.wanted(F.d)) continue;
      const e = fromFold(F.p);
      if (e) TAP.pipes.set(F.p, e);
    }
  } catch {}
}
export function entryOf(p) {
  if (!p) return null;
  let e = TAP.pipes.get(p);
  if (e) return e;
  e = fromFold(p);
  if (e) {
    TAP.pipes.set(p, e);
    return e;
  }
  if (p.label && !(globalThis.GPURenderPipeline && p instanceof GPURenderPipeline)) {
    const l = TAP.byLabel.get(p.label);
    if (l?.length === 1) {
      TAP.pipes.set(p, l[0]);
      return l[0];
    }
    const k = TAP.kin?.get(p.label);
    if (k) {
      TAP.pipes.set(p, k);
      return k;
    }
  }
  return null;
}

export async function resolve(p) {
  if (entryOf(p) || !p?.ready?.then) return entryOf(p);
  try {
    const q = await p.ready;
    const e = q && typeof q === 'object' ? TAP.pipes.get(q) || fromFold(q) : null;
    if (e) TAP.pipes.set(p, e);
  } catch {}
  return entryOf(p);
}
export function mirror(b, off = 0, size = b.size) {
  let m = TAP.mir.get(b);
  if (!m) {
    const u = new Uint8Array(Math.ceil(size / 4) * 4);
    m = { u, f: new Float32Array(u.buffer), n: 0, off, len: 0 };
    TAP.mir.set(b, m);
    TAP.watchW = true;
  }
  return m;
}

export function keepKin(list) {
  TAP.kin = new Map();
  for (const e of list) {
    const l = TAP.byLabel.get(e.label);
    if (e.label && l?.length === 1) TAP.kin.set(e.label, e);
  }
}
export function forget() {
  TAP.on = false;
  TAP.byLabel.clear();
  TAP.byDesc.clear();
}
export const makeModule = (dev, code, label) => TAP.raw.mod.call(dev, { code, label });
export const makePipe = (dev, d) => TAP.raw.rpa.call(dev, d);
export const makeComp = (dev, d) => TAP.raw.cpa.call(dev, d);
