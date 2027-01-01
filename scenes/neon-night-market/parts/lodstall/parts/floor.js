const GW = 14,
  N = 1024;

const X0 = -3.0,
  Z0 = -4.3,
  SX = 1.7,
  SZ = 2.0;

const TILE = 0.6;
const HR = 5;

const LX = -0.3,
  LZ = -0.954;

const LANES = [
  [
    1.0,
    0.2,
    [
      [-1.6, -2.0],
      [-1.64, -2.6],
      [-1.75, -3.05],
      [-1.85, -3.5],
      [-1.95, -4.1],
    ],
  ],
  [
    0.85,
    0.14,
    [
      [-1.85, -3.12],
      [-2.2, -3.08],
      [-2.48, -3.2],
      [-2.62, -3.5],
      [-2.68, -3.9],
      [-2.75, -4.3],
    ],
  ],
];

const CRACKS = [
  [
    1.7,
    [
      [-2.85, -3.22],
      [-2.72, -3.29],
      [-2.58, -3.4],
      [-2.44, -3.46],
      [-2.34, -3.58],
    ],
  ],
  [
    1.6,
    [
      [-2.12, -3.04],
      [-1.98, -3.1],
      [-1.8, -3.13],
      [-1.62, -3.21],
      [-1.5, -3.21],
    ],
  ],
  [
    1.4,
    [
      [-2.6, -4.02],
      [-2.64, -3.88],
      [-2.59, -3.74],
    ],
  ],
];
const SPALLS = [
  [-2.58, -3.4, 0.1, 0.05, -0.6, 3.0],
  [-1.8, -3.13, 0.07, 0.04, -0.2, 2.8],
  [-2.42, -3.2, 0.05, 0.03, -0.5, 2.4],
];

