import { Mesh, X, sub, scale, dot, cross, len, norm } from '../../../gen/kit.js';

export const PI = Math.PI,
  TAU = PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export class Cast extends Mesh {
  constructor(q = 1) {
    super(16384);
    this.q = q;
    this.cause = 1;
    this.occ = 0;
    this.voff = 0;
    this.uoff = 0;
    this.col = [1, 0, 0];
  }
  seg(n, lo = 6) {
    return Math.max(lo, Math.round(n * this.q));
  }
  V(p, n, u, v, cv = 0, cav = 0) {
    cav = clamp(cav + this.occ * (1 - cav));
    this.wind[1] = clamp(cv, -1, 1);
    this.wind[3] = cav;
    this.ex[0] = this.cause;
    return this.v(p[0], p[1], p[2], n[0], n[1], n[2], u + this.uoff, v + this.voff);
  }
  T(a, b, c) {
    const d = this.d,
      A = a * 20,
      B = b * 20,
      C = c * 20;
    const ux = d[B] - d[A],
      uy = d[B + 1] - d[A + 1],
      uz = d[B + 2] - d[A + 2],
      vx = d[C] - d[A],
      vy = d[C + 1] - d[A + 1],
      vz = d[C + 2] - d[A + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-18) return;
    if (
      nx * (d[A + 3] + d[B + 3] + d[C + 3]) +
        ny * (d[A + 4] + d[B + 4] + d[C + 4]) +
        nz * (d[A + 5] + d[B + 5] + d[C + 5]) >=
      0
    )
      this.tri(a, b, c);
    else this.tri(a, c, b);
  }
  Q(a, b, c, d) {
    this.T(a, b, c);
    this.T(a, c, d);
  }
  at(xf, fn) {
    const p = this.xf,
      u = this.uoff,
      v = this.voff;
    this.xf = p ? X.mul(p, xf) : xf;
    const M = this.xf;
    this.uoff = (M[3] * 7.31 + M[11] * 3.17 + M[7] * 1.3) % 5;
    this.voff = (M[7] * 5.13 + M[3] * 2.71 - M[11] * 4.3) % 5;
    fn(this);
    this.xf = p;
    this.uoff = u;
    this.voff = v;
    return this;
  }
  with(o, fn) {
    const keep = {};
    for (const k in o) {
      keep[k] = this[k];
      this[k] = o[k];
    }
    fn(this);
    Object.assign(this, keep);
    return this;
  }
  poly(P, n, cv = 0.2, cav = 0) {
    const t = norm(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : cross([0, 1, 0], n)),
      b = cross(n, t),
      ids = P.map((p) => this.V(p, n, dot(p, t), dot(p, b), cv, cav));
    for (let i = 1; i < ids.length - 1; i++) this.T(ids[0], ids[i], ids[i + 1]);
    return ids;
  }
}

export class Prof {
  constructor(r, y, q = 1) {
    this.p = [[r, y, 1]];
    this.q = q;
  }
  get r() {
    return this.p[this.p.length - 1][0];
  }
  get y() {
    return this.p[this.p.length - 1][1];
  }
  to(r, y, hard = 1) {
    if (Math.hypot(r - this.r, y - this.y) > 1e-6) this.p.push([r, y, hard]);
    return this;
  }
  up(h, dr = 0) {
    return this.to(this.r + dr, this.y + h);
  }
  inTo(r, h = 0) {
    return this.to(r, this.y + h);
  }
  out(d) {
    return this.to(this.r + d, this.y);
  }
  curve(n, f) {
    const r0 = this.r,
      y0 = this.y;
    n = Math.max(2, Math.round(n * this.q));
    for (let i = 1; i <= n; i++) {
      const [a, b] = f(i / n);
      this.p.push([r0 + a, y0 + b, i === n ? 1 : 0]);
    }
    return this;
  }
  torus(h, d, dr = 0, n = 6) {
    return this.curve(n, (t) => [d * Math.sin(PI * t) + dr * t, h * (0.5 - 0.5 * Math.cos(PI * t))]);
  }
  scotia(h, d, dr = 0, n = 5) {
    return this.curve(n, (t) => [-d * Math.sin(PI * t) + dr * t, h * t]);
  }
  cove(h, dr, flip = false, n = 5) {
    return this.curve(n, (t) => {
      const a = (t * PI) / 2;
      return flip ? [dr * (1 - Math.cos(a)), h * Math.sin(a)] : [dr * Math.sin(a), h * (1 - Math.cos(a))];
    });
  }
  ovolo(h, dr, flip = false, n = 5) {
    return this.curve(n, (t) => {
      const a = (t * PI) / 2;
      return flip ? [dr * Math.sin(a), h * (1 - Math.cos(a))] : [dr * (1 - Math.cos(a)), h * Math.sin(a)];
    });
  }
  ogee(h, dr, n = 7) {
    return this.curve(n, (t) => [dr * (t - Math.sin(TAU * t) / TAU), h * t]);
  }
}

