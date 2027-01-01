import { L, ss } from '../layout.js';
import { PI, D, frame, fbox } from './arch-geo.js';
import {
  BH,
  K,
  begin,
  finish,
  tag,
  use,
  fq,
  bx,
  R4,
  block,
  prof,
  run,
  str,
  arc,
  arcRun,
  face,
  strip,
  lengths,
} from './arch-masonry-geo.js';
import { stone, voussoir, impostP, stoppedPlinth, cope, laid } from './arch-masonry-stone.js';
import { wall as br, headers, tiePlate } from './arch-masonry-brick.js';
import { buildArch, HOOD } from './arch-masonry-arch.js';
import { corridor } from './arch-masonry-wing.js';
import { westWall, opening, spandrel, corbelS } from './arch-masonry-west.js';
const FOOT = D.foot;
export const W_WEST = frame([L.x0, 0, 0], [0, 0, 1], [1, 0, 0]);
export const W_PART = frame([0, 0, L.z0], [1, 0, 0], [0, 0, 1]);
export const W_BACK = frame([0, 0, L.wz1], [1, 0, 0], [0, 0, -1]);
export const W_EAST = frame([L.x1, 0, 0], [0, 0, 1], [-1, 0, 0]);
export const W_SOUTH = frame([0, 0, L.z1], [1, 0, 0], [0, 0, -1]);
export const W_WEAST = frame([L.wx1, 0, 0], [0, 0, 1], [-1, 0, 0]);
export const W_WEND = frame([0, 0, L.wz0], [1, 0, 0], [0, 0, 1]);
export const LEAKS = [
  { p: [L.x0, 2.1, -7.65], r: 0.8, strength: 1.0, kind: 'seep' },
  { p: [L.x0 + 0.25, 7.9, -4.6], r: 0.5, strength: 0.7, kind: 'gutter' },
  { p: [-4.9, D.cornice, L.z0], r: 0.5, strength: 0.6, kind: 'crack' },
  ...(D.wingBays > 3
    ? [{ p: [L.wx0, 3.6, (D.wingRibs[3] + D.wingRibs[4]) / 2], r: 0.8, strength: 0.8, kind: 'seep' }]
    : []),
];
for (const l of LEAKS) {
  l.x = l.p[0];
  l.z = l.p[2];
}
const PT = [0.95, 0.92, 0.88];
const NICHE_D = 0.24;
const NICHES = [1.75, 3.95].map((cu) => opening(cu, 0.78, 0.85, 2.6, 0.78));
const settle = (x) => -0.016 * ss(-3.3, -5.5, x);
function partition() {
  const F = W_PART,
    B = W_BACK,
    cx = L.archX,
    R = L.archHW,
    X1 = L.x1 + 0.2,
    top = L.partBrick - 0.06,
    T = L.partT;
  const op = opening(cx, R + 0.4, FOOT, L.archSpring, R + 0.4),
    RW = R + 0.4;
  const ao = (u, y) => {
    const k = ss(L.x0, L.x0 + 0.8, u),
      t = ss(0, 0.5, top - 0.2 - y);
    return [(0.68 + 0.32 * k) * (0.8 + 0.2 * t), 0.4 * (1 - Math.min(k, t)), null, 0.5 * (1 - k)];
  };
  const src = LEAKS[2].p,
    sh = (u, y) => {
      const s = ao(u, y),
        k = ss(0.9, 0, Math.abs(u - src[0])) * ss(3.9, 2.8, y);
      return [s[0], s[1], [1 - 0.2 * k, 1 - 0.19 * k, 1 - 0.17 * k], s[3], 0.3 * k];
    };
  br(PT);
  for (const s of [-1, 1]) {
    const p = cx + s * (R + 0.2),
      q = cx + s * RW;
    face(F, Math.min(p, q), Math.max(p, q), FOOT, L.archSpring, 0);
  }
  face(F, L.x0, cx - RW, FOOT, top, 0, [], { shade: sh });
  spandrel(F, op, top, 0, { shade: ao }, 40);
  const ob = opening(cx, R + 0.24, FOOT, L.archSpring, R + 0.24);
  let prev = cx + RW;
  for (const n0 of NICHES) {
    const n = opening(n0.cu, n0.hw + 0.13, n0.y0 - 0.05, n0.spring, n0.hw + 0.13),
      a = n.cu - n.hw,
      b = n.cu + n.hw;
    face(F, prev, a, FOOT, top, 0, [], { shade: ao });
    prev = b;
    face(F, a, b, FOOT, n.y0, 0, [], { shade: ao });
    spandrel(F, n, top, 0, { shade: ao });
  }
  face(F, prev, X1, FOOT, top, 0, [], { shade: ao });
  face(B, L.x0, cx - ob.hw, FOOT, top, 0, [], { shade: ao, step: 0.9 });
  face(B, cx + ob.hw, X1, FOOT, top, 0, [], { shade: ao, step: 1.5 });
  spandrel(B, ob, top, 0, { shade: ao }, 32);
  face(frame([X1, 0, 0], [0, 0, 1], [1, 0, 0]), L.wz1, L.z0, FOOT, top, 0);
  tiePlate(F, cx - R - 1.0, 3.3, 0, true, 0.22);
  tiePlate(F, 0.5, 3.3, 0, false, 0.16);
  tag('partition');
  buildArch(F);
  use('stone', { t: 0.8 });
  bx(F, cx - R, cx + R, -0.3, -0.03, -T - 0.1, 0.12, { sides: 9, back: true });
  for (const sd of [-1, 1]) {
    stone({ wear: 0.4 });
    block(F, R4(cx + sd * (R + 0.01), cx + sd * (R - 0.07), -0.1, 0.018), -T - 0.08, 0.1, { b: 0.008 });
  }
  tag('arch');
  stoppedPlinth(F, L.x0, cx - R - 0.46, 0, FOOT, 0.49, 0, 1);
  stoppedPlinth(F, cx + R + 0.46, L.x1, 0, FOOT, 0.49, 1, 0);
  stoppedPlinth(B, L.x0, cx - R - 0.42, 0, FOOT, 0.49, 0, 1);
  stoppedPlinth(B, cx + R + 0.42, X1 + 0.04, 0, FOOT, 0.49, 1, 0);
  const hy = 50 * BH,
    c0 = D.cornice,
    c1 = L.partBrick,
    clear = (y) => Math.sqrt(Math.max(0, (HOOD + 0.02) ** 2 - (y - L.archSpring) ** 2));
  headers(F, L.x0 + 0.25, L.x1, hy, 0, { out: 0.05, skip: (u) => Math.abs(u - cx) < clear(hy) + 0.06 });
  for (const [a, b] of [
    [L.x0 + 0.19, cx - clear(hy)],
    [cx + clear(hy), L.x1 + 0.2],
  ]) {
    br([0.75, 0.73, 0.76]);
    str(
      F,
      a,
      b,
      [
        [-0.01, hy + BH],
        [0.07, hy + BH],
        [0.07, c0 + 0.01],
      ],
      { step: 1.2, crease: 0.5 },
    );
  }
  const cp = prof(-T, c0)
    .to(0, c0)
    .to(0.09, c0)
    .to(0.1, c0 + 0.01)
    .to(0.1, c0 + 0.05)
    .ogee(0.06, 0.07, 4, -1)
    .to(0.18, c0 + 0.125)
    .to(0.18, c1 - 0.025)
    .to(0.155, c1)
    .to(-0.18, c1)
    .to(-T - 0.02, c1).p;
  for (const [a, b] of lengths(L.x0, X1 + 0.12, 1.1))
    cope(F, a, b, cp, { seat: D.gableZ - L.z0, tilt: 0.012, sag: settle((a + b) / 2) * 2 });
  stone();
  str(B, L.x0, X1 + 0.1, [
    [-0.02, c0 + 0.08],
    [0.05, c0 + 0.1],
    [0.1, c0 + 0.15],
    [0.1, c1 - 0.012],
    [-0.02, c1 - 0.012],
  ]);
  for (const n of NICHES) niche(F, n);
  tag('niches');
}
function niche(F, n) {
  const c = n.cu,
    e = n.hw,
    bk = -NICHE_D,
    a = c - e,
    b = c + e;
  use('stone', { t: 0.55, vary: 0, cav: 0.8, ao: 0.7 });
  arcRun(
    F,
    [[b, n.y0], ...n.line(24).reverse(), [a, n.y0]],
    [
      [0.012, bk],
      [0.012, -0.04],
      [0.07, -0.012],
      [0.19, -0.012],
    ],
    [c, 1.8],
    { cap: false },
  );
  br([0.7, 0.71, 0.74]);
  const gn = opening(c, e + 0.02, 0, n.spring, e + 0.02);
  strip(F, gn.us(20), n.y0, gn.top, bk, {
    vstep: 0.4,
    shade: (u, y) => {
      const k = ss(0, 0.45, Math.min(e - Math.abs(u - c), (n.top(u) - y) * 0.8));
      return [0.6 + 0.4 * k, 0.15 + 0.5 * (1 - k), null, 0.6 * (1 - k)];
    },
  });
  stone({ wear: 0.25, moss: 0.1, t: 0.93 });
  str(
    F,
    a - 0.16,
    b + 0.16,
    prof(bk - 0.02, 0.72)
      .to(0.03, 0.72)
      .to(0.04, 0.74)
      .ogee(0.05, 0.045, 3, -1)
      .to(0.105, 0.79)
      .to(0.105, 0.835)
      .to(0.09, 0.85)
      .to(bk - 0.02, 0.87).p,
    { capAo: 0.9, capCav: 0, step: 0.7 },
  );
  const NT = [0.95, 0.94, 0.92];
  const sec = (() => {
    const r = 0.07,
      q = [0, 0.3, 0.55, 0.8, 1].map((t) => [r * (1 - Math.cos(t * 1.9)), 0.04 - r + r * Math.sin(t * 1.9)]);
    return [
      [0, bk - 0.01],
      ...q,
      [r * 1.35 + 0.01, 0.012, 0, 0, 0.75],
      [r * 1.4 + 0.03, 0.025],
      [0.19, 0.03],
      [0.21, 0.02],
      [0.21, -0.01],
    ];
  })();
  for (const s of [-1, 1]) {
    stone({ wear: 0.1, t: NT });
    corbelS(F, c + s * (e - 0.02), 0.725, 0.08, 0.14, 0.22);
    const x = c + s * e;
    const yA = 0.865,
      yB = n.spring - 0.14,
      yM = 1.62;
    for (const [p, q] of [
      [yA, yM - 0.005],
      [yM + 0.005, yB],
    ]) {
      stone({ wear: 0.05, t: NT });
      laid(
        F,
        [
          [x, p],
          [x, q],
        ],
        sec,
        [c, 1.5],
        { wall: -0.06 },
      );
    }
    stone({ wear: 0.1, t: NT });
    run(
      F,
      [
        [x, bk],
        [x, 0.03],
        [x + s * 0.27, 0.03],
        [x + s * 0.27, -0.02],
      ],
      impostP(n.spring, 0.15, 0.05, -0.06),
      [x + s * 0.14, -0.4],
    );
  }
  const N = 9;
  for (let k = 0; k < N; k++) {
    stone({ t: NT, vary: 0.1 });
    voussoir(F, c, n.spring, e, (PI * k) / N, (PI * (k + 1)) / N, sec, {
      n: 4,
      g: 0.005,
      e: 0.014,
      drop: 0.016,
      wall: -0.08,
    });
  }
  stone({ t: 0.95 });
  arcRun(
    F,
    arc(c, n.spring, e + 0.2, 0, PI, 40),
    [
      [0, 0.0, 0, 0, 0.7],
      [0, 0.08, 0, 0, 0.8],
      [0.02, 0.11],
      [0.05, 0.115],
      [0.07, 0.1],
      [0.09, -0.01],
    ],
    [c, n.spring],
    { cap: false },
  );
  stone({ t: 1.0 });
  voussoir(
    F,
    c,
    n.spring,
    e - 0.01,
    PI / 2 - 0.15,
    PI / 2 + 0.15,
    [
      [0, bk + 0.02],
      [0, 0.08],
      [0.02, 0.12],
      [0.3, 0.13],
      [0.32, 0.11],
      [0.32, -0.01],
    ],
    { n: 2 },
  );
}
export function plinth(C, F, u0, u1, h, o = {}) {
  const own = !K;
  if (own) begin(C);
  const din = o.din ?? 0.12,
    dout = o.dout ?? 0.22,
    y = h - 0.11;
  const end = (s0, s1, a, b, c, e) => {
    for (const [u, s] of [
      [u0, -1],
      [u1, 1],
    ])
      fq(F, [u, a, s0], [u, a, s1], [u, b, e], [u, b, c], [s, 0, 0]);
  };
  br(o.t || [0.95, 0.95, 0.92]);
  face(F, u0, u1, FOOT, y, din, [], {
    step: 1.2,
    vstep: 0.5,
    shade: (u, v) => {
      const k = ss(0, 0.25, y - v);
      return [0.75 + 0.25 * k, 0.35 * (1 - k)];
    },
  });
  face(F, u0, u1, -0.2, y, -dout, [], { step: 3, vstep: 1.2, back: true });
  end(-dout, din, FOOT, y, -dout, din);
  const P = [
    [din - 0.01, y],
    [din + 0.02, y],
    [din + 0.05, y + 0.03],
    [din + 0.05, h - 0.025],
    [din + 0.025, h],
    [0, h],
    [-0.07, h],
    [-dout - 0.05, h - 0.025],
    [-dout - 0.06, y - 0.02],
    [-dout, y - 0.02],
  ];
  for (const [a, b] of lengths(u0, u1, 1.2))
    cope(F, a, b, P, { cap: false, seat: 0, tilt: o.cheap ? 0.004 : 0.012, sag: o.sag ? o.sag((a + b) / 2) : 0 });
  end(-dout - 0.05, din + 0.045, y, h - 0.02, -dout - 0.04, din + 0.03);
  if (own) finish();
}
function plinths(C) {
  plinth(C, W_EAST, L.z0, L.z1 - 0.17, L.plinth, { sag: (u) => -0.012 * Math.exp(-(((u + 1.5) / 1.2) ** 2)) });
  plinth(C, W_SOUTH, L.x0, D.doorX - D.doorHW - 0.06, L.plinth, { cheap: true });
  plinth(C, W_SOUTH, D.doorX + D.doorHW + 0.06, L.x1 + 0.28, L.plinth, { cheap: true });
  plinth(C, W_WEAST, L.wz0 - 0.28, L.wz1, D.wingPlinth, { din: 0.1, dout: 0.2, cheap: true });
  for (const z of D.ribs.slice(1)) {
    br(PT);
    const y1 = L.plinth - 0.15;
    face(W_EAST, z - 0.27, z + 0.27, FOOT + 0.2, y1, 0.24, [], { vstep: 0.5 });
    for (const s of [-1, 1])
      fq(
        W_EAST,
        [z + s * 0.27, -0.25, -0.3],
        [z + s * 0.27, -0.25, 0.24],
        [z + s * 0.27, y1, 0.24],
        [z + s * 0.27, y1, -0.3],
        [s, 0, 0],
      );
    face(W_EAST, z - 0.27, z + 0.27, -0.2, y1, -0.3, [], { back: true, step: 1, vstep: 2 });
    stone({ wear: 0.1 });
    const w = 0.27,
      P = [
        [-0.05, y1],
        [0.015, y1 + 0.005],
        [0.02, y1 + 0.03],
        [0.045, y1 + 0.07],
        [0.05, y1 + 0.08],
        [0.05, L.plinth + 0.03],
        [0.04, L.plinth + 0.04],
        [-0.2, L.plinth + 0.04],
      ];
    run(
      W_EAST,
      [
        [z - w, -0.3],
        [z - w, 0.24],
        [z + w, 0.24],
        [z + w, -0.3],
      ],
      P,
      [z, 0],
      { cap: false },
    );
    const t = L.plinth + 0.04;
    fq(
      W_EAST,
      [z - w + 0.2, t, -0.3],
      [z + w - 0.2, t, -0.3],
      [z + w - 0.2, t, 0.04],
      [z - w + 0.2, t, 0.04],
      [0, 1, 0],
    );
  }
  stone({ wear: 0.5 });
  C.stone.piece(0.05, 0.4);
  fbox(C.stone, W_SOUTH, D.doorX - D.doorHW - 0.1, D.doorX + D.doorHW + 0.1, FOOT, 0.02, -0.35, 0.08, 0.012);
}
export function buildMasonry(C) {
  begin(C);
  partition();
  westWall(W_WEST);
  corridor(W_WEST, L.wz0 - 0.3);
  tag('corridor');
  plinths(C);
  tag('plinths');
  buildMasonry.stats = { ranges: K.ranges, offGrid: K.offGrid, free: K.free.tris };
  finish();
}
