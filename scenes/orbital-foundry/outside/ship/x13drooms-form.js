import * as k from './kit.js';
import * as F from './fine.js';
import * as PR from './profile.js';
import { stripU } from './x13rooms-tag.js';
const { G, TAU, PI, clamp, lerp, lerp3, smooth, add, sub, mul, madd, norm, cross, dot, dist, T, M, RY, X, Y, Z } = k;
const { sin, cos, abs, min, max, sqrt, exp, hypot, round, floor } = Math;
const gs = (x, w) => exp(-(x * x) / (w * w));
/*                                                                                */
class Kit2 extends F.Fine {
  constructor(fill, remap) {
    super(5, 0);
    this.fill = fill;
    this.remap = remap;
    this.only = 0;
    this.inst = [];
  }
  g(m) {
    const g = super.g(m);
    if (g.j) return g;
    g.j = new Uint32Array(3072);
    g.nj = 0;
    g.K = this;
    g.tri = function (a, b, c) {
      const n = this.ni;
      G.Geo.prototype.tri.call(this, a, b, c);
      if (this.ni > n) {
        if (this.K.only !== 1) this.mid(this.i[n], this.i[n + 1], this.i[n + 2]);
        if (this.K.only === 2) this.ni = n;
      }
    };
    g.mid = function (a, b, c) {
      if (this.nj + 3 > this.j.length) {
        const J = new Uint32Array(this.j.length * 2);
        J.set(this.j);
        this.j = J;
      }
      this.j[this.nj++] = a;
      this.j[this.nj++] = b;
      this.j[this.nj++] = c;
    };
    return g;
  }
  /*                                                             */
  each(fn) {
    for (const q of [0, 1]) {
      this.only = q + 1;
      this.q = q;
      this.fine = !q;
      fn(q);
    }
    this.only = 0;
    this.q = 0;
    this.fine = true;
  }
  bolt(c, r, n = Y) {
    this.inst.push([
      G.mmul(this.xf.m || G.I4(), G.mmul(G.frameY(n, c, abs(n[0]) < 0.9 ? X : Z), RY(c[0] * 91 + c[2] * 57))),
      r,
    ]);
  }
}
/*                                                                          */
function grid(g, nu, nv, fn, out, wrap = false, su = 2, sv = 2) {
  const W = nu + 1,
    b = g.nv,
    Q = new Float64Array(W * (nv + 1) * 6);
  for (let j = 0, o = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++, o += 6) {
      const p = fn(i, j);
      for (let c = 0; c < 6; c++) Q[o + c] = p[c] || 0;
    }
  const fixed = Array.isArray(out),
    M4 = g.m;
  g._growV(W * (nv + 1));
  const V = g.v;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const o = (j * W + i) * 6,
        w = wrap && (i === 0 || i === nu);
      const a = (j * W + (w ? nu - 1 : max(0, i - 1))) * 6,
        c = (j * W + (w ? 1 : min(nu, i + 1))) * 6,
        d = (max(0, j - 1) * W + i) * 6,
        e = (min(nv, j + 1) * W + i) * 6;
      const ux = Q[c] - Q[a],
        uy = Q[c + 1] - Q[a + 1],
        uz = Q[c + 2] - Q[a + 2],
        vx = Q[e] - Q[d],
        vy = Q[e + 1] - Q[d + 1],
        vz = Q[e + 2] - Q[d + 2];
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const l = sqrt(nx * nx + ny * ny + nz * nz),
        h = fixed ? out : out(i, j, Q[o], Q[o + 1], Q[o + 2]);
      if (l < 1e-13) [nx, ny, nz] = h;
      else {
        const s = (nx * h[0] + ny * h[1] + nz * h[2] < 0 ? -1 : 1) / l;
        nx *= s;
        ny *= s;
        nz *= s;
      }
      const x = Q[o],
        y = Q[o + 1],
        z = Q[o + 2],
        t = g.nv++ * 16;
      if (M4) {
        V[t] = M4[0] * x + M4[4] * y + M4[8] * z + M4[12];
        V[t + 1] = M4[1] * x + M4[5] * y + M4[9] * z + M4[13];
        V[t + 2] = M4[2] * x + M4[6] * y + M4[10] * z + M4[14];
        V[t + 3] = M4[0] * nx + M4[4] * ny + M4[8] * nz;
        V[t + 4] = M4[1] * nx + M4[5] * ny + M4[9] * nz;
        V[t + 5] = M4[2] * nx + M4[6] * ny + M4[10] * nz;
      } else {
        V[t] = x;
        V[t + 1] = y;
        V[t + 2] = z;
        V[t + 3] = nx;
        V[t + 4] = ny;
        V[t + 5] = nz;
      }
      V[t + 6] = Q[o + 4];
      V[t + 7] = Q[o + 5];
      V[t + 13] = clamp(Q[o + 3], 0, 1);
    }
  let s = 0;
  const n0 = g.ni,
    only = g.K.only;
  g.K.only = 1;
  for (let t = 0; t < nu * nv && abs(s) < 4; t += max(1, ((nu * nv) / 23) | 0)) {
    const a = b + ((t / nu) | 0) * W + (t % nu),
      n = g.ni;
    g.tri(a, a + 1, a + W + 1);
    if (g.ni > n) {
      s += g.i[n + 1] === a + 1 ? 1 : -1;
      g.ni = n;
    }
  }
  g.K.only = only;
  g.ni = n0;
  g._growI(nu * nv * 6);
  for (let l = 0; l < 2; l++) {
    if (only && only !== l + 1) continue;
    const du = l ? su : 1,
      dv = l ? sv : 1;
    for (let j = 0; j < nv; j += dv)
      for (let i = 0; i < nu; i += du) {
        const i1 = min(nu, i + du),
          j1 = min(nv, j + dv),
          a = b + j * W + i,
          c = b + j * W + i1,
          d = b + j1 * W + i1,
          e = b + j1 * W + i;
        const u = s < 0 ? d : c,
          v = s < 0 ? c : d,
          w = s < 0 ? d : e,
          x = s < 0 ? e : d;
        if (l) {
          g.mid(a, u, v);
          g.mid(a, x, w);
        } else {
          const I = g.i,
            o = g.ni;
          I[o] = a;
          I[o + 1] = u;
          I[o + 2] = v;
          I[o + 3] = a;
          I[o + 4] = x;
          I[o + 5] = w;
          g.ni = o + 6;
        }
      }
  }
}
/*                                                  */
const turn = (K, m, P, n = 32, crease = 0.5) => K.each((q) => F.turn(K.g(m), P, q ? max(8, n >> 1) : n, { crease }));
/*                                                                                             */
function sweep(K, m, P, side, sec, { crease = 0.4, caps = true, closed = true, flip = false } = {}) {
  K.each((q) => {
    const Q = q && P.length > 8 ? P.filter((_, i) => !(i & 1) || i === P.length - 1) : P,
      n = Q.length;
    const Tg = Q.map((_, i) => norm(sub(Q[min(n - 1, i + 1)], Q[max(0, i - 1)]))),
      U = Tg.map((t) => norm(cross(side, t))),
      S = [0];
    for (let i = 1; i < n; i++) S.push(S[i - 1] + dist(Q[i - 1], Q[i]));
    const map = (i, a, b) => madd(madd(Q[i], side, a), U[i], b);
    F.sweepP(K, m, sec, n, map, (i, a, b) => add(mul(side, a), mul(U[i], b)), { closed, crease, us: S, flip });
    if (caps && closed)
      for (const e of [0, n - 1]) capF(K.g(m), sec, (a, b) => map(e, a, b), e ? Tg[e] : mul(Tg[e], -1));
  });
}
/*                                                                   */
function bar(w, d, c = min(w, d) * 0.3, gr = 0) {
  const x = w / 2,
    y = d / 2,
    h = [
      [x, -y + c],
      [x, y - c],
      [x - c, y],
    ];
  if (gr) {
    const a = (x - c) * 0.5,
      e = min(gr, c) * 0.8;
    h.push([a + e, y], [a, y - gr, 0.6], [-a, y - gr, 0.6], [-a - e, y]);
  }
  return [...h, ...h.map((p) => [-p[0], -p[1], p[2]])];
}
/*                                      */
function blk(K, m, sx, sy, sz, c, ch = min(0.006, min(sx, sy, sz) * 0.28)) {
  K.each((q) =>
    F.slabY(K, m, F.rrect(sx, sz, ch, q ? 1 : 2, c[0], c[2]), c[1] - sy / 2, c[1] + sy / 2, ch, {
      bot: true,
      nb: 1,
      crease: 0.9,
    }),
  );
}
const plate = (K, m, P, y0, y1, ch = 0.004, r = 0.008) =>
  K.each((q) => F.slabY(K, m, F.fillet(P, r, q ? 1 : 4), y0, y1, ch, { nb: 1, bot: true }));