function rng(s) {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hsh = (x, y, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function vn(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    fx = x - i,
    fy = y - j,
    u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  const a = hsh(i, j, s),
    b = hsh(i + 1, j, s),
    c = hsh(i, j + 1, s),
    d = hsh(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const segD = (px, pz, ax, az, bx, bz) => {
  const dx = bx - ax,
    dz = bz - az,
    t = sat(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
};

const G = 256;
function survey(S) {
  const { U, F, I } = S,
    low = new Float32Array(G * G).fill(9),
    wear = new Float32Array(G * G),
    wet = new Float32Array(G * G),
    scrap = new Uint8Array(G * G),
    aux = new Float32Array(G * G);
  let map = null;
  const cx = SX / G,
    cz = SZ / G;
  for (const c of S.chunks) {
    if (c.far || c.o[1] > 1.3 || c.hi[0] < X0 || c.o[0] > X0 + SX || c.hi[2] < Z0 || c.o[2] > Z0 + SZ) continue;
    const ground = c.kind === 2;
    for (let t = c.i0, e = c.i0 + c.ni; t < e; t += 3) {
      const a = I[t] * GW,
        b = I[t + 1] * GW,
        d = I[t + 2] * GW;
      const y0 = Math.min(F[a + 1], F[b + 1], F[d + 1]);
      if (!ground && y0 > 1.3) continue;
      if (!ground) {
        const mt = U[a + 6] >>> 24;
        if ((mt >= 29 && mt <= 32) || mt === 23 || mt === 24 || mt === 17) {
          if (y0 < 0.01) {
            const i = Math.floor((F[a] - X0) / cx),
              j = Math.floor((F[a + 2] - Z0) / cz);
            if (i >= 0 && j >= 0 && i < G && j < G) scrap[j * G + i] = 1;
          }
          continue;
        }
      }
      const ax = (F[a] - X0) / cx,
        az = (F[a + 2] - Z0) / cz,
        bx = (F[b] - X0) / cx,
        bz = (F[b + 2] - Z0) / cz,
        qx = (F[d] - X0) / cx,
        qz = (F[d + 2] - Z0) / cz;
      const i0 = Math.max(0, Math.floor(Math.min(ax, bx, qx))),
        i1 = Math.min(G - 1, Math.floor(Math.max(ax, bx, qx)));
      const j0 = Math.max(0, Math.floor(Math.min(az, bz, qz))),
        j1 = Math.min(G - 1, Math.floor(Math.max(az, bz, qz)));
      if (i0 > i1 || j0 > j1) continue;
      if (!ground && i1 - i0 <= 1 && j1 - j0 <= 1) {
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (y0 < low[j * G + i]) low[j * G + i] = y0;
        continue;
      }
      const den = (bz - qz) * (ax - qx) + (qx - bx) * (az - qz);
      if (Math.abs(den) < 1e-6) {
        if (ground) continue;
        const n = Math.min(200, 2 * Math.max(i1 - i0, j1 - j0) + 1);
        for (let k = 0; k <= n; k++) {
          const s = k / n;
          for (let m = 0; m < 3; m++) {
            const px = m === 0 ? ax : m === 1 ? bx : qx,
              pz = m === 0 ? az : m === 1 ? bz : qz,
              rx = m === 0 ? bx : m === 1 ? qx : ax,
              rz = m === 0 ? bz : m === 1 ? qz : az;
            const i = Math.floor(px + (rx - px) * s),
              j = Math.floor(pz + (rz - pz) * s);
            if (i >= 0 && j >= 0 && i < G && j < G && y0 < low[j * G + i]) low[j * G + i] = y0;
          }
        }
        continue;
      }
      const inv = 1 / den;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const px = i + 0.5,
            pz = j + 0.5,
            wa = ((bz - qz) * (px - qx) + (qx - bx) * (pz - qz)) * inv,
            wb = ((qz - az) * (px - qx) + (ax - qx) * (pz - qz)) * inv,
            wc = 1 - wa - wb;
          if (wa < -0.05 || wb < -0.05 || wc < -0.05) continue;
          const o = j * G + i;
          if (ground) {
            aux[o] = F[a + 9];
            if (!map) map = [F[a + 4] - F[a], F[a + 5] - F[a + 2], ((U[a + 8] >>> 16) & 255) / 255];
            wear[o] = (wa * (U[a + 7] & 255) + wb * (U[b + 7] & 255) + wc * (U[d + 7] & 255)) / 255;
            wet[o] = (wa * (U[a + 7] >>> 24) + wb * (U[b + 7] >>> 24) + wc * (U[d + 7] >>> 24)) / 255;
          } else {
            const y = wa * F[a + 1] + wb * F[b + 1] + wc * F[d + 1];
            if (y < low[o]) low[o] = y;
          }
        }
    }
  }
  return { low, wear, wet, scrap, aux, map: map || [20, 20, 0.5] };
}

function distField(on) {
  const cx = SX / G,
    cz = SZ / G,
    cd = Math.hypot(cx, cz),
    D = new Float32Array(G * G);
  for (let i = 0; i < G * G; i++) D[i] = on[i] ? 0 : 9;
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      const o = j * G + i;
      let v = D[o];
      if (i > 0) v = Math.min(v, D[o - 1] + cx);
      if (j > 0) {
        v = Math.min(v, D[o - G] + cz);
        if (i > 0) v = Math.min(v, D[o - G - 1] + cd);
        if (i < G - 1) v = Math.min(v, D[o - G + 1] + cd);
      }
      D[o] = v;
    }
  for (let j = G - 1; j >= 0; j--)
    for (let i = G - 1; i >= 0; i--) {
      const o = j * G + i;
      let v = D[o];
      if (i < G - 1) v = Math.min(v, D[o + 1] + cx);
      if (j < G - 1) {
        v = Math.min(v, D[o + G] + cz);
        if (i < G - 1) v = Math.min(v, D[o + G + 1] + cd);
        if (i > 0) v = Math.min(v, D[o + G - 1] + cd);
      }
      D[o] = v;
    }
  return D;
}
function blur(A, r) {
  const B = new Float32Array(G * G),
    C = new Float32Array(G * G),
    P = new Float32Array(G + 2 * r),
    S = new Float64Array(G),
    w = 2 * r + 1;
  for (let j = 0; j < G; j++) {
    P.set(A.subarray(j * G, j * G + G), r);
    P.fill(A[j * G], 0, r);
    P.fill(A[j * G + G - 1], G + r);
    for (let i = 0; i < G; i++) {
      let s = 0;
      for (let k = 0; k < w; k++) s += P[i + k];
      B[j * G + i] = s / w;
    }
  }
  for (let j = 0; j < G; j++) {
    S.fill(0);
    for (let k = -r; k <= r; k++) {
      const o = Math.min(G - 1, Math.max(0, j + k)) * G;
      for (let i = 0; i < G; i++) S[i] += B[o + i];
    }
    for (let i = 0; i < G; i++) C[j * G + i] = S[i] / w;
  }
  return C;
}
const samp = (A, x, z) => {
  const u = Math.min(G - 1.001, Math.max(0, ((x - X0) / SX) * G - 0.5)),
    v = Math.min(G - 1.001, Math.max(0, ((z - Z0) / SZ) * G - 0.5));
  const i = u | 0,
    j = v | 0,
    fu = u - i,
    fv = v - j,
    o = j * G + i;
  return (A[o] * (1 - fu) + A[o + 1] * fu) * (1 - fv) + (A[o + G] * (1 - fu) + A[o + G + 1] * fu) * fv;
};

const NT = 256;
function noiseTable(P, oct, s, gain = 2.2) {
  const T = new Float32Array(NT * NT);
  let a = 0.5,
    n = 0;
  for (let k = 0; k < oct; k++, a *= 0.55, P *= 2) {
    const L = new Float32Array(P * P);
    for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) L[j * P + i] = hsh(i, j, s + k);
    const sc = P / NT;
    n += a;
    for (let j = 0; j < NT; j++) {
      const y = j * sc,
        j0 = y | 0,
        fy = y - j0,
        v = fy * fy * (3 - 2 * fy),
        r0 = j0 * P,
        r1 = ((j0 + 1) % P) * P;
      for (let i = 0; i < NT; i++) {
        const x = i * sc,
          i0 = x | 0,
          i1 = (i0 + 1) % P,
          fx = x - i0,
          u = fx * fx * (3 - 2 * fx);
        const p = L[r0 + i0],
          q = L[r0 + i1],
          r = L[r1 + i0],
          t = L[r1 + i1];
        T[j * NT + i] += a * (p + (q - p) * u + (r - p) * v + (p - q - r + t) * u * v);
      }
    }
  }
  for (let i = 0; i < NT * NT; i++) T[i] = sat((T[i] / n - 0.5) * gain + 0.5);
  return T;
}

function tab(T, u, v) {
  const fu = Math.floor(u),
    fv = Math.floor(v),
    a = u - fu,
    b = v - fv,
    i = fu & 255,
    j = fv & 255,
    i1 = (i + 1) & 255,
    j1 = (j + 1) & 255;
  return (
    (T[j * NT + i] * (1 - a) + T[j * NT + i1] * a) * (1 - b) + (T[j1 * NT + i] * (1 - a) + T[j1 * NT + i1] * a) * b
  );
}
let tables = null;
const getTables = () =>
  (tables ||= {
    a: noiseTable(6, 5, 101),
    b: noiseTable(6, 5, 211),
    c: noiseTable(16, 4, 307, 2.6),
    d: noiseTable(32, 3, 401, 2.6),
  });

function stones() {
  const R = rng(977),
    mm = (TILE * 1000) / N;
  const H = new Float32Array(N * N),
    tone = new Float32Array(N * N).fill(0.5),
    rank = new Float32Array(N * N).fill(1);
  const classes = [
    [7.5, 130, 0.0],
    [5.8, 450, 0.12],
    [4.6, 1000, 0.3],
    [3.7, 1700, 0.5],
    [3.1, 1800, 0.7],
  ];
  const gap = new Uint8Array(N * N);
  for (const [rad, count, r0] of classes)
    for (let k = 0; k < count; k++) {
      const cx = (R() * N) | 0,
        cy = (R() * N) | 0,
        r = (rad * (0.75 + 0.5 * R())) / mm;
      if (gap[cy * N + cx]) continue;
      const sides = 5 + ((R() * 3) | 0),
        an = R() * 6.283,
        el = 0.6 + R() * 0.4,
        ca = Math.cos(an),
        sa = Math.sin(an);
      const pl = new Float32Array(sides * 3);
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * 6.283 + (R() - 0.5) * 0.5;
        pl[s * 3] = Math.cos(a);
        pl[s * 3 + 1] = Math.sin(a);
        pl[s * 3 + 2] = 0.75 + R() * 0.25;
      }
      const top = (0.6 + 0.4 * R()) * Math.min(1, 0.6 + rad / 12),
        tx = (R() - 0.5) * 0.3,
        ty = (R() - 0.5) * 0.3;
      const q = R(),
        tn = q < 0.35 ? R() * 0.25 : q < 0.75 ? 0.4 + R() * 0.25 : 0.8 + R() * 0.2;
      const rk = Math.min(0.95, r0 + R() * 0.35),
        bev = 0.4 + R() * 0.25,
        dome = R() < 0.3 ? 0.4 : 0.08;
      const ext = Math.ceil(r * 1.5);
      for (let y = -ext; y <= ext; y++)
        for (let x = -ext; x <= ext; x++) {
          const u = (x * ca + y * sa) / r,
            v = (-x * sa + y * ca) / (r * el);
          let d = -9;
          for (let s = 0; s < sides * 3; s += 3) {
            const e = u * pl[s] + v * pl[s + 1] - pl[s + 2];
            if (e > d) d = e;
          }
          const rr = Math.sqrt(u * u + v * v);
          d = Math.max(d, rr - 1.1);
          if (d > 0.25) continue;
          const o = ((cy + y + N) & 1023) * N + ((cx + x + N) & 1023);
          gap[o] = 1;
          if (d > 0) {
            if (H[o] === 0 && d < 0.2) rank[o] = Math.min(rank[o], rk);
            continue;
          }
          const edge = Math.min(1, -d / bev);
          const h = top * (0.15 + 0.85 * edge * (2 - edge)) * (1 + tx * u + ty * v) * (1 - dome * rr * rr * 0.6);
          if (h > H[o]) {
            H[o] = h;
            tone[o] = tn;
            rank[o] = rk;
          }
        }
    }
  const L = new Uint8Array(N * N * 4),
    at = (i, j) => H[(j & 1023) * N + (i & 1023)];
  const amp = 2 / mm;
  const OD = [];
  for (let k = 0; k < 6; k++)
    for (const s of [2, 5, 9])
      OD.push(Math.round(Math.cos(k * 1.047 + 0.3) * s), Math.round(Math.sin(k * 1.047 + 0.3) * s), amp / s);
  const SD = [];
  for (const s of [2, 4, 7, 10]) SD.push(Math.round(LX * s), Math.round(LZ * s), s);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const o = j * N + i,
        p = o * 4,
        h = H[o];
      const gx = (at(i + 2, j) - at(i - 2, j)) * 0.25 * amp,
        gy = (at(i, j + 2) - at(i, j - 2)) * 0.25 * amp;
      let occ = 0,
        sh = 0;
      for (let k = 0; k < 54; k += 9) {
        let m = 0;
        for (let s = k; s < k + 9; s += 3) {
          const dh = (at(i + OD[s], j + OD[s + 1]) - h) * OD[s + 2];
          if (dh > m) m = dh;
        }
        occ += m / Math.sqrt(1 + m * m);
      }
      for (let s = 0; s < 12; s += 3) {
        const dh = ((at(i + SD[s], j + SD[s + 1]) - h) * amp) / SD[s + 2] - 0.5;
        if (dh > sh) sh = dh;
      }
      const form = Math.exp(Math.max(-0.7, Math.min(0.6, -(gx * LX + gy * LZ) * 1.0)));
      const lit = form * (1 - 0.8 * (occ / 6)) * (1 - 0.4 * sat(sh * 3));
      L[p] = sat(h) * 255;
      L[p + 1] = tone[o] * 255;
      L[p + 2] = rank[o] * 255;
      L[p + 3] = sat(lit * 0.62) * 255;
    }
  return L;
}

