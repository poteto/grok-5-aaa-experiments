//

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const sm = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;
export const wrapC = (x, C) => x - C * Math.round(x / C);
export const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
export const noise = (x) => {
  const i = Math.floor(x),
    f = x - i,
    t = f * f * (3 - 2 * f);
  return (hash(i) * (1 - t) + hash(i + 1) * t) * 2 - 1;
};
export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

export function blur(A, w, h, rx, ry = rx) {
  const a = Float32Array.from(A);
  rx = Math.round(rx);
  ry = Math.round(ry);
  if (rx < 1 && ry < 1) return a;
  const b = new Float32Array(A.length),
    acc = new Float32Array(w);
  for (let p = 0; p < 2; p++) {
    if (rx >= 1) {
      const r = Math.min(rx, (w >> 1) - 1),
        k = 1 / (2 * r + 1);
      for (let j = 0; j < h; j++) {
        const o = j * w;
        let s = 0;
        for (let i = -r; i <= r; i++) s += a[o + ((i + w) % w)];
        for (let i = 0; i < w; i++) {
          b[o + i] = s * k;
          let i1 = i + r + 1,
            i0 = i - r;
          if (i1 >= w) i1 -= w;
          if (i0 < 0) i0 += w;
          s += a[o + i1] - a[o + i0];
        }
      }
      a.set(b);
    }
    if (ry >= 1) {
      const r = ry,
        k = 1 / (2 * r + 1),
        row = (j) => (j < 0 ? 0 : j >= h ? h - 1 : j) * w;
      acc.fill(0);
      for (let j = -r; j <= r; j++) {
        const o = row(j);
        for (let i = 0; i < w; i++) acc[i] += a[o + i];
      }
      for (let j = 0; j < h; j++) {
        const o = j * w,
          o1 = row(j + r + 1),
          o0 = row(j - r);
        for (let i = 0; i < w; i++) {
          b[o + i] = acc[i] * k;
          acc[i] += a[o1 + i] - a[o0 + i];
        }
      }
      a.set(b);
    }
  }
  return a;
}

/*                  */
export function half(A, w, h) {
  const W = w >> 1,
    H = h >> 1,
    o = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const k = 2 * y * w + 2 * x;
      o[y * W + x] = 0.25 * (A[k] + A[k + 1] + A[k + w] + A[k + w + 1]);
    }
  return o;
}
/*                                  */
export function twice(A, w, h) {
  const W = w * 2,
    o = new Float32Array(W * h * 2);
  for (let y = 0; y < h * 2; y++) {
    const f = Math.max(0, Math.min(h - 1, (y + 0.5) / 2 - 0.5)),
      y0 = f | 0,
      ty = f - y0,
      r0 = y0 * w,
      r1 = Math.min(h - 1, y0 + 1) * w,
      o0 = y * W;
    for (let x = 0; x < w; x++) {
      const xm = x ? x - 1 : w - 1,
        xp = x < w - 1 ? x + 1 : 0;
      const c = A[r0 + x] + (A[r1 + x] - A[r0 + x]) * ty,
        l = A[r0 + xm] + (A[r1 + xm] - A[r0 + xm]) * ty,
        r = A[r0 + xp] + (A[r1 + xp] - A[r0 + xp]) * ty;
      o[o0 + 2 * x] = c * 0.75 + l * 0.25;
      o[o0 + 2 * x + 1] = c * 0.75 + r * 0.25;
    }
  }
  return o;
}
/*                                                    */
export function wide(A, w, h, rx, ry = rx) {
  if (w < 256 || rx < 6) return blur(A, w, h, rx, ry);
  const q = half(half(A, w, h), w >> 1, h >> 1);
  return twice(twice(blur(q, w >> 2, h >> 2, rx / 4, ry / 4), w >> 2, h >> 2), w >> 1, h >> 1);
}

