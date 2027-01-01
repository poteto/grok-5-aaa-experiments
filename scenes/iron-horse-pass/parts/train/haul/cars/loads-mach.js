//
import {
  K,
  C,
  S,
  L,
  B,
  at,
  rot,
  latheAt,
  latheZ,
  latheX,
  latheY,
  cylZ,
  cylX,
  cylY,
  rod,
  torus,
  rivet,
  rivets,
  rivetRing,
  bolt,
  PI,
  TAU,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  lerp,
  lerp3,
  shade,
  mixc,
  xfT,
  xfRZ,
  xfRX,
  xfRY,
  xfMul,
  xfAlongX,
  xfBasis,
  rng,
  noise2,
} from './loads-kit.js';

export const green = (g, k = 1, w = 0.45) => S(g, K.GLOSS, shade(C.green, k), w);
export const red = (g, k = 1, w = 0.45) => S(g, K.GLOSS, shade(C.red, k), w);
export const steel = (g, k = 1, w = 0.25) => S(g, K.METAL, shade([0.4, 0.405, 0.41], k), Math.min(1, w + 0.7));
export const brass = (g, k = 1, w = 0.3) => S(g, K.METAL, shade([0.46, 0.4, 0.31], k), 1);
export const iron = (g, k = 1, w = 0.4) => S(g, K.IRON, shade(C.iron, k), w);
export const black = (g, k = 1, w = 0.4) => S(g, K.PAINT, shade(C.black, k), w);

/*                                                                     */
export function spoke(g, a, r0, r1, w0, w1, t0, t1, bend = 0, z = 0) {
  const n = L(g, 5, 3, 2),
    m = L(g, 8, 6, 4),
    b = g.nv;
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      r = lerp(r0, r1, u),
      ang = a + bend * u * u + bend * 0.3 * u;
    const flare = g.lod ? 1 : 1 + 0.45 * Math.pow(Math.abs(u * 2 - 1), 4);
    const w = lerp(w0, w1, u) * flare,
      t = lerp(t0, t1, u) * (1 + (flare - 1) * 0.6);
    const ca = Math.cos(ang),
      sa = Math.sin(ang);
    for (let j = 0; j <= m; j++) {
      const q = ((j + (m === 4 ? 0.5 : 0)) / m) * TAU,
        cq = Math.cos(q),
        sq = Math.sin(q),
        e = m === 4 ? 1.3 : 1;
      g.v(
        [ca * r - sa * cq * w * e, sa * r + ca * cq * w * e, z + sq * t * e],
        [((-sa * cq) / w) * t, ((ca * cq) / w) * t, sq],
        r,
        q * w,
      );
    }
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const k = b + i * (m + 1) + j;
      g.quad(k, k + 1, k + m + 2, k + m + 1);
    }
}