function edges(P) {
  const N = [],
    L = [0];
  for (let i = 0; i < P.length - 1; i++) {
    const dr = P[i + 1][0] - P[i][0],
      dy = P[i + 1][1] - P[i][1],
      l = Math.hypot(dr, dy) || 1e-9;
    N.push([dy / l, -dr / l, l]);
    L.push(L[i] + l);
  }
  const cv = P.map((_, i) => {
    if (!i || i === P.length - 1) return 0;
    const a = N[i - 1],
      b = N[i];
    return clamp((Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) / 1.2) * (P[i][2] ? 1 : 2.2), -1, 1);
  });
  const cav = P.map((_, i) => {
    let c = 0;
    for (let j = 0; j < P.length; j++) if (cv[j] < 0) c = Math.max(c, -cv[j] * Math.exp(-Math.abs(L[i] - L[j]) / 0.02));
    return c * 0.8;
  });
  return { N, L, cv, cav };
}

export function turn(m, prof, n, o = {}) {
  const P = prof.p || prof,
    { N, L, cv, cav } = edges(P),
    a0 = o.a0 || 0,
    span = o.span || TAU;
  const uref = Math.max(0.02, P.reduce((s, p) => s + p[0], 0) / P.length),
    v0 = P[0][1];
  const ring = (i, nn) => {
    const [r, y] = P[i],
      b = m.n;
    for (let k = 0; k <= n; k++) {
      const a = a0 + (span * k) / n,
        c = Math.cos(a),
        s = Math.sin(a);
      let rr = r,
        nx = c * nn[0],
        nz = s * nn[0],
        e = cv[i],
        w = cav[i];
      if (o.mod) {
        const M = o.mod(a, i, r, y),
          da = 0.02,
          sl = (o.mod(a + da, i, r, y)[0] - o.mod(a - da, i, r, y)[0]) / (2 * da * Math.max(r, 0.01));
        rr = r + M[0];
        e = clamp(e + M[1], -1, 1);
        w = Math.max(w, M[2]);
        nx -= -s * sl * nn[0];
        nz -= c * sl * nn[0];
        const l = Math.hypot(nx, nn[1], nz) || 1;
        nx /= l;
        nz /= l;
        m.V([c * rr, y, s * rr], [nx, nn[1] / l, nz], ((span * k) / n) * uref, v0 + L[i], e, w);
        continue;
      }
      m.V(
        [c * rr, y, s * rr],
        r < 1e-6 ? [0, nn[1] >= 0 ? 1 : -1, 0] : [nx, nn[1], nz],
        ((span * k) / n) * uref,
        v0 + L[i],
        e,
        w,
      );
    }
    return b;
  };
  let prev = -1;
  for (let i = 0; i < P.length - 1; i++) {
    const A = prev >= 0 ? prev : ring(i, N[i]);
    const soft = i + 1 < P.length - 1 && !P[i + 1][2];
    let nb = N[i];
    if (soft) {
      const x = N[i][0] + N[i + 1][0],
        y = N[i][1] + N[i + 1][1],
        l = Math.hypot(x, y) || 1;
      nb = [x / l, y / l];
    }
    const B = ring(i + 1, nb);
    for (let k = 0; k < n; k++) m.Q(A + k, A + k + 1, B + k + 1, B + k);
    prev = soft ? B : -1;
  }
}

