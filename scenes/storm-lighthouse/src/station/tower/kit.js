import { Geo, World, MAT, IDENT } from '../geo.js';
export { Geo, World, MAT, IDENT };
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function rng(seed = 1) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (a, b) => a + (b - a) * f();
  f.i = (n) => Math.floor(f() * n);
  f.pick = (a) => a[Math.floor(f() * a.length)];
  return f;
}
function h3(x, y, z) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h & 0xffff) / 65535;
}
export function noise(x, y, z = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = mix(h3(i, j, k), h3(i + 1, j, k), u),
    b = mix(h3(i, j + 1, k), h3(i + 1, j + 1, k), u);
  if (w === 0) return a;
  const c = mix(h3(i, j, k + 1), h3(i + 1, j, k + 1), u),
    d = mix(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u);
  return mix(mix(a, b, v), mix(c, d, v), w);
}
export function fbm(x, y, z = 0, o = 4) {
  let s = 0,
    a = 0.5,
    n = 0;
  for (let i = 0; i < o; i++) {
    s += a * noise(x, y, z);
    n += a;
    a *= 0.5;
    x = x * 2.03 + 17.1;
    y = y * 2.01 + 3.7;
    z = z * 2.07 + 9.3;
  }
  return s / n;
}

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

export const F = (X, Y, Z, o) => [X[0], Y[0], Z[0], o[0], X[1], Y[1], Z[1], o[1], X[2], Y[2], Z[2], o[2]];

export function rad(o, a, sx = 1, sy = 1, sz = 1) {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [s * sx, 0, c * sz, o[0], 0, sy, 0, o[1], -c * sx, 0, s * sz, o[2]];
}
export const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
export function cat(A, B) {
  if (!A) return B;
  if (!B) return A;
  const o = new Array(12);
  for (let r = 0; r < 12; r += 4) {
    o[r] = A[r] * B[0] + A[r + 1] * B[4] + A[r + 2] * B[8];
    o[r + 1] = A[r] * B[1] + A[r + 1] * B[5] + A[r + 2] * B[9];
    o[r + 2] = A[r] * B[2] + A[r + 1] * B[6] + A[r + 2] * B[10];
    o[r + 3] = A[r] * B[3] + A[r + 1] * B[7] + A[r + 2] * B[11] + A[r + 3];
  }
  return o;
}
export const rotX = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0];
};
export const rotY = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0];
};
export const rotZ = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0];
};

export function along(p, q, hint = [0, 0, 1]) {
  const Y = nrm(sub(q, p));
  let h = Math.abs(dot(Y, hint)) > 0.95 ? (Math.abs(Y[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]) : hint;
  const X = nrm(cross(Y, h)),
    Z = cross(X, Y);
  return F(X, Y, Z, p);
}

export class G extends Geo {
  constructor(cap = 8192) {
    super(cap);
    this.st = [];
  }
  w(wear, cav = this.cavity, ao = this.ao) {
    const c = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);
    this.wear = wear;
    this.cavity = cav;
    this.ao = ao;
    this.p0 = ((this.p0 & 0xffff) | (c(wear) << 16) | (c(cav) << 24)) >>> 0;
    this.p1 = ((this.p1 & 0xffffff) | (c(ao) << 24)) >>> 0;
    return this;
  }
  col(r, g, b) {
    const c = (x) => {
      x /= 2;
      return x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0;
    };
    this.tint = [r, g, b];
    this.p1 = ((this.p1 & 0xff000000) | c(r) | (c(g) << 8) | (c(b) << 16)) >>> 0;
    return this;
  }
  push(M) {
    this.st.push(this.xf);
    this.xf = cat(this.xf, M);
    return this;
  }
  pop() {
    this.xf = this.st.pop();
    return this;
  }
  at(M, fn) {
    this.push(M);
    fn(this);
    this.pop();
  }
}

