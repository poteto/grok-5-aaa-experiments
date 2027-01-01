//
//
//
//
//
//
//
//
//
//
//
//
//
//  - any module may draw per-pixel compute kernels through ctx.pixelPass (null when off); see pixelKernel below.
//
import { load } from './modules.js';
import { precompileEnvMap } from './services.js';
import { prepareAhead } from './mesh_geom.js';
import { planFit, fitUse } from './matfit.js';
import { pixelSource, pixelBind, pixelRun } from './pixpass.js';
export { pixelBind, pixelRun, pixelList } from './pixpass.js';
import { gbufWgsl, GFORMATS, MAX_LIGHTS } from './gbuf.js';

export const preloadOn = (c) => c.preload !== false && c.preload !== 'off';
/*                                                              */
export const quiet = (f) => {
  const p = (async () => f())();
  p.catch(() => {});
  return p;
};

const held = new WeakMap();
/*                                                                                                                         */
export function once(device, key, make, hold = false) {
  let m = held.get(device);
  if (!m) held.set(device, (m = new Map()));
  const p = m.get(key);
  fitUse(device, key, hold);
  if (hold) {
    if (p) return p;
    const q = quiet(make);
    m.set(key, q);
    return q;
  }
  if (!p) return make();
  m.delete(key);
  return p.catch(() => {
    fitUse(device, key, false);
    return make();
  });
}

const NOCACHE = Symbol('nocache');
const isPlain = (v) => {
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};

//
function canon(v, ids) {
  if (typeof v === 'function') throw NOCACHE;
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  const i = ids.get(v);
  if (i !== undefined) return i;
  if (Array.isArray(v) || (ArrayBuffer.isView(v) && !(v instanceof DataView)))
    return '[' + Array.from(v, (x) => canon(x, ids)).join(',') + ']';
  if (!isPlain(v)) throw NOCACHE;
  return (
    '{' +
    Object.keys(v)
      .filter((k) => k !== 'label' && v[k] !== undefined)
      .sort()
      .map((k) => JSON.stringify(k) + ':' + canon(v[k], ids))
      .join(',') +
    '}'
  );
}

//
export function sharePipelines({ device, config }) {
  if (!preloadOn(config) || (config.lighting !== 'next' && config.fx !== 'next')) return () => {};
  const orig = {},
    own = {},
    ids = new WeakMap(),
    codes = new Map(),
    jobs = new Map();
  const hook = (n, f) => {
    if (Object.hasOwn(device, n)) own[n] = device[n];
    orig[n] = device[n].bind(device);
    device[n] = f;
  };
  const key = (p, d) => {
    try {
      return p + canon(d, ids);
    } catch {
      return null;
    }
  };
  const stats = { created: 0, shared: 0 };
  hook('createShaderModule', (d) => {
    const m = orig.createShaderModule(d);
    if (!d.compilationHints && typeof d.code === 'string') {
      if (!codes.has(d.code)) codes.set(d.code, 'm' + codes.size);
      ids.set(m, codes.get(d.code));
    }
    return m;
  });
  for (const [n, p] of [
    ['createBindGroupLayout', 'b'],
    ['createPipelineLayout', 'p'],
  ])
    hook(n, (d) => {
      const l = orig[n](d),
        k = key(p, d);
      if (k) ids.set(l, k);
      return l;
    });
  for (const kind of ['Compute', 'Render']) {
    const A = `create${kind}PipelineAsync`,
      S = `create${kind}Pipeline`;
    hook(A, (d) => {
      const k = key(kind, d);
      if (!k) return orig[A](d);
      let j = jobs.get(k);
      if (j) {
        stats.shared++;
        return j.promise;
      }
      stats.created++;
      j = { promise: orig[A](d) };
      jobs.set(k, j);
      j.promise.then(
        (p) => {
          j.p = p;
        },
        () => jobs.delete(k),
      );
      return j.promise;
    });
    hook(S, (d) => {
      const j = jobs.get(key(kind, d));
      if (j?.p) {
        stats.shared++;
        return j.p;
      }
      return orig[S](d);
    });
  }
  return () => {
    for (const n in orig)
      if (own[n]) device[n] = own[n];
      else delete device[n];
    jobs.clear();
    codes.clear();
    return stats;
  };
}

/*                                                                                  */
export function materialsReady(m) {
  const p = m?.ready ?? m?.kit?.ready;
  return typeof p?.then === 'function' ? p : null;
}

