//
//
//
import { clamp, smooth, lerp, rng, noise, fbm, hash, TAU } from './kit.js';

export class Field {
  constructor(w, h, cell = 0.002) {
    this.w = w;
    this.h = h;
    this.cell = cell;
    this.nx = Math.ceil(w / cell) + 1;
    this.ny = Math.ceil(h / cell) + 1;
    this.H = new Float32Array(this.nx * this.ny);
    this.C = new Float32Array(this.nx * this.ny);
  }
  /*                                             */
  splat(x0, y0, x1, y1, f) {
    const c = this.cell,
      i0 = Math.max(0, Math.floor(x0 / c)),
      i1 = Math.min(this.nx - 1, Math.ceil(x1 / c)),
      j0 = Math.max(0, Math.floor(y0 / c)),
      j1 = Math.min(this.ny - 1, Math.ceil(y1 / c));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const r = f(i * c, j * c);
        if (!r) continue;
        const k = j * this.nx + i;
        this.H[k] += r;
      }
  }
  fill(f) {
    for (let j = 0; j < this.ny; j++)
      for (let i = 0; i < this.nx; i++) this.H[j * this.nx + i] += f(i * this.cell, j * this.cell);
  }
  /*                                                                                                        */
  crease(x, y, a, L, wd, amp, o = {}) {
    const dx = Math.cos(a),
      dy = Math.sin(a),
      bend = o.bend || 0,
      pad = wd * 3 + Math.abs(bend) * L;
    const ex = x + dx * L,
      ey = y + dy * L,
      both = o.both,
      sharp = o.sharp ?? 0.5;
    this.splat(Math.min(x, ex) - pad, Math.min(y, ey) - pad, Math.max(x, ex) + pad, Math.max(y, ey) + pad, (px, py) => {
      const rx = px - x,
        ry = py - y,
        t = (rx * dx + ry * dy) / L;
      if (t <= -0.05 || t >= 1) return 0;
      const tt = clamp(t),
        off = rx * -dy + ry * dx - bend * L * Math.sin(Math.PI * tt) * 0.5;
      const w = wd * (both ? 0.7 + 0.3 * Math.sin(Math.PI * tt) : 1 - 0.55 * tt),
        d = off / w;
      if (d > 3 || d < -3) return 0;
      const env = both ? Math.sin(Math.PI * tt) ** 0.8 : smooth(-0.05, 0.12, t) * (1 - tt) ** 1.2;
      //
      const core = lerp(Math.exp(-d * d), Math.exp(-Math.abs(d) * 1.6), sharp);
      return amp * env * (core - 0.35 * Math.exp(-((Math.abs(d) - 1.7) ** 2) * 1.5));
    });
  }
  /*                                      */
  tuft(x, y, r, depth, R, spokes = 5, reach = 3) {
    this.splat(x - r * 3, y - r * 3, x + r * 3, y + r * 3, (px, py) => {
      const d = Math.hypot(px - x, py - y) / r;
      return d > 3 ? 0 : -depth * (Math.exp(-d * d * 1.4) * 0.55 + (1 - d / 3) ** 2 * 0.6);
    });
    const a0 = R() * TAU;
    for (let k = 0; k < spokes; k++) {
      const a = a0 + ((k + R() * 0.7) / spokes) * TAU;
      this.crease(
        x + Math.cos(a) * r * 0.5,
        y + Math.sin(a) * r * 0.5,
        a,
        r * reach * (0.6 + R() * 0.9),
        r * 0.6,
        -depth * (0.3 + R() * 0.35),
        { sharp: 0.6, bend: (R() - 0.5) * 0.3 },
      );
    }
  }
  /*                                                                               */
  puckers(x0, y0, x1, y1, s, R, o = {}) {
    const L = Math.hypot(x1 - x0, y1 - y0),
      a = Math.atan2(y1 - y0, x1 - x0),
      dx = Math.cos(a),
      dy = Math.sin(a),
      gap = o.gap || 0.022,
      seed = (R() * 1000) | 0;
    for (let t = gap * R(); t < L; t += gap * (0.6 + R() * 0.9)) {
      const gate = smooth(0.3, 0.65, noise(t * 9, 0.5, seed));
      if (gate < 0.1) continue;
      const ang = a + (s * Math.PI) / 2 + (R() - 0.5) * (o.lean ?? 0.7);
      this.crease(
        x0 + dx * t,
        y0 + dy * t,
        ang,
        (o.len || 0.04) * (0.5 + R()),
        o.wd || 0.0045,
        (o.amp || 0.0025) * gate * (0.5 + R() * 0.8) * (R() < 0.7 ? -1 : 1),
        { sharp: o.sharp ?? 0.7, bend: (R() - 0.5) * 0.3 },
      );
    }
  }
  at(x, y, A = this.H) {
    const fx = clamp(x / this.cell, 0, this.nx - 1.001),
      fy = clamp(y / this.cell, 0, this.ny - 1.001),
      i = fx | 0,
      j = fy | 0,
      u = fx - i,
      v = fy - j,
      k = j * this.nx + i,
      n = this.nx;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + n] * (1 - u) + A[k + n + 1] * u) * v;
  }
  blur(rad) {
    const { nx, ny } = this,
      r = Math.max(1, Math.round(rad / this.cell)),
      A = Float32Array.from(this.H),
      B = new Float32Array(A.length),
      S = new Float64Array(nx);
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < ny; j++) {
        let s = 0;
        const o = j * nx;
        for (let i = -r; i <= r; i++) s += A[o + clamp(i, 0, nx - 1)];
        for (let i = 0; i < nx; i++) {
          B[o + i] = s / (2 * r + 1);
          s += A[o + Math.min(nx - 1, i + r + 1)] - A[o + Math.max(0, i - r)];
        }
      }
      S.fill(0);
      for (let j = -r; j <= r; j++) {
        const o = clamp(j, 0, ny - 1) * nx;
        for (let i = 0; i < nx; i++) S[i] += B[o + i];
      }
      for (let j = 0; j < ny; j++) {
        const o = j * nx,
          p = Math.min(ny - 1, j + r + 1) * nx,
          q = Math.max(0, j - r) * nx,
          w = 2 * r + 1;
        for (let i = 0; i < nx; i++) {
          A[o + i] = S[i] / w;
          S[i] += B[p + i] - B[q + i];
        }
      }
    }
    return A;
  }
  /*                                                                                                  */
  bake(L, o = {}) {
    const { nx, ny, cell, H } = this,
      b1 = this.blur(o.r1 || 0.008),
      b2 = this.blur(o.r2 || 0.03),
      k = o.k || 90;
    this.AO = new Float32Array(nx * ny);
    this.SH = new Float32Array(nx * ny);
    for (let i = 0; i < nx * ny; i++) {
      const d = (b1[i] - H[i]) * 1.0 + (b2[i] - H[i]) * 0.6;
      this.AO[i] = clamp(1 - Math.max(0, d) * k, 0.35, 1);
      this.C[i] = d;
    }
    if (L && L[2] > 0.03) {
      const hl = Math.hypot(L[0], L[1]) || 1e-6,
        sx = L[0] / hl,
        sy = L[1] / hl,
        rise = (L[2] / hl) * cell,
        steps = Math.min(24, Math.ceil(0.012 / Math.max(rise, 1e-5)));
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const h0 = H[j * nx + i];
          let occ = 0;
          for (let s = 1; s <= steps; s++) {
            const x = Math.round(i + sx * s),
              y = Math.round(j + sy * s);
            if (x < 0 || y < 0 || x >= nx || y >= ny) break;
            const over = H[y * nx + x] - (h0 + rise * s);
            if (over > occ) occ = over;
          }
          this.SH[j * nx + i] = clamp(occ / 0.0015);
        }
    }
  }
}

