import { cached } from './specimen.js';

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const rnd = (s) => {
  let a = s * 7919 + 13;
  const f = () => {
    a = (a * 16807) % 2147483647;
    return a / 2147483647;
  };
  f.s = (k) => (f() * 2 - 1) * k;
  return f;
};

const LEAD = { lead: 1, detail: 1, age: 0.15, k: 1.3, t: 1.25, ao: 0.1, hue: 0.3, ramp: [0.78, 1.15] };
const MID = { age: 0.4, k: 1.0, t: 1.0, ao: 0.0, ramp: [0.8, 1.08] };
const OLD = { detail: 3, age: 0.7, k: 0.75, t: 0.85, ao: -0.1, hue: -0.3, ramp: [0.85, 1.0] };

function lay(V, at, list, pre = {}) {
  const [ru, rv] = V.sc(at[0], at[1], at[2]);
  return list.map(([u, v, d, o = {}], i) => {
    const alts = [];
    for (const [s, dd] of [
      [1, -0.08],
      [1, 0.08],
      [0.94, 0],
      [0.94, -0.12],
      [0.94, 0.12],
      [0.87, 0],
      [0.87, -0.15],
      [0.87, 0.15],
      [0.8, 0],
      [0.8, -0.15],
      [0.72, 0],
    ])
      alts.push(V.pt(mix(ru, u, s), mix(rv, v, s), d + dd));
    return { id: i, tip: V.pt(u, v, d), alts, ...pre, ...o };
  });
}

function draw(V, at, list, pre = {}) {
  const d0 = V.sc(at[0], at[1], at[2])[2];
  return list.map(([cu, cv, u, v, d, o = {}], i) => {
    const c = V.pt(cu, cv, mix(d0, d, 0.65)),
      tip = V.pt(u, v, d);
    const m = [mix(at[0], c[0], 0.35), mix(at[1], c[1], 0.6), mix(at[2], c[2], 0.35)];
    const sc = [1, 0.94, 0.88, 0.82, 0.75, 0.68];
    return {
      id: i,
      tip,
      via: [m, c],
      sc,
      alts: sc.slice(1).map((s) => at.map((a, j) => a + (tip[j] - a) * s)),
      ...pre,
      ...o,
    };
  });
}

const facing = (V, side = 0, up = 0.8, to = 1) =>
  norm([-V.fwd[0] * to + V.R[0] * side, up, -V.fwd[1] * to + V.R[2] * side]);

function crown(at, { n = 10, h = 0.8, reach = 0.8, dir = 0, spread = 3.14, seed = 1, low = 0.4, o = {} }) {
  const r = rnd(seed),
    out = [];
  for (let i = 0; i < n; i++) {
    const rank = i / (n - 1),
      az = dir + (((i * 0.618 + r() * 0.1) % 1) * 2 - 1) * spread,
      k = 1 + r.s(0.1);
    const d = reach * mix(1.0, 0.5, rank) * k,
      y = h * mix(low, 1.0, Math.pow(rank, 0.8)) * k;
    out.push({
      id: i,
      tip: [at[0] + Math.cos(az) * d, at[1] + y, at[2] + Math.sin(az) * d],
      rank,
      k: mix(0.85, 1.08, rank),
      ao: mix(-0.08, 0.04, rank),
      t: mix(0.85, 1.1, rank),
      ...o,
    });
  }
  return out;
}

