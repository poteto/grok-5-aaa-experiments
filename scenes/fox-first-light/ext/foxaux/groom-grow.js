import { clamp } from './v3.js';

export const SF = 12;

export function surfaceField(lo, hi, cell) {
  const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1,
    ny = Math.ceil((hi[1] - lo[1]) / cell) + 1,
    nz = Math.ceil((hi[2] - lo[2]) / cell) + 1;
  let G = new Float32Array(nx * ny * nz * SF);
  const sx = ny * nz * SF,
    sy = nz * SF,
    sz = SF,
    inv = 1 / cell;
  const add = (x, y, z, w, V) => {
    const fx = (x - lo[0]) * inv,
      fy = (y - lo[1]) * inv,
      fz = (z - lo[2]) * inv;
    const i = Math.floor(fx),
      j = Math.floor(fy),
      k = Math.floor(fz);
    if (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nz - 1) return;
    const a = fx - i,
      b = fy - j,
      c = fz - k,
      o = i * sx + j * sy + k * sz;
    for (let q = 0; q < 8; q++) {
      const A = q & 1,
        B = (q >> 1) & 1,
        C = q >> 2,
        ww = w * (A ? a : 1 - a) * (B ? b : 1 - b) * (C ? c : 1 - c);
      if (ww < 1e-4) continue;
      const p = o + A * sx + B * sy + C * sz;
      G[p] += ww;
      G[p + 1] += x * ww;
      G[p + 2] += y * ww;
      G[p + 3] += z * ww;
      for (let m = 4; m < SF; m++) G[p + m] += V[m] * ww;
    }
  };
  const finish = (passes = 4) => {
    const N = nx * ny * nz,
      has = new Uint8Array(N);
    for (let c = 0; c < N; c++) {
      const o = c * SF,
        w = G[o];
      if (w > 1e-3) {
        for (let m = 1; m < SF; m++) G[o + m] /= w;
        G[o] = 1;
        has[c] = 1;
      } else if (w > 0) G.fill(0, o, o + SF);
    }
    const nb = [ny * nz, -ny * nz, nz, -nz, 1, -1],
      plane = ny * nz;
    let front = [];
    for (let c = 0; c < N; c++) if (has[c]) front.push(c);
    const inside = (c) => {
      const i = (c / plane) | 0,
        r = c - i * plane,
        j = (r / nz) | 0,
        k = r - j * nz;
      return i > 0 && j > 0 && k > 0 && i < nx - 1 && j < ny - 1 && k < nz - 1;
    };
    for (let p = 0; p < passes; p++) {
      const add2 = [];
      for (const f of front)
        for (let e0 = 0; e0 < 6; e0++) {
          const c = f + nb[e0];
          if (c < 0 || c >= N || has[c] || !inside(c)) continue;
          let cnt = 0;
          const o = c * SF;
          for (let e = 0; e < 6; e++) {
            const d = c + nb[e];
            if (has[d] !== 1) continue;
            cnt++;
            const q = d * SF;
            for (let m = 1; m < SF; m++) G[o + m] += G[q + m];
          }
          for (let m = 1; m < SF; m++) G[o + m] /= cnt;
          G[o] = 1;
          has[c] = 2;
          add2.push(c);
        }
      for (const c of add2) has[c] = 1;
      front = add2;
    }
    for (let c = 0; c < N; c++)
      if (has[c]) {
        const o = c * SF;
        let l = Math.sqrt(G[o + 4] * G[o + 4] + G[o + 5] * G[o + 5] + G[o + 6] * G[o + 6]) || 1;
        G[o + 4] /= l;
        G[o + 5] /= l;
        G[o + 6] /= l;
        l = Math.sqrt(G[o + 7] * G[o + 7] + G[o + 8] * G[o + 8] + G[o + 9] * G[o + 9]) || 1;
        G[o + 7] /= l;
        G[o + 8] /= l;
        G[o + 9] /= l;
      }
  };
  const at = (x, y, z, out) => {
    const fx = (x - lo[0]) * inv,
      fy = (y - lo[1]) * inv,
      fz = (z - lo[2]) * inv;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= nx - 1 || fy >= ny - 1 || fz >= nz - 1) return false;
    const i = fx | 0,
      j = fy | 0,
      k = fz | 0,
      a = fx - i,
      b = fy - j,
      c = fz - k,
      o = i * sx + j * sy + k * sz;
    if (!G[o] || !G[o + sx + sy + sz]) return false;
    const o1 = o + sz,
      o2 = o + sy,
      o3 = o2 + sz,
      o4 = o + sx,
      o5 = o4 + sz,
      o6 = o4 + sy,
      o7 = o6 + sz;
    const w0 = (1 - a) * (1 - b) * (1 - c),
      w1 = (1 - a) * (1 - b) * c,
      w2 = (1 - a) * b * (1 - c),
      w3 = (1 - a) * b * c,
      w4 = a * (1 - b) * (1 - c),
      w5 = a * (1 - b) * c,
      w6 = a * b * (1 - c),
      w7 = a * b * c;
    for (let m = 1; m < SF; m++)
      out[m] =
        G[o + m] * w0 +
        G[o1 + m] * w1 +
        G[o2 + m] * w2 +
        G[o3 + m] * w3 +
        G[o4 + m] * w4 +
        G[o5 + m] * w5 +
        G[o6 + m] * w6 +
        G[o7 + m] * w7;
    let l = 1 / (Math.sqrt(out[4] * out[4] + out[5] * out[5] + out[6] * out[6]) || 1);
    out[4] *= l;
    out[5] *= l;
    out[6] *= l;
    return true;
  };
  return { add, finish, at };
}

