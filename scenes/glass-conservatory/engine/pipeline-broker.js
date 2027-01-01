import { holdIdle } from './spd/compile/idle.js';
import { PLAN as SPD_PLAN } from './spd/compile/plan.js';

const STAGES = ['vertex', 'fragment', 'compute'];
const noop = () => {};

class LazyPipe {
  constructor(job) {
    this.job = job;
    this.label = job.desc.label || '';
    this.layouts = [];
  }
  getBindGroupLayout(i) {
    const j = this.job;
    if (j.pipe) return j.pipe.getBindGroupLayout(i);
    return (this.layouts[i] ||= new LazyLayout(j, i));
  }
}
class LazyLayout {
  constructor(job, i) {
    this.job = job;
    this.i = i;
  }
  get real() {
    return this.job.now().getBindGroupLayout(this.i);
  }
}
class LazyGroup {
  constructor(broker, desc) {
    this.b = broker;
    this.desc = desc;
    this.job = desc.layout.job;
    this.g = null;
  }
  get real() {
    return (this.g ||= this.b.o.createBindGroup({ ...this.desc, layout: this.desc.layout.real }));
  }
}
const unwrap = (x) => (x instanceof LazyPipe ? x.job.now() : x instanceof LazyGroup ? x.real : x);

let hooked = false;
function hookPasses() {
  if (hooked) return;
  hooked = true;
  for (const C of [GPURenderPassEncoder, GPUComputePassEncoder, GPURenderBundleEncoder]) {
    const P = C.prototype,
      sp = P.setPipeline,
      sb = P.setBindGroup;
    P.setPipeline = function (p) {
      return sp.call(this, p instanceof LazyPipe ? p.job.now() : p);
    };
    if (P.draw) {
      const dr = P.draw,
        di = P.drawIndexed;
      P.draw = function (n) {
        if (n !== 0) return dr.apply(this, arguments);
      };
      P.drawIndexed = function (n) {
        if (n !== 0) return di.apply(this, arguments);
      };
    }
    P.setBindGroup = function (i, g, ...rest) {
      return sb.call(this, i, g instanceof LazyGroup ? g.real : g, ...rest);
    };
  }
}

const methodsOf = (C) =>
  Object.getOwnPropertyNames(C.prototype).filter(
    (n) => n !== 'constructor' && typeof Object.getOwnPropertyDescriptor(C.prototype, n).value === 'function',
  );
const copyDesc = (d) => {
  if (!d || typeof d !== 'object' || ArrayBuffer.isView(d)) return ArrayBuffer.isView(d) ? d.slice() : d;
  if (Array.isArray(d)) return d.map(copyDesc);
  if (Object.getPrototypeOf(d) !== Object.prototype) return d;
  const o = {};
  for (const k in d) o[k] = copyDesc(d[k]);
  return o;
};

function recorder(C, ops, deps) {
  const rec = { label: '' };
  for (const n of methodsOf(C))
    rec[n] = (...a) => {
      for (let i = 0; i < a.length; i++) {
        const x = a[i];
        if (x instanceof LazyPipe || x instanceof LazyGroup) {
          if (!x.job.pipe) deps.add(x.job);
        } else if (
          x &&
          typeof x === 'object' &&
          (ArrayBuffer.isView(x) || Object.getPrototypeOf(x) === Object.prototype || Array.isArray(x))
        )
          a[i] = copyDesc(x);
      }
      if (n === 'beginRenderPass' || n === 'beginComputePass') {
        const sub = [];
        ops.push((e) => {
          const p = e[n](...a);
          for (const f of sub) f(p);
        });
        return recorder(n === 'beginRenderPass' ? GPURenderPassEncoder : GPUComputePassEncoder, sub, deps);
      }
      if (n === 'finish') return { lazyCmd: true, ops, deps };
      ops.push((e) => e[n](...a.map(unwrap)));
    };
  return rec;
}

function canon(v, ids) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'u';
  if (ids.has(v)) return ids.get(v);
  if (Array.isArray(v) || ArrayBuffer.isView(v)) return '[' + Array.from(v, (x) => canon(x, ids)).join(',') + ']';
  return (
    '{' +
    Object.keys(v)
      .filter((k) => k !== 'label' && v[k] !== undefined)
      .sort()
      .map((k) => k + ':' + canon(v[k], ids))
      .join(',') +
    '}'
  );
}

