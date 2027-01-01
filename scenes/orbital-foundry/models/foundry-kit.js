//
import * as C from './core.js';
const { add, sub, mul, madd, dot, cross, norm, mix, clamp, dist } = C;
export const range = (n) => [...Array(Math.max(0, n))].map((_, i) => i);

export function grid(nu, nv, f, wrap = false) {
  const G = [];
  for (let j = 0; j <= nv; j++) {
    const r = [];
    for (let i = 0; i < (wrap ? nu : nu + 1); i++) r.push(f(i / nu, j / nv, i, j));
    G.push(r);
  }
  return G;
}

//
export function wall(b, A, B, o = {}) {
  const nj = A.length,
    ni = A[0].length,
    wi = !!o.wrapI,
    ci = wi ? ni : ni - 1,
    cr = o.crease ?? 0.6;
  let s = 0;
  for (let j = 0; j < nj - 1; j++)
    for (let i = 0; i < ci; i++) {
      const k = (i + 1) % ni,
        p = A[j][i];
      s += dot(cross(sub(A[j + 1][k], p), sub(A[j + 1][i], A[j][k])), sub(p, B[j][i]));
    }
  const fl = s < 0;
  b.skin(A, { wrapI: wi, flip: fl, crease: cr, flags: o.flags, noEdge: o.noEdge });
  const sk = () => b.skin(B, { wrapI: wi, flip: !fl, crease: o.crease2 ?? cr, noEdge: true, merge: !o.inner });
  if (o.inner) b.use(o.inner[0], o.inner[1] || {}, sk);
  else sk();
  const strips = [];
  const rim = (idx, deep) => {
    const r0 = idx.map(([j, i]) => A[j][i % ni]),
      r1 = idx.map(([j, i]) => B[j][i % ni]);
    const out = idx.map(([j, i, q]) =>
      norm(sub(mix(A[j][i % ni], B[j][i % ni], 0.5), mix(A[q[0]][q[1] % ni], B[q[0]][q[1] % ni], 0.5))),
    );
    const G = [[0, 0], ...(deep || []), [1, 0]].map(([u, h]) => r0.map((p, k) => madd(mix(p, r1[k], u), out[k], h)));
    strips.push(G);
  };
  //
  const I = range(ci + 1),
    J = range(nj),
    Ir = I.slice().reverse(),
    Jr = J.slice().reverse();
  if (o.cap0 !== false)
    rim(
      Ir.map((i) => [0, i, [1, i]]),
      o.prof0,
    );
  rim(
    I.map((i) => [nj - 1, i, [nj - 2, i]]),
    o.prof,
  );
  if (!wi) {
    rim(J.map((j) => [j, 0, [j, 1]]));
    rim(Jr.map((j) => [j, ni - 1, [j, ni - 2]]));
  }
  const emit = () => strips.forEach((g, i) => b.skin(g, { flip: fl, crease: cr, merge: !o.rim || i > 0 }));
  if (o.rim) b.use(o.rim[0], o.rim[1] || {}, emit);
  else emit();
}

export class Line {
  constructor(P, n = 16) {
    if (P instanceof Line) return P;
    this.P = P.length > 2 ? C.spline(P, n) : P;
    const Q = this.P;
    this.L = [0];
    for (let i = 1; i < Q.length; i++) this.L.push(this.L[i - 1] + dist(Q[i], Q[i - 1]));
    this.len = this.L[this.L.length - 1];
  }
  at(s) {
    const Q = this.P,
      L = this.L,
      n = L.length - 1;
    if (n === 1) return mix(Q[0], Q[1], s / this.len);
    s = clamp(s, 0, this.len);
    let lo = 0,
      hi = n;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (L[m] <= s) lo = m;
      else hi = m;
    }
    return mix(Q[lo], Q[hi], (s - L[lo]) / (L[hi] - L[lo] || 1));
  }
  d(s) {
    const e = Math.max(0.3, this.len * 0.012);
    return norm(sub(this.at(s + e), this.at(s - e)));
  }
}

