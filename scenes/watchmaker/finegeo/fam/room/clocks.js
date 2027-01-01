import * as k from './kit.js';
const {
  TAU,
  D2R,
  clamp,
  mix,
  sstep,
  T,
  RX,
  RY,
  RZ,
  SC,
  mm,
  chain,
  turn,
  fluted,
  arc,
  ogee,
  ogeeX,
  cove,
  curve,
  sweep,
  frame,
  panel,
  rim,
  rimXY,
  slabXY,
  sheet,
  leaf,
  scroll,
  screw,
  ball,
  pipe,
  rod,
  spindle,
  as,
  metal,
  plainM,
  kids,
  find,
  near,
  tint,
  XY,
  lathe,
  prism,
  box,
  smoothPath,
  tube,
} = k;

const isMetal = (O) => O.s.id === 2;

export function column(O, h, r, o = {}) {
  const F = O.fine,
    n = o.n || O.n(r, F ? 20 : 12, F ? 40 : 20),
    c = F ? 5 : 3;
  const fl = o.flutes || clamp(Math.round(r * 0.6), 8, 14),
    per = F ? o.per || 6 : 3;
  const b = Math.min(h * 0.07, r * 2.2);
  turn(
    O,
    [
      [r * 1.02, 0],
      [r * 1.02, b * 0.3, 0.8],
      [r * 0.9, b * 0.32, 0, 0.7],
      ...arc(r * 0.9, b * 0.5, b * 0.18, -80, 80, c, 0.9, 1),
      [r * 0.8, b * 0.7, 0, 0.6],
      ...arc(r * 0.82, b * 0.84, b * 0.14, 260, 100, c - 1, 0, 0.6),
      [r * 0.86, b, 0.6],
      [r * 0.8, b * 1.08, 0, 0.8],
    ],
    { n, cav: 0.3 },
  );
  const v0 = b * 1.08,
    v1 = Math.max(h * 0.3, v0 + r * 3);
  const vase = curve(
    [
      [r * 0.8, v0],
      [r * 1.04, mix(v0, v1, 0.3), 0.5],
      [r * 0.98, mix(v0, v1, 0.5), 0.4],
      [r * 0.72, mix(v0, v1, 0.8)],
      [r * 0.6, v1, 0, 0.8],
    ],
    F ? 3 : 2,
  );
  if (o.gadroon !== false && F)
    fluted(
      O,
      vase.map((p, i) => [p[0], p[1], p[2], p[3], Math.sin((Math.PI * i) / (vase.length - 1))]),
      fl,
      { kind: 'reed', depth: r * 0.12, per: 4, dark: 0.5 },
    );
  else turn(O, vase, { n, cav: 0 });
  const cw = Math.min(r * 0.9, h * 0.04);
  turn(
    O,
    [
      [r * 0.6, v1, 0, 0.7],
      [r * 0.7, v1 + cw * 0.1, 0.5],
      ...arc(r * 0.7, v1 + cw * 0.4, cw * 0.28, -80, 80, c, 1, 1, cw * 0.28).map((p) => [
        r * 0.7 + (p[0] - r * 0.7) * Math.min(1, (r * 0.22) / (cw * 0.28)),
        p[1],
        p[2],
        p[3],
      ]),
      [r * 0.68, v1 + cw * 0.75, 0, 0.6],
      [r * 0.8, v1 + cw * 0.8, 0.6],
      [r * 0.8, v1 + cw, 0.6],
      [r * 0.76, v1 + cw, 0, 0.8],
    ],
    { n, cav: 0.3 },
  );
  const s0 = v1 + cw,
    cap = Math.min(h * 0.08, r * 2.4),
    s1 = h - cap;
  const R = (t) => mix(r * 0.76, r * 0.64, t) + r * 0.05 * Math.sin(t * Math.PI);
  const stop = Math.min(0.12, (r * 0.6) / (s1 - s0)),
    ease = Math.min(0.08, (r * 0.35) / (s1 - s0));
  const ts = F
    ? [
        [0, 0],
        [stop, 0],
        [stop + ease * 0.4, 0.7],
        [stop + ease, 1],
        [0.35, 1],
        [0.65, 1],
        [1 - stop - ease, 1],
        [1 - stop - ease * 0.4, 0.7],
        [1 - stop, 0],
        [1, 0],
      ]
    : [
        [0, 0],
        [stop, 0],
        [stop + ease, 1],
        [1 - stop - ease, 1],
        [1 - stop, 0],
        [1, 0],
      ];
  fluted(
    O,
    ts.map(([t, d]) => [R(t), mix(s0, s1, t), 0.2, 1, d]),
    fl,
    { depth: r * 0.12, per, kind: o.kind || 'flute', twist: o.twist, dark: 0.45 },
  );
  const q = (t) => mix(s1, h, t);
  turn(
    O,
    [
      [R(1), s1],
      [r * 0.72, q(0.04), 0.5],
      ...arc(r * 0.72, q(0.12), cap * 0.08, -80, 80, c - 1, 1).map((p) => [
        r * 0.72 + (p[0] - r * 0.72) * Math.min(1, (r * 0.14) / (cap * 0.08)),
        p[1],
        1,
      ]),
      [r * 0.66, q(0.22), 0, 0.6],
      [r * 0.66, q(0.4), 0, 0.8],
      ...curve(
        [
          [r * 0.68, q(0.42)],
          [r * 0.8, q(0.55), 0.4],
          [r * 0.98, q(0.7), 0.8],
        ],
        c - 1,
      ),
      [r, q(0.74), 1],
      [r, q(1), 0.8],
      [0, h],
    ],
    { n, cav: 0.3 },
  );
  O.dev(r * 0.3);
}

