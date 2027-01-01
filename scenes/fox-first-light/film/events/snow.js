import {
  G,
  add,
  sub,
  mul,
  ma,
  dot,
  len,
  nrm,
  cross,
  mix,
  cl,
  ss,
  sat,
  lerp,
  vn1,
  vn3,
  fbm3,
  spline,
  perp,
  UP,
} from './util.js';
import { K } from './mesh.js';

export const SNOW = { rho: 130, coh: 120, mu: 0.5, tensile: 250, cd: 0.9, rhoAir: 1.34 };

export function holdDepth(r, ty, H0, bridge = 0) {
  const slope = Math.asin(cl(Math.abs(ty), 0, 1)),
    drive = Math.sin(slope) - SNOW.mu * Math.cos(slope);
  const hmax = drive > 0.01 ? SNOW.coh / (SNOW.rho * G * drive) : 1;
  const cap = 1.6 * r + 0.018 + bridge;
  return Math.max(0, Math.min(H0, cap, hmax * 1.5 + bridge * 0.5)) * (1 - 0.75 * ss(0.75, 1.35, slope));
}

export function stations(P, s0, s1, step, f) {
  let L = 0;
  const n = Math.max(2, Math.ceil((s1 - s0) * 4));
  let prev = spline(P, s0);
  for (let i = 1; i <= n; i++) {
    const p = spline(P, s0 + ((s1 - s0) * i) / n);
    L += len(sub(p, prev));
    prev = p;
  }
  const N = Math.max(3, Math.round(L / step)),
    out = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N,
      s = s0 + (s1 - s0) * u,
      p = spline(P, s),
      T = nrm(sub(spline(P, Math.min(P.length - 1, s + 0.3)), spline(P, Math.max(0, s - 0.3))));
    out.push({ u, s, p, T, x: u * L, ...f(u, p, T, u * L) });
  }
  let X0 = null;
  for (const q of out) {
    let X = cross(q.T, UP);
    const l = len(X);
    X = l < 0.15 ? X0 || perp(q.T) : mul(X, 1 / l);
    if (X0 && dot(X, X0) < 0) X = mul(X, -1);
    X = nrm(ma(X, q.T, -dot(X, q.T)));
    X0 = X;
    q.X = X;
    q.U = cross(X, q.T);
    if (q.U[1] < 0) q.U = mul(q.U, -1);
  }
  return { st: out, L };
}

function section(q, a, seed, rough) {
  const th = a * Math.PI * 2,
    c = Math.cos(th),
    s = Math.sin(th);
  const w = q.w,
    h = q.h,
    r = q.r || 0;
  const e = 0.8,
    cx = Math.sign(c) * Math.pow(Math.abs(c), e),
    sy = Math.sign(s) * Math.pow(Math.abs(s), s > 0 ? 0.9 : 1.2);
  let x = cx * w * (1 + (q.lean || 0) * c * 0.3),
    y;
  const base = r * 0.6 + (q.lift || 0);
  if (s >= 0) y = base + h * 0.28 + sy * h * 0.72;
  else {
    y = base + h * 0.28 + sy * (h * 0.28 + r * 0.9 + (q.under || 0));
    x *= 1 - 0.25 * -s;
  }
  const p = ma(ma(q.p, q.X, x + (q.off || 0)), q.U, y);
  const k = 1 / Math.max(0.03, (w + h) * 0.9);
  const n1 = vn3(p[0] * k * 0.8 + seed, p[1] * k * 0.8, p[2] * k * 0.8) - 0.5,
    n2 = vn3(p[0] * 38 + seed, p[1] * 38, p[2] * 38) - 0.5;
  const amp = (n1 * 0.55 * Math.min(w, h) + n2 * (q.smooth ? 0.004 : 0.012)) * rough * (s < -0.3 ? 0.5 : 1);
  return ma(ma(p, q.X, c * amp), q.U, s * amp);
}

