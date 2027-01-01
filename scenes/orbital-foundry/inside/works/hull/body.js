import { H, D2R, TAU, rad, slope, P, N, S3, tileEdge } from './spec.js';
import {
  Kit,
  G,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  lerp,
  T,
  M,
  RX,
  RY,
  RZ,
  onHull,
  conform,
  conformN,
  slab,
  rrect,
  decal,
  rim,
} from './kit.js';
import { flap } from './flaps.js';
import { tiles } from './tiles.js';
import { door } from './door.js';
const D = H.door,
  DA = D.az * D2R,
  DH = D.half * D2R;
const sm = G.smooth;
/*                                                                        */
function shell(k, m, a0, a1, y0, y1, o = {}) {
  const inward = o.inward ? -1 : 1;
  const nu = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (o.da || (k.hi ? 2.5 : 6) * D2R)));
  const ys = [y0];
  const step = (y) => (y < H.shoulder - 1e-6 ? 6 : y > H.capY - 0.8 ? 0.08 : k.hi ? 0.4 : 1.0);
  let y = y0;
  while (y < y1 - 1e-6) {
    let n = y + step(y);
    if (y < H.shoulder && n > H.shoulder) n = H.shoulder;
    if (n > y1 - 1e-3) n = y1;
    ys.push(n);
    y = n;
  }
  k.patch(m, nu, ys.length - 1, (u, v, i, j) => {
    const a = lerp(a0, a1, u),
      yy = ys[j];
    const p = o.r ? P(a, o.r, yy) : S3(a, yy),
      n = o.r ? [Math.sin(a), 0, Math.cos(a)] : N(a, yy);
    return [...p, n[0] * inward, n[1] * inward, n[2] * inward, a * H.R, yy];
  });
}
function skin(k) {
  const a0 = DA - DH,
    a1 = DA + DH;
  for (const [y0, y1] of [
    [H.base, D.y0],
    [D.y0, D.y1],
    [D.y1, H.tip - 0.004],
  ]) {
    shell(k, 'skin', a1, a0 + TAU, y0, y1);
    if (y0 !== D.y0) shell(k, 'skin', a0, a1, y0, y1);
  }
  for (const [y0, y1] of [
    [H.base, D.y0],
    [D.y0, D.y1],
    [D.y1, Math.max(H.shoulder, H.bayTop + 0.1)],
  ]) {
    shell(k, 'inner', a1, a0 + TAU, y0, y1, { r: H.inner + 0.02, inward: 1, da: 5 * D2R });
    if (y0 !== D.y0) shell(k, 'inner', a0, a1, y0, y1, { r: H.inner + 0.02, inward: 1, da: 5 * D2R });
  }
  k.lathe(
    'inner',
    [
      [H.inner + 0.02, -0.6],
      [0, -0.6],
    ],
    72,
  );
  k.solid(
    'gun',
    [
      [H.R - 0.1, H.base],
      [H.R + 0.005, H.base],
      [H.R + 0.005, H.base + 0.08],
      [H.R - 0.1, H.base + 0.08],
    ],
    128,
  );
}

function window_(k, adeg, y) {
  const { w, h, r } = H.win,
    a = adeg * D2R;
  const L = (d) => rrect(w + 2 * d, h + 2 * d, r + d, k.hi ? 8 : 2, k.hi ? 2 : 0);
  decal(k, 'glass', a, y, L(0), 0.012, 3);
  const c = S3(a, y, 0.2);
  rim(
    k,
    'seal',
    a,
    y,
    [
      [L(0), 0.012],
      [L(0.025), 0.03],
    ],
    (p) => sub(c, p),
  );
  rim(k, 'black', a, y, [
    [L(0.025), 0.03],
    [L(0.05), 0.03],
  ]);
  rim(k, 'frame', a, y, [
    [L(0.05), 0.03],
    [L(0.09), 0.03],
  ]);
  rim(k, 'frame', a, y, [
    [L(0.09), 0.03],
    [L(0.13), -0.005],
  ]);
  if (!k.hi) return;
  const B = rrect(w + 0.14, h + 0.14, r + 0.07, 2, 2);
  for (const [x, v] of B)
    k.on(conform(a, y, x, v, 0.029), conformN(a, y, x, v), () => k.cyl('gun', 0.008, 0, 0.006, 6));
}
function windows(k) {
  const { n, pitch, y } = H.win;
  for (let i = 0; i < n; i++) window_(k, (i - (n - 1) / 2) * pitch, H.shoulder + y);
}

