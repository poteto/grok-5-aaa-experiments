//

export function qrot(q, v) {
  const [x, y, z, w] = q,
    [a, b, c] = v;
  const tx = 2 * (y * c - z * b),
    ty = 2 * (z * a - x * c),
    tz = 2 * (x * b - y * a);
  return [a + w * tx + (y * tz - z * ty), b + w * ty + (z * tx - x * tz), c + w * tz + (x * ty - y * tx)];
}
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

//
export function channel(c, dflt = 1) {
  if (c == null) return () => dflt;
  if (typeof c === 'number') return () => c;
  if (typeof c === 'function') return c;
  const v = c.values,
    n = v.length,
    dt = c.dt || 1 / 60,
    t0 = c.t0 || 0;
  return (t) => {
    const x = clamp((t - t0) / dt, 0, n - 1),
      i = Math.min(n - 2, x | 0);
    return n < 2 ? v[0] : v[i] + (v[i + 1] - v[i]) * (x - i);
  };
}

//
export function eased(c, duration, width = 0.18, hz = 60, t0 = 0) {
  const f = channel(c),
    n = Math.ceil(duration * hz) + 1,
    h = Math.max(1, Math.round((width * hz) / 2));
  const raw = new Float64Array(n + 2 * h);
  for (let i = 0; i < raw.length; i++) raw[i] = +f(t0 + (i - h) / hz) || 0;
  const w = [];
  let s = 0;
  for (let j = -h; j <= h; j++) {
    const k = 0.5 + 0.5 * Math.cos((Math.PI * j) / (h + 1));
    w.push(k);
    s += k;
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let a = 0;
    for (let j = 0; j < w.length; j++) a += raw[i + j] * w[j];
    out[i] = a / s;
  }
  return channel({ t0, dt: 1 / hz, values: out });
}
