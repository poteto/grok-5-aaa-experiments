import { rng, hash, clamp, sat, mix, ss } from '../gen/util.js';
export { rng, hash, clamp, sat, mix, ss };

export const wrapi = (i, n) => {
  i %= n;
  return i < 0 ? i + n : i;
};

export function pnoise(nx, ny, seed) {
  nx = Math.max(1, Math.round(nx));
  ny = Math.max(1, Math.round(ny));
  const L = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) L[j * nx + i] = hash(i, j, seed);
  return (u, v) => {
    const x = u * nx,
      y = v * ny;
    let i = Math.floor(x),
      j = Math.floor(y);
    let a = x - i,
      b = y - j;
    a = a * a * (3 - 2 * a);
    b = b * b * (3 - 2 * b);
    i %= nx;
    if (i < 0) i += nx;
    j %= ny;
    if (j < 0) j += ny;
    const i1 = i + 1 === nx ? 0 : i + 1,
      j1 = j + 1 === ny ? 0 : j + 1;
    const p = L[j * nx + i],
      q = L[j * nx + i1],
      r = L[j1 * nx + i],
      s = L[j1 * nx + i1];
    return p + (q - p) * a + (r - p) * b + (p - q - r + s) * a * b;
  };
}
export function pfbm(nx, ny, seed, oct = 4, gain = 0.5) {
  const o = [];
  let w = 1,
    tot = 0;
  for (let k = 0; k < oct; k++) {
    o.push([pnoise(nx << k, ny << k, seed + k * 101), w]);
    tot += w;
    w *= gain;
  }
  return (u, v) => {
    let t = 0;
    for (let k = 0; k < o.length; k++) t += o[k][0](u, v) * o[k][1];
    return t / tot;
  };
}

export function pnoise1(n, seed) {
  n = Math.max(1, Math.round(n));
  const L = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = hash(i, 7, seed);
  return (t) => {
    const x = t * n;
    let i = Math.floor(x);
    let a = x - i;
    a = a * a * (3 - 2 * a);
    i %= n;
    if (i < 0) i += n;
    const p = L[i],
      q = L[i + 1 === n ? 0 : i + 1];
    return p + (q - p) * a;
  };
}

export class Canvas {
  constructor(size, meters, seed, tall = 1) {
    this.n = size;
    this.m = meters;
    this.my = meters * tall;
    this.tall = tall;
    this.px = meters / size;
    this.py = this.my / size;
    this.seed = seed;
    this.R = rng(seed);
    const N = size * size;
    this.h = new Float32Array(N);
    this.c = new Float32Array(N * 3);
    this.r = new Float32Array(N).fill(0.8);
    this.occ = new Float32Array(N).fill(1);
    this.mask = new Float32Array(N);
  }
  field(fn, res = this.n) {
    const n = this.n,
      out = new Float32Array(n * n);
    if (res >= n) {
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out[j * n + i] = fn((i + 0.5) / n, (j + 0.5) / n);
      return out;
    }
    const lo = new Float32Array(res * res);
    for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) lo[j * res + i] = fn(i / res, j / res);
    for (let j = 0; j < n; j++) {
      const y = ((j + 0.5) / n) * res,
        j0 = Math.floor(y),
        b = y - j0,
        A = (j0 % res) * res,
        B = ((j0 + 1) % res) * res;
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n) * res,
          i0 = Math.floor(x),
          a = x - i0,
          i1 = (i0 + 1) % res,
          k = i0 % res;
        out[j * n + i] = (lo[A + k] * (1 - a) + lo[A + i1] * a) * (1 - b) + (lo[B + k] * (1 - a) + lo[B + i1] * a) * b;
      }
    }
    return out;
  }
  idx(i, j) {
    return wrapi(j, this.n) * this.n + wrapi(i, this.n);
  }
  at(x, y) {
    return this.idx(Math.floor(x / this.px), Math.floor(y / this.py));
  }
  fbm(per, pery, seed, oct = 3, res = this.n) {
    return this.field(
      pfbm(Math.max(1, Math.round(per * this.m)), Math.max(1, Math.round(pery * this.my)), seed, oct),
      res,
    );
  }
  stamp(cx, cy, rx, ry, fn) {
    const n = this.n,
      px = this.px,
      py = this.py;
    const i0 = Math.floor((cx - rx) / px),
      i1 = Math.ceil((cx + rx) / px),
      j0 = Math.floor((cy - ry) / py),
      j1 = Math.ceil((cy + ry) / py);
    for (let j = j0; j <= j1; j++) {
      const dy = (j + 0.5) * py - cy,
        row = wrapi(j, n) * n;
      for (let i = i0; i <= i1; i++) fn(row + wrapi(i, n), (i + 0.5) * px - cx, dy);
    }
  }
  paint(k, col, a, g = 1) {
    const c = this.c,
      o = k * 3;
    c[o] += (col[0] * g - c[o]) * a;
    c[o + 1] += (col[1] * g - c[o + 1]) * a;
    c[o + 2] += (col[2] * g - c[o + 2]) * a;
  }
  set(k, r, g, b) {
    const o = k * 3;
    this.c[o] = r;
    this.c[o + 1] = g;
    this.c[o + 2] = b;
  }
}

