import { REGION, GSTEP, GNX, GNZ, clamp } from './common.js';
import { SHELF, SHEET, FISSURE, SEC, section, secDist, spread, fuse, bedMass } from './skeleton.js';

const RING = [1, 2, 3, 4].map((ring) => {
  const o = [];
  for (let j = -5; j <= 5; j++)
    for (let i = -5; i <= 5; i++) if (Math.round(Math.hypot(i, j)) === ring) o.push(j * (GNX + 10) + i);
  return Int32Array.from(o);
});
export function surround(A) {
  return surroundIn(A, new Float32Array(GNX * GNZ * 10), 0, GNX - 1, 0, GNZ - 1);
}

export function resurround(A, R) {
  let i0 = GNX,
    i1 = -1,
    j0 = GNZ,
    j1 = -1;
  const span = new Int32Array(GNZ * 2);
  for (let j = 0; j < GNZ; j++) {
    let a = GNX,
      b = -1;
    for (let i = 0, k = j * GNX; i < GNX; i++, k++)
      if (A[k] !== R[k * 10] || (A[k] === 0 && 1 / A[k] !== 1 / R[k * 10])) {
        if (i < a) a = i;
        b = i;
      }
    span[j * 2] = a;
    span[j * 2 + 1] = b;
    if (b >= 0) {
      if (a < i0) i0 = a;
      if (b > i1) i1 = b;
      if (j < j0) j0 = j;
      j1 = j;
    }
  }
  if (i1 < 0) return R;
  const rows = new Int32Array(GNZ * 2);
  for (let j = 0; j < GNZ; j++) {
    let a = GNX,
      b = -1;
    for (let q = Math.max(0, j - 5); q <= Math.min(GNZ - 1, j + 5); q++)
      if (span[q * 2 + 1] >= 0) {
        if (span[q * 2] < a) a = span[q * 2];
        if (span[q * 2 + 1] > b) b = span[q * 2 + 1];
      }
    rows[j * 2] = Math.max(0, a - 5);
    rows[j * 2 + 1] = Math.min(GNX - 1, b + 5);
  }
  return surroundIn(A, R, 0, GNX - 1, Math.max(0, j0 - 5), Math.min(GNZ - 1, j1 + 5), rows);
}
function surroundIn(A, out, a0, a1, j0, j1, rows = null) {
  const W = GNX + 10,
    hiA = new Float32Array(W * (GNZ + 10)).fill(-1e9),
    loA = new Float32Array(W * (GNZ + 10)).fill(1e9);
  for (let j = Math.max(0, j0 - 5); j <= Math.min(GNZ - 1, j1 + 5); j++) {
    const row = A.subarray(j * GNX, j * GNX + GNX);
    hiA.set(row, (j + 5) * W + 5);
    loA.set(row, (j + 5) * W + 5);
  }
  const hi = new Float32Array(GNX),
    lo = new Float32Array(GNX);
  for (let j = j0; j <= j1; j++) {
    const k0 = j * GNX,
      p = (j + 5) * W + 5,
      i0 = rows ? rows[j * 2] : a0,
      i1 = rows ? rows[j * 2 + 1] : a1;
    for (let i = i0; i <= i1; i++) {
      out[(k0 + i) * 10] = A[k0 + i];
      out[(k0 + i) * 10 + 5] = A[k0 + i];
    }
    if (i0 > i1) continue;
    for (let r = 0; r < 4; r++) {
      const off = RING[r];
      for (let i = i0; i <= i1; i++) hi[i] = lo[i] = A[k0 + i];
      for (let q = 0; q < off.length; q++) {
        const c = p + off[q];
        for (let i = i0; i <= i1; i++) {
          const a = hiA[c + i];
          if (a > hi[i]) hi[i] = a;
          const b = loA[c + i];
          if (b < lo[i]) lo[i] = b;
        }
      }
      for (let i = i0; i <= i1; i++) {
        out[(k0 + i) * 10 + 1 + r] = hi[i];
        out[(k0 + i) * 10 + 6 + r] = lo[i];
      }
    }
  }
  return out;
}

