import { MAT } from './mats.js';
import { xfT, xfRY, xfS, xfMul } from './geo.js';
import { latheX, hull2, bolt } from './parts.js';
import { LOCO as L } from './locoSpec.js';
const cast = (g) => g.m(MAT.PAINT, 1).tint(0.1, 0.1, 0.1);
const iron = (g) => g.m(MAT.IRON, 0).tint(1, 1, 1);
const under = (z) => L.boilerY - Math.sqrt(Math.max(L.smokeboxR ** 2 - z * z, 0));
function flank(n, grow = 0) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const z = 0.62 + 0.26 * (1 - t) ** 2.2 + 0.1 * Math.max(0, (t - 0.62) / 0.38) ** 1.8 + grow;
    pts.push([z, 0.95 + t * (under(0.7) + 0.05 - 0.95)]);
  }
  return pts;
}
const outline = (n, grow) => {
  const r = flank(n, grow);
  return [
    ...r,
    ...r
      .slice()
      .reverse()
      .map(([z, y]) => [-z, y]),
  ];
};
export function saddle(g) {
  const cx = -L.cyl,
    n = g.lod === 0 ? 14 : 6,
    hl = 0.46;
  cast(g);
  g.with(xfMul(xfT(cx, 0, 0), xfRY(Math.PI / 2)), () => {
    g.extrude(outline(n, 0), -hl, hl, 0.03, { crease: 40 });
    if (g.lod < 2)
      for (const e of [-1, 1]) {
        const i = flank(n, -0.07);
        for (const s of [1, -1]) {
          const ring = [...flank(n, 0.012), ...i.slice().reverse()].map(([z, y]) => [z * s, y]);
          g.extrude(ring, e > 0 ? hl - 0.01 : -hl - 0.035, e > 0 ? hl + 0.035 : -hl + 0.01, 0.01, { crease: 40 });
        }
      }
  });
  g.extrude(
    hull2(
      [
        [cx - 0.4, L.R - 0.14, 0.1],
        [cx + 0.4, L.R - 0.14, 0.1],
        [cx - 0.4, L.R + 0.2, 0.1],
        [cx + 0.4, L.R + 0.2, 0.1],
      ],
      g.lod ? 8 : 16,
    ),
    -L.cylZ + 0.3,
    L.cylZ - 0.3,
    0.03,
    { crease: 40 },
  );
  if (g.lod === 2) return;
  g.with(xfT(cx, L.boilerY, 0), () => {
    const R = L.smokeboxR,
      a = 0.82;
    latheX(
      g,
      [
        [R - 0.01, -hl - 0.1, 1],
        [R + 0.035, -hl - 0.1, 1],
        [R + 0.035, hl + 0.1, 1],
        [R - 0.01, hl + 0.1, 1],
      ],
      64,
      { rRef: R, a0: -a, a1: a },
    );
  });
  for (const e of [-1, 1]) {
    const x = cx + e * hl;
    cast(g);
    g.boxMM([x - e * 0.01, 1.0, -0.07], [x + e * 0.06, 2.02, 0.07], 0.012);
    for (const s of [1, -1]) {
      g.beam([x + e * 0.015, 1.25, s * 0.07], [x + e * 0.015, 1.12, s * 0.62], 0.04, 0.04, 0.008);
      g.beam([x + e * 0.015, 1.9, s * 0.07], [x + e * 0.015, 2.02, s * 0.5], 0.04, 0.04, 0.008);
      g.with(xfMul(xfT(x, 1.58, s * 0.28), xfS(e, 1, 1)), () =>
        latheX(
          g,
          [
            [0.15, -0.01, 1],
            [0.15, 0.025, 1],
            [0.12, 0.03, 1],
            [0.1, 0.06],
            [0, 0.07],
          ],
          20,
        ),
      );
    }
    iron(g);
    for (const s of [1, -1]) {
      for (let y = 1.15; y < 1.98; y += 0.13) bolt(g, [x + e * 0.06, y, s * 0.04], [e, 0, 0], 0.02);
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        bolt(g, [x + e * 0.027, 1.58 + Math.cos(a) * 0.132, s * 0.28 + Math.sin(a) * 0.132], [e, 0, 0], 0.014);
      }
      for (let z = 0.12; z < 0.7; z += 0.14) {
        const zz = s * z,
          yy = under(zz),
          d = [0, (yy - L.boilerY) / L.smokeboxR, zz / L.smokeboxR];
        bolt(g, [x + e * 0.06, yy + d[1] * 0.035, zz + d[2] * 0.035], [0, d[1], d[2]], 0.02);
      }
    }
  }
  g.sides(() => {
    cast(g);
    for (const dx of [-0.3, 0.3]) {
      const f = flank(n, 0.015).filter((p) => p[1] > 1.3);
      for (let i = 0; i < f.length - 1; i += 2) {
        const a = f[i],
          b = f[Math.min(i + 2, f.length - 1)];
        g.beam([cx + dx, a[1], a[0]], [cx + dx, b[1], b[0]], 0.05, 0.05, 0.008, { ext: 0.01 });
      }
    }
    for (const [x0, x1] of [
      [cx + 0.55, cx + 1.25],
      [cx - 0.95, cx - 0.55],
    ]) {
      g.extrude(
        hull2(
          [
            [x0 + 0.05, 1.1, 0.05],
            [x1 - 0.05, 1.1, 0.05],
            [x0 + 0.05, 1.22, 0.05],
            [x1 - 0.05, 1.22, 0.05],
          ],
          8,
        ),
        0.6,
        0.635,
        0.008,
      );
    }
    g.extrude(
      [
        [cx + 0.48, 0.62],
        [cx + 0.6, 0.62],
        [cx + 0.95, 1.1],
        [cx + 0.48, 1.1],
      ],
      0.58,
      0.625,
      0.008,
    );
    iron(g);
    for (const [x0, x1] of [
      [cx + 0.55, cx + 1.25],
      [cx - 0.95, cx - 0.55],
    ])
      for (let x = x0 + 0.07; x < x1 - 0.03; x += 0.13)
        for (const y of [1.12, 1.21]) bolt(g, [x, y, 0.635], [0, 0, 1], 0.022);
    for (const [x, y] of [
      [0.56, 0.75],
      [0.56, 0.92],
      [0.68, 0.98],
      [0.8, 1.05],
    ])
      bolt(g, [cx + x, y, 0.625], [0, 0, 1], 0.022);
  });
  cast(g);
}
export function cylinderNeck(g, cx, cy, vy, z, hl) {
  cast(g);
  g.boxMM([cx - hl + 0.12, cy + 0.15, z - 0.17], [cx + hl - 0.12, vy - 0.05, z + 0.17], 0.04);
  if (g.lod === 2) return;
  for (const e of [-1, 1])
    g.at(cx + e * (hl - 0.24), 0, z + 0.1, () =>
      g.lathe(
        [
          [0.1, cy + 0.25],
          [0.13, cy + 0.36],
          [0.11, cy + 0.43],
          [0.12, vy - 0.12],
          [0.1, vy - 0.05],
        ],
        16,
      ),
    );
  g.boxMM([cx - 0.02, cy + 0.3, z + 0.1], [cx + 0.02, vy - 0.15, z + 0.23], 0.008);
}
export function frontMass(g) {
  const cx = -L.cyl,
    x0 = cx + 0.4,
    x1 = -(L.sbFront + 0.12),
    deck = L.beamY + 0.23,
    bx = -L.frameFront;
  const n = g.lod ? 6 : 12;
  cast(g);
  const side = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      z = 0.6 + 0.12 * (1 - t) ** 3 + 0.1 * t ** 3;
    side.push([z, deck - 0.02 + t * (under(0.7) + 0.08 - deck)]);
  }
  const across = (x, fn) => g.with(xfMul(xfT(x, 0, 0), xfRY(Math.PI / 2)), fn);
  across((x0 + x1) / 2, () =>
    g.extrude(
      [
        ...side,
        ...side
          .slice()
          .reverse()
          .map(([z, y]) => [-z, y]),
      ],
      -(x1 - x0) / 2,
      (x1 - x0) / 2,
      0.03,
      { crease: 40 },
    ),
  );
  g.boxMM([cx + 0.3, deck - 0.05, -0.9], [-(L.sbFront + 0.25), deck, 0.9], 0.006);
  const fr = [
    [cx + 0.3, 0.5],
    [cx + 0.7, 0.5],
    [-1.9, 0.86],
    [bx - 0.15, 0.9],
    [bx - 0.15, deck - 0.03],
    [cx + 0.3, deck - 0.03],
  ];
  g.extrude(fr, -0.58, 0.58, 0.015);
  g.extrude(
    [
      [cx + 0.3, 0.45],
      [-1.6, 0.62],
      [bx - 0.15, 0.9],
      [bx - 0.15, 1.2],
      [cx + 0.3, 1.2],
    ],
    -0.36,
    0.36,
    0.01,
  );
  g.boxMM([-(L.sbFront + 0.3), 1.0, -1.38], [-(L.sbFront + 0.18), deck - 0.02, 1.38], 0.01);
  g.boxMM([-(L.sbFront + 0.3), 1.08, -1.4], [bx - 0.18, deck - 0.02, 1.4], 0.01);
  const gs = [
    [bx - 0.45, deck - 0.01],
    [bx - 0.45, deck + 0.08],
  ];
  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    gs.push([
      bx - 0.45 + (x1 + 0.06 - (bx - 0.45)) * Math.sin(t * 1.5708),
      deck + 0.08 + 0.62 * (1 - Math.cos(t * 1.5708)),
    ]);
  }
  gs.push([x1 - 0.1, deck + 0.7], [x1 - 0.1, deck - 0.01]);
  for (const s of [1, -1]) g.extrude(gs, s * 0.6 - 0.06, s * 0.6 + 0.06, 0.012);
  g.extrude(
    hull2(
      [
        [x1, deck + 0.04, 0.05],
        [x1 + 0.5, deck + 0.04, 0.05],
        [x1, deck + 0.24, 0.06],
        [x1 + 0.42, deck + 0.24, 0.06],
      ],
      10,
    ),
    -0.55,
    0.55,
    0.02,
    { crease: 40 },
  );
  if (g.lod === 2) return;
  g.boxMM([x1 - 0.02, deck + 0.3, -0.06], [x1 + 0.06, 2.03, 0.06], 0.012);
  for (const s of [1, -1]) {
    g.with(xfT(x1, 1.86, s * 0.3), () =>
      latheX(
        g,
        [
          [0.13, -0.01, 1],
          [0.13, 0.03, 1],
          [0.1, 0.035, 1],
          [0.08, 0.06],
          [0, 0.07],
        ],
        18,
      ),
    );
    for (const dx of [0.35, 0.8]) g.boxMM([x0 + dx - 0.03, deck, s * 0.58], [x0 + dx + 0.03, 2.2, s * 0.68], 0.01);
    g.boxMM([x0, 1.5, s * 0.58], [x1 - 0.05, 1.56, s * 0.66], 0.01);
    g.boxMM([bx - 0.4, deck - 0.01, s * 0.5], [x1, deck + 0.03, s * 0.72], 0.006);
  }
  iron(g);
  for (const s of [1, -1]) {
    for (let y = deck + 0.5; y < 2.0; y += 0.1) bolt(g, [x1 + 0.06, y, s * 0.035], [1, 0, 0], 0.018);
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      bolt(g, [x1 + 0.03, 1.86 + Math.cos(a) * 0.115, s * 0.3 + Math.sin(a) * 0.115], [1, 0, 0], 0.014);
    }
    for (let x = x1 + 0.1; x < bx - 0.42; x += 0.18) bolt(g, [x, deck + 0.03, s * 0.685], [0, 1, 0], 0.018);
    for (let x = -(L.sbFront + 0.2); x < bx - 0.25; x += 0.22) bolt(g, [x, 1.17, s * 1.4], [0, 0, s], 0.02);
    for (let x = x0 + 0.15; x < x1 - 0.1; x += 0.16) bolt(g, [x, 1.53, s * 0.66], [0, 0, s], 0.018);
  }
  cast(g);
}
