import { ORGANS } from './organs.js';

export const encodeClass = (k, along = 0.5) => (k + 0.04 + 0.92 * Math.min(1, Math.max(0, along))) / 16;

const BY = {
  1: [12, 14, 14],
  2: [12, 12, 13],
  3: [12, 13, 14],
  4: [9, 10, 10],
  5: [15, 9, 9],
  6: [5, 7, 8],
  7: [7, 8, 8],
  8: [1, 1, 13],
  9: [13, 13, 14],
  10: [0, 0, 1],
  11: [15, 15, 12],
  12: [11, 11, 11],
  13: [2, 2, 2],
  14: [6, 6, 7],
  15: [4, 11, 11],
  16: [3, 3, 3],
  17: [5, 5, 7],
  18: [15, 15, 15],
  19: [4, 4, 4],
  20: [6, 7, 8],
  21: [4, 4, 7],
  22: [15, 15, 15],
  23: [12, 13, 14],
};

const hsh = (x) => {
  const s = Math.sin(x * 127.1 + 3.7) * 43758.5453;
  return s - Math.floor(s);
};

export const moves = (p) =>
  p.geometry?.wind && !p.skin && (p.mat === 'leaf' || p.mat === 'bark' || p.mat === 'blade' || p.far);
const pw = (x) => x * Math.sqrt(Math.sqrt(x) * x),
  key = (ph) => Math.round(ph * 4096);

export function choose(size, stiff, cls, wood, u) {
  const c = BY[cls];
  if (c) {
    const k = c[size < 0.55 ? 0 : size < 1.2 ? 1 : 2];
    return u < 0.6 || k === 3 || k === 2 ? k : near[k][((u * 7) | 0) % 2];
  }
  const soft = Math.min(1, Math.max(0, 1 - stiff * 1.25));
  if (wood && size > 1.6)
    return size > 4 && stiff < 0.7
      ? [14, 13, 9][(u * 3) | 0]
      : stiff > 0.7
        ? [11, 12, 13][(u * 3) | 0]
        : [7, 8, 12, 13][(u * 4) | 0];
  if (size < 0.4) return soft > 0.6 ? [0, 3, 1][(u * 3) | 0] : [5, 3, 4, 6][(u * 4) | 0];
  if (size < 1.1) return soft > 0.6 ? [1, 0, 4, 2][(u * 4) | 0] : [6, 7, 4, 12][(u * 4) | 0];
  return soft > 0.55 ? [8, 7, 12, 2][(u * 4) | 0] : [8, 9, 10, 12][(u * 4) | 0];
}
const near = [
  [1, 3],
  [0, 3],
  [2, 2],
  [3, 3],
  [6, 7],
  [6, 4],
  [5, 7],
  [8, 6],
  [9, 7],
  [10, 8],
  [9, 8],
  [6, 12],
  [13, 7],
  [12, 14],
  [13, 9],
  [11, 6],
];

