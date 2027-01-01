import { Mesh, MATS, sub, scale, madd, dot, cross, len, norm, X } from './kit.js';
import { L, FONT, clamp, mix, ss, hash, noise, fbm, groundH, moisture, mainRoof } from '../layout.js';
export const PI = Math.PI;
export class AMesh extends Mesh {
  constructor(mat) {
    super(8192);
    this.mat = mat;
    this.base = MATS[mat];
    this.col = [1, 1, 1];
    this.count = 1;
    this.salt = mat.length * 17;
    this.seam = 0;
  }
  piece(vary = 0.08, chip = 0, hue = 0.03) {
    const i = this.count++,
      s = this.salt,
      k = 1 + (hash(i, 1, s) - 0.5) * 2 * vary,
      h = (hash(i, 2, s) - 0.5) * 2 * hue;
    this.col = [k * (1 + h), k, k * (1 - h)];
    this.ao = 1;
    this.ex = [chip, 0, 0, hash(i, 3, s)];
    return this;
  }
  tintBy(r, g = r, b = g) {
    this.col = [this.col[0] * r, this.col[1] * g, this.col[2] * b];
    return this;
  }
}
export function vert(m, p, n, u, v, chip = -1, ao = 1) {
  const i = m.v(p[0], p[1], p[2], n[0], n[1], n[2], u, v),
    o = i * 20,
    d = m.d;
  d[o + 11] *= ao;
  if (chip >= 0) d[o + 16] = Math.min(1, d[o + 16] + chip);
  return i;
}
export function quadN(m, a, b, c, d, hint, chip = -1, ao = 1) {
  let n = cross(sub(c, a), sub(d, b));
  const l = len(n);
  if (l < 1e-10) return;
  n = scale(n, 1 / l);
  let P = [a, b, c, d];
  if (dot(n, hint) < 0) {
    n = scale(n, -1);
    P = [a, d, c, b];
  }
  const ids = P.map((p) => {
    const uv = worldUV(p, n);
    return vert(m, p, n, uv[0], uv[1], chip, ao);
  });
  m.quad(ids[0], ids[1], ids[2], ids[3]);
}
export function worldUV(p, n) {
  const ax = Math.abs(n[0]),
    ay = Math.abs(n[1]),
    az = Math.abs(n[2]);
  return ay > ax && ay > az ? [p[0], p[2]] : ax > az ? [p[2], p[1]] : [p[0], p[1]];
}
const K8 = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];
export function blk(m, x0, y0, z0, x1, y1, z1, bev = 0, o = {}) {
  if (x0 > x1) [x0, x1] = [x1, x0];
  if (y0 > y1) [y0, y1] = [y1, y0];
  if (z0 > z1) [z0, z1] = [z1, z0];
  bev = Math.min(bev, (x1 - x0) * 0.24, (y1 - y0) * 0.3, (z1 - z0) * 0.24);
  const chip = o.chip ?? 0.35;
  if (bev <= 0) {
    const A = (i, j, k) => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0];
    quadN(m, A(1, 0, 0), A(1, 1, 0), A(1, 1, 1), A(1, 0, 1), [1, 0, 0]);
    quadN(m, A(0, 0, 0), A(0, 1, 0), A(0, 1, 1), A(0, 0, 1), [-1, 0, 0]);
    quadN(m, A(0, 1, 0), A(1, 1, 0), A(1, 1, 1), A(0, 1, 1), [0, 1, 0]);
    if (!o.noBottom) quadN(m, A(0, 0, 0), A(1, 0, 0), A(1, 0, 1), A(0, 0, 1), [0, -1, 0]);
    quadN(m, A(0, 0, 1), A(1, 0, 1), A(1, 1, 1), A(0, 1, 1), [0, 0, 1]);
    quadN(m, A(0, 0, 0), A(1, 0, 0), A(1, 1, 0), A(0, 1, 0), [0, 0, -1]);
    return;
  }
  const cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2,
    hx = (x1 - x0) / 2,
    hz = (z1 - z0) / 2;
  const ring = (ins, y) => {
    const a = hx - ins,
      b = hz - ins,
      c = bev;
    return [
      [a, -b + c],
      [a, b - c],
      [a - c, b],
      [-a + c, b],
      [-a, b - c],
      [-a, -b + c],
      [-a + c, -b],
      [a - c, -b],
    ].map(([p, q]) => [cx + p, y, cz + q]);
  };
  const R = [ring(bev, y0), ring(0, y0 + bev), ring(0, y1 - bev), ring(bev, y1)];
  for (let r = 0; r < 3; r++) {
    if (r === 0 && o.noBottom) continue;
    for (let k = 0; k < 8; k++) {
      const k2 = (k + 1) & 7,
        a = R[r][k],
        b = R[r][k2],
        c = R[r + 1][k2],
        d = R[r + 1][k];
      const h = [K8[k][0], 0, K8[k][1]];
      h[1] = r === 1 ? 0 : r === 0 ? -50 : 50;
      quadN(m, a, b, c, d, h, r !== 1 || k & 1 ? chip : -1);
    }
  }
  const cap = (Q, s) => {
    const n = [0, s, 0],
      ids = Q.map((p) => vert(m, p, n, p[0], p[2]));
    for (let k = 1; k < 7; k++) s > 0 ? m.tri(ids[0], ids[k + 1], ids[k]) : m.tri(ids[0], ids[k], ids[k + 1]);
  };
  cap(R[3], 1);
  if (!o.noBottom) cap(R[0], -1);
}
export function area2(P) {
  let a = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i],
      q = P[(i + 1) % P.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}
