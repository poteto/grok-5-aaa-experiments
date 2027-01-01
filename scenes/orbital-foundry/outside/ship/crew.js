import * as k from './kit.js';
import * as PR from './profile.js';
import { outline, hullUV, hullN } from './hull.js';
import { footBase, workSpec } from './restraint.js';
import { bayInside } from './bay.js';
import * as H from './hw.js';
import { tablesFor, WHOLE } from './grips.js';
import { routeOf } from './route.js';
import * as XD from './x13dhard-ship.js';
let {
  P,
  rad,
  tan,
  rev,
  revAt,
  drum,
  ring,
  hoop,
  pipe,
  rod,
  tube,
  box,
  bar,
  collar,
  lerp,
  lerp3,
  add,
  madd,
  mul,
  norm,
  sub,
  cross,
  TAU,
  PI,
  D2R,
  X,
  Y,
  Z,
  T,
  M,
  RX,
  RY,
  RZ,
  basis,
  sweep,
  cyl,
  lathe,
  frameY,
  patch,
  arr,
  cb,
  bezier,
  hose,
  ram,
  quadN,
  onHull,
  rbox,
  neg,
  extrude,
  poly,
  sphere,
  torus,
  loft,
  spline,
} = k;
({ lathe, cyl, rod, sphere, cb, box, bar, sweep } = XD);
const R = PR.HULL.r;

export function band(g, A, ha, B, hb, f, nf, inward = 0) {
  const n = A.length,
    i0 = g.nv;
  let acc = 0,
    prev = null;
  for (let i = 0; i <= n; i++) {
    const a = A[i % n],
      b = B[i % n],
      pa = f(a[0], a[1], ha),
      pb = f(b[0], b[1], hb);
    const a2 = A[(i + 1) % n],
      a0 = A[(i + n - 1) % n],
      t = norm(sub(f(a2[0], a2[1], ha), f(a0[0], a0[1], ha)));
    let hint = nf(a[0], a[1]);
    if (inward) hint = add(mul(norm(sub(f(0, 0, ha), pa)), inward), mul(hint, 0.15));
    let nn = cross(t, sub(pb, pa));
    if (k.len(nn) < 1e-9) nn = hint;
    else {
      nn = norm(nn);
      if (k.dot(nn, hint) < 0) nn = neg(nn);
    }
    if (prev) acc += k.dist(prev, pa);
    prev = pa;
    g.vert(...pa, ...nn, acc, 0, ...t);
    g.vert(...pb, ...nn, acc, k.dist(pa, pb), ...t);
  }
  for (let i = 0; i < n; i++) g.quad(i0 + i * 2, i0 + i * 2 + 1, i0 + i * 2 + 3, i0 + i * 2 + 2);
}
export function fillO(g, O, h, f, nf, sgn = 1, uvk = 1) {
  const c = f(0, 0, h),
    n = mul(nf(0, 0), sgn),
    t = norm(sub(f(1, 0, h), c)),
    i0 = g.vert(...c, ...n, 0, 0, ...t);
  for (const [u, v] of O) g.vert(...f(u, v, h), ...mul(nf(u, v), sgn), u * uvk, v * uvk, ...t);
  for (let i = 0; i < O.length; i++) g.tri(i0, i0 + 1 + i, i0 + 1 + ((i + 1) % O.length));
}

export function along(O, n, off = 0) {
  const acc = [0];
  for (let i = 0; i < O.length; i++) {
    const a = O[i],
      b = O[(i + 1) % O.length];
    acc.push(acc[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const L = acc[O.length],
    out = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = ((i + off) / n) * L;
    while (acc[j + 1] < s) j++;
    const a = O[j],
      b = O[(j + 1) % O.length],
      t = (s - acc[j]) / (acc[j + 1] - acc[j] || 1),
      l = acc[j + 1] - acc[j] || 1;
    out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), (b[1] - a[1]) / l, -(b[0] - a[0]) / l]);
  }
  return out;
}

export function windows(K) {
  PR.WINDOWS.forEach((w, i) => {
    const f = hullUV(w.x, w.th),
      nf = hullN(w.x, w.th),
      F = w.frame,
      top = 0.035,
      gy = top - w.depth - 0.03;
    const O = (d) => outline(w.len + 2 * d, w.w + 2 * d, Math.max(0.03, w.corner + d), K.n(5, 3), 2);
    band(K.g('ssD'), O(F + 0.06), -0.01, O(F + 0.045), 0.008, f, nf, -1);
    band(K.g('ssD'), O(F + 0.045), 0.008, O(F), 0.008, f, nf);
    band(K.g('ti'), O(F), 0.005, O(F - 0.01), top - 0.008, f, nf, -1);
    band(K.g('ti'), O(F - 0.01), top - 0.008, O(F - 0.02), top, f, nf, -1);
    band(K.g('gun'), O(F - 0.02), top, O(0.03), top, f, nf);
    band(K.g('dark'), O(0.03), top, O(0.018), top - 0.05, f, nf, 1);
    band(K.g('ti'), O(0.018), top - 0.05, O(0.006), top - 0.05, f, nf);
    band(K.g('rubber'), O(0.006), top - 0.05, O(0), gy, f, nf, 1);
    const lit = ![2, 7].includes(i);
    const g = K.g(lit ? 'glass' : 'glassD');
    g.rand = k.h1(i * 5.1 + 0.3);
    fillO(g, O(0.004), gy + 0.002, f, nf);
    for (const [u, v] of along(O((F - 0.02 + 0.03) / 2), K.n(14, 8)))
      K.at(frameY(nf(u, v), f(u, v, top)), () => cyl(K.g('alu'), 0.009, -0.005, 0.006, 6, { capBot: false }));
  });
}

const SEC = arr(13, (t) => {
  const a = t * TAU,
    c = Math.cos(a),
    s = Math.sin(a);
  return [c, s];
}).slice(0, 12);
const oval = (hw, hd) => SEC.map(([a, b]) => [a * hw, b * hd]);

const SQ = [
  [1, -0.35],
  [1, 0.35],
  [0.72, 1],
  [-0.72, 1],
  [-1, 0.35],
  [-1, -0.35],
  [-0.72, -1],
  [0.72, -1],
];
const flatO = (hw, hd) => SQ.map(([a, b]) => [a * hw, b * hd]);
const hexB = (K, c, r = 0.0075) =>
  XD.hexB(K, c, r) ||
  K.at(T(...c), () => {
    cyl(K.g('ti'), r * 1.5, -0.002, 0.0015, 8, { capBot: false });
    cyl(K.g('gun'), r, 0, r * 0.9, 6, { capBot: false });
  });

