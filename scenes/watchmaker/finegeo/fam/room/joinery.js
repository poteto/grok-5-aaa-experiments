import * as k from './kit.js';
import { enrich, moulded, plinthProf, capProf, finial as finialOf, leg } from './clocks.js';
const {
  each,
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
  screw,
  ball,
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
  fillet,
  cavity,
  owner,
  up,
} = k;

function front(O, c, F_, x0, y0, x1, y1, z, t = 20, gap = 0, py = 0) {
  const F = O.fine,
    cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2,
    hw = (x1 - x0) / 2,
    hh = (y1 - y0) / 2;
  const b = O.src,
    l = O.trisOf({ id: c.id, kids: null });
  if (!l.length) return false;
  const i0 = b.I[l[0]];
  const side = kids(c, 'K.box')[0];
  const W = Array.from(b.W.subarray(i0 * 4, i0 * 4 + 4));
  const S = { ...O.surf(c), W, c: [b.C[i0 * 4], b.C[i0 * 4 + 1], b.C[i0 * 4 + 2]] };
  const uv = (x, y) => [x - cx, y - cy - py];
  const m = Math.min(hw, hh) * 2;
  const tall = y1 - y0 > 110 && c.up && c.up.fn === 'shop.bank';
  if (side)
    O.in(side, () => {
      const out = c.up && c.up.fn === 'shop.bank' ? z - c.up.a[5] : 0;
      if (out > 2) box(O, cx, cy, z - t / 2 - 1, hw * 2, hh * 2, t - 2, 0, { skip: '+z-z', grain: 0 });
      else box(O, cx, cy, z - 5, hw * 2, hh * 2, 6, 0, { skip: '+z-z', grain: 0, ao: 0.6 });
    });
  O.s = S;
  O.raw = true;
  const e = clamp(m * 0.055, 2.6, 6.5);
  let P;
  if (tall) {
    P = F
      ? [
          [0, -2.5, 0, 0.6],
          [0.3, 0, 0.5, 0.85],
          ...arc(e * 0.6, 0.6, e * 0.55, 170, 10, 6, 1, 1, e * 0.6),
          [e * 1.2, -0.6, 0, 0.5],
          [e * 1.45, -0.6, 0, 0.55],
          [e * 1.6, 0, 0, 0.9],
        ]
      : [
          [0, -2, 0, 0.6],
          [e * 0.3, e * 0.5, 1],
          [e * 0.8, e * 0.55, 1],
          [e * 1.25, -0.5, 0, 0.5],
          [e * 1.6, 0, 0, 0.9],
        ];
  } else {
    const g = clamp(m * 0.075, 3.5, 9),
      d = clamp(m * 0.04, 2, 4.2),
      a = e * 1.4 + clamp(m * 0.05, 2.5, 7);
    P = F
      ? [
          [0, -2.5, 0, 0.7],
          [0.2, -0.4, 0.5, 0.9],
          ...arc(e * 0.5, 0, e * 0.5, 170, 10, 5, 1, 1, e * 0.5),
          [e * 1.1, -0.5, 0, 0.65],
          [e * 1.4, 0, 0, 0.95],
          [a, 0, 0, 0.95],
          [a + 0.3, -0.6, 0, 0.7],
          ...arc(a + g * 0.5, -0.4, g * 0.45, 170, 10, 5, 1, 1, d),
          [a + g, -0.6, 0, 0.7],
          [a + g + 1.5, 0, 0, 1],
        ]
      : [
          [0, -2, 0, 0.7],
          [e * 0.3, e * 0.4, 1],
          [e * 0.8, e * 0.4, 1],
          [e * 1.2, 0, 0, 0.75],
          [a, 0, 0, 0.8],
          [a + g * 0.5, d * 0.9, 1],
          [a + g, 0, 0, 0.8],
        ];
  }
  frame(O, x0, y0, x1, y1, z, P, { uv, fill: !tall, step: F ? 90 : 0, most: 5 });
  if (tall)
    frame(
      O,
      x0,
      y0,
      x1,
      y1,
      z,
      [
        [e * 1.6, 0, 0, 0.9],
        [9, 0, 0, 0.8],
        [12, 0, 0, 0.6],
      ],
      { uv },
    );
  O.dev(tall ? 3 : 3.5);
}

function fielded(O, c, x0, y0, x1, y1, z, r = 8, fw = 40) {
  const F = O.fine,
    flat = 8;
  fw = Math.min(fw, (x1 - x0) / 3, (y1 - y0) / 3);
  const top = r + 2,
    inner = flat + fw + 3,
    c4 = F ? 6 : 3;
  const bank = c.up && c.up.fn === 'shop.bank';
  let P;
  if (bank) {
    P = F
      ? [
          [-3, 0, 0, 0.55],
          [-3, 3, 0.4, 0.8],
          ...arc(1.5, 4, 4.5, 180, 15, 7, 1, 1, 5),
          [6.5, 2.5, 0, 0.45],
          [9, 1.5, 0, 0.45],
          ...ogeeX(10, 1.8, inner - 3, top - 0.6, c4, 0.3, 0.6, 1),
          [inner - 2, top, 0.9],
          [inner, top, 0.3],
        ]
      : [
          [-3, 0, 0, 0.55],
          [-2.5, 5.5, 0.6],
          [1.5, 9, 1],
          [5.5, 5.5, 0.5, 0.7],
          [8, 1.5, 0, 0.45],
          [inner - 3, top - 0.5, 0.6],
          [inner, top, 0.3],
        ];
  } else {
    const q = Math.min(4, fw * 0.12);
    P = F
      ? [
          [0, 0, 0, 0.55],
          [flat, 0, 0, 0.8],
          [flat + 1, 1.2, 0.3, 0.85],
          ...ogeeX(flat + 1.5, 1.2, flat + fw - q, r * 0.8, 8, 0.2, 0.85, 1),
          [flat + fw - q * 0.6, r * 0.8 - 1.2, 0, 0.55],
          [flat + fw - q * 0.2, r * 0.8 - 1.2, 0, 0.55],
          [flat + fw, r + 0.6, 0.8],
          ...arc(flat + fw + 1.6, r + 0.6, 1.6, 180, 60, 4, 1, 1, 1.8),
          [inner + 0.5, top, 0.3],
        ]
      : [
          [0, 0, 0, 0.55],
          [flat, 0, 0, 0.8],
          [flat + fw * 0.5, r * 0.45, 0.2],
          [flat + fw - q, r * 0.8, 0.5],
          [flat + fw - q * 0.4, r * 0.8 - 1.2, 0, 0.55],
          [flat + fw + 1, top + 0.3, 1],
          [inner + 0.5, top, 0.3],
        ];
  }
  const w = x1 - x0,
    h = y1 - y0;
  frame(O, x0, y0, x1, y1, z, P, {
    fill: true,
    uv: (x, y) => [y - y0, x - x0 + w * 0],
    step: F && h > 200 ? 120 : 0,
    most: 6,
  });
  O.dev(Math.max(3, r * 0.6));
}

