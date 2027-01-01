//
import * as k from './kit.js';
import * as PR from './profile.js';
const {
  P,
  rad,
  tan,
  rev,
  revAt,
  drum,
  ring,
  hoop,
  pipe,
  rod,
  tube,
  box,
  bar,
  collar,
  lerp,
  lerp3,
  add,
  madd,
  mul,
  norm,
  sub,
  cross,
  dist,
  TAU,
  PI,
  D2R,
  X,
  Y,
  Z,
  T,
  M,
  RX,
  RY,
  RZ,
  basis,
  sweep,
  solid,
  cyl,
  lathe,
  frameY,
  patch,
  arr,
  onHull,
  cb,
} = k;
const { HULL, TILE, radius, point, normalAt, arc, xAtArc, tileSpan, TIP } = PR;
const CIRC = (d) => d * D2R * HULL.r;

//
export function outline(len, w, c, nc = 5, ns = 4) {
  const hl = len / 2 - c,
    hw = w / 2 - c,
    o = [];
  const C = [
    [hl, hw, 0],
    [-hl, hw, 1],
    [-hl, -hw, 2],
    [hl, -hw, 3],
  ];
  for (let i = 0; i < 4; i++) {
    const [cu, cv, q] = C[i];
    for (let j = 0; j <= nc; j++) {
      const a = ((q + j / nc) * PI) / 2;
      o.push([cu + c * Math.cos(a), cv + c * Math.sin(a)]);
    }
    const [nu, nv] = C[(i + 1) % 4],
      a = ((q + 1) * PI) / 2,
      A = [cu + c * Math.cos(a), cv + c * Math.sin(a)],
      B = [nu + c * Math.cos(a), nv + c * Math.sin(a)];
    for (let j = 1; j < ns; j++) o.push([lerp(A[0], B[0], j / ns), lerp(A[1], B[1], j / ns)]);
  }
  return o;
}
//
export const hullUV = (x, th) => {
  const r = radius(x);
  return (u, v, h = 0) => point(x + u, th + v / r / D2R, h);
};
export const hullN = (x, th) => {
  const r = radius(x);
  return (u, v) => normalAt(x + u, th + v / r / D2R);
};

function hv(g, x, th, h = 0) {
  const p = point(x, th, h),
    n = normalAt(x, th),
    t = tan(th * D2R);
  return g.vert(p[0], p[1], p[2], n[0], n[1], n[2], CIRC(th), arc(x), t[0], t[1], t[2]);
}

//
function stations(step) {
  const xs = [];
  for (let x = HULL.x0; x < HULL.noseX - 1e-6; x += HULL.ring) xs.push(x);
  const s0 = arc(HULL.noseX),
    s1 = arc(TIP),
    n = Math.ceil((s1 - s0) / step);
  for (let i = 0; i <= n; i++) xs.push(i === n ? TIP : xAtArc(lerp(s0, s1, i / n)));
  return xs;
}

