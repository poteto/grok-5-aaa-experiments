const N = 512;
function rng(s) {
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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
function blurW(a, n, r) {
  const t = new Float32Array(n * n),
    o = new Float32Array(n * n),
    m = n - 1,
    w = 1 / (2 * r + 1);
  for (let j = 0; j < n; j++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += a[j * n + (i & m)];
    for (let i = 0; i < n; i++) {
      t[j * n + i] = s * w;
      s += a[j * n + ((i + r + 1) & m)] - a[j * n + ((i - r) & m)];
    }
  }
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += t[(j & m) * n + i];
    for (let j = 0; j < n; j++) {
      o[j * n + i] = s * w;
      s += t[((j + r + 1) & m) * n + i] - t[((j - r) & m) * n + i];
    }
  }
  return o;
}
const b8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
function norm(a) {
  let lo = 1e9,
    hi = -1e9;
  for (const v of a) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) / (hi - lo);
  return a;
}

function relief(R) {
  const oct = [4, 8, 16, 32, 64].map((p) => pnoise(p, p, R)),
    w1 = pnoise(4, 4, R),
    w2 = pnoise(4, 4, R);
  const H = new Float32Array(N * N);
  const C = 12,
    pts = Array.from({ length: C * C }, () => [R(), R(), R(), R() - 0.5, R() - 0.5]);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      let u = i / N,
        v = j / N;
      const du = w1(u, v) * 0.06,
        dv = w2(u, v) * 0.06;
      u += du;
      v += dv;
      let s = 0,
        a = 0.5,
        w = 1;
      for (let o = 0; o < 5; o++) {
        let q = 1 - Math.abs(oct[o](u, v) * 1.4);
        q = q < 0 ? 0 : q * q;
        s += q * a * w;
        w = Math.min(1, q * 1.8 + 0.2);
        a *= 0.5;
      }
      const cx = u * C,
        cy = v * C,
        ci = Math.floor(cx),
        cj = Math.floor(cy);
      let d1 = 9,
        d2 = 9,
        best = null,
        bx = 0,
        by = 0;
      for (let y = -1; y <= 1; y++)
        for (let x = -1; x <= 1; x++) {
          const P = pts[((((cj + y) % C) + C) % C) * C + ((((ci + x) % C) + C) % C)],
            ex = cx - (ci + x + P[0]),
            ey = cy - (cj + y + P[1]),
            d = Math.sqrt(ex * ex + ey * ey);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            best = P;
            bx = ex;
            by = ey;
          } else if (d < d2) d2 = d;
        }
      const crack = Math.min(1, (d2 - d1) * 6);
      H[j * N + i] = s + 0.1 * (best[2] + best[3] * bx + best[4] * by) - 0.04 * (1 - crack);
    }
  norm(H);
  const B = blurW(blurW(H, N, 6), N, 6),
    S = blurW(H, N, 1),
    out = new Uint8Array(N * N * 4),
    m = N - 1;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        gx = (S[j * N + ((i + 1) & m)] - S[j * N + ((i - 1) & m)]) * 14,
        gy = (S[((j + 1) & m) * N + i] - S[((j - 1) & m) * N + i]) * 14;
      out[k * 4] = b8(0.5 + gx * 0.5);
      out[k * 4 + 1] = b8(0.5 + gy * 0.5);
      out[k * 4 + 2] = b8(H[k]);
      out[k * 4 + 3] = b8(0.5 + (H[k] - B[k]) * 4);
    }
  return out;
}