export function leg(O, h, r) {
  const F = O.fine,
    n = F ? 28 : 14,
    c = F ? 4 : 2;
  const bead = (y, rr, s) => arc(rr, y, s, -80, 80, c, 1);
  turn(
    O,
    [
      [r * 0.8, 0],
      [r * 0.85, h * 0.01],
      [r * 0.85, h * 0.04, 0.8],
      [r * 0.7, h * 0.045, 0, 0.6],
      ...bead(h * 0.058, r * 0.72, h * 0.012),
      [r * 0.7, h * 0.075, 0, 0.7],
    ],
    { n },
  );
  const vase = curve(
    [
      [r * 0.7, h * 0.075],
      [r * 1.05, h * 0.16, 0.6],
      [r * 0.9, h * 0.23, 0.4],
      [r * 0.62, h * 0.3, 0, 0.8],
    ],
    F ? 4 : 2,
  );
  if (F)
    fluted(
      O,
      vase.map((p, i) => [p[0], p[1], p[2], p[3], Math.sin((Math.PI * i) / (vase.length - 1))]),
      12,
      { kind: 'reed', depth: r * 0.1, per: 4, dark: 0.45 },
    );
  else turn(O, vase, { n, cav: 0 });
  turn(
    O,
    [
      [r * 0.62, h * 0.3, 0, 0.7],
      ...bead(h * 0.315, r * 0.64, h * 0.013),
      [r * 0.6, h * 0.332, 0, 0.6],
      ...bead(h * 0.345, r * 0.62, h * 0.01),
      [r * 0.64, h * 0.36, 0, 0.7],
    ],
    { n, cav: 0.3 },
  );
  const sh = curve(
    [
      [r * 0.64, h * 0.36],
      [r * 0.8, h * 0.44, 0.3],
      [r * 0.85, h * 0.52, 0.5],
      [r * 0.78, h * 0.68, 0.3],
      [r * 0.66, h * 0.82],
      [r * 0.6, h * 0.88],
    ],
    F ? 3 : 2,
  );
  fluted(
    O,
    sh.map((p, i) => [p[0], p[1], p[2], 1, sstep(0, 0.2, i / (sh.length - 1)) * sstep(1, 0.8, i / (sh.length - 1))]),
    12,
    { depth: r * 0.1, per: F ? 6 : 3 },
  );
  turn(
    O,
    [
      [r * 0.6, h * 0.88, 0, 0.7],
      ...bead(h * 0.895, r * 0.62, h * 0.012),
      [r * 0.62, h * 0.91, 0, 0.6],
      ...cove(r * 0.64, h * 0.912, r * 0.95, h * 0.94, c),
      [r, h * 0.945, 1],
      [r, h, 0.6],
    ],
    { n, cav: 0.3 },
  );
  O.dev(r * 0.25);
}

export function finial(O, big = 1) {
  const F = O.fine,
    n = F ? (big > 0.6 ? 32 : 20) : 12,
    c = F ? 4 : 2;
  turn(
    O,
    [
      [13, 0],
      [13.5, 3, 0.8],
      [11, 4.5, 0, 0.7],
      ...arc(10, 7, 2.4, -80, 80, c, 1),
      [8, 10, 0, 0.6],
      ...cove(8, 10.5, 7.5, 16, 1, 0.6, 0.8),
      [7, 16, 0, 0.7],
      [9, 18, 0.4, 0.9],
    ],
    { n, cav: 0.3 },
  );
  const body = curve(
    [
      [9, 18],
      [16, 27, 0.5],
      [18, 36, 0.7],
      [15.5, 47, 0.4],
      [10, 55, 0, 0.8],
    ],
    F ? 3 : 2,
  );
  fluted(
    O,
    body.map((p, i) => [p[0], p[1], p[2], p[3], Math.sin((Math.PI * i) / (body.length - 1))]),
    10,
    { kind: 'reed', depth: 2.2, per: F ? 4 : 3, dark: 0.5 },
  );
  turn(
    O,
    [
      [10, 55, 0, 0.7],
      [11.5, 56, 1],
      [11.5, 58, 1],
      [8, 59, 0, 0.6],
      ...curve(
        [
          [8, 59.5],
          [5.5, 64],
          [5, 68],
        ],
        2,
      ),
      ...arc(5, 70.5, 2.3, -80, 80, c, 1),
      [4.6, 73, 0, 0.6],
      ...curve(
        [
          [5, 73.5],
          [6.2, 78, 0.6],
          [4, 86],
          [1.8, 95],
          [0, 102],
        ],
        F ? 3 : 2,
      ),
    ],
    { n, cav: 0.3 },
  );
  O.dev(5);
}

export function bob(O, r) {
  const F = O.fine,
    n = O.n(r, F ? 40 : 24, F ? 80 : 40);
  const dome = (t) => r * (0.03 + 0.14 * Math.sqrt(Math.max(0, 1 - t * t)));
  const P = [
    [0, -r * 0.1],
    [r * 0.9, -r * 0.05],
    [r, -r * 0.01, 0.8],
    [r, r * 0.02, 1],
    [r * 0.96, r * 0.045, 1],
    [r * 0.92, r * 0.045, 0, 0.7],
    [r * 0.9, r * 0.03, 0, 0.6],
  ];
  const m = F ? 8 : 4;
  for (let i = 0; i <= m; i++) {
    const t = mix(0.88, 0, i / m);
    if (F && i === 2) {
      P.push(
        [r * t, dome(t), 0.5],
        [r * (t - 0.02), dome(t) - r * 0.015, 0, 0.7],
        [r * (t - 0.04), dome(t - 0.04), 0.5],
      );
      continue;
    }
    P.push([r * t, dome(t), 0.3]);
  }
  turn(O, P, { n, cav: 0.2, uv: 'flat' });
  O.dev(r * 0.05);
}

