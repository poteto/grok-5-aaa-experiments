import { makeNoise, makeRng } from '../engine/rng.js';

const GX = new Float64Array(16),
  GY = new Float64Array(16),
  GZ = new Float64Array(16);
for (let g = 0; g < 16; g++) {
  const su = g & 1 ? -1 : 1,
    sv = g & 2 ? -1 : 1;
  if (g < 8) GX[g] = su;
  else GY[g] = su;
  if (g < 4) GY[g] = sv;
  else if (g === 12 || g === 14) GX[g] = sv;
  else GZ[g] = sv;
}
const nfade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
function noiseRow(out, k0, nx, p, Y, Z, v, w, C, XI, XF, XU, amp) {
  let last = -1,
    a0 = 0,
    a1 = 0,
    a2 = 0,
    a3 = 0,
    a4 = 0,
    a5 = 0,
    a6 = 0,
    a7 = 0,
    c0 = 0,
    c1 = 0,
    c2 = 0,
    c3 = 0,
    c4 = 0,
    c5 = 0,
    c6 = 0,
    c7 = 0;
  for (let i = 0; i < nx; i++) {
    const X = XI[i];
    if (X !== last) {
      last = X;
      const A = p[X] + Y,
        AA = p[A] + Z,
        AB = p[A + 1] + Z,
        B = p[X + 1] + Y,
        BA = p[B] + Z,
        BB = p[B + 1] + Z;
      let g;
      g = p[AA] & 15;
      a0 = GX[g];
      c0 = C[g];
      g = p[BA] & 15;
      a1 = GX[g];
      c1 = C[g];
      g = p[AB] & 15;
      a2 = GX[g];
      c2 = C[16 + g];
      g = p[BB] & 15;
      a3 = GX[g];
      c3 = C[16 + g];
      g = p[AA + 1] & 15;
      a4 = GX[g];
      c4 = C[32 + g];
      g = p[BA + 1] & 15;
      a5 = GX[g];
      c5 = C[32 + g];
      g = p[AB + 1] & 15;
      a6 = GX[g];
      c6 = C[48 + g];
      g = p[BB + 1] & 15;
      a7 = GX[g];
      c7 = C[48 + g];
    }
    const x = XF[i],
      x1 = x - 1,
      u = XU[i];
    const g0 = a0 * x + c0,
      g2 = a2 * x + c2,
      g4 = a4 * x + c4,
      g6 = a6 * x + c6;
    const l0 = g0 + (a1 * x1 + c1 - g0) * u,
      l1 = g2 + (a3 * x1 + c3 - g2) * u,
      l2 = g4 + (a5 * x1 + c5 - g4) * u,
      l3 = g6 + (a7 * x1 + c7 - g6) * u;
    const m0 = l0 + (l1 - l0) * v,
      m1 = l2 + (l3 - l2) * v;
    out[k0 + i] += amp * (m0 + (m1 - m0) * w);
  }
}

export function noiseGrid(seed, exact) {
  const rng = makeRng(seed),
    p = new Int32Array(512),
    perm = new Int32Array(256);
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const t = perm[i];
    perm[i] = perm[j];
    perm[j] = t;
  }
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const C = new Float64Array(64);
  const slice = (out, xs, y, zs, amp) => {
    const nx = xs.length,
      nz = zs.length;
    const XI = new Int32Array(nx),
      XF = new Float64Array(nx),
      XU = new Float64Array(nx);
    for (let i = 0; i < nx; i++) {
      const f = Math.floor(xs[i]),
        t = xs[i] - f;
      XI[i] = f & 255;
      XF[i] = t;
      XU[i] = nfade(t);
    }
    const fy = Math.floor(y),
      Y = fy & 255,
      y0 = y - fy,
      y1 = y0 - 1,
      v = nfade(y0);
    for (let j = 0; j < nz; j++) {
      const fz = Math.floor(zs[j]),
        z0 = zs[j] - fz,
        z1 = z0 - 1;
      for (let g = 0; g < 16; g++) {
        const sy = GY[g],
          sz = GZ[g];
        C[g] = sy * y0 + sz * z0;
        C[16 + g] = sy * y1 + sz * z0;
        C[32 + g] = sy * y0 + sz * z1;
        C[48 + g] = sy * y1 + sz * z1;
      }
      noiseRow(out, j * nx, nx, p, Y, fz & 255, v, nfade(z0), C, XI, XF, XU, amp);
    }
  };
  return {
    noise3(xs, y, zs) {
      const nx = xs.length,
        out = new Float64Array(nx * zs.length);
      slice(out, xs, y, zs, 1);
      for (let k = 0; k < out.length; k++)
        if (out[k] === 0) {
          const j = (k / nx) | 0;
          out[k] = exact.noise3(xs[k - j * nx], y, zs[j]);
        }
      return out;
    },
    fbm(xs, y, zs, oct = 5, lac = 2.03, gain = 0.5) {
      const out = new Float64Array(xs.length * zs.length),
        fx = new Float64Array(xs.length),
        fz = new Float64Array(zs.length);
      let a = 0.5,
        f = 1,
        n = 0;
      for (let o = 0; o < oct; o++) {
        for (let i = 0; i < xs.length; i++) fx[i] = xs[i] * f;
        for (let j = 0; j < zs.length; j++) fz[j] = zs[j] * f;
        slice(out, fx, y * f, fz, a);
        n += a;
        a *= gain;
        f *= lac;
      }
      for (let k = 0; k < out.length; k++) out[k] = out[k] / n;
      return out;
    },
  };
}

