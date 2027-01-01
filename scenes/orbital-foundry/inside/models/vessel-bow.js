//
import { clamp, add, mix, polar, radial, tangent, AX, UP, TAU, RECT } from './vessel-kit.js';

export function buildBow(K, P, xb) {
  const { b, lod, pick, X } = K,
    V = (x, y, z) => [X(x), X(y), X(z)];
  const sr = clamp(P.bowShield, 22, 48),
    bw = clamp(P.shieldWidth, 0.8, 1.6);
  //
  const S = [
    [1, -0.5],
    [1, 0.5],
    [0.78, 1],
    [-0.78, 1],
    [-1, 0.5],
    [-1, -0.5],
    [-0.78, -1],
    [0.78, -1],
  ];
  //
  const ring = ([x, hz, hy, y = 0, z = 0], g = 0) => S.map(([a, c]) => V(x, y + c * (hy + g), z + a * (hz + g)));
  const block = (St) =>
    b.loft(
      St.map((s) => ring(s)),
      { crease: 0.3 },
    );
  const at = (St, x) => {
    let i = 0;
    while (i < St.length - 2 && St[i + 1][0] < x) i++;
    const f = (x - St[i][0]) / (St[i + 1][0] - St[i][0]);
    return [0, 1, 2, 3, 4].map((j) => mix(St[i][j] ?? 0, St[i + 1][j] ?? 0, f));
  };
  //
  const panel = (St, e, x0, x1, f0, f1, o, inn = -0.2) => {
    const G = (g) =>
      [
        [x0, f0],
        [x1, f0],
        [x1, f1],
        [x0, f1],
      ].map(([x, f]) => {
        const [, hz, hy, y, z] = at(St, x),
          A = S[e],
          B = S[(e + 1) % 8];
        const nz = (B[1] - A[1]) * hy,
          ny = -(B[0] - A[0]) * hz,
          l = Math.hypot(nz, ny);
        return V(x, y + mix(A[1], B[1], f) * hy + (ny / l) * g, z + mix(A[0], B[0], f) * hz + (nz / l) * g);
      });
    K.hex([...G(inn), ...G(o)]);
  };
  //
  const clad = (St, x0, x1, faces, rows, seedo = 0) => {
    const groups = [[], []];
    const steps = lod ? [18, 24, 14, 20] : [6, 9, 5, 8];
    for (const e of faces) {
      const cuts =
        rows >= 6
          ? [0, 0.12, 0.27, 0.36, 0.5, 0.64, 0.73, 0.88, 1]
          : rows === 4
            ? [0, 0.2, 0.5, 0.8, 1]
            : rows === 3
              ? [0, 0.3, 0.62, 1]
              : rows === 2
                ? [0, 0.6, 1]
                : [0, 1];
      for (let r = 0; r < cuts.length - 1; r++) {
        let x = x0,
          i = e + r * 3 + seedo;
        while (x < x1 - 1) {
          let w = steps[i++ % 4];
          if (x1 - x - w < 7) w = x1 - x;
          groups[(r + seedo) % 4 === 2 ? 1 : 0].push([
            e,
            x + 0.06,
            x + w - 0.06,
            cuts[r] + 0.008,
            cuts[r + 1] - 0.008,
            0.12,
          ]);
          x += w;
        }
      }
    }
    return groups;
  };
  const skinOn = (St, groups, fin = 'paint-white') => {
    if (lod < 2)
      groups.forEach(
        (g, i) =>
          g.length &&
          K.use(fin, 'bow-cladding', () => g.forEach((p) => panel(St, ...p)), {
            age: 0.3,
            tint: [0.86, 0.86, 0.85].map((v) => v * (fin === 'mli-cloth' ? 1.1 : 1) * (i ? 0.94 : 1)),
          }),
      );
  };
  //
  const x0 = xb + 4;
  K.use('paint-grey', 'bow-neck', () =>
    block([
      [x0 - 2, 11, 11],
      [x0 + 8, 15, 13],
      [x0 + 14, 26, 15],
    ]),
  );
  //
  const M1 = [
    [x0 + 12, 26, 14],
    [x0 + 18, 34, 17],
    [x0 + 58, 34, 17],
    [x0 + 66, 28, 13],
  ];
  K.use('mli-cloth', 'crew-block', () => block(M1), { tint: [0.84, 0.84, 0.83], age: 0.3 });
  skinOn(M1, clad(M1, x0 + 19, x0 + 57, [1, 3, 5, 7], 3), 'mli-cloth');
  skinOn(M1, clad(M1, x0 + 19, x0 + 57, [2, 6], 8));
  //
  const M2 = [
    [x0 + 20, 14, 3, 17, 0],
    [x0 + 26, 20, 6, 21],
    [x0 + 52, 20, 6, 21],
    [x0 + 60, 15, 3, 18],
  ];
  K.use('paint-grey', 'command-tier', () => block(M2), { tint: [1.5, 1.5, 1.5] });
  skinOn(M2, clad(M2, x0 + 27, x0 + 51, [2], 4, 1));
  skinOn(M2, clad(M2, x0 + 27, x0 + 51, [1, 3], 1, 1));
  const M3 = [
    [x0 + 22, 14, 3, -17],
    [x0 + 27, 18, 6, -21],
    [x0 + 50, 18, 6, -21],
    [x0 + 56, 13, 3, -17],
  ];
  K.use('paint-grey', 'hangar-tier', () => block(M3), { tint: [1.2, 1.2, 1.2] });
  skinOn(M3, clad(M3, x0 + 28, x0 + 49, [0, 4, 5, 7], 1, 1));
  K.use('paint-black', 'hangar-door', () => {
    panel(M3, 6, x0 + 30, x0 + 47, 0.15, 0.85, 0.2);
  });
  if (lod < 2)
    K.use('anodised', 'hangar-door-ribs', () => {
      for (const f of [0.3, 0.5, 0.7]) panel(M3, 6, x0 + 30, x0 + 47, f, f + 0.015, 0.45, 0.1);
      panel(M3, 6, x0 + 38.3, x0 + 38.7, 0.15, 0.85, 0.5, 0.1);
    });
  //
  for (const s of [-1, 1]) {
    const M4 = [
      [x0 + 24, 5, 7, 0, s * 32],
      [x0 + 29, 8, 10, 0, s * 35],
      [x0 + 49, 8, 10, 0, s * 35],
      [x0 + 54, 5, 7, 0, s * 32],
    ];
    K.use('paint-white', 'docking-shoulder', () => block(M4), { tint: [0.72, 0.72, 0.72] });
    skinOn(M4, clad(M4, x0 + 30, x0 + 48, s > 0 ? [1, 2, 6, 7] : [2, 3, 5, 6], 2, 2));
    const p = K.port(V(x0 + 39, 0, s * 43), [0, 0, s], 3.2);
    b.socket(s > 0 ? 'dock-2' : 'dock-3', 'dock', p, [0, 0, s], UP, 3.2);
    b.zone('handling', p, X(14), 1);
    //
    K.use(
      'paint-grey',
      'shoulder-trunk',
      () => {
        block([
          [x0 + 15, 1, 2, 0, s * 28],
          [x0 + 19, 2.2, 2.6, 0, s * 35],
          [x0 + 27, 3, 4, 0, s * 35],
        ]);
        block([
          [x0 + 52, 3, 4, 0, s * 35],
          [x0 + 58, 2, 2.4, 0, s * 35],
          [x0 + 63, 1, 1.5, 0, s * 30],
        ]);
      },
      { tint: [1.2, 1.2, 1.22] },
    );
    if (lod < 2)
      K.use('steel', 'port-lines', () => {
        for (const y of [-1.2, 1.2, -2.2]) K.rod(V(x0 + 29.5, y, s * 43.3), V(x0 + 35, y, s * 43.3), X(0.25), K.C6);
      });
  }
  K.use('steel', 'block-joint', () => {
    for (const x of [x0 + 18.4, x0 + 57.6])
      b.loft([ring(at(M1, x - 0.3), 0.15), ring(at(M1, x + 0.3), 0.15)], { crease: 0.3 });
  });
  //
  K.use(
    'paint-black',
    'bridge-band',
    () => {
      for (const e of [0, 4]) {
        panel(M2, e, x0 + 28, x0 + 51, 0.64, 0.8, 0.08);
        panel(M2, e, x0 + 33, x0 + 46, 0.22, 0.38, 0.08);
      }
    },
    { tint: [1.3, 1.3, 1.3] },
  );
  for (const s of [-1, 1]) {
    K.windows(V(x0 + 39.5, 21 + 1.32, s * 20.1), AX, UP, [0, 0, s], Math.floor(19 * K.k), 1, 1.1, 3, 0.75);
    K.windows(V(x0 + 39.5, 21 - 1.2, s * 20.1), AX, UP, [0, 0, s], Math.floor(10 * K.k), 1, 1.15, 3, 0.6);
  }
  if (lod < 2)
    K.use('steel', 'trunk-runs', () => {
      for (const s of [-1, 1])
        for (const [y, r] of [
          [-4.5, 0.35],
          [-5.4, 0.25],
          [5, 0.3],
        ])
          for (const [a, c] of [
            [18.5, 26],
            [52, 57.5],
          ])
            K.rod(V(x0 + a, y, s * 34.4), V(x0 + c, y, s * 34.4), X(r), K.C6);
    });
  //
  if (lod === 0)
    for (const s of [-1, 1])
      for (const y of [-4, 4]) {
        K.use('paint-black', 'bow-band', () => K.box(V(x0 + 66, y, s * 20), 0.2, 0.5, X(5)));
        K.windows(add(V(x0 + 66, y, s * 20), [0.2, 0, 0]), [0, 0, 1], UP, AX, Math.floor(8 * K.k), 1, 1.1, 2, 0.6);
      }
  //
  if (lod < 2) {
    K.use('anodised', 'bow-trench', () => K.box(V(x0 + 39, 27.6, 0), X(11), X(0.15), X(1.6)));
    K.use('brushed', 'bow-conduits', () => {
      for (const z of [-0.8, 0, 0.8]) K.rod(V(x0 + 28, 28.1, z), V(x0 + 50, 28.1, z), X(0.3), K.C6);
    });
    K.use(
      'radiator',
      'bow-coldplate',
      () => {
        for (const s of [-1, 1])
          for (const [x, l] of [
            [34, 6],
            [43.5, 3],
            [51, 3.8],
          ])
            K.box(V(x0 + x, 17.4, s * 23), X(l), X(0.3), X(2.6));
      },
      { tint: [0.78, 0.8, 0.86] },
    );
    K.use(
      'mli-gold',
      'bow-instruments',
      () => {
        K.box(V(x0 + 33, 28, 8), X(2.5), X(1), X(2), true);
        K.box(V(x0 + 38, 27.7, 8.5), X(1.2), X(0.7), X(1.3), true);
        K.box(V(x0 + 23, 17.8, -20), X(2), X(0.8), X(1.8), true);
      },
      { tint: [0.8, 0.76, 0.72] },
    );
  }
  //
  const xs = 289;
  const wide = (fn) =>
    b.with(() => {
      b.scale(1, 0.72, 1.45 * bw);
      fn();
    });
  const QS = (x, r, a) => [X(x), X(r) * Math.cos(a) * 0.72, X(r) * Math.sin(a) * 1.45 * bw];
  const face = (r) => xs + mix(9, -4, clamp((r - 10) / (sr - 10), 0, 1) ** 1.25); //
  const back = (r) => face(r) - mix(3.2, 1.0, clamp((r - 10) / (sr - 10), 0, 1));
  const rr = [8, 10, 12, ...[0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1].map((f) => 10 + (sr - 10) * f)];
  const NSH = pick(64, 40, 24);
  K.use(
    'paint-grey',
    'shield-mast',
    () =>
      K.rev(
        [
          [x0 + 64, 0],
          [x0 + 64, 11],
          [x0 + 68, 8.5],
          [xs + 6, 7.5],
          [xs + 6, 0],
        ],
        { n: 32 },
      ),
    { tint: [1.1, 1.1, 1.1] },
  );
  K.use(
    'anodised',
    'dust-shield',
    () =>
      wide(() =>
        K.rev(
          [
            ...rr.map((r) => [back(r), r]),
            ...rr
              .slice()
              .reverse()
              .map((r) => [face(r), r]),
          ],
          { n: NSH, crease: 0.8 },
        ),
      ),
    { tint: [0.62, 0.62, 0.64], age: 0.35 },
  );
  //
  K.use(
    'paint-grey',
    'shield-spars',
    () => {
      for (let i = 0; i < 6; i++) {
        const a = ((i + 0.5) / 6) * TAU,
          root = polar(X(x0 + 67), X(8), a);
        for (const f of lod === 2 ? [0.7] : [0.45, 0.78]) {
          const r = sr * f,
            tip = QS(back(r) - 0.8, r, a);
          K.beam(root, tip, X(0.5), X(f > 0.5 ? 1.5 : 1.0), polar(0, 1, a), K.I, 0.45);
        }
        for (const d of [-0.3, 0.3]) {
          const r = sr * 0.95;
          if (lod < 2) K.rod(QS(back(sr * 0.6), sr * 0.6, a), QS(back(r) - 0.3, r, a + d), X(0.22), K.C6);
        }
        K.sweep(
          [0.3, 0.45, 0.6, 0.78, 0.97].map((f) => QS(back(sr * f) - 0.6, sr * f, a)),
          X(0.4),
          X(0.8),
          AX,
          K.I,
          { s: (t) => 1.3 - 0.8 * t },
        );
      }
    },
    { tint: [1.25, 1.25, 1.25] },
  );
  if (lod < 2)
    K.use('anodised', 'spar-nodes', () => {
      for (let i = 0; i < 6; i++) {
        const a = ((i + 0.5) / 6) * TAU,
          root = polar(X(x0 + 67), X(8), a);
        for (const f of [0.45, 0.78]) {
          const tip = QS(back(sr * f) - 0.8, sr * f, a),
            d = tip.map((v, j) => root[j] - v);
          K.obox(tip, AX, radial(a), X(1.4), X(1.8), X(1.8), K.CH);
          K.obox(
            root.map((v, j) => v - d[j] * 0.04),
            AX,
            radial(a),
            X(2.2),
            X(2),
            X(2),
            K.CH,
          );
        }
      }
    });
  if (lod < 2)
    K.use('steel', 'shield-back-frames', () => {
      for (const f of [0.45, 0.62, 0.78, 0.95])
        K.sweep(
          Array.from({ length: NSH }, (_, i) => QS(back(sr * f) - 0.2, sr * f, (i / NSH) * TAU)),
          X(0.35),
          X(0.4),
          AX,
          K.CH,
          { closed: true },
        );
      for (let i = 0; i < 36; i += lod + 1) {
        const a = (i / 36) * TAU;
        K.sweep(
          [0.45, 0.62, 0.78, 0.97].map((f) => QS(back(sr * f) - 0.2, sr * f, a)),
          X(0.12),
          X(0.25),
          (p) => [-1, p[1] * 0.02, p[2] * 0.01],
          RECT,
        );
      }
    });
  //
  const G = [[], [], []],
    ng = pick(18, 12, 6);
  for (let i = 0; i < ng; i++)
    for (const [r0, r1, o2] of [
      [11, sr * 0.62, 0],
      [sr * 0.62, sr * 0.99, 0.3],
    ]) {
      const sext = Math.floor((i * 6) / ng),
        g = sext === 1 ? 2 : o2 ? 1 : 0;
      G[g].push([r0 + 0.15, r1 - 0.15, ((i + o2 + 0.012) / ng) * TAU, ((i + o2 + 0.988) / ng) * TAU]);
    }
  [
    ['mli-cloth', [0.85, 0.85, 0.85]],
    ['paint-white', [0.72, 0.72, 0.73]],
    ['anodised', [0.95, 0.95, 0.95]],
  ].forEach(
    ([fin, tint], g) =>
      G[g].length &&
      K.use(
        fin,
        'bumper-gores',
        () => {
          for (const [r0, r1, a, c] of G[g]) {
            const P_ = (u, v, d) => {
              const r = mix(r0, r1, v);
              return QS(face(r) + d, r, mix(a, c, u));
            };
            K.patch(
              (u, v) => P_(u, v, 0.5),
              (u, v) => P_(u, v, 0.1),
              pick(5, 3, 3),
              pick(5, 2, 1),
            );
          }
        },
        { tint, age: 0.4 },
      ),
  );
  //
  K.use('paint-white', 'docking-hub', () =>
    K.rev(
      [
        [xs, 9],
        [xs + 7, 9],
        [xs + 9, 10],
        [xs + 10, 11],
        [xs + 17, 11],
        [xs + 20, 7],
        [xs + 24, 6],
        [317, 6],
        [317, 0],
      ].map(([x, r], i) =>
        i >= 6 ? [x, i === 7 ? 0 : Math.min(r, 3.6 / K.k + 0.8)] : i === 5 ? [x, Math.min(r, 4 / K.k + 1)] : [x, r],
      ),
      { n: 40 },
    ),
  );
  K.use('anodised', 'hub-flange', () => {
    K.rev(K.hoop(xs + 16, 11.3, 1.6, 1.2), { n: 40 });
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.6;
    K.windows(polar(X(xs + 13), X(11), a), AX, tangent(a), radial(a), 3, 1, 1.3, 2, 0.6);
  }
  const tip = K.port([X(317), 0, 0], AX, 3.6, UP);
  b.socket('dock-1', 'dock', tip, AX, UP, 3.6);
  b.zone('handling', tip, X(16), 1);
  for (let i = 0; i < 4; i++) {
    if (i < 2) {
      const s = i ? -1 : 1;
      K.rcs('rcs-' + (i + 1), V(x0 + 39, 10, s * 36), UP, [0, 0, s]);
    } else {
      const s = i === 2 ? 1 : -1;
      K.rcs('rcs-' + (i + 1), V(x0 + 39, -10, s * 36), [0, -1, 0], [0, 0, s]);
    }
  }
  b.colBox(V(x0 + 39, 0, 0), V(50, 32, 64));
  b.colBox(V(x0 + 39, 21, 0), V(30, 12, 36));
  b.colBox(V(x0 + 39, -21, 0), V(26, 12, 32));
  b.colBox(V(x0 + 39, 0, 0), V(22, 16, 84));
  b.colCapsule(V(xb, 0, 0), V(314, 0, 0), X(8));
  b.colHull(Array.from({ length: 16 }, (_, i) => QS(292 + (i < 8 ? -5 : 1), sr, (i * TAU) / 8)));
  b.view('bow', V(345, 75, 150), V(262, 0, 0), 38);
}
