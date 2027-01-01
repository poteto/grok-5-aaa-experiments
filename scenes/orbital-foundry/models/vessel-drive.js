//
import { clamp, lin, madd, mix, polar, polarA, radial, tangent, AX, TAU, RECT } from './vessel-kit.js';

import { spline } from './core.js';
import { makeKit } from './vessel-kit.js';
const WINGS = [0, 1, 2].map((i) => Math.PI + (i * TAU) / 3);

//
const DRIVE_SCALE = 0.88;
export function buildDrive(K0, H) {
  const { b, lod } = K0,
    P = H.P,
    ds = DRIVE_SCALE * H.k;
  H.driveR = 15 * ds;
  b.with(() => {
    b.move(H.x0 - 14 * H.k + 236 * ds, 0, 0);
    engine(makeKit(b, lod, ds), clamp(P.shieldSize, 18, 40) / DRIVE_SCALE);
  });
  wings(K0, H);
}
function engine(K, rs) {
  const { b, lod, pick, X } = K,
    xS = -245;
  const Q = (x, r, a, t) => polarA(X(x), X(r), a, X(t || 0));
  //
  K.use(
    'furnace-alloy',
    'reactor-vessel',
    () =>
      K.rev(
        [
          [-292, 6],
          [-292, 9],
          [-286, 10],
          [-281, 13.5],
          [-262, 14],
          [-256, 11],
          [-252, 11],
        ],
        { n: 40 },
      ),
    { age: 0.3 },
  );
  K.use(
    'carbon',
    'reactor-coils',
    () => {
      for (const x of [-279, -271.5, -264]) K.rev(K.hoop(x, 15, 4.6, 4.5), { n: 48 });
    },
    { age: 0.3 },
  );
  //
  //
  const bellR = (s) => 9 + 16 * clamp((s - 288) / 24, 0, 1) ** 1.6; //
  K.use(
    'carbon',
    'nozzle-liner',
    () =>
      b.with(() => {
        b.turn([0, 0, 1], Math.PI / 2); //
        const prof = lin(pick(14, 8, 4), (t) => [X(bellR(288 + 24 * t)), X(288 + 24 * t)]);
        b.lathe(prof, { thick: X(0.8), n: 56, crease: 1.2 });
      }),
    { age: 0.35, tint: [2.6, 2.6, 2.7] },
  );
  const coils = [
    [-318, 29.5, 4.4, 5],
    [-305, 26.2, 2.0, 2.0],
  ];
  K.use(
    'anodised',
    'nozzle-coils',
    () => {
      for (const [x, r, w, d] of coils) K.rev(K.hoop(x, r, w, d), { n: 56 });
    },
    { age: 0.35, tint: [0.8, 0.8, 0.82] },
  );
  const hoops = lin(pick(9, 6, 3), (t) => mix(293.5, 311.4, t));
  K.use(
    'furnace-alloy',
    'bell-hoops',
    () => {
      for (const [i, s] of hoops.entries()) {
        const r = bellR(s),
          h = i === hoops.length - 1 ? 1.6 : 1.25,
          w = lod ? 0.7 : 0.5;
        const P = lod
          ? [
              [r - 0.6, s - w],
              [r + h, s - w * 0.6],
              [r + h, s + w * 0.6],
              [r - 0.2, s + w],
            ]
          : [
              [r - 0.8, s - w * 1.6],
              [r + 0.3, s - w * 1.2],
              [r + h, s - w * 0.5],
              [r + h, s + w * 0.5],
              [r + 0.5, s + w * 1.2],
              [r - 0.2, s + w * 1.6],
            ];
        K.rev(P.map(([rr, ss]) => [-ss, rr]).reverse(), { n: 56, crease: 0.4 });
      }
    },
    { age: 0.35, tint: [1.5, 1.48, 1.45] },
  );
  if (lod < 2) {
    //
    const pipe = (pts, rad) => {
      const P = spline(
        pts.map(([s, a]) => Q(-s, bellR(s) + 2.1, a)),
        lod ? 1 : 3,
      );
      K.sweep(P, X(rad), X(rad), (p) => [0, p[1], p[2]], K.C8);
    };
    K.use(
      'furnace-alloy',
      'feed-pipes',
      () => {
        for (let i = 0; i < 6; i++) {
          const a = WINGS[0] + ((i + 0.5) * TAU) / 6,
            m = i % 2 ? 0.28 : 0.0;
          pipe(
            i % 2
              ? [
                  [289, a],
                  [296, a],
                  [299, a],
                  [300.3, a + m / 2],
                  [301.6, a + m],
                  [306, a + m],
                  [311, a + m],
                ]
              : [
                  [289, a - 0.15],
                  [293.5, a - 0.15],
                  [300, a - 0.1],
                  [306, a - 0.08],
                  [311, a - 0.07],
                ],
            i % 2 ? 0.45 : 0.75,
          );
        }
      },
      { tint: [1.9, 1.85, 1.8], age: 0.3 },
    );
    if (!lod)
      K.use(
        'steel',
        'pipe-clips',
        () => {
          for (let i = 0; i < 6; i++) {
            const a = WINGS[0] + ((i + 0.5) * TAU) / 6;
            for (const k2 of [2, 5, 8]) {
              const s = hoops[k2],
                aa =
                  i % 2
                    ? a + (s > 301 ? 0.28 : 0)
                    : a +
                      (s < 293.5
                        ? -0.15
                        : s < 300
                          ? mix(-0.15, -0.1, (s - 293.5) / 6.5)
                          : mix(-0.1, -0.07, (s - 300) / 11));
              K.obox(Q(-s, bellR(s) + 1.8, aa), AX, radial(aa), X(0.35), X(1.1), X(1.1));
            }
          }
        },
        { tint: [1.6, 1.6, 1.6] },
      );
  }
  K.use('carbon', 'throat-plug', () =>
    K.rev(
      [
        [-293.5, 0],
        [-293.5, 9.4],
        [-287, 9.4],
      ],
      { n: 32 },
    ),
  );
  if (lod < 2)
    K.use(
      'furnace-alloy',
      'core-glow',
      () =>
        b.with(() => {
          b.turn([0, 0, 1], Math.PI / 2);
          b.lathe(
            [
              [X(4), X(293.9)],
              [0, X(293.9)],
            ],
            { n: 24 },
          );
        }),
      { role: 'lamp', emit: [0.3, 0.4, 0.8] },
    );
  //
  const duct = (pts, rad, S = K.C8) =>
    K.sweep(
      spline(
        pts.map(([x, r, a, t]) => Q(x, r, a, t)),
        lod ? 1 : 3,
      ),
      X(rad),
      X(rad),
      (p) => [0.2, p[1], p[2]],
      S,
    );
  K.use(
    'furnace-alloy',
    'throat-ducts',
    () => {
      for (let i = 0; i < 3; i++) {
        const a = WINGS[0] + ((i + 0.62) * TAU) / 3;
        const D = [
          [-262, 13, a],
          [-266, 19, a],
          [-272, 20.5, a + 0.1],
          [-279, 20.5, a + 0.2],
          [-285, 18.5, a + 0.28],
          [-288, 12, a + 0.3],
          [-288.5, 9.5, a + 0.3],
        ];
        if (lod === 2)
          K.sweep(
            D.map(([x, r, aa]) => Q(x, r, aa)),
            X(1.8),
            X(1.8),
            AX,
            K.C6,
          );
        else duct(D, 1.5, K.C12);
      }
    },
    { tint: [1.6, 1.58, 1.55] },
  );
  K.use(
    'anodised',
    'turbopumps',
    () => {
      for (let i = 0; i < 3; i++) {
        const a = WINGS[0] + ((i + 0.25) * TAU) / 3;
        K.latheAt(
          Q(-291, 14.5, a),
          AX,
          [
            [0, 0],
            [X(2), X(0.5)],
            [X(2.4), X(2)],
            [X(3.6), X(3)],
            [X(3.6), X(7)],
            [X(2.6), X(8.5)],
            [0, X(9)],
          ],
          { n: 20 },
        );
      }
      K.rev(K.hoop(-291.5, 11.8, 2.2, 2.4), { n: 40 });
    },
    { tint: [0.9, 0.9, 0.9] },
  );
  //
  if (lod < 2)
    K.use(
      'steel',
      'throat-lines',
      () => {
        const nb = 6,
          per = lod ? 2 : 5;
        for (let q = 0; q < nb; q++)
          for (let i = 0; i < per; i++) {
            const a = WINGS[0] + ((q + 0.3) * TAU) / 6 + i * 0.07,
              jog = (q % 2 ? 1 : -1) * 0.22,
              rr_ = 18.2 + (q % 3) * 0.5,
              xm = -281 + (q % 3) * 1.2,
              xe = -273 + (q % 2) * 3;
            duct(
              [
                [-290 + i * 0.2, 12, a],
                [-288, 16.5, a],
                [-285.5, rr_, a],
                [xm - 2.5, rr_, a],
                [xm - 1.2, rr_, a + jog * 0.5],
                [xm, rr_, a + jog],
                [xe + (i % 2) * 0.8, rr_, a + jog],
                [xe + 1.5 + (i % 2) * 0.8, 16, a + jog],
                [xe + 2 + (i % 2) * 0.8, 13.5, a + jog],
              ],
              0.28 + (i % 3) * 0.08 + lod * 0.25,
              K.C6,
            );
          }
        if (!lod) for (const x of [-276, -268.5]) K.rev(K.hoop(x, 18.4, 0.7, 0.7), { n: 40 });
      },
      { tint: [1.7, 1.65, 1.6] },
    );
  if (!lod)
    K.use('anodised', 'throat-clamps', () => {
      for (let q = 0; q < 6; q++) {
        const a = WINGS[0] + ((q + 0.3) * TAU) / 6 + 0.14;
        K.obox(Q(-285, 18.2 + (q % 3) * 0.5, a), AX, radial(a), X(0.3), X(0.6), X(3.4));
      }
    });
  //
  K.use(
    'carbon',
    'thrust-booms',
    () => {
      const path = [
        [-319, 32.5],
        [-305, 27.6],
        [-290, 20.5],
        [-272, 21],
        [xS - 10, 16],
      ];
      for (let i = 0; i < 6; i++) {
        const a = WINGS[0] + (i * TAU) / 6,
          heavy = i % 2 === 0;
        K.sweep(
          path.map(([x, r]) => Q(x, r, a)),
          X(heavy ? 1.5 : 0.9),
          X(heavy ? 1.8 : 1.1),
          radial(a),
          heavy ? K.CH : K.I,
          { s: (t) => 0.7 + 0.4 * t },
        );
      }
    },
    { age: 0.3, tint: [1.6, 1.6, 1.6] },
  );
  if (lod < 2)
    K.use('anodised', 'boom-nodes', () => {
      for (let i = 0; i < 6; i += lod ? 2 : 1) {
        const a = WINGS[0] + (i * TAU) / 6;
        for (const [x, r] of [
          [-305, 27.6],
          [-290, 20.5],
        ])
          K.obox(Q(x, r, a), AX, radial(a), X(1.6), X(1.4), X(1.7), K.CH);
      }
    });
  b.socket('main-drive-1', 'thruster', [X(-320), 0, 0], [-1, 0, 0], [0, 1, 0], X(27));
  b.zone('heat', [X(-290), 0, 0], X(60), 1.2);
  b.zone('heat', [X(-240), 0, 0], X(40), 0.6, [-1, 0, 0], 1.7);
  b.zone('soot', [X(-285), 0, 0], X(45), 0.7);
  b.light([X(-300), 0, 0], [60, 80, 150], X(60), 4);
  b.colCapsule([X(-285), 0, 0], [X(-262), 0, 0], X(16));
  b.colHull(Array.from({ length: 16 }, (_, i) => polar(X(i < 8 ? -320 : -290), X(i < 8 ? 34 : 20), (i * TAU) / 8)));
  //
  K.use(
    'carbon',
    'shadow-shield',
    () => {
      K.rev(
        [
          [xS - 14, 0],
          [xS - 14, 12],
          [xS - 11, rs * 0.66],
          [xS - 6, rs * 0.86],
          [xS - 4, rs * 0.86],
        ],
        { n: 56 },
      );
      K.rev(
        [
          [xS - 5, 10],
          [xS - 5, rs - 1],
          [xS - 4, rs],
          [xS + 3, rs],
          [xS + 4, rs - 1.5],
          [xS + 8, rs * 0.7],
          [xS + 12, 11],
          [xS + 12, 0],
        ],
        { n: 56 },
      );
    },
    { age: 0.3 },
  );
  K.use('paint-grey', 'shield-liner', () => K.rev(K.hoop(xS - 5.2, rs * 0.88, 2, 2.2), { n: 56 }));
  if (lod < 2)
    K.use('furnace-alloy', 'shield-webs', () => {
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU;
        K.sweep([Q(xS + 12, 11, a), Q(xS + 8, rs * 0.7, a), Q(xS + 4, rs - 1.6, a)], X(0.4), X(1.1), radial(a), K.T);
      }
    });
  b.colHull(Array.from({ length: 16 }, (_, i) => polar(X(xS + (i < 8 ? -6 : 6)), X(rs), (i * TAU) / 8)));
  b.view('drive', [X(-400), X(80), X(110)], [X(-262), 0, X(15)], 44);
}

