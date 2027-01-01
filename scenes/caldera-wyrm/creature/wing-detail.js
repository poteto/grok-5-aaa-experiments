import { WING2D as D } from './rig.js';
import { panels } from './hide-veins.js';
import { veinTree, veinStroke } from '../fine/veins.js';

export const WD_CHEAP = false;
export const WD_BASE = 6;

const W = 1024,
  H = 640,
  N = W * H;
const HS = WD_CHEAP ? 1 : 2,
  HW = W * HS,
  HH = H * HS;
const BX = D.box,
  SX = W / BX[2],
  SY = H / BX[3];
const lerp = (a, b, t) => a + (b - a) * t,
  cl = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const b8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const rng = (s) => {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const tx = (x) => (x - BX[0]) * SX,
  ty = (y) => (y - BX[1]) * SY;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const L2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function lattice(seed) {
  const R = rng(seed),
    L = new Float32Array(256 * 256);
  for (let i = 0; i < L.length; i++) L[i] = R() * 2 - 1;
  return L;
}
const LAT = lattice(7717);
function vn(x, y, o = 0) {
  const fx = Math.floor(x),
    fy = Math.floor(y);
  let u = x - fx,
    v = y - fy;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const i = (fx + o * 37) & 255,
    j = (fy + o * 91) & 255,
    i1 = (i + 1) & 255,
    j0 = j << 8,
    j1 = ((j + 1) & 255) << 8;
  const a = LAT[j0 | i],
    b = LAT[j0 | i1],
    c = LAT[j1 | i],
    d = LAT[j1 | i1];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y, o, n = 4) => {
  let s = 0,
    a = 0.5,
    f = 1;
  for (let k = 0; k < n; k++) {
    s += a * vn(x * f + k * 17.3, y * f + k * 5.1, o + k);
    f *= 2.03;
    a *= 0.5;
  }
  return s;
};

function pvn(x, y, px, py, o) {
  const fx = Math.floor(x),
    fy = Math.floor(y);
  let u = x - fx,
    v = y - fy;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const i = ((fx % px) + px) % px,
    j = ((fy % py) + py) % py,
    i1 = (i + 1) % px,
    j1 = (j + 1) % py;
  const g = (a, b) => LAT[(((b + o * 91) & 255) << 8) | ((a + o * 37) & 255)];
  const a = g(i, j),
    b = g(i1, j),
    c = g(i, j1),
    d = g(i1, j1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

class Cv {
  constructor(w, h, wrap = false) {
    this.w = w;
    this.h = h;
    this.wrap = wrap;
  }
  f() {
    return new Float32Array(this.w * this.h);
  }
  seg(F, ax, ay, bx, by, r0, r1, a0, a1, prof = 0, mode = 0) {
    const w = this.w,
      h = this.h,
      dx = bx - ax,
      dy = by - ay,
      il = 1 / (dx * dx + dy * dy || 1e-6);
    const rm = Math.max(r0, r1) + 1;
    let x0 = Math.floor(Math.min(ax, bx) - rm),
      x1 = Math.ceil(Math.max(ax, bx) + rm),
      y0 = Math.floor(Math.min(ay, by) - rm),
      y1 = Math.ceil(Math.max(ay, by) + rm);
    if (!this.wrap) {
      if (x0 < 0) x0 = 0;
      if (y0 < 0) y0 = 0;
      if (x1 > w - 1) x1 = w - 1;
      if (y1 > h - 1) y1 = h - 1;
    }
    for (let y = y0; y <= y1; y++) {
      const row = (this.wrap ? ((y % h) + h) % h : y) * w,
        py = y + 0.5 - ay;
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - ax;
        let t = (px * dx + py * dy) * il;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - dx * t,
          ey = py - dy * t,
          d2 = ex * ex + ey * ey;
        let r = r0 + (r1 - r0) * t,
          a = a0 + (a1 - a0) * t;
        if (r < 0.7 && prof !== 4) {
          a *= r / 0.7;
          r = 0.7;
        }
        let v;
        if (prof === 4) {
          if (d2 > (r + 0.7) * (r + 0.7)) continue;
          v = r + 0.5 - Math.sqrt(d2);
          if (v <= 0) continue;
          if (v > 1) v = 1;
        } else if (prof === 0) {
          if (d2 > (r + 0.8) * (r + 0.8)) continue;
          v = (r + 0.6 - Math.sqrt(d2)) / (0.7 + 0.5 * r);
          if (v <= 0) continue;
          if (v > 1) v = 1;
          v = v * v * (3 - 2 * v);
        } else {
          const q = d2 / (r * r);
          if (q >= 1) continue;
          if (prof === 1) v = (1 - q) * (1 - q);
          else if (prof === 2) v = Math.sqrt(1 - q) * (1 - q * 0.5);
          else {
            v = 1 - Math.sqrt(q);
            v *= v;
          }
        }
        v *= a;
        const o = row + (this.wrap ? ((x % w) + w) % w : x);
        if (mode === 0) {
          if (v > F[o]) F[o] = v;
        } else if (mode === 1) F[o] += v;
        else if (Math.abs(v) > Math.abs(F[o])) F[o] = v;
      }
    }
  }
  line(F, pts, prof = 0, mode = 0, kr = 1, ka = 1) {
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1],
        q = pts[i];
      this.seg(F, p[0], p[1], q[0], q[1], p[2] * kr, q[2] * kr, p[3] * ka, q[3] * ka, prof, mode);
    }
  }
  blob(F, cx, cy, rx, ry, ang, a, rough = 0, seed = 0, hard = 0.5, mode = 0) {
    const w = this.w,
      h = this.h,
      rm = Math.max(rx, ry) * (1 + rough) + 1,
      c = Math.cos(ang),
      s = Math.sin(ang);
    let x0 = Math.floor(cx - rm),
      x1 = Math.ceil(cx + rm),
      y0 = Math.floor(cy - rm),
      y1 = Math.ceil(cy + rm);
    if (!this.wrap) {
      x0 = Math.max(0, x0);
      y0 = Math.max(0, y0);
      x1 = Math.min(w - 1, x1);
      y1 = Math.min(h - 1, y1);
    }
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - cx,
          py = y + 0.5 - cy,
          u = (px * c + py * s) / rx,
          v = (-px * s + py * c) / ry;
        let d = Math.sqrt(u * u + v * v);
        if (d > 1 + rough) continue;
        if (rough) d += rough * vn(x * 0.35 + seed, y * 0.35 - seed, 3) + rough * 0.5 * vn(x * 0.9, y * 0.9 + seed, 4);
        let k = cl((1 - d) / Math.max(0.05, 1 - hard));
        k = k * k * (3 - 2 * k) * a;
        if (k === 0) continue;
        const o = this.wrap ? (((y % h) + h) % h) * w + (((x % w) + w) % w) : y * w + x;
        if (mode === 0) {
          if (k > F[o]) F[o] = k;
        } else if (mode === 1) F[o] += k;
        else if (Math.abs(k) > Math.abs(F[o])) F[o] = k;
      }
  }
  blur(F, r, it = 2) {
    const w = this.w,
      h = this.h,
      T = new Float32Array(w * h),
      n = 1 / (2 * r + 1);
    for (let k = 0; k < it; k++) {
      for (let y = 0; y < h; y++) {
        const o = y * w;
        let s = 0;
        for (let i = -r; i <= r; i++) s += F[o + Math.min(w - 1, Math.max(0, i))];
        for (let x = 0; x < w; x++) {
          T[o + x] = s * n;
          s += F[o + Math.min(w - 1, x + r + 1)] - F[o + Math.max(0, x - r)];
        }
      }
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let i = -r; i <= r; i++) s += T[Math.min(h - 1, Math.max(0, i)) * w + x];
        for (let y = 0; y < h; y++) {
          F[y * w + x] = s * n;
          s += T[Math.min(h - 1, y + r + 1) * w + x] - T[Math.max(0, y - r) * w + x];
        }
      }
    }
    return F;
  }
  normals(F, L, kx, ky = kx) {
    const w = this.w,
      h = this.h;
    for (let y = 0; y < h; y++) {
      const ya = (this.wrap ? (y + h - 1) % h : Math.max(0, y - 1)) * w,
        yb = (this.wrap ? (y + 1) % h : Math.min(h - 1, y + 1)) * w,
        o = y * w;
      for (let x = 0; x < w; x++) {
        const xa = this.wrap ? (x + w - 1) % w : Math.max(0, x - 1),
          xb = this.wrap ? (x + 1) % w : Math.min(w - 1, x + 1);
        const gx = (F[o + xa] - F[o + xb]) * kx,
          gy = (F[ya + x] - F[yb + x]) * ky,
          m = 127 / Math.sqrt(1 + gx * gx + gy * gy),
          q = (o + x) * 4;
        L[q] = (128.5 + gx * m) | 0;
        L[q + 1] = (128.5 + gy * m) | 0;
      }
    }
  }
}

function coarse(w, h, k, fns) {
  const cw = Math.ceil(w / k) + 1,
    ch = Math.ceil(h / k) + 1,
    G = fns.map(() => new Float32Array(cw * ch)),
    tmp = new Float32Array(fns.length);
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      fns[0](i * k, j * k, tmp);
      for (let c = 0; c < fns.length; c++) G[c][j * cw + i] = tmp[c];
    }
  return G.map((g) => {
    const o = new Float32Array(w * h),
      row = new Float32Array(cw);
    for (let y = 0; y < h; y++) {
      const fy = y / k,
        j = fy | 0,
        t = fy - j,
        a = j * cw;
      for (let i = 0; i < cw; i++) row[i] = g[a + i] + (g[a + cw + i] - g[a + i]) * t;
      for (let i = 0, x = 0; x < w; i++) {
        const v0 = row[i],
          d = (row[i + 1] - v0) / k;
        for (let s = 0; s < k && x < w; s++, x++) o[y * w + x] = v0 + d * s;
      }
    }
    return o;
  });
}

let GRAIN = null;
function grain() {
  if (GRAIN) return GRAIN;
  const a = new Float32Array(65536),
    b = new Float32Array(65536);
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      a[y * 256 + x] = pvn(x / 8, y / 8, 32, 32, 50);
      b[y * 256 + x] = pvn(x / 4, y / 4, 64, 64, 51);
    }
  return (GRAIN = [a, b]);
}

