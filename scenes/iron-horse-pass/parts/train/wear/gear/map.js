import { LOCO as L } from '../../model/locoSpec.js';
import { WHEEL, driverSpec } from '../../model/locoWheel.js';
export const AW = 2048,
  AH = 2048;
const W = [-0.76, 0.76, 0.76, -0.76],
  C = [-0.22, 0.27, 1.88, -0.23];
export const CYL = { r: L.cylR, y: L.R, z: L.cylZ, hl: L.cylLen / 2 };
export const CHEST = { r: 0.24, y: L.R + 0.58, z: L.cylZ - 0.02, hl: L.cylLen / 2 - 0.02 };
const defs = [
  ['w0', W, 260],
  ['w1', W, 260],
  ['w2', W, 260],
  ['main', [-0.28, 0.3, 3.46, -0.27], 400],
  ['c0', C, 420],
  ['c1', C, 420],
  ['c2', C, 420],
  ['cyl', [-0.49, -0.7, 0.49, 0.7], 380],
  ['chest', [-0.49, -0.44, 0.49, 0.36], 380],
  ['xh', [-0.4, 0.2, 0.38, -0.36], 420],
  ['link', [-0.16, 0.42, 0.18, -0.7], 360],
  ['ecc', [-0.1, 0.1, 2.06, -0.1], 400],
  ['rad', [-0.08, 0.09, 1.5, -0.09], 400],
  ['lev', [-0.08, 0.09, 1.03, -0.09], 400],
  ['guide', [-6.32, 1.1, -4.5, 0.4], 340],
  ['frame', [-7.46, 2.2, -5.2, 1.26], 340],
  ['pump', [-10.95, 3.1, -10.15, 1.58], 340],
  ['cover', [-0.45, 0.45, 0.45, -0.45], 300],
];
const list = defs.map(([n, e, d]) => ({
  n,
  e,
  d,
  w: Math.ceil((Math.abs(e[2] - e[0]) * d) / 8) * 8,
  h: Math.ceil((Math.abs(e[3] - e[1]) * d) / 8) * 8,
}));
list.sort((a, b) => b.h - a.h);
export const CH = {};
{
  const sky = new Int32Array(AW / 8),
    pad = 1;
  for (const c of list) {
    const cw = c.w / 8 + pad;
    let best = 1e9,
      bx = 0;
    for (let x = 0; x + cw - pad <= sky.length; x++) {
      let y = 0;
      for (let k = 0; k < cw - pad; k++) y = Math.max(y, sky[x + k]);
      if (y < best) {
        best = y;
        bx = x;
      }
    }
    for (let k = 0; k < cw && bx + k < sky.length; k++) sky[bx + k] = best + c.h + 8;
    c.r = [bx * 8, best, c.w, c.h];
    c.e = [
      c.e[0],
      c.e[1],
      c.e[0] + (Math.sign(c.e[2] - c.e[0]) * c.w) / c.d,
      c.e[1] + (Math.sign(c.e[3] - c.e[1]) * c.h) / c.d,
    ];
    CH[c.n] = c;
  }
}
export const SLOPE = 0.5;
export const TILE = { m: 1.6, n: 768 };
export const FIT = {
  feeds: [
    [-0.2, 0.16],
    [0.22, 0.16],
  ],
  tee: [-0.3, 0.12],
  plate: [0.02, 0.27, 0.08, 0.045],
  lap: 0.4,
};
export const WT = { fit: 100, pipe: 101, bev: 102, wall: 103 };
export const HEFT = { link: 1.2, spoke: 1.17, weight: [2.18, 0.27], weightMain: [2.4, 0.3] };
export const ROD = {
  cpl: { h: 0.128, fl: 0.046, R: 0.185, Rb: 0.2, e: 0.36 },
  main: { x0: 0.3, h0: 0.178, h1: 0.118, fl: 0.058, R: 0.245, e0: 0.52, e1: 0.58 },
};
export const heavySpec = (idx, side) => {
  const D = driverSpec(idx, side),
    [span, depth] = D.main ? HEFT.weightMain : HEFT.weight;
  return { ...D, span, depth };
};
const RIN = L.R - WHEEL.tyre - WHEEL.rim;
export const weightArc = (D) => {
  const r0 = RIN - D.depth,
    rh = RIN - 0.045,
    a = D.span / 2,
    hx = rh * Math.cos(a),
    c = (rh * rh - r0 * r0) / (2 * (hx - r0));
  return { c, R: r0 - c };
};
export const weightIn = (D, u) => {
  const { c, R } = weightArc(D),
    b = c * Math.cos((u * D.span) / 2),
    r = b + Math.sqrt(b * b - c * c + R * R);
  const e = Math.max(0, (Math.abs(u) - 0.86) / 0.14);
  return r + (RIN + 0.012 - r) * (1 - Math.sqrt(Math.max(0, 1 - e * e)));
};
