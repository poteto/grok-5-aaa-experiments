import { CACHE, DETAIL, GDETAIL, ENV_N } from '../config.js';
import * as LM from '../light.js';
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const LO = -11,
  HI = 4,
  YS = 160;
const YL = Float32Array.from({ length: 256 }, (_, i) => (i ? 2 ** (LO + ((i - 1) / YS) * (HI - LO)) : 0));
const qy = (v) => (v < 2 ** LO ? 0 : cl(Math.round(((Math.log2(v) - LO) / (HI - LO)) * YS) + 1, 1, 255));
const CS = 12,
  CL = Float32Array.from({ length: 256 }, (_, i) => 2 ** ((i - 128) / CS));
const qc = (v) => cl(Math.round(128 + Math.log2(Math.max(v, 1e-6)) * CS), 0, 255);
function filt(a, n, w, P) {
  const o = new Uint8Array(a.length);
  for (let p = 0; p < P; p++)
    for (let i = 0; i < n; i++) {
      const k = p * n + i,
        x = i % w,
        l = x ? a[k - 1] : 0,
        u = i >= w ? a[k - w] : l;
      o[k] = (a[k] - (x ? (l + u + 1) >> 1 : u)) & 255;
    }
  return o;
}
function unfilt(a, n, w, P) {
  const o = new Uint8Array(a.length);
  for (let p = 0; p < P; p++)
    for (let i = 0; i < n; i++) {
      const k = p * n + i,
        x = i % w,
        l = x ? o[k - 1] : 0,
        u = i >= w ? o[k - w] : l;
      o[k] = (a[k] + (x ? (l + u + 1) >> 1 : u)) & 255;
    }
  return o;
}
function down(a, w, h, s, ch = 4) {
  if (s === 1) return a;
  const W = w / s,
    H = h / s,
    o = new Float32Array(W * H * ch);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const q = (((j / s) | 0) * W + ((i / s) | 0)) * ch,
        k = (j * w + i) * ch;
      for (let c = 0; c < ch; c++) o[q + c] += a[k + c] / (s * s);
    }
  return o;
}
function up(a, w, h, s, ch = 4) {
  if (s === 1) return a;
  const W = w * s,
    H = h * s,
    o = new Float32Array(W * H * ch);
  for (let j = 0; j < H; j++) {
    const fy = cl((j + 0.5) / s - 0.5, 0, h - 1.001),
      b = fy | 0,
      t = fy - b;
    for (let i = 0; i < W; i++) {
      const fx = cl((i + 0.5) / s - 0.5, 0, w - 1.001),
        c0 = fx | 0,
        u = fx - c0,
        k = (b * w + c0) * ch,
        m = w * ch,
        q = (j * W + i) * ch;
      for (let c = 0; c < ch; c++)
        o[q + c] =
          (a[k + c] * (1 - u) + a[k + ch + c] * u) * (1 - t) + (a[k + m + c] * (1 - u) + a[k + m + ch + c] * u) * t;
    }
  }
  return o;
}
function encRGB(a, w, h, as = 0) {
  const n = w * h,
    Y = new Uint8Array(n * (as ? 2 : 1));
  for (let i = 0; i < n; i++) {
    Y[i] = qy((a[i * 4] + 2 * a[i * 4 + 1] + a[i * 4 + 2]) / 4);
    if (as) Y[n + i] = Math.round(cl(a[i * 4 + 3], 0, 1) * as);
  }
  const d = down(a, w, h, 2),
    m = n / 4,
    C = new Uint8Array(m * 2);
  for (let i = 0; i < m; i++) {
    const y = (d[i * 4] + 2 * d[i * 4 + 1] + d[i * 4 + 2]) / 4 + 1e-9;
    C[i] = qc((d[i * 4] + 1e-9) / y);
    C[m + i] = qc((d[i * 4 + 2] + 1e-9) / y);
  }
  return [filt(Y, n, w, as ? 2 : 1), filt(C, m, w / 2, 2)];
}
function decRGB(Y0, C0, w, h, as = 0) {
  const n = w * h,
    m = n / 4,
    Y = unfilt(Y0, n, w, as ? 2 : 1),
    C = unfilt(C0, m, w / 2, 2),
    c = new Float32Array(m * 2);
  for (let i = 0; i < m; i++) {
    c[i * 2] = CL[C[i]];
    c[i * 2 + 1] = CL[C[m + i]];
  }
  const U = up(c, w / 2, h / 2, 2, 2),
    o = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const y = YL[Y[i]],
      r = y * U[i * 2],
      b = y * U[i * 2 + 1];
    o[i * 4] = r;
    o[i * 4 + 1] = Math.max(0, (4 * y - r - b) / 2);
    o[i * 4 + 2] = b;
    o[i * 4 + 3] = as ? Y[n + i] / as : 1;
  }
  return o;
}
const GQ = 8,
  qg = (v) => cl(Math.round(v * GQ), -2 * GQ, 2 * GQ) + 128;
