export const CB = 12;
export function decode(B, n, D) {
  for (let i = 0; i < n; i++) {
    const h = B[3 * n + i],
      x = B[i] | ((h & 3) << 8),
      y = B[n + i] | (((h >> 2) & 3) << 8),
      z = B[2 * n + i] | (((h >> 4) & 3) << 8),
      kind = h >> 6;
    const u = B[4 * n + i],
      v = B[5 * n + i],
      roll = B[6 * n + i],
      L = B[7 * n + i],
      s = B[8 * n + i],
      t = B[9 * n + i],
      f = B[10 * n + i],
      g = B[11 * n + i];
    D[i * 4] = ((x << 1) | ((y << 1) << 11) | (z << 22)) >>> 0;
    D[i * 4 + 1] =
      ((u << 1) | (u >> 6) | (((v << 1) | (v >> 6)) << 8) | ((roll << 2) << 16) | (((L << 1) | (L >> 6)) << 24)) >>> 0;
    const age = t & 31,
      tone = t >> 5,
      sw = s >> 4;
    D[i * 4 + 2] =
      (kind |
        ((s & 15) << 4) |
        (((age << 3) | (age >> 2)) << 8) |
        (((tone << 5) | (tone << 2) | (tone >> 1)) << 16) |
        ((sw * 17) << 24)) >>>
      0;
    const ph = ((f >> 6) << 2) | (g >> 6),
      sf = f & 63,
      sb = g & 63;
    D[i * 4 + 3] = ((sf << 2) | (sf >> 4) | (((sb << 2) | (sb >> 4)) << 8) | ((ph * 17) << 24)) >>> 0;
  }
  return D;
}
