export const SEAT = { trees: null };

export function seatTrees(T, ground) {
  if (!SEAT.trees) return 0;
  const { F, n, st, H, O, G } = T;
  return SEAT.trees((x, z) => {
    const [u, v] = F.toL(x, z),
      fu = (u - G.u0) / st - 0.5,
      fv = (v - G.v0) / st - 0.5;
    const i = Math.floor(fu),
      j = Math.floor(fv);
    if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return null;
    const k = j * n + i;
    if (!(O[k] > 0.05)) return null;
    const a = fu - i,
      b = fv - j;
    const h = (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + n] * (1 - a) + H[k + n + 1] * a) * b;
    return O[k] > 0.5 ? h : Math.max(h, ground(x, z) - 60 * Math.min(1, O[k] * 2.5) - 8);
  });
}
