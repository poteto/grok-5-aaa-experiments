export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;

export const ramp = (a, b, t) => {
  const u = clamp((t - a) / (b - a), 0, 1);
  return u * u * u * (u * (u * 6 - 15) + 10);
};
export const hold = (a, b, c, d, t) => ramp(a, b, t) * (1 - ramp(c, d, t));

export const bump = (a, b, t) => {
  if (t <= a || t >= b) return 0;
  const s = Math.sin((Math.PI * (t - a)) / (b - a));
  return s * s;
};

export function track(v0, moves) {
  const segs = [];
  let v = v0;
  for (const [a, b, to] of moves) {
    segs.push([a, b, v, to]);
    v = to;
  }
  return (t) => {
    let out = v0;
    for (const [a, b, from, to] of segs) {
      if (t <= a) return out;
      if (t < b) return mix(from, to, ramp(a, b, t));
      out = to;
    }
    return out;
  };
}

export function snap(v0, moves, over = 0.08) {
  const segs = [];
  let v = v0;
  for (const [a, b, to, o = over] of moves) {
    segs.push([a, b, v, to, o]);
    v = to;
  }
  return (t) => {
    let out = v0;
    for (let i = 0; i < segs.length; i++) {
      const [a, b, from, to, o] = segs[i];
      if (t <= a) break;
      out = t < b ? mix(from, to, ramp(a, b, t)) : to;
    }
    for (const [a, b, from, to, o] of segs) {
      const d = b - a;
      out += (to - from) * o * bump(a + 0.45 * d, b + 0.9 * d, t);
    }
    return out;
  };
}

export const drift = (t, s) =>
  0.55 * Math.sin(t * 1.37 + s * 2.1) + 0.3 * Math.sin(t * 2.63 + s * 5.3) + 0.15 * Math.sin(t * 4.41 + s * 1.7);

export const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export const HZ = 120,
  TA = -3.5,
  TB = 10.0,
  N = Math.round((TB - TA) * HZ) + 1;
export const tOf = (i) => TA + i / HZ;
export function bake(f) {
  const a = new Float64Array(N);
  for (let i = 0; i < N; i++) a[i] = f(tOf(i), i);
  return a;
}
export function sample(a, t) {
  const f = clamp((t - TA) * HZ, 1, N - 3),
    i = Math.floor(f),
    u = f - i;
  const p0 = a[i - 1],
    p1 = a[i],
    p2 = a[i + 1],
    p3 = a[i + 2];
  return p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)));
}

export function blur(a, r) {
  const k = Math.max(1, Math.round(r * HZ));
  let src = a;
  for (let pass = 0; pass < 3; pass++) {
    const out = new Float64Array(N);
    let acc = 0;
    const g = (i) => src[clamp(i, 0, N - 1)];
    for (let i = -k; i <= k; i++) acc += g(i);
    for (let i = 0; i < N; i++) {
      out[i] = acc / (2 * k + 1);
      acc += g(i + k + 1) - g(i - k);
    }
    src = out;
  }
  return src;
}

export function spring(target, freq, zeta, force) {
  const w = 2 * Math.PI * freq,
    out = new Float64Array(N),
    sub = 4,
    dt = 1 / HZ / sub;
  let x = target[0],
    v = 0;
  for (let i = 0; i < N; i++) {
    for (let s = 0; s < sub; s++) {
      v += (w * w * (target[i] - x) - 2 * zeta * w * v + (force ? force[i] : 0)) * dt;
      x += v * dt;
    }
    out[i] = x;
  }
  return out;
}
