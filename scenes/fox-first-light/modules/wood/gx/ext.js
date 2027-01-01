import { LIST } from './list.js';
export const EXT = LIST.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
export const merged = (k) => Object.assign({}, ...EXT.map((e) => e[k] || {}));
export const each = (k, ...a) => {
  for (const e of EXT) e[k]?.(...a);
};
export const has = (k) => EXT.some((e) => e[k]);
export function chain(k, g, env) {
  for (const e of EXT) if (e[k]) g = e[k](g, env) || g;
  return g;
}
export const fold = (k, v, x, z, S) => {
  for (const e of EXT) if (e[k]) v = e[k](x, z, v, S);
  return v;
};
export const KNOBS = [];
for (const e of EXT)
  if (e.knobs) {
    let i = e.knobs[0] * 4;
    for (const [n, v] of Object.entries(e.knobs[1])) KNOBS.push([i++, n, v]);
  }

export function sink(g, cap = 20000) {
  let D = new Float32Array(cap * 16),
    n = 0,
    id = (g.plants || 0) + 1;
  const s = {
    plant() {
      return ++id;
    },
    get count() {
      return n;
    },
    put(ax, ay, az, bx, by, bz, ra, rb, c, k = 1, vis = 0.9, mat = 0, sw = 0, op = 1) {
      if ((n + 1) * 16 > D.length) {
        const E = new Float32Array(D.length * 2);
        E.set(D);
        D = E;
      }
      const o = n++ * 16;
      D[o] = ax;
      D[o + 1] = ay;
      D[o + 2] = az;
      D[o + 3] = ra;
      D[o + 4] = bx;
      D[o + 5] = by;
      D[o + 6] = bz;
      D[o + 7] = rb;
      D[o + 8] = c[0] * k;
      D[o + 9] = c[1] * k;
      D[o + 10] = c[2] * k;
      D[o + 11] = vis;
      D[o + 12] = mat;
      D[o + 13] = sw;
      D[o + 14] = id;
      D[o + 15] = op;
    },
    data: () => D.subarray(0, n * 16),
    into(g2 = g) {
      const E = new Float32Array((g2.count + n) * 16);
      E.set(g2.data.subarray(0, g2.count * 16));
      E.set(D.subarray(0, n * 16), g2.count * 16);
      return Object.assign(g2, { data: E, count: g2.count + n, plants: id });
    },
  };
  return s;
}
export function groundApi(hf, N, S, C, L, routeDist) {
  const n = N.n,
    ts = N.size / n,
    h0 = N.size / 2,
    A = hf.near;
  const at = (x, z) =>
    A[Math.min(n - 1, Math.max(0, ((z + h0) / ts) | 0)) * n + Math.min(n - 1, Math.max(0, ((x + h0) / ts) | 0))];
  const each = (x, z, R, fn) => {
    const i0 = Math.max(0, ((x - R + h0) / ts) | 0),
      i1 = Math.min(n - 1, ((x + R + h0) / ts) | 0),
      j0 = Math.max(0, ((z - R + h0) / ts) | 0),
      j1 = Math.min(n - 1, ((z + R + h0) / ts) | 0);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) fn((i + 0.5) * ts - h0, (j + 0.5) * ts - h0, j * n + i);
  };
  return { A, n, ts, h0, aux: hf.nearAux, S, C, L, at, each, routeDist, hf };
}