export function hullSkin(K) {
  const seg = K.n(144, 96);
  let xs = stations(K.n(0.5, 0.8));
  //
  const cuts = PR.OPENINGS.map((o) => {
    const dth = (o.w / 2 + 0.04) / radius(o.x) / D2R;
    return { o, x0: o.x - o.len / 2 - 0.04, x1: o.x + o.len / 2 + 0.04, t0: o.th - dth, t1: o.th + dth };
  });
  //
  //
  const keep = 66,
    span = (x) => tileSpan(Math.min(x, TILE.capX - 1e-3))[0];
  const thOf = (c, f) => {
    const a = Math.abs(c);
    return a <= keep ? c : Math.sign(c) * (keep + ((a - keep) / (TILE.from - keep)) * (f - keep));
  };
  for (const w of PR.WINDOWS) {
    const m = 0.03,
      dth = (w.w / 2 + m) / radius(w.x) / D2R;
    cuts.push({ o: w, win: true, m, x0: w.x - w.len / 2 - m, x1: w.x + w.len / 2 + m, t0: w.th - dth, t1: w.th + dth });
  }
  for (const c of cuts) xs.push(c.x0, c.x1);
  xs.push(
    TILE.capX,
    ...arr(9, (t) => lerp(TILE.siteX0, TILE.siteX1, t)),
    ...arr(7, (t) => lerp(TILE.wrapX0, TILE.wrapX1, t)),
  );
  xs = [...new Set(xs.map((v) => +v.toFixed(5)))].sort((a, b) => a - b);
  xs[xs.length - 1] = TIP;
  //
  const gs = K.skin('hullSteel', 'hull', 'hullSteel');
  const steelXs = xs.filter((x) => x <= TILE.capX + 1e-4);
  //
  let cols = arr(Math.round(seg / 2) + 1, (t) => lerp(-TILE.from, TILE.from, t));
  for (const c of cuts) cols.push(c.t0, c.t1);
  cols.push(-keep, keep);
  const fixed = new Set([...cuts.flatMap((c) => [c.t0, c.t1]), -keep, keep].map((v) => +v.toFixed(5)));
  cols = cols.filter((c) => fixed.has(+c.toFixed(5)) || ![...fixed].some((f) => Math.abs(f - c) < 0.6));
  cols = [...new Set(cols.map((v) => +v.toFixed(5)))].sort((a, b) => a - b);
  const grid = steelXs.map((x) => {
    const f = span(x);
    return cols.map((c) => hv(gs, x, thOf(c, f)));
  });
  for (let i = 0; i < steelXs.length - 1; i++)
    for (let j = 0; j < cols.length - 1; j++) {
      const xm = (steelXs[i] + steelXs[i + 1]) / 2,
        tm = (cols[j] + cols[j + 1]) / 2;
      if (cuts.some((c) => xm > c.x0 && xm < c.x1 && tm > c.t0 && tm < c.t1)) continue;
      gs.quad(grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]);
    }
  //
  for (const c of cuts) {
    const o = c.o,
      inner = outline(o.len, o.w, o.corner, c.win ? 4 : 6, c.win ? 2 : 6),
      r = radius(o.x),
      m = c.m ?? 0.04;
    const hl = o.len / 2 + m,
      hw = o.w / 2 + m;
    const outer = inner.map(([u, v]) => {
      const s = Math.min(hl / Math.max(Math.abs(u), 1e-6), hw / Math.max(Math.abs(v), 1e-6));
      return [u * s, v * s];
    });
    const V = ([u, v]) => hv(gs, o.x + u, o.th + v / r / D2R);
    const A = inner.map(V),
      B = outer.map(V);
    for (let i = 0; i < A.length; i++) {
      const j = (i + 1) % A.length;
      gs.quad(A[i], B[i], B[j], A[j]);
      const p = outer[i],
        q = outer[j];
      if (Math.abs(p[0] - q[0]) > 1e-6 && Math.abs(p[1] - q[1]) > 1e-6)
        gs.tri(B[i], V([Math.sign(p[0]) * hl, Math.sign(p[1]) * hw]), B[j]);
    }
  }
  //
  const gt = K.skin('hullTile', 'hull', 'hullTile'),
    th = TILE.thick,
    AB = PR.ABLATIVE;
  const nt = Math.round(seg * 0.6),
    eW = 0.12; //
  const eDeg = (x) => eW / Math.max(0.5, radius(x)) / D2R;
  const row = (x, [a, b]) => {
    const e = a <= 0 ? 0 : Math.min(eDeg(x), (b - a) / 4);
    return [
      hv(gt, x, a, a <= 0 ? th : 0.004),
      ...arr(nt + 1, (t) => hv(gt, x, lerp(a + e, b - e, t), th)),
      hv(gt, x, b, a <= 0 ? th : 0.004),
    ];
  };
  const sheetT = (list, spanAt) => {
    const tg = list.map((x) => row(x, spanAt(x)));
    for (let i = 0; i < list.length - 1; i++)
      for (let j = 0; j < nt + 2; j++) gt.quad(tg[i][j], tg[i][j + 1], tg[i + 1][j + 1], tg[i + 1][j]);
  };
  const below = (x) => tileSpan(Math.min(x, TILE.capX - 1e-3));
  sheetT(steelXs, below);
  sheetT(
    xs.filter((x) => x >= TILE.capX - 1e-4),
    () => [0, 360],
  );
  //
  {
    const f = below(TILE.capX)[0],
      n = 48,
      E = [0, 1].map((i) => arr(n + 1, (t) => hv(gt, TILE.capX - (i ? 0 : eW * 0.6), lerp(-f, f, t), i ? th : 0.004)));
    for (let j = 0; j < n; j++) gt.quad(E[0][j], E[0][j + 1], E[1][j + 1], E[1][j]);
  }
  //
  const ga = K.skin('hullTile', 'ablative', 'ablative');
  const ax = [
    AB.x0,
    AB.x0 + 0.8,
    ...[
      ...arr(8, (t) => lerp(AB.x0 + 1.5, HULL.noseX, t)).filter((x) => x < TILE.siteX0 - 0.2 || x > TILE.siteX1 + 0.2),
      ...arr(7, (t) => lerp(TILE.siteX0, TILE.siteX1, t)),
    ].sort((a, b) => a - b),
    ...arr(4, (t) => lerp(HULL.noseX + 0.3, AB.x1, t)),
  ];
  for (const sg of [1, -1]) {
    const G2 = ax.map((x) => {
      const a = tileSpan(x)[0],
        w = (AB.th1 - AB.th0) * Math.min(1, 0.2 + (x - AB.x0) / 1.5) * Math.min(1, 0.3 + (AB.x1 - x) / 1.0);
      return [
        [a - 0.05, 0.008],
        [a + eDeg(x), th + 0.006],
        [a + w / 2, th + 0.006],
        [a + w, th + 0.006],
      ].map(([t, h]) => hv(ga, x, sg > 0 ? t : 360 - t, h));
    });
    for (let i = 0; i < ax.length - 1; i++)
      for (let j = 0; j < 3; j++) ga.quad(G2[i][j], G2[i][j + 1], G2[i + 1][j + 1], G2[i + 1][j]);
  }
  //
  solid(
    K.g('ssD'),
    [
      [HULL.r - 0.12, HULL.x0],
      [HULL.r + 0.005, HULL.x0],
      [HULL.r + 0.005, HULL.x0 + 0.12],
      [HULL.r - 0.12, HULL.x0 + 0.12],
    ],
    seg,
  );
}

