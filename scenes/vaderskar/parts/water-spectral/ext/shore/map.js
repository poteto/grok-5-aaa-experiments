function edt(mask, n, idx) {
  const g = new Float32Array(n * n),
    INF = 1e10;
  const last = new Int32Array(n).fill(-1);
  for (let j = 0; j < n; j++)
    for (let i = 0, k = j * n; i < n; i++, k++) {
      if (mask[k]) last[i] = j;
      const l = last[i];
      g[k] = l < 0 ? INF : (j - l) * (j - l);
      if (idx) idx[k] = l < 0 ? k : l * n + i;
    }
  last.fill(-1);
  for (let j = n - 1; j >= 0; j--)
    for (let i = 0, k = j * n; i < n; i++, k++) {
      if (mask[k]) last[i] = j;
      const l = last[i];
      if (l >= 0) {
        const d = (l - j) * (l - j);
        if (d < g[k]) {
          g[k] = d;
          if (idx) idx[k] = l * n + i;
        }
      }
    }
  const f = new Float64Array(n),
    v = new Int32Array(n),
    z = new Float64Array(n + 1),
    src = new Int32Array(n);
  for (let j = 0; j < n; j++) {
    const off = j * n;
    let any = false;
    for (let q = 0; q < n; q++) {
      f[q] = g[off + q];
      if (f[q] < INF) any = true;
      if (idx) src[q] = idx[off + q];
    }
    if (!any) continue;
    let k = 0;
    v[0] = 0;
    z[0] = -1e20;
    z[1] = 1e20;
    for (let q = 1; q < n; q++) {
      const fq = f[q] + q * q;
      let s;
      for (;;) {
        const p = v[k];
        s = (fq - (f[p] + p * p)) / (2 * (q - p));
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
      const p = v[k];
      g[off + q] = (q - p) * (q - p) + f[p];
      if (idx) idx[off + q] = src[p];
    }
  }
  return g;
}
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function sampler(T) {
  const grids = [];
  for (const D of T.details || []) if (D.heights && D.bounds) grids.push(D);
  if (T.heights && T.bounds && T.width)
    grids.push({ bounds: T.bounds, width: T.width, rows: T.rows || T.width, heights: T.heights });
  if (!grids.length) return (x, z) => T.height(x, z);
  const G = grids.map((g) => ({
    x0: g.bounds.minX,
    z0: g.bounds.minZ,
    x1: g.bounds.maxX,
    z1: g.bounds.maxZ,
    w: g.width,
    h: g.rows || g.height,
    d: g.heights,
    sx: g.width / (g.bounds.maxX - g.bounds.minX),
    sz: (g.rows || g.height) / (g.bounds.maxZ - g.bounds.minZ),
  }));
  const fast = (x, z) => {
    for (let q = 0; q < G.length; q++) {
      const g = G[q];
      if (x < g.x0 || z < g.z0 || x > g.x1 || z > g.z1) continue;
      const u = Math.min(g.w - 1.001, Math.max(0, (x - g.x0) * g.sx - 0.5)),
        v = Math.min(g.h - 1.001, Math.max(0, (z - g.z0) * g.sz - 0.5));
      const i = u | 0,
        j = v | 0,
        a = u - i,
        b = v - j,
        k = j * g.w + i,
        d = g.d;
      return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + g.w] * (1 - a) + d[k + g.w + 1] * a) * b;
    }
    return T.height(x, z);
  };
  return fast;
}