const cheek = (K, m, P, x, t, ch = 0.003, r = 0.008) =>
  K.at(M(T(x, 0, 0), RY(PI / 2)), () => K.each((q) => F.slabZ(K, m, F.fillet(P, r, q ? 1 : 4), t, ch, 0, { nb: 1 })));
/*                                                                   */
function lip(
  K,
  m,
  loop,
  Fm,
  Nm,
  w,
  h,
  pr = [
    [0, -0.3 * h, 0.4],
    [0, 0.4 * h],
    [0.6 * h, h],
    [w - 0.6 * h, h],
    [w, 0.4 * h],
    [w, -0.3 * h, 0.4],
  ],
) {
  const Q = F.ccw(loop);
  const O = F.inset(Q, -1);
  K.each((q) => {
    const idx = Q.map((_, i) => i).filter((i) => !q || !(i & 1));
    F.sweepP(
      K,
      m,
      pr,
      idx.length,
      (s, a, b) => {
        const i = idx[s];
        return Fm(Q[i][0] + (O[i][0] - Q[i][0]) * a, Q[i][1] + (O[i][1] - Q[i][1]) * a, b);
      },
      (s, a, b) => {
        const i = idx[s],
          dx = O[i][0] - Q[i][0],
          dy = O[i][1] - Q[i][1];
        return Nm(dx * a, dy * a, b);
      },
      { loop: true, crease: 0.4, flip: true },
    );
  });
}
/*                                                     */
function capF(g, P, at3, n) {
  let a = 0,
    b = 0;
  for (const p of P) {
    a += p[0] / P.length;
    b += p[1] / P.length;
  }
  const v = (a, b) => F.V(g, at3(a, b), n, a, b),
    c = v(a, b),
    R = P.map((p) => v(p[0], p[1]));
  R.forEach((r, i) => g.tri(c, r, R[(i + 1) % R.length]));
}
const dense2 = (P, st = 0.05) =>
  P.flatMap((a, i) => {
    const b = P[(i + 1) % P.length],
      n = max(1, Math.ceil(hypot(b[0] - a[0], b[1] - a[1]) / st));
    return Array.from({ length: n }, (_, j) => [lerp(a[0], b[0], j / n), lerp(a[1], b[1], j / n)]);
  });

