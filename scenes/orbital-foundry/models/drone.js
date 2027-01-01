//
//
//
import * as C from './core.js';
const { add, sub, mul, madd, dot, cross, len, dist, norm, mix, clamp, keys, fillet, TAU } = C;

export const PARAMS = {
  length: 1.6, //
  beam: 0.84, //
  height: 0.26, //
  clearance: 0.8, //
  reach: 0.78, //
  stance: 0.38, //
  tank: 0.115, //
  spool: 0.16, //
};
const RANGE = {
  length: [1.3, 2],
  beam: [0.7, 1.05],
  height: [0.18, 0.36],
  clearance: [0.65, 1.1],
  reach: [0.65, 1.1],
  stance: [0.25, 0.6],
  tank: [0.09, 0.14],
  spool: [0.13, 0.19],
};

export function build({ lod = 0, seed = 1, params = {} } = {}) {
  const P = { ...PARAMS, ...params };
  for (const k in PARAMS) P[k] = Number.isFinite(+P[k]) ? clamp(+P[k], ...RANGE[k]) : PARAMS[k];
  lod = clamp(lod | 0, 0, 2);
  const b = new C.Builder('drone', { lod, seed, size: 2.2, minFeature: [0, 0.015, 0.06][lod] });
  b.q = [1, 0.62, 0.4][lod];
  const rnd = C.rng(seed * 31 + 7),
    age0 = 0.25 + rnd() * 0.12;
  b.baseAge = age0;
  const L0 = lod === 0,
    L1 = lod <= 1;
  const pick = (a, c, d) => [a, c, d][lod];
  //
  const M = {
    white: ['paint-white', { age: age0, contact: 0.12 }],
    safety: ['paint-safety', { age: age0, contact: 0.4 }],
    black: ['paint-black', { age: age0, contact: 0.05 }],
    mach: ['anodised', { age: age0 * 0.8, contact: 0.25 }],
    gold: ['anodised-gold', { age: age0 * 0.8, contact: 0.5 }],
    bare: ['brushed', { age: age0 * 0.7, contact: 0.5 }],
    steel: ['steel', { age: age0 + 0.2, contact: 0.4 }],
    alloy: ['furnace-alloy', { age: 0.7, contact: 0.3 }],
    carbon: ['carbon', { age: age0 * 0.8, contact: 0.1 }],
    foil: ['mli-gold', { age: age0, contact: 0.05 }],
    cloth: ['mli-cloth', { age: age0 * 0.8, contact: 0.1 }],
    silver: ['mli-silver', { age: age0, contact: 0.05 }],
    rad: ['radiator', { age: age0, contact: 0.02 }],
  };
  const mat = (k, name, o) => {
    b.mat(M[k][0], { ...M[k][1], name, ...o });
    return b;
  };
  const use = (k, name, f, o) => {
    const d = b.def;
    mat(k, name, o);
    f();
    b.def = d;
  };
  //
  //
  const frame = (o, dx, dz) => {
    const z = norm(dz),
      x = C.perp(z, dx),
      y = cross(z, x);
    b.frame(o, y, z);
  };
  const inF = (o, dx, dz, f) =>
    b.with(() => {
      frame(o, dx, dz);
      f();
    });
  //
  const rev = (prof, n, o = {}) => {
    let p = prof.filter((v, i) => !i || Math.abs(v[0] - prof[i - 1][0]) + Math.abs(v[1] - prof[i - 1][1]) > 1e-6);
    const f = p[0],
      l = p[p.length - 1];
    const closed = o.loop || Math.abs(f[0] - l[0]) + Math.abs(f[1] - l[1]) < 1e-9;
    if (!closed) {
      if (f[0] > 0) p = [[0, f[1]], ...p];
      if (l[0] > 0) p = [...p, [0, l[1]]];
    }
    if (C.area2(p) < 0) p = p.slice().reverse();
    if (closed && (p[0][0] !== p[p.length - 1][0] || p[0][1] !== p[p.length - 1][1])) p = [...p, p[0]];
    if (lod === 2) {
      const rmax = Math.max(...p.map((v) => v[0]));
      if (!closed && p.length > 4 && (o.crease ?? 0) < 1.2) {
        //
        const body = p.slice(1, -1),
          ys = body.map((v) => v[1]),
          lo = Math.min(...ys),
          hi = Math.max(...ys);
        const near = (y) =>
          Math.max(...body.filter((v) => Math.abs(v[1] - y) < (hi - lo) * 0.35 + 1e-4).map((v) => v[0]));
        const r0 = near(lo),
          r1 = near(hi);
        p = [
          [0, lo],
          [Math.max(r0, rmax * 0.6), lo],
          [Math.max(r1, rmax * 0.6), hi],
          [0, hi],
        ];
      }
      n = Math.min(n, rmax > 0.1 ? 8 : 6);
    }
    const q = b.q;
    b.q = 1;
    b.lathe(p, { n, crease: 0.65, ...o });
    b.q = q;
  };
  //
  const drumY = (r, y0, y1, ch = Math.min(0.008, r * 0.15, (y1 - y0) * 0.25), n = 12) =>
    rev(
      lod > 1 || ch <= 0
        ? [
            [0, y0],
            [r, y0],
            [r, y1],
            [0, y1],
          ]
        : [
            [0, y0],
            [r - ch, y0],
            [r, y0 + ch],
            [r, y1 - ch],
            [r - ch, y1],
            [0, y1],
          ],
      n,
    );
  //
  const onZ = (x, y, s, f) =>
    b.with(() => {
      b.frame([x, y, 0], [0, 0, s], [0, 1, 0]);
      f();
    });
  const drumZ = (x, y, r, z0, z1, ch, n) => onZ(x, y, 1, () => drumY(r, z0, z1, ch, n));
  const plate = (O, z0, z1, bv = 0.006, o = {}) => b.extrude(O, z0, z1, { b: lod ? 0 : bv, ...o });
  const fil = (O, r) => fillet(O, r, pick(3, 1, 1), true);
  //
  const bolts = (n, R, y, r = 0.006, a0 = 0) => {
    if (!L0) return;
    use('steel', 'bolts', () => {
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * TAU;
        b.at([R * Math.cos(a), 0, R * Math.sin(a)], () =>
          rev(
            [
              [r, y - 0.002],
              [r, y + r * 0.6],
              [0, y + r * 0.9],
            ],
            6,
            { crease: 0.3 },
          ),
        );
      }
    });
  };
  const tube = (pts, r, o = {}) => b.tube(pts, r, { smooth: pick(o.k ?? 4, 2, 1), n: o.n ?? pick(8, 6, 4) });
  //
  const poly = (K, n = pick(3, 2, 1)) => {
    const m = K.length,
      out = [];
    for (let i = 0; i < m; i++) {
      const a = K[(i + m - 1) % m],
        p = K[i],
        c = K[(i + 1) % m];
      let da = [a[0] - p[0], a[1] - p[1]],
        dc = [c[0] - p[0], c[1] - p[1]];
      const la = Math.hypot(...da) || 1e-6,
        lc = Math.hypot(...dc) || 1e-6;
      da = [da[0] / la, da[1] / la];
      dc = [dc[0] / lc, dc[1] / lc];
      const f = clamp(p[2] ?? 0.02, 2e-4, Math.min(la, lc) * 0.48);
      if (n === 0) {
        out.push([p[0], p[1]]);
        continue;
      }
      for (let k = 0; k <= n; k++) {
        const t = k / n,
          s = 1 - t;
        out.push([p[0] + (s * s * da[0] + t * t * dc[0]) * f, p[1] + (s * s * da[1] + t * t * dc[1]) * f]);
      }
    }
    return out;
  };
  //
  const loftX = (S, f, o = {}) =>
    b.loft(
      S.map((x) => f(x).map(([u, v]) => [x, v, u])),
      { crease: 0.6, ...o },
    );
  //
  const sx = P.length / 1.8,
    sz = P.beam / 0.84,
    G = -P.clearance,
    H = P.height;
  const X = (x) => x * sx,
    Z = (z) => z * sz;
  const D0 = -0.2,
    D1 = -0.16; //
  const W = (x, y, z) => [X(x), y, Z(z)];
  const plan = (pts) => pts.map(([x, z, r = 0.02]) => [X(x), Z(z), r]);
  //
  const prism = (K, layers, n = pick(2, 1, 0), o = {}) => {
    //
    const KK = C.area2(K) < 0 ? K.slice().reverse() : K;
    const ring = (d) => {
      const base = d
        ? C.offset2(
            KK.map((k) => k.slice(0, 2)),
            -d,
          )
        : KK;
      return poly(
        base.map((k, i) => [k[0], k[1], Math.max(0.002, (KK[i][2] ?? 0.01) - Math.max(0, d))]),
        n,
      );
    };
    return b.loft(
      layers.map(([y, d = 0]) => ring(d).map(([x, z]) => [x, y, z])),
      { crease: 0.5, ...o },
    );
  };
  const octo = (cx, cz, hx, hz, c, r = 0.015) => [
    [cx + hx, cz - hz + c, r],
    [cx + hx, cz + hz - c, r],
    [cx + hx - c, cz + hz, r],
    [cx - hx + c, cz + hz, r],
    [cx - hx, cz + hz - c, r],
    [cx - hx, cz - hz + c, r],
    [cx - hx + c, cz - hz, r],
    [cx + hx - c, cz - hz, r],
  ];
  //
  const enclosure = (K, y0, h, name, k = 'white', s = 1) => {
    const e = Math.min(0.006, h * 0.1),
      q = h * 0.78;
    const L = L0
      ? [
          [-0.004, 0],
          [q, 0],
          [q + 0.002, 0.004],
          [q + 0.006, 0.004],
          [q + 0.008, 0],
          [h - e, 0],
          [h, e],
        ]
      : L1
        ? [
            [0, 0],
            [h - e, 0],
            [h, e],
          ]
        : [
            [0, 0],
            [h, 0],
          ];
    use(k, name, () =>
      prism(
        K,
        L.map(([y, d]) => [y0 + s * y, d]),
        pick(1, 0, 0),
        { crease: 0.3 },
      ),
    );
    if (L0)
      use('carbon', name + '-seam', () =>
        prism(
          K,
          [
            [y0 + s * (q + 0.001), 0.003],
            [y0 + s * (q + 0.007), 0.003],
          ],
          0,
          { crease: 0.3 },
        ),
      );
    if (lod === 1)
      use('carbon', name + '-seam', () =>
        prism(
          K,
          [
            [y0 + s * (q + 0.001), -0.002],
            [y0 + s * (q + 0.007), -0.002],
          ],
          0,
          { crease: 0.3 },
        ),
      );
  };
  //
  const module_ = (K, y0, h, name, k = 'cloth', e = 0.02, s = 1) =>
    use(
      k,
      name,
      () => {
        const q = Math.min(e, h * 0.3);
        prism(
          K,
          pick(
            [
              [-0.004, 0.004],
              [0.004, 0],
              [h - q, 0],
              [h - q * 0.3, q * 0.4],
              [h, q * 1.1],
              [h + 0.004, q * 2.2],
            ],
            [
              [0, 0],
              [h - q, 0],
              [h, q],
            ],
            [
              [0, 0],
              [h, 0],
            ],
          ).map(([y, d]) => [y0 + s * y, d]),
          pick(2, 1, 0),
          { crease: 0.8 },
        );
      },
      { age: age0 + (rnd() - 0.5) * 0.1 },
    );
  const band = (K, y, w = 0.02, k = 'carbon', name = 'blanket-strap') => {
    if (L1)
      use(k, name, () =>
        prism(
          K,
          [
            [y - w / 2, -0.004],
            [y + w / 2, -0.004],
          ],
          pick(2, 1, 0),
        ),
      );
  };
  const strut = (a, c, r = 0.01, k = 'mach', name = 'strut', n = 8) => {
    if (lod === 2 && r < 0.008) return;
    use(
      k,
      name,
      () =>
        b.along(a, c, (L) => {
          if (L0) {
            rev(
              [
                [r * 0.8, 0],
                [r, Math.min(0.02, L * 0.1)],
                [r, L - Math.min(0.02, L * 0.1)],
                [r * 0.8, L],
              ],
              n,
            );
            return;
          }
          //
          const m = lod === 1 ? 4 : 3,
            rr = r * (lod === 1 ? 1.15 : 1.5),
            ring = (y) => C.circle(rr, m).map(([u, v]) => [u, y, v]);
          b.loft([ring(0), ring(L)], { crease: 0.3 });
        }),
      { keep: true },
    );
  };
  const beamX = (a, c, w0, h0, w1 = w0, h1 = h0, up = [0, 1, 0]) =>
    b.sweep(
      [a, c],
      (t) => {
        const w = mix(w0, w1, t) / 2,
          h = mix(h0, h1, t) / 2,
          k = Math.min(w, h) * 0.35;
        return L1
          ? [
              [w, -h + k],
              [w, h - k],
              [w - k, h],
              [-w + k, h],
              [-w, h - k],
              [-w, -h + k],
              [-w + k, -h],
              [w - k, -h],
            ]
          : [
              [w, -h],
              [w, h],
              [-w, h],
              [-w, -h],
            ];
      },
      { up, crease: 0.4 },
    );
  const hullOf = (K, y0, y1) =>
    b.colHull(
      K.flatMap(([x, z]) => [
        [x, y0, z],
        [x, y1, z],
      ]),
    );
  //
  const screws = (a, c, n, m, r = 0.005) => {
    if (L0)
      use('steel', 'bolts', () => {
        for (let i = 0; i < m; i++)
          b.on(mix(a, c, m > 1 ? i / (m - 1) : 0.5), n, () =>
            rev(
              [
                [r, -0.002],
                [r, r * 0.5],
                [0, r * 0.8],
              ],
              6,
              { crease: 0.3 },
            ),
          );
      });
  };
  //
  const deck = plan(
    [
      [-0.44, -0.2],
      [-0.26, -0.42],
      [0.3, -0.42],
      [0.62, -0.2],
      [0.74, 0.06],
      [0.66, 0.34],
      [0.42, 0.42],
      [-0.2, 0.4],
      [-0.44, 0.22],
    ].map(([x, z]) => [x, z, 0.012]),
  );
  use(
    'bare',
    'deck',
    () =>
      prism(
        deck,
        L1
          ? [
              [D0, 0.004],
              [D0 + 0.004, 0],
              [D1 - 0.004, 0],
              [D1, 0.004],
            ]
          : [
              [D0, 0],
              [D1, 0],
            ],
        pick(2, 1, 0),
      ),
    { contact: 0.15 },
  );
  if (L1)
    use('carbon', 'deck-core', () =>
      prism(
        deck,
        [
          [D0 + 0.012, -0.0015],
          [D1 - 0.012, -0.0015],
        ],
        pick(2, 1, 0),
      ),
    );
  hullOf(deck, D0, D1);
  //
  //
  const px = (t) => X(mix(-0.38, 0.5, t)),
    ph = keys(
      [
        [0, 0.8],
        [0.14, 1],
        [0.64, 1],
        [1, 0.62],
      ],
      'linear',
    ),
    pw = keys(
      [
        [0, 0.17],
        [0.14, 0.21],
        [0.64, 0.2],
        [1, 0.14],
      ],
      'linear',
    ),
    pz = -0.17;
  const psec = (t, g = 0) => {
    const w = Z(pw(t)) + g,
      h = H * ph(t) + g,
      c = Z(pz),
      y = D1 - 0.004,
      k = 0.045;
    return poly(
      [
        [c + w, y, 0.003],
        [c + w, y + h - k, 0.004],
        [c + w - k, y + h, 0.004],
        [c - w + k * 1.8, y + h, 0.004],
        [c - w, y + h - k * 1.8, 0.004],
        [c - w, y, 0.003],
      ],
      L0 ? 1 : 0,
    );
  };
  const topP = D1 + H - 0.004,
    pt = (x) => (x - px(0)) / (px(1) - px(0));
  const stX = (S) =>
    b.loft(
      S.map(([x, g = 0]) => psec(pt(x), g).map(([u, v]) => [x, v, u])),
      { crease: 0.3 },
    );
  //
  const cuts = [0, 0.14, 0.64, 1].map(px),
    nc = cuts.length - 1;
  if (L0) {
    use('carbon', 'power-source-core', () =>
      stX([
        [cuts[0] + 0.01, -0.005],
        [cuts[1], -0.005],
        [cuts[2], -0.005],
        [cuts[3] - 0.01, -0.005],
      ]),
    );
    use('white', 'power-source', () => {
      for (let i = 0; i < nc; i++) {
        const a = cuts[i] + (i ? 0.0025 : 0),
          c = cuts[i + 1] - (i < nc - 1 ? 0.0025 : 0),
          ea = i ? 0.0025 : 0.006,
          ec = i < nc - 1 ? 0.0025 : 0.006;
        stX([
          [a, -ea],
          [a + ea, 0],
          [c - ec, 0],
          [c, -ec],
        ]);
      }
    });
  } else {
    use('white', 'power-source', () => stX(cuts.map((x) => [x])));
    if (L1)
      use('carbon', 'panel-seam', () => {
        for (const x of cuts.slice(1, nc))
          stX([
            [x - 0.003, 0.0015],
            [x + 0.003, 0.0015],
          ]);
      });
  }
  //
  if (L1)
    use('mach', 'power-source-flange', () => {
      const F = (x, g) => {
        const w = Z(pw(pt(x))) + g,
          c = Z(pz);
        return [
          [x, D1 - 0.004, c + w],
          [x, D1 + 0.008, c + w - 0.003],
          [x, D1 + 0.008, c - w + 0.003],
          [x, D1 - 0.004, c - w],
        ];
      };
      b.loft(
        [
          [cuts[0] - 0.008, 0.008],
          [cuts[1], 0.01],
          [cuts[2], 0.01],
          [cuts[3] + 0.006, 0.008],
        ].map(([x, g]) => F(x, g)),
        { crease: 0.3 },
      );
    });
  if (L0)
    for (const x of cuts.slice(1, nc))
      for (const o of [-0.016, 0.016])
        for (const s of [1, -1]) {
          const at = (xx, f) => {
            const t = pt(xx),
              top = D1 + H * ph(t) - 0.004 - 0.045 * (s > 0 ? 1 : 1.8) - 0.014;
            return [xx, mix(D1 + 0.03, top, f), Z(pz) + s * Z(pw(t))];
          };
          const slope = (at(x + o + 0.01, 0)[2] - at(x + o - 0.01, 0)[2]) / 0.02;
          screws(at(x + o, 0), at(x + o, 1), norm([-slope * s, 0, s]), 3, 0.0045);
        }
  b.colHull(
    [0, 0.14, 0.64, 1].flatMap((t) =>
      psec(t)
        .filter((_, i) => !L0 || i % 2 === 0)
        .map(([u, v]) => [px(t), v, u]),
    ),
  );
  //
  {
    const cx = px(0.39),
      cz = Z(pz) + 0.015,
      hx = X(0.2),
      hz = Z(0.12),
      y = topP + 0.03;
    use('rad', 'radiator', () =>
      prism(
        octo(cx, cz, hx, hz, 0.05, 0.008),
        [
          [y, 0],
          [y + 0.012, 0],
          [y + 0.014, L0 ? 0.003 : 0],
        ].slice(0, L0 ? 3 : 2),
        pick(2, 1, 0),
      ),
    );
    if (L1) {
      use('mach', 'radiator-studs', () => {
        for (const [i, j] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ])
          b.at([cx + i * (hx - 0.05), topP, cz + j * (hz - 0.05)], () =>
            rev(
              [
                [0.01, 0],
                [0.01, 0.032],
              ],
              8,
            ),
          );
      });
      use('bare', 'radiator-tubes', () => {
        const m = pick(7, 4, 0);
        for (let i = 0; i < m; i++) {
          const z = cz + mix(-hz + 0.035, hz - 0.035, i / (m - 1));
          beamX([cx - hx + 0.04, y + 0.017, z], [cx + hx - 0.04, y + 0.017, z], 0.008, 0.007);
        }
        beamX([cx - hx + 0.04, y + 0.02, cz - hz + 0.03], [cx - hx + 0.04, y + 0.02, cz + hz - 0.03], 0.016, 0.014);
      });
    }
    b.zone('heat', [cx, y, cz], 0.3, 0.15);
    b.colBox([cx, y - 0.005, cz], [hx * 1.9, 0.04, hz * 1.9]);
  }
  //
  const av1 = plan(
    [
      [-0.38, 0.1],
      [-0.1, 0.1],
      [-0.1, 0.34],
      [-0.2, 0.34],
      [-0.38, 0.2],
    ].map(([x, z]) => [x, z, 0.008]),
  );
  const avH = 0.13 + (H - 0.26) * 0.4;
  module_(av1, D1, avH, 'avionics', 'cloth', 0.016);
  band(av1, D1 + avH * 0.5, 0.014);
  hullOf(av1, D1, D1 + avH);
  //
  if (L0)
    use('mach', 'connectors', () => {
      for (const [z, r] of [
        [0.17, 0.014],
        [0.22, 0.011],
        [0.28, 0.017],
      ])
        b.on(W(-0.1, D1 + 0.032, z), [1, 0, 0], () =>
          rev(
            [
              [r * 1.3, -0.004],
              [r * 1.3, 0.004],
              [r, 0.006],
              [r, 0.022],
              [r * 0.7, 0.022],
              [r * 0.7, 0.012],
            ],
            10,
          ),
        );
    });
  //
  //
  const Rs = Math.min(P.spool, Z(0.175), X(0.172)),
    spC = [X(0.35), D1 + 0.012, Z(0.4) - Rs - 0.015];
  b.at(spC, () =>
    use('mach', 'spool-cradle', () =>
      rev(
        [
          [Rs * 0.75, -0.015],
          [Rs * 0.75, -0.006],
          [Rs * 0.3, 0],
        ],
        pick(32, 16, 8),
      ),
    ),
  );
  b.joint('spool', spC, [0, 1, 0], { limits: [-1e6, 1e6] }, () => {
    b.at(spC, () => {
      const n = pick(40, 18, 8),
        rw = Rs * 0.82,
        y0 = 0.018,
        y1 = 0.1;
      use(
        'bare',
        'wire-pack',
        () => {
          const pr = [];
          if (L0)
            for (let i = 0; i <= 10; i++) pr.push([rw + (i % 2 ? 0.0015 : 0), mix(y0 - 0.001, y1 - 0.002, i / 10)]);
          else pr.push([rw, y0 - 0.001], [rw, y1 + 0.001]);
          rev(pr, n);
        },
        { tint: [1, 0.86, 0.72], contact: 0.1 },
      );
      use('carbon', 'spool-flange', () => {
        if (L1)
          rev(
            [
              [Rs, 0.01],
              [Rs, y0],
            ],
            n,
          );
        if (!L1) {
          rev(
            [
              [Rs, y1 - 0.002],
              [Rs, y1 + 0.01],
            ],
            n,
          );
          return;
        }
        rev(
          [
            [Rs * 0.88, y1],
            [Rs, y1],
            [Rs, y1 + 0.008],
            [Rs * 0.88, y1 + 0.008],
          ],
          n,
          { loop: true },
        );
        rev(
          [
            [Rs * 0.3, y1 - 0.01],
            [Rs * 0.3, y1 + 0.01],
          ],
          pick(20, 10, 6),
        );
        b.radial(
          L0 ? 6 : 3,
          () => {
            const q = (r, w, a) => {
              const c = Math.cos(a),
                s = Math.sin(a),
                P2 = (u, y) => [c * r - s * u, y, s * r + c * u];
              return [P2(-w, y1), P2(w, y1), P2(w, y1 + 0.007), P2(-w, y1 + 0.007)];
            };
            b.loft([q(Rs * 0.25, 0.013, 0), q(Rs * 0.6, 0.009, 0.12), q(Rs * 0.92, 0.01, 0.2)], { crease: 0.5 });
          },
          0.3,
        );
      });
      use('mach', 'spool-hub', () =>
        rev(
          [
            [0.026, y1 + 0.008],
            [0.024, y1 + 0.03],
            [0.016, y1 + 0.034],
          ],
          pick(16, 8, 6),
        ),
      );
      if (L1)
        use('safety', 'spool-latch', () => b.box([0.0, y1 + 0.026, 0], [0.08, 0.012, 0.016], 0.003, { nb: 1 }), {
          contact: 1,
        });
    });
    b.zone('handling', add(spC, [0, 0.12, 0]), Rs * 1.3, 0.8);
    b.colHull(C.circle(Rs, 8).flatMap(([x, z]) => [add(spC, [x, 0.01, z]), add(spC, [x, 0.11, z])]));
  });
  b.body('spool', { mass: Math.round(16 * (Rs / 0.16) ** 2), material: 'steel' });
  //
  {
    const pu = W(0.56, D1, -0.13);
    b.at(pu, () =>
      use('bare', 'pump', () =>
        rev(
          L1
            ? [
                [0.05, -0.004],
                [0.05, 0.01],
                [0.04, 0.014],
                [0.04, 0.07],
                [0.03, 0.085],
              ]
            : [
                [0.045, 0],
                [0.04, 0.08],
              ],
          pick(20, 10, 6),
        ),
      ),
    );
    if (L1)
      use('bare', 'coolant-line', () =>
        tube(
          [
            add(pu, [0, 0.08, 0]),
            add(pu, [-0.02, 0.12, -0.01]),
            [px(0.93), D1 + H * ph(0.93) + 0.03, Z(-0.15)],
            [px(0.9), D1 + H * ph(0.9) - 0.01, Z(-0.15)],
          ],
          0.01,
        ),
      );
    b.colCapsule(add(pu, [0, 0.04, 0]), add(pu, [0, 0.05, 0]), 0.045);
  }
  //
  const bat = plan([
    [-0.04, -0.3, 0.01],
    [0.26, -0.3, 0.01],
    [0.44, -0.17, 0.01],
    [0.44, 0.02, 0.01],
    [0.2, 0.2, 0.01],
    [-0.04, 0.2, 0.01],
    [-0.11, 0.13, 0.01],
    [-0.11, -0.23, 0.01],
  ]);
  const batD = D0 - H * 0.72;
  enclosure(bat, D0, H * 0.72, 'battery', 'white', -1);
  if (L0)
    for (let i = 0; i < bat.length; i++) {
      const a = bat[i],
        c = bat[(i + 1) % bat.length],
        y = batD + H * 0.72 * 0.22 + 0.02,
        A = [a[0], y, a[1]],
        Bq = [c[0], y, c[1]],
        L = dist(A, Bq);
      if (L > 0.12)
        screws(
          mix(A, Bq, 0.15),
          mix(A, Bq, 0.85),
          norm(
            C.area2(bat.map((k) => k.slice(0, 2))) > 0
              ? [Bq[2] - A[2], 0, A[0] - Bq[0]]
              : [A[2] - Bq[2], 0, Bq[0] - A[0]],
          ),
          Math.max(2, Math.round(L / 0.14)),
          0.0045,
        );
    }
  hullOf(bat, batD, D0);
  //
  if (L1)
    use('mach', 'battery-frame', () => {
      for (const x of [0.02, 0.22]) beamX(W(x, batD - 0.008, -0.24), W(x, batD - 0.008, 0.14), 0.03, 0.014);
    });
  //
  {
    const du = plan([
        [0.3, 0.22, 0.01],
        [0.5, 0.08, 0.01],
        [0.64, 0.1, 0.01],
        [0.6, 0.3, 0.01],
        [0.42, 0.37, 0.01],
        [0.3, 0.36, 0.01],
      ]),
      y0 = D0 - 0.08;
    use('mach', 'drive-unit', () =>
      prism(
        du,
        L0
          ? [
              [y0, 0.006],
              [y0 + 0.006, 0],
              [D0, 0],
            ]
          : [
              [y0, 0],
              [D0, 0],
            ],
        pick(2, 1, 0),
      ),
    );
    if (L0)
      use('carbon', 'drive-unit-ribs', () => {
        for (let i = 0; i < 6; i++) {
          const z = mix(0.25, 0.34, i / 5);
          beamX(W(0.33, y0 - 0.006, z), W(mix(0.56, 0.44, i / 5), y0 - 0.006, z), 0.006, 0.014);
        }
      });
    hullOf(du, y0, D0);
  }
  //
  if (L1)
    use('mach', 'deck-stiffener', () => {
      beamX(W(-0.14, D0 - 0.012, -0.26), W(-0.14, D0 - 0.012, 0.36), 0.02, 0.026);
      beamX(W(-0.14, D0 - 0.012, 0.3), W(0.28, D0 - 0.012, 0.3), 0.02, 0.026);
    });
  //
  //
  const tr = P.tank,
    fx0 = X(-0.44),
    fz = Z(0.0),
    fy = D0 + 0.02;
  const bar = (a, c, r, k = 'carbon', name = 'truss') => strut(a, c, r, k, name, pick(8, 6, 6));
  const ringN = pick(36, 14, 8),
    ball = (r) => {
      const m = pick(16, 6, 4),
        o = [];
      for (let i = 0; i <= m; i++) {
        const a = -Math.PI / 2 + (Math.PI * i) / m;
        o.push([i % m ? r * Math.cos(a) : 0, r * Math.sin(a)]);
      }
      return o;
    };
  const pole = tr + 0.035,
    ax1 = fx0 - tr - 0.045,
    lat = tr + 0.05,
    ax2 = ax1 - Math.sqrt((2 * tr + 0.05) ** 2 - lat * lat),
    fx1 = ax2 - tr - 0.06,
    ky = pole;
  //
  const K = (x, s) => [x, fy + s * ky, fz];
  const posts = [fx0, mix(ax1, ax2, 0.5), fx1];
  for (const s of [1, -1]) bar(K(fx0, s), K(fx1, s), 0.012, 'carbon', 'keel-chord');
  for (const x of posts) bar(K(x, 1), K(x, -1), 0.01, 'mach', 'keel-post');
  if (L1) {
    bar(K(posts[0], 1), K(posts[1], -1), 0.007, 'mach', 'keel-diagonal');
  }
  for (const s of [1, -1])
    for (const q of L1 ? [1, -1] : [s])
      bar(K(fx0, s), [fx0 + 0.06, D0 + 0.02, fz + q * Z(0.16)], 0.011, 'mach', 'keel-brace');
  b.colBox([(fx0 + fx1) / 2, fy, fz], [fx0 - fx1, ky * 2, 0.03]);
  const tankAt = (c, d, k) => {
    b.on(c, d, () => {
      use(k, 'gas-tank', () => rev(ball(tr), ringN, { crease: 1.4 }));
      if (L0)
        use(k === 'carbon' ? 'mach' : 'carbon', 'tank-girth', () =>
          rev(
            [
              [tr - 0.004, -0.01],
              [tr + 0.006, -0.007],
              [tr + 0.006, 0.007],
              [tr - 0.004, 0.01],
            ],
            ringN,
            { loop: true },
          ),
        );
      if (L1)
        for (const e of [1, -1])
          b.with(() => {
            if (e < 0) b.turn([1, 0, 0], Math.PI);
            use('bare', 'tank-mount', () =>
              rev(
                L1
                  ? [
                      [0.032, tr - 0.012],
                      [0.022, tr + 0.004],
                      [0.011, tr + 0.012],
                      [0.011, pole + 0.008],
                    ]
                  : [
                      [0.012, 0],
                      [0.012, pole],
                    ],
                pick(10, 6, 6),
              ),
            );
          });
    });
    b.colSphere(c, tr);
    return [madd(c, d, pole), madd(c, d, -pole)];
  };
  for (const q of [1, -1]) {
    const [up, dn] = tankAt([ax1, fy, fz + q * lat], [0, 1, 0], q > 0 ? 'silver' : 'carbon');
    for (const [p, s] of [
      [up, 1],
      [dn, -1],
    ]) {
      bar(K(posts[0], s), p, 0.008, 'mach', 'tank-strut');
      if (L1) bar(K(posts[1], s), p, 0.008, 'mach', 'tank-strut');
      if (L1) bar([fx0 + 0.02, D0 + 0.02, fz + q * Z(0.17)], p, 0.007, 'mach', 'tank-strut');
    }
  }
  //
  tankAt([ax2, fy, fz], [0, 1, 0], 'carbon');
  //
  //
  //
  const arc = (cx, cy, r, a0, a1, n) => {
    const o = [];
    for (let i = 0; i <= n; i++) {
      const a = mix(a0, a1, i / n);
      o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return o;
  };
  //
  const housing = (r, y0, y1, name = 'actuator') => {
    const n = pick(r > 0.04 ? 32 : 24, 10, 6),
      L = y1 - y0;
    if (!L1) {
      use(
        'mach',
        name,
        () =>
          rev(
            [
              [r, y0],
              [r, y1],
            ],
            6,
          ),
        { keep: true },
      );
      return;
    }
    use('mach', name, () =>
      rev(
        L0
          ? [
              [r * 0.8, y0],
              [r * 0.96, y0 + 0.004],
              [r, y0 + L * 0.14],
              [r, y1 - 0.016],
              [r * 1.06, y1 - 0.014],
              [r * 1.06, y1 - 0.004],
              [r * 0.95, y1],
            ]
          : [
              [r * 0.95, y0],
              [r, y1],
            ],
        n,
      ),
    );
    use('carbon', name + '-sleeve', () =>
      L0
        ? rev(
            [
              [r, y0 + L * 0.25],
              [r + 0.0025, y0 + L * 0.27],
              [r + 0.0025, y0 + L * 0.68],
              [r, y0 + L * 0.7],
            ],
            n,
            { loop: true },
          )
        : rev(
            [
              [r, y0 + L * 0.25],
              [r + 0.003, y0 + L * 0.47],
              [r, y0 + L * 0.7],
            ],
            n,
            { loop: true },
          ),
    );
    if (L0)
      use('bare', 'encoder-cap', () =>
        rev(
          [
            [0, y0 - 0.008],
            [r * 0.5, y0 - 0.008],
            [r * 0.58, y0 + 0.002],
          ],
          16,
        ),
      );
  };
  //
  const hub = (r, h, reach, rh, name = 'output-hub') => {
    const na = pick(16, 6, 3),
      ta = Math.atan2(rh, reach) + Math.acos(clamp(r / Math.hypot(reach, rh), -1, 0.8));
    use(
      'mach',
      name,
      () =>
        plate(
          L1
            ? [[reach, rh], ...arc(0, 0, r, ta, TAU - ta, na), [reach, -rh]]
            : [
                [reach, -rh],
                [reach, rh],
                [-r * 0.8, r * 0.6],
                [-r * 0.8, -r * 0.6],
              ],
          -h,
          h,
          0.003,
        ),
      { keep: true },
    );
    if (L0) onZ(0, 0, 1, () => bolts(6, r * 0.62, h, r * 0.09));
  };
  //
  const boom = (xa, xb, r0, r1, o = {}) => {
    const f = Math.min(0.05, (xb - xa) * 0.25),
      n = pick(20, 8, 6);
    b.with(() => {
      b.frame([xa, 0, 0], [1, 0, 0], [0, 0, 1]);
      const L = xb - xa;
      use(
        o.skin ?? 'carbon',
        o.name ?? 'boom',
        () =>
          rev(
            L0
              ? [
                  [r0, f * 0.8],
                  [r0, L * 0.3],
                  [r1, L * 0.7],
                  [r1, L - f * 0.8],
                ]
              : [
                  [r0, 0],
                  [r1, L],
                ],
            n,
            { crease: 0.5 },
          ),
        { keep: true },
      );
      if (!o.bare)
        use(o.cover ?? 'white', o.cover ? 'boom-blanket' : 'boom-cover', () => {
          const a = f + 0.03,
            c = L - f - 0.05;
          if (c - a > 0.08)
            rev(
              L0
                ? [
                    [r0, a],
                    [r0 + 0.006, a + 0.006],
                    [r1 + 0.006, c - 0.006],
                    [r1, c],
                  ]
                : [
                    [r0 + 0.006, a],
                    [r1 + 0.006, c],
                  ],
              n,
              { crease: 0.6 },
            );
        });
      if (L1)
        use('mach', 'ferrule', () => {
          const one = (r) =>
            rev(
              L0
                ? [
                    [r * 1.35, 0],
                    [r * 1.35, 0.012],
                    [r * 1.12, 0.018],
                    [r * 1.12, f],
                    [r, f + 0.008],
                  ]
                : [
                    [r * 1.2, 0],
                    [r * 1.1, f],
                  ],
              n,
            );
          one(r0);
          b.move(0, L, 0);
          b.turn([1, 0, 0], Math.PI);
          one(r1);
        });
    });
    if (L0 && o.cable) {
      const pts = [0, 0.15, 0.5, 0.85, 1].map((t) => {
        const x = mix(xa + 0.02, xb - 0.02, t),
          r = mix(r0, r1, t) + (o.bare ? 0 : 0.006);
        return [x, r + (t % 1 ? 0.006 : -0.008), 0.004];
      });
      use('black', 'harness', () => tube(pts, 0.005, { k: 2, n: 6 }));
      use('mach', 'harness-clip', () => {
        for (const i of [1, 3])
          b.on(pts[i], [1, 0, 0], () =>
            rev(
              [
                [0.0075, -0.004],
                [0.0075, 0.004],
              ],
              8,
            ),
          );
      });
    }
    b.colCapsule([xa, 0, 0], [xb, 0, 0], Math.max(r0, r1) + 0.005);
  };
  //
  const link = (A, B, ax, r0, r1, h, rr, o = {}) =>
    inF(A, sub(B, A), ax, () => {
      const L = dist(A, B),
        k0 = r0 + Math.min(0.07, L * 0.15),
        k1 = r1 + Math.min(0.07, L * 0.15);
      hub(r0 * 0.92, h, k0, rr[0] * 1.05);
      boom(k0 - 0.004, L - k1 + 0.004, rr[0], rr[1], o);
      b.at([L, 0, 0], () => {
        b.turn([0, 0, 1], Math.PI);
        hub(r1 * 0.98, h, k1, rr[1] * 1.05, 'mount-lug');
      });
    });
  //
  const G_ = 0.004,
    advance = (s, t) => s.h + s.hl + G_ + t.h;
  const solve2 = (A, B, la, lb, ax, hint) => {
    const d = sub(B, A),
      D = len(d),
      u = mul(d, 1 / D),
      a = (la * la - lb * lb + D * D) / (2 * D),
      h = Math.sqrt(Math.max(1e-6, la * la - a * a));
    let nn = norm(cross(ax, u));
    if (dot(nn, hint) < 0) nn = mul(nn, -1);
    return madd(madd(A, u, a), nn, h);
  };
  const outHub = (r, z, x = 0) => {
    if (L1)
      use('bare', 'bearing', () =>
        onZ(x, 0, 1, () =>
          rev(
            [
              [r * 0.78, z - 0.003],
              [r * 0.78, z + G_ - 0.001],
            ],
            pick(20, 8, 6),
          ),
        ),
      );
  };
  //
  const distal = (x, r, h, hl) => {
    onZ(x, 0, 1, () => housing(r, -h - 0.01, h + hl));
    outHub(r, h + hl, x);
  };
  //
  const slew = [X(0.14), D1 + 0.02, Z(0.4) + 0.105];
  const armDir = norm([0.94, 0, 0.34]),
    armAx = norm(cross(armDir, [0, 1, 0]));
  const sh0 = add(madd(slew, armDir, 0.02), [0, 0.1, 0]);
  const S1 = { r: 0.048, h: 0.018, hl: 0.048 },
    S2 = { r: 0.04, h: 0.015 },
    S3 = { r: 0.03, h: 0.011 },
    S2b = { h: 0.013, hl: 0.042 };
  const o1 = S1.h,
    o2 = o1 + advance(S1, S2),
    o3 = o2 + advance(S2b, S3);
  const tilt = -0.2,
    tAx = norm(add(mul(armDir, Math.sin(tilt)), [0, Math.cos(tilt), 0])),
    tDown = mul(tAx, -1),
    tFwd = cross(tAx, armAx),
    tLen = 0.34;
  const weld = madd(add(madd(sh0, armAx, o3), [0, G - sh0[1], 0]), armDir, P.reach);
  const flat = (p) => madd(p, armAx, -dot(sub(p, sh0), armAx)),
    OP = (p, o) => madd(p, armAx, o);
  const wr = flat(madd(weld, tAx, tLen)),
    span = dist(sh0, wr);
  const la = span * 0.78,
    lb = span * 0.7,
    el = solve2(sh0, wr, la, lb, armAx, [0, 1, 0]);
  //
  use('mach', 'arm-bracket', () => {
    const r0 = [slew[0], D0 + 0.02, Z(0.4) - 0.08];
    b.sweep(
      [r0, [slew[0], D0 + 0.025, slew[2]]],
      (t) => {
        const w = mix(0.1, 0.05, t),
          h0 = mix(-0.06, -0.03, t),
          h1 = 0.03;
        return [
          [w, h0],
          [w, h1],
          [-w, h1],
          [-w, h0],
        ];
      },
      { up: [0, 1, 0], crease: 0.4 },
    );
  });
  b.at(slew, () => housing(0.06, -0.07, 0, 'slew-drive'));
  b.colSphere(add(slew, [0, -0.03, 0]), 0.06);
  const limA = {
    'arm-slew': [-0.6, 1.1],
    shoulder: [-0.6, 1.3],
    elbow: [-1.2, 1.6],
    'forearm-roll': [-2.8, 2.8],
    wrist: [-1.9, 1.9],
    'torch-roll': [-3.1, 3.1],
  };
  //
  const J = (name, p, ax, lim, f) => b.joint(name, p, ax, { limits: lim }, f);
  J('arm-slew', slew, [0, -1, 0], limA['arm-slew'], () => {
    b.at(slew, () =>
      use('bare', 'slew-table', () =>
        rev(
          [
            [0.05, 0.003],
            [0.058, 0.01],
            [0.058, 0.022],
            [0.05, 0.028],
          ],
          pick(28, 12, 6),
        ),
      ),
    );
    inF(sh0, norm(add([0, -1, 0], mul(armDir, -0.2))), armAx, () => {
      //
      use('mach', 'shoulder-yoke', () =>
        plate(
          fil(
            [
              [-0.0, -0.045],
              [0.085, -0.04],
              [0.085, 0.04],
              [0, 0.045],
              [-0.05, 0.0],
            ],
            0.03,
          ),
          -0.075,
          -0.045,
          0.004,
        ),
      );
      onZ(0, 0, 1, () => housing(S1.r * 1.05, -0.09, -G_));
      outHub(S1.r, -G_);
    });
    b.colSphere(OP(sh0, -0.045), 0.055);
    J('shoulder', sh0, armAx, limA.shoulder, () => {
      link(OP(sh0, o1), OP(el, o1), armAx, S1.r, S2.r, S1.h, [0.029, 0.025], { cable: true, name: 'upper-boom' });
      inF(OP(el, o1), armDir, armAx, () => distal(0, S2.r, S1.h, S1.hl));
      const fd = norm(sub(wr, el)),
        split = madd(OP(el, o2), fd, 0.16);
      J('elbow', OP(el, o2 - S2.h), armAx, limA.elbow, () => {
        inF(OP(el, o2), fd, armAx, () => hub(S2.r * 0.92, S2.h, 0.08, 0.024));
        b.on(OP(el, o2), fd, () => housing(0.029, 0.07, 0.16 - G_, 'roll-drive'), armAx);
        b.colSphere(madd(OP(el, o2), fd, 0.1), 0.035);
        J('forearm-roll', split, fd, limA['forearm-roll'], () => {
          b.on(
            split,
            fd,
            () =>
              use('bare', 'roll-flange', () =>
                rev(
                  [
                    [0.023, 0],
                    [0.029, 0.006],
                    [0.029, 0.014],
                    [0.024, 0.03],
                  ],
                  pick(20, 10, 6),
                ),
              ),
            armAx,
          );
          const E = OP(wr, o2),
            L = dist(split, E);
          inF(split, fd, armAx, () => {
            boom(0.026, L - 0.085, 0.022, 0.018, { cable: true, name: 'fore-boom', cover: 'cloth' });
            b.at([L, 0, 0], () => {
              b.turn([0, 0, 1], Math.PI);
              hub(S3.r, S2b.h, 0.09, 0.018, 'mount-lug');
            });
            distal(L, S3.r, S2b.h, S2b.hl);
          });
          J('wrist', OP(wr, o3 - S3.h), armAx, limA.wrist, () => {
            const Wp = OP(wr, o3),
              fl = madd(Wp, tDown, 0.12);
            inF(Wp, tDown, armAx, () => hub(S3.r * 0.92, S3.h, 0.066, 0.014));
            b.on(Wp, tDown, () => housing(0.022, 0.06, 0.12 - G_, 'tool-drive'), armAx);
            b.colCapsule(Wp, madd(Wp, tDown, 0.09), 0.028);
            J('torch-roll', fl, tDown, limA['torch-roll'], () => {
              const Lt = tLen - 0.12;
              b.on(
                fl,
                tDown,
                () => {
                  use('bare', 'tool-flange', () =>
                    rev(
                      [
                        [0.018, 0],
                        [0.025, 0.008],
                        [0.025, 0.026],
                        [0.017, 0.034],
                      ],
                      pick(20, 10, 6),
                    ),
                  );
                  if (L0)
                    use('safety', 'breakaway-ring', () =>
                      rev(
                        [
                          [0.025, 0.013],
                          [0.0265, 0.014],
                          [0.0265, 0.02],
                          [0.025, 0.021],
                        ],
                        20,
                        { loop: true },
                      ),
                    );
                  use(
                    'carbon',
                    'torch-body',
                    () =>
                      rev(
                        [
                          [0.017, 0.032],
                          [0.018, 0.045],
                          [0.017, Lt - 0.09],
                          [0.015, Lt - 0.08],
                        ],
                        pick(16, 8, 6),
                      ),
                    { keep: true },
                  );
                  use(
                    'alloy',
                    'torch-nozzle',
                    () =>
                      rev(
                        L1
                          ? [
                              [0.017, Lt - 0.09],
                              [0.02, Lt - 0.085],
                              [0.02, Lt - 0.07],
                              [0.016, Lt - 0.065],
                              [0.01, Lt - 0.018],
                              [0.008, Lt - 0.018],
                              [0.006, Lt - 0.03],
                              [0, Lt - 0.03],
                            ]
                          : [
                              [0.02, Lt - 0.09],
                              [0.01, Lt - 0.018],
                            ],
                        pick(16, 8, 6),
                      ),
                    { keep: true },
                  );
                  //
                  if (L1)
                    use(
                      'bare',
                      'torch-wire',
                      () =>
                        rev(
                          [
                            [0.004, Lt - 0.032],
                            [0.004, Lt - 0.012],
                            [0.0018, Lt - 0.01],
                            [0.0018, Lt],
                          ],
                          pick(8, 6, 6),
                        ),
                      { keep: true, contact: 0.2 },
                    );
                },
                armAx,
              );
              //
              inF(fl, tFwd, armAx, () => {
                use('mach', 'seam-tracker', () =>
                  plate(
                    L1
                      ? [
                          [0.012, -0.05],
                          [0.058, -0.066],
                          [0.07, -0.108],
                          [0.052, -0.114],
                          [0.044, -0.082],
                          [0.012, -0.072],
                        ]
                      : [
                          [0.012, -0.05],
                          [0.06, -0.066],
                          [0.07, -0.11],
                          [0.05, -0.11],
                        ],
                    -0.011,
                    0.011,
                    0.002,
                  ),
                );
                {
                  const d = b.def;
                  b.glass();
                  b.def.name = 'tracker-window';
                  b.def.keep = true;
                  b.on([0.061, -0.11, 0], [0.3, -0.95, 0], () =>
                    rev(
                      [
                        [0.007, -0.006],
                        [0.007, 0.003],
                      ],
                      8,
                    ),
                  );
                  b.def = d;
                }
              });
              //
              b.socket('torch', 'weld', weld, tDown, tFwd, 0.012);
              b.zone('heat', madd(weld, tAx, 0.04), 0.12, 1);
              b.zone('soot', madd(weld, tAx, 0.1), 0.25, 0.6);
              b.zone('deposit', madd(weld, tAx, 0.03), 0.08, 0.5);
              b.colCapsule(madd(fl, tDown, 0.02), madd(weld, tAx, 0.03), 0.022);
            });
          });
        });
      });
    });
  });
  for (const [k, m] of Object.entries({
    'arm-slew': 6,
    shoulder: 7,
    elbow: 2.5,
    'forearm-roll': 3,
    wrist: 1.4,
    'torch-roll': 1.2,
  }))
    b.body(k, { mass: m, material: 'aluminium' });
  //
  const st0 = W(-0.2, D0 - 0.075, -0.34);
  const stDir = norm([0.93, 0, -0.37]),
    stAx = norm(cross(stDir, [0, 1, 0]));
  const hp0 = add(madd(st0, stDir, 0.03), [0, -0.1, 0]);
  const T1 = { r: 0.042, h: 0.015, hl: 0.045 },
    T2 = { r: 0.036, h: 0.013, hl: 0.04 },
    T3 = { r: 0.03, h: 0.011 };
  const q1 = T1.h,
    q2 = q1 + advance(T1, T2),
    q3 = q2 + advance(T2, T3);
  const OQ = (p, o) => madd(p, stAx, o),
    flath = (p) => madd(p, stAx, -dot(sub(p, hp0), stAx));
  const hold = OQ(add(madd(hp0, stDir, P.stance), [0, G - hp0[1], 0]), q3),
    gLen = 0.18;
  const an = flath(add(hold, [0, gLen, 0])),
    sspan = dist(hp0, an);
  const kn = solve2(hp0, an, Math.max(0.26, sspan * 0.66), Math.max(0.26, sspan * 0.62), stAx, [0, 1, 0]);
  use('mach', 'stab-bracket', () =>
    beamX([st0[0], D0 + 0.01, st0[2]], [st0[0], D0 - 0.03, st0[2]], 0.14, 0.14, 0.11, 0.11, [1, 0, 0]),
  );
  b.on(st0, [0, -1, 0], () => housing(0.05, -0.05, 0, 'stab-slew-drive'), [1, 0, 0]);
  const Yd = [0, -1, 0];
  J('stab-slew', st0, [0, 1, 0], [-0.1, 1.2], () => {
    b.on(
      st0,
      Yd,
      () =>
        use('bare', 'slew-table', () =>
          rev(
            [
              [0.04, 0.003],
              [0.048, 0.01],
              [0.048, 0.02],
              [0.04, 0.026],
            ],
            pick(24, 10, 6),
          ),
        ),
      [1, 0, 0],
    );
    inF(hp0, norm(madd([0, 1, 0], stDir, -0.3)), stAx, () => {
      use('mach', 'stab-yoke', () =>
        plate(
          fil(
            [
              [0, -0.04],
              [0.09, -0.035],
              [0.09, 0.035],
              [0, 0.04],
              [-0.04, 0],
            ],
            0.025,
          ),
          -0.07,
          -0.045,
          0.004,
        ),
      );
      onZ(0, 0, 1, () => housing(T1.r * 1.05, -0.08, -G_));
      outHub(T1.r, -G_);
    });
    b.colSphere(OQ(hp0, -0.04), 0.05);
    J('stab-shoulder', hp0, stAx, [-0.8, 0.25], () => {
      link(OQ(hp0, q1), OQ(kn, q1), stAx, T1.r, T2.r, T1.h, [0.021, 0.019], { name: 'stab-upper-boom', bare: true });
      inF(OQ(kn, q1), stDir, stAx, () => distal(0, T2.r, T1.h, T1.hl));
      J('stab-elbow', OQ(kn, q2 - T2.h), stAx, [-1.3, 1.5], () => {
        link(OQ(kn, q2), OQ(an, q2), stAx, T2.r, T3.r, T2.h, [0.019, 0.017], {
          name: 'stab-lower-boom',
          bare: true,
          cable: true,
          skin: 'bare',
        });
        inF(OQ(an, q2), stDir, stAx, () => distal(0, T3.r, T2.h, T2.hl));
        J('stab-wrist', OQ(an, q3 - T3.h), stAx, [-1.6, 1.6], () => {
          const A = OQ(an, q3);
          inF(A, Yd, stAx, () => hub(T3.r * 0.92, T3.h, 0.06, 0.016));
          //
          b.on(
            hold,
            [0, 1, 0],
            () => {
              use('mach', 'grapple-body', () =>
                rev(
                  L1
                    ? [
                        [0.024, 0.055],
                        [0.03, 0.07],
                        [0.03, 0.122],
                        [0.02, 0.135],
                      ]
                    : [
                        [0.03, 0.055],
                        [0.03, 0.13],
                      ],
                  pick(20, 10, 6),
                ),
              );
              use(
                'bare',
                'grapple-pad',
                () =>
                  rev(
                    L1
                      ? [
                          [0.012, 0],
                          [0.02, 0.004],
                          [0.02, 0.06],
                        ]
                      : [
                          [0.02, 0],
                          [0.02, 0.06],
                        ],
                    pick(16, 8, 6),
                  ),
                { contact: 1 },
              );
              use(
                'carbon',
                'grapple-drive',
                () =>
                  rev(
                    [
                      [0.032, 0.085],
                      [0.032, 0.115],
                    ],
                    pick(20, 10, 6),
                  ),
                { keep: true },
              );
            },
            stAx,
          );
          const yc = add(hold, [0, 0.072, 0]);
          use('mach', 'grapple-yoke', () => beamX(madd(yc, stDir, -0.03), madd(yc, stDir, 0.03), 0.05, 0.03));
          for (const j of [1, -1]) {
            const out = mul(stDir, j),
              fa = mul(stAx, j),
              pv = madd(yc, out, 0.05),
              nm = j > 0 ? 'grip' : 'grip-aft';
            inF(pv, out, fa, () =>
              use('mach', 'grip-lug', () => {
                if (L1)
                  for (const q of [1, -1])
                    plate(
                      [[-0.035, -0.014], ...arc(0, 0, 0.013, -1.57, 1.57, pick(6, 3, 2)), [-0.035, 0.014]],
                      q > 0 ? 0.012 : -0.02,
                      q > 0 ? 0.02 : -0.012,
                      0.002,
                    );
              }),
            );
            b.joint(
              nm,
              pv,
              fa,
              j > 0 ? { limits: [0, 0.7] } : { limits: [0, 0.7], follow: { joint: 'grip', scale: 1, offset: 0 } },
              () =>
                inF(pv, out, fa, () => {
                  const O = L1
                    ? fil(
                        [
                          [-0.011, 0],
                          [0, 0.012],
                          [0.03, 0.006],
                          [0.042, -0.03],
                          [0.03, -0.064],
                          [0.004, -0.07],
                          [0.004, -0.058],
                          [0.02, -0.05],
                          [0.024, -0.026],
                          [0, -0.012],
                        ],
                        0.004,
                      )
                    : [
                        [-0.01, 0.012],
                        [0.04, 0.0],
                        [0.03, -0.068],
                        [0.005, -0.068],
                        [0.02, -0.02],
                      ];
                  use('steel', 'grip-finger', () => plate(O, -0.009, 0.009, 0.0015), { contact: 1, keep: true });
                  if (L0) use('bare', 'grip-pin', () => drumZ(0, 0, 0.006, -0.023, 0.023, 0.001, 8));
                  b.colCapsule([0.02, 0, 0], [0.025, -0.055, 0], 0.012);
                }),
            );
            b.body(nm, { mass: 0.3, material: 'steel' });
          }
          b.socket('anchor', 'hold', hold, Yd, stDir, 0.08);
          b.zone('handling', add(hold, [0, 0.05, 0]), 0.15, 0.9);
          b.colCapsule(add(hold, [0, 0.04, 0]), madd(A, Yd, 0.03), 0.032);
        });
      });
    });
  });
  //
  {
    const rc = add(K(mix(posts[0], posts[1], 0.5), -1), [0, -0.05, 0]);
    use('foil', 'regulator', () =>
      b.on(
        rc,
        [1, 0, 0],
        () =>
          rev(
            L1
              ? [
                  [0.025, -0.06],
                  [0.036, -0.045],
                  [0.036, 0.045],
                  [0.025, 0.06],
                ]
              : [
                  [0.035, -0.06],
                  [0.035, 0.06],
                ],
            pick(16, 8, 6),
          ),
        [0, 1, 0],
      ),
    );
    if (L1)
      use('mach', 'regulator-mount', () => {
        for (const i of [-1, 1])
          beamX(add(rc, [i * 0.035, 0.03, 0]), add(rc, [i * 0.035, 0.055, 0]), 0.016, 0.016, 0.016, 0.016, [1, 0, 0]);
      });
    b.colBox(rc, [0.1, 0.07, 0.08]);
    if (L0)
      use('bare', 'gas-line', () => {
        for (const q of [1, -1]) {
          const a = [ax1, fy - pole - 0.006, fz + q * lat];
          tube(
            [
              a,
              add(a, [0, -0.02, 0]),
              mix(add(a, [0, -0.025, 0]), add(rc, [0, -0.01, q * 0.06]), 0.7),
              add(rc, [0, -0.01, q * 0.035]),
            ],
            0.005,
            { k: 3, n: 6 },
          );
        }
      });
    //
    for (let i = 0; i < deck.length; i++) {
      const a = deck[i],
        c = deck[(i + 1) % deck.length],
        A = [a[0], D1, a[1]],
        B = [c[0], D1, c[1]],
        L = dist(A, B),
        inn = norm([A[2] - B[2], 0, B[0] - A[0]]);
      screws(
        madd(mix(A, B, 0.15), inn, 0.018),
        madd(mix(A, B, 0.85), inn, 0.018),
        [0, 1, 0],
        Math.max(2, Math.round(L / 0.16)),
      );
    }
  }
  for (const [k, m] of Object.entries({ 'stab-slew': 4, 'stab-shoulder': 4.5, 'stab-elbow': 3.2, 'stab-wrist': 2.2 }))
    b.body(k, { mass: m, material: 'aluminium' });
  //
  const cluster = (tag, p, foot, dirs, foot2) => {
    strut(foot, p, 0.012, 'mach', 'rcs-boom');
    if (foot2 && L1) strut(foot2, p, 0.007, 'carbon', 'rcs-brace');
    use('mach', 'rcs-manifold', () => b.box(p, [0.05, 0.05, 0.05], 0.008, { nb: 1 }), { keep: true });
    for (const [nm, d0] of dirs) {
      const d = norm(d0),
        o = madd(p, d, 0.022),
        r = 0.016;
      if (L1 || nm[1] === 'x' || nm[1] === 'z')
        b.on(o, d, () =>
          use(
            'alloy',
            'rcs-nozzle',
            () =>
              rev(
                L0
                  ? [
                      [0.011, -0.004],
                      [0.011, 0.01],
                      [0.007, 0.016],
                      [r, 0.045],
                      [r - 0.0025, 0.045],
                      [0.004, 0.024],
                    ]
                  : [
                      [0.008, -0.004],
                      [r, 0.045],
                    ],
                pick(14, 6, 6),
              ),
            { keep: true },
          ),
        );
      b.socket(`rcs-${tag}-${nm}`, 'thruster', madd(o, d, 0.045), d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], r);
    }
    b.colSphere(p, 0.04);
  };
  const c8 = 0.14;
  for (const s of [1, -1]) {
    const p = [fx1 - 0.04, fy, fz + s * (tr + 0.04)];
    cluster(
      s > 0 ? 'aft-stbd' : 'aft-port',
      p,
      K(fx1, 1),
      [
        ['nx', [-1, 0, s * c8]],
        [s > 0 ? 'pz' : 'nz', [-c8, 0, s]],
        ['py', [-c8, 1, s * c8]],
        ['ny', [-c8, -1, s * c8]],
      ],
      K(fx1, -1),
    );
  }
  cluster(
    'fwd-port',
    W(0.66, D0, -0.36),
    W(0.5, D0 + 0.02, -0.27),
    [
      ['px', [1, 0, -c8]],
      ['nz', [c8, 0, -1]],
      ['py', [c8, 1, -c8]],
      ['ny', [c8, -1, -c8]],
    ],
    W(0.6, D0 + 0.02, -0.2),
  );
  cluster(
    'fwd-stbd',
    [X(0.82), D0 - 0.08, Z(0.3)],
    W(0.66, D0 + 0.01, 0.3),
    [
      ['px', [1, -0.1, c8]],
      ['pz', [0.5, -0.2, 1]],
      ['py', [0.45, 1, -0.25]],
      ['ny', [0.3, -1, 0]],
    ],
    W(0.6, D0 - 0.07, 0.28),
  );
  //
  const sensors = {};
  const camera = (name, p, d, r, L) =>
    b.on(p, d, () => {
      use(
        'mach',
        name,
        () =>
          rev(
            L1
              ? [
                  [r * 0.8, 0],
                  [r, r * 0.3],
                  [r, L * 0.6],
                  [r * 0.85, L * 0.62],
                  [r * 1.15, L],
                  [r * 1.0, L],
                  [r * 0.7, L * 0.7],
                  [0, L * 0.7],
                ]
              : [
                  [r, 0],
                  [r, L],
                ],
            pick(16, 8, 6),
          ),
        { keep: true },
      );
      if (L1) {
        const df = b.def;
        b.glass();
        b.def.name = name + '-lens';
        rev(
          [
            [r * 0.72, L * 0.69],
            [r * 0.5, L * 0.76],
            [0, L * 0.78],
          ],
          pick(12, 6, 6),
        );
        b.def = df;
      }
    });
  {
    //
    const base = W(0.66, D1, 0.12),
      c = add(base, [0, 0.06, 0]),
      d = norm(sub(weld, c));
    use('mach', 'camera-post', () =>
      b.at(base, () =>
        rev(
          [
            [0.03, -0.004],
            [0.03, 0.006],
            [0.012, 0.012],
            [0.01, 0.06],
          ],
          pick(12, 6, 6),
        ),
      ),
    );
    if (L1)
      use('carbon', 'camera-tilt', () =>
        b.on(c, C.perp(d, [0, 0, 1]), () =>
          rev(
            [
              [0.018, -0.03],
              [0.018, 0.03],
            ],
            10,
          ),
        ),
      );
    camera('work-camera', madd(c, d, 0.005), d, 0.024, 0.075);
    sensors['work-camera'] = { position: madd(c, d, 0.08), forward: d };
    //
    const st = W(-0.17, D1 + avH, 0.26),
      sd = norm([-0.5, 1, 0.35]);
    camera('star-tracker', add(st, [0, -0.01, 0]), sd, 0.028, 0.11);
    //
    const li = W(0.6, D0 - 0.1, -0.12),
      ld = norm([0.6, -1, -0.35]);
    strut(W(0.5, D0, -0.2), li, 0.012, 'mach', 'lidar-post');
    strut(W(0.56, D0, -0.1), li, 0.008, 'mach', 'lidar-post');
    use('carbon', 'lidar', () =>
      b.on(li, ld, () =>
        rev(
          [
            [0.03, -0.025],
            [0.04, -0.015],
            [0.04, 0.02],
            [0.034, 0.03],
          ],
          pick(16, 8, 6),
        ),
      ),
    );
    if (L1) {
      const df = b.def;
      b.mat('anodised-gold', { name: 'lidar-window', role: 'glass' });
      b.on(li, ld, () =>
        rev(
          [
            [0.026, 0.029],
            [0.026, 0.034],
          ],
          12,
        ),
      );
      b.def = df;
    }
    sensors.lidar = { position: madd(li, ld, 0.035), forward: ld };
    //
    const ab = W(-0.3, D1 + avH, 0.15),
      at = add(ab, [-0.04, 0.1, 0.03]);
    strut(ab, at, 0.008, 'mach', 'antenna-mast');
    use(
      'white',
      'antenna',
      () =>
        b.on(at, [-0.4, 1, 0.3], () => {
          rev(
            [
              [0.045, -0.004],
              [0.05, 0.004],
              [0.05, 0.012],
            ],
            pick(20, 10, 6),
          );
        }),
      { keep: true },
    );
  }
  //
  {
    const fp = [Math.min(slew[0] - 0.02, spC[0] - Rs - 0.06), D1 + 0.035, Z(0.4) - 0.06];
    use('mach', 'wire-feeder', () =>
      beamX(add(fp, [0.05, 0, -0.01]), add(fp, [-0.06, 0, 0.0]), 0.06, 0.06, 0.06, 0.05),
    );
    if (L1)
      use('carbon', 'feed-motor', () =>
        b.at(add(fp, [-0.01, 0.025, 0]), () => drumY(0.024, 0, 0.045, 0.004, pick(14, 8, 6))),
      );
    if (L1) {
      const tang = add(spC, [-0.02, 0.06, Rs * 0.82 - 0.002]);
      use('bare', 'wire', () => b.rod(tang, add(fp, [0.05, 0.0, 0.0]), 0.003, 0.003, { n: 6 }), { keep: true });
      use('black', 'feed-conduit', () =>
        tube(
          [
            add(fp, [-0.06, 0, 0]),
            add(fp, [-0.11, 0.005, 0.03]),
            [slew[0] - 0.1, D1 - 0.02, slew[2] - 0.02],
            [slew[0] - 0.05, D0, slew[2]],
          ],
          0.009,
        ),
      );
    }
  }
  //
  if (L1)
    use('black', 'bus-harness', () => {
      const zf = (t) => Z(pz) + Z(pw(t)) + 0.014;
      tube(
        [
          [X(-0.1) - 0.01, D1 + 0.032, Z(0.28)],
          [Math.min(X(-0.02), spC[0] - Rs - 0.04), D1 + 0.02, Z(0.27)],
          [Math.min(X(0.02), spC[0] - Rs - 0.06), D1 + 0.02, Math.min(Z(0.14), spC[2] - Rs)],
          [px(0.5), D1 + 0.03, zf(0.5)],
          [px(0.64), D1 + 0.03, zf(0.64)],
          [px(0.8), D1 + 0.035, Z(pz) + Z(pw(0.8)) - 0.005],
        ],
        0.008,
        { k: 3 },
      );
      const g1 = [X(-0.38), D1 + 0.07, Z(0.15)];
      tube(
        [
          g1,
          [fx0 - 0.03, D1 + 0.1, Z(0.08)],
          add(K(ax1 + 0.06, 1), [0, 0.016, 0.01]),
          add(K(ax2 + 0.03, 1), [0, 0.016, 0.01]),
          K(ax2, 1),
        ],
        0.007,
      );
    });
  //
  {
    b.on(
      W(0.4, D0 - 0.085, 0.3),
      [0, -1, 0],
      () => {
        use(
          'mach',
          'tender-fixture',
          () =>
            rev(
              [
                [0.04, -0.01],
                [0.04, 0.012],
                [0.012, 0.016],
                [0.008, 0.07],
                [0.014, 0.075],
                [0, 0.09],
              ],
              pick(16, 8, 6),
            ),
          { contact: 0.9, keep: true },
        );
        b.socket('grapple', 'grapple', [0, 0.07, 0], [0, 1, 0], [1, 0, 0], 0.04);
        b.zone('handling', [0, 0.03, 0], 0.12, 0.8);
      },
      [1, 0, 0],
    );
    const hA = W(-0.12, D0 + 0.02, -0.42),
      hB = W(0.12, D0 + 0.02, -0.42);
    if (L1)
      use(
        'gold',
        'handhold',
        () =>
          b.tube(fillet([hA, add(hA, [0, 0, -0.07]), add(hB, [0, 0, -0.07]), hB], 0.025, pick(3, 1, 1)), 0.013, {
            smooth: false,
            n: pick(8, 6, 4),
          }),
        { contact: 1 },
      );
    b.zone('handling', mix(hA, hB, 0.5), 0.2, 0.7);
  }
  b.body('root', { mass: Math.round(190 * sx * sz * (0.6 + (0.4 * H) / 0.26)) });
  //
  const ang = (a, c) => {
    const v = sub(c, a);
    return Math.atan2(v[1], dot(v, armDir));
  };
  const a1 = ang(sh0, el),
    a2 = ang(el, wr);
  const slide = (d, lift = 0) => {
    const w2 = add(madd(wr, armDir, d), [0, lift, 0]),
      e2 = solve2(sh0, w2, la, lb, armAx, [0, 1, 0]),
      s1 = ang(sh0, e2) - a1,
      s2 = ang(e2, w2) - a2 - s1;
    return { shoulder: s1, elbow: s2, wrist: -s1 - s2 };
  };
  b.meta = {
    params: P,
    workSurfaceY: G,
    seamDirection: armDir,
    sensors,
    poses: {
      transit: {
        'arm-slew': 0.35,
        shoulder: 0.3,
        elbow: -0.8,
        wrist: 1.4,
        'stab-slew': 0.5,
        'stab-shoulder': 0.15,
        'stab-elbow': 0.8,
        'stab-wrist': -0.8,
        grip: 0.5,
      },
    },
  };
  const V = (name, from, to, fov = 34) => b.view(name, add(to, from), to, fov);
  V('shoulder-and-spool', [0.55, 0.65, 0.85], add(spC, [-0.05, 0, 0.1]));
  V('tank-cluster', [-0.75, 0.45, 0.75], [mix(ax1, ax2, 0.4), fy, fz]);
  V('torch', add(madd([0, 0.3, 0], armAx, 0.75), mul(armDir, 0.4)), madd(weld, tAx, 0.22));
  V('stabiliser', [0.45, 0.12, -0.95], mix(hp0, hold, 0.55));
  const demo = (t) => ({
    ...slide(0.08 * Math.sin(t * 0.4), 0.001),
    'arm-slew': 0.006 * Math.sin(t * 6),
    'torch-roll': 0.1 * Math.sin(t * 0.3),
    spool: clamp(t * 0.25, -1e6, 1e6),
  });
  return b.build({ demo });
}