export function prism(m, prof, sides, o = {}) {
  const P = prof.p || prof,
    { N, L, cv, cav } = edges(P),
    a0 = o.a0 || 0,
    ch = o.chamfer ?? 0.006,
    v0 = P[0][1],
    half = PI / sides;
  const corner = (r, k, s) => {
    const a = a0 + k * 2 * half,
      hw = r * Math.tan(half) - ch,
      c = Math.cos(a),
      sn = Math.sin(a);
    return [c * r - sn * hw * s, sn * r + c * hw * s];
  };
  let u0 = 0;
  const r0 = P[0][0];
  for (let k = 0; k < sides; k++) {
    const a = a0 + k * 2 * half,
      w = 2 * r0 * Math.tan(half);
    for (let f = 0; f < 2; f++) {
      const fa = f ? a + half : a,
        c = Math.cos(fa),
        sn = Math.sin(fa);
      const pt = (r) => (f ? [corner(r, k, 1), corner(r, k + 1, -1)] : [corner(r, k, -1), corner(r, k, 1)]);
      const ua = f ? u0 + w - ch : u0 + ch,
        ub = f ? u0 + w + ch : u0 + w - ch;
      const row = (i, nn) => {
        const [p, q] = pt(P[i][0]),
          n = [c * nn[0], nn[1], sn * nn[0]],
          e = f ? Math.max(cv[i], 0.6) : cv[i];
        return [
          m.V([p[0], P[i][1], p[1]], n, ua, v0 + L[i], e, cav[i]),
          m.V([q[0], P[i][1], q[1]], n, ub, v0 + L[i], e, cav[i]),
        ];
      };
      let prev = null;
      for (let i = 0; i < P.length - 1; i++) {
        const A = prev || row(i, N[i]);
        const soft = i + 1 < P.length - 1 && !P[i + 1][2];
        let nb = N[i];
        if (soft) {
          const x = N[i][0] + N[i + 1][0],
            y = N[i][1] + N[i + 1][1],
            l = Math.hypot(x, y) || 1;
          nb = [x / l, y / l];
        }
        const B = row(i + 1, nb);
        m.Q(A[0], A[1], B[1], B[0]);
        prev = soft ? B : null;
      }
    }
    u0 += w;
  }
  const cap = (i, s) => {
    const pts = [];
    for (let k = 0; k < sides; k++)
      for (const e of [-1, 1]) {
        const p = corner(P[i][0], k, e);
        pts.push([p[0], P[i][1], p[1]]);
      }
    m.poly(pts, [0, s, 0], 0.3, 0);
  };
  if (o.top) cap(P.length - 1, 1);
  if (o.bottom) cap(0, -1);
}

