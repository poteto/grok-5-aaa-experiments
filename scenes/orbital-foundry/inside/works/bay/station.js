import {
  TAU,
  PI,
  D2R,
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
  clamp,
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
  xp,
  frameX,
  frameY,
  frameZ,
  rng,
  rrect,
  circle,
  bez,
  spline,
} from './geo.js';
import * as P from './props.js';
import * as E from './equip-kit.js';
import * as GR from './l2-gear.js';
import * as ES from './equip-stow.js';
import { fillet } from './geo.js';
const on = (g) => (E.level(g, [0, 0, 0], 0.5) ? 3 : 0);
export function hook(g, p, d, up = Z) {
  g.at(frameX(d, up, p), () => {
    const pts = rrect(0.07, 0.036, 0.016, 3, 0.03, 0).map(([x, y]) => [x, y, 0]);
    pts.push(pts[0]);
    E.swap(
      g,
      on(g),
      () => {
        g.tube('mach', pts, 0.0045, 6, { caps: false });
        g.box('gold', 0.02, 0.012, 0.012, 0.03, 0.018, 0, 0);
      },
      () => {
        const Q = fillet(
          [
            [0.004, -0.012, 0],
            [0.06, -0.02, 0],
            [0.066, 0.018, 0],
            [0.004, 0.012, 0],
            [0.004, -0.012, 0],
            [0.03, -0.0157, 0],
          ],
          0.012,
          4,
        );
        E.wire(g, 'mach', Q, 0.0045, 8, { up: Z });
        g.at(ES.along([0.022, 0.0145, 0], [1, 0.1, 0]), () =>
          g.at(RY(PI / 2), () => {
            E.knurl(g, 'gold', 0.0072, 0, 0.02, 10, 0.0008);
            E.rev(
              g,
              'gold',
              [
                [0.0072, 0.02],
                [0.004, 0.022],
              ],
              10,
            );
            E.rev(
              g,
              'gold',
              [
                [0.004, -0.002],
                [0.0072, 0],
              ],
              10,
            );
          }),
        );
        g.at(M(T(-0.006, 0, 0), RY(PI / 2)), () =>
          E.rev(
            g,
            'machD',
            [
              [0.004, -0.004],
              [0.008, -0.002],
              [0.008, 0.008],
              [0.005, 0.01],
            ],
            10,
          ),
        );
      },
    );
  });
}