export function corridorSpecimens(SP, { V, seat, bad, guard, floor, st }) {
  const common = {
    eye: V.E,
    bad,
    guard,
    floor,
    faceK: 1,
    lim: 60,
    sway: 0.5,
    tol: 1,
    stipe: 0.32,
    gap: 0.55,
    wide: 0.68,
  };
  const F = (side, u, to) => facing(V, side, u, to);
  const out = (st.spec = {});
  const put = (name, at, o) => {
    if (!at) {
      out[name] = null;
      return 0;
    }
    const n = SP.grow(at, { ...common, name, ...o });
    out[name] = [+at[0].toFixed(2), +at[2].toFixed(2), n];
    return n;
  };
  const R = seat(-1.3, -18.6, 0.3);
  if (R)
    put('right', R, {
      form: 'athyrium',
      seed: 5,
      fronds: draw(V, R, [
        [0.84, 0.86, 0.72, 0.95, 2.0, { ...LEAD, face: F(-0.1, 1.1, 0.8) }],
        [0.9, 0.72, 0.8, 0.78, 2.1, { ...LEAD, face: F(-0.5, 1.0, 0.9) }],
        [0.99, 0.68, 0.93, 0.64, 2.2, { ...LEAD, face: F(-0.8, 0.9, 0.8), k: 1.2 }],
        [0.95, 0.8, 0.88, 0.85, 2.3, { ...OLD, face: F(-0.4, 1.3, 0.5), k: 0.85, wide: 0.62 }],
        [1.04, 0.76, 1.12, 0.8, 2.25, { ...MID, face: F(-0.4, 1.1, 0.8) }],
        [0.9, 0.96, 0.8, 1.06, 1.75, { ...MID, face: F(0, 1.3, 0.7), k: 0.9 }],
        [1.03, 0.9, 1.1, 0.97, 1.8, { ...OLD, face: F(-0.5, 1.1, 0.8) }],
      ]),
    });
  const L = seat(-4.05, -18.15, 0.3);
  if (L)
    put('left', L, {
      form: 'athyrium',
      seed: 9,
      fronds: draw(V, L, [
        [0.15, 0.88, 0.27, 0.97, 1.95, { ...LEAD, face: F(0.1, 1.1, 0.8) }],
        [0.1, 0.76, 0.2, 0.83, 2.05, { ...LEAD, face: F(0.4, 1.0, 0.9) }],
        [0.03, 0.74, 0.09, 0.71, 2.15, { ...LEAD, face: F(0.6, 0.9, 0.8), k: 1.2 }],
        [0.07, 0.83, 0.14, 0.9, 2.2, { ...OLD, face: F(0.3, 1.3, 0.5), k: 0.85 }],
        [-0.02, 0.8, -0.1, 0.85, 2.15, { ...MID, face: F(0.4, 1.1, 0.8) }],
        [0.1, 0.97, 0.2, 1.06, 1.8, { ...MID, face: F(0.1, 1.3, 0.7), k: 0.9 }],
        [-0.01, 0.92, -0.08, 0.99, 1.9, { ...OLD, face: F(0.4, 1.1, 0.8) }],
      ]),
    });
}