function fracture() {
  const M = 512,
    R = rng(31);
  const per = (x, y, P, s) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      fx = x - i,
      fy = y - j,
      u = fx * fx * (3 - 2 * fx),
      v = fy * fy * (3 - 2 * fy);
    const i0 = ((i % P) + P) % P,
      j0 = ((j % P) + P) % P,
      i1 = (i0 + 1) % P,
      j1 = (j0 + 1) % P;
    const a = hsh(i0, j0, s),
      b = hsh(i1, j0, s),
      c = hsh(i0, j1, s),
      d = hsh(i1, j1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const pf = (u, v, P, o, s) => {
    let a = 0.5,
      t = 0,
      n = 0;
    for (let k = 0; k < o; k++) {
      t += a * per(u * P, v * P, P, s + k);
      n += a;
      a *= 0.55;
      P *= 2;
    }
    return t / n;
  };
  const C = 10,
    pts = [];
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) pts.push([i + 0.05 + R() * 0.9, j + 0.05 + R() * 0.9, R()]);
  const F = new Float32Array(M * M * 4);
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      const u = i / M,
        v = j / M,
        o = (j * M + i) * 4;
      const f = pf(u, v, 8, 5, 3);
      F[o] = sat((f - 0.5) * 2.2 + 0.5);
      const wx = (u + (pf(u, v, 8, 4, 50) - 0.5) * 0.09) * C,
        wy = (v + (pf(u, v, 8, 4, 60) - 0.5) * 0.09) * C,
        ci = Math.floor(wx),
        cj = Math.floor(wy);
      let d1 = 9,
        b = null,
        bx = 0,
        by = 0;
      const near = [];
      for (let y = -1; y <= 1; y++)
        for (let x = -1; x <= 1; x++) {
          const p = pts[((cj + y + C) % C) * C + ((ci + x + C) % C)];
          const px = p[0] + (ci + x) - ((((ci + x) % C) + C) % C),
            py = p[1] + (cj + y) - ((((cj + y) % C) + C) % C);
          const d = (px - wx) ** 2 + (py - wy) ** 2;
          near.push(px, py);
          if (d < d1) {
            d1 = d;
            b = p;
            bx = px;
            by = py;
          }
        }
      let e = 9;
      for (let k = 0; k < 18; k += 2) {
        const dx = near[k] - bx,
          dy = near[k + 1] - by,
          l = Math.hypot(dx, dy);
        if (l < 1e-6) continue;
        e = Math.min(e, (((near[k] + bx) / 2 - wx) * dx) / l + (((near[k + 1] + by) / 2 - wy) * dy) / l);
      }
      F[o + 1] = sat(e / 0.25);
      F[o + 2] = b[2];
      F[o + 3] = sat((pf(u, v, 64, 3, 90) - 0.5) * 2.4 + 0.5);
    }
  const L = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const a = ((j >> 1) * M + (i >> 1)) * 4,
        b = ((j >> 1) * M + (((i >> 1) + 1) % M)) * 4,
        c = ((((j >> 1) + 1) % M) * M + (i >> 1)) * 4,
        d = ((((j >> 1) + 1) % M) * M + (((i >> 1) + 1) % M)) * 4,
        fx = (i & 1) * 0.5,
        fy = (j & 1) * 0.5,
        p = (j * N + i) * 4;
      for (let k = 0; k < 4; k++)
        L[p + k] =
          k === 2
            ? F[a + 2] * 255
            : 255 * ((F[a + k] * (1 - fx) + F[b + k] * fx) * (1 - fy) + (F[c + k] * (1 - fx) + F[d + k] * fx) * fy);
    }
  return L;
}

const f4 = (x) => x.toFixed(5);

const WN = 512;
async function puddles(S, sv) {
  const out = new Float32Array(WN * WN * 2).fill(-1);
  try {
    const r = await fetch(new URL('../../../snap/floor-puddles.bin.gz', import.meta.url));
    if (r.ok) {
      const b = await r.arrayBuffer();
      const h = new Uint8Array(b, 0, 2);
      const raw =
        h[0] === 0x1f && h[1] === 0x8b
          ? await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
          : b;
      if (raw.byteLength === out.byteLength) {
        out.set(new Float32Array(raw));
        return out;
      }
    }
  } catch {}
  const gpu = S.gpu,
    d = gpu && gpu.d,
    T = gpu && gpu.G;
  if (!d || !T || !T.A || !T.B || !T.M) {
    for (let j = 0; j < WN; j++)
      for (let i = 0; i < WN; i++) {
        const w = samp(sv.wet, X0 + ((i + 0.5) / WN) * SX, Z0 + ((j + 0.5) / WN) * SZ),
          v = (w - 0.65) * 2.5;
        out[(j * WN + i) * 2] = out[(j * WN + i) * 2 + 1] = v;
      }
    return out;
  }
  const inp = new Float32Array(G * G * 2 + 4);
  inp.set([sv.map[0], sv.map[1], sv.map[2], 0]);
  for (let i = 0; i < G * G; i++) {
    inp[4 + i * 2] = sv.wet[i];
    inp[5 + i * 2] = sv.aux[i];
  }
  const code = /* wgsl */ `
@group(0) @binding(0) var<storage, read> IN: array<f32>;
@group(0) @binding(1) var<storage, read_write> OUT: array<vec2f>;
@group(0) @binding(2) var tA: texture_2d_array<f32>;
@group(0) @binding(3) var tB: texture_2d_array<f32>;
@group(0) @binding(4) var tM: texture_2d_array<f32>;
@group(0) @binding(5) var sm: sampler;
fn A(l: u32, uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(tA, sm, uv, l, lod); }
fn M(uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(tM, sm, uv, 3u, lod); }
fn ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn h2(p: vec2f) -> vec2f {
  var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
fn mixb(a: f32, b: f32, k: f32) -> f32 {
  return clamp(0.5 + (mix(a, b, k) - 0.5) * inverseSqrt((1.0 - k) * (1.0 - k) + k * k), 0.0, 1.0);
}
fn cell(i: i32, j: i32) -> vec2f {
  let o = 4 + (clamp(j, 0, ${G - 1}) * ${G} + clamp(i, 0, ${G - 1})) * 2; return vec2f(IN[o], IN[o + 1]);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${WN}u || id.y >= ${WN}u) { return; }
  let t = (vec2f(id.xy) + 0.5) / ${WN}.0;
  let p = vec2f(${f4(X0)}, ${f4(Z0)}) + t * vec2f(${f4(SX)}, ${f4(SZ)});
  let g = t * ${G}.0 - 0.5; let gi = vec2i(floor(g)); let gf = fract(g);
  var wet = mix(mix(cell(gi.x, gi.y).x, cell(gi.x + 1, gi.y).x, gf.x), mix(cell(gi.x, gi.y + 1).x, cell(gi.x + 1, gi.y + 1).x, gf.x), gf.y);
  let aux = cell(i32(round(g.x)), i32(round(g.y))).y;
  let uv = p + vec2f(IN[0], IN[1]); let seed = IN[2];
  let off = fract(vec2f(seed * 7.31 + 0.13, seed * 3.17 + 0.71) * vec2f(1.0, 1.618));
  let off2 = fract(off.yx * 5.13 + 0.37);
  let mac = M(p / 5.3 + off2, 1.0);
  let tuv = uv / 2.0 + off; let k = mac.z * 6.0; let ki = floor(k);
  let u1 = tuv + h2(vec2f(ki, 3.1)); let u2 = tuv + h2(vec2f(ki + 1.0, 3.1));
  let a1 = A(15u, u1, 1.0).a; let a2 = A(15u, u2, 1.0).a; let bl = ss(0.35, 0.65, k - ki + (a2 - a1) * 0.6);
  let bc = textureSampleLevel(tB, sm, select(u1, u2, bl > 0.5), 15u, 1.0).a;
  let relief = clamp((0.5 - mix(a1, a2, bl)) * 2.5 + (0.8 - bc) * 1.2, -1.0, 1.0);
  let W = A(37u, uv / 3.2 + off2, 0.5);
  if (aux > 1.5) {
    let m1 = M(p / 1.3 + 0.31, 1.0).x; let m2 = M(p.yx / 0.45 + 0.7, 2.5).y;
    let tear = ((m1 - 0.5) * 0.35 + (m2 - 0.5) * 0.3) * ss(0.2, 0.6, wet);
    wet = clamp(wet * 0.9 + tear + 0.06 * ss(0.2, 0.5, wet), 0.08, 1.0);
  }
  let fld = mixb(mixb(W.r, mac.y, 0.35), W.g, 0.4);
  let lvl = clamp((wet - 0.5) / 0.4, -0.5, 1.2); let gate = (wet - 0.585) * 2.5;
  //
  OUT[id.y * ${WN}u + id.x] = vec2f(max(-1.0, min(lvl - (1.0 - (fld + (W.b - 0.5) * 0.2 + relief * 0.08)), gate)), max(-1.0, min(lvl - (1.0 - (fld + (W.b - 0.5) * 0.1)), gate)));
}
`;
  const bufs = [];
  let scoped = false;
  try {
    const mk = (size, usage) => {
      const b = d.createBuffer({ size, usage });
      bufs.push(b);
      return b;
    };
    d.pushErrorScope('validation');
    scoped = true;
    const pipe = d.createComputePipeline({
      layout: 'auto',
      compute: { module: d.createShaderModule({ code }), entryPoint: 'main' },
    });
    const bi = mk(inp.byteLength, 128 | 8),
      bo = mk(out.byteLength, 128 | 4),
      br = mk(out.byteLength, 1 | 8);
    d.queue.writeBuffer(bi, 0, inp);
    const smp = d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
    });
    const bg = d.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [{ buffer: bi }, { buffer: bo }, T.A, T.B, T.M, smp].map((resource, binding) => ({ binding, resource })),
    });
    const e = d.createCommandEncoder(),
      ps = e.beginComputePass();
    ps.setPipeline(pipe);
    ps.setBindGroup(0, bg);
    ps.dispatchWorkgroups(WN / 8, WN / 8);
    ps.end();
    e.copyBufferToBuffer(bo, 0, br, 0, out.byteLength);
    d.queue.submit([e.finish()]);
    scoped = false;
    const [err] = await Promise.all([d.popErrorScope(), br.mapAsync(1)]);
    if (err) throw new Error(err.message);
    out.set(new Float32Array(br.getMappedRange()));
    br.unmap();
    return out;
  } catch (err) {
    if (scoped) d.popErrorScope();
    console.warn('floor: puddle bake failed, ' + err);
    return puddles({}, sv);
  } finally {
    for (const b of bufs) b.destroy();
  }
}