//
function wings(K, H) {
  const { b, lod, X, k } = K,
    ry = H.ry / k,
    rz = H.rz / k,
    xa0 = H.x0 / k;
  const span = Math.max(rz + 50, H.P.radiatorSpan / k),
    r0 = rz * 0.82,
    nbk = 4,
    pr = (span - r0) / nbk,
    xB = xa0 - 2;
  const ext = [
    [xB - 62, xB + 44],
    [xB - 66, xB + 34],
    [xB - 70, xB + 24],
    [xB - 72, xB + 14],
  ];
  for (const sg of [-1, 1]) {
    let O = [0, X(-ry * 0.35), X(sg * r0)];
    const root = [0, X(-ry * 0.1), X(sg * 12)];
    for (let i = 0; i < nbk; i++) {
      const a = sg > 0 ? Math.PI / 2 + (0.3 - 0.09 * i) : -(Math.PI / 2 + (0.3 - 0.09 * i)),
        d = radial(a),
        n = tangent(a),
        base = O;
      O = madd(O, d, X(pr));
      const at = (v, x, o = 0) => madd(madd(madd(base, d, X(v * pr)), n, X(o)), AX, X(x));
      const [xa, xf] = ext[i],
        g = lod > 1 ? 0 : 1.1 / pr;
      const halves = [
        [xa, xB - 3],
        [xB + 3, xf],
      ];
      for (const [h0, h1] of halves) {
        const dir = h1 < xB ? -1 : 1,
          xr = dir < 0 ? h1 : h0,
          xe = dir < 0 ? h0 : h1,
          len = h1 - h0;
        const X_ = (t) => xr + dir * t; //
        const quiet = sg > 0 && dir > 0 && i < 3,
          nseg = len > 40 ? 2 : 1,
          splitAt = len > 40 ? mix(3, len, 0.42 + 0.1 * (i % 2)) : len,
          seg = (j) => (nseg === 1 ? [3, len] : j ? [splitAt, len] : [3, splitAt]);
        //
        const cell = (s, j) => [
          s ? 0.5 + 0.5 / pr : g,
          s ? 1 - g : 0.5 - 0.5 / pr,
          X_(seg(j)[0] + 0.2),
          X_(seg(j)[1] - 0.4),
        ];
        const quadP = (va, vb, p, q, t) =>
          K.patch(
            (u, v) => at(mix(va, vb, v), mix(p, q, u), t),
            (u, v) => at(mix(va, vb, v), mix(p, q, u), -t),
            1,
            1,
            { own: lod === 0, flags: 0 },
          );
        for (const tone of [0, 1])
          K.use(
            'radiator',
            'radiator-panel',
            () => {
              if (lod === 2) {
                if (!tone) quadP(g, 1 - g, h0, h1, 0.3);
                return;
              }
              for (let s = 0; s < 2; s++)
                for (let j = 0; j < nseg; j++) if (((i + s) % 3 === 0 ? 1 : 0) === tone) quadP(...cell(s, j), 0.3);
            },
            {
              age: 0.34 - i * 0.03,
              tint: quiet
                ? lod
                  ? [0.74, 0.75, 0.78]
                  : [0.66, 0.67, 0.7]
                : tone
                  ? [0.72, 0.73, 0.76]
                  : [0.82, 0.83, 0.86],
            },
          );
        if (lod === 2) continue;
        K.use(
          'steel',
          'header-backing',
          () =>
            K.patch(
              (u, v) => at(mix(g, 1 - g, v), mix(xr, X_(3.2), u), 0.15),
              (u, v) => at(mix(g, 1 - g, v), mix(xr, X_(3.2), u), -0.15),
              1,
              1,
            ),
          { age: 0.3 },
        );
        //
        K.use(
          'steel',
          'coolant-headers',
          () => {
            K.rod(at(g, X_(1.4)), at(1 - g, X_(1.4)), X(0.9), K.C8);
            for (const o of [-1, 1])
              K.rod(at(0.5, X_(1.4), o * 0.7), at(0.5, xe - dir * 1.2, o * 0.6), X(0.6), K.C8, X(0.3));
            K.rod(at(g + 0.02, xe - dir * 1.0), at(1 - g - 0.02, xe - dir * 1.0), X(0.4), K.C6);
            if (nseg > 1 && !quiet) K.rod(at(g + 0.01, X_(splitAt)), at(1 - g - 0.01, X_(splitAt)), X(0.4), K.C6);
          },
          { age: 0.3 },
        );
        K.use(
          quiet ? 'steel' : 'anodised',
          'manifold-taps',
          () => {
            K.obox(at(0.5, X_(2.2)), AX, d, X(1.6), X(1.2), X(1.4), K.CH);
            if (nseg > 1) K.obox(at(0.5, X_(splitAt)), AX, d, X(1.2), X(0.9), X(1.1), K.CH);
            for (const v of [0.25, 0.75]) K.rod(at(v, X_(-1.5)), at(v, X_(1.4)), X(0.8), K.C8);
          },
          { age: 0.28 },
        );
        //
        K.use(
          quiet ? 'steel' : 'anodised',
          'fluid-channels',
          () => {
            const m = quiet ? (lod ? 0 : 3) : lod ? 3 : 8;
            for (let s = 0; s < 2; s++)
              for (let j = 0; j < nseg; j++) {
                const [va, vb, p, q] = cell(s, j);
                for (let c = 0; c < m; c++) {
                  const v = mix(va, vb, (c + 0.5) / m);
                  K.beam(at(v, p), at(v, q), X(lod ? 0.42 : 0.38), X(0.1), d, RECT, 1, false);
                }
              }
          },
          { age: 0.3 },
        );
        K.use(
          quiet ? 'steel' : 'anodised',
          'radiator-edges',
          () => {
            K.beam(at(g, xe), at(1 - g, xe), X(0.6), X(0.4), AX, RECT);
            for (const v of [g, 1 - g]) K.beam(at(v, h0), at(v, h1), X(0.55), X(0.35), d, RECT);
          },
          { age: 0.3 },
        );
      }
      const calm = sg > 0 && i < 3;
      if (calm)
        K.use(
          'steel',
          'radiator-manifold-fwd',
          () => K.beam(at(0.5, xB), at(0.5, xf + 0.6), X(0.8), X(0.75), d, K.CH),
          { age: 0.28 },
        );
      K.use(
        'anodised',
        'radiator-manifold',
        () => {
          K.beam(at(0.5, xa - 0.6), at(0.5, calm ? xB : xf + 0.6), X(0.8), X(0.6), d, K.CH);
          const w = 2.6 - 0.4 * i;
          K.beam(at(-0.01, xB), at(1.01, xB), X(w), X(w * 1.1), AX, K.CH, (w - 0.4) / w);
          if (lod < 2) {
            for (const o of [-1, 1]) K.rod(at(0, xB, o * (w + 0.9)), at(1, xB, o * (w + 0.5)), X(0.75 - 0.08 * i));
            K.obox(at(0, xB), AX, d, X(4 - 0.4 * i), X(1.2), X(w + 1.8), K.CH);
          }
        },
        { age: 0.28 },
      );
      b.colHull([at(0, xa), at(0, xf), at(1, xf), at(1, xa)].flatMap((p) => [madd(p, n, 1), madd(p, n, -1)]));
    }
    const A0 = madd(root, AX, X(xB)),
      A1 = [X(xB), X(-ry * 0.35), X(sg * r0)];
    K.use(
      'paint-grey',
      'radiator-yoke',
      () => {
        K.beam(A0, madd(A1, [0, -0.2, sg], X(4)), X(4), X(4.2), [0, 1, 0], K.CH, 0.75);
        K.beam(
          [X(xB + 16), X(-ry * 0.5), X(sg * rz * 0.5)],
          [X(xB + 6), X(-ry * 0.45) - 2, X(sg * (r0 + pr))],
          X(1),
          X(1.1),
          [0, 1, 0],
          K.I,
        );
        K.beam([X(xB - 20), X(-4), X(sg * 18)], madd(A1, [0, 0, sg], X(pr * 0.8)), X(1), X(1.1), [0, 1, 0], K.I);
        K.obox(A1, AX, [0, 1, 0], X(7), X(4.5), X(5), K.CH);
      },
      { age: 0.28 },
    );
    if (lod < 2)
      K.use('brushed', 'supply-lines', () => {
        for (const o of [-1.3, 1.3])
          K.sweep(
            [
              [X(xB - 14 + o), X(-2), X(sg * 20)],
              [X(xB - 4 + o), A1[1] + X(4.4), A1[2] - X(sg * 4)],
              [X(xB + o), A1[1] + X(3), A1[2] + X(sg * 4)],
            ],
            X(0.9),
            X(0.9),
            [0, 1, 0],
            K.C8,
          );
      });
    K.tank(xB + 14, xB + 50, 7, [0, X(-ry * 0.62 - 3), X(sg * rz * 0.55)], 'anodised', 'propellant-tank', {
      wrap: 'gold',
    });
    b.colCapsule(
      [X(xB + 20), X(-ry * 0.62 - 3), X(sg * rz * 0.55)],
      [X(xB + 44), X(-ry * 0.62 - 3), X(sg * rz * 0.55)],
      X(7),
    );
    b.zone('heat', A1, X(30), 0.4);
  }
}
