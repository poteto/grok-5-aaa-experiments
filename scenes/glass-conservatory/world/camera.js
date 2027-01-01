import * as W from './layout.js';
import { SHOTS } from './shots.js';
const DURATION = W.DURATION;
export { DURATION, SHOTS };
export const mm = (f) => 2 * Math.atan(10.125 / f);

const RAD = Math.PI / 180,
  NEAR = 0.1;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const L3 = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a, fb = [0, 0, -1]) => {
  const l = len(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : fb.slice();
};
const isV = (v) => Array.isArray(v) && v.length === 3 && typeof v[0] === 'number';
const smoother = (x) => {
  x = clamp(x, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
const angle = (a, b) => Math.atan2(len(cross(a, b)), dot(a, b));
function basis(p, q, up = [0, 1, 0]) {
  const f = norm(sub(q, p));
  let r = cross(f, up);
  if (len(r) < 1e-5) r = cross(f, Math.abs(f[2]) < 0.9 ? [0, 0, f[1] > 0 ? 1 : -1] : [0, 1, 0]);
  r = norm(r);
  return { f, r, u: cross(r, f) };
}

function ramp(a0 = 0.3, a1 = a0) {
  const R = 0.32,
    i0 = clamp(a0, 0, 0.7),
    i1 = clamp(a1, 0, 0.7),
    I = (x) => x * x * x - (x * x * x * x) / 2;
  const total = 1 - ((i0 + i1) * R) / 2;
  const lost = (x, a) => a * R * (x < R ? x / R - I(x / R) : 0.5);
  return (u) => (u <= 0 ? 0 : u >= 1 ? 1 : (u - lost(u, i0) - ((i1 * R) / 2 - lost(1 - u, i1))) / total);
}

function monotone(X, Y) {
  const n = X.length - 1,
    d = [],
    m = [];
  for (let i = 0; i < n; i++) d.push((Y[i + 1] - Y[i]) / (X[i + 1] - X[i]));
  m[0] = d[0];
  m[n] = d[n - 1];
  for (let i = 1; i < n; i++) {
    const a = X[i] - X[i - 1],
      b = X[i + 1] - X[i],
      w0 = 2 * b + a,
      w1 = b + 2 * a;
    m[i] = d[i - 1] * d[i] <= 0 ? 0 : (w0 + w1) / (w0 / d[i - 1] + w1 / d[i]);
  }
  return (x) => {
    if (x <= X[0]) return Y[0];
    if (x >= X[n]) return Y[n];
    let i = 0,
      b = n;
    while (b - i > 1) {
      const c = (i + b) >> 1;
      if (x >= X[c]) i = c;
      else b = c;
    }
    const h = X[i + 1] - X[i],
      u = (x - X[i]) / h,
      v = 1 - u;
    return Y[i] * v * v * (1 + 2 * u) + Y[i + 1] * u * u * (3 - 2 * u) + h * u * v * (m[i] * v - m[i + 1] * u);
  };
}

function spline(P) {
  const K = [P[0]],
    idx = [0];
  for (let i = 1; i < P.length; i++) {
    if (dist(P[i], K[K.length - 1]) > 1e-6) K.push(P[i]);
    idx.push(K.length - 1);
  }
  const n = K.length;
  if (n === 1) return { at: () => K[0].slice(), knot: () => 0, n, span: n };
  if (n === 2) return { at: (s) => L3(K[0], K[1], clamp(s, 0, 1)), knot: (i) => idx[i], n, span: 1 };
  const C = [0];
  for (let i = 1; i < n; i++) C.push(C[i - 1] + dist(K[i], K[i - 1]));
  const h = [],
    T = [];
  for (let i = 0; i < n - 1; i++) h.push(C[i + 1] - C[i]);
  const k = 0.6;
  for (let c = 0; c < 3; c++) {
    const s = (i) => (K[i + 1][c] - K[i][c]) / h[i],
      lo = [0],
      di = [4 + 2 * k],
      hi = [2 + 4 * k],
      b = [6 * s(0) * (1 + k)];
    for (let i = 1; i < n - 1; i++) {
      lo.push(h[i]);
      di.push(2 * (h[i - 1] + h[i]));
      hi.push(h[i - 1]);
      b.push(3 * (h[i] * s(i - 1) + h[i - 1] * s(i)));
    }
    lo.push(2 + 4 * k);
    di.push(4 + 2 * k);
    hi.push(0);
    b.push(6 * s(n - 2) * (1 + k));
    for (let i = 1; i < n; i++) {
      const w = lo[i] / di[i - 1];
      di[i] -= w * hi[i - 1];
      b[i] -= w * b[i - 1];
    }
    const x = [];
    x[n - 1] = b[n - 1] / di[n - 1];
    for (let i = n - 2; i >= 0; i--) x[i] = (b[i] - hi[i] * x[i + 1]) / di[i];
    T.push(x);
  }
  const at = (s) => {
    s = clamp(s, 0, C[n - 1]);
    let i = 0;
    while (i < n - 2 && s > C[i + 1]) i++;
    const H = h[i],
      u = (s - C[i]) / H,
      v = 1 - u,
      a = v * v * (1 + 2 * u),
      b = u * u * (3 - 2 * u),
      c = H * u * v * v,
      d = -H * u * u * v;
    return [0, 1, 2].map((j) => a * K[i][j] + b * K[i + 1][j] + c * T[j][i] + d * T[j][i + 1]);
  };
  return { at, knot: (i) => C[idx[i]], n, span: C[n - 1] };
}

function pace(S, cost) {
  if (S.n === 1) return { at: S.at, frac: () => 0, total: 0 };
  const N = 96 * (S.n - 1),
    A = [0],
    ds = S.span / N;
  let prev = S.at(0);
  for (let i = 1; i <= N; i++) {
    const cur = S.at(i * ds);
    A.push(A[i - 1] + cost(prev, cur, (i - 0.5) / N));
    prev = cur;
  }
  const total = A[N];
  if (!(total > 1e-9)) return { at: (e) => S.at(e * S.span), frac: (i) => S.knot(i) / S.span, total: 0 };
  const at = (e) => {
    const g = clamp(e, 0, 1) * total;
    let lo = 0,
      hi = N;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (A[m] < g) lo = m;
      else hi = m;
    }
    const w = A[hi] - A[lo];
    return S.at((lo + (w > 0 ? (g - A[lo]) / w : 0)) * ds);
  };
  const frac = (i) => {
    const x = S.knot(i) / ds,
      j = Math.min(N - 1, Math.floor(x));
    return (A[j] + (A[j + 1] - A[j]) * (x - j)) / total;
  };
  return { at, frac, total };
}

function aimPace(P, Q) {
  const N = 64,
    E = [],
    X = [];
  for (let i = 0; i <= N; i++) {
    X.push(i / N);
    E.push(P(i / N));
  }
  let M = X.slice();
  for (let it = 0; it < 3; it++) {
    const T = M.map(Q),
      A = [0];
    for (let i = 1; i <= N; i++) A.push(A[i - 1] + angle(sub(T[i - 1], E[i - 1]), sub(T[i], E[i])));
    if (A[N] < 1e-4) return (e) => e;
    let j = 1;
    const W = X.map((x) => {
      const g = x * A[N];
      while (j < N && A[j] < g) j++;
      return M[j - 1] + (M[j] - M[j - 1]) * clamp((g - A[j - 1]) / (A[j] - A[j - 1] || 1), 0, 1);
    });
    let v = X.slice(1).map((_, i) => clamp(N * (0.4 * (M[i + 1] - M[i]) + 0.6 * (W[i + 1] - W[i])), 0.5, 1.8));
    for (let pass = 0; pass < 3; pass++)
      v = v.map((_, i) => {
        let t = 0;
        for (let k = -6; k <= 6; k++) t += v[clamp(i + k, 0, N - 1)];
        return t / 13;
      });
    const C = [0];
    for (const x of v) C.push(C[C.length - 1] + x);
    M = C.map((c) => c / C[N]);
  }
  return monotone(X, M);
}

const tail = (s) => s.t1 ?? s.end,
  head = (s) => s.t0 ?? s.start;
const keyed = (s) => !!(s.keys || s.p || s.q);
function tracks(s) {
  let P,
    Q,
    U = s.up ? (isV(s.up) ? [s.up] : s.up) : null;
  if (s.keys) {
    P = [];
    Q = [];
    const ups = s.keys.some((k) => k.up),
      V = [];
    for (const k of s.keys) {
      P.push(k.p ?? k.pos ?? k.position ?? P[P.length - 1]);
      Q.push(k.q ?? k.target ?? Q[Q.length - 1] ?? s.q0);
      if (ups) V.push(k.up ?? V[V.length - 1] ?? U?.[0] ?? [0, 1, 0]);
    }
    if (ups) U = V;
  } else {
    P = s.p ? (isV(s.p) ? [s.p] : s.p) : [s.p0, s.p1 ?? s.p0];
    Q = s.q ? (isV(s.q) ? [s.q] : s.q) : [s.q0, s.q1 ?? s.q0];
  }
  if (!isV(P[0]) || !isV(Q[0])) throw new Error('camera: shot at t=' + head(s) + ' needs position and target keys');
  return { P, Q, U: U && U.map((u) => norm(u, [0, 1, 0])) };
}

const lensOf = (s) => s.mm ?? 30;
const legacyFocus = (f) => Array.isArray(f) && !isV(f) && f.length === 2 && isV(f[0]) && isV(f[1]);
function focusKeys(s) {
  const D = tail(s) - head(s),
    f = s.pull;
  if (f) {
    const out = [];
    for (const k of Array.isArray(f) ? f : [f]) {
      const at = k.at ?? 0;
      if (k.to != null || k.from != null) {
        const a = k.from ?? out[out.length - 1]?.f ?? focusStart(s);
        out.push({ at, f: a }, { at: at + Math.max(1e-3, k.dur ?? 1), f: k.to ?? a });
      } else out.push({ at, f: k.f ?? k.focus ?? k.d ?? k.p });
    }
    return out.sort((a, b) => a.at - b.at);
  }
  const g = s.focus;
  if (g == null) return null;
  if (typeof g === 'number' || isV(g)) return [{ at: 0, f: g }];
  if (!g.length) return null;
  return g.map((v, i) => ({ at: g.length > 1 ? (D * i) / (g.length - 1) : 0, f: v }));
}
const focusStart = (s) => (typeof s.focus === 'number' || isV(s.focus) ? s.focus : s.focus?.[0]);

const diop = (f, p, q) => 1 / Math.max(NEAR, typeof f === 'number' ? f : dist(f ?? q, p));
function focusAt(F, x, p, q) {
  if (!F) return dist(q, p);
  if (x <= F[0].at) return 1 / diop(F[0].f, p, q);
  for (let i = 1; i < F.length; i++)
    if (x < F[i].at) {
      const a = diop(F[i - 1].f, p, q),
        b = diop(F[i].f, p, q);
      return 1 / (a + (b - a) * smoother((x - F[i - 1].at) / (F[i].at - F[i - 1].at)));
    }
  return 1 / diop(F[F.length - 1].f, p, q);
}

function hash1(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function wave(seed, ch, t) {
  let v = 0;
  const A = [0.55, 0.3, 0.15],
    H = [0.21, 0.47, 0.93];
  for (let i = 0; i < 3; i++) {
    const k = seed * 31 + ch * 7 + i;
    v += A[i] * Math.sin(6.283185307 * (t * H[i] * (0.85 + 0.3 * hash1(k * 2 + 1)) + hash1(k * 2 + 1000)));
  }
  return v;
}

function compile(s) {
  const R = {
    keyed: keyed(s) || !s.p1 || !s.q1 || s.mm == null || s.N == null,
    F: focusKeys(s),
    t0: head(s),
    D: tail(s) - head(s),
  };
  const T = tracks(s);
  if (R.keyed) {
    R.ease = ramp(s.ease ?? 0.3, s.easeOut ?? s.ease ?? 0.3);
    R.P = pace(spline(T.P), dist);
    const QS = spline(T.Q);
    if (QS.n === 1) R.move = (e) => [R.P.at(e), QS.at(0)];
    else {
      R.Q = pace(QS, dist);
      let map;
      if (s.sync && T.P.length === T.Q.length && R.P.total > 0) {
        const X = [0],
          Y = [0];
        for (let i = 1; i < T.P.length - 1; i++) {
          const x = R.P.frac(i),
            y = R.Q.frac(i),
            j = X.length - 1;
          if (x - X[j] > 0.02 && y - Y[j] > 0.02 && x < 0.98 && y < 0.98) {
            X.push(x);
            Y.push(y);
          }
        }
        X.push(1);
        Y.push(1);
        map = monotone(X, Y);
      } else map = aimPace(R.P.at, R.Q.at);
      R.move = (e) => [R.P.at(e), R.Q.at(map(e))];
    }
    if (T.U) R.U = pace(spline(T.U), dist);
  } else if (T.U) R.U = pace(spline(T.U), dist);
  R.drift = clamp(s.drift === true ? 1 : +s.drift || 0, 0, 2);
  R.fov = mm(lensOf(s));
  return R;
}
const cache = new WeakMap();

export function refresh(s) {
  if (s) cache.delete(s);
}
const plain = (s) =>
  !(
    keyed(s) ||
    s.up ||
    s.pull ||
    s.drift ||
    (s.focus != null && !legacyFocus(s.focus)) ||
    s.shutter != null ||
    s.grade != null ||
    s.t0 == null
  );

function evaluate(s, i, t) {
  if (plain(s)) {
    const u = Math.min(1, Math.max(0, (t - s.t0) / (s.t1 - s.t0))),
      e = 0.65 * u + 0.35 * u * u * (3 - 2 * u);
    const position = L3(s.p0, s.p1, e),
      target = L3(s.q0, s.q1, e);
    const f = s.focus ? L3(s.focus[0], s.focus[1], u * u * (3 - 2 * u)) : target;
    return {
      position,
      target,
      fovY: mm(s.mm),
      shot: i,
      focusDistance: Math.hypot(f[0] - position[0], f[1] - position[1], f[2] - position[2]),
      fStop: s.N,
      exposure: s.ev ?? 1,
      haze: s.haze ?? 1,
      fill: s.fill ?? 1,
    };
  }
  let R = cache.get(s);
  if (!R) cache.set(s, (R = compile(s)));
  const x = clamp(t - R.t0, 0, R.D),
    u = Math.min(1, Math.max(0, (t - R.t0) / R.D));
  let position, target, e;
  if (R.keyed) {
    e = R.ease(u);
    [position, target] = R.move(e);
  } else {
    e = 0.65 * u + 0.35 * u * u * (3 - 2 * u);
    position = L3(s.p0, s.p1, e);
    target = L3(s.q0, s.q1, e);
  }
  let up = R.U ? R.U.at(e) : null;
  if (R.drift) {
    const B = basis(position, target, up || undefined),
      g = R.drift,
      sd = (s.seed ?? 0) * 101 + i * 13 + 1;
    const sway = madd(madd([0, 0, 0], B.r, 0.003 * g * wave(sd, 0, t)), B.u, 0.002 * g * wave(sd, 1, t));
    const d = dist(position, target),
      k = Math.min(0.1 * RAD, R.fov / 400) * g * d;
    position = madd(position, sway, 1);
    target = madd(madd(madd(target, sway, 1), B.r, k * wave(sd, 2, t)), B.u, 0.7 * k * wave(sd, 3, t));
  }
  let focusDistance;
  if (!R.keyed && !s.pull && (s.focus == null || legacyFocus(s.focus)))
    focusDistance = dist(s.focus ? L3(s.focus[0], s.focus[1], u * u * (3 - 2 * u)) : target, position);
  else focusDistance = focusAt(R.F, x, position, target);
  const c = {
    position,
    target,
    fovY: R.fov,
    shot: i,
    focusDistance,
    fStop: R.keyed ? (s.N ?? s.fStop ?? 4) : s.N,
    exposure: s.ev ?? 1,
    haze: s.haze ?? 1,
    fill: s.fill ?? 1,
  };
  if (up) c.up = basis(position, target, norm(up, [0, 1, 0])).u;
  if (s.shutter != null) c.shutter = s.shutter;
  if (s.grade != null) c.grade = typeof s.grade === 'object' ? { ...s.grade } : s.grade;
  return c;
}

export function withEnds(s) {
  if (!keyed(s)) return s;
  const T = tracks(s);
  return {
    ...s,
    t0: head(s),
    t1: tail(s),
    p0: T.P[0],
    p1: T.P[T.P.length - 1],
    q0: T.Q[0],
    q1: T.Q[T.Q.length - 1],
    mm: lensOf(s),
    N: s.N ?? s.fStop ?? 4,
  };
}

function pick(list, t) {
  let i = list.findIndex((s) => t < tail(s));
  return i < 0 ? list.length - 1 : i;
}
export function cameraAt(t) {
  const i = pick(SHOTS, t);
  return evaluate(SHOTS[i], i, t);
}

export function shotCamera(list, i, t) {
  return evaluate(list[i], i, t);
}