const nz = makeNoise(2311),
  nzG = noiseGrid(2311, nz);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const smax = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};
const smin = (a, b, k) => -smax(-a, -b, k);
const FLOOR = -15;

function nearTrend(x, z) {
  const along = z - 0.4 * clamp(x, -40, 40) * ss(-8, -24, z);
  return FLOOR + ss(0, 30, z) * 1.5 - ss(-10, -50, along) * 1.8;
}
const floorNoise = makeNoise(911),
  floorG = noiseGrid(911, floorNoise);

function fallOff(x, z) {
  if (x >= -39.4 && x <= 39.4 && z >= -53.8 && z <= 34.6) return 0;
  const d = Math.hypot(Math.max(0, Math.abs(x) - 39.4), Math.max(0, -53.8 - z, z - 34.6));
  return d > 0 ? -10 * ss(0, 30, d) : 0;
}
export function landTrend(x, z) {
  return nearTrend(x, z) + fallOff(x, z);
}
const nearFloor = (x, z) => nearTrend(x, z) + floorNoise.fbm(x * 0.05, 0.5, z * 0.05, 3) * 0.8;
export function landFloor(x, z) {
  return landTrend(x, z) + floorNoise.fbm(x * 0.05, 0.5, z * 0.05, 3) * 0.8;
}

