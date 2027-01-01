import { Mesh, Parts, X, add, sub, scale, madd, dot, cross, len, norm, mix3, anyPerp, MATS } from './kit.js';
import { groundH, noise, clamp, mix } from '../layout.js';
for (const [k, v] of Object.entries({
  brass: [0.55, 0.4, 0.18],
  rope: [0.25, 0.19, 0.12],
  paint: [0.55, 0.5, 0.4],
  scale: [0.38, 0.36, 0.31],
}))
  MATS[k] ??= v;
export const TAU = Math.PI * 2;
export const cmix = mix3,
  ck = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const sc3 = (c, col, k = 1) => {
  c[0] = col[0] * k;
  c[1] = col[1] * k;
  c[2] = col[2] * k;
};
export class Obj {
  constructor(parent = null, xf = null) {
    this.parent = parent;
    this.xf = xf;
    this.m = parent ? parent.m : {};
    this.info = parent ? parent.info : {};
  }
  at(xf) {
    return new Obj(this, this.xf ? X.mul(this.xf, xf) : xf);
  }
  T(x, y, z) {
    return this.at(X.translate(x, y, z));
  }
  R(x, y, z, ry = 0, rx = 0, rz = 0) {
    return this.at(X.trs([x, y, z], ry, 1, rx, rz));
  }
  align(dir, o, roll = 0) {
    return this.at(X.alignY(dir, o, roll));
  }
  get(mat) {
    let m = this.m[mat];
    if (!m) {
      m = this.m[mat] = new Mesh(1024);
      m.col = MATS[mat];
      m.mat = mat;
      m.soft = mat === 'leaf' || mat === 'bark';
      m.ew = 0.5;
      if (m.soft) m.wind = [0, 0.3, 0, 0.9];
    }
    m.xf = this.xf;
    return m;
  }
  s(mat, col, ex = [0.05, 0, 0, 0.5], ao = 1, ew = 0.5) {
    const m = this.get(mat);
    m.col = col;
    m.ex = ex;
    m.ao = ao;
    m.ew = m.soft ? 0 : ew;
    return m;
  }
  edit(fn) {
    for (const k in this.m) {
      const m = this.m[k];
      for (let i = 0; i < m.n; i++) fn(m.d, i * 20, k);
    }
  }
  each(fn, step = 1) {
    for (const k in this.m) {
      const m = this.m[k],
        d = m.d;
      for (let i = 0; i < m.n; i += step) {
        const o = i * 20;
        fn(d[o], d[o + 1], d[o + 2]);
      }
    }
  }
  add(src, xf = null) {
    const f = this.xf ? (xf ? X.mul(this.xf, xf) : this.xf) : xf;
    for (const k in src.m) if (src.m[k].ni) this.get(k).add(src.m[k], f);
    const F = f || X.identity();
    for (const l of src.info.sockets || []) (this.info.sockets ||= []).push({ ...l, pos: X.apply(F, l.pos) });
    for (const l of src.info.leaks || []) (this.info.leaks ||= []).push({ ...l, p: X.apply(F, l.p) });
    return this;
  }
  socket(pos, r) {
    (this.info.sockets ||= []).push({ pos: this.xf ? X.apply(this.xf, pos) : pos, r: +r.toFixed(3) });
  }
  leak(p, r, strength, kind) {
    (this.info.leaks ||= []).push({ p: this.xf ? X.apply(this.xf, p) : p, r, strength, kind });
  }
  bounds(xf) {
    const mn = [1e9, 1e9, 1e9],
      mx = [-1e9, -1e9, -1e9];
    for (const q in this.m) {
      const m = this.m[q],
        d = m.d;
      for (let i = 0; i < m.n * 20; i += 20) {
        let x = d[i],
          y = d[i + 1],
          z = d[i + 2];
        if (xf) {
          const a = xf[0] * x + xf[1] * y + xf[2] * z + xf[3],
            b = xf[4] * x + xf[5] * y + xf[6] * z + xf[7];
          z = xf[8] * x + xf[9] * y + xf[10] * z + xf[11];
          x = a;
          y = b;
        }
        if (x < mn[0]) mn[0] = x;
        if (x > mx[0]) mx[0] = x;
        if (y < mn[1]) mn[1] = y;
        if (y > mx[1]) mx[1] = y;
        if (z < mn[2]) mn[2] = z;
        if (z > mx[2]) mx[2] = z;
      }
    }
    return { mn, mx };
  }
  get tris() {
    let t = 0;
    for (const k in this.m) t += this.m[k].tris;
    return t;
  }
}
class Ch {
  constructor(m) {
    this.m = m;
    this.col = m.col;
    this.ao = m.ao;
    this.ex = m.ex;
    this.w = m.wind;
    this.c = new Array(9).fill(0);
    this.e = m.ex.slice();
    this.ww = m.wind.slice();
    this.soft = !!m.soft;
    this.ew = m.ew ?? 0;
  }
  reset(cv = 0) {
    const c = this.c;
    c[0] = this.col[0];
    c[1] = this.col[1];
    c[2] = this.col[2];
    c[3] = this.ao;
    c[4] = this.ex[0] + (cv > 0 ? this.ew * cv : 0);
    c[5] = this.ex[1];
    c[6] = this.ex[2];
    c[7] = cv;
    c[8] = cv < 0 ? -cv * 0.5 : 0;
    return c;
  }
  set() {
    const c = this.c,
      m = this.m;
    m.col = c;
    m.ao = c[3];
    if (this.soft) return;
    const e = this.e;
    e[0] = clamp(c[4], 0, 1);
    e[1] = clamp(c[5], 0, 1);
    e[2] = clamp(c[6], 0, 1);
    m.ex = e;
    this.ww[1] = clamp(c[7], -1, 1);
    this.ww[3] = clamp(c[8], 0, 1);
    m.wind = this.ww;
  }
  done() {
    const m = this.m;
    m.col = this.col;
    m.ao = this.ao;
    m.ex = this.ex;
    m.wind = this.w;
  }
}
const turn = (ax, ay, bx, by) => clamp((ax * by - ay * bx) * 1.5, -1, 1);
export function gap(obj, xf, h = groundH, cut = 1e9) {
  let g = 1e9;
  obj.each((x, y, z) => {
    if (y > cut) return;
    const a = xf[0] * x + xf[1] * y + xf[2] * z + xf[3],
      b = xf[4] * x + xf[5] * y + xf[6] * z + xf[7],
      c = xf[8] * x + xf[9] * y + xf[10] * z + xf[11];
    const q = b - h(a, c);
    if (q < g) g = q;
  });
  return g;
}
export function seat(obj, xf, h = groundH, cut = 1e9) {
  const r = xf.slice();
  r[7] -= gap(obj, xf, h, cut);
  return r;
}
function hull(obj, cell = 0.01) {
  const M = new Map();
  obj.each((x, y, z) => {
    const key =
      ((Math.round(x / cell) + 1024) * 2048 + Math.round(y / cell) + 1024) * 2048 + Math.round(z / cell) + 1024;
    if (!M.has(key)) M.set(key, [x, y, z]);
  });
  return [...M.values()];
}
export function settle(obj, base, h = groundH, { ax = 0.4, az = 0.8, com, cell } = {}) {
  const B = obj.bounds();
  com ||= mix3(B.mn, B.mx, 0.5);
  cell ||= Math.max(0.008, len(sub(B.mx, B.mn)) / 30);
  const pts = hull(obj, cell);
  const ev = (a, b) => {
    const f = X.chain(base, X.rotZ(a), X.rotX(b));
    let g = 1e9;
    for (const [x, y, z] of pts) {
      const q =
        f[4] * x +
        f[5] * y +
        f[6] * z +
        f[7] -
        h(f[0] * x + f[1] * y + f[2] * z + f[3], f[8] * x + f[9] * y + f[10] * z + f[11]);
      if (q < g) g = q;
    }
    return X.apply(f, com)[1] - g;
  };
  let a = 0,
    b = 0,
    best = ev(0, 0),
    sa = ax,
    sb = az,
    N = 4;
  for (let it = 0; it < 5; it++) {
    const a0 = a,
      b0 = b;
    for (let i = sa ? -N : 0; i <= (sa ? N : 0); i++)
      for (let j = sb ? -N : 0; j <= (sb ? N : 0); j++) {
        if (!i && !j) continue;
        const A = a0 + (i * sa) / N,
          B2 = b0 + (j * sb) / N,
          e = ev(A, B2);
        if (e < best - 1e-7) {
          best = e;
          a = A;
          b = B2;
        }
      }
    sa /= N * 0.7;
    sb /= N * 0.7;
    N = 2;
  }
  return seat(obj, X.chain(base, X.rotZ(a), X.rotX(b)), h);
}
export function onGround(x, z, r = 0.1, ry = 0, h = groundH, k = 1) {
  const dx = ((h(x + r, z) - h(x - r, z)) / (2 * r)) * k,
    dz = ((h(x, z + r) - h(x, z - r)) / (2 * r)) * k;
  const y = norm([-dx, 1, -dz]);
  const c = [Math.cos(ry), 0, -Math.sin(ry)];
  const bz = norm(cross(c, y)),
    bx = cross(y, bz);
  return X.basis(bx, y, bz, [x, h(x, z), z]);
}
export function bake(obj, { floor = 0, k = 1, flat = true } = {}) {
  const { mn, mx } = obj.bounds();
  const ext = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]);
  const cs = clamp(ext / 40, 0.006, 0.04),
    pad = 5;
  const nx = Math.ceil((mx[0] - mn[0]) / cs) + pad * 2 + 1,
    ny = Math.ceil((mx[1] - mn[1]) / cs) + pad * 2 + 1,
    nz = Math.ceil((mx[2] - mn[2]) / cs) + pad * 2 + 1;
  if (nx * ny * nz > 3e6) return;
  const G = new Uint8Array(nx * ny * nz),
    ox = mn[0] - pad * cs,
    oy = mn[1] - pad * cs,
    oz = mn[2] - pad * cs,
    inv = 1 / cs;
  const mark = (x, y, z, w) => {
    const i = ((((z - oz) * inv) | 0) * ny + (((y - oy) * inv) | 0)) * nx + (((x - ox) * inv) | 0);
    if (G[i] < w) G[i] = w;
  };
  for (const q in obj.m) {
    const { d, idx, ni } = obj.m[q],
      w = q === 'leaf' ? 1 : 2;
    for (let t = 0; t < ni; t += 3) {
      const a = idx[t] * 20,
        b = idx[t + 1] * 20,
        c = idx[t + 2] * 20;
      const ux = d[b] - d[a],
        uy = d[b + 1] - d[a + 1],
        uz = d[b + 2] - d[a + 2],
        vx = d[c] - d[a],
        vy = d[c + 1] - d[a + 1],
        vz = d[c + 2] - d[a + 2];
      const n = Math.min(
        24,
        Math.ceil(
          Math.max(Math.abs(ux) + Math.abs(uy) + Math.abs(uz), Math.abs(vx) + Math.abs(vy) + Math.abs(vz)) * inv * 0.8,
        ),
      );
      mark(d[a], d[a + 1], d[a + 2], w);
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n - i; j++) {
          const s = i / n,
            r = j / n;
          mark(d[a] + ux * s + vx * r, d[a + 1] + uy * s + vy * r, d[a + 2] + uz * s + vz * r, w);
        }
    }
  }
  const D = [
    [0.6, 0.8, 0],
    [-0.6, 0.8, 0],
    [0, 0.8, 0.6],
    [0, 0.8, -0.6],
    [0.55, 0.55, 0.62],
    [-0.55, 0.55, -0.62],
    [0.62, 0.4, -0.67],
    [-0.62, 0.4, 0.67],
  ];
  for (const q in obj.m) {
    const m = obj.m[q],
      d = m.d;
    for (let i = 0; i < m.n; i++) {
      const o = i * 20,
        x = d[o],
        y = d[o + 1],
        z = d[o + 2],
        ax = d[o + 3],
        ay = d[o + 4],
        az = d[o + 5];
      let tx, ty, tz;
      if (Math.abs(ay) < 0.9) {
        const l = Math.hypot(az, ax);
        tx = az / l;
        ty = 0;
        tz = -ax / l;
      } else {
        tx = 1;
        ty = 0;
        tz = 0;
      }
      const bx = ay * tz - az * ty,
        by = az * tx - ax * tz,
        bz = ax * ty - ay * tx;
      let occ = 0;
      for (let r = 0; r < 8; r++) {
        const [p, h, s] = D[r],
          dx = tx * p + ax * h + bx * s,
          dy = ty * p + ay * h + by * s,
          dz = tz * p + az * h + bz * s;
        for (let st = 0; st < 3; st++) {
          const L = (1.8 + st * 1.6) * cs,
            px = x + ax * cs * 0.6 + dx * L,
            py = y + ay * cs * 0.6 + dy * L,
            pz = z + az * cs * 0.6 + dz * L;
          if (flat && py < floor) {
            occ += 0.8 - st * 0.2;
            break;
          }
          const ii = ((px - ox) * inv) | 0,
            jj = ((py - oy) * inv) | 0,
            kk = ((pz - oz) * inv) | 0;
          if (ii < 0 || jj < 0 || kk < 0 || ii >= nx || jj >= ny || kk >= nz) break;
          const g = G[(kk * ny + jj) * nx + ii];
          if (g) {
            occ += (1 - st * 0.25) * g * 0.5;
            break;
          }
        }
      }
      const cav = clamp((occ / 8) * 1.25 - 0.08, 0, 1) * k;
      d[o + 11] *= 1 - 0.45 * cav;
      if (!m.soft) d[o + 15] = Math.min(1, Math.max(d[o + 15], cav));
    }
  }
}
export class Scene {
  constructor(prefix = 'props', ground = groundH) {
    this.parts = new Parts(prefix);
    this.items = [];
    this.leaks = [];
    this.sockets = [];
    this.ground = ground;
  }
  put(name, obj, xf = null, o = {}) {
    xf = xf || X.identity();
    if (!obj.baked && o.bake !== false) {
      bake(obj, obj.info.bake || {});
      obj.baked = true;
    }
    const b = obj.bounds(xf);
    const it = { name, xf, box: [...b.mn, ...b.mx], tris: obj.tris, info: obj.info, keep: o.keep !== false };
    this.items.push(it);
    for (const k in obj.m) if (obj.m[k].ni) this.parts.get(k).add(obj.m[k], xf);
    for (const l of obj.info.leaks || []) this.leaks.push({ ...l, p: X.apply(xf, l.p).map((v) => +v.toFixed(3)) });
    for (const l of obj.info.sockets || [])
      this.sockets.push({ ...l, pos: X.apply(xf, l.pos).map((v) => +v.toFixed(3)) });
    return it;
  }
}
export function lathe(m, prof, seg = 20, o = {}) {
  const n = prof.length,
    N = [],
    cr = o.crease ?? 0.7,
    a0 = o.a0 ?? 0,
    a1 = o.a1 ?? TAU,
    sx = o.sx || 1,
    sz = o.sz || 1;
  for (let i = 0; i < n - 1; i++) {
    const dr = prof[i + 1][0] - prof[i][0],
      dy = prof[i + 1][1] - prof[i][1],
      l = Math.hypot(dr, dy) || 1;
    N.push([dy / l, -dr / l, l]);
  }
  const CV = prof.map((p, i) => (i && i < n - 1 ? turn(N[i - 1][0], N[i - 1][1], N[i][0], N[i][1]) * (o.ck ?? 1) : 0));
  for (let i = 1; i < n - 2; i++)
    if (N[i][2] < 0.35 * N[i - 1][2] && N[i][2] < 0.35 * N[i + 1][2] && CV[i] * CV[i + 1] > 0) {
      const s = clamp(CV[i] + CV[i + 1], -1, 1);
      CV[i] = CV[i + 1] = s;
    }
  const C = [],
    S = [],
    A = [];
  for (let k = 0; k <= seg; k++) {
    const a = a0 + ((a1 - a0) * k) / seg;
    A.push(a);
    C.push(Math.cos(a));
    S.push(-Math.sin(a));
  }
  const ch = new Ch(m),
    full = a1 - a0 > 6.28,
    b0 = m.n,
    i0 = m.ni;
  const ring = (i, nr, ny, L) => {
    const b = m.n,
      [r, y] = prof[i];
    ch.reset(CV[i]);
    ch.set();
    for (let k = 0; k <= seg; k++) {
      const a = A[full ? k % seg : k];
      const q = o.bump && r > 0 ? Math.max(0, r + o.bump(a, r, y, i)) : r,
        yy = o.dy ? y + o.dy(a, r, y, i) : y;
      if (o.col) {
        const c = ch.reset(CV[i]);
        o.col(r, y, a, i, c);
        ch.set();
      }
      m.v(
        C[k] * q * sx,
        yy,
        S[k] * q * sz,
        (C[k] * nr) / sx,
        ny,
        (S[k] * nr) / sz,
        A[k] * (o.uvr || Math.max(r, 0.01)),
        (o.v0 || 0) + L,
      );
    }
    return b;
  };
  const nrm = (i) => {
    if (i <= 0 || i >= n - 1 || prof[i][2]) return null;
    const P = N[i - 1],
      Q = N[i];
    if (P[0] * Q[0] + P[1] * Q[1] < cr) return null;
    const x = P[0] + Q[0],
      y = P[1] + Q[1],
      l = Math.hypot(x, y);
    return [x / l, y / l];
  };
  let L = 0,
    prev = -1;
  const R = {};
  for (let i = 0; i < n - 1; i++) {
    const s = prev >= 0 ? prev : ring(i, N[i][0], N[i][1], L);
    L += N[i][2];
    const sm = nrm(i + 1),
      e = sm ? ring(i + 1, sm[0], sm[1], L) : ring(i + 1, N[i][0], N[i][1], L);
    const r0 = prof[i][0],
      r1 = prof[i + 1][0];
    for (let k = 0; k < seg; k++) {
      if (r1 > 1e-7) m.tri(s + k, e + k + 1, e + k);
      if (r0 > 1e-7) m.tri(s + k, s + k + 1, e + k + 1);
    }
    prev = sm ? e : -1;
  }
  ch.done();
  if (o.renorm) renorm(m, b0, i0);
}
export function renorm(m, v0, i0, tol = 2e-4) {
  m.smooth(v0, i0);
  const d = m.d,
    M = new Map(),
    keys = new Array(m.n - v0);
  for (let i = v0; i < m.n; i++) {
    const o = i * 20,
      key =
        (Math.round(d[o] / tol) * 73856093) ^
        (Math.round(d[o + 1] / tol) * 19349663) ^
        (Math.round(d[o + 2] / tol) * 83492791);
    let e = M.get(key);
    if (!e) M.set(key, (e = [0, 0, 0]));
    e[0] += d[o + 3];
    e[1] += d[o + 4];
    e[2] += d[o + 5];
    keys[i - v0] = e;
  }
  for (let i = v0; i < m.n; i++) {
    const o = i * 20,
      e = keys[i - v0],
      l = Math.hypot(e[0], e[1], e[2]) || 1;
    d[o + 3] = e[0] / l;
    d[o + 4] = e[1] / l;
    d[o + 5] = e[2] / l;
  }
}
export function torus(m, R, r, seg = 20, sd = 8, o = {}) {
  const p = [];
  for (let i = 0; i <= sd; i++) {
    const a = -Math.PI / 2 + (i / sd) * TAU;
    p.push([R + r * Math.cos(a), (o.y || 0) + r * Math.sin(a) * (o.sy || 1)]);
  }
  const v = m.n;
  lathe(m, p, seg, o);
  const d = m.d;
  if (m.n - v === (sd + 1) * (seg + 1))
    for (let k = 0; k <= seg; k++) {
      const a = (v + k) * 20 + 3,
        b = a + sd * (seg + 1) * 20,
        n = norm([d[a] + d[b], d[a + 1] + d[b + 1], d[a + 2] + d[b + 2]]);
      for (let j = 0; j < 3; j++) d[a + j] = d[b + j] = n[j];
    }
}
export function withXf(m, t, fn) {
  const prev = m.xf;
  m.xf = prev ? X.mul(prev, t) : t;
  fn(m);
  m.xf = prev;
}
export function ball(m, c, r, seg = 10, sy = 1, o = {}) {
  const p = [],
    k = o.rows || Math.max(4, seg >> 1);
  for (let i = 0; i <= k; i++) {
    const a = -Math.PI / 2 + (i / k) * Math.PI;
    p.push([i === 0 || i === k ? 0 : r * Math.cos(a), r * Math.sin(a) * sy]);
  }
  withXf(m, X.translate(...c), () => lathe(m, p, seg, { ck: 0.3, crease: 0.3, ...o }));
}
export function rod(m, a, b, prof, seg = 10, o = {}) {
  const L = len(sub(b, a));
  if (typeof prof === 'number') {
    const r = prof,
      q = Math.min(r * 0.15, L * 0.2);
    prof = o.open
      ? [
          [r, 0],
          [r, L],
        ]
      : [
          [0, 0],
          [r - q, 0],
          [r, q],
          [r, L - q],
          [r - q, L],
          [0, L],
        ];
  }
  withXf(m, X.alignY(sub(b, a), a, o.roll || 0), () => lathe(m, prof, seg, o));
}
export function hexNut(m, a, dir, r, h, both = false) {
  rod(
    m,
    a,
    madd(a, dir, h),
    [
      ...(both
        ? [
            [0, 0],
            [r * 0.85, 0],
          ]
        : []),
      [r, both ? h * 0.15 : 0],
      [r, h * 0.82],
      [r * 0.82, h],
      [0, h],
    ],
    6,
    { crease: 0.95 },
  );
}
export const dome = (m, p, d, r, h = r * 0.45, seg = 8) =>
  rod(
    m,
    p,
    add(p, d),
    [
      [r, 0],
      [r * 0.8, h * 0.65],
      [0, h],
    ],
    seg,
    { crease: 0.2 },
  );
