import {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  anyPerp,
  rotateAxis,
  clamp,
  mix,
  ss,
  prof,
} from '../../../gen/plants-flora.js';
export { add, sub, scale, madd, dot, cross, len, norm, mix3, anyPerp, rotateAxis, clamp, mix, ss };
export const UP = [0, 1, 0];
const CH = [
  ['position', 3],
  ['normal', 3],
  ['uv', 2],
  ['color', 4],
  ['wind', 4],
  ['extra', 4],
];
export const CHANNELS = CH;

export function rng(seed) {
  let h = seed >>> 0;
  const r = () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.r = (a, b) => a + (b - a) * r();
  r.g = (s = 1) => (r() + r() + r() - 1.5) * 2 * s;
  r.s = () => (r() < 0.5 ? -1 : 1);
  return r;
}
export const seedOf = (p) =>
  (Math.imul(Math.round(p[0] * 997), 73856093) ^
    Math.imul(Math.round(p[1] * 991), 19349663) ^
    Math.imul(Math.round(p[2] * 983), 83492791)) >>>
  0;

export class Out {
  constructor() {
    this.P = [];
    this.N = [];
    this.U = [];
    this.C = [];
    this.W = [];
    this.E = [];
    this.I = [];
    this.n = 0;
    this.ex = [1, 0.3, 0.5, 0.6];
    this.wind = () => [0, 0, 0, 0];
  }
  v(p, n, u, w, c, ao, f = 0) {
    this.P.push(p[0], p[1], p[2]);
    this.N.push(n[0], n[1], n[2]);
    this.U.push(u, w);
    this.C.push(c[0], c[1], c[2], clamp(ao, 0.05, 1));
    const W = this.wind(f, p);
    this.W.push(W[0], W[1], W[2], W[3]);
    this.E.push(this.ex[0], this.ex[1], this.ex[2], this.ex[3]);
    return this.n++;
  }
  grid(nu, nv, fn, hint, wrap = false) {
    const W = nu + 1,
      G = [],
      base = this.n;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) G.push(fn(i, j));
    const at = (i, j) => G[clamp(j, 0, nv) * W + (wrap ? (i + nu) % nu : clamp(i, 0, nu))][0];
    const N = G.map((_, k) => {
      const i = k % W,
        j = (k / W) | 0;
      return cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j + 1), at(i, j - 1)));
    });
    const mid = (nv >> 1) * W + (nu >> 1),
      h = typeof hint === 'function' ? hint(G[mid][0]) : hint,
      flip = dot(N[mid], h) < 0;
    G.forEach(([p, u, v, c, ao, f], k) => {
      let n = N[k];
      const l = len(n);
      n = l < 1e-12 ? h : scale(n, (flip ? -1 : 1) / l);
      this.v(p, n, u, v, c, ao, f);
    });
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * W + i,
          c = a + W;
        if (flip) this.I.push(a, c + 1, a + 1, a, c, c + 1);
        else this.I.push(a, a + 1, c + 1, a, c + 1, c);
      }
    return base;
  }
  build() {
    const A = [this.P, this.N, this.U, this.C, this.W, this.E],
      g = { index: Uint32Array.from(this.I) };
    CH.forEach(([k], i) => {
      g[k] = Float32Array.from(A[i]);
    });
    return g;
  }
}

export function stalk(M, a, c, b, r0, r1, col, ao = 0.8, n = 6, seg = 5, f0 = 0, f1 = 0) {
  const P = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    P.push(mix3(mix3(a, c, t), mix3(c, b, t), t));
  }
  let A = anyPerp(norm(sub(P[1], P[0])));
  const F = P.map((_, j) => {
    const T = norm(sub(P[Math.min(n, j + 1)], P[Math.max(0, j - 1)]));
    A = norm(madd(A, T, -dot(A, T)));
    return [A, cross(T, A)];
  });
  M.grid(
    seg,
    n,
    (i, j) => {
      const t = j / n,
        an = ((i % seg) / seg) * 6.2832,
        N = add(scale(F[j][0], Math.cos(an)), scale(F[j][1], Math.sin(an)));
      return [
        madd(P[j], N, mix(r0, r1, t)),
        0.3 + (0.4 * i) / seg,
        0.2 + 0.6 * t,
        col,
        ao * (0.85 + 0.15 * t),
        mix(f0, f1, t),
      ];
    },
    (p) => sub(p, P[n >> 1]),
    true,
  );
  return P;
}

export const tint = (c, k, y = 0) => [c[0] * k * (1 + y), c[1] * k, c[2] * k * (1 - y)];