export function quad4(g, a, b, c, d, hint) {
  let n = cross(sub(c, a), sub(d, b));
  if (hint && dot(n, hint) < 0) {
    const t = b;
    b = d;
    d = t;
    n = mul(n, -1);
  }
  const L = len(n);
  if (L < 1e-12) return;
  n = mul(n, 1 / L);
  const e1 = nrm(sub(b, a));
  const e2 = cross(n, e1);
  const V = (p) => {
    const r = sub(p, a);
    return g.v(p[0], p[1], p[2], n[0], n[1], n[2], dot(r, e1), dot(r, e2));
  };
  g.quad(V(a), V(b), V(c), V(d));
}
export function tri3(g, a, b, c, hint) {
  let n = cross(sub(b, a), sub(c, a));
  if (hint && dot(n, hint) < 0) {
    const t = b;
    b = c;
    c = t;
    n = mul(n, -1);
  }
  const e1 = nrm(sub(b, a)),
    e2 = nrm(cross(n, e1));
  const V = (p) => {
    const r = sub(p, a);
    return g.v(p[0], p[1], p[2], n[0], n[1], n[2], dot(r, e1), dot(r, e2));
  };
  g.tri(V(a), V(b), V(c));
}
export function poly(g, pts, hint) {
  for (let i = 1; i < pts.length - 1; i++) tri3(g, pts[0], pts[i], pts[i + 1], hint);
}

export function hexa(g, P, ch = 0.02, skip = 0, bevelWear = 0.75) {
  const ctr = P.reduce((s, p) => add(s, p), [0, 0, 0]).map((v) => v / 8);
  const w0 = g.wear,
    c0 = g.cavity,
    a0 = g.ao;
  const faces = [
    [0, 2, 6, 4],
    [1, 3, 7, 5],
    [0, 4, 5, 1],
    [2, 3, 7, 6],
    [0, 1, 3, 2],
    [4, 6, 7, 5],
  ];
  if (ch <= 0) {
    faces.forEach((f, i) => {
      if (skip & (1 << i)) return;
      const q = f.map((k) => P[k]);
      quad4(g, q[0], q[1], q[2], q[3], sub(q[0], ctr));
    });
    return;
  }
  const ins = [];
  for (let k = 0; k < 8; k++) {
    ins[k] = [];
    for (let ax = 0; ax < 3; ax++) {
      let p = P[k];
      for (let o = 0; o < 3; o++)
        if (o !== ax) {
          const d = sub(P[k ^ (1 << o)], P[k]);
          const l = len(d) || 1;
          p = mad(p, d, Math.min(ch, l * 0.3) / l);
        }
      ins[k][ax] = p;
    }
  }
  faces.forEach((f, i) => {
    if (skip & (1 << i)) return;
    const ax = i >> 1,
      q = f.map((k) => ins[k][ax]);
    quad4(g, q[0], q[1], q[2], q[3], sub(q[0], ctr));
  });
  g.w(Math.max(w0, bevelWear), c0, a0);
  for (let ax = 0; ax < 3; ax++) {
    const o1 = (ax + 1) % 3,
      o2 = (ax + 2) % 3;
    for (let b1 = 0; b1 < 2; b1++)
      for (let b2 = 0; b2 < 2; b2++) {
        if (skip & (1 << (o1 * 2 + b1)) || skip & (1 << (o2 * 2 + b2))) continue;
        const k = (b1 << o1) | (b2 << o2),
          k2 = k | (1 << ax);
        quad4(g, ins[k][o1], ins[k2][o1], ins[k2][o2], ins[k][o2], sub(P[k], ctr));
      }
  }
  for (let k = 0; k < 8; k++) {
    if (skip & (1 << (k & 1)) || skip & (1 << (2 + ((k >> 1) & 1))) || skip & (1 << (4 + ((k >> 2) & 1)))) continue;
    tri3(g, ins[k][0], ins[k][1], ins[k][2], sub(P[k], ctr));
  }
  g.w(w0, c0, a0);
}
export function cbox(g, x0, y0, z0, x1, y1, z1, ch = 0.02, skip = 0) {
  if (x0 > x1) [x0, x1] = [x1, x0];
  if (y0 > y1) [y0, y1] = [y1, y0];
  if (z0 > z1) [z0, z1] = [z1, z0];
  const P = [];
  for (let k = 0; k < 8; k++) P.push([k & 1 ? x1 : x0, k & 2 ? y1 : y0, k & 4 ? z1 : z0]);
  hexa(g, P, ch, skip);
}