export function flutes(m, y0, y1, r0, r1, nf, o = {}) {
  const H = y1 - y0,
    stop = o.stop ?? 0.03,
    fill = o.fill ?? 0.74,
    depth = o.depth ?? 0.13,
    a0 = o.a0 || 0,
    ent = o.ent ?? 0.004;
  const R = (y) => mix(r0, r1, (y - y0) / H) + ent * Math.sin(PI * clamp((y - y0) / H));
  const pitch = TAU / nf,
    hw = (pitch * r0 * fill) / 2;
  const K = m.q > 0.8 ? 5 : 4,
    E = 2;
  const S = [[y0, 0]];
  const ya = y0 + stop,
    yb = y1 - stop;
  for (let i = 0; i <= E; i++) {
    const t = ((i / E) * PI) / 2;
    S.push([ya + hw * (1 - Math.cos(t)), Math.sin(t)]);
  }
  const inner = yb - ya - 2 * hw,
    nI = Math.max(1, Math.round(inner / (o.step || (m.q > 0.8 ? 0.35 : 1.2))));
  for (let i = 1; i < nI; i++) S.push([ya + hw + (inner * i) / nI, 1]);
  for (let i = E; i >= 0; i--) {
    const t = ((i / E) * PI) / 2;
    S.push([yb - hw * (1 - Math.cos(t)), Math.sin(t)]);
  }
  S.push([y1, 0]);
  const grid = [];
  const per = [];
  per.push({ s: -fill / 2, g: 0, e: 1 });
  for (let i = 0; i <= K; i++) per.push({ t: (i / K) * 2 - 1, g: 1 });
  per.push({ s: fill / 2, g: 0, e: 1 });
  per.push({ s: 1 - fill / 2, g: 0, e: 1 });
  const W = per.length;
  for (let j = 0; j < S.length; j++) {
    const [y, op] = S[j],
      r = R(y),
      row = [];
    const wid = Math.max(0.12, op);
    for (let f = 0; f < nf; f++)
      for (const q of per) {
        let s,
          d = 0,
          cv = 0,
          cav = 0;
        if (q.g) {
          s = ((q.t * fill) / 2) * wid;
          const c = Math.sqrt(Math.max(0, 1 - q.t * q.t * 0.92));
          d = ((depth * r * (c - 0.28)) / 0.72) * op;
          cv = -0.5 * c * op;
          cav = (0.2 + 0.5 * c) * op;
        } else {
          s = q.s > 0.5 ? 1 - (fill / 2) * wid : ((Math.sign(q.s) * fill) / 2) * wid;
          cv = 0.6 * op;
        }
        const a = a0 + (f + s) * pitch,
          rr = r - d;
        row.push([Math.cos(a) * rr, y, Math.sin(a) * rr, cv, cav, (f + s) * pitch * r0]);
      }
    grid.push(row);
  }
  const base = m.n;
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  for (let j = 0; j < S.length; j++)
    for (let f = 0; f < nf; f++)
      for (let i = 0; i < W; i++) {
        const id = f * W + i,
          p = grid[j][id],
          q = per[i];
        let n;
        if (!q.g) {
          const a = a0 + (f + p[5] / r0 / pitch - f) * pitch,
            sl = (r0 - r1) / H;
          n = norm([Math.cos(a), sl, Math.sin(a)]);
        } else {
          const lo = i > 1 ? grid[j][id - 1] : p,
            hi = i < 1 + K ? grid[j][id + 1] : p,
            dn = grid[Math.max(0, j - 1)][id],
            up = grid[Math.min(S.length - 1, j + 1)][id];
          n = norm(cross(sub3(up, dn), sub3(hi, lo)));
          if (S[j][1] === 0) {
            const a = a0 + p[5] / r0;
            n = norm([Math.cos(a), (r0 - r1) / H, Math.sin(a)]);
          }
        }
        m.V(p, n, p[5], p[1], p[3], p[4]);
      }
  const RW = nf * W;
  for (let j = 0; j < S.length - 1; j++)
    for (let f = 0; f < nf; f++)
      for (let i = 0; i < W - 1; i++) {
        if (per[i].g !== per[i + 1].g) continue;
        const a = base + j * RW + f * W + i;
        m.Q(a, a + 1, a + 1 + RW, a + RW);
      }
}

export function patch(m, nu, nv, f, o = {}) {
  const G = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) G.push(f(i / nu, j / nv));
  const at = (i, j) => G[clamp(j, 0, nv) * (nu + 1) + clamp(i, 0, nu)],
    b = m.n,
    su = o.su || 0.1,
    sv = o.sv || 0.1;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const p = at(i, j);
      let n = cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j + 1), at(i, j - 1)));
      if (len(n) < 1e-12) n = [0, 1, 0];
      n = norm(n);
      if (o.flip) n = scale(n, -1);
      m.V(p, n, (i / nu) * su + (o.uo || 0), (j / nv) * sv + (o.uo || 0) * 1.7, p[3] || 0, p[4] || 0);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = b + j * (nu + 1) + i;
      m.Q(a, a + 1, a + nu + 2, a + nu + 1);
    }
}

