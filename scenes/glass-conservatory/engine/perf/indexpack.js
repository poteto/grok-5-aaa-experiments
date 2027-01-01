import { NL, BOX } from './clusters.js';

export const WIDE = 0x80000000;
const alias = (R, k) => k % NL !== 0 && R[k * 2] === R[k * 2 - 2] && R[k * 2 + 1] === R[k * 2 - 1];

export function packIndices(K) {
  const I = K.index,
    R = K.ranges,
    n = K.n * NL,
    at = new Uint32Array(n),
    base = new Uint32Array(n);
  for (let c = 0; c < K.n; c++) {
    at[c * NL] = R[c * NL * 2] * 2;
    base[c * NL] = WIDE;
  }
  let w = K.count0 * 2;
  for (let L = 1; L < NL; L++)
    for (let c = 0; c < K.n; c++) {
      const k = c * NL + L,
        s = R[k * 2],
        len = R[k * 2 + 1];
      if (alias(R, k)) {
        at[k] = at[k - 1];
        base[k] = base[k - 1];
        continue;
      }
      let lo = 0x7fffffff,
        hi = 0;
      for (let j = s, e = s + len; j < e; j++) {
        const v = I[j];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      if (!len) lo = 0;
      if (hi - lo <= 0xffff) {
        at[k] = w;
        base[k] = lo;
        w += len;
      } else {
        w += w % 2;
        at[k] = w;
        base[k] = WIDE;
        w += len * 2;
      }
    }
  const words = new Uint32Array(Math.ceil(w / 2)),
    H = new Uint16Array(words.buffer);
  words.set(I.subarray ? I.subarray(0, K.count0) : I.slice(0, K.count0));
  for (let L = 1; L < NL; L++)
    for (let c = 0; c < K.n; c++) {
      const k = c * NL + L;
      if (alias(R, k)) continue;
      const s = R[k * 2],
        len = R[k * 2 + 1],
        b = base[k],
        a = at[k];
      if (b === WIDE) {
        const o = a / 2 - s;
        for (let j = s, e = s + len; j < e; j++) words[o + j] = I[j];
      } else {
        const o = a - s;
        for (let j = s, e = s + len; j < e; j++) H[o + j] = I[j] - b;
      }
    }
  return { words, at, base };
}

export function chunksOver(K) {
  const B = K.boxes,
    R = K.ranges,
    per = Math.max(4500, Math.ceil(K.count0 / 48)),
    out = [],
    rg = [];
  let c = 0;
  while (c < K.n) {
    const s = R[c * NL * 2];
    let e = s;
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    do {
      const k = c * BOX;
      for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a], B[k + a] - B[k + 3 + a]);
        hi[a] = Math.max(hi[a], B[k + a] + B[k + 3 + a]);
      }
      e += R[c * NL * 2 + 1];
      c++;
    } while (c < K.n && e - s < per);
    for (let a = 0; a < 3; a++) out.push((lo[a] + hi[a]) / 2);
    for (let a = 0; a < 3; a++) out.push((hi[a] - lo[a]) / 2);
    rg.push(s, e - s);
  }
  return { local: Float32Array.from(out), ranges: Uint32Array.from(rg), n: rg.length / 2 };
}
