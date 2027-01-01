import { moundLayer } from './land-mound.js';

const N = 512,
  M = N - 1;
function rng(s) {
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const b8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const sm = (a, b, x) => {
  const t = (x - a) / (b - a);
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
};
function pnoise(px, py, R) {
  const gx = new Float32Array(px * py),
    gy = new Float32Array(px * py);
  for (let i = 0; i < px * py; i++) {
    const a = R() * 6.2832;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  return (u, v) => {
    const x = u * px,
      y = v * py,
      i = Math.floor(x),
      j = Math.floor(y),
      fx = x - i,
      fy = y - j;
    const a = ((i % px) + px) % px,
      b = ((j % py) + py) % py,
      a1 = (a + 1) % px,
      b1 = (b + 1) % py;
    const sx = fx * fx * (3 - 2 * fx),
      sy = fy * fy * (3 - 2 * fy);
    let k = b * px + a;
    const n0 = gx[k] * fx + gy[k] * fy;
    k = b * px + a1;
    const n1 = gx[k] * (fx - 1) + gy[k] * fy;
    k = b1 * px + a;
    const n2 = gx[k] * fx + gy[k] * (fy - 1);
    k = b1 * px + a1;
    const n3 = gx[k] * (fx - 1) + gy[k] * (fy - 1);
    return 1.6 * ((n0 + (n1 - n0) * sx) * (1 - sy) + (n2 + (n3 - n2) * sx) * sy);
  };
}
function blurW(a, r) {
  const t = new Float32Array(N * N),
    o = new Float32Array(N * N),
    w = 1 / (2 * r + 1);
  for (let j = 0; j < N; j++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += a[j * N + (i & M)];
    for (let i = 0; i < N; i++) {
      t[j * N + i] = s * w;
      s += a[j * N + ((i + r + 1) & M)] - a[j * N + ((i - r) & M)];
    }
  }
  for (let i = 0; i < N; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += t[(j & M) * N + i];
    for (let j = 0; j < N; j++) {
      o[j * N + i] = s * w;
      s += t[((j + r + 1) & M) * N + i] - t[((j - r) & M) * N + i];
    }
  }
  return o;
}
const at = (A, i, j) => A[(j & M) * N + (i & M)];
function even(A, skip = 1e9) {
  const Q = 2048;
  let lo = 1e9,
    hi = -1e9;
  for (const v of A)
    if (v < skip) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  const idx = (v) => Math.min(Q - 1, (((v - lo) / (hi - lo || 1)) * Q) | 0),
    hist = new Float32Array(Q),
    cdf = new Float32Array(Q);
  for (const v of A) if (v < skip) hist[idx(v)]++;
  let acc = 0;
  for (let q = 0; q < Q; q++) {
    cdf[q] = (acc + hist[q] / 2) / A.length;
    acc += hist[q];
  }
  return A.map((v) => (v < skip ? Math.min(0.98, cdf[idx(v)]) : 1));
}

function snow(R) {
  const w1 = pnoise(3, 3, R),
    w2 = pnoise(8, 8, R),
    g1 = pnoise(4, 4, R),
    g2 = pnoise(6, 6, R),
    g3 = pnoise(12, 10, R);
  const r1 = pnoise(8, 4, R),
    r2 = pnoise(16, 8, R),
    r3 = pnoise(32, 16, R),
    r4 = pnoise(64, 32, R),
    d1 = pnoise(5, 12, R),
    d2 = pnoise(10, 24, R),
    l1 = pnoise(32, 32, R),
    l2 = pnoise(64, 64, R);
  const H = new Float32Array(N * N);
  const cut = (q) => {
    const t = Math.min(1, Math.abs(q) * 1.5);
    return (1 - t) * (1 - t) * (1 + t);
  };
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u0 = i / N,
        v0 = j / N,
        u = u0 + 0.04 * w1(u0, v0) + 0.01 * w2(u0, v0),
        v = v0 + 0.02 * w1(v0 + 0.3, u0);
      const a = r1(u, v),
        lean = 0.02 * Math.max(-0.6, Math.min(0.6, a));
      const zone = sm(-0.3, 0.4, g1(u0, v0));
      const z2 = sm(-0.3, 0.4, g2(u0, v0)),
        z3 = sm(-0.3, 0.5, g3(u0, v0));
      const rill =
        cut(a) * 1.1 * (0.15 + 0.85 * zone) +
        cut(r2(u + lean, v)) * 0.7 * (0.15 + 0.85 * z2) +
        cut(r3(u + lean * 1.3 + 0.3, v)) * 0.45 * (0.2 + 0.8 * z3) +
        cut(r4(u - lean, v)) * 0.2 * z2;
      const q = d1(u, v),
        q2 = d2(u + 0.2, v);
      const drift = (Math.tanh(q * 2.5) * 0.5 + Math.tanh(q2 * 2.5) * 0.25) * (1 - 0.6 * zone);
      H[j * N + i] = -rill + drift * 0.8 + (l1(u, v) * 0.1 + l2(u, v) * 0.06) * (0.6 + g3(v0, u0));
    }
  for (let c = 0; c < 500; c++) {
    const x = R() * N,
      y = R() * N;
    if (g3(x / N + 0.4, y / N) < 0.05) continue;
    const r = 2 + R() * R() * 5,
      h = 0.15 + R() * 0.3;
    for (let j = -Math.ceil(r); j <= r; j++)
      for (let i = -Math.ceil(r); i <= r; i++) {
        const d = Math.hypot(i, j * 1.2) / r;
        if (d < 1) H[((Math.floor(y) + j) & M) * N + ((Math.floor(x) + i) & M)] += h * (1 - d * d);
      }
  }
  const S = blurW(H, 1),
    B = blurW(blurW(H, 6), 6),
    E = even(H);
  const K = 5,
    out = new Uint8Array(N * N * 4);
  const st = new Float32Array(N * N).fill(9),
    c1 = pnoise(6, 6, R),
    c2 = pnoise(16, 16, R);
  for (let c = 0; c < 1800; c++) {
    const x = R() * N,
      y = R() * N,
      rank = 0.5 - 0.5 * c1(x / N, y / N) - 0.35 * c2(x / N, y / N) + (R() - 0.5) * 0.8;
    const r = 2 + R() * R() * 4,
      e = 0.8 + R() * 0.9;
    for (let j = -8; j <= 8; j++)
      for (let i = -10; i <= 10; i++) {
        const d = Math.hypot(i / e, j * e) / r + (R() - 0.5) * 0.3;
        if (d > 1) continue;
        const k = ((Math.floor(y) + j) & M) * N + ((Math.floor(x) + i) & M);
        if (rank < st[k]) st[k] = rank;
      }
  }
  const SE = even(st, 9);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        h = S[k];
      const gx = (at(S, i + 1, j) - at(S, i - 1, j)) * K,
        gy = (at(S, i, j + 1) - at(S, i, j - 1)) * K;
      const l = Math.hypot(gx, gy, 1),
        nl = (-gx * 0.9 + 0.42 + gy * 0.1) / l;
      let sh = 0;
      for (let s = 2; s < 28; s += 2) {
        const o = (at(S, i + s, j) - h) * K * 2 - s * 0.6;
        if (o > sh) sh = o;
      }
      const vis = 1 - sm(0, 2.5, sh);
      out[k * 4] = b8(0.5 + (nl - 0.42) * 0.9 - (1 - vis) * 0.15);
      out[k * 4 + 1] = b8(0.5 + (H[k] - B[k]) * 1.5 + (-gx * 0.5 - gy * 0.5) * 0.5);
      out[k * 4 + 2] = b8(E[k]);
      out[k * 4 + 3] = b8(SE[k]);
    }
  return out;
}