const M = (k, flat = 0.5, face = 1.6, skew = 0.18) => {
  const wide = k.map(([x, z, y, r]) => [x, z, y, Math.max(r, (y - nearTrend(x, z)) * 1.0)]);
  return { k: wide, flat: flat * 0.95, face, skew: skew * 1.2 };
};
const BODIES = [
  M(
    [
      [-9.5, 3.5, -10.2, 5.8],
      [-10.8, -2, -7.8, 6.2],
      [-13.5, -8, -7.2, 5.8],
    ],
    0.5,
    0.4,
    0.2,
  ),
  M([[-6.6, -6.5, -11.4, 2.8]], 0.5, 0.3, 0.1),
  M([[-7, 3.4, -11.4, 3.0]], 0.5, 0.3, 0.1),
  M(
    [
      [-4.3, -0.3, -13.3, 2.4],
      [-5.8, -2, -12.3, 2.6],
    ],
    0.5,
    0.4,
    0.1,
  ),
  M(
    [
      [-9, -16, -10.4, 4.4],
      [-13.5, -20.5, -11.2, 4.4],
    ],
    0.5,
    1.0,
    0.22,
  ),
  M([[-4.8, -11.8, -13.0, 2.2]], 0.5, 1.4),
  M(
    [
      [1.5, -23.5, -11.4, 3.8],
      [6, -25, -12.6, 3.0],
    ],
    0.5,
    1.8,
  ),
  M(
    [
      [2.9, -9.2, -13.4, 2.3],
      [1.6, -9.7, -13.6, 1.8],
    ],
    0.5,
    1.4,
    0.15,
  ),
  M(
    [
      [0.8, -16.5, -13.3, 2.4],
      [4, -18, -13.6, 1.8],
    ],
    0.5,
    1.6,
    0.15,
  ),
  M([[-3, -20.5, -12.6, 2.4]], 0.5, 1.4),
  M([[5.5, -13.5, -13.9, 1.6]], 0.5, 1.8, 0.1),
  M(
    [
      [-20, -26, -10, 5.5],
      [-24, -36, -10.5, 6],
    ],
    0.5,
    0.8,
  ),
  M([[-23, -12, -9.6, 6]], 0.5, 0.3),
  M(
    [
      [-1, -44, -10.4, 6],
      [-10, -47, -10.8, 5],
    ],
    0.5,
    1.5,
  ),
  M([[28, 2, -9.6, 5]], 0.5, 3),
  M(
    [
      [12, 28, -10.4, 5],
      [2, 38, -11, 4],
    ],
    0.5,
    -1.5,
  ),
  M([[-20, 26, -10, 6]], 0.5, -1),
  M(
    [
      [-1.2, -7.4, -13.9, 1.6],
      [-3.6, -8.8, -13.5, 1.8],
    ],
    0.5,
    1,
    0.1,
  ),
  M(
    [
      [5.7, -1.9, -14.1, 1.3],
      [9.6, 0.8, -12.6, 2.4],
    ],
    0.55,
    2.9,
    0.1,
  ),
  M(
    [
      [16, -1.5, -9.0, 5.0],
      [20, 4, -10.6, 4.6],
    ],
    0.5,
    3.0,
    0.2,
  ),
  M(
    [
      [7.2, 2.7, -11.6, 2.8],
      [11.5, 5.5, -11.6, 3.0],
    ],
    0.55,
    3.1,
    0.12,
  ),
  M(
    [
      [13, -12.5, -11.2, 3.4],
      [17.5, -11, -12.2, 3.0],
    ],
    0.55,
    2.6,
  ),
  M(
    [
      [8.5, -17, -12.6, 2.6],
      [12.5, -20, -11.8, 3.2],
    ],
    0.5,
    2.2,
  ),
  M(
    [
      [19, -18, -8.6, 5.4],
      [24, -13, -10, 4.4],
    ],
    0.5,
    2.7,
    0.2,
  ),
  M(
    [
      [25, -4, -8.4, 5],
      [28, -12, -9.5, 4.4],
    ],
    0.5,
    3.1,
  ),
  M(
    [
      [20, 11, -9.0, 4.6],
      [26, 12, -10, 4.4],
    ],
    0.5,
    3.4,
  ),
  M(
    [
      [12.5, 13.5, -9.8, 4.2],
      [15, 19, -11, 4.4],
    ],
    0.5,
    3.8,
  ),
  M(
    [
      [12, -31, -10.0, 4.8],
      [18, -32, -11, 4],
    ],
    0.5,
    1.9,
  ),
  M(
    [
      [-9, -29, -9.8, 5],
      [-3.5, -32, -10.8, 3.8],
    ],
    0.5,
    1.4,
  ),
  M(
    [
      [-11, 16, -10, 5],
      [-5, 22, -11.5, 4.2],
    ],
    0.5,
    -0.6,
    0.22,
  ),
  M(
    [
      [3, 17.5, -11.8, 3.2],
      [7, 23, -11, 4],
    ],
    0.5,
    -1.8,
  ),
  M([[-4.5, 13.5, -13.2, 2.0]], 0.5, -1),
];
const SHOULDER = [
  {
    k: [
      [-7.8, 2.0, -7.8, 5.0],
      [-8.6, -3.5, -7.4, 5.0],
    ],
    flat: 0.5,
    face: 0.3,
    skew: 0.18,
  },
  {
    k: [
      [11.8, -1.5, -8.4, 4.6],
      [11.6, -6.5, -7.4, 5.0],
      [12.5, -11.5, -9.0, 4.4],
    ],
    flat: 0.5,
    face: 3.0,
    skew: 0.18,
  },
  {
    k: [
      [10.5, 11.5, -10.2, 4.5],
      [13, 8, -9.5, 4.5],
    ],
    flat: 0.5,
    face: -2.4,
    skew: 0.18,
  },
];

export const LAND_BOMMIES = [
  { id: 'station', x: -11, z: -3, rx: 6.5, rz: 8.5, top: -7.6, seed: 1 },
  { id: 'east-spur', x: 15, z: -3, rx: 4.6, rz: 4.6, top: -8.2, seed: 2 },
  { id: 'anemone-rock', x: 4.2, z: 7.5, rx: 2.6, rz: 2.2, top: -11.6, seed: 3 },
  { id: 'north', x: -8.5, z: -16.5, rx: 5, rz: 4.5, top: -10.2, seed: 4 },
  { id: 'south-west', x: -11, z: 16, rx: 5, rz: 4.5, top: -10, seed: 5 },
  { id: 'far-east', x: 19, z: -18, rx: 5, rz: 5, top: -8.8, seed: 6 },
  { id: 'east-shelf', x: 9.5, z: 3.5, rx: 4, rz: 3.5, top: -11, seed: 7 },
  { id: 'east-back', x: 12.5, z: 13.5, rx: 4.2, rz: 4.2, top: -10.4, seed: 8 },
  { id: 'mid-north', x: 2.5, z: -24, rx: 4, rz: 3.5, top: -11.6, seed: 9 },
];

