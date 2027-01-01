import * as G from './geo.js';
import { hash } from './core.js';
import { levels, L2 } from '../../l2/kit.js';
import { TABLE } from '../../l2/feat-pay.js';
const { T, TAU, VS, X, Y, Z } = G,
  KEEP = /^h(Gold|Silver|Tape$|Cell|Bus|Kapton|Lamp)/,
  ax = (a) => (a === 'x' ? X : a === 'y' ? Y : a === 'z' ? Z : a),
  fr = (a, c) => {
    const d = ax(a);
    return G.frameY(d, c, Math.abs(d[0]) > 0.9 ? Y : X);
  },
  near = (a, b) => Math.abs(a - b) < 1e-6;
function grid(g, nu, nv, f) {
  const b = g.nv,
    W = nu + 1;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const q = f(i, j);
      g.vert(q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], 1, 0, 0, 1, q[9] || 0, q[8] ?? 1);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = b + j * W + i;
      g.quad(a, a + 1, a + W + 1, a + W);
    }
}
function turn(g, prof, n, o = {}) {
  const { a0 = 0, a1 = TAU, crease = 0.6 } = o;
  let R = 0;
  for (const p of prof) R = Math.max(R, p[0]);
  const N = [],
    L = [];
  for (let i = 0; i < prof.length - 1; i++) {
    const dr = prof[i + 1][0] - prof[i][0],
      dy = prof[i + 1][1] - prof[i][1],
      l = Math.hypot(dr, dy) || 1e-9;
    (N.push([dy / l, -dr / l]), L.push(l));
  }
  const sm = (a, b) =>
    a && b && a[0] * b[0] + a[1] * b[1] > Math.cos(crease)
      ? ((l) => [(a[0] + b[0]) / l, (a[1] + b[1]) / l])(Math.hypot(a[0] + b[0], a[1] + b[1]))
      : null;
  let v = 0;
  for (let i = 0; i < N.length; i++) {
    const A = prof[i],
      B = prof[i + 1],
      v0 = v;
    if (((v += L[i]), L[i] < 1e-7 || (A[0] < 1e-6 && B[0] < 1e-6))) continue;
    const sa = sm(N[i - 1], N[i]),
      sb = sm(N[i + 1], N[i]),
      na = sa || N[i],
      nb = sb || N[i],
      w =
        L[i] < 0.006 && ((!sa && N[i - 1]) || (!sb && N[i + 1])) && Math.abs(N[i][0]) > 0.2 && Math.abs(N[i][1]) > 0.2
          ? 1
          : 0,
      b = g.nv;
    for (let s = 0; s <= n; s++) {
      const t = a0 + ((a1 - a0) * s) / n,
        c = Math.cos(t),
        z = Math.sin(t),
        u = t * R;
      (g.vert(A[0] * c, A[1], A[0] * z, na[0] * c, na[1], na[0] * z, u, v0, -z, 0, c, 1, w, A[2] ?? 1),
        g.vert(B[0] * c, B[1], B[0] * z, nb[0] * c, nb[1], nb[0] * z, u, v, -z, 0, c, 1, w, B[2] ?? 1));
    }
    for (let s = 0; s < n; s++) g.quad(b + s * 2, b + s * 2 + 1, b + s * 2 + 3, b + s * 2 + 2);
  }
}
function soften(prof, r, k = 2) {
  if (prof.length < 3 || r <= 0) return prof;
  const out = [prof[0]];
  for (let i = 1; i < prof.length - 1; i++) {
    const A = prof[i - 1],
      B = prof[i],
      C = prof[i + 1],
      l1 = Math.hypot(B[0] - A[0], B[1] - A[1]),
      l2 = Math.hypot(C[0] - B[0], C[1] - B[1]);
    if (l1 < 1e-6 || l2 < 1e-6 || B[0] < 1e-5) {
      out.push(B);
      continue;
    }
    const d1 = [(B[0] - A[0]) / l1, (B[1] - A[1]) / l1],
      d2 = [(C[0] - B[0]) / l2, (C[1] - B[1]) / l2];
    if (d1[0] * d2[0] + d1[1] * d2[1] > 0.85 || d1[0] * d2[1] - d1[1] * d2[0] < 0) {
      out.push(B);
      continue;
    }
    const c = Math.min(r, l1 * 0.4, l2 * 0.4),
      p = [B[0] - d1[0] * c, B[1] - d1[1] * c],
      q = [B[0] + d2[0] * c, B[1] + d2[1] * c];
    for (let j = 0; j <= k; j++) {
      const t = j / k,
        s = 1 - t;
      out.push([s * s * p[0] + 2 * s * t * B[0] + t * t * q[0], s * s * p[1] + 2 * s * t * B[1] + t * t * q[1]]);
    }
  }
  return (out.push(prof[prof.length - 1]), out);
}
function round4(r, r1, h, c) {
  const o = [];
  for (let i = 0; i <= 4; i++) {
    const a = ((i / 4) * Math.PI) / 2;
    o.push([r - c + c * Math.sin(a), -h + c - c * Math.cos(a)]);
  }
  for (let i = 0; i <= 4; i++) {
    const a = ((i / 4) * Math.PI) / 2;
    o.push([r1 - c + c * Math.cos(a), h - c + c * Math.sin(a)]);
  }
  return o;
}
let TOP = 1,
  TE = 0.003;
