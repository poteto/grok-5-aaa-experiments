import {
  Mesh,
  X,
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  anyPerp,
  makeRng,
  clamp,
  mix,
  ss,
  dist,
  TAU,
  GOLD,
  UP,
  noise,
  place,
} from './plants-flora.js';
import { SPECIES, costOf } from './plants-cat.js';
const PI = Math.PI,
  xp = X.apply;
const stream = (seed, k) => makeRng((Math.imul((seed | 0) + 17, 0x9e3779b1) ^ Math.imul(k + 3, 0x85ebca6b)) >>> 0 || 7);
const perp = (v, n) => {
  const q = madd(v, n, -dot(v, n)),
    l = len(q);
  return l < 1e-4 ? anyPerp(n) : scale(q, 1 / l);
};
const horiz = (v) => {
  const l = Math.hypot(v[0], v[2]);
  return l < 1e-5 ? [1, 0, 0] : [v[0] / l, 0, v[2] / l];
};
const azv = (a) => [Math.cos(a), 0, Math.sin(a)];
const lift = (h, el) => {
  const c = Math.cos(el);
  return [h[0] * c, Math.sin(el), h[2] * c];
};
const mulc = scale;
function ramp(stops) {
  return (t) => {
    for (let i = 1; i < stops.length; i++)
      if (t <= stops[i][0]) {
        const a = stops[i - 1],
          b = stops[i];
        return mix3(a[1], b[1], ss(a[0], b[0], t));
      }
    return stops.at(-1)[1];
  };
}
function shape(a, b, base = 0.1) {
  const pk = a / (a + b),
    n = pk ** a * (1 - pk) ** b,
    T = new Float32Array(65);
  for (let i = 0; i < 64; i++) {
    const t = Math.max(1e-4, i / 64),
      w = (t ** a * (1 - t) ** b) / n;
    T[i] = t < pk ? base + (1 - base) * w : w;
  }
  return (t) => {
    const f = clamp(t) * 64,
      i = Math.min(63, f | 0);
    return T[i] + (T[i + 1] - T[i]) * (f - i);
  };
}
function mat(m, mode, rnd, tr, age = 0.4, dmg = 0) {
  m.ex[0] = mode + Math.min(0.98, dmg) * 0.99;
  m.ex[1] = clamp(age);
  m.ex[2] = rnd;
  m.ex[3] = clamp(tr);
}
function own(m) {
  m.col = [0, 0, 0];
  m.wind = [0, 0, 0, 0];
  m.ex = [0, 0, 0, 0];
  return m;
}
function stitch(m, a0, na, b0, nb) {
  if (na === nb) {
    for (let i = 0; i < na - 1; i++) m.quad(a0 + i, a0 + i + 1, b0 + i + 1, b0 + i);
    return;
  }
  if (nb === 1) {
    for (let i = 0; i < na - 1; i++) m.tri(a0 + i, a0 + i + 1, b0);
    return;
  }
  if (na === 1) {
    for (let i = 0; i < nb - 1; i++) m.tri(a0, b0 + i + 1, b0 + i);
    return;
  }
  let i = 0,
    j = 0;
  while (i < na - 1 || j < nb - 1) {
    const fa = (i + 1) / (na - 1),
      fb = (j + 1) / (nb - 1);
    if (j >= nb - 1 || (i < na - 1 && fa <= fb + 1e-6)) {
      m.tri(a0 + i, a0 + i + 1, b0 + j);
      i++;
    } else {
      m.tri(a0 + i, b0 + j + 1, b0 + j);
      j++;
    }
  }
}
const perpCross = (N, T) => {
  const s = cross(N, T),
    l = len(s);
  return l < 1e-4 ? anyPerp(T) : scale(s, 1 / l);
};
const mixv = (a, x, b, y) => [a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y];
function grow(o, T0, N0, L, n, bend, twist = 0, yaw = 0, ts = null) {
  let T = norm(T0),
    S = perpCross(N0, T),
    N = cross(T, S),
    p = o.slice(),
    prev = 0;
  const F = [],
    bf = fn(bend),
    sub_ = n > 10 ? 1 : 3;
  const turn = (A, B, a) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    return [mixv(A, c, B, s), mixv(B, c, A, -s)];
  };
  for (let i = 0; i <= n; i++) {
    const t = ts ? ts[i] : i / n,
      dt = (t - prev) / sub_;
    for (let k = 0; i && k < sub_; k++) {
      const b = bf(prev + (k + 0.5) * dt) * dt,
        Ta = T;
      if (b) [T, N] = turn(T, N, b);
      if (yaw) [T, S] = turn(T, S, yaw * dt);
      if (twist) [S, N] = turn(S, N, twist * dt);
      p = madd(p, mix3(Ta, T, 0.5), L * dt);
    }
    F.push({ t, p, T, S, N });
    prev = t;
  }
  return F;
}
function along(pts, up = UP, roll = 0, twist = 0) {
  const n = pts.length - 1,
    F = [];
  let N0 = up;
  for (let i = 0; i <= n; i++) {
    const T = norm(sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]));
    const S0 = perpCross(N0, T),
      N = cross(T, S0);
    N0 = N;
    const a = roll + (twist * i) / n,
      c = Math.cos(a),
      s = Math.sin(a);
    F.push({ t: i / n, p: pts[i], T, S: a ? mixv(S0, c, N, s) : S0, N: a ? mixv(N, c, S0, -s) : N });
  }
  return F;
}
function sampler(pts) {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + dist(pts[i], pts[i - 1]));
  const L = acc.at(-1) || 1e-6;
  const at = (t) => {
    const s = clamp(t) * L;
    let i = 1;
    while (i < acc.length - 1 && acc[i] < s) i++;
    return mix3(pts[i - 1], pts[i], (s - acc[i - 1]) / (acc[i] - acc[i - 1] || 1));
  };
  at.L = L;
  at.dir = (t) => norm(sub(at(t + 0.04), at(t - 0.04)));
  at.n = (k) => {
    const o = [];
    for (let i = 0; i <= k; i++) o.push(at(i / k));
    return o;
  };
  return at;
}
function bez(a, b, c, d, n = 8) {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      w = 1 - u,
      p = [];
    for (let k = 0; k < 3; k++)
      p.push(a[k] * w * w * w + 3 * b[k] * w * w * u + 3 * c[k] * w * u * u + d[k] * u * u * u);
    o.push(p);
  }
  return o;
}
const fn = (f) => (typeof f === 'function' ? f : () => f);
function shell(m, F, o) {
  const n = F.length - 1,
    W = o.W,
    L = o.L,
    v0 = m.n,
    i0 = m.ni,
    foldF = fn(o.fold || 0),
    cupF = fn(o.cup || 0),
    asym = o.asym || 0;
  const kw = Math.min(o.waves || 2, Math.max(0.6, n / 4.5)),
    A = o.strain ? Math.min(o.amax ?? W * 0.45, ((L / kw) * Math.sqrt(o.strain)) / PI) * (o.gain ?? 1) : 0;
  const k2 = n >= kw * 9 && o.oct,
    width = (t) => W * Math.max(0.04, o.prof(t));
  let pa = 0,
    pn = 0;
  for (let j = 0; j <= n; j++) {
    const f = F[j],
      t0 = f.t,
      nc = (j === n && o.tip) || (j === 0 && o.root) ? 1 : o.cols ? o.cols[j] : o.nu + 1;
    o.wfn(t0);
    const b = m.n,
      gate = A * ss(o.s0 ?? 0.1, 0.7, t0);
    for (let i = 0; i < nc; i++) {
      const u = nc === 1 ? 0 : (i / (nc - 1)) * 2 - 1,
        a = Math.abs(u),
        sd = u < 0 ? -1 : 1;
      let x = 0,
        y = 0,
        q = f,
        t = t0;
      if (o.rnd && a > 0) {
        t = t0 * (1 - o.rnd * a * a * t0);
        const g = t * n,
          gi = Math.min(n - 1, g | 0),
          A0 = F[gi],
          A1 = F[gi + 1],
          w = g - gi;
        q = { p: mix3(A0.p, A1.p, w), S: mix3(A0.S, A1.S, w), N: mix3(A0.N, A1.N, w) };
      }
      if (a > 0) {
        const w0 = width(t),
          hw = w0 * (1 + asym * sd) * (o.side ? o.side(t, sd) : 1),
          f0 = foldF(t, sd),
          c1 = cupF(t, sd),
          ang = f0 + c1 * a;
        let hgt = o.relief ? o.relief(t, a, sd) * W : 0;
        if (Math.abs(c1) < 0.02) {
          x = hw * a * Math.cos(f0);
          y = hw * a * Math.sin(f0);
        } else {
          x = (hw * (Math.sin(ang) - Math.sin(f0))) / c1;
          y = (hw * (Math.cos(f0) - Math.cos(ang))) / c1;
        }
        if (A) {
          const ph = t * kw * TAU + (o.ph || 0) + (sd > 0 ? (o.cside ?? 2.1) : 0) + a * (o.slant ?? 0.8),
            s = Math.sin(ph);
          hgt +=
            gate *
            a *
            a *
            (s + 0.25 * s * s - 0.125 + (k2 ? o.oct * 0.5 * Math.sin(ph * 2.1 + 1.3) * a : 0)) *
            (0.35 + 0.65 * Math.min(1, w0 / W));
        }
        x -= Math.sin(ang) * hgt;
        y += Math.cos(ang) * hgt;
      } else if (o.relief) y = o.relief(t, 0, 0) * W;
      o.paint(t, u, m.col);
      const P = madd(madd(q.p, q.S, x * sd), q.N, y);
      m.v(P[0], o.floor && P[1] < o.floor ? o.floor + (P[1] - o.floor) * 0.05 : P[1], P[2], 0, 0, 0, 0.5 + 0.5 * u, t);
    }
    if (j) stitch(m, pa, pn, b, nc);
    pa = b;
    pn = nc;
  }
  m.smooth(v0, i0);
  return v0;
}
function stem(m, pts, r, seg, per = null, cap = false) {
  const n = pts.length,
    rf = fn(r),
    b = m.n,
    cnt = cap ? n - 1 : n;
  let T = norm(sub(pts[1], pts[0]));
  if (len(T) < 0.5) T = UP;
  let N = anyPerp(T);
  for (let i = 0; i < cnt; i++) {
    const t2 = sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]);
    if (len(t2) > 1e-9) T = norm(t2);
    N = perp(N, T);
    const B = cross(T, N);
    const t = i / (n - 1),
      rr = rf(t);
    if (per) per(t);
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * TAU,
        d = mixv(N, Math.cos(a), B, Math.sin(a)),
        c = b + (i - 1) * seg,
        k1 = (k + 1) % seg;
      m.vp(madd(pts[i], d, rr), d, 0.62 + (0.25 * k) / seg, t);
      if (i) m.quad(c + k, c + k1, c + seg + k1, c + seg + k);
    }
  }
  if (cap) {
    if (per) per(1);
    const a = b + (cnt - 1) * seg,
      c = m.vp(pts[n - 1], T, 0.7, 1);
    for (let k = 0; k < seg; k++) m.tri(a + k, a + ((k + 1) % seg), c);
  }
}
const Z0 = [0, 0, 1];
function spindle(m, p, d, L, R, seg, ns, paint) {
  const T = norm(d),
    N = anyPerp(T),
    B = cross(T, N),
    v0 = m.n,
    i0 = m.ni;
  paint(0, m.col);
  m.vp(p, Z0, 0.5, 0.05);
  let b = v0;
  for (let j = 1; j <= ns + 1; j++) {
    const t = j / (ns + 1),
      rr = R * Math.sin(PI * t ** 0.85) ** 0.8,
      c = madd(p, T, L * t),
      prev = b,
      end = j > ns;
    paint(t, m.col);
    b = m.n;
    if (end) m.vp(c, Z0, 0.5, 0.95);
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * TAU,
        k1 = (k + 1) % seg;
      if (!end)
        m.vp(madd(madd(c, N, Math.cos(a) * rr), B, Math.sin(a) * rr), Z0, 0.5 + 0.4 * Math.cos(a), 0.05 + 0.9 * t);
      if (end) m.tri(prev + k, prev + k1, b);
      else if (j === 1) m.tri(v0, b + k1, b + k);
      else m.quad(prev + k, prev + k1, b + k1, b + k);
    }
  }
  m.smooth(v0, i0);
}
const CACHE = new Map();
function cached(key, make) {
  let c = CACHE.get(key);
  if (!c) CACHE.set(key, (c = make()));
  return c;
}
const frame = (p, fwd, dorsal, roll, s) => place(p, fwd, dorsal, s, roll);
class Proto extends Mesh {
  constructor() {
    super(512);
    own(this);
    this.ao = 1;
  }
  organ(rng, tr = 0.7, mode = 4) {
    this.ex = [mode, 0.4, rng(), tr];
    this.wind[0] = 0;
  }
}
function setc(c, a, k = 1) {
  c[0] = a[0] * k;
  c[1] = a[1] * k;
  c[2] = a[2] * k;
  return c;
}
function mixc(c, a, b, t, k = 1) {
  c[0] = (a[0] + (b[0] - a[0]) * t) * k;
  c[1] = (a[1] + (b[1] - a[1]) * t) * k;
  c[2] = (a[2] + (b[2] - a[2]) * t) * k;
  return c;
}
const ok3 = (v) => v && v.length >= 3 && Number.isFinite(v[0] + v[1] + v[2]);
class Plant {
  constructor(B, S, defCap, swayK) {
    this.B = B;
    this.S = S;
    this.env = B.env;
    this.m = own(B.leaf);
    this.p = B.p;
    const n01 = (v, d) => (Number.isFinite(v) ? clamp(v) : d);
    this.h = clamp(Number.isFinite(S.h) ? S.h : 0.6, 0.08, 6);
    this.r = clamp(S.r > 0 ? S.r : this.h * 0.5, this.h * 0.12, this.h * 2);
    this.q = n01(S.q, 0.6);
    this.I = n01(S.I, 0.6);
    this.age = n01(S.age, 0.6);
    this.stress = n01(S.stress, 0.15);
    this.care = n01(S.care, 0.3);
    this.Lh = ok3(S.L) ? norm(S.L) : [0, 0, 0];
    this.Lh[1] = 0;
    this.off = S.off && Number.isFinite(S.off[0] + S.off[1]) ? [S.off[0], 0, S.off[1]] : [0, 0, 0];
    this.seed = (S.seed ?? 1) | 0;
    this.D = stream(this.seed, 2);
    this.cap = S.cap > 0 && S.cap < 1e8 ? clamp(S.cap, 400, 80000) : defCap;
    this.swayK = swayK;
    this.cands = [];
    this.occ = [];
    this.wild = 1 - this.care;
    const f0 = this.rawFree(this.p[0], this.p[1] + this.h * 0.3, this.p[2]);
    this.slack = Math.max(0, 0.08 - f0);
    this.g0 = this.ground(this.p[0], this.p[2]);
    const [x, y, z] = this.p,
      rr = this.r * 1.5 + 0.1 + len(this.off);
    this.tight = this.free(x, y + this.h * 1.2, z) < 0.1;
    for (let i = 0; i < 36 && !this.tight; i++) {
      const a = (i / 12) * TAU;
      this.tight =
        this.free(x + Math.cos(a) * rr, y + this.h * [0.15, 0.6, 1.1][(i / 12) | 0], z + Math.sin(a) * rr) < 0.1;
    }
    this.flat = true;
    for (let i = 0; i < 6; i++)
      if (Math.abs(this.ground(x + Math.cos(i) * this.r, z + Math.sin(i) * this.r) - y) > 0.02) this.flat = false;
    this.away = this.tight ? this.grad([x, y + this.h * 0.4, z]) : [0, 0, 0];
    this.away[1] = 0;
  }
  rng(k) {
    return stream(this.seed, k + 10);
  }
  rawFree(x, y, z) {
    const f = this.env.free ? this.env.free(x, y, z) : 99;
    return Number.isFinite(f) ? f : 99;
  }
  free(x, y, z) {
    return this.rawFree(x, y, z) + this.slack;
  }
  fp(p) {
    return this.free(p[0], p[1], p[2]);
  }
  near(p, need) {
    const c = this.safe;
    if (c) {
      const x = p[0] - c[0],
        y = p[1] - c[1],
        z = p[2] - c[2],
        g = this.safeF * 0.6 - 1.5 * Math.sqrt(x * x + y * y + z * z);
      if (g > need) return g;
    }
    const f = this.fp(p);
    if (f - this.slack > need) {
      this.safe = p;
      this.safeF = f - this.slack;
    }
    return f;
  }
  ground(x, z) {
    const g = this.env.ground ? this.env.ground(x, z) : this.p[1];
    return Number.isFinite(g) ? g : this.p[1];
  }
  gy(p) {
    return this.flat ? this.g0 : this.ground(p[0], p[2]);
  }
  grad([x, y, z], e = 0.06) {
    const f = (a, b, c) => this.rawFree(x + a, y + b, z + c),
      g = [f(e, 0, 0) - f(-e, 0, 0), f(0, e, 0) - f(0, -e, 0), f(0, 0, e) - f(0, 0, -e)];
    return len(g) < 1e-6 ? [0, 1, 0] : norm(g);
  }
  margin(pts, pad, stop) {
    let w = 1e9;
    for (let i = pts.length - 1; i > 0 && w >= stop; i--) {
      const p = pts[i];
      w = Math.min(w, this.near(p, pad + 0.01) - pad, p[1] - this.gy(p) - 0.01);
    }
    return w;
  }
  get left() {
    return this.cap - this.B.tris;
  }
  route(hd, make, pad) {
    let pts = make(hd, 1);
    if (!this.tight) return pts;
    let best = this.margin(pts, pad, -1e9);
    if (best >= 0) return pts;
    const az = Math.atan2(hd[2], hd[0]);
    for (const sc of [1, 0.8, 0.6])
      for (const da of sc === 1
        ? [0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, 3.1]
        : [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4]) {
        const c = make(azv(az + da), sc),
          g = this.margin(c, pad, best);
        if (g >= 0) return c;
        if (g > best) {
          best = g;
          pts = c;
        }
      }
    return this.squeeze(pts, pad);
  }
  squeeze(pts, pad) {
    if (!this.tight) return pts;
    let push = [0, 0, 0];
    return pts.map((p, i) => {
      if (!i) return p;
      let q = add(p, push);
      for (let k = 0; k < 3; k++) {
        const f = this.near(q, pad + 0.01) - pad;
        if (f >= 0) break;
        const g = this.grad(q);
        q = madd(q, g, -f);
        push = madd(push, g, -f);
      }
      return q;
    });
  }
  keepAbove(pts, c) {
    return pts.map((p, i) => {
      if (!i) return p;
      const g = this.gy(p) + c;
      return p[1] < g ? [p[0], g + (g - p[1]) * 0.02, p[2]] : p;
    });
  }
  node(parent, kind, pts, o) {
    if (this.B.nodes.length >= (this.maxNodes || 58)) return this.B.bind(parent);
    return this.B.node(parent, kind, pts.length === 2 ? [pts[0], mix3(pts[0], pts[1], 0.5), pts[1]] : pts, o);
  }
  bind(id) {
    this.B.bind(id);
  }
  wind(sw, fl = 0) {
    const w = this.m.wind;
    w[0] = clamp(sw);
    w[1] = this.B.phase;
    w[2] = clamp(fl) * 0.5;
    w[3] = clamp(this.B.stiff + this.B.var);
  }
  organ() {
    this.B.organ();
  }
  stem(pts, r0, r1, s0, s1, c0, c1, seg, o = {}) {
    const m = this.m;
    mat(m, 3, this.D(), 0.3);
    m.ao = 0.9;
    stem(
      m,
      pts,
      o.rf || ((t) => mix(r0, r1, t) * (seg === 3 ? 1.25 : seg === 4 ? 1.1 : 1)),
      seg,
      (t) => {
        mixc(m.col, c0, c1, o.ct ? o.ct(t) : t);
        this.wind(mix(s0, s1, t));
      },
      o.cap ?? true,
    );
  }
  leafCol(base, age, amt = 0.1) {
    const c = this.B.c(base, age, amt);
    c[0] *= 1 + 0.35 * Math.max(0, this.stress - 0.2);
    c[1] = clamp(c[1], 0.04, 0.13);
    return c;
  }
  dmg(age, r) {
    const p =
      (0.03 + 0.25 * this.stress + 0.08 * this.wild + 0.05 * (1 - this.I)) * ss(0.3, 1, age) * (1.15 - this.care);
    return r() < p && (this.ndmg = (this.ndmg || 0) + 1) <= 3 + 4 * this.stress ? r.range(0.3, 0.5) : 0;
  }
  stamp(P, f, sw, [tr, tg, tb], fl, dsw = 0.03) {
    const m = this.m,
      ph = this.B.phase,
      st = clamp(this.B.stiff + this.B.var),
      ro = this.D(),
      v0 = m.n;
    m.add(P, f);
    const d = m.d;
    for (let i = 0; i < P.n; i++) {
      const o = (v0 + i) * 20,
        k = d[o + 12],
        e = d[o + 18] + ro;
      if (d[o + 16] >= 4) {
        d[o + 8] *= tr;
        d[o + 9] *= tg;
        d[o + 10] *= tb;
        d[o + 19] *= 0.8;
      }
      d[o + 12] = clamp(sw + dsw * k);
      d[o + 13] = ph;
      d[o + 14] = fl * 0.5 * k;
      d[o + 15] = st;
      d[o + 17] = 0.35;
      d[o + 18] = e - Math.floor(e);
    }
  }
  site(pos, up, r, sw, merit = 0) {
    this.cands.push({ pos, up: norm(up), r, sw, merit, node: this.B.cur, v: this.B.var });
  }
  finish(maxA, minGap) {
    const C = this.cands,
      c0 = add(this.p, [this.off[0], 0, this.off[2]]);
    for (const c of C)
      c.s =
        c.merit +
        (c.pos[1] - this.p[1]) / this.h +
        (0.6 * Math.hypot(c.pos[0] - c0[0], c.pos[2] - c0[2])) / (this.r + 0.05) +
        0.4 * c.up[1];
    C.sort((a, b) => b.s - a.s);
    const out = [];
    for (let gap = minGap; out.length < 4 && gap > 1e-4; gap *= 0.4)
      for (const c of C) {
        if (out.length >= maxA) break;
        if (out.every((o) => o !== c && dist(o.pos, c.pos) > gap)) out.push(c);
      }
    for (const c of out) {
      this.B.bind(c.node);
      this.B.var = c.v;
      this.B.anchor('bloom', madd(c.pos, c.up, 0.003), c.up, Math.max(0.015, c.r), clamp(c.sw));
    }
  }
}
const TPL = {
  kite: [
    [0, 0, 1],
    [0.45, 1, 2],
    [1, 0, 1],
  ],
  kite4: [
    [0, 0, 1],
    [0.42, 1, 3],
    [1, 0, 1],
  ],
  eight: [
    [0, 0, 1],
    [0.3, 1, 3],
    [0.66, 0.75, 3],
    [1, 0, 1],
  ],
  f1: [
    [0, 0, 1],
    [0.5, 1, 2],
    [1, 0.62, 2],
  ],
  f2: [
    [0, 0, 1],
    [0.48, 1, 2],
    [0.82, 0.92, 2],
    [1, 0.5, 2],
  ],
  f4: [
    [0, 0, 1],
    [0.55, 1, 3],
    [0.88, 0.75, 2],
    [1, 0, 1],
  ],
  f5: [
    [0, 0.3, 2],
    [0.38, 0.8, 3],
    [0.66, 1, 3],
    [0.89, 0.7, 3],
    [1, 0, 1],
  ],
  tepal: [
    [0, 0.4, 2],
    [0.6, 1, 3],
    [1, 0, 1],
  ],
  lobe: [
    [0, 0.45, 2],
    [0.62, 1, 3],
    [1, 0, 1],
  ],
  tepal9: [
    [0, 0.4, 2],
    [0.45, 0.95, 3],
    [0.78, 0.85, 3],
    [1, 0, 1],
  ],
  spoon9: [
    [0, 0.3, 2],
    [0.42, 0.9, 3],
    [0.78, 0.95, 3],
    [1, 0, 1],
  ],
};
function egg(spread, wide, notchD = 0, skew = 0) {
  return (u) => {
    const th = u * spread,
      c = Math.cos(th) * 2,
      s = (Math.sin(th + skew * 0.1) * 2) / wide;
    return Math.max(0.2, (2 * c) / (c * c + s * s)) * (1 - notchD * Math.exp(-((u / 0.22) ** 2)));
  };
}
function spend(P, items, budget, build) {
  let W = 0;
  for (const it of items) W += it.w;
  const end = P.m.ni / 3 + budget;
  for (const it of items) {
    build(it, Math.max(0, ((end - P.m.ni / 3) * it.w) / Math.max(1e-6, W)));
    W -= it.w;
  }
}
function soften(m, v0, proxy, k) {
  const d = m.d;
  for (let v = v0; v < m.n; v++) {
    const o = v * 20 + 3,
      N = proxy(d[o - 3], d[o - 2], d[o - 1]);
    if (N[0] * d[o] + N[1] * d[o + 1] + N[2] * d[o + 2] < 0.2) continue;
    const n = norm([mix(d[o], N[0], k), mix(d[o + 1], N[1], k), mix(d[o + 2], N[2], k)]);
    d.set(n, o);
  }
}
function blade(P, o) {
  const m = P.m,
    r = P.D,
    s = o.sh,
    [nu, nv] = o.res;
  P.organ();
  const rnd = r();
  mat(m, o.mode, rnd, o.tr, o.age, o.dmg);
  m.ao = 0.95;
  const col = o.col,
    tipc = o.tipc || [col[0] * 1.12, col[1] * 1.08, col[2]];
  P.wind(o.sw);
  const F = along(o.path.n(nv), o.up || UP, o.roll, o.twist);
  const ph = r() * 6.3,
    base = s.relief,
    quilt = o.mode === 2 && nv >= 16 && nu >= 4,
    kw = nu >= 4;
  const v0 = shell(m, F, {
    ...s,
    W: o.W,
    L: o.path.L,
    nu,
    prof: o.prof,
    tip: true,
    floor: o.floor,
    cup: kw ? s.cup : 0,
    fold: kw ? s.fold4 : s.fold,
    ph,
    cside: r() * 6,
    wfn: (t) => {
      m.wind[0] = clamp(o.sw + o.dsw * t);
      m.wind[2] = o.fl * 0.5 * t;
    },
    paint: o.paint || ((t, u, c) => mixc(c, col, tipc, t, 0.92 + 0.08 * t)),
    relief: quilt
      ? (t, a, sd) =>
          s.quilt * Math.sin((t * 10 - a * 0.556 - a * a * 0.333) * TAU) * ss(0.05, 0.3, a) * Math.sin(PI * t) +
          (base ? base(t, a, sd) : 0)
      : base,
  });
  if (nu === 2) soften(m, v0, () => F[nv >> 1].N, 0.35);
}
const OUTL = [
    [3, 1],
    [4, 1],
    [4, 2],
    [5, 2],
    [5, 3],
    [6, 4],
  ],
  OUTL_COST = OUTL.map(([k, j]) => 2 * (k + j));
