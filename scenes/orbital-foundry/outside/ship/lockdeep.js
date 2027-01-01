import * as k from './kit.js';
import * as PR from './profile.js';
import * as H from './hw.js';
import * as LF from './lockfit.js';
import { outline } from './hull.js';
import { band, fillO, along as alongO } from './crew.js';
import { rrect, slabY, turn } from './fine.js';
import * as D from './deep.js';
import * as FIT from './x13rooms-fit.js';
import * as MORE from './x13rooms-more.js';
import * as X13 from './x13rooms-tag.js';
const { cross, smooth, TAU, PI, X, Y, Z, T, M, RY, basis } = k;
const {
  blk,
  bx,
  rib,
  runX,
  iSec,
  hatSec,
  well,
  plateWith,
  gusset,
  bolt,
  screw,
  umbilical,
  harness,
  blanket,
  soft,
  wallWith,
  down,
  housing,
} = D;
const rb = (K, m, a, b, z, h, w, o) => rib(K, m, a, b, z, h * K.f(1.3), w * K.f(0.9), o);
const wallF = (o, n, r) => basis(r, n, cross(r, n), o);
const flat = (u, v, h) => [u, h, v],
  up = () => Y;
/*                                                 */
function panelIn(K, x, z, lift, o, fn) {
  let r;
  K.at(T(x, lift, z), () => {
    K.housing = (m, w, h, d) => housing(K, m, w, h, d, { lift, ...o });
    r = fn();
    K.housing = null;
  });
  return r;
}
/*                                                                                         */
function fixture(K, w, d, y, seed) {
  const R = k.rng(seed),
    hw = w / 2,
    hd = d / 2,
    t = 0.05 * K.f(0.8);
  const cells =
    seed % 2
      ? [
          [0.36, 0, 1, 0.64, { rim: 0.024, r: 0.06 }],
          [0, 0, 0.36, 0.64, { rim: 0.022 }],
          [0.62, 0.64, 1, 1, { rim: 0.02 }],
          [0, 0.64, 0.62, 1, { rim: 0.02 }],
        ]
      : [
          [0, 0, 1, 0.55, { rim: 0.022 }],
          [0, 0.55, 0.45, 1, { rim: 0.02, r: 0.05 }],
          [0.45, 0.55, 1, 1, { rim: 0.02 }],
        ];
  const C = plateWith(K, 'millW', -hw, -hd, hw, hd, y - t, y, cells, { depth: t - 0.006, floor: 'pntD', r: 0.03 });
  k.quadN(K.g('millS'), [-hw, y - t, -hd], [hw, y - t, -hd], [hw, y - t, hd], [-hw, y - t, hd], [0, -1, 0]);
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      K.at(T(a * (hw - 0.035), 0, b * (hd - 0.035)), () =>
        turn(
          K.g('millS'),
          [
            [0.034, -0.09],
            [0.034, -0.07],
            [0.02, -0.06],
            [0.018, y - t - 0.01],
            [0.026, y - t],
          ],
          K.s(0.02, 8),
        ),
      );
      bolt(K, [a * (hw - 0.014), y, b * (hd - 0.014)], 0.007);
    }
  const c0 = C[0],
    c1 = C[1],
    c2 = C[C.length - 1];
  const big = seed % 2;
  K.at(T(c0.cx - (big ? 0 : c0.w * 0.15), c0.y, c0.cz), () => {
    const r = big ? Math.min(c0.w, c0.d) * 0.4 : Math.min(0.055, Math.min(c0.w, c0.d) * 0.3),
      n = K.s(r, 12),
      h = big ? 0.085 * K.f(1.2) : 0.06;
    turn(
      K.g('millT'),
      [
        [r * 1.15, 0],
        [r * 1.15, 0.015],
        [r, 0.02],
        [r, h],
        [r * 0.92, h + 0.008],
        [r * 0.7, h + 0.008],
        [r * 0.66, h],
        [r * 0.66, 0.02],
      ],
      n,
      { crease: 0.6 },
    );
    turn(
      K.g('void'),
      [
        [r * 0.67, 0.02],
        [0, 0.02],
      ],
      n,
    );
    if (big)
      turn(
        K.g('millK'),
        [
          [r * 1.08, h * 0.45],
          [r * 1.12, h * 0.5],
          [r * 1.12, h * 0.75],
          [r * 1.0, h * 0.8],
        ],
        n,
        { crease: 0.6 },
      );
    if (K.fine) for (let i = 0; i < 6; i++) screw(K, [Math.cos(i) * r * 1.07, 0.018, Math.sin(i) * r * 1.07], 0.004);
    if (big) MORE.socket(K, [0, 0, 0], r, h);
  });
  if (c0.w > 0.2 && !big) {
    blk(K, 'millK', 0.05, 0.06, c0.d * 0.6, [c0.cx + c0.w * 0.3, c0.y + 0.03, c0.cz], 0.008);
    blk(K, 'millG', 0.07, 0.018, 0.03, [c0.cx + c0.w * 0.3, c0.y + 0.068, c0.cz], 0.005);
  }
  K.at(T(c1.cx, c1.y, c1.cz), () => {
    const r = Math.min(0.04, Math.min(c1.w, c1.d) * 0.35);
    turn(
      K.g('millK'),
      [
        [r, 0],
        [r, 0.05],
        [r * 0.85, 0.06],
        [0, 0.06],
      ],
      K.s(r, 10),
    );
    K.at(RY(R() * 3), () => blk(K, 'millK', r * 3, 0.02, 0.022, [0, 0.068, 0], 0.006));
  });
  const L = c2.w * 0.8;
  for (const s of [-1, 1])
    blk(K, 'millG', 0.035, 0.06, Math.min(0.06, c2.d * 0.7), [c2.cx + s * L * 0.35, c2.y + 0.03, c2.cz], 0.006);
  k.rod(
    K.g('bright'),
    [c2.cx - L / 2, c2.y + 0.045, c2.cz],
    [c2.cx + L / 2, c2.y + 0.045, c2.cz],
    0.012,
    K.s(0.012, 8),
    true,
  );
}
function forward(K) {
  const S = -Math.min(0.095, 0.07 * K.f(0.7));
  const W = [
    [-0.22, 0.68, 0.13, 1.1],
    [-0.8, 1.12, -0.31, 1.56],
    [-0.9, 1.74, 0.1, 2.07],
    [0.1, 1.7, 0.9, 2.07],
    [-0.9, 2.18, 0.9, 2.56],
  ];
  wallWith(K, 'wall', [-1.3, 0.3, 1.3, 2.6], W);
  const o = { rim: 0.012, r: 0.05, floor: 'pntG' };
  well(K, 'wallF', W[0], -S, o);
  well(K, 'wallF', W[1], -S, { ...o, floor: 'wall' });
  const tr0 = well(K, 'wallF', W[2], -S, { ...o, r: 0.07, floor: 'pntG' });
  const tr1 = well(K, 'wallF', W[3], -S, { ...o, r: 0.07, floor: 'wall' });
  well(K, 'wallF', W[4], -S * 0.6, { ...o, floor: 'wall' });
  rb(K, 'wallF', -1.25, 1.25, 0.62, 0.13, 0.08, {
    holes: [
      [-0.6, 0.4],
      [-0.05, 0.22],
      [0.45, 0.34],
    ],
    stiff: [-0.9, -0.3, 0.15, 0.75],
  });
  rb(K, 'wallF', -1.25, -0.36, 1.63, 0.15, 0.085, {
    holes: [
      [-0.72, 0.36],
      [-0.44, 0.1],
    ],
    stiff: [-1.0, -0.52],
  });
  rb(K, 'wallF', -0.08, 1.25, 1.63, 0.15, 0.085, {
    holes: [
      [0.3, 0.42],
      [0.85, 0.24],
    ],
    stiff: [0.0, 0.62, 1.05],
  });
  runX(K, 'wallF', iSec(K, 0.15 * K.f(1.3), 0.085 * K.f(0.9), 0.017), -0.36, -0.31, 1.63, { hf: (t) => 1 - 0.75 * t });
  runX(K, 'wallF', iSec(K, 0.15 * K.f(1.3), 0.085 * K.f(0.9), 0.017), -0.13, -0.08, 1.63, {
    hf: (t) => 0.25 + 0.75 * t,
  });
  rb(K, 'wallF', -1.25, 1.25, 2.12, 0.15 / K.f(0.4), 0.09, {
    holes: [
      [-0.55, 0.45],
      [0.2, 0.3],
      [0.7, 0.2],
    ],
    stiff: [-0.9, -0.2, 0.45],
  });
  for (const x of [-0.95, 0.95])
    down(K, x, () => {
      for (const [a, b, h] of [
        [0.66, 1.59, 0.12],
        [1.67, 2.08, 0.1],
        [2.16, 2.58, 0.1],
      ]) {
        rb(K, 'wallF', a, b, 0, h, 0.07, {
          holes:
            b - a > 0.6
              ? [
                  [a + 0.3, 0.3],
                  [a + 0.7, 0.16],
                ]
              : [[(a + b) / 2, 0.18]],
        });
        gusset(K, 'wallF', a - 0.02, 0, 0.0, 0.16, h * 1.15, 1, 0.03, false);
      }
    });
  for (const x of [-0.95, 0.95])
    for (const [z, h0] of [
      [0.62, 0.13],
      [1.63, 0.15],
      [2.12, 0.15 / K.f(0.4)],
    ]) {
      const h = h0 * K.f(1.3),
        s = -Math.sign(x);
      slabY(K, 'wallF', rrect(0.21, 0.1, 0.015, K.L(3, 1, 1), x + s * 0.055, z), h - 0.004, h + 0.012, 0.004, {
        bot: true,
      });
      for (const u of [0.0, 0.11]) bolt(K, [x + s * u, h + 0.012, z], 0.011);
    }
  for (const [z, r, m] of [
    [0.44, 0.024, 'pipe'],
    [0.52, 0.03, 'pipeW'],
  ]) {
    const W2 = D.path(
      [
        [-1.25, 0.09, z],
        [1.25, 0.09, z],
      ],
      0.2,
      true,
    );
    D.hose(K, m, W2, r, K.s(r, 8));
    for (const x of [-0.7, 0.1, 0.8]) D.saddle(K, [x + (z - 0.44), 0.09, z], X, r, r, 0, { band: 'mill', w: 0.03 });
  }
  panelIn(K, -0.53, 0.9, 0.07 * K.f(0.4), { hood: 0.06 / K.f(1), bezel: 0.025 / K.f(1.4), feet: false, fins: 5 }, () =>
    LF.controls(K, 0.56, 0.36),
  );
  for (const e of [-0.3, 0.3]) {
    gusset(K, 'millS', -0.81, 0, 0.9 + e * 0.36, 0.08, 0.11, -1, 0.018, false);
  }
  panelIn(K, 0.42, 0.88, 0.06, { bezel: 0.03, trim: 'millW', feet: false }, () => LF.pressure(K, 0.52, 0.3));
  for (const e of [-0.28, 0.28]) gusset(K, 'millS', 0.68, 0, 0.88 + e * 0.3, 0.06, 0.12, 1, 0.018, false);
  harness(
    K,
    [
      [-0.12, 0.0, 0.64],
      [-0.12, 0.0, 0.8],
      [-0.08, 0.01, 0.95],
      [-0.06, 0.0, 1.12],
    ],
    { n: 12, r: 0.014, clamps: [0.3, 0.78], y0: S, seed: 3, sag: 0, loose: 0.3, wide: 1.5, stray: 1 },
  );
  const up = 0.07 * K.f(0.4),
    lp = 0.05 * K.f(1.2),
    ex = K.f(1) - 1;
  harness(
    K,
    [
      [-0.36, up + 0.045, 1.0],
      [-0.33, up + 0.05 - 0.04 * ex, 1.1 + 0.04 * ex],
      [-0.22, up + 0.1 - 0.04 * ex, 1.125 + 0.04 * ex],
      [-0.1, lp + 0.12, 1.085 + 0.02 * ex],
      [0.03, lp + 0.08, 1.075],
      [0.1, lp + 0.06, 1.17],
    ],
    {
      n: 9,
      r: 0.012,
      seed: 4,
      sag: 0.015,
      cols: ['cable', 'cableW', 'cable', 'cableO', 'cableW'],
      loose: 0.12,
      wide: 1.4,
      stray: 1,
      tie: 'webK',
      ties: 0.22,
      loops: [0.3, 0.68],
    },
  );
  harness(
    K,
    [
      [0.03, -0.02, 0.68],
      [0.05, -0.01, 0.9],
      [0.1, 0.03, 1.02],
      [0.2, 0.09, 1.02],
    ],
    { n: 5, r: 0.013, seed: 5, sag: 0, cols: ['cableW', 'cableB', 'cableW'] },
  );
  const ch = 0.11 * K.f(1.3),
    cw = 0.075 * K.f(0.8);
  down(K, -0.22, () => {
    rib(K, 'wallF', 1.35, 1.51, 0, ch, cw, { holes: [[1.43, 0.12]], t: 0.02 });
    runX(K, 'wallF', iSec(K, ch, cw, 0.02), 1.295, 1.35, 0, { hf: (t) => 0.2 + 0.8 * t });
    runX(K, 'wallF', iSec(K, ch, cw, 0.02), 1.51, 1.565, 0, { hf: (t) => 1 - 0.8 * t });
  });
  const lift = lp;
  const ports = panelIn(K, 0.3, 1.33, lift, { bezel: 0.025, feet: false }, () => LF.uia(K, 0.62, 0.44)).map((p) => [
    p[0] + 0.3,
    p[1] + lift,
    p[2] + 1.33,
  ]);
  for (const s of [-1, 1]) LF.rail(K, [0.3 + s * 0.35, 0, 1.33 - 0.154], [0.3 + s * 0.35, 0, 1.33 + 0.154], 0.09);
  for (const s of [-1, 1]) down(K, 0.3 + s * 0.2, () => gusset(K, 'millS', 1.1, 0, 0, 0.05, 0.12, -1, 0.02, false));
  for (const x of [-0.68, -0.45]) down(K, x, () => runX(K, 'wallF', hatSec(K, 0.04, 0.06), 1.15, 1.53, 0, { y: S }));
  K.at(T(-0.55, 0, 1.34), () => fixture(K, 0.45, 0.38, 0.12 * K.f(1.3), 3));
  LF.rail(K, [-0.86, 0, 1.15], [-0.86, 0, 1.55]);
  LF.rail(K, [0.82, 0, 1.12], [0.82, 0, 1.52]);
  K.at(T(0, 0.06, 0), () => K.old(() => LF.tetherReel(K, [0.8, 0, 0.86], 0.3)));
  bx(K, 'wallF', 0.75, 0, 0.77, 0.85, 0.06, 0.95, 0.008);
  blanket(K, 'fabW', -1.28, 0.68, -1.0, 1.57, 0.13, { seams: [0.36, 0.72], seed: 4, straps: [0.36] });
  blanket(K, 'fabW', 1.0, 0.68, 1.28, 1.57, 0.1, { seams: [0.55], seed: 5 });
  blanket(K, 'fabC', -1.28, 1.69, -1.0, 2.07, 0.1, { seams: [0.6], seed: 6, axis: 'z' });
  harness(
    K,
    [
      [-1.14, 0.15, 0.5],
      [-1.15, 0.16, 0.8],
      [-1.12, 0.16, 1.05],
      [-1.0, 0.17, 1.13],
      [-0.82, 0.1, 1.1],
      [-0.7, 0.08, 1.07],
    ],
    { n: 8, r: 0.012, clamps: [0.2, 0.5], y0: 0.1, seed: 8, sag: 0.0 },
  );
  const [p0, p1] = ports;
  umbilical(
    K,
    [
      p0,
      [p0[0], 0.32 - 0.06 * (K.f(1) - 1), p0[2] + 0.07],
      [p0[0] - 0.04, 0.27, 1.68],
      [p0[0] - 0.16, 0.2 + 0.1 * (K.f(1) - 1), 1.86 - 0.06 * (K.f(1) - 1)],
      [-0.3, 0.12 * K.f(1.2), 1.93 - 0.08 * (K.f(1) - 1)],
      [-0.5, 0.03 + 0.06 * (K.f(1) - 1), 1.85],
      [-0.75, 0.04, 1.84],
      [-0.95, 0.17, 1.9],
      [-1.12, 0.16, 2.05],
      [-1.14, 0.15, 2.5],
    ],
    {
      r: 0.05,
      clips: [0.55, 0.68, 0.92],
      seed: 1,
      y0: (p) => (p[0] < -0.9 ? 0.08 : S),
      more: {
        boot: 0.12,
        hold: [0.28],
        ids: [
          [0.205, 'pntB', 0.06],
          [0.35, 'pntY', 0.06],
        ],
      },
    },
  );
  umbilical(
    K,
    [
      p1,
      [p1[0], 0.32 - 0.06 * (K.f(1) - 1), p1[2] + 0.07],
      [p1[0] + 0.06, 0.26, 1.68],
      [p1[0] + 0.25, 0.16, 1.8],
      [0.8, 0.15, 1.82],
      [0.98, 0.2, 1.8],
      [1.12, 0.27, 1.72],
      [1.3, 0.28, 1.7],
    ],
    { r: 0.04, clips: [0.5, 0.72], tracer: 'pntR', seed: 2, y0: 0.04 },
  );
  umbilical(
    K,
    [
      [-0.8, -0.02, 1.97],
      [-0.4, -0.02, 1.99],
      [-0.05, 0.0, 1.99],
      [0.1, 0.08, 1.95],
      [0.4, 0.13, 1.97],
      [0.75, 0.12, 1.98],
      [0.93, 0.18, 2.1],
      [0.97, 0.18, 2.5],
    ],
    {
      r: 0.032,
      tracer: 'millB',
      clips: [0.15, 0.4, 0.68],
      seed: 3,
      y0: (p) => (p[0] < 0.1 ? S : 0.05),
      more: { hold: [0.31], ids: [[0.24, 'pntY', 0.06]] },
    },
  );
  blanket(K, 'fabW', tr1.x0 + 0.01, tr1.z0 + 0.01, tr1.x1 - 0.01, tr1.z1 - 0.01, 0.16, {
    y: S,
    seams: [0.38],
    seed: 9,
    straps: [0.38],
    web: 'webK',
  });
  for (const x of [-0.62, -0.2])
    down(K, x, () => runX(K, 'wallF', hatSec(K, 0.05 * K.f(0.6), 0.09), tr0.z0, tr0.z1, 0, { y: S }));
  harness(
    K,
    [
      [-0.86, -0.03, 1.9],
      [-0.5, -0.03, 1.92],
      [-0.2, -0.02, 1.84],
      [0.06, -0.02, 1.82],
    ],
    { n: 9, r: 0.012, clamps: [0.3, 0.7], y0: S, seed: 11, sag: 0.012, loops: [0.52, 0.86], more: { end: [1] } },
  );
  K.old(() => H.tag(K, 'EV LOCK', 0.03, [0.5, 0.15 * K.f(1.3), 1.63]));
  FIT.forward(K, up, lp);
  const bag0 = soft(K, 'fabW', [-0.55, -0.04, 2.37], 0.6, 0.32, 0.33 * K.f(0.4), {
    seed: 11,
    straps: [-0.28, 0.24],
    bite: 0.26,
    web: 'webK',
    pipe: 'fabC',
  });
  const bag1 = soft(K, 'fabN', [0.12, -0.04, 2.37], 0.56, 0.32, 0.3, {
    seed: 12,
    web: 'webK',
    straps: [-0.22, 0.3],
    bite: 0.24,
    quilt: true,
  });
  soft(K, 'fabC', [0.66, -0.04, 2.37], 0.4, 0.3, 0.27, { seed: 13, straps: [0.05], bite: 0.24 });
  K.old(() => {
    LF.cord(K, [-0.95, 0.12, 2.14], [-0.24, 0.3, 2.4]);
    LF.cord(K, [-0.24, 0.3, 2.4], [0.43, 0.28, 2.3]);
    LF.cord(K, [0.43, 0.28, 2.3], [0.95, 0.12, 2.5]);
  });
  MORE.forward(K, up, lp, [bag0, bag1]);
}
function side(K) {
  const S = -Math.min(0.095, 0.07 * K.f(0.7)),
    X1 = 0.6;
  const W = [
    [-1.1, 0.84, -0.36, 1.56],
    [-1.1, 1.7, -0.4, 2.06],
    [-0.36, 1.7, 0.05, 2.06],
    [-1.15, 2.18, 0.2, 2.56],
  ];
  wallWith(K, 'wall', [-1.3, 0.3, X1, 2.6], W);
  const o = { rim: 0.012, r: 0.06 };
  well(K, 'wallF', W[0], -S, { ...o, floor: 'wall' });
  well(K, 'wallF', W[1], -S, { ...o, floor: 'pntG' });
  const b = well(K, 'wallF', W[2], -S, { ...o, floor: 'wall' });
  well(K, 'wallF', W[3], -S * 0.6, { ...o, floor: 'wall' });
  rb(K, 'wallF', -1.3, 0.16, 0.62, 0.12, 0.08, {
    holes: [
      [-0.85, 0.4],
      [-0.25, 0.3],
    ],
    stiff: [-1.15, -0.55],
  });
  runX(K, 'wallF', iSec(K, 0.12 * K.f(1.3), 0.08 * K.f(0.9), 0.016), 0.16, 0.21, 0.62, { hf: (t) => 1 - 0.8 * t });
  runX(K, 'wallF', iSec(K, 0.05, 0.05, 0.012), 0.36, X1, 0.62);
  rb(K, 'wallF', -1.3, 0.2, 1.63, 0.14, 0.085, {
    holes: [
      [-0.8, 0.45],
      [-0.15, 0.3],
    ],
    stiff: [-1.1, -0.45, 0.1],
  });
  runX(K, 'wallF', iSec(K, 0.14 * K.f(1.3), 0.085 * K.f(0.9), 0.017), 0.2, X1, 1.63, {
    hf: (t) => 1 - 0.64 * smooth(0, 0.8, t),
  });
  rb(K, 'wallF', -1.3, 0.2, 2.12, 0.11, 0.075, {
    holes: [
      [-0.7, 0.5],
      [-0.1, 0.25],
    ],
  });
  runX(K, 'wallF', iSec(K, 0.11 * K.f(1.3), 0.075 * K.f(0.9), 0.015), 0.2, X1, 2.12, {
    hf: (t) => 1 - 0.55 * smooth(0, 0.8, t),
  });
  for (const x of [-1.18, 0.1])
    down(K, x, () => {
      for (const [p, q] of [
        [0.66, 1.59],
        [1.67, 2.08],
        [2.16, 2.58],
      ])
        rb(K, 'wallF', p, q, 0, 0.1, 0.07, { holes: q - p > 0.6 ? [[p + 0.35, 0.35]] : [[(p + q) / 2, 0.16]] });
    });
  umbilical(
    K,
    [
      [-1.3, 0.12, 0.72],
      [-1.1, 0.12, 0.5],
      [-0.4, 0.12, 0.47],
      [0.1, 0.1, 0.49],
      [X1, 0.07, 0.5],
    ],
    { r: 0.04, clips: [0.3, 0.62], seed: 5, ends: false },
  );
  LF.rail(K, [-1.0, 0, 0.75], [-0.3, 0, 0.75]);
  const top = soft(K, 'qltW', [-0.73, -0.06, 1.2], 0.62, 0.6, 0.28, {
    seed: 21,
    straps: [-0.32, 0.32],
    bite: 0.2,
    round: 0.2,
    pipe: 'fabC',
    quilt: true,
  });
  K.old(() => H.card(K, 0.12, 0.07, [-0.73, top(-0.73, 1.25) + 0.008, 1.25]));
  const bagTop = soft(K, 'fabW', [-0.14, 0, 1.18], 0.32, 0.53, 0.28 * K.f(0.5), {
    seed: 22,
    straps: [],
    across: [-0.22, 0.24],
    bite: 0.28,
    web: 'webK',
    pipe: 'fabC',
    quilt: true,
  });
  FIT.side(K, bagTop, top);
  for (const z of [0.97, 1.43])
    K.old(() => {
      LF.cord(K, [-1.18, 0.1, z], [-1.0, 0.22, z], 0);
      LF.cord(K, [-0.46, 0.22, z], [-0.3, 0.2, z], 0);
    });
  for (const z of [0.62, 1.27]) slabY(K, 'wallF', rrect(0.15, 0.15, 0.03, 2, 0.28, z), -0.01, 0.004, 0.003);
  K.at(T(-0.64, 0, 1.88), () => fixture(K, 0.36, 0.28, 0.05, 8));
  K.at(T(0, 0.06, 0), () => K.old(() => LF.tethers(K, [-0.98, 0, 1.7], 3)));
  bx(K, 'millS', -1.03, S, 1.68, -0.93, 0.06, 1.73, 0.006);
  const bl = blanket(K, 'fabW', b.x0 + 0.01, b.z0 + 0.01, b.x1 - 0.01, b.z1 - 0.01, 0.2, {
    y: S,
    seams: [0.6],
    seed: 14,
    axis: 'x',
    straps: [0.6],
    web: 'webK',
    wr: 1.5,
  });
  harness(
    K,
    [
      [-1.08, -0.04, 1.76],
      [-0.9, -0.04, 1.75],
      [-0.6, -0.045, 1.745],
      [-0.43, -0.03, 1.77],
    ],
    { n: 5, r: 0.009, clamps: [0.5], y0: S, seed: 15, sag: 0.005 },
  );
  soft(K, 'fabC', [-0.82, -0.04, 2.37], 0.6, 0.32, 0.32, { seed: 23, straps: [-0.25, 0.3], bite: 0.22 });
  soft(K, 'fabW', [-0.15, -0.04, 2.37], 0.6, 0.32, 0.3, { seed: 24, straps: [-0.3, 0.2], bite: 0.22 });
  MORE.side(K, bagTop, top, bl);
}
/*                                                                                       */
function floorHatch(K) {
  const len = 1.25,
    w = 1.1,
    c = 0.3,
    O = (d) => outline(len + 2 * d, w + 2 * d, Math.max(0.04, c + d), K.L(10, 6, 4), K.L(8, 5, 3));
  const sweepO = (m, prof, s = 1) => {
    for (let i = 0; i < prof.length - 1; i++) {
      const [d0, h0, sg = 0] = prof[i],
        [d1, h1] = prof[i + 1];
      band(K.g(m), O(d0), h0, O(d1), h1, flat, up, sg);
    }
  };
  sweepO('millW', [
    [0.3, 0, -1],
    [0.3, 0.1, -1],
    [0.29, 0.11],
    [0.25, 0.11, 1],
    [0.245, 0.02],
  ]);
  band(K.g('primeY'), O(0.25), 0.02, O(0.12), 0.02, flat, up);
  sweepO('millW', [
    [0.13, 0, -1],
    [0.125, 0.15, -1],
    [0.115, 0.16],
    [0.03, 0.16, 1],
    [0.02, 0.15, 1],
    [0.02, 0.03],
  ]);
  for (const d of [0.085, 0.06])
    sweepO('seal', [
      [d, 0.16, -1],
      [d - 0.004, 0.166],
      [d - 0.01, 0.166, 1],
      [d - 0.014, 0.16],
    ]);
  const n = 16;
  alongO(O(0.19), n).forEach(([u, v, nu, nv], i) =>
    K.at(M(T(u, 0, v), RY(Math.atan2(-nv, nu))), () =>
      runX(K, 'millW', iSec(K, 0.14 * K.f(0.8), 0.04 * K.f(0.5), 0.016, 0.05), -0.07, 0.07, 0, {
        hf: (t) => 1 - 0.35 * t,
      }),
    ),
  );
  for (const [u, v] of alongO(O(0.19), n, 0.5)) bolt(K, [u, 0.02, v], 0.014);
  K.at(T(0, 0.04, 0), () => {
    const t = 0.14;
    fillO(K.g('pntC'), O(0.015), 0.04, flat, up);
    sweepO('pntW', [
      [0.015, 0, -1],
      [0.015, t - 0.01, -1],
      [0.005, t],
      [-0.07, t, 1],
      [-0.08, t - 0.01, 1],
      [-0.09, 0.04],
    ]);
    sweepO('pntW', [
      [-0.2, 0.04, -1],
      [-0.2, 0.11, -1],
      [-0.21, 0.12],
      [-0.25, 0.12, 1],
      [-0.26, 0.11, 1],
      [-0.26, 0.04],
    ]);
    const A = alongO(O(-0.08), 10, 0.5),
      B = alongO(O(-0.21), 10, 0.5);
    A.forEach(([u, v], i) =>
      D.along(K, [u, v], [B[i][0], B[i][1]], (l) =>
        runX(K, 'pntW', iSec(K, 0.085, 0.045, 0.018), 0, l, 0, { y: 0.035 }),
      ),
    );
    for (const [u, v, nu, nv] of alongO(O(-0.14), 8))
      K.at(M(T(u, 0.04, v), RY(Math.atan2(-nv, nu))), () => {
        blk(K, 'millK', 0.08, 0.07, 0.08, [0, 0.035, 0], 0.01);
        blk(K, 'millT', 0.17, 0.03, 0.045, [0.08, 0.115, 0], 0.008);
        turn(
          K.g('millG'),
          [
            [0.02, 0.06],
            [0.02, 0.14],
            [0.015, 0.145],
            [0, 0.145],
          ],
          K.s(0.02, 8),
        );
      });
    k.tube(
      K.g('millT'),
      alongO(O(-0.15), K.L(64, 40, 24)).map(([u, v]) => [u, 0.1, v]),
      0.012,
      K.L(8, 6, 4),
      { closed: true },
    );
    const vr = w * 0.15;
    K.at(T(0, 0.04, -w * 0.06), () => {
      const s = K.L(40, 24, 14);
      turn(
        K.g('millW'),
        [
          [vr * 1.5, 0],
          [vr * 1.5, 0.03],
          [vr * 1.4, 0.04],
          [vr * 1.4, 0.08],
          [vr * 1.3, 0.09],
          [vr * 1.05, 0.09],
          [vr, 0.03],
        ],
        s,
        { crease: 0.5 },
      );
      turn(
        K.g('port'),
        [
          [vr * 1.02, 0.035],
          [0, 0.035],
        ],
        s,
      );
      for (let i = 0; i < 10; i++)
        bolt(K, [Math.cos((i * TAU) / 10) * vr * 1.2, 0.09, Math.sin((i * TAU) / 10) * vr * 1.2], 0.009);
    });
    K.at(T(len * 0.2, 0.04, w * 0.2), () => {
      turn(
        K.g('millK'),
        [
          [0.1, 0],
          [0.1, 0.02],
          [0.085, 0.025],
          [0.085, 0.08],
          [0.075, 0.09],
          [0, 0.09],
        ],
        K.s(0.09, 12),
      );
      turn(
        K.g('millT'),
        [
          [0.03, 0.09],
          [0.03, 0.14],
          [0, 0.14],
        ],
        12,
      );
      K.at(RY(0.6), () => {
        blk(K, 'pntY', 0.34, 0.03, 0.045, [0.12, 0.13, 0], 0.01);
        K.at(T(0.27, 0.12, 0), () =>
          turn(
            K.g('rubber'),
            [
              [0.022, 0],
              [0.024, 0.04],
              [0.02, 0.07],
              [0, 0.075],
            ],
            12,
          ),
        );
      });
    });
    K.old(() => {
      H.wheel(K, [-len * 0.2, 0.04, w * 0.2], 0.07, 'pntR');
      H.dial(K, [-len * 0.22, 0.04, -w * 0.2], 0.05);
      H.card(K, 0.16, 0.08, [len * 0.2, 0.04, -w * 0.2], 'cardY');
    });
    H.grab(K, 0.22, 0.09, [0, 0.0, w * 0.27], 'pntB', 0.013);
  });
}
export function lockDeep(K, LOCK) {
  const o = PR.OPENINGS[0],
    Dp = o.depth,
    { x1, hw } = LOCK;
  K.at(wallF([x1, 0, 0], [-1, 0, 0], Z), () => forward(K));
  K.at(wallF([0, 0, hw], [0, 0, -1], [-1, 0, 0]), () => side(K));
  k.box(K.g('wallF'), 0.12, 2.3, 0.12, [x1 - 0.02, -1.45, hw - 0.02]);
  k.box(K.g('wallF'), 0.12, 2.3, 0.12, [x1 - 0.02, -1.45, -hw + 0.02]);
  K.at(T(0.05, -Dp, 0), () => {
    floorHatch(K);
    for (const s of [-1, 1]) runX(K, 'wallF', iSec(K, 0.08, 0.07, 0.016), -0.1, 0.5, s * 1.14);
    soft(K, 'fabW', [1.1, 0, -0.78], 0.3, 0.5, 0.22, { seed: 31, straps: [], across: [-0.25, 0.25] });
    D.duct(
      K,
      [
        [0.75, 0.1, 1.08],
        [0.95, 0.12, 1.1],
        [1.13, 0.3, 1.1],
        [1.17, 0.8, 1.1],
        [1.17, 1.5, 1.1],
        [1.16, 2.0, 1.08],
      ],
      0.085,
    );
    for (const y of [0.8, 1.5])
      K.at(T(1.17, y, 1.1), () => {
        turn(
          K.g('webK'),
          [
            [0.08, -0.025],
            [0.09, -0.02],
            [0.09, 0.02],
            [0.08, 0.025],
          ],
          K.s(0.09, 10),
        );
        bx(K, 'millS', 0.07, -0.03, -0.04, 0.2, 0.03, 0.04, 0.006);
      });
    blk(K, 'wallF', 0.22, 0.22, 0.22, [0.7, 0.11, 1.08], 0.03);
    blk(K, 'wallF', 0.22, 0.14, 0.22, [1.16, 2.04, 1.08], 0.02);
    MORE.floor(K);
  });
}