//
export class Body {
  constructor(line, up, sec) {
    this.line = new Line(line);
    this.up = up;
    this.sec = sec;
    this.len = this.line.len;
  }
  F(s) {
    const p = this.line.at(s),
      d = this.line.d(s),
      y = C.perp(d, typeof this.up === 'function' ? this.up(s, p) : this.up),
      x = cross(y, d);
    const v = (a, c, e = 0) => [
      x[0] * a + y[0] * c + d[0] * e,
      x[1] * a + y[1] * c + d[1] * e,
      x[2] * a + y[2] * c + d[2] * e,
    ];
    return { p, d, x, y, v, w: (a, c, e = 0) => add(p, v(a, c, e)) };
  }
  S(s) {
    return this.sec(s, s / this.len);
  }
  ring(s, grow = 0, sec) {
    const f = this.F(s);
    let S = sec ? sec(s, s / this.len) : this.S(s);
    if (grow) S = growf(S, grow);
    return S.map(([a, c]) => f.w(a, c));
  }
  rings(s0, s1, st, grow = 0, sec) {
    const S = Array.isArray(st) ? st : range(st + 1).map((i) => mix(s0, s1, i / st));
    return S.map((s) => this.ring(s, grow, sec));
  }
  //
  on(s, e, u = 0.5, off = 0) {
    const f = this.F(s),
      S = this.S(s),
      n = S.length,
      A = S[((e % n) + n) % n],
      B = S[(((e + 1) % n) + n) % n],
      q = mix(A, B, u);
    const dx = B[0] - A[0],
      dy = B[1] - A[1],
      l = Math.hypot(dx, dy) || 1,
      sg = C.area2(S) < 0 ? -1 : 1,
      nx = (dy / l) * sg,
      ny = (-dx / l) * sg;
    return { p: f.w(q[0] + nx * off, q[1] + ny * off), n: f.v(nx, ny), d: f.d, len: l, f };
  }
}
export function growf(S, g) {
  return C.offset2(S, g);
}

export function solid(b, B, n = 20, s0 = 0, s1 = B.len, o = {}) {
  return b.loft(B.rings(s0, s1, Array.isArray(n) ? n : b.seg(n, 4)), { crease: 0.5, ...o });
}

//
export function band(b, B, s0, s1, g, bev = 0.3, mid = 0) {
  bev = Math.min(bev, (s1 - s0) * 0.3, g);
  const R = [];
  if (b.lod < 2) R.push(B.ring(s0, g - bev));
  const q = b.lod < 2 ? bev : 0;
  for (let i = 0; i <= mid + 1; i++) R.push(B.ring(mix(s0 + q, s1 - q, i / (mid + 1)), g));
  if (b.lod < 2) R.push(B.ring(s1, g - bev));
  return b.loft(R, { crease: 0.5 });
}

//
export function plate(b, B, e, s0, s1, u0, u1, t, n = 4, bev = 0.25) {
  const L = B.on((s0 + s1) / 2, e).len,
    du = Math.min(bev / L, (u1 - u0) / 4);
  const R = [];
  const sec = (s, k) => {
    const h = k ? 0 : bev;
    return [
      B.on(s, e, u0, -0.2).p,
      B.on(s, e, u1, -0.2).p,
      B.on(s, e, u1, t - bev).p,
      B.on(s, e, u1 - du, t - h).p,
      B.on(s, e, u0 + du, t - h).p,
      B.on(s, e, u0, t - bev).p,
    ];
  };
  if (b.lod > 0) {
    for (let i = 0; i <= Math.max(1, n >> 1); i++) {
      const s = mix(s0, s1, i / Math.max(1, n >> 1));
      R.push([B.on(s, e, u0, -0.2).p, B.on(s, e, u1, -0.2).p, B.on(s, e, u1, t).p, B.on(s, e, u0, t).p]);
    }
  } else {
    R.push(sec(s0, 0));
    for (let i = 0; i <= n; i++) R.push(sec(mix(s0 + bev, s1 - bev, i / n), 1));
    R.push(sec(s1, 0));
  }
  return b.loft(R, { crease: 0.5, flags: 0 });
}

