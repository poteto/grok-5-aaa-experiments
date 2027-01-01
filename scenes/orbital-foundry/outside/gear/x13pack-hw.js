import {
  Hw,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  dist,
  mix,
  clamp,
  smooth,
  TAU,
  X,
  Y,
  Z,
  rrect,
  fillet,
  offset2,
  xf2,
  spline,
  noise,
} from './x13pack-kit.js';
import { ARMS } from './x13pack-arms.js';
import { backpack } from './pack.js';
import { carry } from './carry.js';
import { buildDense, slice, denseKeeps } from './dense.js';
const WHO = { 5: 'A', 8: 'B', 3: 'C' };
const STATS = (globalThis.__x13packHw ||= []);
const segD = (p, a, b) => {
  const d = sub(b, a),
    q = sub(p, a),
    t = clamp(dot(q, d) / (dot(d, d) || 1));
  return len(madd(q, d, -t));
};
/*                                                                                             */
function clearance(key) {
  const L = ARMS[key] || [],
    S = [];
  for (let i = 0; i < L.length; i += 6) {
    const e = L.slice(i, i + 3).map((v) => v / 100),
      w = L.slice(i + 3, i + 6).map((v) => v / 100);
    S.push([e, w, madd(w, norm(sub(w, e)), 0.14)]);
  }
  return (p, r = 0.02) => {
    let g = 1;
    for (const [e, w, t] of S) g = Math.min(g, segD(p, e, w) - 0.08 - r, segD(p, w, t) - 0.075 - r);
    return g;
  };
}

function packHw(k, B, C) {
  const front = (x, y) => {
    const [, , d, c] = B.at(y);
    return B.push([x, y, c + d / 2], 0);
  };
  const back = (x, y) => {
    const [, , d, c] = B.at(y);
    return B.push([x, y, c - d / 2], 0);
  };
  const side = (s, z, y) => {
    const [, w] = B.at(y);
    return B.push([(s * w) / 2, y, z], 0);
  };
  const nrm = (f, a, b, out) => {
    const e = 0.006;
    let n = norm(cross(sub(f(a + e, b), f(a - e, b)), sub(f(a, b + e), f(a, b - e))));
    return dot(n, out) < 0 ? mul(n, -1) : n;
  };
  const onF = (x, y, fn, up = Y) => k.on3(front(x, y), nrm(front, x, y, Z), up, fn);
  const onB = (x, y, fn, up = Y) => k.on3(back(x, y), nrm(back, x, y, [0, 0, -1]), up, fn);
  const onS = (s, z, y, fn, up = Y) => {
    const f = (a, b) => side(s, a, b);
    k.on3(f(z, y), nrm(f, z, y, [s, 0, 0]), up, fn);
  };
  const sheet = (f, out, a0, a1, b0, b1, t, o = {}) =>
    k.pad(
      o.m || 'cover',
      (u, v) => {
        const a = mix(a0, a1, u),
          b = mix(b0, b1, v);
        return [f(a, b), nrm(f, a, b, out)];
      },
      Math.abs(a1 - a0),
      Math.abs(b1 - b0),
      t,
      { away: [0, (b0 + b1) / 2, -0.11], ...o },
    );
  if (C.sees(Y)) {
    const zc = (x) => -0.108 + (x + 0.22) * 0.075;
    k.pad(
      'cover',
      (u, v) => {
        const x = mix(-0.165, 0.095, u);
        return [[x, 0.4, zc(x) - 0.06 * v], Y];
      },
      0.26,
      0.06,
      0.0045,
      {
        sign: 1,
        e: 0.003,
        rc: 0.006,
        step: 0.014,
        groove: 0,
        lift: (u, v) => (1 - smooth(0, 1, v)) * smooth(0, 0.25, u) * (0.8 + 0.3 * noise(u * 7, 1, 2)),
      },
    );
    k.on3([0.078, 0.4, -0.083], Y, [-1, 0, 0.45], () => k.pull(0.045, { lift: 0.008 }));
  }
  if (C.sees(Z)) {
    sheet(front, Z, -0.245, 0.2, 0.128, 0.162, 0.009, {
      m: 'cover',
      lift: (u, v) => (1 - 0.8 * v) * (0.7 + 0.4 * u + 0.25 * noise(u * 9, 2, 3)),
      e: 0.004,
      rc: 0.005,
      step: 0.015,
      groove: 0,
    });
    for (let i = 0; i < 10; i++) {
      const x = 0.13 + i * 0.0065;
      onF(x, 0.124 + (i % 2) * 0.002, () => k.box('mid', [0, 0, 0.001], [0.0035, 0.006, 0.005], 0.0008));
    }
    onF(0.2, 0.125, () => k.pull(0.06, { ang: 200, lift: 0.014, w: 0.022 }));
    sheet(front, Z, 0.132, 0.222, 0.168, 0.238, 0.007, {
      m: 'cloth',
      lift: (u, v) => 0.5 + (1 - v) * (1.2 + 0.8 * u),
      e: 0.004,
      rc: 0.014,
      step: 0.01,
    });
    onF(0.19, 0.184, () => k.snap(0, 0, 0.012, 0.0075));
    onF(-0.16, 0.31, () => {
      k.rev(
        'cloth',
        [
          [0.02, -0.004],
          [0.018, 0.003],
          [0.013, 0.005],
          [0.01, 0.004],
        ],
        28,
        { crease: 1 },
      );
      k.port(0, 0, 0.002, 0.008, 'steel', 0.005);
    });
  }
  for (const s of [-1, 1]) {
    if (!C.sees([s, 0, 0])) continue;
    const w = B.at(0.2)[1];
    k.on3(
      [s * (w / 2 + 0.001), 0.2, -0.105],
      [s, 0.06, 0],
      Y,
      () => {
        k.rev(
          'dark',
          [
            [0.035, 0.004],
            [0.035, 0.01],
            [0.033, 0.0115],
            [0.029, 0.0115],
            [0.027, 0.009],
            [0.027, 0.005],
          ],
          48,
        );
        k.ring('grey', 0.014, 0.018, 0.005, 0.009, 32);
      },
      0.01,
    );
    for (const y of [0.06, -0.12, -0.3])
      k.on3(
        [s * 0.277, y, -0.15],
        [s, 0, 0],
        Y,
        () => {
          for (const e of [-1, 1]) k.box('dark', [e * 0.017, 0, 0.004], [0.006, 0.024, 0.007], 0.0015);
          k.rod('mid', [-0.02, 0.004, 0.008], [0.02, 0.004, 0.008], 0.004, 14);
          k.wallX(
            'mid',
            fillet(
              [
                [-0.014, 0.004],
                [0.008, 0.006],
                [0.008, 0.013],
                [-0.012, 0.012],
              ],
              0.002,
              2,
              true,
            ),
            -0.009,
            0.009,
            0.0012,
          );
        },
        0.012,
        0.5,
      );
    onS(s, -0.06, 0.112, () => k.pull(0.045, { ang: 180 + s * 20, lift: 0.01 }));
  }
  if (C.sees([0, 0, -1])) {
    for (const s of [-1, 1]) {
      sheet(back, [0, 0, -1], s * 0.138, s * 0.166, -0.225, 0.33, 0.008, {
        lift: (u) => 0.3 + 0.7 * u,
        e: 0.004,
        rc: 0.004,
        step: 0.02,
        groove: 0,
      });
      onB(s * 0.168, 0.25, () => k.pull(0.05, { ang: 180 }));
      onB(s * 0.172, 0.1, () => k.port(0, 0, 0.002, 0.007, 'steel', 0.005));
    }
    sheet(back, [0, 0, -1], -0.24, 0.24, -0.245, -0.222, 0.008, {
      lift: (u, v) => 1 - 0.7 * v,
      e: 0.004,
      rc: 0.004,
      step: 0.02,
      groove: 0,
    });
  }
}

