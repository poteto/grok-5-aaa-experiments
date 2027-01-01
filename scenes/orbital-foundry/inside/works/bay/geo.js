export const TAU = Math.PI * 2,
  PI = Math.PI,
  D2R = PI / 180;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp = (a, b, t) => a + (b - a) * t;
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1];
export const perp = (d) => norm(cross(d, Math.abs(d[1]) < 0.9 ? Y : X));
export const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const T = (x, y, z) =>
  Array.isArray(x)
    ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x[0], x[1], x[2], 1]
    : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
export const S = (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
export const RX = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
};
export const RY = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
};
export const RZ = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
};
function mm(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
export const M = (...ms) => ms.reduce(mm);
export const basis = (x, y, z, o = [0, 0, 0]) => [
  x[0],
  x[1],
  x[2],
  0,
  y[0],
  y[1],
  y[2],
  0,
  z[0],
  z[1],
  z[2],
  0,
  o[0],
  o[1],
  o[2],
  1,
];
export const xp = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];
export const xd = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
];

export function frameZ(n, up = Y, o = [0, 0, 0]) {
  const z = norm(n);
  let x = cross(up, z);
  if (len(x) < 1e-4) x = cross(perp(z), z);
  x = norm(x);
  return basis(x, cross(z, x), z, o);
}
export function frameY(n, o = [0, 0, 0], hint) {
  const y = norm(n);
  let h = hint || (Math.abs(y[0]) < 0.9 ? X : Z);
  let z = cross(h, y);
  if (len(z) < 1e-4) z = cross(perp(y), y);
  z = norm(z);
  return basis(cross(y, z), y, z, o);
}
export function frameX(n, up = Y, o = [0, 0, 0]) {
  const x = norm(n);
  let z = cross(x, up);
  if (len(z) < 1e-4) z = cross(x, perp(x));
  z = norm(z);
  return basis(x, cross(z, x), z, o);
}

export const wall = (deg, r, y) => {
  const a = deg * D2R,
    s = Math.sin(a),
    c = Math.cos(a);
  return basis([-c, 0, s], Y, [-s, 0, -c], [r * s, y, r * c]);
};
export const azp = (deg, r, y) => [r * Math.sin(deg * D2R), y, r * Math.cos(deg * D2R)];
export function rng(seed = 1) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  f.r = (a, b) => a + (b - a) * f();
  f.i = (n) => Math.floor(f() * n);
  f.pick = (a) => a[Math.floor(f() * a.length)];
  return f;
}