let LAY = null;
function layout() {
  if (LAY) return LAY;
  const P = panels();
  for (const p of P) {
    const G = 64,
      g = new Float32Array((G + 1) * (G + 1) * 2);
    for (let j = 0; j <= G; j++)
      for (let i = 0; i <= G; i++) {
        const q = p.at(i / G, j / G);
        g[(j * (G + 1) + i) * 2] = q[0];
        g[(j * (G + 1) + i) * 2 + 1] = q[1];
      }
    p.q = (u, v) => {
      const x = cl(u) * G,
        y = cl(v) * G,
        i = Math.min(G - 1, x | 0),
        j = Math.min(G - 1, y | 0),
        fx = x - i,
        fy = y - j,
        o = (j * (G + 1) + i) * 2,
        r = (G + 1) * 2;
      return [
        (g[o] * (1 - fx) + g[o + 2] * fx) * (1 - fy) + (g[o + r] * (1 - fx) + g[o + r + 2] * fx) * fy,
        (g[o + 1] * (1 - fx) + g[o + 3] * fx) * (1 - fy) + (g[o + r + 1] * (1 - fx) + g[o + r + 3] * fx) * fy,
      ];
    };
    p.wid = (v) => dist(p.q(0, v), p.q(1, v));
    p.len = (u) => dist(p.q(u, 0), p.q(u, 1));
    p.edge = 0;
    for (let i = 0; i < 32; i++) p.edge += dist(p.q(i / 32, 1), p.q((i + 1) / 32, 1));
  }
  {
    const A = [D.neckAttach, L2(D.S, D.E, 0.5), D.E, D.W],
      c = [0];
    for (let i = 1; i < 4; i++) c.push(c[i - 1] + dist(A[i], A[i - 1]));
    const rail = (x) => {
      const d = cl(x) * c[3];
      let i = 0;
      while (i < 2 && c[i + 1] < d) i++;
      return L2(A[i], A[i + 1], (d - c[i]) / (c[i + 1] - c[i]));
    };
    const e = [D.W[0] - A[0][0], D.W[1] - A[0][1]],
      l = Math.hypot(...e),
      q = [D.propatagium[0] - A[0][0], D.propatagium[1] - A[0][1]];
    const at = (q[0] * e[0] + q[1] * e[1]) / (l * l),
      dep = Math.abs(q[0] * e[1] - q[1] * e[0]) / l;
    let n = [-e[1] / l, e[0] / l];
    const m = L2(A[0], D.W, 0.5);
    if ((D.propatagium[0] - m[0]) * n[0] + (D.propatagium[1] - m[1]) * n[1] < 0) n = [-n[0], -n[1]];
    const f = (u, v) => {
      const o = dep * (v < at ? v / at : (1 - v) / (1 - at)),
        b = L2(A[0], D.W, v);
      return L2(rail(v), [b[0] + n[0] * o, b[1] + n[1] * o], u);
    };
    P.push({ kind: 2, q: f, wid: (v) => dist(f(0, v), f(1, v)), len: () => l });
  }
  const U = new Float32Array(N),
    V = new Float32Array(N),
    K = new Int8Array(N).fill(-1),
    S = new Float32Array(N),
    E = new Float32Array(N);
  P.forEach((p, id) => {
    const nu = 44,
      nv = 52,
      G = [];
    for (let j = 0; j <= nv; j++) {
      const v = j / nv,
        wd = p.wid(v);
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          q = p.q(u, v),
          ln = p.len(u);
        let s = Math.min(u, 1 - u) * wd,
          e = (1 - v) * ln;
        if (p.kind === 1) s = Math.min(s, v * ln);
        if (p.kind === 2) {
          s = u * wd;
          e = (1 - u) * wd;
        }
        G.push([tx(q[0]), ty(q[1]), u, v, s, e]);
      }
    }
    const tri = (A, B, C) => {
      const det = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
      if (Math.abs(det) < 1e-9) return;
      const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))),
        x1 = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0]))),
        y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))),
        y1 = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
      const ia = 1 / det;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const qx = x + 0.5 - A[0],
            qy = y + 0.5 - A[1],
            b = (qx * (C[1] - A[1]) - (C[0] - A[0]) * qy) * ia,
            c = ((B[0] - A[0]) * qy - qx * (B[1] - A[1])) * ia,
            a = 1 - b - c;
          if (a < -0.02 || b < -0.02 || c < -0.02) continue;
          const o = y * W + x;
          if (K[o] >= 0 && id === 4) continue;
          U[o] = a * A[2] + b * B[2] + c * C[2];
          V[o] = a * A[3] + b * B[3] + c * C[3];
          S[o] = a * A[4] + b * B[4] + c * C[4];
          E[o] = a * A[5] + b * B[5] + c * C[5];
          K[o] = id;
        }
    };
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        tri(G[a], G[a + 1], G[a + nu + 1]);
        tri(G[a + 1], G[a + nu + 2], G[a + nu + 1]);
      }
  });
  for (let it = 0; it < 6; it++) {
    const add = [];
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const o = y * W + x;
        if (K[o] >= 0) continue;
        const n = K[o - 1] >= 0 ? o - 1 : K[o + 1] >= 0 ? o + 1 : K[o - W] >= 0 ? o - W : K[o + W] >= 0 ? o + W : -1;
        if (n >= 0) add.push(o, n);
      }
    for (let i = 0; i < add.length; i += 2) {
      const o = add[i],
        n = add[i + 1];
      K[o] = K[n];
      U[o] = U[n];
      V[o] = V[n];
      S[o] = S[n];
      E[o] = E[n];
    }
  }
  const knuck = D.F.map((f) => {
    const c = [D.W, ...f],
      l = [0];
    for (let i = 1; i < 4; i++) l.push(l[i - 1] + dist(c[i], c[i - 1]));
    return [l[1] / l[3], l[2] / l[3]];
  });
  const elbow = dist(D.S, D.E) / (dist(D.S, D.E) + dist(D.E, D.W));
  return (LAY = { P, U, V, K, S, E, knuck, elbow });
}
const at2 = (x, y) => {
  const i = tx(x) | 0,
    j = ty(y) | 0;
  return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i;
};

function nickList() {
  const out = [];
  for (let side = 0; side < 2; side++) {
    const R = rng(4401 + side * 313),
      Ly = layout();
    const plan = side
      ? [
          [0, 0.62, 0.12],
          [1, 0.38, 0.2],
          [1, 0.45, 0.09],
          [2, 0.7, 0.14],
          [3, 0.55, 0.22],
        ]
      : [
          [1, 0.66, 0.15],
          [2, 0.35, 0.21],
          [2, 0.42, 0.1],
          [3, 0.3, 0.17],
          [3, 0.68, 0.12],
        ];
    for (const [pid, u0, dep] of plan) {
      const u = u0 + (R() - 0.5) * 0.06,
        hw = (dep * (0.5 + 0.5 * R())) / Ly.P[pid].edge;
      out.push([side, pid, u, hw, dep]);
    }
  }
  return out;
}
export function nickWGSL() {
  const L = nickList();
  return `fn c_wdGap(side: f32, pid: f32, u: f32) -> bool {
  var k = array<vec4f, ${L.length}>(${L.map((n) => `vec4f(${n[0] * 8 + n[1]}.0, ${n[2].toFixed(4)}, ${(n[3] * 0.9).toFixed(4)}, 0.0)`).join(', ')});
  let id = floor(side + 0.5) * 8.0 + floor(pid + 0.5);
  for (var i = 0; i < ${L.length}; i++) { if (k[i].x == id && abs(u - k[i].y) < k[i].z) { return true; } }
  return false;
}`;
}

const angTo = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function flowAt(Ly, o, du, dv) {
  const p = Ly.P[Ly.K[o]],
    u = Math.min(0.96, Math.max(0.04, Ly.U[o])),
    v = Math.min(0.96, Math.max(0.04, Ly.V[o])),
    e = 0.03;
  const a = p.q(u - du * e, v - dv * e),
    b = p.q(u + du * e, v + dv * e);
  return angTo(a, b);
}

