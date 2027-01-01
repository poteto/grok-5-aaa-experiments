export const TAU = Math.PI * 2,
  GOLDEN = 2.39996;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const smoothstep = sstep;
export const mix3 = (a, b, t, k = 1) => [lerp(a[0], b[0], t) * k, lerp(a[1], b[1], t) * k, lerp(a[2], b[2], t) * k];
export function rng(seed) {
  let a = (Math.imul(seed >>> 0, 0x9e3779b1) ^ 0x5bd1e995) >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * f());
  f.gauss = () => {
    let u = 0;
    while (u === 0) u = f();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * f());
  };
  f.g = () => (f() + f() + f() - 1.5) * 2;
  f.pick = (l) => l[(f() * l.length) | 0];
  f.logn = (med, sig, lo = med * 0.3, hi = med * 3) => clamp(med * Math.exp(sig * f.gauss()), lo, hi);
  f.count = (lam) => {
    const k = Math.floor(lam);
    return k + (f() < lam - k ? 1 : 0);
  };
  return f;
}
export const hash2 = (i, j, s = 0) => {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

export const nrm = (x, y, z) => {
  const l = Math.sqrt(x * x + y * y + z * z) || 1;
  return [x / l, y / l, z / l];
};
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const nv = (a) => nrm(a[0], a[1], a[2]);
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export function perp(d) {
  const a = Math.abs(d[1]) < 0.9 ? nrm(d[2], 0, -d[0]) : nrm(0, d[2], -d[1]);
  return [a, cross(d, a)];
}
export function spin(d, ang, az) {
  const [a, b] = perp(d),
    s = Math.sin(ang),
    c = Math.cos(ang),
    ca = Math.cos(az) * s,
    sa = Math.sin(az) * s;
  return [d[0] * c + a[0] * ca + b[0] * sa, d[1] * c + a[1] * ca + b[1] * sa, d[2] * c + a[2] * ca + b[2] * sa];
}

export const dirAT = (az, th) => [Math.cos(az) * Math.sin(th), Math.cos(th), Math.sin(az) * Math.sin(th)];

export const M_GRASS = 0,
  M_WOOD = 1,
  M_SNOW = 2,
  M_SEED = 3,
  M_NEEDLE = 4,
  M_FLUFF = 5,
  M_LEAF = 6,
  M_FINE = 7;

export const K_SNOW = 0,
  K_BARK = 1,
  K_BIRCH = 2,
  K_THATCH = 3,
  K_CORE = 4;

export const RW = 18;
export class Fibers {
  constructor(cap = 4096) {
    this.d = new Float32Array(cap * RW);
    this.n = 0;
    this.strand = 0;
    this.prio = 1;
  }
  begin(prio = 1) {
    this.strand++;
    this.prio = prio;
    return this;
  }
  put(ax, ay, az, bx, by, bz, ra, rb, c, k, mat, sa, sb = sa, op = 1, ao = 1) {
    if ((this.n + 1) * RW > this.d.length) {
      const e = new Float32Array(this.d.length * 2);
      e.set(this.d);
      this.d = e;
    }
    const o = this.n++ * RW,
      d = this.d;
    d[o] = ax;
    d[o + 1] = ay;
    d[o + 2] = az;
    d[o + 3] = ra;
    d[o + 4] = bx;
    d[o + 5] = by;
    d[o + 6] = bz;
    d[o + 7] = rb;
    d[o + 8] = c[0] * k;
    d[o + 9] = c[1] * k;
    d[o + 10] = c[2] * k;
    d[o + 11] = ao;
    d[o + 12] = mat;
    d[o + 13] = sa;
    d[o + 14] = this.strand;
    d[o + 15] = op;
    d[o + 16] = sb;
    d[o + 17] = this.prio;
  }
  seg(a, b, ra, rb, c, k, mat, sa, sb = sa, op = 1) {
    this.put(a[0], a[1], a[2], b[0], b[1], b[2], ra, rb, c, k, mat, sa, sb, op);
  }
  line(P, o) {
    const n = P.length - 1,
      { r0, r1, c, c1, k = 1, k0 = 1, k1 = 1, mat = 0, s0 = 0, s1 = 0, op = 1, tp = 1, sp = 1.5 } = o;
    let ra = r0,
      sa = s0;
    for (let i = 0; i < n; i++) {
      const t = (i + 1) / n,
        m = (i + 0.5) / n,
        rb = r0 + (r1 - r0) * (tp === 1 ? t : Math.pow(t, tp)),
        sb = s0 + (s1 - s0) * Math.pow(t, sp);
      this.seg(P[i], P[i + 1], ra, rb, c1 ? mix3(c, c1, m) : c, k * lerp(k0, k1, m), mat, sa, sb, op);
      ra = rb;
      sa = sb;
    }
  }
  append(F, x, y, z, rot = 0, s = 1, k = 1) {
    const c = Math.cos(rot) * s,
      sn = Math.sin(rot) * s,
      base = this.strand + 1;
    let mx = 0;
    for (let i = 0; i < F.n; i++) {
      if ((this.n + 1) * RW > this.d.length) {
        const e = new Float32Array(this.d.length * 2);
        e.set(this.d);
        this.d = e;
      }
      const o = i * RW,
        q = this.n++ * RW,
        a = F.d,
        d = this.d;
      for (let j = 0; j < RW; j++) d[q + j] = a[o + j];
      for (let e = 0; e < 8; e += 4) {
        d[q + e] = x + c * a[o + e] - sn * a[o + e + 2];
        d[q + e + 1] = y + a[o + e + 1] * s;
        d[q + e + 2] = z + sn * a[o + e] + c * a[o + e + 2];
        d[q + e + 3] = a[o + e + 3] * s;
      }
      d[q + 8] *= k;
      d[q + 9] *= k;
      d[q + 10] *= k;
      d[q + 14] = base + a[o + 14];
      if (a[o + 14] > mx) mx = a[o + 14];
    }
    this.strand = base + mx;
  }
}

export const MW = 16;
export class MeshB {
  constructor() {
    this.v = [];
    this.i = [];
    this.n = 0;
  }
  vert(p, n, u, v, c, ao, kind, snow = 0, aux = 0) {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], u, v, c[0], c[1], c[2], ao, kind, snow, aux, 0);
    return this.n++;
  }
  tri(a, b, c) {
    this.i.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.i.push(a, b, c, a, c, d);
  }
}