const h3 = (x, y, z) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise3(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = lerp(lerp(h3(i, j, k), h3(i + 1, j, k), u), lerp(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v);
  const b = lerp(
    lerp(h3(i, j, k + 1), h3(i + 1, j, k + 1), u),
    lerp(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u),
    v,
  );
  return lerp(a, b, w) * 2 - 1;
}
export const VS = 16;
export class Geo {
  constructor(mats, lod = 0, seed = 1) {
    this.mats = mats;
    this.lod = lod;
    this.r = rng(seed);
    this.cap = 4096;
    this.buf = new ArrayBuffer(this.cap * VS * 4);
    this.f = new Float32Array(this.buf);
    this.u = new Uint32Array(this.buf);
    this.nv = 0;
    this.idx = new Uint32Array(8192);
    this.ni = 0;
    this.m = I4();
    this.stack = [];
    this.flip = false;
    this.matI = 0;
    this.seed = 0;
    this.ao = 1;
    this.aux = 0;
    this.ew = 1;
    this.eh = 1;
    this.aoK = 1;
  }
  get hi() {
    return this.lod === 0;
  }
  get fine() {
    return this.lod === 0 && !this.mid;
  }
  seg(n) {
    return this.lod ? Math.max(5, Math.round(n * 0.45)) : this.mid ? Math.max(5, Math.round(n * 0.6)) : n;
  }
  grow() {
    this.cap *= 2;
    const b = new ArrayBuffer(this.cap * VS * 4);
    new Uint32Array(b).set(this.u);
    globalThis.__mf?.(this.buf);
    this.buf = b;
    this.f = new Float32Array(b);
    this.u = new Uint32Array(b);
  }
  use(mat, ew = 0, eh = 0, seed) {
    if (this.remap) mat = this.remap[mat] || mat;
    const id = this.mats.id(mat);
    this.matI = id;
    this.ew = ew;
    this.eh = eh;
    this.seed = seed ?? this.r();
    this.tag = ((id & 1023) | (Math.floor(this.seed * 4095) << 10)) >>> 0;
    this.aux = 0;
    this.ao = 1;
    return this;
  }
  v(x, y, z, nx, ny, nz, u, v, tx, ty, tz) {
    if (this.nv >= this.cap) this.grow();
    const m = this.m,
      f = this.f,
      o = this.nv * VS;
    f[o] = m[0] * x + m[4] * y + m[8] * z + m[12];
    f[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    f[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    let a = m[0] * nx + m[4] * ny + m[8] * nz,
      b = m[1] * nx + m[5] * ny + m[9] * nz,
      c = m[2] * nx + m[6] * ny + m[10] * nz,
      l = Math.hypot(a, b, c) || 1;
    f[o + 3] = a / l;
    f[o + 4] = b / l;
    f[o + 5] = c / l;
    f[o + 6] = u;
    f[o + 7] = v;
    f[o + 8] = this.ew;
    f[o + 9] = this.eh;
    a = m[0] * tx + m[4] * ty + m[8] * tz;
    b = m[1] * tx + m[5] * ty + m[9] * tz;
    c = m[2] * tx + m[6] * ty + m[10] * tz;
    l = Math.hypot(a, b, c) || 1;
    f[o + 10] = a / l;
    f[o + 11] = b / l;
    f[o + 12] = c / l;
    f[o + 13] = this.ao * this.aoK;
    f[o + 14] = this.aux;
    this.u[o + 15] = this.tag;
    return this.nv++;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.idx.length) {
      const n = new Uint32Array(this.idx.length * 2);
      n.set(this.idx);
      globalThis.__mf?.(this.idx);
      this.idx = n;
    }
    const I = this.idx;
    I[this.ni++] = a;
    if (this.flip) {
      I[this.ni++] = c;
      I[this.ni++] = b;
    } else {
      I[this.ni++] = b;
      I[this.ni++] = c;
    }
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  at(m, fn) {
    this.stack.push([this.m, this.flip]);
    this.m = mm(this.m, m);
    const q = this.m;
    this.flip =
      q[0] * (q[5] * q[10] - q[6] * q[9]) - q[1] * (q[4] * q[10] - q[6] * q[8]) + q[2] * (q[4] * q[9] - q[5] * q[8]) <
      0;
    const r = fn(this);
    [this.m, this.flip] = this.stack.pop();
    return r;
  }
  to(x, y, z, fn) {
    return this.at(T(x, y, z), fn);
  }
  world(p) {
    return xp(this.m, p);
  }
  wallZ(x, y, z, R = 4.32) {
    const o = xp(this.m, [x, y, 0]),
      d = xd(this.m, [0, 0, -1]),
      a = d[0] * d[0] + d[2] * d[2];
    if (a < 1e-6) return z;
    const b = o[0] * d[0] + o[2] * d[2],
      c = o[0] * o[0] + o[2] * o[2] - R * R,
      t = (-b + Math.sqrt(Math.max(0, b * b - a * c))) / a;
    return Math.max(z, -t);
  }
  face(mat, o, du, dv, w, h, seed) {
    this.use(mat, w, h, seed);
    const n = cross(du, dv);
    const P = (a, b) =>
      this.v(
        o[0] + du[0] * a + dv[0] * b,
        o[1] + du[1] * a + dv[1] * b,
        o[2] + du[2] * a + dv[2] * b,
        n[0],
        n[1],
        n[2],
        a,
        b,
        du[0],
        du[1],
        du[2],
      );
    this.quad(P(0, 0), P(w, 0), P(w, h), P(0, h));
  }
  poly(mat, pts, nrm, seed) {
    let n = nrm || norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
    let t = norm(sub(pts[1], pts[0]));
    const b = cross(n, t);
    const uv = pts.map((p) => [dot(sub(p, pts[0]), t), dot(sub(p, pts[0]), b)]);
    let u0 = 1e9,
      v0 = 1e9,
      u1 = -1e9,
      v1 = -1e9;
    for (const [u, v] of uv) {
      u0 = Math.min(u0, u);
      v0 = Math.min(v0, v);
      u1 = Math.max(u1, u);
      v1 = Math.max(v1, v);
    }
    this.use(mat, u1 - u0, v1 - v0, seed);
    const base = this.nv;
    pts.forEach((p, i) => this.v(p[0], p[1], p[2], n[0], n[1], n[2], uv[i][0] - u0, uv[i][1] - v0, t[0], t[1], t[2]));
    const g = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])),
      s = dot(g, n) < 0;
    for (let i = 1; i < pts.length - 1; i++)
      s ? this.tri(base, base + i + 1, base + i) : this.tri(base, base + i, base + i + 1);
  }
  box(mat, sx, sy, sz, cx = 0, cy = 0, cz = 0, ch) {
    const h = [sx / 2, sy / 2, sz / 2],
      mn = Math.min(sx, sy, sz);
    let c = ch ?? Math.min(0.006, mn * 0.15);
    if (this.lod || mn < (this.mid ? 0.03 : 0.012)) c = 0;
    c = Math.min(c, mn * 0.45);
    const seed = this.r(),
      C = [cx, cy, cz];
    for (let a = 0; a < 3; a++)
      for (const s of [-1, 1]) {
        let i = (a + 1) % 3,
          j = (a + 2) % 3;
        if (h[j] > h[i]) [i, j] = [j, i];
        const n = [0, 0, 0],
          du = [0, 0, 0];
        n[a] = s;
        du[i] = 1;
        const dv = cross(n, du);
        const w = 2 * (h[i] - c),
          hh = 2 * (h[j] - c);
        const o = [0, 1, 2].map((k) => C[k] + n[k] * h[k] - (du[k] * w) / 2 - (dv[k] * hh) / 2);
        this.face(mat, o, du, dv, w, hh, seed);
      }
    if (c <= 0) return;
    this.use(mat, 1, 1, seed);
    this.aux = 1;
    const V = (p, n, t) => this.v(C[0] + p[0], C[1] + p[1], C[2] + p[2], n[0], n[1], n[2], 0, 0.5, t[0], t[1], t[2]);
    for (let a = 0; a < 3; a++) {
      const i = (a + 1) % 3,
        j = (a + 2) % 3;
      for (const si of [-1, 1])
        for (const sj of [-1, 1]) {
          const t = [0, 0, 0];
          t[a] = 1;
          const n1 = [0, 0, 0],
            n2 = [0, 0, 0];
          n1[i] = si;
          n2[j] = sj;
          const nm1 = norm(add(mul(n1, 0.8), mul(n2, 0.45))),
            nm2 = norm(add(mul(n2, 0.8), mul(n1, 0.45)));
          const p = (e, k) => {
            const q = [0, 0, 0];
            q[a] = e * (h[a] - c);
            q[i] = si * (k ? h[i] - c : h[i]);
            q[j] = sj * (k ? h[j] : h[j] - c);
            return q;
          };
          const A = V(p(-1, 0), nm1, t),
            B = V(p(1, 0), nm1, t),
            Cc = V(p(1, 1), nm2, t),
            D = V(p(-1, 1), nm2, t);
          if (si * sj > 0) this.quad(A, D, Cc, B);
          else this.quad(A, B, Cc, D);
        }
    }
    for (const sx_ of [-1, 1])
      for (const sy_ of [-1, 1])
        for (const sz_ of [-1, 1]) {
          const n = norm([sx_, sy_, sz_]),
            t = perp(n);
          const A = V([sx_ * h[0], sy_ * (h[1] - c), sz_ * (h[2] - c)], n, t),
            B = V([sx_ * (h[0] - c), sy_ * h[1], sz_ * (h[2] - c)], n, t),
            Cc = V([sx_ * (h[0] - c), sy_ * (h[1] - c), sz_ * h[2]], n, t);
          if (sx_ * sy_ * sz_ > 0) this.tri(A, B, Cc);
          else this.tri(A, Cc, B);
        }
  }
  bb(mat, x0, y0, z0, x1, y1, z1, ch) {
    this.box(
      mat,
      Math.abs(x1 - x0),
      Math.abs(y1 - y0),
      Math.abs(z1 - z0),
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      (z0 + z1) / 2,
      ch,
    );
  }
  lathe(mat, prof, seg = 24, o = {}) {
    seg = o.exact ? seg : this.seg(seg);
    const a0 = o.a0 ?? 0,
      a1 = o.a1 ?? TAU,
      crease = Math.cos(o.crease ?? 0.6),
      seed = o.seed ?? this.r();
    let rmax = 0;
    for (const p of prof) rmax = Math.max(rmax, p[0]);
    const circ = rmax * (a1 - a0);
    const N = [],
      L = [0];
    for (let i = 0; i < prof.length - 1; i++) {
      const dr = prof[i + 1][0] - prof[i][0],
        dy = prof[i + 1][1] - prof[i][1],
        l = Math.hypot(dr, dy) || 1e-9;
      N.push([dy / l, -dr / l]);
      L.push(L[i] + l);
    }
    const tot = L[L.length - 1];
    this.use(mat, o.noEdge ? 0 : circ, o.noEdge ? 0 : tot, seed);
    const vn = (i, k) => {
      const j = k ? i + 1 : i - 1;
      if (j < 0 || j >= N.length) return N[i];
      if (N[i][0] * N[j][0] + N[i][1] * N[j][1] < crease) return N[i];
      const x = N[i][0] + N[j][0],
        y = N[i][1] + N[j][1],
        l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    };
    const swap = o.axial;
    if (swap && !o.noEdge) {
      this.ew = tot;
      this.eh = circ;
    }
    for (let i = 0; i < N.length; i++) {
      if (L[i + 1] - L[i] < 1e-7) continue;
      const base = this.nv,
        n0 = vn(i, 0),
        n1 = vn(i, 1);
      for (let s = 0; s <= seg; s++) {
        const a = a0 + ((a1 - a0) * s) / seg,
          ca = Math.cos(a),
          sa = Math.sin(a),
          u = (circ * s) / seg;
        for (let k = 0; k < 2; k++) {
          const [r, y] = prof[i + k],
            n = k ? n1 : n0,
            v = L[i + k];
          if (o.ao) this.ao = o.ao(i + k);
          if (swap) this.v(r * ca, y, r * sa, n[0] * ca, n[1], n[0] * sa, v, u, -n[1] * ca, n[0], -n[1] * sa);
          else this.v(r * ca, y, r * sa, n[0] * ca, n[1], n[0] * sa, u, v, -sa, 0, ca);
        }
      }
      for (let s = 0; s < seg; s++) {
        const q = base + s * 2;
        this.quad(q, q + 1, q + 3, q + 2);
      }
    }
  }
  cyl(mat, r, y0, y1, seg, o = {}) {
    seg = seg || clamp(Math.round(10 + r * 160), 8, 64);
    const c = o.ch ?? (this.lod || this.mid || r < 0.01 ? 0 : Math.min(0.004, r * 0.12, (y1 - y0) * 0.2)),
      r1 = o.r1 ?? r;
    const P = [];
    if (o.caps !== false) P.push([0, y0]);
    if (c > 0) P.push([r - c, y0], [r, y0 + c], [r1 - (r1 - r) * 0, y1 - c], [r1 - c, y1]);
    else P.push([r, y0], [r1, y1]);
    if (o.caps !== false) P.push([0, y1]);
    this.lathe(mat, P, seg, o);
  }
  rod(mat, a, b, r, seg, o) {
    const d = sub(b, a),
      l = len(d);
    if (l < 1e-6) return;
    this.at(frameY(d, a), () => this.cyl(mat, r, 0, l, seg, o));
  }
  c(mat, ax, r, l, x, y, z, seg, o) {
    const R = ax === 'x' ? RZ(-PI / 2) : ax === 'z' ? RX(PI / 2) : ax === 'y' ? I4() : frameY(ax);
    this.at(mm(T(x, y, z), R), () => this.cyl(mat, r, -l / 2, l / 2, seg, o));
  }
  ring(mat, ri, ro, y0, y1, seg = 32) {
    this.lathe(
      mat,
      [
        [ri, y0],
        [ro, y0],
        [ro, y1],
        [ri, y1],
        [ri, y0],
      ],
      seg,
    );
  }
  torus(mat, R, r, seg = 32, sides = 8, a0 = 0, a1 = TAU) {
    const P = [];
    sides = this.seg(sides);
    for (let i = 0; i <= sides; i++) {
      const t = -PI / 2 + (i / sides) * TAU;
      P.push([R + r * Math.cos(t), r * Math.sin(t)]);
    }
    this.lathe(mat, P, seg, { a0, a1, crease: 1.5, noEdge: true });
  }
  ball(mat, c, r, seg = 16, sy = 1) {
    const P = [],
      n = Math.max(4, this.seg(seg) >> 1);
    for (let i = 0; i <= n; i++) {
      const t = -PI / 2 + (i / n) * PI;
      P.push([r * Math.cos(t), r * sy * Math.sin(t)]);
    }
    this.at(T(c), () => this.lathe(mat, P, seg, { crease: 1.5, noEdge: true }));
  }
  tube(mat, path, r, sides = 8, o = {}) {
    sides = this.seg(sides);
    const n = path.length;
    if (n < 2) return;
    const F = frames(path, o.up),
      L = F.L[n - 1],
      R = typeof r === 'function' ? r : () => r,
      r0 = R(0, 0),
      circ = TAU * r0;
    this.use(mat, o.noEdge ? 0 : L, circ, o.seed);
    if (o.noEdge) this.eh = 0;
    const base = this.nv;
    for (let i = 0; i < n; i++) {
      const p = path[i],
        t = F.t[i],
        nn = F.n[i],
        b = F.b[i],
        rr = R(F.L[i], F.L[i] / (L || 1));
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * TAU,
          ca = Math.cos(a),
          sa = Math.sin(a);
        const nx = nn[0] * ca + b[0] * sa,
          ny = nn[1] * ca + b[1] * sa,
          nz = nn[2] * ca + b[2] * sa;
        this.v(
          p[0] + nx * rr,
          p[1] + ny * rr,
          p[2] + nz * rr,
          nx,
          ny,
          nz,
          F.L[i],
          (circ * s) / sides,
          t[0],
          t[1],
          t[2],
        );
      }
    }
    const W = sides + 1;
    for (let i = 0; i < n - 1; i++)
      for (let s = 0; s < sides; s++) {
        const q = base + i * W + s;
        this.quad(q, q + 1, q + W + 1, q + W);
      }
    if (o.caps !== false)
      for (const e of [0, n - 1]) {
        const p = path[e],
          t = mul(F.t[e], e ? 1 : -1),
          nn = F.n[e],
          b = F.b[e],
          rr = R(F.L[e], e ? 1 : 0),
          c0 = this.v(p[0], p[1], p[2], t[0], t[1], t[2], L / 2, circ / 2, nn[0], nn[1], nn[2]);
        for (let s = 0; s <= sides; s++) {
          const a = (s / sides) * TAU,
            ca = Math.cos(a),
            sa = Math.sin(a);
          this.v(
            p[0] + (nn[0] * ca + b[0] * sa) * rr,
            p[1] + (nn[1] * ca + b[1] * sa) * rr,
            p[2] + (nn[2] * ca + b[2] * sa) * rr,
            t[0],
            t[1],
            t[2],
            L / 2 + ca * rr,
            circ / 2 + sa * rr,
            nn[0],
            nn[1],
            nn[2],
          );
        }
        for (let s = 0; s < sides; s++) e ? this.tri(c0, c0 + 1 + s, c0 + 2 + s) : this.tri(c0, c0 + 2 + s, c0 + 1 + s);
      }
  }
  pipe(mat, pts, r, bend = r * 3, sides = 10, o) {
    this.tube(mat, fillet(pts, bend, this.lod ? 2 : this.mid ? 3 : 5), r, sides, o);
  }
  sweep(mat, path, sec, o = {}) {
    const n = path.length,
      F = frames(path, o.up, o.fixed),
      L = F.L[n - 1],
      seed = o.seed ?? this.r(),
      k = sec.length;
    const closed = o.closed !== false;
    for (let e = 0; e < (closed ? k : k - 1); e++) {
      const p = sec[e],
        q = sec[(e + 1) % k],
        ex = q[0] - p[0],
        ey = q[1] - p[1],
        w = Math.hypot(ex, ey);
      if (w < 1e-7) continue;
      const nx = ey / w,
        ny = -ex / w;
      this.use(mat, L, w, seed);
      const base = this.nv;
      for (let i = 0; i < n; i++) {
        const P = path[i],
          s = F.b[i],
          u = F.n[i],
          t = F.t[i],
          sc = o.scale ? o.scale(F.L[i] / L) : 1;
        const N = [s[0] * nx + u[0] * ny, s[1] * nx + u[1] * ny, s[2] * nx + u[2] * ny];
        for (const [c, v] of [
          [p, 0],
          [q, w],
        ])
          this.v(
            P[0] + (s[0] * c[0] + u[0] * c[1]) * sc,
            P[1] + (s[1] * c[0] + u[1] * c[1]) * sc,
            P[2] + (s[2] * c[0] + u[2] * c[1]) * sc,
            N[0],
            N[1],
            N[2],
            F.L[i],
            v,
            t[0],
            t[1],
            t[2],
          );
      }
      for (let i = 0; i < n - 1; i++) {
        const a = base + i * 2;
        this.quad(a, a + 2, a + 3, a + 1);
      }
    }
    if (o.caps !== false && closed)
      for (const e of [0, n - 1]) {
        const P = path[e],
          s = F.b[e],
          u = F.n[e],
          sc = o.scale ? o.scale(e ? 1 : 0) : 1;
        this.ngon(
          mat,
          sec.map((c) => [c[0] * sc, c[1] * sc]),
          (c) => [P[0] + s[0] * c[0] + u[0] * c[1], P[1] + s[1] * c[0] + u[1] * c[1], P[2] + s[2] * c[0] + u[2] * c[1]],
          mul(F.t[e], e ? 1 : -1),
          s,
          seed,
        );
      }
  }
  beam(mat, a, b, w, h = w, up = Y, ch) {
    const c = ch ?? Math.min(0.005, Math.min(w, h) * 0.15);
    this.sweep(mat, [a, b], rect(w, h, this.lod || this.mid ? 0 : c), { up });
  }
  ngon(mat, pts, map, n, t, seed) {
    let u0 = 1e9,
      v0 = 1e9,
      u1 = -1e9,
      v1 = -1e9;
    for (const [u, v] of pts) {
      u0 = Math.min(u0, u);
      v0 = Math.min(v0, v);
      u1 = Math.max(u1, u);
      v1 = Math.max(v1, v);
    }
    this.use(mat, u1 - u0, v1 - v0, seed);
    const base = this.nv,
      P = pts.map(map);
    P.forEach((p, i) => this.v(p[0], p[1], p[2], n[0], n[1], n[2], pts[i][0] - u0, pts[i][1] - v0, t[0], t[1], t[2]));
    const tr = triangulate(pts);
    for (let i = 0; i < tr.length; i += 3) {
      const a = tr[i],
        b = tr[i + 1],
        c = tr[i + 2];
      if (dot(cross(sub(P[b], P[a]), sub(P[c], P[a])), n) < 0) this.tri(base + a, base + c, base + b);
      else this.tri(base + a, base + b, base + c);
    }
  }
  plate(mat, pts, z0, z1, bev = 0) {
    pts = ccw(pts);
    const seed = this.r(),
      k = pts.length;
    if (this.lod) bev = 0;
    bev = Math.min(bev, (z1 - z0) * 0.45);
    const zt = z1 - bev;
    let inner = pts;
    if (bev > 0) inner = inset(pts, bev);
    this.ngon(mat, inner, (c) => [c[0], c[1], z1], Z, X, seed);
    this.ngon(mat, pts, (c) => [c[0], c[1], z0], [0, 0, -1], X, seed);
    const en = pts.map((p, i) => {
      const q = pts[(i + 1) % k],
        l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, l];
    });
    let acc = 0;
    const tot = en.reduce((s, e) => s + e[2], 0);
    this.use(mat, tot, zt - z0, seed);
    for (let i = 0; i < k; i++) {
      const j = (i + 1) % k,
        e = en[i],
        pe = en[(i + k - 1) % k],
        ne = en[j];
      const sm = (o) => (e[0] * o[0] + e[1] * o[1] > 0.8 ? norm([e[0] + o[0], e[1] + o[1], 0]) : e);
      const n0 = sm(pe),
        n1 = sm(ne),
        t = [-e[1], e[0], 0],
        p = pts[i],
        q = pts[j];
      const a = this.v(p[0], p[1], z0, n0[0], n0[1], 0, acc, 0, ...t),
        b = this.v(q[0], q[1], z0, n1[0], n1[1], 0, acc + e[2], 0, ...t);
      const c = this.v(q[0], q[1], zt, n1[0], n1[1], 0, acc + e[2], zt - z0, ...t),
        d = this.v(p[0], p[1], zt, n0[0], n0[1], 0, acc, zt - z0, ...t);
      this.quad(a, b, c, d);
      acc += e[2];
    }
    if (bev > 0) {
      this.use(mat, 1, 1, seed);
      this.aux = 1;
      for (let i = 0; i < k; i++) {
        const j = (i + 1) % k,
          e = en[i],
          t = [-e[1], e[0], 0],
          p = pts[i],
          q = pts[j],
          pi = inner[i],
          qi = inner[j];
        const a = this.v(p[0], p[1], zt, e[0], e[1], 0.6, 0, 0.5, ...t),
          b = this.v(q[0], q[1], zt, e[0], e[1], 0.6, 0, 0.5, ...t);
        const c = this.v(qi[0], qi[1], z1, e[0] * 0.6, e[1] * 0.6, 1, 0, 0.5, ...t),
          d = this.v(pi[0], pi[1], z1, e[0] * 0.6, e[1] * 0.6, 1, 0, 0.5, ...t);
        this.quad(a, b, c, d);
      }
    }
  }
  grid(mat, ni, nj, fn, o = {}) {
    const G = [];
    for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) G.push(fn(i, j));
    this.use(mat, o.ew ?? 0, o.eh ?? 0, o.seed);
    const base = this.nv,
      W = ni + 1,
      sg = o.flip ? -1 : 1;
    const at = (i, j) => G[clamp(j, 0, nj) * W + (o.wrap ? (i + ni) % ni : clamp(i, 0, ni))];
    for (let j = 0; j <= nj; j++)
      for (let i = 0; i <= ni; i++) {
        const p = G[j * W + i];
        let du = sub(at(i + 1, j), at(i - 1, j)),
          dv = sub(at(i, j + 1), at(i, j - 1));
        if (len(du) < 1e-9) du = sub(at(i + 1, j === nj ? j - 1 : j + 1), at(i - 1, j === nj ? j - 1 : j + 1));
        const n = p[7] || mul(norm(cross(du, dv)), sg);
        this.ao = p[5] ?? 1;
        this.aux = p[6] ?? 0;
        this.v(p[0], p[1], p[2], n[0], n[1], n[2], p[3], p[4], du[0], du[1], du[2]);
      }
    for (let j = 0; j < nj; j++)
      for (let i = 0; i < ni; i++) {
        if (o.skip && o.skip(i, j)) continue;
        const a = base + j * W + i;
        if (o.flip) this.quad(a, a + W, a + W + 1, a + 1);
        else this.quad(a, a + 1, a + W + 1, a + W);
      }
  }
  strap(mat, path, w, up, th = 0.003, o = {}) {
    const n = path.length;
    if (n < 2) return;
    const L = [0];
    for (let i = 1; i < n; i++) L.push(L[i - 1] + dist(path[i], path[i - 1]));
    const tot = L[n - 1];
    this.use(mat, tot, w, o.seed);
    const rows = [];
    for (let i = 0; i < n; i++) {
      const t = norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]));
      let u = typeof up === 'function' ? up(i, path[i]) : up;
      const s = norm(cross(u, t));
      u = cross(t, s);
      rows.push({ p: path[i], t, u, s });
    }
    const emit = (off, sg) => {
      const base = this.nv;
      rows.forEach((r, i) => {
        for (const e of [-1, 1]) {
          const p = madd(madd(r.p, r.s, (e * w) / 2), r.u, off);
          this.v(p[0], p[1], p[2], r.u[0] * sg, r.u[1] * sg, r.u[2] * sg, L[i], ((e + 1) / 2) * w, ...r.t);
        }
      });
      for (let i = 0; i < n - 1; i++) {
        const a = base + i * 2;
        sg > 0 ? this.quad(a, a + 2, a + 3, a + 1) : this.quad(a, a + 1, a + 3, a + 2);
      }
    };
    emit(th / 2, 1);
    if (o.both !== false) emit(-th / 2, -1);
    if (th > 0.0015 && this.fine)
      for (const e of [-1, 1]) {
        const base = this.nv;
        rows.forEach((r, i) => {
          for (const k of [-1, 1]) {
            const p = madd(madd(r.p, r.s, (e * w) / 2), r.u, (k * th) / 2);
            this.v(p[0], p[1], p[2], r.s[0] * e, r.s[1] * e, r.s[2] * e, L[i], 0.001, ...r.t);
          }
        });
        for (let i = 0; i < n - 1; i++) {
          const a = base + i * 2;
          e > 0 ? this.quad(a, a + 2, a + 3, a + 1) : this.quad(a, a + 1, a + 3, a + 2);
        }
      }
  }
  arc(mat, sec, a0, a1, o = {}) {
    sec = ccw(sec);
    const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (o.step || (this.lod ? 7.5 : 3))));
    const path = [];
    for (let i = 0; i <= n; i++) path.push(azp(lerp(a0, a1, i / n), 1, 0));
    const seed = o.seed ?? this.r(),
      k = sec.length;
    let rm = 0;
    for (const p of sec) rm += p[0] / k;
    const L = Math.abs(a1 - a0) * D2R * rm;
    for (let e = 0; e < k; e++) {
      const p = sec[e],
        q = sec[(e + 1) % k],
        er = q[0] - p[0],
        ey = q[1] - p[1],
        w = Math.hypot(er, ey);
      if (w < 1e-7) continue;
      const nr = ey / w,
        ny = -er / w;
      this.use(mat, L, w, seed);
      const base = this.nv;
      for (let i = 0; i <= n; i++) {
        const a = lerp(a0, a1, i / n) * D2R,
          s = Math.sin(a),
          c = Math.cos(a),
          u = (L * i) / n;
        this.v(p[0] * s, p[1], p[0] * c, nr * s, ny, nr * c, u, 0, c, 0, -s);
        this.v(q[0] * s, q[1], q[0] * c, nr * s, ny, nr * c, u, w, c, 0, -s);
      }
      for (let i = 0; i < n; i++) {
        const b = base + i * 2;
        this.quad(b, b + 2, b + 3, b + 1);
      }
    }
    if (o.caps !== false && Math.abs(a1 - a0) < 359.9)
      for (const [d, sg] of [
        [a0, -1],
        [a1, 1],
      ]) {
        const a = d * D2R,
          s = Math.sin(a),
          c = Math.cos(a);
        this.ngon(mat, sec, (q) => [q[0] * s, q[1], q[0] * c], [c * sg, 0, -s * sg], [s, 0, c], seed);
      }
  }
  data() {
    const __memInU = this.u.slice(0, this.nv * VS);
    return {
      f: new Float32Array(__memInU.buffer, __memInU.byteOffset, __memInU.length),
      u: __memInU,
      idx: this.idx.slice(0, this.ni - (this.ni % 3)),
      nv: this.nv,
    };
  }
}