/*                                                                 */
export function flywheel(g, x, y, z, R, side, phase, o = {}) {
  const w = o.w || 0.24,
    d = (o.d || 0.21) * L(g, 1, 1.15, 1.4),
    ri = R - d,
    segs = L(g, 64, 72, 48),
    lod = g.lod;
  const paint = o.paint || red;
  at(g, x, y, z, () => {
    //
    paint(g);
    if (lod === 2)
      latheZ(
        g,
        0,
        0,
        0,
        [
          [ri, w / 2],
          [ri, -w / 2, 1],
          [R, -w / 2, 1],
          [R, w / 2, 1],
          [ri, w / 2],
        ],
        segs,
      );
    else if (lod === 1)
      latheZ(
        g,
        0,
        0,
        0,
        [
          [ri + 0.05, w * 0.18],
          [ri, 0],
          [ri + 0.07, -w / 2, 1, 1],
          [R, -w / 2, 1],
          [R, w / 2, 1],
          [ri + 0.16, w / 2],
          [ri + 0.07, w / 2, 1, 1],
          [ri + 0.05, w * 0.18],
        ],
        segs,
      );
    else
      latheZ(
        g,
        0,
        0,
        0,
        [
          [ri + 0.05, w * 0.18],
          [ri, w * 0.12],
          [ri, -w * 0.12],
          [ri + 0.05, -w * 0.18],
          [ri + 0.07, -w / 2, 1, 1],
          [ri + 0.16, -w / 2],
          [R - 0.012, -w / 2, 1, 1],
          [R, -w / 2 + 0.012, 1],
          [R, w / 2 - 0.012, 1],
          [R - 0.012, w / 2, 1, 1],
          [ri + 0.16, w / 2],
          [ri + 0.07, w / 2, 1, 1],
          [ri + 0.05, w * 0.18],
        ],
        segs,
      );
    //
    const rimS = o.rim ? () => S(g, K.GLOSS, o.rimC || [0.5, 0.49, 0.48], 0.5) : () => steel(g, 1, 0.2);
    const rv0 = g.nv;
    rimS();
    latheZ(
      g,
      0,
      0,
      0,
      lod
        ? [
            [R + 0.006, -w / 2],
            [R + 0.006, w / 2],
          ]
        : [
            [R - 0.004, -w / 2 + 0.004],
            [R + 0.004, -w / 2 + 0.014],
            [R + 0.01, 0],
            [R + 0.004, w / 2 - 0.014],
            [R - 0.004, w / 2 - 0.004],
          ],
      segs,
    );
    if (o.rim) {
      //
      const r0 = R - o.rim,
        r1 = R - (lod === 2 ? 0 : 0.008);
      for (const s of [-1, 1]) {
        const zz = s * (w / 2 + 0.006);
        const pr = lod
          ? [
              [r0, zz],
              [r1, zz],
            ]
          : [
              [r0, zz - s * 0.006],
              [r0 + 0.008, zz, 1],
              [r1, zz, 1],
              [R + 0.004, zz - s * 0.02],
            ];
        latheZ(g, 0, 0, 0, s > 0 ? pr.reverse() : pr, segs);
      }
      //
      for (let i = rv0; i < g.nv; i++) {
        const a = Math.atan2(g.P[i * 3 + 1] - y, g.P[i * 3] - x),
          n1 = noise2(Math.cos(a) * 2.5 + x, Math.sin(a) * 2.5 + z),
          k = 0.9 + 0.16 * Math.cos(2 * a - 1.2) + (n1 - 0.5) * 0.2,
          rust = Math.max(0, n1 - 0.62) * 1.2;
        const c = mixc(
          [(g.C[i * 4] / 255) * k, (g.C[i * 4 + 1] / 255) * k, (g.C[i * 4 + 2] / 255) * k],
          [0.36, 0.35, 0.35],
          rust,
        );
        for (let q = 0; q < 3; q++) g.C[i * 4 + q] = Math.min(255, c[q] * 255);
      }
    }
    //
    if (lod < 2 && !o.rim) {
      S(g, K.GLOSS, o.line || C.cream, 0.3);
      const r1 = R - 0.06,
        lw = o.lw || 0.016;
      for (const s of [-1, 1]) {
        const zz = s * (w / 2 + 0.004);
        latheZ(
          g,
          0,
          0,
          0,
          s > 0
            ? [
                [r1 + lw, zz],
                [r1 - lw, zz],
              ]
            : [
                [r1 - lw, zz],
                [r1 + lw, zz],
              ],
          segs,
        );
      }
    }
    //
    paint(g);
    const n = o.n || 6,
      hr = R * 0.22;
    const th = L(g, 1, 1.2, 1.5) * (o.th || 1);
    for (let i = 0; i < n; i++)
      spoke(
        g,
        phase + (i / n) * TAU,
        hr * 0.8,
        ri + 0.03,
        R * 0.085 * th,
        R * 0.058 * th,
        R * 0.06 * (o.th || 1),
        R * 0.05 * (o.th || 1),
        o.bend ?? 0.0,
      );
    //
    const hw = o.flat ? w * 0.55 : w * 0.75;
    latheZ(
      g,
      0,
      0,
      0,
      lod === 2
        ? [
            [0, -hw],
            [hr, -hw, 1],
            [hr, hw, 1],
            [0, hw],
          ]
        : [
            [0, -hw],
            [hr * 0.62, -hw, 1, 1],
            [hr * 0.7, -hw + 0.03],
            [hr * 0.78, -0.08],
            [hr * 1.08, -0.05],
            [hr * 1.12, 0],
            [hr * 1.08, 0.05],
            [hr * 0.78, 0.08],
            [hr * 0.7, hw - 0.03],
            [hr * 0.62, hw, 1, 1],
            [0, hw],
          ],
      32,
    );
    if (lod < 2) {
      S(g, K.PAINT, [0.24, 0.27, 0.31], 0.3);
      const zo = side * hw;
      cylZ(g, 0, 0, hr * 0.42, zo, zo + side * 0.03, 20, 0.01);
      steel(g, 0.6);
      cylZ(g, 0, 0, hr * 0.26, zo + side * 0.03, zo + side * (o.flat ? 0.05 : 0.09), 6, 0.008);
      steel(g, 0.8);
      for (let i = 0; i < 6; i++) {
        const a = phase + ((i + 0.5) / 6) * TAU;
        bolt(g, [Math.cos(a) * hr * 0.53, Math.sin(a) * hr * 0.53, zo], [0, 0, side], 0.022);
      }
      //
      for (const k of [0, 0.5]) {
        const a = phase + (k + 0.5 / n) * TAU;
        g.push(xfRZ(a));
        paint(g);
        B(g, ri - 0.07, -0.13, -w * 0.3, ri + 0.06, 0.13, w * 0.3, 0.012);
        if (!lod) {
          steel(g, 0.8);
          for (const yy of [-0.08, 0.08])
            for (const s of [-1, 1]) bolt(g, [ri - 0.02, yy, s * w * 0.3], [0, 0, s], 0.024);
        }
        g.pop();
      }
      //
      g.push(xfRZ(phase + (2.5 / n) * TAU));
      paint(g);
      B(g, ri - 0.1, -0.16, -0.07, ri + 0.05, 0.16, 0.07, 0.02);
      g.pop();
    }
  });
}

