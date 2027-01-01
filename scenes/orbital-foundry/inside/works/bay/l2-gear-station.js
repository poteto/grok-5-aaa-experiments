import { TAU, PI, lerp, Z, T, RX, RY, RZ, M, bez, noise3 } from './geo.js';
import {
  hi,
  pick,
  round,
  rev,
  rod,
  hex,
  knurl,
  rr,
  outline,
  loft,
  cap,
  faceUV,
  slab,
  extrude,
  frame,
  rbox,
  sheet,
  lengths,
  resample,
  smooth,
  tube,
  ball,
  rich,
  lv3,
  thread,
  diamond,
  cordT,
  tube2,
} from './l2-gear-mesh.js';
import { PIECES, screw, front } from './l2-gear-parts.js';
const R = (P, r = 0.0015) => (hi() ? round(P, r, 1, !1, 0.9) : P),
  drop = (ctx, f) => {
    for (const o of ctx.ops) o.k !== 'raw' && f(o) && (o.done = !0);
  },
  TOY = RX(-PI / 2);
function spoke(r0, r1, w0, w1, f) {
  const P = [],
    n = lv3(3, 6, 16),
    side = (s) => {
      const o = [];
      for (let i = 0; i <= n; i++) {
        const a = ((i / n) * PI) / 2;
        o.push([r0 + f - f * Math.cos(a), s * (w0 + f - f * Math.sin(a))]);
      }
      for (let i = 0; i <= n; i++) {
        const a = ((i / n) * PI) / 2;
        o.push([r1 - f + f * Math.sin(a), s * (w1 + f - f * Math.cos(a))]);
      }
      return o;
    },
    A = side(-1),
    B = side(1).reverse();
  return (P.push([r0 - 0.01, -w0 - f], ...A, [r1 + 0.01, -w1 - f], [r1 + 0.01, w1 + f], ...B, [r0 - 0.01, w0 + f]), P);
}
((PIECES.reel = (g, ctx) => {
  const L = ctx.find('lathe'),
    rimOp = L[0],
    hubOp = L[1],
    sp = ctx.find('plate')[0],
    hose = ctx.find('wire')[0],
    kn = ctx.find('knob')[0],
    br = L.find((o) => o.a[0] === 'machD' && o.a[1].length === 10);
  if (!rimOp || !sp || !hose) return;
  const boxes = ctx.find('box');
  (drop(ctx, (o) => !(o.k === 'cyl' && o.a[0] === 'hose')), ctx.home());
  const N = pick(48, 96);
  g.at([0, -1, 0, 0, 0, 0, -1, 0, 1, 0, 0, 0, 0, 0, 0, 1], () => {
    rev(
      g,
      'machD',
      [
        [0.1, -0.2 / 2],
        [0.1, 0.2 / 2],
      ],
      32,
    );
    for (const s of [-1, 1])
      g.at(s > 0 ? T(0, 0, 0.2 / 2) : M(T(0, 0, -0.2 / 2), RX(PI)), () => {
        (rev(
          g,
          'anod',
          [
            [0.208, -0.004],
            [0.21, -0.008],
            [0.215, -0.008],
            [0.217, -0.005],
            [0.22899999999999998, -0.005],
            [0.23199999999999998, -0.011],
            [0.238, -0.0125],
            [0.243, -0.008],
            [0.244, 0],
            [0.243, 0.008],
            [0.238, 0.0125],
            [0.23199999999999998, 0.011],
            [0.22899999999999998, 0.002, 0.6],
            [0.217, 0.002, 0.6],
            [0.215, 0.011],
            [0.21, 0.011],
            [0.208, 0.007],
            [0.208, -0.004],
          ],
          N,
          { seed: rimOp.seed, crease: 0.8 },
        ),
          rev(
            g,
            'anod',
            R(
              [
                [0, -0.01],
                [0.082, -0.01],
                [0.084, -0.006],
                [0.084, 0.006],
                [0.08, 0.014],
                [0.074, 0.014],
                [0.071, 0.006, 0.7],
                [0.05, 0.006, 0.7],
                [0.047, 0.012],
                [0, 0.012],
              ],
              0.0015,
            ),
            pick(32, 48),
            { seed: hubOp.seed },
          ));
        for (let i = 0; i < 5; i++)
          g.at(RZ((i / 5) * TAU), () => {
            const P = spoke(0.082, 0.209, 0.025, 0.017, 0.012);
            extrude(g, 'anod', P, -0.006, 0.002, { c: 0.002, seed: sp.seed, both: !0 });
            const Q2 = [
                [0.086, -0.021],
                [0.24 - 0.034, -0.0145],
                [0.24 - 0.034, 0.0145],
                [0.086, 0.021],
              ],
              O = outline(round(Q2, 0.012, pick(3, 5), !0));
            (loft(
              g,
              'anod',
              O,
              [
                [0, 0.001, 0.85],
                [0, 0.011],
                [0.0015, 0.013],
                [0.0045, 0.013],
                [0.006, 0.0115],
                [0.0065, 0.0025, 0.55],
              ],
              { seed: sp.seed, bev: !0, crease: 0.5 },
            ),
              cap(g, 'anod', O, 0.0065, 0.0025, { seed: sp.seed, convex: !0, ao: 0.65 }));
            for (const [t, q] of [
              [0.112, 0.0075],
              [0.145, 0.0062],
              [0.175, 0.005],
            ])
              (rev(
                g,
                'anod',
                [
                  [q + 0.002, 0.0025],
                  [q + 8e-4, 0.003],
                  [q, 0.0027, 0.5],
                ],
                16,
                { x: t },
              ),
                rev(
                  g,
                  'dark',
                  [
                    [q, 0.0027, 0.4],
                    [0, 0.0027, 0.3],
                  ],
                  16,
                  { x: t },
                ));
            screw(g, 0.24 - 0.017, 0, 0.002, 0.0045);
          });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + 0.3;
          screw(g, Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0.006, 0.0065);
        }
        rev(
          g,
          'machD',
          R(
            [
              [0.044, 0.01, 0.7],
              [0.044, 0.016],
              [0.039, 0.022],
              [0.03, 0.022],
              [0.028, 0.019, 0.6],
              [0.025, 0.019],
            ],
            0.0015,
          ),
          pick(24, 48),
        );
      });
    const turns = 5,
      M2 = turns * lv3(40, 72, rich() ? 160 : 100),
      Q = [],
      ph = 1.3;
    for (let i = 0; i <= M2; i++) {
      const t = i / M2,
        a = t * turns * TAU,
        wob = noise3(Math.cos(a) * 1.5 + ph, Math.sin(a) * 1.5, t * 4) * 0.0025;
      Q.push([Math.cos(a) * (0.185 + wob), -Math.sin(a) * (0.185 + wob), lerp(-0.2 / 2 + 0.025, 0.2 / 2 - 0.025, t)]);
    }
    (rich()
      ? tube2(g, 'hose', Q, 0.019, 28, (t, s, a) => 0.019 + 35e-5 * Math.sin(a * 10) + 3e-4 * Math.sin(s * 90), {
          seed: hose.seed,
          up: Z,
          depth: 0.002,
        })
      : tube(g, 'hose', Q, 0.019, pick(10, 16), { seed: hose.seed, up: Z }),
      rev(
        g,
        'chrome',
        [
          [0.025, -0.2 / 2 - 0.07],
          [0.025, 0.2 / 2 + 0.03],
        ],
        32,
      ),
      thread(g, 'chrome', 0.025, 0.2 / 2 + 0.03, 0.2 / 2 + 0.05, 0.003));
    const y0 = -0.2 / 2 - 0.14,
      B = [
        [0, y0],
        [0.03, y0],
        [0.032, y0 + 0.002, 0.7],
        [0.034, y0],
        [0.052, y0],
        [0.06, y0 + 0.008],
        [0.06, y0 + 0.028],
      ];
    for (let i = 0; i < 4; i++) {
      const z = y0 + 0.03 + i * 0.0105;
      B.push([0.06, z], [0.053, z + 0.002, 0.55], [0.053, z + 0.006, 0.55], [0.06, z + 0.008]);
    }
    (B.push([0.06, y0 + 0.074], [0.055, y0 + 0.08], [0, y0 + 0.08]),
      rev(g, 'machD', R(B, 0.0012), pick(32, 48), { seed: br?.seed }),
      g.at(M(T(0, 0, y0), RX(PI)), () => {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          screw(g, Math.cos(a) * 0.043, Math.sin(a) * 0.043, 0, 0.0045);
        }
        const rot = kn?.inner ? Math.atan2(kn.inner[1], kn.inner[0]) : 0.5;
        (rev(
          g,
          'machD',
          R([
            [0.027, 0, 0.7],
            [0.027, 0.003],
            [0.022, 0.005],
          ]),
          40,
        ),
          diamond(g, 'machD', 0.022, 0.005, 0.016, 0.0035),
          rev(
            g,
            'machD',
            R([
              [0.021, 0.016],
              [0.019, 0.018],
              [0, 0.018],
            ]),
            40,
          ),
          g.at(M(T(0, 0, 0.018), RZ(rot)), () => {
            (extrude(
              g,
              'machD',
              [
                [-0.006, -0.019],
                [0.006, -0.019],
                [0.0045, 0.013],
                [0, 0.025],
                [-0.0045, 0.013],
              ],
              -0.002,
              0.0072,
              { c: 0.002, r: 0.002, bot: !1, convex: !0 },
            ),
              slab(g, 'white', 0.003, 0.017, 6e-4, 0, 0.0066, 0.0072, { c: 2e-4, bev: !1, n: 1 }));
          }));
      }),
      hex(g, 'mach', 0.034, 0.2 / 2 + 0.05, 0.2 / 2 + 0.066, 0, 0, 0, { bot: !0 }),
      rev(
        g,
        'chrome',
        R([
          [0.018, 0.2 / 2 + 0.066],
          [0.018, 0.2 / 2 + 0.074],
          [0, 0.2 / 2 + 0.076],
        ]),
        32,
      ));
  });
  for (const o of ctx.ops) o.done || ctx.keep(o);
  for (const s of [-1, 1])
    g.at(M(T(s * (0.2 / 2 + 0.04), 0, 0), RY((s * PI) / 2)), () => {
      const k = -s,
        P = [],
        n = pick(6, 14);
      for (let i = 0; i <= n; i++) {
        const a = -PI / 2 + (i / n) * PI;
        P.push([k * (-0.03 + 0.05 * Math.cos(a)), 0.05 * Math.sin(a)]);
      }
      (P.push([k * -0.28, 0.05], [k * -0.28, -0.05]),
        extrude(g, 'darkG', P, -0.01, 0.01, { c: 0.004, both: !0, convex: !0, seed: boxes[0]?.seed }));
      for (const e of [-1, 1])
        slab(g, 'darkG', 0.19, 0.014, 0.01, k * -0.17, e * 0.04, 0.009, { r: 0.005, c: 0.003, seed: boxes[0]?.seed });
      if (
        (rev(
          g,
          'machD',
          R([
            [0.046, 0.01, 0.7],
            [0.046, 0.015],
            [0.04, 0.02],
            [0.026, 0.02],
          ]),
          pick(24, 48),
        ),
        hi())
      )
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU + 0.78;
          screw(g, Math.cos(a) * 0.034, Math.sin(a) * 0.034, 0.02, 0.0035);
        }
      for (const e of [-1, 1]) screw(g, k * -0.2, e * 0.018, 0.01, 0.006);
    });
  slab(g, 'darkG', 0.2 + 0.14, 0.3, 0.02, 0, 0, -0.28, { r: 0.02, c: 0.005, bot: !0, seed: boxes[2]?.seed });
  for (const a of [-1, 1]) for (const b of [-1, 1]) screw(g, (a * (0.2 + 0.11)) / 2, b * 0.13, -0.26, 0.007);
}),
  (PIECES.manifold = (g, ctx) => {
    const { x, y, z } = ctx.args,
      bx = ctx.ops[0];
    if (bx?.k !== 'box') return;
    ((bx.done = !0),
      ctx.home(),
      rbox(g, 'panel', 0.296, 0.296, 0.104, x, y, z + 0.052, 0.01, 0.012, bx.seed, { skip: (a, s) => a === 2 }),
      slab(g, 'rubber', 0.284, 0.284, 0.006, x, y, z + 0.1, { r: 0.012, c: 0.001, bev: !1 }),
      front(g, 'panel', 0.3, 0.3, x, y, z + 0.12, 0.016, 0.01, bx.seed, { c: 0.005, r: 0.014 }),
      frame(g, 'panel', 0.278, 0.278, x, y, z + 0.12, 0.008, 0.006, { c: 0.003, ri: 0.006, seed: bx.seed }),
      drop(ctx, (o) => o.k === 'bezel' && o.a[0] === 'machD'));
    const L = ctx.find('lathe');
    for (const s of [-1, 1]) {
      const gx = x + s * 0.07,
        gy = y + 0.05,
        gz = z + 0.12;
      g.to(gx, gy, gz, () => {
        const n = pick(24, 48);
        rev(
          g,
          'machD',
          R([
            [0.057, 0, 0.7],
            [0.057, 0.004],
            [0.055, 0.0055],
            [0.045, 0.0055, 0.7],
          ]),
          n,
        );
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU + PI / 2;
          screw(g, Math.cos(a) * 0.051, Math.sin(a) * 0.051, 0.0055, 0.003);
        }
        (rev(
          g,
          'chrome',
          R([
            [0.045, 0.005, 0.8],
            [0.045, 0.012],
            [0.0435, 0.013, 0.7],
            [0.0435, 0.016, 0.7],
            [0.045, 0.017],
            [0.045, 0.028],
          ]),
          n,
        ),
          rev(
            g,
            'dark',
            [
              [0.0385, 0.0305],
              [0, 0.0305],
            ],
            32,
          ));
      });
    }
    (drop(ctx, (o) => o.k === 'lathe' && (o.a[2] === 32 || o.a[2] === 36)),
      drop(ctx, (o) => o.k === 'screw' && o.a[3] === 0.003));
    for (const s of [-1, 1])
      (g.at(M(T(x - 0.02 + s * 0.062, y - 0.08, z + 0.15), RY((s * PI) / 2)), () =>
        hex(g, 'mach', 0.017, 0, 0.012, 0, 0, 0.5, { bot: !0 }),
      ),
        g.to(x + s * 0.1, y - 0.08, z + 0.12, () => hex(g, 'mach', 0.018, 0.006, 0.016, 0, 0, 0.2)));
    ctx.rest();
  }),
  (PIECES.hose = (g, ctx) => {
    const [h, b] = ctx.find('wire');
    if (!h) return;
    ((h.done = !0), b && (b.done = !0));
    const P = resample(smooth(h.a[1], 4), lv3(0.03, 0.012, 0.006));
    if (
      (rich()
        ? tube2(g, 'hose', P, 0.019, 40, (t, s, a) => 0.019 + 35e-5 * Math.sin(a * 10), { seed: h.seed, depth: 0.002 })
        : tube(g, 'hose', P, 0.019, pick(12, 20), { seed: h.seed, caps: !0 }),
      b)
    ) {
      const L = lengths(P),
        tot = L[L.length - 1],
        Q = P.filter((p, i) => L[i] > tot - 0.16),
        T2 = resample(Q, lv3(0.008, 0.003, 0.0012));
      tube(
        g,
        'rubber',
        T2,
        (t, s) => 0.0205 + 0.004 * t + (t < 0.8 ? 0.0018 * Math.max(0, Math.sin((s / 0.012) * TAU)) : 0),
        pick(12, 20),
        { r0: 0.022 },
      );
    }
  }),
  (PIECES.qd = (g, ctx) => {
    if (!ctx.find('lathe')[0]) return;
    (drop(ctx, (o) => !(o.k === 'box' && o.a[0] === 'red')), ctx.home());
    const n = pick(20, 40);
    (g.at(TOY, () => {
      if (
        (rev(
          g,
          'mach',
          R([
            [0.019, -0.034],
            [0.023, -0.03],
            [0.023, -0.024],
            [0.0215, -0.022, 0.6],
            [0.023, -0.02],
            [0.023, -0.014],
            [0.0215, -0.012, 0.6],
            [0.023, -0.01],
            [0.023, 0.01],
          ]),
          n,
        ),
        hex(g, 'mach', 0.03, 0.01, 0.036, 0, 0, 0, { bot: !0 }),
        thread(g, 'mach', 0.026, 0.036, 0.05, 0.0025, { n }),
        rev(
          g,
          'green',
          R([
            [0.026, 0.05, 0.7],
            [0.032, 0.05],
            [0.0345, 0.054],
            [0.0345, 0.062],
            [0.032, 0.064, 0.7],
            [0.033, 0.066],
          ]),
          n,
        ),
        knurl(g, 'green', 0.0345, 0.066, 0.104, pick(16, 24), 0.0022, 0, 0, { flute: !0 }),
        rev(
          g,
          'green',
          R([
            [0.033, 0.104],
            [0.0345, 0.106],
            [0.0345, 0.116],
            [0.031, 0.12],
            [0.027, 0.12, 0.6],
          ]),
          n,
        ),
        rev(
          g,
          'mach',
          R([
            [0.028, 0.12, 0.7],
            [0.028, 0.13],
            [0.026, 0.132, 0.6],
            [0.026, 0.138, 0.6],
            [0.028, 0.14],
            [0.028, 0.15, 0.7],
          ]),
          n,
        ),
        hi())
      )
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          ball(g, 'chrome', [Math.cos(a) * 0.026, Math.sin(a) * 0.026, 0.135], 0.003, { n: 8 });
        }
      (rev(
        g,
        'red',
        R([
          [0.028, 0.15, 0.7],
          [0.036, 0.15],
          [0.0385, 0.154],
          [0.0385, 0.162],
          [0.036, 0.165],
        ]),
        n,
      ),
        diamond(g, 'red', 0.0385, 0.165, 0.198, 0.0045),
        rev(
          g,
          'red',
          R([
            [0.037, 0.198],
            [0.0385, 0.2],
            [0.0385, 0.206],
            [0.034, 0.21],
            [0.024, 0.21, 0.8],
            [0.022, 0.222],
            [0.019, 0.225],
            [0.012, 0.225],
            [0.01, 0.222, 0.6],
            [0, 0.222, 0.6],
          ]),
          n,
        ),
        cordT(
          g,
          'braid',
          bez([0.036, 0, 0.158], [0.09, 0.03, 0.15], [0.09, 0.03, 0.06], [0.026, 0, 0.043], pick(12, 32)),
          0.0018,
        ));
    }),
      slab(g, 'machD', 0.1, 0.035, 0.03, 0, 0.085, -0.06, { r: 0.008, c: 0.004, bot: !0 }),
      rod(g, 'anod', [0, 0.085, -0.05], [0, 0.085, -0.22], 0.015));
    for (const s of [-1, 1])
      (slab(g, 'machD', 0.01, 0.03, 0.05, s * 0.04, 0.085, -0.035, { r: 0.004, c: 0.002 }),
        screw(g, s * 0.04, 0.085, 0.015, 0.0035, 'mach', { washer: 1.1 }));
    rev(
      g,
      g.mats.get('milled') ? 'milled' : 'anod',
      R([
        [0.04, 0, 0.7],
        [0.04, 0.008],
        [0.02, 0.014],
        [0.015, 0.02],
      ]),
      n,
      { y: 0.085, z: -0.22 },
    );
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.78;
      screw(g, Math.cos(a) * 0.031, 0.085 + Math.sin(a) * 0.031, -0.211, 0.004);
    }
    ctx.rest();
  }),
  (PIECES.display = (g, ctx) => {
    const w = ctx.args.w,
      h = w / 1.6,
      bx = ctx.ops[0];
    if (bx?.k !== 'box') return;
    ((bx.done = !0),
      drop(ctx, (o) => o.k === 'bezel' || o.k === 'screw' || (o.k === 'box' && o.a[0] === 'rubberG')),
      ctx.home());
    const W = w + 0.06,
      H = h + 0.06,
      O = rr(W, H, 0.018, pick(3, 6)),
      seed = bx.seed,
      F = faceUV(W - 0.02, H - 0.02);
    (loft(
      g,
      'plasticD',
      O,
      R(
        [
          [0.008, -0.04],
          [0, -0.032],
          [0, -0.024],
          [0.002, -0.022, 0.5],
          [0, -0.02],
          [0, -0.008],
          [0.008, 0.002],
        ],
        0.003,
      ),
      { seed, bev: !0 },
    ),
      cap(g, 'plasticD', O, 0.008, -0.04, { ...F, seed, down: !0, convex: !0 }),
      loft(
        g,
        'plasticD',
        O,
        [
          [0.008, 0.002],
          [0.011, 0.002],
          [0.013, 0, 0.6],
          [0.018, 0, 0.8],
        ],
        { ...F, seed },
      ));
    const m = 0.018;
    sheet(g, 'plasticD', -W / 2 + m, -H / 2 + m, W / 2 - m, H / 2 - m, 0, F, [], seed);
    const B = rr(w + 0.018, h + 0.018, 0.009, pick(2, 5)),
      zt = 0.02;
    (loft(
      g,
      'plasticD',
      B,
      R(
        [
          [0, 0, 0.7],
          [0, zt - 0.004],
          [0.0035, zt],
          [0.005, zt],
          [0.006, zt - 0.002],
          [0.0085, 0.0065, 0.8],
        ],
        0.0012,
      ),
      { bev: !0 },
    ),
      loft(g, 'rubber', B, [
        [0.0084, 0.0066],
        [0.009, 0.006],
        [0.009, 0.003, 0.5],
      ]));
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        const cx = s * (w / 2 + 0.02),
          cy = t * (h / 2 + 0.02);
        (extrude(
          g,
          'rubberG',
          [
            [-0.017, -0.017],
            [0.017, -0.017],
            [0.017, 0.017],
            [-0.017, 0.017],
          ].map(([a, b]) => [cx + a, cy + b]),
          -0.043,
          0.006,
          { c: 0.005, r: 0.01, both: !0, convex: !0 },
        ),
          screw(g, cx - s * 0.002, cy - t * 0.002, 0.006, 0.0042));
      }
    ctx.rest();
  }));
