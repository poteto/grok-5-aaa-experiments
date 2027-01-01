//
//
import {
  MAT,
  M,
  reseed,
  surf,
  spline,
  globe,
  union,
  collar,
  along,
  nut,
  latheX,
  latheZ,
  lerp,
  add,
  sub,
  norm,
  TAU,
  hex,
} from './kit.js';
import { LOCO as L } from '../../model/locoSpec.js';
import { doorX, DOOR } from '../../model/locoFront.js';
import { LAMP, CLASS } from './map.js';

const FX = -L.sbFront + 0.015,
  BY = L.boilerY;

/*                                                                     */
function lens(g, sub, r, y, dome, segs) {
  g.m(MAT.LAMP, sub, 0);
  g.mat[2] = 0;
  g.tint(1, 1, 1);
  g.ao(1);
  const n = g.seg(segs, 12),
    rings = g.lod ? 2 : 4,
    c0 = g.v([0, y + dome, 0], [0, 1, 0], 0, 0);
  let prev = -1;
  for (let j = 1; j <= rings; j++) {
    const t = j / rings,
      b = g.nv,
      s = (2 * dome * t) / r;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a);
      g.v([ca * r * t, y + dome * (1 - t * t), sa * r * t], [ca * s, 1, sa * s], ca * t, sa * t);
    }
    for (let i = 0; i < n; i++) {
      if (prev < 0) g.tri(c0, b + i, b + i + 1);
      else g.quad(prev + i, b + i, b + i + 1, prev + i + 1);
    }
    prev = b;
  }
  g.ao(0.95);
}

function lamps(g) {
  //
  g.at(-L.sbFront + LAMP.x, BY + L.smokeboxR + LAMP.y, 0, () => {
    const r = LAMP.r,
      f = LAMP.face;
    M(g, 'bezel');
    latheX(
      g,
      [
        [0.25, -0.03],
        [0.256, -0.02, 1],
        [0.256, 0.012, 1],
        [0.246, 0.026],
        [r + 0.012, f + 0.008, 1],
        [r, f + 0.004, 1],
        [r - 0.002, f - 0.01],
      ],
      48,
    );
    if (!g.lod)
      for (const a of [0.3, 2.4, 4.5]) {
        g.box([0.0, Math.cos(a) * 0.263, Math.sin(a) * 0.263], [0.05, 0.036, 0.036], 0.008);
      }
    along(g, [0, 0, 0], [1, 0, 0], () => lens(g, 0, r, f, 0.022, 48));
  });
  g.sides(() =>
    g.at(-L.sbFront + CLASS.x, BY + CLASS.y, CLASS.z, () => {
      M(g, 'brass');
      g.lathe(
        [
          [0.1, 0.085],
          [0.108, 0.09, 1],
          [0.108, 0.112, 1],
          [0.052, 0.155, 1],
          [0.044, 0.2, 1],
          [0.066, 0.21, 1],
          [0.03, 0.235],
          [0, 0.25],
        ],
        18,
        { crease: 60 },
      );
      g.lathe(
        [
          [0.062, -0.152],
          [0.09, -0.105, 1],
          [0.09, -0.085, 1],
          [0.085, -0.08],
        ],
        18,
      );
      for (const d of [
        [1, 0, 0],
        [0, 0, 1],
      ])
        along(g, [0, 0, 0], d, () => {
          const r = CLASS.r,
            f = CLASS.face;
          M(g, 'bezel');
          g.lathe(
            [
              [0.064, 0.07],
              [0.076, 0.11, 1],
              [0.076, f - 0.004, 1],
              [r + 0.004, f + 0.004, 1],
              [r, f - 0.004],
            ],
            16,
          );
          //
          if (!g.lod)
            g.lathe(
              [
                [0.077, f - 0.01],
                [0.084, f + 0.025, 1],
                [0.079, f + 0.025, 1],
                [0.072, f - 0.01],
              ],
              16,
              { a0: -2.6, a1: -0.54 },
            );
          lens(g, 2, r, f, 0.012, 20);
        });
    }),
  );
}

