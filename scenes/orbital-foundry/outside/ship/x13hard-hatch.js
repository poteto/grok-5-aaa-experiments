import * as k from './kit.js';
import * as f from './fine.js';
const { Y, Z, T, TAU, basis } = k;
const { turn, grid, slabF, slabY, rrect, fillet, capScrew, hexBolt, studNut, on, hexBody } = f;
const alongX = (K, c, fn) => K.at(basis([0, 1, 0], [1, 0, 0], [0, 0, 1], c), fn);

const cheek = (K, m, P, x, t, bev, opt) => slabF(K, m, P, [x, 0, 0], Y, Z, -t / 2, t / 2, bev, opt);
const seg = (K, a, b = Math.round(a * 0.5), c = 6) => K.L(Math.round(a * 0.8), b, c);
const fil = (K, P, r) => (K.q === 2 ? P.map((p) => [p[0], p[1]]) : fillet(P, r, K.L(2, 1)));
const bev = (K, b) => (K.q === 2 ? 0 : b);
const nb = (K) => K.L(2, 1, 1);
/*                                                           */
function barrel(K, m, y, z, x0, x1, r, n, c = 0.1) {
  const ch = Math.min(r * 0.18, (x1 - x0) * 0.2);
  alongX(K, [0, y, z], () =>
    turn(
      K.g(m),
      K.q === 2
        ? [
            [0, x0, c],
            [r, x0, c],
            [r, x1, c],
            [0, x1, c],
          ]
        : [
            [0, x0, c + 0.2],
            [r - ch, x0, c],
            [r, x0 + ch, c * 0.5],
            [r, x1 - ch, c * 0.5],
            [r - ch, x1, c],
            [0, x1, c + 0.2],
          ],
      n,
      { crease: 0.5 },
    ),
  );
}
/*                                       */
function plate(K, m, w, h, z, t, cut = 0.012, x = 0) {
  const a = w / 2,
    b = h / 2;
  slabY(
    K,
    m,
    fil(
      K,
      [
        [a, -b + cut],
        [a, b - cut],
        [a - cut, b],
        [-a + cut, b],
        [-a, b - cut],
        [-a, -b + cut],
        [-a + cut, -b],
        [a - cut, -b],
      ].map(([u, v]) => [u + x, v + z]),
      0.004,
    ),
    -0.012,
    t,
    bev(K, 0.0025),
    { cavB: 0.6, nb: nb(K) },
  );
}
function bolt(K, c, r = 0.0062, m = 'bright') {
  if (K.q === 2) return;
  capScrew(K, c, Math.min(r, 0.0057), m, { h: 0.0055 });
}
/*                                                     */
function pinEnd(K, x, y, z, s, r) {
  if (K.q === 2) return;
  on(K, [x, y, z], [s, 0, 0], () => {
    if (s < 0) hexBolt(K, [0, 0, 0], r, 'bright', { h: r * 0.8, wash: 'millD', rot: 0.4 });
    else studNut(K, [0, 0, 0], r * 0.7, 'bright', { nut: 'millT', wash: 'millD', out: r * 0.8 });
  });
}
/*                          */
function spring(K, m, y, z, x0, x1, R, r, turns) {
  if (!K.fine) {
    barrel(K, m, y, z, x0, x1, R + r * 0.5, 10, 0.3);
    return;
  }
  const nu = Math.round(turns * 12),
    nv = 5,
    L = x1 - x0;
  const C = (t) => {
    const a = t * turns * TAU;
    return [x0 + L * t, y + R * Math.cos(a), z + R * Math.sin(a), Math.cos(a), Math.sin(a)];
  };
  grid(
    K.g(m),
    nu,
    nv,
    (i, j) => {
      const [cx, cy, cz, ca, sa] = C(i / nu),
        b = (j / nv) * TAU,
        u = Math.cos(b),
        v = Math.sin(b);
      return [cx + r * v, cy + r * u * ca, cz + r * u * sa, 0.45 * Math.max(0, -u), i * 0.004, j * 0.002];
    },
    (p, i) => {
      const c = C(i / nu);
      return [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
    },
  );
}

const ROD = 0.024,
  RZ0 = -0.002;
/*                                                                                                                    */
function latch(K, d) {
  const n = seg(K, 20, 12, 6),
    D = (v) => 0.008 + v * d;
  plate(K, 'millD', 0.18, 0.078, 0, 0.011, 0.014);
  const py = D(0.024),
    pz = -0.01;
  const ch = fil(
    K,
    [
      [0.006, -0.038, 0.002],
      [D(0.026), -0.032, 0.012],
      [D(0.04), -0.014, 0.014],
      [D(0.038), 0.004, 0.012],
      [D(0.018), 0.012, 0.008],
      [0.006, 0.014, 0.002],
    ],
    0.006,
  );
  for (const e of [-1, 1]) cheek(K, 'millS', ch, e * 0.034, 0.014, bev(K, 0.0025), { nb: nb(K) });
  barrel(K, 'bright', py, pz, -0.047, 0.047, 0.009, n);
  pinEnd(K, -0.043, py, pz, -1, 0.009);
  const dog = fil(
    K,
    [
      [py - 0.014, pz + 0.006, 0.01],
      [py, pz + 0.018, 0.01],
      [py + 0.015, pz + 0.008, 0.01],
      [D(0.036), -0.02, 0.004],
      [D(0.05), -0.024, 0.005],
      [D(0.05), -0.04, 0.006],
      [D(0.014), -0.042, 0.006],
      [D(0.006), -0.03, 0.006],
    ],
    0.005,
  );
  cheek(K, 'bright', dog, 0, 0.036, bev(K, 0.0035), { nb: nb(K) });
  slabY(K, 'millK', rrect(0.054, 0.05, 0.004, 1, 0, -0.012), 0.01, 0.0125, 0, { cavT: 0.4 });
  barrel(K, 'millK', D(0.042), -0.033, -0.025, 0.025, 0.0085, n, 0);
  if (K.mid)
    for (const e of [-1, 1])
      barrel(K, 'millK', D(0.042), -0.033, e > 0 ? 0.025 : -0.028, e > 0 ? 0.028 : -0.025, 0.0055, 10);
  pinEnd(K, 0.043, py, pz, 1, 0.009);
  if (d > 0.8) {
    for (const e of [-1, 1]) {
      slabY(
        K,
        'millK',
        fil(
          K,
          [
            [e * 0.052, -0.03, 0.008],
            [e * 0.07, -0.034, 0.008],
            [e * 0.1, -0.012, 0.008],
            [e * 0.1, 0.008, 0.008],
            [e * 0.056, 0.0, 0.008],
          ],
          0.006,
        ),
        0.008,
        ROD - 0.004,
        bev(K, 0.002),
        { cavB: 0.5 },
      );
      if (K.mid)
        K.at(T(e * 0.09, ROD + 0.008, RZ0), () =>
          turn(
            K.g('bright'),
            [
              [0.0075, 0, 0.3],
              [0.0075, 0.004, 0],
              [0.006, 0.0055, 0],
              [0, 0.0055, 0],
            ],
            10,
          ),
        );
    }
    for (const e of [-1, 1]) bolt(K, [e * 0.066, 0.011, 0.024]);
  } else for (const e of [-1, 1]) for (const q of [-1, 1]) bolt(K, [e * 0.07, 0.011, q * 0.022]);
}
/*                                                                 */
function link(K, L) {
  const h = L / 2;
  slabY(K, 'millK', rrect(L + 0.024, 0.022, 0.009, K.L(3, 2, 1), 0, RZ0), ROD - 0.004, ROD + 0.008, bev(K, 0.0025), {
    bot: K.fine,
    cavB: 0.5,
  });
  if (h > 0.05) {
    slabY(K, 'mill', rrect(0.06, 0.03, 0.006, K.L(2, 1, 1), 0, RZ0), ROD - 0.007, ROD + 0.012, bev(K, 0.003), {
      cavB: 0.4,
    });
    if (K.mid)
      for (const e of [-1, 1])
        alongX(K, [e * 0.04, ROD + 0.002, RZ0], () => hexBody(K, K.g('millT'), 0.012, -0.005, 0.005, { bot: true }));
  }
}
/*                                                                         */
function keeper(K) {
  plate(K, 'millD', 0.13, 0.06, 0, 0.009);
  const ch = fil(
    K,
    [
      [0.006, -0.024, 0.002],
      [0.03, -0.018, 0.01],
      [0.042, -0.004, 0.012],
      [0.042, 0.008, 0.012],
      [0.03, 0.02, 0.01],
      [0.006, 0.024, 0.002],
    ],
    0.006,
  );
  for (const e of [-1, 1]) cheek(K, 'millS', ch, e * 0.03, 0.012, bev(K, 0.002));
  barrel(K, 'bright', 0.028, 0.002, -0.04, 0.04, 0.011, seg(K, 20, 10));
  for (const e of [-1, 1]) bolt(K, [e * 0.052, 0.009, 0]);
}
/*                                                                                                                     */
function hinge(K) {
  const n = seg(K, 28, 14, 8),
    py = 0.046,
    pz = 0.03;
  plate(K, 'millD', 0.24, 0.1, 0.018, 0.011, 0.016);
  slabY(K, 'millK', rrect(0.17, 0.07, 0.01, K.L(3, 2, 1), 0, 0.022), 0.009, 0.018, bev(K, 0.003), { cavB: 0.5 });
  const lug = fil(
    K,
    [
      [0.014, -0.016, 0.003],
      [0.03, -0.01, 0.01],
      [py + 0.018, pz - 0.016, 0.016],
      [py + 0.022, pz + 0.006, 0.018],
      [py + 0.006, pz + 0.024, 0.016],
      [0.014, pz + 0.028, 0.003],
    ],
    0.008,
  );
  for (const e of [-1, 1]) {
    cheek(K, 'millS', lug, e * 0.07, 0.02, bev(K, 0.003), { nb: nb(K) });
    if (K.mid)
      alongX(K, [e * 0.079, py, pz], () =>
        turn(
          K.g('millD'),
          e > 0
            ? [
                [0.018, 0, 0.3],
                [0.018, 0.004, 0],
                [0.016, 0.006, 0],
                [0, 0.006, 0],
              ]
            : [
                [0, -0.006, 0],
                [0.016, -0.006, 0],
                [0.018, -0.004, 0],
                [0.018, 0, 0.3],
              ],
          n,
        ),
      );
  }
  barrel(K, 'bright', py, pz, -0.088, 0.088, 0.011, n);
  pinEnd(K, -0.085, py, pz, -1, 0.012);
  pinEnd(K, 0.085, py, pz, 1, 0.012);
  for (const [a, b] of [
    [-0.059, -0.022],
    [0.022, 0.059],
  ])
    barrel(K, 'millT', py, pz, a, b, 0.021, n, 0.05);
  spring(K, 'bright', py, pz, -0.02, 0.02, 0.0155, 0.0026, 6);
  const arm = fil(
    K,
    [
      [py - 0.014, pz, 0.008],
      [py + 0.018, pz, 0.01],
      [py + 0.02, pz + 0.035, 0.016],
      [py + 0.004, pz + 0.068, 0.008],
      [py - 0.022, pz + 0.068, 0.006],
      [py - 0.018, pz + 0.035, 0.012],
    ],
    0.008,
  );
  for (const e of [-1, 1]) cheek(K, 'millT', arm, e * 0.04, 0.026, bev(K, 0.0035), { nb: nb(K) });
  slabY(K, 'millW', rrect(0.13, 0.026, 0.008, K.L(3, 2, 1), 0, pz + 0.058), py - 0.026, py - 0.006, bev(K, 0.003), {
    bot: true,
    cavB: 0.4,
  });
  for (const e of [-1, 1]) for (const z of [-0.014, 0.05]) bolt(K, [e * 0.102, 0.011, z], 0.007);
  for (const e of [-1, 0, 1]) bolt(K, [e * 0.04, 0.018, -0.002], 0.006);
}
/*                                                                       */
function holdOpen(K) {
  plate(K, 'millD', 0.1, 0.08, 0.015, 0.01);
  const ch = fil(
    K,
    [
      [0.008, -0.012],
      [0.038, 0.004, 0.01],
      [0.04, 0.03, 0.01],
      [0.008, 0.044],
    ],
    0.005,
  );
  for (const e of [-1, 1]) cheek(K, 'millS', ch, e * 0.022, 0.011, bev(K, 0.002));
  barrel(K, 'bright', 0.028, 0.017, -0.031, 0.031, 0.0075, seg(K, 16, 10));
  cheek(
    K,
    'millT',
    fil(
      K,
      [
        [0.018, 0.014],
        [0.038, 0.01],
        [0.05, 0.05, 0.01],
        [0.064, 0.064, 0.005],
        [0.06, 0.078, 0.005],
        [0.036, 0.074, 0.008],
        [0.03, 0.052],
      ],
      0.005,
    ),
    0,
    0.022,
    bev(K, 0.003),
    { nb: nb(K) },
  );
  for (const e of [-1, 1]) for (const z of [-0.01, 0.04]) bolt(K, [e * 0.039, 0.01, z], 0.005);
}
const straights = (path) => {
  const st = [];
  let s0 = 0;
  for (let i = 0; i < 4; i++) {
    st.push([s0 + path.q, path.S[i]]);
    s0 += path.q + path.S[i];
  }
  return st;
};
/* 
                                                                                       
                                                                                                       
 */
export function x13hardLatches(K, path, wallF, y) {
  const put = (s, key, fn) => K.at(wallF(s, y), () => K.stamp('x13' + key, fn));
  const st = straights(path);
  const L = path.L,
    N = K.L(72, 48, 32),
    hw = 0.045;
  const pr =
    K.q === 2
      ? [
          [0, y + hw, 0.4],
          [-0.006, y + hw - 0.004, 0.1],
          [-0.006, y - hw + 0.004, 0.1],
          [0, y - hw, 0.4],
        ]
      : [
          [0, y + hw, 0.5],
          [-0.006, y + hw - 0.005, 0],
          [-0.006, y + 0.02, 0],
          [-0.003, y + 0.017, 0.6],
          [-0.003, y - 0.013, 0.6],
          [-0.006, y - 0.016, 0],
          [-0.006, y - hw + 0.005, 0],
          [0, y - hw, 0.5],
        ];
  f.sweepP(
    K,
    'millS',
    pr,
    N,
    (i, d, yy) => {
      const [x, z] = path.pt((L * i) / N, d);
      return [x, yy, z];
    },
    (i, a, b) => {
      const q = path.at((L * i) / N);
      return [q[2] * a, b, q[3] * a];
    },
    { loop: true, crease: 0.5 },
  );
  st.forEach(([a, len], i) => {
    const deep = i === 0 || i === 3,
      n = len > 0.9 ? 3 : 2,
      S = Array.from({ length: n }, (_, j) => a + (len * (j + 0.5)) / n);
    for (const s of S) put(s, deep ? 'latch' : 'latchS', (Q) => latch(Q, deep ? 1 : 0.5));
    if (deep)
      for (let j = 0; j < n - 1; j++) {
        const L = S[j + 1] - S[j] - 0.18;
        put((S[j] + S[j + 1]) / 2, 'link' + i, (Q) => link(Q, L));
      }
  });
  for (const i of [0, 3]) put(st[i][0] - path.q / 2, 'latch', (Q) => latch(Q, true));
}
/*                                                                                                     */
export function x13hardHinges(K, path, wallF, y) {
  const [a, len] = straights(path)[0],
    put = (u, key, fn) => K.at(wallF(a + len * u, y), () => K.stamp('x13' + key, fn));
  put(0.2, 'hinge', hinge);
  put(0.8, 'hinge', hinge);
  put(0.5, 'hold', holdOpen);
  const st = straights(path);
  for (const i of [1, 3])
    for (const u of [0.25, 0.75]) K.at(wallF(st[i][0] + st[i][1] * u, y - 0.002), () => K.stamp('x13keeper', keeper));
}
