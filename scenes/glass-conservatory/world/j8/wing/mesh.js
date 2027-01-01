const CH = [
  ['position', 3],
  ['normal', 3],
  ['uv', 2],
  ['color', 4],
  ['wind', 4],
  ['extra', 4],
];

export function coverOf(g) {
  const N = 64,
    x0 = -0.1,
    y0 = -1.05,
    s = N / 1.3,
    G = [new Float32Array(N * N), new Float32Array(N * N)],
    C = [new Float32Array(N * N), new Float32Array(N * N)];
  const E = g.extra,
    c = g.color;
  for (let i = 0; i < E.length / 4; i++) {
    const k = E[i * 4];
    if (k > 1) break;
    if (E[i * 4 + 1] < 0) continue;
    const a = Math.floor((E[i * 4 + 2] - x0) * s),
      b = Math.floor((E[i * 4 + 3] - y0) * s);
    if (a < 0 || b < 0 || a >= N || b >= N) continue;
    G[k][b * N + a] += Math.max(c[i * 4], c[i * 4 + 1] * 0.7);
    C[k][b * N + a]++;
  }
  const O = G.map((A, k) => {
    const o = new Float32Array(N * N);
    for (let b = 0; b < N; b++)
      for (let a = 0; a < N; a++) {
        let t = 0,
          n = 0;
        for (let v = -2; v <= 2; v++)
          for (let u = -2; u <= 2; u++) {
            const p = a + u,
              q = b + v;
            if (p >= 0 && q >= 0 && p < N && q < N) {
              t += A[q * N + p];
              n += C[k][q * N + p];
            }
          }
        o[b * N + a] = n ? t / n : 0;
      }
    return o;
  });
  return (k, x, y) => {
    const fx = Math.min(N - 1.001, Math.max(0, (x - x0) * s - 0.5)),
      fy = Math.min(N - 1.001, Math.max(0, (y - y0) * s - 0.5)),
      a = fx | 0,
      b = fy | 0,
      u = fx - a,
      v = fy - b,
      o = b * N + a,
      A = O[k];
    return (A[o] * (1 - u) + A[o + 1] * u) * (1 - v) + (A[o + N] * (1 - u) + A[o + N + 1] * u) * v;
  };
}

export function levels(g, at, edge) {
  const E = g.extra,
    I = g.index,
    nv = E.length / 4;
  let nw = 0;
  while (nw < nv && E[nw * 4] < 2) nw++;
  let ni = 0;
  while (ni < I.length && I[ni] < nw) ni += 3;
  const mid = new Map(),
    pairs = [],
    D = [];
  const len = (a, b) => Math.hypot(E[a * 4 + 2] - E[b * 4 + 2], E[a * 4 + 3] - E[b * 4 + 3]);
  const m = (a, b) => {
    if (len(a, b) < edge) return -1;
    const key = a < b ? a * nw + b : b * nw + a;
    let v = mid.get(key);
    if (v === undefined) {
      v = nv + pairs.length / 2;
      pairs.push(a, b);
      mid.set(key, v);
    }
    return v;
  };
  for (let t = 0; t < ni; t += 3) {
    let a = I[t],
      b = I[t + 1],
      c = I[t + 2],
      ab = m(a, b),
      bc = m(b, c),
      ca = m(c, a);
    const cnt = (ab >= 0) + (bc >= 0) + (ca >= 0);
    if (cnt === 0) {
      D.push(a, b, c);
      continue;
    }
    if (cnt === 3) {
      D.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      continue;
    }
    for (let r = 0; r < 3 && !(ab >= 0 && (cnt === 1 || bc >= 0)); r++) {
      [a, b, c] = [b, c, a];
      [ab, bc, ca] = [bc, ca, ab];
    }
    if (cnt === 1) D.push(a, ab, c, ab, b, c);
    else D.push(ab, b, bc, a, ab, bc, a, bc, c);
  }
  const total = nv + pairs.length / 2,
    out = {};
  for (const [name, k] of CH) {
    const S = g[name],
      A = (out[name] = new Float32Array(total * k));
    A.set(S);
    for (let p = 0; p < pairs.length; p += 2) {
      const a = pairs[p] * k,
        b = pairs[p + 1] * k,
        o = (nv + p / 2) * k;
      for (let j = 0; j < k; j++) A[o + j] = (S[a + j] + S[b + j]) * 0.5;
    }
  }
  const put = (i) => {
    out.wind[i * 4] = at(out.extra[i * 4], out.extra[i * 4 + 2], out.extra[i * 4 + 3]);
  };
  for (let i = 0; i < nw; i++) put(i);
  for (let i = nv; i < total; i++) put(i);
  const err = [];
  for (let p = 0; p < pairs.length; p += 2)
    err.push(Math.abs(out.wind[(nv + p / 2) * 4] - (out.wind[pairs[p] * 4] + out.wind[pairs[p + 1] * 4]) * 0.5));
  err.sort((x, y) => x - y);
  out.index = new Uint32Array(D.length + I.length);
  out.index.set(D, 0);
  out.index.set(I.subarray(ni), D.length);
  out.index.set(I.subarray(0, ni), D.length + I.length - ni);
  const nb = I.length - ni;
  let hair = 0;
  for (let t = ni; t < I.length; t += 3) {
    const p = E[I[t] * 4];
    if (p === 7 || p === 10) hair++;
  }
  return {
    geometry: out,
    ranges: [
      [0, D.length + nb],
      [D.length, I.length],
    ],
    wing: [D.length / 3, ni / 3],
    body: nb / 3 - hair,
    hair,
    err: err.length ? err[Math.floor(err.length * 0.99)] : 0,
  };
}