function trees(R) {
  const c1 = pnoise(5, 5, R),
    c2 = pnoise(12, 12, R),
    c3 = pnoise(28, 28, R);
  const L = new Float32Array(N * N),
    K = new Float32Array(N * N).fill(9),
    U = new Float32Array(N * N),
    Sh = new Float32Array(N * N).fill(9);
  const T = [];
  for (let t = 0; t < 2400; t++) {
    const x = R() * N,
      y = R() * N,
      u = x / N,
      v = y / N;
    T.push({
      x: x | 0,
      y: y | 0,
      s: c1(u, v) * 0.45 + c2(u, v) * 0.5 + c3(u, v) * 0.4 + (R() - 0.5) * 0.7,
      h: 14 + R() * 16,
      w: 0.2 + R() * 0.1,
      tone: 0.6 + R() * 0.5,
      snow: R(),
    });
  }
  T.slice()
    .sort((a, b) => a.s - b.s)
    .forEach((t, i) => (t.k = i / T.length));
  T.sort((a, b) => a.y - b.y);
  for (const t of T) {
    const h = t.h * (0.75 + 0.35 * (1 - t.k)),
      hw0 = h * t.w,
      tier = 3 + R() * 2;
    for (let j = 0; j < h; j++) {
      const u = j / h,
        ph = (j % tier) / tier;
      const hw = Math.max(0.8, hw0 * Math.pow(1 - u, 0.8) * (1.15 - 0.4 * ph) * (0.85 + 0.3 * R())),
        y = (t.y - j) & M;
      for (let i = -Math.ceil(hw); i <= hw; i++) {
        if (Math.abs(i) > hw) continue;
        const k = y * N + ((t.x + i) & M);
        if (K[k] > 8 || t.k < K[k] + 0.3) {
          const side = 0.5 + (0.5 * i) / hw;
          L[k] = Math.min(1, (0.15 + 0.95 * side) * (0.5 + 0.6 * u) * (0.6 + 0.6 * ph) * t.tone * (0.8 + 0.4 * R()));
          U[k] = Math.min(1, 0.25 + 0.5 * u + 0.35 * ph * t.snow + (R() - 0.5) * 0.25);
        }
        if (t.k < K[k]) K[k] = t.k;
      }
      const len = h * 1.1;
      {
        const q = u,
          cx = t.x - q * len,
          cy = t.y + q * len * 0.25,
          rr = Math.max(1, hw * 0.8);
        for (let b = -Math.ceil(rr); b <= rr; b++) {
          const k = ((Math.round(cy) + b) & M) * N + (Math.round(cx) & M);
          if (t.k < Sh[k]) Sh[k] = t.k;
          const k2 = ((Math.round(cy) + b) & M) * N + ((Math.round(cx) - 1) & M);
          if (t.k < Sh[k2]) Sh[k2] = t.k;
        }
      }
    }
  }
  const W = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++) W[k] = K[k] < 8 ? 1 : 0;
  const Lb = blurW(L, 6),
    Wb = blurW(W, 6),
    Ub = blurW(U, 6),
    K2 = even(K, 8),
    S2 = even(Sh, 8),
    out = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) {
    const on = W[k] > 0,
      w = Math.max(Wb[k], 0.05);
    out[k * 4] = b8(on ? L[k] : Lb[k] / w);
    out[k * 4 + 1] = b8(K2[k]);
    out[k * 4 + 2] = b8(on ? U[k] : Ub[k] / w);
    out[k * 4 + 3] = b8(S2[k]);
  }
  return out;
}

