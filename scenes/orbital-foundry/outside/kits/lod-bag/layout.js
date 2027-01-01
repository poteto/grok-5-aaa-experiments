//
//
import { clamp, smooth, rng, noise3 } from './math.js';
import { stroke, path, along, crumple, block } from './folds.js';

/*                                         */
function run(P, n = 4) {
  const out = [];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[Math.max(0, i - 1)],
      b = P[i],
      c = P[i + 1],
      d = P[Math.min(P.length - 1, i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n,
        t2 = t * t,
        t3 = t2 * t;
      out.push(
        [0, 1].map(
          (m) =>
            0.5 *
            (2 * b[m] +
              (c[m] - a[m]) * t +
              (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t2 +
              (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t3),
        ),
      );
    }
  }
  out.push(P[P.length - 1]);
  return out;
}

export function lay(C, U, L, o = {}) {
  const { c, grips, sun } = L,
    R = rng(o.seed ?? 29),
    j = (a) => (R() - 0.5) * 2 * a;
  const K = o.amp ?? 1,
    K2 = o.fine ?? 1;
  //
  const kx = c[0] / 0.384,
    ky = c[1] / 0.214,
    kz = c[2] / 0.164;
  const top = (x, y) => [x * kx, y * ky];
  const rear = (x, d) => U.to(clamp(x * kx, -c[0], c[0]), -c[1], c[2] - d * kz);
  const end = (s, y, d) => U.to(s * c[0], clamp(y * ky, -c[1], c[1]), c[2] - d * kz);
  const G = grips.slice().sort((a, b) => a[0] - b[0]);
  const g0 = G[0] || top(-0.15, 0.01),
    g1 = G[G.length - 1] || top(0.175, -0.05);
  //
  const lee = (a, b) => {
    const nx = -(b[1] - a[1]),
      ny = b[0] - a[0];
    return nx * sun[0] + ny * sun[1] > 0 ? -1 : 1;
  };
  const mains = [];
  //
  const pull = (g, gd, pts, h, w, q = {}) => {
    const dx = g ? g[0] - gd[0] * kx : 0,
      dy = g ? g[1] - gd[1] * ky : 0;
    const P = run(
      pts.map((p, i) => {
        const k = Math.max(0, 1 - i / 2),
          t = top(p[0], p[1]);
        return [t[0] + dx * k, t[1] + dy * k];
      }),
    );
    const side = q.side ?? lee(P[0], P[P.length - 1]);
    stroke(C, P, h * K, w, {
      layer: 1,
      type: 'draw',
      side,
      a0: 0.35,
      peak: 0.4,
      w0: 0.6,
      w1: 0.7,
      wp: 0.5,
      steep: 0.5,
      crest: 0.8,
      dip: 0.4,
      back: 0.8,
      sh2: 0.3,
      wob: 0.05,
      hold: 0.5,
      ph: R() * 6,
      line: 1,
      ...q,
    });
    const m = { P, h: h * K, w, side };
    mains.push(m);
    return m;
  };
  const branch = (m, t, turn, len, k) => {
    const A = along(m.P, t),
      a = A.a + turn,
      mid = [A.p[0] + Math.cos(a - turn * 0.3) * len * 0.5, A.p[1] + Math.sin(a - turn * 0.3) * len * 0.5],
      b = [A.p[0] + Math.cos(a) * len, A.p[1] + Math.sin(a) * len];
    stroke(C, run([A.p, mid, b], 3), m.h * k, m.w * 0.55, {
      layer: 1,
      type: 'draw',
      side: lee(A.p, b),
      a0: 0.8,
      peak: 0.15,
      w0: 1,
      w1: 0.5,
      wp: 0.15,
      steep: 0.5,
      crest: 0.6,
      dip: 0.5,
      back: 0.8,
      sh2: 0.2,
      wob: 0.05,
      line: 0.9,
      ph: R() * 6,
    });
  };
  const crease = (a, b, h, w, q = {}) =>
    stroke(C, path(R, a, b, { n: 3, kink: 0.03, bend: j(0.06) * Math.hypot(b[0] - a[0], b[1] - a[1]) }), h * K2, w, {
      layer: 2,
      type: 'v',
      side: lee(a, b),
      crest: 0.3,
      steep: 0.6,
      sharp: 1.1,
      peak: 0.3 + 0.3 * R(),
      wob: 0.1,
      line: 0.8,
      ph: R() * 6,
      ...q,
    });
  const G0 = [-0.15, 0.012],
    G1 = [0.179, -0.051];
  //
  //
  const A = pull(
    g1,
    G1,
    [
      [0.165, 0.03],
      [0.185, 0.1],
      [0.175, 0.165],
      [0.135, 0.225],
      [0.07, 0.275],
      [0.0, 0.315],
    ],
    0.024,
    0.075,
    { side: -1, steep: 0.65, peak: 0.6, a0: 0.15 },
  );
  //
  const B = pull(
    g0,
    G0,
    [
      [-0.125, 0.06],
      [-0.09, 0.125],
      [-0.085, 0.19],
      [-0.11, 0.245],
      [-0.15, 0.29],
    ],
    0.032,
    0.085,
    { side: -1, steep: 0.45, peak: 0.45 },
  );
  //
  pull(
    null,
    G0,
    [
      [0.1, 0.045],
      [0.04, 0.05],
      [-0.02, 0.07],
      [-0.05, 0.1],
    ],
    0.016,
    0.045,
    { side: -1, steep: 0.5, a0: 0.1, peak: 0.5 },
  );
  //
  const D = pull(
    null,
    G0,
    [
      [0.01, 0.0],
      [0.0, -0.05],
      [0.005, -0.1],
      [0.025, -0.145],
      [0.05, -0.2],
    ],
    0.019,
    0.08,
    { side: 1, steep: 0.75, a0: 0.3, peak: 0.45 },
  );
  //
  pull(
    null,
    G0,
    [
      [0.06, 0.195],
      [0.03, 0.225],
      [-0.01, 0.26],
      [-0.06, 0.29],
    ],
    0.018,
    0.05,
    { side: -1, steep: 0.5, a0: 0.1, peak: 0.45 },
  );
  branch(A, 0.72, -0.6, 0.07, 0);
  branch(B, 0.5, 0.7, 0.08, 0.55);
  branch(B, 0.75, -0.6, 0.06, 0.45);
  branch(D, 0.6, -0.7, 0.08, 0.5);
  //
  for (const m of [A, B, D])
    for (let i = 0; i < 3; i++) {
      const P = along(m.P, 0.35 + (0.55 * (i + R())) / 3),
        sd = i % 2 ? 1 : -1,
        off = sd * m.w * (0.5 + 0.6 * R());
      const cx = P.p[0] - Math.sin(P.a) * off,
        cy = P.p[1] + Math.cos(P.a) * off,
        an = P.a + sd * (0.25 + 0.5 * R()),
        l = 0.05 + 0.06 * R();
      crease(
        [cx - (Math.cos(an) * l) / 2, cy - (Math.sin(an) * l) / 2],
        [cx + (Math.cos(an) * l) / 2, cy + (Math.sin(an) * l) / 2],
        0.0035 + 0.003 * (l / 0.11),
        0.018 + 0.012 * R(),
      );
    }
  //
  for (const [a, b, k] of [
    [1, 1, 1.0],
    [-1, 1, 0.8],
    [1, -1, 0.7],
    [-1, -1, 0.6],
  ]) {
    const p = U.to(a * c[0], b * c[1], c[2] - 0.04);
    crumple(C, R, p[0], p[1], 0.08 * (0.7 + 0.3 * k), 0.0025 * k * K2, {
      n: 5,
      cell: 0.045,
      ang: Math.atan2(b, a),
      layer: 2,
    });
    const P0 = U.to(a * (c[0] - 0.09), b * c[1], c[2] - 0.09),
      P1 = U.to(a * c[0], b * (c[1] - 0.09), c[2] - 0.02);
    stroke(C, path(R, P0, P1, { n: 3, kink: 0.06 }), 0.012 * k * K, 0.045, {
      layer: 1,
      type: 'draw',
      side: lee(P0, P1),
      steep: 0.7,
      crest: 0.6,
      dip: 0.5,
      back: 0.9,
      peak: 0.5,
      wob: 0.05,
      ph: R() * 6,
    });
  }
  //
  const KS = o.rim ?? 1,
    F = C.layers[0].add;
  for (let jj = 0; jj < C.H; jj++)
    for (let i = 0; i < C.W; i++) {
      const x = C.x0 + i * C.st,
        y = C.y0 + jj * C.st;
      const ox = Math.max(0, Math.abs(x) - c[0]),
        oy = Math.max(0, Math.abs(y) - c[1]),
        out = Math.hypot(ox, oy);
      const inn = Math.max(0, Math.min(c[0] - Math.abs(x), c[1] - Math.abs(y)));
      if (out > 2 * c[2] + 0.02) continue;
      const rim = 1 - smooth(0.0, 0.12, out + inn);
      if (rim <= 0) continue;
      F[jj * C.W + i] += KS * rim * (noise3(x * 5 + 3, y * 5, 1.7) - 0.5) * 0.024;
    }
  const dent = (p, r, h, layer = 0, asp = 1, rot = 0) =>
    block(C, p[0], p[1], r * asp, r, rot, h * KS, { layer, flat: 0.1 });
  dent(U.to(c[0], c[1], c[2] - 0.02), 0.11, -0.022);
  dent(U.to(-c[0], c[1], c[2] - 0.05), 0.1, -0.018);
  dent(U.to(c[0], -c[1], c[2] - 0.01), 0.09, 0.012, 0, 1.4, 0.8);
  dent(U.to(-c[0], -c[1], c[2] - 0.03), 0.1, -0.016);
  dent(end(1, -0.06, 0.05), 0.09, -0.014, 1, 1.5, 1.57);
  dent(rear(0.1, 0.02), 0.1, 0.012, 0, 1.6);
  return mains;
}
