import {
  Geo,
  PI,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  dist,
  norm,
  clamp,
  sstep,
  Y,
  Z,
  basis,
  xp,
  perp,
} from './geo.js';
import * as E from './equip-kit.js';
import { dense } from './l2-geo.js';
import { off } from '../l2/kit.js';
import * as FS from '../l2/feat-soft.js';
const STR = globalThis.__cfg?.midStrength ?? 1,
  WATCH = ['relief', 'webbing', 'wire', 'camBuckle', 'sideBuckle', 'dRing', 'oRing'];
let REC = null;
const kit = (g) => g.l2rec || E;
function recorder(g, segs) {
  const K = { ...E };
  for (const k of WATCH)
    K[k] = (gg, ...a) => {
      const s = { k, a, m: gg.m, flip: gg.flip, i0: gg.ni, v0: gg.nv };
      if (k === 'relief') {
        const fn = a[3],
          n = a[1].length * a[2].length,
          D = (s.D = new Float32Array(n));
        let c = 0;
        ((a = a.slice()),
          (a[3] = (u, v, r) => {
            (fn(u, v, r), (D[c++] = r[6]));
          }));
      }
      (E[k](gg, ...a),
        (s.i1 = gg.ni),
        (s.v1 = gg.nv),
        (s.tag = gg.nv > s.v0 ? gg.u[s.v0 * 16 + 15] : 0),
        (s.seed = ((s.tag >>> 10) & 4095) / 4095 + 1e-5),
        s.i1 > s.i0 && segs.push(s));
    };
  return K;
}
function grab(g, i0, i1, v0, v1) {
  return { u: g.u.slice(v0 * 16, v1 * 16), idx: g.idx.slice(i0, i1), i0, v0, nv: v1 - v0 };
}
function keep(h, C, i0, i1, up) {
  if (i1 <= i0) return;
  let lo = 1e9,
    hi = -1;
  for (let i = i0; i < i1; i++) {
    const v = C.idx[i - C.i0];
    (v < lo && (lo = v), v > hi && (hi = v));
  }
  const n = hi - lo + 1;
  for (; h.nv + n > h.cap;) h.grow();
  if ((h.u.set(C.u.subarray((lo - C.v0) * 16, (hi - C.v0 + 1) * 16), h.nv * 16), up))
    for (let i = h.nv * 16; i < (h.nv + n) * 16; i += 16) for (let c = 0; c < 3; c++) h.f[i + c] += up[c];
  const m = i1 - i0;
  if (h.ni + m > h.idx.length) {
    const b = new Uint32Array(Math.max(h.idx.length * 2, h.ni + m));
    (b.set(h.idx.subarray(0, h.ni)), (h.idx = b));
  }
  const o = h.nv - lo;
  for (let i = i0; i < i1; i++) h.idx[h.ni++] = C.idx[i - C.i0] + o;
  h.nv += n;
}
function replay(h, C, fn) {
  let at = C.i0;
  for (const s of C.segs) {
    (keep(h, C, at, s.i0), (at = s.i1));
    const m = h.m,
      f = h.flip;
    ((h.m = s.m), (h.flip = s.flip));
    const done = fn(s);
    ((h.m = m), (h.flip = f), done || keep(h, C, s.i0, s.i1));
  }
  keep(h, C, at, C.i0 + C.idx.length);
}
let OVER = [],
  owner = null;
