import * as k from './kit.js';
import * as PR from './profile.js';
import * as H from './hw.js';
import { gasBottle, solenoid, BACK } from './bay.js';
import { fillet, rrect, slabY, cut, face } from './fine.js';
import * as D from './deep.js';
import * as X13 from './x13rooms-tag.js';
import * as MORE from './x13rooms-more.js';
const { norm, cross, PI, X, Z, T, M, RY, RX, basis } = k;
const { bx, rib, runX, iSec, hatSec, well, plateWith, gusset, bolt, screw, harness, blanket, down, flatY } = D;
const wall = (K, c, n, fn) => K.at(basis(cross(n, [0, -1, 0]), n, [0, -1, 0], c), fn);
const C1 = ['cableW', 'cable', 'cableW', 'cableO', 'cableW', 'cableW', 'cable', 'cableW'];
/*                                                                                           */
function lining(K, len, top, cells, S, out, seed) {
  const x0 = -len / 2,
    tot = cells.reduce((s, c) => s + c[0], 0);
  let x = x0;
  const xs = [x];
  for (const c of cells) xs.push((x += (c[0] / tot) * len));
  const z0 = -top,
    z1 = 0.03,
    rh = -S + out;
  flatY(K, 'pntD', x0 - 0.02, z0 - 0.02, -x0 + 0.02, z1, S);
  const g = K.g('millS'),
    Q = (a, b, n) => k.quadN(g, [a[0], S, a[1]], [b[0], S, b[1]], [b[0], 0, b[1]], [a[0], 0, a[1]], n);
  Q([x0, z0], [-x0, z0], Z);
  Q([x0, z1], [-x0, z1], [0, 0, -1]);
  Q([x0, z0], [x0, z1], X);
  Q([-x0, z0], [-x0, z1], [-1, 0, 0]);
  runX(K, 'millS', iSec(K, rh * 0.8, 0.04, 0.012), x0, -x0, 0.0, { y: S });
  runX(K, 'millW', hatSec(K, rh, 0.045), x0, -x0, z0 + 0.03, { y: S });
  xs.forEach((xx, i) => {
    const edge = i === 0 || i === xs.length - 1,
      px = edge ? xx - Math.sign(xx) * 0.02 : xx;
    down(K, px, () =>
      rib(K, 'millW', z0 + 0.04, 0.0, 0, rh, edge ? 0.045 : 0.065 * K.f(1), {
        y: S,
        holes: edge ? 0 : [[z0 + top * 0.55, top * 0.3]],
      }),
    );
    if (!edge)
      for (const s of [-1, 1]) {
        slabY(
          K,
          'millS',
          fillet(
            [
              [px, z0 + 0.05],
              [px + s * 0.09, z0 + 0.05],
              [px, z0 + 0.14],
            ],
            0.01,
            K.L(2, 1, 1),
          ),
          S,
          out - 0.012,
          0.004,
        );
        bolt(K, [px + s * 0.03, out - 0.012, z0 + 0.075], 0.007);
      }
  });
  cells.forEach(([, kind], i) => {
    const a = xs[i] + 0.04,
      b = xs[i + 1] - 0.04,
      t0 = z0 + 0.06,
      t1 = -0.025,
      w = b - a,
      h = t1 - t0,
      cx = (a + b) / 2,
      cz = (t0 + t1) / 2,
      sd = seed + i * 3;
    if (kind === 'b')
      blanket(K, 'qltG', a, t0, b, t1, rh * 1.1, {
        y: S,
        seams: [0.42],
        axis: 'x',
        seed: sd,
        edge: 'fabK',
        straps: [0.42],
        web: 'webG',
        gain: 0.3,
        pins: false,
        wr: 1.6,
      });
    else if (kind === 's')
      blanket(K, 'silver', a, t0, b, t1, rh, {
        y: S,
        seams: [0.55],
        seed: sd,
        edge: 'kapton',
        gain: 0.4,
        wr: 1.5,
        pins: false,
      });
    else if (kind === 'p') {
      const C =
        w > h
          ? [
              [0, 0, 0.62, 1, {}],
              [0.62, 0, 1, 0.55, {}],
              [0.62, 0.55, 1, 1, {}],
            ]
          : [
              [0, 0, 1, 0.6, {}],
              [0, 0.6, 1, 1, {}],
            ];
      const P = plateWith(K, 'millS', a - 0.01, t0 - 0.01, b + 0.01, t1 + 0.01, S, out - 0.015, C, {
        depth: rh * 0.8,
        floor: 'pntD',
        rim: 0.018,
        r: 0.035,
        lip: 0.008,
        fr: 0.012,
      });
      const c = P[0];
      if (c.w > 0.12)
        D.along(K, [c.x0 + 0.01, c.z1 - 0.01], [c.x1 - 0.01, c.z0 + 0.01], (l) =>
          runX(K, 'millS', hatSec(K, rh * 0.5, 0.04), 0, l, 0, { y: c.y }),
        );
    } else if (kind === 'c') {
      for (const [f, r, m] of [
        [0.3, 0.016, 'pipe'],
        [0.55, 0.012, 'pipeW'],
      ]) {
        const W = D.path(
          [
            [a + w * f, S + 0.035, t1 + 0.03],
            [a + w * f, S + 0.035, t0 - 0.02],
          ],
          0.1,
          true,
        );
        D.hose(K, m, W, r, K.s(r, 8));
        D.saddle(K, [a + w * f, S + 0.035, cz + (f - 0.4) * 0.3], Z, r, r, S, { band: 'mill', w: 0.02 });
      }
      harness(
        K,
        [
          [a + w * 0.8, S + 0.03, t1 + 0.03],
          [a + w * 0.78, S + 0.035, cz],
          [a + w * 0.7, S + 0.04, t0],
        ],
        { n: 6, r: 0.008, clamps: [0.5], y0: S, seed: sd, sag: 0, ties: 0.1 },
      );
    } else {
      const y = out - 0.03;
      plateWith(
        K,
        'pntG',
        a,
        t0,
        b,
        t1,
        S,
        y,
        [
          [0, 0, 1, 0.62, null],
          [0, 0.62, 1, 1, { depth: 0.03 }],
        ],
        { floor: 'pntD', rim: 0.02, r: 0.015 },
      );
      K.old(() => {
        H.card(K, Math.min(0.12, w * 0.5), 0.07, [cx - w * 0.12, y, t0 + h * 0.36], 'cardY');
        H.tag(K, 'BAY 2', 0.018, [cx, y, t0 + h * 0.12]);
      }, true);
      for (const s of [-1, 1]) screw(K, [cx + s * (w / 2 - 0.02), y, t0 + 0.02], 0.007);
    }
  });
}
function beam(K, W, deck, hw) {
  const { x, w, top } = W.beam,
    span = 2 * hw - 0.03,
    hs = span / 2,
    g = K.f(0.6);
  {
    const g = K.b.get(X13.key(K, 'millW')),
      v0 = g ? g.nv : 0;
    bx(K, 'millW', x - w / 2, top - 0.016, -hs, x + w / 2, top, hs, 0.003);
    X13.topStrip(K.b.get(X13.key(K, 'millW')), v0);
  }
  const ch = 0.08 * K.f(1.0),
    tw = Math.max(0.012, 0.024 / g),
    y0 = top - 0.016 - ch;
  bx(K, 'millS', x - tw / 2, y0, -hs, x + tw / 2, top - 0.016, hs, 0.002);
  bx(K, 'millW', x - w / 2 + 0.004, y0 - 0.014, -hs, x + w / 2 - 0.004, y0, hs, 0.003);
  const st = [-0.6, -0.42, -0.23, -0.05, 0.16, 0.4, 0.6];
  for (const z of st)
    bx(K, 'millW', x - w / 2 + 0.006, y0, z - 0.008, x + w / 2 - 0.006, top - 0.016, z + 0.008, 0.003);
  for (let i = 0; i < st.length - 1; i++)
    for (const s of [-1, 1])
      wall(K, [x + (s * tw) / 2, y0 + ch / 2, (st[i] + st[i + 1]) / 2], [s, 0, 0], () => {
        const l = st[i + 1] - st[i] - 0.06;
        slabY(K, 'pntD', rrect(l, ch * 0.5, ch * 0.24, K.L(4, 2, 1)), 0, 0.001, 0);
        if (!K.far)
          slabY(K, 'millW', rrect(l + 0.014, ch * 0.5 + 0.014, ch * 0.24 + 0.007, K.L(4, 2, 1)), 0, 0.006, 0.002, {
            hole: true,
          });
      });
  const yb = y0 - 0.014,
    Ht = yb - deck;
  bx(K, 'millS', x - w * 0.4, deck, -hs, x + w * 0.4, deck + 0.016, hs, 0.003);
  for (const s of [-1, 1])
    wall(K, [x + s * 0.02, deck, 0], [s, 0, 0], () => {
      const cuts = [-hs, -0.36, -0.02, 0.4, hs];
      for (let i = 0; i < 4; i++)
        well(K, 'millS', [cuts[i], -Ht, cuts[i + 1], -0.016], 0.018, {
          rim: 0.025,
          r: 0.05,
          floor: 'pntD',
          lip: 0.005,
          fr: 0.006,
        });
      for (const c of cuts.slice(1, 4)) down(K, c, () => runX(K, 'millS', hatSec(K, 0.022, 0.04), -Ht, -0.016));
    });
}
/*                                                                                                               */
function reveal(K, o) {
  const R = PR.radius(o.x),
    hl = o.len / 2,
    hw = o.w / 2,
    c = o.corner,
    top = 0.024,
    bot = -0.1;
  const P = (u, v, h) => {
    const a = v / R,
      r = R + h;
    return [u, r * Math.cos(a) - R, r * Math.sin(a)];
  };
  const g = K.g('millW'),
    dep = Math.min(0.034, 0.024 * K.f(0.8)),
    ph = Math.min(0.084, 0.068 * K.f(0.45)),
    mid = -0.04;
  const steps = K.far
    ? [[0.004, dep]]
    : K.q === 1
      ? [
          [0.005, 0.005],
          [0.005, dep - 0.004],
          [0.009, dep],
        ]
      : [
          [0.002, 0.0008],
          [0.004, 0.003],
          [0.005, 0.006],
          [0.005, dep - 0.006],
          [0.007, dep - 0.002],
          [0.011, dep],
        ];
  const side = (F, N, a, b, spans) => {
    let s = a;
    for (const [p, q, sc = 1] of spans) {
      if (p > s) face(g, F, N, s, bot, p, top, 0, 0, Math.ceil((p - s) / 0.1));
      const l = q - p - 0.03,
        h = ph * sc,
        L0 = rrect(l, h, h * 0.42, K.L(5, 3, 1), (p + q) / 2, mid),
        L = [];
      L0.forEach((A, i) => {
        const B = L0[(i + 1) % L0.length],
          n = Math.ceil(Math.abs(B[0] - A[0]) / 0.08) || 1;
        for (let j = 0; j < n; j++) L.push([k.lerp(A[0], B[0], j / n), k.lerp(A[1], B[1], j / n)]);
      });
      cut(g, F, N, [p, bot, q, top], L, steps, { floor: K.g('millS') });
      s = q;
    }
    if (b > s) face(g, F, N, s, bot, b, top, 0, 0, Math.ceil((b - s) / 0.1));
  };
  side(
    (s, h, w) => P(hl - w, s, h),
    (ns, nh, nw) => [-nw, nh, ns],
    -(hw - c),
    hw - c,
    [
      [-0.57, -0.35, 0.85],
      [-0.25, 0.08],
      [0.08, 0.25, 0.7],
      [0.35, 0.57, 0.85],
    ],
  );
  const a = hw / R,
    ca = Math.cos(a),
    sa = Math.sin(a);
  side(
    (s, h, w) => {
      const p = P(s, hw, h);
      return [p[0], p[1] + sa * w, p[2] - ca * w];
    },
    (ns, nh, nw) => [ns, nh * ca + nw * sa, nh * sa - nw * ca],
    -(hl - c),
    hl - c,
    [
      [-0.77, -0.66, 0.7],
      [-0.54, -0.2],
      [-0.2, -0.06, 0.7],
      [0.06, 0.22, 0.8],
      [0.22, 0.54],
      [0.66, 0.77, 0.7],
    ],
  );
  face(
    g,
    (s, d) => P(hl + d, s, bot),
    () => [0, -1, 0],
    -(hw - c),
    0,
    hw - c,
    0.035,
    0,
    0,
    10,
  );
  face(
    g,
    (s, d) => P(s, hw + d, bot),
    () => [0, -ca, -sa],
    -(hl - c),
    0,
    hl - c,
    0.035,
  );
}
export function bayDeep(K, W) {
  const S0 = W.S,
    o = S0.o,
    Dp = o.depth,
    hl = o.len / 2,
    hw = o.w / 2,
    R = PR.HULL.r,
    deck = -Dp + 0.03,
    yb = -Dp;
  const sag = (z) => R - Math.sqrt(R * R - z * z),
    wt = -sag(hw + 0.05) - 0.03,
    wl = hl + BACK,
    ww = hw + BACK;
  const S = -Math.min(0.09, 0.075 * K.f(0.4));
  reveal(K, o);
  for (const s of [-1, 1]) k.box(K.g('pntD'), 0.04, Dp + wt, 0.2, [wl + 0.02, (yb + wt) / 2, s * 0.66]);
  k.box(K.g('pntD'), 0.04, 0.03, 1.14, [wl + 0.06, -0.095, 0]);
  for (const s of [-1, 1]) k.box(K.g('pntD'), 0.2, Dp + wt, 0.04, [s * 0.86, (yb + wt) / 2, ww + 0.02]);
  k.box(K.g('pntD'), 1.54, 0.07, 0.04, [0, -0.12, ww + 0.06]);
  for (const [a, b] of [
    [1, 1],
    [1, -1],
    [-1, 1],
  ]) {
    const A = [a * hl, 0, b * (hw - 0.14)],
      B = [a * (hl - 0.14), 0, b * hw];
    const za = b * (hw - 0.14 + BACK * 0.4142),
      xb = a * (hl - 0.14 + BACK * 0.4142);
    k.quadN(K.g('pntD'), [a * wl, yb, za], [xb, yb, b * ww], [xb, wt, b * ww], [a * wl, wt, za], [-a, 0, -b]);
    wall(K, [(A[0] + B[0]) / 2, deck, (A[2] + B[2]) / 2], norm([-a, 0, -b]), () =>
      blanket(K, 'qltG', -0.085, -0.33, 0.085, -0.03, 0.045, {
        y: -0.004,
        seams: [0.45],
        seed: a * 3 + b + 7,
        edge: 'fabK',
        pins: false,
        gain: 0.4,
      }),
    );
  }
  wall(K, [hl, deck, 0], [-1, 0, 0], () =>
    lining(
      K,
      2 * hw - 0.28,
      -0.105 - deck,
      [
        [1.3, 'p'],
        [1.6, 'b'],
        [0.9, 'c'],
        [1.0, 'a'],
      ],
      S,
      0.03,
      13,
    ),
  );
  wall(K, [0, deck, hw], [0, 0, -1], () =>
    lining(
      K,
      2 * hl - 0.28,
      -0.15 - deck,
      [
        [1.5, 'p'],
        [0.7, 'a'],
        [1.4, 'b'],
        [0.8, 'c'],
        [1.1, 's'],
      ],
      S,
      0.02,
      1,
    ),
  );
  beam(K, W, deck, hw);
  K.at(T(0, deck, 0), () => {
    K.at(T(-0.22, 0, 0.595), () => {
      K.old(() => gasBottle(K, 0.075, 0.52, 0.11), true);
      for (const s of [-0.27, 0.27]) {
        bx(K, 'millS', s * 0.52 - 0.03, 0, 0.05, s * 0.52 + 0.03, 0.13, 0.105 - S, 0.006);
        K.at(RY(-PI / 2), () => gusset(K, 'millS', 0.1, 0.13, -s * 0.52, 0.06, 0.08, -1, 0.016, false));
      }
    });
    K.at(T(S0.cx + 0.02, 0, 0.625), () => {
      K.at(M(T(0, 0.035, -0.045), RX(-PI / 2)), () =>
        plateWith(
          K,
          'mill',
          -0.23,
          -0.035,
          0.23,
          0.035,
          -0.09 - 0.03 + S,
          0,
          [
            [0, 0, 0.45, 1, null],
            [0.45, 0, 0.75, 1, { depth: 0.025 }],
            [0.75, 0, 1, 1, { depth: 0.025 }],
          ],
          { rim: 0.01, r: 0.012, floor: 'millD', bev: 0.005 },
        ),
      );
      k.quadN(K.g('mill'), [-0.23, 0, 0.045], [0.23, 0, 0.045], [0.23, 0.07, 0.045], [-0.23, 0.07, 0.045], Z);
      K.old(() => {
        for (let i = 0; i < 3; i++) solenoid(K, [-0.15 + i * 0.15, 0.07, 0], i);
        wall(K, [0, 0.035, -0.045], [0, 0, -1], () => H.card(K, 0.07, 0.035, [-0.12, 0, 0]));
      }, true);
      for (let i = 0; i < 3; i++)
        harness(
          K,
          [
            [-0.11 + i * 0.15, 0.17, 0],
            [-0.07 + i * 0.15, 0.2, 0.03],
            [-0.06 + i * 0.15, 0.25, 0.07],
            [-0.03 + i * 0.15, 0.27, 0.1],
          ],
          { n: 3, r: 0.006, seed: 20 + i, sag: 0, cols: ['cable', 'cableW', 'cable'], ties: 0.07 },
        );
    });
    const pipe = (pts, r) => D.hose(K, 'pipe', D.path(k.filletPath(pts, 0.04, 5), 0.03, true), r, K.s(r, 8));
    pipe(
      [
        [0.08, 0.11, 0.595],
        [0.14, 0.11, 0.6],
        [0.16, 0.04, 0.625],
        [S0.cx - 0.2, 0.04, 0.625],
      ],
      0.012,
    );
    pipe(
      [
        [0.08, 0.11, 0.595],
        [0.12, 0.2, 0.68],
        [0.2, 0.235, 0.69],
        [0.8, 0.235, 0.69],
      ],
      0.011,
    );
    for (const x of [0.1, 0.27])
      k.collar(K.g('brass'), [x, x < 0.2 ? 0.11 : 0.04, x < 0.2 ? 0.596 : 0.625], X, 0.018, 0.024, 6);
    for (const x of [0.4, 0.68])
      wall(K, [x, 0.235, hw], [0, 0, -1], () =>
        D.saddle(K, [0, 0.01, 0], X, 0.011, 0.011, S, { band: 'mill', w: 0.02 }),
      );
    wall(K, [hl, 0, 0], [-1, 0, 0], () => {
      harness(
        K,
        [
          [-0.62, 0.03, -0.325],
          [-0.5, 0.005, -0.325],
          [-0.2, 0.0, -0.32],
          [0.15, 0.0, -0.325],
          [0.5, 0.005, -0.31],
          [0.6, 0.035, -0.29],
        ],
        {
          n: 12,
          r: 0.011,
          cols: C1,
          clamps: [0.12, 0.58, 0.9],
          y0: S,
          seed: 31,
          sag: 0.03,
          ties: 0.2,
          wide: 1.8,
          loose: 0.2,
          lift: 0,
          gain: 0.5,
          stray: 1.6,
          loops: [0.74],
          more: { hold: [0.36, 0.48, 0.67, 0.82], w: 0.036, t: 0.85 },
        },
      );
      harness(
        K,
        [
          [-0.52, -0.01, -0.24],
          [-0.1, 0.01, -0.235],
          [0.3, 0.01, -0.24],
          [0.52, -0.01, -0.22],
        ],
        {
          lift: 0,
          gain: 0.4,
          n: 6,
          r: 0.009,
          cols: ['cableW', 'cable', 'cableW', 'cableO'],
          clamps: [0.25, 0.8],
          y0: S,
          seed: 32,
          sag: 0.025,
          ties: 0.18,
          loops: [0.5],
          more: { hold: [0.4, 0.66], w: 0.03, t: 0.75, strap: 'millK', grip: 'mill' },
        },
      );
    });
    harness(
      K,
      [
        [0.66, 0.33, -0.65],
        [0.78, 0.33, -0.635],
        [0.86, 0.326, -0.6],
        [0.895, 0.325, -0.5],
      ],
      { n: 9, r: 0.01, cols: C1, seed: 33, sag: 0, loose: 0.1 },
    );
    harness(
      K,
      [
        [0.895, 0.31, 0.5],
        [0.87, 0.295, 0.58],
        [0.82, 0.287, 0.63],
        [0.72, 0.285, 0.67],
      ],
      { n: 9, r: 0.01, cols: C1, seed: 34, sag: 0, loose: 0.1, more: { wrap: [[0.25, 0.75, 'fabG']] } },
    );
    wall(K, [0, 0, hw], [0, 0, -1], () => {
      harness(
        K,
        [
          [-0.76, 0.03, -0.285],
          [-0.45, 0.03, -0.285],
          [-0.18, 0.04, -0.29],
          [0.2, 0.03, -0.28],
          [0.76, 0.03, -0.285],
          [0.86, 0.04, -0.3],
        ],
        {
          n: 10,
          r: 0.011,
          cols: ['cable', 'cableW', 'cableB', 'cableW'],
          clamps: [0.12, 0.42, 0.75],
          y0: S,
          seed: 35,
          sag: 0.03,
          ties: 0.13,
          wide: 1.5,
          loops: [0.27, 0.6],
          more: { hold: [0.52, 0.68, 0.86], w: 0.034 },
        },
      );
    });
  });
  MORE.bay(K, W, deck, hl, hw, S, R);
}
