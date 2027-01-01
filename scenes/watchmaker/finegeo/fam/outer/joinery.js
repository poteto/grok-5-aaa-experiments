import { clamp, mix, sstep, hash, range, T, mm, sub, cross, norm, d3 } from './lib.js';
import { mould, rows, rrRing, ringOf, fill, cap } from './cut.js';

export function onFace(p, n, t) {
  const b = cross(t, n);
  return [t[0], n[0], b[0], p[0], t[1], n[1], b[1], p[1], t[2], n[2], b[2], p[2]];
}

export function sides(B, y0, y1) {
  const [x0, z0, x1, z1] = B,
    cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2,
    cy = (y0 + y1) / 2,
    hw = (x1 - x0) / 2,
    hd = (z1 - z0) / 2,
    hh = (y1 - y0) / 2;
  return [
    { k: '+z', M: onFace([cx, cy, z1], [0, 0, 1], [1, 0, 0]), hw, hh },
    { k: '-z', M: onFace([cx, cy, z0], [0, 0, -1], [-1, 0, 0]), hw, hh },
    { k: '+x', M: onFace([x1, cy, cz], [1, 0, 0], [0, 0, -1]), hw: hd, hh },
    { k: '-x', M: onFace([x0, cy, cz], [-1, 0, 0], [0, 0, 1]), hw: hd, hh },
  ];
}

const quadCap = (O, hw, hd, y, ao = 1, k = 1, e = 0) =>
  O.quad(
    ...[
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ].map(([a, b]) => O.v(a * hw, y, b * hd, 0, 1, 0, a * hw, b * hd, e, ao, k)),
  );

export function frameOn() {
  return false;
}

export function sunk(O, hw, hh, ins, dep, o = {}) {
  const s = Math.min(o.slope ?? dep, (Math.min(hw, hh) - ins) * 0.4),
    ring = rrRing(0, 0, hw, hh, 0.3, 1);
  mould(
    O,
    ring,
    rows(
      [
        [0, 0, 0.3],
        [ins, 0, 0.8],
        [ins + s, -dep, 0, 0.7, 0.86],
      ],
      30,
    ),
    { out: 1 },
  );
  quadCap(O, hw - ins - s, hh - ins - s, -dep, 0.92, o.k ?? 0.96);
  O.dev(dep);
}

function confine(P, lo) {
  const out = [P[0]];
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1],
      b = P[i],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L > 5 && Math.abs(b[0] - a[0]) < 0.01) {
      const ea = a[2] ?? 0,
        eb = b[2] ?? 0,
        aa = a[3] ?? 1,
        ab = b[3] ?? 1,
        ka = a[4] ?? 1,
        kb = b[4] ?? 1;
      if (lo) {
        out.push([b[0], b[1], Math.min(eb, 0.45), ab, kb]);
        out[out.length - 2] = [a[0], a[1], Math.min(ea, 0.45), aa, ka];
        continue;
      }
      if (Math.max(ea, eb) > 0.25 || aa < 0.97 || ab < 0.97 || ka !== 1 || kb !== 1) {
        const t = Math.min(0.3, 2.2 / L),
          aoA = i === 1 ? mix(aa, 1, 0.5) : 1;
        out.push([a[0], mix(a[1], b[1], t), 0.12, Math.max(aa, aoA), 1], [a[0], mix(a[1], b[1], 1 - t), 0.15, 1, 1]);
      }
    }
    out.push(b);
  }
  return out;
}

export function block(O, B, prof, o = {}) {
  const [x0, z0, x1, z1] = B,
    cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2,
    hw = (x1 - x0) / 2,
    hd = (z1 - z0) / 2;
  const r = Math.min(o.r ?? 1.5, hw * 0.9, hd * 0.9);
  const ring = o.poly ? ringOf(o.poly) : rrRing(cx, cz, hw, hd, r, O.lo ? 1 : (o.k ?? (r > 3 ? 4 : 2)));
  mould(O, ring, rows(confine(prof, O.lo), o.crease ?? 40), { out: 1, acc: o.acc ?? true, mod: o.mod });
  const top = prof[prof.length - 1];
  if (o.top !== false) {
    const R = ring(top[0]).map((p) => [p[0], p[1]]);
    const F = fill(R, o.holes || []);
    cap(O, F, top[1], 1, o.ao ?? 1, 0, o.swap ? (p) => [p[1], p[0]] : undefined);
    if (o.bottom) {
      const b = prof[0];
      cap(O, fill(ring(b[0]).map((p) => [p[0], p[1]])), b[1], -1, 0.8);
    }
    return F;
  }
  if (o.bottom) {
    const b = prof[0];
    cap(O, fill(ring(b[0]).map((p) => [p[0], p[1]])), b[1], -1, 0.8);
  }
  return null;
}

