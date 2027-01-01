import {
  ROUTE_SHIFT,
  GROUND_EDIT,
  baseHeight,
  clearing,
  FOX_PATH,
  FOX_TRACK,
  CAMERA_TRACK,
  distToPolyline,
} from '../../world/layout.js';
import { makeGen } from './noise.js';

export const NEAR = { size: 96, n: 2048, cx: 0, cz: 0 };
export const FAR = { size: 1024, n: 1024, cx: 0, cz: 0 };

const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (a, b, x) => {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

const softCap = (x, c) => (x <= 0 ? x : (c * x) / Math.sqrt(c * c + x * x));
const capHard = (x, c) => {
  const q = x / c,
    q2 = q * q;
  return x / Math.sqrt(Math.sqrt(1 + q2 * q2));
};
const capBothHard = (x, hi, lo) => (x > 0 ? capHard(x, hi) : -capHard(-x, lo));
const capBoth = (x, hi, lo) => (x > 0 ? softCap(x, hi) : -softCap(-x, lo));

function boxBlur(src, n, r) {
  if (r < 1) return src.slice();
  const tmp = new Float32Array(n * n),
    out = new Float32Array(n * n),
    inv = 1 / (2 * r + 1),
    m = n - 1;
  for (let j = 0; j < n; j++) {
    const o = j * n;
    let s = src[o] * r;
    for (let i = 0; i <= r; i++) s += src[o + (i > m ? m : i)];
    for (let i = 0; i < n; i++) {
      tmp[o + i] = s * inv;
      s += src[o + (i + r + 1 > m ? m : i + r + 1)] - src[o + (i - r < 0 ? 0 : i - r)];
    }
  }
  const acc = new Float32Array(n);
  for (let j = -r; j <= r; j++) {
    const o = (j < 0 ? 0 : j > m ? m : j) * n;
    for (let i = 0; i < n; i++) acc[i] += tmp[o + i];
  }
  for (let j = 0; j < n; j++) {
    const o = j * n,
      a = (j + r + 1 > m ? m : j + r + 1) * n,
      b = (j - r < 0 ? 0 : j - r) * n;
    for (let i = 0; i < n; i++) {
      out[o + i] = acc[i] * inv;
      acc[i] += tmp[a + i] - tmp[b + i];
    }
  }
  return out;
}
function down(src, n, f) {
  const m = n / f,
    o = new Float32Array(m * m),
    w = 1 / (f * f);
  for (let j = 0; j < n; j++) {
    const r = ((j / f) | 0) * m,
      q = j * n;
    for (let i = 0; i < m; i++) {
      let s = 0;
      for (let c = 0, b = q + i * f; c < f; c++) s += src[b + c];
      o[r + i] += s * w;
    }
  }
  return o;
}

function splineTaps(m, f, corner) {
  const n = corner ? (m - 1) * f : m * f,
    I = new Int32Array(n * 3),
    Wt = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = corner ? i / f : (i + 0.5) / f - 0.5,
      c = Math.round(x),
      t = x - c + 0.5;
    for (let q = 0; q < 3; q++) I[i * 3 + q] = Math.min(m - 1, Math.max(0, c + q - 1));
    Wt[i * 3] = 0.5 * (1 - t) * (1 - t);
    Wt[i * 3 + 1] = 0.5 + t * (1 - t);
    Wt[i * 3 + 2] = 0.5 * t * t;
  }
  return { n, I, Wt };
}
function up(src, m, f, corner = false) {
  const { n, I, Wt } = splineTaps(m, f, corner),
    tmp = new Float32Array(n * m),
    o = new Float32Array(n * n);
  for (let j = 0; j < m; j++)
    for (let i = 0, b = j * m; i < n; i++)
      tmp[j * n + i] =
        src[b + I[i * 3]] * Wt[i * 3] + src[b + I[i * 3 + 1]] * Wt[i * 3 + 1] + src[b + I[i * 3 + 2]] * Wt[i * 3 + 2];
  for (let j = 0; j < n; j++) {
    const a = I[j * 3] * n,
      b = I[j * 3 + 1] * n,
      c = I[j * 3 + 2] * n,
      u = Wt[j * 3],
      v = Wt[j * 3 + 1],
      w = Wt[j * 3 + 2],
      r = j * n;
    for (let i = 0; i < n; i++) o[r + i] = tmp[a + i] * u + tmp[b + i] * v + tmp[c + i] * w;
  }
  return o;
}

function gauss(src, n, sigma) {
  if (sigma > 6 && n % 8 === 0) {
    const f = sigma > 20 ? 8 : sigma > 10 ? 4 : 2;
    return up(gauss(down(src, n, f), n / f, sigma / f), n / f, f);
  }
  if (sigma < 1.2) {
    const o = src.slice();
    diffuse(o, n, sigma > 0.9 ? 2 : 1, 0.24);
    return o;
  }
  const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
  if (sigma > 3.5) {
    const r2 = Math.max(1, Math.round((Math.sqrt(6 * sigma * sigma + 1) - 1) / 2));
    return boxBlur(boxBlur(src, n, r2), n, r2);
  }
  return boxBlur(boxBlur(boxBlur(src, n, r), n, r), n, r);
}
function diffuse(a, n, iters, k) {
  const t = a.slice();
  for (let it = 0; it < iters; it++) {
    const s = it & 1 ? t : a,
      d = it & 1 ? a : t;
    for (let j = 1; j < n - 1; j++)
      for (let i = 1, q = j * n + 1; i < n - 1; i++, q++)
        d[q] = s[q] + k * (s[q - 1] + s[q + 1] + s[q - n] + s[q + n] - 4 * s[q]);
  }
  if (iters & 1) a.set(t);
}

function skirt(src, n, drop) {
  const a = src.slice(),
    d1 = drop,
    d2 = drop * 1.4142;
  for (let j = 1; j < n; j++)
    for (let i = 1, q = j * n + 1; i < n - 1; i++, q++) {
      let v = a[q],
        w = a[q - 1] - d1;
      if (w > v) v = w;
      w = a[q - n] - d1;
      if (w > v) v = w;
      w = a[q - n - 1] - d2;
      if (w > v) v = w;
      w = a[q - n + 1] - d2;
      if (w > v) v = w;
      a[q] = v;
    }
  for (let j = n - 2; j >= 0; j--)
    for (let i = n - 2, q = j * n + i; i > 0; i--, q--) {
      let v = a[q],
        w = a[q + 1] - d1;
      if (w > v) v = w;
      w = a[q + n] - d1;
      if (w > v) v = w;
      w = a[q + n + 1] - d2;
      if (w > v) v = w;
      w = a[q + n - 1] - d2;
      if (w > v) v = w;
      a[q] = v;
    }
  return a;
}

function leeTails(src, n, wx, wz, drop, bend, sink = 2e-4) {
  const alongX = Math.abs(wx) >= Math.abs(wz),
    major = alongX ? wx : wz,
    minor = alongX ? wz : wx;
  const sgn = major > 0 ? 1 : -1,
    off = -minor / Math.abs(major),
    sa = alongX ? 1 : n,
    sb = alongX ? n : 1;
  const T = src.slice(),
    kb = (320 / n) * 0.07;
  for (let s = 1; s < n; s++) {
    const a = sgn > 0 ? s : n - 1 - s,
      ka = a * sa,
      kp = (a - sgn) * sa;
    for (let b = 0; b < n; b++) {
      const k = ka + b * sb;
      let fb = b + off + bend[k] * kb;
      fb = fb < 0 ? 0 : fb > n - 1.001 ? n - 1.001 : fb;
      const ib = fb | 0,
        t = fb - ib,
        k0 = kp + ib * sb;
      const v = (T[k0] * (1 - t) + T[k0 + sb] * t) * drop[k] - sink;
      if (v > T[k]) T[k] = v;
    }
  }
  return T;
}

function fetch(A, n, x, z) {
  x = x < 0 ? 0 : x > n - 1.001 ? n - 1.001 : x;
  z = z < 0 ? 0 : z > n - 1.001 ? n - 1.001 : z;
  const i = x | 0,
    j = z | 0,
    u = x - i,
    v = z - j,
    k = j * n + i;
  return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + n] * (1 - u) + A[k + n + 1] * u) * v;
}

class Field {
  constructor(x0, z0, size, n, f) {
    this.x0 = x0;
    this.z0 = z0;
    this.n = n;
    this.s = (n - 1) / size;
    this.a = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) this.a[j * n + i] = f(x0 + i / this.s, z0 + j / this.s);
  }
  at(x, z) {
    const n = this.n;
    let fx = (x - this.x0) * this.s,
      fz = (z - this.z0) * this.s;
    fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
    fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * n + i,
      a = this.a;
    return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + n] * (1 - u) + a[k + n + 1] * u) * v;
  }
}

function hull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [],
    hi = [];
  for (const q of p) {
    while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (hi.length > 1 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop();
    hi.push(q);
  }
  hi.pop();
  lo.pop();
  return lo.concat(hi);
}
function makeCorridor() {
  const H = hull([...FOX_TRACK, ...CAMERA_TRACK]),
    ring = [...H, H[0]];
  return (x, z) => {
    let inside = true;
    for (let i = 0; i < H.length; i++) {
      const a = ring[i],
        b = ring[i + 1];
      if ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) {
        inside = false;
        break;
      }
    }
    const d = distToPolyline(x, z, ring);
    let back = 0;
    for (let i = 0; i < FOX_TRACK.length - 1; i++) {
      const a = FOX_TRACK[i],
        b = FOX_TRACK[i + 1];
      if ((x >= a[0] || i === 0) && (x < b[0] || i === FOX_TRACK.length - 2))
        back = a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0]))) - z;
    }
    const sd = inside ? -d : d;
    return back > 0 ? Math.max(sd, -2.2 + back * 1.5) : sd;
  };
}