function vesselField(out) {
  const G = 0.07,
    gw = Math.ceil(BX[2] / G) + 1,
    gh = Math.ceil(BX[3] / G) + 1,
    O = new Int32Array(gw * gh),
    Q = [];
  let nid = 0;
  const cell = (x, y) => {
    const i = ((x - BX[0]) / G) | 0,
      j = ((y - BX[1]) / G) | 0;
    return i < 1 || j < 1 || i >= gw - 1 || j >= gh - 1 ? -1 : j * gw + i;
  };
  const hit = (x, y, par, near, r) => {
    const c = cell(x, y);
    if (c < 0) return true;
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        const k = O[c + j * gw + i];
        if (k && !(near && k === par)) return true;
      }
    return false;
  };
  const mark = (xy, id) => {
    for (let i = 1; i < xy.length; i++) {
      const a = xy[i - 1],
        b = xy[i],
        n = Math.ceil(dist(a, b) / (G * 0.7)) + 1;
      for (let k = 0; k <= n; k++) {
        const c = cell(lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n));
        if (c >= 0) O[c] = id;
      }
    }
  };
  return {
    out,
    Q,
    hit,
    mark,
    id: () => ++nid,
    run() {
      for (let i = 0; i < Q.length; i++) Q[i]();
      Q.length = 0;
    },
  };
}
function vesselTree(F, R, id, path, rad, o = {}) {
  const Ly = layout(),
    p = Ly.P[id],
    rr = (a, b) => a + (b - a) * R(),
    D0 = o.depth ?? 3;
  const taper = (t) => 1 - 0.75 * Math.pow(t, 1.3);
  const grow = (xy, r0, depth, gap, blen, spread, a0) => {
    const n = xy.length - 1,
      cum = [0];
    for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + dist(xy[i], xy[i - 1]));
    const L = cum[n];
    if (L < 0.15) return;
    const me = F.id();
    F.mark(xy, me);
    const kids = [];
    if (depth > 0 && L > 0.3) {
      let s = gap * rr(0.4, 1.1) + (depth === D0 ? o.skip || 0 : 0),
        sg = R() < 0.5 ? 1 : -1;
      while (s < L * 0.9) {
        const side = o.side && depth === D0 && R() < 0.85 ? o.side : sg;
        kids.push([s, side, rr(0.55, 0.72)]);
        if (R() < 0.85) sg = -sg;
        s += gap * rr(0.7, 1.4);
      }
    }
    const pts = [];
    let k = 0,
      cut = 1;
    for (let i = 0; i <= n; i++) {
      const t = cum[i] / L;
      while (k < kids.length && kids[k][0] <= cum[i]) {
        const [, , share] = kids[k++];
        kids[k - 1].push(i, r0 * taper(t) * cut * share * 1.1);
        cut *= 0.985;
      }
      const rt = r0 * taper(t) * cut;
      pts.push([xy[i][0], xy[i][1], Math.max(rt, 0.003), a0 * (1 - 0.6 * ss(0.75, 1, t))]);
    }
    F.out.push(pts);
    for (const [s, side, , i, rc] of kids) {
      if (i === undefined) continue;
      F.Q.push(() => {
        const t = s / L,
          P0 = xy[i],
          P1 = xy[Math.min(n, i + 2)],
          len = blen * (1 - 0.4 * t) * rr(0.75, 1.3);
        const o1 = at2(P0[0], P0[1]);
        if (o1 < 0 || Ly.K[o1] !== id) return;
        let ang = angTo(P0, P1) + side * spread * rr(0.8, 1.2);
        const st = 0.05,
          m = Math.max(6, Math.round(len / st)),
          q = [[P0[0], P0[1]]],
          ph = R() * 80,
          curl = rr(-0.3, 0.3) / m;
        let x = P0[0],
          y = P0[1],
          goal = flowAt(Ly, o1, o.gdu || 0, 1);
        const steer = (o.steer ?? 0.04) * (depth === D0 ? 1 : 0.6);
        for (let j = 1; j <= m; j++) {
          ang += wrapA(goal - ang) * steer + curl + 0.05 * vn(j * 0.13, ph, 7);
          x += Math.cos(ang) * st;
          y += Math.sin(ang) * st;
          const oo = at2(x, y);
          if (oo < 0 || Ly.K[oo] !== id || (j > 3 && (Ly.E[oo] < 0.12 || Ly.S[oo] < 0.1))) break;
          if (F.hit(x, y, me, j < 8, depth === D0 && j >= 5 ? 1 : 0)) break;
          if (j % 8 === 0) goal = flowAt(Ly, oo, o.gdu || 0, 1);
          q.push([x, y]);
        }
        if (q.length > 5) grow(q, rc, depth - 1, Math.max(0.18, gap * 0.62), len * 0.5, spread * 1.0, a0 * 0.95);
      });
    }
  };
  const n = o.n ?? 90,
    xy = [];
  for (let i = 0; i <= n; i++) {
    const [u, v] = path(i / n);
    xy.push(p.q(u, v));
  }
  grow(xy, rad, D0, o.gap ?? 0.55, o.blen ?? 2.5, o.spread ?? 0.8, 1);
}

function uvPath(R, c, wob = 0.01) {
  const ph = R() * 90,
    m = c.length - 1;
  return (t) => {
    const y = cl(t) * m,
      k = Math.min(m - 1, y | 0),
      u = y - k,
      a = c[Math.max(0, k - 1)],
      b = c[k],
      d = c[k + 1],
      e = c[Math.min(m, k + 2)];
    const f = (j) =>
      0.5 *
      (2 * b[j] +
        (d[j] - a[j]) * u +
        (2 * a[j] - 5 * b[j] + 4 * d[j] - e[j]) * u * u +
        (3 * b[j] - a[j] - 3 * d[j] + e[j]) * u * u * u);
    const w = wob * Math.sin(Math.PI * Math.min(1, t * 1.2));
    return [f(0) + w * vn(t * 4, ph, 3), f(1) + w * 0.6 * vn(t * 4, ph + 9, 4)];
  };
}

