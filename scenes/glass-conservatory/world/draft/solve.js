import { PUSHES } from './stage.js';

export const GRID = { lo: [-6, -0.5, -28.5], cell: [0.75, 1.0, 0.75], n: [16, 8, 50], t0: -4, fps: 12, frames: 372 };

const rng = (s) => () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const PERM = (() => {
  const r = rng(7),
    a = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) a[i] = r() * 2 - 1;
  return a;
})();
export function noise3(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const h = (a, b, c) => PERM[((a * 73) ^ (b * 151) ^ (c * 283) ^ ((a * c) >> 1)) & 4095];
  const x0 = h(i, j, k) + (h(i + 1, j, k) - h(i, j, k)) * u,
    x1 = h(i, j + 1, k) + (h(i + 1, j + 1, k) - h(i, j + 1, k)) * u;
  const x2 = h(i, j, k + 1) + (h(i + 1, j, k + 1) - h(i, j, k + 1)) * u,
    x3 = h(i, j + 1, k + 1) + (h(i + 1, j + 1, k + 1) - h(i, j + 1, k + 1)) * u;
  const a = x0 + (x1 - x0) * v,
    b = x2 + (x3 - x2) * v;
  return a + (b - a) * w;
}

export function inHouse(x, y, z) {
  if (y < -0.4) return false;
  if (z > -9 && z < 9 && Math.abs(x) < 5.5) {
    const q = (x + 0.4) / 6;
    return y < 6.2 + 4.8 * Math.sqrt(Math.max(0, 1 - q * q));
  }
  if (z <= -9.5 && z > -27.9 && x > -5.5 && x < 0.5) return y < 5.2 - ((x + 5.5) / 6) * 2.8;
  if (z <= -9 && z > -9.5) {
    const dx = Math.abs(x + 2.3);
    return dx < 1.25 && (y < 2.2 || Math.hypot(dx, y - 2.2) < 1.25);
  }
  return false;
}