/*                                                                                          */
export class Sheet {
  constructor(C, v0, v1, w, h, seed = 1) {
    Object.assign(this, { C, v0, v1, w, h, dx: C / w, dy: (v1 - v0) / h, n: w * h, rect: [0, v0, C, v1] });
    this.HI = new Float32Array(this.n);
    this.LO = new Float32Array(this.n);
    this.SUM = new Float32Array(this.n);
    this.R = rng(seed);
    this.seed = seed * 17.1;
    this.paths = [];
  }
  put(k, val) {
    if (val > this.HI[k]) this.HI[k] = val;
    else if (val < this.LO[k]) this.LO[k] = val;
    this.SUM[k] += val;
  }
  field(share = 0.5) {
    const o = new Float32Array(this.n);
    for (let k = 0; k < this.n; k++) o[k] = (1 - share) * (this.HI[k] + this.LO[k]) + share * this.SUM[k];
    return o;
  }
  /*                                                                      */
  path(pts, st = 0.008, wob = 0, smooth = 0.6) {
    const m = pts.length,
      at = (i) => pts[clamp(i, 0, m - 1)],
      P = [];
    for (let i = 0; i < m - 1; i++) {
      const p0 = at(i - 1),
        p1 = at(i),
        p2 = at(i + 1),
        p3 = at(i + 2),
        N = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / st));
      for (let k = 0; k < N; k++) {
        const t = k / N,
          t2 = t * t,
          t3 = t2 * t,
          q = [0, 0];
        for (let c = 0; c < 2; c++) {
          const cr =
            0.5 *
            (2 * p1[c] +
              (p2[c] - p0[c]) * t +
              (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 +
              (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3);
          q[c] = mix(p1[c] + (p2[c] - p1[c]) * t, cr, smooth);
        }
        P.push(q);
      }
    }
    P.push([pts[m - 1][0], pts[m - 1][1]]);
    let L = 0;
    const acc = [0];
    for (let i = 1; i < P.length; i++) {
      L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
      acc.push(L);
    }
    const sd = (this.seed += 7.3);
    const Q = P.map((p, i) => {
      const A = P[Math.max(0, i - 1)],
        B = P[Math.min(P.length - 1, i + 1)],
        l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1,
        ex = (B[0] - A[0]) / l,
        ey = (B[1] - A[1]) / l;
      const q = wob ? wob * noise(acc[i] / 0.14 + sd) : 0;
      return [p[0] - ey * q, p[1] + ex * q, acc[i] / (L || 1), ex, ey];
    });
    Q.L = L;
    Q.sd = sd;
    return Q;
  }
  /*                                                                          */
  along(Q, R, fn) {
    const { w, h, dx, dy, v0 } = this,
      N = Q.length - 1;
    let u0 = 1e9,
      u1 = -1e9,
      y0 = 1e9,
      y1 = -1e9;
    for (const p of Q) {
      if (p[0] < u0) u0 = p[0];
      if (p[0] > u1) u1 = p[0];
      if (p[1] < y0) y0 = p[1];
      if (p[1] > y1) y1 = p[1];
    }
    const j0 = Math.max(0, Math.floor((y0 - R - v0) / dy)),
      j1 = Math.min(h - 1, Math.ceil((y1 + R - v0) / dy));
    const i0 = Math.floor((u0 - R) / dx),
      i1 = Math.ceil((u1 + R) / dx),
      bw = i1 - i0 + 1,
      bh = j1 - j0 + 1;
    if (bh <= 0) return;
    const M = bw * bh;
    if (!this.best || this.best.length < M) {
      this.best = new Float32Array(M);
      this.sg = new Int8Array(M);
      this.ss = new Float32Array(M);
    }
    const { best, sg, ss } = this;
    best.fill(R * R, 0, M);
    sg.fill(0, 0, M);
    const R2 = R * R;
    for (let k = 0; k < N; k++) {
      const A = Q[k],
        B = Q[k + 1],
        ex = B[0] - A[0],
        ey = B[1] - A[1],
        il = 1 / (ex * ex + ey * ey || 1e-12);
      const a0 = Math.max(i0, Math.floor((Math.min(A[0], B[0]) - R) / dx)),
        a1 = Math.min(i1, Math.ceil((Math.max(A[0], B[0]) + R) / dx));
      const b0 = Math.max(j0, Math.floor((Math.min(A[1], B[1]) - R - v0) / dy)),
        b1 = Math.min(j1, Math.ceil((Math.max(A[1], B[1]) + R - v0) / dy));
      //
      const sl = Math.sqrt(1 / il),
        ux = ex / sl,
        uy = ey / sl;
      const turn = (P, S) => {
        const fx = S[0] - P[0],
          fy = S[1] - P[1],
          l = Math.hypot(fx, fy) || 1;
        return Math.abs(ux * fy - uy * fx) / l + (ux * fx + uy * fy < 0 ? 1 : 0);
      };
      const e0 = k ? 0.004 + R * 1.5 * turn(Q[k - 1], A) : 1,
        e1 = k < N - 1 ? 0.004 + R * 1.5 * turn(B, Q[k + 2]) : 1;
      for (let j = b0; j <= b1; j++) {
        const ry = v0 + (j + 0.5) * dy - A[1],
          row = (j - j0) * bw - i0;
        let c0 = a0,
          c1 = a1;
        if (Math.abs(ux) > 0.2) {
          const p = (-e0 - ry * uy) / ux + A[0],
            q = (sl + e1 - ry * uy) / ux + A[0];
          c0 = Math.max(a0, Math.floor(Math.min(p, q) / dx) - 1);
          c1 = Math.min(a1, Math.ceil(Math.max(p, q) / dx) + 1);
        } else {
          const s0 = ry * uy,
            m0 = R * Math.abs(ux) + 0.01;
          if (s0 < -e0 - m0 || s0 > sl + e1 + m0) continue;
        }
        for (let i = c0; i <= c1; i++) {
          const rx = (i + 0.5) * dx - A[0];
          let t = (rx * ex + ry * ey) * il;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const qx = rx - ex * t,
            qy = ry - ey * t,
            d2 = qx * qx + qy * qy,
            o = row + i;
          if (d2 < best[o] && d2 < R2) {
            best[o] = d2;
            sg[o] = ex * qy - ey * qx < 0 ? -1 : 1;
            ss[o] = A[2] + (B[2] - A[2]) * t;
          }
        }
      }
    }
    for (let j = j0; j <= j1; j++) {
      let o = (j - j0) * bw,
        x = ((i0 % w) + w) % w;
      for (let i = 0; i < bw; i++, o++) {
        if (sg[o]) fn(j * w + x, Math.sqrt(best[o]) * sg[o], ss[o]);
        if (++x === w) x = 0;
      }
    }
  }
  /* 
                                                                                                                
                                                                                            
                                                                               
   */
  fold(pts, depth, a, b, c, o = {}) {
    const {
      in0 = 0.3,
      out1 = 0.45,
      wob = 0.002,
      vary = 0.12,
      dip = 0.3,
      soft = 0.5,
      smooth = 1,
      lip = 1,
      keep = true,
    } = o;
    const Q = this.path(pts, 0.012, wob, smooth);
    const flip = (pts[pts.length - 1][0] >= pts[0][0] ? 1 : -1) * lip;
    const up = 1 - dip,
      NV = 64,
      V = new Float32Array(NV + 1);
    for (let i = 0; i <= NV; i++) V[i] = depth * (1 + vary * noise(((i / NV) * Q.L) / 0.12 + Q.sd * 5));
    this.along(Q, Math.max(a + b, c), (k, d0, s) => {
      const env = sm(0, in0, s) * (1 - sm(1 - out1, 1, s));
      if (env <= 0) return;
      const d = (d0 * flip) / (0.75 + 0.25 * env);
      let val;
      if (d < 0) {
        const x = -d;
        if (x < a) {
          const t = x / a;
          val = -dip + (t * (1.25 - 0.25 * t) * (1 - soft) + t * (2 - t) * soft);
        } else {
          const t = (x - a) / b;
          if (t >= 1) return;
          const q = 1 - t;
          val = up * (q * (0.7 + 0.3 * q) * (1 - soft) + q * q * (3 - 2 * q) * soft);
        }
      } else {
        const t = d / c;
        if (t >= 1) return;
        const q = 1 - t;
        val = -dip * q * q * (0.6 + 0.4 * q);
      }
      this.put(k, val * env * V[(s * NV) | 0]);
    });
    if (keep) this.paths.push({ Q, depth, flip, a, b, c });
    return Q;
  }
  /*                                                           */
  crease(x, y, ang, len, depth, wd, bend = 0, into = null) {
    const cx = Math.cos(ang),
      cy = Math.sin(ang),
      nx = -cy,
      ny = cx;
    const Q = this.path(
      [
        [x, y],
        [x + cx * len * 0.5 + nx * bend, y + cy * len * 0.5 + ny * bend],
        [x + cx * len + nx * bend * 0.6, y + cy * len + ny * bend * 0.6],
      ],
      0.012,
      0,
      1,
    );
    this.along(Q, wd * 3.4, (k, d, s) => {
      const e = s < 0.35 ? sm(0, 0.35, s) : 1 - sm(0.35, 1, s);
      if (e <= 0) return;
      const ws = wd * (0.6 + 0.4 * e),
        t = d < 0 ? -d / ws : d / (ws * 1.6);
      let val;
      if (t < 1) val = -1 + (d < 0 ? 1.4 : 1.0) * t * (1.5 - 0.5 * t);
      else {
        const q = clamp(1 - (t - 1) / 2.3);
        val = d < 0 ? 0.4 * q * q * (3 - 2 * q) : 0;
      }
      val *= depth * e;
      if (into) into[k] += val;
      else this.put(k, val);
    });
  }
  /*                                                                             */
  branches(into, per = 2, depth = 0.1, wd = 0.006, len = 0.08) {
    const R = this.R;
    for (const { Q, depth: D, a, b, c, flip } of this.paths) {
      const n = Math.max(1, Math.round((per * Q.L) / 0.25));
      for (let i = 0; i < n; i++) {
        const p = Q[Math.floor((0.15 + (0.6 * (i + R() * 0.7)) / n) * (Q.length - 1))],
          L = len * (0.8 + 0.6 * R());
        const ang = Math.atan2(p[4], p[3]) + (R() - 0.5) * 0.16;
        //
        const off = (i % 2 ? -(a + b * (0.35 + 0.4 * R())) : c * (0.7 + 0.6 * R())) * flip;
        this.crease(
          p[0] - p[4] * off,
          p[1] + p[3] * off,
          ang,
          L,
          D * depth * (0.7 + 0.5 * R()),
          wd * (0.9 + 0.4 * R()),
          (R() - 0.5) * L * 0.1,
          into,
        );
      }
    }
  }
}

/*                                                                              */
export function cavity(H, w, h, dx, dy, r1 = 0.006, r2 = 0.02, s1 = 0.0025, s2 = 0.005) {
  const near = blur(H, w, h, r1 / dx, r1 / dy),
    far = twice(blur(half(H, w, h), w >> 1, h >> 1, r2 / dx / 2, r2 / dy / 2), w >> 1, h >> 1),
    o = new Float32Array(H.length);
  for (let k = 0; k < o.length; k++)
    o[k] = clamp((0.55 * (near[k] - H[k])) / s1 + (0.45 * (far[k] - H[k])) / s2, -0.5, 1);
  return o;
}