class SideWarmer {
  constructor(open) {
    this.objs = new Map();
    this.targets = new Map();
    this.queue = [];
    this.ready = open().then((r) => {
      this.d = r.device;
      if (this.closed) {
        this.d.destroy();
        this.d = null;
      } else this.queue.forEach((q) => this._one(...q));
      this.queue = [];
    }, noop);
  }
  add(desc, src) {
    if (this.d) this._one(desc, src);
    else if (!this.closed) this.queue.push([desc, src]);
  }
  _copy(o, src, make) {
    let c = this.objs.get(o);
    if (!c) this.objs.set(o, (c = make(src.get(o))));
    return c;
  }
  _one(desc, src) {
    const d = this.d,
      c = { ...desc };
    try {
      for (const s of ['vertex', 'fragment'])
        if (c[s]) {
          if (!src.has(c[s].module)) return;
          c[s] = { ...c[s], module: this._copy(c[s].module, src, (code) => d.createShaderModule({ code })) };
        }
      if (c.layout && c.layout !== 'auto') {
        if (!src.has(c.layout)) return;
        const groups = Array.from(src.get(c.layout).bindGroupLayouts);
        if (groups.some((g) => g && !src.has(g))) return;
        c.layout = this._copy(c.layout, src, (L) =>
          d.createPipelineLayout({
            ...L,
            bindGroupLayouts: groups.map((g) => g && this._copy(g, src, (G) => d.createBindGroupLayout(G))),
          }),
        );
      }
      const pipe = d.createRenderPipeline(c);
      const S = c.multisample?.count || 1;
      const target = (format, i) => {
        const k = format + S + ':' + i;
        let v = this.targets.get(k);
        if (!v)
          this.targets.set(
            k,
            (v = d
              .createTexture({ size: [1, 1], format, sampleCount: S, usage: GPUTextureUsage.RENDER_ATTACHMENT })
              .createView()),
          );
        return v;
      };
      const pass = {
        colorAttachments: Array.from(c.fragment?.targets || []).map((t, i) => ({
          view: target(t.format, i),
          loadOp: 'clear',
          storeOp: 'discard',
        })),
      };
      if (c.depthStencil)
        pass.depthStencilAttachment = {
          view: target(c.depthStencil.format, 'd'),
          depthLoadOp: 'clear',
          depthStoreOp: 'discard',
          depthClearValue: 0,
        };
      const e = d.createCommandEncoder(),
        p = e.beginRenderPass(pass);
      p.setPipeline(pipe);
      p.end();
      d.queue.submit([e.finish()]);
    } catch (e) {}
  }
  async drain() {
    await this.ready;
    if (this.d) await this.d.queue.onSubmittedWorkDone();
  }
  close() {
    this.closed = true;
    this.queue = [];
    this.objs.clear();
    this.d?.destroy();
    this.d = null;
  }
}

