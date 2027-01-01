//
//
import * as k from './kit.js';
import { text, plate, textW } from './marks.js';
const {
  rod,
  tube,
  box,
  bar,
  collar,
  lerp,
  lerp3,
  add,
  madd,
  mul,
  norm,
  sub,
  cross,
  TAU,
  PI,
  X,
  Y,
  Z,
  T,
  M,
  RX,
  RY,
  RZ,
  sweep,
  cyl,
  lathe,
  frameY,
  arr,
  cb,
  bezier,
  quadN,
  rbox,
  torus,
  loft,
  spline,
  filletPath,
  poly,
} = k;

export const on = (K, c, n, fn, hint) => K.at(frameY(n, c, hint || (Math.abs(n[0]) < 0.9 ? X : Z)), fn);

//
/*                                     */
export function screw(K, c, r = 0.006, m = 'millT') {
  if (!K.near) return;
  K.at(T(...c), () => {
    lathe(
      K.g('mill'),
      [
        [r * 1.55, r * 0.2],
        [r, r * 0.2],
      ],
      8,
    );
    lathe(
      K.g(m),
      [
        [r, r * 0.2],
        [r, r * 1.05],
        [r * 0.85, r * 1.2],
        [r * 0.5, r * 1.2],
      ],
      8,
      { crease: 0.5 },
    );
    cyl(K.g('void'), r * 0.52, r * 1.0, r * 1.21, 6, { capBot: false });
  });
}
/*                             */
export function hexBolt(K, c, r = 0.008, m = 'millT') {
  if (!K.near) return;
  K.at(M(T(...c), RY(K.r() * 3)), () => {
    lathe(
      K.g('mill'),
      [
        [r * 1.5, r * 0.2],
        [r * 0.9, r * 0.2],
      ],
      8,
    );
    lathe(
      K.g(m),
      [
        [r, r * 0.2],
        [r, r * 0.8],
        [r * 0.82, r * 0.95],
        [0, r * 0.95],
      ],
      6,
      { crease: 0.3 },
    );
  });
}
/*                                                                */
export function dzus(K, c, r = 0.009) {
  if (!K.near) return;
  K.at(M(T(...c), RY(K.r() > 0.8 ? 0.6 : 0)), () => {
    lathe(
      K.g('millD'),
      [
        [r * 1.5, -0.001],
        [r * 1.5, 0.0015],
        [r * 1.1, 0.002],
      ],
      12,
    );
    lathe(
      K.g('bright'),
      [
        [r, 0.001],
        [r, 0.0035],
        [r * 0.8, 0.005],
        [0, 0.005],
      ],
      12,
      { crease: 0.5 },
    );
    box(K.g('void'), r * 1.5, 0.001, r * 0.25, [0, 0.005, 0], 8);
  });
}
export function screws4(K, w, d, y, r = 0.006, c = [0, 0], fn = screw) {
  for (const a of [-1, 1]) for (const b of [-1, 1]) fn(K, [c[0] + (a * w) / 2, y, c[1] + (b * d) / 2], r);
}
export function screwRow(K, a, b, n, r = 0.006, fn = screw) {
  for (let i = 0; i < n; i++) fn(K, lerp3(a, b, n > 1 ? i / (n - 1) : 0.5), r);
}

