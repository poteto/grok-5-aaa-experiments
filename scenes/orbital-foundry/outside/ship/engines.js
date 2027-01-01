//
import * as k from './kit.js';
import { HULL, STATIONS } from './profile.js';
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
  sweep,
  solid,
  cyl,
  lathe,
  frameY,
  patch,
  arr,
  cb,
  bezier,
  hose,
  ram,
} = k;

//
function bellSurf(g, prof, seg, inward) {
  const n = prof.length,
    rm = prof.reduce((s, p) => s + p[0], 0) / n;
  const N = prof.map((p, i) => {
    const A = prof[Math.max(0, i - 1)],
      B = prof[Math.min(n - 1, i + 1)],
      dr = B[0] - A[0],
      dx = B[1] - A[1],
      l = Math.hypot(dr, dx) || 1,
      s = inward ? -1 : 1;
    return [(s * dx) / l, (-s * dr) / l];
  });
  patch(g, seg, n - 1, (u, v, i, j) => {
    const a = u * TAU,
      c = Math.cos(a),
      s = Math.sin(a),
      [r, x] = prof[j],
      [nr, nx] = N[j];
    return [x, r * c, r * s, nx, nr * c, nr * s, u * TAU * rm, 1 - v, 0, -s, c];
  });
}

//
//
export function raptor(K, vac = false) {
  const re = vac ? 1.15 : 0.65,
    rt = 0.13,
    lb = vac ? 2.9 : 1.5,
    seg = K.n(vac ? 48 : 36, vac ? 28 : 20);
  const R = (u) =>
    rt + (re - rt) * (vac ? (1 - Math.pow(1 - u, 2.1)) * 0.8 + 0.2 * u : (1 - Math.pow(1 - u, 1.9)) * 0.75 + 0.25 * u);
  const prof = (o, n = K.n(16, 10)) =>
    arr(n, (t) => {
      const u = 1 - t;
      return [R(u) + o, lb * t];
    });
  bellSurf(K.g(vac ? 'bellV' : 'bell'), prof(0.012), seg, false);
  bellSurf(K.g('bellIn'), prof(0), seg, true);
  ring(K.g('headD'), 0.02, re - 0.005, re + 0.025, 0.04, seg);
  const Xu = (u) => lb * (1 - u);
  if (vac) {
    for (const u of [0.42, 0.62, 0.82]) ring(K.g('head'), Xu(u), R(u), R(u) + 0.035, 0.04, seg, 0.01);
    hoop(K.g('head'), Xu(0.25), R(0.25) + 0.05, 0.05, 32, 8);
  } else hoop(K.g('head'), Xu(0.14), R(0.14) + 0.035, 0.04, 24, 8);
  //
  const x0 = lb,
    sd = K.n(24, 12);
  rev(
    K.g('head'),
    [
      [rt + 0.01, x0 - 0.02],
      [rt + 0.03, x0 + 0.06],
      [0.2, x0 + 0.2],
      [0.215, x0 + 0.42],
      [0.25, x0 + 0.48],
      [0.25, x0 + 0.54],
      [0.23, x0 + 0.58],
      [0.27, x0 + 0.7],
      [0.29, x0 + 0.85],
      [0.28, x0 + 1.05],
      [0.22, x0 + 1.18],
      [0.15, x0 + 1.24],
      [0.13, x0 + 1.32],
      [0, x0 + 1.33],
    ],
    sd,
    { crease: 0.6 },
  );
  for (const [y, r] of [
    [0.51, 0.26],
    [0.95, 0.295],
  ])
    ring(K.g('headD'), x0 + y, r - 0.03, r + 0.008, 0.03, sd);
  //
  const a1 = 0.6,
    tp = P(0, 0.36, a1);
  K.at(T(0, tp[1], tp[2]), () => {
    rev(
      K.g('head'),
      [
        [0, x0 + 0.3],
        [0.1, x0 + 0.33],
        [0.16, x0 + 0.45],
        [0.17, x0 + 0.7],
        [0.16, x0 + 0.95],
        [0.12, x0 + 1.1],
        [0.09, x0 + 1.2],
        [0.09, x0 + 1.4],
      ],
      sd,
      { crease: 0.7 },
    );
    ring(K.g('headD'), x0 + 0.7, 0.15, 0.178, 0.03, sd);
  });
  tube(
    K.g('head'),
    bezier(
      P(x0 + 0.45, 0.36, a1),
      P(x0 + 0.3, 0.42, a1 + 0.3),
      P(x0 + 0.4, 0.36, a1 + 0.9),
      P(x0 + 0.62, 0.22, a1 + 1.1),
      10,
    ),
    0.08,
    10,
  );
  //
  const a2 = 2.4,
    xm = vac ? Xu(0.25) : Xu(0.14),
    rm = (vac ? R(0.25) : R(0.14)) + 0.05;
  tube(
    K.g('head'),
    bezier(P(x0 + 0.6, 0.4, a1 + 0.3), P(x0 + 0.5, 0.55, a2 - 0.8), P(x0 + 0.1, 0.42, a2), P(xm, rm, a2), 12),
    0.055,
    10,
  );
  //
  K.at(k.on(x0 + 0.9, 0.28, 4.4), () => cb(K, 'headD', 0.26, 0.1, 0.2, [0, 0.03, 0], 0.03));
  //
  cb(K, 'headD', 0.14, 0.3, 0.3, [x0 + 1.33, 0, 0]);
  return x0 + 1.4;
}