//
export function oct(w, h, c = Math.min(w, h) * 0.22, cb = c, ox = 0, oy = 0) {
  const a = w / 2,
    d = h / 2;
  c = clamp(c, 0.01, Math.min(a, d) * 0.95);
  cb = clamp(cb, 0.01, Math.min(a, d) * 0.95);
  const P = [
    [a, -d + cb],
    [a, d - c],
    [a - c, d],
    [-a + c, d],
    [-a, d - c],
    [-a, -d + cb],
    [-a + cb, -d],
    [a - cb, -d],
  ];
  return ox || oy ? P.map(([x, y]) => [x + ox, y + oy]) : P;
}

//
export function run(b, Kf, o = {}) {
  const k = C.keys(Kf, o.mode || 'linear');
  const B = new Body(
    [
      [0, 0, 0],
      [1, 0, 0],
    ],
    o.up || [0, 1, 0],
    o.sec ? (s) => o.sec(s, k(s)) : (s) => oct(...k(s)),
  );
  B.k = k;
  B.x0 = Kf[0][0];
  B.x1 = Kf[Kf.length - 1][0];
  if (!o.skip)
    b.loft(B.rings(0, 0, o.n ? range(o.n + 1).map((i) => mix(B.x0, B.x1, i / o.n)) : Kf.map((q) => q[0])), {
      crease: o.crease ?? 0.5,
    });
  return B;
}

//
export function about(b, o, x, yHint, fn) {
  const X = norm(x),
    Y = C.perp(X, yHint),
    Z = cross(X, Y);
  const m = [...b.D(X), ...b.D(Y), ...b.D(Z), ...b.W(o)],
    d = b.def;
  b.push();
  b.m = m;
  fn(b);
  b.def = d;
  b.pop();
  return b;
}
//
export function poly(P, sub = 1, ease = 0, en = 2) {
  const Q = ease ? C.fillet(P, ease, en, true) : P;
  if (sub <= 1) return Q;
  const o = [];
  for (let i = 0; i < Q.length; i++) {
    const a = Q[i],
      c = Q[(i + 1) % Q.length],
      n = ease && i % (en + 1) !== en ? 1 : sub;
    for (let k = 0; k < n; k++) o.push(mix(a, c, k / n));
  }
  return o;
}
//
export function bar(b, a, c, w, h = w, up = [0, 1, 0]) {
  const d = sub(c, a),
    L = Math.hypot(...d);
  if (L < 1e-6) return;
  const t = mul(d, 1 / L),
    y = C.perp(t, up),
    x = cross(y, t);
  const S = [
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
    [-w / 2, -h / 2],
  ].map(([p, q]) => add(mul(x, p), mul(y, q)));
  const r0 = S.map((s) => add(a, s)),
    r1 = S.map((s) => add(c, s));
  b._part(0, [L, w]);
  const face = (A, B, Cc, D, u, v) => {
    const n = norm(cross(sub(B, A), sub(D, A)));
    const i = b._v(A, n, 0, 0, 0.02);
    b._v(B, n, u, 0, 0.02);
    b._v(Cc, n, u, v, 0.02);
    b._v(D, n, 0, v, 0.02);
    b._t(i, i + 1, i + 2);
    b._t(i, i + 2, i + 3);
  };
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    face(r0[i], r0[j], r1[j], r1[i], i % 2 ? w : h, L);
  }
  face(r0[0], r0[3], r0[2], r0[1], w, h);
  face(r1[0], r1[1], r1[2], r1[3], h, w);
}