/*                                                     */
export function gear(g, x, y, z, R, teeth, w, spokes, paint, phase = 0) {
  const lod = g.lod,
    th = Math.min(0.09, ((PI * R) / teeth) * 0.75),
    rr = R - th,
    ri = spokes ? rr - Math.max(0.07, R * 0.1) : 0;
  at(g, x, y, z, () => {
    paint(g);
    const segs = Math.max(24, Math.min(64, teeth));
    if (spokes) {
      latheZ(
        g,
        0,
        0,
        0,
        lod === 2
          ? [
              [ri, w / 2],
              [ri, -w / 2, 1],
              [rr + th * 0.5, -w / 2, 1],
              [rr + th * 0.5, w / 2, 1],
              [ri, w / 2],
            ]
          : [
              [ri, w / 2],
              [ri, -w / 2, 1, 1],
              [rr, -w / 2, 1, 1],
              [rr, w / 2, 1, 1],
              [ri, w / 2],
            ],
        segs,
      );
      const hr = Math.max(0.12, R * 0.2);
      for (let i = 0; i < spokes; i++)
        spoke(g, phase + (i / spokes) * TAU, hr * 0.8, ri + 0.02, R * 0.075, R * 0.05, w * 0.36, w * 0.3);
      cylZ(g, 0, 0, hr, -w * 0.8, w * 0.8, 20, 0.015);
    } else cylZ(g, 0, 0, lod === 2 ? R - th * 0.4 : rr + 0.005, -w / 2, w / 2, 24, 0);
    if (lod === 2) return;
    //
    const nt = lod ? Math.round(teeth * 0.6) : teeth,
      p = TAU / nt;
    steel(g, 0.78, 0.45);
    const P = (r, a, zz) => [Math.cos(a) * r, Math.sin(a) * r, zz];
    for (let i = 0; i < nt; i++) {
      const a = phase + i * p,
        q = [
          [rr - 0.01, a - p * 0.3],
          [R, a - p * 0.14],
          [R, a + p * 0.14],
          [rr - 0.01, a + p * 0.3],
        ];
      for (let k = 0; k < 3; k++) {
        const A = P(q[k][0], q[k][1], -w / 2),
          Bq = P(q[k + 1][0], q[k + 1][1], -w / 2),
          e = sub(Bq, A),
          n = norm([e[1], -e[0], 0]);
        g.face(A, Bq, [Bq[0], Bq[1], w / 2], [A[0], A[1], w / 2], n);
      }
      for (const s of [-1, 1]) {
        const v = q.map((c) => g.v(P(c[0], c[1], (s * w) / 2), [0, 0, s], c[0], c[1]));
        g.quad(v[0], v[1], v[2], v[3]);
      }
    }
  });
}

