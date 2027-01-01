import { PI, D2R, lerp, T, S, RX, RY, RZ, M, wall, azp, rrect, xp, sub, norm, cross, dot, dist } from './geo.js';
import * as P0 from './props.js';
import { wrap as l2wrap, rec as l2rec } from './l2-frame-rec.js';
import * as L2F from './l2-frame.js';
const P = l2wrap(P0);
import * as K from './structure-kit.js';
import * as DS from './structure-shell.js';
export const DOOR_IN = 3.86;
export const DOOR_W = 0.5;
const SKIN = 4.38;

function latch(g) {
  return l2rec(g, 'latch', [], () => latch_(g));
}
function latch_(g) {
  g.box('machD', 0.2, 0.2, 0.07, -0.2, 0, 0.035, 0.01);
  for (const s of [-1, 1]) g.box('mach', 0.16, 0.025, 0.11, -0.17, s * 0.055, 0.1, 0.005);
  g.c('chrome', 'y', 0.022, 0.17, -0.13, 0, 0.12, 12);
  g.at(M(T(-0.13, 0, 0.12), RY(-0.35)), () => {
    g.box('yellow', 0.24, 0.075, 0.055, 0.09, 0, 0, 0.012);
    g.box('yellow', 0.065, 0.075, 0.12, 0.19, 0, -0.045, 0.012);
    g.box('machD', 0.1, 0.06, 0.04, -0.07, 0, 0, 0.008);
    if (g.hi) g.c('chrome', 'y', 0.018, 0.1, 0.19, 0, -0.09, 10);
  });
  if (g.hi) {
    g.box('ledG', 0.03, 0.03, 0.008, -0.275, 0.06, 0.072, 0);
    P.bolt(g, -0.275, -0.07, 0.07, 0.009);
  }
  K.detail(g, 'door', () => DS.latch(g));
}

const nearCam = (cams, p) =>
  (cams || []).some((C) => {
    if (dist(C.position, p) > 3.2) return false;
    const f = norm(sub(C.target, C.position)),
      rt = norm(cross(f, C.up)),
      up = cross(rt, f),
      k = Math.tan((C.fov * D2R) / 2),
      d = sub(p, C.position),
      z = dot(d, f);
    return z > 0 && Math.abs(dot(d, rt)) < z * k * 1.78 + 0.35 && Math.abs(dot(d, up)) < z * k + 0.35;
  });
