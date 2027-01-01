export function basis(d) {
  const a = Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
  let ux = a[1] * d[2] - a[2] * d[1],
    uy = a[2] * d[0] - a[0] * d[2],
    uz = a[0] * d[1] - a[1] * d[0];
  const l = Math.hypot(ux, uy, uz);
  ux /= l;
  uy /= l;
  uz /= l;
  return [ux, uy, uz, d[1] * uz - d[2] * uy, d[2] * ux - d[0] * uz, d[0] * uy - d[1] * ux];
}

export function sweep(P, N, n, d, cell, out, o = {}) {
  const [ux, uy, uz, vx, vy, vz] = basis(d);
  const U = new Float32Array(n),
    V = new Float32Array(n),
    W = new Float32Array(n);
  let u0 = 1e9,
    u1 = -1e9,
    v0 = 1e9,
    v1 = -1e9,
    w0 = 1e9,
    w1 = -1e9;
  for (let i = 0; i < n; i++) {
    const x = P[i * 4],
      y = P[i * 4 + 1],
      z = P[i * 4 + 2];
    const u = x * ux + y * uy + z * uz,
      v = x * vx + y * vy + z * vz,
      w = x * d[0] + y * d[1] + z * d[2];
    U[i] = u;
    V[i] = v;
    W[i] = w;
    if (u < u0) u0 = u;
    if (u > u1) u1 = u;
    if (v < v0) v0 = v;
    if (v > v1) v1 = v;
    if (w < w0) w0 = w;
    if (w > w1) w1 = w;
  }
  const maxN = o.maxN || 512;
  cell = Math.max(cell, (u1 - u0) / maxN, (v1 - v0) / maxN);
  const gw = Math.ceil((u1 - u0) / cell) + 3,
    gh = Math.ceil((v1 - v0) / cell) + 3;
  const nb = 2048,
    cnt = new Uint32Array(nb + 1),
    key = new Uint16Array(n),
    ord = new Uint32Array(n),
    sc = (nb - 1) / Math.max(1e-6, w1 - w0);
  for (let i = 0; i < n; i++) {
    const k = ((w1 - W[i]) * sc) | 0;
    key[i] = k;
    cnt[k + 1]++;
  }
  for (let k = 0; k < nb; k++) cnt[k + 1] += cnt[k];
  for (let i = 0; i < n; i++) ord[cnt[key[i]]++] = i;
  const A = new Float32Array(gw * gh),
    inv = 1 / (cell * cell),
    kk = o.k ?? 1,
    bias = o.bias ?? 0.01,
    reach = o.reach || 0;
  const B = reach ? new Float32Array(gw * gh) : null;
  const splat = (G, i, s) => {
    const fu = (U[i] - u0) / cell + 1,
      fv = (V[i] - v0) / cell + 1,
      iu = fu | 0,
      iv = fv | 0,
      a = fu - iu,
      b = fv - iv,
      c = iv * gw + iu;
    let g = 0.5;
    if (N) {
      const q = N[i * 4 + 3];
      g = q < 0 ? 0.5 : Math.abs(N[i * 4] * d[0] + N[i * 4 + 1] * d[1] + N[i * 4 + 2] * d[2]);
      g = 0.1 + 0.9 * g;
    }
    const t = P[i * 4 + 3] * g * inv * kk * s;
    G[c] += t * (1 - a) * (1 - b);
    G[c + 1] += t * a * (1 - b);
    G[c + gw] += t * (1 - a) * b;
    G[c + gw + 1] += t * a * b;
  };
  let j = 0,
    jr = 0;
  for (let q = 0; q < n; q++) {
    const i = ord[q],
      w = W[i];
    while (j < q && W[ord[j]] > w + bias) splat(A, ord[j++], 1);
    if (B) while (jr < j && W[ord[jr]] > w + reach) splat(B, ord[jr++], 1);
    const fu = (U[i] - u0) / cell + 1,
      fv = (V[i] - v0) / cell + 1,
      iu = fu | 0,
      iv = fv | 0,
      a = fu - iu,
      b = fv - iv,
      c = iv * gw + iu;
    let t = (A[c] * (1 - a) + A[c + 1] * a) * (1 - b) + (A[c + gw] * (1 - a) + A[c + gw + 1] * a) * b;
    if (B) t -= (B[c] * (1 - a) + B[c + 1] * a) * (1 - b) + (B[c + gw] * (1 - a) + B[c + gw + 1] * a) * b;
    out[i] = t > 0 ? t : 0;
  }
  return out;
}