//
/*                */
export function card(K, w, h, c, m = 'card', rot = 0) {
  K.at(M(T(...c), RY(rot)), () =>
    k.quad01(
      K.g(m),
      [-w / 2, 0.0012, h / 2],
      [w / 2, 0.0012, h / 2],
      [w / 2, 0.0012, -h / 2],
      [-w / 2, 0.0012, -h / 2],
      Y,
    ),
  );
}
export function tag(K, s, h, c, rot = 0, ground = 'tag', ink = 'ink') {
  K.at(M(T(...c), RY(rot)), () => plate(K, s, h, [0, 0.0012, 0], ground, ink));
}
export function stencil(K, s, h, c, m = 'ink', rot = 0) {
  if (K.near) K.at(M(T(...c), RY(rot)), () => text(K, s, h, [0, 0.0012, 0], m));
}
export { textW };
/*                                */
export function arrow(K, c, l, m = 'ink', rot = 0) {
  if (!K.near) return;
  K.at(M(T(c[0], c[1] + 0.0012, c[2]), RY(rot)), () => {
    const g = K.g(m),
      w = l * 0.09;
    quadN(g, [-l / 2, 0, -w], [l * 0.1, 0, -w], [l * 0.1, 0, w], [-l / 2, 0, w], Y);
    poly(
      g,
      [
        [l * 0.1, 0, -l * 0.28],
        [l / 2, 0, 0],
        [l * 0.1, 0, l * 0.28],
      ],
      Y,
    );
  });
}
/*                                                          */
export function turnArrow(K, c, r, m = 'ink', a0 = 0.3, a1 = 2.2) {
  if (!K.near) return;
  const g = K.g(m),
    n = 10,
    w = r * 0.07,
    P = (a, d) => [c[0] + Math.cos(a) * (r + d), c[1] + 0.0012, c[2] + Math.sin(a) * (r + d)];
  for (let i = 0; i < n; i++) {
    const a = lerp(a0, a1, i / n),
      b = lerp(a0, a1, (i + 1) / n);
    quadN(g, P(a, -w), P(b, -w), P(b, w), P(a, w), Y);
  }
  poly(g, [P(a1, -w * 3), P(a1 + 0.35, 0), P(a1, w * 3)], Y);
}