export function door(g, L, cams, o = {}) {
  return o.leaf ? door_(g, L, cams, o) : L2F.door(g, () => door_(g, L, cams, o), L.door, K.hm('jamb', 'frame'));
}
function door_(g, L, cams, o = {}) {
  const d = L.door,
    A0 = d.az - d.half,
    A1 = d.az + d.half,
    ro = L.ship.r,
    ri = DOOR_IN,
    W = DOOR_W;
  const deg = (m, r = ri) => m / r / D2R;
  const wa = deg(W),
    rm = 4.22,
    spl = 0.16,
    spa = deg(spl);
  const H = d.y1 - d.y0,
    ym = (d.y0 + d.y1) / 2;
  const body = 'frame',
    lip = 'mach';
  for (const [y, s] of [
    [d.y0, -1],
    [d.y1, 1],
  ]) {
    const sec = [
      [ro, y],
      [rm, y],
      [ri + 0.06, y + s * spl],
      [ri, y + s * (spl + 0.05)],
      [ri, y + s * W],
      [SKIN, y + s * W],
      [SKIN, y + s * 0.03],
      [ro, y + s * 0.03],
    ];
    g.arc(K.hm('jamb', body), sec, A0 - wa, A1 + wa);
    g.arc(
      lip,
      [
        [ro, y - s * 0.004],
        [rm + 0.02, y - s * 0.004],
        [rm + 0.02, y + s * 0.01],
        [ro, y + s * 0.01],
      ],
      A0,
      A1,
    );
    g.arc(
      'rubber',
      [
        [4.36, y - s * 0.016],
        [4.4, y - s * 0.016],
        [4.4, y],
        [4.36, y],
      ],
      A0,
      A1,
    );
    g.arc(
      'rubber',
      [
        [4.27, y - s * 0.012],
        [4.3, y - s * 0.012],
        [4.3, y],
        [4.27, y],
      ],
      A0,
      A1,
    );
    const t0 = 0.2,
      t1 = 0.45,
      at = (t) => [lerp(rm, ri + 0.06, t) - 0.003, y + s * spl * t - s * 0.006];
    const p = at(t0),
      q = at(t1);
    g.arc('haz', [p, q, [q[0] + 0.004, q[1] + s * 0.008], [p[0] + 0.004, p[1] + s * 0.008]], A0, A1);
    g.arc(
      'steelD',
      [
        [ri - 0.03, y + s * (W - 0.06)],
        [ri, y + s * (W - 0.06)],
        [ri, y + s * W],
        [ri - 0.03, y + s * W],
      ],
      A0 - wa,
      A1 + wa,
    );
  }
  for (const [a, s] of [
    [A0, -1],
    [A1, 1],
  ])
    g.at(M(RY(a * D2R), S(s, 1, 1)), () => {
      const sec = [
        [0, ro],
        [0, rm],
        [spl, ri + 0.06],
        [spl + 0.05, ri],
        [W, ri],
        [W, SKIN],
        [0.03, SKIN],
        [0.03, ro],
      ];
      const y0 = d.y0 - W,
        y1 = d.y1 + W;
      const prism = (mat, pts, ya, yb) => g.at(M(T(0, yb, 0), RX(PI / 2)), () => g.plate(mat, pts, 0, yb - ya));
      prism(K.hm('jamb', body), sec, y0, y1);
      prism(
        lip,
        [
          [-0.004, ro],
          [-0.004, rm + 0.02],
          [0.01, rm + 0.02],
          [0.01, ro],
        ],
        d.y0,
        d.y1,
      );
      prism(
        'rubber',
        [
          [-0.016, 4.36],
          [0, 4.36],
          [0, 4.4],
          [-0.016, 4.4],
        ],
        d.y0,
        d.y1,
      );
      prism(
        'rubber',
        [
          [-0.012, 4.27],
          [0, 4.27],
          [0, 4.3],
          [-0.012, 4.3],
        ],
        d.y0,
        d.y1,
      );
      const at = (t, o) => [lerp(0, spl, t) - o, lerp(rm, ri + 0.06, t) - o * 0.5];
      prism('haz', [at(0.2, 0.006), at(0.45, 0.006), at(0.45, -0.004), at(0.2, -0.004)], d.y0, d.y1);
      prism(
        'steelD',
        [
          [W - 0.06, ri - 0.03],
          [W, ri - 0.03],
          [W, ri],
          [W - 0.06, ri],
        ],
        y0,
        y1,
      );
      if (g.hi)
        for (let y = d.y0; y <= d.y1 + 0.01; y += H / 6)
          g.at(M(T(W, y, SKIN - 0.07), RX(PI / 2)), () =>
            g.plate(
              'steelD',
              [
                [0, 0],
                [0.22, 0],
                [0, -0.25],
              ],
              -0.01,
              0.01,
            ),
          );
    });
  for (const [a, s] of [
    [A0, -1],
    [A1, 1],
  ])
    for (const [y, t] of [
      [d.y0, -1],
      [d.y1, 1],
    ])
      g.at(M(wall(a, 4.3, y), S(-s, t, 1)), () => {
        const c = 0.42,
          pts = [
            [0.02, 0.02],
            [-c, 0.02],
          ];
        const nc = K.live(g) ? 24 : 8;
        for (let i = 1; i < nc; i++) {
          const q = ((i / nc) * PI) / 2;
          pts.push([-c + c * Math.sin(q), -c + c * Math.cos(q)]);
        }
        pts.push([0.02, -c]);
        g.plate(body, pts, -0.15, 0.3, 0.01);
      });
  const nJ = 6;
  for (const [a, s] of [
    [A0, -1],
    [A1, 1],
  ]) {
    const F = M(wall(a, ri, 0), S(s, 1, 1));
    g.at(F, () => {
      for (let i = 0; i < nJ; i++) {
        const y = lerp(d.y0 + 0.55, d.y1 - 0.55, i / (nJ - 1));
        if (nearCam(cams, xp(F, [-0.2, y, 0.1]))) continue;
        g.at(T(-0.12, y, 0), () => latch(g));
      }
      g.rod('chrome', [-0.41, d.y0 + 0.3, 0.06], [-0.41, d.y1 - 0.3, 0.06], 0.016, 10);
      for (let i = 0; i < nJ; i++) {
        const y = lerp(d.y0 + 0.55, d.y1 - 0.55, i / (nJ - 1));
        g.rod('anod', [-0.41, y, 0.06], [-0.41, y, 0.0], 0.03, 10);
        g.c('machD', 'y', 0.035, 0.08, -0.41, y, 0.06, 12);
      }
      g.c('machD', 'y', 0.07, 0.4, -0.41, d.y0 + 0.05, 0.09, 18);
      g.box('grey', 0.16, 0.2, 0.14, -0.41, d.y0 - 0.25, 0.07, 0.012);
    });
  }
  for (const y of [d.y0]) {
    const n = 5;
    for (let i = 0; i < n; i++) {
      const a = lerp(A0 + 8, A1 - 8, i / (n - 1));
      if ((L.deployer && azp(a, ri, 0)[0] < L.deployer.seat[0] + 1.0) || nearCam(cams, azp(a, ri, y))) continue;
      g.at(M(wall(a, ri, y - 0.12), RZ(PI / 2)), () => latch(g));
    }
  }
  K.detail(g, 'door', () => DS.door(g, L, (p) => nearCam(cams, p), !!o.leaf));
  if (!o.leaf) {
    drive(g, L, cams);
    return;
  }
  const tr = ri - 0.1,
    lap = 0.3,
    ly0 = d.y1 - lap,
    ly1 = ly0 + (H + 0.5) / 2;
  for (const [a, s] of [
    [A0, -1],
    [A1, 1],
  ])
    g.at(M(wall(a, tr, 0), S(s, 1, 1), T(-W - 0.08, 0, 0)), () => {
      const ya = d.y0 - 0.3,
        yb = L.bay.y1 - 0.1;
      g.box('anod', 0.1, yb - ya, 0.03, 0, (ya + yb) / 2, -0.06, 0.005);
      g.box('chrome', 0.04, yb - ya, 0.06, 0, (ya + yb) / 2, -0.015, 0.006);
      g.box('machD', 0.03, yb - ya, 0.04, -0.07, (ya + yb) / 2, -0.04, 0);
      for (let y = ya + 0.2; y < yb; y += g.hi ? 0.9 : 3)
        g.box('steelD', 0.08, 0.1, SKIN - tr, 0, y, -(SKIN - tr) / 2 - 0.07, 0.005);
      g.box('yellow', 0.16, 0.12, 0.16, 0, ya, -0.02, 0.01);
      for (const y of [ly0 + 0.25, ly1 - 0.25]) {
        g.box('machD', 0.18, 0.3, 0.12, 0, y, 0.06, 0.012);
        g.box('frame', 0.3, 0.16, 0.2, 0.2, y + 0.5, 0.12, 0.008);
        g.box('machD', 0.14, 0.7, 0.1, 0, y + 0.3, 0.06, 0.01);
      }
    });
  leaf(g, A0 - wa + 0.5, A1 + wa - 0.5, ly0, ly1, tr + 0.06, false);
  leaf(g, A0 - wa + 0.5, A1 + wa - 0.5, ly0 + 0.45, ly1 + 0.45, tr - 0.1, true);
}