function sculpt(sv, o = {}, J0 = 0, J1 = N) {
  let R = rng(4127);
  const T = getTables();
  const tx = SX / N,
    tz = SZ / N;
  const wx = (i) => X0 + (i + 0.5) * tx,
    wz = (j) => Z0 + (j + 0.5) * tz;
  const nA = (x, z, s = 1.3) => tab(T.a, (x / s) * NT + 4096, (z / s) * NT + 4096);
  const nB = (x, z, s = 1.1) => tab(T.b, (z / s) * NT + 4096, (x / s) * NT + 4131);
  const nC = (x, z, s = 0.9) => tab(T.c, (x / s) * NT + 4096, (z / s) * NT + 4096);
  const nD = (x, z, s = 0.5) => tab(T.d, (z / s) * NT + 4096, (x / s) * NT + 4096);
  const touch = new Uint8Array(G * G);
  for (let i = 0; i < G * G; i++) touch[i] = sv.low[i] < 0.012 ? 1 : 0;
  const solid = new Uint8Array(G * G);
  for (let j = 3; j < G - 3; j++)
    for (let i = 3; i < G - 3; i++) {
      const c = j * G + i;
      if (!touch[c]) continue;
      let n = 0;
      for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) n += touch[c + b * G + a];
      solid[c] = n >= 8 ? 1 : 0;
    }
  const dL = distField(sv.scrap),
    dT = distField(solid),
    wear = blur(sv.wear, 6);
  const wk = o.water ?? 1,
    A0 = Math.max(0, J0 - 16),
    A1 = Math.min(N, J1 + 16),
    B0 = A0 * N,
    NN = (A1 - A0) * N;
  const lane = new Float32Array(G * G),
    free = new Float32Array(G * G);
  for (let j = Math.max(0, (A0 >> 2) - 1); j < Math.min(G, (A1 >> 2) + 2); j++)
    for (let i = 0; i < G; i++) {
      const c = j * G + i,
        x = X0 + ((i + 0.5) / G) * SX,
        z = Z0 + ((j + 0.5) / G) * SZ;
      lane[c] = Math.max(laneAt(x, z, nA(x, z, 2.3) - 0.5), ss(0.3, 0.8, wear[c]));
      const edge = Math.min(x - X0, X0 + SX - x, z - Z0, Z0 + SZ - z);
      free[c] = ss(0.005, 0.04, dT[c]) * ss(0.04, 0.22, edge);
    }
  const each = (x0, z0, x1, z1, fn) => {
    const i0 = Math.max(0, Math.floor((x0 - X0) / tx)),
      i1 = Math.min(N - 1, Math.ceil((x1 - X0) / tx)),
      j0 = Math.max(A0, Math.floor((z0 - Z0) / tz)),
      j1 = Math.min(A1 - 1, Math.ceil((z1 - Z0) / tz));
    for (let j = j0; j <= j1; j++) {
      const z = wz(j);
      for (let i = i0; i <= i1; i++) fn(j * N + i - B0, wx(i), z);
    }
  };
  const FAR = 0.04;
  const crack = new Float32Array(NN).fill(FAR),
    cwid = new Float32Array(NN);
  const spall = new Float32Array(NN).fill(FAR),
    sdep = new Float32Array(NN);
  const seg = (ax, az, bx, bz, wa, wb) => {
    const m = 0.03,
      dx = bx - ax,
      dz = bz - az,
      il = 1 / (dx * dx + dz * dz || 1);
    each(Math.min(ax, bx) - m, Math.min(az, bz) - m, Math.max(ax, bx) + m, Math.max(az, bz) + m, (c, x, z) => {
      const t = sat(((x - ax) * dx + (z - az) * dz) * il),
        ex = x - ax - dx * t,
        ez = z - az - dz * t,
        w = wa + (wb - wa) * t;
      const d = Math.sqrt(ex * ex + ez * ez) - w;
      if (d < crack[c]) {
        crack[c] = d;
        cwid[c] = w;
      }
    });
  };
  const kink = (W, it) => {
    let P = W;
    for (let k = 0; k < it; k++) {
      const Q = [P[0]];
      for (let i = 0; i + 1 < P.length; i++) {
        const a = P[i],
          b = P[i + 1],
          dx = b[0] - a[0],
          dz = b[1] - a[1],
          q = (R() - 0.5) * 0.32,
          t = 0.3 + R() * 0.4;
        Q.push([a[0] + dx * t - dz * q, a[1] + dz * t + dx * q], b);
      }
      P = Q;
    }
    return P;
  };
  const run = (W, w, branch) => {
    const P = kink(W, branch ? 4 : 5),
      ph = R() * 50;
    let len = 0,
      s = 0,
      pw = branch ? w : 0.0003;
    for (let i = 1; i < P.length; i++) len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    let forked = branch;
    for (let i = 1; i < P.length; i++) {
      const [ax, az] = P[i - 1],
        [bx, bz] = P[i];
      s += Math.hypot(bx - ax, bz - az);
      const u = s / len;
      const open = vn(s * 8 + ph, ph, 5),
        open2 = vn(s * 30 + ph, ph, 6);
      const nw = Math.max(
        0.0003,
        w * (branch ? 1 : ss(0, 0.25, u)) * (1 - ss(branch ? 0.2 : 0.7, 1, u)) * (0.35 + 1.0 * open + 0.3 * open2),
      );
      seg(ax, az, bx, bz, pw, nw);
      pw = nw;
      if (!forked && u > 0.55) {
        forked = true;
        const a = Math.atan2(bz - az, bx - ax) + (R() < 0.5 ? -0.8 : 0.8),
          l = 0.12 + R() * 0.1;
        run(
          [
            [bx, bz],
            [bx + Math.cos(a) * l, bz + Math.sin(a) * l],
          ],
          nw * 0.7,
          true,
        );
      }
    }
  };
  CRACKS.forEach(([w, W], k) => {
    R = rng(100 + k * 7);
    run(W, w * 0.001, false);
  });
  const poly = (P, out, m = FAR, put) => {
    let x0 = 9,
      z0 = 9,
      x1 = -9,
      z1 = -9;
    for (const [x, z] of P) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    const n = P.length,
      E = new Float64Array(n * 5);
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ex = P[i][0] - P[j][0],
        ez = P[i][1] - P[j][1];
      E.set([P[j][0], P[j][1], ex, ez, 1 / (ex * ex + ez * ez || 1)], i * 5);
    }
    each(x0 - m, z0 - m, x1 + m, z1 + m, (c, x, z) => {
      let d = 9,
        inside = false;
      for (let i = 0; i < n * 5; i += 5) {
        const ex = E[i + 2],
          ez = E[i + 3],
          qx0 = x - E[i],
          qz0 = z - E[i + 1];
        let t = (qx0 * ex + qz0 * ez) * E[i + 4];
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = qx0 - ex * t,
          qz = qz0 - ez * t,
          dd = qx * qx + qz * qz;
        if (dd < d) d = dd;
        if (qz0 < 0 !== qz0 < ez && qx0 < (qz0 / ez) * ex) inside = !inside;
      }
      d = (inside ? -1 : 1) * Math.sqrt(d);
      if (d < out[c]) {
        out[c] = d;
        if (put) put(c);
      }
    });
  };
  const roughen = (P, it, amp) => {
    for (let k = 0; k < it; k++) {
      const Q = [];
      for (let i = 0; i < P.length; i++) {
        const a = P[i],
          b = P[(i + 1) % P.length],
          dx = b[0] - a[0],
          dz = b[1] - a[1],
          q = (R() - 0.5) * amp,
          t = 0.35 + R() * 0.3;
        Q.push(a, [a[0] + dx * t - dz * q, a[1] + dz * t + dx * q]);
      }
      P = Q;
    }
    return P;
  };
  const frame = (x, z, an) => {
    const c = Math.cos(an),
      s = Math.sin(an);
    return (u, v) => [x + u * c - v * s, z + u * s + v * c];
  };
  const blob = (at, cu, cv, a, b, n, jit = 0.5) => {
    const P = [];
    for (let i = 0; i < n; i++) {
      const t = ((i + R() * 0.6) / n) * 6.283,
        r = 1 - jit / 2 + R() * jit;
      P.push(at(cu + Math.cos(t) * a * r, cv + Math.sin(t) * b * r));
    }
    return roughen(P, 2, 0.35);
  };
  SPALLS.forEach(([x, z, rx, rz, an, dep], k) => {
    R = rng(300 + k * 13);
    const at = frame(x, z, an),
      put = (c) => {
        sdep[c] = dep;
      };
    poly(blob(at, 0, 0, rx, rz, 7, 0.7), spall, FAR, put);
    poly(blob(at, rx * 0.7, rz * 0.3, rx * 0.5, rz * 0.6, 6, 0.6), spall, FAR, put);
    poly(blob(at, -rx * 0.65, -rz * 0.2, rx * 0.4, rz * 0.5, 5, 0.6), spall, FAR, put);
    const t = R() * 6.283,
      r = 0.01 + R() * 0.008;
    poly(blob(at, Math.cos(t) * rx * 1.4, Math.sin(t) * rz * 1.6, r * 1.3, r, 5), spall, 0.015, (c) => {
      sdep[c] = dep * 0.6;
    });
  });
  const HB = new Float32Array(NN + 64 * N),
    H = HB.subarray(32 * N, 32 * N + NN);
  const F32 = () => new Float32Array(NN);
  const DH = new Float64Array(NN),
    DE = new Float64Array(NN),
    DF = new Float64Array(NN);
  const ALB = F32(),
    EXP = F32(),
    WAT = F32(),
    POL = F32(),
    RO = F32(),
    FREE = F32(),
    DIRT = F32(),
    KEEP = F32();
  const keep0 = o.keep ?? 0.8,
    WL = -2.2;
  const gi = new Int32Array(N),
    gu = new Float32Array(N),
    wi = new Int32Array(N),
    wu = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let u = Math.min(G - 1.001, Math.max(0, ((i + 0.5) / N) * G - 0.5));
    gi[i] = u | 0;
    gu[i] = u - (u | 0);
    u = Math.min(WN - 1.001, Math.max(0, ((i + 0.5) / N) * WN - 0.5));
    wi[i] = u | 0;
    wu[i] = u - (u | 0);
  }
  const rows = (j0, j1) => {
    for (let j = j0; j < j1; j++) {
      const z = wz(j),
        row = gi[j] * G,
        fv = gu[j];
      for (let i = 0; i < N; i++) {
        const x = wx(i),
          c = j * N + i - B0,
          g = row + gi[i],
          fu = gu[i],
          w0 = (1 - fu) * (1 - fv),
          w1 = fu * (1 - fv),
          w2 = (1 - fu) * fv,
          w3 = fu * fv;
        const fr = free[g] * w0 + free[g + 1] * w1 + free[g + G] * w2 + free[g + G + 1] * w3;
        FREE[c] = fr;
        if (fr <= 0.001) {
          ALB[c] = 1;
          KEEP[c] = 1;
          continue;
        }
        const ln = lane[g] * w0 + lane[g + 1] * w1 + lane[g + G] * w2 + lane[g + G + 1] * w3;
        const a = nA(x, z),
          b = nB(x, z),
          m = nC(x, z),
          f = nD(x, z);
        let h = 0.8 + (a - 0.5) * 0.6 - ln * 1.6;
        const ev = ln * 0.95 + (b - 0.5) * 0.7 + (m - 0.5) * 0.4 + (f - 0.5) * 0.12;
        const bare = ss(0.5, 1.0, ev) * 0.95;
        let ex = Math.max(bare, 0.06 * ss(0.5, 0.8, m));
        h -= bare * 0.9;
        let alb = 1 + (b - 0.5) * 0.1 + 0.08 * ln + 0.06 * bare,
          pol = ln,
          ro = -0.08 * ln,
          dirt = 0,
          keep = keep0 - 0.35 * bare;
        if (crack[c] < FAR) {
          const dc = crack[c] + (f - 0.5) * 0.001,
            str = ss(0.0003, 0.0016, cwid[c]);
          const gc = 1 - ss(-0.0005, 0.001, dc);
          const chip = ss(0.58, 0.64, nC(x + 1.7, z, 0.4) * 0.7 + f * 0.3) * str;
          const lipw = 0.003 + 0.008 * nC(x - 0.3, z + 2, 0.35);
          const lipc = (1 - ss(lipw - 0.001, lipw + 0.001, dc)) * chip;
          h -= lipc * 0.9;
          alb *= 1 + 0.15 * lipc;
          ex = Math.max(ex, lipc * 0.7);
          h -= gc * (0.8 + 1.8 * str);
          dirt = Math.max(dirt, gc * (0.35 + 0.4 * str));
          ex *= 1 - gc;
          ro += 0.1 * gc;
        }
        if (spall[c] < FAR) {
          const ds = spall[c] + (m - 0.5) * 0.014 + (f - 0.5) * 0.004,
            dep = sdep[c] || 2;
          const ramp = 0.0015 + 0.014 * ss(0.4, 0.7, nA(z, x, 0.6));
          const inS = 1 - ss(-ramp, 0.0015, ds),
            deep = ss(0.0, 0.025, -ds);
          h -= inS * (dep * (0.55 + 0.45 * deep) + (m - 0.5) * 0.6 + (f - 0.5) * 0.4) * (1 - 0.6 * dirt);
          ex += (1 - ex) * inS;
          pol *= 1 - 0.7 * inS;
          alb *= 1 - 0.18 * inS;
          ro += 0.1 * inS;
          keep += (0.4 - keep) * inS;
          dirt *= 1 - inS;
          ex = Math.max(ex, 0.5 * (1 - ss(0, 0.025, ds)));
        }
        DH[c] = Math.max(h, -3.8);
        DE[c] = ex;
        DF[c] = fr;
        ALB[c] = alb;
        POL[c] = sat(pol);
        RO[c] = ro;
        DIRT[c] = dirt;
        KEEP[c] = keep;
      }
    }
  };
  for (let j = A0; j < A1; j += 64) rows(j, Math.min(A1, j + 64));
  return (WD) => {
    const near = new Float32Array(G * G),
      shore = new Uint8Array(G * G);
    for (let j = 0; j < G; j++)
      for (let i = 0; i < G; i++) {
        let v = -1;
        for (let b = 0; b < 2; b++)
          for (let a = 0; a < 2; a++) v = Math.max(v, WD[((j * 2 + b) * WN + i * 2 + a) * 2 + 1]);
        near[j * G + i] = ss(-0.25, 0.05, v);
        shore[j * G + i] = v > -0.08 ? 1 : 0;
      }
    const sinkF = blur(blur(near, 10), 10),
      dS = distField(shore);
    for (let i = 0; i < G * G; i++) dS[i] = 1 - ss(0.012, 0.07, dS[i]);
    const calmF = blur(dS, 2);
    const wetRows = (j0, j1) => {
      for (let j = j0; j < j1; j++) {
        const row = gi[j] * G,
          fv = gu[j],
          wrow = wi[j] * WN,
          wv = wu[j];
        for (let i = 0; i < N; i++) {
          const c = j * N + i - B0,
            fr = DF[c];
          if (fr === 0) continue;
          const g = row + gi[i],
            fu = gu[i],
            w0 = (1 - fu) * (1 - fv),
            w1 = fu * (1 - fv),
            w2 = (1 - fu) * fv,
            w3 = fu * fv;
          let h = DH[c],
            ex = DE[c],
            wat = 0;
          if (wk > 0) {
            const q = (wrow + wi[i]) * 2,
              r2 = q + WN * 2,
              e = wu[i];
            const dep = (WD[q] * (1 - e) + WD[q + 2] * e) * (1 - wv) + (WD[r2] * (1 - e) + WD[r2 + 2] * e) * wv;
            const fall = (sinkF[g] * w0 + sinkF[g + 1] * w1 + sinkF[g + G] * w2 + sinkF[g + G + 1] * w3) * wk;
            const calm = (calmF[g] * w0 + calmF[g + 1] * w1 + calmF[g + G] * w2 + calmF[g + G + 1] * w3) * wk;
            h += (Math.max(WL + 0.3, WL + 0.6 + h * 0.5) - h) * sat(fall * 1.3);
            h += (WL - h) * calm;
            ex *= 1 - calm;
            wat = ss(-0.03, 0.0, dep) * wk;
            h += (WL - h) * wat;
          }
          h = Math.max(-HR, Math.min(HR, h)) * fr;
          if (h > 0.3 && dL[g] < 0.06)
            h = 0.3 + (h - 0.3) * ss(0.01, 0.04, dL[g] * w0 + dL[g + 1] * w1 + dL[g + G] * w2 + dL[g + G + 1] * w3);
          H[c] = h;
          EXP[c] = sat(ex);
          WAT[c] = wat;
        }
      }
    };
    for (let j = A0; j < A1; j += 64) wetRows(j, Math.min(A1, j + 64));
    const tmm = ((tx + tz) / 2) * 1000;
    const off = (dx, dz, s) =>
      32 * N + Math.round(dx * s * (tmm / (tx * 1000))) + N * Math.round(dz * s * (tmm / (tz * 1000)));
    const DO = new Int32Array(32),
      DK = new Float32Array(32),
      SO = new Int32Array(6),
      SDist = new Float32Array(6);
    for (let k = 0; k < 8; k++) {
      const a = k * 0.785 + 0.39;
      [1.5, 3, 6, 12].forEach((s, n) => {
        DO[k * 4 + n] = off(Math.cos(a), Math.sin(a), s);
        DK[k * 4 + n] = 3 / (s * tmm);
      });
    }
    [1.5, 2.5, 4, 6, 9, 13].forEach((s, n) => {
      SO[n] = off(LX, LZ, s);
      SDist[n] = s * tmm;
    });
    const kC = o.occ ?? 1.2,
      kS = o.cast ?? 0.45,
      kF = o.form ?? 2.0,
      igx = 1 / (2 * tx * 1000),
      igz = 1 / (2 * tz * 1000);
    const CAV = F32().fill(1),
      LIT = F32().fill(1);
    let sum = 0,
      cnt = 0;
    const shadeRows = (j0, j1) => {
      for (let j = Math.max(16, j0); j < Math.min(N - 16, j1); j++)
        for (let i = 16; i < N - 16; i++) {
          const c = j * N + i - B0;
          if (FREE[c] <= 0.001) continue;
          const h = H[c];
          let occ = 0,
            mean = 0;
          for (let k = 0; k < 32; k += 4) {
            let mx = 0;
            for (let s = k; s < k + 4; s++) {
              const r = (HB[c + DO[s]] - h) * DK[s];
              if (r > mx) mx = r;
            }
            mean += HB[c + DO[k + 2]] - h;
            occ += mx / Math.sqrt(1 + mx * mx);
          }
          occ /= 8;
          mean /= 8;
          let sh = 0;
          for (let s = 0; s < 6; s++) {
            const d = SDist[s],
              v = ((HB[c + SO[s]] - h) * 3 - d * 0.5) / (d * 0.3 + 0.5);
            if (v > sh) sh = v;
          }
          const gx = (H[c + 1] - H[c - 1]) * igx,
            gz = (H[c + N] - H[c - N]) * igz;
          const sl = -(gx * LX + gz * LZ),
            form = Math.exp(Math.max(-0.6, Math.min(0.5, (kF * sl) / Math.sqrt(1 + sl * sl * 4))));
          const cav = Math.max(0.25, 1 - occ * kC) * (1 - 0.5 * DIRT[c]);
          const crest = Math.max(-1, Math.min(1, -mean / 1.2));
          const lit = ALB[c] * form * (1 - kS * sat(sh)) * (1 + 0.12 * crest) * (1 - 0.45 * DIRT[c]);
          CAV[c] = cav;
          LIT[c] = lit;
          if (WAT[c] < 0.5) {
            sum += lit * (0.35 + 0.65 * cav);
            cnt++;
          }
        }
    };
    for (let j = J0; j < J1; j += 64) shadeRows(j, Math.min(J1, j + 64));
    const c0 = J0 * N - B0,
      c1 = J1 * N - B0,
      L0 = new Uint8Array((c1 - c0) * 4),
      L1 = new Uint8Array((c1 - c0) * 4),
      LV = new Float32Array(c1 - c0),
      VS = new Float64Array(c1 - c0);
    for (let c = c0; c < c1; c++) {
      const p = (c - c0) * 4,
        vis = sat(FREE[c] * 2) * (1 - WAT[c]);
      L0[p] = q8((H[c] / HR) * 0.5 + 0.5);
      L0[p + 1] = q8(1 + (CAV[c] - 1) * vis);
      L0[p + 3] = q8(EXP[c] * vis);
      LV[p >> 2] = LIT[c];
      VS[p >> 2] = vis;
      L1[p] = q8(RO[c] * vis + 0.5);
      L1[p + 1] = q8(vis);
      L1[p + 2] = q8(1 + (KEEP[c] - 1) * vis);
      L1[p + 3] = q8(POL[c]);
    }
    return { L0, L1, LV, VS, sum, cnt };
  };
}
const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

