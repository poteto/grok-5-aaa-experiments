import {
  TAU,
  PI,
  sub,
  mul,
  madd,
  cross,
  len,
  norm,
  lerp,
  lerp3,
  clamp,
  sstep,
  X,
  Z,
  perp,
  T,
  RX,
  RY,
  RZ,
  M,
  basis,
  xp,
  frameX,
  frameZ,
  rng,
  fillet,
  bez,
  spline,
  frames,
  ccw,
} from './geo.js';
import {
  S,
  hi,
  sd,
  pick,
  seg,
  use,
  oq,
  quadP,
  round,
  rev,
  post,
  rod,
  hex,
  knurl,
  rr,
  outline,
  loft,
  cap,
  faceUV,
  edge,
  slab,
  extrude,
  frame,
  rbox,
  sheet,
  lengths,
  resample,
  smooth,
  tube,
  sweep,
  rsec,
  top,
  rich,
  lv3,
  up,
  thread,
  diamond,
  cordT,
  braidT,
} from './l2-gear-mesh.js';
const HOOK = { upgrade() {} },
  upgrade = (g, c) => HOOK.upgrade(g, c),
  OPS = {},
  PIECES = {},
  SPLIT = {},
  KEEP = new Set([
    'box',
    'cyl',
    'lathe',
    'tube',
    'pipe',
    'sweep',
    'plate',
    'blk',
    'rib',
    'bezel',
    'wire',
    'harness',
    'bar',
    'rim',
    'prism',
    'knurl',
  ]),
  TOY = RX(-PI / 2),
  real = (g, m) => g.remap?.[m] || m,
  kindOf = (g, m) => g.mats.get(real(g, m))?.[0],
  HARD = new Set(['steel', 'paint', 'mach', 'plastic', 'rubber', 'carbon', 'braid']),
  hard = (g, m) => HARD.has(kindOf(g, m)),
  has = (g, m, alt) => (g.mats.get(m) ? m : alt),
  R = (P, r, n) => (top() ? round(P, r, 2) : hi() && n ? round(P, r, n) : P);
function screw(g, x, y, z, r = 0.005, mat = 'mach', o = {}) {
  const H = o.h ?? 0.85,
    n = lv3(6, 12, rich() ? Math.round(36 * S.k) : 18),
    seed = o.seed ?? sd(),
    w = o.washer ?? 1.4;
  if (!rich() && (!hi() || r < 0.0036)) {
    (rev(
      g,
      mat,
      [
        [r * w, 0, 0.7],
        [r, r * 0.22, 0.8],
        [r * 0.85, r * H],
        [r * 0.45, r * H],
      ],
      Math.min(n, 8),
      { x, y, z, seed },
    ),
      rev(
        g,
        'dark',
        [
          [r * 0.45, r * H, 0.6],
          [0, r * H * 0.6, 0.4],
        ],
        Math.min(n, 8),
        { x, y, z },
      ));
    return;
  }
  rich()
    ? (rev(
        g,
        mat,
        round(
          [
            [r * w, 0, 0.6],
            [r * w, r * 0.14],
            [r * (w - 0.08), r * 0.2],
            [r * 0.9, r * 0.2, 0.6],
          ],
          r * 0.04,
        ),
        n,
        { x, y, z, seed, exact: !0 },
      ),
      r > 0.0045 && H > 0.6
        ? (g.to(0, 0, z, () => knurl(g, mat, r, r * 0.2, r * (H - 0.16), 14, r * 0.05, x, y, { seed })),
          rev(
            g,
            mat,
            [
              [r * 0.96, r * (H - 0.17)],
              [r * 0.86, r * H],
              [r * 0.56, r * H],
            ],
            n,
            { x, y, z, seed, exact: !0 },
          ))
        : rev(
            g,
            mat,
            round(
              [
                [r, r * 0.2, 0.6],
                [r, r * (H - 0.14)],
                [r * 0.88, r * H],
                [r * 0.56, r * H],
              ],
              r * 0.05,
            ),
            n,
            { x, y, z, seed, exact: !0 },
          ))
    : rev(
        g,
        mat,
        [
          [r * w, 0, 0.6],
          [r * (w - 0.06), r * 0.2],
          [r, r * 0.2, 0.6],
          [r, r * (H - 0.14)],
          [r * 0.88, r * H],
          [r * 0.56, r * H],
        ],
        n,
        { x, y, z, seed, crease: 0.5 },
      );
  const rot = seed * 6,
    b = g.nv,
    ap = r * 0.44;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU,
      t = ((a + rot) % (TAU / 6)) - TAU / 12,
      q = ap / Math.cos(t),
      c = Math.cos(a),
      s = Math.sin(a);
    ((g.ao = 1),
      g.v(x + c * r * 0.56, y + s * r * 0.56, z + r * H, 0, 0, 1, 0.001, 0.001, 1, 0, 0),
      (g.ao = 0.8),
      g.v(x + c * q, y + s * q, z + r * (H - 0.06), -c * 0.6, -s * 0.6, 0.8, 0.002, 0.001, 1, 0, 0));
  }
  for (let i = 0; i < n; i++) g.quad(b + i * 2, b + i * 2 + 2, b + i * 2 + 3, b + i * 2 + 1);
  use(g, 'dark');
  const d = g.nv;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU,
      t = ((a + rot) % (TAU / 6)) - TAU / 12,
      q = ap / Math.cos(t),
      c = Math.cos(a),
      s = Math.sin(a);
    ((g.ao = 0.7),
      g.v(x + c * q, y + s * q, z + r * (H - 0.06), -c, -s, 0.3, 0, 0, 1, 0, 0),
      (g.ao = 0.3),
      g.v(x + c * q, y + s * q, z + r * 0.35, -c * 0.5, -s * 0.5, 0.8, 0, 0, 1, 0, 0));
  }
  const cc = g.v(x, y, z + r * 0.3, 0, 0, 1, 0, 0, 1, 0, 0);
  for (let i = 0; i < n; i++)
    (g.quad(d + i * 2, d + i * 2 + 2, d + i * 2 + 3, d + i * 2 + 1), g.tri(d + i * 2 + 1, d + i * 2 + 3, cc));
  g.ao = 1;
}
function qturn(g, x, y, z, r = 0.008, mat = 'mach', rot = 0) {
  const n = lv3(8, 16, rich() ? Math.round(64 * S.k) : 24);
  rev(
    g,
    'machD',
    R(
      [
        [r * 1.3, -r * 0.3, 0.6],
        [r * 1.3, r * 0.12],
        [r * 1.2, r * 0.26],
        [r * 1.08, r * 0.26],
        [r * 1.02, r * 0.1, 0.5],
      ],
      r * 0.05,
    ),
    n,
    { x, y, z },
  );
  const H = (q) => r * (0.72 - 0.3 * q * q);
  if (!hi()) {
    (rev(
      g,
      mat,
      [
        [r, r * 0.1, 0.7],
        [r, r * 0.42],
        [r * 0.6, H(0.6)],
        [0, H(0)],
      ],
      n,
      { x, y, z, crease: 1 },
    ),
      g.at(M(T(x, y, z + H(0.4)), RZ(rot)), () => {
        (use(g, 'dark'),
          quadP(
            g,
            [-r * 0.8, -r * 0.14, 3e-4],
            [r * 0.8, -r * 0.14, 3e-4],
            [r * 0.8, r * 0.14, 3e-4],
            [-r * 0.8, r * 0.14, 3e-4],
            Z,
            X,
          ));
      }));
    return;
  }
  (rev(
    g,
    mat,
    [
      [r, r * 0.1, 0.6],
      [r, r * 0.42],
    ],
    n,
    { x, y, z },
  ),
    g.at(M(T(x, y, z), RZ(rot)), () => {
      const sw = r * 0.16,
        K = up(8, 4),
        J = up(3, 3),
        fl = r * 0.3;
      for (const s of [-1, 1]) {
        use(g, mat, r * 2, r * 2);
        const b = g.nv;
        for (let i = 0; i <= K; i++) {
          const a = lerp(Math.asin(sw / r), PI - Math.asin(sw / r), i / K),
            ex = Math.cos(a) * r,
            ey = Math.sin(a) * r;
          for (let j = 0; j <= J; j++) {
            const t = j / J,
              px = ex,
              py = lerp(sw, ey, t),
              q = Math.hypot(px, py) / r;
            g.v(px, s * py, H(q), (px / r) * 0.6, ((s * py) / r) * 0.6, 1, px + r, s * py + r, 1, 0, 0);
          }
        }
        for (let i = 0; i < K; i++)
          for (let j = 0; j < J; j++) {
            const q = b + i * (J + 1) + j;
            oq(g, q, q + J + 1, q + J + 2, q + 1);
          }
        use(g, mat, r * 2, r);
        const c = g.nv;
        for (let i = 0; i <= K; i++) {
          const px = Math.cos(lerp(Math.asin(sw / r), PI - Math.asin(sw / r), i / K)) * r;
          ((g.ao = 0.8),
            g.v(px, s * sw, H(Math.hypot(px, sw) / r), 0, -s, 0.2, px + r, 0.001, 1, 0, 0),
            (g.ao = 0.35),
            g.v(px, s * sw, fl, 0, -s, 0.2, px + r, 0, 1, 0, 0));
        }
        for (let i = 0; i < K; i++) oq(g, c + i * 2, c + i * 2 + 2, c + i * 2 + 3, c + i * 2 + 1);
      }
      (use(g, 'dark'),
        (g.ao = 0.5),
        quadP(g, [-r * 0.99, -sw, fl], [r * 0.99, -sw, fl], [r * 0.99, sw, fl], [-r * 0.99, sw, fl], Z, X),
        (g.ao = 1));
    }));
}
const rotOf = (op) => (op.inner ? Math.atan2(op.inner[1], op.inner[0]) : op.seed * 3);
((OPS.screw = (g, [x, y, z, r = 0.005, mat = 'mach', lv = 2], op) => {
  screw(g, x, y, z, r, mat, { seed: op.seed, washer: lv < 2 ? 1.15 : 1.42, h: lv < 2 ? 0.7 : 0.85 });
}),
  (OPS.qturn = (g, [x, y, z, r = 0.008, mat = 'mach'], op) => qturn(g, x, y, z, r, mat, rotOf(op))));