function openWing(side) {
  const Ly = layout(),
    { P, U, V, K, S, E } = Ly,
    R = rng(90210 + side * 7919),
    o0 = side * 23;
  const rr = (a, b) => a + (b - a) * R();
  const C = new Cv(W, H),
    HC = new Cv(HW, HH),
    hx = SX * HS,
    hy = SY * HS;
  const VE = HC.f(),
    FB = HC.f(),
    SL = HC.f(),
    CUT = HC.f();
  const MO = C.f(),
    DU = C.f(),
    TH = C.f(),
    CLD = C.f(),
    HALO = C.f();
  const minR = HS > 1 ? 0.9 : 0.65;
  const hi = (F, pts, ka = 1) => {
    const kr = F === FB ? 1.2 : F === SL ? 1.4 : 1;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i];
      let r0 = a[2] * hx * kr,
        r1 = b[2] * hx * kr,
        a0 = a[3] * ka,
        a1 = b[3] * ka;
      if (r0 < minR) {
        a0 *= Math.max(0.4, r0 / minR);
        r0 = minR;
      }
      if (r1 < minR) {
        a1 *= Math.max(0.4, r1 / minR);
        r1 = minR;
      }
      HC.seg(F, tx(a[0]) * HS, ty(a[1]) * HS, tx(b[0]) * HS, ty(b[1]) * HS, r0, r1, a0, a1, 4);
    }
  };
  const lo = (pts, kr = 1, ka = 1) => pts.map((p) => [tx(p[0]), ty(p[1]), p[2] * kr * SX, p[3] * ka]);
  const [F1, F2, F3, F4] = coarse(W, H, 8, [
    (px, py, o) => {
      if (
        K[Math.min(H - 1, py) * W + Math.min(W - 1, px)] < 0 &&
        K[Math.min(H - 1, py + 8) * W + Math.min(W - 1, px + 8)] < 0 &&
        K[Math.max(0, py - 8) * W + Math.max(0, px - 8)] < 0
      ) {
        o[0] = o[1] = o[2] = o[3] = 0;
        return;
      }
      const x = BX[0] + px / SX,
        y = BX[1] + py / SY;
      const wx = fbm(x * 0.5, y * 0.5, o0 + 1, 2) * 1.6,
        wy = fbm(x * 0.5 + 9, y * 0.5, o0 + 5, 2) * 1.6;
      o[0] = fbm(x * 0.55 + wx, y * 0.55 + wy, o0 + 9, 4);
      o[1] = fbm(x * 1.9 + wx * 1.5, y * 1.9 + wy * 1.5, o0 + 13, 3);
      o[2] = ss(-0.25, 0.25, fbm(x * 0.45 + 3, y * 0.6, o0 + 17, 3));
      o[3] = fbm(x * 0.8 + wy, y * 0.8 - wx, o0 + 21, 3);
    },
    0,
    0,
    0,
  ]);
  const act = (q) => {
    const o = at2(q[0], q[1]);
    return o < 0 ? 0 : F3[o];
  };
  const [G1, G2] = grain();
  const strand = (f, n, rad, amp, peak = 0.5, ends = 0.15) => {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        q = f(t),
        s = t < peak ? t / peak : (1 - t) / (1 - peak),
        e = Math.sin((Math.max(0, s) * Math.PI) / 2);
      pts.push([q[0], q[1], rad * (0.35 + 0.65 * e), amp * (ends + (1 - ends) * Math.min(1, e * 1.6))]);
    }
    return pts;
  };
  const fibre = (id, a, b, rad, amp, bow = 0, from = 0.1) => {
    const L = dist(a, b),
      n = Math.max(6, Math.round(L / 0.15)),
      nx = -(b[1] - a[1]) / L,
      ny = (b[0] - a[0]) / L,
      pts = [],
      ph = R() * 50;
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        e = (bow * Math.sin(t * Math.PI) + 0.015 * vn(t * 4, ph, 3)) * L,
        q = [lerp(a[0], b[0], t) + nx * e, lerp(a[1], b[1], t) + ny * e];
      const o = at2(q[0], q[1]);
      if (i > 1 && (o < 0 || K[o] !== id)) break;
      pts.push([q[0], q[1], rad * (1 - 0.6 * t), amp * ss(0, from, t + 0.02) * (1 - ss(0.55, 1, t))]);
    }
    if (pts.length > 2) hi(FB, pts);
    return pts;
  };
  const bands = [];
  {
    const p = P[3];
    let u = 0.16 + R() * 0.03,
      k = 0;
    const ph0 = R() * 50;
    while (u < 0.9) {
      const mid = Math.sin(Math.PI * cl((u - 0.1) / 0.85));
      const v0 = lerp(0.5, 0.32, mid) + rr(-0.05, 0.07),
        v1 = rr(0.88, 0.95) - (1 - mid) * 0.05;
      const lean = (u - 0.5) * 0.08 + rr(-0.006, 0.006),
        bow = 0.012 + rr(-0.003, 0.003),
        uu = u;
      const rad = rr(0.018, 0.027) * (0.75 + 0.35 * mid),
        amp = rr(0.6, 0.85) * (0.65 + 0.35 * mid);
      const at = (du, t) =>
        p.q(
          uu + du + lean * (t - 0.5) + bow * Math.sin(t * 3.14) + 0.004 * vn(t * 3, ph0 + uu * 10, 2),
          lerp(v0, v1, t),
        );
      const f = (t) => at(0, t);
      bands.push({ u, v0, v1, f });
      hi(FB, strand(f, 30, rad, amp, rr(0.4, 0.6), 0.1));
      const step = rr(0.046, 0.058) * (k++ % 6 === 4 ? 1.25 : 1);
      for (let j = 1; j < 3; j++) {
        const du = (j * step) / 3 + rr(-0.003, 0.003),
          a = rr(0.0, 0.3),
          b = rr(0.75, 1.02);
        hi(
          FB,
          strand((t) => at(du, lerp(a, b, t)), 20, 0.009, rr(0.28, 0.42)),
        );
      }
      u += step;
    }
    const tip = p.q(0.985, 0.985);
    for (let i = 0; i < 9; i++) {
      const t = i / 8,
        tgt = p.q(lerp(0.93, 0.55, t) + rr(-0.01, 0.01), lerp(0.35, 0.8, t));
      fibre(3, tip, L2(tip, tgt, rr(0.7, 1.0)), rr(0.01, 0.014), rr(0.4, 0.6), 0.02 + 0.01 * t, 0.08);
    }
    for (let i = 0; i < 5; i++) {
      const uu = 0.05 + i * 0.022 + rr(-0.004, 0.004),
        a = rr(0.2, 0.4),
        b = rr(0.75, 0.95);
      hi(
        FB,
        strand((t) => p.q(uu - 0.03 * t, lerp(a, b, t)), 20, 0.009, rr(0.3, 0.45)),
      );
    }
  }
  for (let id = 0; id < 3; id++) {
    const p = P[id];
    let v = 0.3 + R() * 0.05,
      k = 0;
    const slant = rr(-0.04, 0.06),
      ph0 = R() * 40;
    while (v < 0.95) {
      const main = k % 3 === 0,
        vv = v,
        bow = 0.03 + 0.06 * v + rr(-0.004, 0.004),
        q = p.q(0.5, v),
        g = 0.45 + 0.55 * act(q);
      const a = main ? rr(0.04, 0.2) : rr(0.08, 0.4),
        b = main ? rr(0.8, 0.96) : rr(0.6, 0.92);
      hi(
        FB,
        strand(
          (t) => {
            const u = lerp(a, b, t);
            return p.q(u, vv + slant * (u - 0.5) + bow * Math.sin(u * 3.14) + 0.004 * vn(u * 3, ph0 + vv * 8, 3));
          },
          24,
          main ? rr(0.015, 0.021) : 0.01,
          (main ? rr(0.7, 0.9) : rr(0.4, 0.55)) * g,
          rr(0.35, 0.65),
          main ? 0.3 : 0.1,
        ),
      );
      v += rr(0.024, 0.045);
      k++;
    }
  }
  {
    const p = P[4];
    for (let i = 0; i < 9; i++) {
      const uu = 0.1 + i * 0.1 + rr(-0.01, 0.01),
        a = rr(0.03, 0.2),
        b = rr(0.8, 0.97);
      hi(
        FB,
        strand((t) => p.q(uu, lerp(a, b, t)), 30, i % 3 ? 0.01 : 0.016, i % 3 ? 0.45 : 0.7, 0.5, 0.3),
      );
    }
  }
  const VS = [],
    VF = vesselField(VS),
    J = (a) => a + rr(-0.025, 0.025);
  const VF0 = vesselField([]);
  const tree = (id, c, rad, o, wob = 0.012) => {
    const P_ = uvPath(R, c, wob);
    vesselTree(VF0, R, id, P_, rad, o);
    veinTree(VF, { Ly, at2, flowAt }, id, P_, rad, o);
  };
  {
    const el = Ly.elbow,
      p = P[3];
    const a = p.q(0.5, 0.3),
      b = p.q(0.6, 0.35),
      c = p.q(0.5, 0.6),
      down = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0 ? 1 : -1;
    tree(
      3,
      [
        [el, 0.0],
        [el + 0.03, 0.13],
        [J(el + 0.12), J(0.25)],
        [J(0.66), J(0.33)],
        [J(0.8), J(0.45)],
        [0.88, 0.7],
      ],
      0.036,
      { gap: 0.42, blen: 3.8, spread: 1.05, steer: 0.06, side: down, skip: 0.3 },
    );
    tree(
      3,
      [
        [el - 0.01, 0.0],
        [el - 0.05, 0.2],
        [J(el - 0.1), 0.45],
        [J(el - 0.12), 0.7],
        [J(el - 0.1), 0.93],
      ],
      0.03,
      { gap: 0.55, blen: 2.2, spread: 0.9, steer: 0.05, skip: 0.4 },
    );
    tree(
      3,
      [
        [0.99, 0.03],
        [J(0.9), 0.12],
        [J(0.8), J(0.17)],
      ],
      0.022,
      { gap: 0.4, blen: 1.0, depth: 2, n: 40 },
    );
    tree(
      3,
      [
        [0.06, 0.02],
        [J(0.12), 0.22],
        [J(0.15), 0.45],
        [J(0.17), 0.7],
      ],
      0.02,
      { gap: 0.55, blen: 1.2, spread: 0.9, depth: 2 },
    );
    for (let i = 0; i < 5; i++) {
      const left = i % 2 === 0,
        v = 0.42 + i * 0.09 + rr(0, 0.04),
        u = left ? 0.0 : 1.0,
        d = left ? 1 : -1;
      tree(
        3,
        [
          [u, v],
          [u + d * 0.06, v + 0.04],
          [u + d * rr(0.1, 0.15), Math.min(0.95, v + rr(0.12, 0.2))],
        ],
        0.017,
        { gap: 0.3, blen: 0.9, depth: 2, n: 30 },
        0.006,
      );
    }
    for (let i = 0; i < 2; i++) {
      const u = 0.64 + i * 0.16 + rr(-0.03, 0.03);
      tree(
        3,
        [
          [u, 0.0],
          [u + 0.01, 0.08],
          [u + rr(-0.04, 0.04), rr(0.16, 0.22)],
        ],
        0.015,
        { gap: 0.3, blen: 0.6, depth: 2, n: 24 },
        0.006,
      );
    }
  }
  for (let id = 0; id < 3; id++) {
    const fl = (id + side) % 2 ? 1 : 0,
      M = (u) => (fl ? 1 - u : u);
    tree(
      id,
      [
        [0.5, 0.04],
        [M(0.46), 0.28],
        [M(rr(0.52, 0.58)), 0.5],
        [M(rr(0.44, 0.5)), 0.72],
        [M(rr(0.46, 0.56)), 0.95],
      ],
      0.034,
      { gap: 0.36, blen: 2.6, spread: 0.85, steer: 0.04, skip: 1.2 },
      0.015,
    );
    const v1 = rr(0.36, 0.44);
    tree(
      id,
      [
        [M(1.0), v1],
        [M(0.86), v1 + 0.1],
        [M(0.77), v1 + 0.26],
        [M(rr(0.74, 0.82)), 0.94],
      ],
      0.023,
      { gap: 0.34, blen: 1.4, spread: 0.9, depth: 3, n: 55 },
    );
    const v2 = rr(0.5, 0.58);
    tree(
      id,
      [
        [M(0.0), v2],
        [M(0.14), v2 + 0.08],
        [M(0.22), v2 + 0.2],
        [M(rr(0.2, 0.27)), 0.94],
      ],
      0.021,
      { gap: 0.32, blen: 1.3, spread: 0.9, depth: 3, n: 45 },
    );
    for (let i = 0; i < 4; i++) {
      const left = (i % 2 === 0) !== !!fl,
        v = 0.42 + i * 0.12 + rr(0, 0.05),
        u = left ? 0.0 : 1.0,
        d = left ? 1 : -1;
      if ((Math.abs(v - v1) < 0.08 && left === !!fl) || (Math.abs(v - v2) < 0.08 && left !== !!fl)) continue;
      tree(
        id,
        [
          [u, v],
          [u + d * 0.08, v + 0.03],
          [u + d * rr(0.14, 0.22), Math.min(0.95, v + rr(0.1, 0.15))],
        ],
        0.016,
        { gap: 0.26, blen: 0.8, depth: 2, n: 22 },
        0.006,
      );
    }
  }
  for (let i = 0; i < 4; i++) {
    const v = 0.2 + i * 0.17 + rr(0, 0.05);
    tree(
      4,
      [
        [0.0, v],
        [0.4, v + 0.02],
        [0.85, v + rr(-0.02, 0.07)],
      ],
      0.016,
      { gap: 0.35, blen: 0.6, depth: 2, n: 20 },
      0.008,
    );
  }
  VF0.run();
  VF.run();
  for (let i = 0; i + 1 < bands.length; i++) {
    const A = bands[i],
      B = bands[i + 1],
      n = 1 + ((R() * 2.5) | 0);
    for (let k = 0; k < n; k++) {
      const t = rr(0.15, 0.9),
        a = A.f(t),
        b = B.f(cl(t + rr(-0.05, 0.05))),
        pts = [],
        bend = rr(-0.05, 0.05);
      for (let m = 0; m <= 6; m++) {
        const q = L2(a, b, m / 6);
        pts.push([q[0], q[1] + bend * Math.sin((m / 6) * 3.14), 0.007, 0.8]);
      }
      VS.push(pts);
    }
  }
  for (const q of VS) {
    hi(VE, veinStroke(q));
    if (q[0][2] > 0.02) {
      C.line(HALO, lo(q, 7, 0.35), 1);
    }
  }
  for (let c = 0; c < 14; c++) {
    const id = c < 7 ? 3 : (R() * 3) | 0,
      s = P[id].q(rr(0.15, 0.85), rr(0.3, 0.92)),
      n = 1 + ((R() * R() * 6) | 0),
      big = rr(0.04, 0.08);
    for (let i = 0; i < n; i++) {
      const r = (i ? big * rr(0.4, 0.7) : big) * hx,
        d = i ? rr(0.1, 0.5) : 0,
        a = R() * 6.28;
      HC.blob(
        VE,
        tx(s[0] + Math.cos(a) * d) * HS,
        ty(s[1] + Math.sin(a) * d) * HS,
        r * rr(1, 1.4),
        r,
        R() * 3,
        rr(0.6, 1),
        0.25,
        R() * 99,
        0.6,
      );
    }
  }
  const SLK = C.f();
  const zones = [];
  for (let id = 0; id < 3; id++) {
    const p = P[id];
    zones.push([id, p.q(0.5, 0.0), 3.6, 1.0, 4]);
    zones.push([id, p.q(0.0, 1.0), 1.8, 0.6, 4]);
    zones.push([id, p.q(1.0, 1.0), 1.8, 0.6, 4]);
  }
  {
    const p = P[3];
    zones.push([3, p.q(0.0, 0.05), 3.5, 1.0, 5]);
    zones.push([3, p.q(Ly.elbow, 0.0), 2.2, 0.7, 4]);
    zones.push([3, p.q(1.0, 0.0), 2.4, 0.7, 4]);
    zones.push([3, p.q(1.0, 1.0), 2.6, 0.8, 5]);
    zones.push([3, p.q(0.0, 1.0), 2.0, 0.6, 4]);
  }
  const FOLD = C.f();
  for (const [id, c, rad, str, nf] of zones) {
    const cx = tx(c[0]),
      cy = ty(c[1]),
      rp = rad * SX,
      ph = R() * 20,
      ctr = P[id].q(0.5, 0.55),
      a0 = angTo(c, ctr);
    const span = id < 3 && rad > 3 ? 0.45 : 1.6;
    for (let y = Math.max(0, (cy - rp) | 0); y < Math.min(H, cy + rp); y++)
      for (let x = Math.max(0, (cx - rp) | 0); x < Math.min(W, cx + rp); x++) {
        const o = y * W + x;
        if (K[o] !== id) continue;
        const dx = x - cx,
          dy = y - cy,
          d = Math.sqrt(dx * dx + dy * dy) / rp;
        if (d >= 1) continue;
        const a = wrapA(Math.atan2(dy, dx) - a0) / span,
          k = a * nf * 0.5 + 0.25 * vn(d * 1.5, a * 2 + ph, 5);
        const vary = ss(-0.5, 0.5, vn(k + ph, d * 1.2, 6));
        const env = (1 - ss(0.3, 1, d)) * ss(0.1, 0.4, d) * str;
        FOLD[o] += Math.sin(k * 6.2832) * env * (0.3 + 0.7 * vary);
        if (env > SLK[o]) SLK[o] = env;
      }
  }
  for (let i = 0; i < 30; i++) {
    const id = (R() * 4) | 0,
      p = P[id],
      u = rr(0.1, 0.9),
      v = rr(0.15, 0.95),
      s = p.q(u, v),
      r = rr(0.25, 0.8) * SX;
    C.blob(
      MO,
      tx(s[0]),
      ty(s[1]),
      r * rr(1.2, 2.2),
      r,
      angTo(s, p.q(u, Math.min(1, v + 0.1))),
      rr(-0.5, 0.7),
      0.5,
      i * 7,
      0,
      1,
    );
  }
  const holes = side
    ? [
        [1, 0.45, 0.62, 0.06, 1],
        [1, 0.6, 0.7, 0.04, 0],
        [1, 0.38, 0.74, 0.045, 0],
        [0, 0.5, 0.75, 0.05, 0],
        [2, 0.55, 0.55, 0.07, 0],
        [3, 0.6, 0.7, 0.06, 1],
        [3, 0.66, 0.76, 0.04, 0],
        [3, 0.35, 0.6, 0.08, 0],
      ]
    : [
        [2, 0.5, 0.66, 0.065, 1],
        [2, 0.62, 0.6, 0.045, 0],
        [1, 0.4, 0.8, 0.05, 0],
        [0, 0.55, 0.6, 0.045, 0],
        [3, 0.45, 0.72, 0.07, 0],
        [3, 0.52, 0.8, 0.05, 1],
        [3, 0.75, 0.55, 0.05, 0],
        [2, 0.4, 0.78, 0.04, 0],
      ];
  for (const [id, u, v, r, open] of holes) {
    const s = P[id].q(u + rr(-0.04, 0.04), v + rr(-0.03, 0.03)),
      X = tx(s[0]),
      Y = ty(s[1]),
      an = R() * 3,
      sd = R() * 50;
    C.blob(CLD, X, Y, r * SX * 3.2, r * SX * 2.6, an, 0.8, 0.3, sd, 0.2);
    C.blob(TH, X, Y, r * SX * 1.6, r * SX * 1.3, an, 1, 0.2, sd, 0.5);
    const ring = [];
    for (let i = 0; i <= 20; i++) {
      const a = (i / 20) * 6.2832,
        e = 1.5 * r * (1 + 0.12 * vn(i * 0.5, sd, 2)),
        px = Math.cos(a) * e * 1.2,
        py = Math.sin(a) * e;
      ring.push([
        s[0] + px * Math.cos(an) - py * Math.sin(an),
        s[1] + px * Math.sin(an) + py * Math.cos(an),
        0.012,
        0.8,
      ]);
    }
    hi(SL, ring);
    if (open) HC.blob(CUT, X * HS, Y * HS, r * hx * 1.1, r * hx * 0.9, an, 1, 0.12, sd, 0.8);
  }
  for (let i = 0; i < 6; i++) {
    const id = (R() * 4) | 0,
      s = P[id].q(rr(0.3, 0.7), rr(0.4, 0.85)),
      r = rr(0.12, 0.3) * SX;
    for (let j = 0; j < 3; j++)
      C.blob(
        CLD,
        tx(s[0]) + rr(-r, r),
        ty(s[1]) + rr(-r, r),
        r * rr(0.6, 1.2),
        r * rr(0.5, 0.9),
        R() * 3,
        rr(0.4, 0.7),
        0.5,
        i * 9 + j,
        0.1,
      );
  }
  const tears = side
    ? [
        [2, 0.42, 1.5],
        [3, 0.42, 1.1],
      ]
    : [
        [1, 0.5, 1.4],
        [3, 0.62, 1.1],
      ];
  for (const [id, u, len] of tears) {
    const p = P[id],
      s = p.q(u, 0.995);
    let a = angTo(s, p.q(u + rr(-0.1, 0.1), 0.7)),
      x = s[0],
      y = s[1];
    const pts = [],
      n = Math.round(len / 0.05);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push([x, y, 0.025 * (1 - 0.7 * t) * rr(0.85, 1.15), 1 - 0.5 * t]);
      if (R() < 0.1) a += rr(-0.45, 0.45);
      a += rr(-0.08, 0.08);
      x += Math.cos(a) * 0.05;
      y += Math.sin(a) * 0.05;
    }
    hi(SL, pts);
    C.line(CLD, lo(pts, 6, 0.6), 1);
    C.line(TH, lo(pts, 1.5, 0.4), 1);
  }
  for (let c = 0; c < 5; c++) {
    const id = (R() * 4) | 0,
      p = P[id],
      u = rr(0.2, 0.8),
      v = rr(0.3, 0.85),
      s = p.q(u, v),
      a = angTo(s, p.q(u, 1)) + rr(-0.7, 0.7),
      n = 2 + ((R() * 3) | 0),
      len = rr(0.4, 1.0);
    for (let i = 0; i < n; i++) {
      const o = i * rr(0.06, 0.12),
        l = len * rr(0.6, 1),
        x = s[0] - Math.sin(a) * o,
        y = s[1] + Math.cos(a) * o,
        pts = [];
      for (let m = 0; m <= 8; m++) {
        const t = m / 8;
        pts.push([
          x + Math.cos(a) * l * t - Math.sin(a) * 0.04 * Math.sin(t * 3),
          y + Math.sin(a) * l * t + Math.cos(a) * 0.04 * Math.sin(t * 3),
          0.008,
          Math.sin(t * 3.14) * 0.6,
        ]);
      }
      hi(SL, pts);
    }
  }
  for (const [sd, id, u, hw, dep] of nickList()) {
    if (sd !== side) continue;
    const p = P[id],
      ln = p.len(u),
      skew = rr(-0.4, 0.4),
      ph = R() * 40,
      round = rr(0.8, 1.6);
    const s = p.q(u, 1),
      hwm = hw * p.edge,
      X = tx(s[0]) * HS,
      Y = ty(s[1]) * HS,
      rm = (dep * 2 + hwm) * hx + 10;
    const e1 = p.q(u - 0.01, 1),
      e2 = p.q(u + 0.01, 1),
      inn = p.q(u, 1 - dep / ln),
      el = dist(e1, e2);
    const ex = (e2[0] - e1[0]) / el,
      ey = (e2[1] - e1[1]) / el;
    let nx = -ey,
      ny = ex;
    if ((inn[0] - s[0]) * nx + (inn[1] - s[1]) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    for (let y = Math.max(0, (Y - rm) | 0); y < Math.min(HH, Y + rm); y++)
      for (let x = Math.max(0, (X - rm) | 0); x < Math.min(HW, X + rm); x++) {
        const lo_ = ((y / HS) | 0) * W + ((x / HS) | 0);
        if (K[lo_] !== id) continue;
        const qx = (x + 0.5 - X) / hx,
          qy = (y + 0.5 - Y) / hy,
          din = qx * nx + qy * ny,
          t = din / dep,
          c = qx * ex + qy * ey - skew * hwm * cl(t);
        if (t < -1.5) continue;
        const half = hwm * Math.pow(cl(1 - t), round) * (1 + 0.2 * vn(t * 4, ph + (c > 0 ? 9 : 0), 6));
        const d = (t >= 1 ? Math.hypot(c, (t - 1) * dep) : Math.abs(c) - half) * hx,
          o = y * HW + x;
        const cut = cl(0.5 - d / 1.5);
        if (cut > CUT[o]) CUT[o] = cut;
        const rim = cl(1 - Math.abs(d - 1.5 * HS) / (2.5 * HS));
        if (rim * 0.8 > SL[o]) SL[o] = rim * 0.8;
        const cl2 = cl(1 - d / (8 * HS));
        if (cl2 * 0.6 > CLD[lo_]) CLD[lo_] = cl2 * 0.6;
      }
  }
  for (let i = 0; i < 50; i++) {
    const id = (R() * 4) | 0,
      p = P[id],
      u = rr(0.05, 0.95),
      v = rr(0.05, 0.8),
      s = p.q(u, v);
    if (F4[at2(s[0], s[1])] < 0.05) continue;
    const l = rr(0.6, 1.8),
      a = Math.atan2(1, 0.4) + rr(-0.25, 0.25),
      w = rr(0.08, 0.2),
      pts = [];
    for (let m = 0; m <= 8; m++) {
      const t = m / 8;
      pts.push([s[0] + Math.cos(a) * l * t, s[1] + Math.sin(a) * l * t, w, Math.sin(t * 3.14) * 0.5]);
    }
    C.line(DU, lo(pts), 1);
  }
  const HI = new Uint8Array(HW * HH * 4);
  for (let y = 0; y < HH; y++)
    for (let x = 0; x < HW; x++) {
      const o = y * HW + x,
        q = o * 4,
        l = ((y / HS) | 0) * W + ((x / HS) | 0),
        keep = 1 - 0.8 * TH[l];
      HI[q] = b8(VE[o] * keep);
      HI[q + 1] = b8(FB[o] * keep);
      HI[q + 2] = b8(SL[o]);
      HI[q + 3] = b8(CUT[o]);
    }
  const A = new Uint8Array(N * 4),
    B = new Uint8Array(N * 4);
  const el = P[3].q(Ly.elbow, 0.1);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = y * W + x,
        q = o * 4,
        id = K[o];
      if (id < 0) {
        A[q + 2] = 128;
        B[q + 3] = 128;
        continue;
      }
      const u = U[o],
        s = S[o],
        e = E[o],
        m1 = F1[o],
        m2 = F2[o],
        ac = F3[o],
        d4 = F4[o];
      const gi = (((y + side * 77) & 255) << 8) | ((x + side * 131) & 255),
        g1 = G1[gi],
        g2 = G2[gi];
      const rimD = (id === 4 ? 0.08 : 0.14) + 0.25 * (m2 + 0.3) + 0.05 * g1;
      const rim = (1 - ss(rimD * 0.3, rimD + 0.2, e)) * (id === 4 ? 0.5 : 1);
      const hug = Math.exp(-Math.max(0, s + 0.2 * m2) / (id === 3 ? 0.6 : 0.3));
      let mo =
        m1 * 1.2 + m2 * 0.6 + MO[o] * 0.45 + 0.08 * g1 + 0.05 * g2 + 0.4 * rim + 0.25 * hug + 0.25 * HALO[o] - 0.1;
      if (id === 3) mo += 0.3 * (1 - ss(0.0, 0.3, u + m1 * 0.3));
      const patch = ss(0.1, 0.4, d4 + 0.15 * g1),
        lee = Math.exp(-Math.max(0, s - 0.1) / 0.4) * ss(-0.1, 0.35, m2 + g1 * 0.3);
      A[q + 2] = b8(0.5 + 0.5 * Math.tanh(mo));
      A[q + 3] = b8(cl(patch * 0.4 * (0.6 + 0.6 * g2) + DU[o] * (0.5 + 0.5 * g2) + lee * 0.35));
      let stain = 0;
      if (id === 3) {
        const dx = BX[0] + x / SX - el[0],
          dy = BX[1] + y / SY - el[1];
        stain = 0.5 * Math.exp(-(dx * dx + dy * dy) / 2.5) * cl(0.6 + m2 * 2);
      }
      B[q] = b8(TH[o]);
      B[q + 1] = b8(cl(SLK[o] * 1.3 + 0.45 * ac * (id === 3 ? 1 : 0.6) + 0.3 * hug));
      B[q + 2] = b8(Math.max(CLD[o], stain));
      B[q + 3] = b8(0.5 + 0.5 * FOLD[o]);
    }
  C.normals(FOLD, A, 3.0);
  return { hi: HI, lo: [A, B] };
}

