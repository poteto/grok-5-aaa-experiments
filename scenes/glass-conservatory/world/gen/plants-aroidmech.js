import {
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  anyPerp,
  clamp,
  mix,
  UP,
  TAU,
  GOLD,
  add,
  mix3,
  rotateAxis,
  ss,
  dist,
  dirAE,
  noise,
  leafMat,
  barkMat,
  spline,
} from './plants-flora.js';

const [s, W, g, d, cp, dp] = [0, 1, 2, 3, 4, 5].map(() => new Float64Array(64)),
  TH = new Float64Array(64);
function elastica(th0, ds, EI, kap, mass, n, iters, warm) {
  const th = TH;
  let acc = 0;
  for (let i = n - 1; i >= 0; i--) {
    acc += mass[i];
    W[i] = acc - 0.5 * mass[i];
  }
  for (let i = 0; i < n; i++) {
    if (warm === undefined) th[i] = (i ? th[i - 1] : th0) + kap[i];
    else if (i >= warm.i) th[i] += warm.d;
    s[i] = EI[i] / (i ? 0.5 * (ds[i] + ds[i - 1]) : ds[i]);
  }
  s[n] = 0;
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < n; i++) {
      const prev = i ? th[i - 1] : th0,
        mom = ds[i] * W[i];
      g[i] =
        s[i] * (th[i] - prev - kap[i]) -
        (i < n - 1 ? s[i + 1] * (th[i + 1] - th[i] - kap[i + 1]) : 0) +
        mom * Math.cos(th[i]);
      d[i] = (s[i] + s[i + 1]) * 1.03 + mom * (Math.abs(Math.sin(th[i])) + 0.4);
    }
    cp[0] = -s[1] / d[0];
    dp[0] = -g[0] / d[0];
    for (let i = 1; i < n; i++) {
      const m = d[i] + s[i] * cp[i - 1];
      cp[i] = -s[i + 1] / m;
      dp[i] = (-g[i] + s[i] * dp[i - 1]) / m;
    }
    let x = dp[n - 1],
      mx = Math.abs(x);
    th[n - 1] += clamp(x, -0.4, 0.4);
    for (let i = n - 2; i >= 0; i--) {
      x = dp[i] - cp[i] * x;
      th[i] += clamp(x, -0.4, 0.4);
      if (Math.abs(x) > mx) mx = Math.abs(x);
    }
    if (mx < 4e-3) break;
  }
  return th;
}
const BUF = [0, 1, 2, 3].map(() => new Float64Array(64));
function solveOrgan(o) {
  const np = 10,
    nm = 5,
    n = np + nm;
  const [ds, EI, kap, mass] = BUF;
  const mp = 0.5;
  const ei0 = (o.Lp * o.Lp) / Math.max(0.02, o.G);
  let rest = o.th0;
  for (let i = 0; i < np; i++) {
    const t = (i + 0.5) / np;
    ds[i] = o.Lp / np;
    EI[i] = ei0 * mix(1, 0.3, Math.pow(t, 0.7)) * (i < 3 ? 1.6 - 0.2 * i : 1);
    kap[i] = (o.bend / np) * (o.prof ? o.prof(t) : 0.6 + 0.8 * t);
    rest += kap[i];
    mass[i] = mp / np;
  }
  const adapt = o.adapt;
  let th,
    joint = clamp(o.target - rest, o.jmin ?? -2.2, o.jmax ?? 0.6);
  for (let i = 0; i < nm; i++) {
    const t = (i + 0.5) / nm;
    ds[np + i] = (o.Lb / nm) * 0.9;
    EI[np + i] = ei0 * (i ? 0.5 * (1 - 0.8 * t) : 0.6);
    mass[np + i] = (1 / nm) * (0.6 + 0.8 * Math.sin(Math.PI * t));
    kap[np + i] = i ? o.arch / nm : joint;
  }
  th = elastica(o.th0, ds, EI, kap, mass, n, o.quick ? 7 : 12);
  kap[np] = clamp(joint + (o.target - th[np]) * adapt, o.jmin ?? -2.2, o.jmax ?? 0.6);
  th = elastica(o.th0, ds, EI, kap, mass, n, o.quick ? 4 : 8, { i: np, d: kap[np] - joint });
  const P = [[0, 0]];
  for (let i = 0; i < np; i++) P.push([P[i][0] + Math.cos(th[i]) * ds[i], P[i][1] + Math.sin(th[i]) * ds[i]]);
  const sag = th[np] - th[n - 1];
  return { P, el: th[np], sag, np };
}
function stalk(m, pts, r, seg, o = {}) {
  const n = pts.length - 1,
    b = m.n,
    st = seg + 1;
  let acc = 0;
  let N = o.inner || anyPerp(norm(sub(pts[1], pts[0])));
  for (let i = 0; i <= n; i++) {
    const T = norm(sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]));
    let N2 = madd(N, T, -dot(N, T));
    N = len(N2) < 1e-4 ? anyPerp(T) : norm(N2);
    const Sd = cross(T, N);
    if (i) acc += len(sub(pts[i], pts[i - 1]));
    const t = i / n,
      rr = r(t, i);
    o.state(t, i);
    for (let k = 0; k <= seg; k++) {
      const a = (6.2832 * k) / seg,
        c = Math.cos(a),
        s = Math.sin(a);
      let q = rr * (o.shape ? o.shape(t, c, s) : 1);
      const dx = N[0] * c + Sd[0] * s,
        dy = N[1] * c + Sd[1] * s,
        dz = N[2] * c + Sd[2] * s,
        p = pts[i];
      const u = o.uv ? o.uv(k / seg, t) : null;
      m.v(p[0] + dx * q, p[1] + dy * q, p[2] + dz * q, dx, dy, dz, u ? u[0] : (k / seg) * rr * 6.28, u ? u[1] : acc);
    }
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < seg; k++) {
      const a = b + i * st + k;
      m.quad(a, a + 1, a + st + 1, a + st);
    }
}
function arcCurve(pts) {
  const n = pts.length - 1,
    acc = [0];
  for (let i = 0; i < n; i++) acc.push(acc[i] + Math.max(1e-5, len(sub(pts[i + 1], pts[i]))));
  const tan = pts.map((q, i) => {
    const a = Math.max(0, i - 1),
      b = Math.min(n, i + 1);
    return scale(sub(pts[b], pts[a]), 1 / (acc[b] - acc[a]));
  });
  const f = (t) => {
    const s = clamp(t) * acc[n];
    let i = Math.min(n - 1, (t * n) | 0);
    while (i > 0 && acc[i] > s) i--;
    while (i < n - 1 && acc[i + 1] < s) i++;
    const l = acc[i + 1] - acc[i],
      u = (s - acc[i]) / l,
      u2 = u * u,
      u3 = u2 * u,
      h0 = 2 * u3 - 3 * u2 + 1,
      h1 = (u3 - 2 * u2 + u) * l,
      h3 = (u3 - u2) * l,
      b = pts[i],
      c = pts[i + 1],
      m = tan[i],
      o = tan[i + 1];
    return [
      b[0] * h0 + m[0] * h1 + c[0] * (1 - h0) + o[0] * h3,
      b[1] * h0 + m[1] * h1 + c[1] * (1 - h0) + o[1] * h3,
      b[2] * h0 + m[2] * h1 + c[2] * (1 - h0) + o[2] * h3,
    ];
  };
  f.len = acc[n];
  return f;
}
function resampleArc(f, n) {
  const out = [];
  for (let i = 0; i <= n; i++) out.push(f(i / n + 0.06 * Math.sin((Math.PI * i) / n)));
  return out;
}
import { costOf } from './plants-cat.js';
import { pickBlade, emitBlade, bladePoint, bladeColor } from './plants-aroidmech-blade.js';
const ARCH = {
  monstera: {
    wid: 0.56,
    back: 0.24,
    droop: 0.28,
    pet: 0.026,
    fill: 0.8,
    gen: 0.3,
    sheath: 0.45,
    peltate: 0,
    gap: 0.1,
    stem: [0.038, 0.068, 0.028],
    stem0: [0.048, 0.066, 0.032],
    n: [9, 16],
    stiff: 0.6,
    leafK: 0.38,
    flex: 0.25,
    reach: 1.0,
  },
  alocasia: {
    wid: 0.53,
    back: 0.5,
    droop: 0.2,
    pet: 0.033,
    fill: 1,
    gen: 0.25,
    sheath: 0.38,
    peltate: 0,
    gap: 0.11,
    reach: 1.0,
    stem: [0.045, 0.078, 0.03],
    stem0: [0.056, 0.08, 0.036],
    n: [12, 18],
    stiff: 0.6,
    leafK: 0.41,
    flex: 0.4,
  },
  colocasia: {
    wid: 0.56,
    back: 0.44,
    droop: 0.18,
    pet: 0.033,
    fill: 1,
    gen: 0.25,
    sheath: 0.38,
    peltate: 1,
    gap: 0.11,
    reach: 1.0,
    stem: [0.044, 0.07, 0.038],
    stem0: [0.06, 0.064, 0.04],
    n: [12, 18],
    stiff: 0.45,
    leafK: 0.37,
    flex: 0.2,
  },
  philodendron: {
    wid: 0.54,
    back: 0.34,
    droop: 0.28,
    pet: 0.027,
    fill: 0.7,
    gen: 0.25,
    sheath: 0.1,
    peltate: 0,
    gap: 0.1,
    reach: 1.0,
    stem: [0.04, 0.07, 0.028],
    stem0: [0.05, 0.066, 0.032],
    n: [11, 20],
    stiff: 0.55,
    leafK: 0.5,
    flex: 0.2,
  },
};
const D2 = (a, b) => {
  const x = a[0] - b[0],
    y = a[1] - b[1],
    z = a[2] - b[2];
  return x * x + y * y + z * z;
};
const jit = (r, k) => (r() * 2 - 1) * k,
  H = (a) => [Math.cos(a), 0, Math.sin(a)];
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function frameOf(dir, up) {
  let x = cross(up, dir);
  x = len(x) < 1e-4 ? anyPerp(dir) : norm(x);
  return [x, cross(dir, x), dir];
}
function proxy(A) {
  if (A._px) return A._px;
  const out = [];
  for (const [x, z] of [
    [0, 0.12],
    [0, 0.5],
    [0, 0.9],
    [0.6, 0.15],
    [-0.6, 0.15],
    [0.55, 0.5],
    [-0.55, 0.5],
    [0.9, 0.3],
    [-0.9, 0.3],
    [0.45, -0.8],
    [-0.45, -0.8],
    [0.2, -0.5],
    [-0.2, -0.5],
    [0.3, 0.75],
    [-0.3, 0.75],
  ]) {
    const zz = z < 0 ? z * A.back : z;
    out.push([x * A.wid, -A.droop * zz * zz - (A.fill < 0.9 ? 0.2 : 0.12) * x * x, zz]);
  }
  return (A._px = out);
}
class Plant {
  constructor(B, S, sp) {
    this.B = B;
    this.S = S;
    this.sp = sp;
    this.A = ARCH[sp];
    this.env = B.env;
    this.rng = B.rng;
    this.h = clamp(S.h, 0.15, 8);
    this.r = clamp(S.r, this.h * 0.25, this.h * 2.5);
    this.q = clamp(S.q);
    this.I = clamp(S.I);
    this.age = clamp(S.age);
    this.stress = clamp(S.stress);
    this.care = clamp(S.care);
    let L = S.L && len(S.L) > 0.1 ? norm(S.L) : UP;
    if (L[1] < 0.25) L = norm([L[0], 0.25, L[2]]);
    this.L = L;
    this.lean = Math.hypot(L[0], L[2]);
    this.laz = Math.atan2(L[2], L[0]);
    const off = S.off;
    this.off = [clamp(off[0] || 0, -this.h, this.h), clamp(off[1] || 0, -this.h, this.h)];
    this.root = [S.x, S.y, S.z];
    this.ctr = [S.x + this.off[0], S.y, S.z + this.off[1]];
    this.cap =
      (Number.isFinite(B.cap) ? B.cap : costOf(sp, this.h, this.q)) *
      (S.hero ? 1.25 : this.q > 0.7 ? 1.15 : this.q < 0.35 ? 1 : 1.06);
    this.lk = S.hero ? 1.0 : mix(0.98, 0.9, ss(2, 4.5, S.near ?? 3));
    this.rmax = this.r * 1.02;
    this.leaves = [];
    this.perches = [];
    this.solids = [];
    this.dense = clamp(
      0.3 + 1.2 * this.stress + 1.3 * (0.55 - this.I) + Math.min(0.2, Math.hypot(...this.off) / this.r),
    );
    this.h *= 1 + this.dense * this.rng.range(-0.03, 0.15);
    this.archK = this.dense * this.rng.range(-0.08, 0.15);
    this.f0 = this.env.free(S.x, S.y + 0.1 * this.h, S.z);
    this.away = [0, 0, 0];
    const pr = [S.x, S.y + 0.5 * this.h, S.z],
      fd = this.env.free(...pr);
    if (fd < this.r * 1.2) {
      const g = this.env.grad(...pr);
      this.blocked = 1 - clamp(fd / (this.r * 1.2));
      const gl = Math.hypot(g[0], g[2]);
      if (gl > 0.05) this.away = [g[0] / gl, 0, g[2] / gl];
    } else this.blocked = 0;
    this.flat = [0, 1, 2, 3, 4, 5].every(
      (i) =>
        Math.abs(this.env.ground(S.x + Math.cos(i * 1.047) * this.r, S.z + Math.sin(i * 1.047) * this.r) - S.y) <
        0.03 * this.h,
    );
  }
  count(x, lo, per) {
    const n = this.A.n;
    return clamp(
      Math.round(mix(n[0], n[1], clamp(x)) * (1 - 0.1 * this.stress) * (this.S.hero ? 1.05 : 1)),
      lo,
      Math.max(lo, Math.round(this.cap / per)),
    );
  }
  free(p) {
    return this.env.free(p[0], p[1], p[2]) - Math.min(0, this.f0);
  }
  ground(x, z) {
    return this.env.ground(x, z);
  }
  node(parent, kind, pts, o) {
    if (this.B.nodes.length >= 58) return this.B.bind(parent);
    return this.B.node(parent, kind, pts, o);
  }
  pose(c, az, dth, dk, dt) {
    const A = this.A,
      Lp = c.Lp * dk,
      Lb = c.Lb * (0.4 + 0.6 * Math.min(1, dk));
    const G = c.G * Math.pow(dk, 1.3);
    const key = dth * 1000 + dk * 37 + dt,
      memo = c.memo || (c.memo = new Map());
    let sol = memo.get(key);
    if (!sol)
      memo.set(
        key,
        (sol = solveOrgan({
          Lp,
          Lb,
          th0: clamp(c.th0 + dth, 0.1, 1.55),
          bend: c.bend,
          G,
          target: c.target + dt,
          arch: -A.droop * 2,
          adapt: c.adapt ?? 0.75,
          jmin: c.jmin,
          jmax: c.jmax,
          prof: c.prof,
          quick: this.q < 0.6,
        })),
      );
    const sway3 = c.lat * Lp;
    const hd = H(az),
      sd = [-hd[2], 0, hd[0]];
    const pts = sol.P.map(([x, y], i) => {
      const t = i / sol.np;
      const l = sway3 * Math.sin(t * 2.6) * t + c.bow * Lp * Math.sin(t * 3.14);
      return [c.base[0] + hd[0] * x + sd[0] * l, c.base[1] + y, c.base[2] + hd[2] * x + sd[2] * l];
    });
    const p = pts[pts.length - 1];
    let baz = az + (c.yaw || 0);
    const dl = wrapA(this.laz - baz);
    baz += clamp(dl, -0.9, 0.9) * this.lean * c.follow;
    const el = clamp(sol.el, -1.45, 1.35),
      dir = dirAE(baz, el);
    let up = dirAE(baz, el + Math.PI / 2);
    const perp = madd(this.L, dir, -dot(this.L, dir));
    if (len(perp) > 0.2) {
      const ax = cross(up, norm(perp));
      const a = Math.atan2(dot(ax, dir), dot(up, norm(perp)));
      up = rotateAxis(up, dir, clamp(a * 0.3, -0.3, 0.3) + (c.roll || 0));
    } else up = rotateAxis(up, dir, c.roll || 0);
    const F = frameOf(dir, up);
    const PX = proxy(A),
      px = new Array(PX.length),
      [fx, fy, fz] = F;
    for (let i = 0; i < PX.length; i++) {
      const x = PX[i][0] * Lb,
        y = PX[i][1] * Lb,
        z = PX[i][2] * Lb;
      px[i] = [
        p[0] + fx[0] * x + fy[0] * y + fz[0] * z,
        p[1] + fx[1] * x + fy[1] * y + fz[1] * z,
        p[2] + fx[2] * x + fy[2] * y + fz[2] * z,
      ];
    }
    return { pts, p, dir, up: F[1], F, Lb, Lp, px, sag: sol.sag, az, c0: [az, dth, dk, dt] };
  }
  cost(o, limit = Infinity) {
    const st = this.q < 0.6 ? 2 : 1;
    let pen = 0;
    const sz = o.Lb;
    const fc = this.free(o.px[1]),
      near = fc < sz * 1.1 + 0.05;
    for (let i = 0; i < o.px.length; i++) {
      const q = o.px[i];
      let g = q[1] - this.root[1];
      if (!this.flat && g < 0.4 * this.h && !(g > 0.15 * this.h && i % 3)) g = q[1] - this.ground(q[0], q[2]);
      if (g < 0.03 * this.h + 0.01) pen += 6 + (30 * (0.03 * this.h - g)) / sz;
      if (near && (i < 3 || i > 6 || fc < sz * 0.5)) {
        const f = this.free(q);
        if (f < 0.04) pen += 8 + 40 * Math.min(2, (0.04 - f) / sz);
      }
      const dx = q[0] - this.ctr[0],
        dz = q[2] - this.ctr[2],
        rr = Math.sqrt(dx * dx + dz * dz);
      if (rr > this.rmax) pen += (8 * (rr - this.rmax)) / sz;
      if (q[1] - this.root[1] > this.h * 1.04) pen += (4 * (q[1] - this.root[1] - this.h * 1.04)) / sz;
    }
    if (near || this.blocked) for (let i = 5; i < o.pts.length; i += 5) if (this.free(o.pts[i]) < 0.03) pen += 6;
    for (const l of this.leaves) {
      const m = l.o;
      const c1 = m.px[1],
        c2 = o.px[1],
        reach = (sz + m.Lb) * 1.1,
        dd = D2(c1, c2);
      if (dd > reach * reach) {
        const far = reach + Math.max(o.Lp, m.Lp);
        if (dd < far * far) pen += this.petCost(o, m);
        continue;
      }
      const lim = (sz + m.Lb) * this.A.gap,
        lim2 = lim * lim;
      const PA = o.px,
        PB = m.px;
      for (let i = 0; i < PA.length; i += st) {
        const a = PA[i];
        for (let j = 0; j < PB.length; j++) {
          const d2 = D2(a, PB[j]);
          if (d2 < lim2) pen += 3 * st * (1 - d2 / lim2);
        }
      }
      const al = dot(sub(c1, c2), this.L);
      pen += 0.4 * clamp(1 - Math.sqrt(Math.max(0, dd - al * al)) / (0.5 * (sz + m.Lb)));
      const par = dot(o.up, m.up);
      if (par > 0.7) pen += 7 * (par - 0.7) * (1 - Math.sqrt(dd) / reach);
      pen += this.petCost(o, m);
      if (pen > limit + 1) return pen;
    }
    for (const s of this.solids) {
      if (segD(o.px[1], s[0], s[1]) - s[2] > sz) continue;
      for (const a of o.px) {
        const d = segD(a, s[0], s[1]) - s[2];
        if (d < 0.1 * sz) pen += 2 * clamp((0.1 * sz - d) / (0.15 * sz), 0, 2);
      }
    }
    return pen - 0.3 * dot(o.up, this.L);
  }
  petCost(o, m) {
    return this.pierce(m, o) + this.pierce(o, m);
  }
  pierce(bl, pt) {
    const A = this.A,
      [X, Y, Z] = bl.F,
      c = bl.p,
      L = bl.Lb;
    let prev = 0,
      pen = 0,
      i0 = 6;
    const lim = (L * 0.9 + pt.Lp * 0.25) ** 2,
      cc = bl.px[1];
    if (D2(pt.pts[4], cc) < lim) i0 = 2;
    else if (D2(pt.pts[8], cc) > lim) return 0;
    for (let i = i0; i <= 10; i++) {
      const q = pt.pts[i],
        rx = q[0] - c[0],
        ry = q[1] - c[1],
        rz = q[2] - c[2],
        y = rx * Y[0] + ry * Y[1] + rz * Y[2];
      const z = (rx * Z[0] + ry * Z[1] + rz * Z[2]) / L,
        yy = y / L + A.droop * z * z;
      if (z > -A.back - 0.03 && z < 1.05 && (Math.abs(yy) < 0.2 || (i > i0 && yy * prev < 0 && Math.abs(yy) < 0.5))) {
        const x = Math.abs(rx * X[0] + ry * X[1] + rz * X[2]) / L,
          zc = z < 0 ? (0.7 * -z) / A.back : z;
        if (x < A.wid * Math.sqrt(Math.max(0, 1 - zc * zc)) + 0.03) pen += 4;
      }
      prev = yy;
    }
    return pen;
  }
  grow(c) {
    c.lat = c.dead ? 0 : jit(this.rng, 0.2);
    c.bow = c.dead ? 0 : jit(this.rng, 0.07);
    if (!c.dead) {
      const r = this.rng,
        k = this.dense,
        arch = r.range(-0.15, 0.35) * k + this.archK;
      c.roll = jit(r, 0.45);
      c.yaw = (c.yaw || 0) + jit(r, 0.35);
      c.Lp *= 1 + 0.13 * k * jit(r, 1);
      c.th0 += 0.7 * arch;
      c.bend -= 1.6 * arch;
      c.target += 0.28 * k * jit(r, 1);
      c.wilt = 0.12 * this.stress + arch * this.A.flex;
      c.follow = 0.3 - 0.15 * k;
    }
    let best = this.pose(c, c.az, 0, 1, 0),
      bc = this.cost(best);
    const cheap = this.q < 0.6;
    if (bc > (cheap ? 3 : 2)) {
      for (let i = 0; i < TRIES.length; i++) {
        let da = TRIES[i][0],
          dt = TRIES[i][1],
          dk = TRIES[i][2];
        const de = TRIES[i][3];
        if (cheap && ((i > 2 && bc < 14) || (i > 5 && c.small) || (i > 7 && bc < 30))) break;
        if (i > 7 && bc < 2) break;
        if (i > 11 && bc < 6) break;
        if (c.range && !this.blocked && Math.abs(da) > c.range) continue;
        if (c.range && dk > 1) {
          dk = 1;
          dt = -Math.abs(dt);
        }
        const ex = Math.abs(da) * 0.8 + Math.abs(dt) * 2 + Math.abs(dk - 1) * 4,
          o = this.pose(c, c.az + da, dt, dk, de),
          sc = this.cost(o, bc - ex) + ex;
        if (sc < bc) {
          bc = sc;
          best = o;
        }
        if (bc < 0.8) break;
      }
      for (let k = 0.7; bc > (cheap ? 20 : 10) && k > 0.35; k *= 0.8) {
        const az2 = this.blocked ? mix3(H(best.az), this.away, 0.6) : H(best.az);
        const o = this.pose(c, Math.atan2(az2[2], az2[0]), 0.2, k, 0.2),
          sc = this.cost(o) + 2;
        if (sc < bc) {
          bc = sc;
          best = o;
        }
      }
    }
    if (bc > 40 && this.leaves.length > 2) return;
    if (bc > 0.8 && !c.dead) {
      const y0 = c.yaw,
        r0 = c.roll;
      let by = y0,
        br = r0;
      const q0 = best.c0;
      for (const [dy, dr, de] of TURNS) {
        c.yaw = clamp(y0 + dy, -1, 1);
        c.roll = clamp(r0 + dr, -0.55, 0.55);
        const ex = 0.4 * (Math.abs(dy) + Math.abs(dr) + Math.abs(de)),
          o = this.pose(
            c,
            q0[0],
            q0[1],
            q0[2],
            clamp(c.target + q0[3] + de, this.sp === 'alocasia' ? 0.3 : -1.3, 1.2) - c.target,
          ),
          sc = this.cost(o, bc - ex) + ex;
        if (sc < bc) {
          bc = sc;
          by = c.yaw;
          br = c.roll;
          best = o;
        }
      }
      c.yaw = by;
      c.roll = br;
    }
    c.memo = null;
    this.leaves.push({ c, o: best });
  }
  fit() {
    const A = this.A;
    if (!this.leaves.length) return;
    for (let it = 0; it < 2; it++) {
      let top = 0,
        reach = 0;
      for (const { o, c } of this.leaves) {
        if (c.small) continue;
        for (const q of o.px) {
          top = Math.max(top, q[1] - this.root[1]);
          reach = Math.max(reach, Math.hypot(q[0] - this.ctr[0], q[2] - this.ctr[2]));
        }
      }
      if (top <= 0) return;
      const ky = clamp((this.h * 0.97) / top, 0.85, 1.25),
        kx = this.blocked > 0.2 ? 1 : clamp((this.r * A.reach * 0.95) / reach, 0.8, 1.15);
      for (const { o, c } of this.leaves) {
        if (c.small || c.dead) continue;
        const b = o.pts[0],
          v = sub(o.p, b),
          drop = o.p[1] - this.root[1],
          hor = Math.hypot(v[0], v[2]) || 1e-3;
        const sy = clamp(1 + ((ky - 1) * drop) / Math.max(0.3 * o.Lp, v[1]), 0.8, 1.3),
          sx = clamp(1 + ((kx - 1) * reach) / Math.max(0.4 * o.Lp, hor), 0.75, 1.2);
        const np = [b[0] + v[0] * sx, b[1] + v[1] * sy, b[2] + v[2] * sx];
        if (this.free(np) < o.Lb * 0.5 && this.free(np) < this.free(o.p)) continue;
        o.pts = o.pts.map((q) => [b[0] + (q[0] - b[0]) * sx, b[1] + (q[1] - b[1]) * sy, b[2] + (q[2] - b[2]) * sx]);
        const d = sub(np, o.p);
        o.p = o.pts[10];
        o.px = o.px.map((q) => add(q, d));
      }
    }
  }
  emit(left) {
    this.fit();
    const { B, A, S, rng } = this;
    const wts = this.leaves.map(
      ({ c, o }) => o.Lb ** 1.5 * (c.dead ? 0.5 : 1) * (0.6 + 0.6 * clamp((o.p[1] - this.root[1]) / this.h)),
    );
    const order = wts.map((w, i) => i).sort((a, b) => wts[b] - wts[a]);
    if (S.hero || this.q > 0.8) order.slice(0, 3).forEach((i, k) => (wts[i] *= [1.9, 1.5, 1.25][k]));
    let W = wts.reduce((a, b) => a + b, 0),
      rest = left;
    const done = [];
    const seq = this.leaves.map((l, i) => i).sort((a, b) => this.leaves[a].o.px[1][1] - this.leaves[b].o.px[1][1]);
    for (const i of seq) {
      const l = this.leaves[i],
        { c, o } = l;
      let bud = (rest * wts[i]) / W;
      W -= wts[i];
      bud = clamp(bud, 90, 5000);
      const m0 = B.tris;
      B.organ();
      const r0 = o.Lb * A.pet * (c.petK || 1),
        sw0 = c.sw0 || 0,
        sw1 = clamp(sw0 + (0.45 * o.Lp) / Math.max(0.4, this.h) + 0.1 * (o.Lp / this.h)),
        id = this.node(c.parent ?? -1, 'stem', o.pts, { r: [r0, r0 * 0.7] });
      const pb = clamp(bud * 0.16, 24, 480);
      this.petiole(l, r0, sw0, sw1, pb);
      const spent = B.tris - m0;
      this.blade(
        l,
        { p: o.p, dir: o.dir, up: o.up, L: o.Lb, age: c.age, sway: sw1, parent: id, q: this.q },
        Math.max(60, Math.min(4800, bud - spent)),
        r0,
        done,
      );
      rest -= B.tris - m0;
    }
    this.perches.sort((a, b) => b.up[1] - a.up[1]);
    const np = Math.min(this.perches.length, this.perches.filter((p) => p.up[1] > 0.8).length >= 2 ? 3 : 2);
    for (let i = 0; i < np; i++) {
      const p = this.perches[i];
      B.bind(p.id);
      B.anchor('perch', p.pos, p.up, p.r, p.sway);
    }
  }
  blade(l, { p, dir, up, L, age, sway, parent, q }, budget, r0, done) {
    const B = this.B,
      S = this.S,
      A = this.A,
      { c, o } = l;
    if (B.extBlade(S.species, { p: p.slice(), dir: dir.slice(), up: up.slice(), L, age, sway, parent, q })) {
      if (!c.dead)
        this.perches.push({ pos: madd(p, dir, L * 0.4), up, r: L * 0.2, sway: Math.min(1, sway + 0.05), id: B.cur });
      return;
    }
    const h = pickBlade(
      B,
      this.sp,
      o.F,
      c.stage,
      clamp((o.sag - A.droop * 2) * 0.3, -0.08, 0.15) + Math.min(0.15, c.wilt),
    );
    const ob = { p, L, sway },
      sp = SPINE5.map((s) => bladePoint(h, ob, s));
    let fl = this.ground(p[0], p[2]);
    if (!this.flat) for (const q of o.px) fl = Math.max(fl, Math.min(p[1] - 0.05 * L, this.ground(q[0], q[2])));
    const id = this.node(parent, 'leaf', sp, {
      up,
      w: [0.5, 1, 0.95, 0.65, 0.1].map((k) => k * A.wid * L),
      fill: A.fill,
    });
    const bc0 = bladeColor(this.sp),
      tint = B.tint,
      kt = 1 + 0.5 * (tint[1] - 1),
      kv = kt * this.rng.range(0.94, 1.12) * (c.fresh ? 1.15 : 1);
    let col = [bc0[0] * kv * (1 + 0.4 * (tint[0] / tint[1] - 1)) * (c.fresh ? 1.08 : 1), bc0[1] * kv, bc0[2] * kv];
    if (this.stress > 0.2) {
      const k = this.stress - 0.2;
      col = [col[0] * (1 + 0.25 * k), col[1] * (1 + 0.05 * k), col[2] * (1 - 0.1 * k)];
    }
    if (c.col) col = c.col;
    const e = emitBlade(B, h, ob, {
      budget,
      dmg: c.dmg,
      col,
      floor: fl + 0.008,
      ribR: r0 * 0.4,
      age: c.dead ? 1 : c.dmg ? 0.7 : age * 0.55,
      tr: c.fresh ? 0.05 : c.dead ? -0.1 : 0,
    });
    if (!c.dead && this.q >= 0.4) this.contact(e, l, h, done);
    if (!c.dead)
      this.perches.push({
        pos: bladePoint(h, ob, 0.4),
        up: norm(madd(up, dir, 0.3 * A.droop)),
        r: clamp(L * 0.25, 0.03, 0.2),
        sway: e.swayAt(0.4),
        id,
      });
  }
  contact(e, l, h, done) {
    const m = this.B.leaf,
      d = m.d,
      { o } = l,
      A = this.A,
      end = m.n,
      [HX, , HZ] = h.F,
      p = o.p,
      L = o.Lb;
    const push = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    let any = false;
    const reg = (x, z) => (Math.abs(z - 0.25) > Math.abs(x) * 1.1 ? (z > 0.25 ? 0 : 1) : x > 0 ? 2 : 3);
    for (const other of done) {
      const b = other.l.o;
      if (dist(b.px[1], o.px[1]) > (b.Lb + L) * 0.9) continue;
      const [X, Y, Z] = other.h.F,
        c = b.p,
        sg = dot(sub(o.px[1], other.mid), Y) >= 0 ? 1 : -1,
        want = 0.03 * (L + b.Lb),
        need = [0, 0, 0, 0];
      const step = Math.max(1, (e.nv / 80) | 0);
      for (let i = e.base; i < e.base + e.nv; i += step) {
        const w = i * 20,
          rx = d[w] - c[0],
          ry = d[w + 1] - c[1],
          rz = d[w + 2] - c[2];
        const z = (rx * Z[0] + ry * Z[1] + rz * Z[2]) / b.Lb,
          zc = ((z + A.back) / (1 + A.back)) * 2 - 1;
        if (zc <= -1 || zc >= 1) continue;
        const x = Math.abs(rx * X[0] + ry * X[1] + rz * X[2]) / b.Lb;
        if (x > A.wid * Math.sqrt(1 - zc * zc)) continue;
        const y = (rx * Y[0] + ry * Y[1] + rz * Y[2] - other.prof[clamp(Math.round(z * 4), 0, 4)]) * sg;
        if (y > want || y < -0.5 * b.Lb) continue;
        const qx = d[w] - p[0],
          qy = d[w + 1] - p[1],
          qz = d[w + 2] - p[2],
          lx = (qx * HX[0] + qy * HX[1] + qz * HX[2]) / L,
          lz = (qx * HZ[0] + qy * HZ[1] + qz * HZ[2]) / L,
          rr = Math.sqrt(lx * lx + lz * lz);
        if (rr < 0.15) continue;
        const k = reg(lx, lz);
        need[k] = Math.max(
          need[k],
          Math.min(0.18 * L, (want - y) / Math.max(0.4, Math.sqrt(Math.min(1, rr * rr * 2)))),
        );
      }
      need.forEach((v, k) => {
        if (v > 0) {
          any = true;
          push[k] = madd(push[k], Y, sg * v);
        }
      });
    }
    if (any)
      for (let i = e.base; i < end; i++) {
        const w = i * 20,
          qx = d[w] - p[0],
          qy = d[w + 1] - p[1],
          qz = d[w + 2] - p[2],
          lx = (qx * HX[0] + qy * HX[1] + qz * HX[2]) / L,
          lz = (qx * HZ[0] + qy * HZ[1] + qz * HZ[2]) / L;
        const f = push[lz > 0 ? 0 : 1],
          g = push[lx > 0 ? 2 : 3],
          wf = lz * lz * (lz > 0 ? 1 : 2),
          ws = lx * lx * 1.5,
          sc = 1.6 / (1 + wf + ws);
        for (let j = 0; j < 3; j++) d[w + j] += (f[j] * wf + g[j] * ws) * sc;
      }
    const q0 = o.px[1],
      c0 = this.free(q0),
      knee = 0.2 * L;
    if (c0 < L) {
      const g = this.env.grad(...q0);
      for (let i = e.base; i < end; i++) {
        const w = i * 20,
          f = c0 + (d[w] - q0[0]) * g[0] + (d[w + 1] - q0[1]) * g[1] + (d[w + 2] - q0[2]) * g[2] - 0.02;
        if (f < knee) {
          const own =
            (f < -knee ? -f : (knee - f) ** 2 / (4 * knee)) *
            ss(0, 0.3, Math.hypot(d[w] - p[0], d[w + 1] - p[1], d[w + 2] - p[2]) / L);
          for (let j = 0; j < 3; j++) d[w + j] += g[j] * own;
        }
      }
    }
    const Q = SPINE5.map((s) => bladePoint(h, { p, L }, s));
    done.push({ l, h, prof: Q.map((q) => dot(sub(q, p), h.F[1])), mid: Q[2] });
  }
  petiole(l, r0, sw0, sw1, bud) {
    const { B, A, rng } = this,
      m = B.leaf,
      { c, o } = l;
    const seg = bud < 50 ? 4 : bud < 130 ? 5 : bud < 260 ? 7 : 9,
      n = clamp(Math.round((bud * 0.7) / (2 * seg)), 4, 18);
    const T0 = norm(sub(o.pts[1], o.pts[0])),
      Te = norm(sub(o.pts[10], o.pts[9]));
    const glen = o.Lb * 0.07;
    const into = A.peltate ? o.up : norm(madd(o.dir, o.up, -0.15));
    let ap = norm(madd(madd(Te, o.up, A.peltate ? 1.0 : 0.6), o.dir, A.peltate ? 0 : 0.3));
    if (dot(ap, Te) < (A.peltate ? 0.55 : 0.3)) ap = norm(madd(ap, Te, 0.7));
    const gl = glen * (A.peltate ? 1.6 : 0.8),
      j0 = madd(o.p, ap, -gl),
      shift = sub(j0, madd(o.p, Te, -gl)),
      span = Math.max(glen * 5, len(shift) * 4),
      ctrl = [madd(o.pts[0], T0, -(c.embed ?? r0 * 1.5))];
    const end = A.peltate ? madd(o.p, ap, -r0 * 0.25) : madd(madd(o.p, into, glen * 0.4), o.up, -r0 * 0.5);
    for (let i = 0; i < 10; i++) {
      const back = ((10 - i) / 10) * o.Lp;
      if (i && back < gl * 2.2) break;
      ctrl.push(madd(o.pts[i], shift, i ? 1 - ss(gl, span, back) : 0));
    }
    ctrl.push(j0);
    if (A.peltate) ctrl.push(madd(o.p, ap, -gl * 0.45));
    ctrl.push(end);
    const f = arcCurve(ctrl),
      pts = resampleArc(f, n);
    const gT = 1 - 1.12 * Math.min(0.3, (glen * 1.5) / f.len);
    const c0 = c.dead ? [0.06, 0.055, 0.03] : mix3(A.stem0, A.stem, 0.2),
      c1 = c.dead ? [0.07, 0.06, 0.028] : scale(A.stem, rng.range(0.93, 1.07));
    const sr_ = rng();
    m.ex = [0, clamp(c.age * 0.4), (((sr_ * 7) | 0) + 0.1 + 0.35 * ((sr_ * 7) % 1)) / 7.7, 0.3];
    const sh = c.sheath ?? A.sheath,
      inner = c.inner || [-Math.cos(o.az), 0.3, -Math.sin(o.az)];
    const radAt = (t) => r0 * (1.2 - 0.45 * Math.pow(t, 0.8)) * (1 + 0.35 * (1 - ss(0, sh + 0.05, t)));
    stalk(
      m,
      pts,
      (t) => radAt(t) * (1 + A.gen * Math.exp(-(((t - gT) / 0.05) ** 2))) * (t > 0.995 ? (A.peltate ? 0.75 : 0.5) : 1),
      seg,
      {
        inner,
        uv: petUV,
        shape: sh > 0.15 ? (t, cs) => 1 - 0.3 * Math.max(0, cs) * (1 - ss(sh * 0.6, sh + 0.1, t)) : null,
        state: (t) => {
          const k = t < gT + 0.06 && t > gT - 0.06 ? 1.12 : 1;
          m.col = scale(mix3(c0, c1, ss(0, 0.35, t)), k);
          m.ao = mix(0.86, 1, ss(0, 0.5, t));
          B.w(m, mix(sw0, sw1, t * t * 0.6 + t * 0.4), 0);
        },
      },
    );
    const sb = bud * 0.3;
    if (sh > 0.15 && sb > 24) {
      const ws = bud > 220 ? 6 : 4,
        nn = clamp(Math.round(sb / (2 * ws)), 3, 8);
      const sp = [];
      for (let i = 0; i <= nn; i++) sp.push(f(sh * Math.pow(i / nn, 1.3)));
      const b0 = m.n;
      let N = inner;
      const reach = c.axis
        ? Math.min(dist(o.pts[0], c.axis) + (c.axisR || r0) * 1.1, r0 * (this.sp === 'monstera' ? 1.3 : 2.1))
        : r0 * 1.6;
      for (let i = 0; i <= nn; i++) {
        const t = Math.pow(i / nn, 1.3),
          tt = sh * t,
          T = norm(sub(sp[Math.min(nn, i + 1)], sp[Math.max(0, i - 1)]));
        let N2 = madd(N, T, -dot(N, T));
        N = len(N2) < 1e-5 ? anyPerp(T) : norm(N2);
        const Sd = cross(T, N);
        const rr = radAt(tt) * 1.05,
          clasp = Math.pow(1 - t, 1.8),
          R = rr + Math.max(0, reach * 0.7 - rr * 0.6) * clasp + r0 * 0.3 * (1 - t);
        const span = mix(1.0, 2.3, Math.sqrt(clasp)) * (i === nn ? 0.6 : 1),
          cc = madd(sp[i], N, R - rr * (i === nn ? 0.8 : 1));
        B.w(m, mix(sw0, sw1, tt * tt * 0.6 + tt * 0.4), 0);
        m.ao = 0.9;
        for (let k = 0; k <= ws; k++) {
          const u = (k / ws) * 2 - 1,
            a = Math.PI + u * span,
            cs = Math.cos(a),
            sn = Math.sin(a);
          const D = [0, 1, 2].map((j) => N[j] * cs + Sd[j] * sn);
          m.col = scale(mix3(c0, c1, ss(0, 0.35, tt)), 1 + 0.15 * Math.abs(u) ** 3);
          m.v(
            cc[0] + D[0] * R,
            cc[1] + D[1] * R,
            cc[2] + D[2] * R,
            D[0],
            D[1],
            D[2],
            0.62 + 0.3 * (k / ws),
            0.15 + 0.3 * t,
          );
        }
      }
      for (let i = 0; i < nn; i++)
        for (let k = 0; k < ws; k++) {
          const a = b0 + i * (ws + 1) + k;
          m.quad(a, a + 1, a + ws + 2, a + ws + 1);
        }
    }
  }
  spear(base, dir, Lp, Lb, parent, bud, sw0 = 0) {
    const { B, A, rng } = this,
      m = B.leaf;
    B.organ();
    let D = norm(dir);
    const tipf = this.free(madd(base, D, Lp + Lb));
    if (tipf < 0.05) {
      const g = this.env.grad(...madd(base, D, Lp));
      D = norm(madd(D, g, 0.6));
      Lp *= 0.7;
      Lb *= 0.7;
    }
    let side = cross(D, UP);
    side = len(side) < 0.1 ? anyPerp(D) : norm(side);
    side = rotateAxis(side, D, rng.range(-1, 1));
    const cur = rng.range(0.05, 0.14),
      at = (t) => madd(madd(base, D, t * (Lp + Lb)), side, cur * (Lp + Lb) * t * t);
    const f0 = Lp / (Lp + Lb),
      r0 = Lb * A.pet * 1.1,
      sw1 = sw0 + (0.3 * (Lp + Lb)) / this.h;
    const id = this.node(parent, 'stem', [at(0), at(f0 * 0.5), at(f0), at(1)], { r: [r0, r0 * 0.3] });
    const col = bladeColor(this.sp).map((v) => v * 1.3),
      rnd = (rng.int(0, 6) + 0.2) / 7.7;
    m.ex = [0, 0.1, rnd, 0.35];
    const np = Math.max(3, Math.round(bud / 80)),
      pp = [];
    for (let i = 0; i <= np; i++) pp.push(at(-0.03 + ((f0 + 0.06) * i) / np));
    stalk(m, pp, (t) => r0 * (1.2 - 0.4 * t), bud > 200 ? 6 : 4, {
      uv: petUV,
      state: (t) => {
        m.col = mix3(A.stem, col, t);
        B.w(m, sw0 + (sw1 - sw0) * f0 * t);
      },
    });
    leafMat(m, col, 1, 0, 0.05, rnd, 0.55, 1);
    const nv = clamp(Math.round(Math.sqrt(bud / 4)), 5, 14),
      nu = clamp(Math.round(bud / 2.6 / nv), 7, 22),
      R = Lb * 0.055,
      turns = 1.7,
      open = rng.range(0.3, 1);
    const b0 = m.n,
      hand = rng.sign();
    for (let j = 0; j <= nv; j++) {
      const t = j / nv,
        c = at(f0 + (1 - f0) * t),
        T = norm(sub(at(f0 + (1 - f0) * t + 0.01), at(f0 + (1 - f0) * t - 0.01)));
      const X = norm(madd(side, T, -dot(side, T))),
        Y = cross(T, X);
      const prof = t < 0.3 ? mix(0.35, 1, ss(0, 0.3, t)) : Math.pow(Math.max(0.02, 1 - (t - 0.3) / 0.7), 0.75);
      B.w(m, mix(sw0, sw1, f0 + (1 - f0) * t), 0.2 * t);
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          a = (u * turns + t * 0.5) * TAU * hand,
          lip = ss(0.75, 1, u) * open * (1 - ss(0.2, 0.8, t));
        const rr = R * prof * (0.35 + 0.75 * u) * (1 + 0.9 * lip),
          cs = Math.cos(a),
          sn = Math.sin(a);
        const dx = X[0] * cs + Y[0] * sn,
          dy = X[1] * cs + Y[1] * sn,
          dz = X[2] * cs + Y[2] * sn;
        m.ao = 0.88 + 0.12 * u;
        m.v(c[0] + dx * rr, c[1] + dy * rr, c[2] + dz * rr, -dx, -dy, -dz, 0.5 + 0.5 * u, t);
      }
    }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = b0 + j * (nu + 1) + i;
        if (hand > 0) m.quad(a, a + nu + 1, a + nu + 2, a + 1);
        else m.quad(a, a + 1, a + nu + 2, a + nu + 1);
      }
    return id;
  }
  heading() {
    let v = H(this.rng() * TAU);
    if (this.lean > 0.1) v = madd(v, H(this.laz), this.lean * 6);
    const ol = Math.hypot(...this.off);
    if (ol > 0.05) v = madd(v, [this.off[0] / ol, 0, this.off[1] / ol], 3);
    if (this.blocked) v = madd(v, this.away, 8 * this.blocked);
    return Math.atan2(v[2], v[0]);
  }
  bias(az, k = 1) {
    let v = H(az);
    if (this.lean > 0.05) v = madd(v, H(this.laz), this.lean * 0.9 * k * (1.2 - 0.6 * this.I));
    if (this.blocked) v = madd(v, this.away, 1.3 * this.blocked);
    return Math.atan2(v[2], v[0]);
  }
  traits(t, fresh = false) {
    const r = this.rng,
      age = clamp(mix(0.85, 0.18, t) + this.stress * 0.2 + r.range(-0.08, 0.08) - this.care * 0.08, 0.05, 1);
    const pd = t < 0.6 ? ((0.7 * (0.6 - t)) / 0.6) * (0.35 + this.stress) * (1 - 0.8 * this.care) : 0;
    const dmg = !fresh && !this.dmgd && r() < pd ? r.range(0.2, 0.45) : 0;
    if (dmg && this.stress < 0.6) this.dmgd = true;
    return { age: fresh ? 0.12 : age, dmg, fresh };
  }
  deadCol() {
    return {
      dead: true,
      age: 1,
      dmg: 0.98,
      col: scale([0.07, 0.052, 0.026], this.rng.range(0.8, 1.2)),
      stage: 3,
      wilt: 0.05,
      roll: this.rng.sign() * 0.35,
      follow: 0,
    };
  }
}
const TURNS = [
  [0.5, 0.3, -0.15],
  [-0.5, -0.3, -0.15],
  [0.4, -0.35, 0.2],
  [-0.4, 0.35, 0.2],
  [0, 0.4, -0.35],
  [0.7, 0, 0.1],
  [-0.7, 0, 0.1],
];
const SPINE5 = [0, 0.25, 0.5, 0.75, 1];
const TRIES = [
  [0.35, 0, 1, 0],
  [-0.35, 0, 1, 0],
  [0, 0.15, 0.9, 0.1],
  [0, -0.15, 1.05, -0.1],
  [0.7, 0.05, 0.95, 0],
  [-0.7, 0.05, 0.95, 0],
  [0.2, 0.2, 1.12, 0.15],
  [-0.2, -0.2, 0.85, -0.2],
  [1.1, 0.1, 0.9, 0],
  [-1.1, 0.1, 0.9, 0],
  [0.5, 0.25, 0.8, 0.3],
  [-0.5, 0.25, 0.8, 0.3],
  [1.6, 0.1, 0.85, 0],
  [-1.6, 0.1, 0.85, 0],
  [0, 0.3, 0.7, 0.3],
  [2.3, 0.1, 0.85, 0],
];
function segD(p, a, b) {
  const ex = b[0] - a[0],
    ey = b[1] - a[1],
    ez = b[2] - a[2],
    l2 = ex * ex + ey * ey + ez * ez || 1e-9;
  let x = p[0] - a[0],
    y = p[1] - a[1],
    z = p[2] - a[2];
  const t = clamp((x * ex + y * ey + z * ez) / l2);
  x -= ex * t;
  y -= ey * t;
  z -= ez * t;
  return Math.sqrt(x * x + y * y + z * z);
}
const petUV = (u, t) => [0.62 + 0.3 * u, 0.15 + 0.6 * t];
function clearPts(P, pts, pad) {
  for (let i = 1; i < pts.length; i++) {
    const f = P.free(pts[i]) - pad;
    if (f < 0) {
      const g = P.env.grad(...pts[i]);
      pts[i] = madd(pts[i], g, Math.min(-f, P.h));
    }
  }
  return pts;
}
function woody(P, pts, rad, bud, col, o = {}) {
  const { B, rng } = P,
    m = B.bark,
    seg = bud < 150 ? 5 : bud < 500 ? 8 : 12,
    n = clamp(Math.round(bud / (2 * seg)), 4, 40);
  const f = spline(pts),
    pp = [];
  for (let i = 0; i <= n; i++) pp.push(f(i / n));
  const rnd = rng(),
    nodesK = o.nodes || 8;
  barkMat(m, col, 3, rnd, 0, o.wet ?? 0.2);
  const end = norm(sub(pp[n], pp[n - 1]));
  pp.push(madd(pp[n], end, rad(1) * 0.7));
  stalk(
    m,
    pp,
    (t, i) => {
      if (i === n + 1) return rad(1) * 0.15;
      const u = i / n;
      return rad(u) * (n >= nodesK * 2 ? 1 + 0.08 * Math.cos(u * nodesK * TAU) : 1);
    },
    seg,
    {
      shape: seg >= 8 ? (t, c, s) => 1 + 0.1 * (noise(t * 9 + c, s + rnd * 9, 4) - 0.5) * (o.rough ?? 1) : null,
      state: (t, i) => {
        const u = Math.min(1, i / n);
        m.col = o.col1 ? mix3(col, o.col1, ss(o.from ?? 0.5, 1, u)) : col;
        m.ao = mix(0.86, 0.97, ss(0, 0.3, u));
        B.w(m, (o.sw || 0) * u * u);
      },
    },
  );
  return f;
}
function airRoot(P, p, out, rad, bud, reach, col) {
  const { B, rng, h } = P,
    m = B.bark,
    gy = P.ground(p[0], p[2]),
    drop = p[1] - gy;
  if (drop < 0.03 * h) return;
  const fall = drop * reach,
    n = clamp(Math.round(bud / 8), 4, 14),
    pts = [madd(p, out, -rad * 2)];
  const lam = 0.06 * h + 4 * rad,
    ph = rng() * 40,
    amp = 0.09 * fall + rad * 4,
    sd = [-out[2], 0, out[0]],
    spread = rad * 4 + fall * rng.range(0.12, 0.35);
  let cur = p;
  const needF = P.free(p) < fall;
  for (let i = 0; i <= n; i++) {
    const s = (fall * i) / n,
      o = spread * (1 - Math.exp(-s / (lam + spread * 0.5))) + rad * 1.5,
      w = (noise((s / h) * 5 + ph, 1, 3) - 0.5) * 2 * amp * ss(0, 0.2 * h, s),
      w2 = (noise((s / h) * 4 + ph, 7, 3) - 0.5) * amp * ss(0, 0.2 * h, s);
    cur = [p[0] + out[0] * (o + w2) + sd[0] * w, p[1] - s, p[2] + out[2] * (o + w2) + sd[2] * w];
    const g = P.flat ? P.root[1] : P.ground(cur[0], cur[2]);
    if (needF && P.free(cur) < rad) {
      const g = P.env.grad(...cur);
      cur = madd(cur, g, rad - P.free(cur));
    }
    if (i === n && reach >= 1) cur[1] = g - 0.03;
    else if (cur[1] < g + rad) {
      cur[1] = g - 0.02;
      pts.push(cur);
      break;
    }
    pts.push(cur);
  }
  barkMat(m, col, 3, rng(), 0, 0.25, 0.92);
  const rooted = reach >= 1,
    tipc = [0.09, 0.08, 0.05];
  stalk(
    m,
    pts,
    (t) => rad * (rooted ? (1 - 0.25 * t) * (1 + 0.8 * ss(0.9, 1, t)) : t > 0.99 ? 0.3 : 1 - 0.4 * t),
    bud < 60 ? 3 : bud < 150 ? 4 : 5,
    {
      state: (t) => {
        m.col = rooted ? col : mix3(col, tipc, ss(0.8, 1, t));
        B.w(m, rooted ? 0.03 * Math.sin(t * 3.14) : 0.15 * t);
      },
    },
  );
}
function monstera(B, S) {
  const P = new Plant(B, S, 'monstera'),
    { rng, h, r, A } = P,
    t0 = B.tris,
    cap = P.cap;
  const head = P.heading(),
    hd = H(head),
    ol = Math.hypot(...P.off);
  const Lm = Math.min(h * A.leafK, r * 0.66) * P.lk * mix(1.06, 0.96, P.I) * (1 - 0.12 * P.stress);
  const nTot = P.count(0.45 + 0.5 * P.age + 0.25 * (h - 1.2), 5, 480);
  const nS = nTot >= 19 ? 4 : nTot >= 9 ? 3 : nTot >= 6 ? 2 : 1;
  const sr = Lm * 0.055,
    base = P.root,
    stemCol = [0.05, 0.056, 0.033];
  let left = nTot,
    rootId = -1;
  const hand = rng.sign(),
    HS = [0.95, 0.9, 0.72, 0.55],
    WS = [[1], [0.55], [0.44, 0.36], [0.36, 0.32, 0.2]][nS - 1];
  for (let s = 0; s < nS; s++) {
    const n = s === nS - 1 ? left : Math.round(nTot * WS[s]);
    left -= n;
    const k0 = s ? HS[s] + jit(rng, 0.08) : 1,
      sa = s ? P.bias(head + hand * (s * 2.1 + jit(rng, 0.6))) : head,
      out = H(sa);
    const topY = Math.max(sr * 2, h * k0 - Lm * 1.3);
    const foot = s ? madd(base, out, sr * 1.5) : base;
    if (
      s &&
      (Math.abs(P.ground(foot[0], foot[2]) - base[1]) > 0.15 || P.free([foot[0], base[1] + 0.3 * h, foot[2]]) < 0.1)
    ) {
      foot[0] = base[0];
      foot[2] = base[2];
    }
    const runL = s ? r * rng.range(0.22, 0.34) : r * rng.range(0.12, 0.2),
      end = s ? madd(foot, out, runL) : madd(P.ctr, out, runL * 0.6);
    const g0 = P.ground(foot[0], foot[2]),
      g1 = P.ground(end[0], end[2]),
      side = H(sa + 1.57),
      wig = rng.range(0.03, 0.09) * h * rng.sign();
    const path = [[foot[0], g0 - 0.08, foot[2]]];
    for (let i = 1; i <= 5; i++) {
      const t = i / 5,
        q = madd(mix3(foot, end, 1 - (1 - t) ** 2), side, wig * Math.sin(t * 3));
      q[1] = mix(g0, g1, t) + sr * 0.5 + topY * t * t * (1.4 - 0.4 * t);
      path.push(q);
    }
    clearPts(P, path, sr * 2);
    const rs = sr * mix(1, k0, 0.6),
      id = P.node(rootId, 'stem', path, { r: [rs, rs * 0.9] });
    if (!s) rootId = id;
    const f = woody(P, path, (t) => rs * mix(0.85, 1.05, t), clamp((cap * 0.04) / nS, 40, 600), stemCol, {
      col1: [0.04, 0.06, 0.028],
      from: 0.2,
      sw: 0.06,
      nodes: n + 2,
    });
    const face = sa + jit(rng, 0.5),
      width = s ? rng.range(1.8, 2.6) : rng.range(2.5, 3.1),
      ph = rng();
    for (let k = n - 1; k >= 0; k--) {
      const t = n > 1 ? clamp((k + jit(rng, 0.3) * (k > 0 && k < n - 1)) / (n - 1)) : 1,
        u = mix(0.5, 0.98, t),
        c = f(u);
      const sl = ((k * 0.618 + ph) % 1) * 2 - 1,
        az = P.bias(face + sl * width + jit(rng, 0.35), 0.9),
        o = H(az);
      const fresh = !s && k === n - 1 && n > 4;
      const Lb = Lm * mix(0.88, 1.05, ss(0, 0.6, t)) * mix(1, k0, 0.4) * (fresh ? 0.85 : 1) * rng.range(0.85, 1.12);
      const mtr = P.age * 1.5 + t * 0.8 + 1.0 + (P.I - 0.5) * 0.9 + (h - 1.4) * 0.5 + jit(rng, 0.5) - s * 0.5;
      const stage = clamp(Math.floor(mtr * 1.3), s < 2 && h > 1.1 ? 2 : 0, 3);
      const th0 = clamp(mix(0.85, 1.25, t) + jit(rng, 0.2), 0.65, 1.45);
      const rise = Math.max(Lm * 0.3, h * k0 * mix(0.62, 0.97, Math.sqrt(t)) - (c[1] - base[1]));
      const Lp = clamp(rise / Math.sin(th0 - 0.15), Lb * 0.9, Lb * 1.55) * rng.range(0.88, 1.12);
      const G = (0.14 + 0.14 * (1 - t)) * rng.range(0.7, 1.4) * (1 + 1.5 * P.stress);
      const target =
        mix(-0.7, -0.18, t) + mix(0.15, -0.1, P.I) - 0.15 * P.stress + (((k * 0.382 + ph) % 1) - 0.5) * 0.8;
      P.grow({
        ...P.traits(t, fresh),
        stage,
        base: madd(c, o, rs * 0.5),
        axis: c,
        axisR: rs,
        Lp,
        Lb,
        th0,
        bend: mix(-0.8, -0.45, t) + jit(rng, 0.2),
        G,
        target,
        az,
        adapt: 0.85,
        jmax: 0.8,
        parent: id,
        sw0: 0.06 * u * u,
        yaw: jit(rng, 0.4),
        range: 1.2,
        inner: [-o[0], 0.5, -o[2]],
      });
    }
    if (!s) {
      const nR = Math.round(
        mix(2, 6, P.age) * (P.q < 0.3 ? 0.6 : 1) * (1.2 - 0.6 * P.care) * mix(0.7, 1.1, clamp(S.moist)),
      );
      for (let i = 0; i < nR; i++) {
        const u = mix(0.45, 0.85, (i + rng()) / nR),
          d = H(head + Math.PI + rng.range(-1.8, 1.8));
        airRoot(
          P,
          madd(f(u), d, sr * 0.6),
          d,
          sr * rng.range(0.16, 0.24),
          clamp((cap * 0.03) / nR, 30, 140),
          rng() < 0.7 ? 1.05 : 0.6,
          [0.07, 0.058, 0.04],
        );
      }
      if (P.care < 0.35 && P.stress > 0.2 + 0.8 * rng())
        P.grow({
          ...P.deadCol(),
          base: f(0.5),
          Lp: Lm * 0.9,
          Lb: Lm * 0.75,
          th0: 0.7,
          bend: -0.8,
          G: 1.0,
          target: -1.1,
          az: face + 2.5,
          parent: id,
          adapt: 0.3,
        });
      P.spear(f(1), add(UP, scale(hd, 0.4)), Lm * 0.35, Lm * 0.7, id, clamp(cap * 0.015, 60, 350), 0.06);
    }
  }
  P.emit(cap - (B.tris - t0));
}
function crownOnCaudex(P, origin, hgt, Rm, n, Lm, o = {}) {
  const { rng, sp } = P,
    cap = P.cap * (o.share ?? 1);
  const up_ = sp === 'alocasia',
    face = o.az,
    to = H(face);
  const rs = Lm * 0.095,
    trunkH = up_ ? hgt * mix(0.12, 0.24, P.age) * (o.trunk ?? 1) : rs * 0.8 + hgt * 0.03;
  const tip = [
    origin[0] + (o.offx || 0) * 0.5 + to[0] * trunkH * 0.6,
    origin[1] + trunkH,
    origin[2] + (o.offz || 0) * 0.5 + to[2] * trunkH * 0.6,
  ];
  const foot = [origin[0], origin[1] - Math.max(0.06, rs), origin[2]],
    along = (k) => [mix(foot[0], tip[0], k * k), mix(foot[1], tip[1], k), mix(foot[2], tip[2], k * k)];
  const path = clearPts(P, [foot, along(0.33), along(0.66), tip], rs);
  const T = path[3],
    id = P.node(o.parent ?? -1, 'stem', path, { r: [rs, rs * 0.8] });
  const rad = (t) => rs * mix(1.0, 0.95, t);
  woody(P, path, rad, clamp(cap * 0.03, 30, 450), up_ ? [0.058, 0.055, 0.038] : [0.05, 0.058, 0.034], {
    col1: P.A.stem0,
    from: up_ ? 0.3 : 0.1,
    nodes: 6,
    sw: 0.03,
    wet: up_ ? 0.2 : 0.5,
  });
  if (trunkH > 0.1) P.solids.push([path[0], T, rs]);
  const az0 = rng() * TAU,
    avail = hgt - trunkH;
  for (let k = n - 1; k >= 0; k--) {
    const t = n > 1 ? k / (n - 1) : 1,
      fresh = !o.small && k === n - 1 && n > 3;
    const rel = wrapA(az0 + k * GOLD + jit(rng, 0.45) - face) * (o.small ? 0.85 : 0.85),
      az = P.bias(face + rel, 1.1),
      d = H(az),
      fore = Math.cos(rel) * (o.small ? 0.5 : 1);
    const Lb = Lm * (fresh ? 0.78 : mix(0.85, 1.05, ss(0, 0.6, t))) * rng.range(0.86, 1.12);
    const spread = clamp(Rm / (hgt * 0.58), 0.75, 1.35),
      odd = rng();
    let Lp,
      th0,
      bend,
      target,
      G,
      jmin = -2.4,
      jmax = 0.5,
      prof;
    if (up_) {
      th0 = clamp(mix(1.28, 1.5, t) + jit(rng, 0.1) - fore * 0.35 + (o.small ? 0.05 : 0), 1.15, 1.55);
      bend = mix(-0.6, -0.4, t) * spread - 0.05 * fore - jit(rng, 0.12);
      prof = (q) => 0.4 + 1.2 * q;
      Lp = (avail - Lb * 0.45) * (mix(0.8, 1.02, t) + jit(rng, 0.1)) * (fresh ? 0.95 : 1);
      target = mix(0.5, 1.05, t) + 0.08 * P.I - 0.1 * P.stress + jit(rng, 0.3) - 0.1 * fore;
      G = (0.05 + 0.06 * (1 - t) + 0.05 * odd) * (1 + 2 * P.stress);
      jmax = 0.4;
      jmin = -1.3;
    } else {
      Lp = avail * (mix(0.78, 1.12, t) + jit(rng, 0.08)) * (fresh ? 0.92 : 1);
      th0 = mix(1.15, 1.42, t) - 0.06 * fore + jit(rng, 0.1);
      bend = mix(-1.05, -0.6, t) * spread;
      prof = (q) => 0.6 + 2.2 * q ** 4;
      target = mix(-1.1, -0.65, t) + mix(0.3, -0.15, P.I) - 0.2 * P.stress + jit(rng, 0.35);
      G = (0.16 + 0.16 * (1 - t)) * (1 + 2 * P.stress);
    }
    const ring = rad(1) * mix(0.75, 0.25, t),
      b = madd([T[0], T[1] - rs * (1 - t) * 1.2, T[2]], d, ring * 0.6);
    const mat = P.age + jit(rng, 0.2),
      tr = P.traits(t, fresh);
    const stage = fresh ? 1 : tr.age > 0.72 || t < 0.25 ? 3 : mat < 0.4 ? 1 : 2;
    P.grow({
      ...tr,
      stage,
      small: o.small,
      base: b,
      axis: [T[0], b[1], T[2]],
      axisR: ring * 0.8,
      embed: rs * 0.8,
      Lp,
      Lb,
      th0,
      bend,
      G,
      target,
      az,
      jmin,
      jmax,
      prof,
      parent: id,
      sw0: 0.03,
      range: 1.2,
    });
  }
  if (!o.small && P.care < 0.35 && rng() < 0.15 + 0.6 * P.stress) {
    const az = az0 - GOLD,
      d = H(az);
    P.grow({
      ...P.deadCol(),
      base: madd([T[0], T[1] - rs, T[2]], d, rad(1) * 0.7),
      Lp: Math.min(avail * 0.45, trunkH * 0.6 + Lm * 0.6),
      Lb: Lm * 0.8,
      th0: 0.9,
      bend: -1.3,
      G: 1.2,
      target: -1.1,
      az,
      parent: id,
      adapt: 0.2,
      petK: 0.8,
      sheath: 0.3,
    });
  }
  if (!o.small)
    P.spear(
      [T[0], T[1] - rs * 0.5, T[2]],
      [to[0] * 0.3, 1, to[2] * 0.3],
      avail * 0.3,
      Lm * 0.7,
      id,
      clamp(P.cap * 0.02, 60, 400),
      0.03,
    );
  return id;
}
function spot(P, org, a, dd) {
  const q = [org[0] + Math.cos(a) * dd, 0, org[2] + Math.sin(a) * dd];
  q[1] = P.ground(q[0], q[2]);
  return Math.abs(q[1] - org[1]) > 0.12 ||
    P.free([q[0], q[1] + 0.2 * P.h, q[2]]) < 0.15 * P.h ||
    (P.env.path && P.env.path(q[0], q[2]) < 0.05 && P.env.path(org[0], org[2]) >= 0.05)
    ? null
    : q;
}
function rosette(sp) {
  return (B, S) => {
    const P = new Plant(B, S, sp),
      { rng, h, r, A } = P,
      t0 = B.tris;
    const Lm =
      Math.min(h * A.leafK, r * (P.sp === 'alocasia' ? 0.74 : P.sp === 'philodendron' ? 0.8 : 0.64)) *
      P.lk *
      mix(1.06, 0.96, P.I) *
      (1 - 0.12 * P.stress);
    const nAll = P.count(0.4 + 0.5 * P.age + (h - 1.0) * 0.3, 4, 300),
      ol = Math.hypot(...P.off),
      head = P.heading();
    let org = P.root.slice(),
      parent = -1;
    if (ol > 0.2 * h) {
      const rr = Lm * 0.1,
        e = [P.root[0] + P.off[0] * 0.8, 0, P.root[2] + P.off[1] * 0.8];
      e[1] = P.ground(e[0], e[2]);
      const path = [[P.root[0], P.root[1] - 0.05, P.root[2]]];
      for (let i = 1; i <= 4; i++) {
        const q = mix3(P.root, e, i / 4);
        q[1] = P.ground(q[0], q[2]) + rr * 0.4;
        path.push(q);
      }
      clearPts(P, path, rr);
      parent = P.node(-1, 'stem', path, { r: [rr, rr] });
      woody(P, path, () => rr, clamp(P.cap * 0.02, 40, 300), [0.052, 0.058, 0.036]);
      org = path[4].slice();
      org[1] = P.ground(org[0], org[2]);
    }
    const nOff = nAll >= 18 ? 3 : nAll >= 9 ? 2 : nAll >= 6 ? 1 : 0,
      KS = [0.84, 0.68, 0.52],
      hand = rng.sign(),
      offs = [];
    let rest = nAll;
    for (let i = 0; i < nOff; i++) {
      const a = P.bias(head + hand * (0.9 + i * 1.7 + jit(rng, 0.6))),
        k = KS[i] * rng.range(0.9, 1.1),
        q = spot(P, org, a, r * rng.range(0.15, 0.28));
      if (!q) continue;
      const m = Math.max(3, Math.round(nAll * [0.3, 0.22, 0.16][i]));
      rest -= m;
      offs.push({ a, k, q, m });
    }
    const id = crownOnCaudex(P, org, h, r, rest, Lm, {
      parent,
      az: head,
      offx: P.off[0] * (parent >= 0 ? 0.2 : 0.8),
      offz: P.off[1] * (parent >= 0 ? 0.2 : 0.8),
      share: 0.6,
    });
    for (const { a, k, q, m } of offs)
      crownOnCaudex(P, q, h * k, r * k * 1.1, m, Lm * mix(1, k, 0.55), {
        small: true,
        parent: id,
        share: 0.25,
        az: a,
        trunk: 0.7,
      });
    P.emit(P.cap - (B.tris - t0));
  };
}
function philodendron(B, S) {
  const P = new Plant(B, S, 'philodendron'),
    { rng, h, r, A } = P,
    t0 = B.tris,
    head = P.heading();
  const Lm =
    Math.min(h * A.leafK, r * (P.sp === 'alocasia' ? 0.74 : P.sp === 'philodendron' ? 0.8 : 0.64)) *
    P.lk *
    mix(1.06, 0.96, P.I) *
    (1 - 0.12 * P.stress);
  const nAll = P.count(0.4 + 0.5 * P.age + (h - 1) * 0.4, 5, 440),
    nC = nAll >= 17 ? 3 : nAll >= 10 ? 2 : 1,
    hand = rng.sign();
  let rootId = -1,
    left = nAll;
  for (let s = 0; s < nC; s++) {
    let org = P.root;
    const hd0 = s ? P.bias(head + hand * (1.8 + (s - 1) * 1.9 + jit(rng, 0.5)), 0.8) : head,
      hd = H(hd0),
      k0 = s ? [0, 0.7, 0.5][s] + jit(rng, 0.07) : 1;
    if (s && !(org = spot(P, P.root, hd0, r * 0.22))) continue;
    const n = s === nC - 1 ? left : Math.round(nAll * (s ? 0.3 : nC > 2 ? 0.5 : nC > 1 ? 0.62 : 1));
    left -= n;
    const L = Lm * mix(1, k0, 0.25),
      rs = L * 0.09,
      HH = h * k0,
      trunkH = HH * mix(0.25, 0.4, P.age),
      lean = r * rng.range(0.15, 0.32) * k0 + (s ? 0 : Math.hypot(...P.off)),
      share = n / nAll;
    const b = org,
      top = [b[0] + hd[0] * lean, b[1] + trunkH, b[2] + hd[2] * lean];
    const path = clearPts(
      P,
      [
        [b[0], b[1] - 0.07, b[2]],
        [b[0] + hd[0] * lean * 0.15, b[1] + rs, b[2] + hd[2] * lean * 0.15],
        [b[0] + hd[0] * lean * 0.65, b[1] + trunkH * 0.45, b[2] + hd[2] * lean * 0.65],
        top,
      ],
      rs * 1.5,
    );
    const T = path[3],
      Tan = norm(add(sub(path[3], path[2]), [0, 0.6 * trunkH + 0.1, 0]));
    const id = P.node(rootId, 'stem', path, { r: [rs, rs * 1.1] });
    if (!s) rootId = id;
    const f = woody(
      P,
      path,
      (t) => rs * mix(0.9, 1.15, t),
      clamp(P.cap * 0.06 * share, 40, 900),
      [0.062, 0.06, 0.042],
      { col1: [0.048, 0.064, 0.03], nodes: 8, rough: 1.5, sw: 0.04, from: 0.5 },
    );
    P.solids.push([path[1], T, rs]);
    const az0 = rng() * TAU,
      avail = HH - trunkH;
    const nR = Math.max(1, Math.round(mix(3, 8, P.age) * share * 1.2 * (P.q < 0.3 ? 0.6 : 1) * (1.15 - 0.5 * P.care)));
    for (let i = 0; i < nR; i++) {
      const c = f(mix(0.35, 0.9, (i + 0.5) / nR)),
        out = H(i * GOLD + az0);
      airRoot(
        P,
        madd(c, out, rs * 0.8),
        out,
        rs * rng.range(0.1, 0.16),
        clamp((P.cap * 0.04 * share) / nR, 24, 110),
        rng() < 0.75 ? 1.05 : 0.6,
        [0.068, 0.058, 0.04],
      );
    }
    for (let k = n - 1; k >= 0; k--) {
      const t = n > 1 ? k / (n - 1) : 1,
        fresh = !s && k === n - 1;
      const rel = wrapA(az0 + k * GOLD + jit(rng, 0.4) - hd0) * (s ? 0.65 : 0.85),
        az = P.bias(hd0 + rel, 0.9),
        d = H(az),
        fore = Math.cos(rel);
      const Lb = L * (fresh ? 0.85 : mix(0.95, 1.08, ss(0, 0.5, t))) * rng.range(0.86, 1.12);
      const Lp =
        Lb * mix(0.8, 1.25, t) * rng.range(0.85, 1.15) * (1 + 0.1 * fore) * clamp(avail / (L * 1.5), 0.85, 1.3);
      const th0 = clamp(mix(0.55, 1.35, t) + mix(-0.1, 0.08, P.I) + jit(rng, 0.18) - 0.15 * fore, 0.4, 1.5);
      const target = mix(-0.75, 0.25, t) + mix(0.2, -0.1, P.I) - 0.2 * P.stress + jit(rng, 0.35) - 0.1 * fore;
      const mtr = P.age * 2 + 0.3 + (P.I - 0.5) * 0.8 + (h - 1) + jit(rng, 0.3) - s * 0.5;
      const tr = P.traits(t, fresh),
        stage = clamp(Math.round(mtr * 1.3), 1, 2) + (t < 0.25 ? 1 : 0);
      const base = madd(madd(T, Tan, -rs * 2.2 * (1 - t)), d, rs * 0.8);
      P.grow({
        ...tr,
        stage: Math.min(3, fresh ? Math.max(1, stage - 1) : stage),
        small: s > 0,
        base,
        Lp,
        Lb,
        th0,
        bend: mix(-0.7, -0.4, t) + jit(rng, 0.2),
        G: (0.15 + 0.25 * (1 - t)) * (1 + 2 * P.stress),
        target,
        az,
        parent: id,
        sw0: 0.04,
        jmin: -1.5,
        jmax: 0.3,
        range: 1.2,
      });
    }
    if (!s) {
      if (P.care < 0.35 && rng() < 0.1 + 0.5 * P.stress) {
        const a = az0 - GOLD;
        P.grow({
          ...P.deadCol(),
          base: madd(madd(T, Tan, -rs * 2.2), H(a), rs * 0.8),
          Lp: Math.min(avail, trunkH + 0.3 * h) * 0.8,
          Lb: Lm * 0.8,
          th0: 0.4,
          bend: -1.2,
          G: 1.5,
          target: -1.15,
          az: a,
          parent: id,
          adapt: 0.2,
        });
      }
      P.spear(
        madd(T, Tan, -rs * 0.3),
        add(Tan, [0, 1.5, 0]),
        Lm * 0.3,
        Lm * 0.7,
        id,
        clamp(P.cap * 0.02, 60, 400),
        0.04,
      );
    }
  }
  P.emit(P.cap - (B.tris - t0));
}
export const CATALOG = {};
for (const [sp, build] of [
  ['monstera', monstera],
  ['alocasia', rosette('alocasia')],
  ['colocasia', rosette('colocasia')],
  ['philodendron', philodendron],
])
  CATALOG[sp] = { kind: 'broad', stiff: ARCH[sp].stiff, build };