function thruster(k, p, n, r = 0.011, up = Y) {
  k.on3(
    p,
    n,
    Math.abs(n[1]) > 0.9 ? Z : up,
    () => {
      const R = r * 1.12;
      k.rev(
        'shell',
        [
          [R * 1.65, -0.006],
          [R * 1.6, 0.003],
          [R * 1.42, 0.006],
          [R * 1.15, 0.006],
          [R * 1.08, 0.005],
        ],
        28,
        { crease: 0.8 },
      );
      k.rev(
        'dark',
        [
          [R * 1.12, 0.004],
          [R * 1.1, 0.0068],
          [R, 0.0072],
          [R * 0.9, 0.0065],
        ],
        28,
        { crease: 0.8 },
      );
      k.rev(
        'hole',
        [
          [R * 0.95, 0.0066],
          [R * 0.6, 0.0048],
          [R * 0.3, 0.0045],
          [0, 0.0045],
        ],
        20,
      );
    },
    0.008,
    0.7,
  );
}
function saferHw(k, C) {
  const W = 0.62,
    yb = -0.4,
    B = 0.16,
    D = 0.225,
    bz = -0.11,
    top = 0.04,
    tw = 0.036,
    td = 0.075,
    tz = bz + 0.065;
  for (const s of [-1, 1]) {
    const x = s * (0.275 + tw / 2 - 0.004),
      xo = x + (s * tw) / 2 + 0.002,
      N = [s, 0, 0];
    const hx = x + s * 0.002,
      hy = top - 0.005,
      hz = tz + 0.012;
    if (C.sees(Z)) {
      thruster(k, [hx, hy, hz + (td + 0.03) / 2], Z, 0.009);
    }
    if (C.sees(Y)) {
      thruster(k, [hx, top + 0.03, hz], Y, 0.008);
      thruster(k, [hx, top + 0.03, hz + 0.032], Y, 0.005);
    }
    if (C.sees(N)) {
      thruster(k, [x + s * (tw / 2 + 0.008), hy, tz + 0.02], N, 0.008);
      thruster(k, [x + s * (tw / 2 + 0.008), hy, tz - 0.014], N, 0.0055);
      thruster(k, [xo, yb + 0.08, tz], N, 0.008);
      const L = (z) => -s * (z - tz);
      k.on3([xo, -0.075, tz], N, Y, () => {
        k.rev(
          'shell',
          [
            [0.028, -0.006],
            [0.028, 0.003],
            [0.025, 0.006],
            [0, 0.006],
          ],
          36,
          { crease: 0.8 },
        );
        k.spin(s * 20, () => {
          k.cyl('dark', 0.009, 0.005, 0.012, 20, 0.002);
          k.ext(
            'dark',
            fillet(
              [
                [-0.006, 0],
                [0.006, 0],
                [0.005, -0.036],
                [-0.005, -0.036],
              ],
              0.004,
              3,
              true,
            ),
            0.007,
            0.012,
            0.002,
          );
        });
      });
      k.on3(
        [xo, -0.148, tz],
        N,
        Y,
        () => {
          k.fpad('cover2', [0, 0, -0.001], 0.056, 0.05, 0.005, { e: 0.004, rc: 0.008, step: 0.012 });
        },
        0.005,
        0.8,
      );
      const cx = -s * (bz + 0.05 - bz);
      k.on3(
        [s * (W / 2 + 0.002), yb - B / 2, bz],
        N,
        Y,
        () => {
          k.plate('shell', [cx, 0], 0.036, 0.134, -0.008, 0.005, 0.016, 0.0025);
        },
        0.006,
        0.75,
      );
      for (let i = 0; i < 4; i++)
        thruster(k, [s * (W / 2 + 0.006), yb - B / 2 + (i - 1.5) * 0.032, bz + 0.05], N, 0.008);
      k.on3(
        [s * (W / 2 + 0.001), yb - B / 2 - 0.004, -0.158],
        N,
        Y,
        () => {
          const f = -s;
          const O = [
            [-0.05, -0.066],
            [0.05, -0.066],
            [0.05, 0.03],
            [0.014, 0.066],
            [-0.05, 0.066],
          ].map(([a, b]) => [a * f, b]);
          k.ext('shell', fillet(O, 0.01, 4, true), -0.01, 0.009, 0.004);
          k.ext('shell', fillet(offset2(O, -0.008), 0.006, 3, true), 0.006, 0.012, 0.002);
          for (const [a, b] of [
            [0, 0],
            [-0.02, 0.018],
            [0.02, 0.018],
            [-0.02, -0.018],
            [0.02, -0.018],
          ])
            k.port(a - f * 0.004, b - 0.008, 0.012, 0.005, 'grey', 0.0025);
        },
        0.01,
        0.6,
      );
    }
    if (C.sees(N) || C.sees(Z)) {
      const y = -0.272,
        ring = rrect(tw + 0.008, td + 0.008, 0.011, 4).map(([a, b]) => [x + a, y, tz + b]);
      k.sweep('web', ring, rrect(0.026, 0.005, 0.002, 1), (p) => norm([p[0] - x, 0, (p[2] - tz) * 0.5]), {
        closed: true,
      });
      k.on3([xo + s * 0.003, y, tz], N, Z, () => k.buckle(0.026, { z: 0.0, tail: false, h: 0.034 }));
    }
    if (C.sees(Z)) thruster(k, [s * (W / 2 - 0.035), yb - B / 2 + 0.005, bz + D / 2 + 0.03], Z, 0.009);
    if (C.sees([0, 0, -1])) thruster(k, [s * (W / 2 - 0.04), yb - B / 2, bz - D / 2 - 0.001], [0, 0, -1], 0.009);
    if (C.sees([0, -1, 0])) {
      thruster(k, [s * (W / 2 - 0.035), yb - B - 0.004, bz], [0, -1, 0], 0.009);
      thruster(k, [s * (W / 2 - 0.035), yb - B - 0.004, bz + 0.05], [0, -1, 0], 0.007);
    }
  }
  const zf = bz + D / 2;
  if (C.sees(Z)) {
    k.on3(
      [-W / 2 + 0.14, yb - B / 2, zf],
      Z,
      Y,
      () => {
        k.frameR('shell', [0, 0], 0.118, 0.118, 0.012, -0.004, 0.016, 0.012);
        k.plate('black', [0, 0], 0.096, 0.096, 0.008, 0.0125, 0.004);
        k.plate('dark', [0, -0.008], 0.052, 0.062, 0.01, 0.03, 0.01, 0.004);
        k.rev(
          'alu',
          [
            [0.016, 0.028],
            [0.016, 0.036],
            [0.012, 0.04],
            [0.01, 0.05],
            [0, 0.05],
          ],
          24,
        );
        k.box('dark', [0, 0.004, 0.054], [0.026, 0.05, 0.016], 0.007);
        k.box('red', [0, 0.016, 0.0625], [0.01, 0.01, 0.004], 0.0015);
        k.box('alu', [0.036, 0.036, 0.015], [0.014, 0.012, 0.008], 0.002);
        k.box('alu', [-0.036, 0.036, 0.015], [0.014, 0.012, 0.008], 0.002);
      },
      0.03,
      0.5,
    );
    k.on3([0.122, yb - B / 2 - 0.004, zf + 0.002], Z, Y, () => {
      k.sweep(
        'web',
        [
          [0, 0.082, -0.012],
          [0, 0.074, 0.002],
          [0, 0, 0.004],
          [0, -0.074, 0.002],
          [0, -0.082, -0.012],
        ],
        rrect(0.03, 0.004, 0.0015, 1),
        Z,
        { smooth: 3 },
      );
      k.buckle(0.03, { z: 0.003 });
    });
    k.on3([0.04, yb - B / 2 - 0.02, zf + 0.002], Z, Y, () => {
      k.plate('shell', [0, 0], 0.07, 0.04, -0.006, 0.005, 0.008, 0.002);
      k.port(-0.016, 0, 0.005, 0.008, 'dark', 0.005);
      k.port(0.016, 0, 0.005, 0.008, 'dark', 0.005);
    });
  }
  if (C.sees([0, 0, -1])) {
    k.on3([0, yb - B / 2 - 0.004, bz - D / 2 - 0.004], [0, 0, -1], Y, () => {
      k.rev(
        'dark',
        [
          [0.03, -0.004],
          [0.03, 0.008],
          [0.026, 0.012],
          [0.02, 0.012],
          [0.018, 0.008],
          [0, 0.008],
        ],
        40,
      );
      k.spin(20, () => {
        k.box('red', [0, 0, 0.014], [0.012, 0.05, 0.01], 0.003);
        k.cyl('steel', 0.008, 0.008, 0.021, 16);
      });
      for (const s of [-1, 1]) k.at([s * 0.2, -0.03, 0.004], () => k.buckle(0.03, { z: 0, tail: false }));
    });
  }
}