const SEATS = [
  [-5.6, 3.2, -11.56],
  [-6.4, -6.5, -11.37],
  [3.6, 7.9, -11.54],
  [5.0, 6.8, -11.78],
  [4.4, 8.6, -11.97],
];

const OPEN = [
  [-1.8, -2.3, 1.3],
  [3.0, -4.5, 1.6],
];

function rng(a) {
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const R = rng(5521);
const ALL = BODIES.slice();
const taken = BODIES.flatMap((b) => b.k);

const SWELL = -0.45;

const LANES = [
  [
    [7, -13, 0.8],
    [10, -22, 1.8],
    [5, -30, 0.8],
    [6, -37, 2.2],
    [14, -44, 1.2],
    [10, -54, 2.5],
    [4, -70, 3],
  ],
  [
    [-1, 12, 1.2],
    [-2.5, 20, 0.8],
    [-1, 28, 2.0],
    [-9, 38, 1.2],
    [-4, 60, 3],
  ],
  [
    [16, -9, 1.4],
    [24, -8.5, 1.8],
    [32, -16, 1.4],
    [46, -14, 3.5],
    [64, -22, 3],
  ],
  [
    [-16, 9, 1.4],
    [-25, 13, 1.8],
    [-32, 6, 1.5],
    [-46, 12, 3],
    [-66, 4, 3],
  ],
  [
    [14, 8, 1.2],
    [22, 22, 1.8],
    [36, 30, 1.8],
    [50, 50, 3],
  ],
];

const SEG = (() => {
  const o = [];
  for (const L of LANES)
    for (let i = 0; i + 1 < L.length; i++) {
      const A = L[i],
        B = L[i + 1],
        ex = B[0] - A[0],
        ez = B[1] - A[1],
        wm = Math.max(A[2], B[2]);
      o.push(
        A[0],
        A[1],
        ex,
        ez,
        ex * ex + ez * ez,
        A[2],
        B[2],
        i === 0 ? 1 : 0,
        Math.min(A[0], B[0]) - wm,
        Math.max(A[0], B[0]) + wm,
        Math.min(A[1], B[1]) - wm,
        Math.max(A[1], B[1]) + wm,
      );
    }
  return Float64Array.from(o);
})();

function laneGap(x, z, cap = 6) {
  let best = cap;
  for (let s = 0; s < SEG.length; s += 12) {
    if (x < SEG[s + 8] - best || x > SEG[s + 9] + best || z < SEG[s + 10] - best || z > SEG[s + 11] + best) continue;
    const ax = SEG[s],
      az = SEG[s + 1],
      ex = SEG[s + 2],
      ez = SEG[s + 3];
    const t = clamp(((x - ax) * ex + (z - az) * ez) / SEG[s + 4], 0, 1);
    const dx = x - ax - ex * t,
      dz = z - az - ez * t,
      w = mix(SEG[s + 5], SEG[s + 6], t),
      lim = best + w + 1e-6;
    if (dx * dx + dz * dz > lim * lim) continue;
    const d = Math.hypot(dx, dz) - w + (SEG[s + 7] ? 3 * (1 - ss(0, 0.4, t)) : 0);
    if (d < best) best = d;
  }
  return best;
}
for (let t = 0; t < 2500; t++) {
  const x = -62 + R() * 128,
    z = -76 + R() * 132;
  const dc = Math.hypot((x - 1) * 1.0, (z - 1) * 0.85);
  if (dc < 15) continue;
  const r = 2.2 + 6.5 * Math.pow(R(), 2.0) * (0.8 + ss(14, 40, dc) * 0.6);
  let hit = false;
  for (let q = 0; q < taken.length; q++) {
    const Q = taken[q],
      dx = Q[0] - x,
      dz = Q[1] - z,
      lim = (Q[3] + r) * 0.85;
    if (dx * dx + dz * dz > lim * lim * 1.000001 + 1e-9) continue;
    if (Math.hypot(dx, dz) < lim) {
      hit = true;
      break;
    }
  }
  if (hit) continue;
  const lane = Math.max(0, 1 - laneGap(x, z) / 6);
  const f = nearFloor(x, z);
  const want = -12.2 + ss(14, 45, dc) * 4.2 - lane * 1.5 - R() * 2.0 + r * 0.25;
  const top = Math.min(want, f + r * 0.8);
  if (top - f < 1.4) continue;
  const a = SWELL + (R() - 0.5) * 1.1,
    l = r * (0.6 + R() * 1.2);
  const k = [
    [x, z, top, r],
    [x + Math.cos(a) * l, z + Math.sin(a) * l, top - (top - f) * (0.15 + R() * 0.35), r * (0.55 + R() * 0.35)],
  ];
  taken.push(...k);
  ALL.push(M(k, 0.3 + R() * 0.35, a + (R() < 0.5 ? 1.57 : -1.57), 0.2));
}

for (const b of ALL.slice())
  for (const [x, z, top, r] of b.k) {
    if (r < 2.5 || R() < 0.3) continue;
    const a = b.face + (R() - 0.5) * 3.6,
      sr = clamp(r * (0.25 + 0.3 * R() ** 2), 1.1, 2.8);
    const sx = x + Math.cos(a) * r * 0.95,
      sz = z + Math.sin(a) * r * 0.95,
      f = nearFloor(sx, sz);
    const rise = Math.min((top - f) * (0.35 + 0.25 * R()), sr);
    if (rise < 0.9 || Math.hypot((sx - 0.5) * 1.4, (sz - 2) * 0.5) < 6) continue;
    ALL.push(M([[sx, sz, f + rise, sr]], 0.45, a, 0.15));
  }

const X0 = -72,
  Z0 = -84,
  STEP = 0.5,
  NX = 289,
  NZ = 305;
let G = null,
  world = null;

function stampRow(H, F, W, S, ns, c0, c1, fx, fz, skew, flat) {
  for (let c = c0; c <= c1; c++) {
    const x = W[c * 2],
      z = W[c * 2 + 1];
    let best = -99;
    for (let o = 0; o < ns; o += 10) {
      const ax = S[o],
        az = S[o + 1],
        ex = S[o + 2],
        ez = S[o + 3],
        l2 = S[o + 4];
      const t = l2 ? clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1) : 0;
      const dx = x - ax - ex * t,
        dz = z - az - ez * t,
        d2 = dx * dx + dz * dz;
      if (d2 > S[o + 9]) continue;
      const d = Math.sqrt(d2),
        r = mix(S[o + 5], S[o + 6], t);
      const along = dx * fx + dz * fz,
        side = along / (d || 1);
      const rr = r * (1 - skew * side);
      const u = d / rr;
      if (u > 1.25) continue;
      const rise = mix(S[o + 7], S[o + 8], t) - F[c];
      const fl = clamp(flat + 0.12 * side, 0.2, 0.58);
      const q = clamp((u - fl) / (1 - fl), 0, 1);
      const crown = 1 - 0.12 * Math.min(1, (u / fl) ** 2) + 0.08 * (along / r);
      const prof = crown * (1 - 0.45 * q * q * (3 - 2 * q) - 0.55 * q * q);
      const toe = (1.2 - 0.5 * side) * clamp((1.25 - u) / 0.5, 0, 1) * clamp(rise / 4, 0.4, 1);
      const h = Math.max(rise * prof, toe);
      if (h > best) best = h;
    }
    if (best > -0.5) H[c] = smax(H[c], F[c] + best, 1.0);
  }
}
function stamp(H, F, W) {
  let S = new Float64Array(80);
  for (const b of ALL.concat(SHOULDER)) {
    const k = b.k,
      fx = Math.cos(b.face),
      fz = Math.sin(b.face);
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (const p of k) {
      const e = p[3] * 1.6 + 4;
      x0 = Math.min(x0, p[0] - e);
      x1 = Math.max(x1, p[0] + e);
      z0 = Math.min(z0, p[1] - e);
      z1 = Math.max(z1, p[1] + e);
    }
    const segs = k.length > 1 ? k.length - 1 : 1;
    if (segs * 10 > S.length) S = new Float64Array(segs * 10);
    for (let s = 0; s < segs; s++) {
      const A = k[s],
        B = k[s + 1] || A,
        ex = B[0] - A[0],
        ez = B[1] - A[1],
        o = s * 10;
      const far = Math.max(A[3], B[3]) * (1 + Math.abs(b.skew) * 1.001) * 1.25 * 1.001 + 1e-6;
      S[o] = A[0];
      S[o + 1] = A[1];
      S[o + 2] = ex;
      S[o + 3] = ez;
      S[o + 4] = ex * ex + ez * ez;
      S[o + 5] = A[3];
      S[o + 6] = B[3];
      S[o + 7] = A[2];
      S[o + 8] = B[2];
      S[o + 9] = far * far;
    }
    const j1 = clamp(Math.ceil((z1 - Z0) / STEP), 0, NZ - 1),
      i0 = clamp(Math.floor((x0 - X0) / STEP), 0, NX - 1),
      i1 = clamp(Math.ceil((x1 - X0) / STEP), 0, NX - 1);
    for (let j = clamp(Math.floor((z0 - Z0) / STEP), 0, NZ - 1); j <= j1; j++)
      stampRow(H, F, W, S, segs * 10, j * NX + i0, j * NX + i1, fx, fz, b.skew, b.flat);
  }
}