/*                                                           */
export function winding(g, R, y0, y1, pitch = 0.05) {
  const lod = g.lod,
    len = y1 - y0;
  S(g, K.GLOSS, [0.68, 0.68, 0.67], 0.4); //
  if (lod === 2) {
    S(g, K.GLOSS, [0.58, 0.58, 0.57], 0.4);
    g.lathe(
      [
        [R, y0],
        [R, (y0 * 3 + y1) / 4],
        [R, (y0 + y1) / 2],
        [R, (y0 + y1 * 3) / 4],
        [R, y1],
      ],
      40,
    );
    return;
  }
  const pt = lod ? pitch * 2.2 : pitch * 1.25,
    n = Math.max(3, Math.round(len / pt)),
    h = len / n,
    segs = lod ? 16 : 30;
  //
  const prof = lod
    ? [
        [0, -0.4],
        [0.5, 0.5],
      ]
    : [
        [0, -0.45],
        [0.3, 0.4],
        [0.7, 0.4],
      ];
  const m = prof.length,
    rows = n * m,
    b = g.nv,
    c0 = g.col.slice();
  for (let i = 0; i <= rows; i++) {
    const [f, o] = prof[i % m],
      t = (Math.floor(i / m) + f) / n,
      sl = (f - 0.5) * 1.6;
    const sh = (lod ? 0.68 : 0.64) + (o + 0.45) * 0.38;
    g.ao(0.65 + (o + 0.45) * 0.37);
    g.col[0] = c0[0] * sh;
    g.col[1] = c0[1] * sh;
    g.col[2] = c0[2] * sh;
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * TAU,
        yy = clampY(y0 + t * len + (j / segs) * h * 0.999, y0, y1),
        r = R + o * h * 0.8;
      g.v([Math.cos(a) * r, yy, Math.sin(a) * r], [Math.cos(a), sl, Math.sin(a)], a * R, yy);
    }
  }
  g.col = c0;
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < segs; j++) {
      const k = b + i * (segs + 1) + j;
      g.quad(k, k + 1, k + segs + 2, k + segs + 1);
    }
}
const clampY = (v, a, b) => (v < a ? a : v > b ? b : v);

/*                                                 */
export function drum(g, R, len, Rf, paint, o = {}) {
  const h = len / 2,
    lod = g.lod;
  winding(g, R, -h, o.fill ?? h, o.pitch || 0.055);
  if (o.fill !== undefined) {
    iron(g);
    g.lathe(
      [
        [R - 0.06, o.fill],
        [R - 0.06, h],
      ],
      24,
    );
    g.lathe(
      [
        [R + 0.02, o.fill],
        [R - 0.06, o.fill],
      ],
      24,
    );
  }
  for (const s of [-1, 1]) {
    g.push(s > 0 ? xfT(0, h, 0) : xfMul(xfT(0, -h, 0), xfRX(PI)));
    paint(g);
    const t = 0.06;
    if (lod === 2)
      g.lathe(
        [
          [R - 0.05, 0],
          [Rf, 0, 1],
          [Rf, t, 1],
          [0, t],
        ],
        24,
      );
    else {
      g.lathe(
        [
          [R - 0.08, -0.01],
          [Rf - 0.02, 0],
          [Rf, 0.015, 1, 1],
          [Rf, t, 1, 1],
          [Rf - 0.05, t, 1],
          [Rf - 0.07, t - 0.025, 1],
          [0.26, t - 0.025, 1],
          [0.2, t + 0.06],
          [0.18, t + 0.12, 1, 1],
          [0, t + 0.12],
        ],
        40,
      );
      const nr = 8;
      for (let i = 0; i < nr; i++) {
        g.push(xfRY((i / nr) * TAU + 0.2));
        g.extrude(
          [
            [0.18, t - 0.03],
            [Rf - 0.06, t - 0.03],
            [Rf - 0.06, t],
            [0.2, t + 0.09],
          ],
          -0.018,
          0.018,
          0,
        );
        g.pop();
      }
      steel(g, 0.8);
      rivetRing(g, [0, t - 0.025, 0], [0, 1, 0], Rf * 0.62, 8, 0.022, 1, bolt);
    }
    g.pop();
  }
}

