import { WIRE, install } from './wire.js';

export const isHost = (code) =>
  typeof code === 'string' &&
  code.includes('wk[') &&
  /\bfn\s+\w+A\s*\(/.test(code) &&
  /@compute/.test(code) &&
  /\bvar\s*<\s*storage[^>]*>\s*wk\s*:/.test(code) &&
  /\bvar\s*<\s*storage[^>]*>\s*nd\s*:/.test(code) &&
  /\bvar\s*<\s*storage[^>]*>\s*ed\s*:/.test(code);

export const FINAL = new WeakMap();
const see = (make) => {
  const f = function (d) {
    const m = make.call(this, d);
    try {
      if (m && !FINAL.has(m) && isHost(d?.code)) {
        FINAL.set(m, d.code);
        WIRE.found?.(m, d.code, this, d.label || '');
      }
    } catch {}
    return m;
  };
  f.__spflesh = 1;
  return f;
};
export function watchFinal() {
  if (typeof GPUDevice === 'undefined') return;
  const P = GPUDevice.prototype;
  if (!watchFinal.done) {
    watchFinal.done = 1;
    install();
    P.createShaderModule = see(P.createShaderModule);
  }
  if (P.__exMake && !watchFinal.ex) {
    watchFinal.ex = 1;
    P.__exMake = see(P.__exMake);
  }
}
if (typeof document !== 'undefined') watchFinal();

export function wrap(o, k, make) {
  const own = Object.getOwnPropertyDescriptor(o, k),
    prev = o[k].bind(o),
    g = make(prev);
  let off = false;
  const f = function () {
    return (off ? prev : g).apply(this, arguments);
  };
  o[k] = f;
  return () => {
    off = true;
    if (o[k] !== f) return;
    if (own) Object.defineProperty(o, k, own);
    else delete o[k];
  };
}

const bytes = (d, a = 0, n) => {
  if (d instanceof ArrayBuffer) return new Uint8Array(d, a, n ?? d.byteLength - a);
  const e = d.BYTES_PER_ELEMENT || 1;
  return new Uint8Array(d.buffer, d.byteOffset + a * e, n !== undefined ? n * e : d.byteLength - a * e);
};

export function tapBuffers(dev) {
  const made = new WeakSet(),
    data = new Map(),
    groups = new Map();
  let pend = new Map(),
    on = true;
  const keep = (u) => {
    const c = new Uint32Array(u.byteLength >> 2);
    new Uint8Array(c.buffer).set(u.subarray(0, c.byteLength));
    return c;
  };
  let budget = 48 << 20;
  const flush = () => {
    for (const [b, u] of pend) {
      if (u && u.byteLength <= budget) {
        budget -= u.byteLength;
        data.set(b, keep(u));
      } else data.set(b, null);
    }
    pend = new Map();
  };
  const undo = [
    wrap(dev, 'createBuffer', (mk) => (d) => {
      const b = mk(d);
      if (on && b && !d?.mappedAtCreation) made.add(b);
      return b;
    }),
    wrap(
      dev.queue,
      'writeBuffer',
      (w) =>
        function (b, off, d, a, n) {
          if (on && made.has(b))
            try {
              if (!off && !pend.has(b) && !data.has(b)) {
                if (!pend.size) queueMicrotask(flush);
                pend.set(b, bytes(d, a || 0, n));
              } else {
                pend.delete(b);
                data.set(b, null);
              }
            } catch {
              pend.delete(b);
              data.set(b, null);
            }
          return w.apply(null, arguments);
        },
    ),
    wrap(dev, 'createBindGroup', (mk) => (d) => {
      const g = mk(d);
      if (on)
        try {
          const E = d?.entries && [...d.entries];
          if (
            E?.length === 6 &&
            E.every((e) => e.resource?.buffer && !e.resource.offset && e.resource.size === undefined)
          ) {
            const L = [];
            for (const e of E) L[e.binding] = e.resource.buffer;
            if (L.filter(Boolean).length === 6 && made.has(L[2])) {
              groups.set(g, L);
              for (const k of [2, 3, 5])
                if (pend.has(L[k])) {
                  data.set(L[k], keep(pend.get(L[k])));
                  pend.delete(L[k]);
                }
            }
          }
        } catch {}
      return g;
    }),
  ];
  return {
    groups,
    data,
    stop() {
      on = false;
      flush();
      for (const f of undo.reverse()) f();
    },
    clear() {
      groups.clear();
      data.clear();
    },
  };
}

export function record(H, enc0, entryOf) {
  const seq = [],
    groups = new Set();
  let cur = null,
    why = null,
    passes = 0;
  const odd = (k) => {
    why ||= 'host also calls ' + String(k);
    return () => {};
  };
  const quiet = { end() {}, pushDebugGroup() {}, popDebugGroup() {}, insertDebugMarker() {} };
  const trap = (o) =>
    new Proxy(o, {
      get: (t, k) => (k in t || typeof k === 'symbol' || k === 'then' ? t[k] : k === 'label' ? '' : odd(k)),
    });
  const pass = trap({
    ...quiet,
    setBindGroup(i, g, ...r) {
      if (i !== 0 || (r[0] && r[0].length)) why ||= 'host binds more groups';
      groups.add(g);
    },
    setPipeline(p) {
      cur = entryOf(p);
      if (!cur) why ||= 'unknown pipeline ' + (p?.label || '');
    },
    dispatchWorkgroups(x, y = 1, z = 1) {
      if (y !== 1 || z !== 1) why ||= 'dispatch shape';
      if (x > 0) seq.push([cur, x]);
    },
  });
  const enc = trap({
    pushDebugGroup() {},
    popDebugGroup() {},
    insertDebugMarker() {},
    beginComputePass() {
      passes++;
      return pass;
    },
  });
  try {
    enc0.call(H, enc);
  } catch (e) {
    why ||= 'cannot record: ' + (e?.message || e);
  }
  if (!why && (groups.size !== 1 || !passes || !seq.length)) why = 'unexpected passes';
  return why ? { why } : { seq, group: [...groups][0] };
}
