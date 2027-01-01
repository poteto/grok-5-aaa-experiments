//
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};

export function ihash(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 0x8da6b343) ^ Math.imul(b | 0, 0xd8163841) ^ Math.imul(c | 0, 0xcb1ab31f);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}
export const hash = (a, b = 0, c = 0) => ihash(a, b, c) / 4294967296;

export function rand(seed) {
  let s = ihash(seed, 77, 1234) || 1;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let t = Math.imul(s ^ (s >>> 16), 0x21f0aaad);
    t = Math.imul(t ^ (t >>> 15), 0x735a2d97);
    return ((t ^ (t >>> 15)) >>> 0) / 4294967296;
  };
}

//
export function noise(seed) {
  const R = rand(seed),
    P = new Uint16Array(512),
    G = new Float32Array(512),
    G3 = new Float32Array(768);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = (R() * (i + 1)) | 0;
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  for (let i = 0; i < 256; i++) {
    const a = ((i + R()) / 256) * 6.2831853;
    G[i * 2] = Math.cos(a);
    G[i * 2 + 1] = Math.sin(a);
    const z = R() * 2 - 1,
      b = R() * 6.2831853,
      s = Math.sqrt(1 - z * z);
    G3[i * 3] = s * Math.cos(b);
    G3[i * 3 + 1] = s * Math.sin(b);
    G3[i * 3 + 2] = z;
  }
  const n2 = (x, y) => {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      fx = x - xi,
      fy = y - yi,
      X = xi & 255,
      Y = yi & 255;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
      v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const p0 = P[X],
      p1 = P[X + 1];
    let g = P[p0 + Y] << 1;
    const a = G[g] * fx + G[g + 1] * fy;
    g = P[p1 + Y] << 1;
    const b = G[g] * (fx - 1) + G[g + 1] * fy;
    g = P[p0 + Y + 1] << 1;
    const c = G[g] * fx + G[g + 1] * (fy - 1);
    g = P[p1 + Y + 1] << 1;
    const d = G[g] * (fx - 1) + G[g + 1] * (fy - 1);
    const ab = a + (b - a) * u;
    return (ab + (c + (d - c) * u - ab) * v) * 1.6;
  };
  const n3 = (x, y, z) => {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      zi = Math.floor(z),
      fx = x - xi,
      fy = y - yi,
      fz = z - zi;
    const X = xi & 255,
      Y = yi & 255,
      Z = zi & 255;
    const u = fx * fx * (3 - 2 * fx),
      v = fy * fy * (3 - 2 * fy),
      w = fz * fz * (3 - 2 * fz);
    const A = P[X] + Y,
      B = P[X + 1] + Y,
      AA = P[A] + Z,
      AB = P[A + 1] + Z,
      BA = P[B] + Z,
      BB = P[B + 1] + Z;
    let g = P[AA] * 3;
    const a0 = G3[g] * fx + G3[g + 1] * fy + G3[g + 2] * fz;
    g = P[BA] * 3;
    const b0 = G3[g] * (fx - 1) + G3[g + 1] * fy + G3[g + 2] * fz;
    g = P[AB] * 3;
    const c0 = G3[g] * fx + G3[g + 1] * (fy - 1) + G3[g + 2] * fz;
    g = P[BB] * 3;
    const d0 = G3[g] * (fx - 1) + G3[g + 1] * (fy - 1) + G3[g + 2] * fz;
    g = P[AA + 1] * 3;
    const a1 = G3[g] * fx + G3[g + 1] * fy + G3[g + 2] * (fz - 1);
    g = P[BA + 1] * 3;
    const b1 = G3[g] * (fx - 1) + G3[g + 1] * fy + G3[g + 2] * (fz - 1);
    g = P[AB + 1] * 3;
    const c1 = G3[g] * fx + G3[g + 1] * (fy - 1) + G3[g + 2] * (fz - 1);
    g = P[BB + 1] * 3;
    const d1 = G3[g] * (fx - 1) + G3[g + 1] * (fy - 1) + G3[g + 2] * (fz - 1);
    const l0 = a0 + (b0 - a0) * u,
      m0 = c0 + (d0 - c0) * u,
      l1 = a1 + (b1 - a1) * u,
      m1 = c1 + (d1 - c1) * u;
    const q0 = l0 + (m0 - l0) * v,
      q1 = l1 + (m1 - l1) * v;
    return (q0 + (q1 - q0) * w) * 1.7;
  };
  const fbm = (x, y, oct = 4, gain = 0.5) => {
    let s = 0,
      a = 0.5,
      n = 0;
    for (let i = 0; i < oct; i++) {
      s += a * n2(x, y);
      n += a;
      a *= gain;
      const t = 1.62 * x - 1.21 * y + 5.31;
      y = 1.21 * x + 1.62 * y - 2.77;
      x = t;
    }
    return s / n;
  };
  return { n2, n3, fbm };
}

