// Primary life support backpack and the SAFER rescue pack.

import { touches } from './wear.js';
import { add, sub, mul, madd, norm, mix, clamp, smooth, X, Y, Z, MATS } from './kit.js';
import { PACK_SIDE, PACK_FRONT, PACK_BACK, creasesOf } from './form.js';

const D0 = { w: 0.55, h: 0.8, d: 0.22 },
  SC = [0.94, 0.83, 0.9];
const S0 = { w: 0.62, d: 0.225, below: 0.16, tower: 0.036, top: 0.04 };
export const PACK = { w: +(D0.w * SC[0]).toFixed(3), h: +(D0.h * SC[1]).toFixed(3), d: +(D0.d * SC[2]).toFixed(3) };
export const SAFER = {
  w: +(S0.w * SC[0]).toFixed(3),
  h: +((S0.top + D0.h / 2 + S0.below) * SC[1]).toFixed(3),
  d: +(S0.d * SC[2]).toFixed(3),
  below: +(S0.below * SC[1]).toFixed(3),
  tower: +(S0.tower * SC[0]).toFixed(3),
};
const scaled = (k, fn) =>
  k.b.with(() => {
    k.b.scale(SC[0], SC[1], SC[2]);
    fn();
  });
export const variant = (o) => (parseInt(o.number, 10) || 0) % 16;

function sect(w, d, r, y, zc, n, per = 4) {
  const out = [],
    hw = w / 2 - r,
    hd = d / 2 - r;
  const C = [
    [hw, hd, 0],
    [-hw, hd, 1],
    [-hw, -hd, 2],
    [hw, -hd, 3],
  ];
  for (let q = 0; q < 4; q++) {
    const [cx, cz, i] = C[q],
      [nx, nz] = C[(q + 1) % 4];
    for (let j = 0; j < n; j++) {
      const a = ((i + j / n) * Math.PI) / 2;
      out.push([cx + r * Math.cos(a), y, zc + cz + r * Math.sin(a)]);
    }
    const a = ((i + 1) * Math.PI) / 2,
      p0 = [cx + r * Math.cos(a), cz + r * Math.sin(a)],
      p1 = [nx + r * Math.cos(a), nz + r * Math.sin(a)];
    const m = q % 2 === 0 ? per : Math.max(1, Math.round(per * 0.52));
    for (let j = 0; j < m; j++) out.push([mix(p0[0], p1[0], j / m), y, zc + mix(p0[1], p1[1], j / m)]);
  }
  return out;
}
/*                                                                                                                    */
function body(k, m, S, o = {}) {
  const n = k.fine ? 4 : k.mid ? 3 : 2,
    per = k.n(o.per || 14, 3),
    step = [o.step || 0.02, 0.035, 0.08][k.lod];
  const bul = o.bulge ?? 0.008;
  const at = (y) => {
    for (let i = 0; i < S.length - 1; i++)
      if (y <= S[i + 1][0]) {
        const t = clamp((y - S[i][0]) / (S[i + 1][0] - S[i][0]), 0, 1);
        return S[i].map((v, c) => mix(v, S[i + 1][c], t));
      }
    return S[S.length - 1];
  };
  const y0 = S[0][0],
    y1 = S[S.length - 1][0];
  const push = (p, w, d, zc, r, lift = 0) => {
    const dx = p[0],
      dz = p[2] - zc;
    let nx = dx - clamp(dx, -(w / 2 - r), w / 2 - r),
      nz = dz - clamp(dz, -(d / 2 - r), d / 2 - r);
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl;
    nz /= nl;
    const end = smooth(0, 0.05, Math.min(p[1] - y0, y1 - p[1]));
    const fx = 1 - Math.min(1, Math.abs(dx) / (w / 2)) ** 2,
      fz = 1 - Math.min(1, Math.abs(dz) / (d / 2)) ** 2;
    const s = (bul * Math.max(fx, fz) * 0.8 + (k.mid && o.warp ? o.warp(p, nx, nz) : 0)) * end + lift;
    return [p[0] + nx * s, p[1], p[2] + nz * s];
  };
  const ring = (y, lift = 0) => {
    const [, w, d, zc, r] = at(y);
    return sect(w, d, r, y, zc, n, per).map((p) => push(p, w, d, zc, r, lift));
  };
  const ys = [];
  for (let i = 0; i < S.length - 1; i++) {
    const a = S[i][0],
      b = S[i + 1][0],
      steps = Math.max(1, Math.round(Math.abs(b - a) / step));
    for (let j = 0; j < steps; j++) ys.push(mix(a, b, j / steps));
  }
  ys.push(y1);
  const G = ys.map((y) => ring(y));
  k.loft(m, G, { crease: 1.2, noEdge: true });
  return {
    G,
    ys,
    ring,
    at,
    push: (p, lift) => {
      const [, w, d, zc, r] = at(p[1]);
      return push(p, w, d, zc, r, lift);
    },
  };
}
export function backpack(k, o = {}) {
  scaled(k, () => pack(k, o));
}
const sideC = [creasesOf(PACK_SIDE[-1]), creasesOf(PACK_SIDE[1])],
  frontC = creasesOf(PACK_FRONT),
  backC = creasesOf(PACK_BACK);