export const ES = 12;
export function samples(E, n, per = 3) {
  const P = new Float32Array(n * per * 4),
    N = new Float32Array(n * per * 4);
  for (let i = 0; i < n; i++) {
    const o = i * ES,
      L = E[o + 9],
      area = (L * E[o + 10] * Math.abs(E[o + 11])) / per;
    for (let s = 0; s < per; s++) {
      const t = per === 1 ? 0 : (s / (per - 1) - 0.5) * 0.6,
        q = (i * per + s) * 4;
      P[q] = E[o] + E[o + 3] * L * t;
      P[q + 1] = E[o + 1] + E[o + 4] * L * t;
      P[q + 2] = E[o + 2] + E[o + 5] * L * t;
      P[q + 3] = area;
      N[q] = E[o + 6];
      N[q + 1] = E[o + 7];
      N[q + 2] = E[o + 8];
      N[q + 3] = E[o + 11] < 0 ? -1 : 1;
    }
  }
  return { P, N, per };
}

const FOOT = [
  [0, 0],
  [-0.28, 0],
  [0.28, 0],
  [0, -0.28],
  [0, 0.28],
];
export function footSamples(E, n) {
  const per = FOOT.length,
    P = new Float32Array(n * per * 4),
    N = new Float32Array(n * per * 4);
  for (let i = 0; i < n; i++) {
    const o = i * ES,
      L = E[o + 9],
      W = E[o + 10],
      area = (L * W * Math.abs(E[o + 11])) / per;
    const dx = E[o + 3],
      dy = E[o + 4],
      dz = E[o + 5],
      nx = E[o + 6],
      ny = E[o + 7],
      nz = E[o + 8];
    const sx = ny * dz - nz * dy,
      sy = nz * dx - nx * dz,
      sz = nx * dy - ny * dx,
      wood = E[o + 11] < 0 && W < L * 0.1;
    for (let s = 0; s < per; s++) {
      let [a, b] = FOOT[s];
      if (wood) {
        a = (s / (per - 1) - 0.5) * 0.8;
        b = 0;
      }
      const q = (i * per + s) * 4;
      P[q] = E[o] + dx * L * a + sx * W * b;
      P[q + 1] = E[o + 1] + dy * L * a + sy * W * b;
      P[q + 2] = E[o + 2] + dz * L * a + sz * W * b;
      P[q + 3] = area;
      N[q] = nx;
      N[q + 1] = ny;
      N[q + 2] = nz;
      N[q + 3] = E[o + 11] < 0 ? -1 : 1;
    }
  }
  return { P, N, per };
}

export const TAU_MAX = 8;
export const tauEnc = (t) => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, t) / TAU_MAX) * 255)));
export function sunDepth(E, n, d, o = {}) {
  const S = o.S || footSamples(E, n),
    m = n * S.per,
    T = new Float32Array(m);
  sweep(S.P, S.N, m, d, o.cell || 0.015, T, { k: o.k ?? 1.5, bias: o.bias ?? 0.008, maxN: o.maxN || 600 });
  const out = new Uint8Array(n),
    lean = o.lean ?? 0.35;
  for (let i = 0; i < n; i++) {
    let a = 0,
      mx = 0,
      tm = 0;
    for (let s = 0; s < S.per; s++) {
      const t = T[i * S.per + s],
        v = Math.exp(-t);
      a += v;
      tm += t;
      if (v > mx) mx = v;
    }
    const v = (a / S.per) * (1 - lean) + mx * lean;
    out[i] = tauEnc(v > 0.02 ? -Math.log(v) : Math.max(3.9, tm / S.per));
  }
  return out;
}

