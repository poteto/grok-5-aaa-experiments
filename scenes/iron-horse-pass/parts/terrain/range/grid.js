//
import { rand } from './rutil.js';

export const F32 = (n) => new Float32Array(n);

//
export function boxBlur(src, n, r, it = 1) {
  let a = Float32Array.from(src);
  const t = new Float32Array(n * n),
    w = 1 / (2 * r + 1),
    acc = new Float64Array(n);
  for (let q = 0; q < it; q++) {
    for (let j = 0; j < n; j++) {
      const o = j * n;
      let s = 0;
      for (let k = -r; k <= r; k++) s += a[o + (k < 0 ? 0 : k >= n ? n - 1 : k)];
      for (let i = 0; i < n; i++) {
        t[o + i] = s * w;
        const p = i + r + 1,
          m = i - r;
        s += a[o + (p >= n ? n - 1 : p)] - a[o + (m < 0 ? 0 : m)];
      }
    }
    acc.fill(0);
    for (let k = -r; k <= r; k++) {
      const o = (k < 0 ? 0 : k >= n ? n - 1 : k) * n;
      for (let i = 0; i < n; i++) acc[i] += t[o + i];
    }
    for (let j = 0; j < n; j++) {
      const o = j * n,
        p = (j + r + 1 >= n ? n - 1 : j + r + 1) * n,
        m = (j - r < 0 ? 0 : j - r) * n;
      for (let i = 0; i < n; i++) {
        a[o + i] = acc[i] * w;
        acc[i] += t[p + i] - t[m + i];
      }
    }
  }
  return a;
}

//
function up2(src, n, f) {
  const N = n * f,
    tmp = new Float32Array(N * n),
    out = new Float32Array(N * N),
    inv = 1 / f;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = src[j * n + i],
        d = (src[j * n + (i < n - 1 ? i + 1 : i)] - a) * inv,
        o = j * N + i * f;
      for (let s = 0; s < f; s++) tmp[o + s] = a + d * s;
    }
  for (let j = 0; j < n; j++) {
    const a = j * N,
      b = (j < n - 1 ? j + 1 : j) * N;
    for (let s = 0; s < f; s++) {
      const t = s * inv,
        o = (j * f + s) * N;
      for (let i = 0; i < N; i++) out[o + i] = tmp[a + i] + (tmp[b + i] - tmp[a + i]) * t;
    }
  }
  return out;
}
export function upsample(src, n, f, cubic = true) {
  if (!cubic) return up2(src, n, f);
  const N = n * f,
    tmp = new Float32Array(N * n),
    out = new Float32Array(N * N);
  const W = [];
  for (let s = 0; s < f; s++) {
    const t = s / f,
      t2 = t * t,
      t3 = t2 * t;
    W.push(
      cubic
        ? [-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1, -1.5 * t3 + 2 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2]
        : [0, 1 - t, t, 0],
    );
  }
  const c = (i) => (i < 0 ? 0 : i >= n ? n - 1 : i);
  const Wf = Float64Array.from(W.flat());
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const o = j * n,
        a = src[o + c(i - 1)],
        b = src[o + i],
        d = src[o + c(i + 1)],
        e = src[o + c(i + 2)];
      for (let s = 0; s < f; s++)
        tmp[j * N + i * f + s] = a * Wf[s * 4] + b * Wf[s * 4 + 1] + d * Wf[s * 4 + 2] + e * Wf[s * 4 + 3];
    }
  for (let j = 0; j < n; j++) {
    const a = c(j - 1) * N,
      b = j * N,
      d = c(j + 1) * N,
      e = c(j + 2) * N;
    for (let s = 0; s < f; s++) {
      const w = W[s],
        o = (j * f + s) * N,
        w0 = w[0],
        w1 = w[1],
        w2 = w[2],
        w3 = w[3];
      for (let i = 0; i < N; i++) out[o + i] = tmp[a + i] * w0 + tmp[b + i] * w1 + tmp[d + i] * w2 + tmp[e + i] * w3;
    }
  }
  return out;
}

export function downsample(src, n, f) {
  const N = n / f,
    out = new Float32Array(N * N),
    w = 1 / (f * f);
  for (let j = 0; j < n; j++) {
    const o = ((j / f) | 0) * N,
      r = j * n;
    for (let i = 0, q = r; i < N; i++) {
      let s = 0;
      for (let a = 0; a < f; a++) s += src[q++];
      out[o + i] += s * w;
    }
  }
  return out;
}