export function cutSheath(R, sh, o = {}) {
  const st = sh.st,
    N = st.length - 1,
    sides = o.sides || 10,
    seed = R() * 100,
    rough = o.rough ?? 1;
  const ring = st.map((q) => Array.from({ length: sides }, (_, k) => section(q, k / sides, seed, rough)));
  const cuts = [0];
  let x = 0;
  const mean = o.piece || 0.12;
  if (o.cuts)
    for (const u of o.cuts) {
      const i = Math.round(u * N);
      if (i > cuts[cuts.length - 1] + 1 && i < N - 1) cuts.push(i);
    }
  else
    while (true) {
      x += mean * cl(R.logn(1, 0.45), 0.5, 2.2);
      if (x > sh.L - mean * 0.5) break;
      let i = Math.round((x / sh.L) * N);
      if (i > cuts[cuts.length - 1] + 1 && i < N - 1) cuts.push(i);
    }
  const soft = !!o.soft,
    jk = o.jag ?? 1;
  let NR = null;
  if (soft)
    NR = ring.map((rg, i) =>
      rg.map((p, k) => {
        const a = sub(ring[Math.min(N, i + 1)][k], ring[Math.max(0, i - 1)][k]),
          b = sub(rg[(k + 1) % sides], rg[(k + sides - 1) % sides]);
        const n = nrm(cross(a, b)),
          c = ma(ma(st[i].p, st[i].U, st[i].h * 0.4), st[i].X, st[i].off || 0);
        return dot(n, sub(p, c)) < 0 ? mul(n, -1) : n;
      }),
    );
  cuts.push(N);
  const jag = cuts.map((c, ci) =>
    Array.from({ length: sides }, (_, k) =>
      ci === 0 || ci === cuts.length - 1
        ? 0
        : ((R() - 0.5) * 0.9 + 0.5 * Math.sin((k / sides) * 6.283 + ci * 2.1)) * jk,
    ),
  );
  const at = (fi, k) => {
    const f = cl(fi, 0, N),
      i = Math.min(N - 1, Math.floor(f));
    return mix(ring[i][k], ring[i + 1][k], f - i);
  };
  const pieces = [];
  for (let c = 0; c < cuts.length - 1; c++) {
    const a = cuts[c],
      b = cuts[c + 1],
      m = b - a,
      V = [],
      I = [],
      C = [],
      NN = soft ? [] : null;
    for (let i = 0; i <= m; i++)
      for (let k = 0; k < sides; k++) {
        const wa = Math.max(0, 1 - i / Math.min(m, 2)),
          wb = Math.max(0, 1 - (m - i) / Math.min(m, 2));
        const lim = Math.min(1, m * 0.4);
        V.push(at(a + i + (jag[c][k] * wa + jag[c + 1][k] * wb) * lim, k));
        const q = st[a + i],
          s = Math.sin((k / sides) * 6.283);
        C.push([
          soft ? 0.74 + 0.26 * ss(-0.9, 0.5, s) : 0.62 + 0.38 * ss(-0.9, 0.5, s),
          cl(q.h * (0.4 + 0.6 * Math.abs(s)), 0.004, 0.2),
          0,
        ]);
        if (soft) NN.push(NR[a + i][k]);
      }
    const flip = dot(cross(st[a].X, st[a].T), st[a].U) < 0;
    const tri = (p, q, r) => (flip ? I.push(p, r, q) : I.push(p, q, r));
    for (let i = 0; i < m; i++)
      for (let k = 0; k < sides; k++) {
        const p = i * sides + k,
          q = i * sides + ((k + 1) % sides);
        tri(p, q, q + sides);
        tri(p, q + sides, p + sides);
      }
    for (const e of [0, 1]) {
      const i0 = e ? m * sides : 0,
        q = st[e ? b : a],
        outer = e ? c === cuts.length - 2 : c === 0;
      let ctr = [0, 0, 0];
      for (let k = 0; k < sides; k++) ctr = add(ctr, V[i0 + k]);
      ctr = mul(ctr, 1 / sides);
      const dir = mul(q.T, e ? 1 : -1),
        bulge = outer ? Math.min(q.w, q.h) * 0.8 : Math.min(q.w, q.h) * (soft ? 0.55 : 0.12);
      const mid = V.length;
      for (let k = 0; k < sides; k++) {
        V.push(ma(mix(V[i0 + k], ctr, 0.5), dir, bulge * 0.7 + (soft ? 0 : R.g(0.004))));
        C.push([outer ? 0.9 : soft ? 0.88 : 0.8, 0.02, outer || soft ? 0 : 1]);
        if (soft) NN.push(nrm(ma(dir, nrm(sub(V[i0 + k], ctr)), 0.6)));
      }
      const ci = V.length;
      V.push(ma(ctr, dir, bulge));
      C.push([outer ? 0.95 : soft ? 0.9 : 0.8, 0.03, outer || soft ? 0 : 1]);
      if (soft) NN.push(dir);
      for (let k = 0; k < sides; k++) {
        const k1 = (k + 1) % sides;
        if (e) {
          tri(i0 + k, i0 + k1, mid + k1);
          tri(i0 + k, mid + k1, mid + k);
          tri(mid + k, mid + k1, ci);
        } else {
          tri(i0 + k1, i0 + k, mid + k);
          tri(i0 + k1, mid + k, mid + k1);
          tri(mid + k1, mid + k, ci);
        }
      }
    }
    let vol = 0,
      hm = 0,
      wm = 0,
      ctr = [0, 0, 0];
    for (let i = a; i <= b; i++) {
      const q = st[i],
        wgt = i === a || i === b ? 0.5 : 1;
      vol += (wgt * 1.55 * q.w * (q.h + (q.under || 0)) * sh.L) / N;
      hm += q.h;
      wm += q.w;
    }
    for (const v of V) ctr = add(ctr, v);
    ctr = mul(ctr, 1 / V.length);
    const q = st[(a + b) >> 1];
    pieces.push({
      c: ctr,
      vol,
      m: vol * SNOW.rho,
      h: hm / (m + 1),
      w: wm / (m + 1),
      len: (sh.L * m) / N,
      T: q.T,
      X: q.X,
      U: q.U,
      s: q.s,
      p: q.p,
      V,
      I,
      C,
      N: NN,
      idx: c,
      seed: R(),
    });
  }
  pieces.forEach((p, i) => {
    p.prev = pieces[i - 1] || null;
    p.next = pieces[i + 1] || null;
  });
  return pieces;
}