const near = (L, s) => {
  let d = 9;
  for (const c of L) d = min(d, abs(s - c));
  return d;
};
/*                                          */
function samp(W, f) {
  const x = clamp(f, 0, 1) * W.n,
    i = min(W.n - 1, floor(x)),
    t = x - i,
    L = (A) => lerp3(A[i], A[i + 1], t),
    Tg = norm(L(W.F.T)),
    N0 = L(W.F.N),
    N = norm(madd(N0, Tg, -dot(N0, Tg)));
  return { p: L(W.P), T: Tg, N, B: cross(Tg, N), i, t };
}
function harness(K, { W, C, cab, r, hh, hw, seed, tie, more, loops }) {
  const holds = [...C, ...[...(more?.hold || []), ...loops].map((t) => t * W.L)].sort((a, b) => a - b);
  const stops = [0.02, ...holds, W.L - 0.02],
    ties = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const l = stops[i + 1] - stops[i],
      n = l < (cab.length > 8 ? 0.1 : 0.16) ? 0 : max(1, round(l / 0.24));
    for (let j = 0; j < n; j++) ties.push(stops[i] + (l * (j + 0.5)) / n);
  }
  const n = max(8, round(W.L / 0.011)) & ~1,
    S = Array.from({ length: n + 1 }, (_, j) => samp(W, j / n)),
    nc = cab.length;
  const R = cab.map((c) => c.ri * 0.97);
  const O = S.map((s, j) => {
    const sl = (j / n) * W.L,
      dh = near(holds, sl),
      dt = near(ties, sl),
      open = smooth(0.02, 0.09, dh) * smooth(0.01, 0.06, dt) * smooth(0, 0.08, min(sl, W.L - sl));
    const o = cab.map((c) => {
        const d = sub(lerp3(c.Q[s.i], c.Q[s.i + 1], s.t), s.p);
        return [dot(d, s.N), dot(d, s.B)];
      }),
      o0 = o.map((v) => v.slice()),
      keep = smooth(0, 0.1, min(sl, W.L - sl));
    const gap = 1.03 + 0.2 * open,
      lim = 1.05 + 0.2 * open;
    for (let it = 0; it < 8; it++) {
      for (let a = 0; a < nc; a++)
        for (let b = a + 1; b < nc; b++) {
          let dx = o[b][0] - o[a][0],
            dy = o[b][1] - o[a][1];
          const d = hypot(dx, dy) || 1e-4,
            want = (R[a] + R[b]) * gap;
          if (d >= want) continue;
          const p = ((want - d) / d) * 0.35;
          o[a][0] -= dx * p;
          o[a][1] -= dy * p;
          o[b][0] += dx * p;
          o[b][1] += dy * p;
        }
      for (let a = 0; a < nc; a++) {
        const A = max(0.006, hh * lim + r * 0.5 - R[a]),
          B = max(0.006, hw * lim + r * 0.5 - R[a]),
          e = hypot(o[a][0] / A, o[a][1] / B);
        if (e > 1) {
          const f = lerp(1, 1 / e, 0.6 - 0.4 * open);
          o[a][0] *= f;
          o[a][1] *= f;
        }
      }
    }
    return o.map((v, a) => [lerp(o0[a][0], v[0], keep), lerp(o0[a][1], v[1], keep)]);
  });
  for (let it = 0; it < 6; it++)
    for (let j = 1; j < n; j++)
      for (let a = 0; a < nc; a++)
        for (let c = 0; c < 2; c++) O[j][a][c] = (O[j - 1][a][c] + 2 * O[j][a][c] + O[j + 1][a][c]) / 4;
  const pos = (j, u, v, w = 0) => {
    const { p, N, B, T } = S[j];
    return [
      p[0] + N[0] * u + B[0] * v + T[0] * w,
      p[1] + N[1] * u + B[1] * v + T[1] * w,
      p[2] + N[2] * u + B[2] * v + T[2] * w,
      0,
      0,
      0,
    ];
  };
  const dv = (seed % 7) * 0.37;
  cab.forEach(({ m, i }, a) => {
    const ns = R[a] > 0.012 ? 24 : 16,
      du = 1000 + 10 * (i % 16),
      pinch = S.map((_, j) => 1 - 0.07 * gs(near(ties, (j / n) * W.L), 0.014)),
      o = [0, 0, 0, 0, 0, 0],
      h = [0, 0, 0];
    const ring = Array.from({ length: ns + 1 }, (_, q) => [
      cos((q / ns) * TAU),
      sin((q / ns) * TAU),
      du + (q / ns) * TAU * R[a],
    ]);
    const nb = O.map((L) => {
      const [u, v] = L[a],
        r = [];
      for (let b = 0; b < nc; b++) if (b !== a && hypot(L[b][0] - u, L[b][1] - v) < R[b] + 2 * R[a]) r.push(b);
      return r;
    });
    grid(
      K.g(m),
      ns,
      n,
      (q, j) => {
        const [cu, cv, tu] = ring[q],
          rr = R[a] * pinch[j],
          L = O[j],
          x = L[a][0] + cu * rr,
          y = L[a][1] + cv * rr,
          { p, N, B } = S[j];
        let cv2 = 0;
        for (const b of nb[j]) {
          const dx = L[b][0] - x,
            dy = L[b][1] - y,
            d = sqrt(dx * dx + dy * dy) - R[b];
          if (d < rr) cv2 = max(cv2, 1 - max(0, d) / rr);
        }
        o[0] = p[0] + N[0] * x + B[0] * y;
        o[1] = p[1] + N[1] * x + B[1] * y;
        o[2] = p[2] + N[2] * x + B[2] * y;
        o[3] = cv2 * 0.5;
        o[4] = tu;
        o[5] = (j / n) * W.L + dv;
        return o;
      },
      (q, j) => {
        const [cu, cv] = ring[q],
          { N, B } = S[j];
        h[0] = N[0] * cu + B[0] * cv;
        h[1] = N[1] * cu + B[1] * cv;
        h[2] = N[2] * cu + B[2] * cv;
        return h;
      },
      true,
      2,
      1,
    );
  });
  const cord = 'webG',
    cr = clamp(r * 0.23, 0.0024, 0.0034);
  for (const s of ties) {
    const j = round((s / W.L) * n),
      m = 40,
      H = [];
    const sup = Array.from({ length: m }, (_, q) => {
      const an = (q / m) * TAU,
        cu = cos(an),
        cv = sin(an);
      let b = -1;
      for (let a = 0; a < nc; a++) b = max(b, O[j][a][0] * cu + O[j][a][1] * cv + R[a] * 0.93);
      return b;
    });
    for (let q = 0; q < m; q++) {
      let best = 9;
      for (let e = -8; e <= 8; e++) best = min(best, sup[(q + e + m) % m] / cos((e / m) * TAU));
      H.push(best);
    }
    const hull = (an) => {
      const f = (an / TAU - floor(an / TAU)) * m,
        i = floor(f) % m;
      return lerp(H[i], H[(i + 1) % m], f - floor(f));
    };
    const seg = 32,
      g = K.g(cord),
      wd = cr * 2.8,
      pr = [
        [-1, -0.3, 0.7],
        [-0.95, 0.6, 0.2],
        [-0.66, 1, 0],
        [-0.42, 0.9, 0.2],
        [-0.33, 0.45, 0.9],
        [-0.24, 0.9, 0.2],
        [0, 1.05, 0],
        [0.24, 0.9, 0.2],
        [0.33, 0.45, 0.9],
        [0.42, 0.9, 0.2],
        [0.66, 1, 0],
        [0.95, 0.6, 0.2],
        [1, -0.3, 0.7],
      ];
    const rad = (an) => add(mul(S[j].N, cos(an)), mul(S[j].B, sin(an)));
    grid(
      g,
      seg,
      pr.length - 1,
      (i, q) => {
        const an = (i / seg) * TAU,
          [w, h, c] = pr[q],
          rr = hull(an) + h * cr * 1.5,
          p = pos(j, cos(an) * rr, sin(an) * rr, w * wd);
        return [p[0], p[1], p[2], c, an * 0.04, w * wd];
      },
      (i, q) => add(rad((i / seg) * TAU), mul(S[j].T, pr[q][0] * 0.8)),
      true,
      2,
      2,
    );
    const an = -0.7 + 0.25 * sin(s * 50),
      d = rad(an),
      p = pos(j, cos(an) * (hull(an) + cr * 1.2), sin(an) * (hull(an) + cr * 1.2));
    K.at(G.frameY(d, p, S[j].T), () => {
      for (const e of [-1, 1])
        K.at(M(T(e * cr * 0.7, 0, e * cr * 0.6), M(RY(e * 0.7), G.S(1.5, 0.8, 1))), () =>
          turn(
            K,
            cord,
            [
              [0, -cr, 0.7],
              [cr * 1.4, -cr * 0.5, 0.5],
              [cr * 1.6, cr * 0.4],
              [cr * 1.1, cr * 1.2],
              [0, cr * 1.4],
            ],
            16,
            1.2,
          ),
        );
      for (const e of [-1, 1])
        sweep(
          K,
          cord,
          k.spline(
            [
              [0, cr * 0.3, 0],
              [e * cr * 2.5, cr * 0.2, e * cr * 0.8],
              [e * cr * 4.5, -cr * 0.6, e * cr * 1.6],
            ],
            3,
          ),
          Z,
          bar(cr * 1.5, cr * 0.8, cr * 0.3),
          { crease: 1 },
        );
    });
  }
}

