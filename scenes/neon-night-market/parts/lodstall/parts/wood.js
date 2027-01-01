const TAU = Math.PI * 2;
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const fr = (x) => x - Math.floor(x);
const mix = (a, b, t) => a + (b - a) * t;
function rng(seed) {
  let s = Math.imul((seed | 0) ^ 0x9e3779b9, 2654435761) >>> 0 || 1;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return f;
}
export function bakeLayers() {
  return [];
}

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add3 = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]),
  nrm3 = (a) => {
    const l = len3(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
const EYE = [-0.6, 1.5, -2.2];
const STRIDE = 96;

const VIEWS = [
  [[2, 1.5, -2.2], [-1.45, 1.3, -3.6], 0.4],
  [[-1.5, 1.4, -0.9], [-1.5, 0.95, -3.6], 0.75],
  [[0.68, 1.78, -2.71], [-1.26, 1.2, -3.58], 0.434],
  [[-1.01, 2.02, -1.43], [-1.48, 1.17, -3.3], 0.307],
];

function measure(S, P) {
  const { F, I } = S,
    T = [],
    vs = new Set();
  let area = 0,
    area2 = 0;
  for (const t of P.tris) {
    const a = I[t * 3],
      b = I[t * 3 + 1],
      c = I[t * 3 + 2],
      A = a * 14,
      B = b * 14,
      C = c * 14;
    const e1 = [F[B] - F[A], F[B + 1] - F[A + 1], F[B + 2] - F[A + 2]],
      e2 = [F[C] - F[A], F[C + 1] - F[A + 1], F[C + 2] - F[A + 2]];
    const n = crs(e1, e2),
      l = len3(n);
    if (l < 1e-10) continue;
    const du1 = F[B + 4] - F[A + 4],
      dv1 = F[B + 5] - F[A + 5],
      du2 = F[C + 4] - F[A + 4],
      dv2 = F[C + 5] - F[A + 5],
      det = du1 * dv2 - du2 * dv1;
    let tg = null,
      bt = null;
    if (Math.abs(det) > 1e-11) {
      tg = [0, 1, 2].map((i) => (e1[i] * dv2 - e2[i] * dv1) / det);
      bt = [0, 1, 2].map((i) => (e2[i] * du1 - e1[i] * du2) / det);
    }
    const lmax = Math.max(
      dot3(e1, e1),
      dot3(e2, e2),
      (e1[0] - e2[0]) ** 2 + (e1[1] - e2[1]) ** 2 + (e1[2] - e2[2]) ** 2,
    );
    area2 += lmax;
    T.push({
      t,
      a,
      b,
      c,
      n: mul3(n, 1 / l),
      w: l / 2,
      l2: lmax,
      tg,
      bt,
      m: [(F[A] + F[B] + F[C]) / 3, (F[A + 1] + F[B + 1] + F[C + 1]) / 3, (F[A + 2] + F[B + 2] + F[C + 2]) / 3],
    });
    area += l / 2;
    vs.add(a);
    vs.add(b);
    vs.add(c);
  }
  P.T = T;
  P.A = area;
  P.A2 = area2;
  P.V = [...vs];
  return P;
}

function domAxis(list) {
  let best = null,
    bw = 0;
  for (const [d, w] of list)
    if (w > bw) {
      bw = w;
      best = d;
    }
  if (!best) return null;
  let ax = nrm3(best);
  for (let it = 0; it < 2; it++) {
    let s = [0, 0, 0];
    for (const [d, w] of list) {
      const k = dot3(d, ax);
      if (Math.abs(k) > 0.9) s = add3(s, d, k > 0 ? w : -w);
    }
    if (len3(s) > 0) ax = nrm3(s);
  }
  return ax;
}
function frame(S, P, away) {
  const tl = P.T.filter((q) => q.tg && len3(q.tg) > 0.3 && len3(q.tg) < 3).map((q) => [nrm3(q.tg), q.w]);
  let X = domAxis(tl);
  if (!X) return null;
  const nl = P.T.filter((q) => Math.abs(dot3(q.n, X)) < 0.3).map((q) => [q.n, q.w]);
  let Z = domAxis(nl);
  if (!Z) return null;
  Z = nrm3(add3(Z, X, -dot3(Z, X)));
  let Y = crs(Z, X);
  const ext = (ax) => {
    let lo = 1e9,
      hi = -1e9;
    for (const v of P.V) {
      const s = dot3(S.pos(v), ax);
      if (s < lo) lo = s;
      if (s > hi) hi = s;
    }
    return [lo, hi];
  };
  let ex = ext(X),
    ey = ext(Y),
    ez = ext(Z);
  if (ez[1] - ez[0] > (ey[1] - ey[0]) * 1.05) {
    const t = Y;
    Y = mul3(Z, -1);
    Z = t;
    [ey, ez] = [ext(Y), ext(Z)];
  }
  const toEye = nrm3(sub3(EYE, P.c));
  const face = (ax) => (Math.abs(ax[1]) > 0.7 ? ax[1] : dot3(ax, toEye));
  if (face(Z) < 0) {
    Z = mul3(Z, -1);
    Y = mul3(Y, -1);
    [ey, ez] = [ext(Y), ext(Z)];
  }
  if ((away ? -dot3(Y, nrm3(sub3(away, P.c))) : face(Y)) < 0) {
    Y = mul3(Y, -1);
    X = mul3(X, -1);
    [ex, ey] = [ext(X), ext(Y)];
  }
  const c = add3(add3(mul3(X, (ex[0] + ex[1]) / 2), Y, (ey[0] + ey[1]) / 2), Z, (ez[0] + ez[1]) / 2);
  const e = [(ex[1] - ex[0]) / 2, (ey[1] - ey[0]) / 2, (ez[1] - ez[0]) / 2];
  const loc = (p) => {
    const d = sub3(p, c);
    return [dot3(d, X), dot3(d, Y), dot3(d, Z)];
  };
  let box = 0;
  for (const q of P.T)
    if (Math.max(Math.abs(dot3(q.n, X)), Math.abs(dot3(q.n, Y)), Math.abs(dot3(q.n, Z))) > 0.97) box += q.w;
  const B = { X, Y, Z, c, e, loc, box: box / P.A, bow: [0, 0], ch: 0 };
  const NB = 8,
    sl = Array.from({ length: NB }, () => [1e9, -1e9, 1e9, -1e9]);
  const L = P.V.map((v) => loc(S.pos(v)));
  for (const l of L) {
    const s = sl[Math.max(0, Math.min(NB - 1, Math.floor(((l[0] / (e[0] || 1)) * 0.5 + 0.5) * NB)))];
    s[0] = Math.min(s[0], l[1]);
    s[1] = Math.max(s[1], l[1]);
    s[2] = Math.min(s[2], l[2]);
    s[3] = Math.max(s[3], l[2]);
  }
  if (e[0] > 0.1)
    for (let k = 0; k < 2; k++) {
      let num = 0,
        den = 0,
        cnt = 0;
      const mids = [];
      sl.forEach((s, i) => {
        if (s[1] < s[0]) return;
        const t = (i + 0.5) / NB;
        mids.push([Math.sin(t * Math.PI), (s[k * 2] + s[k * 2 + 1]) / 2, (s[k * 2 + 1] - s[k * 2]) / 2]);
      });
      if (mids.length < 6 || mids.some((m) => m[2] < e[k + 1] * 0.8)) continue;
      const ms = mids.reduce((a, m) => a + m[0], 0) / mids.length,
        mm_ = mids.reduce((a, m) => a + m[1], 0) / mids.length;
      for (const m of mids) {
        num += (m[0] - ms) * (m[1] - mm_);
        den += (m[0] - ms) ** 2;
        cnt++;
      }
      const b = den > 1e-6 ? num / den : 0;
      if (Math.abs(b) < 0.012 && Math.abs(b) > 0.0004) {
        B.bow[k] = b;
        B['o' + k] = mm_ - b * ms;
      }
    }
  const unb = (l) => {
    const s = Math.sin(sat((l[0] / e[0]) * 0.5 + 0.5) * Math.PI);
    return [l[0], l[1] - B.bow[0] * s - (B.o0 || 0), l[2] - B.bow[1] * s - (B.o1 || 0)];
  };
  if (B.bow[0] || B.bow[1]) {
    let my = 0,
      mz = 0;
    for (const l of L) {
      const u = unb(l);
      my = Math.max(my, Math.abs(u[1]));
      mz = Math.max(mz, Math.abs(u[2]));
    }
    B.c = add3(add3(c, Y, B.o0 || 0), Z, B.o1 || 0);
    B.e = [e[0], my, mz];
    B.loc = (p) => {
      const d = sub3(p, B.c);
      return unb([dot3(d, X), dot3(d, Y), dot3(d, Z)]);
    };
    B.o0 = B.o1 = 0;
  }
  let chs = 0,
    chn = 0;
  for (const q of P.T) {
    const a = Math.abs(dot3(q.n, Y)),
      b = Math.abs(dot3(q.n, Z));
    if (a > 0.5 && b > 0.5 && a < 0.87) {
      const l = B.loc(q.m);
      chs += (B.e[1] - Math.abs(l[1]) + B.e[2] - Math.abs(l[2])) * q.w;
      chn += q.w;
    }
  }
  B.ch = chn > 0 ? Math.min(0.012, chs / chn) : 0;
  return B;
}
const CAMS = VIEWS.map(([p, t, fov]) => {
  const f = nrm3(sub3(t, p)),
    r = nrm3(crs(f, [0, 1, 0]));
  return { p, f, r, u: crs(r, f), k: Math.tan(fov / 2) };
});

function seen(p) {
  let s = 0;
  for (const C of CAMS) {
    const d = sub3(p, C.p),
      z = dot3(d, C.f);
    if (z < 0.2) continue;
    const m = Math.max(Math.abs(dot3(d, C.r)), Math.abs(dot3(d, C.u))) / (z * C.k);
    if (m < 1.05) s += (1 - ss(0.85, 1.05, m)) * Math.min(2, 0.002 / ((z * C.k) / 540));
  }
  return s;
}

function axisOf(S, P) {
  const tl = P.T.filter((q) => q.tg && len3(q.tg) > 0.3 && len3(q.tg) < 3).map((q) => [nrm3(q.tg), q.w]);
  const tw = tl.reduce((s, q) => s + q[1], 0);
  const X = domAxis(tl);
  let along = 0;
  if (X) for (const [d, w] of tl) if (Math.abs(dot3(d, X)) > 0.9) along += w;
  const nullAx = (L) => {
    const m = [0, 0, 0, 0, 0, 0];
    for (const [[x, y, z], w] of L) {
      m[0] += x * x * w;
      m[1] += x * y * w;
      m[2] += x * z * w;
      m[3] += y * y * w;
      m[4] += y * z * w;
      m[5] += z * z * w;
    }
    const Mx = (v) => [
      m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
      m[1] * v[0] + m[3] * v[1] + m[4] * v[2],
      m[2] * v[0] + m[4] * v[1] + m[5] * v[2],
    ];
    const tr = m[0] + m[3] + m[5] || 1;
    let best = null,
      bv = 1e9;
    for (const s0 of [
      [0.1, 1, 0.05],
      [1, 0.1, 0.05],
      [0.05, 0.1, 1],
    ]) {
      let ax = nrm3(s0);
      for (let i = 0; i < 30; i++) ax = nrm3(add3(mul3(ax, tr), Mx(ax), -1));
      const v = dot3(ax, Mx(ax)) / tr;
      if (v < bv) {
        bv = v;
        best = ax;
      }
    }
    return [best, bv];
  };
  const [ax, flat] = nullAx(tl.length ? tl : P.T.map((q) => [q.n, q.w]));
  return { X, straight: tw > 0 ? along / tw : 0, ax, flat };
}

function splitBySeed(S, P) {
  const G = new Map();
  for (const t of P.tris) {
    const s = S.seed(S.v(t));
    let g = G.get(s);
    if (!g) G.set(s, (g = []));
    g.push(t);
  }
  return G.size > 1 ? [...G.values()].flatMap((g) => S.pieces(g)) : [P];
}

function occupancy(S, list) {
  const { F, I, U } = S,
    CELL = 0.02;
  const G = list.map((B) => {
    const nx = Math.max(2, Math.ceil((B.e[0] * 2) / CELL)),
      ny = Math.max(2, Math.ceil((B.e[1] * 2) / CELL));
    const top = add3(B.c, B.Z, B.e[2]),
      R = Math.hypot(B.e[0], B.e[1]);
    return { B, nx, ny, top, R, g: new Uint8Array(nx * ny) };
  });
  if (!G.length) return [];
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const o of G)
    for (let a = 0; a < 3; a++) {
      const r = a === 1 ? 0.08 : o.R;
      lo[a] = Math.min(lo[a], o.top[a] - r);
      hi[a] = Math.max(hi[a], o.top[a] + r);
    }
  const wood = S.MAT.wood;
  for (const c of S.chunks) {
    if (c.far || c.kind === 2 || c.kind === 6 || [0, 1, 2].some((a) => c.hi[a] < lo[a] || c.o[a] > hi[a])) continue;
    const near = G.filter(
      (o) =>
        c.hi[1] > o.top[1] &&
        c.o[1] < o.top[1] + 0.06 &&
        c.hi[0] > o.top[0] - o.R &&
        c.o[0] < o.top[0] + o.R &&
        c.hi[2] > o.top[2] - o.R &&
        c.o[2] < o.top[2] + o.R,
    );
    if (!near.length) continue;
    const pack = c.kind >= 3;
    if (!pack && c.obj !== undefined && /scrap/i.test(((S.H.loose || [])[c.obj] || {}).key || '')) continue;
    const step = c.ni > 150000 ? 9 : 3;
    for (let i = c.i0, end = c.i0 + c.ni; i < end; i += step) {
      const v = I[i] * 14,
        y = F[v + 1];
      if (y < lo[1] || y > hi[1]) continue;
      const x = F[v],
        z = F[v + 2];
      if (x < lo[0] || x > hi[0] || z < lo[2] || z > hi[2]) continue;
      const m = U[v + 6] >>> 24;
      if (!pack && (m >= 60 || m === wood)) continue;
      for (const o of near) {
        const dy = y - o.top[1];
        if (dy < -0.01 || dy > 0.07) continue;
        const B = o.B,
          dx = x - B.c[0],
          ey = y - B.c[1],
          dz = z - B.c[2];
        const lz = dx * B.Z[0] + ey * B.Z[1] + dz * B.Z[2] - B.e[2];
        if (lz < (pack ? 0.001 : 0.004) || lz > 0.05) continue;
        const lx = dx * B.X[0] + ey * B.X[1] + dz * B.X[2],
          ly = dx * B.Y[0] + ey * B.Y[1] + dz * B.Y[2];
        const a = Math.floor(((lx / B.e[0]) * 0.5 + 0.5) * o.nx),
          b = Math.floor(((ly / B.e[1]) * 0.5 + 0.5) * o.ny);
        if (a >= 0 && b >= 0 && a < o.nx && b < o.ny) o.g[b * o.nx + a] = 1;
      }
    }
  }
  return G.map(({ nx, ny, g }) => {
    const f = g.slice();
    const span = (n, get) => {
      let last = -99;
      const out = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        if (get(i)) {
          if (i - last <= 12) for (let k = last + 1; k < i; k++) out[k] = 1;
          last = i;
        }
      }
      return out;
    };
    const rx = new Uint8Array(nx * ny),
      ry = new Uint8Array(nx * ny);
    for (let b = 0; b < ny; b++) {
      const s = span(nx, (a) => g[b * nx + a]);
      for (let a = 0; a < nx; a++) rx[b * nx + a] = s[a];
    }
    for (let a = 0; a < nx; a++) {
      const s = span(ny, (b) => g[b * nx + a]);
      for (let b = 0; b < ny; b++) ry[b * nx + a] = s[b];
    }
    for (let i = 0; i < f.length; i++) if (rx[i] && ry[i]) f[i] = 1;
    const big = new Uint8Array(nx * ny);
    for (let b = 0; b < ny; b++)
      for (let a = 0; a < nx; a++) {
        if (!f[b * nx + a]) continue;
        let c = 0,
          t = 0;
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            const x = a + i,
              y = b + j;
            if (x >= 0 && y >= 0 && x < nx && y < ny) {
              t++;
              c += f[y * nx + x];
            }
          }
        if (c >= t * 0.6) big[b * nx + a] = 1;
      }
    const out = new Float32Array(nx * ny);
    for (let b = 0; b < ny; b++)
      for (let a = 0; a < nx; a++) {
        let d = 4;
        for (let j = -3; j <= 3; j++)
          for (let i = -3; i <= 3; i++) {
            const x = a + i,
              y = b + j;
            if (x >= 0 && y >= 0 && x < nx && y < ny && big[y * nx + x]) d = Math.min(d, Math.hypot(i, j));
          }
        out[b * nx + a] = sat((d - 0.8) / 2.6);
      }
    return { nx, ny, v: out, f: big };
  });
}