const round = (r) =>
    Math.max(
      16,
      Math.min(160, Math.ceil(Math.PI / Math.acos(1 - Math.min(0.5, (TE * 0.04) / Math.max(r, 1e-4))) / 4) * 4),
    ),
  setTop = (v, e = 0.003) => {
    ((TOP = v), (TE = e));
  };
function thread(g, r, y0, y1, n = 12, pitch = TABLE.thread[0], cap2 = !0) {
  const len = y1 - y0,
    top = TOP > 1;
  (top && ((n = Math.min(40, Math.max(20, round(r)))), (pitch = Math.min(pitch, Math.max(0.0016, r * 0.2)))),
    (pitch = Math.max(pitch, len / (top ? 20 : 10))));
  const d = Math.min(r * 0.14, pitch * 0.4),
    W = n + 1,
    T2 = Math.ceil(len / pitch) + 1,
    R = top
      ? [
          [0, 0],
          [0.12, 0],
          [0.42, 1],
          [0.58, 1],
          [0.88, 0],
          [1, 0],
        ]
      : [
          [0, 0],
          [0.5, 1],
          [1, 0],
        ];
  for (let t = 0; t < T2; t++)
    for (let j = 0; j < R.length - 1; j++) {
      const A = R[j],
        B = R[j + 1],
        k = (A[1] - B[1]) * 0.62,
        c0 = Math.sqrt(1 - k * k),
        o = g.nv;
      for (const q of [A, B])
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * TAU,
            y = Math.min(y1, Math.max(y0, y0 + (t + q[0] + i / n - 1) * pitch)),
            h = q[1] * G.smooth(0, pitch, Math.min(y - y0, y1 - y)),
            rr = r - d * (1 - h),
            c = Math.cos(a),
            z = Math.sin(a);
          g.vert(rr * c, y, rr * z, c * c0, k, z * c0, a * r, y, -z, 0, c, 1, 0, 0.6 + 0.4 * h);
        }
      for (let i = 0; i < n; i++) g.quad(o + i, o + W + i, o + W + i + 1, o + i + 1);
    }
  cap2 &&
    turn(
      g,
      [
        [r - d, y1],
        [0, y1],
      ],
      n,
    );
}
function knurl(g, r, y0, y1, teeth, cap2 = !0) {
  const top = TOP > 1,
    n = top ? Math.max(16, Math.min(64, Math.round((TAU * r) / Math.max(0.0022, TE)))) : teeth,
    p = (TAU * r) / n,
    d = Math.min(r * 0.08, p * 0.3),
    c = Math.min(p * 0.6, (y1 - y0) * 0.2),
    rows = top ? Math.max(1, Math.min(16, Math.round((y1 - y0 - 2 * c) / p))) : 1,
    h = (y1 - y0 - 2 * c) / rows,
    da = TAU / n,
    rb = r - d,
    re = rb - c * 0.6,
    P = (a, y, rr) => [Math.cos(a) * rr, y, Math.sin(a) * rr];
  (turn(g, [...(cap2 ? [[0, y0]] : []), [re, y0], [rb, y0 + c]], n),
    turn(g, [[rb, y1 - c], [re, y1], ...(cap2 ? [[0, y1]] : [])], n));
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5 + (j & 1) * 0.5) * da,
        y = y0 + c + (j + 0.5) * h,
        hint = P(a, 0, 1),
        Q = [
          P(a - da / 2, y - h / 2, rb),
          P(a + da / 2, y - h / 2, rb),
          P(a + da / 2, y + h / 2, rb),
          P(a - da / 2, y + h / 2, rb),
        ];
      if (top)
        for (let s = 0; s < 4; s++) {
          const A = Q[s],
            B = Q[(s + 1) % 4],
            C = P(a, y, r),
            N = G.norm(G.cross(G.sub(B, A), G.sub(C, A)));
          G.poly(g, [A, B, C], G.dot(N, hint) < 0 ? G.mul(N, -1) : N);
        }
      else {
        const A = P(a, y - h / 2, r),
          B = P(a, y + h / 2, r);
        (G.quadN(g, Q[0], A, B, Q[3], hint), G.quadN(g, A, Q[1], Q[2], B, hint));
      }
    }
}
function slotted(g, r, y0, y1, n, depth, k = 3) {
  const L = y1 - y0,
    ramp = Math.min(r * 0.8, L * 0.2),
    half = (0.5 / n) * TAU,
    S = [
      [-1, 0],
      [-0.62, 0],
      [-0.42, 1],
      [0.42, 1],
      [0.62, 0],
      [1, 0],
    ],
    rows = [[y0, 0]];
  for (let i = 1; i <= k; i++) rows.push([y0 + (ramp * i) / k, Math.sin(((i / k) * Math.PI) / 2)]);
  for (let i = k; i >= 0; i--) rows.push([y1 - (ramp * i) / k, Math.sin(((i / k) * Math.PI) / 2)]);
  const P = (a, f, c, y, cut) => {
    const t = a + f * half,
      rr = r - depth * c * cut;
    return [Math.cos(t) * rr, y, Math.sin(t) * rr];
  };
  for (let s = 0; s < n; s++) {
    const a = ((s + 0.5) / n) * TAU;
    for (let q = 0; q < 5; q++) {
      const A = S[q],
        B = S[q + 1],
        o = g.nv,
        wallF = A[1] !== B[1];
      for (let j = 0; j < rows.length; j++) {
        const [y, cut] = rows[j],
          j0 = Math.max(0, j - 1),
          j1 = Math.min(rows.length - 1, j + 1),
          dr = ((rows[j1][1] - rows[j0][1]) * depth) / (rows[j1][0] - rows[j0][0]);
        for (const [f, c] of [A, B]) {
          const t = a + f * half,
            p = P(a, f, c, y, cut),
            tilt = wallF ? (Math.sign(B[1] - A[1]) * cut * depth) / ((B[0] - A[0]) * half * r) : 0,
            nx = Math.cos(t) - Math.sin(t) * tilt,
            nz = Math.sin(t) + Math.cos(t) * tilt,
            ny = dr * c,
            l = Math.hypot(nx, ny, nz);
          g.vert(
            p[0],
            p[1],
            p[2],
            nx / l,
            ny / l,
            nz / l,
            t * r,
            y,
            -Math.sin(t),
            0,
            Math.cos(t),
            1,
            0,
            1 - 0.4 * c * cut,
          );
        }
      }
      for (let j = 0; j < rows.length - 1; j++) g.quad(o + j * 2, o + j * 2 + 1, o + j * 2 + 3, o + j * 2 + 2);
    }
  }
}
function hex(g, r, y0, y1, k = 3, hole = 0) {
  TOP > 1 && (k = 3);
  const n = 6 * k,
    ri = r * 0.866,
    c = Math.min((y1 - y0) * 0.3, r * 0.2),
    rc = ri * 0.97,
    R = (i) => {
      const a = (((i % k) / k - 0.5) * Math.PI) / 3;
      return ri / Math.cos(a);
    },
    rows = [
      [y0, 0],
      [y0 + c, 1],
      [y1 - c, 1],
      [y1, 0],
    ];
  for (let f = 0; f < 6; f++) {
    const tm = ((f + 0.5) / 6) * TAU;
    for (let j = 0; j < 3; j++)
      grid(g, k, 1, (i, q) => {
        const s = f * k + i,
          t = (s / n) * TAU,
          [y, full] = rows[j + q],
          rr = full ? R(s) : rc;
        let nx = Math.cos(tm),
          ny = 0,
          nz = Math.sin(tm);
        return (
          j !== 1 && ((nx = Math.cos(t) * 0.6), (nz = Math.sin(t) * 0.6), (ny = j ? 0.8 : -0.8)),
          [Math.cos(t) * rr, y, Math.sin(t) * rr, nx, ny, nz, t * r, y, 1, j === 1 ? 0 : 1]
        );
      });
  }
  (turn(
    g,
    [
      [rc, y1],
      [hole, y1],
    ],
    n,
  ),
    turn(
      g,
      [
        [hole, y0],
        [rc, y0],
      ],
      n,
    ));
}
function spring(g, R, r, y0, y1, turns, per = 32, sides = 10, closed = 0.75) {
  TOP > 1 && ((per = Math.round(per * 1.5)), (sides = Math.max(10, Math.round(sides * 1.3))));
  const n = Math.round(turns * per),
    span = y1 - y0 - 2 * r,
    dead = 2 * r * 1.02,
    act = Math.max(0.5, turns - 2 * closed),
    pitch = Math.max(dead, (span - 2 * closed * dead) / act),
    rise = (t) => {
      const w = (x) => G.smooth(closed - 0.4, closed + 0.4, x) * G.smooth(closed - 0.4, closed + 0.4, turns - x);
      return dead + (pitch - dead) * w(t);
    },
    Ys = [0];
  for (let i = 1; i <= n; i++) Ys.push(Ys[i - 1] + rise((i - 0.5) / per) / per);
  const sc = span / Ys[n];
  grid(g, sides, n, (i, j) => {
    const a = (j / per) * TAU,
      y = y0 + r + Ys[j] * sc,
      sl = (rise(j / per) * sc) / TAU,
      ca = Math.cos(a),
      sa = Math.sin(a),
      tl = Math.hypot(R, sl),
      bx = (sa * sl) / tl,
      by = R / tl,
      bz = (-ca * sl) / tl,
      b = (i / sides) * TAU,
      cb = Math.cos(b),
      sb = Math.sin(b),
      nx = ca * cb + bx * sb,
      ny = by * sb,
      nz = sa * cb + bz * sb,
      py = Math.min(y1, Math.max(y0, y + ny * r));
    return [ca * R + nx * r, py, sa * R + nz * r, nx, ny, nz, b * r, a * R, 0.75 + 0.25 * (0.5 + 0.5 * cb)];
  });
  for (const j of [0, n]) {
    const a = (j / per) * TAU,
      y = y0 + r + Ys[j] * sc,
      ca = Math.cos(a),
      sa = Math.sin(a),
      pts = [];
    for (let i = 0; i < sides; i++) {
      const b = (i / sides) * TAU;
      pts.push([
        ca * (R + Math.cos(b) * r),
        Math.min(y1, Math.max(y0, y + Math.sin(b) * r)),
        sa * (R + Math.cos(b) * r),
      ]);
    }
    G.poly(g, pts, j ? [-sa, 0, ca] : [sa, 0, -ca]);
  }
}
function rrect(w, d, r, k = 3) {
  r = Math.min(r, w / 2 - 1e-5, d / 2 - 1e-5);
  const o = [];
  for (let q = 0; q < 4; q++) {
    const cx = (q === 0 || q === 3 ? 1 : -1) * (w / 2 - r),
      cz = (q < 2 ? 1 : -1) * (d / 2 - r);
    for (let i = 0; i <= k; i++) {
      const a = ((q + i / k) * Math.PI) / 2;
      o.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, Math.cos(a), Math.sin(a)]);
    }
  }
  return o;
}
function wall(g, A, ya, B, yb, { inward = !1, ao = [1, 1], wear = 0 } = {}) {
  const n = A.length;
  let u = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      l = Math.hypot(A[j][0] - A[i][0], A[j][1] - A[i][1]),
      b = g.nv,
      V = (p, y, uu, a) => {
        const tilt = ((A[i][0] - B[i][0]) * A[i][2] + (A[i][1] - B[i][1]) * A[i][3]) / (yb - ya || 1e-6),
          s = inward ? -1 : 1,
          nx = p[2] * s,
          nz = p[3] * s,
          ny = tilt * s,
          m = Math.hypot(nx, ny, nz);
        g.vert(p[0], y, p[1], nx / m, ny / m, nz / m, uu, y, -p[3], 0, p[2], 1, wear, a);
      };
    (V(A[i], ya, u, ao[0]),
      V(A[j], ya, u + l, ao[0]),
      V(B[j], yb, u + l, ao[1]),
      V(B[i], yb, u, ao[1]),
      g.quad(b, b + 1, b + 2, b + 3),
      (u += l));
  }
}
function cap(g, A, y, s = 1, ao = 1) {
  const b = g.nv;
  for (const p of A) g.vert(p[0], y, p[1], 0, s, 0, p[0], p[1], 1, 0, 0, 1, 0, ao);
  for (let i = 1; i < A.length - 1; i++) g.tri(b, b + i, b + i + 1);
}
function band(g, A, B, y, ao = 1) {
  for (let i = 0; i < A.length; i++) {
    const j = (i + 1) % A.length,
      b = g.nv;
    for (const p of [A[i], A[j], B[j], B[i]]) g.vert(p[0], y, p[1], 0, 1, 0, p[0], p[1], 1, 0, 0, 1, 0, ao);
    g.quad(b, b + 1, b + 2, b + 3);
  }
}
function pocketBlock(g, w, d, y0, y1, { rim = 0.006, depth = 0.004, r = 0.006, ch = 0.0012, k = 3, floor = g } = {}) {
  TOP > 1 && (k = 8);
  const O = rrect(w, d, r, k),
    O2 = rrect(w - 2 * ch, d - 2 * ch, Math.max(5e-4, r - ch), k);
  (wall(g, O, y0, O, y1 - ch), wall(g, O, y1 - ch, O2, y1, { wear: 1 }));
  const iw = w - 2 * rim,
    id = d - 2 * rim,
    ir = Math.max(0.001, Math.min(r, iw / 2, id / 2)),
    I0 = rrect(iw + 2 * ch, id + 2 * ch, ir + ch, k),
    I1 = rrect(iw, id, ir, k),
    f = Math.min(depth * 0.4, ir * 0.6),
    I2 = rrect(iw - 2 * f, id - 2 * f, Math.max(4e-4, ir - f), k);
  (band(g, O2, I0, y1),
    wall(g, I1, y1 - ch, I0, y1, { inward: !0, wear: 1 }),
    wall(g, I1, y1 - depth + f, I1, y1 - ch, { inward: !0, ao: [0.7, 0.95] }),
    wall(g, I2, y1 - depth, I1, y1 - depth + f, { inward: !0, ao: [0.65, 0.7] }),
    cap(floor, I2, y1 - depth, 1, 0.75));
}
function pocket(g, w, d, h, o = {}) {
  pocketBlock(g, w, d, -5e-4, h, {
    depth: h * 0.85,
    rim: Math.min(w, d) * 0.14,
    r: Math.min(w, d) * 0.3,
    ch: Math.min(8e-4, h * 0.3),
    ...o,
  });
}
function plate(g, prof, y0, y1, { r = 0.004, bev = 0.0015, k = 3 } = {}) {
  let area = 0;
  prof.forEach((p, i) => {
    const q = prof[(i + 1) % prof.length];
    area += p[0] * q[1] - q[0] * p[1];
  });
  const P = area < 0 ? prof.slice().reverse() : prof,
    n = P.length,
    O = [];
  for (let i = 0; i < n; i++) {
    const A2 = P[(i + n - 1) % n],
      B = P[i],
      C = P[(i + 1) % n],
      l1 = Math.hypot(B[0] - A2[0], B[1] - A2[1]),
      l2 = Math.hypot(C[0] - B[0], C[1] - B[1]),
      d1 = [(B[0] - A2[0]) / l1, (B[1] - A2[1]) / l1],
      d2 = [(C[0] - B[0]) / l2, (C[1] - B[1]) / l2],
      c = Math.min(B[2] ?? r, l1 * 0.4, l2 * 0.4),
      p = [B[0] - d1[0] * c, B[1] - d1[1] * c],
      q = [B[0] + d2[0] * c, B[1] + d2[1] * c];
    for (let j = 0; j <= k; j++) {
      const t = j / k,
        s = 1 - t,
        tx = s * d1[0] + t * d2[0],
        tz = s * d1[1] + t * d2[1],
        m2 = Math.hypot(tx, tz) || 1;
      O.push([
        s * s * p[0] + 2 * s * t * B[0] + t * t * q[0],
        s * s * p[1] + 2 * s * t * B[1] + t * t * q[1],
        tz / m2,
        -tx / m2,
      ]);
    }
  }
  const b = Math.min(bev, (y1 - y0) * 0.3),
    I = O.map((p) => [p[0] - p[2] * b, p[1] - p[3] * b, p[2], p[3]]),
    m = TOP > 1 ? 4 : 1,
    ring = (a) => {
      const e = b * (1 - Math.cos(a));
      return O.map((p) => [p[0] - p[2] * e, p[1] - p[3] * e, p[2], p[3]]);
    };
  let A = O,
    h = 0;
  for (let i = 1; i <= m; i++) {
    const a = ((i / m) * Math.PI) / 2,
      B = i < m ? ring(a) : I,
      hh = b * Math.sin(a);
    (wall(g, B, y0 + b - hh, A, y0 + b - h, { wear: 1 }),
      wall(g, A, y1 - b + h, B, y1 - b + hh, { wear: 1 }),
      (A = B),
      (h = hh));
  }
  wall(g, O, y0 + b, O, y1 - b);
  const tri = G.triangulate(I);
  for (const [y, s] of [
    [y1, 1],
    [y0, -1],
  ]) {
    const o = g.nv;
    for (const p of I) g.vert(p[0], y, p[1], 0, s, 0, p[0], p[1], 1, 0, 0);
    for (let i = 0; i < tri.length; i += 3) g.tri(o + tri[i], o + tri[i + 1], o + tri[i + 2]);
  }
}
function resample(pts, step) {
  const A = [0];
  for (let i = 1; i < pts.length; i++) A.push(A[i - 1] + G.dist(pts[i], pts[i - 1]));
  const L = A[A.length - 1],
    n = Math.max(2, Math.ceil(L / step)),
    out = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n;
    for (; j < pts.length - 2 && A[j + 1] < s;) j++;
    out.push(G.lerp3(pts[j], pts[j + 1], G.clamp((s - A[j]) / (A[j + 1] - A[j] || 1), 0, 1)));
  }
  return { pts: out, L };
}
let Fine;
const fineClass = (Kit) =>
    (Fine ||= class extends Kit {
      constructor(name, lv, base, hooks) {
        (super(name, 0),
          (this.lv = lv),
          (this.base = base),
          (this.hooks = hooks || {}),
          (this.pg = this.hooks.pg || {}),
          (this.allowed = new Set(base.parts.map((p) => p.mat))),
          (this.extra = 0),
          (this.nx = 0),
          (this.exact = 0),
          this.L.clear(),
          (this.xf.geos.length = 0));
        for (const p of base.parts) this.L.set(p.mat, new G.Geo(1024).joinXf(this.xf));
        this.root = this.L.get('hAlu');
      }
      g(m) {
        if (!this.allowed) return super.g(m);
        if ((this.allowed.has(m) || (m = this.map(m)), !this.extra)) return super.g(m);
        const g = this.L.get(m),
          i = ++this.nx;
        return ((g.uvOff = [hash(i * 3.17 + 50) * 2, hash(i * 1.91 + 90) * 2]), g);
      }
      map(m) {
        return (SUB[m] || []).concat(['hAluD', 'hGun', 'hTi', 'hAlu']).find((k) => this.allowed.has(k));
      }
      add(fn) {
        this.extra++;
        try {
          fn(this);
        } finally {
          this.extra--;
        }
      }
      keep(fn) {
        this.exact++;
        try {
          fn(this);
        } finally {
          this.exact--;
        }
      }
      q(a, b, c) {
        return this.lv > 2 ? (c ?? Math.min(Math.round(b * 2.6), 160)) : this.lv > 1 ? b : a;
      }
      seg(r, s) {
        if (this.lv > 2) return Math.max(round(r), s);
        const want = Math.ceil((TAU * r) / this.q(0.02, 0.012));
        return Math.max(Math.round((s * this.q(1, 1.25)) / 2) * 2, Math.min(want, this.q(48, 80)));
      }
      skip(m) {
        return this.exact || this.kept(m);
      }
      kept(m) {
        return kept(this.name, m);
      }
      hook(kind, m, ...a) {
        const h = this.hooks[kind];
        if (!h || this.extra || this.exact) return !1;
        let r;
        return (
          this.add(() => {
            r = h(this, m, ...a);
          }),
          r && this.allowed.has(m) && super.g(m),
          !!r
        );
      }
      put(m, a, c, fn) {
        const g = this.g(m);
        g.with(fr(a, c), () => fn(g));
      }
      lat(m, prof, n, o) {
        if (this.lv > 2) {
          let R = 0;
          for (const p of prof) R = Math.max(R, p[0]);
          ((n = Math.max(Math.min(n, 160), round(R))),
            (o?.crease ?? 0.6) < 1 &&
              ((prof = soften(prof, Math.min(0.0012, R * 0.04), 4)), (o = { ...o, crease: 1 })));
        }
        turn(this.g(m), prof, n, o);
      }
      surf() {}
      quad() {}
      b(m, sx, sy, sz, x = 0, y = 0, z = 0, ch) {
        if (this.skip(m)) return super.b(m, sx, sy, sz, x, y, z, ch);
        if (this.hook('b', m, sx, sy, sz, x, y, z)) return;
        const mn = Math.min(sx, sy, sz),
          c = ch ?? Math.min(0.006, mn * 0.2);
        c > 8e-4
          ? this.lv > 2 || (this.lv > 1 && mn > 0.015)
            ? G.rbox(this.g(m), sx, sy, sz, c * 1.1, this.lv > 2 ? 4 : 2, [x, y, z])
            : G.cbox(this.g(m), sx, sy, sz, c, [x, y, z])
          : mn > 0.0025 && this.lv > 1
            ? G.cbox(this.g(m), sx, sy, sz, Math.min(8e-4, mn * 0.25), [x, y, z])
            : G.box(this.g(m), sx, sy, sz, [x, y, z]);
      }
      c(m, a, r, l, x = 0, y = 0, z = 0, seg = 20, o = {}) {
        if (this.skip(m)) return super.c(m, a, r, l, x, y, z, seg, o);
        if (this.hook('c', m, a, r, l, x, y, z, seg)) return;
        const caps = o.caps ?? !0,
          r1 = o.r1 ?? r,
          h = l / 2;
        this.put(m, a, [x, y, z], (g) => {
          if (seg === 6) return hex(g, r, -h, h, this.q(1, 2, 6));
          if (m === 'hThread' && this.lv > 1)
            return (
              thread(g, r, -h, h, this.q(12, 12, 32), this.lv > 2 ? 0.0025 : Math.max(0.0025, r * 0.3)),
              turn(
                g,
                [
                  [0, -h],
                  [r * 0.86, -h],
                ],
                12,
              )
            );
          if (/Knurl/.test(m))
            return knurl(
              g,
              r,
              -h,
              h,
              Math.max(12, Math.min(this.q(16, 28, 64), Math.round((TAU * r) / this.q(0.003, 0.003, 0.0025)))),
            );
          const c = Math.min(o.ch || Math.min(0.004, r * 0.12, l * 0.2), r * 0.4, l * 0.3) || 3e-4,
            n = this.seg(r, seg),
            e =
              this.lv > 2
                ? round4(r, r1, h, c)
                : [
                    [r - c, -h],
                    [r, -h + c],
                    [r1, h - c],
                    [r1 - c, h],
                  ];
          turn(g, caps ? [[0, -h], ...e, [0, h]] : e, n, { crease: e.length > 4 ? 1 : 0.5 });
        });
      }
      lathe(m, a, prof, x = 0, y = 0, z = 0, seg = 32, o = {}) {
        if (this.skip(m)) return super.lathe(m, a, prof, x, y, z, seg, o);
        if (this.hook('lathe', m, a, prof, x, y, z, seg)) return;
        let R = 0;
        for (const p of prof) R = Math.max(R, p[0]);
        const n = this.seg(R, seg),
          cr = o.crease ?? 0.6;
        this.put(m, a, [x, y, z], (g) =>
          turn(g, cr >= 1 ? prof : soften(prof, Math.min(0.0015, R * 0.05), this.q(1, 2, 4)), n, {
            ...o,
            crease: cr >= 1 ? cr : 1,
          }),
        );
      }
      torus(m, a, R, r, x = 0, y = 0, z = 0, seg = 40, sides = 8) {
        if (this.skip(m)) return super.torus(m, a, R, r, x, y, z, seg, sides);
        this.put(m, a, [x, y, z], (g) => G.torus(g, R, r, this.seg(R, seg), Math.max(sides, this.q(8, 12, 24))));
      }
      ball(m, r, x, y, z, seg = 16) {
        if (this.skip(m)) return super.ball(m, r, x, y, z, seg);
        const n = this.q(16, 24, 48);
        G.sphere(this.g(m), r, n, n >> 1, [x, y, z]);
      }
      rod(m, a, b, r, seg = 10) {
        if (this.skip(m)) return super.rod(m, a, b, r, seg);
        if (this.hook('rod', m, a, b, r, seg)) return;
        const d = G.sub(b, a),
          l = G.len(d);
        if (seg === 6 || m === 'hThread')
          return this.put(m, d, a, (g) => {
            seg === 6
              ? hex(g, r, 0, l, this.q(2, 3, 6))
              : thread(g, r, 0, l, this.q(10, 14, 32), Math.max(0.0025, r * 0.3));
          });
        G.rod(this.g(m), a, b, r, this.seg(r, seg), !0);
      }
      tube(m, pts, r, seg = 10, bend = 0) {
        if (this.skip(m)) return super.tube(m, pts, r, seg, bend);
        if (!this.hook('tube', m, pts, r, seg)) {
          if (/Cable/.test(m) && bend && this.lv > 1) return this.harness(m, G.filletPath(pts, bend, 10), r);
          G.tube(this.g(m), bend ? G.filletPath(pts, bend, this.q(8, 14, 24)) : pts, r, this.seg(r, seg), { caps: !0 });
        }
      }
      beam(m, a, b, w, h = w, up = Y, ch) {
        if (this.skip(m)) return super.beam(m, a, b, w, h, up, ch);
        if (this.hook('beam', m, a, b, w, h, up)) return;
        const c = ch ?? Math.min(0.005, Math.min(w, h) * 0.18);
        G.extrude(
          this.g(m),
          rrect(w, h, c * 1.2, this.q(2, 3, 6)).map((p) => [p[0], p[1]]),
          a,
          b,
          { up, smoothAng: 0.9 },
        );
      }
      pxy(m, prof, z0, z1) {
        if (this.skip(m)) return super.pxy(m, prof, z0, z1);
        this.hook('pxy', m, prof, z0, z1) || this.plateXY(m, prof, z0, z1);
      }
      plateXY(m, prof, z0, z1, o = {}) {
        const g = this.g(m);
        g.with(G.basis([1, 0, 0], [0, 0, 1], [0, -1, 0]), () =>
          plate(
            g,
            prof.map((p) => [p[0], -p[1], p[2]]),
            z0,
            z1,
            { ...o, k: this.lv > 2 ? 8 : (o.k ?? this.q(2, 3)) },
          ),
        );
      }
      head(g, r) {
        if (this.exact) return super.head(g, r);
        if (r < this.q(0.005, 0.003, 0)) {
          turn(
            g,
            [
              [r, -r * 0.3],
              [r, r * 0.7],
              [r * 0.85, r * 0.85],
              [r * 0.5, r * 0.85],
              [0, r * 0.4, 0.3],
            ],
            6,
          );
          return;
        }
        const n = this.lv > 2 ? (r > 0.003 ? 30 : 18) : this.lv > 1 && r > 0.003 ? 12 : 6,
          top = r * 0.85,
          s = r * 0.52,
          y0 = r >= 0.0035 ? r * 0.12 : -r * 0.3;
        r >= 0.0035 &&
          turn(
            g,
            [
              [r * 1.35, -r * 0.3],
              [r * 1.35, r * 0.12],
              [r, r * 0.12, 0.7],
            ],
            n,
          );
        const e = [
          [r, y0, 0.8],
          [r, top - r * 0.14],
          [r * 0.86, top],
          [s, top],
        ];
        turn(g, this.lv > 2 ? soften(e, r * 0.14, 4) : e, n, { crease: this.lv > 2 ? 1 : 0.6 });
        const k = n / 6,
          dk = this.g(this.allowed.has('hBlack') ? 'hBlack' : 'hGun'),
          H = (i) => (s * 0.866) / Math.cos((((i % k) / k - 0.5) * Math.PI) / 3);
        (grid(g, n, 1, (i, j) => {
          const t = (i / n) * TAU,
            rr = j ? s : H(i);
          return [Math.cos(t) * rr, top, Math.sin(t) * rr, 0, 1, 0, t * r, rr];
        }),
          grid(dk, n, 1, (i, j) => {
            const t = (i / n) * TAU,
              rr = H(i),
              tm = ((Math.floor(Math.min(i, n - 1) / k) + 0.5) / 6) * TAU;
            return [
              Math.cos(t) * rr,
              top - (j ? r * 0.45 : 0),
              Math.sin(t) * rr,
              -Math.cos(tm),
              0.3,
              -Math.sin(tm),
              t * r,
              j * r,
              0.6,
            ];
          }),
          turn(
            dk,
            [
              [s, top - r * 0.45, 0.5],
              [0, top - r * 0.6, 0.4],
            ],
            6,
          ));
      }
      bearing(r, pin = r * 0.5, nut = !0) {
        const n = this.q(12, 20, 32),
          ri = pin * 1.3,
          ro = r * 0.8,
          br = (ro - ri) / 2,
          rc = (ro + ri) / 2;
        if (
          (this.lat(
            'hRace',
            [
              [r, -0.001],
              [r, 0.0042],
              [r - 8e-4, 0.005],
              [ro + 6e-4, 0.005],
              [ro, 0.0044],
              [ro, 0.001, 0.6],
            ],
            n,
          ),
          this.lat(
            'hBlack',
            [
              [ro, 0.001, 0.5],
              [ri, 0.001, 0.5],
            ],
            n,
          ),
          this.lat(
            'hRace',
            [
              [ri, 0.001, 0.6],
              [ri, 0.0055],
              [ri - 8e-4, 0.0063],
              [0, 0.0063],
            ],
            n,
          ),
          this.lv > 1 && br > 0.0012)
        ) {
          const g = this.g('hAlu'),
            m = Math.min(16, Math.floor((TAU * rc) / (br * 2.5)));
          for (let i = 0; i < m; i++) {
            const t = (i / m) * TAU;
            G.sphere(g, br * 0.95, this.q(6, 6, 12), this.q(4, 4, 8), [Math.cos(t) * rc, 0.0025, Math.sin(t) * rc]);
          }
        } else
          this.lat(
            'hAluD',
            [
              [ro, 0.0025, 0.7],
              [rc, 0.0035, 0.8],
              [ri, 0.0025, 0.7],
            ],
            n,
            { crease: 1 },
          );
        nut &&
          (hex(this.g('hTi'), pin * 1.15, 0.0063, 0.013, this.q(2, 3, 6)),
          thread(this.g('hThread'), pin * 0.7, 0.013, 0.018, this.q(10, 14, 28), 0.002));
      }
      harness(m, path, r) {
        const p = m === 'hCableW' ? 0.03 : TABLE.harness[0],
          { pts, L } = resample(path, p / this.q(2, 3, 12)),
          N = pts.length - 1,
          F = G.pathFrames(pts),
          g = this.g(m),
          nw = this.q(4, 6, 12),
          wr = r * (nw > 8 ? 0.21 : nw > 5 ? 0.38 : 0.48),
          off = r - wr,
          pinch = (s) => Math.exp(-Math.abs((((s / p) % 1) - 0.5) * p) / 0.008),
          at = (i, a, d) => G.madd(G.madd(pts[i], F.N[i], Math.cos(a) * d), F.B[i], Math.sin(a) * d),
          o0 = g.uvOff,
          v0 = g.nv;
        g.uvOff = [0, 0];
        for (let w = 0; w < nw; w++) {
          const q = pts.map((_, i) => {
            const s = (L * i) / N;
            return at(i, (w / nw) * TAU + s * 4, off * (1 - 0.22 * pinch(s)));
          });
          G.tube(g, q, wr, this.q(5, 5, 12));
        }
        (nw > 5 &&
          G.tube(g, [pts[0], ...pts.filter((_, i) => i % 4 === 0 && i), pts[N]], off - wr * 0.5, this.q(6, 6, 12)),
          (g.uvOff = o0));
        const tie = this.g(m === 'hCableW' ? 'hCableW' : 'hGreyL'),
          t0 = tie.nv;
        for (let s = p / 2; s < L - 0.005; s += p) {
          const i = Math.round((s / L) * N),
            c = pts[i];
          tie.with(fr(F.T[i], c), () => {
            const R = r * 0.9,
              w = Math.min(0.0026, r * 0.35);
            (turn(
              tie,
              [
                [R * 0.85, -w],
                [R, -w * 0.7],
                [R * 0.96, 0],
                [R, w * 0.7],
                [R * 0.85, w],
              ],
              this.q(10, 14, 28),
              { crease: 1.2 },
            ),
              this.lv > 1 && G.sphere(tie, r * 0.18, this.q(6, 6, 12), this.q(3, 3, 6), [R, 0, 0]));
          });
        }
        ((g.wires ||= []).push([v0, g.nv]),
          tie !== g && /Cable/.test(this.map('hGreyL')) && (tie.wires ||= []).push([t0, tie.nv]));
      }
      build(fam) {
        for (const [k, g] of this.L) {
          if (this.kept(k)) {
            g.nv = g.ni = 0;
            continue;
          }
          if (!g.ni) continue;
          const ed = (g.ed = new Map()),
            v = g.v,
            d = (i, j) =>
              Math.hypot(v[i * VS] - v[j * VS], v[i * VS + 1] - v[j * VS + 1], v[i * VS + 2] - v[j * VS + 2]);
          for (let t = 0; t < g.ni; t += 3) {
            const a = g.i[t],
              b = g.i[t + 1],
              c = g.i[t + 2];
            v[a * VS + 13] > 0.5 &&
              v[b * VS + 13] > 0.5 &&
              v[c * VS + 13] > 0.5 &&
              Math.min(d(a, b), d(b, c), d(c, a)) < 0.007 &&
              (ed.set(a, 1), ed.set(b, 1), ed.set(c, 1));
          }
          for (const [a, b] of g.wires || []) for (let i = a; i < b; i++) ed.set(i, 2);
        }
        const m = super.build(fam),
          E = m.mesh.edges;
        for (let i = 0; i < E.length; i++) E[i] > 50 && (E[i] = 0);
        return (
          (m.parts = m.parts.map((q) => ({
            ...this.base.parts.find((p) => p.mat === q.mat),
            id: q.id,
            start: q.start,
            count: q.count,
            bounds: q.bounds,
          }))),
          { ...this.base, mesh: m.mesh, parts: m.parts, bounds: m.bounds, triangles: m.triangles }
        );
      }
    }),
  SUB = {
    hBlack: ['hDark', 'hGun'],
    hDark: ['hBlack', 'hGun'],
    hRace: ['hAlu'],
    hThread: ['hTi'],
    hKnurl: ['hAluD', 'hTi'],
    hBrass: ['hTi'],
    hGreyL: ['hAluD'],
    hTapeS: ['hAlu'],
    hRubber: ['hBlack', 'hGun'],
    hAluD: ['hTi', 'hAlu'],
  },
  kept = (name, m) => KEEP.test(m) || (m === 'hGrip' && name === 'soft-sat'),
  done = new WeakSet();
