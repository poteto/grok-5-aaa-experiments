export function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (lo, hi) => lo + (hi - lo) * f();
  f.g = (s = 1) => {
    const v = Math.sqrt(-2 * Math.log(f() + 1e-9)) * Math.cos(6.2832 * f());
    return Math.max(-2.5, Math.min(2.5, v)) * s;
  };
  f.dir = () => {
    const z = f() * 2 - 1,
      a = f() * 6.2832,
      r = Math.sqrt(1 - z * z);
    return [r * Math.cos(a), z, r * Math.sin(a)];
  };
  return f;
}

export function noiseTexture(N = 256, seed = 77) {
  const R = rng(seed);
  const lat = (p) => {
    const g = Float32Array.from({ length: p * p }, () => R());
    return (x, y) => {
      const fx = x * p,
        fy = y * p,
        i = Math.floor(fx),
        j = Math.floor(fy);
      let u = fx - i,
        v = fy - j;
      u = u * u * (3 - 2 * u);
      v = v * v * (3 - 2 * v);
      const i0 = ((i % p) + p) % p,
        i1 = (i0 + 1) % p,
        j0 = (((j % p) + p) % p) * p,
        j1 = ((j0 / p + 1) % p) * p;
      return (g[j0 + i0] * (1 - u) + g[j0 + i1] * u) * (1 - v) + (g[j1 + i0] * (1 - u) + g[j1 + i1] * u) * v;
    };
  };
  const cell = (p) => {
    const P = Float32Array.from({ length: p * p * 3 }, () => R());
    return (x, y) => {
      const fx = x * p,
        fy = y * p,
        i = Math.floor(fx),
        j = Math.floor(fy);
      let m = 0;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const k = (((((j + b) % p) + p) % p) * p + ((((i + a) % p) + p) % p)) * 3;
          const dx = i + a + P[k] - fx,
            dy = j + b + P[k + 1] - fy,
            r = 0.55 + 0.5 * P[k + 2];
          const d = 1 - (dx * dx + dy * dy) / (r * r);
          if (d > 0) m = Math.max(m, Math.sqrt(d) * (0.6 + 0.4 * P[k + 2]));
        }
      return m;
    };
  };
  const fbm = (ps, g = 0.55) => {
    const L = ps.map(lat);
    return (x, y) => {
      let s = 0,
        a = 1;
      for (const l of L) {
        s += a * l(x, y);
        a *= g;
      }
      return s;
    };
  };
  const c1 = cell(8),
    c2 = cell(16),
    c3 = cell(32),
    w1 = fbm([4, 8]),
    w2 = fbm([4, 8]),
    fb = fbm([4, 8, 16, 32, 64], 0.6),
    ff = fbm([16, 32, 64, 128], 0.7),
    fbr = fbm([3, 6, 12, 24], 0.5),
    cb = cell(6),
    cb2 = cell(12);
  const C = [0, 1, 2, 3].map(() => new Float32Array(N * N));
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N,
        v = y / N,
        i = y * N + x,
        a = (w1(u, v) - 0.75) * 0.35,
        b = (w2(u, v) - 0.75) * 0.35;
      C[0][i] = 0.45 * c1(u + a * 0.2, v) + 0.35 * c2(u, v + b * 0.2) + 0.2 * c3(u, v) + 0.25 * ff(u, v);
      C[1][i] = fb(u + a, v + b) + 0.35 * cb(u + a, v + b) + 0.2 * cb2(u + a, v + b);
      C[2][i] = ff(u + 0.37, v + 0.11) + 0.5 * c3(u + 0.5, v + 0.2);
      C[3][i] = fbr(u + b * 0.6, v + a * 0.6);
    }
  const out = new Uint8Array(N * N * 4);
  C.forEach((c, ch) => {
    const s = Float32Array.from(c).sort(),
      lo = s[(s.length * 0.01) | 0],
      hi = s[(s.length * 0.99) | 0];
    for (let i = 0; i < c.length; i++)
      out[4 * i + ch] = Math.max(0, Math.min(255, Math.round(((c[i] - lo) / (hi - lo)) * 255)));
  });
  return out;
}