export function triangulate(P) {
  const idx = P.map((_, i) => i),
    out = [],
    sg = area2(P) < 0 ? -1 : 1;
  let guard = 0;
  const cr = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * sg;
  while (idx.length > 3 && guard++ < 2000) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const N = idx.length,
        ia = idx[(i + N - 1) % N],
        ib = idx[i],
        ic = idx[(i + 1) % N],
        a = P[ia],
        b = P[ib],
        c = P[ic];
      const c0 = cr(a, b, c);
      if (Math.abs(c0) < 1e-12) {
        idx.splice(i, 1);
        cut = true;
        break;
      }
      if (c0 < 0) continue;
      let inside = false;
      for (const j of idx) {
        if (j === ia || j === ib || j === ic) continue;
        const p = P[j];
        if (
          cr(a, b, p) >= 0 &&
          cr(b, c, p) >= 0 &&
          cr(c, a, p) >= 0 &&
          (p[0] !== a[0] || p[1] !== a[1]) &&
          (p[0] !== c[0] || p[1] !== c[1]) &&
          (p[0] !== b[0] || p[1] !== b[1])
        ) {
          inside = true;
          break;
        }
      }
      if (inside) continue;
      out.push(ia, ib, ic);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}
export function frame(O, A, N) {
  return {
    O,
    A,
    N,
    s: dot(cross(A, [0, 1, 0]), N) > 0 ? 1 : -1,
    p: (u, y, d = 0) => [O[0] + A[0] * u + N[0] * d, y, O[2] + A[2] * u + N[2] * d],
  };
}
export function quadAuto(m, a, b, c, d) {
  const D = m.d,
    A = a * 20,
    B = b * 20,
    C = c * 20,
    E = d * 20;
  const ux = D[C] - D[A],
    uy = D[C + 1] - D[A + 1],
    uz = D[C + 2] - D[A + 2],
    vx = D[E] - D[B],
    vy = D[E + 1] - D[B + 1],
    vz = D[E + 2] - D[B + 2];
  const nx = uy * vz - uz * vy,
    ny = uz * vx - ux * vz,
    nz = ux * vy - uy * vx;
  if (nx * nx + ny * ny + nz * nz < 1e-14) return;
  if (nx * D[A + 3] + ny * D[A + 4] + nz * D[A + 5] >= 0) m.quad(a, b, c, d);
  else m.quad(a, d, c, b);
}
export function fbox(m, F, u0, u1, y0, y1, d0, d1, bev = 0, o) {
  if (Math.abs(F.A[0]) > 1e-6 && Math.abs(F.A[2]) > 1e-6) {
    const Z = scale(F.N, F.s);
    m.xf = X.basis(F.A, [0, 1, 0], Z, [F.O[0], 0, F.O[2]]);
    blk(m, u0, y0, d0 * F.s, u1, y1, d1 * F.s, bev, o);
    m.xf = null;
    return;
  }
  const a = F.p(u0, y0, d0),
    b = F.p(u1, y1, d1);
  blk(m, a[0], y0, a[2], b[0], y1, b[2], bev, o);
}
export function makeCurve(raw) {
  const S = [0];
  for (let i = 1; i < raw.length; i++)
    S.push(S[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const total = S[S.length - 1];
  const idx = (s) => {
    let lo = 0,
      hi = S.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (S[mid] <= s) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  const pos = (s) => {
    s = clamp(s, 0, total);
    const i = idx(s),
      t = (s - S[i]) / (S[i + 1] - S[i] || 1);
    return [mix(raw[i][0], raw[i + 1][0], t), mix(raw[i][1], raw[i + 1][1], t)];
  };
  const at = (s) => {
    const p = pos(s),
      a = pos(s - 0.03),
      b = pos(s + 0.03);
    let tx = b[0] - a[0],
      ty = b[1] - a[1];
    const l = Math.hypot(tx, ty);
    tx /= l;
    ty /= l;
    return [p[0], p[1], -ty, tx];
  };
  const sAtX = (x) => {
    let lo = 0,
      hi = raw.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (raw[mid][0] <= x) lo = mid;
      else hi = mid;
    }
    const t = clamp((x - raw[lo][0]) / (raw[hi][0] - raw[lo][0] || 1), 0, 1);
    return mix(S[lo], S[hi], t);
  };
  const stations = (a, b, maxL = 0.6, maxA = 0.07) => {
    const o = [a];
    let s = a;
    const K = 0.025;
    while (s < b - 1e-6) {
      const n0 = at(s);
      let e = s,
        n1;
      do {
        e = Math.min(b, e + K);
        n1 = at(e);
      } while (e < b && e - s < maxL - 1e-6 && Math.acos(clamp(n0[2] * n1[2] + n0[3] * n1[3], -1, 1)) < maxA);
      if (b - e < K * 3 && e < b) e = b;
      o.push(e);
      s = e;
    }
    return o;
  };
  const p3 = (s, z, off = 0) => {
    const q = at(s);
    return [q[0] + q[2] * off, q[1] + q[3] * off, z];
  };
  return { total, at, pos, sAtX, stations, p3 };
}
export function mainCurve() {
  const raw = [];
  for (let i = 0; i <= 150; i++) {
    const x = mix(L.x0, L.ridgeX, i / 150);
    raw.push([x, mainRoof(x)]);
  }
  const p = 2.2;
  for (let i = 1; i <= 600; i++) {
    const t = ((i / 600) * PI) / 2,
      u = i === 600 ? 1 : Math.pow(Math.sin(t), 2 / p);
    const x = L.ridgeX + (L.x1 - L.ridgeX) * u;
    raw.push([x, i === 600 ? L.eave : Math.max(L.eave, mainRoof(x))]);
  }
  return makeCurve(raw);
}
export class Glass {
  constructor() {
    this.m = new Mesh(8192);
    this.i = 0;
    this.count = [0, 0, 0];
  }
  pane(rows, w, kind = 0) {
    const m = this.m,
      i = ++this.i,
      r = hash(i, 7, 3),
      h = rows[rows.length - 1].v;
    const ta = (hash(i, 1, 5) - 0.5) * 0.03,
      tb = (hash(i, 2, 5) - 0.5) * 0.03,
      ph = hash(i, 3, 5) * 6.28,
      fq = 1 + Math.floor(hash(i, 4, 5) * 2);
    const k = 0.97 + 0.05 * hash(i, 5, 5),
      odd = hash(i, 6, 5),
      G = MATS.glass;
    let c = [G[0] * k, G[1] * k, G[2] * k];
    if (kind === 1) c = [0.95, 0.965, 0.96];
    else if (odd < 0.07) c = [0.86, 0.94, 0.9];
    else if (odd < 0.1) c = [0.93, 0.92, 0.92];
    m.col = c.map((v) => Math.min(1, v));
    m.ao = 1;
    m.ex = [w, h, r, kind];
    this.count[kind]++;
    const tilt = kind === 1 ? 0.4 : 1,
      b = m.n,
      R = rows.length;
    for (let j = 0; j < R; j++) {
      const q = rows[j];
      const A = norm(sub(q.b, q.a)),
        nb = j < R - 1 ? sub(rows[j + 1].a, q.a) : sub(q.a, rows[j - 1].a),
        B = norm(len(nb) > 1e-6 ? nb : [0, 1, 0]);
      const wave = 0.006 * Math.sin(ph + (q.v / Math.max(h, 0.3)) * PI * fq * 1.5) * tilt;
      const n = norm(madd(madd(q.n, A, ta * tilt), B, tb * tilt + wave));
      const ua = q.ua ?? 0,
        ub = q.ub ?? w;
      m.vp(q.a, n, ua, q.va ?? q.v);
      m.vp(q.b, n, ub, q.vb ?? q.v);
    }
    for (let j = 0; j < R - 1; j++) quadAuto(m, b + j * 2, b + j * 2 + 1, b + j * 2 + 3, b + j * 2 + 2);
  }
  flat(F, u0, u1, y0, y1a, y1b = y1a, d = 0, kind = 0) {
    const w = u1 - u0,
      hm = (y1a + y1b) / 2 - y0;
    if (Math.max(y1a, y1b) - y0 < 0.02) return;
    const n = hm > 0.9 ? 3 : hm > 0.4 ? 2 : 1,
      rows = [];
    for (let j = 0; j <= n; j++) {
      const t = j / n,
        va = (y1a - y0) * t,
        vb = (y1b - y0) * t;
      rows.push({ a: F.p(u0, y0 + va, d), b: F.p(u1, y0 + vb, d), n: F.N, v: hm * t, va, vb });
    }
    rows[n].v = Math.max(y1a, y1b) - y0;
    this.pane(rows, w, kind);
  }
}
const LEAKS = [
  [-4.6, 0.9, 6.5],
  [-7.9, 0.5, 3],
  [1.9, 0.55, 3.5],
  [7.4, 0.4, 2.2],
  [-12.3, 0.8, 4.5],
  [-17.6, 0.6, 2.8],
];
const cache = new Map();
export function site(x, z) {
  const kx = Math.round(x * 4),
    kz = Math.round(z * 4),
    key = (kx + 500) * 2000 + kz + 500;
  let v = cache.get(key);
  if (v) return v;
  const X2 = kx / 4,
    Z2 = kz / 4;
  const inside =
    (X2 >= L.x0 - 0.3 && X2 <= L.x1 + 0.05 && Z2 >= -9.2 && Z2 <= L.z1 + 0.05) ||
    (X2 >= L.x0 - 0.3 && X2 <= L.wx1 + 0.05 && Z2 >= L.wz0 - 0.05 && Z2 < -9.2);
  const cx = clamp(X2, L.x0 + 0.1, Z2 < -9.2 ? L.wx1 - 0.1 : L.x1 - 0.1),
    cz = clamp(Z2, L.wz0 + 0.1, L.z1 - 0.1);
  v = inside ? [groundH(cx, cz), moisture(cx, cz), 1] : [L.outsideY, 0.35, 0];
  cache.set(key, v);
  return v;
}
export function damp(x, y, z) {
  const [g, mo, ins] = site(x, z),
    h = y - g,
    u = x + z;
  const n1 = fbm(u * 0.7, y * 0.7, 71, 3),
    streak = noise(u * 2.6, y * 0.35, 72);
  const fd = Math.hypot(x - FONT.pier[0], z - FONT.pier[1]);
  const font = Math.exp(-(fd * fd) / 14) * ins;
  const rise = (ins ? 0.35 + mo * 0.75 + font * 1.2 : 0.4) * (0.55 + n1 * 0.9) + streak * 0.25;
  let wet = ss(rise, rise * 0.15, h) * (0.55 + 0.45 * mo);
  let moss = ss(rise * 0.85, 0.0, h) * ss(0.42, 0.7, n1 + mo * 0.1 + font * 0.3) * (ins ? 0.9 : 0.5);
  if (font > 0.02) {
    const f = font * 1.2 * ss(2.8 + n1 * 1.6, 0.8, y);
    wet = Math.max(wet, f * (0.6 + 0.5 * streak));
    moss = Math.max(moss, f * ss(0.4, 0.62, n1) * 0.9);
  }
  if (x < L.x0 + 0.45 && ins) {
    const top = z < -9.5 ? L.wTop : L.wallTop;
    for (const [lz, s, ln] of LEAKS) {
      const dz = Math.abs(z - lz),
        down = top - y;
      if (down < -0.2 || down > ln + 1) continue;
      const wd = 0.35 + down * 0.12 + (n1 - 0.5) * 0.5,
        k = ss(wd, wd * 0.2, dz) * ss(ln + 0.8, ln * 0.4, down) * s;
      wet = Math.max(wet, k * (0.7 + 0.4 * streak));
      moss = Math.max(moss, k * 0.5 * ss(0.45, 0.6, n1));
    }
    moss = Math.max(moss, ss(1.2, 0, top - y) * 0.35 * ss(0.4, 0.65, n1));
  }
  if (!ins) wet *= 0.8;
  return [clamp(wet, 0, 1), clamp(moss, 0, 1), h, ins, n1];
}
export function stoneAt(m, kind) {
  const d = m.d,
    base = m.base;
  for (let i = 0; i < m.n; i++) {
    const o = i * 20,
      x = d[o],
      y = d[o + 1],
      z = d[o + 2],
      ny = d[o + 4];
    const [wet0, moss0, h, ins, n1] = damp(x + d[o + 3] * 0.2, y, z + d[o + 5] * 0.2);
    const wet = clamp(wet0 + d[o + 18], 0, 1);
    let moss = clamp(moss0 * (kind === 'stone' ? 0.7 : 1) + d[o + 17] * (0.4 + n1), 0, 1);
    if (ny > 0.6 && kind === 'stone') moss = clamp(moss + (ins ? 0.12 : 0.3) * ss(0.45, 0.7, n1), 0, 1);
    const big = 0.86 + 0.28 * fbm((x + z) * 0.25, y * 0.25, 80, 2);
    let k = big * (1 - 0.25 * wet) * (1 - 0.25 * ss(0.5, -0.1, h));
    const grime = noise((x + z) * 1.7, y * 0.3, 81);
    k *= 1 - 0.12 * ss(0.6, 0.9, grime);
    d[o + 8] = base[0] * d[o + 8] * k;
    d[o + 9] = base[1] * d[o + 9] * k;
    d[o + 10] = base[2] * d[o + 10] * k;
    d[o + 11] *= mix(0.6, 1, ss(-0.05, 0.7, h)) * (ny < -0.5 ? 0.75 : 1);
    d[o + 16] =
      kind === 'stone' ? clamp(d[o + 16] * (0.2 + 0.9 * noise((x + z) * 4, y * 4, 82)), 0, 1) : 0.3 * d[o + 16];
    d[o + 17] = moss;
    d[o + 18] = wet;
    if (kind === 'brick') d[o + 19] = 0.37;
  }
}
export function ironAt(m) {
  const d = m.d,
    B = [0.05, 0.072, 0.061];
  for (let i = 0; i < m.n; i++) {
    const o = i * 20,
      x = d[o],
      y = d[o + 1],
      z = d[o + 2],
      e = d[o + 16],
      r = d[o + 19];
    const top = ss(4, 9, y),
      n1 = noise(x * 0.5 + z * 0.4, y * 0.5, 90);
    const k = 0.92 + 0.16 * n1 + top * 0.06;
    d[o + 8] = B[0] * d[o + 8] * k * (1 + top * 0.12);
    d[o + 9] = B[1] * d[o + 9] * k;
    d[o + 10] = B[2] * d[o + 10] * k * (1 + top * 0.08);
    const hand = ss(0.55, 0.95, y) * ss(1.8, 1.4, y);
    const c1 = noise(x * 2.3 + z * 1.9 + r * 40, y * 2.1 + z * 1.1, 91);
    let w = Math.min(1, e * 1.6) * ss(0.7, 0.88, c1 + hand * 0.2);
    const low = ss(1.25, 0.75, y) * ss(0.55, 0.8, c1) * 0.35;
    w = Math.max(w, low, d[o + 18] * 1.6 * ss(0.35, 0.85, c1));
    d[o + 16] = clamp(w, 0, 1);
    const nearGutter = x < L.x0 + 0.5 && ((z > -9.3 && y > 7.4) || (z < -9.3 && y > 4.7));
    d[o + 17] = nearGutter ? 0.35 * n1 * ss(0.3, 0.7, c1) : z < -9.5 && y < 1.0 ? 0.2 * c1 : 0;
    d[o + 18] = z < -9.5 ? 0.25 + 0.2 * n1 : 0.08 * n1;
  }
}
export function metalAt(m) {
  const d = m.d;
  for (let i = 0; i < m.n; i++) {
    const o = i * 20;
    for (let k = 0; k < 3; k++) d[o + 8 + k] *= m.base[k];
    d[o + 17] = 0;
    d[o + 18] = 0;
  }
}
import { VENT, wingRoof } from '../layout.js';
export const D = {
  wallT: 0.6,
  foot: -0.45,
  ribs: [],
  lights: 9,
  ventZ0: VENT[2] - 0.5,
  ventZ1: VENT[2] + 0.5,
  ventY0: VENT[1] - 0.6,
  ventY1: VENT[1] + 0.6,
  doorX: 1.2,
  doorHW: 0.9,
  doorTop: 2.55,
  wingBays: Math.round((L.wz1 - L.wz0) / 2.625),
  wingPlinth: 0.7,
  wingEnd: 1.25,
  string: 3.95,
  gableZ: -9.3,
  cornice: 3.93,
};
for (let z = L.z0; z <= L.z1 + 1e-6; z += L.bay) D.ribs.push(z);
D.wingRibs = [];
for (let i = 0; i <= D.wingBays; i++) D.wingRibs.push(mix(L.wz1, L.wz0, i / D.wingBays));
export function wingCurve() {
  const raw = [];
  for (let i = 0; i <= 300; i++) {
    const x = mix(L.wx0, L.wx1, i / 300);
    raw.push([x, wingRoof(x)]);
  }
  return makeCurve(raw);
}