export function sunRaster(E, n, d, o = {}) {
  const [ux, uy, uz, vx, vy, vz] = basis(d);
  const U = new Float32Array(n),
    V = new Float32Array(n),
    W = new Float32Array(n),
    Q = new Float32Array(n * 6);
  let u0 = 1e9,
    u1 = -1e9,
    v0 = 1e9,
    v1 = -1e9;
  for (let i = 0; i < n; i++) {
    const e = i * ES,
      x = E[e],
      y = E[e + 1],
      z = E[e + 2],
      L = E[e + 9] * 0.5,
      Wd = E[e + 10] * 0.5;
    const dx = E[e + 3],
      dy = E[e + 4],
      dz = E[e + 5];
    let nx = E[e + 6],
      ny = E[e + 7],
      nz = E[e + 8];
    if (E[e + 11] < 0) {
      nx = d[0];
      ny = d[1];
      nz = d[2];
    }
    let sx = ny * dz - nz * dy,
      sy = nz * dx - nx * dz,
      sz = nx * dy - ny * dx;
    const sl = Math.hypot(sx, sy, sz) || 1;
    sx /= sl;
    sy /= sl;
    sz /= sl;
    const u = x * ux + y * uy + z * uz,
      v = x * vx + y * vy + z * vz;
    U[i] = u;
    V[i] = v;
    W[i] = x * d[0] + y * d[1] + z * d[2];
    const q = i * 6;
    Q[q] = (dx * ux + dy * uy + dz * uz) * L;
    Q[q + 1] = (dx * vx + dy * vy + dz * vz) * L;
    Q[q + 2] = (dx * d[0] + dy * d[1] + dz * d[2]) * L;
    Q[q + 3] = (sx * ux + sy * uy + sz * uz) * Wd;
    Q[q + 4] = (sx * vx + sy * vy + sz * vz) * Wd;
    Q[q + 5] = (sx * d[0] + sy * d[1] + sz * d[2]) * Wd;
    if (u < u0) u0 = u;
    if (u > u1) u1 = u;
    if (v < v0) v0 = v;
    if (v > v1) v1 = v;
  }
  u0 -= 0.3;
  v0 -= 0.3;
  u1 += 0.3;
  v1 += 0.3;
  const cell = Math.max(o.cell || 0.006, (u1 - u0) / (o.maxN || 1200), (v1 - v0) / (o.maxN || 1200)),
    ic = 1 / cell;
  const gw = Math.ceil((u1 - u0) * ic) + 1,
    gh = Math.ceil((v1 - v0) * ic) + 1;
  const Z = new Float32Array(gw * gh).fill(-1e9),
    ID = new Int32Array(gw * gh).fill(-1);
  const shrink = o.shrink ?? 0.95;
  for (let i = 0; i < n; i++) {
    const q = i * 6,
      op = E[i * ES + 11];
    const k = op < 0 ? Math.abs(op) : shrink;
    const ax = Q[q] * ic,
      ay = Q[q + 1] * ic,
      az = Q[q + 2],
      bx = Q[q + 3] * ic * (op < 0 ? k : 1),
      by = Q[q + 4] * ic * (op < 0 ? k : 1),
      bz = Q[q + 5];
    const det = ax * by - ay * bx;
    if (Math.abs(det) < 0.05) continue;
    const cu = (U[i] - u0) * ic,
      cv = (V[i] - v0) * ic,
      ru = Math.hypot(ax, bx),
      rv = Math.hypot(ay, by);
    const xa = Math.max(0, Math.floor(cu - ru)),
      xb = Math.min(gw - 1, Math.ceil(cu + ru)),
      ya = Math.max(0, Math.floor(cv - rv)),
      yb = Math.min(gh - 1, Math.ceil(cv + rv));
    const id = 1 / det,
      lim = op < 0 ? 1 : shrink * shrink * 0.9;
    for (let y = ya; y <= yb; y++)
      for (let x = xa; x <= xb; x++) {
        const pu = x + 0.5 - cu,
          pv = y + 0.5 - cv,
          s = (pu * by - pv * bx) * id,
          t = (ax * pv - ay * pu) * id;
        if (s * s + t * t > lim) continue;
        const w = W[i] + s * az + t * bz,
          c = y * gw + x;
        if (w > Z[c]) {
          Z[c] = w;
          ID[c] = i;
        }
      }
  }
  const S1 = samples(E, n, 1),
    T1 = sweep(S1.P, S1.N, n, d, 0.05, new Float32Array(n), { k: 1.2, bias: 0.03, maxN: 200 });
  const out = new Uint8Array(n),
    bias = o.bias ?? 0.006,
    lean = o.lean ?? 0.2,
    soft = o.soft ?? 1.2;
  const PTS = [
    [0, 0],
    [0.5, 0],
    [-0.5, 0],
    [0, 0.5],
    [0, -0.5],
    [0.3, 0.35],
    [0.3, -0.35],
    [-0.3, 0.35],
    [-0.3, -0.35],
  ];
  for (let i = 0; i < n; i++) {
    const q = i * 6;
    let a = 0;
    for (let p = 0; p < 9; p++) {
      const s = PTS[p][0],
        t = PTS[p][1];
      const x = Math.min(gw - 1, Math.max(0, ((U[i] + s * Q[q] + t * Q[q + 3] - u0) * ic) | 0)),
        y = Math.min(gh - 1, Math.max(0, ((V[i] + s * Q[q + 1] + t * Q[q + 4] - v0) * ic) | 0));
      const c = y * gw + x,
        w = W[i] + s * Q[q + 2] + t * Q[q + 5];
      if (ID[c] === i || Z[c] < w + bias) a++;
    }
    let v = a / 9;
    v = v + (1 - v) * lean * Math.min(1, v * 3);
    v = Math.pow(v, soft);
    out[i] = tauEnc(v > 0.03 ? -Math.log(v) : Math.max(3.6, T1[i]));
  }
  return out;
}