function roomAround(S, c, ax, T1, T2, lo, hi, r0, r1, n, skip) {
  const { F, I, U } = S,
    out = new Float32Array(n).fill(r1),
    R = r1 + Math.max(Math.abs(lo), Math.abs(hi));
  for (const ch of S.chunks) {
    if (ch.far || ch.kind === 2 || ch.kind === 6 || [0, 1, 2].some((a) => ch.hi[a] < c[a] - R || ch.o[a] > c[a] + R))
      continue;
    const step = ch.ni > 150000 ? 9 : 3;
    for (let i = ch.i0, end = ch.i0 + ch.ni; i < end; i += step) {
      const v = I[i] * 14,
        dx = F[v] - c[0],
        dy = F[v + 1] - c[1],
        dz = F[v + 2] - c[2];
      if (Math.abs(dx) > R || Math.abs(dy) > R || Math.abs(dz) > R) continue;
      const s = dx * ax[0] + dy * ax[1] + dz * ax[2];
      if (s < lo || s > hi) continue;
      const a = dx * T1[0] + dy * T1[1] + dz * T1[2],
        b = dx * T2[0] + dy * T2[1] + dz * T2[2],
        r = Math.hypot(a, b);
      if (r < r0 || r > r1) continue;
      if (skip(U[v + 6] >>> 24, ((U[v + 8] >>> 16) & 255) / 255)) continue;
      const k = Math.min(n - 1, Math.floor((Math.atan2(b, a) / TAU + 0.5) * n));
      if (r < out[k]) out[k] = r;
    }
  }
  return out;
}
const PLANS = new WeakMap();
function plan(S) {
  let pl = PLANS.get(S);
  if (pl) return pl;
  const groups = [],
    rec = [],
    extra = [];
  const O = (S.opts && S.opts.wood) || {};
  const gain = O.gain ?? 1,
    dens = O.dens ?? 1;
  const KEY = S.key || [-0.9, 1.9, -4.4];
  const record = (arr) => {
    const i = rec.length / STRIDE;
    for (let k = 0; k < STRIDE; k++) rec.push(arr[k] || 0);
    return i;
  };
  const fac = (len, s) => {
    const x = len / s;
    return x <= 1.11 ? 1 : 2 ** Math.min(4, Math.ceil(Math.log2(x) - 0.15));
  };
  const fit = (L, want) => {
    let A = 0;
    const n = L.length,
      ls = new Float32Array(n),
      ms = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      A += L[i].w;
      let l = Math.sqrt(L[i].l2),
        m = 1;
      while (l > want * 15) {
        l /= 2;
        m *= 3;
      }
      ls[i] = l;
      ms[i] = m;
    }
    const goal = (A * 2.3) / (want * want);
    let best = want,
      be = 1e9;
    for (let k = 1; k < 3.2; k *= 1.12) {
      const s = want * k;
      let c = 0;
      for (let i = 0; i < n; i++) {
        const f = fac(ls[i], s);
        c += ms[i] * f * f;
      }
      const er = Math.abs(Math.log(c / goal));
      if (er < be) {
        be = er;
        best = s;
      }
      if (c < goal) break;
    }
    return best;
  };
  const add = ({ T, fixed, ...g }) => {
    if (!T.length) return;
    const G = {
      broad: true,
      whole: false,
      cell: 0.3,
      g0: [0, 0, 0, 0],
      g1: [0, 0, 0, 0],
      smooth: 0,
      fade: 0,
      shadow: 1,
      bump: 1,
      at: [10, 2.5],
      levels: 3,
      domain: 'wood' + groups.length,
      ...g,
    };
    const want = g.edge * dens,
      s = fixed ? fixed * dens : fit(T, want),
      g0 = G.g0.slice();
    g0[3] = want / s;
    groups.push({ ...G, g0, tris: T.map((q) => q.t), edge: s });
  };
  const get = (m) =>
    S.pieces(S.tris([m]))
      .flatMap((P) => (P.sway > 0 ? [] : splitBySeed(S, P)))
      .map((P) => measure(S, P))
      .filter((P) => P.A > 0);
  const tiles = get('tile');
  for (const P of tiles) {
    P.n = domAxis(P.T.map((q) => [q.n, q.w]));
    P.d = dot3(P.n, P.c);
  }
  const tapes = S.pieces(S.tris(['tape', 'label'])).filter((P) => Math.max(...P.size) < 0.3 && P.tris.length < 100);
  const wood = get('wood'),
    boards = [],
    skins = [];
  for (const P of wood) {
    if (P.A < 0.01) continue;
    const onL = S.onTop([P.c[0], P.hi[1], P.c[2]]);
    const B = frame(S, P, onL && onL.on === 'ledge' ? S.H.burner : null);
    if (!B || B.box < 0.55 || B.e[0] < 0.04 || B.e[1] < 0.008 || (P.tris.length > 500 && P.A < 0.05)) continue;
    if (B.e[2] < 0.002) {
      if (B.Z[1] > 0.7 && P.T.reduce((s, q) => s + q.n[1] * q.w, 0) < 0) {
        B.P = P;
        skins.push(B);
        continue;
      }
    }
    P.B = B;
    boards.push(P);
  }
  const flats = boards.filter(
    (P) => P.B.Z[1] > 0.8 && P.B.c[1] > 0.6 && P.B.e[1] > 0.04 && P.B.e[2] <= 0.03 && P.B.c[2] > -5.3,
  );
  occupancy(
    S,
    flats.map((P) => P.B),
  ).forEach((o, i) => (flats[i].occ = o));
  const order = (P) => {
    let n = 0;
    for (const Q of boards) {
      if (Q === P || Math.abs(dot3(Q.B.X, P.B.X)) < 0.95) continue;
      const l = P.B.loc(Q.B.c);
      if (Math.abs(l[0]) < P.B.e[0] && Math.abs(l[2]) < 0.03 && l[1] > 0 && l[1] < 1) n++;
    }
    return n;
  };
  for (const P of boards) {
    const B = P.B,
      e = B.e,
      horiz = B.Z[1] > 0.8,
      post = Math.abs(B.X[1]) > 0.8;
    const nb = [0, 0],
      ends = [0, 0];
    for (const Q of boards) {
      if (Q === P) continue;
      const l = B.loc(Q.B.c);
      if (Math.abs(dot3(Q.B.X, B.X)) > 0.95) {
        if (
          Math.abs(l[0]) < e[0] &&
          Math.abs(l[2]) < e[2] + Q.B.e[2] &&
          Math.abs(Math.abs(l[1]) - e[1] - Q.B.e[1]) < 0.02
        )
          nb[l[1] > 0 ? 0 : 1] = 1;
      } else if (!post)
        for (let k = 0; k < 2; k++) {
          const m = Q.B.loc(add3(B.c, B.X, (k ? 1 : -1) * (e[0] + 0.005)));
          if ([0, 1, 2].every((a) => Math.abs(m[a]) < Q.B.e[a] + 0.01)) ends[k] = 1;
        }
    }
    const top = horiz ? S.onTop(add3(B.c, B.Z, e[2])) : null;
    const hidden = tiles.some(
      (T) =>
        Math.abs(dot3(T.n, B.Z)) > 0.95 &&
        Math.abs(T.d - dot3(T.n, B.c)) < 0.05 &&
        (e[1] > 0.1 || S.inBox(B.c, add3(T.lo, [1, 1, 1], -0.03), add3(T.hi, [1, 1, 1], 0.03))),
    );
    if (hidden || B.c[2] < -5.3 || B.c[1] < 0.3 || e[2] > 0.03 || P.loose) continue;
    if (post) continue;
    const ledge = top && top.on === 'ledge';
    if (ledge && S.H.burner) nb[dot3(sub3(S.H.burner, B.c), B.Y) > 0 ? 0 : 1] = 2;
    const upY = !post && Math.abs(B.Y[1]) > 0.7 ? Math.sign(B.Y[1]) : 0;
    if (!horiz && !post && !upY) continue;
    const mode = post ? 2 : upY ? 1 : 0;
    const R = rng(Math.round(P.seed * 255) * 31 + Math.round(B.c[0] * 100));
    let name = 'rail',
      edge = 0.0045,
      k = 1;
    if (top) {
      name = ledge ? 'ledge' : 'table';
      edge = ledge ? 0.0065 : nb[0] ? 0.007 : 0.0045;
    } else if (B.c[1] > 1.0 || e[0] < 0.2) {
      name = 'shelf';
      edge = 0.01;
      k = 0.9;
    }
    const skin = skins.find((K) => {
      const l = B.loc(K.c);
      return Math.abs(l[0]) < e[0] && Math.abs(l[1]) < e[1] && Math.abs(l[2] + e[2]) < 0.01;
    });
    const g = gain * k,
      width = e[1] * 2;
    const world = (x, y, z = e[2]) => add3(add3(add3(B.c, B.X, x), B.Y, y), B.Z, z);
    const joints = [];
    if (mode === 0 && width > 0.17) {
      const n = Math.min(4, Math.max(2, Math.round(width / 0.11))),
        w = width / n;
      for (let i = 1; i < n; i++) joints.push(-e[1] + w * (i + (ledge ? 0.4 : 0)));
    }
    const NP = joints.length + 1,
      yb = [-e[1], ...joints, e[1]];
    const holds = [];
    for (const Q of tapes) {
      if (holds.length >= 6) break;
      const l = B.loc(Q.c);
      if (Math.abs(l[0]) > e[0] || Math.abs(l[1]) > e[1] + 0.025 || Math.abs(l[2]) > e[2] + 0.015) continue;
      const isTape = S.mat(S.v(Q.tris[0])) === S.MAT.tape;
      if (!isTape && (Math.abs(l[1]) < e[1] - 0.01 || Math.abs(l[1]) > e[1] + 0.015 || Math.abs(l[2]) > e[2])) continue;
      const R4 = [1e9, -1e9, 1e9, -1e9];
      for (const t of Q.tris)
        for (let q = 0; q < 3; q++) {
          const m = B.loc(S.pos(S.v(t, q)));
          R4[0] = Math.min(R4[0], m[0]);
          R4[1] = Math.max(R4[1], m[0]);
          R4[2] = Math.min(R4[2], m[1]);
          R4[3] = Math.max(R4[3], m[1]);
        }
      const cl = (v, a) => Math.max(-a, Math.min(a, v));
      holds.push([cl(R4[0], e[0]), cl(R4[1], e[0]), cl(R4[2], e[1]), cl(R4[3], e[1])]);
    }
    const occ = P.occ;
    const cell = (x, y) => [
      Math.min(occ.nx - 1, Math.max(0, Math.floor(((x / e[0]) * 0.5 + 0.5) * occ.nx))),
      Math.min(occ.ny - 1, Math.max(0, Math.floor(((y / e[1]) * 0.5 + 0.5) * occ.ny))),
    ];
    const clear = (x, y) => {
      if (!occ) return 1;
      const [a, b] = cell(x, y);
      return occ.v[b * occ.nx + a];
    };
    const held = (x, y, pad = 0.02) =>
      holds.some((h) => x > h[0] - pad && x < h[1] + pad && y > h[2] - pad && y < h[3] + pad);
    const NX = Math.max(4, Math.min(96, Math.ceil((e[0] * 2) / 0.0125) + 1)),
      X_ = (i) => -e[0] + (2 * e[0] * i) / (NX - 1),
      dx = (2 * e[0]) / (NX - 1);
    const ix = (x) => Math.max(0, Math.min(NX - 1, Math.round((x + e[0]) / dx)));
    const freedom = (y0, y1, ramp, useOcc = true) => {
      const f = new Uint8Array(NX);
      for (let i = 0; i < NX; i++) {
        const x = X_(i);
        if (occ && useOcc) {
          const [a, b0] = cell(x, y0),
            b1 = cell(x, y1)[1];
          for (let b = b0; b <= b1; b++)
            if (occ.f[b * occ.nx + a]) {
              f[i] = 1;
              break;
            }
        }
        for (const h of holds) if (x > h[0] - 0.01 && x < h[1] + 0.01 && h[3] > y0 && h[2] < y1) f[i] = 1;
      }
      const o = new Float32Array(NX);
      for (let i = 0; i < NX; i++) {
        let d = 1e9;
        for (let j = 0; j < NX; j++) if (f[j]) d = Math.min(d, Math.abs(i - j) * dx);
        o[i] = ss(0.01, ramp, d);
      }
      return o;
    };
    const vis = new Float32Array(NX);
    for (let i = 0; i < NX; i++) vis[i] = Math.max(seen(world(X_(i), e[1] * 0.6)), seen(world(X_(i), -e[1] * 0.3)));
    const anyVis = vis.some((v) => v > 0),
      visAt = (x) => (anyVis ? vis[ix(x)] : 0);
    const r = new Array(STRIDE).fill(0);
    r.splice(0, 16, ...B.c, R() * 50, ...B.X, e[0], ...B.Y, e[1], ...B.Z, e[2]);
    r.splice(16, 4, B.bow[0], B.bow[1], B.ch, NP);
    r.splice(20, 4, nb[0], nb[1], ends[0], ends[1]);
    const sc = Math.min(1, Math.max(0.5, e[1] / 0.06)),
      th = Math.min(1.1, e[2] / 0.017);
    const jw = 0.0105 * g * Math.max(0.7, sc);
    const arris = Math.min(0.01, e[2] * 0.6) * g;
    r.splice(24, 4, jw, arris, Math.min(0.012, e[2] * 0.7), g);
    r.splice(28, 4, mode, upY, skin ? 1 : 0, mode === 1 ? 1.5 : name === 'table' ? 1.55 : 1.25);
    const Lk = nrm3(sub3(KEY, B.c)),
      up3 = [0.25, 1, 0.2],
      hz = nrm3(add3(add3(Lk, B.Z, -dot3(Lk, B.Z)), add3(up3, B.Z, -dot3(up3, B.Z)), 0.8));
    const ky = dot3(hz, B.Y) > 0 ? 1 : -1;
    r.splice(36, 4, ky, R() * TAU, mode === 0 ? 0.025 * sc : 0.01, 0);
    for (let i = 0; i < 3; i++) r[60 + i] = joints[i] ?? 9;
    const o0 = NP === 1 ? order(P) : 0;
    const lvl = [];
    for (let p = 0; p < NP; p++) {
      const q = NP === 1 ? o0 : NP - 1 - p;
      lvl.push(mode ? 0 : q % 2 ? 1 : -1);
    }
    if (mode === 0 && NP === 1 && !nb[0] && !nb[1]) lvl[0] = 0;
    for (let p = 0; p < NP; p++) {
      r[64 + p] = lvl[p];
      r[68 + p] = (lvl[p] > 0 ? 1.08 : lvl[p] < 0 ? 0.95 : 1) * (0.94 + 0.12 * R());
    }
    const prof = extra.length;
    r.splice(32, 4, prof, NX, 0, 0);
    for (let p = 0; p < NP; p++) {
      const fr_ = mode === 0 ? freedom(yb[p] + 0.01, yb[p + 1] - 0.01, 0.3) : new Float32Array(NX).fill(1);
      for (let i = 0; i < NX; i++) {
        const u = fr_[i],
          t = i / (NX - 1),
          s = lvl[p];
        const z = mode
          ? 0
          : (s < 0 ? -(0.003 + 0.01 * u) : s > 0 ? 0.002 + 0.006 * u : -0.006 * u * Math.sin(t * Math.PI)) * g * th;
        extra.push(z, u);
      }
    }
    for (let s = 0; s < 2; s++) {
      const sg = s ? 1 : -1,
        n = nb[s ? 0 : 1],
        ye = sg * e[1];
      const ya = Math.min(ye, ye - sg * 0.025),
        yz = Math.max(ye, ye - sg * 0.025);
      const fe = freedom(ya, yz, 0.2),
        fh = freedom(ya, yz, 0.2, false);
      const ph = R() * TAU;
      const lower = mode === 1 && sg * upY < 0,
        upper = mode === 1 && sg * upY > 0;
      const sweeps = [];
      if (!n && mode === 0 && s === 1) {
        const nc = e[0] > 0.3 ? 2 : 1;
        for (let c = 0; c < nc; c++) {
          let best = -1e9,
            pick = null;
          for (let i = 0; i < 20; i++) {
            const hl = Math.min(e[0] * 0.8, 0.16 + 0.1 * R()),
              x = (R() * 2 - 1) * Math.max(0, e[0] - hl * 0.7);
            let v = R() * 1.5 + visAt(x) * 3;
            for (let j = -2; j <= 2; j++) {
              const q = ix(x + (hl * j) / 2);
              v += fe[q] * 0.6 + fh[q];
            }
            for (const q of sweeps) if (Math.abs(x - q.x) < hl + q.hl) v -= 20;
            if (v > best) {
              best = v;
              pick = { x, hl };
            }
          }
          sweeps.push({ ...pick, d: Math.min(0.02, e[1] * 0.3) * g * (0.85 + 0.25 * R()) });
        }
      }
      for (let i = 0; i < NX; i++) {
        const x = X_(i),
          t = i / (NX - 1),
          u = fe[i];
        let ins = 0,
          wear = 0.4;
        if (n === 1) ins = jw * (0.85 + 0.25 * Math.sin(x * 3 + ph)) * mix(0.85, 1.1, u);
        else if (!n && !upper) {
          if (lower) ins = -0.012 * g * Math.sin(t * Math.PI);
          else {
            ins = Math.min(0.006, e[1] * 0.1) * g * (0.5 + 0.5 * Math.sin(t * Math.PI));
            let ch = 0;
            for (const q of sweeps) {
              const w = (x - q.x) / q.hl;
              if (Math.abs(w) < 1) {
                const k2 = 0.5 + 0.5 * Math.cos(w * Math.PI);
                ch = Math.max(ch, q.d * k2);
                wear = Math.max(wear, k2);
              }
            }
            ins = (ins + ch * mix(0.75, 1, u)) * fh[i];
          }
        }
        extra.push(ins, wear);
      }
    }
    const ns = e[1] < 0.04 && mode === 0 ? 0 : e[0] > 0.3 && mode === 0 ? 2 : 1;
    const taken = [];
    for (let s = 0; s < ns; s++) {
      let best = -1e9,
        pick = null;
      for (let i = 0; i < 60; i++) {
        const len = Math.min(e[0] * 1.5, (mode === 1 ? 0.5 : 0.32) + 0.15 * R());
        let fromEnd =
          (s === 1 && anyVis && !ledge) || (name === 'table' && !nb[0]) ? 0 : i % 3 === 0 ? 1 : i % 3 === 1 ? -1 : 0;
        if ((fromEnd > 0 && ends[1]) || (fromEnd < 0 && ends[0]) || mode) fromEnd = 0;
        const x0 =
          fromEnd > 0 ? e[0] - len : fromEnd < 0 ? -e[0] - 0.04 : -e[0] * 0.92 + R() * Math.max(0, e[0] * 1.84 - len);
        const x1 = fromEnd > 0 ? e[0] + 0.04 : x0 + len;
        const p = NP > 1 ? NP - 1 - Math.min(NP - 1, s + (ledge ? 1 : 0)) : 0,
          pw = yb[p + 1] - yb[p];
        const y = mode === 1 ? -upY * e[1] * (0.2 + 0.15 * R()) : yb[p] + pw * (0.4 + 0.15 * R());
        let c = R() + (fromEnd ? 1.5 : 0);
        for (let j = 0; j <= 8; j++) {
          const x = Math.max(-e[0], Math.min(e[0], mix(x0, x1, j / 8)));
          c += clear(x, y) * 1.5 + (anyVis ? seen(world(x, y)) * 1.2 : 0) - (held(x, y) ? 2 : 0);
        }
        for (const q of taken) if (x0 < q[2] - 0.1 && x1 > q[1] + 0.1 && Math.abs(y - q[0]) < 0.06) c -= 30;
        if (c > best) {
          best = c;
          pick = [y, x0, x1];
        }
      }
      taken.push(pick);
      const hw = (mode === 1 ? 0.009 : Math.min(0.013, e[1] * 0.2)) * g;
      r.splice(40 + s * 4, 4, ...pick, hw);
      r.splice(
        48 + s * 4,
        4,
        pick[1] < -e[0] ? 0 : pick[2] > e[0] ? 1.8 : 3,
        pick[2] > e[0] ? 0 : pick[1] < -e[0] ? 1.8 : 3,
        mode === 1 ? -upY : 1,
        mode === 1 ? 0 : (R() - 0.5) * 0.02 * sc,
      );
    }
    r[63] = mode === 0 && NP > 1 ? jw * 1.1 : 0;
    const id = record(r);
    const back = [],
      front = [];
    for (const q of P.T) {
      const nz = dot3(q.n, B.Z),
        ny = dot3(q.n, B.Y);
      const hid =
        (nz < -0.9 && (!horiz || B.c[1] < 1.1)) ||
        (ny < -0.9 && nb[1] > 0) ||
        (ny > 0.9 && nb[0] > 0) ||
        ny * upY > 0.9;
      (hid ? back : front).push(q);
    }
    const G = { name, kind: 0, edge, amp: 0.03, g0: [id, 0, 0, 0], domain: 'woodb' + id, shadow: 0.5 };
    if (mode === 0)
      G.density = (x, y, z) => {
        const l = B.loc([x, y, z]);
        if (ledge && l[0] < -0.25) return 3;
        if (Math.abs(l[0]) > e[0] - 0.03 || (e[1] - l[1] < 0.04 && !nb[0])) return 1;
        for (const j of joints) if (Math.abs(l[1] - j) < 0.04) return 1;
        for (let s = 0; s < 2; s++)
          if (
            r[43 + s * 4] > 0 &&
            Math.abs(l[1] - r[40 + s * 4]) < 0.04 &&
            l[0] > r[41 + s * 4] - 0.02 &&
            l[0] < r[42 + s * 4] + 0.02
          )
            return 1;
        if (e[1] - Math.abs(l[1]) < 0.04) return 1.3;
        return clear(l[0], l[1]) < 0.1 ? 3 : 2;
      };
    add({ ...G, T: front });
    add({ ...G, density: undefined, name: 'underside', T: back, edge: edge * 5, shadow: 0 });
    if (skin)
      add({
        ...G,
        density: undefined,
        name: 'underside',
        T: skin.P.T,
        edge: edge * 5,
        shadow: 0,
        g1: [1, 0, 0, 0],
        domain: 'woodk' + id,
      });
  }
  const bam = get('bamboo'),
    wick = get('wicker');
  const isStrap = (P) =>
    P.A > 0.012 &&
    P.A < 0.03 &&
    bam.some((Q) => Q !== P && Q.seed === P.seed && Q.A > 0.03 && Q.c[1] < P.c[1] && len3(sub3(Q.c, P.c)) < 0.05);
  const tiers = [];
  for (const P of bam) {
    if (P.A < 0.03 || isStrap(P)) continue;
    const A = axisOf(S, P);
    if ((A.X && A.straight > 0.6) || A.flat > 0.08) continue;
    let ax = A.ax;
    if (ax[1] < 0) ax = mul3(ax, -1);
    const wall = P.T.filter((q) => Math.abs(dot3(q.n, ax)) < 0.5);
    if (!wall.length) continue;
    let c = [0, 0, 0],
      w = 0;
    for (const q of wall) {
      c = add3(c, q.m, q.w);
      w += q.w;
    }
    c = mul3(c, 1 / w);
    let lo = 1e9,
      hi = -1e9,
      rs = 0,
      rmax = 0,
      b0 = 1e9,
      b1 = -1e9,
      wmin = 1,
      wmax = 0;
    const rows = [];
    for (const q of wall) {
      for (const v of [q.a, q.b, q.c]) {
        const d = sub3(S.pos(v), c),
          s = dot3(d, ax),
          rr = len3(add3(d, ax, -s)),
          wv = S.mask(v)[0];
        lo = Math.min(lo, s);
        hi = Math.max(hi, s);
        rmax = Math.max(rmax, rr);
        wmin = Math.min(wmin, wv);
        wmax = Math.max(wmax, wv);
        rows.push([s, rr, wv]);
      }
      rs += rows[rows.length - 1][1] * q.w;
    }
    if (rs / w < 0.09 || hi - lo < 0.025) continue;
    if (wmax - wmin > 0.15)
      for (const [s, rr, wv] of rows)
        if (wv > wmax - 0.08 && rr > rmax - 0.012) {
          b0 = Math.min(b0, s);
          b1 = Math.max(b1, s);
        }
    const band = b1 > b0 + 0.006 && b1 - b0 < (hi - lo) * 0.7;
    tiers.push({ P, ax, c, lo, hi, rmax, band, b0: b0 - lo, b1: b1 - lo });
  }
  tiers.sort((a, b) => a.c[1] - b.c[1]);
  const used = new Set(),
    seeds = tiers.map((t) => t.P.seed);
  const own = (m, s) => (m === S.MAT.bamboo || m === S.MAT.wicker) && seeds.some((q) => Math.abs(q - s) < 0.002);
  tiers.forEach((t, i) => {
    const { P, ax, c, lo, hi, rmax, band } = t,
      H = hi - lo;
    const radOf = (p) => {
      const d = sub3(p, c);
      return len3(add3(d, ax, -dot3(d, ax)));
    };
    const yOf = (p) => dot3(sub3(p, c), ax) - lo;
    const T1 = nrm3(crs(ax, [0.3, 0.1, 0.95])),
      T2 = crs(ax, T1);
    const toEye = nrm3([EYE[0] - c[0], 0, EYE[2] - c[2]]);
    const ang = (d) => Math.atan2(dot3(d, T2), dot3(d, T1));
    const eyeA = ang(toEye);
    const near = (o) => o !== t && Math.abs(o.c[1] - c[1]) < 0.1 && Math.hypot(o.c[0] - c[0], o.c[2] - c[2]) < 0.1;
    const below = tiers.some((o) => near(o) && o.c[1] < c[1]),
      above = tiers.some((o) => near(o) && o.c[1] > c[1]);
    const lid = !band;
    const NR = 24,
      room = roomAround(S, c, ax, T1, T2, lo + 0.004, hi, rmax * 0.85, rmax + 0.05, NR, own);
    const roomAt = (a) => {
      const k = Math.floor(fr(a / TAU + 0.5) * NR) % NR;
      let m = 1;
      for (let j = -3; j <= 3; j++)
        m = Math.min(m, Math.max(0, room[(k + j + NR) % NR] - rmax) + Math.max(0, Math.abs(j) - 1) * 0.006);
      return m;
    };
    let shift = [0, 0, 0];
    if (below) {
      const want = (lid ? 0.006 : [0, 0.014, 0.008, 0.01][i % 4]) * gain;
      let best = -1e9;
      const pref = [0, -1.3, 0.2, -1.0][i % 4];
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * TAU,
          d = add3(mul3(T1, Math.cos(a)), T2, Math.sin(a));
        let m = want;
        for (let j = -2; j <= 2; j++) {
          const da = j * 0.35;
          m = Math.min(m, roomAt(a + da) / Math.max(0.6, Math.cos(da)));
        }
        const rel = Math.atan2(Math.sin(a - eyeA), Math.cos(a - eyeA));
        const v = m * 150 + 1.0 * Math.cos(rel - pref);
        if (v > best) {
          best = v;
          shift = mul3(d, m);
        }
      }
    }
    const r = new Array(STRIDE).fill(0);
    const R = rng(Math.round(P.seed * 255) * 17 + i);
    r.splice(
      0,
      20,
      ...add3(c, ax, lo),
      rmax,
      ...ax,
      H,
      band ? t.b0 - 0.002 : -1,
      band ? t.b1 + 0.002 : -1,
      gain,
      P.seed * 50,
      ...shift,
      eyeA,
      below && band ? 1 : 0,
      above ? 1 : 0,
      band ? 1 : 0,
      i,
    );
    const sgn = i % 2 ? 1 : -1;
    r.splice(20, 8, sgn * (1.2 + 0.2 * R()), sgn * (0.1 + 0.5 * R()), sgn * 1.3, sgn, 0.93, 0.01, 0.005, 0.0035);
    for (let k = 0; k < NR; k++) {
      const a = ((k + 0.5) / NR - 0.5) * TAU,
        d = add3(mul3(T1, Math.cos(a)), T2, Math.sin(a));
      r[32 + k] = Math.max(0.003, roomAt(a) - Math.max(0, dot3(shift, d)));
    }
    const id = record(r);
    const cls = new Map();
    for (const q of P.T) {
      const d = sub3(q.m, c),
        rr = radOf(q.m),
        rd = nrm3(add3(d, ax, -dot3(d, ax))),
        f = dot3(rd, toEye),
        out = dot3(q.n, rd);
      cls.set(q.t, rr < rmax * 0.8 ? 8 : out < -0.5 ? 8 : f < -0.3 ? 8 : f < 0.2 ? 2.2 : 1);
    }
    const G = {
      name: 'steamer',
      kind: 1,
      edge: 0.004,
      fixed: band ? 0.0055 : 0.008,
      amp: 0.02,
      whole: true,
      smooth: 0.5,
      shadow: 0.5,
      g0: [id, 0, 0, 0],
      domain: 'woodh' + id,
    };
    add({ ...G, T: P.T, density: (x, y, z, tt) => cls.get(tt) || 1 });
    const ride = [],
      inner = [],
      lap = [];
    for (const Q of bam) {
      if (Q === P || Q.seed !== P.seed || len3(sub3(Q.c, c)) > rmax + 0.03) continue;
      if (Q.A < 0.006 && Math.abs(radOf(Q.c) - rmax) < 0.02 && yOf(Q.c) > 0 && yOf(Q.c) < H) lap.push(...Q.T);
      else inner.push(...Q.T);
    }
    for (const Q of wick) {
      if (Q.A < 0.001 && Q.seed === P.seed && yOf(Q.c) > 0 && yOf(Q.c) < H && Math.abs(radOf(Q.c) - rmax) < 0.015)
        ride.push(...Q.T);
      else if (lid && Q.A > 0.02 && len3(sub3(Q.c, c)) < 0.05) {
        used.add(Q);
        inner.push(...Q.T);
      }
    }
    add({ ...G, T: lap, fixed: 0.008, smooth: 0, g0: [id, 1, 0, 0], domain: 'woodp' + id });
    add({
      ...G,
      name: 'stitch',
      T: ride,
      edge: 0.01,
      fixed: 0,
      smooth: 0,
      shadow: 0,
      g0: [id, 1, 0, 0],
      domain: 'woods' + id,
    });
    if (len3(shift) > 0)
      add({
        ...G,
        name: 'slats',
        T: inner,
        edge: 0.03,
        fixed: 0,
        smooth: 0,
        shadow: 0,
        g0: [id, 2, 0, 0],
        domain: 'woodi' + id,
      });
  });
  for (const P of wick) {
    if (P.A < 0.02 || used.has(P) || P.T.length > 1500) continue;
    const A = axisOf(S, P);
    if (A.flat > 0.1) continue;
    let ax = A.ax;
    if (ax[1] < 0) ax = mul3(ax, -1);
    let c = [0, 0, 0],
      w = 0;
    for (const q of P.T) {
      c = add3(c, q.m, q.w);
      w += q.w;
    }
    c = mul3(c, 1 / w);
    let lo = 1e9,
      hi = -1e9,
      rmax = 0;
    for (const v of P.V) {
      const d = sub3(S.pos(v), c),
        s = dot3(d, ax);
      lo = Math.min(lo, s);
      hi = Math.max(hi, s);
      rmax = Math.max(rmax, len3(add3(d, ax, -s)));
    }
    const H = hi - lo;
    if (rmax < 0.05) continue;
    const T1 = nrm3(crs(ax, [0.3, 0.1, 0.95])),
      T2 = crs(ax, T1),
      toEye = nrm3([EYE[0] - c[0], 0, EYE[2] - c[2]]);
    const hoops = [],
      stakes = [],
      hs = [];
    for (const Q of [...wick, ...bam]) {
      if (Q === P || Q.seed !== P.seed || len3(sub3(Q.c, c)) > rmax * 1.3) continue;
      if (S.mat(Q.T[0].a) === S.MAT.wicker) used.add(Q);
      const ring = Math.max(Q.size[0], Q.size[2]) > rmax * 1.4 && Q.size[1] < rmax * 0.6;
      if (ring) {
        hoops.push(...Q.T);
        hs.push(dot3(sub3(Q.c, c), ax) - lo);
      } else stakes.push(...Q.T);
    }
    hs.sort((a, b) => a - b);
    const r = new Array(STRIDE).fill(0);
    r.splice(
      0,
      28,
      ...add3(c, ax, lo),
      rmax,
      ...ax,
      H,
      hs[0] ?? -1,
      hs[1] ?? -1,
      gain,
      P.seed * 50,
      0,
      0,
      0,
      Math.atan2(dot3(toEye, T2), dot3(toEye, T1)),
      0,
      0,
      0,
      0,
      1.2,
      0,
      0,
      1,
      1.2,
      hs[2] ?? -1,
      0,
      0,
    );
    const id = record(r);
    add({
      name: 'basket',
      kind: 1,
      T: P.T,
      edge: 0.006,
      amp: 0.015,
      whole: true,
      smooth: 0.5,
      shadow: 0.5,
      g0: [id, 3, 0, 0],
    });
    add({
      name: 'basket',
      kind: 1,
      T: hoops,
      edge: 0.008,
      amp: 0.015,
      whole: true,
      smooth: 0.3,
      shadow: 0,
      g0: [id, 4, 0, 0],
    });
    add({
      name: 'basket',
      kind: 1,
      T: stakes,
      edge: 0.012,
      amp: 0.015,
      whole: true,
      smooth: 0,
      shadow: 0,
      g0: [id, 5, 0, 0],
    });
  }
  if (!rec.length) record([]);
  const done = new Set();
  for (const g of groups)
    if (g.kind === 0 && !done.has(g.g0[0])) {
      done.add(g.g0[0]);
      rec[g.g0[0] * STRIDE + 32] += rec.length;
    }
  pl = { groups, floats: new Float32Array(rec.concat(extra)) };
  PLANS.set(S, pl);
  return pl;
}