function streaks(R) {
  const s1 = pnoise(24, 3, R),
    s2 = pnoise(48, 6, R),
    s3 = pnoise(96, 12, R),
    l1 = pnoise(6, 32, R),
    l2 = pnoise(12, 64, R),
    f = pnoise(64, 64, R),
    f2 = pnoise(128, 128, R),
    br = pnoise(4, 4, R),
    br2 = pnoise(8, 8, R),
    w = pnoise(6, 6, R);
  const out = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u = i / N,
        v = j / N,
        k = (j * N + i) * 4,
        q = w(u, v) * 0.03;
      const st =
        (1 - Math.abs(s1(u + q, v))) * 0.55 + (1 - Math.abs(s2(u + q, v))) * 0.3 + (1 - Math.abs(s3(u, v))) * 0.15;
      out[k] = b8((st - 0.45) * 2.2);
      out[k + 1] = b8(0.5 + (l1(u, v + q) * 0.7 + l2(u, v + q) * 0.4) * 0.9);
      out[k + 2] = b8(0.5 + (f(u, v) * 0.65 + f2(u, v) * 0.45) * 0.9);
      out[k + 3] = b8(0.5 + (br(u, v) * 0.7 + br2(u, v) * 0.4) * 0.9);
    }
  return out;
}

function crowns(R, sun) {
  const H = new Float32Array(N * N),
    K = new Float32Array(N * N).fill(1),
    m = N - 1,
    clump = pnoise(6, 6, R),
    clump2 = pnoise(16, 16, R);
  const cnt = 2600;
  for (let c = 0; c < cnt; c++) {
    const x = R() * N,
      y = R() * N,
      r = 5 + R() * 6,
      h = 0.5 + R() * 0.5;
    const rank = Math.min(
      0.98,
      Math.max(0.02, 0.5 + clump(x / N, y / N) * 0.45 + clump2(x / N, y / N) * 0.3 + (R() - 0.5) * 0.7),
    );
    const ph = R() * 6;
    for (let j = -Math.ceil(r); j <= r; j++)
      for (let i = -Math.ceil(r); i <= r; i++) {
        const a = Math.atan2(j, i),
          rr = r * (0.85 + 0.15 * Math.sin(a * 5 + ph)),
          d = Math.hypot(i, j) / rr;
        if (d >= 1) continue;
        const k = ((Math.floor(y) + j) & m) * N + ((Math.floor(x) + i) & m),
          v = h * Math.pow(1 - d * d, 0.6) * (0.85 + 0.3 * R());
        if (v > H[k]) {
          H[k] = v;
          K[k] = rank;
        }
      }
  }
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    ux = sun[0] / hl,
    uz = sun[2] / hl;
  const S = blurW(H, N, 1),
    out = new Uint8Array(N * N * 4),
    at = (x, y) => S[(Math.round(y) & m) * N + (Math.round(x) & m)];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        h = S[k];
      const gx = (at(i + 2, j) - at(i - 2, j)) * 6,
        gy = (at(i, j + 2) - at(i, j - 2)) * 6,
        l = Math.hypot(gx, 1, gy);
      const nl = Math.max(0, (-gx * ux + 0.45 - gy * uz) / l);
      let sh = 0;
      for (let s = 2; s < 40; s += 3) {
        const o = at(i + ux * s, j + uz * s) - h - s * 0.018;
        if (o > sh) sh = o;
      }
      const vis = Math.max(0, 1 - sh * 5);
      out[k * 4] = b8(nl * vis * 1.3);
      out[k * 4 + 1] = b8(h);
      out[k * 4 + 2] = b8(K[k]);
      out[k * 4 + 3] = b8(vis);
    }
  return out;
}