function foldedWing(side) {
  const Ly = layout(),
    SH = H / 4,
    A = new Uint8Array(N * 4),
    B = new Uint8Array(N * 4);
  const LEN = 11,
    WID = 1.4,
    kx = W / LEN,
    ky = SH / WID,
    [G1, G2] = grain();
  for (let id = 0; id < 4; id++) {
    const R = rng(5150 + side * 977 + id * 131),
      rr = (a, b) => a + (b - a) * R(),
      o0 = 40 + side * 11 + id * 3;
    const C = new Cv(W, SH),
      HT = C.f(),
      CR = C.f(),
      VE = C.f(),
      DU = C.f(),
      SC = C.f(),
      MO = C.f(),
      GL = C.f();
    const km = (kx + ky) / 2,
      P = (pts, kr = 1, ka = 1) => pts.map((p) => [p[0] * kx, p[1] * ky, p[2] * kr * km, p[3] * ka]);
    const inner = id === 3;
    const nC = 3 + ((R() * 2.5) | 0);
    for (let i = 0; i < nC; i++) {
      const y0 = ((i + rr(0.3, 0.7)) / nC) * WID,
        x0 = rr(0.8, 5),
        x1 = Math.min(LEN, x0 + rr(3.5, 7)),
        w = rr(0.1, 0.17),
        a = rr(0.7, 1),
        drift = rr(-0.4, 0.4),
        ph = R() * 50,
        q = [],
        c = [];
      for (let m = 0; m <= 30; m++) {
        const t = m / 30,
          x = lerp(x0, x1, t),
          y = y0 + drift * (t - 0.5) + 0.06 * vn(x * 0.4, ph, 1),
          e = Math.pow(Math.sin(Math.PI * t), 0.8);
        q.push([x, y, w * 1.3, a * e]);
        c.push([x, y + w * 1.1, w * 0.6, a * e]);
      }
      C.line(HT, P(q), 1);
      C.line(CR, P(c), 1);
    }
    const kn = inner
      ? [[0.25, false], ...Ly.knuck[3].map((k) => [k, false])]
      : [[0.1, true], [0.12, false], ...Ly.knuck[id].map((k) => [k, true]), ...Ly.knuck[id + 1].map((k) => [k, false])];
    for (const [kv, top] of kn) {
      if (kv > 0.2 && R() < 0.2) continue;
      const xc = kv * LEN,
        n = 1 + ((R() * 2.5) | 0);
      for (let i = 0; i < n; i++) {
        const x = xc + i * rr(0.4, 0.8),
          l = rr(1.6, 3.0),
          dy = rr(0.15, 0.3),
          y0 = top ? 0.2 : WID - 0.2,
          sg = top ? 1 : -1,
          q = [],
          c = [],
          w = rr(0.08, 0.12);
        for (let m = 0; m <= 14; m++) {
          const t = m / 14,
            xx = x + l * t,
            y = y0 + sg * dy * t,
            e = Math.sin(Math.PI * t);
          q.push([xx, y, w * 1.3, 0.5 * e]);
          c.push([xx, y + sg * w * 1.2, w * 0.8, 0.5 * e]);
        }
        C.line(HT, P(q), 1);
        C.line(CR, P(c), 1);
      }
    }
    const ves = (x, y, a, l, r, d) => {
      const pts = [],
        ph = R() * 50,
        n = Math.round(l / 0.06);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        pts.push([x, y, r * (1 - 0.7 * t), 1 - 0.6 * t * t]);
        a += 0.03 * vn(i * 0.08, ph, 9) - a * 0.03;
        x += Math.cos(a) * 0.06;
        y += Math.sin(a) * 0.06;
        if (y < 0.1 || y > WID - 0.1) a = -a * 0.5;
        if (d > 0 && i > 8 && R() < 0.05)
          ves(x, y, a + (R() < 0.5 ? -1 : 1) * rr(0.2, 0.4), l * rr(0.25, 0.5), r * 0.65, d - 1);
      }
      C.line(VE, P(pts), 0);
    };
    ves(rr(0.8, 2), rr(0.4, 1.0), rr(-0.1, 0.1), rr(5, 8), 0.035, 2);
    for (let i = 0; i < 3; i++) {
      const top = R() < 0.5;
      ves(rr(2, 9), top ? 0.12 : WID - 0.12, top ? 0.25 : -0.25, rr(1, 2.5), 0.025, 1);
    }
    for (let c = 0; c < 3; c++) {
      const x = rr(2, 10),
        y = rr(0.3, 1.1),
        a = rr(-0.4, 0.4),
        n = 3 + ((R() * 5) | 0);
      for (let i = 0; i < n; i++) {
        const xx = x + rr(-0.3, 0.3),
          yy = y + rr(-0.12, 0.12),
          ll = rr(0.1, 0.45),
          aa = a + rr(-0.2, 0.2);
        C.line(
          SC,
          P([
            [xx, yy, 0.014, 0.2],
            [xx + Math.cos(aa) * ll * 0.4, yy + Math.sin(aa) * ll * 0.4, 0.022, rr(0.6, 1)],
            [xx + Math.cos(aa) * ll, yy + Math.sin(aa) * ll, 0.012, 0],
          ]),
          0,
        );
      }
      C.blob(SC, x * kx, y * ky, 0.35 * kx, 0.12 * ky, a, 0.35, 0.5, c + 7, 0);
      C.blob(GL, x * kx, y * ky, 0.5 * kx, 0.2 * ky, 0, 0.8, 0.4, c, 0);
    }
    if ((id + side) % 2 === 0) {
      let x = rr(4, 8),
        y = rr(0.5, 0.9),
        a = rr(-0.3, 0.3);
      const pts = [],
        l = rr(0.5, 0.9);
      for (let m = 0; m <= 16; m++) {
        const t = m / 16;
        pts.push([x, y, 0.03 * (1 - 0.7 * Math.abs(t - 0.4)), 0.9]);
        a += rr(-0.3, 0.3);
        x += (Math.cos(a) * l) / 16;
        y += (Math.sin(a) * l) / 16;
      }
      C.line(SC, P(pts, 2.5, 0.35), 1);
      C.line(SC, P(pts), 0);
    }
    for (let i = 0; i < 2; i++) {
      const r = rr(3, 5);
      C.blob(SC, rr(3, 10) * kx, rr(0.3, 1.1) * ky, r * 1.6, r, 0, 0.7, 0.3, i * 3, 0.4);
    }
    for (let i = 0; i < 12; i++)
      C.blob(
        MO,
        rr(0, 11) * kx,
        rr(0, WID) * ky,
        rr(0.4, 1.4) * kx,
        rr(0.15, 0.4) * ky,
        rr(-0.1, 0.1),
        rr(-0.6, 0.7),
        0.5,
        i * 5 + id,
        0,
        1,
      );
    for (let i = 0; i < 25; i++) {
      const r = rr(1.2, 3.5);
      C.blob(MO, rr(1, 11) * kx, rr(0, WID) * ky, r * 1.4, r, 0, rr(0.6, 1.2), 0.3, i, 0.5, 1);
    }
    const dz = [rr(2, 6), rr(7, 10.5)];
    for (let i = 0; i < 260; i++) {
      const c = dz[i % 3 ? 0 : 1],
        x = c + (R() + R() + R() - 1.5) * 1.4,
        y = rr(0, WID),
        r = rr(0.8, 2.2) * (R() < 0.1 ? 1.8 : 1);
      C.blob(DU, x * kx, y * ky, r * 1.3, r, R() * 3, rr(0.4, 1), 0.2, i, 0.4);
    }
    const HF = C.f();
    for (let o = 0; o < HF.length; o++) HF[o] = HT[o] - CR[o];
    C.blur(HF, 3, 2);
    const [N1, N2] = coarse(W, SH, 8, [
      (x, y, o) => {
        const mx = x / kx,
          my = y / ky;
        o[0] = fbm(mx * 0.35, my * 1.2, o0, 3);
        o[1] = fbm(mx * 1.3, my * 3.5, o0 + 5, 3);
      },
      0,
    ]);
    const Z = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      const mx = x / kx;
      Z[x] = Math.max(Math.exp(-(((mx - dz[0]) / 1.3) ** 2)), 0.6 * Math.exp(-(((mx - dz[1]) / 1.0) ** 2)));
    }
    const LA = new Uint8Array(W * SH * 4),
      LB = new Uint8Array(W * SH * 4);
    for (let y = 0; y < SH; y++)
      for (let x = 0; x < W; x++) {
        const o = y * W + x,
          q = o * 4,
          mx = x / kx,
          u = y / SH,
          gi = (((y + id * 50) & 255) << 8) | ((x + side * 90) & 255);
        const n1 = N1[o],
          n2 = N2[o],
          g = G1[gi],
          g2 = G2[gi],
          h = HF[o],
          zone = Z[x];
        const edge = inner ? 1 - ss(0, 0.25, 1 - u) : 1 - ss(0, 0.2, Math.min(u, 1 - u));
        const mo = n1 * 1.4 + n2 * 0.7 + MO[o] * 0.7 + 0.1 * g + 0.35 * edge + 0.3 * ss(8, 11, mx + n1 * 2);
        const smear = ss(0.05, 0.4, n2 + 0.5 * n1 + 0.2 * g) * zone;
        const dust = cl(smear * 0.75 * (0.7 + 0.5 * g2) + Math.max(0, -h) * 0.8 * zone + DU[o]);
        LA[q + 2] = b8(0.5 + h * 0.8);
        LA[q + 3] = b8(0.5 + 0.5 * Math.tanh(mo));
        LB[q] = b8(VE[o] * (1 - SC[o]));
        LB[q + 1] = b8(dust);
        LB[q + 2] = b8(SC[o]);
        LB[q + 3] = b8(cl(0.6 + 0.8 * n1 + 0.4 * n2 + 0.3 * h - 0.6 * GL[o]) * (1 - dust));
      }
    C.normals(HF, LA, 9.0);
    A.set(LA, id * SH * W * 4);
    B.set(LB, id * SH * W * 4);
  }
  return [A, B];
}

