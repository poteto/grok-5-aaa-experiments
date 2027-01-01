//
import { MAT } from './mats.js';
import { xfT, xfRZ, xfMul, sagPath, roundPath } from './geo.js';
import { latheX, bolt } from './parts.js';

const X = (s) => -s;
//
function slab(g, a0, a1, b0, b1, out, th = 0.015) {
  const d = [a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]],
    e = [b0[0] - a0[0], b0[1] - a0[1], b0[2] - a0[2]];
  let n = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]];
  const l = Math.hypot(...n);
  n = n.map((v) => v / l);
  if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = n.map((v) => -v);
  const i = (p) => p.map((v, k) => v - n[k] * th);
  g.face(a0, a1, b1, b0, n);
  g.face(
    i(a0),
    i(a1),
    i(b1),
    i(b0),
    n.map((v) => -v),
  );
}

export function tenderExtras(g, L0, L1, coalEnd, w, y0, y1) {
  const dy = y1 - 0.35;
  //
  g.m(MAT.PAINT, 1).tint(0.11, 0.11, 0.11);
  g.boxMM([X(L1), 0.82, -0.3], [X(L0), 1.0, 0.3], 0.01);
  for (const s of [-1, 1]) {
    g.boxMM([X(L1), 0.97, s * 1.3], [X(L0), 1.0, s * 1.48], 0.004);
    g.boxMM([X(L1), 1.29, s * 1.3], [X(L0), 1.32, s * 1.5], 0.004);
    if (g.lod === 0) for (let st = L0 + 0.3; st < L1; st += 0.5) bolt(g, [X(st), 1.14, s * 1.46], [0, 0, s], 0.018);
    //
    g.m(MAT.STEEL, 1).tint(0.5, 0.5, 0.5);
    g.pipe(
      [
        [X(L1 - 0.2), y0 + 0.15, s * w],
        [X(L1 - 0.2), y0 + 0.15, s * (w + 0.07)],
        [X(L1 - 0.2), dy - 0.1, s * (w + 0.07)],
        [X(L1 - 0.2), dy - 0.1, s * w],
      ],
      0.015,
      0.04,
      6,
    );
    g.pipe(
      [
        [X(L0), y0 + 0.5, s * 1.2],
        [X(L0) + 0.07, y0 + 0.5, s * 1.2],
        [X(L0) + 0.07, dy, s * 1.2],
        [X(L0), dy, s * 1.2],
      ],
      0.015,
      0.04,
      6,
    );
    g.m(MAT.IRON, 0).tint(1, 1, 1);
    g.boxMM([X(L1 - 0.05), 0.55, s * 1.36], [X(L1 - 0.45), 0.58, s * 1.5], 0.004);
    for (const o of [0.05, 0.44]) g.boxMM([X(L1 - o) - 0.01, 0.55, s * 1.4], [X(L1 - o) + 0.01, 0.98, s * 1.45], 0);
    g.boxMM([X(L0) - 0.31, 0.5, s * 1.3], [X(L0) - 0.29, 1.0, s * 1.44], 0);
    g.boxMM([X(L0) + 0.04, 0.5, s * 1.3], [X(L0) + 0.06, 1.0, s * 1.44], 0);
    //
    g.m(MAT.BRASS, 1).tint(1, 1, 1);
    g.at(X(L0 - 0.1), 1.1, s * 0.8, () => g.cyl(0.07, -0.08, 0.1, 10));
    g.m(MAT.PAINT, 1).tint(0.11, 0.11, 0.11);
  }
  const m = X((L0 + L1) / 2);
  g.at(m + 0.2, 0.78, 0.6, () =>
    latheX(
      g,
      [
        [0, -0.6],
        [0.15, -0.56],
        [0.16, -0.5],
        [0.16, 0.5],
        [0.15, 0.56],
        [0, 0.6],
      ],
      16,
    ),
  );
  g.at(m, 0.8, -0.55, () =>
    latheX(
      g,
      [
        [0, -0.25],
        [0.13, -0.25, 1],
        [0.13, 0.2, 1],
        [0.05, 0.3, 1],
        [0.03, 0.7, 1],
        [0, 0.7],
      ],
      14,
    ),
  );
  g.m(MAT.IRON, 0).tint(1, 1, 1);
  g.rod([X(L1), 0.75, 0.4], [X(L0), 0.75, 0.4], 0.015, 5);
  //
  g.boxMM([X(L1 + 0.16), 0.98, -0.25], [X(L1 + 0.1), 1.06, 0.25], 0.008);
  for (const s of [-1, 1]) g.boxMM([X(L1 + 0.16), 0.76, s * 0.2 - 0.04], [X(L1 + 0.1), 1.06, s * 0.2 + 0.04], 0.008);
  //
  g.m(MAT.IRON, 0);
  g.boxMM([X(L0), 1.66, -0.7], [X(L0) + 0.25, 1.7, 0.7], 0.005);
  g.boxMM([X(L0) - 0.02, 1.3, -0.7], [X(L0) + 0.2, 1.66, 0.7], 0.01);
}