function encF(a, n, w) {
  const o = new Uint8Array(n * 8);
  for (let i = 0; i < n; i++) {
    const s = i * 16,
      r = a[s],
      g = a[s + 1],
      b = a[s + 2],
      y = (r + 2 * g + b) / 4 + 1e-9;
    o[i] = qy(y);
    o[n + i] = qc((r + 1e-9) / y);
    o[2 * n + i] = qc((b + 1e-9) / y);
    for (let k = 0; k < 3; k++) {
      const q = s + 4 + k * 4;
      o[(3 + k) * n + i] = qg((a[q] + 2 * a[q + 1] + a[q + 2]) / 4 / y);
    }
    o[6 * n + i] = qg(a[s + 8] / (r + 1e-9) - a[s + 9] / (g + 1e-9));
    o[7 * n + i] = qg(a[s + 10] / (b + 1e-9) - a[s + 9] / (g + 1e-9));
  }
  return filt(o, n, w, 8);
}
function decF(e, n, w) {
  const o = unfilt(e, n, w, 8),
    a = new Float32Array(n * 16),
    g = (k) => (o[k] - 128) / GQ;
  for (let i = 0; i < n; i++) {
    const s = i * 16,
      y = YL[o[i]],
      r = y * CL[o[n + i]],
      b = y * CL[o[2 * n + i]],
      G = Math.max(0, (4 * y - r - b) / 2);
    a[s] = r;
    a[s + 1] = G;
    a[s + 2] = b;
    for (let k = 0; k < 3; k++) {
      const q = s + 4 + k * 4,
        v = g((3 + k) * n + i);
      a[q] = r * v;
      a[q + 1] = G * v;
      a[q + 2] = b * v;
    }
    a[s + 8] += r * g(6 * n + i);
    a[s + 10] += b * g(7 * n + i);
  }
  return a;
}
const HU = [0.25, 0.8, 2.5];
function encS(a, n, w, l) {
  const H = new Int16Array(n),
    Q = new Int32Array(n),
    D = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const q = (Q[i] = cl(Math.round(a[i * 4] / HU[l]), -32000, 32000)),
      x = i % w,
      L = x ? Q[i - 1] : 0,
      U = i >= w ? Q[i - w] : L,
      UL = x && i >= w ? Q[i - w - 1] : U;
    H[i] = q - cl(x && i >= w ? cl(L + U - UL, Math.min(L, U), Math.max(L, U)) : x ? L : U, -32000, 32000);
    D[i] = cl(Math.round(Math.log2(Math.max((a[i * 4 + 1] + a[i * 4 + 2]) / 2, 0.125) * 8) * 1.5), 0, 60);
  }
  return [H, filt(D, n, w, 1)];
}
function decS(H, D0, n, w, l) {
  const o = new Float32Array(n * 4),
    Q = new Int32Array(n),
    D = unfilt(D0, n, w, 1);
  for (let i = 0; i < n; i++) {
    const x = i % w,
      L = x ? Q[i - 1] : 0,
      U = i >= w ? Q[i - w] : L,
      UL = x && i >= w ? Q[i - w - 1] : U;
    Q[i] = H[i] + cl(x && i >= w ? cl(L + U - UL, Math.min(L, U), Math.max(L, U)) : x ? L : U, -32000, 32000);
    o[i * 4] = Q[i] * HU[l];
    o[i * 4 + 1] = o[i * 4 + 2] = 2 ** (D[i] / 1.5) / 8;
  }
  return o;
}
export function encodeCompact(P, L, { level = 2, keepSky = false, beside = null } = {}) {
  const sub = { g: level > 1 ? [1, 2, 4] : [1, 2, 4], gdet: level > 1 ? 2 : 1, env: level > 1 ? 2 : 1 };
  const o = { relit: 1, sub, meta: L.meta, sunE: L.sunE, gdetH: L.gdetH };
  if (beside != null) o.beside = beside;
  if (keepSky) Object.assign(o, { skySize: P.skySize, sky: P.sky, skyx: P.skyx });
  for (const k in P) if (/^(m_|me$|mf$|b\d$)/.test(k)) o[k] = P[k];
  CACHE.forEach((c, i) => {
    o['f' + i] = encF(L.fields[i], c.n * c.n * c.nz, c.n);
  });
  o.det = encF(L.det, LM.DET_COUNT, DETAIL.dims[0]);
  for (let l = 0; l < 3; l++) {
    const s = sub.g[l],
      n = LM.GN / s;
    [o['g' + l], o['gc' + l]] = encRGB(down(L.ground[l], LM.GN, LM.GN, s), n, n, 15);
    [o['h' + l], o['d' + l]] = encS(L.shadow[l], LM.GN * LM.GN, LM.GN, l);
  }
  [o.gdet, o.gdetc] = encRGB(down(L.gdet, GDETAIL.w, L.gdetH, sub.gdet), GDETAIL.w / sub.gdet, L.gdetH / sub.gdet);
  const ne = L.meta.env.length,
    e = Float32Array.from(L.env);
  for (let i = 3; i < e.length; i += 4) e[i] = Math.sqrt(Math.min(1, e[i] * 4));
  [o.env, o.envc] = encRGB(down(e, ENV_N, ENV_N * ne, sub.env), ENV_N / sub.env, (ENV_N * ne) / sub.env, 31);
  return o;
}
export function decodeCompact(C, base) {
  if (C?.relit !== 1 || C.meta?.dims?.join() !== LM.DIMKEY.join()) return null;
  const K = C.sky ? C : base;
  if (!K?.sky) return null;
  const [W, H] = K.skySize,
    sub = C.sub,
    ne = C.meta.env.length;
  const env = up(
    decRGB(C.env, C.envc, ENV_N / sub.env, (ENV_N * ne) / sub.env, 31),
    ENV_N / sub.env,
    (ENV_N * ne) / sub.env,
    sub.env,
  );
  for (let i = 3; i < env.length; i += 4) env[i] = env[i] ** 2 / 4;
  return {
    W,
    H,
    sky: LM.decodeSky(K.sky, K.skyx, W * H, W),
    sunE: C.sunE,
    meta: C.meta,
    gdetH: C.gdetH,
    mist: LM.mistOf(C),
    env,
    fields: CACHE.map((c, i) => decF(C['f' + i], c.n * c.n * c.nz, c.n)),
    det: decF(C.det, LM.DET_COUNT, DETAIL.dims[0]),
    bases: CACHE.map((c, i) => Float32Array.from(C['b' + i], (v) => v / 8)),
    ground: [0, 1, 2].map((l) => {
      const n = LM.GN / sub.g[l];
      return up(decRGB(C['g' + l], C['gc' + l], n, n, 15), n, n, sub.g[l]);
    }),
    gdet: up(
      decRGB(C.gdet, C.gdetc, GDETAIL.w / sub.gdet, C.gdetH / sub.gdet),
      GDETAIL.w / sub.gdet,
      C.gdetH / sub.gdet,
      sub.gdet,
    ),
    shadow: [0, 1, 2].map((l) => decS(C['h' + l], C['d' + l], LM.GN * LM.GN, LM.GN, l)),
  };
}
