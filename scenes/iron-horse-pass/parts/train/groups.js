//
import { VSTRIDE } from './model/geo.js';

export const GROUPS = {
  loco: [
    { name: 'gear', ids: [3, 4], mats: ['steel', 'gear', 'tyre', 'paintBlack'], wide: ['metal'] },
    { name: 'misc', ids: null, mats: ['metal'], wide: ['metal'] },
  ],
  cars: [
    { name: 'wood', ids: [7, 10, 13], mats: ['woodPaint', 'timber', 'deck', 'roof', 'glass'], wide: ['metal', 'wood'] },
    { name: 'cloth', ids: [20], mats: ['canvas', 'canvasFlap', 'sacking', 'rope', 'glass'], wide: ['metal', 'cloth'] },
    { name: 'logs', ids: [14, 19], mats: ['log', 'glass'], wide: ['metal', 'wood'] },
    {
      name: 'iron',
      ids: null,
      mats: ['paint', 'paintBlack', 'gear', 'tyre', 'brass', 'copper', 'coal', 'glass', 'castIron', 'iron'],
      wide: ['metal'],
    },
  ],
};
const table = (G) => {
  const t = new Uint8Array(256).fill(G.length - 1);
  G.forEach((g, i) => {
    for (const k of g.ids || []) t[k] = i;
  });
  return t;
};
const T = [table(GROUPS.loco), table(GROUPS.cars)];

/*                                                                                   */
export function groupMesh(mesh, v) {
  const t = T[v ? 1 : 0],
    G = (v ? GROUPS.cars : GROUPS.loco).length,
    P = mesh.packed,
    I = mesh.idx.a,
    n = mesh.idx.n;
  //
  const key = new Uint16Array(n / 3),
    cnt = new Uint32Array(256 * 8 + 1);
  for (let i = 0; i < n / 3; i++) {
    const o = I[i * 3] * VSTRIDE + 32,
      m = P[o];
    const k = (!v && m === 2 && P[o + 1] === 3 ? 0 : t[m]) * 256 + Math.min(31, m) * 8 + Math.min(7, P[o + 1]);
    key[i] = k;
    cnt[k + 1]++;
  }
  for (let k = 0; k < 2048; k++) cnt[k + 1] += cnt[k];
  const out = [];
  for (let g = 0; g < G; g++) out.push([cnt[g * 256] * 3, (cnt[g * 256 + 256] - cnt[g * 256]) * 3]);
  const R = new Uint32Array(n);
  for (let i = 0; i < n / 3; i++) {
    const o = cnt[key[i]]++ * 3;
    R[o] = I[i * 3];
    R[o + 1] = I[i * 3 + 1];
    R[o + 2] = I[i * 3 + 2];
  }
  mesh.idx = { a: R, n };
  return out;
}