export function blade(M, o, T, N, s) {
  const {
    L,
    W,
    shape,
    asym = 0,
    lobe = 0,
    arch = 0.6,
    cup = 0.2,
    cup2 = cup,
    twist = 0,
    bend = 0,
    wave = 0,
    wf = 9,
    ph = 0,
    col,
    ao = 0.85,
    nu = 10,
    nv = 16,
    rib = 0.3,
    quilt = 0,
    notch,
    paint,
  } = s;
  const S0 = norm(cross(N, T)),
    rows = [];
  let p = o.slice(),
    prev = 0;
  const ts = [];
  for (let j = 0; j <= nv; j++) {
    const u = j / nv;
    ts.push(0.5 - 0.5 * Math.cos(Math.PI * u) * 0.55 + (u - 0.5) * 0.45);
  }
  const dirAt = (t) => {
    const d = rotateAxis(T, S0, arch * (0.35 * t + 0.65 * t * t));
    return rotateAxis(d, N, bend * t);
  };
  for (let j = 0; j <= nv; j++) {
    const t = ts[j];
    if (j) p = madd(p, dirAt((t + prev) / 2), (t - prev) * L);
    prev = t;
    const d = dirAt(t);
    let S = norm(madd(S0, d, -dot(S0, d)));
    S = rotateAxis(S, d, twist * t);
    rows.push([p, d, S, cross(d, S), t]);
  }
  const vein = [col[0] * 1.5 + 0.006, col[1] * 1.35 + 0.006, col[2] * 1.2];
  const lr = M.ex[2] - Math.floor(M.ex[2]);
  return M.grid(
    nu,
    nv,
    (i, j) => {
      const [c, d, S, Nn, t] = rows[j],
        q = (i / nu) * 2 - 1,
        a = Math.abs(q),
        sg = q < 0 ? -1 : 1;
      let w = shape(t, sg) * W * L * (1 + asym * sg);
      if (notch && sg === notch[0]) w *= 1 - notch[2] * Math.exp(-(((t - notch[1]) / 0.045) ** 2));
      w = Math.max(w, 0.004 * L);
      const k = sg < 0 ? cup : cup2,
        x = q * w;
      let h = k * a * a * w + wave * L * Math.sin(t * wf + ph + sg * 1.3) * a * a * a * ss(0.05, 0.3, t);
      if (quilt) h += quilt * L * Math.sin(6.2832 * (t * 9 - 2.2 * a - 0.8 * a * a + lr * 5)) * Math.sin(Math.PI * a);
      const back = -lobe * L * (1 + 1.6 * asym * sg) * Math.sin(Math.PI * Math.min(1, a * 0.85)) * (1 - ss(0, 0.45, t));
      const sw = paint ? 0.1 * L * a * Math.sin(Math.PI * t) : 0;
      const P = madd(madd(madd(c, S, x * (1 - 0.25 * Math.abs(k) * a * a)), Nn, h), d, back + sw);
      const cc = paint
        ? paint(a, t, j)
        : scale(mix3(col, vein, rib * Math.exp(-((a / 0.12) ** 2)) * (1 - 0.6 * t)), 0.94 + 0.1 * t);
      return [P, 0.5 + 0.5 * q, clamp(t + sw / L), cc, ao * (0.9 + 0.12 * t), t];
    },
    N,
  );
}

export const oval = (a, b) => {
  const f = prof(a, b);
  return (t) => f(t);
};

export function strap(M, o, az, s) {
  const { L, W, el, bend, twist = 0, sway = 0, cup = 0.5, col, ao = 0.8, nv = 18, nu = 6, floor = () => -9 } = s;
  let p = o.slice();
  const rows = [];
  for (let j = 0; j <= nv; j++) {
    const t = j / nv,
      e = el - bend * (0.25 * t + 0.75 * t * t),
      a = az + sway * t;
    const d = [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
    if (j) {
      p = madd(p, d, L / nv);
      const f = floor(p[0], p[2]) + 0.03;
      if (p[1] < f) p[1] = f;
    }
    const S = rotateAxis([-Math.sin(a), 0, Math.cos(a)], d, twist * t * t + twist * 0.3 * t);
    rows.push([p, d, S, cross(S, d), t]);
  }
  M.grid(
    nu,
    nv,
    (i, j) => {
      const [c, d, S, N, t] = rows[j],
        q = (i / nu) * 2 - 1,
        a = Math.abs(q);
      const tipT = clamp((t - 0.8) / 0.2),
        w = W * (0.7 + 0.3 * ss(0, 0.35, t)) * Math.max(0.06, Math.sqrt(1 - tipT * tipT * 0.995));
      const k = cup * (1.5 - 1.1 * ss(0, 0.6, t));
      return [
        madd(madd(madd(c, S, q * w), N, k * a * a * w), d, -0.3 * w * a * a * tipT),
        0.5 + 0.5 * q,
        t,
        scale(col, 0.9 + 0.15 * t),
        ao * (0.8 + 0.25 * ss(0, 0.6, t)),
        t,
      ];
    },
    rows[nv >> 1][3],
  );
}
