import {
  Mesh,
  X,
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  rotateAxis,
  anyPerp,
  makeRng,
  UP,
  TAU,
  GOLD,
  clamp,
  mix,
  ss,
  dist,
  dirAE,
  noise,
  prof,
} from './plants-flora.js';
import { costOf } from './plants-cat.js';
export {
  Mesh,
  X,
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  rotateAxis,
  anyPerp,
  makeRng,
  UP,
  TAU,
  GOLD,
  clamp,
  mix,
  ss,
  dist,
  dirAE,
  noise,
  prof,
};
const sin = Math.sin,
  cos = Math.cos,
  PI = Math.PI,
  abs = Math.abs,
  min = Math.min,
  max = Math.max,
  sqrt = Math.sqrt,
  floor = Math.floor,
  hypot = Math.hypot;
export const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const NRM = (v) => {
  const l = sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  return l < 1e-9 ? [0, 1, 0] : [v[0] / l, v[1] / l, v[2] / l];
};
export { NRM };
const formSeed = (s, k) => {
  let h = Math.imul(((s * 1009) | 0) ^ 0x5bd1e995, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) % k;
};
const wrapR = (R) => {
  R.gauss = () => (R() + R() + R() - 1.5) * 1.9;
  return R;
};
export const rng = (s) => wrapR(makeRng(s));
export function ctx(B, S, name, nForms) {
  const env = B.env,
    h = clamp(+S.h || 0.3, 0.02, 8),
    r = clamp(+S.r || h * 0.5, 0.03, 6),
    q = clamp(+S.q || 0);
  let cap = B.cap;
  if (!(cap < 1e7)) cap = costOf(name, h, q);
  cap = max(24, cap);
  let L = S.L && S.L.length === 3 ? NRM(S.L) : [0, 1, 0];
  if (L[1] < 0.35) L = NRM([L[0], 0.4 + max(0, L[1]), L[2]]);
  const off = S.off || [0, 0],
    ox = clamp(+off[0] || 0, -h, h),
    oz = clamp(+off[1] || 0, -h, h);
  const I = clamp(S.I ?? 0.6),
    stress = clamp(S.stress ?? 0.15),
    care = clamp(S.care ?? 0.3),
    age = clamp(S.age ?? 0.6);
  const c = {
    B,
    S,
    env,
    h,
    r,
    q,
    cap,
    L,
    I,
    stress,
    care,
    age,
    wild: 1 - care,
    shag: 0.35 + 1.3 * (1 - care),
    moist: clamp(S.moist ?? 0.6),
    x: S.x,
    y: S.y,
    z: S.z,
    ox,
    oz,
    R: wrapR(B.rng),
    rs: rng(((S.seed * 7919) ^ 0x2545f491) >>> 0),
    maxNodes: 56,
    form: S.form !== undefined ? (((S.form | 0) % nForms) + nForms) % nForms : formSeed(+S.seed || 0, nForms),
  };
  c.vig = clamp(1 - 0.55 * stress, 0.4, 1);
  c.lx = L[0] / L[1];
  c.lz = L[2] / L[1];
  c.lean = [c.lx * 0.5, c.lz * 0.5];
  const ext = max(r * 1.7, h * 0.9) + 0.1,
    cx = S.x + ox * 0.5,
    cz = S.z + oz * 0.5,
    E = ext + hypot(ox, oz) * 0.6;
  const GN = cap < 800 ? 5 : 9,
    gs = (2 * E) / (GN - 1),
    gx0 = cx - E,
    gz0 = cz - E,
    G = new Float32Array(GN * GN);
  let gmax = -1e9,
    gmin = 1e9;
  for (let j = 0; j < GN; j++)
    for (let i = 0; i < GN; i++) {
      let g = env.ground(gx0 + i * gs, gz0 + j * gs);
      if (!isFinite(g)) g = S.y;
      G[j * GN + i] = g;
      if (g > gmax) gmax = g;
      if (g < gmin) gmin = g;
    }
  const flat = gmax - gmin < 1e-4 && abs(gmax - S.y) < 1e-3;
  c.flat = flat;
  c.gmax = max(gmax, S.y);
  const lift = S.y - env.ground(S.x, S.z) > 0.05;
  c.ground = (x, z) => {
    if (lift) return S.y;
    if (flat) return gmax;
    const u = (x - gx0) / gs,
      v = (z - gz0) / gs;
    if (u < 0 || v < 0 || u > GN - 1.001 || v > GN - 1.001) return env.ground(x, z);
    const i = u | 0,
      j = v | 0,
      k = j * GN + i,
      a = u - i,
      b = v - j;
    return (G[k] * (1 - a) + G[k + 1] * a) * (1 - b) + (G[k + GN] * (1 - a) + G[k + GN + 1] * a) * b;
  };
  c.exact = lift ? () => S.y : (x, z) => env.ground(x, z);
  let fmin = 1e9;
  const f0 = env.free(S.x, S.y + min(0.3, h * 0.5), S.z);
  for (let k = 0; k < 3; k++) {
    const y = S.y + max(0.05, h * (0.15 + 0.45 * k));
    fmin = min(fmin, env.free(cx, y, cz));
    for (let a = 0; a < 6; a++)
      fmin = min(fmin, env.free(cx + cos(a * 1.047) * E * 0.6, y, cz + sin(a * 1.047) * E * 0.6));
  }
  c.bias = f0 < 0.06 ? 0.06 - f0 + min(0.25, r * 0.5) : 0;
  c.open = fmin > E * 0.9;
  c.free = c.open ? () => 9 : (x, y, z) => env.free(x, y, z) + c.bias;
  c.grad = (x, y, z) => env.grad(x, y, z);
  c.ok = (x, y, z, pad = 0) => (c.open || env.free(x, y, z) + c.bias > pad) && y > c.ground(x, z) + pad * 0.5;
  {
    const t = B.tint,
      tv = 0.94 + (t[1] - 1) * 0.6,
      th = (t[0] / t[1] - 1 - 0.1 * I) * 0.5,
      R_ = B.rng;
    c.col = (col, a = 0.4, amt = 0.12) => {
      const v = tv * (1 + (R_() - 0.5) * 2 * amt),
        hh = (R_() - 0.5) * amt * 0.7 + th,
        o = max(0, a - 0.6),
        y = max(0, 0.25 - a);
      return [
        col[0] * v * (0.97 + hh + 0.4 * o + 0.6 * y),
        col[1] * v * (1 + 0.35 * y),
        col[2] * v * (1 - 0.5 * hh - 0.2 * o),
      ];
    };
  }
  c.roll = formSeed((+S.seed || 0) + 0.37, 100000) / 100000;
  c.roll2 = formSeed((+S.seed || 0) + 0.71, 100000) / 100000;
  c.left = () => cap - B.tris;
  c.node = (par, kind, pts, o) => (B.nodes.length < c.maxNodes ? B.node(par, kind, pts, o) : B.bind(max(0, par)));
  c.rootAt = (x, z, d = 0.04) => [x, c.ground(x, z) - min(d, max(0.012, h * 0.1)), z];
  if (!c.open) {
    const yy = S.y + h * 0.6;
    let ax = 0,
      az = 0;
    for (let a = 0; a < 8; a++) {
      const dx = cos((a * TAU) / 8),
        dz = sin((a * TAU) / 8),
        f = clamp(c.free(S.x + dx * r * 0.7, yy, S.z + dz * r * 0.7) / max(0.1, r), -0.5, 1);
      ax += dx * f;
      az += dz * f;
    }
    c.esc = [ax / 4, az / 4];
  } else c.esc = [0, 0];
  return c;
}
export class LightGrid {
  constructor(c, ext, top, n = 14) {
    this.c = c;
    this.n = n;
    this.m = 14;
    this.E = ext;
    this.s = (2 * ext) / n;
    this.sy = max(top, 0.1) / this.m;
    this.cx = c.x + c.ox * 0.5;
    this.cz = c.z + c.oz * 0.5;
    this.y0 = c.y;
    const kx = clamp(c.lx, -0.9, 0.9) * 0.7,
      kz = clamp(c.lz, -0.9, 0.9) * 0.7;
    this.kx = kx;
    this.kz = kz;
    this.occ = new Float32Array(n * n * this.m);
    this.sh = new Float32Array(n * n * this.m);
  }
  col(x, y, z) {
    const dy = y - this.y0,
      i = floor((x - this.cx - this.kx * dy + this.E) / this.s),
      k = floor((z - this.cz - this.kz * dy + this.E) / this.s);
    return i < 0 || k < 0 || i >= this.n || k >= this.n ? -1 : k * this.n + i;
  }
  lay(y) {
    const j = floor((y - this.y0) / this.sy);
    return j < 0 ? 0 : j >= this.m ? this.m - 1 : j;
  }
  put(x, y, z, a) {
    const k = this.col(x, y, z);
    if (k < 0) return;
    const j = this.lay(y),
      o = k * this.m;
    this.occ[o + j] += a;
    let f = a;
    for (let i = j - 1; i >= 0; i--) {
      this.sh[o + i] += f;
      f *= 0.86;
    }
    if (a < 0.2) return;
    const ii = k % this.n,
      kk = (k / this.n) | 0,
      b = a * 0.25;
    if (ii > 0) this.spr(o - this.m, j, b);
    if (ii < this.n - 1) this.spr(o + this.m, j, b);
    if (kk > 0) this.spr(o - this.n * this.m, j, b);
    if (kk < this.n - 1) this.spr(o + this.n * this.m, j, b);
  }
  spr(o, j, a) {
    this.occ[o + j] += a;
    for (let i = j - 1; i >= max(0, j - 5); i--) {
      this.sh[o + i] += a * 1.15;
      a *= 0.7;
    }
  }
  disc(x, y, z, rad, w = 1) {
    const A = (PI * rad * rad * w) / (this.s * this.s);
    if (rad < this.s * 0.9) {
      this.put(x, y, z, min(A, 1.6));
      return;
    }
    const st = min(3, Math.ceil((rad / this.s) * 1.2)),
      cnt = st === 2 ? 13 : st === 3 ? 29 : 5,
      amt = min(1.5, A / cnt),
      dd = (rad * 0.85) / st;
    for (let i = -st; i <= st; i++)
      for (let k = -st; k <= st; k++) if (i * i + k * k <= st * st * 1.05) this.put(x + i * dd, y, z + k * dd, amt);
  }
  light(x, y, z) {
    const k = this.col(x, y, z);
    if (k < 0) return 1;
    return Math.exp(-1.3 * this.sh[k * this.m + this.lay(y)]);
  }
  crowd(x, y, z) {
    const k = this.col(x, y, z);
    if (k < 0) return 0;
    const o = k * this.m,
      j = this.lay(y);
    return this.occ[o + j] + 0.5 * ((j > 0 ? this.occ[o + j - 1] : 0) + (j < this.m - 1 ? this.occ[o + j + 1] : 0));
  }
  merit(x, y, z) {
    const k = this.col(x, y, z);
    if (k < 0) return 0.6;
    const o = k * this.m,
      j = this.lay(y);
    return (
      Math.exp(-1.3 * this.sh[o + j]) -
      0.7 * (this.occ[o + j] + 0.5 * ((j > 0 ? this.occ[o + j - 1] : 0) + (j < this.m - 1 ? this.occ[o + j + 1] : 0)))
    );
  }
}
function reserve(m, nv, ni) {
  while (m.n + nv > m.cap) m.grow();
  while (m.ni + ni + 6 > m.idx.length) {
    const i = new Uint32Array(m.idx.length * 2);
    i.set(m.idx);
    m.idx = i;
  }
}
export const writer = (m, phase = 0, stiff = 0.5) => ({ m, phase, stiff });
export function windOn(w, c, vary = true) {
  w.phase = c.B.phase;
  if (vary) c.B.organ();
  w.stiff = clamp(c.B.stiff + c.B.var);
  return w;
}
function vert(m, x, y, z, nx, ny, nz, u, v, r, g, b, ao, sw, ph, fl, st, e0, e1, e2, e3) {
  const d = m.d,
    o = m.n++ * 20;
  d[o] = x;
  d[o + 1] = y;
  d[o + 2] = z;
  d[o + 3] = nx;
  d[o + 4] = ny;
  d[o + 5] = nz;
  d[o + 6] = u;
  d[o + 7] = v;
  d[o + 8] = r;
  d[o + 9] = g;
  d[o + 10] = b;
  d[o + 11] = ao;
  d[o + 12] = sw;
  d[o + 13] = ph;
  d[o + 14] = fl;
  d[o + 15] = st;
  d[o + 16] = e0;
  d[o + 17] = e1;
  d[o + 18] = e2;
  d[o + 19] = e3;
}
function tri(I, t, a, b, c) {
  I[t] = a;
  I[t + 1] = b;
  I[t + 2] = c;
  return t + 3;
}
export function stem(w, P, r0, r1, seg, col, sw0, sw1, o) {
  const m = w.m,
    n = P.length;
  if (n < 2) return;
  const bark = o && o.bark !== undefined,
    e0 = bark ? o.bark : 3,
    e1 = bark ? 0 : 0.4,
    rnd = (o && o.rnd) ?? 0.37,
    e2 = bark ? 0.1 : rnd,
    e3 = bark ? rnd : 0.3;
  const col1 = (o && o.col1) || col,
    radii = o && o.radii,
    ao = (o && o.ao) || 0.93;
  const ring = seg <= 1 ? 2 : seg === 2 ? 4 : seg,
    nv = ring * n,
    ns = seg <= 1 ? 1 : seg === 2 ? 2 : seg;
  reserve(m, nv + 2, (n - 1) * ns * 6 + 30);
  const b0 = m.n;
  let tx,
    ty,
    tz,
    ax = 0,
    ay = 0,
    az = 0,
    L = 0;
  for (let i = 0; i < n; i++) {
    const A = P[max(0, i - 1)],
      C = P[min(n - 1, i + 1)],
      p = P[i];
    tx = C[0] - A[0];
    ty = C[1] - A[1];
    tz = C[2] - A[2];
    let l = sqrt(tx * tx + ty * ty + tz * tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    if (i === 0) {
      if (abs(ty) < 0.9) {
        ax = -tz;
        ay = 0;
        az = tx;
      } else {
        ax = 0;
        ay = tz;
        az = -ty;
      }
    } else {
      L += hypot(p[0] - A[0], p[1] - A[1], p[2] - A[2]);
      const dd = ax * tx + ay * ty + az * tz;
      ax -= tx * dd;
      ay -= ty * dd;
      az -= tz * dd;
    }
    l = sqrt(ax * ax + ay * ay + az * az);
    if (l < 1e-6) {
      ax = 1 - tx * tx;
      ay = -tx * ty;
      az = -tx * tz;
      l = sqrt(ax * ax + ay * ay + az * az) || 1;
    }
    ax /= l;
    ay /= l;
    az /= l;
    const bx = ty * az - tz * ay,
      by = tz * ax - tx * az,
      bz = tx * ay - ty * ax,
      t = i / (n - 1);
    const rr = radii ? radii[i] : r0 + (r1 - r0) * t,
      sw = clamp(sw0 + (sw1 - sw0) * t),
      cr = col[0] + (col1[0] - col[0]) * t,
      cg = col[1] + (col1[1] - col[1]) * t,
      cb = col[2] + (col1[2] - col[2]) * t;
    for (let k = 0; k < ring; k++) {
      let dx, dy, dz, nx, ny, nz;
      if (seg <= 2) {
        const s = k & 1 ? 1 : -1,
          q = seg === 2 ? 1.25 : 1.1;
        if (k < 2) {
          dx = ax * s * q;
          dy = ay * s * q;
          dz = az * s * q;
          nx = bx + ax * s * 0.5;
          ny = by + ay * s * 0.5;
          nz = bz + az * s * 0.5;
        } else {
          dx = bx * s * q;
          dy = by * s * q;
          dz = bz * s * q;
          nx = -ax + bx * s * 0.5;
          ny = -ay + by * s * 0.5;
          nz = -az + bz * s * 0.5;
        }
      } else {
        const a = (k / seg) * TAU,
          ca = cos(a),
          sa = sin(a);
        dx = nx = ax * ca + bx * sa;
        dy = ny = ay * ca + by * sa;
        dz = nz = az * ca + bz * sa;
      }
      vert(
        m,
        p[0] + dx * rr,
        p[1] + dy * rr,
        p[2] + dz * rr,
        nx,
        ny,
        nz,
        bark ? (k / ring) * 6.283 * rr : 0.3 + 0.4 * (k / ring),
        bark ? L : t * 0.6 + 0.2,
        cr,
        cg,
        cb,
        ao,
        sw,
        w.phase,
        0,
        w.stiff,
        e0,
        e1,
        e2,
        e3,
      );
    }
  }
  const I = m.idx;
  let t = m.ni;
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < ns; k++) {
      const k0 = seg <= 2 ? k * 2 : k,
        k1 = seg <= 2 ? k * 2 + 1 : (k + 1) % seg,
        a = b0 + i * ring + k0,
        b = b0 + i * ring + k1;
      if (seg <= 2) {
        t = tri(I, t, a, b + ring, b);
        t = tri(I, t, a, a + ring, b + ring);
      } else {
        t = tri(I, t, a, b, b + ring);
        t = tri(I, t, a, b + ring, a + ring);
      }
    }
  m.ni = t;
}
export function shape(f) {
  const T = new Float32Array(66);
  for (let i = 0; i <= 65; i++) T[i] = i >= 64 ? 0 : f(i / 64);
  T[0] = 0;
  return (t) => {
    if (t <= 0 || t >= 1) return 0;
    const x = t * 64,
      i = x | 0;
    return T[i] + (T[i + 1] - T[i]) * (x - i);
  };
}
export function spine(p, d, up, L, droop, bend = 0, roll = 0, twist = 0, K = 8, lift = 0) {
  let T = NRM(d);
  let S = cross(up, T);
  if (len(S) < 0.05) S = anyPerp(T);
  S = NRM(S);
  let N = cross(T, S);
  if (roll) {
    S = rotateAxis(S, T, roll);
    N = cross(T, S);
  }
  const out = new Float32Array((K + 1) * 9);
  let x = p[0],
    y = p[1],
    z = p[2];
  const ds = L / K;
  let sx = S[0],
    sy = S[1],
    sz = S[2],
    tx = T[0],
    ty = T[1],
    tz = T[2];
  const tw = twist / K,
    cw = cos(tw),
    sw = sin(tw);
  for (let i = 0; i <= K; i++) {
    const o = i * 9;
    out[o] = x;
    out[o + 1] = y;
    out[o + 2] = z;
    out[o + 3] = tx;
    out[o + 4] = ty;
    out[o + 5] = tz;
    out[o + 6] = sx;
    out[o + 7] = sy;
    out[o + 8] = sz;
    if (i === K) break;
    const u = (i + 0.5) / K;
    let a = (droop / K) * (0.45 + 1.1 * u) - (lift / K) * (1.6 - 1.2 * u);
    const hl = sqrt(tx * tx + tz * tz);
    if (hl > 0.04) {
      const el = Math.atan2(ty, hl),
        e2 = clamp(el - a, -1.53, 1.53),
        ce = cos(e2) / hl;
      tx *= ce;
      tz *= ce;
      ty = sin(e2);
    }
    if (bend) {
      const f = bend / K;
      const nx = tx + sx * f,
        ny = ty + sy * f,
        nz = tz + sz * f,
        l = sqrt(nx * nx + ny * ny + nz * nz);
      tx = nx / l;
      ty = ny / l;
      tz = nz / l;
    }
    let dd = sx * tx + sy * ty + sz * tz;
    sx -= tx * dd;
    sy -= ty * dd;
    sz -= tz * dd;
    let l = sqrt(sx * sx + sy * sy + sz * sz) || 1;
    sx /= l;
    sy /= l;
    sz /= l;
    if (twist) {
      const nx = ty * sz - tz * sy,
        ny = tz * sx - tx * sz,
        nz = tx * sy - ty * sx;
      sx = sx * cw + nx * sw;
      sy = sy * cw + ny * sw;
      sz = sz * cw + nz * sw;
    }
    x += tx * ds;
    y += ty * ds;
    z += tz * ds;
  }
  return out;
}
export const KK = (s) => s.length / 9 - 1;
export const spt = (s, i) => [s[i * 9], s[i * 9 + 1], s[i * 9 + 2]];
export const sN = (s, i) => {
  const o = i * 9;
  return cross([s[o + 3], s[o + 4], s[o + 5]], [s[o + 6], s[o + 7], s[o + 8]]);
};
export const sPts = (s, k = 4) => {
  const o = [];
  for (let i = 0; i <= k; i++) o.push(spt(s, Math.round((i / k) * KK(s))));
  return o;
};
export function ladder(budget, aspect = 0.4, maxSide = 6) {
  let k = budget < 30 ? 1 : budget < 120 ? 2 : budget < 240 ? 3 : budget < 420 ? 4 : budget < 650 ? 5 : 6;
  if (aspect < 0.2) k = min(k, budget < 60 ? 1 : 2);
  else if (aspect < 0.32) k = min(k, 3);
  else if (aspect > 0.4 && budget >= 70 && budget < 120) k = 3;
  k = min(k, maxSide);
  const rows = max(2, min(48, Math.round(budget / (4 * k) - 1 / k + 1)));
  return [rows, k];
}
const F9 = new Float32Array(9),
  round = Math.round;
