//
import { MAT } from './mats.js';
import { xfT, xfRX, xfRY, xfRZ, xfS, xfMul, roundRect, circlePts } from './geo.js';
import {
  latheX,
  latheZ,
  truckFrame,
  carWheel,
  axle,
  coupler,
  airHose,
  ladder,
  bolt,
  RAIL_C,
  leafSpring,
} from './parts.js';
import { CB, carSpec } from './carKit.js';
import { tankWear, tenderTrucks, knock } from './tenderWear.js';
import { tenderExtras } from './tenderExtras.js';
import * as H from './tenderHero.js';
import { K } from '../hero/locoMap.js';

const TAU = Math.PI * 2;
export const TENDER = carSpec({
  kind: 'tender',
  length: 9.4,
  truckF: 2.0,
  truckR: 7.4,
  truckWB: 1.68,
  wheelR: 0.42,
  pinF: 0.3,
  pinR: 9.0,
});
//

export function buildTender(g, lod, decals) {
  const T = TENDER;
  const X = (s) => -s;
  g.setBone(CB.body);
  const L0 = 0.4,
    L1 = 9.0; //
  const w = 1.5,
    y0 = 1.32,
    y1 = 3.05;
  //
  g.m(MAT.PAINT, 1);
  g.tint(0.1, 0.1, 0.1);
  g.boxMM([X(L1 + 0.05), 1.0, -1.45], [X(L0 - 0.1), 1.32, 1.45], 0.01);
  for (const s of [-1, 1]) g.boxMM([X(L1), 0.98, s * 1.38 - 0.08], [X(L0), 1.32, s * 1.38 + 0.08], 0.01);
  g.boxMM([X(L1 + 0.1), 0.85, -1.5], [X(L1 - 0.1), 1.32, 1.5], 0.015);
  g.boxMM([X(L0 + 0.15), 0.85, -1.3], [X(L0 - 0.12), 1.32, 1.3], 0.015);
  //
  for (const s of [T.truckF, T.truckR]) g.boxMM([X(s) - 0.2, 0.82, -1.2], [X(s) + 0.2, 1.0, 1.2], 0.01);
  //
  g.m(MAT.PLATE, 0);
  g.tint(0.1, 0.1, 0.1);
  g.mat[2] = K.tank;
  const tankLen = L1 - L0;
  const coalEnd = 5.8; //
  //
  roundedTank(g, X(L1), X(L0), y0, y1 - 0.35, w, 0.12);
  g.mat[2] = 0;
  H.tankSides(g);
  H.coping(g);
  H.coal(g);
  H.deck(g);
  g.m(MAT.PLATE, 0);
  g.tint(0.1, 0.1, 0.1);
  g.mat[2] = K.deck;
  g.boxMM([X(L0) - 0.04, y1 - 0.35, -w], [X(L0), y1 + 0.07, -0.45], 0.008);
  g.boxMM([X(L0) - 0.04, y1 - 0.35, 0.45], [X(L0), y1 + 0.07, w], 0.008);
  g.boxMM([X(L0) - 0.6, 1.75, -0.5], [X(L0), 1.8, 0.5], 0.005);
  g.mat[2] = K.board;
  for (let i = 0; i < 3; i++)
    g.boxMM([X(L0) - 0.05, y1 - 0.3 + i * 0.13, -0.45], [X(L0) - 0.01, y1 - 0.19 + i * 0.13, 0.45], 0.005);
  g.mat[2] = 0;
  for (const s of [-1, 1]) {
    g.m(MAT.IRON, 0);
    for (let i = 0; i < 2; i++)
      g.boxMM([X(L0) - 0.3, 0.55 + i * 0.38, s * 1.3 - 0.15], [X(L0) + 0.05, 0.58 + i * 0.38, s * 1.3 + 0.15], 0.004);
    g.boxMM([X(L0) - 0.3, 0.5, s * 1.45 - 0.01], [X(L0) + 0.05, 1.3, s * 1.45 + 0.01], 0.003);
  }
  g.tint([1, 1, 1]);
  //
  airHose(g, [X(L1 + 0.1), 0.95, 0.35], -1, 0.5);
  //
  if (decals) {
    for (const s of [-1, 1]) decals.side(s, X(4.9), 2.26, 3.5, 0.52, w, 'roadTender', [0.95, 0.82, 0.55], 0.03);
    decals.end(-1, X(L1), 2.25, 0, 0.8, 0.4, 'cabNum', [0.9, 0.8, 0.6], 0.05);
  }
  tenderExtras(g, L0, L1, coalEnd, w, y0, y1);
  tenderTrucks(g, T);
  //
  g.setBone(CB.couplerF);
  g.m(MAT.IRON, 1);
  g.boxMM([0, -0.06, -0.08], [0.5, 0.06, 0.08], 0.01); //
  g.setBone(CB.couplerR);
  coupler(g, 0.4); //
  g.boxMM([-0.4, -0.06, -0.06], [0.02, 0.06, 0.06], 0.008);
}