export function noise3(N = 64, seed = 5) {
  const R = rng(seed),
    V = N * N * N;
  const lat = (p) => {
    const g = Float32Array.from({ length: p * p * p }, R);
    return (x, y, z) => {
      const fx = x * p,
        fy = y * p,
        fz = z * p,
        i = Math.floor(fx),
        j = Math.floor(fy),
        k = Math.floor(fz);
      let u = fx - i,
        v = fy - j,
        w = fz - k;
      u = u * u * (3 - 2 * u);
      v = v * v * (3 - 2 * v);
      w = w * w * (3 - 2 * w);
      const i0 = i % p,
        i1 = (i + 1) % p,
        j0 = (j % p) * p,
        j1 = ((j + 1) % p) * p,
        k0 = (k % p) * p * p,
        k1 = ((k + 1) % p) * p * p;
      const a = g[k0 + j0 + i0] + (g[k0 + j0 + i1] - g[k0 + j0 + i0]) * u,
        b = g[k0 + j1 + i0] + (g[k0 + j1 + i1] - g[k0 + j1 + i0]) * u,
        c = g[k1 + j0 + i0] + (g[k1 + j0 + i1] - g[k1 + j0 + i0]) * u,
        d = g[k1 + j1 + i0] + (g[k1 + j1 + i1] - g[k1 + j1 + i0]) * u;
      const e = a + (b - a) * v,
        f = c + (d - c) * v;
      return e + (f - e) * w;
    };
  };
  const cell = (p) => {
    const P = Float32Array.from({ length: p * p * p * 3 }, R);
    return (x, y, z) => {
      const fx = x * p,
        fy = y * p,
        fz = z * p,
        i = Math.floor(fx),
        j = Math.floor(fy),
        k = Math.floor(fz);
      let m = 9;
      for (let c = -1; c <= 1; c++)
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const q = ((((k + c + p) % p) * p + ((j + b + p) % p)) * p + ((i + a + p) % p)) * 3,
              dx = i + a + P[q] - fx,
              dy = j + b + P[q + 1] - fy,
              dz = k + c + P[q + 2] - fz,
              d = dx * dx + dy * dy + dz * dz;
            if (d < m) m = d;
          }
      return 1 - Math.min(1, Math.sqrt(m));
    };
  };
  const c4 = cell(4),
    c8 = cell(8),
    c16 = cell(16),
    l4 = lat(4),
    l8 = lat(8),
    l16 = lat(16),
    l32 = lat(32),
    w1 = lat(4),
    w2 = lat(8),
    w3 = lat(4),
    w4 = lat(8);
  const C = [0, 1, 2, 3].map(() => new Float32Array(V));
  for (let z = 0, o = 0; z < N; z++)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++, o++) {
        const u = x / N,
          v = y / N,
          w = z / N,
          f = 0.55 * l4(u, v, w) + 0.3 * l8(u, v, w) + 0.15 * l16(u, v, w),
          a8 = c8(u, v, w),
          a16 = c16(u, v, w);
        C[0][o] = 0.45 * f + 0.35 * c4(u, v, w) + 0.2 * a8;
        C[1][o] = 0.5 * a8 + 0.3 * a16 + 0.2 * l32(u, v, w);
        C[2][o] = 0.7 * w1(u, v, w) + 0.3 * w2(u, v, w);
        C[3][o] = 0.7 * w3(u, v, w) + 0.3 * w4(u, v, w);
      }
  const out = new Uint8Array(V * 4);
  C.forEach((c, ch) => {
    let m = 0,
      s = 0;
    for (const q of c) m += q;
    m /= V;
    for (const q of c) s += (q - m) ** 2;
    const k = 0.2 / Math.sqrt(s / V);
    for (let i = 0; i < V; i++) out[4 * i + ch] = Math.max(0, Math.min(255, Math.round((0.5 + (c[i] - m) * k) * 255)));
  });
  return out;
}