export function beam(g, p, q, w, h = w, ch = 0, hint) {
  const L = len(sub(p, q));
  g.push(along(p, q, hint));
  cbox(g, -w / 2, 0, -h / 2, w / 2, L, h / 2, ch);
  g.pop();
}

export function lathe(g, prof, seg = 32, o = {}) {
  const a0 = o.a0 ?? 0,
    a1 = o.a1 ?? TAU,
    cx = o.x ?? 0,
    cz = o.z ?? 0,
    crease = Math.cos(o.crease ?? 0.6);
  const n = prof.length,
    sn = [];
  for (let i = 0; i < n - 1; i++) {
    const dr = prof[i + 1][0] - prof[i][0],
      dy = prof[i + 1][1] - prof[i][1],
      l = Math.hypot(dr, dy) || 1;
    sn.push([dy / l, -dr / l, l]);
  }
  let vacc = 0;
  const w0 = g.wear,
    c0 = g.cavity,
    ao0 = g.ao;
  const R = Math.max(...prof.map((p) => p[0])) || 1;
  const ring = (i, nn, v) => {
    const b = g.nv,
      p = prof[i];
    if (p.length > 2) g.w(p[3] ?? w0, p[2], p[4] ?? ao0);
    for (let s = 0; s <= seg; s++) {
      const t = a0 + ((a1 - a0) * s) / seg,
        c = Math.cos(t),
        z = Math.sin(t);
      let r = p[0];
      if (o.mod) r = o.mod(r, p[1], t);
      g.v(cx + c * r, p[1], cz + z * r, c * nn[0], nn[1], z * nn[0], t * R, v);
    }
    return b;
  };
  let prev = -1;
  for (let i = 0; i < n - 1; i++) {
    const N = sn[i];
    const A = prev >= 0 ? prev : ring(i, N, vacc);
    vacc += N[2];
    const nx = sn[i + 1];
    let B;
    prev = -1;
    if (nx && N[0] * nx[0] + N[1] * nx[1] > crease) {
      B = ring(i + 1, [(N[0] + nx[0]) / 2, (N[1] + nx[1]) / 2], vacc);
      prev = B;
    } else B = ring(i + 1, N, vacc);
    for (let s = 0; s < seg; s++) g.quad(A + s, B + s, B + s + 1, A + s + 1);
  }
  g.w(w0, c0, ao0);
}

export function rod(g, p, q, r0, r1 = r0, seg = 8, caps = false) {
  const d = sub(q, p),
    L = len(d);
  if (L < 1e-6) return;
  g.tube(p, q, r0, r1, seg);
  if (caps) {
    const M = along(p, q);
    g.push(M);
    const c0 = g.v(0, 0, 0, 0, -1, 0),
      c1 = g.v(0, L, 0, 0, 1, 0);
    const A = g.nv;
    for (let i = 0; i < seg; i++) {
      const t = (i / seg) * TAU;
      g.v(Math.cos(t) * r0, 0, Math.sin(t) * r0, 0, -1, 0);
    }
    const B = g.nv;
    for (let i = 0; i < seg; i++) {
      const t = (i / seg) * TAU;
      g.v(Math.cos(t) * r1, L, Math.sin(t) * r1, 0, 1, 0);
    }
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg;
      g.tri(c0, A + i, A + j);
      g.tri(c1, B + j, B + i);
    }
    g.pop();
  }
}
export function ball(g, c, r, seg = 10, sy = 1) {
  const prof = [],
    m = Math.max(4, seg >> 1);
  for (let i = 0; i <= m; i++) {
    const t = -Math.PI / 2 + (i / m) * Math.PI;
    prof.push([Math.max(0.0005, Math.cos(t) * r), c[1] + Math.sin(t) * r * sy]);
  }
  lathe(g, prof, seg, { x: c[0], z: c[2], crease: 1.5 });
}

