const pcg = (v) => {
  const s = (Math.imul(v, 747796405) + 2891336453) >>> 0;
  const w = Math.imul((s >>> ((s >>> 28) + 4)) ^ s, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
};
export const vh = (x, y, z) =>
  (pcg(Math.imul(x + 4096, 1597334677) ^ Math.imul(y + 4096, 3812015801) ^ Math.imul(z + 4096, 2798796415)) >>> 8) /
  16777216;
export const h21 = (x, y) => (pcg((x | 0) ^ pcg(((y | 0) + 1013904223) >>> 0)) >>> 8) / 16777216;
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
export const fr = (x) => x - Math.floor(x);
export const G = (x, c, w) => {
  const t = (x - c) / w;
  return Math.exp(-t * t);
};
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export function vn(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = vh(i, j, k),
    b = vh(i + 1, j, k),
    c = vh(i, j + 1, k),
    d = vh(i + 1, j + 1, k),
    e = vh(i, j, k + 1),
    f = vh(i + 1, j, k + 1),
    g = vh(i, j + 1, k + 1),
    h = vh(i + 1, j + 1, k + 1);
  const p = a + (b - a) * u,
    q = c + (d - c) * u,
    r = e + (f - e) * u,
    s = g + (h - g) * u;
  return (p + (q - p) * v) * (1 - w) + (r + (s - r) * v) * w;
}

export function fcEye(x, y, z, o) {
  const ex = Math.abs(x) - 0.56,
    ey = y - 1.22,
    ez = z + 8.35;
  o[0] = ex * -0.51417 + ey * -0.24254 + ez * -0.82268;
  o[1] = ex * -0.12854 + ey * 0.97014 + ez * -0.20567;
  o[2] = ex * 0.848 - ez * 0.53;
  return o;
}

export const hdh = (i, s) => h21(Math.floor(i) + 4096, Math.trunc(s * 9973));
export const hdn = (x, s) => {
  const i = Math.floor(x),
    f = x - i;
  return mix(hdh(i, s), hdh(i + 1, s), f * f * (3 - 2 * f));
};
export const wrapA = (a) => a - 6.2831853 * Math.floor(a / 6.2831853 + 0.5);