function refine(O, prof, ps) {
  const F = O.fine;
  let P = k.clean(prof.map((p) => [p[0], p[1], p[2] || 0, p[3] ?? 1]));
  let ext = 0;
  for (const p of P) ext = Math.max(ext, Math.abs(p[0]), Math.abs(p[1]));
  if (F) {
    P = smoothPath(P, 3, { crease: 48 });
    const Q = ps > 0 ? P : P.slice().reverse();
    let R = fillet(Q, clamp(ext * 0.03, 0.4, 1.5), 2, { min: 0.6 });
    if (ps < 0) R = R.reverse();
    P = R.map((p) => [p[0], p[1], p[2] || 0, p[3] ?? 1]);
  }
  return cavity(P, ps, clamp(ext * 0.25, 3, 16), 0.5);
}

function glazingBar(O, hw, d) {
  const F = O.fine,
    c = F ? 5 : 2;
  const h = [
    [hw + 4, -6, 0, 0.6],
    [hw + 4, 0, 0.3, 0.8],
    [hw + 1, 1.5, 0.5],
    [hw + 0.5, 3, 0, 0.6],
    [hw - 0.5, 3.5, 0, 0.6],
    ...ogee(hw - 0.5, 4, hw * 0.5, d - 7, c, 0.3, 0.75, 1),
    [hw * 0.42, d - 6.5, 0, 0.6],
    [hw * 0.42, d - 5, 0, 0.7],
    ...arc(0, d - 4.5, hw * 0.5, -20, 90, c, 0.9, 1, 5),
  ];
  return [...h.map(([x, y, e, a]) => [-x, y, e, a]), ...h.slice(0, -1).reverse()];
}