export const disc = (m, p, d, r, t, seg = 12) =>
  rod(
    m,
    p,
    add(p, d),
    [
      [r, 0],
      [r, t * 0.6],
      [r * 0.93, t],
      [0, t],
    ],
    seg,
    { crease: 0.6 },
  );
export function surf(m, nu, nv, fn, o = {}) {
  const W = nu + 1,
    P = new Float32Array(W * (nv + 1) * 3),
    ch = new Ch(m),
    b = m.n,
    i0 = m.ni;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const p = fn(i / nu, j / nv, i, j);
      if (o.col) {
        o.col(i / nu, j / nv, p, ch.reset(0), i, j);
        ch.set();
      }
      const q = (j * W + i) * 3;
      P[q] = p[0];
      P[q + 1] = p[1];
      P[q + 2] = p[2];
      m.v(p[0], p[1], p[2], 0, 0, 0, p[3] ?? i / nu, p[4] ?? j / nv);
    }
  ch.done();
  let flip = !!o.flip;
  if (o.up || o.out) {
    let s = 0;
    const g = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = g(j * W + i),
          c = g((j + 1) * W + i + 1);
        s += dot(cross(sub(c, a), sub(g((j + 1) * W + i), g(j * W + i + 1))), o.up || sub(a, o.out));
      }
    flip = s < 0;
  }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      if (o.skip && o.skip(i, j)) continue;
      const a = b + j * W + i,
        d = a + W;
      if (flip) m.quad(a, d, d + 1, a + 1);
      else m.quad(a, a + 1, d + 1, d);
    }
  m.smooth(b, i0);
  const d = m.d;
  if (o.wrap)
    for (let j = 0; j <= nv; j++) {
      const p = (b + j * W) * 20 + 3,
        q = p + nu * 20,
        n = norm([d[p] + d[q], d[p + 1] + d[q + 1], d[p + 2] + d[q + 2]]);
      for (let k = 0; k < 3; k++) d[p + k] = d[q + k] = n[k];
    }
  if (!m.soft && nu > 1 && nv > 1) {
    const ck_ = o.ck ?? 3;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const c = (b + j * W + i) * 20;
        let s = 0,
          L = 1e-6;
        const A = i > 0 ? c - 20 : o.wrap ? c + (nu - 1) * 20 : c,
          B = i < nu ? c + 20 : o.wrap ? c - (nu - 1) * 20 : c,
          E = j > 0 ? c - W * 20 : c,
          F = j < nv ? c + W * 20 : c;
        for (const [u, v] of [
          [A, B],
          [E, F],
        ]) {
          if (u === c || v === c) continue;
          const ex = d[v] - d[u],
            ey = d[v + 1] - d[u + 1],
            ez = d[v + 2] - d[u + 2],
            l = Math.hypot(ex, ey, ez) || 1e-6;
          s += ((d[v + 3] - d[u + 3]) * ex + (d[v + 4] - d[u + 4]) * ey + (d[v + 5] - d[u + 5]) * ez) / l;
        }
        const cv = clamp(d[c + 13] + s * ck_ * 0.5, -1, 1);
        d[c + 13] = cv;
        if (cv < 0) d[c + 15] = Math.max(d[c + 15], -cv * 0.6);
        if (o.cavAO && cv < 0) d[c + 11] *= 1 + cv * o.cavAO;
      }
  }
  return { b, W };
}
export function sheet(m, nu, nv, pts, th, o = {}) {
  const W = nu + 1,
    P = [],
    N = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(pts(i / nu, j / nv, i, j));
  const g = (i, j) => P[clamp(j, 0, nv) * W + clamp(i, 0, nu)];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const n = cross(sub(g(i + 1, j), g(i - 1, j)), sub(g(i, j + 1), g(i, j - 1)));
      N.push(len(n) < 1e-12 ? N[N.length - 1] || [0, 1, 0] : norm(n));
    }
  let sg = 1;
  if (o.up || o.out) {
    let s = 0;
    N.forEach((n, k) => (s += dot(n, o.up || sub(P[k], o.out))));
    if (s < 0) sg = -1;
  }
  const su = o.su || 1,
    sv = o.sv || 1;
  const side = (s) => (u, v, i, j) => {
    const k = j * W + i,
      t = (typeof th === 'function' ? th(u, v) : th) * 0.5 * s * sg,
      p = madd(P[k], N[k], t);
    return o.swap ? [p[0], p[1], p[2], v * sv, u * su] : [p[0], p[1], p[2], u * su, v * sv];
  };
  const A = side(1),
    B = side(-1);
  surf(m, nu, nv, A, { flip: sg < 0, col: o.col, cavAO: o.cavAO });
  surf(m, nu, nv, B, { flip: sg > 0, col: o.colB || o.col, cavAO: o.cavAO });
  const loop = [];
  for (let i = 0; i < nu; i++) loop.push([i, 0]);
  for (let j = 0; j < nv; j++) loop.push([nu, j]);
  for (let i = nu; i > 0; i--) loop.push([i, nv]);
  for (let j = nv; j > 0; j--) loop.push([0, j]);
  loop.push([0, 0]);
  surf(
    m,
    loop.length - 1,
    1,
    (u, v, k, jj) => {
      const [i, j] = loop[k];
      return (jj ? A : B)(i / nu, j / nv, i, j);
    },
    {
      flip: sg < 0,
      col:
        o.colR ||
        (o.col &&
          ((u, v, p, c, k) => {
            const [i, j] = loop[k];
            o.col(i / nu, j / nv, p, c);
          })),
    },
  );
  for (let i = m.n - loop.length * 2; i < m.n && !m.soft; i++) {
    m.d[i * 20 + 13] = 0.7;
    m.d[i * 20 + 16] = Math.min(1, m.d[i * 20 + 16] + m.ew * 0.6);
  }
}
export function spline(pts, step = 0.02, closed = false) {
  const n = pts.length,
    out = [],
    P = (i) => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = P(i - 1),
      b = P(i),
      c = P(i + 1),
      d = P(i + 2),
      k = Math.max(1, Math.ceil(Math.hypot(...b.map((v, j) => c[j] - v)) / step));
    for (let s = 0; s < k; s++) {
      const u = s / k;
      out.push(
        b.map(
          (_, j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * u +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u +
              (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u),
        ),
      );
    }
  }
  out.push((closed ? pts[0] : pts[n - 1]).slice());
  return out;
}
export function resample(pts, step) {
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + len(sub(pts[i], pts[i - 1])));
  const T = L[L.length - 1],
    n = Math.max(1, Math.round(T / step)),
    out = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const s = (T * i) / n;
    while (k < pts.length - 2 && L[k + 1] < s) k++;
    out.push(mix3(pts[k], pts[k + 1], clamp((s - L[k]) / (L[k + 1] - L[k] || 1), 0, 1)));
  }
  return out;
}
export const line = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => mix3(a, b, i / n));
export function frames(pts, closed = false, hint) {
  const n = pts.length,
    F = [];
  let N = hint;
  for (let i = 0; i < n; i++) {
    const a = i === 0 ? (closed ? n - 2 : 0) : i - 1,
      b = i === n - 1 ? (closed ? 1 : n - 1) : i + 1;
    const T = norm(sub(pts[b], pts[a]));
    if (!N) N = anyPerp(T);
    let N2 = madd(N, T, -dot(N, T));
    N = len(N2) < 1e-5 ? anyPerp(T) : norm(N2);
    F.push({ T, N, B: cross(T, N) });
  }
  if (closed) {
    const e = F[n - 1],
      s = F[0],
      ang = Math.atan2(dot(cross(e.N, s.N), e.T), dot(e.N, s.N));
    for (let i = 0; i < n; i++) {
      const f = F[i],
        a = (ang * i) / (n - 1),
        N = add(scale(f.N, Math.cos(a)), scale(f.B, Math.sin(a)));
      f.N = N;
      f.B = cross(f.T, N);
    }
  }
  return F;
}
export function tube(m, pts, r, seg = 8, o = {}) {
  const F = frames(pts, o.closed, o.hint),
    rf = typeof r === 'function' ? r : () => r,
    b = m.n,
    n = pts.length,
    ch = new Ch(m),
    fl = o.flat || 1;
  let L = 0;
  const cv = clamp(0.004 / Math.max(rf(0.5, n >> 1), 0.002), 0.05, 0.6);
  const R = [],
    emit = (i, ctr, rr, tilt) => {
      const { N, B, T } = F[i],
        t = i / (n - 1);
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * TAU,
          cs = Math.cos(a),
          sn = Math.sin(a);
        const d = [N[0] * cs + B[0] * sn, N[1] * cs + B[1] * sn, N[2] * cs + B[2] * sn];
        const q = o.bump ? rr * o.bump(t, ((k % seg) / seg) * TAU, d, i) : rr;
        const p = [
          ctr[0] + (N[0] * cs + B[0] * sn * fl) * q,
          ctr[1] + (N[1] * cs + B[1] * sn * fl) * q,
          ctr[2] + (N[2] * cs + B[2] * sn * fl) * q,
        ];
        if (o.col) {
          o.col(t, d, p, ch.reset(cv), i);
          ch.set();
        }
        let nn =
          fl === 1 ? d : norm([N[0] * cs * fl + B[0] * sn, N[1] * cs * fl + B[1] * sn, N[2] * cs * fl + B[2] * sn]);
        if (tilt) nn = norm(madd(nn, T, tilt));
        m.v(p[0], p[1], p[2], nn[0], nn[1], nn[2], a * Math.max(rr, 0.003), L);
      }
      R.push(1);
    };
  ch.reset(cv);
  ch.set();
  if (o.tip === 2) {
    const rr = rf(0, 0);
    emit(0, madd(pts[0], F[0].T, -rr * 0.9), rr * 0.05, -9);
    emit(0, madd(pts[0], F[0].T, -rr * 0.6), rr * 0.72, -1);
  }
  for (let i = 0; i < n; i++) {
    if (i) L += len(sub(pts[i], pts[i - 1]));
    emit(i, pts[i], rf(i / (n - 1), i), 0);
  }
  if (o.tip) {
    const rr = rf(1, n - 1);
    emit(n - 1, madd(pts[n - 1], F[n - 1].T, rr * 0.6), rr * 0.72, 1);
    emit(n - 1, madd(pts[n - 1], F[n - 1].T, rr * 0.9), rr * 0.05, 9);
  }
  for (let i = 0; i < R.length - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = b + i * (seg + 1) + k;
      m.quad(a, a + 1, a + seg + 2, a + seg + 1);
    }
  ch.done();
  if (o.cap && o.tip !== 2)
    for (const e of o.tip ? [0] : [0, 1]) {
      const i = e ? n - 1 : 0,
        { T, N, B } = F[i],
        nn = e ? T : scale(T, -1),
        rr = rf(e, i);
      if (o.capCol) m.col = o.capCol;
      const cI = m.vp(pts[i], nn, 0, 0),
        r0 = m.n;
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * TAU;
        m.vp(madd(madd(pts[i], N, rr * Math.cos(a)), B, rr * Math.sin(a) * fl), nn, Math.cos(a) * rr, Math.sin(a) * rr);
      }
      for (let k = 0; k < seg; k++) e ? m.tri(cI, r0 + k, r0 + k + 1) : m.tri(cI, r0 + k + 1, r0 + k);
      m.col = ch.col;
    }
  return F;
}
export function rope(m, pts, r, o = {}) {
  const P = resample(pts, o.step || r * (o.q || 2.2)),
    F = frames(P, false, o.hint),
    lay = r * 7;
  for (let s = 0; s < 3; s++) {
    const Q = P.map((p, i) => {
      const a = ((i * (o.step || r * (o.q || 2.2))) / lay) * TAU + (s * TAU) / 3;
      return madd(madd(p, F[i].N, Math.cos(a) * r * 0.5), F[i].B, Math.sin(a) * r * 0.5);
    });
    tube(m, Q, r * 0.54, o.seg || 5, {
      col: (t, d, p, c, i) => {
        if (o.col) o.col(t, d, p, c, i);
        const w = dot(d, sub(Q[i], P[i])) / (r * 0.5);
        c[3] *= 0.7 + 0.3 * (w * 0.5 + 0.5);
        if (w < 0) c[8] = -w * 0.7;
      },
      cap: o.cap,
    });
  }
}
export const ringPts = (c, ax, R, n = 20) => {
  const a = anyPerp(ax),
    b = cross(ax, a);
  return Array.from({ length: n + 1 }, (_, i) =>
    madd(madd(c, a, Math.cos((i / n) * TAU) * R), b, Math.sin((i / n) * TAU) * R),
  );
};
export function prism(m, sec, st, o = {}) {
  const ns = sec.length,
    nt = st.length,
    cr = o.crease ?? 0.75,
    E = [];
  for (let k = 0; k < ns; k++) {
    const a = sec[k],
      b = sec[(k + 1) % ns],
      ex = b[0] - a[0],
      ey = b[1] - a[1],
      l = Math.hypot(ex, ey) || 1;
    E.push([ey / l, -ex / l, l]);
  }
  const CV = sec.map((_, k) => {
    const A = E[(k + ns - 1) % ns],
      B = E[k];
    return clamp(turn(A[0], A[1], B[0], B[1]) * 1.3, -1, 1) * (o.ck ?? 1);
  });
  const ch = new Ch(m);
  const map = (s, q) => {
    const kk = s.k || [1, 1],
      x = q[0] * kk[0] + (s.o ? s.o[0] : 0),
      y = q[1] * kk[1] + (s.o ? s.o[1] : 0);
    return [s.p[0] + s.S[0] * x + s.U[0] * y, s.p[1] + s.S[1] * x + s.U[1] * y, s.p[2] + s.S[2] * x + s.U[2] * y];
  };
  const wn = (s, x, y) => norm([s.S[0] * x + s.U[0] * y, s.S[1] * x + s.U[1] * y, s.S[2] * x + s.U[2] * y]);
  const L = [o.v0 || 0];
  for (let i = 1; i < nt; i++) L.push(L[i - 1] + len(sub(st[i].p, st[i - 1].p)));
  const fwd = dot(cross(st[0].S, st[0].U), sub(st[1].p, st[0].p)) > 0;
  const emit = (i, k, n, u) => {
    const s = st[i],
      p = map(s, sec[k % ns]),
      nn = wn(s, n[0], n[1]);
    const c = ch.reset(Math.max(CV[k % ns], s.cv || 0) * (CV[k % ns] < 0 ? 0 : 1) + Math.min(0, CV[k % ns]));
    if (o.col) o.col(s.u ?? i / (nt - 1), k % ns, p, nn, c);
    ch.set();
    return m.v(p[0], p[1], p[2], nn[0], nn[1], nn[2], u, L[i]);
  };
  const row = (k, n, u) => {
    const b = m.n;
    for (let i = 0; i < nt; i++) emit(i, k, n, u);
    return b;
  };
  const join = (a, b) => {
    for (let i = 0; i < nt - 1; i++)
      fwd ? m.quad(a + i, b + i, b + i + 1, a + i + 1) : m.quad(a + i, a + i + 1, b + i + 1, b + i);
  };
  const avg = (k) => {
    const A = E[(k + ns - 1) % ns],
      B = E[k % ns];
    if (sec[k % ns][2] || A[0] * B[0] + A[1] * B[1] < cr) return null;
    return [A[0] + B[0], A[1] + B[1]];
  };
  let u = o.u0 || 0,
    prev = -1;
  const f0 = avg(0);
  for (let k = 0; k < ns; k++) {
    let a = prev;
    if (a < 0) a = row(k, (k === 0 && f0) || E[k], u);
    u += E[k][2];
    const sm = avg(k + 1),
      b = row(k + 1, sm || E[k], u);
    join(a, b);
    prev = sm ? b : -1;
  }
  if (o.cap !== false)
    for (const e of [0, 1]) {
      if ((o.cap === 'end' && !e) || (o.cap === 'start' && e)) continue;
      const i = e ? nt - 1 : 0,
        s = st[i];
      const nn = norm(e ? sub(st[i].p, st[i - 1].p) : sub(st[0].p, st[1].p));
      const ids = sec.map((q, k) => {
        const p = map(s, q);
        const c = ch.reset(0.3);
        if (o.col) o.col(s.u ?? e, k, p, nn, c);
        if (o.capCol) sc3(c, o.capCol);
        else if (o.capK) {
          c[0] *= o.capK;
          c[1] *= o.capK;
          c[2] *= o.capK;
        }
        ch.set();
        return m.v(p[0], p[1], p[2], nn[0], nn[1], nn[2], q[0], q[1]);
      });
      const ccw = fwd === !!e;
      for (const t of earcut(sec))
        ccw ? m.tri(ids[t[0]], ids[t[1]], ids[t[2]]) : m.tri(ids[t[0]], ids[t[2]], ids[t[1]]);
    }
  ch.done();
}
export function rrect(w, h, r, sub = 0, soft = 1, sv = 0) {
  const x = w / 2,
    y = h / 2;
  r = Math.min(r, x * 0.95, y * 0.95);
  const out = [];
  if (r <= 0)
    return [
      [x, -y, 1],
      [x, y, 1],
      [-x, y, 1],
      [-x, -y, 1],
    ];
  const cn = [
    [1, -1],
    [1, 1],
    [-1, 1],
    [-1, -1],
  ];
  for (let i = 0; i < 4; i++) {
    const [sx, sy] = cn[i];
    const a0 = -Math.PI / 2 + (i * Math.PI) / 2;
    for (let k = 0; k <= soft; k++) {
      const a = a0 + ((k / soft) * Math.PI) / 2;
      out.push([sx * (x - r) + r * Math.cos(a), sy * (y - r) + r * Math.sin(a)]);
    }
    if (sub && i % 2 === 1) {
      const tx = cn[(i + 1) % 4][0];
      for (let k = 1; k <= sub; k++) out.push([mix(sx, tx, k / (sub + 1)) * (x - r), sy * y]);
    }
    if (sv && i % 2 === 0) {
      const ty = cn[(i + 1) % 4][1];
      for (let k = 1; k <= sv; k++) out.push([sx * x, mix(sy, ty, k / (sv + 1)) * (y - r)]);
    }
  }
  return out;
}
export function timber(m, a, b, w, t, o = {}) {
  const T = norm(sub(b, a)),
    L = len(sub(b, a));
  const up = o.up || [0, 1, 0];
  let S = cross(up, T);
  if (len(S) < 1e-3) S = cross([0, 0, 1], T);
  S = norm(S);
  const U = cross(T, S);
  const bev = o.bev ?? Math.min(0.005, t * 0.18),
    n = o.n ?? clamp(Math.round(L / 0.15), 1, 12),
    eb = o.eb ?? Math.min(bev, L * 0.1);
  const sec = o.sec || rrect(w, t, bev, o.sw || 0, o.soft || 1, o.sv || 0),
    st = [],
    sd = o.v0 ?? a[0] * 3.1 + a[1] * 1.7 + a[2] * 2.3;
  const mk = (s, e) => {
    const u = s / L,
      k = o.taper ? o.taper(u) : [1, 1],
      bow = o.bow ? Math.sin(u * Math.PI) * o.bow : 0,
      g = o.worn ? (noise(s * 6 + sd * 9, 1.3, 7) - 0.5) * o.worn : 0;
    return {
      p: madd(madd(a, T, s), U, bow),
      S,
      U,
      k: [k[0] - (2 * e + g) / w, k[1] - (2 * e + g * 0.4) / t],
      u,
      cv: e ? 0.8 : 0,
    };
  };
  if (eb > 0) st.push(mk(0, eb));
  for (let i = 0; i <= n; i++) st.push(mk(mix(eb, L - eb, i / n), 0));
  if (eb > 0) st.push(mk(L, eb));
  const col = o.col;
  prism(m, sec, st, {
    col: col && ((u, k, p, nn, c) => col(u, p, nn, c)),
    capK: o.capK ?? 0.8,
    capCol: o.capCol,
    v0: sd,
    u0: sd * 0.37,
    cap: o.cap,
    crease: 0.65,
  });
  return { S, U, T };
}
export function blk(m, c, s, bev = 0.004, o = {}) {
  const ax = o.ax ?? (s[0] >= s[1] && s[0] >= s[2] ? 0 : s[1] >= s[2] ? 1 : 2);
  const a = c.slice(),
    b = c.slice();
  a[ax] -= s[ax] / 2;
  b[ax] += s[ax] / 2;
  let upA, wA;
  if (ax === 1) {
    upA = 2;
    wA = 0;
  } else {
    upA = o.upA ?? 1;
    wA = 3 - ax - upA;
  }
  const up = [0, 0, 0];
  up[upA] = 1;
  timber(m, a, b, s[wA], s[upA], { n: 1, bev, ...o, up });
}
export function strap(m, pts, w, t, side, o = {}) {
  const F = frames(pts, false, side),
    sec = o.sec || rrect(w, t, o.bev ?? Math.min(w, t) * 0.25, 0, o.soft || 1);
  const st = pts.map((p, i) => ({ p, S: F[i].N, U: F[i].B, k: o.k ? o.k(i / (pts.length - 1)) : [1, 1] }));
  prism(m, sec, st, { crease: 0.65, ...o });
}
export function clod(m, c, r, seed, sy = 0.6, seg = 6) {
  withXf(m, X.trs(c, seed * 2.4, [1, sy, 0.8 + 0.4 * ((seed * 0.618) % 1)]), () =>
    lathe(
      m,
      seg < 6
        ? [
            [r, -r * 0.2],
            [r * 0.7, r * 0.6],
            [0, r],
          ]
        : [
            [r * 0.8, -r * 0.3],
            [r, r * 0.2],
            [r * 0.7, r * 0.75],
            [0, r],
          ],
      seg,
      {
        bump: (a, q, y) => q * 0.45 * (noise(Math.cos(a) * 1.5 + seed * 7, Math.sin(a) * 1.5 + y / r, 3) - 0.5),
        crease: -1,
        ck: 0.3,
      },
    ),
  );
}
const area = (P) => {
  let a = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i],
      q = P[(i + 1) % P.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
};
export function earcut(P) {
  const n = P.length,
    I = [...Array(n).keys()],
    out = [];
  if (area(P) < 0) I.reverse();
  const cr = (a, b, c) => (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0]);
  let guard = 0;
  while (I.length > 3 && guard++ < n * n) {
    let cut = false;
    for (let i = 0; i < I.length; i++) {
      const a = I[(i + I.length - 1) % I.length],
        b = I[i],
        c = I[(i + 1) % I.length];
      if (cr(a, b, c) <= 1e-12) continue;
      if (I.some((j) => j !== a && j !== b && j !== c && cr(a, b, j) >= 0 && cr(b, c, j) >= 0 && cr(c, a, j) >= 0))
        continue;
      out.push([a, b, c]);
      I.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  for (let i = 1; i < I.length - 1; i++) out.push([I[0], I[i], I[i + 1]]);
  return out;
}
export function plate(m, out, t, bev = 0.003, o = {}) {
  if (area(out) < 0) out = out.slice().reverse();
  const n = out.length,
    E = out.map((a, i) => {
      const b = out[(i + 1) % n],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
      return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l, l];
    });
  const VN = out.map((_, i) => {
    const a = E[(i + n - 1) % n],
      b = E[i];
    const k = 1 / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]);
    return [(a[0] + b[0]) * k, (a[1] + b[1]) * k];
  });
  const inn = bev > 0 ? out.map((q, i) => [q[0] - VN[i][0] * bev, q[1] - VN[i][1] * bev]) : out,
    z0 = t / 2 - bev,
    z1 = t / 2;
  const ch = new Ch(m),
    tris = earcut(inn),
    zo = o.z || (() => 0),
    uv = (q) => (o.swap ? [q[1], q[0]] : q);
  const V = (q, z, nx, ny, nz, cv) => {
    const c = ch.reset(cv);
    if (o.col) o.col(q[0], q[1], z, c);
    ch.set();
    return m.v(q[0], q[1], z + zo(q[0], q[1]), nx, ny, nz, uv(q)[0], uv(q)[1]);
  };
  for (const s of o.one ? [1] : [1, -1]) {
    const ids = inn.map((q) => V(q, s * z1, 0, 0, s, 0));
    for (const [a, b, c] of tris) s > 0 ? m.tri(ids[a], ids[b], ids[c]) : m.tri(ids[a], ids[c], ids[b]);
  }
  const lo = o.one ? -z1 : -z0,
    cr = o.crease ?? 0.7;
  const N2 = (i, e) => {
    const a = E[(i + n - 1) % n],
      b = E[i];
    return a[0] * b[0] + a[1] * b[1] > cr ? norm([a[0] + b[0], a[1] + b[1], 0]) : E[e];
  };
  const k7 = 0.7071;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      a = out[i],
      b = out[j],
      na = N2(i, i),
      nb = N2(j, i);
    if (z0 - lo > 1e-6)
      m.quad(
        V(a, lo, na[0], na[1], 0, 0.2),
        V(b, lo, nb[0], nb[1], 0, 0.2),
        V(b, z0, nb[0], nb[1], 0, 0.2),
        V(a, z0, na[0], na[1], 0, 0.2),
      );
    if (bev <= 0) continue;
    m.quad(
      V(a, z0, na[0] * k7, na[1] * k7, k7, 1),
      V(b, z0, nb[0] * k7, nb[1] * k7, k7, 1),
      V(inn[j], z1, nb[0] * k7, nb[1] * k7, k7, 1),
      V(inn[i], z1, na[0] * k7, na[1] * k7, k7, 1),
    );
    if (!o.one)
      m.quad(
        V(b, -z0, nb[0] * k7, nb[1] * k7, -k7, 1),
        V(a, -z0, na[0] * k7, na[1] * k7, -k7, 1),
        V(inn[i], -z1, na[0] * k7, na[1] * k7, -k7, 1),
        V(inn[j], -z1, nb[0] * k7, nb[1] * k7, -k7, 1),
      );
  }
  ch.done();
}
export function fillet(P, r, k = 3) {
  const out = [],
    n = P.length;
  for (let i = 0; i < n; i++) {
    const a = P[(i + n - 1) % n],
      b = P[i],
      c = P[(i + 1) % n],
      rr = b[2] ?? r;
    if (!rr) {
      out.push([b[0], b[1]]);
      continue;
    }
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]),
      lc = Math.hypot(c[0] - b[0], c[1] - b[1]),
      d1 = Math.min(rr, la * 0.45),
      d2 = Math.min(rr, lc * 0.45);
    const p = [b[0] + ((a[0] - b[0]) / la) * d1, b[1] + ((a[1] - b[1]) / la) * d1],
      q = [b[0] + ((c[0] - b[0]) / lc) * d2, b[1] + ((c[1] - b[1]) / lc) * d2];
    for (let s = 0; s <= k; s++) {
      const t = s / k,
        u = 1 - t;
      out.push([u * u * p[0] + 2 * u * t * b[0] + t * t * q[0], u * u * p[1] + 2 * u * t * b[1] + t * t * q[1]]);
    }
  }
  return out;
}
export function cachedH(h = groundH, cs = 0.02) {
  const M = new Map();
  const g = (i, j) => {
    const k = (i + 4096) * 8192 + j + 4096;
    let v = M.get(k);
    if (v === undefined) M.set(k, (v = h(i * cs, j * cs)));
    return v;
  };
  return (x, z) => {
    const fx = x / cs,
      fz = z / cs,
      i = Math.floor(fx),
      j = Math.floor(fz),
      u = fx - i,
      v = fz - j;
    return mix(mix(g(i, j), g(i + 1, j), u), mix(g(i, j + 1), g(i + 1, j + 1), u), v);
  };
}
export function weld(m, nuv = false) {
  const d = m.d,
    n = m.n,
    map = new Uint32Array(n),
    size = 1 << Math.ceil(Math.log2(n * 2 + 2)),
    tab = new Int32Array(size).fill(-1);
  const Q = [20000, 20000, 20000, 8, 8, 8, 0, 0, 150, 150, 150, 12, 20, 6, 20, 6, 8, 6, 6, 100];
  if (nuv) {
    Q[6] = 100;
    Q[7] = 200;
  }
  const key = new Int32Array(n * 20);
  let c = 0;
  const K = new Int32Array(20);
  for (let i = 0; i < n; i++) {
    const o = i * 20;
    let h = 0;
    for (let k = 0; k < 20; k++) {
      const v = (K[k] = Math.round(d[o + k] * Q[k]));
      h = Math.imul(h ^ v, 0x85ebca6b) ^ (h >>> 13);
    }
    let s = h & (size - 1),
      f = -1;
    while (tab[s] >= 0) {
      const j = tab[s] * 20;
      let same = true;
      for (let k = 0; k < 20; k++)
        if (key[j + k] !== K[k]) {
          same = false;
          break;
        }
      if (same) {
        f = tab[s];
        break;
      }
      s = (s + 1) & (size - 1);
    }
    if (f < 0) {
      f = tab[s] = c++;
      key.set(K, f * 20);
      if (f !== i) d.copyWithin(f * 20, o, o + 20);
    }
    map[i] = f;
  }
  m.n = c;
  let w = 0;
  for (let t = 0; t < m.ni; t += 3) {
    const a = map[m.idx[t]],
      b = map[m.idx[t + 1]],
      e = map[m.idx[t + 2]];
    if (a === b || b === e || a === e) continue;
    m.idx[w++] = a;
    m.idx[w++] = b;
    m.idx[w++] = e;
  }
  m.ni = w;
  return m;
}