export function pointHash(cell, cap) {
  const M = 1 << 16,
    head = new Int32Array(M).fill(-1),
    next = new Int32Array(cap),
    P = new Float32Array(3 * cap),
    R = new Float32Array(cap);
  const inv = 1 / cell;
  let n = 0;
  const key = (i, j, k) => (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) & (M - 1);
  const insert = (x, y, z, r) => {
    const h = key(Math.floor(x * inv), Math.floor(y * inv), Math.floor(z * inv));
    P[3 * n] = x;
    P[3 * n + 1] = y;
    P[3 * n + 2] = z;
    R[n] = r;
    next[n] = head[h];
    head[h] = n;
    return n++;
  };
  const reach = (r) => Math.min(3, Math.ceil(r * inv));
  const free = (x, y, z, r) => {
    const i = Math.floor(x * inv),
      j = Math.floor(y * inv),
      k = Math.floor(z * inv),
      e = reach(r);
    for (let a = i - e; a <= i + e; a++)
      for (let b = j - e; b <= j + e; b++)
        for (let c = k - e; c <= k + e; c++)
          for (let q = head[key(a, b, c)]; q >= 0; q = next[q]) {
            const dx = P[3 * q] - x,
              dy = P[3 * q + 1] - y,
              dz = P[3 * q + 2] - z,
              rr = 0.5 * (r + R[q]);
            if (dx * dx + dy * dy + dz * dz < rr * rr) return false;
          }
    return true;
  };
  const H = { d: 0 };
  const near = (x, y, z, tx = 0, ty = 0, tz = 0, st = 1) => {
    const i = Math.floor(x * inv - 0.5),
      j = Math.floor(y * inv - 0.5),
      k = Math.floor(z * inv - 0.5),
      s2 = st * st - 1;
    let best = 1e18,
      bi = -1;
    for (let q8 = 0; q8 < 8; q8++)
      for (let q = head[key(i + (q8 & 1), j + ((q8 >> 1) & 1), k + (q8 >> 2))]; q >= 0; q = next[q]) {
        const dx = P[3 * q] - x,
          dy = P[3 * q + 1] - y,
          dz = P[3 * q + 2] - z,
          al = dx * tx + dy * ty + dz * tz;
        const d = (dx * dx + dy * dy + dz * dz + s2 * al * al) / (R[q] * R[q]);
        if (d < best) {
          best = d;
          bi = q;
        }
      }
    if (bi < 0) {
      const I0 = Math.floor(x * inv),
        J0 = Math.floor(y * inv),
        K0 = Math.floor(z * inv);
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++)
            for (let q = head[key(I0 + a, J0 + b, K0 + c)]; q >= 0; q = next[q]) {
              const dx = P[3 * q] - x,
                dy = P[3 * q + 1] - y,
                dz = P[3 * q + 2] - z,
                al = dx * tx + dy * ty + dz * tz;
              const d = (dx * dx + dy * dy + dz * dz + s2 * al * al) / (R[q] * R[q]);
              if (d < best) {
                best = d;
                bi = q;
              }
            }
    }
    H.d = Math.sqrt(best);
    return bi;
  };
  Object.defineProperty(H, 'n', { get: () => n });
  return Object.assign(H, { insert, free, near, P, R });
}