const hh = (x, y, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296 - 0.5;
};
function vn(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hh(i, j, s),
    b = hh(i + 1, j, s),
    c = hh(i, j + 1, s),
    d = hh(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm2 = (x, y, s) =>
  vn(x, y, s) * 1.4 + vn(x * 2.3 + 5, y * 2.3, s + 1) * 0.7 + vn(x * 5.1, y * 5.1 + 3, s + 2) * 0.35;

function boxBlur(a, n, r) {
  const t = new Float32Array(n * n),
    o = new Float32Array(n * n),
    cl = (i) => (i < 0 ? 0 : i >= n ? n - 1 : i),
    w = 1 / (2 * r + 1);
  for (let j = 0; j < n; j++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += a[j * n + cl(i)];
    for (let i = 0; i < n; i++) {
      t[j * n + i] = s * w;
      s += a[j * n + cl(i + r + 1)] - a[j * n + cl(i - r)];
    }
  }
  const acc = new Float64Array(n);
  for (let j = -r; j <= r; j++) {
    const o0 = cl(j) * n;
    for (let i = 0; i < n; i++) acc[i] += t[o0 + i];
  }
  for (let j = 0; j < n; j++) {
    const a0 = cl(j + r + 1) * n,
      b0 = cl(j - r) * n,
      o0 = j * n;
    for (let i = 0; i < n; i++) {
      o[o0 + i] = acc[i] * w;
      acc[i] += t[a0 + i] - t[b0 + i];
    }
  }
  return o;
}

function coastShape(H, near, N, cell) {
  const M = N >> 2,
    c4 = cell * 4,
    land = new Float32Array(M * M),
    hi = new Float32Array(M * M);
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      let l = 0,
        h = 0;
      for (let v = 0; v < 4; v++)
        for (let u = 0; u < 4; u++) {
          const y = H[(j * 4 + v) * N + i * 4 + u];
          if (y > 0) {
            l++;
            h += Math.min(y, 12);
          }
        }
      land[j * M + i] = l / 16;
      hi[j * M + i] = h / 16;
    }
  const r1 = Math.max(1, Math.round(14 / c4)),
    r2 = Math.max(1, Math.round(32 / c4));
  const L1 = boxBlur(boxBlur(land, M, r1), M, r1),
    L2 = boxBlur(boxBlur(land, M, r2), M, r2),
    H1 = boxBlur(boxBlur(hi, M, r1), M, r1);
  const cv = new Float32Array(M * M),
    rs = new Float32Array(M * M);
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      const nk = near[(j * 4 + 2) * N + i * 4 + 2],
        q = (((nk / N) | 0) >> 2) * M + ((nk % N) >> 2);
      cv[j * M + i] = (0.5 - L1[q]) * 1.6 + (0.5 - L2[q]) * 1.2;
      rs[j * M + i] = H1[q] / Math.max(L1[q], 0.05);
    }
  const r3 = Math.max(1, Math.round(8 / c4));
  const C = boxBlur(boxBlur(cv, M, r3), M, r3),
    R = boxBlur(boxBlur(rs, M, r3), M, r3);
  const at = (A, i, j) => {
    const x = Math.min(M - 1.001, Math.max(0, (i + 0.5) / 4 - 0.5)),
      y = Math.min(M - 1.001, Math.max(0, (j + 0.5) / 4 - 0.5)),
      a = x | 0,
      b = y | 0,
      fx = x - a,
      fy = y - b,
      k = b * M + a;
    return (A[k] * (1 - fx) + A[k + 1] * fx) * (1 - fy) + (A[k + M] * (1 - fx) + A[k + M + 1] * fx) * fy;
  };
  return { convex: (i, j) => at(C, i, j), rise: (i, j) => at(R, i, j), land: (i, j) => at(L2, i, j) };
}

