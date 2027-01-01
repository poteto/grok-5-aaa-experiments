export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export function rng(seed) {
  let s = (Math.imul(seed | 0, 747796405) + 2891336453) >>> 0;
  const r = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (a, b) => a + (b - a) * r();
  r.g = () => (r() + r() + r() - 1.5) * 2;
  r.pick = (a) => a[Math.floor(r() * a.length)];
  return r;
}
export function hash(x, y, z = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const len3 = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const perp = (d) => norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
const TAB = new Float32Array(256 * 256);
for (let i = 0; i < TAB.length; i++) TAB[i] = hash(i & 255, i >> 8, 91) * 2 - 1;
export function n2(x, z) {
  x += 4096;
  z += 4096;
  const i = x | 0,
    j = z | 0;
  let u = x - i,
    v = z - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = i & 255,
    b = (i + 1) & 255,
    c = (j & 255) << 8,
    d = ((j + 1) & 255) << 8;
  const p = TAB[c | a] + (TAB[c | b] - TAB[c | a]) * u,
    q = TAB[d | a] + (TAB[d | b] - TAB[d | a]) * u;
  return p + (q - p) * v;
}
export function fbm(x, z, o = 3) {
  let s = 0,
    a = 1,
    t = 0;
  for (let i = 0; i < o; i++) {
    s += a * n2(x, z);
    t += a;
    a *= 0.5;
    const nx = x * 1.6 + z * 1.2 + 5.3;
    z = z * 1.6 - x * 1.2 + 1.9;
    x = nx;
  }
  return s / t;
}
export function blur(A, nx, nz, r) {
  r = Math.round(r);
  if (r < 1) return A.slice();
  const T = new Float32Array(A.length),
    O = new Float32Array(A.length),
    w = 1 / (2 * r + 1);
  for (let j = 0; j < nz; j++) {
    let s = 0;
    const o = j * nx;
    for (let i = -r; i <= r; i++) s += A[o + clamp(i, 0, nx - 1)];
    for (let i = 0; i < nx; i++) {
      T[o + i] = s * w;
      s += A[o + Math.min(nx - 1, i + r + 1)] - A[o + Math.max(0, i - r)];
    }
  }
  for (let i = 0; i < nx; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += T[clamp(j, 0, nz - 1) * nx + i];
    for (let j = 0; j < nz; j++) {
      O[j * nx + i] = s * w;
      s += T[Math.min(nz - 1, j + r + 1) * nx + i] - T[Math.max(0, j - r) * nx + i];
    }
  }
  return O;
}
export function camera(eye, at, fov, shot = 0) {
  const f = norm([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]),
    r = norm(cross(f, [0, 1, 0])),
    u = cross(r, f);
  return { e: eye, f, r, u, t: Math.tan((fov * Math.PI) / 360), shot };
}
export function project(C, x, y, z) {
  const px = x - C.e[0],
    py = y - C.e[1],
    pz = z - C.e[2],
    d = px * C.f[0] + py * C.f[1] + pz * C.f[2];
  return [(px * C.r[0] + pz * C.r[2]) / ((d * C.t * 16) / 9), (px * C.u[0] + py * C.u[1] + pz * C.u[2]) / (d * C.t), d];
}