/*                                                                                               */
export function steamCyl(g, len, r, paint, side = 1) {
  const h = len / 2,
    lod = g.lod;
  paint(g);
  latheX(
    g,
    0,
    0,
    0,
    [
      [r, -h + 0.06],
      [r, h - 0.06],
    ],
    28,
  );
  if (lod === 2) {
    latheX(
      g,
      0,
      0,
      0,
      [
        [0, -h],
        [r * 1.1, -h, 1],
        [r * 1.1, h, 1],
        [0, h],
      ],
      16,
    );
    B(g, -h * 0.6, r * 0.8, -r * 0.6, h * 0.6, r * 1.5, r * 0.6, 0);
    return;
  }
  //
  for (const s of [-1, 1]) {
    g.push(s > 0 ? xfRZ(-PI / 2) : xfRZ(PI / 2));
    paint(g, 0.85);
    g.lathe(
      [
        [r, h - 0.07],
        [r * 1.14, h - 0.06, 1, 1],
        [r * 1.14, h, 1, 1],
        [r * 0.8, h + 0.005, 1],
        [r * 0.7, h + 0.04],
        [r * 0.35, h + 0.06],
        [0, h + 0.065],
      ],
      28,
    );
    steel(g, 0.85);
    rivetRing(g, [0, h, 0], [0, 1, 0], r * 0.98, 10, 0.02, 1, bolt);
    g.pop();
  }
  //
  brass(g);
  for (const f of [-0.55, 0, 0.55])
    latheX(
      g,
      0,
      0,
      0,
      [
        [r + 0.006, f * h - 0.018],
        [r + 0.006, f * h + 0.018],
      ],
      28,
    );
  //
  brass(g, 0.9);
  latheX(
    g,
    0,
    0,
    0,
    [
      [0, -h - 0.16],
      [0.07, -h - 0.16, 1],
      [0.07, -h - 0.12, 1],
      [0.055, -h - 0.12, 1],
      [0.09, -h - 0.05],
    ],
    12,
  );
  //
  paint(g, 0.95);
  B(g, -h * 0.62, r * 0.7, -r * 0.62, h * 0.62, r * 1.45, r * 0.62, 0.02);
  B(g, -h * 0.7, r * 1.45, -r * 0.72, h * 0.7, r * 1.45 + 0.04, r * 0.72, 0.01);
  B(g, -h * 0.45, r * 1.45 + 0.04, -r * 0.45, h * 0.45, r * 1.45 + 0.08, r * 0.45, 0.015);
  steel(g, 0.85);
  for (let i = 0; i < 5; i++)
    for (const s of [-1, 1]) bolt(g, [lerp(-h * 0.6, h * 0.6, i / 4), r * 1.45 + 0.04, s * r * 0.6], [0, 1, 0], 0.016);
  //
  brass(g);
  latheY(
    g,
    h * 0.2,
    r * 1.45 + 0.08,
    0,
    [
      [0.015, 0],
      [0.015, 0.06, 1],
      [0.05, 0.08],
      [0.05, 0.17],
      [0.02, 0.2, 1],
      [0.02, 0.24],
      [0, 0.24],
    ],
    12,
  );
  if (!lod)
    for (const s of [-1, 1]) {
      rod(g, [s * h * 0.7, -r + 0.02, side * r * 0.3], [s * h * 0.7, -r - 0.1, side * r * 0.4], 0.015, 6);
      B(
        g,
        s * h * 0.7 - 0.05,
        -r - 0.08,
        side * r * 0.4 - 0.008,
        s * h * 0.7 + 0.05,
        -r - 0.065,
        side * r * 0.4 + 0.008,
        0,
      );
    }
  //
  brass(g, 1.05, 0.2);
  B(g, -0.13, -0.07, side * (r - 0.01), 0.13, 0.07, side * (r + 0.014), 0.005);
}

