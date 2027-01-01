export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;

export function makeRng(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (a, b) => a + (b - a) * next(),
    int: (a, b) => a + Math.floor(next() * (b - a + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    gauss: () => {
      const u = Math.max(1e-7, next()),
        v = next();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2831853 * v);
    },
  };
}

function ihash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function vnoise(x, y, s = 0) {
  const ix = Math.floor(x),
    iy = Math.floor(y);
  let fx = x - ix,
    fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = ihash(ix, iy, s),
    b = ihash(ix + 1, iy, s),
    c = ihash(ix, iy + 1, s),
    d = ihash(ix + 1, iy + 1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

export function fbm(x, y, oct = 3, s = 0) {
  let sum = 0,
    a = 0.5,
    n = 0;
  for (let i = 0; i < oct; i++) {
    sum += a * vnoise(x, y, s + i * 31);
    n += a;
    a *= 0.5;
    const nx = x * 1.6 - y * 1.2 + 17.3,
      ny = x * 1.2 + y * 1.6 + 5.1;
    x = nx;
    y = ny;
  }
  return sum / n;
}

export { ihash };

export function chamfer(seed, nx, nz, want = 1) {
  const D = new Float32Array(nx * nz);
  for (let i = 0; i < D.length; i++) D[i] = (seed[i] ? 1 : 0) === want ? 0 : 1e6;
  const b = 1.4142;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      let d = D[k];
      if (d === 0) continue;
      let e;
      if (i > 0 && (e = D[k - 1] + 1) < d) d = e;
      if (j > 0) {
        if ((e = D[k - nx] + 1) < d) d = e;
        if (i > 0 && (e = D[k - nx - 1] + b) < d) d = e;
        if (i < nx - 1 && (e = D[k - nx + 1] + b) < d) d = e;
      }
      D[k] = d;
    }
  for (let j = nz - 1; j >= 0; j--)
    for (let i = nx - 1; i >= 0; i--) {
      const k = j * nx + i;
      let d = D[k];
      if (d === 0) continue;
      let e;
      if (i < nx - 1 && (e = D[k + 1] + 1) < d) d = e;
      if (j < nz - 1) {
        if ((e = D[k + nx] + 1) < d) d = e;
        if (i < nx - 1 && (e = D[k + nx + 1] + b) < d) d = e;
        if (i > 0 && (e = D[k + nx - 1] + b) < d) d = e;
      }
      D[k] = d;
    }
  return D;
}

export function blur(src, nx, nz, r, passes = 2) {
  const a = Float32Array.from(src),
    b = new Float32Array(src.length),
    inv = 1 / (2 * r + 1);
  const acc = new Float64Array(nx);
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < nz; j++) {
      const row = j * nx;
      let s = 0;
      for (let i = -r; i <= r; i++) s += a[row + (i < 0 ? 0 : i >= nx ? nx - 1 : i)];
      for (let i = 0; i < nx; i++) {
        b[row + i] = s * inv;
        const i1 = i + r + 1,
          i0 = i - r;
        s += a[row + (i1 < nx ? i1 : nx - 1)] - a[row + (i0 > 0 ? i0 : 0)];
      }
    }
    acc.fill(0);
    for (let j = -r; j <= r; j++) {
      const row = clamp(j, 0, nz - 1) * nx;
      for (let i = 0; i < nx; i++) acc[i] += b[row + i];
    }
    for (let j = 0; j < nz; j++) {
      const row = j * nx,
        r1 = Math.min(nz - 1, j + r + 1) * nx,
        r0 = Math.max(0, j - r) * nx;
      for (let i = 0; i < nx; i++) {
        a[row + i] = acc[i] * inv;
        acc[i] += b[r1 + i] - b[r0 + i];
      }
    }
  }
  return a;
}

export function down2(a, nx, nz) {
  const cx = (nx + 1) >> 1,
    cz = (nz + 1) >> 1,
    c = new Float32Array(cx * cz);
  for (let j = 0; j < cz; j++) for (let i = 0; i < cx; i++) c[j * cx + i] = a[j * 2 * nx + i * 2];
  return c;
}

export function up2x(c, cx, cz) {
  const nx = cx * 2 - 1,
    nz = cz * 2 - 1,
    out = new Float32Array(nx * nz);
  for (let j = 0; j < cz; j++) {
    const o = j * 2 * nx,
      s = j * cx;
    for (let i = 0; i < cx - 1; i++) {
      const a = c[s + i];
      out[o + 2 * i] = a;
      out[o + 2 * i + 1] = 0.5 * (a + c[s + i + 1]);
    }
    out[o + nx - 1] = c[s + cx - 1];
    if (j > 0) for (let i = 0; i < nx; i++) out[o - nx + i] = 0.5 * (out[o - 2 * nx + i] + out[o + i]);
  }
  return out;
}
