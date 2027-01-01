import { TAU, PI, sub, mul, dot, cross, dist, norm, T, RX, M, frameY, inset } from './geo.js';
import {
  hi,
  N,
  on,
  plane,
  use,
  rev,
  turn,
  hexY,
  bolt,
  nut,
  rivet,
  thread,
  round,
  box2,
  slab,
  rbox,
  cyl,
} from './l2-frame-kit.js';
import { H } from './l2-frame-parts.js';
import { assembly } from './l2-frame-rec.js';
const near = (a, b) => Math.abs(a - b) < 1e-4;
function clevis(h, p, dir, ax, r, back = 0.06, mat = 'mach', faces = [1, -1]) {
  h.at(plane(p, dir, cross(ax, dir)), () => {
    const R = r * 1.25,
      gap = r * 0.62,
      t = r * 0.42,
      n = N(h, 6, 12),
      ear = [
        [-back, -R * 1.35],
        [-back * 0.55, -R * 1.32],
      ],
      m = N(h, 2, 4);
    for (let i = 1; i < m; i++) {
      const s = i / m,
        q = 1 - s;
      ear.push([q * q * -back * 0.55 + 2 * q * s * -R * 0.9, q * q * -R * 1.32 + 2 * q * s * -R + s * s * -R]);
    }
    for (let i = 0; i <= n; i++) {
      const q = -PI / 2 + (i / n) * PI;
      ear.push([Math.cos(q) * R, Math.sin(q) * R]);
    }
    for (let i = m - 1; i > 0; i--) {
      const s = i / m,
        q = 1 - s;
      ear.push([q * q * -back * 0.55 + 2 * q * s * -R * 0.9, -(q * q * -R * 1.32 + 2 * q * s * -R + s * s * -R)]);
    }
    ear.push([-back * 0.55, R * 1.32], [-back, R * 1.35]);
    const x0 = -back + r * 0.35,
      x1 = -R * 1.05,
      K =
        x1 - x0 > r * 0.8
          ? round(
              [
                [x0, -R * 0.95],
                [x1, -R * 0.55],
                [x1, R * 0.55],
                [x0, R * 0.95],
              ],
              r * 0.2,
              N(h, 1, 3),
            )
          : null;
    for (const k of [-1, 1])
      h.at(k > 0 ? T(0, 0, 0) : RX(PI), () => {
        (slab(h, mat, ear, gap, gap + t, {
          bev: t * 0.18,
          back: !0,
          pocket: faces.includes(k) ? K : null,
          depth: t * 0.55,
          ao: 0.5,
          floor: 'steelD',
        }),
          faces.includes(k) &&
            h.at(T(0, 0, gap + t), () => {
              (use(h, mat),
                rev(
                  h,
                  [
                    [r * 1, 0, 0.8],
                    [r * 0.95, r * 0.08],
                    [r * 0.7, r * 0.1],
                  ],
                  N(h, 16, 32),
                ),
                k > 0
                  ? nut(h, 0, 0, r * 0.08, r * 0.6, 'machD', 'chrome', 'steelD', 0.75)
                  : bolt(h, 0, 0, r * 0.08, r * 0.62, 'machD'));
            }));
      });
    (rbox(h, mat, back * 0.5, R * 2.66, 2 * (gap + t) - 0.001, -back * 0.75 + 5e-4, 0, 0, r * 0.15, null, {
      c: r * 0.15,
    }),
      h.at(RX(PI / 2), () => {
        const e = R * 0.86,
          s = N(h, 12, 24);
        turn(
          h,
          'machD',
          [
            [e * 0.6, -gap],
            [e * 0.92, -gap * 0.85],
            [e, -gap * 0.7],
            [e, gap * 0.7],
            [e * 0.92, gap * 0.85],
            [e * 0.6, gap],
          ],
          s,
        );
      }));
  });
}
function strut(h, a, b, r, ax, o = {}, vis) {
  const d = norm(sub(b, a)),
    L = dist(a, b),
    mat = o.mat || 'anod',
    fit = o.fit || 'mach';
  (clevis(h, a, d, ax, r, o.back ?? r * 2.4, fit, vis?.[0]),
    clevis(h, b, mul(d, -1), ax, r, o.back ?? r * 2.4, fit, vis?.[1]),
    h.at(frameY(d, a, ax), () => {
      const n = N(h, 10, 24),
        e = Math.min(r * 8, L * 0.3),
        k1 = e / (r * 7);
      for (const k of [0, 1])
        h.at(k ? M(T(0, L, 0), RX(PI)) : T(0, 0, 0), () => {
          const y = (v) => r * (1 + ((v - 1) * (k1 * 7 - 1)) / 6);
          if (
            (turn(
              h,
              'machD',
              [
                [r * 0.8, r * 0.6],
                [r * 0.75, y(1.2)],
                [r * 0.6, y(1.45)],
              ],
              n,
            ),
            thread(h, 'mach', r * 0.62, y(1.4), y(2.6), r * N(h, 0.45, 0.3), { n: N(h, 8, 14), flat: !0 }),
            hexY(h, 'machD', r * 1.05, y(2.55), y(3.35), 0.26, r * 0.5),
            turn(
              h,
              'mach',
              [
                [r * 0.5, y(3.35)],
                [r * 1, y(3.35)],
                [r * 1, y(3.5)],
                [r * 0.6, y(3.5)],
              ],
              n,
            ),
            hexY(h, fit, r * 0.95, y(3.5), y(4.1), 0.8, r * 0.5),
            turn(
              h,
              fit,
              [
                [r * 0.7, y(4.1), 0.6],
                [r * 0.85, y(4.1)],
                [r * 1.12, y(5)],
                [r * 1.14, y(5.15)],
                [r * 1.14, y(5.5)],
                [r * 1.06, y(5.56), 0.4],
                [r * 1.06, y(5.72), 0.4],
                [r * 1.14, y(5.78)],
                [r * 1.14, y(6.85)],
                [r * 1.07, e],
                [r * 0.98, e + r * 0.05, 0.6],
              ],
              n,
              0.6,
            ),
            hi(h))
          )
            for (let i = 0; i < 6; i++) {
              const q = (i / 6) * TAU,
                v = [Math.cos(q), 0, Math.sin(q)];
              h.at(on([v[0] * r * 1.13, y(6.3), v[2] * r * 1.13], v), () => rivet(h, 0, 0, 0, r * 0.13, 'machD'));
            }
        });
      (cyl(h, mat, r, e, L - e, n, { ch: 0, caps: !1 }),
        o.band && cyl(h, o.band, r * 1.04, L * 0.46, L * 0.46 + 0.05, n, { ch: 0, caps: !1 }));
    }));
}
function gussetOutline(la, lb, m) {
  const pts = [
    [-0.03, -0.03],
    [la, -0.03],
    [la, 0.02],
  ];
  for (let i = 1; i < m; i++) {
    const s = i / m,
      q = 1 - s,
      c = 0.38;
    pts.push([q * q * la + 2 * q * s * la * c + s * s * 0.02, q * q * 0.02 + 2 * q * s * lb * c + s * s * lb]);
  }
  return (pts.push([0.02, lb], [-0.03, lb]), pts);
}
function gusset(h, o, a, b, la, lb, t = 0.012, mat = 'mach', faces = [1]) {
  h.at(plane(o, a, b), () => {
    const m = N(h, 6, 14),
      P = gussetOutline(la, lb, m),
      mn = Math.min(la, lb),
      bb = box2(inset(gussetOutline(la, lb, 6), 0.003)),
      e = 0.014,
      A = la * 0.72,
      B = lb * 0.72,
      K = [
        [e, e],
        [A, e],
      ];
    for (let i = 1; i < 8; i++) {
      const s = i / 8,
        q = 1 - s;
      K.push([q * q * A + 2 * q * s * (A * 0.42) + s * s * e, q * q * e + 2 * q * s * (B * 0.42) + s * s * B]);
    }
    K.push([e, B]);
    const KK = round(K, 0.008, N(h, 2, 5)),
      c = [e + (A - e) * 0.22, e + (B - e) * 0.22];
    for (const k of [1, -1])
      h.at(k > 0 ? T(0, 0, 0) : RX(PI), () => {
        const f = (q) => (k > 0 ? q : q.map(([x, y]) => [x, -y]).reverse()),
          seen = faces.includes(k),
          uv = k > 0 ? bb : [bb[0], -bb[3], bb[2], -bb[1]];
        (slab(h, mat, f(P), 0, t / 2, {
          bev: 0.003,
          uv,
          pocket: seen ? f(KK) : null,
          c: [c[0], c[1] * k],
          depth: t * 0.45,
          ao: 0.5,
          floor: mat === 'anod' ? 'machD' : 'steelD',
        }),
          seen &&
            h.at(T(0, 0, t / 2), () => {
              for (const [x, y] of [
                [la * 0.72, -0.008],
                [la * 0.38, -0.008],
                [-0.008, lb * 0.72],
                [-0.008, lb * 0.38],
              ])
                bolt(h, x, y * k, 0, 0.01, 'machD');
              const r = mn * 0.075,
                n = N(h, 16, 32),
                z = -t * 0.45;
              (use(h, 'dark'),
                rev(
                  h,
                  [
                    [r, z + 4e-4, 0.5],
                    [0, z + 4e-4, 0.5],
                  ],
                  n,
                  la * 0.2,
                  lb * 0.2 * k,
                ));
            }));
      });
  });
}
const sides = (op, F) => {
    const out = new Set(),
      o = [F[12], F[13], F[14]],
      z = [F[8], F[9], F[10]],
      walk = (l) => {
        for (const k of l || [])
          if (k.k === 60 || k.k === 26 || k.k === 30) {
            const d = dot(sub([k.m[12], k.m[13], k.m[14]], o), z);
            out.add(d > 0 ? 1 : -1);
          } else k.kids && walk(k.kids);
      };
    return (walk(op.kids), [...out]);
  },
  world = (op, F) => M(op.m, F),
  J = {
    ...H,
    whole: new Set([...H.whole, 'clevis', 'strut', 'gusset']),
    clevis: (h, [p, dir, ax, r, back, mat], op) =>
      clevis(h, p, dir, ax, r, back, mat, sides(op, world(op, plane(p, dir, cross(ax, dir))))),
    strut: (h, [a, b, r, ax, o], op) => {
      const d = norm(sub(b, a)),
        cl = (op.kids || []).filter((k) => k.k === 'clevis');
      strut(
        h,
        a,
        b,
        r,
        ax,
        o,
        [
          [a, d],
          [b, mul(d, -1)],
        ].map(([p, e], i) => (cl[i] ? sides(cl[i], world(op, plane(p, e, cross(ax, e)))) : [])),
      );
    },
    gusset: (h, [o, a, b, la, lb, t, mat], op) =>
      t < 0.013 && !hi(h) ? !1 : gusset(h, o, a, b, la, lb, t, mat, sides(op, world(op, plane(o, a, b)))),
    thread: (h, [mat, a, b, r, pitch]) =>
      h.at(frameY(sub(b, a), a), () => {
        const L = dist(a, b),
          p = 0.024;
        ((h.aoK = 0.8),
          thread(h, 'steel', r + 0.007, 0, L, p, {
            d: 0.0075,
            n: N(h, 12, 24),
            prof: hi(h)
              ? [
                  [0, 1],
                  [0.22, 1],
                  [0.36, 0.6],
                  [0.52, 0.1],
                  [0.7, 0.1],
                  [0.86, 0.6],
                  [1, 1],
                ]
              : [
                  [0, 1],
                  [0.25, 1],
                  [0.5, 0],
                  [0.75, 0],
                  [1, 1],
                ],
          }),
          (h.aoK = 1));
      }),
  };
