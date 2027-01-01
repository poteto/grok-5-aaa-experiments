//
import * as C from './core.js';
export const {
  Builder,
  keys,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  norm,
  mix,
  len,
  dist,
  clamp,
  smooth,
  fillet,
  spline,
  circle,
  rrect,
  PROFILE,
  perp,
  offset2,
  TAU,
  area2,
} = C;
export const PI = Math.PI;

export function rot(v, ax, a) {
  const c = Math.cos(a),
    s = Math.sin(a);
  return add(add(mul(v, c), mul(cross(ax, v), s)), mul(ax, dot(ax, v) * (1 - c)));
}

//
export function round(P, r, n = 2) {
  const N = P.length,
    o = [];
  if (n === 0) return P;
  for (let i = 0; i < N; i++) {
    const a = P[(i + N - 1) % N],
      p = P[i],
      c = P[(i + 1) % N];
    const da = [a[0] - p[0], a[1] - p[1]],
      dc = [c[0] - p[0], c[1] - p[1]],
      la = Math.hypot(...da) || 1,
      lc = Math.hypot(...dc) || 1;
    const f = Math.max(1e-3, Math.min(typeof r === 'function' ? r(i) : r, la * 0.4, lc * 0.4));
    for (let k = 0; k <= n; k++) {
      const t = k / n,
        u = ((1 - t) ** 2 * f) / la,
        v = (t * t * f) / lc;
      o.push([p[0] + da[0] * u + dc[0] * v, p[1] + da[1] * u + dc[1] * v]);
    }
  }
  return o;
}
export const oct = (w, h, c = 0.4) => {
  const k = Math.min(w, h) * c;
  return [
    [w, -h + k],
    [w, h - k],
    [w - k, h],
    [-w + k, h],
    [-w, h - k],
    [-w, -h + k],
    [-w + k, -h],
    [w - k, -h],
  ];
};

//
export function frameXYZ(b, o, X, Y, fn) {
  X = norm(X);
  const Z = norm(cross(X, Y));
  Y = cross(Z, X);
  return b.with(() => {
    const m = b.m;
    const d = (v) => [
      m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
      m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
      m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
    ];
    b.m = [...d(X), ...d(Y), ...d(Z), ...b.W(o)];
    fn();
  });
}

export function fillet3(P, r, n) {
  if (!n) return P;
  const N = P.length,
    o = [];
  for (let i = 0; i < N; i++) {
    const a = sub(P[(i + N - 1) % N], P[i]),
      c = sub(P[(i + 1) % N], P[i]),
      la = len(a) || 1,
      lc = len(c) || 1,
      f = Math.max(1e-3, Math.min(r, la * 0.4, lc * 0.4));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      o.push(madd(madd(P[i], a, ((1 - t) ** 2 * f) / la), c, (t * t * f) / lc));
    }
  }
  return o;
}

//
export function panel(b, G, th, out, crease = 0.5, first = false) {
  let s = 0; //
  const J = G.length,
    I = G[0].length;
  const lim = first ? 1 : I - 1,
    lj = first ? Math.min(1, J - 1) : J - 1;
  for (let j = 0; j < lj; j++)
    for (let i = 0; i < lim; i++)
      s += dot(
        cross(sub(G[j + 1][i + 1], G[j][i]), sub(G[j + 1][i], G[j][i + 1])),
        typeof out === 'function' ? out(G[j][i]) : out,
      );
  return b.shell(G, th, { flip: s < 0, crease, flags: 0 });
}