export function tether(g, a, b, bow, mat = 'webY', w = 0.025) {
  if (!g.hi) return;
  const L = dist(a, b),
    c1 = add(lerp3(a, b, 0.3), bow),
    c2 = add(lerp3(a, b, 0.7), mul(bow, 0.8));
  const path = bez(a, c1, c2, b, 14);
  const lv = E.level(g, lerp3(a, b, 0.5), L / 2);
  E.swap(
    g,
    lv,
    () => g.strap(mat, path.slice(1, 14), w, (i, p) => norm([0.3 * Math.sin(i * 0.5), 0.4, 1]), 0.003),
    (s) => {
      const Q = bez(a, c1, c2, b, 42).slice(3, 40),
        up = (i) => norm([0.3 * Math.sin(i / 6), 0.4, 1]);
      E.webbing(g, mat, Q, w, up, 0.003, { lv: 2, both: true, seed: s });
      for (const seg of [Q.slice(0, 4), Q.slice(-4)])
        E.webbing(g, mat, seg, w * 1.04, (i) => up(seg[0] === Q[0] ? i : i + 33), 0.007, {
          lv: 1,
          both: true,
          seed: s,
        });
    },
  );
  hook(g, path[1], sub(path[0], path[1]));
  hook(g, path[13], sub(path[14], path[13]));
}
export function bungee(g, a, b, lift = 0.05, mat = 'cable') {
  if (!g.hi) return;
  const m = add(lerp3(a, b, 0.5), [0, 0, lift]);
  const bp = (n) =>
    bez(a, add(lerp3(a, b, 0.25), [0, 0, lift * 1.3]), add(lerp3(a, b, 0.75), [0, 0, lift * 1.3]), b, n);
  E.swap(
    g,
    E.level(g, m, 0.3),
    () => {
      g.tube(mat, bp(8), 0.005, 5);
      for (const p of [a, b]) g.box('mach', 0.02, 0.02, 0.015, ...p, 0);
    },
    () => {
      const Q = bp(24);
      E.wire(g, mat === 'cable' ? E.opt(g, 'cordD', mat) : mat, Q, 0.005, 8);
      for (const [p, q] of [
        [Q[0], Q[2]],
        [Q[24], Q[22]],
      ]) {
        E.rod(g, 'mach', p, q, 0.0075, 10);
        E.blk(g, 'anod', 0.03, 0.03, 0.012, p[0], p[1], p[2] - 0.012, 0.003);
        E.wire(
          g,
          'mach',
          Array.from({ length: 11 }, (_, i) => [
            p[0],
            p[1] + Math.cos((i / 10) * TAU) * 0.012,
            p[2] + 0.008 + Math.sin((i / 10) * TAU) * 0.012,
          ]),
          0.003,
          6,
        );
      }
    },
  );
}
export function velcroField(g, r, w, h, z, n = 10) {
  if (!g.hi) return;
  for (let i = 0; i < n; i++)
    g.at(M(T(r.r(-w / 2, w / 2), r.r(-h / 2, h / 2), z), RZ(r() < 0.7 ? 0 : r.r(-0.4, 0.4))), () => {
      const m = r() < 0.6 ? 'velcro' : 'velcroD',
        l = r.pick([0.03, 0.05, 0.08]);
      E.swap(
        g,
        on(g),
        () => g.box(m, l, 0.03, 0.004, 0, 0, 0.002, 0),
        (s) => E.blk(g, i % 3 ? m : E.opt(g, m === 'velcro' ? 'hook' : 'hookD', m), l, 0.03, 0.004, 0, 0, 0, 0.0015, s),
      );
    });
}
export function pistolTool(g) {
  g.c('plastic', 'x', 0.038, 0.22, 0, 0.05, 0, 16);
  g.c('machD', 'x', 0.03, 0.07, 0.14, 0.05, 0, 12);
  g.c('chrome', 'x', 0.011, 0.12, 0.23, 0.05, 0, 8);
  g.at(M(T(-0.04, -0.06, 0), RZ(-0.2)), () => {
    g.box('rubber', 0.048, 0.15, 0.042, 0, 0, 0, 0.012);
    g.box('plasticD', 0.09, 0.07, 0.065, 0, -0.1, 0, 0.01);
  });
  g.box('dark', 0.01, 0.04, 0.045, -0.112, 0.05, 0, 0);
  E.extra(g, on(g), () => {
    g.at(M(T(0.11, 0.05, 0), RY(PI / 2)), () => {
      E.knurl(g, 'machD', 0.034, 0.005, 0.035, 28, 0.0015);
      E.rev(
        g,
        'machD',
        [
          [0.034, 0.035],
          [0.03, 0.038],
        ],
        16,
      );
      E.rev(
        g,
        'machD',
        [
          [0.03, 0.002],
          [0.034, 0.005],
        ],
        16,
      );
      E.rev(
        g,
        'mach',
        [
          [0.03, 0.06],
          [0.02, 0.075],
          [0.012, 0.075],
        ],
        12,
      );
      E.prism(g, 'mach', 0.016, 0.16, 0.19, 6);
      E.rev(
        g,
        'anod',
        [
          [0.04, -0.2],
          [0.0405, -0.19],
          [0.039, -0.188],
        ],
        20,
      );
      E.rev(
        g,
        'anod',
        [
          [0.039, -0.03],
          [0.0405, -0.028],
          [0.0405, -0.01],
          [0.034, 0],
        ],
        20,
      );
    });
    g.at(M(T(-0.04, -0.06, 0), RZ(-0.2)), () => {
      if (E.opt(g, 'grip', null)) g.box('grip', 0.051, 0.09, 0.045, 0, -0.015, 0, 0.01);
      else for (let i = 0; i < 5; i++) g.box('rubberG', 0.052, 0.006, 0.046, 0, -0.05 + i * 0.018, 0, 0);
      g.box('plasticD', 0.02, 0.03, 0.02, 0.03, 0.045, 0, 0.004);
      for (const s of [-1, 1]) g.box('plasticG', 0.03, 0.015, 0.006, 0, -0.085, s * 0.034, 0);
    });
    g.at(T(-0.08, -0.2, 0), () =>
      E.wire(
        g,
        'mach',
        Array.from({ length: 13 }, (_, i) => [Math.cos((i / 12) * TAU) * 0.014, Math.sin((i / 12) * TAU) * 0.014, 0]),
        0.003,
        6,
        { up: Z },
      ),
    );
  });
}
function caddy(g, r) {
  if (GR.on(g)) return GR.wrap(g, 'caddy', [0, 0, 0], 0.3, () => caddy(g, r), {});
  const w = 0.56,
    h = 0.42,
    d = 0.15;
  g.box('anod', w, h, 0.012, 0, 0, 0.006, 0.003);
  g.box('foam', w - 0.03, h - 0.03, 0.03, 0, 0, 0.027, 0.005);
  for (const s of [-1, 1]) {
    g.box('anod', w, 0.012, d, 0, (s * h) / 2, d / 2, 0.003);
    g.box('anod', 0.012, h, d, (s * w) / 2, 0, d / 2, 0.003);
  }
  g.box('yellow', w, 0.02, 0.014, 0, -h / 2, d, 0.003);
  if (!g.hi) return;
  g.at(M(T(-0.1, 0.07, 0.09), RZ(0.05)), () => pistolTool(g));
  const lv = on(g);
  for (let i = 0; i < 6; i++)
    E.swap(
      g,
      lv,
      () => {
        g.c('chrome', 'z', 0.012 + i * 0.002, 0.05, -0.22 + i * 0.05, -0.15, 0.065, 12, { ch: 0 });
        g.c('dark', 'z', 0.007 + i * 0.0015, 0.052, -0.22 + i * 0.05, -0.15, 0.066, 6, { exact: true });
      },
      () => {
        const r = 0.012 + i * 0.002,
          ri = 0.007 + i * 0.0015,
          x = -0.22 + i * 0.05;
        E.rev(
          g,
          'chrome',
          [
            [r, 0.04],
            [r, 0.06],
            [r * 0.93, 0.063],
            [r, 0.066],
            [r, 0.088],
            [r * 0.93, 0.091],
            [ri * 1.05, 0.091],
          ],
          18,
          x,
          -0.15,
          0,
        );
        E.rev(
          g,
          'machD',
          [
            [ri * 1.05, 0.091],
            [ri, 0.07],
          ],
          6,
          x,
          -0.15,
          0,
          { crease: 0.1 },
        );
        E.rev(
          g,
          'dark',
          [
            [ri, 0.07],
            [0, 0.07],
          ],
          6,
          x,
          -0.15,
          0,
        );
      },
    );
  g.at(T(0.19, 0.1, 0.05), () =>
    E.swap(
      g,
      lv,
      () => {
        g.c('yellow', 'z', 0.05, 0.035, 0, 0, 0.01, 20);
        g.c('machD', 'z', 0.025, 0.045, 0, 0, 0.015, 12);
      },
      () => {
        E.rev(
          g,
          'yellow',
          [
            [0.046, -0.008],
            [0.05, -0.004],
            [0.05, 0.022],
            [0.045, 0.028],
            [0.026, 0.028],
          ],
          32,
        );
        E.rev(
          g,
          'dark',
          [
            [0.0505, 0.008],
            [0.0505, 0.011],
          ],
          32,
        );
        E.knurl(g, 'machD', 0.025, 0.028, 0.036, 16, 0.002);
        E.rev(
          g,
          'machD',
          [
            [0.025, 0.036],
            [0.022, 0.039],
            [0, 0.039],
          ],
          20,
        );
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU + 0.4;
          E.screw(g, Math.cos(a) * 0.036, Math.sin(a) * 0.036, 0.028, 0.0035, 'mach', 2);
        }
        E.blk(g, 'machD', 0.02, 0.02, 0.02, 0.05, 0, 0.0, 0.003);
      },
    ),
  );
  g.box('chrome', 0.016, 0.16, 0.008, 0.14, -0.09, 0.05, 0.003);
  g.c('chrome', 'z', 0.022, 0.01, 0.14, -0.01, 0.05, 12);
  g.box('red', 0.025, 0.1, 0.025, 0.21, -0.11, 0.055, 0.008);
  g.c('chrome', 'y', 0.005, 0.08, 0.21, -0.02, 0.055, 6);
  for (const y of [0.12, -0.07]) {
    const path = [
      [-w / 2, y, 0.1],
      [-0.15, y, 0.135],
      [0.1, y, 0.13],
      [w / 2, y, 0.1],
    ];
    E.swap(
      g,
      lv,
      () => g.strap('webO', path, 0.025, Z, 0.003),
      (s) => {
        E.webbing(g, 'webO', spline(path, 5), 0.025, Z, 0.003, { lv: 2, both: true, seed: s });
        g.at(T(0.02, y, 0.134), () => E.sideBuckle(g, 0.025, 2));
        for (const k of [-1, 1]) g.box('mach', 0.012, 0.04, 0.02, k * (w / 2 - 0.01), y, 0.1, 0.002);
      },
    );
  }
  E.extra(g, lv, () => {
    E.bezel(g, 'anod', w - 0.012, h - 0.012, 0, 0, d - 0.004, 0.016, 0.008, 0.003);
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        g.box('machD', 0.04, 0.04, 0.03, a * (w / 2 - 0.012), b * (h / 2 - 0.012), d - 0.012, 0.005);
        E.screw(g, a * (w / 2 - 0.012), b * (h / 2 - 0.012), d + 0.003, 0.005, 'mach', 2);
      }
    E.rev(
      g,
      'machD',
      [
        [0.014, 0.055],
        [0.013, 0.059],
        [0, 0.059],
      ],
      14,
      0.14,
      -0.01,
      0,
    );
    E.blk(g, E.opt(g, 'grip', 'rubber'), 0.022, 0.08, 0.014, 0.14, -0.13, 0.043, 0.004);
    g.at(M(T(0.21, -0.06, 0.055), RX(-PI / 2)), () => {
      E.rev(
        g,
        'chrome',
        [
          [0.009, 0],
          [0.009, 0.01],
          [0.005, 0.012],
        ],
        10,
      );
    });
    for (let i = 0; i < 4; i++) E.blk(g, 'rubber', 0.027, 0.006, 0.027, 0.21, -0.14 + i * 0.02, 0.0425);
    E.blk(g, 'machD', 0.3, 0.012, 0.012, -0.095, -0.15, 0.042, 0.002);
  });
}