/* 
                                                                                                                  
                            
 */
export function dimple(Fd, x, y, r, depth, R, o = {}) {
  const a = o.a ?? R() * TAU,
    ca = Math.cos(a),
    sa = Math.sin(a),
    e = o.e ?? 1.2 + R() * 0.9;
  const lop = 0.7 + R() * 0.6,
    p3 = R() * TAU,
    wob = 0.1 + R() * 0.12,
    E = (r * 2.8 * e * Math.max(lop, 1 / lop)) / (1 - wob);
  Fd.splat(x - E, y - E, x + E, y + E, (px, py) => {
    const rx = px - x,
      ry = py - y;
    let u = (rx * ca + ry * sa) / (r * e);
    const v = (ry * ca - rx * sa) / r;
    u *= u > 0 ? lop : 1 / lop;
    let d = Math.hypot(u, v);
    if (d > 3.7) return 0;
    d *= 1 + wob * Math.sin(3 * Math.atan2(v, u) + p3);
    if (d > 2.8) return 0;
    return -depth * (0.35 * Math.exp(-d * d * 1.3) + 0.65 * Math.exp(-d * d * 0.45)) * (1 - smooth(1.9, 2.8, d));
  });
}

/* 
                                                                                                               
                                                                                                                  
 */
export function tension(Fd, x, y, a, L, wd, amp, R, o = {}) {
  const dx = Math.cos(a),
    dy = Math.sin(a),
    ex = x + dx * L,
    ey = y + dy * L,
    sk = o.side ?? (R() < 0.5 ? 1 : -1);
  const bend = (o.bend ?? (R() - 0.5) * 0.1) * L,
    kink = (R() - 0.5) * 0.07 * L,
    kt = 0.3 + R() * 0.4,
    s = (R() * 999) | 0;
  const rise = o.rise ?? 0.2,
    fall = o.fall ?? 0.6,
    steep = o.steep ?? 0.6,
    trough = o.trough ?? 0.45,
    reach = o.reach ?? 3.6;
  const pad = wd * reach * 1.4 + Math.abs(bend) + Math.abs(kink) + 0.01;
  const T = (Fd.T ||= new Float32Array(Fd.H.length)),
    c = Fd.cell;
  const i0 = Math.max(0, Math.floor((Math.min(x, ex) - pad) / c)),
    i1 = Math.min(Fd.nx - 1, Math.ceil((Math.max(x, ex) + pad) / c));
  const j0 = Math.max(0, Math.floor((Math.min(y, ey) - pad) / c)),
    j1 = Math.min(Fd.ny - 1, Math.ceil((Math.max(y, ey) + pad) / c));
  //
  const nT = 64,
    MID = new Float32Array(nT + 1),
    ENV = new Float32Array(nT + 1);
  for (let k = 0; k <= nT; k++) {
    const t = k / nT;
    MID[k] =
      bend * Math.sin(Math.PI * t) +
      kink * (t < kt ? t / kt : (1 - t) / (1 - kt)) +
      (noise(t * L * 12, 3.5, s) - 0.5) * 0.007;
    ENV[k] = smooth(0, rise, t) * (1 - smooth(1 - fall, 1, t)) ** 1.1 * (0.65 + 0.65 * noise(t * L * 8, 0.5, s));
  }
  (Fd.lines ||= []).push({ x, y, dx, dy, L, at: (t) => MID[Math.round(clamp(t) * nT)], wd, steep, sk });
  const far = steep + 1.8;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const rx = i * c - x,
        ry = j * c - y,
        t = (rx * dx + ry * dy) / L;
      if (t <= 0 || t >= 1) continue;
      const ft = t * nT,
        q = Math.min(nT - 1, ft | 0),
        w = ft - q,
        env = ENV[q] + (ENV[q + 1] - ENV[q]) * w;
      const off = ((rx * -dy + ry * dx - (MID[q] + (MID[q + 1] - MID[q]) * w)) * sk) / (wd * (0.7 + 0.7 * t));
      if (off > reach || off < -far) continue;
      let v,
        sh = 0;
      if (off >= 0) {
        const k = 1 - off / reach;
        v = k * k * (1.3 - 0.3 * k);
      } else {
        const k = -off;
        if (k < steep) {
          const u = k / steep;
          v = 1 - (1 + trough) * u * (0.5 + u * (1.5 - u));
          sh = u * u;
        } else {
          const u = smooth(steep, far, k);
          v = -trough * (1 - u);
          sh = 1 - smooth(steep, steep + 1.1, k);
        }
      }
      const id = j * Fd.nx + i;
      Fd.H[id] += amp * env * v;
      T[id] = Math.max(T[id], sh * env * Math.min(1, amp / 0.006));
    }
}

