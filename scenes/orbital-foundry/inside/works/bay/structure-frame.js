import {
  PI,
  TAU,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  dist,
  norm,
  lerp,
  lerp3,
  X,
  Y,
  Z,
  T,
  S,
  RX,
  RY,
  RZ,
  M,
  basis,
  frameY,
  rrect,
  rect,
  circle,
  ccw,
  inset,
} from './geo.js';
import * as K from './structure-kit.js';
import * as C from './structure-cull.js';
import { slab } from './structure-door.js';
import { rec } from './l2-frame-rec.js';
const { bolt, stud, screw, bolts4, circleOf, on, block, hole } = K;

const plane = (o, a, b) => {
  const x = norm(a),
    z = norm(cross(x, b));
  return basis(x, cross(z, x), z, o);
};
const up = (x, y, z) => M(T(x, y, z), RX(-PI / 2));

const heavy = (g, x, y, z, r = 0.011) => {
  if (K.faces(g, [x, y, z])) C.piece(g, 60, x, y, z, r, () => heavy_(g, x, y, z, r), [x, y, z, r]);
};
const heavy_ = (g, x, y, z, r) => {
  g.use('steelD', 0, 0);
  g.ao = 0.7;
  K.disc(g, x, y, z + 0.0008, r * 1.45, 6);
  g.use('machD', 0, 0);
  K.frustum(g, x, y, r, z, r * 0.85, z + r * 0.8, 6, 0, true);
  K.disc(g, x, y, z + r * 0.8, r * 0.85, 6);
};

export function clevis(g, p, dir, ax, r, back = 0.06, mat = 'mach') {
  return rec(g, 'clevis', [p, dir, ax, r, back, mat], () => clevis_(g, p, dir, ax, r, back, mat));
}
function clevis_(g, p, dir, ax, r, back, mat) {
  const F = plane(p, dir, cross(ax, dir));
  g.at(F, () => {
    const R = r * 1.25,
      gap = r * 0.62,
      t = r * 0.42;
    const ear = [
      [-back, -R * 1.35],
      [-back * 0.4, -R * 1.3],
    ];
    for (let i = 0; i <= 6; i++) {
      const q = -PI / 2 + (i / 6) * PI;
      ear.push([Math.cos(q) * R, Math.sin(q) * R]);
    }
    ear.push([-back * 0.4, R * 1.3], [-back, R * 1.35]);
    for (const k of [-1, 1]) {
      g.plate(mat, ear, k > 0 ? gap : -gap - t, k > 0 ? gap + t : -gap);
      g.at(k > 0 ? T(0, 0, gap + t) : M(T(0, 0, -gap - t), RX(PI)), () => {
        if (!K.faces(g)) return;
        g.use('steelD', 0, 0);
        K.disc(g, 0, 0, 0.001, r * 0.85, 12);
        g.use('machD', 0, 0);
        K.frustum(g, 0, 0, r * 0.62, 0, r * 0.55, r * 0.5, 6, 0, false);
        K.disc(g, 0, 0, r * 0.5, r * 0.55, 6);
        g.use('chrome', 0, 0);
        K.disc(g, 0, 0, r * 0.5 + 0.001, r * 0.28, 8);
      });
    }
    g.box(mat, back * 0.5, R * 2.7, 2 * (gap + t), -back * 0.75, 0, 0, 0);
    g.c('machD', 'z', R * 0.85, gap * 2, 0, 0, 0, 12, { ch: 0, caps: false });
  });
}

export function strut(g, a, b, r, ax, o = {}) {
  return rec(g, 'strut', [a, b, r, ax, o], () => strut_(g, a, b, r, ax, o));
}
function strut_(g, a, b, r, ax, o) {
  const d = norm(sub(b, a)),
    L = dist(a, b),
    mat = o.mat || 'anod',
    fit = o.fit || 'mach';
  clevis(g, a, d, ax, r, o.back ?? r * 2.4, fit);
  clevis(g, b, mul(d, -1), ax, r, o.back ?? r * 2.4, fit);
  g.at(frameY(d, a, ax), () => {
    const e = r * 5.2;
    for (const k of [0, 1])
      g.at(k ? M(T(0, L, 0), RX(PI)) : T(0, 0, 0), () => {
        g.cyl('machD', r * 0.55, 0, r * 2.6, 12, { ch: 0, caps: false });
        g.cyl(fit, r * 0.95, r * 2.0, r * 2.8, 6, { exact: true, ch: 0 });
        g.lathe(
          fit,
          [
            [r * 0.6, r * 2.8],
            [r * 1.12, r * 4.2],
            [r * 1.12, e],
            [r, e + r * 0.15],
          ],
          18,
        );
      });
    g.cyl(mat, r, e, L - e, 18, { ch: 0, caps: false });
    if (o.band) g.cyl(o.band, r * 1.04, L * 0.46, L * 0.46 + 0.05, 18, { ch: 0, caps: false });
  });
}