function railPad(K, len = 0.075, wid = 0.12) {
  const hl = len / 2,
    hw = wid / 2,
    c = 0.018;
  const O = [
    [hl, -hw + c],
    [hl, hw - c],
    [hl - c, hw],
    [-hl + c, hw],
    [-hl, hw - c],
    [-hl, -hw + c],
    [-hl + c, -hw],
    [hl - c, -hw],
  ];
  k.plate(
    K.g('ssD'),
    O.map(([u, v]) => [u * 1.25, v * 1.12]),
    [0, -0.002, 0],
    X,
    Z,
    0.01,
  );
  k.plate(K.g('machined'), O, [0, 0.006, 0], X, Z, 0.01);
  if (K.near)
    for (const q of [-1, 1]) for (const e of [-1, 1]) hexB(K, [e * (hl - 0.017), 0.011, q * (hw - 0.018)], 0.0065);
}

function bracket(K, m, h, s = 1) {
  railPad(K);
  const top = h - 0.012;
  const W = [
    [-0.03, 0.01],
    [0.034, 0.01],
    [0.034, 0.02],
    [0.014, 0.05],
    [0.012, top - 0.02],
    [0.022, top],
    [-0.02, top],
    [-0.013, top - 0.02],
    [-0.014, 0.05],
    [-0.03, 0.022],
  ].map(([u, v]) => [u * s, v]);
  k.plate(K.g(m), W, [0, 0, 0], X, Y, 0.018);
  for (const q of [-1, 1]) {
    k.plate(
      K.g(m),
      [
        [q * 0.008, 0.01],
        [q * 0.034, 0.01],
        [q * 0.008, 0.055],
      ],
      [0, 0, 0],
      Z,
      Y,
      0.008,
    );
    if (K.near) box(K.g('dark'), 0.009, Math.max(0.01, top - 0.075), 0.002, [0, (0.052 + top - 0.022) / 2, q * 0.0092]);
  }
  cb(K, 'goldD', 0.05, 0.012, 0.03, [0.002 * s, top + 0.002, 0], 0.003);
  if (K.near) rod(K.g('ti'), [0, top - 0.012, -0.014], [0, top - 0.012, 0.014], 0.005, 6, true);
}

function endFit(K, m, s, e = 0.075) {
  const P = [
    [-0.012, -0.03],
    [0.03, -0.03],
    [0.03, -0.016],
    [e, -0.0145],
    [e, 0.0145],
    [0.012, 0.0145],
    [-0.006, 0.008],
    [-0.014, -0.006],
  ].map(([u, v]) => [u * s, v]);
  k.plate(K.g('goldD'), P, [0, 0, 0], X, Y, 0.041);
  sweep(
    K.g(m),
    [
      [e * s, 0, 0],
      [(e + 0.008) * s, 0, 0],
    ],
    Z,
    0.039,
    0.026,
    { sec: flatO },
  );
  if (K.near) {
    rod(K.g('gun'), [(e - 0.022) * s, 0, -0.0225], [(e - 0.022) * s, 0, 0.0225], 0.0055, 6, true);
    if (e > 0.07) K.at(M(T(0.062 * s, -0.027, 0), RX(PI / 2)), () => torus(K.g('ti'), 0.012, 0.0035, 10, 4));
  }
}

function cutRun(len, held, also) {
  const n0 = Math.max(1, Math.round(len / 1.05));
  if (!held.length || len < 1.3) return arr(n0 + 1, (t) => t * len);
  const S = 0.02,
    N = Math.round(len / S),
    st = len / N,
    lo = Math.round(0.6 / st),
    hi = Math.round(1.5 / st);
  const near = (l, c) => {
    let m = 9;
    for (const h of l) m = Math.min(m, Math.abs(h - c));
    return m;
  };
  const cost = (i) => {
    const c = i * st,
      a = near(held, c),
      b = near(also, c);
    return (a < 0.22 ? (0.22 - a) ** 2 * 400 : 0) + (b < 0.16 ? (0.16 - b) ** 2 * 60 : 0);
  };
  const C = arr(N + 1, (_, i) => cost(i)),
    best = new Array(N + 1).fill(Infinity),
    prev = new Array(N + 1).fill(-1);
  best[0] = 0;
  for (let i = lo; i <= N; i++)
    for (let j = Math.max(0, i - hi); j <= i - lo; j++) {
      if (best[j] === Infinity) continue;
      const v = best[j] + ((i - j) * st - 1.05) ** 2 * 2 + (i < N ? C[i] : 0);
      if (v < best[i]) {
        best[i] = v;
        prev[i] = j;
      }
    }
  if (best[N] === Infinity) return arr(n0 + 1, (t) => t * len);
  const cuts = [];
  for (let i = N; i >= 0; i = prev[i]) cuts.unshift(i * st);
  return cuts;
}
/*                                                                                                */
export function standoffs(len, held, also = [], clear = []) {
  const n = Math.max(1, Math.round(len / 1.0)),
    out = [];
  const near = (l, c) => {
    let m = 9;
    for (const h of l) m = Math.min(m, Math.abs(h - c));
    return m;
  };
  const off = (c) => Math.min(9, ...clear.map(([a, b]) => Math.max(a - c, c - b, 0)));
  let prev = 0;
  for (let i = 1; i < n; i++) {
    const want = prev + (len - prev) / (n - i + 1);
    let best = want,
      bc = Infinity;
    for (const w of [0.4, 0.9, 1.4]) {
      if (bc < 100) break;
      for (let x = want - w; x <= want + w; x += 0.02) {
        if (x - prev < 0.5 || len - x < 0.5) continue;
        const a = near(held, x),
          b = near(also, x);
        const cost =
          (x - want) ** 2 +
          (off(x) < 0.1 ? 100 : 0) +
          (a < 0.16 ? (0.16 - a) ** 2 * 400 : 0) +
          (b < 0.1 ? (0.1 - b) ** 2 * 60 : 0);
        if (cost < bc) {
          bc = cost;
          best = x;
        }
      }
    }
    if (bc >= 100 && clear.length) continue;
    if (clear.length && i === n - 1 && prev > 0 && len - prev < 1.45) continue;
    out.push(best);
    prev = best;
  }
  return out;
}

