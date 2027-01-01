import { dist as edgeDist, trimPiece } from '../edge.js';
export { edgeDist };
export const trim = (P) => {
  const p = P.pos;
  let x = 1e9,
    z = 1e9,
    ok = 0;
  for (let i = 0; i < p.length; i += 3) {
    if (Math.abs(p[i] - x) + Math.abs(p[i + 2] - z) < ok) continue;
    x = p[i];
    z = p[i + 2];
    ok = edgeDist(x, z);
    if (ok <= 0) return trimPiece(P);
    ok -= 3;
  }
  return P;
};