export function gusset(g, o, a, b, la, lb, t = 0.012, mat = K.hm('milled', 'mach'), both = false) {
  return rec(g, 'gusset', [o, a, b, la, lb, t, mat, both], () => gusset_(g, o, a, b, la, lb, t, mat, both));
}
function gusset_(g, o, a, b, la, lb, t, mat, both) {
  const F = plane(o, a, b);
  const pts = [
    [-0.03, -0.03],
    [la, -0.03],
    [la, 0.02],
  ];
  for (let i = 1; i < 6; i++) {
    const s = i / 6,
      q = 1 - s,
      c = 0.38;
    pts.push([q * q * la + 2 * q * s * la * c + s * s * 0.02, q * q * 0.02 + 2 * q * s * lb * c + s * s * lb]);
  }
  pts.push([0.02, lb], [-0.03, lb]);
  g.at(F, () => {
    g.plate(mat, pts, -t / 2, t / 2, 0.003);
    for (const k of both ? [1, -1] : [1])
      g.at(k > 0 ? T(0, 0, t / 2) : M(T(0, 0, -t / 2), RX(PI)), () => {
        if (!K.faces(g)) return;
        const f = k;
        heavy(g, la * 0.72, -0.008 * f, 0, 0.01);
        heavy(g, la * 0.38, -0.008 * f, 0, 0.01);
        heavy(g, -0.008, lb * 0.72 * f, 0, 0.01);
        heavy(g, -0.008, lb * 0.38 * f, 0, 0.01);
        hole(g, la * 0.24, lb * 0.24 * f, 0, Math.min(la, lb) * 0.1, mat, 14);
      });
  });
}

function flange(g, x, y, z, h, w, mat = K.hm('milled', 'mach')) {
  return rec(g, 'flange', [x, y, z, h, w, mat], () => flange_(g, x, y, z, h, w, mat));
}
function flange_(g, x, y, z, h, w, mat) {
  g.at(up(x, y, z), () => {
    const O = rect(w, w, w * 0.16);
    g.plate(mat, O, -0.03, -0.004, 0.003);
    g.plate('dark', rect(w - 0.01, w - 0.01, w * 0.16), -0.004, 0.002);
    g.plate(mat, O, 0.002, 0.026, 0.004);
    const e = (h + w / 2) / 2 + 0.002;
    for (const [i, j] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [0.8, 0.8],
      [-0.8, 0.8],
      [0.8, -0.8],
      [-0.8, -0.8],
    ])
      heavy(g, i * e, j * e, 0.026, 0.011);
  });
}