//
export function bil(G, A, x, z) {
  let fx = (x - G.x0) / G.cell,
    fz = (z - G.z0) / G.cell;
  const mx = G.nx - 1.001,
    mz = G.nz - 1.001;
  fx = fx < 0 ? 0 : fx > mx ? mx : fx;
  fz = fz < 0 ? 0 : fz > mz ? mz : fz;
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    k = j * G.nx + i,
    n = G.nx;
  const a = A[k] + (A[k + 1] - A[k]) * u,
    b = A[k + n] + (A[k + n + 1] - A[k + n]) * u;
  return a + (b - a) * v;
}

//
export function blur(src, nx, nz, r, it = 1) {
  const a = Float32Array.from(src),
    t = new Float32Array(nx * nz),
    w = 1 / (2 * r + 1),
    acc = new Float64Array(nx);
  for (let q = 0; q < it; q++) {
    for (let j = 0; j < nz; j++) {
      const o = j * nx;
      let s = 0;
      for (let k = -r; k <= r; k++) s += a[o + (k < 0 ? 0 : k >= nx ? nx - 1 : k)];
      for (let i = 0; i < nx; i++) {
        t[o + i] = s * w;
        const p = i + r + 1,
          m = i - r;
        s += a[o + (p < nx ? p : nx - 1)] - a[o + (m > 0 ? m : 0)];
      }
    }
    acc.fill(0);
    for (let k = -r; k <= r; k++) {
      const o = (k < 0 ? 0 : k >= nz ? nz - 1 : k) * nx;
      for (let i = 0; i < nx; i++) acc[i] += t[o + i];
    }
    for (let j = 0; j < nz; j++) {
      const o = j * nx,
        p = Math.min(nz - 1, j + r + 1) * nx,
        m = Math.max(0, j - r) * nx;
      for (let i = 0; i < nx; i++) {
        a[o + i] = acc[i] * w;
        acc[i] += t[p + i] - t[m + i];
      }
    }
  }
  return a;
}

//
export function coarseField(nx, nz, st, fn) {
  const cx = Math.ceil(nx / st) + 1,
    cz = Math.ceil(nz / st) + 1,
    C = new Float32Array(cx * cz),
    out = new Float32Array(nx * nz);
  for (let j = 0; j < cz; j++)
    for (let i = 0; i < cx; i++) C[j * cx + i] = fn(Math.min(nx - 1, i * st), Math.min(nz - 1, j * st));
  const inv = 1 / st;
  for (let j = 0; j < nz; j++) {
    const fj = j * inv,
      jj = fj | 0,
      v = fj - jj;
    for (let i = 0; i < nx; i++) {
      const fi = i * inv,
        ii = fi | 0,
        u = fi - ii,
        k = jj * cx + ii;
      const a = C[k] + (C[k + 1] - C[k]) * u,
        b = C[k + cx] + (C[k + cx + 1] - C[k + cx]) * u;
      out[j * nx + i] = a + (b - a) * v;
    }
  }
  return out;
}

//
export function transferables(o, set = new Set()) {
  if (ArrayBuffer.isView(o)) set.add(o.buffer);
  else if (o && typeof o === 'object') for (const k in o) transferables(o[k], set);
  return [...set];
}
