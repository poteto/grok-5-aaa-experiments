import { T, RY, chain, clamp, lerp, makeRng, scale3, mix3, toCol, norm, sub, cross } from '../../core/geo.js';
import { DM, enc } from './ids.js';

const BW = 0.26,
  BH = 1.04 / 14;

function Q(g, P, n, crown, uv, ao) {
  const b = g.nv,
    a0 = g.ao;
  const e = cross(sub(P[1], P[0]), sub(P[2], P[0])),
    fw = e[0] * n[0] + e[1] * n[1] + e[2] * n[2] >= 0;
  P.forEach((p, i) => {
    g.rough = enc(crown - p[1]);
    g.aux = enc(2);
    if (ao) g.ao = a0 * ao[i];
    const t = uv ? uv[i] : Math.abs(n[1]) > 0.7 ? [p[0], -p[2]] : [p[0] * n[2] - p[2] * n[0], p[1]];
    g.vert(p[0], p[1], p[2], n[0], n[1], n[2], t[0], t[1]);
  });
  g.ao = a0;
  for (let i = 1; i < P.length - 1; i++) fw ? g.tri(b, b + i, b + i + 1) : g.tri(b, b + i + 1, b + i);
}
function box(g, hx, hz, y0, y1, crown, o = {}) {
  const vo = o.vo || 0,
    uo = o.uo || 0;
  const S = [
    [
      [-hx, hz],
      [hx, hz],
      [0, 0, 1],
    ],
    [
      [hx, hz],
      [hx, -hz],
      [1, 0, 0],
    ],
    [
      [hx, -hz],
      [-hx, -hz],
      [0, 0, -1],
    ],
    [
      [-hx, -hz],
      [-hx, hz],
      [-1, 0, 0],
    ],
  ];
  S.forEach(([a, b, n], i) => {
    const w = Math.hypot(b[0] - a[0], b[1] - a[1]),
      u = uo + i * BW * 2;
    Q(
      g,
      [
        [a[0], y0, a[1]],
        [b[0], y0, b[1]],
        [b[0], y1, b[1]],
        [a[0], y1, a[1]],
      ],
      n,
      crown,
      [
        [u, y0 + vo],
        [u + w, y0 + vo],
        [u + w, y1 + vo],
        [u, y1 + vo],
      ],
      o.ao,
    );
  });
  if (o.top !== false)
    Q(
      g,
      [
        [-hx, y1, hz],
        [hx, y1, hz],
        [hx, y1, -hz],
        [-hx, y1, -hz],
      ],
      [0, 1, 0],
      crown,
    );
  if (o.bot)
    Q(
      g,
      [
        [-hx, y0, hz],
        [hx, y0, hz],
        [hx, y0, -hz],
        [-hx, y0, -hz],
      ],
      [0, -1, 0],
      crown,
      null,
      [0.5, 0.5, 0.5, 0.5],
    );
}

function brick(g, R, x0, y0, x1, y1, out, crown, col) {
  const row = Math.floor(R() * 14),
    c = Math.floor(R() * 4);
  const u0 = (c + (row % 2) * 0.5) * 0.25 + 0.012,
    v0 = -(row + 1) / 14 + 0.009,
    du = 0.25 * Math.min(1, (x1 - x0) / 0.25) - 0.024,
    dv = 1 / 14 - 0.018;
  const u = R();
  g.col =
    u < 0.12
      ? mix3(scale3(col, 0.62), [0.1, 0.07, 0.06], 0.3)
      : u < 0.22
        ? mix3(scale3(col, 1.15), [0.3, 0.2, 0.15], 0.25)
        : scale3(col, 0.85 + 0.3 * R());
  const b = 0.004 + R() * 0.004,
    d = out + R.jit(0.004) - (u > 0.95 ? 0.008 : 0),
    t = R.jit(0.003),
    j = () => R() * 0.004;
  const ch = R() < 0.3 ? Math.floor(R() * 4) : -1,
    k = (i) => (i === ch ? 0.012 + R() * 0.01 : j());
  const F = [
    [x0 + b + k(0), y0 + b + k(0) * 0.6, d + t],
    [x1 - b - k(1), y0 + b + k(1) * 0.6, d - t],
    [x1 - b - k(2), y1 - b - k(2) * 0.6, d - t],
    [x0 + b + k(3), y1 - b - k(3) * 0.6, d + t],
  ];
  const uv = [
    [u0, v0],
    [u0 + du, v0],
    [u0 + du, v0 + dv],
    [u0, v0 + dv],
  ];
  Q(g, F, [0, 0, 1], crown, uv);
  const K = [
    [x0, y0, 0],
    [x1, y0, 0],
    [x1, y1, 0],
    [x0, y1, 0],
  ];
  const N = [
    [0, -0.7, 0.7],
    [0.7, 0, 0.7],
    [0, 0.7, 0.7],
    [-0.7, 0, 0.7],
  ];
  for (let i = 0; i < 4; i++) {
    const k = (i + 1) % 4;
    Q(g, [K[i], K[k], F[k], F[i]], N[i], crown, [uv[i], uv[k], uv[k], uv[i]], [0.6, 0.6, 1, 1]);
  }
}