export function frames(path, up, fixed) {
  const n = path.length,
    t = [],
    nn = [],
    b = [],
    L = [0];
  for (let i = 0; i < n; i++) {
    t.push(norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)])));
    if (i) L.push(L[i - 1] + dist(path[i], path[i - 1]));
  }
  let u = up || (Math.abs(t[0][1]) < 0.9 ? Y : X);
  if (Math.abs(dot(norm(u), t[0])) > 0.99) u = perp(t[0]);
  for (let i = 0; i < n; i++) {
    let s = cross(t[i], u);
    if (len(s) < 1e-5) s = i ? b[i - 1] : perp(t[i]);
    s = norm(s);
    const v = cross(s, t[i]);
    nn.push(v);
    b.push(s);
    if (!fixed && !up) u = v;
    else if (!fixed) u = v;
  }
  return { t, n: nn, b, L };
}
export function rect(w, h, c = 0) {
  const x = w / 2,
    y = h / 2;
  return c > 0
    ? [
        [-x + c, -y],
        [x - c, -y],
        [x, -y + c],
        [x, y - c],
        [x - c, y],
        [-x + c, y],
        [-x, y - c],
        [-x, -y + c],
      ]
    : [
        [-x, -y],
        [x, -y],
        [x, y],
        [-x, y],
      ];
}
export function rrect(w, h, r, n = 4, cx = 0, cy = 0) {
  const o = [],
    x = w / 2 - r,
    y = h / 2 - r;
  [
    [x, -y, -PI / 2],
    [x, y, 0],
    [-x, y, PI / 2],
    [-x, -y, PI],
  ].forEach(([a, b, t]) => {
    for (let i = 0; i <= n; i++) {
      const q = t + ((i / n) * PI) / 2;
      o.push([cx + a + r * Math.cos(q), cy + b + r * Math.sin(q)]);
    }
  });
  return o;
}
export const circle = (r, n = 24, cx = 0, cy = 0) =>
  Array.from({ length: n }, (_, i) => [cx + r * Math.cos((i / n) * TAU), cy + r * Math.sin((i / n) * TAU)]);
