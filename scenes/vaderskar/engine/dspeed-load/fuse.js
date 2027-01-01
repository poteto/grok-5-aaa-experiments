import { describe, plan, join } from './fuse-wgsl.js';
import { hash, canon, unpacker, REC } from './rec.js';

export function makePlan(M, cfg = {}) {
  if (!M || M.v !== 1 || !Array.isArray(M.pipes)) return null;
  const { code, expand } = unpacker(M);
  const skip = cfg.skip ? new RegExp(cfg.skip) : null;
  const list = [],
    seen = new Set();
  const ranks = M.pipes
    .filter((q) => !q.s && q.d?.compute && q.r !== undefined)
    .map((q) => q.r)
    .sort((a, b) => a - b);
  const cut = cfg.lead && ranks.length > cfg.lead ? ranks[cfg.lead] : -1;
  for (const q of M.pipes) {
    if (!q.d?.compute || q.alt || M.subst?.[q.d.compute.module?.$m]) continue;
    const d = expand(q.d),
      c = d.compute;
    if (c.constants) continue;
    if (
      Object.keys(d).some((k) => k !== 'compute' && k !== 'layout') ||
      Object.keys(c).some((k) => k !== 'module' && k !== 'entryPoint')
    )
      continue;
    if (skip && skip.test(q.l || '')) continue;
    if (q.s && cfg.setup === 0) continue;
    const lay = d.layout === undefined ? 'auto' : d.layout;
    let groups = 'auto',
      lk = 'auto';
    if (lay !== 'auto') {
      const g = lay?.$p?.bindGroupLayouts;
      if (!g || g.length !== 1 || !g[0]?.$b || Object.keys(lay.$p).length !== 1) continue;
      groups = [g[0].$b.entries];
      lk = JSON.stringify(canon(g[0].$b.entries));
    }
    const src = code(c.module.$m);
    if (!src || !/texture/.test(src)) continue;
    const key = hash(src) + '|' + (c.entryPoint || '') + '|' + lk;
    if (seen.has(key)) continue;
    seen.add(key);
    let K;
    try {
      K = describe(src, c.entryPoint, groups);
    } catch {
      K = 'error';
    }
    if (typeof K === 'string' || !K.shape || K.size > (cfg.one || 12000)) continue;
    K.key = key;
    K.label = q.l || '';
    K.lk = lk;
    K.band = q.s ? 's' : q.r !== undefined && q.r < cut ? 'e' : '';
    if (cfg.apart && new RegExp(cfg.apart).test(K.label)) K.band = 'f';
    list.push(K);
  }
  const lim = M.dev?.requiredLimits || {};
  if (lim.maxBindingsPerBindGroup && lim.maxBindingsPerBindGroup < 200) return [];
  const out = [];
  for (const band of [...new Set(list.map((K) => K.band))]) {
    for (const G of plan(
      list.filter((K) => K.band === band),
      lim,
      band === 'e' ? { ...cfg, max: cfg.leadMax || 8 } : cfg,
    )) {
      try {
        out.push({ G, J: join(G), band });
      } catch {}
    }
  }
  return out;
}

const stand = (C, props) => {
  const o = Object.create(C.prototype);
  Object.defineProperty(o, 'label', { value: '', writable: true, configurable: true });
  Object.assign(o, props);
  return o;
};