/*                                                                                        */
export class Member {
  constructor(b, S) {
    this.b = b;
    this.S = S;
    this.n = S[0].s.length;
    this.sg = area2(S[S.length >> 1].s) > 0 ? 1 : -1;
    this.L = [0];
    for (let i = 1; i < S.length; i++) this.L.push(this.L[i - 1] + Math.max(1e-3, dist(S[i].p, S[i - 1].p)));
    this.len = this.L[this.L.length - 1];
    this.ts = this.L.map((l) => l / this.len);
    this.R = S.map(({ p, u, v, s }) =>
      s.map(([a, c]) => [p[0] + u[0] * a + v[0] * c, p[1] + u[1] * a + v[1] * c, p[2] + u[2] * a + v[2] * c]),
    );
    //
    this.FN = [];
    for (let i = 0; i < S.length - 1; i++) {
      const row = [];
      for (let k = 0; k < this.n; k++) {
        const k1 = (k + 1) % this.n,
          A = this.R[i][k],
          B = this.R[i][k1],
          Cc = this.R[i + 1][k1],
          D = this.R[i + 1][k];
        const a = S[i].s[k],
          c = S[i].s[k1],
          o = add(mul(S[i].u, (c[1] - a[1]) * this.sg), mul(S[i].v, -(c[0] - a[0]) * this.sg));
        let m = norm(cross(sub(Cc, A), sub(D, B)));
        if (dot(m, o) < 0) m = mul(m, -1);
        row.push(m);
      }
      this.FN.push(row);
    }
  }
  w(k) {
    return ((k % this.n) + this.n) % this.n;
  }
  seg(t) {
    t = clamp(t);
    let i = 0;
    while (i < this.ts.length - 2 && this.ts[i + 1] <= t + 1e-9) i++;
    return [i, (t - this.ts[i]) / (this.ts[i + 1] - this.ts[i])];
  }
  corner(t, k) {
    const [i, f] = this.seg(t);
    k = this.w(k);
    return mix(this.R[i][k], this.R[i + 1][k], f);
  }
  centre(t) {
    const [i, f] = this.seg(t);
    return mix(this.S[i].p, this.S[i + 1].p, f);
  }
  P(t, e) {
    const k = Math.floor(e);
    return mix(this.corner(t, k), this.corner(t, k + 1), e - k);
  }
  N(t, k) {
    return this.FN[this.seg(clamp(t, 0, 0.9999))[0]][this.w(k)];
  }
  at(t, e, d = 0) {
    const n = this.N(t, Math.floor(e));
    return { p: madd(this.P(t, e), n, d), n };
  }
  //
  vn(t, k) {
    const a = this.N(t - 1e-4, k),
      c = this.N(t + 1e-4, k);
    return norm(add(a, c));
  }
  cdir(t, k) {
    const a = this.vn(t, k - 1),
      c = this.vn(t, k),
      m = norm(add(a, c));
    return mul(m, 1 / Math.max(0.6, dot(m, a)));
  }
  span(t0, t1, step) {
    const o = [t0, ...this.ts.filter((t) => t > t0 + 0.002 && t < t1 - 0.002), t1];
    if (!step) return o;
    const r = [t0];
    for (let i = 1; i < o.length; i++) {
      const n = Math.ceil(((o[i] - o[i - 1]) * this.len) / step);
      for (let k = 1; k <= n; k++) r.push(mix(o[i - 1], o[i], k / n));
    }
    return r;
  }
  //
  tx(x) {
    const S = this.S;
    for (let i = 0; i < S.length - 1; i++)
      if (x <= S[i + 1].p[0])
        return mix(this.ts[i], this.ts[i + 1], clamp((x - S[i].p[0]) / (S[i + 1].p[0] - S[i].p[0] || 1)));
    return 1;
  }
  ring(t, off = 0) {
    return [...Array(this.n)].map((_, k) => (off ? madd(this.corner(t, k), this.cdir(t, k), off) : this.corner(t, k)));
  }
  loft(off = 0, t0 = 0, t1 = 1, o = {}) {
    const lod = this.b.lod;
    if (o.step) this.step = o.step;
    const n = o.n ?? [2, 1, 0][lod],
      r = o.r ?? 0.05,
      ts = this.span(t0, t1, o.step && o.step * [1, 2, 1e3][lod]);
    let R;
    if (o.ch && lod < 2) {
      const d = o.ch / this.len;
      R = [
        this.ring(t0, off - o.ch),
        ...this.span(t0 + d, t1 - d).map((t) => this.ring(t, off)),
        this.ring(t1, off - o.ch),
      ];
    } else R = ts.map((t) => this.ring(t, off));
    this.b.loft(
      R.map((q) => fillet3(q, r, n)),
      { crease: o.crease ?? 0.6 },
    );
    return this;
  }
  patch(t0, t1, e0, e1, h = 0.04, th) {
    const b = this.b;
    th = th ?? h + 0.03;
    const es = [e0];
    for (let k = Math.floor(e0 + 1e-6) + 1; k < e1 - 1e-6; k++) es.push(k);
    es.push(e1);
    const Q = (t, e, i) => {
      if (i > 0 && i < es.length - 1) return madd(this.corner(t, e), this.cdir(t, e), h);
      const k = i === es.length - 1 ? Math.ceil(e - 1e-6) - 1 : Math.floor(e);
      return madd(mix(this.corner(t, k), this.corner(t, k + 1), e - k), this.vn(t, k), h);
    };
    const G = this.span(t0, t1, this.step && this.step * [1, 2, 1e3][b.lod]).map((t) => es.map((e, i) => Q(t, e, i)));
    panel(b, G, th, this.N(ts0(t0, t1), Math.floor(e0)), 0.5, true);
    return this;
  }
}
const ts0 = (a, c) => a + (c - a) * 0.001;

