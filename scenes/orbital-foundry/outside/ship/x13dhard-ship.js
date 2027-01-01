import { dq as Q } from '../x13/dense/q.js';
import * as g from './kit.js';
import * as x from './fine.js';
import * as L from '../kits/lod-hard/x13dhard-geo.js';
const { TAU: T, PI: N, clamp: W, cross: Z, norm: R, sub: O, dist: r0, frameY: a0, X: S, Y: X } = g,
  { turn: $ } = x;
function j(n, t, s = 1, o = s) {
  const r = n.nv;
  for (let e = 0; e < t.n; e++)
    n.vert(
      t.P[e * 3] * s,
      t.P[e * 3 + 1] * o,
      t.P[e * 3 + 2] * s,
      t.N[e * 3],
      t.N[e * 3 + 1],
      t.N[e * 3 + 2],
      t.U[e * 2] * s,
      t.U[e * 2 + 1] * s,
      1,
      0,
      0,
      1,
      t.E[e],
      1,
    );
  for (let e = 0; e < t.I.length; e += 3) n.tri(r + t.I[e], r + t.I[e + 1], r + t.I[e + 2]);
}
const J = (n, t) => t / Math.cos((((n % (N / 3)) + N / 3) % (N / 3)) - N / 6);
function Y(n, t, s, o, r, e = 0, a = !1) {
  const l = t * 0.95,
    c = 0.58,
    i = Math.hypot(c, 1);
  for (let f = 0; f < 6; f++) {
    const m = ((f + 0.5) * N) / 3;
    let p = n.nv;
    for (let h = 0; h <= r; h++) {
      const d = ((f + h / r) * N) / 3,
        M = J(h === r ? d - 1e-7 : d, t),
        q = Math.cos(d),
        b = Math.sin(d),
        v = (M - l) * c;
      (n.vert(M * q, a ? s + v : s, M * b, Math.cos(m), 0, Math.sin(m), d * t, s, 1, 0, 0, 1, a ? 0 : 0.3, 1),
        n.vert(M * q, o - v, M * b, Math.cos(m), 0, Math.sin(m), d * t, o, 1, 0, 0, 1, 0, 1),
        h && n.quad(p + h * 2 - 2, p + h * 2, p + h * 2 + 1, p + h * 2 - 1));
    }
  }
  const u = 6 * r;
  for (const [f, m, p] of [
    [1, o, 1],
    [a, s, -1],
  ]) {
    if (!f) continue;
    const h = n.nv;
    for (let d = 0; d <= u; d++) {
      const M = (d / u) * T,
        q = J(d % r ? M : M + 1e-7, t),
        b = Math.cos(M),
        v = Math.sin(M);
      (n.vert(q * b, m - p * (q - l) * c, q * v, (c / i) * b, p / i, (c / i) * v, q * b, q * v, 1, 0, 0, 1, 0, 1),
        n.vert(l * b, m, l * v, (c / i) * b, p / i, (c / i) * v, l * b, l * v, 1, 0, 0, 1, 0, 1),
        d && n.quad(h + d * 2 - 2, h + d * 2, h + d * 2 + 1, h + d * 2 - 1));
    }
    $(
      n,
      p > 0
        ? [
            [l, m, 0],
            [e, m, e ? 0.4 : 0],
          ]
        : [
            [e, m, 0.3],
            [l, m, 0.1],
          ],
      u,
    );
  }
}
function A(n, t, s, o, r, e) {
  const a = r * 0.55,
    l = Math.ceil(((o - s) / r) * e),
    c = [
      [0, 0, 0.8],
      [0.42, 1, 0.05],
      [0.58, 1, 0.05],
      [1, 0, 0.8],
    ],
    i = [
      [0.6, -0.8],
      [1, 0],
      [0.6, 0.8],
    ];
  for (let u = 0; u < 3; u++) {
    const f = n.nv;
    for (let m = 0; m <= l + e; m++) {
      const p = (m / e) * T,
        h = Math.cos(p),
        d = Math.sin(p);
      for (let M = 0; M < 2; M++) {
        const [q, b, v] = c[u + M],
          w = W(s - r + (m / e + q) * r, s, o),
          I = t - a * (1 - b * W((o - w) / (r * 0.8), 0, 1));
        n.vert(I * h, w, I * d, i[u][0] * h, i[u][1], i[u][0] * d, p * t, w, 1, 0, 0, 1, v, 1);
      }
      m && n.quad(f + m * 2 - 2, f + m * 2, f + m * 2 + 1, f + m * 2 - 1);
    }
  }
  $(
    n,
    [
      [t - a, o, 0.1],
      [0, o + a * 0.2, 0],
    ],
    e,
  );
}
function K(n, t, s, o, r, e = n) {
  const a = t * 0.16,
    l = t * 0.44,
    c = l / Math.cos(N / 6),
    i = s + o,
    u = Math.max(12, Math.round(r / 6) * 6);
  $(
    n,
    [
      [t, s, 0.5],
      [t, i - a, 0],
      [t - a * 0.4, i - a * 0.3, 0],
      [t - a, i, 0],
      [c * 1.12, i, 0],
    ],
    u,
    { crease: 0.9 },
  );
  const f = n.nv;
  for (let h = 0; h <= u; h++) {
    const d = (h / u) * T,
      M = Math.cos(d),
      q = Math.sin(d),
      b = J(h % (u / 6) ? d : d + 1e-7, l),
      v = c * 1.12;
    (n.vert(v * M, i, v * q, -M * 0.6, 0.8, -q * 0.6, M * v, q * v, 1, 0, 0, 1, 0.1, 1),
      n.vert(b * M, i - (v - b), b * q, -M * 0.6, 0.8, -q * 0.6, M * b, q * b, 1, 0, 0, 1, 0.4, 1),
      h && n.quad(f + h * 2 - 2, f + h * 2, f + h * 2 + 1, f + h * 2 - 1));
  }
  const m = o * 0.6,
    p = e.vert(0, i - m - l * 0.5, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 1);
  for (let h = 0; h < 6; h++) {
    const d = (h * N) / 3,
      M = d + N / 3,
      q = d + N / 6,
      b = [Math.cos(d) * c, Math.sin(d) * c],
      v = [Math.cos(M) * c, Math.sin(M) * c],
      w = (I, F, E) => e.vert(I[0], F, I[1], -Math.cos(q), 0, -Math.sin(q), I[0], F, 1, 0, 0, 1, E, 1);
    (e.quad(w(b, i - c * 0.12, 0.5), w(v, i - c * 0.12, 0.5), w(v, i - m, 0.95), w(b, i - m, 0.95)),
      e.tri(
        p,
        e.vert(b[0], i - m, b[1], 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 1),
        e.vert(v[0], i - m, v[1], 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 1),
      ));
  }
}
const z = (n, t, s, o, r, e) =>
    $(
      n,
      [
        [s, o, 0.5],
        [s, o + r * 0.6, 0.1],
        [s - r * 0.4, o + r, 0],
        [t, o + r, 0.4],
      ],
      e,
      { crease: 0.4 },
    ),
  D = '(-?[\\d.]+(?:e-\\d+)?)',
  C = '([a-zA-Z]+?)',
  i0 = new RegExp(`^cs${D}${C}${D}${C}$`),
  c0 = new RegExp(`^hb${D}${C}${D}${C}(true|false)$`),
  l0 = new RegExp(`^sn${D}([a-zA-Z]+)${D}$`),
  _ = new Map(),
  U = (n, t = 3) => {
    if (!t) return n ? null : [];
    for (const s of [...Object.keys(g.FIN), 'null'])
      if (n.startsWith(s)) {
        const o = U(n.slice(s.length), t - 1);
        if (o) return [s, ...o];
      }
    return null;
  },
  y = (n, t = 0.0018) => [
    [t, t, 0.1],
    [t + 4e-4, n - 0.0015, 0.8],
    [t + 0.0016, n, 1],
  ],
  t0 = (n, t, s) => n.at(g.basis([0, 1, 0], [1, 0, 0], [0, 0, 1], t), s),
  h0 = (n) => {
    const t = [];
    let s = 0;
    for (let o = 0; o < 4; o++) (t.push([s + n.q, n.S[o]]), (s += n.q + n.S[o]));
    return t;
  };