export function bezel(O, r, w = 0.1, back = -8) {
  const F = O.fine,
    n = O.n(r, F ? 48 : 32, F ? 128 : 56),
    H = r * 0.07 + 4,
    W = r * w;
  const X = (t) => r + W * (1 - t);
  const P = F
    ? [
        [X(0), back],
        [X(0), 2.5, 0.8],
        [X(0.08), 3.5, 1],
        [X(0.14), 3.5, 0, 0.6],
        [X(0.16), H * 0.55, 0.3, 0.8],
        ...arc(X(0.36), H * 0.6, W * 0.2, 0, 180, 6, 1, 1, H * 0.45),
        [X(0.58), H * 0.6, 0, 0.55],
        [X(0.62), H * 0.5, 0, 0.6],
        ...ogeeX(X(0.64), H * 0.62, X(0.86), H * 0.36, 5, 0.4),
        ...arc(X(0.92), H * 0.3, W * 0.07, 0, 180, 4, 1),
        [X(1), 2.5, 0, 0.7],
        [X(1.02), -0.5, 0, 0.5],
      ]
    : [
        [X(0), back],
        [X(0), 3, 0.8],
        [X(0.15), 3.5, 0.3, 0.7],
        [X(0.2), H * 0.7, 0.6],
        [X(0.36), H, 1],
        [X(0.55), H * 0.7, 0.5, 0.7],
        [X(0.6), H * 0.55, 0, 0.6],
        [X(0.9), H * 0.4, 0.8],
        [X(1.02), 0, 0, 0.6],
      ];
  turn(O, P, { n, cav: 0.2, uv: 'around' });
  O.dev(Math.max(2.5, H * 0.35));
}

export function chapter(O, name, r, lift) {
  const PR = O.ctx.mods['forge/set/print.js'].PR,
    q = PR[name];
  if (!q) return false;
  const cu = (q[0] + q[2]) / 2,
    cv = (q[1] + q[3]) / 2,
    su = (q[2] - q[0]) / 2,
    sv = (q[3] - q[1]) / 2;
  const F = O.fine,
    n = O.n(r, F ? 48 : 32, F ? 112 : 48);
  const s = 252 / 253;
  const i0 = 0.555 * s,
    i1 = 0.95 * s,
    e = Math.max(0.012, (lift * 0.7) / r);
  const rows = F
    ? [
        [0, 0, 0, 1],
        [0.3, 0, 0, 1],
        [i0 - 0.07, 0, 0, 1],
        [i0 - e, 0, 0, 0.8],
        [i0 - e, 0, -1, 0.8],
        [i0, lift, -0.6, 0.95],
        [i0, lift, 0, 1],
        [0.84 * s, lift, 0, 1],
        [0.848 * s, lift * 0.75, 0.3, 0.85],
        [0.856 * s, lift, -0.3, 1],
        [i1, lift, 0, 1],
        [i1, lift, 0.6, 0.95],
        [i1 + e, lift * 0.2, 1, 0.7],
        [1.005, 0, 0.3, 0.6],
      ]
    : [
        [0, 0, 0, 1],
        [i0 - 0.08, 0, 0, 1],
        [i0 - e, 0, 0, 0.75],
        [i0 - e, 0, -1, 0.7],
        [i0, lift, -0.6, 1],
        [i0, lift, 0, 1],
        [i1, lift, 0, 1],
        [1.005, 0, 0.5, 0.65],
      ];
  let prev = null;
  const k0 = O.shadeK;
  O.shadeK = 0.5;
  for (const [t, z, tilt, ao] of rows) {
    const cur = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU,
        x = Math.cos(a),
        y = Math.sin(a);
      cur.push(
        O.v(
          x * t * r,
          y * t * r,
          z,
          x * tilt,
          y * tilt,
          1 - Math.abs(tilt) * 0.5,
          cu + x * t * su,
          cv - y * t * sv,
          0,
          ao,
        ),
      );
      if (t === 0) break;
    }
    if (prev)
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        if (prev.length === 1) O.t(prev[0], cur[i], cur[j]);
        else O.quad(prev[i], cur[i], cur[j], prev[j]);
      }
    prev = cur;
  }
  O.shadeK = k0;
  O.dev(lift * 1.5);
}

function hand(O, L, w) {
  const F = O.fine,
    d = 1.5;
  const half = [
    [w, -L * 0.2],
    [w * 0.6, L * 0.6],
    [w * 2, L * 0.72],
    [0, L],
  ];
  const poly = [
    ...half,
    ...half
      .slice(0, -1)
      .reverse()
      .map(([x, y]) => [-x, y]),
  ];
  slabXY(O, poly, 0, d, F ? 0.5 : 0.3, { k: 1, bottom: false, capE: 0.3 });
}

function rosette(O, r, petals = 8, H = r * 0.5) {
  const F = O.fine;
  const rows = [
    [r, 0, 0, 0.6, 1],
    [r, H * 0.25, 0.5, 0.8, 1],
    [r * 0.85, H * 0.55, 0.8, 1, 1],
    [r * 0.6, H * 0.7, 0.6, 1, 1],
    [r * 0.38, H * 0.6, 0, 0.7, 0.5],
  ];
  fluted(O, F ? rows : [rows[0], rows[2], rows[4]], petals, {
    kind: 'reed',
    depth: r * 0.12,
    per: F ? 6 : 3,
    dark: 0.45,
  });
  turn(O, [[r * 0.42, H * 0.5, 0, 0.6], ...arc(0, H * 0.6, r * 0.38, 0, 90, F ? 5 : 2, 0.8, 1, H * 0.5)], {
    n: F ? 20 : 10,
    cav: 0,
  });
  O.dev(r * 0.2);
}

