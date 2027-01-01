import { add, sub, scale, madd, dot, cross, len, norm, makeRng, TAU, clamp, mix, ss, anyPerp } from './plants-flora.js';

export const ST = { r: 0.05, g: 0.09, b: 0.02, ao: 1, sw: 0, ph: 0, fl: 0, st: 0.5, e0: 1, e1: 0.4, e2: 0.5, e3: 0.6 };
export function reserve(m, nv, ni) {
  while (m.n + nv >= m.cap) m.grow();
  while (m.ni + ni + 6 > m.idx.length) {
    const i = new Uint32Array(m.idx.length * 2);
    i.set(m.idx);
    m.idx = i;
  }
}
export function V(m, x, y, z, nx, ny, nz, u, v) {
  if (m.n >= m.cap) m.grow();
  const d = m.d,
    o = m.n * 20;
  d[o] = x;
  d[o + 1] = y;
  d[o + 2] = z;
  d[o + 3] = nx;
  d[o + 4] = ny;
  d[o + 5] = nz;
  d[o + 6] = u;
  d[o + 7] = v;
  d[o + 8] = ST.r;
  d[o + 9] = ST.g;
  d[o + 10] = ST.b;
  d[o + 11] = ST.ao;
  d[o + 12] = ST.sw;
  d[o + 13] = ST.ph;
  d[o + 14] = ST.fl;
  d[o + 15] = ST.st;
  d[o + 16] = ST.e0;
  d[o + 17] = ST.e1;
  d[o + 18] = ST.e2;
  d[o + 19] = ST.e3;
  return m.n++;
}
export function T(m, a, b, c) {
  if (m.ni + 9 > m.idx.length) reserve(m, 0, 3);
  const I = m.idx,
    k = m.ni;
  I[k] = a;
  I[k + 1] = b;
  I[k + 2] = c;
  m.ni = k + 3;
}
export function TO(m, a, b, c) {
  const d = m.d,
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
  if (nx * (d[A + 3] + d[B + 3]) + ny * (d[A + 4] + d[B + 4]) + nz * (d[A + 5] + d[B + 5]) < 0) T(m, a, c, b);
  else T(m, a, b, c);
}
export function setCol(c, k = 1) {
  ST.r = c[0] * k;
  ST.g = c[1] * k;
  ST.b = c[2] * k;
}
export function setEx(mode, dmg, age, rnd, tr) {
  ST.e0 = mode + clamp(dmg, 0, 0.98) * 0.99;
  ST.e1 = clamp(age);
  ST.e2 = rnd;
  ST.e3 = clamp(tr);
}
export function finishNormals(m, v0, i0, keep = 0.5) {
  const n = m.n - v0;
  if (n <= 0) return;
  const d = m.d,
    I = m.idx,
    acc = accBuf(n);
  for (let t = i0; t < m.ni; t += 3) {
    let a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    const A = a * 20;
    let B = b * 20,
      C = c * 20;
    const ux = d[B] - d[A],
      uy = d[B + 1] - d[A + 1],
      uz = d[B + 2] - d[A + 2],
      vx = d[C] - d[A],
      vy = d[C + 1] - d[A + 1],
      vz = d[C + 2] - d[A + 2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const ref =
      nx * (d[A + 3] + d[B + 3] + d[C + 3]) +
      ny * (d[A + 4] + d[B + 4] + d[C + 4]) +
      nz * (d[A + 5] + d[B + 5] + d[C + 5]);
    if (ref < 0) {
      I[t + 1] = c;
      I[t + 2] = b;
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    a = (a - v0) * 3;
    b = (b - v0) * 3;
    c = (c - v0) * 3;
    acc[a] += nx;
    acc[a + 1] += ny;
    acc[a + 2] += nz;
    acc[b] += nx;
    acc[b + 1] += ny;
    acc[b + 2] += nz;
    acc[c] += nx;
    acc[c + 1] += ny;
    acc[c + 2] += nz;
  }
  const g = 1 - keep;
  for (let i = 0; i < n; i++) {
    const o = (v0 + i) * 20 + 3,
      k = i * 3;
    let l = Math.sqrt(acc[k] * acc[k] + acc[k + 1] * acc[k + 1] + acc[k + 2] * acc[k + 2]);
    if (l < 1e-14) continue;
    l = g / l;
    let x = d[o] * keep + acc[k] * l,
      y = d[o + 1] * keep + acc[k + 1] * l,
      z = d[o + 2] * keep + acc[k + 2] * l;
    l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    d[o] = x * l;
    d[o + 1] = y * l;
    d[o + 2] = z * l;
  }
}
let ACC = new Float32Array(30000);
function accBuf(n) {
  if (ACC.length < n * 3) ACC = new Float32Array(n * 6);
  ACC.fill(0, 0, n * 3);
  return ACC;
}

export function stalk(m, pts, r0, r1, seg, o = {}) {
  const n = pts.length - 1;
  if (n < 1) return;
  let tx = pts[1][0] - pts[0][0],
    ty = pts[1][1] - pts[0][1],
    tz = pts[1][2] - pts[0][2],
    l = Math.hypot(tx, ty, tz) || 1;
  tx /= l;
  ty /= l;
  tz /= l;
  let N = anyPerp([tx, ty, tz]),
    nx = N[0],
    ny = N[1],
    nz = N[2];
  const b = m.n;
  let L = 0;
  const rf = o.rf || ((t) => mix(r0, r1, t)),
    bark = o.bark,
    W = bark ? seg + 1 : seg;
  for (let i = 0; i <= n; i++) {
    const p = pts[i],
      A = pts[Math.max(0, i - 1)],
      C = pts[Math.min(n, i + 1)];
    tx = C[0] - A[0];
    ty = C[1] - A[1];
    tz = C[2] - A[2];
    l = Math.hypot(tx, ty, tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    const dn = nx * tx + ny * ty + nz * tz;
    nx -= tx * dn;
    ny -= ty * dn;
    nz -= tz * dn;
    l = Math.hypot(nx, ny, nz);
    if (l < 1e-5) {
      N = anyPerp([tx, ty, tz]);
      nx = N[0];
      ny = N[1];
      nz = N[2];
    } else {
      nx /= l;
      ny /= l;
      nz /= l;
    }
    const bx = ty * nz - tz * ny,
      by = tz * nx - tx * nz,
      bz = tx * ny - ty * nx;
    if (i) L += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]);
    const t = i / n,
      r = rf(t);
    if (o.fn) o.fn(t, i);
    for (let k = 0; k < W; k++) {
      const a = (k / seg) * TAU,
        c = Math.cos(a),
        s = Math.sin(a),
        dx = nx * c + bx * s,
        dy = ny * c + by * s,
        dz = nz * c + bz * s;
      V(
        m,
        p[0] + dx * r,
        p[1] + dy * r,
        p[2] + dz * r,
        dx,
        dy,
        dz,
        bark ? a * r : 0.3 + (0.4 * k) / seg,
        bark ? L : 0.3 + t * 0.3,
      );
    }
    if (i)
      for (let k = 0; k < seg; k++) {
        const q0 = b + (i - 1) * W,
          k1 = bark ? k + 1 : (k + 1) % seg;
        T(m, q0 + k, q0 + k1, q0 + W + k1);
        T(m, q0 + k, q0 + W + k1, q0 + W + k);
      }
  }
  if (o.cap) {
    const p = pts[n],
      e = b + n * W,
      rr = rf(1) * 0.6;
    const c = V(m, p[0] + tx * rr, p[1] + ty * rr, p[2] + tz * rr, tx, ty, tz, bark ? 0 : 0.5, bark ? L : 0.6);
    for (let k = 0; k < seg; k++) T(m, c, e + k, e + (bark ? k + 1 : (k + 1) % seg));
  }
}
export function ribbon(m, pts, sides, ups, w0, w1, fn) {
  const n = pts.length - 1,
    b = m.n;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      p = pts[i],
      s = sides[i],
      u = ups[i],
      w = mix(w0, w1, t);
    if (fn) fn(t, i);
    V(m, p[0] - s[0] * w, p[1] - s[1] * w, p[2] - s[2] * w, u[0], u[1], u[2], 0.45, 0.4);
    V(m, p[0] + s[0] * w, p[1] + s[1] * w, p[2] + s[2] * w, u[0], u[1], u[2], 0.55, 0.4);
    if (i) {
      const q = b + i * 2;
      TO(m, q - 2, q - 1, q + 1);
      TO(m, q - 2, q + 1, q);
    }
  }
}
class Tpl {
  constructor() {
    this.v = [];
    this.i = [];
  }
  add(a, b, h, na, nb, nh, u, v, k = 1) {
    this.v.push(a, b, h, na, nb, nh, u, v, k);
    return this.v.length / 9 - 1;
  }
  tri(a, b, c) {
    const q = this.v,
      A = a * 9,
      B = b * 9,
      C = c * 9;
    const z = (q[B] - q[A]) * (q[C + 1] - q[A + 1]) - (q[B + 1] - q[A + 1]) * (q[C] - q[A]);
    if (z < 0) this.i.push(a, c, b);
    else this.i.push(a, b, c);
  }
  done() {
    return { v: Float32Array.from(this.v), i: Uint16Array.from(this.i), nv: this.v.length / 9, nt: this.i.length / 3 };
  }
}
const LC = [];
export function lamina(kind) {
  if (LC[kind]) return LC[kind];
  const t = new Tpl(),
    cup = kind === 2 ? -0.6 : 0.2,
    P = (a, b, k) => {
      const e = Math.sign(b),
        aa = clamp(a);
      return t.add(
        a,
        b + 0.25 * aa * aa,
        0.5 * aa * (1 - aa) + cup * e * e + 0.12 * b * aa,
        -0.09 * (1 - 2 * aa),
        -(cup * 0.9 * e + 0.075 * aa),
        1,
        0.5 + 0.5 * e,
        aa,
        k,
      );
    };
  const c = P(-0.04, 0, 0.94),
    r1 = P(0.15, 1.08, 1.01),
    l1 = P(0.22, -1, 1),
    r2 = P(0.62, 0.88, 1.05),
    l2 = P(0.7, -0.85, 1.04),
    e = P(1.04, 0, 1.05);
  if (kind === 1) {
    const k = P(0.42, 0, 0.99);
    t.tri(c, l1, k);
    t.tri(c, k, r1);
    t.tri(l1, l2, k);
    t.tri(r1, k, r2);
    t.tri(l2, e, k);
    t.tri(k, e, r2);
  } else {
    t.tri(c, l1, r1);
    t.tri(l1, l2, r1);
    t.tri(r1, l2, r2);
    t.tri(r2, l2, e);
  }
  return (LC[kind] = t.done());
}
const SC = [];
export function strapTpl(n) {
  if (SC[n]) return SC[n];
  const t = new Tpl(),
    P = (a, e, k) => {
      const w = Math.pow(Math.sin((Math.min(1, a * 1.0 + 0.22) / 1.22) * Math.PI), 0.6);
      return t.add(
        a,
        e * w + 0.5 * a * a,
        0.25 * e * e * w - 0.6 * a * a + 0.1 * e * a,
        0.15 * a - 0.05,
        -0.3 * e,
        1,
        0.5 + 0.48 * e,
        a,
        k,
      );
    };
  let l = P(0, -0.8, 0.9),
    r = P(0.02, 0.8, 0.92);
  for (let i = 1; i <= n; i++) {
    const a = i / (n + 0.6),
      l2 = P(a, -1, 1 + 0.06 * a),
      r2 = P(a + 0.06 / n, 1, 1.03 + 0.06 * a);
    t.tri(l, r, r2);
    t.tri(l, r2, l2);
    l = l2;
    r = r2;
  }
  t.tri(l, r, P(1.04, 0, 1.08));
  return (SC[n] = t.done());
}
const FANS = [];
export function fanTpl(level) {
  if (FANS[level]) return FANS[level];
  if (level === 0) return (FANS[0] = fanLow());
  const t = new Tpl();
  const K = [4, 5, 8, 12][level];
  const rim = [];
  for (let i = 0; i < K; i++) {
    const u = i / (K - 1),
      th = mix(-1.25, 1.3, u);
    let rad = 1 - 0.08 * Math.abs(th);
    if (level >= 2 && i % 4 === 2) rad *= 0.82;
    if (level === 3 && i % 4 === 2) rad = 0.78;
    if (level === 1) rad *= 1.04;
    rim.push([0.62 + Math.cos(th) * 0.4 * rad, Math.sin(th) * rad + 0.06]);
  }
  const cup = 0.32;
  const pt = (a, b, inner) => {
    const ra = (a - 0.6) * 2.2,
      rb = b;
    const h = cup * (ra * ra * 0.6 + rb * rb) - 0.15 * a * a;
    return t.add(
      a,
      b,
      h,
      -ra * 0.45 + 0.15 * a,
      -rb * 0.6,
      1,
      clamp(0.5 + b * 0.45, 0.02, 0.98),
      clamp(a),
      inner ? 0.93 : 1.06 + (a < 0.1 ? -0.15 : 0),
    );
  };
  const c = pt(0, 0, 0),
    k = pt(0.6, 0.04, 1),
    R = rim.map(([a, b]) => pt(a, b, 0));
  t.tri(c, R[0], k);
  for (let i = 0; i < K - 1; i++) t.tri(k, R[i], R[i + 1]);
  t.tri(k, R[K - 1], c);
  return (FANS[level] = t.done());
}
function fanLow() {
  const t = new Tpl(),
    Q = [
      [0, 0],
      [0.5, -0.78],
      [0.9, -0.62],
      [1.05, 0.08],
      [0.88, 0.75],
      [0.48, 0.85],
    ];
  const I = Q.map(([a, b], i) => {
    const ra = (a - 0.6) * 2,
      rb = b;
    return t.add(
      a,
      b,
      0.25 * (Math.abs(ra) * 0.5 + Math.abs(rb)) * (i === 0 ? 0.4 : 1),
      -ra * 0.35,
      -rb * 0.5,
      1,
      0.5 + b * 0.45,
      clamp(a),
      i ? 1.03 : 0.9,
    );
  });
  t.tri(I[0], I[1], I[5]);
  t.tri(I[1], I[2], I[5]);
  t.tri(I[5], I[2], I[4]);
  t.tri(I[2], I[3], I[4]);
  return t.done();
}
const env1 = (a, base = 0.8, tail = 0.6) =>
  mix(base, 1, ss(0, 0.12, a)) * Math.pow(Math.max(0, 1 - Math.pow(clamp(a), 2.1)), tail);
