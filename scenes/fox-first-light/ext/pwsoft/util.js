export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const rng = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export function noise(seed, per = 0) {
  const R = rng(seed),
    G = new Float32Array(512),
    P = new Uint8Array(512);
  for (let i = 0; i < 256; i++) {
    const a = R() * 6.2832;
    G[i * 2] = Math.cos(a);
    G[i * 2 + 1] = Math.sin(a);
    P[i] = i;
  }
  for (let i = 255; i > 0; i--) {
    const j = (R() * (i + 1)) | 0,
      t = P[i];
    P[i] = P[j];
    P[j] = t;
  }
  for (let i = 0; i < 256; i++) P[i + 256] = P[i];
  const w = per ? (i) => ((i % per) + per) % per : (i) => i & 255;
  return (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j;
    const a = w(i),
      b = w(i + 1),
      c = w(j),
      d = w(j + 1);
    let k = P[(P[a] + c) & 255] * 2;
    const n00 = G[k] * u + G[k + 1] * v;
    k = P[(P[b] + c) & 255] * 2;
    const n10 = G[k] * (u - 1) + G[k + 1] * v;
    k = P[(P[a] + d) & 255] * 2;
    const n01 = G[k] * u + G[k + 1] * (v - 1);
    k = P[(P[b] + d) & 255] * 2;
    const n11 = G[k] * (u - 1) + G[k + 1] * (v - 1);
    const s = u * u * u * (u * (u * 6 - 15) + 10),
      t = v * v * v * (v * (v * 6 - 15) + 10);
    const p = n00 + (n10 - n00) * s,
      q = n01 + (n11 - n01) * s;
    return (p + (q - p) * t) * 1.6;
  };
}

export function blur(A, n, r, it = 2, wrap = false) {
  r = Math.max(1, Math.round(r));
  const a = Float32Array.from(A),
    t = new Float32Array(n * n),
    inv = 1 / (2 * r + 1);
  const cl = wrap ? (i) => i & (n - 1) : (i) => (i < 0 ? 0 : i >= n ? n - 1 : i);
  const I0 = new Int32Array(n),
    I1 = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    I0[i] = cl(i + r + 1);
    I1[i] = cl(i - r);
  }
  for (let k = 0; k < it; k++) {
    for (let j = 0; j < n; j++) {
      const q = j * n;
      let s = 0;
      for (let i = -r; i <= r; i++) s += a[q + cl(i)];
      for (let i = 0; i < n; i++) {
        t[q + i] = s * inv;
        s += a[q + I0[i]] - a[q + I1[i]];
      }
    }
    const acc = new Float32Array(n);
    for (let j = -r; j <= r; j++) {
      const q = cl(j) * n;
      for (let i = 0; i < n; i++) acc[i] += t[q + i];
    }
    for (let j = 0; j < n; j++) {
      const q = j * n,
        p0 = I0[j] * n,
        p1 = I1[j] * n;
      for (let i = 0; i < n; i++) {
        a[q + i] = acc[i] * inv;
        acc[i] += t[p0 + i] - t[p1 + i];
      }
    }
  }
  return a;
}

export const look = (A, n, fx, fz) => {
  fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
  fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    q = j * n + i;
  return (A[q] * (1 - u) + A[q + 1] * u) * (1 - v) + (A[q + n] * (1 - u) + A[q + n + 1] * u) * v;
};
