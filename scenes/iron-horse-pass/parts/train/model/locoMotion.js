import { MAT } from './mats.js';
import { xfT, xfRZ, xfS, xfMul } from './geo.js';
import { castDriver, castCarrier } from './locoWheel.js';
import { latheZ, latheX, hull2, axle, RAIL_C, bolt } from './parts.js';
import { LOCO } from './locoSpec.js';
import { castSlab, loft, fillet, nut, oilCup, steel } from './locoKit.js';
import { K } from '../hero/locoMap.js';
const TAU = Math.PI * 2;
function rodBody(g, x0, x1, h0, h1, w, o = {}) {
  const L = x1 - x0,
    sub0 = g.mat[1];
  const flare = o.flare ?? 0.3,
    reach = Math.min(0.22, 0.2 / L);
  const H = (t) => {
    const e = Math.max(0, 1 - Math.min(t, 1 - t) / reach) ** 2;
    return (h0 + (h1 - h0) * t) * (1 + flare * e);
  };
  if (g.lod === 2) {
    loft(
      g,
      [0, 1].map((t) => {
        const x = x0 + L * t,
          h = h0 + (h1 - h0) * t;
        return [
          [x, -h, w],
          [x, h, w],
          [x, h, -w],
          [x, -h, -w],
        ];
      }),
      { hard: () => true },
    );
    return;
  }
  const hm = (h0 + h1) / 2,
    fl = o.fl ?? Math.max(0.012, hm * 0.36),
    c = o.c ?? Math.min(0.013, fl * 0.36),
    dep = o.dep ?? w * 0.62;
  const e0 = (o.e0 ?? 0.16) / L,
    e1 = 1 - (o.e1 ?? 0.16) / L,
    rr = Math.min(0.2, (hm - fl) / L);
  let ts =
    g.lod === 0
      ? [
          0,
          reach * 0.3,
          reach * 0.6,
          e0 - 0.004,
          e0,
          e0 + rr * 0.25,
          e0 + rr * 0.6,
          e0 + rr,
          0.5,
          e1 - rr,
          e1 - rr * 0.6,
          e1 - rr * 0.25,
          e1,
          e1 + 0.004,
          1 - reach * 0.6,
          1 - reach * 0.3,
          1,
        ]
      : [0, e0, e0 + rr, e1 - rr, e1, 1];
  ts = ts
    .filter((t) => t >= 0 && t <= 1)
    .sort((a, b) => a - b)
    .filter((t, i, a) => !i || t - a[i - 1] > 0.003);
  const open = (t) => {
    const d = Math.min(t - e0, e1 - t) / rr;
    return d <= 0 ? 0 : d >= 1 ? 1 : Math.sqrt(1 - (1 - d) ** 2);
  };
  const secs = ts.map((t) => {
    const x = x0 + L * t,
      h = H(t),
      q = open(t),
      yi = Math.max(0.004, (h - fl) * (0.25 + 0.75 * q)),
      d = dep * Math.min(1, q * 1.6) + 0.0004;
    const f = Math.min(0.01, d * 0.5),
      b = Math.min(0.006, fl * 0.2);
    const half = [
      [w - c, -h],
      [w, -h + c],
      [w, -yi - b],
      [w - b * q - 0.0002, -yi],
      [w - d + f, -yi + f * 0.3],
      [w - d, -yi + f + 0.002],
      [w - d, yi - f - 0.002],
      [w - d + f, yi - f * 0.3],
      [w - b * q - 0.0002, yi],
      [w, yi + b],
      [w, h - c],
      [w - c, h],
    ];
    return [
      ...half,
      ...half
        .slice()
        .reverse()
        .map((p) => [-p[0], p[1]]),
    ].map((p) => [x, p[1], p[0]]);
  });
  const kind = [K.edge, 0, K.edge, K.web, K.web, K.web, K.web, K.web, K.edge, 0, K.edge];
  const kk = (k) => (k < 11 ? kind[k] : k === 11 || k === 23 ? 0 : kind[22 - k]);
  loft(g, secs, {
    cls: (k) => {
      const q = kk(k);
      g.mat[1] = q === K.web ? 5 : sub0;
      g.mat[2] = q;
    },
    wear: (k) => (kk(k) === K.edge ? 1 : 0),
    hard: (k) => {
      const j = k < 12 ? k : 23 - k;
      return j === 0 || j === 1 || j === 2 || j === 3 || j === 8 || j === 9 || j === 10 || j === 11;
    },
  });
  g.mat[1] = sub0;
  g.mat[2] = 0;
}
function eye(g, x, R, w, o = {}) {
  g.push(xfT(x, 0, 0));
  const segs = o.segs || 28,
    ri = o.ri ?? R * 0.55;
  const c = Math.min(0.014, w * 0.4);
  const body = g.mat.slice();
  g.m(MAT.STEEL, 3);
  const rc = ri + (R - ri) * 0.5,
    k = g.lod === 0 ? 0.01 : 0;
  latheZ(
    g,
    k
      ? [
          [ri, -w - k, 1],
          [rc, -w - k, 1],
          [rc + 0.008, -w, 1],
          [R - c, -w, 1],
          [R, -w + c, 1, 1],
          [R, w - c, 1, 1],
          [R - c, w, 1],
          [rc + 0.008, w, 1, 1],
          [rc, w + k, 1, 1],
          [ri, w + k, 1],
          [ri, -w - k, 1],
        ]
      : [
          [ri, -w, 1],
          [R - c, -w, 1],
          [R, -w + c, 1],
          [R, w - c, 1],
          [R - c, w, 1],
          [ri, w, 1],
          [ri, -w, 1],
        ],
    segs,
    { crease: 40 },
  );
  g.mat = body.slice();
  w = w + k;
  if (o.bush !== false && g.lod < 2) {
    g.m(MAT.BRASS, 1);
    latheZ(
      g,
      [
        [ri + 0.004, w + 0.002],
        [ri * 0.8, w + 0.002],
      ],
      segs,
      {},
    );
    latheZ(
      g,
      [
        [ri * 0.8, -w - 0.002],
        [ri + 0.004, -w - 0.002],
      ],
      segs,
      {},
    );
    g.mat = body;
  }
  g.pop();
}
export function driverWheelset(g, idx) {
  const L = LOCO;
  const main = idx === 2;
  for (const side of [1, -1]) {
    g.push(side > 0 ? xfT(0, 0, RAIL_C) : xfMul(xfT(0, 0, -RAIL_C), xfS(1, 1, -1)));
    if (side < 0) g.push(xfRZ(Math.PI / 2));
    castDriver(g, idx, side, main ? L.zEcc - RAIL_C - 0.02 : L.zCpl - RAIL_C + 0.046);
    if (side < 0) g.pop();
    g.pop();
  }
  g.m(MAT.IRON, 0);
  axle(g, RAIL_C - 0.08, 0.11);
}
export function buildReturnCrank(g, E0, zPin, zEcc) {
  const L = LOCO,
    z0 = zEcc - 0.05 - RAIL_C,
    z1 = zEcc - 0.012 - RAIL_C;
  g.m(MAT.STEEL, 3);
  const pts = hull2(
    [
      [L.crank, 0, 0.118],
      [E0[0], E0[1], 0.07],
    ],
    g.lod === 0 ? 20 : 8,
  );
  castSlab(g, pts, z0, z1, 0.01, { steps: 2 });
  if (g.lod < 2) {
    const a = Math.atan2(E0[1], E0[0] - L.crank) + Math.PI;
    g.push(xfMul(xfT(L.crank, 0, 0), xfRZ(a)));
    g.box([0.13, 0, (z0 + z1) / 2], [0.1, 0.13, z1 - z0], 0.008);
    g.m(MAT.STEEL, 1);
    g.mat[2] = K.key;
    g.at(0.14, 0, (z0 + z1) / 2, () => g.cyl(0.016, -0.1, 0.1, 8));
    nut(g, [0.14, 0.065, (z0 + z1) / 2], [0, 1, 0], 0.026);
    nut(g, [0.14, -0.065, (z0 + z1) / 2], [0, -1, 0], 0.026);
    g.mat[2] = 0;
    g.pop();
  }
  g.m(MAT.STEEL, 1);
  g.push(xfT(E0[0], E0[1], 0));
  latheZ(
    g,
    [
      [0.032, zEcc - 0.01 - RAIL_C, 1],
      [0.032, zEcc + 0.05 - RAIL_C, 1],
      [0.045, zEcc + 0.055 - RAIL_C, 1],
      [0.045, zEcc + 0.07 - RAIL_C, 1],
      [0, zEcc + 0.07 - RAIL_C],
    ],
    14,
    {},
  );
  g.pop();
  g.m(MAT.STEEL, 1);
  g.mat[2] = K.key;
  g.push(xfT(L.crank, 0, 0));
  latheZ(
    g,
    [
      [0.095, z1 - 0.002, 1],
      [0.095, z1 + 0.01, 1],
      [0.07, z1 + 0.012],
    ],
    24,
  );
  latheZ(
    g,
    [
      [0.075, z1 + 0.01, 1],
      [0.075, z1 + 0.045, 1, 1],
      [0.06, z1 + 0.055, 1, 1],
      [0, z1 + 0.055],
    ],
    6,
    { crease: 20, minSeg: 6 },
  );
  g.pop();
  g.mat[2] = 0;
}
export function leadWheelset(g) {
  const L = LOCO;
  for (const side of [1, -1]) {
    g.push(side > 0 ? xfT(0, 0, RAIL_C) : xfMul(xfT(0, 0, -RAIL_C), xfS(1, 1, -1)));
    castCarrier(g, L.Rl, 9);
    g.pop();
  }
  axle(g, RAIL_C - 0.08, 0.08);
}
function rodEnd(g, x, R, ri, w, dir, o = {}) {
  const n = g.lod === 0 ? 4 : 1,
    top = R * 1.12,
    bot = R * 0.98,
    back = R * 1.05,
    fwd = R * 0.95;
  const pts = [
    [-back, -bot, R * 0.75],
    [fwd, -bot, R * 0.5],
    [fwd + 0.08, -R * 0.45, 0.02],
    [fwd + 0.08, R * 0.45, 0.02],
    [fwd, R * 0.8, R * 0.5],
    [R * 0.36, R * 0.86, 0.03],
    [R * 0.36, top + 0.03, 0.015],
    [-R * 0.36, top + 0.03, 0.015],
    [-R * 0.36, R * 0.86, 0.03],
    [-back, R * 0.8, R * 0.6],
  ].map((p) => [x + dir * p[0], p[1], p[2]]);
  steel(g, 3);
  castSlab(g, fillet(pts, 0.02, n), -w, w, 0.014, { back: true, steps: 2 });
  if (g.lod === 2) return;
  for (const s of [1, -1])
    g.with(xfMul(xfT(x, 0, 0), xfS(1, 1, s)), () => {
      steel(g, 3, K.machined);
      latheZ(
        g,
        [
          [ri + 0.035, w - 0.002, 1],
          [ri + 0.028, w + 0.01, 1, 1],
          [ri, w + 0.01],
        ],
        28,
      );
      brass2(g);
      latheZ(
        g,
        [
          [ri + 0.012, w + 0.011],
          [ri * 0.85, w + 0.012],
        ],
        28,
      );
    });
  steel(g, 1, K.key);
  g.at(x, top + 0.03, 0, () => {
    g.lathe(
      [
        [0.036, -0.005],
        [0.036, 0.025, 1, 1],
        [0.028, 0.032, 1],
        [0, 0.032],
      ],
      6,
      { minSeg: 6, crease: 20 },
    );
    g.cyl(0.012, 0.03, 0.05, 6);
  });
  if (o.cup) oilCup(g, [x, top + 0.03, 0], 0.03);
  steel(g, 1, K.key);
  g.box([x + dir * 0.02, -bot - 0.015, 0], [0.04, 0.05, 0.03], 0.005);
  nut(g, [x - dir * 0.05, -bot + 0.005, 0], [0, -1, 0], 0.022, { stud: true });
  g.mat[2] = 0;
}
const brass2 = (g) => g.m(MAT.BRASS, 1);
export function couplingRod(g, len, o = {}) {
  g.m(MAT.STEEL, 0);
  const w = 0.044,
    h = o.h ?? 0.104;
  const R0 = o.R0 ?? 0.15,
    R1 = o.R1 ?? 0.15;
  const x0 = o.knuckle ? o.knuckle : R0 * 0.6;
  rodBody(g, x0, len - R1 * 0.6, h, h, w, { e0: o.knuckle ? 0.17 : 0.2, e1: 0.2, flare: 0.35 });
  rodEnd(g, 0, R0, o.ri0 ?? 0.075, w + 0.006, 1, { cup: !!o.knuckle });
  rodEnd(g, len, R1, o.ri1 ?? 0.075, w + 0.006, -1, {});
  if (o.knuckle) {
    const x = o.knuckle;
    steel(g, 3);
    const fork = hull2(
      [
        [R0 * 0.5, 0, R0 * 0.8],
        [x, 0, h + 0.02],
      ],
      g.lod === 0 ? 14 : 6,
    );
    for (const s of [1, -1]) g.with(xfS(1, 1, s), () => castSlab(g, fork, 0.012, w + 0.01, 0.01, { steps: 2 }));
    g.extrude(fork, -0.014, 0.014, 0);
    steel(g, 1, K.key);
    for (const s of [1, -1]) {
      g.push(xfMul(xfT(x, 0, 0), xfS(1, 1, s)));
      latheZ(
        g,
        [
          [0.075, w + 0.008, 1],
          [0.075, w + 0.018, 1, 1],
          [0.05, w + 0.02],
        ],
        20,
      );
      latheZ(
        g,
        [
          [0.05, w + 0.018, 1],
          [0.05, w + 0.042, 1, 1],
          [0.04, w + 0.05, 1],
          [0, w + 0.05],
        ],
        6,
        { crease: 20, minSeg: 6 },
      );
      g.pop();
    }
  }
  g.mat[2] = 0;
}
export function mainRod(g, L) {
  g.m(MAT.STEEL, 0);
  const w = 0.052;
  rodBody(g, 0.3, L - 0.08, 0.152, 0.108, w, { e0: 0.22, e1: 0.5, flare: 0.2, fl: 0.05, dep: 0.032 });
  const n = g.lod === 0 ? 4 : 1,
    W = w + 0.008;
  steel(g, 3);
  castSlab(
    g,
    fillet(
      [
        [-0.25, -0.19, 0.04],
        [0.24, -0.19, 0.06],
        [0.46, -0.12, 0.03],
        [0.46, 0.12, 0.03],
        [0.24, 0.19, 0.06],
        [0.1, 0.19, 0.02],
        [0.08, 0.25, 0.015],
        [-0.06, 0.25, 0.015],
        [-0.08, 0.19, 0.02],
        [-0.25, 0.19, 0.04],
      ],
      0.02,
      n,
    ),
    -W,
    W,
    0.016,
    { back: true, steps: 2 },
  );
  if (g.lod < 2)
    for (const s of [1, -1])
      g.with(xfS(1, 1, s), () => {
        g.m(MAT.BRASS, 1);
        castSlab(
          g,
          fillet(
            [
              [-0.14, -0.135],
              [0.13, -0.135],
              [0.13, 0.135],
              [-0.14, 0.135],
            ],
            0.03,
            2,
          ),
          W - 0.004,
          W + 0.008,
          0.005,
          { steps: 1, capBack: false },
        );
        steel(g, 3, K.machined);
        latheZ(
          g,
          [
            [0.128, W + 0.006, 1],
            [0.122, W + 0.018, 1, 1],
            [0.095, W + 0.018],
          ],
          32,
        );
        steel(g, 1, K.key);
        g.extrude(
          [
            [-0.215, -0.14],
            [-0.155, -0.14],
            [-0.155, 0.14],
            [-0.19, 0.14],
          ],
          W - 0.004,
          W + 0.01,
          0.004,
        );
        for (const y of [-0.09, 0.09]) nut(g, [0.2, y, W], [0, 0, 1], 0.026);
      });
  steel(g, 1, K.key);
  g.at(-0.185, 0, 0, () => g.cyl(0.02, -0.27, 0.25, 8));
  for (const [y, d, r] of [
    [0.19, 1, 0.036],
    [-0.19, -1, 0.036],
    [-0.225, -1, 0.032],
  ])
    nut(g, [-0.185, y, 0], [0, d, 0], r, { maxLod: 1 });
  g.mat[2] = 0;
  oilCup(g, [0.01, 0.25, 0], 0.036);
  steel(g, 0);
  eye(g, L, 0.12, w + 0.004, { ri: 0.07 });
}
export function crosshead(g, rodLen, kOff, o = {}) {
  const L = LOCO,
    gd = L.guide,
    bh = gd - 0.05,
    fz = 0.085;
  g.m(MAT.STEEL, 3);
  castSlab(
    g,
    fillet(
      [
        [-0.34, -bh],
        [0.2, -bh],
        [0.27, -0.09],
        [0.27, 0.09],
        [0.2, bh],
        [-0.34, bh],
      ],
      0.012,
      2,
    ),
    -0.08,
    fz,
    0.01,
    { steps: 1 },
  );
  g.m(MAT.STEEL, 3);
  for (const sy of [-1, 1]) g.box([-0.05, sy * (gd - 0.032), 0], [0.64, 0.058, 0.16], 0.01);
  g.m(MAT.BRASS, 1);
  for (const sy of [-1, 1]) g.box([-0.05, sy * (gd - 0.004), 0], [0.6, 0.008, 0.13], 0.002);
  g.m(MAT.STEEL, 3);
  castSlab(
    g,
    fillet(
      [
        [-0.27, -0.1],
        [0.16, -0.1],
        [0.2, -0.06],
        [0.2, 0.06],
        [0.16, 0.1],
        [-0.27, 0.1],
      ],
      0.01,
      1,
    ),
    fz - 0.005,
    fz + 0.026,
    0.008,
    { steps: 1, capBack: false },
  );
  if (g.lod < 2) {
    steel(g, 5, K.web);
    for (const sy of [-1, 1]) g.box([-0.05, sy * (gd - 0.062), 0.081], [0.56, 0.012, 0.006], 0);
    steel(g, 3);
  }
  if (g.lod === 0) {
    g.m(MAT.STEEL, 1);
    for (const x of [-0.3, -0.18, 0.17])
      for (const sy of [-1, 1]) bolt(g, [x, sy * (gd - 0.03), 0.08], [0, 0, 1], 0.02);
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * TAU;
      bolt(g, [Math.cos(a) * 0.112, Math.sin(a) * 0.112, fz + 0.018], [0, 0, 1], 0.013);
    }
  }
  g.m(MAT.STEEL, 1);
  latheZ(
    g,
    [
      [0.098, fz + 0.015, 1],
      [0.098, fz + 0.03, 1],
      [0.07, fz + 0.034],
    ],
    24,
  );
  latheZ(
    g,
    [
      [0.07, fz + 0.03, 1],
      [0.07, 0.15, 1, 1],
      [0.058, 0.158, 1],
      [0, 0.158],
    ],
    8,
    { crease: 20, minSeg: 6 },
  );
  if (g.lod < 2) {
    g.m(MAT.IRON, 0);
    latheZ(
      g,
      [
        [0.035, 0.15, 1],
        [0.033, 0.165, 1],
        [0, 0.167],
      ],
      12,
    );
  }
  g.m(MAT.STEEL, 2);
  latheX(
    g,
    [
      [0.062, 0.24, 1],
      [0.062, rodLen, 1],
      [0, rodLen],
    ],
    20,
    {},
  );
  g.m(MAT.STEEL, 3);
  latheX(
    g,
    [
      [0.12, 0.2, 1],
      [0.1, 0.29, 1],
      [0.1, 0.315, 1],
    ],
    20,
  );
  g.m(MAT.BRASS, 1);
  latheX(
    g,
    [
      [0.095, 0.31, 1],
      [0.095, 0.34, 1],
      [0.085, 0.355, 1],
      [0.062, 0.36],
    ],
    16,
  );
  steel(g, 1, K.key);
  if (g.lod < 2)
    g.extrude(
      [
        [0.19, -0.15],
        [0.235, -0.15],
        [0.25, 0.16],
        [0.19, 0.16],
      ],
      -0.018,
      0.018,
      0.005,
    );
  g.mat[2] = 0;
  g.m(MAT.STEEL, 4);
  const kz = o.kz ?? 0.16;
  const arm = hull2(
    [
      [-0.15, -0.04, 0.08],
      [-0.26, -0.06, 0.06],
      [kOff[0], kOff[1], 0.065],
    ],
    12,
  );
  g.push(xfT(0, 0, kz - 0.012));
  castSlab(g, arm, -0.02, 0.02, 0.01, { steps: 2 });
  g.pop();
  g.box([-0.21, -0.05, (kz + 0.05) * 0.5], [0.2, 0.12, kz - 0.07], 0.012);
  if (g.lod === 0) {
    g.m(MAT.STEEL, 1);
    for (const x of [-0.15, -0.26]) for (const y of [-0.02, -0.09]) bolt(g, [x, y, kz + 0.006], [0, 0, 1], 0.022);
  }
  g.m(MAT.STEEL, 1);
  g.push(xfT(kOff[0], kOff[1], 0));
  latheZ(
    g,
    [
      [0.03, kz - 0.03, 1],
      [0.03, kz + 0.06, 1],
      [0, kz + 0.06],
    ],
    10,
    {},
  );
  g.pop();
}
export function link(g, len, r0, r1, w, h, o = {}) {
  g.m(MAT.STEEL, o.mat ?? 4);
  const n = g.lod === 0 ? 10 : 5;
  const pts = hull2([[0, 0, r0], [len, 0, r1], ...(o.mid ? o.mid : [])], n);
  if (o.waist) {
    rodBody(g, 0, len, h * 1.05, h * 1.05 * (o.taper ?? 1), w * 1.25, {
      flare: 0.25,
      e0: r0 + 0.06,
      e1: r1 + 0.06,
      fl: Math.max(0.016, h * 0.4),
      c: 0.008,
      dep: w * 0.7,
    });
    eye(g, 0, r0, w, { ri: r0 * 0.5, segs: 16 });
    eye(g, len, r1, w, { ri: r1 * 0.5, segs: 16 });
  } else {
    g.extrude(pts, -w, w, Math.min(0.005, w * 0.4));
  }
  if (g.lod < 2) {
    g.m(MAT.STEEL, 1);
    for (const [x, r] of [
      [0, r0],
      [len, r1],
    ]) {
      g.push(xfT(x, 0, 0));
      const w2 = w + (g.lod === 0 ? 0.008 : 0);
      for (const s of [1, -1]) {
        g.push(xfS(1, 1, s));
        latheZ(
          g,
          [
            [r * 0.5, w2 - 0.002, 1],
            [r * 0.5, w2 + 0.006, 1],
          ],
          12,
        );
        latheZ(
          g,
          [
            [r * 0.4, w2 + 0.004, 1],
            [r * 0.4, w2 + 0.02, 1],
            [r * 0.3, w2 + 0.025, 1],
            [0, w2 + 0.025],
          ],
          6,
          { crease: 20, minSeg: 6 },
        );
        g.pop();
      }
      g.pop();
    }
  }
}
export function expansionLink(g, gear) {
  const Lr = gear.Lr;
  const c = gear.slotC;
  const a0 = Math.atan2(-c[1], -c[0]);
  const span = 0.3;
  const n = g.lod === 0 ? 12 : 5;
  const arc = (u, dr) => {
    const al = a0 - u / Lr;
    return [c[0] + (Lr + dr) * Math.cos(al), c[1] + (Lr + dr) * Math.sin(al)];
  };
  g.m(MAT.STEEL, 4);
  const ht = 0.019;
  for (const z of [-0.037, 0.037]) {
    for (const side of [-1, 1]) {
      const pts = [];
      const wIn = 0.03,
        wOut = 0.108;
      for (let i = 0; i <= n; i++) {
        const u = -span - 0.03 + ((2 * span + 0.06) * i) / n;
        pts.push(arc(u, side * wIn));
      }
      for (let i = n; i >= 0; i--) {
        const u = -span - 0.03 + ((2 * span + 0.06) * i) / n;
        pts.push(arc(u, side * wOut));
      }
      g.push(xfT(0, 0, z));
      g.extrude(pts, -ht, ht, 0.005, { crease: 40 });
      g.pop();
    }
    for (const u of [-span - 0.03, span + 0.03]) {
      const pts = [arc(u - 0.04, -0.107), arc(u + 0.04, -0.107), arc(u + 0.04, 0.107), arc(u - 0.04, 0.107)];
      g.push(xfT(0, 0, z));
      g.extrude(pts, -ht - 0.001, ht + 0.001, 0.004);
      g.pop();
      if (z > 0)
        g.extrude(
          [arc(u - 0.035, -0.1), arc(u + 0.035, -0.1), arc(u + 0.035, 0.1), arc(u - 0.035, 0.1)],
          -0.02,
          0.02,
          0,
        );
      if (g.lod === 0 && z > 0) {
        g.m(MAT.STEEL, 1);
        for (const d of [-0.055, 0.055]) {
          const q = arc(u, d);
          for (const s of [1, -1]) bolt(g, [q[0], q[1], s * 0.057], [0, 0, s], 0.013);
        }
        g.m(MAT.STEEL, 4);
      }
    }
  }
  const sad = hull2(
    [
      [-0.085, 0, 0.05],
      [0.085, 0, 0.05],
      [0, 0, 0.072],
    ],
    g.lod ? 8 : 16,
  );
  for (const s of [-1, 1]) {
    g.push(xfS(1, 1, s));
    g.m(MAT.STEEL, 4);
    g.extrude(sad, 0.054, 0.07, 0.004);
    if (s < 0)
      latheZ(
        g,
        [
          [0.058, 0.066, 1],
          [0.058, 0.085, 1],
          [0.045, 0.09, 1],
          [0.045, 0.12, 1],
          [0, 0.12],
        ],
        20,
        {},
      );
    else {
      latheZ(
        g,
        [
          [0.056, 0.066, 1],
          [0.056, 0.084, 1],
          [0.048, 0.092, 1],
          [0, 0.092],
        ],
        20,
        {},
      );
      if (g.lod < 2) {
        g.m(MAT.STEEL, 1);
        latheZ(
          g,
          [
            [0.03, 0.09, 1],
            [0.03, 0.108, 1],
            [0.024, 0.113, 1],
            [0, 0.113],
          ],
          6,
          { crease: 20, minSeg: 6 },
        );
      }
      if (g.lod === 0) for (const x of [-0.1, 0.1]) bolt(g, [x, 0, 0.07], [0, 0, 1], 0.012);
    }
    g.pop();
  }
  g.m(MAT.STEEL, 4);
  const F = gear.foot;
  const fb = arc(-span, 0);
  const foot = hull2(
    [
      [fb[0], fb[1] - 0.05, 0.095],
      [F[0], F[1], 0.078],
    ],
    12,
  );
  g.extrude(foot, -0.028, 0.03, 0.006);
  g.m(MAT.STEEL, 1);
  g.push(xfT(F[0], F[1], 0));
  latheZ(
    g,
    [
      [0.025, -0.06, 1],
      [0.025, 0.06, 1],
      [0, 0.06],
    ],
    10,
    {},
  );
  g.pop();
}
export function dieBlock(g) {
  g.m(MAT.STEEL, 1);
  g.box([0, 0, 0], [0.058, 0.14, 0.06], 0.006);
}
export function combinationLever(g, a, b) {
  g.m(MAT.STEEL, 4);
  const N = g.lod === 0 ? 12 : 5,
    hd = 0.06;
  g.extrude(
    hull2(
      [
        [0, 0, 0.064],
        [0, -a, 0.075],
      ],
      N,
    ),
    -0.018,
    0.018,
    0.006,
  );
  g.push(xfMul(xfT(0, -a, 0), xfRZ(-Math.PI / 2)));
  rodBody(g, 0, b, hd, hd * 0.72, 0.021, { flare: 0.25, e0: 0.14, e1: 0.12, fl: 0.02, c: 0.008, dep: 0.013 });
  g.m(MAT.STEEL, 4);
  eye(g, b, 0.062, 0.018, { ri: 0.03, segs: 20, bush: false });
  g.pop();
  g.m(MAT.STEEL, 1);
  for (const y of [0, -a, -a - b]) {
    g.push(xfT(0, y, 0));
    latheZ(
      g,
      [
        [0, -0.06],
        [0.03, -0.058, 1],
        [0.03, -0.045, 1],
        [0.022, -0.045, 1],
        [0.022, 0.03, 1],
        [0.03, 0.03, 1],
        [0.03, 0.042, 1],
        [0, 0.046],
      ],
      12,
      {},
    );
    g.pop();
  }
}
export function valveStem(g, len) {
  g.m(MAT.STEEL, 2);
  latheX(
    g,
    [
      [0.032, 0.05, 1],
      [0.032, len, 1],
      [0, len],
    ],
    10,
    {},
  );
  g.m(MAT.STEEL, 4);
  g.box([0.07, 0, 0], [0.18, 0.13, 0.08], 0.014);
  if (g.lod === 0) {
    steel(g, 1, K.key);
    for (const y of [-0.035, 0.035]) for (const s of [1, -1]) nut(g, [0.1, y, s * 0.04], [0, 0, s], 0.016);
    steel(g, 4);
  }
  g.box([0.0, 0, 0], [0.06, 0.1, 0.03], 0.005);
}
