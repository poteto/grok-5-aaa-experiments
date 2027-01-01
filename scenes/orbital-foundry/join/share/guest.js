// Interior side of GPU sharing. Runs inside the interior realm before its scene.js is imported.
// The interior gets a facade on its own GPUDevice.prototype. Each object made through it moves onto this
// realm's prototype, so the wrappers of either realm see only their own host's objects.
import { KEY, CLASSES, DEFAULTS, lower, better, covers, anyRealm, methods } from './host.js';

const MAKES = {
  createBuffer: 'GPUBuffer',
  createTexture: 'GPUTexture',
  createSampler: 'GPUSampler',
  createBindGroupLayout: 'GPUBindGroupLayout',
  createBindGroup: 'GPUBindGroup',
  createPipelineLayout: 'GPUPipelineLayout',
  createShaderModule: 'GPUShaderModule',
  createComputePipeline: 'GPUComputePipeline',
  createRenderPipeline: 'GPURenderPipeline',
  createCommandEncoder: 'GPUCommandEncoder',
  createRenderBundleEncoder: 'GPURenderBundleEncoder',
  createQuerySet: 'GPUQuerySet',
  importExternalTexture: 'GPUExternalTexture',
  createComputePipelineAsync: 'GPUComputePipeline',
  createRenderPipelineAsync: 'GPURenderPipeline',
  createView: 'GPUTextureView',
  getBindGroupLayout: 'GPUBindGroupLayout',
  beginComputePass: 'GPUComputePassEncoder',
  beginRenderPass: 'GPURenderPassEncoder',
};
const OWNED = new Set(['GPUBuffer', 'GPUTexture', 'GPUQuerySet']);
const setProto = Object.setPrototypeOf;