function boxCh(sx, sy, sz, ch, mid) {
  const mn = Math.min(sx, sy, sz);
  let c = ch ?? Math.min(0.006, mn * 0.15);
  return (mn < (mid ? 0.03 : 0.012) && (c = 0), Math.min(c, mn * 0.45));
}
function box(g, op, o = {}) {
  const [mat, sx, sy, sz, cx = 0, cy = 0, cz = 0, ch] = op.a,
    mn = Math.min(sx, sy, sz),
    c0 = boxCh(sx, sy, sz, ch, op.mid),
    c = o.c ?? Math.min(mn * 0.4, Math.max(c0 * 1.25, Math.min(0.0025, mn * 0.2)));
  rbox(g, mat, sx, sy, sz, cx, cy, cz, c0, c, op.seed, { aux: c0 > 0 ? 1 : 0, k: c < 0.004 ? 1 : pick(1, 3), ...o });
}
((OPS.box = (g, a, op) => {
  if (!hard(g, a[0]) || Math.min(a[1], a[2], a[3]) < 0.0025) return !1;
  box(g, op);
}),
  (OPS.blk = (g, [mat, w, h, d, x, y, z0, bev = 0], op) => {
    if (!hard(g, mat) || d < 0.0015) return !1;
    const b0 = Math.min(bev, w * 0.4, h * 0.4, d * 0.8),
      mn = Math.min(w, h),
      c = Math.min(Math.max(b0, Math.min(0.0015, mn * 0.2, d * 0.35)), mn * 0.45, d * 0.8),
      F = faceUV(w - 2 * b0, h - 2 * b0, x, y),
      O = rr(w, h, Math.max(c, Math.min(mn * 0.18, 0.006)), pick(1, 3), x, y);
    (loft(g, mat, O, [[0, z0, 0.8], ...edge(0, z0 + d, c, c < 0.002 ? pick(1, 2) : void 0)], {
      seed: op.seed,
      bev: b0 > 0,
    }),
      cap(g, mat, O, c, z0 + d, { ...F, seed: op.seed, convex: !0 }));
  }),
  (OPS.rib = (g, [mat, w, h, d, x, y, z], op) => OPS.blk(g, [mat, w, h, d, x, y, z, Math.min(w, h, d) * 0.4], op)),
  (OPS.prism = (g, [mat, r, z0, z1, n, x = 0, y = 0, rot = 0], op) => {
    if (!hard(g, mat)) return !1;
    hex(g, mat, r, z0, z1, x, y, rot, { n, seed: op.seed, bot: !0 });
  }),
  (OPS.knurl = (g, [mat, r, z0, z1, n, depth, x = 0, y = 0], op) => {
    const k = hi() ? Math.max(n, Math.min(60, Math.round((TAU * r) / 0.004))) : Math.min(n, 16);
    knurl(g, mat, r, z0, z1, k, Math.max(depth, Math.min(0.0016, ((TAU * r) / k) * 0.35)), x, y, { seed: op.seed });
  }));
function lathe(g, mat, prof, n, o, seed) {
  let rmax = 0,
    len0 = 0;
  for (let i = 0; i < prof.length; i++)
    ((rmax = Math.max(rmax, prof[i][0])),
      i && (len0 += Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1])));
  const a0 = o.a0 ?? 0,
    a1 = o.a1 ?? TAU,
    circ = rmax * (a1 - a0),
    P = o.ao ? prof.map((p, i) => [p[0], p[1], o.ao(i)]) : prof,
    Q = hi() && prof.length < 60 ? round(P, Math.min(0.002, rmax * 0.08), 2) : P;
  g.at(TOY, () =>
    rev(g, mat, Q, Math.max(n, seg(rmax)), {
      seed,
      crease: o.crease ?? 0.6,
      a0: -a1,
      a1: -a0,
      noEdge: o.noEdge || o.axial,
      ew: circ,
      eh: len0,
    }),
  );
}
((OPS.lathe = (g, [mat, prof, n = 24, o = {}], op) => {
  if (!hard(g, mat) || (o.exact && n <= 8 && n !== 5) || o.axial) return !1;
  lathe(g, mat, prof, n, o, op.seed);
}),
  (OPS.cyl = (g, [mat, r, y0, y1, n, o = {}], op) => {
    if (!hard(g, mat)) return !1;
    if (o.exact && n <= 8) {
      g.at(TOY, () => hex(g, mat, r, y0, y1, 0, 0, 0, { n, seed: op.seed, bot: o.caps !== !1, cap: o.caps !== !1 }));
      return;
    }
    const r1 = o.r1 ?? r,
      c = Math.min(o.ch || Math.min(0.003, r * 0.12), r * 0.3, (y1 - y0) * 0.25);
    if (o.caps === !1)
      return lathe(
        g,
        mat,
        [
          [r, y0],
          [r1, y1],
        ],
        n || 12,
        o,
        op.seed,
      );
    lathe(
      g,
      mat,
      [
        [0, y0],
        [r - c, y0],
        [r, y0 + c],
        [r1, y1 - c],
        [r1 - c, y1],
        [0, y1],
      ],
      n || 12,
      o,
      op.seed,
    );
  }));
const sides = (r, n) =>
  Math.max(n, hi() ? clamp(Math.round(8 + r * 600), 8, 24) : clamp(Math.round(6 + r * 300), 6, 12));
((OPS.tube = (g, [mat, P, r, n = 8, o = {}], op) => {
  if (!hard(g, mat) || typeof r != 'number') return !1;
  tube(g, mat, smooth(P, pick(2, 4)), r, sides(r, n), {
    up: o.up,
    seed: op.seed,
    caps: o.caps !== !1,
    noEdge: o.noEdge,
  });
}),
  (OPS.pipe = (g, [mat, P, r, bend = r * 3, n = 10, o = {}], op) => {
    if (!hard(g, mat) || typeof r != 'number') return !1;
    tube(g, mat, fillet(P, bend, lv3(6, 12, 32)), r, sides(r, n), {
      up: o.up,
      seed: op.seed,
      caps: o.caps !== !1,
      noEdge: o.noEdge,
    });
  }),
  (OPS.wire = (g, [mat, P, r, n = 5, o = {}], op) => {
    if (!hard(g, mat)) return !1;
    const r0 = typeof r == 'number' ? r : r(0);
    if (r0 < 0.0025 && !hi()) return !1;
    tube(g, mat, smooth(P, pick(2, 4)), r, sides(r0, n), { up: o.up || perp(norm(sub(P[1], P[0]))), seed: op.seed });
  }),
  (OPS.plate = (g, [mat, pts, z0, z1, bev = 0], op) => {
    if (!hard(g, mat) || z1 - z0 < 0.0015) return !1;
    const c0 = Math.min(bev, (z1 - z0) * 0.45),
      c = Math.max(c0, Math.min(0.0012, (z1 - z0) * 0.3));
    let u0 = 1e9,
      v0 = 1e9,
      u1 = -1e9,
      v1 = -1e9;
    for (const [u, v] of pts)
      ((u0 = Math.min(u0, u + c0)),
        (v0 = Math.min(v0, v + c0)),
        (u1 = Math.max(u1, u - c0)),
        (v1 = Math.max(v1, v - c0)));
    const mn = Math.min(u1 - u0, v1 - v0);
    extrude(g, mat, pts, z0, z1, {
      c,
      r: Math.min(0.006, Math.max(c * 1.5, mn * 0.08)),
      seed: op.seed,
      bev: c0 > 0,
      F: { ew: u1 - u0, eh: v1 - v0, t: X, uv: (x, y) => [x - u0, y - v0] },
    });
  }),
  (OPS.sweep = (g, [mat, P, sec, o = {}], op) => {
    if (!hard(g, mat) || o.closed === !1 || o.scale || sec.length > 12) return !1;
    let w = 0;
    for (const p of sec) w = Math.max(w, Math.abs(p[0]), Math.abs(p[1]));
    sweep(g, mat, smooth(P, 3), round(ccw(sec), Math.min(0.004, w * 0.3), pick(1, 3), !0, 0.4), {
      up: o.up,
      fixed: o.fixed,
      seed: op.seed,
      caps: o.caps,
    });
  }),
  (OPS.bar = (g, [mat, L, w, h, x, y, z0], op) => {
    if (!hard(g, mat)) return !1;
    sweep(
      g,
      mat,
      [
        [x - L / 2, y, z0],
        [x + L / 2, y, z0],
      ],
      rsec(w, h, Math.min(w, h) * 0.3, void 0, 0, h / 2),
      { up: Z, seed: op.seed },
    );
  }),
  (OPS.bezel = (g, [mat, w, h, x, y, z, t = 0.008, d = 0.005, bev = 0], op) => {
    if (!hard(g, mat)) return !1;
    frame(g, mat, w, h, x, y, z, t, d, {
      c: bev || Math.min(t, d) * 0.35,
      seed: op.seed,
      ri: Math.min(0.0015, t * 0.25),
    });
  }),
  (OPS.rim = (g, [mat, w, h, x, y, z, t, d], op) => {
    if (!hard(g, mat)) return !1;
    const F = { ew: w, eh: h, t: X, uv: (a, b) => [a - x + w / 2, b - y + h / 2] };
    loft(
      g,
      mat,
      rr(w, h, t, 3, x, y),
      R(
        [
          [0, z, 0.8],
          [t * 0.35, z + d],
          [t * 0.65, z + d],
          [t, z, 0.75],
        ],
        d * 0.4,
      ),
      { ...F, seed: op.seed },
    );
  }));
