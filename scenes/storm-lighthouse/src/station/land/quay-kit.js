import { Geo, World, MAT, IDENT } from '../geo.js';
export { Geo, World, MAT, IDENT };

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const TAU = Math.PI * 2;

export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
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
  f.i = (n) => Math.min(n - 1, (f() * n) | 0);
  f.g = () => (f() + f() + f() - 1.5) * 2;
  f.pick = (a) => a[f.i(a.length)];
  return f;
}
const P = new Float32Array(4096);
{
  const R = rng(77);
  for (let i = 0; i < 4096; i++) P[i] = R() * 2 - 1;
}
const H3 = (i, j, k) =>
  P[(Math.imul(i, 73) + Math.imul(j, 157) + Math.imul(k, 1139) + Math.imul(i ^ (k << 3), 11)) & 4095];

export function n3(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = H3(i, j, k),
    b = H3(i + 1, j, k),
    c = H3(i, j + 1, k),
    d = H3(i + 1, j + 1, k);
  const e = H3(i, j, k + 1),
    f = H3(i + 1, j, k + 1),
    g = H3(i, j + 1, k + 1),
    h = H3(i + 1, j + 1, k + 1);
  const p = a + (b - a) * u,
    q = c + (d - c) * u,
    r = e + (f - e) * u,
    s = g + (h - g) * u;
  const l = p + (q - p) * v,
    m = r + (s - r) * v;
  return l + (m - l) * w;
}
export const n2 = (x, y) => n3(x, y, 0.37);

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const u8 = (x) => (x <= 0 ? 0 : x >= 255 ? 255 : (x + 0.5) | 0);
export function attr(g, mat, seed, wear, cav, ao, t = [1, 1, 1]) {
  g.mat = mat;
  g.p0 = (mat | (u8(seed * 255) << 8) | (u8(wear * 255) << 16) | (u8(cav * 255) << 24)) >>> 0;
  g.p1 = (u8(t[0] * 127.5) | (u8(t[1] * 127.5) << 8) | (u8(t[2] * 127.5) << 16) | (u8(ao * 255) << 24)) >>> 0;
}
export function poly(g, pts, hint) {
  let n = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  n = norm(n);
  if (hint && dot(n, hint) < 0) {
    pts = pts.slice().reverse();
    n = mul(n, -1);
  }
  const ax = Math.abs(n[1]) > 0.7 ? 1 : Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2;
  const b = g.nv;
  for (const p of pts) g.v(p[0], p[1], p[2], n[0], n[1], n[2], ax === 0 ? p[2] : p[0], ax === 1 ? p[2] : p[1]);
  for (let i = 1; i < pts.length - 1; i++) g.tri(b, b + i, b + i + 1);
}

export function hexa(g, c, skipBottom = true) {
  const ctr = mul(c.reduce(add, [0, 0, 0]), 1 / 8);
  const F = [
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ];
  if (!skipBottom) F.push([0, 1, 2, 3]);
  for (const f of F) {
    const pts = f.map((i) => c[i]);
    poly(g, pts, sub(mul(pts.reduce(add, [0, 0, 0]), 0.25), ctr));
  }
}

export function segD(x, z, ax, az, bx, bz) {
  const dx = bx - ax,
    dz = bz - az,
    t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
  return [Math.hypot(x - ax - dx * t, z - az - dz * t), t];
}

export function put(g, x, y, z, nx, ny, nz, u, v, p0, p1, wear, cav, ao) {
  if (g.nv === g.cap) g._alloc(g.cap * 2);
  const i = g.nv++,
    o = i * 8,
    l = 127 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1),
    q = i * 32 + 12;
  g.f[o] = x;
  g.f[o + 1] = y;
  g.f[o + 2] = z;
  g.f[o + 4] = u;
  g.f[o + 5] = v;
  g.s[q] = Math.round(nx * l);
  g.s[q + 1] = Math.round(ny * l);
  g.s[q + 2] = Math.round(nz * l);
  g.s[q + 3] = 0;
  g.u[o + 6] = ((p0 & 0xffff) | (u8(wear * 255) << 16) | (u8(cav * 255) << 24)) >>> 0;
  g.u[o + 7] = ((p1 & 0xffffff) | (u8(ao * 255) << 24)) >>> 0;
  return i;
}
export const pack0 = (mat, seed) => (mat | (u8(seed * 255) << 8)) >>> 0;
export const pack1 = (r, g, b) => (u8(r * 127.5) | (u8(g * 127.5) << 8) | (u8(b * 127.5) << 16)) >>> 0;

export function shade(g, a, b, f) {
  const k = [1, 1, 1, 1];
  for (let i = a; i < b; i++) {
    const o = i * 8,
      q = i * 32;
    k[0] = k[1] = k[2] = k[3] = 1;
    f(g.f[o], g.f[o + 1], g.f[o + 2], k);
    for (let c = 0; c < 4; c++) g.b[q + 28 + c] = u8(g.b[q + 28 + c] * k[c]);
  }
}

export function bond(R, len, mean, vary = 0.3, header = 0.12) {
  if (len < mean * 1.35) return [len];
  const a = [];
  let s = 0;
  while (s < len - mean * 0.5) {
    const v = mean * (R() < header ? R.r(0.42, 0.62) : clamp(Math.exp(R.g() * vary * 1.1), 0.55, 2.1));
    a.push(v);
    s += v;
  }
  return a.map((v) => (v / s) * len);
}

