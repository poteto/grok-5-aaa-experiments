import { sub, scale, dot, cross, len, norm, clamp, mix, ss, perp, P3 } from '../lib.js';

export class Out {
  constructor(cap, bind) {
    this.cap = cap;
    this.n = 0;
    this.ni = 0;
    this.alloc(cap, bind);
    this.I = new Uint32Array(cap * 6);
  }
  alloc(cap, bind) {
    const mk = (k, s) => {
      const A = new Float32Array(cap * s);
      if (this[k]) A.set(this[k]);
      this[k] = A;
    };
    mk('P', 3);
    mk('N', 3);
    mk('U', 2);
    mk('C', 4);
    mk('W', 4);
    mk('E', 4);
    mk('G', 1);
    if (bind) mk('B', 3);
    this.cap = cap;
  }
  v(g, src) {
    if (this.n >= this.cap) this.alloc(this.cap * 2, !!this.B);
    const i = this.n++;
    for (let k = 0; k < 4; k++) {
      this.W[i * 4 + k] = g.wind[src * 4 + k];
      this.E[i * 4 + k] = g.extra[src * 4 + k];
    }
    if (this.B) for (let k = 0; k < 3; k++) this.B[i * 3 + k] = g.bind[src * 3 + k];
    this.C[i * 4 + 3] = g.color[src * 4 + 3];
    return i;
  }
  t(a, b, c) {
    if (this.ni + 3 > this.I.length) {
      const J = new Uint32Array(this.I.length * 2);
      J.set(this.I);
      this.I = J;
    }
    const P = this.P,
      N = this.N,
      A = a * 3,
      B = b * 3,
      C = c * 3;
    const ux = P[B] - P[A],
      uy = P[B + 1] - P[A + 1],
      uz = P[B + 2] - P[A + 2],
      vx = P[C] - P[A],
      vy = P[C + 1] - P[A + 1],
      vz = P[C + 2] - P[A + 2];
    const d =
      (uy * vz - uz * vy) * (N[A] + N[B] + N[C]) +
      (uz * vx - ux * vz) * (N[A + 1] + N[B + 1] + N[C + 1]) +
      (ux * vy - uy * vx) * (N[A + 2] + N[B + 2] + N[C + 2]);
    this.I[this.ni++] = a;
    if (d < 0) {
      this.I[this.ni++] = c;
      this.I[this.ni++] = b;
    } else {
      this.I[this.ni++] = b;
      this.I[this.ni++] = c;
    }
  }
  copy(g, T, warp) {
    if (!T.length) return;
    const map = (this.map ||= new Int32Array(g.position.length / 3)),
      I = g.index;
    this.gen = (this.gen || 0) + 1;
    const st = (this.stamp ||= new Int32Array(map.length)),
      gen = this.gen;
    for (const t of T) {
      const r = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const v = I[t + k];
        let m = map[v];
        if (st[v] !== gen) {
          m = this.v(g, v);
          map[v] = m;
          st[v] = gen;
          for (let j = 0; j < 3; j++) {
            this.P[m * 3 + j] = g.position[v * 3 + j];
            this.N[m * 3 + j] = g.normal[v * 3 + j];
            this.C[m * 4 + j] = g.color[v * 4 + j];
          }
          this.U[m * 2] = g.uv[v * 2];
          this.U[m * 2 + 1] = g.uv[v * 2 + 1];
          this.G[m] = g.gain[v];
          if (warp) warp(this, m);
        }
        r[k] = m;
      }
      if (this.ni + 3 > this.I.length) {
        const J = new Uint32Array(this.I.length * 2);
        J.set(this.I);
        this.I = J;
      }
      this.I[this.ni++] = r[0];
      this.I[this.ni++] = r[1];
      this.I[this.ni++] = r[2];
    }
  }
  done() {
    const n = this.n,
      o = {
        position: this.P.slice(0, n * 3),
        normal: this.N.slice(0, n * 3),
        uv: this.U.slice(0, n * 2),
        color: this.C.slice(0, n * 4),
        wind: this.W.slice(0, n * 4),
        extra: this.E.slice(0, n * 4),
        gain: this.G.slice(0, n),
        index: this.I.slice(0, this.ni),
      };
    if (this.B) o.bind = this.B.slice(0, n * 3);
    return o;
  }
}

