//
import { undiff32 } from './brisk-land-codec.js';

const warmed = new Set();
export const bk = {
  ck: null,
  skip: null,
  cut: null,
  pre: null,
  gi: -1,
  warm: null,
  site: -1,
  //
  pre0(H) {
    const d = bk.pre;
    if (!d) return false;
    bk.pre = null;
    undiff32(H, d);
    return true;
  },
  take() {
    const s = bk.site;
    bk.site = -1;
    return s;
  },
  //
  //
  order(id, lo, hi, st) {
    const K = bk.warm && bk.warm[id + '@' + bk.gi];
    if (!K || warmed.has(id + '@' + bk.gi)) return null;
    const n = Math.ceil((hi - lo) / st);
    if (!(n > 16 && n < 100000)) return null;
    warmed.add(id + '@' + bk.gi);
    const o = new Float64Array(n),
      seen = new Uint8Array(n);
    let q = 0;
    for (let c = 1; c <= K; c++) {
      const i = (((c * 0.618034) % 1) * n) | 0;
      if (!seen[i]) {
        seen[i] = 1;
        o[q++] = lo + i * st;
      }
    }
    for (let i = 0; i < n; i++) if (!seen[i]) o[q++] = lo + i * st;
    return o;
  },
};
