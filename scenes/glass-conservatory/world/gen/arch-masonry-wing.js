import * as LY from '../layout.js';
import { L, mix, ss, noise } from '../layout.js';
import { D } from './arch-geo.js';
import { PI, BH, fq, flat, bx, str, run, surf, face, strip, range, block, fired } from './arch-masonry-geo.js';
import { stone } from './arch-masonry-stone.js';
import { RAISE, RAISED_T, INFILL, wall, tint as sc, infill, tiePlate, zone, ringBricks } from './arch-masonry-brick.js';
import { opening, spandrel } from './arch-masonry-west.js';
const CR = LY.CORRIDOR || { shopZ: -20, tank: { c: [-4.85, -23.6], size: [1.1, 1.6] }, bench: { z0: -26.8 } };
const WET = (LY.ROOF_LEAKS || []).filter((l) => l.z < L.wz1).map((l) => [l.z, l.r || 0.9]);
if (!WET.length) WET.push([-15.6, 0.9], [-18.6, 0.9]);
const PIPE = [CR.tank.c[1], L.wz1 - 5.5 + 0.1];
const FLAT = [CR.bench.z0 - 0.8, CR.tank.c[1] + CR.tank.size[1] / 2 + 0.2];
const KEEP = CR.bench.z1 ?? CR.bench.z0 + 1.55;
const piped = (a, b) => a < PIPE[1] && b > PIPE[0];
const FOOT = D.foot + 0.2,
  PL = 19 * BH,
  SPR = 40 * BH,
  HD = 60 * BH,
  HW = 0.28,
  FD = 0.18;
const FERN = [0.64, 0.63, 0.56],
  SHOP = [0.7, 0.72, 0.67],
  DARK = [0.31, 0.35, 0.42],
  UP = sc(RAISED_T, 0.78);
const RINGC = [0.07, 0.038, 0.032],
  BANDC = [0.135, 0.095, 0.066];
const trim = (t) => stone({ t: [t * 1.04, t, t * 0.92], moss: 0.12 });
const shade =
  (base = [1, 1, 1], zn = null, edge = null, wetMax = 0.2) =>
  (u, y) => {
    let k = 1 + (noise(u * 0.3, y * 0.25, 301) - 0.5) * 0.14,
      wet = 0;
    for (const [z, r] of WET) wet = Math.max(wet, ss(r * 1.6, 0, Math.abs(u - z)) * ss(0.8, 2.6, y));
    k *= (1 - 0.1 * ss(2.4, 1.2, y)) * (1 - 0.12 * wet);
    const e = edge ? edge(u, y) : 1,
      g = zn ? zn(u, y) : 0;
    return [
      0.8 + 0.2 * e,
      0.3 * (1 - e),
      [0, 1, 2].map((i) => base[i] * k * (0.86 + 0.14 * e) * (1 - g * [0.5, 0.42, 0.34][i])),
      0.3 * (1 - e),
      wetMax * wet,
    ];
  };
const S0 = shade();
const side = (F, u, s, y0, y1, d0, d1) =>
  surf(
    F,
    1,
    Math.max(1, Math.round((y1 - y0) / 0.8)),
    (i, j) => [u, mix(y0, y1, j), mix(d0, d1, i), mix(-0.5, 0.3, i), 0.3 * (1 - i), 0.2 * i],
    { hint: [s, 0, 0] },
  );