function ringLimit(x, z, RX, RY, RZ, near, nn) {
  let wob = 0,
    k = 0,
    blend = 0,
    ready = false,
    lim = 99;
  for (let n = 0; n < nn; n++) {
    const q = near[n],
      dx = x - RX[q],
      dz = z - RZ[q],
      d2 = dx * dx + dz * dz;
    if (d2 > 256.001) continue;
    const lo = RY[q] - 3.7;
    if (lo >= lim) continue;
    if (!ready) {
      ready = true;
      wob = 1.6 * nz.noise3(x * 0.15, 51, z * 0.15);
      k = mix(1.4, 0.75, Math.max(ss(-6, 0, x), ss(-9, -15, z)));
      blend = Math.max(
        ss(11, 7, Math.hypot(x - 12, z + 6)),
        Math.max(ss(8, 4, Math.hypot(x + 9, z + 1)), 0.6 * ss(9, 5, Math.hypot(x - 12, z - 9))),
      );
    }
    if (lim < 99) {
      const far = (lim - lo) / k + 5.5 - wob + 1e-6;
      if (d2 > far * far) continue;
    }
    const d = Math.hypot(dx, dz);
    if (d > 16) continue;
    const old = lo + Math.max(0, d + wob - 5.5) * k,
      near2 = RY[q] - 3.2 + Math.max(0, d + wob * 0.6 - 2.2) * 2.4;
    lim = Math.min(lim, mix(old, Math.max(old, near2), blend));
  }
  return lim;
}