export function wheelset(g, R, o = {}) {
  for (const side of [1, -1]) {
    g.push(side > 0 ? xfT(0, 0, RAIL_C) : xfMul(xfT(0, 0, -RAIL_C), xfS(1, 1, -1)));
    carWheel(g, R, { segs: o.segs || 40, rusty: o.rusty });
    g.pop();
  }
  axle(g, RAIL_C - 0.05, 0.075);
  //
  g.m(MAT.IRON, 0);
  for (const s of [-1, 1]) {
    g.push(xfT(0, 0, s * 0.9));
    latheZ(
      g,
      s > 0
        ? [
            [0.065, -0.1],
            [0.065, 0.1, 1],
            [0, 0.1],
          ]
        : [
            [0, -0.1],
            [0.065, -0.1, 1],
            [0.065, 0.1],
          ],
      10,
    );
    g.pop();
  }
}

function roundedTank(g, xa, xb, y0, y1, w, r) {
  //
  const fp = roundRect(xa, -w, xb, w, r, 4);
  g.push(xfRX(-Math.PI / 2)); //
  //
  g.extrude(
    fp.map((p) => [p[0], -p[1]]),
    y0,
    y1,
    0.02,
    { crease: 40 },
  );
  g.pop();
}

/*                                    */
export function coalHeap(g, xa, xb, w, ybase, hmax) {
  g.m(MAT.COAL, 0);
  const nu = g.lod === 0 ? 48 : g.lod === 1 ? 20 : 8,
    nv = g.lod === 0 ? 16 : g.lod === 1 ? 8 : 3;
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const bumps = Array.from({ length: 40 }, () => [rnd(), rnd(), rnd() * 0.15 + 0.05, rnd()]);
  const len = xb - xa;
  //
  const cones = [
    [0.3, 0.58, 1.0],
    [0.62, 0.42, 0.82],
  ];
  const H = (u, v) => {
    const edge = Math.min(1, Math.min(u, 1 - u) * 8) * Math.min(1, (1 - Math.abs(v * 2 - 1)) * 6);
    let h = 0.3;
    for (const [cu, cv, ch] of cones) {
      const d = Math.hypot((u - cu) * len, (v - cv) * 2 * w);
      h = Math.max(h, ch - Math.max(0, d - 0.15) * 0.42);
    }
    h *= 1 - 0.75 * Math.max(0, (u - 0.7) / 0.3) ** 1.3;
    h = h * hmax * (0.35 + 0.65 * Math.pow(Math.max(edge, 0), 0.7));
    for (const b of bumps) {
      const d = Math.hypot((u - b[0]) * 4, (v - b[1]) * 1.5);
      h += Math.max(0, b[2] - d * 0.3) * edge * 1.4;
    }
    h += Math.sin(u * 23 + v * 7) * Math.sin(v * 13 - u * 5) * 0.04 * edge;
    return ybase + Math.max(0, h) * Math.min(1, edge * 4);
  };
  g.grid(
    nu,
    nv,
    (u, v) => [
      xa + (xb - xa) * u,
      H(u, v) + (g.lod === 0 ? Math.sin(u * 300) * Math.sin(v * 170) * 0.01 : 0),
      (v * 2 - 1) * w,
    ],
    { uv: (u, v) => [u * 5, v * 3] },
  );
  //
  if (g.lod < 2) {
    const n = g.lod === 0 ? 520 : 110;
    g.mat[2] = 1;
    for (let i = 0; i < n; i++) {
      const u = 0.03 + rnd() * 0.94,
        v = 0.05 + rnd() * 0.9;
      //
      const s = (g.lod ? 0.1 : 0.05) + rnd() * rnd() * 0.13;
      lump(g, [xa + (xb - xa) * u, H(u, v) - s * 0.15, (v * 2 - 1) * w], s, rnd);
    }
    for (let i = 0; i < (g.lod ? 50 : 220); i++) {
      const u = 0.06 + rnd() * 0.86,
        v = i % 3 ? 0.12 + rnd() * 0.76 : (rnd() < 0.5 ? 0.08 : 0.92) + (rnd() - 0.5) * 0.06;
      const s = 0.06 + rnd() * rnd() * 0.1;
      lump(g, [xa + len * u, H(u, v), (v * 2 - 1) * w], s, rnd);
    }
    g.mat[2] = 0;
  }
}