function connector(g, x, y, z, r = 0.016, capped = !1) {
  const n = hi() ? 16 : 8,
    k = hi() ? Math.round(clamp(r * 1e3, 12, 18)) : 8;
  g.to(x, y, z, () => {
    if ((slab(g, 'mach', r * 2.6, r * 2.6, 0.004, 0, 0, 0, { r: r * 0.35, c: 0.001 }), hi()))
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          rev(
            g,
            'machD',
            [
              [r * 0.17, 0.004, 0.7],
              [r * 0.13, 0.006],
              [0, 0.0062],
            ],
            6,
            { x: a * r, y: b * r },
          );
    if (
      (rev(
        g,
        'mach',
        R(
          [
            [r * 1.08, 0.004, 0.7],
            [r * 1.08, 0.006],
            [r * 0.95, 0.008],
            [r * 0.95, top() ? 0.0085 : 0.018, 0.7],
          ],
          6e-4,
        ),
        n,
      ),
      top() && thread(g, 'mach', r * 0.97, 0.008, 0.016, 0.0018),
      capped)
    ) {
      (rev(
        g,
        'machD',
        [
          [r * 0.95, 0.014, 0.6],
          [r * 1.1, 0.016],
        ],
        n,
      ),
        knurl(g, 'machD', r * 1.13, 0.016, 0.03, k, r * 0.07),
        rev(
          g,
          'machD',
          R(
            [
              [r * 1.1, 0.03],
              [r, 0.033],
              [r * 0.75, 0.033],
              [r * 0.7, 0.0315, 0.7],
              [r * 0.4, 0.0315, 0.7],
              [r * 0.3, 0.037],
              [0, 0.037],
            ],
            6e-4,
          ),
          n,
        ));
      const C = bez([0, 0, 0.036], [r * 0.6, -r * 0.4, 0.05], [r * 1.6, -r * 1.8, 0.02], [r, -r, 0.006], 16);
      if (hi()) {
        const L = lengths(C).pop(),
          m = Math.round(L / 0.0035);
        tube(g, 'chrome', resample(C, L / (m * 2)), (t, s, i) => (i % 2 ? 0.0016 : 8e-4), 5);
      } else tube(g, 'chrome', C, 0.0013, 4);
      return;
    }
    if (
      (hi() &&
        rev(
          g,
          'red',
          [
            [r * 0.97, 0.0138],
            [r * 0.97, 0.0158],
          ],
          n,
        ),
      rev(
        g,
        'machD',
        R(
          [
            [r * 0.95, 0.016, 0.6],
            [r * 1.15, 0.017],
            [r * 1.22, 0.0185],
            [r * 1.22, 0.021],
            [r * 1.18, 0.0215],
          ],
          6e-4,
        ),
        n,
      ),
      top()
        ? diamond(g, 'machD', r * 1.23, 0.021, 0.034, 0.0032)
        : knurl(g, 'machD', r * 1.23, 0.021, 0.034, k, r * 0.075),
      rev(
        g,
        'machD',
        [
          [r * 1.18, 0.0335],
          [r * 1.22, 0.034],
          [r * 1.22, 0.036],
        ],
        n,
      ),
      rev(
        g,
        'chrome',
        R(
          [
            [r * 1.22, 0.036],
            [r * 1.05, 0.04],
            [r * 0.9, 0.04],
            [r * 0.86, 0.038, 0.5],
          ],
          6e-4,
        ),
        n,
      ),
      rev(
        g,
        'mach',
        [
          [r * 0.86, 0.038, 0.6],
          [r * 0.86, 0.041],
        ],
        n,
      ),
      hex(g, 'mach', r * 0.92, 0.0405, 0.046, 0, 0, 0.3, { bot: !0 }),
      top())
    ) {
      thread(g, 'mach', r * 0.82, 0.046, 0.0505, 0.0015);
      for (const s of [-1, 1])
        (slab(g, 'mach', r * 0.5, r * 0.36, 0.004, s * r * 0.95, 0, 0.0465, { c: 8e-4, bot: !0 }),
          screw(g, s * r * 1.02, 0, 0.0505, r * 0.12, 'machD', { washer: 1.1 }));
    } else
      rev(
        g,
        'mach',
        hi()
          ? [
              [r * 0.8, 0.046],
              [r * 0.8, 0.0475],
              [r * 0.76, 0.048, 0.7],
              [r * 0.8, 0.0485],
              [r * 0.78, 0.05],
            ]
          : [
              [r * 0.8, 0.046],
              [r * 0.78, 0.05],
            ],
        n,
      );
    const P = [[r * 0.8, 0.049, 0.8]],
      ribs = lv3(2, 4, 6);
    for (let i = 0; i < ribs; i++) {
      const t = i / ribs,
        zz = 0.05 + t * 0.013,
        q = r * lerp(0.8, 0.62, t),
        dz = 0.013 / ribs;
      top()
        ? P.push(
            [q * 0.97, zz + dz * 0.2],
            [q, zz + dz * 0.4],
            [q * 0.97, zz + dz * 0.6],
            [q * 0.88, zz + dz * 0.85, 0.65],
            [q * 0.85, zz + dz, 0.6],
          )
        : P.push([q, zz + dz * 0.4], [q * 0.85, zz + dz, 0.6]);
    }
    (P.push([r * 0.56, 0.066], [0, 0.066]), rev(g, 'rubber', P, hi() ? 12 : 8));
  });
}
OPS.connector = (g, [x, y, z, r = 0.016, lv, o = {}]) => connector(g, x, y, z, r, !!o.capped);
function toggle(g, x, y, z, up2, s = 1, guard = !0) {
  const n = hi() ? 8 : 6;
  (hi() &&
    rev(
      g,
      'mach',
      [
        [0.0078 * s, 0, 0.7],
        [0.0078 * s, 8e-4 * s],
        [0.005 * s, 0.001 * s],
      ],
      n,
      { x, y, z },
    ),
    hex(g, 'mach', 0.0068 * s, z + 6e-4 * s, z + 0.0034 * s, x, y, x * 50),
    rich()
      ? (thread(g, 'mach', 0.0045 * s, z + 0.003 * s, z + 0.008 * s, 0.0011 * Math.max(s, 0.8), { x, y }),
        rev(
          g,
          'mach',
          [
            [0.0042 * s, 0.008 * s],
            [0.0028 * s, 0.0084 * s],
            [0.0026 * s, 0.007 * s],
          ],
          0,
          { x, y, z },
        ))
      : rev(
          g,
          'mach',
          hi()
            ? [
                [0.0044, 0.003],
                [0.0044, 0.0045],
                [0.004, 0.005],
                [0.0044, 0.0055],
                [0.0044, 0.0078],
                [0.0038, 0.0084],
                [0.0028, 0.0084],
                [0.0026, 0.007],
              ].map(([a2, b]) => [a2 * s, b * s])
            : [
                [0.0042 * s, 0.003 * s],
                [0.0042 * s, 0.008 * s],
                [0, 0.008 * s],
              ],
          n,
          { x, y, z },
        ));
  const a = [x, y, z + 0.007 * s],
    tip = [x, y + up2 * 0.009 * s, z + 0.026 * s],
    d = sub(tip, a),
    L = len(d);
  if (
    (g.at(frameZ(d, X, a), () =>
      rev(
        g,
        'chrome',
        (hi()
          ? [
              [0.0026, 0],
              [0.0022, 0.3],
              [0.0026, 0.6],
              [0.0038, 0.92],
              [0.004, 1],
              [0.0034, 1.06],
              [0.002, 1.11],
              [0, 1.13],
            ]
          : [
              [0.0024, 0],
              [0.004, 1],
              [0, 1.12],
            ]
        ).map(([q, t]) => [q * s, t * L]),
        hi() ? 8 : 5,
        { crease: 1.2 },
      ),
    ),
    guard)
  )
    for (const k of [-1, 1]) {
      const gx = x + k * 0.012 * s,
        gh = 0.014 * s,
        gz = z + 0.024 * s;
      if (
        (tube(
          g,
          'mach',
          fillet(
            [
              [gx, y - gh, z],
              [gx, y - gh, gz],
              [gx, y + gh, gz],
              [gx, y + gh, z],
            ],
            0.006 * s,
            lv3(2, 4, rich() ? 14 : 6),
          ),
          0.0026 * s,
          pick(5, 6),
          { up: X },
        ),
        rich() || (hi() && s > 0.8))
      )
        for (const e of [-1, 1])
          rev(
            g,
            'mach',
            [
              [0.004 * s, 0, 0.7],
              [0.0038 * s, 0.0015 * s],
              [0.0026 * s, 0.0025 * s],
            ],
            8,
            { x: gx, y: y + e * gh, z },
          );
    }
}
OPS.toggle = (g, [x, y, z, up2, s = 1, lv, guard = !0]) => toggle(g, x, y, z, up2, s, guard);
function lamp(g, mat, x, y, z, r = 0.005) {
  const n = hi() ? 16 : 8;
  rev(
    g,
    'machD',
    R(
      [
        [r * 1.55, 0, 0.7],
        [r * 1.55, r * 0.3],
        [r * 1.4, r * 0.65],
        [r * 1.15, r * 0.72],
        [r * 1.02, r * 0.5, 0.6],
      ],
      r * 0.08,
    ),
    n,
    { x, y, z },
  );
  const P = [],
    m = lv3(3, 6, up(6, 2.7));
  for (let i = 0; i <= m; i++) {
    const a = ((i / m) * PI) / 2;
    P.push([i === m ? 0 : r * 1.02 * Math.cos(a), r * 0.5 + r * 0.85 * Math.sin(a)]);
  }
  rev(g, mat, P, n, { x, y, z, crease: 1.5 });
}
OPS.lamp = (g, [mat, x, y, z, r = 0.005]) => lamp(g, mat, x, y, z, r);
function knob(g, x, y, z, r, h, mat, rot, ticks) {
  const n = hi() ? 28 : 12;
  if (
    (rev(
      g,
      mat,
      R(
        [
          [r * 1.2, 0, 0.6],
          [r * 1.2, h * 0.14],
          [r * 1.12, h * 0.2],
          [r * 0.98, h * 0.26, 0.8],
        ],
        r * 0.05,
      ),
      n,
      { x, y, z },
    ),
    knurl(g, mat, r, z + h * 0.24, z + h * 0.9, lv3(12, 14, 18), r * 0.12, x, y, { flute: !0 }),
    top() &&
      rev(
        g,
        'mach',
        [
          [r * 1.21, h * 0.04],
          [r * 1.23, h * 0.06],
          [r * 1.23, h * 0.11],
          [r * 1.21, h * 0.13],
        ],
        0,
        { x, y, z },
      ),
    rev(
      g,
      mat,
      R(
        [
          [r * 0.97, h * 0.89],
          [r * 0.9, h],
          [r * 0.7, h],
          [0, h],
        ],
        r * 0.06,
      ),
      n,
      { x, y, z },
    ),
    g.at(M(T(x, y, z + h), RZ(rot)), () => {
      (extrude(
        g,
        mat,
        [
          [-r * 0.28, -r * 0.85],
          [r * 0.28, -r * 0.85],
          [r * 0.2, r * 0.6],
          [0, r * 1.15],
          [-r * 0.2, r * 0.6],
        ],
        -0.002,
        h * 0.4,
        { c: Math.min(0.0025, r * 0.1), r: r * 0.1, bot: !1, convex: !0 },
      ),
        slab(g, 'white', r * 0.14, r * 0.8, 6e-4, 0, r * 0.3, h * 0.4, { c: 2e-4, bev: !1, n: 1 }),
        hi() && slab(g, 'white', r * 0.12, r * 0.16, 5e-4, 0, r * 1.06, -h * 0.8, { c: 1e-4, bev: !1, n: 1 }));
    }),
    ticks)
  )
    for (let i = 0; i <= 10; i++)
      g.at(M(T(x, y, z), RZ(lerp(-2.3, 2.3, i / 10))), () => {
        const l = (i % 5 ? 0.004 : 0.007) / 2,
          c = r * 1.2 + 0.007;
        if (top()) return slab(g, 'dark', 0.0018, l * 2, 8e-4, 0, c, 0, { c: 3e-4, bev: !1 });
        (use(g, 'dark', 0.0016, l * 2),
          quadP(g, [-8e-4, c - l, 8e-4], [8e-4, c - l, 8e-4], [8e-4, c + l, 8e-4], [-8e-4, c + l, 8e-4], Z, X));
      });
}
OPS.knob = (g, [x, y, z, r = 0.02, h = 0.02, mat = 'plasticD', lv = 2], op) =>
  knob(g, x, y, z, r, h, mat, rotOf(op), lv > 2);
