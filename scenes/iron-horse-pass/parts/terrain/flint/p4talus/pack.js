//
import { meshNormals } from '../kit.js';
const uz = (v) => (v >>> 1) ^ -(v & 1);
function stream({ b, stride, q, lo }) {
  const N = b.length / 3,
    n = N / stride,
    A = new Float32Array(N);
  for (let c = 0; c < stride; c++) {
    let p = 0;
    for (let i = 0; i < n; i++) {
      const o = c * n + i;
      p += uz(b[o] | (b[N + o] << 8) | (b[2 * N + o] << 16));
      A[i * stride + c] = p * q + lo[c];
    }
  }
  return A;
}
function index(b) {
  const n = b.length / 3,
    I = new Uint32Array(n);
  let hi = 0;
  for (let i = 0; i < n; i++) {
    I[i] = hi - uz(b[i] | (b[n + i] << 8) | (b[2 * n + i] << 16));
    if (I[i] >= hi) hi = I[i] + 1;
  }
  return I;
}
function img({ b, bits, ycc }, w, h) {
  const N = w * h,
    D = new Uint8Array(N * 4),
    pl = new Uint8Array(N);
  for (const c of [1, 0, 2, 3]) {
    const sh = bits[c],
      o = c * N,
      half = sh && sh < 7 ? 1 << (sh - 1) : 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x,
          a = x ? pl[i - 1] : 0,
          u = y ? pl[i - w] : a,
          cc = x && y ? pl[i - w - 1] : u,
          p = Math.max(Math.min(a, u), Math.min(Math.max(a, u), a + u - cc));
        pl[i] = (b[o + i] + p) & 255;
        let v = sh >= 7 ? pl[i] * 255 : (pl[i] << sh) | half;
        if (ycc && (c === 0 || c === 2)) v = Math.max(0, Math.min(255, v - 128 + D[i * 4 + 1]));
        D[i * 4 + c] = v;
      }
  }
  return D;
}
const bytes = (b, n = 4) => {
  const m = b.length / n,
    A = new Uint8Array(b.length);
  for (let c = 0; c < n; c++) {
    let p = 0;
    for (let i = 0; i < m; i++) {
      p = (p + b[c * m + i]) & 255;
      A[i * n + c] = p;
    }
  }
  return A;
};
function heights(E) {
  const A = stream(E.s),
    M = E.m;
  for (let i = 0; i < A.length; i++) if (!M[i]) A[i] = NaN;
  return A;
}

export function decode(S) {
  const pieces = S.pieces.map((E) => {
    const P = { ...E, pos: stream(E.pos) };
    P.idx = E.idx ? index(E.idx) : Uint32Array.from({ length: P.pos.length / 3 }, (_, i) => i);
    if (E.nrm) {
      const q = bytes(E.nrm, 3);
      P.nrm = Float32Array.from(q, (v) => v / 127.5 - 1);
    } else P.nrm = meshNormals(P.pos, P.idx);
    for (const k of ['col', 'lit', 'aux']) if (E[k]) P[k] = bytes(E[k]);
    if (E.uv) P.uv = stream(E.uv);
    if (E.atlas) {
      const A = E.atlas;
      P.atlas = { w: A.w, h: A.h };
      for (const k of ['col', 'lit', 'nrm', 'aux']) if (A[k]) P.atlas[k] = A[k].kind ? A[k] : img(A[k], A.w, A.h);
    }
    return P;
  });
  const C = S.cover;
  return { ...S, pieces, cover: C ? { ...C, top: heights(C.top), low: heights(C.low) } : false };
}
