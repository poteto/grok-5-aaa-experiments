import { Geo, MAT } from '../station/geo.js';
export { MAT };
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const nrm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export function rng(seed = 1) {
  let s = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0 || 1;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 4; i++) f();
  f.r = (a, b) => a + (b - a) * f();
  f.s = () => f() * 2 - 1;
  return f;
}
const u8 = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);

export class Mason {
  constructor(o = {}) {
    this.g = new Geo(o.cap || 2048);
    this.map = o.map || ((p) => p);
    this.lv = o.lv || 0;
    this.e = o.e || 0.2;
    const k = o.key || [0, -1];
    this.L = nrm([k[0], o.keyUp ?? 0.6, k[1]]);
    this.ref = o.ref || null;
    this.con = o.con ?? 1;
    this.shade = o.shade || null;
    this.stone(MAT.DRESSED, [1, 1, 1]);
  }
  stone(mat, tint, o = {}) {
    this.mat = mat;
    this.tint = tint;
    this.seed = o.seed ?? 0.5;
    this.wear = o.wear ?? 0.35;
    this.k = o.k ?? 1;
    this.ao = o.ao ?? 1;
    this.cav = o.cav ?? 0;
    return this;
  }
  light(n) {
    const r = this.ref || [n[0], 0, n[2]],
      rl = Math.hypot(r[0], r[2]) || 1,
      R = [r[0] / rl, 0, r[2] / rl];
    const d = dot(n, this.L) - dot(R, this.L);
    return 2 ** (this.con * clamp(0.55 * n[1] + 0.75 * d, -1.1, 0.8));
  }
  put(p, n, k = 1, ao = 1, u = 0, v = 0, wear) {
    const g = this.g,
      s = this.shade ? this.shade(p, n) : 1;
    const t = this.k * k * this.light(n) * s,
      a = this.ao * ao * mix(1, s, 0.6);
    g.p0 = (this.mat | (u8(this.seed) << 8) | (u8(wear ?? this.wear) << 16) | (u8(this.cav) << 24)) >>> 0;
    g.p1 =
      (u8((this.tint[0] * t) / 2) |
        (u8((this.tint[1] * t) / 2) << 8) |
        (u8((this.tint[2] * t) / 2) << 16) |
        (u8(a) << 24)) >>>
      0;
    return g.v(p[0], p[1], p[2], n[0], n[1], n[2], u, v);
  }
  dir(p, h) {
    return sub(this.map(mad(p, nrm(h), 0.05)), this.map(p));
  }
  face(a, b, c, d, hint, o = {}) {
    const wa = this.map(a),
      nl = cross(sub(this.map(c), wa), sub(this.map(d), this.map(b)));
    if (len(nl) < 1e-9) return;
    if (dot(nl, this.dir(a, hint)) < 0) {
      const t = b;
      b = d;
      d = t;
      if (o.k && typeof o.k === 'function') {
        const f = o.k;
        o = { ...o, k: (u, v) => f(v, u) };
      }
      if (typeof o.ao === 'function') {
        const f = o.ao;
        o = { ...o, ao: (u, v) => f(v, u) };
      }
      [o] = [{ ...o, nu: o.nv, nv: o.nu }];
    }
    const lu = Math.max(len(sub(b, a)), len(sub(c, d))),
      lv = Math.max(len(sub(d, a)), len(sub(c, b)));
    const e = this.e * (o.fine || 1);
    const nu = o.nu ?? Math.max(1, Math.min(24, Math.round(lu / e))),
      nv = o.nv ?? Math.max(1, Math.min(24, Math.round(lv / e)));
    const W = nu + 1,
      P = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) P.push(this.map(lerp3(lerp3(a, b, i / nu), lerp3(d, c, i / nu), j / nv)));
    const at = (i, j) => P[clamp(j, 0, nv) * W + clamp(i, 0, nu)];
    const n0 = nrm(cross(sub(at(nu, nv), at(0, 0)), sub(at(0, nv), at(nu, 0))));
    const K = typeof o.k === 'function' ? o.k : () => o.k ?? 1,
      A = typeof o.ao === 'function' ? o.ao : () => o.ao ?? 1;
    const base = this.g.nv;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        let n = n0;
        if (!o.flat && (nu > 1 || nv > 1)) {
          const m = cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j + 1), at(i, j - 1)));
          if (len(m) > 1e-10) n = nrm(m);
        }
        this.put(at(i, j), n, K(i / nu, j / nv), A(i / nu, j / nv), (i / nu) * lu, (j / nv) * lv, o.wear);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const q = base + j * W + i;
        this.g.quad(q, q + 1, q + W + 1, q + W);
      }
  }
  tri(a, b, c, hint, o = {}) {
    const A = this.map(a);
    let B = this.map(b),
      C = this.map(c),
      nl = cross(sub(B, A), sub(C, A));
    if (len(nl) < 1e-10) return;
    if (dot(nl, this.dir(a, hint)) < 0) {
      const t = B;
      B = C;
      C = t;
      nl = mul(nl, -1);
    }
    const n = nrm(nl);
    const k = o.k ?? 1,
      ao = o.ao ?? 1;
    this.g.tri(
      this.put(A, n, k, ao, 0, 0, o.wear),
      this.put(B, n, k, ao, 0.1, 0, o.wear),
      this.put(C, n, k, ao, 0, 0.1, o.wear),
    );
  }
  hex(P, ch, skip = 0, o = {}) {
    const ctr = mul(
      P.reduce((s, p) => add(s, p), [0, 0, 0]),
      1 / 8,
    );
    const F = [
      [0, 2, 6, 4],
      [1, 3, 7, 5],
      [0, 4, 5, 1],
      [2, 3, 7, 6],
      [0, 1, 3, 2],
      [4, 6, 7, 5],
    ];
    if (this.lv >= 2) ch = 0;
    const fo = (f) => ({ ...(o.all || {}), ...(o.face ? o.face(f) : {}) });
    if (ch <= 0) {
      F.forEach((f, i) => {
        if (skip & (1 << i)) return;
        const q = f.map((k) => P[k]);
        this.face(q[0], q[1], q[2], q[3], sub(q[0], ctr), fo(i));
      });
      return;
    }
    const ins = P.map((p, k) =>
      [0, 1, 2].map((ax) => {
        let r = p;
        for (let x = 0; x < 3; x++)
          if (x !== ax) {
            const d = sub(P[k ^ (1 << x)], p),
              l = len(d) || 1;
            r = mad(r, d, Math.min(ch, l * 0.3) / l);
          }
        return r;
      }),
    );
    const off = (i) => skip & (1 << i);
    const pt = (k, ax) => {
      let r = P[k];
      for (let x = 0; x < 3; x++)
        if (x !== ax && !off(x * 2 + ((k >> x) & 1))) {
          const d = sub(P[k ^ (1 << x)], P[k]),
            l = len(d) || 1;
          r = mad(r, d, Math.min(ch, l * 0.3) / l);
        }
      return r;
    };
    for (let k = 0; k < 8; k++) for (let ax = 0; ax < 3; ax++) ins[k][ax] = pt(k, ax);
    F.forEach((f, i) => {
      if (off(i)) return;
      const ax = i >> 1,
        q = f.map((k) => ins[k][ax]);
      this.face(q[0], q[1], q[2], q[3], sub(P[f[0]], ctr), fo(i));
    });
    const bev = { k: o.bk ?? 1.12, wear: 0.7, ao: o.bao ?? 1 };
    for (let ax = 0; ax < 3; ax++) {
      const o1 = (ax + 1) % 3,
        o2 = (ax + 2) % 3;
      for (let b1 = 0; b1 < 2; b1++)
        for (let b2 = 0; b2 < 2; b2++) {
          if (off(o1 * 2 + b1) || off(o2 * 2 + b2)) continue;
          const k = (b1 << o1) | (b2 << o2),
            k2 = k | (1 << ax);
          const n = Math.max(1, Math.min(24, Math.round(len(sub(P[k2], P[k])) / this.e)));
          this.face(ins[k][o1], ins[k2][o1], ins[k2][o2], ins[k][o2], sub(P[k], ctr), { ...bev, nu: n, nv: 1 });
        }
    }
    for (let k = 0; k < 8; k++) {
      if (off(k & 1) || off(2 + ((k >> 1) & 1)) || off(4 + ((k >> 2) & 1))) continue;
      this.tri(ins[k][0], ins[k][1], ins[k][2], sub(P[k], ctr), bev);
    }
  }
  box(x0, y0, z0, x1, y1, z1, ch, skip, o) {
    if (x0 > x1) [x0, x1] = [x1, x0];
    if (y0 > y1) [y0, y1] = [y1, y0];
    if (z0 > z1) [z0, z1] = [z1, z0];
    this.hex(
      [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k & 1 ? x1 : x0, k & 2 ? y1 : y0, k & 4 ? z1 : z0]),
      ch,
      skip,
      o,
    );
  }
  sweep(n, sec, at, o = {}) {
    if (this.lv >= 1) {
      const f = sec.filter((p, i) => p[4] || i === 0 || i === sec.length - 1 || (this.lv === 1 && p[4] !== -1));
      if (f.length >= 3) sec = f;
    }
    const ctr = sec.reduce((s, p) => [s[0] + p[0] / sec.length, s[1] + p[1] / sec.length], [0, 0]);
    const m = sec.length,
      segs = o.open ? m - 1 : m;
    let area = 0;
    for (let i = 0; i < m; i++) {
      const p = sec[i],
        q = sec[(i + 1) % m];
      area += p[0] * q[1] - q[0] * p[1];
    }
    const sg = area > 0 ? 1 : -1;
    for (let i = 0; i < segs; i++) {
      const p = sec[i],
        q = sec[(i + 1) % m],
        ds = q[0] - p[0],
        dt = q[1] - p[1],
        l = Math.hypot(ds, dt);
      if (l < 1e-6) continue;
      if (o.skipSeg && o.skipSeg(i, p, q)) continue;
      const os = (sg * dt) / l,
        ot = (-sg * ds) / l,
        ms = (p[0] + q[0]) / 2,
        mt = (p[1] + q[1]) / 2;
      const kp = p[2] ?? 1,
        kq = q[2] ?? 1,
        ap = p[3] ?? 1,
        aq = q[3] ?? 1;
      const W = n + 1,
        A = [],
        B = [];
      for (let j = 0; j <= n; j++) {
        A.push(this.map(at(j, p[0], p[1])));
        B.push(this.map(at(j, q[0], q[1])));
      }
      const h = sub(this.map(at(0, ms + os * 0.1, mt + ot * 0.1)), this.map(at(0, ms, mt)));
      let acc = 0;
      for (let j = 0; j < n; j++)
        acc += dot(
          cross(sub(B[j + 1], A[j]), sub(B[j], A[j + 1])),
          j === 0 ? h : sub(this.map(at(j, ms + os * 0.1, mt + ot * 0.1)), this.map(at(j, ms, mt))),
        );
      const flip = acc < 0,
        base = this.g.nv;
      let u = 0;
      for (let j = 0; j <= n; j++) {
        const j0 = Math.max(0, j - 1),
          j1 = Math.min(n, j + 1);
        let nn = cross(sub(B[j1], A[j0]), sub(B[j0], A[j1]));
        nn = nrm(flip ? mul(nn, -1) : nn);
        if (j) u += len(sub(A[j], A[j - 1]));
        const ek = o.along ? o.along(j / n) : 1;
        this.put(A[j], nn, kp * ek, ap, u, 0, o.wear);
        this.put(B[j], nn, kq * ek, aq, u, l, o.wear);
      }
      for (let j = 0; j < n; j++) {
        const a = base + j * 2;
        if (flip) this.g.quad(a, a + 1, a + 3, a + 2);
        else this.g.quad(a, a + 2, a + 3, a + 1);
      }
      void W;
    }
    if (o.caps !== false)
      for (const j of [0, n]) {
        const c = at(j, ctr[0], ctr[1]),
          other = at(j ? n - 1 : 1, ctr[0], ctr[1]),
          h = sub(c, other);
        for (let i = 0; i < m; i++) {
          const p = sec[i],
            q = sec[(i + 1) % m];
          this.tri(c, at(j, p[0], p[1]), at(j, q[0], q[1]), h, { k: o.capK ?? 0.95 });
        }
      }
  }
}