const leafShape = (a, b, w = 0.3) => ({ a, b, w, id: Math.round(a * 20) * 50 + Math.round(b * 20), fits: {} });
function fitOutline(S0, prof, k) {
  if (S0.fits[k]) return S0.fits[k];
  const M = 50,
    Wd = (i) => S0.w * (i && i < M ? prof(i / M) : 0),
    cost = (i, j) => {
      let e = 0;
      for (let q = i + 1; q < j; q++) {
        const d = Wd(q) - mix(Wd(i), Wd(j), (q - i) / (j - i));
        e += d * d;
      }
      return e;
    };
  const dp = [],
    from = [];
  for (let s = 0; s <= k + 1; s++) {
    dp.push(new Float64Array(M + 1).fill(1e9));
    from.push(new Int32Array(M + 1));
  }
  dp[0][0] = 0;
  for (let s = 1; s <= k + 1; s++)
    for (let j = s; j <= M; j++) {
      if (s === k + 1 && j < M) continue;
      for (let i = s - 1; i <= j - 3; i++) {
        const c = dp[s - 1][i] + cost(i, j);
        if (c < dp[s][j]) {
          dp[s][j] = c;
          from[s][j] = i;
        }
      }
    }
  const ts = [];
  for (let s = k + 1, j = M; s > 1; s--) {
    j = from[s][j];
    ts.unshift(j / M);
  }
  return (S0.fits[k] = ts);
}
function leafTpl(S0, ti, dk, fk, vk) {
  const key = (((S0.id * 8 + ti) * 16 + dk) * 12 + fk) * 4 + vk;
  return cached(key, () => {
    let P;
    P = new Proto();
    P.ao = 0.95;
    const [k, j] = OUTL[ti],
      W = 0.25 * (k <= 4 ? 1.08 : 1.04),
      fold = fk * 0.1,
      prof = shape(S0.a, S0.b, 0),
      asym = [-0.07, 0.03, 0.08][vk],
      yaw = [0.12, -0.14, 0.05][vk];
    const N_ = 24,
      F = grow([0, 0, 0], [1, 0, 0], [0, 1, 0], 1, N_, (t) => -dk * 0.3 * (0.6 + 0.8 * t), (vk - 1) * 0.35, yaw);
    const at = (t, u) => {
      const g = t * N_,
        i = Math.min(N_ - 1, g | 0),
        w = g - i,
        A = F[i],
        B = F[i + 1],
        q = mix3(A.p, B.p, w),
        S = mix3(A.S, B.S, w),
        N = mix3(A.N, B.N, w);
      const hw = W * Math.abs(u) * prof(t) * (1 + asym * Math.sign(u)),
        x = Math.sign(u) * hw * Math.cos(fold),
        y = hw * Math.sin(fold);
      P.wind[0] = t;
      return P.v(
        q[0] + S[0] * x + N[0] * y,
        q[1] + S[1] * x + N[1] * y,
        q[2] + S[2] * x + N[2] * y,
        0,
        0,
        0,
        0.5 + 0.5 * u,
        t,
      );
    };
    const ts = fitOutline(S0, prof, k);
    const rib = Array.from({ length: j }, (_, i) =>
      j === 1 ? 0.42 : [0, 0, 0.3 + 0.35 * i, 0.25 * (i + 1), 0.2 * (i + 1)][j],
    );
    const root = at(0, 0),
      R = [root, ...rib.map((t) => at(t, 0)), at(1, 0)],
      rt = [0, ...rib, 1];
    for (const sd of [1, -1]) {
      const M = [root, ...ts.map((t) => at(t, sd)), R[j + 1]],
        mt = [0, ...ts, 1];
      const T3 = (p, q, r) => (sd > 0 ? P.tri(p, q, r) : P.tri(p, r, q));
      let a = 0,
        b = 1;
      T3(root, M[1], R[1]);
      a = 1;
      while (a < j || b < k + 1) {
        const adv = b === k + 1 ? true : a === j || b === k ? false : (rt[a + 1] + rt[a]) / 2 < (mt[b + 1] + mt[b]) / 2;
        if (adv) {
          T3(R[a], M[b], R[a + 1]);
          a++;
        } else {
          T3(R[a], M[b], M[b + 1]);
          b++;
        }
      }
    }
    P.smooth();
    soften(P, 0, () => F[N_ >> 1].N, 0.45);
    return P;
  });
}
function smallLeaf(P, S0, p, d, up, L, W, droop, fold, allow, col, tipc, mode, dmg, age, rnd, tr, sw, dsw, crown) {
  let ti = 0;
  while (ti < OUTL.length - 1 && allow >= OUTL_COST[ti + 1]) ti++;
  const A = leafTpl(
      S0,
      ti,
      clamp(Math.round(droop / 0.3), 0, 8),
      clamp(Math.round(fold * 10), 0, 9),
      Math.floor(rnd * 2.999),
    ),
    m = P.m,
    n = A.n,
    s = A.d,
    fl0 = P.g0 + 0.01;
  const T = d,
    S = perpCross(up, T),
    N = cross(T, S),
    kz = W / 0.25,
    ky = L;
  P.organ();
  const low = p[1] - ky < fl0;
  m.add(A);
  const base = m.n - n,
    D = m.d,
    ph = P.B.phase,
    st = clamp(P.B.stiff + P.B.var),
    ex = mode + (dmg > 0 ? Math.min(0.98, dmg) * 0.99 : 0),
    ag = clamp(age),
    iz = L / kz;
  for (let i = 0; i < n; i++) {
    const a = i * 20,
      o = (base + i) * 20,
      x = s[a] * L,
      y = s[a + 1] * ky,
      z = s[a + 2] * kz,
      t = s[a + 12];
    D[o] = p[0] + T[0] * x + N[0] * y - S[0] * z;
    D[o + 1] = p[1] + T[1] * x + N[1] * y - S[1] * z;
    D[o + 2] = p[2] + T[2] * x + N[2] * y - S[2] * z;
    if (low && D[o + 1] < fl0) D[o + 1] = fl0 + (D[o + 1] - fl0) * 0.05;
    const nx = s[a + 3],
      ny = s[a + 4],
      nz = s[a + 5] * iz;
    let X = T[0] * nx + N[0] * ny - S[0] * nz,
      Y = T[1] * nx + N[1] * ny - S[1] * nz,
      Z = T[2] * nx + N[2] * ny - S[2] * nz;
    if (crown && X * crown[0] + Y * crown[1] + Z * crown[2] > -0.3) {
      X += crown[0];
      Y += crown[1];
      Z += crown[2];
    }
    const l = 1 / (Math.sqrt(X * X + Y * Y + Z * Z) || 1);
    D[o + 3] = X * l;
    D[o + 4] = Y * l;
    D[o + 5] = Z * l;
    const k = 0.9 + 0.1 * t;
    D[o + 8] = (col[0] + (tipc[0] - col[0]) * t) * k;
    D[o + 9] = (col[1] + (tipc[1] - col[1]) * t) * k;
    D[o + 10] = (col[2] + (tipc[2] - col[2]) * t) * k;
    D[o + 12] = clamp(sw + dsw * t);
    D[o + 13] = ph;
    D[o + 14] = 0.3 * t;
    D[o + 15] = st;
    D[o + 16] = ex;
    D[o + 17] = ag;
    D[o + 18] = rnd;
    D[o + 19] = tr;
  }
}
const dirAt = (a, th) => [Math.sin(a) * Math.cos(th), Math.sin(a) * Math.sin(th), Math.cos(a)];
const baseAt = (o) => madd([0, 0, o.z || 0], [Math.cos(o.az), Math.sin(o.az), 0], o.r || 0);
const proto = (seed, make) => {
  const r = makeRng(seed),
    m = new Proto();
  make(r, m);
  return m;
};
function petal(m, o) {
  const T = dirAt(o.open, o.az),
    N = dirAt(o.open - PI / 2, o.az),
    rows = TPL[o.tpl],
    ts = rows && rows.map((r) => r[0]),
    fl = fn(o.flare || 0);
  const F = grow(baseAt(o), T, N, o.L, ts ? ts.length - 1 : o.nv, (t) => -fl(t), o.twist || 0, o.yaw || 0, ts);
  if (o.roll)
    for (const f of F) {
      f.S = rotateAxis(f.S, f.T, o.roll);
      f.N = rotateAxis(f.N, f.T, o.roll);
    }
  shell(
    m,
    F,
    rows
      ? {
          ...o,
          wfn: (t) => (m.wind[0] = t),
          cols: rows.map((r) => r[2]),
          prof: (t) => rows[ts.indexOf(t)][1],
          tip: false,
        }
      : { ...o, wfn: (t) => (m.wind[0] = t) },
  );
}
function fan(m, o) {
  const T = dirAt(o.open, o.az),
    S = [-Math.sin(o.az), Math.cos(o.az), 0],
    N = cross(T, S),
    base = baseAt(o),
    { nu, nv } = o,
    v0 = m.n,
    i0 = m.ni;
  const nr = Math.min(o.waves || 1.5, nu / 4),
    lam = (o.spread * o.L) / nr,
    A = o.strain ? Math.min(lam * 0.2, (lam * Math.sqrt(o.strain)) / PI) : 0,
    cols = [];
  let prev = 0,
    pc = 0;
  for (let i = 0; i <= nu; i++) {
    const u = (i / nu) * 2 - 1,
      a = u * o.spread;
    cols.push(
      grow(
        madd(base, S, Math.sin(a) * (o.claw || 0)),
        mixv(T, Math.cos(a), S, Math.sin(a)),
        N,
        o.L * o.rim(u),
        nv,
        o.bend(u),
      ),
    );
  }
  for (let j = 0; j <= nv; j++) {
    const t = j / nv,
      b = m.n,
      nc = j || o.claw ? nu + 1 : 1;
    m.wind[0] = t;
    for (let i = 0; i < nc; i++) {
      const ii = nc === 1 ? nu >> 1 : i,
        f = cols[ii][j],
        u = (ii / nu) * 2 - 1;
      let h = (o.dish * u * u * t + o.lift(t, u)) * o.L;
      if (A) {
        const q = u * nr * PI + o.ph;
        h += A * t * t * (0.4 + 0.6 * t) * Math.sin(q + 0.3 * Math.sin(q * 0.5 + 1));
      }
      o.paint(t, u, m.col);
      m.vp(madd(f.p, f.N, h), Z0, 0.5 + 0.5 * u * Math.max(0.15, t), t);
    }
    if (j) stitch(m, prev, pc, b, nc);
    prev = b;
    pc = nc;
  }
  m.smooth(v0, i0);
}
function polar(m, a, r, z, t, nx, c, u) {
  m.wind[0] = t;
  setc(m.col, c);
  const ca = Math.cos(a),
    sa = Math.sin(a);
  return m.v(ca * r, sa * r, z, ...norm([ca * nx, sa * nx, 1]), u, t);
}

