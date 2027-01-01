export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (x, y) => x + (y - x) * r();
  r.int = (x, y) => Math.floor(x + (y - x + 1) * r());
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.chance = (p) => r() < p;
  r.sign = () => (r() < 0.5 ? -1 : 1);
  return r;
}

export const QI = [0, 0, 0, 1];
export function qaxis(ax, ang) {
  const n = norm(ax),
    s = Math.sin(ang / 2);
  return [n[0] * s, n[1] * s, n[2] * s, Math.cos(ang / 2)];
}
export function qmul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
export function qrot(q, v) {
  const u = [q[0], q[1], q[2]],
    t = mul(cross(u, v), 2);
  return add(add(v, mul(t, q[3])), cross(u, t));
}
//
export function qbasis(x, y, z) {
  const m00 = x[0],
    m10 = x[1],
    m20 = x[2],
    m01 = y[0],
    m11 = y[1],
    m21 = y[2],
    m02 = z[0],
    m12 = z[1],
    m22 = z[2];
  const tr = m00 + m11 + m22;
  let q;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s];
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  const l = Math.hypot(...q);
  return q.map((v) => v / l);
}
//
export function qlook(dir, hint) {
  const y = norm(dir);
  let h = hint || (Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  let x = cross(y, h);
  if (len(x) < 1e-4) x = cross(y, [0, 0, 1]);
  if (len(x) < 1e-4) x = cross(y, [1, 0, 0]);
  x = norm(x);
  const z = cross(x, y);
  return qbasis(x, y, z);
}

export function viewBasis(pos, target) {
  let f = sub(target, pos);
  if (len(f) < 1e-6) f = [0, 0, -1];
  f = norm(f);
  let up = [0, 1, 0];
  if (Math.abs(f[1]) > 0.9995) up = [0, 0, -1];
  const r = norm(cross(f, up));
  const u = cross(r, f);
  return { r, u, f };
}
//
export function viewProj(b, tanY, aspect, near, jx = 0, jy = 0) {
  const sx = 1 / (tanY * aspect),
    sy = 1 / tanY;
  const { r, u, f } = b;
  const m = new Float32Array(16);
  for (let i = 0; i < 3; i++) {
    m[i * 4] = r[i] * sx + f[i] * jx;
    m[i * 4 + 1] = u[i] * sy + f[i] * jy;
    m[i * 4 + 2] = 0;
    m[i * 4 + 3] = f[i];
  }
  m[14] = near;
  return m;
}
