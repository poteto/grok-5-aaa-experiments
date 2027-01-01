const v = Math.PI * 2,
  D = (n, t = 0, a = 1) => (n < t ? t : n > a ? a : n),
  ct = (n, t, a) => {
    const e = D((a - n) / (t - n));
    return e * e * (3 - 2 * e);
  },
  at = (n, t, a) => n + (t - n) * a,
  F = (n) => n - Math.floor(n),
  G = () => ({ P: [], N: [], U: [], A: [], E: [], I: [], n: 0 }),
  R = (n, t, a) => {
    const e = Math.hypot(n, t, a) || 1;
    return [n / e, t / e, a / e];
  },
  J = (n, t) => [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]],
  lt = (n, t, a, e, b) => {
    const h = Math.abs(n) - a + b,
      p = Math.abs(t) - e + b;
    return Math.hypot(Math.max(h, 0), Math.max(p, 0)) + Math.min(Math.max(h, p), 0) - b;
  },
  Mt = (n, t, a = 0.0012) => {
    if (n >= 0) return 0;
    const e = D(-n / a);
    return t * (e < 0.2 ? e * 0.9 : 0.18 + 0.82 * (1 - (1 - (e - 0.2) / 0.8) ** 2.2));
  },
  ht = (n) => 0.8660254 / Math.cos((F(n / (Math.PI / 3)) * Math.PI) / 3 - Math.PI / 6);
