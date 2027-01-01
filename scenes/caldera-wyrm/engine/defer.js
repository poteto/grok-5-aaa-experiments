import { lanes } from './lanes.js';
import { WARMED } from './ahead.js';

const STAND = Symbol('pending pipeline');
const REC = Symbol('recorded commands');
let patched = false;

function acceptStandIns() {
  if (patched) return;
  patched = true;
  for (const C of [
    globalThis.GPUComputePassEncoder,
    globalThis.GPURenderPassEncoder,
    globalThis.GPURenderBundleEncoder,
  ]) {
    if (!C) continue;
    const set = C.prototype.setPipeline;
    C.prototype.setPipeline = function (p) {
      return set.call(this, p && p[STAND] ? p.real : p);
    };
  }
}
export const isStandIn = (p) => !!(p && p[STAND]);

const methods = (C) =>
  Object.getOwnPropertyNames(C.prototype).filter(
    (n) => n !== 'constructor' && typeof Object.getOwnPropertyDescriptor(C.prototype, n).value === 'function',
  );
const plain = (v) => {
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};

const snap = (v) => {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(snap);
  if (ArrayBuffer.isView(v)) return Array.from(v);
  if (!plain(v)) return v;
  const o = {};
  for (const k in v) o[k] = snap(v[k]);
  return o;
};
const copyBytes = (data, off = 0, size) => {
  const view = ArrayBuffer.isView(data),
    el = (view && data.BYTES_PER_ELEMENT) || 1;
  return new Uint8Array(
    view ? data.buffer : data,
    (view ? data.byteOffset : 0) + off * el,
    size === undefined ? data.byteLength - off * el : size * el,
  ).slice();
};

