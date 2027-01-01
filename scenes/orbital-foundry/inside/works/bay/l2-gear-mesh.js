import {
  TAU,
  PI,
  add,
  sub,
  mul,
  dot,
  cross,
  len,
  dist,
  norm,
  lerp3,
  clamp,
  X,
  Y,
  perp,
  frameZ,
  frames,
  ccw,
  triangulate,
} from './geo.js';
const S = { L: 2, seed: 0.5, n: 0, k: 1 },
  hi = () => S.L > 1,
  top = () => S.L > 2,
  rich = () => S.L > 2 && S.k > 0.6,
  lv3 = (a, b, c) => (S.L > 2 ? c : S.L > 1 ? b : a),
  up = (n, f = 2.5) => (S.L > 2 ? Math.max(n, Math.round(n * (1 + (f - 1) * S.k))) : n),
  sd = () => ((S.n = (S.n + 0.618034) % 1), (S.seed + S.n) % 1),
  pick = (a, b) => (S.L > 1 ? b : a),
  seg = (r, k = 1) => {
    const n =
      S.L > 2
        ? clamp(Math.round(((TAU * r) / (0.0016 / S.k)) * k), 16, S.k > 0.6 ? 720 : 160)
        : S.L > 1
          ? clamp(Math.round((10 + r * 480) * k), 8, 72)
          : clamp(Math.round((6 + r * 240) * k), 6, 36);
    return n + (n & 1);
  };