function ot(n, t, a, e, b, h, p, M, i, r = 0) {
  return (n.P.push(t, a, e), n.N.push(b, h, p), n.U.push(M, i), n.A.push(1 - 0.5 * r), n.E.push(r), n.n++);
}
function K(n, t, a, e, b) {
  const h = t[0],
    p = t[1],
    M = t[2],
    i = t[3] || M;
  let r = R(...J([M[0] - h[0], M[1] - h[1], M[2] - h[2]], [i[0] - p[0], i[1] - p[1], i[2] - p[2]]));
  const c = r[0] * a[0] + r[1] * a[1] + r[2] * a[2] < 0;
  c && (r = [-r[0], -r[1], -r[2]]);
  const s = n.n;
  for (let l = 0; l < t.length; l++)
    ot(n, t[l][0], t[l][1], t[l][2], r[0], r[1], r[2], e ? e[l][0] : t[l][0], e ? e[l][1] : t[l][1], b ? b[l] : 0);
  const m = (l, P, o) => (c ? n.I.push(s + l, s + o, s + P) : n.I.push(s + l, s + P, s + o));
  (m(0, 1, 2), t.length > 3 && m(0, 2, 3));
}
function X(n, t, a, e, { wrap: b = !1, given: h = !1, hint: p, flip: M } = {}) {
  const i = t + 1,
    r = n.n,
    c = [0, 0, 0, 0, 0, 0, 0, 1, 0],
    s = n.P,
    m = n.N;
  for (let P = 0; P <= a; P++)
    for (let o = 0; o <= t; o++)
      ((c[5] = 0), e(b && o === t ? 0 : o, P, c, o), ot(n, c[0], c[1], c[2], c[6], c[7], c[8], c[3], c[4], c[5]));
  const l = (P, o) => (r + o * i + P) * 3;
  if (M === void 0) {
    let P = 0;
    for (let o = 0; o < 16; o++) {
      const f = Math.min(t - 1, (F(o * 0.618 + 0.3) * t) | 0),
        d = Math.min(a - 1, (F(o * 0.382 + 0.45) * a) | 0),
        u = l(f, d),
        I = l(f + 1, d),
        x = l(f + 1, d + 1),
        A = l(f, d + 1),
        g = J(
          [s[x] - s[u], s[x + 1] - s[u + 1], s[x + 2] - s[u + 2]],
          [s[A] - s[I], s[A + 1] - s[I + 1], s[A + 2] - s[I + 2]],
        ),
        N = h ? [m[u], m[u + 1], m[u + 2]] : p(s[u], s[u + 1], s[u + 2], f, d);
      P += g[0] * N[0] + g[1] * N[1] + g[2] * N[2];
    }
    M = P < 0;
  }
  for (let P = 0; P < a; P++)
    for (let o = 0; o < t; o++) {
      const f = r + P * i + o,
        d = f + i + 1;
      M ? n.I.push(f, d, f + 1, f, f + i, d) : n.I.push(f, f + 1, d, f, d, f + i);
    }
  if (!h) {
    const P = M ? -1 : 1;
    for (let o = 0; o <= a; o++) {
      const f = Math.max(0, o - 1),
        d = Math.min(a, o + 1);
      for (let u = 0; u <= t; u++) {
        let I = u - 1,
          x = u + 1;
        b ? (I < 0 && (I = t - 1), x > t && (x = 1)) : ((I = Math.max(0, I)), (x = Math.min(t, x)));
        let A = l(I, o),
          g = l(x, o);
        if (Math.abs(s[A] - s[g]) + Math.abs(s[A + 1] - s[g + 1]) + Math.abs(s[A + 2] - s[g + 2]) < 1e-9) {
          const C = o ? o - 1 : 1;
          ((A = l(I, C)), (g = l(x, C)));
        }
        const N = l(u, f),
          S = l(u, d),
          B = s[g] - s[A],
          _ = s[g + 1] - s[A + 1],
          T = s[g + 2] - s[A + 2],
          k = s[S] - s[N],
          z = s[S + 1] - s[N + 1],
          y = s[S + 2] - s[N + 2],
          O = _ * y - T * z,
          U = T * k - B * y,
          w = B * z - _ * k,
          E = P / (Math.hypot(O, U, w) || 1),
          j = l(u, o);
        ((m[j] = O * E), (m[j + 1] = U * E), (m[j + 2] = w * E));
      }
    }
  }
  return r;
}
function et(n, t, a = 64, { crease: e = 0.8, shape: b } = {}) {
  const h = [];
  let p = 0;
  const M = [0];
  for (let c = 0; c < t.length - 1; c++) {
    const s = t[c + 1][0] - t[c][0],
      m = t[c + 1][1] - t[c][1],
      l = Math.hypot(s, m) || 1e-9;
    (h.push([m / l, -s / l]), M.push((p += l)));
  }
  const i = Math.max(...t.map((c) => c[0]));
  let r = 0;
  for (; r < h.length;) {
    let c = r + 1;
    for (; c < h.length && h[c - 1][0] * h[c][0] + h[c - 1][1] * h[c][1] > e;) c++;
    (X(
      n,
      a,
      c - r,
      (s, m, l, P) => {
        const o = r + m,
          f = (s / a) * v,
          d = Math.cos(f),
          u = Math.sin(f),
          I = t[o];
        let x = 0,
          A = 0;
        (o > r && ((x += h[o - 1][0]), (A += h[o - 1][1])), o < c && ((x += h[o][0]), (A += h[o][1])));
        const g = Math.hypot(x, A) || 1;
        ((x /= g), (A /= g));
        const N = b ? b(I[0], f, o, I[1]) : I[0];
        ((l[0] = N * d),
          (l[1] = I[1]),
          (l[2] = -N * u),
          (l[3] = (P / a) * v * i),
          (l[4] = M[o]),
          (l[5] = I[2] || 0),
          (l[6] = x * d),
          (l[7] = A),
          (l[8] = -x * u));
      },
      { wrap: !0, given: !0, flip: !1 },
    ),
      (r = c));
  }
}
const ft = (n, t, a, e, b, h = 4, p = 0) =>
    Array.from({ length: h + 1 }, (M, i) => {
      const r = at(e, b, i / h);
      return [n + a * Math.cos(r), t + a * Math.sin(r), p];
    }),
  ut = (n, t, a, e) => [
    [n, t - a],
    [n - e * 0.7, t - a * 0.45, 0.6],
    [n - e, t - a * 0.2, 0.9],
    [n - e, t + a * 0.2, 0.9],
    [n - e * 0.7, t + a * 0.45, 0.6],
    [n, t + a],
  ];