//
export function noiseTile(seed, N = 512, base = 4, oct = 6, gain = 0.5, sy = 1) {
  const R = rand(seed),
    out = new Float32Array(N * N);
  let amp = 1;
  for (let o = 0; o < oct; o++) {
    const P = base << o;
    if (P > N / 2) break;
    const gx = new Float32Array(P * P),
      gy = new Float32Array(P * P);
    for (let k = 0; k < P * P; k++) {
      const a = R() * 6.2831853;
      gx[k] = Math.cos(a);
      gy[k] = Math.sin(a);
    }
    const sc = P / N,
      m = P - 1,
      my = Math.max(1, P / sy) - 1;
    for (let j = 0; j < N; j++) {
      const y = (j * sc) / sy,
        yi = y | 0,
        fy = y - yi,
        v = fy * fy * fy * (fy * (fy * 6 - 15) + 10),
        r0 = yi * P,
        r1 = ((yi + 1) & my) * P;
      for (let i = 0; i < N; i++) {
        const x = i * sc,
          xi = x | 0,
          fx = x - xi,
          u = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
          x1 = (xi + 1) & m;
        const a = gx[r0 + xi] * fx + gy[r0 + xi] * fy,
          b = gx[r0 + x1] * (fx - 1) + gy[r0 + x1] * fy;
        const c = gx[r1 + xi] * fx + gy[r1 + xi] * (fy - 1),
          d = gx[r1 + x1] * (fx - 1) + gy[r1 + x1] * (fy - 1);
        const ab = a + (b - a) * u;
        out[j * N + i] += amp * (ab + (c + (d - c) * u - ab) * v);
      }
    }
    amp *= gain;
  }
  let s = 0,
    s2 = 0;
  for (let k = 0; k < out.length; k++) {
    s += out[k];
    s2 += out[k] * out[k];
  }
  const mu = s / out.length,
    sd = Math.sqrt(s2 / out.length - mu * mu) || 1;
  for (let k = 0; k < out.length; k++) out[k] = (out[k] - mu) / sd;
  return { N, a: out };
}

//
export function tileAt(T, x, y) {
  const N = T.N,
    m = N - 1,
    a = T.a;
  const fx = Math.floor(x),
    fy = Math.floor(y),
    u = x - fx,
    v = y - fy;
  const i = fx & m,
    j = (fy & m) * N,
    i1 = (i + 1) & m,
    j1 = ((fy + 1) & m) * N;
  const p = a[j + i] + (a[j + i1] - a[j + i]) * u,
    q = a[j1 + i] + (a[j1 + i1] - a[j1 + i]) * u;
  return p + (q - p) * v;
}

//
export function sortByHeight(h, buckets = 65536) {
  const n = h.length;
  let lo = Infinity,
    hi = -Infinity;
  for (let k = 0; k < n; k++) {
    const v = h[k];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const sc = (buckets - 1) / Math.max(1e-6, hi - lo);
  const cnt = new Int32Array(buckets + 1),
    key = new Int32Array(n),
    out = new Int32Array(n);
  for (let k = 0; k < n; k++) {
    const b = ((h[k] - lo) * sc) | 0;
    key[k] = b;
    cnt[b + 1]++;
  }
  for (let b = 0; b < buckets; b++) cnt[b + 1] += cnt[b];
  for (let k = 0; k < n; k++) out[cnt[key[k]]++] = k;
  return out;
}

//
export function field(T, n, x0, cell, scale, ox, oz, f = 4) {
  const m = n / f,
    a = new Float32Array(m * m),
    c = (cell * f) / scale,
    o = x0 / scale;
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) a[j * m + i] = tileAt(T, o + i * c + ox, o + j * c + oz);
  return f === 1 ? a : upsample(a, m, f, false);
}

//
export function window(src, n, oi, oj, f, N, cubic = false) {
  const W = N / f + 2,
    sub = new Float32Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) sub[j * W + i] = src[(oj - 1 + j) * n + oi - 1 + i];
  const u = upsample(sub, W, f, cubic),
    out = new Float32Array(N * N),
    M = W * f;
  for (let j = 0; j < N; j++) out.set(u.subarray((j + f) * M + f, (j + f) * M + f + N), j * N);
  return out;
}

export const ss = (a, b, x) => {
  const t = (x - a) / (b - a);
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
};