function deployer(g, Q, fn) {
  const { x0, x1, cx, top, z0, z1, by, posts, zc } = Q,
    span = x1 - x0,
    member = (h, mat, sx, sy, sz, x, y, z, ch, o) =>
      rbox(h, mat, sx, sy, sz, x, y, z, ch, (f) => {
        if (f.n[1] < -0.5 || f.w < 0.2 || (!hi(h) && !o.side1 && f.n[1] < 0.5)) return null;
        const m0 = o.m0 ?? 0.2,
          m1 = o.m1 ?? m0,
          L = f.w - m0 - m1,
          side = o.side ?? 0.012;
        if (L < 0.08 || f.h - 2 * side < 0.02) return null;
        const n = Math.max(1, Math.round(L / (o.pitch || 0.16)));
        return {
          R: [m0, side, f.w - m1, f.h - side],
          nx: n,
          ny: 1,
          d: (o.d || 0.008) * 1.5,
          web: o.web || 0.016,
          rad: 0.014,
          ao: 0.4,
          floor: o.floor,
          c: 0.003,
        };
      }),
    D = {
      ...J,
      box: (h, a, op) => {
        const [mat, sx, sy, sz, x = 0, y = 0, z = 0, ch] = a;
        if (mat === 'grey') {
          if (near(sy, 0.08) && near(sz, 0.08) && sx > 1)
            return member(h, mat, sx, sy, sz, x, y, z, ch, {
              m0: 0.26,
              pitch: 0.13,
              side: 0.008,
              d: 0.012,
              web: 0.014,
              floor: 'dark',
              side1: !0,
            });
          if (hi(h) && near(sy, 0.07) && Math.max(sx, sz) > 1)
            return member(h, mat, sx, sy, sz, x, y, z, ch, {
              m0: 0.24,
              pitch: 0.2,
              side: 0.011,
              d: 0.008,
              floor: 'darkG',
              top: sx > 1,
            });
          if (hi(h) && near(sx, 0.1) && near(sz, 0.1) && sy > 0.8)
            return member(h, mat, sx, sy, sz, x, y, z, ch, { m0: 0.44, m1: 0.34, pitch: 0.14, side: 0.014, d: 0.008 });
        }
        return mat === 'anod' && near(sx, 0.5) && near(sy, 0.14)
          ? rbox(h, mat, sx, sy, sz, x, y, z, ch, (f) =>
              Math.abs(f.n[1]) < 0.5
                ? {
                    R: [0.02, 0.015, f.w - 0.02, f.h - 0.015],
                    nx: Math.round(f.w / 0.16),
                    ny: 1,
                    d: 0.012,
                    web: 0.02,
                    rad: 0.015,
                    ao: 0.5,
                    floor: 'machD',
                  }
                : null,
            )
          : hi(h) && mat === 'machD' && near(sx, 0.03) && near(sy, 0.03) && sz > 1
            ? rbox(h, mat, sx, sy, sz, x, y, z, ch, null, { c: 0.002 })
            : hi(h) && mat === 'machD' && near(sx, 0.14) && near(sy, 0.12)
              ? rbox(h, mat, sx, sy, sz, x, y, z, ch, (f) =>
                  Math.abs(f.n[0]) > 0.5
                    ? { R: [0.012, 0.012, f.w - 0.012, f.h - 0.012], nx: 1, ny: 2, d: 0.008, web: 0.01, rad: 0.01 }
                    : null,
                )
              : hi(h) && mat === 'mach' && near(sx, 0.13) && near(sy, 0.16)
                ? rbox(h, mat, sx, sy, sz, x, y, z, ch, (f) =>
                    Math.abs(f.n[2]) > 0.5
                      ? { R: [0.014, 0.014, f.w - 0.014, f.h - 0.014], nx: 2, ny: 1, d: 0.01, web: 0.012, rad: 0.012 }
                      : null,
                  )
                : H.box(h, a, op);
      },
      41: (h, a, op) => {
        const [mat, x, y, z, w, hh, nx, ny, d, o] = a;
        return ny === 1 && nx === 1 && hh > 0.15
          ? H[41](h, [mat, x, y, z, w, hh, 1, Math.max(1, Math.round(hh / 0.16)), d + 0.002, o], op)
          : H[41](h, a, op);
      },
    };
  return assembly(g, 'dep', fn, D, { error: [0.001], size: 1.6, max: 1e4, gap: 4e3, film: 1 });
}
const support = (g, name, fn) => assembly(g, name, fn, J, { error: [0.0012], size: 1.6, max: 1e4, gap: 4e3, film: 1 });
export { J, clevis, deployer, gusset, strut, support };
