//
//
//
const S = (globalThis[Symbol.for('of.gpuwatch')] ||= {
  on: false,
  code: new WeakMap(),
  grab: 0,
  bufs: new WeakMap(),
  groups: new WeakMap(),
  all: true,
  make: null,
});
S.pipes ||= new WeakMap();
const MAXB = 32768;
//
const KERNEL = /\bfn\s+(?:shade_|trace_)\s*\(/;

if (!S.on && typeof GPUDevice !== 'undefined' && typeof GPUQueue !== 'undefined')
  try {
    const D = GPUDevice.prototype,
      Q = GPUQueue.prototype,
      E = GPUCommandEncoder.prototype;
    const make = D.createShaderModule,
      cbuf = D.createBuffer,
      cgrp = D.createBindGroup,
      wr = Q.writeBuffer;
    S.make = make;
    D.createShaderModule = function (d) {
      const m = make.call(this, d);
      if (d && typeof d.code === 'string' && (S.grab || (S.all && KERNEL.test(d.code)))) S.code.set(m, d.code);
      return m;
    };
    const seen = (d) => {
      const c = d?.compute,
        code = c && S.code.get(c.module);
      return code && d.layout && d.layout !== 'auto' && !c.constants
        ? { code, entry: c.entryPoint, layout: d.layout }
        : null;
    };
    const pa = D.createComputePipelineAsync,
      ps = D.createComputePipeline;
    D.createComputePipelineAsync = function (d) {
      const r = pa.call(this, d),
        k = seen(d);
      if (k)
        r.then(
          (p) => {
            S.pipes.set(p, k);
          },
          () => {},
        );
      return r;
    };
    D.createComputePipeline = function (d) {
      const p = ps.call(this, d),
        k = seen(d);
      if (k) S.pipes.set(p, k);
      return p;
    };
    D.createBuffer = function (d) {
      const b = cbuf.call(this, d);
      //
      if (S.all && d && d.usage & 0x40 && !(d.usage & 0x83) && d.size <= MAXB && d.size >= 16 && !d.mappedAtCreation) {
        const u = new Uint32Array(Math.ceil(d.size / 4));
        S.bufs.set(b, { u, b: new Uint8Array(u.buffer), ok: true, keep: false, n: 0 });
      }
      return b;
    };
    D.createBindGroup = function (d) {
      const g = cgrp.call(this, d);
      if (d && d.entries) {
        let m = null;
        for (const e of d.entries) {
          const r = e?.resource;
          if (r && r.buffer && S.bufs.has(r.buffer))
            (m ||= new Map()).set(e.binding, { buf: r.buffer, off: r.offset || 0 });
        }
        if (m) S.groups.set(g, m);
      }
      return g;
    };
    Q.writeBuffer = function (b, off, data, at, n) {
      const r = S.bufs.get(b);
      if (r) {
        if (!r.keep && !S.all) S.bufs.delete(b);
        else
          try {
            const view = ArrayBuffer.isView(data),
              k = (view && data.BYTES_PER_ELEMENT) || 1,
              o = (at || 0) * k,
              len = n === undefined ? data.byteLength - o : n * k;
            if (off + len <= r.b.length && len >= 0) {
              r.b.set(new Uint8Array(view ? data.buffer : data, (view ? data.byteOffset : 0) + o, len), off);
              r.n++;
            } else r.ok = false;
          } catch {
            r.ok = false;
          }
      }
      return arguments.length > 4
        ? wr.call(this, b, off, data, at, n)
        : arguments.length > 3
          ? wr.call(this, b, off, data, at)
          : wr.call(this, b, off, data);
    };
    //
    const lose = (b) => {
      const r = b && S.bufs.get(b);
      if (r) r.ok = false;
    };
    const hook = (name, pick) => {
      const o = E[name];
      if (o)
        E[name] = function (...a) {
          lose(pick(a));
          return o.apply(this, a);
        };
    };
    hook('copyBufferToBuffer', (a) => (typeof a[1] === 'number' ? a[2] : a[1]));
    hook('clearBuffer', (a) => a[0]);
    hook('copyTextureToBuffer', (a) => a[1]?.buffer);
    hook('resolveQuerySet', (a) => a[3]);
    S.on = true;
  } catch {
    S.on = false;
  }

/*                                                                                                              */
export function grabSource(make) {
  if (!S.on) return [make(), null];
  S.grab++;
  try {
    const m = make(),
      c = S.code.get(m) ?? null;
    return [m, c];
  } finally {
    S.grab--;
  }
}
/*                                                                            */
export const pipeSource = (p) => (p && S.pipes.get(p)) || null;
/*                                                                           */
export const rawModule = (device, d) => (S.make || device.createShaderModule).call(device, d);
/*                                                                                                             */
export function groupUniforms(g) {
  const out = new Map(),
    m = g && S.groups.get(g);
  if (!m) return out;
  for (const [k, { buf, off }] of m) {
    const r = S.bufs.get(buf);
    if (r && r.ok && off % 4 === 0) {
      r.keep = true;
      out.set(k, { u: off ? r.u.subarray(off >> 2) : r.u, r });
    }
  }
  return out;
}
/*                                                                       */
export function startWatch() {
  S.all = true;
}
/*                                                    */
export function settleWatch() {
  S.all = false;
}