export function guest(H, r) {
  const G = globalThis,
    c = H.c,
    on = H.on;
  if (!G.GPUAdapter) return;
  if (!H.relayed || H.realm !== G) {
    H.st.why = 'unknown realm';
    return;
  }
  const N = {};
  for (const n of CLASSES) if (G[n]) N[n] = methods(G[n].prototype);
  const proto = (n) => G[n]?.prototype;
  const adopt = (o, n) => {
    const p = proto(n);
    if (o && p) setProto(o, p);
    return o;
  };
  const facades = new WeakMap(),
    queues = new WeakMap(),
    owned = new WeakMap();
  anyRealm(G);
  for (const n of Object.keys(N)) {
    if (n === 'GPUDevice' || n === 'GPUQueue') continue;
    const pr = proto(n);
    for (const [k, f] of Object.entries(N[n])) {
      const out = k === 'finish' ? (n === 'GPUCommandEncoder' ? 'GPUCommandBuffer' : 'GPURenderBundle') : MAKES[k];
      if (out)
        pr[k] = function () {
          return adopt(f.apply(this, arguments), out);
        };
      else if (k === 'destroy')
        pr[k] = function () {
          const st = owned.get(this);
          if (st) {
            st.held.delete(this);
            owned.delete(this);
          }
          return f.call(this);
        };
      else if (k === 'getMappedRange')
        pr[k] = function () {
          const b = f.apply(this, arguments);
          if (!(b instanceof ArrayBuffer))
            try {
              setProto(b, ArrayBuffer.prototype);
            } catch {}
          return b;
        };
    }
  }
  const tag = (e) => {
    if (e && typeof e === 'object') {
      const n = e[Symbol.toStringTag];
      if (n && N[n] && proto(n))
        try {
          setProto(e, proto(n));
        } catch {}
    }
    return e;
  };
  const D = GPUDevice.prototype,
    Q = GPUQueue.prototype;
  for (const [k, f] of Object.entries(N.GPUDevice)) {
    const out = MAKES[k];
    if (k === 'destroy')
      D[k] = function () {
        const st = facades.get(this);
        return st ? st.destroy() : f.call(this);
      };
    else if (k === 'popErrorScope')
      D[k] = function () {
        const st = facades.get(this);
        return st ? f.call(st.dev).then(tag) : f.call(this);
      };
    else if (out && k.endsWith('Async'))
      D[k] = function (d) {
        const st = facades.get(this);
        if (!st) return f.call(this, d);
        H.last = 'int';
        return f.call(st.dev, d).then(
          (p) => adopt(p, out),
          (e) => {
            throw tag(e);
          },
        );
      };
    else if (out)
      D[k] = function () {
        const st = facades.get(this);
        if (!st) return f.apply(this, arguments);
        H.last = 'int';
        const o = adopt(f.apply(st.dev, arguments), out);
        if (OWNED.has(out)) {
          if (st.dead) N[out].destroy.call(o);
          else {
            st.held.set(o, out);
            owned.set(o, st);
          }
        }
        return o;
      };
    else
      D[k] = function () {
        const st = facades.get(this);
        if (!st) return f.apply(this, arguments);
        H.last = 'int';
        return f.apply(st.dev, arguments);
      };
  }
  for (const [k, f] of Object.entries(N.GPUQueue)) {
    Q[k] = function () {
      const st = queues.get(this);
      if (!st) return f.apply(this, arguments);
      if (st.dead) return k === 'onSubmittedWorkDone' ? Promise.resolve() : undefined;
      H.last = 'int';
      return f.apply(st.q, arguments);
    };
  }
  // What a private device would have reported, so the interior makes the same choices.
  const viewLimits = (dev, want) => {
    const L = dev.limits,
      o = Object.create(proto('GPUSupportedLimits') || Object.prototype);
    for (const k in L) {
      if (typeof L[k] !== 'number') continue;
      const d = DEFAULTS[k],
        w = want[k] !== undefined ? (d !== undefined ? better(k, want[k], d) : want[k]) : d;
      Object.defineProperty(o, k, {
        value: w === undefined ? L[k] : lower(k) ? Math.max(L[k], w) : Math.min(L[k], w),
        enumerable: true,
      });
    }
    return o;
  };
  const viewFeatures = (dev, want) => {
    const keep = new Set([...want, 'core-features-and-limits']);
    return new Set([...dev.features].filter((f) => keep.has(f)));
  };
  function facade(dev, desc) {
    const F = Object.create(D),
      Fq = Object.create(Q),
      ev = new EventTarget();
    let lose,
      onerr = null,
      label = desc.label || '',
      qlabel = '';
    const st = { dev, q: dev.queue, held: new Map(), backs: [], dead: false };
    const lost = new Promise((res) => {
      lose = res;
    });
    const end = (reason, message) => {
      if (st.dead) return;
      st.dead = true;
      for (const [o, n] of st.held) {
        owned.delete(o);
        try {
          N[n].destroy.call(o);
        } catch {}
      }
      st.held.clear();
      for (const b of st.backs.splice(0))
        try {
          b();
        } catch {}
      if (H.guest === me) {
        H.guest = null;
        H.last = 'ext';
      }
      lose({ reason, message });
    };
    st.destroy = () => end('destroyed', 'Device was destroyed.');
    const me = {
      error(e) {
        if (st.dead) return;
        tag(e);
        let x;
        try {
          x = new GPUUncapturedErrorEvent('uncapturederror', { error: e, cancelable: true });
        } catch {
          x = new Event('uncapturederror', { cancelable: true });
          x.error = e;
        }
        try {
          onerr?.call(F, x);
        } catch (err) {
          setTimeout(() => {
            throw err;
          });
        }
        ev.dispatchEvent(x);
        r.outer.report?.('interior: GPU: ' + e.message);
      },
      adopt: (t) => adopt(t, 'GPUTexture'),
      destroy: st.destroy,
    };
    dev.lost.then((i) => end(i.reason, i.message));
    facades.set(F, st);
    queues.set(Fq, st);
    const def = (o, k, d) => Object.defineProperty(o, k, { configurable: true, enumerable: true, ...d });
    def(F, 'queue', { value: Fq });
    def(F, 'lost', { value: lost });
    def(F, 'limits', { value: viewLimits(dev, desc.requiredLimits || {}) });
    def(F, 'features', { value: viewFeatures(dev, desc.requiredFeatures || []) });
    def(F, 'adapterInfo', { value: dev.adapterInfo });
    def(F, 'label', {
      get: () => label,
      set: (v) => {
        label = String(v);
      },
    });
    def(F, 'onuncapturederror', {
      get: () => onerr,
      set: (v) => {
        onerr = typeof v === 'function' ? v : null;
      },
    });
    for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent'])
      Object.defineProperty(F, k, { configurable: true, writable: true, value: ev[k].bind(ev) });
    Object.defineProperty(F, KEY, { value: dev });
    Object.defineProperty(Fq, KEY, { value: st.q });
    def(Fq, 'label', {
      get: () => qlabel,
      set: (v) => {
        qlabel = String(v);
      },
    });
    H.guest = me;
    return F;
  }
  const keep = (st, x) => {
    if (x) {
      if (st.dead) {
        x.release();
        return null;
      }
      st.backs.push(x.release);
    }
    return x;
  };
  G.__joinShare = {
    has: (k) => on.has(k) && !!c[k],
    kit(device, seed, lean) {
      const st = facades.get(device);
      return st && !st.dead && on.has('kit') && c.kit ? keep(st, H.takeKit(seed, lean)) : null;
    },
    earthHas: (f) => on.has('earth') && !!c.earth?.[f] && H.ready,
    async earth(device) {
      const st = facades.get(device);
      if (!st || st.dead || !on.has('earth') || !c.earth) return null;
      const e = keep(st, await H.takeEarth());
      if (!e) return null;
      return {
        noise: e.noise || null,
        low: e.low ? { o: Float32Array.from(e.low.o), M: e.low.N } : null,
        weather: e.weather || null,
        coarse: e.coarse ? { ...e.coarse, o: Float32Array.from(e.coarse.o) } : null,
        detail: e.detail || null,
      };
    },
  };
  const A = GPUAdapter.prototype,
    rd = A.requestDevice;
  let asking = false;
  A.requestDevice = async function (desc, ...rest) {
    const own = (why) => {
      asking = false;
      H.st.why = why;
      H.st.device = false;
      return rd.call(this, desc, ...rest);
    };
    // One facade at a time; helper devices stay private.
    if (!desc?.requiredLimits || asking || H.guest) return rd.call(this, desc, ...rest);
    asking = true;
    let t;
    const dev =
      H.device ||
      (await Promise.race([
        H.wait,
        new Promise((res) => {
          t = setTimeout(() => res(null), 15000);
        }),
      ]));
    clearTimeout(t);
    if (!dev) return own('no exterior device');
    for (const [k, v] of Object.entries(desc.requiredLimits)) {
      const have = dev.limits[k];
      if (have !== undefined && !covers(k, have, v)) return own('limit ' + k);
    }
    for (const f of desc.requiredFeatures || []) if (!dev.features.has(f)) return own('feature ' + f);
    asking = false;
    H.st.device = true;
    H.st.why = '';
    return facade(dev, desc);
  };
}