//
export function axial(b, rows, sec) {
  return new Member(
    b,
    rows.map(([x, ...v]) => {
      const s = sec(...v);
      const m = s.reduce((a, q) => [a[0] + q[0] / s.length, a[1] + q[1] / s.length], [0, 0]);
      return { p: [x, m[1], m[0]], u: [0, 0, 1], v: [0, 1, 0], s: s.map(([z, y]) => [z - m[0], y - m[1]]) };
    }),
  );
}
//
export function along(b, rows, sec, up = [0, 1, 0]) {
  return new Member(
    b,
    rows.map((r, i) => {
      const p = r.slice(0, 3),
        t = norm(sub(rows[Math.min(i + 1, rows.length - 1)].slice(0, 3), rows[Math.max(i - 1, 0)].slice(0, 3)));
      let v = perp(t, up);
      const u = cross(t, v);
      return { p, u, v, s: sec(r[3], r[4], i) };
    }),
  );
}
export function resampleRows(rows, n) {
  return spline(rows, n);
}

//
export function tools(b) {
  const lod = Math.min(b.lod, 2),
    N = (a, c, d) => [a, c, d][lod];
  const K = { b, lod, N };
  K.mat = (f, name, o) => b.mat(f, { name, ...o });
  if (lod > 1) {
    const L0 = b.lathe.bind(b);
    b.lathe = (p, o = {}) => L0(p, { ...o, n: Math.max(20, Math.round((o.n || 30) * 0.8)) });
  }
  //
  K.drum = (r, y0, y1, c = 0.02, n = 32) =>
    b.lathe(
      lod > 1 || c <= 0
        ? [
            [0, y0],
            [r, y0],
            [r, y1],
            [0, y1],
          ]
        : [
            [0, y0],
            [r - c, y0],
            [r, y0 + c],
            [r, y1 - c],
            [r - c, y1],
            [0, y1],
          ],
      { n },
    );
  //
  K.band = (ri, ro, y0, y1, n = 32) => {
    const c = Math.min(ro - ri, (y1 - y0) / 3) * 0.5;
    b.lathe(
      lod > 0
        ? [
            [ri, y0],
            [ro, y0],
            [ro, y1],
            [ri, y1],
          ]
        : [
            [ri - 0.01, y0],
            [ro - c, y0],
            [ro, y0 + c],
            [ro, y1 - c],
            [ro - c, y1],
            [ri - 0.01, y1],
          ],
      { n },
    );
  };
  K.frame = (o, X, Y, fn) => frameXYZ(b, o, X, Y, fn);
  //
  K.ax = (o, d, xh, fn) => {
    d = norm(d);
    return frameXYZ(b, o, perp(d, xh), d, fn);
  };
  //
  K.prism = (st, sec = oct, o = {}) => {
    const n = o.n ?? N(1, 1, 0);
    b.loft(
      st.map(([y, w, h, ox = 0, oz = 0]) =>
        (n ? round(sec(w, h ?? w), o.r ?? 0.03, n) : sec(w, h ?? w)).map(([a, c]) => [a + ox, y, c + oz]),
      ),
      { crease: o.crease ?? 0.6, flags: 0 },
    );
  };
  //
  K.plate = (pts, th, r = 0.03) =>
    b.extrude(lod < 2 && r ? fillet(pts, r, N(2, 1, 0), true) : pts, -th / 2, th / 2, {
      b: lod ? 0 : Math.min(0.012, th * 0.3),
    });
  //
  K.strut = (a, c, r = 0.05, fit = true) => {
    if (lod > 1) return K.taper(a, c, r * 2, r * 2);
    b.rod(a, c, r, r, { n: 10 });
    if (fit && lod === 0) {
      const d = norm(sub(c, a)),
        L = Math.min(0.18, dist(a, c) * 0.15);
      b.rod(a, madd(a, d, L), r * 1.6, r * 1.15, { n: 10 });
      b.rod(c, madd(c, d, -L), r * 1.6, r * 1.15, { n: 10 });
    }
  };
  K.taper = (a, c, w, h, t = 1, o = {}) =>
    lod > 1
      ? b.sweep(
          [a, c],
          [
            [w * 0.65, -h * 0.4],
            [0, h * 0.7],
            [-w * 0.65, -h * 0.4],
          ],
          { up: o.up, crease: 0.5, caps: false },
        )
      : b.girder(a, c, w, h, { kind: 'box', taper: t, ...o });
  //
  K.bolts = (r, y, cnt, s = 0.022) => {
    if (lod) return;
    const d = Math.sign(s) || 1;
    s = Math.abs(s);
    const pts = (h, rr, a) =>
      [0, 1, 2, 3, 4, 5].map((k) => [
        r * Math.cos(a) + rr * Math.cos((k * TAU) / 6),
        y + d * h,
        r * Math.sin(a) + rr * Math.sin((k * TAU) / 6),
      ]);
    for (let i = 0; i < cnt; i++) {
      const a = ((i + 0.5) / cnt) * TAU;
      b.loft([pts(-0.01, s, a), pts(s * 0.8, s * 0.85, a)], { crease: 0.3, flags: 0 });
    }
  };
  K.pipe = (pts, r = 0.03, fr = 0.15) => {
    if (lod > 1) return;
    b.tube(fillet(pts, fr, N(3, 1, 1)), r, { smooth: false, n: 10, crease: 1.3 });
  };
  //
  K.rev = (prof, n, disp, o = {}) => {
    const G = prof.map(([r, y], j) =>
      [...Array(n)].map((_, i) => {
        const a = (i / n) * TAU,
          rr = Math.max(0, r + (disp && r > 0 ? disp(a, y, j, r) : 0));
        return [rr * Math.cos(a), y, -rr * Math.sin(a)];
      }),
    );
    return b.skin(G, { wrapI: true, crease: o.crease ?? 1.1, noEdge: o.noEdge ?? true });
  };
  //
  K.rail = (a, c, up, h = 0.1) => {
    if (lod > 0) return;
    b.use('brushed', { contact: 1, age: 0.5, name: 'handrail', keep: true }, () =>
      b.tube([madd(a, up, -0.02), madd(a, up, h), madd(c, up, h), madd(c, up, -0.02)].slice(), 0.02, {
        smooth: false,
        n: 6,
      }),
    );
  };
  return K;
}