//
//
function raceway(K, f) {
  const L = f.x1 - f.x0,
    side = tan(f.th * D2R);
  const xs = [
    f.x0,
    f.x0 + 0.3,
    f.x0 + 0.7,
    ...arr(Math.ceil(L / 3), (t) => lerp(f.x0 + 1, f.x1 - 1, t)),
    f.x1 - 0.7,
    f.x1 - 0.3,
    f.x1,
  ];
  const taper = (x) => Math.min(1, 0.1 + Math.min(x - f.x0, f.x1 - x) / 1.0);
  const sec = [
    [-0.5, 0],
    [-0.36, 0.8],
    [-0.28, 1],
    [0.28, 1],
    [0.36, 0.8],
    [0.5, 0],
  ];
  const at = (x, q, e = 0) => {
    const t = taper(x);
    return madd(point(x, f.th, q[1] * 0.16 * t + e - 0.01), side, q[0] * f.w * (0.7 + 0.3 * t) * (1 + e * 3));
  };
  for (let e = 0; e < sec.length - 1; e++)
    k.loft(
      K.g('ss'),
      1,
      xs.length - 1,
      (i, j) => [...at(xs[j], sec[e + i]), xs[j], (e + i) * 0.1],
      (p) => add(normalAt(p[0], f.th), mul(side, sec[e][0] + sec[e + 1][0])),
    );
  for (let x = f.x0 + 1.2; x < f.x1 - 1; x += HULL.ring)
    k.loft(
      K.g('ssD'),
      sec.length - 1,
      1,
      (i, j) => [...at(x + j * 0.05, sec[i], 0.006), i * 0.1, j * 0.05],
      (p) => normalAt(p[0], f.th),
    );
}

//
function port(K, x, th, r, m = 'ssD') {
  K.at(onHull(x, th), () => {
    lathe(
      K.g(m),
      [
        [r * 1.5, -0.03],
        [r * 1.5, 0.01],
        [r * 1.1, 0.022],
        [r, 0.015],
      ],
      K.n(20, 12),
      { crease: 0.5 },
    );
    lathe(
      K.g('void'),
      [
        [r * 1.02, 0.017],
        [0, 0.017],
      ],
      K.n(16, 10),
    );
  });
}
//
function rcs(K, x, th, s = 1, pair = false) {
  K.at(onHull(x, th), () => {
    const L = pair
      ? [
          [-0.16, 0, 0.08],
          [0.16, 0, 0.08],
        ]
      : [
          [-0.25, 0, 0.09],
          [0.05, -0.13, 0.07],
          [0.05, 0.13, 0.07],
          [0.28, 0, 0.09],
        ];
    cb(K, 'ssD', (pair ? 0.62 : 0.9) * s, 0.05, (pair ? 0.3 : 0.6) * s, [0, -0.005, 0]);
    for (const [u, v, r] of L)
      K.at(T(u * s, 0.02, v * s), () => {
        lathe(
          K.g('ti'),
          [
            [r * 1.3 * s, -0.01],
            [r * 1.3 * s, 0.02],
            [r * s, 0.025],
          ],
          14,
        );
        lathe(
          K.g('void'),
          [
            [r * 1.05 * s, 0.026],
            [0, 0.026],
          ],
          12,
        );
      });
  });
}
//
function blister(K, g, x, th, len, w, h, flat = 0.5) {
  const at = hullUV(x, th),
    nf = hullN(x, th),
    n = K.n(10, 6),
    m = K.n(8, 5);
  k.loft(
    g,
    m,
    n,
    (i, j) => {
      const a = (i / m) * 2 - 1,
        b = (j / n) * 2 - 1;
      const sh = (q) => Math.min(1, (1 - Math.abs(q)) / (1 - flat));
      const e = Math.sin((Math.min(sh(a), sh(b)) * PI) / 2);
      return [...at((b * len) / 2, (a * w) / 2, h * e - 0.01), (b * len) / 2, (a * w) / 2];
    },
    () => nf(0, 0),
  );
}
//
function catchPin(K, f) {
  const g = K.skin('coverTile', f.id, 'tileS');
  blister(K, g, f.x + 0.1, f.th, 1.6, 0.75, 0.2, 0.3);
  K.at(onHull(f.x - 0.05, f.th, 0.14), () => {
    cb(K, 'gun', 0.42, 0.2, 0.3, [0, 0.06, 0], 0.05);
    rod(K.g('ti'), [0, 0.2, -0.2], [0, 0.2, 0.2], 0.09, 16, true);
    for (const e of [-1, 1]) cb(K, 'ti', 0.3, 0.16, 0.05, [0.02, 0.16, e * 0.17], 0.02);
    cb(K, 'ssD', 0.06, 0.14, 0.26, [-0.22, 0.1, 0], 0.015);
  });
}
//
function drogue(K, f) {
  blister(K, K.g('ss'), f.x, f.th, f.len * 1.5, f.w * 1.3, 0.22, 0.5);
  K.at(onHull(f.x, f.th, 0.2), () => {
    lathe(
      K.g('ssD'),
      [
        [0.22, -0.02],
        [0.22, 0.03],
        [0.18, 0.04],
      ],
      20,
    );
    lathe(
      K.g('gun'),
      [
        [0.185, 0.041],
        [0.06, 0.012],
        [0, 0.012],
      ],
      20,
    );
  });
}

