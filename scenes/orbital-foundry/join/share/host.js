// Page side of GPU sharing. Installed before the exterior mounts.
export const KEY = Symbol.for('join.share');
export const CLASSES = [
  'GPUDevice',
  'GPUQueue',
  'GPUBuffer',
  'GPUTexture',
  'GPUTextureView',
  'GPUSampler',
  'GPUBindGroupLayout',
  'GPUBindGroup',
  'GPUPipelineLayout',
  'GPUShaderModule',
  'GPUComputePipeline',
  'GPURenderPipeline',
  'GPUCommandEncoder',
  'GPUCommandBuffer',
  'GPUComputePassEncoder',
  'GPURenderPassEncoder',
  'GPURenderBundleEncoder',
  'GPURenderBundle',
  'GPUQuerySet',
  'GPUExternalTexture',
  'GPUValidationError',
  'GPUOutOfMemoryError',
  'GPUInternalError',
  'GPUError',
  'GPUPipelineError',
];
export const DEFAULTS = {
  maxTextureDimension1D: 8192,
  maxTextureDimension2D: 8192,
  maxTextureDimension3D: 2048,
  maxTextureArrayLayers: 256,
  maxBindGroups: 4,
  maxBindGroupsPlusVertexBuffers: 24,
  maxBindingsPerBindGroup: 1000,
  maxDynamicUniformBuffersPerPipelineLayout: 8,
  maxDynamicStorageBuffersPerPipelineLayout: 4,
  maxSampledTexturesPerShaderStage: 16,
  maxSamplersPerShaderStage: 16,
  maxStorageBuffersPerShaderStage: 8,
  maxStorageTexturesPerShaderStage: 4,
  maxUniformBuffersPerShaderStage: 12,
  maxUniformBufferBindingSize: 65536,
  maxStorageBufferBindingSize: 134217728,
  minUniformBufferOffsetAlignment: 256,
  minStorageBufferOffsetAlignment: 256,
  maxVertexBuffers: 8,
  maxBufferSize: 268435456,
  maxVertexAttributes: 16,
  maxVertexBufferArrayStride: 2048,
  maxInterStageShaderVariables: 16,
  maxColorAttachments: 8,
  maxColorAttachmentBytesPerSample: 32,
  maxComputeWorkgroupStorageSize: 16384,
  maxComputeInvocationsPerWorkgroup: 256,
  maxComputeWorkgroupSizeX: 256,
  maxComputeWorkgroupSizeY: 256,
  maxComputeWorkgroupSizeZ: 64,
  maxComputeWorkgroupsPerDimension: 65535,
};
export const lower = (k) => /^min/.test(k);
export const better = (k, a, b) => (lower(k) ? Math.min(a, b) : Math.max(a, b));
export const covers = (k, have, want) => (lower(k) ? have <= want : have >= want);

export function texBytes(d) {
  const s = d.size,
    w = s.width ?? s[0],
    h = s.height ?? s[1] ?? 1,
    z = s.depthOrArrayLayers ?? s[2] ?? 1,
    f = String(d.format);
  const b = /^(bc1|bc4)/.test(f)
    ? 0.5
    : /^bc/.test(f)
      ? 1
      : /^rgba32/.test(f)
        ? 16
        : /^(rgba16|rg32)/.test(f)
          ? 8
          : /^r8/.test(f)
            ? 1
            : /^(rg8|r16|depth16)/.test(f)
              ? 2
              : 4;
  let n = 0;
  for (let i = 0; i < (d.mipLevelCount || 1); i++) n += Math.max(1, w >> i) * Math.max(1, h >> i) * z;
  return n * b * (d.sampleCount || 1);
}
export const shape = (d) => {
  const s = d.size;
  return [
    s.width ?? s[0],
    s.height ?? s[1] ?? 1,
    s.depthOrArrayLayers ?? s[2] ?? 1,
    d.format,
    d.mipLevelCount || 1,
    d.sampleCount || 1,
    d.usage,
    d.dimension || '2d',
    String(d.viewFormats || []),
  ].join(',');
};