export const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const scalec = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

export const srgb = (r, g, b) =>
  [r, g, b].map((v) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });

export function blur(src, n, rad, passes = 2) {
  rad = Math.max(1, Math.round(rad));
  if (rad > n / 3) rad = Math.floor(n / 3);
  let a = Float32Array.from(src),
    b = new Float32Array(n * n);
  const inv = 1 / (2 * rad + 1);
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < n; j++) {
      const o = j * n;
      let s = 0;
      for (let i = -rad; i <= rad; i++) s += a[o + wrapi(i, n)];
      for (let i = 0; i < n; i++) {
        b[o + i] = s * inv;
        s += a[o + wrapi(i + rad + 1, n)] - a[o + wrapi(i - rad, n)];
      }
    }
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = -rad; j <= rad; j++) s += b[wrapi(j, n) * n + i];
      for (let j = 0; j < n; j++) {
        a[j * n + i] = s * inv;
        s += b[wrapi(j + rad + 1, n) * n + i] - b[wrapi(j - rad, n) * n + i];
      }
    }
  }
  return a;
}

export function outline(R, rough = 0.25, lobes = 7, jag = 0.08) {
  const M = 64,
    t = new Float32Array(M + 1),
    ph = [],
    am = [];
  for (let k = 0; k < 5; k++) {
    ph.push(R() * 6.283);
    am.push((rough * R.r(0.4, 1)) / (k + 1.3));
  }
  const ctrl = Array.from({ length: lobes }, () => R.r(-1, 1) * rough);
  let w = 0;
  for (let i = 0; i < M; i++) {
    const a = (i / M) * 6.2832;
    let v = 1;
    for (let k = 0; k < 5; k++) v += am[k] * 0.6 * Math.sin(a * (k + 2) + ph[k]);
    const f = (i / M) * lobes,
      q = Math.floor(f),
      u = f - q;
    v += ctrl[q % lobes] * (1 - u) + ctrl[(q + 1) % lobes] * u;
    w = w * 0.5 + R.r(-1, 1) * jag;
    t[i] = Math.max(0.35, v + w);
  }
  t[M] = t[0];
  return (a) => {
    let f = (a / 6.2831853 + 0.5) * M;
    f = f < 0 ? 0 : f > M - 0.001 ? M - 0.001 : f;
    const i = f | 0;
    return t[i] + (t[i + 1] - t[i]) * (f - i);
  };
}

