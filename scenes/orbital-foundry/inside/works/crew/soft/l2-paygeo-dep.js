import * as G from './geo.js';
import {
  dense,
  turn,
  soften,
  thread,
  knurl,
  hex,
  spring,
  pocket,
  pocketBlock,
  near,
  slotted,
} from './l2-paygeo-kit.js';
import { SPEC } from './spec.js';
import { CRADLE, PADS, SPRINGS } from './cradle.js';
const { T, M, RX, RY, RZ, TAU } = G,
  Rg = SPEC.ring,
  PIV = { r: Rg.r + 0.06, y: -0.05 },
  tail = -0.64;
let top = -0.19;
const polar = (r, y, a) => [Math.cos(a) * r, y, -Math.sin(a) * r];
function sector(k, m, prof, a0, a1, n = 12) {
  const g = k.g(m),
    P = [...prof, prof[0]];
  turn(g, P, n, { a0: -a1, a1: -a0, crease: 0.7 });
  for (const [a, s] of [
    [a0, -1],
    [a1, 1],
  ]) {
    const c = Math.cos(a),
      z = -Math.sin(a);
    G.poly(
      g,
      prof.map((p) => [p[0] * c, p[1], p[0] * z]),
      [-Math.sin(a) * s, 0, -Math.cos(a) * s],
    );
  }
}
const rect = (r0, r1, y0, y1, c = 0.001) => [
  [r0, y0],
  [r1 - c, y0],
  [r1, y0 + c],
  [r1, y1 - c],
  [r1 - c, y1],
  [r0, y1],
];
function wallPocket(k, m, r, y, w, h, t = 0.003, floor, sink = 0) {
  k.at(M(T(r, y, 0), RZ(-Math.PI / 2)), () =>
    pocket(k.g(m), h, w, t + sink, { depth: t, k: k.q(2, 3), floor: floor ? k.g(floor) : void 0 }),
  );
}
function strut(k, a, b, r, m) {
  return (
    k.add(() => {
      const d = G.sub(b, a),
        l = G.len(d),
        u = G.mul(d, 1 / l),
        e = Math.min(0.05, l * 0.2),
        low = !k.xf.m && Math.max(a[1], b[1]) < 1.6,
        hi = k.lv > 1 && !low,
        n = hi ? 16 : 12;
      k.on(a, u, () => {
        const y0 = e * 1.3,
          y1 = l - e * 1.3,
          milled = m === 'hFrame' && r >= 0.02 && l > 0.3,
          s0 = 2.6 * e + 0.04,
          s1 = l - 2.2 * e;
        if (milled && s1 - s0 > 0.08) {
          (k.lat(
            m,
            [
              [r * 0.7, y0],
              [r, y0 + 0.004],
              [r, s0],
            ],
            n,
          ),
            k.lat(
              m,
              [
                [r, s1],
                [r, y1 - 0.004],
                [r * 0.7, y1],
              ],
              n,
            ));
          const bays = Math.max(1, Math.round((s1 - s0) / 0.22)),
            bl = (s1 - s0) / bays,
            g = k.g(m);
          for (let i = 0; i < bays; i++) slotted(g, r, s0 + i * bl, s0 + (i + 1) * bl, 5, r * 0.3, k.q(1, 2, 5));
          for (let i = 0; i <= bays; i++) {
            const y = s0 + i * bl;
            k.lat(
              'hAluD',
              [
                [r * 0.98, y - 0.007],
                [r * 1.1, y - 0.005],
                [r * 1.1, y + 0.005],
                [r * 0.98, y + 0.007],
              ],
              n,
            );
          }
        } else
          k.lat(
            m,
            [
              [r * 0.7, y0],
              [r, y0 + 0.004],
              [r, y1 - 0.004],
              [r * 0.7, y1],
            ],
            n,
          );
        if (m === 'hFrame' && l > 0.3)
          for (const [s, w] of [
            [2.6 * e, 0.018],
            [2.6 * e + 0.026, 0.006],
          ])
            k.lat(
              'hGun',
              [
                [r, s],
                [r * 1.03, s + 0.001],
                [r * 1.03, s + w - 0.001],
                [r, s + w],
              ],
              n,
            );
        for (const s of [0, 1])
          k.at(s ? M(T(0, l, 0), RX(Math.PI)) : T(0, 0, 0), () => {
            const tr = r * 0.62;
            (hi
              ? thread(k.g('hThread'), tr, e * 0.3, e * 0.75, 10, Math.max(0.004, r * 0.25), !1)
              : k.lat(
                  'hThread',
                  [
                    [tr, e * 0.15],
                    [tr, e * 0.75],
                  ],
                  12,
                ),
              hex(k.g('hTi'), r * 1.15, e * 0.72, e * (hi ? 1.22 : 1.3), hi ? 2 : 1),
              hi &&
                k.lat(
                  'hRace',
                  [
                    [r * 1.05, e * 1.22],
                    [r * 1.05, e * 1.3],
                  ],
                  n,
                ));
            const c0 = e * 1.3,
              c1 = e * 1.9,
              cr = r * 1.08;
            (k.lat(
              'hAluD',
              hi
                ? [
                    [r * 0.7, c0],
                    [cr * 0.95, c0],
                    [cr, c0 + 0.002],
                    [cr, c0 + (c1 - c0) * 0.4],
                    [cr * 0.96, c0 + (c1 - c0) * 0.45, 0.7],
                    [cr * 0.96, c0 + (c1 - c0) * 0.55, 0.7],
                    [cr, c0 + (c1 - c0) * 0.6],
                    [cr, c1],
                  ]
                : [
                    [r * 0.7, c0],
                    [cr, c0],
                    [cr, c1],
                  ],
              n,
            ),
              k.lat(
                'hGun',
                [
                  [r * 1.1, c1],
                  [r * 1.1, e * 2 - 0.001],
                  [r, e * 2],
                ],
                n,
              ));
          });
        if (m !== 'hFrame' && l > 0.45) {
          const y = l / 2,
            h = 0.05,
            R = r * 1.3;
          k.lat(
            'hAluD',
            [
              [r, y - h],
              [R, y - h + 0.008],
              [R, y - h * 0.6],
              [r * 1.02, y - h * 0.5, 0.6],
              [r * 1.02, y + h * 0.5, 0.6],
              [R, y + h * 0.6],
              [R, y + h - 0.008],
              [r, y + h],
            ],
            n,
          );
          for (let i = 0; i < 3; i++)
            k.at(RY((i / 3) * TAU), () => k.b('hAluD', r * 0.4, h * 1.2, r * 0.7, r * 1.12, y, 0, 0.0015));
          for (const s of [-1, 1])
            hex(k.g('hTi'), r * 1.25, s > 0 ? y + h + 0.012 : y - h - 0.026, s > 0 ? y + h + 0.026 : y - h - 0.012, 2);
        }
      });
    }),
    !0
  );
}
function nodeCap(k, p, r) {
  return (
    k.add(() => {
      for (const s of [-1, 1])
        k.on(p, [s, 0, 0], () => {
          const n = k.seg(r, 16);
          (k.lat(
            'hAluD',
            [
              [r * 0.66, r * 0.7],
              [r * 0.66, r * 0.95],
              [r * 0.6, r],
              [r * 0.42, r],
              [r * 0.38, r * 0.94, 0.7],
              [0, r * 0.94, 0.7],
            ],
            n,
          ),
            hex(k.g('hAlu'), r * 0.26, r * 0.94, r * 1.2, 2),
            k.lv > 1 && k.bolts('hGun', 'y', r * 0.51, 6, r * 0.06, 0, r, 0));
        });
    }),
    !0
  );
}
function coil(k, m, R, r, y0, y1, turns) {
  return (k.add(() => spring(k.g(m), R, r, y0 - r, y1 + r, turns, k.q(24, 40), k.q(8, 12), 0.25)), !0);
}
function bearing(k, a, x, y, z, r, pin) {
  return (k.add(() => k.on([x, y, z], a, () => k.bearing(r, pin))), !0);
}
function deck(k, { y1, CLAMPS }) {
  return (
    k.add(() => {
      for (const a of CLAMPS)
        k.at(RY(a), () => {
          for (const e of [-1, 1])
            (k.on([PIV.r, PIV.y, e * 0.042], [0, 0, e], () => k.bearing(0.017, 0.008)),
              k.bolt('hAlu', [0, 0, e], PIV.r - 0.04, y1 + 0.01, e * 0.042, 0.004),
              k.bolt('hAlu', [0, 0, e], PIV.r - 0.04, -0.022, e * 0.042, 0.004),
              k.at(M(T(PIV.r + 0.004, y1 - 0.004, e * 0.042), RX((e * Math.PI) / 2)), () =>
                pocket(k.g('hGun'), 0.03, 0.012, 0.002, { floor: k.g('hBlack'), k: 2 }),
              ));
        });
      const R = Rg.r + 0.03,
        yc = -0.026,
        gap = 0.24;
      for (let i = 0; i < 4; i++) {
        const a0 = CLAMPS[i] + gap,
          a1 = CLAMPS[i] + Math.PI / 2 - gap,
          am = (a0 + a1) / 2,
          j = 0.13;
        for (const [s0, s1] of [
          [a0, am - j],
          [am + j, a1],
        ]) {
          sector(k, 'hGrip', rect(R - 0.002, R + 0.005, yc - 0.008, yc + 0.008), s0, s1, k.q(10, 20));
          for (let q = 0; q < 2; q++) {
            const c = s0 + (s1 - s0) * (0.28 + q * 0.44);
            (sector(
              k,
              'hTi',
              [
                [R - 0.002, yc - 0.012],
                [R + 0.005, yc - 0.012],
                [R + 0.007, yc - 0.01],
                [R + 0.007, yc + 0.009],
                [R + 0.005, yc + 0.011],
                [R - 0.002, yc + 0.011],
              ],
              c - 0.045,
              c + 0.045,
              k.q(3, 6),
            ),
              k.at(RY(c), () => k.bolt('hGun', 'x', R + 0.006, yc, 0, 0.003)));
          }
        }
        k.at(RY(am), () => {
          for (const e of [-1, 1])
            (k.b('hAlu', 0.014, 0.02, 0.012, R + 0.002, yc, e * 0.03, 0.002),
              k.on([R + 0.004, yc, e * 0.036], [0, 0, e], () => {
                (hex(k.g('hTi'), 0.006, 0, 0.006, 2), thread(k.g('hThread'), 0.004, 0.006, 0.012, 10, 0.002));
              }));
          k.put('hThread', 'z', [R + 0.004, yc, 0], (g) => thread(g, 0.004, -0.025, 0.025, k.q(8, 12), 0.0025, !1));
        });
      }
      for (const [x, z] of SPRINGS)
        k.to(x, y1, z, () => {
          const n = k.seg(0.046, 16);
          (k.lat(
            'hTi',
            [
              [0.012, -0.004],
              [0.022, -0.004],
              [0.023, -0.016],
              [0.04, -0.016],
              [0.046, -0.012],
              [0.046, 0],
              [0.03, 0.004],
            ],
            n,
          ),
            k.lat(
              'hGun',
              [
                [0.0125, -0.022],
                [0.021, -0.022],
                [0.023, -0.02],
                [0.023, -0.004],
              ],
              n,
            ));
        });
      k.bolts('hAlu', 'y', 0.09, 8, 0.004, 0, -0.022, 0);
    }),
    !0
  );
}
function head(k) {
  return (
    k.add(() => {
      for (const [x, z] of SPRINGS)
        k.to(x, top, z, () => {
          const n = k.seg(0.047, 16);
          (k.lat(
            'hTi',
            [
              [0.047, 0],
              [0.047, 0.014],
              [0.044, 0.019],
              [0.041, 0.019],
              [0.04, 0.016, 0.7],
              [0.02, 0.016, 0.7],
            ],
            n,
          ),
            k.lat(
              'hBrass',
              [
                [0.02, 0.016],
                [0.02, 0.03],
                [0.017, 0.035],
                [0.012, 0.035],
              ],
              k.seg(0.02, 12),
            ),
            k.lat(
              'hTi',
              [
                [0.012, 0.03],
                [0.012, 0.145],
                [0.009, 0.15],
                [0, 0.15],
              ],
              k.seg(0.012, 12),
            ));
        });
      const R = Rg.r + 0.045,
        ya = top - 0.036,
        yz = top - 0.01;
      for (let i = 0; i < 20; i++) {
        const a2 = ((i + 0.5) / 20) * TAU;
        i % 2 === 0
          ? (sector(k, 'hFrame', rect(R - 0.016, R - 0.001, ya, yz, 0.0015), a2 - 0.065, a2 + 0.065, k.q(2, 4, 12)),
            k.at(RY(a2), () => k.bolt('hGun', 'x', R - 0.001, (ya + yz) / 2, 0, 0.0065)))
          : sector(k, 'hFrame', rect(R - 0.016, R - 0.002, ya, yz, 0.0015), a2 - 0.025, a2 + 0.025, k.q(1, 2, 8));
      }
      for (let i = 0; i < 4; i++) {
        const a2 = ((i + 0.5) / 4) * TAU,
          y = (tail + top) / 2;
        sector(k, 'hGun', rect(0.162, 0.196, y - 0.017, y + 0.017, 0.003), a2 - 0.17, a2 + 0.17, k.q(4, 8, 24));
      }
      for (let i = 0; i < 8; i++)
        k.at(RY(((i + 0.5) / 8) * TAU + 0.39), () =>
          k.plateXY(
            'hFrame',
            [
              [0.13, top - 0.049],
              [0.225, top - 0.049],
              [0.225, top - 0.056],
              [0.15, top - 0.075],
              [0.13, top - 0.075],
            ],
            -0.004,
            0.004,
            { r: 0.003 },
          ),
        );
      (k.lat(
        'hGun',
        [
          [0.14, top - 0.0505, 0.65],
          [0.212, top - 0.0505, 0.65],
        ],
        k.q(48, 96),
      ),
        k.lat(
          'hFrame',
          [
            [0.212, top - 0.049],
            [0.214, top - 0.058],
            [0.226, top - 0.058],
            [0.232, top - 0.049],
          ],
          k.q(48, 96),
        ));
      for (let i = 0; i < 16; i++) {
        const a2 = (i / 16) * TAU;
        sector(
          k,
          'hFrame',
          [
            [0.14, top - 0.056],
            [0.142, top - 0.058],
            [0.214, top - 0.058],
            [0.214, top - 0.049],
            [0.14, top - 0.049],
          ],
          a2 - 0.03,
          a2 + 0.03,
          k.q(1, 1, 6),
        );
      }
      k.lat(
        'hGun',
        [
          [0.118, top - 0.0745],
          [0.12, top - 0.088],
          [0.127, top - 0.088],
          [0.129, top - 0.085],
          [0.129, top - 0.05],
        ],
        k.q(48, 80),
      );
      for (const y of [tail + 0.33, tail + 0.08])
        k.lat(
          'hAluD',
          soften(
            [
              [0.02, y - 0.01],
              [0.046, y - 0.01],
              [0.046, y + 0.01],
              [0.02, y + 0.01],
            ],
            0.002,
          ),
          k.seg(0.046, 24),
          { crease: 1 },
        );
      k.lat(
        'hRace',
        [
          [0.02, tail + 0.33],
          [0.02, top - 0.07],
        ],
        k.seg(0.02, 16),
      );
      for (let i = 0; i < 5; i++) {
        const y = tail + 0.13 + i * 0.04;
        k.lat(
          'hGun',
          [
            [0.04, y],
            [0.044, y + 0.002],
            [0.044, y + 0.008],
            [0.04, y + 0.01],
          ],
          k.seg(0.044, 20),
        );
      }
      for (let i = 0; i < 8; i++) k.at(RY((i / 8) * TAU), () => k.bolt('hGun', 'x', 0.17, tail + 0.015, 0, 0.006));
      k.ring('hAluD', 'y', 0.168, 0.176, 0.008, 0, tail - 0.006, 0, 40);
      const mid = (tail + top) / 2;
      for (let i = 0; i < 4; i++) {
        const a2 = ((i + 0.5) / 4) * TAU + 0.785;
        for (const y of [mid + 0.07, mid - 0.08])
          k.at(M(G.Tv(polar(0.15, y, a2)), RY(a2)), () => {
            const n = k.seg(0.019, 16);
            k.lat(
              'hAluD',
              [
                [0.012, -0.025],
                [0.021, -0.025],
                [0.022, -0.024],
                [0.022, -0.017],
                [0.018, -0.015],
                [0.018, 0.015],
                [0.022, 0.017],
                [0.022, 0.024],
                [0.021, 0.025],
                [0.012, 0.025],
              ],
              n,
            );
            for (const s of [-1, 1])
              k.at(RX(s > 0 ? 0 : Math.PI), () =>
                k.lat(
                  'hGun',
                  [
                    [0.015, 0.024],
                    [0.015, 0.03],
                    [0.013, 0.032],
                    [0.01, 0.032],
                  ],
                  n,
                ),
              );
          });
        k.at(M(G.Tv(polar(0.164, mid, a2)), RY(a2)), () => {
          (k.at(RZ(-Math.PI / 2), () =>
            pocketBlock(k.g('hGun'), 0.04, 0.036, -0.02, 0.029, { rim: 0.005, depth: 0.005, r: 0.006, k: k.q(2, 3) }),
          ),
            k.bolt('hAlu', 'x', 0.024, 0, 0, 0.005));
        });
      }
      for (const P of PADS)
        k.at(RY(-P.a), () => {
          const y = CRADLE.base,
            r = P.r,
            xo = r + P.hr * 0.9;
          for (let i = 0; i < 5; i++) k.bolt('hGun', 'x', xo + 0.006, y + 0.012, (i - 2) * P.ht * 0.32, 0.004);
          for (let i = 0; i < 4; i++)
            k.to(0, 0, (i - 1.5) * P.ht * 0.32, () =>
              wallPocket(k, 'hAluD', xo + 0.006, y + 0.01, P.ht * 0.2, 0.018, 0.0025, 'hGun'),
            );
          for (const e of [-1, 1]) {
            const zc = e * P.ht * 0.6;
            for (const s of [-1, 1])
              (k.plateXY(
                'hAluD',
                [
                  [r + 0.012, y - 0.018, 0.001],
                  [r + 0.068, y - 0.018, 0.001],
                  [r + 0.054, y - 0.054, 0.012],
                  [r + 0.026, y - 0.054, 0.012],
                ],
                zc + s * 0.022 - 0.003,
                zc + s * 0.022 + 0.003,
                { k: 4 },
              ),
                k.on([r + 0.04, y - 0.04, zc + s * 0.025], [0, 0, s], () => {
                  (k.lat(
                    'hRace',
                    [
                      [0.011, 0],
                      [0.011, 0.002],
                      [0, 0.002],
                    ],
                    16,
                  ),
                    s > 0 ? hex(k.g('hTi'), 0.009, 0.002, 0.008, 2) : k.bolt('hGun', 'y', 0, 0.002, 0, 0.006));
                }));
            k.c('hRace', 'z', 0.007, 0.05, r + 0.04, y - 0.04, zc, 12);
          }
          const under = y - 0.019;
          for (const dx of [-0.05, 0]) k.b('hAluD', 0.008, 0.014, P.ht * 1.6, r + dx - 0.01, under - 0.006, 0, 0.0015);
          for (let i = -2; i <= 2; i++)
            k.b('hFrame', P.hr * 1.6, 0.012, 0.007, r, under - 0.005, i * P.ht * 0.38, 0.0015);
          k.at(M(T(r + 0.05, under, 0), RX(Math.PI)), () => {
            (k.lat(
              'hAluD',
              [
                [0.028, -0.002],
                [0.028, 0.006],
                [0.026, 0.008],
                [0, 0.008],
              ],
              20,
            ),
              k.bolts('hGun', 'y', 0.022, 6, 0.0028, 0, 0.008, 0));
          });
        });
      const a = 0.375 * TAU,
        p0 = polar(0.155, tail + 0.03, a),
        p1 = polar(0.2, top - 0.04, a),
        out = polar(1, 0, a - 0.6),
        off = (t, d) => G.madd(G.lerp3(p0, p1, t), out, d),
        path = G.filletPath(
          [
            polar(0.172, tail + 0.02, a - 0.2),
            off(0.2, 0.04),
            off(0.5, 0.04),
            off(0.78, 0.04),
            polar(0.222, top - 0.052, a - 0.15),
          ],
          0.04,
          8,
        );
      k.harness('hCable', path, 0.012);
      for (const t of [0.3, 0.68]) {
        const c = off(t, 0.04),
          d = G.norm(G.sub(p1, p0));
        (k.put('hAlu', d, c, (g) =>
          turn(
            g,
            [
              [0.0125, -0.006],
              [0.015, -0.006],
              [0.015, 0.006],
              [0.0125, 0.006],
            ],
            16,
          ),
        ),
          k.rod('hAlu', c, off(t, 0.015), 0.004, 8));
      }
      k.put('hAluD', G.sub(path[1], path[0]), path[0], (g) => {
        (hex(g, 0.015, -0.01, 0.004, 2), knurl(g, 0.013, 0.004, 0.02, 20));
      });
    }),
    !0
  );
}
const hooks = {
  pg: { bearing, nodeCap, deck, head },
  lathe(k, m, a, prof) {
    if (m === 'hGrip' && near(prof[0][0], Rg.r + 0.028)) return !0;
    if (m === 'hFrame' && prof.length === 7) {
      const R = Rg.r + 0.045;
      return (
        k.lat(
          m,
          [
            [0.06, top - 0.05],
            [Rg.r + 0.03, top - 0.05],
            [R - 0.001, top - 0.042],
            [R, top - 0.04],
            [R, top - 0.037],
            [R - 0.001, top - 0.036],
            [R - 0.015, top - 0.036],
            [R - 0.015, top - 0.01],
            [R - 0.001, top - 0.01],
            [R, top - 0.009],
            [R, top - 0.006],
            [R - 0.001, top - 0.005],
            [Rg.r + 0.037, top],
            [0.06, top],
            [0.06, top - 0.05],
          ],
          k.q(64, 112),
        ),
        k.lat(
          'hGun',
          [
            [R - 0.0145, top - 0.036, 0.6],
            [R - 0.0145, top - 0.01, 0.6],
          ],
          k.q(64, 112),
        ),
        !0
      );
    }
    if (m === 'hFrame' && prof.length === 6) return (k.lat(m, soften(prof, 0.004, 3), k.q(48, 80), { crease: 1 }), !0);
  },
  c(k, m, a, r, l, x, y, z) {
    if (k.name === 'dep-carriage' && a === 'y' && ((m === 'hTi' && near(r, 0.012)) || (m === 'hGun' && near(r, 0.044))))
      return !0;
  },
  pxy(k, m, prof, z0, z1) {
    if (k.name === 'dep-deck') return (k.plateXY(m, prof, z0, z1, { r: 0.007, bev: 0.0015, k: 4 }), !0);
    if (k.name === 'dep-jaw')
      return (
        k.plateXY(m, prof, z0, z1, m === 'hGrip' ? { r: 0.004, bev: 0.003, k: 3 } : { r: 0.003, bev: 3e-4, k: 3 }),
        !0
      );
  },
  b(k, m, sx, sy, sz, x, y, z) {
    if (k.name === 'dep-jaw' && m === 'hGun') {
      k.at(M(T(x - 0.002, y, z), RZ(-Math.PI / 2)), () =>
        pocketBlock(k.g('hGun'), sy, sz, -0.001, 0.005, { rim: 0.004, depth: 0.0025, r: 0.005, k: 3 }),
      );
      for (const s of [-1, 1]) k.bolt('hAlu', 'x', x + 5e-4, y + s * 0.013, z, 0.0035);
      return !0;
    }
  },
  beam(k, m, a, b, w, h, up) {
    if (k.name === 'dep-carriage' && m === 'hAluD')
      return (G.extrude(k.g(m), G.profI(w, h, 0.004, 0.008), a, b, { up, smoothAng: 0.2 }), !0);
  },
};
((hooks.rod = (k, m, a, b, r, seg) => {
  if (k.drop > 0) return (k.drop--, !0);
  if (seg !== 12 || !/^h(Alu|Frame|Ti)$/.test(m)) return;
  const d = G.sub(b, a),
    l0 = G.len(d),
    u = G.mul(d, 1 / l0),
    l = l0 + 0.08 >= 0.25 ? l0 + 0.08 : l0 / 0.68,
    e = Math.min(0.05, l * 0.2);
  return ((k.drop = 4), strut(k, G.madd(a, u, -e * 0.8), G.madd(b, u, e * 0.8), r, m));
}),
  (hooks.tube = (k, m, pts, r) => m === 'hSpring' && coil(k, m, 0.1, r, pts[0][1], pts[pts.length - 1][1], 7)),
  (hooks.pg.strutEnds = () => !0));
const depDense = (m, fn) => {
  ((top = CRADLE.springY0), dense(m, fn, hooks, [0.008, 0.0036, 0.0013], 0.0025, m?.name === 'dep-carriage' ? 0.5 : 0));
};
export { bearing, coil, deck, depDense, head, nodeCap, strut };
