//
//
import { MAT } from './mats.js';
import { xfT, xfRX, xfRZ, xfS, xfMul } from './geo.js';
import { latheZ, axle, leafSpring, coilSpring, bolt, RAIL_C } from './parts.js';
import { CB } from './carKit.js';
import { castCarrier, TAG } from './locoWheel.js';

export const TWEAR = {
  //
  patches: [
    [2.35, 1.72, 0.42, 0.26, 1],
    [7.0, 1.62, 0.3, 0.18, 1],
    [3.0, 1.7, 0.36, 0.24, -1],
  ],
  //
  dents: [
    [6.75, 2.25, 0.5, 0.32, 0.03, 1],
    [1.6, 2.35, 0.35, 0.25, 0.025, 1],
    [4.2, 1.62, 0.5, 0.2, 0.02, 1],
    [8.2, 1.75, 0.4, 0.28, 0.03, 1],
    [6.9, 2.0, 0.5, 0.35, 0.03, -1],
    [2.0, 2.3, 0.4, 0.25, 0.025, -1],
  ],
  //
  knocks: [
    [2.6, 0.8, 0.11, 1],
    [4.9, 0.5, 0.07, 1],
    [3.6, 0.7, 0.09, -1],
  ],
};

const X = (s) => -s;
const pitch = 8 / 7;

/*                                                         */
export function plateOff(st, y, side) {
  const u = (st - 0.7) / pitch,
    fu = u - Math.floor(u);
  const fv = y < 1.81 ? (y - 1.36) / 0.45 : (y - 1.81) / 0.86;
  const hold = Math.sin(Math.PI * Math.min(1, Math.max(0, fu))) * Math.sin(Math.PI * Math.min(1, Math.max(0, fv)));
  //
  let o = 0.008 * hold * (0.6 + 0.4 * Math.sin(Math.floor(u) * 2.4 + side));
  for (const [s, h, rx, ry, d, sd] of TWEAR.dents)
    if (sd === side) {
      const q = ((st - s) / rx) ** 2 + ((y - h) / ry) ** 2;
      o -= d * Math.exp(-q * 1.5);
    }
  //
  const lx = Math.max(0, Math.abs(st - 4.9) - 1.25),
    ly = Math.max(0, Math.abs(y - 2.2) - 0.22);
  return (o + 0.012) * Math.min(1, Math.hypot(lx, ly) / 0.25);
}

export function knock(st, side) {
  let k = 0;
  for (const [s, l, d, sd] of TWEAR.knocks)
    if (sd === side) {
      const t = (st - s) / l;
      if (Math.abs(t) < 1) k += d * (1 - t * t) ** 2;
    }
  return k;
}

/*                                                                  */
export function tankWear(g, w) {
  if (g.lod === 2) return;
  const nu = g.lod ? 42 : 112,
    nv = g.lod ? 8 : 20;
  for (const s of [1, -1]) {
    g.m(MAT.JACKET, 0).tint(1, 1, 1);
    g.grid(
      nu,
      nv,
      (u, v) => {
        const st = 0.55 + u * 8.3,
          y = 1.34 + v * 1.34;
        const rim = Math.min(1, Math.min(u, 1 - u) * 30, Math.min(v, 1 - v) * 8);
        return [X(st), y, s * (w + 0.002 + Math.max(0, plateOff(st, y, s)) * rim)];
      },
      { flip: s > 0, uv: (u, v, p) => [p[0], p[1]] },
    );
    //
    for (let i = 0; i <= 7; i++) {
      const x = X(0.7 + i * pitch);
      g.boxMM([x - 0.035, 1.4, s * w], [x + 0.035, 2.68, s * (w + (i >= 3 && i <= 5 ? 0.006 : 0.024))], 0.003);
    }
  }
  for (const [st, y, hx, hy, s] of TWEAR.patches) {
    g.m(MAT.JACKET, 0).tint(1, 1, 1);
    g.mat[2] = TAG.patch;
    const x = X(st),
      c = 0.05;
    g.extrude(
      [
        [x - hx + c, y - hy],
        [x + hx - c, y - hy],
        [x + hx, y - hy + c],
        [x + hx, y + hy - c],
        [x + hx - c, y + hy],
        [x - hx + c, y + hy],
        [x - hx, y + hy - c],
        [x - hx, y - hy + c],
      ],
      s > 0 ? w : -w - 0.035,
      s > 0 ? w + 0.035 : -w,
      0.006,
    );
    if (g.lod === 0) {
      const nx = Math.round((hx * 2) / 0.1),
        ny = Math.round((hy * 2) / 0.1);
      for (let i = 0; i <= nx; i++)
        for (const e of [-1, 1])
          g.rivet([x - hx + 0.05 + ((2 * hx - 0.1) * i) / nx, y + e * (hy - 0.04), s * (w + 0.035)], [0, 0, s], 0.014);
      for (let i = 1; i < ny; i++)
        for (const e of [-1, 1])
          g.rivet([x + e * (hx - 0.04), y - hy + 0.04 + ((2 * hy - 0.08) * i) / ny, s * (w + 0.035)], [0, 0, s], 0.014);
    }
    g.mat[2] = 0;
  }
}