export function lump(g, p, s, rnd) {
  //
  const K = g.lod ? 4 : 5,
    sx = s * (0.8 + rnd() * 0.7),
    sy = s * (0.45 + rnd() * 0.45),
    sz = s * (0.7 + rnd() * 0.5),
    a0 = rnd() * 6.28,
    tilt = [(rnd() - 0.5) * 0.8, (rnd() - 0.5) * 0.8];
  const lo = [],
    hi = [];
  for (let k = 0; k < K; k++) {
    const a = a0 + ((k + rnd() * 0.5) / K) * 6.283,
      r = 0.7 + rnd() * 0.5,
      c = Math.cos(a) * sx * r,
      d = Math.sin(a) * sz * r,
      q = 0.45 + rnd() * 0.4;
    lo.push([p[0] + c, p[1] - sy * 0.5, p[2] + d]);
    hi.push([p[0] + c * q + sx * 0.1, p[1] + sy * (0.6 + (tilt[0] * c) / sx + (tilt[1] * d) / sz), p[2] + d * q]);
  }
  const cen = [0, 1, 2].map((c) => p[c] + (c === 1 ? -sy * 0.4 : 0));
  const facet = (pts) => {
    const [A, B, C] = pts,
      e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]],
      f = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const m = [0, 1, 2].map((c) => (A[c] + B[c] + C[c]) / 3 - cen[c] - (c === 1 ? sy * 0.3 : 0));
    if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) n = n.map((v) => -v);
    const ids = pts.map((q) => g.v(q, n, q[0], q[2] + q[1]));
    for (let k = 1; k < ids.length - 1; k++) g.tri(ids[0], ids[k], ids[k + 1]);
  };
  g.mat[3] = (rnd() * 255) | 0;
  for (let k = 0; k < K; k++) {
    const j = (k + 1) % K;
    facet([lo[k], lo[j], hi[j], hi[k]]);
  }
  facet(hi);
}

