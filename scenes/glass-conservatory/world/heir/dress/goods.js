import { X, add, sub, scale, madd, len, norm, mix3, MATS, makeRng } from '../../gen/kit.js';
import { noise, fbm, clamp, mix, ss } from '../../layout.js';
import { C, mk, woodCol, potShape, pot, trowel, stroke, write } from '../../gen/props-tools.js';
import * as G from '../../gen/props-geo.js';
const {
  Obj,
  TAU,
  cmix,
  ck,
  sc3,
  lathe,
  rod,
  tube,
  surf,
  sheet,
  spline,
  timber,
  blk,
  strap,
  plate,
  clod,
  dome,
  torus,
  fillet,
} = G;
const PI = Math.PI,
  H90 = PI / 2,
  sin = Math.sin,
  cos = Math.cos;

const SOFT = 'dressASoft';
MATS[SOFT] ??= [0.3, 0.25, 0.18];
const K = { cloth: 0, hessian: 1, straw: 2, paper: 3, canvas: 4, fibre: 6 };
const soft = (o, kind, col, rng, wear = 0, soil = 0, wet = 0) =>
  o.s(SOFT, col, [wear, soil, wet, K[kind] + 0.9 * rng()], 1, 0.2);
const WOODS = [
  [0.13, 0.085, 0.05],
  [0.11, 0.075, 0.048],
  [0.15, 0.105, 0.066],
  [0.1, 0.072, 0.052],
  [0.125, 0.1, 0.078],
];
const LOAM = [0.062, 0.044, 0.031];

function boards(o, rng, base, copt = {}, mat = 'wood', ex = [0.08, 0.06, 0.04]) {
  return (a, b, w, t, opt = {}) => {
    const col = ck(base || rng.pick(WOODS), rng.range(0.85, 1.15));
    const m = o.s(mat, col, [ex[0], ex[1], ex[2], rng()], 1, 0.35);
    let c = woodCol(rng, col, copt);
    if (mat === 'paint') {
      const sd = rng() * 40;
      c = (u, p, n, cc) => {
        const q = noise(p[0] * 4 + sd + p[1] * 3, p[2] * 4 + p[1] * 2, 3);
        sc3(
          cc,
          cmix(
            cmix(ck(col, 0.85 + 0.3 * q), LOAM, clamp(copt.dirt(p) * (0.6 + 0.8 * q), 0, 0.8)),
            C.damp,
            0.6 * ss(0.25, 0, p[1]),
          ),
        );
        cc[4] = clamp(cc[4] + copt.wear(p), 0, 1);
      };
    }
    return timber(m, a, b, w, t, { bev: Math.min(0.006, Math.min(w, t) * 0.2), worn: 0.004, ...opt, col: c });
  };
}
const iron = (o, rng) => o.s('iron', [0.06, 0.055, 0.05], [0.5, 0, 0.05, rng()], 1, 0.4);
const nail = (m, p, d, r = 0.006) => dome(m, p, d, r, r * 0.4, 6);

const logn = (rng, med, s = 0.5, lo = 0.4, hi = 2.6) => med * clamp(Math.exp(s * rng.gauss()), lo, hi);