function sweepH(O, c, path, prof, o = {}) {
  const F = O.fine,
    own = owner(c),
    m = prof.length;
  let area = 0;
  for (let i = 0; i < m; i++) {
    const a = prof[i],
      b = prof[(i + 1) % m];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const ps = o.ps ?? (area > 0 ? 1 : -1);
  let P = enrich(O, prof),
    dev = 3;
  let w = 0,
    h = 0,
    lo = 0;
  for (const p of prof) {
    w = Math.max(w, p[0]);
    h = Math.max(h, p[1]);
    lo = Math.min(lo, p[1]);
  }
  const c5 = F ? 6 : 3;
  if (P) dev = 4;
  else if (m === 20 && near(prof[0][0], -prof[19][0])) {
    P = glazingBar(O, prof[17][0], h);
    dev = 3;
  } else if (own === 'gen.casements' && m === 4) {
    P = [
      [0, 0, 0.6, 0.8],
      ...arc(1.5, -1.5, 1.5, 120, 0, c5 - 1, 1),
      [2.8, -4, 0, 0.7],
      [4.6, -12, 0.3, 0.9],
      [6, -18, 0, 0.8],
    ];
    dev = 2;
  } else if (own === 'gen.casements' && m === 7) {
    P = [[-7, 0, 0, 0.7], [-7, 4, 0.5], ...arc(0, 5, 6.5, 180, 0, c5 + 2, 1, 1, 7), [7, 4, 0.5], [7, 0, 0, 0.7]];
    dev = 2;
  } else if (m === 10 && prof[0][0] === 0 && near(prof[1][0], w * 0.2) && near(prof[2][1], h * 0.15)) {
    P = [
      [0, 0],
      [w * 0.18, 0, 0, 0.7],
      [w * 0.18, h * 0.08, 0.6],
      ...arc(w * 0.18, h * 0.14, h * 0.06, -90, 90, c5, 1),
      [w * 0.16, h * 0.22, 0, 0.55],
      ...ogee(w * 0.2, h * 0.24, w * 0.78, h * 0.62, c5 + 2, 0.3, 0.7, 1),
      [w * 0.86, h * 0.64, 0.6, 0.8],
      [w * 0.86, h * 0.68, 0, 0.6],
      [w, h * 0.7, 0.8],
      [w, h * 0.86, 1],
      [w * 0.95, h * 0.9, 0, 0.7],
      [w * 0.97, h * 0.95, 0.8],
      [w * 0.9, h, 0.5],
      [0, h],
    ];
    dev = 6;
  } else if (m === 11 && prof[0][1] === 0 && near(prof[6][0], w) && near(prof[6][1], h * 0.5) && near(prof[2][1], 0)) {
    P = [
      [0, 0, 0, 0.7],
      [w * 0.3, 0, 0.3, 0.8],
      ...arc(w * 0.35, h * 0.14, h * 0.12, -90, 90, c5 - 1, 0.8).map(([x, y, e]) => [
        w * 0.35 + (x - w * 0.35) * 0.8,
        y,
        e,
      ]),
      [w * 0.3, h * 0.28, 0, 0.55],
      ...arc(w * 0.3, h * 0.64, h * 0.36, -90, 90, c5 + 2, 1).map(([x, y, e]) => [
        w * 0.3 + ((x - w * 0.3) * w * 0.7) / (h * 0.36),
        y,
        e,
      ]),
      [0, h],
    ];
    dev = 3;
  } else if (m === 13 && prof[0][0] === 0 && near(prof[1][0], w) && near(prof[2][1], h * 0.2)) {
    P = [
      [0, 0],
      [w, 0, 0.3, 0.8],
      [w, h * 0.14, 1],
      [w * 0.9, h * 0.18, 0, 0.6],
      ...ogee(w * 0.92, h * 0.22, w * 0.3, h * 0.78, c5 + 2, 0.3),
      [w * 0.26, h * 0.8, 0, 0.6],
      ...arc(w * 0.24, h * 0.88, h * 0.08, -80, 90, c5 - 1, 1),
      [w * 0.2, h],
      [0, h],
    ];
    dev = 3;
  } else if (m === 6 && own === 'gen.shell') {
    P = [
      [0, 0],
      [8, 0, 0.5, 0.8],
      ...arc(8, 5, 5, -90, 90, c5, 1),
      [7, 11, 0, 0.6],
      ...ogee(9, 12, 21, 30, c5 + 1, 0.4, 0.7, 1),
      [23, 31, 1],
      [23, 38, 0.8],
      [0, 38],
    ];
    dev = 4;
  } else if (m === 10 && near(prof[0][1], 0) && lo < 0 && near(prof[1][0], w * 0.15)) {
    const d = -prof[8][1];
    P = [
      [0, 0, 0.8],
      [w * 0.12, 0, 0.8],
      [w * 0.14, -d * 0.18, 0, 0.6],
      ...arc(w * 0.14, -d * 0.75, 1, 90, 0, c5, 0.5).map(([x, y, e]) => [
        w * 0.14 + (x - w * 0.14) * w * 0.6,
        -d * 0.75 + (y + d * 0.75) * d * 0.57,
        e,
      ]),
      [w * 0.78, -d * 0.8, 0, 0.55],
      ...arc(w * 0.9, -d * 0.85, w * 0.12, 180, 0, c5 - 1, 0.9, 1, d * 0.2),
      [w * 1.02, -d - 4, 0, 0.6],
    ];
    dev = 2.5;
  } else {
    if (O.piece.area < 30) return false;
    P = refine(O, prof, ps);
    dev = 2;
  }
  let path2 = path;
  if (path.length > 6 && !o.closed) path2 = smoothPath(path, F ? 2 : 1, { crease: 40 });
  sweep(O, path2, P, { ...o, ps, step: F ? 160 : 0, most: 8 });
  O.dev(dev);
}

export function knob(O, r) {
  const F = O.fine,
    wood = O.s.id !== 2,
    n = F ? (r > 9 ? 24 : 18) : 10;
  if (wood) {
    turn(
      O,
      F
        ? [
            [r * 0.85, 0, 0, 0.6],
            [r * 0.85, r * 0.12, 0.6],
            [r * 0.55, r * 0.3, 0, 0.6],
            [r * 0.45, r * 0.6, 0, 0.6],
            [r * 0.6, r * 0.7, 0.6, 0.8],
            [r * 0.5, r * 0.8, 0, 0.6],
            ...curve(
              [
                [r * 0.55, r * 0.9, 0, 0.7],
                [r * 0.95, r * 1.15, 0.6],
                [r * 1.02, r * 1.4, 1],
                [r * 0.85, r * 1.68, 0.8],
              ],
              3,
            ),
            [r * 0.62, r * 1.74, 0, 0.6],
            [r * 0.55, r * 1.82, 0.8],
            [r * 0.3, r * 1.92, 0.6],
            [0, r * 1.95, 0.5],
          ]
        : [
            [r * 0.8, 0, 0, 0.6],
            [r * 0.48, r * 0.5, 0, 0.6],
            [r * 0.6, r * 0.95, 0, 0.7],
            [r, r * 1.3, 1],
            [r * 0.85, r * 1.68, 0.8],
            [r * 0.4, r * 1.9, 0.6],
            [0, r * 1.95],
          ],
      { n, cav: 0.2 },
    );
  } else {
    if (F) {
      turn(
        O,
        [
          [r * 0.92, 0, 0, 0.6],
          [r * 0.92, r * 0.1, 0.8],
          [r * 0.84, r * 0.2, 0.8],
          [r * 0.72, r * 0.22, 0, 0.6],
          [r * 0.7, r * 0.36, 0.8],
          [r * 0.45, r * 0.45, 0, 0.55],
          [r * 0.4, r * 0.8, 0, 0.6],
          [r * 0.55, r * 0.9, 0.6, 0.8],
          [r * 0.5, r * 1.0, 0, 0.6],
        ],
        { n, cav: 0 },
      );
      fluted(
        O,
        [
          [r * 0.55, r * 1.0, 0, 0.7, 0.5],
          [r * 0.95, r * 1.18, 0.6, 0.9, 1],
          [r * 1.05, r * 1.38, 1, 1, 1],
          [r * 0.95, r * 1.58, 1, 1, 0.6],
        ],
        12,
        { kind: 'reed', depth: r * 0.06, per: 3, dark: 0.35 },
      );
      turn(
        O,
        [
          [r * 0.95, r * 1.58, 1],
          [r * 0.75, r * 1.72, 0.8],
          [r * 0.55, r * 1.74, 0, 0.6],
          [r * 0.45, r * 1.86, 1],
          [r * 0.2, r * 1.95, 0.8],
          [0, r * 1.97, 0.8],
        ],
        { n: 36 > n ? n : n, cav: 0 },
      );
    } else
      turn(
        O,
        [
          [r * 0.92, 0, 0.3, 0.7],
          [r * 0.85, r * 0.2, 0.8],
          [r * 0.45, r * 0.4, 0, 0.55],
          [r * 0.45, r * 0.95, 0, 0.6],
          [r * 1.02, r * 1.3, 1],
          [r * 0.85, r * 1.65, 0.9],
          [r * 0.4, r * 1.88, 0.8],
          [0, r * 1.95],
        ],
        { n, cav: 0 },
      );
  }
  O.dev(Math.max(2.5, r * 0.3));
}

function bail(O, c, x, y, z, w = 90) {
  const F = O.fine,
    tb = kids(c, 'K.tube')[0];
  if (!tb) return false;
  O.use(tb);
  for (const s of [-1, 1])
    O.at(mm(T(x + (s * w) / 2, y, z), XY), () => {
      if (F) {
        fluted(
          O,
          [
            [14, 0, 0, 0.6, 1],
            [14, 1.5, 0.8, 0.9, 1],
            [11, 3, 0.8, 1, 0.8],
            [7, 3.5, 0, 0.6, 0.2],
          ],
          10,
          { kind: 'reed', depth: 1.6, per: 4 },
        );
        turn(
          O,
          [
            [7.5, 3, 0, 0.6],
            [6, 5, 0.8],
            [4, 6.5, 0, 0.6],
            [3.8, 10, 0, 0.8],
            [5.5, 12, 0.8],
            ...arc(0, 14, 5.8, -20, 90, 5, 1),
          ],
          { n: 18, cav: 0 },
        );
      } else
        turn(
          O,
          [
            [14, 0, 0.3, 0.7],
            [13, 2, 0.8],
            [6, 4, 0, 0.6],
            [4, 10, 0, 0.7],
            [6, 14, 1],
            [0, 19, 1],
          ],
          { n: 10, cav: 0 },
        );
    });
  const pts = k.resample(smoothPath(tb.a[0], 3, { crease: 90 }), F ? 56 : 20);
  tube(
    O,
    pts,
    (t) => {
      const m = Math.abs(t - 0.5);
      return (
        2.8 +
        2.8 * Math.exp(-((m * 9) ** 2)) +
        (F
          ? 1.3 * Math.exp(-(((m - 0.13) * 45) ** 2)) + 0.9 * Math.exp(-(((m - 0.3) * 40) ** 2))
          : 0.6 * Math.exp(-(((m - 0.13) * 25) ** 2))) +
        0.8 * sstep(0.42, 0.5, m)
      );
    },
    { n: F ? 10 : 6, up: [0, 0, 1], caps: false },
  );
  O.dev(3.5);
}

function labelHolder(O, cx, cy, z, w, h, card, lift = 2.5) {
  const F = O.fine,
    x0 = cx - w / 2,
    x1 = cx + w / 2,
    y0 = cy - h / 2,
    y1 = cy + h / 2,
    b = 4.6;
  const top = lift + 1.8;
  frame(
    O,
    x0 - 1,
    y0 - 1,
    x1 + 1,
    y1 + 1,
    z,
    F
      ? [
          [0, 0, 0, 0.7],
          [0, 1.5, 0.7, 0.9],
          [1, top - 0.8, 1],
          [2.6, top, 1],
          [b - 0.6, top - 0.5, 0.9],
          [b + 0.4, lift - 0.3, 0.3, 0.7],
        ]
      : [
          [0, 0, 0.3, 0.7],
          [0.8, top - 0.6, 1],
          [2.8, top, 1],
          [b + 0.4, lift - 0.3, 0.4, 0.75],
        ],
    {},
  );
  if (card) {
    const f = find(card, 'K.face')[0];
    if (f) {
      const pr = k.printOf(O, f),
        rel = O.rel(f);
      O.use(f);
      O.at(rel, () => {
        const dz = z + lift - rel[11];
        const nu = F ? 6 : 1,
          nv = F ? 2 : 1;
        sheet(O, nu, nv, (i, j) => {
          const u = i / nu,
            v = j / nv,
            q = pr.at(u, v);
          return [(u - 0.5) * pr.w, (v - 0.5) * pr.h, dz + 0.6 * Math.sin(u * Math.PI), 1, 1, q[0], q[1]];
        });
      });
    } else O.keep(card);
  }
  O.dev(3);
}

function cupPull(O, c, x, y, z, w = 70) {
  const F = O.fine,
    [cup, plate, card] = c.kids;
  if (!card) return false;
  O.use(cup);
  const R = w / 2,
    H = w * 0.66 * 0.55,
    D = R * 0.5;
  const half = (rr, n) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI;
      return [x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.55];
    });
  const n = F ? 24 : 12;
  rimXY(O, half(R * 1.05, n), z, [
    [0, 0, 0, 0.6],
    [0, 1.5, 0.8],
    [1.5, 2.5, 1],
    [8, 2.5, 0, 0.6],
  ]);
  const nv = F ? 8 : 4;
  sheet(O, n, nv, (i, j) => {
    const a = (i / n) * Math.PI,
      t = j / nv,
      b = (t * Math.PI) / 2;
    const rr = Math.cos(b),
      lip = j === 0 ? 1.06 : 1;
    const rib = F && j > 0 && j < nv ? 1 + 0.03 * Math.cos(a * 12) : 1;
    return [
      x + Math.cos(a) * R * 0.86 * rr * lip * rib,
      y + Math.sin(a) * H * rr * lip * rib,
      z + 2 + Math.sin(b) * D * 1.1,
      j === nv ? 1 : 0.85 + 0.15 * t,
      1,
      a * R,
      t * D,
      j < 2 ? 1 : 0.3,
    ];
  });
  as(O, { ...O.s, c: tint(O.s.c, 0.25) }, () =>
    sheet(
      O,
      n,
      1,
      (i, j) => {
        const a = (i / n) * Math.PI;
        return [x + Math.cos(a) * R * 0.9, y + 1 + j * 3, z + 2 + D * 1.1 * (1 - j * 0.1), 0.4];
      },
      { flip: true },
    ),
  );
  if (F) for (const s of [-1, 1]) screw(O, x + s * R * 0.97, y + 3, z + 2, 1.8);
  O.use(plate);
  labelHolder(O, plate.a[0], plate.a[1], z, plate.a[3], plate.a[4], card, 2);
  O.dev(4);
}

