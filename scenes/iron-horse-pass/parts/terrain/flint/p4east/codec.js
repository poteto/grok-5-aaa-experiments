//
const unz = (v) => (v >>> 1) ^ -(v & 1);
const dec16 = (A, n, s, lo, q) => {
  const O = new Float32Array(n * s);
  for (let c = 0; c < s; c++) {
    let v = 0;
    const o = c * n * 2;
    for (let i = 0; i < n; i++) {
      v = (v + unz(A[o + i] | (A[o + n + i] << 8))) & 65535;
      O[i * s + c] = lo[c] + v * q[c];
    }
  }
  return O;
};
const planes = (A, n) => {
  const O = new Uint8Array(n * 4);
  for (let c = 0; c < 4; c++) for (let i = 0; i < n; i++) O[i * 4 + c] = A[c * n + i];
  return O;
};
function unpred(A, w, h) {
  const n = w * h,
    O = new Uint8Array(n * 4),
    T = new Uint8Array(n);
  for (let c = 0; c < 4; c++) {
    const o = c * n;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i,
          a = i ? T[k - 1] : j ? T[k - w] : 0,
          b = j ? T[k - w] : a,
          d = i && j ? T[k - w - 1] : a;
        let p = a + b - d;
        const lo = a < b ? a : b,
          hi = a < b ? b : a;
        p = p < lo ? lo : p > hi ? hi : p;
        const v = (p + A[o + k]) & 255;
        T[k] = v;
        O[k * 4 + c] = v;
      }
  }
  return O;
}
export function decodePiece(M) {
  const { nv, ni, P, N, U, I, C, L, A, T, lo, q, ...rest } = M,
    out = { ...rest, pos: dec16(P, nv, 3, lo, q) };
  const nrm = new Float32Array(nv * 3);
  for (let c = 0; c < 3; c++) for (let i = 0; i < nv; i++) nrm[i * 3 + c] = N[c * nv + i] / 127;
  out.nrm = nrm;
  if (U) out.uv = dec16(U, nv, 2, [0, 0], [1 / 65535, 1 / 65535]);
  if (C) out.col = planes(C, nv);
  if (L) out.lit = planes(L, nv);
  if (A) out.aux = planes(A, nv);
  const idx = new Uint32Array(ni);
  let hi = 0,
    p = 0;
  for (let i = 0; i < ni; i++) {
    let v = 0,
      s = 0,
      b;
    do {
      b = I[p++];
      v |= (b & 127) << s;
      s += 7;
    } while (b & 128);
    const k = hi - v;
    if (k === hi) hi++;
    idx[i] = k;
  }
  out.idx = idx;
  if (T) {
    out.atlas = { w: T.w, h: T.h };
    for (const k of ['col', 'lit', 'nrm', 'aux']) if (T[k]) out.atlas[k] = T[k].kind ? T[k] : unpred(T[k], T.w, T.h);
  }
  return out;
}
export function decodeCover(C) {
  const { T, Lo, ...rest } = C,
    n = C.nx * C.nz,
    f = (A) => {
      const O = new Float32Array(n);
      let v = 0;
      for (let i = 0; i < n; i++) {
        const r = A[i] | (A[n + i] << 8);
        if (r === 0) {
          O[i] = NaN;
          continue;
        }
        v += unz(r);
        O[i] = v / 20 - 500;
      }
      return O;
    };
  return { ...rest, top: f(T), low: f(Lo) };
}
