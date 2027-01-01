import * as C from '../../../b/clayA-plan.js';
export const { U, OX, OZ, FL, BASE } = C;

export const TS = 128,
  MW = 384,
  MH = 512,
  MX = 8,
  MY = 144;
export const R = {
  h: [-64, 48],
  t: [-0.2, 0.2],
  gap: [0, 0.016],
  jd: [0, 32],
  bev: [0, 0.03],
  crown: [-6, 6],
  own: [-24, 24],
  st: [-32, 32],
  bed: [-64, 48],
  g: [-0.25, 0.25],
  col: [0, 0.4],
};
export const dec = (q, [a, b]) => a + ((b - a) * q) / 255;
const ONE = [0, 1];

export const FIELDS = [
  ['dh', R.h],
  ['dta', R.t],
  ['dtb', R.t],
  ['gap', R.gap],
  ['jd', R.jd],
  ['bev', R.bev],
  ['crown', R.crown],
  ['chip', null],
  ['own', R.own],
  ['wear', ONE],
  ['rough', ONE],
  ['free', ONE],
  ['s0', R.st],
  ['s1', R.st],
  ['s2', R.st],
  ['s3', R.st],
  ['s4', R.st],
  ['s5', R.st],
  ['cr', R.col],
  ['cg', R.col],
  ['cb', R.col],
  ['ex', ONE],
  ['ey', ONE],
  ['ew', ONE],
];
export const NF = FIELDS.length;

export const plane = (P, a, b) => P.h + (P.ta * (a - U) + P.tb * (b - U / 2)) * 1000;
export function toLocal(P, x, z) {
  const [gi, gj] = C.toG(x, z),
    a = (gi - P.i) * U,
    b = (gj - P.j) * U;
  return P.dir ? [b, a] : [a, b];
}

export const REC = NF + 6;

export function decode(b64, d = 1) {
  const s = atob(b64),
    W = REC,
    T = new Map(),
    old = C.pavers();
  for (let o = 0; o + W <= s.length; o += W) {
    const i = s.charCodeAt(o) - 64,
      j = s.charCodeAt(o + 1) - 64,
      O = old.get(C.key(i, j));
    if (!O) continue;
    const q = (c) => s.charCodeAt(o + 2 + NF + c);
    const P = {
      i,
      j,
      dir: O.dir,
      x: O.x,
      z: O.z,
      old: { h: dec(q(1), C.Q.h), ta: dec(q(2), C.Q.t), tb: dec(q(3), C.Q.t), own: O.own, crown: O.crown },
    };
    FIELDS.forEach(([k, r], c) => {
      const v = s.charCodeAt(o + 2 + c);
      P[k] = r ? dec(v, r) : v;
    });
    P.ew = (s.charCodeAt(o + 1 + NF) * 256 + q(0)) / 65535;
    place(P, d);
    T.set(C.key(i, j), P);
  }
  return T;
}

export const grow = (own, d) => (d <= 1 ? d : 1 + (d - 1) * (0.3 + 0.9 * C.ss(6, 11, Math.abs(own))));
export function place(P, d = 1) {
  const O = P.old,
    g = grow(P.own, d),
    b = Math.min(d, 1);
  P.d = b;
  P.g = g;
  P.h = O.h + (P.dh - P.own) * b + P.own * g;
  P.ta = O.ta + P.dta * g;
  P.tb = O.tb + P.dtb * g;
  return P;
}
