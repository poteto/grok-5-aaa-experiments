const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const GUST = {
  uh: 2.6,
  c: 3.4,
  len: 64,
  wid: 48,
  na: 256,
  nc: 128,
  turb: 0.45,
  grass: { f: 1.2, zeta: 0.3, k: 0.026, max: 0.6 },
  shrub: { f: 1.8, zeta: 0.22, k: 0.006, max: 0.25 },
  cu: 6,
  cc: 5.5,
  clen: 256,
  cwid: 128,
  cna: 512,
  cnc: 64,
  trunks: [0.33, 0.55, 0.95],
  trunkZeta: 0.1,
  branch: { f: 1.1, zeta: 0.25 },
  tex: 128,
  cycles: 8,
  trunkAmp: 0.011,
  branchAmp: 0.08,
  grassBuff: 0.02,
  offA: 36,
  offC: 22,
  offT: 0,
};
export const ENABLED = true;
export const GAINS = { grass: 1.15, buff: 1, trunk: 1, branch: 1, tbuff: 1, sheen: 1.1, wake: 1.35, tsheen: 1.3 };
export const GH = 26;
export const GN = GUST.na * GUST.nc,
  GM = GUST.cna * GUST.cnc;
export const GO = { meadow: 2, canopy: 2 + GN, canopy2: 2 + GN + GM, tex: 2 + GN + 2 * GM };
function rng(seed) {
  let h = seed >>> 0;
  return () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (2 * Math.PI) / len,
      wr = Math.cos(a),
      wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k,
          q = p + len / 2,
          xr = re[q] * cr - im[q] * ci,
          xi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - xr;
        im[q] = im[p] - xi;
        re[p] += xr;
        im[p] += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}
function noise(nx, ny, amp, R) {
  const re = new Float64Array(nx * ny),
    im = new Float64Array(nx * ny);
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const kx = x < nx / 2 ? x : x - nx,
        ky = y < ny / 2 ? y : y - ny,
        a = amp(kx, ky);
      if (!(a > 0)) continue;
      const m = a * Math.sqrt(-2 * Math.log(R() + 1e-12)),
        p = TAU * R();
      re[y * nx + x] = m * Math.cos(p);
      im[y * nx + x] = m * Math.sin(p);
    }
  for (let y = 0; y < ny; y++) fft(re.subarray(y * nx, y * nx + nx), im.subarray(y * nx, y * nx + nx));
  const cr = new Float64Array(ny),
    ci = new Float64Array(ny);
  for (let x = 0; x < nx; x++) {
    for (let y = 0; y < ny; y++) {
      cr[y] = re[y * nx + x];
      ci[y] = im[y * nx + x];
    }
    fft(cr, ci);
    for (let y = 0; y < ny; y++) re[y * nx + x] = cr[y];
  }
  let s = 0;
  for (let i = 0; i < re.length; i++) s += re[i] * re[i];
  s = 1 / Math.sqrt(s / re.length || 1);
  for (let i = 0; i < re.length; i++) re[i] *= s;
  return re;
}
const band =
  (len, wid, lo, hi, stretch = 1) =>
  (kx, ky) => {
    const k = Math.hypot(kx / len, ky / wid / stretch);
    if (!k) return 0;
    const l = 1 / k;
    return l < lo || l > hi ? 0 : Math.pow(l, 5 / 6 + 0.5) * smooth(lo, lo * 1.5, l);
  };
