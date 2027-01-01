import { vkMarcher } from './field-l2.js';

const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export function hash(x, y, s = 0) {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vn(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hash(i, j, s),
    b = hash(i + 1, j, s),
    c = hash(i, j + 1, s),
    d = hash(i + 1, j + 1, s);
  return (a + (b - a) * u + (c - a + (a - b - c + d) * u) * v) * 2 - 1;
}
const fbm = (x, y, s, o = 3) => {
  let t = 0,
    a = 0.5;
  for (let k = 0; k < o; k++) {
    t += a * vn(x, y, s + k * 17);
    const q = x * 1.62 - y * 1.21;
    y = x * 1.21 + y * 1.62 + 7.3;
    x = q + 1.9;
    a *= 0.5;
  }
  return t * 1.8;
};

function blur(A, n, r) {
  r = Math.max(1, Math.round(r));
  const T = new Float32Array(n * n),
    O = new Float32Array(n * n),
    w = 1 / (2 * r + 1);
  for (let j = 0; j < n; j++) {
    let s = 0;
    const o = j * n;
    for (let i = -r; i <= r; i++) s += A[o + Math.min(n - 1, Math.max(0, i))];
    for (let i = 0; i < n; i++) {
      T[o + i] = s * w;
      s += A[o + Math.min(n - 1, i + r + 1)] - A[o + Math.max(0, i - r)];
    }
  }
  const S = new Float64Array(n);
  for (let j = -r; j <= r; j++) {
    const o = Math.min(n - 1, Math.max(0, j)) * n;
    for (let i = 0; i < n; i++) S[i] += T[o + i];
  }
  for (let j = 0; j < n; j++) {
    const o = j * n,
      p = Math.min(n - 1, j + r + 1) * n,
      m = Math.max(0, j - r) * n;
    for (let i = 0; i < n; i++) {
      O[o + i] = S[i] * w;
      S[i] += T[p + i] - T[m + i];
    }
  }
  return O;
}
const blur2 = (A, n, r) => blur(blur(A, n, r), n, r);
function dist(M, n, cell) {
  const D = new Float32Array(n * n),
    a = cell,
    b = cell * 1.4142;
  for (let k = 0; k < n * n; k++) D[k] = M[k] ? 0 : 1e4;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      let d = D[k];
      if (!d) continue;
      if (i > 0) d = Math.min(d, D[k - 1] + a);
      if (j > 0) {
        d = Math.min(d, D[k - n] + a);
        if (i > 0) d = Math.min(d, D[k - n - 1] + b);
        if (i < n - 1) d = Math.min(d, D[k - n + 1] + b);
      }
      D[k] = d;
    }
  for (let j = n - 1; j >= 0; j--)
    for (let i = n - 1; i >= 0; i--) {
      const k = j * n + i;
      let d = D[k];
      if (!d) continue;
      if (i < n - 1) d = Math.min(d, D[k + 1] + a);
      if (j < n - 1) {
        d = Math.min(d, D[k + n] + a);
        if (i < n - 1) d = Math.min(d, D[k + n + 1] + b);
        if (i > 0) d = Math.min(d, D[k + n - 1] + b);
      }
      D[k] = d;
    }
  return D;
}

const GREEN = [
  [
    [-38, -38, 5],
    [-35, -22, 11],
    [-28, -8, 13],
    [-20, 8, 15],
    [-14, 18, 11],
    [-6, 30, 7],
    [-16, 40, 8],
    [-22, 50, 6],
  ],
  [
    [16, -18, 7],
    [28, -12, 11],
    [40, -2, 12],
    [38, 12, 12],
    [24, 14, 10],
    [12, 8, 7],
  ],
  [
    [-64, -52, 7],
    [-54, -48, 6],
  ],
  [
    [70, 38, 6],
    [82, 46, 7],
  ],
];