export const roundTop = (O, y, b, d = 0, e = 0.9) => {
  const k = O.lo ? 1 : 3;
  return range(k + 1, (i) => {
    const a = ((i / k) * Math.PI) / 2;
    return [d + b - b * Math.cos(a), y - b + b * Math.sin(a), i === 0 ? e * 0.6 : e];
  });
};
export const roundBot = (O, y, b, d = 0) =>
  O.lo
    ? [
        [d + b, y, 0.3, 0.7],
        [d, y + b, 0.5, 0.85],
      ]
    : [
        [d + b, y, 0.3, 0.7],
        [d + b * 0.3, y + b * 0.3, 0.5, 0.8],
        [d, y + b, 0.5, 0.85],
      ];
export const seamAt = (y, dep, w = dep * 2.2, d = 0) => [
  [d, y - w / 2, 0.5],
  [d + dep * 0.5, y - w * 0.12, 0, 0.8, 0.9],
  [d + dep * 0.5, y + w * 0.12, 0, 0.8, 0.9],
  [d, y + w / 2, 0.6],
];
export const beadAt = (O, y, w, h, d = 0) =>
  O.lo
    ? [
        [d, y - w / 2, 0.3, 0.8, 0.9],
        [d - h, y, 0.9, 1, 1.06],
        [d, y + w / 2, 0.3, 0.8, 0.9],
      ]
    : [
        [d, y - w / 2, 0.2, 0.75, 0.88],
        [d - h * 0.8, y - w * 0.25, 0.8, 1, 1.04],
        [d - h, y, 1, 1, 1.08],
        [d - h * 0.8, y + w * 0.25, 0.8, 1, 1.04],
        [d, y + w / 2, 0.2, 0.75, 0.88],
      ];

export function plinth(O, y0, y1, o = {}) {
  const th = y1 - y0,
    d = (o.d ?? clamp(th * 0.12, 1, 2.6)) * 0.6,
    b = o.b ?? clamp(th * 0.14, 1, 3);
  const foot = y0 + th * (o.foot ?? 0.28),
    sh = y1 - b - th * 0.2;
  const P = [
    [0, y0, 0.2, 0.75],
    [0, foot - d * 0.6, 0.6],
    [d * 0.5, foot, 0.8],
    [d, foot + d * 0.5, 0, 0.8, 0.94],
    [d, sh, 0, 0.92, 1],
  ];
  if (O.lo) P.push([0, sh + th * 0.14, 0.7]);
  else P.push([d * 0.75, sh + th * 0.06, 0.2, 0.9], [d * 0.2, sh + th * 0.1, 0.6], [0, sh + th * 0.15, 0.8]);
  return [...P, ...roundTop(O, y1, b)];
}

export function flush(O, y0, y1, o = {}) {
  const th = y1 - y0,
    h = o.h ?? clamp(th * 0.1, 0.9, 1.6),
    f = o.f ?? clamp(th * 0.16, 1.2, 2.6),
    b = o.b ?? clamp(th * 0.12, 1, 2);
  const top = y1 - b - f;
  return [
    [-h, y0, 0.2, 0.75],
    [-h, y0 + f, 0.7],
    [0, y0 + f + h * 0.7, 0.1, 0.85, 0.95],
    [0, top - h * 0.7, 0.1, 0.9, 0.97],
    [-h, top, 0.7],
    ...roundTop(O, y1, b, -h),
  ];
}

export function lidded(O, y0, y1, at = 0.68, o = {}) {
  const th = y1 - y0,
    y = y0 + th * at,
    d = o.d ?? clamp(th * 0.07, 0.8, 2),
    b = o.b ?? clamp(th * 0.1, 0.8, 2.5),
    g = o.g ?? clamp(th * 0.05, 0.7, 1.6);
  return [
    [d * 0.6, y0, 0.2, 0.7],
    [d * 0.6, y - g, 0.4],
    [d * 0.6 + d, y - g * 0.6, 0, 0.5, 0.65],
    [d * 0.6 + d, y, 0, 0.5, 0.65],
    [0, y + g * 0.3, 0.8, 0.9],
    ...roundTop(O, y1, b),
  ];
}

export function curl(seed, lift, o = {}) {
  const c0 = Math.floor(hash(seed, 3.1) * 4),
    ph = hash(seed, 7.7) * 6,
    reach = o.reach ?? 0.42;
  const C = [
    [1, 1],
    [0, 1],
    [1, 0],
    [0, 0],
  ];
  const [ax, ay] = o.corner || C[c0],
    [bx, by] = o.corner2 || [1 - ax, 1 - ay];
  const second = o.second ?? 0.45,
    edge = o.edge ?? 0.18;
  return (u, v) => {
    const a = Math.max(0, 1 - Math.hypot(u - ax, v - ay) / reach),
      b = Math.max(0, 1 - Math.hypot(u - bx, v - by) / (reach * 0.8));
    const e = Math.min(u, 1 - u, v, 1 - v),
      rim = (1 - sstep(0, 0.14, e)) * (0.5 + 0.5 * Math.sin((u * 5 + v * 4) * 1.3 + ph));
    return lift * 0.5 * (a * a * (1.2 - 0.2 * a) + second * b * b + edge * rim * rim);
  };
}