export function flake(C, o) {
  const { cx, cy, rx, ry } = o,
    rot = o.rot || 0,
    cr = Math.cos(rot),
    sr = Math.sin(rot);
  const sh = o.shape || outline(C.R, o.irr ?? 0.2, o.lobes || 7, o.jag ?? 0.05);
  const sq = o.sq || 2,
    thick = o.thick,
    lift = o.lift || 0,
    ld = o.liftDir ?? 1.57,
    lx = Math.cos(ld),
    ly = Math.sin(ld);
  const ext = Math.max(rx, ry) * 1.45 + C.py * 2,
    base = o.base ?? C.h[C.at(cx, cy)];
  const minr = Math.min(rx, ry),
    aa = C.py * 1.1,
    col = o.col,
    ec = o.edgeCol || col,
    rough = o.rough ?? 0.8;
  const shadow = o.shadow ?? 0.25,
    follow = o.follow ?? 0.5,
    ew = o.edgeW ?? 0.18,
    grain = o.grain,
    dome = o.dome || 0;
  const bx = Math.min(ext, (Math.abs(cr) * rx + Math.abs(sr) * ry) * 1.5 + C.px * 2),
    by = Math.min(ext, (Math.abs(sr) * rx + Math.abs(cr) * ry) * 1.5 + C.px * 2);
  C.stamp(cx, cy, bx, by, (k, dx, dy) => {
    const x = (dx * cr + dy * sr) / rx,
      y = (-dx * sr + dy * cr) / ry;
    const d =
      sq === 2 ? Math.sqrt(x * x + y * y) : Math.pow(Math.pow(Math.abs(x), sq) + Math.pow(Math.abs(y), sq), 1 / sq);
    if (d > 1.7) return;
    const e = sh(Math.atan2(y, x)),
      dist = (e - d) * minr;
    const side = sat(0.5 + (0.5 * (x * lx + y * ly)) / e);
    if (dist < -aa) {
      const sw = (thick + lift * side) * 2.5 + aa;
      if (dist > -sw && shadow > 0) {
        const s = 1 + dist / sw;
        C.occ[k] = Math.min(C.occ[k], 1 - shadow * s * s * (0.3 + 0.7 * side));
      }
      return;
    }
    let a = sat(dist / aa + 0.5);
    if (o.clip) {
      a *= o.clip(k);
      if (a <= 0.01) return;
    }
    const inner = sat(dist / minr),
      edge = 1 - ss(0, ew, inner);
    const under = C.h[k];
    const top =
      mix(base, under, follow) + thick + lift * side * side * (0.35 + 0.65 * (1 - inner)) + dome * Math.sqrt(inner);
    const g = grain ? 0.85 + 0.3 * grain[k] : 1;
    const r0 = mix(col[0], ec[0], edge) * g,
      g0 = mix(col[1], ec[1], edge) * g,
      b0 = mix(col[2], ec[2], edge) * g;
    const c = C.c,
      q = k * 3;
    c[q] += (r0 - c[q]) * a;
    c[q + 1] += (g0 - c[q + 1]) * a;
    c[q + 2] += (b0 - c[q + 2]) * a;
    C.h[k] = mix(under, Math.max(top, under + thick * 0.15), a);
    C.r[k] = mix(C.r[k], rough + edge * 0.08, a);
    C.occ[k] = mix(C.occ[k], 1, a);
  });
}

export function lenticel(C, cx, cy, len, th, col, o = {}) {
  const hl = len / 2,
    ht = Math.max(th / 2, C.py * 0.45),
    tilt = o.tilt || 0,
    bow = o.bow || 0,
    depth = o.depth ?? -0.0004;
  const lip = o.lip || 0,
    alpha = o.alpha ?? 1,
    rough = o.rough ?? 0.9,
    pw = o.pw || 0.6,
    aa = C.py;
  const cov = Math.min(1, th / (C.py * 0.9));
  const wob = o.wob || 0,
    ph = C.R() * 6;
  C.stamp(cx, cy, hl + aa * 2, ht * 3 + Math.abs(tilt) * hl + Math.abs(bow) + wob + aa * 2, (k, dx, dy) => {
    const t = dx / hl;
    if (t < -1.1 || t > 1.1) return;
    const prof = Math.pow(Math.max(0, 1 - t * t), pw);
    const y = dy - tilt * dx - bow * (1 - t * t) - (wob ? wob * Math.sin(t * 5 + ph) : 0);
    const hh = ht * prof,
      d = Math.abs(y) - hh;
    const a = sat(0.5 - d / aa) * sat(((1 - Math.abs(t)) * hl) / aa + 0.3) * alpha * cov;
    if (lip && d > 0 && d < ht * 1.8) C.h[k] += lip * Math.sin((Math.PI * d) / (ht * 1.8)) * prof;
    if (a <= 0) return;
    C.paint(k, col, a, o.g || 1);
    C.h[k] += depth * a * (0.4 + 0.6 * prof);
    C.r[k] = mix(C.r[k], rough, a);
  });
}