const DRY = [
  [
    [-17, -62, 5],
    [-14, -44, 6],
    [-10, -28, 5],
    [-4, -14, 4],
    [4, 2, 3],
  ],
  [
    [4, -42, 8],
    [26, -38, 9],
    [46, -30, 7],
  ],
  [
    [-44, 26, 7],
    [-32, 28, 6],
  ],
  [
    [30, 30, 7],
    [40, 34, 6],
  ],
];

const ROCKS = [
  [-8, -28, 6.5, 3.6, 1.2],
  [-24, -44, 6, 3.6, 0.9],
  [27, -33, 5, 3, -0.4],
  [19, -8, 4, 2.8, 0.5],
  [-8, 30, 9, 5.5, 0.9],
  [-2, 43, 5, 3.2, 0.6],
  [17, 27, 4.5, 3, -0.3],
  [43, 32, 7, 4.2, -0.5],
  [-41, 17, 6, 3.6, 0.4],
  [8, 9, 3.6, 2.6, 0.7],
  [-43, -4, 5.5, 3.4, 0.2],
  [20, 66, 6, 4, -0.5],
  [-51, 33, 6, 3.6, 0.3],
  [-27, 3, 4.5, 3.2, 0.8],
  [33, 5, 5, 3.4, 0.6],
  [-30, 60, 6, 4, 0.2],
  [-34, -13, 4, 3, 1.0],
  [11, -13, 3.8, 2.8, 1.1],
  [26, -23, 4, 2.8, 0.3],
  [45, -7, 4, 3, 0.9],
];
const ROCKC = ROCKS.map(([cx, cz, rx, rz, rot], q) => [
  cx,
  cz,
  rx,
  rz * 1.1,
  Math.cos(rot),
  Math.sin(rot),
  (hash(q, 1, 51) - 0.5) * 1.6,
  hash(q, 2, 51) < 0.5 ? -0.8 : 0.8,
]);

const PATHS = [
  [0, 0.95, 0.95, 2.6, 20],
  [2, 0.6, 0.55, 2.2, 99],
  [4, 0.55, 0.3, 1.8, 99],
];

function spine(list, x, z, floor) {
  let e = floor;
  for (let q = 0; q < list.length; q++)
    for (let i = 0, P = list[q]; i + 1 < P.length; i++) {
      const vkA = P[i],
        vkB = P[i + 1],
        ax = vkA[0],
        az = vkA[1],
        ar = vkA[2],
        bx = vkB[0],
        bz = vkB[1],
        br = vkB[2],
        ex = bx - ax,
        ez = bz - az,
        t = sat(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez));
      const r = mix(ar, br, t),
        dx = x - ax - ex * t,
        dz = z - az - ez * t,
        lim = r - e + 1e-6;
      if (lim < 0 || dx * dx + dz * dz > lim * lim) continue;
      e = Math.max(e, r - Math.hypot(dx, dz));
    }
  return e;
}

const GRAIN = -0.62,
  GC = Math.cos(GRAIN),
  GS = Math.sin(GRAIN);

const SL = [0, 0, 0, 0];
function slab(x, z, S, seed) {
  const wx = x + 1.2 * fbm(x / 9, z / 9, seed, 2),
    wz = z + 1.2 * fbm(x / 9 + 9, z / 9, seed + 5, 2);
  const u = (wx * GC + wz * GS) / (S * 1.9),
    v = (-wx * GS + wz * GC) / S,
    i = Math.floor(u),
    j = Math.floor(v);
  let d1 = 1e9,
    d2 = 1e9,
    bi = 0,
    bj = 0,
    ax = 0,
    az = 0,
    bx = 0,
    bz = 0;
  for (let b = -1; b <= 1; b++)
    for (let a = -1; a <= 1; a++) {
      const ci = i + a,
        cj = j + b,
        px = (ci + 0.1 + 0.8 * hash(ci, cj, seed) - u) * S * 1.9,
        pz = (cj + 0.1 + 0.8 * hash(ci, cj, seed + 1) - v) * S,
        d = px * px + pz * pz;
      if (d < d1) {
        d2 = d1;
        bx = ax;
        bz = az;
        d1 = d;
        ax = px;
        az = pz;
        bi = ci;
        bj = cj;
      } else if (d < d2) {
        d2 = d;
        bx = px;
        bz = pz;
      }
    }
  const l = Math.hypot(bx - ax, bz - az) || 1;
  SL[0] = (d2 - d1) / (2 * l);
  SL[1] = hash(bi, bj, seed + 2);
  SL[2] = hash(bi, bj, seed + 3);
  return SL;
}