/*                                                         */
function fairing(k, m, a, y0, y1, n, sec, o = {}) {
  const rows = [],
    ys = [];
  for (let j = 0; j <= n; j++) {
    const t = j / n,
      y = lerp(y0, y1, t);
    ys.push(y);
    rows.push(sec(t).map(([x, h]) => conform(a, y, x, 0, h)));
  }
  const s0 = sec(0.5),
    acc = [0];
  for (let i = 1; i < s0.length; i++)
    acc.push(acc[i - 1] + Math.hypot(s0[i][0] - s0[i - 1][0], s0[i][1] - s0[i - 1][1]));
  k.grid(m, rows, (i, j) => [acc[i] + (o.u || 0), ys[j]], N(a, (y0 + y1) / 2));
  return rows;
}
function raceway(k, adeg, y0, y1) {
  const a = adeg * D2R,
    w = 0.17,
    d = 0.13,
    L = y1 - y0;
  const sec = (e) => [
    [-w - 0.06, -0.01],
    [-w - 0.05, 0.012 * e],
    [-w, 0.015 * e],
    [-w + 0.03, d * e],
    [w - 0.03, d * e],
    [w, 0.015 * e],
    [w + 0.05, 0.012 * e],
    [w + 0.06, -0.01],
  ];
  const n = Math.ceil(L / 0.5);
  const ts = [0, 0.15 / L, 0.4 / L, 0.8 / L];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (t > 0.9 / L && t < 1 - 0.9 / L && (k.hi || i % 6 === 0)) ts.push(t);
  }
  ts.push(1 - 0.8 / L, 1 - 0.4 / L, 1 - 0.15 / L, 1);
  const rows = ts.map((t) => {
    const e = 0.04 + 0.96 * Math.min(sm(0, 0.8, t * L), sm(0, 0.8, (1 - t) * L));
    return sec(e).map(([x, h]) => conform(a, y0 + t * L, x, 0, h));
  });
  for (let i = 0; i < 7; i++)
    k.grid(
      'race',
      rows.map((r) => [r[i], r[i + 1]]),
      (q, j) => [(i + q) * 0.08, ts[j] * L],
      N(a, y0),
    );
}
function drogue(k, adeg, y) {
  const a = adeg * D2R;
  const L = 1.6,
    W = 0.32,
    Hh = 0.13;
  const prof = (t) => {
    const e = sm(0, 0.4, Math.min(t, 1 - t));
    return Array.from({ length: 17 }, (_, i) => {
      const q = (i / 16) * Math.PI,
        c = Math.cos(q);
      return [Math.sign(c) * Math.abs(c) ** 0.7 * W * (0.45 + 0.55 * e), Math.sin(q) ** 0.7 * Hh * e - 0.012];
    });
  };
  fairing(k, 'doubler', a, y - L / 2, y + L / 2, k.hi ? 20 : 6, prof);
  k.on(S3(a, y, Hh - 0.04), N(a, y), () => {
    k.solid(
      'dull',
      [
        [0.12, -0.03],
        [0.16, -0.03],
        [0.16, 0.05],
        [0.15, 0.06],
        [0.12, 0.06],
      ],
      24,
    );
    k.lathe(
      'gun',
      [
        [0.12, 0.055],
        [0.04, 0.03],
        [0, 0.03],
      ],
      24,
    );
    k.cyl('void', 0.04, 0.025, 0.035, 12);
  });
}
function catchPin(k, side) {
  const a = side * H.catch.az * D2R,
    y = H.catch.y;
  const L = 2.2,
    W = 0.45,
    Hh = 0.2;
  const prof = (t) => {
    const e = t < 0.35 ? Math.sin(((t / 0.35) * Math.PI) / 2) : Math.cos((((t - 0.35) / 0.65) * Math.PI) / 2);
    return Array.from({ length: 13 }, (_, i) => {
      const q = (i / 12) * Math.PI;
      return [Math.cos(q) * W * (0.3 + 0.7 * e), Math.pow(Math.sin(q), 0.8) * Hh * e];
    });
  };
  fairing(k, 'tileS', a, y - L * 0.35, y + L * 0.65, k.hi ? 18 : 6, prof);
  k.on(S3(a, y, 0.12), N(a, y), () => {
    k.lathe(
      'black',
      [
        [0.2, -0.05],
        [0.17, 0.1],
        [0.12, 0.14],
        [0, 0.14],
      ],
      20,
    );
    k.lathe(
      'gun',
      [
        [0.1, 0.12],
        [0.1, 0.26],
        [0.115, 0.275],
        [0.115, 0.31],
        [0.1, 0.325],
        [0, 0.325],
      ],
      20,
      { crease: 0.5 },
    );
  });
}
/*                                                           */
function port(k, adeg, y, r, o = {}) {
  const a = adeg * D2R;
  const circ = (rr, n = k.hi ? 20 : 10, sx = 1) =>
    Array.from({ length: n }, (_, i) => [Math.cos((i / n) * TAU) * rr * sx, Math.sin((i / n) * TAU) * rr]);
  const sx = o.sx || 1;
  decal(k, 'void', a, y, circ(r, undefined, sx), 0.012, 1);
  rim(k, 'gun', a, y, [
    [circ(r, undefined, sx), 0.012],
    [circ(r * 1.1, undefined, sx), 0.022],
    [circ(r * 1.25, undefined, sx), 0.012],
  ]);
  if (k.hi)
    rim(k, 'doubler', a, y, [
      [circ(r * 1.25, undefined, sx), 0.012],
      [circ(r * 1.7, undefined, sx), 0.008],
      [circ(r * 1.8, undefined, sx), -0.004],
    ]);
}
function antenna(k, adeg, y) {
  const a = adeg * D2R,
    L = (d) => rrect(0.7 + d, 0.8 + d, 0.1 + d / 2, 3, 2);
  decal(k, 'radome', a, y, L(0), 0.025, 2);
  rim(k, 'black', a, y, [
    [L(0), 0.025],
    [L(0.04), 0.02],
    [L(0.07), -0.005],
  ]);
}
function camera(k, adeg, y) {
  k.at(onHull(adeg * D2R, y), () => {
    k.box('dull', 0.14, 0.18, 0.06, [0, 0, 0.02], 0.02);
    k.on([0, 0, 0.045], [0, 0, 1], () => k.cyl('void', 0.035, 0, 0.01, 12));
  });
}
function fittings(k) {
  const B = H.base,
    top = B + H.race.top;
  for (const s of [-1, 1]) {
    raceway(k, s * H.race.az, B + 0.5, top);
    drogue(k, s * (H.race.az - 12), top - 1.3);
    drogue(k, s * (H.race.az - 12), B + 6.5);
    catchPin(k, s);
    const fy = H.shoulder + H.fwd.y0 + 1.2;
    port(k, s * (H.fwd.az - 12), fy, 0.11);
    port(k, s * (H.fwd.az - 12), fy - 0.55, 0.11);
    port(k, s * 52, -2.6, 0.11);
    port(k, s * 56, -3.1, 0.08);
    port(k, s * 62, -4.6, 0.12);
    port(k, s * 14, B + H.ch4[1] - 1.5, 0.07, { m: 'steel' });
    port(k, s * 18, B + H.lox[1] - 1.2, 0.07, { m: 'steel' });
    antenna(k, s * 50, H.shoulder + H.fwd.y0 + 1.5);
    antenna(k, s * 16, B + 13);
    if (k.hi && s > 0) camera(k, 52, B + 15.5);
    for (let i = 0; i < 3; i++) {
      const a = s * (H.aft.az - 11 - i * 3.2) * D2R,
        p = P(a, H.R + 0.1, B + 0.9);
      k.on(p, norm(add(mul([Math.sin(a), 0, Math.cos(a)], 0.6), [0, -0.8, 0])), () => {
        k.lathe(
          'hot',
          [
            [0.05, -0.15],
            [0.06, 0],
            [0.1, 0.18],
          ],
          12,
        );
        k.lathe(
          'void',
          [
            [0.095, 0.18],
            [0.04, 0.02],
            [0, 0.02],
          ],
          12,
        );
      });
    }
    if (k.hi) {
      const a = s * (H.aft.az - 14) * D2R;
      k.pipe(
        'steel',
        [P(a, H.R + 0.06, B + 1.0), P(a, H.R + 0.06, B + 3.5), P(s * (H.aft.az - 8) * D2R, H.R + 0.06, B + 4.3)],
        0.045,
        0.3,
        8,
      );
    }
  }
  const y = B + 1.5,
    L = (d) => rrect(1.5 + d, 1.0 + d, 0.12 + d / 2, 3, 3);
  decal(k, 'gun', 0, y, L(0), 0.015, 3);
  rim(k, 'steel', 0, y, [
    [L(0), 0.015],
    [L(0.02), 0.04],
    [L(0.12), 0.04],
    [L(0.16), -0.005],
  ]);
  for (const [x, r] of [
    [-0.42, 0.17],
    [0.05, 0.17],
    [0.48, 0.09],
  ])
    k.on(conform(0, y, x, 0, 0.01), conformN(0, y, x, 0), () => {
      k.ring('bright', r * 0.75, r, 0, 0.08, 20);
      k.cyl('void', r * 0.75, 0, 0.02, 20);
    });
}
/*                                                                                         */
export function buildShell() {
  const k = new Kit('ss-shell', 0);
  skin(k);
  for (const s of [-1, 1]) {
    flap(k, H.fwd, H.shoulder + H.fwd.y0, s, true);
    flap(k, H.aft, H.base + H.aft.y0, s, false);
  }
  door(k);
  return k.build();
}
/*                                                       */
export function buildDetail() {
  const k = new Kit('ss-detail', 0);
  tiles(k);
  windows(k);
  fittings(k);
  return k.build();
}