const LAN = ramp([
  [0, [0.2, 0.16, 0.08]],
  [0.16, [0.32, 0.2, 0.07]],
  [0.3, [0.31, 0.14, 0.075]],
  [0.46, [0.3, 0.1, 0.085]],
  [0.82, [0.28, 0.1, 0.115]],
  [1, [0.24, 0.085, 0.11]],
]);
const LAN_EYE = [0.32, 0.24, 0.09];
const tepProf = shape(1.0, 0.6, 0.5),
  lanceProf = shape(0.8, 0.9, 0.25);
function lanFloret(tier, v) {
  return cached(`lf${tier}${v}`, () => {
    const r = makeRng(90 + v),
      m = new Proto(),
      R = 0.0074,
      sp = (v - 1) * 0.1;
    if (tier === 0) {
      m.organ(r, 0.65);
      const V = (a, rr, z, t, n, c, u = 0) => polar(m, a, rr * R, z * R, t, n, c, 0.5 + 0.45 * u * t);
      V(0, 0, -0.38, 0, 0, [0, 0.45, 0.68]);
      const sz = [1.12, 0.98, 0.95, 0.98].map((s) => s * r.range(0.93, 1.07)),
        cu = sz.map(() => r.range(-0.35, 0.15) + sp);
      for (let i = 0; i < 4; i++)
        for (const [u, rr, w] of [
          [-1, 0.68, 0.3],
          [0, 1.1, 1],
        ])
          V(
            (i * PI) / 2 + (u * PI) / 4,
            rr * sz[i],
            0.06 - 0.04 * w + (cu[i] + 0.14 * u) * w,
            0.6 + 0.4 * w,
            0.3 - cu[i] * 1.8 + 0.3 * w,
            [1, 0, 0.72 + 0.36 * w],
            u,
          );
      for (let i = 0; i < 8; i++) m.tri(0, 1 + i, 1 + ((i + 1) % 8));
      return m;
    }
    const throat = [0, 1, 0.5],
      body = [1, 0, 1.04];
    const r0 = [0, 1, 2, 3].map(() => r.range(-0.15, 0.2));
    for (let i = 0; i < 4; i++) {
      m.organ(r, 0.65);
      const L = R * (i === 1 ? 1.12 : i === 3 ? 0.96 : 1.02) * r.range(0.94, 1.06);
      const o = {
        az: (i * PI) / 2 + r.range(-0.08, 0.08),
        r: 0.0008,
        z: -0.0016,
        open: 0.8 + sp + r.range(-0.08, 0.08),
        flare: (t) => (1.35 + r0[i]) * (1.4 - 0.8 * t),
        L: L * 1.15,
        W: R * 0.6,
        roll: 0.2,
        paint: (t, u, c) => mixc(c, throat, body, ss(0.1, 0.5, t), 0.9 + 0.12 * t - 0.12 * Math.abs(u)),
      };
      const lo = (t, u, c) => setc(c, t === 0 ? [0, 0.55, 0.6] : [1, 0, 0.75 + 0.33 * t]);
      if (tier < 3)
        petal(m, {
          ...o,
          r: -0.001,
          open: (tier > 1 ? 1 : 1.1) + sp,
          flare: tier > 1 ? 0.8 : 0.7,
          L: L * 1.12,
          W: R * (tier > 1 ? 0.7 : 0.62),
          tpl: 'f' + tier,
          paint: (t, u, c) => setc(c, t ? [1, 0, 0.75 + 0.33 * t] : [0, 0.55, 0.6]),
        });
      else if (tier === 4)
        petal(m, {
          ...o,
          r: 0.0004,
          W: R * 0.66,
          tpl: 'f4',
          fold: (t) => 0.3 - 0.2 * t,
          paint: (t, u, c) => (t ? o.paint(t, u, c) : setc(c, [0, 0.6, 0.6])),
        });
      else petal(m, { ...o, W: R * 0.62, tpl: 'f5', fold: (t) => 0.4 - 0.35 * t });
    }
    soften(m, 0, (x, y) => norm([x, y, R]), tier <= 2 ? 0.55 : tier === 4 ? 0.45 : 0.3);
    return m;
  });
}
const LH = [
  [10, 1.25, 0],
  [11, 1.25, 1],
  [14, 1.16, 1.5],
  [14, 1.16, 2],
  [18, 1.08, 2],
  [21, 1.04, 4],
  [16, 1.12, 5],
  [22, 1.02, 5],
];
function lantanaHead(tier, v, stage) {
  return proto(300 + stage * 17 + v, (r, m) => {
    const budF = [0.36, 0.22, 0.1][stage],
      shift = [-0.1, 0.02, 0.15][stage];
    const [count, fat, ft] = LH[tier],
      Rc = 0.022,
      domeA = 1.35;
    m.anc = [0, 0, Rc + 0.003];
    const inner = 0.2 + budF * 0.7,
      colAt = (f) => LAN(clamp(0.12 + f * 0.8 + shift));
    {
      m.organ(r, 0.4);
      const v0 = m.n,
        i0 = m.ni,
        seg = tier ? 7 : 5,
        rr = Rc * 0.84,
        sh = tier < 4 ? 0.5 : 0.42,
        hc = (f) => mix3(mulc(colAt(f), sh), [0.07, 0.06, 0.04], 0.2);
      setc(m.col, hc(0.3));
      const c = m.v(0, 0, rr * 0.93, 0, 0, 0, 0.5, 0.1);
      const b = m.n;
      for (let i = 0; i < seg; i++) {
        const th = (i / seg) * TAU,
          p = scale(dirAt(1.2, th), rr);
        setc(m.col, hc(0.9));
        m.v(p[0], p[1], p[2], 0, 0, 0, 0.5 + 0.3 * Math.cos(th), 0.8);
      }
      setc(m.col, [0.06, 0.07, 0.035]);
      const u = m.v(0, 0, -0.003, 0, 0, 0, 0.5, 1);
      for (let i = 0; i < seg; i++) {
        const q = (i + 1) % seg;
        m.tri(c, b + i, b + q);
        m.tri(u, b + q, b + i);
      }
      m.smooth(v0, i0);
    }
    const nb = tier < 2 ? 0 : Math.max(1, [0, 0, 2, 2, 4, 5, 6, 7][tier] + (stage === 0 ? 1 : stage === 2 ? -2 : 0));
    for (let i = 0; i < nb; i++) {
      const f = (i + 0.3) / nb,
        d = dirAt(inner * Math.sqrt(f) * 0.8, i * GOLD + v);
      m.organ(r, 0.5);
      const c = mix3(LAN(clamp(0.05 + f * 0.2 + shift * 0.5)), [0.26, 0.14, 0.12], 0.2 + 0.3 * (1 - f));
      const big = nb < 4 ? 1.35 : 1.1;
      spindle(
        m,
        scale(d, Rc * 0.8),
        d,
        Rc * 0.25,
        0.0024 * big,
        tier > 5 ? 5 : tier > 3 ? 4 : 3,
        tier > 4 ? 2 : 1,
        (t, o) => mixc(o, mulc(c, 0.6), c, ss(0.2, 0.8, t)),
      );
    }
    const first = m.n,
      a0 = nb ? inner * (nb < 3 ? 0.7 : 0.9) : 0.15;
    for (let i = 0; i < count; i++) {
      const f = (i + 0.3) / count,
        a = Math.acos(mix(Math.cos(a0), Math.cos(domeA), f)) + r.range(-0.03, 0.03),
        d = dirAt(a, i * GOLD + v * 1.3 + r.range(-0.08, 0.08));
      const p = scale(d, Rc * (1.06 - 0.08 * f + r.range(-0.04, 0.04))),
        age = clamp(0.12 + f * 0.8 + shift + r.range(-0.07, 0.07)),
        col = mulc(LAN(age), tier < 5 ? r.range(0.88, 1.08) : r.range(0.93, 1.05)),
        eyeW = clamp(1.2 - age);
      const dd = norm(madd(d, r.onSphere(), 0.2));
      if (tier >= 4 && f > (tier >= 6 ? 0.6 : 0.8)) {
        m.organ(r, 0.5);
        mixc(m.col, col, [0.2, 0.16, 0.1], 0.3, 0.6);
        stem(m, [[d[0] * 0.008, d[1] * 0.008, 0.002], madd(p, dd, -0.0012)], (t) => 0.0008 + 0.0005 * t, 3);
      }
      const t_ = ft % 1 ? Math.floor(ft) + (i % 2) : ft;
      const fr = frame(p, dd, Z0, PI + r.range(-0.9, 0.9), fat * r.range(0.93, 1.08) * (f < 0.12 ? 0.9 : 1)),
        ro = r();
      m.add(lanFloret(t_, i % 3), fr, (D, o) => {
        const g = D[o + 9] * eyeW,
          k = D[o + 10];
        for (let c = 0; c < 3; c++) D[o + 8 + c] = mix(col[c], LAN_EYE[c], g) * k;
        D[o + 18] = (D[o + 18] + ro) % 1;
      });
    }
    if (tier < 6) soften(m, first, (x, y, z) => norm([x, y, z]), 0.25);
    if (tier >= 4) {
      const nbr = tier < 6 ? 4 : 6;
      for (let i = 0; i < nbr; i++) {
        m.organ(r, 0.4, 3);
        petal(m, {
          az: (i / nbr) * TAU + v,
          r: 0.0015,
          z: -0.002,
          open: 1.3,
          flare: -0.7,
          L: Rc * 0.8,
          W: 0.003,
          prof: lanceProf,
          nv: 3,
          nu: 2,
          tip: true,
          tpl: tier < 6 ? 'kite' : null,
          paint: (t, u, c) => mixc(c, [0.05, 0.075, 0.025], [0.09, 0.08, 0.04], t),
        });
      }
    }
  });
}

const CL_OUT = [0.28, 0.08, 0.035],
  CL_MID = [0.295, 0.11, 0.04],
  CL_TH = [0.31, 0.21, 0.075],
  CL_BASE = [0.16, 0.12, 0.05];
function cliviaFloret(tier, v) {
  return proto(500 + v * 7, (r, m) => {
    const L = 0.058,
      openK = [1, 0.92, 1.07][v % 3];
    const col = (t) =>
      t < 0.1
        ? mix3(CL_BASE, CL_TH, t / 0.1)
        : t < 0.45
          ? mix3(CL_TH, CL_MID, ss(0.15, 0.45, t))
          : mix3(CL_MID, CL_OUT, ss(0.45, 0.7, t));
    m.anc = [0, 0, L * 0.7];
    const TPLN = [0, 'tepal', 'tepal9'][tier],
      nv = [0, 0, 0, 4, 6, 5, 6][tier],
      nu = tier > 4 ? 4 : 2;
    if (tier >= 6) {
      m.organ(r, 0.6);
      stem(
        m,
        [
          [0, 0, 0],
          [0, 0, L * 0.29],
        ],
        (t) => 0.0025 + 0.0043 * t,
        6,
        (t) => setc(m.col, col(t * 0.3), 0.75),
      );
    }
    for (let i = 0; i < 6; i++) {
      m.organ(r, 0.65);
      const inn = i & 1,
        k = r.range(0.96, 1.04);
      petal(m, {
        az: (i * PI) / 3 + r.range(-0.05, 0.05),
        r: inn ? 0.0022 : 0.0036,
        z: inn ? 0.001 : 0,
        open: 0.16,
        L: L * k,
        W: (inn ? 0.013 : 0.0115) * (tier <= 3 ? 1.0 : 1.03),
        prof: tepProf,
        tpl: TPLN || null,
        flare: (t) => openK * (1.5 * ss(0.0, 0.25, t) * (1 - ss(0.4, 0.7, t)) + 1.7 * ss(0.65, 1, t)),
        nv,
        nu,
        tip: true,
        roll: inn ? 0.08 : -0.06,
        cup: (t) => mix(0.9, -0.3, ss(0.2, 0.9, t)),
        fold: nu > 2 ? 0.05 : (t) => mix(0.3, 0, ss(0.2, 0.9, t)),
        strain: tier >= 5 ? 0.012 : 0,
        waves: 1.3,
        ph: r() * 6,
        twist: tier > 3 ? r.range(-0.2, 0.2) : 0,
        paint: (t, u, c) => {
          const tc = TPLN ? t + 0.15 * (1 - t) * (t > 0 ? 1 : 0) : t;
          setc(c, col(clamp(tc - (TPLN ? 0 : 0.15 * (1 - Math.abs(u)) * ss(0.2, 0.6, t)))), k);
        },
      });
    }
    if (tier <= 4) soften(m, 0, (x, y, z) => norm([-x * 0.8, -y * 0.8, 0.02]), 0.4);
    if (tier >= 6) {
      m.organ(r, 0.5);
      const ns = 3;
      for (let i = 0; i <= ns; i++) {
        const sty = i === ns,
          a = (i / ns) * TAU + 0.3,
          d = [Math.cos(a), Math.sin(a), 0],
          ln = sty ? L * 1.02 : L * r.range(0.78, 0.9),
          out = sty ? 0.002 : 0.011;
        const pts = bez(
          madd([0, 0, 0.012], d, 0.002),
          madd([0, 0.002, ln * 0.5], d, out * 0.4),
          madd([0, -0.003, ln * 0.8], d, out),
          madd([0, 0, ln], d, out * 1.1),
          2,
        );
        stem(
          m,
          pts,
          (t) => 0.0006 - 0.0002 * t,
          3,
          (t) => mixc(m.col, [0.35, 0.28, 0.12], [0.33, 0.2, 0.1], t),
        );
        if (!sty)
          spindle(m, add(pts[pts.length - 1], [0.0005, -0.001, -0.002]), [-0.3, 0.4, 1], 0.004, 0.0014, 3, 1, (t, c) =>
            setc(c, [0.36, 0.26, 0.06]),
          );
      }
    }
    if (tier >= 4) {
      m.organ(r, 0.3, 3);
      spindle(m, [0, 0, -0.007], [0, 0, 1], 0.009, 0.0038, 3 + (tier > 5), 1 + (tier > 5), (t, c) =>
        setc(c, [0.07, 0.11, 0.025]),
      );
    }
  });
}
function bud(tier, L, R, c0, c1, key) {
  return cached(key + tier, () =>
    proto(77, (r, m) => {
      m.organ(r, 0.5);
      spindle(m, [0, 0, 0], [0, 0, 1], L, R * (tier ? 1 : 1.2), 3 + tier, tier < 2 ? 1 : tier, (t, c) =>
        mixc(c, c0, c1, ss(0, 0.6, t)),
      );
    }),
  );
}

const CA_A = [0.17, 0.03, 0.03],
  CA_B = [0.205, 0.045, 0.04],
  CA_T = [0.25, 0.13, 0.065],
  CA_D = [0.125, 0.024, 0.026],
  CA_P = [0.23, 0.07, 0.062];
const shapeC0 = shape(1.1, 0.5, 0.22),
  shapeC = (t) => (t < 0.7 ? shapeC0(t) : Math.max(0.42, shapeC0(t)));
