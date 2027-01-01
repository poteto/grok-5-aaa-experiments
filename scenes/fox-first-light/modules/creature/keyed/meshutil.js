export function adjacency(n, I) {
  const cnt = new Int32Array(n + 1);
  for (let i = 0; i < I.length; i++) cnt[I[i] + 1] += 2;
  for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i];
  const fill = cnt.slice(0, n),
    A = new Int32Array(cnt[n]);
  for (let t = 0; t < I.length; t += 3)
    for (let q = 0; q < 3; q++) {
      const a = I[t + q];
      A[fill[a]++] = I[t + ((q + 1) % 3)];
      A[fill[a]++] = I[t + ((q + 2) % 3)];
    }
  return { off: cnt, A };
}
export function smooth(X, c, adj, iters, lam = 0.5, w = null, n = adj.off.length - 1) {
  let src = X,
    dst = new Float32Array(X.length);
  dst.set(X);
  for (let it = 0; it < iters; it++) {
    const L = typeof lam === 'number' ? lam : lam[it & 1];
    for (let i = 0; i < n; i++) {
      const a = adj.off[i],
        b = adj.off[i + 1];
      if (a === b) {
        for (let q = 0; q < c; q++) dst[i * c + q] = src[i * c + q];
        continue;
      }
      const l = w ? L * w[i] : L;
      for (let q = 0; q < c; q++) {
        let s = 0;
        for (let e = a; e < b; e++) s += src[adj.A[e] * c + q];
        const v = src[i * c + q];
        dst[i * c + q] = v + (s / (b - a) - v) * l;
      }
    }
    [src, dst] = [dst, src];
  }
  return src;
}
export function normals(P, I) {
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = 3 * I[t],
      b = 3 * I[t + 1],
      c = 3 * I[t + 2];
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    N[a] += x;
    N[a + 1] += y;
    N[a + 2] += z;
    N[b] += x;
    N[b + 1] += y;
    N[b + 2] += z;
    N[c] += x;
    N[c + 1] += y;
    N[c + 2] += z;
  }
  normalize3(N);
  return N;
}
export function normalize3(N) {
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    N[i] /= l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
  return N;
}
