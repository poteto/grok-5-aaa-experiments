import { add, sub, scale, madd, dot, cross, len, norm, mix3, anyPerp } from '../gen/kit.js';
export { add, sub, scale, madd, dot, cross, len, norm, mix3, anyPerp };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  mix = (a, b, t) => a + (b - a) * t;

export function cumLen(pts) {
  const c = [0];
  for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + len(sub(pts[i], pts[i - 1])));
  return c;
}

export function along(pts, c, s, arr = pts) {
  const x = clamp(s, 0, 1) * c[c.length - 1];
  let i = 0;
  while (i < c.length - 2 && c[i + 1] < x) i++;
  const u = clamp((x - c[i]) / (c[i + 1] - c[i] || 1), 0, 1);
  return typeof arr[0] === 'number' ? mix(arr[i], arr[i + 1], u) : mix3(arr[i], arr[i + 1], u);
}
export const resampleLine = (pts, n) => {
  const c = cumLen(pts);
  return Array.from({ length: n + 1 }, (_, i) => along(pts, c, i / n));
};

export function curve(C, n = 12) {
  const o = [],
    m = C.length - 1,
    g = (i) => C[clamp(i, 0, m)];
  for (let k = 0; k <= n; k++) {
    const f = (k / n) * m,
      i = Math.min(m - 1, f | 0),
      u = f - i,
      a = g(i - 1),
      b = g(i),
      c = g(i + 1),
      d = g(i + 2);
    o.push(
      [0, 1, 2].map(
        (j) =>
          0.5 *
          (2 * b[j] +
            (c[j] - a[j]) * u +
            (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u +
            (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u),
      ),
    );
  }
  return o;
}
