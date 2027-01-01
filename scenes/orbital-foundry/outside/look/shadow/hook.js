import { NX, patchShade, patchTrace, QUALITY } from './code.js';
import * as GIA from '../../gi/out-a/index.js';
export const BASE = 72;
export const SIZE = (BASE + NX * 4) * 4;
export const H = (globalThis.__outsideShadow ||= {
  bufs: [],
  texs: [],
  light: null,
  state: 'idle',
  shots: {},
  waiters: [],
});
export function install(K = {}) {
  if (H.installed || typeof GPUDevice === 'undefined') return H;
  H.installed = true;
  H.noSpec = K.perShot === 0;
  H.extra = K.second ? 1 : 0;
  H.quality = { ...QUALITY, second: !!K.second, ...(K.quality || {}) };
  const D = GPUDevice.prototype,
    Q = GPUQueue.prototype;
  const cb = D.createBuffer,
    ct = D.createTexture,
    wb = Q.writeBuffer;
  D.createBuffer = function (d) {
    if (d && d.size === BASE * 4 && d.usage === 0x48 && !d.label && !d.mappedAtCreation) {
      const b = cb.call(this, { ...d, size: SIZE });
      H.bufs.push({ b, device: this, data: null });
      return b;
    }
    return cb.call(this, d);
  };
  Q.writeBuffer = function (b, off, data, ...rest) {
    if (H.bufs.length && off === 0 && data?.BYTES_PER_ELEMENT === 4 && data.length === BASE) {
      const e = H.bufs.find((x) => x.b === b);
      if (e) e.data = Float32Array.from(data);
    }
    return wb.call(this, b, off, data, ...rest);
  };
  D.createTexture = function (d) {
    const s = d?.size;
    if (
      d &&
      d.format === 'depth32float' &&
      !d.label &&
      Array.isArray(s) &&
      s.length === 3 &&
      s[0] === s[1] &&
      s[0] >= 1024 &&
      s[2] % 3 === 1 &&
      d.usage === 0x14
    ) {
      const t = ct.call(this, H.extra ? { ...d, size: [s[0], s[1], s[2] + 1] } : d);
      H.texs.push({ t, N: s[0], layers: s[2], extra: H.extra, device: this, from: H.bufs.length });
      return t;
    }
    return ct.call(this, d);
  };
  const G = (globalThis.__cfg ||= {});
  H.asked = G.lightDebug !== undefined;
  const ready = () => {
    const T = H.texs[H.texs.length - 1];
    return !!T && H.bufs.slice(T.from).filter((e) => e.data).length >= (T.layers - 1) / 3;
  };
  if (!H.asked)
    Object.defineProperty(G, 'lightDebug', {
      configurable: true,
      enumerable: false,
      get: ready,
      set(v) {
        H.asked = true;
        Object.defineProperty(G, 'lightDebug', { configurable: true, enumerable: true, writable: true, value: v });
      },
    });
  let cur = globalThis.__lighting;
  Object.defineProperty(globalThis, '__lighting', {
    configurable: true,
    get() {
      return H.asked ? cur : undefined;
    },
    set(v) {
      cur = v;
      H.raw = v;
      try {
        attach(v);
      } catch (e) {
        fail(e);
      }
    },
  });
  return H;
}
function fail(e) {
  H.state = 'failed: ' + (e?.message || e);
  console.warn('[shadow] engine shadows kept: ' + (e?.message || e));
}
function attach(L) {
  const core = L?.core;
  if (!core?.sources?.shade || !core.build || !H.texs.length) return fail('no lighting kernels');
  const T = H.texs.filter((t) => t.device === (L.ctx?.device || t.device)).pop();
  if (!T) return fail('shadow maps not found');
  const n = (T.layers - 1) / 3;
  const sets = H.bufs
    .slice(T.from)
    .filter((e) => e.data && e.device === T.device)
    .slice(0, n);
  if (sets.length !== n) return fail('shadow uniforms not found');
  let shade, trace;
  try {
    shade = GIA.shadeCode(patchShade(core.sources.shade, H.quality));
    trace = patchTrace(core.sources.trace);
  } catch (e) {
    return fail(e);
  }
  const device = T.device,
    N = T.N;
  const S = { L, core, device, N, extra: T.extra ? T.layers : -1, sets, byI: [], pipes: null };
  H.light = S;
  H.state = 'building';
  const view = (k) => T.t.createView({ dimension: '2d', baseArrayLayer: k, arrayLayerCount: 1 });
  S.mv = view(T.layers - 1);
  S.mv2 = T.extra ? view(T.layers) : null;
  L.shots.forEach((s, i) => {
    const e = sets[s.set];
    const U = new Float32Array(BASE + NX * 4);
    U.set(e.data);
    S.byI[i] = { i, s, e, U, os: U.subarray(BASE), user: null, m1: null, m2: null };
  });
  const known = (p, code, entry) => {
    try {
      const W = globalThis[Symbol.for('of.gpuwatch')];
      if (p && W?.pipes && !W.pipes.has(p) && !H.noSpec) W.pipes.set(p, { code, entry, layout: null });
    } catch {}
    return p;
  };
  const job = (S.job = Promise.all([core.build(shade, 'shade_'), core.build(trace, 'trace_')]).then(([a, b]) => {
    S.pipes = { a: known(a, shade, 'shade_'), b: known(b, trace, 'trace_') };
    H.state = 'on';
  }, fail));
  S.rebuild = async (q) => {
    const a = await core.build(GIA.shadeCode(patchShade(core.sources.shade, { ...H.quality, ...q })), 'shade_');
    return a;
  };
  const pass0 = core.pass,
    enc0 = L.encode,
    prep0 = L.prepare,
    spec0 = L.specialize,
    res0 = L.resize,
    dis0 = L.dispose;
  let now = null;
  core.pass = function (enc, p, g, w, h, g1) {
    if (now && S.pipes) {
      if (g1) p = S.pipes.a;
      else if (S.tracing) {
        S.tracing = false;
        p = S.pipes.b;
      }
    }
    return pass0.call(this, enc, p, g, w, h, g1);
  };
  const tr0 = core.encodeTrace;
  core.encodeTrace = function (enc) {
    S.tracing = !!now;
    try {
      return tr0.call(this, enc);
    } finally {
      S.tracing = false;
    }
  };
  L.encode = function (f) {
    const R = S.byI[f.shotIndex ?? 0];
    now = null;
    if (R?.user && S.pipes) {
      try {
        if (R.user.frame(f, R)) {
          device.queue.writeBuffer(R.e.b, 0, R.U);
          R.dirty = true;
          now = R;
        }
      } catch (e) {
        R.user = null;
        fail(e);
      }
    }
    if (!now && R?.dirty) {
      device.queue.writeBuffer(R.e.b, 0, R.e.data);
      R.dirty = false;
    }
    try {
      return enc0.call(this, f);
    } finally {
      now = null;
    }
  };
  const args = (c, v) => ({
    view: v,
    viewProj: c.vp,
    origin: c.eye,
    which: 'moving',
    compare: 'less',
    texel: c.texel,
    clear: true,
    size: N,
    half: c.half,
    depth: c.depthR,
    basis: c.basis,
  });
  L.prepare = function (f) {
    const R = S.byI[f.shotIndex ?? 0];
    if (R?.user && S.pipes && R.m1 && R.user.live()) {
      if (R.user.move) {
        try {
          R.user.move(f, R);
        } catch (e) {
          R.user.move = null;
          fail(e);
        }
      }
      L.ctx.renderCasters(f.encoder, args(R.m1, S.mv));
      if (R.m2 && S.mv2) L.ctx.renderCasters(f.encoder, args(R.m2, S.mv2));
      R.drawn = true;
      return;
    }
    if (R) R.drawn = false;
    return prep0.call(this, f);
  };
  L.resize = function (w, h, t) {
    S.T = t;
    for (const R of S.byI) R.user?.resize?.(t);
    return res0.call(this, w, h, t);
  };
  L.dispose = function () {
    if (H.light === S) H.light = null;
    H.texs = H.texs.filter((t) => t !== T);
    H.bufs = H.bufs.filter((e) => !sets.includes(e));
    return dis0.call(this);
  };
  if (spec0)
    L.specialize = async (E) => {
      L.specialize = null;
      await job;
      for (const w of H.waiters.splice(0)) w(S);
      return spec0(E);
    };
  else
    L.specialize = async () => {
      L.specialize = null;
      await job;
    };
  for (const w of H.waiters.splice(0)) w(S);
}
/*                                                    */
export function whenLit(fn) {
  if (H.light) fn(H.light);
  else H.waiters.push(fn);
  return () => {
    const k = H.waiters.indexOf(fn);
    if (k >= 0) H.waiters.splice(k, 1);
  };
}