/*                                                                                                   */
function truck(g, wb, R) {
  const h = wb / 2,
    zs = 1.0,
    L = h + 0.36,
    fy = R + 0.4;
  const set = (t, sub = 0) => {
    g.m(MAT.IRON, sub).tint(1, 1, 1);
    g.mat[2] = t;
  };
  for (const s of [1, -1]) {
    g.push(s > 0 ? xfT(0, 0, 0) : xfS(1, 1, -1));
    set(TAG.frame);
    //
    g.extrude(
      [
        [-L, fy - 0.08],
        [-L + 0.1, fy - 0.12],
        [L - 0.1, fy - 0.12],
        [L, fy - 0.08],
        [L, fy],
        [-L, fy],
      ],
      zs - 0.05,
      zs + 0.05,
      0.01,
    );
    for (const sx of [-1, 1]) {
      const x = sx * h;
      set(TAG.frame);
      for (const d of [-1, 1])
        g.boxMM([x + d * 0.16 - 0.035, R - 0.2, zs - 0.045], [x + d * 0.16 + 0.035, fy - 0.1, zs + 0.045], 0.006);
      g.boxMM([x - 0.22, R - 0.23, zs - 0.04], [x + 0.22, R - 0.19, zs + 0.04], 0.004);
      //
      set(TAG.box, 2);
      g.boxMM([x - 0.125, R - 0.13, zs - 0.1], [x + 0.125, R + 0.12, zs + 0.1], 0.018);
      if (g.lod < 2) {
        g.with(xfMul(xfT(x, R, zs + 0.1), xfRX(-0.25)), () => g.boxMM([-0.095, -0.11, 0], [0.095, 0.09, 0.035], 0.01));
        g.with(xfT(x, R + 0.12, zs), () => coilSpring(g, 0.06, 0, fy - 0.12 - R - 0.12, 3, 0.016));
      }
      //
      set(TAG.shoe, 1);
      const a0 = sx > 0 ? -0.15 : Math.PI + 0.15,
        pts = [],
        n = g.lod ? 2 : 5;
      for (let k = 0; k <= n; k++) {
        const a = a0 - 0.32 + (0.64 * k) / n;
        pts.push([x + Math.cos(a) * (R + 0.07), R + Math.sin(a) * (R + 0.07)]);
      }
      for (let k = n; k >= 0; k--) {
        const a = a0 - 0.32 + (0.64 * k) / n;
        pts.push([x + Math.cos(a) * (R + 0.01), R + Math.sin(a) * (R + 0.01)]);
      }
      g.extrude(pts, RAIL_C - 0.04, RAIL_C + 0.07, 0.006, { crease: 40 });
      set(TAG.hanger);
      if (g.lod < 2)
        g.beam(
          [x + sx * (R + 0.07), R - 0.06, RAIL_C + 0.1],
          [x + sx * 0.34, fy - 0.08, zs - 0.04],
          0.03,
          0.05,
          0.004,
          { up: [1, 0, 0] },
        );
    }
    //
    set(TAG.spring);
    const ez = zs - 0.1;
    g.sweep(
      [
        [-h - 0.04, R + 0.16, ez],
        [-h + 0.14, R + 0.16, ez],
        [-h + 0.4, R - 0.14, ez],
        [h - 0.4, R - 0.14, ez],
        [h - 0.14, R + 0.16, ez],
        [h + 0.04, R + 0.16, ez],
      ],
      [
        [-0.025, -0.045],
        [0.025, -0.045],
        [0.025, 0.045],
        [-0.025, 0.045],
      ],
      { closedSec: true, up: [0, 1, 0], crease: 20 },
    );
    //
    g.with(xfT(0, R - 0.06, zs), () => leafSpring(g, 0.62, 6, { camber: 0.07, w: 0.12, t: 0.014, flip: true }));
    g.with(xfT(0, R - 0.02, zs), () => leafSpring(g, 0.62, 6, { camber: 0.12, w: 0.12, t: 0.014 }));
    set(TAG.frame);
    g.boxMM([-0.14, R + 0.1, zs - 0.07], [0.14, fy - 0.1, zs + 0.07], 0.01);
    if (g.lod === 0) for (const x of [-0.08, 0.08, -0.4, 0.4]) bolt(g, [x, fy - 0.06, zs + 0.05], [0, 0, 1], 0.018);
    g.pop();
  }
  set(TAG.frame);
  g.boxMM([-0.15, R + 0.12, -zs], [0.15, R + 0.32, zs], 0.01);
  g.cyl(0.17, R + 0.32, R + 0.42, 12);
  for (const sx of [-1, 1]) {
    g.boxMM([sx * (L - 0.05) - 0.04, fy - 0.1, -zs], [sx * (L - 0.05) + 0.04, fy - 0.02, zs], 0.006);
    if (g.lod < 2) {
      set(TAG.hanger);
      g.box([sx * (h + R + 0.1), R - 0.08, 0], [0.06, 0.07, 1.6], 0.006);
      set(TAG.frame);
    }
  }
  g.mat[2] = 0;
}

export function tenderTrucks(g, T) {
  for (const [b, wi] of [
    [CB.truckF, 0],
    [CB.truckR, 2],
  ]) {
    g.setBone(b);
    truck(g, T.truckWB, T.wheelR);
    for (let k = 0; k < 2; k++) {
      g.setBone(CB.wheels[wi + k]);
      for (const side of [1, -1]) {
        g.push(xfMul(side > 0 ? xfT(0, 0, RAIL_C) : xfMul(xfT(0, 0, -RAIL_C), xfS(1, 1, -1)), xfRZ(k * 0.3 + wi)));
        castCarrier(g, T.wheelR, 9);
        g.pop();
      }
      g.mat[2] = TAG.frame;
      axle(g, 0.95, 0.07);
      g.mat[2] = 0;
    }
  }
  g.setBone(CB.body);
}