class Pack {
  constructor(x0, z0, n, ts, g, wx, wz, coarse) {
    Object.assign(this, { x0, z0, n, ts, g, wx, wz, coarse, r: g.rng });
    const N = n * n;
    this.floor = new Float32Array(N);
    this.obj = new Float32Array(N);
    this.stats = { tussocks: [], logs: 0, branches: 0, roots: 0, moss: 0, prints: 0, voles: 0, drops: 0 };
    const size = n * ts,
      m = Math.max(16, Math.round(size / (coarse ? 2 : 0.75))) + 1,
      o = g.rng() * 100;
    this.clear = new Field(x0, z0, size, m, (x, z) => clearing(x, z));
    const B = new Field(x0, z0, size + 8, m + 8, (x, z) => baseHeight(x - 4, z - 4));
    this.wet = new Field(x0, z0, size, m, (x, z) => {
      const c = B.at(x, z),
        s = 0.25 * (B.at(x + 4, z) + B.at(x - 4, z) + B.at(x, z + 4) + B.at(x, z - 4));
      return sat(0.5 + (s - c) * 9 + 0.55 * g.gn(x * 0.16 + o, z * 0.16));
    });
    this.meadow = new Field(x0, z0, size, m, (x, z) => {
      const w = g.gn(x * 0.3 + 40 + o, z * 0.3) * 0.16 + g.gn(x * 0.9 - o, z * 0.9) * 0.06;
      return sstep(0.15, 0.7, this.clear.at(x, z) + w);
    });
    this.o = o;
  }
  rnd() {
    return [this.x0 + this.r() * this.n * this.ts, this.z0 + this.r() * this.n * this.ts];
  }
  heavy(lo, hi, a) {
    const k = 1 - Math.pow(lo / hi, a);
    return lo * Math.pow(1 - this.r() * k, -1 / a);
  }
  gaussR() {
    return (this.r() + this.r() + this.r() - 1.5) * 2;
  }
  blob(arr, mode, x, z, rad, h, ang, el, prof = 1, irr = 0.35) {
    const r = this.r,
      ts = this.ts,
      n = this.n,
      ca = Math.cos(ang),
      sa = Math.sin(ang);
    rad = Math.max(rad, ts * 0.9);
    const lop = 0.65 + r() * 0.8;
    const p1 = r() * 6.3,
      p2 = r() * 6.3,
      c1 = Math.cos(p1),
      s1 = Math.sin(p1),
      c2 = Math.cos(p2),
      s2 = Math.sin(p2);
    const a1 = irr * r(),
      a2 = irr * 0.7 * r(),
      bend = (r() - 0.5) * 0.6;
    const ext = Math.min(1.6, 1 + 1.6 * a1 + a2),
      RU = rad * el * ext * Math.max(lop, 1 / lop),
      RV = rad * ext * (1 + Math.abs(bend) * ext);
    const RX = Math.hypot(RU * ca, RV * sa) + ts,
      RZ = Math.hypot(RU * sa, RV * ca) + ts;
    const i0 = Math.max(0, ((x - RX - this.x0) / ts) | 0),
      i1 = Math.min(n - 1, ((x + RX - this.x0) / ts) | 0);
    const j0 = Math.max(0, ((z - RZ - this.z0) / ts) | 0),
      j1 = Math.min(n - 1, ((z + RZ - this.z0) / ts) | 0);
    const ir = 1 / rad,
      ste = prof > 1.5;
    for (let j = j0; j <= j1; j++) {
      const dz = this.z0 + (j + 0.5) * ts - z;
      for (let i = i0; i <= i1; i++) {
        const dx = this.x0 + (i + 0.5) * ts - x;
        let u = ((dx * ca + dz * sa) * ir) / el,
          v = (-dx * sa + dz * ca) * ir;
        u *= u > 0 ? lop : 1 / lop;
        if (u > ext || u < -ext) continue;
        v -= bend * u * u;
        const d2 = u * u + v * v;
        if (d2 > ext * ext) continue;
        const d = Math.sqrt(d2) + 1e-6,
          cu = u / d,
          cv = v / d;
        const q1 = cu * c1 + cv * s1,
          q2 = cu * c2 + cv * s2;
        const e =
          d / Math.min(ext, Math.max(0.45, 1 + a1 * (2 * q1 * q1 - 1) + a2 * q2 * (4 * q2 * q2 - 3) + a1 * 0.6 * q2));
        if (e >= 1) continue;
        const t = 1 - e * e;
        const val = h * (prof === 1 ? t : ste ? t * t : prof < 1 ? Math.sqrt(t) : Math.pow(t, prof));
        const k = j * n + i,
          c = arr[k];
        if (mode === 0) {
          if (val > c) arr[k] = val + c * 0.2;
          else arr[k] = c + val * 0.2 * 0.5;
        } else if (mode === 1) arr[k] = c + val;
        else if (mode === 2) {
          if (val > c) arr[k] = val;
        } else if (val < c) arr[k] = val;
      }
    }
  }
  tube(arr, pts, maxMode = true) {
    const ts = this.ts,
      n = this.n;
    for (let s = 0; s < pts.length - 1; s++) {
      const [ax, az, ar, ah] = pts[s],
        [bx, bz, br, bh] = pts[s + 1];
      const r0 = Math.max(ar, ts * 0.8),
        r1 = Math.max(br, ts * 0.8),
        R = Math.max(r0, r1) + ts;
      const h0 = ah * Math.min(1, ar / r0 + 0.35),
        h1 = bh * Math.min(1, br / r1 + 0.35);
      const ex = bx - ax,
        ez = bz - az,
        il = 1 / (ex * ex + ez * ez + 1e-9);
      const i0 = Math.max(0, ((Math.min(ax, bx) - R - this.x0) / ts) | 0),
        i1 = Math.min(n - 1, ((Math.max(ax, bx) + R - this.x0) / ts) | 0);
      const j0 = Math.max(0, ((Math.min(az, bz) - R - this.z0) / ts) | 0),
        j1 = Math.min(n - 1, ((Math.max(az, bz) + R - this.z0) / ts) | 0);
      for (let j = j0; j <= j1; j++) {
        const pz = this.z0 + (j + 0.5) * ts - az;
        for (let i = i0; i <= i1; i++) {
          const px = this.x0 + (i + 0.5) * ts - ax;
          let t = (px * ex + pz * ez) * il;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const qx = px - ex * t,
            qz = pz - ez * t,
            rr = r0 + (r1 - r0) * t;
          const e2 = (qx * qx + qz * qz) / (rr * rr);
          if (e2 >= 1) continue;
          const v = (h0 + (h1 - h0) * t) * Math.sqrt(1 - e2),
            k = j * n + i;
          if (maxMode ? v > arr[k] : v < arr[k]) arr[k] = v;
        }
      }
    }
  }
  growSoil() {
    const n = this.n,
      ts = this.ts,
      g = this.g,
      o = this.o,
      size = n * ts;
    const step = this.coarse ? 4 : 4,
      m = n / step,
      L = new Float32Array(m * m);
    for (let j = 0; j < m; j++)
      for (let i = 0; i < m; i++) {
        const x = this.x0 + (i + 0.5) * step * ts,
          z = this.z0 + (j + 0.5) * step * ts;
        const w = this.wet.at(x, z),
          md = this.meadow.at(x, z);
        const qx = g.gn(x * 0.25 + o, z * 0.25 + 9),
          qz = g.gn(x * 0.25 - o, z * 0.25 - 21);
        let v =
          g.gn(x * 0.36 + qx * 1.4, z * 0.42 + qz * 1.4) +
          0.55 * g.gn(x * 1.1 - qz, z * 0.9 + qx) +
          0.3 * g.gn(x * 2.4 + qx, z * 2.4);
        v = Math.tanh(v * 2.6 + 0.1) - 0.1;
        L[j * m + i] = v * (0.018 + 0.035 * w * w + 0.012 * (1 - md));
      }
    this.floor = step > 1 ? up(L, m, step) : L;
    const r = this.r,
      count = Math.round((size * size) / 90);
    for (let c = 0; c < count; c++) {
      const [x, z] = this.rnd();
      if (r() < this.meadow.at(x, z) * 0.9) continue;
      const rad = this.heavy(0.5, 1.6, 1.2),
        a = Math.atan2(this.wz, this.wx) + this.gaussR() * 0.9,
        d = 0.05 + rad * 0.04;
      this.blob(this.floor, 1, x, z, rad, -d, a + 1.57, 1.4, 1);
      this.blob(
        this.floor,
        1,
        x + Math.cos(a) * rad * 1.3,
        z + Math.sin(a) * rad * 1.3,
        rad * 0.7,
        d * 1.1,
        a + 1.57,
        1.9,
        1,
      );
    }
  }
  growTussocks(density, spots = [], minR = 0.1, gap = 1) {
    const r = this.r,
      size = this.n * this.ts,
      area = size * size;
    const founders = spots.slice();
    for (let c = 0; c < area * density; c++) {
      const [x, z] = this.rnd();
      if (this.avoid && this.avoid(x, z, 0.4)) continue;
      const fit = sstep(0.42, 0.8, this.wet.at(x, z)) * (0.25 + 0.75 * this.meadow.at(x, z));
      if (r() < fit) founders.push([x, z, 1]);
    }
    const wind = Math.atan2(this.wz, this.wx);
    for (const [fx, fz, s] of founders) {
      const pop = Math.round(this.heavy(1.5, 30, 1.1) * s),
        axis = r() * 3.14,
        scale = this.heavy(0.7, 1.7, 1.3);
      const mem = [[fx, fz, Math.min(0.5, this.heavy(0.14, 0.55, 1) * scale)]];
      for (let c = 1; c < pop; c++) {
        const p = mem[(r() * mem.length) | 0];
        const rad = Math.min(0.5, this.heavy(minR, 0.42 * scale, 1.6));
        const a = r() < 0.6 ? axis + (r() < 0.5 ? 0 : Math.PI) + this.gaussR() * 0.6 : r() * 6.28;
        const d = (p[2] + rad) * (1.1 + 2.6 * r() * r()) * gap;
        const x = p[0] + Math.cos(a) * d,
          z = p[1] + Math.sin(a) * d;
        if (r() > (s > 1 ? 0.9 : 0.35 + this.wet.at(x, z))) continue;
        if (this.avoid && this.avoid(x, z, rad)) continue;
        mem.push([x, z, rad]);
      }
      for (const [x, z, rad] of mem) {
        const h = rad * (0.55 + 0.55 * r()) * (0.6 + 0.6 * this.wet.at(x, z));
        const lean = wind + this.gaussR() * 1.1;
        this.blob(this.obj, 0, x, z, rad, h * 0.8, r() * 3.14, 1 + r() * 0.9, 0.7, 0.55);
        const leaves = this.coarse ? 1 : 1 + ((r() * 3) | 0);
        for (let l = 0; l < leaves; l++) {
          const a = lean + this.gaussR() * 0.8,
            len = rad * (0.9 + 1.2 * r()),
            off = rad * 0.55;
          this.blob(
            this.obj,
            0,
            x + Math.cos(a) * off,
            z + Math.sin(a) * off,
            rad * 0.5,
            h * (0.45 + 0.3 * r()),
            a,
            (len / (rad * 0.5)) * 0.6 + 1,
            1,
            0.5,
          );
        }
        this.stats.tussocks.push(rad);
      }
    }
  }
  growSward(d, scale = 1) {
    const r = this.r,
      g = this.g,
      size = this.n * this.ts,
      wind = Math.atan2(this.wz, this.wx);
    for (let c = 0; c < size * size * d; c++) {
      const [x, z] = this.rnd(),
        md = this.meadow.at(x, z);
      const patch = sstep(-0.25, 0.3, g.gn(x * 0.45 + 31, z * 0.45 - this.o));
      if (r() > patch * (scale > 1 ? 0.6 : 0.2 + 0.8 * md)) continue;
      const a = wind + 1.6 * g.gn(x * 0.3 - 17, z * 0.3 + this.o) + this.gaussR() * 0.35;
      const len = this.heavy(0.12, 0.9, 1.2) * scale,
        h = (0.025 + len * 0.07) * (0.5 + r()) * (scale > 1 ? 1.3 : 1);
      const k = 1 + ((r() * r() * 6) | 0);
      for (let b = 0; b < k; b++) {
        const q = a + this.gaussR() * 0.3,
          ox = x + this.gaussR() * len * 0.5,
          oz = z + this.gaussR() * len * 0.5,
          L = len * (0.5 + 0.7 * r());
        const cx = Math.cos(q),
          cz = Math.sin(q),
          w = (r() - 0.5) * L * 0.4;
        this.tube(this.obj, [
          [ox - cx * L * 0.5, oz - cz * L * 0.5, 0.05 + L * 0.08, h * 0.8],
          [ox - cz * w * 0.5, oz + cx * w * 0.5, 0.04 + L * 0.1, h],
          [ox + cx * L * 0.5 - cz * w, oz + cz * L * 0.5 + cx * w, 0.03, h * 0.3],
        ]);
      }
    }
  }
  growSedge(arr, pit, x, z, pop) {
    const r = this.r,
      wind = Math.atan2(this.wz, this.wx),
      lean = wind + this.gaussR();
    const mem = [[x, z]],
      spread = 0.3 + 0.9 * r(),
      big = 0.12 + 0.14 * r(),
      axis = r() * 3.14;
    for (let c = 0; c < pop; c++) {
      const p = mem[(r() * mem.length) | 0],
        a = r() < 0.6 ? axis + (r() < 0.5 ? 0 : 3.14) + this.gaussR() * 0.5 : r() * 6.28,
        rad = this.heavy(0.08, big * 1.4, 1.4);
      const d = c ? 0.08 + spread * r() * r() + rad * 0.8 : 0,
        qx = p[0] + Math.cos(a) * d,
        qz = p[1] + Math.sin(a) * d;
      mem.push([qx, qz]);
      const h = Math.min(0.06, 0.012 + rad * (0.1 + 0.22 * r())),
        q = lean + this.gaussR() * 0.6;
      this.blob(arr, 2, qx, qz, rad, h, q, 1.2 + r(), 1, 0.5);
      this.blob(arr, 2, qx + Math.cos(q) * rad, qz + Math.sin(q) * rad, rad * 0.6, h * 0.7, q, 2 + 3 * r(), 1, 0.5);
      if (r() < 0.35)
        this.blob(
          pit,
          3,
          qx - Math.cos(q) * rad * 1.8,
          qz - Math.sin(q) * rad * 1.8,
          rad,
          -h * 0.7,
          q + 1.5,
          1.6,
          1,
          0.5,
        );
      this.stats.tussocks.push(rad);
    }
  }
  log(x, z, a, len, rad, decay) {
    const r = this.r,
      segs = Math.max(4, Math.round(len / 0.3)),
      pts = [];
    let ang = a,
      brk = 0.3 + 0.5 * r(),
      shift = 0;
    const ca = Math.cos(a),
      sa = Math.sin(a);
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      ang += this.gaussR() * 0.03;
      if (t > brk && decay > 0.4 && !shift) {
        shift = (r() - 0.5) * rad * 3 + 1e-4;
        ang += (r() - 0.5) * 0.15;
      }
      x += (Math.cos(ang) * len) / segs - sa * shift * 0.5;
      z += (Math.sin(ang) * len) / segs + ca * shift * 0.5;
      shift *= 0.5;
      if (t > brk && !shift) shift = 1e-4;
      const rr = rad * (1 - 0.6 * t) * (1.4 + 1.0 * decay);
      const hh =
        rad *
        (1.3 - 0.7 * decay) *
        (1 - 0.55 * t) *
        (0.75 + 0.5 * r()) *
        (Math.abs(t - brk) < 0.04 && decay > 0.4 ? 0.5 : 1);
      pts.push([x, z, rr, hh]);
    }
    const ph = r() * 50;
    pts.forEach((p, s) => {
      p[3] *= 0.25 + 1.1 * sstep(0.25, 0.7, this.g.vn(s * 0.35 + ph, ph));
      p[2] *= 0.7 + 0.8 * this.g.vn(s * 0.5, ph + 9);
    });
    this.tube(this.obj, pts);
    this.stats.logs++;
    const nb = 2 + ((r() * 5) | 0);
    for (let b = 0; b < nb; b++) {
      const t = 0.45 + 0.55 * r(),
        p = pts[Math.round(t * segs)];
      this.branch(
        p[0],
        p[1],
        ang + (r() < 0.5 ? -1 : 1) * (0.4 + 0.7 * r()),
        this.heavy(0.4, len * 0.5, 1.0),
        p[2] * 0.5,
        0.9,
      );
    }
    for (let s = 0; s <= segs; s++)
      if (r() < decay * 0.35)
        this.blob(
          this.obj,
          2,
          pts[s][0],
          pts[s][1],
          rad * (1.5 + 1.5 * r()),
          pts[s][3] + 0.01 + 0.03 * r(),
          ang + this.gaussR(),
          1.8 + r(),
          0.7,
          0.6,
        );
  }
  branch(x, z, a, len, rad, live) {
    const r = this.r,
      segs = Math.max(3, Math.round(len / Math.max(0.25, this.ts * 2))),
      pts = [];
    const lift = 0.6 + r() * 0.8;
    let ang = a;
    const ph = r() * 6;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs,
        rr = rad * (1 - 0.75 * t);
      const arch = 0.55 + 0.45 * Math.sin(t * 4 + ph) * live;
      pts.push([x, z, rr, (rr * 2.2 + 0.05 * live * (1 - t * 0.6)) * arch * lift]);
      ang += this.gaussR() * 0.16;
      x += (Math.cos(ang) * len) / segs;
      z += (Math.sin(ang) * len) / segs;
    }
    this.tube(this.obj, pts);
    this.stats.branches++;
    if (len > 0.6 && !this.coarse) {
      const k = 1 + ((r() * 3.5) | 0);
      for (let c = 0; c < k; c++) {
        const s = 1 + ((r() * (segs - 1)) | 0),
          p = pts[s],
          q = pts[s - 1];
        this.branch(
          p[0],
          p[1],
          Math.atan2(p[1] - q[1], p[0] - q[0]) + (r() < 0.5 ? -1 : 1) * (0.35 + 0.6 * r()),
          len * (1 - s / segs) * (0.5 + 0.6 * r()),
          p[2] * 0.7,
          live * 0.8,
        );
      }
    }
  }
  growDeadfall(logD, brD, spots = []) {
    const r = this.r,
      size = this.n * this.ts,
      area = size * size,
      wind = Math.atan2(this.wz, this.wx);
    spots.forEach((s) => this.log(...s));
    for (let c = 0; c < area * logD; c++) {
      const [x, z] = this.rnd();
      if (r() < this.meadow.at(x, z) * 0.85 || (this.keepBig && this.keepBig(x, z))) continue;
      const len = this.heavy(1.5, 11, 1.1);
      this.log(x, z, wind + this.gaussR() * 1.2, len, Math.min(0.2, 0.04 + len * 0.02 * (0.7 + 0.6 * r())), r());
    }
    for (let c = 0; c < area * brD; c++) {
      const [x, z] = this.rnd(),
        md = this.meadow.at(x, z);
      if (r() < md * 0.8) continue;
      const k = Math.round(this.heavy(1, 9, 1));
      for (let b = 0; b < k; b++) {
        const len = this.heavy(0.4, 3.5, 1.1);
        this.branch(
          x + this.gaussR() * 0.7,
          z + this.gaussR() * 0.7,
          r() * 6.28,
          len,
          0.012 + 0.014 * len * (0.6 + r()),
          0.4 + r(),
        );
      }
    }
  }
  roots(x, z, rad) {
    const r = this.r,
      k = 4 + ((r() * 4) | 0);
    this.blob(this.obj, 2, x, z, rad * 2.2, rad * 0.9, r() * 3, 1.2, 1);
    const grow = (x, z, a, len, rr, depth) => {
      const segs = Math.max(3, Math.round(len / 0.2)),
        pts = [],
        ph = r() * 6;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs,
          q = rr * (1 - 0.85 * t);
        pts.push([x, z, q * 1.2, Math.max(0, q * (2.0 + 1.3 * Math.sin(t * 7 + ph)) * (1 - t * 0.5))]);
        a += this.gaussR() * 0.15;
        x += (Math.cos(a) * len) / segs;
        z += (Math.sin(a) * len) / segs;
        if (depth < 1 && s > 1 && r() < 0.12)
          grow(x, z, a + (r() < 0.5 ? -0.6 : 0.6), len * (1 - t) * 0.8, q * 0.7, depth + 1);
      }
      this.tube(this.obj, pts);
    };
    for (let c = 0; c < k; c++)
      grow(x, z, (c / k) * 6.28 + r(), this.heavy(0.8, 3.2, 1) * (0.6 + rad * 3), rad * (0.3 + 0.25 * r()), 0);
    this.stats.roots++;
  }
  growMoss(d) {
    const r = this.r,
      size = this.n * this.ts;
    for (let c = 0; c < size * size * d; c++) {
      let [x, z] = this.rnd();
      if (r() > (1 - this.meadow.at(x, z) * 0.9) * this.wet.at(x, z) * 1.4 || (this.keepBig && this.keepBig(x, z)))
        continue;
      const S = this.heavy(0.25, 3, 1.0),
        k = 2 + (((1 + 5 * r()) * Math.sqrt(S)) | 0) + ((r() * 3) | 0);
      const top = 0.04 + 0.1 * Math.pow(S / 1.5, 0.6) * (0.4 + 1.0 * r());
      let a = r() * 6.28;
      for (let b = 0; b < k; b++) {
        const rad = Math.min(0.7, S * (0.25 + 0.5 * r()));
        this.blob(this.obj, 2, x, z, rad, top * (0.4 + 0.9 * r()), a + this.gaussR() * 0.5, 1.2 + 1.6 * r(), 0.7, 0.6);
        a += this.gaussR() * 0.9;
        const st = rad * (0.5 + 1.5 * r());
        x += Math.cos(a) * st;
        z += Math.sin(a) * st;
      }
      this.stats.moss++;
    }
  }
  bury(keepTail) {
    const { n: n0, ts: ts0, g, o, wx, wz } = this,
      h2 = this.coarse ? 1 : 2,
      f = 4 / h2,
      n = n0 / h2,
      ts = ts0 * h2,
      m = n / f,
      q = ts * f;
    const L = [0, 1, 2, 3, 4].map(() => new Float32Array(m * m));
    for (let j = 0, k = 0; j < m; j++)
      for (let i = 0; i < m; i++, k++) {
        const x = this.x0 + (i + 0.5) * q,
          z = this.z0 + (j + 0.5) * q;
        L[0][k] = (0.5 * g.gn(x * 0.6 + o + 5, z * 0.6) + 0.4 * (g.vn(x * 2 + 3, z * 2 - o) - 0.5)) / ts;
        L[1][k] = (0.5 * g.gn(x * 0.6 - o - 5, z * 0.6 + 40) + 0.4 * (g.vn(x * 2 - 8, z * 2 + 30 + o) - 0.5)) / ts;
        const rx = g.gn((x + z) * 1.0 + o, (x - z) * 1.6) * 1.4 + g.gn(x * 2.6, z * 2.6 + o) * 0.8;
        L[2][k] = Math.max(
          0.03,
          TUNE.crush *
            (0.35 + 1.7 * Math.pow(sstep(0.2, 0.9, g.vn(x * 0.55 + 77, z * 0.55 + o)), 1.3)) *
            (1 + 0.2 * rx),
        );
        L[3][k] = Math.max(0, 1.2 + TUNE.torn * rx);
        const u = x * wx + z * wz,
          v = z * wx - x * wz;
        L[4][k] = Math.exp(-ts / (TUNE.tail * (0.2 + 2.4 * sstep(0.3, 0.8, g.vn(u * 0.5 + o, v * 1.8 + 13)))));
      }
    const [dx, dz, cc, rx, dec] = L.map((A) => up(A, m, f));
    this.keep = { dx, dec };
    const src = h2 > 1 ? down(this.obj, n0, 2) : this.obj,
      fill = skirt(src, n, ts * 0.3),
      O = new Float32Array(n * n);
    for (let k = 0; k < n * n; k++) fill[k] = src[k] + (fill[k] - src[k]) * 0.7;
    for (let j = 0, k = 0; j < n; j++)
      for (let i = 0; i < n; i++, k++) {
        const h = fetch(fill, n, i + dx[k], j + dz[k]) * rx[k];
        if (h > 1e-4) {
          const c = cc[k],
            e = h / c,
            e2 = e * e;
          O[k] = h / Math.sqrt(Math.sqrt(1 + e2 * e2));
        }
      }
    const T = gauss(leeTails(O, n, wx, wz, dec, dx), n, 1);
    for (let k = 0, e = 0.012; k < n * n; k++) {
      const a = O[k],
        b = T[k] * keepTail,
        dd = 1 - Math.abs(a - b) / e;
      const v = (a > b ? a : b) + (dd > 0 && b > e ? dd * dd * e * 0.25 : 0);
      O[k] = v + (rx[k] - 1.1) * TUNE.slump * (0.4 + sat(v * 12));
    }
    this.obj = h2 > 1 ? up(O, n, 2) : O;
  }
  drapeLow(S) {
    const n = this.n,
      m = n / 2,
      D = down(S, n, 2),
      { dx, dec } = this.keep;
    const T = leeTails(D, m, this.wx, this.wz, dec, dx, 0.0015);
    diffuse(T, m, 1, 0.25);
    for (let k = 0; k < m * m; k++) T[k] = Math.max(0, T[k] * 0.9 - D[k]);
    const U = up(T, m, 2);
    for (let k = 0; k < n * n; k++) S[k] += U[k];
    return S;
  }
  storm(depth, bridge, settle, depthK, light = false) {
    const n = this.n,
      ts = this.ts,
      S = this.S,
      G = this.G,
      N = n * n;
    const sig = Math.max(0.7, (TUNE.blur * (0.02 + depth * 0.5)) / ts);
    this.total = (this.total || 0) + depth;
    let E = S;
    if (bridge) {
      E = skirt(S, n, ts * bridge.slope);
      for (let k = 0; k < N; k++) {
        const f = E[k] - S[k];
        E[k] = S[k] + (f < bridge.max ? f : bridge.max) * bridge.k;
      }
    }
    const L = gauss(E, n, sig),
      W = light ? L : gauss(E, n, sig * 3.2),
      tot = this.total;
    for (let k = 0; k < N; k++) {
      const dk = depthK ? depthK[k] : 1;
      const sup = L[k] - E[k];
      const d0 = depth * dk;
      let add = d0 + sup * 1.2;
      add = add < d0 * 0.45 ? d0 * 0.45 : add > d0 * 2.2 ? d0 * 2.2 : add;
      const col = E[k] - G[k] + add;
      let s = E[k] + add - settle * (col - tot);
      s += (W[k] - L[k]) * 0.2;
      S[k] = s < G[k] + 0.02 ? G[k] + 0.02 : s;
    }
    diffuse(S, n, light ? 1 : 2, light ? 0.25 : 0.22);
  }
  wind(open, strength, shadowSlope) {
    const half = !this.coarse,
      f = half ? 2 : 1,
      n = this.n / f,
      ts = this.ts * f,
      N = n * n,
      wx = this.wx,
      wz = this.wz;
    const S = half ? down(this.S, this.n, 2) : this.S;
    const dep1 = 1 - Math.pow(1 - strength.dep, f),
      bg1 = 1 - Math.pow(1 - strength.bg, f),
      span = Math.max(1, Math.round(strength.span / f));
    const out = new Float32Array(N),
      crust = new Float32Array(N);
    const W = new Float32Array(N),
      Q = new Float32Array(N);
    const alongX = Math.abs(wx) >= Math.abs(wz);
    const major = alongX ? wx : wz,
      minor = alongX ? wz : wx,
      sgn = major > 0 ? 1 : -1;
    const off = -minor / Math.abs(major);
    const stepLen = ts / Math.abs(major);
    const A = gauss(S, n, Math.max(1, 0.12 / ts));
    const B = gauss(S, n, 1.2 / ts);
    const decay = Math.exp(-stepLen / (strength.run || 0.7));
    const sa = alongX ? 1 : n,
      sb = alongX ? n : 1,
      keep = strength.eroKeep;
    for (let s = 0; s < n; s++) {
      const a = sgn > 0 ? s : n - 1 - s,
        pa = a - sgn;
      const ad = clampI(a + sgn * span, n) * sa,
        au = clampI(a - sgn * span, n) * sa;
      for (let b = 0; b < n; b++) {
        const k = a * sa + b * sb,
          h = S[k];
        if (s === 0) {
          W[k] = h;
          Q[k] = 0;
          continue;
        }
        let fb = b + off;
        fb = fb < 0 ? 0 : fb > n - 1.001 ? n - 1.001 : fb;
        const ib = fb | 0,
          t = fb - ib,
          k0 = pa * sa + ib * sb,
          k1 = k0 + sb;
        const hp = S[k0] * (1 - t) + S[k1] * t;
        let w = W[k0] * (1 - t) + W[k1] * t - shadowSlope * stepLen;
        let q = Q[k0] * (1 - t) + Q[k1] * t;
        const ex = open[k];
        const curv = (2 * A[k] - A[ad + b * sb] - A[au + b * sb]) / (span * ts);
        const face = (h - hp) / stepLen;
        let dep = 0,
          ero = 0;
        if (w > h + 0.002) {
          dep = q * dep1;
          if (dep > w - h) dep = w - h;
        } else {
          w = h;
          const c = curv > 0 ? curv : 0;
          const relief = A[k] - B[k];
          ero = ex * strength.ero * (c * 4 + (face > 0 ? face : 0) * 0.5 + (relief > 0 ? relief * 2 : 0) * 0.2) * 0.05;
          if (ero > strength.maxEro) ero = strength.maxEro;
          dep = q * bg1;
          crust[k] = sat(ex * (0.2 + c * 16 + (relief > 0 ? relief * 8 : 0) + (face > 0 ? face * 1.5 : 0)));
        }
        Q[k] = (q - dep) * decay + ero * f;
        W[k] = w;
        out[k] = dep / f - ero * keep;
      }
    }
    return half
      ? { move: up(gauss(out, n, 1), n, 2), crust: up(gauss(crust, n, 1), n, 2) }
      : { move: out, crust: gauss(crust, n, 0.8) };
  }
  trail(arr, hist, path, o) {
    const r = this.r;
    let ph = 0;
    let [x, z] = path[0],
      a = Math.atan2(path[1][1] - z, path[1][0] - x),
      wander = 0;
    for (let s = 1; s < path.length; s++) {
      let guard = 0,
        px = x,
        pz = z;
      const budget = Math.ceil((Math.hypot(path[s][0] - x, path[s][1] - z) / o.stride) * 1.6) + 4;
      while (guard++ < budget) {
        const rem = Math.hypot(path[s][0] - x, path[s][1] - z);
        if (rem < Math.max(o.stride * 1.3, 0.8)) break;
        const want = Math.atan2(path[s][1] - z, path[s][0] - x);
        let da = want - a;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        wander = wander * 0.8 + this.gaussR() * o.wander;
        a += da * Math.min(1, 0.2 + (0.6 * o.stride) / rem + (rem < 2.5 ? 0.3 : 0));
        const dir = a + wander,
          st = o.stride * (0.75 + 0.5 * r()),
          ca = Math.cos(dir),
          sa = Math.sin(dir);
        x += ca * st;
        z += sa * st;
        ph++;
        const keep = o.depth * sstep(0.22, 0.7, this.g.vn(x * 0.9 + 3, z * 0.9) + 0.1) * 1.4;
        const cnt = o.group || 1;
        for (let c = 0; c < cnt; c++) {
          const side = (ph & 1 ? 1 : -1) * o.gauge * (0.6 + 0.8 * r()) + (cnt > 1 ? this.gaussR() * o.gauge : 0);
          const along = c * o.rad * (1.5 + 2 * r());
          const qx = x + ca * along - sa * side,
            qz = z + sa * along + ca * side;
          const pr = -keep * (0.4 + 1.0 * r()),
            pa = dir + this.gaussR() * 0.3;
          this.blob(arr, 3, qx, qz, o.rad * (0.7 + 0.6 * r()), pr, pa, 1.1 + 0.8 * r(), 1, 0.5);
          if (cnt === 1 && r() < 0.5)
            this.blob(arr, 3, qx - ca * o.rad * 1.5, qz - sa * o.rad * 1.5, o.rad * 0.8, pr * 0.7, pa, 1.3, 1, 0.5);
          this.blob(hist, 2, qx, qz, o.rad * 1.8, o.mark, dir, 1.4, 1);
          this.stats.prints++;
        }
        if (o.drag)
          this.tube(
            arr,
            [
              [px, pz, o.rad * 0.8, -keep * o.drag * r()],
              [x, z, o.rad * 0.8, -keep * o.drag * r()],
            ],
            false,
          );
        px = x;
        pz = z;
      }
    }
  }
  voles(arr, hist, x, z, len, depth) {
    const r = this.r;
    const run = (x, z, a, len, gen) => {
      const pts = [];
      let turn = 0,
        sgn = r() < 0.8 ? -1 : 0.5;
      const ph = r() * 10,
        st = 0.08;
      for (let d = 0; d < len; d += st) {
        const act = sstep(0.3, 0.65, this.g.vn(d * 2.1 + ph, ph));
        const fade = Math.min(1, d / 0.3, (len - d) / 0.3);
        pts.push([x, z, 0.085, sgn * depth * act * fade]);
        turn = turn * 0.7 + this.gaussR() * 0.09;
        a += turn;
        x += Math.cos(a) * st;
        z += Math.sin(a) * st;
        const i = pts.length;
        if (i % 6 === 0) this.blob(hist, 2, x, z, 0.12, 0.25 + 0.5 * act, a, 2.5, 1);
        if (gen < 2 && r() < 0.035)
          run(x, z, a + (r() < 0.5 ? -1 : 1) * (0.7 + 0.6 * r()), len * (0.3 + 0.4 * r()), gen + 1);
        if (r() < 0.006) this.blob(arr, 3, x, z, 0.07, -depth * 2.2, a, 1.2, 1);
      }
      this.tube(arr, pts, sgn > 0);
    };
    run(x, z, r() * 6.28, len, 0);
    this.stats.voles++;
  }
  drop(arr, hist, x, z, mass, age) {
    const r = this.r,
      a = r() * 6.28,
      ca = Math.cos(a),
      sa = Math.sin(a),
      L = mass * (3 + 10 * r());
    const k = Math.round(3 + r() * r() * 30 * (0.5 + mass * 6)),
      width = 0.08 + 0.35 * r();
    if (mass > 0.08) this.blob(this.dents || arr, 3, x, z, mass * 1.8, -mass * 0.3, a, 1.6, 1);
    for (let c = 0; c < k; c++) {
      const rad = c ? this.heavy(0.03, mass * 0.8, 1.5) : mass;
      const along = c ? this.gaussR() * L * 0.5 : 0,
        across = this.gaussR() * L * width * (1.2 - rad / mass);
      const qx = x + ca * along - sa * across,
        qz = z + sa * along + ca * across;
      this.blob(
        arr,
        2,
        qx,
        qz,
        rad * 1.2,
        rad * (0.35 + 0.5 * r()) * (1 - age * 0.6),
        r() * 3.14,
        1 + r() * 1.2,
        1,
        0.5,
      );
      this.blob(hist, 2, qx, qz, rad * 2 + 0.05, 1 - age * 0.6, a, 1.3, 1);
    }
    this.stats.drops++;
  }
}