export function pinnaTpl(spec, asp, budget, variant = 0) {
  const ai = Math.round(clamp(asp, 4, 14)),
    lvl = levelFor(budget);
  let mm = PC.get(spec.id);
  if (!mm) PC.set(spec.id, (mm = new Map()));
  const key = (ai * 32 + lvl) * 8 + variant;
  let res = mm.get(key);
  if (!res)
    mm.set(key, (res = laceTpl(spec, ai, LADDER[lvl], makeRng(991 + variant * 7 + lvl * 13 + ai * 101), variant)));
  return res;
}
const LADDER = [8, 12, 16, 20, 26, 32, 40, 50, 64, 80, 100, 130, 170, 220, 290, 380, 500, 650, 850];
function levelFor(budget) {
  let l = 0;
  while (l < LADDER.length - 1 && LADDER[l + 1] <= budget) l++;
  return l;
}
const PC = new Map();
function laceTpl(spec, asp, B, r, variant) {
  const t = new Tpl(),
    env = (a) => env1(a, spec.base, spec.tail),
    sweep = 1 / Math.tan(spec.ang),
    hang = spec.hang,
    fill = spec.fill * (variant >= 4 ? 0.85 : 1),
    end = 0.95;
  const want = clamp(Math.round(asp * spec.dens), 5, spec.n),
    nc = B >= 80 ? 3 : B >= 40 ? 2 : 1,
    avail = (B - 2 * nc - 1) / 2;
  const k =
    avail >= want * 7
      ? 7
      : avail >= want * 4.6
        ? 5
        : avail >= want * 3.2
          ? 4
          : avail >= Math.max(8, want * 0.55) * 3
            ? 3
            : avail >= Math.max(4, want * 0.3) * 2
              ? 2
              : 1;
  const m = clamp(Math.floor(avail / k), 3, Math.round(want * (k > 2 ? 1.15 : 1.3))),
    st = end / m,
    ph = r() * 6;
  const cw = 0.006 * asp + 0.02;
  let pc = -1;
  for (let i = 0; i <= nc; i++) {
    const a = (i / nc) * end,
      w = i === nc ? 0 : cw * (1 - a * 0.7),
      c = t.add(a, w, 0.02, 0, 0, 1, 0.62, 0.3 + a * 0.4, 0.6);
    t.add(a, -w, 0.02, 0, 0, 1, 0.66, 0.3 + a * 0.4, 0.6);
    if (i) {
      t.tri(pc, pc + 1, c);
      if (i < nc) t.tri(pc + 1, c + 1, c);
    }
    pc = c;
  }
  const gapAt = variant & 1 ? 2 + Math.floor(r() * (m - 3)) : -9;
  const C = [];
  if (k <= 2) for (let i = 0; i <= m; i++) C.push(t.add(i * st, 0, 0.01, 0, 0, 1, 0.5, 0.15 + (0.5 * i) / m, 0.85));
  for (let s = -1; s <= 1; s += 2)
    for (let i = 0; i < m; i++) {
      const x0 = (i + (s > 0 && k > 2 ? 0.45 : 0) + (k > 2 ? (r() - 0.5) * 0.25 : 0)) * st;
      let w =
        env(x0) *
        (spec.asym && s < 0 ? 1 + spec.asym * (1 - x0) : 1) *
        (0.93 + 0.12 * r() + 0.06 * Math.sin(x0 * 9 + ph + s));
      if (s > 0 && Math.abs(i - gapAt) < 1) w *= 0.6;
      const sw = ((sweep + 0.45 * x0 * x0 + (r() - 0.5) * 0.12) * w) / asp,
        hg = hang * (0.8 + 0.4 * r()) * (0.7 + 0.5 * x0),
        kk = 0.92 + 0.16 * r(),
        tw = (0.5 + r()) * 0.35 * st * fill * asp,
        tl = (r() - 0.5) * 0.2;
      const hw = st * fill * 0.5 * clamp(0.55 + 0.6 * w, 0.6, 1);
      const o = k <= 2 && s > 0 ? st * 0.4 : 0;
      const P = (u, e) =>
        t.add(
          x0 + hw + o + u * hw + sw * (e * 0.8 + e * e * 0.3),
          s * w * e,
          (0.12 * Math.sin(e * 2.6) - hg * e * e) * w + u * tw * Math.min(1, e * 3),
          tl - 0.25,
          s * (hg * 1.3 * e - 0.05),
          1,
          k <= 2 ? 0.5 + s * 0.42 * e : 0.5 + 0.42 * u * s,
          k <= 2 ? 0.15 + 0.55 * x0 : 0.05 + 0.85 * Math.min(e, 1),
          kk * (0.9 + 0.16 * e),
        );
      if (k === 1) {
        t.tri(C[i], C[i + 1], P(0.4, 1.25));
        continue;
      }
      if (k === 2) {
        const c = P(-0.8, 0.78),
          d = P(0.5, 1.1);
        t.tri(C[i], C[i + 1], d);
        t.tri(C[i], d, c);
        continue;
      }
      const a = P(-0.7, 0),
        b = P(0.7, 0),
        e = P(0.25, 1.05);
      if (k === 3) {
        const c = P(-1, 0.72),
          d = P(0.95, 0.66);
        t.tri(a, b, d);
        t.tri(a, d, c);
        t.tri(c, d, e);
        continue;
      }
      const n = k === 7 ? 3 : 2;
      let pa = a,
        pb = b;
      for (let j = 1; j <= n; j++) {
        const v = j / (n + 0.4),
          g = (j === n ? 0.75 : 1.05) * (k > 4 ? (j & 1 ? 1.12 : 0.85) : 1),
          c = P(-g, k > 4 && j & 1 ? v - 0.08 : v),
          d = k === 4 && j === 2 ? pb : P(g, v + (k > 4 ? 0.07 : 0));
        t.tri(pa, pb, c);
        if (d !== pb) t.tri(pb, d, c);
        pa = c;
        pb = d;
      }
      t.tri(pa, pb, e);
    }
  const x = end - 0.1,
    tip = t.add(1.04, 0, -hang * 0.15, 0.3, 0, 1, 0.5, 0.95, 1.05),
    c0 = t.add(x, 0, -0.02, 0, 0, 1, 0.5, 0.1, 0.95),
    wd = Math.max(0.12, env(end) * 0.7);
  t.tri(c0, t.add(end, wd, 0, 0, 0.2, 1, 0.9, 0.5, 1), tip);
  t.tri(c0, tip, t.add(end, -wd, 0, 0, -0.2, 1, 0.1, 0.5, 1));
  return t.done();
}

