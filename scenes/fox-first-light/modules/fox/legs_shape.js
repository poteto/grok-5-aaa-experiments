import { smin, smax, bounded } from './field.js';
import { sub, scale, norm, len, cross, dot, keyed } from '../../engine/math.js';

export const frameOf = (A, B, k = 1) => {
  const D = sub(B, A),
    L = len(D),
    T = scale(D, 1 / L),
    F = norm(cross([0, 0, 1], T));
  return {
    A,
    B,
    T,
    L,
    F,
    at: (t, f = 0, z = 0) => [A[0] + D[0] * t + F[0] * f * k, A[1] + D[1] * t + F[1] * f * k, A[2] + D[2] * t + z * k],
  };
};

const NT = 32;

export function form(A, B, rows, { e = 0, cap0, cap1, side = [0, 0, 1], keel = 0 } = {}) {
  const D = sub(B, A),
    L = Math.max(1e-5, len(D)),
    T = scale(D, 1 / L);
  const S = norm(sub(side, scale(T, dot(side, T)))),
    F = cross(S, T);
  const keys = rows.map((r) => [r[0], [r[1], r[2] ?? r[1], r[3] ?? r[1], r[4] ?? r[3] ?? r[1]]]);
  const tab = new Float64Array((NT + 1) * 4);
  let rm = 0;
  for (let i = 0; i <= NT; i++) {
    const v = keys.length === 1 ? [0, 1, 2, 3].map((c) => keys[0][1][c]) : keyed(keys, i / NT);
    for (let c = 0; c < 4; c++) {
      tab[i * 4 + c] = Math.max(3e-4, v[c]);
      if (v[c] > rm) rm = v[c];
    }
  }
  const mn = (o) => Math.min(tab[o], tab[o + 1], tab[o + 2], tab[o + 3]);
  const c0 = cap0 ?? mn(0),
    c1 = cap1 ?? mn(NT * 4);
  const [ax, ay, az] = A,
    [tx, ty, tz] = T,
    [fx, fy, fz] = F,
    [sx, sy, sz] = S;
  const invL = NT / L;
  const f = (x, y, z) => {
    x -= ax;
    y -= ay;
    z -= az;
    let a = x * tx + y * ty + z * tz,
      al = 0,
      rc = 1,
      i,
      u;
    if (a <= 0) {
      al = -a;
      rc = c0;
      i = 0;
      u = 0;
    } else if (a >= L) {
      al = a - L;
      rc = c1;
      i = NT - 1;
      u = 1;
    } else {
      const q = a * invL;
      i = q | 0;
      u = q - i;
    }
    const o = i * 4;
    const fu = x * fx + y * fy + z * fz,
      sw = x * sx + y * sy + z * sz;
    const of = fu > 0 ? o : o + 1,
      os = sw > 0 ? o + 2 : o + 3;
    const rf = tab[of] + (tab[of + 4] - tab[of]) * u;
    let rs = tab[os] + (tab[os + 4] - tab[os]) * u;
    const pu = fu / rf;
    if (keel && fu < 0) {
      const w = pu < -1 ? 1 : -pu;
      rs *= 1 - keel * w * w * (3 - 2 * w);
    }
    const pw = sw / rs,
      pc = al / rc;
    const u2 = pu * pu,
      w2 = pw * pw,
      c2 = pc * pc;
    let q2 = u2 + w2;
    if (e) q2 += (Math.sqrt(u2 * u2 + w2 * w2) - q2) * e;
    const k0 = Math.sqrt(q2 + c2);
    if (k0 < 1e-4) return -(rf < rs ? rf : rs);
    const gu = pu / rf,
      gw = pw / rs,
      gc = pc / rc;
    const k1 = Math.sqrt(gu * gu + gw * gw + gc * gc);
    const rr = Math.sqrt(fu * fu + sw * sw + al * al);
    const sc = rr / k0,
      sc1 = k0 / k1;
    return (k0 - 1) * (0.5 * (sc + sc1));
  };
  const m = Math.max(rm, c0, c1);
  f.lo = A.map((v, c) => Math.min(v, B[c]) - m);
  f.hi = A.map((v, c) => Math.max(v, B[c]) + m);
  return f;
}