function guardCover(g, x, y, z, w, h, d, mat) {
  slab(g, 'dark', w * 1.3, h * 1.2, 0.003, x, y, z, { r: 0.004, c: 0.001 });
  const prof = [
    [0, -h / 2],
    [-d * 0.6, -h / 2],
    [-d, -h * 0.3],
    [-d, h * 0.35],
    [-d * 0.5, h / 2],
    [0, h / 2],
  ];
  g.at(M(T(x, y, z + 0.003), RY(PI / 2)), () => {
    for (const s of [-1, 1])
      extrude(g, mat, prof, s > 0 ? w / 2 - 0.0035 : -w / 2, s > 0 ? w / 2 : -w / 2 + 0.0035, { c: 0.0012, r: 0.003 });
    const hood = [
      [-d * 0.45, -h / 2],
      [-d * 0.6, -h / 2],
      [-d, -h * 0.3],
      [-d, h * 0.35],
      [-d * 0.5, h / 2],
      [-d * 0.2, h / 2],
      [-d * 0.2, h / 2 - 0.0035],
      [-d * 0.45, h / 2 - 0.0035],
      [-d + 0.0035, h * 0.33],
      [-d + 0.0035, -h * 0.28],
      [-d * 0.45, -h / 2 + 0.0035],
    ];
    extrude(g, mat, hood, -w / 2 + 0.0035 * 0.6, w / 2 - 0.0035 * 0.6, { c: 8e-4, r: 0.0025, bot: !1 });
  });
  const zt_ = z + 0.003 + d;
  for (let i = 0; i < pick(2, 4); i++)
    slab(g, mat, w * 0.62, 0.0028, 0.0018, x, y - h * 0.2 + i * h * (hi() ? 0.12 : 0.2), zt_ - 4e-4, {
      c: 0.001,
      r: 0.0012,
      n: 1,
    });
  slab(g, mat, w * 0.6, 0.007, 0.004, x, y - h / 2 - 0.002, z + d * 0.45, { c: 0.0015, r: 0.003, bot: !0 });
  const hy = y + h / 2,
    hz = z + 0.006;
  rod(g, 'mach', [x - w * 0.68, hy, hz], [x + w * 0.68, hy, hz], 0.0022, { n: pick(6, 10) });
  for (const s of [-1, 1])
    (rod(g, mat, [x + s * w * 0.18, hy, hz], [x + s * w * 0.48, hy, hz], 0.0042, { n: pick(8, 14) }),
      rod(g, 'machD', [x + s * w * 0.52, hy, hz], [x + s * w * 0.64, hy, hz], 0.004, { n: pick(8, 14) }),
      slab(g, 'machD', w * 0.12, 0.008, 0.006, x + s * w * 0.58, hy, z, { c: 0.001, n: 1 }));
  if (hi())
    for (const s of [-1, 1]) screw(g, x + s * w * 0.575, y - h * 0.45, z + 0.003, 0.0018, 'mach', { washer: 1.1 });
}
OPS.guardCover = (g, [x, y, z, w = 0.03, h = 0.04, d = 0.016, mat = 'red']) => guardCover(g, x, y, z, w, h, d, mat);
function button(g, mat, w, h, x, y, z, d = 0.008) {
  const bw = w * 0.92,
    bh = h * 0.92,
    gap = 8e-4,
    t = (w + 0.006 - bw) / 2 - gap;
  frame(g, 'dark', bw + gap * 2, bh + gap * 2, x, y, z, t, d * 0.55, { c: 0.001, ri: 0.002, n: pick(1, 3) });
  const c = Math.min(0.0022, w * 0.15),
    O = rr(bw, bh, Math.max(c, 0.002), pick(1, 3), x, y),
    seed = sd();
  loft(g, mat, O, [[0, z, 0.5], [0, z + d * 0.55, 0.8], ...edge(0, z + d, c)], { seed, bev: !0 });
  const F = faceUV(bw - 2 * c, bh - 2 * c, x, y);
  if (hi()) {
    const e2 = Math.min(bw, bh) * 0.3;
    (loft(
      g,
      mat,
      O,
      [
        [c, z + d],
        [e2, z + d - 7e-4, 0.95],
      ],
      { ...F, seed, crease: 1.2 },
    ),
      cap(g, mat, O, e2, z + d - 7e-4, { ...F, seed, convex: !0, ao: 0.95 }));
  } else cap(g, mat, O, c, z + d, { ...F, seed, convex: !0 });
}
OPS.button = (g, a) => button(g, ...a);
function pull(g, mat, a, b, off = 0.04, r0 = 0.006) {
  const r = r0 * 1.3,
    L = Math.hypot(b[0] - a[0], b[1] - a[1]),
    hw = r * 1.05,
    th = r * 0.9;
  g.at(M(T((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0), RZ(Math.atan2(b[1] - a[1], b[0] - a[0]))), () => {
    const seed = sd(),
      X0 = L / 2 + th,
      X1 = L / 2 - th,
      zt = off + th,
      zi = off - th,
      ft = 0.006,
      co = r * 1.1,
      ci = r * 0.9,
      fl = L / 2 + r * 2.1,
      P = [
        [-fl, 0],
        [-fl, ft],
        [-X0 - r * 0.5, ft],
        [-X0, ft + r * 0.9],
        [-X0, zt - co],
        [-X0 + co, zt],
        [X0 - co, zt],
        [X0, zt - co],
        [X0, ft + r * 0.9],
        [X0 + r * 0.5, ft],
        [fl, ft],
        [fl, 0],
        [X1, 0],
        [X1, zi, 0, ci],
        [-X1, zi, 0, ci],
        [-X1, 0],
      ].map((q) => [q[0], q[1], void 0, q[3] ?? 0.0015]),
      Q = round(P, 0.0015, pick(2, 4), !0, 0.5);
    g.at(RX(PI / 2), () => {
      const O = outline(Q),
        c = r * 0.3,
        k = lv3(1, 2, up(2, 3)),
        prof = [];
      for (let i = 0; i <= k; i++) {
        const t = i / k;
        prof.push([c * (1 - t) * (1 - 0.3 * t), -hw + c * t * (0.7 + 0.3 * t)]);
      }
      for (let i = k; i >= 0; i--) {
        const t = i / k;
        prof.push([c * (1 - t) * (1 - 0.3 * t), hw - c * t * (0.7 + 0.3 * t)]);
      }
      loft(g, mat, O, prof, { seed, bev: !0, crease: 0.6 });
      const F = { ew: 2 * fl, eh: zt, t: X, uv: (x, y) => [x + fl, y] };
      if ((cap(g, mat, O, c, hw, { ...F, seed }), cap(g, mat, O, c, -hw, { ...F, seed, down: !0 }), hi()))
        for (const s of [-1, 1])
          g.at(s > 0 ? T(0, 0, hw) : M(T(0, 0, -hw), RY(PI)), () => {
            const pl = X1 * 2 - ci,
              ph = th * 0.75;
            if (pl > 0.02) {
              const O2 = rr(pl, ph, ph / 2, 4, 0, off);
              (loft(
                g,
                mat,
                O2,
                [
                  [-0.001, 0],
                  [0, 5e-4],
                  [8e-4, 2e-4, 0.6],
                ],
                { seed },
              ),
                cap(g, 'machD', O2, 8e-4, 2e-4, { convex: !0, ao: 0.7 }));
            }
          });
    });
    const gl = (X0 - co) * 2 - 0.006;
    if (hi() && gl > 0.02) {
      const O2 = rr(gl, hw * 0.9, hw * 0.45, 4);
      (loft(
        g,
        mat,
        O2,
        [
          [-0.0012, zt],
          [0, zt + 7e-4],
          [8e-4, zt + 2e-4, 0.6],
        ],
        { seed },
      ),
        cap(g, 'machD', O2, 8e-4, zt + 2e-4, { convex: !0, ao: 0.7 }));
      const n = Math.floor(gl / 0.012);
      for (let i = 1; i < n; i++)
        slab(g, mat, 0.003, hw * 0.9, 8e-4, (i / n - 0.5) * gl, 0, zt, { c: 3e-4, n: 1, seed, bev: !1 });
    }
    for (const s of [-1, 1]) {
      const fx = s * (X0 + (fl - X0) * 0.55);
      (slab(g, mat, fl - X0 + 0.006, hw * 2 + 0.01, ft * 0.8, s * ((X0 + fl) / 2 - 0.002), 0, 0, {
        r: 0.004,
        c: 0.0012,
        seed,
      }),
        screw(g, fx + s * 0.001, 0, ft, 0.0032, 'machD', { washer: 1.25, h: 0.6 }));
    }
  });
}
OPS.pull = (g, [mat, a, b, off = 0.04, r = 0.006]) => pull(g, mat, a, b, off, r);
function grille(g, w, h, x, y, z, mat = 'grey', sink = 0, seed) {
  hi() || (sink = 0);
  const t = 0.008,
    e = 0.015,
    top_ = z + 0.004,
    fl = hi() ? (sink ? z - sink : z + 0.001) : top_ - 5e-4,
    x0 = x - w / 2,
    y0 = y - h / 2;
  frame(g, mat, w, h, x, y, z, t, 0.007, { c: 0.002, ri: 0.002 });
  const F = { ew: w, eh: h, t: X, uv: (a, b) => [a - x0, b - y0] },
    I = [x0 + e, y0 + e, x0 + w - e, y0 + h - e];
  loft(
    g,
    'vent',
    rr(w, h, 5e-4, 1, x, y),
    [
      [0, top_],
      [e - 0.0015, top_],
      [e, top_ - 0.0015],
      [e, fl, 0.5],
    ],
    { ...F, seed, crease: 0.5 },
  );
  const p = 0.014,
    gv = (Math.round(h / 2 / p) + 0.85) * p;
  (use(g, 'vent', w, h, seed),
    quadP(
      g,
      [I[0], I[1], fl],
      [I[2], I[1], fl],
      [I[2], I[3], fl],
      [I[0], I[3], fl],
      Z,
      X,
      hi()
        ? [
            [e, gv],
            [w - e, gv],
            [w - e, gv + 5e-4],
            [e, gv + 5e-4],
          ]
        : [
            [e, e],
            [w - e, e],
            [w - e, h - e],
            [e, h - e],
          ],
    ));
  const depth = hi() ? Math.min(0.01, top_ - fl + 0.004) : 0.004,
    zt = top_ + 0.004,
    rows = lv3(2, 4, up(4, 3.5));
  for (let k = 1; k * p < h - e; k++) {
    const va = Math.max(e + 5e-4, k * p + 5e-4),
      vb = Math.min(h - e - 5e-4, k * p + p * pick(0.55, 0.72));
    if (vb - va < 0.004) continue;
    const b = g.nv;
    for (let j = 0; j <= rows; j++) {
      const u = j / rows,
        yy = y0 + lerp(va, vb, u),
        zz = zt - depth * Math.pow(u, 1.4),
        sl = (depth * 1.4 * Math.pow(Math.max(u, 0.1), 0.4)) / (vb - va);
      g.ao = lerp(1, pick(1, 0.85), u);
      for (const xx of [I[0], I[2]]) g.v(xx, yy, zz, 0, sl * 0.2, 1, xx - x0, k * p + p * lerp(0.1, 0.5, u), 1, 0, 0);
    }
    for (let j = 0; j < rows; j++) g.quad(b + j * 2, b + j * 2 + 1, b + j * 2 + 3, b + j * 2 + 2);
    const uvq = [
      [e, k * p + 0.004],
      [w - e, k * p + 0.004],
      [w - e, k * p + 0.005],
      [e, k * p + 0.005],
    ];
    (top()
      ? (tube(
          g,
          'vent',
          [
            [I[0], y0 + va, zt - 0.001],
            [I[2], y0 + va, zt - 0.001],
          ],
          0.0011,
          10,
          { exact: !0, noEdge: !0, seed },
        ),
        use(g, 'vent', w, h, seed))
      : ((g.ao = 0.9),
        quadP(
          g,
          [I[0], y0 + va, zt - 0.002],
          [I[2], y0 + va, zt - 0.002],
          [I[2], y0 + va, zt],
          [I[0], y0 + va, zt],
          [0, -0.9, 0.4],
          X,
          uvq,
        )),
      hi() &&
        ((g.ao = 0.4),
        quadP(
          g,
          [I[0], y0 + va, zt - 0.002],
          [I[2], y0 + va, zt - 0.002],
          [I[2], y0 + vb, zt - depth],
          [I[0], y0 + vb, zt - depth],
          [0, -0.6, -0.8],
          X,
          uvq,
        )));
  }
  if (((g.ao = 1), rich() && sink)) {
    const zm = fl + 0.003,
      p2 = 0.004;
    for (let xx = I[0] + p2 / 2; xx < I[2]; xx += p2)
      tube(
        g,
        'machD',
        [
          [xx, I[1], zm],
          [xx, I[3], zm],
        ],
        6e-4,
        5,
        { exact: !0, noEdge: !0 },
      );
    for (let yy = I[1] + p2 / 2; yy < I[3]; yy += p2)
      tube(
        g,
        'machD',
        [
          [I[0], yy, zm + 0.001],
          [I[2], yy, zm + 0.001],
        ],
        6e-4,
        5,
        { exact: !0, noEdge: !0 },
      );
  }
  hi() && w > 0.16 && slab(g, mat, 0.005, h - 2 * e, zt - fl, x, y, fl, { c: 0.0015, n: 1 });
  for (const a of [-1, 1])
    for (const c of [-1, 1])
      screw(g, x + a * (w / 2 - e / 2), y + c * (h / 2 - e / 2), top_, 0.0034, 'mach', { washer: 1.2, h: 0.6 });
}
OPS.grille = (g, [w, h, x, y, z, lv, mat = 'grey'], op) => grille(g, w, h, x, y, z, mat, op.sink || 0, op.seed);
function gaugeRim(g, r, z) {
  const n = hi() ? 48 : 24;
  (rev(
    g,
    'chrome',
    R(
      [
        [r * 1.2, -0.006, 0.8],
        [r * 1.23, -0.004],
        [r * 1.23, 0.002],
        [r * 1.13, 0.0065],
        [r * 1.04, 0.0065],
        [r * 1, 0.004],
        [r * 0.99, 0.0035, 0.7],
      ],
      r * 0.03,
    ),
    n,
    { z },
  ),
    hi()
      ? (knurl(g, 'chrome', r * 1.245, z - 0.0035, z + 0.0015, 40, r * 0.03),
        rev(
          g,
          'rubber',
          [
            [r * 1, 0.0036],
            [r * 0.985, 0.0025],
            [r * 0.985, 2e-4, 0.6],
          ],
          n,
          { z },
        ))
      : rev(
          g,
          'chrome',
          [
            [r * 0.99, 0.0035],
            [r * 0.98, 0],
          ],
          n,
          { z },
        ));
}
OPS.gaugeRim = (g, [r, z]) => gaugeRim(g, r, z);
function band(g, mat, hw, hh, cy, w, th, n, a0 = 0, a1 = TAU, seed, x0 = 0) {
  n = up(n, 3);
  const circ = PI * (hw + hh);
  (use(g, mat, circ, w, seed), (th = Math.max(th, 0.001)));
  const prof = hi()
      ? [
          [-w / 2, -th, -1, 0.2],
          [-w / 2 + th * 0.3, -th * 0.3, -0.7, 0.7],
          [-w / 2 + th, 0, -0.2, 1],
          [w / 2 - th, 0, 0.2, 1],
          [w / 2 - th * 0.3, -th * 0.3, 0.7, 0.7],
          [w / 2, -th, 1, 0.2],
        ]
      : [
          [-w / 2, -th, -0.8, 0.6],
          [-w / 2 + th * 0.6, 0, -0.2, 1],
          [w / 2 - th * 0.6, 0, 0.2, 1],
          [w / 2, -th, 0.8, 0.6],
        ],
    b = g.nv,
    W = prof.length;
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n),
      c = Math.cos(a),
      s = Math.sin(a),
      nn = norm([0, s / hh, c / hw]);
    for (const [x, o, k, m] of prof)
      g.v(x0 + x, cy + s * (hh + o), c * (hw + o), k, nn[1] * m, nn[2] * m, (circ * i) / n, x + w / 2, 0, c, -s);
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < W - 1; k++) {
      const q = b + i * W + k;
      g.quad(q, q + 1, q + W + 1, q + W);
    }
}
OPS.band = (g, [mat, hw, hh, cy, w, th, n, a0, a1], op) =>
  band(g, mat, hw, hh, cy, w, th, Math.max(n, pick(10, 20)), a0, a1, op.seed);