function courses(g, R, hx, hz, y0, y1, crown, col, mortar, soot, lowAt) {
  g.use(DM.mortar, mortar, 1, 0);
  g.x2 = soot;
  box(g, hx - 0.012, hz - 0.012, y0, y1, crown, { top: false, ao: [0.85, 0.85, 0.85, 0.85] });
  g.use(DM.clay, col, 1, 0);
  g.x2 = soot;
  const n = Math.max(1, Math.round((y1 - y0) / BH)),
    ch = (y1 - y0) / n;
  for (let f = 0; f < 4; f++) {
    const hw = f % 2 ? hz : hx,
      hd = f % 2 ? hx : hz;
    g.push(chain(RY((f * Math.PI) / 2), T(0, 0, hd - 0.012)));
    const nb = Math.max(1, Math.round((hw * 2) / BW)),
      bw = (hw * 2) / nb;
    for (let i = 0; i < n; i++) {
      const a = y0 + i * ch,
        odd = (i + f) % 2;
      if (lowAt && a + ch < lowAt(f)) continue;
      const cuts = [-hw];
      for (let x = -hw + (odd ? bw / 2 : bw); x < hw - 0.02; x += bw) cuts.push(x);
      cuts.push(hw);
      for (let k = 0; k < cuts.length - 1; k++) {
        const jw = 0.004 + R() * 0.004,
          dy = R.jit(0.002);
        brick(
          g,
          R,
          cuts[k] + (k ? jw : 0),
          a + 0.005 + dy,
          cuts[k + 1] - (k < cuts.length - 2 ? jw : 0),
          a + ch - 0.005 + dy,
          0.012,
          crown,
          col,
        );
      }
    }
    g.pop();
  }
}

