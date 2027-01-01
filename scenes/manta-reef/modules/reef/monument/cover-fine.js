export function slimLimbs(M, i0, i1, k) {
  const { F, S, I } = M;
  let t = i0;
  while (t < i1) {
    let a = I[t],
      b = a,
      q = t;
    const t0 = t;
    for (; q < i1; q += 3) {
      const x = I[q],
        y = I[q + 1],
        z = I[q + 2],
        m0 = Math.min(x, y, z),
        m1 = Math.max(x, y, z);
      if (q > t0 && m0 > b) break;
      if (m0 < a) a = m0;
      if (m1 > b) b = m1;
    }
    t = q;
    if (S[a * 32 + 15] <= 0 || I[t0] !== a || I[t0 + 1] !== a + 1) continue;
    const s = I[t0 + 2] - a - 1,
      cnt = b - a + 1,
      rings = Math.floor(cnt / s);
    if (s < 3 || s > 16 || rings < 2 || cnt - rings * s > 1) continue;
    for (let r = 0; r < rings; r++) {
      const o = (a + r * s) * 8;
      let x = 0,
        y = 0,
        z = 0,
        rad = 0;
      for (let i = 0; i < s * 8; i += 8) {
        x += F[o + i];
        y += F[o + i + 1];
        z += F[o + i + 2];
      }
      x /= s;
      y /= s;
      z /= s;
      for (let i = 0; i < s * 8; i += 8) rad += Math.hypot(F[o + i] - x, F[o + i + 1] - y, F[o + i + 2] - z);
      rad /= s;
      const w = Math.min(1, Math.max(0, (rad - 0.008) / 0.014)),
        m = 1 + (k - 1) * w;
      for (let i = 0; i < s * 8; i += 8) {
        F[o + i] = x + (F[o + i] - x) * m;
        F[o + i + 1] = y + (F[o + i + 1] - y) * m;
        F[o + i + 2] = z + (F[o + i + 2] - z) * m;
        S[(o + i) * 4 + 27] = Math.round(S[(o + i) * 4 + 27] * m);
      }
    }
  }
}