export function sweep(g, path, sec, o = {}) {
  const n = path.length;
  if (n < 2) return;
  const seg = o.seg ?? 8;
  const circ = typeof sec !== 'object';
  const S = circ ? Array.from({ length: seg }, (_, i) => [Math.cos((i / seg) * TAU), Math.sin((i / seg) * TAU)]) : sec;
  const m = S.length,
    flat = !circ && !o.smooth;
  let up = o.up ?? [0, 1, 0];
  const tan = [];
  for (let i = 0; i < n; i++) tan.push(nrm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)])));
  if (Math.abs(dot(tan[0], up)) > 0.97) up = Math.abs(tan[0][0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
  let X = nrm(cross(tan[0], up));
  const fr = [];
  let acc = 0;
  const vs = [];
  for (let i = 0; i < n; i++) {
    const t = tan[i];
    X = nrm(mad(X, t, -dot(X, t)));
    fr.push([X, cross(X, t)]);
    if (i) acc += len(sub(path[i], path[i - 1]));
    vs.push(acc);
  }
  const rAt = (i) => (typeof sec === 'function' ? sec(i / (n - 1)) : circ ? sec : o.scale ? o.scale(i / (n - 1)) : 1);
  let area = 0;
  for (let k = 0; k < m; k++) {
    const a = S[k],
      b = S[(k + 1) % m];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const S2 = area < 0 ? [...S].reverse() : S;
  const sw = o.sway;
  const put = (i, s, nx, ny, u) => {
    const [A, B] = fr[i],
      r = rAt(i),
      p = path[i];
    if (sw) g.sway = sw(i / (n - 1));
    g.v(
      p[0] + (A[0] * s[0] + B[0] * s[1]) * r,
      p[1] + (A[1] * s[0] + B[1] * s[1]) * r,
      p[2] + (A[2] * s[0] + B[2] * s[1]) * r,
      A[0] * nx + B[0] * ny,
      A[1] * nx + B[1] * ny,
      A[2] * nx + B[2] * ny,
      u,
      vs[i],
    );
  };
  if (flat) {
    let u = 0;
    for (let k = 0; k < m; k++) {
      const a = S2[k],
        b = S2[(k + 1) % m],
        ex = b[0] - a[0],
        ey = b[1] - a[1],
        l = Math.hypot(ex, ey) || 1,
        nx = ey / l,
        ny = -ex / l;
      const base = g.nv;
      for (let i = 0; i < n; i++) {
        put(i, a, nx, ny, u);
        put(i, b, nx, ny, u + l);
      }
      for (let i = 0; i < n - 1; i++) {
        const q = base + i * 2;
        g.quad(q, q + 2, q + 3, q + 1);
      }
      u += l;
    }
  } else {
    const base = g.nv;
    const nsec = S2.map((s, k) => {
      if (circ) return s;
      const a = S2[(k + m - 1) % m],
        b = S2[(k + 1) % m];
      const ex = b[0] - a[0],
        ey = b[1] - a[1],
        l = Math.hypot(ex, ey) || 1;
      return [ey / l, -ex / l];
    });
    for (let i = 0; i < n; i++)
      for (let k = 0; k <= m; k++) {
        const q = k % m;
        put(i, S2[q], nsec[q][0], nsec[q][1], (k / m) * TAU * (circ ? rAt(i) : 0.1));
      }
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < m; k++) {
        const q = base + i * (m + 1) + k;
        g.quad(q, q + m + 1, q + m + 2, q + 1);
      }
  }
  if (o.caps)
    for (const i of [0, n - 1]) {
      const [A, B] = fr[i],
        r = rAt(i),
        hint = i ? tan[i] : mul(tan[i], -1);
      poly(
        g,
        S2.map((s) => mad(mad(path[i], A, s[0] * r), B, s[1] * r)),
        hint,
      );
    }
  if (sw) g.sway = 0;
}
export const rectSec = (w, h, c = 0) =>
  c
    ? [
        [-w / 2 + c, -h / 2],
        [w / 2 - c, -h / 2],
        [w / 2, -h / 2 + c],
        [w / 2, h / 2 - c],
        [w / 2 - c, h / 2],
        [-w / 2 + c, h / 2],
        [-w / 2, h / 2 - c],
        [-w / 2, -h / 2 + c],
      ]
    : [
        [-w / 2, -h / 2],
        [w / 2, -h / 2],
        [w / 2, h / 2],
        [-w / 2, h / 2],
      ];

export function earclip(P) {
  let A = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length];
    A += a[0] * b[1] - b[0] * a[1];
  }
  const idx = P.map((_, i) => i);
  if (A < 0) idx.reverse();
  const out = [];
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (idx.length > 3 && guard++ < 5000) {
    let done = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length],
        ib = idx[i],
        ic = idx[(i + 1) % idx.length];
      const a = P[ia],
        b = P[ib],
        c = P[ic];
      if (cr(a, b, c) <= 1e-10) continue;
      let inside = false;
      for (const j of idx) {
        if (j === ia || j === ib || j === ic) continue;
        const p = P[j];
        if (cr(a, b, p) >= 0 && cr(b, c, p) >= 0 && cr(c, a, p) >= 0) {
          inside = true;
          break;
        }
      }
      if (!inside) {
        out.push([ia, ib, ic]);
        idx.splice(i, 1);
        done = true;
        break;
      }
    }
    if (!done) break;
  }
  if (idx.length >= 3) for (let i = 1; i < idx.length - 1; i++) out.push([idx[0], idx[i], idx[i + 1]]);
  return { tris: out, ccw: A > 0 };
}
export function extrude(g, P, z0, z1, o = {}) {
  const { tris, ccw } = earclip(P);
  const ch = o.ch ?? 0;
  let Q = ccw ? P : [...P].reverse();
  const TR = ccw ? tris : earclip(Q).tris;
  let F1 = Q,
    zf = z1;
  if (ch > 0) {
    F1 = Q.map((p, i) => {
      const a = Q[(i + Q.length - 1) % Q.length],
        b = Q[(i + 1) % Q.length];
      let e1 = [p[0] - a[0], p[1] - a[1]],
        e2 = [b[0] - p[0], b[1] - p[1]];
      const l1 = Math.hypot(...e1) || 1,
        l2 = Math.hypot(...e2) || 1;
      e1 = [e1[0] / l1, e1[1] / l1];
      e2 = [e2[0] / l2, e2[1] / l2];
      const n1 = [-e1[1], e1[0]],
        n2 = [-e2[1], e2[0]];
      const k = ch / Math.max(0.5, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
      return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
    });
    zf = z1 - ch;
  }
  const cap = (R, z, s) => {
    const b = g.nv;
    for (const p of R) g.v(p[0], p[1], z, 0, 0, s, p[0], p[1]);
    for (const t of TR) s > 0 ? g.tri(b + t[0], b + t[1], b + t[2]) : g.tri(b + t[0], b + t[2], b + t[1]);
  };
  cap(F1, z1, 1);
  if (!o.noBack) cap(Q, z0, -1);
  const w0 = g.wear,
    c0 = g.cavity,
    a0 = g.ao;
  for (let i = 0; i < Q.length; i++) {
    const j = (i + 1) % Q.length,
      a = Q[i],
      b = Q[j];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      nx = (b[1] - a[1]) / L,
      ny = -(b[0] - a[0]) / L;
    g.quad(
      g.v(a[0], a[1], z0, nx, ny, 0, 0, 0),
      g.v(b[0], b[1], z0, nx, ny, 0, L, 0),
      g.v(b[0], b[1], zf, nx, ny, 0, L, zf - z0),
      g.v(a[0], a[1], zf, nx, ny, 0, 0, zf - z0),
    );
    if (ch > 0) {
      g.w(Math.max(w0, 0.75), c0, a0);
      const c = F1[i],
        d = F1[j];
      g.quad(
        g.v(a[0], a[1], zf, nx, ny, 1, 0, 0),
        g.v(b[0], b[1], zf, nx, ny, 1, L, 0),
        g.v(d[0], d[1], z1, nx, ny, 1, L, ch),
        g.v(c[0], c[1], z1, nx, ny, 1, 0, ch),
      );
      g.w(w0, c0, a0);
    }
  }
}

export function grid(g, ni, nj, f, o = {}) {
  const W = ni + 1,
    P = new Float64Array(W * (nj + 1) * 3),
    A = new Array(W * (nj + 1));
  for (let j = 0; j <= nj; j++)
    for (let i = 0; i <= ni; i++) {
      const r = f(i, j),
        k = j * W + i;
      P[k * 3] = r[0];
      P[k * 3 + 1] = r[1];
      P[k * 3 + 2] = r[2];
      A[k] = r;
    }
  const base = g.nv,
    s = o.flip ? -1 : 1,
    w0 = g.wear,
    c0 = g.cavity,
    a0 = g.ao;
  for (let j = 0; j <= nj; j++)
    for (let i = 0; i <= ni; i++) {
      let il = Math.max(0, i - 1),
        ir = Math.min(ni, i + 1);
      if (o.wrap) {
        il = (i + ni - 1) % ni;
        ir = (i + 1) % ni;
      }
      const a = (j * W + il) * 3,
        b = (j * W + ir) * 3,
        c = (Math.max(0, j - 1) * W + i) * 3,
        d = (Math.min(nj, j + 1) * W + i) * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[d] - P[c],
        vy = P[d + 1] - P[c + 1],
        vz = P[d + 2] - P[c + 2];
      const r = A[j * W + i],
        k = (j * W + i) * 3;
      if (r.length > 5) g.w(r[5], r[6], r[7]);
      if (r.length > 8) g.col(r[8], r[9], r[10]);
      g.v(
        P[k],
        P[k + 1],
        P[k + 2],
        s * (uy * vz - uz * vy),
        s * (uz * vx - ux * vz),
        s * (ux * vy - uy * vx),
        r[3],
        r[4],
      );
    }
  for (let j = 0; j < nj; j++)
    for (let i = 0; i < ni; i++) {
      if (o.skip && o.skip(i, j)) continue;
      const k = base + j * W + i;
      if (o.flip) g.quad(k, k + W, k + W + 1, k + 1);
      else g.quad(k, k + 1, k + W + 1, k + W);
    }
  g.w(w0, c0, a0);
  return base;
}

export class Bins {
  constructor() {
    this.m = new Map();
    this.blocks = 0;
  }
  add(proto, M, seed, wear, sway = 0) {
    let b = this.m.get(proto);
    if (!b) this.m.set(proto, (b = []));
    b.push({ m: M, seed, wear, sway });
  }
  flush(W) {
    for (const [p, l] of this.m) W.addInstanced(p.geo, l, p.flags);
  }
}
export function proto(name, build, flags = {}) {
  const geo = new G(1024);
  build(geo);
  return { geo, flags: { name, ...flags } };
}

export function ringPath(cx, y, cz, r, n = 64, a0 = 0, a1 = TAU) {
  const p = [];
  for (let i = 0; i <= n; i++) {
    const t = a0 + ((a1 - a0) * i) / n;
    p.push([cx + Math.cos(t) * r, y, cz + Math.sin(t) * r]);
  }
  return p;
}
export function hoop(g, cx, y, cz, r, tr, n = 64, seg = 6) {
  sweep(g, ringPath(cx, y, cz, r, n), tr, { seg });
}

export function spline(P, k = 6) {
  const o = [];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[Math.max(0, i - 1)],
      b = P[i],
      c = P[i + 1],
      d = P[Math.min(P.length - 1, i + 2)];
    for (let s = 0; s < k; s++) {
      const t = s / k;
      o.push(
        b.map(
          (_, q) =>
            0.5 *
            (2 * b[q] +
              (c[q] - a[q]) * t +
              (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t +
              (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t),
        ),
      );
    }
  }
  o.push(P[P.length - 1]);
  return o;
}

export function wrapOnto(dst, src, cx, cz, a, y0, rAt, rRef, maxSeg = 0.45) {
  const V = [];
  for (let i = 0; i < src.nv; i++) {
    const o = i * 8,
      q = i * 32 + 12;
    V.push([
      src.f[o],
      src.f[o + 1],
      src.f[o + 2],
      src.s[q] / 127,
      src.s[q + 1] / 127,
      src.s[q + 2] / 127,
      src.f[o + 4],
      src.f[o + 5],
      src.u[o + 6],
      src.u[o + 7],
    ]);
  }
  const map = new Int32Array(src.nv).fill(-1),
    xf = dst.xf;
  dst.xf = null;
  const emit = (v) => {
    const y = v[1] + y0,
      t = a - v[0] / rRef,
      r = rAt(y) + v[2],
      c = Math.cos(t),
      s = Math.sin(t),
      sl = clamp((rAt(y + 0.1) - rAt(y - 0.1)) / 0.2, -1.5, 1.5);
    dst.p0 = v[8];
    dst.p1 = v[9];
    return dst.v(cx + c * r, y, cz + s * r, s * v[3] + c * v[5], v[4] - sl * v[5], -c * v[3] + s * v[5], v[6], v[7]);
  };
  const id = (i) => (map[i] < 0 ? (map[i] = emit(V[i])) : map[i]);
  const mid = (A, B) => ({ v: A.v.map((x, k) => (k < 8 ? (x + B.v[k]) / 2 : x)), i: -1 });
  const I = (A) => (A.i < 0 ? (A.i = emit(A.v)) : A.i);
  const tri = (A, B, C, d) => {
    const lab = Math.abs(A.v[0] - B.v[0]) + Math.abs(A.v[1] - B.v[1]) * 0.25,
      lbc = Math.abs(B.v[0] - C.v[0]) + Math.abs(B.v[1] - C.v[1]) * 0.25,
      lca = Math.abs(C.v[0] - A.v[0]) + Math.abs(C.v[1] - A.v[1]) * 0.25;
    const m = Math.max(lab, lbc, lca);
    if (m <= maxSeg || d > 10) {
      dst.tri(I(A), I(B), I(C));
      return;
    }
    if (lbc === m) [A, B, C] = [B, C, A];
    else if (lca === m) [A, B, C] = [C, A, B];
    const M = mid(A, B);
    tri(A, M, C, d + 1);
    tri(M, B, C, d + 1);
  };
  for (let i = 0; i < src.ni; i += 3) {
    const [p, q, r] = [src.idx[i], src.idx[i + 1], src.idx[i + 2]];
    const A = { v: V[p], i: id(p) },
      B = { v: V[q], i: id(q) },
      C = { v: V[r], i: id(r) };
    tri(A, B, C, 0);
  }
  dst.xf = xf;
}