export function survey(parts) {
  const G = new Map(),
    local = new Map();
  for (const p of parts) {
    if (!moves(p)) continue;
    const g = p.geometry,
      W = g.wind,
      P = g.position,
      E = g.extra,
      n = P.length / 3,
      M = p.instances ? new Map() : G;
    if (p.instances) local.set(g, M);
    const leaf = p.mat !== 'bark',
      step = n > 4000 ? 3 : 1,
      inst = p.instances;
    const sc = inst ? Math.hypot(inst[0], inst[1], inst[2]) || 1 : 1;
    let last = -1,
      e;
    for (let i = 0; i < n; i += step) {
      const o = i * 4;
      if (W[o] <= 0 && W[o + 2] <= 0) continue;
      const k = key(W[o + 1]);
      if (k !== last) {
        last = k;
        e = M.get(k);
        if (!e)
          M.set(
            k,
            (e = {
              k,
              mx: 0,
              st: 0,
              fl: 0,
              n: 0,
              lo: [1e9, 1e9, 1e9],
              hi: [-1e9, -1e9, -1e9],
              cls: 0,
              wood: false,
              sc,
            }),
          );
      }
      if (W[o] > e.mx) e.mx = W[o];
      if (W[o + 2] > e.fl) e.fl = W[o + 2];
      e.st += W[o + 3];
      e.n++;
      for (let a = 0; a < 3; a++) {
        const v = P[i * 3 + a];
        if (v < e.lo[a]) e.lo[a] = v;
        if (v > e.hi[a]) e.hi[a] = v;
      }
      if (!leaf) e.wood = true;
      else if (!e.cls && E && E[o + 2] >= 32) e.cls = Math.floor(E[o + 2] / 32);
    }
  }
  const done = (M, inst) => {
    for (const e of M.values()) {
      const ex = [0, 1, 2].map((a) => (e.hi[a] - e.lo[a]) * e.sc),
        size = inst ? Math.max(...ex) : Math.min(Math.max(ex[1], Math.max(ex[0], ex[2]) * 0.8), 6);
      const st = e.st / e.n,
        u = hsh(e.k + e.lo[0]);
      e.c = choose(size, st, e.cls, e.wood, u);
      const [reach, , , d] = ORGANS[e.c];
      const phys = d * Math.pow(Math.min(Math.max(size, 0.2), 3) / reach, 0.6) * reach,
        asked = Math.min(0.28 * e.mx * e.mx + 0.08 * e.mx, 0.22) * 0.75;
      const top = Math.min(
        0.2,
        0.22 * Math.max(size, 0.25),
        Math.sqrt(Math.max(asked, 1e-4) * phys) * (0.85 + 0.3 * hsh(e.k * 1.7)),
      );
      e.imx = Math.max(e.mx, 1e-3);
      e.gain = e.mx > 0 ? top / AMP : 0;
    }
  };
  done(G, false);
  for (const M of local.values()) done(M, true);
  const seen = new Set();
  for (const p of parts)
    if (p.anchors)
      p.anchors = p.anchors.map((a) => {
        const w = a.wind || [a.sway || 0, a.phase || 0, 0, a.stiff ?? 0.5],
          e = (p.instances ? local.get(p.geometry) : G)?.get(key(w[1]));
        return {
          ...a,
          wind: e
            ? [Math.min(1, e.gain * pw(Math.min(1, w[0] / e.imx))), w[1], w[2], encodeClass(e.c, w[0] / e.imx)]
            : [w[0] * (a.rig ? 0 : 0.3), w[1], w[2], encodeClass(7)],
        };
      });
  for (const p of parts) {
    if (!moves(p)) continue;
    const g = p.geometry,
      M = p.instances ? local.get(g) : G;
    if (seen.has(g.wind)) continue;
    seen.add(g.wind);
    const W = g.wind,
      E = g.extra,
      U = g.uv,
      fix = p.mat === 'leaf' && E && U;
    let last = -1,
      e;
    for (let o = 0; o < W.length; o += 4) {
      if (W[o] <= 0 && W[o + 2] <= 0) continue;
      const k = key(W[o + 1]);
      if (k !== last) {
        last = k;
        e = M.get(k);
      }
      if (!e) {
        W[o] = Math.min(1, W[o] * 0.3);
        W[o + 3] = encodeClass(7);
        continue;
      }
      if (fix && E[o] < 3 && E[o + 2] < 32) {
        const v = U[o / 2 + 1];
        if (v > 0 && v <= 1) W[o + 2] = Math.max(W[o + 2], 0.25 * v * v * Math.min(1, W[o] * 5));
      }
      const al = W[o] / e.imx;
      W[o] = Math.min(1, e.gain * pw(al));
      W[o + 3] = encodeClass(e.c, al);
    }
  }
  for (const p of parts) {
    const K = p.perf,
      W = p.geometry?.wind;
    if (!K?.boxes || !moves(p) || K.boxes.length !== K.n * 8) continue;
    for (let c = 0; c < K.n; c++) {
      let m = K.boxes[c * 8 + 6];
      const st = K.ranges.length / K.n,
        s0 = K.ranges[c * st],
        n = K.ranges[c * st + 1];
      for (let i = s0; i < s0 + n; i++) {
        const v = Math.min(1.07, W[K.index[i] * 4] * 1.4);
        if (v > m) m = v;
      }
      K.boxes[c * 8 + 6] = m;
    }
  }
  const hist = new Array(16).fill(0);
  for (const e of G.values()) hist[e.c]++;
  return hist;
}
export const AMP = 0.25;
