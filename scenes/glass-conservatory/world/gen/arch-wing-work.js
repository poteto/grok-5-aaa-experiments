import { W, TANK as K, TAP, TAPOUT, PIPE, STAGE } from './arch-wing-plan.js';
import {
  PI,
  TAU,
  MATS,
  X,
  range,
  mix,
  ss,
  noise,
  f3,
  c3,
  cmix,
  sub,
  madd,
  norm,
  len,
  mix3,
  makeRng,
  frame,
  blk,
  sweepP,
  rprof,
  bar,
  rod,
  latheS,
  bolt,
  poly,
  arc2,
  prism,
} from './arch-wing-geo.js';
const STONE = [0.24, 0.228, 0.205],
  BRICK = [0.14, 0.075, 0.058],
  IRON = [0.05, 0.07, 0.058],
  BRASS = [0.55, 0.4, 0.18],
  WOOD = [0.135, 0.105, 0.08];
export function bend(P, r = 0.1, n = 6) {
  const o = [P[0]];
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1],
      b = P[i],
      c = P[i + 1],
      l1 = len(sub(a, b)),
      l2 = len(sub(c, b)),
      rr = Math.min(r, l1 * 0.45, l2 * 0.45),
      p = madd(b, norm(sub(a, b)), rr),
      q = madd(b, norm(sub(c, b)), rr);
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      o.push(mix3(mix3(p, b, t), mix3(b, q, t), t));
    }
  }
  o.push(P[P.length - 1]);
  return o;
}
const long = (a, b, st = 1.2) => range(0, 1, Math.max(1, Math.ceil(len(sub(b, a)) / st))).map((t) => mix3(a, b, t));
export function buildWork(C) {
  tank(C);
  tap(C);
  supply(C);
  staging(C);
}
function tank(C) {
  const { brick: B, stone: S } = C,
    yb = Math.max(0.1, K.bed - 0.03),
    t = 0.065,
    ox1 = K.bx1 + t,
    oz0 = K.bz0 - t,
    oz1 = K.bz1 + t,
    yt = K.rim - 0.05;
  for (const z of [oz0 + 0.22, K.cz, oz1 - 0.22]) {
    B.use(BRICK, 0.04, { moss: 0.15 });
    blk(B, W.x0, -0.05, z - 0.11, ox1 - 0.16, yb, z + 0.11, 0.005, { skip: 'xyY' });
  }
  B.use(c3(BRICK, 0.7), 0, { ao: 0.6, moss: 0.3 });
  blk(B, W.x0, -0.05, oz0 + 0.22, W.x0 + 0.3, yb, oz1 - 0.22, 0, { skip: 'xyzZY' });
  S.use(c3(STONE, 1.08), 0.02, { edge: 0.4, wear: 0.3 });
  const O = (i, y0, y1, bv) => blk(S, W.x0, y0, oz0 + i, ox1 - i, y1, oz1 - i, bv, { skip: 'xY', soft: 0.25 });
  for (const [y0, y1] of [
    [yb, yb + 0.07],
    [yt - 0.06, yt],
  ])
    O(0, y0, y1, 0.008);
  O(0.018, yb + 0.01, yt, 0);
  blk(S, W.x0, yb + 0.07, oz0, ox1, yb + 0.071, oz1, 0, { skip: 'xXyzZ' });
  for (const z of [oz0, ...(oz1 - oz0 > 1 ? [K.cz - 0.035] : []), oz1 - 0.07])
    blk(S, ox1 - 0.07, yb + 0.07, z, ox1, yt - 0.06, z + 0.07, 0.005, { skip: 'yY', soft: 0.25 });
  for (const z of [oz0, oz1 - 0.04])
    blk(S, W.x0 + 0.22, yb + 0.07, z, W.x0 + 0.29, yt - 0.06, z + 0.04, 0.005, { skip: 'yY', soft: 0.25 });
  const { bx0, bx1: ix1, bz0: iz0, bz1: iz1 } = K,
    ccx = (bx0 + ix1) / 2,
    ccz = (iz0 + iz1) / 2,
    hx = (ix1 - bx0) / 2,
    hz = (iz1 - iz0) / 2;
  S.use([0.17, 0.16, 0.135], 0, { hue: 0 });
  const Q = [
    [1, -1],
    [1, 1],
    [-1, 1],
    [-1, -1],
  ];
  for (const [y0, y1, c, wet] of [
    [yt + 0.005, K.water, 0.95, 0.3],
    [K.water, K.bed, 0.45, 1],
  ]) {
    S.use(c3(STONE, c), 0, { wet, ao: c, hue: 0 });
    Q.forEach((a, i) => {
      const b = Q[(i + 1) % 4],
        p = (q, y) => [ccx + q[0] * hx, y, ccz + q[1] * hz];
      poly(S, [p(a, y0), p(b, y0), p(b, y1), p(a, y1)], [-(a[0] + b[0]), 0, -(a[1] + b[1])]);
    });
  }
  poly(
    S,
    Q.map((q) => [ccx + q[0] * hx, K.bed, ccz + q[1] * hz]),
    [0, 1, 0],
  );
  const lip = (x0, x1, z0, z1) => {
    S.use(c3(STONE, 1.15), 0.03, { edge: 0.4, wear: 0.5, wet: 0.15 });
    blk(S, x0 + 0.001, yt, z0 + 0.001, x1 - 0.001, K.rim, z1 - 0.001, 0.007, { soft: 0.2 });
  };
  const e = 0.018;
  lip(K.bx1, ox1 + e, K.bz0, K.cz);
  lip(K.bx1, ox1 + e, K.cz, K.bz1);
  lip(W.x0, ox1 + e, oz0 - e, K.bz0);
  lip(W.x0, ox1 + e, K.bz1, oz1 + e);
  lip(W.x0, K.bx0, K.bz0, K.bz1);
  const m = C.water,
    w = 0.012;
  m.col = MATS.water;
  m.ex = [K.water - K.bed, 0, 0, 0];
  for (const [x, z] of [
    [bx0 - w, iz0 - w],
    [bx0 - w, iz1 + w],
    [ix1 + w, iz1 + w],
    [ix1 + w, iz0 - w],
  ])
    m.v(x, K.water, z, 0, 1, 0, x, z);
  m.quad(0, 1, 2, 3);
  const Fw = frame([W.x0, 0, 0], [0, 0, 1], [1, 0, 0]),
    hw = 0.34,
    sh = 1.4,
    sz = TAP[2];
  S.use([0.25, 0.236, 0.212], 0.02, { edge: 0.5, wear: 0.4, wet: 0.1 });
  const outline = [[sz - hw, K.rim - 0.02], [sz + hw, K.rim - 0.02], ...arc2(sz, sh, hw, 0, PI, 28, 0.32)];
  prism(S, Fw, outline, -0.01, 0.04, 0.01);
}
function tap(C) {
  const G = C.brass,
    [tx, ty, tz] = TAP,
    x0 = W.x0 + 0.04;
  G.use(BRASS, 0.03, { wear: 0.25, edge: 0.5 });
  const tarnish = (v0) =>
    G.each(v0, (d, o) => {
      const k = 0.5 + 0.5 * f3(d[o] * 40, d[o + 1] * 40, d[o + 2] * 40, 2),
        c = cmix(G.pc, [0.16, 0.2, 0.13], 0.55 * ss(0.45, 0.8, k));
      d[o + 8] = c[0];
      d[o + 9] = c[1];
      d[o + 10] = c[2];
    });
  const v0 = G.n,
    Xd = [1, 0, 0];
  latheS(
    G,
    [x0 - 0.01, ty, tz],
    [
      [0.085, 0],
      [0.085, 0.02],
      [0.07, 0.035],
      [0.045, 0.045],
      [0.03, 0.06],
      [0.022, 0.07],
    ],
    20,
    { dir: Xd },
  );
  latheS(
    G,
    [x0 + 0.05, ty, tz],
    [
      [0.022, 0],
      [0.022, tx - x0 - 0.05],
    ],
    12,
    { dir: Xd },
  );
  latheS(
    G,
    [PIPE.x + 0.06, ty, tz],
    [
      [0.036, 0],
      [0.038, 0.006],
      [0.038, 0.03],
      [0.034, 0.036],
      [0.02, 0.037],
    ],
    6,
    { dir: Xd, crease: 1.1 },
  );
  latheS(
    G,
    [tx, ty, tz],
    [
      [0, -0.05],
      [0.025, -0.045],
      [0.042, -0.02],
      [0.044, 0.01],
      [0.036, 0.04],
      [0.034, 0.06],
      [0.04, 0.065],
      [0.04, 0.085],
      [0.028, 0.1],
      [0.016, 0.115],
      [0.016, 0.13],
      [0.009, 0.135],
      [0.009, 0.17],
    ],
    18,
    { crease: 0.6 },
  );
  const [ox, oy, oz] = TAPOUT;
  rod(
    G,
    bend(
      [
        [tx - 0.01, ty - 0.005, tz],
        [ox, ty - 0.005, oz],
        [ox, oy + 0.02, oz],
      ],
      0.06,
      8,
    ),
    (t) => mix(0.024, 0.018, t),
    12,
  );
  latheS(
    G,
    [ox, oy, oz],
    [
      [0.012, 0.012],
      [0.012, 0],
      [0.021, 0],
      [0.025, 0.006],
      [0.025, 0.016],
      [0.018, 0.025],
    ],
    14,
  );
  const hy = ty + 0.17,
    rot = 0.5;
  latheS(
    G,
    [tx, hy - 0.012, tz],
    [
      [0.012, 0],
      [0.018, 0.01],
      [0.016, 0.025],
      [0, 0.032],
    ],
    10,
  );
  for (let k = 0; k < 4; k++) {
    const a = rot + (k * PI) / 2;
    latheS(
      G,
      [tx, hy + 0.002, tz],
      [
        [0.008, 0],
        [0.007, 0.045],
        [0.013, 0.055],
        [0.013, 0.064],
        [0, 0.072],
      ],
      8,
      { dir: [Math.cos(a), 0, Math.sin(a)] },
    );
  }
  tarnish(v0);
  G.each(v0, (d, o) => {
    if (d[o + 1] > hy - 0.015) {
      d[o + 8] = 0.6;
      d[o + 9] = 0.45;
      d[o + 10] = 0.2;
      d[o + 16] = 0.05;
    }
  });
}
function flange(m, c, dir, r) {
  const R = r * 1.75;
  latheS(
    m,
    c,
    [
      [r, -0.03],
      [r * 1.2, -0.014],
      [R, -0.012],
      [R, 0.012],
      [r * 1.2, 0.014],
      [r, 0.03],
    ],
    14,
    { dir, crease: 0.9 },
  );
  const xf = X.alignY(dir, c);
  for (let k = 0; k < 4; k++) {
    const a = ((k + 0.5) / 4) * TAU;
    for (const s of [1, -1])
      bolt(
        m,
        X.apply(xf, [Math.cos(a) * r * 1.48, s * 0.012, Math.sin(a) * r * 1.48]),
        X.applyDir(xf, [0, s, 0]),
        r * 0.2,
      );
  }
}
function supply(C) {
  const I = C.iron,
    { x, y, r, z0, z1, zd } = PIPE,
    col = [0.055, 0.068, 0.06],
    weep = WEEP[2];
  I.use(col, 0.03, { wear: 0.15, edge: 0.7 });
  const path = bend(
    [
      [W.x0 - 0.3, y, z1],
      [x, y, z1],
      [x, y, zd],
      [x, TAP[1], zd],
    ],
    0.08,
    6,
  );
  const pts = [path[0]];
  for (let i = 1; i < path.length; i++) pts.push(...long(path[i - 1], path[i], 0.6).slice(1));
  const v0 = I.n;
  rod(I, pts, r, 12);
  I.each(v0, (d, o) => {
    const near = Math.exp(-Math.abs(d[o + 2] - weep) / 0.4) * (d[o + 4] < 0.2 ? 1 : 0.3);
    d[o + 16] = Math.max(d[o + 16], 0.1 + 0.7 * near);
    d[o + 18] = near;
  });
  flange(I, [W.x0 + 0.02, y, z1], [1, 0, 0], r);
  const joints = [z1 - 0.5];
  for (let z = z1 - 0.5 - W.bay; z > z0 + 0.4; z -= W.bay) joints.push(z);
  for (let i = joints.length - 1; i >= 0; i--)
    if (Math.abs(joints[i] - weep) < 0.6 || joints[i] < zd + 0.6) joints.splice(i, 1);
  joints.push(weep);
  for (const j of joints) {
    I.use(col, 0.05, { wear: j === weep ? 0.9 : 0.35, wet: j === weep ? 1 : 0, edge: 0.6 });
    flange(I, [x, y, j], [0, 0, 1], r);
  }
  I.use(col, 0.05, { wear: 0.3, edge: 0.6 });
  flange(I, [x, y, zd + 0.3], [0, 0, 1], r);
  flange(I, [x, y - 0.3, zd], [0, 1, 0], r);
  latheS(
    I,
    [x - 0.1, TAP[1], z0],
    [
      [0.05, 0],
      [0.056, 0.01],
      [0.056, 0.15],
      [0.045, 0.16],
      [0.025, 0.165],
    ],
    18,
    { dir: [1, 0, 0] },
  );
  latheS(
    I,
    [x, TAP[1], zd],
    [
      [r, 0.04],
      [r * 1.25, 0.06],
      [r * 1.25, 0.1],
      [r, 0.11],
    ],
    14,
  );
  for (let z = z1 - 1.0; z > z0 + 0.4; z -= 1.3) {
    if (W.ribs.some((q) => Math.abs(q - z) < 0.32) || joints.some((q) => Math.abs(q - z) < 0.15)) continue;
    I.use([0.045, 0.055, 0.05], 0.06, { wear: 0.3 });
    blk(I, W.x0 - 0.3, y - 0.25, z - 0.03, W.x0 + 0.012, y, z + 0.03, 0.003, { skip: 'x' });
    bar(I, [W.x0, y - r - 0.012, z], [x + r + 0.02, y - r - 0.012, z], 0.03, 0.016, [0, 0, 1], { c: 0, cap: 'b' });
    bar(I, [W.x0, y - 0.22, z], [x + 0.01, y - r - 0.012, z], 0.024, 0.012, [0, 0, 1], { c: 0 });
    latheS(
      I,
      [x, y, z],
      [
        [r, -0.016],
        [r + 0.007, -0.015],
        [r + 0.007, 0.015],
        [r, 0.016],
      ],
      14,
      { dir: [0, 0, 1] },
    );
    bolt(I, [W.x0 + 0.012, y - 0.12, z], [1, 0, 0], 0.01);
  }
  const vy = 2.05;
  I.use(col, 0.03, { wear: 0.3, edge: 0.6 });
  latheS(
    I,
    [x, vy, zd],
    [
      [r, -0.14],
      [r * 1.5, -0.13],
      [r * 1.5, -0.11],
      [r * 1.1, -0.1],
      [r * 1.7, -0.02],
      [r * 1.7, 0.03],
      [r * 1.1, 0.1],
      [r * 1.5, 0.11],
      [r * 1.5, 0.13],
      [r, 0.14],
    ],
    14,
  );
  const G = C.brass;
  G.use(c3(BRASS, 0.8), 0.05, { wear: 0.4 });
  latheS(
    G,
    [x, vy, zd],
    [
      [0.045, 0.05],
      [0.045, 0.09],
      [0.03, 0.12],
      [0.012, 0.14],
      [0.012, 0.24],
      [0, 0.245],
    ],
    12,
    { dir: [1, 0, 0] },
  );
  const wc = [x + 0.22, vy, zd];
  const ring = arc2(0, 0, 0.08, 0, TAU, 20).map((q) => [wc[0], vy + q[1], zd + q[0]]);
  G.use(BRASS, 0.05, { wear: 0.2 });
  rod(G, ring, 0.011, 6);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU;
    rod(G, [wc, [wc[0], vy + Math.cos(a) * 0.08, zd + Math.sin(a) * 0.08]], 0.007, 5);
  }
}
export const WEEP = [PIPE.x, PIPE.y - PIPE.r * 1.7, PIPE.z0 + W.bay * 2];
function staging(C) {
  const { wood: Wd, iron: I } = C,
    rng = makeRng(321),
    { x0, x1, z0, z1, top } = STAGE;
  const nF = Math.max(3, Math.round((z1 - z0) / 1.35) + 1),
    fz = range(z1 - 0.2, z0 + 0.2, nF - 1),
    th = 0.036,
    ys = top - th;
  const fa = x0 + 0.09,
    fb = x1 - 0.09,
    lw = 0.042,
    ya = ys - 0.11,
    sh = 0.288,
    yb = sh - 0.028;
  const TIM = [0.115, 0.088, 0.066];
  const T = (a, b, w, h, S, e = 0) => {
    Wd.use(TIM, 0.1, { edge: 0.5, wear: e, moss: 0.04 });
    const r = rng() * 4,
      v0 = Wd.n;
    bar(Wd, a, b, w, h, S, { c: 0.007, cap: true });
    Wd.each(v0, (d, o) => {
      d[o + 7] += r;
      if (d[o + 4] < -0.5) d[o + 11] *= 0.8;
    });
  };
  const iron = () => I.use(IRON, 0.05, { wear: 0.15, edge: 0.6 });
  fz.forEach((z, i) => {
    for (const x of [fa, fb]) {
      T([x, 0.08, z], [x, ys - 0.06, z], lw * 2, lw * 2, [1, 0, 0], 0.1);
      I.use(c3(IRON, 0.75), 0.04, { wear: 0.1, edge: 0.3 });
      blk(I, x - 0.062, -0.03, z - 0.062, x + 0.062, 0.012, z + 0.062, 0.004, { skip: 'y' });
      blk(I, x - lw - 0.007, 0.01, z - lw - 0.007, x + lw + 0.007, 0.12, z + lw + 0.007, 0.005, { skip: 'y' });
      iron();
      bolt(I, [x - lw - 0.007, 0.07, z], [-1, 0, 0], 0.01);
      if (x === fa) {
        blk(I, x - lw - 0.006, yb - 0.1, z - lw - 0.006, x + lw, yb - 0.04, z + lw + 0.006, 0.003);
        blk(I, x - lw - 0.007, ya + 0.015, z - 0.022, x - 0.038, ys - 0.02, z + 0.022, 0.002, { skip: 'X' });
        blk(I, x - lw - 0.007, ya - 0.17, z - 0.022, x - lw + 0.002, ya + 0.03, z + 0.022, 0.002, { skip: 'X' });
        for (const y of [ya - 0.12, ya + 0.06, yb - 0.07]) bolt(I, [x - lw - 0.007, y, z], [-1, 0, 0], 0.011);
      }
      for (const s of [-1, 1]) {
        if ((s > 0 && i === 0) || (s < 0 && i === nF - 1)) continue;
        const k = 0.17;
        T([x, ya - k * 0.8, z + s * 0.03], [x, ya + 0.02, z + s * (k + 0.07)], 0.045, 0.05, [1, 0, 0]);
        if (x === fa) {
          iron();
          bolt(I, [x - 0.022, ya - 0.09, z + s * 0.12], [-1, 0, 0], 0.009);
        }
      }
      T([x, ya - 0.14, z], [x + (x === fa ? 0.18 : -0.18), ya + 0.04, z], 0.04, 0.045, [0, 0, 1]);
    }
    T([x0 + 0.02, ys - 0.045, z], [x1 - 0.02, ys - 0.045, z], 0.07, 0.09, [0, 0, 1]);
    T([fa, yb - 0.035, z], [fb, yb - 0.035, z], 0.06, 0.07, [0, 0, 1]);
  });
  for (const x of [fa, fb])
    for (let i = 0; i < nF - 1; i++) {
      T(
        [x - (x === fa ? 0.008 : 0), (ys + ya) / 2, fz[i] - 0.03],
        [x - (x === fa ? 0.008 : 0), (ys + ya) / 2, fz[i + 1] + 0.03],
        0.06,
        ys - ya,
        [1, 0, 0],
        0.1,
      );
      T([x, yb - 0.04, fz[i]], [x, yb - 0.04, fz[i + 1]], 0.045, 0.075, [1, 0, 0]);
      Wd.use(TIM, 0.08);
      const zm = (fz[i] + fz[i + 1]) / 2;
      if (x === fa) blk(Wd, x0 + 0.1, ys - 0.06, zm - 0.025, x1 - 0.1, ys, zm + 0.025, 0.005, { skip: 'Y' });
    }
  for (const z of [z0 + 0.05, z1 - 0.05])
    T([x0 + 0.01, ys - 0.04, z], [x1 - 0.01, ys - 0.04, z], 0.05, 0.08, [0, 0, 1]);
  const ns = 7,
    sw = 0.09,
    pitch = (x1 - x0 - sw) / (ns - 1);
  const cuts = [z1];
  for (let i = 2; i < nF - 1; i += 2) cuts.push(fz[i]);
  cuts.push(z0);
  const slat = (x, y, za, zb, w, t, k = 1) => {
    const v = rng();
    Wd.use(
      cmix(WOOD, [0.16, 0.15, 0.135], rng() * 0.5).map((c) => c * k * (0.9 + 0.2 * v)),
      0.05,
      { edge: 0.7, moss: 0.12 * rng() },
    );
    const sag = 0.003 * rng(),
      pts = range(za, zb, 4).map((z, i) => [x, y - t / 2 - sag * Math.sin((i / 4) * PI), z]);
    const v0 = Wd.n;
    sweepP(Wd, pts, rprof(w / 2, -t / 2, t / 2, 0.006), [1, 0, 0], { cap: true });
    Wd.each(v0, (d, o) => {
      d[o + 6] += v * 3;
      if (d[o + 4] > 0.8) {
        const n = noise(d[o] * 6, d[o + 2] * 2, 9);
        d[o + 16] = 0.15 + 0.3 * n;
        d[o + 17] = 0.3 * ss(0.6, 0.9, n);
      }
    });
  };
  for (let c = 0; c < cuts.length - 1; c++)
    for (let i = 0; i < ns; i++) slat(x0 + sw / 2 + i * pitch, top, cuts[c] - 0.004, cuts[c + 1] + 0.004, sw, th);
  for (let c = 0; c < cuts.length - 1; c++)
    for (let i = 0; i < 5; i++)
      slat(
        mix(fa + 0.1, fb - 0.1, i / 4),
        sh,
        c ? cuts[c] - 0.004 : fz[0] + 0.1,
        c < cuts.length - 2 ? cuts[c + 1] + 0.004 : fz[nF - 1] - 0.1,
        0.072,
        0.028,
        0.85,
      );
}