function mound(o, rng, rx, rz, src, { cell, repose = 0.62, wet = 0.2, clods, cs, mask, rough = 1 }) {
  const nx = Math.ceil((2 * rx) / cell),
    nz = Math.ceil((2 * rz) / cell),
    W = nx + 1,
    A = new Float32Array(W * (nz + 1)),
    sd = rng() * 50;
  const X_ = (i) => -rx + i * cell,
    Z_ = (j) => -rz + j * cell;
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++)
      A[j * W + i] = Math.max(0, src(X_(i), Z_(j)) * (0.85 + 0.3 * fbm(X_(i) * 5 + sd, Z_(j) * 5, 3, 2)));
  const lim = repose * cell;
  for (let it = 0; it < 14; it++)
    for (let j = 1; j < nz; j++)
      for (let i = 1; i < nx; i++) {
        const k = j * W + i;
        for (const q of [k + 1, k - 1, k + W, k - W]) {
          const d = A[k] - A[q] - lim;
          if (d > 0) {
            A[k] -= d * 0.22;
            A[q] += d * 0.22;
          }
        }
      }
  const H = (x, z) => {
    const fx = clamp((x + rx) / cell, 0, nx - 0.001),
      fz = clamp((z + rz) / cell, 0, nz - 0.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * W + i;
    return mix(mix(A[k], A[k + 1], u), mix(A[k + W], A[k + W + 1], u), v);
  };
  const m = o.s('soil', LOAM, [0, 0.02, wet, rng()], 1, 0);
  const fine = (x, z) => (noise(x * 26 + sd, z * 26, 5) - 0.5) * 0.8 + (noise(x * 11, z * 11 + sd, 6) - 0.5) * 1.1;
  surf(
    m,
    nx,
    nz,
    (u, v, i, j) => {
      const x = X_(i),
        z = Z_(j),
        h = A[j * W + i];
      let px = x,
        pz = z;
      if (mask) [px, pz] = mask(x, z);
      return [px, h > 0.002 ? h + fine(x, z) * Math.min(0.03, h * 0.6) * rough : -0.004, pz, x, z];
    },
    {
      up: [0, 1, 0],
      ck: 2,
      cavAO: 0.4,
      skip: (i, j) => {
        const k = j * W + i;
        return A[k] + A[k + 1] + A[k + W] + A[k + W + 1] < 0.004;
      },
      col: (u, v, p, c, i, j) => {
        const n = noise(p[0] * 12 + sd, p[2] * 12, 8);
        sc3(c, LOAM, (0.8 + 0.5 * n) * (0.9 + 0.3 * ss(0, 0.15, A[j * W + i])));
        c[6] = wet * (0.6 + 0.8 * n);
      },
    },
  );
  for (let i = 0, t = 0; i < clods && t < clods * 6; t++) {
    const x = rng.range(-rx, rx),
      z = rng.range(-rz, rz),
      h = H(x, z);
    if (h < 0.006) continue;
    i++;
    const r = logn(rng, cs, 0.55) * (1.25 - 0.5 * ss(0, 0.2, h));
    m.col = ck(LOAM, rng.range(0.8, 1.5));
    clod(m, [x, h - r * 0.1, z], r, t + sd, rng.range(0.5, 0.8), r > 0.018 ? 6 : 5);
  }
  return H;
}

