export function hostChunks(f, idx, size = 32000) {
  const nt = (idx.length / 3) | 0,
    out = [];
  const add = (I, all) => {
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    const n = all ? f.length / 8 : I.length;
    for (let i = 0; i < n; i++) {
      const o = (all ? i : I[i]) * 8;
      for (let a = 0; a < 3; a++) {
        const x = f[o + a];
        if (x < lo[a]) lo[a] = x;
        if (x > hi[a]) hi[a] = x;
      }
    }
    out.push({ lo, hi, idx: I });
  };
  if (nt <= size * 1.5) {
    add(idx.subarray(0, nt * 3), true);
    return out;
  }
  const C = new Float32Array(nt * 3),
    ids = new Uint32Array(nt);
  for (let t = 0; t < nt; t++) {
    ids[t] = t;
    const a = idx[t * 3] * 8,
      b = idx[t * 3 + 1] * 8,
      c = idx[t * 3 + 2] * 8;
    for (let k = 0; k < 3; k++) C[t * 3 + k] = (f[a + k] + f[b + k] + f[c + k]) / 3;
  }
  const select = (ax, l, r, k) => {
    for (let guard = 0; l < r; guard++) {
      if (guard > 200) {
        ids.subarray(l, r + 1).sort((a, b) => C[a * 3 + ax] - C[b * 3 + ax]);
        return;
      }
      const piv = C[ids[(l + r) >> 1] * 3 + ax];
      let i = l,
        j = r;
      while (i <= j) {
        while (C[ids[i] * 3 + ax] < piv) i++;
        while (C[ids[j] * 3 + ax] > piv) j--;
        if (i <= j) {
          const t = ids[i];
          ids[i] = ids[j];
          ids[j] = t;
          i++;
          j--;
        }
      }
      if (k <= j) r = j;
      else if (k >= i) l = i;
      else return;
    }
  };
  const rec = (s, e) => {
    const n = e - s;
    if (n <= size * 1.4) {
      const g = ids.subarray(s, e).sort(),
        L = new Uint32Array(n * 3);
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) L[i * 3 + k] = idx[g[i] * 3 + k];
      add(L);
      return;
    }
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (let i = s; i < e; i++) {
      const o = ids[i] * 3,
        x = C[o],
        y = C[o + 1],
        z = C[o + 2];
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (z < z0) z0 = z;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
      if (z > z1) z1 = z;
    }
    const ex = x1 - x0,
      ey = y1 - y0,
      ez = z1 - z0,
      ax = ex >= ey && ex >= ez ? 0 : ez >= ey ? 2 : 1;
    const parts = Math.ceil(n / size),
      mid = s + Math.round((n * Math.max(1, parts >> 1)) / parts);
    select(ax, s, e - 1, mid);
    rec(s, mid);
    rec(mid, e);
  };
  rec(0, nt);
  return out;
}
