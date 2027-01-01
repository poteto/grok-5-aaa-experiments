import { dq as H } from '../../x13/dense/q.js';
import {
  TAU as I,
  cl as Q,
  sm as F,
  lp as V,
  fr as $,
  rrd as U,
  cut as _,
  hexR as p0,
  grid as C,
  lathe as T,
  arc as e0,
  groove as P,
  knurl as W,
  thread as x0,
  frame as M0,
  stamp as G,
  capScrew as m0,
  box as Y,
  freeShared as n0,
  lazyOk as b0,
} from './x13dhard-geo.js';
import { Bridge as o0, surfaceAO as a0, slotted as g0 } from './hard.js';
import { x13hardScale as k0 } from './x13hard-scale.js';
import { x13hardMarks as r0 } from './x13hard-controls.js';
const B = (b, E) => Math.abs(b - E) < 6e-4,
  O = (b, E, v, z) => B(b[0], E) && B(b[1], v) && B(b[2], z),
  R = 0.256 / 112,
  Z = Math.PI / 2;
function i0(b, E, v, z) {
  const K = 2 * (b - v),
    l = 2 * (E - v),
    d = Z * v;
  let S = $(z) * (2 * K + 2 * l + 4 * d);
  for (let M = 0; M < 4; M++) {
    const m = M & 1 ? K : l,
      x = M * Z,
      e = (M === 0 || M === 3 ? 1 : -1) * (b - v),
      t = (M < 2 ? 1 : -1) * (E - v);
    if (S <= m) {
      const s = Math.round(Math.cos(x)),
        n = Math.round(Math.sin(x)),
        c = S - m;
      return [e + s * v - n * c, t + n * v + s * c, s, n];
    }
    if (((S -= m), S <= d || M === 3)) {
      const s = x + S / v,
        n = Math.cos(s),
        c = Math.sin(s);
      return [e + n * v, t + c * v, n, c];
    }
    S -= d;
  }
}
const c0 = (b, E, v, z, K, l, d, S = 0) => {
  const M = m0(d),
    m = M0(v, z, S);
  (G(b(E), M.wash, m, K, l), G(b(E), M.head, m, K, l), G(b('black'), M.sock, m, K, l));
};
function w0(b, E, v, z) {
  const K = v > 0.7,
    l = (e, t) => (K ? e : t),
    d = (e, ...t) => g0(e, ...t, { step: (I * t[1]) / l(96, 48), cs: l(6, 3), simple: !K, face: !1 }),
    S = z.seen || (() => 1),
    M = z.role || {},
    m = l(0.0017, 0.003),
    x = (e) => {
      const t = {};
      return (S('+x') > 0 && (t['+x'] = e(1)), S('-x') > 0 && (t['-x'] = e(-1)), t);
    };
  return class extends E {
    constructor(...e) {
      (super(...e), (this.K = new o0(this, 1, {})));
    }
    E(e) {
      return (e((t) => this.K.g(this.mats[t] ? t : 'steel'), this.K), this.K.flush(), this);
    }
    L(e, t, s, n = {}) {
      return (this.m(e), this.b.lathe(t, { n: l(64, 40), crease: 0.6, ...n }), this);
    }
    N() {
      return l(96, 48);
    }
    wrap(e, t) {
      const s = this.b,
        n = s.ID.length,
        c = s.m.slice();
      t();
      for (let i = n; i < s.ID.length; i++) {
        const h = s.P[i * 3] - c[9],
          r = s.P[i * 3 + 1] - c[10],
          f = s.P[i * 3 + 2] - c[11],
          a = h * c[0] + r * c[1] + f * c[2],
          o = h * c[3] + r * c[4] + f * c[5],
          p = h * c[6] + r * c[7] + f * c[8],
          u = Math.hypot(a, p) || 1,
          k = (e + 25e-5) / u;
        for (let w = 0; w < 3; w++)
          ((s.P[i * 3 + w] = c[9 + w] + c[w] * a * k + c[3 + w] * o + c[6 + w] * p * k),
            (s.N[i * 3 + w] = (c[w] * a + c[6 + w] * p) / u));
      }
      return this;
    }
    text(e, t, s, n, c, i, h) {
      const r = Math.hypot(s[0], s[2]);
      return this.axis && Math.abs(n[1]) < 0.1
        ? this.wrap(r > 0.036 ? 0.037 : r > 0.034 ? 0.035 : 0.0325, () => super.text(e, t, s, n, c, i, h))
        : super.text(e, t, s, n, c, i, h);
    }
    quad(e, t, s, n, c, i, h) {
      const r = Math.hypot(t[0], t[2]);
      return this.axis && e === 'black'
        ? this.wrap(r - 4e-4, () => super.quad(e, t, s, n, c, i, h))
        : super.quad(e, t, s, n, c, i, h);
    }
    on(e, t, s, n) {
      const c = B(e[1], 0.125) && t[2] === 1;
      return (c && (this.axis = !0), super.on(e, t, s, n), c && (this.axis = !1), this);
    }
    loft(e, t, s) {
      if (e !== 'grip' && e !== M.grip) return super.loft(e, t, s);
      const n = Math.max(...t[0].map((u) => u[0])),
        c = Math.max(...t[0].map((u) => u[2])),
        i = t[0][0][1],
        h = t[t.length - 1][0][1],
        r = Math.min(n, c, n > 0.0172 ? 0.017 : 0.014),
        f = 2 * (2 * n + 2 * c - 8 * r) + I * r,
        a = l(32, 20),
        o = Math.round(((h - i) / 0.008) * l(6, 4)),
        p = Array.from({ length: a }, (u, k) => i0(n, c, r, k / a));
      return this.E((u) =>
        C(
          u(e),
          a,
          o,
          (k, w, g, q) => {
            const A = w / o,
              L = V(i, h, A),
              N = 1 + (A > 0.85 ? (A - 0.85) * 1.5 : 0),
              [D, X, J, j] = p[k],
              d0 = Math.abs($(L / 0.008 + 0.5) - 0.5) * 0.008,
              u0 = F(-0.072, -0.064, L) * (1 - F(0.066, 0.074, L)),
              t0 = u0 * (1 - F(6e-4, 0.0024, d0)),
              f0 = Math.abs(j) > 0.9 ? 1 - F(3e-4, 0.0012, Math.abs(D)) : 0,
              s0 = Math.max(0.0012 * t0, 6e-4 * f0);
            ((g[0] = D * N - J * s0),
              (g[1] = L),
              (g[2] = X * N - j * s0),
              (g[3] = (q / a) * f),
              (g[4] = L),
              (g[5] = t0 * 0.6));
          },
          { wrap: !0, hint: (k, w, g) => [k, 0, g] },
        ),
      );
    }
    box(e, t, s, n) {
      const c = e === 'satin' || e === M.body,
        i = (h, r, f = {}) => this.E((a) => Y(a(e), t, s, h, r, { fine: m, seg: l(4, 2), ...f }));
      if (c && O(s, 0.07, 0.06, 0.15))
        return i(
          0.006,
          x(() => ({
            maxd: 0.003,
            dark: 0.6,
            su: [
              [-0.0235, -0.004],
              [0.004, 0.0235],
            ],
            sv: [
              [-0.067, -0.057],
              [-0.053, -0.043],
              [-0.009, 0.001],
              [0.007, 0.017],
              [0.039, 0.049],
              [0.052, 0.067],
            ],
            d: (r, f) => {
              const a = U(f + 0.026, r, 0.026, 0.013, 0.006),
                o = U(f - 0.028, r, 0.02, 0.013, 0.006),
                p = Math.min(a, o);
              let u = 0;
              if (p < 0 && ((u = _(p, 0.0029, 0.003)), a < 0)) {
                const g = U(f + 0.026, r, 0.0198, 0.0081, 0.0024);
                u = Math.min(u, 0.0029 - 0.0014 * F(4e-4, -8e-4, g));
              }
              const k = Math.abs(f - 0.0545);
              k < 0.0014 && (u = Math.max(u, 9e-4 * F(0.0014, 5e-4, k) * F(0.024, 0.021, Math.abs(r))));
              const w = Math.hypot(Math.abs(r) - 0.018, Math.abs(f) - 0.062);
              return (w < 0.0046 && (u = Math.max(u, _(w - 0.0046, 0.0016, 7e-4))), u);
            },
          })),
        );
      if (c && O(s, 0.062, 0.04, 0.1))
        return i(
          0.006,
          x(() => ({
            maxd: 0.002,
            dark: 0.8,
            su: [[-0.008, 0.01]],
            sv: [
              [-0.039, -0.029],
              [0.029, 0.039],
            ],
            d: (r, f) => _(U(r - 0.001, Math.abs(f) - 0.034, 0.007, 0.0035, 0.0035), 0.0018, 0.0012),
          })),
        );
      if (e === 'gloss' && O(s, 0.058, 0.046, 0.102)) {
        const h = {
            maxd: 0.002,
            su: [[-0.021, 0.021]],
            sv: [[-0.015, 0.015]],
            d: (a, o) =>
              0.0016 *
              F(0.02, 0.016, Math.abs(a)) *
              F(0.014, 0.01, Math.abs(o)) *
              F(0.2, 0.8, 0.5 + 0.5 * Math.cos((o / 0.009) * I)),
          },
          f = {
            ...x(() => ({
              maxd: 0.0012,
              dark: 0.7,
              fine: 5e-4,
              coarse: 0.05,
              su: [[-0.0165, -0.0135]],
              sv: [],
              d: (a) => 8e-4 * F(0.0011, 3e-4, Math.abs(a + 0.015)),
            })),
            '+z': h,
            '-z': h,
            '-y': {
              maxd: 0.003,
              su: [[-0.036, -0.014]],
              sv: [[-0.015, 0.015]],
              d: (a, o) => _(U(a + 0.025, o, 0.01, 0.014, 0.004), 0.003),
            },
          };
        return i(0.008, f, { round: !0, seg: l(4, 3) });
      }
      return c && O(s, 0.057, 0.02, 0.101)
        ? (i(
            0.004,
            x(() => ({
              maxd: 0.002,
              su: [[-0.006, 0.006]],
              sv: [[-0.017, 0.017]],
              d: (r, f) => _(U(f, r, 0.0155, 0.0052, 0.004), 0.0018, 8e-4),
            })),
          ),
          this.E((r) => {
            for (const f of [1, -1]) {
              if (S(f > 0 ? '+x' : '-x') <= 0) continue;
              const a = (k) => f * (0.0285 + k);
              Y(r('black'), [a(-0.0012), -0.088, 0.02], [0.0012, 0.0104, 0.031], 5e-4, {}, { round: !0, seg: 1 });
              const o = l(64, 32),
                p = [
                  [0, -0.001, 0.5],
                  [0, 0.0014, 0.1],
                  [4e-4, 0.0021, 0],
                  [0.0014, 0.0022, 0],
                  [0.0019, 0.0016, 0.2],
                  [0.002, -0.001, 0.7],
                ];
              C(
                r('anod'),
                o,
                p.length - 1,
                (k, w, g) => {
                  const [q, A, L] = p[w],
                    [N, D] = i0(0.016 - q, 0.00575 - q, 0.0045 - q, k / o);
                  ((g[0] = a(A)), (g[1] = -0.088 + D), (g[2] = 0.02 + N), (g[3] = N), (g[4] = D), (g[5] = L));
                },
                { wrap: !0, hint: () => [f, 0, 0] },
              );
              const u = {
                maxd: 0.001,
                fine: l(8e-4, 0.0014),
                su: [[-0.0025, 0.0025]],
                sv: [[-0.007, 0.007]],
                d: (k, w) =>
                  9e-4 *
                  F(0.0024, 0.0018, Math.abs(k)) *
                  F(0.0011, 5e-4, Math.abs(w - 0.005 * Q(Math.round(w / 0.005), -1, 1))),
              };
              Y(
                r('steel'),
                [a(6e-4), -0.088, 0.02],
                [0.004, 0.0068, 0.026],
                0.0012,
                { [f > 0 ? '+x' : '-x']: u },
                { round: !0, seg: 3 },
              );
            }
          }))
        : e === 'anod' && O(s, 0.026, 0.018, 0.03)
          ? i(
              0.003,
              x(() => ({
                maxd: 0.0015,
                fine: l(8e-4, 0.0014),
                d: (h, r) =>
                  0.0015 *
                  F(0.0016, 8e-4, Math.abs($(r / 0.006 + 0.25) - 0.5) * 0.006) *
                  F(0.006, 0.0045, Math.abs(h)) *
                  F(0.013, 0.011, Math.abs(r)),
              })),
            )
          : c && O(s, 0.044, 0.03, 0.064)
            ? i(
                0.005,
                x(() => ({ maxd: 0.002, d: (h, r) => _(U(h + 0.002, r, 0.005, 0.018, 0.004), 0.002) })),
              )
            : e === 'paint' && O(s, 0.002, 0.026, 0.05)
              ? i(6e-4, {}, { seg: 1 })
              : e === 'anod' && O(s, 0.064, 0.003, 0.102)
                ? i(8e-4, {})
                : e === 'gloss' && O(s, 0.054, 0.03, 0.004)
                  ? i(0.001, {}, { round: !0 })
                  : super.box(e, t, s, n);
    }
    cyl(e, t, s, n, c = 20, i) {
      const h = n - s,
        r = l(72, 32);
      if (e === 'slots' || (B(t, 0.037) && B(s, 0.06))) {
        k0(this, t, s);
        const a = (I * t) / 12;
        return this.E((o, p) => {
          const u = o(e);
          (T(
            u,
            [[t - 0.006, s, 0.6], [t - 0.0028, s, 0.1], [t, s + 0.0028], ...P(t, 0.0776, 7e-4, 7e-4), [t, 0.0786]],
            r,
          ),
            d(p, e, t, 0.0786, 0.0985, 12, s + 0.0195, n - 0.0062, a * 0.28, 0.0044, 0.0024),
            T(u, [[t, 0.0985], ...P(t, 0.1002, 6e-4, 6e-4), [t, n - 0.0026], [t - 0.0026, n], [t - 0.006, n, 0.6]], r));
        });
      }
      if (e === 'slots2' || (B(t, 0.035) && B(s, 0.109))) {
        r0(this, 'mode', t, s + 0.0078);
        const a = (I * t) / 12,
          o = 8e-4,
          p = 0.1334,
          u = 0.1374;
        return this.E((k, w) => {
          const g = k(e);
          (T(
            g,
            [
              [t - 0.006, s, 0.6],
              [t - 0.0028, s, 0.1],
              [t, s + 0.0028],
              [t, 0.1208],
            ],
            r,
          ),
            d(w, e, t, 0.1208, 0.1328, 12, 0.1213, 0.1324, a * 0.28, 0.004, 0.0022),
            T(
              g,
              [
                [t, 0.1328],
                [t, p - 3e-4],
                [t - o, p, 0.6],
                [t - o, u, 0.6],
              ],
              r,
            ),
            W(g, t, p, u, 64, R * 2, o, { v0: p - R * 0.125, top: 0.2, dark: 0.6 }),
            T(
              g,
              [
                [t - o, u, 0.6],
                [t, u + 4e-4],
                [t, n - 0.002],
                [t - 0.002, n],
                [t - 0.006, n, 0.6],
              ],
              r,
            ));
        });
      }
      if (e === 'flute' || (B(t, 0.019) && B(s, 0.176))) {
        const a = (I * t) / 20;
        return this.E((o, p) => {
          const u = o(e),
            k = l(60, 30);
          (T(u, [[t - 0.002, s, 0.4], [t, s + 0.002], ...P(t, s + 0.003, 5e-4, 5e-4), [t, s + 0.004]], k),
            d(p, e, t, s + 0.004, n - 0.005, 20, s + 0.0045, n - 0.0055, a * 0.36, 0.002, a * 0.3),
            T(
              u,
              [
                [t, n - 0.005],
                ...P(t, n - 0.004, 5e-4, 5e-4),
                [t, n - 0.003],
                [t - 0.003, n],
                [0.012, n],
                [0.011, n - 0.001, 0.5],
                [0, n - 0.001, 0.5],
              ],
              k,
            ));
        });
      }
      if (e === 'knurl')
        return this.E((a) => {
          const o = a(e),
            p = 0.001;
          (T(
            o,
            [
              [t - p, s, 0.6],
              [t - p, n - 0.0018, 0.6],
            ],
            32,
          ),
            W(o, t, s, n - 0.0018, 20, (I * t) / 20, p, { v0: s }),
            T(
              o,
              [
                [t - p, n - 0.0018, 0.5],
                [t, n - 0.0014],
                [t - 0.0014, n],
                [0, n],
              ],
              l(64, 32),
            ));
        });
      if (B(t, 0.028) && B(s, -0.108))
        return this.E((a) => {
          if (
            (T(
              a(e),
              [
                [0, s + 0.002, 0.4],
                [0.006, s + 0.002, 0.4],
                [0.0065, s + 0.0026, 0.8],
                [0.0075, s + 0.0026, 0.8],
                [0.008, s + 0.002, 0.4],
                [0.012, s + 0.002, 0.5],
                [0.013, s],
                [0.024, s],
                ...e0(0.025, s + 0.003, 0.003, -Z, 0, 5),
                ...P(t, s + 0.0055, 7e-4, 7e-4),
                [t, n],
                [0, n],
              ],
              l(96, 48),
            ),
            S('-z') > 0)
          )
            for (let o = 0; o < 4; o++) {
              const p = (o / 4) * I;
              c0(a, 'anod', [Math.cos(p) * 0.02, s, Math.sin(p) * 0.02], [0, -1, 0], 0.002, 0.0014, v, o);
            }
        });
      if (e === 'rubber')
        return this.E((a) =>
          T(
            a(e),
            [
              [t * 1.25, s, 0.5],
              [t * 1.25, s + 8e-4],
              [t, s + 0.001, 0.4],
              [t, n - 0.0015],
              ...e0(t - 0.0015, n - 0.0015, 0.0015, 0, Z, 5),
              [t * 0.5, n - 2e-4],
              [0, n - 6e-4, 0.2],
            ],
            l(28, 16),
          ),
        );
      if (h < 0.008 && t > 0.02)
        return this.E((a) => {
          const o = a(e);
          (T(
            o,
            [
              [t - 0.004, s, 0.7],
              [t - 0.0012, s + 3e-4, 0.8],
            ],
            r,
          ),
            x0(o, t, s + 3e-4, n - 3e-4, 0.0016, 0.0011, l(48, 24), { per: l(6, 2) }),
            T(
              o,
              [
                [t - 0.0012, n - 3e-4, 0.8],
                [t - 0.004, n, 0.7],
              ],
              r,
            ));
        });
      const f = i || Math.min(t * 0.12, h * 0.25, 0.003);
      return this.E((a) =>
        T(
          a(e),
          [
            [0, s],
            [t - f, s],
            [t, s + f],
            [t, n - f],
            [t - f, n],
            [0, n],
          ],
          l(40, 24),
        ),
      );
    }
    lathe(e, t, s = 24, n = {}) {
      const c = l(72, 32);
      if (t.length === 5 && B(t[1][1], -0.1)) {
        const i = t[2][0];
        return this.E((h) =>
          T(
            h(e),
            [
              [0, -0.1],
              [0.026, -0.1],
              [0.029, -0.098],
              [0.0312, -0.094],
              [i, -0.09],
              [i, 0.04],
              ...P(i, 0.042, 0.002, 0.0012),
              [i, 0.05],
              [0.0315, 0.053],
              [0.03, 0.056],
            ],
            c,
          ),
        );
      }
      if (t.length === 5 && B(t[0][1], 0.14)) {
        const i = (a) => {
            const o = Q((a - 0.15) / 0.02);
            return a > 0.17
              ? a < 0.173
                ? V(0.0215, 0.0205, (a - 0.17) / 0.003)
                : V(0.0205, 0.02, (a - 0.173) / 0.003)
              : V(0.031, 0.0215, o * o * (3 - 2 * o) * 0.6 + o * 0.4);
          },
          h = (a, o, p, u = 0, k = 0) =>
            Array.from({ length: p + 1 }, (w, g) => {
              const q = V(a, o, g / p);
              return [i(q) - u, q, k];
            }),
          r = (a) => [
            [i(a - 7e-4), a - 7e-4],
            [i(a - 2e-4) - 8e-4, a - 2e-4, 0.9],
            [i(a + 2e-4) - 8e-4, a + 2e-4, 0.9],
            [i(a + 7e-4), a + 7e-4],
          ];
        return (
          this.E((a) => {
            const o = a(e),
              p = l(64, 32);
            (T(
              o,
              [
                [0.028, 0.14],
                [0.028, 0.151],
                [0.0305, 0.1515],
                ...h(0.152, 0.1594, l(8, 4)),
                ...r(0.1602),
                ...h(0.161, 0.169, 6, 0.001, 0.6),
                ...r(0.1698),
                ...h(0.1706, 0.176, 5),
                [0, 0.176],
              ],
              p,
            ),
              W(o, i, 0.161, 0.169, l(64, 40), l(R * 2, 0.006), 0.001, { v0: 0.04, top: 0.25, dark: 0.4 }));
            const u = 0.0325;
            T(
              a('anod'),
              [
                [0.027, 0.1405, 0.7],
                [u - 0.0012, 0.1405, 0.5],
                [u, 0.1417],
                ...P(u, 0.1428, 5e-4, 5e-4),
                ...P(u, 0.1512, 5e-4, 5e-4),
                [u, 0.1523],
                [u - 0.0015, 0.1538],
                [0.027, 0.1538, 0.6],
              ],
              c,
            );
            for (let k = 0; k < 6; k++) {
              const w = (k / 6) * I + 0.26,
                g = Math.cos(w),
                q = Math.sin(w),
                A = a('steel'),
                L = A.n;
              Y(
                A,
                [3e-4, 0, 0],
                [0.0038, 0.01, 0.007],
                0.001,
                {
                  '+x': {
                    maxd: 0.001,
                    fine: l(8e-4, 0.0014),
                    d: (N, D) =>
                      8e-4 *
                      F(8e-4, 3e-4, Math.abs(N - 0.0028 * Q(Math.round(N / 0.0028), -1, 1))) *
                      F(0.0026, 0.002, Math.abs(D)),
                  },
                },
                { skip: ['-x'] },
              );
              for (let N = L * 3; N < A.n * 3; N += 3) {
                const D = A.P[N] + u,
                  X = A.P[N + 2],
                  J = A.N[N],
                  j = A.N[N + 2];
                ((A.P[N] = D * g - X * q),
                  (A.P[N + 1] += 0.147),
                  (A.P[N + 2] = D * q + X * g),
                  (A.N[N] = J * g - j * q),
                  (A.N[N + 2] = J * q + j * g));
              }
            }
          }),
          r0(this, 'ratchet', 0.0325, 0.147),
          this
        );
      }
      if (s === 12 && t.length === 6 && !z.sleeved) {
        const i = t[0][1],
          h = t[2][1],
          r = t[1][0],
          f = t[3][0],
          a = t[4][1];
        return this.E((o) => {
          const p = o(e),
            u = l(64, 32);
          (T(
            p,
            [
              [0.009, i],
              [0.0115, i + 0.004],
              [r, i + 0.01],
              [r, i + 0.014],
              [r - 8e-4, i + 0.0145, 0.6],
              [r - 8e-4, i + 0.0255, 0.6],
              [r, i + 0.026],
              ...P(r, i + 0.028, 0.001, 8e-4),
              [r, h - 0.0015],
              [r - 0.0015, h],
              [f + 0.0012, h],
              [f, h - 0.0015, 0.4],
            ],
            u,
          ),
            W(p, r, i + 0.0145, i + 0.0255, 24, (I * r) / 24, 8e-4, { v0: i }),
            T(
              o('gun'),
              [
                [f * 1.02, h - 0.0015, 0.4],
                [f * 1.02, a, 1],
                [0, a, 1],
              ],
              6,
            ));
        });
      }
      return super.lathe(e, t, s, n);
    }
    screw(e, t, s = 0.003, n = 'steel') {
      const c = Math.abs(t[0]) > 0.9 && Math.abs(e[0]) > 0.034;
      if (c && S(t[0] > 0 ? '+x' : '-x') <= 0) return super.screw(e, t, s, n);
      const i = c ? [e[0] - t[0] * 0.0016, e[1], e[2]] : e;
      return this.E((h) => c0(h, n, i, t, s * 1.1, c ? 0.0026 : s * 0.65, v, e[1] * 900 + e[2] * 700));
    }
    pipe(e, t, s, n = s * 3) {
      return (this.m(e), this.b.tube(b.fillet(t, n, l(10, 6)), s, { n: l(20, 12), smooth: !1 }), this);
    }
    disc(e, t, s, n, c = 16, i = 0) {
      return e === 'lamp' || e === 'lampOff'
        ? (this.on([t[0] - s[0] * 5e-4, t[1] - s[1] * 5e-4, t[2] - s[2] * 5e-4], s, () =>
            this.E((h) =>
              T(
                h('anod'),
                [
                  [n * 1.25, 0, 0.5],
                  [n * 1.25, 0.0015],
                  [n * 1.1, 0.0022],
                  [n * 1.02, 0.0022],
                  [n, 0.0018, 0.3],
                  [n, 5e-4, 0.7],
                ],
                l(64, 32),
              ),
            ),
          ),
          b.Kit.prototype.disc.call(this, e, t, s, n, l(48, 24), 0.0012))
        : super.disc(e, t, s, n, l(32, 16), i);
    }
  };
}
function y(b, E, v, z, K, l) {
  const d = l.study,
    S = w0(b, v(b, 1, { ...l, role: d.role }), K, l),
    M = new S(z.name, 0, 7);
  E.pgt(M, { ext: d.ext, round: d.round, lamp: d.lamp, number: d.number });
  const m = M.build({ ao: !1 });
  if (m.parts.some((i) => !z.parts.some((h) => h.name === i.name))) return null;
  const x = m.mesh,
    e = x.positions,
    t = x.normals,
    s = z.mesh,
    n = new Uint8Array(e.length / 3);
  let c = null;
  for (const i of m.parts) {
    const h = z.parts.find((a) => a.name === i.name),
      r = a0(s, s.indices.subarray(h.start, h.start + h.count), 0.015),
      f = new Map();
    for (let a = i.start; a < i.start + i.count; a++) {
      const o = x.indices[a];
      if (n[o]) continue;
      n[o] = 1;
      const p = e[o * 3],
        u = e[o * 3 + 1],
        k = e[o * 3 + 2],
        w = t[o * 3],
        g = t[o * 3 + 1],
        q = t[o * 3 + 2],
        A =
          ((Math.round(p * 150) + 128) * 256 + Math.round(u * 150) + 128) * 4096 +
          (Math.round(k * 150) + 128) * 8 +
          (w > 0.3) +
          2 * (g > 0.3) +
          4 * (q > 0.3);
      let L = f.get(A);
      L === void 0 &&
        ((L = r(p, u, k, w, g, q)),
        L < 0 && ((c ||= a0(s, s.indices, 0.015)), (L = c(p, u, k, w, g, q)), L < 0 && (L = 1)),
        f.set(A, L));
      const N = x.edges[o];
      x.ao[o] = L * (N > 79 && N < 83 ? 1 - 0.25 * (N - 80) : 1);
    }
  }
  return m;
}
const l0 = (b, E, v, z, K, l) => {
    const d = new Map(b.parts.map((x) => [x, x.dense])),
      S = b.parts.find((x) => x.dense?.levels);
    if (!S) return !1;
    const { levels: M, ...m } = S.dense;
    l(b, [[E, 0], ...(v ? [[v, z]] : [])], {
      ...m,
      inside: [0, 0.125, 0],
      measure: !1,
      reduce: 'levels',
      morph: !1,
      shadow: m.shadow === 'base' ? 'coarse' : m.shadow,
    });
    for (const x of b.parts) {
      const e = d.get(x);
      if (!e?.levels) {
        delete x.dense;
        continue;
      }
      x.dense = H.src('hard', {
        ...x.dense,
        levels: [...x.dense.levels, ...e.levels.map((t, s) => ({ ...t, error: s ? Math.max(t.error, K * 1.5) : K }))],
      });
    }
    return !0;
  },
  v0 = (b, E, v, z) => {
    let K = null,
      l = 0;
    const d = b.parts.filter((M) => M.dense?.levels),
      S = (M) => {
        l <= 0 && ((K = E()), n0(), (l = d.length));
        const m = K?.parts.find((e) => e.name === M),
          x = m ? z(K, m) : null;
        return (--l <= 0 && (K = null), x);
      };
    for (const M of b.parts)
      if (M.dense?.levels) {
        const { levels: m, ...x } = M.dense;
        M.dense = H.src('hard', {
          ...x,
          measure: !1,
          reduce: 'levels',
          morph: !1,
          levels: m.map((e, t) => ({ ...e, error: t ? Math.max(e.error, v * 1.5) : v })),
          lazy: { build: () => S(M.name), error: v, triangles: Math.ceil(M.count * 4) + 4e3 },
        });
      }
  },
  h0 = new WeakSet();