/* 
                                                                                                                 
                                                                                                        
 */
export function ambient(Fd, fill, o = {}) {
  const { nx, ny, cell, H } = Fd,
    out = new Float32Array(nx * ny),
    fl = Math.hypot(fill[0], fill[1]) || 1,
    fx = fill[0] / fl,
    fy = fill[1] / fl;
  const D = [
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
      [0, -1],
      [1, -1],
    ],
    S = [1, 2, 3, 5, 8, 12, 17];
  const kOcc = o.occ ?? 1.6,
    kDir = o.dir ?? 1.0;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const id = j * nx + i,
        h0 = H[id];
      let occ = 0,
        dirOcc = 0;
      for (let d = 0; d < 8; d++) {
        const [ax, ay] = D[d],
          l = cell * Math.hypot(ax, ay);
        let m = 0;
        for (let s = 0; s < S.length; s++) {
          const x = i + ax * S[s],
            y = j + ay * S[s];
          if (x < 0 || y < 0 || x >= nx || y >= ny) break;
          const g = (H[y * nx + x] - h0) / (l * S[s]);
          if (g > m) m = g;
        }
        const v = m / Math.sqrt(1 + m * m);
        occ += v;
        const w = (ax * fx + ay * fy) / Math.hypot(ax, ay);
        if (w > 0) dirOcc += v * w;
      }
      const gx = (H[id + (i < nx - 1 ? 1 : 0)] - H[id - (i ? 1 : 0)]) / (2 * cell),
        gy = (H[id + (j < ny - 1 ? nx : 0)] - H[id - (j ? nx : 0)]) / (2 * cell);
      //
      out[id] = (kOcc * occ) / 8 + kDir * (gx * fx + gy * fy) + 0.25 * kDir * dirOcc;
    }
  return out;
}

