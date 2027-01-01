export const GN = [48, 40, 16],
  GC = 0.0065,
  G0 = [0.115, 0.185, 0];
export const NSLAB = 6;
export const GROWS = 2 * NSLAB + (GN[0] * GN[1] * GN[2]) / 4;

const half = (x) => {
  const e = (x >> 10) & 31,
    m = x & 1023;
  return (x & 0x8000 ? -1 : 1) * (e === 0 ? m * 5.96e-8 : (1 + m / 1024) * 2 ** (e - 15));
};
const LIN = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2);
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const whiteOf = (r, g, b) => {
  const mx = Math.max(r, g, b, 1e-4);
  return (1 - ss(0.3, 0.7, (mx - Math.min(r, g, b)) / mx)) * ss(0.12, 0.25, 0.2126 * r + 0.7152 * g + 0.0722 * b);
};

function blur(A, T, r) {
  const [nx, ny, nz] = GN,
    st = [2, 2 * nx, 2 * nx * ny],
    inv = 1 / (2 * r + 1);
  for (let ax = 0; ax < 3; ax++) {
    const s = st[ax],
      n = GN[ax],
      u = (ax + 1) % 3,
      v = (ax + 2) % 3;
    for (let j = 0; j < GN[v]; j++)
      for (let i = 0; i < GN[u]; i++)
        for (let c = 0; c < 2; c++) {
          const o = i * st[u] + j * st[v] + c;
          let acc = 0;
          for (let k = 0; k <= r && k < n; k++) acc += A[o + k * s];
          for (let k = 0; k < n; k++) {
            T[o + k * s] = acc * inv;
            if (k + r + 1 < n) acc += A[o + (k + r + 1) * s];
            if (k - r >= 0) acc -= A[o + (k - r) * s];
          }
        }
    A.set(T);
  }
}

export function markGrid(head, pts) {
  const H = new Uint32Array(head.buffer, head.byteOffset, head.byteLength >> 2),
    F = new Float32Array(head.buffer, head.byteOffset, head.byteLength >> 2);
  const P = new Uint32Array(pts.buffer, pts.byteOffset, pts.byteLength >> 2);
  const nH = Math.floor(H.length / 12),
    [nx, ny, nz] = GN,
    N = nx * ny * nz;
  if (nH < 100 || H[7] !== 0 || H[19] !== 5) return null;
  const W = new Float32Array(2 * N),
    S = new Float64Array(NSLAB * 8),
    span = (nx - 1) * GC;
  let used = 0;
  for (let s = 0; s < nH; s++) {
    const o = 12 * s,
      b = H[o + 7];
    if (b !== 5 * s) break;
    const x0 = F[o + 4];
    if (x0 < G0[0] - 0.03) continue;
    const w = H[o + 11],
      bone = w & 255;
    if ((w >> 8) & 255 || (bone >= 10 && bone < 16) || bone >= 26) continue;
    const q = 4 * (b + 3);
    if (q + 4 > P.length) break;
    const c = P[q + 2],
      r = LIN[c & 255],
      g = LIN[(c >> 8) & 255],
      bl = LIN[(c >> 16) & 255];
    if (0.2126 * r + 0.7152 * g + 0.0722 * bl < 0.09) continue;
    const x = x0 + half(P[q] & 0xffff),
      y = F[o + 5] + half(P[q] >>> 16),
      z = Math.abs(F[o + 6] + half(P[q + 1] & 0xffff));
    const i = Math.round((x - G0[0]) / GC),
      j = Math.round((y - G0[1]) / GC),
      k = Math.round(z / GC);
    if (i < 0 || j < 0 || i >= nx || j >= ny || k >= nz) continue;
    const wh = whiteOf(r, g, bl),
      n = i + nx * (j + ny * k);
    const wt = Math.min(3, Math.max(0.4, F[o + 9] * 100));
    W[2 * n] += wh * wt;
    W[2 * n + 1] += (1 - wh) * wt;
    const sl = 8 * Math.min(NSLAB - 1, Math.floor(((x - G0[0]) / span) * NSLAB));
    const u = wh > 0.8 ? wt : 0,
      v = wh < 0.2 ? wt : 0;
    S[sl] += r * u;
    S[sl + 1] += g * u;
    S[sl + 2] += bl * u;
    S[sl + 3] += u;
    S[sl + 4] += r * v;
    S[sl + 5] += g * v;
    S[sl + 6] += bl * v;
    S[sl + 7] += v;
    used++;
  }
  if (used < 500) return null;
  const out = new Float32Array(GROWS * 4);
  const all = new Float64Array(8);
  for (let i = 0; i < S.length; i++) all[i & 7] += S[i];
  if (all[3] < 10 || all[7] < 10) return null;
  for (let i = 0; i < NSLAB; i++)
    for (const e of [0, 4]) {
      const m = S[8 * i + e + 3],
        k = m > 20 ? m : 0;
      for (let c = 0; c < 3; c++) out[8 * i + e + c] = k ? S[8 * i + e + c] / k : all[e + c] / all[e + 3];
      out[8 * i + e + 3] = 1;
    }
  const T = new Float32Array(2 * N);
  blur(W, T, 1);
  blur(W, T, 1);
  const W2 = W.slice();
  blur(W2, T, 2);
  blur(W2, T, 2);
  const W3 = W2.slice();
  blur(W3, T, 2);
  blur(W3, T, 2);
  const o = 8 * NSLAB;
  for (let n = 0; n < N; n++) {
    const x = G0[0] + (n % nx) * GC,
      q = 2 * n;
    const f = 1 - ss(0.34, 0.39, x),
      g = 1 - ss(0.25, 0.31, x);
    let a = W[q] + (W2[q] - W[q]) * f,
      c = W[q + 1] + (W2[q + 1] - W[q + 1]) * f;
    a += (W3[q] - a) * g;
    c += (W3[q + 1] - c) * g;
    const tot = a + c,
      far = W3[q] + W3[q + 1];
    out[o + n] = tot > 0.02 ? a / tot : far > 0.005 ? W3[q] / far : 0;
  }
  return out;
}