function leaf(g, a0, a1, y0, y1, r, front) {
  const th = 0.1;
  g.arc(
    'leaf',
    [
      [r - 0.03, y0],
      [r + 0.02, y0],
      [r + 0.02, y1],
      [r - 0.03, y1],
    ],
    a0,
    a1,
  );
  const rf = r - 0.03 - th;
  for (const [ya, yb] of [
    [y0, y0 + 0.16],
    [y1 - 0.14, y1],
  ])
    g.arc(
      'frame',
      [
        [rf, ya],
        [r - 0.02, ya],
        [r - 0.02, yb],
        [rf, yb],
      ],
      a0,
      a1,
    );
  if (!front)
    g.arc(
      'haz',
      [
        [rf - 0.004, y0 + 0.04],
        [rf, y0 + 0.04],
        [rf, y0 + 0.12],
        [rf - 0.004, y0 + 0.12],
      ],
      a0 + 0.5,
      a1 - 0.5,
    );
  g.arc(
    'rubber',
    [
      [r - 0.1, y0 - 0.025],
      [r, y0 - 0.025],
      [r, y0],
      [r - 0.1, y0],
    ],
    a0 + 0.5,
    a1 - 0.5,
  );
  const nb = 6,
    nr = Math.max(2, Math.round((y1 - y0) / 0.85));
  for (let i = 0; i <= nb; i++) {
    const a = lerp(a0 + 0.8, a1 - 0.8, i / nb),
      w = i === 0 || i === nb ? 0.14 : 0.06;
    g.at(wall(a, r - 0.03, y0), () => g.box('frame', w, y1 - y0, th, 0, (y1 - y0) / 2, th / 2, 0.008));
  }
  for (let j = 1; j < nr; j++) {
    const y = lerp(y0, y1, j / nr);
    g.arc(
      'frame',
      [
        [rf + 0.02, y - 0.03],
        [r - 0.02, y - 0.03],
        [r - 0.02, y + 0.03],
        [rf + 0.02, y + 0.03],
      ],
      a0,
      a1,
    );
  }
  for (let i = 0; i < nb; i++)
    g.at(wall(lerp(a0, a1, (i + 0.5) / nb), rf, y0 + 0.08), () => {
      g.box('machD', 0.16, 0.14, 0.06, 0, 0, 0.03, 0.01);
      g.c('chrome', 'x', 0.02, 0.2, 0, 0, 0.07, 10);
    });
  if (!g.hi || !front) return;
  for (let i = 0; i < nb; i++)
    for (let j = 0; j < nr; j++) {
      const a = lerp(a0, a1, (i + 0.5) / nb),
        y = lerp(y0, y1, (j + 0.5) / nr);
      g.at(wall(a, r - 0.03, y), () => {
        if ((i === nb - 1 || i === nb - 3) && j === 0) {
          g.box('white', 0.66, 0.15, 0.02, 0, 0.08, 0.01, 0);
          P.label(g, 'doorBig', 0, 0.08, 0.021, 0.64);
          g.box('white', 0.28, 0.08, 0.02, 0, -0.12, 0.01, 0);
          P.label(g, 'caution', 0, -0.12, 0.021, 0.24);
        } else {
          g.plate('grey', rrect(0.52, 0.5, 0.1), 0, 0.012, 0.006);
          g.plate('leaf', rrect(0.44, 0.42, 0.08), 0.012, 0.02, 0.004);
        }
      });
    }
  g.at(wall(a1 - 4, rf, y0 + 1.2), () => {
    g.box('grey', 0.3, 0.3, 0.2, 0, 0, 0.1, 0.015);
    g.c('machD', 'y', 0.09, 0.36, 0, 0.33, 0.1, 20);
    for (let i = 0; i < 6; i++) g.c('machD', 'y', 0.1, 0.012, 0, 0.2 + i * 0.05, 0.1, 20);
  });
}