function foot(g, x, z, w, h, tall, mat = K.hm('milled', 'mach')) {
  g.at(up(x, 0.03, z), () => {
    slab(g, mat, rect(w, w, w * 0.18), 0, 0.022, 0.005);
    const e = w / 2 - 0.03;
    for (const [i, j] of [
      [0.85, 0.85],
      [-0.85, 0.85],
      [0.85, -0.85],
      [-0.85, -0.85],
    ])
      heavy(g, i * e, j * e, 0.022, 0.013);
  });
  const reach = w / 2 - h - 0.012;
  for (let k = 0; k < 4; k++) {
    const q = (k * PI) / 2,
      d = [Math.cos(q), 0, Math.sin(q)];
    g.at(plane([x + d[0] * (h - 0.005), 0.05, z + d[2] * (h - 0.005)], d, Y), () => {
      g.plate(
        mat,
        [
          [0, 0],
          [reach, 0],
          [reach, 0.025],
          [0.025, tall],
          [0, tall],
        ],
        -0.008,
        0.008,
      );
      g.beam(mat, [reach, 0.025, 0], [0.025, tall, 0], 0.01, 0.04, Z, 0);
    });
  }
}
export function frame(g, { x0, x1, cx, top, z0, z1, by, posts, socks, zc, seat, sun }) {
  const span = x1 - x0;
  const shades = (p, r = 0.1) => {
    if (!sun || !seat) return false;
    for (const o of [
      [0, -0.15, 0.2],
      [0.3, 0, 0],
      [-0.3, 0, 0],
      [0, 0.2, -0.2],
      [0, -0.3, 0.35],
    ]) {
      const q = sub(p, add(seat, o)),
        t = dot(q, sun);
      if (t > 0 && len(madd(q, sun, -t)) < 0.32 + r) return true;
    }
    return false;
  };
  for (const [x, s] of [
    [x0, -1],
    [x1, 1],
  ]) {
    posts.forEach((z, i) => {
      flange(g, x, by - 0.07, z, 0.05, 0.2);
      g.at(M(T(x + s * 0.064, by + 0.05, z), RY((s * PI) / 2)), () => {
        slab(
          g,
          K.hm('milled', 'mach'),
          [
            [-0.13, 0.05],
            [-0.05, -0.09],
            [0.05, -0.09],
            [0.13, 0.05],
          ],
          -0.004,
          0.014,
          0.004,
        );
        for (const k of [-1, 1]) {
          heavy(g, k * 0.085, 0.028, 0.01);
          heavy(g, k * 0.03, -0.06, 0.01);
          heavy(g, k * 0.03, 0.02, 0.01);
        }
      });
      for (const k of [-1, 1]) {
        if (i === 0 && k < 0) continue;
        gusset(g, [x, by, z + k * 0.05], [0, 0, k], [0, -1, 0], 0.26, 0.24, 0.016, K.hm('milled', 'mach'), true);
      }
      foot(g, x, z, 0.3, 0.05, 0.17);
      g.at(M(T(x + s * 0.05, 0.3, z), RY((s * PI) / 2)), () => {
        slab(
          g,
          K.hm('milled', 'mach'),
          [
            [-0.16, -0.05],
            [0.16, -0.05],
            [0.16, 0.02],
            [0.05, 0.13],
            [-0.05, 0.13],
            [-0.16, 0.02],
          ],
          -0.002,
          0.012,
          0.004,
        );
        for (const [u, v] of [
          [-0.12, -0.015],
          [0.12, -0.015],
          [-0.06, -0.015],
          [0.06, -0.015],
          [0, 0.09],
          [0, 0.03],
        ])
          heavy(g, u, v, 0.01, 0.01);
      });
    });
    for (let i = 0; i < 3; i++) {
      const a = [x, i % 2 ? by - 0.05 : 0.32, posts[i] + 0.05],
        b = [x, i % 2 ? 0.32 : by - 0.05, posts[i + 1] - 0.05],
        d = norm(sub(b, a));
      strut(g, madd(a, d, 0.09), madd(b, d, -0.09), 0.027, X, { back: 0.12, band: i === 1 ? 'yellow' : null });
    }
    for (const z of [posts[0], posts[2]]) {
      const fx = x + s * 0.45,
        a = [x, 0.75, z],
        b = [fx, 0.03, z],
        d = norm(sub(b, a));
      g.at(up(fx, 0.03, z), () => {
        slab(g, K.hm('milled', 'mach'), rect(0.24, 0.24, 0.05), 0, 0.02, 0.005);
        bolts4(g, 0.17, 0.17, 0.02, 0.012, heavy);
      });
      g.box('steelD', 0.25, 0.03, 0.25, fx, 0.016, z, 0.005);
      const pa = madd(a, d, 0.17),
        pb = madd(b, d, -0.13);
      strut(g, pa, pb, 0.032, Z, { mat: 'grey', back: 0.14 });
      g.box('mach', 0.13, 0.16, 0.13, x, 0.72, z, 0.008);
      g.at(M(T(x + s * 0.065, 0.72, z), RY((s * PI) / 2)), () => bolts4(g, 0.09, 0.12, 0, 0.01, heavy));
      g.at(up(x, 0.8, z), () => bolts4(g, 0.115, 0.115, 0, 0.007, heavy));
    }
    for (const z of [lerp(posts[0], posts[1], 0.5), lerp(posts[1], posts[2], 0.5), lerp(posts[2], posts[3], 0.5)])
      for (const k of [-1, 1]) {
        g.at(up(x + k * 0.04, top - 0.07, z), () => {
          block(g, 'mach', 0, 0, 0, 0.044, 0.2, 0.008, 0.003);
          for (const v of [-0.075, -0.025, 0.025, 0.075]) heavy(g, 0, v, 0.008, 0.008);
        });
        g.at(M(T(x + k * 0.06, (by + top - 0.07) / 2, z), RY((k * PI) / 2)), () => {
          if (k !== s) return;
          slab(g, K.hm('milled', 'mach'), rect(0.2, 0.125, 0.015), 0.003, 0.01, 0.003);
          for (const u of [-0.07, 0, 0.07]) for (const v of [-0.04, 0.04]) heavy(g, u, v, 0.013, 0.009);
        });
      }
  }
  [...posts, z1 - 0.08].forEach((z, i) => {
    for (const [x, s] of [
      [x0, 1],
      [x1, -1],
    ]) {
      const xi = x + s * 0.06;
      for (const k of [-1, 1]) {
        if ((i === 0 && k < 0) || (i === 4 && k > 0)) continue;
        const tight = (i === 3 && k > 0) || (i === 4 && k < 0);
        const carrier = s > 0 && z + k * 0.1 > zc - 0.1 && z + k * 0.1 < zc + 0.75;
        if (carrier) continue;
        const dim = shades([xi + s * 0.12, by + 0.09, z + k * 0.14], 0.12);
        const L = tight || dim ? 0.13 : 0.26,
          Lx = tight ? 0.26 : dim ? 0.16 : 0.3;
        const A = [s, 0, 0],
          B = [0, 0, k],
          o = [xi + s * 0.01, by + (dim ? 0.05 : 0.094), z + k * 0.04];
        if (cross(A, B)[1] > 0) gusset(g, o, A, B, Lx, L, 0.014, 'anod');
        else gusset(g, o, B, A, L, Lx, 0.014, 'anod');
      }
      g.at(up(xi + s * 0.1, by + 0.1, z), () => {
        slab(
          g,
          K.hm('milled', 'mach'),
          [
            [-0.08, -0.055],
            [0.1, -0.055],
            [0.14, -0.03],
            [0.14, 0.03],
            [0.1, 0.055],
            [-0.08, 0.055],
          ].map(([u, v]) => [u * s, v]),
          -0.002,
          0.014,
          0.004,
        );
        for (const u of [-0.03, 0.03, 0.09]) for (const v of [-0.03, 0.03]) heavy(g, u * s, v, 0.012, 0.01);
      });
      if ((s < 0 || i >= 3) && i < 4 && !shades([x + s * 0.15, by - 0.1, z]))
        gusset(g, [x + s * 0.05, by + 0.02, z], [s, 0, 0], [0, -1, 0], 0.3, 0.3, 0.018, K.hm('milled', 'mach'), true);
    }
  });
  posts.slice(0, 3).forEach((z, i) => {
    for (const [x, s] of [
      [x0, 1],
      [x1, -1],
    ])
      for (const k of [-1, 1]) {
        if (i === 0 && k < 0) continue;
        const A = [s, 0, 0],
          B = [0, 0, k],
          o = [x + s * 0.035, 0.343, z + k * 0.035];
        if (cross(A, B)[1] > 0) gusset(g, o, A, B, 0.2, 0.2);
        else gusset(g, o, B, A, 0.2, 0.2);
      }
  });
  const c = [cx, (0.32 + by) / 2, posts[0]];
  for (const [x, y] of [
    [x0 + 0.05, 0.32],
    [x1 - 0.05, 0.32],
    [x0 + 0.05, by],
    [x1 - 0.05, by],
  ]) {
    const e = [x, y, posts[0]],
      d = norm(sub(c, e));
    strut(g, madd(e, d, 0.1), madd(c, d, -0.13), 0.024, Z, { back: 0.1 });
  }
  g.at(T(c), () => {
    g.plate(
      K.hm('milled', 'mach'),
      circle(0.1, 8).map(([u, v]) => [u * 1.15, v * 0.85]),
      -0.03,
      0.03,
      0.005,
    );
    for (const k of [-1, 1])
      g.at(M(T(0, 0, k * 0.03), RY(k > 0 ? 0 : PI)), () => {
        if (!K.faces(g)) return;
        circleOf(g, 0.06, 6, 0, 0.01, heavy);
        hole(g, 0, 0, 0, 0.028, 'mach', 14);
      });
  });
  const sy = by + 0.06;
  for (const z of [z0 + 0.35, z1 - 0.12]) {
    g.at(up(cx, sy + 0.06, z), () => {
      slab(g, K.hm('milled', 'mach'), rect(0.15, 0.11, 0.02), 0, 0.01, 0.003);
      bolts4(g, 0.1, 0.065, 0.01, 0.01, heavy);
    });
    g.box('mach', 0.24, 0.016, 0.13, cx, sy - 0.066, z, 0.004);
    for (const k of [-1, 1]) {
      g.at(up(cx + k * 0.097, sy - 0.058, z), () => {
        heavy(g, 0, 0.04, 0);
        heavy(g, 0, -0.04, 0);
      });
      g.at(plane([cx + k * 0.07, sy - 0.058, z], [k, 0, 0], Y), () =>
        g.plate(
          'mach',
          [
            [0, 0],
            [0.045, 0],
            [0, 0.08],
          ],
          -0.006,
          0.006,
        ),
      );
    }
  }
  g.box('mach', 0.32, 0.02, 0.25, cx, by - 0.15, z0 + 0.2, 0.005);
  g.at(up(cx, by - 0.14, z0 + 0.2), () => {
    for (const k of [-1, 1]) for (const v of [-0.09, 0, 0.09]) heavy(g, k * 0.145, v, 0, 0.009);
  });
  const yb2 = by + 0.05;
  for (const [za, zb, flip] of [
    [posts[1], posts[2], 0],
    [posts[2], posts[3], 1],
  ]) {
    for (const k of [-1, 1]) {
      const xa = cx + k * (span / 2 - (k < 0 ? 0.34 : 0.14)),
        xb = cx + k * 0.16;
      const a = [flip ? xa : xb, yb2, za + 0.04],
        b = [flip ? xb : xa, yb2, zb - 0.04],
        d = norm(sub(b, a)),
        e = 0.1;
      if ([0.2, 0.4, 0.6, 0.8].some((t) => shades(lerp3(a, b, t), 0.03))) continue;
      strut(g, madd(a, d, e), madd(b, d, -e), 0.024, Y, { back: e + 0.02 });
    }
  }
  for (const z of [posts[2], posts[3], z1 - 0.08])
    for (const k of [-1, 1])
      g.at(M(T(cx + k * 0.3, by + 0.06, z - 0.04), RY(PI)), () => {
        slab(g, K.hm('milled', 'mach'), rect(0.2, 0.1, 0.015), -0.001, 0.012, 0.004);
        for (const u of [-0.07, 0, 0.07]) for (const v of [-0.028, 0.028]) heavy(g, u, v, 0.011, 0.01);
      });
  g.at(up(cx, by + 0.1, z0 + 0.2), () => {
    slab(g, K.hm('milled', 'mach'), rect(0.27, 0.21, 0.03), -0.002, 0.014, 0.004);
    for (const [u, v] of [
      [-0.11, -0.08],
      [0.11, -0.08],
      [-0.11, 0.08],
      [0.11, 0.08],
      [0, -0.085],
      [0, 0.085],
      [-0.115, 0],
      [0.115, 0],
    ])
      heavy(g, u, v, 0.012, 0.01);
    g.at(RX(PI / 2), () => {
      g.cyl('machD', 0.065, 0.01, 0.03, 28);
      g.cyl('mach', 0.03, 0.03, 0.045, 6, { exact: true });
    });
  });
  for (const k of [-1, 1]) {
    const A = [k, 0, 0],
      B = [0, 0, 1],
      o = [cx + k * 0.13, by + 0.09, posts[0] + 0.04];
    if (cross(A, B)[1] > 0) gusset(g, o, A, B, 0.22, 0.18, 0.014, 'anod');
    else gusset(g, o, B, A, 0.18, 0.22, 0.014, 'anod');
  }
  const dz0 = posts[0],
    dz1 = posts[2];
  for (const [x, s] of [
    [x0, 1],
    [x1, -1],
  ]) {
    g.box('mach', 0.05, 0.012, dz1 - dz0, x + s * 0.075, 0.343, (dz0 + dz1) / 2, 0);
    g.at(up(x + s * 0.075, 0.349, 0), () => {
      for (let z = dz0 + 0.3; z < dz1 - 0.25; z += 0.3) heavy(g, 0, -z, 0, 0.01);
    });
  }
  for (const z of posts.slice(0, 3)) {
    g.box('mach', span - 0.2, 0.012, 0.06, cx, 0.344, z, 0);
    g.at(up(cx, 0.35, z), () => {
      for (let u = -0.4; u <= 0.41; u += 0.2) heavy(g, u, 0, 0, 0.01);
    });
  }
  for (const [x, s] of [
    [x0, -1],
    [x1, 1],
  ])
    for (const [z, k] of [
      [z0 + 0.03, 1],
      [z1 - 0.03, -1],
    ]) {
      g.at(M(T(x + s * 0.07, top - 0.2, z), RY((s * PI) / 2)), () => {
        slab(g, K.hm('milled', 'mach'), rect(0.07, 0.2, 0.012), -0.001, 0.01, 0.003);
        for (const v of [-0.07, 0, 0.07]) heavy(g, 0, v, 0.009, 0.011);
      });
    }
}