const CAN = [
  [0, 0],
  [2, 4],
  [2, 5],
  [2, 6],
  [4, 4],
  [4, 7],
  [4, 9],
];
function cannaBloom(tier, v) {
  return proto(800 + v * 13, (r, m) => {
    const L = 0.06;
    m.anc = [0, 0.008, L * 0.7];
    const [nu, nv] = CAN[tier],
      side = v % 2 ? -1 : 1,
      open0 = [0, 0.08, -0.08][v % 3];
    const spec = [
      [1.72, 0.4, 0.9, 1.04, 0.205],
      [0.4, 0.52, 1.4, 0.94, 0.185],
      [3.0, 0.62, 1.7, 0.85, 0.17],
    ].map(([az, ...q]) => [PI / 2 + side * (az - PI / 2) + r.range(-0.18, 0.18), ...q]);
    spec.forEach(([az, op, fl, ls, ws], i) => {
      m.organ(r, r.range(0.75, 0.95));
      const k = r.range(0.9, 1.05),
        fk = r.range(0.75, 1.3),
        tw = r.range(0.4, 0.85) * (r() < 0.5 ? -1 : 1),
        yw = r.range(-0.35, 0.35),
        as = r.range(0.15, 0.26) * side * (i ? -1 : 1);
      const sd = r() * 20,
        ks = r.range(0.4, 0.8),
        pale = r.range(0.15, 0.45),
        tone = mix3(CA_A, CA_D, r.range(0, 0.5));
      const paint = (t, u, c) => {
        const a = Math.abs(u),
          mot = Math.sin(t * 9 + sd + u * 3) * Math.sin(u * 5 - t * 4 + sd * 1.7);
        mixc(c, tone, CA_B, clamp(0.15 + 0.45 * a + 0.4 * t + 0.25 * mot));
        mixc(c, c, CA_P, pale * ss(0.55, 1, t * 0.6 + a * 0.5 + 0.1 * mot));
        mixc(c, c, CA_T, (1 - ss(0.08, 0.32 + 0.15 * (1 - a), t)) * 0.65);
        setc(c, c, k * (0.86 + 0.2 * ss(0, 0.6, t) - 0.08 * mot));
      };
      const o = {
        az,
        r: 0.003,
        z: i * 0.002,
        open: op + open0 + r.range(-0.05, 0.1),
        L: L * ls * k,
        W: L * ws * (tier < 3 ? 1.12 : 1.05),
        prof: shapeC,
        nv,
        nu,
        roll: tw * 0.35,
        yaw: yw,
        flare: (t) => fl * fk * (0.2 + 2.4 * ss(ks - 0.3, ks + 0.3, t)),
        twist: tw * (nu > 2 ? 1 : 0.3),
        paint,
      };
      if (tier === 0) petal(m, { ...o, tpl: 'spoon9', fold: 0.15, yaw: 0, twist: 0 });
      else
        petal(m, {
          ...o,
          asym: as,
          fold: nu > 2 ? 0.05 : (t) => mix(0.35, 0.05, t),
          cup: (t, s) => mix(0.9, -0.5 + 0.5 * s * side, ss(0.15, 0.85, t)),
          rnd: 0.3,
          side: (t, s) => 1 + 0.1 * Math.sin(t * 8 + sd + s * 2),
          strain: tier > 2 ? 0.09 : 0.05,
          waves: 2.2,
          ph: sd,
          cside: sd * 0.7,
          s0: 0.2,
          gain: 1.4,
          amax: L * 0.07,
          relief: tier >= 6 ? (t, a, s) => 0.1 * Math.sin(t * 18 + a * 3 + sd * s) * a : null,
        });
    });
    const nlip = tier < 1 ? 1 : 2;
    for (let i = 0; i < nlip; i++) {
      m.organ(r, 0.8);
      const lip = !i,
        sd = r() * 10,
        fk = r.range(0.85, 1.15);
      petal(m, {
        az: -PI / 2 + side * (lip ? 0.35 : -1.1) + r.range(-0.3, 0.3),
        r: 0.0025,
        z: 0.006,
        open: lip ? 0.45 : 0.2,
        L: L * (lip ? 0.85 : 0.7) * r.range(0.9, 1.1),
        W: L * (lip ? 0.135 : 0.085),
        prof: nu > 2 && lip ? shapeC0 : shapeC,
        nv: lip ? nv : Math.max(4, nv - 2),
        nu: lip ? Math.min(4, nu) : 2,
        tip: nu > 2 && lip,
        tpl: tier === 0 ? 'lobe' : !lip && tier < 4 ? 'lobe' : null,
        flare: (t) => (lip ? 2.4 : 1.2) * fk * (0.2 + 2.2 * t * t),
        twist: lip && nu > 2 ? side * r.range(0.4, 0.7) : 0,
        yaw: lip ? 0.3 * side : 0,
        asym: 0.2 * side,
        fold: nu > 2 && lip ? 0 : 0.2,
        cup: (t) => mix(1.0, -0.4, ss(0.2, 0.8, t)),
        strain: nu > 2 ? 0.06 : 0,
        waves: 1.8,
        s0: 0.3,
        ph: sd,
        gain: 1.3,
        paint: (t, u, c) => {
          const a = Math.abs(u),
            sp = tier > 4 ? 0.1 * Math.sin(t * 20 + u * 7 + sd) : 0;
          mixc(c, CA_D, CA_B, a * 0.6);
          mixc(c, c, CA_T, (1 - ss(0.25, 0.55, t + 0.25 * a + sp)) * 0.7);
        },
      });
    }
    if (tier >= 4)
      for (let i = 0; i < 3; i++) {
        m.organ(r, 0.7);
        petal(m, {
          az: i * 2.1 + 2.6 + r.range(-0.3, 0.3),
          r: 0.0035,
          z: -0.004,
          open: 0.25,
          flare: 0.5 + r() * 0.7,
          L: L * r.range(0.45, 0.65),
          W: 0.0035,
          prof: lanceProf,
          nv: Math.max(3, nv >> 1),
          nu: 2,
          tip: true,
          fold: 0.3,
          tpl: tier < 6 ? 'lobe' : null,
          paint: (t, u, c) => mixc(c, [0.14, 0.09, 0.05], CA_P, t),
        });
      }
    {
      const D = m.d,
        ph = v * 3.1;
      for (let j = 0; j < m.n; j++) {
        const o = j * 20,
          t = D[o + 7],
          x = D[o] / L,
          y = D[o + 1] / L,
          z = D[o + 2] / L,
          g = 0.2 * ss(0.1, 0.6, t);
        D.set(
          norm([
            D[o + 3] + g * Math.sin(x * 9 + z * 5 + ph),
            D[o + 4] + g * Math.sin(y * 11 - z * 4 + ph * 2),
            D[o + 5] + g * Math.sin(z * 8 + x * 5 + y * 3),
          ]),
          o + 3,
        );
        D[o + 19] *= 0.6 + 0.45 * t;
      }
    }
    m.organ(r, 0.5);
    stem(
      m,
      [
        [0, 0, -0.012],
        [0, 0, 0.016],
      ],
      (t) => 0.0026 + 0.0018 * t,
      tier > 5 ? 5 : 3,
      (t) => setc(m.col, mix3(CA_A, CA_T, 0.35)),
    );
    if (tier >= 5) {
      m.ovary = true;
      m.organ(r, 0.3, 3);
      spindle(m, [0, 0, -0.022], [0, 0, 1], 0.013, 0.005, 4, 2, (t, c) => setc(c, [0.1, 0.09, 0.04]));
    }
  });
}

const IM_A = [0.25, 0.07, 0.1],
  IM_E = [0.14, 0.025, 0.055],
  IM_L = [0.28, 0.1, 0.13];
function impBloom(tier, v) {
  return proto(1200 + v * 31, (r, m) => {
    const R = 0.026;
    m.anc = [0, -0.004, 0.004];
    if (tier < 3) {
      m.organ(r, 0.65);
      const sz = [0.88, 0.97, 1.1, 1.1, 0.97].map((s) => s * r.range(0.95, 1.05)),
        half = PI / 5,
        zc = R * (0.08 * (v - 1) - 0.12),
        c1 = mix3(IM_A, IM_L, 0.4),
        c2 = mulc(IM_A, 0.88);
      const V = (a, rr, z, t, nx, c) => polar(m, a, rr, z, t, nx, c, 0.5 + 0.4 * Math.cos(a) * t);
      V(0, 0, -0.25 * R, 0, 0, tier < 2 ? mix3(IM_E, IM_A, 0.45) : IM_E);
      sz.forEach((k, i) => {
        const a = PI / 2 + 2 * half * i,
          s = k * R,
          W = (u, rr, z, t, c) =>
            V(a + u * half * 1.02, s * rr, z - u * 0.1 * R, t, 0.25 * (tier > 1 ? rr : rr < 1 ? 0.7 : 1), c);
        if (tier === 1) {
          const p = W(-0.95, 0.72, zc * 0.6, 0.7, c2);
          W(-0.4, 1, zc, 1, c1);
          W(0.4, 1, zc, 1, c1);
          W(0.95, 0.72, zc * 0.6, 0.7, c2);
          m.tri(p, p + 1, p + 2);
          m.quad(0, p, p + 2, p + 3);
          return;
        }
        const ce = mix3(IM_E, IM_A, 0.6),
          e0 = V(a - half, R * 0.3, -0.05 * R, 0.3, -0.5, ce),
          q = e0 + 1;
        V(a + half, R * 0.3, -0.05 * R, 0.3, -0.5, ce);
        m.tri(0, e0, q);
        const [a0, b0, c0, d0, f0] = [
          [-1.05, 0.62],
          [-0.8, 0.9],
          [0, 1.02],
          [0.8, 0.9],
          [1.05, 0.62],
        ].map(([u, w]) => W(u, w, zc * w * w, w, Math.abs(u) > 1 ? c2 : c1));
        m.quad(e0, a0, b0, c0);
        m.tri(e0, c0, q);
        m.quad(q, c0, d0, f0);
      });
      return;
    }
    const spec = [
      [PI / 2, 0.85, 0.004, 0.4],
      [0.1, 0.95, 0.001, -0.2],
      [PI - 0.1, 0.95, 0.001, -0.2],
      [-PI / 2 + 0.62, 1.1, 0.0025, -0.3],
      [-PI / 2 - 0.62, 1.1, 0.0022, -0.3],
    ];
    if (tier === 3) {
      spec.forEach(([az, ls, z]) => {
        m.organ(r, 0.65);
        fan(m, {
          az,
          z,
          open: 1.3,
          L: R * ls * 1.05,
          spread: 1.0,
          nu: 4,
          nv: 2,
          claw: 0,
          rim: egg(1.0, 0.95, 0.06),
          bend: (u) => -0.8,
          dish: 0.08,
          lift: (t, u) => 0.12 * u * t,
          paint: (t, u, c) =>
            t === 0
              ? setc(c, IM_E)
              : mixc(c, mix3(IM_E, IM_A, 0.75 + 0.25 * t), IM_L, (t - 0.5) * 1.2, 1.03 - 0.18 * Math.abs(u)),
        });
      });
      soften(m, 0, (x, y) => norm([x * 0.3, y * 0.3, R]), 0.4);
      return;
    }
    const nv = tier > 5 ? 4 : 3,
      nu = tier > 4 ? 6 : 4;
    spec.forEach(([az, ls, z, bend], i) => {
      m.organ(r, 0.65);
      const k = r.range(0.96, 1.04),
        b = bend + r.range(-0.25, 0.25);
      fan(m, {
        az: az + r.range(-0.08, 0.08),
        z,
        open: 1.25 + r.range(-0.08, 0.08),
        L: R * ls * k * 1.05,
        spread: 1.05,
        nu,
        nv,
        claw: 0.003,
        rim: egg(1.05, 0.95, nv > 3 ? 0.1 : 0.06, r.range(-1, 1)),
        bend: (u) => (t) => -0.7 * (1 - ss(0.1, 0.4, t)) + (b - 0.6) * ss(0.4, 1, t) * 1.5,
        dish: i === 0 ? 0.1 : 0.05,
        lift: (t, u) => 0.09 * u * t - 0.03 * (1 - ss(0, 0.4, Math.abs(u))) * t,
        strain: 0.06,
        waves: 1.5,
        ph: r() * 6,
        paint: (t, u, c) => {
          const eye = 1 - ss(0.1, i ? 0.5 : 0.3, t + 0.15 * Math.abs(u));
          mixc(c, IM_A, IM_L, ss(0.6, 1, t) * 0.7);
          mixc(c, c, IM_E, eye * 0.9);
          setc(c, c, k);
        },
      });
    });
    if (tier < 5) return;
    m.organ(r, 0.4);
    spindle(m, [0, 0, -0.001], [0, 0.2, 1], 0.006, 0.0022, 4, 1, (t, c) => mixc(c, IM_E, [0.4, 0.3, 0.26], t));
    m.organ(r, 0.6);
    setc(m.col, mix3(IM_A, [0.2, 0.15, 0.08], 0.4));
    stem(
      m,
      bez([0, 0, 0], [0, 0.004, -0.012], [0, -0.004, -0.022], [0, -0.013, -0.026], tier - 1),
      (t) => 0.0016 * (1 - 0.6 * t),
      3,
      null,
      true,
    );
  });
}

const OR_A = [0.29, 0.235, 0.295],
  OR_B = [0.34, 0.315, 0.335],
  OR_D = [0.17, 0.065, 0.155],
  OR_T = [0.36, 0.28, 0.1],
  OR_V = [0.26, 0.15, 0.25];
function orchidLip(m, tier, R, r) {
  const nv = [3, 4, 4, 6, 8, 11, 14][tier],
    nu = [2, 4, 4, 6, 8, 12, 16][tier];
  const v0 = m.n,
    i0 = m.ni,
    LL = R * 0.72,
    ph = r() * 6,
    kw = Math.min(2.5, nu / 5),
    frill = tier >= 3 ? 1 : 0;
  const T0 = norm([0, -0.42, 1]);
  const F = grow([0, 0.0, 0.001], T0, [0, 1, 0], LL, nv, (t) => 0.2 - 1.6 * ss(0.5, 1, t));
  const rad0 = 0.0068;
  for (let j = 0; j <= nv; j++) {
    const t = j / nv,
      f = F[j];
    m.wind[0] = t;
    const b = m.n;
    const open = ss(0.38, 0.85, t),
      grow0 = 0.45 + 0.55 * ss(0, 0.3, t);
    const span = mix(2.75, 0.95, open) * (0.55 + 0.45 * ss(0, 0.3, t));
    const end = ss(0.72, 1, t),
      arc = mix(rad0 * 2.75 * grow0, 0.019, open) * (1 - 0.6 * end * end);
    const rho = arc / span;
    const vent = madd(f.p, f.N, -rad0 * grow0 - 0.004 * open);
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 2 - 1,
        a = Math.abs(u),
        th = u * span;
      let x = Math.sin(th) * rho,
        y = (1 - Math.cos(th)) * rho;
      if (frill) {
        const w = Math.sin(u * kw * PI + ph + 0.4 * Math.sin(u * 5 + ph)) * 0.0032 * open * open;
        x -= Math.sin(th) * w;
        y += Math.cos(th) * w;
      }
      const g = ss(0.45, 0.7, t + 0.12 * a - 0.06 * Math.cos(u * 9));
      mixc(m.col, OR_T, OR_D, g);
      mixc(m.col, m.col, OR_V, clamp(ss(0.45, 0.9, a) * (1 - ss(0.5, 0.72, t)) + 0.3 * ss(0.9, 1, t)));
      m.vp(madd(madd(vent, f.S, x), f.N, y), Z0, 0.5 + 0.5 * u, t);
    }
    if (j) stitch(m, b - nu - 1, nu + 1, b, nu + 1);
  }
  m.smooth(v0, i0);
}
function orchidBloom(tier, v) {
  return proto(2000 + v * 19, (r, m) => {
    const R = 0.048;
    m.anc = [0, -0.022, 0.024];
    const nv = [0, 0, 3, 4, 5, 7, 10][tier],
      nu = [0, 0, 4, 6, 6, 10, 12][tier];
    for (let i = 0; i < 3; i++) {
      m.organ(r, 0.65);
      petal(m, {
        az: PI / 2 + (i * TAU) / 3 + r.range(-0.12, 0.12),
        r: 0.003,
        z: -0.003,
        open: 1.4,
        flare: 0.5 + r() * 0.5,
        L: R * r.range(0.95, 1.05),
        W: 0.0095 * (tier < 2 ? 1.3 : 1.05),
        prof: lanceProf,
        nv: Math.max(3, nv >> 1) + 1,
        nu: tier > 5 ? 4 : 2,
        tpl: tier === 0 ? 'kite4' : tier === 1 ? 'eight' : null,
        tip: true,
        cup: -0.5,
        fold: 0.1,
        twist: tier > 2 ? r.range(-0.5, 0.5) : 0,
        paint: (t, u, c) => mixc(c, OR_B, OR_A, t * 0.8 + 0.2, 0.95),
      });
    }
    for (const s of [-1, 1]) {
      m.organ(r, 0.65);
      const k = r.range(0.97, 1.03),
        fl = r.range(0.3, 0.8),
        az = (s > 0 ? 0.35 : PI - 0.35) + r.range(-0.08, 0.08);
      const paint = (t, u, c) => {
        mixc(c, OR_B, OR_A, ss(0.2, 0.9, t));
        mixc(c, c, OR_V, 0.8 * (1 - ss(0, 0.45, Math.abs(u))) * (1 - ss(0.1, 0.75, t)));
        setc(c, c, k);
      };
      if (tier < 2)
        petal(m, {
          az,
          r: 0.003,
          z: 0.002,
          open: 1.25,
          flare: fl,
          L: R * 1.05,
          W: 0.02,
          tpl: tier ? 'spoon9' : 'eight',
          fold: 0.12,
          roll: 0.1 * s,
          paint,
        });
      else {
        const E0 = egg(0.95, 0.74, 0, s);
        fan(m, {
          az,
          r: 0.003,
          z: s > 0 ? 0.002 : 0.0,
          open: 1.22 + r() * 0.12,
          L: R * 1.05,
          spread: 0.95,
          nu,
          nv,
          claw: 0.003,
          rim: (u) => E0(u) * (1 - 0.12 * Math.max(0, -u * s)),
          bend: (u) => (t) => -fl * (0.6 + 0.8 * t) + 0.6 * u * u * (1 - t) - 0.2,
          dish: 0.08,
          lift: (t, u) => 0.03 * u * s * t,
          strain: 0.12,
          waves: 1.7,
          ph: r() * 6,
          paint,
        });
      }
    }
    m.organ(r, 0.75);
    orchidLip(m, tier, R, r);
    if (tier >= 2) {
      m.organ(r, 0.4);
      spindle(m, [0, 0.001, -0.001], [0, -0.42, 1], 0.018, 0.0032, tier > 3 ? 5 : 3, tier > 3 ? 2 : 1, (t, c) =>
        mixc(c, OR_B, [0.4, 0.33, 0.3], t),
      );
    }
  });
}
const TIERS = {
  lan: [lantanaHead, 0, 8, 0.01],
  cl: [cliviaFloret, 1, 7, 0.022],
  ca: [cannaBloom, 0, 7, 0.02],
  im: [impBloom, 1, 7, 0.012],
  or: [orchidBloom, 0, 7, 0.012],
};
const grown = (kind, i, v, stage) =>
  cached(`B${kind}${i}${v}${stage}`, () => {
    const [make, , , rad] = TIERS[kind],
      m = make(i, v, stage),
      [x, y] = m.anc,
      zs = [],
      d = m.d;
    for (let o = 0; o < m.n * 20; o += 20)
      if ((d[o + 12] >= 0.3 || kind === 'lan') && d[o + 16] >= 4 && Math.hypot(d[o] - x, d[o + 1] - y) < rad)
        zs.push(d[o + 2]);
    if (zs.length) m.anc = [x, y, zs.sort((a, b) => a - b)[Math.floor((zs.length - 1) * (kind === 'cl' ? 0.6 : 0.75))]];
    return m;
  });