function envelope(F, H, fine, trace, dT, corr, obj, mound, hist) {
  for (let k = 0; k < H.length; k++) {
    const d = dT[k],
      c = corr[k],
      b = fine[k],
      h0 = H[k];
    const g1 = d > 3 ? 1 : sstep(0.6, 2.4, d),
      g2 = d > 3 ? 1 : sstep(0.7, 3, d);
    let h = c >= 0.999 ? 0 : capBoth(h0 * TUNE.gain, mix(0.06, TUNE.top, g1), mix(0.04, 0.1, g2));
    if (c > 0.001) {
      const e = d > 2.5 ? 1 : 0.6 + 0.4 * sstep(0.5, 2.5, d),
        hi = F * e;
      const hc = capBothHard(
        capBoth(b * 0.35, F * 0.25, F * 0.4) +
          capBothHard((h0 - b) * TUNE.fgGain, hi * 0.75, F * 0.6) +
          (trace[k] ? capBothHard(trace[k], hi * 0.85, F * 0.6) : 0),
        hi,
        F,
      );
      if (c >= 0.999) h = hc;
      else {
        const e = 1 - c,
          e2 = e * e,
          e3 = e2 * e;
        h = mix(capBoth(h, F + 0.3 * e2 + 2 * e3 * e3, 0.05 + 2 * e3), hc, c);
      }
    }
    let near = 1;
    if (d < 1.2) {
      near = sstep(0.35, 0.8, d);
      h = mix(capBoth(b * 0.3 + (h0 - b) * 0.15, 0.014, 0.014), h, near);
      hist[k] *= sstep(0.35, 0.9, d);
    }
    H[k] = h;
    mound[k] =
      sat(mix((h - 0.7 * b - 0.004) * 13, (h0 - b) * 18 + trace[k] * 30, c) + Math.min(0.3, obj[k] * 1.5)) *
      (0.3 + 0.7 * near);
  }
}

