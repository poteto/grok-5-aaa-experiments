export const CHUNK = 4.8;
export const CELL0 = 0.1;
export const REGION = { minX: -38.4, maxX: 38.4, minZ: -52.8, maxZ: 33.6 };
export const NCX = 16,
  NCZ = 18;
export const GSTEP = 0.4;
export const GNX = Math.round((REGION.maxX - REGION.minX) / GSTEP) + 1;
export const GNZ = Math.round((REGION.maxZ - REGION.minZ) / GSTEP) + 1;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, v) => {
  const t = sat((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function hash3(x, y, z, s) {
  let h =
    Math.imul(x | 0, 0x8da6b343) ^
    Math.imul(y | 0, 0xd8163841) ^
    Math.imul(z | 0, 0xcb1ab31f) ^
    Math.imul(s | 0, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return h >>> 0;
}
export const u01 = (h) => (h >>> 8) / 16777216;

export function stream(seed) {
  let a = (seed ^ 0x9e3779b9) >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f();
  f();
  return f;
}

export const LN = 32;
export function makeLattice(seed) {
  const L = new Float32Array(LN * LN * LN);
  for (let k = 0; k < LN; k++)
    for (let j = 0; j < LN; j++)
      for (let i = 0; i < LN; i++) L[(k * LN + j) * LN + i] = u01(hash3(i, j, k, seed)) * 2 - 1;
  return L;
}
export function lnoise(L, x, y, z) {
  const fx = Math.floor(x),
    fy = Math.floor(y),
    fz = Math.floor(z);
  let tx = x - fx,
    ty = y - fy,
    tz = z - fz;
  tx = tx * tx * (3 - 2 * tx);
  ty = ty * ty * (3 - 2 * ty);
  tz = tz * tz * (3 - 2 * tz);
  const x0 = fx & 31,
    x1 = (fx + 1) & 31,
    y0 = (fy & 31) << 5,
    y1 = ((fy + 1) & 31) << 5,
    z0 = (fz & 31) << 10,
    z1 = ((fz + 1) & 31) << 10;
  const a = L[z0 + y0 + x0] + (L[z0 + y0 + x1] - L[z0 + y0 + x0]) * tx;
  const b = L[z0 + y1 + x0] + (L[z0 + y1 + x1] - L[z0 + y1 + x0]) * tx;
  const c = L[z1 + y0 + x0] + (L[z1 + y0 + x1] - L[z1 + y0 + x0]) * tx;
  const d = L[z1 + y1 + x0] + (L[z1 + y1 + x1] - L[z1 + y1 + x0]) * tx;
  const e = a + (b - a) * ty,
    f = c + (d - c) * ty;
  return e + (f - e) * tz;
}

export function glook(A, x, z) {
  let fx = (x - REGION.minX) / GSTEP,
    fz = (z - REGION.minZ) / GSTEP;
  fx = fx < 0 ? 0 : fx > GNX - 1.001 ? GNX - 1.001 : fx;
  fz = fz < 0 ? 0 : fz > GNZ - 1.001 ? GNZ - 1.001 : fz;
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    k = j * GNX + i;
  const a = A[k] + (A[k + 1] - A[k]) * u,
    b = A[k + GNX] + (A[k + GNX + 1] - A[k + GNX]) * u;
  return a + (b - a) * v;
}

function exactSums(A, n, w) {
  let lo = Infinity,
    hi = 0;
  for (let i = 0; i < n; i++) {
    let v = A[i];
    if (v < 0) v = -v;
    if (v === 0) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
    else if (v !== v) return false;
  }
  if (hi === 0) return true;
  return lo >= 1.1754943508222875e-38 && hi * (w + 1) < lo * 2 ** 27 && hi < 1e30;
}
function blurRow(src, t, b, nx, r, w, row) {
  for (let q = 0; q < r; q++) {
    row[q] = src[b];
    row[nx + r + q] = src[b + nx - 1];
  }
  for (let i = 0; i < nx; i++) row[r + i] = src[b + i];
  let s = 0;
  for (let q = 0; q < w; q++) s += row[q];
  t[b] = s / w;
  for (let i = 1; i < nx; i++) {
    s += row[i + w - 1] - row[i - 1];
    t[b + i] = s / w;
  }
}
function blurCols(t, o, nx, nz, r, w, acc) {
  acc.fill(0);
  for (let q = -r; q <= r; q++) {
    const b = clamp(q, 0, nz - 1) * nx;
    for (let i = 0; i < nx; i++) acc[i] += t[b + i];
  }
  for (let i = 0; i < nx; i++) o[i] = acc[i] / w;
  for (let j = 1; j < nz; j++) {
    const a = clamp(j + r, 0, nz - 1) * nx,
      d = clamp(j - r - 1, 0, nz - 1) * nx,
      b = j * nx;
    for (let i = 0; i < nx; i++) {
      const s = acc[i] + (t[a + i] - t[d + i]);
      acc[i] = s;
      o[b + i] = s / w;
    }
  }
}

export function blur(A, nx, nz, r, passes = 1) {
  let src = A;
  const fast = A instanceof Float32Array && A.length === nx * nz && r >= 2 && (r | 0) === r && nx > 0 && nz > 0;
  let tmp = null,
    row = null,
    run = null;
  for (let p = 0; p < passes; p++) {
    if (fast && exactSums(src, nx * nz, 2 * r + 1)) {
      if (!tmp) {
        tmp = new Float32Array(A.length);
        row = new Float64Array(nx + 2 * r);
        run = new Float64Array(nx);
      }
      const o = new Float32Array(A.length),
        w = 2 * r + 1;
      for (let j = 0; j < nz; j++) blurRow(src, tmp, j * nx, nx, r, w, row);
      blurCols(tmp, o, nx, nz, r, w, run);
      src = o;
      continue;
    }
    const t = new Float32Array(A.length),
      o = new Float32Array(A.length),
      w = 2 * r + 1,
      acc = new Float64Array(nx);
    for (let j = 0; j < nz; j++)
      for (let i = 0, b = j * nx; i < nx; i++) {
        let s = 0;
        if (i >= r && i < nx - r) for (let q = b + i - r; q <= b + i + r; q++) s += src[q];
        else for (let q = -r; q <= r; q++) s += src[b + clamp(i + q, 0, nx - 1)];
        t[b + i] = s / w;
      }
    for (let j = 0; j < nz; j++) {
      acc.fill(0);
      for (let q = -r; q <= r; q++) {
        const b = clamp(j + q, 0, nz - 1) * nx;
        for (let i = 0; i < nx; i++) acc[i] += t[b + i];
      }
      for (let i = 0; i < nx; i++) o[j * nx + i] = acc[i] / w;
    }
    src = o;
  }
  return src;
}