function lit(H, K, reach = 28, fall = 0.6) {
  const S = blurW(H, 1),
    B = blurW(blurW(H, 8), 8),
    E = even(H),
    o = { r: new Float32Array(N * N), g: new Float32Array(N * N), b: E };
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        h = S[k];
      const gx = (at(S, i + 1, j) - at(S, i - 1, j)) * K,
        gy = (at(S, i, j + 1) - at(S, i, j - 1)) * K;
      const l = Math.hypot(gx, gy, 1),
        nl = (-gx * 0.85 + 0.45 - gy * 0.25) / l;
      let sh = 0;
      for (let s = 2; s < reach; s += 2) {
        const q = (at(S, i + s, j) - h) * K * 2 - s * fall;
        if (q > sh) sh = q;
      }
      o.r[k] = 0.5 + (nl - 0.45) * 0.9 - (1 - sm(0, 2.5, sh)) * 0.18;
      o.g[k] = 0.5 + (H[k] - B[k]) * 1.2 + (-gx * 0.4 - gy * 0.7) * 0.5;
    }
  return o;
}

const norm = (A, sd) => {
  let m = 0,
    q = 0;
  for (const v of A) {
    m += v;
    q += v * v;
  }
  m /= A.length;
  const s = sd / Math.sqrt(Math.max(q / A.length - m * m, 1e-8));
  return A.map((v) => 0.5 + 0.5 * Math.tanh((v - m) * s * 2));
};
const pack = (r, g, b, a) => {
  const out = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) {
    out[k * 4] = b8(r[k]);
    out[k * 4 + 1] = b8(g[k]);
    out[k * 4 + 2] = b8(b[k]);
    out[k * 4 + 3] = b8(a[k]);
  }
  return out;
};