function cover(g) {
  if (GR.on(g)) return GR.wrap(g, 'cover', [0, 0, 0], 0.3, () => cover(g), {});
  const w = 0.5,
    h = 0.4;
  g.plate(E.opt(g, 'milled', 'mach'), rrect(w, h, 0.035), 0, 0.014, 0.004);
  g.plate('foil', rrect(w - 0.07, h - 0.07, 0.02), 0.014, 0.024, 0.004);
  g.box('white', 0.27, 0.1, 0.006, -0.04, 0.07, 0.027, 0);
  P.label(g, 'svc', -0.04, 0.07, 0.0305, 0.26);
  if (!g.hi) return;
  const lv = on(g);
  for (let i = 0; i < 4; i++)
    for (const s of [-1, 1]) {
      const x = -0.18 + i * 0.12,
        y = s * (h / 2 - 0.018);
      E.swap(
        g,
        lv,
        () => {
          g.c('machD', 'z', 0.012, 0.012, x, y, 0.02, 10, { ch: 0 });
          g.c('chrome', 'z', 0.007, 0.024, x, y, 0.026, 6, { exact: true });
        },
        () => {
          E.rev(
            g,
            'machD',
            [
              [0.013, 0.014],
              [0.013, 0.022],
              [0.011, 0.026],
              [0.008, 0.026],
              [0.008, 0.022],
            ],
            16,
            x,
            y,
            0,
          );
          E.rev(
            g,
            'chrome',
            [
              [0.011, 0.026],
              [0.011, 0.028],
              [0.007, 0.028],
            ],
            14,
            x,
            y,
            0,
          );
          E.prism(g, 'chrome', 0.0085, 0.028, 0.038, 6, x, y, i);
          E.rev(
            g,
            'dark',
            [
              [0.003, 0.0385],
              [0, 0.0385],
            ],
            6,
            x,
            y,
            0,
          );
        },
      );
    }
  E.extra(g, lv, () => {
    const Q = rrect(w - 0.08, h - 0.08, 0.018, 3).map(([x, y]) => [x, y, 0.025]);
    Q.push(Q[0]);
    E.webbing(g, 'webT', Q, 0.014, Z, 0.002, { lv: 1 });
    E.screws4(g, 0.25, 0.085, 0.03, 0.003, 'mach', 1, -0.04, 0.07);
    E.rev(
      g,
      'brass',
      [
        [0.031, 0.024],
        [0.031, 0.04],
        [0.028, 0.046],
        [0.02, 0.046],
        [0.018, 0.044],
      ],
      28,
      0.14,
      -0.07,
      0,
    );
    E.rev(
      g,
      'dark',
      [
        [0.018, 0.0465],
        [0, 0.0465],
      ],
      20,
      0.14,
      -0.07,
      0,
    );
    for (let i = 0; i < 7; i++) {
      const a = (i / 6) * TAU,
        rr = i === 6 ? 0 : 0.01;
      E.rev(
        g,
        'gold',
        [
          [0.0018, 0.046],
          [0.0018, 0.05],
          [0, 0.05],
        ],
        5,
        0.14 + Math.cos(a) * rr,
        -0.07 + Math.sin(a) * rr,
        0,
      );
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++)
        E.blk(g, 'red', 0.044, 0.006, 0.004, s * 0.15, h / 2 - 0.02 + i * 0.014, 0.0475, 0.0015);
      for (const k of [-1, 1])
        E.rod(
          g,
          'machD',
          [s * 0.15 + k * 0.04, h / 2 + 0.03, 0.03],
          [s * 0.15 + k * 0.046, h / 2 + 0.03, 0.03],
          0.013,
          10,
        );
    }
  });
  for (const s of [-1, 1]) {
    g.c('machD', 'z', 0.012, 0.012, s * (w / 2 - 0.018), 0, 0.02, 10, { ch: 0 });
  }
  P.handrail(g, [-0.12, -0.08, 0.07], [0.04, -0.08, 0.07], Z, { off: 0.046, r: 0.01 });
  g.c('brass', 'z', 0.03, 0.02, 0.14, -0.07, 0.034, 16);
  g.c('dark', 'z', 0.018, 0.022, 0.14, -0.07, 0.035, 12);
  P.label(g, 'warn', 0.15, 0.07, 0.026, 0.06);
  for (const s of [-1, 1]) {
    g.box('red', 0.06, 0.08, 0.025, s * 0.15, h / 2 + 0.005, 0.035, 0.006);
    g.box('machD', 0.07, 0.05, 0.1, s * 0.15, h / 2 + 0.03, -0.03, 0.006);
    g.c('chrome', 'x', 0.01, 0.08, s * 0.15, h / 2 + 0.03, 0.03, 8);
  }
}