function loopClamp(g, hw, hh, cy, mat = 'anod') {
  const n = pick(10, 20);
  (band(g, 'rubberG', hw + 0.004, hh + 0.004, cy, 0.026, 0.004, n),
    band(g, mat, hw + 0.007, hh + 0.007, cy, 0.018, 0.003, n, -0.25, PI + 0.25),
    g.at(RX(-PI / 2), () => {
      slab(g, mat, 0.016, hw * 2 + 0.036, 0.003, 0, 0, -0.001, { r: 0.005, c: 0.001 });
      for (const s of [-1, 1])
        (slab(g, mat, 0.013, 0.003, Math.max(0.004, cy - hh * 0.2), 0, s * (hw + 0.004), 0.001, { c: 8e-4, n: 1 }),
          screw(g, 0, s * (hw + 0.0115), 0.002, 0.004, 'mach', { washer: 1.3 }));
    }));
}
OPS.loopClamp = (g, [hw, hh, cy, mat = 'anod']) => loopClamp(g, hw, hh, cy, mat);
function spotTie(g, m, hw, hh, cy, ka) {
  const n = lv3(8, 14, up(14, 3.4)),
    cr = 0.0019;
  for (const s of hi() ? [-1, 1] : [0]) {
    const Q = [];
    for (let i = 0; i <= n; i++) {
      const a = ka + (i / n) * TAU;
      Q.push([s * (0.0018 + 0.003 * Math.sin((i / n) * PI)), cy + Math.sin(a) * hh, Math.cos(a) * hw]);
    }
    top()
      ? cordT(g, m, Q, cr * 1.1, { up: X })
      : tube(g, m, Q, hi() ? cr : 0.0028, pick(4, 6), { up: X, ks: hi() ? 1 : 1.4 });
  }
  const nn = [0, Math.sin(ka), Math.cos(ka)],
    t = [0, Math.cos(ka), -Math.sin(ka)],
    K = madd([0, cy + nn[1] * hh, nn[2] * hw], nn, 0.0015);
  if (
    (tube(
      g,
      m,
      [madd(K, X, -0.004), madd(K, X, -0.002), madd(K, X, 0.002), madd(K, X, 0.004)],
      (u, s, i) => (i % 3 ? 0.003 : 0.0018),
      pick(5, 8),
    ),
    hi())
  )
    for (const s of [-1, 1])
      cordT(
        g,
        m,
        spline([K, madd(madd(madd(K, t, s * 0.005), X, 0.002), nn, 0.0012), madd(madd(K, t, s * 0.01), X, 0.004)], 3),
        0.0011,
      );
}
function harness(g, I, o, s0 = 0, s1 = I.tot) {
  const { P, fr, C, ties, hw, hh, cy, ds, tot, pitch, rad, lace } = I,
    clamps = o.clamps || [],
    step = lv3(S.dense ? ds * 0.8 : ds * 1.4, 0.045, 0.0065 / Math.min(S.k, 1)),
    N = Math.max(2, Math.ceil((s1 - s0) / step)),
    at = (s) => {
      const f = clamp(s / ds, 0, P.length - 1.001),
        i = Math.floor(f),
        t = f - i,
        A = fr[i],
        B = fr[i + 1],
        tt = norm(lerp3(A.t, B.t, t)),
        u = norm(lerp3(A.u, B.u, t));
      return { p: lerp3(P[i], P[i + 1], t), t: tt, u, s: norm(cross(tt, u)) };
    },
    all = [...ties, ...clamps].sort((a, b) => a - b),
    pinch = (s) => {
      let dm = 1;
      for (const t of all) {
        const q = Math.abs(t - s);
        if ((q < dm && (dm = q), t > s)) break;
      }
      return 0.88 + 0.16 * sstep(0, pitch * 0.5, dm);
    },
    S0 = [],
    Q = [],
    F = [];
  for (let i = 0; i <= N; i++) {
    const s = lerp(s0, s1, i / N);
    (S0.push(s), Q.push(pinch(s)), F.push(at(s)));
  }
  const rn = rng(Math.floor(tot * 1e3) + 7);
  let list = C.map((c) => ({ ...c }));
  const extra = lv3(0, Math.min(3, Math.round(C.length * 0.3)), Math.round(Math.min(26, 10 + C.length * 2) * S.k));
  if (top()) {
    const out = [];
    (list.forEach((c, k) => {
      if (c.r > rad * 0.75 && !/braid/.test(c.m) && k % (rich() ? 2 : 4) === 0) {
        const m = c.r > rad ? 7 : 4,
          cr = c.r * (m === 7 ? 0.34 : 0.42);
        for (let j = 0; j < m; j++)
          out.push({
            ...c,
            r: cr,
            sub: [j === 6 ? 0 : c.r - cr, (j / (m === 7 ? 6 : 4)) * TAU, 9 + k],
            seed: (c.seed ?? 0.3) + j * 0.013,
            m: j === 2 && c.m === 'cableW' ? 'cableG' : c.m,
          });
      } else out.push(c);
    }),
      (list = out));
  }
  for (let k = 0; k < extra; k++) {
    const src = C[k % C.length],
      a = (k / extra) * TAU + rn() * 0.5,
      r = rad * (top() ? rn.r(0.16, 0.34) : rn.r(0.28, 0.42)),
      e = top() ? rn.r(0.7, 1) : 1;
    list.push({
      r,
      m: /braid/.test(src.m) ? 'cableW' : src.m,
      seed: rn(),
      x: Math.cos(a) * (hw - r) * e,
      y: Math.sin(a) * (hh - r) * e,
      ph: rn() * 6,
      w: rn.r(0.5, 1.4),
      tw: rn.r(-0.6, 0.6),
      thin: !0,
    });
  }
  list.forEach((c, k) => {
    const dirs = [],
      path = S0.map((s, i) => {
        const q = Q[i],
          wob = (q - 0.88) * rad * 3,
          a = Math.sin(s * 2.2 * c.w + c.ph) * 0.5 * c.tw,
          ca = Math.cos(a),
          sa = Math.sin(a),
          nx = c.x / hw,
          ny = c.y / hh;
        let X2 = (nx * ca - ny * sa) * hw * q + Math.sin(s * 9 * c.w + c.ph) * wob,
          Y2 = (nx * sa + ny * ca) * hh * q + Math.cos(s * 7 * c.w + c.ph) * wob * 0.6;
        if ((dirs.push(norm(madd(mul(F[i].s, X2 / hw), F[i].u, Y2 / hh + 0.15))), c.sub)) {
          const b = c.sub[1] + s * c.sub[2],
            e = c.sub[0] * (0.6 + 0.5 * q);
          ((X2 += Math.cos(b) * e), (Y2 += Math.sin(b) * e));
        }
        return madd(madd(F[i].p, F[i].s, X2), F[i].u, cy + Y2);
      });
    if (!hi() && !S.dense && k > I.n + 1) return;
    const nsd = hi() ? (c.r > rad * 0.8 ? 7 : c.thin ? 5 : 6) : S.dense ? 8 : c.r > rad * 0.7 ? 6 : 5,
      op = {
        seed: c.seed === void 0 ? void 0 : c.seed % 1,
        up: F[0].u,
        u0: s0,
        ew: tot,
        ao: (i, x, y, z) => {
          const d = dirs[i];
          return 0.62 + 0.38 * sstep(-0.6, 0.6, x * d[0] + y * d[1] + z * d[2]);
        },
      };
    top() && /braid/.test(c.m) && S.k > 0.6
      ? braidT(g, c.m, path, c.r, { ...op, ao: null })
      : tube(g, c.m, path, c.r, top() ? clamp(Math.round(c.r * 2600 * Math.min(S.k, 1)), 8, 20) : nsd, {
          ...op,
          exact: !0,
        });
  });
  const inR = (s) => s >= s0 && s < s1,
    put = (s, fn) => {
      const q = at(s);
      g.at(basis(q.t, q.u, q.s, q.p), fn);
    };
  for (const s of clamps) inR(s) && put(s, () => loopClamp(g, hw, hh, cy, o.clampMat || 'anod'));
  const run = S0.map((s, i) => madd(F[i].p, F[i].u, cy + hh * Q[i] * 0.97 + 0.001));
  (top() ? cordT(g, lace, run, 0.0016) : tube(g, lace, run, 0.0014, pick(4, 6)),
    ties.forEach((s, j) => {
      const k = j + 1;
      !inR(s) ||
        clamps.some((c) => Math.abs(c - s) < 0.04) ||
        put(s, () => {
          k % 9 === 4
            ? (band(g, 'plastic', hw * 1.02, hh * 1.04, cy, 0.035, 0.0015, pick(12, 24)),
              band(g, 'dark', hw * 1.02 + 6e-4, hh * 1.04 + 6e-4, cy, 0.004, 5e-4, pick(8, 16), 0.6, 2.5))
            : spotTie(g, lace, hw * 0.9 + 0.0015, hh * 0.92 + 0.0015, cy, 1.2 + 0.3 * Math.sin(k * 7.1));
        });
    }));
}
((SPLIT.cables = (G) => {
  const op = G.ops.find((o) => o.k === 'harness' && o.info);
  if (!op || G.ops.length !== 1) return null;
  const I = op.info,
    n = Math.max(I.tot > 0.3 ? 2 : 1, Math.round(I.tot / 0.5));
  if (n < 2) return null;
  const W = I.P.map((p) => xp(op.m, p)),
    len_ = I.tot / n,
    chunks = Array.from({ length: n }, (_, k) => ({
      at: W[Math.round(((k + 0.5) / n) * (W.length - 1))],
      rad: len_ / 2,
      build: (h) => {
        ((h.m = op.m),
          (h.flip = op.flip),
          (h.aoK = op.aoK),
          (h.remap = op.remap),
          (S.seed = op.seed),
          harness(h, I, op.a[2], k * len_, (k + 1) * len_));
      },
    }));
  let last = 0;
  return {
    chunks,
    of: (x, y, z) => {
      let best = 1e9,
        bi = 0;
      const test = (i) => {
        const p = W[i],
          d = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2;
        d < best && ((best = d), (bi = i));
      };
      for (let i = Math.max(0, last - 4); i < Math.min(W.length, last + 5); i++) test(i);
      if (best > 0.01) for (let i = 0; i < W.length; i++) test(i);
      return ((last = bi), Math.min(n - 1, Math.floor((bi * I.ds) / len_)));
    },
  };
}),
  (OPS.harness = (g, [P0, up2, o], op) => {
    if (!op.info) return !1;
    harness(g, op.info, o);
  }));