const LAT = [0, 1, 2, 3, 4, 5, 6].map((k) => Array.from({ length: k + 1 }, (_, i) => (i === k ? 1 : (i / k) ** 0.95)));
function samp(s, t) {
  const K = s.length / 9 - 1;
  let f = t * K;
  let i = f | 0;
  if (t <= 0) {
    i = 0;
    f = 0;
  }
  if (i >= K) {
    i = K - 1;
    f = K;
  }
  const a = f - i,
    o = i * 9;
  for (let j = 0; j < 9; j++) F9[j] = s[o + j] + (s[o + 9 + j] - s[o + j]) * a;
  return F9;
}
export function blade(w, F, o) {
  const m = w.m,
    sp = o.sp,
    rows = o.rows,
    k = o.k,
    W = o.W,
    L = o.L;
  const nv = 2 + rows * (2 * k + 1);
  reserve(m, nv, ((rows - 1) * 4 * k + 4 * k) * 3);
  const b0 = m.n,
    i0 = m.ni;
  const e0 = o.mode + clamp(o.dmg || 0, 0, 0.98) * 0.99,
    e1 = clamp(o.age ?? 0.4),
    e2 = o.rnd,
    e3 = clamp(o.tr ?? 0.6);
  const col = o.col,
    ao = clamp(o.ao ?? 0.95, 0.86, 1),
    sw0 = o.sw0 || 0,
    sw1 = o.sw1 ?? sw0,
    fl = (o.fl ?? 0.4) * 0.5;
  const fold = o.fold ?? F.fold ?? 0.2,
    cup = o.cup ?? F.cup ?? -0.3,
    wave = k >= 2 || rows >= 5 ? (o.wave ?? F.wave ?? 0) : 0,
    wn = min(F.wn || 3, rows / 5) * TAU,
    ph = o.rnd * 40;
  const quilt = rows >= 8 ? F.quilt || 0 : 0,
    shear = k >= 2 ? F.shear || 0 : 0,
    lobe = o.flip ? (F.lobe2 ?? F.lobe ?? 0) : F.lobe || 0,
    lobeB = o.flip ? F.lobe || 0 : (F.lobe2 ?? F.lobe ?? 0);
  const PA = o.flip ? F.prof2 || F.prof : F.prof,
    PB = o.flip ? F.prof : F.prof2 || F.prof;
  const paint = o.paint,
    serr = rows >= 16 ? F.serr || 0 : 0,
    bite = o.bite || 0,
    biteT = o.biteT || 0.5,
    biteS = o.rnd > 0.5 ? 1 : -1;
  const asp = o.skew || 0,
    R1 = 2 * k + 1;
  vert(
    m,
    sp[0],
    sp[1],
    sp[2],
    0,
    0,
    0,
    0.5,
    0,
    col[0],
    col[1],
    col[2],
    ao,
    clamp(sw0),
    w.phase,
    0,
    w.stiff,
    e0,
    e1,
    e2,
    e3,
  );
  for (let j = 1; j <= rows; j++) {
    let t0 = j / (rows + 1);
    if (o.warp) t0 = o.warp(j, rows);
    else if (rows > 3 && rows < 12) t0 = 0.5 * t0 + 0.25 * (1 - cos(PI * t0));
    else if (rows <= 3) t0 = rows === 3 ? [0, 0.2, 0.5, 0.78][j] : t0 * 0.9 + 0.02;
    const envl = sin(PI * t0),
      sh = shear * ss(0, 0.25, t0) * (1 - ss(0.45, 0.95, t0));
    const lon = envl;
    samp(sp, t0);
    const px = F9[0],
      py = F9[1],
      pz = F9[2],
      tx = F9[3],
      ty = F9[4],
      tz = F9[5],
      sx = F9[6],
      sy = F9[7],
      sz = F9[8];
    const nx = ty * sz - tz * sy,
      ny = tz * sx - tx * sz,
      nz = tx * sy - ty * sx;
    const sw = clamp(sw0 + (sw1 - sw0) * t0),
      ff = fl * t0;
    let qa = 0;
    if (quilt) qa = (j & 1 ? 1 : -1) * quilt;
    for (let i = -k; i <= k; i++) {
      const s = k === 1 ? i : (i < 0 ? -1 : 1) * LAT[k][i < 0 ? -i : i],
        a = s < 0 ? -s : s,
        lb = s < 0 ? lobe : lobeB;
      let t = t0 + sh * (a * 0.7 + 0.3 * a * a);
      if (lb) {
        const g = 1 - t0;
        t -= lb * a * g * g * g * (i === 0 ? 0 : 1);
      }
      const tt = t < 0 ? t0 : t;
      let ww = (s < 0 ? PA(lb ? t0 : tt) : PB(lb ? t0 : tt)) * W * (1 + (s < 0 ? asp : -asp));
      if (rows < 4) ww *= 1.1;
      else if (rows < 8) ww *= 1.04;
      if (serr && a === 1) ww *= j & 1 ? 1 : 1 - serr;
      if (bite && s * biteS > 0) {
        const dd = (t0 - biteT) / 0.09;
        if (dd > -1 && dd < 1) ww *= 1 - bite * (1 - dd * dd);
      }
      const lat = s * ww;
      let hgt = ww * (k === 1 ? 0.7 : 1) * (fold * a + cup * a * a);
      if (wave) {
        const fq = wn;
        hgt +=
          wave *
          W *
          a *
          a *
          (0.3 + 0.7 * lon) *
          (sin(fq * t0 + ph + (s > 0 ? 1.7 : 0)) + (rows > 16 ? 0.3 * sin(fq * 2.3 * t0 + ph * 1.3 + s) : 0));
      }
      if (quilt) hgt += qa * 0.15 * W * sin(PI * a) * envl;
      if (k >= 2 && i === 0) hgt -= 0.04 * W;
      let dt = (t - t0) * L;
      const c = paint ? paint(t0, s, j, col, t) : col;
      vert(
        m,
        px + sx * lat + nx * hgt + tx * dt,
        py + sy * lat + ny * hgt + ty * dt,
        pz + sz * lat + nz * hgt + tz * dt,
        0,
        0,
        0,
        0.5 + 0.5 * s,
        clamp(t, 0.01, 0.99),
        c[0],
        c[1],
        c[2],
        ao,
        sw,
        w.phase,
        ff,
        w.stiff,
        e0,
        e1,
        e2,
        e3,
      );
    }
  }
  const eo = KK(sp) * 9;
  const ce = paint ? paint(1, 0, rows + 1, col, 1) : col;
  vert(
    m,
    sp[eo],
    sp[eo + 1],
    sp[eo + 2],
    0,
    0,
    0,
    0.5,
    1,
    ce[0],
    ce[1],
    ce[2],
    ao,
    clamp(sw1),
    w.phase,
    fl,
    w.stiff,
    e0,
    e1,
    e2,
    e3,
  );
  const I = m.idx;
  let t = m.ni;
  const r0 = b0 + 1,
    last = m.n - 1,
    rl = last - R1;
  for (let i = 0; i < R1 - 1; i++) t = tri(I, t, b0, r0 + i, r0 + i + 1);
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < R1 - 1; i++) {
      const a = r0 + j * R1 + i;
      if (i < k) {
        t = tri(I, t, a, a + R1, a + R1 + 1);
        t = tri(I, t, a, a + R1 + 1, a + 1);
      } else {
        t = tri(I, t, a, a + R1, a + 1);
        t = tri(I, t, a + 1, a + R1, a + R1 + 1);
      }
    }
  for (let i = 0; i < R1 - 1; i++) t = tri(I, t, rl + i, last, rl + i + 1);
  m.ni = t;
  normals(m, b0, i0, sp);
  if (quilt) {
    const d = m.d,
      amp = quilt * 5;
    for (let j = 1; j <= rows; j++) {
      const si = round((j / (rows + 1)) * KK(sp)) * 9,
        sg = (o.per ? sin((TAU * j) / o.per) : j & 1 ? 1 : -1) * amp * sin((PI * j) / (rows + 1));
      for (let i = -k + 1; i < k; i++) {
        const w_ = sg * sin((PI * abs(i)) / k),
          o = (b0 + 1 + (j - 1) * R1 + i + k) * 20 + 3;
        let x = d[o] + sp[si + 3] * w_,
          y = d[o + 1] + sp[si + 4] * w_,
          z = d[o + 2] + sp[si + 5] * w_;
        const l = sqrt(x * x + y * y + z * z);
        d[o] = x / l;
        d[o + 1] = y / l;
        d[o + 2] = z / l;
      }
    }
  }
  return b0;
}
function normals(m, b0, i0, sp) {
  const d = m.d,
    I = m.idx;
  for (let t = i0; t < m.ni; t += 3) {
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
    d[a + 3] += nx;
    d[a + 4] += ny;
    d[a + 5] += nz;
    d[b + 3] += nx;
    d[b + 4] += ny;
    d[b + 5] += nz;
    d[c + 3] += nx;
    d[c + 4] += ny;
    d[c + 5] += nz;
  }
  const fx = sp[4] * sp[8] - sp[5] * sp[7],
    fy = sp[5] * sp[6] - sp[3] * sp[8],
    fz = sp[3] * sp[7] - sp[4] * sp[6];
  for (let i = b0; i < m.n; i++) {
    const o = i * 20 + 3,
      l = sqrt(d[o] * d[o] + d[o + 1] * d[o + 1] + d[o + 2] * d[o + 2]);
    if (l < 1e-14) {
      d[o] = fx;
      d[o + 1] = fy;
      d[o + 2] = fz;
    } else {
      d[o] /= l;
      d[o + 1] /= l;
      d[o + 2] /= l;
    }
  }
}
export const along = (P, t) => {
  const f = clamp(t) * (P.length - 1),
    i = min(P.length - 2, f | 0),
    a = f - i,
    A = P[i],
    C = P[i + 1];
  return [A[0] + (C[0] - A[0]) * a, A[1] + (C[1] - A[1]) * a, A[2] + (C[2] - A[2]) * a];
};
export const tanAt = (P, t) => {
  const i = min(P.length - 2, floor(clamp(t) * (P.length - 1)));
  return NRM(sub(P[i + 1], P[i]));
};
export function thin(P, n) {
  n = max(1, n);
  if (P.length - 1 <= n) return P;
  const o = [];
  for (let i = 0; i <= n; i++) o.push(along(P, i / n));
  return o;
}
export function bez(a, b, c, d, n) {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      u = 1 - t,
      w0 = u * u * u,
      w1 = 3 * u * u * t,
      w2 = 3 * u * t * t,
      w3 = t * t * t;
    o.push([
      a[0] * w0 + b[0] * w1 + c[0] * w2 + d[0] * w3,
      a[1] * w0 + b[1] * w1 + c[1] * w2 + d[1] * w3,
      a[2] * w0 + b[2] * w1 + c[2] * w2 + d[2] * w3,
    ]);
  }
  return o;
}
export function grow(c, R, p, d, L, n, o = {}) {
  const P = [p],
    ds = L / n;
  let D = NRM(d),
    q = p,
    wv = [R.gauss() * 0.5, 0, R.gauss() * 0.5];
  const wob = (o.wob ?? 0.1) * c.shag,
    g = o.g ?? 0.5,
    k = o.k ?? 1,
    pad = o.pad ?? 0.02;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    wv = [wv[0] * 0.7 + R.gauss() * 0.6, wv[1] * 0.7 + R.gauss() * 0.3, wv[2] * 0.7 + R.gauss() * 0.6];
    let v = [
      D[0] + wv[0] * wob,
      D[1] + wv[1] * wob - (g / n) * (0.4 + 1.2 * t) * (0.25 + 0.75 * sqrt(max(0, 1 - D[1] * D[1]))),
      D[2] + wv[2] * wob,
    ];
    const S_ = o.seek;
    if (S_) v = madd(v, S_, k / n);
    if (o.grid && o.phot) {
      const G = o.grid,
        e = G.s * 1.5;
      const gx = G.merit(q[0] + e, q[1] + e * 0.5, q[2]) - G.merit(q[0] - e, q[1] + e * 0.5, q[2]),
        gz = G.merit(q[0], q[1] + e * 0.5, q[2] + e) - G.merit(q[0], q[1] + e * 0.5, q[2] - e);
      v[0] += ((clamp(gx, -1, 1) * o.phot) / n) * 2;
      v[2] += ((clamp(gz, -1, 1) * o.phot) / n) * 2;
    }
    if (o.push) v = add(v, o.push(q));
    D = NRM(v);
    let nq = madd(q, D, ds);
    if (!c.open) {
      const f = c.free(nq[0], nq[1], nq[2]) - pad;
      if (f < 0) {
        const G = c.grad(nq[0], nq[1], nq[2]),
          dn = dot(D, G);
        if (dn < 0.15) D = NRM(madd(D, G, 0.15 - dn));
        nq = madd(q, D, ds);
        if (c.free(nq[0], nq[1], nq[2]) < 0) {
          if (i > 2) break;
          nq = madd(q, NRM(add(G, [0, 1.5, 0])), ds * 0.5);
        }
      }
    }
    const fl = c.ground(nq[0], nq[2]),
      cl = 0.03;
    if (i > 2 && nq[1] < fl + cl) {
      nq[1] = fl + cl;
      D = NRM([D[0], max(D[1], 0.1), D[2]]);
    }
    P.push((q = nq));
  }
  return P;
}
export function health(c, R, a) {
  let dmg = 0,
    kind = 0;
  const pd = 0.02 + 0.2 * c.stress + 0.1 * c.wild * a * (0.4 + c.age);
  const u1 = R(),
    u2 = R(),
    u3 = R();
  if (u1 < pd) dmg = 0.25 + 0.25 * u3 + 0.2 * c.stress;
  const pdead = (0.003 + 0.08 * c.wild * c.wild * (0.5 + c.age) + 0.07 * c.stress * (1 - c.care * 0.8)) * a * 1.5;
  if (a > 0.4 && u2 < pdead * 0.6) kind = u3 < 0.55 ? 1 : 2;
  return { dmg, kind };
}
export const DEAD = [0.085, 0.055, 0.03],
  YELLOW = [0.13, 0.12, 0.028];
