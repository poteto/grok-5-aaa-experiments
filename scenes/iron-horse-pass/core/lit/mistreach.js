export const MIST_SECT = 32,
  MIST_SNAP = 16;
export const MIST_PAD = MIST_SNAP * 0.75;
export function mistReach(a, n, half) {
  const B = 4,
    nb = n / B,
    c = (2 * half) / n,
    L = [];
  for (let bj = 0; bj < nb; bj++)
    for (let bi = 0; bi < nb; bi++) {
      let i0 = n,
        i1 = -1,
        j0 = n,
        j1 = -1;
      for (let j = bj * B; j < bj * B + B; j++)
        for (let i = bi * B; i < bi * B + B; i++)
          if (a[(j * n + i) * 4] > 0) {
            if (i < i0) i0 = i;
            if (i > i1) i1 = i;
            if (j < j0) j0 = j;
            if (j > j1) j1 = j;
          }
      if (i1 >= 0)
        L.push(-half + (i0 - 0.5) * c, -half + (j0 - 0.5) * c, -half + (i1 + 1.5) * c, -half + (j1 + 1.5) * c);
    }
  const R = Float32Array.from(L),
    S = MIST_SECT,
    K = S / (2 * Math.PI),
    cache = new Map();
  return (x, z) => {
    const gx = Math.round(x / MIST_SNAP),
      gz = Math.round(z / MIST_SNAP),
      key = gx * 65536 + gz;
    let out = cache.get(key);
    if (out) return out;
    const cx = gx * MIST_SNAP,
      cz = gz * MIST_SNAP,
      pad = MIST_PAD;
    out = new Float32Array(4 + 2 * S);
    out.set([cx, cz, pad, 1]);
    out.fill(1e5, 4, 4 + S);
    for (let q = 0; q < R.length; q += 4) {
      const x0 = R[q] - cx,
        z0 = R[q + 1] - cz,
        x1 = R[q + 2] - cx,
        z1 = R[q + 3] - cz;
      const near = Math.max(0, Math.hypot(Math.max(x0, 0, -x1), Math.max(z0, 0, -z1)) - pad - 1),
        far = Math.hypot(Math.max(-x0, x1), Math.max(-z0, z1)) + pad + 1;
      const mx = (x0 + x1) / 2,
        mz = (z0 + z1) / 2,
        r = Math.hypot(mx, mz),
        rad = Math.hypot(x1 - x0, z1 - z0) / 2 + pad;
      let s0 = 0,
        s1 = S - 1;
      if (rad < r) {
        const mid = (Math.atan2(mz, mx) + Math.PI) * K,
          w = Math.asin(rad / r) * K + 0.05;
        s0 = Math.floor(mid - w);
        s1 = Math.min(Math.floor(mid + w), s0 + S - 1);
      }
      for (let s = s0; s <= s1; s++) {
        const k = 4 + (((s % S) + S) % S);
        if (near < out[k]) out[k] = near;
        if (far > out[S + k]) out[S + k] = far;
      }
    }
    if (cache.size > 256) cache.clear();
    cache.set(key, out);
    return out;
  };
}