/*                                                                                                             */
function blower(g) {
  const on = (a, r, o) => [FX + o, BY + Math.cos(a) * r, Math.sin(a) * r];
  const pts = [];
  for (let i = 0; i <= 10; i++) pts.push(on(lerp(2.75, 1.75, i / 10), 0.9, 0.1));
  const end = pts[10];
  M(g, 'copper');
  g.tube(
    spline(
      [
        [FX - 0.05, 1.95, 0.3],
        [FX + 0.08, 2.02, 0.36],
        ...pts,
        add(end, [-0.02, 0.06, 0.1]),
        [FX - 0.2, end[1] + 0.02, 1.08],
        [FX - 0.55, end[1] - 0.05, 1.06],
        [FX - 0.6, end[1] - 0.08, 0.95],
      ],
      g.lod ? 2 : 4,
    ),
    0.02,
    8,
    { caps: false },
  );
  const v = pts[5],
    t = norm(sub(pts[6], pts[4]));
  globe(g, v, t, 0.036, norm([1, 0.2, 0.3]), 'red');
  M(g, 'brass');
  for (const i of [2, 8]) union(g, pts[i], sub(pts[i + 1], pts[i - 1]), 0.02);
  M(g, 'iron');
  for (const i of [1, 3, 7, 9]) {
    const a = lerp(2.75, 1.75, i / 10);
    g.rod(on(a, 0.9, -0.01), pts[i], 0.01, 6);
    collar(g, pts[i], sub(pts[i + 1], pts[i - 1]), 0.02, 0.012, 0.008, 8);
  }
  //
  const y = -0.36,
    z = 0.16,
    x = FX + DOOR.bulge + doorX(Math.hypot(y, z));
  along(g, [x - 0.01, BY + y, z], norm([1, y, z]), () => {
    M(g, 'graph');
    g.lathe(
      [
        [0.1, -0.01],
        [0.1, 0.015, 1],
        [0.085, 0.025, 1],
        [0.06, 0.035],
        [0, 0.04],
      ],
      20,
    );
    M(g, 'steel');
    g.cyl(0.018, 0.03, 0.07, 8);
    g.rod([-0.07, 0.07, 0], [0.07, 0.07, 0], 0.012, 6);
    if (!g.lod)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        nut(g, [Math.cos(a) * 0.09, 0.018, Math.sin(a) * 0.09], [0, 1, 0], 0.01, { washer: false });
      }
  });
}

/*                                                                */
function lube(g) {
  const x = -5.75,
    y = L.runY;
  g.sides(() => {
    M(g, 'lube');
    g.boxMM([x - 0.255, y + 0.218, 1.115], [x + 0.255, y + 0.256, 1.366], 0.01);
    g.at(x, y + 0.25, 1.24, () =>
      g.lathe(
        [
          [0.06, 0],
          [0.06, 0.05, 1],
          [0.07, 0.055, 1],
          [0.07, 0.075, 1],
          [0.03, 0.09],
          [0, 0.09],
        ],
        14,
      ),
    );
    for (const e of [-1, 1])
      g.at(x + e * 0.15, y + 0.12, 1.34, () => {
        M(g, 'lube');
        latheZ(
          g,
          [
            [0.05, -0.01],
            [0.05, 0.022, 1],
            [0.036, 0.026, 1],
            [0.034, 0.018],
          ],
          16,
        );
        M(g, 'water');
        latheZ(
          g,
          [
            [0.035, 0.019],
            [0, 0.022],
          ],
          16,
        );
      });
    M(g, 'lube');
    for (let i = 0; i < 4; i++) g.at(x - 0.16 + i * 0.105, y + 0.25, 1.32, () => g.cyl(0.022, 0, 0.04, 6, hex));
  });
}

export function buildFront(g) {
  reseed(5);
  g.setBone(0);
  g.ao(0.95);
  lamps(g);
  if (g.lod < 2) {
    blower(g);
    lube(g);
  }
  g.ao(1);
}
