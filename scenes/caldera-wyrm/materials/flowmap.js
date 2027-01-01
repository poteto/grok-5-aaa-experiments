function blur(a, n, r, passes = 2) {
  let t = new Float32Array(a.length),
    s = Float32Array.from(a);
  for (let p = 0; p < passes; p++) {
    for (const [st, ln] of [
      [1, n],
      [n, 1],
    ]) {
      for (let j = 0; j < n; j++) {
        let acc = 0;
        const b = j * ln;
        for (let i = -r; i <= r; i++) acc += s[b + Math.min(n - 1, Math.max(0, i)) * st];
        for (let i = 0; i < n; i++) {
          t[b + i * st] = acc / (2 * r + 1);
          acc += s[b + Math.min(n - 1, i + r + 1) * st] - s[b + Math.max(0, i - r) * st];
        }
      }
      [s, t] = [t, s];
    }
  }
  return s;
}

export function flowMapCore({ n: N, cell: C, dist, vx, vz, smoothM = 12 }) {
  const f = Math.max(1, Math.floor(4 / C)),
    n = Math.floor(N / f),
    cell = C * f,
    M = n * n;
  let D = new Float32Array(M),
    X = new Float32Array(M),
    Z = new Float32Array(M),
    Wt = new Float32Array(M);
  let gx = 0,
    gz = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let d = 1e9,
        x = 0,
        z = 0,
        w = 0;
      for (let b = 0; b < f; b++)
        for (let a = 0; a < f; a++) {
          const k = (j * f + b) * N + i * f + a;
          d = Math.min(d, dist[k]);
          if (dist[k] < 0) {
            x += vx[k];
            z += vz[k];
            w += 0.05 + Math.hypot(vx[k], vz[k]);
          }
        }
      const q = j * n + i;
      D[q] = d;
      if (w > 0) {
        X[q] = x / (f * f);
        Z[q] = z / (f * f);
        Wt[q] = w / (f * f);
        gx += x;
        gz += z;
      }
    }
  const gl = Math.hypot(gx, gz) || 1;
  gx /= gl;
  gz /= gl;
  if (!gx && !gz) gz = 1;
  const r1 = Math.max(1, Math.round(smoothM / cell)),
    r2 = r1 * 5;
  const [x1, z1, w1, x2, z2] = [blur(X, n, r1), blur(Z, n, r1), blur(Wt, n, r1), blur(X, n, r2), blur(Z, n, r2)];
  for (let q = 0; q < M; q++) {
    let x = x1[q],
      z = z1[q];
    const l2 = Math.hypot(x2[q], z2[q]) + 1e-9;
    const k = 0.35 * w1[q] + 0.01;
    x += (x2[q] / l2) * k + gx * 0.004;
    z += (z2[q] / l2) * k + gz * 0.004;
    const l = Math.hypot(x, z) || 1;
    X[q] = x / l;
    Z[q] = z / l;
  }
  const mask = [],
    idx = new Int32Array(M).fill(-1),
    margin = 16 + cell;
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const q = j * n + i;
      if (D[q] < margin) {
        idx[q] = mask.length;
        mask.push(q);
      }
    }
  const m = mask.length,
    nb = new Int32Array(m * 4),
    deg = new Float32Array(m),
    wt = new Float32Array(m),
    off = [1, -1, n, -n];
  for (let a = 0; a < m; a++) wt[a] = D[mask[a]] < 2 ? 1 : 0.25;
  for (let a = 0; a < m; a++)
    for (let e = 0; e < 4; e++) {
      const b = idx[mask[a] + off[e]];
      nb[a * 4 + e] = b;
      if (b >= 0) deg[a] += Math.min(wt[a], wt[b]);
    }
  const ew = new Float64Array(m * 4),
    dg = new Float64Array(m),
    nb0 = new Int32Array(m * 4);
  for (let a = 0; a < m; a++) {
    dg[a] = deg[a] + 1e-7;
    for (let e = 0; e < 4; e++) {
      const b = nb[a * 4 + e];
      nb0[a * 4 + e] = b >= 0 ? b : m;
      ew[a * 4 + e] = b >= 0 ? Math.min(wt[a], wt[b]) : 0;
    }
  }
  const solve = (dx, dz) => {
    const rhs = new Float64Array(m),
      x = new Float64Array(m),
      r = new Float64Array(m),
      p = new Float64Array(m + 1),
      Ap = new Float64Array(m),
      zz = new Float64Array(m);
    const eps = 1e-7;
    for (let a = 0; a < m; a++) {
      const q = mask[a];
      let s = 0;
      for (let e = 0; e < 4; e++) {
        const b = nb[a * 4 + e];
        if (b < 0) continue;
        const o = mask[b],
          g = e < 2 ? dx[q] + dx[o] : dz[q] + dz[o];
        s -= (e & 1 ? -1 : 1) * 0.5 * g * cell * Math.min(wt[a], wt[b]);
      }
      rhs[a] = s;
    }
    let rz = 0,
      r00 = 0;
    for (let a = 0; a < m; a++) {
      r[a] = rhs[a];
      zz[a] = r[a] / (deg[a] + eps);
      p[a] = zz[a];
      rz += r[a] * zz[a];
    }
    r00 = rz;
    for (let it = 0; it < 2500 && rz > r00 * 1e-10; it++) {
      let pa = 0;
      for (let a = 0, q = 0; a < m; a++, q += 4) {
        const pa_ = p[a];
        const s =
          dg[a] * pa_ -
          ew[q] * p[nb0[q]] -
          ew[q + 1] * p[nb0[q + 1]] -
          ew[q + 2] * p[nb0[q + 2]] -
          ew[q + 3] * p[nb0[q + 3]];
        Ap[a] = s;
        pa += pa_ * s;
      }
      const al = rz / pa;
      let nz = 0;
      for (let a = 0; a < m; a++) {
        x[a] += al * p[a];
        const ra = (r[a] -= al * Ap[a]),
          za = (zz[a] = ra / dg[a]);
        nz += ra * za;
      }
      const be = nz / rz;
      rz = nz;
      for (let a = 0; a < m; a++) p[a] = zz[a] + be * p[a];
    }
    const out = new Float32Array(M);
    let lo = 1e9;
    for (let a = 0; a < m; a++) lo = Math.min(lo, x[a]);
    for (let a = 0; a < m; a++) out[mask[a]] = x[a] - lo;
    return out;
  };
  const S = solve(X, Z),
    A = solve(
      Z.map((v) => -v),
      X,
    );
  const gr = (F, q, e) => {
    const b = idx[q + e] >= 0,
      c = idx[q - e] >= 0;
    return b && c
      ? (F[q + e] - F[q - e]) / (2 * cell)
      : b
        ? (F[q + e] - F[q]) / cell
        : c
          ? (F[q] - F[q - e]) / cell
          : 0;
  };
  const a = new Float32Array(M * 4),
    b = new Float32Array(M * 4);
  const cover = blur(
    Float32Array.from(idx, (v) => (v >= 0 ? 1 : 0)),
    n,
    2,
  );
  const maskA = Int32Array.from(mask);
  for (let mi = 0; mi < maskA.length; mi++) {
    const q = maskA[mi];
    a[q * 4] = A[q];
    a[q * 4 + 1] = S[q];
    a[q * 4 + 2] = gr(A, q, 1);
    a[q * 4 + 3] = gr(A, q, n);
    b[q * 4] = gr(S, q, 1);
    b[q * 4 + 1] = gr(S, q, n);
  }
  return { n, f, cell, M, X, Z, mask: maskA, idx, a, b, cover };
}

