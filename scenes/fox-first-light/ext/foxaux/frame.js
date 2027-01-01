import { add, sub, mul, mad, dot, norm, cross } from './v3.js';

export const SKULL = {
  length: 153,
  zygWidth: 80,
  occiput: [2, 48, 0],
  condyle: [4, 17, 10],
  crown: [32, 59, 0],
  meatus: [21, 11, 24],
  hinge: [34, 8, 25],
  angle: [32, -6, 22],
  zyg: [52, 20, 40],
  postorb: [70, 40, 20],
  orbit: [78, 27, 21],
  canthus: [91, 20, 15],
  stop: [112, 29, 0],
  rhinion: [145, 18, 0],
  canine: [140, -2, 11],
  carnassial: [90, -5, 19],
  prosthion: [155, -4, 0],
  chin: [146, -12, 0],
  jawLow: [82, -24, 17],
};

export function makeFrame(o = {}) {
  const s = 0.001 * (o.scale ?? 1),
    a = ((o.pitch ?? 16) * Math.PI) / 180;
  const F = [Math.cos(a), -Math.sin(a), 0],
    U = [Math.sin(a), Math.cos(a), 0],
    W = [0, 0, 1];
  const an = o.anchor || [165, 14, 0],
    at = o.at || [0.436, 0.346, 0];
  const O = mad(mad(at, F, -an[0] * s), U, -an[1] * s);
  const toRest = (p) => [
    O[0] + (F[0] * p[0] + U[0] * p[1]) * s,
    O[1] + (F[1] * p[0] + U[1] * p[1]) * s,
    O[2] + p[2] * s,
  ];
  const toSkull = (p) => {
    const x = p[0] - O[0],
      y = p[1] - O[1];
    return [(x * F[0] + y * F[1]) / s, (x * U[0] + y * U[1]) / s, (p[2] - O[2]) / s];
  };
  const dirRest = (d) => [F[0] * d[0] + U[0] * d[1], F[1] * d[0] + U[1] * d[1], d[2]];
  const dirSkull = (d) => [d[0] * F[0] + d[1] * F[1], d[0] * U[0] + d[1] * U[1], d[2]];
  return { s, mm: s, F, U, W, O, pitch: a, toRest, toSkull, dirRest, dirSkull };
}