function route(P) {
  const pts = [],
    n = P.length,
    at = (i) => P[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i++)
    for (let s = 0; s < 12; s++) {
      const u = s / 12,
        a = at(i - 1),
        b = at(i),
        c = at(i + 1),
        d = at(i + 2);
      pts.push(
        [0, 1, 2].map(
          (k) =>
            0.5 *
            (2 * b[k] +
              (c[k] - a[k]) * u +
              (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u +
              (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u),
        ),
      );
    }
  pts.push(P[n - 1]);
  const S = [0];
  for (let i = 1; i < pts.length; i++)
    S.push(S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  return { pts, S, L: S[S.length - 1] };
}

export function solveFlow({
  pushes = PUSHES,
  grid = GRID,
  drag = null,
  seed = 11,
  vort = 1.2,
  relax = 16,
  decay = 4,
  iters = 14,
  sub = 1,
  eddy = 0.45,
} = {}) {
  const { lo, cell, n, t0, fps, frames } = grid,
    [nx, ny, nz] = n,
    N = nx * ny * nz,
    sy = nx,
    sz = nx * ny;
  const X = new Float32Array(N),
    Y = new Float32Array(N),
    Z = new Float32Array(N),
    solid = new Uint8Array(N),
    D = new Float32Array(N);
  for (let k = 0, q = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++, q++) {
        X[q] = lo[0] + (i + 0.5) * cell[0];
        Y[q] = lo[1] + (j + 0.5) * cell[1];
        Z[q] = lo[2] + (k + 0.5) * cell[2];
        solid[q] = inHouse(X[q], Math.max(Y[q], 0.1), Z[q]) ? 0 : 1;
        D[q] = drag ? drag(X[q], Y[q], Z[q]) : 0.25 * Math.exp(-Math.max(0, Y[q]) / 1.5);
      }
  const R = rng(seed);
  const P = pushes.map((p, pi) => {
    const r = route(p.path),
      cells = [],
      o = R() * 50;
    if (p.hit) p = { ...p, t: p.hit[1] - 0.3 - r.S[Math.min(r.S.length - 1, p.hit[0] * 12)] / p.v };
    for (let q = 0; q < N; q++) {
      let best = 1e9,
        bi = 0;
      for (let i = 0; i < r.pts.length; i++) {
        const a = r.pts[i],
          dx = X[q] - a[0],
          dy = ((Y[q] - a[1]) * p.w) / p.h,
          dz = Z[q] - a[2],
          d = dx * dx + dy * dy + dz * dz;
        if (d < best) {
          best = d;
          bi = i;
        }
      }
      const d = Math.sqrt(best) / p.w;
      if (d > 1.8) continue;
      const a = r.pts[Math.max(0, bi - 2)],
        b = r.pts[Math.min(r.pts.length - 1, bi + 2)];
      let tx = b[0] - a[0],
        ty = b[1] - a[1],
        tz = b[2] - a[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      const c = r.pts[bi],
        ox = X[q] - c[0],
        oy = Y[q] - c[1],
        oz = Z[q] - c[2];
      const along = r.S[bi] + ox * tx + oy * ty + oz * tz;
      const rag =
        noise3(X[q] * 0.45 + o, Y[q] * 0.5, Z[q] * 0.45) * 1.3 + noise3(X[q] * 1.1, Y[q] * 1.1 + o, Z[q] * 1.1) * 0.5;
      const patch = 0.7 + 0.55 * sm(-0.5, 0.5, noise3(X[q] * 0.6 - o, Y[q] * 0.6 + 3, Z[q] * 0.6));
      const prof = Math.exp(-d * d * 1.3);
      const ends = sm(-1.5, 0.5, along) * (1 - sm(r.L - 1.5, r.L + 1, along));
      const fall = Math.exp(-(p.fall ?? 0.03) * Math.max(0, along));
      const g = p.k * prof * ends * fall * patch;
      if (g < 0.02 * p.k) continue;
      cells.push(q, (along + rag) / p.v, g, tx, ty, tz);
    }
    return { ...p, o, c: Float32Array.from(cells), end: p.t + (r.L + 3) / p.v + p.len * 3, ph: R() * 6 };
  });
  let U = new Float32Array(N),
    V = new Float32Array(N),
    W = new Float32Array(N),
    U2 = new Float32Array(N),
    V2 = new Float32Array(N),
    W2 = new Float32Array(N);
  const TU = new Float32Array(N),
    TV = new Float32Array(N),
    TW = new Float32Array(N),
    TG = new Float32Array(N);
  const pr = new Float32Array(N),
    dv = new Float32Array(N),
    cx = new Float32Array(N),
    cy = new Float32Array(N),
    cz = new Float32Array(N),
    cm = new Float32Array(N);
  const out = new Float32Array(frames * N * 4);
  let live = false;
  const dt = 1 / (fps * sub),
    ix = 1 / cell[0],
    iy = 1 / cell[1],
    iz = 1 / cell[2];
  const ax = ix * ix,
    ay = iy * iy,
    az = iz * iz,
    an = 1 / (2 * (ax + ay + az));
  const samp = (A, x, y, z) => {
    x = Math.min(nx - 1.001, Math.max(0, x));
    y = Math.min(ny - 1.001, Math.max(0, y));
    z = Math.min(nz - 1.001, Math.max(0, z));
    const i = x | 0,
      j = y | 0,
      k = z | 0,
      u = x - i,
      v = y - j,
      w = z - k,
      q = i + j * sy + k * sz;
    const a = A[q] + (A[q + 1] - A[q]) * u,
      b = A[q + sy] + (A[q + sy + 1] - A[q + sy]) * u,
      c = A[q + sz] + (A[q + sz + 1] - A[q + sz]) * u,
      d = A[q + sz + sy] + (A[q + sz + sy + 1] - A[q + sz + sy]) * u;
    const e = a + (b - a) * v;
    return e + (c + (d - c) * v - e) * w;
  };
  for (let f = 0; f < frames; f++) {
    for (let s = 0; s < sub; s++) {
      const t = t0 + f / fps + s * dt;
      TU.fill(0);
      TV.fill(0);
      TW.fill(0);
      TG.fill(0);
      let any = false;
      for (const p of P) {
        if (t < p.t - 1 || t > p.end) continue;
        const c = p.c,
          len = p.len;
        for (let m = 0; m < c.length; m += 6) {
          const a = t - p.t - c[m + 1];
          if (a <= 0 || a > len * 2.6) continue;
          const e = sm(0, 0.35, a) * (1 - sm(len * 0.5, len * 1.25, a));
          const q = c[m],
            g = c[m + 2] * e;
          if (g < 0.003) continue;
          any = true;
          const tx = c[m + 3],
            ty = c[m + 4],
            tz = c[m + 5];
          const ex = (X[q] - tx * t * p.v * 0.8) * 0.6 + p.o,
            ey = Y[q] * 0.7,
            ez = (Z[q] - tz * t * p.v * 0.8) * 0.6;
          const n1 = noise3(ex, ey, ez),
            n2 = noise3(ex + 17.3, ey + 5.1, ez),
            n3 = noise3(ex, ey + 31.7, ez + 9.2);
          const sp = g * (1 + eddy * 0.8 * n1);
          TU[q] += tx * sp - tz * n2 * eddy * g;
          TV[q] += ty * sp + (n3 * 0.7 - 0.12) * eddy * g;
          TW[q] += tz * sp + tx * n2 * eddy * g;
          TG[q] = Math.max(TG[q], Math.min(1, (g / p.k) * 3));
        }
      }
      const carry = 2.2;
      for (let k = 0, q = 0; k < nz; k++)
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++, q++) {
            const u = U[q],
              v = V[q],
              w = W[q];
            if (u * u + v * v + w * w < 1e-7) {
              U2[q] = V2[q] = W2[q] = 0;
              continue;
            }
            const x = i - u * carry * dt * ix,
              y = j - v * carry * dt * iy,
              z = k - w * carry * dt * iz;
            U2[q] = samp(U, x, y, z);
            V2[q] = samp(V, x, y, z);
            W2[q] = samp(W, x, y, z);
          }
      [U, U2] = [U2, U];
      [V, V2] = [V2, V];
      [W, W2] = [W2, W];
      for (let q = 0; q < N; q++) {
        const dmp = Math.exp(-(decay + 1.5 * D[q]) * dt),
          g = 1 - Math.exp(-relax * TG[q] * dt),
          sh = 1.4 - 0.4 * D[q];
        U[q] = U[q] * dmp;
        V[q] = V[q] * dmp;
        W[q] = W[q] * dmp;
        if (g > 0) {
          U[q] += (TU[q] * sh - U[q]) * g;
          V[q] += (TV[q] * sh - V[q]) * g;
          W[q] += (TW[q] * sh - W[q]) * g;
        }
        if (solid[q]) {
          U[q] *= 0.5;
          V[q] *= 0.5;
          W[q] *= 0.5;
        }
      }
      if (!any && !live) continue;
      if (vort > 0) {
        for (let k = 1; k < nz - 1; k++)
          for (let j = 1; j < ny - 1; j++)
            for (let i = 1; i < nx - 1; i++) {
              const q = i + j * sy + k * sz;
              const a = (W[q + sy] - W[q - sy]) * iy * 0.5 - (V[q + sz] - V[q - sz]) * iz * 0.5,
                b = (U[q + sz] - U[q - sz]) * iz * 0.5 - (W[q + 1] - W[q - 1]) * ix * 0.5,
                c = (V[q + 1] - V[q - 1]) * ix * 0.5 - (U[q + sy] - U[q - sy]) * iy * 0.5;
              cx[q] = a;
              cy[q] = b;
              cz[q] = c;
              cm[q] = Math.sqrt(a * a + b * b + c * c);
            }
        for (let k = 2; k < nz - 2; k++)
          for (let j = 2; j < ny - 2; j++)
            for (let i = 2; i < nx - 2; i++) {
              const q = i + j * sy + k * sz;
              if (cm[q] < 0.02) continue;
              let gx = (cm[q + 1] - cm[q - 1]) * ix,
                gy = (cm[q + sy] - cm[q - sy]) * iy,
                gz = (cm[q + sz] - cm[q - sz]) * iz;
              const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-5;
              gx /= gl;
              gy /= gl;
              gz /= gl;
              const e = vort * dt * 0.75;
              U[q] += e * (gy * cz[q] - gz * cy[q]);
              V[q] += e * (gz * cx[q] - gx * cz[q]);
              W[q] += e * (gx * cy[q] - gy * cx[q]);
            }
      }
      for (let k = 0, q = 0; k < nz; k++)
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++, q++) {
            if (i === 0 || j === ny - 1 || k === 0 || i === nx - 1 || k === nz - 1) {
              dv[q] = 0;
              pr[q] = 0;
              continue;
            }
            const vb = j ? V[q - sy] : -V[q];
            dv[q] = 0.5 * ((U[q + 1] - U[q - 1]) * ix + (V[q + sy] - vb) * iy + (W[q + sz] - W[q - sz]) * iz);
          }
      for (let it = 0; it < iters; it++)
        for (let par = 0; par < 2; par++)
          for (let k = 1; k < nz - 1; k++)
            for (let j = 0; j < ny - 1; j++)
              for (let i = 1 + ((j + k + par) & 1); i < nx - 1; i += 2) {
                const q = i + j * sy + k * sz;
                const pb = j ? pr[q - sy] : pr[q];
                const s2 =
                  ((pr[q + 1] + pr[q - 1]) * ax + (pr[q + sy] + pb) * ay + (pr[q + sz] + pr[q - sz]) * az - dv[q]) * an;
                pr[q] += 1.7 * (s2 - pr[q]);
              }
      let en = 0;
      for (let k = 1; k < nz - 1; k++)
        for (let j = 0; j < ny - 1; j++)
          for (let i = 1; i < nx - 1; i++) {
            const q = i + j * sy + k * sz;
            const pb = j ? pr[q - sy] : pr[q];
            U[q] -= 0.5 * (pr[q + 1] - pr[q - 1]) * ix;
            V[q] -= 0.5 * (pr[q + sy] - pb) * iy;
            W[q] -= 0.5 * (pr[q + sz] - pr[q - sz]) * iz;
            en += Math.abs(U[q]) + Math.abs(W[q]);
          }
      live = en > 0.5;
    }
    const o = f * N * 4;
    for (let q = 0; q < N; q++) {
      out[o + q * 4] = U[q];
      out[o + q * 4 + 1] = V[q];
      out[o + q * 4 + 2] = W[q];
      out[o + q * 4 + 3] = Math.min(1, cm[q] * 1.5);
    }
  }
  return {
    ...grid,
    full: 1,
    data: out,
    pushes: P.map((p) => ({
      shot: p.shot,
      t: +p.t.toFixed(2),
      at: p.path[0],
      dir: p.path[1].map((v, i) => +(v - p.path[0][i]).toFixed(2)),
      k: p.k,
      source: p.source,
    })),
  };
}
