import { noteJobs } from './groom.js';

export const W = (globalThis.__spshareW ||= (() => {
  const w = {
    groups: new Map(),
    lights: new Map(),
    cap: new Map(),
    jobs: new Map(),
    ubo: new Map(),
    layouts: new WeakMap(),
    raw: null,
    on: true,
  };
  if (typeof GPUDevice === 'undefined' || !globalThis.GPUQueue || !globalThis.GPUComputePassEncoder) return w;
  const D = GPUDevice.prototype,
    B = GPUBuffer.prototype,
    Q = GPUQueue.prototype,
    C = GPUComputePassEncoder.prototype;
  const bytes = (d, o = 0, n) => {
    const e = d.BYTES_PER_ELEMENT || 1;
    return new Uint8Array(d.buffer || d, (d.byteOffset || 0) + o * e, (n ?? (d.length ?? d.byteLength) - o) * e);
  };
  w.raw = {
    shader: D.createShaderModule,
    pipe: D.createComputePipelineAsync,
    group: D.createBindGroup,
    buf: D.createBuffer,
    write: Q.writeBuffer,
    setP: C.setPipeline,
    setG: C.setBindGroup,
    go: C.dispatchWorkgroups,
    goI: C.dispatchWorkgroupsIndirect,
  };
  const cb = D.createBuffer;
  D.createBuffer = function (d) {
    const L = d?.label;
    const b = cb.call(this, d);
    if (w.on && L) {
      if (L === 'heroHeads' || L === 'heroPts')
        w.cap.set(
          b,
          d.mappedAtCreation
            ? { mem: null, map: null }
            : { mem: d.size <= 256 << 20 ? new ArrayBuffer(Math.ceil(d.size / 4) * 4) : null, map: null },
        );
      else if (L === 'heroJobs') w.jobs.set(b, { buf: new ArrayBuffer(d.size), n: 0, hi: 0, ver: 0 });
      else if (L === 'heroU' && d.size >= 1024) w.ubo.set(b, new ArrayBuffer(d.size));
    }
    return b;
  };
  const gm = B.getMappedRange,
    um = B.unmap;
  B.getMappedRange = function (...a) {
    const m = gm.apply(this, a);
    const c = w.cap.size && w.cap.get(this);
    if (c && !a[0]) c.map = m;
    return m;
  };
  B.unmap = function () {
    const c = w.cap.size && w.cap.get(this);
    if (c && c.map) {
      try {
        c.mem = c.map.slice(0);
      } catch {}
      c.map = null;
    }
    return um.call(this);
  };
  const cl = D.createBindGroupLayout;
  if (cl)
    D.createBindGroupLayout = function (d) {
      const l = cl.call(this, d);
      try {
        if (w.on && d?.entries?.length > 7 && d.entries.length <= 24)
          w.layouts.set(
            l,
            Array.from(d.entries, (e) => ({ ...e })),
          );
      } catch {}
      return l;
    };
  w.layout = cl;
  const bg = D.createBindGroup;
  D.createBindGroup = function (d) {
    const g = bg.call(this, d);
    if (w.on && (w.ubo.size || w.jobs.size) && d?.entries) {
      const E = d.entries;
      if (E.length >= 7 && w.jobs.has(r0(E, 5))) {
        const r = [];
        for (const e of E) r[e.binding] = e.resource;
        if (r[6]?.buffer && r.length === E.length && Array.from(r).every(Boolean))
          w.groups.set(g, { r, layout: d.layout, off: r[5].offset || 0 });
      } else if (E.length >= 2 && r0(E) && w.ubo.has(r0(E)))
        w.lights.set(g, { layout: d.layout, ubo: r0(E), n: E.length });
      else if (
        E.length >= 2 &&
        E.length <= 16 &&
        r0(E) &&
        r0(E).usage & 0x40 &&
        r0(E).size >= 1024 &&
        r0(E).label !== 'frame' &&
        w.maybe.size < 256
      )
        w.maybe.set(g, { layout: d.layout, ubo: r0(E), n: E.length });
    }
    return g;
  };
  w.maybe = new Map();
  w.light = (g, ubo) => {
    let l = w.lights.get(g);
    if (!l && g && ubo) {
      const m = w.maybe.get(g);
      if (m && m.ubo === ubo) w.lights.set(g, (l = m));
    }
    return l;
  };
  function r0(E, b = 0) {
    for (const e of E) if (e.binding === b) return e.resource?.buffer;
    return null;
  }
  const wb = Q.writeBuffer;
  Q.writeBuffer = function (b, off, data, o, n) {
    if (w.jobs.size || w.ubo.size || w.cap.size) {
      const j = w.jobs.get(b);
      if (j) {
        const v = bytes(data, o, n);
        if (off + v.length <= j.buf.byteLength) {
          new Uint8Array(j.buf).set(v, off);
          if (off === 0) {
            j.n = v.length >> 5;
            if (w.groom?.on)
              try {
                noteJobs(b, j.buf, j.n);
              } catch {}
          } else j.hi = Math.max(j.hi, (off + v.length + 15) >> 4);
          j.ver++;
        }
      } else {
        const u = w.ubo.get(b);
        if (u) {
          const v = bytes(data, o, n);
          if (off + v.length <= u.byteLength) new Uint8Array(u).set(v, off);
        } else if (w.cap.size) {
          const c = w.cap.get(b);
          if (c?.mem) {
            const v = bytes(data, o, n);
            if (off + v.length <= c.mem.byteLength) new Uint8Array(c.mem).set(v, off);
          }
        }
      }
    }
    return n !== undefined
      ? wb.call(this, b, off, data, o, n)
      : o !== undefined
        ? wb.call(this, b, off, data, o)
        : wb.call(this, b, off, data);
  };
  return w;
})());