function hinge(O, c, x, y, z, h = 70, r = 5) {
  const F = O.fine,
    n = F ? 16 : 8,
    kn = 5,
    p = h / kn;
  O.at(T(x, y, z), () => {
    const P = [
      [0, -r],
      [r * 0.7, -r * 0.6, 0.8],
      [r, 0, 0.8],
    ];
    for (let i = 0; i < kn; i++) {
      const a = i * p,
        b = a + p;
      if (F) P.push([r * 0.8, a + 0.1, 0, 0.5], [r, a + 0.8, 0.8], [r, b - 0.8, 0.8], [r * 0.8, b - 0.1, 0, 0.5]);
      else P.push([r, a + 0.6, 0.6], [r * 0.85, b, 0, 0.5]);
    }
    P.push([r, h, 0.8], [r * 0.7, h + r * 0.6, 0.8], [0, h + r]);
    turn(O, P, { n, cav: 0 });
  });
  O.dev(3);
}

function escutcheon(O, c, x, y, z, s = 1) {
  const F = O.fine,
    [pl, ...rest] = c.kids;
  O.use(pl);
  const half = curve(
    [
      [0, -13],
      [4.5, -10.5],
      [7.4, -3],
      [7.6, 4],
      [5, 10.5],
      [0, 13],
    ],
    F ? 3 : 2,
  ).map(([a, b]) => [a * s, b * s]);
  const poly = [
    ...half,
    ...half
      .slice(1, -1)
      .reverse()
      .map(([a, b]) => [-a, b]),
  ].map(([a, b]) => [x + a, y + b]);
  rimXY(
    O,
    poly,
    z,
    [
      [0, 0, 0, 0.6],
      [0, 1.2, 0.8],
      [1.2, 2.2, 1],
      [2.6, 2.2, 0.5],
      [3.2, 1.6, 0, 0.6],
    ],
    { fill: true, fillAo: 0.9 },
  );
  void rest;
  as(O, plainM(O, [0.01, 0.01, 0.01]), () => {
    const key = [
      ...arc(x, y + 2 * s, 3 * s, -60, 240, F ? 12 : 6).map((p) => [p[0], p[1]]),
      [x - 2 * s, y - 7 * s],
      [x + 2 * s, y - 7 * s],
    ];
    slabXY(O, key, z + 1.5, 0.5, 0, {});
  });
  if (F) for (const d of [-10, 9.5]) screw(O, x, y + d * s, z + 1.6, 1.3, { n: 6 });
  O.dev(3);
}