export class PipelineBroker {
  constructor(device, opts = {}) {
    hookPasses();
    this.d = device;
    this.on = true;
    this.opts = opts;
    this.ids = new WeakMap();
    this.interned = new Map();
    this.jobs = new Map();
    this.live = new Set();
    this.dryMods = new Map();
    this.held = [];
    this.draining = null;
    this.stats = { compiled: 0, hits: 0, forced: 0, preheated: 0, unused: 0 };
    this.warmed = new Set();
    this.src = new Map();
    this.side = opts.sideDevice ? new SideWarmer(opts.sideDevice) : null;
    const o = (this.o = {}),
      q = device.queue;
    for (const n of [
      'createShaderModule',
      'createBindGroupLayout',
      'createPipelineLayout',
      'createBindGroup',
      'createCommandEncoder',
      'createRenderPipeline',
      'createComputePipeline',
      'createRenderPipelineAsync',
      'createComputePipelineAsync',
    ])
      o[n] = device[n].bind(device);
    for (const n of ['submit', 'writeBuffer', 'writeTexture', 'onSubmittedWorkDone']) o[n] = q[n].bind(q);
    this._install();
    holdIdle(this, SPD_PLAN.idle);
  }
  _intern(obj, s) {
    let id = this.interned.get(s);
    if (!id) {
      id = '#' + this.interned.size;
      this.interned.set(s, id);
    }
    this.ids.set(obj, id);
    return obj;
  }
  _keep(obj, v) {
    if (this.side) this.src.set(obj, v);
    return obj;
  }
  key(kind, desc) {
    return kind + canon(desc, this.ids);
  }
  _install() {
    const d = this.d,
      o = this.o,
      q = d.queue;
    d.createShaderModule = (desc) => {
      const h = this.shaders?.handle(desc);
      if (h) {
        this.ids.set(h, 'S' + h.hash);
        return h;
      }
      return this._keep(this._intern(o.createShaderModule(desc), 'S' + desc.code), desc.code);
    };
    d.createBindGroupLayout = (desc) =>
      this._keep(this._intern(o.createBindGroupLayout(desc), 'B' + canon(desc, this.ids)), desc);
    d.createPipelineLayout = (desc) =>
      this._keep(this._intern(o.createPipelineLayout(desc), 'P' + canon(desc, this.ids)), desc);
    d.createBindGroup = (desc) =>
      desc.layout instanceof LazyLayout
        ? desc.layout.job.pipe
          ? o.createBindGroup({ ...desc, layout: desc.layout.real })
          : new LazyGroup(this, copyDesc(desc))
        : o.createBindGroup(desc);
    for (const kind of ['createRenderPipeline', 'createComputePipeline']) {
      d[kind] = (desc) => {
        if (this.idleFor) {
          const p = this.idleFor(kind, this.key(kind, desc), desc);
          if (p) return p;
        }
        if (!this.on) return this._kept(kind, desc) || o[kind](desc);
        const j = this._job(kind, desc, true);
        if (j.failed) return j.now();
        return j.pipe || (j.lazy ||= new LazyPipe(j));
      };
      d[kind + 'Async'] = (desc) => {
        if (this.idleFor) {
          const p = this.idleFor(kind, this.key(kind, desc), desc);
          if (p) return Promise.resolve(p);
        }
        if (this.on) {
          const j = this._job(kind, desc, true);
          if (this.onAsync) this.onAsync(j);
          return j.promise;
        }
        const k = this._kept(kind, desc);
        return k ? Promise.resolve(k) : o[kind + 'Async'](desc);
      };
    }
    d.createCommandEncoder = (desc) =>
      this.on ? recorder(GPUCommandEncoder, [], new Set()) : o.createCommandEncoder(desc);
    q.submit = (list) => {
      list = Array.from(list);
      if (!this.held.length && !list.some((c) => c.lazyCmd && [...c.deps].some((j) => !j.pipe)))
        return o.submit(list.map((c) => this._encode(c)));
      const deps = list.flatMap((c) => (c.lazyCmd ? [...c.deps] : []));
      this._hold(deps, () => o.submit(list.map((c) => this._encode(c))));
    };
    q.writeBuffer = (buf, off, data, dOff = 0, size) => {
      if (!this.held.length) return o.writeBuffer(buf, off, data, dOff, size);
      const bpe = data.BYTES_PER_ELEMENT || 1,
        base = data.byteOffset || 0,
        ab = data.buffer || data;
      const n = size === undefined ? data.byteLength - dOff * bpe : size * bpe;
      const copy = ab.slice(base + dOff * bpe, base + dOff * bpe + n);
      this._hold([], () => o.writeBuffer(buf, off, copy));
    };
    q.writeTexture = (dst, data, layout, size) => {
      if (!this.held.length) return o.writeTexture(dst, data, layout, size);
      const copy = (data.buffer || data).slice(data.byteOffset || 0, (data.byteOffset || 0) + data.byteLength);
      const a = [copyDesc(dst), copy, copyDesc(layout), copyDesc(size)];
      this._hold([], () => o.writeTexture(...a));
    };
    const cxt = q.copyExternalImageToTexture?.bind(q);
    o.copyExternalImageToTexture = cxt;
    if (cxt) q.copyExternalImageToTexture = (...a) => (this.held.length ? this._hold([], () => cxt(...a)) : cxt(...a));
    q.onSubmittedWorkDone = () =>
      this.held.length ? this.draining.then(() => o.onSubmittedWorkDone()) : o.onSubmittedWorkDone();
    const owned = (this.owned = new Set());
    const own = (res, read) => {
      res.destroy = () => {
        if (this.held.length) this._hold([], () => Object.getPrototypeOf(res).destroy.call(res));
        else Object.getPrototypeOf(res).destroy.call(res);
      };
      if (read)
        res.mapAsync = (...a) => {
          const f = () => Object.getPrototypeOf(res).mapAsync.apply(res, a);
          return this.held.length ? this.draining.then(f) : f();
        };
      owned.add(res);
      return res;
    };
    o.createBuffer = d.createBuffer.bind(d);
    o.createTexture = d.createTexture.bind(d);
    d.createBuffer = (desc) =>
      this.on ? own(o.createBuffer(desc), desc.usage & GPUBufferUsage.MAP_READ) : o.createBuffer(desc);
    d.createTexture = (desc) => (this.on ? own(o.createTexture(desc)) : o.createTexture(desc));
  }
  _encode(c) {
    if (!c.lazyCmd) return c;
    const e = this.o.createCommandEncoder();
    for (const f of c.ops) f(e);
    return e.finish();
  }
  _hold(deps, fn) {
    if (this.hurry) for (const j of deps) this.hurry(j);
    this.held.push({ deps, fn });
    this.kick();
    this.draining ||= (async () => {
      await null;
      while (this.held.length) {
        const h = this.held[0];
        if (h.deps.some((j) => !j.settled)) {
          await Promise.all(h.deps.map((j) => j.done));
          continue;
        }
        this.held.shift();
        h.fn();
      }
      this.draining = null;
    })();
  }
  _job(kind, desc, used) {
    const k = this.key(kind, desc);
    let j = this.jobs.get(k);
    if (j && used && j.early && j.crashed && !j.lazy) {
      j.used = true;
      return j;
    }
    if (j && used && j.early && (j.failed || j.dropped)) {
      this.jobs.delete(k);
      this.live.delete(j);
      j = null;
    } else if (j && used && j.early && !j.real) {
      j.real = true;
      j.adopt(desc);
    }
    if (j) {
      if (used) {
        if (!j.used) this.stats.hits++;
        j.used = true;
      }
      return j;
    }
    this.stats.compiled++;
    if (used && this.opts.debug)
      console.warn('late compile ' + (desc.label || (desc.fragment || desc.compute || desc.vertex).module.label));
    const o = this.o,
      d = this.d;
    j = {
      kind,
      desc,
      used,
      pipe: null,
      settled: false,
      label: desc.label || (desc.fragment || desc.compute || desc.vertex).module.label,
    };
    j.now = () => {
      if (!j.pipe) {
        this.stats.forced++;
        j.pipe = o[kind](desc);
      }
      return j.pipe;
    };
    j.adopt = (real) => {
      desc = real;
      j.desc = real;
    };
    const start = () => {
      d.pushErrorScope('validation');
      let p;
      try {
        p = o[kind + 'Async'](desc);
      } catch (e) {
        p = Promise.reject(e);
      }
      d.popErrorScope().catch(noop);
      return p;
    };
    let p;
    if (this.later && this.deferring) p = new Promise((res, rej) => this.later.push(() => start().then(res, rej)));
    else if (this.schedule && !used)
      p = this.schedule(j, start).catch((e) => {
        if (e?.fastCrashed) {
          j.crashed = e;
          throw e;
        }
        if (j.real && this.o) return start();
        throw e;
      });
    else p = start();
    j.promise = p;
    j.done = p.then(
      (pipe) => {
        j.pipe ||= pipe;
        j.settled = true;
        this.live.delete(j);
        if (kind === 'createRenderPipeline') this._warm(j);
      },
      () => {
        j.settled = true;
        j.failed = true;
        this.live.delete(j);
        if (j.used && j.lazy) j.now();
      },
    );
    this.live.add(j);
    this.jobs.set(k, j);
    if (!this._kicking) {
      this._kicking = true;
      queueMicrotask(() => {
        this._kicking = false;
        this.kick();
      });
    }
    return j;
  }
  _kept(kind, desc) {
    if (!this.jobs.size) return null;
    const j = this.jobs.get(this.key(kind, desc));
    if (j?.kept) {
      j.kept = false;
      this.stats.unused--;
      this.stats.hits++;
    }
    return j?.pipe;
  }
  kick() {
    this.o.submit([]);
  }
  defer(fn) {
    if (!this.on) return fn();
    this.later ||= [];
    this.deferring = true;
    try {
      return fn();
    } finally {
      this.deferring = false;
    }
  }
  release() {
    const L = this.later;
    this.later = null;
    if (L) {
      L.forEach((f) => f());
      this.kick();
    }
  }
  preheat(kind, desc) {
    const n = this.jobs.size;
    const j = this._job(kind, desc, false);
    if (this.jobs.size > n) this.stats.preheated++;
    return j;
  }
  _warm(j) {
    if (!this.side || !this.on) return;
    const D = j.desc,
      S = D.multisample?.count || 1;
    const sig =
      STAGES.map((s) =>
        D[s] ? this.ids.get(D[s].module) + D[s].entryPoint + canon(D[s].constants, this.ids) : '',
      ).join('|') +
      S +
      canon(D.fragment?.targets, this.ids) +
      canon(D.multisample, this.ids);
    if (this.warmed.has(sig)) return;
    this.warmed.add(sig);
    if (Array.from(D.fragment?.targets || []).some((t) => !t)) return;
    if (D.depthStencil && /stencil/.test(D.depthStencil.format)) return;
    if (this.shaders) {
      const X = this.shaders.resolve(D);
      for (const s of STAGES)
        if (X[s] && this.shaders.src.has(X[s].module)) this.src.set(X[s].module, this.shaders.src.get(X[s].module));
      this.side.add(X, this.src);
      return;
    }
    this.side.add(D, this.src);
  }
  async finish() {
    this.release();
    if (this.lateDone) await this.lateDone();
    this.hurryAll?.();
    for (;;) {
      const wait = [...this.live].map((j) => j.done);
      if (this.draining) wait.push(this.draining);
      if (!wait.length) break;
      await Promise.all(wait);
    }
    if (this.side) await this.side.drain();
    this.stop();
  }
  stop() {
    if (!this.on) return;
    this.release();
    this.dropQueued?.();
    this.on = false;
    for (const h of this.held.splice(0)) h.fn();
    for (const res of this.owned) {
      delete res.destroy;
      delete res.mapAsync;
    }
    this.owned.clear();
    for (const [k, j] of this.jobs) {
      if (j.lazy) j.now();
      j.desc = null;
      j.promise = null;
      if (!j.used) this.stats.unused++;
      if (!j.used && j.pipe) {
        j.kept = true;
        if (this.opts.debug) console.warn('kept preheat ' + j.label);
      } else this.jobs.delete(k);
    }
    this.dryMods.clear();
    this.side?.close();
    this.side = null;
    this.src.clear();
  }
}