export function moulded(O, cx, cy, cz, sx, sy, sz, prof, o = {}) {
  const x0 = cx - sx / 2,
    x1 = cx + sx / 2,
    z0 = cz - sz / 2,
    z1 = cz + sz / 2,
    y0 = cy - sy / 2;
  const P = prof.map(([d, t, e, ao]) => [d, y0 + t * sy, e, ao]);
  const poly = [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
  ];
  rim(O, poly, P, { fill: o.fill !== false, uv: (x, z) => [x - cx + (z - cz) * 0.5, z - cz], side: true });
  if (o.bottom) {
    const d = P[0][0],
      y = P[0][1];
    const q = [
      [x0 + d, z0 + d],
      [x1 - d, z0 + d],
      [x1 - d, z1 - d],
      [x0 + d, z1 - d],
    ].map(([x, z]) => O.v(x, y, z, 0, -1, 0, x, z, 0, 0.7));
    O.quad(...q);
  }
}
export const plinthProf = (O, d) =>
  O.fine
    ? [
        [d * 0.3, 0],
        [0, 0.08, 0.6],
        [0, 0.3, 0.8],
        [d * 0.25, 0.36, 0.6, 0.8],
        [d * 0.25, 0.42, 0, 0.6],
        ...[0.2, 0.4, 0.6, 0.8, 1].map((t) => [
          d * 0.25 + d * 0.6 * (0.5 - 0.5 * Math.cos(t * Math.PI)),
          0.42 + t * 0.4,
          0.4,
          0.85 + 0.15 * t,
        ]),
        [d * 0.85, 0.95, 0.8],
        [d, 1, 0.6],
      ]
    : [
        [0, 0],
        [0, 0.32, 0.8],
        [d * 0.25, 0.4, 0, 0.65],
        [d * 0.5, 0.62, 0.4],
        [d * 0.85, 0.82, 0.7],
        [d, 1, 0.6],
      ];
export const capProf = (O, d) =>
  O.fine
    ? [
        [d, 0, 0, 0.7],
        [d * 0.7, 0.05, 0.5],
        [d * 0.7, 0.2, 0.6],
        [d * 0.8, 0.24, 0, 0.6],
        ...[0.25, 0.5, 0.75, 1].map((t) => [
          d * 0.8 * (0.5 + 0.5 * Math.cos(t * Math.PI)),
          0.24 + t * 0.4,
          0.4,
          0.8 + 0.2 * t,
        ]),
        [0, 0.85, 1],
        [d * 0.2, 1, 0.7],
      ]
    : [
        [d, 0, 0, 0.7],
        [d * 0.7, 0.1, 0.5],
        [d * 0.75, 0.25, 0, 0.65],
        [0, 0.65, 0.8],
        [0, 0.88, 1],
        [d * 0.2, 1, 0.7],
      ];

export function enrich(O, prof) {
  const F = O.fine,
    c = F ? 6 : 3;
  const m = prof.length;
  let w = 0,
    h = 0;
  for (const p of prof) {
    w = Math.max(w, p[0]);
    h = Math.max(h, p[1]);
  }
  if (m === 5 && prof[0][0] === 0 && prof[1][0] === 0 && prof[4][1] === 0) {
    const s = prof[1][1];
    return [
      [0, 0, 0, 0.6],
      [0, s * 0.6, 0.3, 0.8],
      [w * 0.06, s * 0.7, 0.8],
      [w * 0.12, s * 0.7, 0, 0.6],
      ...arc(w * 0.3, s * 0.75, w * 0.17, 180, 0, c, 1, 1, h - s * 0.75 + h * 0.1),
      [w * 0.5, s * 0.8, 0, 0.55],
      ...ogeeX(w * 0.52, h * 0.8, w * 0.86, s * 0.55, c, 0.4),
      ...arc(w * 0.92, s * 0.5, w * 0.07, 180, 0, F ? 4 : 2, 0.9),
      [w, 0, 0, 0.6],
    ];
  }
  if (m === 6 && prof[0][0] === -16 && prof[0][1] === 0) {
    const h = [
      [-16, 0, 0, 0.7],
      [-16, 24, 0.4, 0.85],
      [-14.5, 26, 0.8],
      [-14.5, 29, 0.2, 0.75],
      ...ogee(0, 0, 1, 1, c).map(([a, b]) => [-14 + a * 6, 29.5 + b * 10, 0.5]),
      [-7, 41, 0.8],
      [-5, 41, 0.3, 0.8],
      [-4, 43, 0.8],
      [0, 44.5, 1],
    ];
    return [
      ...h,
      ...h
        .slice(0, -1)
        .reverse()
        .map(([x, y, e, a]) => [-x, y, e, a]),
    ];
  }
  return null;
}

function weightCyl(O, r, h) {
  const F = O.fine,
    n = F ? 36 : 18;
  const ring = (y) => [
    [r, y - 3, 0.3],
    [r - 1.2, y - 1.5, 0, 0.55],
    [r - 1.2, y + 1.5, 0, 0.55],
    [r, y + 3, 0.6],
  ];
  turn(
    O,
    [
      [0, 0],
      [r - 4, 0],
      [r, 4, 1],
      ...(F ? [...ring(14), ...ring(20), ...ring(h - 20), ...ring(h - 14)] : [...ring(16), ...ring(h - 16)]),
      [r, h - 4, 1],
      [r - 4, h, 0.6],
      [0, h],
    ],
    { n, cav: 0.2 },
  );
  O.dev(3);
}