export const withHealth = (col, hs) => (hs.kind === 2 ? DEAD : hs.kind === 1 ? mixc(col, YELLOW, 0.6) : col);
const CACHE = new Map();
export function proto(key, make) {
  let p = CACHE.get(key);
  if (!p) {
    const m = new Mesh(512);
    const meta = make(writer(m, 0, 0.5)) || {};
    CACHE.set(key, (p = { key: 'underA-' + key, m, tris: m.tris, ...meta }));
  }
  return p;
}
export function putInst(c, P, xf) {
  c.B.inst(P.key, (mm) => mm.add(P.m), xf);
}
export function xform(p, fwd, up, s) {
  const z = NRM(fwd);
  let x = cross(up, z);
  x = len(x) < 1e-3 ? anyPerp(z) : NRM(x);
  const y = cross(z, x);
  const k = typeof s === 'number' ? [s, s, s] : s;
  return X.basis(scale(x, k[0]), scale(y, k[1]), scale(z, k[2]), p);
}
export class Organs {
  constructor() {
    this.a = [];
  }
  hit(x, y, z, n, rad) {
    let s = 0;
    const A = this.a;
    for (let i = 0; i < A.length; i++) {
      const o = A[i],
        dx = x - o[0],
        dy = y - o[1],
        dz = z - o[2],
        R = rad + o[6],
        d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > R * R) continue;
      const h = min(abs(dx * o[3] + dy * o[4] + dz * o[5]), abs(dx * n[0] + dy * n[1] + dz * n[2])),
        gap = 0.5 * R;
      if (h < gap) s += (1 - h / gap) * (1 - (sqrt(d2) / R) * 0.7);
    }
    return s;
  }
  add(p, n, rad) {
    this.a.push([p[0], p[1], p[2], n[0], n[1], n[2], rad]);
  }
}
export function spineOk(c, sp, W, pad = 0.01) {
  const K = KK(sp);
  for (let i = 0; i <= K; i += 2) {
    const o = i * 9,
      x = sp[o],
      y = sp[o + 1],
      z = sp[o + 2];
    if (y - W * 0.45 - 0.008 < c.gmax && y < c.ground(x, z) + (i ? W * 0.45 : 0) + 0.008) return false;
    if (!c.open && c.free(x, y, z) < pad + (i > 0 && i < K ? W * 0.5 : 0)) return false;
  }
  return true;
}
export { vert, reserve };
export const smoothN = (m, b0, i0) => normals(m, b0, i0, [0, 0, 0, 1, 0, 0, 0, 0, -1]);
const fanCost = (nr, na) => na + (nr - 1) * 2 * na;
function fanRes(budget) {
  const nr = budget < 50 ? 1 : budget < 110 ? 2 : budget < 200 ? 3 : budget < 340 ? 4 : budget < 520 ? 5 : 6;
  const na = max(10, min(56, round(budget / (2 * nr - 1))));
  return [nr, na];
}
export function fan(w, F, o) {
  const m = w.m,
    sp = o.sp,
    L = o.L,
    W = o.W;
  let [nr, na] = fanRes(o.budget);
  let RN = null;
  if (F.rings && o.paint) {
    RN = o.budget >= 200 ? F.rings : [0.38, 0.72, 1];
    nr = RN.length;
    na = max(14, min(44, floor(o.budget / (2 * nr - 1))));
  }
  if (F.nvein && o.paint && na >= F.nvein * 4) na = F.nvein * floor(na / F.nvein);
  if (F.lobes) {
    if (o.budget > 60 && nr > 2) nr = max(2, min(3, floor(o.budget / 90)));
    na = 14 * clamp(floor(o.budget / (2 * nr - 1) / 14), 1, 3);
  }
  const nseg = na;
  reserve(m, 1 + nr * (na + 1), fanCost(nr, na) * 3);
  const b0 = m.n,
    i0 = m.ni;
  const e0 = o.mode + clamp(o.dmg || 0, 0, 0.98) * 0.99,
    e1 = clamp(o.age ?? 0.4),
    e2 = o.rnd,
    e3 = clamp(o.tr ?? 0.6, 0.3, 0.9),
    ao = o.ao,
    sw0 = clamp(o.sw0),
    sw1 = clamp(o.sw1),
    fl = (o.fl ?? 0.5) * 0.5;
  const sg = o.flip ? -1 : 1,
    gap = F.gap ?? 0.25,
    back = F.back ?? 0.35,
    obl = F.obl ?? 0.3,
    dome = o.dome ?? F.dome ?? 0.15,
    ruf = o.ruf ?? F.ruf ?? 0.05,
    rn = min(F.rn || 6, na / 5),
    col = o.col,
    paint = o.paint,
    ph = o.rnd * 30,
    lobes = F.lobes || 0;
  const put = (f, lat, hgt, u, v, c, rr) => {
    let q;
    let dt = 0;
    if (f >= 0) {
      const t = f / L;
      if (t > 1) {
        q = samp(sp, 1);
        dt = f - L;
      } else q = samp(sp, t);
    } else {
      q = samp(sp, 0);
      dt = f;
      hgt -= ((dome * f * f) / L) * 2.5;
    }
    const tx = q[3],
      ty = q[4],
      tz = q[5],
      sx = q[6],
      sy = q[7],
      sz = q[8],
      nx = ty * sz - tz * sy,
      ny = tz * sx - tx * sz,
      nz = tx * sy - ty * sx;
    vert(
      m,
      q[0] + tx * dt + sx * lat + nx * hgt,
      q[1] + ty * dt + sy * lat + ny * hgt,
      q[2] + tz * dt + sz * lat + nz * hgt,
      0,
      0,
      0,
      u,
      v,
      c[0],
      c[1],
      c[2],
      ao,
      sw0 + (sw1 - sw0) * rr,
      w.phase,
      fl * rr,
      w.stiff,
      e0,
      e1,
      e2,
      e3,
    );
  };
  const umx = W * (1 + obl * 0.5);
  put(0, 0, 0, 0.5, 0.3, paint ? paint(0, 0, 0, col) : col, 0);
  const span = TAU - gap;
  const RA = new Float32Array(na + 1),
    CA = new Float32Array(na + 1),
    SA = new Float32Array(na + 1);
  const s0 = -(PI - gap / 2),
    tipO = (F.notch ?? 0.5) * sg;
  const aT = tipO,
    uT = (aT - s0) / span,
    iT = clamp(round(uT * na), 2, na - 2);
  for (let i = 0; i <= na; i++) {
    const ang = i <= iT ? mix(s0, aT, i / iT) : mix(aT, -s0, (i - iT) / (na - iT));
    const a = ang - aT,
      cf = cos(a),
      sf = sin(a);
    const side = clamp(sf * sg * 1.5, -1, 1),
      big = 0.5 + 0.5 * side;
    const backR = L * back * mix(0.65, 1.35, big),
      fwdR = L,
      wd = W * mix(1 - obl, 1 + obl * 0.45, big);
    let R_ = 1 / sqrt((cf / (cf > 0 ? fwdR : backR)) ** 2 + (sf / wd) ** 2);
    R_ *= 1 - (F.point ?? 0.14) * sin(min(PI, abs(a) * 2.2)) * (cf > 0 ? 1 : 0);
    const e = min(i, na - i) / na;
    R_ *= mix(F.notchR ?? 0.7, 1, ss(0, 0.08, e));
    if (lobes) {
      const per_ = na / 14,
        hh = i <= iT ? iT - i : i - iT,
        ph_ = (((hh / per_) % 2) + 2) % 2;
      R_ *= 1 - (F.lobeD || 0.2) * (1 - abs(ph_ - 1));
    }
    if (F.teeth && na >= 30) R_ *= i & 1 ? 1 - F.teeth : 1;
    if (o.bite) {
      const dd = (i / na - o.biteT) / 0.05;
      if (dd > -1 && dd < 1) R_ *= 1 - o.bite * (1 - dd * dd);
    }
    if (nr === 1) R_ *= 1.06;
    RA[i] = R_;
    CA[i] = cf;
    SA[i] = sf;
  }
  for (let j = 1; j <= nr; j++) {
    const rr = RN ? RN[j - 1] : nr === 1 ? 1 : j / nr;
    for (let i = 0; i <= nseg; i++) {
      const u = i / na,
        R_ = RA[i] * rr,
        f = R_ * CA[i],
        lat = R_ * SA[i];
      let hgt = dome * W * (0.25 * sin(PI * rr) - 0.6 * rr * rr);
      if (na >= 16)
        hgt += ruf * W * rr * rr * rr * (1.3 * cos(u * rn * TAU + ph) + 0.5 * cos(u * rn * 2 * TAU * 0.9 + ph * 2));
      const c = paint ? paint(rr, u, i, col, j, nr, na) : col;
      put(f, lat, hgt, clamp(0.5 + (0.5 * lat) / umx), clamp(0.3 + (0.7 * f) / L, 0.02, 1), c, rr);
    }
  }
  const I = m.idx;
  let t = m.ni;
  const R1 = na + 1;
  for (let i = 0; i < na; i++) t = tri(I, t, b0, b0 + 1 + i, b0 + 2 + i);
  for (let j = 0; j < nr - 1; j++)
    for (let i = 0; i < na; i++) {
      const a = b0 + 1 + j * R1 + i;
      t = tri(I, t, a, a + R1, a + R1 + 1);
      t = tri(I, t, a, a + R1 + 1, a + 1);
    }
  m.ni = t;
  normals(m, b0, i0, sp);
  if (F.quilt && na >= 16) {
    const d = m.d;
    for (let j = 1; j < nr; j++)
      for (let i = 1; i < na; i++) {
        const v = (b0 + 1 + j * R1 + i) * 20,
          n1 = v + 20,
          p1 = v - 20;
        let ex = d[n1] - d[p1],
          ey = d[n1 + 1] - d[p1 + 1],
          ez = d[n1 + 2] - d[p1 + 2];
        const el = (sqrt(ex * ex + ey * ey + ez * ez) || 1) / (F.quilt * (i & 1 ? 4 : -4));
        let x = d[v + 3] + ex / el,
          y = d[v + 4] + ey / el,
          z = d[v + 5] + ez / el;
        const l = sqrt(x * x + y * y + z * z);
        d[v + 3] = x / l;
        d[v + 4] = y / l;
        d[v + 5] = z / l;
      }
  }
  return b0;
}
function placeRows(f, rows, wide, asp = 0.35) {
  const N = 200,
    acc = [0];
  for (let i = 1; i <= N; i++) {
    const a = (i - 1) / N,
      b = i / N,
      dw = (f(b) - f(a)) * asp;
    acc.push(acc[i - 1] + hypot(1 / N, dw * 1.6));
  }
  const out = [];
  let i = 1;
  for (let j = 1; j <= rows; j++) {
    const s = (j - (wide ? 0.25 : 0.15)) / (rows + (wide ? 0.5 : 0.7)),
      g = s * acc[N];
    while (i < N && acc[i] < g) i++;
    out.push(i / N);
  }
  return out;
}
function leafShape(f, rows, mid, wide, stalk) {
  const comp = 1 + 1.2 / (rows * rows),
    U = placeRows(f, rows, wide, wide ? 0.4 : 0.25);
  const base = stalk ? 1 : 0,
    v = [],
    t = [];
  const P = (u, s, e, uv) => {
    v.push(u, s, e, uv);
    return v.length / 4 - 1;
  };
  if (stalk) {
    P(-1, -0.03, 0, -0.02);
    P(0, 0, 0, 0);
    P(0.15, 0.03, 0, 0.02);
    t.push(0, 1, 2);
  } else P(-1, 0, 0, 0);
  if (!mid) {
    let prev = base;
    const L = [],
      Rr = [];
    for (let j = 0; j < rows; j++) {
      const u = U[j],
        w = f(u) * comp,
        a = P(u, -w, -1, -w),
        b = P(u, w, 1, w);
      L.push(a);
      Rr.push(b);
      if (!j) t.push(base, a, b);
      else if (j & 1) t.push(prev, a, b, prev, b, prev + 1);
      else t.push(prev, a, prev + 1, prev + 1, a, b);
      prev = a;
    }
    const e = P(1, 0, 0, 0);
    t.push(prev, e, prev + 1);
    return { v: Float32Array.from(v), t: Uint16Array.from(t), n: t.length / 3, nv: e + 1, mid: 0 };
  }
  const C_ = [base],
    CU = [0],
    MG = [[base], [base]];
  const SP = [];
  for (let k = 1; k <= mid; k++) SP.push(U[clamp(round(((k - 0.5) / mid) * rows - 0.5), 0, rows - 1)]);
  let ci = 0;
  for (let j = 0; j < rows; j++) {
    const u = U[j],
      w = f(u) * comp,
      mg = mix(w, 1, 0.8);
    MG[0].push(P(u, -w, -1, -mg));
    while (ci < mid && SP[ci] <= u) {
      C_.push(P(SP[ci], 0, 0, 0));
      CU.push(SP[ci]);
      ci++;
    }
    MG[1].push(P(u, w, 1, mg));
  }
  const e = P(1, 0, 0, 0),
    MU = [0, ...U];
  C_.push(e);
  for (let sd = 0; sd < 2; sd++) {
    const M = MG[sd],
      T = (a, b, c) => (sd ? t.push(a, b, c) : t.push(a, c, b));
    let i = 1,
      j = 1;
    T(C_[0], C_[1], M[1]);
    for (;;) {
      const moreC = i < C_.length - 2,
        moreM = j < rows;
      if (!moreC && !moreM) break;
      if (moreC && (!moreM || CU[i + 1] <= MU[j + 1])) {
        T(C_[i], C_[i + 1], M[j]);
        i++;
      } else {
        T(C_[i], M[j + 1], M[j]);
        j++;
      }
    }
    T(C_[i], e, M[j]);
  }
  return { v: Float32Array.from(v), t: Uint16Array.from(t), n: t.length / 3, nv: e + 1, mid };
}
export const shapeSet = (f, wide = 1, k = 0) => ({
  f,
  k,
  lv: [
    [3, 0],
    [4, 0],
    [5, 0],
    [6, 0],
    [5, 2],
    [7, 2],
    [8, 3],
    [10, 4],
    [14, 6],
  ].map(([r, m]) => leafShape(f, r, m, wide, k)),
});
export const softProf = (a, b) => {
  const f = prof(a, b);
  return (t) => Math.pow(f(t), 0.72);
};
export function pickShape(set, b) {
  const L = set.lv;
  let i = 0;
  while (i < L.length - 1 && L[i + 1].n <= b) i++;
  return L[i];
}
export function leaf(w, T, p, d, up, L, W, col, rnd, sw, o) {
  const m = w.m;
  let tx = d[0],
    ty = d[1],
    tz = d[2],
    l = 1 / (sqrt(tx * tx + ty * ty + tz * tz) || 1);
  tx *= l;
  ty *= l;
  tz *= l;
  let sx = up[1] * tz - up[2] * ty,
    sy = up[2] * tx - up[0] * tz,
    sz = up[0] * ty - up[1] * tx;
  l = sqrt(sx * sx + sy * sy + sz * sz);
  if (l < 1e-3) {
    const q = anyPerp([tx, ty, tz]);
    sx = q[0];
    sy = q[1];
    sz = q[2];
  } else {
    sx /= l;
    sy /= l;
    sz /= l;
  }
  let nx = ty * sz - tz * sy,
    ny = tz * sx - tx * sz,
    nz = tx * sy - ty * sx;
  const ro = o.roll || 0;
  if (ro) {
    const c = cos(ro),
      s = sin(ro),
      ax = sx * c + nx * s,
      ay = sy * c + ny * s,
      az = sz * c + nz * s;
    nx = nx * c - sx * s;
    ny = ny * c - sy * s;
    nz = nz * c - sz * s;
    sx = ax;
    sy = ay;
    sz = az;
  }
  reserve(m, T.nv, T.n * 3);
  const b0 = m.n,
    V = T.v,
    D = m.d,
    mid = T.mid;
  const e0 = (o.mode ?? 1) + clamp(o.dmg || 0, 0, 0.98) * 0.99,
    e1 = clamp(o.age ?? 0.4),
    e3 = o.tr ?? 0.7,
    ao = o.ao ?? 0.95;
  sw = clamp(sw);
  const dsw = min(1 - sw, o.dsw ?? 0.04),
    fl = (o.fl ?? 0.5) * 0.5,
    k = abs(o.bend ?? 0.6) < 0.01 ? 0.01 : (o.bend ?? 0.6),
    ik = 1 / k;
  const fold = o.fold ?? -0.25,
    B0 = L * (o.st || 0),
    tw = o.twist || 0,
    ph = w.phase,
    sf = w.stiff,
    c1 = o.col1 || col,
    cm = o.midc;
  let lu = -9,
    cx = 0,
    cy = 0,
    cz = 0,
    ax = 0,
    ay = 0,
    az = 0,
    mx = 0,
    my = 0,
    mz = 0;
  for (let i = 0, q = b0 * 20; i < V.length; i += 4, q += 20) {
    const u = V[i],
      s = V[i + 1],
      e = V[i + 2],
      uu = u < 0 ? 0 : u;
    if (u !== lu) {
      lu = u;
      const a = k * uu,
        ck = cos(a),
        sk = sin(a),
        A = u < 0 ? 0 : B0 + sk * ik * L,
        H = -(1 - ck) * ik * L,
        ct = tw ? cos(tw * uu) : 1,
        st = tw ? sin(tw * uu) : 0;
      cx = p[0] + tx * A + nx * H;
      cy = p[1] + ty * A + ny * H;
      cz = p[2] + tz * A + nz * H;
      const bx = nx * ck + tx * sk,
        by = ny * ck + ty * sk,
        bz = nz * ck + tz * sk;
      ax = sx * ct + bx * st;
      ay = sy * ct + by * st;
      az = sz * ct + bz * st;
      mx = bx * ct - sx * st;
      my = by * ct - sy * st;
      mz = bz * ct - sz * st;
    }
    const lat = s * W,
      inner = mid && s === 0 && u > 0 && u < 1,
      hh = inner ? -fold * W * 0.5 * (0.4 + 2.4 * u * (1 - u)) : 0;
    const g = (mid ? V[i + 3] : s) * fold * 1.3,
      n_ = 1 / sqrt(1 + g * g);
    D[q] = cx + ax * lat + mx * hh;
    D[q + 1] = cy + ay * lat + my * hh;
    D[q + 2] = cz + az * lat + mz * hh;
    D[q + 3] = (mx - ax * g) * n_;
    D[q + 4] = (my - ay * g) * n_;
    D[q + 5] = (mz - az * g) * n_;
    D[q + 6] = 0.5 + 0.5 * (mid ? V[i + 3] : s * 0.9);
    D[q + 7] = uu;
    if (cm && inner) {
      D[q + 8] = cm[0];
      D[q + 9] = cm[1];
      D[q + 10] = cm[2];
    } else {
      D[q + 8] = col[0] + (c1[0] - col[0]) * uu;
      D[q + 9] = col[1] + (c1[1] - col[1]) * uu;
      D[q + 10] = col[2] + (c1[2] - col[2]) * uu;
    }
    D[q + 11] = ao;
    D[q + 12] = sw + dsw * uu;
    D[q + 13] = ph;
    D[q + 14] = fl * uu;
    D[q + 15] = sf;
    D[q + 16] = e0;
    D[q + 17] = e1;
    D[q + 18] = rnd;
    D[q + 19] = e3;
  }
  m.n += T.nv;
  const I = m.idx,
    TT = T.t;
  let t = m.ni;
  for (let i = 0; i < TT.length; i++) I[t++] = b0 + TT[i];
  m.ni = t;
}