function chestHw(k, C) {
  const roomy = (p, r = 0.03) => C.room(p, r) > 0.01;
  k.on3(
    [0.124, -0.032, 0.108],
    Z,
    Y,
    () => {
      const up = roomy([0.124, -0.032, 0.14]) ? 1 : 0.75;
      k.rev(
        'black',
        [
          [0.028, -0.002],
          [0.028, 0.003],
          [0, 0.003],
        ],
        48,
      );
      k.knurl('knurl', 0.031, 0, 0.013, { ri: 0.0255, n: 30, dep: 0.0022 });
      k.rev(
        'dark',
        [
          [0.026, 0.012],
          [0.0245, 0.004],
        ],
        48,
      );
      k.ring('mid', 0.019, 0.0225, 0.003, 0.007, 40);
      const h = 0.021 * up;
      k.rev(
        'spoke',
        [
          [0.011, 0.003],
          [0.011, h - 0.004],
          [0.009, h],
          [0.005, h],
          [0.004, h - 0.002],
          [0, h - 0.002],
        ],
        32,
      );
      k.cyl('dark', 0.0035, h - 0.003, h - 0.0005, 6);
      for (let i = 0; i < 3; i++)
        k.spin(23 + i * 120, () => {
          k.ext(
            'spoke',
            fillet(
              [
                [0.006, -0.006],
                [0.02, -0.0045],
                [0.0245, -0.003],
                [0.0245, 0.003],
                [0.02, 0.0045],
                [0.006, 0.006],
              ],
              0.0015,
              3,
              true,
            ),
            0.006,
            h - 0.003,
            0.002,
          );
          k.box('black', [0.016, 0, h - 0.003], [0.01, 0.0025, 0.0012], 0.0004);
        });
    },
    0.016,
    0.6,
  );
  k.on3(
    [-0.125, -0.012, 0.107],
    Z,
    Y,
    () => {
      k.plate('dark', [0, 0], 0.04, 0.032, -0.002, 0.002, 0.005);
      k.at([-0.0095, 0, 0.002], () => k.toggle(0.85, 1, { tip: 'red', guard: false }));
      k.at([0.0095, 0, 0.002], () => k.toggle(0.85, -1, { tip: 'red', guard: false }));
      for (const x of [-0.0185, 0, 0.0185])
        k.wallX(
          'alu',
          fillet(
            [
              [-0.014, 0],
              [0.014, 0],
              [0.014, 0.014],
              [0.008, 0.024],
              [-0.008, 0.024],
              [-0.014, 0.014],
            ],
            0.003,
            3,
            true,
          ),
          x - 0.0015,
          x + 0.0015,
          0.0008,
        );
    },
    0.02,
    0.6,
  );
  k.on3(
    [-0.126, 0.007, 0.07],
    Y,
    [0, 0, -1],
    () => {
      k.plate('dark', [0, 0], 0.04, 0.044, -0.002, 0.002, 0.005);
      k.at([0, 0, 0.002], () => k.knob(0.0125, roomy([-0.126, 0.04, 0.07]) ? 0.026 : 0.02, { n: 16, mark: 'red' }));
    },
    0.02,
    0.6,
  );
  k.on3(
    [-0.01, -0.085, 0.09],
    Z,
    Y,
    () => {
      const deep = roomy([0.06, -0.093, 0.14]) ? 1 : 0.85;
      k.plate('dark', [0, 0], 0.172, 0.05, -0.004, 0.004, 0.004);
      const paddle = (x, y, w, h, lean) =>
        k.at([x, y, 0.004], () => {
          k.frameR('alu', [0, 0], w, h, 0.004, -0.004, 0.02, 0.006);
          k.plate('black', [0, 0], w - 0.006, h - 0.006, 0, 0.004, 0.003);
          k.spin(lean, () =>
            k.wallY(
              'steel',
              fillet(
                [
                  [-0.006, 0.002],
                  [0.006, 0.002],
                  [0.0045, 0.024],
                  [0.002, 0.027],
                  [-0.002, 0.027],
                  [-0.0045, 0.024],
                ],
                0.0015,
                2,
                true,
              ),
              -h / 2 + 0.006,
              h / 2 - 0.006,
              0.0015,
            ),
          );
        });
      paddle(-0.058, 0.0125, 0.05, 0.025, 8);
      paddle(-0.058, -0.0125, 0.05, 0.025, -8);
      paddle(-0.008, 0.0125, 0.044, 0.025, 6);
      k.plate('mid', [0.028, -0.012], 0.116, 0.02, 0, 0.016, 0.004, 0.002);
      k.plate('black', [0.03, -0.012], 0.1, 0.008, 0.014, 0.0168, 0.003, 0.0005);
      for (let i = 0; i < 4; i++) k.box('black', [-0.005 + i * 0.024, -0.0035, 0.016], [0.003, 0.004, 0.002], 0.0005);
      k.at([-0.02, -0.012, 0.016], () => {
        k.cyl('alu', 0.01, 0, 0.014 * deep, 24);
        k.screw(0, 0, 0.014 * deep, 0.004);
      });
      k.sweep(
        'alu',
        [
          [-0.02, -0.012, 0.024 * deep],
          [0.03, -0.012, 0.028 * deep],
          [0.07, -0.012, 0.032 * deep],
        ],
        rrect(0.013, 0.008, 0.003, 2),
        Z,
      );
      k.at([0.068, -0.012, 0.034 * deep], () => {
        k.box('dark', [0, 0, 0.004], [0.03, 0.024, 0.022], 0.004);
        for (let i = -1; i <= 1; i++) k.box('steel', [i * 0.008, 0, 0.015], [0.004, 0.018, 0.004], 0.0012);
      });
      k.at([0.045, 0.013, 0.004], () => k.knob(0.0095, 0.02, { n: 12 }));
      for (const [x, y] of [
        [0.078, 0.016],
        [0.022, 0.02],
      ])
        k.screw(x, y, 0.004, 0.003);
    },
    0.03,
    0.65,
  );
  k.on3(
    [0.05, 0.112, 0.062],
    Y,
    [0, 0, -1],
    () => {
      const tall = roomy([0.05, 0.15, 0.06], 0.04);
      const s = tall ? 0.95 : 0.8;
      k.at([-0.026, 0, 0], () => {
        k.box('dark', [0, 0, 0.002], [0.022, 0.026, 0.006], 0.002);
        k.wallX(
          'yellow',
          fillet(
            [
              [-0.012, 0.004],
              [0.012, 0.004],
              [0.013, 0.02 * s],
              [0.006, 0.03 * s],
              [-0.01, 0.026 * s],
            ],
            0.004,
            3,
            true,
          ),
          -0.008,
          0.008,
          0.002,
        );
        k.rod('steel', [-0.011, -0.011, 0.008], [0.011, -0.011, 0.008], 0.0025);
      });
      k.at([0, 0, 0], () => k.toggle(s, 1, { guard: false, tip: 'black' }));
      k.at([0.026, 0, 0], () => k.toggle(s, -1, { guard: false, tip: 'red' }));
      for (const x of [-0.039, -0.013, 0.013, 0.039]) k.wicket('alu', x, 0.03, 0.03 * s, 0.0026);
    },
    0.02,
    0.65,
  );
  k.on3([0.05, 0.112, 0.032], Y, [0, 0, -1], () =>
    k.knob(0.012, roomy([0.05, 0.15, 0.032], 0.04) ? 0.03 : 0.022, { n: 16, mark: 'black', ang: -40 }),
  );
  k.on3(
    [-0.04, 0.12, 0.05],
    Y,
    [0, 0, -1],
    () => {
      for (const e of [-1, 1])
        k.pipe(
          'alu',
          [
            [-0.044, e * 0.021, -0.002],
            [-0.04, e * 0.021, 0.01],
            [0.04, e * 0.021, 0.01],
            [0.044, e * 0.021, -0.002],
          ],
          0.0028,
          0.006,
          10,
        );
    },
    0.008,
    0.7,
  );
  if (roomy([0.134, 0.05, 0.045], 0.03))
    k.on3(
      [0.134, 0.03, 0.045],
      Y,
      [0, 0, -1],
      () =>
        k.scl(0.85, () => {
          k.rev(
            'cloth',
            [
              [0.026, -0.004],
              [0.024, 0.004],
              [0.018, 0.007],
              [0.014, 0.006],
            ],
            36,
            { crease: 1 },
          );
          k.cyl('dark', 0.016, 0, 0.01, 32);
          k.knurl('knurl', 0.0145, 0.009, 0.026, { n: 16, under: true });
          k.rev(
            'alu',
            [
              [0.011, 0.025],
              [0.011, 0.029],
              [0.009, 0.031],
              [0, 0.031],
            ],
            28,
          );
          k.spin(35, () => {
            k.box('dark', [0, 0, 0.034], [0.036, 0.009, 0.009], 0.003);
            k.box('red', [0.012, 0, 0.0385], [0.008, 0.006, 0.002], 0.0006);
          });
        }),
      0.02,
      0.6,
    );
  k.on3([0.142, 0.03, 0.082], Y, Z, () =>
    k.sweep(
      'web',
      [
        [0, -0.006, 0.001],
        [0, 0.01, 0.004],
        [0.002, 0.024, 0.008],
        [0.003, 0.032, 0.006],
      ],
      rrect(0.02, 0.004, 0.0015, 1),
      Z,
      { smooth: 4 },
    ),
  );
  for (const s of [-1, 1]) {
    if (!C.sees([s, 0, 0])) continue;
    const xf = s > 0 ? 0.0975 : -0.095;
    k.on3([xf, 0.086, 0.1], [s, 0, 0], Y, () => k.pull(0.026, { ang: 180 - s * 15, w: 0.014, lift: 0.006 }));
  }
  if (C.sees(X) && roomy([0.185, -0.077, 0.06]))
    k.on3([0.171, -0.077, 0.06], X, Z, () => {
      k.sweep(
        'web',
        [
          [0, -0.052, 0.001],
          [0, 0.052, 0.001],
        ],
        rrect(0.02, 0.004, 0.0015, 1),
        Z,
      );
      k.buckle(0.02, { z: 0.001, tail: false, d: 0.005 });
    });
}