function pt(n, t, a, e, b, h, p, { v0: M = 0, u0: i = 0, top: r = 0.25, dark: c = 0.8, skip: s } = {}) {
  const m = typeof t == 'function' ? t : () => t,
    l = m((a + e) / 2),
    P = (d, u, I) => {
      const x = (d / b) * v,
        A = D(u * h + M, a, e),
        g = m(A) - p * (1 - I);
      return [g * Math.cos(x), A, -g * Math.sin(x)];
    },
    o = Math.floor(((a - M) / h) * 2) - 1,
    f = Math.ceil(((e - M) / h) * 2) + 1;
  for (let d = o; d <= f; d++)
    for (let u = 0; u < b; u++) {
      const I = u + (d & 1) * 0.5 + 0.5 + i,
        x = d * 0.5,
        A = x * h + M;
      if (A < a - h * 0.25 || A > e + h * 0.25) continue;
      const g = F(I / b) * v,
        N = [Math.cos(g), 0, -Math.sin(g)];
      if (s && s(g, A)) continue;
      const S = [
          [0.5, 0],
          [0, 0.5],
          [-0.5, 0],
          [0, -0.5],
        ],
        B = S.map(([k, z]) => P(I + k, x + z, 0)),
        _ = S.map(([k, z]) => P(I + k * r, x + z * r, 1)),
        T = (k) => [((I + S[k][0]) / b) * v * l, (x + S[k][1]) * h + M];
      for (let k = 0; k < 4; k++) {
        const z = (k + 1) & 3;
        K(n, [B[k], B[z], _[z], _[k]], N, [T(k), T(z), T(z), T(k)], [c, c, 0, 0]);
      }
      K(n, _, N, [T(0), T(1), T(2), T(3)]);
    }
}
function mt(n, t, a, e, b, h, p = 64, { inside: M = !1, per: i = 6 } = {}) {
  const r = (e - a) / b,
    c = Math.ceil((r + 1) * i),
    s = M ? -1 : 1,
    m = [0, 0.12, 0.88, 1, 0.88, 0.12],
    l = [0, 0.08, 0.42, 0.5, 0.58, 0.92];
  X(
    n,
    p,
    c,
    (P, o, f, d) => {
      const u = d / p,
        I = u * v,
        x = o % 6,
        A = Math.floor(o / 6) + (i === 6 ? l[x] : (o % i) / i),
        g = i === 6 ? m[x] : 1 - Math.abs(((o % i) / i) * 2 - 1),
        N = D(a + (A + u - 1) * b, a, e),
        S = ct(0, b * 0.8, Math.min(N - a, e - N)),
        B = t - s * h * (1 - g * S);
      ((f[0] = B * Math.cos(I)),
        (f[1] = N),
        (f[2] = -B * Math.sin(I)),
        (f[3] = u * v * t),
        (f[4] = N),
        (f[5] = (1 - g) * 0.8));
    },
    { flip: M },
  );
}
const H = new Map(),
  xt = () => H.clear(),
  dt = () => !!globalThis[Symbol.for('of.lod')]?.halves?.core?.rigid && globalThis.__cfg?.lod?.rigid !== !1;