const BANDS = [
  [0, 384],
  [384, 704],
  [704, N],
];
function joinBands(B, o) {
  let sum = 0,
    cnt = 0;
  for (const b of B) {
    sum += b.sum;
    cnt += b.cnt;
  }
  const norm = cnt ? (o.mean ?? 1.0) / (sum / cnt) : 1;
  const L0 = new Uint8Array(N * N * 4),
    L1 = new Uint8Array(N * N * 4);
  let at = 0;
  for (const b of B) {
    const { LV, VS } = b,
      l0 = b.L0;
    for (let k = 0, p = 2; k < LV.length; k++, p += 4) l0[p] = q8((1 + (Math.min(2, LV[k] * norm) - 1) * VS[k]) * 0.5);
    L0.set(l0, at);
    L1.set(b.L1, at);
    at += l0.length;
  }
  return [L0, L1];
}

let cache = null,
  surveyed = null,
  hasMasonry = true;

function laneAt(x, z, n = 0) {
  let v = 0;
  for (const [k, r, P] of LANES) {
    let d = 9;
    for (let i = 0; i + 1 < P.length; i++) d = Math.min(d, segD(x, z, P[i][0], P[i][1], P[i + 1][0], P[i + 1][1]));
    v = Math.max(v, k * (1 - ss(r * 0.4, r * 1.5, d + n * 0.15)));
  }
  return v;
}