function riddle(rng, left = 14, R = 0.22, H = 0.09) {
  return mk((o) => {
    const col = [0.17, 0.125, 0.08],
      sd = rng() * 20,
      t = 0.009;
    const m = o.s('wood', col, [0.2, 0, 0.05, rng()], 1, 0.3);
    const wc = (r, y, a, i, c) => {
      const q = noise(a * 3 + sd, y * 20, 3);
      sc3(c, cmix(ck(col, 0.8 + 0.35 * q), LOAM, (i > 5 ? 0.45 : 0.1) + 0.3 * ss(0.04, 0, y)));
    };
    const v0 = m.n;
    lathe(
      m,
      [
        [R - t, 0],
        [R, 0],
        [R + 0.002, H * 0.5],
        [R, H],
        [R - t, H],
        [R - t, H * 0.5],
        [R - t, 0.001],
      ],
      40,
      { col: wc, crease: 0.5, uvr: R, bump: (a) => 0.004 * cos(2 * a + sd) },
    );
    lathe(
      m,
      [
        [R - 0.002, 0.004],
        [R + 0.008, 0.004],
        [R + 0.009, 0.03],
        [R - 0.002, 0.034],
      ],
      40,
      { col: wc, crease: 0.5, uvr: R },
    );
    lathe(
      m,
      [
        [R - 0.002, H * 0.5],
        [R + 0.006, H * 0.5],
        [R + 0.006, H],
        [R - 0.002, H],
      ],
      6,
      { a0: sd % 3, a1: (sd % 3) + 0.5, col: wc },
    );
    for (let i = v0; i < m.n; i++) {
      const q = i * 20 + 6,
        u = m.d[q];
      m.d[q] = m.d[q + 1];
      m.d[q + 1] = u;
    }
    const bm = o.s('brass', C.brass, [0.3, 0, 0, 0.4]);
    for (let i = 0; i < 4; i++) {
      const a = (sd % 3) + 0.08 + i * 0.11,
        d = [cos(a), 0, -sin(a)];
      nail(bm, [d[0] * (R + 0.006), H * (0.65 + 0.2 * (i % 2)), d[2] * (R + 0.006)], d, 0.006);
    }
    const w = o.s('metal', [0.16, 0.13, 0.11], [0.6, 0, 0, 0.3], 1, 0),
      n = 16,
      p = (2 * R) / n;
    for (let i = 1; i < n; i++) {
      const s = -R + i * p,
        l = Math.sqrt(R * R - s * s) - 0.004;
      for (const k of [0, 1]) {
        const pts = [0, 0.5, 1].map((u) => {
          const q = mix(-l, l, u),
            y = 0.022 - 0.012 * (1 - (q * q + s * s) / (R * R)) + k * 0.003;
          return k ? [s, y, q] : [q, y, s];
        });
        tube(w, pts, 0.0022, 3);
      }
    }
    const sm = o.s('soil', [0.09, 0.07, 0.055], [0, 0, 0.1, rng()], 1, 0);
    for (let i = 0; i < left; i++) {
      const [x, z] = rng.inDisc(),
        r = logn(rng, 0.016, 0.4);
      sm.col = rng() < 0.35 ? ck([0.16, 0.14, 0.12], rng.range(0.7, 1.2)) : ck(LOAM, 1.3);
      clod(sm, [x * R * 0.6 + 0.04, 0.02 + r * 0.3, z * R * 0.6], r, i * 3.1, 0.7, 6);
    }
    const fm = soft(o, 'fibre', [0.16, 0.12, 0.08], rng);
    for (let i = 0; i < 5; i++) {
      const [x, z] = rng.inDisc(),
        a = rng() * 6;
      tube(
        fm,
        [0, 1, 2, 3].map((k) => [
          x * 0.12 + cos(a + k * 0.4) * k * 0.03,
          0.025 + 0.006 * sin(k * 2),
          z * 0.12 + sin(a + k * 0.4) * k * 0.03,
        ]),
        0.003,
        3,
      );
    }
  });
}

