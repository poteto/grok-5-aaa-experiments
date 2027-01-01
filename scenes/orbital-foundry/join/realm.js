// Loaded by inside/realm.html. Runs inside the interior's own realm.

const bpp = (f) =>
  /^(bc1|bc4)/.test(f)
    ? 0.5
    : /^bc/.test(f)
      ? 1
      : /^rgba32/.test(f)
        ? 16
        : /^(rgba16|rg32|depth32float-stencil8)/.test(f)
          ? 8
          : /^r8/.test(f) || f === 'stencil8'
            ? 1
            : /^(rg8|r16|depth16)/.test(f)
              ? 2
              : 4;
function texBytes(d) {
  const s = d.size,
    w = s.width ?? s[0],
    h = s.height ?? s[1] ?? 1,
    z = s.depthOrArrayLayers ?? s[2] ?? 1;
  let n = 0;
  for (let i = 0; i < (d.mipLevelCount || 1); i++)
    n += Math.max(1, w >> i) * Math.max(1, h >> i) * (d.dimension === '3d' ? Math.max(1, z >> i) : z);
  return n * bpp(d.format) * (d.sampleCount || 1);
}

// Tracks what the interior opens, so that it can be freed even mid-load and its memory reported.
function watch(outerSubmit, report, owns) {
  const W = { devices: new Set(), workers: new Set(), bytes: 0, relay: false, dead: false };
  const held = new WeakMap();
  const add = (o, n) => {
    held.set(o, n);
    W.bytes += n;
    return o;
  };
  if (globalThis.GPUAdapter) {
    const A = GPUAdapter.prototype,
      rd = A.requestDevice;
    A.requestDevice = async function (...a) {
      const d = await rd.apply(this, a);
      // a device lent by the outer page outlives this realm
      if (!(d instanceof GPUDevice) || owns?.(d)) {
        W.shared = d;
        return d;
      }
      if (W.dead) d.destroy();
      else {
        W.devices.add(d);
        d.addEventListener('uncapturederror', (e) => {
          if (!W.dead) report?.('GPU: ' + e.error.message);
        });
      }
      return d;
    };
    const D = GPUDevice.prototype,
      cb = D.createBuffer,
      ct = D.createTexture,
      dd = D.destroy;
    D.createBuffer = function (d) {
      return add(cb.call(this, d), d.size || 0);
    };
    D.createTexture = function (d) {
      const o = ct.call(this, d);
      try {
        add(o, texBytes(d));
      } catch {}
      return o;
    };
    D.destroy = function () {
      W.devices.delete(this);
      return dd.call(this);
    };
    for (const P of [GPUBuffer.prototype, GPUTexture.prototype]) {
      const x = P.destroy;
      P.destroy = function () {
        const n = held.get(this);
        if (n !== undefined) {
          W.bytes -= n;
          held.delete(this);
        }
        return x.call(this);
      };
    }
    // Work submitted for a shown frame passes through the page's own submit, where frame counters watch.
    if (outerSubmit) {
      const Q = GPUQueue.prototype,
        sub = Q.submit;
      Q.submit = function (l) {
        return W.relay ? outerSubmit.call(this, l) : sub.call(this, l);
      };
    }
  }
  if (globalThis.Worker) {
    const Base = Worker;
    globalThis.Worker = class Worker extends Base {
      constructor(...a) {
        super(...a);
        W.workers.add(this);
        if (W.dead) this.terminate();
      }
      terminate() {
        W.workers.delete(this);
        return super.terminate();
      }
    };
  }
  addEventListener('error', (e) => {
    if (!W.dead) report?.(String(e.message || e));
  });
  addEventListener('unhandledrejection', (e) => {
    if (!W.dead) report?.(String(e.reason?.message || e.reason));
  });
  const ce = console.error;
  console.error = function (...a) {
    if (!W.dead)
      try {
        report?.(a.map((x) => String(x?.message ?? x)).join(' '));
      } catch {}
    return ce.apply(console, a);
  };
  W.kill = () => {
    W.dead = true;
    for (const w of [...W.workers])
      try {
        w.terminate();
      } catch {}
    for (const d of [...W.devices])
      try {
        if (!owns?.(d)) d.destroy();
      } catch {}
  };
  return W;
}

globalThis.joinRealm = {
  win: globalThis,
  async open({ cfg, opts, outerSubmit, make, entry, report, hooks, outer, owns }) {
    const W = (this.watch = watch(outerSubmit, report, owns));
    const local = JSON.parse(JSON.stringify(cfg));
    const o = { ...opts };
    const r = { outer, shared: outer?.shared || {}, entry };
    let load = {};
    for (const [name, url] of hooks) {
      const m = await import(url);
      if (name === 'load') load = m;
      if (typeof m.beforeMount !== 'function') continue;
      try {
        await m.beforeMount(globalThis, local, o, r);
      } catch (e) {
        if (outer?.hookError) outer.hookError(name, 'beforeMount', e);
        else throw e;
      }
    }
    W.mb = () => {
      let v = 0;
      try {
        v = +load.gpuMB?.(globalThis) || 0;
      } catch {}
      return v || Math.round(W.bytes / 1048576);
    };
    const mod = await import(entry);
    const mount = mod.mount || mod.default?.mount;
    if (typeof mount !== 'function') throw new Error('interior scene.js does not export mount()');
    if (W.dead) throw new Error('disposed');
    const H = make(globalThis);
    const cf = H.el.getContext('webgpu'),
      conf = cf.configure;
    // a device opened around the wrapper above is still this realm's to free
    cf.configure = (c) => {
      const d = c?.device;
      if (d instanceof GPUDevice && !owns?.(d) && !W.dead) W.devices.add(d);
      return conf.call(cf, c);
    };
    const ctl = await mount(H.el, o);
    if (W.dead) {
      try {
        ctl.dispose();
      } catch {}
      throw new Error('disposed');
    }
    return { ctl, H, W };
  },
  close() {
    this.watch?.kill();
  },
};
