const TAU = Math.PI * 2;
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fft1(re, im, n, off, st, rev, cs, sn) {
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j > i) {
      const a = off + i * st,
        b = off + j * st;
      let t = re[a];
      re[a] = re[b];
      re[b] = t;
      t = im[a];
      im[a] = im[b];
      im[b] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1,
      step = n / len;
    for (let i = 0; i < n; i += len)
      for (let k = 0; k < h; k++) {
        const a = off + (i + k) * st,
          b = a + h * st,
          c = cs[k * step],
          s = sn[k * step];
        const xr = re[b] * c - im[b] * s,
          xi = re[b] * s + im[b] * c;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
  }
}
const tables = {};
function ifft2(re, im, n) {
  let T = tables[n];
  if (!T) {
    const bits = Math.log2(n),
      rev = new Int32Array(n),
      cs = new Float64Array(n),
      sn = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      rev[i] = r;
      cs[i] = Math.cos((TAU * i) / n);
      sn[i] = Math.sin((TAU * i) / n);
    }
    T = tables[n] = { rev, cs, sn };
  }
  for (let j = 0; j < n; j++) fft1(re, im, n, j * n, 1, T.rev, T.cs, T.sn);
  for (let i = 0; i < n; i++) fft1(re, im, n, i, n, T.rev, T.cs, T.sn);
}

export function field(n, seed, power, kmax = n / 2 - 1) {
  const r = rng(seed),
    re = new Float64Array(n * n),
    im = new Float64Array(n * n);
  const g = () => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-9))) * Math.cos(TAU * r());
  for (let ky = -kmax; ky <= kmax; ky++)
    for (let kx = -kmax; kx <= kmax; kx++) {
      if (!kx && !ky) continue;
      const p = power(kx, ky);
      if (!(p > 0)) continue;
      const a = Math.sqrt(p),
        o = ((ky + n) % n) * n + ((kx + n) % n);
      re[o] = g() * a;
      im[o] = g() * a;
    }
  ifft2(re, im, n);
  let s = 0;
  for (let i = 0; i < n * n; i++) s += re[i] * re[i] + im[i] * im[i];
  const k = 1 / Math.sqrt(s / (2 * n * n) || 1);
  for (let i = 0; i < n * n; i++) {
    re[i] *= k;
    im[i] *= k;
  }
  return { re, im };
}

const wrap = (a) => a - TAU * Math.round(a / TAU);

export const train = (k0, ang, sp, bw) => (kx, ky) => {
  const k = Math.hypot(kx, ky),
    d = wrap(Math.atan2(ky, kx) - ang);
  if (Math.abs(d) > 1.5) return 0;
  const l = Math.log(k / k0) / bw;
  return Math.exp(-0.5 * l * l - (0.5 * d * d) / (sp * sp)) / (k * k);
};

export const fractal =
  (k0, k1, slope, sx = 1) =>
  (kx, ky) => {
    const k = Math.hypot(kx * sx, ky);
    if (k < k0 * 0.7 || k > k1) return 0;
    return Math.pow(Math.max(k, k0) / k0, -slope) * Math.min(1, (k - k0 * 0.7) / (k0 * 0.5));
  };

function sample(a, n, x, y) {
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    u = x - x0,
    v = y - y0,
    i0 = ((x0 % n) + n) % n,
    j0 = ((y0 % n) + n) % n,
    i1 = (i0 + 1) % n,
    j1 = (j0 + 1) % n;
  return (
    (a[j0 * n + i0] * (1 - u) + a[j0 * n + i1] * u) * (1 - v) + (a[j1 * n + i0] * (1 - u) + a[j1 * n + i1] * u) * v
  );
}
function norm(a) {
  let m = 0,
    s = 0;
  for (const v of a) m += v;
  m /= a.length;
  for (const v of a) s += (v - m) ** 2;
  s = Math.sqrt(s / a.length) || 1;
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - m) / s;
  return a;
}
function warp(a, wx, wy, n, amt) {
  const o = new Float64Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      o[k] = sample(a, n, i + wx[k] * amt, j + wy[k] * amt);
    }
  return norm(o);
}

export const FAR_N = 256,
  FAR_K = 12;

export function bakeFar(seed = 1) {
  const n = FAR_N,
    s = seed * 101;
  const A = field(n, s + 1, train(FAR_K, 0, 0.35, 0.3), 40);
  const B = field(n, s + 2, train(FAR_K * 1.25, 1.25, 0.4, 0.3), 48);
  const W = field(n, s + 3, fractal(2, 6, 3.6), 8);
  const G0 = field(n, s + 4, fractal(4, 64, 3.0, 1.4), 100);
  const L0 = field(n, s + 5, fractal(6, 80, 2.8, 2.5), 100);
  const gust = warp(G0.re, W.re, W.im, n, 5),
    lane = warp(L0.re, W.im, W.re, n, 3);
  const grp = field(n, s + 6, fractal(4, 24, 3.4, 0.6), 30).re;
  const grain = field(n, s + 7, fractal(10, 90, 2.6, 1.5), 110).re;
  const out = new Float32Array(n * n * 8);
  const ch = [A.re, A.im, B.re, B.im, gust, lane, grp, grain];
  for (let c = 0; c < 8; c++) {
    const o = (c >> 2) * n * n * 4 + (c & 3),
      a = ch[c];
    for (let i = 0; i < n * n; i++) out[o + i * 4] = a[i];
  }
  return out;
}
