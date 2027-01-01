import __bx from './eng/brisk-trim-exact.js';
import { packMeta as __packMeta } from './lit/ext.js';
//
import { CACHE, DETAIL, GDETAIL, MEDIUM, ENV_PROBES, ENV_N, ENV_MIPS } from './config.js';
import { halfArray, clamp, heightFrom, toHalf } from './util.js';
import { mist4, encodeMist, decodeMist } from './lit/medium.js';
import { litBindings, makeMeta } from './lit/ext.js';
import { mistReach } from './lit/mistreach.js';
import { GRIDS } from '../layout.js';

export const GN = 512; //
export const GHALF = GRIDS.map((g) => g.half);

//
const LO = -12,
  HI = 2;
const LUT = Float32Array.from({ length: 256 }, (_, i) => (i ? 2 ** ((i / 255) * (HI - LO) + LO) : 0));
export const q8l = (v) => (v < 2 ** LO ? 0 : clamp(Math.round(((Math.log2(v) - LO) / (HI - LO)) * 255), 1, 255));
const pq = (v, lo, hi) => clamp(Math.round(((Math.log2(Math.max(v, 1e-12)) - lo) / (hi - lo)) * 255), 0, 255);
const dq = (b, lo, hi) => 2 ** ((b / 255) * (hi - lo) + lo);
//
function chromaEnc(get, n, row, lo, hi, alpha) {
  const P = alpha ? 4 : 3,
    o = new Uint8Array(n * P);
  for (let i = 0; i < n; i++) {
    const [r, g, b, a] = get(i);
    const Y = (r + 2 * g + b) / 4 + 1e-9;
    o[i] = pq(Y, lo, hi);
    o[n + i] = clamp(Math.round(128 + Math.log2((r + 1e-9) / Y) * 48), 0, 255) & 0xfc;
    o[2 * n + i] = clamp(Math.round(128 + Math.log2((b + 1e-9) / Y) * 48), 0, 255) & 0xfc;
    if (alpha) o[3 * n + i] = a;
  }
  for (let p = 0; p < P; p++)
    for (let i = n - 1; i >= 0; i--) if (i % row) o[p * n + i] = (o[p * n + i] - o[p * n + i - 1]) & 255;
  return o;
}
function chromaDec(e, n, row, lo, hi, dst, stride) {
  const P = e.length / n,
    o = new Uint8Array(e);
  for (let p = 0; p < P; p++)
    for (let r = p * n; r < (p + 1) * n; r += row) {
      const end = Math.min(r + row, (p + 1) * n);
      for (let i = r + 1; i < end; i++) o[i] = (o[i] + o[i - 1]) & 255;
    }
  const L = Float32Array.from({ length: 256 }, (_, i) => dq(i, lo, hi)),
    C = Float32Array.from({ length: 256 }, (_, i) => 2 ** ((i + 1.5 - 128) / 48));
  for (let i = 0; i < n; i++) {
    const Y = o[i] ? L[o[i]] : 0,
      r = Y * C[o[n + i]],
      b = Y * C[o[2 * n + i]];
    dst[i * stride] = r;
    dst[i * stride + 1] = Math.max(0, (4 * Y - r - b) / 2);
    dst[i * stride + 2] = b;
    if (P > 3) dst[i * stride + 3] = o[3 * n + i] / 255;
  }
  return dst;
}
export const encRGBA = (a, n, row, hi = 3) =>
  chromaEnc(
    (i) => [a[i * 4], a[i * 4 + 1], a[i * 4 + 2], clamp(Math.round(a[i * 4 + 3] * 255), 0, 255)],
    n,
    row,
    LO,
    hi,
    true,
  );
