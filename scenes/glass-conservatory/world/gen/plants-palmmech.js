import {
  X,
  Mesh,
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  mix3,
  rotateAxis,
  anyPerp,
  makeRng,
  UP,
  TAU,
  GOLD,
  clamp,
  mix,
  ss,
  dist,
  noise,
  hash,
  spline,
} from './plants-flora.js';
import { costOf, SPECIES } from './plants-cat.js';

const HALF = Math.PI / 2;
const hyp = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const len_ = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
const norm_ = (a) => {
  const l = len_(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
function fastRng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  for (let i = 0; i < 3; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
  }
  const f = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
  f.range = (a, b) => a + (b - a) * f();
  f.int = (a, b) => a + Math.floor(f() * (b - a + 1));
  f.sign = () => (f() < 0.5 ? -1 : 1);
  return f;
}
const g3 = (r) => (r() + r() + r() - 1.5) * 1.4;
const angd = (a, b) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

const SC = {};
function scratch(n) {
  return (
    SC[n] ||
    (SC[n] = {
      W: new Float64Array(n),
      g: new Float64Array(n),
      d: new Float64Array(n),
      c: new Float64Array(n),
      cp: new Float64Array(n),
      dp: new Float64Array(n),
      s: new Float64Array(n),
    })
  );
}
function elastica(th0, n, B, k, q, tip = 0, iters = 32, init = null) {
  const { W, g, d, c, cp, dp, s } = scratch(n),
    ds = 1 / n,
    th = new Float64Array(n);
  let acc = tip;
  for (let i = n - 1; i >= 0; i--) {
    W[i] = (acc + q[i] * 0.5) * ds;
    acc += q[i];
    s[i] = B[i] * n;
    c[i] = i < n - 1 ? -s[i + 1] : 0;
  }
  let a = th0;
  for (let i = 0; i < n; i++) {
    a += k[i];
    th[i] = init ? init[i] : a;
  }
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < n; i++) {
      const t = th[i],
        prev = i ? th[i - 1] : th0,
        sn = -c[i],
        w = W[i],
        si = Math.sin(t);
      g[i] = s[i] * (t - prev - k[i]) - (sn ? sn * (th[i + 1] - t - k[i + 1]) : 0) + w * Math.cos(t);
      d[i] = (s[i] + sn) * 1.02 + w * ((si < 0 ? -si : si) + 0.12);
    }
    cp[0] = c[0] / d[0];
    dp[0] = -g[0] / d[0];
    for (let i = 1; i < n; i++) {
      const m = d[i] - c[i - 1] * cp[i - 1];
      cp[i] = c[i] / m;
      dp[i] = -(g[i] + c[i - 1] * dp[i - 1]) / m;
    }
    let x = dp[n - 1],
      mx = 0;
    for (let i = n - 1; i >= 0; i--) {
      if (i < n - 1) x = dp[i] - cp[i] * x;
      const st = x > 0.35 ? 0.35 : x < -0.35 ? -0.35 : x;
      th[i] += st;
      const ab = st < 0 ? -st : st;
      if (ab > mx) mx = ab;
    }
    if (mx < 1.5e-3) break;
  }
  return th;
}

const NE = 19,
  NG = 12,
  NS = 12,
  LG0 = Math.log(0.2),
  LG1 = Math.log(80);
let TABLE = null;
function buildTable() {
  const T = new Float32Array(NE * NG * (NS + 1)),
    B = new Float64Array(NS),
    k = new Float64Array(NS),
    q = new Float64Array(NS);
  for (let i = 0; i < NS; i++) {
    const u = (i + 0.5) / NS;
    B[i] = 0.1 + 2.6 * Math.pow(1 - u, 2.6);
  }
  for (let e = 0; e < NE; e++) {
    const th0 = clamp(-HALF + (Math.PI * e) / (NE - 1), -1.569, 1.56);
    let prev = null;
    for (let j = 0; j < NG; j++) {
      const G = Math.exp(mix(LG0, LG1, j / (NG - 1)));
      let tot = 0;
      for (let i = 0; i < NS; i++) {
        const u = (i + 0.5) / NS;
        q[i] = 0.5 + Math.sin(Math.PI * u);
        tot += q[i];
      }
      for (let i = 0; i < NS; i++) q[i] *= G / tot;
      const th = elastica(th0, NS, B, k, q, 0, 60, prev);
      prev = th;
      const o = (e * NG + j) * (NS + 1),
        raw = -HALF + (Math.PI * e) / (NE - 1);
      T[o] = 0;
      for (let i = 0; i < NS; i++) T[o + i + 1] = Math.min(0, Math.max(-HALF - raw, th[i] - th0));
    }
  }
  return T;
}
function droop(th0, G, fr, m, out) {
  if (!TABLE) TABLE = buildTable();
  let fe = ((clamp(th0, -HALF, HALF) + HALF) / Math.PI) * (NE - 1),
    fg = ((Math.log(clamp(G, 0.2, 80)) - LG0) / (LG1 - LG0)) * (NG - 1);
  const e = Math.min(NE - 2, fe | 0),
    j = Math.min(NG - 2, fg | 0);
  fe -= e;
  fg -= j;
  const o = (e * NG + j) * (NS + 1),
    o2 = o + NG * (NS + 1),
    sc = G < 0.2 ? G / 0.2 : 1,
    T = TABLE;
  for (let i = 0; i <= m; i++) {
    const f = fr[i] * NS,
      a = f >= NS ? NS - 1 : f | 0,
      u = f - a,
      p = o + a,
      r = o2 + a;
    const A0 = T[p] + (T[p + 1] - T[p]) * u,
      A1 = T[p + NS + 1] + (T[p + NS + 2] - T[p + NS + 1]) * u;
    const B0 = T[r] + (T[r + 1] - T[r]) * u,
      B1 = T[r + NS + 1] + (T[r + NS + 2] - T[r + NS + 1]) * u;
    const A = A0 + (A1 - A0) * fg,
      Bv = B0 + (B1 - B0) * fg;
    out[i] = (A + (Bv - A) * fe) * sc;
  }
  return out;
}

function rachis(p0, az, el, L, o) {
  const n = o.n || 20,
    ds = L / n,
    B = new Float64Array(n),
    Bv = new Float64Array(n),
    k = new Float64Array(n),
    q = new Float64Array(n);
  const taper = o.taper ?? 0.2,
    aniso = o.aniso ?? 1.8,
    t0 = o.t0 ?? 0.2,
    phi = new Float64Array(n),
    tq = new Float64Array(n);
  let tot = 0;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    B[i] = taper + (1 - taper) * Math.pow(1 - u, 1.3);
    k[i] = ((o.bend || 0) / n) * (o.bendK ? o.bendK(u) : 1);
    const l = u > t0 ? Math.sin(Math.PI * clamp(((u - t0) / (1 - t0)) * 0.9 + 0.1)) : 0;
    q[i] = (1 - 0.7 * u) * 0.6 + l;
    tot += q[i];
  }
  for (let i = 0; i < n; i++) q[i] *= o.gamma / tot;
  const ecc = o.ecc || 0,
    GJ = o.GJ || 1;
  let th = null;
  const yaw = new Float64Array(n);
  const P = [],
    T = [],
    S = [],
    N = [],
    roll = new Float64Array(n + 1);
  for (let pass = 0; pass < 2; pass++) {
    let acc = (o.tip || 0) * ecc;
    for (let i = n - 1; i >= 0; i--) {
      acc += q[i] * ecc;
      tq[i] = acc;
    }
    let ph = o.roll0 || 0;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n,
        th_ = th ? th[i] : el;
      const gj = GJ * (0.15 + B[i]);
      ph +=
        ((o.twist0 || 0) / n) * (0.4 + 1.2 * u) +
        clamp((tq[i] * Math.cos(ph) * (0.5 + 0.5 * Math.cos(th_))) / gj / n, -0.25, 0.25);
      phi[i] = ph;
      const c = Math.cos(ph),
        s = Math.sin(ph);
      Bv[i] = B[i] / (c * c + (s * s) / aniso);
      yaw[i] = ((o.yaw0 || 0) / n) * (0.5 + u) + (o.wave ? (o.wave * Math.sin(u * 5 + (o.wph || 0))) / n : 0);
    }
    th = elastica(el, n, Bv, k, q, o.tip || 0, pass ? 8 : 10, th);
  }
  let a = az,
    x = p0[0],
    y = p0[1],
    z = p0[2];
  P.push([x, y, z]);
  for (let i = 0; i < n; i++) {
    const de = th[i] - (i ? th[i - 1] : el) - k[i],
      c = Math.cos(phi[i]),
      s = Math.sin(phi[i]);
    const cx = (s * c * (1 - 1 / aniso)) / (c * c + (s * s) / aniso);
    a += yaw[i] + cx * de * 0.8;
    const ce = Math.cos(th[i]);
    x += Math.cos(a) * ce * ds;
    y += Math.sin(th[i]) * ds;
    z += Math.sin(a) * ce * ds;
    P.push([x, y, z]);
    roll[i + 1] = phi[i];
  }
  roll[0] = o.roll0 || 0;
  return { P, roll, L, ds, n, az, T, S, N };
}
function turned(R, da, k, sh = 0) {
  const c = Math.cos(da),
    s = Math.sin(da),
    o = R.P[0];
  return {
    P: R.P.map((p) => {
      const x = (p[0] - o[0]) * k,
        z = (p[2] - o[2]) * k;
      const y = (p[1] - o[1]) * k;
      return [o[0] + x * c - z * s, o[1] + y + sh * Math.sqrt(x * x + z * z), o[2] + x * s + z * c];
    }),
    n: R.n,
    L: R.L * k,
    ds: R.ds * k,
    az: R.az + da,
  };
}
function frameRachis(R) {
  const { P, n, roll, az } = R;
  R.T.length = R.S.length = R.N.length = 0;
  let S0 = [Math.sin(az), 0, -Math.cos(az)];
  for (let i = 0; i <= n; i++) {
    const t = norm_(sub(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)]));
    let s = madd(S0, t, -dot(S0, t));
    s = len_(s) < 1e-4 ? anyPerp(t) : norm_(s);
    S0 = s;
    const sr = rotateAxis(s, t, roll[i]);
    R.T.push(t);
    R.S.push(sr);
    R.N.push(cross(t, sr));
  }
  return R;
}
function atIn(R, u, o) {
  const f = clamp(u) * R.n,
    i = Math.min(R.n - 1, f | 0),
    t = f - i,
    p0 = R.P[i],
    p1 = R.P[i + 1],
    t0 = R.T[i],
    t1 = R.T[i + 1],
    s0 = R.S[i],
    s1 = R.S[i + 1],
    p = o.p,
    T = o.T,
    S = o.S,
    N = o.N;
  for (let c = 0; c < 3; c++) {
    p[c] = p0[c] + (p1[c] - p0[c]) * t;
    T[c] = t0[c] + (t1[c] - t0[c]) * t;
    S[c] = s0[c] + (s1[c] - s0[c]) * t;
  }
  let l = 1 / (hyp(T[0], T[1], T[2]) || 1);
  T[0] *= l;
  T[1] *= l;
  T[2] *= l;
  const d = S[0] * T[0] + S[1] * T[1] + S[2] * T[2];
  S[0] -= T[0] * d;
  S[1] -= T[1] * d;
  S[2] -= T[2] * d;
  l = 1 / (hyp(S[0], S[1], S[2]) || 1);
  S[0] *= l;
  S[1] *= l;
  S[2] *= l;
  N[0] = T[1] * S[2] - T[2] * S[1];
  N[1] = T[2] * S[0] - T[0] * S[2];
  N[2] = T[0] * S[1] - T[1] * S[0];
  return o;
}

class Field {
  constructor(env, C) {
    this.env = env;
    this.C = C;
    this.cs = clamp(C.h * mix(0.08, 0.05, ss(4000, 30000, C.cap)), 0.05, 0.22);
    this.ics = 1 / this.cs;
    this.bodies = [];
    this.occ = new Map();
    this.ocs = clamp(C.h * 0.08, 0.05, 0.4);
    this.iocs = 1 / this.ocs;
    this.floor = env.floor || env.ground;
    const f0 = env.free(C.x, C.y + Math.min(0.5, C.h * 0.4), C.z);
    this.bias = f0 < 0.15 ? 0.15 - f0 : 0;
    this.open = this.scan();
    if (!this.open) {
      const ext = C.r * 1.7 + Math.hypot(C.off[0], C.off[1]) + C.h * 0.3 + 0.6;
      this.N = Math.min(48, Math.ceil((2 * ext) / this.cs) + 1);
      this.cs = (2 * ext) / (this.N - 1);
      this.ics = 1 / this.cs;
      this.NY = Math.min(64, Math.ceil((C.h * 1.4 + 1) / this.cs) + 1);
      this.ox = C.x - ext;
      this.oy = C.y - 0.2;
      this.oz = C.z - ext;
      this.far = this.cs * 4 + 0.3;
      this.G = new Float32Array(this.N * this.NY * this.N).fill(1e9);
    }
  }
  scan() {
    const C = this.C,
      R = C.r * 1.5 + Math.hypot(C.off[0], C.off[1]) + 0.3;
    for (const h of [0.3, 0.65, 1.05]) {
      if (this.raw(C.x, C.y + C.h * h, C.z) < R) return false;
    }
    return true;
  }
  raw(x, y, z) {
    return this.env.free(x, y, z) + this.bias;
  }
  gnd(x, z) {
    return Math.max(this.env.ground(x, z), this.floor(x, z));
  }
  cell(i, j, k) {
    const id = (i * this.NY + j) * this.N + k;
    let v = this.G[id];
    if (v === 1e9)
      v = this.G[id] = this.env.free(this.ox + i * this.cs, this.oy + j * this.cs, this.oz + k * this.cs) + this.bias;
    return v;
  }
  bound(x, y, z) {
    if (this.open) return 99;
    const c = this.ics,
      i = Math.round((x - this.ox) * c),
      j = Math.round((y - this.oy) * c),
      k = Math.round((z - this.oz) * c);
    if (i < 0 || j < 0 || k < 0 || i >= this.N || j >= this.NY || k >= this.N) return this.raw(x, y, z) - this.cs;
    return this.cell(i, j, k) - this.cs * 0.8;
  }
  d(x, y, z) {
    if (this.open) return 99;
    const c = this.ics;
    let fx = (x - this.ox) * c,
      fy = (y - this.oy) * c,
      fz = (z - this.oz) * c;
    const i = Math.floor(fx),
      j = Math.floor(fy),
      k = Math.floor(fz);
    if (i < 0 || j < 0 || k < 0 || i >= this.N - 1 || j >= this.NY - 1 || k >= this.N - 1) return this.raw(x, y, z);
    const a = this.cell(i, j, k);
    if (a > this.far) return a - this.cs * 0.7;
    fx -= i;
    fy -= j;
    fz -= k;
    const b = this.cell(i, j, k + 1),
      e = this.cell(i, j + 1, k),
      f = this.cell(i, j + 1, k + 1),
      g = this.cell(i + 1, j, k),
      h = this.cell(i + 1, j, k + 1),
      m = this.cell(i + 1, j + 1, k),
      n = this.cell(i + 1, j + 1, k + 1);
    const p = a + (b - a) * fz,
      q = e + (f - e) * fz,
      s = g + (h - g) * fz,
      t = m + (n - m) * fz,
      u = p + (q - p) * fy,
      w = s + (t - s) * fy;
    return u + (w - u) * fx;
  }
  cgrad(x, y, z) {
    const h = this.cs * 0.6;
    OUTG[0] = this.d(x + h, y, z) - this.d(x - h, y, z);
    OUTG[1] = this.d(x, y + h * 1.2, z) - this.d(x, y - h * 0.8, z);
    OUTG[2] = this.d(x, y, z + h) - this.d(x, y, z - h);
    const l = Math.sqrt(OUTG[0] * OUTG[0] + OUTG[1] * OUTG[1] + OUTG[2] * OUTG[2]);
    if (l < 1e-6) {
      OUTG[0] = 0;
      OUTG[1] = 1;
      OUTG[2] = 0;
    } else {
      OUTG[0] /= l;
      OUTG[1] /= l;
      OUTG[2] /= l;
    }
    return OUTG;
  }
  sgrad(x, y, z) {
    return this.cgrad(x, y, z).slice();
  }
  grad(x, y, z, h = 0.06) {
    const e = this.env.free;
    const g = [
      e(x + h, y, z) - e(x - h, y, z),
      e(x, y + h * 1.3, z) - e(x, y - h * 0.7, z),
      e(x, y, z + h) - e(x, y, z - h),
    ];
    return len_(g) < 1e-5 ? [0, 1, 0] : norm_(g);
  }
  addBody(x, y, z, r, owner) {
    const id = this.bodies.length / 5;
    this.bodies.push(x, y, z, r, owner);
    const c = this.ocs;
    const i0 = Math.floor((x - r) / c),
      i1 = Math.floor((x + r) / c),
      j0 = Math.floor((y - r) / c),
      j1 = Math.floor((y + r) / c),
      k0 = Math.floor((z - r) / c),
      k1 = Math.floor((z + r) / c);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++)
        for (let k = k0; k <= k1; k++) {
          const key = ((i & 511) << 18) | ((j & 511) << 9) | (k & 511);
          let l = this.occ.get(key);
          if (!l) this.occ.set(key, (l = []));
          l.push(id * 5);
        }
  }
  hit(x, y, z, pad, owner) {
    const c = this.iocs,
      key = ((Math.floor(x * c) & 511) << 18) | ((Math.floor(y * c) & 511) << 9) | (Math.floor(z * c) & 511),
      l = this.occ.get(key);
    if (!l) return 0;
    let best = 0;
    const b = this.bodies;
    for (let n = 0; n < l.length; n++) {
      const o = l[n];
      if (b[o + 4] === owner) continue;
      const dx = x - b[o],
        dy = y - b[o + 1],
        dz = z - b[o + 2],
        rr = b[o + 3] + pad,
        d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < rr * rr) {
        const d = Math.sqrt(d2) || 1e-6,
          pen = rr - d;
        if (pen > best) {
          best = pen;
          OUT[0] = dx / d;
          OUT[1] = dy / d;
          OUT[2] = dz / d;
        }
      }
    }
    return best;
  }
  addSpine(P, r, owner, from = 0, to = P.length - 1) {
    for (let i = from; i < to; i++) {
      const l = dist(P[i], P[i + 1]),
        m = Math.max(1, Math.ceil(l / (r * 1.2)));
      for (let j = 0; j < m; j++) {
        const p = mix3(P[i], P[i + 1], j / m);
        this.addBody(p[0], p[1], p[2], r, owner);
      }
    }
  }
}
const OUT = [0, 0, 0];
const OUTG = [0, 0, 0];