export const BOX = { x0: -128, z0: -224, n: 768, cell: 0.5 };

export function buildField(src, S, L) {
  const { x0, z0, n, cell } = BOX,
    N = n * n,
    F = () => new Float32Array(N);
  const X = (i) => x0 + (i + 0.5) * cell,
    Z = (j) => z0 + (j + 0.5) * cell;
  const idx = (x, z) => {
    const i = Math.floor((x - x0) / cell),
      j = Math.floor((z - z0) / cell);
    return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i;
  };
  const H = F(),
    R0 = F(),
    D0 = F(),
    FO = F();
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        x = X(i),
        z = Z(j),
        h = (H[k] = src.heightAt(x, z));
      if (h < 0) {
        R0[k] = 1;
        D0[k] = 0.5;
        continue;
      }
      R0[k] = src.rockAt(x, z);
      D0[k] = src.dryAt(x, z);
      FO[k] = src.forestAt(x, z);
    }
  const hat = (x, z) => {
    const k = idx(x, z);
    return k < 0 ? src.heightAt(x, z) : H[k];
  };
  const P = new Uint8Array(N);
  const mark = (x, z) => {
    const k = idx(x, z);
    if (k >= 0) P[k] = 1;
  };
  const vkM = globalThis.__vkL2?.field ? vkMarcher(H, P, src, BOX) : null;
  if (vkM) globalThis.__vkL2.field();
  for (const s of S.list || []) {
    const reach = s.name === 'shore' ? 28 : s.name === 'chapel' ? 72 : 64;
    for (let j = 0; j < n; j += 2)
      for (let i = 0; i < n; i += 2)
        if (s.near(X(i), Z(j), reach) > 0) {
          P[j * n + i] = P[j * n + i + 1] = P[(j + 1) * n + i] = P[(j + 1) * n + i + 1] = 1;
        }
    for (const v of s.views)
      if (vkM) vkM(v);
      else
        for (let b = 60; b <= 400; b += b < 240 ? 1 : 4)
          for (let a = -16; a <= 336; a++) {
            const r = v.ray(a / 320, b / 400),
              C = v.cam.position;
            if (r[1] > 0.08) continue;
            for (let d = 2; d < 420; d += Math.max(0.4, d * 0.012)) {
              const x = C[0] + r[0] * d,
                y = C[1] + r[1] * d,
                z = C[2] + r[2] * d,
                h = hat(x, z);
              if (h > 0 && y - h < (d < 90 ? 2.5 : 0.6) && (b & 3) === 0) mark(x, z);
              if (y <= Math.max(0, h)) {
                if (h > -0.2) mark(x, z);
                break;
              }
            }
          }
  }
  const hb = S.shots && S.shots.harbour;
  if (hb)
    for (let j = 0; j < n; j += 2)
      for (let i = 0; i < n; i += 2) {
        const x = X(i),
          z = Z(j);
        if (hb.near(x, z, 45) > 0 || Math.hypot(x - hb.cam.position[0], z - hb.cam.position[2]) < 25)
          P[j * n + i] = P[j * n + i + 1] = P[(j + 1) * n + i] = P[(j + 1) * n + i + 1] = 1;
      }
  const dP = dist(P, n, cell);
  const sea = new Uint8Array(N),
    Hc = F();
  for (let k = 0; k < N; k++) {
    sea[k] = H[k] < 0.05 ? 1 : 0;
    Hc[k] = Math.max(H[k], 0);
  }
  const dSea = dist(sea, n, cell);
  const h1 = blur2(Hc, n, 2.5 / cell),
    h2 = blur2(Hc, n, 8 / cell),
    h3 = blur2(Hc, n, 5 / cell);
  const sh0 = F();
  const land = F(),
    rk = F(),
    dw = F(),
    dd = F();
  for (let k = 0; k < N; k++)
    if (!sea[k]) {
      sh0[k] = FO[k];
      land[k] = 1;
      rk[k] = R0[k];
      const w = 1 - R0[k];
      dw[k] = w;
      dd[k] = w * D0[k];
    }
  const rkB = blur2(rk, n, 6 / cell),
    lB = blur2(land, n, 6 / cell),
    dwB = blur2(dw, n, 3 / cell),
    ddB = blur2(dd, n, 3 / cell);
  const shB = blur2(sh0, n, 6 / cell);
  const B = new Uint8Array(N);
  for (const b of L.buildings || []) {
    if (b.kind === 'lighthouse') continue;
    const w = (b.w || 6) / 2,
      d = (b.d || 5) / 2,
      c = Math.cos(b.rotY || 0),
      s = Math.sin(b.rotY || 0),
      R = Math.hypot(w, d);
    for (let z = b.z - R; z <= b.z + R; z += cell)
      for (let x = b.x - R; x <= b.x + R; x += cell) {
        const dx = x - b.x,
          dz = z - b.z;
        if (Math.abs(c * dx - s * dz) <= w && Math.abs(s * dx + c * dz) <= d) mark2(x, z);
      }
  }
  function mark2(x, z) {
    const k = idx(x, z);
    if (k >= 0) B[k] = 1;
  }
  const dB = dist(B, n, cell);
  const PD = F().fill(99),
    PI = new Int8Array(N).fill(-1),
    PA = F();
  PATHS.forEach(([pi, , , vw, end], q) => {
    const src_ = L.paths && L.paths[pi];
    if (!src_ || !src_.pts) return;
    const pts = src_.pts.slice(0, end).map((p) => [p[0], p[1]]);
    if (pi === 2 && pts.length > 8) {
      pts[7] = [21.4, -54.8];
      pts[8] = [25.6, -55.8];
    }
    let acc = 0;
    const R = Math.max(vw * 1.6 + 1, 12);
    for (let s = 0; s + 1 < pts.length; s++) {
      const [ax, az] = pts[s],
        [bx, bz] = pts[s + 1],
        ex = bx - ax,
        ez = bz - az,
        l2 = ex * ex + ez * ez;
      if (l2 < 1e-4) continue;
      const l = Math.sqrt(l2);
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - R - x0) / cell)),
        i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + R - x0) / cell));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - R - z0) / cell)),
        j1 = Math.min(n - 1, Math.ceil((Math.max(az, bz) + R - z0) / cell));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const px = X(i) - ax,
            pz = Z(j) - az,
            t = sat((px * ex + pz * ez) / l2),
            k = j * n + i,
            dx = px - ex * t,
            dz = pz - ez * t,
            lim = Math.min(R, PD[k]) + 1e-6;
          if (dx * dx + dz * dz > lim * lim) continue;
          const d = Math.hypot(dx, dz);
          if (d < R && d < PD[k]) {
            PD[k] = d;
            PI[k] = q;
            PA[k] = acc + t * l;
          }
        }
      acc += l;
    }
    for (let k = 0; k < N; k++) if (PI[k] === q && PA[k] > acc - 8) PD[k] += (PA[k] - (acc - 8)) * 0.6;
  });
  const W = F(),
    CUT = F(),
    DRYF = F(),
    TONE = F(),
    TREAD = F(),
    SEAM = F(),
    BARE = F(),
    VERGE = F(),
    LU = F(),
    RO = F();
  const air = S.shots.island;
  const pt = [0, 0, 0];
  const fillRow = (j) => {
    const rowRocks = ROCKC.filter((R) => !(Math.abs(Z(j) - R[1]) > 18));
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (sea[k] || dP[k] < 5) continue;
      const x = X(i),
        z = Z(j),
        h = H[k];
      let seen = 0;
      pt[0] = x;
      pt[1] = h;
      pt[2] = z;
      for (let q = 0; q < air.views.length; q++) {
        const pr = air.views[q].project(pt),
          u = pr[0],
          v = pr[1],
          dep = pr[2];
        if (dep > 0) seen = Math.max(seen, ss(-0.1, -0.01, u) * ss(1.1, 1.01, u) * ss(1.1, 1.0, v) * ss(620, 480, dep));
      }
      const edge = Math.min(Math.min(i, j), Math.min(n - 1 - i, n - 1 - j)) * cell;
      const w = ss(5, 14, dP[k]) * seen * ss(2, 20, edge);
      if (w <= 0.01) continue;
      W[k] = w;
      const nA = fbm(x / 14, z / 14, 11),
        nB = fbm(x / 5, z / 5, 12),
        nC = fbm(x / 1.6, z / 1.6, 13, 2);
      const hol = Math.max(-2, Math.min(2, (h1[k] - Hc[k]) / 0.12)),
        hol2 = Math.max(-2, Math.min(2, (h2[k] - Hc[k]) / 0.4));
      const rocky = rkB[k] / Math.max(lB[k], 0.05);
      const d0 = dwB[k] > 0.05 ? ddB[k] / dwB[k] : D0[k];
      const yard = ss(11, 3, dB[k] + 3 * nB);
      const open = 1 - ss(0.3, 0.7, FO[k]);
      slab(x, z, 5, 21);
      const jd = SL[0],
        s1 = SL[1],
        s2 = SL[2];
      const along = fbm(x / 7, z / 7, 22, 2);
      const seamW = 0.55 + 0.5 * sat(0.5 + along) + 0.5 * sat(hol);
      const seam = (1 - ss(seamW * 0.5, seamW * 1.3, jd + 0.25 * nC)) * ss(-0.45, -0.1, along);
      SEAM[k] = seam;
      const shoreB = ss(42, 20, dSea[k] + 10 * nA) * ss(7, 4, h + 1.2 * nA);
      const belt = Math.max(shoreB, 0.85 * ss(0.2, 0.55, rocky + 0.15 * nA) * open);
      BARE[k] = belt;
      let cut = 0;
      if (belt > 0.02) {
        const pocket = ss(0.55, 1.1, 0.55 * hol + 0.45 * hol2 + 0.9 * nB + 0.5 * nA - 0.3);
        const keep = Math.max(seam, pocket, yard * 0.75);
        const want = belt * (0.75 + 0.5 * s1) - 0.35;
        cut = ss(0.0, 0.25, want + 0.2 * nC) * (1 - keep);
      }
      for (let q = 0; q < rowRocks.length; q++) {
        const vkR = rowRocks[q],
          dx = x - vkR[0],
          dz = z - vkR[1];
        if (Math.abs(dx) > 18) continue;
        const rx = vkR[2],
          rz = vkR[3],
          c = vkR[4],
          s = vkR[5];
        const a = (dx * c + dz * s) / rx,
          b = (-dx * s + dz * c) / rz;
        const ox = vkR[6],
          oz = vkR[7],
          jit = 1.6 * nB + 0.7 * nC + (s2 - 0.5) * 2.4;
        const far = 1 + (jit + 1) / (rz * 1.1) + 0.01;
        if ((Math.abs(a) > far || Math.abs(b) > far) && (Math.abs(a - ox) > far * 0.6 || Math.abs(b - oz) > far * 0.6))
          continue;
        const rr = Math.min(
          Math.pow(Math.abs(a) ** 2.6 + Math.abs(b) ** 2.6, 1 / 2.6),
          Math.hypot(a - ox, b - oz) / 0.6,
        );
        const e = (1 - rr) * rz * 1.1 + 1.6 * nB + 0.7 * nC + (s2 - 0.5) * 2.4;
        if (e > -1) cut = Math.max(cut, ss(-0.3, 0.4, e) * (1 - 0.9 * seam * ss(0.2, -0.2, along)));
      }
      if (belt < 0.6 && open > 0.5 && s1 > 0.55 && (x > 60 || z > 70)) {
        const e = fbm(x / 11, z / 11, 61, 2) - 0.25 * hol2 - 0.1 * hol + (s1 - 0.75) * 0.8 + 0.15 * nC;
        cut = Math.max(cut, ss(0.85, 0.92, e) * ss(4, 8, dB[k]) * ss(3, 6, PD[k]));
      }
      cut *= ss(1.5, 4, dB[k]) * (0.3 + 0.7 * open);
      const du = x * 0.83 - z * 0.56,
        dv = x * 0.56 + z * 0.83;
      const wu = du + 7 * fbm(x / 16, z / 16, 71, 2),
        wv = dv + 7 * fbm(x / 16 + 5, z / 16, 72, 2);
      const drift = fbm(wu / 18, wv / 30, 73, 2),
        drift2 = fbm(wu / 13 + 11, wv / 22, 74, 2);
      const rag = 0.1 * nB + 0.06 * fbm(x / 2.4, z / 2.4, 75, 2);
      const g = spine(GREEN, x, z, -9),
        dr = spine(DRY, x, z, -9);
      const gl = Math.max(-1, Math.min(1, g / 10)),
        dl = Math.max(-0.3, Math.min(1, dr / 6));
      const hol3 = Math.max(-2, Math.min(2, (h3[k] - Hc[k]) / 0.25));
      const shelter = ss(0.05, 0.4, shB[k]) + 0.6 * ss(16, 5, dB[k]);
      const lush =
        0.3 * gl -
        0.45 * dl +
        0.5 * (0.45 - d0) +
        0.4 * hol2 +
        0.25 * hol3 +
        0.06 * hol +
        0.6 * shelter -
        0.5 * rocky -
        0.3 * belt +
        1.2 * drift +
        rag +
        (PI[k] === 0 ? 0.45 * ss(3, 6, PD[k]) * ss(12, 8, PD[k]) : 0);
      LU[k] = lush;
      RO[k] = 1.2 * drift2 + 0.1 * hol + 0.15 * hol2 + rag;
      let dry = 0.06 * nB,
        tone = 0.05 * fbm(x / 3.5, z / 3.5, 32, 2);
      let tread = 0;
      if (PI[k] >= 0) {
        const PP = PATHS[PI[k]],
          tw = PP[1],
          share = PP[2],
          vw = PP[3],
          s = PA[k],
          d = PD[k] + 0.4 * nC;
        const on = ss(-0.2, 0.2, fbm(s / 5, PI[k] * 9.1, 41, 2) * 1.3 + (share - 0.5) * 1.4);
        const hw = tw * (0.6 + 0.7 * sat(0.5 + fbm(s / 3, 3.3, 42, 1)));
        tread = ss(hw + 0.25, hw - 0.25, d) * on;
        const vg = ss(vw * (1 + 0.5 * nB) + 0.5, vw * 0.3, d) * (0.75 + 0.25 * sat(0.5 + fbm(s / 8, 5.1, 43, 1)));
        VERGE[k] = vg * w;
      }
      CUT[k] = sat(cut) * w;
      TREAD[k] = tread * w;
      DRYF[k] = dry;
      TONE[k] = tone;
    }
  };
  for (let j = 0; j < n; j++) fillRow(j);
  const RK = new Uint8Array(N),
    NR = new Uint8Array(N);
  for (let k = 0; k < N; k++) {
    RK[k] = R0[k] > 0.5 || CUT[k] > 0.5 ? 1 : 0;
    NR[k] = 1 - RK[k];
  }
  const dRock = dist(RK, n, cell),
    dSoil = dist(NR, n, cell);
  const sl = [],
    sr = [];
  for (let k = 0; k < N; k += 7)
    if (W[k] > 0.5 && !RK[k] && FO[k] < 0.5) {
      sl.push(LU[k]);
      sr.push(RO[k]);
    }
  sl.sort((a, b) => a - b);
  sr.sort((a, b) => a - b);
  const qt = (A, q, d) => (A.length ? A[Math.floor(q * (A.length - 1))] : d);
  const l0 = qt(sl, 0.5, 0),
    l1 = qt(sl, 0.8, 0.6),
    r0 = qt(sr, 0.25, -0.3),
    r1 = qt(sr, 0.72, 0.2);
  const el = 0.05 * (l1 - l0 + 0.3),
    er = 0.05 * (r1 - r0 + 0.3);
  for (let k = 0; k < N; k++)
    if (W[k] > 0) {
      let dry = 0.9 - 0.35 * ss(l0 - el, l0 + el, LU[k]) - 0.45 * ss(l1 - el, l1 + el, LU[k]) + DRYF[k];
      const rough = ss(r1 - er, r1 + er, RO[k]),
        pale = ss(r0 + er, r0 - er, RO[k]);
      let tone = 1 - 0.2 * rough + 0.15 * pale + TONE[k];
      dry += 0.06 * pale - 0.05 * rough;
      if (dRock[k] < 6) {
        const x = X(k % n),
          z = Z((k / n) | 0),
          e = dRock[k] + 1.8 * fbm(x / 4, z / 4, 81, 2);
        dry = mix(dry, Math.max(dry, 0.72), ss(3, 2.2, e) * 0.8);
      }
      const vg = VERGE[k] / W[k];
      dry = mix(dry, 1, vg * 0.9);
      tone = mix(tone, 1.04, vg * 0.8);
      DRYF[k] = sat(dry);
      TONE[k] = tone;
    }
  const HOL = F();
  for (let k = 0; k < N; k++)
    if (W[k] > 0) HOL[k] = Math.max(-2, Math.min(2, (h2[k] - Hc[k]) / 0.4 + (h1[k] - Hc[k]) / 0.2));
  const at = (A, x, z) => {
    let fx = (x - x0) / cell - 0.5,
      fz = (z - z0) / cell - 0.5;
    if (fx < 0 || fz < 0 || fx > n - 1.001 || fz > n - 1.001) return 0;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * n + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + n] * (1 - u) + A[k + n + 1] * u) * v;
  };
  const near = (A, x, z, d = 0) => {
    const k = idx(x, z);
    return k < 0 ? d : A[k];
  };
  const F_ = {
    ...BOX,
    W,
    CUT,
    DRY: DRYF,
    TONE,
    TREAD,
    VERGE,
    SEAM,
    BARE,
    RK,
    dRock,
    dSoil,
    dP,
    dSea,
    dB,
    PD,
    FO,
    H,
    h1,
    HOL,
    at,
    near,
    idx,
    hash,
    fbm,
    w: (x, z) => at(W, x, z),
    cut: (x, z) => Math.max(at(CUT, x, z), at(TREAD, x, z)),
    grain: GRAIN,
    release() {
      for (const k of ['SEAM', 'BARE', 'RK', 'dSoil', 'dP', 'dSea', 'dB', 'PD', 'FO', 'H', 'h1', 'HOL']) F_[k] = null;
    },
  };
  return F_;
}