/*                                                               */
function dressDeck(g, a, b, w, y) {
  let seed = 91;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  //
  for (let k = 0; k < 5; k++) {
    const t = 0.45 + rnd() * 0.15;
    g.m(MAT.BARE, 1, 20 + k).tint(t, t * 0.95, t * 0.9);
    g.boxMM([-7.2, y + 0.04, -0.55 + k * 0.22], [-6.0 + rnd() * 0.08, y + 0.08, -0.36 + k * 0.22], 0.005, { grain: 0 });
  }
  g.m(MAT.BARE, 1, 30).tint(0.4, 0.38, 0.36);
  for (const x of [-7.1, -6.1]) g.boxMM([x, y, -0.55], [x + 0.1, y + 0.04, 0.53], 0);
  //
  g.m(MAT.JACKET, 2).tint(1, 1, 1);
  g.boxMM([-8.1, y, -0.75], [-7.2, y + 0.1, 0.75], 0.03);
  g.m(MAT.IRON, 1).tint(0.9, 0.9, 0.9);
  g.boxMM([-8.0, y + 0.1, -0.7], [-7.3, y + 0.125, 0.7], 0.01);
  g.m(MAT.IRON, 0);
  for (const z of [-0.5, -0.1, 0.4]) g.boxMM([-8.12, y + 0.08, z], [-7.95, y + 0.16, z + 0.1], 0.01);
  //
  g.m(MAT.PAINT, 1).tint(0.14, 0.14, 0.13);
  g.boxMM([-8.2, y, -1.4], [-7.3, y + 0.3, -0.95], 0.015);
  g.boxMM([-8.22, y + 0.3, -1.42], [-7.28, y + 0.34, -0.93], 0.01);
  if (g.lod < 2) {
    //
    for (const [x, z, h] of [
      [-6.5, -1.2, 0.36],
      [-6.85, -1.22, 0.3],
      [-6.65, -0.92, 0.28],
    ])
      g.at(x, y, z, () => {
        g.m(MAT.GALV, 0).tint(0.6, 0.58, 0.55);
        g.lathe(
          [
            [0.13, 0],
            [0.13, h, 1],
            [0.05, h + 0.1],
            [0.03, h + 0.16, 1],
            [0, h + 0.16],
          ],
          12,
        );
      });
    //
    g.m(MAT.IRON, 1).tint(0.8, 0.8, 0.8);
    g.with(xfMul(xfT(-8.6, y, 0.6), xfRY(1.4)), () =>
      g.extrude(
        [
          [-0.4, 0],
          [0.4, 0],
          [0.15, 0.12],
          [-0.1, 0.14],
        ],
        -0.09,
        0.09,
        0.01,
      ),
    );
    g.m(MAT.RUBBER, 0).tint(1, 1, 1);
    const sp = [];
    for (let i = 0; i <= 40; i++) {
      const t = (i / 40) * 15,
        r = 0.14 + t * 0.012;
      sp.push([-7.75 + Math.cos(t) * r, y + 0.035, 1.12 + Math.sin(t) * r]);
    }
    g.tube(sp, 0.03, 6);
  }
  //
  if (g.lod < 2) {
    g.m(MAT.COAL, 0).tint(1, 1, 1);
    g.mat[2] = 1;
    //
    const n = g.lod ? 24 : 110;
    for (let i = 0; i < n; i++) {
      const z = (rnd() * 2 - 1) * (w - 0.1),
        r = rnd() * rnd();
      const x = a - 0.1 - r * 2.6,
        s = (g.lod ? 0.08 : 0.035) + rnd() * rnd() * 0.1;
      if (x < -6.28 && x > -7.02 && z > 0.72 && z < 1.33) continue;
      if (x < -7.18 && x > -8.12 && Math.abs(z) < 0.78) continue;
      if (x < -7.28 && x > -8.22 && z < -0.93) continue;
      const onWalk = Math.abs(z) < 0.56 && x < -6.0 && x > -7.2;
      lump(g, [x, y + (onWalk ? 0.08 : 0) + s * 0.2, z], s, rnd);
    }
    for (let i = 0; i < (g.lod ? 8 : 30); i++) {
      const s = 0.07 + rnd() * 0.08;
      lump(g, [a - 0.12 - rnd() * 0.35, y + s * 0.3 + rnd() * 0.12, 0.2 + (rnd() - 0.5) * 1.6], s, rnd);
    }
    //
    for (let i = 0; i < (g.lod ? 4 : 14); i++) {
      const s = 0.04 + rnd() * 0.05;
      lump(g, [-0.38 + rnd() * 0.18, 1.7 + s * 0.2, (rnd() - 0.5) * 1.2], s, rnd);
    }
    g.mat[2] = 0;
  }
}