function stems(R, sun) {
  const out = new Float32Array(N * N * 4),
    m = N - 1,
    clump = pnoise(8, 6, R),
    clump2 = pnoise(24, 12, R);
  for (let i = 0; i < N * N; i++) out[i * 4 + 2] = 1;
  const side = 1;
  for (let c = 0; c < 4400; c++) {
    const x = R() * N,
      y = R() * N,
      h = 20 + R() * 12,
      w = h * (0.12 + R() * 0.07);
    const cl = clump(x / N, y / N) * 0.6 + clump2(x / N, y / N) * 0.4;
    const rank = Math.min(0.98, Math.max(0.02, 0.5 + cl * 0.5 + (R() - 0.5) * 0.75)),
      tone = 0.6 + R() * 0.4;
    for (let j = 0; j < h; j++) {
      const t = j / h,
        hw = Math.max(0.6, w * Math.pow(t, 0.8) * (0.8 + 0.4 * R()));
      for (let i = -Math.ceil(hw); i <= hw; i++) {
        const cov = Math.max(0, Math.min(1, hw - Math.abs(i) + 0.5));
        if (cov <= 0) continue;
        const k = (((Math.floor(y) + j) & m) * N + ((Math.floor(x) + i) & m)) * 4;
        if (cov * tone > out[k + 1] * 0.8) {
          out[k] = Math.max(0, Math.min(1, 0.5 + (0.5 * side * i) / hw)) * (1 - 0.5 * t) * tone;
          out[k + 1] = Math.max(out[k + 1], cov * (0.7 + 0.3 * tone));
          out[k + 2] = Math.min(out[k + 2], rank);
        }
      }
    }
  }
  const B = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = (j * N + i) * 4;
      B[k] = b8(out[k]);
      B[k + 1] = b8(out[k + 1]);
      B[k + 2] = b8(out[k + 2]);
      B[k + 3] = b8(0.5 + clump(i / N, j / N));
    }
  return B;
}

function ribs(R) {
  const H = new Float32Array(N * N),
    m = N - 1;
  const w1 = pnoise(4, 3, R),
    w2 = pnoise(8, 6, R),
    gate = pnoise(6, 5, R),
    gate2 = pnoise(12, 8, R),
    gate3 = pnoise(24, 12, R);
  const o1 = pnoise(8, 4, R),
    o2 = pnoise(16, 8, R),
    o3 = pnoise(32, 16, R),
    o4 = pnoise(64, 32, R),
    bed = pnoise(8, 40, R),
    bed2 = pnoise(16, 80, R),
    fr = pnoise(64, 64, R);
  const knife = (q) => {
    const t = 1 - Math.min(1, Math.abs(q) * 1.5);
    return t * t * (1.6 - 0.6 * t);
  };
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u0 = i / N,
        v = j / N,
        u = u0 + 0.04 * w1(u0, v) + 0.012 * w2(u0, v);
      const g1 = o1(u, v),
        a1 = knife(g1);
      const lean = 0.02 * g1;
      const a2 = knife(o2(u + lean + 0.25 * v, v)) * (0.4 + 0.8 * (0.5 + gate2(u0, v)));
      const a3 = knife(o3(u + lean * 1.3 - 0.25 * v + 0.31, v + 0.2)) * (0.4 + 0.8 * (0.5 + gate3(u0, v)));
      const a4 = knife(o4(u + 0.7, v + 0.4));
      const b = bed(u0, v + 0.125 * u0 + 0.01 * w2(v, u0)) * 0.6 + bed2(u0, v + 0.125 * u0) * 0.4;
      H[j * N + i] =
        a1 * 0.5 * (0.7 + 0.5 * gate(u0, v)) + a2 * 0.32 + a3 * 0.2 + a4 * 0.1 + 0.16 * b + 0.05 * fr(u0, v);
    }
  norm(H);
  const B = blurW(blurW(H, N, 8), N, 8),
    S = blurW(H, N, 1),
    out = new Uint8Array(N * N * 4);
  const hist = new Uint32Array(1024);
  for (let k = 0; k < N * N; k++) hist[Math.min(1023, (H[k] * 1023) | 0)]++;
  const cdf = new Float32Array(1024);
  let acc = 0;
  for (let q = 0; q < 1024; q++) {
    cdf[q] = (acc + hist[q] / 2) / (N * N);
    acc += hist[q];
  }
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        gx = (S[j * N + ((i + 2) & m)] - S[j * N + ((i - 2) & m)]) * 7,
        gy = (S[((j + 2) & m) * N + i] - S[((j - 2) & m) * N + i]) * 7;
      out[k * 4] = b8(0.5 + gx * 0.5);
      out[k * 4 + 1] = b8(0.5 + gy * 0.5);
      out[k * 4 + 2] = b8(cdf[Math.min(1023, (H[k] * 1023) | 0)]);
      out[k * 4 + 3] = b8(0.5 + (H[k] - B[k]) * 3);
    }
  return out;
}