function assemble(near, aux32, base, outer, core, c0, CN) {
  const N = 2048,
    ON = 256,
    bw = 257,
    fade = 64,
    oH = outer.H;
  const pad = bw + 2,
    P = new Float32Array(pad * pad);
  for (let j = -1; j <= bw; j++)
    for (let i = -1; i <= bw; i++) {
      const a = Math.min(256, Math.max(0, i)),
        b = Math.min(256, Math.max(0, j));
      const x0 = a ? a - 1 : 0,
        x1 = a < 256 ? a : 255,
        z0 = b ? b - 1 : 0,
        z1 = b < 256 ? b : 255;
      P[(j + 1) * pad + i + 1] =
        base[b * bw + a] + 0.25 * (oH[z0 * ON + x0] + oH[z0 * ON + x1] + oH[z1 * ON + x0] + oH[z1 * ON + x1]);
    }
  const W = new Float32Array(32);
  for (let s = 0; s < 8; s++) {
    const t = (s + 0.5) / 8,
      t2 = t * t,
      t3 = t2 * t;
    W.set([-0.5 * t + t2 - 0.5 * t3, 1 - 2.5 * t2 + 1.5 * t3, 0.5 * t + 2 * t2 - 1.5 * t3, 0.5 * (t3 - t2)], s * 4);
  }
  const cw = new Float32Array(N);
  for (let i = 0; i < N; i++) cw[i] = sstep(0, fade, Math.min(i - c0, c0 + CN - 1 - i));
  const oA = new Uint32Array(ON * ON),
    { H: cH, crust: cC, mound: cM, hist: cB, vis: cV } = core;
  for (let k = 0; k < ON * ON; k++) oA[k] = packAux(outer.crust[k], outer.mound[k], 0, outer.vis[k]);
  const RB = (c0 >> 3) + (CN >> 3) + 1,
    q0 = c0 >> 3;
  for (let j = q0 - 1; j <= RB; j++)
    for (let i = q0 - 1; i <= RB; i++) {
      const w = cw[Math.min(N - 1, i * 8)] * cw[Math.min(N - 1, j * 8)];
      P[(j + 1) * pad + i + 1] += (base[j * bw + i] - P[(j + 1) * pad + i + 1]) * w;
    }
  const X = new Float32Array(pad * N);
  for (let j = 0; j < pad; j++)
    for (let q = 0; q < 256; q++) {
      const k = j * pad + q,
        p0 = P[k],
        p1 = P[k + 1],
        p2 = P[k + 2],
        p3 = P[k + 3],
        o = j * N + q * 8;
      for (let s = 0; s < 8; s++) X[o + s] = p0 * W[s * 4] + p1 * W[s * 4 + 1] + p2 * W[s * 4 + 2] + p3 * W[s * 4 + 3];
    }
  for (let j = 0; j < N; j++) {
    const r0 = (j >> 3) * N,
      s = (j & 7) * 4,
      w0 = W[s],
      w1 = W[s + 1],
      w2 = W[s + 2],
      w3 = W[s + 3],
      row = j * N,
      ao = (j >> 3) * ON;
    for (let i = 0, k = r0; i < N; i++, k++)
      near[row + i] = X[k] * w0 + X[k + N] * w1 + X[k + 2 * N] * w2 + X[k + 3 * N] * w3;
    if ((j & 7) === 0) {
      for (let q = 0, k = row; q < 256; q++) {
        const v = oA[ao + q];
        for (let c = 0; c < 8; c++) aux32[k++] = v;
      }
      for (let c = 1; c < 8; c++) aux32.copyWithin(row + c * N, row, row + N);
    }
    const wj = cw[j];
    if (wj <= 0) continue;
    const e0 = (j - c0) * CN - c0;
    for (let i = c0; i < c0 + CN; i++) {
      const e = e0 + i,
        w = wj < cw[i] ? wj : cw[i];
      near[row + i] += cH[e] * w;
      if (w >= 1) {
        aux32[row + i] = packAux(cC[e], cM[e], cB[e], cV[e]);
        continue;
      }
      const m = ao + (i >> 3);
      aux32[row + i] = packAux(
        mix(outer.crust[m], cC[e], w),
        mix(outer.mound[m], cM[e], w),
        cB[e] * w,
        mix(outer.vis[m], cV[e], w),
      );
    }
  }
}

