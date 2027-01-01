import { MATS, NEEDLE, LEAF, WOOD, TWIG, BLADE, BUD } from './mats.js';
import { clamp, sat, mix } from './util.js';

export const ST = 18;

export const KIND = Uint8Array.from(MATS.map((m) => m.kind));

export class Store {
  constructor(rx = 1, rz = 0, cap = 65536) {
    this.d = new Float32Array(cap * ST);
    this.n = 0;
    this.rx = rx;
    this.rz = rz;
    this.flex = 0.3;
    this.phase = 0;
    this.ox = 0;
    this.oy = 0;
    this.oz = 0;
  }
  grow() {
    const e = new Float32Array(this.d.length * 2);
    e.set(this.d);
    this.d = e;
  }
  put(bx, by, bz, ax, ay, az, L, nx, ny, nz, hw, mat, tone, hue = 0.5, aux = 0.5) {
    if ((this.n + 1) * ST > this.d.length) this.grow();
    const d = this.d,
      o = this.n++ * ST,
      c = this.rx,
      s = this.rz;
    bx += this.ox;
    by += this.oy;
    bz += this.oz;
    d[o] = c * bx + s * bz;
    d[o + 1] = by;
    d[o + 2] = s * bx - c * bz;
    d[o + 3] = c * ax + s * az;
    d[o + 4] = ay;
    d[o + 5] = s * ax - c * az;
    d[o + 6] = L;
    d[o + 7] = c * nx + s * nz;
    d[o + 8] = ny;
    d[o + 9] = s * nx - c * nz;
    d[o + 10] = hw;
    d[o + 11] = mat;
    d[o + 12] = tone;
    d[o + 13] = hue;
    d[o + 14] = this.flex;
    d[o + 15] = this.phase;
    d[o + 16] = 1;
    d[o + 17] = aux;
  }
  el(b, a, L, n, hw, mat, tone, hue, aux) {
    this.put(b[0], b[1], b[2], a[0], a[1], a[2], L, n[0], n[1], n[2], hw, mat, tone, hue, aux);
  }
  seg(a, b, ra, rb, mat, tone = 0.5) {
    const x = b[0] - a[0],
      y = b[1] - a[1],
      z = b[2] - a[2],
      L = Math.hypot(x, y, z);
    if (L < 1e-4) return;
    this.put(a[0], a[1], a[2], x / L, y / L, z / L, L, 0, 1, 0, ra, mat, tone, 0.5, clamp(rb / ra, 0, 1));
  }
  path(P, r0, r1, thick, thin, tone = 0.5, cut = 0.009, f0 = this.flex, f1 = this.flex, pw = 1) {
    const n = P.length - 1,
      keep = this.flex;
    for (let i = 0; i < n; i++) {
      const t0 = i / n,
        t1 = (i + 1) / n,
        ra = mix(r0, r1, Math.pow(t0, pw)),
        rb = mix(r0, r1, Math.pow(t1, pw));
      this.flex = mix(f0, f1, t1);
      this.seg(P[i], P[i + 1], ra, rb, ra >= cut ? thick : thin, tone);
    }
    this.flex = keep;
  }
}

export function area(d, o) {
  const k = KIND[d[o + 11]],
    L = d[o + 6],
    w = d[o + 10];
  switch (k) {
    case NEEDLE:
      return L * w * 1.3;
    case LEAF:
      return L * w * 1.35;
    case WOOD:
    case TWIG:
      return L * w * 1.6;
    case BLADE:
      return L * w * 1.2;
    default:
      return w * w * 3;
  }
}

const SKY = (() => {
  const a = [],
    N = 18;
  for (let i = 0; i < N; i++) {
    const y = -0.1 + 1.1 * ((i + 0.5) / N),
      r = Math.sqrt(1 - y * y),
      t = i * 2.39996;
    a.push([r * Math.cos(t), y, r * Math.sin(t)]);
  }
  return a;
})();

const SKY_W = Float64Array.from(SKY, ([, dy]) => 0.35 + Math.max(0, dy));
const SKY_SUM = SKY_W.reduce((s, w) => s + w, 0);
const SKY_F = Float64Array.from(SKY.flat());