function guard(H, F) {
  if (!world) return;
  const { cameraAt, mantaAt, duration, path } = world;
  const L = new Float32Array(NX * NZ).fill(99);
  let tt = 0;
  const cone = (c, m, half, drop, reach) => {
    const dx = m[0] - c[0],
      dz = m[2] - c[2],
      D = Math.hypot(dx, dz),
      ux = dx / D,
      uz = dz / D,
      s = (m[1] - drop - c[1]) / D;
    const cx = c[0],
      cz = c[2],
      mid = tt > 7.5 && tt < 29.5;
    for (let a = 0.5; a < D + reach; a += 0.5) {
      const kk = a / D,
        w = half * Math.min(kk, 1.3) + 0.3,
        y = c[1] + s * a - 0.3;
      const base = Math.max(y, c[1] - 0.6) + (mid ? Math.max(0, a - D - 8) * 0.5 : Math.max(0, a - D - 18) * 0.3);
      const px = cx + ux * a,
        pz = cz + uz * a;
      for (let o = -w - 5; o <= w + 5; o += 0.4) {
        const i = Math.round((px - uz * o - X0) / STEP),
          j = Math.round((pz + ux * o - Z0) / STEP);
        if (i < 0 || j < 0 || i >= NX || j >= NZ) continue;
        const e = Math.abs(o) - w,
          lim = base + (e > 0 ? e : 0) * 1.6;
        if (lim < L[j * NX + i]) L[j * NX + i] = lim;
      }
    }
  };
  for (let t = 0.1; t < duration; t += 0.6) {
    const c = cameraAt(t).position;
    tt = t;
    cone(c, mantaAt(t / duration).position, 1.9, 0.9, 24);
    const f = mantaAt(((t - 2.4 + duration) % duration) / duration).position;
    cone(c, [f[0], f[1] - 0.7, f[2]], 1.4, 0.6, 24);
  }
  for (let n = 0; n < 80; n++) {
    const m = path.at(n / 80),
      cm = cameraAt((n / 80) * duration).position;
    for (const [p, r0, y, sl] of [
      [m, 2.0, m[1] - 2.0, 2.2],
      [cm, 2.2, cm[1] - 1.8, 1.8],
    ]) {
      const ci = Math.round((p[0] - X0) / STEP),
        cj = Math.round((p[2] - Z0) / STEP),
        e = Math.ceil((r0 + 6) / STEP);
      for (let j = cj - e; j <= cj + e; j++)
        for (let i = ci - e; i <= ci + e; i++) {
          const c = j * NX + i,
            cur = L[c];
          if (!(y < cur)) continue;
          const dx = X0 + i * STEP - p[0],
            dz = Z0 + j * STEP - p[2],
            far = r0 + (cur - y) / sl + 1e-6;
          if (dx * dx + dz * dz > far * far) continue;
          const d = Math.hypot(dx, dz),
            lim = y + Math.max(0, d - r0) * sl;
          if (lim < cur) L[c] = lim;
        }
    }
  }
  const ring = Array.from({ length: 60 }, (_, n) => path.at(n / 60));
  const RX = Float64Array.from(ring, (m) => m[0]),
    RY = Float64Array.from(ring, (m) => m[1]),
    RZ = Float64Array.from(ring, (m) => m[2]);
  const near = new Int32Array(60);
  for (let j = 0; j < NZ; j++) {
    const z = Z0 + j * STEP;
    if (z < -28 || z > 22) continue;
    let nn = 0;
    for (let q = 0; q < 60; q++) if (Math.abs(z - RZ[q]) < 16.001) near[nn++] = q;
    if (nn)
      for (let i = 0; i < NX; i++) {
        const x = X0 + i * STEP;
        if (x < -20 || x > 23) continue;
        const lim = ringLimit(x, z, RX, RY, RZ, near, nn);
        if (lim < L[j * NX + i]) L[j * NX + i] = lim;
      }
  }
  for (let c = 0; c < H.length; c++)
    if (L[c] < 50)
      H[c] = Math.max(F[c], smin(H[c], L[c] + 0.5 * nz.noise3((c % NX) * 0.12, 3, ((c / NX) | 0) * 0.12), 2.0));
}