//
export function ibeam(b, a, c, w, h, up = [0, 1, 0], t = Math.max(0.08, h * 0.1)) {
  if (b.lod > 1 || h < 0.85 || (b.lod === 1 && h < 1.3) || h < 0.5) return bar(b, a, c, w, h, up);
  const A = w / 2,
    H = h / 2,
    k = t * 0.4;
  const P = [
    [A, -H],
    [A, -H + t],
    [k, -H + t],
    [k, H - t],
    [A, H - t],
    [A, H],
    [-A, H],
    [-A, H - t],
    [-k, H - t],
    [-k, -H + t],
    [-A, -H + t],
    [-A, -H],
  ];
  const d = sub(c, a),
    L = Math.hypot(...d);
  if (L < 1e-6) return;
  const z = mul(d, 1 / L),
    y = C.perp(z, up),
    x = cross(y, z);
  b.loft(
    [a, c].map((o) => P.map(([p, q]) => add(o, add(mul(x, p), mul(y, q))))),
    { crease: 0.4, flags: 0 },
  );
}

//
export function plateGirder(b, a, c, w, h, up = [0, 1, 0], pitch = 3) {
  const d = sub(c, a),
    L = Math.hypot(...d),
    z = mul(d, 1 / L),
    y = C.perp(z, up),
    x = cross(y, z);
  const P = (s, i, j) => add(add(madd(a, z, s), mul(x, i)), mul(y, j));
  if (b.lod > 1) return bar(b, a, c, w, h, up);
  const t = Math.max(0.12, h * 0.08);
  for (const s of [-1, 1]) bar(b, P(0, 0, s * (h / 2 - t / 2)), P(L, 0, s * (h / 2 - t / 2)), w, t, y);
  const core = Math.max(0.2, w * 0.3);
  bar(b, P(0, 0, 0), P(L, 0, 0), core, h - t * 1.5, y);
  const n = Math.max(1, Math.round(L / (pitch * (b.lod ? 2 : 1))));
  for (let i = 0; i <= n; i++) {
    const s = mix(0.1, L - 0.1, i / n);
    bar(b, P(s, 0, -h / 2 + t), P(s, 0, h / 2 - t), w * 0.9, 0.14, z);
  }
  if (!b.lod && h > 1.5) bar(b, P(0, 0, h * 0.15), P(L, 0, h * 0.15), w * 0.65, 0.12, y);
}