function bloom(kind, v, allow, rnd, stage = 1) {
  const [, lo, hi] = TIERS[kind];
  let k = lo;
  for (let i = lo + 1; i < hi; i++) {
    const c = grown(kind, i, 0, 1).tris;
    if (c <= allow) k = i;
    else {
      if (c < allow * 1.5 && rnd < (allow / c) ** 4 * 0.8) k = i;
      break;
    }
  }
  return grown(kind, k, v, stage);
}
const DEAD = [0.085, 0.06, 0.036];
function start(B, S, name, swayK) {
  const c = costOf(name, S.h || 0.5, S.q ?? 0.6),
    P = new Plant(B, S, c, swayK),
    [lo, hi] = SPECIES[name].h;
  P.mid = (lo + hi) / 2;
  P.K = clamp((P.h / P.mid) ** 0.35, 0.45, 1.8);
  P.K = clamp(P.K, (P.h / P.mid) * 0.6, (P.h / P.mid) * 1.8);
  const rel = P.h / P.mid;
  P.Kb = rel > 0.55 && rel < 1.6 ? rel ** 0.15 : P.K;
  const R = P.rng(0),
    k = R.range(0.95, 1.03),
    hu = R.range(-1, 1);
  P.fade = 0.25 * clamp(P.stress - 0.3) * 1.5;
  P.tint = [k, k * (1 + 0.1 * hu), k * (1 - 0.08 * hu)];
  P.btint = (r, a = 1) => {
    const v = r.range(0.94, 1.03) * a,
      f = P.fade;
    return [P.tint[0] * v * (1 - 0.3 * f), P.tint[1] * v * (1 + 0.5 * f), P.tint[2] * v * (1 + 0.3 * f)];
  };
  P.sway = (y) => swayK * clamp(y / P.h, 0, 1.3) ** 1.4;
  P.lean = add(add(P.off, scale(P.Lh, P.h * (0.18 + 0.2 * (1 - P.I)))), scale(P.away, P.h * 0.25));
  P.serr = 0.6 + 0.9 * P.wild;
  P.leafK = (1.08 - 0.16 * P.I) * (1.05 - 0.25 * P.stress);
  P.root = P.node(-1, 'stem', [add(P.p, [0, -0.03, 0]), add(P.p, [0, P.h * 0.08, 0])], {
    r: [0.02 * P.K, 0.015 * P.K],
  });
  P.bloomN = clamp((0.35 + 0.9 * ss(0.15, 0.8, P.I)) * (1.15 - 0.8 * P.stress) * (0.75 + 0.4 * P.age), 0.35, 1.25);
  return P;
}
const sunk = (P, x, z, d = 0.04) => [x, Math.min(P.p[1] + 0.5 * P.h, P.flat ? P.p[1] : P.ground(x, z)) - d, z];
function wander(a, b, c1, c2, r, amp, n = 8) {
  const pts = bez(a, c1, c2, b, n),
    s = r() * 100,
    ax = norm(sub(b, a)),
    u = anyPerp(ax),
    v = cross(ax, u);
  return pts.map((p, i) => {
    const t = i / n,
      e = Math.sin(PI * t) * amp;
    return madd(madd(p, u, (noise(t * 2.5 + s, 1.3, 5) - 0.5) * 2 * e), v, (noise(t * 2.5 + s, 7.7, 5) - 0.5) * 2 * e);
  });
}
function arcTo(P, a, b, d0, d1, r, amp, k0 = 0.4, k1 = 0.35, n = 8) {
  if (P.tight) for (let i = 0; i < 6 && P.fp(b) < 0.06; i++) b = madd(b, P.grad(b), 0.06 - P.fp(b) + 0.02);
  const l = dist(a, b);
  return P.squeeze(P.keepAbove(wander(a, b, madd(a, d0, l * k0), madd(b, d1, -l * k1), r, l * amp, n), 0.015), 0.03);
}
function fitLeaf(P, p, d, L) {
  if (!P.tight) return [d, L];
  const e = madd(p, d, L),
    f = P.near(e, 0.02);
  if (f > 0.01) return [d, L];
  const g = P.grad(e),
    dn = dot(d, g);
  let d2 = norm(madd(d, g, -dn * 1.4 + 0.1));
  const f0 = Math.max(0.02, P.fp(p));
  return [d2, Math.min(L, Math.max(L * 0.45, f0 * 1.3))];
}
function jit(r, v, a) {
  return norm([v[0] + (r() - 0.5) * a, v[1] + (r() - 0.5) * a, v[2] + (r() - 0.5) * a]);
}
const resN = (P, a, b) => Math.max(1, Math.round(mix(a, b, P.q)));

function shrub(P, o) {
  const R = P.rng(1),
    { h, r } = P,
    ctr = add(P.p, P.lean),
    canes = [],
    twigs = [];
  const nC = Math.max(3, Math.min(o.canes, Math.floor(P.cap / 250))),
    ph = R() * TAU,
    dome = [ctr[0], P.p[1] + h * o.cy, ctr[2]],
    ry = h * (1 - o.cy) - o.rise;
  const ns = R() * 50,
    env = (az, v) => {
      const k =
        1 + (noise(Math.cos(az) * 1.3 + ns, Math.sin(az) * 1.3 + v * 1.5, 11) - 0.5) * 0.4 * mix(0.6, 1.3, P.wild);
      const th = v * (o.wrap || 1.75);
      return [
        ctr[0] + Math.cos(az) * Math.sin(th) * Math.max(0.05, r - o.L * 0.45) * k,
        Math.max(P.p[1] + (o.wrap ? h * 0.17 : 0), dome[1] + Math.cos(th) * Math.max(0.05, ry) * k),
        ctr[2] + Math.sin(az) * Math.sin(th) * Math.max(0.05, r - o.L * 0.45) * k,
      ];
    };
  for (let i = 0; i < nC; i++) {
    const q = P.rng(10 + i),
      az = ph + i * GOLD + q.range(-0.4, 0.4),
      v = i === 0 ? q.range(0, 0.2) : mix(0.25, o.vmax, (i - 0.5 + q() * 0.5) / nC),
      hd = azv(az);
    const a = sunk(P, P.p[0] + (hd[0] * o.foot * i) / nC, P.p[2] + (hd[2] * o.foot * i) / nC);
    const b = env(az, v * 0.95);
    const d1 = norm(add(mix3(UP, hd, o.lean0 + v * 0.6), scale(P.Lh, 0.3)));
    const pts = arcTo(
      P,
      a,
      b,
      norm(add(lift(hd, o.el0 - (o.wrap ? 0.45 * v : 0) + q.range(-0.1, 0.1)), scale(P.lean, 0.5 / h))),
      d1,
      q,
      0.07 * P.serr,
      0.45,
      0.35,
    );
    const S_ = sampler(pts),
      c = { at: S_, s1: P.sway(b[1] - P.p[1]) * 0.7, hd, r0: o.r0 * q.range(0.8, 1.15), q };
    c.sw = (t) => c.s1 * t ** 1.3;
    canes.push(c);
    c.tw = { at: S_, par: c, from: o.from, q, sw: c.sw, main: true };
    twigs.push(c.tw);
    const nt = o.twigs;
    for (let j = 0; j < nt; j++) {
      const t0 = mix(o.tfrom, 0.85, (j + q()) / nt),
        qq = P.rng(100 + i * 31 + j),
        A = S_(t0);
      const taz = az + (j % 2 ? 1 : -1) * qq.range(0.3, 1.2),
        tv = clamp(
          v + qq.range(-0.35, 0.4) + (0.6 - t0) * (o.wrap ? 0.3 : 0.5),
          o.wrap ? 0.05 : 0.08,
          o.wrap ? 1.08 : 1.0,
        );
      let Bq = env(taz, tv);
      const rel = sub(Bq, A),
        rl = len(rel);
      if (rl > o.tmax) Bq = madd(A, rel, o.tmax / rl);
      if (rl < o.L * 1.2) Bq = madd(A, lift(azv(taz), 0.6), o.L * 1.8);
      let stray = false;
      if (qq() < 0.15 * P.wild * o.stray) {
        stray = true;
        Bq = add(Bq, scale(lift(azv(taz), 0.4), o.L * 1.1));
      }
      const e = norm(add(mix3(UP, azv(taz), 0.35 + 0.5 * tv), scale(P.Lh, 0.35)));
      const tp = sampler(
          arcTo(P, A, Bq, norm(add(lift(azv(taz), 0.5), scale(S_.dir(t0), 0.6))), e, qq, 0.08 * P.serr, 0.4, 0.4, 6),
        ),
        s0 = c.sw(t0),
        s1 = Math.min(1, s0 + P.swayK * 0.35);
      twigs.push({ at: tp, par: c, t0, stray, from: o.from2, q: qq, sw: (t) => mix(s0, s1, t) });
    }
  }
  return { canes, twigs: P.cap < 2500 ? twigs.filter((t, i) => t.main || i % 3 === 0) : twigs, ctr, dome };
}
function emitSkeleton(P, sk, o) {
  const q = P.q;
  for (const c of sk.canes) {
    c.id = P.node(P.root, 'stem', c.at.n(5), { r: [c.r0, o.r1] });
    P.organ();
    const n = o.lean ? resN(P, 3, 7) : resN(P, 4, 9);
    c.tw.mesh = sampler(c.at.n(n));
    P.stem(c.at.n(n), c.r0, o.r1, 0, c.s1, o.c0, o.c1, q > 0.8 ? o.seg + 1 : q > 0.55 ? o.seg : 3, {
      rf: (t) => mix(c.r0, o.r1, t ** 0.7) * (c.at(t)[1] < P.p[1] + 0.05 ? 1.2 : 1) * (o.rf ? o.rf(t) : 1),
      ct: (t) => ss(0.1, 0.7, t),
    });
    c.tw.id = c.id;
  }
  for (const t of sk.twigs) {
    if (t.main) continue;
    if (P.B.nodes.length < 34) t.id = P.node(t.par.id, 'stem', t.at.n(3), { r: [o.r2, o.r1 * 0.8] });
    else {
      t.id = t.par.id;
      P.bind(t.id);
    }
    P.organ();
    if (o.later && !t.head) continue;
    const tp = t.at.n(resN(P, o.lean ? 1 : 1.6, 3));
    t.mesh = sampler(tp);
    P.stem(tp, o.r2, o.r1 * 0.8, t.sw(0), t.sw(1), mix3(o.c0, o.c1, 0.6), o.c1, 3);
  }
  sk.twigs.forEach((t) => {
    if (!t.mesh) t.mesh = sampler(t.at.n(resN(P, o.lean ? 1 : 1.6, 3)));
  });
}
function deferred(P, sk, o, used) {
  for (const t of sk.twigs) {
    if (t.main || t.head || !used.has(t)) continue;
    const n = resN(P, o.lean ? 1 : 1.6, 3),
      s1 = Math.min(1, used.get(t) + 0.02);
    P.bind(t.id);
    P.organ();
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(t.mesh((s1 * i) / n));
    P.stem(pts, o.r2, o.r1 * 0.8, t.sw(0), t.sw(s1), mix3(o.c0, o.c1, 0.6), o.c1, 3);
  }
}
function chooseHeads(P, sk, n, gap, R) {
  const ns = R() * 40,
    list = sk.twigs
      .map((t) => {
        const e = t.at(1),
          g = noise(((e[0] - P.p[0]) / P.r) * 1.6 + ns, ((e[2] - P.p[2]) / P.r) * 1.6 + (e[1] - P.p[1]) / P.h, 31);
        return {
          t,
          e,
          s:
            (0.7 * (e[1] - P.p[1])) / P.h +
            0.35 * R() +
            0.7 * g -
            (t.stray ? 0.15 : 0) +
            0.6 * dot(horiz(sub(e, P.p)), P.Lh),
        };
      })
      .sort((a, b) => b.s - a.s);
  const out = [];
  let g = gap;
  for (let pass = 0; pass < 4 && out.length < n; pass++, g *= 0.6)
    for (const c of list) {
      if (out.length >= n) break;
      if (c.used) continue;
      if (out.every((o) => dist(o.e, c.e) > g)) {
        c.used = 1;
        out.push(c);
      }
    }
  return out;
}

const lanOut = leafShape(0.55, 0.7);
function lantana(B, S) {
  const P = start(B, S, 'lantana', 0.45),
    { h, r, K, q } = P,
    R = P.rng(2),
    m = P.m;
  const L0 = 0.075 * K * P.leafK * (1 + 0.15 * (1 - q));
  const size = clamp(h / P.mid, 0.5, 1.6),
    woody = [0.1, 0.082, 0.06],
    green = [0.07, 0.085, 0.035],
    LEAF = [0.047, 0.078, 0.02];
  const sk = shrub(P, {
    canes: Math.round(clamp(5 + 2.5 * size + P.age * 2, 5, 9)),
    twigs: Math.round(clamp((2 + 2.4 * size) * (0.7 + 0.5 * P.age), 3, 5)),
    cy: 0.4,
    wrap: 1.95,
    vmax: 0.98,
    rise: 0.08 * K,
    L: L0 * 2.6,
    foot: 0.1 * K,
    lean0: 0.15,
    el0: 1.05,
    from: 0.2 + 0.1 * (1 - P.I),
    tfrom: 0.18 + 0.1 * (1 - P.I),
    from2: 0.15,
    tmax: 0.36 * K,
    r0: 0.0085 * K,
    stray: 0.7,
  });
  const nH = clamp(Math.round((6 + 6 * size) * P.bloomN), 5, 15),
    heads = chooseHeads(P, sk, nH, 0.1 * K, R);
  const SKO = { later: 1, r1: 0.0024 * K, r2: 0.0034 * K, c0: woody, c1: green, seg: 4 };
  emitSkeleton(P, sk, SKO);
  const avail = P.left;
  const hb = avail * 0.44,
    HSc = 1.15 * P.Kb * (1 - 0.15 * clamp(P.stress - 0.3));
  const hs = heads.map((c, i) => {
    c.t.head = true;
    const qq = P.rng(500 + i),
      d0 = c.t.at.dir(1),
      out = horiz(sub(c.e, sk.ctr));
    const d = jit(qq, norm(add(add(mix3(UP, d0, 0.35), scale(out, 0.35)), scale(P.Lh, 0.4))), 0.35 * P.serr);
    const pl = qq.range(0.02, 0.035) * K,
      top = P.squeeze([c.e, madd(madd(c.e, d, pl), d0, pl * 0.5)], 0.04)[1];
    return {
      c,
      qq,
      d,
      d0,
      top,
      w: i < 5 ? 1.6 : 0.9,
      st: qq.int(0, 2),
      v: qq.int(0, 2),
      spent: qq() < 0.12 * P.wild * (0.5 + P.age) && i > 6,
    };
  });
  spend(P, hs, hb, (H, allow) => {
    const t = H.c.t,
      s0 = t.sw(1),
      s1 = Math.min(1, s0 + 0.08);
    const sc = HSc * H.qq.range(0.85, 1.15);
    if (H.spent) P.bind(t.id);
    else P.node(t.id, 'bloom', [H.c.e, madd(H.top, H.d, 0.03 * sc)], { r: [0.002, 0.03 * sc] });
    P.organ();
    const pd =
      allow > 250
        ? bez(H.c.e, madd(H.c.e, H.d0, 0.015 * K), madd(H.top, H.d, -0.015 * K), madd(H.top, H.d, 0.004), 3)
        : [H.c.e, madd(H.top, H.d, 0.004)];
    P.stem(pd, 0.002 * K, 0.0017 * K, s0, s1, green, green, 3);
    if (H.spent) {
      mat(m, 3, P.D(), 0.3);
      P.wind(s1, 0.1);
      for (let i = 0; i < 7; i++) {
        const bd = norm(madd(H.d, H.qq.onSphere(), 0.8));
        spindle(m, madd(H.top, bd, 0.002 * K), bd, 0.008 * K, 0.0035 * K, 4, 1, (t, c) =>
          setc(c, t < 0.5 ? [0.05, 0.06, 0.03] : [0.035, 0.03, 0.045]),
        );
      }
      return;
    }
    const A = bloom('lan', H.v, allow - 6, P.D(), H.st);
    const f = frame(H.top, H.d, UP, H.qq() * 6.3, sc);
    P.stamp(A, f, s1, P.btint(H.qq), 0.3, 0.02);
    P.site(xp(f, A.anc), H.d, 0.025 * sc, s1, H.w);
  });
  const leaves = [];
  for (const t of sk.twigs) {
    const len_ = t.at.L * (1 - t.from),
      gapL = 0.04 * K * (1.25 - 0.4 * P.I),
      n = clamp(Math.round(len_ / gapL), 3, 12);
    let az = t.q() * TAU;
    const qq = t.q;
    t.keep0 = t.main ? 0.85 : qq();
    for (let i = 0; i < n; i++) {
      const u = 1 - ((n - 1 - i + 0.15) / n) ** 1.4,
        s = mix(t.from, 0.99, u),
        p = t.mesh(s),
        T = t.at.dir(s),
        a = anyPerp(T),
        b = cross(T, a);
      az += PI / 2 + qq.range(-0.3, 0.3);
      const pk = qq() * 0.8 + t.keep0 * 0.2;
      for (const sg of [1, -1]) {
        const rad = scale(add(scale(a, Math.cos(az)), scale(b, Math.sin(az))), sg);
        let d = norm([
          rad[0] + T[0] * 0.7 + (qq() - 0.5) * 0.5 * P.serr,
          rad[1] * 0.5 + T[1] * 0.35 + 0.35 * (P.I - 0.5) + (qq() - 0.5) * 0.5 * P.serr,
          rad[2] + T[2] * 0.7 + (qq() - 0.5) * 0.5 * P.serr,
        ]);
        if (t.head && u > 0.8) d = norm([d[0], Math.min(d[1], 0.15), d[2]]);
        if (qq() < 0.3 * clamp(P.stress - 0.2) * (1 - u)) continue;
        leaves.push({
          t,
          s,
          p,
          d,
          u,
          L: L0 * mix(1.08, t.head ? 0.7 : 0.78, u * u) * qq.range(0.8, 1.2),
          sw: t.sw(s),
          dr: qq.range(0.4, 1.1) * (1 + 0.8 * P.stress),
          rl: qq.range(-0.35, 0.35),
          w: 0.8 + 0.4 * u + (t.head ? 0.2 : 0),
          sd: qq(),
          pk: pk + 0.12 * ((pk * 7.3 + sg * 0.25 + 1) % 1),
        });
      }
    }
  }
  foliage(P, leaves, {
    defer: (kept) => {
      const used = new Map();
      for (const l of kept) used.set(l.t, Math.max(used.get(l.t) || 0, l.s));
      deferred(P, sk, SKO, used);
    },
    ctr: sk.dome,
    outl: lanOut,
    swell: 1.4,
    W: 0.3,
    col: LEAF,
    tr: 0.55,
    fold: 0.22,
  });
  P.finish(8, 0.15 * K);
}
const LOWLEAF = OUTL_COST[0];
function foliage(P, leaves, o) {
  let left = P.left * 0.98 - (o.defer ? P.left * 0.08 : 0);
  if (!leaves.length) return;
  let grow_ = 1;
  const cx0 = o.ctr[0],
    cy0 = o.ctr[1],
    cz0 = o.ctr[2];
  let maxR = 1e-3;
  const sy = P.r / (P.h * 0.6);
  for (const l of leaves) {
    l.rr = Math.sqrt((l.p[0] - cx0) ** 2 + (Math.max(0, l.p[1] - cy0) * sy) ** 2 + (l.p[2] - cz0) ** 2);
    if (l.rr > maxR) maxR = l.rr;
  }
  const cap = Math.max(8, Math.floor(left / mix(LOWLEAF + 0.6, 11, ss(0.2, 0.9, P.q)) + 1.5 * ss(0.75, 1, P.q)));
  let full = 1;
  if (leaves.length > cap) {
    grow_ = Math.min(o.swell || 1.18, (leaves.length / cap) ** 0.4);
    full = 1 + (grow_ - 1) * 0.25;
    for (const l of leaves)
      l.keep =
        0.8 * (l.pk ?? l.sd) +
        0.3 * l.u +
        (0.45 * l.rr) / maxR +
        (o.swell ? 0.12 * (1 - ss(0.2, 0.5, (l.p[1] - P.p[1]) / P.h)) : 0) +
        (l.t.head && l.u > 0.6 ? 0.3 : 0);
    const lim = leaves.map((l) => l.keep).sort((x, y) => y - x)[cap - 1];
    let n = 0;
    leaves = leaves.filter((l) => l.keep >= lim && n++ < cap);
  }
  if (o.defer) {
    o.defer(leaves);
    left = P.left * 0.98;
  }
  let Wsum = 0;
  for (const l of leaves) {
    l.w = (l.w ?? 1) * (0.75 + 0.5 * l.sd) * (0.7 + (0.6 * l.rr) / maxR);
    if (P.q > 0.75) l.w **= 1 + 2 * ss(0.75, 1, P.q);
    Wsum += l.w;
  }
  const end = P.m.ni / 3 + left,
    n = leaves.length;
  for (let i = 0; i < n; i++) {
    const l = leaves[i],
      extra = Math.max(0, end - P.m.ni / 3 - LOWLEAF * (n - i)),
      allow = LOWLEAF + 2 * Math.floor((extra * l.w) / Wsum / 2 + ((l.sd * 31) % 1));
    Wsum -= l.w;
    P.bind(l.t.id);
    const [d, L] = fitLeaf(P, l.p, l.d, l.L * grow_);
    const age = clamp(0.7 - l.u * 0.6 + 0.1 * (P.age - 0.5));
    const f = (l.sd * 977) % 1,
      dmgP =
        l.sd > 1 - (0.02 + 0.2 * P.stress + 0.03 * P.wild) * age * 2 * (1.2 - P.care)
          ? 0.3 + 0.3 * f
          : f < 0.006 * P.wild + 0.012 * P.stress
            ? 0.98
            : 0;
    const dead = dmgP > 0.9;
    const col = dead ? DEAD : P.leafCol(o.col, age, 0.12);
    if (o.swell && !dead) {
      const kk = mix(0.85, 1.05, ss(0.4, 0.9, l.rr / maxR));
      col[0] *= kk;
      col[1] *= kk;
      col[2] *= kk;
    }
    const up = [d[2] * l.rl, 1, -d[0] * l.rl],
      cx = l.p[0] - cx0,
      cy = l.p[1] - cy0,
      cz = l.p[2] - cz0,
      cl = 0.8 / (Math.sqrt(cx * cx + cy * cy + cz * cz) || 1),
      crown = [cx * cl, cy * cl + 0.6, cz * cl];
    const dr = dead ? l.dr + 0.8 : l.dr,
      tr = o.tr + (l.u > 0.8 ? 0.1 : 0);
    smallLeaf(
      P,
      o.outl,
      l.p,
      d,
      up,
      L,
      L * o.W * full,
      dead ? l.dr + 0.8 : l.dr,
      o.fold,
      allow,
      col,
      dead ? col : [col[0] * 1.12, col[1] * 1.08, col[2]],
      1,
      dmgP,
      age,
      P.D(),
      o.tr + (l.u > 0.8 ? 0.1 : 0),
      l.sw,
      0.06,
      crown,
    );
  }
}