function standoff(K, m, h) {
  railPad(K, 0.07, 0.11);
  const top = h - 0.012;
  k.plate(
    K.g(m),
    [
      [-0.028, 0.01],
      [0.028, 0.01],
      [0.028, 0.02],
      [0.011, 0.045],
      [0.011, top - 0.02],
      [0.022, top],
      [-0.022, top],
      [-0.011, top - 0.02],
      [-0.011, 0.045],
      [-0.028, 0.02],
    ],
    [0, 0, 0],
    X,
    Y,
    0.016,
  );
  for (const q of [-1, 1])
    k.plate(
      K.g(m),
      [
        [q * 0.007, 0.01],
        [q * 0.032, 0.01],
        [q * 0.007, 0.05],
      ],
      [0, 0, 0],
      Z,
      Y,
      0.008,
    );
  cb(K, 'goldD', 0.05, 0.012, 0.03, [0, top + 0.001, 0], 0.003);
}
/*
 */
export function railRuns(L, table) {
  const T0 = tablesFor(L);
  table ||= T0.held;
  const out = [],
    push = L.rails.find((r) => r.id === 'push');
  for (const r of L.rails) {
    const a = PR.point(...r.from),
      b = PR.point(...r.to),
      len = k.dist(a, b),
      gap = 0.07;
    const cuts =
        !r.held && WHOLE.includes(r.id)
          ? [0, len]
          : cutRun(len, r.held || table[r.id] || [], r.held ? [] : T0.also[r.id] || []),
      n = cuts.length - 1;
    for (let i = 0; i < n; i++) {
      const t0 = (cuts[i] + (i ? gap / 2 : 0)) / len,
        t1 = (cuts[i + 1] - (i < n - 1 ? gap / 2 : 0)) / len;
      const P = (t) => [lerp(r.from[0], r.to[0], t), lerp(r.from[1], r.to[1], t)];
      const joins = push && r.id !== 'push' && i === n - 1 && Math.abs(r.to[0] - push.from[0]) < 0.05;
      out.push({ id: `${r.id}-${i}`, run: r.id, from: P(t0), to: P(t1), h: r.h, joins: !!joins });
    }
  }
  return out;
}

export const lay = (x, th, h) => {
  const r = PR.radius(x) + h;
  return P(x, r, th * D2R);
};
export const railEnds = (r) => [lay(...r.from, r.h), lay(...r.to, r.h)];

function handhold(K, r) {
  const [a, b] = railEnds(r),
    up = rad(((r.from[1] + r.to[1]) / 2) * D2R),
    len = k.dist(a, b),
    d = norm(sub(b, a));
  const drop = (x) => {
    const w = madd(a, d, x);
    return Math.hypot(w[1], w[2]) - PR.radius(w[0]);
  };
  K.at(k.frameX(d, up, a), () => {
    sweep(
      K.g('gold'),
      [
        [0.03, 0, 0],
        [len - 0.03, 0, 0],
      ],
      Z,
      0.035,
      0.022,
      { sec: flatO },
    );
    for (const [x, s] of [
      [0.012, 1],
      [len - 0.012, -1],
    ]) {
      const dr = drop(x);
      K.at(T(x, -dr, 0), () => {
        railPad(K, 0.07, 0.11);
        const P = [
          [-0.03, 0.01],
          [0.03, 0.01],
          [0.03, 0.02],
          [0.013, 0.045],
          [0.013, dr - 0.03],
          [0.03, dr - 0.012],
          [0.07, dr - 0.014],
          [0.07, dr + 0.014],
          [0.0, dr + 0.014],
          [-0.016, dr + 0.002],
          [-0.016, 0.045],
          [-0.03, 0.02],
        ].map(([u, v]) => [u * s, v]);
        k.plate(K.g('goldD'), P, [0, 0, 0], X, Y, 0.02);
        k.plate(
          K.g('goldD'),
          [
            [-0.016, dr - 0.03],
            [0.02, dr - 0.03],
            [0.03, dr - 0.014],
            [0.07, dr - 0.014],
            [0.07, dr + 0.014],
            [0.0, dr + 0.014],
            [-0.016, dr + 0.002],
          ].map(([u, v]) => [u * s, v]),
          [0, 0, 0],
          X,
          Y,
          0.04,
        );
        for (const q of [-1, 1])
          k.plate(
            K.g('goldD'),
            [
              [q * 0.009, 0.01],
              [q * 0.032, 0.01],
              [q * 0.009, 0.05],
            ],
            [0, 0, 0],
            Z,
            Y,
            0.008,
          );
        if (K.near) rod(K.g('gun'), [0.048 * s, dr, -0.022], [0.048 * s, dr, 0.022], 0.005, 6, true);
      });
    }
  });
}
/*                                                                                                            */
export function railPlan(L, table) {
  const T0 = tablesFor(L);
  table ||= T0.held;
  const extra = routeOf(L).holds,
    out = [];
  for (const r of extra) if (k.dist(...railEnds(r)) < 0.5) out.push({ r, short: true });
  for (const r of [...railRuns(L, table), ...extra.filter((r) => k.dist(...railEnds(r)) >= 0.5)]) {
    const [a, b] = railEnds(r),
      up = rad(((r.from[1] + r.to[1]) / 2) * D2R),
      len = k.dist(a, b),
      d = norm(sub(b, a));
    const drop = (x) => {
      const w = madd(a, d, x);
      return Math.hypot(w[1], w[2]) - PR.radius(w[0]);
    };
    const run = L.rails.find((q) => q.id === r.run),
      held = run ? run.held || table[r.run] || [] : r.held || [];
    const off = run ? k.dist(lay(...run.from, run.h), a) : 0;
    const clear = run && !run.held ? (T0.clear[r.run] || []).map(([p, q]) => [p - off, q - off]) : [];
    const free = (x) =>
      Math.min(9, ...held.map((q) => Math.abs(q - off - x)), ...clear.map(([p, q]) => Math.max(p - x, x - q, 0)));
    const fit = (x) => (free(x) < 0.24 ? 0.04 : 0.075);
    const tight = r.run === 'push';
    const e0 = clear.some(([p]) => p < 0.1),
      e1 = clear.some(([, q]) => q > len - 0.1);
    const x0 = tight ? -0.03 : e0 ? -0.05 : 0.02,
      x1 = r.joins ? len + 0.01 : tight ? len + 0.03 : e1 ? len + 0.05 : len - 0.02;
    const ends = (
      r.joins
        ? [[x0, 1]]
        : [
            [x0, 1],
            [x1, -1],
          ]
    ).map(([x, s]) => {
      const px = x + s * 0.008;
      return { x, s, e: fit(x), px, drop: drop(px) };
    });
    const mids = (
      len > 1.6
        ? standoffs(
            len,
            held.map((q) => q - off),
            (T0.also[r.run] || []).map((q) => q - off),
            clear,
          )
        : []
    ).map((x) => ({ x, drop: drop(x) }));
    out.push({ r, a, b, len, frame: k.frameX(d, up, a), x0, x1, ends, mids });
  }
  return out;
}
export function rails(K, L, table, plan = railPlan(L, table)) {
  for (const q of plan) {
    if (q.short) {
      handhold(K, q.r);
      continue;
    }
    const { r, len, x0, x1 } = q;
    K.at(q.frame, () => {
      sweep(
        K.g('gold'),
        [
          [x0 + 0.03, 0, 0],
          [r.joins ? x1 : x1 - 0.03, 0, 0],
        ],
        Z,
        0.035,
        0.022,
        { sec: flatO },
      );
      for (const { x, s, e, px, drop } of q.ends) {
        K.at(T(x, 0, 0), () => endFit(K, 'gold', s, e));
        K.at(T(px, -drop, 0), () => bracket(K, 'gold', drop - 0.012, s));
      }
      if (r.joins) {
        cb(K, 'goldD', 0.09, 0.03, 0.044, [len - 0.04, 0, 0], 0.005);
        cb(K, 'goldD', 0.046, 0.032, 0.1, [len, 0, 0], 0.005);
        if (K.near) for (const e of [-1, 1]) hexB(K, [len, 0.016, e * 0.035], 0.006);
      }
      for (const { x, drop } of q.mids) K.at(T(x, -drop, 0), () => standoff(K, 'gold', drop));
    });
  }
}

