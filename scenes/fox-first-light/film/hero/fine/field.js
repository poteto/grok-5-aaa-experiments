export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
export function rng(seed) {
  let s = (Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ 0x2545f491) >>> 0;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f();
  f.r = (a, b) => a + (b - a) * f();
  f.g = () => (f() + f() + f() - 1.5) * 2;
  return f;
}
export function h3(x, y, z = 0) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const T3 = new Float32Array(4096);
for (let i = 0; i < 4096; i++) T3[i] = h3(i, 7, 3) * 2 - 1;

export function n3(x, y, z) {
  const fx = Math.floor(x),
    fy = Math.floor(y),
    fz = Math.floor(z);
  let u = x - fx,
    v = y - fy,
    w = z - fz;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const X = fx & 15,
    Y = (fy & 15) << 4,
    Z = (fz & 15) << 8,
    X1 = (fx + 1) & 15,
    Y1 = ((fy + 1) & 15) << 4,
    Z1 = ((fz + 1) & 15) << 8;
  const a = T3[X | Y | Z] + (T3[X1 | Y | Z] - T3[X | Y | Z]) * u,
    b = T3[X | Y1 | Z] + (T3[X1 | Y1 | Z] - T3[X | Y1 | Z]) * u;
  const c = T3[X | Y | Z1] + (T3[X1 | Y | Z1] - T3[X | Y | Z1]) * u,
    d = T3[X | Y1 | Z1] + (T3[X1 | Y1 | Z1] - T3[X | Y1 | Z1]) * u;
  const e = a + (b - a) * v,
    f = c + (d - c) * v;
  return e + (f - e) * w;
}

const S = 512,
  M = S - 1;
const LAT = new Float32Array(65536);
for (let i = 0; i < 65536; i++) LAT[i] = h3(i & 255, i >> 8, 91);
const lat = (x, y, s) => LAT[((x + s * 37) & 255) | (((y + s * 101) & 255) << 8)];

function tn(u, v, px, py, seed) {
  const x = u * px,
    y = v * py,
    fx = Math.floor(x),
    fy = Math.floor(y);
  let a = x - fx,
    b = y - fy;
  a = a * a * (3 - 2 * a);
  b = b * b * (3 - 2 * b);
  const x0 = ((fx % px) + px) % px,
    y0 = ((fy % py) + py) % py,
    x1 = (x0 + 1) % px,
    y1 = (y0 + 1) % py;
  const p = lat(x0, y0, seed),
    q = lat(x1, y0, seed),
    r = lat(x0, y1, seed),
    s = lat(x1, y1, seed);
  return p + (q - p) * a + (r - p + (s - r - q + p) * a) * b;
}
const tf = (u, v, px, py, o, seed) => {
  let s = 0,
    a = 0.5,
    n = 0;
  for (let i = 0; i < o; i++) {
    s += a * tn(u, v, px, py, seed + i * 17);
    n += a;
    a *= 0.5;
    px *= 2;
    py *= 2;
  }
  return s / n;
};

function cells(nx, ny, seed, jit = 0.9, asp = 1) {
  const P = new Float32Array(nx * ny * 3);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const o = (j * nx + i) * 3;
      P[o] = 0.5 + (h3(i, j, seed) - 0.5) * jit;
      P[o + 1] = 0.5 + (h3(i, j, seed + 1) - 0.5) * jit;
      P[o + 2] = h3(i, j, seed + 2);
    }
  const out = new Float64Array(5);
  return (u, v) => {
    const x = u * nx,
      y = v * ny,
      cx = Math.floor(x),
      cy = Math.floor(y);
    let d1 = 1e9,
      d2 = 1e9,
      id = 0,
      bx = 0,
      by = 0,
      ex = 0,
      ey = 0;
    for (let j = -1; j <= 1; j++) {
      const row = ((((cy + j) % ny) + ny) % ny) * nx;
      for (let i = -1; i <= 1; i++) {
        const o = (row + ((((cx + i) % nx) + nx) % nx)) * 3,
          dx = cx + i + P[o] - x,
          dy = (cy + j + P[o + 1] - y) * asp,
          d = dx * dx + dy * dy;
        if (d < d1) {
          d2 = d1;
          ex = bx;
          ey = by;
          d1 = d;
          id = P[o + 2];
          bx = dx;
          by = dy;
        } else if (d < d2) {
          d2 = d;
          ex = dx;
          ey = dy;
        }
      }
    }
    const gx = ex - bx,
      gy = ey - by,
      gl = Math.sqrt(gx * gx + gy * gy) || 1;
    out[0] = ((ex + bx) * 0.5 * gx + (ey + by) * 0.5 * gy) / gl;
    out[1] = id;
    out[2] = bx;
    out[3] = by;
    out[4] = Math.sqrt(d1);
    return out;
  };
}