const impOut = leafShape(0.75, 0.8, 0.24);
function impatiens(B, S) {
  const P = start(B, S, 'impatiens', 0.4),
    { h, r, K, q } = P,
    R = P.rng(2);
  const L0 = 0.072 * K * P.leafK * (1 + 0.1 * (1 - q)),
    size = clamp(h / P.mid, 0.55, 1.5);
  const LEAF = [0.04, 0.085, 0.022],
    FLESH = [0.11, 0.09, 0.05],
    FLESH2 = [0.1, 0.12, 0.05];
  const sk = shrub(P, {
    canes: Math.round(clamp(6 + 3 * size + P.age * 1.5, 6, 11)),
    twigs: 2,
    cy: 0.3,
    rise: 0.075 * K,
    L: L0 * 1.4,
    foot: 0.1 * K * size,
    lean0: 0.25,
    el0: 0.75,
    from: 0.2,
    tfrom: 0.2,
    from2: 0.1,
    tmax: 0.16 * K,
    r0: 0.006 * K,
    vmax: 1.0,
    stray: 0.5,
  });
  emitSkeleton(P, sk, {
    lean: 1,
    r1: 0.0035 * K,
    r2: 0.0048 * K,
    c0: FLESH,
    c1: FLESH2,
    seg: 4,
    rf: q > 0.6 ? (t) => 1 + 0.15 * Math.sin(t * 30) ** 8 : null,
  });
  const avail = P.left,
    fl = [];
  const per = 0.85 * P.bloomN,
    gs = R() * 30;
  let k = 0;
  for (const t of sk.twigs) {
    const e_ = t.at(1),
      g = noise((e_[0] / r) * 2 + gs, (e_[2] / r) * 2, 41),
      n = Math.min(2, Math.floor(per * (0.4 + 1.3 * g) + t.q())) || (k < 5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const qq = P.rng(700 + k++),
        s = qq.range(0.8, 1),
        a = t.mesh(s),
        out = horiz(sub(a, sk.ctr));
      const hd = horiz(add(azv(qq() * TAU), scale(out, 0.7))),
        face = norm(add(add(mix3(UP, hd, qq.range(0.3, 0.65)), scale(P.Lh, 0.5)), scale(qq.onSphere(), 0.25 * P.serr)));
      const top = P.squeeze(
        [a, add(madd(a, hd, L0 * qq.range(0.3, 0.65)), [0, L0 * qq.range(0.45, 0.68), 0])],
        0.03,
      )[1];
      fl.push({ t, a, top, face, qq, sw: t.sw(s), w: 1 + (0.3 * (top[1] - P.p[1])) / h, isBud: qq() < 0.15 && k > 6 });
    }
  }
  while (fl.filter((f) => !f.isBud).length < 4) {
    const t = sk.twigs[k % sk.twigs.length],
      qq = P.rng(700 + k++),
      a = t.at(1),
      hd = azv(qq() * TAU);
    fl.push({
      t,
      a,
      top: add(madd(a, hd, L0 * 0.5), [0, L0 * 0.7, 0]),
      face: norm(add(UP, scale(hd, 0.5))),
      qq,
      sw: t.sw(1),
      w: 1.5,
    });
  }
  P.maxNodes = 50;
  const sc0 = 0.97 * P.Kb * (1 - 0.15 * clamp(P.stress - 0.3));
  if (P.cap < 1500) fl.splice(6);
  spend(P, fl, avail * 0.42, (F, allow) => {
    const sc = sc0 * F.qq.range(0.85, 1.12),
      s1 = F.sw + 0.06;
    if (F.isBud) {
      P.bind(F.t.id);
      P.organ();
      const tp = mix3(F.a, F.top, 0.6);
      P.stem([F.a, tp], 0.0013 * K, 0.0012 * K, F.sw, s1, FLESH2, FLESH2, 3);
      if (allow > 20)
        P.stamp(
          bud(allow > 100 ? 2 : 0, 0.013, 0.0045, [0.12, 0.13, 0.05], IM_A, 'im'),
          frame(tp, norm(sub(tp, F.a)), UP, 0, sc),
          s1,
          P.tint,
          0.2,
        );
      return;
    }
    if (P.B.nodes.length < 48) P.node(F.t.id, 'bloom', [F.a, F.top], { r: [0.0015, 0.025 * sc] });
    else P.bind(F.t.id);
    P.organ();
    const pts =
      allow > 120 ? bez(F.a, madd(F.a, UP, 0.03 * K), madd(F.top, F.face, -0.02 * K), F.top, 3) : [F.a, F.top];
    P.stem(pts, 0.0014 * K, 0.0012 * K, F.sw, s1, FLESH2, [0.13, 0.1, 0.07], 3);
    const A = bloom('im', F.qq.int(0, 2), allow - 6 * (pts.length - 1), P.D()),
      f = frame(F.top, F.face, UP, F.qq.range(-0.5, 0.5), sc);
    P.stamp(A, f, s1, P.btint(F.qq), 0.35, 0.02);
    P.site(xp(f, A.anc), F.face, 0.025 * sc, s1, 0);
  });
  const leaves = [];
  for (const t of sk.twigs) {
    const len_ = t.at.L * (1 - t.from),
      n = clamp(Math.round(len_ / (0.019 * K * (1.2 - 0.3 * P.I))), 6, 18);
    let az = t.q() * TAU;
    const qq = t.q;
    t.keep0 = t.main ? 0.85 : qq();
    for (let i = 0; i < n; i++) {
      const u = 1 - ((n - i) / n) ** 1.3,
        s = mix(t.from, 1, u),
        p = t.mesh(s);
      az += GOLD + qq.range(-0.2, 0.2);
      if (qq() < 0.35 * clamp(P.stress - 0.2) * (1 - u)) {
        qq();
        continue;
      }
      const el = mix(0.05, 0.75, u) + 0.3 * (P.I - 0.5) + qq.range(-0.25, 0.25) * P.serr,
        d = norm(add(lift(azv(az), el), scale(P.Lh, 0.25)));
      leaves.push({
        t,
        s,
        p,
        d,
        u,
        L: L0 * (u > 0.85 ? mix(1.05, 0.65, (u - 0.85) / 0.15) : mix(0.95, 1.1, u / 0.85)) * qq.range(0.85, 1.15),
        sw: t.sw(s),
        dr: qq.range(0.5, 1.1) * (1 + 0.8 * P.stress),
        rl: qq.range(-0.35, 0.35),
        w: 0.5 + u,
        sd: qq(),
      });
    }
  }
  foliage(P, leaves, { ctr: sk.dome, outl: impOut, W: 0.24, col: LEAF, tr: 0.7, fold: 0.25 });
  P.finish(8, 0.1 * K);
}

function arch(p, hd, L, el0, turn, n = 10, side = 0, pw = 1.3) {
  const pts = [p.slice()];
  let x = 0,
    y = 0,
    z = 0;
  const sx = -hd[2],
    sz = hd[0];
  for (let i = 0; i < n; i++) {
    const t0 = i / n,
      t1 = (i + 1) / n,
      tm = (t0 + t1) / 2,
      el = el0 - turn * tm ** pw;
    x += (Math.cos(el) * L) / n;
    y += (Math.sin(el) * L) / n;
    z = side * L * t1 * t1;
    pts.push([p[0] + hd[0] * x + sx * z, p[1] + y, p[2] + hd[2] * x + sz * z]);
  }
  return pts;
}
function occupy(P, pts, rad) {
  const n = pts.length - 1;
  for (const f of [0.4, 0.65, 0.9]) P.occ.push([pts[Math.round(f * n)], rad]);
}
const OCC = [0.4, 0.65, 0.9];
function hit(P, pts, rad) {
  let c = 0;
  const n = pts.length - 1,
    O = P.occ;
  for (const f of OCC) {
    const p = pts[Math.round(f * n)],
      x = p[0],
      y = p[1],
      z = p[2];
    for (let i = 0; i < O.length; i++) {
      const q = O[i][0],
        s = rad + O[i][1],
        dx = q[0] - x;
      if (dx > s || dx < -s) continue;
      const dy = q[1] - y,
        dz = q[2] - z,
        d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < s * s) c += 1 - Math.sqrt(d2) / s;
    }
  }
  return c;
}
function clearer(P, dir, mk, rad) {
  if (!P.occ.length) return dir;
  let best = dir,
    bc = hit(P, mk(dir, 1), rad);
  if (bc < 0.15) return dir;
  const az = Math.atan2(dir[2], dir[0]);
  for (const da of [0.35, -0.35, 0.7, -0.7]) {
    const d = azv(az + da),
      c = hit(P, mk(d, 1), rad) + Math.abs(da) * 0.4;
    if (c < bc) {
      bc = c;
      best = d;
    }
  }
  return best;
}

const strap = (t) =>
  (t < 0.15 ? mix(0.7, 1, t / 0.15) : 1) * (t > 0.8 ? Math.sqrt(Math.max(0, 1 - ((t - 0.8) / 0.2) ** 2)) : 1);
function clivia(B, S) {
  const P = start(B, S, 'clivia', 0.3),
    { h, r, K, q } = P,
    R = P.rng(2);
  const LEAF = [0.03, 0.064, 0.024],
    size = clamp(h / P.mid, 0.6, 1.5);
  const nF = clamp(Math.round(1.2 + 2.2 * P.age * size + R() * 0.8), P.cap < 1200 ? 1 : 2, 4),
    fans = [],
    leaves = [],
    ph = R() * TAU;
  for (let i = 0; i < nF; i++) {
    const qq = P.rng(20 + i),
      az = ph + i * GOLD,
      off = i ? r * qq.range(0.22, 0.38) : r * 0.06,
      sc = i ? qq.range(0.68, 0.9) : 1;
    const base = sunk(
        P,
        P.p[0] + Math.cos(az) * off + P.off[0] * 0.3,
        P.p[2] + Math.sin(az) * off + P.off[2] * 0.3,
        0.03,
      ),
      faz = qq() * TAU;
    const id = P.node(P.root, 'stem', [base, add(base, [0, 0.1 * K, 0])], { r: [0.03 * K, 0.02 * K] });
    fans.push({ base, faz, sc, id, qq, i });
    const nL = Math.min(Math.max(5, Math.floor(P.cap / 90)), Math.round((9 + 5 * P.age) * (i ? 0.75 : 1))),
      mine = [];
    for (let j = 0; j < nL; j++) {
      const u = j / (nL - 1),
        sg = j % 2 ? 1 : -1,
        lq = P.rng(1000 + i * 50 + j);
      const hdA = faz + (sg > 0 ? 0 : PI) + lq.range(-0.22, 0.22) * P.serr,
        el0 = mix(0.85, 1.48, u ** 0.8) + 0.12 * (P.I - 0.5) + lq.range(-0.08, 0.08);
      const turn = mix(1.9, 1.0, u) * lq.range(0.85, 1.15) * (1 + 0.35 * P.stress),
        L =
          Math.min(r * 1.5, h * 1.3) *
          sc *
          mix(0.95, 1.15, u) *
          (u > 0.9 ? 0.85 : 1) *
          lq.range(0.88, 1.08) *
          (1 - 0.12 * P.stress);
      const p0 = add(madd(base, azv(hdA), 0.012 * K * (1 - u)), [0, 0.03 + 0.04 * u * K, 0]),
        side = lq.range(-0.12, 0.12) * P.serr;
      const dead = u < 0.1 && i === 0 && lq() < (0.1 + 0.5 * P.wild * P.age + 0.5 * P.stress) * (P.care > 0.7 ? 0 : 1);
      const mk = (hd, s) =>
          arch(
            p0,
            hd,
            L * s * (dead ? 0.8 : 1),
            dead ? 0.7 : el0 + (1 - s) * 0.6,
            dead ? 1.6 : turn * s,
            10,
            side,
            1.5,
          ),
        h0 = norm(add(azv(hdA), scale(P.Lh, 0.3)));
      const pts = P.keepAbove(P.route(i ? clearer(P, h0, mk, 0.04 * K) : h0, mk, 0.03), 0.02);
      mine.push(pts);
      leaves.push({
        pts,
        u,
        w: 0.7 + u * 0.6,
        lq,
        fan: fans[i],
        dead,
        W: 0.028 * K * P.leafK * (i ? 0.92 : 1) * (dead ? 0.7 : 1),
      });
    }
    let crown = 0;
    for (const m_ of mine) {
      occupy(P, m_, 0.04 * K);
      for (const p of m_) crown = Math.max(crown, p[1] - base[1]);
    }
    fans[i].crown = crown;
  }
  const nS = clamp(Math.round(nF * (0.25 + 0.5 * P.bloomN) + 0.2), 1, P.r > 0.42 && P.cap > 4000 ? 3 : 2),
    scapes = fans.slice(0, nS);
  const per = clamp(Math.round((10 + 4 * P.bloomN) * (nS > 2 ? 0.85 : 1)), 11, 14);
  const total = P.left,
    ST = [0.06, 0.09, 0.035];
  scapes.forEach((F, i) => {
    const qq = F.qq,
      hz = sub(F.base, fans[0].base),
      hd =
        i && Math.hypot(hz[0], hz[2]) > 0.01
          ? norm(add(horiz(hz), scale(azv(qq() * 6), 0.4)))
          : azv(F.faz + PI / 2 + qq.range(-0.5, 0.5)),
      Kb = P.Kb,
      reachU = 0.075 * Kb;
    const want = i ? (h - reachU) * qq.range(0.62, 0.85) : h - reachU,
      hy = i
        ? Math.min(want, Math.max(F.crown - 0.02 * Kb, want * 0.85))
        : clamp(F.crown + 0.05 * Kb, want * 0.85, want),
      lean_ = (i ? qq.range(0.08, 0.14) : qq.range(0.03, 0.06)) * K;
    const top0 = add(F.base, [P.lean[0] * 0.6 + hd[0] * lean_, hy + 0.03, P.lean[2] * 0.6 + hd[2] * lean_]);
    const pts = arcTo(
        P,
        F.base,
        top0,
        norm(add(UP, scale(hd, -0.05))),
        norm(add(UP, scale(hd, i ? 0.4 : 0.25))),
        qq,
        0.03,
        0.4,
        0.35,
        7,
      ),
      top = pts[pts.length - 1],
      ax = norm(sub(top, pts[pts.length - 3])),
      s1 = P.sway(h) * 0.8;
    const id = P.node(F.id, 'stem', pts, { r: [0.011 * K, 0.008 * K] });
    P.organ();
    P.stem(pts, 0.011 * K, 0.0075 * K, 0, s1, ST, [0.07, 0.1, 0.04], q > 0.5 ? 6 : 4);
    P.node(id, 'bloom', [top, madd(top, ax, 0.08 * K)], { r: [0.01, 0.09 * K] });
    const items = [];
    const n = Math.min(Math.round(per * (i ? 0.8 : 1)), Math.max(5, Math.floor((total * 0.6) / 35 / nS))),
      ua = anyPerp(ax),
      va = cross(ax, ua),
      ph2 = qq() * 6;
    for (let j = 0; j < n; j++) {
      const fq = P.rng(3000 + i * 40 + j),
        u = (j + 0.4) / n,
        th = Math.acos(mix(1.0, 0.2 - 0.12 * P.wild, u)),
        az = j * GOLD + ph2;
      const dr = norm([
        ax[0] * Math.cos(th) + (ua[0] * Math.cos(az) + va[0] * Math.sin(az)) * Math.sin(th),
        ax[1] * Math.cos(th) + (ua[1] * Math.cos(az) + va[1] * Math.sin(az)) * Math.sin(th),
        ax[2] * Math.cos(th) + (ua[2] * Math.cos(az) + va[2] * Math.sin(az)) * Math.sin(th),
      ]);
      items.push({
        d: jit(fq, dr, 0.14 * P.serr),
        u,
        fq,
        w: 1.1 - 0.2 * u,
        isBud: j % 3 !== 1 && (u < 0.25 * (1.1 - 0.6 * P.bloomN) || (i > 0 && j % 4 === 2)),
      });
    }
    const sc0 = 0.92 * Kb * (F.sc * 0.4 + 0.6);
    spend(P, items, (total * (nS > 1 ? 0.56 : 0.48)) / nS, (it, allow) => {
      P.organ();
      const sc = sc0 * it.fq.range(0.94, 1.05),
        pl = (0.03 + (0.008 * n) / 10) * sc0 * it.fq.range(0.9, 1.1);
      const e = madd(top, it.d, pl),
        face = norm(add(mix3(it.d, ax, 0.2), [0, -0.12 - 0.25 * P.stress, 0]));
      P.stem([top, madd(e, face, 0.003)], 0.0024 * K, 0.002 * K, s1, s1 + 0.03, ST, [0.09, 0.11, 0.04], 3);
      if (it.isBud) {
        P.stamp(
          bud(allow > 250 ? 2 : allow > 60 ? 1 : 0, 0.045, 0.007, CL_BASE, CL_OUT, 'cl'),
          frame(e, face, UP, 0, sc),
          s1 + 0.03,
          P.tint,
          0.2,
        );
        return;
      }
      const A = bloom('cl', it.fq.int(0, 2), allow - 3, P.D()),
        f = frame(e, face, UP, it.fq() * 6.3, sc);
      P.stamp(A, f, s1 + 0.03, P.btint(it.fq), 0.25, 0.03);
      if (it.u < 0.75) P.site(xp(f, A.anc), norm(add(face, [0, 0.3, 0])), 0.025 * sc, s1 + 0.03, -it.u);
    });
  });
  for (const F of fans) {
    P.bind(F.id);
    P.stem(
      [F.base, add(F.base, [0, 0.03 + 0.05 * K, 0])],
      0.026 * K,
      0.016 * K,
      0,
      0.01,
      [0.08, 0.08, 0.045],
      LEAF,
      q > 0.5 ? 6 : 4,
    );
  }
  spend(P, leaves, P.left * 0.98, (l, allow) => {
    const at = sampler(l.pts),
      age = l.dead ? 1 : mix(0.8, 0.15, l.u),
      lq = l.lq;
    const cells = allow / 2,
      nu = allow > 700 ? 6 : allow > 220 ? 4 : 2,
      nv = clamp(Math.round(cells / nu), 3, nu === 2 ? 12 : 40);
    P.node(l.fan.id, 'leaf', at.n(4), { up: UP.slice(), w: [l.W, l.W, l.W, l.W * 0.8, 0] });
    const col = l.dead ? DEAD : P.leafCol(LEAF, age * 0.8, 0.1);
    blade(P, {
      path: at,
      W: l.W * (nv < 6 ? 1.15 : 1),
      prof: strap,
      res: [nu, nv],
      mode: 0,
      col,
      tipc: l.dead ? DEAD : [col[0] * 1.15, col[1] * 1.1, col[2]],
      age,
      dmg: l.dead ? 0.98 : l.u < 0.4 ? P.dmg(1, lq) : 0,
      tr: 0.38,
      sw: 0.01,
      dsw: 0.3,
      fl: 0.3,
      roll: lq.range(-0.2, 0.2),
      twist: lq.range(-0.9, 0.9) * P.serr,
      floor: P.flat ? P.g0 + 0.008 : undefined,
      sh: {
        fold: 0.3,
        fold4: (t) => mix(0.4, 0.12, ss(0, 0.5, t)),
        cup: (t) => mix(0.6, 0.05, ss(0, 0.7, t)),
        strain: 0.004,
        waves: 2.5,
      },
    });
  });
  P.finish(7, 0.06 * K);
}