const ledge = (F, a, b, y, d0, d1, s = 1) => fq(F, [a, y, d0], [b, y, d0], [b, y, d1], [a, y, d1], [0, s, 0]);
function wallF(F, a, b, y0, y1, d, t) {
  if (y0 < RAISE) {
    wall(t);
    face(F, a, b, y0, Math.min(y1, RAISE), d, [], { shade: S0, step: 0.8 });
  }
  if (y1 > RAISE) {
    wall(UP);
    face(F, a, b, Math.max(y0, RAISE), y1, d, [], { shade: S0, step: 1.2 });
  }
}
const ZONES = {
  aged: (c) => (u, y) => 0.25 * ss(1.4, 0.2, Math.abs(u - c + 0.3)),
  repoint: (c) => (u, y) => 0.3 * ss(1.2, 0.2, Math.abs(u - c + 0.5)) * ss(1.2, 2.8, y),
  flue: (c) => (u) => 0.7 * ss(0.9, 0.2, Math.abs(u - c)),
};
export function corridor(F, zA) {
  const ribs = D.wingRibs,
    n = ribs.length - 1,
    kinds = ['aged', 'door', 'repoint', 'flue'],
    open = (i) => i >= 0 && i < n - 1 && ribs[i + 1] >= CR.shopZ - 0.05;
  let end = L.wz1;
  wall(FERN);
  face(F, L.wz1, L.z0, FOOT, HD + 0.25, 0, [], { step: 9, vstep: 9 });
  for (let i = 0; i < n; i++) {
    const a = ribs[i + 1],
      b = ribs[i];
    if (open(i)) {
      end = fernBay(
        F,
        Math.max(a + HW, FLAT[1] + 0.45),
        b - HW,
        a >= CR.shopZ - 0.05 ? kinds[i % 4] : 'shop',
        i,
        !open(i + 1),
      );
      wall(UP);
      face(F, end, i ? b : L.z0, HD + 0.25, L.wallTop, 0, [], { step: 6, vstep: 9 });
    } else shopBay(F, i < n - 1 ? a : zA, open(i - 1) ? end : b);
    if (b > FLAT[1] + 0.3 || Math.abs(b - KEEP) < 0.3 || b < FLAT[0] - 0.3) pier(F, b, !open(i));
  }
}
function fernBay(F, u0, u1, kind, i, stop) {
  const c = (u0 + u1) / 2,
    hw = (u1 - u0) / 2,
    op = opening(c, hw, 0, SPR, Math.min(0.68, hw * 0.7)),
    Z = ZONES[kind]?.(c);
  const g = piped(u0, u1) ? 0 : -0.1,
    shop = kind === 'shop',
    WT = shop ? SHOP : FERN;
  const cut = (u) => Math.max(SPR, op.cy + Math.sqrt(Math.max(0, (op.R + 0.15) ** 2 - (u - c) ** 2)));
  const us = range(u0, u1, 20),
    SU = shade([1, 1, 1], kind === 'flue' ? (u) => 0.6 * Z(u) : null);
  wall(WT);
  strip(F, us, (u) => Math.min(cut(u), RAISE), RAISE, FD, { shade: SU, nv: 2 });
  wall(UP);
  strip(F, us, (u) => Math.max(cut(u), RAISE), HD, FD, { shade: SU, nv: 2 });
  const sk = -0.16,
    a0 = PI / 2 - op.a,
    pitch = i > 0 && !shop ? 0.09 : 0.15;
  ringBricks(F, c, op.cy, op.R, 0.23, a0 - 0.04, PI - a0 + 0.04, sk, FD - 0.03, RINGC, { pitch, inner: true });
  const b0 = Math.max(a0, Math.acos(Math.min(1, (hw + HW) / (op.R + 0.3))));
  ringBricks(F, c, op.cy, op.R + 0.222, 0.148, b0, PI - b0, FD - 0.04, 0.23 + (i % 2) * 0.012, BANDC, {
    pitch: pitch * 1.3,
  });
  fired(sc(RINGC, 1.1));
  for (const s of [-1, 1]) {
    const f = [op.R + 0.2, op.R + 0.37].map((r) => [
      c + s * Math.min(hw + HW, r * Math.cos(b0)),
      op.cy + r * Math.sin(b0) + 0.01,
    ]);
    block(
      F,
      [[c + s * hw, SPR], [c + s * (hw + HW), SPR], [c + s * (hw + HW), Math.max(SPR + 0.05, f[1][1])], f[0]],
      FD - 0.04,
      0.22,
      { b: 0.01 },
    );
  }
  const e0 = u0 - (stop ? 0.4 : HW);
  if (stop) {
    wallF(F, e0, u0, SPR, HD, FD, WT);
    wall(sc(WT, 0.8));
    side(F, e0, -1, SPR, HD, 0, FD);
    fq(F, [e0, HD, 0], [e0, HD, FD], [e0, HD + 0.23, FD], [e0, HD + 0.32, 0], [-1, 0, 0]);
    ledge(F, e0, u0, SPR, 0, FD, -1);
    side(F, u0, 1, SPR, SPR + 0.1, sk, 0);
  }
  wall(sc(DARK, 1.1));
  str(
    F,
    e0,
    u1 + HW,
    [
      [FD - 0.01, HD - 0.012],
      [FD + 0.06, HD + 0.03],
      [FD + 0.06, HD + 0.22],
      [0, HD + 0.32],
    ],
    { cap: stop, step: 1.3, capAo: 1 },
  );
  const edge = (u, y) => ss(0, 0.7, Math.min(hw - Math.abs(u - c), (op.top(u) - y) * 0.8));
  const base = shop ? [0.86, 0.86, 0.86] : kind === 'door' ? [0.66, 0.65, 0.66] : [0.72, 0.74, 0.73];
  const G0 = shade(base, Z, edge, shop ? 0 : 0.2);
  const G = (a, b, ya, yb, holes = []) => {
    wall(WT);
    face(F, a, b, ya, yb, g, holes, { shade: G0, step: 0.4 });
  };
  const lu = g || sk,
    DW = 0.6,
    dop = opening(c, DW, 0.3, 2.55, DW),
    yT = kind === 'door' ? dop.spring + DW : SPR;
  wall(WT);
  strip(F, range(u0, u1, 20), yT, (u) => Math.max(cut(u), yT + 0.1), lu, { shade: G0, nv: 3 });
  const pd = shop ? 0.07 : 0.08 + g * 0.3,
    yG = PL;
  if (!g) {
    wall(sc(WT, 0.8));
    fq(F, [u0, SPR, 0], [u1, SPR, 0], [u1, SPR + 0.07, sk], [u0, SPR + 0.07, sk], [0, 1, 0.3]);
  }
  const plinth = (a, b) => {
    wall(DARK, { moss: 0.1 });
    face(F, a, b, FOOT, PL - 0.19, pd, [], { step: 1, vstep: 0.8, shade: S0 });
    wall(sc(DARK, 0.85), { moss: 0.1 });
    str(
      F,
      a,
      b,
      [
        [g, PL - 0.19],
        [pd, PL - 0.19],
        [pd + 0.025, PL - 0.17],
        [pd + 0.025, PL - 0.1],
        [g, PL],
      ],
      { step: 1, crease: 0.9, capAo: 1 },
    );
  };
  if (kind === 'door') {
    const A = c - DW,
      B = c + DW,
      bk = -0.25,
      d0 = dop.y0,
      JW = 0.2;
    for (const [p, q, e, s] of [
      [u0, A, A, 1],
      [B, u1, B, -1],
    ]) {
      plinth(p, q);
      G(p, q, yG, yT);
      wall(sc(DARK, 1.3));
      side(F, e, s, FOOT, dop.spring, bk, g);
      side(F, e, s, FOOT, PL - 0.19, g, pd);
    }
    G(A, B, FOOT, d0);
    trim(0.7);
    str(
      F,
      A,
      B,
      [
        [bk, d0 - 0.2],
        [0.06, d0 - 0.2],
        [0.06, d0 - 0.03],
        [0.04, d0],
        [bk, d0 + 0.01],
      ],
      { cap: false },
    );
    wall(WT);
    spandrel(F, dop, yT, g, { shade: G0, nv: 2 }, 16);
    const io = opening(c, DW + 0.05, 0, dop.spring, DW + 0.05);
    infill(F, io.us(12), d0, io.top, bk, INFILL);
    ringBricks(F, c, dop.cy, dop.R, JW, 0, PI, bk, g + 0.06, RINGC);
    for (const s of [-1, 1]) {
      wall(sc(DARK, 1.5));
      const e = c + s * DW;
      bx(F, e - s * 0.012, e + s * JW, PL - 0.08, dop.spring + 0.02, g - 0.01, g + 0.05, { sides: 7 });
    }
  } else if (kind === 'repoint') {
    plinth(u0, u1);
    const bg = [],
      inn = [];
    zone(
      u0,
      u1,
      yG,
      SPR,
      (u, y) =>
        Math.hypot((u - c - 0.45 - (y - 2.2) * 0.5) / 1.1, (y - 2.35) / 0.62) + (noise(u * 1.3, y, 8) - 0.5) * 0.6 < 1,
      (...v) => bg.push(v),
      (...v) => inn.push(v),
    );
    for (const [t, list] of [
      [WT, bg],
      [[0.95, 1.02, 1.0], inn],
    ]) {
      wall(t);
      for (const v of list) face(F, ...v, g, [], { shade: G0, step: 0.6 });
    }
    tiePlate(F, c, SPR + 0.34, lu, true, 0.24);
  } else if (kind === 'flue') {
    const A = c - 0.55,
      B = c + 0.55,
      hy = 2.1,
      bk = -0.2;
    for (const [p, q, e, s] of [
      [u0, A, A, 1],
      [B, u1, B, -1],
    ]) {
      plinth(p, q);
      wall(sc(DARK, 0.8));
      side(F, e, s, FOOT, PL - 0.19, bk, pd);
      side(F, e, s, PL - 0.19, hy, bk, 0);
    }
    G(u0, u1, yG, SPR, [[A, B, yG, hy]]);
    wall(DARK);
    flat(F, A, B, FOOT, 0.6, 0);
    ledge(F, A, B, 0.6, bk, 0);
    ledge(F, A, B, hy, bk, 0, -1);
    wall([0.95, 1.08, 1.08], { ao: 0.8 });
    flat(F, A, B, 0.6, 1.5, bk + 0.03);
    ledge(F, A, B, 1.5, bk, bk + 0.03);
    wall(sc(DARK, 0.5), { ao: 0.5 });
    flat(F, A, B, 1.5, hy, bk);
    fired([0.05, 0.036, 0.034]);
    bx(F, A - 0.2, B + 0.2, hy - 0.03, hy + 0.12, 0, 0.04, { cv: 0.4 });
  } else {
    plinth(u0, u1);
    G(u0, u1, yG, SPR);
    if (shop) tiePlate(F, c, SPR + 0.32, lu, false, 0.22);
  }
  if (stop) {
    shopBay(F, e0, u0, SPR);
    wall(DARK);
    side(F, u0, -1, FOOT, PL - 0.19, 0, pd);
  }
  return e0;
}
function pier(F, z, old) {
  const wrap = (w, d, P) =>
    run(
      F,
      [
        [z - w, -0.17],
        [z - w, d],
        [z + w, d],
        [z + w, -0.17],
      ],
      P,
      [z, -1],
      { cap: false },
    );
  const mid = z < CR.shopZ - 0.1 ? SHOP : [0.88, 0.8, 0.72];
  const body = (w, ya, yc, dd, col, back) => {
    wall(col);
    face(F, z - w, z + w, ya, yc, dd, [], { vstep: 0.8, shade: S0 });
    wall(sc(col, 0.85));
    for (const s of [-1, 1]) side(F, z + s * w, s, ya, yc, back, dd);
  };
  if (old) {
    const w = 0.23,
      d = 0.11;
    body(w, FOOT, PL, d, sc(DARK, 1.2), 0);
    body(w, PL, RAISE, d, mid, 0);
    body(w, RAISE, 4.68, d, UP, 0);
    trim(0.7);
    wrap(w, d, [
      [0, 4.66],
      [0.02, 4.7],
      [0.1, 4.8],
      [0.11, 4.82],
      [0.11, 4.97],
      [-d, 4.97],
    ]);
    return;
  }
  const d = piped(z - HW, z + HW) ? 0.11 : FD;
  wall(DARK, { moss: 0.1 });
  wrap(HW, 0.24, [
    [0, FOOT],
    [0, PL - 0.1],
    [d - 0.25, PL + 0.2 - d],
  ]);
  body(HW, PL + 0.18 - d, 2.85, d, mid, -0.1);
  wall(DARK);
  for (const s of [-1, 1])
    fq(
      F,
      [z + s * HW, PL - 0.12, -0.1],
      [z + s * HW, PL - 0.12, d],
      [z + s * HW, PL + 0.18 - d, d],
      [z + s * HW, PL + 0.18 - d, -0.1],
      [s, 0, 0],
    );
  wall(sc(DARK, 1.4));
  wrap(HW, d, [
    [-0.01, 2.82],
    [FD - d + 0.005, 2.9],
  ]);
  trim(0.85);
  wrap(HW, FD, [
    [-0.1, SPR - 0.13],
    [0.01, SPR - 0.13],
    [0.05, SPR - 0.09],
    [0.07, SPR - 0.06],
    [0.07, SPR - 0.01],
    [0.06, SPR],
    [-0.2, SPR],
  ]);
  body(HW, SPR, RAISE, FD, mid, -0.16);
  body(HW, RAISE, HD, FD, UP, -0.1);
}
function shopBay(F, a, b, top = L.wallTop) {
  wall(sc(DARK, 1.15));
  face(F, a, b, FOOT, PL, 0, [], { step: 1.2, shade: S0 });
  wallF(F, a, b, PL, top, 0, sc(SHOP, 0.92));
}
