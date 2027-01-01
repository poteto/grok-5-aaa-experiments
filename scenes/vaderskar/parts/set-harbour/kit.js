export const STRIDE = 15;
export const WOOD = 0,
  PLASTIC = 1,
  ROPE = 2,
  IRON = 3,
  NET = 4,
  PAINT = 5,
  CLOTH = 6,
  CORK = 7,
  ZINC = 8;

export const rng = (s) => {
  const f = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (a, b) => a + (b - a) * f();
  f.j = (a) => (f() * 2 - 1) * a;
  return f;
};
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => mul(a, 1 / (len(a) || 1));
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const madd = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

export const I = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const dir = (F, d) => [
  F.x[0] * d[0] + F.y[0] * d[1] + F.z[0] * d[2],
  F.x[1] * d[0] + F.y[1] * d[1] + F.z[1] * d[2],
  F.x[2] * d[0] + F.y[2] * d[1] + F.z[2] * d[2],
];
const pt = (F, p) => add(F.o, dir(F, p));
export function frame(o, yaw = 0, pitch = 0, roll = 0) {
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch),
    cr = Math.cos(roll),
    sr = Math.sin(roll);
  const r = (v) => {
    let [x, y, z] = v;
    [x, y] = [x * cr - y * sr, x * sr + y * cr];
    [y, z] = [y * cp - z * sp, y * sp + z * cp];
    return [x * cy + z * sy, y, -x * sy + z * cy];
  };
  return { o, x: r([1, 0, 0]), y: r([0, 1, 0]), z: r([0, 0, 1]) };
}

export function along(a, b, hint = [0, 0, 1]) {
  const y = norm(sub(b, a));
  let x = cross(y, hint);
  if (len(x) < 1e-3) x = cross(y, [1, 0, 0]);
  x = norm(x);
  return { o: a, x, y, z: cross(x, y) };
}