async function z0(b, E, v) {
  if (!(!H.has('hard') || E.proof || E.inline))
    try {
      const z = b.items.filter((M) =>
        M.model?.parts?.some?.((m) => m.dense?.group === 'lodhard-tool' || m.dense?.group === 'lodhard-sleeve'),
      );
      if (!z.length) return;
      const [K, l, d] = await Promise.all([
          import('../../gear/kit.js'),
          import('../../gear/tools.js'),
          import('./tool.js'),
        ]),
        S = b.items.some((M) => M.model?.meta?.gear === 'close-socket');
      for (const M of z) {
        const m = M.model;
        if (h0.has(m)) continue;
        h0.add(m);
        const x = v(b, M, 0.2);
        if (!x.views.length) continue;
        if (m.meta?.gear === 'close-socket') {
          E0(K, m, d.attachLevels);
          continue;
        }
        if (x.pixel > 0.002) continue;
        const e = m.parts.find((r) => r.dense)?.dense.bias ?? 1,
          t = Q(x.pixel * e * 0.6, 4e-4, 0.0012),
          s = {};
        for (const [r, f, a] of [
          ['+x', 0, 1],
          ['-x', 0, -1],
          ['+y', 1, 1],
          ['-y', 1, -1],
          ['+z', 2, 1],
          ['-z', 2, -1],
        ])
          s[r] =
            E.all ||
            x.views.some(
              (o) =>
                ((o.pos[f] - (f === 1 ? 0.1 : 0)) * a) / (Math.hypot(o.pos[0], o.pos[1] - 0.1, o.pos[2]) || 1) > -0.05,
            )
              ? 1
              : 0;
        const n = () => {
          const r = d.studyTool(K, l, m);
          return r?.exact ? { sleeved: S, study: r, seen: (f) => s[f] ?? 1 } : null;
        };
        if (b0()) {
          v0(
            m,
            () => {
              const r = n();
              return r && y(K, l, d.denseToolKit, m, 1, r);
            },
            t,
            d.partMesh,
          );
          continue;
        }
        const c = n();
        if (!c) continue;
        const i = y(K, l, d.denseToolKit, m, 1, c),
          h = i && y(K, l, d.denseToolKit, m, 0.5, c);
        (n0(), !(!i || !h) && l0(m, i, h, t * 0.45, t, d.attachLevels));
      }
    } catch {}
}
function E0(b, E, v) {
  if (H.has('hard'))
    try {
      const z = E.parts.find((M) => M.name !== 'gear-black' && M.name !== 'gear-yellow'),
        K = z.gear || z.name.replace(/^gear-/, ''),
        l = z.bounds.min[2],
        d = z.bounds.max[2] - 0.038;
      l0(
        E,
        ((M) => {
          const m = M > 0.7,
            x = new b.Kit(E.name, 0, 7),
            e = new o0(x, 1, {});
          x.on(
            [0, 0, 0],
            [0, 0, 1],
            () => {
              const s = e.g(K),
                n = 40,
                c = 0.0105;
              (T(
                s,
                [
                  [0, l],
                  [0.0098, l],
                  [c, l + 0.001],
                  ...P(c, l + 0.0055, 0.0015, 8e-4),
                  [c, d - 0.016],
                  [c - 8e-4, d - 0.0155, 0.6],
                  [c - 8e-4, d - 0.0055, 0.6],
                  [c, d - 0.005],
                  ...P(c, d - 0.0025, 0.0015, 8e-4),
                  [c, d + 0.004],
                  [0.012, d + 0.006],
                ],
                n,
              ),
                W(s, c, d - 0.0155, d - 0.0055, 20, (I * c) / 20, 8e-4, { v0: d }));
              const i = [
                  [0.006, 0.0132],
                  [0.0068, 0.0142],
                  [0.0076, 0.0152],
                  [0.0082, 0.016],
                  [0.0358, 0.016],
                  [0.0364, 0.0152],
                  [0.0372, 0.0142],
                  [0.038, 0.0132],
                ],
                h = m ? 10 : 4;
              for (let r = 0; r < 6; r++)
                C(
                  s,
                  h,
                  i.length - 1,
                  (f, a, o) => {
                    const p = ((r + f / h) / 6) * I,
                      [u, k] = i[a],
                      w = 0.0155 * p0(p),
                      g = Math.min(w, k),
                      q = Math.cos(p),
                      A = Math.sin(p),
                      L = ((r + 0.5) / 6) * I;
                    ((o[0] = g * q),
                      (o[1] = d + u),
                      (o[2] = -g * A),
                      (o[3] = p * 0.015),
                      (o[4] = u),
                      w > k
                        ? ((o[6] = q * 0.78), (o[7] = u < 0.02 ? -0.62 : 0.62), (o[8] = -A * 0.78))
                        : ((o[6] = Math.cos(L)), (o[7] = 0), (o[8] = -Math.sin(L))));
                  },
                  { given: !0, flip: !1 },
                );
              (T(
                s,
                [
                  [0.012, d + 0.006],
                  [0.0132, d + 0.006],
                ],
                n,
              ),
                T(
                  s,
                  [
                    [0.0132, d + 0.038],
                    [0.011, d + 0.038],
                    [0.0102, d + 0.0368, 0.6],
                    [0.0102, d + 0.026, 1],
                  ],
                  n,
                ),
                e.flush(),
                x.box('black', [0.0095, (l + d) / 2, 0], [0.006, d - l - 0.008, 0.009], 0),
                x.box('yellow', [-0.0095, (l + d) / 2, 0], [0.006, d - l - 0.008, 0.009], 0),
                x.box('black', [0.0135, d + 0.022, 0], [0.005, 0.024, 0.012], 0),
                x.box('yellow', [-0.0135, d + 0.022, 0], [0.005, 0.024, 0.012], 0));
            },
            [0, -1, 0],
          );
          const t = x.build({ ao: !1 });
          for (let s = 0; s < t.mesh.ao.length; s++) {
            const n = t.mesh.edges[s];
            n > 79 && n < 83 && (t.mesh.ao[s] = 1 - 0.25 * (n - 80));
          }
          return t;
        })(1),
        null,
        0,
        5e-4,
        v,
      );
    } catch {}
}
async function L0(b, E, v) {
  if (!(!H.has('hard') || /^wide/.test(b.shot || '')))
    try {
      (await z0(b, E, v), await (await import('../../ship/x13dhard-ship.js')).x13dhardFeet(b));
    } catch {}
}
export { L0 as x13dhardMain, z0 as x13dhardTools };