function fineTile() {
  const C = new Cv(W, H, true),
    R = rng(31337),
    rr = (a, b) => a + (b - a) * R();
  const CR = C.f(),
    FB = C.f(),
    ME = C.f(),
    L = new Uint8Array(N * 4);
  const dens = (x, y) => pvn((x / W) * 6, (y / H) * 4, 6, 4, 77);
  for (let col = 0; col < 16; col++) {
    const y0 = (col / 16) * H,
      hgt = H / 16;
    for (let x = rr(0, 10); x < W; x += rr(7, 14)) {
      if (R() > 0.6 + dens(x, y0)) continue;
      const l = hgt * rr(0.5, 1.1),
        y = y0 + rr(-6, 10),
        sl = rr(-5, 5),
        a = rr(0.4, 1);
      C.line(
        CR,
        [
          [x, y, 1.6, 0],
          [x + sl * 0.5 + 2, y + l * 0.5, 2.2, a],
          [x + sl, y + l, 1.6, 0],
        ],
        1,
      );
    }
  }
  for (let i = 0; i < 70; i++) {
    const x = R() * W,
      y = (i / 70) * H + rr(-3, 3),
      l = rr(200, 600),
      sl = rr(-0.04, 0.04),
      a = rr(0.4, 1),
      q = [];
    for (let m = 0; m <= 10; m++) {
      const t = m / 10;
      q.push([x + l * t, y + sl * l * t + 3 * Math.sin(t * 4 + i), 0.9, a * Math.sin(Math.PI * t)]);
    }
    C.line(FB, q, 4);
  }
  const walk = (x, y, a, n, r, d) => {
    let px = x,
      py = y;
    const ph = R() * 50;
    for (let i = 0; i < n; i++) {
      a += 0.12 * vn(i * 0.2, ph, 3);
      const nx = px + Math.cos(a) * 6,
        ny = py + Math.sin(a) * 6;
      C.seg(ME, px, py, nx, ny, r, r, 1 - (0.6 * i) / n, 1 - (0.6 * (i + 1)) / n, 4);
      px = nx;
      py = ny;
      if (d > 0 && i > 4 && R() < 0.08)
        walk(px, py, a + (R() < 0.5 ? -1 : 1) * rr(0.5, 1.1), (n * 0.5) | 0, r * 0.8, d - 1);
    }
  };
  for (let i = 0; i < 40; i++) walk(R() * W, R() * H, rr(-0.8, 0.8), 50, 1.1, 2);
  const [G1, G2] = grain();
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = y * W + x,
        gi = ((y & 255) << 8) | (x & 255);
      L[o * 4] = b8(CR[o]);
      L[o * 4 + 1] = b8(FB[o]);
      L[o * 4 + 2] = b8(ME[o]);
      L[o * 4 + 3] = b8(0.5 + 0.35 * G1[gi] + 0.25 * G2[gi]);
    }
  return L;
}