const canP = shape(0.7, 0.95, 0.12),
  canLeaf = (t) => (t < 0.07 ? 0.1 : 0.1 + 0.9 * canP((t - 0.07) / 0.93));
function canna(B, S) {
  const P = start(B, S, 'canna', 0.4),
    { h, r, K, q } = P,
    R = P.rng(2);
  const LEAF = [0.04, 0.08, 0.03],
    ST = [0.075, 0.085, 0.045],
    size = clamp(h / P.mid, 0.6, 1.5);
  const nC = clamp(Math.round(2.6 + 2.8 * size * (0.5 + P.age) + R() * 0.7), 4, 7),
    sl0 = Math.min(0.18 * P.Kb, 0.18 * h),
    ph = R() * TAU,
    canes = [],
    leaves = [],
    blooms = [];
  const nFl = clamp(Math.round(0.6 + 1.7 * P.bloomN * (0.6 + 0.5 * size)), 2, Math.min(3, nC));
  const order = R() < 0.5 ? [1, 0.86, 0.74] : [1, 0.77, 0.89];
  let caz = ph;
  for (let i = 0; i < nC; i++) {
    const cq = P.rng(30 + i),
      flowering = i < nFl;
    caz += i ? GOLD * cq.range(0.55, 1.3) : 0;
    const az = caz,
      hd = azv(az);
    const H =
        h *
        (i === 0
          ? 1
          : flowering
            ? order[i] + cq.range(-0.04, 0.04)
            : mix(0.72, 0.25, (i - nFl + cq()) / Math.max(1, nC - nFl))),
      foot = r * (flowering ? 0.22 : 0.3) * Math.sqrt(i / nC);
    const a = sunk(P, P.p[0] + hd[0] * foot, P.p[2] + hd[2] * foot),
      sp =
        (i ? r * (flowering ? cq.range(0.38, 0.5) : cq.range(0.25, 0.4) * (0.5 + (0.8 * H) / h)) : r * 0.1) *
        (0.7 + 0.5 * P.wild),
      sl = sl0 * (0.75 + (0.2 * H) / h);
    const Hs = flowering ? H - sl - 0.03 * P.Kb : H,
      b = [a[0] + hd[0] * sp + (P.lean[0] * Hs) / h, P.p[1] + Hs, a[2] + hd[2] * sp + (P.lean[2] * Hs) / h];
    const side0 = scale(cross(hd, UP), cq.range(-0.25, 0.25));
    const pts = arcTo(
        P,
        a,
        b,
        norm(add(add(UP, scale(hd, 0.3)), side0)),
        norm(add(add(UP, scale(hd, i ? 0.2 : 0.05)), scale(side0, -0.6))),
        cq,
        0.05 * P.serr,
        0.4,
        0.4,
        8,
      ),
      at = sampler(pts);
    const c = {
      at,
      cq,
      Hs,
      s1: P.sway(Hs) * 0.8,
      r0: 0.016 * K * (0.6 + (0.5 * H) / h),
      flowering,
      id: P.node(P.root, 'stem', at.n(5), { r: [0.016 * K, 0.007 * K] }),
    };
    canes.push(c);
    const nL = flowering ? 6 : H < 0.4 * h ? 3 : 3 + cq.int(0, 1);
    let laz = az + cq.range(-1, 1) + 0.4;
    for (let j = 0; j < nL; j++) {
      const lq = P.rng(1500 + i * 20 + j),
        u = j / (nL - 1),
        s = flowering ? mix(0.22, 0.86, u ** 0.9) : mix(0.35, 1, u);
      laz += GOLD * (j ? 1 : 0) + lq.range(-0.3, 0.3);
      let dir = azv(laz);
      if (i && dot(dir, hd) < -0.3) dir = horiz(add(dir, scale(hd, 1.1)));
      dir = horiz(add(dir, scale(P.Lh, 0.35)));
      const young = u > 0.95,
        age = mix(0.85, 0.1, u);
      const L =
        clamp(Math.min(r * 1.2, h * 0.38), 0.08, 0.6) *
        (0.8 + (0.25 * H) / h) *
        mix(1, flowering ? 0.66 : 0.72, u ** 1.5) *
        lq.range(0.9, 1.1) *
        (0.95 + 0.1 * P.leafK);
      const el0 = mix(0.75, flowering ? 1.18 : 1.25, u) + 0.2 * (P.I - 0.5) + lq.range(-0.1, 0.1);
      let turn = mix(1.5, flowering ? 0.75 : 0.6, u) * lq.range(0.8, 1.25) * (1 + 0.5 * P.stress);
      let dead = false;
      let tired = false;
      const dq = lq();
      if (
        j === 0 &&
        i % 2 === (P.seed & 1) &&
        (P.nt || 0) < (P.stress > 0.5 ? 2 : 1) &&
        dq < (0.2 + 0.5 * P.wild + 0.6 * P.stress + 0.2 * (1 - P.I)) * clamp(1.3 - P.care * 1.4)
      ) {
        P.nt = (P.nt || 0) + 1;
        if (flowering && lq() < 0.3 + P.stress) dead = true;
        else tired = true;
      }
      const p0 = at(s),
        kink = !dead && u < 0.5 && lq() < 0.3 * P.wild,
        side = lq.range(-0.15, 0.15);
      const mk = (d, sc) => {
        if (dead) return arch(p0, d, L * 0.75 * sc, 0.35, 1.85, 10, side, 0.45);
        let e0 = el0 + (1 - sc) * 0.7;
        const pts = arch(
          p0,
          d,
          L * sc,
          e0 + 0.25,
          ((kink || tired ? turn + 0.8 : turn) + 0.25) * sc,
          12,
          side,
          kink ? 0.7 : 1.0,
        );
        return pts;
      };
      dir = clearer(P, dir, mk, 0.05 * K * 1.5);
      const lp = P.keepAbove(P.route(dir, mk, 0.06 * K), 0.03);
      occupy(P, lp, L * 0.16);
      leaves.push({
        c,
        pts: lp,
        s,
        u,
        age: tired ? 0.85 : age,
        dead,
        tired,
        young,
        W: L * (young ? 0.15 : 0.22) * P.leafK * (dead ? 0.45 : 1),
        lq,
        w: dead ? 0.6 : 1 + 0.3 * u,
      });
    }
    if (flowering) {
      const top = at(1),
        ax = at.dir(1),
        tip = P.squeeze([top, madd(madd(top, ax, sl), hd, sl * (i ? 0.3 : 0.15))], 0.05)[1],
        sp_ = sampler(wander(top, tip, madd(top, ax, sl / 3), madd(tip, ax, -sl / 3), cq, sl * 0.05, 5));
      c.spike = sp_;
      const nb = P.cap < 1500 ? 2 : clamp(Math.round((i ? 2.8 : 4) + 2 * P.bloomN + cq() * 0.8), 3, 7),
        saz = az + cq.range(-0.8, 0.8);
      for (let j = 0; j < nb; j++) {
        const bq = P.rng(2500 + i * 20 + j),
          v = 0.3 + ((j + 0.2 + bq.range(-0.1, 0.2)) / nb) * 0.52;
        blooms.push({ c, v, bq, az: saz + j * GOLD + bq.range(-0.3, 0.3), w: 1.2 - 0.3 * v });
      }
    }
  }
  for (const c of canes) {
    P.bind(c.id);
    P.organ();
    P.stem(c.at.n(resN(P, 3, 8)), c.r0, c.r0 * 0.5, 0, c.s1, [0.09, 0.075, 0.05], ST, q > 0.6 ? 7 : q > 0.3 ? 5 : 4, {
      cap: !c.flowering,
    });
  }
  const sc0 = 1.15 * P.Kb;
  for (const c of canes)
    if (c.spike) {
      c.bid = P.node(c.id, 'bloom', c.spike.n(3), { r: [0.007, 0.06 * K] });
      P.organ();
      P.stem(c.spike.n(resN(P, 2, 5)), c.r0 * 0.5, 0.003 * K, c.s1, c.s1 + 0.1, ST, [0.1, 0.06, 0.04], q > 0.5 ? 5 : 3);
      const bt = q > 0.7 ? 2 : q > 0.35 ? 1 : 0;
      for (let j = 0; j < 2; j++) {
        const v = 0.8 + j * 0.1,
          d = norm(add(c.spike.dir(v), scale(azv(j * 2.4), 0.35)));
        P.stamp(
          bud(bt, 0.036, 0.0045, [0.12, 0.07, 0.04], CA_A, 'ca'),
          frame(c.spike(Math.min(1, v)), d, UP, 0, sc0 * (1 - j * 0.15)),
          c.s1 + 0.1 * v,
          P.tint,
          0.2,
        );
      }
    }
  spend(P, blooms, P.left * 0.42, (b, allow) => {
    P.bind(b.c.bid);
    P.organ();
    const p0 = b.c.spike(b.v),
      face = lift(azv(b.az), mix(0.55, 1.1, clamp((b.v - 0.3) * 2)) + b.bq.range(-0.12, 0.12)),
      sc = sc0 * mix(1.08, 0.82, (b.v - 0.3) * 2) * b.bq.range(0.92, 1.05),
      s = b.c.s1 + 0.1 * b.v;
    const A = bloom('ca', b.bq.int(0, 2), allow, P.D()),
      e = madd(p0, face, (A.ovary ? 0.025 : 0.015) * sc);
    if (A.ovary) P.stem([p0, e], 0.003 * K, 0.003 * K, s, s, ST, ST, 3);
    const f = frame(e, face, UP, b.bq.range(-0.4, 0.4), sc);
    P.stamp(A, f, s, P.btint(b.bq), 0.3, 0.04);
    P.site(xp(f, A.anc), norm(add(face, [0, 0.25, 0])), 0.04 * sc, s, 0);
  });
  spend(P, leaves, P.left * 0.98, (l, allow) => {
    const at = sampler(l.pts),
      lq = l.lq,
      cells = allow / 2;
    let nu = clamp(Math.round(Math.sqrt(cells * 0.4) / 2) * 2, 2, 12),
      nv = clamp(Math.round(cells / nu), 3, 48);
    const T = at.dir(0.5),
      upv = norm(cross(T, perp(cross(UP, T), T)));
    P.node(l.c.id, 'leaf', at.n(5), {
      up: upv[1] < 0 ? scale(upv, -1) : upv,
      w: [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => canLeaf(t) * l.W),
    });
    const col = l.dead ? DEAD : l.tired ? mulc([0.07, 0.08, 0.028], lq.range(0.9, 1.1)) : P.leafCol(LEAF, l.age, 0.1),
      sw = l.c.s1 * l.s,
      dm = l.dead ? 0.98 : l.tired ? lq.range(0.35, 0.5) : l.u < 0.5 ? P.dmg(1 - l.u, lq) : 0;
    const edge = l.tired ? col : [col[0] * 1.7, col[1] * 0.8, col[2] * 1.2],
      nseed = lq() * 50,
      unfurl = l.young ? 1.6 : 0;
    blade(P, {
      path: at,
      W: l.W,
      prof: canLeaf,
      res: [nu, nv],
      mode: 2,
      col,
      age: l.dead ? 1 : l.age,
      dmg: dm,
      tr: l.young ? 0.8 : 0.68,
      sw,
      dsw: 0.3,
      fl: 0.5,
      roll: lq.range(-0.25, 0.25),
      twist: lq.range(-0.8, 0.8) * P.serr,
      floor: P.flat ? P.g0 + 0.01 : undefined,
      paint: l.dead
        ? (t, u, c) => setc(c, DEAD, 0.85 + 0.3 * noise(t * 8, u * 2, nseed | 0))
        : (t, u, c) => {
            const a = Math.abs(u),
              k = 0.9 + 0.12 * t + 0.1 * (noise(t * 5 + nseed, u, 3) - 0.5);
            mixc(c, col, edge, ss(0.6, 1, a) * 0.6 * (1 - t * 0.5), k);
          },
      sh: {
        relief: nu >= 6 ? (t, a, sd) => 0.16 * (noise(t * 3 + nseed, sd * 3 + a * 0.8, 21) - 0.5) * 2 * a : null,
        fold: l.young ? 0.8 : 0.3,
        fold4: (t) => mix(l.young ? 0.7 : 0.45, 0.08, ss(0, 0.6, t)),
        cup: l.dead ? (t) => 0.5 + 0.9 * noise(t * 4, 1, nseed | 0) : (t) => mix(0.5 + unfurl, -0.45, ss(0.1, 0.75, t)),
        asym: lq.range(-0.12, 0.12),
        strain: l.dead ? 0.08 : 0.03,
        waves: 2.5 + lq(),
        s0: 0.1,
        amax: l.W * 0.3,
        oct: 0.6,
        quilt: 0.025,
        slant: -1.5,
      },
    });
  });
  P.finish(7, 0.06 * K);
}
const orLeaf = (t) => mix(0.35, 1, ss(0, 0.4, t)) * (t > 0.7 ? Math.sqrt(Math.max(0, 1 - ((t - 0.7) / 0.3) ** 2)) : 1);
function surface(P) {
  const H = P.S.host,
    p = P.p;
  let n = ok3(P.S.n) && len(P.S.n) > 0.1 ? norm(P.S.n) : UP;
  const pts = H && Array.isArray(H.pts) ? H.pts.filter(ok3) : [],
    rad = typeof H?.r === 'number' ? pts.map(() => H.r) : Array.isArray(H?.r) ? H.r : [];
  const wall = H.kind === 'wall' || pts.length < 2 || !(Math.max(0, ...rad.filter(Number.isFinite)) > 0.005);
  if (wall) {
    if (Math.abs(n[1]) > 0.7 && H.kind === 'wall') {
      const f = P.env.solid || P.rawFree.bind(P),
        at = (x, z) => f(p[0] + x, p[1] + 0.1, p[2] + z),
        g = [at(0.05, 0) - at(-0.05, 0), 0, at(0, 0.05) - at(0, -0.05)];
      const ax = pts.length >= 2 ? sub(pts[pts.length - 1], pts[0]) : [1, 0, 0];
      n = len(g) > 1e-4 ? norm(g) : horiz(cross(len(ax) > 1e-4 && Math.abs(norm(ax)[1]) < 0.9 ? ax : [1, 0, 0], UP));
    }
    return {
      n,
      wall: true,
      R: 1,
      axis: Math.abs(n[1]) < 0.9 ? norm(cross(UP, n)) : [1, 0, 0],
      d: (q) => dot(sub(q, p), n),
      nn: () => n,
      snap: (q, o = 0) => madd(q, n, o - dot(sub(q, p), n)),
    };
  }
  const R = pts.map((_, i) => (Number.isFinite(rad[i]) ? Math.max(0.01, rad[i]) : rad.find(Number.isFinite) || 0.1));
  const near = (q) => {
    let best = 1e9,
      o = null;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        e = sub(pts[i], a),
        l2 = dot(e, e) || 1e-9,
        t = clamp(dot(sub(q, a), e) / l2),
        c = madd(a, e, t),
        dd = dist(q, c);
      if (dd < best) {
        best = dd;
        o = { c, r: mix(R[i - 1], R[i], t), ax: norm(e), dd };
      }
    }
    return o;
  };
  const o0 = near(p);
  if (o0.dd > 0.01) n = norm(sub(p, o0.c));
  const off = clamp(o0.dd - o0.r, -0.03, 0.03);
  const nn = (q) => {
    const o = near(q);
    return o.dd < 1e-5 ? n : norm(sub(q, o.c));
  };
  return {
    n,
    wall: false,
    R: o0.r,
    axis: len(o0.ax) > 0.5 ? o0.ax : UP,
    d: (q) => {
      const o = near(q);
      return o.dd - o.r - off;
    },
    nn,
    snap: (q, k = 0) => {
      const o = near(q),
        d = o.dd < 1e-5 ? n : norm(sub(q, o.c));
      return madd(o.c, d, o.r + off + k);
    },
  };
}