export function levels(make, o, errs = [0, 0.03, 0.07]) {
  const out = [];
  errs.forEach((err, lv) => {
    const M = new Mason({ ...o, lv, e: (o.e || 0.2) * [1, 2.5, 8][lv] });
    make(M);
    out.push({ geo: M.g, err });
  });
  return out;
}

Mason.prototype.grid = function (nu, nv, f, hint, crease = 0.8) {
  const W = nu + 1,
    S = [],
    P = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const s = f(i, j);
      S.push(s);
      P.push(this.map(s.p));
    }
  const FN = [],
    UN = [];
  let acc = 0;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * W + i,
        n = cross(sub(P[a + W + 1], P[a]), sub(P[a + W], P[a + 1]));
      FN.push(n);
      const q = S[a].p,
        h = hint(q, i, j);
      acc += dot(n, sub(this.map(mad(q, h, 0.1)), P[a]));
    }
  const sg = acc < 0 ? -1 : 1;
  for (const n of FN) UN.push(mul(nrm(n), sg));
  const cache = new Map();
  const vert = (i, j, ci, cj) => {
    const n0 = UN[cj * nu + ci];
    let x = 0,
      y = 0,
      z = 0,
      mask = 0,
      b = 0;
    for (let v = j - 1; v <= j; v++)
      for (let u = i - 1; u <= i; u++, b++) {
        if (u < 0 || v < 0 || u >= nu || v >= nv) continue;
        const c = v * nu + u;
        if (dot(UN[c], n0) < crease) continue;
        mask |= 1 << b;
        x += FN[c][0];
        y += FN[c][1];
        z += FN[c][2];
      }
    const id = j * W + i,
      key = id * 16 + mask;
    let r = cache.get(key);
    if (r === undefined) {
      const s = S[id];
      r = this.put(P[id], nrm([x * sg, y * sg, z * sg]), s.k ?? 1, s.ao ?? 1, s.u ?? i * 0.15, s.v ?? j * 0.15, s.wear);
      cache.set(key, r);
    }
    return r;
  };
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      if (len(FN[j * nu + i]) < 1e-10) continue;
      const a = vert(i, j, i, j),
        b = vert(i + 1, j, i, j),
        c = vert(i + 1, j + 1, i, j),
        d = vert(i, j + 1, i, j);
      if (sg < 0) this.g.quad(a, d, c, b);
      else this.g.quad(a, b, c, d);
    }
};

