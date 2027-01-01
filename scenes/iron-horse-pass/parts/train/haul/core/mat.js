//
//
//
//
export const HM = 40,
  HV = 41;
export const K = {
  PWOOD: 0, //
  WOOD: 1, //
  PAINT: 2, //
  IRON: 3, //
  METAL: 4, //
  BARK: 5, //
  ENDGRAIN: 6, //
  STONE: 7, //
  CANVAS: 8, //
  SACK: 9, //
  ROPE: 10, //
  ROOF: 11, //
  RUBBER: 12, //
  STRAW: 13, //
  GLASS: 14, //
  GLOW: 15, //
  COAL: 16, //
  PLATE: 17, //
  GRAVEL: 18, //
  BOARDS: 19, //
  SLATS: 20, //
  CLOTH: 21, //
  GLOSS: 22, //
  RUST: 23, //
  PEELED: 24, //
};
export const MOVE = {
  FLUTTER: 1, //
  SWING: 2, //
  JOSTLE: 3, //
  BILLOW: 4, //
  FLAG: 5, //
};

let seedN = 1;
/*                                                                                 */
export function hm(g, kind, col, o = {}) {
  g.m(HM, kind, (o.seed ?? (seedN = (seedN * 73 + 41) & 255)) & 255);
  g.mat[2] = o.wear === undefined ? 0 : Math.max(1, Math.min(255, Math.round(o.wear * 255)));
  g.tint(col[0], col[1], col[2]);
  g.ao(o.ao ?? 1);
  g.a2 = [0, 0];
  g.wear = 0;
  return g;
}
/*                                                                                                            */
export function moving(g, mode, weight, fn, phase = 0.37) {
  const v0 = g.nv;
  fn();
  for (let i = v0; i < g.nv; i++) {
    if (g.M[i * 4] !== HM) continue;
    const wc = g.M[i * 4 + 2] ? 1 + Math.round((g.M[i * 4 + 2] / 255) * 30) : 0;
    g.M[i * 4] = HV;
    g.M[i * 4 + 2] = mode;
    const w = typeof weight === 'function' ? weight([g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]]) : weight;
    g.A2[i * 2] = Math.min(1, Math.max(0, w));
    g.A2[i * 2 + 1] = Math.min(0.999, Math.max(0, phase)) + 2 * wc;
  }
}
/*                                                                       */
export function legacy(g) {
  g.mat = [17, 0, 0, 0];
  g.col = [255, 255, 255, 255];
  g.a2 = [0, 0];
  g.wear = 0;
  g.paintCol = null;
  return g;
}

/*
 */
export function reskin(g, v0, map = defaultMap, v1 = g.nv) {
  for (let i = v0; i < v1; i++) {
    const mid = g.M[i * 4],
      sub = g.M[i * 4 + 1];
    if (mid === HM || mid === HV) continue;
    const c = [g.C[i * 4] / 255, g.C[i * 4 + 1] / 255, g.C[i * 4 + 2] / 255],
      p = [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]];
    const r = map(mid, sub, c, p, g.B[i * 2]);
    if (!r) continue;
    g.M[i * 4] = HM;
    g.M[i * 4 + 1] = r[0];
    g.M[i * 4 + 2] = r[2] === undefined ? 0 : Math.max(1, Math.round(r[2] * 255));
    for (let k = 0; k < 3; k++) g.C[i * 4 + k] = Math.max(0, Math.min(255, r[1][k] * 255));
    g.A2[i * 2] = 0;
    g.A2[i * 2 + 1] = 0;
  }
}
const mulc = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
export function defaultMap(mid, sub, c) {
  switch (mid) {
    case 7:
      return [sub < 2 ? K.BOARDS : K.PWOOD, c];
    case 13:
      return [sub === 3 ? K.SLATS : K.WOOD, mulc(c, [0.62, 0.55, 0.48])];
    case 10:
      return sub >= 2 ? [K.WOOD, [0.5, 0.46, 0.42]] : [K.ROOF, mulc(c, [0.3, 0.28, 0.27])];
    case 2:
    case 8:
      return [mid === 8 ? K.PLATE : K.PAINT, c];
    case 17:
      return [K.IRON, mulc(c, sub === 1 ? [0.3, 0.22, 0.17] : [0.2, 0.19, 0.18])];
    default:
      return null;
  }
}