function longcase(O, c) {
  const F = O.fine,
    y1 = 1110,
    h0 = y1 + 36,
    h1 = h0 + 300,
    dy = h0 + 160,
    gx = 112,
    g0 = 560,
    g1 = 1050;
  let wood = null;
  for (const ch of c.kids || []) {
    const s = O.surf(ch);
    if (!s) continue;
    if (ch.fn === 'K.box') {
      const [cx, cy, cz, sx, sy, sz] = ch.a;
      if (!wood && s.id === 40) wood = s;
      O.use(ch);
      if (near(sx, 430) && near(sy, 80)) {
        moulded(
          O,
          cx,
          cy,
          cz,
          sx,
          sy,
          sz,
          F
            ? [
                [0, 0],
                [0, 0.62, 0.6],
                [3, 0.68, 0.8],
                [3, 0.72, 0, 0.6],
                [6, 0.74, 0, 0.6],
                [6, 0.8, 0.3],
                [4, 0.86, 1],
                [6, 0.93, 0.8],
                [10, 1, 0.5],
              ]
            : [
                [0, 0],
                [0, 0.65, 0.8],
                [5, 0.74, 0, 0.6],
                [5, 0.9, 1],
                [10, 1, 0.5],
              ],
        );
        O.dev(5);
        continue;
      }
      if (near(sx, 400) && near(sy, 350)) {
        box(O, cx, cy, cz, sx, sy, sz, 5, { seg: F ? 3 : 1, grain: 1, skip: '-z', cut: F ? 120 : 0 });
        for (const sd of [-1, 1])
          O.at(chain(T(sd * 200, 0, 117), RY(sd * 90)), () =>
            frame(
              O,
              -80,
              150,
              80,
              390,
              0,
              [
                [0, 0, 0, 0.7],
                [0, 3, 0.6],
                [5, 6, 1],
                [10, 3, 0.3, 0.8],
                [12, 0.5, 0, 0.6],
                [20, 0.5, 0, 0.8],
                [40, 4, 0.6],
                [42, 5, 0.8],
              ],
              { fill: true },
            ),
          );
        O.dev(6);
        continue;
      }
      if (near(sx, 43) && near(sy, 640)) {
        box(O, cx, cy, cz, sx, sy, sz, 3, { seg: F ? 3 : 1, grain: 1, skip: '-z', cut: F ? 120 : 0 });
        const sd = Math.sign(cx);
        O.at(chain(T(sd * 155, 0, 95), RY(sd * 90)), () =>
          frame(
            O,
            -62,
            540,
            62,
            1060,
            0,
            [
              [0, 0, 0, 0.7],
              [0, 3, 0.6],
              [4, 5, 1],
              [9, 2, 0.3, 0.8],
              [11, 0.4, 0, 0.6],
              [18, 0.4, 0, 0.8],
              [34, 3.5, 0.6],
              [36, 4.5, 0.8],
            ],
            { fill: true, step: 150 },
          ),
        );
        O.dev(4);
        continue;
      }
      if (near(sx, 224) && near(sz, 164)) {
        box(O, cx, cy, cz, sx, sy, sz, 2.5, { seg: F ? 2 : 1, grain: 0, skip: '-z' });
        if (cy > 800) {
          const nn = 14;
          for (let i = 0; i < nn; i++) {
            const x = mix(-96, 96, i / (nn - 1));
            if (F || i % 2 === 0)
              O.at(T(x, 1074, 189), () =>
                turn(
                  O,
                  [
                    [3, 0, 0, 0.6],
                    [5.5, 4, 0.6],
                    [5.5, 20, 0.6],
                    [3, 24, 0, 0.7],
                  ],
                  { n: F ? 8 : 5, a0: 0, a1: 180, cav: 0 },
                ),
              );
          }
        }
        O.dev(5);
        continue;
      }
      if (near(sx, 370) && near(sy, 300)) {
        box(O, cx, cy, cz, sx, sy, sz, 4, { seg: F ? 3 : 1, grain: 1, skip: '-z' });
        O.dev(5);
        continue;
      }
      if (near(sx, 14)) {
        box(O, cx, cy, cz, sx, sy, sz, 2, { seg: 2, grain: 1 });
        continue;
      }
      O.walk(ch);
      continue;
    }
    if (ch.fn === 'K.lathe') {
      const [prof, n, o = {}] = ch.a;
      O.use(ch);
      const H = prof[prof.length - 1][1];
      if (o.lobes) {
        O.in(ch, () => rosette(O, 20, 12, 13));
        continue;
      }
      if (near(prof[0][0], 14) && near(H, 100)) {
        O.in(ch, () => finial(O, 1));
        continue;
      }
      if (near(prof[0][0], 17) && H > 500) {
        O.in(ch, () => column(O, H, 18, { flutes: 10 }));
        continue;
      }
      if (near(prof[0][0], 15) && near(H, 300)) {
        O.in(ch, () => column(O, H, 16, { flutes: 10, gadroon: true }));
        continue;
      }
      if (near(H, 12) && near(prof[2][0], 17)) {
        O.in(ch, () => {
          turn(
            O,
            [
              [0, -3],
              [18, -3],
              [19, -1, 1],
              [19, 2, 1],
              [16.5, 3, 0, 0.6],
              [17.5, 5, 0.6],
            ],
            { n: F ? 32 : 16 },
          );
          fluted(
            O,
            [
              [17.5, 5, 0.5, 1, 0.3],
              [18.5, 7, 1, 1, 1],
              [17.5, 9, 0.5, 1, 0.3],
            ],
            16,
            { kind: 'reed', depth: 1.6, per: F ? 4 : 3 },
          );
          turn(
            O,
            [
              [17.5, 9],
              [16.5, 10, 0, 0.6],
              [18.5, 11, 1],
              [18.5, 14, 1],
              [0, 15],
            ],
            { n: F ? 32 : 16 },
          );
        });
        O.dev(3);
        continue;
      }
      if (near(H, 130)) {
        O.in(ch, () => weightCyl(O, 21, 130));
        continue;
      }
      if (prof.length > 10 && prof[0][0] === 0) {
        O.in(ch, () => bob(O, 80));
        continue;
      }
      O.walk(ch);
      continue;
    }
    if (ch.fn === 'join.slab') {
      const [pts, z0, d] = ch.a;
      O.use(ch);
      if (s.id === 2) {
        const P = smoothPath(pts, F ? 3 : 2, { crease: 50 });
        rimXY(
          O,
          P,
          z0,
          [
            [0, 0, 0, 0.6],
            [0, d - 2, 0.5],
            [1.5, d, 1],
            [4, d, 0.5],
            [5, d - 1, 0, 0.6],
            [6, d, 0.5],
          ],
          { fill: true },
        );
        O.dev(4);
        continue;
      }
      if (near(z0, 168)) {
        const P = smoothPath(pts, F ? 4 : 2, { crease: 50 });
        rimXY(
          O,
          P,
          z0,
          [
            [0, 0, 0, 0.7],
            [0, d - 2, 0.4],
            [2, d, 0.8],
          ],
          { fill: true, uv: (x, y) => [y, x] },
        );
        O.dev(5);
        continue;
      }
      O.walk(ch);
      continue;
    }
    if (ch.fn === 'p.printDisc') {
      O.in(ch, () => chapter(O, ch.a[0], ch.a[1], 1.6));
      continue;
    }
    if (ch.fn === 'join.rectOut') {
      O.walk(ch);
      if (wood)
        as(O, wood, () => {
          const path = [
            [gx, g0, 190],
            [gx, g1 - 100, 190],
          ];
          for (let i = 1; i <= 10; i++) {
            const a = ((i / 10) * Math.PI) / 2;
            path.push([20 + 93 * Math.cos(a), g1 - 100 + 93 * Math.sin(a), 190]);
          }
          for (let i = 0; i <= 10; i++) {
            const a = Math.PI / 2 + ((i / 10) * Math.PI) / 2;
            path.push([-20 + 93 * Math.cos(a), g1 - 100 + 93 * Math.sin(a), 190]);
          }
          path.push([-gx, g0, 190]);
          sweep(
            O,
            path,
            [
              [-1, -3, 0, 0.6],
              [-1, 2, 0.5],
              [2, 5, 1],
              [5, 4, 0.8],
              [7, 0, 0, 0.6],
            ],
            { up: [0, 0, 1], closed: true, ps: -1 },
          );
        });
      continue;
    }
    O.walk(ch);
  }
  void dy;
  O.dev(8);
}