export const decRGBA = (e, n, row, hi = 3) => chromaDec(e, n, row, LO, hi, new Float32Array(n * 4), 4);
//
function skyY(s, i) {
  return (s[i * 3] + 2 * s[i * 3 + 1] + s[i * 3 + 2]) / 4 + 1e-9;
}
export function encodeSky(s, n, row) {
  const sky = chromaEnc((i) => [s[i * 3], s[i * 3 + 1], s[i * 3 + 2]], n, row, -8, 7, false),
    x = new Uint8Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const v = ((Math.log2(Math.max(skyY(s, i), 1e-12)) + 8) / 15) * 255,
      c = clamp(Math.round(v), 0, 255),
      q = clamp(Math.round((v - c) * 8), -4, 3);
    x[i] = (i % row ? q - prev : q) & 7;
    prev = q;
  }
  return { sky, skyx: x };
}
export function decodeSky(e, x, n, row) {
  if (__bx.on) {
    const __r = __bx.decodeSky(e, x, n, row);
    if (__r) return __r;
  }
  const o = chromaDec(e, n, row, -8, 7, new Float32Array(n * 3), 3);
  if (!x || x.length !== n || e.length !== n * 3) return o;
  const K = Float32Array.from({ length: 8 }, (_, i) => 2 ** ((((i - 4) / 8) * 15) / 255));
  let q = 0;
  for (let i = 0; i < n; i++) {
    q = ((i % row ? q : 0) + x[i]) & 7;
    const k = K[q ^ 4];
    o[i * 3] *= k;
    o[i * 3 + 1] *= k;
    o[i * 3 + 2] *= k;
  }
  return o;
}
//
export function encList(a, n) {
  const o = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) o[i * 4 + c] = q8l(a[i * 4 + c]);
    o[i * 4 + 3] = clamp(Math.round(a[i * 4 + 3] * 255), 0, 255);
  }
  return o;
}
export function decList(b) {
  const o = new Float32Array(b.length);
  for (let i = 0; i < b.length; i += 4) {
    o[i] = LUT[b[i]];
    o[i + 1] = LUT[b[i + 1]];
    o[i + 2] = LUT[b[i + 2]];
    o[i + 3] = b[i + 3] / 255;
  }
  return o;
}

//
export function encField(a, n, row, GQ = 16) {
  const o = new Uint8Array(n * 12);
  o.set(chromaEnc((i) => [a[i * 16], a[i * 16 + 1], a[i * 16 + 2]], n, row, LO, 2, false));
  const g = new Int16Array(3);
  for (let k = 0; k < 3; k++) {
    const prev = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++)
        g[c] = clamp(
          Math.round((a[i * 16 + 4 + k * 4 + c] / Math.max(a[i * 16 + c], 1e-6)) * GQ * (c === 1 ? 1 : 0.5)) *
            (c === 1 ? 1 : 2),
          -2 * GQ,
          2 * GQ,
        );
      for (let c = 0; c < 3; c++) {
        const v = c === 1 ? g[1] : g[c] - g[1];
        o[(3 + k * 3 + c) * n + i] = (v - (i % row ? prev[c] : 0)) & 255;
        prev[c] = v;
      }
    }
  }
  return o;
}
export function decField(o, n, row, GQ = 16) {
  const a = chromaDec(o.subarray(0, n * 3), n, row, LO, 2, new Float32Array(n * 16), 16);
  for (let k = 0; k < 3; k++) {
    const v = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++) v[c] = (i % row ? v[c] : 0) + ((o[(3 + k * 3 + c) * n + i] << 24) >> 24);
      for (let c = 0; c < 3; c++) a[i * 16 + 4 + k * 4 + c] = ((c === 1 ? v[1] : v[c] + v[1]) / GQ) * a[i * 16 + c];
    }
  }
  return a;
}
//
const HU = [0.07, 0.15, 0.3];
const qw = (w) => clamp(Math.round(Math.log2(Math.max(w, 1 / 8) * 8) * 5), 0, 255),
  dw = (b) => 2 ** (b / 5) / 8;
export function encShadow(a, n, l) {
  const H = new Int16Array(n),
    D = new Uint8Array(2 * n);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const m = clamp(a[i * 4 + 1], -2000, 32000 * HU[l]);
    const q = clamp(Math.round(m / HU[l]), -32000, 32000);
    H[i] = ((q - prev) << 16) >> 16;
    prev = (i + 1) % GN ? q : 0;
    D[i] = qw(a[i * 4 + 1] - a[i * 4]);
    D[n + i] = qw(a[i * 4 + 2] - a[i * 4 + 1]);
  }
  return { H, D };
}
export function decShadow(H, D, n, l) {
  const o = new Float32Array(n * 4);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    if (i % GN === 0) prev = 0;
    prev = ((prev + H[i]) << 16) >> 16;
    o[i * 4] = prev * HU[l];
    o[i * 4 + 1] = dw(D[i]);
    o[i * 4 + 2] = dw(D[n + i]);
  }
  return o;
}