function spade(rng, L = 0.9) {
  return mk((o) => {
    const st = o.s('metal', [0.2, 0.2, 0.2], [0.4, 0, 0.1, rng()], 1, 0.3),
      bw = 0.095,
      bh = 0.28;
    sheet(
      st,
      6,
      6,
      (u, v) => {
        const s = u * 2 - 1;
        return [s * bw * mix(0.92, 1, v), v * bh + 0.01 * s * s * (1 - v), 0.018 * s * s - 0.01 * v];
      },
      0.005,
      {
        up: [0, 0, 1],
        su: 0.19,
        sv: 0.28,
        col: (u, v, p, c) => {
          const q = noise(u * 6, v * 6, 3);
          sc3(
            c,
            cmix(
              cmix([0.32, 0.32, 0.31], [0.1, 0.08, 0.065], ss(0.1, 0.5, v + (q - 0.5) * 0.4)),
              LOAM,
              0.5 * ss(0.5, 0.8, q) * ss(0.2, 0.6, v),
            ),
          );
          c[4] = 0.2 + 0.6 * v;
        },
      },
    );
    rod(st, [-bw, bh, 0.0], [bw, bh, 0.0], 0.008, 6);
    rod(
      st,
      [0, bh - 0.08, -0.004],
      [0, bh + 0.2, -0.004],
      [
        [0.012, 0],
        [0.024, 0.08],
        [0.021, 0.28],
      ],
      8,
    );
    const ash = [0.17, 0.115, 0.07],
      w = o.s('wood', ash, [0.4, 0, 0, rng()], 1, 0.2);
    rod(
      w,
      [0, bh + 0.18, -0.004],
      [0, L - 0.14, -0.004],
      [
        [0.019, 0],
        [0.018, 0.3],
        [0.017, L - 0.14 - bh - 0.18],
      ],
      10,
      {
        uvr: 0.018,
        col: (r, y, a, i, c) => sc3(c, cmix(LOAM, ash, ss(-0.05, 0.2, y)), 0.9 + 0.2 * noise(a * 2, y * 8)),
      },
    );
    for (const s of [-1, 1])
      tube(
        w,
        spline(
          [
            [0, L - 0.16, -0.004],
            [s * 0.03, L - 0.1, -0.004],
            [s * 0.055, L - 0.05, -0.004],
            [s * 0.058, L, -0.004],
          ],
          0.02,
        ),
        0.013,
        6,
        { flat: 0.7, hint: [1, 0, 0] },
      );
    rod(
      w,
      [-0.07, L, -0.004],
      [0.07, L, -0.004],
      [
        [0, 0],
        [0.014, 0.004],
        [0.016, 0.07],
        [0.014, 0.136],
        [0, 0.14],
      ],
      8,
      { uvr: 0.015 },
    );
  });
}

function crock(rng, s = 0.05) {
  return mk((o) => {
    const col = ck(
      rng.pick([
        [0.22, 0.095, 0.052],
        [0.19, 0.09, 0.055],
        [0.25, 0.115, 0.065],
        [0.17, 0.08, 0.05],
      ]),
      rng.range(0.85, 1.1),
    );
    const m = o.s('clay', col, [0.1, 0.05, 0, rng()], 1, 0.2),
      n = rng.int(4, 6),
      Rc = rng.range(0.12, 0.25),
      el = rng.range(0.6, 1);
    const out = Array.from({ length: n }, (_, i) => {
      const a = ((i + rng.range(-0.3, 0.3)) / n) * TAU,
        r = s * rng.range(0.65, 1.15);
      return [cos(a) * r, sin(a) * r * el];
    });
    const f = o.R(0, 0.006, 0, 0, -H90);
    plate(f.get('clay'), out, 0.009, 0.002, {
      z: (x, y) => (x * x) / (2 * Rc),
      col: (x, y, z, c) => sc3(c, Math.abs(z) < 0.004 ? [0.3, 0.15, 0.09] : z < 0 ? cmix(col, LOAM, 0.3) : col),
    });
  });
}