const area = (p) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    a += p[i][0] * q[1] - q[0] * p[i][1];
  }
  return a / 2;
};
export const ccw = (p) => (area(p) < 0 ? p.slice().reverse() : p);
export function inset(p, d) {
  const k = p.length;
  return p.map((q, i) => {
    const a = p[(i + k - 1) % k],
      b = p[(i + 1) % k];
    let e1 = [q[0] - a[0], q[1] - a[1]],
      e2 = [b[0] - q[0], b[1] - q[1]];
    const l1 = Math.hypot(...e1) || 1,
      l2 = Math.hypot(...e2) || 1;
    const n1 = [-e1[1] / l1, e1[0] / l1],
      n2 = [-e2[1] / l2, e2[0] / l2];
    let m = [n1[0] + n2[0], n1[1] + n2[1]];
    const l = Math.hypot(...m) || 1;
    m = [m[0] / l, m[1] / l];
    const s = d / Math.max(0.4, m[0] * n1[0] + m[1] * n1[1]);
    return [q[0] + m[0] * s, q[1] + m[1] * s];
  });
}
export function triangulate(P) {
  const n = P.length,
    out = [];
  if (n < 3) return out;
  if (n === 3) return [0, 1, 2];
  const sg = area(P) < 0 ? -1 : 1,
    idx = P.map((_, i) => i);
  const cr = (a, b, c) => ((P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0])) * sg;
  let convex = true;
  for (let i = 0; i < n; i++)
    if (cr(i, (i + 1) % n, (i + 2) % n) < -1e-12) {
      convex = false;
      break;
    }
  if (convex) {
    for (let i = 1; i < n - 1; i++) out.push(0, i, i + 1);
    return out;
  }
  let guard = 0;
  while (idx.length > 3 && guard++ < n * n) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length],
        b = idx[i],
        c = idx[(i + 1) % idx.length];
      if (cr(a, b, c) <= 1e-12) continue;
      let ok = true;
      for (const q of idx)
        if (q !== a && q !== b && q !== c && cr(a, b, q) >= 0 && cr(b, c, q) >= 0 && cr(c, a, q) >= 0) {
          ok = false;
          break;
        }
      if (!ok) continue;
      out.push(a, b, c);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  for (let i = 1; i < idx.length - 1; i++) out.push(idx[0], idx[i], idx[i + 1]);
  return out;
}
export function fillet(pts, r, n = 5) {
  if (pts.length < 3 || r <= 0) return pts;
  const o = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1],
      b = pts[i],
      c = pts[i + 1],
      l1 = dist(a, b),
      l2 = dist(b, c),
      d = Math.min(r, l1 * 0.5, l2 * 0.5);
    const p = lerp3(b, a, d / (l1 || 1)),
      q = lerp3(b, c, d / (l2 || 1));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      o.push(lerp3(lerp3(p, b, t), lerp3(b, q, t), t));
    }
  }
  o.push(pts[pts.length - 1]);
  return o;
}
export function bez(a, b, c, d, n = 12) {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      s = 1 - t;
    o.push([0, 1, 2].map((k) => s * s * s * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * c[k] + t * t * t * d[k]));
  }
  return o;
}
export function spline(P, n = 6) {
  const o = [];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[Math.max(0, i - 1)],
      b = P[i],
      c = P[i + 1],
      d = P[Math.min(P.length - 1, i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n,
        t2 = t * t,
        t3 = t2 * t;
      o.push(
        [0, 1, 2].map(
          (j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * t +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 +
              (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3),
        ),
      );
    }
  }
  o.push(P[P.length - 1]);
  return o;
}