function conifers(R) {
  const m = N - 1,
    c1 = pnoise(8, 5, R),
    c2 = pnoise(20, 10, R),
    c3 = pnoise(40, 16, R);
  const L = new Float32Array(N * N),
    K = new Float32Array(N * N).fill(2),
    U = new Float32Array(N * N),
    Sh = new Float32Array(N * N).fill(2);
  const T = [];
  for (let t = 0; t < 3600; t++) {
    const x = (R() * N) | 0,
      y = (R() * N) | 0,
      u = x / N,
      v = y / N;
    T.push({
      x,
      y,
      s: c1(u, v) * 0.25 + c2(u, v) * 0.35 + c3(u, v) * 0.4 + (R() - 0.5) * 0.9,
      h: 26 + R() * 12,
      w: 0.17 + R() * 0.07,
      tone: 0.75 + R() * 0.4,
      z: R(),
    });
  }
  T.slice()
    .sort((a, b) => b.s - a.s)
    .forEach((t, i) => (t.k = (i + 0.5) / T.length));
  T.sort((a, b) => a.y - b.y);
  for (const t of T) {
    const h = t.h * (1 - 0.25 * Math.max(0, 1 - t.k / 0.3)),
      hw0 = h * t.w,
      ph = R() * 6;
    for (let j = 0; j < h; j++) {
      const u = j / h;
      const hw = Math.max(0.7, hw0 * Math.pow(1 - u, 0.85) * (0.85 + 0.2 * Math.sin(u * 22 + ph) + 0.15 * R())),
        y = (t.y - j) & m;
      for (let i = -Math.ceil(hw); i <= hw; i++) {
        if (Math.abs(i) > hw) continue;
        const k = y * N + ((t.x + i) & m);
        if (K[k] > 1 || t.k < K[k] + 0.25) {
          L[k] = Math.min(1, Math.max(0, (0.45 + (0.55 * i) / hw) * (0.55 + 0.6 * u))) * t.tone;
          U[k] = Math.min(1, u * 0.8 + 0.2 * t.z);
        }
        if (t.k < K[k]) K[k] = t.k;
      }
      for (let i = 0; i < hw0 * 2.4 * (1 - u * 0.6); i++) {
        const k = ((t.y - ((j * 0.35) | 0)) & m) * N + ((t.x - i - ((j * 0.5) | 0)) & m);
        if (t.k < Sh[k]) Sh[k] = t.k;
      }
    }
  }
  const W = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++) W[k] = K[k] <= 1 ? 1 : 0;
  const Lb = blurW(L, N, 6),
    Wb = blurW(W, N, 6),
    Ub = blurW(U, N, 6),
    out = new Uint8Array(N * N * 4);
  const even = (A) => {
    const Q = 4096,
      hist = new Uint32Array(Q),
      cdf = new Float32Array(Q);
    for (let k = 0; k < N * N; k++) if (A[k] <= 1) hist[(A[k] * (Q - 1)) | 0]++;
    let acc = 0;
    for (let q = 0; q < Q; q++) {
      cdf[q] = (acc + hist[q] / 2) / (N * N);
      acc += hist[q];
    }
    const o = new Float32Array(N * N);
    for (let k = 0; k < N * N; k++) o[k] = A[k] <= 1 ? Math.min(0.97, cdf[(A[k] * (Q - 1)) | 0]) : 1;
    return o;
  };
  const K2 = even(K),
    S2 = even(Sh);
  for (let k = 0; k < N * N; k++) {
    const on = W[k] > 0,
      w = Math.max(Wb[k], 0.05);
    out[k * 4] = b8((on ? L[k] : Lb[k] / w) * 0.8);
    out[k * 4 + 1] = b8(K2[k]);
    out[k * 4 + 2] = b8(on ? U[k] : Ub[k] / w);
    out[k * 4 + 3] = b8(S2[k]);
  }
  return out;
}