function settle(F, R, pad, owner, o = {}) {
  const P = R.P,
    n = R.n,
    D = [];
  for (let i = 0; i < n; i++) D.push(norm_(sub(P[i + 1], P[i])));
  let acc = [0, 0, 0],
    hits = 0;
  const floorPad = 0.04,
    skip = 0.4;
  for (let i = 0; i < n; i++) {
    let d = norm_(add(D[i], acc));
    const ds = R.ds,
      a = P[i];
    const look = madd(a, d, ds * 3),
      u = i / n,
      pd = pad * mix(0.25, 1, ss(0, 0.4, u));
    if (!F.open && i > 0) {
      const c = F.d(look[0], look[1], look[2]);
      if (c < pd * 1.6) {
        const G = F.sgrad(look[0], look[1], look[2]),
          dn = dot(d, G),
          w = ss(pd * 1.6, pd * 0.6, c);
        if (dn < 0.05) {
          let t = madd(d, G, (0.05 - dn) * Math.min(1, 0.35 + w));
          if (len_(t) < 0.2) t = add(t, o.side || cross(UP, D[0]));
          d = norm_(t);
          hits += w + 0.2;
        }
      }
    }
    let q = madd(a, d, ds);
    if (!F.open && i > 0) {
      for (let it = 0; it < 3; it++) {
        const c = F.d(q[0], q[1], q[2]);
        if (c >= pd) break;
        const G = F.sgrad(q[0], q[1], q[2]);
        const dn = dot(d, G);
        let t = madd(madd(d, G, Math.max(0, -dn) + clamp((pd - c) / ds, 0.1, 1)), o.side || [0, 0, 0], 0.3);
        d = norm_(t);
        q = madd(a, d, ds);
        hits++;
      }
    }
    if (u > skip && !o.free) {
      const pen = F.hit(q[0], q[1], q[2], pad * 0.5, owner);
      if (pen > 0) {
        const k = clamp(pen / ds, 0, 1) * 0.2;
        d = norm_(madd(d, OUT, k));
        q = madd(a, d, ds);
        hits += 0.15;
      }
    }
    if (o.keep < 2) {
      const lim = Math.max(-0.97, Math.min(D[i][1], 0) - o.keep),
        up = Math.max(D[i][1], 0.15) + 0.45;
      if (d[1] < lim || (d[1] > up && up < 1 && i > 1)) {
        const y = clamp(d[1], lim, up),
          hl = Math.sqrt(d[0] * d[0] + d[2] * d[2]),
          h2 = Math.sqrt(1 - y * y);
        d = hl > 0.05 ? [(d[0] / hl) * h2, y, (d[2] / hl) * h2] : [Math.cos(R.az) * h2, y, Math.sin(R.az) * h2];
        q = madd(a, d, ds);
      }
    }
    const gy = F.gnd(q[0], q[2]) + floorPad;
    if (q[1] < gy && i > 1) {
      d = norm_([
        d[0] + 0.01 * Math.cos(R.az),
        Math.max(d[1], clamp((gy - a[1]) / ds, -0.9, 0.5)),
        d[2] + 0.01 * Math.sin(R.az),
      ]);
      q = madd(a, d, ds);
      hits += 0.3;
    }
    P[i + 1] = q;
    acc = scale(sub(d, D[i]), 0.93);
  }
  R.hits = hits;
  return hits;
}

function setw(B, m, s) {
  const w = m.wind;
  w[0] = clamp(s);
  w[1] = B.phase;
  w[2] = 0;
  w[3] = clamp(B.stiff + B.var);
}

function pipe(m, P, seg, rf, fn, flat, upHint = null) {
  const n = P.length - 1,
    b = m.n;
  let T = norm_(sub(P[1], P[0])),
    A = upHint ? madd(upHint, T, -dot(upHint, T)) : anyPerp(T);
  A = len_(A) < 1e-3 ? anyPerp(T) : norm_(A);
  for (let i = 0; i <= n; i++) {
    T = norm_(sub(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)]));
    A = madd(A, T, -dot(A, T));
    A = len_(A) < 1e-4 ? anyPerp(T) : norm_(A);
    const C = cross(T, A),
      t = i / n,
      r = rf(t, i),
      p = P[i];
    fn(t, i);
    for (let k = 0; k <= seg; k++) {
      const a = ((k % seg) / seg) * TAU,
        c = Math.cos(a),
        s = Math.sin(a),
        cf = c * flat;
      m.v(
        p[0] + (A[0] * cf + C[0] * s) * r,
        p[1] + (A[1] * cf + C[1] * s) * r,
        p[2] + (A[2] * cf + C[2] * s) * r,
        A[0] * c + C[0] * s,
        A[1] * c + C[1] * s,
        A[2] * c + C[2] * s,
        0.6 + 0.2 * (k % 2),
        0.2 + 0.5 * t,
      );
    }
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < seg; k++) {
      const a = b + i * (seg + 1) + k;
      m.quad(a, a + 1, a + seg + 2, a + seg + 1);
    }
}

const MAXR = 24;
class Ribbon {
  constructor() {
    this.p = new Float64Array(MAXR * 3);
    this.t = new Float64Array(MAXR * 3);
    this.a = new Float64Array(MAXR * 3);
    this.f = new Float64Array(MAXR);
    this.dd = new Float64Array(MAXR);
    this.m = 0;
    this.touch = 0;
  }
}

function flex(R, px, py, pz, dx, dy, dz, ux, uy, uz, o) {
  const m = o.m,
    P = R.p,
    T = R.t,
    A = R.a,
    fr = R.f,
    L = o.L;
  R.m = m;
  R.touch = 0;
  let l = hyp(dx, dy, dz) || 1;
  dx /= l;
  dy /= l;
  dz /= l;
  for (let i = 0; i <= m; i++) fr[i] = o.fr[i];
  let ax = dy * uz - dz * uy,
    ay = dz * ux - dx * uz,
    az = dx * uy - dy * ux;
  l = hyp(ax, ay, az);
  if (l < 1e-9) {
    ax = dz;
    ay = 0;
    az = -dx;
    l = Math.sqrt(ax * ax + az * az);
    if (l < 1e-4) {
      ax = 1;
      ay = 0;
      az = 0;
      l = 1;
    }
  }
  ax /= l;
  ay /= l;
  az /= l;
  let hx = dx,
    hz = dz,
    hl = Math.sqrt(hx * hx + hz * hz);
  if (hl < 0.05) {
    hx = -ux + 0.01;
    hz = -uz;
    hl = Math.sqrt(hx * hx + hz * hz);
  }
  hx /= hl;
  hz /= hl;
  const th0 = Math.asin(clamp(dy, -1, 1));
  const edge = Math.abs(ay);
  const G = o.G * (1 - o.aniso * edge * edge);
  droop(th0, G, fr, m, R.dd);
  const F = o.F,
    near = F && o.near,
    self = F && o.self,
    down = o.down || 0,
    DD = R.dd,
    fY = o.floorY ?? -1e9,
    owner = o.owner,
    lead = o.lead,
    stick = o.stick || 0;
  const curl = o.curl || 0,
    sweep = o.sweep || 0,
    tw = o.twist || 0,
    gt = o.gt || 0,
    roll = o.roll || 0,
    kinkI = o.kink ? o.kinkI : -1;
  P[0] = px;
  P[1] = py;
  P[2] = pz;
  T[0] = dx;
  T[1] = dy;
  T[2] = dz;
  if (roll) {
    const c = Math.cos(roll),
      s = Math.sin(roll),
      cx = dy * az - dz * ay,
      cy = dz * ax - dx * az,
      cz = dx * ay - dy * ax;
    ax = ax * c + cx * s;
    ay = ay * c + cy * s;
    az = az * c + cz * s;
  }
  A[0] = ax;
  A[1] = ay;
  A[2] = az;
  const ecc = o.ecc || 0;
  let th;
  for (let i = 1; i <= m; i++) {
    const df = fr[i] - fr[i - 1],
      u = 0.5 * (fr[i] + fr[i - 1]),
      ds = df * L;
    const mx = ay * dz - az * dy,
      mz = ax * dy - ay * dx;
    let my = az * dx - ax * dz;
    const cc = curl * df * (0.5 + u),
      sw = sweep * df;
    let ex = dx + mx * cc + ax * sw,
      ey = dy + my * cc + ay * sw,
      ez = dz + mz * cc + az * sw;
    let dth = DD[i] - DD[i - 1];
    if (down) dth -= down * df * (0.1 + 2.2 * u * u * 1.3);
    l = hyp(ex, ey, ez) || 1;
    ex /= l;
    ey /= l;
    ez /= l;
    hl = Math.sqrt(ex * ex + ez * ez);
    if (hl > 0.08) {
      hx = ex / hl;
      hz = ez / hl;
    }
    th = Math.asin(clamp(ey, -1, 1)) + dth;
    if (i === kinkI) th -= o.kink;
    if (th < -1.55) th = -1.55;
    if (th > 1.55) th = 1.55;
    const ce = Math.cos(th);
    ex = hx * ce;
    ey = Math.sin(th);
    ez = hz * ce;
    if (i === kinkI) R.dd.fill(R.dd[i], i, m + 1);
    if (lead) {
      const j = Math.min(i, lead.m) * 3,
        k = Math.min(0.9, stick * ss(o.stick0, 0.7, u)),
        gn = o.gapN || 0;
      const keep = Math.max(o.gapMin, 1 - o.close * u);
      let gx = lead.p[j] + (P[0] - lead.p[0]) * keep + mx * gn - px,
        gy = lead.p[j + 1] + (P[1] - lead.p[1]) * keep + my * gn - py,
        gz = lead.p[j + 2] + (P[2] - lead.p[2]) * keep + mz * gn - pz;
      const gl = hyp(gx, gy, gz) || 1;
      gx /= gl;
      gy /= gl;
      gz /= gl;
      gx = gx * 0.65 + lead.t[j] * 0.35;
      gy = gy * 0.65 + lead.t[j + 1] * 0.35;
      gz = gz * 0.65 + lead.t[j + 2] * 0.35;
      const tg = ex * gx + ey * gy + ez * gz,
        kk = tg > 0.2 ? k : 0;
      ex += (gx - ex) * kk;
      ey += (gy - ey) * kk;
      ez += (gz - ez) * kk;
      l = hyp(ex, ey, ez) || 1;
      ex /= l;
      ey /= l;
      ez /= l;
    }
    let qx = px + ex * ds,
      qy = py + ey * ds,
      qz = pz + ez * ds;
    if (self) {
      const pen = F.hit(qx, qy, qz, 0, owner);
      if (pen > 0) {
        const dn = ex * OUT[0] + ey * OUT[1] + ez * OUT[2];
        const k = Math.max(0, -dn) * 0.9 + Math.min(0.6, (pen / ds) * 0.5);
        ex += OUT[0] * k;
        ey += OUT[1] * k;
        ez += OUT[2] * k;
        l = hyp(ex, ey, ez) || 1;
        ex /= l;
        ey /= l;
        ez /= l;
        qx = px + ex * ds;
        qy = py + ey * ds;
        qz = pz + ez * ds;
      }
    }
    if (near) {
      const c = F.d(qx, qy, qz),
        pd = 0.04;
      if (c < pd) {
        const g = F.cgrad(qx, qy, qz),
          dn = ex * g[0] + ey * g[1] + ez * g[2],
          k = Math.max(0, -dn) + clamp((pd - c) / ds, 0.05, 1.5);
        ex += g[0] * k;
        ey += g[1] * k;
        ez += g[2] * k;
        l = hyp(ex, ey, ez);
        if (l < 0.05) {
          ex = hx;
          ey = -0.7;
          ez = hz;
          l = hyp(ex, ey, ez);
        }
        ex /= l;
        ey /= l;
        ez /= l;
        qx = px + ex * ds;
        qy = py + ey * ds;
        qz = pz + ez * ds;
        R.touch++;
        const c2 = F.d(qx, qy, qz);
        if (c2 < 0.015) {
          qx += g[0] * (0.015 - c2);
          qy += g[1] * (0.015 - c2);
          qz += g[2] * (0.015 - c2);
        }
      }
    }
    if (qy < fY) {
      ey = clamp((fY - py) / ds, -1, 0.6);
      const h2 = Math.sqrt(Math.max(0, 1 - ey * ey));
      ex = hx * h2;
      ez = hz * h2;
      qx = px + ex * ds;
      qy = py + ey * ds;
      qz = pz + ez * ds;
      R.dd.fill(R.dd[i], i, m + 1);
    }
    dx = ex;
    dy = ey;
    dz = ez;
    const dt = ax * dx + ay * dy + az * dz;
    ax -= dx * dt;
    ay -= dy * dt;
    az -= dz * dt;
    l = hyp(ax, ay, az) || 1;
    ax /= l;
    ay /= l;
    az /= l;
    let tau = tw * df;
    if (gt) {
      my = az * dx - ax * dz;
      tau = tau + gt * df * (ecc * my - 0.8 * ay * my);
    }
    if (tau) {
      const c = 1 - tau * tau * 0.5,
        s = tau,
        cx = dy * az - dz * ay,
        cy = dz * ax - dx * az,
        cz = dx * ay - dy * ax;
      ax = ax * c + cx * s;
      ay = ay * c + cy * s;
      az = az * c + cz * s;
      l = 1 / (hyp(ax, ay, az) || 1);
      ax *= l;
      ay *= l;
      az *= l;
    }
    px = qx;
    py = qy;
    pz = qz;
    const j = i * 3;
    P[j] = px;
    P[j + 1] = py;
    P[j + 2] = pz;
    T[j] = dx;
    T[j + 1] = dy;
    T[j + 2] = dz;
    A[j] = ax;
    A[j + 1] = ay;
    A[j + 2] = az;
    if (i === 1) {
      T[0] = dx;
      T[1] = dy;
      T[2] = dz;
      const d0 = A[0] * dx + A[1] * dy + A[2] * dz;
      A[0] -= dx * d0;
      A[1] -= dy * d0;
      A[2] -= dz * d0;
      l = hyp(A[0], A[1], A[2]) || 1;
      A[0] /= l;
      A[1] /= l;
      A[2] /= l;
    }
  }
  for (let i = 1; i < m; i++) {
    const j = i * 3;
    let x = T[j] + T[j + 3],
      y = T[j + 1] + T[j + 4],
      z = T[j + 2] + T[j + 5];
    l = hyp(x, y, z) || 1;
    T[j] = x / l;
    T[j + 1] = y / l;
    T[j + 2] = z / l;
  }
  return R;
}