function bank(O, c) {
  const L = c.kids || [];
  for (let i = 0; i < L.length; i++) {
    const ch = L[i];
    if (ch.fn === 'K.box' && ch.st.id === 2 && near(ch.a[5], 2) && L[i + 1] && L[i + 1].fn === 'p.printQuad') {
      if (!O.has(ch)) continue;
      O.use(ch);
      labelHolder(O, ch.a[0], ch.a[1], ch.a[2] - 1, ch.a[3], ch.a[4], L[i + 1], 2.5);
      i++;
      continue;
    }
    if (ch.fn === 'K.lathe' && ch.a[0].length === 6 && near(ch.a[0][5][1], ch.a[0][3][0] * 1.9)) {
      if (O.has(ch)) O.in(ch, () => knob(O, ch.a[0][3][0]));
      continue;
    }
    if (ch.fn === 'K.box' && ch.st.id === 40) {
      if (!O.has(ch)) continue;
      const [cx, cy, cz, sx, sy, sz] = ch.a;
      O.use(ch);
      if (near(sx, 8) && sz > 30) {
        box(O, cx, cy, cz, sx, sy, sz, 2.5, { seg: O.fine ? 2 : 1, grain: 2, bands: false, skip: '-y' });
        O.dev(2);
        continue;
      }
      if (near(sz, 17)) {
        if (O.fine) {
          const hz = sx > sy;
          O.at(chain(T(cx, cy, cz + sz / 2), hz ? I0 : RZ(90)), () => {
            const l = (hz ? sx : sy) / 2,
              w = (hz ? sy : sx) / 2;
            sweep(
              O,
              [
                [-l, 0, 0],
                [l, 0, 0],
              ],
              [
                [-w, -6, 0, 0.4],
                [-w, -1, 0, 0.6],
                [-w * 0.5, 0.8, 0.5, 0.9],
                [w * 0.5, 0.8, 0.5, 0.9],
                [w, -1, 0, 0.6],
                [w, -6, 0, 0.4],
              ],
              { up: [0, 0, 1], ps: -1 },
            );
          });
        } else O.keep(ch);
        continue;
      }
    }
    return false;
  }
}
const I0 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

export function beadBoard(O, cx, cy, cz, sx, sy, sz, o = {}) {
  const F = O.fine,
    x0 = cx - sx / 2,
    x1 = cx + sx / 2,
    y0 = cy - sy / 2,
    y1 = cy + sy / 2,
    zf = cz + sz / 2,
    zb = cz - sz / 2;
  const b = clamp(sx * 0.09, 5, 11);
  const P = F
    ? [
        [-1, -7, 0, 0.4],
        [-0.5, -3.5, 0, 0.6],
        ...arc(b / 2, -3.5, b / 2, 180, 20, 5, 0.8, 1, 4.5),
        [b + 0.8, -5, 0, 0.4],
        [b + 3.5, -5, 0, 0.4],
        [b + 4.2, -0.8, 0.3, 0.8],
        [b + 5.5, 0, 0.5],
        [sx * 0.5, 0.6, 0],
        [sx - 4, 0, 0.3],
        [sx - 1, -1.5, 0.6, 0.9],
        [sx + 0.5, -4.5, 0, 0.6],
        [sx + 1, -7, 0, 0.4],
      ]
    : [
        [-1, -7, 0, 0.4],
        [0, -2, 0.4, 0.8],
        [b / 2, 1, 0.8],
        [b, -2, 0.3, 0.8],
        [b + 2, -5, 0, 0.4],
        [b + 5, 0, 0.4],
        [sx - 3.5, 0, 0.3],
        [sx + 0.5, -4, 0.3, 0.6],
        [sx + 1, -7, 0, 0.4],
      ];
  const nv = clamp(Math.ceil(sy / (F ? 130 : 260)), 1, 10);
  const prof = P.map(([x, d, e, a]) => [x, d, e, a ?? 1]);
  const cuts = [];
  for (let j = 0; j <= nv; j++) cuts.push([x0, mix(y0, y1, j / nv), zf]);
  sweep(O, cuts, prof, { up: [0, 0, 1], ps: -1, v0: 2 * 137 + 61 - sx / 2 });
  if (o.sides) box(O, cx, cy, (zb + zf - 6) / 2, sx, sy, Math.max(1, sz - 6), 0, { skip: '+z-z', grain: 1 });
  void x1;
  O.dev(3.5);
}