function bracket(O, c, s = 1) {
  const F = O.fine;
  const body = kids(c, 'join.slab')[0];
  if (!body) return false;
  const brel = O.rel(body);
  O.at(brel, () => {
    for (const ch of c.kids) {
      const sf = O.surf(ch);
      if (!sf) continue;
      O.s = sf;
      if (ch.fn === 'K.lathe') {
        const prof = ch.a[0],
          H = prof[prof.length - 1][1];
        if (near(prof[0][0], 14)) {
          O.in(ch, () => finial(O, 0.5));
          continue;
        }
        O.in(ch, () =>
          turn(
            O,
            [
              [0, -12],
              [6, -12],
              [7, -10, 0.8],
              ...arc(0, -1, 12.5, -55, 50, F ? 7 : 4, 0.6, 1, 10),
              [8, 7, 0, 0.6],
              [10, 8, 0.8],
              [10, 10],
            ],
            { n: F ? 24 : 12 },
          ),
        );
        void H;
        O.dev(3);
        continue;
      }
      if (ch.fn === 'K.box') {
        const [cx, cy, cz, sx, sy, sz] = ch.a;
        if (near(sx, 250)) {
          moulded(O, cx, cy, cz, sx, sy, sz, plinthProf(O, 7), { bottom: true });
          O.dev(5);
          continue;
        }
        if (near(sx, 228)) {
          moulded(O, cx, cy, cz, sx, sy, sz, capProf(O, 6), { bottom: true });
          O.dev(4);
          continue;
        }
        if (near(sx, 160)) {
          moulded(O, cx, cy, cz, sx, sy, sz, plinthProf(O, 8));
          O.dev(4);
          continue;
        }
        if (near(sx, 10)) {
          O.at(T(cx, cy - sy / 2, cz + 1), () => {
            const n = F ? 16 : 8;
            turn(
              O,
              [
                [7, 0],
                [7, 6, 0.8],
                [5, 8, 0, 0.6],
                [6.5, 11, 1],
                [4.8, 14, 0, 0.7],
                [5, 18, 0.4],
              ],
              { n, cav: 0.2 },
            );
            fluted(
              O,
              [
                [5, 18, 0.3, 1, 0],
                [5.4, 24, 0.5, 1, 1],
                [5.6, 80, 0.5, 1, 1],
                [5, 144, 0.5, 1, 1],
                [4.8, 150, 0.3, 1, 0],
              ],
              8,
              { depth: 1.1, per: F ? 4 : 3, kind: 'reed' },
            );
            turn(
              O,
              [
                [4.8, 150, 0, 0.7],
                [6.5, 153, 1],
                [5, 156, 0, 0.6],
                [7, 162, 0.8],
                [7, 168, 0.8],
                [0, 168],
              ],
              { n, cav: 0.2 },
            );
          });
          O.dev(3);
          continue;
        }
        if (sf.id === 2) {
          O.keep(ch);
          continue;
        }
        O.walk(ch);
        continue;
      }
      if (ch.fn === 'join.slab') {
        const [pts, z0, d] = ch.a;
        const P = smoothPath(pts, F ? 3 : 2, { crease: 50 });
        rimXY(
          O,
          P,
          z0,
          F
            ? [
                [5, 0],
                [1, 3, 0.6],
                [0, 8, 0.8],
                [0, 14, 0.6],
                [2.5, 16, 0, 0.6],
                [2.5, 20, 0, 0.6],
                [0, 22, 0.6],
                [0, d - 22, 0.6],
                [2.5, d - 20, 0, 0.6],
                [2.5, d - 16, 0, 0.6],
                [0, d - 14, 0.6],
                [0, d - 8, 0.8],
                [2, d - 3, 1],
                [6, d, 0.5],
              ]
            : [
                [4, 0],
                [0, 6, 0.8],
                [0, d - 8, 0.8],
                [2, d - 3, 1],
                [6, d, 0.5],
              ],
          { fill: true, uv: (x, y) => [y, x] },
        );
        const top = pts.slice(2);
        if (top.length > 4) {
          const inner = top.map(([x, y]) => [x * 0.9, 236 + (y - 230) * 0.86, z0 + d]);
          sweep(
            O,
            inner,
            [
              [-6, 0, 0, 0.6],
              [-6, 4, 0.6],
              [-3, 8, 1],
              [1, 8.5, 1],
              [4, 6, 0.6],
              [5, 3, 0, 0.7],
              [7, 2, 0.6],
              [8, 0, 0, 0.6],
            ],
            { up: [0, 0, 1], ps: -1 },
          );
        }
        for (const sd of [-1, 1])
          O.at(chain(T(sd * 105, 0, 0), RY(sd * 90)), () => {
            frame(
              O,
              -34,
              80,
              34,
              200,
              0,
              [
                [0, 0, 0, 0.7],
                [0, 2, 0.6],
                [3, 4, 1],
                [7, 1, 0, 0.6],
              ],
              {},
            );
          });
        O.dev(6);
        continue;
      }
      if (ch.fn === 'K.tube') {
        handle(O, ch);
        continue;
      }
      O.walk(ch);
    }
  });
  void s;
}