function emit(B, M, R, across, wf, o) {
  const m = R.m,
    P = R.p,
    T = R.t,
    A = R.a,
    fr = R.f,
    b0 = M.n,
    i0 = M.ni,
    point = o.point !== false;
  const { w0, dw, fl, fold, grad, yel } = o,
    col = M.col,
    c0 = col[0],
    c1 = col[1],
    c2 = col[2];
  const u0 = o.u0 ?? 0,
    u1 = o.u1 ?? 1,
    v1 = o.v1;
  const cols = across + 1,
    last = point ? m - 1 : m,
    ph = B.phase,
    st = clamp(B.stiff + B.var);
  for (let i = 0; i <= m; i++) {
    const j = i * 3,
      u = fr[i],
      px = P[j],
      py = P[j + 1],
      pz = P[j + 2],
      tx = T[j],
      ty = T[j + 1],
      tz = T[j + 2],
      ax = A[j],
      ay = A[j + 1],
      az = A[j + 2];
    let nx = ay * tz - az * ty,
      ny = az * tx - ax * tz,
      nz = ax * ty - ay * tx;
    const nl = hyp(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const sw = Math.min(1, w0 + dw * u),
      f_ = fl * u * u * 0.5,
      v = v1 * u;
    const g = 1 + grad * (u - 0.4),
      yy = yel * u * u,
      cr = c0 * g * (1 + yy),
      cg = c1 * g * (1 + yy * 0.25),
      cb = c2 * g,
      ao = 0.88 + (1 - 0.88) * Math.min(1, u * 2);
    const start = M.n;
    if (i > last) M.v(px, py, pz, nx, ny, nz, (u0 + u1) / 2, v);
    else {
      const hw = wf(u, i);
      if (across === 1) {
        const s = -fold * 0.35 * 1.6;
        M.v(px - ax * hw, py - ay * hw, pz - az * hw, nx - ax * s, ny - ay * s, nz - az * s, u0, v);
        M.v(px + ax * hw, py + ay * hw, pz + az * hw, nx + ax * s, ny + ay * s, nz + az * s, u1, v);
      } else {
        const k = fold * (1 + (0.35 - 1) * u),
          f = k * hw,
          s = -k * 0.85;
        M.v(
          px - ax * hw + nx * f,
          py - ay * hw + ny * f,
          pz - az * hw + nz * f,
          nx - ax * s,
          ny - ay * s,
          nz - az * s,
          u0,
          v,
        );
        M.v(px, py, pz, nx, ny, nz, (u0 + u1) / 2, v);
        M.v(
          px + ax * hw + nx * f,
          py + ay * hw + ny * f,
          pz + az * hw + nz * f,
          nx + ax * s,
          ny + ay * s,
          nz + az * s,
          u1,
          v,
        );
      }
    }
    const D = M.d;
    for (let q = start; q < M.n; q++) {
      const o_ = q * 20;
      D[o_ + 8] = cr;
      D[o_ + 9] = cg;
      D[o_ + 10] = cb;
      D[o_ + 11] = ao;
      D[o_ + 12] = sw;
      D[o_ + 13] = ph;
      D[o_ + 14] = f_;
      D[o_ + 15] = st;
    }
  }
  for (let i = 0; i < last; i++)
    for (let k = 0; k < across; k++) {
      const a = b0 + i * cols + k,
        c = a + cols;
      if (k === 0 && across === 2) {
        M.tri(a, a + 1, c + 1);
        M.tri(a, c + 1, c);
      } else {
        M.tri(a, a + 1, c);
        M.tri(a + 1, c + 1, c);
      }
    }
  if (point) {
    const a = b0 + last * cols,
      tip = a + cols;
    for (let k = 0; k < across; k++) M.tri(a + k, a + k + 1, tip);
  }
  fixNormals(M, b0, i0);
  return M.n - b0;
}
const ribCost = (m, across) => (m - 1) * 2 * across + across;

const ACC = new Float64Array(3 * 4096);

function fixNormals(M, v0, i0) {
  const D = M.d,
    I = M.idx;
  let bad = false;
  for (let t = i0; t < M.ni; t += 3) {
    const a = I[t] * 20,
      b = I[t + 1] * 20,
      c = I[t + 2] * 20;
    const ux = D[b] - D[a],
      uy = D[b + 1] - D[a + 1],
      uz = D[b + 2] - D[a + 2],
      vx = D[c] - D[a],
      vy = D[c + 1] - D[a + 1],
      vz = D[c + 2] - D[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    if (nx * D[a + 3] + ny * D[a + 4] + nz * D[a + 5] < 0) {
      bad = true;
      break;
    }
  }
  if (!bad) return;
  const nv = M.n - v0;
  ACC.fill(0, 0, nv * 3);
  for (let t = i0; t < M.ni; t += 3) {
    const ia = I[t],
      ib = I[t + 1],
      ic = I[t + 2],
      a = ia * 20,
      b = ib * 20,
      c = ic * 20;
    const ux = D[b] - D[a],
      uy = D[b + 1] - D[a + 1],
      uz = D[b + 2] - D[a + 2],
      vx = D[c] - D[a],
      vy = D[c + 1] - D[a + 1],
      vz = D[c + 2] - D[a + 2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    let id = (ia - v0) * 3;
    ACC[id] += nx;
    ACC[id + 1] += ny;
    ACC[id + 2] += nz;
    id = (ib - v0) * 3;
    ACC[id] += nx;
    ACC[id + 1] += ny;
    ACC[id + 2] += nz;
    id = (ic - v0) * 3;
    ACC[id] += nx;
    ACC[id + 1] += ny;
    ACC[id + 2] += nz;
  }
  for (let i = 0; i < nv; i++) {
    const o = (v0 + i) * 20 + 3,
      x = ACC[i * 3],
      y = ACC[i * 3 + 1],
      z = ACC[i * 3 + 2],
      l = hyp(x, y, z);
    if (l > 1e-9) {
      D[o] = x / l;
      D[o + 1] = y / l;
      D[o + 2] = z / l;
    }
  }
  for (let t = i0; t < M.ni; t += 3) {
    const a = I[t] * 20,
      b = I[t + 1] * 20,
      c = I[t + 2] * 20;
    const ux = D[b] - D[a],
      uy = D[b + 1] - D[a + 1],
      uz = D[b + 2] - D[a + 2],
      vx = D[c] - D[a],
      vy = D[c + 1] - D[a + 1],
      vz = D[c + 2] - D[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    if (nx * D[a + 3] + ny * D[a + 4] + nz * D[a + 5] < 0) {
      if (nx * D[b + 3] + ny * D[b + 4] + nz * D[b + 5] > 0) {
        const k = I[t];
        I[t] = I[t + 1];
        I[t + 1] = I[t + 2];
        I[t + 2] = k;
      } else if (nx * D[c + 3] + ny * D[c + 4] + nz * D[c + 5] > 0) {
        const k = I[t + 2];
        I[t + 2] = I[t + 1];
        I[t + 1] = I[t];
        I[t] = k;
      } else {
        const k = I[t + 1];
        I[t + 1] = I[t + 2];
        I[t + 2] = k;
      }
    }
  }
}

const hd = (a) => [Math.cos(a), 0, Math.sin(a)];
const FO = { p: [0, 0, 0], T: [0, 0, 0], S: [0, 0, 0], N: [0, 0, 0] };
const RIBS = Array.from({ length: 4 }, () => new Ribbon());

function context(B, S, name) {
  const f = (v, d, a = 0, b = 1) => (Number.isFinite(v) ? clamp(v, a, b) : d);
  let h = f(S.h, 3, 0.15, 30);
  const hmax = SPECIES[name] ? SPECIES[name].h[1] : 5;
  if (h > hmax) h = Math.min(hmax * 1.35, hmax + (h - hmax) * 0.6);
  const r = f(S.r, h * 0.5, h * 0.12, h * 1.5),
    q = f(S.q, 0.7);
  let L = Array.isArray(S.L) || ArrayBuffer.isView(S.L) ? [+S.L[0] || 0, +S.L[1] || 0, +S.L[2] || 0] : [0, 1, 0];
  L = len_(L) > 1e-3 ? norm_(L) : [0, 1, 0];
  let off = [S.off && Number.isFinite(S.off[0]) ? S.off[0] : 0, S.off && Number.isFinite(S.off[1]) ? S.off[1] : 0];
  const ol = Math.hypot(off[0], off[1]),
    omax = h * 0.06;
  if (ol > 1e-6) {
    const k = (omax * Math.tanh((ol * 0.5) / omax)) / ol;
    off = [off[0] * k, off[1] * k];
  }
  let cap = Number.isFinite(S.cap) ? S.cap : costOf(name, h, q);
  cap = Math.max(cap, 500);
  const lh = Math.hypot(L[0], L[2]);
  const C = {
    B,
    h,
    r,
    cap,
    L,
    Laz: Math.atan2(L[2], L[0]),
    off,
    x: S.x,
    y: S.y,
    z: S.z,
    p: [S.x, S.y, S.z],
    I: f(S.I, 0.6),
    moist: f(S.moist, 0.5),
    age: f(S.age, 0.6),
    stress: f(S.stress, 0.15),
    care: f(S.care, 0.3),
    seed: ((S.seed ?? 1) * 7919 + 13) >>> 0,
    nodes: 0,
    owner: 1,
    used: [],
  };
  C.rng = makeRng(C.seed ^ 0x5bd1e995);
  C.lk = Math.min(1, lh * 1.6);
  C.F = new Field(B.env, C);
  C.leaf = B.leaf;
  C.bark = B.bark;
  while (C.leaf.cap < C.leaf.n + Math.min(cap, 2e5) * 0.9) C.leaf.grow();
  C.leaf.wind = [0, B.phase, 0, 0.5];
  C.bark.wind = [0, B.phase, 0, 0.5];
  C.dmg = clamp(0.03 + 0.16 * C.stress + 0.08 * (1 - C.care) + 0.05 * (1 - C.moist));
  return C;
}
const stream = (C, k) =>
  fastRng((Math.imul(C.seed ^ (C.seed >>> 15), 2654435761) ^ Math.imul(k + 101, 2246822519)) >>> 0);
function node(C, parent, kind, pts, o) {
  if (C.nodes >= 58 && parent >= 0) {
    C.B.bind(parent);
    return parent;
  }
  C.nodes++;
  return C.B.node(parent, kind, pts, o);
}
function pick(P, k = 7) {
  const n = P.length - 1,
    o = [];
  for (let i = 0; i < k; i++) o.push(P[Math.round((i / (k - 1)) * n)]);
  return o;
}

function green(C, base, age, r, amt = 0.1) {
  const t = C.B.tint,
    v = 1 + (r() - 0.5) * 2 * amt,
    old = ss(0.6, 1, age),
    yng = ss(0.3, 0, age),
    st = C.stress;
  const k = 1 + (t[1] - 1) * 0.5;
  const g = clamp(base[1] * k * v * (1 + 0.14 * yng), 0.05, 0.1);
  const rr = clamp(
    (base[0] / base[1]) * (1 + (t[0] / t[1] - 1) * 0.25) + 0.06 * yng + 0.08 * old + 0.07 * st + (r() - 0.5) * 0.04,
    0.45,
    0.75,
  );
  return [g * rr, g, (base[2] / base[1]) * g * (1 - 0.1 * old)];
}

const straw = (r, k = 1) => {
  const v = r.range(0.85, 1.15) * k,
    t = r();
  return [mix(0.17, 0.21, t) * v, mix(0.088, 0.125, t) * v, mix(0.03, 0.04, t) * v];
};

function trunkSpine(p, len_, d0, V, lam, n, goal) {
  const P = [p.slice()];
  let d = norm_(d0);
  for (let i = 1; i <= n; i++) {
    d = norm_(madd(d, V, lam / n));
    P.push(madd(P[i - 1], d, len_ / n));
  }
  if (goal) {
    const e = P[n],
      ex = goal[0] - e[0],
      ez = goal[2] - e[2];
    for (let i = 1; i <= n; i++) {
      const t = i / n,
        w = t * t * (1.6 - 0.6 * t);
      P[i][0] += ex * w;
      P[i][2] += ez * w;
    }
  }
  return P;
}

function trunkMesh(C, P, o) {
  const M = C.bark,
    B = C.B,
    f = spline(P),
    r = o.rng,
    sd = (r() * 1000) | 0,
    rnd = r();
  let Ltot = 0;
  for (let i = 1; i < P.length; i++) Ltot += dist(P[i], P[i - 1]);
  const rad = o.rad;
  let seg = o.seg;
  const natural = [];
  let s = 0;
  while (s < Ltot && natural.length < 300) {
    natural.push(s);
    s += o.spacing(s / Ltot) * r.range(0.7, 1.35);
  }
  const fh = o.flareH,
    flareN = Math.min(o.flareN || 0, Math.floor(Ltot / fh) > 0 ? 4 : 2);
  if (flareN && seg > 8 && o.budget / (seg * 2) < natural.length * 2) seg = Math.max(8, Math.round(seg * 0.75));
  const maxR = Math.max(3, Math.floor(o.budget / (seg * 2)) - flareN);
  const start = flareN ? Math.min(Ltot * 0.5, fh * 1.6) : 0;
  const RUV = rad(0.5, Ltot * 0.5);
  const rings = [];
  for (let i = 0; i < flareN; i++) rings.push([start * (i / flareN) ** 1.3, 1, -0.1 * (i === 0), 0]);
  const sc = natural.filter((v) => v >= start + (flareN ? fh * 0.3 : 0) && v < Ltot - 0.01);
  sc.unshift(start);
  const per = maxR >= sc.length * 3 ? 3 : maxR >= sc.length * 2 * 0.85 ? 2 : 1,
    stride = Math.max(1, Math.ceil((sc.length * per) / (maxR * 1.15)));
  for (let i = 0; i < sc.length; i += stride) {
    const a = sc[i],
      b = Math.min(Ltot, sc[i + stride] ?? Ltot),
      w = b - a,
      k = o.scar * r.range(0.6, 1.4) * o.scarAt(a / Ltot);
    if (per === 3)
      rings.push([a, 1 - k * 0.3, -0.6, -0.4], [a + w * 0.86, 1 + k * 0.3, 0.1, -0.1], [a + w * 0.94, 1 + k, 1, 0.5]);
    else if (per === 2) rings.push([a, 1 - k * 0.4, -0.25, -0.45], [a + w * 0.8, 1 + k * 0.8, 1, 0.55]);
    else rings.push([a, 1 + k * (i % 2 ? 0.6 : -0.4), 0.5, 0.2]);
  }
  rings.push([Ltot, 1, 0, 0]);
  const b0 = M.n,
    T0 = norm_(sub(f(0.05), f(0)));
  let A = anyPerp(T0);
  const cs_ = [],
    sn_ = [];
  for (let k = 0; k <= seg; k++) {
    cs_.push(Math.cos(((k % seg) / seg) * TAU));
    sn_.push(Math.sin(((k % seg) / seg) * TAU));
  }
  for (let i = 0; i < rings.length; i++) {
    const [sv, mult, tone, tl] = rings[i],
      u = sv / Ltot,
      p = f(u),
      T = norm_(sub(f(Math.min(1, u + 0.04)), f(Math.max(0, u - 0.04))));
    A = norm_(madd(A, T, -dot(A, T)));
    const Cc = cross(T, A),
      R = rad(u, sv),
      e_ = Math.max(0.01, Ltot * 0.02);
    const slope =
      clamp(
        (rad(Math.min(1, u + e_ / Ltot), sv + e_) - rad(Math.max(0, u - e_ / Ltot), Math.max(0, sv - e_))) / (2 * e_),
        -1.5,
        1.5,
      ) -
      tl * Math.min(1, o.scar * 8);
    setw(B, M, o.sway(u));
    M.ex = [o.style(u), o.moss(u), mix(0.05, 0.3, C.moist) * (1 - u * 0.6), rnd];
    M.ao = mix(0.87, 1, ss(0, 0.5, sv));
    M.col = [0, 0, 0];
    const col = o.col(u, sv),
      tilt = Math.min(g3(r) * 0.15, 0.2) * R * Math.min(1, Ltot / Math.max(1, rings.length) / (R * 0.8)),
      ta = r() * TAU,
      fl_ = o.lobes * Math.exp(-sv / fh),
      tk = tone > 0.8 ? 1 + (o.scarK - 1) * r.range(0.5, 1.3) : 1 + tone * 0.3,
      ringK = 1 + (noise(sv * 3, 1, sd) - 0.5) * 0.18;
    for (let k = 0; k <= seg; k++) {
      const c = cs_[k],
        sn = sn_[k],
        a = (k / seg) * TAU;
      const nz = noise(c * 1.6 + sd, sn * 1.6 + sv * 2.2, sd) - 0.5;
      const lobe = fl_ > 0.005 ? fl_ * (Math.sin(a * 5 + sd) * 0.5 + Math.sin(a * 3 + sd * 2) * 0.5 + nz) : 0;
      const rr = R * (mult + nz * o.rough + lobe),
        dx = A[0] * c + Cc[0] * sn,
        dy = A[1] * c + Cc[1] * sn,
        dz = A[2] * c + Cc[2] * sn,
        tt = tilt * Math.cos(((k % seg) / seg) * TAU - ta) * (fl_ > 0.05 ? 0 : 1);
      const cv = (1 + (tk - 1) * clamp(0.9 + nz * 1.8)) * ringK * (1 + nz * 0.4);
      M.col[0] = col[0] * cv;
      M.col[1] = col[1] * cv;
      M.col[2] = col[2] * cv;
      let mx = dx - T[0] * slope,
        my = dy - T[1] * slope,
        mz = dz - T[2] * slope;
      const ml = Math.sqrt(mx * mx + my * my + mz * mz);
      M.v(
        p[0] + dx * rr + T[0] * tt,
        p[1] + dy * rr + T[1] * tt,
        p[2] + dz * rr + T[2] * tt,
        mx / ml,
        my / ml,
        mz / ml,
        (k / seg) * TAU * RUV,
        sv,
      );
    }
  }
  for (let i = 0; i < rings.length - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = b0 + i * (seg + 1) + k;
      M.quad(a, a + 1, a + seg + 2, a + seg + 1);
    }
  return { at: f, len: Ltot, rad: (u) => rad(u, u * Ltot) };
}

const host = (B, P, tr, k) =>
  B.host(
    pick(P, k),
    pick(P, k).map((_, i) => tr.rad(i / (k - 1))),
    'trunk',
  );

function sheath(C, base, axis, az, R, height, peel, col, col2, style, sw, n) {
  const M = C.bark,
    b0 = M.n,
    i0 = M.ni;
  setw(C.B, M, sw);
  M.ex = [style, 0, 0.1, C.rng()];
  let X = hd(az);
  X = norm_(madd(X, axis, -dot(X, axis)));
  const Z = cross(axis, X);
  for (let j = 0; j <= n; j++) {
    const v = j / n,
      w = 1.5 * mix(1, 0.12, Math.pow(v, 0.8));
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * 2 - 1,
        a = s * w,
        c = Math.cos(a),
        sn = Math.sin(a);
      const rr = R * (1.04 + peel * v * v + (1 - Math.abs(s)) * 0.18 * v),
        hh = height * v;
      const d = [X[0] * c + Z[0] * sn, X[1] * c + Z[1] * sn, X[2] * c + Z[2] * sn];
      const k = mix(0.75, 1.15, v) * (1 - 0.12 * Math.abs(s));
      M.col = scale(mix3(col, col2, v), k);
      M.ao = mix(0.86, 0.97, v);
      const nn = norm_(madd(d, axis, (-peel * R * 2 * v) / height));
      M.v(
        base[0] + axis[0] * hh + d[0] * rr,
        base[1] + axis[1] * hh + d[1] * rr,
        base[2] + axis[2] * hh + d[2] * rr,
        nn[0],
        nn[1],
        nn[2],
        s * w * R,
        hh,
      );
    }
  }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = b0 + j * (n + 1) + i;
      M.quad(a, a + 1, a + n + 2, a + n + 1);
    }
  fixNormals(M, b0, i0);
}

function boot(C, b, ax, az, R, H, wrap, lift, col, sw, rnd, hi) {
  const M = C.bark,
    b0 = M.n;
  setw(C.B, M, sw);
  M.ex = [2, 0, 0.1, rnd];
  let X = hd(az);
  X = norm_(madd(X, ax, -dot(X, ax)));
  const Z = cross(ax, X);
  const rows = hi
    ? [
        [0, 1, -0.06, 0.0],
        [0.45, 0.55, -0.02, 0.55],
        [1, 0.2, 0.0, 1],
      ]
    : [
        [0, 1, -0.06, 0.05],
        [1, 0.25, 0.0, 1],
      ];
  for (const [v, w, e, l] of rows)
    for (let i = -1; i <= 1; i++) {
      const a = i * w * wrap,
        c = Math.cos(a),
        s_ = Math.sin(a),
        d = [X[0] * c + Z[0] * s_, X[1] * c + Z[1] * s_, X[2] * c + Z[2] * s_];
      const rr = R * (1 + e + (i ? lift * l * 0.6 : 0.12 + lift * l * 1.3)),
        n = norm_(
          madd(
            madd(d, [X[0] * -s_ + Z[0] * c, X[1] * -s_ + Z[1] * c, X[2] * -s_ + Z[2] * c], i * 0.7),
            ax,
            (-lift * R) / H,
          ),
        );
      M.col = scale(col, mix(0.72, 1.2, v) * (i ? 0.9 : 1.08));
      M.ao = mix(0.86, 0.97, v);
      M.v(
        b[0] + ax[0] * H * v + d[0] * rr,
        b[1] + ax[1] * H * v + d[1] * rr,
        b[2] + ax[2] * H * v + d[2] * rr,
        n[0],
        n[1],
        n[2],
        a * R,
        v * H,
      );
    }
  for (let j = 0; j < rows.length - 1; j++)
    for (let i = 0; i < 2; i++) {
      const q = b0 + j * 3 + i;
      M.quad(q, q + 1, q + 4, q + 3);
    }
}

function fibres(C, ctr, R, H, count, r, sw, col) {
  const M = C.leaf;
  M.ex = [3.97, 1, r(), 0.3];
  M.ao = 0.92;
  setw(C.B, M, sw);
  for (let i = 0; i < count; i++) {
    const a = r() * TAU,
      y = (r() - 0.5) * H,
      L = Math.min(R * r.range(0.5, 1.3), 0.18),
      da = g3(r) * 0.5,
      w = Math.min(R * r.range(0.03, 0.06), 0.006) + 0.0007;
    M.col = scale(col, r.range(0.7, 1.3));
    const b = M.n,
      rr0 = R * r.range(0.95, 1.15),
      out = R * r.range(0.05, 0.4);
    for (let j = 0; j < 3; j++) {
      const t = j / 2,
        an = a + da * t,
        rr = rr0 + out * t * (1.4 - t * 0.6),
        d = hd(an),
        q = [ctr[0] + d[0] * rr, ctr[1] + y - L * t, ctr[2] + d[2] * rr];
      if (j < 2)
        for (const sg of [-1, 1])
          M.v(
            q[0] + d[2] * w * sg * (1 - t * 0.5),
            q[1],
            q[2] - d[0] * w * sg * (1 - t * 0.5),
            d[0],
            0,
            d[2],
            0.5 + sg * 0.3,
            t,
          );
      else M.v(q[0], q[1], q[2], d[0], 0, d[2], 0.5, 1);
    }
    M.quad(b, b + 1, b + 3, b + 2);
    M.tri(b + 2, b + 3, b + 4);
    fixNormals(M, b, M.ni - 9);
  }
}

function choose(C, p, az, el, L, make, pad, keep = 0.2) {
  const F = C.F,
    owner = C.owner++;
  const clear = (R) => {
    if (F.open) return 9;
    let m = 9;
    for (let i = R.n; i >= R.n * 0.3; i -= 3) {
      const q = R.P[i];
      m = Math.min(m, F.d(q[0], q[1], q[2]) - pad * mix(0.4, 1, i / R.n));
    }
    return m;
  };
  let R = make(az, el, L);
  const c = clear(R);
  let best = { R, k: 1, merit: (Math.min(c, 0) / pad) * 0.5 };
  if (c < 0) {
    const G = F.sgrad(p[0], p[1] + 0.1, p[2]),
      gaz = Math.atan2(G[2], G[0]),
      turn = angd(az, gaz);
    const cands = [
      [0.25, 1, 0],
      [0.4, 0.92, 0.05],
      [0.55, 0.9, 0],
      [0.7, 0.88, 0.15],
      [0.9, 0.85, 0.05],
      [1.2, 0.85, 0.1],
      [0.15, 0.75, 0.3],
      [0.5, 0.7, 0.25],
      [0.9, 0.62, 0.2],
      [0.6, 0.55, 0.1],
      [0.3, 0.5, 0.3],
      [1, 0.45, 0.2],
    ];
    const jit = (hash(owner, 3, C.seed) - 0.5) * 1.0;
    for (const [tf, k, de] of cands) {
      const da = turn * tf + jit * tf,
        c2 = clear(turned(R, da, k));
      let crowd = 0;
      for (const [x, y, z, pa, pe] of C.used)
        if (Math.abs(x - p[0]) + Math.abs(y - p[1]) + Math.abs(z - p[2]) < 1)
          crowd = Math.max(crowd, 1 - Math.hypot(angd(pa, az + da), (pe - el - de) * 1.5) / 0.6);
      const merit = (Math.min(c2, 0.02) / pad) * 0.5 - (1 - k) * 1.6 - tf * Math.abs(turn) * 0.2 - crowd * 0.6;
      if (merit > best.merit) best = { da, de, k, merit };
      if (c2 > 0 && k > 0.85 && crowd < 0.3) break;
    }
  }
  if (!best.R) R = make(az + best.da, clamp(el + best.de, 0.3, 1.48), L * best.k);
  let side;
  if (!F.open) {
    C.used.push([p[0], p[1], p[2], R.az, el + (best.de || 0)]);
    side = scale(norm_(cross(UP, hd(R.az))), hash(owner, 5, C.seed) < 0.5 ? -1 : 1);
  }
  settle(F, R, pad, owner, { side, keep });
  R.owner = owner;
  R.fit = best.k;
  return frameRachis(R);
}

const BENDK = (u) => 0.3 + 1.6 * u,
  DEADK = (u) => (u < 0.45 ? 1.9 : 0.3);
const KURVE = (sp, r, a) => mix(r[0], r[1], Math.pow(a, sp.pw));
const WID = (u) => (u < 0.25 ? 0.45 + 0.55 * Math.sin(u * 6.28) : 1 - 0.92 * Math.pow((u - 0.25) / 0.75, 1.5));
const WT = new Float64Array(30);
const LPROF = Float64Array.from({ length: 64 }, (_, i) =>
  Math.pow(Math.sin(Math.PI * (0.16 + 0.8 * Math.pow(i / 63, 0.85))), 0.8),
);

const PLANS = [
  [40, 8, 2],
  [30, 7, 2],
  [20, 8],
  [16, 7],
  [12, 6],
  [9, 5],
  [5.5, 4],
  [3.2, 3],
  [0, 2],
];
function planLeaflets(budget, want) {
  let [, m, across = 1] = PLANS.find((p) => budget / want >= p[0]);
  const cost = ribCost(m, across),
    nmax = Math.round(want * 1.35);
  const n = Math.min(Math.floor((budget / cost) * 0.96), nmax);
  if (n >= nmax * 0.99 && budget > n * cost * 1.2) {
    while (m < 10 && n * ribCost(m + 1, across) < budget * 0.95) m++;
  }
  return { m, across, n: Math.max(6, n) };
}

function foliage(C, R, sp, fr, budget) {
  const r = stream(C, fr.id),
    M = C.leaf,
    B = C.B,
    F = C.F,
    L = R.L,
    age = fr.age,
    dead = fr.dead,
    open = fr.open ?? 1;
  const ll = sp.ll * L * mix(1.08, 0.95, C.I) * mix(1, 0.88, C.stress),
    t0 = sp.pet;
  const want = sp.pairs * 2 * (dead ? 0.8 : 1);
  const pl = planLeaflets(budget, want),
    per = Math.max(3, Math.round(pl.n / 2)),
    m = pl.m,
    across = pl.across;
  const spacing = (L * (1 - t0)) / per;
  const thin = Math.min(sp.wid * ll, sp.wmax * mix(0.85, 1, ss(1.2, 2.6, L))),
    hw0 = Math.min(Math.max(thin, spacing * sp.cover * 0.5), thin * 1.9) * (dead ? 0.9 : 1);
  const baseCol = fr.col,
    thinK = thin / hw0;
  const frs = [];
  for (let i = 0; i <= m; i++)
    frs.push(m === 2 ? [0, 0.45, 1][i] : m === 3 ? [0, 0.28, 0.62, 1][i] : Math.pow(i / m, 1.2));
  for (let i = 0; i <= m; i++) {
    const u = frs[i];
    WT[i] = dead
      ? 0.55 + 0.5 * Math.sin(Math.PI * Math.min(0.97, 0.12 + u * 0.95))
      : m <= 3
        ? [0.6, 1.1, 0.85, 0.6][i] * (m === 2 ? 0.9 : 1)
        : WID(u);
  }
  let HW = 0;
  const wprof = (u, i) => ew[i] * HW;
  const gl = mix(sp.G[0], sp.G[1], Math.pow(age, 1.1)) * mix(1, 1.35, C.stress) * (dead ? 0.45 : 1);
  const sd = (r() * 5000) | 0,
    bunch = dead ? 1.2 : sp.bunch * mix(1.25, 1, C.care);
  let lowY = Infinity;
  for (let i = 0; i <= R.n; i += 2) lowY = Math.min(lowY, R.P[i][1]);
  const groundY = F.gnd(R.P[R.n][0], R.P[R.n][2]),
    floorY =
      lowY - ll < groundY + 0.25 || lowY - ll < C.y + 0.25
        ? Math.max(groundY, Math.min(C.y, groundY + 0.2)) + 0.02
        : undefined;
  const o = {
    m,
    fr: frs,
    F,
    owner: R.owner,
    self: !!F.hit && C.cap > 6000 && budget > 350,
    floorY,
    aniso: 0.35,
    near: false,
  };
  const ew = new Float64Array(m + 1);
  for (let i = 0; i <= m; i++) ew[i] = WT[i];
  const eo = { dw: 0.1, fl: dead ? 0.4 : sp.fl, grad: 0.12 };
  const kchance = dead ? 0.12 : 0.01 + 0.03 * age * age + 0.06 * C.stress * (1 - C.care * 0.6);
  const asym = r.range(-0.12, 0.12),
    col = [0, 0, 0],
    ex = [0, 0, 0, 0],
    D = [0, 0, 0],
    up = [0, 0, 0];
  M.col = col;
  M.ex = ex;
  for (const side of [-1, 1]) {
    let alt = 1,
      k = 0,
      lead = null,
      grp = null,
      shift = 0;
    const off = r() * 0.8;
    while (k < per) {
      const gs = Math.max(
        1,
        Math.min(per - k, Math.round(r.range(sp.grp[0], sp.grp[1]) * clamp(per / sp.pairs, 0.5, 1.2))),
      );
      const mode = r(),
        sticky = mode < sp.stick,
        splay = !sticky && mode < sp.stick + 0.35;
      const uc = (k + gs / 2) / per;
      const nz1 = noise(uc * 4.5, side * 3.1, sd) - 0.5,
        nz2 = noise(uc * 5.5, side * 7.7 + 20, sd) - 0.5,
        nz3 = noise(uc * 3.5, 40 + side, sd) - 0.5;
      alt = r() < 0.75 ? -alt : alt;
      grp = {
        ang: g3(r) * 0.08 * bunch + nz1 * 0.35 * bunch,
        dih: (alt * r.range(0.03, 0.13) + g3(r) * 0.08) * bunch + nz2 * 0.4 * bunch,
        G: clamp(1 + alt * 0.1 + g3(r) * 0.15 + nz3 * 0.55, 0.7, 1.4),
        len: 1 + g3(r) * 0.05 + nz2 * 0.16,
        tw: g3(r) * 0.35,
        sw: g3(r) * 0.1 + alt * 0.05,
        sp: r.range(0.12, 0.28),
        tone: r.range(0.95, 1.05),
        roll: g3(r) * 0.2,
      };
      lead = null;
      let first = true;
      const sq = dead ? r.range(0.6, 1) : clamp(mix(sp.gap, 0.85, (1 - thinK) * 2) * r.range(0.8, 1.3), 0.4, 1);
      shift = (r() - 0.5) * 0.5;
      for (let j = 0; j < gs; j++, k++) {
        const loc = (k + off + shift * (1 - sq) * 2 + (r() - 0.5) * 0.3 - (j - (gs - 1) / 2) * (1 - sq)) / per;
        const u = clamp(loc + 0.3 / per, 0, 0.995);
        if (r() < (dead ? 0.07 : (age > 0.6 ? 0.03 : 0.005) + C.stress * 0.06)) {
          continue;
        }
        const ru = t0 + (1 - t0) * u;
        atIn(R, ru, FO);
        const P = FO.p,
          T = FO.T,
          S = FO.S,
          N = FO.N;
        S[0] *= side;
        S[1] *= side;
        S[2] *= side;
        const rank = gs > 1 ? j / (gs - 1) - 0.5 : 0;
        let ang = mix(sp.ang[0], sp.ang[1], u) + grp.ang + (r() - 0.5) * 0.08 + (T[1] < 0 ? -T[1] * 0.25 : 0);
        let dih = mix(sp.dih[0], sp.dih[1], age) * (1 - 0.4 * u) + grp.dih + (r() - 0.5) * 0.1;
        if (sp.plumose)
          dih += sp.plumose * (j % 3 === 0 ? 0.7 : j % 3 === 1 ? -0.6 : 0.1) * (1 - 0.6 * u) * (0.6 + 0.8 * r());
        else if (splay) {
          dih += rank * 0.35 * bunch;
          ang += rank * grp.sp * bunch;
        }
        if (splay && sp.plumose) ang += rank * grp.sp;
        if (sticky && j) {
          ang += (r() - 0.5) * 0.06;
        }
        ang = clamp(ang, 0.25, 1.45) * mix(0.45, 1, open);
        if (dead) {
          ang = clamp(mix(0.85, 0.5, u) + grp.ang * 1.5 + (r() - 0.5) * 0.2, 0.3, 1.2);
          dih = 0.45 + grp.dih;
        }
        const ca = Math.cos(ang),
          sa = Math.sin(ang),
          cd = Math.cos(dih),
          sdn = Math.sin(dih);
        for (let c = 0; c < 3; c++) D[c] = T[c] * ca + (S[c] * cd + N[c] * sdn) * sa;
        let l =
          ll *
          (sp.lmin + (1 - sp.lmin) * LPROF[(u * 63) | 0]) *
          grp.len *
          r.range(0.93, 1.06) *
          (1 + side * asym * 0.5);
        const torn = !dead && age > 0.4 && r() < 0.02 + C.stress * 0.05;
        if (torn) l *= r.range(0.6, 0.85);
        if (dead) l *= r.range(0.7, 0.95);
        const lk = sp.lead * (0.6 + 0.8 * r());
        for (let c = 0; c < 3; c++) up[c] = N[c] - S[c] * sdn * 0.8 - T[c] * lk;
        const lr = l / (sp.ll * fr.L0);
        const G = gl * clamp(lr * lr * lr, 0.55, 1.3) * grp.G * r.range(0.88, 1.14) * mix(0.6, 1, open);
        const rib = sticky && !lead ? RIBS[0] : RIBS[1];
        o.L = l;
        o.G = G;
        o.curl = (r() - 0.5) * (dead ? 1.2 : 0.2);
        o.down = dead ? 0.7 + r() * 0.8 : 0.25 * mix(0.6, 1.2, age);
        o.sweep = -(grp.sw * side + (r() - 0.5) * (dead ? 0.6 : 0.12) + sp.sweep * side);
        o.twist = (grp.tw + g3(r) * sp.tw) * (dead ? 1.6 : 1) * side;
        o.gt = dead ? 0 : 1.2 * (0.5 + age);
        o.ecc = side * 0.5 * Math.sign(R.roll[Math.round(ru * R.n)] + 0.3 * side);
        o.roll = (grp.roll + (r() - 0.5) * 0.3) * side * (sp.rollk || 1);
        o.kink = 0;
        o.kinkI = -1;
        if (m >= 3 && r() < kchance) {
          o.kink = r.range(0.5, 1.1);
          o.kinkI = 1 + Math.floor(r() * (m - 1));
        }
        o.lead = lead;
        o.stick = lead ? 0.7 * clamp(0.5 + m * 0.08, 0.6, 1) : 0;
        o.gapMin = 0.5;
        o.close = 0.7;
        o.gapN = (j % 2 ? 1 : -0.5) * hw0 * 0.3;
        o.stick0 = 0.1;
        if (first && !F.open) {
          first = false;
          o.near = F.bound(P[0] + D[0] * l * 0.6, P[1] + D[1] * l * 0.4 - l * 0.2, P[2] + D[2] * l * 0.6) < l;
        }
        const bk = fr.rad * (1 - ru) * 0.6;
        flex(rib, P[0] + S[0] * bk, P[1] + S[1] * bk, P[2] + S[2] * bk, D[0], D[1], D[2], up[0], up[1], up[2], o);
        if (sticky && !lead) lead = RIBS[0];
        const v = grp.tone * r.range(0.95, 1.05);
        if (dead) {
          const s_ = straw(r, mix(0.8, 1.1, u) * (1 + (v - 1) * 2));
          col[0] = s_[0];
          col[1] = s_[1];
          col[2] = s_[2];
        } else {
          col[0] = baseCol[0] * v;
          col[1] = baseCol[1] * v;
          col[2] = baseCol[2] * v;
        }
        let dmg = 0;
        if (dead) dmg = 0.98;
        else {
          const ch = C.dmg * (0.3 + 1.6 * age * age) + (rib.touch ? 0.25 : 0) + (o.kink || torn ? 0.5 : 0);
          if (r() < ch) dmg = mix(0.22, 0.42, r()) + C.stress * 0.08;
        }
        ex[0] = dmg * 0.99;
        ex[1] = clamp(fr.matAge + (r() - 0.5) * 0.12);
        ex[2] = r();
        ex[3] = dead ? 0.5 : clamp(sp.tr + (r() - 0.5) * 0.15);
        const hw = hw0 * mix(0.5, 1, Math.min(1.05, l / ll)) * mix(0.7, 1, open) * r.range(0.9, 1.1);
        eo.w0 = fr.sway(ru);
        eo.fold = sp.fold * (dead ? 1.6 : mix(1.8, 1, open) * (1 + 0.3 * C.stress)) * r.range(0.75, 1.25);
        eo.yel = dead ? 0 : sp.yel * ss(0.5, 1, age) + C.stress * 0.15 + (u > 0.8 ? 0.05 : 0);
        eo.point = !torn;
        eo.v1 = torn ? 0.85 : 1;
        const split = !torn && !dead && m >= 5 && r() < sp.split + 0.04 * ss(0.6, 1, age);
        if (split) splitLeaf(C, rib, hw, eo, r);
        else {
          HW = hw;
          emit(B, M, rib, across, wprof, eo);
        }
      }
    }
  }
}

function splitLeaf(C, rib, hw, eo, r) {
  const m = rib.m,
    at_ = r.range(0.45, 0.75),
    sep = r.range(0.6, 1.6) * hw,
    saveU = [eo.u0, eo.u1];
  for (const s of [-1, 1]) {
    const Q = RIBS[2];
    Q.m = m;
    const sag = r() * hw * 2;
    for (let i = 0; i <= m; i++) {
      const j = i * 3,
        u = rib.f[i];
      Q.f[i] = u;
      const w = Math.max(0, (u - at_) / (1 - at_));
      const half = hw * 0.5 * WID(u),
        o_ = s * (half * 0.9 + sep * w * w);
      for (let c = 0; c < 3; c++) {
        Q.p[j + c] = rib.p[j + c] + rib.a[j + c] * o_;
        Q.t[j + c] = rib.t[j + c];
        Q.a[j + c] = rib.a[j + c];
      }
      Q.p[j + 1] -= sag * w * w;
    }
    eo.u0 = s < 0 ? 0 : 0.5;
    eo.u1 = s < 0 ? 0.5 : 1;
    emit(C.B, C.leaf, Q, 1, (u) => hw * 0.6 * Math.max(0.25, WID(u)), eo);
  }
  eo.u0 = saveU[0];
  eo.u1 = saveU[1];
}

function emitPinnate(C, sp, fr, budget) {
  const R = fr.R,
    B = C.B,
    M = C.leaf,
    r = stream(C, fr.id + 5000);
  pinnateNode(C, sp, fr.parent, R, fr.rad, fr.dead);
  B.organ();
  const segN = budget > 2500 ? 5 : budget > 700 ? 4 : 3,
    rows = Math.round(clamp(budget / 90, 5, 16));
  const P = pick(R.P, Math.min(R.n, rows) + 1),
    sc = fr.dead ? straw(r, 0.9) : sp.stem(fr.col, fr.age);
  M.ex = [fr.dead ? 3.97 : 3, fr.matAge, r(), fr.dead ? 0.5 : 0.3];
  M.ao = 0.93;
  M.col = sc;
  const t = B.tris;
  pipe(
    M,
    [fr.root, ...P],
    segN,
    (u, i) =>
      fr.rad * (i === 0 ? 1.5 : 1) * (1 - 0.88 * Math.pow(u, 0.9)) * (!fr.dead && u < 0.15 ? mix(1.5, 1, u / 0.15) : 1),
    (u, i) => {
      setw(B, M, fr.sway(clamp((i - 1) / (P.length - 1))));
      if (fr.baseCol) M.col = mix3(fr.baseCol, sc, ss(0, 0.3, u));
    },
    0.75,
    R.N[0],
  );
  foliage(C, R, sp, fr, budget - (B.tris - t));
}

function spear(C, sp, parent, p, d, L, w0, budget) {
  const B = C.B,
    M = C.leaf,
    r = C.rng;
  const R = rachis(p, Math.atan2(d[2], d[0]) + (C.rng() - 0.5), Math.min(1.45, Math.asin(clamp(d[1], -1, 0.999))), L, {
    n: 10,
    gamma: 1.5,
    bend: -0.25,
    taper: 0.4,
  });
  const owner = C.owner++;
  settle(C.F, R, 0.05, owner, { free: true });
  node(C, parent, 'frond', pick(R.P, 5), {
    up: hd(R.az + 3.14),
    w: [0.02, 0.04, 0.05, 0.04, 0.01].map((v) => v * L),
    fill: 1,
    r: [L * 0.02, L * 0.008],
  });
  B.organ();
  const col = green(C, sp.col, 0, r);
  M.col = col;
  M.ao = 0.96;
  M.ex = [0, 0.1, r(), 0.4];
  const P = pick(R.P, budget > 3000 ? 11 : 6);
  pipe(
    M,
    P,
    budget > 3000 ? 6 : 4,
    (u) => L * (sp.spear || 0.018) * Math.sin(Math.PI * (0.12 + 0.87 * u)) ** 0.7,
    (u) => setw(B, M, w0 + 0.25 * u),
    0.7,
  );
}

const occupy = (C, sp, R) => C.F.addSpine(R.P, Math.max(0.012, sp.ll * R.L * 0.1), R.owner, Math.floor(R.n * 0.35));
const mechFor = (C, sp, age, r, hand, gk) => ({
  n: C.cap > 12000 ? 16 : 12,
  gamma: clamp(KURVE(sp, sp.rG, age) * gk, 1.8, 6.2),
  bend: -KURVE(sp, sp.bend, age) * r.range(0.82, 1.18) * (1 + 0.12 * C.stress),
  taper: 0.12,
  bendK: BENDK,
  t0: sp.pet,
  aniso: 2,
  GJ: 2.2,
  wave: 0.15,
  ecc: r.sign() * r.range(0.3, 1) * sp.ecc,
  roll0: g3(r) * 0.15,
  twist0: hand * sp.twist * mix(0.5, 1.3, age) * r.range(0.6, 1.3),
  yaw0: g3(r) * 0.2,
  wph: r() * 6,
});
const liveFrond = (C, sp, r, cr, R, id, age, root, open = 1) => ({
  R,
  id,
  age,
  L0: cr.L0,
  parent: cr.parent,
  rad: R.L * sp.rr,
  col: green(C, sp.col, mix(0.15, 0.8 + 0.15 * (1 - C.care), age), r, 0.08),
  matAge: clamp(0.1 + age * 0.38 + C.stress * 0.15 + (1 - C.care) * 0.05),
  open,
  sway: (u) => cr.w + Math.min(0.52, 0.9 - cr.w) * u * (0.65 + 0.35 * u),
  wt: 1,
  root,
  baseCol: sp.base,
});
function crown(C, sp, cr) {
  const r = stream(C, cr.id),
    out = [];
  let az = cr.az0 ?? r() * TAU;
  const handed = r.sign();
  for (let i = 0; i < cr.n; i++) {
    const age = cr.n > 1 ? mix(sp.age0 || 0, 1, i / (cr.n - 1)) : 0.5;
    az += GOLD * handed + g3(r) * 0.18;
    let a = az + (cr.bias ? angd(az, cr.az0) * cr.bias : 0);
    a += angd(a, C.Laz) * 0.25 * C.lk;
    const lightward = Math.cos(angd(a, C.Laz)) * C.lk;
    const el = KURVE(sp, sp.el, age) + g3(r) * 0.08 + (C.I - 0.6) * 0.18 - lightward * 0.08;
    const L =
      cr.L *
      mix(0.92, 1.04, ss(0, 0.5, age)) *
      mix(1, 0.93, ss(0.7, 1, age)) *
      r.range(0.88, 1.07) *
      (1 + 0.08 * lightward);
    const G = (L / cr.L0) ** 3 * r.range(0.9, 1.12) * (1 + 0.2 * C.stress);
    const h = madd(cr.p, cr.axis, -cr.drop * age),
      D0 = hd(a);
    const base = madd(h, D0, cr.R * mix(0.3, 0.8, ss(0, 0.5, age)));
    const mech = mechFor(C, sp, age, r, r() < 0.75 ? handed : -handed, G);
    mech.yaw0 += angd(a, C.Laz) * 0.15 * C.lk;
    mech.twist0 += clamp(dot([Math.sin(a), 0, -Math.cos(a)], C.L) * 1.2, -1, 1) * 0.5 * sp.twist;
    if (C.inst) {
      const pr = nextProto(C, age, cr.n - i),
        got = pr && instFrond(C, pr, madd(cr.p, hd(a), cr.R * 0.45), a, L, age, lightward * -0.06);
      spend(C, got && got.pr);
      if (got) {
        for (const Q of got.Rs) occupy(C, sp, Q);
        out.push({ inst: got, parent: cr.parent, wt: 0 });
        i += pr.n - 1;
        az += GOLD * handed * (pr.n - 1);
        continue;
      }
    }
    const R = choose(
      C,
      base,
      a,
      el,
      L,
      (a2, e2, l2) => rachis(base, a2, e2, l2, { ...mech, gamma: mech.gamma * Math.max(0.6, Math.pow(l2 / L, 1.5)) }),
      sp.ll * L * 0.55,
    );
    occupy(C, sp, R);
    out.push(
      liveFrond(
        C,
        sp,
        r,
        cr,
        R,
        cr.id * 31 + i,
        age,
        madd(madd(h, cr.axis, -cr.R * 1.2), D0, cr.R * 0.3),
        i === 0 && cr.n > 8 && r() < 0.8 ? 0.6 : 1,
      ),
    );
  }
  for (let i = 0; i < cr.dead; i++) {
    az += GOLD * handed;
    const h = madd(cr.p, cr.axis, -cr.drop * 1.1),
      D0 = hd(az),
      base = madd(h, D0, cr.R * 1.1);
    const avail = h[1] - C.y;
    const L = Math.min(cr.L * r.range(0.75, 0.88), avail * 1.25);
    if (L < cr.L * 0.3) continue;
    const mech = {
        n: 14,
        gamma: r.range(3.5, 5.5),
        bend: -1.7,
        bendK: DEADK,
        taper: 0.3,
        t0: sp.pet,
        ecc: 0.2,
        GJ: 3,
        roll0: g3(r) * 0.6,
        twist0: g3(r) * 1.0,
        wave: 0.3,
        wph: r() * 6,
      },
      de = r.range(0.35, 0.7);
    const R = choose(
      C,
      base,
      az,
      de,
      L,
      (a2, e2, l2) => rachis(base, a2, de, Math.min(l2, L), mech),
      0.05 + cr.R + sp.ll * L * 0.2,
      2,
    );
    out.push({
      R,
      id: cr.id * 31 + 25 + i,
      age: 1,
      dead: true,
      L0: cr.L0,
      parent: cr.parent,
      rad: cr.L * sp.rr,
      matAge: 1,
      sway: (u) => cr.w + 0.3 * u,
      wt: 0.6,
      root: h,
    });
  }
  return out;
}
const EXT = new Map();
function extent(sp) {
  if (EXT.has(sp)) return EXT.get(sp);
  let reach = 0,
    top = 0;
  for (const age of [sp.age0 || 0, 0.35, 0.55, 0.75]) {
    const R = rachis([0, 0, 0], 0, KURVE(sp, sp.el, age), mix(0.92, 1.04, ss(0, 0.5, age)), {
      n: 14,
      gamma: KURVE(sp, sp.rG, age),
      bend: -KURVE(sp, sp.bend, age),
      taper: 0.12,
      bendK: BENDK,
      t0: sp.pet,
    });
    for (const p of R.P) {
      reach = Math.max(reach, p[0]);
      top = Math.max(top, p[1]);
    }
  }
  const e = { reach: reach * 1.06 + sp.ll * 0.45, top: top + sp.ll * 0.15 };
  EXT.set(sp, e);
  return e;
}
function emitAll(C, sp, list) {
  let left = 0;
  for (const f of list) {
    if (f.inst) {
      for (const Q of f.inst.Rs) pinnateNode(C, sp, f.parent, Q, Q.L * sp.rr, false);
      place(C, f.inst.pr, f.inst.xf);
    }
    left += f.wt;
  }
  const live = list.filter((f) => !f.inst && !f.dead),
    share = C.inst && C.inst.each;
  if (C.inst && live.length) list = [...list.filter((f) => f.dead), ...live];
  else if (C.inst) list = list.filter((f) => f.dead);
  for (const f of list) {
    const rem = C.cap - C.B.tris;
    if (rem < 60) break;
    let b = (rem / left) * f.wt;
    if (C.inst) b = Math.min(b, share * (f.dead ? (live.length ? 0.6 : 1.3) : 3.2));
    emitPinnate(C, sp, f, b);
    left -= f.wt;
  }
}

function fitTop(C, p, top, margin, slim = 0.075) {
  const t = top.slice();
  const hold = () => {
    const m = Math.max(0.05, (t[1] - p[1]) * slim),
      dx = t[0] - p[0],
      dz = t[2] - p[2],
      dh = Math.hypot(dx, dz);
    if (dh > m) {
      t[0] = p[0] + (dx / dh) * m;
      t[2] = p[2] + (dz / dh) * m;
    }
  };
  hold();
  if (C.F.open) return t;
  const low = p[1] + (top[1] - p[1]) * 0.6;
  for (let i = 0; i < 14; i++) {
    const d = C.F.raw(t[0], t[1], t[2]);
    if (d > margin) break;
    const g = C.F.grad(t[0], t[1], t[2], 0.15);
    const st = Math.min(margin - d, C.h * 0.04) + 0.01,
      below = C.F.raw(t[0], Math.max(low, t[1] - st * 1.5), t[2]);
    t[0] += g[0] * st;
    t[2] += g[2] * st;
    if (g[1] < -0.15 || below > d + 0.01) t[1] = Math.max(low, t[1] - st * (g[1] < 0 ? Math.max(0.5, -g[1]) : 0.7));
    hold();
  }
  return t;
}
const upright = (a, b) => norm_(madd(UP, norm_(sub(a, b)), 1.5));

const KENTIA = {
  col: [0.032, 0.066, 0.022],
  base: [0.055, 0.078, 0.036],
  pairs: 62,
  ll: 0.33,
  wid: 0.027,
  wmax: 0.0205,
  cover: 0.85,
  gap: 0.66,
  pet: 0.24,
  ang: [1.15, 0.6],
  dih: [0.3, 0.12],
  G: [6, 9],
  tr: 0.62,
  fl: 0.7,
  el: [1.46, 1.0],
  rG: [2.0, 5.0],
  bend: [0.95, 1.85],
  pw: 1.4,
  ecc: 0.35,
  twist: 0.55,
  rr: 0.009,
  grp: [3, 6],
  stick: 0.45,
  bunch: 1.05,
  lead: 0.4,
  lmin: 0.4,
  sweep: 0.1,
  tw: 0.3,
  fold: -0.45,
  split: 0.02,
  yel: 0.15,
  stem: (c, a) => [c[0] * 1.35, c[1] * 1.15, c[2] * 1.1],
};

function kentia(B, S) {
  const C = context(B, S, 'kentia'),
    r = C.rng,
    { h, cap } = C;
  const mat = clamp(ss(0.8, 4.5, h) * 0.75 + C.age * 0.3);
  let L = Math.min(h * mix(0.85, 0.65, mat), 3.5) * mix(1.1, 0.95, C.age);
  const L0 = L * 0.97,
    ex = extent(KENTIA);
  L = clamp(mix(L, (C.r / ex.reach) * mix(1.05, 0.95, C.age), 0.8), L * 0.72, L * 1.3);
  const trunkH = Math.max(h * 0.06, h - ex.top * L);
  const rad = clamp(0.018 + 0.0115 * h + 0.012 * C.age, 0.008, 0.1) * (h < 1 ? h : 1);
  const lean = norm_([C.L[0] * 0.12 + g3(r) * 0.02, 1, C.L[2] * 0.12 + g3(r) * 0.02]);
  const sink = Math.min(0.06, h * 0.05),
    p0 = [C.x, C.y - sink, C.z];
  const goal = fitTop(
    C,
    C.p,
    [C.x + C.off[0] + lean[0] * trunkH * 0.5, C.y + trunkH, C.z + C.off[1] + lean[2] * trunkH * 0.5],
    Math.min(0.5, L * 0.3) + rad,
  );
  const TH = goal[1] - p0[1];
  const P = trunkSpine(
    p0,
    TH,
    [g3(r) * 0.06 + (C.off[0] / h) * 0.5, 1, g3(r) * 0.06 + (C.off[1] / h) * 0.5],
    lean,
    2.5,
    10,
    goal,
  );
  P[P.length - 1][1] = goal[1];
  const tsw = (u) => 0.06 + 0 * u,
    axis = upright(P[10], P[8]),
    top = P[10];
  const tn = node(C, -1, 'stem', pick(P, 6), { r: [rad * 1.1, rad * 0.9] });
  B.organ();
  const grey = [0.092, 0.085, 0.072],
    grn = KENTIA.base;
  const tb = cap * mix(0.04, 0.1, mat);
  const tr = trunkMesh(C, P, {
    rng: stream(C, 1),
    seg: Math.round(mix(7, 16, ss(3000, 40000, cap))),
    budget: tb,
    flareN: 4,
    scar: 0.03,
    scarK: 1.15,
    lobes: 0.16 * mat,
    flareH: rad * 2.4,
    rough: 0.1,
    scarAt: (u) => (u > 0.9 ? 0.4 : 1),
    rad: (u, s) =>
      rad *
      (1.06 - 0.14 * u) *
      (1 + 0.55 * Math.exp(-Math.max(0, s - sink * 0.5) / (rad * 1.8))) *
      (1 + 0.18 * ss(0.85, 1, u)),
    spacing: (u) => (0.04 + rad * 2.2) * mix(1.15, 0.7, u),
    style: (u) => (u > 0.88 ? 3 : 1),
    moss: (u) => C.moist * 0.6 * (1 - ss(0, 0.5, u)) * C.age,
    sway: tsw,
    col: (u, s) => mix3(grey, grn, ss(0.55, 0.98, u) * 0.9 + (1 - mat) * 0.5 * (1 - ss(0.55, 0.98, u))),
  });
  if (rad > 0.035 && TH > 0.8) host(B, P, tr, 6);
  C.F.addSpine(P, rad * 1.15, -1, 0, 9);
  const nS = Math.round(clamp(cap / 2500, 4, 12)),
    sH = Math.min(rad * 4.5 + 0.03, TH * 0.8 + rad),
    sw = tsw(1);
  for (let i = 0; i < nS; i++) {
    const k = i / nS;
    sheath(
      C,
      madd(top, axis, -sH * mix(1.15, 0.5, k)),
      axis,
      i * GOLD,
      rad * 1.12 * (1.12 - 0.1 * k),
      sH * mix(0.75, 0.85, k),
      mix(1.1, 0.25, k),
      mix3([0.085, 0.068, 0.048], grn, k),
      grn,
      k < 0.4 ? 2 : 3,
      sw,
      cap > 10000 ? 4 : 2,
    );
  }
  fibres(
    C,
    madd(top, axis, -sH * 0.3),
    rad * 1.3,
    sH * 0.5,
    Math.round(((cap * 0.01) / 3) * mix(1.2, 0.5, C.care)),
    r,
    sw,
    [0.15, 0.075, 0.03],
  );
  const n = Math.round(
    clamp(mix(6.5, 14, mat) * mix(0.85, 1.08, C.I) * mix(1.05, 0.7, C.stress) + r.range(-0.5, 1.5), 5, 16),
  );
  const nMax = Math.max(5, Math.floor(cap / 350));
  const dead = Math.floor(clamp((1 - C.care) * 1.4 + C.stress * 2.5 - 0.7, 0, 3) + r() * 0.7) * (mat > 0.25 ? 1 : 0);
  spear(C, KENTIA, tn, top, norm_(madd(axis, [g3(r) * 0.05, 0.2, g3(r) * 0.05], 1)), L * 0.42, sw, cap);
  planInst(C, LIBS.kentia, Math.min(n, nMax), (cap - B.tris) / (1 + (dead * 0.6) / Math.min(n, nMax)));
  const list = crown(C, KENTIA, {
    p: madd(top, axis, rad * 0.5),
    axis,
    R: rad,
    n: C.inst ? C.inst.n : Math.min(n, nMax),
    L,
    L0: L * 0.88 + L0 * 0.1,
    w: sw,
    parent: tn,
    id: 7,
    dead,
    drop: rad * 2,
  });
  emitAll(C, KENTIA, list);
}

const ARECA = {
  col: [0.037, 0.07, 0.021],
  base: [0.058, 0.084, 0.032],
  pairs: 50,
  ll: 0.34,
  wid: 0.031,
  wmax: 0.017,
  cover: 0.95,
  gap: 0.72,
  pet: 0.2,
  ang: [0.98, 0.42],
  dih: [0.55, 0.32],
  G: [6, 10.5],
  tr: 0.62,
  fl: 0.85,
  el: [1.44, 1.05],
  rG: [2, 4.4],
  bend: [0.9, 1.7],
  pw: 1.3,
  ecc: 0.4,
  twist: 0.55,
  rr: 0.009,
  grp: [2, 4.5],
  stick: 0.35,
  bunch: 0.9,
  plumose: 0.5,
  lead: 0.55,
  lmin: 0.4,
  sweep: 0.14,
  tw: 0.5,
  fold: -0.5,
  split: 0.03,
  yel: 0.12,
  rollk: 1.4,
  age0: 0.2,
  stem: (c, a) => [0.06 + 0.012 * a, 0.08, 0.026],
};

const ARECA_V = { ...ARECA, plumose: 0, dih: [0.68, 0.42], stick: 0.5, rollk: 1.1, bunch: 0.85 };

function areca(B, S) {
  const C = context(B, S, 'areca'),
    r = C.rng,
    { h, cap } = C,
    sp = C.rng() < 0.6 ? ARECA : ARECA_V;
  const mat = clamp(ss(0.8, 4, h) * 0.7 + C.age * 0.35);
  const nc = Math.max(
    2,
    Math.min(Math.round(mix(3.5, 7, mat) * mix(1.05, 0.75, C.stress) + r()), Math.floor(cap / 900)),
  );
  const L1 = Math.min(h * 0.57, 2.1),
    ex = extent(ARECA);
  const spread = clamp(C.r - ex.reach * L1 * 0.8, h * 0.13, h * 0.3);
  let az = r() * TAU;
  const list = [],
    canes = [];
  let root = -1;
  const dead = Math.floor(clamp((1 - C.care) * 2 + C.stress * 3 - 0.8, 0, 3) + r() * 0.7);
  for (let i = 0; i < nc; i++) {
    az += GOLD + g3(r) * 0.3;
    const k = nc > 1 ? i / (nc - 1) : 0;
    const lo = mix(0.5, 0.63, mat),
      hh = h * (i ? clamp(mix(0.94, lo, k) + g3(r) * 0.05, lo - 0.04, 1) : 1);
    const L = clamp(
      Math.min(L1 * mix(1, 0.7, k), (C.r * mix(1.15, 1.05, k) - spread * 0.4) / ex.reach),
      L1 * 0.5,
      L1 * 1.3,
    );
    const TH = Math.max(0.08 * h, hh - ex.top * L);
    const out = spread * mix(i ? 0.55 : 0.15, 1.05, k) * r.range(0.75, 1.15) * clamp(TH / (h * 0.5), 0.5, 1);
    const rad = clamp(0.006 + 0.0065 * hh, 0.004, 0.035),
      d = hd(az);
    const foot = i ? Math.max(rad * 2.5, out * 0.3) : rad * 0.5,
      sink = Math.min(0.05, h * 0.04);
    const p0 = [C.x + d[0] * foot, C.y - sink, C.z + d[2] * foot];
    const goal = fitTop(
      C,
      p0,
      [p0[0] + d[0] * out + C.off[0] * (hh / h), C.y + TH, p0[2] + d[2] * out + C.off[1] * (hh / h)],
      Math.min(0.35, L * 0.3),
      mix(0.08, 0.25, k),
    );
    const tl = Math.atan2(out * 0.7, TH) * 1.25;
    const P = trunkSpine(
      p0,
      Math.hypot(goal[1] - p0[1], out),
      [d[0] * Math.sin(tl), Math.cos(tl), d[2] * Math.sin(tl)],
      norm_([C.L[0] * 0.25, 1, C.L[2] * 0.25]),
      1.8,
      8,
      goal,
    );
    const sy = (goal[1] - p0[1]) / Math.max(1e-3, P[8][1] - p0[1]);
    for (let j = 1; j <= 8; j++) P[j][1] = p0[1] + (P[j][1] - p0[1]) * sy;
    const id = node(C, root, 'stem', pick(P, 5), { r: [rad * 1.1, rad * 0.85] });
    if (root < 0) root = id;
    B.organ();
    const swk = 0.22 * ss(0.3, 2.5, TH),
      sway = (u) => swk * u * u,
      old = (1 - k) * 0.6 + C.age * 0.4;
    const cane = mix3([0.08, 0.09, 0.042], [0.1, 0.092, 0.07], old),
      shaft = ARECA.base,
      cu = clamp(1 - (L * 0.22) / TH, 0.55, 0.85);
    const tr = trunkMesh(C, P, {
      rng: stream(C, 20 + i),
      seg: Math.round(mix(5, 10, ss(3000, 35000, cap))),
      budget: (cap * 0.1) / nc,
      scar: 0.07,
      scarK: 1.35,
      lobes: 0.08,
      flareH: rad * 2,
      rough: 0.04,
      flareN: cap > 12000 ? 2 : 0,
      scarAt: (u) => (u > cu ? 0.2 : 1),
      rad: (u, s) =>
        rad *
        (1.05 - 0.2 * u) *
        (1 + 0.35 * Math.exp(-s / (rad * 2))) *
        (1 + 0.22 * ss(cu, cu + 0.04, u) * (1 - ss(0.93, 1, u) * 0.8)),
      spacing: (u) => (u > cu ? ((1 - cu) * TH) / 3 + 0.01 : rad * 5 + 0.03),
      style: (u) => (u > cu ? 3 : 1),
      moss: (u) => C.moist * 0.4 * (1 - ss(0, 0.3, u)) * old,
      sway,
      col: (u, s) => mix3(mix3([0.085, 0.072, 0.055], cane, ss(0.03, 0.3, s)), shaft, ss(cu - 0.25, cu, u)),
    });
    if (rad > 0.022 && TH > 1.2 && i < 3) host(B, P, tr, 5);
    C.F.addSpine(P, rad * 1.5, -1, 1, 7);
    const axis = upright(P[8], P[6]);
    const nf = Math.round(clamp(mix(3.5, 6, 1 - k * 0.5) * mix(0.85, 1.1, C.I) * mix(1.05, 0.7, C.stress), 3, 7));
    canes.push({
      p: P[8],
      axis,
      R: rad,
      n: nf,
      L,
      L0: L * 0.97,
      w: sway(1),
      parent: id,
      id: 40 + i,
      az0: az,
      bias: i ? 0.35 : 0.1,
      dead: (i > 0 && i <= dead) || (nc <= 2 && i < dead) ? 1 : 0,
      drop: rad * 3,
      i,
    });
  }
  const nf0 = canes.reduce((s, c) => s + c.n, 0),
    nd0 = canes.reduce((s, c) => s + c.dead, 0),
    I = planInst(C, LIBS.areca, nf0, ((cap - B.tris - 80) * nf0) / (nf0 + nd0 * 0.6));
  if (I) {
    let want = 0,
      have = 0;
    const g = I.T[I.t][1];
    for (const c of canes) {
      want += c.n * I.k;
      c.n = Math.max(2, Math.round((want - have) / g) * g);
      have += c.n;
    }
    I.nLeft = have;
    I.each = I.left / have;
  }
  for (const c of canes) {
    B.bind(c.parent);
    if (c.i < 2) {
      spear(C, ARECA, c.parent, c.p, norm_(madd(c.axis, hd(c.az0), 0.15)), c.L * 0.36, c.w, 0);
    }
    list.push(...crown(C, sp, c));
  }
  emitAll(C, sp, list);
}

const TIERS = new Map();
const OPEN = { open: true, gnd: () => -100 };

function protoCtx(seed, stiff, worn) {
  const m = new Mesh(2048),
    stress = worn ? 0.55 : 0.15,
    B = {
      phase: 0,
      stiff,
      var: 0,
      tint: [1, 1, 1],
      get tris() {
        return m.ni / 3;
      },
      node: () => 0,
      organ() {
        B.var = (hash(seed, 4) - 0.5) * 0.12;
      },
    };
  m.wind = [0, 0, 0, stiff];
  return {
    B,
    cap: 20000,
    y: -100,
    I: 0.65,
    stress,
    care: 0.3,
    seed,
    nodes: 0,
    F: OPEN,
    leaf: m,
    dmg: 0.08 + 0.16 * stress,
  };
}
function hull(m) {
  const best = new Map(),
    D = m.d;
  let ext = 1e-3;
  for (let i = 0; i < m.n; i++)
    ext = Math.max(ext, Math.abs(D[i * 20]), Math.abs(D[i * 20 + 1]), Math.abs(D[i * 20 + 2]));
  for (let i = 0; i < m.n; i++) {
    const o = i * 20,
      x = D[o],
      y = D[o + 1],
      z = D[o + 2],
      k =
        Math.floor((x / ext) * 4) + 8 + (Math.floor((y / ext) * 3.5) + 8) * 32 + (Math.floor((z / ext) * 4) + 8) * 1024,
      s = x * x + y * y + z * z,
      b = best.get(k);
    if (!b || s > b[3]) best.set(k, [x, y, z, s]);
  }
  return [...best.values()];
}
const xfD = (X_, p) => norm_([0, 4, 8].map((i) => X_[i] * p[0] + X_[i + 1] * p[1] + X_[i + 2] * p[2]));
const xfP = (X_, p) => [0, 4, 8].map((i) => X_[i] * p[0] + X_[i + 1] * p[1] + X_[i + 2] * p[2] + X_[i + 3]);
function xform(p, az, pitch, roll, s, sw = 1, sy = 1) {
  const A = [Math.cos(az) * Math.cos(pitch), Math.sin(pitch), Math.sin(az) * Math.cos(pitch)],
    Z = rotateAxis([-Math.sin(az), 0, Math.cos(az)], A, roll);
  return X.basis(scale(A, s), scale(cross(Z, A), s * sy), scale(Z, s * sw), p);
}
function fits(C, pr, xf) {
  const F = C.F,
    pts = pr.hull;
  let low = 1e9;
  const g0 = Math.max(F.gnd(xf[3], xf[11]), C.y) + 0.03;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      y = xf[4] * p[0] + xf[5] * p[1] + xf[6] * p[2] + xf[7];
    if (y < low) low = y;
    if (!F.open) {
      const x = xf[0] * p[0] + xf[1] * p[1] + xf[2] * p[2] + xf[3],
        z = xf[8] * p[0] + xf[9] * p[1] + xf[10] * p[2] + xf[11];
      if (F.bound(x, y, z) < 0.1 && F.d(x, y, z) < 0.04) return false;
    }
  }
  if (low < g0) return false;
  if (low < g0 + 0.4)
    for (let i = 0; i < pts.length; i += 2) {
      const q = xfP(xf, pts[i]);
      if (q[1] < g0 + 0.4 && q[1] < F.gnd(q[0], q[2]) + 0.03) return false;
    }
  return true;
}

const LIBS = {
  kentia: {
    name: 'kentia',
    thin: 0.82,
    rich: 2.1,
    tiers: [
      [750, 1],
      [1750, 1],
    ],
  },
  areca: {
    name: 'areca',
    thin: 0.72,
    rich: 1.8,
    worn: 1,
    tiers: [
      [515, 2],
      [560, 1],
    ],
  },
  fanpalm: {
    name: 'fanpalm',
    thin: 0.7,
    rich: 1.6,
    worn: 1,
    soak: 1.1,
    tiers: [
      [515, 1],
      [900, 1],
    ],
  },
};
const eachOf = (T, i) => (T[i][0] / T[i][1]) * 0.98;
function tierOf(spec, t) {
  const key = spec.name + t;
  let T = TIERS.get(key);
  if (T) return T;
  const [cost, n] = spec.tiers[t],
    kk = 5 - (spec.worn || 0);
  T = [];
  for (let i = 0; i < 5; i++) {
    const pr = spec.make(i, cost, 977 * (t + 1) + i * 131 + spec.name.length * 17, t, n, kk, i >= kk);
    Object.assign(pr, { key: `palmmech-${spec.name}-${t}-${i}`, tris: pr.m.tris, hull: hull(pr.m), n, worn: i >= kk });
    T.push(pr);
  }
  TIERS.set(key, T);
  return T;
}
function planInst(C, spec, n, budget) {
  const each = budget / n,
    T = spec.tiers,
    E = (i) => eachOf(T, i),
    mixable = T[0][1] === 1;
  if (
    typeof C.B.inst !== 'function' ||
    C.B.site ||
    each > E(1) * spec.rich * 1.02 ||
    each < E(0) * 0.56 ||
    C.stress > 0.75
  )
    return null;
  let t = 0,
    m = n,
    bs = 1e9;
  for (let i = 0; i < 2; i++) {
    const e = E(i),
      mm = Math.round(clamp(budget / e, Math.min(n, Math.max(5, n * spec.thin)), n * 1.25));
    if (budget / mm < e * 0.92) continue;
    const s = Math.abs(Math.log(mm / n)) + Math.max(0, Math.log(budget / mm / e)) * (!i && mixable ? 0.5 : 1.2);
    if (s < bs) {
      bs = s;
      t = i;
      m = mm;
    }
  }
  if (bs > 1e8) return null;
  return (C.inst = {
    spec,
    T,
    t,
    n: m,
    k: m / n,
    fill: clamp(Math.sqrt(n / m), 0.95, 1.15),
    share: 0.5 * ss(0.4, 0.8, C.stress),
    owed: 0.4 + hash(C.seed, 2) * 0.5,
    bias: hash(C.seed, 8),
    each: budget / m,
    left: budget,
    nLeft: m,
    solo: 0,
    soak: E(t) * (spec.soak || 1.3),
    used: new Map(),
    r: stream(C, 777),
  });
}
function nextProto(C, age, room = 9) {
  const I = C.inst,
    T = I.T,
    per = I.left / Math.max(1, I.nLeft);
  let t = I.t;
  if (T[t][1] > room || per < eachOf(T, t) * 0.75) return null;
  if (!t && T[0][1] === 1) {
    const f = (per - eachOf(T, 0)) / (eachOf(T, 1) - eachOf(T, 0));
    I.bias = (I.bias + 0.618) % 1;
    if (I.nLeft <= 1 ? f > 0.5 : I.bias < f) t = 1;
  }
  I.owed += I.share;
  if (I.owed > 1) {
    I.owed -= 1;
    return null;
  }
  const e = eachOf(T, t),
    over = I.left - e * I.nLeft;
  if (
    per > e * 1.1 &&
    (t || T[0][1] > 1) &&
    over > Math.max(e * 0.5, I.left * 0.06) &&
    (over / I.soak > I.nLeft * 0.5 - 0.5 || I.r() < 0.4)
  ) {
    I.solo = e + Math.min(I.soak, over);
    return null;
  }
  let best,
    bs = 1e9;
  for (const pr of tierOf(I.spec, t)) {
    const s =
      Math.abs(pr.age - age) * 2.2 +
      (I.used.get(pr) || 0) * 0.1 +
      (pr === I.last ? 0.3 : 0) +
      I.r() * 0.2 +
      (pr.worn ? 0.7 - C.stress * 1.8 - (1 - C.care) * 0.3 : 0);
    if (s < bs) {
      bs = s;
      best = pr;
    }
  }
  return best;
}
function spend(C, pr) {
  const I = C.inst;
  if (pr) {
    I.used.set(pr, (I.used.get(pr) || 0) + 1);
    I.last = pr;
    I.left -= pr.tris;
    I.nLeft -= pr.n;
    return;
  }
  I.left -= I.solo || I.left / Math.max(1, I.nLeft);
  I.nLeft--;
  I.solo = 0;
}
const place = (C, pr, xf) => C.B.inst(pr.key, (m) => m.add(pr.m), xf, { tint: C.inst.r() });
const pinnateMaker = (spp, L, w, stiff) => (i, cost, seed, t, n, kk, worn) => {
  const sp = spp[(i + t) % spp.length],
    C = protoCtx(seed * 7919 + 1, stiff, worn),
    r = makeRng(seed),
    hand = (i + t) % 2 ? 1 : -1;
  const age = worn ? 0.85 : mix((sp.age0 || 0) + 0.1, 0.9, (i + (t ? 0.2 : -0.2) * (i > 0 && i < kk - 1)) / (kk - 1)),
    parts = [],
    budget = cost * (worn ? 1.06 : 1.04),
    cr = { L0: L * 0.97, w, parent: 0 };
  for (let j = 0; j < n; j++) {
    const ag = j ? mix(age, age > 0.6 ? 0.28 : 0.92, 0.75) : age,
      az = j * GOLD * hand,
      base = [Math.cos(az) * L * 0.012, -L * 0.03 * ag, Math.sin(az) * L * 0.012];
    const R = frameRachis(
      rachis(base, az, KURVE(sp, sp.el, ag), L * (j ? 0.92 : 1), mechFor(C, sp, ag, r, hand, r.range(0.9, 1.1))),
    );
    emitPinnate(
      C,
      sp,
      liveFrond(C, sp, r, cr, R, 3 + j, ag, [0, base[1] - L * 0.04, 0]),
      (budget - C.B.tris) / (n - j),
    );
    parts.push(R);
  }
  return { m: C.leaf, age, L, parts };
};
LIBS.kentia.make = pinnateMaker([KENTIA], 2.0, 0.06, 0.6);
LIBS.areca.make = pinnateMaker([ARECA, ARECA_V], 1.15, 0.18, 0.45);

function instFrond(C, pr, base, a, L, age, slope) {
  const r = C.inst.r,
    F = C.F,
    s = L / pr.L;
  const pitch = slope + clamp((pr.age - age) * 0.8, -0.12, 0.12) + (C.I - 0.6) * 0.12 + g3(r) * 0.05;
  let xf = xform(
    base,
    a,
    pitch,
    g3(r) * 0.09,
    s * mix(1, 0.94, C.stress),
    r.range(0.9, 1.1) * C.inst.fill,
    r.range(0.9, 1.1),
  );
  if (!fits(C, pr, xf)) {
    const G = F.open ? [0, 0, 1] : F.sgrad(base[0], base[1] + 0.1, base[2]),
      turn = angd(a, Math.atan2(G[2], G[0]));
    xf = null;
    for (const [tf, k] of F.open ? RETRY0 : RETRY) {
      const q = xform(base, a + turn * tf, pitch, 0, s * k);
      if (fits(C, pr, q)) {
        xf = q;
        break;
      }
    }
    if (!xf) return null;
  }
  const k = Math.sqrt(xf[0] ** 2 + xf[4] ** 2 + xf[8] ** 2);
  return {
    pr,
    xf,
    Rs: pr.parts.map((R) => ({
      P: R.P.map((p) => xfP(xf, p)),
      n: R.n,
      L: R.L * k,
      up: xfD(xf, R.N[R.n >> 1]),
      owner: C.owner++,
    })),
  };
}
const RETRY0 = [[0, 0.9]],
  RETRY = [
    [0, 0.9],
    [0.3, 0.95],
    [0.5, 0.88],
  ];
function pinnateNode(C, sp, parent, R, rad, dead) {
  const pts = pick(R.P, 7),
    ll = sp.ll * R.L;
  const w = pts.map((_, i) => {
    const u = i / 6;
    return u < sp.pet - 0.05
      ? 0.01
      : ll * 0.75 * Math.sin(Math.PI * clamp(((u - sp.pet) / (1 - sp.pet)) * 0.85 + 0.12));
  });
  node(C, parent, 'frond', pts, { up: R.up || R.N[R.n >> 1], w, fill: dead ? 0.3 : 0.6, r: [rad, rad * 0.2] });
}

const FAN = { col: [0.032, 0.066, 0.026], tr: 0.6, spear: 0.024 };

function fanFrame(R, roll, pitch, L, p = R.P[R.n]) {
  let T = R.T[R.n],
    S = cross(UP, T);
  S = len_(S) < 0.05 ? [Math.sin(R.az), 0, -Math.cos(R.az)] : norm_(S);
  const N0 = cross(T, rotateAxis(S, T, roll)),
    want = norm_(madd(madd(N0, L, 0.6), UP, 0.1));
  T = norm_(madd(madd(T, N0, -pitch), UP, -0.15));
  let N = norm_(madd(want, T, -dot(want, T)));
  if (len_(N) < 0.5) N = N0;
  return { p, T, S: cross(N, T), N };
}
function fanShape(C, r, age, dead) {
  return {
    col: green(C, FAN.col, mix(0.15, 0.85, age), r, 0.08),
    matAge: dead ? 1 : clamp(0.1 + age * 0.35 + C.stress * 0.15),
    span: dead ? 3.8 : r.range(4.8, 5.2),
    split: dead ? 0.5 : mix(0.56, 0.48, age) * r.range(0.94, 1.06),
    cup: dead ? 0 : mix(0.45, 0.25, age),
    bow: r.range(0.55, 0.85),
    vfold: dead ? -0.55 : r.range(0.2, 0.42) * mix(0.7, 1.2, age),
  };
}
const fanMech = (G, age, dead) => ({
  n: 12,
  gamma: G * 0.4,
  tip: G * (dead ? 0.3 : 0.15),
  bend: dead ? -1.4 : -mix(0.05, 0.3, age),
  taper: 0.55,
  t0: 1,
});

function fanStalk(C, fr, budget) {
  const B = C.B,
    M = C.leaf,
    r = stream(C, fr.id),
    R = fr.R,
    rad = fr.rad,
    dead = fr.dead;
  const { p: H, T, N } = fr.fm;
  const tip = madd(madd(H, T, rad * 0.9), N, -rad * 0.2);
  node(C, fr.parent, 'frond', [...pick(R.P, 4), tip], {
    up: N,
    w: [0.01, 0.02, 0.03, rad * 0.8, rad * 0.3],
    fill: 0.85,
    r: [fr.pr, fr.pr * 0.5],
  });
  B.organ();
  const w1 = fr.w1;
  const sc = dead ? straw(r, 0.9) : [fr.col[0] * 1.25, fr.col[1] * 1.1, fr.col[2] * 1.1];
  M.col = sc;
  M.ao = 0.93;
  M.ex = [dead ? 3.97 : 3, fr.matAge, r(), 0.3];
  pipe(
    M,
    [fr.root, ...pick(R.P, budget > 1000 ? 8 : 5), madd(H, T, rad * 0.05)],
    budget > 1500 ? 5 : budget > 500 ? 4 : 3,
    (u) => (u === 1 ? (dead ? fr.pr * 0.6 : rad * 0.045) : fr.pr * mix(1.35, 0.8, u)),
    (u) => setw(B, M, mix(fr.w0, w1, u * u)),
    0.6,
    N,
  );
}

function emitFan(C, fr, budget) {
  const B = C.B,
    M = C.leaf,
    F = C.F,
    r = stream(C, fr.id + 900),
    R = fr.R,
    rad = fr.rad,
    age = fr.age,
    dead = fr.dead;
  const { p: H, T, S, N } = fr.fm,
    tStart = B.tris,
    w1 = fr.w1;
  if (!fr.blade) fanStalk(C, fr, budget);
  const left = (budget - (B.tris - tStart)) * 0.97;
  const [, nf, nx] = FANLOD.find((l) => left > l[0]),
    vee = left > 312,
    rows = nf + nx,
    segCost = (vee ? 2 : 1) * (2 * rows - 2);
  const ns = Math.round(clamp(Math.floor(left / segCost), 8, (dead ? 26 : 44) * (vee ? 1 : 1.1)));
  const span = fr.span,
    split = fr.split,
    sd = (r() * 1000) | 0,
    rndF = r(),
    cup = fr.cup,
    bow = fr.bow,
    vf = fr.vfold;
  const Gf = mix(1.5, 3.5, age) * (dead ? 0.5 : 1),
    Gx = mix(4.5, 9, age) * (1 + 0.35 * C.stress) * (dead ? 0.45 : 1) * clamp((rad / fr.rad0) ** 3, 0.6, 1.5);
  const near = !F.open && F.bound(H[0] + T[0] * rad * 0.4, H[1], H[2] + T[2] * rad * 0.4) < rad * 1.1;
  const gy = F.gnd(H[0], H[2]),
    floorY = H[1] - rad * 1.1 < gy ? gy + 0.02 : undefined;
  const xfr = XFR[nx] || Array.from({ length: nx + 1 }, (_, i) => i / nx),
    ffr = FFR[nf - 1];
  const rays = [],
    fo = { m: nf, fr: ffr, F, near, floorY, aniso: 0 },
    depth = dead ? 0.9 : 0.8;
  const pitchW = span / ns;
  for (let k = 0; k <= ns; k++) {
    const x = 1 - (k / ns) * 2,
      a = (x * span) / 2,
      ca = Math.cos(a),
      sa = Math.sin(a),
      as = Math.abs(sa);
    const o0 = [0, 0, 0],
      D = [0, 0, 0],
      un = [0, 0, 0],
      lift = cup * (0.6 + 0.8 * as) - vf * as;
    for (let c = 0; c < 3; c++) {
      const rr = T[c] * ca + S[c] * sa;
      o0[c] = H[c] + rr * (dead ? 0.02 : 0.04) * rad;
      D[c] = rr + N[c] * lift;
      un[c] = N[c] - rr * lift;
    }
    const Lr = rad * mix(1.0, 0.72, Math.abs(x * x * x)),
      Lf = Lr * clamp(split * (0.85 + 0.3 * noise((k / ns) * 9, 7, sd)), 0.3, 0.72);
    const Q = RIBS[3];
    fo.L = Lf;
    fo.G = Gf;
    fo.curl = bow * (0.55 * as - 0.25 * Math.max(0, ca) + 0.2);
    flex(Q, o0[0], o0[1], o0[2], D[0], D[1], D[2], un[0], un[1], un[2], fo);
    const e = nf * 3,
      pts = Q.p.slice(0, e + 3);
    if (!vee) {
      const sg = k % 2 ? 1 : -1;
      for (let i = 1; i <= nf; i++) {
        const j = i * 3,
          h = sg * Lf * ffr[i] * pitchW * depth * 0.5;
        pts[j] += (Q.a[j + 1] * Q.t[j + 2] - Q.a[j + 2] * Q.t[j + 1]) * h;
        pts[j + 1] += (Q.a[j + 2] * Q.t[j] - Q.a[j] * Q.t[j + 2]) * h;
        pts[j + 2] += (Q.a[j] * Q.t[j + 1] - Q.a[j + 1] * Q.t[j]) * h;
      }
    }
    rays.push({ x, Lr, Lf, pts, d: [Q.t[e], Q.t[e + 1], Q.t[e + 2]] });
  }
  const o = {
    m: nx,
    fr: xfr,
    down: dead ? 0.4 : mix(0.2, 0.4, age) * (0.4 + 0.6 * Math.abs(N[1])),
    F,
    owner: R.owner,
    self: !!F.hit,
    near,
    floorY,
    aniso: 0.15,
  };
  const ph = B.phase,
    st = clamp(B.stiff + B.var),
    yel = dead ? 0 : 0.08 * ss(0.6, 1, age) + C.stress * 0.1;
  const G = GRID;
  let alt = 1,
    gY = 0,
    grpLeft = 0,
    gG = 1,
    gL = 1,
    gC = 0,
    gTw = 0,
    gS = 0,
    lead = null,
    sticky = false,
    jn = 0,
    gTone = 1;
  const col = [0, 0, 0],
    ex = [0, 0, 0, 0];
  M.ex = ex;
  M.col = col;
  const e = nf * 3,
    mid = [0, 0, 0];
  for (let k = 0; k < ns; k++) {
    if (grpLeft <= 0) {
      grpLeft = r.int(2, 5);
      alt = r() < 0.7 ? -alt : alt;
      gY = alt * r.range(0.03, 0.12);
      const nzv = noise((k / ns) * 7, 3, sd) - 0.5;
      gG = clamp(1 + alt * 0.12 + g3(r) * 0.2 + nzv * 0.9, 0.65, 1.5);
      gL = 1 + g3(r) * 0.045 + nzv * 0.12;
      gC = g3(r) * 0.16;
      gTw = g3(r) * 0.45;
      gS = g3(r) * 0.12;
      sticky = r() < 0.5;
      lead = null;
      jn = 0;
      gTone = r.range(0.96, 1.04);
    }
    grpLeft--;
    const A_ = rays[k],
      B_ = rays[k + 1],
      A1 = A_.pts,
      B1 = B_.pts,
      Lf = (A_.Lf + B_.Lf) / 2,
      Lx = Math.max(Lf * 0.3, ((A_.Lr + B_.Lr) / 2) * gL * r.range(0.96, 1.04) - Lf);
    for (let c = 0; c < 3; c++) mid[c] = (A1[e + c] + B1[e + c]) / 2;
    const edge = [B1[e] - A1[e], B1[e + 1] - A1[e + 1], B1[e + 2] - A1[e + 2]],
      hwe = len_(edge) / 2 || 1e-4,
      e0 = scale(edge, 0.5 / hwe);
    const D = norm_(madd(add(A_.d, B_.d), e0, gY + (r() - 0.5) * 0.06)),
      upv = norm_(cross(e0, D));
    const rib = sticky && !lead ? RIBS[0] : RIBS[1];
    o.L = Lx;
    o.G = Gx * clamp((Lx / (fr.rad0 * 0.5)) ** 2, 0.55, 1.4) * gG * r.range(0.93, 1.07);
    o.curl = (dead ? 0.6 + gC * 2 : -0.15) * (0.5 + 0.5 * Math.abs(A_.x)) + gC;
    o.sweep = gS * (dead ? 3 : 1) + (r() - 0.5) * 0.06;
    o.twist = (gTw + g3(r) * 0.25) * (dead ? 1.8 : 1) * (vee ? 1 : 0.6);
    o.gt = vee ? 0.5 : 0.8;
    o.ecc = vee ? A_.x * 0.5 : 0;
    o.kink = 0;
    o.kinkI = -1;
    if (nx >= 3 && r() < 0.008 + 0.015 * age + 0.04 * C.stress) {
      o.kink = r.range(0.4, 0.7);
      o.kinkI = 1 + Math.floor(r() * (nx - 2));
    }
    o.lead = lead;
    o.stick = 0.6;
    o.stick0 = 0.2;
    o.close = 0.6;
    o.gapMin = 0.55;
    o.gapN = hwe * 0.3 * (jn % 2);
    flex(rib, mid[0], mid[1], mid[2], D[0], D[1], D[2], upv[0], upv[1], upv[2], o);
    if (sticky && !lead) lead = RIBS[0];
    jn++;
    const base = dead ? straw(r) : [fr.col[0] * gTone, fr.col[1] * gTone, fr.col[2] * gTone];
    let dmg = dead ? 0.98 : 0;
    if (!dead && r() < C.dmg * (0.15 + 1.1 * age * age) + (rib.touch ? 0.12 : 0)) dmg = r.range(0.18, 0.32);
    ex[0] = dmg * 0.99;
    ex[1] = fr.matAge;
    ex[2] = (rndF + r() * 0.25) % 1;
    ex[3] = dead ? 0.5 : FAN.tr + (gTone - 1) * 2;
    for (let i = 0; i <= rows; i++) {
      const g = i * 11;
      let mx,
        my,
        mz,
        wx,
        wy,
        wz,
        hw,
        u = 0,
        v,
        tx,
        ty,
        tz;
      if (i <= nf) {
        const j = i * 3;
        mx = (A1[j] + B1[j]) / 2;
        my = (A1[j + 1] + B1[j + 1]) / 2;
        mz = (A1[j + 2] + B1[j + 2]) / 2;
        wx = B1[j] - A1[j];
        wy = B1[j + 1] - A1[j + 1];
        wz = B1[j + 2] - A1[j + 2];
        const l = Math.sqrt(wx * wx + wy * wy + wz * wz) || 1e-6;
        hw = l / 2;
        wx /= l;
        wy /= l;
        wz /= l;
        const j2 = Math.min(i, nf - 1) * 3;
        tx = A1[j2 + 3] + B1[j2 + 3] - A1[j2] - B1[j2];
        ty = A1[j2 + 4] + B1[j2 + 4] - A1[j2 + 1] - B1[j2 + 1];
        tz = A1[j2 + 5] + B1[j2 + 5] - A1[j2 + 2] - B1[j2 + 2];
        v = ffr[i] * Lf;
      } else {
        const j = (i - nf) * 3;
        u = rib.f[i - nf];
        mx = rib.p[j];
        my = rib.p[j + 1];
        mz = rib.p[j + 2];
        tx = rib.t[j];
        ty = rib.t[j + 1];
        tz = rib.t[j + 2];
        hw = hwe * (0.96 - 0.55 * Math.pow(u, 1.5)) * (dead ? 0.85 : 1);
        wx = rib.a[j];
        wy = rib.a[j + 1];
        wz = rib.a[j + 2];
        v = Lf + u * Lx;
      }
      let nxv = wy * tz - wz * ty,
        nyv = wz * tx - wx * tz,
        nzv = wx * ty - wy * tx;
      const l = Math.sqrt(nxv * nxv + nyv * nyv + nzv * nzv) || 1;
      const dp = vee ? (hw * depth * (i > nf ? 0.8 - 0.3 * u : 1) * 0.5) / l : 0,
        ox = nxv * dp,
        oy = nyv * dp,
        oz = nzv * dp;
      G[g] = mx - wx * hw + ox;
      G[g + 1] = my - wy * hw + oy;
      G[g + 2] = mz - wz * hw + oz;
      G[g + 3] = mx - ox;
      G[g + 4] = my - oy;
      G[g + 5] = mz - oz;
      G[g + 6] = mx + wx * hw + ox;
      G[g + 7] = my + wy * hw + oy;
      G[g + 8] = mz + wz * hw + oz;
      G[g + 9] = v / (Lf + Lx);
      G[g + 10] = u;
    }
    const put = (g, s, nx_, ny_, nz_, tu, low) => {
      const v = G[g + 9],
        yy = yel * v * v,
        sh = low ? 0.86 : 1.08;
      col[0] = base[0] * sh * (1 + yy);
      col[1] = base[1] * sh * (1 + 0.25 * yy);
      col[2] = base[2] * sh;
      M.ao = Math.min(1, (low ? 0.86 : 0.94) + v * 0.08);
      M.wind[0] = Math.min(1, w1 + 0.25 * v);
      M.wind[1] = ph;
      M.wind[2] = 0.35 * G[g + 10] * G[g + 10];
      M.wind[3] = st;
      return M.v(G[g + s], G[g + s + 1], G[g + s + 2], nx_, ny_, nz_, tu, v);
    };
    const sv = M.n,
      si = M.ni;
    let apex = 0,
      tipV = 0;
    for (let h = 0; h < (vee ? 2 : 1); h++) {
      const s0 = h * 3,
        s1 = vee ? s0 + 3 : 6,
        t0 = vee ? h * 0.5 : 0,
        t1 = vee ? t0 + 0.5 : 1,
        lo0 = vee ? h === 1 : k % 2 === 0,
        b0 = h ? M.n - 1 : M.n;
      for (let i = 0; i <= rows; i++) {
        const g = i * 11,
          gg = Math.min(rows - 1, Math.max(1, i)) * 11,
          gp = Math.max(0, i - 1) * 11,
          gn = Math.min(rows, i + 1) * 11,
          end = i === 0 || i === rows;
        if (end && h) continue;
        const w1_ = gg + (end ? 6 : s1);
        const wx = G[w1_] - G[gg + s0],
          wy = G[w1_ + 1] - G[gg + s0 + 1],
          wz = G[w1_ + 2] - G[gg + s0 + 2],
          tx = G[gn + 3] - G[gp + 3],
          ty = G[gn + 4] - G[gp + 4],
          tz = G[gn + 5] - G[gp + 5];
        let a = wy * tz - wz * ty,
          b = wz * tx - wx * tz,
          c = wx * ty - wy * tx;
        const l = Math.sqrt(a * a + b * b + c * c) || 1;
        a /= l;
        b /= l;
        c /= l;
        if (end) {
          const id = put(g, 3, a, b, c, vee ? 0.3 : 0.5, false);
          if (i === 0) apex = id;
          else tipV = id;
        } else {
          put(g, s0, a, b, c, t0, lo0);
          put(g, s1, a, b, c, t1, !lo0);
        }
      }
      M.tri(b0 + 2, apex, b0 + 1);
      for (let i = 1; i < rows - 1; i++) {
        const a = b0 + 1 + (i - 1) * 2;
        M.tri(a, a + 1, a + 3);
        M.tri(a, a + 3, a + 2);
      }
      const a = b0 + 1 + (rows - 2) * 2;
      M.tri(a, a + 1, tipV);
    }
    fixNormals(M, sv, si);
  }
  M.wind = [0, ph, 0, st];
}
const FANLOD = [
  [1368, 3, 7],
  [1020, 3, 5],
  [832, 2, 5],
  [520, 2, 4],
  [416, 2, 3],
  [312, 1, 3],
  [208, 2, 3],
  [96, 1, 3],
  [-1e9, 1, 2],
];
const XFR = { 3: [0, 0.3, 0.7, 1], 4: [0, 0.22, 0.48, 0.76, 1] },
  FFR = [
    [0, 1],
    [0, 0.6, 1],
    [0, 1 / 3, 2 / 3, 1],
  ];
const GRID = new Float64Array(11 * 16);
function spreadFan(R, list, rad, n) {
  if (!list.length) return R;
  const o = R.P[0],
    e = R.P[R.n],
    x = e[0] - o[0],
    y = e[1] - o[1],
    z = e[2] - o[2],
    dh = Math.sqrt(x * x + z * z) || 1e-3;
  let best = 1e9,
    ba = 0,
    bs = 0;
  const want = mix(0.88, 0.64, ss(8, 20, n));
  for (const [da, sh] of SPREAD) {
    const c = Math.cos(da),
      s = Math.sin(da),
      k = (dh + rad * 0.35) / dh;
    const px = o[0] + (x * c - z * s) * k,
      py = o[1] + y + sh * dh,
      pz = o[2] + (x * s + z * c) * k;
    let cost = Math.abs(da) * 0.4 + sh * 1.2;
    for (const f of list) {
      const q = f.ctr,
        d = Math.sqrt((q[0] - px) ** 2 + ((q[1] - py) * 1.3) ** 2 + (q[2] - pz) ** 2) / (rad + f.rad);
      if (d < want) cost += (want - d) ** 2 * 8;
    }
    if (cost < best) {
      best = cost;
      ba = da;
      bs = sh;
    }
    if (cost === 0) break;
  }
  if (ba || bs) {
    R.P = turned(R, ba, 1, bs).P;
    R.az += ba;
  }
  return R;
}
const SPREAD = [
  [0, 0],
  [0.15, 0],
  [-0.15, 0],
  [0.3, 0],
  [-0.3, 0],
  [0, 0.15],
  [0.25, 0.15],
  [-0.25, 0.15],
  [0.45, 0],
  [-0.45, 0],
];

LIBS.fanpalm.make = (i, cost, seed, t, n, kk, worn) => {
  const age = worn ? 0.8 : (i + 0.5 + t * 0.3) / (kk + 0.3),
    C = protoCtx(seed * 7919 + 3, 0.55, worn),
    r = makeRng(seed),
    rad = 0.55;
  const Q = frameRachis(rachis([0, 0, 0], 0, mix(1.38, 0.8, age), 1, fanMech(mix(2, 4.2, age), age, false))),
    fm = fanFrame(Q, g3(r) * 0.5, mix(0.45, 0.4, age) + (r() - 0.5) * 0.2, UP, [0, 0, 0]);
  emitFan(
    C,
    { R: Q, fm, blade: true, id: 5, age, rad, rad0: rad, w1: 0.42, ...fanShape(C, r, age, false) },
    cost * 1.03,
  );
  return { m: C.leaf, age, L: rad, T: fm.T, N: fm.N };
};

function fanpalm(B, S) {
  const C = context(B, S, 'fanpalm'),
    r = C.rng,
    { h, cap } = C;
  const mat = clamp(ss(0.5, 3.5, h) * 0.7 + C.age * 0.3);
  const reach = C.r,
    crad = Math.min(reach * 0.47, h * 0.26, 0.9);
  const pet = Math.max(crad * 0.8, Math.min((reach - crad * 0.95) / 0.75, h * 0.36, 1.5));
  const crownUp = pet * 0.85 * 0.97 + crad * 0.7;
  const trunkH = Math.max(h * 0.04, h - crownUp);
  const rad = Math.max(
    0.012,
    Math.min(clamp(0.02 + 0.03 * h + 0.015 * C.age, 0.015, 0.14), 0.025 + trunkH * 0.22, crad * 0.22),
  );
  const sink = Math.min(0.07, h * 0.06),
    p0 = [C.x, C.y - sink, C.z];
  const goal = fitTop(
    C,
    C.p,
    [C.x + C.off[0] + C.L[0] * 0.06 * trunkH, C.y + trunkH, C.z + C.off[1] + C.L[2] * 0.06 * trunkH],
    crad * 0.7 + rad,
  );
  const TH = goal[1] - p0[1];
  const P = trunkSpine(p0, TH, [g3(r) * 0.05, 1, g3(r) * 0.05], [C.L[0] * 0.1, 1, C.L[2] * 0.1], 2, 8, goal),
    axis = upright(P[8], P[6]),
    top = P[8];
  const tsw = (u) => 0.05 * u * u * ss(0.5, 2, TH),
    tn = node(C, -1, 'stem', pick(P, 5), { r: [rad * 1.1, rad * 0.95] });
  B.organ();
  const brown = [0.092, 0.076, 0.06],
    fib = [0.1, 0.074, 0.052],
    cover = mix(0.75, 0.25, clamp(mat * 0.6 + C.care * 0.5));
  const tr = trunkMesh(C, P, {
    rng: stream(C, 1),
    seg: Math.round(mix(7, 16, ss(1500, 20000, cap))),
    budget: cap * 0.08,
    flareN: 4,
    scar: 0.03,
    scarK: 0.88,
    lobes: 0.14,
    flareH: rad * 1.2,
    rough: 0.1,
    scarAt: (u) => (u > 1 - cover ? 1.6 : 0.7),
    rad: (u, s) =>
      rad *
      (1.05 - 0.1 * u) *
      (1 + 0.4 * Math.exp(-s / (rad * 1.3))) *
      (1 + 0.15 * ss(0.9 - cover, 1.15 - cover, u)) *
      mix(1, 0.7, ss(0.93, 1, u)),
    spacing: (u) => rad * 0.8 + 0.02,
    style: (u) => (u > 1 - cover ? 2 : 1),
    moss: (u) => C.moist * 0.6 * (1 - ss(0, 0.5, u)) * C.age,
    sway: tsw,
    col: (u) => mix3(brown, fib, ss(1 - cover - 0.1, 1 - cover + 0.1, u)),
  });
  if (rad > 0.045 && TH > 0.5) host(B, P, tr, 5);
  C.F.addSpine(P, rad * 1.2, -1, 0, 7);
  const sw = tsw(1),
    nS = Math.round(clamp(Math.min(cap / (cap > 6000 ? 350 : 250), 6 + ((TH * cover) / rad) * 9), 5, 60)),
    hi = cap > 6000;
  B.bind(tn);
  for (let i = 0; i < nS; i++) {
    const k = i / nS,
      u = mix(1 - cover * 0.95, 0.93, k + (r() - 0.5) / nS),
      b = tr.at(u),
      ax = norm_(sub(tr.at(Math.min(1, u + 0.1)), tr.at(u - 0.1))),
      rr = tr.rad(u);
    const ln = Math.min(rad * r.range(1.0, 1.6) * mix(0.7, 1.15, k), TH * 0.8 + rad),
      a = i * GOLD + (r() - 0.5) * 0.3;
    boot(
      C,
      b,
      ax,
      a,
      rr,
      ln,
      r.range(0.65, 0.9),
      mix(0.15, 0.4, k) * r.range(0.7, 1.3),
      scale(mix3(fib, [0.07, 0.075, 0.045], ss(0.7, 1, k)), r.range(0.8, 1.2)),
      tsw(u),
      r(),
      hi,
    );
  }
  fibres(
    C,
    madd(top, axis, -rad * 0.8),
    rad * 1.25,
    rad * 2,
    Math.round(((cap * 0.012) / 3) * mix(1.3, 0.5, C.care)),
    r,
    sw,
    [0.14, 0.07, 0.028],
  );
  spear(C, FAN, tn, top, norm_(add(axis, [0.03, 0, 0.02])), (pet + crad * 0.4) * 0.8, sw, cap);
  const n0 = mix(8, 17, mat) * mix(0.85, 1.1, C.I) * mix(1.05, 0.7, C.stress) + r() * 2;
  const n = Math.round(clamp(n0, 6, Math.max(6, Math.min(20, cap / 420))));
  const ndead =
    trunkH > Math.max(0.5, crad * 1.8)
      ? Math.floor(clamp((1 - C.care) * 3 + C.stress * 3 - 1.5, 0, 4) * mix(0.4, 1, mat) + r() * 0.6)
      : 0;
  const list = [],
    handed = r.sign();
  let az = r() * TAU;
  const I = planInst(C, LIBS.fanpalm, n, (cap - B.tris) / (1 + (ndead * 0.6) / n) - n * 50),
    nf = I ? Math.min(22, I.n) : n;
  for (let i = 0; i < nf + ndead; i++) {
    const dead = i >= nf,
      age = dead ? 1 : (i + 0.5) / nf;
    az += GOLD * handed + g3(r) * 0.2;
    const a = az + angd(az, C.Laz) * 0.3 * C.lk,
      lw = Math.cos(angd(a, C.Laz)) * C.lk;
    const L =
        (dead ? Math.min(pet * 0.6, TH * 0.45) : pet) *
        mix(0.85, 1.05, ss(0, 0.5, age)) *
        r.range(0.88, 1.1) *
        (1 + 0.1 * lw),
      Rb = crad * mix(0.8, 1, ss(0, 0.3, age)) * r.range(0.92, 1.08) * (dead ? 0.9 : 1);
    const el = dead ? 0.5 : mix(1.38, 0.8, age) + g3(r) * 0.12 + (C.I - 0.6) * 0.25;
    const G = dead ? 5 : clamp(mix(2, 4.2, age) * (L / pet) ** 3 * (1 + 0.3 * C.stress), 1, 8);
    const h0 = madd(top, axis, -rad * 1.5 * age - (dead ? rad * 0.8 : 0)),
      d0 = hd(a),
      base = madd(h0, d0, rad * mix(0.3, 0.9, age));
    const mech = { ...fanMech(G, age, dead), yaw0: g3(r) * 0.15, GJ: 2, ecc: g3(r) * 0.6, roll0: g3(r) * 0.2 };
    const make = (a2, e2, l2) => {
      const Q = rachis(base, a2, e2, l2, mech);
      return a2 === a && e2 === el && l2 === L && !dead ? spreadFan(Q, list, Rb, nf) : Q;
    };
    const R = choose(C, base, a, el, L, make, Rb * 0.75, dead ? 2 : 0.2);
    const k = R.fit,
      Rb2 = Rb * mix(0.65, 1, k) * (1 - 0.1 * C.stress);
    let fm = fanFrame(R, R.roll[R.n], dead ? 0.1 : mix(0.45, 0.4, age) + (hash(i, 9, C.seed) - 0.5) * 0.25, C.L),
      inst = null;
    const pr = I && !dead ? nextProto(C, age) : null,
      T = fm.T;
    if (pr) {
      const e0 = Math.asin(clamp(pr.T[1], -1, 1)),
        e1 = Math.asin(clamp(T[1], -1, 1));
      const yaw = Math.atan2(T[2], T[0]),
        dp = clamp((e1 - e0) * 0.6, -0.25, 0.3),
        s = (Rb2 / pr.L) * Math.min(1.12, Math.max(1, I.fill));
      const rl = clamp(-dot([Math.sin(yaw), 0, -Math.cos(yaw)], C.L) * 0.5, -0.35, 0.35) + g3(I.r) * 0.12;
      for (const k2 of [1, 0.88]) {
        let xf = xform(
          fm.p,
          yaw - Math.atan2(pr.T[2], pr.T[0]),
          dp,
          k2 < 1 ? 0 : rl,
          s * k2,
          k2 < 1 ? 1 : I.r.range(0.94, 1.06),
        );
        if (fits(C, pr, xf)) {
          const T2 = xfD(xf, pr.T),
            N2 = xfD(xf, pr.N);
          fm = { p: fm.p, T: T2, S: norm_(cross(N2, T2)), N: N2 };
          inst = { pr, xf };
          break;
        }
      }
    }
    if (I && !dead) spend(C, inst && inst.pr);
    const { T: T2, N: N2 } = fm;
    C.F.addSpine(R.P, Math.max(0.02, Rb2 * 0.1), R.owner, 4);
    C.F.addBody(
      fm.p[0] + T2[0] * Rb2 * 0.35 - N2[0] * Rb2 * 0.1,
      fm.p[1] + T2[1] * Rb2 * 0.35 - Rb2 * 0.1,
      fm.p[2] + T2[2] * Rb2 * 0.35 - N2[2] * Rb2 * 0.1,
      Rb2 * 0.28,
      R.owner,
    );
    list.push({
      R,
      fm,
      inst,
      ctr: madd(fm.p, fm.T, Rb2 * 0.35),
      id: 100 + i,
      age,
      dead,
      rad: Rb2,
      rad0: crad,
      pr: Rb2 * (dead ? 0.022 : 0.027),
      w0: sw,
      w1: inst ? 0.42 : sw + 0.4,
      parent: tn,
      root: madd(h0, axis, -rad * 0.8),
      ...fanShape(C, r, age, dead),
      wt: inst ? 0 : dead ? 0.6 : 1,
    });
  }
  for (const f of list)
    if (f.inst) {
      fanStalk(C, f, f.inst.pr.tris + 50);
      place(C, f.inst.pr, f.inst.xf);
    }
  let left = list.reduce((s, f) => s + f.wt, 0);
  for (const f of list) {
    if (f.inst) continue;
    const rem = cap - B.tris;
    if (rem < 50) break;
    emitFan(C, f, I && f.dead ? Math.min((rem / left) * f.wt, 500) : (rem / left) * f.wt);
    left -= f.wt;
  }
}

export const CATALOG = {
  fanpalm: { kind: 'palm', stiff: 0.55, build: fanpalm },
  kentia: { kind: 'palm', stiff: 0.6, build: kentia },
  areca: { kind: 'palm', stiff: 0.45, build: areca },
};
