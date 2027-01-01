const real = new WeakMap();
const resolve = (p) => {
  const h = real.get(p);
  return h ? (h.pipe ||= h.make()) : p;
};
let patched = false;

let gate = null,
  open = null;

export function lazy(device, desc, compute = false) {
  const kind = compute ? 'createComputePipeline' : 'createRenderPipeline';
  const make = () => GPUDevice.prototype[kind].call(device, desc);
  install();
  const stand = { label: desc.label || '', getBindGroupLayout: (i) => resolve(stand).getBindGroupLayout(i) };
  real.set(stand, { pipe: null, make });
  return stand;
}

function install() {
  if (!patched) {
    patched = true;
    for (const P of [
      GPURenderPassEncoder.prototype,
      GPUComputePassEncoder.prototype,
      GPURenderBundleEncoder.prototype,
    ]) {
      const set = P.setPipeline;
      P.setPipeline = function (p) {
        return set.call(this, resolve(p));
      };
    }
  }
}

const shelved = new WeakMap();
export const shelf = {
  put(owner, name, key, make) {
    const m = shelved.get(owner) || {};
    delete m[name];
    const v = make();
    m[name] = { key, v };
    shelved.set(owner, m);
    return v;
  },
  take(owner, name, key) {
    const m = shelved.get(owner),
      s = m?.[name];
    if (!s) return null;
    delete m[name];
    return key !== false && s.key === key ? s.v : null;
  },
  clear(owner) {
    shelved.delete(owner);
  },
};

function warmer(device) {
  const views = new Map(),
    texs = [];
  const view = (format, sampleCount, i) => {
    const k = format + sampleCount + ':' + i;
    let v = views.get(k);
    if (!v) {
      const t = device.createTexture({
        size: [4, 4],
        format,
        sampleCount,
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
        label: 'warm',
      });
      texs.push(t);
      views.set(k, (v = t.createView()));
    }
    return v;
  };
  let q = [];
  const flush = () => {
    const list = q;
    q = [];
    if (!list.length) return;
    try {
      const enc = device.createCommandEncoder();
      for (const [p, d] of list) {
        const n = d.multisample?.count || 1,
          ds = d.depthStencil;
        const desc = {
          colorAttachments: [...(d.fragment?.targets || [])].map((t, i) =>
            t ? { view: view(t.format, n, i), loadOp: 'clear', storeOp: 'discard' } : null,
          ),
        };
        if (ds)
          desc.depthStencilAttachment = {
            view: view(ds.format, n, 'd'),
            depthClearValue: 0,
            depthLoadOp: 'clear',
            depthStoreOp: 'discard',
          };
        const pass = enc.beginRenderPass(desc);
        pass.setPipeline(p);
        pass.end();
      }
      device.queue.submit([enc.finish()]);
    } catch (e) {}
  };
  return {
    add(p, d) {
      const ds = d.depthStencil,
        T = d.fragment?.targets;
      if (ds ? !/^depth(16unorm|24plus|32float)$/.test(ds.format) : !T || ![...T].some(Boolean)) return;
      if (q.push([p, d]) === 1) queueMicrotask(flush);
    },
    end() {
      flush();
      for (const t of texs) t.destroy();
      texs.length = 0;
      views.clear();
    },
  };
}

let late, owner;

export const deferLoad = (p) => {
  p.catch(() => {});
  late.push(p);
  deferHook.seen?.(p);
};

export const deferHook = { f: null, seen: null, settle: null };
export function deferAsync(device, desc, compute = false, fallback = null) {
  if (!late || owner !== device || !Object.hasOwn(device, 'createRenderPipeline')) return null;
  if (!fallback && deferHook.f) {
    const h = deferHook.f(desc, compute);
    if (h) return h;
  }
  const kind = compute ? 'createComputePipeline' : 'createRenderPipeline';
  const h = { pipe: null, make: () => GPUDevice.prototype[kind].call(device, desc) };
  const stand = { label: desc.label || '', getBindGroupLayout: (i) => resolve(stand).getBindGroupLayout(i) };
  real.set(stand, h);
  stand.ready = GPUDevice.prototype[kind + 'Async'].call(device, desc).then(
    (p) => {
      h.pipe ||= p;
    },
    (e) => {
      if (fallback) {
        h.pipe = fallback(e);
        return;
      }
      throw e;
    },
  );
  stand.ready.catch(() => {});
  late.push(stand.ready);
  return stand;
}

export const policy = { hold: null };
export function want(p) {
  const h = real.get(p);
  if (h?.want && late && Object.hasOwn(owner, 'createRenderPipeline')) {
    const w = h.want;
    h.want = null;
    late.push(
      w().then(
        (q) => {
          h.pipe ||= q;
        },
        () => {
          resolve(p);
        },
      ),
    );
  }
}

export function deferPipelines(device, hold = true, warm = true) {
  install();
  const P = GPUDevice.prototype,
    make = P.createRenderPipelineAsync,
    W = warm ? warmer(device) : null;
  if (W)
    P.createRenderPipelineAsync = function (d) {
      const pr = make.call(this, d);
      if (this === device && d)
        pr.then(
          (p) => {
            if (late === pending && W.on) W.add(p, d);
          },
          () => {},
        );
      return pr;
    };
  if (W) W.on = true;
  if (hold) gate = new Promise((r) => (open = r));
  const release = () => {
    open?.();
    gate = open = null;
  };
  const pending = [];
  late = pending;
  owner = device;
  for (const kind of ['createRenderPipeline', 'createComputePipeline']) {
    const sync = device[kind].bind(device),
      later = device[kind + 'Async'].bind(device);
    device[kind] = (desc) => {
      if (!desc.layout || desc.layout === 'auto') return sync(desc);
      if (policy.hold?.(desc)) {
        const s = lazy(device, desc, kind === 'createComputePipeline');
        real.get(s).want = () => later(desc);
        policy.held?.(s);
        return s;
      }
      const h = { pipe: null, make: () => sync(desc) };
      const stand = { label: desc.label || '', getBindGroupLayout: (i) => resolve(stand).getBindGroupLayout(i) };
      real.set(stand, h);
      pending.push(
        (stand.ready = (gate ? gate.then(() => h.pipe || later(desc)) : later(desc)).then(
          (p) => {
            h.pipe ||= p;
          },
          () => {
            resolve(stand);
          },
        )),
      );
      return stand;
    };
  }
  const done = async () => {
    if (deferHook.settle) {
      const f = deferHook.settle;
      deferHook.settle = null;
      return f(finish);
    }
    return finish();
  };
  const finish = async () => {
    release();
    delete device.createRenderPipeline;
    delete device.createComputePipeline;
    await Promise.all(pending);
    if (W) {
      await null;
      W.on = false;
      P.createRenderPipelineAsync = make;
      W.end();
    }
    shelf.clear(owner);
  };
  done.release = release;
  return done;
}

export function spare(device, fn) {
  if (!Object.hasOwn(device, 'createRenderPipeline')) return fn();
  const R = device.createRenderPipeline,
    C = device.createComputePipeline;
  const hold = (f, c) => (d) => (!d.layout || d.layout === 'auto' ? f(d) : lazy(device, d, c));
  device.createRenderPipeline = hold(R, false);
  device.createComputePipeline = hold(C, true);
  try {
    return fn();
  } finally {
    device.createRenderPipeline = R;
    device.createComputePipeline = C;
  }
}