export function chimney(next, g, x, z, y0, y1, o = {}) {
  const st = g.state(),
    lod = g.lod,
    kind = o.kind || 'brick',
    R = makeRng((o.seed ?? 5) * 7 + 11),
    fine = lod === 0;
  const H = g.house;
  let roofY = o.roofY;
  if (!roofY && H && H.B && H.B.roof) roofY = H.B.roof.yAt;
  const w = (o.w || 0.55) / 2,
    d = (o.d || o.w || 0.55) / 2;
  g.panel = 0;
  g.mode = 0;
  g.uo = 0;
  g.vo = 0;
  g.ext = 0;
  g.ao = 1;
  g.aux = enc(2);
  g.age = o.age ?? 0.6;
  g.x1 = R();
  g.x2 = 0;
  const ry = (a, b) => (roofY ? roofY(x + a, z + b) : y0 + 0.3);
  const metal = (c, bare = 0, wear = 0.15) => {
    g.use(DM.metal, c, 1, bare);
    g.x2 = wear * 0.3;
  };
  const seed = R(),
    style = R(),
    soot = 0.3 + 0.4 * R();
  g.push(T(x, 0, z));
  if (kind === 'pipe') {
    const seg = fine ? 14 : lod === 1 ? 8 : 5,
      base = ry(0, 0);
    metal(toCol(o.col || [0.05, 0.05, 0.05]), 0.3, 0.3);
    g.lathe(
      [
        [0.085, y0],
        [0.085, y1],
        [0.07, y1],
        [0.07, y1 - 0.2],
      ],
      seg,
    );
    if (lod < 2) {
      g.lathe(
        [
          [0.0, y1 + 0.1],
          [0.17, y1 + 0.09],
          [0.17, y1 + 0.1],
          [0.03, y1 + 0.2],
          [0, y1 + 0.21],
        ],
        seg,
      );
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094;
        g.bx(
          Math.cos(a) * 0.08 - 0.008,
          y1 - 0.05,
          Math.sin(a) * 0.08 - 0.008,
          Math.cos(a) * 0.08 + 0.008,
          y1 + 0.12,
          Math.sin(a) * 0.08 + 0.008,
          { keepUV: true, skip: 'yY' },
        );
      }
      g.lathe(
        [
          [0.2, base - 0.25],
          [0.16, base + 0.05],
          [0.1, base + 0.25],
          [0.085, base + 0.27],
        ],
        seg,
      );
      if (fine)
        for (let y = base + 0.6; y < y1 - 0.2; y += 0.6)
          g.lathe(
            [
              [0.085, y],
              [0.092, y + 0.01],
              [0.092, y + 0.04],
              [0.085, y + 0.05],
            ],
            seg,
          );
    }
    g.pop();
    g.restore(st);
    return;
  }
  const rmin = Math.min(ry(-w, -d), ry(w, -d), ry(-w, d), ry(w, d)),
    rmax = Math.max(ry(0, 0), ry(-w, -d), ry(w, d), ry(0, -d), ry(0, d));
  const yb = Math.max(y0, rmin - 0.3);
  const crownY = y1 - 0.24;
  if (kind === 'brick') {
    const col = o.col ? toCol(o.col) : [0.25, 0.115, 0.08],
      clay = o.col ? toCol(o.col) : [0.26, 0.105, 0.066],
      mortar = [0.3, 0.285, 0.26];
    const steps = [
      [0, yb, crownY],
      [0.025, crownY, crownY + BH],
      [0.05, crownY + BH, crownY + 3 * BH],
    ];
    if (fine) {
      const lowAt = (f) => {
        const [a, b] = [
          [0, d],
          [w, 0],
          [0, -d],
          [-w, 0],
        ][f];
        return Math.min(ry(a, b), f % 2 ? Math.min(ry(a, -d), ry(a, d)) : ry(a, b)) - 0.05;
      };
      for (const [e, a, b] of steps) {
        courses(g, R, w + e, d + e, a, b, y1, clay, mortar, soot, e ? null : lowAt);
        if (e) {
          g.use(DM.mortar, mortar, 1, 0);
          g.x2 = soot;
          const X = w + e - 0.004,
            Z = d + e - 0.004;
          Q(
            g,
            [
              [-X, a, Z],
              [X, a, Z],
              [X, a, -Z],
              [-X, a, -Z],
            ],
            [0, -1, 0],
            y1,
            null,
            [0.5, 0.5, 0.5, 0.5],
          );
          Q(
            g,
            [
              [-X, b, Z],
              [X, b, Z],
              [X, b, -Z],
              [-X, b, -Z],
            ],
            [0, 1, 0],
            y1,
          );
        }
      }
    } else {
      g.use(DM.brick, col, 1, 0);
      g.x2 = soot;
      g.x1 = seed;
      if (lod >= 2) box(g, w + 0.02, d + 0.02, yb, y1, y1);
      else for (const [e, a, b] of steps) box(g, w + e, d + e, a, b, y1, { bot: e > 0, vo: -crownY });
    }
    if (lod < 2) cap(g, w + 0.05, d + 0.05, crownY + 3 * BH, y1 + 0.04, soot);
  } else if (kind === 'render') {
    const col = toCol(o.col || [0.6, 0.58, 0.54]);
    g.use(DM.render, col, 1, 0);
    g.x2 = soot;
    g.x1 = seed;
    if (lod >= 2) box(g, w, d, yb, y1, y1);
    else {
      box(g, w, d, yb, y1 - 0.16, y1, { top: false, ao: [1, 1, 0.8, 0.8] });
      box(g, w + 0.025, d + 0.025, y1 - 0.16, y1 - 0.1, y1, { bot: true });
      box(g, w + 0.05, d + 0.05, y1 - 0.1, y1, y1, { bot: true });
      cap(g, w + 0.05, d + 0.05, y1, y1 + 0.06, soot);
    }
  } else {
    const col = toCol(o.col || [0.045, 0.045, 0.047]);
    metal(col, 0, 0.12);
    g.x1 = seed;
    box(g, w, d, yb, y1, y1);
    if (lod < 2) {
      box(g, w + 0.04, d + 0.04, y1 - 0.12, y1 + 0.02, y1, { bot: true });
      if (fine) {
        for (const [i, j] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ])
          g.bx(i * w - 0.012, yb, j * d - 0.012, i * w + 0.012, y1 - 0.12, j * d + 0.012, { keepUV: true, skip: 'yY' });
        for (let y = y1 - 0.6; y > rmax; y -= 0.6) box(g, w + 0.008, d + 0.008, y, y + 0.02, y1, { bot: true });
      }
      if (!o.hood) {
        g.use(DM.void, [0.02, 0.02, 0.02], 1, 0);
        Q(
          g,
          [
            [-w * 0.6, y1 + 0.025, -d * 0.6],
            [w * 0.6, y1 + 0.025, -d * 0.6],
            [w * 0.6, y1 + 0.025, d * 0.6],
            [-w * 0.6, y1 + 0.025, d * 0.6],
          ],
          [0, 1, 0],
          y1,
        );
      }
    }
  }
  if (lod < 2 && o.hood) {
    metal([0.05, 0.05, 0.052], 0.2, 0.15);
    const hh = 0.17,
      yb2 = y1 + 0.04 + hh,
      e = 0.08;
    for (const [i, j] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ])
      g.bx(i * (w - 0.02) - 0.012, y1, j * (d - 0.02) - 0.012, i * (w - 0.02) + 0.012, yb2, j * (d - 0.02) + 0.012, {
        keepUV: true,
        skip: 'yY',
      });
    box(g, w + e, d + e, yb2 - 0.03, yb2, y1, { top: false, bot: true });
    const C4 = [
      [-w - e, yb2, d + e],
      [w + e, yb2, d + e],
      [w + e, yb2, -d - e],
      [-w - e, yb2, -d - e],
    ];
    if (style < 0.5)
      for (let i = 0; i < 4; i++) {
        const a = C4[i],
          b = C4[(i + 1) % 4],
          c = [0, yb2 + 0.13, 0];
        Q(g, [a, b, c], norm(cross(sub(b, a), sub(c, a))), y1, [
          [0, 0],
          [0.6, 0],
          [0.3, 0.4],
        ]);
      }
    else {
      const n = fine ? 8 : 4,
        A = (i) => {
          const t = (i / n) * Math.PI;
          return [-Math.cos(t) * (w + e), yb2 + Math.sin(t) * 0.12, Math.cos(t), Math.sin(t)];
        };
      for (let i = 0; i < n; i++) {
        const a = A(i),
          b = A(i + 1);
        Q(
          g,
          [
            [a[0], a[1], d + e],
            [b[0], b[1], d + e],
            [b[0], b[1], -d - e],
            [a[0], a[1], -d - e],
          ],
          norm([-(a[2] + b[2]), a[3] + b[3], 0]),
          y1,
          [
            [i * 0.1, 0],
            [i * 0.1 + 0.1, 0],
            [i * 0.1 + 0.1, 0.7],
            [i * 0.1, 0.7],
          ],
        );
      }
      for (const s of [-1, 1])
        Q(
          g,
          Array.from({ length: n + 1 }, (_, i) => [A(i)[0], A(i)[1], s * (d + e)]),
          [0, 0, s],
          y1,
        );
    }
  }
  if (lod < 2 && o.flash !== false && roofY) {
    metal(kind === 'metal' ? toCol(o.col || [0.045, 0.045, 0.047]) : [0.06, 0.06, 0.062], 0.15, 0.15);
    const cs = [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
      ],
      n = fine ? 6 : 3;
    const P = (i, j, e, dy) => {
      const a = i * (w + e),
        b = j * (d + e);
      return [a, ry(a, b) + dy, b];
    };
    for (let f = 0; f < 4; f++) {
      const A = cs[f],
        B = cs[(f + 1) % 4],
        N = [(A[0] + B[0]) / 2, 0, (A[1] + B[1]) / 2];
      const at = (t) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t)];
      const flat = Math.abs(ry(A[0] * w, A[1] * d) - ry(B[0] * w, B[1] * d)) < 0.05;
      for (let k = 0; k < n; k++) {
        const [i0, j0] = at(k / n),
          [i1, j1] = at((k + 1) / n);
        const a0 = P(i0, j0, 0.012, -0.15),
          a1 = P(i1, j1, 0.012, -0.15);
        let t0 = a0[1] + 0.15 + 0.22,
          t1 = a1[1] + 0.15 + 0.22;
        if (!flat && kind === 'brick') {
          const m = Math.ceil((Math.max(t0, t1) - crownY) / BH) * BH + crownY;
          t0 = t1 = m;
        }
        const u = k * 0.2;
        Q(g, [a0, a1, [a1[0], t1, a1[2]], [a0[0], t0, a0[2]]], N, y1, [
          [u, a0[1]],
          [u + 0.2, a1[1]],
          [u + 0.2, t1],
          [u, t0],
        ]);
        if (fine) {
          const c0 = P(i0, j0, 0.022, 0),
            c1 = P(i1, j1, 0.022, 0);
          Q(
            g,
            [
              [c0[0], t0 - 0.06, c0[2]],
              [c1[0], t1 - 0.06, c1[2]],
              [c1[0], t1, c1[2]],
              [c0[0], t0, c0[2]],
            ],
            N,
            y1,
          );
          Q(
            g,
            [
              [c0[0], t0, c0[2]],
              [c1[0], t1, c1[2]],
              [a1[0] - N[0] * 0.012, t1 + 0.01, a1[2] - N[2] * 0.012],
              [a0[0] - N[0] * 0.012, t0 + 0.01, a0[2] - N[2] * 0.012],
            ],
            [0, 1, 0],
            y1,
          );
        }
        const ap = [P(i0, j0, 0.14, 0.12), P(i1, j1, 0.14, 0.12), P(i1, j1, 0.012, 0.15), P(i0, j0, 0.012, 0.15)];
        let an = norm(cross(sub(ap[1], ap[0]), sub(ap[3], ap[0])));
        if (an[1] < 0) an = an.map((v) => -v);
        Q(
          g,
          ap,
          an,
          y1,
          ap.map((p) => [p[0], -p[2]]),
        );
        Q(g, [P(i0, j0, 0.14, -0.05), P(i1, j1, 0.14, -0.05), ap[1], ap[0]], N, y1, [
          [u, 0],
          [u + 0.2, 0],
          [u + 0.2, 0.1],
          [u, 0.1],
        ]);
      }
    }
  }
  g.pop();
  g.restore(st);
}