export function makeDetail(sun, more) {
  const R = rng(77),
    layers = [relief(R), streaks(R), crowns(R, sun), stems(R)];
  if (more) layers.push(ribs(R), conifers(R));
  return { n: N, layers };
}

export function tileMaps(H, n, st, sun, outside) {
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    ux = sun[0] / hl,
    uz = sun[2] / hl,
    rise = sun[1] / hl;
  const C = new Float32Array(n * n),
    Dd = new Float32Array(n * n);
  const major = Math.abs(ux) > Math.abs(uz),
    mu = major ? ux : uz,
    nu = major ? uz : ux;
  const dir = mu > 0 ? -1 : 1,
    slope = nu / Math.abs(mu),
    len = st * Math.hypot(1, slope),
    drop = len * rise;
  const idx = major ? (a, b) => b * n + a : (a, b) => a * n + b;
  for (let s = 0; s < n; s++) {
    const a = dir > 0 ? s : n - 1 - s,
      pa = a - dir;
    for (let b = 0; b < n; b++) {
      const k = idx(a, b);
      if (s === 0) {
        C[k] = outside ? outside(k) : -1e4;
        Dd[k] = 500;
        continue;
      }
      const fb = b + slope;
      if (fb < 0 || fb > n - 1) {
        C[k] = outside ? outside(k) : -1e4;
        Dd[k] = 500;
        continue;
      }
      const b0 = Math.min(n - 2, fb | 0),
        t = fb - b0,
        k0 = idx(pa, b0),
        k1 = idx(pa, b0 + 1);
      const c0 = Math.max(C[k0], H[k0]),
        c1 = Math.max(C[k1], H[k1]);
      C[k] = c0 + (c1 - c0) * t - drop;
      const kk = t < 0.5 ? k0 : k1;
      Dd[k] = (H[kk] >= C[kk] ? 0 : Dd[kk]) + len;
    }
  }
  const q = 8,
    m = n / q,
    lo = new Float32Array(m * m);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) lo[(j >> 3) * m + (i >> 3)] += H[j * n + i] / 64;
  const bl = blurW(blurW(lo, m, 4), m, 4);
  const A = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        i0 = i > 0 ? k - 1 : k,
        i1 = i < n - 1 ? k + 1 : k,
        j0 = j > 0 ? k - n : k,
        j1 = j < n - 1 ? k + n : k;
      const gx = (H[i1] - H[i0]) / ((i1 - i0) * st),
        gz = (H[j1] - H[j0]) / (((j1 - j0) / n) * st);
      const pen = Math.max(1.5, Dd[k] * 0.006);
      let v = ((H[k] + 1.0 - C[k]) / pen) * 0.5 + 0.5;
      v = v < 0 ? 0 : v > 1 ? 1 : v;
      const fx = Math.min(m - 1.001, Math.max(0, i / q - 0.5)),
        fz = Math.min(m - 1.001, Math.max(0, j / q - 0.5)),
        p = fx | 0,
        r = fz | 0,
        u = fx - p,
        w = fz - r,
        o = r * m + p;
      const avg = (bl[o] * (1 - u) + bl[o + 1] * u) * (1 - w) + (bl[o + m] * (1 - u) + bl[o + m + 1] * u) * w;
      const enc = (g) => 0.5 + 0.5 * Math.sign(g) * Math.sqrt(Math.min(1, Math.abs(g) / 3));
      A[k * 4] = b8(enc(gx));
      A[k * 4 + 1] = b8(enc(gz));
      A[k * 4 + 2] = b8(v * v * (3 - 2 * v));
      A[k * 4 + 3] = b8(1 + Math.min(0, (H[k] - avg) / 250));
    }
  return A;
}