function orchid(B, S) {
  const P = start(B, S, 'orchid', 0.3),
    { h, r, K, q } = P,
    R = P.rng(2),
    epi = !!S.host;
  const host = epi ? surface(P) : null,
    n = epi ? norm(host.n) : UP,
    LEAF = [0.045, 0.075, 0.022];
  const G = epi ? norm(add(scale(n, n[1] < -0.3 ? 0.9 : 0.55), scale(UP, 0.6))) : UP;
  const pr = madd(P.p, n, 0.15);
  if (epi) {
    const f = P.rawFree(...pr);
    P.slack = f < 0.1 ? 0.1 - f : 0;
    P.tight = false;
    for (const d of [G, ...[0, 1, 2, 3].map((i) => norm(add(add(azv(i * 1.57), [0, 0.5, 0]), n)))]) {
      const t = madd(P.p, d, h);
      if (P.fp(t) < 0.05 && host.d(t) > 0.3) P.tight = true;
    }
  }
  const hd0 = (() => {
    let v = epi ? [n[0], 0, n[2]] : azv(R() * TAU);
    if (len(v) < 0.35) {
      const s = epi ? horiz(cross(host.axis, UP)) : azv(R() * TAU);
      v = R() < 0.5 ? s : scale(s, -1);
      if (epi && dot(s, P.Lh) < -0.2) v = scale(s, -1);
      else if (epi && dot(s, P.Lh) > 0.2) v = s;
    }
    return horiz(add(v, scale(P.Lh, 0.5)));
  })();
  const guard = (pts, c = 0.01) => {
    if (!epi) return P.keepAbove(P.squeeze(pts, 0.02), 0.02);
    const o = [pts[0]];
    let push = [0, 0, 0];
    for (let i = 1; i < pts.length; i++) {
      let t = add(pts[i], push);
      const d = host.d(t) - c;
      if (d < 0) {
        const g = host.nn(t);
        t = madd(t, g, -d);
        push = madd(push, g, -d);
      }
      if (P.tight) {
        const f = P.fp(t) - 0.03;
        if (f < 0 && host.d(t) > 0.08) {
          const g = P.grad(t);
          t = madd(t, g, -f);
          push = madd(push, g, -f);
        }
      }
      const gy = P.ground(t[0], t[2]) + 0.01;
      if (t[1] < gy) t = [t[0], gy, t[2]];
      o.push(t);
    }
    return o;
  };
  const seat = (d) => (epi ? host.snap(add(P.p, d), -0.004) : sunk(P, P.p[0] + d[0], P.p[2] + d[2], 0.02));
  B.nodes[0].pts = [P.p.slice(), madd(P.p, G, 0.03 * K), madd(P.p, G, 0.06 * K)];
  const U = perp(epi ? host.axis : azv(R() * TAU), n),
    V = cross(n, U),
    size = clamp(h / P.mid, 0.6, 1.4);
  const nG = clamp(Math.round(3 + 4 * P.age * size + R()), 3, 8),
    growths = [];
  for (let i = 0; i < nG; i++) {
    const gq = P.rng(40 + i),
      u = i / Math.max(1, nG - 1);
    const spread = add(scale(U, (u - 0.5) * 0.1 * K * size), scale(V, gq.range(-0.04, 0.04) * K));
    const base = seat(spread),
      out = len(spread) > 1e-3 ? norm(spread) : V,
      d = norm(add(add(G, scale(out, mix(1.1, 0.6, u))), scale(gq.onSphere(), 0.25)));
    const L = 0.13 * K * gq.range(0.8, 1.15) * (1 - 0.2 * P.stress),
      dd = epi && dot(d, n) < 0.25 ? norm(madd(d, n, 0.3 - dot(d, n))) : d;
    growths.push({ gq, u, i, base, d: dd, L, bare: u < 0.3 && gq() < 0.8 - 0.6 * P.care, top: madd(base, dd, L) });
  }
  const LEAVES = [];
  const ROOT = [0.13, 0.13, 0.11],
    TIP = [0.1, 0.14, 0.05];
  if (epi) {
    const nR = Math.round(mix(8, 22, q) * (0.7 + 0.5 * P.age) * mix(1.15, 0.7, P.care)),
      seg = q > 0.8 ? 4 : 3;
    P.bind(P.root);
    for (let i = 0; i < nR; i++) {
      const rq = P.rng(200 + i);
      P.organ();
      const a0 = i * GOLD + rq(),
        g = growths[i % nG];
      let d = perp(add(scale(U, Math.cos(a0)), scale(V, Math.sin(a0))), n);
      const steep = Math.abs(n[1]) < 0.6;
      if (steep) d = perp(add(scale(d, 0.7), [0, -0.8, 0]), n);
      let p = g.base;
      const hang = rq() < 0.3 + 0.4 * P.wild && !host.wall,
        L = rq.range(0.12, 0.3) * K * (hang ? 1.3 : 1),
        steps = Math.round(mix(5, 11, q)),
        rr = 0.0032 * K * rq.range(0.8, 1.2),
        pts = [add(p, scale(n, 0.01))];
      let freeF = false,
        rel = rq.range(0.3, 0.8);
      const wob = rq() * 20;
      for (let k = 1; k <= steps; k++) {
        const t = k / steps,
          nn = host.nn(p);
        if (hang && t > rel && !freeF) {
          freeF = true;
          d = norm(add(d, scale(nn, 0.5)));
        }
        if (!freeF) {
          d = rotateAxis(d, nn, ((noise(t * 3 + wob, i, 4) - 0.5) * 7) / steps);
          d = norm(madd(perp(d, nn), perp(UP, nn), host.wall || Math.abs(nn[1]) < 0.5 ? -0.15 : 0));
          p = host.snap(madd(p, d, L / steps), rr * 0.6);
        } else {
          d = norm(
            add(
              madd(d, [0, -1, 0], 0.22),
              scale([noise(t * 4 + wob, 1, 6) - 0.5, 0, noise(t * 4 + wob, 5, 6) - 0.5], 0.7),
            ),
          );
          p = madd(p, d, L / steps);
          if (host.d(p) < rr) p = host.snap(p, rr);
          if (P.fp(p) < 0 && host.d(p) > 0.05) break;
          if (p[1] < P.ground(p[0], p[2]) + 0.01) break;
        }
        pts.push(p);
      }
      if (pts.length < 2) continue;
      const k0 = rq.range(0.7, 1.05),
        green = rq() < 0.6;
      P.stem(pts, rr, rr * 0.8, 0, freeF ? 0.15 : 0, mulc(ROOT, k0 * 0.7), green ? TIP : mulc(ROOT, k0), seg, {
        ct: (t) => (green ? ss(0.75, 0.95, t) : t),
      });
    }
  }
  for (const g of growths) {
    const gq = g.gq,
      bendv = scale(G, g.L * 0.3);
    g.pts = bez(g.base, madd(g.base, g.d, g.L * 0.4), sub(g.top, scale(bendv, 0.6)), g.top, 4);
    g.id = P.node(P.root, 'stem', [g.base, g.pts[2], g.top], { r: [0.012 * K, 0.008 * K] });
    g.d1 = norm(sub(g.pts[4], g.pts[3]));
    g.at = sampler(g.pts);
    P.organ();
    const old = 1 - g.u,
      col = mix3([0.075, 0.105, 0.03], [0.11, 0.1, 0.04], old * 0.8),
      W = 0.016 * K * gq.range(0.85, 1.15) * (g.bare ? 0.8 : 1);
    const seg = q > 0.7 ? 8 : q > 0.35 ? 5 : 4,
      ns = q > 0.7 ? 8 : q > 0.35 ? 4 : 3;
    P.stem(g.at.n(ns), 0, 0, 0, 0.04, mix3(col, [0.13, 0.115, 0.085], 0.6), col, seg, {
      rf: (t) => W * (0.35 + 0.65 * Math.sin(PI * clamp(0.08 + t * 0.9)) ** 1.2),
      ct: (t) => ss(0.1, 0.6, t),
      cap: g.bare,
    });
    if (g.bare) continue;
    const nl = gq() < 0.7 ? 2 : 1,
      la = gq() * TAU;
    for (let j = 0; j < nl; j++) {
      const lq = P.rng(400 + g.i * 4 + j),
        sd = rotateAxis(anyPerp(g.d1), g.d1, la + j * PI),
        d0 = norm(madd(g.d1, sd, nl > 1 ? 0.35 : 0.1));
      LEAVES.push({
        g,
        lq,
        d0,
        sd,
        w: 1,
        L: clamp(r * 0.95, 0.1, 0.4) * lq.range(0.8, 1.1) * (0.95 + 0.1 * P.leafK) * (1 - 0.15 * P.stress),
      });
    }
  }
  const live = growths.filter((g) => !g.bare).reverse(),
    nI = h < 0.36 || P.bloomN < 0.55 ? 1 : live.length > 3 && R() < 0.5 + 0.4 * P.age ? 2 : 1,
    blooms = [];
  const sc0 = clamp(1.0 * P.Kb * (r / h / 0.5) ** 0.3, 0.4, 1.8);
  for (let i = 0; i < nI; i++) {
    const g = live[i % live.length] || growths[nG - 1],
      iq = P.rng(600 + i),
      hd = i
        ? norm(
            add(
              rotateAxis(hd0, UP, (iq() < 0.5 ? 1 : -1) * iq.range(1.2, 2.2)),
              epi && Math.abs(n[1]) < 0.5 ? scale(hd0, 1.5) : [0, 0, 0],
            ),
          )
        : hd0;
    const reach = r * 0.95 * (i ? 0.75 : 1),
      rise = Math.max(0.1, h - Math.max(0, g.top[1] - P.p[1]) - 0.05 * sc0) * (i ? iq.range(0.55, 0.75) : 1),
      a = g.top;
    const droop = (epi ? 0.45 : 0.25) * (0.7 + 0.6 * P.wild + P.stress);
    const up0 = norm(add(mix3(G, UP, 0.5), scale(g.d1, 0.3)));
    const c1 = madd(madd(a, up0, rise * 0.9), hd, reach * 0.1),
      apex = add(madd(a, hd, reach * 0.6), [0, rise * (epi && n[1] < 0.5 ? 1.0 : 1.25), 0]);
    const end = add(add(madd([P.p[0], a[1], P.p[2]], hd, reach * 1.05), scale(P.off, 0.5)), [
      0,
      rise * (1 - droop * 1.3),
      0,
    ]);
    let pts = wander(a, end, c1, apex, iq, 0.012 * K, 12);
    pts = guard(pts, 0.05 * sc0);
    const at = sampler(pts),
      id = P.node(g.id, 'stem', at.n(6), { r: [0.004 * K, 0.0025 * K] });
    P.organ();
    const s1 = 0.45;
    P.stem(
      at.n(Math.round(mix(8, 14, q))),
      0.0042 * K,
      0.0026 * K,
      0.04,
      s1,
      [0.07, 0.08, 0.035],
      [0.1, 0.08, 0.05],
      q > 0.6 ? 5 : 3,
    );
    const nb = i
        ? 3 + (P.bloomN > 1 ? 1 : 0)
        : clamp(Math.round((nI === 1 ? 5.5 : 4.5) * clamp(P.bloomN + 0.15, 0.85, 1.2)), nI === 1 ? 5 : 4, 7),
      t0 = nI === 1 ? 0.3 : 0.4,
      face0 = rotateAxis(hd, UP, (iq() < 0.5 ? 1 : -1) * iq.range(0.6, 1.1) * (epi && Math.abs(n[1]) < 0.5 ? 0.5 : 1));
    for (let j = 0; j < nb; j++) {
      const bq = P.rng(800 + i * 20 + j),
        v = (j + 0.3) / nb,
        t = mix(t0, 0.96, clamp(v + bq.range(-0.04, 0.04)));
      blooms.push({ at, t, v, j, bq, id, face0, w: 1.2 - 0.4 * v, sw: mix(0.04, s1, t) });
    }
  }
  spend(P, blooms, P.left * 0.62, (b, allow) => {
    const bq = b.bq,
      a = b.at(b.t),
      T = b.at.dir(b.t),
      F0 = norm(add(perp(b.face0, T), scale(b.face0, 0.5))),
      side = norm(cross(T, F0)),
      sg = b.j % 2 ? 1 : -1;
    const sc = sc0 * mix(1.08, 0.82, b.v) * bq.range(0.95, 1.05);
    let outd = norm(add(scale(side, sg * 0.8), scale(F0, 0.9)));
    if (epi && dot(outd, n) < -0.2) outd = norm(madd(outd, n, 0.8));
    let e = madd(madd(a, outd, 0.04 * sc), T, 0.015 * sc);
    e = guard([a, e], 0.03)[1];
    const face = norm(
      add(
        add(add(scale(b.face0, 1.0), scale(side, sg * 0.45)), [0, 0.3 + 0.2 * (P.I - 0.5) - 0.25 * P.stress, 0]),
        scale(bq.onSphere(), 0.18 * P.serr),
      ),
    );
    const isBud = b.v > 0.85 && (P.age < 0.6 || bq() < 0.5) && blooms.length > 5;
    if (isBud) {
      P.bind(b.id);
      P.organ();
      e = mix3(a, e, 0.5);
      P.stem([a, e], 0.0022 * K, 0.002 * K, b.sw, b.sw, [0.1, 0.08, 0.05], [0.12, 0.08, 0.07], 3);
      const d = norm(add(add(T, scale(outd, 0.6)), [0, -0.3, 0]));
      P.stamp(
        bud(allow > 300 ? 3 : allow > 80 ? 1 : 0, 0.05, 0.012, [0.14, 0.12, 0.07], OR_A, 'or'),
        frame(e, d, UP, 0, sc),
        b.sw,
        P.tint,
        0.2,
      );
      return;
    }
    P.node(b.id, 'bloom', [a, e, madd(e, face, 0.03 * sc)], { r: [0.002, 0.045 * sc] });
    P.organ();
    const pts =
      allow > 100 ? bez(a, madd(madd(a, T, 0.02 * sc), outd, 0.015 * sc), madd(e, face, -0.025 * sc), e, 4) : [a, e];
    P.stem(pts, 0.0026 * K, 0.003 * K, b.sw, b.sw + 0.05, [0.1, 0.08, 0.05], [0.2, 0.12, 0.12], 3);
    const A = bloom('or', bq.int(0, 2), allow - 6 * (pts.length - 1), P.D()),
      f = frame(e, face, UP, bq.range(-0.3, 0.3) * P.serr, sc);
    P.stamp(A, f, b.sw + 0.05, P.btint(bq), 0.35, 0.04);
    P.site(xp(f, A.anc), norm(add(face, [0, 0.3, 0])), 0.035 * sc, b.sw + 0.05, 0);
  });
  spend(P, LEAVES, P.left * 0.97, (l, allow) => {
    const lq = l.lq,
      g = l.g;
    let d = l.d0,
      p = g.top;
    const pts = [p],
      nseg = 10,
      curl = (0.1 + 0.12 * (1 - g.u)) * lq.range(0.7, 1.4) * (1 + P.stress);
    const hz = horiz(add(d, l.sd));
    for (let i = 0; i < nseg; i++) {
      d = norm(add(madd(d, hz, 0.06), [0, -curl * (0.5 + i / nseg), 0]));
      if (epi && dot(d, n) < 0 && host.d(p) < 0.05) d = norm(madd(d, n, 0.2));
      p = madd(p, d, l.L / nseg);
      pts.push(p);
    }
    const at = sampler(guard(pts, 0.012)),
      W = l.L * 0.13,
      cells = allow / 2,
      nu = clamp(Math.round(Math.sqrt(cells * 0.3) / 2) * 2, 2, 8),
      nv = clamp(Math.round(cells / nu), 4, 40);
    const roll = lq.range(-0.5, 0.5),
      tw = lq.range(-1, 1) * P.serr,
      upv = epi ? norm(add(UP, n)) : UP;
    P.node(g.id, 'leaf', at.n(4), { up: upv, w: [0, 0.25, 0.5, 0.75, 1].map((t) => orLeaf(t) * W) });
    const age = mix(0.8, 0.2, g.u),
      col = P.leafCol(LEAF, age, 0.1);
    blade(P, {
      path: at,
      up: upv,
      W: W * (nu === 2 ? 1.15 : 1),
      prof: orLeaf,
      res: [nu, nv],
      mode: 0,
      col,
      age,
      tipc: [col[0] * 1.3, col[1] * 1.15, col[2] * 0.9],
      dmg: P.dmg(age + 0.2, lq),
      tr: 0.35,
      sw: 0.04,
      dsw: 0.2,
      fl: 0.25,
      roll,
      twist: tw,
      floor: epi || !P.flat ? undefined : P.g0 + 0.01,
      sh: {
        fold: 0.4,
        fold4: 0.1,
        cup: (t) => mix(1.0, 0.15, ss(0, 0.6, t)),
        relief: (t, a) => -0.08 * (1 - ss(0, 0.3, a)),
        strain: 0.006,
        waves: 1.5,
      },
    });
  });
  P.finish(8, 0.05 * K);
}
const sp = (kind, stiff, build) => ({ kind, stiff, build });
export const CATALOG = {
  lantana: sp('tree', 0.5, lantana),
  clivia: sp('grass', 0.7, clivia),
  canna: sp('broad', 0.55, canna),
  impatiens: sp('broad', 0.5, impatiens),
  orchid: sp('broad', 0.6, orchid),
};