function noteOver(g, path, w) {
  if (g.lod || g.eqDry) return;
  owner !== g && ((owner = g), (OVER = []));
  const P = path.map((p) => xp(g.m, p)),
    lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const p of P) for (let k = 0; k < 3; k++) ((lo[k] = Math.min(lo[k], p[k])), (hi[k] = Math.max(hi[k], p[k])));
  OVER.push({ P, w, lo, hi });
}
function piece(g, name, build, plan) {
  if (g.lod || g.l2side || g.l2in || g.eqDry || REC || off('cloth') || STR <= 0) return build(g);
  const K = { m: g.m.slice(), flip: g.flip, remap: g.remap, ctx: null },
    P = plan(K);
  if (!P) return build(g);
  const make = (h, level) => {
      const t = new Geo(h.mats, 0, 977);
      ((t.m = K.m), (t.flip = K.flip), (t.remap = K.remap), (t.aoK = h.aoK), (t.mid = !1), (t.l2side = !0));
      const C = { ...K, segs: [] };
      ((t.l2rec = recorder(t, C.segs)), (REC = C));
      try {
        build(t);
      } finally {
        REC = null;
      }
      Object.assign(C, grab(t, 0, t.ni, 0, t.nv));
      globalThis.__mf?.(t.buf, t.idx);
      P.fine(h, level, C);
    },
    n0 = g.l2?.length || 0,
    r = dense(g, 'cloth.' + name, () => build(g), make, {
      owner: 'cloth',
      error: P.error,
      top: !!P.top,
      ...(P.tris ? { tris: P.tris } : {}),
    });
  if (g.l2?.length > n0) {
    const rec = g.l2[n0];
    let cap = filmPx(rec.center, rec.radius) * 1.55;
    for (const l of rec.levels) ((l.error = Math.min(l.error, cap)), (cap = l.error * 0.9));
  }
  return r;
}
const PATH = [
  [-0.54, 4.78, -2.68, 2.35, 5.77, -0.42],
  [-0.77, 4.59, -2.52, 2.23, 5.71, -0.34],
  [-1, 4.39, -2.36, 1.92, 5.23, 0.19],
  [-1.24, 4.19, -2.21, 1.32, 4.25, 1.06],
  [-1.47, 4, -2.05, 0.47, 3.09, 1.81],
  [-1.7, 3.8, -1.9, -0.08, 2.52, 2.28],
  [0.17, 3.69, 5.1, -0.43, 2.41, 2.46],
  [0.28, 3.7, 4.83, -0.41, 2.42, 2.44],
].map((c) => {
  const p = c.slice(0, 3),
    f = norm(sub(c.slice(3), p)),
    r = norm(cross(f, Y));
  return { p, f, r, u: cross(r, f) };
});
function filmPx(c, rad) {
  let m = 1e9;
  const pad = rad * 1.3 + 0.2;
  for (const k of PATH) {
    const v = sub(c, k.p),
      z = dot(v, k.f),
      t = Math.max(z, 0) * 0.38;
    z < -pad ||
      Math.abs(dot(v, k.r)) > t * 1.8 + pad ||
      Math.abs(dot(v, k.u)) > t + pad ||
      (m = Math.min(m, Math.max(len(v) - rad * 0.7, 0.1) * 64e-5));
  }
  return m;
}
function floorOf(s) {
  const U = s.a[1],
    V = s.a[2],
    D = s.D,
    W = U.length,
    o = s.a[4] || {},
    u0 = o.u0 || 0,
    v0 = o.v0 || 0,
    alt = new Uint8Array(D.length);
  if (o.quilt)
    for (let j = 0; j < V.length - 1; j++)
      for (let i = 0; i < W - 1; i++) {
        const cu = (U[i] + U[i + 1]) / 2 + u0,
          cv = (V[j] + V[j + 1]) / 2 + v0,
          p = (cu + cv) * 10,
          q = (cu - cv) * 10;
        alt[j * W + i] = Math.abs(p - Math.round(p)) < Math.abs(q - Math.round(q)) ? 1 : 0;
      }
  const find = (A, x) => {
    let lo = 0,
      hi = A.length - 1;
    for (; hi - lo > 1;) {
      const m = (lo + hi) >> 1;
      A[m] <= x ? (lo = m) : (hi = m);
    }
    return lo;
  };
  return (u, v) => {
    const i = find(U, u),
      j = find(V, v),
      tx = clamp((u - U[i]) / (U[i + 1] - U[i] || 1)),
      ty = clamp((v - V[j]) / (V[j + 1] - V[j] || 1)),
      k = j * W + i,
      a = D[k],
      b = D[k + 1],
      c = D[k + W],
      d = D[k + W + 1];
    return alt[k]
      ? tx + ty <= 1
        ? a + (b - a) * tx + (c - a) * ty
        : d + (c - d) * (1 - tx) + (b - d) * (1 - ty)
      : tx >= ty
        ? a + (b - a) * tx + (d - b) * ty
        : a + (c - a) * ty + (d - c) * tx;
  };
}
const CAMS = [
    [
      [-0.77, 4.59, -2.52],
      [2.23, 5.71, -0.34],
    ],
    [
      [-1.14, 4.27, -2.27],
      [1.62, 4.73, 0.68],
    ],
    [
      [-1.35, 4.1, -2.13],
      [0.88, 3.62, 1.48],
    ],
    [
      [-1.59, 3.9, -1.97],
      [0.15, 2.73, 2.08],
    ],
    [
      [0.2, 3.69, 5],
      [-0.43, 2.41, 2.46],
    ],
  ].map(([p, t]) => {
    const f = norm(sub(t, p)),
      r = norm(cross(f, Y));
    return { p, f, r, u: cross(r, f) };
  }),
  CLOSE = [
    [[-0.77, 4.59, -2.52], [3.23, 6.02, -1.93], 0.2],
    [[-0.77, 4.59, -2.52], [3.35, 4.85, -1.61], 0.18],
    [[-0.77, 4.59, -2.52], [3.8, 5.61, -0.56], 0.16],
    [[-1.14, 4.27, -2.27], [3.6, 4.49, 0.34], 0.2],
    [[-1.14, 4.27, -2.27], [4.06, 5.74, 0.62], 0.14],
    [[-1.59, 3.9, -1.97], [2.11, 2.92, 3.27], 0.18],
    [[-1.59, 3.9, -1.97], [-0.5, 1.85, 2.1], 0.2],
    [[0.23, 3.7, 4.96], [-1.32, 2.57, 2.38], 0.2],
    [[0.23, 3.7, 4.96], [-0.5, 2.32, 2.37], 0.18],
    [[0.23, 3.7, 4.96], [0.45, 2.7, 2.31], 0.18],
  ].map(([p, t, a]) => ({ p, f: norm(sub(t, p)), a, l: dist(p, t) }));