//
export function hoopY(b, ri, ro, y0, y1, n = 48, bv) {
  const e = bv ?? Math.min(ro - ri, y1 - y0) * 0.2;
  if (b.lod > 1)
    return b.lathe(
      [
        [ri, y0],
        [ro, y0],
        [ro, y1],
        [ri, y1],
        [ri, y0],
      ],
      { n, crease: 0.5 },
    );
  return b.lathe(
    [
      [ri, y0],
      [ro - e, y0],
      [ro, y0 + e],
      [ro, y1 - e],
      [ro - e, y1],
      [ri, y1],
      [ri, y0],
    ],
    { n, crease: 0.5 },
  );
}
export function drum(b, r, y0, y1, n = 32, bv) {
  const e = b.lod > 1 ? 0 : (bv ?? Math.min(r, y1 - y0) * 0.12);
  return b.lathe(
    e
      ? [
          [0, y0],
          [r - e, y0],
          [r, y0 + e],
          [r, y1 - e],
          [r - e, y1],
          [0, y1],
        ]
      : [
          [0, y0],
          [r, y0],
          [r, y1],
          [0, y1],
        ],
    { n, crease: 0.5 },
  );
}
//
export function vesselY(b, r, y0, y1, n = 40, head = r * 0.6, k = 6) {
  k = b.seg(k, 2);
  const P = [];
  for (let i = 0; i <= k; i++) {
    const a = ((i / k) * Math.PI) / 2;
    P.push([r * Math.sin(a), y0 + head - head * Math.cos(a)]);
  }
  for (let i = k; i >= 0; i--) {
    const a = ((i / k) * Math.PI) / 2;
    P.push([r * Math.sin(a), y1 - head + head * Math.cos(a)]);
  }
  return b.lathe(P, { n, crease: 1.2 });
}
export function tube(b, pts, r, n = 12, f = r * 2.5) {
  const Q = pts.length < 3 ? pts : C.fillet(pts, f, b.lod === 0 ? 5 : b.lod === 1 ? 3 : 1);
  return b.sweep(Q, C.circle(r, Math.max(4, Math.round(n * [1, 0.66, 0.5][b.lod]))), { crease: 1.3 });
}
//
export function panel(b, F, u0, u1, v0, v1, h, nu = 2, nv = 1, back = -0.1) {
  if (b.lod) {
    nu = Math.max(1, nu >> 1);
    nv = 1;
    nu = Math.max(nu, 1);
  }
  const A = grid(nu, nv, (s, t) => F(mix(u0, u1, s), mix(v0, v1, t), h)),
    B = grid(nu, nv, (s, t) => F(mix(u0, u1, s), mix(v0, v1, t), back));
  wall(b, A, B, { crease: 0.6 });
}
//
//
export function spar(b, a, c, w0, h0, w1 = w0, h1 = h0, up = [0, 1, 0], ribs = 5) {
  const d = sub(c, a),
    L = Math.hypot(...d),
    z = mul(d, 1 / L),
    y = C.perp(z, up),
    x = cross(y, z);
  const at = (t, p, q) => add(madd(a, z, t * L), add(mul(x, p), mul(y, q)));
  const R = (t) => {
    const w = mix(w0, w1, t),
      h = mix(h0, h1, t);
    const S =
      b.lod > 1
        ? [
            [w / 2, -h / 2],
            [w / 2, h / 2],
            [-w / 2, h / 2],
            [-w / 2, -h / 2],
          ]
        : oct(w, h, Math.min(w, h) * 0.1);
    return S.map(([p, q]) => at(t, p, q));
  };
  //
  if (ribs && L > 16 && Math.min(w0, h0) >= 2.2 && b.lod < 2) {
    for (const s of [-1, 1]) {
      const f = (t, k) => {
        const h = mix(h0, h1, t),
          w = mix(w0, w1, t) * 0.42,
          e = h * 0.26,
          m = (s * (h - e)) / 2;
        return [
          [w, -e / 2],
          [w, e / 2],
          [-w, e / 2],
          [-w, -e / 2],
        ].map(([p, q]) => at(t, p, m + q * k));
      };
      b.loft([f(0, 1), f(1, 1)], { crease: 0.5 });
    }
    const n = Math.max(3, Math.round(L / (b.lod ? 9 : 5.5))),
      m = (t) => mix(h0, h1, t) * 0.37;
    for (let i = 0; i < n; i++) {
      const t0 = i / n,
        t1 = (i + 1) / n,
        s = i % 2 ? 1 : -1;
      bar(b, at(t0, 0, s * m(t0)), at(t1, 0, -s * m(t1)), mix(w0, w1, t0) * 0.3, 0.45, y);
      if (i < 3 || i > n - 3) bar(b, at(t0, 0, -m(t0)), at(t0, 0, m(t0)), mix(w0, w1, t0) * 0.5, 0.35, z);
    }
    return;
  }
  if (b.lod === 2 || !ribs) return b.loft([R(0), R(1)], { crease: 0.5 });
  const k = 0.86;
  const G = (t) => {
    const A = (mix(w0, w1, t) * k) / 2,
      H = (mix(h0, h1, t) * k) / 2,
      e = Math.min(0.28, H * 0.24),
      q = A * 0.55;
    return [
      [A, -H],
      [A, -H + e],
      [q, -H + e],
      [q, H - e],
      [A, H - e],
      [A, H],
      [-A, H],
      [-A, H - e],
      [-q, H - e],
      [-q, -H + e],
      [-A, -H + e],
      [-A, -H],
    ].map(([p, r]) => at(t, p, r));
  };
  b.loft([G(0), G(1)], { crease: 0.4, flags: 0 });
  const st = Math.max(0.7, ribs * 0.3),
    ts = b.lod ? [0.4] : [0.35, 0.35 + st, 0.35 + 2.3 * st, L - 0.4];
  if (L > 9 && !b.lod) ts.push(L * 0.55, L - 0.4 - st);
  for (const s of ts)
    if (s < L - 0.2) {
      const t = s / L,
        H = mix(h0, h1, t) * k * 0.47;
      bar(b, at(t, 0, -H), at(t, 0, H), mix(w0, w1, t) * k * 0.93, 0.12, z);
    }
}
//
export function ribbed(b, r, y0, y1, k, g, n = 32, head = 0) {
  const P = [
    [0, y0],
    [head ? r * 0.6 : r, y0],
  ];
  if (head) P.push([r, y0 + head]);
  const a = y0 + head + 0.3,
    c = y1 - head - 0.3;
  const keep = k <= 2 ? k : Math.min(4, Math.ceil(k / 2.5)),
    S = [0.04, 0.3, 0.62, 0.94];
  const gg = Math.min(g, 0.12 + r * 0.05),
    w = clamp(0.18 + r * 0.08, 0.2, Math.max(0.2, (c - a) / 8));
  if (b.lod < 2)
    for (let i = 0; i < keep; i++) {
      const y = mix(a, c - w, keep > 2 ? S[Math.round((i * 3) / (keep - 1))] : keep > 1 ? 0.15 + 0.7 * i : 0.5);
      P.push([r, y], [r + gg, y + 0.03], [r + gg, y + w - 0.03], [r, y + w]);
    }
  if (head) P.push([r, y1 - head], [r * 0.6, y1]);
  else P.push([r, y1]);
  P.push([0, y1]);
  return b.lathe(P, { n, crease: 0.6 });
}