export const WD_HI = { w: HW, h: HH };
export function bakeJob(j) {
  return j === 0 || j === 1 ? openWing(j) : j === 2 || j === 3 ? { lo: foldedWing(j - 2) } : { lo: [fineTile()] };
}
const JOBS = WD_CHEAP ? [0, 1, 2, 3] : [0, 1, 2, 3, 4];

const inWorker = typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope;
if (inWorker && /\/wing-detail\.js(?:\?|$)/.test(self.location?.href || ''))
  self.onmessage = (e) => {
    try {
      const out = e.data.map((j) => [j, bakeJob(j)]);
      self.postMessage(
        { out },
        out.flatMap(([, r]) => [...r.lo, ...(r.hi ? [r.hi] : [])].map((a) => a.buffer)),
      );
    } catch (err) {
      self.postMessage({ err: String((err && err.stack) || err) });
    }
  };
let pending = null;
function startBake() {
  if (pending) return pending;
  if (typeof Worker === 'undefined' || typeof document === 'undefined') return (pending = Promise.resolve(null));
  const groups = WD_CHEAP
    ? [
        [0, 2],
        [1, 3],
      ]
    : [[0], [1], [2, 4], [3]];
  const ws = [];
  pending = Promise.all(
    groups.map(
      (g) =>
        new Promise((ok, no) => {
          let w;
          try {
            w = new Worker(new URL(import.meta.url), { type: 'module' });
          } catch (err) {
            ok(null);
            return;
          }
          ws.push(w);
          w.onmessage = (e) => {
            w.terminate();
            if (e.data.err) no(new Error('wing detail: bake failed: ' + e.data.err));
            else ok(e.data.out);
          };
          w.onerror = (e) => {
            e.preventDefault?.();
            w.terminate();
            ok(null);
          };
          w.postMessage(g);
        }),
    ),
  ).then((r) =>
    r.every(Boolean)
      ? Object.fromEntries(r.flat())
      : (console.warn('wing detail: workers unavailable, baking inline'), null),
  );
  pending.catch(() => {
    for (const w of ws) w.terminate();
  });
  return pending;
}

export async function addWingDetail(T) {
  if (!T || T.w !== W || T.h !== H || T.layers.length !== WD_BASE)
    throw new Error('wing detail: unexpected tissue layout');
  const t0 = performance.now();
  const J = (await startBake()) || Object.fromEntries(JOBS.map((j) => [j, bakeJob(j)]));
  pending = null;
  const layers = T.layers.slice();
  for (let i = 0; i < 2; i++) layers.push(J[0].lo[i], J[1].lo[i]);
  for (let i = 0; i < 2; i++) layers.push(J[2].lo[i], J[3].lo[i]);
  if (!WD_CHEAP) layers.push(J[4].lo[0]);
  return { ...T, layers, detail: { w: HW, h: HH, layers: [J[0].hi, J[1].hi] }, detailMs: performance.now() - t0 };
}
export function wingDetailTex(makeTex, dev, T) {
  if (!T.detail) throw new Error('wing detail: tissue carries no detail layers');
  return makeTex(dev, T.detail.w, T.detail.h, T.detail.layers, 'rgba8unorm');
}