//
/*                                   */
export function rr(w, d, r, n = 3) {
  const o = [],
    hx = w / 2 - r,
    hz = d / 2 - r;
  for (const [sx, sz, a0] of [
    [1, 1, 0],
    [-1, 1, 1],
    [-1, -1, 2],
    [1, -1, 3],
  ])
    for (let i = 0; i <= n; i++) {
      const a = ((a0 + i / n) * PI) / 2;
      o.push([sx * hx + Math.cos(a) * r, sz * hz + Math.sin(a) * r]);
    }
  return o;
}
/*                                                             */
export function slab(K, m, O, y0, y1, ch = 0.004, c = [0, 0]) {
  const g = K.g(m),
    n = O.length;
  const cx = O.reduce((s, p) => s + p[0], 0) / n,
    cz = O.reduce((s, p) => s + p[1], 0) / n;
  const I = O.map(([x, z]) => {
    const dx = x - cx,
      dz = z - cz,
      l = Math.hypot(dx, dz) || 1;
    return [x - (dx / l) * ch * 1.2, z - (dz / l) * ch * 1.2];
  });
  const P = (p, y) => [p[0] + c[0], y, p[1] + c[1]];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      o = [(O[i][0] + O[j][0]) / 2 - cx, 0, (O[i][1] + O[j][1]) / 2 - cz];
    quadN(g, P(O[i], y0), P(O[j], y0), P(O[j], y1 - ch), P(O[i], y1 - ch), o);
    if (ch) quadN(g, P(O[i], y1 - ch), P(O[j], y1 - ch), P(I[j], y1), P(I[i], y1), [o[0], 0.2, o[2]]);
  }
  poly(
    g,
    (ch ? I : O).map((p) => P(p, y1)),
    Y,
  );
}
/*                                                                          */
export function pocket(K, w, d, c, m = 'mill', depth = 0.006, rim = 0.008, floor = 'millD') {
  const [x, y, z] = c,
    r = Math.min(w, d) * 0.25;
  const A = rr(w, d, r, 3),
    B = rr(w + 2 * rim, d + 2 * rim, r + rim, 3),
    n = A.length,
    g = K.g(m),
    gf = K.g(floor);
  const P = (p, h) => [x + p[0], y + h, z + p[1]];
  poly(
    gf,
    A.map((p) => P(p, 0.0008)),
    Y,
  );
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      o = [(A[i][0] + A[j][0]) / 2, 0, (A[i][1] + A[j][1]) / 2];
    quadN(g, P(A[i], 0), P(A[j], 0), P(A[j], depth), P(A[i], depth), [-o[0], 0, -o[2]]);
    quadN(g, P(A[i], depth), P(A[j], depth), P(B[j], depth), P(B[i], depth), Y);
    quadN(g, P(B[i], depth), P(B[j], depth), P(B[j], 0), P(B[i], 0), o);
  }
}
/*                                                           */
export function panel(K, w, d, c, m = 'pntW', { t = 0.008, fast = screw, r = 0.005, gap = 'dark', cr = 0.012 } = {}) {
  const [x, y, z] = c;
  poly(
    K.g(gap),
    rr(w + 0.008, d + 0.008, cr + 0.004, 2).map((p) => [x + p[0], y + 0.0008, z + p[1]]),
    Y,
  );
  slab(K, m, rr(w, d, cr, 2), y, y + t, Math.min(0.003, t * 0.4), [x, z]);
  if (fast) {
    const e = Math.max(0.014, r * 2.6),
      nx = Math.max(2, Math.round(w / 0.22) + 1);
    for (const s of [-1, 1])
      screwRow(
        K,
        [x - w / 2 + e, y + t, z + s * (d / 2 - e)],
        [x + w / 2 - e, y + t, z + s * (d / 2 - e)],
        nx,
        r,
        fast,
      );
    if (d > 0.3) for (const s of [-1, 1]) fast(K, [x + s * (w / 2 - e), y + t, z], r);
  }
  return y + t;
}
/*                           */
export function louvre(K, w, d, c, m = 'mill') {
  const [x, y, z] = c,
    n = Math.max(3, Math.round(d / 0.018));
  box(K.g('void'), w, 0.002, d, [x, y + 0.001, z], 8);
  for (const s of [-1, 1]) {
    cb(K, m, w + 0.024, 0.01, 0.012, [x, y + 0.005, z + s * (d / 2 + 0.006)], 0.003);
    cb(K, m, 0.012, 0.01, d, [x + s * (w / 2 + 0.006), y + 0.005, z], 0.003);
  }
  if (!K.near) {
    quadN(
      K.g('grille'),
      [x - w / 2, y + 0.006, z + d / 2],
      [x + w / 2, y + 0.006, z + d / 2],
      [x + w / 2, y + 0.006, z - d / 2],
      [x - w / 2, y + 0.006, z - d / 2],
      Y,
    );
    return;
  }
  for (let i = 0; i < n; i++)
    K.at(M(T(x, y + 0.005, z - d / 2 + ((i + 0.5) * d) / n), RX(0.6)), () =>
      box(K.g(m), w, 0.002, (d / n) * 0.95, [0, 0, 0]),
    );
}
/*                                */
export function perfGrille(K, w, d, c, m = 'mill') {
  const [x, y, z] = c;
  quadN(
    K.g('perf'),
    [x - w / 2, y + 0.003, z + d / 2],
    [x + w / 2, y + 0.003, z + d / 2],
    [x + w / 2, y + 0.003, z - d / 2],
    [x - w / 2, y + 0.003, z - d / 2],
    Y,
  );
  for (const s of [-1, 1]) {
    cb(K, m, w + 0.02, 0.008, 0.01, [x, y + 0.004, z + s * (d / 2 + 0.005)], 0.002);
    cb(K, m, 0.01, 0.008, d, [x + s * (w / 2 + 0.005), y + 0.004, z], 0.002);
  }
}