const smp = (g, v) => {
  const n = norm(P3(g.normal, v));
  return [
    g.position[v * 3],
    g.position[v * 3 + 1],
    g.position[v * 3 + 2],
    n[0],
    n[1],
    n[2],
    g.uv[v * 2],
    g.uv[v * 2 + 1],
    g.color[v * 4],
    g.color[v * 4 + 1],
    g.color[v * 4 + 2],
    g.gain[v],
  ];
};
const mixS = (a, b, t) => {
  const o = new Array(12);
  for (let k = 0; k < 12; k++) o[k] = a[k] + (b[k] - a[k]) * t;
  return o;
};
const pos = (s) => [s[0], s[1], s[2]];
const triA = (g, t) => {
  const a = P3(g.position, g.index[t]);
  return 0.5 * len(cross(sub(P3(g.position, g.index[t + 1]), a), sub(P3(g.position, g.index[t + 2]), a)));
};
const vlist = (g, T) => {
  const S = new Set();
  for (const t of T) {
    S.add(g.index[t]);
    S.add(g.index[t + 1]);
    S.add(g.index[t + 2]);
  }
  return [...S];
};

function carrier(rows, xs, area, src, tris) {
  const c0 = mixS(rows[0][0], rows[0][1], 0.5),
    cl = rows[rows.length - 1],
    c1 = mixS(cl[0], cl[1], 0.5);
  const d = sub(pos(c1), pos(c0)),
    L = len(d);
  if (L < 1e-4) return null;
  let w = 0;
  for (const r of rows) w = Math.max(w, len(sub(pos(r[1]), pos(r[0]))) / 2);
  const mid = rows[Math.min(1, rows.length - 1)],
    b = sub(pos(mid[1]), pos(mid[0]));
  let n = norm(cross(d, b));
  const gn = [c0[3] + c1[3], c0[4] + c1[4], c0[5] + c1[5]];
  if (dot(n, gn) < 0) n = scale(n, -1);
  if (len(n) < 0.5 || w < 1e-5) return null;
  let qa = 0;
  for (let r = 1; r < rows.length; r++) {
    const a = pos(rows[r - 1][0]),
      b_ = pos(rows[r - 1][1]),
      c = pos(rows[r][1]),
      e = pos(rows[r][0]);
    qa += 0.5 * len(cross(sub(c, a), sub(e, b_)));
  }
  const dd = scale(d, 1 / L);
  return { rows, xs, area, qa, src, tris, L, w, n, d: dd, b: perp(b, dd), c0: pos(c0), c1: pos(c1) };
}

function separate(g, q) {
  const V = vlist(g, q.tris);
  if (V.length < 4 || V.length > 12) return null;
  const U = g.uv;
  V.sort((a, b) => U[a * 2 + 1] - U[b * 2 + 1]);
  const pair = (a, b) => (U[a * 2] < U[b * 2] ? [smp(g, a), smp(g, b)] : [smp(g, b), smp(g, a)]);
  let area = 0;
  for (const t of q.tris) area += triA(g, t);
  const n = V.length,
    r0 = pair(V[0], V[1]),
    r1 = pair(V[n - 3], V[n - 2]),
    tip = smp(g, V[n - 1]);
  if (n > 5) {
    const m = ((n - 1) >> 2) << 1;
    r1.splice(0, 2, ...pair(V[m], V[m + 1]));
  }
  const c0 = pos(mixS(r0[0], r0[1], 0.5)),
    c1 = pos(mixS(r1[0], r1[1], 0.5)),
    L = len(sub(pos(tip), c0));
  const xm = clamp(len(sub(c1, c0)) / (L || 1), 0.3, 0.85);
  const half = scale(sub(pos(r1[1]), pos(r1[0])), 0.5),
    du = (r1[1][6] - r1[0][6]) / 2;
  const tl = tip.slice(),
    tr = tip.slice();
  for (let k = 0; k < 3; k++) {
    tl[k] -= half[k];
    tr[k] += half[k];
  }
  tl[6] -= du * 0.8;
  tr[6] += du * 0.8;
  const h0 = scale(sub(pos(r0[1]), pos(r0[0])), 0.5),
    k0 = len(half) / (len(h0) || 1),
    m0 = mixS(r0[0], r0[1], 0.5);
  const f0 = [r0[0].slice(), r0[1].slice()];
  for (let k = 0; k < 3; k++) {
    f0[0][k] = m0[k] - h0[k] * k0;
    f0[1][k] = m0[k] + h0[k] * k0;
  }
  f0[0][6] = m0[6] + (r0[0][6] - m0[6]) * k0;
  f0[1][6] = m0[6] + (r0[1][6] - m0[6]) * k0;
  return carrier([f0, r1, [tl, tr]], [0, xm, 1], area, V[0], q.tris);
}