const POSES = /*POSES*/ {
  riddle: [-0.18, 0.6455, 0, -0.0568, 0.4685, 0.105, 0.8754],
  spade: [0.1601, 0.52, -0.0598, -0.3978, 0.8216, -0.1781, 0.3675],
  trowel: [-0.0182, 0.2641, 0.004, -0.1132, 0.2796, -0.3421, 0.8899],
  c0: [-0.5768, -0.0022, 1.0726, -0.003, 0.8824, 0.0132, 0.4703],
  c1: [-0.5774, -0.0027, 1.0048, 0.0091, 0.3465, 0.0198, 0.9378],
  c2: [-0.5508, -0.0018, 0.9313, -0.0035, 0.2593, 0.0134, 0.9657],
  c3: [-0.6049, 0.0028, 1.0542, -0.0747, 0.2202, 0.1239, 0.9647],
  c4: [-0.5645, 0.007, 0.9557, -0.2043, 0.297, -0.1348, 0.923],
  c5: [-0.5978, 0.009, 1.0411, -0.2045, 0.9728, 0.0049, -0.1091],
  c6: [-0.5809, 0.0119, 1.0342, 0.0199, -0.6451, -0.151, 0.7487],
  c7: [-0.5789, 0.0081, 0.9743, -0.1676, 0.9759, -0.0235, -0.1374],
  c8: [-0.538, 0.0046, 0.9219, -0.066, 0.8266, -0.1143, 0.5471],
  c9: [-0.4683, -0.0027, 0.9811, -0.004, -0.2581, 0.0214, 0.9659],
  c10: [-0.5529, 0.008, 1.0379, 0.2358, 0.9157, 0.1551, -0.2859],
  c11: [-0.585, 0.0101, 0.9617, -0.0146, -0.567, 0.3739, 0.7338],
  c12: [-0.547, 0.0113, 0.9721, 0.1239, 0.9783, -0.0402, -0.1612],
  c13: [-0.5148, 0.0089, 0.925, 0.0302, 0.0134, -0.2027, 0.9787],
}; /*END*/
let hook = null;
function loose(o, name, it, s = 1, ctx) {
  if (hook) return o.add(it, hook(name, it, s, ctx, o));
  const [x, y, z, a, b, c, w] = POSES[name];
  o.add(it, [
    s * (1 - 2 * (b * b + c * c)),
    s * 2 * (a * b - c * w),
    s * 2 * (a * c + b * w),
    x,
    s * 2 * (a * b + c * w),
    s * (1 - 2 * (a * a + c * c)),
    s * 2 * (b * c - a * w),
    y,
    s * 2 * (a * c - b * w),
    s * 2 * (b * c + a * w),
    s * (1 - 2 * (a * a + b * b)),
    z,
  ]);
}

function halfPot(rng, R = 0.19, fill = 0.5) {
  return mk((o) => {
    const S = potShape(R, R * 1.7, { kind: 'roll' });
    pot(o, S, rng, { q: 0.9, seg: 32, rows: 8, soil: fill, chips: 1, age: 0.8, wet: 0.2 });
    const y = S.H * fill,
      r = S.inner(y) - 0.01;
    const H = mound(
      o.T(0, y, 0),
      rng,
      r,
      r,
      (x, z) => (Math.hypot(x, z) > r ? 0 : 0.03 + 0.07 * ss(-r, r, -x + z * 0.4)),
      {
        cell: r / 7,
        clods: 16,
        cs: 0.011,
        mask: (x, z) => {
          const d = Math.hypot(x, z);
          return d > r ? [(x / d) * r, (z / d) * r] : [x, z];
        },
      },
    );
    loose(o, 'trowel', trowel(rng, { scoop: true }), 1.1, { S, y, r, H });
  });
}