export function shelf(O, cx, cy, cz, sx, sy, sz) {
  const F = O.fine,
    d = Math.min(8, sy * 0.35);
  box(O, cx, cy, cz - d / 2, sx, sy, sz - d, 0, { skip: '+z-z', grain: 0, cut: F ? 200 : 0, most: 6 });
  const h = sy,
    c = F ? 5 : 2;
  const P = [
    [0, 0, 0.3, 0.9],
    [d * 0.6, 0, 0.6],
    [d * 0.6, h * 0.02, 0.6],
    ...arc(d * 0.6, h * 0.15, h * 0.13, -90, 60, c, 0.8).map(([x, y, e]) => [
      d * 0.6 + ((x - d * 0.6) * d * 0.4) / (h * 0.13),
      y,
      e,
    ]),
    [d * 0.6, h * 0.3, 0.2, 0.75],
    [d, h * 0.36, 0.7],
    [d, h * 0.8, 0.7],
    ...arc(d * 0.5, h * 0.8, h * 0.2, 0, 90, c, 1).map(([x, y, e]) => [
      d * 0.5 + ((x - d * 0.5) * d * 0.5) / (h * 0.2),
      y,
      e,
    ]),
    [0, h, 0.5],
  ];
  sweep(
    O,
    [
      [cx - sx / 2, cy - sy / 2, cz + sz / 2 - d],
      [cx + sx / 2, cy - sy / 2, cz + sz / 2 - d],
    ],
    P,
    { ps: 1, step: F ? 200 : 0, most: 6, caps: true },
  );
  O.dev(3.5);
}

export function stile(O, cx, cy, cz, sx, sy, sz, o = {}) {
  const F = O.fine;
  box(O, cx, cy, cz, sx, sy, sz, 2, { seg: F ? 2 : 1, grain: 1, skip: '-z', cut: F ? 160 : 0, most: 6 });
  const zf = cz + sz / 2,
    n = o.n || (sx > 40 ? 3 : 2),
    w = (sx - 8) / n,
    stop = o.stop || Math.min(60, sy * 0.1);
  for (let i = 0; i < n; i++) {
    const x = cx - sx / 2 + 4 + w * (i + 0.5),
      r = w * 0.42;
    O.at(chain(T(x, cy - sy / 2 + stop, zf - r * 0.3), SC(1, 1, 0.6)), () => {
      const L = sy - 2 * stop;
      turn(
        O,
        [
          [0, 0, 0, 0.6],
          [r * 0.8, r * 0.5, 0.5, 0.8],
          [r, r * 1.3, 0.7],
          [r, L / 2, 0.7],
          [r, L - r * 1.3, 0.7],
          [r * 0.8, L - r * 0.5, 0.5, 0.8],
          [0, L, 0, 0.6],
        ],
        { n: F ? 8 : 4, a0: 0, a1: 180, cav: 0 },
      );
    });
  }
  O.dev(3.5);
}

function cabinet(O, c, w, h, d, o = {}) {
  const F = O.fine;
  for (const ch of c.kids) {
    if (!O.has(ch)) continue;
    if (ch.fn === 'K.lathe') {
      const base = ch.a[0][ch.a[0].length - 1][1];
      O.in(ch, () =>
        turn(
          O,
          [
            [0, 0],
            [20, 0],
            [22, 4, 0.5],
            [22, 10, 0.6, 0.8],
            [19, 12, 0, 0.6],
            ...curve(
              [
                [22, 14, 0, 0.8],
                [34, base * 0.3, 0.6],
                [36, base * 0.45, 0.8],
                [28, base * 0.68, 0.3],
                [24, base * 0.76, 0, 0.6],
              ],
              F ? 3 : 2,
            ),
            ...arc(26, base * 0.82, base * 0.05, -80, 80, F ? 4 : 2, 1),
            [27, base * 0.88, 0, 0.6],
            [36, base * 0.92, 0.8],
            [36, base],
          ],
          { n: F ? 28 : 14, cav: 0.2 },
        ),
      );
      O.dev(6);
      continue;
    }
    if (ch.fn === 'K.box' && near(ch.a[3], 30)) {
      O.use(ch);
      stile(O, ...ch.a.slice(0, 6));
      continue;
    }
    if (ch.fn === 'join.slab') {
      const [pts, z0, dd] = ch.a;
      O.use(ch);
      const P = smoothPath(pts, F ? 3 : 2, { crease: 50 });
      rimXY(
        O,
        P,
        z0,
        [
          [0, 0],
          [0, dd - 3, 0.5],
          [2, dd, 1],
          [5, dd, 0.6],
          [7, dd - 2.5, 0, 0.55],
          [9, dd - 2.5, 0, 0.6],
          [11, dd - 1, 0.4],
        ],
        { fill: true },
      );
      O.dev(4);
      continue;
    }
    return false;
  }
}

function hutch(O, c) {
  const F = O.fine;
  for (const ch of c.kids) {
    if (!O.has(ch)) continue;
    if (ch.fn === 'K.box') {
      const [cx, cy, cz, sx, sy, sz] = ch.a;
      O.use(ch);
      if (near(sz, 12)) {
        beadBoard(O, cx, cy, cz, sx, sy, sz);
        continue;
      }
      if (near(sy, 24)) {
        shelf(O, cx, cy, cz, sx, sy, sz);
        continue;
      }
    }
    if (ch.fn === 'K.lathe' && near(ch.a[0][0][0], 14)) {
      O.in(ch, () => finialOf(O, 1));
      continue;
    }
    if (ch.fn === 'join.slabZY') {
      const ex = ch.kids[0];
      O.in(ex, () => {
        const P = smoothPath(ex.a[0], F ? 3 : 2, { crease: 50 });
        prism(O, P, 0, ex.a[1], 4, { k: F ? 3 : 1, both: true, bottom: true, swap: true });
      });
      O.dev(3);
      continue;
    }
    if (ch.fn === 'join.slab') {
      const [pts, z0, dd] = ch.a;
      O.use(ch);
      rimXY(
        O,
        pts,
        z0,
        [
          [0, 0],
          [0, dd - 4, 0.5],
          [3, dd, 1],
          [8, dd, 0.6],
          [11, dd - 4, 0, 0.55],
        ],
        { fill: true, fillAo: 0.9 },
      );
      O.dev(7);
      continue;
    }
    return false;
  }
}