//
/*                                                                                                            */
export function conn(K, c, r = 0.016, m = 'millK', band = null) {
  K.at(T(...c), () => {
    if (!K.near) {
      cyl(K.g(m), r * 1.2, 0, r * 2.6, 8, { capBot: false });
      return;
    }
    cb(K, 'mill', r * 3, 0.005, r * 3, [0, 0.0025, 0], 0.0015);
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        K.at(T(a * r * 1.15, 0.005, b * r * 1.15), () => cyl(K.g('millT'), r * 0.18, 0, 0.002, 6, { capBot: false }));
    cyl(K.g('millT'), r, 0.004, r * 0.8, 12, { caps: false });
    lathe(
      K.g(m),
      [
        [r * 1.05, r * 0.6],
        [r * 1.3, r * 0.7],
        [r * 1.3, r * 1.6],
        [r * 1.15, r * 1.75],
        [r * 0.95, r * 1.75],
      ],
      16,
      { crease: 0.5 },
    );
    for (let i = 0; i < 12; i++)
      K.at(RY((i / 12) * TAU), () => box(K.g(m), r * 0.12, r * 0.8, r * 0.22, [r * 1.32, r * 1.15, 0], 2));
    if (band) cyl(K.g(band), r * 1.4, r * 1.05, r * 1.25, 16, { caps: false });
    lathe(
      K.g('millD'),
      [
        [r * 0.95, r * 1.7],
        [r * 0.95, r * 2.2],
        [r * 0.6, r * 2.8],
        [r * 0.6, r * 3.2],
        [0, r * 3.2],
      ],
      12,
      { crease: 0.5 },
    );
  });
  return [c[0], c[1] + r * 3.1, c[2]];
}
/*                                    */
export function capped(K, c, r = 0.016, m = 'millD') {
  K.at(T(...c), () => {
    cb(K, 'mill', r * 3, 0.005, r * 3, [0, 0.0025, 0], 0.0015);
    cyl(K.g('millT'), r, 0.004, r * 0.7, 12, { caps: false });
    lathe(
      K.g(m),
      [
        [r * 1.25, r * 0.6],
        [r * 1.25, r * 1.4],
        [r * 1.05, r * 1.6],
        [0, r * 1.6],
      ],
      14,
      { crease: 0.5 },
    );
    if (K.near)
      tube(
        K.g('wire'),
        bezier([r * 1.2, r, 0], [r * 2.4, r * 1.4, r * 0.5], [r * 2.4, 0.01, r * 1.5], [r * 1.3, 0.004, r * 1.3], 6),
        0.0015,
        4,
      );
  });
}
/*                          */
export function qd(K, c, r = 0.014, m = 'millB') {
  K.at(T(...c), () => {
    lathe(
      K.g('millT'),
      [
        [r * 1.5, 0],
        [r * 1.5, r * 0.6],
        [r, r * 0.7],
      ],
      6,
      { crease: 0.3 },
    );
    lathe(
      K.g('bright'),
      [
        [r * 0.9, r * 0.6],
        [r * 0.9, r * 1.2],
      ],
      12,
    );
    lathe(
      K.g(m),
      [
        [r, r * 1.1],
        [r * 1.35, r * 1.2],
        [r * 1.35, r * 2.3],
        [r * 1.1, r * 2.5],
        [r * 0.8, r * 2.6],
      ],
      14,
      { crease: 0.5 },
    );
    lathe(
      K.g('millT'),
      [
        [r * 0.9, r * 2.5],
        [r * 0.9, r * 3.1],
        [r * 0.6, r * 3.2],
      ],
      6,
      { crease: 0.3 },
    );
  });
  return [c[0], c[1] + r * 3.1, c[2]];
}
/*                             */
export function dial(K, c, r = 0.04, rot = 0) {
  K.at(M(T(...c), RY(rot)), () => {
    lathe(
      K.g('millK'),
      [
        [r * 1.25, 0],
        [r * 1.25, 0.006],
        [r * 1.12, 0.008],
        [r * 1.12, 0.022],
        [r * 1.04, 0.026],
        [r, 0.02],
      ],
      20,
      { crease: 0.5 },
    );
    const g = K.g('dial'),
      n = 20,
      i0 = g.vert(0, 0.02, 0, 0, 1, 0, 0, 0, 1, 0, 0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU,
        u = Math.cos(a),
        v = Math.sin(a);
      g.vert(u * r * 1.02, 0.02, -v * r * 1.02, 0, 1, 0, u, v, 1, 0, 0);
    }
    for (let i = 0; i < n; i++) g.tri(i0, i0 + 1 + i, i0 + 1 + ((i + 1) % n));
  });
}
/*                         */
export function sw(K, c, up = 1, m = 'bright') {
  K.at(T(...c), () => {
    cyl(K.g('millT'), 0.009, 0, 0.006, 6, { capBot: false });
    rod(K.g(m), [0, 0.005, 0], [0, 0.03, -0.009 * up], 0.0035, 6, true);
    if (K.near)
      for (const s of [-1, 1])
        tube(
          K.g('mill'),
          filletPath(
            [
              [s * 0.016, 0, -0.022],
              [s * 0.016, 0.03, -0.016],
              [s * 0.016, 0.03, 0.016],
              [s * 0.016, 0, 0.022],
            ],
            0.008,
            2,
          ),
          0.003,
          5,
        );
  });
}
/*                              */
export function knob(K, c, r = 0.016, a = 0, m = 'millK') {
  K.at(M(T(...c), RY(a)), () => {
    lathe(
      K.g('mill'),
      [
        [r * 1.4, 0],
        [r * 1.4, 0.003],
        [r, 0.003],
      ],
      14,
    );
    lathe(
      K.g(m),
      [
        [r, 0.003],
        [r, 0.018],
        [r * 0.85, 0.022],
        [0, 0.022],
      ],
      12,
      { crease: 0.5 },
    );
    cb(K, m, r * 0.5, 0.014, r * 2.3, [0, 0.026, 0], 0.003);
    box(K.g('inkL'), r * 0.2, 0.001, r * 0.8, [0, 0.0335, -r * 0.6], 8);
  });
}
/*                             */
export function lampDot(K, c, m = 'ledG', r = 0.007) {
  K.at(T(...c), () => {
    lathe(
      K.g('millK'),
      [
        [r * 1.5, 0],
        [r * 1.5, 0.005],
        [r * 1.1, 0.007],
        [r, 0.005],
      ],
      10,
      { crease: 0.5 },
    );
    lathe(
      K.g(m),
      [
        [r, 0.005],
        [r * 0.7, 0.009],
        [0, 0.01],
      ],
      10,
    );
  });
}
/*                          */
export function lever(K, c, a = 0, m = 'pntY', l = 0.09) {
  K.at(M(T(...c), RY(a)), () => {
    cyl(K.g('mill'), 0.028, 0, 0.008, 14, { capBot: false });
    cyl(K.g('millT'), 0.016, 0.008, 0.03, 6, { capBot: false });
    cyl(K.g('millD'), 0.018, 0.03, 0.045, 12);
    cb(K, m, l, 0.012, 0.02, [l / 2 - 0.01, 0.04, 0], 0.004);
    rbox(K.g('rubber'), l * 0.4, 0.018, 0.026, 0.006, 1, [l * 0.72, 0.04, 0]);
  });
}
/*                         */
export function wheel(K, c, r = 0.05, m = 'pntR') {
  K.at(T(...c), () => {
    cyl(K.g('millT'), r * 0.4, 0, r * 0.3, 6, { capBot: false });
    cyl(K.g('bright'), r * 0.15, r * 0.3, r * 0.8, 8);
    K.at(T(0, r * 0.75, 0), () => {
      torus(K.g(m), r, r * 0.12, 20, 6);
      for (let i = 0; i < 4; i++)
        K.at(RY((i * PI) / 2 + 0.4), () => bar(K.g(m), [0, -r * 0.1, 0], [r, 0, 0], r * 0.14, r * 0.1, Y));
      cyl(K.g('millT'), r * 0.25, -r * 0.15, r * 0.1, 8);
    });
  });
}
/*                              */
export function grab(K, w, h, c, m = 'millG', r = 0.011, rot = 0) {
  K.at(M(T(...c), RY(rot)), () => {
    tube(
      K.g(m),
      filletPath(
        [
          [-w / 2, 0, 0],
          [-w / 2, h, 0],
          [w / 2, h, 0],
          [w / 2, 0, 0],
        ],
        Math.min(0.025, h * 0.5),
        4,
      ),
      r,
      K.n(10, 6),
    );
    if (K.near)
      for (const s of [-1, 1])
        K.at(T((s * w) / 2, 0, 0), () => {
          cyl(K.g('mill'), r * 2, -0.002, r * 0.6, 10, { capBot: false });
          cyl(K.g('millD'), r * 1.3, r * 0.5, r * 1.8, 10, { capBot: false });
        });
  });
}
/*                           */
export function dring(K, c, rot = 0, s = 1) {
  K.at(M(T(...c), RY(rot)), () => {
    cb(K, 'mill', 0.07 * s, 0.008, 0.03 * s, [0, 0.004, 0], 0.002);
    tube(
      K.g('bright'),
      filletPath(
        [
          [-0.02 * s, 0.006, 0],
          [-0.026 * s, 0.035 * s, 0],
          [0.026 * s, 0.035 * s, 0],
          [0.02 * s, 0.006, 0],
        ],
        0.01 * s,
        3,
      ),
      0.004 * s,
      6,
    );
  });
}

