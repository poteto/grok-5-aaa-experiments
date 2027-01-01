export function camAt(P, s) {
  const K = P.keys,
    n = K.length;
  let i = 0;
  while (i < n - 2 && s > K[i + 1].s) i++;
  const a = K[i],
    b = K[i + 1] || a,
    span = Math.max(1e-6, b.s - a.s),
    u = Math.min(1, Math.max(0, (s - a.s) / span));
  const val = (k, f) => (f === 'fov' ? [k.fov] : k[f]);
  const tan = (j, f) => {
    if (j <= 0 || j >= n - 1 || K[j].hold) return val(K[Math.max(0, Math.min(n - 1, j))], f).map(() => 0);
    const p = val(K[j - 1], f),
      q = val(K[j + 1], f),
      d = K[j + 1].s - K[j - 1].s;
    return p.map((v, c) => (q[c] - v) / d);
  };
  const h00 = 2 * u ** 3 - 3 * u * u + 1,
    h10 = u ** 3 - 2 * u * u + u,
    h01 = -2 * u ** 3 + 3 * u * u,
    h11 = u ** 3 - u * u;
  const get = (f) => {
    const A = val(a, f),
      B = val(b, f),
      ta = tan(i, f),
      tb = tan(i + 1, f);
    return A.map((v, c) => h00 * v + h10 * span * ta[c] + h01 * B[c] + h11 * span * tb[c]);
  };
  const position = get('eye'),
    target = get('at'),
    fovY = get('fov')[0];
  const d = Math.hypot(...position.map((v, c) => v - target[c]));
  return { position, target, fovY, focusDistance: d, fStop: P.fStop || 22 };
}
export const timeAt = (P, s) => P.t + s * (P.rate ?? 0);