export function handle(K, w, h, c, m = 'gold', r = 0.011, rot = 0) {
  K.at(M(T(...c), RY(rot)), () =>
    tube(
      K.g(m),
      k.filletPath(
        [
          [-w / 2, -0.005, 0],
          [-w / 2, h, 0],
          [w / 2, h, 0],
          [w / 2, -0.005, 0],
        ],
        Math.min(0.025, h * 0.5),
        3,
      ),
      r,
      6,
    ),
  );
}

export function coaming(K, o, wd = 0.12, depth = 0.2) {
  const f = hullUV(o.x, o.th),
    nf = hullN(o.x, o.th);
  const O = (d) => outline(o.len + 2 * d, o.w + 2 * d, o.corner + d, 6, 6);
  band(K.g('ss'), O(wd + 0.06), -0.005, O(wd), 0.02, f, nf, -1);
  band(K.g('alu'), O(wd), 0.02, O(0.03), 0.03, f, nf);
  band(K.g('rubber'), O(0.03), 0.03, O(0.0), 0.025, f, nf);
  if (depth) band(K.g('alu'), O(0), 0.025, O(0), -depth, f, nf, 1);
  if (K.near)
    for (const [u, v] of along(O(wd * 0.65), Math.round((o.len + o.w) * 14)))
      K.at(frameY(nf(u, v), f(u, v, 0.024)), () => cyl(K.g('gun'), 0.01, 0, 0.008, 6, { capBot: false }));
}

function bandBut(g, A, ha, B, hb, f, nf, inward, skip) {
  const n = A.length,
    i0 = g.nv;
  let acc = 0,
    prev = null;
  for (let i = 0; i <= n; i++) {
    const a = A[i % n],
      b = B[i % n],
      pa = f(a[0], a[1], ha),
      pb = f(b[0], b[1], hb);
    const a2 = A[(i + 1) % n],
      a0 = A[(i + n - 1) % n],
      t = norm(sub(f(a2[0], a2[1], ha), f(a0[0], a0[1], ha)));
    let hint = nf(a[0], a[1]);
    if (inward) hint = add(mul(norm(sub(f(0, 0, ha), pa)), inward), mul(hint, 0.15));
    let nn = cross(t, sub(pb, pa));
    if (k.len(nn) < 1e-9) nn = hint;
    else {
      nn = norm(nn);
      if (k.dot(nn, hint) < 0) nn = neg(nn);
    }
    if (prev) acc += k.dist(prev, pa);
    prev = pa;
    g.vert(...pa, ...nn, acc, 0, ...t);
    g.vert(...pb, ...nn, acc, k.dist(pa, pb), ...t);
  }
  for (let i = 0; i < n; i++) if (!skip(i)) g.quad(i0 + i * 2, i0 + i * 2 + 1, i0 + i * 2 + 3, i0 + i * 2 + 2);
}
function bayFrame(K, o, split = false) {
  const f = hullUV(o.x, o.th),
    nf = hullN(o.x, o.th),
    wd = 0.08;
  const O = (d) => outline(o.len + 2 * d, o.w + 2 * d, o.corner + d, 8, 10);
  band(K.g('ss'), O(wd + 0.06), -0.005, O(wd), 0.02, f, nf, -1);
  band(K.g('mill'), O(wd), 0.02, O(wd - 0.006), 0.026, f, nf, -1);
  band(K.g('millW'), O(wd - 0.006), 0.026, O(0.04), 0.028, f, nf);
  band(K.g('millD'), O(0.04), 0.028, O(0.038), 0.02, f, nf, 1);
  band(K.g('millK'), O(0.038), 0.02, O(0.012), 0.02, f, nf);
  for (const d of [0.031, 0.019]) {
    band(K.g('rubber'), O(d + 0.004), 0.02, O(d + 0.0015), 0.027, f, nf, -1);
    band(K.g('rubber'), O(d + 0.0015), 0.027, O(d - 0.0015), 0.027, f, nf);
    band(K.g('rubber'), O(d - 0.0015), 0.027, O(d - 0.004), 0.02, f, nf, 1);
  }
  band(K.g('mill'), O(0.012), 0.02, O(0.011), 0.028, f, nf, -1);
  band(K.g('mill'), O(0.011), 0.028, O(0.004), 0.028, f, nf);
  band(K.g('bright'), O(0.004), 0.028, O(0), 0.024, f, nf, 1);
  const run = (i) => (i >= 8 && i < 18) || i >= 62;
  const rev = (A, ha, B, hb, n, w) => {
    if (!split) return band(K.g('millW'), A, ha, B, hb, f, n, w);
    bandBut(K.g('millW'), A, ha, B, hb, f, n, w, run);
    K.zone = 'inside';
    K.fill = 0.05;
    bandBut(K.g('millW'), A, ha, B, hb, f, n, w, (i) => !run(i));
    K.zone = null;
    K.fill = 0;
  };
  rev(O(0), 0.024, O(0), -0.1, nf, 1);
  rev(O(0), -0.1, O(0.035), -0.1, (u, v) => neg(nf(u, v)));
  if (!K.near) return;
  for (const [u, v] of along(O(0.057), Math.round((o.len + o.w) * 16)))
    K.at(frameY(nf(u, v), f(u, v, 0.027)), () => {
      cyl(K.g('millD'), 0.011, -0.002, 0.001, 12, { capBot: false });
      H.screw(K, [0, 0.001, 0], 0.0065);
    });
  const at = (u, v, du, dv, fn) => {
    const n = nf(u, v),
      t = norm(sub(f(u + du, v + dv), f(u, v)));
    K.at(k.frameX(t, n, f(u, v, 0.027)), fn);
  };
  for (const u of [-0.6, 0, 0.6])
    at(u, o.w / 2, 1, 0, () => {
      cb(K, 'millT', 0.09, 0.05, 0.016, [0, -0.06, -0.008], 0.003);
      rod(K.g('bright'), [-0.03, -0.05, -0.026], [0.03, -0.05, -0.026], 0.007, 10, true);
      for (const e of [-1, 1]) cb(K, 'millT', 0.012, 0.03, 0.03, [e * 0.034, -0.05, -0.02], 0.003);
    });
  for (const s of [-1, 1])
    for (const v of [-0.3, 0.3])
      at((s * o.len) / 2, v, 0, -s, () => {
        cb(K, 'millT', 0.07, 0.04, 0.014, [0, -0.07, -0.007], 0.003);
        rod(K.g('void'), [0, -0.07, -0.013], [0, -0.07, -0.015], 0.01, 10, true);
      });
}
export function serviceBay(K, L, ownBattery = true, split = false) {
  const o = PR.OPENINGS[1];
  bayFrame(K, o, split);
  K.at(k.on(o.x, R, o.th * D2R), () => bayInside(K, L, workSpec(L), ownBattery, split));
  K.remap = {
    machined: 'millW',
    ti: 'millT',
    gun: 'millK',
    anod: 'millS',
    alu: 'mill',
    gold: 'millG',
    primer: 'pntD',
    clothQ: 'qltG',
    label: 'card',
    labelY: 'cardY',
  };
  bayDoor(K, o);
  K.remap = null;
}