export function belly(A, B, r0, r, r1, { peak = 0.4, w = 0.7, e = 0.2, ...o } = {}) {
  const row = (t, q) => [t, q, q, q * w, q * w];
  return form(
    A,
    B,
    [
      row(0, r0),
      row(peak * 0.5, r0 + 0.75 * (r - r0)),
      row(peak, r),
      row(peak + (1 - peak) * 0.5, r1 + 0.42 * (r - r1)),
      row(1, r1),
    ],
    { e, ...o },
  );
}
export function knob(C, r, axis = [0, -1, 0], half = 0.001) {
  const T = norm(axis);
  const A = sub(C, scale(T, half)),
    B = sub(C, scale(T, -half));
  return form(A, B, [[0, r[1], r[1], r[2], r[2]]], { cap0: r[0], cap1: r[0] });
}

const BAND = 0.01;
export class Sculpt {
  constructor() {
    this.ops = [];
    this.lo = [1e9, 1e9, 1e9];
    this.hi = [-1e9, -1e9, -1e9];
  }
  add(f, k = 0.006) {
    this.ops.push([f, k, 0]);
    for (let c = 0; c < 3; c++) {
      this.lo[c] = Math.min(this.lo[c], f.lo[c]);
      this.hi[c] = Math.max(this.hi[c], f.hi[c]);
    }
    return this;
  }
  cut(f, k = 0.006) {
    this.ops.push([f, k, 1]);
    return this;
  }
  field(margin = 0.03) {
    const ops = this.ops.map(([f, k, op]) => ({ f, k, op, lo: f.lo, hi: f.hi, m: op ? k : Math.max(k, margin) }));
    const g = (x, y, z) => {
      let d = margin;
      for (let i = 0; i < ops.length; i++) {
        const { f, k, op, lo, hi, m } = ops[i];
        const r = op ? m : Math.min(m, d + k);
        if (x < lo[0] - r || x > hi[0] + r || y < lo[1] - r || y > hi[1] + r || z < lo[2] - r || z > hi[2] + r)
          continue;
        d = op ? smax(d, -f(x, y, z), k) : smin(d, f(x, y, z), k);
      }
      return d;
    };
    g.lo = this.lo;
    g.hi = this.hi;
    return g;
  }
  bake(cell = 0.003, reach = 0.05) {
    const lo = [this.lo[0] - reach, this.lo[1] - reach * 0.5, 0],
      hi = [this.hi[0] + reach, this.hi[1] + reach, this.hi[2] + reach];
    const B = 2;
    const [nx, ny, nz] = lo.map((v, c) => Math.ceil((hi[c] - v) / cell / B) * B + 1);
    const sxy = ny * nz,
      V = new Float32Array(nx * ny * nz).fill(reach + 0.01);
    const cx = (nx - 1) / B + 1,
      cy = (ny - 1) / B + 1,
      cz = (nz - 1) / B + 1,
      cs = cy * cz,
      G = new Float32Array(cx * cy * cz).fill(reach + 0.01);
    const range = (f, r, st) =>
      [0, 1, 2].map((c) => {
        const n = [nx, ny, nz][c];
        return [
          Math.max(0, Math.floor((f.lo[c] - r - lo[c]) / (cell * st))),
          Math.min((n - 1) / st, Math.ceil((f.hi[c] + r - lo[c]) / (cell * st))),
        ];
      });
    const nb = [cx - 1, cy - 1, cz - 1];
    for (const [f, k, op] of this.ops) {
      const [[i0, i1], [j0, j1], [k0, k1]] = range(f, op ? k + B * cell : reach + B * cell, B);
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++)
          for (let l = k0; l <= k1; l++) {
            const o = i * cs + j * cz + l,
              v = f(lo[0] + i * B * cell, lo[1] + j * B * cell, lo[2] + l * B * cell);
            G[o] = op ? smax(G[o], -v, k) : smin(G[o], v, k);
          }
      const near = k + BAND;
      for (let i = i0; i < Math.min(i1, nb[0]); i++)
        for (let j = j0; j < Math.min(j1, nb[1]); j++)
          for (let l = k0; l < Math.min(k1, nb[2]); l++) {
            const X = lo[0] + i * B * cell,
              Y = lo[1] + j * B * cell,
              Z = lo[2] + l * B * cell;
            const vc = f(X + cell, Y + cell, Z + cell);
            if (vc > near + 1.8 * cell) continue;
            const ob = i * B * sxy + j * B * nz + l * B;
            if (!op && (vc < -near - 2 * cell || V[ob + sxy + nz + 1] < vc - near - 3 * cell)) {
              if (vc < 0)
                for (let a = 0; a < B; a++)
                  for (let b = 0; b < B; b++)
                    for (let c = 0; c < B; c++) {
                      const o = ob + a * sxy + b * nz + c;
                      if (vc < V[o]) V[o] = vc;
                    }
              continue;
            }
            for (let a = 0; a < B; a++)
              for (let b = 0; b < B; b++)
                for (let c = 0; c < B; c++) {
                  const o = ob + a * sxy + b * nz + c,
                    v = a & b & c ? vc : f(X + a * cell, Y + b * cell, Z + c * cell);
                  V[o] = op ? smax(V[o], -v, k) : smin(V[o], v, k);
                }
          }
    }
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++)
        for (let l = 0; l < nz; l++) {
          const o = i * sxy + j * nz + l;
          const gi = Math.min(cx - 2, i >> 1),
            gj = Math.min(cy - 2, j >> 1),
            gl = Math.min(cz - 2, l >> 1);
          const u = (i - gi * 2) / 2,
            v = (j - gj * 2) / 2,
            w = (l - gl * 2) / 2,
            q = gi * cs + gj * cz + gl;
          const A = G[q] + (G[q + 1] - G[q]) * w,
            Bq = G[q + cz] + (G[q + cz + 1] - G[q + cz]) * w,
            C = G[q + cs] + (G[q + cs + 1] - G[q + cs]) * w,
            Dq = G[q + cs + cz] + (G[q + cs + cz + 1] - G[q + cs + cz]) * w;
          const p = A + (Bq - A) * v,
            g = p + (C + (Dq - C) * v - p) * u;
          let t = (g - BAND * 0.35) / (BAND * 0.5);
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          if (i === nx - 1 || j === ny - 1 || l === nz - 1 || V[o] > reach) t = 1;
          const d = V[o] + (g - V[o]) * t * t * (3 - 2 * t);
          V[o] = d < reach ? d : reach;
        }
    return volume(V, lo, [nx, ny, nz], cell, this.lo, this.hi);
  }
}