export function meanGrid(lo, hi, cell, C) {
  const nx = Math.ceil((hi[0] - lo[0]) / cell) + 2,
    ny = Math.ceil((hi[1] - lo[1]) / cell) + 2,
    nz = Math.ceil((hi[2] - lo[2]) / cell) + 2;
  let G = new Float32Array(nx * ny * nz * C);
  const sx = ny * nz * C,
    sy = nz * C,
    inv = 1 / cell,
    x0 = lo[0],
    y0 = lo[1],
    z0 = lo[2];
  const O = new Int32Array(8),
    Wt = new Float64Array(8);
  const seek = (x, y, z) => {
    let fx = (x - x0) * inv,
      fy = (y - y0) * inv,
      fz = (z - z0) * inv;
    fx = fx < 0 ? 0 : fx > nx - 1.001 ? nx - 1.001 : fx;
    fy = fy < 0 ? 0 : fy > ny - 1.001 ? ny - 1.001 : fy;
    fz = fz < 0 ? 0 : fz > nz - 1.001 ? nz - 1.001 : fz;
    const i = fx | 0,
      j = fy | 0,
      k = fz | 0,
      a = fx - i,
      b = fy - j,
      c = fz - k,
      o = i * sx + j * sy + k * C;
    const p = (1 - a) * (1 - b),
      q = (1 - a) * b,
      r = a * (1 - b),
      s = a * b;
    O[0] = o;
    O[1] = o + C;
    O[2] = o + sy;
    O[3] = o + sy + C;
    O[4] = o + sx;
    O[5] = o + sx + C;
    O[6] = o + sx + sy;
    O[7] = o + sx + sy + C;
    Wt[0] = p * (1 - c);
    Wt[1] = p * c;
    Wt[2] = q * (1 - c);
    Wt[3] = q * c;
    Wt[4] = r * (1 - c);
    Wt[5] = r * c;
    Wt[6] = s * (1 - c);
    Wt[7] = s * c;
  };
  const add = (x, y, z, V, from = 0, to = C) => {
    seek(x, y, z);
    for (let q = 0; q < 8; q++) {
      const o = O[q],
        w = Wt[q];
      for (let m = from; m < to; m++) G[o + m] += V[m] * w;
    }
  };
  const get = (x, y, z, V) => {
    seek(x, y, z);
    V.fill(0);
    for (let q = 0; q < 8; q++) {
      const o = O[q],
        w = Wt[q];
      for (let m = 0; m < C; m++) V[m] += G[o + m] * w;
    }
    return V;
  };
  const add1 = (x, y, z, v, w8) => {
    seek(x, y, z);
    for (let q = 0; q < 8; q++) {
      const o = O[q],
        w = Wt[q] * w8;
      G[o] += v * w;
      G[o + 1] += w;
    }
  };
  const mean1 = (x, y, z, least) => {
    seek(x, y, z);
    let v = 0,
      w = 0;
    for (let q = 0; q < 8; q++) {
      const o = O[q];
      v += G[o] * Wt[q];
      w += G[o + 1] * Wt[q];
    }
    return w > least ? v / w : NaN;
  };
  const blur = () => {
    const T = new Float32Array(G.length);
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++)
        for (let k = 0; k < nz; k++) {
          const o = i * sx + j * sy + k * C;
          for (let m = 0; m < C; m++) {
            let v = 0.4 * G[o + m];
            if (i > 0) v += 0.1 * G[o - sx + m];
            if (i < nx - 1) v += 0.1 * G[o + sx + m];
            if (j > 0) v += 0.1 * G[o - sy + m];
            if (j < ny - 1) v += 0.1 * G[o + sy + m];
            if (k > 0) v += 0.1 * G[o - C + m];
            if (k < nz - 1) v += 0.1 * G[o + C + m];
            T[o + m] = v;
          }
        }
    G = T;
  };
  return {
    get G() {
      return G;
    },
    add,
    get,
    add1,
    mean1,
    blur,
  };
}

export function tuftAt(x, y, z, cs, off) {
  x = x / cs + 500;
  y = y / cs + 500;
  z = z / cs + 500;
  const i = Math.floor(x - 0.5),
    j = Math.floor(y - 0.5),
    k = Math.floor(z - 0.5);
  let best = 9,
    id = 0;
  for (let q = 0; q < 8; q++) {
    const a = i + (q & 1),
      b = j + ((q >> 1) & 1),
      c = k + (q >> 2);
    let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h ^= h >>> 12;
    const dx = a + 0.15 + (0.7 * (h & 255)) / 255 - x,
      dy = b + 0.15 + (0.7 * ((h >> 8) & 255)) / 255 - y,
      dz = c + 0.15 + (0.7 * ((h >> 16) & 255)) / 255 - z,
      d = dx * dx + dy * dy + dz * dz;
    if (d < best) {
      best = d;
      id = h;
      off[0] = dx * cs;
      off[1] = dy * cs;
      off[2] = dz * cs;
    }
  }
  return id & 0x3fffffff;
}
