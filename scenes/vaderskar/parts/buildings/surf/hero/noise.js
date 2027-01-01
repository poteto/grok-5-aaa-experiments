export function hu(x) {
  let v = x >>> 0;
  v ^= v >>> 16;
  v = Math.imul(v, 0x7feb352d);
  v ^= v >>> 15;
  v = Math.imul(v, 0x846ca68b);
  v ^= v >>> 16;
  return v >>> 0;
}
export const rnd = (i, j = 0, s = 0) =>
  hu(Math.imul(i + 101, 0x9e3779b1) ^ Math.imul(j + 57, 0x85ebca77) ^ Math.imul(s + 7919, 0x27d4eb2f)) / 4294967296;
export const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;

const N = 512;
let TAB = null;
function vnoise(x, y, per, s) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = ((i % per) + per) % per,
    b = (a + 1) % per,
    c = ((j % per) + per) % per,
    d = (c + 1) % per;
  const p = rnd(a, c, s),
    q = rnd(b, c, s),
    r = rnd(a, d, s),
    t = rnd(b, d, s);
  return p + (q - p) * u + (r - p) * v + (p - q - r + t) * u * v;
}
function rank(A) {
  const idx = new Uint32Array(A.length);
  for (let i = 0; i < A.length; i++) idx[i] = i;
  idx.sort((a, b) => A[a] - A[b]);
  const o = new Float32Array(A.length);
  for (let i = 0; i < A.length; i++) o[idx[i]] = i / (A.length - 1);
  return o;
}
function build() {
  const T = [];
  for (let c = 0; c < 3; c++) {
    const A = new Float32Array(N * N);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        let x = i / N,
          y = j / N,
          s = 0,
          a = 0.5,
          per = 8;
        if (c === 2) {
          const wx = vnoise(x * 8, y * 8, 8, 77) - 0.5,
            wy = vnoise(x * 8, y * 8, 8, 78) - 0.5;
          x += wx * 0.08;
          y += wy * 0.08;
        }
        for (let o = 0; o < 5; o++) {
          s += a * vnoise(x * per + 64 * per, y * per + 64 * per, per, c * 10 + o);
          a *= 0.55;
          per *= 2;
        }
        A[j * N + i] = s;
      }
    T.push(rank(A));
  }
  const C = new Float32Array(N * N);
  for (let k = 0; k < 900; k++) {
    const cx = rnd(k, 1, 5) * N,
      cy = rnd(k, 2, 5) * N,
      r = 3 + 22 * Math.pow(rnd(k, 3, 5), 2.5),
      w = 0.4 + 0.6 * rnd(k, 4, 5);
    for (let j = (-r - 4) | 0; j <= r + 4; j++)
      for (let i = (-r - 4) | 0; i <= r + 4; i++) {
        const X = ((cx + i) | 0) & (N - 1),
          Y = ((cy + j) | 0) & (N - 1),
          q = Y * N + X;
        const d = Math.hypot(i, j) / r + (T[2][q] - 0.5) * 0.7;
        const v = cl(1 - d) * w + 0.3 * cl(1.2 - d);
        if (v > C[q]) C[q] = v;
      }
  }
  for (let q = 0; q < N * N; q++) C[q] = C[q] * 0.8 + T[1][q] * 0.35;
  T.push(rank(C));
  TAB = T;
}

export function nz(c, x, y) {
  if (!TAB) build();
  const A = TAB[c],
    fx = x * 64,
    fy = y * 64,
    i = Math.floor(fx),
    j = Math.floor(fy),
    u = fx - i,
    v = fy - j;
  const a = i & 511,
    b = (i + 1) & 511,
    r0 = (j & 511) << 9,
    r1 = ((j + 1) & 511) << 9;
  const p = A[r0 + a],
    q = A[r0 + b],
    r = A[r1 + a],
    s = A[r1 + b];
  return p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v;
}
export const table = () => {
  if (!TAB) build();
  return TAB;
};

export const vkL2Make = () => table();
export const vkL2Put = (t) => {
  if (!TAB && Array.isArray(t) && t.every((a) => a instanceof Float32Array)) TAB = t;
};
