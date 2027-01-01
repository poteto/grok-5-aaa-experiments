export function bakeField(device, g) {
  const cell = 0.75;
  if (!g?.f || !g.nv) return null;
  const F = g.f,
    B = g.b;
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (let i = 0; i < g.nv; i += 3) {
    if (F[i * 8 + 1] < -2) continue;
    const x = F[i * 8],
      z = F[i * 8 + 2];
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  x0 -= 3;
  z0 -= 3;
  x1 += 3;
  z1 += 3;
  const w = Math.ceil((x1 - x0) / cell),
    h = Math.ceil((z1 - z0) / cell),
    n = w * h;
  const top = new Float32Array(n).fill(-10),
    A = new Float32Array(n * 8);
  for (let i = 0; i < g.nv; i++) {
    const y = F[i * 8 + 1];
    if (y < -2) continue;
    const c = (((F[i * 8 + 2] - z0) / cell) | 0) * w + (((F[i * 8] - x0) / cell) | 0);
    if (y <= top[c]) continue;
    top[c] = y;
    const q = i * 32,
      o = c * 8;
    A[o] = y;
    A[o + 1] = B[q + 30] / 255;
    A[o + 2] = Math.min(1, Math.max(0, F[i * 8 + 5]));
    A[o + 3] = Math.min(1, Math.max(0, F[i * 8 + 4] - 1000));
    A[o + 4] = B[q + 26] / 255;
    A[o + 5] = B[q + 25] / 255;
    A[o + 6] = Math.min(1, B[q + 27] / 204);
    A[o + 7] = Math.min(1, Math.max(0, (B[q + 31] / 255 - 0.45) / 0.75));
  }
  for (let it = 0; it < 3; it++)
    for (let c = w; c < n - w; c++)
      if (top[c] < -5)
        for (const d of [1, -1, w, -w])
          if (top[c + d] > -5) {
            top[c] = top[c + d];
            A.copyWithin(c * 8, (c + d) * 8, (c + d) * 8 + 8);
            break;
          }
  const out = new Float32Array(n * 8);
  for (let c = 0; c < n; c++) {
    if (top[c] < -5) {
      out[c * 4] = -10;
      out[c * 4 + 2] = 1;
      continue;
    }
    for (let k = 0; k < 4; k++) {
      out[c * 4 + k] = A[c * 8 + k];
      out[(n + c) * 4 + k] = A[c * 8 + 4 + k];
    }
  }
  const tex = device.createTexture({
    label: 'sxSite',
    size: [w, h, 2],
    format: 'rgba32float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture({ texture: tex }, out, { bytesPerRow: w * 16, rowsPerImage: h }, [w, h, 2]);
  return { tex, rect: [x0, z0, 1 / cell, 0] };
}

export function bakeFacing(g, cell = 1.5) {
  if (!g?.f || !g.nv) return null;
  const F = g.f,
    S = new Int8Array(g.b.buffer, g.b.byteOffset, g.b.byteLength);
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < g.nv; i++) {
    if (F[i * 8 + 1] < -4) continue;
    for (let k = 0; k < 3; k++) {
      const v = F[i * 8 + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  }
  for (let k = 0; k < 3; k++) {
    lo[k] -= cell * 3;
    hi[k] += cell * 3;
  }
  const D = lo.map((v, k) => Math.ceil((hi[k] - v) / cell)),
    [nx, ny, nz] = D,
    n = nx * ny * nz;
  let A = new Float32Array(n * 4);
  const occ = new Float32Array(n);
  const step = Math.max(1, Math.floor(g.nv / 400000));
  for (let i = 0; i < g.nv; i += step) {
    if (F[i * 8 + 1] < -4) continue;
    const c =
      ((((F[i * 8 + 2] - lo[2]) / cell) | 0) * ny + (((F[i * 8 + 1] - lo[1]) / cell) | 0)) * nx +
      (((F[i * 8] - lo[0]) / cell) | 0);
    A[c * 4] += S[i * 32 + 12];
    A[c * 4 + 1] += S[i * 32 + 13];
    A[c * 4 + 2] += S[i * 32 + 14];
    A[c * 4 + 3] += 1;
    occ[c] += 1;
  }
  for (let c = 0; c < n; c++) {
    const l = Math.hypot(A[c * 4], A[c * 4 + 1], A[c * 4 + 2]);
    if (l > 0) {
      const w = Math.min(1, A[c * 4 + 3] / 4);
      for (let k = 0; k < 3; k++) A[c * 4 + k] *= w / l;
      A[c * 4 + 3] = w;
    }
  }
  for (const st of [1, nx, nx * ny])
    for (let pass = 0; pass < 2; pass++) {
      const B = new Float32Array(n * 4);
      for (let c = st; c < n - st; c++)
        for (let k = 0; k < 4; k++)
          B[c * 4 + k] = (A[(c - st) * 4 + k] + 2 * A[c * 4 + k] + A[(c + st) * 4 + k]) * 0.25;
      A = B;
    }
  const out = new Uint32Array(n);
  for (let c = 0; c < n; c++) {
    const w = A[c * 4 + 3];
    if (w < 0.01) continue;
    const l = Math.hypot(A[c * 4], A[c * 4 + 1], A[c * 4 + 2]) || 1,
      s = Math.min(1, w * 6) / l;
    const q = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 127) & 255;
    out[c] =
      (q(A[c * 4] * s) |
        (q(A[c * 4 + 1] * s) << 8) |
        (q(A[c * 4 + 2] * s) << 16) |
        (Math.round(Math.min(1, occ[c] / 6) * 127) << 24)) >>>
      0;
  }
  return { data: out, o: lo, cell, D };
}

export const DMAP = 128,
  DCELL = 2.5;
export function bakeDepths(g, G) {
  const F = g.f;
  const fr = [];
  for (let pr = 0; pr < 13; pr++) {
    const a = ((pr > 4 ? pr - 5 : pr - 1) * Math.PI) / 4,
      k = Math.SQRT1_2;
    const u = pr === 0 ? [1, 0, 0] : [Math.cos(a), 0, Math.sin(a)];
    const v = pr === 0 ? [0, 0, 1] : pr < 5 ? [0, 1, 0] : [-Math.sin(a) * k, k, Math.cos(a) * k];
    fr.push([u, v, [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]]);
  }
  const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
  const C = G.o.map((o, k) => o + (G.D[k] * G.cell) / 2);
  const N = DMAP,
    M = N * N,
    out = new Float32Array(26 * M),
    org = [];
  const [nx, ny] = G.D,
    s8 = (w, k) => ((w << (24 - 8 * k)) >> 24) / 127;
  const step = Math.max(1, Math.floor(g.nv / 150000));
  const pts = new Float64Array(Math.ceil(g.nv / step) * 6);
  let np = 0;
  const memo = new Map();
  for (let i = 0; i < g.nv; i += step) {
    const x = F[i * 8],
      y = F[i * 8 + 1],
      z = F[i * 8 + 2];
    if (y < -4) continue;
    const c = ((((z - G.o[2]) / G.cell) | 0) * ny + (((y - G.o[1]) / G.cell) | 0)) * nx + (((x - G.o[0]) / G.cell) | 0);
    let q = memo.get(c);
    if (!q) {
      const w = G.data[c] | 0;
      const a = s8(w, 0),
        b = s8(w, 1),
        d = s8(w, 2);
      const l = Math.hypot(a, b, d) || 1;
      memo.set(c, (q = [a / l, b / l, d / l]));
    }
    pts[np] = x;
    pts[np + 1] = y;
    pts[np + 2] = z;
    pts[np + 3] = q[0];
    pts[np + 4] = q[1];
    pts[np + 5] = q[2];
    np += 6;
  }
  const cellOf = new Int32Array(np / 6),
    dep = new Float64Array(np / 6),
    fac = new Float64Array(np / 6),
    tmp = new Float32Array(M);
  const grow = (A, it) => {
    for (let k = 0; k < it; k++) {
      tmp.set(A);
      let any = false;
      for (let y = 1; y < N - 1; y++)
        for (let x = 1; x < N - 1; x++) {
          const c = y * N + x;
          if (tmp[c] > -1e8) continue;
          let s = 0,
            m = 0,
            t;
          if ((t = tmp[c + 1]) > -1e8) {
            s += t;
            m++;
          }
          if ((t = tmp[c - 1]) > -1e8) {
            s += t;
            m++;
          }
          if ((t = tmp[c + N]) > -1e8) {
            s += t;
            m++;
          }
          if ((t = tmp[c - N]) > -1e8) {
            s += t;
            m++;
          }
          if (m) {
            A[c] = s / m;
            any = true;
          }
        }
      if (!any) break;
    }
  };
  const best = new Float32Array(M),
    any = new Float32Array(M);
  for (let pr = 0; pr < 13; pr++) {
    const [u, v, n] = fr[pr];
    const o = [dot(u, ...C) - (N * DCELL) / 2, dot(v, ...C) - (N * DCELL) / 2];
    org.push(o);
    const [u0, u1, u2] = u,
      [v0, v1, v2] = v,
      [n0, n1, n2] = n,
      o0 = o[0],
      o1 = o[1];
    let cnt = 0;
    for (let i = 0; i < np; i += 6) {
      const x = pts[i],
        y = pts[i + 1],
        z = pts[i + 2];
      const cx = Math.floor((u0 * x + u1 * y + u2 * z - o0) / DCELL),
        cy = Math.floor((v0 * x + v1 * y + v2 * z - o1) / DCELL);
      if (cx < 0 || cy < 0 || cx >= N || cy >= N) continue;
      cellOf[cnt] = cy * N + cx;
      dep[cnt] = n0 * x + n1 * y + n2 * z;
      fac[cnt++] = n0 * pts[i + 3] + n1 * pts[i + 4] + n2 * pts[i + 5];
    }
    for (let sd = 0; sd < 2; sd++) {
      const sg = sd ? -1 : 1;
      best.fill(-1e9);
      any.fill(-1e9);
      for (let i = 0; i < cnt; i++) {
        const c = cellOf[i],
          d = dep[i] * sg;
        if (fac[i] * sg > 0.75 && d > best[c]) best[c] = d;
        if (d > any[c]) any[c] = d;
      }
      grow(best, 3);
      for (let c = 0; c < M; c++) if (best[c] < -1e8) best[c] = any[c];
      grow(best, 12);
      const d0 = dot(n, ...C) * sg;
      for (let c = 0; c < M; c++) out[(pr * 2 + sd) * M + c] = (best[c] < -1e8 ? d0 : best[c]) * sg;
    }
  }
  return { data: out, org };
}

export const FCELL = 2.5;
export function bakeForm(g, G) {
  const F = g.f,
    S = new Int8Array(g.b.buffer, g.b.byteOffset, g.b.byteLength);
  const o = [G.o[0], G.o[2]],
    w = Math.ceil((G.D[0] * G.cell) / FCELL),
    h = Math.ceil((G.D[2] * G.cell) / FCELL),
    n = w * h;
  const top = new Float32Array(n).fill(-6),
    A = new Float32Array(n * 4);
  const step = Math.max(1, Math.floor(g.nv / 300000));
  for (let i = 0; i < g.nv; i += step) {
    const y = F[i * 8 + 1];
    if (y < -3) continue;
    const c = (((F[i * 8 + 2] - o[1]) / FCELL) | 0) * w + (((F[i * 8] - o[0]) / FCELL) | 0);
    if (y > top[c]) top[c] = y;
    const nx = S[i * 32 + 12] / 127,
      nz = S[i * 32 + 14] / 127,
      l = Math.hypot(nx, nz);
    if (l < 0.5 || y < 1) continue;
    A[c * 4] += nx;
    A[c * 4 + 1] += nz;
    A[c * 4 + 2] += (nx * nx - nz * nz) / l;
    A[c * 4 + 3] += (2 * nx * nz) / l;
  }
  const blur = (src, ch, r, it) => {
    let a = Float32Array.from(src),
      b = new Float32Array(a.length);
    for (let k = 0; k < it; k++)
      for (const [len, cnt, st, cs] of [
        [w, h, 1, w],
        [h, w, w, 1],
      ]) {
        for (let j = 0; j < cnt; j++)
          for (let q = 0; q < ch; q++) {
            const at = (i) => a[(j * cs + Math.min(len - 1, Math.max(0, i)) * st) * ch + q];
            let s = 0;
            for (let i = -r; i <= r; i++) s += at(i);
            for (let i = 0; i < len; i++) {
              b[(j * cs + i * st) * ch + q] = s / (2 * r + 1);
              s += at(i + r + 1) - at(i - r);
            }
          }
        [a, b] = [b, a];
      }
    return a;
  };
  const T = blur(top, 1, 2, 2),
    M = blur(A, 4, 3, 2),
    R = blur(A, 4, 7, 2);
  let C = Float32Array.from(top);
  for (const [len, cnt, st, cs] of [
    [w, h, 1, w],
    [h, w, w, 1],
  ]) {
    const B = new Float32Array(n);
    for (let j = 0; j < cnt; j++)
      for (let i = 0; i < len; i++) {
        let m = -6;
        for (let k = -3; k <= 3; k++) m = Math.max(m, C[j * cs + Math.min(len - 1, Math.max(0, i + k)) * st]);
        B[j * cs + i * st] = m;
      }
    C = B;
  }
  C = blur(C, 1, 2, 2);
  const out = new Uint32Array(n * 2),
    q8 = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 127) & 255,
    u8 = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  const at = (x, y) => T[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = y * w + x;
      let bx = (at(x - 2, y) - at(x + 2, y)) / (4 * FCELL),
        bz = (at(x, y - 2) - at(x, y + 2)) / (4 * FCELL);
      const ml = Math.hypot(M[c * 4], M[c * 4 + 1]) || 1,
        gl = Math.hypot(bx, bz);
      bx += (M[c * 4] / ml) * 0.3;
      bz += (M[c * 4 + 1] / ml) * 0.3;
      const l = Math.hypot(bx, bz) || 1;
      const ang = Math.atan2(R[c * 4 + 3], R[c * 4 + 2]) / 2 + Math.PI / 2;
      const ax = ((Math.round(ang / (Math.PI / 4)) % 4) + 4) % 4;
      out[c * 2] = (q8(bx / l) | (q8(bz / l) << 8) | (q8(C[c] / 20 - 0.5) << 16) | (q8(T[c] / 20 - 0.5) << 24)) >>> 0;
      out[c * 2 + 1] = (ax | (u8(gl / 2) << 8)) >>> 0;
    }
  return { data: out, o, D: [w, h], off: Math.ceil(G.data.length / 4) * 4 };
}

export function bakeRegions(Fm) {
  const [w, h] = Fm.D,
    n = w * h,
    s8 = (v, k) => ((v << (24 - 8 * k)) >> 24) / 127;
  const out = new Uint32Array(n);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const cnt = [0, 0, 0, 0];
      let mx = 0,
        mz = 0;
      for (let j = -4; j <= 4; j++)
        for (let i = -4; i <= 4; i++) {
          const c = Math.min(h - 1, Math.max(0, y + j)) * w + Math.min(w - 1, Math.max(0, x + i));
          const g = (Fm.data[c * 2 + 1] >> 8) & 255;
          cnt[Fm.data[c * 2 + 1] & 3] += 16 + g;
          mx += s8(Fm.data[c * 2] | 0, 0);
          mz += s8(Fm.data[c * 2] | 0, 1);
        }
      let ax = 0;
      for (let k = 1; k < 4; k++) if (cnt[k] > cnt[ax]) ax = k;
      const a = (ax * Math.PI) / 4;
      out[y * w + x] = ax | (mx * -Math.sin(a) + mz * Math.cos(a) < 0 ? 4 : 0);
    }
  return out;
}