function pack(k, o) {
  const { w, h, d } = D0,
    y0 = -h / 2,
    y1 = h / 2,
    zc = -d / 2;
  const R = 0.034,
    tw = w - 0.15,
    td = d - 0.04,
    tz = zc + 0.008;
  const S = [
    [y0, w - 0.036, d - 0.032, zc, 0.016],
    [y0 + 0.008, w - 0.012, d - 0.01, zc, 0.027],
    [y0 + 0.025, w, d, zc, R],
    [y1 - 0.2, w, d, zc, R],
    [y1 - 0.18, w - 0.005, d - 0.001, zc, R],
    [y1 - 0.16, w - 0.018, d - 0.005, zc + 0.001, R],
    [y1 - 0.05, tw + 0.012, td + 0.003, tz, R],
    [y1 - 0.03, tw, td, tz, R],
    [y1 - 0.016, tw - 0.008, td - 0.008, tz, 0.031],
    [y1 - 0.006, tw - 0.024, td - 0.024, tz, 0.027],
    [y1 - 0.001, tw - 0.044, td - 0.044, tz, 0.022],
    [y1, tw - 0.064, td - 0.062, tz, 0.018],
  ];
  const sx = 0.15,
    yf = -0.23;
  const warp = (p, nx, nz) => {
    const ax = Math.abs(p[0]);
    if (Math.abs(nx) > 0.7) return sideC[p[0] < 0 ? 0 : 1](p[2], p[1], 2.2) * 0.7;
    if (nz < -0.7) {
      const step_ =
        0.004 *
        smooth(yf - 0.004, yf + 0.008, p[1]) *
        (1 - smooth(sx - 0.01, sx + 0.01, ax)) *
        (1 - smooth(0.19, 0.23, p[1]));
      return backC(p[0], p[1], 2.2) * 0.7 + step_;
    }
    return nz > 0.7 ? frontC(p[0], p[1], 2.2) * 0.7 : 0;
  };
  const upright = k.zone('pack', variant(o));
  k.def('cover', upright ? { ...MATS.clothW, mode: o.stripe ? 4 : 3 } : MATS.clothW);
  const B = body(k, 'cover', S, { bulge: 0.005, warp, per: 28, step: 0.016 });
  const widthAt = (y) => B.at(y)[1];
  const backAt = (x, y, l = 0.0025) => {
    const [, , dd, cc] = B.at(y);
    return B.push([x, y, cc - dd / 2], l);
  };
  const frontAt = (x, y, l = 0.0025) => {
    const [, , dd, cc] = B.at(y);
    return B.push([x, y, cc + dd / 2], l);
  };
  if (k.x13) return k.x13(B);
  const line = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
  const seam = (y, t, keep) => {
    if (!k.mid) return;
    const R = B.ring(y, 0.0);
    if (!keep) {
      k.tube('clothS', R, t, 5, { closed: true, smooth: false });
      return;
    }
    const i0 = R.findIndex((p, i) => keep(p) && !keep(R[(i + R.length - 1) % R.length])),
      P = [];
    for (let i = 0; i < R.length && keep(R[(i0 + i) % R.length]); i++) P.push(R[(i0 + i) % R.length]);
    k.tube('clothS', P, t, 5, { smooth: false });
  };
  seam(y1 - 0.27, 0.0025, (p) => p[2] > -d + 0.03);
  seam(y0 + 0.045, 0.003);
  if (k.mid) {
    for (const s of [-1, 1])
      k.tube(
        'clothS',
        line(20, (t) => backAt(s * sx, mix(yf, y1 - 0.04, t), 0)),
        0.003,
        5,
        { smooth: false },
      );
    k.tube(
      'clothS',
      line(16, (t) => backAt(mix(-0.245, 0.245, t), yf, 0.001)),
      0.0035,
      5,
      { smooth: false },
    );
    k.tube(
      'clothS',
      line(4, (t) => backAt(0.03, mix(y0 + 0.045, yf, t), 0)),
      0.0025,
      5,
      { smooth: false },
    );
  }
  if (k.mid)
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.04;
      k.drape(
        'velcro',
        (u, v, l) => frontAt(x + (u - 0.5) * 0.02, mix(y1 - 0.13, y1 - 0.05, v), 0.001 + l),
        0.02,
        0.08,
        0.0025,
        { away: [x, y1 - 0.09, zc], edge: 0.002 },
      );
    }
  for (const s of [-1, 1]) {
    if (o.stripe && !upright)
      k.skin(
        'red',
        k.grid(
          (u, v) => {
            const y = 0.3 + (v - 0.5) * 0.036;
            return B.push([(s * widthAt(y)) / 2, y, mix(-0.045, -d + 0.06, u)], 0.002);
          },
          10,
          2,
        ),
        { away: [0, 0.3, zc] },
      );
    const py = y1 - 0.2,
      px = s * (widthAt(py) / 2 + 0.001);
    k.on([px, py, zc + 0.005], [s, 0.06, 0], () => {
      k.lathe(
        'clothS',
        [
          [0.046, -0.01],
          [0.045, 0.004],
          [0.04, 0.008],
          [0.033, 0.008],
        ],
        28,
        { crease: 0.8 },
      );
      k.lathe(
        'gun',
        [
          [0.034, 0.009],
          [0.031, 0.009],
          [0.03, 0.004],
          [0, 0.004],
        ],
        28,
      );
      k.disc('void', [0, 0.005, 0], Y, 0.026, 20, 0);
      if (k.mid) k.ring('grey', 0.014, 0.018, 0.004, 0.007, 20, 0);
      k.ring('black', 0.026, 0.031, 0.003, 0.008, 24, 0);
    });
    for (const [y, hh] of [
      [0.06, 0.04],
      [-0.12, 0.04],
      [-0.3, 0.04],
    ]) {
      const x = s * (w / 2 + 0.002);
      k.face([x, y, zc - 0.04], [s, 0, 0], () => {
        k.m('clothS');
        k.b.hoop(k.rr(0.058, hh + 0.014, 0.006), k.rr(0.046, hh, 0.003), -0.012, 0.005);
        k.box('void', [0, 0, 0.0], [0.048, hh + 0.002, 0.004], 0);
        if (k.mid) k.box('anod', [0, 0, 0.002], [0.012, hh * 0.6, 0.004], 0.001);
      });
    }
  }
  const patch = (kind, x, y, w, h, dw, dh) => {
    const a = backAt(x, y - h / 2, 0),
      b = backAt(x, y + h / 2, 0);
    let n = norm([0, b[2] - a[2], a[1] - b[1]]);
    if (n[2] > 0) n = mul(n, -1);
    k.face(backAt(x, y, 0.0005), n, () => {
      k.flap('flap', [0, 0, 0], w, h, 0.003);
      k.decal(kind, [0, 0, 0.0032], Z, dw, dh);
    });
  };
  patch('flag', 0, 0.15, 0.155, 0.105, 0.135, 0.085);
  patch('emblem', 0, -0.06, 0.115, 0.115, 0.095, 0.095);
  k.drape('flap', (u, v, l) => backAt(mix(0.08, -0.08, u), mix(-0.21, -0.16, v), 0.001 + l), 0.16, 0.05, 0.004, {
    away: [0, -0.18, zc],
    edge: 0.006,
  });
  if (k.mid)
    for (const s of [-1, 1])
      k.on(
        backAt(s * (sx + 0.022), 0.1, 0),
        [0, 0, -1],
        () => {
          k.ring('clothS', 0.006, 0.012, -0.004, 0.004, 14, 0.002);
          k.disc('void', [0, 0.002, 0], Y, 0.0065, 10, 0);
        },
        Y,
      );
  k.point('handle', [-0.06191, -0.27, -0.24167], [0, 0, -1], Y);
  k.pod('clothS', [0, y1 - 0.32, 0.012], [0.2, 0.22, 0.08], { e: 0.5, ez: 0.6, amp: 0, n: 20, rows: 10 });
  {
    const R = [
      [-0.01, 0.36, 0.36, -0.2],
      [0.02, 0.33, 0.34, -0.2],
      [0.05, 0.27, 0.3, -0.21],
      [0.09, 0.2, 0.24, -0.22],
    ].map(([z, sw, sh, cy]) => k.rr(sw, sh, 0.05, 3).map(([x, y]) => [x, cy + y, z]));
    k.loft('clothG', R, { crease: 1.3, noEdge: true });
  }
  for (const s of [-1, 1]) k.box('aluS', [s * 0.15, -0.2, 0.004], [0.03, 0.3, 0.016], 0.004);
  k.point('mount', [0, 0, 0], Z, Y);
  k.point('top', [0, y1, zc], Y, Z);
  k.point('bottom', [0, y0, zc], [0, -1, 0], Z);
}
function thruster(k, p, n, r = 0.011) {
  k.on(p, n, () => {
    k.lathe(
      'shellG',
      [
        [r * 1.7, -0.002],
        [r * 1.6, 0.003],
        [r * 1.15, 0.004],
        [r, 0.001],
      ],
      k.fine ? 16 : 8,
      { crease: 0.6 },
    );
    k.lathe(
      'void',
      [
        [r * 1.05, 0.002],
        [r * 0.4, -0.001],
        [0, -0.001],
      ],
      k.fine ? 12 : 6,
    );
  });
}
export function safer(k, o = {}) {
  scaled(k, () => jet(k, o));
}