/** instanceof accepts GPU objects of either realm. */
export function anyRealm(G) {
  const has = Function.prototype[Symbol.hasInstance];
  for (const c of CLASSES) {
    const C = G[c];
    if (!C || Object.hasOwn(C, Symbol.hasInstance)) continue;
    try {
      Object.defineProperty(C, Symbol.hasInstance, {
        configurable: true,
        value(o) {
          return has.call(this, o) || (this === C && !!o && typeof o === 'object' && o[Symbol.toStringTag] === c);
        },
      });
    } catch {}
  }
}

// The materials kit's four layer arrays, in creation order, and its uniform block.
const KIT = [
  '1024,1024,16,rgba8unorm,11,1,12,2d,rgba8unorm-srgb',
  '1024,1024,16,rgba16float,11,1,12,2d,',
  '1024,1024,16,rgba8unorm,11,1,12,2d,',
  '1024,1024,5,rgba8unorm,11,1,12,2d,',
];
const KIT_UB = 256 * 320;

export function methods(pr) {
  const m = {};
  if (pr)
    for (const k of Object.getOwnPropertyNames(pr)) {
      const d = Object.getOwnPropertyDescriptor(pr, k);
      if (k !== 'constructor' && typeof d.value === 'function') m[k] = d.value;
    }
  return m;
}

let P = null; // installed once per page

function install(G) {
  if (P) return P;
  // The exterior's modules may wrap these already, so only the exterior's calls go through them.
  P = { cur: null, held: new WeakMap() };
  const D = G.GPUDevice.prototype,
    Q = G.GPUQueue.prototype,
    T = G.GPUTexture.prototype;
  const N = (P.native = { D: methods(D), Q: methods(Q), T: methods(T) });
  P.addListener = G.EventTarget.prototype.addEventListener;
  anyRealm(G);
  const mine = () => P.cur;
  for (const k of Object.keys(N.D))
    if (k.startsWith('create')) {
      const f = N.D[k];
      D[k] = function () {
        const H = mine();
        if (H) H.last = 'ext';
        return f.apply(this, arguments);
      };
    }
  D.createTexture = function (d) {
    const t = N.D.createTexture.call(this, d),
      H = mine();
    if (H) {
      H.last = 'ext';
      if (this === H.device)
        try {
          H.made(t, d);
        } catch {}
    }
    return t;
  };
  T.destroy = function () {
    const h = P.held.get(this);
    if (h) {
      if (h.gone) return;
      h.gone = true;
      if (--h.refs > 0) return;
    }
    return N.T.destroy.call(this);
  };
  Q.submit = function (l) {
    const q = this[KEY],
      H = mine();
    if (q) {
      if (H) H.last = 'int';
      return N.Q.submit.call(q, l);
    }
    if (H) {
      H.last = 'ext';
      if (H.kit?.armed) H.kitSent();
    }
    return N.Q.submit.call(this, l);
  };
  Q.writeBuffer = function (b, o, data) {
    const H = mine();
    if (H) {
      H.last = 'ext';
      if (H.kit && !H.kit.sent && o === 0 && data?.byteLength === KIT_UB)
        try {
          H.kitBlock(data);
        } catch {}
    }
    return N.Q.writeBuffer.apply(this, arguments);
  };
  Q.writeTexture = function () {
    const H = mine();
    if (H) H.last = 'ext';
    return N.Q.writeTexture.apply(this, arguments);
  };
  const A = G.GPUAdapter.prototype,
    rd = A.requestDevice;
  A.requestDevice = function (desc, ...rest) {
    const H = mine();
    // Helper devices ask for no limits and stay private.
    if (!H || H.taken || !desc?.requiredLimits) return rd.call(this, desc, ...rest);
    H.taken = true;
    return (async () => {
      const L = this.limits,
        limits = { ...desc.requiredLimits },
        feats = new Set(desc.requiredFeatures || []);
      for (const [k, v0] of Object.entries(H.c.limits || {})) {
        if (L[k] === undefined) continue;
        const v = lower(k) ? Math.max(v0, L[k]) : Math.min(v0, L[k]),
          cur = limits[k] ?? DEFAULTS[k];
        if (cur === undefined || !covers(k, cur, v)) {
          limits[k] = v;
          H.st.widened.push(k);
        }
      }
      for (const f of H.c.features || [])
        if (this.features.has(f) && !feats.has(f)) {
          feats.add(f);
          H.st.widened.push(f);
        }
      let dev;
      try {
        dev = await rd.call(
          this,
          H.st.widened.length ? { ...desc, requiredLimits: limits, requiredFeatures: [...feats] } : desc,
          ...rest,
        );
      } catch (e) {
        H.taken = false;
        throw e;
      }
      H.open(dev);
      return dev;
    })();
  };
  const C = G.GPUCanvasContext?.prototype;
  if (C) {
    const conf = C.configure,
      unconf = C.unconfigure,
      cur = C.getCurrentTexture,
      seen = new WeakMap();
    const key = (ctx, c) =>
      [
        c.format,
        c.usage ?? 16,
        c.alphaMode ?? 'opaque',
        c.colorSpace ?? 'srgb',
        c.toneMapping?.mode ?? 'standard',
        String(c.viewFormats || []),
        ctx.canvas.width,
        ctx.canvas.height,
      ].join('|');
    C.configure = function (c) {
      const real = c?.device?.[KEY],
        dev = real || c?.device,
        H = mine();
      if (!H || !dev || dev !== H.device) {
        seen.delete(this);
        return conf.call(this, c);
      }
      const k = key(this, c),
        s = seen.get(this),
        g = real ? H.guest : null;
      // Both hosts on one device with the same settings: keep the swap chain across the cut.
      if (s && s.dev === dev && s.k === k && s.g !== g) {
        s.g = g;
        return;
      }
      seen.set(this, { dev, k, g });
      return conf.call(this, real ? { ...c, device: real } : c);
    };
    C.unconfigure = function () {
      seen.delete(this);
      return unconf.call(this);
    };
    C.getCurrentTexture = function () {
      const t = cur.call(this),
        s = seen.get(this);
      return s?.g ? s.g.adopt(t) : t;
    };
  }
  return P;
}