Mason.prototype.carved = function (L, H, D, ch, cuts, skip = 0, o = {}) {
  const E = [L, H, D],
    C = [L / 2, H / 2, D / 2];
  const pl = (c) => {
    const n = nrm(c.n);
    return { n, d: dot(n, c.o) };
  };
  const planes = cuts.map((c) => (c.all ? c.all.map(pl) : [pl(c)]));
  const shape = (p) => {
    let q = p.slice();
    const dist = q.map((v, a) => Math.min(v, E[a] - v));
    const near = [0, 1, 2].filter((a) => dist[a] < ch);
    if (near.length >= 2) {
      let s = 0;
      for (const a of near) s += ch - dist[a];
      const ex = s - ch;
      if (ex > 0) for (const a of near) q[a] += (q[a] < C[a] ? 1 : -1) * (ex / near.length);
    }
    let cut = 0;
    for (const C2 of planes) {
      let e = 1e9,
        w = null;
      for (const c of C2) {
        const d = dot(c.n, q) - c.d;
        if (d < e) {
          e = d;
          w = c;
        }
      }
      if (e > 0) {
        q = mad(q, w.n, -e);
        cut = Math.max(cut, e);
      }
    }
    return { q, cut };
  };
  const axis = (l) => {
    const n = Math.max(1, Math.min(o.max || 28, Math.round(l / (this.e * (o.fine || 0.8))))),
      a = [0];
    if (this.lv < 2 && l > ch * 3) a.push(ch);
    for (let i = 1; i < n; i++) {
      const v = (l * i) / n;
      if (v > ch * 1.5 && v < l - ch * 1.5) a.push(v);
    }
    if (this.lv < 2 && l > ch * 3) a.push(l - ch);
    a.push(l);
    return a;
  };
  const AX = E.map(axis);
  for (let f = 0; f < 6; f++) {
    if (skip & (1 << f)) continue;
    const ax = f >> 1,
      hi = f & 1,
      u = (ax + 1) % 3,
      v = (ax + 2) % 3,
      U = AX[u],
      V = AX[v];
    const out = [0, 0, 0];
    out[ax] = hi ? 1 : -1;
    this.grid(
      U.length - 1,
      V.length - 1,
      (i, j) => {
        const p = [0, 0, 0];
        p[ax] = hi ? E[ax] : 0;
        p[u] = U[i];
        p[v] = V[j];
        const { q, cut } = shape(p),
          c = ss(0, 0.04, cut);
        const r = {
          p: o.warp ? o.warp(q) : q,
          k: mix(1, o.fresh ?? 1.3, c),
          ao: 1,
          wear: mix(this.wear, 0.8, c),
          u: U[i],
          v: V[j],
        };
        if (o.shade) o.shade(r, q, f);
        return r;
      },
      () => out,
      0.85,
    );
  }
};