export function surroundDist(R, x, y, z, h) {
  const dy = y - h,
    sg = dy < 0 ? -1 : 1;
  let m = dy * sg;
  if (m <= 0.5 * GSTEP) return m * sg;
  const fx = clamp((x - REGION.minX) / GSTEP, 0, GNX - 1.001),
    fz = clamp((z - REGION.minZ) / GSTEP, 0, GNZ - 1.001);
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    a = (j * GNX + i) * 10 + (dy < 0 ? 5 : 0),
    c = a + GNX * 10;
  for (let b = 1; b < 5; b++) {
    const hd = (b - 0.5) * GSTEP;
    if (hd >= m) break;
    const s = R[a + b] + (R[a + 10 + b] - R[a + b]) * u,
      t = R[c + b] + (R[c + 10 + b] - R[c + b]) * u;
    let vd = (y - Math.fround(s + (t - s) * v)) * sg;
    if (vd < 0) vd = 0;
    const d = Math.sqrt(hd * hd + vd * vd);
    if (d < m) m = d;
  }
  return m * sg;
}
export function surroundAt(R, x, z, out) {
  const fx = clamp((x - REGION.minX) / GSTEP, 0, GNX - 1.001),
    fz = clamp((z - REGION.minZ) / GSTEP, 0, GNZ - 1.001);
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    a = (j * GNX + i) * 10,
    c = a + GNX * 10;
  for (let q = 0; q < 10; q++) {
    const s = R[a + q] + (R[a + 10 + q] - R[a + q]) * u,
      t = R[c + q] + (R[c + 10 + q] - R[c + q]) * u;
    out[q] = s + (t - s) * v;
  }
  return out;
}
export function surfDist(C, h, y) {
  const dy = y - h,
    sg = dy < 0 ? -1 : 1,
    o = dy < 0 ? 5 : 0;
  let m = dy * sg;
  for (let b = 1; b < 5; b++) {
    const hd = (b - 0.5) * GSTEP;
    if (hd >= m) break;
    let vd = (y - C[o + b]) * sg;
    if (vd < 0) vd = 0;
    const d = Math.sqrt(hd * hd + vd * vd);
    if (d < m) m = d;
  }
  return m * sg;
}

const H1 = 0.5 * GSTEP,
  H2 = 1.5 * GSTEP,
  H3 = 2.5 * GSTEP,
  H4 = 3.5 * GSTEP;
const Q1 = H1 * H1,
  Q2 = H2 * H2,
  Q3 = H3 * H3,
  Q4 = H4 * H4;

export function surfColumn(F, at, count, C, h, g, st, add) {
  const c1 = C[1],
    c2 = C[2],
    c3 = C[3],
    c4 = C[4],
    d1 = C[6],
    d2 = C[7],
    d3 = C[8],
    d4 = C[9];
  for (let n = 0; n < count; n++) {
    const y = (g + n) * st,
      dy = y - h;
    let m, v, s;
    if (dy < 0) {
      m = -dy;
      if (H1 < m) {
        v = d1 - y;
        if (v < 0) v = 0;
        s = Q1 + v * v;
        if (s < m * m * 1.0000001) {
          s = Math.sqrt(s);
          if (s < m) m = s;
        }
        if (H2 < m) {
          v = d2 - y;
          if (v < 0) v = 0;
          s = Q2 + v * v;
          if (s < m * m * 1.0000001) {
            s = Math.sqrt(s);
            if (s < m) m = s;
          }
          if (H3 < m) {
            v = d3 - y;
            if (v < 0) v = 0;
            s = Q3 + v * v;
            if (s < m * m * 1.0000001) {
              s = Math.sqrt(s);
              if (s < m) m = s;
            }
            if (H4 < m) {
              v = d4 - y;
              if (v < 0) v = 0;
              s = Q4 + v * v;
              if (s < m * m * 1.0000001) {
                s = Math.sqrt(s);
                if (s < m) m = s;
              }
            }
          }
        }
      }
      F[at + n] = -m + add;
    } else {
      m = dy;
      if (H1 < m) {
        v = y - c1;
        if (v < 0) v = 0;
        s = Q1 + v * v;
        if (s < m * m * 1.0000001) {
          s = Math.sqrt(s);
          if (s < m) m = s;
        }
        if (H2 < m) {
          v = y - c2;
          if (v < 0) v = 0;
          s = Q2 + v * v;
          if (s < m * m * 1.0000001) {
            s = Math.sqrt(s);
            if (s < m) m = s;
          }
          if (H3 < m) {
            v = y - c3;
            if (v < 0) v = 0;
            s = Q3 + v * v;
            if (s < m * m * 1.0000001) {
              s = Math.sqrt(s);
              if (s < m) m = s;
            }
            if (H4 < m) {
              v = y - c4;
              if (v < 0) v = 0;
              s = Q4 + v * v;
              if (s < m * m * 1.0000001) {
                s = Math.sqrt(s);
                if (s < m) m = s;
              }
            }
          }
        }
      }
      F[at + n] = m + add;
    }
  }
}