function wsHw(k, C) {
  return {
    frame(F, name) {
      const { zb, hw, yb } = F,
        flat = name === 'flat',
        zAt = (x) => zb - F.wrap * (x / hw) * (x / hw);
      const ok = (p, r = 0.03) => C.room(p, r) > 0.0;
      for (const s of [-1, 1]) {
        const x = s * hw * 0.68,
          z = zAt(x);
        if (ok([x, yb, z + 0.04]))
          k.on3([x, yb, z + 0.02], Z, Y, () => {
            const h = flat ? 0.012 : 0.02;
            k.knurl('knurlD', 0.0175, -0.002, h, { n: 16 });
            k.cyl('alu', 0.012, h - 0.001, h + 0.003, 24);
            k.spin(s * 40, () => k.box('alu', [0, 0, h + 0.006], [0.044, 0.01, 0.01], 0.003));
            for (const [a, b] of [
              [1, 1],
              [-1, -1],
            ])
              k.screw(a * 0.017, b * 0.019, 0, 0.003);
          });
        if (ok([x, yb + 0.04, z], 0.025)) k.on3([x, yb + 0.025, z + 0.002], Y, [-s, 0, 0], () => k.latch(0.02, 0.04));
        const e = [s * hw, yb + 0.026, zAt(hw)];
        if (ok(e))
          k.on3(e, Y, Z, () => {
            k.knurl('knurl', 0.019, -0.012, 0.008, { n: 18 });
            k.cyl('dark', 0.012, 0.007, 0.012, 20);
            k.hex('steel', 0.006, 0.011, 0.016);
          });
      }
      if (ok([0, yb + 0.05, zb]))
        k.on3([0, yb + 0.045, zb], Y, Z, () => {
          k.plate('dark', [0, 0], 0.046, 0.03, -0.006, 0.006, 0.005);
          k.box('alu', [0, 0.002, 0.01], [0.03, 0.016, 0.01], 0.003);
        });
      const ey = yb - 0.04,
        ez = zb + (flat ? 0.004 : 0.01);
      if (ok([0, ey, ez + 0.02], 0.05)) {
        k.on3([0.03, ey, ez], X, Y, () => {
          k.knurl('knurl', 0.0195, 0, 0.026, { n: 18, under: true });
          k.cyl('dark', 0.012, 0.025, 0.03, 20);
        });
        k.on3([-0.05, ey, ez], [-1, 0, 0], Y, () => {
          k.cyl('dark', 0.02, -0.004, 0.008, 28);
          for (let i = 0; i < 3; i++)
            k.spin(i * 120, () =>
              k.wallY(
                'alu',
                fillet(
                  [
                    [0.006, 0.006],
                    [0.02, 0.006],
                    [0.02, 0.02],
                    [0.012, 0.028],
                    [0.006, 0.024],
                  ],
                  0.002,
                  2,
                  true,
                ),
                -0.006,
                0.006,
              ),
            );
        });
        k.on3([-0.012, ey, ez], X, Y, () => k.knurl('knurlD', 0.0255, -0.009, 0.009, { n: 22, ri: 0.02, under: true }));
      }
    },
    pack(w, h, d) {
      if (C.room([0, 0, d / 2 + 0.01], 0.06) < -0.01) return;
      const lh = h * 0.52,
        ly = h / 2 - lh / 2,
        ty = ly - lh / 2,
        zf = d / 2 + 0.005,
        sc = clamp(w / 0.17, 0.7, 1);
      for (const s of [-1, 1]) {
        const x = s * w * 0.36;
        k.on3(
          [x, ty, zf + 0.001],
          Z,
          Y,
          () => {
            k.sweep(
              'web',
              [
                [0, lh * 0.8, 0.002],
                [0, 0.01, 0.003],
                [0, -0.008, -0.004],
                [0, -h * 0.4, -0.005],
              ],
              rrect(0.02 * sc, 0.0035, 0.0012, 1),
              Z,
              { smooth: 3 },
            );
            k.at([0, -0.016 * sc, -0.005], () => k.scl(sc, () => k.buckle(0.02, { z: 0.001, tail: false })));
            k.snap(0, lh * 0.62, 0.004, 0.006 * sc);
          },
          0.008,
          0.7,
        );
      }
      k.on3([0, h / 2 + 0.001, 0.002], Y, X, () => {
        const L = w * 0.28;
        k.sweep(
          'webD',
          [
            [0.006, -L - 0.015, 0],
            [0.006, -L, 0.002],
            [0.006, -L * 0.6, 0.016 * sc],
            [0.006, L * 0.6, 0.016 * sc],
            [0.006, L, 0.002],
            [0.006, L + 0.015, 0],
          ],
          rrect(0.018 * sc, 0.005, 0.002, 1),
          Z,
          { smooth: 4 },
        );
        k.at([0.016 * sc + 0.004, w * 0.3, 0], () => k.scl(0.7 * sc, () => k.pull(0.04, { ang: 160, lift: 0.006 })));
      });
      for (const s of [-1, 1])
        k.on3([s * (w / 2 + 0.004), 0.0, 0.002], [s, 0, 0], Y, () => {
          k.box('web', [0, 0.012, 0.001], [0.02 * sc, 0.05 * sc, 0.005], 0.002);
          k.pipe(
            'steel',
            [
              [-0.012, -0.01, 0.004],
              [-0.014, -0.026, 0.006],
              [0, -0.034, 0.007],
              [0.014, -0.026, 0.006],
              [0.012, -0.01, 0.004],
              [-0.012, -0.01, 0.004],
            ].map((p) => mul(p, sc)),
            0.0028,
            0.006,
            8,
          );
        });
    },
  };
}