export function dropSpecimens(SP, { F: Fl, W, D, C, EV, hard, st, fg, find }) {
  const cams = [D.a, W, D.b];
  const near = (x, y, z, m = 1.32) => {
    for (const c of cams) {
      const [u, w, d] = c.sc(x, y, z);
      if (d < m && d > -0.5 && u > -0.08 && u < 1.08 && w > -0.08 && w < 1.08) return true;
    }
    return false;
  };
  const bad = (x, y, z) => hard(x, y, z) || EV.hit(x, y, z) !== 0 || near(x, y, z);
  const guard = cached((x, y, z) => EV.hit(x, y, z) !== 0 || near(x, y, z, 1.22), 0.03);
  const k = clamp(fg, 0.2, 1.6),
    some = (L) => L.slice(0, Math.max(2, Math.round(L.length * Math.min(1, k))));
  const edge = (w) => (0.1 + 0.34 * clamp(w - 0.62, 0, 0.36)) * k;
  const badL = (x, y, z) => {
    if (bad(x, y, z)) return true;
    const [u, w, d] = W.sc(x, y, z);
    return d > 0.3 && u < 0.9 && u > edge(w) + 0.03;
  };
  const F = (side, u, to) => facing(W, side, u, to),
    floor = (x, z) => Fl.h(x, z);
  const common = {
    eye: W.E,
    bad,
    guard,
    floor,
    faceK: 1,
    lim: 55,
    sway: 0.35,
    tol: 1,
    min: 2,
    gap: 0.55,
    want: 0.6,
    wide: 0.85,
  };
  const out = (st.drop = []);
  const put = (name, at, o) => {
    if (!at) {
      out.push(null);
      return 0;
    }
    const n = SP.grow(at, { ...common, name, ...o });
    out.push([+at[0].toFixed(2), +at[2].toFixed(2), n]);
    return n;
  };
  const L_ = (list) => some(list).map(([u, w, d, o]) => [u * k, w, d, o]);
  const FALL = [
    [0, 0.55],
    [0.35, 0.95],
    [0.65, 1.25],
    [1, 1.05],
  ];
  const HI = {
    lead: 1,
    detail: 1,
    age: 0.1,
    k: 1.9,
    t: 1.3,
    ao: 0.1,
    hue: 0.3,
    tone: 0.9,
    ramp: [1, 1],
    fall: FALL,
    deep: [-0.2, 0.25],
  };
  const MD = {
    detail: 3,
    age: 0.4,
    k: 1.05,
    t: 1.0,
    ao: 0.0,
    tone: 0.0,
    ramp: [1, 1],
    fall: FALL,
    deep: [-0.35, 0.05],
  };
  const LO = {
    detail: 4,
    age: 0.75,
    k: 0.6,
    t: 0.8,
    ao: -0.18,
    hue: -0.3,
    tone: -0.8,
    want: 0.1,
    ramp: [0.85, 1.05],
    deep: [-0.4, -0.05],
  };
  const body = {
    over: true,
    guard: cached((x, y, z) => EV.hit(x, y, z) !== 0 || near(x, y, z, 1.2), 0.03),
    lim: 60,
    gap: 0.6,
    fill: 1.06,
    aoMin: 0.45,
    open: true,
    vee: 0.1,
    vary: 0.12,
  };
  const badN = (x, y, z) => hard(x, y, z) || EV.hit(x, y, z) !== 0 || near(x, y, z, 1.28);
  const through = (at, list, mu) =>
    list.map(([P, o], i) => {
      const Q = P.map(([u, w, d]) => {
        const g = W.pt(mu(u), w, d);
        g[1] = Math.max(g[1], floor(g[0], g[2]) + 0.035);
        return g;
      });
      const tip = Q[Q.length - 1],
        sc = [1, 0.94, 0.88, 0.82, 0.75, 0.68];
      return {
        id: i,
        tip,
        via: Q.slice(0, -1),
        sc,
        alts: sc.slice(1).map((s) => at.map((a, j) => a + (tip[j] - a) * s)),
        ...o,
      };
    });
  const seatAt = (u, w) => {
    const g = W.ground(u, w, 0);
    return [g[0], floor(g[0], g[2]) - 0.005, g[2]];
  };
  const L1 = seatAt(-0.1, 0.96);
  const badL2 = (x, y, z) => {
    if (badN(x, y, z)) return true;
    const [u, w, d] = W.sc(x, y, z);
    return d > 0.3 && u < 0.9 && u > edge(w) + 0.05;
  };
  put('dL1', L1, {
    ...body,
    form: 'athyrium',
    seed: 3,
    bad: badL2,
    stipe: 0.2,
    wide: 0.95,
    k: 1.15,
    fronds: through(
      L1,
      some([
        [
          [
            [-0.02, 0.84, 1.66],
            [0.07, 0.78, 1.66],
            [0.15, 0.8, 1.68],
            [0.22, 0.88, 1.7],
          ],
          { ...HI, face: F(-0.1, 1.3, 0.9) },
        ],
        [
          [
            [-0.05, 0.79, 1.7],
            [0.01, 0.67, 1.74],
            [0.08, 0.64, 1.78],
            [0.14, 0.7, 1.82],
          ],
          { ...HI, face: F(-0.1, 1.3, 0.9), k: 2.185 },
        ],
        [
          [
            [-0.08, 0.78, 1.74],
            [-0.05, 0.65, 1.82],
            [0.0, 0.59, 1.9],
            [0.06, 0.6, 1.96],
          ],
          { ...MD, face: F(0.3, 1.1, 0.9) },
        ],
        [
          [
            [-0.03, 0.91, 1.6],
            [0.06, 0.89, 1.58],
            [0.13, 0.92, 1.58],
            [0.18, 0.99, 1.56],
          ],
          { ...MD, detail: 2, face: F(-0.1, 1.4, 0.8), k: 1.3, tone: 0.4 },
        ],
        [
          [
            [0.0, 0.8, 1.8],
            [0.09, 0.72, 1.86],
            [0.16, 0.73, 1.92],
            [0.21, 0.79, 1.96],
          ],
          { ...LO, face: F(0.2, 1.4, 0.6) },
        ],
        [
          [
            [-0.03, 0.74, 1.84],
            [0.04, 0.62, 1.94],
            [0.1, 0.6, 2.02],
            [0.13, 0.64, 2.06],
          ],
          { ...LO, face: F(0.4, 1.2, 0.7) },
        ],
        [
          [
            [0.0, 0.88, 1.7],
            [0.12, 0.85, 1.72],
            [0.2, 0.87, 1.74],
            [0.26, 0.92, 1.74],
          ],
          { ...LO, face: F(0.1, 1.5, 0.6) },
        ],
        [
          [
            [-0.05, 0.94, 1.58],
            [0.01, 0.95, 1.54],
            [0.07, 1.04, 1.5],
          ],
          { ...LO, face: F(0.2, 1.4, 0.8), k: 0.85 },
        ],
      ]),
      (u) => u * k,
    ),
  });
  const L2 = find(-0.1, 0.76, 0.5, 1.85);
  if (L2 && Math.hypot(L1[0] - L2[0], L1[2] - L2[2]) > 0.3)
    put('dL2', L2, {
      form: 'dryopteris',
      seed: 4,
      k: 1.15,
      bad: badL,
      stipe: 0.18,
      detail: 4,
      fronds: lay(
        W,
        L2,
        L_([
          [0.1, 0.72, 2.05, { ...MID, lead: 1, pose: 'arch', face: F(0.2, 1.0, 0.8) }],
          [0.07, 0.64, 2.15, { ...MID, pose: 'arch', face: F(0.3, 0.9, 0.9) }],
          [0.06, 0.78, 1.95, { ...OLD, pose: 'reach', face: F(0.1, 1.0, 0.8) }],
        ]),
      ),
    });
  const L3 = find(-0.06, 0.58, 0.5, 1.85);
  if (L3) {
    const dir = Math.atan2(W.R[2], W.R[0]);
    const aims = some([
      [0.08, 0.6],
      [0.1, 0.64],
    ]).map(([u, w], i) => ({ id: 'a' + i, tip: W.ground(u * k, w, 0.08), pose: 'reach', ...MID }));
    put('dL3', L3, {
      form: 'dryopteris',
      seed: 6,
      detail: 4,
      faceK: 0.6,
      up: 0.8,
      lim: 50,
      fronds: [
        ...aims,
        ...crown(L3, { n: Math.max(3, Math.round(5 * k)), h: 0.36, reach: 0.5, dir, spread: 1.5, seed: 8, low: 0.3 }),
      ],
    });
  }
  const U1 = find(-0.22, 0.6, 0.5, 2.6);
  if (U1) {
    const badU = (x, y, z) => {
      if (bad(x, y, z)) return true;
      const [u, w] = W.sc(x, y, z);
      if (u > 0.2 || (w > 0.45 && u > 0.1)) return true;
      const c = C.a.sc(x, y, z);
      return c[1] < 0.97 && c[0] < 0.74;
    };
    put('dU1', U1, {
      form: 'athyrium',
      seed: 12,
      bad: badU,
      detail: 3,
      stipe: 0.4,
      wide: 0.65,
      k: 1.1,
      fronds: draw(
        W,
        U1,
        some([
          [0.03, 0.1, 0.15, 0.22, 3.1, { ...LEAD, face: F(0.2, 0.8, 1) }],
          [0.02, 0.22, 0.13, 0.33, 3.0, { ...MID, face: F(0.2, 0.9, 1) }],
          [0.0, 0.04, 0.1, 0.1, 3.3, { ...MID, face: F(0.3, 0.8, 1) }],
          [0.0, 0.32, 0.08, 0.41, 2.95, { ...OLD, face: F(0.2, 1.0, 1) }],
        ]),
      ),
    });
  }
  const R1 = seatAt(0.985, 0.985);
  const badR = (x, y, z) => badN(x, y, z) || W.sc(x, y, z)[0] < 1 - 0.22 * k;
  const RH = { ...HI, k: 1.5, tone: 0.6 },
    RM = { ...MD, k: 1.0 },
    RL = { ...LO, k: 0.7 };
  put('dR1', R1, {
    ...body,
    form: 'thelypteris',
    seed: 7,
    bad: badR,
    cr: 0.015,
    stipe: 0.18,
    wide: 0.9,
    k: 1.1,
    lim: 50,
    fronds: through(
      R1,
      some([
        [
          [
            [0.955, 0.92, 1.6],
            [0.915, 0.845, 1.6],
            [0.87, 0.845, 1.62],
            [0.83, 0.89, 1.63],
          ],
          { ...RH, face: F(0, 1.3, 0.8) },
        ],
        [
          [
            [0.975, 0.91, 1.62],
            [0.96, 0.82, 1.64],
            [0.935, 0.785, 1.67],
            [0.9, 0.79, 1.69],
          ],
          { ...RH, face: F(-0.1, 1.2, 0.9) },
        ],
        [
          [
            [0.99, 0.91, 1.64],
            [1.0, 0.82, 1.67],
            [1.015, 0.785, 1.7],
            [1.04, 0.795, 1.72],
          ],
          { ...RM, face: F(-0.3, 1.2, 0.9) },
        ],
        [
          [
            [0.955, 0.955, 1.57],
            [0.915, 0.935, 1.57],
            [0.88, 0.945, 1.57],
            [0.85, 0.99, 1.56],
          ],
          { ...RM, face: F(0, 1.4, 0.8) },
        ],
        [
          [
            [0.965, 0.9, 1.66],
            [0.93, 0.82, 1.7],
            [0.895, 0.805, 1.74],
            [0.865, 0.825, 1.77],
          ],
          { ...RL, face: F(-0.1, 1.4, 0.6) },
        ],
      ]),
      (u) => 1 - (1 - u) * k,
    ),
  });
}

export function regrowHow(at, o, V, W) {
  const seenC = (s) => s.pts.some((p, i) => i > 3 && V.sees(p[0], p[1], p[2], 0.02));
  const seenD = (s) => s.pts.some((p, i) => i > 4 && W.sees(p[0], p[1], p[2], 0.0));
  const g = { form: o.taxon };
  if (o.old) return { keep: (s) => seenD(s) && !seenC(s), o: { ...g, k: 0.95 } };
  const [x, , z] = at;
  if (z > -20.6 && z < -16.8)
    return { o: z < -18.9 && x > -2 ? { ...g, k: 0.85, t: 0.95, ao: -0.04 } : { ...g, k: 0.95, t: 1.0 } };
  return null;
}