export function outline(pts, outwardRight = true) {
  const n = pts.length,
    acc = [0],
    seg = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0],
      dz = pts[i + 1][1] - pts[i][1],
      l = Math.hypot(dx, dz);
    seg.push([dx / l, dz / l, l]);
    acc.push(acc[i] + l);
  }
  const sg = outwardRight ? 1 : -1,
    nrm = (t) => [-t[1] * sg, t[0] * sg];
  const mit = pts.map((_, i) => {
    const a = nrm(seg[Math.max(0, i - 1)]),
      b = nrm(seg[Math.min(n - 2, i)]);
    let x = a[0] + b[0],
      z = a[1] + b[1];
    const l = Math.hypot(x, z) || 1;
    x /= l;
    z /= l;
    const k = 1 / Math.max(0.5, x * a[0] + z * a[1]);
    return [x * k, z * k];
  });
  const L = acc[n - 1];
  const find = (s) => {
    let i = 0;
    while (i < n - 2 && acc[i + 1] < s) i++;
    return i;
  };
  const O = { L, pts, acc, seg };
  O.f = (s, off = 0) => {
    const i = find(s),
      t = seg[i],
      u = (s - acc[i]) / t[2],
      A = pts[i],
      B = pts[i + 1],
      m0 = mit[i],
      m1 = mit[i + 1];
    const uc = clamp(u),
      mx = mix(m0[0], m1[0], uc),
      mz = mix(m0[1], m1[1], uc);
    return {
      x: mix(A[0], B[0], u) + mx * off,
      z: mix(A[1], B[1], u) + mz * off,
      nx: -t[1] * sg,
      nz: t[0] * sg,
      tx: t[0],
      tz: t[1],
    };
  };
  O.p = (s, off, y) => {
    const f = O.f(s, off);
    return [f.x, y, f.z];
  };
  return O;
}

export function bar(g, path, r, seg = 6, caps = true) {
  const n = path.length;
  if (n < 2) return;
  const T = path.map((_, i) => norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)])));
  let X = norm(cross(T[0], Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
    acc = 0;
  const b = g.nv;
  for (let i = 0; i < n; i++) {
    X = norm(mad(X, T[i], -dot(X, T[i])));
    const Z = cross(X, T[i]);
    if (i) acc += len(sub(path[i], path[i - 1]));
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * TAU,
        c = Math.cos(a),
        s = Math.sin(a),
        N = [X[0] * c + Z[0] * s, X[1] * c + Z[1] * s, X[2] * c + Z[2] * s],
        p = path[i];
      g.v(p[0] + N[0] * r, p[1] + N[1] * r, p[2] + N[2] * r, N[0], N[1], N[2], a * r, acc);
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < seg; k++) {
      const q = b + i * (seg + 1) + k;
      g.quad(q, q + seg + 1, q + seg + 2, q + 1);
    }
  if (caps)
    for (const [i, d] of [
      [0, -1],
      [n - 1, 1],
    ]) {
      const ring = [];
      for (let k = 0; k < seg; k++) {
        const o = (b + i * (seg + 1) + k) * 8;
        ring.push([g.f[o], g.f[o + 1], g.f[o + 2]]);
      }
      poly(g, ring, mul(T[i], d));
    }
}

export function cubeHull(e = 1) {
  const V = (i, j, k) => [(i ? 1 : -1) * e, (j ? 1 : -1) * e, (k ? 1 : -1) * e];
  return [
    { n: [0, 1, 0], pts: [V(0, 1, 1), V(1, 1, 1), V(1, 1, 0), V(0, 1, 0)] },
    { n: [0, -1, 0], pts: [V(0, 0, 0), V(1, 0, 0), V(1, 0, 1), V(0, 0, 1)] },
    { n: [1, 0, 0], pts: [V(1, 0, 1), V(1, 0, 0), V(1, 1, 0), V(1, 1, 1)] },
    { n: [-1, 0, 0], pts: [V(0, 0, 0), V(0, 0, 1), V(0, 1, 1), V(0, 1, 0)] },
    { n: [0, 0, 1], pts: [V(0, 0, 1), V(1, 0, 1), V(1, 1, 1), V(0, 1, 1)] },
    { n: [0, 0, -1], pts: [V(1, 0, 0), V(0, 0, 0), V(0, 1, 0), V(1, 1, 0)] },
  ];
}

export function clip(H, n, d, tag) {
  n = norm(n);
  const out = [],
    cap = [];
  for (const f of H) {
    const res = [],
      m = f.pts.length;
    for (let i = 0; i < m; i++) {
      const a = f.pts[i],
        b = f.pts[(i + 1) % m],
        da = dot(a, n) - d,
        db = dot(b, n) - d;
      if (da <= 0) res.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const p = lerp3(a, b, da / (da - db));
        res.push(p);
        if (!cap.some((q) => len(sub(q, p)) < 1e-5)) cap.push(p);
      } else if (da === 0 && !cap.some((q) => len(sub(q, a)) < 1e-5)) cap.push(a);
    }
    if (res.length >= 3) out.push({ ...f, pts: res });
  }
  if (cap.length >= 3) {
    const c = mul(cap.reduce(add, [0, 0, 0]), 1 / cap.length);
    const u = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
      v = cross(n, u);
    cap.sort(
      (p, q) => Math.atan2(dot(sub(p, c), v), dot(sub(p, c), u)) - Math.atan2(dot(sub(q, c), v), dot(sub(q, c), u)),
    );
    out.push({ n, pts: cap, tag });
  }
  return out;
}