let ahead = null;
function pick(S) {
  const o = (S.opts && S.opts.floor) || {};
  const sv = (surveyed = ahead && ahead.S === S ? ahead.sv : survey(S));
  const fine = [],
    worn = [],
    rim = [];
  const onFeature = (x, z) => {
    for (const f of SPALLS) if (Math.hypot(x - f[0], z - f[1]) < f[2] * 1.3 + 0.04) return true;
    for (const [, P] of CRACKS)
      for (let k = 0; k + 1 < P.length; k++)
        if (segD(x, z, P[k][0], P[k][1], P[k + 1][0], P[k + 1][1]) < 0.06) return true;
    return false;
  };
  const wearAt = (x, z) => Math.max(laneAt(x, z), ss(0.3, 0.8, samp(sv.wear, x, z)));
  for (const t of S.tris(['ground'])) {
    const [x, y, z] = S.centre(t);
    if (Math.abs(y) > 0.05 || x < X0 || x > X0 + SX || z < Z0 || z > Z0 + SZ) continue;
    if (onFeature(x, z)) fine.push(t);
    else if (wearAt(x, z) > 0.1) worn.push(t);
    else rim.push(t);
  }
  const g0 = [o.k ?? 1, o.alb ?? 1.0, o.agg ?? 1, o.tone ?? 1];
  const base = {
    kind: 0,
    amp: 0.004,
    fade: 0.05,
    shadow: o.shadow ?? 0,
    bump: o.bump ?? 1.5,
    g0,
    g1: [o.cav ?? 1, 0, 0, 0],
    domain: 'floor',
    cell: 0.2,
  };
  const out = [
    {
      ...base,
      name: 'floor cracks',
      tris: fine,
      edge: o.fineEdge || 0.0021,
      at: o.at || [6.0, 0.45],
      levels: 5,
      cell: 0.15,
    },
    { ...base, name: 'floor worn', tris: worn, edge: o.edge || 0.0042, at: o.at2 || [6.0, 0.8], levels: 4 },
    { ...base, name: 'floor rim', tris: rim, edge: 0.016, at: [6.0, 1.8], levels: 2, cell: 0.4 },
  ];
  const ext = o.extend ?? 0,
    A = S.area,
    lo = [A.lo[0] - ext * 1.4, A.lo[1], A.lo[2] - ext * 1.5],
    hi = [A.hi[0] + ext * 0.5, A.hi[1], A.hi[2] + ext * 0.5];
  const sets = { 11: [], 12: [], 13: [] },
    far = { 11: [], 12: [], 13: [] };
  const mas = S.tris([11, 12, 13]).filter((t) => S.sway(S.v(t)) === 0),
    share = new Map();
  for (const t of mas) {
    const c = S.chunk(t);
    share.set(c, (share.get(c) || 0) + 1);
  }
  for (const t of mas) {
    const c = S.chunk(t);
    if (!o.masonry && c && c.ni / 3 > 100000 && share.get(c) < (c.ni / 3) * 0.02) continue;
    sets[S.mat(S.v(t))].push(t);
  }
  if (ext > 0)
    for (const c of S.chunks) {
      if (c.kind !== 0 || c.far || [0, 1, 2].some((a) => c.hi[a] < lo[a] || c.o[a] > hi[a])) continue;
      for (let i = c.i0, e = c.i0 + c.ni; i < e; i += 3) {
        const v = S.I[i] * GW,
          m = S.U[v + 6] >>> 24;
        if (m < 11 || m > 13) continue;
        const x = S.F[v],
          y = S.F[v + 1],
          z = S.F[v + 2];
        if (S.inBox([x, y, z], A.lo, A.hi) || !S.inBox([x, y, z], lo, hi) || S.taken[i / 3]) continue;
        if (m === 11 && y < 0.2 && x < -3.9) continue;
        far[m].push(i / 3);
      }
    }
  const names = { 11: 'concrete', 12: 'plaster', 13: 'brick' },
    amps = { 11: 0.004, 12: 0.003, 13: 0.008 };
  for (const m of [11, 12, 13]) {
    const mb = {
      kind: m - 10,
      amp: amps[m],
      fade: 0.01,
      shadow: 0.8,
      bump: o.mbump ?? 1.2,
      g0: [o.k ?? 1, o.malb ?? 1.05, 0, 0],
      g1: [1, 0, 0, 0],
      domain: 'floor-' + names[m],
      cell: 0.25,
    };
    out.push({ ...mb, name: names[m], tris: sets[m], edge: o.medge || 0.004, at: [3.0, 0.6], levels: 3, smooth: 0.3 });
    out.push({
      ...mb,
      name: names[m] + ' walls',
      tris: far[m],
      edge: 0.006,
      at: [4.0, 1.5],
      levels: 3,
      cell: 0.5,
      fade: 0.05,
    });
  }
  hasMasonry = [11, 12, 13].some((m) => sets[m].length || far[m].length);
  return out.filter((g) => g.tris.length);
}