function rt(n, t) {
  let a = H.get(n);
  return (a || H.set(n, (a = t(G()))), a);
}
function bt(n, t, a = 0) {
  const e = R(...t),
    b = Math.abs(e[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let h = R(...J(b, e)),
    p = J(h, e);
  if (a) {
    const M = Math.cos(a),
      i = Math.sin(a),
      r = h.map((c, s) => c * M + p[s] * i);
    ((p = p.map((c, s) => c * M - h[s] * i)), (h = r));
  }
  return [h, e, p, n];
}
function It(n, t, a, e = 1, b = e) {
  const [h, p, M, i] = a,
    r = n.n,
    c = t.P,
    s = t.N;
  for (let m = 0; m < t.n; m++) {
    const l = c[m * 3] * e,
      P = c[m * 3 + 1] * b,
      o = c[m * 3 + 2] * e,
      f = s[m * 3],
      d = s[m * 3 + 1],
      u = s[m * 3 + 2];
    (n.P.push(
      i[0] + h[0] * l + p[0] * P + M[0] * o,
      i[1] + h[1] * l + p[1] * P + M[1] * o,
      i[2] + h[2] * l + p[2] * P + M[2] * o,
    ),
      n.N.push(h[0] * f + p[0] * d + M[0] * u, h[1] * f + p[1] * d + M[1] * u, h[2] * f + p[2] * d + M[2] * u),
      n.U.push(t.U[m * 2] * e, t.U[m * 2 + 1] * e),
      n.A.push(t.A[m]),
      n.E.push(t.E[m]));
  }
  n.n += t.n;
  for (let m = 0; m < t.I.length; m++) n.I.push(r + t.I[m]);
}
function Pt(n = 1) {
  return rt('cap' + n, () => {
    const t = G(),
      a = G(),
      e = G(),
      b = n > 0.7 ? 24 : 12;
    et(
      e,
      [
        [1.38, -0.1, 0.6],
        [1.38, 0.12, 0.2],
        [1.33, 0.17],
        [1, 0.17, 0.5],
      ],
      b,
    );
    const h =
      n > 0.7 ? (M, i, r) => (r === 1 || r === 2 ? M * (1 - 0.025 * (Math.round((i / v) * b) & 1)) : M) : void 0;
    et(
      t,
      [
        [0.95, 0.17, 0.5],
        [1, 0.22, 0.2],
        [1, 0.86],
        [0.95, 0.95],
        [0.86, 1],
        [0.62, 1],
      ],
      b,
      { shape: h },
    );
    const p = n > 0.7 ? 12 : 6;
    X(
      t,
      p,
      1,
      (M, i, r) => {
        const c = (M / p) * v,
          s = i ? 0.56 * ht(c) : 0.62,
          m = Math.cos(c),
          l = Math.sin(c);
        ((r[0] = s * m),
          (r[1] = i ? 0.9 : 1),
          (r[2] = -s * l),
          (r[3] = r[0]),
          (r[4] = r[2]),
          (r[5] = i * 0.4),
          (r[6] = -m * 0.6),
          (r[7] = 0.8),
          (r[8] = l * 0.6));
      },
      { wrap: !0, given: !0, flip: !1 },
    );
    for (let M = 0; M < 6; M++) {
      const i = (M / 6) * v,
        r = i + v / 6,
        c = (m, l) => [0.56 * Math.cos(m), l, -0.56 * Math.sin(m)],
        s = [-Math.cos(i + 0.52), 0, Math.sin(i + 0.52)];
      (K(a, [c(i, 0.9), c(r, 0.9), c(r, 0.35), c(i, 0.35)], s, null, [0.5, 0.5, 1, 1]),
        K(a, [c(i, 0.35), c(r, 0.35), [0, 0.2, 0]], [0, 1, 0], null, [1, 1, 1]));
    }
    return { head: t, sock: a, wash: e };
  });
}
function At(n, t, a, e, b, h, p = 24, M = 8) {
  const i = Math.ceil(h * p);
  X(
    n,
    M,
    i,
    (r, c, s) => {
      const m = c / i,
        l = m * h * v,
        P = (r / M) * v,
        o = Math.cos(l),
        f = Math.sin(l),
        d = Math.cos(P),
        u = Math.sin(P),
        I = at(e + a, b - a, m),
        x = t + a * d;
      ((s[0] = x * o),
        (s[1] = I + a * u),
        (s[2] = -x * f),
        (s[3] = m * h * v * t),
        (s[4] = P * a),
        (s[5] = D(0.3 - d * 0.6)),
        (s[6] = o * d),
        (s[7] = u),
        (s[8] = -f * d));
    },
    { wrap: !0, given: !0 },
  );
}
function it(n, t, a, e, b) {
  const h = [n];
  let p = n;
  for (; p < t - 1e-7;) {
    let M = e;
    for (const [i, r, c = a] of b)
      p >= i - 1e-7 && p < r - 1e-7 ? (M = Math.min(M, c)) : i > p && (M = Math.min(M, i - p));
    ((p = Math.min(t, p + Math.max(M, a * 0.5))), t - p < a * 0.5 && (p = t), h.push(p));
  }
  return h;
}
function gt(n, t, a, e, b = {}, { fine: h = 0.001, coarse: p = 0.02, seg: M = 3, round: i = !1, skip: r = [] } = {}) {
  const c = a.map((o) => o / 2);
  e = Math.min(e, ...c.map((o) => o * 0.95));
  const s = [],
    m = e,
    l = (o) => {
      const f = Math.tan(o);
      if (i) {
        const u = e / Math.hypot(f, 1);
        return [f * u, u];
      }
      const d = Math.min(e, m / (f + 1));
      return [f * d, d];
    },
    P = i
      ? Array.from({ length: M + 1 }, (o, f) => ((f / M) * Math.PI) / 4)
      : [0, Math.atan(0.04), Math.atan(0.1), Math.PI / 4];
  for (const o of P) {
    const [f, d] = l(o),
      u = i ? o : (D(Math.tan(o) / 0.1) * Math.PI) / 4;
    s.push([f, d, Math.sin(u), Math.cos(u), Math.tan(o)]);
  }
  for (let o = 0; o < 3; o++)
    for (const f of [1, -1]) {
      const d = (f > 0 ? '+' : '-') + 'xyz'[o];
      if (r.includes(d)) continue;
      const u = (o + 1) % 3,
        I = (o + 2) % 3,
        x = b[d],
        A = c[u] - e,
        g = c[I] - e,
        N = (y, O) => {
          const U = x ? it(-y, y, x.fine || h, x.coarse || p, O || [[-y, y]]) : [-y, y];
          return [
            ...s
              .slice(1)
              .reverse()
              .map((w) => [-y - w[0], w]),
            ...U.map((w) => [w, s[0]]),
            ...s.slice(1).map((w) => [y + w[0], w]),
          ];
        },
        S = N(A, x?.su),
        B = N(g, x?.sv),
        _ = x?.maxd || 0.002,
        T = x?.dark ?? 1,
        k = (x?.fine || h) * 0.5,
        z = f < 0;
      X(
        n,
        S.length - 1,
        B.length - 1,
        (y, O, U) => {
          const [w, E] = S[y],
            [j, C] = B[O];
          let Q = e - Math.min(E[1], C[1]),
            V = E[2] * Math.sign(w),
            Y = C[2] * Math.sign(j),
            tt = Math.min(E[3], C[3]),
            Z = 0,
            nt = w,
            st = j;
          if (E[4] && C[4]) {
            const L = E[4],
              W = C[4],
              q = i ? e / Math.hypot(L, W, 1) : Math.min(e, m / (L + W + 1));
            ((nt = Math.sign(w) * (A + L * q)), (st = Math.sign(j) * (g + W * q)), (Q = e - q));
          }
          if (x) {
            Z = x.d(w, j);
            const L = (x.d(w + k, j) - x.d(w - k, j)) / (2 * k),
              W = (x.d(w, j + k) - x.d(w, j - k)) / (2 * k);
            ((V += L), (Y += W));
          }
          const $ = 1 / Math.hypot(V, Y, tt);
          ((U[o] = t[o] + f * (c[o] - Q - Z)),
            (U[u] = t[u] + nt),
            (U[I] = t[I] + st),
            (U[6 + o] = f * tt * $),
            (U[6 + u] = V * $),
            (U[6 + I] = Y * $),
            (U[3] = z ? j + c[I] : w + c[u]),
            (U[4] = z ? w + c[u] : j + c[I]),
            (U[5] = D(Z / _) * T));
        },
        { given: !0, flip: f < 0 },
      );
    }
}
export {
  v as TAU,
  ft as arc,
  gt as box,
  G as bucket,
  Pt as capScrew,
  D as cl,
  Mt as cut,
  K as facet,
  F as fr,
  bt as frame,
  xt as freeShared,
  X as grid,
  ut as groove,
  ht as hexR,
  pt as knurl,
  et as lathe,
  dt as lazyOk,
  at as lp,
  lt as rrd,
  rt as shared,
  ct as sm,
  it as spans,
  At as spring,
  It as stamp,
  mt as thread,
  ot as vert,
};