function longCan(rng, { paint, reach, rose = true, s }) {
  return mk((o0) => {
    const o = o0.at(X.scale(s)),
      RX = 0.15,
      RZ = 0.115,
      H = 0.27,
      sd = rng() * 30,
      rust = [0.07, 0.04, 0.025];
    const pc = (p, c) => {
      const q = fbm(p[0] * 7 + sd + p[2] * 5, p[1] * 7, 12, 2),
        low = ss(0.06, 0.0, p[1] + (q - 0.5) * 0.04);
      sc3(c, cmix(ck(paint, 0.85 + 0.3 * q), rust, 0.6 * low));
      c[4] = 0.12 + 0.5 * low;
      c[6] = 0.5 * ss(0.15, 0.03, p[1]);
    };
    const m = o.s('iron', paint, [0.1, 0, 0, rng()], 1, 0.15),
      rr = (y) => RZ * (1 - (0.07 * y) / H),
      bo = { sx: RX / RZ, sz: 1, crease: 0.55, uvr: 0.13 };
    const pr = [
      [0, 0.01],
      [RZ - 0.008, 0.01],
      [RZ - 0.004, 0, 1],
      [RZ + 0.005, 0, 1],
      [RZ + 0.006, 0.016],
      [rr(0.02), 0.02],
    ];
    for (const y of [0.07, 0.2])
      pr.push([rr(y - 0.03), y - 0.03], [rr(y - 0.01), y - 0.01], [rr(y) + 0.005, y], [rr(y + 0.01), y + 0.01]);
    const rt = rr(H);
    pr.push([rt, H - 0.01], [rt + 0.006, H - 0.004], [rt + 0.005, H + 0.004], [rt, H + 0.007]);
    const inn = pr.length;
    pr.push([rt - 0.005, H], [rr(0.18) - 0.005, 0.18]);
    const da = rng() * 6;
    lathe(m, pr, 28, {
      ...bo,
      bump: (a, r, y) => -0.008 * Math.exp(-((sin((a - da) / 2) * 2) ** 2) / 0.08 - (y - 0.13) ** 2 / 0.002),
      col: (r, y, a, i, c) => {
        if (i >= inn) {
          sc3(c, rust);
          c[3] = 0.5;
        } else pc([cos(a) * r, y, sin(a) * r], c);
      },
    });
    lathe(
      o.s('glossy', [0.02, 0.03, 0.03], [0, 0, 1, 0.2], 0.6, 0),
      [
        [rr(0.19) - 0.003, 0.19],
        [0, 0.19],
      ],
      20,
      bo,
    );
    const im = o.get('iron'),
      tc = (t, k, p, n, c) => pc(p, c);
    const hood = (u, v) => {
      const a = mix(-1.55, 1.55, u);
      return [
        mix(-0.01, (((rt - 0.003) * RX) / RZ) * cos(a), v),
        H + 0.022 * cos(a) * (1 - v * v),
        sin(a) * (rt - 0.003),
      ];
    };
    sheet(im, 12, 3, hood, 0.003, { up: [0, 1, 0], su: 0.3, sv: 0.1, col: (u, v, p, c) => pc(p, c) });
    const s0 = [0.11, 0.05, 0],
      s1 = [0.11 + reach, 0.05 + reach * 0.62, 0],
      d = norm(sub(s1, s0)),
      L = len(sub(s1, s0)),
      sr = (t) => mix(0.034, 0.014, Math.pow(t / L, 0.5));
    rod(
      im,
      s0,
      s1,
      [
        [0.045, 0],
        [0.042, 0.035],
        [sr(0.08) + 0.003, 0.075],
        ...[0.15, 0.3, 0.5, 0.75, 1].map((f) => [sr(f * L), f * L]),
      ],
      12,
      { col: (r, y, a, i, c) => pc([y, 0.08 + y * 0.5, a * 0.03], c) },
    );
    const hp = spline(
      [
        [-RX + 0.006, 0.08, 0],
        [-RX - 0.05, 0.085, 0],
        [-RX - 0.085, 0.13, 0],
        [-RX - 0.085, 0.21, 0],
        [-RX - 0.05, 0.3, 0],
        [-0.12, 0.38, 0],
        [-0.04, 0.41, 0],
        [0.04, 0.39, 0],
        [0.085, 0.33, 0],
        [0.09, H + 0.01, 0],
      ],
      0.02,
    );
    strap(im, hp, 0.032, 0.009, [0, 0, 1], {
      col: (t, k, p, n, c) => {
        pc(p, c);
        const h = Math.exp(-((t - 0.7) ** 2) / 0.008);
        for (let i = 0; i < 3; i++) c[i] += 0.05 * h;
      },
    });
    strap(
      im,
      [
        [-RX + 0.01, 0.23, 0],
        [-RX - 0.08, 0.235, 0],
      ],
      0.024,
      0.006,
      [0, 0, 1],
      { col: tc },
    );
    const sp = madd(s0, d, L * 0.5);
    rod(im, [RX - 0.015, H - 0.015, 0], sp, 0.006, 6, { open: true });
    rod(
      im,
      madd(sp, d, -0.015),
      s1,
      [
        [sr(L * 0.5), 0],
        [sr(L * 0.5) + 0.004, 0.004],
        [sr(L * 0.5) + 0.003, 0.026],
        [sr(L * 0.5), 0.03],
      ],
      12,
    );
    const fr = o.at(X.alignY(d, madd(s1, d, -0.015))),
      gold = [0.55, 0.36, 0.12],
      bm = fr.s('brass', gold, [0.6, 0, 0, rng()], 1, 0.2);
    const bc = (r, y, a, i, c) =>
      sc3(c, cmix(gold, [0.2, 0.16, 0.08], 0.4 * ss(0.4, 0.7, noise(cos(a) + sd, sin(a) + y * 25, 8))));
    if (rose) {
      lathe(
        bm,
        [
          [0.014, 0],
          [0.02, 0.004],
          [0.02, 0.025],
          [0.018, 0.03],
          [0.03, 0.05],
          [0.055, 0.085],
          [0.06, 0.088],
          [0.06, 0.096],
          [0.04, 0.104],
          [0, 0.11],
        ],
        20,
        { col: bc, crease: 0.6 },
      );
      lathe(
        fr.s('matte', [0.12, 0.08, 0.03], [0, 0, 0, 0.5], 0.7, 0),
        [
          [0.045, 0.1035],
          [0.03, 0.1075],
          [0, 0.1115],
        ],
        16,
        { col: (r, y, a, i, c) => sc3(c, gold, (Math.round((a / TAU) * 16) + i) % 2 ? 0.25 : 0.6) },
      );
    } else
      lathe(
        bm,
        [
          [0.014, 0],
          [0.019, 0.004],
          [0.019, 0.03],
          [0.015, 0.034],
          [0.011, 0.034],
          [0.011, 0.02],
        ],
        12,
        { col: bc },
      );
  });
}