export function bakeWorker() {
  let finish = null;
  onmessage = (e) => {
    try {
      const m = e.data;
      if (m.job === 'stones') {
        const r = stones();
        postMessage(r, [r.buffer]);
      } else if (m.job === 'sculpt') finish = sculpt(m.sv, m.o, m.j0, m.j1);
      else {
        const r = finish(m.wd);
        postMessage(r, [r.L0.buffer, r.L1.buffer, r.LV.buffer, r.VS.buffer]);
      }
    } catch (err) {
      postMessage(null);
    }
  };
}

function spawn(msg) {
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined') return { out: Promise.resolve(null), send() {} };
  let w = null,
    url = null,
    done;
  const out = new Promise((res) => {
    done = res;
  });
  const end = (r) => {
    if (w) w.terminate();
    if (url) URL.revokeObjectURL(url);
    w = url = null;
    done(r || null);
  };
  const send = (m) => {
    if (w)
      try {
        w.postMessage(m);
      } catch (e) {
        end(null);
      }
  };
  try {
    url = URL.createObjectURL(
      new Blob([`import { bakeWorker } from ${JSON.stringify(import.meta.url)}; bakeWorker();`], {
        type: 'text/javascript',
      }),
    );
    w = new Worker(url, { type: 'module' });
    w.onmessage = (e) => end(e.data);
    w.onerror = (e) => {
      e.preventDefault();
      end(null);
    };
    send(msg);
  } catch (e) {
    end(null);
  }
  return { out, send };
}
function begin(S, sv) {
  const o = (S.opts && S.opts.floor) || {};
  const wdP = puddles(S, sv);
  const st = cache ? null : spawn({ job: 'stones' }).out.then((r) => r || stones());
  const jobs = BANDS.map(([j0, j1]) => spawn({ job: 'sculpt', sv, o, j0, j1 }));
  const L = wdP.then(async (wd) => {
    for (const j of jobs) j.send({ wd });
    const B = await Promise.all(jobs.map((j) => j.out));
    return joinBands(
      B.map((b, i) => b || sculpt(sv, o, BANDS[i][0], BANDS[i][1])(wd)),
      o,
    );
  });
  L.catch(() => {});
  return { S, sv, st, L };
}