export class Mesh {
  constructor(seed = 1) {
    this.v = [];
    this.i = [];
    this.F = I;
    this.st = [];
    this.R = rng(seed);
    this.mat = WOOD;
    this.col = [0.2, 0.2, 0.2];
    this.ao = 1;
    this.seed = 0;
    this.floor = null;
    this.wear = 0;
  }
  get nv() {
    return this.v.length / STRIDE;
  }
  set(mat, col, ao = 1) {
    this.mat = mat;
    this.col = col;
    this.ao = ao;
    this.seed = this.R();
    return this;
  }
  push(F) {
    this.st.push(this.F);
    this.F = { o: pt(this.F, F.o), x: dir(this.F, F.x), y: dir(this.F, F.y), z: dir(this.F, F.z) };
    return this;
  }
  pop() {
    this.F = this.st.pop();
    return this;
  }
  at(F, fn) {
    this.push(F);
    fn(this);
    this.pop();
    return this;
  }
  vert(p, n, u, v, ao = 1, wear = 0, col = this.col) {
    const P = pt(this.F, p),
      N = dir(this.F, n);
    let a = this.ao * ao;
    if (this.floor !== null) {
      const h = P[1] - this.floor;
      a *= 0.55 + 0.45 * Math.min(1, Math.max(0, h / 0.18));
    }
    this.v.push(P[0], P[1], P[2], N[0], N[1], N[2], col[0], col[1], col[2], u, v, this.mat, a, this.seed, wear);
    return this.nv - 1;
  }
  tri(a, b, c) {
    this.i.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.i.push(a, b, c, a, c, d);
  }
  face(p, n, uv, ao = 1, wear = 0) {
    const k = p.map((q, i) => this.vert(q, n, uv[i][0], uv[i][1], ao, wear));
    this.quad(k[0], k[1], k[2], k[3]);
  }
  box(c, h, bev = 0.006, o = {}) {
    const b = Math.min(bev, h[0] * 0.45, h[1] * 0.45, h[2] * 0.45),
      ax = o.ax ?? (h[0] >= h[1] && h[0] >= h[2] ? 0 : h[1] >= h[2] ? 1 : 2);
    const ou = this.R() * 5,
      ov = this.R() * 5,
      ao = o.ao ?? 1;
    const P = (sx, sy, sz, k) => {
      const s = [sx, sy, sz];
      return [0, 1, 2].map((i) => c[i] + s[i] * (h[i] - (i === k ? 0 : b)));
    };
    const uv = (p, k) => {
      const w = [0, 1, 2].find((i) => i !== k && i !== ax) ?? (k + 1) % 3,
        l = k === ax ? [0, 1, 2].find((i) => i !== k && i !== w) : ax;
      return [p[l] - c[l] + ou, p[w] - c[w] + ov];
    };
    const q = (ps, n, k, w = 0) =>
      this.face(
        ps,
        n,
        ps.map((p) => uv(p, k)),
        ao,
        w,
      );
    const S = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (let k = 0; k < 3; k++)
      for (const s of [-1, 1]) {
        const n = [0, 0, 0];
        n[k] = s;
        q(
          S.map(([a, d]) => {
            const t = [0, 0, 0];
            t[k] = s;
            t[(k + 1) % 3] = a;
            t[(k + 2) % 3] = d;
            return P(t[0], t[1], t[2], k);
          }),
          n,
          k,
        );
      }
    if (b <= 0) return;
    for (let k = 0; k < 3; k++)
      for (const [a, d] of S) {
        const i = (k + 1) % 3,
          j = (k + 2) % 3,
          n = [0, 0, 0];
        n[i] = a * 0.7071;
        n[j] = d * 0.7071;
        const g = (e, f) => {
          const t = [0, 0, 0];
          t[k] = e;
          t[i] = a;
          t[j] = d;
          return P(t[0], t[1], t[2], f);
        };
        q([g(-1, i), g(1, i), g(1, j), g(-1, j)], n, i, 1);
      }
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        for (const z of [-1, 1]) {
          const n = [x * 0.577, y * 0.577, z * 0.577],
            k = [0, 1, 2].map((f) => {
              const p = P(x, y, z, f),
                t = uv(p, f);
              return this.vert(p, n, t[0], t[1], ao, 1);
            });
          this.tri(k[0], k[1], k[2]);
        }
  }
  beam(a, b, w, t, bev = 0.006, hint) {
    const L = len(sub(b, a));
    this.at(along(a, b, hint), () => this.box([0, L / 2, 0], [w, L / 2, t], bev, { ax: 1 }));
  }
  lathe(prof, n = 16, o = {}) {
    const base = this.nv,
      L = [0];
    for (let k = 1; k < prof.length; k++)
      L.push(L[k - 1] + Math.hypot(prof[k][0] - prof[k - 1][0], prof[k][1] - prof[k - 1][1]));
    const rm = Math.max(...prof.map((p) => p[0])),
      ou = this.R() * 3;
    const fn = (k) => {
      const a = prof[k],
        b = prof[k + 1],
        dr = b[0] - a[0],
        dy = b[1] - a[1],
        l = Math.hypot(dr, dy) || 1;
      return [dy / l, -dr / l];
    };
    const rows = [];
    for (let k = 0; k < prof.length; k++) {
      const A = k > 0 ? fn(k - 1) : fn(k),
        B = k < prof.length - 1 ? fn(k) : A,
        sharp = A[0] * B[0] + A[1] * B[1] < 0.6;
      const ring = (N) => {
        const s = this.nv;
        for (let i = 0; i <= n; i++) {
          const t = (i / n) * 6.283185,
            c = Math.cos(t),
            d = Math.sin(t),
            w = o.wob ? o.wob(t, prof[k][1]) : 1,
            r = prof[k][0] * w;
          this.vert(
            [c * r, prof[k][1], d * r],
            [c * N[0], N[1], d * N[0]],
            L[k] + ou,
            t * rm,
            prof[k][2] ?? 1,
            prof[k][3] ?? 0,
            o.col ? o.col(prof[k][1], t) : this.col,
          );
        }
        return s;
      };
      if (sharp) rows.push([ring(A), ring(B)]);
      else {
        const l = Math.hypot(A[0] + B[0], A[1] + B[1]) || 1,
          s = ring([(A[0] + B[0]) / l, (A[1] + B[1]) / l]);
        rows.push([s, s]);
      }
    }
    for (let k = 0; k + 1 < prof.length; k++) {
      const a = rows[k][1],
        b = rows[k + 1][0];
      for (let i = 0; i < n; i++) this.quad(a + i, a + i + 1, b + i + 1, b + i);
    }
    return base;
  }
  rod(a, b, r0, r1 = r0, n = 8, cap = true) {
    const L = len(sub(b, a));
    this.at(along(a, b), () =>
      this.lathe(
        cap
          ? [
              [0, 0],
              [r0 * 0.85, 0],
              [r0, r0 * 0.2],
              [r1, L - r1 * 0.2],
              [r1 * 0.85, L],
              [0, L],
            ]
          : [
              [r0, 0],
              [r1, L],
            ],
        n,
      ),
    );
  }
  tube(P, r, n = 6, o = {}) {
    let N = null,
      s = 0;
    const base = this.nv;
    for (let k = 0; k < P.length; k++) {
      const T = norm(sub(P[Math.min(P.length - 1, k + 1)], P[Math.max(0, k - 1)]));
      if (k) s += len(sub(P[k], P[k - 1]));
      if (!N) N = norm(cross(T, Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
      else N = norm(madd(N, T, -dot(N, T)));
      const B = cross(T, N),
        rr = typeof r === 'function' ? r(k / (P.length - 1)) : r;
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * 6.283185,
          d = add(mul(N, Math.cos(t)), mul(B, Math.sin(t)));
        this.vert(madd(P[k], d, rr), d, s, (i / n) * 6.283 * rr, (o.ao ?? 1) * (0.7 + 0.3 * (d[1] * 0.5 + 0.5)));
      }
    }
    for (let k = 0; k + 1 < P.length; k++)
      for (let i = 0; i < n; i++) {
        const a = base + k * (n + 1) + i,
          b = a + n + 1;
        this.quad(a, a + 1, b + 1, b);
      }
  }
  ball(c, r, sy = 1, n = 12, o) {
    const prof = [],
      m = Math.max(4, n >> 1);
    for (let k = 0; k <= m; k++) {
      const a = -Math.PI / 2 + (Math.PI * k) / m;
      prof.push([Math.max(0, Math.cos(a)) * r, Math.sin(a) * r * sy]);
    }
    this.at(frame(c), () => this.lathe(prof, n, o));
  }
  sheet(nu, nv, f) {
    const G = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) G.push(f(i / nu, j / nv));
    const base = this.nv,
      W = nu + 1,
      g = (i, j) => G[Math.min(nv, Math.max(0, j)) * W + Math.min(nu, Math.max(0, i))].p;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const q = G[j * W + i],
          n = norm(cross(sub(g(i + 1, j), g(i - 1, j)), sub(g(i, j + 1), g(i, j - 1))));
        this.vert(q.p, n, q.uv[0], q.uv[1], q.ao ?? 1, q.wear ?? 0, q.col || this.col);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * W + i;
        this.quad(a, a + 1, a + W + 1, a + W);
      }
  }
}

export function spline(P, n = 6) {
  const out = [],
    g = (i) => P[Math.max(0, Math.min(P.length - 1, i))];
  for (let i = 0; i + 1 < P.length; i++)
    for (let k = 0; k < n; k++) {
      const t = k / n,
        a = g(i - 1),
        b = g(i),
        c = g(i + 1),
        d = g(i + 2);
      out.push(
        [0, 1, 2].map(
          (e) =>
            0.5 *
            (2 * b[e] +
              (c[e] - a[e]) * t +
              (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t +
              (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t * t * t),
        ),
      );
    }
  out.push(P[P.length - 1]);
  return out;
}