export function carriers(g, p) {
  const out = [];
  for (const q of p.pn.L) {
    const c = separate(g, q);
    if (!c) return null;
    out.push(c);
  }
  return out;
}

const shape = (x) =>
  x < 0.2
    ? mix(0.8, 1, ss(0, 0.2, x))
    : x < 0.55
      ? 1
      : Math.sqrt(Math.max(0, 1 - ((x - 0.55) / 0.47) ** 2)) * mix(1, 0.8, (x - 0.55) / 0.45);

export function template(cache, tier) {
  let t = cache.get(tier);
  if (t) return t;
  const V = [],
    I = [],
    add_ = (x, y, h) => (V.push(x, y, h), V.length / 3 - 1);
  const cup = 0.3,
    H = (x, y) => cup * (0.6 * Math.abs(y) + 0.4 * y * y);
  const rows = tier === 0 ? 10 : tier === 1 ? 6 : 3,
    cols = tier <= 1 ? 5 : 3,
    cut = tier === 0 ? 0.24 : tier === 1 ? 0.18 : 0;
  const R = [];
  for (let j = 0; j < rows; j++) {
    const x = (j / rows) * 0.93;
    let w = shape(x);
    if (tier <= 1 && j > 0) w *= j & 1 ? 1.06 : 1 - cut * (1 - 0.5 * x);
    const sh = tier <= 1 && j > 0 ? 0.5 / rows : 0,
      r = [];
    for (let c = 0; c < cols; c++) {
      const e = (c / (cols - 1)) * 2 - 1,
        y = e * w,
        q = tier === 0 && Math.abs(e) === 0.5 ? (j & 1 ? 0.06 : -0.04) : 0;
      r.push(add_(Math.min(0.97, x + sh * Math.abs(e)), y, H(x, y) + q));
    }
    R.push(r);
  }
  for (let j = 1; j < rows; j++)
    for (let c = 0; c < cols - 1; c++) {
      const a = R[j - 1][c],
        b = R[j - 1][c + 1],
        d = R[j][c],
        e = R[j][c + 1];
      I.push(a, b, e, a, e, d);
    }
  const tip = add_(1.02, 0.1, 0),
    last = R[rows - 1];
  for (let c = 0; c < cols - 1; c++) I.push(last[c], last[c + 1], tip);
  let A = 0;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3,
      b = I[i + 1] * 3,
      c = I[i + 2] * 3;
    A += Math.abs((V[b] - V[a]) * (V[c + 1] - V[a + 1]) - (V[b + 1] - V[a + 1]) * (V[c] - V[a])) / 2;
  }
  t = { V: Float32Array.from(V), I, A, cup };
  cache.set(tier, t);
  return t;
}