function volume(V, lo, [nx, ny, nz], cell, flo, fhi) {
  const sx = ny * nz,
    inv = 1 / cell,
    [x0, y0, z0] = lo;
  const g = (x, y, z) => {
    let X = (x - x0) * inv,
      Y = (y - y0) * inv,
      Z = (z - z0) * inv,
      out = 0;
    const cx = X < 0 ? 0 : X > nx - 1.001 ? nx - 1.001 : X,
      cy = Y < 0 ? 0 : Y > ny - 1.001 ? ny - 1.001 : Y,
      cz = Z < 0 ? 0 : Z > nz - 1.001 ? nz - 1.001 : Z;
    if (cx !== X || cy !== Y || cz !== Z) {
      out = Math.sqrt((X - cx) ** 2 + (Y - cy) ** 2 + (Z - cz) ** 2) * cell;
      X = cx;
      Y = cy;
      Z = cz;
    }
    const i = X | 0,
      j = Y | 0,
      k = Z | 0,
      u = X - i,
      v = Y - j,
      w = Z - k,
      o = i * sx + j * nz + k;
    const a = V[o] + (V[o + 1] - V[o]) * w,
      b = V[o + nz] + (V[o + nz + 1] - V[o + nz]) * w;
    const c = V[o + sx] + (V[o + sx + 1] - V[o + sx]) * w,
      d = V[o + sx + nz] + (V[o + sx + nz + 1] - V[o + sx + nz]) * w;
    const p = a + (b - a) * v,
      q = c + (d - c) * v;
    return p + (q - p) * u + out;
  };
  g.lo = flo;
  g.hi = fhi;
  return g;
}