function handle(O, ch) {
  const [pts, r] = ch.a,
    F = O.fine;
  O.in(ch, () => {
    const P = k.resample(smoothPath(pts, 3, { crease: 100 }), F ? 48 : 16);
    tube(
      O,
      P,
      (t) => {
        const m = Math.abs(t - 0.5);
        return r * (0.95 + 0.25 * Math.exp(-((m * 7) ** 2)) + 0.15 * Math.exp(-(((m - 0.16) * 40) ** 2)));
      },
      { n: F ? 12 : 6, up: [0, 0, 1] },
    );
  });
  O.dev(r);
}

function carriage(O, c) {
  const F = O.fine;
  for (const ch of c.kids) {
    const sf = O.surf(ch);
    if (!sf) continue;
    O.s = sf;
    if (ch.fn === 'K.box') {
      const [cx, cy, cz, sx, sy, sz] = ch.a;
      if (sf.id === 2 && near(sx, 10)) {
        O.at(T(cx, 14, cz), () => {
          const n = F ? 20 : 10;
          turn(
            O,
            [
              [6.5, 0],
              [6.5, 5, 0.8],
              [5, 6.5, 0, 0.7],
              [6, 9, 1],
              [4.6, 12, 0, 0.8],
            ],
            { n, cav: 0 },
          );
          fluted(
            O,
            [
              [4.6, 12, 0.3, 1, 0],
              [4.8, 16, 0.5, 1, 1],
              [4.8, 98, 0.5, 1, 1],
              [4.6, 102, 0.3, 1, 0],
            ],
            10,
            { depth: 0.9, per: F ? 4 : 3 },
          );
          turn(
            O,
            [
              [4.6, 102, 0, 0.8],
              [6, 105, 1],
              [5, 107.5, 0, 0.7],
              [6.5, 109, 0.8],
              [6.5, 114],
            ],
            { n, cav: 0 },
          );
        });
        O.dev(3);
        continue;
      }
      if (sf.id === 2 && near(sx, 96)) {
        moulded(O, cx, cy, cz, sx, sy, sz, cy < 50 ? plinthProf(O, 5) : capProf(O, 5), { bottom: true });
        O.dev(3);
        continue;
      }
      if (sf.id === 2) {
        moulded(O, cx, cy, cz, sx, sy, sz, plinthProf(O, 4));
        continue;
      }
      O.keep(ch);
      continue;
    }
    if (ch.fn === 'K.tube') {
      handle(O, ch);
      continue;
    }
    O.walk(ch);
  }
}

function alarm(O, c) {
  const F = O.fine;
  for (const ch of c.kids) {
    if (!O.surf(ch)) continue;
    if (ch.fn === 'K.lathe') {
      const [prof] = ch.a,
        H = prof[prof.length - 1][1];
      O.in(ch, () => {
        if (near(H, 40) && prof.length === 6)
          turn(
            O,
            [
              [0, 0],
              [48, 0],
              [54, 3, 0.8],
              [56, 6, 1],
              [55, 9, 0, 0.7],
              [54, 12],
              [54, 28],
              [55, 31, 0, 0.7],
              [56, 34, 1],
              [54, 38, 0.8],
              [48, 40],
            ],
            { n: F ? 56 : 28 },
          );
        else if (near(H, 26)) {
          turn(
            O,
            [
              [24, 3, 0, 0.5],
              [27, 0, 0.5, 0.7],
              [29, 0.5, 1],
              [29, 2.5, 1],
              [27.5, 4, 0, 0.7],
              ...curve(
                [
                  [27, 5],
                  [24, 14, 0.4],
                  [17, 21, 0.4],
                  [8, 25],
                ],
                F ? 4 : 2,
              ),
              [4, 25.6, 0.5],
              [0, 26],
            ],
            { n: F ? 40 : 20 },
          );
        } else
          spindle(
            O,
            [0, 0, 0],
            [0, H, 0],
            [
              [0, 0],
              [5, 0],
              [5, 0.15, 0.6],
              [3.5, 0.25],
              [3, 0.8],
              [4.5, 0.9, 0.8],
              [4, 1],
              [0, 1.04],
            ],
            { n: F ? 12 : 6 },
          );
      });
      O.dev(3);
      continue;
    }
    if (ch.fn === 'K.tube') {
      handle(O, ch);
      continue;
    }
    O.walk(ch);
  }
}

function drum(O, c) {
  const F = O.fine;
  for (const ch of c.kids) {
    if (!O.surf(ch)) continue;
    if (ch.fn === 'K.box') {
      O.use(ch);
      moulded(O, ...ch.a.slice(0, 6), plinthProf(O, 9));
      O.dev(5);
      continue;
    }
    if (ch.fn === 'K.lathe') {
      O.in(ch, () => {
        const A = new Set(
            O.orig(ch)
              .P.filter((p) => Math.hypot(p[0], p[2]) > 127)
              .map((p) => Math.round((Math.atan2(p[2], p[0]) * 180) / Math.PI + 360) % 360),
          ),
          ns = A.size >= 5 ? A.size : 8;
        const oct = Array.from({ length: ns }, (_, i) => [
          128 * Math.cos((i / ns) * TAU),
          128 * Math.sin((i / ns) * TAU),
        ]);
        rim(
          O,
          oct,
          F
            ? [
                [18, 0],
                [6, 8, 0.6],
                [2, 14, 0.8],
                [2, 36, 0.5],
                [0, 38, 0.8],
                [0, 50, 1],
                [3, 53, 0.5, 0.7],
                [3, 56, 0, 0.6],
                [6, 62, 0.6],
                [10, 68, 0.8],
                [14, 72, 1],
                [20, 72, 0.5],
                [24, 70, 0, 0.6],
                [60, 70],
              ]
            : [
                [18, 0],
                [3, 12, 0.8],
                [0, 40, 0.8],
                [0, 52, 1],
                [4, 56, 0, 0.65],
                [12, 71, 1],
                [22, 71, 0.3, 0.7],
                [60, 70],
              ],
          { fill: true, crease: 20 },
        );
      });
      O.dev(5);
      continue;
    }
    O.walk(ch);
  }
}