const far8 = (i, j) => Math.abs(i - 256) > 128 || Math.abs(j - 256) > 128;
function buildFar(F) {
  const FN = FAR.n,
    FS = FAR.size,
    F2 = FN >> 1,
    fw = F2 + 1,
    fb = new Float32Array(fw * fw);
  const fq = (i, j) => F(-FS / 2 + (i / F2) * FS, -FS / 2 + (j / F2) * FS);
  for (let j = 0; j <= F2; j += 2)
    for (let i = 0; i <= F2; i += 2) if (!((i | j) & 2) || !far8(i, j)) fb[j * fw + i] = fq(i, j);
  for (let j = 0; j <= F2; j += 2)
    for (let i = 0; i <= F2; i += 2)
      if ((i | j) & 2 && far8(i, j)) {
        const k = j * fw + i,
          d = 2 * ((i & 2 ? 1 : 0) + (j & 2 ? fw : 0));
        fb[k] = 0.5 * (fb[k - d] + fb[k + d]);
      }
  for (let j = 0; j <= F2; j++)
    for (let i = 0; i <= F2; i++) {
      const k = j * fw + i,
        ei = i & 1,
        ej = j & 1;
      if (!ei && !ej) continue;
      if (i > 228 && i < 284 && j > 228 && j < 284) {
        fb[k] = fq(i, j);
        continue;
      }
      const d = ei ? (ej ? fw + 1 : 1) : fw;
      fb[k] = 0.5 * (fb[k - d] + fb[k + d]);
    }
  const far = new Float32Array(FN * FN);
  for (let j = 0; j < F2; j++)
    for (let i = 0; i < F2; i++) {
      const q = j * fw + i,
        a = fb[q] * 0.75,
        b = fb[q + 1] * 0.75,
        c = fb[q] * 0.25,
        d = fb[q + 1] * 0.25;
      const a2 = fb[q + fw] * 0.75,
        b2 = fb[q + fw + 1] * 0.75,
        c2 = fb[q + fw] * 0.25,
        d2 = fb[q + fw + 1] * 0.25,
        o = 2 * j * FN + 2 * i;
      const l = a + d,
        r = c + b,
        l2 = a2 + d2,
        r2 = c2 + b2;
      far[o] = 0.75 * l + 0.25 * l2;
      far[o + 1] = 0.75 * r + 0.25 * r2;
      far[o + FN] = 0.25 * l + 0.75 * l2;
      far[o + FN + 1] = 0.25 * r + 0.75 * r2;
    }
  return far;
}