export function cells(nx, ny, seed, jit = 0.8, aspect = 1) {
  const P = new Float32Array(nx * ny * 2);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      P[(j * nx + i) * 2] = i + 0.5 + (hash(i, j, seed) - 0.5) * jit;
      P[(j * nx + i) * 2 + 1] = j + 0.5 + (hash(i, j, seed + 1) - 0.5) * jit;
    }
  const out = { id: 0, edge: 0, dx: 0, dy: 0, d: 0, id2: 0 };
  const nb = new Float32Array(27 * 3);
  return (u, v) => {
    const x = u * nx,
      y = v * ny,
      ci = Math.floor(x),
      cj = Math.floor(y);
    let best = 1e9,
      bi = 0,
      c = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const gi = ci + i,
          gj = cj + j,
          wi = wrapi(gi, nx),
          wj = wrapi(gj, ny),
          id = wj * nx + wi;
        const dx = P[id * 2] - wi + gi - x,
          dy = (P[id * 2 + 1] - wj + gj - y) * aspect,
          d = dx * dx + dy * dy;
        nb[c * 3] = dx;
        nb[c * 3 + 1] = dy;
        nb[c * 3 + 2] = id;
        if (d < best) {
          best = d;
          bi = c;
        }
        c++;
      }
    const ax = nb[bi * 3],
      ay = nb[bi * 3 + 1];
    let e = 1e9,
      id2 = 0;
    for (let q = 0; q < 9; q++) {
      if (q === bi) continue;
      const bx = nb[q * 3],
        by = nb[q * 3 + 1],
        ex = bx - ax,
        ey = by - ay,
        l = Math.sqrt(ex * ex + ey * ey) || 1;
      const dist = ((ax + bx) * 0.5 * ex + (ay + by) * 0.5 * ey) / l;
      if (dist < e) {
        e = dist;
        id2 = nb[q * 3 + 2];
      }
    }
    out.id = nb[bi * 3 + 2];
    out.edge = e;
    out.dx = -ax;
    out.dy = -ay;
    out.d = Math.sqrt(best);
    out.id2 = id2;
    return out;
  };
}

const toS = new Uint8Array(4097);
for (let i = 0; i <= 4096; i++) {
  const v = i / 4096;
  toS[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
}
const enc = (v) => toS[v <= 0 ? 0 : v >= 1 ? 4096 : (v * 4096 + 0.5) | 0];
const b8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

export function pack(C, o = {}) {
  const n = C.n,
    N = n * n,
    h = C.h,
    px = C.px,
    py = C.py;
  if (o.mean) {
    let s = [0, 0, 0];
    for (let k = 0; k < N; k++) for (let c = 0; c < 3; c++) s[c] += C.c[k * 3 + c];
    const g = s.map((v, c) => Math.pow((o.mean[c] * (o.pre ?? 1.08)) / (v / N), o.meanK ?? 1));
    for (let k = 0; k < N; k++) for (let c = 0; c < 3; c++) C.c[k * 3 + c] *= g[c];
  }
  let lo = 1e9,
    hi = -1e9;
  for (let k = 0; k < N; k++) {
    if (h[k] < lo) lo = h[k];
    if (h[k] > hi) hi = h[k];
  }
  const range = Math.max(hi - lo, 1e-5);
  const r1 = Math.max(1, (o.aoR1 ?? 0.004) / px),
    r2 = Math.max(2, (o.aoR2 ?? 0.02) / px);
  const b1 = blur(h, n, r1),
    b2 = blur(h, n, r2);
  const s1 = o.aoS ?? range * 0.35,
    gain = o.gain ?? 1,
    bake = o.bake ?? 0.25;
  const albedo = new Uint8Array(N * 4),
    normal = new Uint8Array(N * 4);
  let mr = 0,
    mg = 0,
    mb = 0;
  for (let j = 0; j < n; j++) {
    const jm = ((j + n - 1) % n) * n,
      jp = ((j + 1) % n) * n,
      row = j * n;
    for (let i = 0; i < n; i++) {
      const k = row + i,
        im = i === 0 ? n - 1 : i - 1,
        ip = i === n - 1 ? 0 : i + 1;
      const gx = ((h[row + ip] - h[row + im]) / (2 * px)) * gain,
        gy = ((h[jp + i] - h[jm + i]) / (2 * py)) * gain;
      const inv = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      const occ =
        sat((b1[k] - h[k]) / (s1 * 0.5)) * 0.5 +
        sat((b2[k] - h[k]) / s1) * 0.6 +
        (1 - (h[k] - lo) / range) * (o.aoDeep ?? 0.25);
      const cav = clamp((1 - occ) * C.occ[k], 0.08, 1);
      const f = 1 - bake * (1 - cav);
      const r = C.c[k * 3] * f,
        g = C.c[k * 3 + 1] * f,
        b = C.c[k * 3 + 2] * f;
      mr += r;
      mg += g;
      mb += b;
      const q = k * 4;
      albedo[q] = enc(r);
      albedo[q + 1] = enc(g);
      albedo[q + 2] = enc(b);
      albedo[q + 3] = b8(cav);
      normal[q] = b8(0.5 - 0.5 * gx * inv);
      normal[q + 1] = b8(0.5 - 0.5 * gy * inv);
      normal[q + 2] = b8(C.r[k]);
      normal[q + 3] = b8(o.hmap ? o.hmap[k] : (h[k] - lo) / range);
    }
  }
  return { albedo, normal, meters: [C.m, +C.my.toFixed(4)], mean: [mr / N, mg / N, mb / N], depth: range };
}