export function cascadeBase(grids, c) {
  const n = c.n,
    cell = (2 * c.half) / n,
    b = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = 0; k < 9; k++)
        s += heightFrom(
          grids,
          -c.half + (i + 0.2 + 0.3 * (k % 3)) * cell,
          -c.half + (j + 0.2 + 0.3 * ((k / 3) | 0)) * cell,
        );
      b[j * n + i] = s / 9;
    }
  return b;
}

//
export function fallbackLight(grids) {
  const W = 64,
    H = 32,
    sky = new Float32Array(W * H * 3);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const e = (0.5 - (j + 0.5) / H) * 2;
      const y = Math.sin((Math.sign(e) * e * e * Math.PI) / 2);
      const t = 1 - Math.max(0, y);
      sky.set([0.06 + 0.3 * t ** 4, 0.11 + 0.3 * t ** 4, 0.2 + 0.3 * t ** 4], (j * W + i) * 3);
    }
  const fields = CACHE.map((c) => {
    const n = c.n * c.n * c.nz,
      a = new Float32Array(n * 16);
    for (let i = 0; i < n; i++) a.set([0.1, 0.12, 0.16, 0.5, 0, 0, 0, 0, 0.08, 0.12, 0.18, 0], i * 16);
    return a;
  });
  const ground = GHALF.map(() => {
    const a = new Float32Array(GN * GN * 4);
    for (let i = 0; i < GN * GN; i++) a.set([0.18, 0.24, 0.34, 1], i * 4);
    return a;
  });
  const shadow = GHALF.map(() => {
    const a = new Float32Array(GN * GN * 4);
    for (let i = 0; i < GN * GN; i++) a.set([-5000, 1, 1, 0], i * 4);
    return a;
  });
  const meta = makeMeta();
  const env = new Float32Array(meta.env.length * ENV_N * ENV_N * 4);
  for (let i = 0; i < env.length; i += 4) env.set([0.12, 0.15, 0.2, 0.01], i);
  return {
    W,
    H,
    sky,
    sunE: [3.4, 2.5, 1.5],
    fields,
    bases: CACHE.map((c) => cascadeBase(grids, c)),
    ground,
    shadow,
    env,
    gdet: null,
    det: null,
    meta,
    mist: new Float32Array(MEDIUM.mistN * MEDIUM.mistN * 2),
  };
}