/*                                                                                         */
export function facet(Fd, x, y, a, L, wd, amp, R) {
  const dx = Math.cos(a),
    dy = Math.sin(a),
    ex = x + dx * L,
    ey = y + dy * L,
    pad = wd * 3,
    sk = R() < 0.5 ? 1 : -1,
    kink = (R() - 0.5) * 0.12 * L,
    kt = 0.3 + R() * 0.4;
  Fd.splat(Math.min(x, ex) - pad, Math.min(y, ey) - pad, Math.max(x, ex) + pad, Math.max(y, ey) + pad, (px, py) => {
    const rx = px - x,
      ry = py - y,
      t = (rx * dx + ry * dy) / L;
    if (t <= 0 || t >= 1) return 0;
    const off = (rx * -dy + ry * dx - kink * (t < kt ? t / kt : (1 - t) / (1 - kt))) * sk;
    const d = off > 0 ? off / (wd * 2.2) : -off / (wd * 0.7);
    if (d >= 1) return 0;
    const env = Math.min(1, t * 4, (1 - t) * 3);
    return amp * env * (1 - d) ** 1.3;
  });
}

/* 
                                                                                                                    
                                                                          
 */
export function adaptGrid(K, name, A, B, f, H, out, tol = 0.0004, depth = 1, mask = null) {
  const g = K.g(name),
    cache = new Map(),
    base = g.I.length,
    M = 1 << depth;
  const na = A.length - 1,
    nb = B.length - 1,
    W = na * M,
    Hh = nb * M;
  const X = (i) => {
    const k = Math.min(na - 1, Math.floor(i / M));
    return A[k] + ((A[k + 1] - A[k]) * (i - k * M)) / M;
  };
  const Y = (j) => {
    const k = Math.min(nb - 1, Math.floor(j / M));
    return B[k] + ((B[k + 1] - B[k]) * (j - k * M)) / M;
  };
  const XS = Float64Array.from({ length: W + 1 }, (_, i) => X(i)),
    YS = Float64Array.from({ length: Hh + 1 }, (_, j) => Y(j));
  const HC = new Float32Array((W + 1) * (Hh + 1)).fill(NaN);
  const h = (i, j) => {
    const k = j * (W + 1) + i;
    let v = HC[k];
    if (v !== v) v = HC[k] = H(XS[i], YS[j]);
    return v;
  };
  const V = (i, j) => {
    const k = j * (W + 1) + i;
    let v = cache.get(k);
    if (v === undefined) {
      const r = f(XS[i], YS[j]);
      v = K.v(g, r[0], r[1], r[2], r[3], r[4], r[5]);
      cache.set(k, v);
    }
    return v;
  };
  const err = (i, j, s) => {
    const m = s >> 1,
      a = h(i, j),
      b = h(i + s, j),
      c = h(i + s, j + s),
      d = h(i, j + s);
    let e = Math.max(
      Math.abs(h(i + m, j + m) - (a + c) / 2),
      Math.abs(h(i + m, j) - (a + b) / 2),
      Math.abs(h(i + s, j + m) - (b + c) / 2),
      Math.abs(h(i + m, j + s) - (c + d) / 2),
      Math.abs(h(i, j + m) - (a + d) / 2),
    );
    if (s > 2 && e <= tol) {
      const q = s >> 2;
      e = Math.max(
        e,
        Math.abs(h(i + q, j + q) - (a * 3 + c) / 4),
        Math.abs(h(i + 3 * q, j + q) - (b * 3 + d) / 4),
        Math.abs(h(i + 3 * q, j + 3 * q) - (c * 3 + a) / 4),
        Math.abs(h(i + q, j + 3 * q) - (d * 3 + b) / 4),
      );
    }
    return e;
  };
  //
  const Z = new Uint8Array(W * Hh);
  const mark = (i, j, s) => {
    for (let y = j; y < j + s; y++) Z.fill(s, y * W + i, y * W + i + s);
  };
  const split = (i, j, s, t) => {
    if (s > 1 && err(i, j, s) > t) {
      const m = s >> 1;
      split(i, j, m, t * 1.3);
      split(i + m, j, m, t * 1.3);
      split(i, j + m, m, t * 1.3);
      split(i + m, j + m, m, t * 1.3);
    } else mark(i, j, s);
  };
  for (let j = 0; j < nb; j++)
    for (let i = 0; i < na; i++) {
      if (i === 0 || j === 0 || i === na - 1 || j === nb - 1) mark(i * M, j * M, M);
      else if (mask) {
        const w = mask((A[i] + A[i + 1]) / 2, (B[j] + B[j + 1]) / 2);
        if (w <= 0.02) mark(i * M, j * M, M);
        else split(i * M, j * M, M, tol / w);
      } else split(i * M, j * M, M, tol);
    }
  //
  if (depth > 1)
    for (let pass = 0; pass < depth; pass++)
      for (let j = 0; j < Hh; j++)
        for (let i = 0; i < W; i++) {
          const s = Z[j * W + i];
          if (s < 4 || i % s || j % s) continue;
          if (i === 0 || j === 0 || i + s === W || j + s === Hh) continue;
          let need = false;
          for (let k = 0; k < s && !need; k++)
            need =
              Z[(j - 1) * W + i + k] * 2 < s ||
              Z[(j + s) * W + i + k] * 2 < s ||
              Z[(j + k) * W + i - 1] * 2 < s ||
              Z[(j + k) * W + i + s] * 2 < s;
          if (need) {
            const m = s >> 1;
            mark(i, j, m);
            mark(i + m, j, m);
            mark(i, j + m, m);
            mark(i + m, j + m, m);
          }
        }
  const at = (i, j) => (i < 0 || j < 0 || i >= W || j >= Hh ? 255 : Z[j * W + i]);
  for (let j = 0; j < Hh; j++)
    for (let i = 0; i < W; i++) {
      const s = Z[j * W + i];
      if (i % s || j % s) continue;
      const a = V(i, j),
        b = V(i + s, j),
        c = V(i + s, j + s),
        d = V(i, j + s);
      const cut = (i0, j0, di, dj, oi, oj) => {
        for (let k = 0; k < s; k++) if (at(i0 + di * k + oi, j0 + dj * k + oj) < s) return true;
        return false;
      };
      const side =
        s > 1
          ? [
              cut(i, j, 1, 0, 0, -1),
              cut(i + s, j, 0, 1, 0, 0),
              cut(i + s, j + s, -1, 0, -1, 0),
              cut(i, j + s, 0, -1, -1, -1),
            ]
          : null;
      if (!side || !(side[0] || side[1] || side[2] || side[3])) {
        if (Math.abs(h(i, j) - h(i + s, j + s)) < Math.abs(h(i + s, j) - h(i, j + s))) g.I.push(a, b, c, a, c, d);
        else g.I.push(a, b, d, b, c, d);
        continue;
      }
      const R = [a],
        run = (i0, j0, di, dj, oi, oj) => {
          let k = Math.min(s, at(i0 + oi, j0 + oj));
          while (k < s) {
            R.push(V(i0 + di * k, j0 + dj * k));
            k += at(i0 + di * k + oi, j0 + dj * k + oj);
          }
        };
      if (side[0]) run(i, j, 1, 0, 0, -1);
      R.push(b);
      if (side[1]) run(i + s, j, 0, 1, 0, 0);
      R.push(c);
      if (side[2]) run(i + s, j + s, -1, 0, -1, 0);
      R.push(d);
      if (side[3]) run(i, j + s, 0, -1, -1, -1);
      const m = V(i + (s >> 1), j + (s >> 1));
      for (let k = 0; k < R.length; k++) g.I.push(m, R[k], R[(k + 1) % R.length]);
    }
  //
  let w = 0;
  const P = g.P;
  for (let t = base; t < g.I.length; t += 3 * 17) {
    const a = g.I[t] * 3,
      b = g.I[t + 1] * 3,
      c = g.I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    w += (uy * vz - uz * vy) * out[0] + (uz * vx - ux * vz) * out[1] + (ux * vy - uy * vx) * out[2];
  }
  if (w < 0)
    for (let t = base; t < g.I.length; t += 3) {
      const q = g.I[t + 1];
      g.I[t + 1] = g.I[t + 2];
      g.I[t + 2] = q;
    }
}

