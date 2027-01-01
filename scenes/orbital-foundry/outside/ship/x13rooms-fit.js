import * as k from './kit.js';
import * as H from './hw.js';
import { turn } from './fine.js';
import { blk, bx, bolt, plateWith } from './deep.js';
const { T, M, RY, RX, PI, TAU, X, Z } = k;
const disc = (K, m, r, c, n = 12) =>
  K.at(T(...c), () =>
    turn(
      K.g(m),
      [
        [r, 0],
        [0, 0],
      ],
      n,
    ),
  );
/*                                                                                   */
export function latch(K, c, rot = 0, s = 1, grip = 'pntY') {
  K.at(M(T(...c), RY(rot)), () => {
    const S = (v) => v * s;
    blk(K, 'millS', S(0.07), S(0.008), S(0.05), [0, S(0.004), 0], 0.003);
    for (const e of [-1, 1]) blk(K, 'mill', S(0.03), S(0.022), S(0.007), [S(0.01), S(0.016), e * S(0.018)], 0.002);
    k.rod(K.g('bright'), [S(0.015), S(0.02), -S(0.024)], [S(0.015), S(0.02), S(0.024)], S(0.005), 8, true);
    blk(K, 'millT', S(0.075), S(0.01), S(0.026), [-S(0.015), S(0.026), 0], 0.003);
    blk(K, grip, S(0.03), S(0.014), S(0.03), [-S(0.045), S(0.028), 0], 0.004);
    k.tube(
      K.g('bright'),
      k.filletPath(
        [
          [0, S(0.026), -S(0.014)],
          [S(0.075), S(0.016), -S(0.014)],
          [S(0.075), S(0.016), S(0.014)],
          [0, S(0.026), S(0.014)],
        ],
        S(0.008),
        3,
      ),
      S(0.0035),
      6,
    );
    blk(K, 'millS', S(0.035), S(0.008), S(0.05), [S(0.085), S(0.004), 0], 0.003);
    blk(K, 'mill', S(0.014), S(0.02), S(0.02), [S(0.08), S(0.016), 0], 0.003);
  });
}
/*                                                                                                             */
export function bracket(K, c, w, d, lift, items, label) {
  K.at(T(...c), () => {
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        K.at(T(a * (w / 2 - 0.02), 0, b * (d / 2 - 0.02)), () =>
          turn(
            K.g('millS'),
            [
              [0.016, 0],
              [0.016, 0.008],
              [0.01, 0.012],
              [0.01, lift],
            ],
            10,
          ),
        );
    const C = plateWith(
      K,
      'millW',
      -w / 2,
      -d / 2,
      w / 2,
      d / 2,
      lift,
      lift + 0.016,
      [[0, 0, 1, 1, { rim: 0.014, r: 0.015 }]],
      { depth: 0.008, floor: 'pntD' },
    )[0];
    for (const a of [-1, 1])
      for (const b of [-1, 1]) bolt(K, [a * (w / 2 - 0.012), lift + 0.016, b * (d / 2 - 0.012)], 0.006);
    for (const [kind, x, z, r, m] of items) {
      const p = [x, C.y, z];
      if (kind === 'c') H.conn(K, p, r, 'millK', m);
      else if (kind === 'q') H.qd(K, p, r, m);
      else
        K.at(T(...p), () => {
          blk(K, 'mill', r * 3, 0.006, r * 3, [0, 0.003, 0], 0.002);
          turn(
            K.g('millT'),
            [
              [r, 0.005],
              [r, r * 0.8],
            ],
            14,
          );
          turn(
            K.g(m || 'millD'),
            [
              [r * 1.25, r * 0.6],
              [r * 1.3, r * 0.8],
              [r * 1.3, r * 1.5],
              [r * 1.1, r * 1.7],
              [r * 0.5, r * 1.7],
              [r * 0.4, r * 2.1],
              [0, r * 2.1],
            ],
            16,
            { crease: 0.5 },
          );
          k.tube(
            K.g('cable'),
            k.bezier(
              [r * 1.2, r * 1.1, 0],
              [r * 2.4, r * 1.6, r * 0.4],
              [r * 2.4, 0.012, r * 1.6],
              [r * 1.3, 0.006, r * 1.3],
              8,
            ),
            0.002,
            5,
          );
        });
    }
    if (label) H.tag(K, label, 0.016, [0, C.y, d / 2 - 0.04]);
  });
}
/*                                                                 */
export function track(K, x0, x1, y, z, stud = 0.5) {
  const L = x1 - x0,
    cx = (x0 + x1) / 2;
  blk(K, 'mill', L, 0.006, 0.05, [cx, y + 0.003, z], 0.002);
  for (const e of [-1, 1]) blk(K, 'mill', L, 0.016, 0.014, [cx, y + 0.01, z + e * 0.014], 0.003);
  blk(K, 'dark', L - 0.01, 0.004, 0.016, [cx, y + 0.007, z], 0);
  const n = Math.floor(L / 0.0508);
  for (let i = 0; i < n; i++) disc(K, 'dark', 0.0125, [x0 + ((i + 0.5) * L) / n, y + 0.0185, z]);
  const sx = x0 + L * stud;
  blk(K, 'millG', 0.06, 0.02, 0.045, [sx, y + 0.028, z], 0.005);
  K.at(T(sx, y + 0.038, z), () =>
    turn(
      K.g('millK'),
      [
        [0.014, 0],
        [0.014, 0.015],
        [0.01, 0.02],
        [0, 0.02],
      ],
      12,
    ),
  );
}
/*                                                            */
export function splice(K, c, w, d, rot = 0, m = 'millS') {
  K.at(M(T(...c), RY(rot)), () => {
    blk(K, m, w, 0.01, d, [0, 0.005, 0], 0.003);
    const n = Math.max(2, Math.round(w / 0.045));
    for (let i = 0; i < n; i++)
      for (const e of [-1, 1]) bolt(K, [-w / 2 + 0.02 + (i * (w - 0.04)) / (n - 1), 0.01, e * (d / 2 - 0.018)], 0.0075);
  });
}
/*                                         */
export function buckle(K, c, w = 0.045, rot = 0) {
  K.at(M(T(...c), RY(rot)), () => {
    for (const e of [-1, 1]) blk(K, 'mill', 0.008, 0.022, 0.07, [e * (w / 2 + 0.006), 0.008, 0], 0.002);
    for (const e of [-1, 1])
      k.rod(K.g('bright'), [-w / 2 - 0.01, 0.012, e * 0.028], [w / 2 + 0.01, 0.012, e * 0.028], 0.005, 8, true);
    blk(K, 'millK', w, 0.012, 0.045, [0, 0.018, 0.004], 0.004);
    blk(K, 'pntY', w * 0.7, 0.006, 0.014, [0, 0.026, 0.018], 0.002);
  });
}
/*                                                                         */
export function forward(K, up, lp) {
  if (K.far) return;
  bracket(
    K,
    [-0.105, 0, 1.4],
    0.13,
    0.27,
    0.05,
    [
      ['c', 0, -0.075, 0.02, 'pntY'],
      ['q', -0.02, 0.0, 0.014, 'millB'],
      ['q', 0.025, 0.01, 0.012, 'pntR'],
      ['k', 0, 0.055, 0.014, 'millG'],
    ],
    'J4',
  );
  splice(K, [-0.22, 0.11 * K.f(1.3), 1.43], 0.16, 0.1, PI / 2);
  const hf = 0.15 * K.f(1.3);
  splice(K, [-0.47, hf, 1.63], 0.18, 0.11);
  latch(K, [-0.66, hf, 1.63], 0, 1.2);
  bracket(
    K,
    [-0.165, -0.09, 0.93],
    0.09,
    0.26,
    0.1,
    [
      ['c', 0, -0.07, 0.017, 'pntY'],
      ['q', 0, 0.0, 0.014, 'millB'],
      ['k', 0, 0.06, 0.014, 'millG'],
    ],
    null,
  );
  const cy = up + 0.095;
  K.at(M(T(-0.25, up + 0.045, 0.9), k.RZ(-PI / 2)), () => {
    blk(K, 'millS', 0.07, 0.008, 0.26, [0, 0.004, 0], 0.003);
    for (const [z, m] of [
      [-0.08, 'pntR'],
      [0, 'pntY'],
      [0.08, 'millB'],
    ])
      H.conn(K, [0, 0.008, z], 0.015, 'millK', m);
  });
  for (const e of [-1, 1])
    blk(K, 'millT', 0.24, 0.022, 0.008, [-0.53 + 0.13, cy + 0.011, 0.9 - 0.078 + e * 0.058], 0.002);
  for (const e of [-1, 1])
    blk(K, 'millT', 0.008, 0.022, 0.124, [-0.53 + 0.13 + e * 0.118, cy + 0.011, 0.9 - 0.078], 0.002);
  H.tag(K, 'ECLSS', 0.016, [-0.53 + 0.13, cy, 0.9 + 0.075]);
  for (const [x, z] of [
    [-0.27, -0.17],
    [-0.27, 0.17],
    [-0.79, 0.17],
    [-0.79, -0.17],
  ])
    bolt(K, [x, up + 0.09 + 0.0425, z + 0.9], 0.008);
  K.at(M(T(-0.53, up + 0.045, 1.08), RX(PI / 2)), () => {
    blk(K, 'millS', 0.4, 0.008, 0.07, [0.04, 0.004, 0], 0.003);
    H.conn(K, [0.17, 0.008, 0], 0.016, 'millK', 'pntY');
    H.qd(K, [0.06, 0.008, 0], 0.013, 'millB');
    H.qd(K, [0.0, 0.008, 0], 0.013, 'millB');
    H.conn(K, [-0.1, 0.008, 0], 0.014, 'millG');
  });
  const uy = lp + 0.136;
  K.at(M(T(0.3, lp + 0.065, 1.11), RX(-PI / 2)), () => {
    blk(K, 'millS', 0.3, 0.008, 0.09, [-0.12, 0.004, 0], 0.003);
    H.qd(K, [-0.22, 0.008, 0], 0.014, 'pntR');
    H.conn(K, [-0.13, 0.008, 0], 0.018, 'millK', 'millB');
    H.qd(K, [-0.04, 0.008, 0], 0.014, 'millB');
  });
  latch(K, [0.3, uy, 1.33 + 0.17], -PI / 2, 0.7);
  for (const i of [0, 1]) {
    const x = 0.3 + (i - 0.5) * 0.62 * 0.48,
      z = 1.33 - 0.44 * 0.2;
    for (const e of [-0.012, 0.047, 0.107]) blk(K, 'millT', 0.006, 0.04, 0.05, [x + e, uy + 0.02, z], 0.002);
    K.at(T(x - 0.04, uy, 1.33 + 0.088), () => {
      for (let j = 0; j < 18; j++)
        K.at(RY((j / 18) * TAU), () => k.box(K.g('millT'), 0.006, 0.012, 0.008, [0.052, 0.038, 0]));
      for (let j = 0; j < 3; j++)
        K.at(RY((j / 3) * TAU + 0.5), () => blk(K, 'millK', 0.02, 0.014, 0.016, [0.058, 0.024, 0], 0.003));
    });
  }
  H.tag(K, 'O2 H2O', 0.018, [0.3, uy, 1.33 + 0.005]);
}
/*                                                                 */
export function side(K, bag, cs) {
  if (K.far) return;
  const hs = 0.1 * K.f(1.3),
    hf = 0.14 * K.f(1.3);
  K.at(M(T(0.1, hs, 1.12), RY(-PI / 2)), () => track(K, -0.36, 0.36, 0, 0, 0.62));
  splice(K, [0.1, hf, 1.63], 0.2, 0.12);
  latch(K, [-0.16, hf, 1.63], PI, 1.2);
  for (const s of [-0.22, 0.24]) {
    const z = 1.18 + s * 0.53;
    buckle(K, [-0.1, bag(-0.1, z) + 0.012, z], 0.045, PI / 2);
  }
  for (const [x, z] of [
    [-0.5, 1.0],
    [-0.5, 1.4],
    [-0.96, 1.4],
  ])
    H.dring(K, [x, cs(x, z) - 0.004, z], 0.4, 1.6);
  H.tag(K, 'SAFER', 0.04, [-0.73, cs(-0.73, 1.1) + 0.012, 1.1]);
  for (const [z, g] of [
    [0.95, 'pntY'],
    [1.35, 'pntR'],
  ]) {
    latch(K, [0.27, 0.252, z + 0.005], 0, 0.8, g);
    for (const e of [-0.1, 0.1]) {
      blk(K, 'millS', 0.05, 0.008, 0.07, [0.185, 0.256, z + e], 0.003);
      k.rod(K.g('millT'), [0.165, 0.262, z + e - 0.035], [0.165, 0.262, z + e + 0.035], 0.009, 10, true);
    }
  }
}