export const VN = 36,
  VMAX = 2.4;

export function makeBed(A, R, sand, inset, only = null) {
  const N = GNX * GNZ,
    y0 = new Float32Array(N),
    F = new Float32Array(N * VN).fill(VMAX),
    C = new Float32Array(10),
    hi = new Uint8Array(N);
  for (let k = 0; k < N; k++) {
    if (only && !only[k]) continue;
    const h = A[k];
    y0[k] = Math.floor(Math.max(sand[k] - 2.0, h - 10.5) / GSTEP) * GSTEP;
    for (let q = 0; q < 10; q++) C[q] = R[k * 10 + q];
    let top = h,
      bot = h;
    for (let q = 1; q < 5; q++) {
      if (C[q] > top) top = C[q];
      if (C[q + 5] < bot) bot = C[q + 5];
    }
    const base = y0[k],
      lim = top + VMAX,
      deep = bot - VMAX - inset,
      at = k * VN;
    for (let y = 0; y < VN; y++) {
      const wy = base + y * GSTEP;
      if (wy > lim) break;
      hi[k] = y;
      F[at + y] = wy < deep ? -VMAX : clamp(surfDist(C, h, wy) + inset, -VMAX, VMAX);
    }
  }
  return { F, y0, hi };
}
const colAt = (bed, k, y) => {
  const f = (y - bed.y0[k]) / GSTEP;
  if (f < 0) return -VMAX;
  if (f >= VN - 1) return VMAX;
  const i = f | 0,
    b = k * VN + i,
    F = bed.F;
  return F[b] + (F[b + 1] - F[b]) * (f - i);
};
export function bedAt(bed, x, y, z) {
  const fx = clamp((x - REGION.minX) / GSTEP, 0, GNX - 1.001),
    fz = clamp((z - REGION.minZ) / GSTEP, 0, GNZ - 1.001);
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    k = j * GNX + i;
  const a = colAt(bed, k, y),
    b = colAt(bed, k + 1, y),
    c = colAt(bed, k + GNX, y),
    d = colAt(bed, k + GNX + 1, y);
  const s = a + (b - a) * u,
    t = c + (d - c) * u;
  return s + (t - s) * v;
}

export function bedAdd(bed, B, o, O, only = null) {
  const kind = B[o + 3];
  if (kind === SHEET || kind === FISSURE) return;
  const r = B[o + 19],
    pad = 0.6,
    cx = B[o],
    cz = B[o + 2],
    cem = B[o + 16],
    ext = spread(B, o);
  const i0 = Math.max(0, Math.ceil((cx - r - pad - REGION.minX) / GSTEP)),
    i1 = Math.min(GNX - 1, Math.floor((cx + r + pad - REGION.minX) / GSTEP));
  const j0 = Math.max(0, Math.ceil((cz - r - pad - REGION.minZ) / GSTEP)),
    j1 = Math.min(GNZ - 1, Math.floor((cz + r + pad - REGION.minZ) / GSTEP));
  const F = bed.F,
    lim = pad + ext;
  if (kind !== SHELF) {
    bedMass(B, o, O, F, bed.y0, bed.hi, only, REGION.minX, REGION.minZ, GSTEP, GNX, VN, VMAX, i0, i1, j0, j1, pad, lim);
    return;
  }
  const c = B[o + 6],
    s = B[o + 7],
    ru = B[o + 4],
    rv = B[o + 5],
    iu = 1 / (ru * (1.3 + lim / ru)),
    iv = 1 / (rv * (1.3 + lim / rv));
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = j * GNX + i;
      if (only !== null && !only[k]) continue;
      const x = REGION.minX + i * GSTEP,
        z = REGION.minZ + j * GSTEP,
        dx = x - cx,
        dz = z - cz;
      const u = (dx * c + dz * s) * iu,
        v = (dz * c - dx * s) * iv;
      if (u * u + v * v > 1.2) continue;
      if (section(B, o, O, x, z, SEC, lim) < 0) continue;
      const base = bed.y0[k];
      const a = Math.max(0, Math.ceil((SEC[0] + SEC[2] - pad - base) / GSTEP)),
        b = Math.min(VN - 1, Math.floor((SEC[0] + SEC[1] + pad - base) / GSTEP));
      if (b > bed.hi[k]) bed.hi[k] = b;
      for (let y = a; y <= b; y++) {
        const idx = k * VN + y,
          d = F[idx];
        if (d < -1) continue;
        const e = secDist(B, o, SEC, base + y * GSTEP);
        if (e < d + cem) F[idx] = Math.max(-VMAX, fuse(d, e, cem));
      }
    }
}

