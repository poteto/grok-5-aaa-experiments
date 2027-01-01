const apply = Reflect.apply;

const GPU = {
  GPUDevice: [
    'createShaderModule',
    'createRenderPipeline',
    'createRenderPipelineAsync',
    'createComputePipeline',
    'createComputePipelineAsync',
    'createBindGroupLayout',
    'createPipelineLayout',
    'createBindGroup',
    'createBuffer',
    'createTexture',
    'createSampler',
    'createCommandEncoder',
    'createRenderBundleEncoder',
    'pushErrorScope',
    'popErrorScope',
  ],
  GPUQueue: ['submit', 'writeBuffer', 'writeTexture', 'onSubmittedWorkDone', 'copyExternalImageToTexture'],
  GPUCommandEncoder: [
    'beginRenderPass',
    'beginComputePass',
    'finish',
    'copyBufferToBuffer',
    'copyTextureToBuffer',
    'copyBufferToTexture',
    'copyTextureToTexture',
    'clearBuffer',
  ],
  GPURenderPassEncoder: [
    'setPipeline',
    'setBindGroup',
    'setVertexBuffer',
    'setIndexBuffer',
    'draw',
    'drawIndexed',
    'drawIndirect',
    'drawIndexedIndirect',
    'multiDrawIndirect',
    'multiDrawIndexedIndirect',
    'executeBundles',
    'setViewport',
    'setScissorRect',
    'setBlendConstant',
    'setStencilReference',
    'beginOcclusionQuery',
    'endOcclusionQuery',
    'setImmediates',
    'end',
  ],
  GPUComputePassEncoder: [
    'setPipeline',
    'setBindGroup',
    'dispatchWorkgroups',
    'dispatchWorkgroupsIndirect',
    'setImmediates',
    'end',
  ],
  GPURenderBundleEncoder: [
    'setPipeline',
    'setBindGroup',
    'setVertexBuffer',
    'setIndexBuffer',
    'draw',
    'drawIndexed',
    'drawIndirect',
    'drawIndexedIndirect',
    'multiDrawIndirect',
    'multiDrawIndexedIndirect',
    'setImmediates',
    'finish',
  ],
  GPUBuffer: ['mapAsync', 'getMappedRange', 'unmap', 'destroy'],
  GPUTexture: ['createView', 'destroy'],
  GPUCanvasContext: ['configure', 'getCurrentTexture', 'getConfiguration', 'unconfigure'],
  GPURenderPipeline: ['getBindGroupLayout'],
  GPUComputePipeline: ['getBindGroupLayout'],
};

const copy = (v) => {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v) || Object.prototype.toString.call(v) === '[object Array]') return Array.from(v, copy);
  const tag = Object.prototype.toString.call(v);
  if (tag !== '[object Object]') return v;
  const o = {};
  for (const k in v) o[k] = copy(v[k]);
  return o;
};