//
function antenna(K, f) {
  const at = hullUV(f.x, f.th),
    nf = hullN(f.x, f.th);
  const O = (d) => outline(f.len + 2 * d, f.w + 2 * d, 0.1 + d, 4, 3);
  const fill = (g, P, h) => {
    const c = g.vert(...at(0, 0, h), ...nf(0, 0), 0, 0, 1, 0, 0),
      R2 = [0.5, 1].map((s) =>
        P.map(([u, v]) => g.vert(...at(u * s, v * s, h), ...nf(u * s, v * s), u * s, v * s, 1, 0, 0)),
      );
    for (let i = 0; i < P.length; i++) {
      const j = (i + 1) % P.length;
      g.tri(c, R2[0][i], R2[0][j]);
      g.quad(R2[0][i], R2[1][i], R2[1][j], R2[0][j]);
    }
  };
  const A = O(0.03),
    B = O(0),
    n = A.length;
  k.loft(
    K.g('ssD'),
    n,
    1,
    (i, j) => {
      const [u, v] = (j ? B : A)[i % n];
      return [...at(u, v, j ? 0.018 : -0.005), i * 0.1, j * 0.03];
    },
    () => nf(0, 0),
    { wrapU: true },
  );
  fill(K.g('antenna'), B, 0.018);
}

export function fittings(K) {
  for (const f of PR.FITTINGS) {
    if (f.kind === 'raceway') raceway(K, f);
    else if (f.kind === 'catch') catchPin(K, f);
    else if (f.kind === 'drogue') drogue(K, f);
    else if (f.kind === 'thruster') rcs(K, f.x, f.th, f.scale ?? 1, !!f.pair);
    else if (f.kind === 'vent') port(K, f.x, f.th, f.r);
    else if (f.kind === 'antenna') antenna(K, f);
  }
  //
  const q = PR.FITTINGS.find((f) => f.kind === 'qd');
  K.at(onHull(q.x, q.th), () => {
    cb(K, 'ssD', q.len, 0.3, q.w, [0, 0.03, 0], 0.04);
    box(K.g('dark'), q.len - 0.2, 0.02, q.w - 0.2, [0, 0.185, 0]);
    for (const [u, v, r] of [
      [0.15, -0.38, 0.19],
      [0.15, 0.38, 0.19],
      [-0.3, -0.42, 0.08],
      [-0.3, -0.2, 0.08],
      [-0.3, 0.2, 0.08],
      [-0.3, 0.42, 0.08],
      [0.2, 0, 0.09],
    ])
      K.at(T(u, 0.18, v), () => {
        lathe(
          K.g('alu'),
          [
            [r * 1.25, 0],
            [r * 1.25, 0.05],
            [r, 0.07],
          ],
          18,
        );
        lathe(
          K.g('void'),
          [
            [r, 0.071],
            [0, 0.071],
          ],
          16,
        );
      });
  });
  for (const s of [-1, 1]) {
    //
    for (const [x, t] of [[-12.5, 70]])
      K.at(onHull(x, s * t), () => {
        lathe(
          K.g('ssD'),
          [
            [0.1, -0.02],
            [0.08, 0.05],
            [0.05, 0.07],
          ],
          12,
        );
        lathe(
          K.g('glassD'),
          [
            [0.05, 0.07],
            [0, 0.075],
          ],
          12,
        );
      });
  }
}
