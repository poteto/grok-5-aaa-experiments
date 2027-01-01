export const DURATION = 36;

export function curve(keys, free = false) {
  const n = keys.length,
    d = [],
    m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  if (free && n > 1) {
    const k = n > 2 ? 0.7 : 1;
    m[0] = d[0] * k;
    m[n - 1] = d[n - 2] * k;
  }
  for (let i = 1; i < n - 1; i++)
    if (d[i - 1] * d[i] > 0) {
      const h0 = keys[i][0] - keys[i - 1][0],
        h1 = keys[i + 1][0] - keys[i][0],
        w0 = 2 * h1 + h0,
        w1 = h1 + 2 * h0;
      m[i] = (w0 + w1) / (w0 / d[i - 1] + w1 / d[i]);
    }
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    if (t >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0;
    while (t > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0],
      u = (t - keys[i][0]) / h,
      u2 = u * u,
      u3 = u2 * u;
    return (
      (2 * u3 - 3 * u2 + 1) * keys[i][1] +
      (u3 - 2 * u2 + u) * h * m[i] +
      (-2 * u3 + 3 * u2) * keys[i + 1][1] +
      (u3 - u2) * h * m[i + 1]
    );
  };
}