//
export function bell(b, r, L, o = {}) {
  const n = o.n ?? 32,
    k = o.k ?? [10, 5, 3][Math.min(b.lod, 2)],
    th = o.th ?? r * 0.05,
    t0 = o.t0 ?? 0.3,
    out = [];
  for (let i = 0; i <= k; i++) {
    const u = i / k;
    out.push([r * (t0 + (1 - t0) * (1 - (1 - u) ** 1.7)), L * u]);
  }
  const inn = out
    .map(([q, y], i) => [Math.max(0.01, q - th * (i === k ? 1 : 1.2)), i === k ? y - th * 0.3 : y])
    .reverse();
  b.lathe([[0, -th], ...out, ...inn, [0, 0]], { n, crease: 0.9 });
  return out;
}
export function domeProfile(r, L, h, k = 8) {
  const p = [];
  for (let i = 0; i <= k; i++) {
    const a = ((i / k) * PI) / 2;
    p.push([r * Math.sin(a), h - h * Math.cos(a)]);
  }
  const q = p.map(([a, y]) => [a, L - y]).reverse();
  return { p, q };
}

//
//
export function quilt(b, f, nu, nv, o = {}) {
  const lod = Math.min(b.lod, 2),
    lift = o.lift ?? 0.04,
    puff = lod ? 0 : (o.puff ?? 0.04),
    tuck = o.tuck ?? 0.04;
  const k = lod ? 1 : 3;
  let I = Math.max(1, nu) * k,
    J = Math.max(1, nv) * k;
  if (lod) {
    I = Math.max(o.minU ?? 1, lod > 1 ? 1 : Math.ceil(nu / 2));
    J = o.fixed ? Math.ceil(nv * 0.6) : 1;
    if (lod > 1 && o.fixed) J = Math.max(2, Math.ceil(nv / 2));
  }
  const c = f(0.5, 0.5),
    flip = dot(cross(sub(f(0.6, 0.5).p, c.p), sub(f(0.5, 0.6).p, c.p)), c.n) < 0;
  const hollow = (q) => {
    const s = Math.sin((PI * (q % k)) / k);
    return Math.sqrt(s);
  };
  const G = [],
    row = (j) => {
      const jj = clamp(j, 0, J),
        r = [];
      for (let i = -1; i <= I + 1; i++) {
        const ii = clamp(i, 0, I),
          { p, n } = f(ii / I, jj / J),
          edge = ii !== i || jj !== j;
        r.push(madd(p, n, edge ? -tuck : lift + puff * hollow(ii) * hollow(jj)));
      }
      return r;
    };
  for (let j = -1; j <= J + 1; j++) G.push(row(j));
  b.skin(G, { flip, crease: lod ? 0.8 : 1.2, flags: 0 });
}
//
export function batched(b, fn) {
  const P0 = b._part;
  let first = true;
  b._part = (...a) => {
    if (first) {
      first = false;
      return P0.apply(b, a);
    }
    return b.cur;
  };
  try {
    fn();
  } finally {
    b._part = P0;
  }
}