export function makeNoise(seed = 1) {
  const r = rng(seed);
  const perm = new Uint8Array(512);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const grad3 = [
    [1, 1, 0],
    [-1, 1, 0],
    [1, -1, 0],
    [-1, -1, 0],
    [1, 0, 1],
    [-1, 0, 1],
    [1, 0, -1],
    [-1, 0, -1],
    [0, 1, 1],
    [0, -1, 1],
    [0, 1, -1],
    [0, -1, -1],
  ];
  const F2 = 0.5 * (Math.sqrt(3) - 1),
    G2 = (3 - Math.sqrt(3)) / 6;
  function simplex2(xin, yin) {
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s),
      j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const x0 = xin - (i - t),
      y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0,
      j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2,
      y1 = y0 - j1 + G2,
      x2 = x0 - 1 + 2 * G2,
      y2 = y0 - 1 + 2 * G2;
    const ii = i & 255,
      jj = j & 255;
    let n = 0;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 > 0) {
      const g = grad3[perm[ii + perm[jj]] % 12];
      t0 *= t0;
      n += t0 * t0 * (g[0] * x0 + g[1] * y0);
    }
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 > 0) {
      const g = grad3[perm[ii + i1 + perm[jj + j1]] % 12];
      t1 *= t1;
      n += t1 * t1 * (g[0] * x1 + g[1] * y1);
    }
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 > 0) {
      const g = grad3[perm[ii + 1 + perm[jj + 1]] % 12];
      t2 *= t2;
      n += t2 * t2 * (g[0] * x2 + g[1] * y2);
    }
    return 70 * n;
  }
  const F3 = 1 / 3,
    G3 = 1 / 6;
  function simplex3(xin, yin, zin) {
    const s = (xin + yin + zin) * F3;
    const i = Math.floor(xin + s),
      j = Math.floor(yin + s),
      k = Math.floor(zin + s);
    const t = (i + j + k) * G3;
    const x0 = xin - (i - t),
      y0 = yin - (j - t),
      z0 = zin - (k - t);
    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) {
        i1 = 1;
        j1 = 0;
        k1 = 0;
        i2 = 1;
        j2 = 1;
        k2 = 0;
      } else if (x0 >= z0) {
        i1 = 1;
        j1 = 0;
        k1 = 0;
        i2 = 1;
        j2 = 0;
        k2 = 1;
      } else {
        i1 = 0;
        j1 = 0;
        k1 = 1;
        i2 = 1;
        j2 = 0;
        k2 = 1;
      }
    } else {
      if (y0 < z0) {
        i1 = 0;
        j1 = 0;
        k1 = 1;
        i2 = 0;
        j2 = 1;
        k2 = 1;
      } else if (x0 < z0) {
        i1 = 0;
        j1 = 1;
        k1 = 0;
        i2 = 0;
        j2 = 1;
        k2 = 1;
      } else {
        i1 = 0;
        j1 = 1;
        k1 = 0;
        i2 = 1;
        j2 = 1;
        k2 = 0;
      }
    }
    const x1 = x0 - i1 + G3,
      y1 = y0 - j1 + G3,
      z1 = z0 - k1 + G3;
    const x2 = x0 - i2 + 2 * G3,
      y2 = y0 - j2 + 2 * G3,
      z2 = z0 - k2 + 2 * G3;
    const x3 = x0 - 1 + 3 * G3,
      y3 = y0 - 1 + 3 * G3,
      z3 = z0 - 1 + 3 * G3;
    const ii = i & 255,
      jj = j & 255,
      kk = k & 255;
    let n = 0;
    const c = (x, y, z, gi) => {
      let t = 0.6 - x * x - y * y - z * z;
      if (t < 0) return 0;
      const g = grad3[gi % 12];
      t *= t;
      return t * t * (g[0] * x + g[1] * y + g[2] * z);
    };
    n += c(x0, y0, z0, perm[ii + perm[jj + perm[kk]]]);
    n += c(x1, y1, z1, perm[ii + i1 + perm[jj + j1 + perm[kk + k1]]]);
    n += c(x2, y2, z2, perm[ii + i2 + perm[jj + j2 + perm[kk + k2]]]);
    n += c(x3, y3, z3, perm[ii + 1 + perm[jj + 1 + perm[kk + 1]]]);
    return 32 * n;
  }
  function fbm2(x, y, oct = 5, lac = 2.03, gain = 0.5) {
    let a = 1,
      f = 1,
      s = 0,
      n = 0;
    for (let o = 0; o < oct; o++) {
      s += a * simplex2(x * f + o * 17.1, y * f - o * 9.7);
      n += a;
      a *= gain;
      f *= lac;
    }
    return s / n;
  }
  function fbm3(x, y, z, oct = 4) {
    let a = 1,
      f = 1,
      s = 0,
      n = 0;
    for (let o = 0; o < oct; o++) {
      s += a * simplex3(x * f + o * 17.1, y * f, z * f - o * 9.7);
      n += a;
      a *= 0.5;
      f *= 2.03;
    }
    return s / n;
  }
  return { simplex2, simplex3, fbm2, fbm3 };
}

export function nearZone(fovY, focus) {
  const tele = clamp((0.4 - fovY) / 0.3, 0, 1);
  return Math.max(Math.min(3, focus * 0.5), focus * (0.3 + 0.32 * tele));
}

export const isWide = (fovY, half) => half > 4.5 || (fovY > 0.4 && half > 2.5);