/*                                                                                                                */
export function relief(Fd, L, k = 1) {
  const { nx, ny, cell, H } = Fd,
    out = new Float32Array(nx * ny),
    l = Math.hypot(L[0], L[1], L[2]) || 1,
    lx = L[0] / l,
    ly = L[1] / l,
    lz = L[2] / l;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const id = j * nx + i,
        gx = (H[id + (i < nx - 1 ? 1 : 0)] - H[id - (i ? 1 : 0)]) / (2 * cell),
        gy = (H[id + (j < ny - 1 ? nx : 0)] - H[id - (j ? nx : 0)]) / (2 * cell);
      const d = Math.max(0, (lz - gx * lx - gy * ly) / Math.sqrt(1 + gx * gx + gy * gy));
      out[id] = (k * (lz - d)) / Math.max(lz, 0.3);
    }
  return out;
}

/* 
                                                                                                              
                                                                                                           
 */
export function fold(Fd, x, y, a, L, wd, amp, R, o = {}) {
  const dx = Math.cos(a),
    dy = Math.sin(a),
    ex = x + dx * L,
    ey = y + dy * L,
    sk = o.side ?? (R() < 0.5 ? 1 : -1);
  const bend = (o.bend ?? (R() - 0.5) * 0.16) * L,
    s = (R() * 999) | 0,
    rise = o.rise ?? 0.14,
    trough = o.trough ?? 0.35,
    lean = o.lean ?? 0.85;
  const pad = wd * 4.5 + Math.abs(bend),
    c = Fd.cell,
    T = (Fd.T ||= new Float32Array(Fd.H.length));
  const i0 = Math.max(0, Math.floor((Math.min(x, ex) - pad) / c)),
    i1 = Math.min(Fd.nx - 1, Math.ceil((Math.max(x, ex) + pad) / c));
  const j0 = Math.max(0, Math.floor((Math.min(y, ey) - pad) / c)),
    j1 = Math.min(Fd.ny - 1, Math.ceil((Math.max(y, ey) + pad) / c));
  const nT = 48,
    ENV = new Float32Array(nT + 1);
  for (let k = 0; k <= nT; k++) {
    const t = k / nT;
    ENV[k] = smooth(0, rise, t) * (1 - smooth(0.28, 1, t)) * (0.85 + 0.3 * noise(t * L * 6, 0.5, s));
  }
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const rx = i * c - x,
        ry = j * c - y,
        t = (rx * dx + ry * dy) / L;
      if (t <= 0 || t >= 1) continue;
      const ft = t * nT,
        q = Math.min(nT - 1, ft | 0),
        env = ENV[q] + (ENV[q + 1] - ENV[q]) * (ft - q);
      let d = ((rx * -dy + ry * dx - bend * Math.sin(Math.PI * t) * 0.6) * sk) / (wd * (0.65 + 0.9 * t));
      d /= d < 0 ? lean : 1.25;
      const e = Math.abs(d);
      if (e > 3.2) continue;
      const g = Math.exp(-e * e * 1.1),
        tr = Math.exp(-((e - 1.55) ** 2) * 1.6) * (d < 0 ? 1 : 0.6) * (1 - smooth(2.4, 3.2, e));
      const id = j * Fd.nx + i;
      Fd.H[id] += amp * env * (g - trough * tr);
      T[id] = Math.max(T[id], tr * env * 0.5 * Math.min(1, amp / 0.006));
    }
}