function drive(g, L, cams) {
  const d = L.door,
    A0 = d.az - d.half,
    A1 = d.az + d.half,
    ri = DOOR_IN,
    W = DOOR_W,
    top = d.y1 + W,
    yT = L.bay.y1 - 0.1;
  const deg = (m, r = ri) => m / r / D2R,
    wa = deg(W);
  const n = 5;
  for (let i = 0; i < n; i++) {
    const a = lerp(A0 + 6, A1 - 6, i / (n - 1));
    if (!nearCam(cams, azp(a, ri, d.y1))) g.at(M(wall(a, ri, d.y1 + 0.12), RZ(-PI / 2)), () => latch(g));
  }
  const tube = (mat, r, y, a0, a1, rr) => {
    const k = Math.ceil((a1 - a0) / 5);
    g.tube(
      mat,
      Array.from({ length: k + 1 }, (_, i) => azp(lerp(a0, a1, i / k), r, y)),
      rr,
      10,
    );
  };
  tube('chrome', ri - 0.06, d.y1 + 0.41, A0 - 3, A1 + 3, 0.018);
  for (let i = 0; i < n; i++)
    g.at(wall(lerp(A0 + 6, A1 - 6, i / (n - 1)), ri, d.y1 + 0.41), () => {
      g.box('machD', 0.08, 0.08, 0.1, 0, 0, 0.05, 0.008);
    });
  if (g.hi)
    for (const [a, s] of [
      [A0, -1],
      [A1, 1],
    ])
      g.at(M(wall(a, ri, 0), S(s, 1, 1)), () => {
        const H = d.y1 - d.y0 - 1.1;
        for (let i = 0; i < 5; i++) {
          const y = d.y0 + 0.55 + ((i + 0.5) * H) / 5;
          g.box('steelD', 0.2, 0.03, 0.05, -0.32, y, 0.025, 0.005);
          for (const k of [-1, 1]) P.bolt(g, -0.27, y + k * 0.1, 0, 0.012);
        }
      });
  for (const [a, s] of [
    [A0, -1],
    [A1, 1],
  ]) {
    const ac = a + s * wa * 0.55;
    g.at(wall(ac, SKIN, 0), () => {
      const dep = SKIN - ri;
      g.at(RY(PI / 2), () => {
        g.plate(
          'frame',
          [
            [0, d.y1 + W - 0.05],
            [-dep, d.y1 + W - 0.05],
            [-dep, top + 0.5],
            [-0.16, top + 2.2],
            [-0.16, yT],
            [0, yT],
          ],
          -0.14,
          0.14,
          0.01,
        );
      });
      if (g.hi)
        for (let y = top + 0.15; y < top + 0.5; y += 0.2) g.box('steelD', 0.32, 0.04, dep, 0, y, dep / 2, 0.005);
      g.at(M(T(0, top + 0.95, 0.0), RY(0)), () => {
        const x = -s * 0.0;
        g.box('grey', 0.42, 0.46, 0.5, x, 0, 0.3, 0.02);
        g.c('machD', 'y', 0.13, 0.5, x, 0.5, 0.36, 24);
        if (g.hi) {
          for (let i = 0; i < 8; i++) g.c('machD', 'y', 0.145, 0.015, x, 0.3 + i * 0.055, 0.36, 24, { ch: 0 });
          g.c('yellow', 'z', 0.09, 0.05, x, 0.02, 0.57, 20);
          g.c('chrome', 'z', 0.03, 0.08, x, 0.02, 0.6, 6, { exact: true });
          P.label(g, 'caution', x, -0.15, 0.552, 0.24);
        }
        g.c('chrome', 'y', 0.03, yT - top - 1.7, x, 0.75 + (yT - top - 1.7) / 2, 0.36, 12);
        g.box('anod', 0.16, yT - top - 1.7, 0.2, x, 0.75 + (yT - top - 1.7) / 2, 0.22, 0.008);
      });
    });
    g.at(wall(a + s * deg(0.41), ri, d.y1 + 0.41), () => g.box('machD', 0.16, 0.16, 0.12, 0, 0, 0.06, 0.012));
  }
  tube('anod', SKIN - 0.3, top + 0.95, A0, A1, 0.035);
  for (let i = 1; i < 6; i++) {
    const a = lerp(A0, A1, i / 6);
    g.at(wall(a, SKIN, 0), () => {
      g.at(RY(PI / 2), () =>
        g.plate(
          'steel',
          [
            [0, top - 0.02],
            [-(SKIN - ri - 0.05), top - 0.02],
            [-0.12, top + 0.7],
            [-0.12, 7.3],
            [0, 7.3],
          ],
          -0.012,
          0.012,
        ),
      );
      g.box('machD', 0.1, 0.14, 0.36, 0, top + 0.95, 0.18, 0.01);
    });
  }
  g.arc(
    'steel',
    [
      [SKIN - 0.2, top + 1.5],
      [SKIN, top + 1.5],
      [SKIN, top + 1.56],
      [SKIN - 0.2, top + 1.56],
    ],
    A0,
    A1,
  );
  for (const a of [A1 - 12])
    g.at(wall(a, SKIN - 0.36, top + 0.95), () => {
      g.box('white', 0.7, 0.16, 0.03, 0, 0, 0.0, 0);
      P.label(g, 'doorBig', 0, 0, 0.017, 0.68);
    });
  g.at(wall(d.az + 6, SKIN - 0.1, top + 0.5), () => {
    g.box('panelG', 0.6, 0.4, 0.2, 0, 0, 0.1, 0.012);
    if (g.hi) {
      P.label(g, 'door', 0, 0.1, 0.202, 0.3);
      for (let i = 0; i < 5; i++) g.box('ledG', 0.03, 0.03, 0.01, -0.16 + i * 0.08, -0.08, 0.205, 0);
    }
  });
  if (g.hi)
    P.cables(
      g,
      Array.from({ length: 13 }, (_, i) => azp(lerp(A0, A1, i / 12), SKIN - 0.14, top + 1.3)),
      (p) => [-p[0], 0, -p[2]],
      { n: 7, rad: 0.013, raw: true, every: 0.6 },
    );
}