function reel(g, r) {
  if (GR.on(g)) return GR.wrap(g, 'reel', [0, 0, 0], 0.3, () => reel(g, r), {});
  const R = 0.24,
    W = 0.2,
    lv = on(g);
  g.at(RZ(-PI / 2), () => {
    g.cyl('machD', 0.1, -W / 2, W / 2, 20);
    for (const s of [-1, 1])
      E.swap(
        g,
        lv,
        () => {
          g.ring('anod', R - 0.03, R, (s * W) / 2 - 0.008, (s * W) / 2 + 0.008, 36);
          g.cyl('anod', 0.08, (s * W) / 2 - 0.01, (s * W) / 2 + 0.01, 20);
          for (let i = 0; i < 5; i++)
            g.at(RY((i / 5) * TAU), () =>
              g.box('anod', R - 0.08, 0.012, 0.035, (R + 0.06) / 2 - 0.01, (s * W) / 2, 0, 0.003),
            );
        },
        () => {
          const y = (s * W) / 2;
          g.lathe(
            'anod',
            [
              [R - 0.03, y - 0.006],
              [R - 0.027, y - 0.008],
              [R - 0.006, y - 0.008],
              [R, y - 0.012],
              [R + 0.003, y - 0.008],
              [R + 0.003, y + 0.008],
              [R, y + 0.012],
              [R - 0.006, y + 0.008],
              [R - 0.027, y + 0.008],
              [R - 0.03, y + 0.006],
              [R - 0.03, y - 0.006],
            ],
            64,
            { exact: true },
          );
          g.lathe(
            'anod',
            [
              [0, y - 0.01],
              [0.077, y - 0.01],
              [0.08, y - 0.007],
              [0.08, y + 0.007],
              [0.077, y + 0.01],
              [0, y + 0.01],
            ],
            40,
            { exact: true },
          );
          g.at(M(T(0, y, 0), RX((-s * PI) / 2)), () => {
            for (let i = 0; i < 5; i++)
              g.at(RZ((i / 5) * TAU), () => {
                g.plate(
                  'anod',
                  [
                    [0.07, -0.024],
                    [R - 0.025, -0.014],
                    [R - 0.025, 0.014],
                    [0.07, 0.024],
                  ],
                  -0.006,
                  0.006,
                  0.002,
                );
                g.plate(
                  'anod',
                  [
                    [0.085, -0.006],
                    [R - 0.04, -0.004],
                    [R - 0.04, 0.004],
                    [0.085, 0.006],
                  ],
                  0.006,
                  0.011,
                  0.002,
                );
                E.screw(g, R - 0.016, 0, 0.008, 0.005, 'mach', 2);
              });
            for (let i = 0; i < 6; i++) {
              const a = (i / 6) * TAU + 0.3;
              E.screw(g, Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0.01, 0.006, 'mach', 3);
            }
            E.rev(
              g,
              'machD',
              [
                [0.042, 0.01],
                [0.042, 0.018],
                [0.038, 0.022],
                [0.025, 0.022],
              ],
              24,
            );
          });
        },
      );
    if (g.hi) {
      const pts = [],
        turns = 5;
      for (let i = 0; i <= turns * 20; i++) {
        const t = i / (turns * 20),
          a = t * turns * TAU;
        pts.push([Math.cos(a) * 0.185, lerp(-W / 2 + 0.025, W / 2 - 0.025, t), Math.sin(a) * 0.185]);
      }
      E.swap(
        g,
        lv,
        () => g.tube('hose', pts, 0.019, 8),
        (sd) => {
          const Q = [],
            N = turns * 48;
          for (let i = 0; i <= N; i++) {
            const t = i / N,
              a = t * turns * TAU;
            Q.push([Math.cos(a) * 0.185, lerp(-W / 2 + 0.025, W / 2 - 0.025, t), Math.sin(a) * 0.185]);
          }
          E.wire(g, 'hose', Q, 0.019, 14, { seed: sd, up: Y });
        },
      );
      g.cyl('hose', 0.17, -W / 2 + 0.01, W / 2 - 0.01, 24, { caps: false });
    } else g.cyl('hose', 0.2, -W / 2, W / 2, 16);
    g.cyl('chrome', 0.025, -W / 2 - 0.08, W / 2 + 0.06, 12);
    E.swap(
      g,
      lv,
      () => g.cyl('machD', 0.06, -W / 2 - 0.14, -W / 2 - 0.06, 18),
      (sd) => {
        const y0 = -W / 2 - 0.14;
        g.lathe(
          'machD',
          [
            [0, y0],
            [0.052, y0],
            [0.06, y0 + 0.008],
            [0.06, y0 + 0.03],
            [0.057, y0 + 0.032],
            [0.057, y0 + 0.036],
            [0.06, y0 + 0.038],
            [0.06, y0 + 0.074],
            [0.055, y0 + 0.08],
            [0, y0 + 0.08],
          ],
          40,
          { exact: true, seed: sd },
        );
        g.at(M(T(0, y0, 0), RX(PI / 2)), () => {
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * TAU;
            E.screw(g, Math.cos(a) * 0.042, Math.sin(a) * 0.042, 0, 0.0045, 'mach', 2);
          }
          E.knob(g, 0, 0, 0, 0.022, 0.018, 'machD', 3);
        });
        g.at(M(T(0, W / 2 + 0.05, 0), RX(-PI / 2)), () => {
          E.prism(g, 'mach', 0.034, 0, 0.016, 6);
          E.rev(
            g,
            'chrome',
            [
              [0.018, 0.016],
              [0.018, 0.024],
              [0, 0.026],
            ],
            14,
          );
        });
      },
    );
  });
  for (const s of [-1, 1]) {
    g.box('darkG', 0.02, 0.1, 0.3, s * (W / 2 + 0.04), 0, -0.13, 0.005);
  }
  g.box('darkG', W + 0.14, 0.3, 0.02, 0, 0, -0.27, 0.005);
  E.extra(g, lv, () => {
    E.screws4(g, W + 0.11, 0.26, -0.26, 0.007, 'mach', 2);
    for (const s of [-1, 1])
      g.at(M(T(s * (W / 2 + 0.05), 0, 0), RY((s * PI) / 2)), () => {
        E.rev(
          g,
          'machD',
          [
            [0.045, 0],
            [0.045, 0.006],
            [0.04, 0.01],
            [0.026, 0.01],
          ],
          24,
        );
        for (const k of [-1, 1]) E.screw(g, s * 0.2, k * 0.03, 0, 0.006, 'mach', 2);
      });
  });
}
function quickDisconnect(g) {
  E.swap(
    g,
    on(g),
    () => {
      g.cyl('mach', 0.026, 0, 0.05, 6, { exact: true });
      g.cyl('green', 0.034, 0.05, 0.12, 16);
      g.cyl('mach', 0.028, 0.12, 0.15, 16);
      g.cyl('red', 0.038, 0.15, 0.21, 16);
      g.cyl('red', 0.022, 0.21, 0.225, 12);
    },
    () =>
      g.at(RX(-PI / 2), () => {
        E.rev(
          g,
          'mach',
          [
            [0.02, -0.03],
            [0.023, -0.026],
            [0.023, -0.016],
            [0.0215, -0.014],
            [0.023, -0.012],
            [0.023, 0.01],
          ],
          20,
        );
        E.rev(
          g,
          'mach',
          [
            [0.02, 0.01],
            [0.03, 0.01],
          ],
          6,
        );
        E.prism(g, 'mach', 0.03, 0.01, 0.036, 6);
        E.rev(
          g,
          'mach',
          [
            [0.026, 0.036],
            [0.026, 0.05],
          ],
          20,
        );
        E.rev(
          g,
          'green',
          [
            [0.026, 0.05],
            [0.032, 0.05],
            [0.034, 0.054],
            [0.034, 0.066],
          ],
          28,
        );
        E.knurl(g, 'green', 0.0342, 0.066, 0.104, 36, 0.0009);
        E.rev(
          g,
          'green',
          [
            [0.034, 0.104],
            [0.034, 0.116],
            [0.031, 0.12],
            [0.027, 0.12],
          ],
          28,
        );
        E.rev(
          g,
          'mach',
          [
            [0.028, 0.12],
            [0.028, 0.13],
            [0.026, 0.132],
            [0.026, 0.138],
            [0.028, 0.14],
            [0.028, 0.15],
          ],
          28,
        );
        E.rev(
          g,
          'red',
          [
            [0.028, 0.15],
            [0.036, 0.15],
            [0.038, 0.154],
            [0.038, 0.165],
          ],
          28,
        );
        E.knurl(g, 'red', 0.0382, 0.165, 0.198, 32, 0.0011);
        E.rev(
          g,
          'red',
          [
            [0.038, 0.198],
            [0.038, 0.206],
            [0.034, 0.21],
            [0.023, 0.21],
            [0.022, 0.222],
            [0.019, 0.225],
            [0, 0.225],
          ],
          28,
        );
        E.wire(
          g,
          'braid',
          bez([0.036, 0, 0.158], [0.09, 0.03, 0.15], [0.09, 0.03, 0.06], [0.026, 0, 0.043], 12),
          0.0018,
          5,
        );
      }),
  );
  if (g.hi)
    g.at(M(T(0.035, 0.2, 0.01), RZ(-1.1)), () => {
      g.box('red', 0.2, 0.05, 0.003, 0.1, 0, 0, 0);
      P.label(g, 'tag', 0.1, 0, 0.002, 0.2);
    });
}
function display(g, w = 0.56) {
  if (GR.on(g)) return GR.wrap(g, 'display', [0, 0, 0], 0.4, () => display(g, w), { w });
  const h = w / 1.6;
  g.box('plasticD', w + 0.06, h + 0.06, 0.04, 0, 0, -0.02, 0.01);
  g.box('dark', w + 0.01, h + 0.01, 0.004, 0, 0, 0.001, 0);
  P.label(g, 'scr2', 0, 0, 0.004, w);
  if (g.hi) {
    for (const s of [-1, 1])
      P.handrail(g, [s * (w / 2 + 0.07), -h * 0.35, 0.03], [s * (w / 2 + 0.07), h * 0.35, 0.03], Z, {
        off: 0.06,
        r: 0.012,
        mat: 'anod',
      });
    const lv = on(g);
    for (let i = 0; i < 5; i++) {
      const m = i === 4 ? 'ledA' : 'plasticG';
      E.swap(
        g,
        lv,
        () => g.box(m, 0.03, 0.012, 0.008, -0.12 + i * 0.06, -h / 2 - 0.016, 0.003, 0),
        () => E.button(g, m, 0.03, 0.011, -0.12 + i * 0.06, -h / 2 - 0.017, 0, 0.008),
      );
    }
    E.extra(g, lv, () => {
      E.bezel(g, 'plasticD', w + 0.002, h + 0.002, 0, 0, 0, 0.006, 0.008, 0.002);
      E.screws4(g, w + 0.034, h + 0.034, 0, 0.0045, 'mach', 2);
      for (const s of [-1, 1])
        for (const t of [-1, 1]) {
          g.box('rubberG', 0.03, 0.03, 0.046, s * (w / 2 + 0.02), t * (h / 2 + 0.02), -0.02, 0.006);
          g.box('anod', 0.05, 0.05, 0.012, s * (w / 2 + 0.045), t * h * 0.35, -0.036, 0.003);
        }
    });
  }
}
function checklist(g) {
  g.box('anod', 0.25, 0.35, 0.008, 0, 0, 0.004, 0.002);
  P.label(g, 'check', 0, -0.01, 0.0095, 0.22);
  E.swap(
    g,
    on(g),
    () => {
      g.box('machD', 0.1, 0.03, 0.02, 0, 0.165, 0.015, 0.004);
      g.rod('plasticD', [0.14, -0.08, 0.015], [0.14, 0.06, 0.015], 0.007, 8);
    },
    () => {
      for (let i = 0; i < 3; i++)
        E.blk(g, 'white', 0.22, 0.314, 0.0004, i * 0.0012, -0.01 - i * 0.001, 0.008 + i * 0.0004);
      E.blk(g, 'machD', 0.11, 0.03, 0.004, 0, 0.16, 0.008, 0.001);
      g.at(M(T(0, 0.16, 0.012), RY(PI / 2)), () =>
        g.plate(
          'machD',
          [
            [0, -0.02],
            [-0.004, -0.02],
            [-0.014, 0.005],
            [-0.012, 0.016],
            [0, 0.016],
          ],
          -0.05,
          0.05,
          0.0015,
        ),
      );
      E.rod(g, 'chrome', [-0.055, 0.168, 0.02], [0.055, 0.168, 0.02], 0.004, 8);
      E.wire(
        g,
        'chrome',
        fillet(
          [
            [-0.03, 0.165, 0.026],
            [-0.03, 0.2, 0.03],
            [0.03, 0.2, 0.03],
            [0.03, 0.165, 0.026],
          ],
          0.01,
          3,
        ),
        0.0025,
        6,
      );
      for (const s of [-1, 1]) E.screw(g, s * 0.04, 0.172, 0.012, 0.003, 'mach', 1);
      g.at(M(T(0.14, -0.08, 0.015), RX(-PI / 2)), () => {
        E.rev(
          g,
          'chrome',
          [
            [0.001, 0],
            [0.006, 0.016],
          ],
          10,
        );
        E.rev(
          g,
          E.opt(g, 'grip', 'rubber'),
          [
            [0.0065, 0.016],
            [0.007, 0.05],
          ],
          10,
          0,
          0,
          0,
          { axial: true },
        );
        E.rev(
          g,
          'plasticD',
          [
            [0.007, 0.05],
            [0.007, 0.135],
            [0.005, 0.14],
            [0, 0.14],
          ],
          10,
        );
        E.rev(
          g,
          'chrome',
          [
            [0.0074, 0.1],
            [0.0074, 0.106],
          ],
          10,
        );
      });
      E.blk(g, 'chrome', 0.004, 0.04, 0.002, 0.14, 0.035, 0.023);
      E.blk(g, 'webD', 0.03, 0.02, 0.016, 0.138, -0.01, 0.008, 0.003);
      E.wire(
        g,
        E.cord(g, true),
        bez([0.14, 0.06, 0.015], [0.2, 0.1, 0.03], [0.18, 0.2, 0.03], [0.12, 0.16, 0.01], 10),
        0.0018,
        5,
      );
    },
  );
}