export class Field {
  constructor(w, h, n = 3, c) {
    this.w = w;
    this.h = h;
    this.c = c || [];
    if (!c) for (let i = 0; i < n; i++) this.c.push(new Float32Array(S * S));
  }
  at(k, u, v) {
    const x = (u / this.w) * S,
      y = (v / this.h) * S,
      fx = Math.floor(x),
      fy = Math.floor(y),
      a = x - fx,
      b = y - fy,
      C = this.c[k];
    const x0 = fx & M,
      x1 = (fx + 1) & M,
      y0 = (fy & M) * S,
      y1 = ((fy + 1) & M) * S;
    const p = C[y0 + x0] + (C[y0 + x1] - C[y0 + x0]) * a,
      q = C[y1 + x0] + (C[y1 + x1] - C[y1 + x0]) * a;
    return p + (q - p) * b;
  }
}
function blur(A, r) {
  const B = new Float32Array(S * S),
    C = new Float32Array(S * S),
    k = 1 / (2 * r + 1);
  for (let j = 0; j < S; j++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += A[j * S + (i & M)];
    for (let i = 0; i < S; i++) {
      B[j * S + i] = s * k;
      s += A[j * S + ((i + r + 1) & M)] - A[j * S + ((i - r) & M)];
    }
  }
  for (let i = 0; i < S; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += B[(j & M) * S + i];
    for (let j = 0; j < S; j++) {
      C[j * S + i] = s * k;
      s += B[((j + r + 1) & M) * S + i] - B[((j - r) & M) * S + i];
    }
  }
  return C;
}

function finish(F, r, gain = 1) {
  const H = F.c[0];
  let m = 0;
  for (let i = 0; i < H.length; i++) m += H[i];
  m /= H.length;
  for (let i = 0; i < H.length; i++) H[i] -= m;
  const B = blur(blur(H, r), r);
  let v = 0;
  for (let i = 0; i < H.length; i++) v += (H[i] - B[i]) ** 2;
  v = Math.sqrt(v / H.length) || 1;
  for (let i = 0; i < H.length; i++) F.c[1][i] = clamp(((H[i] - B[i]) / v) * 0.6 * gain, -1, 1);
  return F;
}
const each = (fn) => {
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) fn((i + 0.5) / S, (j + 0.5) / S, j * S + i);
};
const lin = (a, b, x) => sat((x - a) / (b - a));

let CACHE = null;
export const packFields = () =>
  Object.fromEntries(Object.entries(fields()).map(([k, f]) => [k, { w: f.w, h: f.h, c: f.c }]));
export const setFields = (o) => {
  CACHE = Object.fromEntries(Object.entries(o).map(([k, f]) => [k, new Field(f.w, f.h, 3, f.c)]));
};