function tambour(O, c) {
  const F = O.fine;
  for (const ch of c.kids) {
    if (!O.surf(ch)) continue;
    if (ch.fn === 'K.box') {
      O.use(ch);
      moulded(O, ...ch.a.slice(0, 6), plinthProf(O, 8));
      O.dev(5);
      continue;
    }
    if (ch.fn === 'join.slab') {
      const [pts, z0, d] = ch.a;
      O.use(ch);
      const P = smoothPath(pts, F ? 3 : 2, { crease: 60 });
      rimXY(
        O,
        P,
        z0,
        [
          [5, 0],
          [0, 6, 0.8],
          [0, d - 14, 0.6],
          [3, d - 12, 0, 0.6],
          [3, d - 9, 0, 0.7],
          [4, d - 4, 1],
          [9, d, 0.6],
          [14, d, 0.3],
          [16, d - 2, 0, 0.6],
          [18, d, 0.5],
        ],
        { fill: true },
      );
      O.dev(5);
      continue;
    }
    O.walk(ch);
  }
}

function cuckoo(O, c) {
  const F = O.fine;
  for (const ch of c.kids) {
    const sf = O.surf(ch);
    if (!sf) continue;
    if (ch.fn === 'K.lathe') {
      const rel = O.rel(ch);
      O.in(ch, () =>
        O.at(chain(RZ(0)), () => {
          O.at(SC(1 / 1.6, 1 / 0.8, 1 / 0.4), () => {
            leaf(O, -22, 0, 0, 0, 46, 12, 7, { lobes: F ? 3 : 0 });
            if (F) leaf(O, -10, 0, 2, 0.5, 26, 7, 6);
          });
        }),
      );
      void rel;
      O.dev(6);
      continue;
    }
    if (ch.fn === 'K.box' && sf.id === 40) {
      const [cx, cy, cz, sx, sy, sz] = ch.a;
      O.in(ch, () => {
        box(O, cx, cy - 3, cz, sx, sy - 6, sz, 2, { seg: 1 });
        const rows = 6,
          cols = F ? 7 : 4;
        for (let i = 0; i < rows; i++)
          for (let j = 0; j < cols; j++) {
            const x0 = cx - sx / 2 + (i * sx) / rows,
              w = sz / cols,
              off = (i % 2) * w * 0.5;
            const za = Math.max(cz - sz / 2, cz - sz / 2 + j * w - off),
              zb = Math.min(cz + sz / 2, cz - sz / 2 + (j + 1) * w - off - 1.5);
            if (zb - za < 3) continue;
            const outer = cx > 0 ? 1 : -1,
              xa = x0,
              xb = x0 + sx / rows;
            const ya = cy + sy / 2 + (outer > 0 ? -2 : 3),
              yb = cy + sy / 2 + (outer > 0 ? 3 : -2),
              yb0 = cy;
            const v = (x, y, z, nx, ny, nz, ao) => O.v(x, y, z, nx, ny, nz, x, z, 0.4, ao);
            O.quad(
              v(xa, ya, za, 0, 1, 0, outer > 0 ? 0.6 : 1),
              v(xb, yb, za, 0, 1, 0, outer > 0 ? 1 : 0.6),
              v(xb, yb, zb, 0, 1, 0, outer > 0 ? 1 : 0.6),
              v(xa, ya, zb, 0, 1, 0, outer > 0 ? 0.6 : 1),
            );
            const xe = outer > 0 ? xb : xa,
              ye = outer > 0 ? yb : ya;
            O.quad(
              v(xe, ye, za, outer, 0, 0, 0.8),
              v(xe, yb0, za, outer, 0, 0, 0.6),
              v(xe, yb0, zb, outer, 0, 0, 0.6),
              v(xe, ye, zb, outer, 0, 0, 0.8),
            );
            for (const [z, s] of [
              [za, -1],
              [zb, 1],
            ])
              O.quad(
                v(xa, ya, z, 0, 0, s, 0.8),
                v(xb, yb, z, 0, 0, s, 0.8),
                v(xb, yb0, z, 0, 0, s, 0.6),
                v(xa, yb0, z, 0, 0, s, 0.6),
              );
          }
      });
      O.dev(5);
      continue;
    }
    O.walk(ch);
  }
}

function dial(O, c, x, y, z, r, i) {
  const [bz, disc, hands] = c.kids || [];
  if (!bz || !disc) return false;
  const w = bz.a[0][0][0] / r - 1;
  O.in(bz, () => bezel(O, r, Math.max(w, 0.1), bz.a[0][0][1]));
  const hz = hands ? hands.a[1] : 4;
  O.in(disc, () => chapter(O, disc.a[0], r, clamp(r * 0.03, 1, Math.min(3.2, hz - 0.6))));
  if (hands) O.walk(hands);
}

export const clocks = {
  'shop.longcase': longcase,
  'shop.bracket': bracket,
  'shop.carriage': carriage,
  'shop.alarm': alarm,
  'shop.drum': drum,
  'shop.tambour': tambour,
  'more.cuckoo': cuckoo,
  'shop.dial': dial,
  'f.dialAt': dial,
  'f.clockHands'(O, c, r, z, hh, mmn) {
    const [a, b, hub] = c.kids;
    if (!hub) return false;
    O.in(a, () => hand(O, r * 0.55, r * 0.03));
    O.in(b, () => hand(O, r * 0.85, r * 0.022));
    O.in(hub, () => {
      const q = r * 0.05;
      turn(O, [[q, 0], [q, 4, 0.8], ...arc(0, 4, q, 0, 90, O.fine ? 4 : 2, 0.8, 1, 3)], { n: O.fine ? 16 : 8, cav: 0 });
    });
    O.dev(r * 0.03);
  },
};
export { isMetal, weightCyl, handle };