export function bolt(m, p, dir, r = 0.014, roll = 0) {
  m.at(X.alignY(dir, p, roll), () =>
    m.with({ cause: m.cause * 1.5 }, () => {
      const fine = m.q > 0.8;
      if (fine)
        turn(
          m,
          [
            [r * 1.45, 0, 1],
            [r * 1.4, r * 0.22, 1],
            [r * 0.8, r * 0.24, 1],
          ],
          10,
        );
      const y = fine ? r * 0.22 : -0.002,
        h = y + r * 0.85,
        ring = (k, rr, yy) => [Math.cos((k * PI) / 3) * rr, yy, Math.sin((k * PI) / 3) * rr];
      for (let k = 0; k < 6; k++) {
        const a = ((k + 0.5) * PI) / 3,
          c = Math.cos(a),
          s = Math.sin(a);
        m.poly(
          [ring(k, r, y), ring(k + 1, r, y), ring(k + 1, r, h - r * 0.2), ring(k, r, h - r * 0.2)],
          [c, 0, s],
          0.5,
          0.1,
        );
        m.poly(
          [ring(k, r, h - r * 0.2), ring(k + 1, r, h - r * 0.2), ring(k + 1, r * 0.8, h), ring(k, r * 0.8, h)],
          norm([c, 1, s]),
          0.9,
          0,
        );
      }
      m.poly(
        [0, 1, 2, 3, 4, 5].map((k) => ring(k, r * 0.8, h)),
        [0, 1, 0],
        0.4,
        0,
      );
      if (fine)
        turn(
          m,
          [
            [r * 0.5, h, 1],
            [r * 0.5, h + r * 0.35, 1],
            [0, h + r * 0.45, 1],
          ],
          6,
        );
    }),
  );
}
export function rivet(m, p, dir, r = 0.012) {
  m.at(X.alignY(dir, p), () =>
    m.with({ cause: m.cause * 1.3 }, () =>
      turn(m, new Prof(r, -0.002, 0.6).ovolo(r * 0.65, -r, false, 3), m.seg(10, 6)),
    ),
  );
}

export function block(m, c, h, bev = 0.005, o = {}) {
  const [x, y, z] = h,
    b = Math.min(bev, x * 0.5, y * 0.5, z * 0.5);
  const P = (sx, sy, sz, k) => [
    c[0] + sx * (k === 0 ? x : x - b),
    c[1] + sy * (k === 1 ? y : y - b),
    c[2] + sz * (k === 2 ? z : z - b),
  ];
  const S = [-1, 1];
  for (let k = 0; k < 3; k++)
    for (const s of S) {
      const n = [0, 0, 0];
      n[k] = s;
      const u = (k + 1) % 3,
        v = (k + 2) % 3;
      m.poly(
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([i, j]) => {
          const q = [0, 0, 0];
          q[k] = s;
          q[u] = i;
          q[v] = j;
          return P(q[0], q[1], q[2], k);
        }),
        n,
        0.15,
        0,
      );
    }
  for (let k = 0; k < 3; k++) {
    const u = (k + 1) % 3,
      v = (k + 2) % 3;
    for (const i of S)
      for (const j of S) {
        const q = (t, f) => {
          const w = [0, 0, 0];
          w[k] = t;
          w[u] = i;
          w[v] = j;
          return P(w[0], w[1], w[2], f);
        };
        const n = [0, 0, 0];
        n[u] = i * 0.7071;
        n[v] = j * 0.7071;
        m.poly([q(-1, u), q(1, u), q(1, v), q(-1, v)], n, 0.8, 0);
      }
  }
  for (const i of S)
    for (const j of S)
      for (const k of S) m.poly([P(i, j, k, 0), P(i, j, k, 1), P(i, j, k, 2)], norm([i, j, k]), 0.9, 0);
}