function use(g, mat, ew = 0, eh = 0, seed) {
  return (g.use(mat, ew, eh, seed ?? sd()), g);
}
function oq(g, a, b, c, d) {
  const f = g.f,
    A = a * 16,
    B = b * 16,
    C = c * 16,
    D = d * 16,
    ux = f[C] - f[A],
    uy = f[C + 1] - f[A + 1],
    uz = f[C + 2] - f[A + 2],
    vx = f[D] - f[B],
    vy = f[D + 1] - f[B + 1],
    vz = f[D + 2] - f[B + 2],
    nx = uy * vz - uz * vy,
    ny = uz * vx - ux * vz,
    nz = ux * vy - uy * vx,
    s = nx * (f[A + 3] + f[C + 3]) + ny * (f[A + 4] + f[C + 4]) + nz * (f[A + 5] + f[C + 5]),
    fl = g.flip;
  ((g.flip = !1), s < 0 ? g.quad(a, d, c, b) : g.quad(a, b, c, d), (g.flip = fl));
}
function ot(g, a, b, c) {
  const f = g.f,
    A = a * 16,
    B = b * 16,
    C = c * 16,
    ux = f[B] - f[A],
    uy = f[B + 1] - f[A + 1],
    uz = f[B + 2] - f[A + 2],
    vx = f[C] - f[A],
    vy = f[C + 1] - f[A + 1],
    vz = f[C + 2] - f[A + 2],
    s = (uy * vz - uz * vy) * f[A + 3] + (uz * vx - ux * vz) * f[A + 4] + (ux * vy - uy * vx) * f[A + 5],
    fl = g.flip;
  ((g.flip = !1), s < 0 ? g.tri(a, c, b) : g.tri(a, b, c), (g.flip = fl));
}
function quadP(g, a, b, c, d, n, t, uv) {
  t ||= norm(sub(b, a));
  const o = g.nv,
    bb = cross(n, t);
  ([a, b, c, d].forEach((p, i) => {
    const q = uv ? uv[i] : [dot(p, t), dot(p, bb)];
    g.v(p[0], p[1], p[2], n[0], n[1], n[2], q[0], q[1], t[0], t[1], t[2]);
  }),
    oq(g, o, o + 1, o + 2, o + 3));
}
function round(P, r, n = 3, closed = !1, minA = 0.5) {
  S.L > 2 && ((n = up(Math.max(n, 2), 3)), (minA = Math.min(minA, 0.5)));
  const k = P.length,
    out = [];
  for (let i = 0; i < k; i++) {
    const p = P[i];
    if (!closed && (i === 0 || i === k - 1)) {
      out.push(p);
      continue;
    }
    const a = P[(i + k - 1) % k],
      b = P[(i + 1) % k],
      l1 = Math.hypot(p[0] - a[0], p[1] - a[1]),
      l2 = Math.hypot(b[0] - p[0], b[1] - p[1]);
    if (l1 < 1e-7 || l2 < 1e-7) {
      out.push(p);
      continue;
    }
    const d1 = [(p[0] - a[0]) / l1, (p[1] - a[1]) / l1],
      d2 = [(b[0] - p[0]) / l2, (b[1] - p[1]) / l2],
      ang = Math.acos(clamp(d1[0] * d2[0] + d1[1] * d2[1], -1, 1));
    if (ang < minA || ang > 2.8) {
      out.push(p);
      continue;
    }
    const rr2 = p[3] ?? r,
      d = Math.min(rr2 * Math.tan(ang / 2), l1 * 0.45, l2 * 0.45);
    for (let j = 0; j <= n; j++) {
      const t = j / n,
        s = 1 - t,
        q = [0, 1].map((c) => s * s * (p[c] - d1[c] * d) + 2 * s * t * p[c] + t * t * (p[c] + d2[c] * d));
      (p[2] !== void 0 && (q[2] = p[2]), out.push(q));
    }
  }
  return out;
}
function rev(g, mat, prof, n, o = {}) {
  const x0 = o.x || 0,
    y0 = o.y || 0,
    z0 = o.z || 0,
    a0 = o.a0 ?? 0,
    a1 = o.a1 ?? TAU,
    cr = Math.cos(o.crease ?? 0.7);
  let rmax = 0;
  for (const p of prof) p[0] > rmax && (rmax = p[0]);
  n = S.L > 2 && !o.exact ? Math.max(n || 0, seg(rmax)) : n || seg(rmax);
  const circ = rmax * (a1 - a0),
    N = [],
    L = [0];
  for (let i = 0; i < prof.length - 1; i++) {
    const dr = prof[i + 1][0] - prof[i][0],
      dz = prof[i + 1][1] - prof[i][1],
      l = Math.hypot(dr, dz);
    (N.push(l < 1e-8 ? null : [dz / l, -dr / l]), L.push(L[i] + l));
  }
  const tot = L[L.length - 1],
    ew = o.noEdge ? 0 : (o.ew ?? circ),
    eh = o.noEdge ? 0 : (o.eh ?? tot),
    kv = o.eh && tot ? o.eh / tot : 1;
  use(g, mat, ew, eh, o.seed);
  const C = [];
  for (let s = 0; s <= n; s++) {
    const a = a0 + ((a1 - a0) * s) / n;
    C.push([Math.cos(a), Math.sin(a), a]);
  }
  const ring = (i, nn) => {
    const [r, z, ao] = prof[i],
      b = g.nv;
    g.ao = ao ?? o.ao ?? 1;
    for (let s = 0; s <= n; s++) {
      const [c, sn, a] = C[s];
      let rr2 = r,
        nx = nn[0] * c,
        ny = nn[0] * sn;
      if (o.mod) {
        const m = o.mod(a, i);
        rr2 = r + m;
        const e = (0.5 * (a1 - a0)) / n,
          dm = (o.mod(a + e, i) - o.mod(a - e, i)) / (2 * e) / Math.max(r, 1e-4);
        ((nx = nn[0] * (c + sn * dm)), (ny = nn[0] * (sn - c * dm)));
      }
      g.v(x0 + rr2 * c, y0 + rr2 * sn, z0 + z, nx, ny, nn[1], (circ * s) / n, L[i] * kv, -sn, c, 0);
    }
    return b;
  };
  let prev = -1;
  for (let i = 0; i < N.length; i++) {
    const A = N[i];
    if (!A) {
      prev = -1;
      continue;
    }
    const B = N[i + 1],
      P = N[i - 1],
      sm0 = P && P[0] * A[0] + P[1] * A[1] > cr,
      sm1 = B && B[0] * A[0] + B[1] * A[1] > cr,
      avg = (u, v) => {
        const x = u[0] + v[0],
          y = u[1] + v[1],
          l = Math.hypot(x, y) || 1;
        return [x / l, y / l];
      },
      r0 = sm0 && prev >= 0 ? prev : ring(i, sm0 ? avg(A, P) : A),
      r1 = ring(i + 1, sm1 ? avg(A, B) : A),
      p0 = prof[i][0] < 1e-7,
      p1 = prof[i + 1][0] < 1e-7;
    for (let s = 0; s < n; s++)
      p0
        ? g.tri(r0 + s, r1 + s + 1, r1 + s)
        : p1
          ? g.tri(r0 + s, r0 + s + 1, r1 + s)
          : g.quad(r0 + s, r0 + s + 1, r1 + s + 1, r1 + s);
    prev = sm1 ? r1 : -1;
  }
  g.ao = 1;
}
function post(g, mat, r, z0, z1, x = 0, y = 0, o = {}) {
  const c = o.c ?? Math.min(r * 0.18, (z1 - z0) * 0.3, 0.004),
    r1 = o.r1 ?? r,
    P = o.bot
      ? [
          [0, z0],
          [r - c, z0],
          [r, z0 + c],
        ]
      : [[r, z0]];
  (P.push([r1, z1 - c], [r1 - c, z1], [0, z1]), rev(g, mat, hi() ? round(P, c, 2) : P, o.n || seg(r), { ...o, x, y }));
}
function rod(g, mat, a, b, r, o = {}) {
  const d = sub(b, a),
    l = len(d);
  l < 1e-6 ||
    g.at(frameZ(d, perp(norm(d)), a), () => {
      const c = o.c ?? Math.min(r * 0.2, l * 0.25, 0.003),
        r1 = o.r1 ?? r,
        P =
          o.caps === !1
            ? [
                [r, 0],
                [r1, l],
              ]
            : [
                [0, 0],
                [r - c, 0],
                [r, c],
                [r1, l - c],
                [r1 - c, l],
                [0, l],
              ];
      rev(g, mat, top() ? round(P, c, 2) : P, o.n || seg(r), o);
    });
}
function hex(g, mat, r, z0, z1, x = 0, y = 0, rot = 0, o = {}) {
  const n = o.n || 6,
    per = lv3(1, 3, up(3, 3.3)),
    N = n * per,
    h = z1 - z0,
    c = Math.min(r * 0.16, h * 0.3),
    ap = r * Math.cos(PI / n),
    R = (a) => {
      const w = TAU / n,
        t = ((((a - rot) % w) + w) % w) - w / 2;
      return ap / Math.cos(t);
    };
  use(g, mat, r * 2, r * 2, o.seed);
  const bot = o.bot,
    zb = bot ? z0 + c : z0,
    zt = z1 - c;
  for (let f = 0; f < n; f++) {
    const am = rot + ((f + 0.5) / n) * TAU,
      nx = Math.cos(am),
      ny = Math.sin(am),
      b = g.nv;
    for (let k = 0; k <= per; k++) {
      const a = rot + ((f + k / per) / n) * TAU,
        rr2 = R(a),
        e = Math.abs(k / per - 0.5) * 2,
        drop = c * (0.25 + 0.75 * e * e),
        px = x + Math.cos(a) * rr2,
        py = y + Math.sin(a) * rr2,
        u = (k / per) * r;
      (g.v(px, py, bot ? z0 + drop : z0, nx, ny, 0, u, 0, -ny, nx, 0),
        g.v(px, py, z1 - drop, nx, ny, 0, u, h, -ny, nx, 0));
    }
    for (let k = 0; k < per; k++) oq(g, b + k * 2, b + k * 2 + 2, b + k * 2 + 3, b + k * 2 + 1);
  }
  const cap2 = (zz, s) => {
    const b = g.nv,
      ri = ap * 0.97;
    for (let k = 0; k <= N; k++) {
      const a = rot + (k / N) * TAU,
        rr2 = R(a),
        e = Math.abs((k % per) / per - 0.5) * 2,
        drop = c * (0.25 + 0.75 * e * e),
        ca = Math.cos(a),
        sa = Math.sin(a);
      (g.v(
        x + ca * rr2,
        y + sa * rr2,
        zz - s * drop,
        ca * 0.85,
        sa * 0.85,
        s * 0.5,
        ca * rr2 + r,
        sa * rr2 + r,
        1,
        0,
        0,
      ),
        g.v(x + ca * ri, y + sa * ri, zz, ca * 0.5, sa * 0.5, s * 0.85, ca * ri + r, sa * ri + r, 1, 0, 0));
    }
    for (let k = 0; k < N; k++) oq(g, b + k * 2, b + k * 2 + 2, b + k * 2 + 3, b + k * 2 + 1);
    if (o.cap === !1) return;
    const c0 = g.v(x, y, zz, 0, 0, s, r, r, 1, 0, 0);
    for (let k = 0; k < N; k++) {
      const a = rot + (k / N) * TAU;
      g.v(x + Math.cos(a) * ri, y + Math.sin(a) * ri, zz, 0, 0, s, Math.cos(a) * ri + r, Math.sin(a) * ri + r, 1, 0, 0);
    }
    for (let k = 0; k < N; k++) ot(g, c0, c0 + 1 + k, c0 + 1 + ((k + 1) % N));
  };
  (cap2(z1, 1), bot && cap2(z0, -1));
}
function knurl(g, mat, r, z0, z1, n, depth, x = 0, y = 0, o = {}) {
  top() && !o.flute && (n = Math.round(n * (1 + 0.8 * S.k)));
  const per = rich() ? (o.flute ? 14 : 6) : hi() ? (o.flute ? 4 : 3) : 2,
    N = n * per,
    h = z1 - z0,
    c = Math.min(depth * 1.2, h * 0.2),
    circ = TAU * r;
  use(g, mat, circ, h, o.seed);
  const shape = (t) =>
      o.flute
        ? -Math.pow(Math.max(0, Math.sin(t * PI)), 1.5)
        : per === 6
          ? -Math.min(1, 1.3 * (1 - Math.abs(2 * t - 1)))
          : per === 2
            ? -(t > 0.25 && t < 0.75 ? 1 : 0)
            : t < 0.2
              ? 0
              : -1,
    rows = rich()
      ? [
          [z0, -c, 0.3],
          [z0 + c * 0.5, -c * 0.4, 0.7],
          [z0 + c, 0, 1],
          [z1 - c, 0, 1],
          [z1 - c * 0.5, -c * 0.4, 0.7],
          [z1, -c, 0.3],
        ]
      : hi()
        ? [
            [z0, -c, 0.3],
            [z0 + c, 0, 1],
            [z1 - c, 0, 1],
            [z1, -c, 0.3],
          ]
        : [
            [z0, 0, 1],
            [z1, 0, 1],
          ],
    W = rows.length,
    b = g.nv;
  for (let s = 0; s <= N; s++) {
    const t = (s % per) / per,
      a = (s / N) * TAU,
      ca = Math.cos(a),
      sa = Math.sin(a),
      m = shape(t) * depth,
      e = 1 / per,
      dm = ((shape(((s + 1) % per) / per) - shape(((s + per - 1) % per) / per)) * depth) / (((2 * e * TAU) / n) * r);
    for (let k = 0; k < W; k++) {
      const [z, off, w] = rows[k],
        rr2 = r + off + m * w,
        nz = w < 1 ? (k ? 0.8 : -0.8) : 0;
      ((g.ao = 1 + shape(t) * 0.3 * w),
        g.v(x + ca * rr2, y + sa * rr2, z, ca + sa * dm * w, sa - ca * dm * w, nz, (circ * s) / N, z - z0, -sa, ca, 0));
    }
  }
  g.ao = 1;
  for (let s = 0; s < N; s++)
    for (let k = 0; k < W - 1; k++) {
      const q = b + s * W + k;
      g.quad(q, q + W, q + W + 1, q + 1);
    }
}
function rr(w, h, r, n = pick(1, 3), cx = 0, cy = 0) {
  ((r = Math.max(1e-5, Math.min(r, w / 2, h / 2))),
    S.L > 2 && (n = clamp(Math.round((r / 8e-4) * S.k), Math.max(n, 3), 24)));
  const x = w / 2 - r,
    y = h / 2 - r,
    o = [];
  for (let c = 0; c < 4; c++) {
    const sx = c === 0 || c === 3 ? 1 : -1,
      sy = c < 2 ? 1 : -1;
    for (let i = 0; i <= n; i++) {
      const a = ((c + i / n) * PI) / 2,
        ca = Math.cos(a),
        sa = Math.sin(a);
      o.push([cx + sx * x + ca * r, cy + sy * y + sa * r, ca, sa]);
    }
  }
  return o;
}
function outline(P, crease = 0.75) {
  P = ccw(P);
  const k = P.length,
    E = P.map((p, i) => {
      const q = P[(i + 1) % k],
        l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
    }),
    o = [];
  for (let i = 0; i < k; i++) {
    const a = E[(i + k - 1) % k],
      b = E[i],
      d = a[0] * b[0] + a[1] * b[1];
    let mx = a[0] + b[0],
      my = a[1] + b[1];
    const l = Math.hypot(mx, my) || 1;
    ((mx /= l), (my /= l));
    const s = 1 / Math.max(0.4, mx * b[0] + my * b[1]);
    d > crease
      ? o.push([P[i][0], P[i][1], mx, my, mx * s, my * s])
      : (o.push([P[i][0], P[i][1], a[0], a[1], mx * s, my * s, 1]),
        o.push([P[i][0], P[i][1], b[0], b[1], mx * s, my * s]));
  }
  return o;
}
function loft(g, mat, O, prof, o = {}) {
  const k = O.length,
    N = [],
    L = [0],
    U = [0];
  for (let i = 0; i < prof.length - 1; i++) {
    const di = prof[i + 1][0] - prof[i][0],
      dz = prof[i + 1][1] - prof[i][1],
      l = Math.hypot(di, dz);
    (N.push(l < 1e-8 ? null : [dz / l, di / l]), L.push(L[i] + l));
  }
  for (let i = 0; i < k; i++) {
    const a = O[i],
      b = O[(i + 1) % k];
    U.push(U[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const tot = L[L.length - 1],
    cr = Math.cos(o.crease ?? 0.7),
    seed = o.seed ?? sd(),
    avg = (u, v) => {
      const x = u[0] + v[0],
        y = u[1] + v[1],
        l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    };
  let prev = -1,
    mode = -1;
  for (let i = 0; i < N.length; i++) {
    const A = N[i];
    if (!A) {
      prev = -1;
      continue;
    }
    const B = N[i + 1],
      P = N[i - 1],
      sm0 = P && P[0] * A[0] + P[1] * A[1] > cr,
      sm1 = B && B[0] * A[0] + B[1] * A[1] > cr,
      md =
        o.bev && Math.abs(A[0]) > 0.25 && Math.abs(A[1]) > 0.25 && prof[i][3] !== 0
          ? 2
          : o.uv && Math.abs(A[1]) > 0.5
            ? 1
            : 0;
    md !== mode &&
      ((prev = -1),
      (mode = md),
      md === 2
        ? (use(g, mat, 1, 1, seed), (g.aux = 1))
        : md === 1
          ? use(g, mat, o.ew || 0, o.eh || 0, seed)
          : use(g, mat, o.noEdge ? 0 : U[k], o.noEdge ? 0 : tot, seed));
    const ring = (j, nn) => {
        const [e, z, ao] = prof[j],
          b = g.nv;
        g.ao = ao ?? 1;
        for (let s = 0; s <= k; s++) {
          const q = O[s % k],
            px = q[0] - (q[4] ?? q[2]) * e,
            py = q[1] - (q[5] ?? q[3]) * e;
          if (md === 1) {
            const uv = o.uv(px, py),
              t = o.t || X;
            g.v(px, py, z, q[2] * nn[0], q[3] * nn[0], nn[1], uv[0], uv[1], t[0], t[1], t[2]);
          } else
            md === 2
              ? g.v(px, py, z, q[2] * nn[0], q[3] * nn[0], nn[1], 0, 0.5, -q[3], q[2], 0)
              : g.v(px, py, z, q[2] * nn[0], q[3] * nn[0], nn[1], U[s], L[j], -q[3], q[2], 0);
        }
        return b;
      },
      r0 = sm0 && prev >= 0 ? prev : ring(i, sm0 ? avg(A, P) : A),
      r1 = ring(i + 1, sm1 ? avg(A, B) : A);
    for (let s = 0; s < k; s++) U[s + 1] - U[s] > 1e-8 && g.quad(r0 + s, r0 + s + 1, r1 + s + 1, r1 + s);
    prev = sm1 ? r1 : -1;
  }
  ((g.ao = 1), (g.aux = 0));
}
function cap(g, mat, O, e, z, o = {}) {
  const P = O.filter((q) => !q[6]).map((q) => [q[0] - (q[4] ?? q[2]) * e, q[1] - (q[5] ?? q[3]) * e]);
  let u0 = 1e9,
    v0 = 1e9,
    u1 = -1e9,
    v1 = -1e9;
  for (const [u, v] of P)
    ((u0 = Math.min(u0, u)), (v0 = Math.min(v0, v)), (u1 = Math.max(u1, u)), (v1 = Math.max(v1, v)));
  const uv = o.uv || ((x, y) => [x - u0, y - v0]),
    t = o.t || X,
    s = o.down ? -1 : 1;
  (use(g, mat, o.uv ? o.ew : u1 - u0, o.uv ? o.eh : v1 - v0, o.seed), (g.ao = o.ao ?? 1), o.aux && (g.aux = o.aux));
  const b = g.nv;
  for (const [x, y] of P) {
    const q = uv(x, y);
    g.v(x, y, z, 0, 0, s, q[0], q[1], t[0], t[1], t[2]);
  }
  const tr = o.convex ? null : triangulate(P),
    T3 = (a, c, d) => (s > 0 ? g.tri(b + a, b + c, b + d) : g.tri(b + a, b + d, b + c));
  if (tr) for (let i = 0; i < tr.length; i += 3) T3(tr[i], tr[i + 1], tr[i + 2]);
  else for (let i = 1; i < P.length - 1; i++) T3(0, i, i + 1);
  ((g.ao = 1), (g.aux = 0));
}
function faceUV(w, h, cx = 0, cy = 0) {
  return w >= h
    ? {
        ew: w,
        eh: h,
        t: X,
        uv: (x, y) => [x - cx + w / 2, y - cy + h / 2],
        at: (u, v) => [cx - w / 2 + u, cy - h / 2 + v],
      }
    : {
        ew: h,
        eh: w,
        t: Y,
        uv: (x, y) => [y - cy + h / 2, cx + w / 2 - x],
        at: (u, v) => [cx + w / 2 - v, cy - h / 2 + u],
      };
}
const edge = (e0, z1, c, n = pick(1, 2), ao) => {
  S.L > 2 && (n = clamp(Math.round((c / 5e-4) * S.k), 4, 14));
  const o = [];
  for (let i = 0; i <= n; i++) {
    const a = ((i / n) * PI) / 2;
    o.push([e0 + c - c * Math.cos(a), z1 - c + c * Math.sin(a), ao]);
  }
  return o;
};
function slab(g, mat, w, h, d, x, y, z0, o = {}) {
  const mn = Math.min(w, h),
    c = Math.min(o.c ?? Math.min(0.004, mn * 0.15, d * 0.4), mn * 0.45, d * 0.9),
    r = Math.max(o.r ?? Math.min(mn * 0.2, c * 1.5 + 0.001), c),
    O = rr(w, h, r, o.n ?? (r < 0.004 ? pick(1, 2) : pick(2, 3)), x, y),
    seed = o.seed ?? sd(),
    F = faceUV(w - 2 * c, h - 2 * c, x, y),
    prof = [[0, z0, o.ao0 ?? 0.85], ...(c > 0 ? edge(0, z0 + d, c, o.k) : [[0, z0 + d]])];
  (loft(g, mat, O, prof, { seed, bev: o.bev ?? !0 }),
    cap(g, mat, O, c, z0 + d, { ...F, seed, convex: !0, ao: o.ao }),
    o.bot && cap(g, mat, O, 0, z0, { ...F, seed, convex: !0, down: !0 }));
}
function extrude(g, mat, P, z0, z1, o = {}) {
  const c = Math.min(o.c ?? 0.002, (z1 - z0) * 0.45),
    seed = o.seed ?? sd(),
    Q = o.r ? round(ccw(P), o.r, o.n ?? pick(2, 4), !0) : ccw(P),
    O = outline(Q),
    prof = o.both
      ? [[c, z0], [0, z0 + c], ...edge(0, z1, c)]
      : [[0, z0, o.ao0], ...(c > 0 ? edge(0, z1, c) : [[0, z1]])];
  loft(g, mat, O, prof, { seed, bev: o.bev ?? !0 });
  let u0 = 1e9,
    v0 = 1e9,
    u1 = -1e9,
    v1 = -1e9;
  for (const [u, v] of Q)
    ((u0 = Math.min(u0, u + c)), (v0 = Math.min(v0, v + c)), (u1 = Math.max(u1, u - c)), (v1 = Math.max(v1, v - c)));
  const F = o.F || { ew: u1 - u0, eh: v1 - v0, t: X, uv: (x, y) => [x - u0, y - v0] };
  (cap(g, mat, O, c, z1, { ...F, seed, convex: o.convex }),
    o.bot !== !1 && cap(g, mat, O, o.both ? c : 0, z0, { ...F, seed, down: !0, convex: o.convex }));
}
function frame(g, mat, w, h, x, y, z, t, d, o = {}) {
  const c = Math.min(o.c ?? Math.min(t, d) * 0.35, t * 0.45, d * 0.9),
    ri = o.ri ?? Math.min(0.002, t * 0.3),
    seed = o.seed ?? sd(),
    O = rr(w + 2 * t, h + 2 * t, ri + t, o.n ?? pick(1, 3), x, y),
    ci = Math.min(o.ci ?? c, t * 0.6),
    inner = [],
    n = lv3(1, 2, up(2, 4));
  for (let i = 0; i <= n; i++) {
    const a = ((i / n) * PI) / 2;
    inner.push([t - ci + ci * Math.sin(a), z + d - ci + ci * Math.cos(a), i === n ? 0.9 : 1]);
  }
  const prof = o.prof || [[0, z, 0.8], ...edge(0, z + d, c), ...inner, [t, z + (o.floor || 0), 0.7]];
  loft(g, mat, O, prof, { seed, bev: o.bev ?? !0 });
}
function rbox(g, mat, sx, sy, sz, cx, cy, cz, c0, c, seed, o = {}) {
  const h = [sx / 2, sy / 2, sz / 2],
    C = [cx, cy, cz],
    k = top() ? up(4, 2.5) : (o.k ?? pick(2, 4));
  for (let a = 0; a < 3; a++)
    for (const s of [-1, 1]) {
      let i = (a + 1) % 3,
        j = (a + 2) % 3;
      h[j] > h[i] && ([i, j] = [j, i]);
      const n = [0, 0, 0],
        du = [0, 0, 0];
      ((n[a] = s), (du[i] = 1));
      const dv = cross(n, du),
        w = 2 * (h[i] - c0),
        hh = 2 * (h[j] - c0),
        e = c - c0,
        org = [0, 1, 2].map((q) => C[q] + n[q] * h[q] - (du[q] * w) / 2 - (dv[q] * hh) / 2);
      if (o.skip && o.skip(a, s, { org, du, dv, w, hh, e, n })) continue;
      use(g, mat, w, hh, seed);
      const P = (u, v) =>
        g.v(
          org[0] + du[0] * u + dv[0] * v,
          org[1] + du[1] * u + dv[1] * v,
          org[2] + du[2] * u + dv[2] * v,
          n[0],
          n[1],
          n[2],
          u,
          v,
          du[0],
          du[1],
          du[2],
        );
      g.quad(P(e, e), P(w - e, e), P(w - e, hh - e), P(e, hh - e));
    }
  if (c <= 0) return;
  (use(g, mat, 1, 1, seed), (g.aux = o.aux ?? 1));
  const V = (p, n, t) => g.v(C[0] + p[0], C[1] + p[1], C[2] + p[2], n[0], n[1], n[2], 0, 0.5, t[0], t[1], t[2]);
  for (let a = 0; a < 3; a++) {
    const i = (a + 1) % 3,
      j = (a + 2) % 3;
    for (const si of [-1, 1])
      for (const sj of [-1, 1]) {
        if (o.skipEdge && o.skipEdge(a, i, si, j, sj)) continue;
        const t = [0, 0, 0];
        t[a] = 1;
        const b = g.nv;
        for (let m = 0; m <= k; m++) {
          const an = ((m / k) * PI) / 2,
            n = [0, 0, 0];
          ((n[i] = si * Math.cos(an)), (n[j] = sj * Math.sin(an)));
          for (const e of [-1, 1]) {
            const p = [0, 0, 0];
            ((p[a] = e * (h[a] - c)),
              (p[i] = si * (h[i] - c) + n[i] * c),
              (p[j] = sj * (h[j] - c) + n[j] * c),
              V(p, n, t));
          }
        }
        for (let m = 0; m < k; m++) oq(g, b + m * 2, b + m * 2 + 1, b + m * 2 + 3, b + m * 2 + 2);
      }
  }
  const kc = Math.max(1, k >> 1);
  for (const s1 of [-1, 1])
    for (const s2 of [-1, 1])
      for (const s3 of [-1, 1]) {
        if (o.skipCorner && o.skipCorner(s1, s2, s3)) continue;
        const b = g.nv,
          t = perp(norm([s1, s2, s3]));
        for (let u = 0; u <= kc; u++)
          for (let v = 0; v <= kc; v++) {
            const th = ((u / kc) * PI) / 2,
              ph = ((v / kc) * PI) / 2,
              n = [s1 * Math.cos(th) * Math.cos(ph), s2 * Math.cos(th) * Math.sin(ph), s3 * Math.sin(th)];
            V([s1 * (h[0] - c) + n[0] * c, s2 * (h[1] - c) + n[1] * c, s3 * (h[2] - c) + n[2] * c], n, t);
          }
        for (let u = 0; u < kc; u++)
          for (let v = 0; v < kc; v++) {
            const q = b + u * (kc + 1) + v;
            oq(g, q, q + 1, q + kc + 2, q + kc + 1);
          }
      }
  g.aux = 0;
}
function sheet(g, mat, x0, y0, x1, y1, z, F, holes = [], seed, aux = 0) {
  (use(g, mat, F.ew, F.eh, seed), (g.aux = aux));
  const xs = [x0, x1],
    ys = [y0, y1];
  for (const q of holes)
    (xs.push(clamp(q[0], x0, x1), clamp(q[2], x0, x1)), ys.push(clamp(q[1], y0, y1), clamp(q[3], y0, y1)));
  if ((xs.sort((a, b) => a - b), ys.sort((a, b) => a - b), !(x1 > x0 && y1 > y0))) {
    g.aux = 0;
    return;
  }
  const V = (x, y) => {
    const q = F.uv(x, y);
    return g.v(x, y, z, 0, 0, 1, q[0], q[1], F.t[0], F.t[1], F.t[2]);
  };
  for (let j = 0; j < ys.length - 1; j++) {
    const ya = ys[j],
      yb = ys[j + 1];
    if (yb - ya < 1e-6) continue;
    let st = null;
    const flush = (e) => {
      st !== null && (g.quad(V(st, ya), V(e, ya), V(e, yb), V(st, yb)), (st = null));
    };
    for (let i = 0; i < xs.length - 1; i++) {
      const xa = xs[i],
        xb = xs[i + 1];
      if (xb - xa < 1e-6) continue;
      const mx = (xa + xb) / 2,
        my = (ya + yb) / 2;
      holes.some((q) => mx > q[0] && mx < q[2] && my > q[1] && my < q[3]) ? flush(xa) : st === null && (st = xa);
    }
    flush(x1);
  }
  g.aux = 0;
}
function lengths(P) {
  const L = [0];
  for (let i = 1; i < P.length; i++) L.push(L[i - 1] + dist(P[i], P[i - 1]));
  return L;
}
function resample(P, step, max = 4e3) {
  const L = lengths(P),
    tot = L[L.length - 1],
    n = clamp(Math.ceil(tot / step), 1, max),
    out = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const s = (tot * i) / n;
    for (; j < P.length - 2 && L[j + 1] < s;) j++;
    out.push(lerp3(P[j], P[j + 1], clamp((s - L[j]) / (L[j + 1] - L[j] || 1))));
  }
  return out;
}
function smooth(P, k = 3) {
  const n = P.length;
  if (n < 3 || k < 2) return P;
  const o = [P[0]],
    D = [],
    Ls = [];
  for (let i = 0; i < n - 1; i++) {
    const d = sub(P[i + 1], P[i]),
      l = len(d);
    (Ls.push(l), D.push(mul(d, 1 / (l || 1))));
  }
  const tan = (i) =>
    i <= 0 ? D[0] : i >= n - 1 ? D[n - 2] : dot(D[i - 1], D[i]) < 0.5 ? null : norm(add(D[i - 1], D[i]));
  for (let i = 0; i < n - 1; i++) {
    const l = Ls[i],
      a = tan(i) || D[i],
      b = tan(i + 1) || D[i],
      bend = 1 - Math.min(dot(a, D[i]), dot(b, D[i])),
      nb = Math.min(Ls[i - 1] ?? l, Ls[i + 1] ?? l);
    if (bend > 2e-4 && l < nb * 3) {
      const m = clamp(Math.ceil(Math.sqrt(bend) * (S.L > 2 ? 40 : 12)), 2, S.L > 2 ? k * 3 : k);
      for (let j = 1; j < m; j++) {
        const t = j / m,
          t2 = t * t,
          t3 = t2 * t,
          h0 = 2 * t3 - 3 * t2 + 1,
          h1 = (t3 - 2 * t2 + t) * l,
          h2 = -2 * t3 + 3 * t2,
          h3 = (t3 - t2) * l;
        o.push([0, 1, 2].map((c) => h0 * P[i][c] + h1 * a[c] + h2 * P[i + 1][c] + h3 * b[c]));
      }
    }
    o.push(P[i + 1]);
  }
  return o;
}
function tube(g, mat, P, r, sides, o = {}) {
  const n = P.length;
  if (n < 2) return;
  S.L > 2 &&
    !o.exact &&
    (sides = Math.max(
      sides,
      clamp(Math.round((TAU * (o.r0 ?? (typeof r == 'function' ? r(0, 0, 0) : r))) / (0.0014 / S.k)), 10, 96),
    ));
  const F = o.F || frames(P, o.up),
    L = F.L[n - 1],
    R = typeof r == 'function' ? r : () => r,
    circ = TAU * (o.r0 ?? R(0, 0, 0));
  use(g, mat, o.noEdge ? 0 : (o.ew ?? L), o.noEdge ? 0 : circ, o.seed);
  const C = [];
  for (let s = 0; s <= sides; s++) C.push([Math.cos((s / sides) * TAU), Math.sin((s / sides) * TAU)]);
  const b = g.nv,
    W = sides + 1,
    u0 = o.u0 || 0,
    ks = o.ks || 1,
    ku = o.ku || 1,
    RR = typeof r == 'function' ? P.map((_, i) => R(L ? F.L[i] / L : 0, F.L[i], i)) : null;
  for (let i = 0; i < n; i++) {
    const p = P[i],
      t = F.t[i],
      nn = F.n[i],
      bb = F.b[i],
      rad = RR ? RR[i] : r;
    let sl = 0;
    if (RR) {
      const i0 = Math.max(0, i - 1),
        i1 = Math.min(n - 1, i + 1);
      sl = (RR[i1] - RR[i0]) / (F.L[i1] - F.L[i0] || 1);
    }
    for (let s = 0; s <= sides; s++) {
      const ca = C[s][0],
        sa = C[s][1],
        x = nn[0] * ca * ku + bb[0] * sa * ks,
        y = nn[1] * ca * ku + bb[1] * sa * ks,
        z = nn[2] * ca * ku + bb[2] * sa * ks;
      o.ao && (g.ao = o.ao(i, x, y, z));
      const mx = (nn[0] * ca) / ku + (bb[0] * sa) / ks - t[0] * sl,
        my = (nn[1] * ca) / ku + (bb[1] * sa) / ks - t[1] * sl,
        mz = (nn[2] * ca) / ku + (bb[2] * sa) / ks - t[2] * sl;
      g.v(
        p[0] + x * rad,
        p[1] + y * rad,
        p[2] + z * rad,
        mx,
        my,
        mz,
        u0 + F.L[i],
        (circ * s) / sides,
        t[0],
        t[1],
        t[2],
      );
    }
  }
  g.ao = 1;
  for (let i = 0; i < n - 1; i++)
    for (let s = 0; s < sides; s++) {
      const q = b + i * W + s;
      g.quad(q, q + 1, q + W + 1, q + W);
    }
  if (o.caps)
    for (const e of [0, n - 1]) {
      const p = P[e],
        t = mul(F.t[e], e ? 1 : -1),
        nn = F.n[e],
        bb = F.b[e],
        rad = RR ? RR[e] : r,
        c0 = g.v(p[0], p[1], p[2], t[0], t[1], t[2], L / 2, circ / 2, nn[0], nn[1], nn[2]);
      for (let s = 0; s <= sides; s++) {
        const ca = C[s][0] * ku,
          sa = C[s][1] * ks;
        g.v(
          p[0] + (nn[0] * ca + bb[0] * sa) * rad,
          p[1] + (nn[1] * ca + bb[1] * sa) * rad,
          p[2] + (nn[2] * ca + bb[2] * sa) * rad,
          t[0],
          t[1],
          t[2],
          L / 2 + ca * rad,
          circ / 2 + sa * rad,
          nn[0],
          nn[1],
          nn[2],
        );
      }
      for (let s = 0; s < sides; s++) e ? g.tri(c0, c0 + 1 + s, c0 + 2 + s) : g.tri(c0, c0 + 2 + s, c0 + 1 + s);
    }
  return F;
}
function sweep(g, mat, P, sec, o = {}) {
  const F = o.F || frames(P, o.up, o.fixed),
    n = P.length,
    L = F.L[n - 1],
    seed = o.seed ?? sd();
  sec = ccw(sec);
  const k = sec.length,
    cr = Math.cos(o.crease ?? 0.6),
    E = sec.map((p, i) => {
      const q = sec[(i + 1) % k],
        l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return l < 1e-8 ? null : [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, l];
    }),
    avg = (u, v) => {
      const x = u[0] + v[0],
        y = u[1] + v[1],
        l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    };
  let prev = -1;
  const col = (j, nn, v) => {
    const c = sec[j],
      b = g.nv;
    g.ao = c[2] ?? 1;
    for (let i = 0; i < n; i++) {
      const p = P[i],
        s = F.b[i],
        u = F.n[i],
        t = F.t[i],
        sc = o.scale ? o.scale(F.L[i] / L) : 1;
      g.v(
        p[0] + (s[0] * c[0] + u[0] * c[1]) * sc,
        p[1] + (s[1] * c[0] + u[1] * c[1]) * sc,
        p[2] + (s[2] * c[0] + u[2] * c[1]) * sc,
        s[0] * nn[0] + u[0] * nn[1],
        s[1] * nn[0] + u[1] * nn[1],
        s[2] * nn[0] + u[2] * nn[1],
        F.L[i],
        v,
        t[0],
        t[1],
        t[2],
      );
    }
    return b;
  };
  use(g, mat, L, o.eh ?? 0.02, seed);
  let acc = 0;
  for (let e = 0; e < k; e++) {
    const A = E[e];
    if (!A) {
      prev = -1;
      continue;
    }
    const B = E[(e + 1) % k],
      Q = E[(e + k - 1) % k],
      s0 = Q && Q[0] * A[0] + Q[1] * A[1] > cr,
      s1 = B && B[0] * A[0] + B[1] * A[1] > cr;
    o.eh || ((g.eh = A[2]), (prev = -1), (acc = 0));
    const c0 = s0 && prev >= 0 ? prev : col(e, s0 ? avg(A, Q) : A, acc),
      c1 = col((e + 1) % k, s1 ? avg(A, B) : A, acc + A[2]);
    for (let i = 0; i < n - 1; i++) g.quad(c0 + i, c0 + i + 1, c1 + i + 1, c1 + i);
    ((prev = s1 ? c1 : -1), (acc += A[2]));
  }
  if (((g.ao = 1), o.caps !== !1))
    for (const e of [0, n - 1]) {
      const p = P[e],
        s = F.b[e],
        u = F.n[e],
        sc = o.scale ? o.scale(e ? 1 : 0) : 1;
      g.ngon(
        mat,
        sec.map((c) => [c[0] * sc, c[1] * sc]),
        (c) => [p[0] + s[0] * c[0] + u[0] * c[1], p[1] + s[1] * c[0] + u[1] * c[1], p[2] + s[2] * c[0] + u[2] * c[1]],
        mul(F.t[e], e ? 1 : -1),
        s,
        seed,
      );
    }
}
const rsec = (w, h, r, n = pick(2, 4), cx = 0, cy = 0) => rr(w, h, r, n, cx, cy).map((q) => [q[0], q[1]]);
function ball(g, mat, c, r, o = {}) {
  const n = top() ? seg(r) : o.n || seg(r, 0.8),
    m = Math.max(4, n >> 1),
    P = [];
  for (let i = 0; i <= m; i++) {
    const t = -PI / 2 + (i / m) * PI;
    P.push([Math.max(0, r * Math.cos(t)), r * (o.sz || 1) * Math.sin(t)]);
  }
  rev(g, mat, P, n, { x: c[0], y: c[1], z: c[2], crease: 1.5, noEdge: !0, ...o });
}
function fast(g, cap2 = 65536) {
  return (
    g.cap < cap2 &&
      ((g.cap = cap2),
      (g.buf = new ArrayBuffer(cap2 * 64)),
      (g.f = new Float32Array(g.buf)),
      (g.u = new Uint32Array(g.buf)),
      (g.idx = new Uint32Array(cap2 * 6))),
    (g.v = function (x, y, z, nx, ny, nz, u, v, tx, ty, tz) {
      this.nv >= this.cap && this.grow();
      const m = this.m,
        f = this.f,
        o = this.nv * 16;
      ((f[o] = m[0] * x + m[4] * y + m[8] * z + m[12]),
        (f[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]),
        (f[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]));
      let a = m[0] * nx + m[4] * ny + m[8] * nz,
        b = m[1] * nx + m[5] * ny + m[9] * nz,
        c = m[2] * nx + m[6] * ny + m[10] * nz,
        l = 1 / (Math.sqrt(a * a + b * b + c * c) || 1);
      return (
        (f[o + 3] = a * l),
        (f[o + 4] = b * l),
        (f[o + 5] = c * l),
        (f[o + 6] = u),
        (f[o + 7] = v),
        (f[o + 8] = this.ew),
        (f[o + 9] = this.eh),
        (a = m[0] * tx + m[4] * ty + m[8] * tz),
        (b = m[1] * tx + m[5] * ty + m[9] * tz),
        (c = m[2] * tx + m[6] * ty + m[10] * tz),
        (l = 1 / (Math.sqrt(a * a + b * b + c * c) || 1)),
        (f[o + 10] = a * l),
        (f[o + 11] = b * l),
        (f[o + 12] = c * l),
        (f[o + 13] = this.ao * this.aoK),
        (f[o + 14] = this.aux),
        (this.u[o + 15] = this.tag),
        this.nv++
      );
    }),
    (g.tri = function (a, b, c) {
      if (this.ni + 3 > this.idx.length) {
        const n = new Uint32Array(this.idx.length * 2);
        (n.set(this.idx), (this.idx = n));
      }
      const I = this.idx;
      ((I[this.ni++] = a),
        this.flip ? ((I[this.ni++] = c), (I[this.ni++] = b)) : ((I[this.ni++] = b), (I[this.ni++] = c)));
    }),
    g
  );
}
function relief2(g, mat, r, z0, z1, na, nz, fn, o = {}) {
  const x0 = o.x || 0,
    y0 = o.y || 0,
    circ = TAU * r,
    H = z1 - z0,
    W = na + 1,
    dep = o.depth || r * 0.05;
  use(g, mat, circ, H, o.seed);
  const b = g.nv,
    D = new Float32Array(W * (nz + 1));
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= na; i++) D[j * W + i] = fn(((i % na) / na) * TAU, z0 + (H * j) / nz, j / nz);
  const da = circ / na,
    dz = H / nz;
  for (let j = 0; j <= nz; j++) {
    const j0 = Math.max(0, j - 1),
      j1 = Math.min(nz, j + 1),
      z = z0 + (H * j) / nz;
    for (let i = 0; i <= na; i++) {
      const d = D[j * W + i],
        ta = (D[j * W + ((i + 1) % na)] - D[j * W + ((i + na - 1) % na)]) / (2 * da),
        tz = (D[j1 * W + i] - D[j0 * W + i]) / ((j1 - j0) * dz),
        a = (i / na) * TAU,
        c = Math.cos(a),
        s = Math.sin(a),
        rr_ = r + d;
      ((g.ao = 1 - 0.35 * clamp(-d / dep)),
        g.v(x0 + c * rr_, y0 + s * rr_, z, c + s * ta, s - c * ta, -tz, da * i, z - z0, -s, c, 0));
    }
  }
  g.ao = 1;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < na; i++) {
      const q = b + j * W + i;
      g.quad(q, q + 1, q + W + 1, q + W);
    }
}
function thread(g, mat, r, z0, z1, pitch, o = {}) {
  if (!rich()) {
    rev(
      g,
      mat,
      [
        [r, z0],
        [r, z1],
      ],
      o.n || seg(r),
      o,
    );
    return;
  }
  const dep = pitch * 0.55,
    turns = (z1 - z0) / pitch,
    na = clamp(Math.round((TAU * r) / 0.0012), 24, 160),
    nz = Math.max(4, Math.round(turns * 6));
  relief2(
    g,
    mat,
    r,
    z0,
    z1,
    na,
    nz,
    (a, z, t) => {
      const p = ((z - z0) / pitch - a / TAU) % 1,
        f = Math.abs(((p + 1) % 1) * 2 - 1),
        e = Math.min(1, Math.min(t, 1 - t) * turns * 2);
      return -dep * (1 - clamp((f - 0.15) / 0.7) * e);
    },
    { ...o, depth: dep },
  );
}
function diamond(g, mat, r, z0, z1, pitch, x = 0, y = 0, o = {}) {
  const n = Math.max(8, Math.round((TAU * r) / pitch));
  if (!rich()) return knurl(g, mat, r, z0, z1, Math.round(n * 0.7), pitch * 0.4, x, y, o);
  const p = (TAU * r) / n,
    dep = p * 0.4,
    rows = Math.max(1, Math.round((z1 - z0) / p)),
    pz = (z1 - z0) / rows,
    q = 6,
    tri = (v) => Math.abs((v - Math.floor(v)) * 2 - 1);
  relief2(
    g,
    mat,
    r,
    z0,
    z1,
    n * q,
    rows * q,
    (a, z, t) => {
      const u = (a / TAU) * n,
        v = (z - z0) / pz;
      return (
        -dep * (1 - Math.min(tri(u + v), tri(u - v)) * 1) * 1 -
        dep * 0.5 * (1 - Math.min(1, Math.min(t, 1 - t) * rows * 3))
      );
    },
    { ...o, x, y, depth: dep },
  );
}
function tube2(g, mat, P, r0, sides, fn, o = {}) {
  const n = P.length,
    F = o.F || frames(P, o.up),
    L = F.L[n - 1] || 1,
    circ = TAU * r0,
    W = sides + 1;
  use(g, mat, o.ew ?? L, circ, o.seed);
  const Rr = new Float32Array(W * n),
    C = new Float32Array(W * 2);
  for (let s = 0; s <= sides; s++)
    ((C[s * 2] = Math.cos((s / sides) * TAU)), (C[s * 2 + 1] = Math.sin((s / sides) * TAU)));
  for (let i = 0; i < n; i++)
    for (let s = 0; s < sides; s++) Rr[i * W + s] = fn(F.L[i] / L, F.L[i] + (o.u0 || 0), (s / sides) * TAU, i);
  for (let i = 0; i < n; i++) Rr[i * W + sides] = Rr[i * W];
  const b = g.nv,
    da = circ / sides,
    dep = o.depth || r0 * 0.3;
  for (let i = 0; i < n; i++) {
    const p = P[i],
      t = F.t[i],
      nn = F.n[i],
      bb = F.b[i],
      i0 = Math.max(0, i - 1),
      i1 = Math.min(n - 1, i + 1),
      dl = F.L[i1] - F.L[i0] || 1;
    for (let s = 0; s <= sides; s++) {
      const ca = C[s * 2],
        sa = C[s * 2 + 1],
        rad = Rr[i * W + s],
        ta = (Rr[i * W + ((s + 1) % sides)] - Rr[i * W + ((s + sides - 1) % sides)]) / (2 * da),
        tl = (Rr[i1 * W + s] - Rr[i0 * W + s]) / dl,
        x = nn[0] * ca + bb[0] * sa,
        y = nn[1] * ca + bb[1] * sa,
        z = nn[2] * ca + bb[2] * sa,
        ux = -nn[0] * sa + bb[0] * ca,
        uy = -nn[1] * sa + bb[1] * ca,
        uz = -nn[2] * sa + bb[2] * ca;
      ((g.ao = (1 - 0.3 * clamp((r0 - rad) / dep)) * (o.ao ? o.ao(i, x, y, z) : 1)),
        g.v(
          p[0] + x * rad,
          p[1] + y * rad,
          p[2] + z * rad,
          x - ux * ta - t[0] * tl,
          y - uy * ta - t[1] * tl,
          z - uz * ta - t[2] * tl,
          (o.u0 || 0) + F.L[i],
          da * s,
          t[0],
          t[1],
          t[2],
        ));
    }
  }
  g.ao = 1;
  for (let i = 0; i < n - 1; i++)
    for (let s = 0; s < sides; s++) {
      const q = b + i * W + s;
      g.quad(q, q + 1, q + W + 1, q + W);
    }
  return F;
}
function cordT(g, mat, P, r, o = {}) {
  if (!top()) return tube(g, mat, P, r, 6, o);
  if (!rich()) return tube(g, mat, P, r, 8, { ...o, exact: !0 });
  const lay = r * 7,
    Q = resample(P, lay / 8, 3e3);
  return tube2(
    g,
    mat,
    Q,
    r,
    12,
    (t, s, a) => r * (0.72 + 0.3 * Math.sqrt(Math.abs(Math.cos(1.5 * (a - (s / lay) * TAU))))),
    { ...o, depth: r * 0.3 },
  );
}
function braidT(g, mat, P, r, o = {}) {
  if (!top()) return tube(g, mat, P, r, 10, o);
  const k = clamp(Math.round((TAU * r) / (rich() ? 0.004 : 0.008)), 5, 16),
    q = rich() ? 4 : 3,
    pitch = (TAU * r) / k,
    Q = resample(P, pitch / q, 2500);
  return tube2(
    g,
    mat,
    Q,
    r,
    k * q,
    (t, s, a) => {
      const u = (a / TAU) * k + s / pitch,
        v = (a / TAU) * k - s / pitch,
        over = (Math.floor(u) + Math.floor(v)) & 1,
        f = over ? u - Math.floor(u) : v - Math.floor(v);
      return r * (0.93 + 0.08 * Math.sin(f * PI));
    },
    { ...o, depth: r * 0.08 },
  );
}
export {
  S,
  ball,
  braidT,
  cap,
  cordT,
  diamond,
  edge,
  extrude,
  faceUV,
  fast,
  frame,
  hex,
  hi,
  knurl,
  lengths,
  loft,
  lv3,
  oq,
  ot,
  outline,
  pick,
  post,
  quadP,
  rbox,
  relief2,
  resample,
  rev,
  rich,
  rod,
  round,
  rr,
  rsec,
  sd,
  seg,
  sheet,
  slab,
  smooth,
  sweep,
  thread,
  top,
  tube,
  tube2,
  up,
  use,
};