export function preload(base, shared, lightMod, matP, bare = false) {
  const { device, shader, config } = base;
  if (!preloadOn(config)) return null;
  planFit(device, config, matP);
  const svc = {
    wgsl: (g = 0, opt = {}) => gbufWgsl(g, opt),
    layout: (omit) => shared.layout(omit),
    formats: GFORMATS,
    frameBuffer: shared.frameBuf,
    lightBuffer: shared.lightBuf,
    maxLights: MAX_LIGHTS,
  };
  const mods = [lightMod, config.fx === 'off' ? null : config.fx === 'next' ? 'fx/fx.js' : 'classic/fx-host.js'];
  for (const mod of mods)
    if (mod)
      quiet(async () =>
        (typeof mod === 'string' ? await load(mod) : mod)?.precompile?.({ ...base, ...svc, materials: matP }),
      );
  if (config.fx === 'next') quiet(() => precompileEnvMap(device, shader, 1));
  const pc = leanOn(config);
  if (
    pc &&
    pc.fastLoad !== false &&
    pc.mergeFx !== false &&
    config.fx === 'next' &&
    [...(globalThis.__forgeFxReg?.keys() || [])].some((k) => base.film.shots.some((s) => s.id === k.split('#')[0]))
  )
    quiet(async () => (await import('./fxgeo.js')).precompileFxGeometry(device, shared, config));
  let ready = false,
    claimed = false;
  quiet(() =>
    matP.finally(() => {
      ready = true;
    }),
  );
  //
  if (!config.reliefMaterials && !config.worldCauses)
    quiet(async () => {
      const [M, m] = await Promise.all([load('lib/mesh.js'), matP]);
      if (!claimed)
        M.precompileMesh({
          device,
          shader,
          shared,
          config,
          bare,
          materials: m,
          lean: !!leanOn(config) && leanOn(config).fastLoad !== false,
        });
    });
  return {
    /*                                                                                                         */
    ahead(W, grainsP, relief) {
      const g = quiet(async () => (await grainsP).build(relief));
      if (!ready)
        for (const I of W.instances)
          for (const m of I.lods) if (m) prepareAhead(m, { doubleSided: !!m.doubleSided }, config.materials === 'next');
      return g;
    },
    scene(shots) {
      if (config.lighting === 'next' && lightMod.prepareScene)
        quiet(() => lightMod.prepareScene({ ...base, ...svc, shots }));
    },
    claim() {
      claimed = true;
    },
  };
}

// Runs a per-pixel compute kernel as a full-screen fragment pass.
// A compute pipeline that writes storage textures costs much more to compile on some drivers than the
// same body drawn into render targets. The body is kept as written and its textureStore calls become outputs.
//
//
//   const pp = ctx.pixelPass;   // in a slot module; null when the feature is off, so keep the compute path
//
//   const g = pp.bind(k, [{ binding, resource }, ...]);   // same entries the compute kernel takes
//
//
//
// texture_storage_2d to their own pixel. With several outputs, each path through the kernel stores all of
// them in one block, or none. Outputs share one bind group and at most 32 bytes per pixel. Options dims,
//
//
//
// If the shape is unsupported or compilation fails, `k` is the ordinary compute pipeline and the same calls still work.
const ON = new WeakSet();
/*                                                                                                                                              */
export function leanOn(config) {
  const pc = { ...(config?.perfConfig || {}), ...(globalThis.__cfg?.perfConfig || {}) };
  return config && preloadOn(config) && pc.lean !== false ? pc : null;
}
export function enablePixelPasses(device, config) {
  const pc = leanOn(config);
  if (pc && pc.pixelPasses !== false) ON.add(device);
}
export const pixelPassesOn = (device) => ON.has(device);

const issue = (device, kind, code, label, make, done) => {
  try {
    return device[`create${kind}PipelineAsync`](make(device.createShaderModule({ code, label }))).then(done);
  } catch (e) {
    return Promise.reject(e);
  }
};

/**
 * `layouts` are shared with the fallback, so a given GPUBindGroupLayout must be visible in both stages.
 * opts.layouts: instead of 'auto', one item per group: a GPUBindGroupLayout visible in the fragment stage,
 * or the array of entries the compute kernel uses. enabled: 'only' resolves to null instead of falling back.
 */
export function pixelKernel(device, code, entry, opts = {}) {
  const L = (l) =>
    l
      ? device.createPipelineLayout({
          bindGroupLayouts: l.map((x) => (Array.isArray(x) ? device.createBindGroupLayout({ entries: x }) : x)),
        })
      : 'auto';
  const label = opts.label || entry,
    modLabel = opts.module || label,
    cst = opts.constants ? { constants: opts.constants } : {};
  const compute = () =>
    opts.enabled === 'only'
      ? Promise.resolve(null)
      : issue(device, 'Compute', code, modLabel, (module) => ({
          label,
          layout: L(opts.layouts),
          compute: { module, entryPoint: entry, ...cst },
        }));
  const s = ON.has(device) && opts.enabled !== false ? pixelSource(code, entry, opts) : null;
  if (!s || s.bytes > (device.limits.maxColorAttachmentBytesPerSample || 32)) return compute();
  return issue(
    device,
    'Render',
    s.source,
    modLabel,
    (module) => ({
      label,
      layout: L(
        opts.layouts?.map((x) =>
          Array.isArray(x) ? x.filter((e) => !e.storageTexture).map((e) => ({ ...e, visibility: 2 })) : x,
        ),
      ),
      vertex: { module, entryPoint: 'fpx_vs' },
      fragment: { module, entryPoint: 'fpx_fs', ...cst, targets: s.outs.map((o) => ({ format: o.format })) },
    }),
    (pipe) => ({ pixel: true, pipe, outs: s.outs, label, getBindGroupLayout: (i) => pipe.getBindGroupLayout(i) }),
  ).catch((e) => {
    console.warn(`${label} stays a compute pass: ${e.message}`);
    return compute();
  });
}
export const pixelService = (device) =>
  pixelPassesOn(device)
    ? {
        kernel: (code, entry, o) => pixelKernel(device, code, entry, o),
        bind: (k, e, g) => pixelBind(device, k, e, g),
        run: pixelRun,
      }
    : null;