export function fields() {
  if (CACHE) return CACHE;
  const crust = new Field(0.8, 1.6);
  {
    const c1 = cells(16, 8, 11, 0.9, 1.3),
      c2 = cells(34, 20, 21, 1, 1.2),
      c3 = cells(64, 48, 31, 1, 1.2);
    each((u, v, o) => {
      const wu = u + (tf(u, v, 5, 6, 3, 5) - 0.5) * 0.07 + (tn(u, v, 40, 60, 7) - 0.5) * 0.006,
        wv = v + (tf(u, v, 6, 8, 2, 6) - 0.5) * 0.03;
      let q = c1(wu, wv);
      const e = q[0],
        id = q[1],
        dx = q[2],
        dy = q[3];
      const gap = 0.04 + 0.08 * tn(u, v, 10, 12, 8),
        top = 0.013 + 0.008 * id;
      const s1 = lin(gap * 0.3, gap * 0.3 + 0.1, e),
        s2 = lin(gap + 0.14, gap + 0.24, e + (tn(u, v, 30, 30, 9) - 0.5) * 0.06);
      let h = top * (0.6 * s1 + 0.4 * s2) + (dx * (id - 0.5) * 0.007 + dy * (((id * 5.3) % 1) - 0.5) * 0.004) * s1;
      q = c2(wu + 0.3, wv);
      const br = lin(0, 0.1, q[0]);
      h += ((q[1] - 0.5) * 0.004 - (1 - br) * 0.003 * (q[1] > 0.3 ? 1 : 0.3)) * s1;
      q = c3(wu, wv);
      h += ((q[1] - 0.5) * 0.002 - (1 - lin(0, 0.15, q[0])) * 0.0012) * (0.4 + 0.6 * s1);
      crust.c[0][o] = h;
      crust.c[2][o] = s1;
    });
    finish(crust, 10, 0.8);
  }
  const wood = new Field(0.8, 1.6);
  {
    const R = rng(77),
      checks = [];
    for (let i = 0; i < 30; i++) checks.push([R(), R(), R.r(0.08, 0.4), R.r(0.006, 0.014), R.r(0.012, 0.022), R() * 9]);
    const lanes = (n, segs, amp, seed) => {
      const cut = [0];
      for (let i = 0; i < n; i++) cut.push(cut[i] + 0.5 + h3(i, seed, 1));
      for (let i = 0; i <= n; i++) cut[i] /= cut[n];
      const lut = new Int16Array(2048);
      for (let i = 0, k = 0; i < 2048; i++) {
        while (cut[k + 1] < i / 2048) k++;
        lut[i] = k;
      }
      return (u, v) => {
        u -= Math.floor(u);
        let k = lut[(u * 2048) | 0];
        if (u < cut[k]) k--;
        const f = (u - cut[k]) / (cut[k + 1] - cut[k]);
        const ns = Math.max(1, Math.round(segs * (0.6 + 0.8 * h3(k, seed, 2)))),
          y = v * ns + h3(k, seed, 3) + (f - 0.5) * 0.9 * (h3(k, seed, 4) - 0.5) * 2;
        const j = Math.floor(y),
          g = y - j,
          jj = ((j % ns) + ns) % ns,
          r1 = h3(k, jj, seed + 5),
          r2 = h3(k, jj, seed + 6);
        const dir = r2 < 0.5 ? g : 1 - g;
        const on = 0.4 + 0.6 * ss(0.2, 0.7, h3(k, 0, seed + 7));
        const jn = (jj + 1) % ns,
          r3 = h3(k, jn, seed + 5),
          snap = h3(k, jj, seed + 8) < 0.2;
        const lvl = snap ? r1 : mix(r1, r3, ss(0.3, 1, g));
        const ramp = ((lvl - 0.5) * amp + (snap ? (g * g - 0.33) * amp * 1.0 * ss(0, 0.25, 1 - g) : 0)) * on;
        const side = ss(0, 0.45, Math.min(f, 1 - f));
        return (
          ramp * (0.5 + 0.5 * side) - (1 - side) * amp * 0.35 * on + (f - 0.5) * (h3(k, 0, seed + 9) - 0.5) * amp * 0.8
        );
      };
    };
    const L1 = lanes(56, 3, 0.009, 100),
      L2 = lanes(96, 5, 0.01, 200),
      L3 = lanes(150, 8, 0.0045, 300);
    each((u, v, o) => {
      const wu = u + (tf(u, v, 4, 4, 3, 15) - 0.5) * 0.04 + (tn(u, v, 20, 40, 16) - 0.5) * 0.006;
      let h = L1(wu, v) + L2(wu + 0.21, v + 0.4) + L3(wu + 0.5, v);
      let cut = 0;
      for (const c of checks) {
        let dv = v - c[1];
        dv -= Math.round(dv);
        const t = Math.abs(dv) / c[2];
        if (t > 1) continue;
        let du = wu - c[0];
        du -= Math.round(du);
        if (Math.abs(du) > 0.03) continue;
        du -= 0.008 * Math.sin(dv * 18.85 + c[5]);
        du -= Math.round(du);
        const w = c[3] * (1 - t * t) + 1e-5,
          k = 1 - lin(w * 0.3, w, Math.abs(du));
        if (k > 0) {
          h -= c[4] * k * (1 - t * 0.6);
          cut = Math.max(cut, k);
        }
      }
      wood.c[0][o] = h;
      wood.c[2][o] = cut;
    });
    wood.c[0] = blur(wood.c[0], 1);
    finish(wood, 6, 0.9);
  }
  const paper = new Field(0.8, 1.6);
  {
    const c1 = cells(4, 44, 61, 0.9, 1.0),
      R = rng(91);
    each((u, v, o) => {
      const wu = u + (tf(u, v, 4, 6, 2, 25) - 0.5) * 0.06,
        wv = v + (tf(u, v, 6, 10, 3, 26) - 0.5) * 0.012;
      const zone = ss(0.45, 0.62, tf(u, v, 3, 6, 2, 27));
      const q = c1(wu, wv),
        id = q[1],
        dir = id > 0.5 ? 1 : -1,
        amp = ss(0.4, 0.9, (id * 7.31) % 1) * zone;
      const ramp = sat(0.5 - q[3] * dir * 0.9);
      let h = amp * ramp * ramp * 0.004 * lin(0, 0.06, q[0]);
      h += (tf(u, v, 3, 60, 2, 29) - 0.5) * 0.0015 + (tf(u, v, 8, 16, 2, 30) - 0.5) * 0.003;
      paper.c[0][o] = h;
    });
    const H = paper.c[0],
      Lc = paper.c[2];
    for (let i = 0; i < 250; i++) {
      const cu = R() * S,
        cv = R() * S,
        big = R() < 0.2,
        hl = ((big ? R.r(0.02, 0.05) : R.r(0.006, 0.02)) / 0.8) * S,
        hh = ((big ? R.r(0.004, 0.007) : R.r(0.003, 0.005)) / 1.6) * S,
        amp = big ? 0.0035 : 0.0022,
        tilt = R.r(-0.05, 0.05);
      for (let x = -Math.ceil(hl); x <= hl; x++) {
        const t = x / hl,
          e = Math.max(0, 1 - t * t);
        for (let y = -Math.ceil(hh) - 1; y <= hh + 1; y++) {
          const d = Math.abs(y - x * tilt) / (hh * (0.3 + 0.7 * e) + 0.3);
          if (d >= 1) continue;
          const k = (1 - d * d) * Math.sqrt(e),
            o = ((Math.floor(cv) + y) & M) * S + ((Math.floor(cu) + x) & M);
          if (k > Lc[o]) {
            H[o] += (k - Lc[o]) * amp;
            Lc[o] = k;
          }
        }
      }
    }
    finish(paper, 6, 0.7);
  }
  const snow = new Field(2.4, 2.4);
  {
    const c1 = cells(6, 6, 81, 0.8, 1),
      c2 = cells(13, 13, 85, 0.9, 1);
    each((u, v, o) => {
      const wu = u + (tf(u, v, 4, 4, 2, 35) - 0.5) * 0.1,
        wv = v + (tf(u, v, 4, 4, 2, 36) - 0.5) * 0.1;
      let q = c1(wu, wv);
      const dome = Math.sqrt(sat(q[0] * 2.2)) * (0.6 + 0.6 * q[1]);
      let h = dome * 0.035 + (tf(wu, wv, 3, 3, 2, 39) - 0.5) * 0.04;
      q = c2(wu, wv);
      h += Math.sqrt(sat(q[0] * 2.2)) * (0.4 + 0.8 * q[1]) * 0.008;
      snow.c[0][o] = h;
      snow.c[2][o] = ss(0.55, 0.7, tf(u, v, 6, 6, 2, 47));
    });
    snow.c[0] = blur(blur(snow.c[0], 5), 5);
    finish(snow, 14, 0.8);
  }
  return (CACHE = { crust, wood, paper, snow });
}