function skyPaths(reach, nx, ny, nz) {
  const S = [];
  for (let s = 0, st = 1; s < reach; s += st) {
    S.push(st);
    if (s > 6) st = 1.6;
  }
  const n = S.length,
    J = SKY.length,
    sy = nx * nz;
  const off = new Int32Array(J * n),
    col = new Int32Array(J * n),
    hgt = new Float64Array(J * n);
  const roomX = new Int32Array(J * nx),
    roomY = new Int32Array(J * ny),
    roomZ = new Int32Array(J * nz);
  const near = (p) => {
    const f = p - Math.floor(p);
    return f < 1e-9 || f > 1 - 1e-9;
  };
  const room = (out, base, size, D, low) => {
    for (let a = 0; a < size; a++) {
      let i = 0;
      while (i < n && D[i] + a < size && (!low || D[i] + a >= 0)) i++;
      out[base + a] = i;
    }
  };
  const DX = new Int32Array(n),
    DY = new Int32Array(n),
    DZ = new Int32Array(n);
  for (let j = 0; j < J; j++) {
    const [dx, dy, dz] = SKY[j];
    let px = 0.5 + dx * 0.8,
      py = 0.5 + dy * 0.8,
      pz = 0.5 + dz * 0.8;
    for (let i = 0; i < n; i++) {
      if (near(px) || near(py) || near(pz)) return null;
      const a = Math.floor(px),
        b = Math.floor(py),
        c = Math.floor(pz),
        o = j * n + i;
      DX[i] = a;
      DY[i] = b;
      DZ[i] = c;
      col[o] = c * nx + a;
      off[o] = b * sy + c * nx + a;
      hgt[o] = py;
      const st = S[i + 1] ?? 1.6;
      px += dx * st;
      py += dy * st;
      pz += dz * st;
    }
    room(roomX, j * nx, nx, DX, true);
    room(roomY, j * ny, ny, DY, false);
    room(roomZ, j * nz, nz, DZ, true);
  }
  return { n, S: Float64Array.from(S), off, col, hgt, roomX, roomY, roomZ };
}

function walk(a, b, c, dx, dy, dz, D, G, nx, ny, nz, K, reach) {
  const sy = nx * nz;
  let px = a + 0.5 + dx * 0.8,
    py = b + 0.5 + dy * 0.8,
    pz = c + 0.5 + dz * 0.8,
    t = 0,
    st = 1;
  for (let s = 0; s < reach; s += st) {
    if (px < 0 || pz < 0 || px >= nx || pz >= nz || py >= ny) break;
    const q = (pz | 0) * nx + (px | 0);
    if (py < G[q]) {
      t += (dy < 0.15 ? 0.3 : 2) / K;
      break;
    }
    t += D[(py | 0) * sy + q] * st;
    if (t * K > 4) break;
    if (s > 6) st = 1.6;
    px += dx * st;
    py += dy * st;
    pz += dz * st;
  }
  return t;
}

function traceSky(idx, P, D, G, nx, ny, nz, K, reach, T) {
  const sy = nx * nz,
    a = idx % nx,
    c = ((idx / nx) | 0) % nz,
    b = (idx / sy) | 0,
    c0 = c * nx + a;
  let sum = 0,
    vx = 0,
    vy = 0,
    vz = 0;
  for (let j = 0; j < SKY.length; j++) {
    const dx = SKY_F[j * 3],
      dy = SKY_F[j * 3 + 1],
      dz = SKY_F[j * 3 + 2];
    let t = 0;
    if (!P) t = walk(a, b, c, dx, dy, dz, D, G, nx, ny, nz, K, reach);
    else {
      const { S, off, col, hgt } = P,
        o = j * P.n,
        m = Math.min(P.roomX[j * nx + a], P.roomY[j * ny + b], P.roomZ[j * nz + c]);
      for (let i = 0; i < m; i++) {
        if (b + hgt[o + i] < G[c0 + col[o + i]]) {
          t += (dy < 0.15 ? 0.3 : 2) / K;
          break;
        }
        t += D[idx + off[o + i]] * S[i];
        if (t * K > 4) break;
      }
    }
    const v = t === 0 ? 1 : Math.exp(-t * K),
      w = SKY_W[j];
    sum += v * w;
    vx += dx * v * w;
    vy += dy * v * w;
    vz += dz * v * w;
  }
  const o = idx * 4;
  T[o] = sum / SKY_SUM;
  T[o + 1] = vx / SKY_SUM;
  T[o + 2] = vy / SKY_SUM;
  T[o + 3] = vz / SKY_SUM;
}