export function host(ctx, c) {
  const G = globalThis,
    on = new Set(c.gpu || []);
  const st = {
    device: false,
    why: on.has('device') ? 'waiting' : 'off',
    widened: [],
    saved: {},
    filesMB: c.filesMB || 0,
    errors: 0,
  };
  let settle;
  const bytesOf = (t) =>
    texBytes({ size: [t.width, t.height, t.depthOrArrayLayers], format: t.format, mipLevelCount: t.mipLevelCount });
  const H = {
    c,
    on,
    st,
    last: 'ext',
    device: null,
    taken: false,
    guest: null,
    kit: null,
    ready: false,
    relayed: false,
    realm: null,
    root: new URL('../../', import.meta.url).href,
    wait: new Promise((r) => {
      settle = r;
    }),
    stats() {
      const saved = Object.values(st.saved).reduce((a, b) => a + b, 0);
      const why = st.why === 'waiting' && ctx.int && !H.realm ? 'no shared device in this host' : st.why;
      return { ...st, why, saved: { ...st.saved }, savedMB: Math.round(saved), widened: st.widened.slice() };
    },
    opened(win) {
      const R = win?.joinRealm;
      if (!H.native || typeof R?.open !== 'function' || typeof R.close !== 'function') return;
      // The realm passes a shown frame's submits to the page's submit, which needs the real queue.
      const open = R.open,
        close = R.close;
      R.open = function (a) {
        const sub = a?.outerSubmit;
        if (typeof sub === 'function')
          a = {
            ...a,
            outerSubmit: function (l) {
              const q = this?.[KEY];
              if (!q) return sub.call(this, l);
              if (!H.guest) return undefined;
              H.last = 'int';
              return sub.call(q, l);
            },
          };
        return open.call(this, a);
      };
      R.close = function () {
        try {
          return close.apply(this, arguments);
        } finally {
          try {
            H.guest?.destroy();
          } catch {}
        }
      };
      H.realm = win;
      H.relayed = true;
    },
    open(dev) {
      H.device = dev;
      // First listener on the device: errors from the interior's calls go to the interior alone.
      P.addListener.call(dev, 'uncapturederror', (e) => {
        if (H.guest && H.last === 'int') {
          st.errors++;
          e.stopImmediatePropagation();
          e.preventDefault();
          H.guest.error(e.error);
        }
      });
      dev.lost.then(() => {
        if (H.device === dev) {
          H.device = null;
          H.kit = null;
        }
      });
      settle(dev);
    },
    made(t, d) {
      if (!on.has('kit') || !c.kit || d.mipLevelCount !== 11) return;
      const k = shape(d);
      if (k === KIT[0]) {
        if (H.kit) H.kit.twice = true;
        else H.kit = { tex: [t], sent: false, armed: false };
      } else if (H.kit && KIT[H.kit.tex.length] === k) H.kit.tex.push(t);
    },
    kitBlock(data) {
      const v = ArrayBuffer.isView(data),
        u = new Uint32Array(v ? data.buffer : data, v ? data.byteOffset : 0, KIT_UB / 4);
      // block 1: first layer's bake words; block 2: its first mip
      if (H.kit.tex.length !== 4 || u[64] !== 0 || u[128] !== 1024 || u[130] !== 0 || u[131] !== 0) return;
      H.kit.seed = u[65];
      H.kit.lean = u[134] === 0;
      H.kit.armed = true;
    },
    kitSent() {
      H.kit.armed = false;
      H.kit.sent = true;
    },
    extReady() {
      H.ready = true;
      if (!H.device) settle(null);
    },
    /** Lends an exterior texture; it lives until both sides let go. */
    borrow(t, what) {
      let h = P.held.get(t);
      if (!h) {
        h = { refs: 1, gone: false };
        P.held.set(t, h);
      }
      h.refs++;
      const mb = bytesOf(t) / 1048576;
      st.saved[what] = +((st.saved[what] || 0) + mb).toFixed(1);
      let back = false;
      return () => {
        if (back) return;
        back = true;
        st.saved[what] = +((st.saved[what] || 0) - mb).toFixed(1);
        if (--h.refs <= 0) P.native.T.destroy.call(t);
      };
    },
    takeKit(seed, lean) {
      const k = H.kit;
      if (!k || !k.sent || k.twice || k.seed !== seed >>> 0 || (k.lean && !lean)) return null;
      if (k.tex.some((t) => P.held.get(t)?.gone)) return null;
      const backs = k.tex.map((t) => H.borrow(t, 'kit'));
      return { tex: k.tex.slice(), release: () => backs.forEach((f) => f()) };
    },
    async takeEarth() {
      if (!H.ready || !H.device || !c.earth) return null;
      try {
        const m = await import(H.root + c.earth.ext);
        const E = await m.prepare(H.device);
        const out = {},
          backs = [];
        const take = (n, t) => {
          out[n] = t;
          backs.push(H.borrow(t, 'earth'));
        };
        if (c.earth.noise && E.noise && E.low) {
          take('noise', E.noise);
          out.low = E.low;
        }
        if (c.earth.weather && E.weather && E.coarse) {
          take('weather', E.weather);
          out.coarse = E.coarse;
        }
        if (c.earth.detail && E.detail) take('detail', E.detail);
        out.release = () => backs.forEach((f) => f());
        return out;
      } catch {
        return null;
      }
    },
    // Called before the hosts are disposed. The guest ends when its realm closes.
    dispose() {
      settle(null);
      setTimeout(() => {
        try {
          H.guest?.destroy();
        } catch {}
        if (P?.cur === H) P.cur = null;
      }, 0);
    },
  };
  if (on.has('device') && G.GPUAdapter && G.GPUDevice) {
    install(G);
    P.cur = H;
    H.native = true;
  } else settle(null);
  return H;
}