const arc = (y, hh, hw, a0, a1, n = 32) =>
  k.arr(n + 1, (t) => {
    const a = lerp(a0, a1, t);
    return [0, y + sin(a) * hh, cos(a) * hw];
  });
/*                                                    */
function stand(K, m, w, e, hw, y0, top, y1, lx) {
  plate(
    K,
    m,
    [
      [-w, -e - 0.035],
      [w, -e - 0.035],
      [w, e + 0.035],
      [-w, e + 0.035],
    ],
    y0,
    y0 + 0.013,
    0.004,
    0.01,
  );
  for (const s of [-1, 1]) K.bolt([0, y0 + 0.013, s * (e + 0.02)], min(0.008, w * 0.3));
  if (top - y0 > 0.02)
    for (const s of [-1, 1]) {
      const P = [
        [-e - 0.008, y0 + 0.01],
        [e + 0.008, y0 + 0.01],
        [hw * 0.85, top + 0.005],
        [-hw * 0.85, top + 0.005],
      ];
      cheek(K, m, P, s * lx, 0.01, 0.003);
      const cy = (y0 + top) / 2 + 0.005,
        Q = P.map((p) => [p[0] * 0.62, cy + (p[1] - cy) * 0.6]);
      cheek(K, 'pntD', Q, s * (lx + 0.0045), 0.002, 0.0005, 0.006);
    }
  blk(K, m, lx * 2 + 0.016, y1 - top + 0.014, e * 2 + 0.008, [0, (top - 0.014 + y1) / 2, 0], 0.005);
}
function saddle(K, [p, d, hw, hh, y0 = 0, { m = 'millS', band = 'webK', w = 0.04 } = {}]) {
  K.at(k.frameX(norm([d[0], 0, d[2]]), Y, [p[0], 0, p[2]]), () => {
    const top = p[1] - hh * 0.7,
      e = hw + 0.006,
      R = hh + 0.005;
    stand(K, m, w * 0.8, e, hw, y0, top, p[1] + hh * 0.25, w * 0.4);
    const P = [[0, top, -e], ...arc(p[1], R, e, PI, 0), [0, top, e]];
    sweep(K, band, P, X, bar(w * 0.9, 0.012, 0.0045, 0.0035));
    blk(K, 'mill', w * 1.15, 0.014, 0.03, [0, p[1] + R + 0.008, 0], 0.0045);
    K.bolt([0, p[1] + R + 0.015, 0], 0.007);
  });
}
function restraint(
  K,
  [p, d, hw, hh, y0, { w = 0.05, m = 'millD', strap = 'mill', grip = 'pntY', legs = true, t = 1 } = {}],
) {
  K.at(k.frameX(norm([d[0], 0, d[2]]), Y, [p[0], 0, p[2]]), () => {
    const e = hw + 0.006 * t,
      top = p[1] - hh * 0.75;
    if (legs) stand(K, m, w * 0.85, e, hw, y0, top, p[1] - hh * 0.1, w * 0.35);
    const a0 = legs ? -0.3 : -PI / 2,
      a1 = legs ? PI + 0.3 : PI * 1.5;
    sweep(K, 'rubber', arc(p[1], hh + 0.003 * t, hw + 0.003 * t, a0, a1), X, bar(w * 1.3, 0.009 * t, 0.0035 * t), {
      crease: 0.9,
    });
    sweep(
      K,
      strap,
      arc(p[1], hh + 0.0105 * t, hw + 0.0105 * t, a0, a1),
      X,
      bar(w * 1.05, 0.013 * t, 0.0045 * t, 0.004 * t),
    );
    const yc = p[1] + hh + 0.014 * t,
      L = min(0.06, hw * 1.1),
      G2 = min(0.045, hw * 0.8);
    blk(K, 'millK', w * 0.95, 0.013 * t, L, [0, yc + 0.005 * t, 0], 0.0035);
    cheek(
      K,
      grip,
      [
        [-G2 * 0.6, yc + 0.011 * t],
        [G2 * 0.6, yc + 0.011 * t],
        [G2 * 0.8, yc + 0.02 * t],
        [G2 * 0.6, yc + 0.025 * t],
        [G2 * 0.3, yc + 0.021 * t],
        [-G2 * 0.6, yc + 0.022 * t],
      ],
      0,
      w * 0.62,
      0.0025,
      0.002,
    );
    K.at(G.frameY(X, [0, yc + 0.013 * t, -hw * 0.2], Y), () => {
      const l = w * 0.58,
        r = 0.0055 * t;
      turn(
        K,
        'bright',
        [
          [0, -l],
          [r, -l],
          [r * 1.3, -l + 0.002],
          [r * 1.3, -l + 0.005],
          [r, -l + 0.006, 0.5],
          [r, l - 0.006, 0.5],
          [r * 1.3, l - 0.005],
          [r * 1.3, l - 0.002],
          [r, l],
          [0, l],
        ],
        16,
      );
    });
  });
}
function clampF(K, [W, t, hh, hw, w = 0.026]) {
  const j = clamp(round(t * W.n), 0, W.n);
  K.at(k.basis(W.F.T[j], W.F.N[j], W.F.B[j], W.P[j]), () => {
    const P = k.arr(41, (f) => [0, cos(f * TAU) * hh, sin(f * TAU) * hw]);
    const ring = (m, off, sec, cr) =>
      sweep(
        K,
        m,
        P.map((p) => {
          const l = hypot(p[1] / hh / hh, p[2] / hw / hw);
          return [0, p[1] + (p[1] / hh / hh / l) * off, p[2] + (p[2] / hw / hw / l) * off];
        }),
        X,
        sec,
        { caps: false, crease: cr },
      );
    ring('rubber', 0.001, bar(w * 1.45, 0.009, 0.0035), 0.9);
    ring('mill', 0.0075, bar(w, 0.009, 0.003, 0.0025), 0.4);
    blk(K, 'mill', w, 0.014, 0.03, [0, hh + 0.016, 0], 0.004);
    K.bolt([0, hh + 0.023, 0], 0.0075);
  });
}