function cap(g, hx, hz, y0, y1, soot) {
  g.use(DM.concrete, [0.2, 0.195, 0.185], 1, 0);
  g.x2 = 0.1;
  const e = 0.02,
    X = hx + e,
    Z = hz + e,
    fx = hx * 0.55,
    fz = hz * 0.6,
    ym = y1 - 0.03;
  box(g, X, Z, y0, ym, y0 + 1.5, { top: false, bot: true });
  const O = [
      [-X, ym, Z],
      [X, ym, Z],
      [X, ym, -Z],
      [-X, ym, -Z],
    ],
    I = [
      [-fx, y1, fz],
      [fx, y1, fz],
      [fx, y1, -fz],
      [-fx, y1, -fz],
    ];
  g.use(DM.mortar, [0.12, 0.115, 0.11], 1, 0);
  g.x2 = soot;
  for (let i = 0; i < 4; i++) {
    const k = (i + 1) % 4,
      q = [O[i], O[k], I[k], I[i]];
    Q(
      g,
      q,
      norm(cross(sub(q[1], q[0]), sub(q[3], q[0]))),
      y1,
      q.map((p) => [p[0], -p[2]]),
    );
  }
  g.use(DM.void, [0.02, 0.02, 0.02], 1, 0);
  const N = [
    [0, 0, -1],
    [-1, 0, 0],
    [0, 0, 1],
    [1, 0, 0],
  ];
  for (let i = 0; i < 4; i++) {
    const k = (i + 1) % 4;
    Q(g, [I[i], I[k], [I[k][0], y1 - 0.04, I[k][2]], [I[i][0], y1 - 0.04, I[i][2]]], N[i], y1);
  }
  Q(
    g,
    I.map((p) => [p[0], y1 - 0.025, p[2]]),
    [0, 1, 0],
    y1,
  );
}