export function slab(m, poly, t, bev = 0.004, o = {}) {
  let A = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    A += a[0] * b[1] - b[0] * a[1];
  }
  const P = A < 0 ? poly.slice().reverse() : poly,
    n = P.length,
    h = t / 2;
  const en = P.map((a, i) => {
    const b = P[(i + 1) % n],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  });
  const bis = P.map((_, i) => {
    const a = en[(i + n - 1) % n],
      b = en[i];
    let x = a[0] + b[0],
      y = a[1] + b[1];
    const l = Math.hypot(x, y) || 1;
    x /= l;
    y /= l;
    const k = 1 / Math.max(0.5, x * a[0] + y * a[1]);
    return [x * k, y * k];
  });
  const I = P.map((p, i) => [p[0] - bis[i][0] * bev, p[1] - bis[i][1] * bev]);
  for (const s of o.back === false ? [1] : [1, -1]) {
    m.poly(
      I.map((p) => [p[0], p[1], s * h]),
      [0, 0, s],
      0.15,
      0,
    );
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        e = en[i];
      m.poly(
        [
          [I[i][0], I[i][1], s * h],
          [I[j][0], I[j][1], s * h],
          [P[j][0], P[j][1], s * (h - bev)],
          [P[i][0], P[i][1], s * (h - bev)],
        ],
        norm([e[0], e[1], s]),
        0.8,
        0,
      );
    }
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      e = en[i];
    m.poly(
      [
        [P[i][0], P[i][1], -h + bev],
        [P[j][0], P[j][1], -h + bev],
        [P[j][0], P[j][1], h - bev],
        [P[i][0], P[i][1], h - bev],
      ],
      [e[0], e[1], 0],
      0.3,
      0,
    );
  }
}

export function leaf(m, a, r0, y0, h, flare, wid, o = {}) {
  const c = Math.cos(a),
    s = Math.sin(a),
    nv = m.seg(o.nv || 8, 4),
    nu = m.q > 0.8 ? 6 : 4,
    roll = o.roll ?? 0.5;
  const C = (t) => {
    const k = t * t;
    const over = ss(0.7, 1, t) * roll;
    return [r0 + flare * (0.15 * t + 0.85 * k) + over * h * 0.12, y0 + h * t - over * over * h * 0.35];
  };
  const W = (t) =>
    wid * 0.5 * (0.55 + 0.45 * Math.sin(PI * Math.min(1, t * 0.8 + 0.15))) * (1 - ss(0.72, 1.02, t) * 0.85);
  const side = (sg) =>
    patch(
      m,
      nu,
      nv,
      (u, t) => {
        const v = u * 2 - 1,
          p = C(t),
          q = C(Math.min(1, t + 0.02)),
          q0 = C(Math.max(0, t - 0.02));
        let tr = q[0] - q0[0],
          ty = q[1] - q0[1];
        const l = Math.hypot(tr, ty) || 1;
        tr /= l;
        ty /= l;
        const w = W(t),
          av = Math.abs(v),
          rib = Math.exp(-av * av * 30) * wid * 0.07,
          cup = av * av * wid * 0.12 - wid * 0.04;
        const lobe = o.lobes ? 1 - 0.18 * Math.pow(Math.abs(Math.sin(t * PI * o.lobes)), 3) * ss(0.2, 0.4, t) : 1;
        const off = sg > 0 ? rib + cup * (1 - ss(0.8, 1, t) * 0.5) : cup * 0.8 - 0.006;
        const R = p[0] + ty * off,
          Y = p[1] - tr * off,
          L = v * w * lobe;
        const ang = (L / Math.max(R, 0.03)) * (1 - t * 0.6),
          ca = Math.cos(a + ang),
          sa = Math.sin(a + ang),
          flat = L * t * 0.6;
        return [
          ca * R - sa * flat,
          Y,
          sa * R + ca * flat,
          sg > 0 ? (av < 0.2 ? 0.6 : av > 0.9 ? 0.6 : -0.2) : 0,
          sg > 0 ? (av > 0.2 && av < 0.8 ? 0.35 : 0.1) + (1 - t) * 0.4 : 0.7,
        ];
      },
      { flip: sg > 0, su: wid, sv: h, uo: a * 0.37 + y0 },
    );
  side(1);
  if (o.back !== false) side(-1);
}

export function rosette(m, r, petals = 6, d = r * 0.35) {
  const per = r < 0.03 || m.q < 0.8 ? 4 : 6;
  m.at(X.rotX(PI / 2), () =>
    turn(
      m,
      [
        [r, -0.003, 1],
        [r * 0.95, d * 0.4, 0],
        [r * 0.62, d * 0.62, 0],
        [r * 0.38, d * 0.5, 1],
        [r * 0.28, d * 1.0, 0],
        [0, d * 1.2, 1],
      ],
      petals * per,
      {
        mod: (a, i) => {
          if (i > 3) return [0, 0.3, 0];
          const k = Math.cos(a * petals);
          return [r * 0.14 * k * (i === 3 ? 0.3 : 1) - r * 0.1, k * 0.5, Math.max(0, -k) * 0.6];
        },
      },
    ),
  );
}