export function lump(R, c, ax, size, o = {}) {
  const nu = o.nu || 10,
    nv = o.nv || 7,
    seed = R() * 100;
  const T = nrm(ax);
  let X = cross(T, UP);
  X = len(X) < 0.1 ? perp(T) : nrm(X);
  const U = nrm(cross(X, T));
  const Uu = U[1] < 0 ? mul(U, -1) : U;
  const V = [],
    I = [],
    C = [],
    cuts = o.cuts ? Array.from({ length: o.cuts }, () => ({ n: R.dir(), d: R.r(0.55, 0.8) })) : [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i < nu; i++) {
      const th = (j / nv) * Math.PI,
        ph = (i / nu) * Math.PI * 2;
      const d = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
      let r = 1 + (fbm3(d[0] * 1.3 + seed, d[1] * 1.3, d[2] * 1.3, 3) - 0.5) * (o.rough ?? 0.9);
      let fr = 0;
      for (const k of cuts) {
        const dd = dot(d, k.n);
        if (dd > 0.1 && k.d / dd < r) {
          r = k.d / dd;
          fr = 1;
        }
      }
      let y = d[1] * r;
      if (y < 0 && o.flat) y *= o.flat;
      V.push(add(c, add(add(mul(T, d[0] * r * size[0]), mul(Uu, y * size[1])), mul(X, d[2] * r * size[2]))));
      C.push([0.65 + 0.35 * ss(-0.8, 0.6, d[1]), Math.max(0.005, size[1] * 1.5), fr]);
    }
  const flip = dot(cross(T, Uu), X) < 0;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * nu + i,
        b = j * nu + ((i + 1) % nu);
      if (flip) I.push(a, a + nu, b, b, a + nu, b + nu);
      else I.push(a, b, a + nu, b, b + nu, a + nu);
    }
  const vol = 4.19 * size[0] * size[1] * size[2] * (o.flat ? (1 + o.flat) / 2 : 1) * 0.9;
  return {
    c: c.slice(),
    vol,
    m: vol * SNOW.rho,
    h: size[1] * 2,
    w: size[2],
    len: size[0] * 2,
    T,
    X,
    U: Uu,
    p: c.slice(),
    V,
    I,
    C,
    idx: 0,
    seed: R(),
    lump: true,
  };
}

export function emitPiece(M, pc, bone, xf) {
  const v0 = M.nv,
    i0 = M.ni;
  for (let i = 0; i < pc.V.length; i++) {
    const p = sub(pc.V[i], pc.c),
      w = pc.V[i],
      c = pc.C[i];
    M.t = w;
    M.v(p, UP, bone, bone, 0, w[0] + w[1] * 0.7, w[2] - w[1] * 0.4, c[1], K.SNOW, c[0], c[2], pc.seed);
  }
  M.t = UP;
  for (let i = 0; i < pc.I.length; i += 3) M.tri(v0 + pc.I[i], v0 + pc.I[i + 1], v0 + pc.I[i + 2]);
  M.renorm(v0, i0);
  if (pc.N) {
    for (let i = 0; i < pc.N.length; i++) {
      const o = (v0 + i) * 20;
      M.V[o + 4] = pc.N[i][0];
      M.V[o + 5] = pc.N[i][1];
      M.V[o + 6] = pc.N[i][2];
    }
    return;
  }
  let s = 0;
  for (let i = v0; i < M.nv; i += 3) {
    const o = i * 20;
    s += M.V[o] * M.V[o + 4] + M.V[o + 1] * M.V[o + 5] + M.V[o + 2] * M.V[o + 6];
  }
  if (s < 0)
    for (let i = v0; i < M.nv; i++) {
      const o = i * 20;
      M.V[o + 4] *= -1;
      M.V[o + 5] *= -1;
      M.V[o + 6] *= -1;
    }
}