function tex(dev, data, size, dim = '2d', mips = 1) {
  const t = dev.createTexture({
    size,
    format: 'rgba16float',
    dimension: dim,
    mipLevelCount: mips,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  if (data)
    dev.queue.writeTexture(
      { texture: t },
      (__bx.on && __bx.half(data)) || halfArray(data),
      { bytesPerRow: size[0] * 8, rowsPerImage: size[1] },
      size,
    );
  return t;
}
//
function mistClearance(m) {
  const a = mist4(m),
    n = MEDIUM.mistN,
    half = MEDIUM.mistHalf,
    c = (2 * half) / n,
    K = 48;
  return (x, z) => {
    const ci = Math.floor((x + half) / c),
      cj = Math.floor((z + half) / c);
    let best = (K - 1) * c;
    for (let j = Math.max(0, cj - K); j <= Math.min(n - 1, cj + K); j++)
      for (let i = Math.max(0, ci - K); i <= Math.min(n - 1, ci + K); i++)
        if (a[(j * n + i) * 4] > 0)
          best = Math.min(best, Math.hypot(-half + (i + 0.5) * c - x, -half + (j + 0.5) * c - z));
    return Math.max(0, best - 1.5 * c); //
  };
}
export function mistTexture(dev, m) {
  const n = MEDIUM.mistN;
  return tex(dev, mist4(m), [n, n]);
}
const octDir = (u, v) => {
  let x = u * 2 - 1,
    z = v * 2 - 1;
  const y = 1 - Math.abs(x) - Math.abs(z);
  if (y < 0) {
    const ox = (1 - Math.abs(z)) * (x >= 0 ? 1 : -1),
      oz = (1 - Math.abs(x)) * (z >= 0 ? 1 : -1);
    x = ox;
    z = oz;
  }
  const l = Math.hypot(x, y, z);
  return [x / l, y, z / l];
};

//
let DIRS;
const KERNEL = [];
function envMips(src, off) {
  const out = [],
    N0 = ENV_N,
    S = 32,
    st = N0 / S;
  const base = src.slice(off, off + N0 * N0 * 4);
  out.push(base);
  DIRS = DIRS || Array.from({ length: S * S }, (_, k) => octDir(((k % S) + 0.5) / S, (((k / S) | 0) + 0.5) / S));
  const scol = new Float32Array(S * S * 4);
  for (let j = 0; j < N0; j++)
    for (let i = 0; i < N0; i++) {
      const q = (((j / st) | 0) * S + ((i / st) | 0)) * 4;
      for (let c = 0; c < 4; c++) scol[q + c] += base[(j * N0 + i) * 4 + c] / (st * st);
    }
  //
  const disp = new Float32Array(S * S);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      let a = 0,
        w = 0;
      for (let b = -2; b <= 2; b++)
        for (let e = -2; e <= 2; e++) {
          a += scol[(clamp(j + b, 0, S - 1) * S + clamp(i + e, 0, S - 1)) * 4 + 3];
          w++;
        }
      disp[j * S + i] = a / w;
    }
  const putD = (o, N) => {
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) o[(j * N + i) * 4 + 3] = disp[(((j * S) / N) | 0) * S + (((i * S) / N) | 0)];
  };
  putD(base, N0);
  const h = N0 >> 1,
    m1 = new Float32Array(h * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < h; i++)
      for (let c = 0; c < 3; c++) {
        const k = (2 * j * N0 + 2 * i) * 4 + c;
        m1[(j * h + i) * 4 + c] = 0.25 * (base[k] + base[k + 4] + base[k + N0 * 4] + base[k + N0 * 4 + 4]);
      }
  putD(m1, h);
  out.push(m1);
  for (let m = 2; m < ENV_MIPS; m++) {
    const N = N0 >> m,
      rough = m / (ENV_MIPS - 1),
      al = rough * rough,
      ex = Math.max(1, Math.min(80, 2 / (al * al) - 2)),
      o = new Float32Array(N * N * 4),
      cut = Math.max(0, Math.pow(0.001, 1 / ex));
    //
    const tab = (KERNEL[m] ||= Array.from({ length: N * N }, (_, t) => {
      const d = octDir(((t % N) + 0.5) / N, (((t / N) | 0) + 0.5) / N),
        K = [],
        Q = [];
      for (let k = 0; k < S * S; k++) {
        const s = DIRS[k];
        const dt = d[0] * s[0] + d[1] * s[1] + d[2] * s[2];
        if (dt <= cut) continue;
        K.push(k * 4);
        Q.push(Math.pow(dt, ex));
      }
      return [Uint16Array.from(K), Float64Array.from(Q)];
    }));
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        let r = 0,
          g = 0,
          b = 0,
          w = 0;
        const [K, Q] = tab[j * N + i];
        for (let u = 0; u < K.length; u++) {
          const k = K[u],
            q = Q[u];
          r += scol[k] * q;
          g += scol[k + 1] * q;
          b += scol[k + 2] * q;
          w += q;
        }
        if (w < 1e-12) {
          const q = ((((j * S) / N) | 0) * S + (((i * S) / N) | 0)) * 4;
          r = scol[q];
          g = scol[q + 1];
          b = scol[q + 2];
          w = 1;
        }
        o[(j * N + i) * 4] = r / w;
        o[(j * N + i) * 4 + 1] = g / w;
        o[(j * N + i) * 4 + 2] = b / w;
      }
    putD(o, N);
    out.push(o);
  }
  return out;
}

