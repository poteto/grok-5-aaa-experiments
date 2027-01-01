export const SENSOR_H = 20.25;
export const ASPECT = 16 / 9;
export const fovY = (mm) => (360 / Math.PI) * Math.atan(SENSOR_H / 2 / mm);
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
export const lerp = (a, b, t) => a + (b - a) * t;
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function aimDir(C, P, fov, sx, sy) {
  const ty = Math.tan((fov * Math.PI) / 360),
    q = norm([sx * ty * ASPECT, sy * ty, 1]),
    d = norm(sub(P, C));
  const R = Math.hypot(q[1], q[2]),
    phi = Math.atan2(q[1], q[2]);
  const pitch = Math.asin(Math.max(-1, Math.min(1, d[1] / R))) - phi;
  const yaw = Math.atan2(d[0], d[2]) - Math.atan2(-q[0], -q[1] * Math.sin(pitch) + q[2] * Math.cos(pitch));
  return [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
}

export function backAz(P, B, d, sep, fov) {
  const want = Math.atan(sep * Math.tan((fov * Math.PI) / 360) * ASPECT);
  const bx = B[0] - P[0],
    bz = B[2] - P[2],
    base = Math.atan2(-bz, -bx);
  const sepAt = (th) => {
    const cx = Math.cos(base + th) * d,
      cz = Math.sin(base + th) * d;
    const a = Math.atan2(bz - cz, bx - cx) - Math.atan2(-cz, -cx);
    return Math.atan2(Math.sin(a), Math.cos(a));
  };
  let lo = -1.4,
    hi = 1.4;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (sepAt(m) > want) lo = m;
    else hi = m;
  }
  return ((base + (lo + hi) / 2) * 180) / Math.PI;
}

export function smoothed(fn, t0, t1, sigma, hz = 20) {
  const n = Math.ceil((t1 - t0) * hz) + 1,
    r = Math.ceil(sigma * 3 * hz),
    raw = [];
  for (let i = -r; i < n + r; i++) raw.push(fn(t0 + i / hz));
  const w = [];
  let ws = 0;
  for (let k = -r; k <= r; k++) {
    const v = Math.exp(-0.5 * (k / (sigma * hz)) ** 2);
    w.push(v);
    ws += v;
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const s = [0, 0, 0];
    for (let k = 0; k < w.length; k++) {
      const p = raw[i + k];
      s[0] += p[0] * w[k];
      s[1] += p[1] * w[k];
      s[2] += p[2] * w[k];
    }
    out.push(mul(s, 1 / ws));
  }
  return (t) => {
    const f = Math.max(1, Math.min(n - 2.001, (t - t0) * hz)),
      i = f | 0,
      u = f - i,
      a = out[i - 1],
      b = out[i],
      c = out[i + 1],
      d = out[i + 2];
    return [0, 1, 2].map(
      (j) =>
        b[j] +
        0.5 * u * (c[j] - a[j] + u * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + u * (3 * (b[j] - c[j]) + d[j] - a[j]))),
    );
  };
}

export function project(C, f, fov, P) {
  const ty = Math.tan((fov * Math.PI) / 360),
    d = sub(P, C),
    z = dot(d, f);
  if (z <= 0.1) return null;
  const r = norm([-f[2], 0, f[0]]),
    u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return [dot(d, r) / (z * ty * ASPECT), dot(d, u) / (z * ty)];
}

export function steady(fn, a, b, k) {
  const n = 16,
    m = [0, 0, 0],
    q = [0, 0, 0],
    c = (a + b) / 2;
  let v = 0;
  for (let i = 0; i <= n; i++) {
    const t = a + ((b - a) * i) / n,
      p = fn(t);
    v += (t - c) ** 2;
    for (let j = 0; j < 3; j++) {
      m[j] += p[j] / (n + 1);
      q[j] += p[j] * (t - c);
    }
  }
  const sp = mul(q, 1 / v);
  return (t) => lerp3(add(m, mul(sp, t - c)), fn(t), k);
}