/*                                      */
export function handwheel(g, p, n, r = 0.12, col = C.red2) {
  if (g.lod === 2) return;
  S(g, K.GLOSS, col, 0.3);
  g.push(xfAlongYl(n, p));
  torus(g, [0, 0, 0], [0, 1, 0], r, r * 0.13, 20, 5);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4;
    rod(g, [0, -0.02, 0], [Math.cos(a) * r, 0, Math.sin(a) * r], r * 0.08 + 0.004, 4, false);
  }
  g.cyl(r * 0.22, -0.04, 0.02, 8, { b: 0 });
  g.pop();
}
import { xfAlongY as xfAlongYl } from './loads-kit.js';

/*                           */
export function gauge(g, p, n, r = 0.11) {
  if (g.lod === 2) return;
  g.push(xfAlongYl(n, p));
  brass(g);
  g.lathe(
    [
      [0, -0.05],
      [r, -0.05, 1],
      [r * 1.08, 0.02, 1],
      [r * 1.08, 0.04, 1],
      [r * 0.92, 0.04, 1],
      [r * 0.9, 0.025],
    ],
    20,
  );
  S(g, K.RUBBER, [0.62, 0.59, 0.52]);
  g.lathe(
    [
      [r * 0.92, 0.028],
      [0, 0.028],
    ],
    20,
  );
  if (!g.lod) {
    S(g, K.RUBBER, [0.08, 0.08, 0.08]);
    g.beam([0, 0.032, 0], [r * 0.6, 0.032, r * 0.4], 0.012, 0.004, 0);
    for (let i = 0; i < 9; i++) {
      const a = -0.6 + (i / 8) * 4.3;
      g.beam(
        [Math.cos(a) * r * 0.68, 0.031, Math.sin(a) * r * 0.68],
        [Math.cos(a) * r * 0.82, 0.031, Math.sin(a) * r * 0.82],
        0.008,
        0.003,
        0,
      );
    }
  }
  g.pop();
}

/*                      */
export function flange(g, p, n, r) {
  if (g.lod === 2) return;
  latheAt(
    g,
    p,
    n,
    [
      [r, -0.03],
      [r * 1.6, -0.03, 1],
      [r * 1.6, 0.03, 1],
      [r, 0.03],
    ],
    14,
  );
  rivetRing(g, madd(p, norm(n), 0.03), n, r * 1.32, 6, 0.012, 1, bolt);
}

/*                                           */
export function bearing(g, x, y, z, r, w, paint) {
  paint(g);
  cylZ(g, x, y, r, z - w / 2, z + w / 2, 20, 0.015);
  B(g, x - r * 1.5, y - r * 1.1, z - w / 2, x + r * 1.5, y - r * 0.1, z + w / 2, 0.015);
  if (g.lod < 2) {
    B(g, x - r * 1.45, y - 0.01, z - w / 2 - 0.005, x + r * 1.45, y + r * 0.35, z + w / 2 + 0.005, 0.01);
    steel(g, 0.85);
    for (const s of [-1, 1])
      for (const q of [-0.25, 0.25]) bolt(g, [x + s * r * 1.22, y + r * 0.35, z + q * w], [0, 1, 0], 0.025);
    brass(g);
    latheY(
      g,
      x,
      y + r - 0.01,
      z,
      [
        [0.015, 0],
        [0.015, 0.05, 1],
        [0.04, 0.06],
        [0.04, 0.12],
        [0.045, 0.13, 1],
        [0, 0.15],
      ],
      10,
    );
    latheZ(
      g,
      x,
      y,
      z,
      [
        [r * 0.72, w / 2 + 0.004],
        [r * 0.5, w / 2 + 0.004],
      ],
      16,
    );
    latheZ(
      g,
      x,
      y,
      z,
      [
        [r * 0.5, -w / 2 - 0.004],
        [r * 0.72, -w / 2 - 0.004],
      ],
      16,
    );
  }
}
