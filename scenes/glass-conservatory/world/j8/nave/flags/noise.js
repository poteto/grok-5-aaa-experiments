export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
export const hash = (i, j = 0, k = 0) => {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(k | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
export function rng(seed) {
  let s = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0 || 1;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 10; i++) f();
  f.r = (a, b) => a + (b - a) * f();
  f.g = () => (f() + f() + f() + f() - 2) * 1.7;
  return f;
}
const T = new Float32Array(65536),
  GX = new Float32Array(65536),
  GY = new Float32Array(65536);
for (let i = 0; i < 65536; i++) {
  T[i] = hash(i & 255, i >> 8, 91);
  const a = hash(i & 255, i >> 8, 17) * 6.2832;
  GX[i] = Math.cos(a);
  GY[i] = Math.sin(a);
}

export function vn(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = i & 255,
    b = (i + 1) & 255,
    c = (j & 255) << 8,
    d = ((j + 1) & 255) << 8;
  const p = T[c + a] + (T[c + b] - T[c + a]) * u,
    q = T[d + a] + (T[d + b] - T[d + a]) * u;
  return p + (q - p) * v;
}

export function ln(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j;
  const a = i & 255,
    b = (i + 1) & 255,
    c = (j & 255) << 8,
    d = ((j + 1) & 255) << 8;
  const p = T[c + a] + (T[c + b] - T[c + a]) * u,
    q = T[d + a] + (T[d + b] - T[d + a]) * u;
  return p + (q - p) * v;
}

export function gn(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j,
    su = u * u * (3 - 2 * u),
    sv = v * v * (3 - 2 * v);
  const a = i & 255,
    b = (i + 1) & 255,
    c = (j & 255) << 8,
    d = ((j + 1) & 255) << 8;
  let k = c + a;
  const n0 = GX[k] * u + GY[k] * v;
  k = c + b;
  const n1 = GX[k] * (u - 1) + GY[k] * v;
  k = d + a;
  const n2 = GX[k] * u + GY[k] * (v - 1);
  k = d + b;
  const n3 = GX[k] * (u - 1) + GY[k] * (v - 1);
  const p = n0 + (n1 - n0) * su,
    q = n2 + (n3 - n2) * su;
  return p + (q - p) * sv;
}
export function fbm(x, y, o = 4) {
  let a = 1,
    t = 0,
    n = 0;
  for (let i = 0; i < o; i++) {
    t += a * gn(x, y);
    n += a;
    a *= 0.5;
    const w = x * 1.6 - y * 1.2;
    y = x * 1.2 + y * 1.6 + 3.1;
    x = w + 7.7;
  }
  return (t / n) * 2.2;
}

export function jag(x, y, o = 4) {
  let a = 1,
    t = 0,
    n = 0;
  for (let i = 0; i < o; i++) {
    t += a * (ln(x, y) - 0.5);
    n += a;
    a *= 0.55;
    const w = x * 1.7 - y * 1.1;
    y = x * 1.1 + y * 1.7 + 5.3;
    x = w + 1.9;
  }
  return (t / n) * 3;
}

export const CELL = new Float64Array(5);
export function cell(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let d1 = 9,
    d2 = 9,
    id = 0,
    ox = 0,
    oy = 0;
  for (let b = -1; b <= 1; b++)
    for (let a = -1; a <= 1; a++) {
      const k = (((j + b) & 255) << 8) + ((i + a) & 255),
        k2 = (k * 7 + 131) & 65535;
      const dx = x - (i + a + 0.15 + 0.7 * T[k]),
        dy = y - (j + b + 0.15 + 0.7 * T[k2]),
        d = dx * dx + dy * dy;
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = T[(k + 977) & 65535];
        ox = dx;
        oy = dy;
      } else if (d < d2) d2 = d;
    }
  CELL[0] = Math.sqrt(d1);
  CELL[1] = Math.sqrt(d2);
  CELL[2] = id;
  CELL[3] = ox;
  CELL[4] = oy;
  return CELL;
}