export function chainFrame(joints) {
  const segs = [];
  for (let i = 0; i < joints.length - 1; i++) {
    const A = joints[i],
      D = sub(joints[i + 1], A),
      L = len(D),
      T = scale(D, 1 / L);
    segs.push({ A, T, L, F: norm(cross([0, 0, 1], T)) });
  }
  return (x, y, z) => {
    let best = 1e9,
      bi = 0;
    for (let i = 0; i < segs.length; i++) {
      const { A, T, L } = segs[i];
      const dx = x - A[0],
        dy = y - A[1],
        dz = z - A[2];
      const a = dx * T[0] + dy * T[1] + dz * T[2],
        c = Math.min(L, Math.max(0, a));
      const d = Math.hypot(dx - T[0] * c, dy - T[1] * c, dz - T[2] * c);
      if (d < best) {
        best = d;
        bi = i;
      }
    }
    let s = 0,
      u = 0,
      w = 0,
      tx = 0,
      ty = 0,
      ws = 0;
    for (let i = Math.max(0, bi - 1); i <= Math.min(segs.length - 1, bi + 1); i++) {
      const { A, T, L, F } = segs[i];
      const dx = x - A[0],
        dy = y - A[1],
        dz = z - A[2];
      const a = dx * T[0] + dy * T[1] + dz * T[2],
        c = Math.min(L, Math.max(0, a));
      const ex = dx - T[0] * c,
        ey = dy - T[1] * c,
        ez = dz - T[2] * c;
      const d = Math.hypot(ex, ey, ez),
        wt = Math.exp(-(d - best) / 0.008);
      const fu = ex * F[0] + ey * F[1] + ez * F[2],
        r = Math.hypot(fu, ez) || 1;
      s += wt * (i + c / L);
      u += (wt * fu) / r;
      w += (wt * ez) / r;
      tx += wt * T[0];
      ty += wt * T[1];
      ws += wt;
    }
    return { s: s / ws, u: u / ws, w: w / ws, t: [tx / ws, ty / ws, 0], d: best };
  };
}

const N = 48;

