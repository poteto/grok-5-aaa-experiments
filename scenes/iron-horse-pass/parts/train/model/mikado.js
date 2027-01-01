import { retire } from '../wear/mach/map.js';
import { MAT } from './mats.js';
import { xfT, xfRX, xfRY, xfRZ, xfS, xfMul, xfAlongY, roundPath, sagPath, lerp, roundRect } from './geo.js';
import { latheX, latheZ, hull2, leafSpring, coilSpring, bolt, RAIL_C, carWheel, axle } from './parts.js';
import { LOCO as L } from './locoSpec.js';
import { TAG, castCarrier } from './locoWheel.js';
import { K, WASHOUTS } from '../hero/locoMap.js';
const X = (s) => -s,
  TAU = Math.PI * 2;
const black = (g, k = 0.1) => g.m(MAT.PAINT, 1).tint(k, k, k);
const iron = (g, sub = 0) => g.m(MAT.IRON, sub).tint(1, 1, 1);
const brass = (g, sub = 1) => g.m(MAT.BRASS, sub).tint(1, 1, 1);
export const barrelR = (s) =>
  s < L.sbBack ? L.smokeboxR : L.boilerR + 0.06 * Math.min(1, Math.max(0, (s - L.cone0) / (L.cone1 - L.cone0)));
