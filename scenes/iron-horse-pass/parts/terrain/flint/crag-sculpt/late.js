//
//
import { FR } from '../wall/frame.js';
//
export function carveLate(s, sets = []) {
  if (s.role !== 'wall' || s.cragDone) return;
  const G = sets.find((q) => q.cragPush)?.cragPush;
  if (!G) return;
  s.cragDone = true;
  const at = (x, y, z) => {
    const u = (x - FR.ox) * FR.ux + (z - FR.oz) * FR.uz,
      fx = (u - G.u0) / G.cell,
      fy = (y - G.y0) / G.cell;
    if (fx < 0 || fy < 0 || fx >= G.w - 1 || fy >= G.h - 1) return 0;
    const i = fx | 0,
      j = fy | 0,
      a = fx - i,
      b = fy - j,
      k = j * G.w + i,
      P = G.d;
    return ((P[k] * (1 - a) + P[k + 1] * a) * (1 - b) + (P[k + G.w] * (1 - a) + P[k + G.w + 1] * a) * b) * G.s;
  };
  s.pieces = s.pieces
    .map((P) => {
      const p = P.pos,
        n = p.length / 3,
        I = P.idx,
        o = new Uint32Array(I.length);
      let c = 0;
      if (/^escarpment(-east)?$/.test(P.name)) {
        const q = Float32Array.from(p),
          deep = new Uint8Array(n);
        for (let i = 0; i < n; i++) {
          const m = at(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
          if (m > 0) {
            q[i * 3] -= FR.nx * m;
            q[i * 3 + 2] -= FR.nz * m;
            if (m > G.cut && p[i * 3 + 1] < -30) deep[i] = 1;
          }
        }
        for (let t = 0; t < I.length; t += 3)
          if (!(deep[I[t]] && deep[I[t + 1]] && deep[I[t + 2]])) {
            o[c++] = I[t];
            o[c++] = I[t + 1];
            o[c++] = I[t + 2];
          }
        const { was = p, wasI = I } = P;
        return { ...P, was, wasI, pos: q, idx: o.slice(0, c) };
      }
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t] * 3;
        if (at(p[a], p[a + 1], p[a + 2]) > 0.8) continue;
        o[c++] = I[t];
        o[c++] = I[t + 1];
        o[c++] = I[t + 2];
      }
      return { ...P, idx: o.slice(0, c) };
    })
    .filter((P) => P.idx.length);
}
