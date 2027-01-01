import * as k from './kit.js';
import { gear } from '../../model/locoRig.js';
import { PILOT } from '../../model/locoPilot.js';
const {
  X,
  M,
  BY,
  L,
  collar,
  flange,
  bar,
  slab,
  member,
  boss,
  bandX,
  bandY,
  along,
  latheX,
  latheZ,
  nut,
  head,
  hex,
  lerp,
  xfT,
  xfMul,
  xfRY,
  fillet,
} = k;
export function bracket(g) {
  const G = gear().g,
    mx = X(L.main),
    tx = mx + G.T[0],
    ty = L.R + G.T[1],
    wx = mx + G.W[0],
    wy = L.R + G.W[1];
  const yx = mx + G.xb - 0.38,
    top = L.runY - 0.02;
  const xr = tx - 0.62,
    xf = yx + 0.8,
    yt = 1.93;
  const z0 = 0.92,
    z1 = 1.1;
  const web = (pts, a = 0.98, b = 1.03) => {
    M(g, 'web');
    g.ao(0.8);
    g.extrude(fillet(pts, 0.05, 2), a, b, 0.01);
    g.ao(1);
    M(g, 'frame');
  };
  const rib = (pts, r, f = z1 - 0.012) => member(g, pts, r, z0 + 0.03, f, { ch: 0.025 });
  web([
    [xr + 0.05, yt],
    [tx - 0.3, yt],
    [tx - 0.3, 1.66],
    [xr + 0.05, 1.8],
  ]);
  web([
    [tx - 0.3, yt],
    [tx + 0.2, yt],
    [tx + 0.2, 1.56],
    [tx - 0.05, 1.56],
    [tx - 0.3, 1.66],
  ]);
  web([
    [wx - 0.2, yt],
    [wx + 0.22, yt],
    [yx + 0.1, 1.58],
    [yx - 0.3, 1.56],
  ]);
  web([
    [xf - 0.35, yt],
    [xf - 0.05, yt],
    [xf - 0.1, 1.76],
    [xf - 0.35, 1.68],
  ]);
  const loop = [
    [xr + 0.4, yt],
    [xf - 0.05, yt],
    [xf - 0.1, 1.76],
    [yx + 0.25, 1.62],
    [yx - 0.1, 1.56],
    [tx - 0.05, 1.56],
    [tx - 0.3, 1.66],
    [xr + 0.05, 1.8],
    [xr + 0.05, yt],
    [xr + 0.42, yt],
  ];
  member(g, loop, 0.068, z0, z1, { bend: 0.08, ch: 0.03 });
  for (const [a, b] of [
    [
      [tx - 0.3, yt],
      [tx - 0.3, 1.66],
    ],
    [
      [tx + 0.2, yt],
      [tx + 0.2, 1.56],
    ],
    [
      [wx - 0.2, yt],
      [yx - 0.3, 1.56],
    ],
    [
      [wx + 0.22, yt],
      [yx + 0.1, 1.58],
    ],
    [
      [xf - 0.35, yt],
      [xf - 0.35, 1.68],
    ],
  ])
    rib([a, b], (t) => 0.042 + 0.012 * Math.abs(2 * t - 1));
  M(g, 'web');
  bar(g, [tx, ty + 0.02], [tx, 1.7], 0.13, 0.2, z0 + 0.03, z1 - 0.02, 0.03);
  M(g, 'frame');
  g.at(tx, ty, 0, () =>
    latheZ(
      g,
      [
        [0.1, z1 - 0.01, 1],
        [0.095, z1 + 0.025, 1],
        [0, z1 + 0.025],
      ],
      24,
    ),
  );
  boss(g, wx, wy - 0.04, 0.13, z0 + 0.05, z1 + 0.01, 24);
  slab(
    g,
    [
      [wx - 0.21, wy - 0.08],
      [wx + 0.21, wy - 0.08],
      [wx + 0.21, wy],
      [wx - 0.21, wy],
    ],
    0.98,
    z1,
    0.015,
    0.012,
  );
  const y0 = L.R + 0.27,
    y1 = 1.58;
  web(
    [
      [yx - 0.15, y0],
      [yx + 0.03, y0],
      [yx + 0.12, y1],
      [yx - 0.32, y1],
    ],
    1.02,
    1.115,
  );
  member(
    g,
    [
      [yx - 0.13, y0],
      [yx - 0.17, 1.3],
      [yx - 0.3, y1],
    ],
    (t) => 0.03 + 0.012 * t,
    1.02,
    1.165,
    { ch: 0.03 },
  );
  member(
    g,
    [
      [yx + 0.01, y0],
      [yx + 0.03, 1.3],
      [yx + 0.11, y1],
    ],
    (t) => 0.03 + 0.012 * t,
    1.02,
    1.165,
    { ch: 0.03 },
  );
  member(
    g,
    [
      [yx - 0.06, y0 + 0.06],
      [yx - 0.07, 1.3],
      [yx - 0.09, y1],
    ],
    (t) => 0.018 + 0.014 * t,
    1.1,
    1.15,
    { ch: 0.025 },
  );
  member(
    g,
    [
      [yx - 0.16, y0 + 0.03],
      [yx + 0.04, y0 + 0.03],
    ],
    0.035,
    1.02,
    1.168,
    { ch: 0.025 },
  );
  for (const x of [xr + 0.25, wx, xf - 0.2]) {
    slab(
      g,
      [
        [x - 0.2, yt],
        [x + 0.2, yt],
        [x + 0.11, top + 0.02],
        [x - 0.11, top + 0.02],
      ],
      0.95,
      1.08,
      0.03,
      0.02,
    );
    g.boxMM([x - 0.2, top - 0.07, 0.6], [x + 0.2, top + 0.02, 1.13], 0.015);
  }
  for (const x of [tx - 0.3, yx + 0.3]) g.boxMM([x - 0.08, 1.68, 0.55], [x + 0.08, 1.92, 0.97], 0.02);
  M(g, 'iron');
  if (!g.lod) {
    for (const e of [-1, 1]) {
      nut(g, [wx + e * 0.17, wy - 0.04, z1], [0, 0, 1], 0.022);
      nut(g, [tx + e * 0.13, 1.75, 1.03], [0, 0, 1], 0.026);
    }
    for (const x of [xr + 0.2, xf - 0.2]) nut(g, [x, 1.83, 1.03], [0, 0, 1], 0.026);
    for (const [dx, dy] of [
      [-0.17, 1.45],
      [-0.01, 1.45],
    ])
      nut(g, [yx + dx, dy, 1.115], [0, 0, 1], 0.026);
  }
  M(g, 'forged');
  boss(g, wx, wy, 0.07, z1, z1 + 0.03, 20);
}
function pack(g, x, y, z, len, n, w = 0.13, camber = 0.07) {
  const t = 0.018,
    N = g.lod ? 3 : n,
    tt = (t * n) / N;
  M(g, 'spring');
  for (let i = 0; i < N; i++) {
    const l = len * (1 - (i / N) * 0.75),
      m = g.lod ? 3 : 8,
      path = [];
    for (let j = 0; j <= m; j++) {
      const u = (j / m) * 2 - 1,
        xx = (u * l) / 2;
      path.push([x + xx, y + camber * ((2 * xx) / len) ** 2 - i * tt, z]);
    }
    g.sweep(
      path,
      [
        [-w / 2, -tt / 2 + 0.001],
        [w / 2, -tt / 2 + 0.001],
        [w / 2, tt / 2 - 0.001],
        [-w / 2, tt / 2 - 0.001],
      ],
      { closedSec: true, up: [0, 1, 0], crease: 30 },
    );
  }
  M(g, 'cast');
  g.box([x, y - (n * t) / 2, z], [0.14, n * t + 0.05, w + 0.04], 0.012);
}
export function suspension(g) {
  const z = 0.56;
  L.drivers.forEach((s, i) => {
    const x = X(s);
    pack(g, x, 1.62, z, 1.15, 9);
    M(g, 'cast');
    g.boxMM([x - 0.07, 1.2, z - 0.05], [x + 0.07, 1.46, z + 0.05], 0.012);
    M(g, 'iron');
    for (const e of [-1, 1]) {
      const hx = x + e * 0.57;
      g.boxMM([hx - 0.025, 1.25, z - 0.075], [hx + 0.025, 1.74, z + 0.075], 0.006);
      boss(g, hx, 1.69, 0.035, z + 0.07, z + 0.1, 10);
    }
    if (i < 3) {
      const ex = x - L.pitch / 2;
      M(g, 'cast');
      bar(g, [ex - 0.26, 1.3], [ex + 0.26, 1.3], 0.05, 0.05, z - 0.04, z + 0.06, 0.012);
      bar(g, [ex, 1.3], [ex, 1.75], 0.07, 0.05, z - 0.05, z + 0.03, 0.012);
      M(g, 'iron');
      nut(g, [ex, 1.3, z + 0.06], [0, 0, 1], 0.035);
    }
  });
  M(g, 'cast');
  g.boxMM([X(L.drivers[3] + 0.6), 1.22, 0.48], [X(L.d1 - 0.7), 1.3, 0.63], 0.015);
}
export function stack(g) {
  const x = X(L.stack),
    y0 = BY + L.smokeboxR,
    H = L.stackTop - y0;
  g.at(x, y0, 0, () => {
    M(g, 'graph');
    g.lathe(
      [
        [0.27, H - 0.3],
        [0.3, H - 0.29, 1],
        [0.315, H - 0.27, 1, 1],
        [0.315, H - 0.24, 1],
        [0.3, H - 0.23, 1],
        [0.33, H - 0.17],
        [0.38, H - 0.12],
        [0.4, H - 0.09, 1, 1],
        [0.4, H - 0.03, 1, 1],
        [0.385, H - 0.002, 1],
        [0.27, H - 0.002, 1],
        [0.255, H - 0.03],
      ],
      40,
      { crease: 50 },
    );
    M(g, 'cast');
    bandY(g, 0.3, 0.2, 0.025, 0.02, 40);
  });
}
export function front(g) {
  const fx = X(L.sbFront) + 0.015;
  M(g, 'iron');
  const arc = [];
  for (let i = 0; i <= 16; i++) {
    const a = lerp(-1.25, 1.25, i / 16);
    arc.push([fx + 0.2, BY + Math.cos(a) * 0.86, Math.sin(a) * 0.86]);
  }
  g.tube(arc, 0.02, 8);
  for (const a of [-1.25, -0.6, 0.6, 1.25]) {
    const p = [fx + 0.2, BY + Math.cos(a) * 0.86, Math.sin(a) * 0.86];
    g.rod([fx - 0.01, p[1], p[2]], p, 0.014, 6);
    along(g, [fx, p[1], p[2]], [1, 0, 0], () =>
      g.lathe(
        [
          [0.04, 0],
          [0.04, 0.015, 1],
          [0.015, 0.04],
        ],
        10,
      ),
    );
  }
  const hx = X(L.sbFront) + 0.155,
    hy = BY + L.smokeboxR + 0.32;
  g.at(hx, hy, 0, () => {
    M(g, 'iron');
    latheX(
      g,
      [
        [0.2, -0.06, 1],
        [0.245, -0.05, 1],
        [0.25, -0.01, 1, 1],
        [0.235, 0.02, 1],
        [0.19, 0.02, 1],
        [0.185, 0.0],
      ],
      40,
    );
    M(g, 'cast');
    latheX(
      g,
      [
        [0, -0.5],
        [0.14, -0.49],
        [0.2, -0.44],
        [0.225, -0.36],
        [0.228, -0.05],
      ],
      40,
      { crease: 60 },
    );
  });
  g.sides(() => {
    const cx = X(L.sbFront) - 0.22,
      cy = BY + 0.62,
      cz = 0.98;
    M(g, 'cast');
    g.beam([cx, cy - 0.25, 0.8], [cx, cy - 0.14, cz], 0.04, 0.04, 0.006);
    g.at(cx, cy, cz, () => {
      g.lathe(
        [
          [0, -0.16],
          [0.06, -0.15],
          [0.085, -0.1],
          [0.085, 0.08, 1],
          [0.1, 0.09, 1],
          [0.1, 0.11, 1],
          [0.05, 0.15, 1],
          [0.04, 0.2, 1],
          [0.06, 0.21, 1],
          [0, 0.24],
        ],
        18,
        { crease: 60 },
      );
      for (const d of [
        [1, 0, 0],
        [0, 0, 1],
      ])
        along(g, [0, 0, 0], d, () => {
          M(g, 'iron');
          g.lathe(
            [
              [0.06, 0.06],
              [0.068, 0.11, 1],
              [0.068, 0.13, 1],
              [0.055, 0.13, 1],
            ],
            16,
          );
          g.m(k.MAT.LAMP, 2);
          g.mat[2] = 0;
          g.lathe(
            [
              [0.056, 0.12],
              [0.03, 0.13],
              [0, 0.133],
            ],
            16,
          );
        });
      M(g, 'cast');
    });
    const a = [PILOT.beamX - 0.12, PILOT.deckY, 0.62],
      b = [fx + 0.02, BY - 0.55, 0.72];
    M(g, 'cast');
    g.rod(a, b, 0.035, 10);
    g.box([a[0], a[1] + 0.03, a[2]], [0.16, 0.07, 0.14], 0.012);
    along(g, k.lerp3(a, b, 0.5), k.sub(b, a), () => {
      M(g, 'iron');
      g.lathe(
        [
          [0.035, -0.14],
          [0.055, -0.1, 1],
          [0.055, 0.1, 1],
          [0.035, 0.14],
        ],
        6,
        hex,
      );
    });
    M(g, 'cast');
    g.at(b[0], b[1], b[2], () =>
      latheX(
        g,
        [
          [0.08, -0.03, 1],
          [0.08, 0.04, 1],
          [0.04, 0.08, 1],
          [0, 0.09],
        ],
        14,
      ),
    );
    if (g.lod < 2) {
      M(g, 'cast');
      const d0 = PILOT.deckBack,
        d1 = PILOT.beamX - 0.2;
      for (const y of [1.1, 1.25]) g.boxMM([d0, y - 0.018, 1.39], [d1, y + 0.018, 1.44], 0.006);
      for (let x = d0 + 0.19; x < d1 - 0.1; x += 0.44) g.boxMM([x - 0.015, 1.1, 1.39], [x + 0.015, 1.25, 1.435], 0.005);
    }
    M(g, 'cast');
    for (const z of [0.55, 0.95]) {
      g.boxMM([PILOT.beamX - 0.01, L.beamY - 0.2, z - 0.05], [PILOT.beamX + 0.02, L.beamY + 0.2, z + 0.05], 0.008);
      M(g, 'iron');
      for (const dy of [-0.1, 0, 0.1]) nut(g, [PILOT.beamX + 0.02, L.beamY + dy, z], [1, 0, 0], 0.024);
      M(g, 'cast');
    }
  });
}
export function top(g) {
  const y = BY + L.boilerR;
  g.at(X(11.3), y + 0.12, 0.35, () => {
    M(g, 'cast');
    latheX(
      g,
      [
        [0, -0.36],
        [0.1, -0.35],
        [0.15, -0.3, 1],
        [0.15, 0.05, 1],
        [0.2, 0.06, 1],
        [0.22, 0.1],
        [0.22, 0.2],
        [0.18, 0.25, 1],
        [0.1, 0.27, 1],
        [0.08, 0.34, 1],
        [0, 0.35],
      ],
      24,
      { crease: 50 },
    );
    if (!g.lod) for (let i = 0; i < 5; i++) bandX(g, 0.15, -0.26 + i * 0.065, 0.012, 0.015, 24);
    g.boxMM([-0.25, -0.3, -0.14], [0.2, -0.1, 0.14], 0.02);
    M(g, 'iron');
    g.at(0, 0, 0.1, () => g.cyl(0.03, -0.15, 0.06, 8));
  });
}
export function cab(g) {
  const x0 = X(L.cabBack),
    x1 = X(L.cabFront),
    w = 1.5,
    sill = 2.75,
    wtop = 3.6,
    fy = 1.72;
  const wins = [
    [x1 - 0.75, x1 - 0.12],
    [x1 - 1.55, x1 - 0.85],
  ];
  for (const [a, b] of wins) {
    M(g, 'trim');
    const t = 0.04,
      z = w + 0.02;
    g.boxMM([a - t, wtop, z - 0.01], [b + t, wtop + t, z + 0.035], 0.012);
    for (const q of [a - t, b]) g.boxMM([q, sill, z - 0.01], [q + t, wtop, z + 0.035], 0.012);
  }
  M(g, 'cast');
  g.with(xfMul(xfT(x1 - 0.06, 0, w + 0.03), xfRY(-0.9)), () => {
    for (const [a, b, c, d] of [
      [0, 2.95, 0.3, 2.98],
      [0, 3.42, 0.3, 3.45],
      [0, 2.95, 0.03, 3.45],
      [0.27, 2.95, 0.3, 3.45],
    ])
      g.boxMM([a, b, -0.012], [c, d, 0.012], 0.004);
    g.m(k.MAT.GLASS, 1);
    g.mat[2] = 62;
    g.face([0.02, 2.97, 0], [0.28, 2.97, 0], [0.28, 3.43, 0], [0.02, 3.43, 0], [0, 0, 1]);
    g.face([0.02, 2.97, -0.002], [0.28, 2.97, -0.002], [0.28, 3.43, -0.002], [0.02, 3.43, -0.002], [0, 0, -1]);
  });
  M(g, 'iron');
  for (const x of [x0 + 0.6]) {
    g.pipe(
      [
        [x, fy + 0.15, w],
        [x, fy + 0.25, w + 0.11],
        [x, 3.3, w + 0.11],
        [x, 3.45, w],
      ],
      0.022,
      0.08,
      8,
    );
  }
  M(g, 'cast');
  g.boxMM([x0, fy - 0.2, w - 0.12], [x1, fy - 0.05, w - 0.02], 0.015);
  if (!g.lod) {
    M(g, 'iron');
    for (let x = x0 + 0.1; x < x1; x += 0.16) head(g, [x, fy - 0.125, w - 0.02], [0, 0, 1], 0.018, 0.8, 6);
  }
}
