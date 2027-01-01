import { MAT, SHAPE } from '../kit.js';
import { CROSS } from '../site.js';
export const S0 = -200;
export function takeTrack(W, E, line) {
  const s0 = Math.max(S0, Math.ceil(line[0] / 40) * 40),
    s1 = Math.min(E.ballastGap[0], CROSS.s0);
  if (s1 - s0 < 20) return null;
  const inR = (s) => s >= s0 && s < s1;
  const T = { s0, s1, W, E, ties: [], bed: [] };
  const keep = [];
  for (const p of W.parts) {
    if (p.track && !p.flex && inR(p.s) && (p.mat === MAT.WOOD || p.mat === MAT.IRON || p.mat === MAT.BALLAST)) {
      if (p.mat === MAT.WOOD && p.shape === SHAPE.TIE) T.ties.push(p);
      continue;
    }
    keep.push(p);
  }
  W.parts = keep;
  T.ties.sort((a, b) => a.s - b.s);
  for (const m of W.meshes.values()) {
    if (m.key[0] !== 't' || !m.i.length) continue;
    const c0 = +m.key.slice(1) * 40;
    if (!(c0 >= s0 && c0 < s1)) continue;
    const rest = [],
      V = m.v;
    for (let k = 0; k < m.i.length; k += 3) {
      const a = m.i[k] * 16,
        b = m.i[k + 1] * 16,
        c = m.i[k + 2] * 16,
        mat = V[a + 8];
      const sm = (V[a + 3] + V[b + 3] + V[c + 3]) / 3;
      if ((mat === MAT.BALLAST || mat === MAT.RAIL) && sm < s1 + 0.01 && V[a + 15] < -9000) {
        if (mat === MAT.BALLAST && m.lod === 0) T.bed.push(V, a, b, c);
        continue;
      }
      rest.push(m.i[k], m.i[k + 1], m.i[k + 2]);
    }
    m.i = rest;
  }
  return T;
}
