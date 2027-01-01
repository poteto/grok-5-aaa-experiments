//
import { FSCOL, colShape, colStem, colSpeed, colHead, colLobes, colCluster } from './fume-shape-col.js';
import {
  FSBODY,
  lifeOf,
  extendLife,
  bodyShape,
  bodyHeads,
  bodyView,
  bodyHead,
  bodyCluster,
} from './fume-shape-body.js';
export const FSC = { fShape: 1, ...FSCOL, ...FSBODY };
export const fsLife = lifeOf;
export const fsShape = (S, P, KEYS) => {
  if (P.fShape > 0) {
    colShape(S, P, KEYS);
    extendLife(S, P, KEYS, 0.45, 6);
    bodyShape(S, P, KEYS);
  }
};
export const fsView = bodyView,
  fsHeads = bodyHeads;
export const fsStem = (U, O, P, FV, s) => {
  colSpeed(s.spd);
  colStem(U, O, P, FV);
};
export const fsHead = (rec, age, P, FV, h) => {
  if (P.fShape > 0) {
    bodyHead(rec, h, age, P, FV);
    colHead(rec, age, P, FV);
  }
};
export const fsCluster = (c, s, age, q, x, y, z, r, st, w, fr, P, rf) =>
  bodyCluster(colCluster(c, s, age, q, x, y, z, r, st, w, fr, P, rf), c, s, age, q, fr, P);
export const fsLobes = (D, n, P, FV, t, fr, ...a) => {
  if (!(P.fShape > 0)) return n;
  return colLobes(D, n, P, FV, t, fr, ...a);
};