export const FIELD_DEPTH = CACHE.reduce((s, c) => s + c.nz, 0);
export const FIELD_N = CACHE[0].n;
export const DIMKEY = [DET_COUNT_(), ...CACHE.map((c) => c.nz * 1000 + c.n), ENV_N, GDETAIL.H, ...GHALF];
function DET_COUNT_() {
  return DETAIL.dims[0] * DETAIL.dims[1] * DETAIL.dims[2];
}
export const DET_COUNT = DETAIL.dims[0] * DETAIL.dims[1] * DETAIL.dims[2];
function packField(parts, tot) {
  if (__bx.on) {
    const __r = __bx.packField(parts, tot);
    if (__r) return __r;
  }
  const ft = [0, 1, 2].map(() => new Uint16Array(tot * 4));
  let o = 0;
  for (const a of parts) {
    const cnt = a.length / 16;
    const T = toHalf;
    for (let i = 0; i < cnt; i++) {
      const q = (o + i) * 4,
        s = i * 16;
      //
      ft[0][q] = T(a[s]);
      ft[0][q + 1] = T(a[s + 1]);
      ft[0][q + 2] = T(a[s + 2]);
      ft[0][q + 3] = T(a[s + 4]);
      ft[1][q] = T(a[s + 8]);
      ft[1][q + 1] = T(a[s + 12]);
      ft[1][q + 2] = T(a[s + 5]);
      ft[1][q + 3] = T(a[s + 9]);
      ft[2][q] = T(a[s + 13]);
      ft[2][q + 1] = T(a[s + 6]);
      ft[2][q + 2] = T(a[s + 10]);
      ft[2][q + 3] = T(a[s + 14]);
    }
    o += cnt;
  }
  return ft;
}
function fieldTex(dev, parts, size) {
  return packField(parts, size[0] * size[1] * size[2]).map((d) => {
    const t = tex(dev, null, size, '3d');
    dev.queue.writeTexture({ texture: t }, d, { bytesPerRow: size[0] * 8, rowsPerImage: size[1] }, size);
    return t;
  });
}

export function uploadLight(dev, L) {
  const __sk = __bx.on || !(L.sky instanceof Float32Array) ? __bx.uploadSky(dev, L, tex) : null;
  const sk = __sk ? null : new Float32Array(L.W * L.H * 4);
  if (!__sk)
    for (let i = 0; i < L.W * L.H; i++) {
      sk[i * 4] = L.sky[i * 3];
      sk[i * 4 + 1] = L.sky[i * 3 + 1];
      sk[i * 4 + 2] = L.sky[i * 3 + 2];
      sk[i * 4 + 3] = 1;
    }
  const sky = __sk || tex(dev, sk, [L.W, L.H]);
  const n = FIELD_N,
    bs = new Float32Array(n * n * 4);
  CACHE.forEach((c, ci) => {
    for (let i = 0; i < n * n; i++) bs[i * 4 + ci] = L.bases[ci][i];
  });
  const field = fieldTex(dev, L.fields, [n, n, FIELD_DEPTH]);
  const det = L.det ? fieldTex(dev, [L.det], DETAIL.dims) : fieldTex(dev, [new Float32Array(16)], [1, 1, 1]);
  const base = tex(dev, bs, [n, n]);
  const g = new Float32Array(GN * GN * 12),
    s = new Float32Array(GN * GN * 12);
  for (let l = 0; l < 3; l++) {
    g.set(L.ground[l], l * GN * GN * 4);
    s.set(L.shadow[l], l * GN * GN * 4);
  }
  const ground = tex(dev, g, [GN, GN, 3]);
  const shadow = tex(dev, s, [GN, GN, 3]);
  const gdet = L.gdet ? tex(dev, null, [GDETAIL.w, GDETAIL.H]) : tex(dev, new Float32Array(4), [1, 1]);
  if (L.gdet) {
    const gh = Math.min(GDETAIL.H, L.gdetH || GDETAIL.H);
    dev.queue.writeTexture(
      { texture: gdet },
      halfArray(L.gdet.subarray(0, GDETAIL.w * gh * 4)),
      { bytesPerRow: GDETAIL.w * 8 },
      [GDETAIL.w, gh],
    );
  }
  const NE = L.meta.env.length;
  const env = tex(dev, null, [ENV_N, ENV_N, NE], '2d', ENV_MIPS);
  L.meta.env.forEach((_, p) =>
    envMips(L.env, p * ENV_N * ENV_N * 4).forEach((d, m) => {
      const N = ENV_N >> m;
      dev.queue.writeTexture({ texture: env, mipLevel: m, origin: [0, 0, p] }, halfArray(d), { bytesPerRow: N * 8 }, [
        N,
        N,
        1,
      ]);
    }),
  );
  return {
    sky,
    field,
    det,
    base,
    ground,
    gdet,
    shadow,
    env,
    mist: mistTexture(dev, L.mist),
    mistClear: mistClearance(L.mist),
    mistReach: mistReach(mist4(L.mist), MEDIUM.mistN, MEDIUM.mistHalf),
    sunE: L.sunE,
    fine: L.det ? 1 : 0,
    meta: L.meta,
    //
    envP: [0.15, 0.5, 0.8]
      .map((k) => L.meta.env[Math.floor(k * L.meta.nr)].slice(0, 3))
      .concat(
        [0.3, 0.55, 0.8].map((k) => L.meta.env[Math.min(NE - 1, L.meta.nr + Math.floor(k * L.meta.nw))].slice(0, 3)),
      ),
  };
}