function aoField(model) {
  const { positions: P, ao } = model.mesh,
    c = 0.04,
    G = new Map(),
    key = (x, y, z) => (x + 256) * 262144 + (y + 256) * 512 + z + 256;
  for (let i = 0; i < ao.length; i += 2) {
    const q = key(Math.floor(P[i * 3] / c), Math.floor(P[i * 3 + 1] / c), Math.floor(P[i * 3 + 2] / c));
    const g = G.get(q);
    if (g) {
      g[0] += ao[i];
      g[1]++;
    } else G.set(q, [ao[i], 1]);
  }
  const memo = new Map();
  return (x, y, z) => {
    const a = Math.floor(x / c),
      b = Math.floor(y / c),
      d = Math.floor(z / c),
      q = key(a, b, d);
    let r = memo.get(q);
    if (r !== undefined) return r;
    let s = 0,
      n = 0;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let l = -1; l <= 1; l++) {
          const g = G.get(key(a + i, b + j, d + l));
          if (g) {
            s += g[0];
            n += g[1];
          }
        }
    r = n ? clamp(0.35 + (0.75 * s) / n, 0.6, 1) : 0.95;
    memo.set(q, r);
    return r;
  };
}
function join(a, b) {
  if (!a) return b;
  if (!b) return a;
  const cat = (A, B) => {
    const o = new A.constructor(A.length + B.length);
    o.set(A);
    o.set(B, A.length);
    return o;
  };
  const n = a.positions.length / 3,
    I = new Uint32Array(a.indices.length + b.indices.length);
  I.set(a.indices);
  for (let i = 0; i < b.indices.length; i++) I[a.indices.length + i] = b.indices[i] + n;
  return {
    positions: cat(a.positions, b.positions),
    normals: cat(a.normals, b.normals),
    uvs: cat(a.uvs, b.uvs),
    edges: cat(a.edges, b.edges),
    ao: cat(a.ao, b.ao),
    indices: I,
  };
}
/*                                                        */
export function buildHw(name, model, M, po, views, gen, q = 1) {
  const have = new Set(model.parts.map((p) => p.gear));
  const lo = model.bounds.min,
    hi = model.bounds.max,
    c = mix(lo, hi, 0.5);
  const shots = [...new Set(views.map((v) => v.shot).filter((s) => s && s !== 'wide'))];
  const who = WHO[po.number] || 'A';
  const gaps = shots.map((s) => clearance(s + '/' + who));
  const dirs = views.filter((v) => v.shot !== 'wide').map((v) => norm(sub(v.pos, c)));
  const k = new Hw(have, q);
  if (M) k.b.transform(M);
  const C = {
    room: (p, r) => {
      const w = k.b.W(p);
      let g = 1;
      for (const f of gaps) g = Math.min(g, f(w, r));
      return g;
    },
    sees: (n) => {
      if (!dirs.length) return true;
      const d = k.b.D(norm(n));
      return dirs.some((v) => dot(v, d) > -0.15);
    },
  };
  const aoAt = aoField(model);
  let out;
  if (name === 'dcm') {
    const D = buildDense(
      name,
      5,
      M,
      (dk) => {
        dk.x13 = () => {
          k.b.m = dk.b.m;
          chestHw(k, C);
        };
        gen(dk);
      },
      model,
      {
        q: shots.includes('work-2') ? 0.6 : 1,
        amp: 1,
        ao: po.ao,
        views: dirs.length ? dirs.filter((d, i) => i % 3 === 0) : undefined,
      },
    );
    const H = k.out(aoAt);
    out = {};
    for (const p of model.parts) {
      if (denseKeeps(p)) continue;
      const d = D.parts.find((x) => x.gear === p.gear),
        a = d && d.count ? slice(D, d) : null,
        m = join(a, H[p.gear]);
      out[p.gear] = m || {
        positions: Float32Array.from([...c, ...c, ...c]),
        normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
        uvs: new Float32Array(6),
        edges: new Float32Array(3),
        ao: new Float32Array(3),
        indices: new Uint32Array([0, 1, 2]),
      };
    }
  } else {
    if (name === 'backpack') {
      k.x13 = (B) => {
        k.b.parts.length = 0;
        k.b.T.length = 0;
        packHw(k, B, C);
      };
      backpack(k, po);
    } else if (name === 'safer')
      k.b.with(() => {
        k.b.scale(0.94, 0.83, 0.9);
        saferHw(k, C);
      });
    else if (
      (name === 'workstation' && po.plan?.frame !== 'flat') ||
      (name === 'workstation' && po.plan?.pick?.pack != null)
    ) {
      k.x13 = wsHw(k, C);
      carry(k, po);
    }
    out = k.out(aoAt);
  }
  let tris = 0;
  for (const n in out) tris += out[n].indices.length / 3;
  STATS.push({ name, who, shots: shots.join(), tris });
  return out;
}
const LIM = 0.0045;
/*                                                               */
export function x13packHw(name, model, M, po, mode, gen) {
  if (!mode || mode.force || !M || !model.parts[0]?.gearFrame) return model;
  if (!(
    name === 'backpack' ||
    name === 'safer' ||
    name === 'dcm' ||
    (name === 'workstation' && po.plan && (po.plan.frame !== 'flat' || po.plan.pick?.pack != null))
  ))
    return model;
  const lo = model.bounds.min,
    hi = model.bounds.max,
    c = mix(lo, hi, 0.5),
    r = dist(lo, hi) / 2;
  const made = new Map();
  const choose = (info) => {
    const V = info?.views || [];
    if (!V.length) return null;
    const key = V.length + ':' + [...V[0].pos, ...V[V.length - 1].pos].map((v) => v.toFixed(3)).join();
    if (!made.has(key)) {
      let px = Infinity;
      for (const v of V) {
        if (v.shot === 'wide') continue;
        const d = sub(c, v.pos),
          l = len(d),
          z = dot(d, v.fwd),
          t = Math.tan(((v.fov || 50) * Math.PI) / 360);
        if (z < -r || Math.sqrt(Math.max(0, l * l - z * z)) > Math.max(z, 0) * t * 2.2 + r * 1.5) continue;
        px = Math.min(px, (Math.max(l - r * 0.6, 0.05) * t) / 540);
      }
      const held =
        (name === 'dcm' || name === 'workstation') &&
        WHO[po.number] === 'B' &&
        V.some((v) => v.shot === 'work' || v.shot === 'close');
      made.set(
        key,
        held
          ? 'keep'
          : px < LIM
            ? buildHw(name, model, M, po, V, gen, V.some((v) => v.shot === 'lock') ? 0.7 : px < 0.002 ? 1 : 0.7)
            : null,
      );
    }
    return made.get(key);
  };
  const swap = name === 'dcm';
  const opt = swap
    ? { group: 'gear-' + name, bias: 0.3, far: 'base', farError: 0.00255, team: 'owner', shadow: 'base' }
    : { group: 'gear-' + name, bias: 0.6, add: true, far: 'none', farError: LIM * 1.5, team: 'owner', shadow: 'base' };
  for (const p of model.parts) {
    if (denseKeeps(p)) continue;
    const old = p.dense;
    p.dense = {
      ...opt,
      reach: 0.02,
      build: (info) => {
        const L = choose(info);
        if (L === 'keep') return old ? old.build(info) : null;
        const m = L?.[p.gear];
        if (!m) return null;
        return { ...opt, name: `x13pack/${name}/${p.gear}`, levels: [{ ...m, error: 0 }] };
      },
    };
  }
  return model;
}
