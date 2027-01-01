import { ST, mix, ss } from './mesh.js';
export const KIND = { leaf: 13, twig: 15 };

export function chainOf(K) {
  if (K.chain) return K.chain;
  const d = K.d,
    map = new Int32Array(K.n).fill(-1),
    used = [],
    levels = [];
  for (let l = 0; l < 4; l++) {
    const I = K.L[l],
      idx = new Uint32Array(I.length);
    for (let i = 0; i < I.length; i++) {
      let m = map[I[i]];
      if (m < 0) {
        m = map[I[i]] = used.length;
        used.push(I[i]);
      }
      idx[i] = m;
    }
    levels.push({ index: idx, error: K.err[l], tris: I.length / 3 });
  }
  const nv = used.length,
    G = {
      position: new Float32Array(nv * 3),
      normal: new Float32Array(nv * 3),
      uv: new Float32Array(nv * 2),
      color: new Float32Array(nv * 4),
      wind: new Float32Array(nv * 4),
      extra: new Float32Array(nv * 4),
      index: levels[0].index,
    };
  const kind = KIND[K.kind],
    leaf = K.kind === 'leaf',
    H = Math.min(0.03, Math.max(0.01, K.hi[1])),
    down = K.o?.flip ? 0 : 1;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  let aoSum = 0,
    aoN = 0;
  for (let v = 0; v < nv; v++) {
    const k = used[v] * ST,
      face = Math.round(d[k + 13]);
    for (let a = 0; a < 3; a++) {
      G.position[v * 3 + a] = d[k + a];
      G.normal[v * 3 + a] = d[k + 3 + a];
      if (!(leaf && face === 3)) {
        lo[a] = Math.min(lo[a], d[k + a]);
        hi[a] = Math.max(hi[a], d[k + a]);
      }
    }
    G.uv[v * 2] = d[k + 6];
    G.uv[v * 2 + 1] = d[k + 7];
    let cr = d[k + 8],
      cg = d[k + 9],
      cb = d[k + 10],
      ao = 0.85;
    if (leaf) {
      ao = mix(0.55, 1, ss(0, H, d[k + 1]));
      if (face === down) {
        cr *= 0.85;
        cg *= 0.9;
        cb *= 0.98;
        ao *= 0.7;
      } else if (face >= 2) {
        cr *= 0.6;
        cg *= 0.6;
        cb *= 0.6;
      }
      G.wind[v * 4 + 3] = Math.min(1, Math.abs(d[k + 6]) / K.o.hw);
    }
    G.color[v * 4] = cr;
    G.color[v * 4 + 1] = cg;
    G.color[v * 4 + 2] = cb;
    G.color[v * 4 + 3] = ao;
    G.wind[v * 4] = d[k + 11];
    G.wind[v * 4 + 1] = d[k + 12];
    G.wind[v * 4 + 2] = d[k + 14];
    G.extra[v * 4] = kind + face * 0.1;
  }
  for (const v of levels[1].index)
    if (Math.round((G.extra[v * 4] - kind) * 10) === 1 - down) {
      aoSum += G.color[v * 4 + 3];
      aoN++;
    }
  const ctr = [0, 1, 2].map((a) => (K.lo[a] + K.hi[a]) / 2);
  return (K.chain = {
    name: K.name,
    kind: K.kind,
    geometry: G,
    levels,
    lo,
    hi,
    ao: aoN ? aoSum / aoN : 0.8,
    sphere: [...ctr, Math.hypot(K.hi[0] - K.lo[0], K.hi[1] - K.lo[1], K.hi[2] - K.lo[2]) / 2],
    keep: ['extra.x'],
  });
}