function hat(rng, R = 0.2) {
  return mk((o) => {
    const col = [0.22, 0.165, 0.095],
      sd = rng() * 9,
      m = soft(o, 'straw', col, rng, 0.2, 0, 0),
      cr = 0.095;
    const out = [
      [0, 0.105],
      [cr * 0.7, 0.1],
      [cr - 0.008, 0.07],
      [cr - 0.006, 0.0],
      [cr + 0.03, -0.001],
      [R * 0.8, -0.007],
      [R, -0.015],
      [R + 0.004, -0.012],
      [R, -0.008],
      [R * 0.8, 0.0],
      [cr + 0.03, 0.006],
      [cr + 0.006, 0.012],
      [cr + 0.004, 0.04],
      [cr, 0.075],
      [cr * 0.85, 0.1],
      [cr * 0.5, 0.112],
      [0, 0.112],
    ];
    lathe(m, out, 36, {
      sx: 1.12,
      crease: 0.3,
      uvr: 0.15,
      dy: (a, r) =>
        r > cr
          ? (r - cr) *
            (0.25 * sin(a * 2 + sd) +
              0.15 * sin(a * 3 + 1) +
              0.2 * (noise(cos(a) * 2 + sd, sin(a) * 2, 3) - 0.5) -
              0.12)
          : 0,
      col: (r, y, a, i, c) => {
        const q = noise(a * 3 + sd, r * 30, 4);
        sc3(
          c,
          cmix(
            ck(col, 0.75 + 0.5 * q),
            [0.12, 0.085, 0.05],
            0.45 * ss(0.05, 0.01, y) * ss(cr + 0.05, cr, r) + 0.3 * ss(R * 0.8, R, r) * q + (i < 4 ? 0.3 : 0),
          ),
        );
        if (i < 4) c[3] = 0.7;
      },
    });
    lathe(
      soft(o, 'cloth', [0.05, 0.04, 0.035], rng, 0.3),
      [
        [cr + 0.009, 0.012],
        [cr + 0.008, 0.03],
        [cr + 0.005, 0.045],
      ],
      36,
      { sx: 1.12, uvr: 0.1 },
    );
  });
}

