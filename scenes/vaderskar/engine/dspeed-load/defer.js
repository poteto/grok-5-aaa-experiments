const FAMILIES = /^(mips16$|cull\.|resolve\.|post\/|sky$|flip$)/;

export function deferSetup(dev, cfg = {}) {
  const S = { n: 0, early: 0, state: 'on' };
  const fam = cfg.match ? new RegExp(cfg.match) : FAMILIES,
    soon = [],
    soonL = cfg.soon || [];
  let force = false;
  const handles = new WeakMap(),
    all = [];
  let open = true;
  const kinds = [
    [
      'createComputePipelineAsync',
      'createComputePipeline',
      globalThis.GPUComputePipeline,
      [globalThis.GPUComputePassEncoder],
    ],
    [
      'createRenderPipelineAsync',
      'createRenderPipeline',
      globalThis.GPURenderPipeline,
      [globalThis.GPURenderPassEncoder, globalThis.GPURenderBundleEncoder],
    ],
  ];
  if (kinds.some(([, , C, E]) => !C || !E[0])) {
    S.state = 'unsupported';
    return S;
  }
  const restore = [];
  for (const [an, sn, C, encs] of kinds) {
    const orig = dev[an];
    const mine = function (d) {
      const fits =
        force || (d && (fam.test(d.label || '') || soonL.includes(d.label)) && d.layout && d.layout !== 'auto');
      if (!open || !d || !fits) return orig.call(dev, d);
      let p;
      try {
        p = orig.call(dev, d);
      } catch (e) {
        return Promise.reject(e);
      }
      const H = { pipe: null, err: null, label: d.label };
      H.p = Promise.resolve(p).then(
        (x) => {
          H.pipe ||= x;
        },
        (e) => {
          H.err = e;
        },
      );
      const real = () => {
        if (!H.pipe) {
          S.early++;
          H.pipe = dev[sn](d);
        }
        return H.pipe;
      };
      H.real = real;
      const o = Object.create(C.prototype);
      Object.defineProperty(o, 'label', { value: d.label, writable: true, configurable: true });
      o.getBindGroupLayout = (i) => real().getBindGroupLayout(i);
      handles.set(o, H);
      all.push(H);
      S.n++;
      return Promise.resolve(o);
    };
    dev[an] = mine;
    restore.push(() => {
      if (dev[an] === mine) dev[an] = orig;
    });
    if (an === 'createRenderPipelineAsync')
      S.later = (d) => {
        force = true;
        try {
          return mine(d);
        } finally {
          force = false;
        }
      };
    for (const E of encs) {
      if (!E) continue;
      const set = E.prototype.setPipeline;
      E.prototype.setPipeline = function (p) {
        const H = handles.get(p);
        return set.call(this, H ? H.pipe || H.real() : p);
      };
    }
  }
  if (soonL.length) {
    dev.vkLater = (pipe, fn) => {
      const H = handles.get(pipe);
      if (!H) return fn();
      const w = H.p.then(() => {
        if (H.err && !H.pipe) throw new Error(`${H.label}: ${H.err.message || H.err}`);
        fn();
      });
      w.catch(() => {});
      soon.push(w);
    };
    restore.push(() => {
      delete dev.vkLater;
    });
  }
  S.settle = () => {
    delete dev.vkLater;
    return Promise.all(soon);
  };
  S.close = () => {
    open = false;
    restore.forEach((f) => f());
  };
  S.ready = async () => {
    S.close();
    await S.settle();
    await Promise.all(all.map((H) => H.p));
    for (const H of all) if (H.err && !H.pipe) throw new Error(`${H.label}: ${H.err.message || H.err}`);
  };
  return S;
}

export function install(E, r) {
  const S = r.P.early?.defer;
  if (!S) return r.skip('not started');
  if (S.state !== 'on') return r.skip(S.state);
  S.close();
  if (!S.n) return r.skip('no setup pipeline matched');
  const wait = () => S.ready();
  wait.label = 'lb.setup';
  (E.lateInit ||= []).unshift(wait);
  const cap = E.capture;
  if (typeof cap === 'function') {
    const w = async (o) => {
      await S.ready();
      if (E.capture === w) E.capture = cap;
      return cap(o);
    };
    E.capture = w;
  }
  r.ok();
  r.live(() => ({ info: { deferred: S.n, early: S.early } }));
}
