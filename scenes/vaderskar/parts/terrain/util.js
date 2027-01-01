export const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
export function hash(i, j, s = 0) {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function vnoise(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hash(i, j, s),
    b = hash(i + 1, j, s),
    c = hash(i, j + 1, s),
    d = hash(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function boxBlur(src, n, r, it = 2) {
  r = Math.max(1, Math.round(r));
  let a = Float32Array.from(src);
  const b = new Float32Array(n * n),
    k = 1 / (2 * r + 1);
  for (let q = 0; q < it; q++) {
    for (let y = 0; y < n; y++) {
      const o = y * n;
      let s = 0;
      for (let x = -r; x <= r; x++) s += a[o + clamp(x, 0, n - 1)];
      for (let x = 0; x < n; x++) {
        b[o + x] = s * k;
        s += a[o + Math.min(n - 1, x + r + 1)] - a[o + Math.max(0, x - r)];
      }
    }
    const acc = new Float64Array(n);
    for (let y = -r; y <= r; y++) {
      const o = clamp(y, 0, n - 1) * n;
      for (let x = 0; x < n; x++) acc[x] += b[o + x];
    }
    for (let y = 0; y < n; y++) {
      const o = y * n,
        p = Math.min(n - 1, y + r + 1) * n,
        m = Math.max(0, y - r) * n;
      for (let x = 0; x < n; x++) {
        a[o + x] = acc[x] * k;
        acc[x] += b[p + x] - b[m + x];
      }
    }
  }
  return a;
}

export function camBasis(v) {
  const P = v.position;
  let f = [v.target[0] - P[0], v.target[1] - P[1], v.target[2] - P[2]];
  let l = Math.hypot(...f);
  f = f.map((q) => q / l);
  let r = [-f[2], 0, f[0]];
  l = Math.hypot(...r) || 1;
  r = r.map((q) => q / l);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const fov = v.fovY < Math.PI ? v.fovY : (v.fovY * Math.PI) / 180;
  return { P, f, r, u, t: Math.tan(fov / 2), aspect: v.aspect || 16 / 9 };
}
export function project(B, x, y, z, out) {
  const dx = x - B.P[0],
    dy = y - B.P[1],
    dz = z - B.P[2];
  const d = dx * B.f[0] + dy * B.f[1] + dz * B.f[2];
  out[0] = 0.5 + (0.5 * (dx * B.r[0] + dy * B.r[1] + dz * B.r[2])) / (d * B.t * B.aspect);
  out[1] = 0.5 - (0.5 * (dx * B.u[0] + dy * B.u[1] + dz * B.u[2])) / (d * B.t);
  out[2] = d;
  return out;
}
export function unproject(B, u, v, H, maxD = 200) {
  const a = (u * 2 - 1) * B.t * B.aspect,
    b = (1 - v * 2) * B.t;
  let d = [0, 1, 2].map((k) => B.f[k] + B.r[k] * a + B.u[k] * b);
  const l = Math.hypot(...d);
  d = d.map((q) => q / l);
  let prev = 0.2;
  for (let s = 0.2; s < maxD; s += Math.max(0.05, s * 0.01)) {
    const x = B.P[0] + d[0] * s,
      y = B.P[1] + d[1] * s,
      z = B.P[2] + d[2] * s;
    if (y <= H(x, z)) {
      let lo = prev,
        hi = s;
      for (let i = 0; i < 12; i++) {
        const m = (lo + hi) / 2;
        if (B.P[1] + d[1] * m <= H(B.P[0] + d[0] * m, B.P[2] + d[2] * m)) hi = m;
        else lo = m;
      }
      return [B.P[0] + d[0] * hi, B.P[1] + d[1] * hi, B.P[2] + d[2] * hi];
    }
    prev = s;
  }
  return null;
}

export function outsideView(V, stride, pad = 1) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < V.length; i += stride)
    for (let k = 0; k < 3; k++) {
      const x = V[i + k];
      if (x < lo[k]) lo[k] = x;
      if (x > hi[k]) hi[k] = x;
    }
  const c = lo.map((l, k) => (l + hi[k]) / 2),
    e = lo.map((l, k) => (hi[k] - l) / 2 + pad);
  return (v) => {
    if (!v || v.kind !== 'main' || v.bake || v.fixed || !v.planes || globalThis.__vkDspeedCuts?.keep?.noting)
      return false;
    for (let i = 0; i < 4 && i < v.planes.length; i++) {
      const q = v.planes[i];
      if (
        q[0] * c[0] + q[1] * c[1] + q[2] * c[2] + q[3] <
        -(Math.abs(q[0]) * e[0] + Math.abs(q[1]) * e[1] + Math.abs(q[2]) * e[2])
      )
        return true;
    }
    return false;
  };
}