export function bakeSky(S, ground, o = {}) {
  const d = S.d,
    n = S.n;
  if (!n) return null;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++) {
    const q = i * ST;
    for (let a = 0; a < 3; a++) {
      const v = d[q + a];
      if (v < lo[a]) lo[a] = v;
      if (v > hi[a]) hi[a] = v;
    }
  }
  const ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  const cell = Math.max(o.cell || 0.08, Math.max(...ext) / (o.maxCells || 90));
  const nx = Math.ceil(ext[0] / cell) + 3,
    ny = Math.ceil(ext[1] / cell) + 3,
    nz = Math.ceil(ext[2] / cell) + 3;
  const x0 = lo[0] - cell,
    y0 = lo[1] - cell,
    z0 = lo[2] - cell,
    M = nx * ny * nz,
    sy = nx * nz;
  const D = new Float32Array(M),
    inv = 1 / (cell * cell * cell);
  for (let i = 0; i < n; i++) {
    const q = i * ST,
      k = KIND[d[q + 11]],
      L = d[q + 6];
    const A = area(d, q) * inv * (k === BLADE ? 0.5 : 1),
      m = Math.max(1, Math.ceil(L / cell));
    for (let s = 0; s < m; s++) {
      const f = ((s + 0.5) / m) * L;
      const a = clamp(((d[q] + d[q + 3] * f - x0) / cell) | 0, 0, nx - 1),
        b = clamp(((d[q + 1] + d[q + 4] * f - y0) / cell) | 0, 0, ny - 1),
        c = clamp(((d[q + 2] + d[q + 5] * f - z0) / cell) | 0, 0, nz - 1);
      D[b * sy + c * nx + a] += A / m;
    }
  }
  const G = new Float32Array(nx * nz);
  for (let c = 0; c < nz; c++)
    for (let a = 0; a < nx; a++) G[c * nx + a] = (ground(x0 + (a + 0.5) * cell, z0 + (c + 0.5) * cell) - y0) / cell;
  const K = (o.k ?? 0.5) * cell,
    reach = Math.ceil((o.reach || 2.2) / cell);
  const G2 = Float64Array.from(G, (g) => (g - 0.5 > 0 ? g - 0.5 : 0)),
    P = skyPaths(reach, nx, ny, nz);
  const T = new Float32Array(M * 4),
    seen = new Uint8Array(M);
  const sd = o.sun || [-0.82, 0.5, 0.27],
    sl = Math.hypot(sd[0], sd[1], sd[2]) || 1;
  const L0 = [sd[0] / sl, Math.max(0.1, sd[1] / sl), sd[2] / sl],
    hl = Math.hypot(L0[0], L0[2]) || 1;
  const tx = -L0[2] / hl,
    tz = L0[0] / hl;
  const cone = [
    [0, 0.16],
    [0.2, -0.1],
    [-0.2, -0.1],
  ].map(([u, v]) => {
    const x = L0[0] + tx * u,
      y = Math.max(0.05, L0[1] + v),
      z = L0[2] + tz * u,
      l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  });
  const tau = new Float32Array(M).fill(-1);
  const beamAt = (idx) => {
    if (tau[idx] >= 0) return tau[idx];
    const a = idx % nx,
      c = ((idx / nx) | 0) % nz,
      b = (idx / sy) | 0;
    let t = 0;
    for (let j = 0; j < 3; j++) {
      const [dx, dy, dz] = cone[j];
      let px = a + 0.5 + dx,
        py = b + 0.5 + dy,
        pz = c + 0.5 + dz,
        st = 1,
        acc = 0;
      for (let s = 0; s < 28; s++) {
        if (px < 0 || pz < 0 || px >= nx || pz >= nz || py >= ny) break;
        acc += D[(py | 0) * sy + (pz | 0) * nx + (px | 0)] * st;
        if (s > 3) st = Math.min(4, st * 1.2);
        px += dx * st;
        py += dy * st;
        pz += dz * st;
      }
      t += acc;
    }
    return (tau[idx] = (t / 3) * K);
  };
  const CVT = (S.cv = new Float32Array(n * 2));
  const bend = o.bend ?? 0.6,
    floor = o.floor,
    sun = o.sun,
    warm = o.warm ?? 1;
  const OFF = [0, 1, nx, nx + 1, sy, sy + 1, sy + nx, sy + nx + 1];
  for (let i = 0; i < n; i++) {
    const q = i * ST,
      k = KIND[d[q + 11]],
      h = d[q + 6] * (k === BLADE ? 0.7 : 0.55);
    let fx = clamp((d[q] + d[q + 3] * h - x0) / cell - 0.5, 0, nx - 1.001),
      fy = clamp((d[q + 1] + d[q + 4] * h - y0) / cell - 0.5, 0, ny - 1.001),
      fz = clamp((d[q + 2] + d[q + 5] * h - z0) / cell - 0.5, 0, nz - 1.001);
    const a = fx | 0,
      b = fy | 0,
      c = fz | 0;
    fx -= a;
    fy -= b;
    fz -= c;
    const base = b * sy + c * nx + a;
    let a0 = 0,
      a1 = 0,
      a2 = 0,
      a3 = 0,
      tt = 0;
    for (let j = 0; j < 8; j++) {
      const w = (j & 1 ? fx : 1 - fx) * (j & 2 ? fz : 1 - fz) * (j & 4 ? fy : 1 - fy);
      const e = base + OFF[j];
      if (!seen[e]) {
        seen[e] = 1;
        traceSky(e, P, D, G2, nx, ny, nz, K, reach, T);
      }
      tt += beamAt(e) * w;
      const p = e * 4;
      a0 += T[p] * w;
      a1 += T[p + 1] * w;
      a2 += T[p + 2] * w;
      a3 += T[p + 3] * w;
    }
    CVT[i * 2] = tt;
    CVT[i * 2 + 1] = (b + fy + 0.5 - G[c * nx + a]) * cell;
    d[q + 16] = sat(floor ? floor + (1 - floor) * a0 : a0);
    if (k === NEEDLE || k === BUD) {
      const l = Math.hypot(a1, a2, a3) + 1e-5,
        wgt = bend * sat(l * 4);
      const X = d[q + 7] * (1 - wgt) + (a1 / l) * wgt,
        Y = d[q + 8] * (1 - wgt) + (a2 / l) * wgt,
        Z = d[q + 9] * (1 - wgt) + (a3 / l) * wgt;
      const m = Math.hypot(X, Y, Z) || 1;
      d[q + 7] = X / m;
      d[q + 8] = Y / m;
      d[q + 9] = Z / m;
      if (k === NEEDLE && sun) {
        const e = sat(0.5 + 0.9 * (d[q + 7] * sun[0] + d[q + 8] * sun[1] * 0.6 + d[q + 9] * sun[2])) * sat(a0 * 1.8);
        d[q + 12] += (e - 0.35) * 0.3 * warm;
        d[q + 13] += (e - 0.35) * 0.35 * warm;
      }
    }
  }
  const smp = [];
  for (let i = 0; i < n; i += Math.max(1, (n / 2000) | 0)) smp.push(CVT[i * 2]);
  smp.sort((u, v) => u - v);
  const mid = Math.max(0.4, smp[smp.length >> 1] || 1);
  for (let i = 0; i < n; i++) CVT[i * 2] = Math.exp((-0.9 * CVT[i * 2]) / mid);
  return { lo, hi };
}