function bench(O, c) {
  const F = O.fine;
  for (const ch of c.kids) {
    if (!O.has(ch)) continue;
    if (ch.fn === 'K.lathe') {
      const p = ch.a[0];
      O.in(ch, () => leg(O, p[p.length - 1][1], p[0][0]));
      continue;
    }
    if (ch.fn === 'K.box') {
      const [cx, cy, cz, sx, sy, sz] = ch.a;
      O.use(ch);
      if (near(sx, 64) && near(sz, 64)) {
        box(O, cx, cy, cz, sx, sy, sz, 4, { seg: F ? 3 : 1, grain: 1 });
        for (let i = 0; i < 4; i++)
          O.at(chain(T(cx, cy, cz), RY(i * 90), T(0, 0, 32)), () =>
            frame(
              O,
              -20,
              -44,
              20,
              44,
              0,
              [
                [0, 0, 0, 0.7],
                [1, 2.5, 0.8],
                [4, 3, 1],
                [7, 0.5, 0, 0.55],
              ],
              {},
            ),
          );
        O.dev(3);
        continue;
      }
      if (near(sy, 40) && sz > 100) {
        box(O, cx, cy, cz, sx, sy, sz, 5, { seg: F ? 4 : 2, grain: 0, cut: F ? 140 : 0, most: 6 });
        O.dev(3);
        continue;
      }
      if (sy <= 40 && Math.max(sx, sz) > 150) {
        box(O, cx, cy, cz, sx, sy, sz, 6, { seg: F ? 1 : 1, grain: sx > sz ? 0 : 2 });
        O.dev(3);
        continue;
      }
    }
    return false;
  }
}

function stool(O, c, h = 620) {
  const F = O.fine;
  for (const ch of c.kids) {
    if (!O.has(ch)) continue;
    if (ch.fn === 'K.lathe' && ch.a[0].length === 7) {
      O.in(ch, () => {
        const n = F ? 72 : 36;
        turn(
          O,
          F
            ? [
                [0, 0],
                [150, 0],
                [160, 2, 0.5],
                [166, 6, 0.8],
                [165, 9, 0, 0.6],
                [171, 13, 0.8],
                ...arc(160, 22, 12, -50, 60, 6, 1, 1, 12),
                [162, 35, 0.8],
                [154, 40, 0.6],
                [140, 40.5, 0.3],
                [136, 39, 0, 0.7],
                [132, 40, 0.4],
                ...curve(
                  [
                    [120, 39.5],
                    [60, 34.5],
                    [0, 33],
                  ],
                  4,
                ),
              ]
            : [
                [0, 0],
                [158, 0],
                [166, 7, 0.8],
                [165, 10, 0, 0.6],
                [172, 18, 1],
                [170, 30, 1],
                [156, 40, 0.6],
                [110, 39],
                [0, 33],
              ],
          { n, cav: 0.2, uv: 'around' },
        );
      });
      O.dev(4);
      continue;
    }
    if (ch.fn === 'K.tube') {
      const pts = ch.a[0],
        a = pts[0],
        b = pts[pts.length - 1];
      O.use(ch);
      spindle(
        O,
        a,
        b,
        [
          [18, 0],
          [19, 0.05],
          [23, 0.07, 0.8],
          [23, 0.09, 0.8],
          [19, 0.1, 0, 0.6],
          ...curve(
            [
              [20, 0.11],
              [24.5, 0.2, 0.7],
              [21, 0.27, 0.4],
              [16.5, 0.31, 0, 0.7],
            ],
            F ? 3 : 1,
          ),
          [20, 0.325, 1],
          [20, 0.34, 1],
          [16.5, 0.35, 0, 0.6],
          ...curve(
            [
              [17, 0.36],
              [19.5, 0.55, 0.5],
              [19, 0.66, 0.5],
              [16, 0.85],
              [14, 0.95],
            ],
            F ? 3 : 1,
          ),
          [16, 0.96, 0.8],
          [14, 0.975, 0, 0.7],
          [14, 1],
          [0, 1],
        ],
        { n: F ? 24 : 12, cav: 0.2 },
      );
      O.dev(4);
      continue;
    }
    if (ch.fn === 'K.lathe') {
      const L = ch.a[0][2][1];
      O.in(ch, () =>
        spindle(
          O,
          [0, 0, 0],
          [0, L, 0],
          [
            [11, 0],
            [11, 0.18, 0.6],
            [10.2, 0.2, 0, 0.7],
            [11, 0.22, 0.6],
            [11.4, 0.5, 0.5],
            [11, 0.78, 0.6],
            [10.2, 0.8, 0, 0.7],
            [11, 0.82, 0.6],
            [11, 1],
          ],
          { n: F ? 16 : 8, cav: 0.2 },
        ),
      );
      continue;
    }
    return false;
  }
}