function jet(k, o) {
  const { w, h, d } = D0,
    yb = -h / 2,
    zc = -d / 2;
  const W = S0.w,
    B = S0.below,
    D = S0.d,
    top = S0.top,
    bz = zc;
  const num = o.number ?? '5';
  k.zone('safer', variant(o));
  const cl = { amp: 0.0012, bulge: 0.002, fs: 14, step: 0.025 };
  k.soft('cloth3', [0, yb - B / 2 - 0.004, bz], [W, B, D], 0.014, cl);
  k.soft('cloth2', [0, yb - B - 0.006, bz + 0.01], [W - 0.12, 0.025, D - 0.05], 0.01, { amp: 0, bulge: 0.002 });
  for (const s of [-1, 1]) {
    k.soft('cloth3', [s * (W / 2 - 0.035), yb - B / 2 + 0.005, bz + D / 2 + 0.005], [0.065, B - 0.03, 0.05], 0.01, {
      amp: 0,
      bulge: 0.002,
    });
    for (let i = 0; i < 4; i++)
      thruster(k, [s * (W / 2 + 0.002), yb - B / 2 + (i - 1.5) * 0.032, bz + 0.05], [s, 0, 0], 0.008);
    thruster(k, [s * (W / 2 - 0.035), yb - B - 0.004, bz], [0, -1, 0], 0.009);
    thruster(k, [s * (W / 2 - 0.04), yb - B / 2, bz - D / 2 - 0.001], [0, 0, -1], 0.009);
    thruster(k, [s * (W / 2 - 0.035), yb - B / 2 + 0.005, bz + D / 2 + 0.03], Z, 0.009);
    if (k.mid)
      k.tube(
        'clothG',
        [
          [s * (W / 2 - 0.075), yb - 0.02, bz - D / 2 - 0.002],
          [s * (W / 2 - 0.075), yb - B / 2, bz - D / 2 - 0.005],
          [s * (W / 2 - 0.075), yb - B + 0.012, bz - D / 2 - 0.002],
        ],
        0.0022,
        5,
        { smooth: 2 },
      );
  }
  k.face([0, yb - B / 2 - 0.004, bz - D / 2 - 0.004], [0, 0, -1], () => {
    k.m('shellG');
    k.b.hoop(k.rr(0.06, 0.11, 0.028), k.rr(0.044, 0.094, 0.02), -0.006, 0.003);
    k.ext('void', k.rr(0.046, 0.096, 0.02), -0.004, 0.001, 0);
    k.box('alu', [0, -0.005, 0.003], [0.012, 0.06, 0.008], 0.003);
    for (const s of [-1, 1]) {
      k.flap('flap', [s * 0.2, 0.005, -0.001], 0.045, 0.13, 0.005);
      k.decal('label', [s * 0.2, 0.03, 0.0045], Z, 0.032, 0.014, Y);
    }
  });
  k.at([-W / 2 + 0.14, yb - B / 2, bz + D / 2], () => {
    k.box('shellG', [0, 0, 0.003], [0.11, 0.11, 0.012], 0.006);
    k.box('black', [0, 0, 0.01], [0.08, 0.08, 0.004], 0.001);
    k.box('aluS', [0, -0.01, 0.017], [0.045, 0.055, 0.016], 0.005);
    k.point('controller', [0, 0, 0.026], [0, 0, 1], Y);
  });
  const tw = S0.tower,
    td = 0.075,
    tz = zc + 0.065;
  for (const s of [-1, 1]) {
    const x = s * (w / 2 + tw / 2 - 0.004);
    k.soft('cloth3', [x, (yb + top) / 2 - 0.01, tz], [tw, top - yb + 0.03, td], 0.008, { amp: 0.0008, bulge: 0.001 });
    k.soft('cloth3', [x + s * 0.002, top - 0.005, tz + 0.012], [tw + 0.012, 0.07, td + 0.03], 0.009, {
      amp: 0,
      bulge: 0.002,
    });
    thruster(k, [x + s * 0.002, top - 0.005, tz + 0.012 + (td + 0.03) / 2], Z, 0.009);
    thruster(k, [x + s * (tw / 2 + 0.008), top - 0.005, tz + 0.02], [s, 0, 0], 0.008);
    thruster(k, [x + s * 0.002, top + 0.03, tz + 0.012], Y, 0.008);
    const xo = x + (s * tw) / 2 + 0.002;
    thruster(k, [xo, yb + 0.08, tz], [s, 0, 0], 0.008);
    k.text('black', String(num), [xo + s * 0.001, yb + 0.2, tz], [s, 0, 0], 0.05, Y, 0.15);
  }
  k.point('mount', [0, yb, zc], Y, Z);
  k.point('bottom', [0, yb - B, bz], [0, -1, 0], Z);
}