export function station(g, r, ox, oy, wallZ, zf) {
  E.reseed();
  const top = -oy - 0.06,
    bot = -1.82,
    zb = -0.22;
  const x0 = -0.95,
    x1 = 1.55,
    xm = 0.75;
  const board = (a, b, xs) => {
    g.bb('panelD', a, bot, zb - 0.03, b, top, zb, 0.006);
    for (const y of [top, bot]) P.ext(g, [a, y, zb], [b, y, zb], 0.05, Y, 'alu');
    for (const x of xs) P.ext(g, [x, bot, zb + 0.005], [x, top, zb + 0.005], 0.045, Z, 'alu');
    for (const x of [a + 0.05, b - 0.05])
      for (const y of [top, bot]) g.beam('steelD', [x, y, zb], [x, y, g.wallZ(x, y, wallZ - 0.2)], 0.05, 0.05);
    E.extra(g, E.level(g, [(a + b) / 2, (top + bot) / 2, zb], 1), () => {
      for (const x of xs)
        for (const [y, sy] of [
          [bot, 1],
          [top, -1],
        ])
          for (const sx of [-1, 1])
            if (x + sx * 0.1 > a - 0.01 && x + sx * 0.1 < b + 0.01)
              ES.corner(g, x - sx * 0.02, y - sy * 0.02, zb + 0.028, sx, sy, 'anod', 3);
      for (let x = a + 0.15; x < b - 0.1; x += 0.25)
        for (const y of [top - 0.045, bot + 0.045]) E.screw(g, x, y, zb, 0.005, 'mach', 2);
    });
  };
  board(x0, xm, [x0, 0.0, xm]);
  const rx = -0.6,
    ry = top - 0.36,
    rz = zb + 0.29;
  g.at(M(T(rx, ry, rz), RY(0.75)), () => reel(g, r));
  GR.piece(
    g,
    'manifold',
    [-0.2, top - 0.22, zb],
    0.3,
    () => {
      g.box('panel', 0.3, 0.3, 0.12, -0.2, top - 0.22, zb + 0.06, 0.01);
      if (g.hi) {
        const lv = E.level(g, [-0.2, top - 0.22, zb], 0.5) ? 3 : 0;
        for (const s of [-1, 1])
          g.at(T(-0.2 + s * 0.07, top - 0.17, zb + 0.12), () => {
            E.swap(
              g,
              lv,
              () => g.c('chrome', 'z', 0.045, 0.03, 0, 0, 0.015, 20),
              () => {
                E.rev(
                  g,
                  'machD',
                  [
                    [0.056, 0],
                    [0.056, 0.004],
                    [0.045, 0.005],
                  ],
                  32,
                );
                for (let i = 0; i < 3; i++) {
                  const a = (i / 3) * TAU + PI / 2;
                  E.screw(g, Math.cos(a) * 0.051, Math.sin(a) * 0.051, 0.004, 0.003, 'mach', 1);
                }
                E.rev(
                  g,
                  'chrome',
                  [
                    [0.045, 0.004],
                    [0.045, 0.03],
                  ],
                  36,
                );
                E.gaugeRim(g, 0.038, 0.031, 3);
              },
            );
            g.to(0, 0, 0.031, () => P.disc(g, 'gauge', 0.038));
          });
        E.extra(g, lv, () =>
          g.to(-0.2, top - 0.22, zb + 0.12, () => {
            E.screws4(g, 0.26, 0.26, 0, 0.006, 'mach', 3);
            E.bezel(g, 'machD', 0.27, 0.27, 0, 0, -0.0005, 0.004, 0.002);
            E.bezel(g, 'anod', 0.3, 0.1, 0, -0.2, -0.12, 0.006, 0.006, 0.0015);
            for (const s of [-1, 1])
              g.at(M(T(s * 0.08, 0.15, -0.06), RX(-PI / 2)), () => {
                E.rev(
                  g,
                  'machD',
                  [
                    [0.028, 0],
                    [0.028, 0.006],
                    [0.016, 0.008],
                  ],
                  16,
                );
                E.prism(g, 'mach', 0.022, 0.008, 0.026, 6);
              });
            E.wire(
              g,
              'steel',
              fillet(
                [
                  [-0.065, -0.08, 0.03],
                  [-0.1, -0.08, 0.03],
                  [-0.1, -0.08, 0],
                ],
                0.015,
                4,
              ),
              0.012,
              10,
            );
            E.wire(
              g,
              'steel',
              fillet(
                [
                  [0.025, -0.08, 0.03],
                  [0.1, -0.08, 0.03],
                  [0.1, -0.08, 0],
                ],
                0.015,
                4,
              ),
              0.012,
              10,
            );
            for (const s of [-1, 1])
              E.rev(
                g,
                'machD',
                [
                  [0.022, 0],
                  [0.022, 0.005],
                  [0.012, 0.008],
                ],
                14,
                s * 0.1,
                -0.08,
                0,
              );
          }),
        );
        P.valve(g, [-0.22, top - 0.3, zb + 0.15], X, Z, 0.018, 'green');
      }
    },
    { x: -0.2, y: top - 0.22, z: zb },
  );
  if (g.hi) {
    const lv = E.level(g, [-0.2, top - 0.22, zb], 0.5) ? 3 : 0;
    P.label(g, 'reel', -0.2, top - 0.42, zb + 0.004, 0.3);
    const qd = [-0.2, bot + 0.2, zb + 0.22];
    const HP = [
      [rx + 0.05, ry - 0.19, rz + 0.08],
      [rx + 0.1, bot + 0.12, rz + 0.15],
      [rx + 0.3, bot + 0.06, rz + 0.12],
      [qd[0], qd[1] - 0.08, qd[2]],
      qd,
    ];
    GR.piece(g, 'hose', HP[2], 0.4, () =>
      E.swap(
        g,
        lv,
        () => g.tube('hose', spline(HP, 8), 0.019, 10),
        (s) => {
          const Q = spline(HP, 16);
          E.wire(g, 'hose', Q, 0.019, 16, { seed: s });
          const tail = Q.slice(-7, -1);
          E.wire(g, 'rubber', tail, (t) => 0.0205 + 0.003 * t + (Math.round(t * 5) % 2) * 0.0015, 14);
        },
      ),
    );
    g.at(T(qd), () =>
      GR.piece(g, 'qd', [0, 0.1, 0], 0.2, () => {
        quickDisconnect(g);
        g.box('machD', 0.1, 0.035, 0.03, 0, 0.085, -0.045, 0.005);
        g.rod('anod', [0, 0.085, -0.05], [0, 0.085, -0.22], 0.015, 8);
        E.extra(g, lv, () => {
          for (const s of [-1, 1]) {
            g.box('machD', 0.01, 0.03, 0.05, s * 0.04, 0.085, -0.01, 0.003);
            E.screw(g, s * 0.04, 0.085, 0.015, 0.004, 'mach', 1);
          }
          E.rev(
            g,
            E.opt(g, 'milled', 'anod'),
            [
              [0.04, 0],
              [0.04, 0.008],
              [0.02, 0.014],
            ],
            20,
            0,
            0.085,
            -0.22,
          );
          for (let i = 0; i < 4; i++) {
            const a = (i / 4) * TAU + 0.78;
            E.screw(g, Math.cos(a) * 0.031, 0.085 + Math.sin(a) * 0.031, -0.212, 0.004, 'mach', 1);
          }
        });
      }),
    );
    for (const s of [-1, 1])
      P.line(
        g,
        [
          [-0.2 + s * 0.08, top - 0.07, zb + 0.06],
          [-0.2 + s * 0.08, top + 0.02, zb + 0.06],
          [-0.2 + s * 0.08, top + 0.04, zb - 0.2],
        ],
        0.014,
        'steel',
      );
    g.at(M(T(-0.62, bot + 0.17, zb + 0.1), RZ(-0.06)), () =>
      P.bag(g, 0.4, 0.24, 0.18, { r, mat: 'bagG', web: 'webD', back: false }),
    );
  }
  g.at(M(T(0.375, top - 0.3, zb + 0.2), RX(-0.25)), () => display(g, 0.54));
  GR.piece(g, 'mount', [0.4, top - 0.4, zb], 0.4, () => {
    g.rod('anod', [0.375, top - 0.3, zb], [0.375, top - 0.3, zb + 0.17], 0.03, 12);
    g.box('darkG', 0.2, 0.16, 0.03, 0.375, top - 0.3, zb + 0.015, 0.005);
    E.extra(g, E.level(g, [0.4, top - 0.3, zb], 0.5), () => {
      E.screws4(g, 0.17, 0.13, zb + 0.03, 0.007, 'mach', 2, 0.375, top - 0.3);
      g.at(frameZ([0.3, -1, -0.6], Z, [0.4, top - 0.47, zb + 0.16]), () => E.connector(g, 0, 0, -0.03, 0.02, 3));
      g.at(frameZ([-0.5, 1, 0], Z, [0.55, bot + 0.43, zb + 0.05]), () => E.connector(g, 0, 0, -0.03, 0.02, 3));
      E.screws4(g, 0.22, 0.32, zb + 0.028, 0.003, 'mach', 1, 0.2, bot + 0.26);
    });
  });
  g.at(M(T(0.2, bot + 0.26, zb + 0.02), RZ(0.06)), () => checklist(g));
  g.to(0.55, bot + 0.3, zb + 0.14, () => P.unit(g, 0.3, 0.26, 0.13, { r, kind: 1, mat: 'darkG' }));
  if (g.hi) {
    g.to(0.55, bot + 0.09, zb, () => velcroField(g, r, 0.25, 0.06, 0, 5));
    P.cables(
      g,
      [
        [0.4, top - 0.45, zb + 0.15],
        [0.45, top - 0.6, zb + 0.05],
        [0.55, bot + 0.43, zb + 0.05],
      ],
      Z,
      { r, n: 3 },
    );
  }
  g.at(M(T(xm, 0, zb), RY(-0.3), T(-xm, 0, -zb)), () => {
    board(xm, x1, [x1]);
    const cx = 1.15,
      cy = top - 0.3;
    g.at(M(T(cx, cy, zb + 0.1), RZ(-0.1), RY(-0.1)), () => cover(g));
    g.at(M(T(cx, bot + 0.27, zb + 0.01)), () => caddy(g, r));
    tether(g, [cx - 0.24, cy - 0.15, zb + 0.14], [0.62, -oy + 0.02, zf - 0.05], [-0.05, -0.2, 0.25], 'webY');
    tether(g, [cx + 0.1, bot + 0.35, zb + 0.12], [x1, bot + 0.6, zb + 0.05], [0.1, 0.15, 0.2], 'webB', 0.02);
    P.handrail(g, [x1 + 0.02, bot + 0.15, zb + 0.12], [x1 + 0.02, top - 0.15, zb + 0.12], Z, { off: 0.12 });
    g.at(M(T(x1 + 0.05, top + 0.12, zb + 0.25), RX(0.7), RY(-0.3)), () => P.workLight(g, 0.36));
    g.pipe(
      'anod',
      [
        [x1, top, zb],
        [x1 + 0.05, top + 0.14, zb + 0.1],
        [x1 + 0.05, top + 0.14, zb + 0.25],
      ],
      0.014,
      0.05,
      8,
    );
  });
  const sx = ox + 0.42;
  g.at(M(T(sx, -0.05, zb - 0.2), RY(-0.25)), () => {
    g.box('panelM', 0.62, 1.2, 0.025, 0, 0, 0, 0.005);
    for (const s of [-1, 1]) P.ext(g, [s * 0.31, -0.62, 0], [s * 0.31, 0.62, 0], 0.04, Z);
    for (const s of [-1, 1])
      for (const t of [-1, 1])
        g.beam('steelD', [s * 0.3, t * 0.55, 0], [s * 0.3, t * 0.55, g.wallZ(s * 0.3, t * 0.55, -0.3)], 0.04);
    g.box('white', 0.5, 0.17, 0.01, 0, 0.45, 0.018, 0);
    P.label(g, 'berth', 0, 0.45, 0.024, 0.48);
    E.extra(g, on(g), () => {
      E.screws4(g, 0.48, 0.15, 0.023, 0.004, 'mach', 1, 0, 0.45);
      E.screws4(g, 0.54, 1.14, 0.0125, 0.007, 'mach', 2);
      for (const s of [-1, 1]) {
        E.rod(g, 'anod', [s * 0.28, -0.5, 0.012], [s * 0.28, -0.5, 0.03], 0.008, 8);
        E.blk(g, 'anod', 0.03, 0.04, 0.006, s * 0.28, -0.5, 0.0125, 0.002);
      }
    });
    if (g.hi) {
      g.to(0, -0.1, 0.013, () => velcroField(g, r, 0.5, 0.8, 0, 16));
      g.at(M(T(-0.08, 0.12, 0.1), RZ(0.1)), () =>
        P.bag(g, 0.32, 0.26, 0.16, { r, mat: 'bag', web: 'webD', back: false }),
      );
      bungee(g, [-0.29, 0.05, 0.02], [0.29, 0.2, 0.02], 0.17, 'cableB');
      g.at(M(T(0.02, -0.3, 0.08), RZ(-0.3)), () => pistolTool(g));
      bungee(g, [-0.29, -0.25, 0.02], [0.29, -0.3, 0.02], 0.11);
      for (let i = 0; i < 4; i++) hook(g, [-0.2 + i * 0.12, -0.5, 0.03], [0, -1, 0]);
      g.rod('anod', [-0.28, -0.5, 0.03], [0.28, -0.5, 0.03], 0.008, 8);
    }
  });
  P.handrail(g, [x0 - 0.02, bot + 0.1, zb + 0.14], [x0 - 0.02, bot + 0.55, zb + 0.14], Z, { off: 0.14 });
  return { light: [0.4, top - 0.2, zb + 0.75], aim: [0.4, bot + 0.4, zb] };
}
