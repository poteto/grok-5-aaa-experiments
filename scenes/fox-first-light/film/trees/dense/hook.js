import * as K from '../../lod/build.js';
import { boleInfo } from '../../lod/paths.js';
import { denseInput } from '../build.js';
import { boleHierarchy } from '../../lod/attrs.js';
import * as BOLE from './bole.js';

export const LAYOUT = {
  arrayStride: 32,
  attributes: [
    { offset: 0, format: 'float32x3' },
    { offset: 12, format: 'snorm8x4', role: 'normal' },
    { offset: 16, format: 'float32x2' },
    { offset: 24, format: 'unorm8x4' },
    { offset: 28, format: 'unorm8x4', keep: [0, 1, 2] },
  ],
};
export const on = () => !!BOLE.on;
const BK = () => (BOLE.baked && !globalThis.__lodBaking ? BOLE.baked : null);
export const wants = (info) => !!BOLE.on && (BK()?.has(info, BOLE) ?? (!BOLE.wants || BOLE.wants(info)));
let pre = null;
export const preload = (job) => {
  const B = BK();
  pre ||= BOLE.preload && !(B && B.complete) ? Promise.resolve(BOLE.preload(K)) : Promise.resolve();
  return B
    ? Promise.all([pre, Promise.resolve(B.load(job, BOLE)).catch((e) => console.warn('[rlod] baked bole: ' + e))])
    : pre;
};

export function access(m) {
  const f = m.v,
    u = new Uint32Array(f.buffer, f.byteOffset, f.length),
    n = f.length / 8;
  const b = (w, k) => ((w >>> (k * 8)) & 255) / 255,
    s = (w, k) => ((w << (24 - k * 8)) >> 24) / 127;
  return {
    n,
    f,
    u,
    pos: (i) => [f[i * 8], f[i * 8 + 1], f[i * 8 + 2]],
    nrm: (i) => [s(u[i * 8 + 3], 0), s(u[i * 8 + 3], 1), s(u[i * 8 + 3], 2)],
    sway: (i) => s(u[i * 8 + 3], 3),
    uv: (i) => [f[i * 8 + 4], f[i * 8 + 5]],
    ao: (i) => b(u[i * 8 + 6], 0),
    white: (i) => b(u[i * 8 + 6], 1),
    crust: (i) => b(u[i * 8 + 6], 2),
    mark: (i) => b(u[i * 8 + 6], 3),
    kind: (i) => Math.round(b(u[i * 8 + 7], 0) * 8),
    seed: (i) => b(u[i * 8 + 7], 1),
    r0: (i) => b(u[i * 8 + 7], 2) * 0.5,
    fine: (i) => b(u[i * 8 + 7], 3),
    set(i, k, val) {
      const o = i * 8 + 6,
        sh = k * 8;
      u[o] = ((u[o] & ~(255 << sh)) | (Math.round(Math.min(1, Math.max(0, val)) * 255) << sh)) >>> 0;
    },
    setFine(i, val) {
      const o = i * 8 + 7;
      u[o] = ((u[o] & 0xffffff) | (Math.round(Math.min(1, Math.max(0, val)) * 255) << 24)) >>> 0;
    },
  };
}

export function refine(m, opts = {}) {
  let take = m.i,
    rest = null;
  if (opts.only) {
    const n = m.v.length / 8,
      ok = new Uint8Array(n);
    for (let i = 0; i < n; i++) ok[i] = opts.only(i) ? 1 : 0;
    const A = new Uint32Array(m.i.length),
      B = new Uint32Array(m.i.length);
    let a = 0,
      b = 0;
    for (let t = 0; t < m.i.length; t += 3) {
      const x = m.i[t],
        y = m.i[t + 1],
        z = m.i[t + 2];
      if (ok[x] && ok[y] && ok[z]) {
        A[a++] = x;
        A[a++] = y;
        A[a++] = z;
      } else {
        B[b++] = x;
        B[b++] = y;
        B[b++] = z;
      }
    }
    if (!a) return m;
    take = A.subarray(0, a);
    rest = B.subarray(0, b);
  }
  const r = K.densifyBuffer(m.v, take, LAYOUT, { pinBorder: !!rest?.length, ...opts });
  let I = r.indices;
  if (rest?.length) {
    I = new Uint32Array(r.indices.length + rest.length);
    I.set(r.indices);
    I.set(rest, r.indices.length);
  }
  const out = { v: new Float32Array(r.buffer), i: I, dense: r.dense };
  if (opts.cavity) {
    const c = K.cavity(r.dense, opts.cavity),
      A = access(out);
    for (let i = 0; i < A.n; i++) if (r.dense.edge[i] > 0) A.set(i, 0, A.ao(i) * c[i]);
  }
  return out;
}
export function append(a, b) {
  const v = new Float32Array(a.v.length + b.v.length),
    i = new Uint32Array(a.i.length + b.i.length),
    o = a.v.length / 8;
  new Uint32Array(v.buffer).set(new Uint32Array(a.v.buffer, a.v.byteOffset, a.v.length));
  new Uint32Array(v.buffer).set(new Uint32Array(b.v.buffer, b.v.byteOffset, b.v.length), a.v.length);
  i.set(a.i);
  for (let k = 0; k < b.i.length; k++) i[a.i.length + k] = b.i[k] + o;
  return { v, i };
}

export function buildDense(job) {
  const t0 = Date.now();
  if (BK()) {
    const b = BK().take(job);
    if (b !== undefined) return b;
  }
  const inp = denseInput(job.idx, job.sunEl, job.crown);
  const info = { ...inp, ...job, mat: inp.kind, budget: K.BUDGET.bole, kit: K, refine, append, access, LAYOUT };
  const m = BOLE.source(inp.base, boleInfo(info, inp.base));
  if (!m || !m.i.length) return null;
  const U = new Uint32Array(m.v.buffer, m.v.byteOffset, m.v.length);
  const h = boleHierarchy(m, access(m), BOLE.hierarchy, info);
  return {
    idx: job.idx,
    key: job.key,
    v: m.v,
    base: inp.base.i.length / 3,
    ms: Date.now() - t0,
    h: {
      count: h.count,
      data: h.data,
      indices: h.indices,
      level: h.level,
      sourceTriangles: h.sourceTriangles,
      near: h.near,
      levels: h.levels,
    },
  };
}
export const transfers = (d) => (d ? [d.v.buffer, d.h.data.buffer, d.h.indices.buffer, d.h.level.buffer] : []);
