import { V, clamp, mix, ss, nz3, fb3, sg3 } from './ground-font-geo.js';
function weld(m) {
  const n = m.n,
    d = m.d;
  let size = 1;
  while (size < n * 2) size <<= 1;
  const T = new Int32Array(size).fill(-1),
    W = new Int32Array(n),
    K = new Int32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const o = i * 20,
      a = Math.round(d[o] * 4000),
      b = Math.round(d[o + 1] * 4000),
      c = Math.round(d[o + 2] * 4000);
    K[i * 3] = a;
    K[i * 3 + 1] = b;
    K[i * 3 + 2] = c;
    let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & (size - 1);
    for (;;) {
      const t = T[h];
      if (t < 0) {
        T[h] = i;
        W[i] = i;
        break;
      }
      if (K[t * 3] === a && K[t * 3 + 1] === b && K[t * 3 + 2] === c) {
        W[i] = t;
        break;
      }
      h = (h + 1) & (size - 1);
    }
  }
  return W;
}
function refine(m, zones, passes = 4) {
  for (let pass = 0; pass < passes; pass++) {
    const I = m.idx,
      ni = m.ni,
      Z = new Int8Array(m.n).fill(-1);
    for (let i = 0; i < m.n; i++) {
      const o = i * 20,
        d = m.d;
      for (let k = 0; k < zones.length; k++) {
        const z = zones[k],
          dx = d[o] - z.p[0],
          dy = (d[o + 1] - z.p[1]) * (z.sy || 1),
          dz = d[o + 2] - z.p[2];
        if (dx * dx + dy * dy + dz * dz < z.r * z.r) {
          Z[i] = k;
          break;
        }
      }
    }
    const split = new Map();
    const edge = (a, b) => {
      if (Z[a] < 0 && Z[b] < 0) return -1;
      const key = a < b ? a * 1048576 + b : b * 1048576 + a;
      const had = split.get(key);
      if (had !== undefined) return had;
      const d = m.d,
        A = a * 20,
        B = b * 20,
        h = zones[Z[a] >= 0 ? Z[a] : Z[b]].h,
        l = Math.hypot(d[A] - d[B], d[A + 1] - d[B + 1], d[A + 2] - d[B + 2]);
      let v = -1;
      if (l > h * 1.3) {
        if (m.n >= m.cap) m.grow();
        v = m.n++;
        const D = m.d,
          C = v * 20;
        for (let k = 0; k < 20; k++) D[C + k] = 0.5 * (D[A + k] + D[B + k]);
        D[C + 10] = D[A + 10];
        D[C + 19] = D[A + 19];
      }
      split.set(key, v);
      return v;
    };
    const out = new Uint32Array(ni * 4 + 1024);
    let n = 0,
      any = 0;
    const T = (a, b, c) => {
      out[n++] = a;
      out[n++] = b;
      out[n++] = c;
    };
    for (let t = 0; t < ni; t += 3) {
      let a = I[t],
        b = I[t + 1],
        c = I[t + 2];
      if (Z[a] < 0 && Z[b] < 0 && Z[c] < 0) {
        T(a, b, c);
        continue;
      }
      let ab = edge(a, b),
        bc = edge(b, c),
        ca = edge(c, a);
      const k = (ab >= 0) + (bc >= 0) + (ca >= 0);
      if (!k) {
        T(a, b, c);
        continue;
      }
      any++;
      if (k === 3) {
        T(a, ab, ca);
        T(ab, b, bc);
        T(ca, bc, c);
        T(ab, bc, ca);
        continue;
      }
      while (k === 1 ? ab < 0 : ca >= 0) {
        [a, b, c, ab, bc, ca] = [b, c, a, bc, ca, ab];
      }
      if (k === 1) {
        T(a, ab, c);
        T(ab, b, c);
      } else {
        T(ab, b, bc);
        T(a, ab, bc);
        T(a, bc, c);
      }
    }
    m.idx = out;
    m.ni = n;
    if (!any) break;
  }
}
function normals(m, W) {
  const d = m.d,
    I = m.idx,
    n = m.n,
    A = new Float32Array(n * 3);
  for (let t = 0; t < m.ni; t += 3) {
    const a = I[t] * 20,
      b = I[t + 1] * 20,
      c = I[t + 2] * 20;
    const ux = d[b] - d[a],
      uy = d[b + 1] - d[a + 1],
      uz = d[b + 2] - d[a + 2],
      vx = d[c] - d[a],
      vy = d[c + 1] - d[a + 1],
      vz = d[c + 2] - d[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    for (let e = 0; e < 3; e++) {
      const w = W[I[t + e]] * 3;
      A[w] += nx;
      A[w + 1] += ny;
      A[w + 2] += nz;
    }
  }
  for (let i = 0; i < n; i++) {
    const w = W[i] * 3,
      o = i * 20 + 3,
      l = Math.hypot(A[w], A[w + 1], A[w + 2]);
    if (l < 1e-14) {
      d[o] = 0;
      d[o + 1] = 1;
      d[o + 2] = 0;
    } else {
      d[o] = A[w] / l;
      d[o + 1] = A[w + 1] / l;
      d[o + 2] = A[w + 2] / l;
    }
  }
}
function curvature(m, W, cen) {
  const d = m.d,
    I = m.idx,
    n = m.n,
    A = new Float32Array(n),
    C = new Float32Array(n);
  for (let t = 0; t < m.ni; t += 3)
    for (let e = 0; e < 3; e++) {
      const i0 = I[t + e],
        i1 = I[t + ((e + 1) % 3)],
        a = i0 * 20,
        b = i1 * 20,
        wa = W[i0],
        wb = W[i1];
      if (wa === wb) continue;
      const dx = d[b] - d[a],
        dy = d[b + 1] - d[a + 1],
        dz = d[b + 2] - d[a + 2],
        l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l < 1e-6) continue;
      const k = (1 / (l * Math.sqrt(Math.max(l, 0.004)))) * 0.12;
      A[wa] -= (dx * d[a + 3] + dy * d[a + 4] + dz * d[a + 5]) * k;
      A[wb] += (dx * d[b + 3] + dy * d[b + 4] + dz * d[b + 5]) * k;
      C[wa]++;
      C[wb]++;
      if (cen) {
        cen[wa * 3] += d[b];
        cen[wa * 3 + 1] += d[b + 1];
        cen[wa * 3 + 2] += d[b + 2];
        cen[wb * 3] += d[a];
        cen[wb * 3 + 1] += d[a + 1];
        cen[wb * 3 + 2] += d[a + 2];
      }
    }
  for (let i = 0; i < n; i++)
    if (C[i]) {
      A[i] /= C[i];
      if (cen) {
        cen[i * 3] /= C[i];
        cen[i * 3 + 1] /= C[i];
        cen[i * 3 + 2] /= C[i];
      }
    }
  return A;
}
function blur(m, W, A) {
  const I = m.idx,
    n = m.n,
    B = new Float32Array(n),
    C = new Float32Array(n);
  for (let t = 0; t < m.ni; t += 3) {
    const a = W[I[t]],
      b = W[I[t + 1]],
      c = W[I[t + 2]],
      s = A[a] + A[b] + A[c];
    B[a] += s;
    B[b] += s;
    B[c] += s;
    C[a] += 3;
    C[b] += 3;
    C[c] += 3;
  }
  for (let i = 0; i < n; i++) B[i] = C[i] ? 0.5 * A[i] + (0.5 * B[i]) / C[i] : A[i];
  return B;
}
class Vox {
  constructor(m, h = 0.025) {
    const d = m.d,
      I = m.idx;
    let lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < m.n; i++)
      for (let k = 0; k < 3; k++) {
        const v = d[i * 20 + k];
        if (v < lo[k]) lo[k] = v;
        if (v > hi[k]) hi[k] = v;
      }
    lo = lo.map((v) => v - 3 * h);
    const N = lo.map((v, k) => Math.ceil((hi[k] - v) / h) + 4);
    this.lo = lo;
    this.N = N;
    this.h = h;
    const G = (this.G = new Uint8Array(N[0] * N[1] * N[2])),
      [nx, ny] = N,
      inv = 1 / h;
    for (let t = 0; t < m.ni; t += 3) {
      const a = I[t] * 20,
        b = I[t + 1] * 20,
        c = I[t + 2] * 20;
      const ax = d[a],
        ay = d[a + 1],
        az = d[a + 2],
        ux = d[b] - ax,
        uy = d[b + 1] - ay,
        uz = d[b + 2] - az,
        vx = d[c] - ax,
        vy = d[c + 1] - ay,
        vz = d[c + 2] - az;
      const s = Math.min(
        60,
        1 +
          Math.floor(
            Math.max(Math.abs(ux), Math.abs(uy), Math.abs(uz), Math.abs(vx), Math.abs(vy), Math.abs(vz)) * inv * 1.3,
          ),
      );
      for (let i = 0; i <= (s > 1 ? s : 0); i++)
        for (let j = 0; j <= (s > 1 ? s - i : 0); j++) {
          const u = i / s,
            v = j / s;
          G[
            Math.floor((ax + ux * u + vx * v - lo[0]) * inv) +
              nx *
                (Math.floor((ay + uy * u + vy * v - lo[1]) * inv) +
                  ny * Math.floor((az + uz * u + vz * v - lo[2]) * inv))
          ] = 1;
        }
    }
  }
  hit(x, y, z) {
    const h = this.h,
      i = Math.floor((x - this.lo[0]) / h),
      j = Math.floor((y - this.lo[1]) / h),
      k = Math.floor((z - this.lo[2]) / h),
      N = this.N;
    return i < 0 || j < 0 || k < 0 || i >= N[0] || j >= N[1] || k >= N[2] ? 0 : this.G[i + N[0] * (j + N[1] * k)];
  }
  trace(x, y, z, dx, dy, dz, R) {
    const h = this.h * 1.2;
    for (let t = h; t < R; t += h * (1 + t * 3)) {
      if (this.hit(x + dx * t, y + dy * t, z + dz * t)) return t;
    }
    return R;
  }
}
const DIRS = [];
{
  for (let i = 0; i < 26; i++) {
    const y = 1 - (2 * (i + 0.5)) / 26,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    DIRS.push([r * Math.cos(a), y, r * Math.sin(a)]);
  }
}
const NT2 = Float32Array.from({ length: 1024 }, (_, i) => {
  let h = Math.imul(i + 1, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
});
const hash = (i) => NT2[(i * 7 + (i >> 3)) & 1023];
export function comb(u, drop, pitch, len, cover, seed) {
  if (drop < -0.03 || drop > len) return 0;
  u += 0.012 * (nz3(drop * 4, seed, 3.3) - 0.5) * (1 + drop * 2);
  const c = Math.floor(u / pitch);
  let o = 0;
  for (let k = c - 1; k <= c + 1; k++) {
    const h = k + seed * 57,
      p = hash(h);
    if (p > cover) continue;
    const L = len * (0.4 + 0.6 * hash(h + 131)),
      t = Math.max(0, drop / L);
    if (t >= 1) continue;
    const w = pitch * (0.28 + 0.3 * hash(h + 257)) * (1 - 0.45 * t),
      d = Math.abs(u - (k + 0.2 + 0.6 * hash(h + 389)) * pitch);
    o = Math.max(o, (1 - ss(w * 0.5, w * 1.1, d)) * (1 - ss(0.55, 1, t)) * (0.7 + 0.3 * hash(h + 521)));
  }
  return o * ss(-0.03, 0.01, drop);
}
class Sites {
  constructor(c = 0.08) {
    this.c = c;
    this.M = new Map();
    this.n = 0;
  }
  key(i, j, k) {
    return i + 200 + (j + 200) * 512 + (k + 200) * 262144;
  }
  add(s) {
    this.n++;
    const c = this.c,
      r = s.r;
    for (let i = Math.floor((s.p[0] - r) / c); i <= Math.floor((s.p[0] + r) / c); i++)
      for (let j = Math.floor((s.p[1] - r) / c); j <= Math.floor((s.p[1] + r) / c); j++)
        for (let k = Math.floor((s.p[2] - r) / c); k <= Math.floor((s.p[2] + r) / c); k++) {
          const K = this.key(i, j, k);
          let L = this.M.get(K);
          if (!L) this.M.set(K, (L = []));
          L.push(s);
        }
  }
  get(x, y, z) {
    const c = this.c;
    return this.M.get(this.key(Math.floor(x / c), Math.floor(y / c), Math.floor(z / c)));
  }
}
export function weather(g, env) {
  const m = g.m;
  refine(m, env.zones || []);
  const d = m.d,
    n = m.n,
    R = g.rng;
  const W = weld(m);
  normals(m, W);
  const cen = new Float32Array(n * 3);
  let cv = blur(m, W, curvature(m, W, cen));
  const F = { water: 0, crust: 0, touch: 0, polish: 0, stain: 0, alg: 0 };
  const wat = new Float32Array(n),
    cru = new Float32Array(n),
    tou = new Float32Array(n),
    pol = new Float32Array(n),
    sta = new Float32Array(n),
    alg = new Float32Array(n),
    brk = new Float32Array(n),
    riv = new Float32Array(n),
    cdz = new Float32Array(n),
    spl = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (W[i] !== i) continue;
    const o = i * 20;
    F.water = d[o + 18];
    F.crust = d[o + 13];
    F.touch = 0;
    F.polish = 0;
    F.stain = 0;
    F.alg = 0;
    env.water(d[o], d[o + 1], d[o + 2], d[o + 3], d[o + 4], d[o + 5], Math.round(d[o + 10]), F);
    wat[i] = F.water;
    cru[i] = F.crust;
    tou[i] = F.touch;
    pol[i] = F.polish;
    sta[i] = F.stain;
    alg[i] = F.alg;
  }
  const cru0 = cru.slice();
  const S = new Sites(0.06),
    taken = new Set();
  for (const b of env.breaks) {
    const t0 = b.ax || [0.3, 1, 0.2],
      t = V.norm(V.mad(t0, b.n, -V.dot(t0, b.n)));
    S.add({ ...b, t, b: V.cross(b.n, t), r: b.r * (b.el || 1) * 1.7 + 0.1, r0: b.r, kind: 1 });
  }
  let placed = 0;
  for (let tries = 0; tries < 60000 && placed < env.chips; tries++) {
    const i = (R() * n) | 0;
    if (W[i] !== i || cv[i] < 0.22) continue;
    const o = i * 20;
    if ((env.rough[Math.round(d[o + 10])] ?? 1) < 0.6 || d[o + 10] === 8) continue;
    if (d[o + 16] > 0.3 || pol[i] > 0.3 || d[o + 1] < -0.05 || d[o + 8] > 0.5) continue;
    const want =
      (0.05 + 1.2 * tou[i] + 0.6 * wat[i] + (d[o + 2] > 0 ? 0.15 : 0)) *
      (0.2 + 2.2 * ss(0.45, 0.65, fb3(d[o] * 2.5, d[o + 1] * 2.5, d[o + 2] * 2.5 + 9)));
    if (
      R() > want ||
      cru[i] > 0.2 ||
      (d[o + 10] === 4 && d[o + 1] > 0.86 && d[o + 1] < 0.955) ||
      (Math.abs(d[o]) > 0.62 && d[o + 1] > 1.36 && d[o + 1] < 2.3)
    )
      continue;
    const key = S.key(Math.floor(d[o] / 0.07), Math.floor(d[o + 1] / 0.07), Math.floor(d[o + 2] / 0.07));
    if (taken.has(key)) continue;
    taken.add(key);
    placed++;
    const big = R() ** 2.5,
      r = 0.012 + 0.03 * big + 0.006 * tou[i];
    let nx = d[o + 3] + (R() - 0.5) * 0.7,
      ny = d[o + 4] + (R() - 0.5) * 0.7,
      nz = d[o + 5] + (R() - 0.5) * 0.7;
    const l = Math.hypot(nx, ny, nz);
    S.add({ p: [d[o], d[o + 1], d[o + 2]], n: [nx / l, ny / l, nz / l], r, depth: r * 0.3, kind: 0 });
  }
  const disp = new Float32Array(n * 3),
    L3 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    if (W[i] !== i) continue;
    const o = i * 20,
      x = d[o],
      y = d[o + 1],
      z = d[o + 2],
      nx = d[o + 3],
      ny = d[o + 4],
      nz = d[o + 5],
      free = 1 - clamp(d[o + 16], 0, 1),
      kind = Math.round(d[o + 10]);
    let ax = 0,
      ay = 0,
      az = 0;
    if (free > 0) {
      const wearK = clamp(0.35 + tou[i] + wat[i] * 0.7, 0, 1.3);
      const c = cv[i];
      const soft = Math.min(1, env.rough[kind] ?? 1);
      if (c > 0.08) {
        const cx = cen[i * 3] - x,
          cy = cen[i * 3 + 1] - y,
          cz = cen[i * 3 + 2] - z,
          l = Math.hypot(cx, cy, cz);
        if (l > 1e-6) {
          const k = Math.min(0.2 * wearK * ss(0.08, 0.5, c) * soft, (0.002 * wearK) / l);
          ax += cx * k;
          ay += cy * k;
          az += cz * k;
        }
      }
      const amp = (env.rough[kind] ?? 1) * (1 - 0.8 * pol[i]);
      let dd = amp * (0.0005 * sg3(x * 9, y * 9, z * 9) + 0.0015 * sg3(x * 2.3 + 7, y * 2.3, z * 2.3));
      if (c > 0.1) dd -= 0.0025 * soft * wearK * ss(0.08, 0.4, c) * nz3(x * 14, y * 14, z * 14);
      if (cru[i] > 0.02) {
        const u = x + z,
          v = x - z;
        const run = nz3(u * 24, y * 2.2, v * 24),
          lobe = nz3(x * 11 + 7, y * 8, z * 11),
          lumpN = nz3(x * 50, y * 40, z * 50);
        const f = y * (kind === 2 ? 19 : 14) + 100 + 2.6 * lobe + 0.9 * (1 - cru0[i]) + 1.2 * run,
          rip = f - Math.floor(f);
        let terr = rip < 0.35 ? Math.sin((rip / 0.35) * 1.5708) : Math.pow((1 - rip) / 0.65, 1.5);
        terr *= 0.4 + 0.8 * ss(0.3, 0.65, nz3(x * 17, y * 13 + 3, z * 17));
        const kk = ss(0.1, 0.45, cru[i] + 0.25 * (run - 0.5)) * ss(0.02, 0.15, cru[i]);
        cru[i] = kk;
        riv[i] = clamp(0.15 + 0.6 * terr + 0.5 * (lumpN - 0.5) + 0.4 * (run - 0.5), 0, 1);
        const thin = kind === 2 ? 1 : kind === 4 ? 0.35 : 0.6;
        const cd =
          env.crustDepth *
          thin *
          kk *
          (0.5 + 0.7 * Math.min(1, cru0[i])) *
          (0.3 + 0.8 * lobe + 0.6 * ss(0.3, 0.7, run) + 0.55 * terr + 0.2 * lumpN);
        cdz[i] = cd;
      }
      if (cdz[i]) {
        const h = Math.hypot(nx, nz) || 1,
          cd = d[o + 8] > 0.7 ? 0.3 * cdz[i] : cdz[i];
        ax += (nx / h) * cd;
        az += (nz / h) * cd;
        ay += 0.25 * ny * cd;
      }
      ax = (ax + nx * dd) * free;
      ay = (ay + ny * dd) * free;
      az = (az + nz * dd) * free;
    }
    if (free > 0 || d[o + 8] >= 0.8) {
      const list = S.get(x, y, z);
      if (list)
        for (const s of list) {
          if (free <= 0 && !s.kind) continue;
          const px = x - s.p[0],
            py = y - s.p[1],
            pz = z - s.p[2];
          const rr = s.r0 || s.r,
            l = Math.sqrt(px * px + py * py + pz * pz) / s.r;
          if (l > 1) continue;
          let fr;
          if (s.kind) {
            if (free < 0.8 && d[o + 8] < 0.8) continue;
            const along = px * s.n[0] + py * s.n[1] + pz * s.n[2],
              e1 = (px * s.t[0] + py * s.t[1] + pz * s.t[2]) / (rr * (s.el || 1)),
              e2 = px * s.b[0] + py * s.b[1] + pz * s.b[2];
            const j1 = nz3(x * 14 + 5, y * 14, z * 14) - 0.5,
              e = Math.hypot(e1, e2 / rr) + 0.25 * j1;
            if (free <= 0) fr = s.depth * 1.8 * (1 - ss(1.2, 2.0, e)) * ss(-0.2, -0.1, along);
            else if (e < 1.2) {
              const c1 = e1 * rr,
                fac =
                  Math.max(0, Math.abs(c1 - (0.2 * c1 * c1) / rr) / (s.el || 1) - 0.3 * rr) * 0.7 +
                  Math.max(0, Math.abs(e2 + 0.1 * c1) - 0.25 * rr) * 0.9;
              fr = Math.min(
                s.depth * 1.3,
                along +
                  s.depth -
                  ((fac * s.depth) / rr) * 1.8 +
                  s.depth * 0.3 * (nz3(x * 18, y * 18, z * 18) - 0.5) -
                  s.depth * 1.5 * ss(0.8, 1.2, e),
              );
            } else fr = 0;
            if (fr > 0) {
              ax -= s.n[0] * fr;
              ay -= s.n[1] * fr;
              az -= s.n[2] * fr;
              if (free > 0) brk[i] = Math.max(brk[i], clamp(fr / (s.depth * 0.35), 0, 1));
              spl[i] = 1;
            }
            continue;
          }
          if (l > 1) continue;
          fr =
            px * s.n[0] +
            py * s.n[1] +
            pz * s.n[2] +
            s.depth * (1 - l * l) +
            (nz3(x * 55, y * 55, z * 55) - 0.5) * s.depth * 0.5 -
            s.depth * 0.8 * ss(0.65, 1, l);
          if (fr > 0) {
            const k = Math.min(fr, s.depth * 1.6) * free;
            ax -= s.n[0] * k;
            ay -= s.n[1] * k;
            az -= s.n[2] * k;
            brk[i] = Math.max(brk[i], clamp(k / (s.depth * 0.5), 0, 0.7));
          }
        }
    }
    env.lean(x + ax, y + ay, z + az, kind, L3);
    disp[i * 3] = L3[0] - x;
    disp[i * 3 + 1] = L3[1] - y;
    disp[i * 3 + 2] = L3[2] - z;
  }
  for (let i = 0; i < n; i++) {
    const w = W[i] * 3,
      o = i * 20;
    d[o] += disp[w];
    d[o + 1] += disp[w + 1];
    d[o + 2] += disp[w + 2];
  }
  for (let it = 0; it < 2; it++) {
    const A = new Float32Array(n * 4),
      I = m.idx;
    for (let t = 0; t < m.ni; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = W[I[t + e]];
        if (!spl[a]) continue;
        const b = I[t + ((e + 1) % 3)] * 20;
        A[a * 4] += d[b];
        A[a * 4 + 1] += d[b + 1];
        A[a * 4 + 2] += d[b + 2];
        A[a * 4 + 3]++;
      }
    for (let i = 0; i < n; i++) {
      const a = W[i] * 4,
        o = i * 20;
      if (!A[a + 3]) continue;
      for (let k = 0; k < 3; k++) d[o + k] = mix(d[o + k], A[a + k] / A[a + 3], 0.5);
    }
  }
  normals(m, W);
  cv = curvature(m, W, null);
  const vox = new Vox(m, 0.022),
    occ = new Float32Array(n),
    near = new Float32Array(n),
    cache = new Map();
  for (let i = 0; i < n; i++) {
    if (W[i] !== i) continue;
    const o = i * 20,
      x = d[o],
      y = d[o + 1],
      z = d[o + 2],
      nx = d[o + 3],
      ny = d[o + 4],
      nz = d[o + 5];
    const q =
      (Math.floor(x / 0.04) + 64) |
      ((Math.floor(y / 0.04) + 64) << 7) |
      ((Math.floor(z / 0.04) + 64) << 14) |
      (((Math.round(nx) + 1) * 9 + (Math.round(ny) + 1) * 3 + Math.round(nz) + 1) << 21);
    let c = cache.get(q);
    if (!c) {
      const px = x + nx * 0.035,
        py = y + ny * 0.035,
        pz = z + nz * 0.035;
      let s = 0,
        s2 = 0,
        wsum = 0;
      const gy = env.ground(x, z);
      for (const D of DIRS) {
        const w = D[0] * nx + D[1] * ny + D[2] * nz;
        if (w < 0.2) continue;
        let t = vox.trace(px, py, pz, D[0], D[1], D[2], 0.7);
        if (D[1] < -0.05) t = Math.min(t, Math.max(0.02, (gy - py) / D[1]));
        s += w * (1 - ss(0.05, 0.7, t));
        s2 += w * (1 - ss(0.03, 0.2, t));
        wsum += w;
      }
      c = [s / (wsum || 1), s2 / (wsum || 1)];
      cache.set(q, c);
    }
    occ[i] = c[0];
    near[i] = c[1];
  }
  const occ2 = blur(m, W, blur(m, W, occ)),
    near2 = blur(m, W, near);
  const lum = (r, g_, b) => 0.2126 * r + 0.7152 * g_ + 0.0722 * b;
  for (let i = 0; i < n; i++) {
    const o = i * 20,
      w = W[i],
      x = d[o],
      y = d[o + 1],
      z = d[o + 2],
      ny = d[o + 4];
    const pc = d[o + 19],
      kind = d[o + 10],
      clean = kind === 8 ? 0.5 : 1,
      big = nz3(x * 1.3 + 3, y * 1.3, z * 1.3),
      mid = fb3(x * 6, y * 6 + 2, z * 6);
    const c = clamp((cv[w] - 0.1 * Math.sign(cv[w]) * Math.min(1, Math.abs(cv[w]) / 0.1)) * 1.4, -1, 1),
      chip = spl[w] ? brk[w] : brk[w] * 0.5;
    const cav = clamp(Math.max(d[o + 8], (ss(0.1, 0.6, -c) + 0.3 * near2[w] - 0.05) * (1 - 0.8 * chip)), 0, 1);
    const convex = ss(0.2, 0.7, c) * (1 - cav);
    const up = ss(0.4, 0.9, ny),
      wall = 1 - ss(0.85, 0.97, Math.abs(ny)),
      ag = y - env.ground(x, z),
      wild = env.wild(x, y, z);
    const crust = cru[w],
      water = clamp(wat[w], 0, 1),
      wet = Math.max(sta[w], water * 0.45),
      u = x + 0.9 * z;
    let run = 0;
    if (wall > 0 && env.ledge) run = env.ledge(x, y, z, u, Math.round(d[o + 10])) * wall;
    const climb = ag - 0.18 * (nz3(u * 7, 2.2, 8.8) - 0.5) - 0.1 * (big - 0.5),
      grime = clean * Math.max(ss(0.65, 0.05, climb), 0.6 * ss(0.62, 0.1, y));
    let moss = Math.max(ss(0.2, 0.75, cav) * (0.65 + 0.25 * big), 0.45 * near2[w] * up) * wild * 0.6;
    moss += ss(0.4, 0.0, ag) * 0.55 * wild;
    moss = clamp(
      Math.max(moss, alg[w] * 0.8, run * 0.25 * wild) * clean * (1 - 0.8 * pol[w]) * (1 - 0.5 * tou[w]),
      0,
      1,
    );
    const wear =
      0.8 *
      clamp(
        Math.max(d[o + 9] * 0.8, convex * 0.7 + tou[w] * (0.1 + 0.6 * Math.max(convex, up * 0.6)), chip * 0.8, pol[w]) *
          (1 - 0.7 * cav) *
          (1 - 0.6 * crust),
        0,
        1,
      );
    const tone = 0.975 + 0.05 * ((pc * 7.13) % 1),
      warm = ((pc * 3.71) % 1) - 0.5;
    const k = tone * (0.96 + 0.08 * big) * (0.98 + 0.04 * mid);
    let r = 0.296 * k * (1 + 0.025 * warm),
      gg = 0.269 * k,
      b = 0.225 * k * (1 - 0.03 * warm);
    const to = (R_, G_, B_, t) => {
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      r += (R_ - r) * t;
      gg += (G_ - gg) * t;
      b += (B_ - b) * t;
    };
    to(0.33, 0.305, 0.26, 0.5 * wear + 0.3 * chip);
    to(0.09, 0.084, 0.07, run);
    to(0.11, 0.1, 0.08, 0.8 * grime);
    if (wet > 0.01) to(0.08, 0.076, 0.062, 0.85 * ss(0.05, 0.8, wet));
    const cr = ss(0.15, 0.8, crust) * (1 - 0.8 * ss(0.45, 0.85, sta[w])),
      tk = 0.9 + 0.14 * riv[w];
    to(0.3 * tk, 0.284 * tk, 0.25 * tk, 0.75 * cr);
    to(0.065, 0.058, 0.048, 0.72 * cav * (0.5 + 0.5 * cav) + 0.6 * d[o + 17] + 0.2 * ss(-0.2, -0.9, ny));
    to(0.085, 0.098, 0.055, (0.3 * ss(0.35, 1, moss) + 0.3 * alg[w]) * (1 - 0.7 * cr));
    const lm = lum(r, gg, b),
      cap = lm > 0.265 ? (0.265 + 0.025 * (1 - Math.exp((0.265 - lm) / 0.025))) / lm : 1;
    const ao = clamp(1.04 - 0.36 * occ2[w] - 0.4 * cav * cav, 0.35, 1);
    d[o + 8] = r * cap;
    d[o + 9] = gg * cap;
    d[o + 10] = b * cap;
    d[o + 11] = ao;
    d[o + 12] = 0;
    d[o + 13] = c;
    d[o + 14] = 0;
    d[o + 15] = cav;
    d[o + 16] = Math.max(wear, kind === 8 ? 0.4 : kind === 4 || kind === 6 ? 0.3 * (1 - cav) : 0);
    d[o + 17] = moss;
    d[o + 18] = Math.max(water, 0.2 * run);
    d[o + 19] = pc;
  }
  return placed;
}