//
export function wob(x, y, z = 0) {
  return (
    0.5 * Math.sin(x * 1.7 + 1.3 * Math.sin(y * 1.1 + z) + z * 0.6) +
    0.3 * Math.sin(y * 2.9 - x * 2.3 + 2.1 + z) +
    0.2 * Math.sin(x * 6.1 + y * 5.3 + z * 3.7)
  );
}

//
export function gear(b, ri, r, depth, teeth, z0, z1, a0 = 0, a1 = C.TAU) {
  const full = a1 - a0 > C.TAU - 1e-4,
    n = b.lod ? Math.ceil(teeth / 2) : teeth,
    O = [],
    I = [];
  const cnt = full ? n : n + 1;
  for (let i = 0; i < cnt; i++) {
    const pts =
      b.lod > 1
        ? [[0, 0]]
        : [
            [0, 0],
            [0.22, 1],
            [0.55, 1],
            [0.77, 0],
          ];
    for (const [f, h] of i === n ? [[0, 0]] : pts) {
      const a = mix(a0, a1, (i + f) / n),
        rr = r + depth * h + (b.lod > 1 ? depth / 2 : 0),
        c = Math.cos(a),
        s = Math.sin(a);
      O.push([rr * c, rr * s]);
      I.push([ri * c, ri * s]);
    }
  }
  if (full) return b.hoop(O, I, z0, z1, { crease: b.lod > 1 ? 1 : 0.5 });
  b.extrude(
    b.lod > 1
      ? [...O, I[I.length - 1], I[I.length >> 1], I[0]]
      : [...O, ...I.filter((_, i) => i % 8 === 0 || i === I.length - 1).reverse()],
    z0,
    z1,
  );
}