export default {
  name: 'floor',
  order: 60,
  select: pick,
  early(S) {
    ahead = begin(S, survey(S));
  },
  async data(S) {
    const sv = surveyed || survey(S);
    const J = ahead && ahead.sv === sv ? ahead : begin(S, sv);
    ahead = null;
    const [L, st] = await Promise.all([J.L, J.st]);
    cache ||= [st || stones(), null];
    const layers = [L[0], L[1], cache[0]];
    if (hasMasonry) layers.push((cache[1] ||= fracture()));
    return { layers };
  },
  wgsl: /* wgsl */ `
fn floor_cov(a: f32, f: f32, w: f32) -> f32 { let t = mix(1.0 + w, -w, lsat(a)); return lss(t - w, t + w, f); }
fn floor_patch(q: vec2f, cell: vec2f, prob: f32, salt: f32, rough: f32) -> vec2f {
  let c = floor(q / cell); let h = lsh2(c + salt); let h2 = lsh2(c + salt + 31.7);
  if (h.x > prob) { return vec2f(1.0, h2.x); }
  let hf = cell * (0.14 + 0.2 * h2);
  let ctr = (c + 0.5) * cell + (lsh2(c + salt + 7.1) - 0.5) * (cell - 2.0 * hf) * 0.8;
  var d = q - ctr; let an = (h.y - 0.5) * 0.12; d = vec2f(d.x + d.y * an, d.y - d.x * an);
  let e = abs(d) - hf; return vec2f(max(e.x, e.y) + rough, fract(h.y * 7.3 + h2.x * 3.1));
}
//
fn floor_base(l: u32, tuv: vec2f, mz: f32, lod: f32) -> vec2f {
  let k = mz * 6.0; let ki = floor(k); let kf = k - ki;
  let u1 = tuv + lsh2(vec2f(ki, 3.1)); let u2 = tuv + lsh2(vec2f(ki + 1.0, 3.1));
  let a1 = lA(l, u1, lod).a; let a2 = lA(l, u2, lod).a;
  let bl = lss(0.35, 0.65, kf + (a2 - a1) * 0.6);
  return vec2f(mix(a1, a2, bl), lB(l, select(u1, u2, bl > 0.5), lod).a);
}

fn floor_ground(q: LQ) -> LR {
  var r = lr0();
  let p = q.p.xz; let sp = q.sp;
  let muv = (p - vec2f(${f4(X0)}, ${f4(Z0)})) / vec2f(${f4(SX)}, ${f4(SZ)});
  let ml = clamp(log2(max(sp / 0.003, 1.0)), 0.0, 6.0);
  //
  let L0 = floor_texc(0u, muv, ml);
  let L1 = floor_texc(1u, muv, ml);
  var h = (L0.x * 2.0 - 1.0) * ${f4(HR / 1000)};
  var cav = L0.y; var alb = L0.z * 2.0; var rough = L1.x - 0.5;
  let ex = L0.w; let vis = L1.y; let pol = L1.w;

  //
  if (ex > 0.01) {
    let A = floor_tex(2u, p / ${f4(TILE)}, lmip(sp * 0.6, ${f4(TILE)}));
    let show = lss(A.z - 0.08, A.z + 0.06, ex * 1.1);
    let capH = mix(1.0, 0.5, pol);
    let stone = min(A.x, capH + max(A.x - capH, 0.0) * 0.2) * show;
    let top = lss(0.03, 0.3, stone);
    h += stone * mix(0.0018, 0.0014, pol) * q.g0.z;
    let shade = A.w / 0.62;
    let sk = max(show * lsat(ex * 3.0), lsat(ex - 0.3));
    alb *= mix(1.0, mix(0.55, 1.6, A.y), top * q.g0.w) * mix(1.0, shade * 1.1, mix(0.6, 0.4, pol) * sk);
    cav *= mix(1.0, clamp(0.7 + shade * 0.5, 0.7, 1.0), sk);
    rough += 0.08 * ex * (1.0 - top) - 0.1 * top * pol;
  }
  r.h = clamp(h * q.g0.x, -0.005, 0.005);
  r.cav = clamp(1.0 - (1.0 - cav) * q.g1.x, 0.2, 1.0);
  r.alb = clamp(alb * mix(1.0, q.g0.y, vis), 0.3, 2.0);
  r.rough = clamp(rough, -0.4, 0.4);
  r.keep = L1.z;
  return r;
}

//
fn floor_proj(q: LQ) -> vec2f {
  let a = abs(q.sn); if (a.y > max(a.x, a.z)) { return q.p.xz; }
  return select(q.p.xy, q.p.zy, a.x > a.z);
}

fn floor_masonry(q: LQ) -> LR {
  var r = lr0();
  let sp = q.sp; let off = lsoff(q.seed); let off2 = fract(off.yx * 5.13 + 0.37);
  let wuv = floor_proj(q);
  let wall = 1.0 - lss(0.5, 0.85, abs(q.sn.y));
  let mac = lM(3u, wuv / 5.3 + off2, 1.0);
  let ew = max(0.0012, sp * 0.8);
  let seamK = lss(0.0, 0.01, q.seam);
  //
  let wp = wuv + q.seed * 3.1;
  let A = floor_tex(2u, wp / ${f4(TILE)}, lmip(sp, ${f4(TILE)}));
  let Fr = floor_tex(3u, wp / 1.1 + 0.21, lmip(sp, 1.1));
  let Fm = floor_tex(3u, wp.yx / 0.27 + 0.53, lmip(sp, 0.27));
  let wear = lsat(q.m.x);
  let conv = lsat(q.convex) * (1.0 - lss(0.0, 0.02, q.edgeD));
  var h = 0.0; var cav = 1.0; var alb = 1.0; var rough = 0.0; var keep = 0.7;

  if (q.kind == 3u) {
    //
    let bq = q.uv / vec2f(0.24, 0.075) + floor(off * vec2f(5.0, 8.0)) * vec2f(1.0, 2.0);
    let row = floor(bq.y); let sh = 0.5 * (row - 2.0 * floor(row * 0.5));
    let x = bq.x + sh; let c = vec2f(floor(x), row); let f = vec2f(x - c.x, bq.y - row);
    let cr = lsh2(c); let cr2 = lsh2(c + 17.3);
    let pr = floor(cr.x * 8.0) * 2.0 + sh * 2.0; let pc = floor(cr.y * 5.0);
    let bt = vec2f((pc + f.x - sh) / 5.0, (pr + f.y) / 16.0);
    let th = lA(13u, bt, lmip(sp, 1.2)).a;
    let mm = f * vec2f(0.24, 0.075);
    let ed = min(min(mm.x, 0.24 - mm.x), min(mm.y, 0.075 - mm.y));
    let zone = lss(0.45, 0.75, mac.x + (wear - 0.4) * 0.5);
    let corner = min(length(mm - vec2f(select(0.0, 0.24, cr2.x > 0.5), select(0.0, 0.075, cr2.y > 0.5))), 1.0);
    let chip = select(0.0, 1.0 - lss(0.012, 0.016 + ew, corner + (Fm.x - 0.5) * 0.02 - 0.012 * fract(cr2.x * 5.0)), fract(cr.x * 7.1 + cr2.y) > 0.78 - zone * 0.3);
    let e2 = ed - 0.005 + (Fm.x - 0.5) * 0.004 - chip * 0.02;
    let isb = lss(-ew * 0.5, ew + 0.002, e2);
    let tilt = ((f.x - 0.5) * (cr2.x - 0.5) * 0.004 + (f.y - 0.5) * (cr2.y - 0.5) * 0.002);
    let lost = lss(0.6, 0.7, Fr.x + zone * 0.2 - 0.1) * step(0.6, cr2.y);
    let face = 0.002 + (cr.y - 0.5) * 0.003 + tilt + (th - 0.6) * 0.008 - lost * (0.0025 - A.x * 0.001);
    let joint = -0.0035 - 0.003 * zone * lss(0.3, 0.7, Fr.x) + (Fm.w - 0.5) * 0.001;
    h = mix(joint, face, isb) * seamK;
    cav = mix(0.5 - 0.15 * zone, 1.0 - 0.25 * lost, isb);
    alb = mix(0.9, 1.0 + 0.1 * lost, isb); rough = 0.08 * lost; keep = 0.5;
  } else {
    let l = select(11u, 12u, q.kind == 2u);
    let bs = floor_base(l, q.uv / 1.5 + off, mac.z, lmip(sp, 1.5));
    let th = (bs.x - 0.5) * seamK;
    let rp = floor_patch(wuv + vec2f(off.x * 9.0, -0.5), vec2f(2.6, 1.9), 0.4 * step(0.9, wall), 3.0, (mac.w - 0.5) * 0.12 + (Fm.x - 0.5) * 0.01);
    let inR = 1.0 - lss(-0.004 - ew, 0.004 + ew, rp.x);
    let zone = lsat((mac.y - 0.35) * 2.2 + (wear - 0.35) * 1.2);
    //
    let ce = Fr.y * 0.0275 + (Fm.x - 0.5) * 0.006;
    let crackOn = lss(0.55, 0.8, mac.w + wear * 0.3) * step(0.45, Fr.z) * (1.0 - inR);
    let g = (1.0 - lss(0.0004, 0.002 + ew, ce)) * crackOn;
    if (q.kind == 1u) {
      //
      let expo = lsat(zone * 0.8 + conv * 0.8);
      let show = lss(A.z - 0.08, A.z + 0.08, expo);
      let void_ = lss(0.82, 0.9, fract(A.y * 5.3)) * lsat(A.x * 2.0) * (1.0 - show * 0.5) * lss(0.3, 0.6, Fr.x);
      let knock = conv * lss(0.45, 0.6, Fr.x * 0.6 + Fm.x * 0.5);
      let bite = 1.0 - lss(0.0, 0.004 + ew, q.edgeD - (0.004 + 0.014 * Fm.x) * knock);
      h = th * 0.004 + (Fr.x - 0.5) * 0.001 - expo * 0.0008 + A.x * show * 0.0018 - void_ * 0.0018 + (Fm.w - 0.5) * 0.0004;
      h = mix(h, 0.0012 + (Fr.x - 0.5) * 0.0006, inR);
      h -= bite * step(0.01, knock) * 0.003 - bite * A.x * 0.0012;
      h -= g * 0.003;
      cav = mix(1.0, clamp(0.4 + A.w, 0.4, 1.0), show) * (1.0 - 0.5 * void_) * (1.0 - 0.6 * g) * (1.0 - 0.2 * bite);
      alb = 1.0 + (A.y - 0.45) * 0.4 * A.x * show - 0.4 * g + 0.12 * bite;
      rough = 0.08 * expo - 0.06 * inR;
    } else {
      //
      let mk = lM(0u, q.uv / 1.5 + off2 + (mac.zy - 0.5) * 0.1, lmip(sp, 1.5));
      let peel = floor_cov((wear - 0.5) * 0.08, 0.5 + (mk.b - 0.5) * 0.9 + (mac.x - 0.5) * 0.3, 0.03) * seamK;
      let low = 1.0 - lss(0.1, 0.7, q.p.y);
      let fl = Fr.x + (Fm.x - 0.5) * 0.25 + (Fm.w - 0.5) * 0.08 + zone * 0.25 + low * 0.2 + conv * 0.3 - 0.2;
      let flake = max(peel, lss(0.72, 0.74 + ew * 4.0, fl)) * (1.0 - inR);
      let lip = lss(0.66, 0.72, fl) * (1.0 - flake) * (1.0 - inR);
      let tq = wuv - (floor(wuv / 0.9) + vec2f(0.1, -0.2)) * 0.9;
      let arc = sin(length(tq) * 160.0 + mac.w * 20.0 + Fr.x * 6.0);
      let sweep = lss(0.4, 0.7, mac.w) * lband(0.03, sp);
      h = th * 0.004 + arc * 0.00025 * sweep + (Fm.w - 0.5) * 0.0002 + lip * 0.0006;
      h = mix(h, -0.0022 + (Fm.x - 0.5) * 0.001 + A.x * 0.0008, flake);
      h = mix(h, 0.001 + arc * 0.0002, inR);
      h -= g * 0.002;
      cav = (1.0 - 0.3 * flake * (1.0 - lss(0.72, 0.85, fl)) - 0.15 * flake) * (1.0 - 0.6 * g);
      alb = 1.0 - 0.12 * flake - 0.4 * g + 0.05 * lip;
      rough = 0.1 * flake - 0.05 * inR; keep = mix(0.8, 0.5, flake);
    }
  }
  let lim = select(select(0.004, 0.003, q.kind == 2u), 0.008, q.kind == 3u);
  r.h = clamp(h * q.g0.x, -lim, lim);
  r.cav = clamp(cav, 0.2, 1.0); r.alb = clamp(alb * q.g0.y, 0.3, 1.8); r.rough = rough; r.keep = keep;
  return r;
}

fn floor_relief(q: LQ) -> LR {
  if (q.kind == 0u) { return floor_ground(q); }
  return floor_masonry(q);
}
`,
};
