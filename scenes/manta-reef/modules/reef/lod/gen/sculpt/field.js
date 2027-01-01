import { len3, clamp } from './core.js';

export function weld(src, I, ranges, close = false) {
  const { F } = src;
  let nt = 0;
  for (const r of ranges) nt += (r.t1 - r.t0) / 3;
  const map = new Map(),
    remap = new Int32Array(src.n).fill(-1);
  const P = [],
    S = [],
    T = new Int32Array(nt * 3),
    O = new Int32Array(nt * 3);
  let n = 0,
    e = 0;
  for (const r of ranges)
    for (let t = r.t0; t < r.t1; t++) {
      const v = I[t];
      let m = remap[v];
      if (m < 0) {
        const x = F[v * 8],
          y = F[v * 8 + 1],
          z = F[v * 8 + 2];
        const key =
          (Math.round(x * 4000) * 73856093) ^ (Math.round(y * 4000) * 19349663) ^ (Math.round(z * 4000) * 83492791);
        m = map.get(key);
        if (
          m === undefined ||
          Math.abs(P[m * 3] - x) + Math.abs(P[m * 3 + 1] - y) + Math.abs(P[m * 3 + 2] - z) > 0.001
        ) {
          m = n++;
          map.set(key, m);
          P.push(x, y, z);
          S.push(v);
        }
        remap[v] = m;
      }
      T[e] = m;
      O[e++] = v;
    }
  let k = 0;
  for (let t = 0; t < e; t += 3)
    if (T[t] !== T[t + 1] && T[t + 1] !== T[t + 2] && T[t] !== T[t + 2]) {
      for (let j = 0; j < 3; j++) {
        T[k + j] = T[t + j];
        O[k + j] = O[t + j];
      }
      k += 3;
    }
  let TT = T.subarray(0, k),
    OO = O.subarray(0, k),
    real = k / 3;
  if (close) {
    const cnt = new Map();
    for (let t = 0; t < k; t += 3)
      for (let j = 0; j < 3; j++) {
        const a = TT[t + j],
          b = TT[t + ((j + 1) % 3)],
          key = a < b ? a * n + b : b * n + a;
        cnt.set(key, (cnt.get(key) || 0) + 1);
      }
    const next = new Map(),
      ov = new Map();
    for (let t = 0; t < k; t += 3)
      for (let j = 0; j < 3; j++) {
        const a = TT[t + j],
          b = TT[t + ((j + 1) % 3)],
          key = a < b ? a * n + b : b * n + a;
        if (cnt.get(key) === 1) {
          next.set(a, b);
          ov.set(a, OO[t + j]);
        }
      }
    const T2 = Array.from(TT),
      O2 = Array.from(OO),
      seen = new Set();
    for (const s0 of next.keys()) {
      if (seen.has(s0)) continue;
      const loop = [];
      let v = s0;
      while (v !== undefined && !seen.has(v)) {
        seen.add(v);
        loop.push(v);
        v = next.get(v);
      }
      if (loop.length < 3) continue;
      let cx = 0,
        cy = 0,
        cz = 0;
      for (const q of loop) {
        cx += P[q * 3];
        cy += P[q * 3 + 1];
        cz += P[q * 3 + 2];
      }
      const m = n++;
      P.push(cx / loop.length, cy / loop.length, cz / loop.length);
      S.push(ov.get(loop[0]));
      for (let q = 0; q < loop.length; q++) {
        const a = loop[q],
          b = loop[(q + 1) % loop.length];
        T2.push(b, a, m);
        O2.push(ov.get(b), ov.get(a), ov.get(a));
      }
    }
    TT = new Int32Array(T2);
    OO = new Int32Array(O2);
  }
  const W = { n, nt: TT.length / 3, real, P: new Float32Array(P), S: new Int32Array(S), T: TT, O: OO };
  const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++)
    for (let a = 0; a < 3; a++) {
      const v = W.P[i * 3 + a];
      if (v < box[a]) box[a] = v;
      if (v > box[a + 3]) box[a + 3] = v;
    }
  W.box = box;
  const FN = new Float32Array(W.nt * 4),
    VN = new Float32Array(n * 3);
  let area = 0;
  const Q = W.P;
  for (let t = 0; t < W.nt; t++) {
    const a = W.T[t * 3] * 3,
      b = W.T[t * 3 + 1] * 3,
      c = W.T[t * 3 + 2] * 3;
    const ux = Q[b] - Q[a],
      uy = Q[b + 1] - Q[a + 1],
      uz = Q[b + 2] - Q[a + 2],
      vx = Q[c] - Q[a],
      vy = Q[c + 1] - Q[a + 1],
      vz = Q[c + 2] - Q[a + 2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const l = len3(nx, ny, nz) || 1e-12;
    nx /= l;
    ny /= l;
    nz /= l;
    FN[t * 4] = nx;
    FN[t * 4 + 1] = ny;
    FN[t * 4 + 2] = nz;
    FN[t * 4 + 3] = l / 2;
    if (t < real) area += l / 2;
    for (let j = 0; j < 3; j++) {
      const p = W.T[t * 3 + j] * 3,
        q = W.T[t * 3 + ((j + 1) % 3)] * 3,
        r = W.T[t * 3 + ((j + 2) % 3)] * 3;
      const ax = Q[q] - Q[p],
        ay = Q[q + 1] - Q[p + 1],
        az = Q[q + 2] - Q[p + 2],
        bx = Q[r] - Q[p],
        by = Q[r + 1] - Q[p + 1],
        bz = Q[r + 2] - Q[p + 2];
      const w = Math.acos(clamp((ax * bx + ay * by + az * bz) / (len3(ax, ay, az) * len3(bx, by, bz) || 1), -1, 1));
      VN[p] += nx * w;
      VN[p + 1] += ny * w;
      VN[p + 2] += nz * w;
    }
  }
  for (let i = 0; i < n * 3; i += 3) {
    const l = len3(VN[i], VN[i + 1], VN[i + 2]) || 1;
    VN[i] /= l;
    VN[i + 1] /= l;
    VN[i + 2] /= l;
  }
  W.FN = FN;
  W.VN = VN;
  W.area = area;
  const TT2 = W.T,
    ne = W.nt * 3,
    open = new Uint8Array(ne),
    head = new Int32Array(n).fill(-1),
    hi = new Int32Array(ne),
    next = new Int32Array(ne);
  for (let t = 0; t < ne; t += 3)
    for (let j = 0; j < 3; j++) {
      const o = t + j,
        a = TT2[o],
        b = TT2[t + (j === 2 ? 0 : j + 1)],
        lo = a < b ? a : b,
        up = a < b ? b : a;
      let e = head[lo];
      while (e >= 0 && hi[e] !== up) e = next[e];
      if (e < 0) {
        hi[o] = up;
        next[o] = head[lo];
        head[lo] = o;
        open[o] = 1;
      } else open[e] = 0;
    }
  let nOpen = 0;
  const OV = new Uint8Array(n);
  for (let t = 0; t < ne; t += 3)
    for (let j = 0; j < 3; j++)
      if (open[t + j]) {
        nOpen++;
        OV[TT2[t + j]] = 1;
        OV[TT2[t + (j === 2 ? 0 : j + 1)]] = 1;
      }
  W.open = open;
  W.OV = OV;
  W.nOpen = nOpen;
  return W;
}