function casements(O, c, w) {
  const F = O.fine,
    bh = w.barHalf;
  for (const ch of c.kids) {
    if (!O.has(ch)) continue;
    const s = O.surf(ch);
    if (ch.fn === 'K.box') {
      const [cx, cy, cz, sx, sy, sz] = ch.a;
      O.s = s;
      if (s.id === 2) {
        const hw = sx / 2,
          hh = sy / 2;
        const half = curve(
          [
            [0, -hh],
            [hw * 0.7, -hh * 0.9],
            [hw, -hh * 0.6],
            [hw * 0.85, 0],
            [hw, hh * 0.6],
            [hw * 0.7, hh * 0.9],
            [0, hh],
          ],
          F ? 3 : 2,
        );
        const poly = [
          ...half,
          ...half
            .slice(1, -1)
            .reverse()
            .map(([a, b]) => [-a, b]),
        ].map(([a, b]) => [cx + a, cy + b]);
        const z0 = cz - sz / 2,
          D = Math.min(sz, 8),
          z1 = cz + sz / 2 - D;
        rimXY(
          O,
          poly,
          z1,
          [
            [0, z0 - z1, 0.3, 0.8],
            [0, D - 3, 0.6],
            [2, D, 1],
            [4.5, D, 0.7],
            [5.5, D - 1, 0.3, 0.8],
          ],
          { fill: true, uv: (x, y) => [y, x + y * 0.3] },
        );
        if (F) for (const d of [-0.7, 0.7]) screw(O, cx, cy + d * hh, z1 + D - 1, 3.5);
        O.dev(4);
        continue;
      }
      if (sz < 20) {
        O.keep(ch);
        continue;
      }
      const vert = sy > sx,
        L = vert ? sy : sx,
        Wd = vert ? sx : sy,
        zf = cz + sz / 2;
      box(O, cx, cy, cz - 3, sx, sy, sz - 6, 0, { skip: '+z-z', grain: vert ? 1 : 0 });
      const b = Math.min(6, Wd * 0.22);
      const halfP = F
        ? [
            [0, -6, 0, 0.6],
            [0, -3, 0.3, 0.8],
            ...arc(b / 2, -3, b / 2, 180, 15, 5, 0.9, 1, 3.5),
            [b + 0.8, -3.5, 0, 0.5],
            [b + 2.2, -3.5, 0, 0.5],
            [b + 3, 0, 0.5],
          ]
        : [
            [0, -6, 0, 0.6],
            [0.5, -1, 0.5],
            [b / 2, 0.5, 0.9],
            [b + 1.5, -3.5, 0, 0.5],
            [b + 3, 0, 0.5],
          ];
      const P =
        Wd > 2 * b + 8
          ? [
              ...halfP,
              ...halfP
                .slice()
                .reverse()
                .map(([x, y, e, a]) => [Wd - x, y, e, a]),
            ]
          : [
              [0, -6, 0, 0.6],
              [0.5, -1, 0.5],
              [Wd / 2, 0.5, 0.9],
              [Wd - 0.5, -1, 0.5],
              [Wd, -6, 0, 0.6],
            ];
      const path = vert
        ? [
            [cx - Wd / 2, cy - L / 2, zf],
            [cx - Wd / 2, cy + L / 2, zf],
          ]
        : [
            [cx + L / 2, cy - Wd / 2, zf],
            [cx - L / 2, cy - Wd / 2, zf],
          ];
      sweep(O, path, P, { up: [0, 0, 1], ps: -1, caps: true });
      O.dev(3.5);
      continue;
    }
    if (ch.fn === 'K.tube') {
      const [pts, r] = ch.a;
      O.s = s;
      if (typeof r === 'function') {
        const P = k.resample(smoothPath(pts, 3, { crease: 100 }), F ? 40 : 14);
        tube(
          O,
          P,
          (t) =>
            r(t) *
            (0.95 +
              (F ? 0.15 * Math.exp(-(((t - 0.3) * 30) ** 2)) + 0.15 * Math.exp(-(((t - 0.85) * 30) ** 2)) : 0.05)),
          { n: F ? 14 : 8, up: [1, 0, 0] },
        );
      } else tube(O, smoothPath(pts, F ? 3 : 1, { crease: 100 }), r, { n: F ? 12 : 6 });
      O.dev(3);
      continue;
    }
    if (ch.fn === 'K.lathe') {
      const p = ch.a[0];
      O.in(ch, () => {
        if (p.length > 4 && p[0][0] === 0 && p[0][1] < 0)
          turn(
            O,
            [
              [0, -10],
              ...curve(
                [
                  [5, -8.6],
                  [9.6, -3, 0.8],
                  [9.2, 4, 0.8],
                  [6, 8],
                ],
                F ? 3 : 1,
              ),
              [4, 10],
              [0, 10],
            ],
            { n: F ? 18 : 8 },
          );
        else {
          const L = p[2][1];
          spindle(
            O,
            [0, 0, 0],
            [0, L, 0],
            [
              [0, 0],
              [7, 0],
              [7, 0.05, 0.8],
              [4.5, 0.07, 0, 0.6],
              [4.5, 0.5, 0.4],
              [6.5, 0.52, 1],
              [6.5, 0.56, 1],
              [4.5, 0.58, 0, 0.6],
              [4.5, 1],
              [0, 1],
            ],
            { n: F ? 12 : 6, cav: 0 },
          );
        }
      });
      continue;
    }
    return false;
  }
  void bh;
}

export const joinery = {
  'join.front': front,
  'join.fielded': fielded,
  'join.sweep': sweepH,
  'join.bail': bail,
  'join.cupPull': cupPull,
  'join.hinge': hinge,
  'join.escutcheon': escutcheon,
  'join.knob'(O, c, x, y, z, r = 11) {
    O.in(c.kids[0], () => knob(O, r));
  },
  'shop.bank': bank,
  'shop.cabinet': cabinet,
  'shop.hutch': hutch,
  'shop.bench': bench,
  'shop.stool': stool,
  'gen.casements': casements,
};
export { labelHolder, moulded, plinthProf, capProf };
const own_ = (ch) => /^(K\.|join\.slab)/.test(ch.fn);
export const routes = {
  'shop.bank': each(
    bank,
    (ch) => ch.fn === 'K.box' || ch.fn === 'K.lathe',
    (ch, nx) => (ch.fn === 'K.box' && ch.st.id === 2 && nx && nx.fn === 'p.printQuad' ? nx : null),
  ),
  'shop.cabinet': each(cabinet, own_),
  'shop.hutch': each(hutch, own_),
  'shop.bench': each(bench, own_),
  'shop.stool': each(stool, own_),
  'gen.casements': each(casements, own_),
};
for (const n in routes) delete joinery[n];
