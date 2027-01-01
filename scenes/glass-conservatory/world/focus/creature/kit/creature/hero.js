import { V } from '../core.js';
import { NODE, NABD, NLEG, NANT, NPROB } from './skeleton.js';
const { add, sub, mul, mad, dot, cross, norm, mix } = V;
const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lp = (a, b, t) => a + (b - a) * t;

export const NPLATE = 7;

function keys(S) {
  const th = (t) => lp(S.neck, S.waist, t),
    ab = (t) => lp(S.waist, S.tail, t),
    hd = (t) => lp(S.front, S.neck, t);
  return [
    [hd(0), 0.004, 0.005, -0.008],
    [hd(0.15), 0.017, 0.016, -0.007],
    [hd(0.4), 0.026, 0.025, -0.005],
    [hd(0.7), 0.026, 0.026, -0.004],
    [hd(1), 0.021, 0.021, -0.002],
    [th(0.08), 0.037, 0.031, 0.0],
    [th(0.22), 0.054, 0.041, 0.004],
    [th(0.42), 0.062, 0.046, 0.005],
    [th(0.62), 0.06, 0.045, 0.003],
    [th(0.82), 0.051, 0.04, -0.001],
    [th(1), 0.04, 0.034, -0.004],
    [ab(0.1), 0.043, 0.038, -0.006],
    [ab(0.25), 0.047, 0.042, -0.008],
    [ab(0.42), 0.046, 0.041, -0.01],
    [ab(0.6), 0.041, 0.036, -0.011],
    [ab(0.75), 0.034, 0.03, -0.012],
    [ab(0.87), 0.026, 0.023, -0.012],
    [ab(0.95), 0.017, 0.015, -0.012],
    [ab(0.985), 0.009, 0.008, -0.012],
    [ab(1), 0.002, 0.002, -0.012],
  ];
}
export function heroProfile(S, x) {
  const K = (S._H ||= keys(S));
  let i = 1;
  while (i < K.length - 1 && K[i][0] > x) i++;
  const a = K[Math.max(0, i - 2)],
    b = K[i - 1],
    c = K[i],
    d = K[Math.min(K.length - 1, i + 1)],
    t = cl((x - b[0]) / (c[0] - b[0]));
  return [1, 2, 3].map((k) =>
    Math.max(
      k < 3 ? 0.002 : -1,
      0.5 *
        (2 * b[k] +
          (c[k] - a[k]) * t +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
          (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t),
    ),
  );
}

export const plateU = (t) => NPLATE * (t * 0.85 + t * t * 0.15);
const plateT = (u) => {
  const v = u / NPLATE;
  return (-0.85 + Math.sqrt(0.7225 + 0.6 * v)) / 0.3;
};

export function heroBody(S, B, hi, { vert, tri, grid, ell, rtube, ctube, rnd }) {
  const PAL = {
    dark: B.thorax,
    cream: mul(B.abdomen, 0.7),
    belly: mul(B.belly, 0.7),
    leg: mix(B.thorax, B.leg, 0.06),
    pale: mul(B.leg, 0.6),
  };
  const abL = S.waist - S.tail,
    segL = abL / (NABD - 1),
    HW = [NODE.head, NODE.head, 1, 0],
    TW = [0, 0, 1, 0];
  const skin = (x) => {
    if (x > S.neck + 0.014) return HW;
    if (x > S.neck - 0.014) return [NODE.head, 0, ss(S.neck - 0.014, S.neck + 0.014, x), 0];
    if (x > S.waist + segL * 0.6) return TW;
    if (x > S.waist) return [0, NODE.abd, (x - S.waist) / (segL * 0.6), 0];
    const f = Math.min(NABD - 1.001, (S.waist - x) / segL),
      i = Math.floor(f);
    return [NODE.abd + i, NODE.abd + i + 1, 1 - (f - i), 0];
  };
  const surf = (x, an, m = 1) => {
    const [ry, rz, cy] = heroProfile(S, x),
      c = Math.cos(an),
      s = Math.sin(an);
    const tt = (S.neck - x) / (S.neck - S.waist),
      th = ss(-0.05, 0.25, tt) * (1 - ss(0.85, 1.15, tt)),
      ab = ss(1, 1.3, tt);
    const hump = 1 + th * (0.1 * Math.max(0, c) ** 3 - 0.06 * Math.exp(-(((c - 0.45) / 0.2) ** 2)));
    const keel = c < 0 ? 1 + th * 0.08 * (-c) ** 2 : 1;
    const seam = 1 - ab * 0.05 * Math.exp(-(((c + 0.25) / 0.2) ** 2)) + ab * 0.04 * Math.max(0, c) ** 4;
    const k = m * hump * seam;
    return {
      p: [x, cy + ry * k * keel * c, rz * k * s * (1 - th * 0.15 * Math.max(0, -c))],
      n: norm([0, c / ry, s / rz]),
    };
  };
  const xs = [],
    nT = hi ? 30 : 8;
  for (let i = 0; i < nT; i++) xs.push([lp(S.front, S.waist, i / nT), 1, 0, 1]);
  const PL = [
    [0, 0.962, 0.4, 0.72],
    [0.1, 0.98, 0.25, 0.86],
    [0.3, 1, 0.12, 1],
    [0.55, 1.012, 0.03, 1],
    [0.78, 1.016, -0.05, 1],
    [0.92, 1.012, -0.25, 0.97],
    [0.98, 0.988, -0.55, 0.88],
  ];
  for (let k = 0; k < NPLATE; k++) {
    if (!hi) {
      xs.push([S.waist - abL * plateT(k), 1, 0, 1]);
      continue;
    }
    const dp = [0.5, 0.8, 1, 1, 0.95, 0.85, 0.6][k];
    for (const [f, m, tl, ao] of PL)
      xs.push([S.waist - abL * plateT(k + f), 1 + (m - 1) * dp, tl * dp, 1 + (ao - 1) * dp]);
  }
  xs.push([S.tail, 1, -0.8, 1]);
  const NC = hi ? 32 : 8;
  grid(
    xs.map(([x, m, tl, ao]) => {
      const e = 0.004,
        d = (heroProfile(S, x - e)[0] - heroProfile(S, x + e)[0]) / (2 * e),
        w = skin(x),
        row = [];
      for (let j = 0; j <= NC; j++) {
        const q = surf(x, (j / NC) * 6.2832, m);
        row.push(
          vert(q.p, norm([d + tl, q.n[1], q.n[2]]), [(S.front - x) / S.BL, j / NC], [1, 1, 1, ao], w, [
            2,
            q.n[1],
            q.n[2],
            0,
          ]),
        );
      }
      return row;
    }),
  );
  const hair = (root, nrm, dir, L, wd, w, part = 7, col = [1, 1, 1, 1], droop = 0.25) => {
    const tg = norm(cross(dir, Math.abs(dot(dir, nrm)) < 0.95 ? nrm : [1, 0, 0])),
      v = rnd(),
      h = (o, t) => vert(root, nrm, [t, v], col, w, [part, ...o]);
    const mid = add(mul(dir, L * 0.5), mul(nrm, L * 0.12)),
      tip = mad(mul(dir, L), nrm, -L * droop * 0.5);
    const a = h(mul(tg, wd), 0),
      b = h(mul(tg, -wd), 0),
      c = h(mad(mid, tg, wd * 0.65), 0.5),
      d = h(mad(mid, tg, -wd * 0.65), 0.5),
      e = h(tip, 1);
    tri(a, b, c);
    tri(b, d, c);
    tri(c, d, e);
  };
  const jit = (k) => [(rnd() - 0.5) * k, (rnd() - 0.5) * k, (rnd() - 0.5) * k];
  const tint = (c, k = 0.25) => [...mul(c, 1 - k + 2 * k * rnd()), 0];
  const hc = S.headC,
    H_ = (x, y, z) => [hc[0] + x, hc[1] + y, z];
  for (const s of [1, -1]) {
    const ec = H_(0.002, 0.002, s * 0.021),
      eR = [0.019, 0.023, 0.018];
    ell(ec, eR, B.eye, 3, HW, hi ? 14 : 3, hi ? 24 : 6, 2.1);
    const K = [
      [-0.004, -0.022, 0.007],
      [0.011, -0.022, 0.008],
      [0.022, -0.015, 0.0085],
      [0.028, -0.004, 0.0085],
      [0.029, 0.007, 0.009],
      [0.031, 0.014, 0.01],
    ].map(([x, y, z]) => H_(x, y, s * z));
    const KR = [0.004, 0.005, 0.005, 0.0042, 0.003, 0.001];
    const along = (u) => {
      const f = cl(u) * 4.999,
        i = Math.floor(f),
        t = f - i;
      return { p: mix(K[i], K[i + 1], t), r: lp(KR[i], KR[i + 1], t), d: norm(sub(K[i + 1], K[i])) };
    };
    if (!hi) {
      rtube([K[0], K[2], K[5]], [0.008, 0.008, 0.002], PAL.cream, 8, HW, 3);
      continue;
    }
    const rim = [];
    for (let i = 0; i <= 20; i++) {
      const a = (i / 20) * 6.2832,
        ph = 1.75;
      rim.push([
        ec[0] + Math.sin(ph) * Math.cos(a) * eR[0],
        ec[1] + Math.sin(ph) * Math.sin(a) * eR[1],
        ec[2] + s * Math.cos(ph) * eR[2],
      ]);
    }
    rtube(
      rim,
      rim.map(() => 0.0035),
      PAL.dark,
      8,
      HW,
      5,
    );
    const Q = Array.from({ length: 11 }, (_, i) => along(i / 10));
    rtube(
      Q.map((q) => q.p),
      Q.map((q) => q.r),
      mul(PAL.cream, 0.8),
      8,
      HW,
      8,
    );
    for (let i = 0; i < 220; i++) {
      const u = 0.1 + 0.85 * rnd(),
        q = along(u),
        o = norm([rnd() - 0.1, rnd() - 0.7, s * (rnd() - 0.3)]);
      hair(
        mad(q.p, o, q.r * 0.7),
        o,
        norm(add(mul(o, 0.7), mul(q.d, 0.8))),
        (0.005 + 0.005 * rnd()) * (1.2 - 0.6 * u),
        0.0009,
        HW,
        10,
        tint(u > 0.75 ? mix(PAL.cream, PAL.dark, 0.75) : mix(PAL.cream, PAL.dark, 0.15), 0.2),
      );
    }
    const ab = [S.antBase[0], S.antBase[1], s * S.antBase[2]],
      ad = norm([0.5, 0.8, s * 0.4]);
    rtube(
      [mad(ab, ad, -0.01), mad(ab, ad, -0.003), mad(ab, ad, 0), mad(ab, ad, 0.0015)],
      [0.007, 0.0062, 0.005, 0.003],
      mul(PAL.dark, 1.5),
      8,
      HW,
      10,
    );
    rtube([ab, mad(ab, ad, 0.004), mad(ab, ad, 0.007)], [0.0036, 0.0038, 0.0024], PAL.leg, 8, HW, 8);
    for (let i = 0; i < 200; i++) {
      const a = rnd() * 6.2832,
        ph = 1.7 + 0.3 * rnd(),
        d = [Math.sin(ph) * Math.cos(a), Math.sin(ph) * Math.sin(a), s * Math.cos(ph)];
      const root = [ec[0] + d[0] * eR[0], ec[1] + d[1] * eR[1], ec[2] + d[2] * eR[2]],
        o = norm([d[0], d[1], s * 0.25]);
      hair(
        root,
        o,
        norm(add(o, jit(0.5))),
        0.005 + 0.005 * rnd(),
        0.0009,
        HW,
        10,
        tint(d[1] < -0.4 || (d[0] < -0.7 && d[1] < 0.3) ? mix(PAL.cream, PAL.dark, 0.2) : PAL.dark),
      );
    }
  }
  if (hi)
    for (let i = 0; i < 360; i++) {
      const y = (rnd() - 0.3) * 0.045,
        z = (rnd() - 0.5) * 0.022,
        x = 0.03 - 14 * y * y - 20 * z * z,
        o = norm([1, y * 40, z * 50]);
      hair(
        H_(x - 0.004, y, z),
        o,
        norm(add(add(o, [0, 0.3, 0]), jit(0.5))),
        0.005 + 0.005 * rnd(),
        0.001,
        HW,
        10,
        tint(y < -0.01 ? PAL.cream : rnd() < 0.12 ? mul(PAL.cream, 0.8) : PAL.dark),
      );
    }
  for (let s = 0; s < 2; s++) {
    const st = hi
      ? [0, 0.05, 0.15, 0.3, 0.45, 0.6, 0.7, 0.78, 0.83, 0.87, 0.91, 0.94, 0.965, 0.985, 1]
      : [0, 0.4, 0.8, 0.92, 1];
    const prof = (t) =>
      t === 1
        ? 0.001
        : 0.0019 * (1.3 - 0.3 * Math.min(1, t * 8)) +
          0.0026 * ss(0.8, 0.93, t) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.95) / 0.055) ** 2));
    ctube(
      NODE.ant + s * NANT,
      NANT,
      st.map((t) => [t * (NANT - 1), prof(t)]),
      (t) => mix([0.02, 0.017, 0.015], [0.06, 0.04, 0.025], ss(0.9, 1, t)),
      4,
      hi ? 6 : 3,
      0,
    );
  }
  for (const G of S.legs) {
    const r = G.r,
      n0 = NODE.leg + G.i * NLEG,
      h = G.hip;
    if (!hi) {
      ctube(
        n0,
        NLEG,
        [
          [0, r * 2],
          [2, r * 1.4],
          [4, r * 1.1],
          [9, r * 0.8],
        ],
        () => PAL.leg,
        5,
        3,
        0,
      );
      continue;
    }
    rtube(
      [add(h, [0, 0.025, -G.side * 0.008]), add(h, [0, 0.01, -G.side * 0.003]), h, add(h, [0, -0.005, G.side * 0.002])],
      [r * 2.6, r * 2.3, r * 1.9, r * 1.2],
      mul(PAL.belly, 0.6),
      8,
      TW,
      8,
    );
    const R2 = [
      [0, 1.5],
      [0.15, 2.0],
      [0.5, 2.15],
      [1, 1.95],
      [1.5, 1.6],
      [1.88, 1.3],
      [1.96, 1.5],
      [2, 1.55],
      [2.05, 1.4],
      [2.2, 1.2],
      [3, 1.1],
      [3.8, 1.15],
      [3.94, 1.35],
      [4, 1.35],
      [4.08, 1.05],
    ].map(([f, q]) => [f, r * q]);
    for (let k = 4; k < 9; k++) {
      const q = 1.2 - (k - 4) * 0.06;
      R2.push([k + 0.15, r * 1.0 * q], [k + 0.7, r * 1.05 * q], [k + 0.9, r * 1.3 * q], [k + 1, r * 0.9 * q]);
    }
    const col = (u, f) => {
      const j = Math.abs(f - 2) < 0.08 || Math.abs(f - 4) < 0.08 || (f > 4 && (f % 1 > 0.85 || f % 1 < 0.05));
      return f < 1.9
        ? mix(PAL.leg, PAL.pale, 0.1 + (0.15 * f) / 2)
        : j
          ? mix(PAL.leg, PAL.pale, 0.15)
          : f < 4
            ? PAL.pale
            : mix(PAL.leg, PAL.pale, 0.8 - (f - 4) * 0.1);
    };
    ctube(n0, NLEG, R2, col, 5, 8, 0);
    for (const c of [1, -1]) {
      ctube(
        n0,
        NLEG,
        [
          [8.9, r * 0.7, 0, c * 0.6],
          [9.6, r * 0.6, 0, c * 1.8],
          [10.3, r * 0.45, 0, c * 3.4],
          [11, r * 0.15, 0, c * 12],
        ],
        () => PAL.leg,
        9,
        4,
        0,
      );
      ctube(
        n0,
        NLEG,
        [
          [3.9, r * 0.4, 0, c * 1.5, -1.5],
          [3.9, r * 0.4, 6, c * 4, -5, 0.1],
        ],
        () => PAL.leg,
        9,
        3,
        0,
      );
    }
  }
  const pr = [];
  for (let i = 0; i < NPROB; i += hi ? 1 : 4) pr.push([i, 0.0028 * (1 - (0.55 * i) / (NPROB - 1))]);
  if (!hi) pr.push([NPROB - 1, 0.001]);
  ctube(NODE.prob, NPROB, pr, (t) => mix([0.045, 0.03, 0.02], [0.03, 0.02, 0.015], t), 6, hi ? 5 : 3, 0);
  if (!hi) return;
  const clump = (x, an) => Math.sin(x * 190 + an * 6) * 0.5 + Math.sin(an * 11 - x * 120) * 0.5;
  const grow = (x, an, L, lift, back, wd) => {
    const q = surf(x, an, 0.93),
      c = clump(x, an),
      lf = lift * (0.6 + 0.8 * rnd()) * (1 + 0.3 * c);
    const dir = norm(add([back, q.n[1] * lf - q.n[2] * c * 0.25, q.n[2] * lf + q.n[1] * c * 0.25], jit(0.3)));
    hair(q.p, q.n, dir, L * (0.65 + 0.7 * rnd()) * (1 + 0.2 * c), wd * (0.7 + 0.6 * rnd()), skin(x));
  };
  for (let i = 0; i < 3000; i++) {
    const t = rnd(),
      an = rnd() * 6.2832,
      c = Math.cos(an);
    grow(
      lp(S.neck, S.waist, t),
      an,
      (0.016 + 0.012 * t) * (c < -0.3 ? 1.25 : 1),
      0.5 - 0.2 * t,
      -0.7 - 0.6 * t,
      0.0013,
    );
  }
  for (let i = 0; i < 700; i++) {
    const t = rnd() * 0.18,
      an = rnd() * 6.2832,
      q = surf(lp(S.neck, S.waist, t), an, 0.92),
      nr = norm([0.8 - t * 3, q.n[1], q.n[2]]);
    hair(q.p, nr, norm(add(nr, add([-0.4, 0, 0], jit(0.6)))), 0.012 + 0.01 * rnd(), 0.0012, TW);
  }
  for (let i = 0; i < 300; i++)
    grow(lp(S.front, S.neck, 0.3 + 0.7 * rnd()), (rnd() - 0.5) * 1.3, 0.01, 0.8, -0.2, 0.001);
  for (let i = 0; i < 360; i++) {
    const s = i & 1 ? 1 : -1,
      q = surf(lp(S.neck, S.waist, 0.2 + 0.6 * rnd()), s * (0.55 + 0.5 * rnd()), 0.9);
    hair(q.p, q.n, norm([-1, (rnd() - 0.3) * 0.25, s * (0.2 + 0.3 * rnd())]), 0.025 + 0.025 * rnd(), 0.0012, TW);
  }
  for (let i = 0; i < 3200; i++) {
    const t = Math.pow(rnd(), 1.25) * 0.97,
      u = plateU(t),
      k = Math.floor(u),
      f = t < 0.2 ? rnd() : 0.15 + 0.8 * rnd();
    const x = S.waist - abL * plateT(k + f),
      an = rnd() * 6.2832,
      sh = 1 - ss(0, 0.4, t);
    grow(x, an, 0.011 + 0.012 * sh - 0.004 * t, 0.22 + 0.25 * sh, -1, 0.0011);
  }
  for (let i = 0; i < 120; i++) grow(S.waist - abL * (0.93 + 0.05 * rnd()), rnd() * 6.2832, 0.012, 0.1, -1, 0.0009);
  for (let i = 0; i < 500; i++)
    grow(lp(S.neck, S.tail, 0.03 + 0.6 * rnd() * rnd() + 0.1 * rnd()), rnd() * 6.2832, 0.026, 0.6, -1, 0.0009);
}