//
/*                                                       */
export function bundle(
  K,
  pts,
  {
    n = 5,
    r = 0.007,
    side = Y,
    cols = ['cableW', 'cable', 'cableW', 'cableO', 'cable', 'cableB'],
    tie = 'webC',
    every = 0.12,
    seg = 5,
  } = {},
) {
  const P = spline(pts, seg),
    F = k.G.pathFrames(P, side);
  const cnt = K.near ? n : Math.min(n, 2);
  for (let i = 0; i < cnt; i++) {
    const a = (i / cnt) * TAU + 0.4,
      R = cnt > 1 ? r * (0.6 + cnt * 0.17) : 0,
      ri = r * (0.8 + 0.4 * k.h1(i * 3.7 + n));
    tube(
      K.g(cols[i % cols.length]),
      P.map((p, j) => {
        const t = a + j * 0.05;
        return madd(madd(p, F.N[j], Math.cos(t) * R), F.B[j], Math.sin(t) * R);
      }),
      K.near ? ri : r * 1.6,
      K.n(6, 4),
    );
  }
  if (K.near && tie) {
    let acc = every / 2;
    const R = r * (0.6 + cnt * 0.17) + r * 1.15;
    for (let j = 1; j < P.length - 1; j++) {
      acc += k.dist(P[j], P[j - 1]);
      if (acc > every) {
        acc = 0;
        collar(K.g(tie), P[j], F.T[j], R, 0.01, 8);
      }
    }
  }
  return P;
}
/*                                                                                     */
export function clampP(K, c, d, r) {
  if (!K.near) return;
  K.at(k.frameX(d, Y, c), () => {
    k.drum(K.g('mill'), r * 1.18, -0.007, 0.007, 10, { caps: false });
    const h = c[1];
    box(K.g('mill'), 0.014, Math.max(0.004, h), 0.006, [0, -h / 2, r * 1.15]);
    box(K.g('mill'), 0.02, 0.004, 0.03, [0, -h + 0.002, r * 1.15 + 0.012], 8);
    K.at(T(0, -h + 0.004, r * 1.15 + 0.018), () => cyl(K.g('millT'), 0.005, 0, 0.004, 6, { capBot: false }));
  });
}
/*                            */
export function duct(K, pts, r = 0.07, m = 'ductR', pitch = 0.03) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += k.dist(pts[i], pts[i - 1]);
  const n = Math.max(4, Math.round(L / pitch) * (K.near ? 2 : 1)),
    per = Math.max(2, Math.ceil(n / (pts.length - 1)));
  const P = spline(pts, per);
  tube(K.g(m), P, K.near ? (t, s) => r * (1 + 0.06 * Math.cos((s / pitch) * TAU)) : r, K.n(12, 8));
  for (const [a, b] of [
    [P[0], P[1]],
    [P[P.length - 1], P[P.length - 2]],
  ]) {
    const d = norm(sub(b, a));
    collar(K.g('mill'), madd(a, d, 0.02), d, r * 1.12, 0.04, 14);
  }
  return P;
}
/*                                                               */
export function strap(K, m, pts, side = X, w = 0.035, t = 0.004, bend = 0.02) {
  sweep(K.g(m), filletPath(pts, bend, 3), side, w, t, { ch: 0 });
}
/*                                         */
export function buckle(K, c, w = 0.035, rot = 0) {
  K.at(M(T(...c), RY(rot)), () => {
    cb(K, 'mill', w + 0.012, 0.012, 0.04, [0, 0.006, 0], 0.003);
    cb(K, 'millD', w * 0.8, 0.008, 0.03, [0, 0.014, -0.004], 0.002);
    box(K.g('void'), w * 0.9, 0.002, 0.006, [0, 0.0125, 0.015], 8);
  });
}
/*                                         */
export function hook(K, c, rot = 0, s = 1) {
  K.at(M(T(...c), RY(rot)), () => {
    cb(K, 'bright', 0.07 * s, 0.016 * s, 0.026 * s, [0, 0.01 * s, 0], 0.004);
    tube(
      K.g('bright'),
      arr(11, (t) => {
        const a = lerp(-PI / 2, PI * 0.8, t);
        return [(0.055 + Math.cos(a) * 0.024) * s, 0.01 * s, Math.sin(a) * 0.024 * s];
      }),
      0.006 * s,
      6,
      { caps: true },
    );
    box(K.g('millG'), 0.03 * s, 0.02 * s, 0.03 * s, [-0.005 * s, 0.011 * s, 0]);
    K.at(T(-0.05 * s, 0.01 * s, 0), () => torus(K.g('bright'), 0.014 * s, 0.004 * s, 10, 4));
  });
}