/*                                                                        */
function runX(K, m, sec, x0, x1, z = 0, y = 0) {
  let hi = -1e9;
  for (const s of sec) hi = max(hi, s[1]);
  const P = (i, a, b) => [i ? x1 : x0, y + b, z + a];
  const n = max(1, round((x1 - x0) / 0.08)),
    xs = Array.from({ length: n + 1 }, (_, i) => lerp(x0, x1, i / n));
  const ci = sec.findIndex((A, i) => {
    const C = sec[i + 1];
    return C && abs(A[1] - C[1]) < 1e-6 && C[0] - A[0] > 0.02 && A[1] > hi - 1e-6;
  });
  const draw = (Q) =>
    Q.length > 1 &&
    F.sweepP(
      K,
      m,
      Q,
      n + 1,
      (i, a, b) => [xs[i], y + b, z + a],
      (i, a, b) => [0, b, a],
      { crease: 0.4, flip: true, us: xs },
    );
  if (ci < 0) draw(sec);
  else {
    draw(sec.slice(0, ci + 1));
    draw(sec.slice(ci + 1));
    const A = sec[ci][0],
      C = sec[ci + 1][0],
      u0 = stripU((C - A) / 2),
      g = K.g(m),
      b = g.nv;
    for (const x of xs) for (const a of [A, C]) g.vert(x, y + hi, z + a, 0, 1, 0, u0 + x, a - (A + C) / 2, 1, 0, 0);
    for (let i = 0; i < n; i++) g.quad(b + i * 2, b + i * 2 + 1, b + i * 2 + 3, b + i * 2 + 2);
  }
  for (const i of [0, 1]) capF(K.g(m), sec, (a, b) => P(i, a, b), [i ? 1 : -1, 0, 0]);
}
function rib(K, [m, x0, x1, z, h, w, { y = 0, holes = 0, stiff = [], t = max(0.01, w * 0.2), cap = m } = {}]) {
  const c = max(0.012, min(0.024, h * 0.16)),
    Fh = w * 0.575,
    q = w / 2,
    s = t / 2,
    ch = min(0.008, c * 0.4),
    r = min(0.01, (q - s - ch) * 0.6);
  const H =
    typeof holes === 'number'
      ? Array.from({ length: holes }, (_, i) => [lerp(x0, x1, (i + 0.5) / holes), ((x1 - x0) / holes) * 0.55])
      : holes;
  runX(
    K,
    m,
    [
      [-Fh, 0, 0.5],
      [-Fh, c - ch],
      [-Fh + ch, c],
      [-s - r, c, 0.3],
      [-s, c + r, 0.6],
      [s, c + r, 0.6],
      [s + r, c, 0.3],
      [Fh - ch, c],
      [Fh, c - ch],
      [Fh, 0, 0.5],
    ],
    x0,
    x1,
    z,
    y,
  );
  runX(
    K,
    cap,
    [
      [-s, h - c - r, 0.6],
      [-s - r, h - c, 0.4],
      [-q + ch * 0.6, h - c, 0.2],
      [-q, h - c + ch * 0.6],
      [-q, h - ch],
      [-q + ch, h],
      [q - ch, h],
      [q, h - ch],
      [q, h - c + ch * 0.6],
      [q - ch * 0.6, h - c, 0.2],
      [s + r, h - c, 0.4],
      [s, h - c - r, 0.6],
      [-s, h - c - r, 0.6],
    ],
    x0,
    x1,
    z,
    y,
  );
  const v0 = y + c,
    v1 = y + h - c,
    hh = (v1 - v0) * 0.56,
    vm = (v0 + v1) / 2;
  for (const sg of [1, -1]) {
    const Fp = (u, v, ww) => [u * sg, v, z + sg * (s + ww)],
      Np = (u, v, ww) => [u * sg, v, ww * sg];
    const L = H.map(([x, l]) => [x * sg, l]).sort((a, b) => a[0] - b[0]),
      a0 = min(x0 * sg, x1 * sg),
      a1 = max(x0 * sg, x1 * sg);
    L.forEach(([x, l], i) => {
      const u0 = i ? (L[i - 1][0] + x) / 2 : a0,
        u1 = i < L.length - 1 ? (x + L[i + 1][0]) / 2 : a1,
        ll = min(l, 2 * min(x - u0, u1 - x) - 0.02);
      const loop = dense2(F.rrect(ll, hh, hh * 0.48, 8, x, vm));
      K.each((qq) =>
        F.cut(
          K.g(m),
          Fp,
          Np,
          [u0, v0, u1, v1],
          qq ? loop.filter((_, i) => !(i & 1)) : loop,
          sg > 0
            ? [
                [0.003, 0.003],
                [0.003, t, 0.4],
              ]
            : [[0.003, 0.003]],
          { open: true },
        ),
      );
      lip(K, m, loop, Fp, Np, min(0.014, (v1 - v0 - hh) * 0.4), 0.005);
    });
  }
  for (const [x, sg] of [
    [x0, -1],
    [x1, 1],
  ])
    k.quadN(K.g(m), [x, v0, z - s], [x, v0, z + s], [x, v1, z + s], [x, v1, z - s], [sg, 0, 0]);
  for (const x of stiff)
    for (const sg of [-1, 1])
      cheek(
        K,
        m,
        [
          [s * sg, v0 - 0.003],
          [(q - 0.004) * sg, v0 - 0.003],
          [(q - 0.004) * sg, v0 + 0.02],
          [q * 0.7 * sg, vm],
          [(q - 0.004) * sg, v1 - 0.02],
          [(q - 0.004) * sg, v1 + 0.003],
          [s * sg, v1 + 0.003],
        ],
        x,
        0.014,
        0.004,
        0.01,
      );
  const land = Fh - s - r - ch;
  if (land > 0.014)
    for (let x = x0 + 0.06; x < x1 - 0.04; x += 0.16)
      if (!stiff.some((v) => abs(v - x) < 0.03))
        for (const sg of [-1, 1]) K.bolt([x, y + c, z + sg * (s + r + land / 2)], min(0.008, land * 0.32));
}
/*                                                                   */
function bezels(K, { R, hl, ph }) {
  const Fm = (s, h, w) => {
      const a = s / R,
        r = R + h;
      return [hl - w, r * cos(a) - R, r * sin(a)];
    },
    Nm = (a, b, c) => [-c, b, a];
  for (const [p, q, sc = 1] of [
    [-0.57, -0.35, 0.85],
    [-0.25, 0.08],
    [0.08, 0.25, 0.7],
    [0.35, 0.57, 0.85],
  ]) {
    const h = ph * sc;
    lip(K, 'millW', dense2(F.rrect(q - p - 0.03, h, h * 0.42, 8, (p + q) / 2, -0.04), 0.04), Fm, Nm, 0, 0, [
      [-0.006, -0.014, 0.5],
      [-0.006, -0.007, 0.1],
      [0.004, 0.003],
      [0.007, 0.003],
      [0.01, 0, 0.2],
    ]);
  }
}
/*                                                       */
export function boltShape(q) {
  const K = new Kit2(0, null),
    g = K.g('millT'),
    r = 0.008;
  K.q = q;
  K.fine = !q;
  F.turn(
    g,
    [
      [r * 1.6, 0, 0.6],
      [r * 1.6, r * 0.15],
      [r * 1.5, r * 0.25],
      [r * 1.2, r * 0.25, 0.5],
      [r * 1.3, r * 0.4],
      [r, r * 0.55, 0.3],
    ],
    q ? 10 : 24,
  );
  F.hexBody(K, g, r, r * 0.45, r * 1.4, { inner: r * 0.5 });
  F.turn(
    g,
    [
      [r * 0.5, r * 1.4],
      [r * 0.42, r * 1.25, 0.7],
      [0, r * 1.22, 0.8],
    ],
    12,
  );
  return g;
}
const FORM = { harness, saddle, restraint, clamp: clampF, rib, bezels };