const onB = (s, a, off, sd) => {
  const r = barrelR(s) + off;
  return [X(s), L.boilerY + Math.cos(a) * r, sd * Math.sin(a) * r];
};
const collar = (g, p, dir, r, len = 0.06) => {
  if (g.lod > 1) return;
  g.push(xfAlongY(dir, p));
  g.cyl(r, -len / 2, len / 2, 8, { b: 0.004 });
  g.pop();
};
export function brakes(g) {
  const hang = 0.62;
  iron(g);
  for (const s of [1, -1]) {
    black(g, 0.12);
    g.push(xfT(X(L.d1 - 0.35), 1.42, s * 0.3));
    latheX(
      g,
      [
        [0, -0.2],
        [0.15, -0.2, 1],
        [0.17, -0.19, 1],
        [0.17, 0.16, 1],
        [0.1, 0.24],
        [0, 0.26],
      ],
      18,
    );
    g.pop();
    g.m(MAT.STEEL, 1);
    g.rod([X(L.d1 - 0.35), 1.42, s * 0.3], [X(L.d1 - 0.72), 1.42, s * 0.3], 0.025, 8);
    iron(g);
    g.beam([X(L.d1 - 0.72), 1.45, s * 0.32], [X(L.d1) - 0.95, 0.36, s * 0.42], 0.04, 0.12, 0.006);
  }
  for (let i = 0; i < 4; i++) {
    const cx = X(L.drivers[i]),
      c = Math.cos(hang),
      sn = Math.sin(hang);
    const bx = cx - (L.R + 0.12) * c,
      by = L.R - (L.R + 0.12) * sn;
    iron(g);
    g.mat[2] = TAG.hanger;
    g.box([bx, by, 0], [0.07, 0.09, 1.5], 0.01);
    for (const s of [1, -1]) {
      g.push(xfT(cx, L.R, s * RAIL_C));
      const pts = [],
        n = g.lod ? 3 : 7,
        a0 = Math.PI + hang;
      for (let k = 0; k <= n; k++) {
        const a = a0 - 0.3 + (0.6 * k) / n;
        pts.push([Math.cos(a) * (L.R + 0.08), Math.sin(a) * (L.R + 0.08)]);
      }
      for (let k = n; k >= 0; k--) {
        const a = a0 - 0.3 + (0.6 * k) / n;
        pts.push([Math.cos(a) * (L.R + 0.01), Math.sin(a) * (L.R + 0.01)]);
      }
      g.m(MAT.IRON, 1).tint(0.9, 0.85, 0.8);
      g.mat[2] = TAG.shoe;
      g.extrude(pts, -0.03, 0.072, 0.006, { crease: 40 });
      iron(g);
      g.mat[2] = TAG.hanger;
      g.push(xfRZ(a0));
      g.extrude(
        [
          [L.R + 0.07, -0.15],
          [L.R + 0.17, -0.05],
          [L.R + 0.17, 0.05],
          [L.R + 0.07, 0.15],
        ],
        -0.06,
        0.05,
        0.01,
      );
      g.pop();
      g.pop();
      const top = [cx - (L.pitch / 2 + 0.2), 1.12, s * 0.645];
      g.beam([bx, by, s * 0.645], top, 0.035, 0.075, 0.005, { up: [1, 0, 0] });
      g.box([top[0], top[1], s * 0.62], [0.12, 0.12, 0.06], 0.01);
      if (g.lod < 2) {
        g.push(xfMul(xfT(bx, by, 0), xfS(1, 1, s)));
        latheZ(
          g,
          [
            [0.04, 0.6],
            [0.04, 0.82, 1],
            [0, 0.82],
          ],
          10,
        );
        g.pop();
      }
    }
  }
  g.mat[2] = 0;
  iron(g);
  for (const s of [1, -1])
    g.beam([X(L.d1) - 0.95, 0.36, s * 0.42], [X(L.drivers[3]) - 0.8, 0.38, s * 0.42], 0.04, 0.08, 0.005);
}
export function trailingRear(g) {
  const d4 = L.drivers[3];
  black(g);
  for (const s of [1, -1]) {
    g.push(xfT(0, 0, s * 0.56));
    g.extrude(
      [
        [X(d4 + 0.5), 0.9],
        [X(d4 + 0.9), 0.85],
        [X(d4 + 1.4), 1.3],
        [X(L.frameBack - 0.2), 1.3],
        [X(L.frameBack - 0.2), 1.5],
        [X(d4 + 1.25), 1.5],
        [X(d4 + 0.8), 1.2],
        [X(d4 + 0.5), 1.18],
      ],
      -0.06,
      0.06,
      0.015,
    );
    g.pop();
    g.boxMM([X(L.frameBack), 1.52, s * 1.25], [X(L.cabFront), 1.66, s * 1.4], 0.01);
    g.beam([X(L.cabBack - 0.3), 1.3, s * 0.6], [X(L.cabBack - 0.3), 1.6, s * 1.32], 0.1, 0.1, 0.01);
    g.beam([X(L.cabFront + 0.2), 1.4, s * 0.6], [X(L.cabFront + 0.2), 1.6, s * 1.32], 0.1, 0.1, 0.01);
    for (const st of [10.9, 12.2, 13.1])
      g.boxMM([X(st) - 0.08, st < 11 ? 1.1 : 1.45, s * 0.54], [X(st) + 0.08, L.mud, s * 0.62], 0.008);
  }
  const x1 = X(L.barrelBack + 0.25),
    x0 = X(L.fireboxBack - 0.2),
    m = L.mud;
  for (const s of [1, -1]) {
    g.m(MAT.GLOW, 0).tint(1, 1, 1);
    for (const [o, l, h] of [
      [0.45, 0.16, 0.03],
      [0.75, 0.07, 0.02],
      [1.35, 0.22, 0.035],
      [1.62, 0.06, 0.02],
      [2.2, 0.12, 0.025],
    ])
      g.boxMM([x1 - o - l, m - 0.13, s * 0.9], [x1 - o, m - 0.13 + h, s * 0.92], 0);
    iron(g, 1);
    g.boxMM([x0, m - 0.17, s * 0.88], [x1, m - 0.13, s * 1.0], 0.005);
    for (let x = x0; x <= x1; x += 0.7) g.boxMM([x - 0.03, m - 0.16, s * 0.9], [x + 0.03, m - 0.02, s * 0.98], 0.005);
  }
  g.m(MAT.IRON, 1).tint(0.7, 0.68, 0.66);
  const a = L.drivers[3] + L.R + 0.12;
  g.extrude(
    [
      [x1, m - 0.15],
      [x1 - 0.08, m - 0.13 - 0.06],
      [X(a - 0.1), m - 0.19],
      [X(a + 0.25), 0.95],
      [X(12.45), 0.95],
      [X(12.75), 1.3],
      [x0, m - 0.25],
      [x0, m - 0.15],
    ],
    -0.92,
    0.92,
    0.0,
    {},
  );
  g.m(MAT.SOOT, 0).tint(1, 1, 1);
  g.boxMM([X(12.45), 0.9, -0.8], [X(a + 0.25), 0.96, 0.8], 0.01);
  g.m(MAT.GLOW, 1);
  g.boxMM([X(12.35), 0.89, -0.6], [X(a + 0.35), 0.905, 0.6], 0);
  for (const s of [1, -1]) {
    iron(g, 1);
    for (const st of [a + 0.3, 12.1, 12.45])
      g.boxMM([X(st) - 0.025, 0.98, s * 0.92], [X(st) + 0.025, m - 0.17, s * 0.95], 0.004);
    g.m(MAT.GLOW, 1);
    g.boxMM([X(12.3), 1.0, s * 0.925], [X(12.18), 1.025, s * 0.928], 0);
    g.m(MAT.STEEL, 1).tint(0.5, 0.5, 0.5);
    g.rod([X(12.0), 1.0, s * 0.97], [X(L.fireboxBack + 0.3), 1.7, s * 1.1], 0.012, 5);
  }
  black(g);
  g.boxMM([X(L.trail - L.trailArm) - 0.2, 0.7, -0.6], [X(L.trail - L.trailArm) + 0.2, 0.98, 0.6], 0.01);
}
export function trailTruckFrame(g) {
  const ax = -L.trailArm,
    y = L.Rt;
  g.sides(() => {
    const z = 1.0;
    black(g, 0.11);
    g.beam([-0.05, 0.72, 0.35], [ax + 0.55, y + 0.02, z], 0.12, 0.16, 0.015);
    g.push(xfT(0, 0, z));
    g.extrude(
      [
        [ax + 0.75, y - 0.06],
        [ax + 0.2, y - 0.12],
        [ax + 0.2, y + 0.2],
        [ax + 0.45, y + 0.16],
        [ax + 0.75, y + 0.1],
      ],
      -0.06,
      0.06,
      0.012,
    );
    g.extrude(
      [
        [ax - 0.2, y - 0.12],
        [ax - 0.72, y - 0.02],
        [ax - 0.72, y + 0.12],
        [ax - 0.2, y + 0.2],
      ],
      -0.06,
      0.06,
      0.012,
    );
    g.boxMM([ax - 0.26, y + 0.18, -0.06], [ax + 0.26, y + 0.28, 0.06], 0.012);
    g.boxMM([ax - 0.3, y - 0.2, -0.05], [ax + 0.3, y - 0.14, 0.05], 0.008);
    for (const d of [-1, 1])
      g.boxMM([ax + d * 0.2 - 0.04, y - 0.18, -0.06], [ax + d * 0.2 + 0.04, y + 0.2, 0.06], 0.008);
    iron(g, 2);
    g.boxMM([ax - 0.15, y - 0.14, -0.1], [ax + 0.15, y + 0.15, 0.11], 0.02);
    g.push(xfT(ax, y, 0.11));
    latheZ(
      g,
      [
        [0.11, 0],
        [0.11, 0.03, 1],
        [0.06, 0.06, 1],
        [0, 0.06],
      ],
      16,
    );
    g.pop();
    if (g.lod === 0)
      for (let k = 0; k < 6; k++)
        bolt(g, [ax + Math.cos(k * 1.047) * 0.09, y + Math.sin(k * 1.047) * 0.09, 0.145], [0, 0, 1], 0.012);
    g.mat[2] = TAG.spring;
    g.push(xfT(ax, y + 0.55, 0));
    leafSpring(g, 1.2, 12, { camber: 0.08, w: 0.13, t: 0.014 });
    g.pop();
    g.mat[2] = 0;
    iron(g);
    g.boxMM([ax - 0.06, y + 0.25, -0.05], [ax + 0.06, y + 0.5, 0.05], 0.005);
    for (const d of [-1, 1])
      g.boxMM([ax + d * 0.6 - 0.025, y + 0.08, -0.02], [ax + d * 0.6 + 0.025, y + 0.6, 0.02], 0.004);
    g.pop();
    black(g, 0.11);
    g.beam([ax - 0.7, y + 0.06, z], [ax - 0.8, y + 0.1, 0.3], 0.1, 0.14, 0.01);
  });
  black(g, 0.11);
  g.box([-0.05, 0.72, 0], [0.35, 0.16, 0.8], 0.015);
  g.box([ax - 0.8, y + 0.1, 0], [0.25, 0.18, 0.8], 0.015);
  g.box([ax + 0.65, y + 0.08, 0], [0.1, 0.12, 2.0], 0.01);
}
export function trailWheelset(g) {
  g.sides(() => {
    g.push(xfT(0, 0, RAIL_C));
    castCarrier(g, L.Rt, 11);
    g.pop();
  });
  axle(g, 0.95, 0.09);
}
export function plumbing(g) {
  const y = L.runY,
    by = L.boilerY;
  for (const sd of [1, -1]) {
    L.sand.forEach((st, k) => {
      iron(g).tint(0.85, 0.85, 0.85);
      const s0 = L.sandDome + (k ? 0.15 : -0.15),
        path = [];
      for (let i = 0; i <= 8; i++) {
        const u = i / 8;
        path.push(onB(lerp(s0, st + 0.1, u * u * 0.9), 0.5 + u * 1.55, 0.035, sd));
      }
      const gx = k ? X((L.drivers[1] + L.drivers[2]) / 2) : X(st - 0.2);
      const D = L.sandDir,
        out = [X(st), L.sandY, sd * 0.76],
        back = (d) => [out[0] - D[0] * d, out[1] - D[1] * d, out[2]];
      path.push(
        [gx, y + 0.02, sd * 0.98],
        [gx, y - 0.3, sd * 0.85],
        [gx, 0.62, sd * 0.845],
        back(0.18),
        back(0.08),
        out,
      );
      g.tube(roundPath(path, 0.08, 3), 0.026, 8);
      g.rod(back(0.09), out, 0.03, 10, { r1: 0.036 });
      if (g.lod < 2) g.rod([gx, 0.62, sd * 0.845], [gx, 0.75, sd * 0.6], 0.012, 5);
      brass(g);
      g.box(onB(s0, 0.52, 0.05, sd), [0.1, 0.1, 0.12], 0.015);
      if (g.lod === 0) {
        iron(g);
        for (const i of [3, 6]) g.box(path[i], [0.05, 0.06, 0.06], 0.005);
        g.m(MAT.COPPER, 0).tint(0.7, 0.7, 0.7);
        const ap = [onB(s0 + 0.05, 0.55, 0.05, sd)];
        for (let i = 1; i <= 6; i++) ap.push(onB(s0 + 0.1 + i * 0.12, 0.6 + i * 0.03, 0.02, sd));
        ap.push(onB(9.5, 0.75 + k * 0.04, 0.025, sd), onB(L.barrelBack, 0.75 + k * 0.04, 0.04, sd), [
          X(L.cabFront),
          by + 0.68 - k * 0.04,
          sd * 0.78,
        ]);
        g.tube(roundPath(ap, 0.08, 2), 0.009, 4, { caps: false });
      }
    });
    const inj = [X(L.cabFront) - 0.2, 1.5, sd * 1.15];
    brass(g);
    g.push(xfT(...inj));
    latheX(
      g,
      [
        [0, -0.3],
        [0.06, -0.3, 1],
        [0.09, -0.15],
        [0.09, 0.12],
        [0.06, 0.22, 1],
        [0, 0.25],
      ],
      14,
    );
    g.cyl(0.04, -0.18, 0, 10);
    g.cyl(0.04, 0, 0.25, 10);
    g.pop();
    g.m(MAT.COPPER, 0).tint(0.8, 0.8, 0.8);
    const cy = 2.72,
      cr = barrelR(L.clack),
      cz = Math.sqrt(cr * cr - (cy - by) ** 2);
    retire(g, () => {
      g.pipe(
        [
          [inj[0] + 0.2, 1.5, sd * 1.15],
          [X(11.6), 1.5, sd * 1.15],
          [X(11.3), 1.56, sd * 1.08],
          [X(10.2), 1.57, sd * 1.08],
          [X(9.9), 2.08, sd * 1.0],
          [X(L.clack + 0.3), 2.08, sd * 1.0],
          [X(L.clack), y + 0.2, sd * (cz + 0.08)],
          [X(L.clack), cy - 0.08, sd * (cz + 0.05)],
        ],
        0.03,
        0.15,
        8,
      );
    });
    iron(g);
    g.pipe(
      [
        [inj[0], 1.35, sd * 1.15],
        [inj[0], 1.1, sd * 1.15],
      ],
      0.03,
      0.05,
      8,
    );
    g.pipe(
      [
        [inj[0] - 0.25, 1.5, sd * 1.15],
        [X(13.6), 1.45, sd * 1.15],
        [X(14.0), 1.2, sd * 0.8],
      ],
      0.04,
      0.15,
      8,
    );
    g.tube(sagPath([X(14.0), 1.2, sd * 0.8], [X(14.6) - 0.25, 1.1, sd * 0.8], 0.15, 6), 0.045, 8);
    brass(g);
    retire(g, () => {
      g.push(xfT(X(L.clack), cy, sd * (cz + 0.06)));
      g.lathe(
        [
          [0.03, -0.14],
          [0.05, -0.12, 1],
          [0.05, -0.06, 1],
          [0.08, -0.03],
          [0.08, 0.06],
          [0.06, 0.1, 1],
          [0.06, 0.14, 1],
          [0.02, 0.16, 1],
          [0.02, 0.24, 1],
          [0, 0.24],
        ],
        14,
      );
      g.box([0, 0, -sd * 0.06], [0.1, 0.1, 0.1], 0.01);
      g.pop();
    });
    iron(g).tint(0.8, 0.8, 0.8);
    const run = [[X(L.cabFront + 0.05), by + 0.55, sd * 0.9]];
    for (let s = L.cabFront - 0.3; s > L.cyl + 0.3; s -= 0.8)
      run.push(
        onB(
          s,
          1.0 + (s < L.sbBack + 0.4 ? 0.1 : 0) + (s > L.barrelBack ? 0.02 : 0),
          s > L.barrelBack ? 0.12 : 0.06,
          sd,
        ),
      );
    run.push(onB(L.cyl + 0.2, 1.2, 0.05, sd), onB(L.cyl + 0.15, 1.25, -0.03, sd));
    g.tube(roundPath(run, 0.1, 2), 0.028, 8);
    for (let i = 2; i < run.length - 2; i += 2) collar(g, run[i], [1, 0, 0], 0.042, 0.07);
    if (g.lod < 2)
      for (const [s, a] of WASHOUTS) {
        iron(g);
        g.push(xfAlongY([0, Math.cos(a), sd * Math.sin(a)], onB(s, a, -0.01, sd)));
        g.cyl(0.05, 0, 0.05, 12);
        brass(g);
        g.cyl(0.03, 0.05, 0.08, 6, { minSeg: 6 });
        g.pop();
      }
    if (g.lod === 0) {
      g.m(MAT.COPPER, 0).tint(0.75, 0.7, 0.7);
      for (let k = 0; k < 2; k++)
        g.pipe(
          [
            [X(L.cabFront), 3.5 + k * 0.035, sd * 1.04],
            [X(L.barrelBack), 3.5 + k * 0.035, sd * 0.98],
            [X(L.cone1), 3.5 + k * 0.035, sd * 0.98],
            [X(L.cone0), 3.5 + k * 0.035, sd * 0.92],
            [X(L.cyl + 0.5), 3.5 + k * 0.035, sd * 0.93],
            [X(L.cyl + 0.35 + k * 0.08), 3.2, sd * 1.03],
            [X(L.cyl + 0.3 + k * 0.08), 2.3, sd * 1.05],
            [X(L.cyl + 0.3 + k * 0.08), 1.5, sd * 1.05],
          ],
          0.007,
          0.12,
          4,
          { caps: false },
        );
    }
  }
  black(g);
  const rx = X(L.reservoir),
    ry = 1.84,
    rz = 1.14;
  g.push(xfT(rx, ry, rz));
  latheX(
    g,
    [
      [0, -1.05],
      [0.12, -1.03],
      [0.19, -0.97],
      [0.2, -0.9],
      [0.2, 0.9],
      [0.19, 0.97],
      [0.12, 1.03],
      [0, 1.05],
    ],
    28,
  );
  brass(g);
  g.push(xfT(0.3, 0, 0));
  g.cyl(0.025, -0.27, -0.19, 8);
  g.pop();
  iron(g);
  for (const o of [-0.6, 0.6]) {
    latheX(
      g,
      [
        [0.2, o - 0.03, 1],
        [0.212, o - 0.03, 1],
        [0.212, o + 0.03, 1],
        [0.2, o + 0.03, 1],
      ],
      28,
    );
    g.boxMM([o - 0.03, 0.1, -0.03], [o + 0.03, y - ry, 0.03], 0.004);
  }
  g.pop();
  iron(g);
  g.pipe(
    [
      [rx + 1.0, ry, rz],
      [rx + 1.2, ry, rz],
      [rx + 1.25, 2.08, 0.9],
      [rx + 1.25, 2.1, -0.9],
      [X(L.pump), y - 0.1, -1.2],
      [X(L.pump), 1.5, -1.2],
    ],
    0.02,
    0.08,
    6,
  );
  g.m(MAT.PAINT, 0).tint(0.3, 0.3, 0.3);
  g.mat[2] = K.lagged;
  g.tube(
    roundPath(
      [
        [X(L.cabFront), 3.75, 0.7],
        [X(11.95), 3.6, 0.95],
        [X(11.85), 3.2, 1.1],
        [X(11.85), 2.2, 1.12],
        [X(L.cabFront + 0.2), 1.75, 1.15],
      ],
      0.15,
      3,
    ),
    0.045,
    10,
  );
  g.mat[2] = 0;
  iron(g);
  g.pipe(
    [
      [X(11.2), 1.88, 1.0],
      [X(11.2), 1.88, 1.15],
      [X(11.25), 1.62, 0.95],
      [X(11.3), 1.6, 0.86],
      [X(11.35), 0.6, 0.86],
    ],
    0.024,
    0.1,
    6,
  );
  brass(g);
  g.box([X(11.2), 1.88, 1.06], [0.1, 0.12, 0.1], 0.01);
  iron(g);
  g.pipe(
    [
      [X(L.pump), 2.45, -1.3],
      [X(L.pump), 2.6, -1.12],
      [X(L.pump + 0.1), 3.4, -1.12],
      [X(L.pump + 0.4), 3.75, -0.75],
      [X(L.cabFront), 3.8, -0.7],
    ],
    0.025,
    0.15,
    7,
  );
  g.pipe(
    [
      [X(L.pump + 0.1), 2.3, -1.35],
      [X(L.pump + 0.1), 2.35, -1.2],
      [X(5.6), 2.33, -1.2],
      [X(4.5), 2.42, -1.05],
      [X(4.4), 2.7, -0.88],
    ],
    0.032,
    0.15,
    8,
  );
  if (g.lod === 0) {
    g.m(MAT.IRON, 0).tint(0.8, 0.8, 0.8);
    g.tube(sagPath([X(L.steamDome) - 0.28, 4.35, 0.3], [X(L.cabFront), 3.9, 0.9], 0.06, 10), 0.005, 4);
    g.tube(sagPath([X(L.bell) - 0.15, 4.6, 0.3], [X(L.cabFront), 3.95, 0.95], 0.15, 14), 0.005, 4);
  }
}
export function mikadoDetail(g, gear) {
  for (const sd of [1, -1]) {
    retire(g, () => {
      black(g, 0.13);
      g.mat[2] = K.lagged;
      const x = X(L.cyl - 0.05);
      g.tube(
        roundPath(
          [
            [x, L.boilerY - 0.45, sd * 0.7],
            [x, L.boilerY - 0.5, sd * 1.02],
            [x, 2.1, sd * 1.1],
            [x, 1.5, sd * 1.05],
          ],
          0.18,
          5,
        ),
        0.12,
        16,
      );
      g.mat[2] = 0;
      iron(g);
      if (g.lod < 2) for (const yy of [1.75, 1.98]) g.at(x, 0, sd * 1.09, () => g.cyl(0.13, yy, yy + 0.03, 16));
      g.at(x, 0, sd * 1.06, () => {
        g.cyl(0.16, 1.52, 1.58, 14);
        if (g.lod === 0)
          for (let k = 0; k < 8; k++)
            bolt(g, [Math.cos(k * 0.785) * 0.14, 1.58, Math.sin(k * 0.785) * 0.14], [0, 1, 0], 0.012);
      });
    });
    brass(g);
    for (const e of [-1, 1]) {
      g.push(xfT(X(L.cyl) + e * (L.cylLen / 2 + 0.03), L.R + 0.2, sd * (L.cylZ + 0.12)));
      latheX(
        g,
        e > 0
          ? [
              [0.04, 0],
              [0.04, 0.08, 1],
              [0.03, 0.1, 1],
              [0, 0.1],
            ]
          : [
              [0, -0.1],
              [0.03, -0.1, 1],
              [0.04, -0.08, 1],
              [0.04, 0],
            ],
        10,
      );
      g.pop();
    }
    for (const o of [0.9, 1.4])
      g.at(X(L.cyl + L.cylLen / 2) - o, L.R + L.guide + 0.15, sd * L.zMain, () => {
        g.cyl(0.022, 0, 0.06, 10);
        g.cyl(0.028, 0.06, 0.075, 10);
      });
  }
  black(g);
  for (const s of [5.5, L.drivers[1] + L.pitch / 2, L.drivers[2] + L.pitch / 2]) {
    const x = X(s),
      r = barrelR(s);
    black(g);
    g.boxMM([x - 0.015, 1.1, -0.52], [x + 0.015, 2.25, 0.52], 0.004);
    for (const sd of [1, -1]) {
      g.push(xfT(x, 0, sd * 0.5));
      g.extrude(
        hull2(
          [
            [-0.2, 1.06, 0.06],
            [0.2, 1.06, 0.06],
            [-0.08, 1.28, 0.06],
            [0.08, 1.28, 0.06],
          ],
          10,
        ),
        -0.06,
        0.06,
        0.012,
        { crease: 40 },
      );
      if (g.lod === 0) {
        iron(g);
        for (const bx of [-0.18, -0.06, 0.06, 0.18]) bolt(g, [bx, 1.1, sd * 0.06], [0, 0, sd], 0.022);
        black(g);
      }
      g.pop();
      g.push(xfT(x, 0, sd * 0.44));
      const kn = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        kn.push([0.04 + 0.4 * (1 - t) ** 2, 1.2 + 0.75 * t]);
      }
      g.extrude(
        [
          ...kn,
          ...kn
            .slice()
            .reverse()
            .map(([a, b]) => [-a, b]),
        ],
        -0.03,
        0.03,
        0.006,
        { crease: 40 },
      );
      g.beam([0, 1.3, 0], [0.75, L.boilerY - r + 0.2, 0], 0.08, 0.14, 0.006, { up: [0, 0, 1] });
      g.beam([0, 1.3, 0], [-0.7, L.boilerY - r + 0.2, 0], 0.08, 0.14, 0.006, { up: [0, 0, 1] });
      g.pop();
    }
  }
  black(g, 0.08);
  g.boxMM([X(L.barrelBack + 0.3), 1.3, -0.36], [X(L.cyl + 0.4), 2.4, 0.36], 0);
  if (g.lod < 2) {
    black(g, 0.1);
    for (let s = L.cyl + 0.9; s < L.barrelBack; s += 1.1)
      g.boxMM([X(s) - 0.04, 1.28, -0.4], [X(s) + 0.04, 2.1, 0.4], 0.012);
    for (const sd of [1, -1]) g.boxMM([X(L.barrelBack), 1.28, sd * 0.35], [X(L.cyl + 0.45), 1.34, sd * 0.41], 0.01);
  }
  for (const sd of [1, -1]) {
    black(g, 0.12);
    for (const s of [6.7, 8.7]) {
      g.at(X(s), 0, sd * 0.3, () => {
        g.cyl(0.2, 1.25, 1.62, 16);
        g.cyl(0.22, 1.25, 1.29, 16);
        g.cyl(0.22, 1.59, 1.63, 16);
      });
      g.boxMM([X(s) - 0.25, 1.05, sd * 0.3 - 0.12], [X(s) + 0.25, 1.26, sd * 0.3 + 0.12], 0.01);
    }
    iron(g);
    g.beam([X(9.9), 1.58, sd * 0.36], [X(4.8), 1.7, sd * 0.36], 0.04, 0.06, 0.006);
    if (g.lod < 2) {
      g.pipe(
        [
          [X(4.6), 1.85, sd * 0.3],
          [X(7.0), 1.82, sd * 0.3],
          [X(9.9), 1.8, sd * 0.3],
        ],
        0.035,
        0.1,
        8,
      );
      g.pipe(
        [
          [X(5.0), 1.3, sd * 0.2],
          [X(5.6), 1.9, sd * 0.22],
          [X(9.0), 1.72, sd * 0.22],
        ],
        0.025,
        0.12,
        6,
      );
    }
  }
  const wx = X(L.main) + gear.W[0],
    wy = L.R + gear.W[1];
  iron(g);
  g.beam([wx, wy, 0.8], [wx + 0.02, wy + 0.17, 0.8], 0.04, 0.08, 0.005, { up: [1, 0, 0] });
  g.m(MAT.STEEL, 1).tint(0.6, 0.6, 0.6);
  g.beam([wx + 0.02, wy + 0.17, 0.8], [X(9.7), 2.08, 0.84], 0.02, 0.05, 0.004);
  g.beam([X(9.7), 2.09, 1.06], [X(L.cabFront), 2.1, 1.06], 0.02, 0.05, 0.004);
  iron(g);
  g.rod([X(9.7), 2.09, 0.82], [X(9.7), 2.09, 1.12], 0.025, 8);
  iron(g);
  g.pipe(
    [
      [X(11.3), 4.1, 0.45],
      [X(11.3), 4.25, 0.45],
    ],
    0.025,
    0.05,
    6,
  );
  if (g.lod < 2)
    g.pipe(
      [
        [X(11.1), 4.02, 0.35],
        [X(L.barrelBack), 4.0, 0.3],
        [X(4.5), 3.96, 0.3],
        [X(L.sbFront + 0.3), 3.97, 0.3],
      ],
      0.013,
      0.1,
      5,
    );
}
export function furnishCab(g) {
  const L_ = L,
    xb = X(L_.fireboxBack) - 0.05;
  brass(g);
  g.rod([xb - 0.12, 3.62, -0.6], [xb - 0.12, 3.62, 0.6], 0.05, 10);
  if (g.lod < 2) {
    for (const z of [-0.85, -0.6, 0.6, 0.85, 0.2]) {
      g.m(MAT.COPPER, 0).tint(0.9, 0.9, 0.9);
      g.pipe(
        [
          [xb - 0.1, 3.6, z * 0.6],
          [xb - 0.1, 3.5, z],
          [xb - 0.1, 2.0, z],
          [xb, 1.8, z],
        ],
        0.014,
        0.06,
        5,
      );
    }
    brass(g, 0);
    for (const z of [-0.2, 0.15]) {
      g.push(xfT(xb - 0.12, 0, z));
      g.cyl(0.03, 2.75, 3.05, 8);
      g.pop();
    }
    for (const [z, y, r] of [
      [-0.4, 3.35, 0.09],
      [0.4, 3.35, 0.08],
      [0.0, 3.45, 0.07],
    ]) {
      g.push(xfMul(xfT(xb - 0.01, y, z), xfRZ(Math.PI / 2)));
      g.cyl(r + 0.015, 0, 0.035, 18);
      g.pop();
    }
  }
  iron(g);
  g.push(xfT(xb - 0.5, 2.3, 0.82));
  const q = [];
  for (let i = 0; i <= 8; i++) {
    const a = 1.1 + i / 8;
    q.push([Math.cos(a) * 0.4, Math.sin(a) * 0.4]);
  }
  for (let i = 8; i >= 0; i--) {
    const a = 1.1 + i / 8;
    q.push([Math.cos(a) * 0.35, Math.sin(a) * 0.35]);
  }
  g.extrude(q, -0.01, 0.01, 0.003);
  g.pop();
  g.m(MAT.INTERIOR, 2).tint(0.8, 1.0, 0.85);
  for (const s of [1, -1]) {
    g.boxMM([X(L.cabBack - 0.56), 1.72, s * 1.465], [X(L.cabFront), 2.74, s * 1.478], 0);
    g.boxMM([X(L.cabBack), 3.61, s * 1.465], [X(L.cabFront), 3.95, s * 1.478], 0);
  }
  if (g.lod === 0) {
    g.m(MAT.GALV, 0).tint(0.6, 0.6, 0.6);
    g.at(X(L.cabFront + 0.3), 1.72, 1.28, () => {
      g.cyl(0.08, 0, 0.2, 12, { r1: 0.05 });
      g.rod([0, 0.2, 0], [0.1, 0.35, 0], 0.01, 5);
    });
    g.m(MAT.LAMP, 3);
    g.at(xb - 0.3, 3.75, 0, () => g.cyl(0.05, -0.04, 0.04, 10));
  }
}