export function deferPipelines(device) {
  acceptStandIns();
  const Q = device.queue,
    undo = [];
  const hook = (o, n, f) => {
    const mine = Object.prototype.hasOwnProperty.call(o, n),
      prev = o[n],
      orig = (...a) => prev.apply(o, a);
    o[n] = f(orig);
    undo.push(() => {
      if (mine) o[n] = prev;
      else delete o[n];
    });
    return orig;
  };
  let active = true,
    error = null,
    strict = 0;
  const queue = [],
    busy = new Map();
  let head = 0,
    pacing = false,
    draining = false,
    idle = [],
    fences = 0;
  let L = null;
  const pending = () => (L ? L.pending() : head < queue.length || pacing);
  const hold = (list, d) => {
    for (const r of list) {
      const n = (busy.get(r) || 0) + d;
      if (n) busy.set(r, n);
      else busy.delete(r);
    }
  };
  const blocked = (op) => {
    if (op.deps) for (const s of op.deps) if (!s.done) return true;
    return false;
  };
  const run = (op) => {
    if (error) return;
    try {
      op.fn();
    } catch (e) {
      error ||= e;
    }
  };
  function drain() {
    if (L) return L.drain();
    if (draining || pacing) return;
    draining = true;
    try {
      while (head < queue.length && !blocked(queue[head])) {
        const op = queue[head];
        queue[head++] = null;
        if (op.res) hold(op.res, -1);
        if (!op.fence) {
          run(op);
          continue;
        }
        op.fn?.();
        if (op.pace && head < queue.length && ++fences % 4 === 0) {
          pacing = true;
          const go = () => {
            pacing = false;
            drain();
          };
          done().then(go, go);
          break;
        }
      }
    } finally {
      draining = false;
    }
    if (head === queue.length) {
      queue.length = 0;
      head = 0;
      if (!pacing) {
        const w = idle;
        idle = [];
        for (const f of w) f();
      }
    }
  }
  const enqueue = (op) => {
    if (L) return L.enqueue(op);
    if (op.res) hold(op.res, 1);
    queue.push(op);
  };
  const fence = () => (pending() ? new Promise((fn) => enqueue({ fence: true, fn })) : Promise.resolve());
  let owed = 0;
  const later = (r, fn) => {
    if (active && busy.has(r)) {
      const n =
        r.size ??
        r.width *
          r.height *
          r.depthOrArrayLayers *
          (/32float|32uint/.test(r.format) && r.format.startsWith('rgba') ? 16 : r.format === 'rgba16float' ? 8 : 4);
      owed += n;
      enqueue({
        res: [r],
        fn: () => {
          owed -= n;
          fn();
        },
      });
      if (owed > 1 << 26) L.unpace();
    } else fn();
  };
  L = lanes({
    queue,
    busy,
    hold,
    blocked,
    run,
    done: () => done(),
    idle: () => {
      const w = idle;
      idle = [];
      for (const f of w) f();
    },
  });
  const texOf = new WeakMap(),
    inGroup = new WeakMap();
  const resOf = (x) => texOf.get(x) || x;
  const mkBuf = hook(device, 'createBuffer', (make) => (d) => {
    const b = make(d),
      kill = b.destroy.bind(b);
    b.destroy = () => later(b, kill);
    if (d.usage & (GPUBufferUsage.MAP_READ | GPUBufferUsage.MAP_WRITE)) {
      const map = b.mapAsync.bind(b);
      b.mapAsync = (...a) =>
        active && busy.has(b)
          ? L.wait(b).then(() => {
              if (error) throw error;
              return map(...a);
            })
          : map(...a);
    }
    return b;
  });
  const mkTex = hook(device, 'createTexture', (make) => (d) => {
    const t = make(d),
      kill = t.destroy.bind(t),
      view = t.createView.bind(t);
    t.destroy = () => later(t, kill);
    t.createView = (...a) => {
      const v = view(...a);
      texOf.set(v, t);
      return v;
    };
    return t;
  });
  const mkBG = hook(device, 'createBindGroup', (make) => (d) => {
    const g = make(d),
      l = [];
    for (const e of d.entries) {
      const r = e.resource;
      if (r && !(r instanceof GPUSampler)) l.push(r.buffer || resOf(r));
    }
    inGroup.set(g, l);
    return g;
  });
  const layouts = new WeakMap();
  hook(device, 'createBindGroupLayout', (make) => (d) => {
    const l = make(d);
    layouts.set(l, [...d.entries]);
    return l;
  });
  hook(device, 'createPipelineLayout', (make) => (d) => {
    const l = make(d);
    layouts.set(l, [...d.bindGroupLayouts]);
    return l;
  });
  const collect = (v, out) => {
    if (v === null || typeof v !== 'object') return;
    if (v instanceof GPUBuffer || v instanceof GPUTexture) out.add(v);
    else if (v instanceof GPUTextureView) {
      if (!texOf.has(v)) out.unknown = true;
      out.add(resOf(v));
    } else if (v instanceof GPUBindGroup) {
      const l = inGroup.get(v);
      if (!l) out.unknown = true;
      else
        for (const r of l) {
          if (r instanceof GPUTextureView) out.unknown = true;
          out.add(r);
        }
    } else if (
      (globalThis.GPURenderBundle && v instanceof GPURenderBundle) ||
      (globalThis.GPUQuerySet && v instanceof GPUQuerySet)
    )
      out.unknown = true;
    else if (Array.isArray(v)) for (const x of v) collect(x, out);
    else if (plain(v)) for (const k in v) collect(v[k], out);
  };
  const recorder = (names, rec) => {
    const cmds = [],
      o = {};
    for (const n of names)
      o[n] = (...a) => {
        a = a.map(snap);
        collect(a, rec.res);
        cmds.push([n, a]);
      };
    if (o.setPipeline)
      o.setPipeline = (p) => {
        if (isStandIn(p) && !p.done) rec.deps.add(p);
        cmds.push(['setPipeline', [p]]);
      };
    return [o, cmds];
  };
  const replay = (target, cmds) => {
    for (const [n, a, sub] of cmds) {
      const r = target[n](...a);
      if (sub) replay(r, sub);
    }
  };
  const CM = methods(GPUComputePassEncoder),
    RM = methods(GPURenderPassEncoder),
    EM = methods(GPUCommandEncoder);
  const encode = (rec) => {
    const e = mkEnc(...rec.args);
    replay(e, rec.cmds);
    return e.finish();
  };
  const mkEnc = hook(device, 'createCommandEncoder', (make) => (...args) => {
    const rec = { [REC]: true, args, res: new Set(), deps: new Set() },
      [enc, cmds] = recorder(EM, rec);
    rec.cmds = cmds;
    const pass =
      (n, M) =>
      (...a) => {
        a = a.map(snap);
        collect(a, rec.res);
        const [p, c] = recorder(M, rec);
        cmds.push([n, a, c]);
        return p;
      };
    enc.beginComputePass = pass('beginComputePass', CM);
    enc.beginRenderPass = pass('beginRenderPass', RM);
    enc.finish = () => rec;
    return enc;
  });
  const submit = hook(Q, 'submit', (sub) => (list) => {
    for (const c of list) {
      const rec = c && c[REC] ? c : null,
        fn = () => sub([rec ? encode(rec) : c]);
      const res = rec && !rec.res.unknown ? rec.res : null;
      if (!L.must(res, rec?.deps)) {
        fn();
        continue;
      }
      enqueue({ res, deps: rec?.deps, fn });
    }
  });
  hook(Q, 'writeBuffer', (w) => (b, o, data, ...r) => {
    if (!busy.has(b)) return w(b, o, data, ...r);
    const c = copyBytes(data, ...r);
    enqueue({ res: [b], fn: () => w(b, o, c) });
  });
  hook(Q, 'writeTexture', (w) => (dst, data, layout, size) => {
    if (!busy.has(dst.texture)) return w(dst, data, layout, size);
    const c = copyBytes(data),
      D = snap(dst),
      L = snap(layout),
      S = snap(size);
    enqueue({ res: [dst.texture], fn: () => w(D, c, L, S) });
  });
  const done = hook(Q, 'onSubmittedWorkDone', (f) => () => {
    if (!pending()) return active && !strict ? L.pace() : f();
    if (strict) return fence().then(f);
    enqueue({ fence: true, pace: true });
    return Promise.resolve();
  });
  const scratch = new Map(),
    owned = [],
    warmups = [];
  const get = (k, f) => {
    let v = scratch.get(k);
    if (!v) scratch.set(k, (v = f()));
    return v;
  };
  const keep = (x) => (owned.push(x), x);
  const DIMS = ['2d', '2d-array', '3d'],
    FMT = {
      float: 'rgba8unorm',
      'unfilterable-float': 'rgba8unorm',
      depth: 'depth32float',
      uint: 'r32uint',
      sint: 'r32sint',
    };
  function filler(e) {
    if (e.buffer) {
      const t = e.buffer.type || 'uniform';
      if (e.buffer.hasDynamicOffset || e.buffer.minBindingSize > 65536) return null;
      return {
        buffer: get(`b${t}${t === 'storage' ? e.binding : ''}`, () =>
          keep(mkBuf({ size: 65536, usage: t === 'uniform' ? GPUBufferUsage.UNIFORM : GPUBufferUsage.STORAGE })),
        ),
      };
    }
    if (e.sampler) {
      const c = e.sampler.type === 'comparison';
      return get('s' + c, () => device.createSampler(c ? { compare: 'less' } : {}));
    }
    if (!e.texture || e.texture.multisampled) return null;
    const st = e.texture.sampleType || 'float',
      dim = e.texture.viewDimension || '2d',
      f = FMT[st];
    if (!f || !DIMS.includes(dim) || (st === 'depth' && dim === '3d')) return null;
    return get(f + dim, () =>
      keep(
        mkTex({
          size: [1, 1, 1],
          format: f,
          dimension: dim === '3d' ? '3d' : '2d',
          usage: GPUTextureUsage.TEXTURE_BINDING | (st === 'depth' ? GPUTextureUsage.RENDER_ATTACHMENT : 0),
        }),
      ).createView({ dimension: dim }),
    );
  }
  function warm(desc, pipe) {
    const L = layouts.get(desc.layout),
      ds = desc.depthStencil;
    if (
      !L ||
      !desc.fragment ||
      desc.vertex.buffers?.length ||
      (desc.multisample?.count || 1) > 1 ||
      (ds && ds.format !== 'depth32float')
    )
      return;
    const targets = [...desc.fragment.targets];
    if (
      targets.some(
        (t) =>
          t &&
          !/^rgba?(8unorm|16float|32float)$|^r(8unorm|16float|32float)$|^rg(8unorm|16float|32float)$/.test(t.format),
      )
    )
      return;
    const groups = [];
    for (const l of L) {
      const E = layouts.get(l);
      if (!E) return;
      const entries = E.map((e) => ({ binding: e.binding, resource: filler(e) }));
      if (entries.some((e) => !e.resource)) return;
      groups.push(mkBG({ layout: l, entries }));
    }
    const att = (f, i) =>
      get(`a${f}${i}`, () =>
        keep(mkTex({ size: [1, 1], format: f, usage: GPUTextureUsage.RENDER_ATTACHMENT })).createView(),
      );
    const pd = {
      colorAttachments: targets.map((t, i) => t && { view: att(t.format, i), loadOp: 'clear', storeOp: 'discard' }),
    };
    if (ds)
      pd.depthStencilAttachment = {
        view: att(ds.format, 'd'),
        depthLoadOp: 'clear',
        depthClearValue: 0,
        depthStoreOp: 'discard',
      };
    const e = mkEnc(),
      rp = e.beginRenderPass(pd);
    rp.setPipeline(pipe);
    groups.forEach((g, i) => rp.setBindGroup(i, g));
    rp.draw(3);
    rp.end();
    submit([e.finish()]);
    warmups.push(done().catch(() => {}));
  }
  const all = [];
  for (const k of ['createComputePipelineAsync', 'createRenderPipelineAsync'])
    hook(device, k, (make) => (desc) => {
      if (!active || !desc || !desc.layout || desc.layout === 'auto') return make(desc);
      const s = {
        [STAND]: true,
        label: desc.label || '',
        real: null,
        done: false,
        getBindGroupLayout: (i) => s.real.getBindGroupLayout(i),
      };
      s.ready = make(desc)
        .then(
          (p) => {
            s.real = p;
            if (active && desc.vertex && !WARMED.has(p) && p instanceof GPURenderPipeline) {
              device.pushErrorScope('validation');
              try {
                warm(desc, p);
              } catch {}
              device.popErrorScope().catch(() => {});
            }
          },
          (e) => {
            if (s.label.startsWith('geo/body')) console.warn(s.label + ': off:', e.message);
            else error ||= e;
          },
        )
        .then(() => {
          s.done = true;
          drain();
        });
      all.push(s.ready);
      return Promise.resolve(s);
    });
  const stop = () => {
    active = false;
    while (undo.length) undo.pop()();
  };
  return {
    get active() {
      return active;
    },
    async waiting(fn) {
      strict++;
      try {
        return await fn();
      } finally {
        strict--;
      }
    },
    async finish() {
      await Promise.all(all);
      drain();
      if (pending()) await new Promise((r) => idle.push(r));
      await Promise.all(warmups);
      await done().catch(() => {});
      stop();
      for (const x of owned) x.destroy();
      if (error) throw error;
    },
    abort() {
      queue.length = 0;
      head = 0;
      busy.clear();
      L.clear();
      stop();
    },
  };
}
