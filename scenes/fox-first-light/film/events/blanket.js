import { add, sub, mul, ma, dot, len, nrm, cross, cl, ss, sat, lerp, vn3, perp, UP } from './util.js';
import { SNOW } from './snow.js';

export function layer(R, spine, prof, o = {}) {
  const S = [0];
  for (let i = 1; i < spine.length; i++) S.push(S[i - 1] + len(sub(spine[i], spine[i - 1])));
  const L = S[S.length - 1];
  if (L < 0.02) return [];
  const at = (s) => {
    let i = 0;
    while (i < S.length - 2 && S[i + 1] < s) i++;
    const u = sat((s - S[i]) / (S[i + 1] - S[i] || 1));
    return add(spine[i], mul(sub(spine[i + 1], spine[i]), u));
  };
  const N = Math.max(5, Math.round(L / (o.step || 0.016))),
    NA = o.na || 12,
    seed = R() * 50,
    rough = o.rough ?? 1,
    r = o.r || 0.004;
  const sw = o.swell || 0.09;
  const st = [];
  let X0 = null;
  for (let i = 0; i <= N; i++) {
    const u = i / N,
      s = u * L,
      p = at(s),
      e = Math.min(0.04, L * 0.3),
      T = nrm(sub(at(Math.min(L, s + e)), at(Math.max(0, s - e))));
    const steep = ss(0.6, 0.95, Math.abs(T[1]));
    let up = o.lean ? nrm(ma(UP, o.lean, steep * 1.5)) : UP;
    let X = cross(T, up);
    X = len(X) < 0.12 ? X0 || perp(T) : nrm(X);
    if (X0 && dot(X, X0) < 0) X = mul(X, -1);
    X = nrm(ma(X, T, -dot(X, T)));
    X0 = X;
    let U = nrm(cross(X, T));
    if (dot(U, up) < 0) U = mul(U, -1);
    const q = prof(u, s, p, T);
    const n1 = vn3(s / sw + seed, 1.5, 0.5) - 0.5,
      n2 = vn3((s / sw) * 0.8 + seed, 4.5, 0.5) - 0.5,
      n3 = vn3((s / sw) * 2.6 + seed, 7.5, 0.5) - 0.5;
    const run = Math.max(0.015, Math.min(L * 0.35, Math.max(q.w, q.h) * (o.fade ?? 1.1)));
    const c0 = o.open0 ? 1 : sat(s / run),
      c1 = o.open1 ? 1 : sat((L - s) / run),
      c = Math.min(c0, c1),
      cap = Math.sqrt(1 - (1 - c) * (1 - c));
    const k = 0.3 + 0.7 * cap;
    st.push({
      u,
      s,
      p,
      T,
      X,
      U,
      cap,
      h: Math.max(0.003, q.h * (1 + (n1 * 0.75 + n3 * 0.25) * rough) * k),
      w: Math.max(0.003, q.w * (1 + (n2 * 0.5 + n1 * 0.25 + n3 * 0.2) * rough) * k),
      off: n2 * q.w * 0.35 * rough,
    });
  }
  const under = o.under ?? 0.22;
  const ring = st.map((q) =>
    Array.from({ length: NA }, (_, k) => {
      const a = (k / NA) * 6.2832,
        c = Math.cos(a),
        sn = Math.sin(a);
      const fl = vn3((q.s / sw) * 1.3 + seed, c > 0 ? 2.5 : 9.5, 3.3) - 0.5,
        lip = vn3((q.s / sw) * 1.1 + seed, c > 0 ? 5.1 : 12.7, 6.1);
      const w = q.w * (1 + fl * 0.4 * rough * Math.abs(c)),
        cx = Math.sign(c) * Math.pow(Math.abs(c), 0.9);
      const base = r * 0.5 + q.h * 0.3;
      let y = sn >= 0 ? base + Math.pow(sn, 0.85) * q.h * 0.7 : base + sn * (q.h * (0.3 + under) + r * 0.5);
      y -= (o.droop ?? 0.25) * q.h * lip * Math.pow(Math.abs(c), 3) * q.cap;
      return ma(ma(q.p, q.X, cx * w * (sn < 0 ? 1 + 0.25 * sn : 1) + q.off), q.U, y);
    }),
  );
  const ctr = st.map((q) => ma(ma(q.p, q.X, q.off), q.U, r * 0.5 + q.h * 0.4));
  const NR = ring.map((rg, i) =>
    rg.map((p, k) => {
      const a = sub(ring[Math.min(N, i + 1)][k], ring[Math.max(0, i - 1)][k]),
        b = sub(rg[(k + 1) % NA], rg[(k + NA - 1) % NA]);
      const n = nrm(cross(a, b));
      return dot(n, sub(p, ctr[i])) < 0 ? mul(n, -1) : n;
    }),
  );
  const cuts = [0],
    size = o.size || 0.1,
    ds = L / N;
  let x = 0;
  for (;;) {
    x += size * cl(R.logn(1, 0.35), 0.6, 1.7);
    if (x > L - size * 0.55) break;
    const i0 = Math.round(x / ds),
      win = Math.max(1, Math.round((size * 0.25) / ds));
    let bi = i0,
      bv = 1e9;
    for (let i = Math.max(cuts[cuts.length - 1] + 2, i0 - win); i <= Math.min(N - 2, i0 + win); i++) {
      const v = st[i].h * st[i].w;
      if (v < bv) {
        bv = v;
        bi = i;
      }
    }
    if (bi > cuts[cuts.length - 1] + 1 && bi < N - 1) {
      cuts.push(bi);
      x = bi * ds;
    }
  }
  cuts.push(N);
  const out = [];
  for (let c = 0; c < cuts.length - 1; c++) {
    const a = cuts[c],
      b = cuts[c + 1],
      m = b - a,
      V = [],
      I = [],
      C = [],
      NN = [];
    for (let i = 0; i <= m; i++)
      for (let k = 0; k < NA; k++) {
        const sn = Math.sin((k / NA) * 6.2832),
          q = st[a + i];
        V.push(ring[a + i][k]);
        NN.push(NR[a + i][k]);
        C.push([0.8 + 0.2 * ss(-0.8, 0.4, sn), cl(q.h, 0.01, 0.2), (o.torn ?? 0.15) + (sn < -0.2 ? 0.35 : 0)]);
      }
    const flip = dot(cross(sub(V[NA], V[0]), sub(V[1], V[0])), NR[a][0]) < 0;
    const tri = (p, q, r_) => (flip ? I.push(p, r_, q) : I.push(p, q, r_));
    for (let i = 0; i < m; i++)
      for (let k = 0; k < NA; k++) {
        const p = i * NA + k,
          q = i * NA + ((k + 1) % NA);
        tri(p, p + NA, q + NA);
        tri(p, q + NA, q);
      }
    for (const e of [0, 1]) {
      const i0 = e ? m * NA : 0,
        q = st[e ? b : a],
        outer = e ? c === cuts.length - 2 && !o.open1 : c === 0 && !o.open0,
        d = mul(q.T, e ? 1 : -1);
      let cc = [0, 0, 0];
      for (let k = 0; k < NA; k++) cc = ma(cc, V[i0 + k], 1 / NA);
      const bulge = Math.min(q.w, q.h) * (outer ? 0.8 : 0.75),
        mid = V.length,
        tn = outer ? 0.15 : 0.7;
      const tilt = outer ? [0, 0, 0] : R.v(0.5);
      for (let k = 0; k < NA; k++) {
        const rv = sub(V[i0 + k], cc);
        V.push(ma(ma(cc, rv, 0.68), d, bulge * (0.72 + 0.5 * dot(tilt, nrm(rv)))));
        NN.push(nrm(ma(d, nrm(rv), 0.8)));
        C.push([0.9, 0.02, tn]);
      }
      const ci = V.length;
      V.push(ma(cc, d, bulge));
      NN.push(d);
      C.push([0.92, 0.02, tn]);
      for (let k = 0; k < NA; k++) {
        const k1 = (k + 1) % NA;
        if (e) {
          tri(i0 + k, mid + k, mid + k1);
          tri(i0 + k, mid + k1, i0 + k1);
          tri(mid + k, ci, mid + k1);
        } else {
          tri(i0 + k, mid + k1, mid + k);
          tri(i0 + k, i0 + k1, mid + k1);
          tri(mid + k, mid + k1, ci);
        }
      }
    }
    let vol = 0,
      hm = 0,
      wm = 0,
      cc = [0, 0, 0];
    for (let i = a; i < b; i++) {
      const v = 1.75 * st[i].w * st[i].h * ds;
      vol += v;
      cc = ma(cc, ctr[i], v);
      hm += st[i].h / m;
      wm += st[i].w / m;
    }
    cc = mul(cc, 1 / vol);
    const q = st[(a + b) >> 1];
    out.push({
      c: cc,
      vol,
      m: vol * SNOW.rho,
      h: hm,
      w: wm,
      len: ds * m,
      T: q.T,
      X: q.X,
      U: q.U,
      p: q.p,
      u: q.u,
      V,
      I,
      C,
      N: NN,
      idx: c,
      seed: R(),
      lump: true,
    });
  }
  return out;
}