export function dryDevice(broker, real = broker.d) {
  const inert = new Proxy(function () {}, {
    get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : inert),
    apply: () => inert,
  });
  const res = (desc = {}) => {
    const s = desc.size;
    const [w, h, dd] = Array.isArray(s)
      ? s
      : s && typeof s === 'object'
        ? [s.width, s.height, s.depthOrArrayLayers]
        : [s];
    return {
      width: w,
      height: h ?? 1,
      depthOrArrayLayers: dd ?? 1,
      size: s,
      format: desc.format,
      mipLevelCount: desc.mipLevelCount || 1,
      sampleCount: desc.sampleCount || 1,
      usage: desc.usage,
      dimension: desc.dimension || '2d',
      label: desc.label || '',
      createView: () => ({}),
      destroy: noop,
      unmap: noop,
      getMappedRange: () => new ArrayBuffer(typeof s === 'number' ? s : 16),
      mapAsync: () => new Promise(noop),
    };
  };
  const pipe = { getBindGroupLayout: () => ({}) };
  const quiet = (fn) => {
    real.pushErrorScope('validation');
    try {
      return fn();
    } finally {
      real.popErrorScope().catch(noop);
    }
  };
  const dev = {
    features: real.features,
    limits: real.limits,
    queue: { submit: noop, writeBuffer: noop, writeTexture: noop, onSubmittedWorkDone: () => new Promise(noop) },
    createBuffer: res,
    createTexture: res,
    createSampler: () => ({}),
    createBindGroup: () => ({}),
    createCommandEncoder: () => inert,
    createShaderModule: (desc) => {
      let m = broker.dryMods.get(desc.code);
      if (!m) {
        m = quiet(() => real.createShaderModule(desc));
        broker.dryMods.set(desc.code, m);
      }
      return m;
    },
    createBindGroupLayout: (desc) => quiet(() => real.createBindGroupLayout(desc)),
    createPipelineLayout: (desc) => quiet(() => real.createPipelineLayout(desc)),
    createRenderPipeline: (desc) => {
      broker.preheat('createRenderPipeline', desc);
      return pipe;
    },
    createComputePipeline: (desc) => {
      broker.preheat('createComputePipeline', desc);
      return pipe;
    },
    createRenderPipelineAsync: (desc) => {
      broker.preheat('createRenderPipeline', desc);
      return new Promise(noop);
    },
    createComputePipelineAsync: (desc) => {
      broker.preheat('createComputePipeline', desc);
      return new Promise(noop);
    },
    pushErrorScope: noop,
    popErrorScope: () => Promise.resolve(null),
  };
  return dev;
}

export function shadow(obj, over) {
  const c = Object.create(obj);
  Object.assign(c, over);
  return c;
}

export function dryRun(broker, fn) {
  try {
    const r = fn(dryDevice(broker));
    if (r && r.catch) r.catch(noop);
  } catch (e) {
    if (broker.opts.debug) console.warn('preheat:', e);
  }
}

export function eagerDevice(broker) {
  const d = broker.d;
  const over = {
    createRenderPipelineAsync: (desc) => Promise.resolve(d.createRenderPipeline(desc)),
    createComputePipelineAsync: (desc) => Promise.resolve(d.createComputePipeline(desc)),
  };
  return new Proxy(d, {
    get: (t, k) => {
      if (k in over) return over[k];
      const v = t[k];
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
}