function packAux(c, m, h, v) {
  return (
    (sat(c) * 255 + 0.5) |
    0 |
    (((sat(m) * 255 + 0.5) | 0) << 8) |
    (((sat(h) * 255 + 0.5) | 0) << 16) |
    (((sat(v) * 255 + 0.5) | 0) << 24)
  );
}
const clampI = (v, n) => (v < 0 ? 0 : v >= n ? n - 1 : v);

function skyVisibility(H, n, ts) {
  const half = n >= 512;
  if (half) {
    H = down(H, n, 2);
    n /= 2;
    ts *= 2;
  }
  const V = new Float32Array(n * n),
    reach = [1, 3, 6, 12].filter((s) => s * ts < 2.5 || s === 1),
    R = reach[reach.length - 1];
  const off = [],
    inv = [];
  for (const [dx, dz] of [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ])
    for (const d of reach) {
      off.push((dz * n + dx) * d);
      inv.push(1 / (d * ts * Math.hypot(dx, dz)));
    }
  const O = Int32Array.from(off),
    I = Float32Array.from(inv),
    ns = reach.length;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        h = H[k];
      if (i < R || j < R || i >= n - R || j >= n - R) {
        V[k] = 1;
        continue;
      }
      let v = 0;
      for (let o = 0; o < 8 * ns;) {
        let m = 0;
        for (const e = o + ns; o < e; o++) {
          const sl = (H[k + O[o]] - h) * I[o];
          if (sl > m) m = sl;
        }
        v += 0.125 / (1 + m * m);
      }
      V[k] = v;
    }
  diffuse(V, n, 2, 0.24);
  const B = V;
  return half ? up(B, n, 2) : B;
}

const TUNE = {
  fg: 0.055,
  top: 0.2,
  crush: 0.2,
  torn: 0.5,
  tail: 0.8,
  slump: 0.02,
  tussock: 0.7,
  lawnObj: 0.1,
  dk: 0.07,
  ero: 5,
  dep: 0.14,
  run: 1.6,
  fgGain: 0.85,
  blur: 0.55,
  slope: 0.9,
  gain: 1.15,
  sward: 2.5,
  lp: 0.6,
};