function seedRow(H, F, W, j, fN, w1, w2, w3, w4) {
  const z = Z0 + j * STEP;
  for (let i = 0; i < NX; i++) {
    const x = X0 + i * STEP,
      c = j * NX + i;
    F[c] = nearTrend(x, z) + fN[c] * 0.8;
    H[c] = F[c] - 1;
    W[c * 2] = x + 3.4 * w1[c] + 0.35 * w2[c];
    W[c * 2 + 1] = z + 3.4 * w3[c] + 0.35 * w4[c];
  }
}

function carveRow(H, F, W, j, n77, n44, n22, n5, n21) {
  const z = Z0 + j * STEP;
  for (let i = 0; i < NX; i++) {
    const x = X0 + i * STEP,
      c = j * NX + i,
      r = H[c] - F[c];
    if (r > -0.5) {
      const g0 = laneGap(W[c * 2] + 0.6 * n77[c], W[c * 2 + 1]);
      if (g0 < 6) H[c] = F[c] + Math.min(r, Math.max(-0.5, (g0 - 0.3) * 0.9));
      const amp = ss(0.3, 3, r);
      H[c] += amp * (1.8 * n44[c] + 0.15 * n22[c]);
      if (amp === 0) continue;
      const g = 1 - Math.abs(nz.noise3(x * 0.11 + 0.8 * n5[c], 13.7, z * 0.11));
      H[c] -= amp * 1.2 * ss(0.88, 0.99, g) * ss(-0.1, 0.3, n21[c]);
    }
  }
}

