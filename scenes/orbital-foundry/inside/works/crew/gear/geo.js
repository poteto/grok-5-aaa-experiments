export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const TAU = Math.PI * 2,
  D2R = Math.PI / 180;
export const spow = (x, e) => Math.sign(x) * Math.pow(Math.abs(x), e);
/*                                                                                                */
export function frame(o, z = [0, 0, 1], up = [0, 1, 0]) {
  z = norm(z);
  let x = cross(up, z);
  if (len(x) < 1e-4) x = cross(Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], z);
  x = norm(x);
  const y = cross(z, x);
  return mk(o, x, y, z);
}
export function mk(o, x, y, z) {
  const F = {
    o,
    x,
    y,
    z,
    p: (a, b, c) => [
      o[0] + x[0] * a + y[0] * b + z[0] * c,
      o[1] + x[1] * a + y[1] * b + z[1] * c,
      o[2] + x[2] * a + y[2] * b + z[2] * c,
    ],
    d: (a, b, c) => [x[0] * a + y[0] * b + z[0] * c, x[1] * a + y[1] * b + z[1] * c, x[2] * a + y[2] * b + z[2] * c],
    at: (a, b, c) => mk(F.p(a, b, c), x, y, z),
    rot(ax, ang) {
      const k = ax === 'x' ? x : ax === 'y' ? y : ax === 'z' ? z : norm(ax),
        c = Math.cos(ang),
        s = Math.sin(ang);
      const r = (v) => add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
      return mk(o, r(x), r(y), r(z));
    },
  };
  return F;
}
/*                              */
export function spline(P, n = 8, closed = false) {
  const out = [],
    m = P.length,
    g = (i) => (closed ? P[(i + m) % m] : P[clamp(i, 0, m - 1)]);
  const segs = closed ? m : m - 1;
  for (let i = 0; i < segs; i++) {
    const a = g(i - 1),
      b = g(i),
      c = g(i + 1),
      d = g(i + 2);
    for (let k = 0; k < n; k++) {
      const t = k / n,
        t2 = t * t,
        t3 = t2 * t;
      out.push(
        b.map(
          (_, j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * t +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 +
              (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3),
        ),
      );
    }
  }
  if (!closed) out.push(P[m - 1].slice());
  return out;
}
/*                                                   */
export function curve(K) {
  const n = K.length,
    sl = K.map((k, i) => {
      const a = K[Math.max(0, i - 1)],
        b = K[Math.min(n - 1, i + 1)];
      return (b[1] - a[1]) / (b[0] - a[0]);
    });
  return (x) => {
    if (x <= K[0][0]) return K[0][1];
    if (x >= K[n - 1][0]) return K[n - 1][1];
    let i = 0;
    while (x > K[i + 1][0]) i++;
    const [x0, y0] = K[i],
      [x1, y1] = K[i + 1],
      h = x1 - x0,
      t = (x - x0) / h,
      t2 = t * t,
      t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * sl[i] + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * sl[i + 1]
    );
  };
}
export class Kit {
  constructor(lod = 0) {
    this.lod = lod;
    this.q = [1, 0.6, 0.36][lod] ?? 0.36;
    this.b = new Map();
    this.w = null;
  }
  n(k, min = 4) {
    return Math.max(min, Math.round(k * this.q));
  }
  get fine() {
    return this.lod === 0;
  }
  get mid() {
    return this.lod < 2;
  }
  buf(m) {
    let b = this.b.get(m);
    if (!b) this.b.set(m, (b = { p: [], n: [], uv: [], ao: [], e: [], i: [], w: [] }));
    return b;
  }
  /* 
                                                                                                
                                                                                                         
   */
  grid(m, nu, nv, f, o = {}) {
    const B = this.buf(m),
      base = B.p.length / 3,
      W = nu + 1,
      H = nv + 1,
      P = new Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) P[j * W + i] = f(i / nu, j / nv, i, j);
    const at = (i, j) => P[j * W + i];
    const N = new Array(W * H);
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        if (o.nrm) {
          N[j * W + i] = o.nrm(i / nu, j / nv, at(i, j), i, j);
          continue;
        }
        let i0 = i - 1,
          i1 = i + 1,
          j0 = j - 1,
          j1 = j + 1;
        if (o.cu) {
          if (i0 < 0) i0 = nu - 1;
          if (i1 > nu) i1 = 1;
        } else {
          i0 = Math.max(0, i0);
          i1 = Math.min(nu, i1);
        }
        if (o.cv) {
          if (j0 < 0) j0 = nv - 1;
          if (j1 > nv) j1 = 1;
        } else {
          j0 = Math.max(0, j0);
          j1 = Math.min(nv, j1);
        }
        let du = sub(at(i1, j), at(i0, j));
        const dv = sub(at(i, j1), at(i, j0));
        if (len(du) < 1e-7) {
          const jj = j === 0 ? 1 : j === nv ? nv - 1 : j + 1;
          du = sub(at(i1, jj), at(i0, jj));
        }
        let n = cross(du, dv);
        if (len(n) < 1e-12) n = [0, 1, 0];
        N[j * W + i] = norm(n);
      }
    let flip = !!o.flip;
    if (o.out) {
      let s = 0;
      for (let k = 0; k < P.length; k += Math.max(1, (P.length / 40) | 0)) {
        const c = typeof o.out === 'function' ? o.out(P[k]) : o.out;
        s += dot(N[k], sub(P[k], c));
      }
      flip = s < 0;
      if (o.inward) flip = !flip;
    }
    let U, V;
    if (!o.uv) {
      U = new Float32Array(W * H);
      V = new Float32Array(W * H);
      for (let j = 0; j < H; j++)
        for (let i = 1; i < W; i++) U[j * W + i] = U[j * W + i - 1] + len(sub(at(i, j), at(i - 1, j)));
      for (let i = 0; i < W; i++)
        for (let j = 1; j < H; j++) V[j * W + i] = V[(j - 1) * W + i] + len(sub(at(i, j), at(i, j - 1)));
      if (o.cu) {
        let best = 0,
          bl = -1;
        for (let j = 0; j < H; j++)
          if (U[j * W + nu] > bl) {
            bl = U[j * W + nu];
            best = j;
          }
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) U[j * W + i] = U[best * W + i];
      }
    }
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const k = j * W + i,
          p = P[k];
        let n = N[k];
        if (flip && !o.nrm) n = mul(n, -1);
        B.p.push(p[0], p[1], p[2]);
        B.n.push(n[0], n[1], n[2]);
        if (o.uv) {
          const t = o.uv(i / nu, j / nv, p, i, j);
          B.uv.push(t[0], t[1]);
        } else B.uv.push(U[k], V[k]);
        B.ao.push(typeof o.ao === 'function' ? o.ao(i / nu, j / nv, p, i, j) : (o.ao ?? 1));
        B.e.push(typeof o.edge === 'function' ? o.edge(i / nu, j / nv, p, i, j) : (o.edge ?? 1));
        if (this.w) B.w.push(this.w(p));
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        if (o.skip && o.skip((i + 0.5) / nu, (j + 0.5) / nv, i, j)) continue;
        const a = base + j * W + i,
          b = a + 1,
          c = a + W,
          d = c + 1;
        if (flip) B.i.push(a, c, b, b, c, d);
        else B.i.push(a, b, c, b, d, c);
      }
    return this;
  }
  /*
   */
  lathe(m, F, prof, o = {}) {
    const seg = o.seg ?? this.n(32, 8),
      a0 = o.a0 ?? 0,
      a1 = o.a1 ?? TAU,
      full = Math.abs(a1 - a0) >= TAU - 1e-6;
    const sx = o.sx ?? 1,
      sy = o.sy ?? 1,
      cr = Math.cos((o.crease ?? 40) * D2R),
      ex = o.ex;
    const runs = [];
    let cur = [prof[0]];
    for (let k = 1; k < prof.length; k++) {
      cur.push(prof[k]);
      if (k < prof.length - 1) {
        const A = prof[k - 1],
          Bp = prof[k],
          C = prof[k + 1];
        const u = [Bp[0] - A[0], Bp[1] - A[1]],
          v = [C[0] - Bp[0], C[1] - Bp[1]],
          l = Math.hypot(...u) * Math.hypot(...v) || 1;
        if ((u[0] * v[0] + u[1] * v[1]) / l < cr || Bp[2]) {
          runs.push(cur);
          cur = [Bp];
        }
      }
    }
    runs.push(cur);
    let acc = 0;
    const rmax = Math.max(...prof.map((p) => p[0]));
    for (const R of runs) {
      const L = [acc];
      for (let k = 1; k < R.length; k++) L.push(L[k - 1] + Math.hypot(R[k][0] - R[k - 1][0], R[k][1] - R[k - 1][1]));
      acc = L[L.length - 1];
      this.grid(
        m,
        seg,
        R.length - 1,
        (u, v, i, j) => {
          const a = lerp(a0, a1, u);
          let [r, h] = R[j];
          if (o.mod) r = o.mod(a, r, h, j);
          let c = Math.cos(a),
            s = Math.sin(a);
          if (ex) {
            c = spow(c, ex);
            s = spow(s, ex);
          }
          return F.p(c * r * sx, s * r * sy, h);
        },
        {
          cu: full,
          uv: (u, v, p, i, j) => (o.swap ? [L[j], lerp(a0, a1, u) * rmax] : [lerp(a0, a1, u) * rmax, L[j]]),
          ao: o.ao,
          edge: o.edge,
          flip: o.flip,
        },
      );
    }
    return this;
  }
  /*                                              */
  cyl(m, F, r, h0, h1, o = {}) {
    const c = Math.min(o.c ?? r * 0.12, (h1 - h0) * 0.4, r * 0.4),
      r1 = o.r1 ?? r;
    const prof = [];
    if (o.cap0 !== false) prof.push([0, h0]);
    prof.push([r - c, h0], [r, h0 + c], [r1, h1 - c], [r1 - c, h1]);
    if (o.cap1 !== false) prof.push([0, h1]);
    return this.lathe(m, F, prof, o);
  }
  /*                                           */
  ring(m, F, r0, r1, h0, h1, o = {}) {
    const c = Math.min(o.c ?? (r1 - r0) * 0.25, (h1 - h0) * 0.4, (r1 - r0) * 0.4);
    return this.lathe(
      m,
      F,
      [[r0, h0], [r1 - c, h0], [r1, h0 + c], [r1, h1 - c], [r1 - c, h1], [r0, h1], ...(o.inner ? [[r0, h0]] : [])],
      o,
    );
  }
  ball(m, F, r, o = {}) {
    const k = this.n(o.k ?? 10, 4),
      prof = [];
    for (let i = 0; i <= k; i++) {
      const a = lerp(o.lo ?? -Math.PI / 2, o.hi ?? Math.PI / 2, i / k);
      prof.push([Math.max(0, Math.cos(a)) * r, Math.sin(a) * r * (o.sz ?? 1)]);
    }
    return this.lathe(m, F, prof, {
      seg: this.n(o.seg ?? 20, 6),
      crease: 80,
      ...o,
      seg: o.seg ? this.n(o.seg, 6) : this.n(20, 6),
    });
  }
  /*                                                                     */
  box(m, F, hx, hy, hz, b = 0.003, o = {}) {
    b = Math.min(b, hx * 0.95, hy * 0.95, hz * 0.95);
    const k = Math.max(hx, hy, hz) < 0.015 || this.lod > 0 ? 1 : 2;
    const H = [hx, hy, hz],
      inner = H.map((h) => h - b);
    const ax = (h, inn) => {
      const s = [];
      for (let i = 0; i <= k; i++) s.push(-inn - b * Math.tan(((1 - i / k) * Math.PI) / 4));
      for (let i = 0; i <= k; i++) s.push(inn + b * Math.tan(((i / k) * Math.PI) / 4));
      return s;
    };
    const S = H.map((h, i) => ax(h, inner[i]));
    for (let f = 0; f < 3; f++)
      for (const sg of [1, -1]) {
        const ua = (f + 1) % 3,
          va = (f + 2) % 3,
          SU = S[ua],
          SV = S[va];
        const raw = (i, j) => {
          const q = [0, 0, 0];
          q[f] = sg * H[f];
          q[ua] = SU[i];
          q[va] = SV[j];
          const c = q.map((v, a) => clamp(v, -inner[a], inner[a])),
            d = norm(sub(q, c));
          return [mad(c, d, b), d];
        };
        const taper = o.taper;
        this.grid(
          m,
          SU.length - 1,
          SV.length - 1,
          (u, v, i, j) => {
            let [p] = raw(i, j);
            if (taper) {
              const t = (p[2] / hz + 1) / 2,
                s = lerp(1, taper, t);
              p = [p[0] * s, p[1] * s, p[2]];
            }
            if (o.warp) p = o.warp(p);
            return F.p(p[0], p[1], p[2]);
          },
          {
            flip: sg < 0,
            nrm: o.warp
              ? undefined
              : (u, v, p, i, j) => {
                  const d = raw(i, j)[1];
                  return F.d(d[0], d[1], d[2]);
                },
            uv: (u, v, p, i, j) => [SU[i] + H[ua], SV[j] + H[va]],
            edge: (u, v, p, i, j) => Math.max(0, Math.min(inner[ua] - Math.abs(SU[i]), inner[va] - Math.abs(SV[j]))),
            ao: o.ao,
          },
        );
      }
    return this;
  }
  /*                                                                                                             */
  slab(m, F, hw, hh, rc, z0, z1, b = 0.002, o = {}) {
    rc = Math.min(Math.max(rc, b * 1.05), hw, hh);
    const k = this.n(o.k ?? 5, 2),
      O = [];
    const cs = [
      [hw - rc, hh - rc, 0],
      [-hw + rc, hh - rc, 1],
      [-hw + rc, -hh + rc, 2],
      [hw - rc, -hh + rc, 3],
    ];
    for (const [cx, cy, q] of cs)
      for (let i = 0; i <= k; i++) {
        const a = ((q + i / k) * Math.PI) / 2;
        O.push([cx, cy, Math.cos(a), Math.sin(a)]);
      }
    return this.prism(
      m,
      F,
      O.map(([cx, cy, c, s]) => [cx + c * rc, cy + s * rc, c, s]),
      z0,
      z1,
      b,
      o,
    );
  }
  /*                                                                 */
  prism(m, F, O, z0, z1, b = 0.002, o = {}) {
    const n = O.length;
    b = Math.min(b, (z1 - z0) * 0.45);
    const tp = o.taper ?? 1;
    let cx = 0,
      cy = 0;
    for (const q of O) {
      cx += q[0] / n;
      cy += q[1] / n;
    }
    const pt = (i, inset, z, s = 1) => {
      const q = O[i % n];
      let x = q[0] - q[2] * inset,
        y = q[1] - q[3] * inset;
      x = cx + (x - cx) * s;
      y = cy + (y - cy) * s;
      let p = [x, y, z];
      if (o.warp) p = o.warp(p);
      return F.p(p[0], p[1], p[2]);
    };
    const rows = o.back
      ? [
          [b, z0, 1],
          [0, z0 + b, 1],
          [0, z1 - b, tp],
          [b, z1, tp],
        ]
      : [
          [0, z0, 1],
          [0, z1 - b, tp],
          [b * 0.3, z1 - b * 0.3, tp],
          [b, z1, tp],
        ];
    const L = [0];
    for (let i = 1; i <= n; i++) L.push(L[i - 1] + Math.hypot(O[i % n][0] - O[i - 1][0], O[i % n][1] - O[i - 1][1]));
    this.grid(m, n, rows.length - 1, (u, v, i, j) => pt(i, ...rows[j]), {
      cu: true,
      uv: (u, v, p, i, j) => [L[i], rows[j][1]],
      edge: (u, v, p, i, j) => (j === rows.length - 1 ? 0 : 0.004),
      ao: o.ao,
    });
    const cap = (z, s, flip) =>
      this.grid(m, n, o.warp ? 4 : 1, (u, v, i) => pt(i, b, z, s * (1 - v)), {
        cu: true,
        flip,
        uv: (u, v, p, i) => {
          const q = O[i % n];
          return [lerp(q[0], cx, v), lerp(q[1], cy, v)];
        },
        edge: (u, v) => v * Math.min(0.05, 0.03),
        ao: o.ao,
      });
    cap(z1, tp, false);
    if (o.back) cap(z0, 1, true);
    return this;
  }
  /*                                                                                                            */
  sweep(m, path, sec, o = {}) {
    const closed = !!o.closed,
      n = path.length;
    if (typeof sec === 'number') {
      const k = o.k ?? this.n(10, 5),
        r = sec;
      sec = Array.from({ length: k }, (_, i) => [Math.cos((i / k) * TAU) * r, Math.sin((i / k) * TAU) * r]);
    }
    const T = [],
      X = [],
      Y = [];
    for (let i = 0; i < n; i++) {
      const a = path[closed ? (i - 1 + n) % n : Math.max(0, i - 1)],
        b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      T.push(norm(sub(b, a)));
    }
    let up = typeof o.up === 'function' ? o.up(path[0], 0) : o.up || (Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
    for (let i = 0; i < n; i++) {
      if (typeof o.up === 'function') up = o.up(path[i], i);
      let x = cross(up, T[i]);
      if (len(x) < 1e-5) x = X[i - 1] || [1, 0, 0];
      x = norm(x);
      const y = cross(T[i], x);
      X.push(x);
      Y.push(y);
      if (typeof o.up !== 'function') up = y;
    }
    const L = [0];
    const cnt = closed ? n : n - 1;
    for (let i = 1; i <= cnt; i++) L.push(L[i - 1] + len(sub(path[i % n], path[i - 1])));
    const S = [0];
    for (let i = 1; i <= sec.length; i++)
      S.push(S[i - 1] + Math.hypot(sec[i % sec.length][0] - sec[i - 1][0], sec[i % sec.length][1] - sec[i - 1][1]));
    const P = (i, j) => {
      const q = i % n,
        s = sec[j % sec.length],
        k = o.scale ? o.scale(i / cnt, q) : 1,
        kx = Array.isArray(k) ? k[0] : k,
        ky = Array.isArray(k) ? k[1] : k;
      return mad(mad(path[q], X[q], s[0] * kx), Y[q], s[1] * ky);
    };
    this.grid(m, sec.length, cnt, (u, v, j, i) => P(i, j), {
      cu: true,
      cv: closed,
      uv: (u, v, p, j, i) => (o.swap ? [L[i], S[j]] : [S[j], L[i]]),
      ao: o.ao,
      edge: o.edge,
      flip: o.flip,
    });
    if (!closed && o.caps !== false)
      for (const [i, fl] of [
        [0, true],
        [n - 1, false],
      ]) {
        this.grid(m, sec.length, 1, (u, v, j) => mix(P(i, j), path[i], v), { cu: true, flip: fl, ao: o.ao });
      }
    return this;
  }
  /*                                                            */
  strap(m, path, w, t, o = {}) {
    const a = w / 2,
      b = t / 2,
      c = Math.min(b, a) * 0.6;
    return this.sweep(
      m,
      path,
      [
        [a, -b + c],
        [a, b - c],
        [a - c, b],
        [-a + c, b],
        [-a, b - c],
        [-a, -b + c],
        [-a + c, -b],
        [a - c, -b],
      ],
      o,
    );
  }
  /*                      */
  merge(o) {
    for (const [m, b] of o.b) {
      const d = this.buf(m),
        v0 = d.p.length / 3;
      for (const f of ['p', 'n', 'uv', 'ao', 'e', 'w']) for (const v of b[f]) d[f].push(v);
      for (const i of b.i) d.i.push(i + v0);
    }
    return this;
  }
  get triangles() {
    let n = 0;
    for (const b of this.b.values()) n += b.i.length / 3;
    return n;
  }
  /*                                                                                                             */
  mesh(name, matOf) {
    let nv = 0,
      ni = 0;
    for (const b of this.b.values()) {
      nv += b.p.length / 3;
      ni += b.i.length;
    }
    const positions = new Float32Array(nv * 3),
      normals = new Float32Array(nv * 3),
      uvs = new Float32Array(nv * 2),
      ao = new Float32Array(nv),
      mask = new Float32Array(nv),
      indices = new Uint32Array(ni);
    const parts = [];
    let v0 = 0,
      i0 = 0,
      weights = null;
    const weighted = [...this.b.values()].some((b) => b.w.length);
    if (weighted) weights = { joints: [], index: new Uint8Array(nv * 4), weight: new Float32Array(nv * 4) };
    for (const [m, b] of this.b) {
      if (!b.i.length) continue;
      const c = b.p.length / 3;
      positions.set(b.p, v0 * 3);
      normals.set(b.n, v0 * 3);
      uvs.set(b.uv, v0 * 2);
      ao.set(b.ao, v0);
      mask.set(b.e, v0);
      for (let k = 0; k < b.i.length; k++) indices[i0 + k] = b.i[k] + v0;
      if (weighted)
        for (let k = 0; k < c; k++) {
          const acc = new Map();
          for (const [j, w] of b.w[k] || [['pelvis', 1]]) if (w > 1e-4) acc.set(j, (acc.get(j) || 0) + w);
          const top = [...acc].sort((x, y) => y[1] - x[1]).slice(0, 4),
            sum = top.reduce((s, x) => s + x[1], 0) || 1;
          top.forEach(([j, w], q) => {
            let id = weights.joints.indexOf(j);
            if (id < 0) id = weights.joints.push(j) - 1;
            weights.index[(v0 + k) * 4 + q] = id;
            weights.weight[(v0 + k) * 4 + q] = w / sum;
          });
        }
      parts.push({ name: `gear-${m}`, start: i0, count: b.i.length, mat: matOf(m) });
      v0 += c;
      i0 += b.i.length;
    }
    return {
      name,
      positions,
      normals,
      uvs,
      ao,
      mask,
      indices,
      parts,
      triangles: ni / 3,
      ...(weights ? { weights } : {}),
    };
  }
}
/*                                                      */
export function rrect(hw, hh, rc, k = 4) {
  const O = [];
  rc = Math.min(rc, hw, hh);
  for (const [cx, cy, q] of [
    [hw - rc, hh - rc, 0],
    [-hw + rc, hh - rc, 1],
    [-hw + rc, -hh + rc, 2],
    [hw - rc, -hh + rc, 3],
  ])
    for (let i = 0; i <= k; i++) {
      const a = ((q + i / k) * Math.PI) / 2;
      O.push([cx + Math.cos(a) * rc, cy + Math.sin(a) * rc, Math.cos(a), Math.sin(a)]);
    }
  return O;
}
/*                                           */
export function outline(P) {
  const n = P.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = P[i],
      b = P[(i + 1) % n];
    area += a[0] * b[1] - b[0] * a[1];
  }
  if (area < 0) P = P.slice().reverse();
  return P.map((p, i) => {
    const a = P[(i - 1 + n) % n],
      b = P[(i + 1) % n],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.hypot(dx, dy) || 1;
    return [p[0], p[1], dy / l, -dx / l];
  });
}