function sight(p, rad) {
  let d = 1e9,
    hero = 1e9;
  CAMS.forEach((c, i) => {
    const v = sub(p, c.p),
      z = dot(v, c.f);
    z < 0.1 ||
      Math.abs(dot(v, c.r)) > z * 0.66 + rad ||
      Math.abs(dot(v, c.u)) > z * 0.38 + rad ||
      ((d = Math.min(d, z)), i === 1 && (hero = z));
  });
  let close = !1;
  for (const c of CLOSE) {
    const v = sub(p, c.p),
      l = len(v);
    l < c.l + 6 &&
      Math.acos(clamp(dot(v, c.f) / l, -1, 1)) < c.a + Math.atan(rad / l) &&
      ((close = !0), (d = Math.min(d, l)));
  }
  return {
    d,
    px: d * 67e-5,
    close,
    hero,
    late:
      d < 1e8 &&
      !CAMS.slice(0, 4).some((c) => {
        const v = sub(p, c.p),
          z = dot(v, c.f);
        return z > 0 && Math.abs(dot(v, c.r)) < z * 0.66 + rad && Math.abs(dot(v, c.u)) < z * 0.38 + rad;
      }),
  };
}
function facing(p, n) {
  let b = -1;
  for (const c of CAMS) {
    const v = sub(p, c.p),
      z = dot(v, c.f);
    z < 0 ||
      Math.abs(dot(v, c.r)) > z * 0.7 + 0.5 ||
      Math.abs(dot(v, c.u)) > z * 0.42 + 0.5 ||
      (b = Math.max(b, -dot(norm(v), n)));
  }
  return b;
}
function reserve(h, nv, ni) {
  if (h.nv + nv > h.cap) {
    const cap = Math.max(h.cap * 2, h.nv + nv + 1024),
      b = new ArrayBuffer(cap * 64),
      u = new Uint32Array(b);
    (u.set(h.u.subarray(0, h.nv * 16)), (h.cap = cap), (h.buf = b), (h.f = new Float32Array(b)), (h.u = u));
  }
  if (h.ni + ni > h.idx.length) {
    const b = new Uint32Array(Math.max(h.idx.length * 2, h.ni + ni));
    (b.set(h.idx.subarray(0, h.ni)), (h.idx = b));
  }
}
const mark = (h) => {
  h.tag = (h.tag | (FS.SLOT << 22)) >>> 0;
};
function sheet(h, mat, U, V, B, N, D, S, A, Q, o) {
  const nu = U.length - 1,
    nv = V.length - 1,
    W = nu + 1,
    n = W * (nv + 1),
    sg = o.flip ? -1 : 1,
    gain = o.gain ?? 1,
    P = new Float32Array(n * 3),
    G = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    const d = D[k],
      e = (S ? S[k] : d) * gain,
      a = k * 3;
    for (let c = 0; c < 3; c++) ((P[a + c] = B[a + c] + N[a + c] * d), (G[a + c] = B[a + c] + N[a + c] * e));
  }
  (reserve(h, n, nu * nv * 6), h.use(mat, o.ew, o.eh, o.seed), o.mark !== !1 && mark(h));
  const base = h.nv,
    u0 = o.u0 || 0,
    v0 = o.v0 || 0,
    NN = o.normals,
    f = h.f,
    m = h.m,
    U32 = h.u,
    tag = h.tag,
    ew = h.ew,
    eh = h.eh,
    aoK = h.aoK,
    m0 = m[0],
    m1 = m[1],
    m2 = m[2],
    m4 = m[4],
    m5 = m[5],
    m6 = m[6],
    m8 = m[8],
    m9 = m[9],
    m10 = m[10],
    m12 = m[12],
    m13 = m[13],
    m14 = m[14];
  let w = base * 16;
  for (let j = 0, k = 0; j <= nv; j++) {
    const jd = (j > 0 ? j - 1 : 0) * W,
      ju = (j < nv ? j + 1 : nv) * W;
    for (let i = 0; i <= nu; i++, k++, w += 16) {
      const il = o.wrap ? (i + nu - 1) % nu : i > 0 ? i - 1 : 0,
        ir = o.wrap ? (i + 1) % nu : i < nu ? i + 1 : nu,
        a = (j * W + il) * 3,
        b = (j * W + ir) * 3,
        c = (jd + i) * 3,
        e = (ju + i) * 3,
        ux = G[b] - G[a],
        uy = G[b + 1] - G[a + 1],
        uz = G[b + 2] - G[a + 2],
        vx = G[e] - G[c],
        vy = G[e + 1] - G[c + 1],
        vz = G[e + 2] - G[c + 2];
      let nx = (uy * vz - uz * vy) * sg,
        ny = (uz * vx - ux * vz) * sg,
        nz = (ux * vy - uy * vx) * sg;
      const q = k * 3;
      NN && (i === 0 || j === 0 || i === nu || j === nv) && ((nx = NN[q]), (ny = NN[q + 1]), (nz = NN[q + 2]));
      const x = P[q],
        y = P[q + 1],
        z = P[q + 2];
      ((f[w] = m0 * x + m4 * y + m8 * z + m12),
        (f[w + 1] = m1 * x + m5 * y + m9 * z + m13),
        (f[w + 2] = m2 * x + m6 * y + m10 * z + m14));
      let X1 = m0 * nx + m4 * ny + m8 * nz,
        Y1 = m1 * nx + m5 * ny + m9 * nz,
        Z1 = m2 * nx + m6 * ny + m10 * nz,
        l = 1 / (Math.sqrt(X1 * X1 + Y1 * Y1 + Z1 * Z1) || 1);
      ((f[w + 3] = X1 * l),
        (f[w + 4] = Y1 * l),
        (f[w + 5] = Z1 * l),
        (f[w + 6] = U[i] + u0),
        (f[w + 7] = V[j] + v0),
        (f[w + 8] = ew),
        (f[w + 9] = eh),
        (X1 = m0 * ux + m4 * uy + m8 * uz),
        (Y1 = m1 * ux + m5 * uy + m9 * uz),
        (Z1 = m2 * ux + m6 * uy + m10 * uz),
        (l = 1 / (Math.sqrt(X1 * X1 + Y1 * Y1 + Z1 * Z1) || 1)),
        (f[w + 10] = X1 * l),
        (f[w + 11] = Y1 * l),
        (f[w + 12] = Z1 * l),
        (f[w + 13] = A[k] * aoK),
        (f[w + 14] = Q ? Q[k] : 0),
        (U32[w + 15] = tag));
    }
  }
  ((h.nv += n), (h.ao = 1), (h.aux = 0));
  const H = S || D,
    I = h.idx,
    flip = !!o.flip != !!h.flip;
  let t = h.ni;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const k = j * W + i,
        a = base + k,
        b = a + 1,
        c = a + W + 1,
        d = a + W;
      let alt = Math.abs(H[k + 1] - H[k + W]) < Math.abs(H[k] - H[k + W + 1]);
      if (o.quilt) {
        const cu = (U[i] + U[i + 1]) / 2,
          cv = (V[j] + V[j + 1]) / 2 + v0,
          s = (cu + cv) * 10,
          t2 = (cu - cv) * 10;
        alt = Math.abs(s - Math.round(s)) < Math.abs(t2 - Math.round(t2));
      }
      alt
        ? ((I[t++] = b),
          (I[t++] = flip ? d : c),
          (I[t++] = flip ? c : d),
          (I[t++] = b),
          (I[t++] = flip ? a : d),
          (I[t++] = flip ? d : a))
        : ((I[t++] = a),
          (I[t++] = flip ? c : b),
          (I[t++] = flip ? b : c),
          (I[t++] = a),
          (I[t++] = flip ? d : c),
          (I[t++] = flip ? c : d));
    }
  return ((h.ni = t), base);
}
const lin = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
function stations(L, step, extra = [], off2 = 0, aligned = !1) {
  let out;
  if (aligned) {
    out = [0];
    for (let x = Math.ceil(off2 / step + 0.35) * step - off2; x < L - step * 0.35; x += step) out.push(x);
    out.push(L);
  } else out = lin(0, L, Math.max(2, Math.round(L / step)));
  if (!extra.length) return out;
  const ex = extra.filter((x) => x > step * 0.3 && x < L - step * 0.3).sort((a, b) => a - b),
    all = [
      ...out.filter((x, i) => i === 0 || i === out.length - 1 || !ex.some((e) => Math.abs(e - x) < step * 0.45)),
      ...ex,
    ].sort((a, b) => a - b);
  return all.filter((x, i) => i === 0 || x - all[i - 1] > step * 0.25 || i === all.length - 1);
}
function puff(u, v, f) {
  const p = (u + v) * 5,
    q = (u - v) * 5,
    a = (p - Math.floor(p)) * 2 - 1,
    b = (q - Math.floor(q)) * 2 - 1;
  return Math.sqrt(Math.max(0, (1 - a * a) * (1 - b * b))) * (0.72 + 0.5 * f[3]) * 0.65 + f[2] * 0.35;
}
function puffer(at) {
  const T = new Float32Array(4096).fill(-1);
  return (u, v) => {
    const p = (u + v) * 5,
      q = (u - v) * 5,
      i = Math.floor(p),
      j = Math.floor(q),
      k = ((i + 32) & 63) * 64 + ((j + 32) & 63);
    let f = T[k];
    f < 0 && (f = T[k] = 0.72 + 0.5 * FS.field((i + j + 1) * 0.1, (i - j) * 0.1, at)[3]);
    const a = (p - i) * 2 - 1,
      b = (q - j) * 2 - 1,
      x = Math.max(0, 1 - a * a),
      y = Math.max(0, 1 - b * b);
    return (Math.sqrt(x * y) * 0.84 + Math.sqrt((1 - a ** 4) * (1 - b ** 4)) * 0.16) * f;
  };
}
function seamD(u, v) {
  const p = (u + v) * 5,
    q = (u - v) * 5,
    a = p - Math.floor(p),
    b = q - Math.floor(q);
  return Math.min(a, 1 - a, b, 1 - b) * 0.14142;
}
function fold(x) {
  const a = x < 0 ? -x * 1.2 : x;
  if (a >= 2.2) return 0;
  const c = a * a,
    t = 1 - c / 4.84;
  return (1.25 * Math.exp(-c * 1.6) - 0.25) * t * t;
}
function pinch(u, v, s, w = 0.006) {
  const p = (u + v) * 5,
    q = (u - v) * 5,
    ci = Math.floor(p),
    cj = Math.floor(q),
    S = 0.14142,
    fx = p - ci,
    fy = q - cj,
    x = (fx < 0.5 ? fx : 1 - fx) * S,
    y = (fy < 0.5 ? fy : 1 - fy) * S,
    r = Math.sqrt(x * x + y * y);
  if (r > 0.055 || r < 0.004) return 0;
  const k = ci * 2 + (fx < 0.5 ? 0 : 1),
    l = cj * 2 + (fy < 0.5 ? 0 : 1),
    g = hsh(k, l, s + 40);
  if (g < 0.4) return 0;
  const an = Math.atan2(y, x),
    two = g > 0.8,
    mid = 0.55 + 0.47 * hsh(k, l, s + 41);
  let h = 0;
  for (let n = 0; n < (two ? 2 : 1); n++) {
    const e = hsh(k, l, s + 42 + n),
      t = r / (0.03 + 0.025 * e);
    if (t >= 1) continue;
    const d = ((an - (two ? mid + (n ? 0.3 : -0.3) : mid)) * r) / Math.min(w * (0.8 + 0.6 * t), r * 0.3);
    h -= fold(d) * (1 - t) * (1 - t * 0.3) * sstep(0.05, 0.35, t) * (0.6 + 0.4 * e);
  }
  return h * sstep(0.002, 0.012, Math.min(x, y));
}
function hsh(i, j, s) {
  let h = (Math.imul(i | 0, 668265261) ^ Math.imul(j | 0, 374761393) ^ Math.imul(s | 0, 2654435761)) >>> 0;
  return (
    (h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0),
    (h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0),
    ((h ^ (h >>> 16)) >>> 0) / 4294967296
  );
}
function gather(along, d, pitch, reach, s, minW = 0) {
  if (d <= 0 || d >= reach) return 0;
  const c = Math.floor(along / pitch);
  let o = 0;
  for (let i = c - 1; i <= c + 1; i++) {
    const a = hsh(i, 11, s);
    if (a < 0.5) continue;
    const b = hsh(i, 12, s),
      e = hsh(i, 13, s),
      t = d / (reach * (0.35 + 0.65 * b));
    if (t >= 1) continue;
    const ctr = (i + 0.15 + 0.7 * e) * pitch + (a - 0.6) * d * 0.7,
      w = Math.max(minW, pitch * (0.26 + 0.12 * a) * (0.9 + 0.6 * t));
    o += fold((along - ctr) / w) * (1 - t * t) * (1 - t * 0.5) * sstep(0, 0.12, t) * (0.5 + 0.6 * e);
  }
  return o;
}
function rows(P, up) {
  const n = P.length,
    out = [];
  let L = 0;
  for (let i = 0; i < n; i++) {
    i && (L += dist(P[i], P[i - 1]));
    const t = norm(sub(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]));
    let u = typeof up == 'function' ? up(i, P[i]) : up,
      s = cross(u, t);
    (len(s) < 1e-5 && (s = out.length ? out[i - 1].s : perp(t)),
      (s = norm(s)),
      (u = cross(t, s)),
      out.push({ p: P[i], t, u, s, L }));
  }
  return out;
}
function strip(h, mat, R, S, ew, eh, seed, slot) {
  (h.use(mat, ew, eh, seed), slot && mark(h));
  const W = S.length,
    base = h.nv;
  reserve(h, R.length * W, R.length * W * 6);
  for (let i = 0; i < R.length; i++) {
    const { p, t, u, s, L } = R[i];
    for (let k = 0; k < W; k++) {
      const q = S[k],
        a = q[0],
        z = q[1];
      ((h.ao = q[5] ?? 1),
        h.v(
          p[0] + s[0] * a + u[0] * z,
          p[1] + s[1] * a + u[1] * z,
          p[2] + s[2] * a + u[2] * z,
          u[0] * q[3] + s[0] * q[2],
          u[1] * q[3] + s[1] * q[2],
          u[2] * q[3] + s[2] * q[2],
          L,
          q[4],
          t[0],
          t[1],
          t[2],
        ));
    }
  }
  h.ao = 1;
  for (let i = 0; i < R.length - 1; i++)
    for (let k = 0; k < W - 1; k++) {
      const a = base + i * W + k;
      h.quad(a, a + W, a + W + 1, a + 1);
    }
  return base;
}
function webbing(h, mat, P, w, up, th, o = {}) {
  if (P.length < 2) return;
  const fine = (o.lv || 1) > 1,
    ex = FS.exOf(h.remap?.[mat] || mat),
    R = rows(P, up),
    tot = R[R.length - 1].L,
    hw = w / 2,
    top = th / 2,
    bot = -(o.skirt ?? th * 0.6),
    e = Math.min(th * 0.45, w * 0.08),
    seed = o.seed ?? h.r(),
    crown = o.crown ?? FS.AMP.web * 0.85 * Math.min(1, w / 0.04),
    S = [],
    put = (a, z, na, nz, ao = 1) => {
      const l = Math.hypot(na, nz) || 1;
      S.push([a, z, na / l, nz / l, clamp(a + hw, 0, w), ao]);
    };
  if (ex === 1) {
    const zw = Math.min(0.0035, w * 0.2);
    (put(-hw, bot, -1, 0, 0.85),
      put(-hw + e, top, -0.3, 1),
      put(-zw * 1.2, top, -0.4, 1, 0.85),
      put(0, top + 0.0018, 0, 1),
      put(zw * 1.2, top, 0.4, 1, 0.85),
      put(hw - e, top, 0.3, 1),
      put(hw, bot, 1, 0, 0.85),
      strip(h, mat, R, S, tot, w, seed, !0));
    return;
  }
  const nc = fine ? 6 : 2,
    sl = (crown * 4) / w;
  (put(-hw, bot, -1, -0.1, 0.85),
    fine && put(-hw, top - e, -1, 0.15, 0.92),
    put(-hw + e * 0.35, top - e * 0.3, -0.7, 0.7, 0.96));
  for (let i = 0; i <= nc; i++) {
    const c = (i / nc) * 2 - 1,
      a = c * (hw - e),
      cc = a / hw;
    put(a, top + crown * (1 - cc * cc), cc * sl * 1.5, 1);
  }
  (put(hw - e * 0.35, top - e * 0.3, 0.7, 0.7, 0.96),
    fine && put(hw, top - e, 1, 0.15, 0.92),
    put(hw, bot, 1, -0.1, 0.85),
    strip(h, mat, R, S, tot, w, seed, !0),
    o.both &&
      strip(
        h,
        mat,
        R,
        [
          [hw, bot, 0, -1, w, 0.9],
          [-hw, bot, 0, -1, 0, 0.9],
        ],
        tot,
        w,
        seed,
      ));
}
function tack(h, mat, w, x, z) {
  const hw = w * 0.4,
    a = 0.003;
  strip(
    h,
    mat,
    rows(
      [
        [x, -hw, z - 6e-4],
        [x, -hw + 0.0015, z],
        [x, hw - 0.0015, z],
        [x, hw, z - 6e-4],
      ],
      Z,
    ),
    [
      [-a, 0, -0.8, 0.6, 0, 0.85],
      [0, 0.0011, 0, 1, a],
      [a, 0, 0.8, 0.6, 2 * a, 0.85],
    ],
    w,
    2 * a,
    0.37,
  );
}
function foldedEnd(h, mat, P, N, w, th, fine, seed, back = 0.022) {
  const n = P.length,
    e = P[n - 1],
    t = norm(sub(e, P[n - 2])),
    u0 = N ? N[n - 1] : Z,
    u = norm(madd(u0, t, -dot(u0, t))),
    r = th * 0.55,
    Q = [],
    M2 = [],
    k = fine ? 6 : 3,
    c = madd(e, u, r);
  for (let i = 0; i <= k; i++) {
    const a = (i / k) * PI,
      d = add(mul(u, -Math.cos(a)), mul(t, Math.sin(a)));
    (Q.push(madd(c, d, r)), M2.push(d));
  }
  (Q.push(madd(madd(c, u, r), t, -back)),
    M2.push(u),
    webbing(h, mat, Q, w * 0.98, (i) => M2[i], th, { lv: fine ? 2 : 1, seed, crown: 4e-4 }));
  const s = cross(u, t);
  h.at(basis(t, s, u, madd(c, u, r + th / 2)), () => tack(h, mat, w, -back * 0.55, 2e-4));
}
function cord(h, mat, P, r, sides, o = {}) {
  E.wire(h, mat, P, r, sides, { seed: o.seed ?? 0.5, up: o.up });
}
export {
  OVER,
  REC,
  STR,
  cord,
  facing,
  floorOf,
  fold,
  foldedEnd,
  gather,
  hsh,
  keep,
  kit,
  lin,
  mark,
  noteOver,
  piece,
  pinch,
  puff,
  puffer,
  replay,
  reserve,
  seamD,
  sheet,
  sight,
  stations,
  webbing,
};