export function flowMapFinish(core, height = () => 0) {
  const { n, f, cell, M, X, Z, mask, idx, a, b, cover } = core;
  const H = new Float32Array(M);
  for (let mi = 0; mi < mask.length; mi++) {
    const q = mask[mi];
    H[q] = height(((q % n) + 0.5) * cell, (((q / n) | 0) + 0.5) * cell);
  }
  const brk = new Float32Array(M),
    slp = new Float32Array(M),
    r = Math.max(1, Math.round(10 / cell));
  for (let mi = 0; mi < mask.length; mi++) {
    const q = mask[mi];
    const at = (s) => {
      const i = Math.round((q % n) + X[q] * s),
        j = Math.round(((q / n) | 0) + Z[q] * s),
        o = j * n + i;
      return i > 0 && j > 0 && i < n && j < n && idx[o] >= 0 ? o : q;
    };
    const u = at(-r),
      d = at(r),
      su = (H[u] - H[q]) / (r * cell),
      sd = (H[q] - H[d]) / (r * cell);
    slp[q] = Math.max(0, 0.5 * (su + sd));
    brk[q] = Math.min(1, Math.max(0, (sd - su - 0.04) * 5));
  }
  const sl2 = blur(slp, n, 1),
    br2 = blur(brk, n, 2);
  for (let mi = 0; mi < mask.length; mi++) {
    const q = mask[mi];
    b[q * 4 + 2] = sl2[q];
    b[q * 4 + 3] = Math.min(1, br2[q] / Math.max(cover[q], 0.1));
  }
  return { n, f, a, b, idx };
}

export function flowMap(opts) {
  return flowMapFinish(flowMapCore(opts), opts.height || (() => 0));
}