function jumper(g, mat, path, r, seed) {
  const P = resample(smooth(path, 4), lv3(0.05, 0.025, 0.005 / S.k)),
    F = frames(P),
    L = F.L[P.length - 1],
    alt = mat === 'cable' ? 'cableG' : mat === 'cableG' ? 'cable' : 'cableG',
    set = [
      [0.55, 0.42, mat, 0],
      [0.42, 0.56, mat, 2.2],
      [0.34, 0.64, alt, 3.6],
      [0.3, 0.68, mat, 4.9],
    ];
  if (top()) {
    ((set.length = 0), set.push([0.36, 0, mat, 0]));
    for (let i = 0; i < 7; i++) set.push([0.3, 0.68, i === 3 ? alt : mat, (i / 7) * TAU]);
    if (rich()) for (let i = 0; i < 7; i++) set.push([0.13, 0.9, i % 3 ? mat : alt, ((i + 0.5) / 7) * TAU]);
  } else hi() && set.push([0.22, 0.76, mat, 1.15]);
  set.forEach(([cr, of, m, a0], k) => {
    const D = P.map((p, i) => {
      const a = a0 + F.L[i] * 5;
      return madd(mul(F.b[i], Math.cos(a)), F.n[i], Math.sin(a));
    });
    tube(
      g,
      m,
      P.map((p, i) => madd(p, D[i], of * r)),
      cr * r,
      lv3(5, 7, rich() ? 12 : 8),
      {
        exact: !0,
        seed: k === 2 ? void 0 : seed,
        ao: (i, x, y, z) => 0.65 + 0.35 * sstep(-0.5, 0.7, x * D[i][0] + y * D[i][1] + z * D[i][2]),
      },
    );
  });
  const lace = has(g, 'cord', 'webT');
  for (let s = 0.05; s < L - 0.02; s += 0.1) {
    const i = Math.round((s / L) * (P.length - 1));
    g.at(basis(F.t[i], F.n[i], F.b[i], P[i]), () =>
      rich()
        ? spotTie(g, lace, r * 1.08, r * 1.08, 0, 1.2)
        : band(g, lace, r * 1.08, r * 1.08, 0, 0.005, 0.0012, pick(10, 16)),
    );
  }
}
OPS.jumper = (g, [mat, path, r], op) => jumper(g, mat, path, r, op.seed);
function front(g, mat, w, h, x, y, z, d, c0, seed, o = {}) {
  const F = faceUV(w - 2 * c0, h - 2 * c0, x, y),
    c = o.c ?? Math.max(c0, 0.002),
    r = o.r ?? Math.max(c, 0.006),
    O = rr(w, h, r, pick(2, 4), x, y),
    prof = [[0, z - d, 0.7]];
  let e = c;
  if (o.lip) {
    const [lw, ld] = o.lip;
    (prof.push([0, z - ld - 0.001, 0.9], [0.001, z - ld], [lw, z - ld, 0.6], ...edge(lw, z, c)), (e = lw + c));
  } else prof.push(...edge(0, z, c));
  loft(g, mat, O, prof, { seed, bev: !0 });
  const m = Math.max(e, r);
  if (m > e + 1e-5) {
    use(g, mat, F.ew, F.eh, seed);
    const V = (a, b2) => {
        const q = F.uv(a, b2);
        return g.v(a, b2, z, 0, 0, 1, q[0], q[1], F.t[0], F.t[1], F.t[2]);
      },
      b = g.nv,
      ix = w / 2 - m,
      iy = h / 2 - m;
    for (const q of O) {
      const px = q[0] - q[2] * e,
        py = q[1] - q[3] * e;
      (V(px, py), V(clamp(px, x - ix, x + ix), clamp(py, y - iy, y + iy)));
    }
    for (let i = 0; i < O.length; i++) {
      const a = b + i * 2,
        c2 = b + ((i + 1) % O.length) * 2;
      g.quad(a, c2, c2 + 1, a + 1);
    }
  }
  sheet(g, mat, x - w / 2 + m, y - h / 2 + m, x + w / 2 - m, y + h / 2 - m, z, F, o.holes || [], seed);
}
((PIECES.unit = (g, ctx) => {
  const { w, h, d } = ctx.args,
    [body, face] = ctx.ops;
  if (body?.k !== 'box' || face?.k !== 'box') return;
  const c0 = boxCh(w, h, 0.015, 0.003, face.mid),
    gr = ctx.find('grille')[0] || ctx.find('box', (a) => a[0] === 'vent')[0],
    holes = [];
  if (gr && hi()) {
    const [gw, gh, gx, gy] = gr.k === 'box' ? [gr.a[1], gr.a[2], gr.a[4], gr.a[5]] : gr.a;
    ((gr.sink = 0.012),
      holes.push([gx - gw / 2 + 0.004, gy - gh / 2 + 0.004, gx + gw / 2 - 0.004, gy + gh / 2 - 0.004]));
  }
  (ctx.home(),
    holes.length
      ? rbox(g, body.a[0], w - 0.01, h - 0.01, d - 0.01, 0, 0, -d / 2 - 0.02, 0.004, 0.004, body.seed, { k: 1 })
      : ctx.keep(body),
    (body.done = face.done = !0),
    front(g, face.a[0], w, h, 0, 0, 0, 0.015, c0, face.seed, { c: 0.0025, r: 0.008, lip: [0.003, 0.003], holes }),
    upgrade(g, ctx));
  const bz = ctx.find('bezel').find((o) => o.a[0] === 'machD' && o.a[5] === 0.012),
    cs = ctx.find('box', (a) => a[0] === 'plasticD')[0];
  if (bz && cs) {
    const [, sw, sh] = bz.a;
    ((bz.done = cs.done = !0), ctx.home());
    const zt = 0.026;
    slab(g, 'plasticD', sw + 0.03, sh + 0.03, 0.012, 0, 0, 0, { r: 0.008, c: 0.003, seed: cs.seed });
    const O = rr(sw + 0.03, sh + 0.03, 0.01, pick(2, 5));
    (loft(
      g,
      'machD',
      O,
      R(
        [
          [0, 0.008, 0.7],
          [0, 0.013],
          [0.0015, 0.014, 0.6],
          [0, 0.015],
          [0, zt - 0.004],
          [0.004, zt],
          [0.009, zt],
          [0.0105, zt - 0.002],
          [0.0135, 0.0165, 0.8],
          [0.014, 0.014, 0.6],
        ],
        0.0012,
        2,
      ),
      { seed: bz.seed, bev: !0 },
    ),
      loft(g, 'rubber', O, [
        [0.0138, 0.0155],
        [0.0146, 0.015],
        [0.015, 0.014],
        [0.015, 0.012, 0.5],
      ]));
    for (const q of ctx.find('screw', (a) => a[2] === 0.02))
      ((q.done = !0),
        screw(g, Math.sign(q.a[0]) * (sw / 2 + 0.0085), Math.sign(q.a[1]) * (sh / 2 + 0.0085), zt, 0.0026, 'mach', {
          washer: 1.1,
          h: 0.5,
        }));
  }
  const sb = ctx.find('bezel').find((o) => o.a[0] === 'anod');
  if (sb) {
    const [, sw, sh] = sb.a;
    ((sb.done = !0), ctx.home());
    const O = rr(sw + 0.022, sh + 0.022, 0.007, pick(2, 4)),
      zt = 0.012;
    loft(
      g,
      'anod',
      O,
      R(
        [
          [0, 0, 0.7],
          [0, zt - 0.003],
          [0.003, zt],
          [0.006, zt],
          [0.007, zt - 0.002],
          [0.011, 0.003, 0.8],
          [0.011, 0, 0.6],
        ],
        0.001,
        2,
      ),
      { seed: sb.seed, bev: !0 },
    );
  }
  ctx.rest();
}),
  (PIECES.valve = (g, ctx) => {
    const { p, d, up: up2, r, mat } = ctx.args,
      seed = ctx.ops[0].seed;
    for (const o of ctx.ops) o.done = !0;
    (ctx.home(),
      g.at(frameX(d, up2, p), () => {
        const n = seg(r * 1.7);
        (g.at(RY(PI / 2), () => {
          rev(
            g,
            'mach',
            R(
              [
                [r * 1.3, -r * 1.5, 0.7],
                [r * 1.6, -r * 1.2],
                [r * 1.72, -r * 0.4],
                [r * 1.72, r * 0.4],
                [r * 1.6, r * 1.2],
                [r * 1.3, r * 1.5, 0.7],
              ],
              r * 0.2,
            ),
            n,
            { seed, crease: 1 },
          );
          for (const s of [-1, 1]) {
            const z0 = s > 0 ? r * 1.5 : -r * 2.6;
            hex(g, 'mach', r * 1.45, z0, z0 + r * 1.1, 0, 0, 0.26, { bot: !0, seed });
          }
          if (
            (rev(
              g,
              'mach',
              [
                [r * 1.25, r * 2.5],
                [r * 1.25, r * 3],
                [r, r * 3.2],
                [r * 0.6, r * 3.2],
              ],
              n,
            ),
            rev(
              g,
              'mach',
              [
                [r * 0.6, -r * 3.2],
                [r, -r * 3.2],
                [r * 1.25, -r * 3],
                [r * 1.25, -r * 2.5],
              ],
              n,
            ),
            hi())
          )
            for (const s of [-1, 1])
              rev(
                g,
                'dark',
                [
                  [r * 1.36, s * r * 1.5 - r * 0.06],
                  [r * 1.36, s * r * 1.5 + r * 0.06],
                ],
                n,
              );
        }),
          g.at(TOY, () => {
            (rev(
              g,
              'mach',
              [
                [r * 1, r * 1.2, 0.8],
                [r * 0.95, r * 1.7],
              ],
              n,
            ),
              hex(g, 'mach', r * 0.9, r * 1.6, r * 2.2),
              rev(
                g,
                'mach',
                [
                  [r * 0.5, r * 2.2],
                  [r * 0.5, r * 2.8],
                ],
                seg(r * 0.5),
              ),
              extrude(
                g,
                'machD',
                [
                  [-r * 1.1, -r * 0.9],
                  [r * 1.6, -r * 0.9],
                  [r * 1.6, r * 0.5],
                  [r * 0.4, r * 1.2],
                  [-r * 1.1, r * 0.9],
                ],
                r * 2.45,
                r * 2.62,
                { c: 8e-4, r: r * 0.3, convex: !0 },
              ),
              post(g, 'machD', r * 0.18, r * 2.6, r * 3, r * 1.2, -r * 0.75, { n: 8 }),
              g.to(0, 0, r * 3, () => {
                (extrude(
                  g,
                  mat,
                  [
                    [-r * 0.7, -r * 0.5],
                    [r * 4.3, -r * 0.4],
                    [r * 4.3, r * 0.4],
                    [-r * 0.7, r * 0.5],
                  ],
                  -r * 0.25,
                  r * 0.25,
                  { c: r * 0.1, r: r * 0.4, both: !0, convex: !0 },
                ),
                  g.at(RY(PI / 2), () => {
                    const P = [
                        [0, r * 2.4],
                        [r * 0.45, r * 2.4],
                        [r * 0.55, r * 2.6],
                      ],
                      k = pick(3, 6);
                    for (let i = 0; i < k; i++) {
                      const z = r * (2.7 + (i * 1.4) / k);
                      P.push([r * 0.6, z], [r * 0.54, z + (r * 0.7) / k, 0.8]);
                    }
                    (P.push([r * 0.6, r * 4.15], [r * 0.45, r * 4.4], [0, r * 4.45]),
                      rev(g, mat, P, seg(r * 0.6), { crease: 1.2 }));
                  }),
                  rev(
                    g,
                    'mach',
                    [
                      [r * 0.5, r * 0.25],
                      [r * 0.5, r * 0.32],
                      [r * 0.3, r * 0.32],
                    ],
                    16,
                  ),
                  hex(g, 'mach', r * 0.4, r * 0.32, r * 0.58));
              }));
          }));
      }));
  }));
export {
  HOOK,
  KEEP,
  OPS,
  PIECES,
  SPLIT,
  band,
  box,
  boxCh,
  button,
  connector,
  front,
  gaugeRim,
  grille,
  guardCover,
  hard,
  harness,
  jumper,
  kindOf,
  knob,
  lamp,
  loopClamp,
  pull,
  qturn,
  real,
  screw,
  toggle,
};