export function bakeShore(ctx, fld, N = 1024) {
  const T = ctx.terrain,
    L = ctx.layout;
  let hf = sampler(T);
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  const fc = fld.ext / fld.N;
  for (let j = 0; j < fld.N; j++)
    for (let i = 0; i < fld.N; i++)
      if (fld.data[(j * fld.N + i) * 4] > -3) {
        const x = fld.x0 + i * fc,
          z = fld.z0 + j * fc;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
  if (x1 < x0) {
    x0 = fld.x0;
    z0 = fld.z0;
    x1 = x0 + fld.ext;
    z1 = z0 + fld.ext;
  }
  let bad = 0;
  for (let k = 0; k < 200; k++) {
    const x = x0 + ((k * 0.618) % 1) * (x1 - x0),
      z = z0 + ((k * 0.377) % 1) * (z1 - z0);
    const a = T.height(x, z);
    if (Math.abs(a) < 4 && Math.abs(a - hf(x, z)) > 0.3) bad++;
  }
  if (bad > 6) hf = (x, z) => T.height(x, z);
  else {
    let fix = null,
      nf = 0;
    const FN = fld.N;
    for (let j = 0; j < FN; j++)
      for (let i = 0; i < FN; i++) {
        const a = fld.data[(j * FN + i) * 4];
        if (a > 3 || a < -3) continue;
        if (Math.abs(a - hf(fld.x0 + (i + 0.5) * fc, fld.z0 + (j + 0.5) * fc)) < 0.4) continue;
        fix ||= new Uint8Array(FN * FN);
        nf++;
        for (let v = Math.max(0, j - 1); v <= Math.min(FN - 1, j + 1); v++)
          for (let u = Math.max(0, i - 1); u <= Math.min(FN - 1, i + 1); u++) fix[v * FN + u] = 1;
      }
    if (nf > 4000) hf = (x, z) => T.height(x, z);
    else if (fix) {
      const g = hf;
      hf = (x, z) => {
        const i = ((x - fld.x0) / fc) | 0,
          j = ((z - fld.z0) / fc) | 0;
        return i >= 0 && j >= 0 && i < FN && j < FN && fix[j * FN + i] ? T.height(x, z) : g(x, z);
      };
    }
  }
  const ext = Math.min(fld.ext, Math.max(x1 - x0, z1 - z0) + 100);
  const ox = (x0 + x1) / 2 - ext / 2,
    oz = (z0 + z1) / 2 - ext / 2,
    cell = ext / N;
  const n2 = N * N,
    H = new Float32Array(n2);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const h = hf(ox + (i + 0.5) * cell, oz + (j + 0.5) * cell);
      H[j * N + i] = Number.isFinite(h) ? h : -20;
    }
  const mask = new Uint8Array(n2),
    near = new Int32Array(n2);
  for (let k = 0; k < n2; k++) mask[k] = H[k] > 0 ? 1 : 0;
  const dO = edt(mask, N, near);
  for (let k = 0; k < n2; k++) mask[k] ^= 1;
  const dI = edt(mask, N);
  const mB = new Uint8Array(n2);
  const stamp = (cx, cz, r, inside) => {
    const i0 = Math.max(0, Math.floor((cx - r - ox) / cell)),
      i1 = Math.min(N - 1, Math.ceil((cx + r - ox) / cell));
    const j0 = Math.max(0, Math.floor((cz - r - oz) / cell)),
      j1 = Math.min(N - 1, Math.ceil((cz + r - oz) / cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) if (inside(ox + (i + 0.5) * cell, oz + (j + 0.5) * cell)) mB[j * N + i] = 1;
  };
  const box = (cx, cz, rot, hw, hd, ell) => {
    const c = Math.cos(rot),
      s = Math.sin(rot);
    stamp(cx, cz, Math.hypot(hw, hd) + cell, (x, z) => {
      const dx = x - cx,
        dz = z - cz,
        u = c * dx - s * dz,
        v = s * dx + c * dz;
      return ell ? (u / hw) ** 2 + (v / hd) ** 2 < 1 : Math.abs(u) < hw && Math.abs(v) < hd;
    });
  };
  for (const J of L.jetties || []) {
    const dx = J.x1 - J.x0,
      dz = J.z1 - J.z0,
      len = Math.hypot(dx, dz);
    if (!(len > 0)) continue;
    const rot = Math.atan2(-dz, dx),
      hw = Math.max((J.w || 2) / 2, cell * 0.6);
    if (J.style === 'pile') {
      const n = Math.max(1, Math.round(len / 2.5));
      for (let q = 0; q <= n; q++)
        for (const sd of [-1, 1]) {
          const t = q / n,
            px = J.x0 + dx * t - (dz / len) * sd * hw * 0.9,
            pz = J.z0 + dz * t + (dx / len) * sd * hw * 0.9;
          box(px, pz, rot, cell * 0.75, cell * 0.75);
        }
    } else box((J.x0 + J.x1) / 2, (J.z0 + J.z1) / 2, rot, len / 2, hw);
  }
  for (const P of L.props || [])
    if (/boat/.test(P.kind || '') && (/afloat/.test(P.kind) || (P.y ?? 1) < 0.3))
      box(P.x, P.z, P.rotY || 0, (P.w || 4) * 0.46, (P.d || 1.5) * 0.45, true);
  for (const B of L.buildings || []) if ((B.y ?? 5) < 1.2 && B.w && B.d) box(B.x, B.z, B.rotY || 0, B.w / 2, B.d / 2);
  const dB = edt(mB, N);
  const slopeAt = (k) => {
    const i = k % N,
      j = (k / N) | 0,
      r = Math.max(1, Math.round(1.5 / cell));
    const a = H[j * N + Math.max(0, i - r)],
      b = H[j * N + Math.min(N - 1, i + r)],
      c = H[Math.max(0, j - r) * N + i],
      d = H[Math.min(N - 1, j + r) * N + i];
    return Math.sqrt((b - a) * (b - a) + (d - c) * (d - c)) / (2 * r * cell);
  };
  const out = new Float32Array(n2 * 16),
    o1 = n2 * 4,
    o2 = n2 * 8,
    o3 = n2 * 12;
  const D = new Float32Array(n2);
  for (let k = 0; k < n2; k++) {
    let d = H[k] > 0 ? -(Math.sqrt(dI[k]) - 0.5) * cell : (Math.sqrt(dO[k]) - 0.5) * cell;
    D[k] = Math.max(-60, Math.min(120, d));
  }
  const S = boxBlur(D, N, 3);
  const shape = coastShape(H, near, N, cell);
  const ga = 0.6,
    gc = Math.cos(ga),
    gs = Math.sin(ga);
  const SL = new Float32Array(n2).fill(-1);
  const slopeOf = (k) => {
    const nk = near[k];
    let sl = SL[nk];
    if (sl < 0) sl = SL[nk] = Math.min(3, slopeAt(nk));
    return sl;
  };
  const fcol = new Int32Array(N),
    frow = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    fcol[i] = Math.min(fld.N - 1, Math.max(0, ((ox + (i + 0.5) * cell - fld.x0) / fc) | 0));
    frow[i] = Math.min(fld.N - 1, Math.max(0, ((oz + (i + 0.5) * cell - fld.z0) / fc) | 0)) * fld.N;
  }
  const shelterAt = (i, j) => {
    const fk = (frow[j] + fcol[i]) * 4;
    return Math.max(1 - sm(0.18, 0.5, fld.data[fk + 2]), (1 - sm(0.1, 0.3, fld.data[fk + 3])) * 0.8);
  };
  const M = N >> 1,
    C = new Float32Array(M * M * 8);
  for (let cj = 0; cj < M; cj++)
    for (let ci = 0; ci < M; ci++) {
      const i = ci * 2,
        j = cj * 2,
        k = j * N + i,
        o = (cj * M + ci) * 8;
      const h = (H[k] + H[k + 1] + H[k + N] + H[k + N + 1]) * 0.25,
        d = (D[k] + D[k + 1] + D[k + N] + D[k + N + 1]) * 0.25;
      const inBed = h < 2.5 && h > -10,
        inShoal = d > -8 && d < 50;
      C[o + 1] = 1;
      C[o + 5] = h < 0 ? 1 : 0;
      C[o + 6] = d <= -8 ? 0.3 : 9;
      if (!inBed && !inShoal) continue;
      const x = ox + (i + 1) * cell,
        z = oz + (j + 1) * cell,
        dd = d > 0 ? d : 0,
        shel = shelterAt(i, j);
      const mac = fbm2(x / 14, z / 14, 11);
      if (inBed) {
        const dep = h < 0 ? -h : 0,
          steep = sm(0.15, 0.6, slopeOf(k)),
          nearS = 1 - sm(1, 9, dd);
        const w0 = 0.2 + 0.5 * steep * nearS + 0.15 * nearS + fbm2(x / 11, z / 11, 21),
          w1 = 0.5 + fbm2(x / 11, z / 11, 31);
        const w2 = 0.2 + 0.3 * shel * (1 - steep) * (1 - nearS * 0.6) + fbm2(x / 11, z / 11, 41),
          w3 = 0.05 + 0.3 * sm(0.4, 1.5, dep) + fbm2(x / 11, z / 11, 51);
        const mx = Math.max(w0, w1, w2, w3) - 0.3;
        C[o] = Math.min(1, Math.max(0, (w0 - mx) / 0.3));
        C[o + 1] = Math.min(1, Math.max(0, (w1 - mx) / 0.3));
        C[o + 2] = Math.min(1, Math.max(0, (w2 - mx) / 0.3));
        C[o + 3] = Math.min(1, Math.max(0, (w3 - mx) / 0.3));
        C[o + 4] = mac;
      }
      if (!inShoal) continue;
      const gx = S[k + 1] - S[i > 0 ? k - 1 : k],
        gz = S[k + N] - S[j > 0 ? k - N : k],
        gl = Math.sqrt(gx * gx + gz * gz) || 1;
      const cvx = shape.convex(i, j),
        rise = shape.rise(i, j);
      const u = gc * x + gs * z,
        v = -gs * x + gc * z;
      const wx = vn(x / 17, z / 17, 83) * 14,
        wz = vn(x / 17, z / 17, 84) * 14;
      const broad = fbm2(x / 55, z / 55, 61),
        mid = fbm2((u + wx) / 20, (v + wz) / 11, 81);
      const fine = vn((u - wz) / 9, (v + wx) / 6, 71) * 1.2 + vn(x / 4.5, z / 4.5, 72) * 0.6,
        side = fbm2(x / 25, z / 25, 91);
      const point = sm(0.08, 0.45, cvx + broad * 0.25);
      const steepS = sm(1.8, 2.8, rise) * (1 - point * 0.6);
      const bay = Math.max(sm(0.1, 0.4, -cvx), shel * 0.8) * (1 - point);
      const pick = sm(-0.2, 0.25, broad + 0.05);
      const along = Math.abs((gx * gc + gz * gs) / gl);
      const lone = 1 - sm(0.08, 0.3, shape.land(i, j));
      const dirK = (0.45 + 1.0 * along * along) * (0.35 + 1.3 * sm(-0.35, 0.35, side + mid * 0.6));
      const reach =
        (1 + 20 * point * (0.35 + 0.65 * pick) * (1 - 0.3 * lone) * dirK + 5 * sm(0.2, 0.5, broad) * (1 - point)) *
        (1 - 0.8 * steepS);
      const q =
        (dd + (mid * 13 + fine * 5) * Math.min(1, 0.3 + reach / 10) * sm(0, 5, dd + 1.5)) / Math.max(reach, 0.5);
      const qp = q > 0 ? q : 0;
      let rock = 0.25 + 1.7 * qp * Math.sqrt(qp) + 6 * sm(0.85, 1.35, q) + (mid * 1.0 + fine * 0.7) * sm(0, 4, dd);
      rock = Math.max(rock, 0.15 + dd * 0.03);
      const floorD = 0.6 + dd * 0.14 + mid * 0.6 + 6 * sm(8, 22, dd + mid * 8);
      const edge = 0.3 + dd * (0.9 + 1.5 * steepS) + fine * 0.5;
      const shoal = Math.min(edge, rock, 9 + (floorD - 9) * sm(0.3, 0.8, bay));
      const alg = sm(0.1, 0.5, point) * sm(-0.15, 0.15, side + 0.1) * (1 - sm(0.3, 0.8, shel));
      C[o + 6] = Math.max(0.05, Math.min(9, shoal + 8 * sm(36, 46, dd)));
      C[o + 7] = alg > 0.05 ? alg : -bay;
    }
  for (let j = 0; j < N; j++) {
    const jm = (j > 0 ? j - 1 : 0) * N,
      jp = (j < N - 1 ? j + 1 : N - 1) * N,
      fr = frow[j];
    const cj = j >> 1,
      cj2 = Math.min(M - 1, Math.max(0, cj + (j & 1 ? 1 : -1)));
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        k4 = k * 4,
        h = H[k],
        sl = slopeOf(k);
      let d = D[k];
      if (d < cell * 1.5 && d > -cell * 1.5) d = Math.max(-cell * 1.5, Math.min(cell * 1.5, -h / Math.max(sl, 0.08)));
      const fk = (fr + fcol[i]) * 4;
      out[k4] = d;
      out[k4 + 1] = h < -30 ? -30 : h > 60 ? 60 : h;
      out[k4 + 2] = sl;
      out[k4 + 3] = Math.max(1 - sm(0.18, 0.5, fld.data[fk + 2]), (1 - sm(0.1, 0.3, fld.data[fk + 3])) * 0.8);
      const db = Math.min(60, Math.max(0, (Math.sqrt(dB[k]) - 0.5) * cell)),
        dd = d > 0 ? d : 0;
      out[o1 + k4] = db;
      out[o1 + k4 + 1] = db < dd ? db : dd;
      const ci = i >> 1,
        A = (cj * M + ci) * 8;
      if (d < -10 || (d > 52 && h < -11)) {
        out[o2 + k4 + 1] = 1;
        out[o3 + k4 + 1] = C[A + 5];
        out[o3 + k4 + 2] = C[A + 6];
        continue;
      }
      const gx = S[k + (i < N - 1 ? 1 : 0)] - S[k - (i > 0 ? 1 : 0)],
        gz = S[jp + i] - S[jm + i],
        gl = Math.sqrt(gx * gx + gz * gz) || 1;
      out[o1 + k4 + 2] = gx / gl;
      out[o1 + k4 + 3] = gz / gl;
      let ci2 = ci + (i & 1 ? 1 : -1);
      ci2 = ci2 < 0 ? 0 : ci2 >= M ? M - 1 : ci2;
      const B = (cj * M + ci2) * 8,
        E = (cj2 * M + ci) * 8,
        F = (cj2 * M + ci2) * 8;
      for (let q = 0; q < 4; q++)
        out[o2 + k4 + q] = C[A + q] * 0.5625 + (C[B + q] + C[E + q]) * 0.1875 + C[F + q] * 0.0625;
      for (let q = 0; q < 4; q++)
        out[o3 + k4 + q] = C[A + 4 + q] * 0.5625 + (C[B + 4 + q] + C[E + 4 + q]) * 0.1875 + C[F + 4 + q] * 0.0625;
      out[o3 + k4 + 1] = sm(0.3, 5, dd + out[o3 + k4] * 2.5) * sm(0, 0.25, h < 0 ? -h : 0);
    }
  }
  const mH = new Uint8Array(M * M),
    hc2 = cell * 2;
  for (const B of L.buildings || []) {
    if (!B.w || !B.d || B.kind === 'lighthouse') continue;
    const bi = ((B.x - ox) / cell) | 0,
      bj = ((B.z - oz) / cell) | 0;
    if (bi < 0 || bj < 0 || bi >= N || bj >= N || D[bj * N + bi] < -25) continue;
    const c = Math.cos(B.rotY || 0),
      sn = Math.sin(B.rotY || 0),
      r = Math.hypot(B.w, B.d) / 2 + hc2;
    for (let j = Math.max(0, ((B.z - r - oz) / hc2) | 0); j <= Math.min(M - 1, ((B.z + r - oz) / hc2) | 0); j++)
      for (let i = Math.max(0, ((B.x - r - ox) / hc2) | 0); i <= Math.min(M - 1, ((B.x + r - ox) / hc2) | 0); i++) {
        const dx = ox + (i + 0.5) * hc2 - B.x,
          dz = oz + (j + 0.5) * hc2 - B.z;
        if (Math.abs(c * dx - sn * dz) < B.w / 2 + hc2 * 0.4 && Math.abs(sn * dx + c * dz) < B.d / 2 + hc2 * 0.4)
          mH[j * M + i] = 1;
      }
  }
  const dH = edt(mH, M),
    house = new Float32Array(M * M);
  for (let k = 0; k < M * M; k++) house[k] = Math.min(80, Math.max(0, (Math.sqrt(dH[k]) - 0.3) * hc2));
  return { data: out, N, x0: ox, z0: oz, ext, cell, height: hf, house, M };
}