export function installFusion(cfg = {}, { side = false } = {}) {
  const G0 = globalThis;
  const S = { state: 'waiting', groups: 0, kernels: 0, served: 0, failed: 0, late: 0, active: true };
  if (!G0.GPUDevice || !G0.GPUComputePassEncoder) {
    S.state = 'unsupported';
    return S;
  }
  const D = GPUDevice.prototype,
    P = GPUComputePassEncoder.prototype;
  const O = {};
  for (const n of [
    'createShaderModule',
    'createBindGroupLayout',
    'createPipelineLayout',
    'createComputePipelineAsync',
    'createComputePipeline',
    'createBindGroup',
  ])
    O[n] = D[n];
  for (const n of ['setPipeline', 'setBindGroup', 'dispatchWorkgroups', 'dispatchWorkgroupsIndirect']) O[n] = P[n];
  let groups = null,
    table = null,
    recP = null;
  const layKeys = new Set();
  const adopt = (M) => {
    const t = performance.now();
    try {
      groups = (M && makePlan(M, cfg)) || [];
    } catch (e) {
      groups = [];
      S.error = String(e?.message || e);
    }
    table = new Map();
    groups.forEach((g, gi) => {
      g.i = gi;
      g.G.members.forEach(({ K }, k) => {
        table.set(K.key, { g, k, K, map: g.J.maps[k] });
        if (K.lk !== 'auto') layKeys.add(K.lk);
      });
    });
    S.groups = groups.length;
    S.kernels = table.size;
    S.planMs = Math.round(performance.now() - t);
    S.state = !M ? 'off: no recording' : table.size ? 'on' : 'empty';
  };
  const rec = () => {
    if (!recP && REC.p) recP = REC.p.then(adopt);
    return recP;
  };
  const mods = new WeakMap(),
    bgls = new WeakMap(),
    pls = new WeakMap(),
    hashes = new Map();
  const h = (c) => {
    let x = hashes.get(c);
    if (!x) hashes.set(c, (x = hash(c)));
    return x;
  };
  D.createShaderModule = function (d) {
    const m = O.createShaderModule.call(this, d);
    if (d && typeof d.code === 'string' && /@compute/.test(d.code)) mods.set(m, d.code);
    return m;
  };
  D.createBindGroupLayout = function (d) {
    const l = O.createBindGroupLayout.call(this, d);
    try {
      const e = Array.from(d.entries || []);
      if (e.length && e.every((x) => x.visibility === 4)) bgls.set(l, JSON.stringify(canon(e)));
    } catch {}
    return l;
  };
  D.createPipelineLayout = function (d) {
    const l = O.createPipelineLayout.call(this, d);
    const g = d?.bindGroupLayouts;
    if (g && g.length === 1 && g[0]) {
      const k = bgls.get(g[0]);
      if (k) pls.set(l, { k, bgl: g[0] });
    }
    return l;
  };
  const find = (d) => {
    if (!S.active || !table || !table.size || !d?.compute || d.compute.constants) return null;
    const c = mods.get(d.compute.module);
    if (!c) return null;
    for (const k in d) if (k !== 'compute' && k !== 'layout' && k !== 'label' && d[k] !== undefined) return null;
    const lk = d.layout === 'auto' || d.layout === undefined ? 'auto' : pls.get(d.layout)?.k;
    if (!lk) return null;
    return table.get(h(c) + '|' + (d.compute.entryPoint || '') + '|' + lk) || null;
  };
  const devs = new WeakMap();
  const devOf = (dev) => {
    let X = devs.get(dev);
    if (!X) devs.set(dev, (X = { dev, g: new Map(), sel: null }));
    return X;
  };
  const groupOf = (dev, g) => {
    const X = devOf(dev);
    let R = X.g.get(g);
    if (R) return R;
    const bgl = O.createBindGroupLayout.call(dev, { label: 'perf.fused', entries: g.J.entries });
    const desc = {
      label: 'perf.fused' + g.i,
      layout: O.createPipelineLayout.call(dev, { bindGroupLayouts: [bgl] }),
      compute: {
        module: O.createShaderModule.call(dev, { label: 'perf.fused' + g.i, code: g.J.code }),
        entryPoint: 'pf_main',
      },
    };
    X.g.set(g, (R = { g, dev, bgl, desc, pipe: null, p: null, bad: false, dummies: null }));
    return R;
  };
  const build = (R) =>
    (R.p ||= O.createComputePipelineAsync.call(R.dev, R.desc).then(
      (p) => (R.pipe ||= p),
      (e) => {
        if (R.pipe) return R.pipe;
        R.bad = true;
        S.failed++;
        S.error = String(e?.message || e).slice(0, 300);
        throw e;
      },
    ));
  const selBuf = (dev) => {
    const X = devOf(dev);
    if (X.sel) return X.sel;
    const n = 64,
      a = new Uint32Array(n * 64);
    for (let i = 0; i < n; i++) a[i * 64] = i;
    X.sel = dev.createBuffer({
      label: 'perf.sel',
      size: a.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    dev.queue.writeBuffer(X.sel, 0, a);
    return X.sel;
  };
  const dummies = (R) => {
    if (R.dummies) return R.dummies;
    const dev = R.dev,
      U = GPUTextureUsage,
      B = GPUBufferUsage,
      shared = (devOf(dev).spare ||= {});
    let nw = 0;
    const one = (k, f) => (shared[k] ||= f());
    return (R.dummies = R.g.J.entries.slice(0, R.g.J.sel).map((e) => {
      if (e.buffer) {
        const t = e.buffer.type;
        if (t === 'uniform') return one('u', () => ({ buffer: dev.createBuffer({ size: 65536, usage: B.UNIFORM }) }));
        if (t === 'read-only-storage')
          return one('r', () => ({ buffer: dev.createBuffer({ size: 1 << 20, usage: B.STORAGE }) }));
        return one('w' + nw++, () => ({ buffer: dev.createBuffer({ size: 1 << 20, usage: B.STORAGE }) }));
      }
      if (e.sampler)
        return one('s' + e.sampler.type, () =>
          dev.createSampler(e.sampler.type === 'comparison' ? { compare: 'less' } : {}),
        );
      const s = e.storageTexture,
        t = e.texture,
        dim = (s || t).viewDimension || '2d';
      const layers = dim.startsWith('cube') ? 6 : 1;
      const mk = (format, usage) =>
        dev
          .createTexture({
            size: [1, 1, layers],
            dimension: dim === '3d' ? '3d' : dim === '1d' ? '1d' : '2d',
            format,
            usage,
          })
          .createView({ dimension: dim });
      if (s) return mk(s.format, U.STORAGE_BINDING);
      const st = t.sampleType || 'float';
      return one(`t${st}${dim}`, () =>
        st === 'depth'
          ? mk('depth32float', U.TEXTURE_BINDING | U.RENDER_ATTACHMENT)
          : mk(st === 'uint' ? 'rgba8uint' : st === 'sint' ? 'rgba8sint' : 'rgba8unorm', U.TEXTURE_BINDING),
      );
    }));
  };
  const twin = (R, m, entries, label) => {
    const dm = dummies(R),
      out = dm.map((resource, binding) => ({ binding, resource }));
    const src = new Map();
    for (const e of entries) src.set(e.binding, e.resource);
    for (const [from, to] of m.map) {
      const r = src.get(from);
      if (r === undefined) throw new Error(`missing binding ${from}`);
      out[to].resource = r;
    }
    out.push({ binding: R.g.J.sel, resource: { buffer: selBuf(R.dev), offset: m.k * 256, size: 16 } });
    return O.createBindGroup.call(R.dev, { label, layout: R.bgl, entries: out });
  };
  const handles = new WeakMap(),
    autoL = new WeakMap(),
    autoG = new WeakMap(),
    kept = new WeakMap();
  const handle = (R, m, d) => {
    const auto = d.layout === 'auto' || d.layout === undefined;
    let lay = auto ? null : pls.get(d.layout).bgl;
    const H = { R, m };
    const o = stand(GPUComputePipeline, {
      getBindGroupLayout(i) {
        if (i !== 0) throw new Error('no bind group ' + i);
        if (!lay) {
          lay = stand(GPUBindGroupLayout, {});
          autoL.set(lay, H);
        }
        return lay;
      },
    });
    o.label = d.label || '';
    handles.set(o, H);
    S.served++;
    return o;
  };
  D.createComputePipelineAsync = function (d) {
    const go = () => {
      const m = find(d);
      if (!m) return O.createComputePipelineAsync.call(this, d);
      const R = groupOf(this, m.g);
      if (R.bad) return O.createComputePipelineAsync.call(this, d);
      return build(R).then(
        () => (side ? R.pipe : handle(R, m, d)),
        () => O.createComputePipelineAsync.call(this, d),
      );
    };
    if (!table && S.active && rec()) return recP.then(go, go);
    return go();
  };
  if (side) return S;
  D.createComputePipeline = function (d) {
    const m = find(d);
    if (!m) return O.createComputePipeline.call(this, d);
    const R = groupOf(this, m.g);
    if (R.bad) return O.createComputePipeline.call(this, d);
    if (!R.pipe) {
      S.late++;
      if (!cfg.sync || !R.p) return O.createComputePipeline.call(this, d);
      R.pipe = O.createComputePipeline.call(this, R.desc);
    }
    return handle(R, m, d);
  };
  D.createBindGroup = function (d) {
    const H = d && autoL.get(d.layout);
    if (H) {
      const g = twin(H.R, H.m, d.entries, d.label);
      autoG.set(g, H);
      return g;
    }
    const g = O.createBindGroup.call(this, d);
    const k = d && bgls.get(d.layout);
    if (k && (!table || layKeys.has(k)))
      kept.set(g, {
        e: Array.from(d.entries, (e) => ({
          binding: e.binding,
          resource: e.resource && e.resource.buffer ? { ...e.resource } : e.resource,
        })),
        t: null,
      });
    return g;
  };
  const passes = new WeakMap();
  const st = (p) => {
    let s = passes.get(p);
    if (!s) passes.set(p, (s = { H: null, g: null, a: null, real: null }));
    return s;
  };
  P.setPipeline = function (p) {
    const H = handles.get(p);
    if (H) {
      const s = st(this);
      s.H = H;
      return O.setPipeline.call(this, H.R.pipe);
    }
    const s = passes.get(this);
    if (s) s.H = null;
    return O.setPipeline.call(this, p);
  };
  P.setBindGroup = function (i, g, ...a) {
    if (i === 0) {
      const s = st(this);
      s.g = g;
      s.a = a;
      s.real = g;
      if (s.H && g && kept.has(g)) {
        ready(this);
        if (s.real !== g) return;
      }
    }
    return O.setBindGroup.call(this, i, g, ...a);
  };
  const ready = (p) => {
    const s = passes.get(p);
    if (!s) return;
    const H = s.H;
    if (!H) {
      if (s.real !== s.g) {
        s.real = s.g;
        O.setBindGroup.call(p, 0, s.g, ...s.a);
      }
      return;
    }
    const g = s.g;
    if (!g || autoG.has(g)) {
      if (g && s.real !== g) {
        s.real = g;
        O.setBindGroup.call(p, 0, g);
      }
      return;
    }
    const k = kept.get(g);
    if (!k) return;
    let t = k.t && k.t.get(H.m);
    if (!t) {
      t = twin(H.R, H.m, k.e, '');
      (k.t ||= new Map()).set(H.m, t);
    }
    if (s.real !== t) {
      s.real = t;
      O.setBindGroup.call(p, 0, t);
    }
  };
  P.dispatchWorkgroups = function (x, y, z) {
    ready(this);
    return O.dispatchWorkgroups.call(this, x, y, z);
  };
  P.dispatchWorkgroupsIndirect = function (b, o) {
    ready(this);
    return O.dispatchWorkgroupsIndirect.call(this, b, o);
  };
  const W0 = G0.Worker;
  if (typeof W0 === 'function') {
    const W = function (url, o) {
      const s = String(url);
      if (S.active && /\/load\/warm\.js$/.test(s) && o?.type === 'module') {
        const u = new URL('./fuse-worker.js', import.meta.url);
        u.searchParams.set('w', new URL(s, location.href).href);
        u.searchParams.set('c', JSON.stringify(cfg));
        return new W0(u, o);
      }
      return new W0(url, o);
    };
    W.prototype = W0.prototype;
    G0.Worker = W;
  }
  S.seen = () => !!rec();
  S.lead = (dev) =>
    Promise.resolve(rec()).then(() => {
      if (groups && S.active) for (const g of groups) if (g.band === 'e') build(groupOf(dev, g)).catch(() => {});
    });
  S.start = (dev) =>
    Promise.resolve(rec()).then(() => {
      if (groups && S.active)
        for (const g of groups) if (g.G.members.some((m) => m.K.lk === 'auto')) build(groupOf(dev, g)).catch(() => {});
    });
  return S;
}