const WGSL = /* wgsl */ `
fn wood_r(b: i32, k: i32) -> vec4f {
  let i = u32(b + k * 4); return vec4f(wood_f(i), wood_f(i + 1u), wood_f(i + 2u), wood_f(i + 3u));
}
fn wood_wrap(a: f32) -> f32 { return (fract(a / 6.2831853 + 0.5) - 0.5) * 6.2831853; }

fn wood_board(q: LQ) -> LR {
  var r = lr0();
  let b = i32(q.g0.x + 0.5) * 96;
  let C = wood_r(b, 0); let X = wood_r(b, 1); let Y = wood_r(b, 2); let Z = wood_r(b, 3);
  let BW = wood_r(b, 4); let NB = wood_r(b, 5); let K = wood_r(b, 6); let FL = wood_r(b, 7);
  let PF = wood_r(b, 8); let M = wood_r(b, 9); let J = wood_r(b, 15); let LV = wood_r(b, 16); let TN = wood_r(b, 17);
  let e = max(vec3f(X.w, Y.w, Z.w), vec3f(0.004));
  let d0 = q.p - C.xyz;
  var l = vec3f(dot(d0, X.xyz), dot(d0, Y.xyz), dot(d0, Z.xyz));
  let t = lsat(l.x / e.x * 0.5 + 0.5);
  let bow = sin(t * 3.14159265);
  l.y -= BW.x * bow; l.z -= BW.y * bow;
  let d = max(e - abs(l), vec3f(0.0));
  let sg = select(vec3f(-1.0), vec3f(1.0), l > vec3f(0.0));
  let sp = clamp(q.sp, 0.004, 0.012); let g = K.w;
  let apron = FL.x > 0.5; let np = i32(BW.w + 0.5);
  let nb = select(NB.y, NB.x, l.y > 0.0);
  let wz = lss(-0.004, 0.004, d.y - d.z);
  let wx = 1.0 - lss(-0.003, 0.006, d.x - min(d.y, d.z));
  let upper = lss(-0.8, 0.8, l.z / e.z);
  let thru = max(wz * step(0.0, l.z), wx);

  //
  let jv = J.xyz;
  let p = i32(step(jv.x, l.y) + step(jv.y, l.y) + step(jv.z, l.y));
  let y0 = select(-e.y, jv[max(p - 1, 0)], p > 0); let y1 = select(e.y, jv[min(p, 2)], p < np - 1);
  let ji = clamp(select(p, p - 1, p > 0 && (p == np - 1 || l.y - y0 < y1 - l.y)), 0, 2);

  //
  var ks = array<i32, 4>(p, ji, min(ji + 1, np - 1), np + select(0, 1, l.y > 0.0));
  var pr: array<vec2f, 4>;
  let n = i32(PF.y + 0.5); let c = min(t * (PF.y - 1.0), PF.y - 1.001); let ci = i32(c); let cf = c - f32(ci);
  for (var i = 0; i < 4; i++) { let o = u32(i32(PF.x + 0.5) + (ks[i] * n + ci) * 2);
    pr[i] = mix(vec2f(wood_f(o), wood_f(o + 1u)), vec2f(wood_f(o + 2u), wood_f(o + 3u)), cf);
  }
  let free = pr[0].y; let E = pr[3];
  var D = vec3f(0.0, 0.0, pr[0].x);

  //
  var cut = 0.0; var ink = 0.0; var shade = 0.0; var pale = 0.0;
  for (var i = 0; i < 3; i++) {
    var sd = 0.0; var w = 0.0; var on = 1.0; var drop = 0.0; var len = 0.0; var reach = 1.0;
    if (i == 0) {
      if (np < 2) { continue; }
      let s0 = l.y - jv[ji];
      w = J.w * (0.9 + 0.2 * sin(l.x * 3.5 + f32(ji) * 3.0 + M.y));
      D.z = mix(pr[1].x, pr[2].x, lss(-w, w, s0));
      let ls = select(1.0, -1.0, LV[ji] < LV[ji + 1]);
      sd = s0 * ls; drop = 0.006 * g; len = M.z * select(0.8, 1.2, ls == -M.x);
    } else {
      let S = wood_r(b, 9 + i); let Q = wood_r(b, 11 + i);
      if (S.w <= 0.0 || l.x < S.y || l.x > S.z) { continue; }
      let u = (l.x - S.y) / (S.z - S.y);
      let env = min(select(1.0, lsat(u * Q.x), Q.x > 0.0), select(1.0, lsat((1.0 - u) * Q.y), Q.y > 0.0));
      sd = (l.y - S.x - Q.w * (u - 0.5) - 0.003 * sin(l.x * 23.0 + M.y)) * Q.z;
      w = S.w * (0.15 + 0.85 * env); on = lss(0.0, 0.35, env);
      drop = 0.005 * g * env * mix(0.5, 1.0, free); len = select(0.012, 0.02, Q.z == -M.x) * min(1.0, e.y / 0.05);
      reach = 1.0 - lss(0.02, 0.05, sd);
    }
    let ww = max(w, sp * on);
    cut = max(cut, (1.0 - lss(ww - sp * 0.5, ww + sp * 0.5, abs(sd))) * on);
    ink = max(ink, (1.0 - lss(ww, ww + sp * 1.1, abs(sd))) * on);
    let side = step(0.0, sd);
    D.z -= drop * lss(-w, w, sd) * select(reach, 1.0 - lsat((sd - w) / len), i == 0);
    shade = max(shade, (1.0 - lss(len * 0.65, len, sd - w)) * side * 0.45 * on);
    pale = max(pale, (1.0 - lss(0.01, 0.018, -sd - w)) * (1.0 - side) * on);
  }

  //
  let joint = nb > 0.5 && nb < 1.5;
  let exposed = select(0.0, 1.0, nb < 0.5 && !(apron && sg.y * FL.y > 0.0));
  D.y -= sg.y * E.x * lsat(1.0 - d.y / min(select(0.06, 0.045, nb > 0.5), e.y * select(0.95, 1.5, apron)));
  var dark = ink * thru;
  if (joint) {
    dark = max(dark, max(1.0 - lss(0.004, 0.01, d.y), (1.0 - wz) * (1.0 - wx)));
    if (LV[p] < 0.0) { let len = M.z * select(0.8, 1.2, sg.y == M.x);
      D.z -= 0.006 * g * (1.0 - lsat((d.y - 0.006) / len)) * upper;
      shade = max(shade, (1.0 - lss(len * 0.7, len, d.y - 0.006)) * 0.45);
    }
    else { pale = max(pale, 1.0 - lss(0.014, 0.024, d.y)); }
  }
  //
  let s = max(d.y + d.z - BW.z, 0.0);
  let arr = K.y * (0.7 + 0.6 * E.y) * exposed * step(0.0, l.z);
  let bw_ = arr * 1.8 + 1e-4;
  pale = max(pale * thru, (1.0 - lss(bw_ * 0.7, bw_ * 1.2, s)) * exposed * step(0.0, l.z) * (0.5 + 0.5 * E.y));
  let h = -max(arr * lsat(1.0 - s / bw_), cut * thru * K.z * mix(0.7, 1.0, free));
  let rc = min(vec3f(0.012 + BW.z), e * 0.9);
  var o = normalize(sg * max(rc - (d - min(d.x, min(d.y, d.z))), vec3f(0.0))) * h + D;
  if (q.g1.x > 0.5) { o = vec3f(D.xy, min(D.z, 0.0) - 0.002); }
  o = clamp(o, vec3f(-0.04), vec3f(0.04));
  r.off = X.xyz * o.x + Y.xyz * o.y + Z.xyz * o.z;

  var lit = FL.w * TN[p];
  if (apron) { lit *= mix(1.2, 0.45, lss(0.3, 0.55, l.y * FL.y / e.y)); }   //
  else { lit *= mix(1.0, mix(0.6, 1.2, lss(-0.5, 0.1, l.z / e.z)), (1.0 - wz) * exposed); }
  lit *= (1.0 + 0.45 * pale) * (1.0 - shade * thru);
  r.lit = clamp(mix(lit, 0.2, dark), 0.2, 2.4);
  r.cav = 1.0 - 0.8 * dark;
  r.alb = mix(select(1.0, 1.15, apron) + 0.2 * pale, 0.25, dark);
  r.rough = 0.3 * dark;
  r.keep = 0.35;
  return r;
}

//
fn wood_tier(q: LQ) -> LR {
  var r = lr0();
  let b = i32(q.g0.x + 0.5) * 96;
  let part = i32(q.g0.y + 0.5);
  let SH = wood_r(b, 3);
  r.off = SH.xyz;
  if (part == 2) { return r; }
  let C = wood_r(b, 0); let X = wood_r(b, 1); let P = wood_r(b, 2); let F = wood_r(b, 4); let FT = wood_r(b, 5);
  let G = wood_r(b, 6);
  let d0 = q.p - C.xyz; let y = dot(d0, X.xyz); let rv = d0 - X.xyz * y; let rr = length(rv);
  let radial = rv / max(rr, 1e-5);
  let T1 = normalize(cross(X.xyz, vec3f(0.3, 0.1, 0.95))); let T2 = cross(X.xyz, T1);
  let an = atan2(dot(rv, T2), dot(rv, T1));
  let da = wood_wrap(an - SH.w);
  let H = X.w; let g = P.z;
  //
  let dent = 1.0 - lss(0.15, 0.65, abs(wood_wrap(da - FT.x)));
  if (part >= 3) {
    let up = lss(0.1, 0.7, y / max(H, 0.01));
    let hs = vec3f(P.x, P.y, G.y) - y;
    let oc = (1.0 - smoothstep(vec3f(0.006), vec3f(0.016), hs)) * step(vec3f(0.0), hs);
    let occ = max(oc.x, max(oc.y, oc.z));
    r.off = radial * ((select(0.0, 0.004, part == 4)) - 0.008 * dent) * up * g;
    r.lit = select(G.x * (1.0 - 0.65 * occ), 1.6, part == 4);
    r.keep = 0.6;
    return r;
  }
  let wallK = lss(C.w * 0.8, C.w * 0.9, rr);
  let outer = select(lss(-0.3, 0.3, dot(q.n, radial) + 0.6 * dot(q.n, X.xyz)), 1.0, part == 1);
  let rc = fract(an / 6.2831853 + 0.5) * 24.0 - 0.5; let ri = i32(floor(rc)) + 24;
  let room = mix(wood_f(u32(b + 32 + ri % 24)), wood_f(u32(b + 32 + (ri + 1) % 24)), fract(rc));
  let e = 0.0018;
  //
  let gh = (G.y + G.z * (0.5 + 0.5 * cos(da - FT.z))) * g;
  let gap = (1.0 - lss(gh - e, gh + e, y)) * F.x;
  //
  let band = lss(-e, e, min(y - P.x, P.y - y)) * F.z;
  let lw = wood_wrap(da - FT.y) * FT.w;
  let lap = lss(0.0, 0.025, lw) * (1.0 - lss(0.25, 0.8, lw)) * band;
  let lapSh = (1.0 - lss(0.04, 0.14, -lw)) * step(lw, 0.0) * band;
  let h = (band * G.w + lap * 0.002 - gap * 0.004 * (1.0 - lsat(dot(radial, SH.xyz) / 0.01))) * g;
  let outw = min(-0.008 * dent * g + h * outer, room);
  r.off = SH.xyz + radial * (outw + select(0.0, 0.001, part == 1)) * wallK;
  let under = (1.0 - lss(0.002, 0.008, P.x - y)) * step(y, P.x) * F.z;
  let lipT = (1.0 - lss(0.002, 0.006, P.y - y)) * band;
  let lit = (G.x * mix(1.08, 1.25, band) + 0.2 * lipT + 0.1 * lap) * (1.0 - 0.3 * under) * (1.0 - 0.45 * lapSh) * (1.0 - 0.2 * dent);
  r.lit = mix(0.9, clamp(mix(lit, 0.2, gap), 0.2, 2.4), outer);
  r.cav = 1.0 - 0.7 * gap * outer;
  r.alb = mix(1.0, 0.4, gap * outer);
  r.keep = 0.5;
  return r;
}

fn wood_relief(q0: LQ) -> LR {
  var q = q0;
  q.sp *= q.g0.w;
  if (q.kind == 0u) { return wood_board(q); }
  return wood_tier(q);
}
`;

export default {
  name: 'wood',
  order: 20,
  early() {},
  select(S) {
    return plan(S).groups;
  },
  async data(S) {
    return { layers: [], floats: plan(S).floats };
  },
  wgsl: WGSL,
};