function bayDoor(K, o) {
  const hw = o.w / 2,
    len = o.len - 0.04,
    w = o.w - 0.04;
  const v0 = -(hw + 0.17),
    deg = (v) => o.th * D2R + v / R;
  const lift = 0.03,
    bow = (z) => R - Math.sqrt(R * R - z * z);
  K.at(k.on(o.x, R + lift, deg(v0 - 0.04 - w / 2)), () => doorLeaf(K, len, w, bow));
  const yE = lift + bow(w / 2) + 0.02;
  K.at(k.on(o.x, R, deg(v0 - 0.02)), () => {
    for (const x of [-0.62, 0, 0.62]) {
      rod(K.g('ti'), [x - 0.1, yE, 0], [x + 0.1, yE, 0], 0.024, 10, true);
      rod(K.g('gun'), [x - 0.12, yE, 0], [x + 0.12, yE, 0], 0.011, 6, true);
      cb(K, 'anod', 0.16, 0.03, 0.09, [x, 0.012, 0.07], 0.006);
      for (const e of [-0.06, 0.06])
        k.plate(
          K.g('ti'),
          [
            [0.11, 0.02],
            [0.03, 0.02],
            [-0.025, yE - 0.01],
            [-0.02, yE + 0.02],
            [0.02, yE + 0.025],
            [0.11, 0.045],
          ],
          [x + e, 0, 0],
          Z,
          Y,
          0.016,
        );
      cb(K, 'ti', 0.06, 0.03, 0.14, [x, yE, -0.08], 0.006);
    }
    for (const x of [-0.82, 0.82]) {
      cb(K, 'anod', 0.06, 0.03, 0.06, [x, 0.012, 0.06], 0.006);
      ram(K, [x, 0.03, 0.06], [x, yE + 0.03, -0.12], 0.012);
    }
  });
  K.at(k.on(o.x, R, deg(v0 - 0.04 - w + 0.12)), () => {
    for (const x of [-0.6, 0.6]) {
      K.at(T(x, 0, 0), () => {
        cyl(K.g('anod'), 0.05, -0.01, 0.015, 12);
        cyl(K.g('ti'), 0.02, 0.01, yE - 0.03, 8);
        cyl(K.g('rubber'), 0.035, yE - 0.04, yE - 0.01, 10);
      });
    }
  });
}