export function placeTpl(m, tp, p, d, s, n, ln, hw, hk, col, sw0, sw1, fl) {
  reserve(m, tp.nv, tp.nt * 3);
  const b = m.n,
    q = tp.v;
  for (let i = 0; i < tp.nv; i++) {
    const o = i * 9,
      a = q[o],
      A = a * ln,
      Bq = q[o + 1] * hw,
      H = q[o + 2] * hk,
      na = q[o + 3],
      nb = q[o + 4],
      k = q[o + 8];
    let x = n[0] + d[0] * na + s[0] * nb,
      y = n[1] + d[1] * na + s[1] * nb,
      z = n[2] + d[2] * na + s[2] * nb;
    const l = 1 / Math.sqrt(x * x + y * y + z * z);
    ST.r = col[0] * k;
    ST.g = col[1] * k;
    ST.b = col[2] * k;
    ST.sw = sw0 + (sw1 - sw0) * a;
    ST.fl = fl * (0.3 + 0.7 * a);
    V(
      m,
      p[0] + d[0] * A + s[0] * Bq + n[0] * H,
      p[1] + d[1] * A + s[1] * Bq + n[1] * H,
      p[2] + d[2] * A + s[2] * Bq + n[2] * H,
      x * l,
      y * l,
      z * l,
      q[o + 6],
      q[o + 7],
    );
  }
  emitIdx(m, tp, b);
}
function emitIdx(m, tp, b) {
  const I = m.idx,
    ti = tp.i,
    d = m.d;
  let k = m.ni;
  for (let i = 0; i < ti.length; i += 3) {
    const a = b + ti[i],
      c = b + ti[i + 1],
      e = b + ti[i + 2],
      A = a * 20,
      C = c * 20,
      E = e * 20;
    const ux = d[C] - d[A],
      uy = d[C + 1] - d[A + 1],
      uz = d[C + 2] - d[A + 2],
      vx = d[E] - d[A],
      vy = d[E + 1] - d[A + 1],
      vz = d[E + 2] - d[A + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    I[k++] = a;
    if (nx * d[A + 3] + ny * d[A + 4] + nz * d[A + 5] < 0) {
      I[k++] = e;
      I[k++] = c;
    } else {
      I[k++] = c;
      I[k++] = e;
    }
  }
  m.ni = k;
}

export class Sheet {
  constructor(pts, side0, W, o) {
    const n0 = pts.length - 1,
      P = pts.slice();
    let L = 0;
    for (let i = 1; i <= n0; i++)
      L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
    const ds = L / n0,
      ext = Math.ceil((W * 0.9) / ds) + 1,
      tEnd = norm(sub(pts[n0], pts[n0 - 1])),
      tPrev = norm(sub(pts[n0 - 1], pts[n0 - 2]));
    let dT = scale(sub(tEnd, tPrev), 0.6),
      cur = tEnd;
    for (let i = 0; i < ext; i++) {
      cur = norm(add(cur, dT));
      dT = scale(dT, 0.8);
      P.push(madd(P[P.length - 1], cur, ds));
    }
    const pre = 1;
    P.unshift(madd(P[0], norm(sub(P[1], P[0])), -ds));
    const ns = P.length - 1,
      nx = o.nx ?? 6,
      nC = nx * 2 + 1,
      X = W * 1.35;
    Object.assign(this, {
      L,
      ds,
      s0: -ds * pre,
      ns,
      nx,
      nC,
      X,
      dx: X / nx,
      G: new Float32Array((ns + 1) * nC * 6),
      F: [],
      pts,
      W,
    });
    let S = side0;
    const F = this.F;
    for (let i = 0; i <= ns; i++) {
      const t = clamp((i - pre) / n0),
        Tt = norm(sub(P[Math.min(ns, i + 1)], P[Math.max(0, i - 1)]));
      S = madd(S, Tt, -dot(S, Tt));
      S = len(S) < 1e-4 ? anyPerp(Tt) : norm(S);
      let N = cross(Tt, S),
        Sr = S;
      const a = (o.roll || 0) + (o.twist || 0) * t * t + (o.rollW || 0) * Math.sin(t * 5 + (o.seed || 0));
      if (a) {
        const c = Math.cos(a),
          sn = Math.sin(a);
        Sr = add(scale(S, c), scale(N, sn));
        N = cross(Tt, Sr);
      }
      F.push({ p: P[i], T: Tt, S: Sr, N, t });
    }
    this.pre = pre;
    const G = this.G,
      seed = o.seed || 0;
    for (let i = 0; i <= ns; i++) {
      const f = F[i],
        t = f.t,
        u = clamp((t - (o.t0 || 0)) / (1 - (o.t0 || 0)));
      let c = (i * nC + nx) * 6;
      G[c] = f.p[0];
      G[c + 1] = f.p[1];
      G[c + 2] = f.p[2];
      for (let sg = -1; sg <= 1; sg += 2) {
        let x = f.p[0],
          y = f.p[1],
          z = f.p[2];
        const sx = f.S[0] * sg,
          sy = f.S[1] * sg,
          sz = f.S[2] * sg;
        const vee = (o.vee || 0) * mix(1.3, 0.6, u),
          droop = (o.droop || 0) * (sg > 0 ? 1 + (o.lopsided || 0) : 1 - (o.lopsided || 0)) * mix(0.7, 1.25, u);
        const wave =
          (o.wave || 0) *
          (Math.sin(t * (o.wf || 9) + seed + sg * 1.3) * 0.7 + Math.sin(t * (o.wf || 9) * 2.3 + seed * 3 + sg) * 0.35);
        const grav = (o.grav || 0) * mix(0.8, 1.2, u);
        for (let j = 1; j <= nx; j++) {
          const e = ((j - 0.5) * this.dx) / W,
            ang = clamp(vee * (1 - e * 0.8) - droop * e + wave * e * 1.2, -1.45, 1.45);
          const ca = Math.cos(ang) * this.dx,
            sa = Math.sin(ang) * this.dx;
          let mx = sx * ca + f.N[0] * sa,
            my = sy * ca + f.N[1] * sa - grav * e * this.dx,
            mz = sz * ca + f.N[2] * sa;
          x += mx;
          y += my;
          z += mz;
          c = (i * nC + nx + sg * j) * 6;
          G[c] = x;
          G[c + 1] = y;
          G[c + 2] = z;
        }
      }
    }
  }
  warp(fn) {
    const G = this.G,
      pre = this.pre,
      n0 = this.pts.length - 1;
    for (let i = 0; i <= this.ns; i++)
      for (let j = 0; j < this.nC; j++) {
        const c = (i * this.nC + j) * 6;
        fn(G, c, (Math.abs(j - this.nx) * this.dx) / this.W, clamp((i - pre) / n0), j < this.nx ? -1 : 1);
      }
    for (let i = 0; i <= n0; i++) {
      const c = ((i + pre) * this.nC + this.nx) * 6;
      this.F[i + pre].p = this.pts[i] = [G[c], G[c + 1], G[c + 2]];
    }
  }
  bake() {
    const G = this.G,
      R = this.nC * 6;
    for (let i = 0; i <= this.ns; i++)
      for (let j = 0; j < this.nC; j++) {
        const c = i * R + j * 6,
          a = Math.max(0, i - 1) * R + j * 6,
          b = Math.min(this.ns, i + 1) * R + j * 6,
          l = i * R + Math.max(0, j - 1) * 6,
          r = i * R + Math.min(this.nC - 1, j + 1) * 6;
        const tx = G[b] - G[a],
          ty = G[b + 1] - G[a + 1],
          tz = G[b + 2] - G[a + 2],
          sx = G[r] - G[l],
          sy = G[r + 1] - G[l + 1],
          sz = G[r + 2] - G[l + 2];
        let nx = ty * sz - tz * sy,
          ny = tz * sx - tx * sz,
          nz = tx * sy - ty * sx;
        const k = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (k < 1e-12) {
          const N = this.F[i].N;
          nx = N[0];
          ny = N[1];
          nz = N[2];
        } else {
          nx /= k;
          ny /= k;
          nz /= k;
        }
        G[c + 3] = nx;
        G[c + 4] = ny;
        G[c + 5] = nz;
      }
    return this;
  }
  at(s, x, out) {
    let fs = (s - this.s0) / this.ds,
      fx = x / this.dx + this.nx;
    const ns = this.ns;
    if (fs < 0) fs = 0;
    else if (fs > ns - 1e-4) fs = ns - 1e-4;
    if (fx < 0) fx = 0;
    else if (fx > this.nC - 1.0001) fx = this.nC - 1.0001;
    const i = fs | 0,
      j = fx | 0,
      u = fs - i,
      v = fx - j,
      R = this.nC * 6,
      c = i * R + j * 6,
      G = this.G,
      d = c + R;
    const w00 = (1 - u) * (1 - v),
      w01 = (1 - u) * v,
      w10 = u * (1 - v),
      w11 = u * v;
    out[0] = G[c] * w00 + G[c + 6] * w01 + G[d] * w10 + G[d + 6] * w11;
    out[1] = G[c + 1] * w00 + G[c + 7] * w01 + G[d + 1] * w10 + G[d + 7] * w11;
    out[2] = G[c + 2] * w00 + G[c + 8] * w01 + G[d + 2] * w10 + G[d + 8] * w11;
    out[3] = G[c + 3] * w00 + G[c + 9] * w01 + G[d + 3] * w10 + G[d + 9] * w11;
    out[4] = G[c + 4] * w00 + G[c + 10] * w01 + G[d + 4] * w10 + G[d + 10] * w11;
    out[5] = G[c + 5] * w00 + G[c + 11] * w01 + G[d + 5] * w10 + G[d + 11] * w11;
    return out;
  }
}
const _o = new Float64Array(6);
export function lay(m, sh, tp, s, x, sg, ang, bend, ln, H, o) {
  reserve(m, tp.nv, tp.nt * 3);
  const D = m.d;
  let vo = m.n * 20;
  const e0 = ST.e0,
    e1 = ST.e1,
    e2 = ST.e2,
    e3 = ST.e3,
    ph = ST.ph,
    stf = ST.st,
    c0 = o.col[0],
    c1 = o.col[1],
    c2 = o.col[2];
  const K = 8,
    roll = o.roll || 0,
    lift = o.lift || 0,
    h0 = o.h0 || 0,
    hk = o.hk ?? H,
    sag = o.sag || 0,
    q = tp.v;
  for (let i = 0; i <= K; i++) {
    const a = i / K,
      th = ang - bend * a;
    CL[i * 4 + 2] = Math.cos(th);
    CL[i * 4 + 3] = Math.sin(th);
    if (i) {
      const tm = ang - bend * (a - 0.5 / K);
      CL[i * 4] = CL[i * 4 - 4] + (Math.cos(tm) * ln) / K;
      CL[i * 4 + 1] = CL[i * 4 - 3] + (Math.sin(tm) * ln) / K;
    } else {
      CL[0] = 0;
      CL[1] = 0;
    }
  }
  const b = m.n,
    sw0 = o.sw,
    dsw = o.dsw || 0,
    fl = o.fl || 0,
    ao = o.ao || 1,
    tint = o.tint || 0;
  for (let i = 0; i < tp.nv; i++) {
    const k = i * 9,
      a = q[k],
      ac = a < 0 ? 0 : a > 1 ? 1 : a,
      fa = ac * K,
      ia = fa > 7 ? 7 : fa | 0,
      f = fa - ia,
      c4 = ia * 4;
    const ct = CL[c4 + 2],
      snn = CL[c4 + 3],
      ex = ((a * K - fa) * ln) / K;
    const ca = CL[c4] + (CL[c4 + 4] - CL[c4]) * f + ct * ex,
      cb = CL[c4 + 1] + (CL[c4 + 5] - CL[c4 + 1]) * f + snn * ex;
    const bb = q[k + 1] * H;
    sh.at(s + ca + bb * snn, x + sg * (cb - bb * ct), _o);
    const hh = q[k + 2] * hk + h0 * (ac < 0.25 ? ac * 4 : 1) + roll * bb * (0.4 + 0.6 * a) + lift * a * ln;
    const na = q[k + 3],
      nb = q[k + 4];
    const fi = ((s + ca - sh.s0) / sh.ds) | 0,
      fr = sh.F[fi < 0 ? 0 : fi > sh.ns ? sh.ns : fi],
      FT = fr.T,
      FS = fr.S,
      tT = na * ct + (nb - roll) * snn,
      tS = sg * (na * snn - (nb - roll) * ct);
    const nx = _o[3] + FT[0] * tT + FS[0] * tS,
      ny = _o[4] + FT[1] * tT + FS[1] * tS,
      nz = _o[5] + FT[2] * tT + FS[2] * tS;
    const il = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1),
      kk = q[k + 8];
    D[vo] = _o[0] + _o[3] * hh;
    D[vo + 1] = _o[1] + _o[4] * hh - sag * a * a * ln;
    D[vo + 2] = _o[2] + _o[5] * hh;
    D[vo + 3] = nx * il;
    D[vo + 4] = ny * il;
    D[vo + 5] = nz * il;
    D[vo + 6] = q[k + 6];
    D[vo + 7] = q[k + 7];
    D[vo + 8] = c0 * kk * (1 + tint * a);
    D[vo + 9] = c1 * kk * (1 + tint * 0.4 * a);
    D[vo + 10] = c2 * kk;
    D[vo + 11] = ao + (1 - ao) * ac;
    D[vo + 12] = sw0 + dsw * ac;
    D[vo + 13] = ph;
    D[vo + 14] = fl * (0.25 + 0.75 * ac);
    D[vo + 15] = stf;
    D[vo + 16] = e0;
    D[vo + 17] = e1;
    D[vo + 18] = e2;
    D[vo + 19] = e3;
    vo += 20;
  }
  m.n = b + tp.nv;
  emitIdx(m, tp, b);
}
const CL = new Float64Array(36);