function build() {
  const N = NX * NZ,
    H = new Float32Array(N),
    F = new Float32Array(N),
    W = new Float32Array(N * 2);
  const XS = new Float64Array(NX),
    ZS = new Float64Array(NZ);
  for (let i = 0; i < NX; i++) XS[i] = X0 + i * STEP;
  for (let j = 0; j < NZ; j++) ZS[j] = Z0 + j * STEP;
  const sc = (A, s) => A.map((v) => v * s);
  const fN = floorG.fbm(sc(XS, 0.05), 0.5, sc(ZS, 0.05), 3);
  const x12 = sc(XS, 0.12),
    z12 = sc(ZS, 0.12),
    x4 = sc(XS, 0.4),
    z4 = sc(ZS, 0.4);
  const w1 = nzG.fbm(x12, 1.3, z12, 3),
    w2 = nzG.noise3(x4, 31, z4),
    w3 = nzG.fbm(x12, 8.1, z12, 3),
    w4 = nzG.noise3(x4, 37, z4);
  for (let j = 0; j < NZ; j++) seedRow(H, F, W, j, fN, w1, w2, w3, w4);
  stamp(H, F, W);
  const x5 = sc(XS, 0.5),
    z5 = sc(ZS, 0.5);
  const n77 = nzG.noise3(x5, 77, z5),
    n44 = nzG.fbm(sc(XS, 0.1), 4.4, sc(ZS, 0.1), 3),
    n22 = nzG.noise3(x5, 2.2, z5);
  const n5 = nzG.noise3(sc(XS, 0.3), 5, sc(ZS, 0.3)),
    n21 = nzG.noise3(sc(XS, 0.06), 21, sc(ZS, 0.06));
  for (let j = 0; j < NZ; j++) carveRow(H, F, W, j, n77, n44, n22, n5, n21);
  guard(H, F);
  const covers = (world?.events || []).filter((e) => e.kind === 'cover');
  for (let c = 0; c < N; c++) H[c] = Math.max(H[c], F[c]);
  for (let j = (-16 - Z0) / STEP; j <= (16 - Z0) / STEP; j++)
    for (let i = (-12 - X0) / STEP; i <= (12 - X0) / STEP; i++) {
      const x = X0 + i * STEP,
        z = Z0 + j * STEP,
        c = j * NX + i;
      const wx = W[c * 2] - x;
      for (const e of covers) {
        const ex = x - e.position[0],
          ez = z - e.position[2],
          far = 3.5 - wx * 0.15 + 1e-6;
        if (far > 0 && ex * ex + ez * ez > far * far) continue;
        const d = Math.hypot(ex, ez) + wx * 0.15;
        if (d > 3.5) continue;
        H[c] = Math.max(H[c], e.position[1] - Math.max(0, d - 0.7) * 0.9);
      }
      for (const [ox, oz, r] of OPEN)
        H[c] = mix(F[c], H[c], ss(r - 0.2, r + 0.6, Math.hypot(x - ox, z - oz) + wx * 0.3));
      const ex0 = (x - 4.2) / 2.6,
        ez0 = (z - 7.5) / 2.2;
      if (ex0 * ex0 + ez0 * ez0 < 4) {
        const e = Math.hypot(ex0, ez0) * (1 + 0.18 * nz.noise3(x * 0.25, 11.1, z * 0.25));
        if (e < 1) H[c] = Math.max(H[c], mix(F[c], -11.6, Math.pow(1 - e * e, 0.55)));
      }
      for (const [sx, sz, sy] of SEATS) {
        if (Math.abs(x - sx) > 4.001 || Math.abs(z - sz) > 4.001) continue;
        const d = Math.hypot(x - sx, z - sz);
        if (d > 4) continue;
        H[c] = Math.max(H[c], sy - Math.max(0, d - 0.8 + wx * 0.2) * 1.5);
        H[c] = mix(sy, H[c], ss(0.8, 2.2, d));
      }
      if (Math.hypot(x - 4.3, z - 7.8) < 1.6) {
        let sw = 0,
          sh = 0;
        for (let q = 2; q < 5; q++) {
          const d2 = (x - SEATS[q][0]) ** 2 + (z - SEATS[q][1]) ** 2 + 0.05,
            w = 1 / (d2 * d2);
          sw += w;
          sh += w * SEATS[q][2];
        }
        H[c] = mix(sh / sw, H[c], ss(1.0, 1.6, Math.hypot(x - 4.3, z - 7.8)));
      }
    }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) H[j * NX + i] += fallOff(X0 + i * STEP, Z0 + j * STEP);
  G = H;
}

export function bindLand(getWorld) {
  binder = getWorld;
}
let binder = null;

export function landHeight(x, z) {
  if (!G) {
    if (binder) world = binder();
    build();
  }
  const fx = (x - X0) / STEP,
    fz = (z - Z0) / STEP;
  if (fx < 0 || fz < 0 || fx >= NX - 1.001 || fz >= NZ - 1.001) return hind(x, z);
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    c = j * NX + i;
  const a = G[c] + (G[c + 1] - G[c]) * u,
    b = G[c + NX] + (G[c + NX + 1] - G[c + NX]) * u;
  const h = a + (b - a) * v,
    edge = Math.min(fx, fz, NX - 1 - fx, NZ - 1 - fz) * STEP;
  return edge > 8 ? h : mix(hind(x, z), h, ss(0, 8, edge));
}
const hind = (x, z) => landFloor(x, z) + 5 * ss(0.0, 0.25, nz.fbm(x * 0.04, 9.9, z * 0.04, 3));