function doorLeaf(K, len, w, bow) {
  const f = (u, v, h) => [u, h + bow(v), v],
    nf = (u, v) => norm([0, 1, -v / R]),
    t = 0.06;
  const O = (d) => outline(len + 2 * d, w + 2 * d, Math.max(0.02, 0.1 + d), 4, 8);
  const sheet = (g, d, h, s) =>
    loft(
      g,
      8,
      10,
      (i, j) => {
        const u = lerp(-1, 1, i / 8) * (len / 2 - d - 0.02),
          v = lerp(-1, 1, j / 10) * (w / 2 - d - 0.02);
        return [...f(u, v, h), u, v];
      },
      () => [0, s, 0],
    );
  sheet(K.skin('door', 'bay', 'sheet'), 0, 0, -1);
  band(K.g('ssD'), O(0), 0, O(0), 0.012, f, nf, -1);
  band(K.g('machined'), O(0), 0.012, O(-0.12), 0.012, f, nf);
  band(K.g('machined'), O(-0.012), 0.012, O(-0.012), t, f, nf, -1);
  band(K.g('machined'), O(-0.012), t, O(-0.07), t, f, nf);
  band(K.g('rubber'), O(-0.025), t + 0.006, O(-0.04), t + 0.006, f, nf);
  band(K.g('machined'), O(-0.07), t, O(-0.07), 0.012, f, nf, 1);
  sheet(K.g('primer'), 0.06, 0.014, 1);
  const il = len - 0.14,
    iw = w - 0.14,
    nx = 6,
    nz = 4,
    px = il / nx,
    pz = iw / nz;
  const cell = (x, z, fn) => K.at(M(T(x, bow(z), z), RX(-Math.asin(z / R))), fn);
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++)
      cell(-il / 2 + (i + 0.5) * px, -iw / 2 + (j + 0.5) * pz, () => {
        const cx = 0,
          cz = 0;
        if (i < nx - 1) {
          box(K.g('machined'), 0.014, t - 0.01, pz + 0.01, [px / 2, (t + 0.01) / 2, 0], 8);
          box(K.g('machined'), 0.03, 0.006, pz + 0.01, [px / 2, t - 0.003, 0]);
        }
        if (j < nz - 1) {
          box(K.g('machined'), px, t - 0.01, 0.014, [0, (t + 0.01) / 2, pz / 2], 8);
          box(K.g('machined'), px, 0.006, 0.03, [0, t - 0.003, pz / 2]);
        }
        for (const [a, b] of [
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ]) {
          const x = a * (px / 2 - 0.007),
            z = b * (pz / 2 - 0.007),
            g = 0.05;
          extrude(
            K.g('machined'),
            [
              [0, 0],
              [-a * g, 0],
              [0, b * g],
            ],
            [x, 0.012, z],
            [x, t - 0.012, z],
            { up: [0, 0, -1], smoothAng: 0.1 },
          );
        }
        const kind = (i * 3 + j * 5) % 7;
        if (j === 1 || j === 2) {
          if (i > 0 && i < nx - 1 && !(i === 4 && j === 2)) {
            rbox(K.g('clothQ'), px - 0.06, 0.03, pz - 0.06, 0.012, 1, [0, 0.03, 0]);
            return;
          }
        }
        if (kind === 1 || kind === 5)
          bar(
            K.g('machined'),
            [-px / 2 + 0.02, 0.035, -pz / 2 + 0.02],
            [px / 2 - 0.02, 0.035, pz / 2 - 0.02],
            0.012,
            0.04,
            Y,
          );
        else if (kind === 4)
          bar(
            K.g('machined'),
            [-px / 2 + 0.02, 0.035, pz / 2 - 0.02],
            [px / 2 - 0.02, 0.035, -pz / 2 + 0.02],
            0.012,
            0.04,
            Y,
          );
        else if (kind === 2) rbox(K.g('silver'), px - 0.07, 0.03, pz - 0.07, 0.012, 1, [0, 0.03, 0]);
        else
          K.at(T(cx, 0.014, cz), () =>
            lathe(
              K.g('machined'),
              [
                [0.07, 0],
                [0.07, 0.015],
                [0.06, 0.015],
                [0.06, 0],
              ],
              16,
              { crease: 0.4 },
            ),
          );
      });
  const zs = iw / 2 - pz / 2;
  for (const e of [-1, 1])
    cell(0, e * zs, () => {
      rod(K.g('ti'), [-il / 2 + 0.05, t + 0.012, 0], [il / 2 - 0.05, t + 0.012, 0], 0.011, 8, true);
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * px * 2.2;
        cb(K, 'gun', 0.05, 0.07, 0.05, [x, t - 0.02, 0], 0.008);
        rod(K.g('alu'), [x + 0.04, t + 0.012, 0], [x + 0.04, t + 0.012, e * (pz / 2 + 0.04)], 0.008, 6);
        cb(K, 'ti', 0.06, 0.03, 0.05, [x + 0.04, t + 0.015, e * (pz / 2 + 0.03)], 0.006);
      }
    });
  const mx = -il / 2 + 4.5 * px;
  cell(mx, pz / 2, () => {
    cb(K, 'gun', 0.16, 0.07, 0.12, [0, 0.05, 0], 0.01);
    rod(K.g('anod'), [-0.08, 0.055, 0], [-0.11, 0.055, 0], 0.035, 12, true);
  });
  tube(
    K.g('alu'),
    arr(8, (s) => {
      const z = lerp(-zs, zs, s);
      return [mx + 0.05, bow(z) + t + 0.025, z];
    }),
    0.009,
    6,
  );
  for (const [m, dx, r] of [
    ['cableW', 0, 0.012],
    ['cableO', 0.03, 0.009],
  ])
    tube(
      K.g(m),
      spline(
        [
          [mx + 0.08, 0.06, pz / 2 + dx],
          [mx + 0.2, 0.09, pz / 2 + 0.1 + dx],
          [0.75 + dx, bow(0.5) + t + 0.015, 0.5],
          [0.75 + dx, bow(w / 2) + 0.03, w / 2 + 0.03],
        ],
        5,
      ),
      r,
      6,
    );
  cell(-0.4, -zs + 0.08, () => {
    handle(K, 0.3, 0.06, [0, t, 0], 'gold', 0.012);
    for (const x of [-0.15, 0.15]) box(K.g('machined'), 0.05, t - 0.014, 0.05, [x, (t + 0.014) / 2, 0]);
  });
}

const yawDrop = (p) => (p ? 0.215 : 0.165);
const yawSlim = (p) => (p ? 0.72 : 1);
export function footRestraint(K, L) {
  const F = L.foot,
    B = footBase(L),
    h = F.h,
    yj = h - yawDrop(B.pitch);
  K.at(basis(cross(B.n, B.f0), B.n, B.f0, B.ground), () => {
    const sl = yawSlim(B.pitch);
    lathe(
      K.g('ssD'),
      [
        [0.17, -0.015],
        [0.165, 0.004],
        [0.13, 0.008],
        [0, 0.008],
      ],
      24,
      { crease: 0.5 },
    );
    lathe(
      K.g('machined'),
      [
        [0.125, 0.006],
        [0.125, 0.018],
        [0.118, 0.024],
        [0.075, 0.024],
        [0.07, 0.03],
      ],
      24,
      { crease: 0.5 },
    );
    for (let i = 0; i < 8; i++)
      hexB(K, [Math.cos(((i + 0.5) * TAU) / 8) * 0.102, 0.024, Math.sin(((i + 0.5) * TAU) / 8) * 0.102], 0.009);
    K.at(k.G.S(sl, 1, sl), () => {
      lathe(
        K.g('gun'),
        [
          [0.072, 0.022],
          [0.072, 0.07],
          [0.064, 0.08],
          [0.045, 0.08],
        ],
        6,
        { crease: 0.3 },
      );
      for (let i = 0; i < 6; i++)
        K.at(RY((i * TAU) / 6), () =>
          XD.plate(
            K.g('gun'),
            [
              [0.06, 0.022],
              [0.095, 0.022],
              [0.06, 0.06],
            ],
            [0, 0, 0],
            X,
            Y,
            0.01,
          ),
        );
      cyl(K.g('ti'), 0.032, 0.075, Math.max(0.1, yj - 0.02), 16, { caps: false });
      if (B.pitch) K.at(M(T(0, 0.08, 0), k.G.S(1, 0.5, 1), T(0, -0.08, 0)), () => collarSet(K));
      else collarSet(K);
      lathe(
        K.g('machined'),
        [
          [0.032, yj - 0.06],
          [0.04, yj - 0.05],
          [0.07, yj - 0.03],
          [0.078, yj - 0.024],
          [0.078, yj - 0.004],
          [0.07, yj],
          [0, yj],
        ],
        24,
        { crease: 0.5 },
      );
      cyl(K.g('tag'), 0.0795, yj - 0.022, yj - 0.008, 24, { caps: false });
      if (K.near)
        for (let i = 0; i < 12; i++)
          K.at(RY((i * TAU) / 12), () => {
            box(K.g('ink'), 0.004, i % 3 ? 0.007 : 0.013, i % 3 ? 0.004 : 0.008, [0.08, yj - 0.015, 0]);
            box(K.g('ti'), 0.016, 0.008, 0.018, [0.066, yj + 0.003, 0]);
          });
    });
  });
}
function collarSet(K) {
  lathe(
    K.g('gold'),
    [
      [0.034, 0.082],
      [0.05, 0.086],
      [0.05, 0.118],
      [0.034, 0.122],
    ],
    20,
    { crease: 0.5 },
  );
  if (K.near)
    for (let i = 0; i < 16; i++)
      K.at(RY((i * TAU) / 16), () => box(K.g('goldD'), 0.008, 0.028, 0.008, [0.05, 0.102, 0]));
  cb(K, 'gun', 0.03, 0.03, 0.03, [0, 0.1, -0.06], 0.005);
  bar(K.g('gold'), [0, 0.1, -0.07], [0.11, 0.1, -0.1], 0.014, 0.02, Y);
  sphere(K.g('rubber'), 0.016, 8, 5, [0.115, 0.1, -0.1]);
}