export class Heightfield {
  constructor(seed, wind, opts = {}) {
    this.seed = seed;
    const wl = Math.hypot(wind[0], wind[1]) || 1;
    this.wx = wind[0] / wl;
    this.wz = wind[1] / wl;
    this.g = makeGen(seed * 7919 + 13);
    this.opts = opts;
  }
  buildEnv() {
    const corridor = makeCorridor();
    const [sx, sz] = ROUTE_SHIFT;
    this.cTrack = new Field(-20 + sx, -20 + sz, 40, 121, (x, z) =>
      x < -11 + sx || x > 13 + sx || z < -7.5 + sz || z > 4.5 + sz ? 6 : Math.min(6, distToPolyline(x, z, FOX_TRACK)),
    );
    const g = this.g;
    this.cCorr = new Field(
      -16,
      -16,
      32,
      81,
      (x, z) =>
        1 - sstep(-1.2, 4.0, corridor(x, z) + 1.3 * g.gn(x * 0.3 + 90, z * 0.3) + 0.5 * g.gn(x * 0.9 - 50, z * 0.9)),
    );
  }
  buildCore(ci0, cj0, n, T) {
    const ts = NEAR.size / NEAR.n,
      x0 = -NEAR.size / 2 + ci0 * ts,
      z0 = -NEAR.size / 2 + cj0 * ts;
    let t = performance.now();
    const lap = (k) => {
      const q = performance.now();
      T[k] = q - t;
      t = q;
    };
    const g = this.g,
      r = g.rng,
      J = (a) => (r() - 0.5) * a;
    const P = new Pack(x0, z0, n, ts, g, this.wx, this.wz, false);
    const N = n * n;
    P.growSoil();
    lap('soil');
    P.avoid = (x, z, rad) => this.cTrack.at(x, z) < 0.7 + rad * 1.2;
    P.keepBig = (x, z) => r() < this.cCorr.at(x, z) * 0.8;
    P.growTussocks(TUNE.tussock, [
      [-2.6 + J(0.8), 4.8 + J(0.6), 1.4],
      [-1.2 + J(0.8), 3.4 + J(0.5), 1.4],
      [-0.3 + J(0.8), 6.0 + J(0.5), 1.2],
      [-2.3 + J(0.8), -2.4 + J(0.4), 1.6],
      [0.6 + J(0.6), -2.3 + J(0.5), 1.5],
      [-4.5 + J(1), -4.8 + J(0.6), 2.4],
      [0.5 + J(1), -4.2 + J(0.6), 2],
    ]);
    lap('tussock');
    P.growDeadfall(0.025, 0.15, [
      [-4.5 + J(1), -3.8 + J(0.5), 0.12 + J(0.4), 6 + r() * 3, 0.17, 0.45 + r() * 0.2],
      [1.5 + J(0.8), -5.5 + J(0.6), 1.9 + J(0.4), 3.2, 0.14, 0.4],
      [3.5 + J(1), -6.5 + J(1), 2.6 + J(0.6), 4 + r() * 2, 0.13, 0.4 + r() * 0.4],
    ]);
    P.branch(-3.2 + J(0.6), 4.3 + J(0.6), -0.2 + J(0.6), 2.6, 0.05, 0.8);
    P.branch(0.3 + J(0.6), -1.9 + J(0.4), 0.5 + J(0.6), 2.2, 0.045, 1.0);
    lap('deadfall');
    const trees = this.opts.trees;
    if (trees && trees.length) {
      for (const q of trees)
        if (q.x > x0 && q.x < x0 + n * ts && q.z > z0 && q.z < z0 + n * ts) P.roots(q.x, q.z, q.r || 0.12);
    } else
      for (let c = 0; c < 40; c++) {
        const [x, z] = P.rnd();
        if (P.meadow.at(x, z) < 0.2 && this.cCorr.at(x, z) < 0.3) P.roots(x, z, 0.08 + 0.12 * r());
      }
    P.growMoss(0.18);
    P.growSward(TUNE.sward);
    P.growSward(0.6, 2.2);
    lap('moss');
    P.bury(0.85);
    lap('bury');
    const st = 8,
      m = n / st + 1;
    const env = (f, k = st) => {
      const L = new Float32Array(m * m);
      for (let j = 0; j < m; j++)
        for (let i = 0; i < m; i++) L[j * m + i] = f(x0 + (i * st + 0.5) * ts, z0 + (j * st + 0.5) * ts);
      return up(L, m, k, true);
    };
    const lawn = env((x, z) => this.cCorr.at(x, z));
    const open = env(
      (x, z) => sat(0.3 + 0.75 * P.clear.at(x - this.wx * 2, z - this.wz * 2) + 0.25 * g.gn(x * 0.2 + 70, z * 0.2)),
      4,
    );
    const depthK = env((x, z) => 0.86 + 0.16 * P.clear.at(x, z) + TUNE.dk * g.gn(x * 0.22 + 11, z * 0.22));
    const G = (P.G = P.floor);
    for (let k = 0; k < N; k++) {
      const l = lawn[k],
        o = P.obj[k];
      G[k] = G[k] * (1 - 0.6 * l) + (l > 0 ? mix(o, capBothHard(o * 0.8, TUNE.lawnObj, 1), l) : o);
    }
    P.S = G.slice();
    lap('env');
    P.storm(0.22, null, 0.22, depthK);
    P.dents = new Float32Array(N);
    const old = new Float32Array(N),
      hist = new Float32Array(N),
      mid = new Float32Array(N),
      fresh = new Float32Array(N);
    P.trail(
      old,
      hist,
      [
        [13, 9 + J(3)],
        [4 + J(2), 2.5 + J(1)],
        [-3 + J(1), -3 + J(1)],
        [-13, -8 + J(3)],
      ],
      { stride: 0.5, gauge: 0.06, rad: 0.09, depth: 0.07, drag: 0.35, wander: 0.06, mark: 0.35 },
    );
    for (let k = 0; k < N; k++) P.S[k] += old[k];
    lap('storm1');
    P.storm(0.14, { slope: TUNE.slope, max: 0.06, k: 0.7 }, 0.2, depthK, true);
    lap('storm2');
    const wk = 2.2 * (this.opts.wind ?? 1);
    const W = P.wind(
      open,
      { ero: TUNE.ero, dep: TUNE.dep, bg: 0.01, maxEro: 0.035, span: 4, run: TUNE.run, eroKeep: 0.8 },
      0.1,
    );
    const Mv = W.move;
    for (let k = 0; k < N; k++) P.S[k] += wk * capBoth(Mv[k], 0.12, 0.05);
    lap('wind');
    const dog = { stride: 0.36, gauge: 0.05, rad: 0.08, depth: 0.04, drag: 0.45, wander: 0.08, mark: 0.6 };
    P.trail(
      mid,
      hist,
      [
        [-14, 7 + J(2)],
        [-6, 4.2 + J(1)],
        [-1.6 + J(0.6), 3.3 + J(0.5)],
        [4, 4.5 + J(1.5)],
        [14, 1 + J(3)],
      ],
      dog,
    );
    P.trail(
      mid,
      hist,
      [
        [6 + J(2), -14],
        [2.5 + J(1), -6],
        [-0.5 + J(1), -2.4 + J(0.5)],
        [-6, -3.5 + J(1)],
        [-12, -9],
      ],
      { ...dog, group: 3, stride: 0.9, gauge: 0.06, rad: 0.06, depth: 0.035, drag: 0 },
    );
    const colony = [
      [-1.8 + J(1), 2.2 + J(0.8)],
      [0.2 + J(1), 4.6 + J(1)],
      [-1.2 + J(2), -1.6 + J(0.5)],
    ];
    for (const [x, z] of colony) P.voles(mid, hist, x, z, 3 + r() * 3, 0.017);
    for (let c = 0; c < 60; c++) {
      const [x, z] = P.rnd();
      if (r() < P.wet.at(x, z) * P.meadow.at(x, z)) P.voles(mid, hist, x, z, P.heavy(1.5, 8, 1), 0.008 + 0.012 * r());
    }
    for (let c = 0; c < 60; c++) {
      const [x, z] = P.rnd(),
        md = P.meadow.at(x, z);
      if (r() < md * 0.95) continue;
      P.drop(mid, hist, x, z, P.heavy(0.04, 0.15, 1.3), 0.3 + 0.5 * r());
    }
    const sedge = new Float32Array(N);
    const pit = new Float32Array(N);
    for (let c = 0; c < 300; c++) {
      const x = -10 + r() * 22,
        z = -4 + r() * 18;
      const fit = sstep(0.3, 0.6, g.vn(x * 0.5 + 60, z * 0.5));
      if (this.cTrack.at(x, z) < 0.8 || r() > (0.02 + 0.38 * fit) * (0.15 + 0.85 * this.cCorr.at(x, z))) continue;
      P.growSedge(sedge, pit, x, z, Math.round(P.heavy(2, 22, 1.1)));
    }
    for (const [x, z] of [
      [-2.7, 5.4],
      [-1.6, 4.2],
      [-2.2, 2.6],
      [-0.9, 5.9],
      [0.3, 2.0],
      [-3.6, 1.3],
      [-1.0, 1.6],
      [1.6, 1.3],
    ])
      P.growSedge(sedge, pit, x + J(0.5), z + J(0.5), Math.round(P.heavy(4, 16, 1.0)));
    P.drapeLow(sedge);
    for (let k = 0; k < N; k++) if (pit[k] < -1e-4) sedge[k] += pit[k] * (1 - sat(sedge[k] * 50));
    for (let k = 0; k < N; k++) if (P.dents[k]) mid[k] += P.dents[k] * (1 - sat(mid[k] * 40));
    for (let k = 0; k < N; k++) P.S[k] += ((mid[k] ? capBoth(mid[k], 0.07, 0.06) : 0) + sedge[k]) * (1 - lawn[k]);
    lap('history');
    P.dents.fill(0);
    P.storm(0.05, null, 0.05, null, true);
    const inside = trees ? trees.filter((q) => q.x > x0 && q.x < x0 + n * ts && q.z > z0 && q.z < z0 + n * ts) : [];
    const edge = (x, z) => {
      if (!inside.length) return [x, z];
      const tr = inside[(r() * inside.length) | 0];
      return [tr.x + this.wx + P.gaussR(), tr.z + this.wz + P.gaussR()];
    };
    for (let c = 0; c < 24; c++) {
      const [x, z] = edge(...P.rnd());
      if (!inside.length && r() < P.meadow.at(x, z)) continue;
      P.drop(fresh, hist, x, z, P.heavy(0.04, 0.13, 1.3), 0.4 * r());
    }
    P.drop(fresh, hist, -1.3 + J(0.6), 5.6 + J(0.6), 0.09, 0.2);
    P.drop(fresh, hist, -3.4 + J(0.8), -3.4 + J(0.6), 0.1, 0.2);
    for (let k = 0; k < N; k++) if (P.dents[k]) fresh[k] += P.dents[k] * (1 - sat(fresh[k] * 40));
    diffuse(fresh, n, 1, 0.25);
    lap('storm3');
    const broad = gauss(P.S, n, 3.5 / ts);
    const H = depthK,
      mound = new Float32Array(N);
    const smoothHist = hist;
    for (let k = 0; k < N; k++)
      H[k] = P.S[k] - broad[k] + 0.004 + (fresh[k] ? capBoth(fresh[k], 0.1, 0.05) * (1 - lawn[k]) : 0);
    diffuse(mid, n, 1, 0.25);
    const trace = mid;
    for (let k = 0; k < N; k++) trace[k] += fresh[k] + sedge[k];
    const dT = env((x, z) => this.cTrack.at(x, z)),
      corr = lawn;
    const fine = gauss(H, n, TUNE.lp / ts);
    envelope(this.opts.foreground || TUNE.fg, H, fine, trace, dT, corr, P.obj, mound, smoothHist);
    const vis = skyVisibility(H, n, ts);
    lap('envelope');
    this.stats = P.stats;
    return { H, crust: W.crust, mound, hist: smoothHist, vis };
  }
  buildOuter() {
    const n = 256,
      ts = NEAR.size / n,
      x0 = -NEAR.size / 2;
    const P = new Pack(x0, x0, n, ts, makeGen(this.seed * 15485863 + 7), this.wx, this.wz, true);
    P.growSoil();
    P.growTussocks(0.06, [], 0.45, 1.3);
    P.growDeadfall(0.01, 0);
    P.growMoss(0.02);
    P.G = new Float32Array(n * n);
    for (let k = 0; k < n * n; k++) P.G[k] = P.floor[k] + P.obj[k];
    P.S = P.G.slice();
    const open = new Float32Array(n * n),
      dk = new Float32Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const c = P.clear.at(x0 + i * ts, x0 + j * ts);
        open[j * n + i] = 0.3 + 0.7 * c;
        dk[j * n + i] = 0.86 + 0.16 * c;
      }
    P.storm(0.4, { slope: 0.5, max: 0.15, k: 0.8 }, 0.4, dk, true);
    const W = P.wind(
      open,
      { ero: TUNE.ero * 0.5, dep: 0.4, bg: 0.01, maxEro: 0.02, span: 2, run: 1, eroKeep: 0.7 },
      0.12,
    );
    const H = new Float32Array(n * n),
      mound = new Float32Array(n * n);
    let mean = 0;
    for (let k = 0; k < n * n; k++) mean += P.S[k];
    mean /= n * n;
    for (let k = 0; k < n * n; k++) {
      H[k] = capBoth((P.S[k] - mean) * 1.2 + W.move[k], 0.3, 0.2);
      mound[k] = sat(H[k] * 5);
    }
    return { H: gauss(H, n, 0.8), crust: W.crust, mound, vis: skyVisibility(H, n, ts) };
  }
  farMeso(x, z) {
    const g = this.g,
      u = x * this.wx + z * this.wz,
      v = -x * this.wz + z * this.wx;
    return (
      0.06 * g.fbm(u * 0.09, v * 0.16, 2) + 0.25 * g.fbm(x * 0.02 + 3.0, z * 0.02, 3) * sstep(30, 80, Math.hypot(x, z))
    );
  }
  build() {
    const t0 = performance.now(),
      T = {};
    const N = NEAR.n,
      S = NEAR.size;
    this.buildEnv();
    T.env0 = performance.now() - t0;
    const CN = 640,
      ci0 = 704;
    const core = this.buildCore(ci0, ci0, CN, T);
    let t = performance.now();
    const outer = this.buildOuter();
    T.outer = performance.now() - t;
    t = performance.now();
    const BN = 256,
      bw = BN + 1;
    const base = new Float32Array(bw * bw);
    for (let j = 0; j <= BN; j++)
      for (let i = 0; i <= BN; i++) {
        const k = j * bw + i,
          ei = i & 1,
          ej = j & 1;
        if ((ei || ej) && (Math.abs(i - 128) > 64 || Math.abs(j - 128) > 64)) continue;
        base[k] = baseHeight(-S / 2 + (i / BN) * S, -S / 2 + (j / BN) * S);
      }
    for (let j = 0; j <= BN; j++)
      for (let i = 0; i <= BN; i++) {
        const k = j * bw + i,
          ei = i & 1,
          ej = j & 1;
        if ((ei || ej) && (Math.abs(i - 128) > 64 || Math.abs(j - 128) > 64)) {
          const d = ei ? (ej ? bw + 1 : 1) : bw;
          base[k] = 0.5 * (base[k - d] + base[k + d]);
        }
      }
    const ON = 256;
    const fmL = new Field(-S / 2, -S / 2, S, 65, (x, z) =>
      Math.max(Math.abs(x), Math.abs(z)) > 33 ? this.farMeso(x, z) : 0,
    );
    for (let j = 0; j < ON; j++)
      for (let i = 0; i < ON; i++) {
        const x = -S / 2 + ((i + 0.5) * S) / ON,
          z = -S / 2 + ((j + 0.5) * S) / ON,
          e = Math.max(Math.abs(x), Math.abs(z)) / (S / 2);
        if (e > 0.75) {
          const f = sstep(0.75, 0.98, e),
            k = j * ON + i;
          outer.H[k] = mix(outer.H[k], fmL.at(x, z), f);
          outer.mound[k] *= 1 - f;
        }
      }
    T.base = performance.now() - t;
    t = performance.now();
    const near = (this.near = new Float32Array(N * N)),
      aux = (this.nearAux = new Uint8Array(N * N * 4)),
      aux32 = new Uint32Array(aux.buffer);
    assemble(near, aux32, base, outer, core, ci0, CN);
    this.clearSightline();
    T.assemble = performance.now() - t;
    t = performance.now();
    this.far = buildFar((x, z) => baseHeight(x, z) + this.farMeso(x, z));
    T.far = performance.now() - t;
    const edit = this.opts.edit || GROUND_EDIT;
    if (edit?.apply) edit.apply(this, NEAR, FAR);
    else if (edit)
      for (const [A, G] of [
        [this.near, NEAR],
        [this.far, FAR],
      ])
        for (let j = 0; j < G.n; j++)
          for (let i = 0; i < G.n; i++)
            A[j * G.n + i] = edit(
              G.cx - G.size / 2 + ((i + 0.5) * G.size) / G.n,
              G.cz - G.size / 2 + ((j + 0.5) * G.size) / G.n,
              A[j * G.n + i],
            );
    this.buildMinMax();
    T.total = performance.now() - t0;
    this.timings = T;
  }
  clearSightline() {
    const land = FOX_PATH && FOX_PATH.pounceLand;
    if (!land || !CAMERA_TRACK || CAMERA_TRACK.length < 3) return;
    const N = NEAR.n,
      S = NEAR.size,
      ts = S / N,
      H = this.near;
    const at = (x, z) =>
      H[
        Math.min(N - 1, Math.max(0, Math.floor((z + S / 2) / ts))) * N +
          Math.min(N - 1, Math.max(0, Math.floor((x + S / 2) / ts)))
      ];
    const cams = [2, 3, 4].map((i) => CAMERA_TRACK[Math.min(i, CAMERA_TRACK.length - 1)]);
    const pts = [land, ...cams];
    const cs = 0.2;
    const x0 = Math.min(...pts.map((p) => p[0])) - 3,
      x1 = Math.max(...pts.map((p) => p[0])) + 3;
    const z0 = Math.min(...pts.map((p) => p[1])) - 3,
      z1 = Math.max(...pts.map((p) => p[1])) + 3;
    const w = Math.ceil((x1 - x0) / cs) + 1,
      h = Math.ceil((z1 - z0) / cs) + 1;
    let G = new Float32Array(w * h);
    const rays = cams
      .filter((c) => Math.hypot(c[0] - land[0], c[1] - land[1]) > 6)
      .map((c) => {
        const D = Math.hypot(c[0] - land[0], c[1] - land[1]);
        return { ux: (c[0] - land[0]) / D, uz: (c[1] - land[1]) / D, D, cy: at(c[0], c[1]) + 0.5 };
      });
    if (!rays.length) return;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = x0 + i * cs,
          z = z0 + j * cs,
          y = at(x, z);
        let cut = 0;
        for (const R of rays) {
          const dx = x - land[0],
            dz = z - land[1];
          const d = dx * R.ux + dz * R.uz,
            o = -dx * R.uz + dz * R.ux;
          const k = sstep(0.8, 2.0, d) * (1 - sstep(R.D - 4, R.D - 2, d)) * (1 - sstep(0.9, 2.2, Math.abs(o)));
          if (k <= 0) continue;
          const oc = Math.max(-1, Math.min(1, o));
          const gy = at(land[0] - R.uz * oc, land[1] + R.ux * oc) - 0.05;
          const lim = gy + ((R.cy - gy) * d) / R.D;
          const e = y - lim,
            soft = 0.03;
          cut = Math.max(cut, Math.min(0.08, 0.5 * (e + Math.sqrt(e * e + soft * soft)) - 0.004) * k);
        }
        G[j * w + i] = cut;
      }
    const blur = (src, r) => {
      const tmp = new Float32Array(w * h),
        out = new Float32Array(w * h);
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          let s = 0;
          for (let q = -r; q <= r; q++) s += src[j * w + Math.min(w - 1, Math.max(0, i + q))];
          tmp[j * w + i] = s / (2 * r + 1);
        }
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          let s = 0;
          for (let q = -r; q <= r; q++) s += tmp[Math.min(h - 1, Math.max(0, j + q)) * w + i];
          out[j * w + i] = s / (2 * r + 1);
        }
      return out;
    };
    G = blur(blur(G, 2), 2);
    const i0 = Math.max(0, Math.floor((x0 + S / 2) / ts)),
      i1 = Math.min(N - 1, Math.ceil((x1 + S / 2) / ts));
    const j0 = Math.max(0, Math.floor((z0 + S / 2) / ts)),
      j1 = Math.min(N - 1, Math.ceil((z1 + S / 2) / ts));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = -S / 2 + (i + 0.5) * ts,
          z = -S / 2 + (j + 0.5) * ts;
        const fx = (x - x0) / cs,
          fz = (z - z0) / cs;
        if (fx < 0 || fz < 0 || fx >= w - 1 || fz >= h - 1) continue;
        const a = Math.floor(fx),
          b = Math.floor(fz),
          u = fx - a,
          v = fz - b,
          q = b * w + a;
        const c = (G[q] * (1 - u) + G[q + 1] * u) * (1 - v) + (G[q + w] * (1 - u) + G[q + w + 1] * u) * v;
        if (c <= 0) continue;
        const cut = Math.min(0.08, c * 1.3) * sstep(0.7, 1.5, this.cTrack.at(x, z));
        H[j * N + i] -= cut;
      }
  }
  buildMinMax() {
    const N = NEAR.n,
      C = 64,
      cell = N / C,
      H = this.near;
    this.mmN = C;
    const mn = (this.mmMin = new Float32Array(C * C).fill(1e9)),
      mx = (this.mmMax = new Float32Array(C * C).fill(-1e9));
    for (let j = 0; j < N; j++) {
      const row = (j >> 5) * C;
      for (let c = 0; c < C; c++) {
        let a = mn[row + c],
          b = mx[row + c];
        for (let i = c * cell, e = i + cell, o = j * N; i < e; i++) {
          const h = H[o + i];
          if (h < a) a = h;
          if (h > b) b = h;
        }
        mn[row + c] = a;
        mx[row + c] = b;
      }
    }
  }
  sampleGrid(arr, n, size, cx, cz, x, z) {
    let fx = ((x - cx + size / 2) / size) * n - 0.5,
      fz = ((z - cz + size / 2) / size) * n - 0.5;
    fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
    fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
    const ix = Math.floor(fx),
      iz = Math.floor(fz),
      tx = fx - ix,
      tz = fz - iz;
    const k = iz * n + ix;
    return (arr[k] * (1 - tx) + arr[k + 1] * tx) * (1 - tz) + (arr[k + n] * (1 - tx) + arr[k + n + 1] * tx) * tz;
  }
  height(x, z) {
    const e = Math.max(Math.abs(x - NEAR.cx), Math.abs(z - NEAR.cz)) / (NEAR.size / 2);
    if (e < 0.995) return this.sampleGrid(this.near, NEAR.n, NEAR.size, NEAR.cx, NEAR.cz, x, z);
    return this.sampleGrid(this.far, FAR.n, FAR.size, FAR.cx, FAR.cz, x, z);
  }
  range(x0, z0, x1, z1) {
    const S = NEAR.size,
      C = this.mmN;
    if (x0 < -S / 2 || z0 < -S / 2 || x1 > S / 2 || z1 > S / 2) {
      let mn = 1e9,
        mx = -1e9;
      for (let j = 0; j <= 4; j++)
        for (let i = 0; i <= 4; i++) {
          const h = this.height(x0 + ((x1 - x0) * i) / 4, z0 + ((z1 - z0) * j) / 4);
          mn = Math.min(mn, h);
          mx = Math.max(mx, h);
        }
      return [mn - 0.5, mx + 0.5];
    }
    const cs = S / C;
    const i0 = Math.max(0, Math.floor((x0 + S / 2) / cs)),
      i1 = Math.min(C - 1, Math.floor((x1 + S / 2) / cs));
    const j0 = Math.max(0, Math.floor((z0 + S / 2) / cs)),
      j1 = Math.min(C - 1, Math.floor((z1 + S / 2) / cs));
    let mn = 1e9,
      mx = -1e9;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * C + i;
        if (this.mmMin[k] < mn) mn = this.mmMin[k];
        if (this.mmMax[k] > mx) mx = this.mmMax[k];
      }
    return [mn, mx];
  }
}
