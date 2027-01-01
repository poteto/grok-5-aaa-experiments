import { prepare } from './prep.js';
import { buildTile } from './gen.js';
import { fields } from './field.js';

export function runs(r, off, cap) {
  if (r.nv <= cap) {
    const I = r.I;
    for (let i = 0; i < I.length; i++) I[i] += off;
    return { ...r, runs: [[0, r.nv, 0, I.length]] };
  }
  const I = r.I,
    out = new Uint32Array(I.length),
    map = new Int32Array(r.nv).fill(-1),
    list = [],
    src = [];
  let cur = null;
  const open = (i) => {
    if (cur) {
      for (let k = cur[0]; k < src.length; k++) map[src[k]] = -1;
      cur[1] = src.length - cur[0];
      cur[3] = i - cur[2];
    }
    cur = [src.length, 0, i, 0];
    list.push(cur);
  };
  open(0);
  for (let i = 0; i < I.length; i += 3) {
    if (src.length - cur[0] + 3 > cap) open(i);
    for (let k = 0; k < 3; k++) {
      const v = I[i + k];
      let m = map[v];
      if (m < 0) {
        m = map[v] = src.length - cur[0];
        src.push(v);
      }
      out[i + k] = m + off;
    }
  }
  cur[1] = src.length - cur[0];
  cur[3] = I.length - cur[2];
  const A = new Uint32Array(r.vb),
    B = new Uint32Array(r.xb),
    V = new Uint32Array(src.length * 10),
    X = new Uint32Array(src.length * 8);
  for (let i = 0; i < src.length; i++) {
    const s = src[i];
    for (let k = 0; k < 10; k++) V[i * 10 + k] = A[s * 10 + k];
    for (let k = 0; k < 8; k++) X[i * 8 + k] = B[s * 8 + k];
  }
  return { ...r, vb: V.buffer, xb: X.buffer, I: out, nv: src.length, runs: list };
}

export function makeHost() {
  const objs = new Map();
  return {
    prep(id, src) {
      fields();
      const G = objs.get(id) || prepare(src);
      objs.set(id, G);
      const tiles = G.tiles.map((T) => {
        const idx = new Uint32Array(T.tris.length * 3);
        for (let i = 0; i < T.tris.length; i++) {
          const t = T.tris[i] * 3;
          idx[i * 3] = G.I[t];
          idx[i * 3 + 1] = G.I[t + 1];
          idx[i * 3 + 2] = G.I[t + 2];
        }
        let w = 0;
        const { Q, wid, MS, WM } = G;
        for (let i = 0; i < idx.length; i += 3) {
          const a = wid[idx[i]],
            b = wid[idx[i + 1]],
            c = wid[idx[i + 2]],
            m = WM[a];
          const ux = Q[b * 3] - Q[a * 3],
            uy = Q[b * 3 + 1] - Q[a * 3 + 1],
            uz = Q[b * 3 + 2] - Q[a * 3 + 2],
            vx = Q[c * 3] - Q[a * 3],
            vy = Q[c * 3 + 1] - Q[a * 3 + 1],
            vz = Q[c * 3 + 2] - Q[a * 3 + 2];
          const ar = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
          let e =
            m === 5
              ? 1e3
              : m === 3
                ? 1.3
                : m === 2
                  ? 1.8
                  : m === 1
                    ? 1.1
                    : Math.max(MS[a * 6], MS[a * 6 + 1]) < 0.3
                      ? G.dead
                        ? 1.15
                        : 1.5
                      : 1;
          if (m !== 3 && MS[a * 6 + 4] < 0.02) e = 3;
          else if (G.dead && m < 2 && MS[a * 6 + 2] > 0.9) e *= 3;
          w += ar / (e * e);
        }
        return { c: T.c, r: T.r, area: w, idx };
      });
      return { tiles, rest: G.rest.slice() };
    },
    tile(id, t, level) {
      const G = objs.get(id);
      return runs(buildTile(G, t, level), G.src.off, G.nv);
    },
  };
}