const pick = (n, a, p) =>
  n === 'harness' ? a.seed === 31 || a.seed === 32 : (n !== 'rib' || a[6]?.holes) && p[0] > 0.7;
const probe = (n, a) =>
  n === 'harness'
    ? a.W.P[a.W.n >> 1]
    : n === 'clamp'
      ? a[0].P[Math.round(a[1] * a[0].n)]
      : n === 'rib'
        ? [(a[1] + a[2]) / 2, 0, a[3]]
        : Array.isArray(a)
          ? a[0]
          : [0, 0, 0];
const off = (v) => v === false || v === 0 || v === 'off' || v === 'false';
/*
 */
export function watch(K, name) {
  const c = globalThis.__cfg || {};
  if (
    name !== 'ship-bay' ||
    off(c.denseGeo) ||
    off(c.lod) ||
    off(c.dense) ||
    String(c.denseOff || '')
      .split(',')
      .includes('rooms')
  )
    return null;
  const R = { list: [] };
  let open = null;
  const snap = () => new Map([...K.b.values()].map((g) => [g, g.nv]));
  const begin = (n, a) => {
    const m = K.xf.m || G.I4();
    return pick(n, a, G.xfP(m, probe(n, a))) ? { n, a, m, own: [], s: snap() } : null;
  };
  const end = (pc) => {
    for (const g of K.b.values()) {
      const a = pc.s.get(g) || 0;
      if (g.nv > a) pc.own.push([g, a, g.nv]);
    }
    if (pc.own.length) R.list.push(pc);
  };
  const X = (K.xd = {
    cab: [],
    w(n, fn, args) {
      const pc = begin(n, [...args].slice(1));
      if (!pc) return false;
      K.xd = null;
      try {
        fn.apply(null, args);
      } finally {
        K.xd = X;
      }
      end(pc);
      return true;
    },
    h(W, hw, hh, y0, o, run) {
      let i = 0;
      const H = o.hold || [];
      const h = (K.at = (m, fn) => {
        delete K.at;
        if (i >= H.length) return K.at(m, fn);
        const j = Math.round(H[i++] * W.n),
          p = W.P[j],
          a = [
            K,
            p,
            W.F.T[j],
            hw * 1.06,
            hh * 1.08,
            typeof y0 === 'function' ? y0(p) : y0,
            {
              t: o.t || 0.7,
              w: o.w || 0.035,
              m: 'millK',
              strap: o.strap || 'millT',
              grip: o.grip || 'millG',
              legs: o.legs ?? true,
            },
          ];
        if (!X.w('restraint', () => K.at(m, fn), a)) K.at(m, fn);
        K.at = h;
      });
      try {
        run();
      } finally {
        delete K.at;
      }
      return true;
    },
    b() {
      open = snap();
      X.cab = [];
    },
    e(n, a) {
      const s = open;
      open = null;
      if (!s) return;
      a.cab = X.cab;
      const pc = begin(n, a);
      if (pc) {
        pc.s = s;
        end(pc);
      }
    },
  });
  return () => {
    K.xd = null;
    try {
      const at = new Map(),
        chunks = [],
        byKey = new Map();
      let nv = 0;
      for (const g of K.b.values())
        if (g.ni) {
          at.set(g, nv);
          nv += g.nv;
        }
      {
        const O = PR.OPENINGS[1];
        R.list.push({
          n: 'bezels',
          a: { R: PR.radius(O.x), hl: O.len / 2, ph: min(0.084, 0.068 * K.f(0.45)) },
          m: G.I4(),
          own: [],
        });
      }
      for (const pc of R.list) {
        const key = /harness|rib|bezels/.test(pc.n)
          ? pc
          : G.xfP(pc.m, probe(pc.n, pc.a))
              .map((v) => floor(v / 0.5))
              .join();
        let ch = byKey.get(key);
        if (!ch) {
          ch = { K: new Kit2(K.fill, K.remap), own: [] };
          byKey.set(key, ch);
          chunks.push(ch);
        }
        for (const [g, a, b] of pc.own) if (at.has(g)) ch.own.push(at.get(g) + a, at.get(g) + b);
        ch.K.at(pc.m, () => FORM[pc.n](ch.K, pc.a));
      }
      return { nv, chunks: chunks.map((ch) => ({ own: Int32Array.from(ch.own), ...pack(ch.K) })) };
    } catch {
      return null;
    }
  };
}
/*                                                                           */
function pack(K) {
  const L = [...K.b].filter(([, g]) => g.ni || g.nj);
  let nv = 0,
    ni = 0,
    nj = 0;
  for (const [, g] of L) {
    nv += g.nv;
    ni += g.ni;
    nj += g.nj;
  }
  const V = new Float32Array(nv * 9),
    I = new Uint32Array(ni),
    J = new Uint32Array(nj),
    parts = [];
  let vo = 0,
    io = 0,
    jo = 0;
  for (const [key, g] of L) {
    const S = g.v;
    parts.push([key, g.nv]);
    for (let i = 0; i < g.nv; i++) {
      const s = i * 16,
        d = (vo + i) * 9;
      for (let c = 0; c < 8; c++) V[d + c] = S[s + c];
      V[d + 8] = S[s + 13];
    }
    for (let i = 0; i < g.ni; i++) I[io + i] = g.i[i] + vo;
    for (let i = 0; i < g.nj; i++) J[jo + i] = g.j[i] + vo;
    vo += g.nv;
    io += g.ni;
    jo += g.nj;
  }
  return { V, I, J, parts, inst: K.inst.map(([m, r]) => [Array.from(m), r]) };
}
