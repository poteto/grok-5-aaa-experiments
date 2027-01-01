function edtLine(g, n, off, stride, f, d, v, z) {
  for (let q = 0; q < n; q++) f[q] = g[off + q * stride];
  let k = 0;
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s;
    for (;;) {
      const p = v[k];
      s = (f[q] + q * q - (f[p] + p * p)) / (2 * (q - p));
      if (s <= z[k]) k--;
      else break;
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) ** 2 + f[v[k]];
  }
  for (let q = 0; q < n; q++) g[off + q * stride] = d[q];
}
function edt(g, n) {
  const f = new Float64Array(n),
    d = new Float64Array(n),
    v = new Int32Array(n),
    z = new Float64Array(n + 1);
  for (let j = 0; j < n; j++) edtLine(g, n, j * n, 1, f, d, v, z);
  for (let i = 0; i < n; i++) edtLine(g, n, i, n, f, d, v, z);
}
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function blur(a, n, r) {
  const t = new Float32Array(n * n),
    o = new Float32Array(n * n);
  for (let pass = 0; pass < 2; pass++) {
    const src = pass ? t : a,
      dst = pass ? o : t;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let k = -r; k <= r; k++) {
          const q = Math.min(n - 1, Math.max(0, i + k));
          s += pass ? src[q * n + j] : src[j * n + q];
        }
        if (pass) dst[i * n + j] = s / (2 * r + 1);
        else dst[j * n + i] = s / (2 * r + 1);
      }
  }
  return o;
}