export const WD_LOOK = {
  gain: 1.0,
  vein: 1.2,
  fibre: 1.1,
  mottle: 1.0,
  relief: 1.0,
  scar: 1.0,
  dust: 1.0,
  sheen: 1.0,
  fine: 1.0,
  fold: 0.8,
  oldVein: 0.3,
  pale: 0.0,
  frontVein: 0.5,
};
const f = (x) => Number(x).toFixed(3);
export function wdShader(Lk = WD_LOOK) {
  const b = WD_BASE,
    fine = !WD_CHEAP;
  return {
    head: `
@in texA c_wdet;
${fine ? '@in smp skinSamp;' : ''}
${nickWGSL()}
const wdG = ${f(Lk.gain)};
const wdVein = ${f(Lk.vein)} * wdG; const wdFib = ${f(Lk.fibre)} * wdG; const wdMot = ${f(Lk.mottle)} * wdG; const wdRel = ${f(Lk.relief)} * wdG;
const wdScar = ${f(Lk.scar)} * wdG; const wdDust = ${f(Lk.dust)} * wdG; const wdSheen = ${f(Lk.sheen)} * wdG; const wdFine = ${f(Lk.fine)} * wdG;
const wdFold = ${f(Lk.fold)} * wdG; const wdOld = ${f(Lk.oldVein)}; const wdPale = ${f(Lk.pale)}; const wdFrontV = ${f(Lk.frontVein)};
`,
    sample: `
  let wdOpen = 1.0 - smoothstep(0.45, 0.9, c_u.ch.y);
  let wdShut = smoothstep(0.45, 0.9, c_u.ch.y) * select(1.0, 0.0, i.s1.y > 3.5);
  let wdBig = i.s1.y > 2.5 && i.s1.y < 3.5; let wdLead = i.s1.y > 3.5;
  let wdHi = textureSampleGrad(c_wdet, skinSampClamp, i.s0.xy, side, ux * 0.6, uy * 0.6);
  if (hem) { if (c_wdGap(i.s0.z, i.s1.y, i.s0.w)) { discard; } }
  else if (wdHi.a > 0.5 + 0.6 * smoothstep(2.5, 4.5, lod)) { discard; }
  var wdA = vec4f(0.502, 0.502, 0.502, 0.0); var wdB = vec4f(0.0, 0.3, 0.0, 0.502);
  if (wdOpen > 0.0) {
    wdA = textureSampleGrad(c_tis, skinSampClamp, i.s0.xy, side + ${b}, gx, gy);
    ${fine ? `wdB = textureSampleGrad(c_tis, skinSampClamp, i.s0.xy, side + ${b + 2}, gx, gy);` : ''}
  }
  let wdPid = clamp(floor(i.s1.y + 0.5), 0.0, 3.0);
  let wdFu = select(i.s0.w, clamp((i.s0.w - 0.5) * 2.0, 0.0, 1.0), wdBig);
  let wdFs = select(1.0, 2.0, wdBig);
  var wdF = vec4f(0.502); var wdH = vec4f(0.0, 0.0, 0.0, 0.6);
  if (wdShut > 0.0) {
    let fuv = vec2f(i.s1.x, (wdPid + clamp(wdFu, 0.03, 0.97)) * 0.25);
    let fgx = vec2f(qv.x, qu.x * 0.25 * wdFs) * 0.8; let fgy = vec2f(qv.y, qu.y * 0.25 * wdFs) * 0.8;
    wdF = textureSampleGrad(c_tis, skinSampClamp, fuv, side + ${b + 4}, fgx, fgy);
    ${fine ? `wdH = textureSampleGrad(c_tis, skinSampClamp, fuv, side + ${b + 6}, fgx, fgy);` : ''}
  }
  var wdM = vec4f(0.0, 0.0, 0.0, 0.502);
${
  fine
    ? `  {
    let sc = vec2f(select(2.6, 2.2, wdBig), select(1.5, 3.0, wdBig) * mix(1.0, 0.5, wdShut));
    let muv = vec2f(i.s1.x, i.s0.w) * sc + vec2f(i.s1.y * 0.37 + i.s0.z * 0.61, i.s1.y * 0.71);
    wdM = textureSampleGrad(c_tis, skinSamp, muv, ${b + 8}, vec2f(qv.x, qu.x) * sc * 0.8, vec2f(qv.y, qu.y) * sc * 0.8);
  }`
    : ''
}
`,
    normal: `
  //
  let wdKeep = select(1.0, 0.0, hem);
  let wdO = wdOpen * wdKeep; let wdS = wdShut * wdKeep;
  let wdTn = (wdA.xy - 0.502) * 2.0;
  var wdN = (c_wdir(t0a) * wdTn.x + c_wdir(b0a) * wdTn.y) * (0.8 * wdRel * wdO * (0.7 + 0.8 * slack)) * flip;
  let wdFn = (wdF.xy - 0.502) * 2.0;
  wdN += (Tv * wdFn.x + Tu * wdFn.y) * (1.0 * wdFold * wdS);
  wdN /= max(1.0, length(wdN) / 0.6);
  dn += wdN;
  //
  let wdFr = max(smoothstep(0.1, 0.7, g.y) * select(1.0, 0.5, under), c_wLIT * smoothstep(-0.17, 0.15, dot(g, SUN)) * select(1.0, 0.6, under)) * (1.0 - fold);
  let wdVk = mix(1.0, wdFrontV, wdFr);
`,
    trans: `
  let wdBoost = 1.0 + 0.4 * clamp(lod + ${HS > 1 ? '0.5' : '-0.5'}, 0.0, 3.0);
  let wdV0 = clamp(wdHi.r * wdBoost * wdVein, 0.0, 1.0) * wdO;

  let wdV = wdV0 * wdVk * mix(1.0, 0.7 + 0.3 * smoothstep(0.3, 1.0, wdV0), wdFr);
  let wdFi = clamp(wdHi.g * wdBoost * wdFib, 0.0, 1.0) * wdO;
  let wdSl = clamp(wdHi.b * wdBoost * wdScar, 0.0, 1.0) * wdO;
  let wdMo = (wdA.b - 0.502) * 2.0 * wdMot * wdO; let wdDu = clamp(wdA.a * wdDust, 0.0, 1.0) * wdO;
  let wdTh = wdB.r * wdScar * wdO; let wdCl = wdB.b * wdScar * wdO; let wdHt = (wdB.a - 0.502) * 2.0 * wdO;
  let wdCr = wdM.r * wdFine * (clamp(wdB.g + 0.6 * slack, 0.0, 1.0) * wdO + 0.35 * wdS);
  let wdMf = wdM.g * wdFine * wdO * (0.4 + 0.6 * wdB.g); let wdMm = wdM.b * wdFine * wdO * wdB.g * wdVk;
  let wdGr = (wdM.a - 0.502) * 2.0 * wdFine * (wdO + wdS);
  var wdT = exp(-vec3f(0.32, 0.42, 0.48) * wdMo);
  wdT *= exp(-vec3f(0.95, 2.0, 2.1) * wdV);
  wdT *= exp(-vec3f(0.55, 0.8, 0.85) * wdFi);
  wdT *= exp(-vec3f(0.15, 0.25, 0.27) * wdMm) * (1.0 - 0.12 * wdMf) * (1.0 - 0.15 * wdCr * wdO) * (1.0 + 0.12 * wdGr);
  wdT *= 1.0 - 0.3 * wdCl - 0.4 * wdSl;
  wdT *= 1.0 + vec3f(0.5, 0.7, 0.8) * wdTh;
  wdT *= (1.0 - 0.12 * wdHt) * (1.0 - 0.15 * wdDu);
  tr *= wdT * mix(1.0, 1.12, wdO);
`,
    albedo: `
  let wdL0 = normalize(vec3f(SUN.x, 0.0, SUN.z) * 0.8 + vec3f(0.0, 0.9, 0.0) + F.right.xyz * 0.35);
  let wdLt = c_wdir(wdL0 - g * dot(wdL0, g) * 0.7);
  let wdSh = clamp(dot(wdN, wdLt) * 1.3, -0.4, 0.4);
  let wdTop = select(1.0, 0.6, under);
  var wdR = exp(-vec3f(0.45, 0.52, 0.56) * wdMo);

  wdR *= mix(vec3f(1.0), mix(vec3f(0.68, 0.55, 0.55), vec3f(1.75, 1.35, 1.3), wdPale), wdV);
  wdR *= 1.0 + mix(-0.25, 0.45, wdPale) * wdFi - 0.1 * wdMf;
  wdR *= 1.0 - 0.2 * wdCr * wdO + 0.12 * wdGr * wdO - 0.2 * wdMm;
  wdR = mix(wdR, vec3f(1.6, 1.62, 1.7), clamp(wdCl * 0.6 + wdSl * 0.8, 0.0, 1.0));
  alb *= wdR;

  alb /= 1.0 - 0.3 * vein * (1.0 - wdVk);
  let wdFh = (wdF.z - 0.502) * 2.0 * wdS; let wdFm = (wdF.w - 0.502) * 2.0 * wdS * wdFold;
  let wdFv = wdH.r * wdS * wdFold; let wdFd = wdH.g * wdS * wdDust; let wdFc = wdH.b * wdS * wdScar; let wdFg = wdH.a;
  var wdQ = exp(-vec3f(0.4, 0.48, 0.52) * wdFm);
  wdQ *= clamp(1.0 + 0.6 * wdFh * wdFold, 0.6, 1.35);
  wdQ *= mix(vec3f(1.0), vec3f(0.62, 0.52, 0.52), wdFv);
  wdQ = mix(wdQ, vec3f(1.6, 1.65, 1.75), wdFc * 0.7);
  wdQ *= 1.0 + (0.15 * wdGr + 0.2 * wdCr) * wdS;
  alb *= wdQ;
`,
    mat: `
  m.albedo *= 1.0 + wdSh * 0.8;
  let wdD = clamp(wdDu * wdTop + wdFd, 0.0, 1.0);
  let wdAsh = vec3f(c_wl(m.albedo)) * vec3f(1.08, 1.0, 0.92) * 2.2 + vec3f(0.004);
  m.albedo = mix(m.albedo, wdAsh, wdD * mix(0.35, 0.55, wdS));
  m.occ *= 1.0 - 0.2 * clamp(-wdFh, 0.0, 1.0);

  let wdGl = clamp((0.7 - 0.3 * wdMo - 0.4 * wdB.g) * wdO + (0.4 + 0.9 * wdFg) * wdS, 0.0, 1.3) * (1.0 - 0.8 * wdD) * (1.0 - 0.7 * max(max(wdCl, wdSl), wdFc)) * (1.0 - 0.4 * wdFi) * wdSheen;
  m.rough = clamp(m.rough + 0.06 * (0.5 - wdGl) * wdO - 0.1 * wdGl * wdS + 0.2 * wdD, 0.34, 0.95);
  m.spec = m.spec * (1.0 + 0.6 * (wdGl - 0.5) * wdO) + 0.01 * wdGl * wdS;
`,
    post: `
  var so = shadeSurface(w, m, clipMotion(i.c0, i.c1));

  var wdP = vec3f(1.0);
  if (wdO > 0.0) {
    let ed = select(min(i.s0.w, 1.0 - i.s0.w), min(1.0 - i.s0.w, i.s1.x * 1.2 + 0.05), wdBig);
    let mid = select(smoothstep(0.0, 0.3, ed) * smoothstep(0.05, 0.4, i.s1.x), 0.6, wdLead);
    let front = max(topv, lit);
    wdP = mix(vec3f(0.9, 0.87, 0.86), vec3f(1.07, 1.04, 1.0), mid);
    wdP *= exp(-vec3f(0.12, 0.15, 0.17) * wdMo * (1.0 + front));
    let back = mix(vec3f(1.0), vec3f(0.74, 0.58, 0.56), wdV) * (1.0 - 0.2 * wdFi) * (1.0 - 0.06 * wdCr);
    let refl = mix(vec3f(1.0), mix(vec3f(0.8, 0.66, 0.66), vec3f(1.4, 1.22, 1.2), wdPale), wdV) * (1.0 + mix(-0.16, 0.25, wdPale) * wdFi) * (1.0 + 0.3 * wdSl + 0.15 * wdCl - 0.1 * wdCr);
    wdP *= mix(back, refl, front) * 1.04;
    wdP *= 1.0 + 0.3 * wdSh;
    wdP = mix(vec3f(1.0), wdP, wdO * min(wdG, 1.5));
  }
  wdP *= 1.0 + wdS * wdFold * (0.4 * wdSh + 0.2 * wdFh - 0.16 * wdFm - 0.15 * wdFv + 0.2 * wdFc - 0.06);
  so.c = vec4f(so.c.rgb * max(wdP, vec3f(0.3)), so.c.a);
  return so;`,
  };
}
export const WD = inWorker ? null : wdShader();