function seedTray(rng, W = 0.36, D = 0.26, H = 0.075) {
  return mk((o) => {
    const t = 0.013,
      B = boards(
        o,
        rng,
        [0.15, 0.11, 0.075],
        { grey: 0.35, dirt: (p, n) => 0.5 * ss(0.05, 0, p[1]) },
        'wood',
        [0.1, 0.1, 0.2],
      );
    for (const s of [-1, 1]) {
      B([-W / 2, H / 2, s * (D / 2 - t / 2)], [W / 2, H / 2, s * (D / 2 - t / 2)], t, H, { n: 2, bev: 0.003 });
      B([s * (W / 2 - t / 2), H / 2, -D / 2 + t], [s * (W / 2 - t / 2), H / 2, D / 2 - t], t, H, { n: 1, bev: 0.003 });
    }
    B([-W / 2 + t, 0.006, 0], [W / 2 - t, 0.006, 0], D - 2 * t, 0.01, { n: 1, bev: 0 });
    const im = iron(o, rng);
    for (const s of [-1, 1])
      for (const y of [0.025, 0.052]) nail(im, [s * (W / 2 - 0.008), y, D / 2], [0, 0, 1], 0.004);
    const iw = W / 2 - t,
      id = D / 2 - t,
      rows = 4,
      sd = rng() * 9,
      y = H - 0.016;
    const sh = (x, z) => {
      const r = ((z + id) / (2 * id)) * rows;
      return (
        y -
        (x > 0.02 ? 0.012 * Math.exp(-(((r % 1) - 0.5) ** 2) / 0.02) : 0) +
        0.006 * (noise(x * 30 + sd, z * 30, 1) - 0.5)
      );
    };
    surf(
      o.s('soil', LOAM, [0, 0, 0.4, rng()], 1, 0),
      16,
      20,
      (u, v) => {
        const x = mix(-iw, iw, u),
          z = mix(-id, id, v);
        return [x, sh(x, z), z, x, z];
      },
      {
        up: [0, 1, 0],
        cavAO: 0.6,
        col: (u, v, p, c) => {
          sc3(c, LOAM, 0.9 + 0.4 * noise(p[0] * 25, p[2] * 25));
          if (u === 0 || v === 0 || u === 1 || v === 1) c[3] = 0.7;
        },
      },
    );
    const sm = o.s('matte', [0.3, 0.22, 0.12], [0, 0, 0, 0.3], 1, 0);
    for (let r = 0; r < rows; r++)
      for (let i = 0; i < 8; i++) {
        const x = mix(0.04, iw - 0.02, i / 7),
          z = -id + ((r + 0.5) / rows) * 2 * id;
        clod(sm, [x, sh(x, z), z], 0.004, i + r, 0.7, 4);
      }
    const tone = ck([0.5, 0.46, 0.38], rng.range(0.85, 1.05)),
      L = o.R(iw - 0.06, y - 0.01, id - 0.04, rng.range(-0.3, 0.3), -0.2, rng.range(-0.1, 0.1));
    plate(
      L.s('paint', tone, [0.2, 0, 0, rng()]),
      fillet(
        [
          [0, -0.02, 0.002],
          [0.016, 0.03],
          [0.016, 0.13],
          [-0.016, 0.13],
          [-0.016, 0.03],
        ],
        0.005,
        1,
      ),
      0.004,
      0.001,
      { col: (x, yy, z, c) => sc3(c, cmix(LOAM, tone, ss(0, 0.05, yy))) },
    );
    write(L.R(0, 0, 0, 0, 0, H90), rng, 0.08, 0.045, -0.004, 0.011, {
      z: 0.002,
      col: [0.06, 0.06, 0.06],
      bg: tone,
      w: 0.22,
      k: 2,
    });
  });
}
export {
  SOFT,
  soft,
  WOODS,
  LOAM,
  boards,
  iron,
  nail,
  logn,
  mound,
  riddle,
  spade,
  crock,
  halfPot,
  longCan,
  hat,
  seedTray,
};