export function armJoints(g, { mount, mid, foot: f, rx, s, sy, zc, z2, top }) {
  const ax = (a, b) => {
    const c = cross(sub(b, a), Y);
    return len(c) < 0.05 * dist(a, b) ? Z : norm(c);
  };
  g.at(up(f[0], 0.03, f[2]), () => {
    slab(g, K.hm('milled', 'mach'), rect(0.28, 0.28, 0.06), 0, 0.02, 0.005);
    circleOf(g, 0.115, 8, 0.02, 0.012, heavy, PI / 8);
  });
  g.box('steelD', 0.29, 0.031, 0.29, f[0], 0.0155, f[2], 0.005);
  const d = norm(sub(mid, f));
  clevis(g, madd(f, d, 0.1), d, ax(f, mid), 0.045, 0.1);
  for (const [p, q, r] of [
    [mid, [rx + s * 0.06, 0.3, z2], 0.032],
    [lerp3(mid, f, 0.5), [rx, 0.3, zc], 0.034],
  ]) {
    const e = norm(sub(p, q));
    clevis(g, madd(q, e, 0.13), e, ax(q, p), r, 0.12);
    g.at(frameY(e, q), () => {
      g.cyl('machD', r * 1.3, 0.2, 0.225, 6, { exact: true, ch: 0 });
      g.lathe(
        'mach',
        [
          [r, 0.225],
          [r * 1.25, 0.25],
          [r * 1.25, 0.3],
          [r * 0.9, 0.31],
        ],
        18,
      );
    });
  }
  g.at(up(mount[0], sy + 0.1, zc), () => {
    slab(g, K.hm('milled', 'mach'), rect(0.17, 0.23, 0.025), -0.002, 0.014, 0.004);
    bolts4(g, 0.11, 0.17, 0.012, 0.011, heavy);
  });
  gusset(g, [rx + s * 0.03, sy - 0.07, zc], [s, 0, 0], [0, -1, 0], 0.16, 0.26, 0.02, K.hm('milled', 'mach'), true);
  for (const k of [-1, 1]) {
    const A = [s, 0, 0],
      B = [0, 0, k],
      o = [rx + s * 0.04, sy, zc + k * 0.06];
    if (cross(A, B)[1] > 0) gusset(g, o, A, B, 0.14, 0.2, 0.016);
    else gusset(g, o, B, A, 0.2, 0.14, 0.016);
  }
}
export function mastJoints(g, { knee, foot: f, f2, rx, s, D }) {
  const d = norm(sub(knee, f)),
    ax = norm(cross(d, Y));
  clevis(g, madd(f, d, 0.1), d, ax, 0.045, 0.1);
  const b0 = lerp3(knee, f, 0.45),
    e = norm(sub(b0, f2));
  clevis(g, madd(f2, e, 0.1), e, norm(cross(e, Y)), 0.026, 0.1);
  for (const q of [f, f2]) {
    g.at(up(q[0], q[1] + 0.06, q[2]), () => {
      slab(g, K.hm('milled', 'mach'), rect(0.13, 0.15, 0.02), -0.002, 0.012, 0.004);
      bolts4(g, 0.09, 0.11, 0.01, 0.009, heavy);
    });
    gusset(
      g,
      [rx + s * 0.03, q[1] - 0.05, q[2]],
      [s, 0, 0],
      [0, -1, 0],
      0.15,
      0.24,
      0.018,
      K.hm('milled', 'mach'),
      true,
    );
    flange(g, rx, D.rails.y - 0.24, q[2], 0.03, 0.15);
  }
}