//
export function mergeParts(m, cell = 48) {
  const { mesh: M, parts } = m,
    groups = new Map();
  const v0 = [],
    v1 = [];
  for (let i = 0; i < M.partIds.length; i++) {
    const p = M.partIds[i];
    if (v0[p] === undefined) v0[p] = i;
    v1[p] = i + 1;
  }
  const out = [];
  for (const p of parts) {
    if (v0[p.id] === undefined) continue;
    const big = dist(p.bounds.min, p.bounds.max) > cell,
      c = mix(p.bounds.min, p.bounds.max, 0.5)
        .map((v) => Math.floor(v / cell))
        .join(',');
    const key =
      p.role === 'melt' || /^(melt|capture)/.test(p.name)
        ? p.id
        : [p.group, p.name, p.finishId, p.role, p.flags, p.tint, p.emit, p.age, p.contact, big ? 'big' : c].join('|');
    let g = groups.get(key);
    if (!g)
      (groups.set(
        key,
        (g = {
          p: {
            ...p,
            id: out.length,
            bounds: { min: p.bounds.min.slice(), max: p.bounds.max.slice() },
            mass: 0,
            count: 0,
          },
          list: [],
        }),
      ),
        out.push(g));
    g.list.push(p);
    g.p.mass += p.mass;
    for (let k = 0; k < 3; k++) {
      g.p.bounds.min[k] = Math.min(g.p.bounds.min[k], p.bounds.min[k]);
      g.p.bounds.max[k] = Math.max(g.p.bounds.max[k], p.bounds.max[k]);
    }
  }
  const N = {};
  for (const k in M) N[k] = new M[k].constructor(M[k].length);
  const W = { positions: 3, normals: 3, uvs: 2, edges: 1, ao: 1 };
  let vo = 0,
    io = 0;
  for (const g of out) {
    g.p.start = io;
    for (const p of g.list) {
      const a = v0[p.id],
        e = v1[p.id];
      for (const k in W) N[k].set(M[k].subarray(a * W[k], e * W[k]), vo * W[k]);
      N.partIds.fill(g.p.id, vo, vo + e - a);
      for (let i = p.start; i < p.start + p.count; i++) N.indices[io++] = M.indices[i] - a + vo;
      vo += e - a;
    }
    g.p.count = io - g.p.start;
  }
  m.mesh = N;
  m.parts = out.map((g) => g.p);
  return m;
}

//
//
export function mast(b, a, c, w, ch, kind) {
  const d = sub(c, a),
    L = dist(a, c),
    z = mul(d, 1 / L),
    y = C.perp(z, [1, 0, 0]),
    x = cross(y, z);
  const K = [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ],
    tap = (t) => (mix(0.75, 1.15, t) * w) / 2;
  const P = (t, k) => add(add(madd(a, z, L * t), mul(x, K[k & 3][0] * tap(t))), mul(y, K[k & 3][1] * tap(t)));
  let t = 0,
    st = 3 / L;
  const T = [0];
  while (t + st * 1.4 < 1) {
    t += st;
    T.push(t);
    st = Math.min(st * 1.15, 7 / L);
  }
  T.push(1);
  const root = 0.18;
  spar(b, madd(a, z, L * (1 - root)), c, w * 1.05, w * 1.05, w * 1.3, w * 1.3, y, 3);
  for (let k = 0; k < 4; k++) bar(b, P(0, k), P(1 - root + 0.02, k), ch, ch, y);
  if (kind === 2)
    for (const k of [1, 3])
      bar(b, mix(P(0, k), P(0, k + 1), 0.5), mix(P(1 - root, k), P(1 - root, k + 1), 0.5), w * 0.9, 0.4, x);
  if (b.lod > 1) return;
  for (let i = 0; i < T.length - 1; i++) {
    const t0 = T[i],
      t1 = Math.min(T[i + 1], 1 - root);
    if (t0 >= t1) break;
    for (let k = 0; k < 4; k++) {
      if (kind === 2 && k % 2 === 1) continue;
      bar(b, P(t0, k), P(t0, k + 1), ch * 0.5, ch * 0.5, z);
      if (kind === 1 || t0 > 0.5) bar(b, P(t0, k), P(t1, k + 1), ch * 0.45, ch * 0.45, z);
      else {
        bar(b, P(t0, k), P(t1, k + 1), ch * 0.4, ch * 0.4, z);
        if (!b.lod) bar(b, P(t0, k + 1), P(t1, k), ch * 0.35, ch * 0.35, z);
      }
    }
  }
}