export function drawBlade(M, g, c, tp, o, warp, scratch) {
  const S = scratch,
    base = M.n,
    V = tp.V,
    nv = V.length / 3;
  const k = clamp(c.area / ((tp.A * c.qa) / 2), 0.5, 1.8) * o.wk * 0.97;
  const rows = c.rows,
    xs = c.xs,
    nr = rows.length,
    n = c.n;
  const arch = c.arch,
    tw = c.tw,
    tilt = c.tilt,
    cav = o.cav,
    nk = o.nk;
  warp.at(c.c0[0], c.c0[1], c.c0[2], c.c1[0], c.c1[1], c.c1[2]);
  for (let i = 0; i < nv; i++) {
    const x = V[i * 3],
      y = V[i * 3 + 1] * k,
      h = V[i * 3 + 2];
    let r = 0;
    while (r < nr - 2 && x > xs[r + 1]) r++;
    const f = (x - xs[r]) / (xs[r + 1] - xs[r]),
      fc = clamp(f),
      A = rows[r],
      B = rows[r + 1],
      s = (y + 1) / 2,
      sc = clamp(s, -0.1, 1.1);
    for (let j = 0; j < 3; j++) {
      const a = A[0][j] + (A[1][j] - A[0][j]) * s,
        b = B[0][j] + (B[1][j] - B[0][j]) * s;
      S[j] = a + (b - a) * f;
    }
    for (let j = 3; j < 12; j++) {
      const a = A[0][j] + (A[1][j] - A[0][j]) * sc,
        b = B[0][j] + (B[1][j] - B[0][j]) * sc;
      S[j] = a + (b - a) * fc;
    }
    const xc = clamp(x),
      ramp = Math.min(1, xc * 3);
    const z = (h + y * (tilt + tw * xc) * ramp) * c.w + arch * xc * (1 - xc) * c.L;
    const v = M.v(g, c.src);
    M.P[v * 3] = S[0] + n[0] * z;
    M.P[v * 3 + 1] = S[1] + n[1] * z;
    M.P[v * 3 + 2] = S[2] + n[2] * z;
    const sb = (-(tp.cup * (0.6 * Math.sign(y) + 0.8 * V[i * 3 + 1])) / k - (tilt + tw * xc) * ramp) * nk,
      sa = -arch * (1 - 2 * xc) * nk;
    M.N[v * 3] = S[3] + c.b[0] * sb + c.d[0] * sa;
    M.N[v * 3 + 1] = S[4] + c.b[1] * sb + c.d[1] * sa;
    M.N[v * 3 + 2] = S[5] + c.b[2] * sb + c.d[2] * sa;
    M.U[v * 2] = S[6];
    M.U[v * 2 + 1] = S[7];
    M.C[v * 4] = S[8];
    M.C[v * 4 + 1] = S[9];
    M.C[v * 4 + 2] = S[10];
    M.G[v] = S[11] + cav * (0.06 * Math.min(1, Math.abs(y)) - 0.05 * (1 - ramp) - 0.02);
    warp.apply(M, v);
  }
  const I = tp.I;
  for (let i = 0; i < I.length; i += 3) M.t(base + I[i], base + I[i + 1], base + I[i + 2]);
}

export function refineStrip(M, g, T, n, amp, p, warp, S, nk) {
  const U = g.uv,
    I = g.index,
    out = (v) => (U[v * 2] - 0.5) / 0.42,
    slope = ((amp * Math.PI) / p.hw) * nk;
  const A0 = p.A,
    sg = p.usign;
  for (const t of T) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2],
      A = smp(g, a),
      B = smp(g, b),
      C = smp(g, c);
    const oa = out(a),
      ob = out(b),
      oc = out(c),
      base = M.n,
      side = oa + ob + oc > 0 ? 1 : -1;
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const u = i / n,
          v = j / n,
          w = 1 - u - v;
        for (let k = 0; k < 12; k++) S[k] = A[k] * w + B[k] * u + C[k] * v;
        const e = clamp(Math.abs(oa * w + ob * u + oc * v)),
          z = amp * Math.sin(Math.PI * e),
          m = M.v(g, a);
        const dz = -slope * Math.cos(Math.PI * e) * side * sg * Math.min(1, e * 6);
        M.P[m * 3] = S[0] + S[3] * z;
        M.P[m * 3 + 1] = S[1] + S[4] * z;
        M.P[m * 3 + 2] = S[2] + S[5] * z;
        M.N[m * 3] = S[3] + A0[0] * dz;
        M.N[m * 3 + 1] = S[4] + A0[1] * dz;
        M.N[m * 3 + 2] = S[5] + A0[2] * dz;
        M.U[m * 2] = S[6];
        M.U[m * 2 + 1] = S[7];
        M.C[m * 4] = S[8];
        M.C[m * 4 + 1] = S[9];
        M.C[m * 4 + 2] = S[10];
        M.G[m] = S[11];
        warp.vert(M, m);
      }
    const id = (i, j) => base + i * (n + 1) - (i * (i - 1)) / 2 + j;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n - i; j++) {
        M.t(id(i, j), id(i + 1, j), id(i, j + 1));
        if (j < n - i - 1) M.t(id(i + 1, j), id(i + 1, j + 1), id(i, j + 1));
      }
  }
}