export function bedTop(bed, x, z) {
  const i = clamp(Math.round((x - REGION.minX) / GSTEP), 0, GNX - 1),
    j = clamp(Math.round((z - REGION.minZ) / GSTEP), 0, GNZ - 1),
    k = j * GNX + i;
  for (let y = Math.min(VN - 2, bed.hi[k]); y >= 0; y--) {
    const d = bed.F[k * VN + y];
    if (d < 0) return bed.y0[k] + (y + d / (d - bed.F[k * VN + y + 1])) * GSTEP;
  }
  return bed.y0[k];
}
export const INSET = 0.8;

const nb = (F, s, o, y) => {
  const q = y + s;
  return q < 0 ? -VMAX : q >= VN ? VMAX : F[o + s];
};
export function exposed(bed, sand, keep, hollow = true) {
  const F = bed.F,
    y0 = bed.y0;
  let out = new Float32Array(7 * 16384),
    n = 0;
  let sh = bed.shift;
  if (!sh) {
    sh = bed.shift = new Int8Array(y0.length * 4);
    for (let k = GNX; k < y0.length - GNX; k++) {
      const b = y0[k];
      sh[k * 4] = clamp(Math.round((b - y0[k + 1]) / GSTEP), -100, 100);
      sh[k * 4 + 1] = clamp(Math.round((b - y0[k - 1]) / GSTEP), -100, 100);
      sh[k * 4 + 2] = clamp(Math.round((b - y0[k + GNX]) / GSTEP), -100, 100);
      sh[k * 4 + 3] = clamp(Math.round((b - y0[k - GNX]) / GSTEP), -100, 100);
    }
  }
  const box = [out];
  for (let j = 2; j < GNZ - 2; j++) n = exposedRow(bed, F, y0, sh, sand, keep, hollow, box, n, j);
  out = box[0];
  return out.subarray(0, n);
}
function exposedRow(bed, F, y0, sh, sand, keep, hollow, box, n, j) {
  let out = box[0];
  for (let i = 2; i < GNX - 2; i++) {
    const k = j * GNX + i;
    if (!keep(k)) continue;
    const x = REGION.minX + i * GSTEP,
      z = REGION.minZ + j * GSTEP,
      base = y0[k];
    for (
      let y = Math.max(1, Math.ceil((sand[k] - 0.1 - base) / GSTEP - 1e-6)), y1 = Math.min(VN - 2, bed.hi[k]);
      y <= y1;
      y++
    ) {
      const o = k * VN + y,
        d = F[o];
      if (d < -0.22 || d >= 0.22) continue;
      const wy = base + y * GSTEP;
      if (wy < sand[k] - 0.1) continue;
      let nx = nb(F, sh[k * 4], o + VN, y) - nb(F, sh[k * 4 + 1], o - VN, y),
        ny = F[o + 1] - F[o - 1],
        nz = nb(F, sh[k * 4 + 2], o + VN * GNX, y) - nb(F, sh[k * 4 + 3], o - VN * GNX, y);
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l < 0.15) continue;
      nx /= l;
      ny /= l;
      nz /= l;
      const px = x - nx * d,
        py = wy - ny * d,
        pz = z - nz * d;
      const hol = hollow ? 0.8 - colAt(bed, k + Math.round(nx * 2) + Math.round(nz * 2) * GNX, py + ny * 0.8) : 0;
      if (n + 7 > out.length) {
        const g = new Float32Array(out.length * 2);
        g.set(out);
        out = box[0] = g;
      }
      out[n] = px;
      out[n + 1] = py;
      out[n + 2] = pz;
      out[n + 3] = nx;
      out[n + 4] = ny;
      out[n + 5] = nz;
      out[n + 6] = hol;
      n += 7;
    }
  }
  return n;
}
