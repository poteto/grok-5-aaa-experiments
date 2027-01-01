import { L, mix, clamp, ss, PROPS } from '../layout.js';
import { D, frame } from './arch-geo.js';
import {
  PI,
  fq,
  bx,
  R4,
  block,
  prof,
  run,
  str,
  arcRun,
  surf,
  latheV,
  face,
  strip,
  range,
  arc,
  lengths,
  tag,
} from './arch-masonry-geo.js';
import { stone, voussoir, laid, impostP, stoppedPlinth, cope } from './arch-masonry-stone.js';
import {
  RAISE,
  RAISED_T,
  INFILL,
  wall as br,
  tint,
  headers,
  infill,
  tiePlate,
  seep,
  damp3,
} from './arch-masonry-brick.js';
const OLD_T = [1.0, 1.03, 0.93];
const FOOT = D.foot,
  PD = 0.13,
  PW = 0.26,
  LOW = 0.15,
  hs = 0.63,
  sp = 2.62;
const lad = PROPS.find((p) => p.name === 'ladder'),
  LZ = lad ? lad.z + 0.45 : -5.15;
const big = { step: 1.5, vstep: 1.5 };
const keyB = (F, c, y0, y1, w, d) =>
  block(
    F,
    [
      [c - w, y0],
      [c + w, y0],
      [c + w + 0.05, y1],
      [c - w - 0.05, y1],
    ],
    0,
    d,
  );
export function opening(cu, hw, y0, spring, rise) {
  const R = (hw * hw + rise * rise) / (2 * rise),
    cy = spring + rise - R,
    a = Math.asin(clamp(hw / R, 0, 1));
  return {
    cu,
    hw,
    y0,
    spring,
    rise,
    R,
    cy,
    a,
    top: (u) => cy + Math.sqrt(Math.max(0, R * R - clamp(u - cu, -hw, hw) ** 2)),
    us: (n = 20) => range(PI / 2 + a, PI / 2 - a, n).map((t) => clamp(cu + R * Math.cos(t), cu - hw, cu + hw)),
    line: (n = 20, off = 0) => arc(cu, cy, R + off, PI / 2 + a, PI / 2 - a, n),
  };
}
export function spandrel(F, op, ytop, d, o = {}, n = 20) {
  strip(F, op.us(n), op.top, ytop, d, o);
}
export function reveals(F, op, d0, d1, o = {}) {
  const a = op.cu - op.hw,
    b = op.cu + op.hw,
    c = o.cav ?? 0.25;
  const S = (u, s) =>
    surf(F, 1, 2, (i, j) => [u, mix(op.y0, op.spring, j), mix(d0, d1, i), -0.3 * i, c * i], { hint: [s, 0, 0] });
  if (op.spring > op.y0) {
    S(a, 1);
    S(b, -1);
  }
  const l = op.line(o.n ?? 20);
  surf(F, l.length - 1, 1, (i, j, k) => [l[k][0], l[k][1], mix(d0, d1, j), -0.4 * j, c * (0.3 + j)], {
    out: [op.cu, op.cy, (d0 + d1) / 2],
    inward: true,
  });
}
const shadeIn =
  (op, depth = 0.3) =>
  (u, y) => {
    const e = Math.min(op.hw - Math.abs(u - op.cu), op.top(u) - y);
    const k = ss(0, 0.45, e);
    return [mix(1 - depth, 1, k), (1 - k) * 0.55 + 0.08, null, (1 - k) * 0.6];
  };