function slide(R) {
  const w1 = pnoise(3, 3, R),
    f1 = pnoise(8, 3, R),
    f2 = pnoise(16, 5, R),
    f3 = pnoise(32, 10, R),
    f4 = pnoise(64, 20, R),
    g1 = pnoise(6, 5, R),
    g2 = pnoise(10, 8, R);
  const H = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u0 = i / N,
        v0 = j / N,
        u = u0 + 0.05 * w1(u0, v0) + 0.01 * g2(u0, v0);
      const a = sm(-0.5, 0.3, g1(u0, v0)),
        b = sm(-0.5, 0.3, g2(u0, v0));
      H[j * N + i] =
        Math.tanh(f1(u, v0) * 2) * 0.5 * (0.4 + 0.6 * a) +
        f2(u + 0.3, v0) * 0.45 * (0.3 + 0.7 * b) +
        f3(u, v0 + 0.2) * 0.3 * (0.4 + 0.6 * a) +
        f4(u + 0.1, v0) * 0.15;
    }
  const A = lit(H, 4, 20, 0.8);
  const D = new Float32Array(N * N),
    l1 = pnoise(5, 10, R),
    l2 = pnoise(10, 20, R);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u = i / N,
        v = j / N;
      D[j * N + i] = Math.tanh(l1(u, v) * 2.5) * 0.6 + l2(u, v) * 0.4;
    }
  for (let c = 0; c < 1400; c++) {
    const x = R() * N,
      y = R() * N;
    if (g1(x / N, y / N) + (R() - 0.5) < -0.35) continue;
    const r = 4 + R() * R() * 10,
      h = (0.2 + R() * 0.4) * (0.5 + r / 10),
      e = 0.7 + R() * 0.7,
      m = Math.ceil(r * 1.5);
    for (let j = -m; j <= m; j++)
      for (let i = -m; i <= m; i++) {
        const d = Math.hypot(i / e, j * e) / r;
        if (d < 1) {
          const k = ((Math.floor(y) + j) & M) * N + ((Math.floor(x) + i) & M);
          D[k] += h * Math.sqrt(1 - d * d) * 0.8;
        }
      }
  }
  const B = lit(D, 4, 20, 0.8);
  return pack(norm(A.r, 0.2), norm(A.g, 0.2), norm(B.r, 0.2), norm(B.g, 0.2));
}

function ribs(R) {
  const w1 = pnoise(4, 3, R),
    w2 = pnoise(10, 8, R),
    r1 = pnoise(7, 3, R),
    r2 = pnoise(14, 6, R),
    r3 = pnoise(28, 12, R),
    r4 = pnoise(56, 28, R),
    s1 = pnoise(6, 16, R),
    s2 = pnoise(16, 40, R),
    g1 = pnoise(5, 5, R),
    g2 = pnoise(12, 10, R);
  const H = new Float32Array(N * N),
    Q = new Float32Array(N * N);
  const ridge = (q) => 1 - Math.min(1, Math.abs(q) * 1.6);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u0 = i / N,
        v0 = j / N,
        u = u0 + 0.05 * w1(u0, v0) + 0.012 * w2(u0, v0),
        v = v0 + 0.02 * w1(v0, u0 + 0.5);
      const a = ridge(r1(u, v)),
        b = ridge(r2(u + 0.2, v)),
        c = ridge(r3(u, v + 0.4)),
        d = ridge(r4(u + 0.6, v));
      const ledge = Math.tanh(s1(u, v + 0.03 * a) * 3) * 0.3 + s2(u, v) * 0.15;
      const h = a * a * 1.2 + b * b * 0.7 * (0.4 + a) + c * c * 0.4 + d * 0.18;
      H[j * N + i] = h + ledge * (0.3 + a);
      Q[j * N + i] = h + ledge * 0.8 + g1(u0, v0) * 0.5 + g2(u0, v0) * 0.35;
    }
  const A = lit(H, 5, 30, 0.6);
  return pack(norm(A.r, 0.22), norm(A.g, 0.2), A.b, even(Q));
}

export function makeValeDetail() {
  const R = rng(911);
  return { n: N, layers: [snow(R), trees(R), slide(R), ribs(R), moundLayer()] };
}