function dense(coarse, fn, hooks, errors, edge, split) {
  const Kit = globalThis.__pgHost,
    lod = globalThis.__lod;
  if (!coarse || !Kit || !(lod?.model || L2.modelHook) || done.has(coarse)) return;
  done.add(coarse);
  const F = fineClass(Kit),
    parts = coarse.parts.map((p) => p.name).filter((m) => !kept(coarse.name, m)),
    make = (lv) => () => {
      const cap2 = lv > 2 && lod?.stats?.().pool?.rigid?.capTris;
      if (cap2 && cap2 < 2e6) return null;
      const k = new F(coarse.name, lv, coarse, hooks);
      setTop(lv > 2 ? 2 : 1, edge);
      try {
        return (fn(k), k.build());
      } finally {
        setTop(1);
      }
    };
  levels(
    coarse.name,
    coarse,
    errors.map((error, i) => ({ error, build: make(i + 1), ...(i > 1 ? { top: !0 } : {}) })),
    { owner: 'paygeo', parts, ...(split ? { split } : {}) },
  );
}
export {
  band,
  cap,
  dense,
  fineClass,
  fr,
  grid,
  hex,
  knurl,
  near,
  plate,
  pocket,
  pocketBlock,
  resample,
  rrect,
  setTop,
  slotted,
  soften,
  spring,
  thread,
  turn,
  wall,
};