export function westWall(F) {
  const zA = L.wz0 - 0.3,
    zB = L.z1 + 0.3,
    t = L.wallTop,
    T = D.wallT,
    R = D.ribs;
  for (let i = 1; i < R.length; i++) bay(F, i - 1, R[i - 1], R[i]);
  tag('arcades');
  for (const z of R) pierW(F, z);
  tag('piers');
  for (let i = 1; i < R.length; i++) upper(F, i - 1, R[i - 1], R[i]);
  tag('upper');
  for (const [G, a, b] of [
    [frame([L.x0 - T, 0, 0], [0, 0, 1], [-1, 0, 0]), zA, zB],
    [frame([0, 0, zB], [1, 0, 0], [0, 0, 1]), L.x0 - T, L.x0],
    [frame([0, 0, zA], [1, 0, 0], [0, 0, -1]), L.x0 - T, L.x0],
    [F, L.z1 + PW, zB],
  ]) {
    br(OLD_T);
    face(G, a, b, FOOT, RAISE, 0, [], { step: 6, vstep: 9 });
    br(RAISED_T);
    face(G, a, b, RAISE, t, 0, [], { step: 6, vstep: 9 });
  }
  const CP = [
    [-0.02, t - 0.08],
    [0.07, t],
    [0.07, t + 0.1],
    [0.0, t + 0.15],
    [-T, t + 0.2],
    [-T - 0.07, t + 0.15],
    [-T - 0.07, t],
  ];
  for (const [a, b] of lengths(zA - 0.05, zB + 0.05, 2)) {
    const out = b < L.z0;
    cope(F, a, b, CP, {
      cap: false,
      tilt: out ? 0.04 : 0.004,
      sag: out ? -0.03 * Math.exp(-(((a - (L.wz0 + 7)) / 2.5) ** 2)) : 0,
    });
  }
  stone();
  str(
    F,
    L.z0,
    L.z1 + 0.1,
    [
      [0.0, 7.78],
      [0.12, 7.78],
      [0.14, 7.8],
      [0.14, 7.92],
      [0, 7.92],
    ],
    { step: 3 },
  );
}
function stringP(d) {
  const y = D.string;
  return prof(0.05, y - 0.01)
    .to(d + 0.03, y - 0.01)
    .to(d + 0.03, y + 0.035)
    .ogee(0.055, 0.06, 2, -1)
    .to(d + 0.095, y + 0.1)
    .to(d + 0.095, y + 0.15)
    .to(d + 0.08, y + 0.165)
    .to(0.05, y + 0.22).p;
}
function bay(F, i, za, zb) {
  const c = (za + zb) / 2,
    u0 = za + PW,
    u1 = zb - PW,
    yT = D.string + 0.04,
    full = i < 2,
    cw = full ? 1.15 : 1.1;
  const op = opening(c, 1.0, hs, sp, 1.0),
    cut = opening(c, cw, hs, sp, cw),
    a = c - cw,
    b = c + cw,
    gnd = opening(c, 1.02, hs, sp, 1.02);
  const sh = (u, y) => {
    const k = Math.min(ss(0, 0.2, Math.min(u - u0, u1 - u)), ss(0, 0.3, D.string - y));
    return [0.82 + 0.18 * k, (1 - k) * 0.4, null, (1 - k) * 0.4];
  };
  for (const [p, q] of lengths(u0, u1, 1.25))
    cope(F, p, q, stringP(PD), { cap: false, tilt: 0.006, sag: full ? -0.012 : 0 });
  const dc = c - 0.1;
  br(OLD_T);
  face(F, u0, a, LOW, yT, PD, [], { shade: sh });
  face(F, b, u1, LOW, yT, PD, [], { shade: sh });
  face(F, a, b, LOW, hs, PD, i === 1 ? [[dc - 0.5, dc + 0.5, LOW, hs]] : [], big);
  spandrel(F, cut, yT, PD, { shade: sh, vstep: 0.8 }, 16);
  br(tint(OLD_T, 0.5), { cav: 0.8, ao: 0.7 });
  arcRun(
    F,
    [[c + 1, 0.6], ...op.line(16).reverse(), [c - 1, 0.6]],
    [
      [0.015, 0],
      [0.015, PD - 0.04],
      [0.05, PD - 0.02],
      [0.2, PD - 0.02],
    ],
    [c, 1.5],
    { cap: false },
  );
  const gi = shadeIn(op, 0.28);
  br(OLD_T);
  if (i === 0) {
    damp3(F, c - 1.02, c + 1.02, 0.6, 1.95, 0, seep(c - 0.15, 0.8), gi, OLD_T);
    strip(F, gnd.us(16), 1.95, gnd.top, 0, { shade: gi, vstep: 0.8 });
    tiePlate(F, c, 3.0, 0, true, 0.21);
  } else if (i === 1) doorway(F, gnd, gi, dc);
  else strip(F, gnd.us(16), 0.6, gnd.top, 0, { shade: gi, vstep: 0.8 });
  for (const [p, q] of i === 1
    ? [
        [u0, dc - 0.52],
        [dc + 0.52, u1],
      ]
    : [[u0, u1]])
    stoppedPlinth(F, p, q, PD, LOW, hs, 1, 1);
  stone({ wear: 0.1 });
  fq(F, [a, hs - 0.012, 0], [b, hs - 0.012, 0], [b, hs - 0.012, PD], [a, hs - 0.012, PD], [0, 1, 0]);
  const sec = (f, w) => [
    [0, 0],
    [0, PD - 0.03],
    [0.04, f],
    [w - 0.01, f],
    [w, f - 0.01],
    [w, PD - 0.02],
  ];
  for (const s of [-1, 1]) {
    const e = c + s,
      ya = hs - 0.012,
      n = full ? 4 : 1,
      h = (sp - 0.15 - ya) / n;
    for (let k = 0; k < n; k++) {
      stone({ wear: 0.05 });
      laid(
        F,
        [
          [e, ya + k * h],
          [e, ya + (k + 1) * h - 0.006],
        ],
        sec(PD + 0.016, full && k % 2 === 0 ? 0.235 : 0.15),
        [c, 1],
        { wall: PD },
      );
    }
    stone({ wear: 0.05 });
    run(
      F,
      [
        [e, 0],
        [e, PD + 0.01],
        [e + s * 0.25, PD + 0.01],
      ],
      impostP(sp + 0.02, 0.17, 0.035, -0.08),
      [e + s * 0.3, -0.2],
      { cap: false },
    );
  }
  const A = (k) => mix(0.02, PI - 0.02, k / 11);
  if (full)
    for (let k = 0; k < 11; k++) {
      if (k === 5) continue;
      stone({ t: k % 2 ? [0.92, 0.93, 0.95] : undefined, vary: 0.06 });
      const lim = Math.abs(c + Math.cos(A(k + 0.5)) - LZ) < 0.45;
      voussoir(F, c, sp, 1.0, A(k), A(k + 1), sec(lim ? PD - 0.002 : PD + 0.025, k % 2 ? 0.17 : 0.22), {
        n: 2,
        wall: PD - 0.02,
        drop: lim ? 0.008 : 0.014,
      });
    }
  else
    for (const [p, q] of [
      [0.02, 1.5],
      [1.64, PI - 0.02],
    ]) {
      stone({ t: 0.96 });
      arcRun(F, arc(c, sp, 1.0, p, q, 10), sec(PD + 0.015, 0.18), [c, sp], { cap: false });
    }
  stone();
  keyB(F, c, 3.6, 3.92, full ? 0.15 : 0.11, PD + 0.04);
}
function doorway(F, arcO, gi, c) {
  const p = c - 0.5,
    q = c + 0.5,
    y0 = hs - 0.02,
    y1 = 2.4,
    bk = -0.05,
    o = { shade: gi, vstep: 0.8 };
  strip(F, range(arcO.cu - 1.02, p, 3), 0.6, arcO.top, 0, o);
  strip(F, range(q, arcO.cu + 1.02, 3), 0.6, arcO.top, 0, o);
  strip(F, range(p, q, 8), y1, arcO.top, 0, o);
  for (const [e, s] of [
    [p - 0.01, 1],
    [q + 0.01, -1],
  ])
    fq(F, [e, y0, 0], [e, y1, 0], [e, y1, bk], [e, y0, bk], [s, 0, 0]);
  infill(F, range(p - 0.01, q + 0.01, 5), y0, y1, bk, INFILL);
  stone({ wear: 0.3 });
  str(
    F,
    p - 0.1,
    q + 0.1,
    [
      [0, LOW],
      [PD + 0.08, LOW],
      [PD + 0.08, y0 - 0.02],
      [PD + 0.06, y0],
      [bk, y0],
    ],
    { cap: true },
  );
  for (const s of [-1, 1])
    for (let k = 0; k < 6; k++) {
      stone({ wear: 0.1 });
      const e = c + s * 0.5,
        y = y0 + (k * (y1 - y0)) / 6,
        w = k % 2 ? 0.14 : 0.24;
      laid(
        F,
        [
          [e, y + 0.003],
          [e, y + (y1 - y0) / 6 - 0.003],
        ],
        [
          [0, bk],
          [0, 0],
          [0.03, 0.03],
          [w, 0.03],
          [w + 0.01, -0.01],
        ],
        [c, 1],
      );
    }
  stone();
  block(F, R4(p - 0.26, q + 0.26, y1, y1 + 0.26), bk, 0.04, { b: 0.02 });
}
export function corbelS(F, u, top, reach, w, h) {
  str(
    F,
    u - w / 2,
    u + w / 2,
    prof(-0.01, top - h)
      .to(reach * 0.3, top - h)
      .ogee(reach * 0.6, h * 0.75, 4)
      .to(reach, top - h * 0.22)
      .to(reach, top)
      .to(-0.01, top).p,
    { capAo: 0.9 },
  );
}
function pierW(F, z) {
  const a = z === L.z0 ? z : z - PW,
    b = z + PW,
    d = PD + 0.06,
    y0 = 0.82,
    mid = [(a + b) / 2, -1];
  const ring = (k, e = 0) => [
    [a, k],
    [a, d + e],
    [b, d + e],
    [b, k],
  ];
  for (const [t, p, q] of [
    [OLD_T, y0 - 0.05, D.string],
    [RAISED_T, D.string + 0.15, 7.6],
  ]) {
    br(t);
    face(F, a, b, p, q, d, [], { vstep: 1.2 });
    bx(F, a, b, p, q, 0, d, { sides: 6 });
  }
  stone({ wear: 0.1 });
  run(
    F,
    ring(0.1),
    [
      [0.05, LOW],
      [0.05, 0.6],
      [0.04, 0.615],
      [0.04, y0 - 0.09],
      [0, y0],
      [-0.03, y0],
    ],
    mid,
  );
  stone({ wear: 0.05 });
  run(F, ring(PD - 0.02, 0.005), impostP(2.64, 0.17, 0.035, -0.05), mid);
  stone();
  run(F, ring(0.1), stringP(0), mid);
  if (z > L.z0 && z < L.z1) {
    stone({ t: 0.97 });
    latheV(
      F,
      z,
      d,
      [
        [0.13, 4.2],
        [0.13, 4.27],
        [0.085, 4.35],
        [0.075, 5.88],
        [0.13, 6.0],
      ],
      8,
    );
    bx(F, z - 0.16, z + 0.16, 6.0, 6.06, d, d + 0.14);
    stone();
    block(F, R4(z - 0.2, z + 0.2, 6.06, 6.9), d - 0.02, d + 0.012);
    stone();
    str(F, a - 0.02, b + 0.02, [
      [d - 0.02, 7.5],
      [d + 0.04, 7.58],
      [d + 0.04, 7.935],
      [d - 0.1, 7.935],
    ]);
  } else {
    stone();
    corbelS(F, clamp(z, L.z0 + 0.16, L.z1), 7.935, 0.4, 0.3, 0.42);
  }
}
function upper(F, i, za, zb) {
  const c = (za + zb) / 2,
    d = 0.07,
    op = opening(c, 1.05, 4.75, 6.7, 0.6),
    a = c - 1.05,
    b = c + 1.05,
    top = 7.8,
    y0 = D.string + 0.15,
    cr = op.spring + op.rise;
  br(RAISED_T);
  face(F, za + PW, a, y0, top, d, [], big);
  face(F, b, zb - PW, y0, top, d, [], big);
  face(F, a, b, y0, op.y0, d, [], big);
  spandrel(F, op, top, d, big, 12);
  reveals(F, op, d, 0, { n: 12 });
  strip(F, op.us(12), op.y0, op.top, 0, { shade: shadeIn(op, 0.2), vstep: 1 });
  if (i < 2) headers(F, za + PW + 0.02, zb - PW - 0.02, 4.35, d, { out: 0.045 });
  if (i === 0) tiePlate(F, c + 0.3, 5.6, 0, false, 0.28);
  br(tint(RAISED_T, 0.8));
  str(
    F,
    za + PW,
    zb - PW,
    [
      [d, 4.425],
      [d + 0.055, 4.425],
      [d + 0.055, 4.495],
      [d, 4.5],
    ],
    { cap: false },
  );
  str(
    F,
    za + PW,
    zb - PW,
    [
      [d, 7.62],
      [0.12, 7.62],
      [0.12, 7.8],
    ],
    { cap: false },
  );
  stone({ t: 0.93 });
  str(F, a - 0.08, b + 0.08, [
    [0, 4.66],
    [d + 0.02, 4.66],
    [d + 0.05, 4.7],
    [d + 0.05, 4.76],
    [0, 4.79],
  ]);
  arcRun(
    F,
    op.line(12),
    [
      [0, d],
      [0.025, d + 0.03],
      [0.14, d + 0.03],
      [0.16, d],
    ],
    [c, op.cy],
  );
  stone({ t: 1.04 });
  keyB(F, c, cr - 0.02, cr + 0.23, 0.1, d + 0.06);
  for (const s of [-1, 1]) bx(F, c + s * 1.02, c + s * 1.2, op.spring - 0.12, op.spring + 0.03, 0, d + 0.05);
}
