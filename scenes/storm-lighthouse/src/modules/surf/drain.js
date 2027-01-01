import { clamp } from '../../lib/math.js';
import { makeNoise } from '../../lib/noise.js';

export const BAND = 34;
export const TOPY = 22;

const NB = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export function buildDrainage(G, stations, seed) {
  const { n, cell, h } = G,
    N = n * n;
  const noise = makeNoise(seed * 13 + 5);
  const owner = new Int32Array(N).fill(-1),
    cost = new Float32Array(N).fill(1e9);
  const Q = 0.5,
    nb = 400,
    buckets = Array.from({ length: nb }, () => []);
  const push = (o, c) => {
    const b = Math.min(nb - 1, (c / Q) | 0);
    buckets[b].push(o);
  };
  for (const s of stations) {
    const ci = G.idx(s.x),
      cj = G.idx(s.z),
      r = Math.ceil((s.sp * 0.8) / cell);
    for (let dj = -r; dj <= r; dj++)
      for (let di = -r; di <= r; di++) {
        const i = clamp(ci + di, 1, n - 2),
          j = clamp(cj + dj, 1, n - 2),
          o = j * n + i;
        const c = Math.hypot(di, dj) * cell * 0.5;
        if (h[o] < 9 && c < cost[o]) {
          cost[o] = c;
          owner[o] = s.id;
          push(o, c);
        }
      }
  }
  const cells = [];
  const done = new Uint8Array(N);
  for (let b = 0; b < nb; b++)
    for (let q = 0; q < buckets[b].length; q++) {
      const o = buckets[b][q];
      if (done[o]) continue;
      done[o] = 1;
      cells.push(o);
      const i = o % n,
        j = (o / n) | 0;
      if (i < 2 || j < 2 || i > n - 3 || j > n - 3) continue;
      for (let k = 0; k < 8; k++) {
        const p = o + NB[k][0] + NB[k][1] * n;
        if (done[p]) continue;
        const len = cell * (k < 4 ? 1 : 1.414),
          dh = h[p] - h[o];
        const c = cost[o] + len + Math.max(0, dh) * 0.35 + Math.max(0, -dh - 1) * (h[p] > 0 ? 2 : 0);
        const lim = G.dist[o] > 0 ? 14 : BAND * 1.3;
        if (c < cost[p] && c < lim && h[p] < TOPY + 6) {
          cost[p] = c;
          owner[p] = owner[o];
          push(p, c);
        }
      }
    }
  const R = new Float32Array(N);
  const land = [];
  for (const o of cells) {
    R[o] = h[o];
    if (h[o] > -3) {
      const x = G.pos(o % n),
        z = G.pos((o / n) | 0);
      R[o] = h[o] + noise.noise2(x / 6.5, z / 6.5) * 0.35;
      land.push(o);
    }
  }
  for (let o = 0; o < N; o++) if (!done[o]) R[o] = h[o];
  const sorted = Int32Array.from(land).sort((a, b) => R[b] - R[a]);
  const acc = new Float32Array(N),
    len = new Float32Array(N);
  const speed = (sl) => clamp(2.2 + 5 * Math.sqrt(sl), 2, 9);
  for (const o of sorted) {
    let best = 0,
      r = -1;
    for (let k = 0; k < 8; k++) {
      const p = o + NB[k][0] + NB[k][1] * n,
        d = (R[o] - R[p]) / (cell * (k < 4 ? 1 : 1.414));
      if (d > best) {
        best = d;
        r = p;
      }
    }
    const w = h[o] < TOPY ? 1 : 0;
    acc[o] += w * cell * cell;
    if (r < 0) continue;
    const d = Math.hypot(cell, h[o] - h[r]);
    const tt = d / speed(best);
    len[r] = Math.max(len[r], Math.min(len[o] + tt, 3));
    acc[r] += acc[o];
  }
  const gl = new Float32Array(N);
  for (const o of land) {
    let m = 0;
    const r = Math.max(3, Math.round(3 / cell));
    for (let k = 0; k < 8; k++) m += h[clamp(o + (NB[k][0] + NB[k][1] * n) * r, 0, N - 1)] / 8;
    gl[o] = m - h[o];
  }
  const chan = new Float32Array(N);
  for (const o of land) chan[o] = Math.log2(1 + acc[o]) / 8;
  const data = new Float32Array(N * 4);
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const o = j * n + i;
      data[o * 4] = h[o];
      data[o * 4 + 1] = done[o] ? cost[o] : 60;
      if (!done[o]) continue;
      let c = chan[o] * 0.8,
        l = len[o],
        sc = 0;
      for (let k = 0; k < 8; k++) {
        const p = o + NB[k][0] + NB[k][1] * n;
        c = Math.max(c, chan[p] * 0.6);
        sc += chan[p] / 8;
        l = Math.max(l, len[p] * 0.8);
      }
      c = 0.5 * c + 0.7 * sc;
      data[o * 4 + 2] = clamp(c * 0.75 + clamp(gl[o] / 2.5, -0.3, 0.6), 0, 1.5);
      data[o * 4 + 3] = l;
    }
  for (let o = 0; o < N; o++)
    if (data[o * 4 + 1] === 0 && !done[o]) {
      data[o * 4] = h[o];
      data[o * 4 + 1] = 60;
    }
  const blur = (src, r) => {
    const tmp = new Float32Array(N),
      out = new Float32Array(N),
      inv = 1 / (2 * r + 1);
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += src[j * n + clamp(i, 0, n - 1)];
      for (let i = 0; i < n; i++) {
        tmp[j * n + i] = s * inv;
        s += src[j * n + Math.min(n - 1, i + r + 1)] - src[j * n + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += tmp[clamp(j, 0, n - 1) * n + i];
      for (let j = 0; j < n; j++) {
        out[j * n + i] = s * inv;
        s += tmp[Math.min(n - 1, j + r + 1) * n + i] - tmp[Math.max(0, j - r) * n + i];
      }
    }
    return out;
  };
  const hb = blur(blur(h, 3), 3),
    extra = new Float32Array(N * 4);
  const cIn = Float32Array.from(cost, (c) => Math.min(c, 60)),
    cb = blur(blur(cIn, 3), 3);
  for (let o = n * 2; o < N - n * 2; o++) {
    extra[o * 4] = (hb[o + 2] - hb[o - 2]) / (4 * cell);
    extra[o * 4 + 1] = (hb[o + 2 * n] - hb[o - 2 * n]) / (4 * cell);
    const gx = cb[o + 1] - cb[o - 1],
      gz = cb[o + n] - cb[o - n],
      gl = Math.hypot(gx, gz) + 0.05;
    extra[o * 4 + 2] = gx / gl;
    extra[o * 4 + 3] = gz / gl;
  }
  return { owner, cost, data, extra };
}

export function stationBlend(G, D, m) {
  const f = G.n / m,
    table = new Float32Array(m * m * 8).fill(0),
    out = new Uint32Array(m * m * 8);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const cnt = new Map();
      for (let b = -8; b < f + 8; b += 3)
        for (let a = -8; a < f + 8; a += 3) {
          const o = clamp(j * f + b, 0, G.n - 1) * G.n + clamp(i * f + a, 0, G.n - 1);
          const s = D.owner[o];
          if (s >= 0) cnt.set(s, (cnt.get(s) || 0) + 1 / (1 + 0.03 * ((a - 2) ** 2 + (b - 2) ** 2)));
        }
      if (!cnt.size) continue;
      const top = [...cnt].sort((p, q) => q[1] - p[1]).slice(0, 4);
      const sum = top.reduce((s, p) => s + p[1], 0);
      const o = (j * m + i) * 8;
      for (let k = 0; k < 4; k++) {
        const p = top[k] || [top[0][0], 0];
        out[o + k] = p[0];
        table[o + 4 + k] = p[1] / sum;
      }
    }
  return { ids: out, w: table };
}