function n0(n, t, s, o, r, e, a, l, c) {
  const i = x.rrect(e * 2, a * 2, Math.min(e, a) * 0.8, 2, o, r),
    u = x.inset(i, 0.0012),
    f = i.length;
  for (let m = 0; m < f; m++) {
    const p = (m + 1) % f,
      h = i[m],
      d = i[p],
      M = d[0] - h[0],
      q = d[1] - h[1],
      b = Math.hypot(M, q) || 1,
      v = R(s(q / b, -M / b, 0.3)),
      w = [
        x.V(n, t(h[0], h[1], l), v, 0, 0, 0.7),
        x.V(n, t(d[0], d[1], l), v, b, 0, 0.7),
        x.V(n, t(u[p][0], u[p][1], c), v, b, c - l, 0.1),
        x.V(n, t(u[m][0], u[m][1], c), v, 0, c - l, 0.1),
      ];
    n.quad(...w);
  }
  x.cap(n, u, t, c, s(0, 0, 1), 0.05);
}
function P(n, t, s, o, r, e, a, l, c = 0.005, i = 0.0025) {
  const [u, f] = x.plane(o, r, e),
    m = x.rrect(a, l, c, 3),
    p = x.inset(m, 0.0025);
  (x.slabF(n, t, m, o, r, e, -0.001, i, 8e-4, { top: !1, bot: !1, cavB: 0.5 }),
    x.ring2(n.g(t), (h, d) => u(h, d, i), f, x.inset(m, 8e-4), p, 0),
    x.cut(
      n.g(t),
      (h, d, M) => u(h, d, M + i),
      f,
      null,
      p,
      [
        [8e-4, 8e-4, 0.2],
        [0.001, i - 3e-4, 0.9],
      ],
      { floor: n.g(s), fcav: 0.8 },
    ));
}
class V extends x.Fine {
  constructor(t, s) {
    (super(t, 0), (this.x = s));
  }
  L(t, s) {
    return t !== s && Number.isInteger(t) && t > s && t <= 12 ? Math.round(t * this.x) : t;
  }
  seg(t, s = 6) {
    const o = Math.round((T * t) / 0.004);
    return W(o + (o & 1), 10, 20);
  }
  weld(t, s, o, r, e) {
    const a = Math.round(t.L / 0.009),
      l = 4,
      c = a * l,
      i = 6,
      u = 0.015,
      f = 0.0045,
      m = Array.from({ length: c + 1 }, (p, h) => {
        const [d, M, q, b] = t.pt((h / c) * t.L, e + 0.001);
        return [s(d, M, 0), o(d, M), r(d, M, q, b)];
      });
    x.grid(
      this.g('ss'),
      c,
      i,
      (p, h) => {
        const [d, M, q] = m[p],
          b = (h / i) * 2 - 1,
          v = Math.sqrt(Math.max(0, 1 - b * b)),
          w = L.fr(p / l - 0.7 * b * b),
          I = 0.68 + 0.32 * Math.sin(w * N * 0.62),
          F = 0.003 * Math.max(0, -b),
          E = g.madd(g.madd(d, q, ((b * u) / 2) * (0.94 + 0.06 * I)), M, f * v * I + F - 8e-4);
        return [E[0], E[1], E[2], 0.5 * (1 - v) + 0.3 * (1 - w), (p / c) * t.L, (b * u) / 2];
      },
      (p, h) => m[h][1],
    );
  }
  doubler(t, s, o) {
    let r = 0;
    const e = (a, l) => {
      const { p: c, n: i, out: u } = s(a, o),
        f = R(Z(i, u));
      this.at(g.basis(f, i, Z(f, i), c), () =>
        this.stamp('xbay' + l.toFixed(4), (m) => P(m, 'ss', 'gun', [0, 0, 0], S, [0, 0, -1], l, 0.017, 0.008, 0.003)),
      );
    };
    for (let a = 0; a < 4; a++) {
      const l = t.q / 3,
        c = Math.min(0.07, l * 1.3 - 0.045);
      for (let h = 0; h < 2; h++) e(r + l * (h + 1), c);
      r += t.q;
      const i = t.S[a],
        u = Math.max(4, Math.round(i / 0.1 / 2) * 2),
        f = i / u,
        m = i > 0.9 ? [Math.round(u / 4), u - Math.round(u / 4)] : [u / 2],
        p = (h) => h >= 0 && h < u && !m.some((d) => Math.abs((h + 0.5 - d) * f) < 0.075);
      for (let h = 0; h < u - 1; h++) p(h) && p(h + 1) && e(r + (h + 1) * f, f - 0.045);
      r += i;
    }
  }
  flange({ Fs: t, cellN: s, N: o, u: r, a: e, b: a, d0: l, d1: c, dm: i, hw: u, kS: f, bent: m }) {
    const p = this.g('alu'),
      h = this.g('gun');
    x.cut(
      p,
      t,
      o,
      [r - u, l, r + u, c],
      x.circle(0.0108, 20, r, i),
      [
        [0.0012, 0.0012, 0.1],
        [0.0014, 0.0045, 0.9],
      ],
      { floor: h, fcav: 1 },
    );
    const d = m ? 2 : 1,
      M = (a - e) / d;
    for (let q = 0; q < d; q++) {
      const b = e + q * M,
        v = b + M / 2,
        [w] = s(v / f),
        I = M - 0.008;
      x.cut(p, t, w, [b, l, b + M, c], x.rrect(I, 0.0175, 0.006, 3, v, i), y(0.008), { floor: h, fcav: 0.9 });
      const F = Math.max(1, Math.floor(I / 0.03));
      for (let E = 0; E < F; E++)
        n0(p, t, w, v + ((E - (F - 1) / 2) * I) / (F + 0.4), i, 0.0028, 0.0068, -0.008, -0.0025);
    }
  }
  clamps(t, s, o, r, e) {
    const a = Math.round(t.L / 0.12);
    for (let l = 0; l < a; l++) {
      const c = ((l + 0.5) / a) * t.L,
        [i, u] = t.pt(c, r),
        [f, m] = t.pt(c + 0.01, r),
        p = s(i, u, e),
        h = o(i, u),
        d = R(O(s(f, m, e), p));
      this.at(g.basis(d, h, Z(d, h), p), () =>
        this.stamp('xclamp', (M) => {
          (x.slabY(M, 'alu', x.rrect(0.022, 0.0085, 0.003, 2), 0.004, 0.0112, 0.0012, { cavB: 0.6 }),
            M.at(g.T(0, 0.0108, 0), () => K(M.g('gun'), 0.0032, 0, 0.0018, 12, M.g('dark'))));
        }),
      );
    }
  }
  tall(t, s, o, r, e, a) {
    const l = r + e / 2,
      c = e - 0.018,
      i = a - 0.018,
      u = a / 2 + 0.002;
    x.cut(t, s, o, [r, 0, r + e, a], x.rrect(c, i, 0.01, 4, l, u), y(0.01, 0.003), {
      floor: this.g('millD'),
      fcav: 0.9,
    });
    for (const f of [-1, 1]) n0(t, s, o, l + (f * c) / 6, u, 0.004, i / 2 - 0.002, -0.01, -0.002);
  }
  rail(t, s, o) {
    const r = h0(t),
      e = (a, l) => {
        l < 0.05 ||
          this.at(s(a, o), () =>
            this.stamp('xrail' + l.toFixed(3), (c) => {
              const i = Math.max(1, Math.round(l / 0.11)),
                u = l / i;
              for (let f = 0; f < i; f++)
                P(
                  c,
                  'millS',
                  'millK',
                  [-l / 2 + (f + 0.5) * u, 0.006, 0],
                  S,
                  [0, 0, -1],
                  u - 0.014,
                  0.056,
                  0.01,
                  0.004,
                );
            }),
          );
      };
    r.forEach(([a, l], c) => {
      const i = c === 0 || c === 3,
        u = l > 0.9 ? 3 : 2,
        f = l / u;
      for (let m = 0; m < u - 1; m++) {
        const p = a + f * (m + 1),
          h = f - 0.23;
        i
          ? this.at(s(p, o), () => {
              for (const d of [-1, 1])
                this.stamp('xrail2' + h.toFixed(3) + d, (M) =>
                  P(M, 'millS', 'millK', [0, 0.006, d * 0.027], S, [0, 0, -1], h, 0.018, 0.007, 0.003),
                );
            })
          : e(p, h);
      }
      for (const m of [a + (f / 2 - 0.115) / 2, a + l - (f / 2 - 0.115) / 2]) e(m, f / 2 - 0.125);
    });
    for (const a of [1, 2]) for (const l of [-1, 1]) e(r[a][0] - t.q / 2 + l * 0.09, 0.15);
  }
  stamp(t, s) {
    const o = t + '@' + this.x;
    let r = _.get(o);
    r || ((r = new V(7, this.x)), (r.seedv = this.seedv), r.fastener(t) || (s(r), r.more(t)), _.set(o, r));
    for (const [e, a] of r.b) a.ni && this.g(e).append(a);
  }
  fastener(t) {
    let r;
    if ((r = i0.exec(t))) {
      const e = +r[1] * 1.2,
        a = +r[3] * 1.2,
        l = e * 0.25;
      return (z(this.g('millK'), e * 0.9, e * 1.5, 0, l, 18), K(this.g(r[2]), e, l, a, 18, this.g('millK')), !0);
    }
    if ((r = c0.exec(t))) {
      const e = +r[1],
        a = +r[3],
        l = r[4] === 'null' ? null : r[4],
        c = this.g(r[2]);
      let i = 0;
      return (
        l
          ? (z(this.g(l), e * 0.8, e * 1.55, 0, e * 0.25, 18), (i = e * 0.25), Y(c, e, i, i + a, 3))
          : (z(this.g('alu'), 0.004, 0.0092, 0, 0.0022, 20),
            $(
              c,
              [
                [0.0086, 0.0022, 0.5],
                [0.0086, 0.0036, 0.1],
                [0.0066, 0.005, 0.3],
              ],
              20,
              { crease: 0.6 },
            ),
            Y(c, 0.0064, 0.0045, 0.0105, 3, 0.0034),
            A(this.g('alu'), 0.0038, 0.0102, 0.0148, 0.0018, 12)),
        !0
      );
    }
    if ((r = l0.exec(t))) {
      const e = +r[1],
        a = e * 1.5,
        l = e * 1.5,
        c = U(r[2]);
      if (!c) return !1;
      let i = 0;
      return (
        c[2] !== 'null' && (z(this.g(c[2]), e * 0.9, e * 2.1, 0, e * 0.35, 18), (i = e * 0.35)),
        Y(this.g(c[1]), a, i, i + l, 3, e * 0.9),
        A(this.g(c[0]), e, i + l - e * 0.1, i + l + +r[3], Math.max(e * 0.45, 0.002), 14),
        !0
      );
    }
    if (t === 'x13seat')
      return (
        $(
          this.g('ss'),
          [
            [0.0135, -8e-4, 0.2],
            [0.0128, 0.0012, 0],
            [0.0112, 0.0012, 0.6],
          ],
          20,
          { crease: 0.7 },
        ),
        $(
          this.g('dark'),
          [
            [0.0114, 8e-4, 0.6],
            [0.006, 8e-4, 0.8],
          ],
          20,
        ),
        z(this.g('alu'), 0.005, 0.0104, 8e-4, 0.0018, 20),
        K(this.g('gun'), 0.0078, 0.0026, 0.0055, 18, this.g('dark')),
        !0
      );
    if (t === 'x13plate') {
      (x.slabY(this, 'dark', x.rrect(0.11 + 0.01, 0.027 + 0.006, 0.008, 3), -0.002, 0.001, 5e-4, { cavT: 0.5 }),
        P(this, 'alu', 'dark', [0, 5e-4, 0], S, [0, 0, -1], 0.11, 0.027, 0.006, 0.0045));
      const l = (c) => x.slabY(this, 'alu', c, 5e-4, 0.0045, 8e-4, { cavB: 0.6 });
      (l([
        [0, -0.0095],
        [0.013, 0.002],
        [-0.013, 0.002],
      ]),
        l(x.rrect(0.011, 0.008, 0.001, 1, 0, 0.0055)));
      for (const c of [-1, 1]) {
        for (const i of [-1, 1]) l(x.rrect(0.02, 0.005, 0.0015, 1, c * 0.027, i * 0.0045));
        this.at(g.T(c * 0.0455, 8e-4, 0), () => K(this.g('alu'), 0.0042, 0, 0.0035, 12, this.g('dark')));
      }
      return !0;
    }
    return t.startsWith('x13link') ? (this.link(t === 'x13link0' ? 1 / 3 - 0.18 : 0.7 / 2 - 0.18), !0) : !1;
  }
  link(t) {
    const s = t / 2,
      o = 0.026,
      r = -0.002,
      e = Math.min(0.04, s - 0.045);
    for (const a of [-1, 1])
      this.at(g.T(a * s, 0, r), () => {
        ($(
          this.g('millK'),
          [
            [0.0125, 0.02, 0.5],
            [0.0125, 0.031, 0.1],
            [0.011, 0.032, 0],
            [0.007, 0.032, 0.2],
          ],
          20,
          { crease: 0.5 },
        ),
          K(this.g('bright'), 0.0072, 0.031, 0.006, 18, this.g('millK')));
      });
    t0(this, [0, o, r], () => {
      $(
        this.g('millK'),
        [
          [0.0075, -s, 0.1],
          [0.0075, s, 0.1],
        ],
        16,
      );
      for (const c of [-1, 1]) {
        const i = e + 0.014,
          u = Math.min(s - 0.014, i + 0.03);
        u > i + 0.005 && A(this.g('bright'), 0.0085, c > 0 ? i : -u, c > 0 ? u : -i, 0.0035, 12);
        const f = c * (e + 0.007);
        Y(this.g('millT'), 0.0115, f - 0.005, f + 0.005, 3, 0, !0);
      }
      const a = L.bucket(),
        l = 0.0145;
      (L.lathe(
        a,
        [
          [0.008, -e, 0.5],
          [l - 0.002, -e, 0.2],
          [l, -e + 0.002],
          [l, -e + 0.008],
          [l - 0.0018, -e + 0.009, 0.6],
          [l - 0.0018, e - 0.009, 0.6],
          [l, e - 0.008],
          [l, e - 0.002],
          [l - 0.002, e],
          [0.008, e, 0.5],
        ],
        24,
      ),
        L.knurl(a, l, -e + 0.009, e - 0.009, 16, (T * l) / 16, 0.0018, { v0: -e }),
        j(this.g('mill'), a));
    });
  }
  more(t) {
    if (t === 'x13latch')
      for (const s of [-1, 1]) {
        const o = L.bucket();
        (L.spring(o, 0.0125, 0.0016, s > 0 ? 0.018 : -0.027, s > 0 ? 0.027 : -0.018, 2.5, 14, 6),
          t0(this, [0, 0.032, -0.01], () => j(this.g('bright'), o)));
      }
    else if (t === 'x13latchS')
      for (const s of [-1, 1])
        P(this, 'millD', 'millK', [s * 0.054, 0.011, 0], S, [0, 0, -1], 0.014, 0.05, 0.006, 0.0025);
  }
}
const f0 = (n, t, s, o, r) => [
    [0, t, r + 0.2],
    [n - o, t, r],
    [n, t + o, r * 0.5],
    [n, s - o, r * 0.5],
    [n - o, s, r],
    [0, s, r + 0.2],
  ],
  e0 = (n) => String(n).replace(/^ss-/, '').split('#').slice(0, 2).join('#').replace(/#$/, '');
function s0(n, t) {
  const s = new Map(n.parts.map((r, e) => [e0(r.name), e])),
    o = t.parts.map((r) => s.get(e0(r.name)));
  return o.some((r) => r === void 0) ? null : { ...t.mesh, partIds: t.mesh.partIds.map((r) => o[r]) };
}
const o0 = (n) => (n?.pixel ?? 25e-5) * Math.min(6, n?.zoom || 6);
function M0(n, t, s, o, r) {
  const e = n.dense;
  if (t !== 'rim' || !Q.has('hard') || !e?.build) return n;
  const a = e.build;
  return (
    (n.dense = Q.src('hard', {
      ...e,
      zoom: 6,
      build: (l) => {
        const c = o0(l),
          i = a({ ...l, pixel: c });
        if (!i?.levels?.length || c > 0.004) return i;
        const u = () => {
            try {
              const h = new V(11, 1.5);
              o(h);
              const d = x.finish(h, n.name);
              return (r && r(n, d.mesh), s0(n, d));
            } catch {
              return null;
            } finally {
              _.clear();
            }
          },
          f = 35e-5,
          m = i.levels.map((h, d) => (d ? h : { ...h, error: f })),
          p = u();
        return p ? { ...i, levels: [{ ...p, error: 0 }, ...m], measure: !1, reduce: 'cells' } : i;
      },
    })),
    n
  );
}
let k = null;
const G = (n, t) => (n <= 6 ? n : Math.min(72, Math.max(n * 2, Math.round((T * t) / 0.006)))),
  B = (n, t) => Math.abs(n - t) < 1e-4;
function u0(n, t, s, o, r, e) {
  const a = e * 3,
    l = 4;
  x.grid(
    n,
    a,
    l,
    (c, i) => {
      const u = (i / l) * 2 - 1,
        f = (c / a) * T,
        m = Math.sqrt(Math.max(0, 1 - u * u)),
        p = L.fr(c / 3 - 0.6 * u * u),
        h = t + (u * o) / 2;
      return [
        h * Math.cos(f),
        s + r * m * (0.7 + 0.3 * p) - 0.001 - u * 0.002,
        h * Math.sin(f),
        0.4 * (1 - m) + 0.3 * (1 - p),
        f * t,
        (u * o) / 2,
      ];
    },
    (c) => [0, 1, 0],
  );
}
const x0 = (n, t, s = 24, o) => {
    if (!k) return g.lathe(n, t, s, o);
    if (n.fin === 'ssD' && B(t[0][0], 0.17))
      return (
        $(
          n,
          [
            [0.17, -0.015, 0.3],
            [0.166, 0.003, 0.2],
            [0.16, 0.005, 0],
            [0.135, 0.008, 0],
            [0.13, 0.008, 0.3],
            [0.126, 0.006, 0.8],
            [0, 0.006, 0.8],
          ],
          72,
          { crease: 0.6 },
        ),
        u0(n, 0.166, 0.004, 0.016, 0.006, 90),
        n
      );
    if (n.fin === 'machined' && B(t[0][0], 0.125)) {
      $(
        n,
        [
          [0.125, 0.006, 0.7],
          [0.125, 0.01, 0.2],
          [0.122, 0.012, 0.8],
          [0.122, 0.015, 0.8],
          [0.125, 0.017, 0.1],
          [0.125, 0.019, 0],
          [0.12, 0.024, 0],
          [0.075, 0.024, 0.3],
          [0.07, 0.03, 0.6],
        ],
        72,
        { crease: 0.6 },
      );
      for (let a = 0; a < 8; a++)
        k.at(g.M(g.RY((a * T) / 8), g.T(0.1, 0.024, 0)), () =>
          P(k, 'machined', 'gun', [0, 0, 0], S, [0, 0, -1], 0.026, 0.036, 0.01, 0.003),
        );
      return n;
    }
    if (n.fin === 'gun' && s === 6) {
      for (let a = 0; a < 6; a++) {
        $(
          n,
          [
            [0.074, 0.022, 0.6],
            [0.074, 0.03, 0.1],
            [0.07, 0.034, 0.4],
            [0.07, 0.07, 0],
            [0.064, 0.08, 0],
            [0.045, 0.08, 0.5],
          ],
          1,
          { a0: (a / 6) * T, a1: ((a + 1) / 6) * T, crease: 0.5 },
        );
        const l = ((a + 0.5) / 6) * T,
          c = Math.cos(l),
          i = Math.sin(l),
          u = 0.07 * Math.cos(N / 6);
        P(k, 'gun', 'ink', [c * u, 0.052, i * u], [i, 0, -c], X, 0.04, 0.022, 0.008, 0.003);
      }
      return n;
    }
    const r = Math.max(...t.map((a) => a[0])),
      e = [];
    return (
      t.forEach((a, l) => {
        e.push([a[0], a[1], l ? 0 : 0.3]);
        const c = t[l + 1];
        c &&
          B(a[0], c[0]) &&
          c[1] - a[1] > 0.012 &&
          a[0] > 0.02 &&
          n.fin !== 'gold' &&
          e.push(...L.groove(a[0], (a[1] + c[1]) / 2, 0.0018, 0.0015));
      }),
      $(n, e, G(s, r), { crease: 0.6 }),
      n
    );
  },
  b0 = (n, t, s, o, r = 16, e = {}) => {
    if (!k) return g.cyl(n, t, s, o, r, e);
    const { ch: a = 0, caps: l = !0, capTop: c = l, capBot: i = l } = e,
      u = o - s,
      f = Math.min(a || Math.min(t * 0.1, 0.0015), u * 0.3),
      m = G(Math.max(r, 8), t);
    if (n.fin === 'void' || n.fin === 'dark')
      return (
        $(
          n,
          [
            [t * 1.25, o - 2e-4, 0.3],
            [t, o + 2e-4, 0.6],
            [t * 0.8, o - 4e-4, 1],
            [0, o - 4e-4, 1],
          ],
          m,
          { crease: 0.5 },
        ),
        n
      );
    if (n.fin === 'gold' && B(t, 0.026)) {
      const h = L.bucket(),
        d = 0.0018;
      return (
        L.lathe(
          h,
          [
            [0, s],
            [t - f, s, 0.3],
            [t - d, s + f, 0.6],
            [t - d, o - f, 0.6],
            [t - f, o],
            [t * 0.5, o],
            [t * 0.45, o - 0.0015, 0.6],
            [0, o - 0.0015, 0.6],
          ],
          32,
        ),
        L.knurl(h, t, s + f, o - f, 24, (T * t) / 24, d, { v0: s }),
        j(n, h),
        n
      );
    }
    if (n.fin === 'rubber' && B(t, 0.016)) {
      const h = [[t, s, 0.4]];
      for (let d = 0; d < 4; d++) h.push(...L.groove(t, s + 0.003 + d * 0.0038, 0.0012, 0.0012));
      return (h.push([t, o - 0.002], [t - 0.002, o], [0, o]), $(n, h, m, { crease: 0.8 }), n);
    }
    if (n.fin === 'ti' && !l && B(t, 0.032) && u > 0.01)
      return (
        $(
          n,
          [
            [t * 0.85, s, 0.6],
            [t * 0.85, o, 0.6],
          ],
          24,
        ),
        A(n, t, s, o, 0.008, 24),
        n
      );
    const p = [];
    return (
      i && p.push([0, s, 0.2]),
      p.push([t - f, s, 0.3], [t, s + f, 0.1]),
      u > 0.01 && t > 0.02 && n.fin !== 'tag' && p.push(...L.groove(t, (s + o) / 2, 0.0012, 0.001)),
      p.push([t, o - f], [t - f, o]),
      c && p.push([0, o]),
      $(n, p, m, { crease: 0.5 }),
      n
    );
  },
  v0 = (n, t, s, o, r = 8, e = !1) => {
    if (!k) return g.rod(n, t, s, o, r, e);
    const a = r0(t, s),
      l = R(O(s, t)),
      c = Math.min(o * 0.15, 0.002);
    return (
      n.with(a0(l, t, Math.abs(l[0]) < 0.9 ? S : X), () => {
        if (n.fin === 'gun' && B(o, 0.009)) {
          const i = L.bucket();
          (L.lathe(
            i,
            [
              [0, 0],
              [o * 0.55, 0, 0.5],
              [o * 0.55, a, 0.5],
              [0, a],
            ],
            16,
          ),
            L.spring(i, o * 0.82, o * 0.17, 0.002, a - 0.002, 9, 14, 6),
            j(n, i));
          return;
        }
        if (n.fin === 'gun' && B(o, 0.006)) {
          ($(
            n,
            [
              [0, 0.004],
              [o, 0.004],
              [o, a - 0.004],
              [0, a - 0.004],
            ],
            16,
          ),
            Y(k.g('ti'), 0.0085, -0.003, 0.005, 3, 0, !0),
            Y(k.g('ti'), 0.0085, a - 0.005, a + 0.003, 3, 0, !0));
          return;
        }
        if (n.fin === 'gun' && B(o, 0.036)) {
          const i = [
            [0, 0, 0.3],
            [o - c, 0, 0.1],
            [o, c, 0],
          ];
          for (let u = 1; u < 6; u++)
            i.push(...L.groove(o, (a * u) / 6, 0.005, 0.005).map((f) => [f[0], f[1], f[2] ? 0.9 : 0]));
          (i.push([o, a - c, 0], [o - c, a, 0.1], [0, a, 0.3]), $(n, i, 40, { crease: 0.5 }));
          return;
        }
        if (n.fin === 'ti' && B(o, 0.014)) {
          ($(
            n,
            [
              [o * 0.7, 0.006],
              [o * 0.7, a - 0.006],
            ],
            16,
          ),
            Y(n, 0.014, 0, 0.011, 3, 0, !0),
            Y(n, 0.014, a - 0.011, a, 3, 0, !0));
          return;
        }
        $(n, f0(o, 0, a, c, 0.05), G(Math.max(r, 8), o), { crease: 0.5 });
      }),
      n
    );
  },
  g0 = (n, t, s, o, r, e) => g.sphere(n, t, k ? s * 3 : s, k ? o * 3 : o, r, e),
  q0 = (n, t, s, o, r, e, a) => {
    if (!k) return g.cb(n, t, s, o, r, e, a);
    const l = a ?? Math.min(0.02, Math.min(s, o, r) * 0.15);
    x.slabY(k, t, x.rrect(s, r, l * 1.2, 3, e[0], e[2]), e[1] - o / 2, e[1] + o / 2, l, { bot: !0, nb: 3, cavB: 0.3 });
  },
  k0 = (n, t, s, o, r, e) => {
    if (!k || n.fin === 'ink') return g.box(n, t, s, o, r, e);
    if (n.fin === 'goldD' && B(s, 0.028)) {
      if (!k.collar) {
        k.collar = !0;
        const a = L.bucket();
        (L.knurl(a, 0.0545, 0.087, 0.117, 28, ((T * 0.0545) / 28) * 1.3, 0.005, { v0: 0.087, dark: 1 }), j(n, a));
      }
      return n;
    }
    return g.cbox(n, t, s, o, Math.min(t, s, o) * 0.25, r);
  },
  $0 = (n, t, s, o, r = o, e) =>
    k ? g.beam(n, t, s, o, r, Math.min(o, r) * 0.2, e || X, !0) : g.bar(n, t, s, o, r, e),
  L0 = (n, t, s, o, r, e = {}) => {
    if (!k) return g.sweep(n, t, s, o, r, e);
    const a =
        n.fin === 'gold'
          ? t.flatMap((f, m) => (m ? [0.25, 0.5, 0.75, 1].map((p) => g.lerp3(t[m - 1], f, p)) : [f]))
          : t,
      l = 3,
      c = x.rrect(o, r, Math.min(o, r) * Math.max(0.25, e.ch ?? 0.2), l).map((f) => [f[0], f[1], 0]);
    n.fin === 'gold' &&
      B(o, 0.03) &&
      c.splice(
        l + 1,
        0,
        [0.008, r / 2, 0],
        [0.0055, r / 2 - 0.003, 0.9],
        [-0.0055, r / 2 - 0.003, 0.9],
        [-0.008, r / 2, 0],
      );
    const i = a.map((f, m) => R(Z(s, R(O(a[Math.min(a.length - 1, m + 1)], a[Math.max(0, m - 1)]))))),
      u = { g: () => n };
    x.sweepP(
      u,
      'x',
      c,
      a.length,
      (f, m, p) => g.madd(g.madd(a[f], s, m), i[f], p),
      (f, m, p) => g.add(g.mul(s, m), g.mul(i[f], p)),
      { closed: !0, crease: 0.7 },
    );
    for (const f of [0, a.length - 1])
      g.poly(
        n,
        c.map((m) => g.madd(g.madd(a[f], s, m[0]), i[f], m[1])),
        R(O(a[f], a[f ? f - 1 : 1])),
      );
  },
  H = (n, t = 2) => {
    for (let s = 0; s < t; s++)
      n = n.flatMap((o, r) => {
        const e = n[(r + 1) % n.length];
        return [
          [o[0] * 0.75 + e[0] * 0.25, o[1] * 0.75 + e[1] * 0.25],
          [o[0] * 0.25 + e[0] * 0.75, o[1] * 0.25 + e[1] * 0.75],
        ];
      });
    return n;
  },
  w0 = (n, t, s, o, r, e) => {
    if (!k) return g.plate(n, t, s, o, r, e);
    if (t.length > 20 && e > 0.015) {
      const i = H(t),
        u = s[1] - e / 2,
        f = s[1] + e / 2,
        m = x.inset(x.ccw(i.map((h) => [h[0], -h[1]])), 0.005).map((h) => [h[0], -h[1]]);
      (x.slabY(k, 'machined', i, u, u + 0.007, 0.002, { bot: !0, nb: 2, cavT: 0.5 }),
        x.slabY(k, 'pocket', m, u + 0.006, f - 0.006, 0, { top: !1, cav: 0.8 }),
        x.slabY(k, 'machined', i, f - 0.007, f, 0.0015, { bot: !0, nb: 1, cavB: 0.5 }));
      const p = x.ccw(i);
      for (let h = 0; h < p.length; h += 8) {
        const d = p[h],
          M = p[(h + 1) % p.length],
          q = Math.hypot(M[0] - d[0], M[1] - d[1]) || 1,
          b = (M[0] - d[0]) / q,
          v = (M[1] - d[1]) / q;
        k.at(g.basis([b, 0, v], X, [-v, 0, b], [d[0] - v * 0.004, s[1], d[1] + b * 0.004]), () =>
          g.box(n, 0.008, e - 0.012, 0.006, [0, 0, 0]),
        );
      }
      return n;
    }
    if (n.fin === 'machined' && o === g.Z && B(e, 0.014)) {
      const i = x.fillet(t, 0.006, 3),
        u = Math.sign(s[0]);
      x.slabF(k, 'machined', i, s, o, r, -e / 2, e / 2, 0.0025, { nb: 2 });
      const f = t.reduce((h, d) => [h[0] + d[0] / t.length, h[1] + d[1] / t.length], [0, 0]),
        m = x.fillet(
          t.map((h) => [f[0] + (h[0] - f[0]) * 0.6, f[1] + (h[1] - f[1]) * 0.6]),
          0.006,
          3,
        ),
        p = s[0] + (u * e) / 2;
      return (
        x.slabF(k, 'pocket', m, [p, 0, 0], o, r, -8e-4, 8e-4, 0, { cav: 0.7 }),
        x.slabF(k, 'machined', m, [p, 0, 0], o, r, u > 0 ? -0.001 : -0.003, u > 0 ? 0.003 : 0.001, 0.001, { hole: !0 }),
        n
      );
    }
    const a = t.length > 20,
      l = a ? H(t) : x.fillet(t, Math.min(0.006, e * 0.3), 3),
      c = a || e < 0.004 ? 0 : Math.min(0.0025, e * 0.2);
    x.slabF({ g: () => n, L: (i) => i }, 'x', l, s, o, r, -e / 2, e / 2, c, { nb: 2, crease: a ? 1 : 0.6 });
  },
  I0 = (n, t, s, o, r, e, ...a) => (k && s.length > 20 ? n(t, H(s), o, H(r), e, ...a) : n(t, s, o, r, e, ...a)),
  T0 = (n, t, s = 0.0075) =>
    k
      ? (n.at(g.T(...t), () => {
          if (s > 0.008) {
            ($(
              n.g('ink'),
              [
                [s * 1.75, 6e-4, 0.5],
                [s, 6e-4, 0.8],
              ],
              24,
            ),
              z(n.g('ti'), s * 0.7, s * 1.5, 0, 0.003, 24),
              Y(n.g('gun'), s * 0.95, 0.003, 0.012, 4, s * 0.5),
              A(n.g('ti'), s * 0.55, 0.0115, 0.018, 0.0025, 12));
            return;
          }
          (z(n.g('ti'), s * 0.7, s * 1.5, -0.001, 0.0025, 24), Y(n.g('gun'), s * 0.87, 0.0015, s * 0.9, 4));
        }),
        !0)
      : !1;
class m0 extends x.Fine {
  g(t) {
    const s = super.g(t);
    return ((s.fin = t), s);
  }
}
function d0(n, t) {
  if (!Q.has('hard') || !n?.parts || n.dense) return n;
  const s = () => {
    try {
      return ((k = new m0(91, 0)), t(k), s0(n, x.finish(k, n.name)));
    } catch {
      return null;
    } finally {
      k = null;
    }
  };
  return (
    (n.dense = Q.src('hard', {
      team: 'owner',
      zoom: 6,
      reach: 0.006,
      far: 'base',
      keepSmall: !0,
      build: (o) => {
        const r = o0(o);
        if (r > 0.005) return null;
        const e = W(r * 0.7, 0.001, 0.0025);
        if (L.lazyOk()) return { lazy: { build: s, error: e, triangles: 12e4 }, farError: e, shadow: 'coarse' };
        const a = s();
        return a && { levels: [{ ...a, error: 0 }], farError: e, measure: !1, shadow: 'base' };
      },
    })),
    n
  );
}
async function B0(n) {
  const t = n.byId?.get('ship-site')?.model,
    s = n.byId?.get('ship-foot')?.model;
  if (!(t?.parts && !t.dense) && !(s?.parts && !s.dense)) return;
  const [o, r, e] = await Promise.all([import('./crew.js'), import('./restraint.js'), import('../layout.js')]),
    a = r.withFoot(n.layout?.hatch ? n.layout : e.default);
  if (!a?.foot) return;
  const l = (c, i) => {
    if (!c?.parts || c.dense) return;
    const u = new g.Kit(1, 0);
    i(u);
    const f = u.build('t');
    f.mesh.indices.length === c.mesh.indices.length &&
      [0, 1, 2].every(
        (m) =>
          Math.abs(f.bounds.min[m] - c.bounds.min[m]) < 0.001 && Math.abs(f.bounds.max[m] - c.bounds.max[m]) < 0.001,
      ) &&
      d0(c, i);
  };
  (l(t, (c) => o.footRestraint(c, a)), l(s, (c) => o.footPlate(c, a.foot.pitch, a.foot.h)));
}
export {
  I0 as band,
  $0 as bar,
  k0 as box,
  q0 as cb,
  b0 as cyl,
  T0 as hexB,
  x0 as lathe,
  w0 as plate,
  v0 as rod,
  g0 as sphere,
  L0 as sweep,
  B0 as x13dhardFeet,
  d0 as x13dhardFoot,
  M0 as x13dhardShip,
};