export function encodeLight(L) {
  L.meta.dims = DIMKEY;
  const o = { v: 4, skySize: [L.W, L.H], sunE: L.sunE, meta: L.meta, gdetH: L.gdet.length / 4 / GDETAIL.w };
  Object.assign(o, encodeSky(L.sky, L.W * L.H, L.W));
  CACHE.forEach((c, i) => {
    o['f' + i] = encField(L.fields[i], c.n * c.n * c.nz, c.n);
    o['b' + i] = Int16Array.from(L.bases[i], (v) => Math.round(clamp(v * 8, -32767, 32767)));
  });
  o.det = encField(L.det, DET_COUNT, DETAIL.dims[0], 8);
  for (let l = 0; l < 3; l++) {
    o['g' + l] = encRGBA(L.ground[l], GN * GN, GN);
    const e = encShadow(L.shadowRaw[l], GN * GN, l);
    o['h' + l] = e.H;
    o['d' + l] = e.D;
  }
  o.gdet = encRGBA(L.gdet, L.gdet.length / 4, GDETAIL.w, 2);
  const ne = L.env.length / 4;
  const e = Float32Array.from(L.env);
  for (let i = 0; i < ne; i++) e[i * 4 + 3] = Math.sqrt(Math.min(1, e[i * 4 + 3] * 4));
  o.env = encRGBA(e, ne, ENV_N, 5);
  Object.assign(o, encodeMist(L.mist));
  return o;
}
export function decodeLight(P) {
  if (P.v !== 4 || P.det.length !== DET_COUNT * 12 || !P.meta || P.meta.dims?.join() !== DIMKEY.join()) return null;
  if (__bx.on) {
    const __r = __bx.lazy(
      () => decodeLight(P),
      ['W', 'H', 'sky', 'sunE', 'meta', 'gdetH', 'mist', 'env', 'fields', 'det', 'bases', 'ground', 'gdet', 'shadow'],
    );
    if (__r) return __r;
  }
  const [W, H] = P.skySize;
  const ne = P.meta.env.length * ENV_N * ENV_N;
  const env = decRGBA(P.env, ne, ENV_N, 5);
  for (let i = 0; i < ne; i++) env[i * 4 + 3] = env[i * 4 + 3] ** 2 / 4;
  const mist =
    decodeMist(P) ||
    (() => {
      const mn = (P.me || []).length,
        m = new Float32Array(mn * 2);
      for (let i = 0; i < mn; i++) {
        m[i * 2] = P.me[i] / 255;
        m[i * 2 + 1] = P.mf[i] / 8;
      }
      return m.length === MEDIUM.mistN * MEDIUM.mistN * 2 ? m : new Float32Array(MEDIUM.mistN * MEDIUM.mistN * 4);
    })();
  return {
    W,
    H,
    sky: decodeSky(P.sky, P.skyx, W * H, W),
    sunE: P.sunE,
    meta: P.meta,
    gdetH: P.gdetH,
    mist,
    env,
    fields: CACHE.map((c, i) => decField(P['f' + i], c.n * c.n * c.nz, c.n)),
    det: decField(P.det, DET_COUNT, DETAIL.dims[0], 8),
    bases: CACHE.map((c, i) => Float32Array.from(P['b' + i], (v) => v / 8)),
    ground: [0, 1, 2].map((i) => decRGBA(P['g' + i], GN * GN, GN)),
    gdet: decRGBA(P.gdet, GDETAIL.w * P.gdetH, GDETAIL.w, 2),
    shadow: [0, 1, 2].map((i) => decShadow(P['h' + i], P['d' + i], GN * GN, i)),
  };
}
export const extraBindings = (dev, lt, eng) => litBindings(dev, lt, eng);