//
/*                                                                              */
export function blanket(K, w, d, c, m = 'qltW', { t = 0.025, cell = 0.25, edge = 'fabC', pins = true, seed = 1 } = {}) {
  const nx = Math.max(3, Math.round(w / (K.near ? 0.05 : 0.12))),
    nz = Math.max(3, Math.round(d / (K.near ? 0.05 : 0.12)));
  const px = Math.max(1, Math.round(w / cell)),
    pz = Math.max(1, Math.round(d / cell));
  loft(
    K.g(m),
    nx,
    nz,
    (i, j) => {
      const u = i / nx,
        v = j / nz,
        e = Math.min(1, (Math.min(u, 1 - u) * w) / 0.05, (Math.min(v, 1 - v) * d) / 0.05);
      const puff = Math.sin(((u * px) % 1) * PI) * Math.sin(((v * pz) % 1) * PI);
      const wob = Math.sin(u * 9 + seed) * Math.sin(v * 7 + seed * 2) * 0.15;
      return [
        c[0] + (u - 0.5) * w,
        c[1] + t * (0.25 + 0.75 * Math.sqrt(Math.max(0, puff)) + wob) * Math.sqrt(e),
        c[2] + (v - 0.5) * d,
        u * w,
        v * d,
      ];
    },
    () => Y,
  );
  if (edge && K.near) {
    const y = c[1] + 0.004,
      hx = w / 2,
      hz = d / 2;
    sweep(
      K.g(edge),
      [
        [-hx, y, -hz],
        [hx, y, -hz],
        [hx, y, hz],
        [-hx, y, hz],
        [-hx, y, -hz],
      ].map((p) => [p[0] + c[0], p[1], p[2] + c[2]]),
      Y,
      0.012,
      0.016,
      { ch: 0, caps: false },
    );
  }
  if (pins && K.near)
    for (let i = 0; i <= px; i++)
      for (let j = 0; j <= pz; j++) {
        if (i > 0 && i < px && j > 0 && j < pz) continue;
        const x = c[0] + (i / px - 0.5) * (w - 0.05),
          z = c[2] + (j / pz - 0.5) * (d - 0.05);
        K.at(T(x, c[1] + t * 0.3, z), () => {
          cyl(K.g('fabC'), 0.016, -0.01, 0.004, 8, { capBot: false });
          cyl(K.g('millT'), 0.007, 0.004, 0.009, 6, { capBot: false });
        });
      }
}
/* 
                                                                                                             
                                                                               
 */