export const facing = (a, r, y) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return X.basis([s, 0, -c], [0, 1, 0], [c, 0, s], [c * r, y, s * r]);
};
export { X };

export function panelFace(m, hw, h, o = {}) {
  const b = o.border ?? hw * 0.3,
    d = o.depth ?? 0.012,
    arch = o.arch ?? true,
    n = m.q > 0.8 ? 8 : 5;
  const iw = hw - b,
    y0 = b * 1.2,
    y1 = h - b * 1.2;
  const O = [
    [-iw, y0],
    [iw, y0],
  ];
  if (arch)
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * PI;
      O.push([Math.cos(a) * iw, y1 - iw + Math.sin(a) * iw]);
    }
  else O.push([iw, y1], [-iw, y1]);
  const cy = (y0 + y1) / 2;
  const outer = O.map(([x, y], i) => {
    if (i === 0) return [-hw, 0];
    if (i === 1) return [hw, 0];
    if (!arch) return i === 2 ? [hw, h] : [-hw, h];
    const k = i - 2;
    if (k === 0) return [hw, y];
    if (k === n) return [-hw, y];
    const dx = x,
      dy = y - (y1 - iw),
      t = Math.min(Math.abs(dx) > 1e-9 ? hw / Math.abs(dx) : 1e9, (h - (y1 - iw)) / dy);
    return [dx * t, y1 - iw + dy * t];
  });
  const N = [0, 0, 1];
  for (let i = 0; i < O.length; i++) {
    const j = (i + 1) % O.length,
      A = outer[i],
      B = outer[j],
      pts = [
        [...O[i], 0],
        [...A, 0],
      ];
    for (const C of [
      [hw, h],
      [-hw, h],
    ])
      if (arch && i >= 2 && j >= 2) {
        const on1 = Math.abs(A[0] - C[0]) < 1e-6 && Math.abs(B[1] - h) < 1e-6 && Math.abs(A[1] - h) > 1e-6,
          on2 = Math.abs(B[0] - C[0]) < 1e-6 && Math.abs(A[1] - h) < 1e-6 && Math.abs(B[1] - h) > 1e-6;
        if (on1 || on2) pts.push([...C, 0]);
      }
    pts.push([...B, 0], [...O[j], 0]);
    m.poly(pts, N, 0.2, 0);
  }
  const bv = Math.min(0.006, d * 0.5);
  const inset = (k) =>
    O.map(([x, y], i) => {
      if (arch && i >= 2) {
        const dx = x,
          dy = y - (y1 - iw),
          l = Math.hypot(dx, dy);
        return [(dx / l) * (iw - k), y1 - iw + (dy / l) * (iw - k)];
      }
      return [x - Math.sign(x) * k, y < cy ? y + k : y - k];
    });
  const I1 = inset(bv),
    I2 = inset(bv * 1.3);
  for (let i = 0; i < O.length; i++) {
    const j = (i + 1) % O.length,
      ex = O[j][0] - O[i][0],
      ey = O[j][1] - O[i][1],
      l = Math.hypot(ex, ey) || 1,
      nx = -ey / l,
      ny = ex / l;
    m.poly(
      [
        [...O[i], 0],
        [...O[j], 0],
        [...I1[j], -bv],
        [...I1[i], -bv],
      ],
      norm([nx, ny, 1]),
      0.7,
      0,
    );
    m.poly(
      [
        [...I1[i], -bv],
        [...I1[j], -bv],
        [...I2[j], -d],
        [...I2[i], -d],
      ],
      [nx, ny, 0],
      -0.2,
      0.5,
    );
  }
  m.poly(
    I2.map((p) => [...p, -d]),
    N,
    -0.3,
    0.45,
  );
  return { iw, y0, y1, d };
}