export function bakeField(L, wind, N = 512) {
  const b = L.bounds,
    ext = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
  const x0 = (b.minX + b.maxX) / 2 - ext / 2,
    z0 = (b.minZ + b.maxZ) / 2 - ext / 2,
    cell = ext / N;
  const H = new Float32Array(N * N),
    dO = new Float32Array(N * N),
    dI = new Float32Array(N * N);
  const hf = L.height;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      let h = hf(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell);
      if (!Number.isFinite(h)) h = -20;
      const k = j * N + i;
      H[k] = h;
      dO[k] = h > 0 ? 0 : 1e10;
      dI[k] = h > 0 ? 1e10 : 0;
    }
  edt(dO, N);
  edt(dI, N);
  const D = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++)
    D[k] = Math.max(-200, Math.min(600, H[k] > 0 ? -(Math.sqrt(dI[k]) - 0.5) * cell : (Math.sqrt(dO[k]) - 0.5) * cell));
  const M = 128,
    cs = ext / M,
    st = N / M;
  const Hc = new Float32Array(M * M),
    top = new Float32Array(M * M);
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      let s = 0,
        mx = -1e9;
      for (let v = 0; v < st; v++)
        for (let u = 0; u < st; u++) {
          const h = H[(j * st + v) * N + i * st + u];
          s += h;
          mx = Math.max(mx, h);
        }
      Hc[j * M + i] = s / (st * st);
      top[j * M + i] = mx;
    }
  const sky = Float32Array.from(top);
  if (L.cover)
    for (let j = 0; j < M; j++)
      for (let i = 0; i < M; i++) {
        const k = j * M + i;
        if (top[k] > 0.5) {
          const c = L.cover(x0 + (i + 0.5) * cs, z0 + (j + 0.5) * cs);
          sky[k] += 9 * (c?.forest || 0);
        }
      }
  for (const B of L.buildings || []) {
    const i = ((B.x - x0) / cs) | 0,
      j = ((B.z - z0) / cs) | 0;
    if (i >= 0 && j >= 0 && i < M && j < M)
      sky[j * M + i] = Math.max(sky[j * M + i], Math.max(top[j * M + i], 0) + (B.h || 4));
  }
  const wa = Math.atan2(wind[1], wind[0]);
  const FMAX = 1500;
  const fetch = (i, j, a, maxR) => {
    const dx = Math.cos(a),
      dz = Math.sin(a);
    let r = cs,
      acc = 0,
      w = 1,
      blocked = 0;
    while (r < maxR) {
      const ii = Math.floor(i + 0.5 + (dx * r) / cs),
        jj = Math.floor(j + 0.5 + (dz * r) / cs);
      if (ii < 0 || jj < 0 || ii >= M || jj >= M) {
        acc += w * (maxR - r);
        break;
      }
      const stp = r < 100 ? cs : cs * 2;
      const h = Hc[jj * M + ii];
      if (h > 0) {
        blocked += stp;
        w *= Math.exp(-stp / 12);
        if (w < 0.03) break;
      } else acc += w * stp;
      r += stp;
    }
    return acc;
  };
  let E = new Float32Array(M * M),
    O = new Float32Array(M * M);
  const jet = (L.jetties || []).map((J) => [(J.x0 + J.x1) / 2, (J.z0 + J.z1) / 2]);
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      const k = j * M + i;
      if (Hc[k] > 1.5) {
        E[k] = -1;
        O[k] = -1;
        continue;
      }
      let f = 0,
        ws = 0;
      for (let q = -3; q <= 3; q++) {
        const off = q * 0.26,
          w = Math.cos(off) ** 2;
        f += w * fetch(i, j, wa + Math.PI + off, FMAX);
        ws += w;
      }
      f /= ws;
      let open = 0;
      for (let q = 0; q < 12; q++) open += fetch(i, j, (q * Math.PI) / 6, 300) / 300;
      open /= 12;
      let e = Math.sqrt(Math.min(1, (f + 15) / 900));
      e = Math.max(e, 0.45 * sm(0.3, 0.8, open));
      e *= 0.35 + 0.65 * sm(0.12, 0.5, open);
      const x = x0 + (i + 0.5) * cs,
        z = z0 + (j + 0.5) * cs;
      for (const [jx, jz] of jet) {
        const d = Math.hypot(x - jx, z - jz);
        e *= 1 - 0.5 * (1 - sm(15, 60, d)) * (1 - sm(0.5, 0.8, open));
      }
      E[k] = e;
      O[k] = open;
    }
  const fill = (A) => {
    for (let it = 0; it < 6; it++) {
      const B = A.slice();
      for (let j = 0; j < M; j++)
        for (let i = 0; i < M; i++) {
          const k = j * M + i;
          if (A[k] >= 0) continue;
          let s = 0,
            c = 0;
          for (const [u, v] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const ii = i + u,
              jj = j + v;
            if (ii >= 0 && jj >= 0 && ii < M && jj < M && A[jj * M + ii] >= 0) {
              s += A[jj * M + ii];
              c++;
            }
          }
          if (c) B[k] = s / c;
        }
      A = B;
    }
    return A.map((v) => Math.max(v, 0));
  };
  E = blur(fill(E), M, 1);
  O = blur(fill(O), M, 2);
  const up = (A, i, j) => {
    const x = Math.min(M - 1.001, Math.max(0, (i + 0.5) / st - 0.5)),
      y = Math.min(M - 1.001, Math.max(0, (j + 0.5) / st - 0.5)),
      a = x | 0,
      c = y | 0,
      fx = x - a,
      fy = y - c,
      k = c * M + a;
    return (A[k] * (1 - fx) + A[k + 1] * fx) * (1 - fy) + (A[k + M] * (1 - fx) + A[k + M + 1] * fx) * fy;
  };
  const out = new Float32Array(N * N * 4);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      out[k * 4] = H[k];
      out[k * 4 + 1] = D[k];
      out[k * 4 + 2] = up(E, i, j);
      out[k * 4 + 3] = up(O, i, j);
    }
  const S = 64,
    ss = ext / S,
    hz = new Float32Array(S * S * 8),
    hd = new Float32Array(S * S * 8);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++)
      for (let q = 0; q < 8; q++) {
        const a = (q * Math.PI) / 4,
          dx = Math.cos(a),
          dz = Math.sin(a);
        let best = 0,
          bd = 400,
          r = cs;
        const px = (i + 0.5) * ss,
          pz = (j + 0.5) * ss;
        while (r < 700) {
          const ii = Math.floor((px + dx * r) / cs),
            jj = Math.floor((pz + dz * r) / cs);
          if (ii < 0 || jj < 0 || ii >= M || jj >= M) break;
          const t = sky[jj * M + ii] / r;
          if (t > best) {
            best = t;
            bd = r;
          }
          r += r < 80 ? cs : cs * 2;
        }
        hz[(j * S + i) * 8 + q] = Math.min(best, 1.5);
        hd[(j * S + i) * 8 + q] = bd;
      }
  return { data: out, N, x0, z0, ext, hz, hd, S };
}