export function bag(
  K,
  w,
  h,
  d,
  {
    m = 'fabW',
    web = 'webC',
    straps = [-0.25, 0.25],
    seed = 1,
    label = true,
    handles = true,
    soft = 1,
    zip = true,
    over = false,
  } = {},
) {
  const n = K.n(32, 16),
    mm = K.n(14, 8),
    R = k.rng(seed * 17 + 3),
    ph0 = R() * 9,
    lean = (R() - 0.5) * 0.06 * soft;
  const sp = (a, e) => Math.sign(a) * Math.abs(a) ** e;
  const S = (u, v, g = 0) => {
    const a = u * TAU,
      ph = (v - 0.5) * PI,
      cp = Math.cos(ph);
    let x = sp(Math.cos(a) * cp, 0.28) * (w / 2 + g),
      z = sp(Math.sin(a) * cp, 0.28) * (d / 2 + g),
      y = h / 2 + sp(Math.sin(ph), 0.4) * (h / 2 + g);
    let pinch = 0;
    for (const s of straps) pinch = Math.max(pinch, Math.exp(-(((x - s * w) / 0.04) ** 2)));
    const wob =
      (Math.sin(a * 5 + ph0 + v * 6) * 0.5 + Math.sin(a * 11 - ph0 + v * 13) * 0.25) *
      0.012 *
      soft *
      Math.min(1, h / 0.2);
    const top = k.smooth(0.3, 0.9, v);
    z -= Math.sign(z) * (pinch * 0.012 * soft - wob) * Math.min(1, cp * 2);
    x += wob * 0.6 * Math.min(1, cp * 2) + lean * top * h;
    y -= (pinch * 0.016 * soft - wob - 0.01 * soft * Math.cos((x / w) * 3)) * top;
    return [x, Math.max(0, y), z];
  };
  loft(
    K.g(m),
    n,
    mm,
    (i, j) => {
      const p = S(i / n, j / mm);
      return [...p, (i / n) * 2 * (w + d), (j / mm) * (h + d * 0.5)];
    },
    (p) => sub(p, [0, h / 2, 0]),
    { wrapU: true },
  );
  if (K.near) {
    tube(K.g(web), arr(n + 1, (t) => S(t, 0.8, 0.001)).slice(0, n), 0.005, 4, { closed: true });
    if (zip) {
      tube(
        K.g('fabK'),
        arr(17, (t) => S(lerp(0.08, 0.42, t), 0.66, 0.002)),
        0.004,
        4,
      );
      const zp = S(0.36, 0.66, 0.006);
      box(K.g('webR'), 0.015, 0.04, 0.004, [zp[0], zp[1] - 0.02, zp[2]]);
    }
  }
  const topAt = (x) => h - 0.012 * soft + 0.01 * soft * Math.cos((x / w) * 3);
  for (const s of straps) {
    const x = s * w,
      ty = topAt(x) + 0.004,
      e = d / 2 - 0.008 * soft;
    strap(
      K,
      web,
      [
        [x, 0.01, -e],
        [x, h * 0.75, -e - 0.004],
        [x, ty, -d * 0.38],
        [x, ty + 0.002, d * 0.38],
        [x, h * 0.75, e + 0.004],
        [x, 0.01, e],
      ],
      X,
      0.035,
      0.005,
      0.04,
    );
    if (over) buckle(K, [x, ty + 0.003, d * 0.15]);
  }
  if (handles)
    for (const s of [-1, 1]) {
      const z = s * d * 0.12,
        y = h - 0.005;
      sweep(
        K.g(web),
        bezier([-w * 0.14, y, z], [-w * 0.1, y + 0.08, z * 0.5], [w * 0.1, y + 0.08, z * 0.5], [w * 0.14, y, z], 8),
        Z,
        0.03,
        0.005,
        { ch: 0, caps: false },
      );
    }
  if (label) card(K, Math.min(0.13, w * 0.28), Math.min(0.08, d * 0.25), [0, h + 0.012 * soft + 0.002, -d * 0.26]);
}