touches(
  'pack',
  [
    { at: [0.275, 0.06, -0.155], half: [0, 0.02, 0.022], r: 0.06, both: true },
    { at: [0.275, -0.12, -0.155], half: [0, 0.02, 0.022], r: 0.06, both: true },
    { at: [0.275, -0.3, -0.155], half: [0, 0.02, 0.022], r: 0.06, both: true },
    { from: [0.26, -0.38, -0.03], to: [0.27, -0.08, -0.04], r: 0.09, k: 0.8, both: true },
    { from: [0.25, -0.38, -0.215], to: [0.25, 0.1, -0.215], r: 0.07, k: 0.7, both: true },
    { from: [-0.14, -0.235, -0.225], to: [0.14, -0.235, -0.225], r: 0.05, k: 0.8 },
    { from: [0.03, -0.37, -0.225], to: [0.03, -0.25, -0.225], r: 0.04, k: 0.5 },
    { from: [0.15, -0.2, -0.225], to: [0.15, 0.1, -0.225], r: 0.035, k: 0.55, both: true },
    { at: [0, 0.2, 0], r: 0.14, k: 0.4 },
  ],
  { dirs: [['abs(F.n.x) > 0.6', 1.4]] },
);
touches(
  'safer',
  [
    { at: [0, -0.484, -0.225], half: [0.03, 0.055, 0], r: 0.06 },
    { at: [0.2, -0.48, -0.225], half: [0.02, 0.06, 0], r: 0.04, both: true },
    { at: [-0.17, -0.48, 0], half: [0.055, 0.055, 0], r: 0.06 },
    { from: [0.3, -0.55, -0.22], to: [0.3, -0.55, 0], r: 0.06, k: 0.7, both: true },
    { from: [0.31, -0.4, -0.03], to: [0.31, 0.05, -0.03], r: 0.04, k: 0.6, both: true },
    { from: [-0.3, -0.56, -0.21], to: [0.3, -0.56, -0.21], r: 0.04, k: 0.6 },
  ],
  { dir: 0.2, dirs: [['p.y > -0.4', 1.5]] },
);