export class Support {
  constructor(c, R, n = 28) {
    this.c = c;
    this.R = R * 1.25;
    this.n = n;
    this.cell = (2 * this.R) / n;
    this.h = new Float32Array(n * n).fill(-1e9);
  }
  ij(x, z) {
    const i = ((x - this.c[0] + this.R) / this.cell) | 0,
      j = ((z - this.c[2] + this.R) / this.cell) | 0;
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : i * this.n + j;
  }
  get(x, z) {
    const k = this.ij(x, z);
    return k < 0 ? -1e9 : this.h[k];
  }
  put(sh, prof, t0) {
    const G = sh.G;
    for (let i = 0; i <= sh.ns; i++) {
      const t = sh.F[i].t;
      if (t < t0 || i > sh.pts.length) continue;
      const w = prof((t - t0) / (1 - t0)) * sh.W;
      for (let j = 0; j < sh.nC - 1; j++) {
        if (Math.abs(j - sh.nx) * sh.dx > w + sh.dx * 0.5) continue;
        const c = (i * sh.nC + j) * 6;
        for (let k = 0; k < 3; k++) {
          const f = k / 3,
            c2 = i < sh.ns ? c + sh.nC * 6 : c;
          const id = this.ij(mix(G[c], G[c2 + 6], f), mix(G[c + 2], G[c2 + 8], f));
          if (id >= 0 && G[c + 1] > this.h[id]) this.h[id] = G[c + 1];
        }
      }
    }
  }
}
export function rest(sh, floor, gap, maxLift, from = 0.1) {
  const { ns, nC, G } = sh,
    D = new Float32Array((ns + 1) * nC),
    n0 = sh.pts.length - 1;
  let any = false;
  for (let i = 0; i <= ns; i++) {
    const t = clamp((i - sh.pre) / n0),
      w = ss(from, from + 0.2, t);
    if (w <= 0) continue;
    for (let j = 0; j < nC; j++) {
      const c = (i * nC + j) * 6,
        f = typeof floor === 'function' ? floor(G[c], G[c + 2]) : floor.get(G[c], G[c + 2]);
      if (f < -1e8) continue;
      const d = f + gap - G[c + 1];
      if (d > 0) {
        D[i * nC + j] = Math.min(d, maxLift) * w;
        any = true;
      }
    }
  }
  if (!any) return;
  const soft = typeof floor !== 'function',
    kb = soft ? 0.85 : 0.72;
  for (let i = ns - 1; i >= 2; i--)
    for (let j = 0; j < nC; j++) {
      const d = D[(i + 1) * nC + j] * kb;
      if (d > D[i * nC + j]) D[i * nC + j] = d;
    }
  for (let i = 1; i <= ns; i++)
    for (let j = 0; j < nC; j++) {
      const d = D[(i - 1) * nC + j] * 0.85;
      if (d > D[i * nC + j]) D[i * nC + j] = d;
    }
  let A = D,
    E = new Float32Array(D.length);
  for (let it = 0; it < (soft ? 3 : 1); it++) {
    for (let i = 0; i <= ns; i++)
      for (let j = 0; j < nC; j++) {
        const k = i * nC + j,
          l = j > 0 ? A[k - 1] : A[k],
          r = j < nC - 1 ? A[k + 1] : A[k],
          u = i > 0 ? A[k - nC] : A[k],
          d = i < ns ? A[k + nC] : A[k];
        const b = (A[k] * 2 + l + r + u + d) / 6;
        E[k] = soft ? b : Math.max(D[k] * 0.9, b);
      }
    const tmp = E;
    E = new Float32Array(D.length);
    A = tmp;
  }
  for (let i = 0; i <= ns; i++) {
    const mid = A[i * nC + sh.nx] * (soft ? 1 : 0.8);
    for (let j = 0; j < nC; j++) {
      const e = (Math.abs(j - sh.nx) * sh.dx) / sh.W;
      G[(i * nC + j) * 6 + 1] += mid + (A[i * nC + j] - mid) * ss(0, 0.5, e) * (soft ? 0.7 : 1);
    }
  }
  for (let i = 0; i <= n0; i++) {
    const c = ((i + sh.pre) * nC + sh.nx) * 6;
    sh.F[i + sh.pre].p = sh.pts[i] = [G[c], G[c + 1], G[c + 2]];
  }
}
