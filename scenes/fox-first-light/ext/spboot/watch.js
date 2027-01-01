export const W = (globalThis.__spbootWatch ||= (() => {
  const w = {
    ok: false,
    on: false,
    S: null,
    mods: new WeakMap(),
    mir: new Map(),
    groups: new WeakMap(),
    pipes: new Map(),
    ver: 0,
  };
  const D = globalThis.GPUDevice?.prototype,
    Q = globalThis.GPUQueue?.prototype,
    B = globalThis.GPUBuffer?.prototype,
    E = globalThis.GPUCommandEncoder?.prototype;
  const RP = globalThis.GPURenderPassEncoder?.prototype,
    CP = globalThis.GPUComputePassEncoder?.prototype,
    RB = globalThis.GPURenderBundleEncoder?.prototype;
  if (!D || !Q || !B || !E || !RP || !CP) return w;
  const RC = ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect'],
    CC = ['dispatchWorkgroups', 'dispatchWorkgroupsIndirect'];
  const need = [
    D.createShaderModule,
    D.createBuffer,
    D.createBindGroup,
    D.createRenderPipeline,
    D.createRenderPipelineAsync,
    D.createComputePipeline,
    D.createComputePipelineAsync,
    Q.writeBuffer,
    B.getMappedRange,
    B.unmap,
    RP.setPipeline,
    RP.setBindGroup,
    CP.setPipeline,
    CP.setBindGroup,
    ...RC.map((k) => RP[k]),
    ...CC.map((k) => CP[k]),
  ];
  if (need.some((f) => typeof f !== 'function')) return w;
  const raw = (w.raw = {
    mod: D.createShaderModule,
    r: D.createRenderPipeline,
    ra: D.createRenderPipelineAsync,
    c: D.createComputePipeline,
    ca: D.createComputePipelineAsync,
  });
  D.createShaderModule = function (d) {
    const m = raw.mod.call(this, d);
    if (w.on && m && typeof d?.code === 'string' && d.code.length >= 3000)
      w.mods.set(m, { code: d.code, label: d.label || '' });
    return m;
  };
  D.createRenderPipelineAsync = function (d) {
    return w.S ? w.S.make(raw.ra, this, d, 0) : raw.ra.call(this, d);
  };
  D.createComputePipelineAsync = function (d) {
    return w.S ? w.S.make(raw.ca, this, d, 1) : raw.ca.call(this, d);
  };
  const cb = D.createBuffer,
    mapped = new WeakMap();
  D.createBuffer = function (d) {
    const b = cb.call(this, d);
    if (
      w.on &&
      b &&
      d &&
      d.usage & 64 &&
      !(d.usage & 128) &&
      (d.size <= 65536 || (/^spcardsFrames$/.test(d.label || '') && d.size <= 64 << 20)) &&
      w.mir.size < 4000
    ) {
      const u = new Uint32Array(d.size >> 2);
      const M = { b, u, u8: new Uint8Array(u.buffer), ver: 0, lost: false, used: false };
      w.mir.set(b, M);
      if (d.mappedAtCreation) mapped.set(b, M);
    }
    return b;
  };
  const wb = Q.writeBuffer;
  Q.writeBuffer = function (b, off, data, o, n) {
    const M = w.mir.size ? w.mir.get(b) : undefined;
    if (M)
      try {
        const e = data.BYTES_PER_ELEMENT || 1,
          a = (o || 0) * e,
          len = n !== undefined ? n * e : data.byteLength - a,
          at = off || 0;
        if (at + len <= M.u8.length) M.u8.set(new Uint8Array(data.buffer || data, (data.byteOffset || 0) + a, len), at);
        else M.lost = true;
        M.ver++;
        if (M.used) w.ver++;
      } catch {
        M.lost = true;
        M.ver++;
        w.ver++;
      }
    return n === undefined
      ? o === undefined
        ? wb.call(this, b, off, data)
        : wb.call(this, b, off, data, o)
      : wb.call(this, b, off, data, o, n);
  };
  const gm = B.getMappedRange,
    um = B.unmap;
  B.getMappedRange = function (...a) {
    const r = gm.apply(this, a);
    const M = mapped.get(this);
    if (M) (M.maps ||= []).push([a[0] || 0, r]);
    return r;
  };
  B.unmap = function () {
    const M = mapped.get(this);
    if (M) {
      mapped.delete(this);
      try {
        for (const [o, r] of M.maps || [])
          M.u8.set(new Uint8Array(r, 0, Math.max(0, Math.min(r.byteLength, M.u8.length - o))), o);
      } catch {
        M.lost = true;
      }
      M.maps = null;
      M.ver++;
    }
    return um.call(this);
  };
  for (const k of ['copyBufferToBuffer', 'clearBuffer']) {
    const f = E[k];
    if (typeof f !== 'function') continue;
    E[k] = function (...a) {
      if (w.mir.size) {
        const M = w.mir.get(k === 'clearBuffer' ? a[0] : typeof a[1] === 'number' ? a[2] : a[1]);
        if (M) {
          M.lost = true;
          M.ver++;
          w.ver++;
        }
      }
      return f.apply(this, a);
    };
  }
  const de = B.destroy;
  if (typeof de === 'function')
    B.destroy = function () {
      if (w.mir.size) w.mir.delete(this);
      return de.call(this);
    };
  const bg = D.createBindGroup;
  w.group = (g, d) => {
    const L = d?.entries;
    if (!g || !L) return;
    let o = null;
    for (let i = 0; i < L.length; i++) {
      const x = L[i],
        M = x?.resource?.buffer && w.mir.get(x.resource.buffer);
      if (M) (o ||= [])[x.binding] = { M, off: (x.resource.offset || 0) >> 2 };
    }
    if (o) w.groups.set(g, o);
  };
  D.createBindGroup = function (d) {
    const g = bg.call(this, d);
    if (w.mir.size)
      try {
        w.group(g, d);
      } catch {}
    return g;
  };
  for (const [X, calls] of [
    [RP, RC],
    [CP, CC],
  ]) {
    const sp = X.setPipeline,
      sb = X.setBindGroup;
    X.setPipeline = function (p) {
      if (w.pipes.size) {
        const k = w.pipes.get(p);
        let s = this.__sbw;
        if (k) {
          s ||= this.__sbw = { g: [], k: null, now: null, ver: -1 };
          s.k = k;
          s.ver = -1;
          s.now = k.alt && (k.stale || w.off) ? k.alt : p;
          return sp.call(this, s.now);
        }
        if (s) s.k = null;
      }
      return sp.call(this, p);
    };
    X.setBindGroup = function (i, g) {
      if (w.S) {
        const s = (this.__sbw ||= { g: [], k: null, now: null, ver: -1 });
        const q = (g && w.groups.get(g)) || null;
        if (s.g[i] !== q) {
          s.g[i] = q;
          s.ver = -1;
        }
      }
      return arguments.length > 2 ? sb.apply(this, arguments) : sb.call(this, i, g);
    };
    for (const m of calls) {
      const f = X[m];
      X[m] = function () {
        const s = this.__sbw;
        if (s && s.k && s.ver !== w.ver) {
          const q = w.S.pick(s.k, s.g);
          s.ver = w.ver;
          if (q !== s.now) {
            s.now = q;
            sp.call(this, q);
          }
        }
        return f.apply(this, arguments);
      };
    }
  }
  if (RB?.setPipeline) {
    const sp = RB.setPipeline;
    RB.setPipeline = function (p) {
      const k = w.pipes.size ? w.pipes.get(p) : null;
      return sp.call(this, k && w.S ? w.S.plain(k) : p);
    };
  }
  w.stop = () => {
    w.on = false;
    w.S = null;
    w.mir.clear();
    w.pipes.clear();
    w.mods = new WeakMap();
    w.groups = new WeakMap();
  };
  w.ok = true;
  return w;
})());