export class KMap {
  constructor(n = 4096) {
    let c = 1024;
    while (c < n * 2) c *= 2;
    this.k = new Float64Array(c).fill(-1);
    this.v = new Array(c);
    this.m = c - 1;
    this.size = 0;
  }
  slot(k) {
    let h = Math.imul((k % 4294967296) | 0, 0x9e3779b1) ^ Math.imul((k / 4294967296) | 0, 0x85ebca6b);
    h = (h ^ (h >>> 15)) & this.m;
    while (this.k[h] !== -1 && this.k[h] !== k) h = (h + 1) & this.m;
    return h;
  }
  get(k) {
    const h = this.slot(k);
    return this.k[h] === -1 ? undefined : this.v[h];
  }
  set(k, v) {
    let h = this.slot(k);
    if (this.k[h] === -1) {
      if (++this.size * 2 > this.m) {
        this.grow();
        h = this.slot(k);
      }
      this.k[h] = k;
    }
    this.v[h] = v;
  }
  grow() {
    const K = this.k,
      V = this.v,
      c = K.length * 2;
    this.k = new Float64Array(c).fill(-1);
    this.v = new Array(c);
    this.m = c - 1;
    for (let i = 0; i < K.length; i++)
      if (K[i] !== -1) {
        const h = this.slot(K[i]);
        this.k[h] = K[i];
        this.v[h] = V[i];
      }
  }
  each(fn) {
    for (let i = 0; i < this.k.length; i++) if (this.k[i] !== -1) fn(this.k[i], this.v[i]);
  }
}