function respond(u, n, dt, f, zeta, out) {
  const w = TAU * f,
    sub = Math.max(1, Math.ceil((w * dt) / 0.3)),
    h = dt / sub,
    loops = Math.min(6, Math.ceil(4 / (zeta * w) / (n * dt))),
    w2 = w * w,
    c = 2 * zeta * w;
  let x = u[0],
    v = 0;
  for (let l = 0; l <= loops; l++)
    for (let i = n - 1; i >= 0; i--) {
      const a = u[(i + 1) % n],
        b = u[i];
      for (let s = 1; s <= sub; s++) {
        const e = a + ((b - a) * s) / sub;
        v += (w2 * (e - x) - c * v) * h;
        x += v * h;
      }
      if (l === loops) out[i] = x;
    }
}
export const equil = (P, u) => {
  const c = (P.k * u * u) / P.max;
  return (P.max * c) / Math.pow(1 + Math.pow(c, 1.5), 1 / 1.5);
};
function sweeps(F, C, nx, ny, len, wid, count, size, R, strength) {
  const da = len / nx,
    dc = wid / ny;
  for (let k = 0; k < count; k++) {
    const L = size[0] * (0.6 + 0.9 * R()),
      W = size[1] * (0.6 + 0.9 * R()),
      s = strength * (0.5 + 1.0 * R() * R()),
      skew = (R() - 0.5) * 0.9,
      side = (R() - 0.5) * 1.2,
      bow = 0.3 * R();
    const ia = Math.ceil((3.2 * L) / da),
      ic = Math.ceil((2.2 * W) / dc),
      i0 = (R() * nx) | 0,
      j0 = (R() * ny) | 0;
    for (let j = -ic; j <= ic; j++) {
      const y = (j * dc) / W,
        gy = Math.exp(-y * y * 1.3) * smooth(2.2, 1.6, Math.abs(y));
      if (gy < 0.005) continue;
      const row = ((((j0 + j) % ny) + ny) % ny) * nx;
      for (let i = -ia; i <= ia / 2; i++) {
        const x = (i * da) / L + skew * y * 0.4 + bow * y * y;
        const g = x > 0 ? Math.exp(-(x * x) / 0.1) : Math.exp(x * 1.4) * smooth(-2.8, -1.8, x);
        if (g < 0.003) continue;
        const o = row + ((((i0 + i) % nx) + nx) % nx);
        F[o] += s * g * gy;
        if (C) C[o] += s * g * gy * (side + 0.6 * y);
      }
    }
  }
}
export function stats(A) {
  let m = 0,
    q = 0;
  for (let i = 0; i < A.length; i++) m += A[i];
  m /= A.length;
  for (let i = 0; i < A.length; i++) q += (A[i] - m) ** 2;
  return [m, Math.sqrt(q / A.length)];
}
const normalise = (A) => {
  const [m, s] = stats(A);
  for (let i = 0; i < A.length; i++) A[i] = (A[i] - m) / (s || 1);
  return A;
};
function motionTex(R, fh, zeta, vm) {
  return noise(
    GUST.tex,
    GUST.tex,
    (kx, ky) => {
      const r = Math.hypot(kx, ky) / GUST.cycles;
      if (r < 0.3 || r > 2) return 0;
      return (
        (Math.sqrt(vm / Math.pow(1 + (r * fh) / vm, 5 / 3)) / Math.hypot(1 - r * r, 2 * zeta * r)) * smooth(0.3, 0.6, r)
      );
    },
    R,
  );
}
export function buildGusts(wind, seed = 11) {
  const G = GUST,
    R = rng(seed),
    sc = clamp(wind.speed / 3, 0, 2);
  const nx = G.na,
    ny = G.nc,
    N = nx * ny,
    cx = G.cna,
    cy = G.cnc,
    M = cx * cy,
    T = G.tex * G.tex;
  const block = new Float32Array((N + 2 * M + T + 2) * 4),
    data = block.subarray(8);
  const broad = noise(nx, ny, band(G.len, G.wid, 10, 40, 1.2), R),
    fine = noise(nx, ny, band(G.len, G.wid, 1.6, 5, 1.8), R),
    cross = noise(nx, ny, band(G.len, G.wid, 2, 9), R);
  const sw = new Float64Array(N),
    swc = new Float64Array(N);
  sweeps(sw, swc, nx, ny, G.len, G.wid, 90, [3.6, 6.5], R, 1);
  const U = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const env = smooth(-1.3, 1.3, broad[i]);
    U[i] = 0.35 * broad[i] + 2.4 * Math.sqrt(sw[i]) * (0.75 + 0.5 * env) + 0.22 * fine[i] * (0.7 + 0.5 * env);
  }
  normalise(U);
  const [cm, cs] = stats(swc);
  const row = new Float64Array(nx),
    rowc = new Float64Array(nx),
    rows = new Float64Array(nx),
    out = new Float64Array(nx),
    dt = G.len / nx / G.c,
    U0 = G.uh * sc;
  const along = new Float32Array(N);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const o = j * nx + i,
        u = Math.max(0.4 * U0, U0 * (1 + G.turb * U[o]));
      row[i] = equil(G.grass, u);
      rows[i] = equil(G.shrub, u);
      rowc[i] = (0.5 * row[i] + 0.03) * 0.32 * (0.7 * cross[o] + (0.5 * (swc[o] - cm)) / cs);
      data[o * 4 + 2] = clamp(0.5 + 0.3 * U[o], 0, 1);
    }
    respond(row, nx, dt, G.grass.f, G.grass.zeta, out);
    for (let i = 0; i < nx; i++) {
      data[(j * nx + i) * 4] = out[i];
      along[j * nx + i] = out[i];
    }
    respond(rowc, nx, dt, G.grass.f * 1.08, G.grass.zeta, out);
    for (let i = 0; i < nx; i++) data[(j * nx + i) * 4 + 1] = out[i];
    respond(rows, nx, dt, G.shrub.f, G.shrub.zeta, out);
    for (let i = 0; i < nx; i++) data[(j * nx + i) * 4 + 3] = out[i];
  }
  const [gm, gs] = stats(along);
  const cb = noise(cx, cy, band(G.clen, G.cwid, 25, 120), R),
    cf = noise(cx, cy, band(G.clen, G.cwid, 6, 30), R),
    cxn = noise(cx, cy, band(G.clen, G.cwid, 12, 80), R);
  const csw = new Float64Array(M);
  sweeps(csw, null, cx, cy, G.clen, G.cwid, 90, [12, 11], R, 1);
  const V = new Float64Array(M);
  for (let i = 0; i < M; i++) V[i] = 0.5 * cb[i] + 2.4 * csw[i] + 0.5 * cf[i];
  normalise(V);
  const r1 = new Float64Array(cx),
    r2 = new Float64Array(cx),
    o1 = new Float64Array(cx),
    cdt = G.clen / cx / G.cc,
    b1 = N * 4,
    b2 = (N + M) * 4;
  const load = (v) => Math.pow(Math.max(0.2, 1 + 0.4 * v), 1.3) - 1;
  for (let j = 0; j < cy; j++) {
    for (let i = 0; i < cx; i++) {
      r1[i] = load(V[j * cx + i]);
      r2[i] = 0.3 * cxn[j * cx + i];
    }
    G.trunks.forEach((f, k) => {
      respond(r1, cx, cdt, f, G.trunkZeta, o1);
      for (let i = 0; i < cx; i++) data[b1 + (j * cx + i) * 4 + k] = o1[i];
    });
    respond(r1, cx, cdt, G.branch.f, G.branch.zeta, o1);
    for (let i = 0; i < cx; i++) data[b1 + (j * cx + i) * 4 + 3] = o1[i];
    respond(r2, cx, cdt, G.trunks[0] * 1.1, G.trunkZeta, o1);
    for (let i = 0; i < cx; i++) data[b2 + (j * cx + i) * 4] = o1[i];
    respond(r2, cx, cdt, G.branch.f, G.branch.zeta, o1);
    for (let i = 0; i < cx; i++) data[b2 + (j * cx + i) * 4 + 1] = o1[i];
    for (let i = 0; i < cx; i++) r2[i] = clamp(0.45 + 0.35 * V[j * cx + i], 0, 1.4);
    respond(r2, cx, cdt, 0.5, 0.8, o1);
    for (let i = 0; i < cx; i++) {
      data[b2 + (j * cx + i) * 4 + 2] = o1[i];
      data[b2 + (j * cx + i) * 4 + 3] = V[j * cx + i];
    }
  }
  const ch = (b, k) => {
    let q = 0,
      m = 0;
    for (let i = 0; i < M; i++) m += data[b + i * 4 + k];
    m /= M;
    for (let i = 0; i < M; i++) q += (data[b + i * 4 + k] - m) ** 2;
    q = Math.sqrt(q / M) || 1;
    for (let i = 0; i < M; i++) data[b + i * 4 + k] = (data[b + i * 4 + k] - m) / q;
  };
  for (let k = 0; k < 4; k++) ch(b1, k);
  ch(b2, 0);
  ch(b2, 1);
  const b3 = (N + 2 * M) * 4;
  [
    [1.3, 0.3, 3],
    [1.3, 0.3, 3],
    [1.1, 0.3, 5],
    [1.1, 0.3, 5],
  ].forEach(([f, z, v], k) => {
    const t = motionTex(R, f, z, v);
    for (let i = 0; i < T; i++) data[b3 + i * 4 + k] = t[i];
  });
  block.set([gm, gs, G.trunkAmp * sc, G.branchAmp * sc, G.grassBuff * sc, G.offA, G.offC, G.offT]);
  return { data: block, info: { grassMean: gm, grassRms: gs, scale: sc } };
}
export function tileAt(D, base, nx, ny, len, wid, a, c, out) {
  let u = (a / len) * nx,
    v = (c / wid) * ny;
  u -= Math.floor(u / nx) * nx;
  v -= Math.floor(v / ny) * ny;
  const i = Math.min(nx - 1, u | 0),
    j = Math.min(ny - 1, v | 0),
    fu = u - i,
    fv = v - j,
    i1 = (i + 1) % nx,
    j1 = (j + 1) % ny;
  for (let k = 0; k < 4; k++) {
    const p = (x, y) => D[(base + y * nx + x) * 4 + k];
    out[k] = (p(i, j) * (1 - fu) + p(i1, j) * fu) * (1 - fv) + (p(i, j1) * (1 - fu) + p(i1, j1) * fu) * fv;
  }
  return out;
}
export function meadowAt(D, x, z, t, out = [0, 0, 0, 0]) {
  const b = D[43] | 0,
    dx = D[8],
    dz = D[9],
    o = b * 4;
  return tileAt(
    D,
    b + GO.meadow,
    GUST.na,
    GUST.nc,
    GUST.len,
    GUST.wid,
    x * dx + z * dz - GUST.c * t + D[o + 5],
    -x * dz + z * dx + D[o + 6],
    out,
  );
}
export function canopyAt(D, x, z, t, second = false, out = [0, 0, 0, 0]) {
  const b = D[43] | 0,
    dx = D[8],
    dz = D[9],
    o = b * 4;
  return tileAt(
    D,
    b + (second ? GO.canopy2 : GO.canopy),
    GUST.cna,
    GUST.cnc,
    GUST.clen,
    GUST.cwid,
    x * dx + z * dz - GUST.cc * t + D[o + 7],
    -x * dz + z * dx + D[o + 6] * 2,
    out,
  );
}
export function trunkAt(q, f) {
  const [a, b, c] = GUST.trunks;
  if (f < b) {
    const u = clamp(Math.log(f / a) / Math.log(b / a), 0, 1);
    return q[0] + (q[1] - q[0]) * u;
  }
  const u = clamp(Math.log(f / b) / Math.log(c / b), 0, 1);
  return q[1] + (q[2] - q[1]) * u;
}
