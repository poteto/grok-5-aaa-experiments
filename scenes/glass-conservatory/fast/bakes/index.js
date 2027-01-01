const FILES = {
  liquid: '../../assets/fast/bakes/liquid.bin',
  air: '../../assets/fast/bakes/air.bin',
  cuts: '../../assets/fast/bakes/cuts.bin',
};
const KNOWN_R = new Set(['density', 'tune']);

const HARMLESS = /^t\.(preheat$|bakes$|fast)/;

export function wanted(engine) {
  try {
    if (engine.seed !== 1 || engine.only || typeof Worker !== 'function' || !/^https?:/.test(import.meta.url))
      return false;
    if (globalThis.__engRecord || globalThis.spdRecorder) return false;
    for (const [k, v] of new URLSearchParams(location.search)) {
      if (k === 't.bakes' && +v === 0) return false;
      if (/^[tl]\./.test(k) && !HARMLESS.test(k)) return false;
    }
    const o = engine.options || {};
    for (const k in o.renderer || {}) if (!KNOWN_R.has(k)) return false;
    return !o.lighting && (o.quality || 'high') === 'high';
  } catch (e) {
    return false;
  }
}

const KERNELS = {
  gi: {
    ep: /^(voxMain|sunMain|placeMain|traceMain|feedbackMain|dilateMain|packMain|cacheMain)$/,
    label: /^(gi\.|heirBounceTrace$|gradeFill$)/,
    src: /var<storage, read> vacc:|var<storage, read> heirState:|fn heirAt\(g: vec3i/,
  },
  air: {
    label: /^hrAir(Stop|Amb)$/,
    src: /let T = S\[3u \+ id\.z\];|a \+= probeAmbientMean\(p \+ vec3f\(0\.6, 0\.3, 0\.2\)\)/,
  },
  liquid: {
    label: /^accum2?$/,
    src: /acc\[i\] \+= vec4f\(v\.xyz \* v\.w, v\.w\)|acc\[i\] \+= textureLoad\(cT, c, 0\); acc\[i \+ 1\] \+= textureLoad\(dT, c, 0\)/,
  },
};

export function replaced(label, entryPoint, src) {
  for (const k in KERNELS) {
    const K = KERNELS[k];
    if (K.label.test(label || '') || K.ep?.test(entryPoint || '')) return k;
  }
  if (label || (entryPoint !== 'main' && entryPoint !== 'resolve') || !src) return null;
  const s = typeof src === 'function' ? src() : src;
  if (typeof s === 'string') for (const k in KERNELS) if (KERNELS[k].src.test(s)) return k;
  return null;
}

export function start(engine) {
  if (engine.bakes !== undefined) {
    engine.bakes?.join();
    return engine.bakes;
  }
  engine.bakes = null;
  if (!wanted(engine)) return null;
  let w;
  try {
    w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  } catch (e) {
    return null;
  }
  const jobs = {},
    done = {},
    got = {},
    used = [],
    kept = new Set(),
    stop = { terminate: () => close() };
  let left = 0;
  const close = () => {
    if (w) {
      w.terminate();
      w = null;
    }
    for (const k in done) done[k](null);
  };
  for (const k in FILES) {
    left++;
    jobs[k] = new Promise((res) => {
      done[k] = (v) => {
        delete done[k];
        got[k] = v;
        res(v);
        if (--left === 0) close();
      };
    });
  }
  w.onmessage = ({ data }) => done[data.name]?.(data.v);
  w.onerror = (e) => {
    e.preventDefault?.();
    close();
  };
  w.onmessageerror = close;
  for (const k in FILES)
    fetch(new URL(FILES[k], import.meta.url).href)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((buf) => {
        if (buf && w) w.postMessage([k, buf], [buf]);
        else done[k]?.(null);
      })
      .catch(() => done[k]?.(null));
  const B = (engine.bakes = {
    used,
    got,
    expect: (k) => k in done || !!got[k],
    get: (k) => (jobs[k] ? jobs[k].then(() => B.now(k)) : Promise.resolve(null)),
    now: (k) => {
      const v = got[k];
      if (v && v.tune !== undefined && v.tune !== tuneSig(engine)) {
        B.refuse(k);
        return null;
      }
      return v || null;
    },
    use(k, what = k) {
      const v = got[k];
      used.push(what);
      kept.add(k);
      if (v && !v.logged) {
        v.logged = true;
        engine.loadLog?.push(`bakes.${k}: ${(v.bytes / 1e3).toFixed(0)} kB, decoded in ${v.ms.toFixed(0)} ms`);
      }
    },
    liquid() {
      return B.get('liquid').then((v) => {
        if (v) {
          B.use('liquid');
          B.drop('liquid');
        }
        return v;
      });
    },
    replaces: (label, entryPoint, src) => {
      const k = replaced(label, entryPoint, src);
      return !!k && (kept.has(k) || B.expect(k));
    },
    refuse(k) {
      kept.delete(k);
      B.drop(k);
    },
    drop(k) {
      got[k] = null;
      jobs[k] = Promise.resolve(null);
    },
    join() {
      if (engine.workers && !engine.workers.includes(stop)) engine.workers.push(stop);
    },
    close,
    end() {
      close();
      for (const k in FILES) B.drop(k);
      B.warm = null;
    },
  });
  B.join();
  const r = engine.renderer;
  r.bakes = B;
  const br = r.broker;
  if (br?.preheat) {
    const pre = br.preheat.bind(br),
      none = { promise: Promise.resolve(null), done: Promise.resolve(), settled: true };
    br.preheat = (kind, desc) => {
      const c = desc?.compute;
      if (c && B.replaces(desc.label || c.module?.label || '', c.entryPoint || 'main', () => br.src?.get(c.module)))
        return none;
      return pre(kind, desc);
    };
  }
  return B;
}

export const expect = (engine, k) => !!engine?.bakes?.expect(k);
export const get = (engine, k) => (engine?.bakes ? engine.bakes.get(k) : Promise.resolve(null));

export function volume(d, size, data, label, format = 'rgba16float', bpp = 8) {
  const U = GPUTextureUsage,
    t = d.createTexture({ size, dimension: '3d', format, usage: U.TEXTURE_BINDING | U.COPY_DST | U.COPY_SRC, label });
  d.queue.writeTexture({ texture: t }, data, { bytesPerRow: size[0] * bpp, rowsPerImage: size[1] }, size);
  return t;
}

export const near = (a, b, e = 1e-4) =>
  a &&
  b &&
  a.length === b.length &&
  Array.prototype.every.call(a, (v, i) => Math.abs(v - b[i]) <= e * Math.max(1, Math.abs(b[i])));
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export const tuneOf = (engine) =>
  Object.fromEntries(
    Object.entries(engine.options?.tune || {})
      .filter(([k]) => !HARMLESS.test('t.' + k))
      .sort(),
  );
export const tuneSig = (engine) => {
  const s = JSON.stringify(tuneOf(engine));
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

export async function gi(engine, opts, objs, tris) {
  const B = engine.bakes;
  if (!B) return null;
  const S = await B.get('gi');
  if (!S) return null;
  const r = engine.renderer,
    d = engine.device,
    M = S.meta,
    m = M.m;
  const { layout, during, afterBake, ...rest } = opts;
  if (
    objs !== m.objs ||
    tris !== m.triTotal ||
    !afterBake ||
    Math.min(d.limits.maxStorageBufferBindingSize, d.limits.maxBufferSize) < M.limit ||
    !same(rest, M.opts) ||
    !near(r.env.sunDir, M.sunDir) ||
    !near(r.sunE, M.sunE) ||
    !near(r.sh, M.sh, 1e-3) ||
    r.grade?.preKey !== M.grade ||
    B.bounceKey !== M.bounceKey ||
    S.probes?.length !== m.nprobes * 24 ||
    S.cache?.length !== m.nvox * 4 ||
    S.bounce?.length !== m.nprobes * 4
  ) {
    B.drop('gi');
    return null;
  }
  if (during) await during();
  const [nx, ny, nz] = m.pdims;
  const res = {
    ...m,
    T: { prebaked: 1 },
    probeTex: volume(d, [nx * 3, ny * 2, nz], S.probes, 'gi.probes'),
    cache: volume(d, m.dims, S.cache, 'gi.cache'),
    buffers: null,
  };
  B.graded = { tex: res.probeTex, key: M.grade, brick: Float32Array.from(M.brick) };
  B.bounce = {
    data: null,
    min: m.pmin,
    dims: m.pdims,
    spacing: m.spacing,
    ms: 0,
    field: { half: S.bounce, ...M.bounce },
  };
  B.meter = M.meter || null;
  B.use('gi');
  B.drop('gi');
  if (afterBake) await afterBake(res);
  return res;
}