export function keepViews(G = globalThis, gl = false, keep = null) {
  const top = !keep;
  if (!keep)
    keep = {
      gl,
      realms: [],
      code: new WeakMap(),
      pipes: new WeakMap(),
      all: [],
      layouts: new WeakMap(),
      bundles: new WeakMap(),
      views: new WeakMap(),
      readable: new WeakSet(),
      canvases: [],
      n: 0,
      onPipe: null,
      onRealm: null,
      stopped: false,
    };
  const undo = [];
  const native = {};
  const realm = { win: G, native, undo };
  keep.realms.push(realm);

  const hook = (P, name, make) => {
    const d = P && Object.getOwnPropertyDescriptor(P, name);
    if (!d || typeof d.value !== 'function') return;
    let fn = make(d.value);
    try {
      // Shader text passes through unchanged, and an engine that asks whether it does gets the answer it had before.
      if (name === 'createShaderModule') {
        const inner = fn;
        fn = new Proxy(d.value, { apply: (_, self, args) => apply(inner, self, args) });
      } else {
        Object.defineProperty(fn, 'name', { value: d.value.name || name, configurable: true });
        Object.defineProperty(fn, 'length', { value: d.value.length, configurable: true });
      }
      Object.defineProperty(P, name, { ...d, value: fn });
      undo.push(() => {
        if (P[name] === fn) Object.defineProperty(P, name, d);
      });
    } catch {}
  };
  const after = (P, name, f) =>
    hook(
      P,
      name,
      (orig) =>
        function () {
          const out = apply(orig, this, arguments);
          try {
            f(this, out, arguments);
          } catch {}
          return out;
        },
    );

  if (G.GPUDevice && G.GPURenderPassEncoder) {
    for (const c in GPU) {
      const P = G[c] && G[c].prototype,
        m = (native[c] = {});
      if (P) for (const k of GPU[c]) if (typeof P[k] === 'function') m[k] = P[k];
    }
    const D = G.GPUDevice.prototype;
    const under = (realm.under = {});
    for (const c of ['GPUCommandEncoder', 'GPURenderPassEncoder', 'GPUComputePassEncoder', 'GPUQueue']) {
      const P = G[c] && G[c].prototype,
        slot = (under[c] = {});
      for (const k in native[c]) {
        if (
          (c === 'GPUQueue' && k !== 'submit') ||
          (c === 'GPUCommandEncoder' && !/^(begin|finish|copyTextureToTexture)/.test(k))
        )
          continue;
        if (
          c === 'GPUComputePassEncoder'
            ? !/^(setPipeline|end)$/.test(k)
            : /Occlusion|BlendConstant|StencilReference/.test(k)
        )
          continue;
        slot[k] = null;
        hook(
          P,
          k,
          (orig) =>
            function (a, b, d, e, f) {
              const g = slot[k] || orig;
              switch (arguments.length) {
                case 0:
                  return g.call(this);
                case 1:
                  return g.call(this, a);
                case 2:
                  return g.call(this, a, b);
                case 3:
                  return g.call(this, a, b, d);
                case 4:
                  return g.call(this, a, b, d, e);
                case 5:
                  return g.call(this, a, b, d, e, f);
                default:
                  return apply(g, this, arguments);
              }
            },
        );
      }
    }
    after(D, 'createShaderModule', (_, m, a) => {
      if (!keep.code.has(m)) keep.code.set(m, String(a[0].code));
    });
    after(D, 'createBindGroupLayout', (_, l, a) => {
      keep.layouts.set(l, copy(a[0]));
    });
    after(D, 'createPipelineLayout', (_, l, a) => {
      keep.layouts.set(l, {
        bindGroupLayouts: Array.from(a[0].bindGroupLayouts || []),
        ...(a[0].immediateSize ? { immediateSize: a[0].immediateSize } : {}),
      });
    });
    const made = (dev, pipe, desc, compute) => {
      if (!pipe || keep.pipes.has(pipe)) return;
      const r = { pipe, desc, dev, compute, id: ++keep.n, win: G };
      keep.pipes.set(pipe, r);
      keep.all.push(new WeakRef(pipe));
      if (keep.onPipe) keep.onPipe(r);
    };
    for (const name of ['createRenderPipeline', 'createComputePipeline']) {
      const compute = name === 'createComputePipeline';
      hook(
        D,
        name,
        (orig) =>
          function (desc) {
            const p = apply(orig, this, arguments);
            try {
              made(this, p, copy(desc), compute);
            } catch {}
            return p;
          },
      );
      hook(
        D,
        name + 'Async',
        (orig) =>
          function (desc) {
            const pr = apply(orig, this, arguments),
              dev = this;
            try {
              const c = copy(desc);
              pr.then(
                (p) => {
                  try {
                    made(dev, p, c, compute);
                  } catch {}
                },
                () => {},
              );
            } catch {}
            return pr;
          },
      );
    }
    // Index buffers are made copyable, so that their edges can be drawn. The engine sees the usage it asked for.
    const Buf = G.GPUBuffer.prototype,
      U = Object.getOwnPropertyDescriptor(Buf, 'usage');
    if (U && U.get && U.configurable) {
      const get = U.get,
        readable = keep.readable;
      const usage = Object.getOwnPropertyDescriptor(
        {
          get usage() {
            const u = get.call(this);
            return readable.has(this) ? u & ~4 : u;
          },
        },
        'usage',
      ).get;
      try {
        Object.defineProperty(Buf, 'usage', { ...U, get: usage });
        undo.push(() => {
          if (Object.getOwnPropertyDescriptor(Buf, 'usage').get === usage) Object.defineProperty(Buf, 'usage', U);
        });
        hook(
          D,
          'createBuffer',
          (orig) =>
            function (desc) {
              const u = desc && typeof desc === 'object' ? desc.usage >>> 0 : 0;
              if (u & 0x10 && !(u & 7) && !(u & ~0x3ff) && arguments.length === 1) {
                const b = orig.call(this, {
                  label: desc.label,
                  size: desc.size,
                  usage: u | 4,
                  mappedAtCreation: desc.mappedAtCreation,
                });
                readable.add(b);
                return b;
              }
              return apply(orig, this, arguments);
            },
        );
      } catch {}
    }
    const T = G.GPUTexture.prototype,
      TU = Object.getOwnPropertyDescriptor(T, 'usage');
    if (TU && TU.get) {
      const tu = TU.get,
        views = keep.views;
      hook(
        T,
        'createView',
        (orig) =>
          function (desc) {
            const v = arguments.length ? orig.call(this, desc) : orig.call(this);
            try {
              if (tu.call(this) & 0x18) views.set(v, this);
            } catch {}
            return v;
          },
      );
    }
    const C = G.GPUCanvasContext && G.GPUCanvasContext.prototype;
    after(C, 'configure', (ctx, _, a) => {
      const conf = copy(a[0]);
      const k = keep.canvases.find((x) => x.ctx === ctx);
      if (k) k.conf = conf;
      else keep.canvases.push({ ctx, conf, win: G });
    });
    const B = G.GPURenderBundleEncoder && G.GPURenderBundleEncoder.prototype;
    if (B) {
      const open = new WeakMap();
      after(D, 'createRenderBundleEncoder', (dev, e, a) => {
        open.set(e, { desc: copy(a[0]), dev, cmds: [] });
      });
      for (const k of GPU.GPURenderBundleEncoder) {
        if (k === 'finish') continue;
        hook(
          B,
          k,
          (orig) =>
            function () {
              const out = apply(orig, this, arguments);
              const b = open.get(this);
              if (b) {
                const c = [k];
                for (let i = 0; i < arguments.length; i++) {
                  const v = arguments[i];
                  c.push(v && typeof v === 'object' && v.BYTES_PER_ELEMENT ? Array.from(v) : v);
                }
                b.cmds.push(c);
              }
              return out;
            },
        );
      }
      after(B, 'finish', (e, out) => {
        const b = open.get(e);
        if (b) {
          keep.bundles.set(out, b);
          open.delete(e);
        }
      });
    }
  }

  const W = G.WebGL2RenderingContext && G.WebGL2RenderingContext.prototype;
  if (W && keep.gl) {
    const m = (native.gl = {});
    for (const k of Object.getOwnPropertyNames(W)) {
      const d = Object.getOwnPropertyDescriptor(W, k);
      if (d && typeof d.value === 'function') m[k] = d.value;
    }
  }

  if (top) {
    keep.stop = () => {
      keep.stopped = true;
      for (const r of keep.realms) {
        for (const u of r.undo.reverse())
          try {
            u();
          } catch {}
        r.undo.length = 0;
      }
      keep.all.length = 0;
      keep.canvases.length = 0;
    };
    keep.nest = (win) => {
      if (!keep.stopped && !keep.realms.some((r) => r.key === keyOf(win))) {
        const r = keepViews(win, gl, keep);
        if (keep.onRealm) keep.onRealm(r);
      }
    };
  }
  realm.key = keyOf(G);
  return top ? keep : realm;
}
const keyOf = (w) => (w.GPUDevice || w.WebGL2RenderingContext || w.Object).prototype;
