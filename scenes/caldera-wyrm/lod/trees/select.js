import { clamp, mix } from './util.js';

export const CHAIN = [
  [0.0, 1.0, 1.0],
  [0.018, 0.75, 1.0],
  [0.036, 0.5, 1.0],
  [0.045, 0.375, 1.0],
  [0.052, 0.25, 1.0],
  [0.086, 0.25, 0.7],
  [0.12, 0.25, 0.5],
  [0.16, 0.25, 0.3],
  [0.26, 0.25, 0.15],
];

export const FAR = [0.36, 0.5];
export const BUCKETS = [1, 0.875, 0.75, 0.667, 0.583, 0.5, 0.417, 0.333, 0.25];
export const BAND = 0.12,
  SBAND = 0.25;
export const NLEV = 6;

export function chain(e, out) {
  let i = 1;
  while (i < CHAIN.length - 1 && CHAIN[i][0] < e) i++;
  const a = CHAIN[i - 1],
    b = CHAIN[i],
    u = clamp((e - a[0]) / (b[0] - a[0]));
  out[0] = a[1] * Math.pow(b[1] / a[1], u);
  out[1] = a[2] * Math.pow(b[2] / a[2], u);
  return out;
}
export const folLevel = (f, g) => (g < 0.6 ? 4 : g < 0.95 ? 3 : f > 0.8 ? 0 : f > 0.45 ? 1 : 2);
export const bucketOf = (f) => {
  let b = 0;
  while (b < BUCKETS.length - 1 && BUCKETS[b + 1] >= f) b++;
  return b;
};
export const needlesOf = (b, K) => Math.min(K, 2 * Math.ceil((BUCKETS[b] * (1 + BAND) * K) / 2 - 0.01));
export const shootsOf = (n, g) => (g >= 1 ? n : Math.min(n, Math.ceil(n * g * (1 + SBAND))));
export const woodLevel = (err, e) => {
  let l = 0;
  while (l < err.length - 1 && err[l + 1] <= e) l++;
  return l;
};

export const footprint = (d, k) => Math.max(d, 0.5) / k;

export function viewOf(c, aspect = 16 / 9) {
  const ty = Math.tan(c.fov / 2);
  return {
    e: Array.from(c.position),
    f: Array.from(c.fwd),
    r: Array.from(c.right),
    u: Array.from(c.up),
    ty,
    tx: ty * aspect,
  };
}
export function inView(v, c, r) {
  const x = c[0] - v.e[0],
    y = c[1] - v.e[1],
    z = c[2] - v.e[2],
    d = x * v.f[0] + y * v.f[1] + z * v.f[2];
  if (d < -r) return false;
  const sx = Math.abs(x * v.r[0] + y * v.r[1] + z * v.r[2]),
    sy = Math.abs(x * v.u[0] + y * v.u[1] + z * v.u[2]);
  return !(sx - d * v.tx > r * Math.hypot(1, v.tx) || sy - d * v.ty > r * Math.hypot(1, v.ty));
}

export function treeInView(v, o) {
  if (!inView(v, o.c, o.r)) return false;
  for (const s of o.col) if (inView(v, s, o.cr)) return true;
  return false;
}

export function hold(fp, hyst = 0.12) {
  const n = fp.length,
    out = new Float32Array(n);
  if (!n) return out;
  let lo = 0,
    hi = 0;
  for (let i = 0; i < n; i++) {
    if (fp[i] < fp[lo]) lo = i;
    hi = Math.max(hi, fp[i]);
  }
  if (hi < fp[lo] * (1 + hyst)) {
    out.fill(fp[lo]);
    return out;
  }
  if (fp[0] / fp[lo] >= fp[n - 1] / fp[lo]) {
    let m = fp[n - 1];
    for (let i = n - 1; i >= 0; i--) {
      m = Math.min(m, fp[i]);
      out[i] = m;
    }
  } else {
    let m = fp[0];
    for (let i = 0; i < n; i++) {
      m = Math.min(m, fp[i]);
      out[i] = m;
    }
  }
  return out;
}

export const treeFp = (v, o, H = 1080) =>
  footprint(Math.hypot(o.c[0] - v.e[0], o.c[1] - v.e[1], o.c[2] - v.e[2]) - o.near, H / (2 * v.ty));

export function schedule(shots, camAt, objs, rate = 10) {
  return shots.map((s) => {
    const n = Math.max(2, Math.ceil((s.end - s.start) * rate) + 1),
      V = [];
    for (let i = 0; i < n; i++)
      V.push(viewOf(camAt(clamp(s.start + ((s.end - s.start) * i) / (n - 1), s.start + 0.001, s.end - 0.001))));
    const raw = objs.map((o) => V.map((v) => treeFp(v, o)));
    const seen = objs.map((o) => V.map((v) => treeInView(v, o)));
    return { start: s.start, end: s.end, n, V, raw, seen, tab: raw.map((a) => hold(a)) };
  });
}
const at = (S, t) => {
  const x = clamp((t - S.start) / (S.end - S.start)) * (S.n - 1),
    i = Math.min(S.n - 2, Math.floor(x));
  return [i, x - i];
};
export function lookup(S, k, t) {
  const [i, u] = at(S, t),
    a = S.tab[k];
  return a[i] + (a[i + 1] - a[i]) * u;
}

export function onPath(S, t, eye, ty) {
  const [i, u] = at(S, t),
    a = S.V[i],
    b = S.V[i + 1];
  const tol = 0.5 + Math.hypot(a.e[0] - b.e[0], a.e[1] - b.e[1], a.e[2] - b.e[2]);
  return (
    Math.hypot(eye[0] - mix(a.e[0], b.e[0], u), eye[1] - mix(a.e[1], b.e[1], u), eye[2] - mix(a.e[2], b.e[2], u)) <
      tol && Math.abs(ty / mix(a.ty, b.ty, u) - 1) < 0.05
  );
}

export function solve(S, tau, cap, cost, max = 6) {
  const peak = (x) => {
    let m = 0,
      s = 0,
      n = 0;
    for (let i = 0; i < S.n; i += 3) {
      const c = cost(i, x);
      m = Math.max(m, c);
      s += c;
      n++;
    }
    return Math.max(s / n, m * 0.8);
  };
  if (peak(tau) <= cap) return tau;
  let lo = tau,
    hi = max;
  if (peak(hi) > cap) return hi;
  for (let k = 0; k < 12; k++) {
    const m = (lo + hi) / 2;
    if (peak(m) > cap) lo = m;
    else hi = m;
  }
  return Math.ceil(hi * 20) / 20;
}