export const BOOTS = { apart: 0.15, splay: 0.15, heel: -0.11, toe: 0.24 };
export function footPlate(K, pitch = 0, h = 0.35) {
  const { apart, splay, heel, toe } = BOOTS;
  const slab = (m, O, y0, y1) => XD.plate(K.g(m), O, [0, (y0 + y1) / 2, 0], X, Z, y1 - y0);
  const drop = yawDrop(pitch) - 0.165,
    pa = pitch * D2R;
  K.at(M(RX(-pa), T(0, -drop, 0)), () => {
    K.at(k.G.S(yawSlim(pitch), 1, yawSlim(pitch)), () => {
      lathe(
        K.g('gun'),
        [
          [0, -0.16],
          [0.07, -0.16],
          [0.076, -0.155],
          [0.076, -0.14],
          [0.06, -0.128],
          [0.04, -0.124],
          [0, -0.124],
        ],
        24,
        { crease: 0.5 },
      );
      if (K.near)
        for (let i = 0; i < 12; i++)
          K.at(RY(((i + 0.5) * TAU) / 12), () => box(K.g('gun'), 0.016, 0.008, 0.018, [0.066, -0.163, 0]));
      XD.plate(
        K.g('yellow'),
        [
          [-0.012, -0.142],
          [0.012, -0.142],
          [0, -0.178],
        ],
        [0, 0, 0.083],
        X,
        Y,
        0.006,
      );
      box(K.g('yellow'), 0.024, 0.008, 0.02, [0, -0.145, 0.076]);
      cb(K, 'machined', 0.04, 0.03, 0.04, [0.085, -0.148, -0.03], 0.006);
      rod(K.g('ti'), [0.1, -0.148, -0.03], [0.13, -0.148, -0.03], 0.007, 6, true);
      if (!pitch) {
        sweep(
          K.g('machined'),
          k.filletPath(
            [
              [0.09, -0.14, -0.04],
              [0.15, -0.11, -0.12],
              [0.2, -0.07, -0.2],
            ],
            0.04,
            3,
          ),
          Y,
          0.014,
          0.026,
        );
        K.at(M(T(0.215, -0.065, -0.225), RX(-0.35)), () => {
          cb(K, 'gold', 0.1, 0.012, 0.07, [0, 0, 0], 0.004);
          if (K.near)
            for (let i = 0; i < 4; i++) box(K.g('goldD'), 0.085, 0.005, 0.006, [0, 0.008, -0.024 + i * 0.016]);
        });
      }
    });
    if (pitch) {
      const jy = -0.088 * Math.cos(pa) + drop,
        jz = -0.088 * Math.sin(pa);
      cb(K, 'machined', 0.13, 0.025, 0.08, [0, -0.118, -0.01], 0.006);
      for (const s of [-1, 1]) {
        XD.plate(
          K.g('machined'),
          [
            [0.03, -0.125],
            [0.03, -0.105],
            [jz + 0.03, jy - 0.005],
            [jz + 0.02, jy + 0.025],
            [jz - 0.02, jy + 0.025],
            [jz - 0.032, jy],
            [jz - 0.025, jy - 0.03],
            [-0.05, -0.125],
          ],
          [s * 0.058, 0, 0],
          Z,
          Y,
          0.014,
        );
      }
    } else
      for (const s of [-1, 1])
        XD.plate(
          K.g('machined'),
          [
            [-0.05, -0.13],
            [0.05, -0.13],
            [0.045, -0.08],
            [0.025, -0.055],
            [-0.025, -0.055],
            [-0.045, -0.08],
          ],
          [s * 0.058, 0, 0],
          Z,
          Y,
          0.014,
        );
  });
  rod(K.g('gun'), [-0.05, -0.088, 0], [0.05, -0.088, 0], 0.036, 18, true);
  rod(K.g('ti'), [-0.075, -0.088, 0], [0.075, -0.088, 0], 0.014, 10, true);
  K.at(M(T(-0.07, -0.088, 0), RZ(PI / 2)), () => {
    cyl(K.g('gold'), 0.04, 0, 0.012, 18, { ch: 0.003 });
    if (K.near)
      for (let i = 0; i < 7; i++)
        K.at(RY(-1.2 + i * 0.4), () =>
          K.at(T(-0.03, 0.012, 0), () => cyl(K.g('dark'), 0.004, -0.001, 0.001, 6, { capBot: false })),
        );
    cyl(K.g('rubber'), 0.016, 0.012, 0.03, 10);
  });
  cb(K, 'machined', 0.09, 0.05, 0.1, [0, -0.055, 0], 0.01);
  for (const s of [-1, 1])
    for (const z of [-0.08, 0.14])
      bar(K.g('machined'), [s * 0.04, -0.06, z * 0.2], [s * (apart + 0.06), -0.03, z], 0.016, 0.024, Y);
  const loc = (s, u, v) => {
    const c = Math.cos(s * splay),
      n = Math.sin(s * splay);
    return [s * apart + u * c + v * n, -u * n + v * c];
  };
  const side = (s) => {
    const pts = [
      [0.0, heel - 0.065],
      [0.06, heel - 0.06],
      [0.1, heel - 0.03],
      [0.112, heel + 0.02],
      [0.112, heel + 0.08],
      [0.098, 0.03],
      [0.118, toe - 0.14],
      [0.125, toe - 0.08],
      [0.118, toe - 0.02],
      [0.085, toe + 0.025],
      [0.03, toe + 0.04],
      [-0.04, toe + 0.035],
      [-0.095, toe + 0.0],
      [-0.118, toe - 0.06],
      [-0.115, toe - 0.13],
    ];
    return pts.map(([u, v]) => loc(s, s * u, v));
  };
  const R1 = side(1),
    L1 = side(-1).reverse();
  const O = [...R1, [0, 0.13], ...L1, [0, heel - 0.03]];
  const inset = (P, d) =>
    P.map((p, i) => {
      const a = P[(i + P.length - 1) % P.length],
        b = P[(i + 1) % P.length],
        t = [b[0] - a[0], b[1] - a[1]],
        l = Math.hypot(...t) || 1;
      return [p[0] - (t[1] / l) * d, p[1] + (t[0] / l) * d];
    });
  slab('machined', O, -0.028, -0.006);
  {
    const I = inset(O, 0.006),
      f = (u, v, y) => [u, y, v],
      nf = () => Y;
    XD.band(band, K.g('edgeS'), O, -0.006, I, 0, f, nf, -1);
    slab('machined', I, -0.008, 0);
  }
  for (const s of [-1, 1])
    K.at(M(T(s * apart, 0, 0), RY(s * splay)), () => {
      const pk = (z0, z1, w0, w1) => {
        const c = 0.018,
          P = [
            [-w0 + c, z0],
            [w0 - c, z0],
            [w0, z0 + c],
            [w1, z1 - c],
            [w1 - c, z1],
            [-w1 + c, z1],
            [-w1, z1 - c],
            [-w0, z0 + c],
          ];
        poly(
          K.g('pocket'),
          P.map(([u, v]) => [u, 0.0008, v]),
          Y,
        );
        const n = Math.max(2, Math.round((z1 - z0) / 0.028));
        for (let i = 1; i < n; i++) {
          const t = i / n;
          box(K.g('machined'), 2 * lerp(w0, w1, t) - 0.016, 0.002, 0.007, [0, 0.0012, lerp(z0, z1, t)], 8);
        }
      };
      pk(heel + 0.0, heel + 0.09, 0.05, 0.055);
      pk(0.0, 0.07, 0.05, 0.062);
      pk(0.085, toe - 0.02, 0.066, 0.06);
      if (K.near)
        for (const z of [0.02, 0.06, 0.1])
          K.at(T(s * 0.084, 0, z), () => cyl(K.g('void'), 0.008, -0.001, 0.0008, 10, { capBot: false }));
      const tz = toe - 0.07;
      sweep(
        K.g('gold'),
        k.filletPath(
          [
            [-0.1, 0.02, tz - 0.03],
            [-0.098, 0.118, tz],
            [0.098, 0.118, tz],
            [0.1, 0.02, tz - 0.03],
          ],
          0.045,
          4,
        ),
        Z,
        0.03,
        0.012,
        { ch: 0.3 },
      );
      for (const e of [-1, 1]) {
        cb(K, 'machined', 0.03, 0.012, 0.07, [e * 0.1, 0.006, tz - 0.03], 0.003);
        for (const q of [-1, 1]) cb(K, 'machined', 0.02, 0.035, 0.008, [e * 0.1, 0.025, tz - 0.03 + q * 0.021], 0.002);
        rod(K.g('gun'), [e * 0.1, 0.03, tz - 0.06], [e * 0.1, 0.03, tz], 0.006, 6, true);
      }
      for (const e of [-1, 1])
        K.at(T(e * 0.088, 0, heel + 0.035), () => {
          cb(K, 'machined', 0.04, 0.012, 0.1, [e * 0.004, 0.006, 0], 0.003);
          if (K.near) for (const q of [-1, 1]) hexB(K, [e * 0.008, 0.012, q * 0.04], 0.005);
          const J = [
            [0.014, 0.01],
            [0.014, 0.05],
            [0.004, 0.064],
            [-0.022, 0.064],
            [-0.026, 0.056],
            [-0.02, 0.048],
            [-0.004, 0.046],
            [-0.004, 0.01],
          ].map(([u, v]) => [u * e, v]);
          XD.plate(K.g('gold'), J, [0, 0, 0], X, Y, 0.06);
          XD.plate(
            K.g('ti'),
            [
              [-0.03, 0.01],
              [0.03, 0.01],
              [0.03, 0.03],
              [-0.03, 0.018],
            ],
            [-e * 0.012, 0, 0],
            Z,
            Y,
            0.016,
          );
          rod(K.g('gun'), [e * 0.022, 0.03, -0.025], [e * 0.022, 0.03, 0.025], 0.009, 8, true);
        });
      const arcP = arr(9, (t) => {
        const a = lerp(-1.1, 1.1, t);
        return [Math.sin(a) * 0.085, 0.02, heel + 0.06 - Math.cos(a) * 0.085];
      });
      sweep(K.g('ti'), arcP, Y, 0.04, 0.012, { ch: 0.25 });
      sweep(
        K.g('rubber'),
        arcP.map(([x, , z]) => [x * 0.92, 0.024, heel + 0.06 + (z - heel - 0.06) * 0.92]),
        Y,
        0.022,
        0.006,
        { ch: 0 },
      );
    });
  slab(
    'pocket',
    [
      [-0.022, -0.1],
      [0.022, -0.1],
      [0.03, 0.08],
      [0.015, 0.11],
      [-0.015, 0.11],
      [-0.03, 0.08],
    ],
    -0.001,
    0.0008,
  );
  K.at(T(0, 0, -0.06), () => {
    cyl(K.g('machined'), 0.03, 0, 0.012, 16, { ch: 0.003, capBot: false });
    cyl(K.g('ti'), 0.012, 0.01, 0.03, 10, { caps: false });
    cyl(K.g('gold'), 0.026, 0.028, 0.046, 12, { ch: 0.004 });
    cb(K, 'gold', 0.07, 0.014, 0.016, [0, 0.04, 0], 0.004);
  });
}