const gather = (n) =>
  range(n + 1, (i) => {
    const t = i / n;
    return mix(t, 0.5 - 0.5 * Math.cos(Math.PI * t), 0.6);
  });

export function leaf(O, nu, nv, f, o = {}) {
  const U = gather(nu),
    V = gather(nv),
    W = nu + 1,
    P = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(f(U[i], V[j]));
  const g = (i, j) => P[clamp(j, 0, nv) * W + clamp(i, 0, nu)];
  const su = o.su ?? d3(g(nu, 0), g(0, 0)),
    sv = o.sv ?? d3(g(0, nv), g(0, 0)),
    flip = o.flip === false ? 1 : -1;
  const N = P.map((p, k) => {
    const i = k % W,
      j = (k / W) | 0;
    const n = norm(cross(sub(g(i + 1, j), g(i - 1, j)), sub(g(i, j + 1), g(i, j - 1))));
    return [n[0] * flip, n[1] * flip, n[2] * flip];
  });
  const uv = (u, v) =>
    o.uvr ? [mix(o.uvr[0], o.uvr[2], u), mix(o.uvr[1], o.uvr[3], v)] : o.uv ? o.uv(u, v) : [u * su, v * sv];
  const th = o.th ?? 0.35;
  const face = (off, s, ao) => {
    const base = O.b.n;
    P.forEach((p, k) => {
      const n = N[k],
        [a, b] = uv(U[k % W], V[(k / W) | 0]);
      O.v(
        p[0] - n[0] * off,
        p[1] - n[1] * off,
        p[2] - n[2] * off,
        n[0] * s,
        n[1] * s,
        n[2] * s,
        a,
        b,
        0,
        ao * (p[3] ?? 1),
        p[4] ?? 1,
      );
    });
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const q = base + j * W + i;
        O.quad(q, q + 1, q + W + 1, q + W);
      }
  };
  face(0, 1, 1);
  const rest = () => {
    if (o.back) face(th, -1, 0.75);
    if (th > 0 && !o.noEdge) {
      const loop = [];
      for (let i = 0; i < nu; i++) loop.push(i);
      for (let j = 0; j < nv; j++) loop.push(j * W + nu);
      for (let i = nu; i > 0; i--) loop.push(nv * W + i);
      for (let j = nv; j > 0; j--) loop.push(j * W);
      const mid = g(nu >> 1, nv >> 1);
      let prev = null,
        first = null;
      for (const k of loop) {
        const p = P[k],
          n = N[k],
          out = norm(sub(p, mid)),
          [a, b] = o.edgeMat ? [U[k % W] * su, V[(k / W) | 0] * sv] : uv(U[k % W], V[(k / W) | 0]);
        const lo =
          o.floor !== undefined
            ? [p[0], Math.min(o.floor, p[1] - th), p[2]]
            : [p[0] - n[0] * th, p[1] - n[1] * th, p[2] - n[2] * th];
        const cur = [
          O.v(
            p[0],
            p[1],
            p[2],
            out[0] + n[0] * 0.5,
            out[1] + n[1] * 0.5,
            out[2] + n[2] * 0.5,
            a,
            b,
            0.5,
            1,
            1.05 * (o.edgeK || 1),
          ),
          O.v(lo[0], lo[1], lo[2], out[0], out[1], out[2], a, b + (o.edgeMat ? th : 0), 0.3, 0.85, o.edgeK || 1),
        ];
        O.strip(prev, cur);
        prev = cur;
        first ||= cur;
      }
      O.strip(prev, first);
    }
  };
  if (o.edgeMat) O.with(o.edgeMat, rest);
  else rest();
}
export const PAPER = { id: 19, c: [0.34, 0.32, 0.28], x: 0.88, pol: 0.3, wear: 0.5, ao: 1, cav: 0 };

export function quadLeaf(O, nu, nv, Q, uv, lift, o = {}) {
  const [p0, p1, p2, p3] = Q,
    n = o.n || norm(cross(sub(p1, p0), sub(p3, p0)));
  const at = (A, u, v, k) => mix(mix(A[0][k], A[1][k], u), mix(A[3][k], A[2][k], u), v);
  const f = (u, v) => {
    const h = lift(u, v);
    return [0, 1, 2].map((k) => at(Q, u, v, k) + n[k] * h);
  };
  const c = cross(sub(p1, p0), sub(p3, p0)),
    same = c[0] * n[0] + c[1] * n[1] + c[2] * n[2] > 0;
  const lu = d3(p0, p1),
    lv = d3(p0, p3);
  const T2 =
    uv ||
    (lu >= lv
      ? [
          [0, 0],
          [lu, 0],
          [lu, lv],
          [0, lv],
        ]
      : [
          [0, 0],
          [0, lu],
          [lv, lu],
          [lv, 0],
        ]);
  leaf(O, nu, nv, f, { ...o, flip: !same, uv: (u, v) => [at(T2, u, v, 0), at(T2, u, v, 1)], su: lu, sv: lv });
}
