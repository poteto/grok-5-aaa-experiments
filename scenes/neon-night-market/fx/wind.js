const GUSTS = [
  [1.2, 1.0, 0.6],
  [3.4, 1.1, 0.9],
  [6.0, 1.2, 0.7],
];
export function gust(t, z = -8) {
  const u = t - (z + 10) / 5;
  let g = 0.65 + 0.12 * Math.sin(u * 1.3 + 0.5) + 0.08 * Math.sin(u * 2.9);
  for (const [c, w, a] of GUSTS) {
    const x = (u - c) / w;
    if (x > -1.5 && x < 2.5) g += a * (x < 0 ? Math.exp(-x * x * 2.2) : Math.exp(-x * x * 0.8));
  }
  return g;
}

export function wind(x, y, z, t) {
  const g = gust(t, z) * 1.4,
    e = Math.sin(x * 1.7 + y * 2.3 + t * 3.1) * 0.25 + Math.sin(z * 2.9 - t * 4.3 + y) * 0.15;
  return [0.57 * g + e, 0.1 * e, 0.82 * g - e * 0.5];
}