export function engineBay(K) {
  const x0 = HULL.x0,
    x1 = STATIONS.skirt[1],
    R = HULL.r - 0.03,
    seg = K.n(96, 64);
  //
  rev(
    K.g('skirtIn'),
    [
      [R, x0 + 0.05],
      [R, x1 + 0.5],
    ],
    seg,
    { inward: true },
  );
  const ns = K.n(72, 48);
  for (let j = 0; j < ns; j++) {
    const a = (j / ns) * TAU;
    bar(K.g('ssD'), P(x0 + 0.1, R - 0.04, a), P(x1 + 0.5, R - 0.04, a), 0.05, 0.08, rad(a));
  }
  for (const x of [x0 + 0.5, x0 + 1.6, x0 + 2.8])
    solid(
      K.g('ssD'),
      [
        [R - 0.16, x - 0.05],
        [R, x - 0.05],
        [R, x + 0.05],
        [R - 0.16, x + 0.05],
      ],
      seg,
    );
  //
  const xd = x1 + 0.5,
    dh = 1.0,
    domeX = (r) => xd - dh * Math.sqrt(Math.max(0, 1 - (r / R) ** 2));
  rev(
    K.g('skirtIn'),
    arr(14, (t) => {
      const r = R * Math.sin((t * PI) / 2);
      return [r, domeX(r)];
    }),
    seg,
    { crease: 1.2 },
  );
  for (let j = 0; j < 24; j++) {
    const a = (j / 24) * TAU;
    tube(
      K.g('ssD'),
      arr(8, (t) => {
        const r = lerp(1.9, R - 0.05, t);
        return P(domeX(r) - 0.02, r, a);
      }),
      0.03,
      5,
    );
  }
  const xp = domeX(0) - 0.05;
  rev(
    K.g('headD'),
    [
      [0, xp],
      [1.75, xp],
      [1.95, domeX(1.95) + 0.05],
    ],
    40,
    { crease: 0.5 },
  );
  const off = 60 * D2R;
  for (let i = 0; i < 3; i++) {
    //
    const a = off + (i * TAU) / 3,
      c = P(0, 1.05, a),
      xe = xp - 2.9;
    K.at(M(T(xe, c[1], c[2]), RX(a)), () => {
      raptor(K, false);
      for (const e of [-1, 1]) ram(K, P(2.9, 0.7, e * 0.8), P(2.0, 0.3, e * 0.8), 0.045);
    });
    //
    const b = a + PI / 3,
      rv = 3.05,
      d = P(0, rv, b),
      xv = x0 + 0.2,
      top = xv + 4.3;
    K.at(M(T(xv, d[1], d[2]), RX(b)), () => {
      raptor(K, true);
      const xm = domeX(rv) - xv;
      rev(
        K.g('void'),
        [
          [0, 4.35],
          [0.75, 4.35],
        ],
        24,
      );
      rev(
        K.g('headD'),
        [
          [0.75, xm - 0.5],
          [0.75, 4.4],
        ],
        24,
        { inward: true },
      );
      ring(K.g('ssD'), xm - 0.5, 0.74, 0.84, 0.08, 24);
      rev(
        K.g('skirtIn'),
        [
          [0.84, xm - 0.5],
          [0.84, xm + 0.6],
        ],
        24,
      );
    });
    for (const e of [-1, 1])
      rod(K.g('ssD'), P(domeX(3.9), 3.9, b + e * 0.4), add([xv + 2.3, d[1], d[2]], mul(tan(b), e * 0.55)), 0.04, 6);
    //
    for (const e of [-0.13, 0, 0.13]) {
      const q = P(x1 - 1.0, 4.05, a + e);
      K.at(T(...q), () => k.bottle(K, 0.2, 1.4, 'carbon'));
    }
    tube(
      K.g('pipe'),
      arr(12, (t) => P(domeX(4.2) - 0.25, 4.2, lerp(a - 0.45, a + 0.45, t))),
      0.07,
      8,
    );
    tube(
      K.g('pipe'),
      arr(8, (t) => {
        const r = lerp(4.2, 2.0, t);
        return P(domeX(r) - 0.12, r, a + 0.25);
      }),
      0.08,
      8,
    );
    tube(
      K.g('pipeW'),
      arr(8, (t) => {
        const r = lerp(4.2, 2.0, t);
        return P(domeX(r) - 0.1, r, a - 0.25);
      }),
      0.05,
      8,
    );
  }
  hoop(K.g('pipe'), domeX(2.2) - 0.15, 2.2, 0.09, 48, 8);
}
