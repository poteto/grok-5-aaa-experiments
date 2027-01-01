const D2R = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};

export function track(K) {
  const n = K.length,
    m = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const a = (K[i][1] - K[i - 1][1]) / (K[i][0] - K[i - 1][0]),
      b = (K[i + 1][1] - K[i][1]) / (K[i + 1][0] - K[i][0]);
    m[i] = a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  }
  return (t) => {
    if (t <= K[0][0]) return K[0][1];
    if (t >= K[n - 1][0]) return K[n - 1][1];
    let i = 0;
    while (t > K[i + 1][0]) i++;
    const h = K[i + 1][0] - K[i][0],
      u = (t - K[i][0]) / h,
      p = K[i][1],
      d = K[i + 1][1] - p,
      v0 = m[i] * h,
      v1 = m[i + 1] * h;
    const c3 = 10 * d - 6 * v0 - 4 * v1,
      c4 = -15 * d + 8 * v0 + 7 * v1,
      c5 = 6 * d - 3 * v0 - 3 * v1;
    return p + u * (v0 + u * u * (c3 + u * (c4 + u * c5)));
  };
}

export { D2R, ss, clamp };