//
export function refillLight(dev, lt, L) {
  const put = (t, d, size, o = {}) =>
    dev.queue.writeTexture({ texture: t, ...o }, d, { bytesPerRow: size[0] * 8, rowsPerImage: size[1] }, size);
  const n = FIELD_N,
    bs = new Float32Array(n * n * 4);
  CACHE.forEach((c, ci) => {
    for (let i = 0; i < n * n; i++) bs[i * 4 + ci] = L.bases[ci][i];
  });
  packField(L.fields, n * n * FIELD_DEPTH).forEach((d, i) => put(lt.field[i], d, [n, n, FIELD_DEPTH]));
  put(lt.base, halfArray(bs), [n, n]);
  for (let l = 0; l < 3; l++) {
    put(lt.ground, halfArray(L.ground[l]), [GN, GN, 1], { origin: [0, 0, l] });
    put(lt.shadow, halfArray(L.shadow[l]), [GN, GN, 1], { origin: [0, 0, l] });
  }
  const fine = !!(L.det && L.gdet && lt.det[0].width === DETAIL.dims[0]);
  if (fine) {
    packField([L.det], DET_COUNT).forEach((d, i) => put(lt.det[i], d, DETAIL.dims));
    const gh = Math.min(GDETAIL.H, L.gdetH || GDETAIL.H);
    put(lt.gdet, halfArray(L.gdet.subarray(0, GDETAIL.w * gh * 4)), [GDETAIL.w, gh]);
  }
  const NE = L.meta.env.length;
  if (L.env)
    L.meta.env.forEach((_, p) =>
      envMips(L.env, p * ENV_N * ENV_N * 4).forEach((d, m) => {
        const N = ENV_N >> m;
        put(lt.env, halfArray(d), [N, N, 1], { mipLevel: m, origin: [0, 0, p] });
      }),
    );
  const m4 = mist4(L.mist);
  put(lt.mist, halfArray(m4), [MEDIUM.mistN, MEDIUM.mistN]);
  Object.assign(lt, {
    mistClear: mistClearance(L.mist),
    mistReach: mistReach(m4, MEDIUM.mistN, MEDIUM.mistHalf),
    fine: fine ? 1 : 0,
    meta: L.meta,
    envP: [0.15, 0.5, 0.8]
      .map((k) => L.meta.env[Math.floor(k * L.meta.nr)].slice(0, 3))
      .concat(
        [0.3, 0.55, 0.8].map((k) => L.meta.env[Math.min(NE - 1, L.meta.nr + Math.floor(k * L.meta.nw))].slice(0, 3)),
      ),
  });
  if (lt.u && lt.ub) {
    lt.u.fill(0);
    __packMeta(L.meta, lt.u, lt.fine);
    dev.queue.writeBuffer(lt.ub, 0, lt.u);
  }
}
export const mist4Of = (m) => mist4(m);
export function refillMist(dev, lt, m) {
  const n = MEDIUM.mistN;
  dev.queue.writeTexture({ texture: lt.mist }, halfArray(m), { bytesPerRow: n * 8, rowsPerImage: n }, [n, n]);
  lt.mistReach = mistReach(m, n, MEDIUM.mistHalf);
}
export const mistOf = (P) => decodeMist(P) || new Float32Array(MEDIUM.mistN * MEDIUM.mistN * 4);