export function sweep(joints, keys, { fillet = [], miter = [], cap0, cap1, fade = [] } = {}) {
  const n = joints.length - 1,
    M = N * n;
  const rows = keys.map((k) => [
    k[0],
    [k[1], k[2] ?? k[1], k[3] ?? k[1], k[4] ?? k[3] ?? k[1], k[5] ?? 0, k[6] ?? 0, k[7] ?? 0],
  ]);
  const tab = new Float64Array((M + 1) * 7);
  let rmax = 0;
  for (let q = 0; q <= M; q++) {
    const v = keyed(rows, q / N);
    tab.set(v, q * 7);
    rmax = Math.max(rmax, Math.max(v[0], v[1]) + Math.abs(v[4]), Math.max(v[2], v[3]) + Math.abs(v[6]));
  }
  const c0 = cap0 ?? Math.min(tab[0], tab[1], tab[2], tab[3]),
    e = M * 7,
    c1 = cap1 ?? Math.min(tab[e], tab[e + 1], tab[e + 2], tab[e + 3]);
  const S = [];
  for (let i = 0; i < n; i++) {
    const A = joints[i],
      B = joints[i + 1],
      dx = B[0] - A[0],
      dy = B[1] - A[1],
      L = Math.hypot(dx, dy);
    S.push({ A, B, L, tx: dx / L, ty: dy / L });
  }
  const J = joints.map((P, j) => {
    const a = S[Math.max(0, j - 1)],
      b = S[Math.min(n - 1, j)];
    const bx = a.tx + b.tx,
      by = a.ty + b.ty,
      bl = Math.hypot(bx, by) || 1;
    const turn = a.tx * b.ty - a.ty * b.tx;
    const bend = Math.min(1, Math.abs(turn) * 3);
    return {
      P,
      bx: bx / bl,
      by: by / bl,
      out: turn > 0 ? -1 : 1,
      k: (fillet[j] ?? 0.002) * bend,
      m: miter[j] ?? 0.2,
      reach: 0.5 * Math.min(a.L, b.L),
    };
  });
  const dist = (i, x, y, z, da, db) => {
    const { A, B, L, tx, ty } = S[i];
    const px = x - A[0],
      py = y - A[1];
    const a = px * tx + py * ty;
    let fu = -px * ty + py * tx,
      over = 0,
      rc = 1,
      fill = 0;
    const t = Math.min(1, Math.max(0, da / Math.max(1e-9, da + db)));
    const q = t * N,
      m = Math.min(N - 1, q | 0),
      u = q - m,
      o = (i * N + m) * 7;
    const at = (c) => tab[o + c] + (tab[o + 7 + c] - tab[o + c]) * u;
    for (let s = 0; s < 2; s++) {
      const j = i + s;
      if (j === 0 || j === n) continue;
      const jn = J[j],
        ov = s ? a - L : -a,
        side = fu * jn.out;
      if (ov > 0 && side > 0) {
        const rr = Math.hypot(side, ov);
        fu = jn.out * (rr + (side - rr) * jn.m);
      }
      const near = Math.max(0, 1 - (s ? db : da) / Math.min(jn.reach, Math.max(0.03, jn.k * 4)));
      if (side < 0) fill = Math.max(fill, jn.k * near * near * Math.min(1, -side / 0.012));
    }
    if (i === 0 && a < 0) {
      over = -a;
      rc = c0;
    }
    if (i === n - 1 && a > L) {
      over = a - L;
      rc = c1;
    }
    fu -= at(4);
    const sw = z - (A[2] + (B[2] - A[2]) * t) - at(6);
    const rf = (fu > 0 ? at(0) : at(1)) + fill;
    let rs = sw > 0 ? at(2) : at(3);
    const pu = fu / rf;
    if (fu < 0) {
      const k = at(5);
      if (k > 0) {
        const w = Math.min(1, -pu);
        rs *= 1 - k * w * w * (3 - 2 * w);
      }
    }
    const pw = sw / rs,
      pc = over / rc;
    const k0 = Math.sqrt(pu * pu + pw * pw + pc * pc);
    return k0 < 1e-6
      ? -Math.min(rf, rs)
      : (k0 * (k0 - 1)) / Math.sqrt((pu / rf) ** 2 + (pw / rs) ** 2 + (pc / rc) ** 2);
  };
  const D = new Float64Array(n + 1);
  const f = (x, y, z) => {
    for (let j = 0; j <= n; j++) {
      const jn = J[j];
      D[j] = (x - jn.P[0]) * jn.bx + (y - jn.P[1]) * jn.by;
    }
    let d = 1e9;
    for (let i = 0; i < n; i++) {
      const da = D[i],
        db = -D[i + 1];
      if ((i > 0 && da < 0) || (i < n - 1 && db < 0)) continue;
      let v = dist(i, x, y, z, da, db);
      for (let e = 0; e < 2; e++) {
        const j = i + e,
          w = fade[j] || 0,
          dj = e ? db : da;
        if (w > 0 && dj < w) {
          const o = e ? i + 1 : i - 1,
            ov = dist(o, x, y, z, D[o], -D[o + 1]),
            q = dj / w,
            b = 0.5 * (1 - q * q * (3 - 2 * q));
          v += (ov - v) * b;
        }
      }
      if (v < d) d = v;
    }
    if (d === 1e9) {
      let best = 1e9,
        bi = 0;
      for (let i = 0; i < n; i++) {
        const g = S[i],
          v = Math.hypot(x - (g.A[0] + g.B[0]) / 2, y - (g.A[1] + g.B[1]) / 2);
        if (v < best) {
          best = v;
          bi = i;
        }
      }
      d = dist(bi, x, y, z, Math.max(0, D[bi]), Math.max(0, -D[bi + 1]));
    }
    return d;
  };
  rmax = Math.max(rmax * 1.3, c0, c1);
  const lo = [0, 1, 2].map((k) => Math.min(...joints.map((p) => p[k])) - rmax),
    hi = [0, 1, 2].map((k) => Math.max(...joints.map((p) => p[k])) + rmax);
  return bounded(f, lo, hi);
}
