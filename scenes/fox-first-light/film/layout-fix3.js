const RAD = Math.PI / 180;
export const meta = {
  name: 'Glaciated valley above the Katun',
  place:
    'Altai, Katun range: a snow glade on the shoulder of a deep glaciated trough, mid January, about 80 minutes after sunrise',
  summary:
    'The fox hunts at the edge of a birch wood on a bench above a deep glaciated valley. The close shots look along the bench through leaning trunks and fallen wood; the wide shots look down the valley, where wooded spurs reach in from both walls on long diagonals. One horn stands off-centre at the head of the valley, and a saddle beside it opens onto fainter peaks.',
  flora: 'altai',
  geology: 'schist',
  leapTop: 0,
  relief: 0.3,
  reliefWarp: 0.2,
  meadowShade: 1.5,
  cameraEdit: {
    stalk: { w: 3.6, eye: 0.7, floor: 0.18, fStop: 4 },
    hunt: { w: 2.6, wMin: 2.6, wMax: 3.0, wLeap: 2.75, eye: 0.7, floor: 0.17, fStop: 4.5 },
  },
  direct: {
    stalk: {
      pivot: [-2.2, -0.05],
      bearing: 9,
      dist: 13,
      eye: 0.7,
      w: 3.6,
      feet: 0.18,
      follow: 0.8,
      fStop: 4,
      truck: 0.4,
    },
    hunt: {
      pivot: [-0.9, 0.1],
      bearing: 12,
      dist: 13,
      eye: 0.7,
      w: 2.6,
      feet: 0.17,
      pan: 0.7,
      lead: 0.4,
      settle: 0.55,
      fStop: 4.5,
      truck: 0.3,
    },
  },
  land: { roll: 3, woodFill: 0.2, pkTrees: 0, rockVeil: 0.25, rockBias: 0.12, pkRelief: 1.5 },
  tune: { 'flcam.bgSharp': 0.25 },
};
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return v.map((c) => +(c / l).toFixed(4));
};

const SUN_AZ = (58 * Math.PI) / 180,
  SUN_EL = (6 * Math.PI) / 180;
const SUN_X = Math.sin(SUN_AZ),
  SUN_Z = -Math.cos(SUN_AZ);
export const sun = { dir: norm([SUN_X, Math.tan(SUN_EL), SUN_Z]), color: [5.6, 3.6, 1.6], sky: [0.32, 0.46, 0.8] };

export const air = {
  density: 0.0004,
  falloff: 0.003,
  base: -80,
  color: [0.48, 0.58, 0.82],
  pvDensity: 0.0004,
  pvFalloff: 0.0025,
  pvBase: -100,
  mist: { density: 0.001, falloff: 0.012, base: -120 },
  veil: { density: 0.0018, base: 0, falloff: 1 / 20 },
};

export const light = {
  k: {
    air: 1.1,
    airH: 1.4,
    veil: 0.5,
    veilH: 1.2,
    closeAir: 1.35,
    ridgeAir: 0.9,
    ridgeLift: 0.05,
    standFarAmb: 1.15,
    standFar: 1.9,
    nearCrown: 1.0,
    farSun: 0.25,
    alpAir: 0.5,
    alpLayers: 0.8,
    alpMist: 0.6,
    alpLow: -0.1,
    alpRock: 0.7,
    alpDeep: 0.35,
    scale: 0.3,
    backdrop: 0,
    calm: 0.1,
    calmSurf: 0.1,
    ratio: 2.0,
    standAmb: 1.0,
    gold: 1.2,
    airWarm: 0.6,
    sunAir: 0.6,
    stepShade: 0.5,
    stepDeep: 0.1,
    stepCrown: 1.05,
  },
};

const P = new Float32Array(512);
{
  let s = 0x9e3779b9;
  for (let i = 0; i < 256; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    P[i] = P[i + 256] = (s / 4294967296) * 2 - 1;
  }
}
const Q = new Uint8Array(512);
{
  let s = 1234567;
  for (let i = 0; i < 256; i++) Q[i] = i;
  for (let i = 255; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const t = Q[i];
    Q[i] = Q[j];
    Q[j] = t;
  }
  for (let i = 0; i < 256; i++) Q[i + 256] = Q[i];
}
function vn(x, z) {
  const fx = Math.floor(x),
    fz = Math.floor(z);
  let u = x - fx,
    v = z - fz;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const i = fx & 255,
    j = fz & 255;
  const a = Q[i],
    b = Q[i + 1];
  const n00 = P[a + j],
    n10 = P[b + j],
    n01 = P[a + j + 1],
    n11 = P[b + j + 1];
  const n0 = n00 + (n10 - n00) * u,
    n1 = n01 + (n11 - n01) * u;
  return n0 + (n1 - n0) * v;
}
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function fbm(x, z, o) {
  let s = 0,
    a = 0.5;
  for (let i = 0; i < o; i++) {
    s += a * vn(x, z);
    const t = x * 1.6 - z * 1.2;
    z = x * 1.2 + z * 1.6 + 7.3;
    x = t + 1.7;
    a *= 0.5;
  }
  return s;
}
function ridged(x, z, o) {
  let s = 0,
    a = 0.5,
    w = 1;
  for (let i = 0; i < o; i++) {
    let n = 1 - Math.abs(vn(x, z));
    n *= n;
    s += a * n * w;
    w = sat(n * 1.5);
    const t = x * 1.6 - z * 1.2;
    z = x * 1.2 + z * 1.6 + 7.3;
    x = t + 1.7;
    a *= 0.5;
  }
  return s;
}
const smax = (a, b, k) => {
  const m = sat(0.5 + (0.5 * (b - a)) / k);
  return a + (b - a) * m + k * m * (1 - m) * 0.5;
};

const VB = -20,
  VA = VB * RAD,
  VAX = Math.sin(VA),
  VAZ = -Math.cos(VA),
  VOX = -1;
const vA = (x, z) => (x - VOX) * VAX + z * VAZ,
  vO = (x, z) => -(x - VOX) * VAZ + z * VAX;
const vW = (a, o) => [VOX + VAX * a - VAZ * o, VAZ * a + VAX * o];

const MD = 4100,
  MO = -0.2 * MD;
const massif = (([x, z]) => ({ x: Math.round(x), z: Math.round(z), h: 1470, r: 1500 }))(vW(MD, MO));

const MA = Math.atan2(massif.x, -massif.z),
  MC = Math.cos(MA),
  MS = Math.sin(MA);

const peak = (u, v, h, b, s, lw, rw, k = 1.3, fw = 1500, kr = 1.05) => [
  u,
  v,
  h,
  [
    [b, s, 0],
    [b + 26, s * 1.12, 160],
    [b - 18, s * 1.18, 300],
    [b - 145, k, 0],
    [b - 112, k * 0.95, lw],
    [8, 1.05, fw],
    [b + 85, kr, rw],
    [b + 145, 1.05, 40],
  ],
];

const sp = (a, v, e, ...r) => {
  const d = MD - v;
  return peak(Math.round(a * d), v, Math.round(e * Math.hypot(d, a * d) - 60), ...r);
};
const PEAKS = [
  peak(0, 0, 1420, 44, 0.92, 150, 60, 1.9),
  [
    0,
    0,
    1470,
    [
      [50, 1.35, 0],
      [76, 1.5, 60],
      [-95, 2.2, 0],
      [-62, 2.1, 60],
      [135, 1.6, 0],
      [195, 1.6, 0],
    ],
  ],
  sp(0.06, -210, 0.315, 46, 0.88, 200, 120, 1.6),
  sp(0.12, -440, 0.29, 44, 0.86, 220, 140, 1.6),
  sp(0.185, -698, 0.255, 48, 1.05, 200, 100, 1.5, 1500, 1.3),
  sp(0.24, -900, 0.215, 46, 1.2, 150, 60, 1.5, 1500, 1.5),
  sp(-0.045, 120, 0.29, 44, 1.13, 120, 40, 1.8),
  sp(-0.3, 1700, 0.25, 44, 1.05, 150, 60, 1.7, 1500, 1.3),
  sp(-0.37, 1950, 0.225, 42, 1.0, 250, 120, 1.5),
  sp(-0.46, 2300, 0.2, 44, 1.0, 250, 120, 1.5),
  sp(-0.24, 1300, 0.17, 46, 1.15, 100, 40, 1.6),
  sp(-0.15, -1800, 0.225, 46, 1.2, 120, 60, 1.8, 1500, 1.4),
  sp(0.6, -1600, 0.24, 44, 0.95, 300, 200, 1.7),
  sp(0.68, -1400, 0.22, 46, 1.0, 300, 200, 1.5),
  sp(0.54, -1900, 0.2, 46, 1.25, 100, 50, 1.9),
  sp(0.36, -3000, 0.175, 46, 1.25, 100, 50, 1.9, 1500, 1.5),
  sp(0.43, -3300, 0.195, 44, 1.15, 200, 100, 1.8, 1500, 1.4),
  sp(0.48, -2800, 0.16, 48, 1.3, 100, 50, 1.9, 1500, 1.5),
  sp(0.85, -2500, 0.2, 44, 1.0, 400, 250, 1.4),
  sp(-0.62, -1500, 0.21, 44, 1.0, 400, 250, 1.4),
  sp(0.035, -112, 0.33, 48, 1.38, 40, 20, 2.0, 1500, 1.5),
  sp(0.09, -325, 0.31, 48, 1.38, 40, 20, 2.0, 1500, 1.5),
  sp(0.155, -572, 0.285, 48, 1.38, 50, 20, 2.0, 1500, 1.5),
  sp(0.215, -812, 0.258, 48, 1.38, 50, 20, 2.0, 1500, 1.5),
  sp(0.1, 300, 0.225, 48, 1.13, 110, 30, 1.45),
  sp(0.03, 805, 0.215, 50, 1.23, 70, 20, 1.6),
  sp(-0.07, 1150, 0.18, 46, 1.1, 140, 30, 1.4),
  sp(0.2, 0, 0.19, 48, 1.13, 120, 30, 1.45),
  sp(0.12, 1000, 0.198, 25, 0.85, 260, 120, 1.1, 1500, 0.95),
  sp(0.22, 800, 0.165, 70, 0.85, 280, 140, 1.1, 1500, 0.95),
  sp(0.08, 1600, 0.13, 40, 0.8, 300, 150, 1.0, 1500, 0.9),
];

const crestV = (u) => (-0.6 * u) / (1 + Math.abs(u) / 4000) - 300;
const crestH = (u) => 250 + 300 * Math.exp(-(((u - 200) / 900) ** 2));
const BODIES = PEAKS.map(([u, v, h, F], i) => [
  u,
  v,
  h,
  F.map(([b, s, o]) => [Math.sin((b * Math.PI) / 180) * s, Math.cos((b * Math.PI) / 180) * s, o * s]),
  i * 7.31 + 1.7,
  (F[0][0] * Math.PI) / 180,
  (h + 500) / 0.75,
]);
let GUL = 0,
  RIB = 0,
  BAND = 0;
let _rib = 0,
  _cr = 0;

function chute(q, sd, r, r0, len0, keep) {
  const i = Math.floor(q),
    f = q - i;
  const k = (Q[(i + 1024) & 255] + ((sd * 10) & 255)) & 255,
    h1 = P[k],
    h2 = P[(k + 77) & 255],
    h3 = P[(k + 151) & 255];
  _cr = 0;
  if (h2 < keep) return 0;
  const c = 0.5 + 0.22 * h1,
    wl = 0.14 + 0.07 * h2,
    wr = 0.2 + 0.06 * h3;
  const t = f < c ? 1 - (c - f) / wl : 1 - (f - c) / wr;
  const a = r0 * (1 + 0.6 * h3),
    len = len0 * (1 + 0.45 * h1);
  const dep = (0.6 + 0.4 * sat(h2 + 0.3)) * ss(a, a + len * 0.3, r) * (1 - ss(a + len * 0.65, a + len, r));
  _cr = ss(0.4, -0.5, t) * ss(-1.6, -0.6, t) * dep;
  return t > 0 ? t * t * (3 - 2 * t) * dep : 0;
}

function flute(B, px, pz) {
  const r = Math.sqrt(px * px + pz * pz);
  if (r < 80) {
    _rib = 0;
    return 0;
  }
  const sd = B[4],
    L = B[2] * 0.85;
  let an = Math.atan2(px, pz) - B[5];
  an -= 6.2832 * Math.floor(an / 6.2832 + 0.5);
  const a = an + 0.2 * vn(r * 0.0028 + sd, an * 2 + sd) + 0.06 * vn(r * 0.009, an * 3 + sd);
  const grow = ss(80, 300, r) * (1 - ss(L * 1.1, L * 1.5, r));
  const q1 = a * 1.8 + 0.5 + 0.35 * vn(a * 1.1 + sd * 3, sd);
  const k1 = chute(q1, sd, r, 150, L * 0.95, -0.55),
    r1 = _cr;
  const f1 = q1 - Math.floor(q1) - 0.5;
  const q2 = (a * r) / 110 + 2.5 * f1 * ss(200, 800, r) * 0.4 + (r / 110) * 0.5 * Math.sign(f1) * 0.6;
  const seg = Math.floor((r + 200 * vn(q2 * 0.7, sd)) / 320);
  const k2 = chute(q2, sd + 9 + seg * 3.3, r - seg * 320 + 150, 60, 300, -0.3) * (1 - ss(L * 0.45, L * 0.7, r)),
    r2 = _cr * (1 - ss(L * 0.45, L * 0.7, r));
  _rib = sat(r1 * 0.9 + r2 * 0.5) * grow;
  return (k1 * 120 + k2 * 35) * grow;
}

const CIRQUES = [
  [100, 650, 380, 160],
  [650, 150, 350, 130],
  [-500, 900, 350, 120],
  [1250, -150, 350, 120],
  [1900, -400, 380, 120],
];

const COULOIRS = [
  [20, 120, 60, 520, 20, 1250, 90, 110],
  [170, 60, 300, 420, 330, 1150, 110, 120],
  [-170, 330, -150, 700, -230, 1350, 80, 100],
  [930, -380, 1000, 0, 960, 700, 100, 110],
  [500, 560, 630, 1000, 600, 1700, 150, 95],
  [680, 500, 740, 850, 950, 1500, 130, 85],
  [400, 620, 290, 950, 330, 1600, 120, 80],
].flatMap(([a, b, c, d, e, f, w, k]) => [
  [a, b, c - a, d - b, 1 / ((c - a) ** 2 + (d - b) ** 2), w * 0.7, k, 0],
  [c, d, e - c, f - d, 1 / ((e - c) ** 2 + (f - d) ** 2), w, k, 1],
]);
function couloir(u, v) {
  let m = 0;
  for (let i = 0; i < COULOIRS.length; i++) {
    const C = COULOIRS[i],
      dx = u - C[0],
      dz = v - C[1];
    if (dx > 900 || dx < -900 || dz > 1200 || dz < -300) continue;
    const t = sat((dx * C[2] + dz * C[3]) * C[4]),
      T = (t + C[7]) * 0.5;
    const w = C[5] * (0.6 + 0.9 * T),
      ex = dx - C[2] * t,
      ez = dz - C[3] * t,
      q = (ex * ex + ez * ez) / (w * w);
    if (q < 1) {
      const g = (1 - q) * (1 - q) * C[6] * ss(0, 0.2, T) * (1 - ss(0.7, 1, T));
      if (g > m) m = g;
    }
  }
  return m;
}
function mount(x, z) {
  const mx = x - massif.x,
    mz = z - massif.z;
  GUL = 0;
  RIB = 0;
  BAND = 0;
  if (mx > 8000 || mx < -7000 || mz > 3800 || mz < -6500) return 0;
  let u = mx * MC + mz * MS,
    v = -mx * MS + mz * MC;
  const wu = 80 * vn(u * 0.0014 + 5, v * 0.0014) + 22 * vn(u * 0.005, v * 0.005 + 3),
    wv = 80 * vn(u * 0.0014 + 40, v * 0.0014 + 9) + 22 * vn(u * 0.005 + 8, v * 0.005);
  u += wu;
  v += wv;
  let h = 0,
    best = 0,
    bi = -1,
    second = 0;
  for (let i = 0; i < BODIES.length; i++) {
    const B = BODIES[i],
      px = u - B[0],
      pz = v - B[1],
      R = B[6];
    if (px > R || px < -R || pz > R || pz < -R) continue;
    const F = B[3];
    let m = -1e4;
    for (let j = 0; j < F.length; j++) {
      const d = px * F[j][0] + pz * F[j][1] - F[j][2];
      m = smax(m, d, 35);
      if (m > B[2] + 800) break;
    }
    let val = B[2] - m;
    if (val < 650) val = 650 * Math.exp((val - 650) / 650);
    if (val > best) {
      second = best;
      best = val;
      bi = i;
    } else if (val > second) second = val;
    if (val > 5) h = smax(h, val, 45);
  }
  {
    const dv = v - crestV(u),
      saw = (u / 700) % 1,
      f = saw < 0 ? saw + 1 : saw;
    const zig = (f < 0.7 ? f / 0.7 : (1 - f) / 0.3) * 220;
    let w = crestH(u) - (dv + zig > 0 ? (dv + zig) * 0.95 : -(dv + zig) * 1.0);
    if (w < 650) w = 650 * Math.exp((w - 650) / 650);
    if (w > 5) h = smax(h, w, 60);
    if (bi < 0) {
      bi = 0;
      best = w;
    }
  }
  if (h < 8) return 0;
  const hi = ss(200, 1000, h),
    tk = hi * ss(100, 350, Math.abs(u) + Math.abs(v));
  h += hi * (40 * vn(u * 0.0028 + 3, v * 0.0028) + 16 * vn(u * 0.007, v * 0.007 + 7));
  const tw = vn(u * 0.005 + 51, v * 0.0015 + 17),
    tw2 = vn(u * 0.011 + 7, v * 0.003 + 3);
  h += tk * (110 * (0.45 - Math.abs(tw)) + 50 * (0.45 - Math.abs(tw2)) - 12);
  for (let i = 0; i < CIRQUES.length; i++) {
    const C = CIRQUES[i],
      dx = (u - C[0]) / C[2],
      dz = (v - C[1]) / (C[2] * 1.3),
      q = dx * dx + dz * dz;
    if (q < 1) h -= C[3] * (1 - q) * (1 - q) * ss(300, 600, h);
  }
  const amp = ss(150, 400, h) * (1 - 0.5 * ss(1250, 1450, h));
  const B = BODIES[bi];
  const fl = flute(B, u - B[0], v - B[1]) * ss(0, 80, best - second + 25);
  RIB = _rib;
  const cut = Math.max(fl, couloir(u, v));
  GUL = sat(cut / 90) * amp;
  h -= amp * (cut - 18 * RIB);
  const along = u + 0.4 * v,
    bandC = 560 + 90 * vn(along * 0.0015 + 3, 8.8),
    thick = 110 + 60 * vn(along * 0.003 + 11, 2.2);
  const piece = ss(-0.15, 0.2, vn(along * 0.0032 + 21, v * 0.002 + 5)) * (1 - ss(0.15, 0.45, GUL));
  const inb = ss(bandC - thick, bandC - thick * 0.6, h) * (1 - ss(bandC + thick * 0.6, bandC + thick, h));
  const ph = (h - bandC + 0.08 * u) / 65,
    fr = ph - Math.floor(ph);
  const on = piece * inb;
  h += on * ((ss(0.4, 0.8, fr) - fr) * 30 + 25);
  BAND = on * (0.55 + 0.45 * ss(0.3, 0.6, fr));
  h += amp * 30 * (ridged(u * 0.0022, v * 0.0022, 3) - 0.4);
  h *= ss(8, 80, h);
  return h > 0 ? h : 0;
}

const HB = 12,
  HD = 13,
  HE = 0.7,
  HAZ = -HB;
const smin = (a, b, k) => -smax(-a, -b, k);

function curve(K) {
  const n = K.length,
    m = K.map((_, i) => {
      if (i == 0 || i == n - 1) return 0;
      const p = (K[i][1] - K[i - 1][1]) / (K[i][0] - K[i - 1][0]),
        q = (K[i + 1][1] - K[i][1]) / (K[i + 1][0] - K[i][0]);
      return p * q <= 0 ? 0 : (2 * p * q) / (p + q);
    });
  return (a) => {
    if (a <= K[0][0]) return K[0][1];
    if (a >= K[n - 1][0]) return K[n - 1][1];
    let i = 0;
    while (a > K[i + 1][0]) i++;
    const w = K[i + 1][0] - K[i][0],
      t = (a - K[i][0]) / w,
      t2 = t * t,
      t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * K[i][1] +
      (t3 - 2 * t2 + t) * w * m[i] +
      (3 * t2 - 2 * t3) * K[i + 1][1] +
      (t3 - t2) * w * m[i + 1]
    );
  };
}

const valley = curve([
  [0, 0],
  ...[
    [6, -0.15],
    [14, -0.14],
    [25, -0.132],
    [40, -0.124],
    [70, -0.1],
    [120, -0.088],
    [200, -0.078],
    [350, -0.07],
    [600, -0.08],
    [1200, -0.095],
    [2500, -0.07],
  ].map(([a, e]) => [a, 2.2 + e * (a + 10)]),
  [4000, -150],
  [7000, 0],
]);

const EY = 2;
const SPURS = [
  {
    k: 0.35,
    con: 0.0,
    wood: 0.5,
    c: [
      [-1.4, 25, -0.04],
      [-0.7, 45, -0.075],
      [-0.45, 70, -0.1],
      [-0.3, 100, -0.12],
      [-0.2, 140, -0.17],
    ],
  },
  {
    k: 0.4,
    con: 0.5,
    wood: 0.6,
    c: [
      [1.4, 60, -0.05],
      [0.7, 95, -0.08],
      [0.45, 135, -0.1],
      [0.3, 180, -0.12],
      [0.2, 230, -0.17],
    ],
  },
  {
    k: 0.5,
    con: 0.4,
    wood: 0.8,
    c: [
      [-1.4, 120, 0.08],
      [-0.7, 180, 0.03],
      [-0.45, 250, -0.02],
      [-0.28, 320, -0.06],
      [-0.16, 390, -0.1],
      [-0.1, 440, -0.16],
    ],
  },
  {
    k: 0.5,
    con: 0.8,
    c: [
      [1.4, 330, 0.05],
      [0.7, 420, 0.045],
      [0.42, 520, 0.02],
      [0.22, 620, -0.015],
      [0.06, 720, -0.05],
      [-0.05, 800, -0.14],
    ],
  },
  {
    k: 0.55,
    con: 0.4,
    c: [
      [-1.4, 480, 0.22],
      [-0.7, 620, 0.185],
      [-0.42, 760, 0.14],
      [-0.2, 900, 0.09],
      [-0.02, 1030, 0.045],
      [0.1, 1130, -0.005],
      [0.17, 1200, -0.12],
    ],
  },
  {
    k: 0.55,
    con: 0.7,
    c: [
      [1.4, 800, 0.09],
      [0.7, 1000, 0.11],
      [0.45, 1200, 0.11],
      [0.25, 1380, 0.085],
      [0.08, 1520, 0.05],
      [-0.04, 1640, -0.08],
    ],
  },
  {
    k: 0.6,
    con: 0.5,
    c: [
      [-1.4, 1300, 0.23],
      [-0.7, 1600, 0.2],
      [-0.4, 1900, 0.16],
      [-0.16, 2150, 0.12],
      [0.04, 2350, 0.08],
      [0.15, 2500, -0.05],
    ],
  },
  {
    k: 0.6,
    con: 0.55,
    c: [
      [1.4, 1800, 0.12],
      [0.75, 2200, 0.13],
      [0.48, 2550, 0.125],
      [0.28, 2850, 0.1],
      [0.13, 3100, 0.06],
      [0.04, 3300, -0.05],
    ],
  },
].map((S, i) => {
  const P = S.c.map(([s, a, e]) => [a, s * a, EY + e * a]);
  const lit = P[P.length - 1][1] > P[0][1];
  let cum = 0;
  const seg = [];
  for (let j = 0; j < P.length - 1; j++) {
    const A = P[j],
      B = P[j + 1],
      da = B[0] - A[0],
      dO = B[1] - A[1],
      L = Math.hypot(da, dO);
    seg.push([A[0], A[1], da / L, dO / L, L, A[2], B[2], cum]);
    cum += L;
  }
  const R = Math.max(...P.map((p) => (p[2] - valley(p[0])) / S.k)) * 1.3 + 10;
  return {
    ...S,
    P,
    seg,
    len: cum,
    lit,
    i,
    seed: i * 2.9 + 1,
    R,
    a0: Math.min(...P.map((p) => p[0])) - R,
    a1: Math.max(...P.map((p) => p[0])) + R,
    o0: Math.min(...P.map((p) => p[1])) - R,
    o1: Math.max(...P.map((p) => p[1])) + R,
  };
});
let SPUR = -1,
  SPROF = 0,
  SGUL = 0,
  SFACE = 0;

let _sr = 0,
  _id = 0;
function sideGully(q, f, sd) {
  const i = Math.floor(q),
    t = q - i;
  const k = (Q[(i + 1024) & 255] + ((sd * 37) & 255)) & 255,
    h1 = P[k],
    h2 = P[(k + 91) & 255];
  _id = h2;
  const c = 0.5 + 0.18 * h1,
    w = 0.22 + 0.1 * h2;
  const e = Math.abs(t - c) / w;
  const start = 0.05 + 0.35 * sat(h2 + 0.3);
  const dep = sat(0.6 + 0.6 * h1) * ss(start, start + 0.5, f);
  _sr = ss(0.8, 1.8, e) * ss(0, 0.4, f) * sat(0.5 + h1);
  return e < 1 ? (1 - e * e) * (1 - e * e) * dep : 0;
}

const axisO = (a) => 0.00003 * a * a;
function walls(a, o) {
  const c = o - axisO(Math.max(a, 0)),
    left = c < 0;
  const d = Math.max(a, 100);
  const w = 20 + 0.6 * d;
  const e = Math.abs(c) - w;
  if (e <= 0) return 0;
  const cap = (left ? 0.16 : 0.0) * d - valley(d);
  const rise = (0.6 * e * e) / (e + 0.3 * d);
  return smin(rise, cap, 0.4 * cap + 1) * ss(-100, 200, a);
}

const HFX = -Math.sin(HAZ * RAD),
  HFZ = -Math.cos(HAZ * RAD),
  HX = -0.9 - HFX * HD,
  HZ = 0.1 - HFZ * HD;
const huntD = (x, z) => (x - HX) * HFX + (z - HZ) * HFZ - HD;
const huntO = (x, z) => (z - HZ) * HFX - (x - HX) * HFZ;
const huntPt = (d, o) => [+(HX + HFX * (d + HD) - HFZ * o).toFixed(2), +(HZ + HFZ * (d + HD) + HFX * o).toFixed(2)];
const hpXZ = (d, s) => huntPt(d, s * (d + HD));

const HFR = (2.6 * 9) / 16 / 13,
  HFL = 0.17;
const benchRise = curve([
  [0, 0.01],
  ...[
    [4, 0.22],
    [8, 0.265],
    [14, 0.315],
    [22, 0.37],
    [37, 0.44],
    [60, 0.51],
    [95, 0.58],
    [140, 0.65],
    [200, 0.74],
    [320, 0.95],
    [500, 1.4],
  ].map(([d, v]) => [d, 0.01 + HE + (-HE / HD + (v - HFL) * HFR) * (d + HD)]),
]);
const EDGE = 0.2;
function benchW(x, z) {
  const d = huntD(x, z),
    o = huntO(x, z);
  if (d < -30) return 0;
  const dd = Math.max(d, 0),
    wob = (2 + 0.06 * dd) * vn(d * 0.03, 4.4);
  const left = -(3 + EDGE * Math.min(dd, 35) + 0.08 * Math.max(0, dd - 35)) + wob;
  return (
    ss(left - 10 - 0.6 * Math.min(dd, 30) - 0.2 * Math.max(0, dd - 30), left + 2, o) *
    ss(-30, 0, d) *
    (1 - ss(260, 260 + 300, d))
  );
}
const swaleS = (d) => 0.05 - 0.0013 * d;
const climb = curve([
  [28, 0],
  [45, 0.2],
  [70, 0.6],
  [110, 1.2],
  [170, 1.8],
  [320, 2.0],
]);
function bench(x, z) {
  const d = huntD(x, z),
    o = huntO(x, z);
  let h = benchRise(d) - 0.045 * Math.max(-15, Math.min(15, -o * HFZ)) * (1 - 0.5 * ss(10, 80, d));
  h += climb(d) * (1 - ss(0.2, 0.5, Math.abs(o / (d + HD))));
  const t = d + HD,
    sl = o / t;
  h +=
    0.07 * t * (Math.max(-0.3, Math.min(0.35, sl)) + 0.08) * ss(6, 50, d) +
    0.03 * Math.max(0, Math.min(60, o - 0.4 * t)) * ss(10, 60, d);
  const sw = (sl - swaleS(d)) / 0.06;
  h -= 0.003 * t * Math.exp(-sw * sw) * ss(8, 40, d);
  h -= 30 * ss(150, 320, d) * (1 - ss(-0.12, 0.02, sl));
  h += 0.06 * Math.max(0, o - 0.2 * (d + HD) - 2) * ss(10, 60, d) * (1 - ss(60, 200, o));
  const k = ss(3, 14, d);
  h +=
    k *
    (0.05 * vn(x * 0.09 + 60, z * 0.13 + 20) +
      0.3 * vn(x * 0.03 + 11, z * 0.03) * ss(50, 200, d) +
      0.04 * vn(x * 0.35, z * 0.35 + 9));
  return h;
}

function regional(x, z) {
  const a = vA(x, z),
    o = vO(x, z);
  const base = valley(a);
  SPUR = -1;
  SPROF = 0;
  SGUL = 0;
  SFACE = 0;
  let h = base + walls(a, o);
  let best = 0;
  if (a > 0) {
    for (let i = 0; i < SPURS.length; i++) {
      const S = SPURS[i];
      if (a < S.a0 || a > S.a1 || o < S.o0 || o > S.o1) continue;
      let bd = 1e18,
        bj = 0,
        bt = 0,
        bq = 0;
      for (let j = 0; j < S.seg.length; j++) {
        const G = S.seg[j],
          da = a - G[0],
          dO = o - G[1];
        const t = Math.min(G[4], Math.max(0, da * G[2] + dO * G[3]));
        const ea = da - G[2] * t,
          eo = dO - G[3] * t,
          d2 = ea * ea + eo * eo;
        if (d2 < bd) {
          bd = d2;
          bj = j;
          bt = t;
          bq = ea;
        }
      }
      const G = S.seg[bj],
        f = bt / G[4],
        D = G[0] + G[2] * bt,
        along = G[7] + bt,
        u = along / S.len;
      const W = Math.max(10, D * 0.22);
      let e = Math.sqrt(bd) + W * 0.12 * vn(along / (W * 2), S.seed * 7);
      e = Math.max(0, e);
      const front = bq < 0;
      const crest = G[5] + (G[6] - G[5]) * f + W * 0.05 * vn(along / W + S.seed * 13, S.seed * 5);
      const rr = 0.03 * D + 1,
        er = Math.sqrt(e * e + rr * rr) - rr;
      const fall = er * (front ? S.k : S.k * 1.3);
      const fd = er / W;
      const g =
        D > 120
          ? sideGully(along / (W * 0.8) + fd * 0.9 + 0.5 * vn(along / (W * 3), S.seed) + (front ? 0 : 40), fd, S.seed) *
            ss(120, 300, D)
          : 0;
      const v = crest - fall - Math.min(W, 320) * 0.12 * g;
      const lift = v - base;
      if (lift <= -3) continue;
      if (lift > best) {
        best = lift;
        SPUR = i;
        SPROF = sat(1 - fall / Math.max(5, crest - base));
        SFACE = front ? 1 : -1;
        SGUL = g;
      }
      h = smax(h, v, 1.5 + 0.012 * D);
    }
  }
  const r = Math.sqrt(x * x + z * z),
    amp = ss(8, 60, r);
  h +=
    amp *
    (0.2 * vn(x * 0.06, z * 0.06) +
      0.8 * vn(x * 0.02 + 3, z * 0.02) * ss(40, 150, r) +
      4 * vn(x * 0.005 + 70, z * 0.005 + 9) * ss(200, 600, r));
  if (a < 0) h += -0.8 * ss(0, 15, -a) + 0.1 * Math.max(0, -a - 40) + 200 * ss(200, 2000, -a);
  if (r < 700) {
    const w = benchW(x, z);
    if (w > 0) {
      const b = bench(x, z);
      if (b > h) {
        h += (b - h) * w;
        if (w > 0.5) {
          SPUR = -1;
          SPROF = 0;
          SGUL = 0;
        }
      }
    }
  }
  return h;
}

export const route = [
  [-12, -2.7],
  [-10, -2.23],
  [-8.3, -1.83],
  [-8.02, -1.76],
  [-6.75, -1.43],
  [-5.48, -1.12],
  [-4.2, -0.8],
  [-3.36, -0.57],
  [-2.55, -0.24],
  [-2.19, -0.05],
  [-1.63, 0],
  [-0.24, 0.15],
  [-0.1, 0.16],
  [-0.4, 0.43],
  [-0.68, 0.43],
  [-0.96, 0.26],
  [-1.28, -0.05],
  [-1.88, -0.81],
  [-2.55, -1.54],
  [-3.32, -2.16],
  [-4.43, -3.05],
  [-5.94, -4.14],
  [-7.5, -5.19],
];
function routeD(x, z) {
  let best = 1e9;
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i],
      b = route[i + 1],
      dx = b[0] - a[0],
      dz = b[1] - a[1];
    const t = sat(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz));
    const ex = x - a[0] - dx * t,
      ez = z - a[1] - dz * t,
      d = ex * ex + ez * ez;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

function stageDist(x, z) {
  if (x < -60 || x > 50 || z < -55 || z > 50) return 40;
  return Math.max(0, routeD(x, z) - 2);
}
function stage(x, z) {
  return -0.045 * x - 0.03 + 0.02 * Math.max(z, -2) - 0.03 * Math.min(z + 2, 0);
}

const calmAt = (x, z) => 1 - ss(0.6, 1.2, Math.hypot((x + 6.4) / 4.0, (z + 1.8) / 3.4));
export const calmPatch = {
  shot: 'establish',
  x: -6.4,
  z: -1.8,
  rx: 4.0,
  rz: 3.4,
  at: calmAt,
  note: 'Even, open, sunlit snow around the fox in the opening shot. Keep growth, wood and broken shade out of it.',
};
function height(x, z) {
  const sd = stageDist(x, z);
  if (sd <= 0) return stage(x, z);
  const r = Math.sqrt(x * x + z * z);
  let h = regional(x, z);
  if (r < 80) h += -0.045 * x * (1 - ss(10, 70, r)) * (1 - benchW(x, z));
  if (vA(x, z) > 1300) {
    const c = mount(x, z);
    if (c > 0) {
      const add = Math.max(h, valley(vA(x, z)) + c),
        top = smax(h, c + 60, 80);
      h = add + (top - add) * ss(100, 500, c);
    }
  }
  const along = x * SUN_X + z * SUN_Z;
  if (along > 8) {
    const across = Math.abs(x * -SUN_Z + z * SUN_X + 3);
    const w = (1 - ss(20 + along * 0.12, 60 + along * 0.35, across)) * ss(8, 30, along);
    if (w > 0) {
      const cap = 0.3 + along * 0.075;
      if (h > cap) h += (cap + (h - cap) * 0.06 - h) * w;
    }
  }
  const m = ss(0, 6, sd);
  let y = m < 1 ? stage(x, z) + (h - stage(x, z)) * m : h;
  if (r < 40) {
    const hd = huntD(x, z);
    if (hd < 1 && hd > -20) {
      const ho = Math.abs(huntO(x, z) + 0.8),
        w = (1 - ss(3, 8, ho)) * ss(0.5, -3, hd);
      if (w > 0) {
        const low = Math.min(y, stage(x, z)) - 0.16 * ss(-0.5, -6, hd);
        y += (low - y) * w * ss(0, 2.5, sd);
      }
    }
    const k = ss(0.5, 4, sd) * benchW(x, z) * ss(2, 6, hd);
    if (k > 0) y += k * (0.1 * Math.max(0, vn(x * 0.28 + 5, z * 0.4) + 0.1) + 0.03 * vn(x * 0.8, z * 0.8 + 3));
    const c = calmAt(x, z);
    if (c > 0) y += (stage(x, z) - y) * c * 0.8;
  }
  return y;
}

function rock(x, z) {
  const r = Math.hypot(x, z);
  if (vA(x, z) > 1500) {
    const c = mount(x, z);
    if (c > 400)
      return (
        sat(0.12 + 0.3 * ss(600, 1400, c) + 0.5 * RIB + 0.45 * BAND + 0.35 * fbm(x / 220, z / 220, 2) - 0.6 * GUL) * 0.8
      );
  }
  return 0;
}

const hc = (d, s, r) => [...huntPt(d, s * (d + HD)), r];
let _seed = 20261229;
const rnd = () => (_seed = (Math.imul(_seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const rr_ = (a, b) => a + (b - a) * rnd();

const woodAt = (x, z) => {
  const d = huntD(x, z),
    o = huntO(x, z);
  if (d < -20 || d > 420) return 0;
  const dd = Math.max(d, 0),
    wob = (2 + 0.08 * dd) * vn(d * 0.05 + 9, 1.7);
  const left = -(3 + 0.2 * Math.min(dd, 40) + 0.08 * Math.max(0, dd - 40)) + wob;
  return (
    ss(left - 1, left + 3, o) *
    (1 - ss(6 + 0.22 * dd, 6 + 12 + 0.3 * dd, o)) *
    ss(4, 9, d + 2 * vn(o * 0.2, 3)) *
    (1 - ss(300, 420, d))
  );
};

const frontD = (s) => Math.min(34, 22 + -90 * s) + 8 * vn(s * 25, 7.7);

const laneAt = (d, s) => (1 - ss(0.022, 0.022 + 0.02, Math.abs(s - swaleS(d)))) * ss(10, 25, d);
const clumps = (() => {
  const C = [hc(-5, -0.12, 0.4), hc(-5.2, 0.12, 0.35), hc(-4.6, -0.1, 0.5)];
  for (const [d0, s0, n] of [
    [7, -0.13, 3],
    [9, 0.12, 3],
    [15, 0.08, 3],
    [20, -0.08, 3],
    [26, 0.06, 3],
    [32, -0.1, 3],
  ])
    for (let i = 0; i < n; i++)
      C.push(
        hc(
          +(d0 + rr_(-1.5, 4)).toFixed(1),
          +(s0 + rr_(-0.025, 0.025)).toFixed(3),
          +(0.3 + rnd() * 0.35 + d0 * 0.008).toFixed(2),
        ),
      );
  return C;
})();
function cover(x, z) {
  const r = Math.sqrt(x * x + z * z);
  const a = vA(x, z),
    o = vO(x, z);
  const c1 = vn(x * 0.012 + 100, z * 0.012 + 60),
    c2 = vn(x * 0.05 + 13, z * 0.05 + 90);
  let brush = 0.5 * ss(0.2, 0.7, vn(x * 0.16 + 200, z * 0.16 + 30) + 0.3 * c2);
  let dead = 0.25 * sat(0.3 + vn(x * 0.03 + 77, z * 0.03 + 5));
  let wood = 0,
    con = 0,
    sapling = 0;
  const h = regional(x, z),
    base = valley(a),
    up = h - base;
  const sc = 40 + r * 0.12;
  const st = vn(x / sc + c1 + 400, z / (sc * 1.5) + 50) + 0.35 * vn(x / (sc * 0.4) + 9, z / (sc * 0.4));
  if (a > 0) {
    const d = Math.max(a, 60);
    const onFlank = ss(0.012 * d, 0.04 * d, up + st * 0.02 * d);
    const copse = ss(0.3, 0.45, vn(x / (sc * 0.7) + 31, z / (sc * 1.1) + 17)) * ss(150, 300, a);
    wood = Math.max(onFlank * ss(-0.7, -0.55, st), copse * 0.9);
    if (SPUR >= 3 && SPUR <= 5 && a > 600 && a < 1700) {
      const k = (1 - ss(0.12, 0.3, Math.abs(o / a))) * ss(600, 700, a) * (1 - ss(1500, 1700, a));
      if (k > 0) {
        const g = vn(x / 55 + 17, z / 38 + 71) + 0.5 * vn(x / 21 + 5, z / 21 + 3);
        wood = Math.max(wood, k * 0.85 * ss(-0.2, 0.25, g));
      }
    }
    con = 0.3 + 0.4 * ss(-0.2, 0.2, vn(x / (sc * 1.5) + 300, z / (sc * 1.5) + 11));
    if (SPUR >= 0) {
      con = sat(SPURS[SPUR].con + 0.2 * vn(x / sc + 77, z / sc) + 0.2 * SGUL);
      wood *= 1 - 0.8 * ss(0.35, 0.6, SGUL + 0.1 * c2) * ss(200, 400, a);
      if (SPURS[SPUR].wood != null) wood *= SPURS[SPUR].wood;
    }
    con *= ss(60, 140, a);
    const s = Math.abs(o / Math.max(a, 1) - 0.0) + 0.03 * c1;
    const open = (1 - ss(0.4, 0.4 + 0.12, s)) * (1 - ss(450, 600, a));
    if (open > 0) wood *= 1 - open * ss(-4, 2, h + 20 - (EY + -0.04 * a + 0.3 * Math.max(0, s - 0.25) * a));
    wood *= ss(60, 60 + 25, a + 10 * c1);
  } else {
    wood = 0.8 * ss(-0.4, -0.2, st) * ss(45, 70, r);
    con = 0.2 * ss(100, 200, r);
  }
  if (r < 450) {
    const w = woodAt(x, z),
      bw = benchW(x, z);
    wood *= 1 - bw * (1 - ss(250, 400, r));
    if (bw > 0.05 && w < 0.5) {
      const d = huntD(x, z);
      wood = Math.max(
        wood,
        0.7 *
          ss(50, 90, d) *
          ss(-0.3, 0.2, c1 + c2 * 0.5) *
          (1 - ss(0, 6, h + 18 - (EY + 0.02 * d + 0.25 * Math.max(0, o / Math.max(a, 1) - 0.2) * a))),
      );
      con *= 0.3;
    }
    if (w > 0) {
      const d = huntD(x, z);
      const gap = 0.55 + 0.45 * ss(-0.5, 0.1, vn(x / 13 + 5, z / 13 + 8));
      const hs = huntO(x, z) / (d + HD),
        gp = laneAt(d, hs),
        fd = frontD(hs) + 35;
      wood = Math.max(wood, w * gap * 0.85 * ss(fd, fd + 70, d) * (1 - gp));
      con = con * (1 - w) + w * 0.2 * ss(220, 320, d);
      brush =
        (brush * 0.3 + w * 0.5 * ss(0.4, 0.8, vn(x * 0.16 + 40, z * 0.11)) * (1 - gp)) * (1 - 0.9 * ss(25, 50, d));
      sapling = w * 0.08 * (1 - gp) * ss(60, 100, d) * ss(-0.2, 0.5, vn(x * 0.12, z * 0.12 + 50));
      dead = 0.2 * w;
    }
  }
  let birch = wood * (1 - 0.8 * con),
    spruce = wood * con;
  if (a > 1300) {
    const c = mount(x, z);
    if (c > 50) {
      const mx = x - massif.x,
        mz = z - massif.z,
        along = mx * MC + mz * MS,
        deep = -mx * MS + mz * MC;
      const tongue = vn(along / 130 + 0.8 * vn(deep / 400, 3.3), deep / 700) + 0.4 * vn(along / 55 + 9, deep / 300);
      const q = c + 160 * tongue + 260 * GUL - 60 * RIB + 150 * BAND + 40 * c2;
      const tl = 1 - ss(300, 400, q),
        tc = 1 - ss(480, 720, q);
      birch *= tl * (1 - 0.6 * ss(200, 350, c));
      spruce = Math.max(spruce * tc, 1.0 * ss(120, 260, c) * tc);
      const lane = ss(-0.1, 0.15, -tongue + 0.35 * (1 - ss(150, 350, c)) - 0.5 * GUL);
      spruce *= lane;
      birch *= lane;
      dead *= tl;
      brush *= tl;
    }
  }
  const along = x * SUN_X + z * SUN_Z;
  if (along > -12 && along < 500) {
    const across = x * -SUN_Z + z * SUN_X;
    spruce *= 1 - (1 - ss(25, 45 + along * 0.1, Math.abs(across))) * (1 - ss(300, 500, along));
  }
  if (r < 70) {
    const rd = routeD(x, z);
    birch *= ss(4, 7, rd);
    dead *= ss(4, 8, rd);
    brush *= 0.5 + 0.5 * ss(0, -6, z);
    for (let i = 0; i < clumps.length; i++) {
      const C = clumps[i];
      if (Math.abs(x - C[0]) > 3 || Math.abs(z - C[1]) > 3) continue;
      const q = Math.hypot(x - C[0], z - C[1]);
      if (q < C[2] * 1.6) brush = Math.max(brush, 1 - ss(C[2] * 0.6, C[2] * 1.6, q));
    }
    brush *= ss(1.0, 1.8, rd) * (1 - calmAt(x, z));
  }
  return { birch, spruce, pine: 0, brush, dead, sapling };
}
function keepClear(x, z, r = 0.3) {
  const d = huntD(x, z);
  if (d > -40 && d < 4 && Math.abs(huntO(x, z)) < 6 + r) return true;
  const a = vA(x, z);
  return a > -50 && a < 50 && Math.abs(vO(x, z)) < 10 + 0.3 * Math.max(a, 0) + r && woodAt(x, z) < 0.3;
}

const hp = (d, s, size, kind, owner, note, rot, extra) => {
  const o = s * (d + HD),
    [x, z] = huntPt(d, o);
  return { kind, owner, x, z, size, rot: rot ?? +((d * 0.7 + o + 9) % 6.28).toFixed(2), clear: 1.0, note, ...extra };
};

const yaw = (deg) => +(Math.atan2(HFX, -HFZ) - deg * RAD).toFixed(3);
const leanTo = (deg, k) => {
  const an = yaw(deg);
  return [+(Math.cos(an) * k).toFixed(3), +(Math.sin(an) * k).toFixed(3)];
};
const tb = (d, s, size, model, note, extra) =>
  hp(
    d,
    s,
    size,
    /clump/.test(model)
      ? 'birch-multi'
      : /lean/.test(model)
        ? 'birch-lean'
        : /sapling/.test(model)
          ? 'birch-sapling'
          : /snag|broken/.test(model)
            ? 'snag'
            : 'birch',
    'trees',
    note,
    undefined,
    { model, fixedRot: true, ...extra },
  );

const shadesFox = (x, z, pad) => {
  for (const [fx, fz] of [
    [-1.6, 0],
    [-0.9, 0.1],
    [-0.2, 0.15],
  ]) {
    const dx = x - fx,
      dz = z - fz,
      al = dx * SUN_X + dz * SUN_Z,
      c = Math.abs(-dx * SUN_Z + dz * SUN_X);
    if (al > 0 && al < 160 && c < pad + al * 0.02) return true;
  }
  return false;
};
const MODELS = [
  ['mature3', 16.5, 1.1],
  ['pole2', 13, 1.2],
  ['mature5', 19, 1.1],
  ['pole1', 12, 1.3],
  ['mature1', 18, 1.05],
  ['lean1', 15, 1.1],
  ['mature3', 16, 1.15],
  ['pole2', 14, 1.2],
  ['clump2', 14, 1.1],
  ['lean2', 12, 1.3],
  ['mature5', 18, 1.15],
  ['mature2', 19, 0.95],
  ['mature6', 16, 1.0],
  ['downy', 15, 1.0],
  ['clump1', 16, 1.0],
];
const one = (d, s, k = 1) => {
  const [m, h0, g] = MODELS[Math.floor(rnd() * MODELS.length)];
  const l = rnd() < 0.22 ? rr_(0.12, 0.22) : rr_(0.02, 0.08);
  return tb(+d.toFixed(1), +s.toFixed(3), +(h0 * rr_(0.92, 1.12)).toFixed(1), m, 'Birch of the wood on the bench.', {
    girth: +(g * k * rr_(0.8, 1.35)).toFixed(2),
    lean: leanTo(rr_(-30, 30) + (rnd() < 0.5 ? 180 : 0), l),
    rot: +rr_(0, 6.28).toFixed(2),
    clear: 0.8,
  });
};
function plantWood() {
  const out = [],
    N = 95;
  const ok = (d, s) => {
    const [x, z] = hpXZ(d, s);
    if (laneAt(d, s) > 0.3) return false;
    if (d < 24 && s > -0.06 && s < 0.06) return false;
    if (woodAt(x, z) < 0.4 && !(d < 36 && s > -0.2)) return false;
    if (shadesFox(x, z, 1.5)) return false;
    return !out.some((q) => Math.hypot(q.x - x, q.z - z) < 1.3 + d * 0.02);
  };
  for (let tries = 0; out.length < N && tries < 3000; tries++) {
    const s0 = rr_(-0.22, 0.17),
      f0 = Math.max(11, frontD(s0));
    const d0 = f0 * Math.pow(160 / f0, Math.pow(rnd(), 1.5));
    const n = 1 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) {
      const d = d0 + rr_(-2, 5) * (1 + d0 / 60),
        s = s0 + rr_(-1, 1) * (0.012 + 1.5 / (d + HD));
      if (ok(d, s)) out.push(one(d, s));
    }
  }
  for (let i = 0; i < 8; i++) {
    const s = rr_(-0.2, 0.2),
      d = Math.max(16, frontD(s)) + rr_(0, 50);
    if (laneAt(d, s) > 0.2) continue;
    out.push(
      tb(+d.toFixed(1), +s.toFixed(3), +rr_(1.8, 3.2).toFixed(1), 'sapling1', 'Young birch under the wood.', {
        lean: leanTo(rr_(0, 360), rr_(0.05, 0.22)),
        clear: 0.4,
      }),
    );
  }
  for (let i = 0; i < 14; i++) {
    const d = rr_(50, 140),
      o = 0.22 * (d + HD) + rr_(2, 10 + d * 0.15),
      [x, z] = huntPt(d, o);
    if (shadesFox(x, z, 3)) continue;
    const [m, h0, g] = MODELS[Math.floor(rnd() * MODELS.length)];
    out.push({
      kind: 'birch',
      owner: 'trees',
      x,
      z,
      size: h0,
      model: m,
      girth: g,
      rot: +rr_(0, 6.28).toFixed(2),
      clear: 1,
      note: 'Birch of the wood on the bench.',
    });
  }
  return out;
}
const vp = (a, o, size, model, note, extra) => {
  const [x, z] = vW(a, o);
  return {
    kind: /sapling/.test(model) ? 'birch-sapling' : 'birch',
    owner: 'trees',
    x: +x.toFixed(2),
    z: +z.toFixed(2),
    size,
    rot: +((a * 0.7 + o + 90) % 6.28).toFixed(2),
    clear: 1.2,
    model,
    note,
    ...extra,
  };
};
const heroes = [
  ...[
    [10, -0.118, 19, 'mature2', 1.25, 8, 0.24],
    [13, 0.115, 16, 'clump1', 1.2, 190, 0.06],
    [18, 0.092, 14, 'pole2', 1.2, 200, 0.1],
    [21, 0.105, 17, 'mature3', 1.15, 170, 0.05],
    [27, -0.075, 17, 'mature3', 1.2, 10, 0.1],
    [31, -0.095, 13, 'pole1', 1.3, 30, 0.18],
    [40, 0.085, 20, 'mature5', 1.3, 180, 0.05],
    [44, -0.06, 16, 'downy', 1.1, 0, 0.08],
    [24, 0.08, 18, 'mature1', 1.15, 190, 0.06],
    [34, 0.06, 14, 'clump2', 1.15, 0, 0.05],
    [30, -0.03, 13, 'pole2', 1.2, 20, 0.08],
    [22, -0.1, 16, 'mature3', 1.1, 0, 0.06],
    [16, -0.17, 17, 'mature1', 1.15, 10, 0.1],
    [27, -0.155, 15, 'clump2', 1.1, 0, 0.05],
    [36, -0.13, 18, 'mature2', 1.05, 15, 0.1],
  ].map(([d, s, h, m, g, an, k]) => tb(d, s, h, m, 'Birch of the near ranks.', { girth: g, lean: leanTo(an, k) })),
  hp(15, 0.1, 3.5, 'log', 'hero', 'Fallen birch.', yaw(60), { asset: 'log', form: 'short' }),
  hp(12, -0.15, 1.0, 'stump', 'hero', 'Rotted stump.', undefined, { asset: 'snag', form: 'stump' }),
  hp(8, 0.16, 2.0, 'fallen-branch', 'hero', 'Shed branches.', yaw(200)),
  hp(29, -0.11, 4, 'log', 'hero', 'Fallen birch further in.', yaw(55), { asset: 'log', form: 'short' }),
  hp(36, 0.09, 4.5, 'log-propped', 'hero', 'Snapped birch resting on its stump.', yaw(130)),
  hp(48, 0.03, 3, 'snag', 'hero', 'Snapped snag.'),
  hp(60, -0.1, 6, 'log', 'hero', 'Fallen trunk deep in the wood.', yaw(50)),
  ...plantWood(),
  ...[
    [26, -22, 16, 'mature5'],
    [30, -25, 13, 'pole2'],
    [60, -34, 14, 'mature3'],
    [64, -37, 12, 'pole1'],
    [100, -44, 15, 'mature1'],
    [105, -48, 13, 'pole2'],
    [150, -50, 16, 'mature5'],
    [190, -40, 15, 'mature3'],
    [140, 30, 14, 'mature3'],
    [146, 34, 13, 'pole2'],
    [210, 24, 15, 'mature1'],
  ].map(([a, o, h, m]) => vp(a, o, h, m, 'Birch on the shoulder of the valley.')),
  {
    kind: 'massif',
    owner: 'world',
    inHeight: true,
    x: massif.x,
    z: massif.z,
    size: 950,
    rot: 0,
    note: 'Snow massif at the head of the valley (shaped in height()).',
  },
];

const eventSites = [
  {
    id: 'shed',
    shot: 'stalk',
    x: -3.86,
    z: -0.09,
    tip: [-2.87, -0.38],
    r: 1.0,
    cause: 'touch',
    note: 'Bowed young birch beside the approach, brushed by the trotting fox. Rooted on the near side of the approach.',
  },
  { id: 'brush', shot: 'exit', note: 'On the live exit path.' },
  {
    id: 'calm-1',
    kind: 'calm',
    shot: 'none',
    x: -7.8,
    z: -2.4,
    r: 2.6,
    note: 'Keep-out only: open snow around the fox in the opening shot (see calmPatch).',
  },
  {
    id: 'calm-2',
    kind: 'calm',
    shot: 'none',
    x: -5.8,
    z: -3.4,
    r: 2.2,
    note: 'Keep-out only: open snow behind the fox in the opening shot (see calmPatch).',
  },
  ...[
    [-5.9, -1.2, 3, 0, 2.2],
    [-5.9, -1.2, 3, -2.5, 2],
    [-5.9, -1.2, 3, 2.3, 1.6],
    [-5.9, -1.2, 6, 0, 2.2],
    [-5.9, -1.2, -3, 0, 2],
    [-5.9, -1.2, -5.5, 0, 1.8],
    [-2.6, -1.5, -3, 0.5, 1.3],
    [-2.6, -1.5, -5, 0.3, 1.3],
    [-4.5, -3, 4, 0, 1.4],
  ].map(([px, pz, f, o, r], i) => ({
    id: `calm-${i + 3}`,
    kind: 'calm',
    shot: 'none',
    x: +(px + VAX * f - VAZ * o).toFixed(2),
    z: +(pz + VAZ * f + VAX * o).toFixed(2),
    r,
    note: 'Keep-out only: clean snow in front of and behind the fox in the wide shots.',
  })),
];
export const treeStyle = {
  all: { gnarl: 0.07, droop: 1.1 },
  kinds: [
    { H: 17 },
    { H: 14, stems: 2, limbs: 12 },
    { H: 20, r: 0.3, spread: 0.27, crown0: 0.3, limbs: 22 },
    { H: 8, r: 0.06, crown0: 0.25, limbs: 12 },
    { H: 12, stems: 3, limbs: 9, gnarl: 0.12 },
  ],
};
export const rockKit = { slabs: 0 };
const coverOpts = {
  leapPad: 0.1,
  leapFloor: 0.55,
  fringe: 0.3,
  fore: 0.8,
  lip: 0.5,
  density: 0.9,
  wood: 0.8,
  litter: 1.0,
  shrub: 0.6,
  sapling: 0.5,
  far: 0.2,
  scrub: 0.15,
  meadow: 0.2,
  restGap: 0.25,
  exitGap: 0.4,
};
const heroWood = { fill: 0 };
export const pv = { density: 0.8, grass: 5000 };
const trees = {
  version: 2,
  params: { calm: 0.05, bark: 1.1, barkAmb: 1.5, barkSun: 1.15, stand: 0.7, shadow: 0.35 },
  place: {
    density: 1.3,
    conifer: 0.9,
    gully: 1,
    pine: 0.4,
    farR: 3000,
    farBudget: 40000,
    nearR: 200,
    arcDepth: 6,
    arcTrunks: 4,
    arcHeroes: false,
    backdrop: false,
    mass: 0.6,
  },
};

function cam(at, az, dist, eye, W, fx, fy) {
  const a = (az * Math.PI) / 180,
    g = stage(at[0], at[1]),
    H = (W * 9) / 16;
  const ux = Math.sin(a),
    uz = Math.cos(a),
    rx = uz,
    rz = -ux;
  const f = (v) => +v.toFixed(3);
  return {
    position: [f(at[0] + ux * dist), f(g + eye), f(at[1] + uz * dist)],
    target: [f(at[0] - rx * fx * W), f(g - fy * H), f(at[1] - rz * fx * W)],
    fovY: f((2 * Math.atan(H / 2 / dist) * 180) / Math.PI),
  };
}

export const shots = [
  {
    id: 'establish',
    beats: ['establish', 'stalk'],
    t0: -2.8,
    t1: 1.9,
    tRef: -0.5,
    follow: 0.2,
    fStop: 11,
    ...cam([-5.5, -1.1], -VB + 0, 14, 3.2, 15, -0.05, -0.36),
    note: 'Wide, raised to look down the length of the valley, the birch wood on the right. Slow travel sideways and in.',
  },
  {
    id: 'stalk',
    beats: ['stalk'],
    t0: 1.9,
    t1: 4.5,
    tRef: 3.2,
    follow: 0.6,
    fStop: 4,
    ...cam([-2.2, -0.05], -(HB - 3), HD, 0.7, 3.6, -0.05, -0.3),
    note: 'Medium, inside the birch wood.',
  },
  {
    id: 'hunt',
    beats: ['listen', 'crouch', 'pounce', 'impact', 'emerge', 'shake'],
    t0: 4.5,
    t1: 12,
    tRef: 7.6,
    follow: 0.6,
    followY: 0.3,
    fStop: 4.5,
    leapTop: 0,
    arc: false,
    ...cam([-0.9, 0.1], HAZ, HD, HE, 2.6, 0, -0.33),
    note: 'One continuous take inside the birch wood; trunks and fallen wood recede to 150 m.',
  },
  {
    id: 'exit',
    beats: ['exit'],
    t0: 12,
    t1: 15.5,
    tRef: 14,
    follow: 0.5,
    fStop: 11,
    ...cam([-2.8, -1.7], -VB + 0, 12, 2.8, 13, 0, -0.35),
    note: 'The fox curves away toward the valley; the camera follows it forward.',
  },
];

function wideCam(at, b, eye, W, feet, fx, sky, ride) {
  let top = 0;
  for (let i = -4; i <= 4; i++)
    for (let j = -4; j <= 4; j++) top = Math.max(top, height(massif.x + i * 60, massif.z + j * 60));
  const e1 = Math.atan2(top + 20, Math.hypot(massif.x, massif.z));
  let dist = 10;
  for (let k = 0; k < 20; k++) {
    const ty = ((W / dist) * 9) / 32,
      e0 = -Math.atan2(eye, dist),
      p = e0 - Math.atan((2 * feet - 1) * ty);
    const need = Math.tan(e1 - p) / (1 - 2 * sky);
    dist = Math.min(30, Math.max(6, dist * (0.5 + (0.5 * ty) / need)));
  }
  return {
    pivot: at,
    bearing: b,
    dist: +dist.toFixed(2),
    eye,
    w: W,
    feet,
    x: fx,
    fStop: 11,
    holdAt: 40,
    ease: 0.3,
    ...ride,
  };
}
meta.direct = {
  ...meta.direct,
  establish: wideCam([-5.9, -1.2], ...[VB + 4, 1.9, 11.9, 0.14, 0.5, 0.06], { truck: 0.9, dolly: 0.5, lift: 0.1 }),
  exit: {
    pivot: [-2.9, -1.8],
    bearing: -10,
    dist: 8.2,
    eye: 1.2,
    w: 9.8,
    feet: 0.19,
    x: 0.58,
    to: { tilt: 1.5 },
    truck: -0.8,
    dolly: 0.8,
    lift: 0.1,
    holdAt: 40,
    ease: 0.3,
    fStop: 11,
  },
};
for (const s of shots) {
  const D = meta.direct[s.id];
  if (D && D.pivot && D.w)
    Object.assign(s, cam(D.pivot, -D.bearing, D.dist, D.eye, D.w, (D.x ?? 0.5) - 0.5, (D.feet ?? 0.2) - 0.5));
}

function dress1(B, over = {}) {
  const SET = {
    bearing: null,
    pivot: null,
    flip: 1,
    density: 1,
    fill: 1,
    far: 170,
    shift: 0,
    open: 1,
    lit: 0.7,
    brush: 1,
    wood: true,
    heroes: true,
    glimpse: 'auto',
    glimpseW: 0.03,
    fore: true,
    hornClear: 0.3,
    seed: 7,
    cover: {},
    ...over,
  };
  const RAD = Math.PI / 180,
    fin = Number.isFinite;
  const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const ss = (a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const mix = (a, b, t) => a + (b - a) * t;
  const r2 = (v) => +v.toFixed(2),
    r3 = (v) => +v.toFixed(3);
  let q = (0x9e3779b9 ^ Math.imul(SET.seed, 2654435761)) >>> 0;
  const rnd = () => {
    q = (q + 0x6d2b79f5) >>> 0;
    let t = q;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rr = (a, b) => a + (b - a) * rnd();
  const gs = () => (rnd() + rnd() + rnd() - 1.5) * 1.6;
  const pick = (l) => l[Math.floor(rnd() * l.length)];
  const NT = new Float32Array(1024);
  {
    let k = 12345;
    for (let i = 0; i < 1024; i++) {
      k = (Math.imul(k, 1664525) + 1013904223) >>> 0;
      NT[i] = k / 2147483648 - 1;
    }
  }
  const vn = (x, z) => {
    const fx = Math.floor(x),
      fz = Math.floor(z);
    let u = x - fx,
      v = z - fz;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const i = fx & 31,
      j = (fz & 31) << 5,
      i1 = (fx + 1) & 31,
      j1 = ((fz + 1) & 31) << 5;
    const a = NT[i + j] + (NT[i1 + j] - NT[i + j]) * u,
      b = NT[i + j1] + (NT[i1 + j1] - NT[i + j1]) * u;
    return a + (b - a) * v;
  };
  const tab = (T, d, k) => {
    if (d <= T[0][0]) return T[0][k];
    for (let i = 0; i < T.length - 1; i++)
      if (d <= T[i + 1][0]) return mix(T[i][k], T[i + 1][k], (d - T[i][0]) / (T[i + 1][0] - T[i][0]));
    return T[T.length - 1][k];
  };
  const H = B.height,
    meta = B.meta || {};
  const route = (B.route || []).map((p) => (p.length > 2 ? [p[0], p[2]] : p));
  const routeD = (x, z) => {
    let best = 1e9;
    for (let i = 0; i < route.length - 1; i++) {
      const a = route[i],
        b = route[i + 1],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        t = sat(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1));
      best = Math.min(best, (x - a[0] - dx * t) ** 2 + (z - a[1] - dz * t) ** 2);
    }
    return Math.sqrt(best);
  };
  const DIR = meta.direct || B.direct || {},
    ED = meta.cameraEdit || {};
  const roleOf = (q) => {
    const id = String(q.id || '').toLowerCase(),
      b = []
        .concat(q.beats || [])
        .join(' ')
        .toLowerCase();
    return (
      q.role ||
      (/estab|open|wide|vista/.test(id) || /^estab/.test(b)
        ? 'establish'
        : /hunt|pounce|leap/.test(id) || /pounce|impact/.test(b)
          ? 'hunt'
          : /exit|leave|depart|clos/.test(id) || /exit|leave/.test(b)
            ? 'exit'
            : /stalk|approach|trot|walk/.test(id) || /stalk/.test(b)
              ? 'stalk'
              : null)
    );
  };
  const RIDE = ['truck', 'dolly', 'lift', 'hold', 'ease', 'fStop', 'focusDist'];
  function camOf(role, pivot0) {
    const s = (B.shots || []).find((c) => c && roleOf(c) === role && (c.position || c.keys));
    if (!s) return null;
    const k0 = s.keys?.[0] || s,
      P0 = k0.position || s.position,
      T0 = k0.target || s.target;
    const raw = DIR[role] ?? DIR[s.id],
      own = raw && typeof raw === 'object' ? raw : {},
      e = ED[role] || {};
    const pre =
      raw !== false && !own.position && (own.preset ?? DIR.preset) === 'c31'
        ? role === 'hunt'
          ? { eye: 0.55, dist: 13, w: 2.6, feet: 0.16 }
          : { eye: 0.55, dist: 13, w: 3.5, feet: 0.26 }
        : null;
    const o = { ...(pre || {}), ...own };
    if (pre && (own.mm || fin(own.fovY)) && !fin(own.w)) delete o.w;
    const placed = !!pre || !!(o.free ?? DIR.free) || Object.keys(own).some((k) => !RIDE.includes(k));
    const P = o.position || P0,
      T = o.target || T0;
    let dx = T[0] - P[0],
      dz = T[2] - P[2];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const f0 = k0.fovY ?? s.fovY,
      ty0 = f0 > 0 ? Math.tan((f0 < 1.75 ? f0 : f0 * RAD) / 2) : s.focalMm > 0 ? 10.125 / s.focalMm : 0.056;
    const lens = (d) =>
      o.mm ? 10.125 / o.mm : fin(o.fovY) ? Math.tan((o.fovY * RAD) / 2) : fin(o.w) ? o.w / 2 / d / (16 / 9) : null;
    const forced = role === 'hunt' && fin(SET.bearing);
    const pv = (role === 'hunt' && SET.pivot) || o.pivot || o.at || pivot0,
      g = H(pv[0], pv[1]);
    if (o.position && o.target && !forced) {
      const dist = Math.max(3, (pv[0] - P[0]) * dx + (pv[1] - P[2]) * dz),
        ty = lens(dist) ?? ty0,
        mid = (T[1] - P[1]) / l;
      return {
        x: P[0],
        y: P[1],
        z: P[2],
        fx: dx,
        fz: dz,
        dist,
        eye: P[1] - g,
        hw: (ty * 16) / 9,
        top: mid + ty,
        bot: mid - ty,
        off: 0,
      };
    }
    const d0 = Math.max(3, (pv[0] - P0[0]) * dx + (pv[1] - P0[2]) * dz);
    let b = Math.atan2(dx, -dz),
      dist = d0;
    if (placed) {
      dist = o.dist ?? Math.hypot(pv[0] - P0[0], pv[1] - P0[2]);
      b = Math.atan2(pv[0] - P0[0], -(pv[1] - P0[2]));
    }
    if (fin(o.az)) b = -o.az * RAD;
    else if (fin(o.bearing)) b = o.bearing * RAD;
    if (fin(o.turn)) b -= o.turn * RAD;
    if (forced) b = SET.bearing * RAD;
    let ty = lens(dist) ?? (fin(e.w) ? e.w / 2 / dist / (16 / 9) : (ty0 * l) / dist);
    if (o.size > 0 && lens(dist) == null) ty = 0.9 / o.size / 2 / dist / (16 / 9);
    ty *= o.zoom || 1;
    const eye = o.eye ?? e.eye ?? P0[1] - g;
    const feet = o.feet ?? e.floor ?? 0.2;
    const fx = Math.sin(b),
      fz = -Math.cos(b);
    const c =
      placed || forced || (role === 'hunt' && SET.pivot)
        ? { x: pv[0] - fx * dist, z: pv[1] - fz * dist }
        : { x: P0[0], z: P0[2] };
    const off = (fin(o.x) ? ((2 * o.x - 1) * ty * 16) / 9 : 0) + ((o.shift || 0) * 2 * ty * 16) / 9;
    let mid = -eye / dist + (0.5 - feet) * 2 * ty;
    if (fin(o.pitch)) mid = Math.tan(o.pitch * RAD);
    else if (fin(o.horizon)) mid = (0.5 - o.horizon) * 2 * ty;
    mid += (o.tilt || 0) * RAD;
    return {
      ...c,
      y: g + eye,
      fx,
      fz,
      dist,
      eye,
      hw: (ty * 16) / 9,
      top: mid + ty,
      bot: mid - ty,
      off,
      bearing: b / RAD,
    };
  }
  const tip = route.length ? route.reduce((a, p) => (p[0] > a[0] ? p : a)) : [-0.1, 0.16];
  const PIV = [tip[0] - 0.8, tip[1] - 0.06];
  const HC = camOf('hunt', PIV);
  if (!HC)
    return {
      cover: B.cover,
      heroes: B.heroes,
      clumps: B.clumps,
      eventSites: B.eventSites,
      coverOpts: B.coverOpts,
      heroWood: B.heroWood,
      trees: B.trees,
      keepClear: B.keepClear,
      info: null,
    };
  const SC = camOf('stalk', [PIV[0] - 1.3, PIV[1] - 0.15]) || HC;
  const CX = HC.x,
    CZ = HC.z,
    FX = HC.fx,
    FZ = HC.fz,
    HD = HC.dist;
  const dOf = (x, z) => (x - CX) * FX + (z - CZ) * FZ - HD;
  const oOf = (x, z) => (z - CZ) * FX - (x - CX) * FZ;
  const sOf = (x, z) => oOf(x, z) / Math.max(1, dOf(x, z) + HD);
  const W = (d, o) => [CX + FX * (d + HD) - FZ * o, CZ + FZ * (d + HD) + FX * o];
  const K = Math.min(1.5, Math.max(0.75, HC.hw / 0.1)) * 0.1,
    FL = SET.flip < 0 ? -1 : 1,
    SH = SET.shift * K - (HC.off || 0);
  const U2S = (u) => u * K * FL + SH,
    S2U = (s) => ((s - SH) * FL) / K;
  const at = (d, u) => W(d, U2S(u) * (d + HD));
  const yaw = (deg) => {
    const a = FL < 0 ? 180 - deg : deg;
    return r3(Math.atan2(FX, -FZ) - a * RAD);
  };
  const leanTo = (deg, k) => {
    const a = yaw(deg);
    return [r3(Math.cos(a) * k), r3(Math.sin(a) * k)];
  };
  let FD = (-4.5 * HD) / 13;
  {
    const e = mix(HC.bot, -HC.eye / HD, 0.3);
    FD = -1;
    for (let t = HD * 0.4; t < HD - 1; t += 0.1) {
      const [x, z] = W(t - HD, 0);
      if ((H(x, z) - HC.y) / t > e) {
        FD = t - HD;
        break;
      }
    }
  }
  const sd = B.sun?.dir || [0.84, 0.1, -0.53],
    sl = Math.hypot(sd[0], sd[2]) || 1,
    SX = sd[0] / sl,
    SZ = sd[2] / sl;
  const shades = (x, z, pts, pad, reach = 160) =>
    pts.some(([px, pz]) => {
      const dx = x - px,
        dz = z - pz,
        al = dx * SX + dz * SZ;
      return al > 0 && al < reach && Math.abs(-dx * SZ + dz * SX) < pad + al * 0.015;
    });
  const FOX = [[tip[0] - 1.5, tip[1] - 0.16], PIV, [tip[0] - 0.1, tip[1]]];
  const PLAN = [
    [4, -0.9, 1.1],
    [8, -0.95, 0.95],
    [13, -1.0, 0.8],
    [18, -1.3, 0.62],
    [26, -1.9, 0.42],
    [36, -1.9, 0.24],
    [48, -1.6, 0.06],
    [65, -1.35, -0.14],
    [90, -1.22, -0.36],
    [125, -1.15, -0.55],
    [170, -1.1, -0.66],
    [230, -0.95, -0.85],
  ].map(([d, l, r]) => {
    const c = (l + r) / 2,
      m = d > 40 ? c : 0.1;
    return [d, m + (l - m) * SET.open, m + (r - m) * SET.open];
  });
  const edgeL = (d) => tab(PLAN, d, 1) + 0.08 * vn(d / (8 + d * 0.2), 3.3);
  const edgeR = (d) => tab(PLAN, d, 2) + 0.1 * vn(d / (8 + d * 0.2), 9.1);
  const outM = (d, u) => Math.max(edgeL(d) - u, u - edgeR(d)) * K * (d + HD);
  let GL = null;
  {
    const sdx = (x, z) => {
      const dx = x - SC.x,
        dz = z - SC.z,
        t = dx * SC.fx + dz * SC.fz;
      return [(dz * SC.fx - dx * SC.fz) / Math.max(1, t), t];
    };
    const look = (s) => {
      let near = -1,
        farE = -1;
      for (let t = 20; t < 6000; t *= 1.06) {
        const x = SC.x + (SC.fx - SC.fz * s) * t,
          z = SC.z + (SC.fz + SC.fx * s) * t,
          e = (H(x, z) - SC.y) / t;
        if (t < 450) near = Math.max(near, e);
        else farE = Math.max(farE, e);
      }
      return { near, farE, gain: Math.min(farE, SC.top) - near };
    };
    let best = null;
    if (fin(SET.glimpse)) best = { s: SET.glimpse, ...look(SET.glimpse) };
    else if (SET.glimpse) {
      const want = sdx(...at(140, (tab(PLAN, 140, 1) + tab(PLAN, 140, 2)) / 2))[0];
      for (let k = -8; k <= 8; k++) {
        const s = (k / 10) * SC.hw,
          L = look(s),
          sc = Math.min(L.gain, 0.06) - 0.4 * Math.abs(s - want);
        if (L.gain > 0.025 && (!best || sc > best.sc)) best = { s, ...L, sc };
      }
      const L = look(want);
      if (Math.abs(want) < 0.85 * SC.hw && L.gain > 0.025 && (!best || L.gain > best.gain * 0.6))
        best = { s: want, ...L };
    }
    if (best) GL = { ...best, w: SET.glimpseW, of: sdx };
  }
  const inGlimpse = (x, z, pad = 0) => {
    if (!GL) return false;
    const [s, t] = GL.of(x, z);
    return t > SC.dist + 2 && t < 700 && Math.abs(s - GL.s) < GL.w + pad / t;
  };
  const M = B.massif || meta.massif,
    GUARD = [];
  if (M && fin(M.x) && SET.hornClear > 0)
    for (const r of ['establish', 'exit']) {
      const C = camOf(r, r === 'exit' ? [PIV[0] - 2, PIV[1] - 1.9] : [PIV[0] - 5, PIV[1] - 1.3]);
      if (C) GUARD.push([C.x, C.z, Math.atan2(M.x - C.x, -(M.z - C.z))]);
    }
  const onHorn = (x, z, cr = 3) =>
    GUARD.some(([cx, cz, a]) => {
      const t = Math.hypot(x - cx, z - cz);
      let da = Math.atan2(x - cx, -(z - cz)) - a;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      const pad = cr / Math.max(t, 4);
      return da > -0.3 - pad && da < SET.hornClear + pad;
    });
  const sLo = Math.min(U2S(-2.4), U2S(1.9)) - 0.02,
    sHi = Math.max(U2S(-2.4), U2S(1.9)) + 0.02;
  const inWedge = (x, z) => {
    const d = dOf(x, z);
    if (d < -HD + 2 || d > SET.far + 20) return false;
    const s = sOf(x, z);
    return s > sLo && s < sHi;
  };
  const isWood = (h) =>
    h &&
    !h.inHeight &&
    fin(h.x) &&
    fin(h.z) &&
    !(h.size > 60) &&
    (h.owner === 'trees' ||
      h.owner === 'hero' ||
      (!h.owner && /birch|tree|log|snag|stump|branch|tangle|sapling|clump|veteran/.test(h.kind || '')));
  const mine = (h) => isWood(h) && !h.keep && ((inWedge(h.x, h.z) && dOf(h.x, h.z) > -6) || inGlimpse(h.x, h.z, 1));
  const kept = (B.heroes || []).filter((h) => !mine(h));
  const out = [],
    solid = [];
  const free = (x, z, r) =>
    !solid.some((p) => Math.abs(p[0] - x) < r + p[2] && Math.hypot(p[0] - x, p[1] - z) < r + p[2]);
  const hero = (d, u, asset, form, size, deg, seed, note, rad = 0.5) => {
    const [x, z] = at(d, u),
      rot = yaw(deg);
    if (size > 8 && onHorn(x, z, 2)) return;
    out.push({
      kind:
        asset === 'veteran'
          ? 'birch-lean'
          : asset === 'clump'
            ? 'birch-multi'
            : asset === 'tangle'
              ? 'fallen-branch'
              : asset,
      asset,
      form,
      owner: 'hero',
      x: r2(x),
      z: r2(z),
      size,
      rot,
      seed,
      fixed: true,
      clear: 0.8,
      note: 'dress-1: ' + note,
    });
    if (asset === 'log')
      for (let k = -0.5; k <= 0.5; k += 0.25)
        solid.push([x + Math.cos(rot) * size * k, z + Math.sin(rot) * size * k, 0.4]);
    else solid.push([x, z, rad]);
    cols.push([U2S(u), d]);
  };
  const cols = [];
  const HT = {
    pole1: 12.5,
    pole2: 14,
    pole3: 10.7,
    mature1: 20,
    mature2: 21,
    mature3: 18,
    mature4: 19,
    mature5: 21,
    mature6: 17.5,
    downy: 16.5,
    veteran1: 22,
    veteran2: 21,
    clump1: 17.5,
    clump2: 15.5,
    clump3: 12,
    lean1: 16.5,
    lean2: 12.4,
    broken1: 11,
    broken2: 16,
    snag1: 6.5,
    sapling1: 4,
    sapling2: 6,
  };
  const tree = (d, u, m, g, an = 0, k = 0.03, h, o = {}) => {
    const [x, z] = at(d, u);
    const sap = /sapling/.test(m);
    if (
      !o.force &&
      (onHorn(x, z, sap ? 1 : 2.5) ||
        routeD(x, z) < 3.5 ||
        (!sap && shades(x, z, FOX, 1.0)) ||
        inGlimpse(x, z, sap ? 0.3 : 0.6))
    )
      return false;
    if (!o.force && !free(x, z, o.gap ?? 0.6)) return false;
    const kind = sap
      ? 'birch-sapling'
      : /clump/.test(m)
        ? 'birch-multi'
        : /lean/.test(m)
          ? 'birch-lean'
          : /broken|snag/.test(m)
            ? 'snag'
            : 'birch';
    out.push({
      kind,
      owner: 'trees',
      x: r2(x),
      z: r2(z),
      size: +(h || HT[m]).toFixed(1),
      model: m,
      girth: r2(g),
      rot: /lean|clump/.test(m) || o.rot != null ? yaw(o.rot ?? an) : r2(rr(0, 6.28)),
      fixedRot: true,
      lean: leanTo(an, k),
      clear: sap ? 0.4 : 0.8,
      note: 'dress-1: ' + (o.note || 'birch of the wood'),
    });
    solid.push([x, z, sap ? 0.2 : 0.3]);
    if (!sap) cols.push([U2S(u), d]);
    return true;
  };
  if (SET.heroes) {
    hero(11, 0.84, 'veteran', 'lean', 13, 160, 7, 'leaning veteran at the near end of the wood edge', 0.8);
    hero(15, -1.05, 'clump', 'twin', 12, 20, 7, 'twin birch in front of the clearing', 0.9);
  }
  if (SET.wood) {
    hero(17, 0.5, 'log', 'short', 4.4, 118, 6, 'fallen trunk along the edge of the lane');
    hero(26, -0.55, 'log', 'short', 4, 65, 7, 'fallen length on the left of the lane');
    hero(34, 0.42, 'log', 'prop', 5, 135, 5, 'snapped trunk resting on its stump');
    hero(48, -1.2, 'log', '', 6.5, 62, 6, 'fallen trunk across the clearing');
    hero(22, 0.95, 'snag', 'short', 2.6, 160, 4, 'snapped snag', 0.4);
    hero(9.5, -1.4, 'snag', 'stump', 1.0, 30, 3, 'rotted stump', 0.4);
    hero(14, 1.2, 'tangle', 'few', 2.4, 200, 8, 'shed branches', 0.5);
  }
  const GROUPS = [
    [14, 1.12, 3, 1, -0.3],
    [21, 0.5, 1, 2, 0.06],
    [27, 0.62, 4, 0, -0.14],
    [30, 1.25, 2, 2, 0.1],
    [41, 0.14, 2, 1, -0.32],
    [46, 0.95, 3, 1, 0.12],
    [58, -0.06, 4, 1, 0.1],
    [64, 0.5, 1, 2, -0.2],
    [80, -0.26, 2, 2, 0.24],
    [88, 0.3, 5, 1, -0.1],
    [112, -0.46, 3, 2, -0.16],
    [120, 0.75, 4, 1, 0.1],
    [150, -0.58, 3, 2, 0.12],
    [155, 0.1, 4, 2, -0.08],
    [12, -1.5, 2, 2, 0.3],
    [20, -0.82, 2, 0, -0.12],
    [22, -1.85, 3, 1, 0.12],
    [33, -1.45, 2, 1, 0.2],
    [50, -1.62, 3, 1, 0.14],
    [66, -1.4, 2, 2, -0.12],
    [84, -1.32, 4, 1, 0.18],
    [110, -1.25, 2, 2, 0.1],
    [140, -1.2, 3, 2, -0.1],
  ];
  if (!GL) GROUPS.push([150, -0.9, 3, 2, 0.08], [170, -0.75, 2, 1, -0.1]);
  const LEAD = [
    [
      ['mature3', 1.15],
      ['pole2', 1.2],
      ['clump2', 1.3],
    ],
    [
      ['mature2', 1.35],
      ['mature5', 1.6],
      ['clump1', 1.35],
      ['mature6', 1.4],
    ],
    [
      ['veteran1', 1.25],
      ['veteran2', 1.4],
      ['mature2', 1.8],
    ],
  ];
  const COMP = [
    ['pole1', 0.85, 1.1],
    ['pole3', 0.9, 1.2],
    ['pole2', 0.9, 1.15],
    ['mature3', 0.85, 1.1],
    ['lean2', 1.1, 1.4],
    ['mature1', 0.9, 1.15],
  ];
  const knots = [];
  const group = (d, u, cnt, wt, ln) => {
    const far = 1 + 0.3 * ss(50, 150, d),
      sp = (0.5 + d * 0.012) / (K * (d + HD));
    let [m, g] = pick(LEAD[wt]);
    if (Math.abs(ln) > 0.25) [m, g] = wt > 1 ? ['veteran2', 1.3] : ['mature5', 1.7];
    const put = (dd, uu, mm, gg, l) =>
      tree(
        dd,
        uu,
        mm,
        gg * far,
        (l > 0 ? 0 : 180) + rr(-20, 20),
        Math.abs(l) * (/lean/.test(mm) ? 0.5 : /clump/.test(mm) ? 0.4 : 1),
        HT[mm] * rr(0.9, 1.05),
        { gap: 0.25 },
      );
    if (!put(d, u, m, g, ln) && !put(d + 1.5, u + sp, m, g, ln)) return;
    knots.push([d, u, cnt]);
    const n2 = Math.round((cnt - 1) * Math.min(1.5, SET.density));
    for (let i = 0; i < n2; i++) {
      const side = i % 2 ? -1 : ln > 0 ? -1 : 1,
        k = 1 + (i >> 1);
      const [mm, g0, g1] = i === 2 && wt > 0 ? ['mature2', 1.0, 1.3] : pick(COMP);
      put(d + rr(-0.6, 2.2) * (1 + d / 30), u + side * sp * rr(0.9, 1.8) * k, mm, rr(g0, g1), side * rr(0.05, 0.2));
    }
  };
  for (const G of GROUPS) group(...G);
  const CLEAR = [
    [18, -0.3],
    [26, -0.6],
    [26, 0.0],
    [34, -1.0],
    [34, -0.3],
    [44, -0.8],
    [56, -0.7],
  ].map(([d, u]) => at(d, u));
  let extra = Math.round(12 * SET.density);
  for (let tries = 0; extra > 0 && tries < 800; tries++) {
    const d = 24 * Math.pow(SET.far / 24, rnd()),
      right = rnd() < 0.75;
    if (!right && d < 50) continue;
    const u = right ? mix(edgeR(d) + 0.25, 1.8, rnd()) : mix(edgeL(d) - 0.1, -2.2, rnd());
    if (knots.some(([kd, ku]) => Math.abs(ku - u) < 0.28 && Math.abs(Math.log(kd / d)) < 0.7)) continue;
    const [x, z] = at(d, u);
    if (shades(x, z, CLEAR, 1.4, 100) && rnd() < SET.lit) continue;
    const before = knots.length;
    group(
      d,
      u,
      1 + Math.floor(rnd() * 4),
      Math.floor(rnd() * 3),
      (rnd() < 0.5 ? -1 : 1) * (rnd() < 0.25 ? rr(0.26, 0.34) : rr(0.03, 0.14)),
    );
    if (knots.length > before) extra--;
  }
  for (const [d, u, h] of [
    [13, 1.0, 2.6],
    [28, 0.75, 2.8],
    [43, 0.3, 3.6],
    [13, -1.35, 2.4],
    [35, -1.6, 3.2],
    [60, 0.1, 4.2],
    [90, 0.5, 4.5],
  ])
    tree(d, u, h > 3 ? 'sapling2' : 'sapling1', 1.1, rr(0, 360), rr(0.08, 0.2), h, { note: 'young birch', gap: 0.2 });
  if (SET.fill > 0) {
    const RADM = {
      pole1: 0.05,
      pole2: 0.065,
      pole3: 0.045,
      mature1: 0.1,
      mature2: 0.135,
      mature3: 0.085,
      mature4: 0.1,
      mature5: 0.095,
      mature6: 0.12,
      downy: 0.11,
      veteran2: 0.18,
      clump2: 0.07,
      clump1: 0.085,
      clump3: 0.055,
    };
    const slim = (d, u, dia, ln) => {
      const r = dia / 2;
      const m =
        r < 0.06
          ? pick(['pole1', 'pole2', 'pole3'])
          : r < 0.1
            ? pick(['mature3', 'mature5', 'mature1', 'mature4', 'pole2'])
            : r < 0.14
              ? pick(['mature2', 'mature6', 'downy', 'mature1'])
              : pick(['veteran2', 'mature2']);
      return tree(
        d,
        u,
        m,
        Math.min(1.8, Math.max(0.7, r / RADM[m])),
        (ln > 0 ? 0 : 180) + rr(-30, 30),
        Math.abs(ln),
        HT[m] * rr(0.9, 1.05),
        { force: true, note: 'mid-distance birch' },
      );
    };
    const ok = (d, u) => {
      const [x, z] = at(d, u);
      return !onHorn(x, z, 2.5) && !shades(x, z, FOX, 1.0) && free(x, z, 0.6);
    };
    const dia = () => Math.min(0.3, Math.max(0.07, 0.14 * Math.exp(gs() * 0.6)));
    const MID = [
      [44, -1.05, 2],
      [52, -0.3, 3],
      [60, -0.72, 2],
      [70, -1.08, 3],
      [76, -0.5, 3],
      [92, -0.85, 3],
      [104, -0.62, 2],
      [125, -0.95, 3],
      [145, -0.8, 2],
      [55, 0.28, 2],
      [72, 0.12, 2],
      [100, 0.0, 2],
    ];
    const centres = [];
    for (const [d, u, n] of MID) {
      const sp = 1.3 / (K * (d + HD)),
        cnt = Math.max(1, Math.round(n * SET.fill));
      centres.push([d, u]);
      for (let i = 0, got = 0; i < cnt * 4 && got < cnt; i++) {
        const dd = d + gs() * 2.5,
          uu = u + gs() * sp * 1.4;
        if (!ok(dd, uu)) continue;
        if (got === 0 && rnd() < 0.25) {
          if (tree(dd, uu, 'clump2', 1.3, rr(0, 360), 0.04, 15, { force: true, note: 'mid-distance clump' })) got++;
          continue;
        }
        if (slim(dd, uu, dia() * (1 + 0.3 * ss(60, 140, dd)), gs() * 0.07)) got++;
      }
    }
    for (const [d0, d1, per] of [
      [30, 50, 260],
      [50, 100, 200],
      [100, 170, 90],
    ]) {
      const area = (d1 - d0) * 2.8 * K * ((d0 + d1) / 2 + HD),
        want = Math.round((area / 1e4) * per * SET.fill);
      for (let i = 0, got = 0; i < want * 8 && got < want; i++) {
        let d = rr(d0, d1),
          u = rr(-1.5, 1.3);
        if (centres.length && rnd() < 0.4) {
          const c = pick(centres);
          d = c[0] + gs() * 3;
          u = c[1] + (gs() * 2.5) / (K * (d + HD));
        }
        if (d < 48 && outM(d, u) < 0) continue;
        if (vn(u * 3 + 21, d / 18) < -0.3 || !ok(d, u)) continue;
        if (slim(d, u, dia() * (1 + 0.3 * ss(60, 140, d)), gs() * 0.07)) {
          got++;
          centres.push([d, u]);
        }
      }
    }
  }
  const clumps = (B.clumps || []).filter((c) => {
    const x = c[0] ?? c.x,
      z = c[1] ?? c.z;
    return !(inWedge(x, z) && dOf(x, z) > -8);
  });
  const cl = (d, u, r) => {
    const [x, z] = at(d, u);
    if (routeD(x, z) > 1.6 && !inGlimpse(x, z)) clumps.push([r2(x), r2(z), r2(r)]);
  };
  if (SET.brush > 0) {
    for (const [d, u, r] of [
      [10, 0.95, 0.8],
      [13.5, 1.1, 1.0],
      [20.5, 0.52, 0.75],
      [26.5, 0.62, 1.1],
      [40, 0.16, 1.0],
      [57, -0.04, 1.3],
      [11.5, -1.5, 0.9],
      [14.5, -1.05, 0.8],
      [19.5, -0.84, 0.7],
      [21, -1.8, 1.0],
      [32.5, -1.45, 1.0],
      [49, -1.6, 1.3],
    ])
      cl(d, u, r * SET.brush);
  }
  if (SET.fore && FD < -1.5)
    for (const [k, u, r] of [
      [-0.2, -1.25, 0.5],
      [0.5, -0.85, 0.4],
      [0.3, 0.6, 0.4],
      [-0.2, 1.25, 0.5],
    ]) {
      const d = Math.min(-1.6, FD + (k * HD) / 13),
        [x, z] = W(d, u * K * (d + HD));
      clumps.push([r2(x), r2(z), r]);
    }
  const sites = (B.eventSites || []).slice();
  let si = 0;
  const bare = (d, u, r) => {
    const [x, z] = at(d, u);
    sites.push({
      id: 'dress-bare-' + si++,
      kind: 'calm',
      shot: 'none',
      x: r2(x),
      z: r2(z),
      r: r2(r),
      note: 'Keep-out only: clean snow in the lane (dress-1).',
    });
  };
  for (let d = 10; d < 110;) {
    const t = d + HD,
      l = edgeL(d),
      r = edgeR(d),
      wm = (r - l) * K * t;
    const rad = Math.max(1.2, Math.min(wm * 0.42, 3 + d * 0.12));
    const inset = (0.6 + d * 0.015) / (K * t);
    const span = (r - l - 2 * inset) * K * t;
    const cnt = Math.max(1, Math.ceil(span / (rad * 1.5)));
    for (let i = 0; i < cnt; i++) {
      const u =
        cnt === 1
          ? (l + r) / 2
          : mix(l + inset + (rad * 0.7) / (K * t), r - inset - (rad * 0.7) / (K * t), i / (cnt - 1));
      const [x, z] = at(d, u);
      if (clumps.some((c) => Math.hypot((c[0] ?? c.x) - x, (c[1] ?? c.z) - z) < rad + 0.8)) continue;
      bare(d, u, Math.min(rad, wm * 0.45));
    }
    d += rad * 1.3;
  }
  for (let d = 30; d < 100; d += 6 + d * 0.15)
    for (let u = -2.2; u < 1.9; u += 0.5) {
      if (outM(d, u) < 0 || knots.some(([kd, ku]) => Math.abs(kd - d) < 6 + d * 0.1 && Math.abs(ku - u) < 0.3))
        continue;
      if (vn(u * 1.7 + 11, d / 14) > -0.2) bare(d + rr(-2, 2), u + rr(-0.1, 0.1), 2.5 + d * 0.07);
    }
  const base = B.cover || (() => ({}));
  const cover = (x, z) => {
    let c = base(x, z);
    const d = dOf(x, z);
    if (d < -10 || d > 700) return c;
    if (typeof c === 'number') c = { birch: c, brush: c * 0.5 };
    if (!c) return c;
    const s = sOf(x, z);
    const gl = GL && inGlimpse(x, z, 3 + d * 0.012);
    if (d > 320 || s < sLo - 0.1 || s > sHi + 0.1) return gl ? { ...c, birch: 0, spruce: 0, pine: 0, sapling: 0 } : c;
    const w = ss(sLo - 0.1, sLo, s) * (1 - ss(sHi, sHi + 0.1, s)) * (1 - ss(240, 320, d));
    const u = S2U(s),
      o = outM(Math.max(d, 4), u);
    const inside = Math.max(ss(0, 2 + d * 0.04, o), ss(180, 220, d));
    const farW = ss(SET.far - 30, SET.far + 30, d);
    const tot = (c.birch || 0) + (c.spruce || 0) + (c.pine || 0);
    const copse = 0.25 + 0.75 * ss(-0.3, 0.3, vn(u * 2.5 + 7, d / 40));
    let wood = farW * inside * copse * Math.max(tot, 0.7 * ss(-1.4, -0.8, u) * (1 - ss(1.5, 2.1, u)));
    if (gl) wood = 0;
    const con = tot > 0.01 ? ((c.spruce || 0) + (c.pine || 0)) / tot : 0;
    const patch = ss(0.0, 0.5, vn(x / 5 + 3, z / 5));
    const brush =
      SET.brush * 0.6 * patch * ss(-1, 1, o) * (1 - ss(4, 10 + d * 0.1, o)) * ss(5, 9, d) * (1 - ss(60, 100, d));
    const k = w;
    const res = { ...c };
    const cur = 1 - k;
    res.birch = (c.birch || 0) * cur + wood * (1 - con) * k;
    res.spruce = (c.spruce || 0) * cur + wood * con * k;
    if (c.pine) res.pine = c.pine * cur;
    if (c.sapling) res.sapling = c.sapling * cur;
    res.brush = (c.brush || 0) * cur + brush * k * (d < 4 ? 0 : 1) + (d < 4 ? (c.brush || 0) * k * 0.5 : 0);
    res.dead = (c.dead || 0) * cur + 0.15 * inside * k;
    return res;
  };
  const keepClear = (x, z, r = 0.3, h) => {
    if (B.keepClear && B.keepClear(x, z, r, h)) return true;
    const d = dOf(x, z);
    if (GL && inGlimpse(x, z, r + 2.5)) return true;
    if (d < 0 || d > 260) return false;
    const s = sOf(x, z);
    if (s < sLo || s > sHi) return false;
    return d < SET.far - 30 || (d < 200 && outM(d, S2U(s)) < r + 1);
  };
  const TR = B.trees || {};
  const trees = { ...TR, place: { ...(TR.place || {}), arcHeroes: false, authored: true } };
  if (Array.isArray(TR.planted)) trees.planted = TR.planted.filter((h) => !inWedge(h.x ?? h[0], h.z ?? h[1]));
  const C0 = B.coverOpts || {};
  const coverOpts = {
    ...C0,
    lip: Math.max(C0.lip ?? 0, 0.8),
    pounce: Math.min(C0.pounce ?? 24, 16),
    fore: SET.fore ? Math.max(C0.fore ?? 0, 1.2) : (C0.fore ?? 1),
    meadow: Math.min(C0.meadow ?? 0.36, 0.22),
    scrub: Math.min(C0.scrub ?? 0.32, 0.15),
    shrub: Math.min(C0.shrub ?? 1, 0.6),
    sapling: Math.min(C0.sapling ?? 1, 0.3),
    far: Math.min(C0.far ?? 0.8, 0.4),
    side: FL,
    ...SET.cover,
  };
  const heroWood = { ...(B.heroWood || {}), fill: 0 };
  return {
    cover,
    heroes: [...kept, ...out],
    clumps,
    eventSites: sites,
    coverOpts,
    heroWood,
    trees,
    keepClear,
    info: {
      cam: HC,
      stalk: SC,
      glimpse: GL && { s: GL.s, w: GL.w, gain: GL.gain },
      removed: (B.heroes || []).length - kept.length,
      added: out.length,
      bare: si,
    },
  };
}

const DRESS1 = dress1(
  { meta, height, cover, heroes, shots, route, sun, clumps, eventSites, coverOpts, heroWood, trees, keepClear, massif },
  { fill: 0.6 },
);
const {
  cover: dress1_cover,
  heroes: dress1_heroes,
  clumps: dress1_clumps,
  eventSites: dress1_eventSites,
  coverOpts: dress1_coverOpts,
  heroWood: dress1_heroWood,
  trees: dress1_trees,
  keepClear: dress1_keepClear,
} = DRESS1;
export {
  dress1_heroes as heroes,
  dress1_clumps as clumps,
  dress1_eventSites as eventSites,
  dress1_coverOpts as coverOpts,
  dress1_heroWood as heroWood,
  dress1_trees as trees,
  dress1_keepClear as keepClear,
};

const FIX3 = ((OLD) => {
  const MB = -21 * RAD,
    MD = 4317;
  const massif = { x: Math.round(MD * Math.sin(MB)), z: Math.round(-MD * Math.cos(MB)), h: 1470, r: 3000 };
  const MA = Math.atan2(massif.x, -massif.z),
    MC = Math.cos(MA),
    MS = Math.sin(MA);
  const peak = (u, v, h, b, s, lw, rw, k = 1.3, fw = 1500, kr = 1.05) => [
    u,
    v,
    h,
    [
      [b, s, 0],
      [b + 26, s * 1.12, 160],
      [b - 18, s * 1.18, 300],
      [b - 145, k, 0],
      [b - 112, k * 0.95, lw],
      [8, 1.05, fw],
      [b + 85, kr, rw],
      [b + 145, 1.05, 40],
    ],
  ];
  const sp = (a, v, e, ...r) => {
    const d = MD - v;
    return peak(Math.round(a * d), v, Math.min(1400, Math.round(e * Math.hypot(d, a * d) - 60)), ...r);
  };
  const PEAKS = [
    peak(0, 0, 1420, 44, 0.92, 150, 60, 1.9),
    [
      0,
      0,
      1470,
      [
        [50, 1.35, 0],
        [76, 1.5, 60],
        [-95, 2.2, 0],
        [-62, 2.1, 60],
        [135, 1.6, 0],
        [195, 1.6, 0],
      ],
    ],
    sp(0.06, -210, 0.315, 46, 0.88, 200, 120, 1.6),
    sp(0.045, -60, 0.325, 50, 1.3, 30, 40, 2.0, 1500, 1.3),
    sp(-0.075, 220, 0.272, 46, 1.3, 50, 20, 1.9, 1500, 1.5),
    sp(0.12, -440, 0.29, 44, 0.86, 220, 140, 1.6),
    sp(0.185, -698, 0.262, 48, 0.88, 220, 140, 1.5),
    sp(0.25, -935, 0.235, 46, 0.9, 240, 160, 1.4),
    sp(-0.045, 120, 0.29, 44, 1.13, 120, 40, 1.8),
    sp(-0.385, 1450, 0.285, 46, 1.3, 60, 30, 1.9, 1500, 1.6),
    sp(-0.42, 1550, 0.258, 46, 1.25, 80, 40, 1.8, 1500, 1.4),
    sp(-0.55, 1800, 0.255, 40, 0.85, 400, 180, 1.2, 1500, 1.2),
    sp(-0.7, 2050, 0.235, 44, 1.05, 280, 130, 1.5),
    sp(-0.85, 2200, 0.22, 42, 0.93, 500, 250, 1.3),
    sp(-0.315, -1300, 0.228, 46, 1.2, 110, 50, 1.8, 1500, 1.7),
    sp(-0.155, -2300, 0.215, 46, 1.3, 100, 50, 1.9, 1500, 1.5),
    sp(-0.21, -2500, 0.225, 44, 1.15, 200, 100, 1.8, 1500, 1.4),
    sp(-0.265, -2200, 0.21, 48, 1.3, 100, 50, 1.9, 1500, 1.5),
    sp(-0.185, -2400, 0.2, 48, 1.38, 50, 20, 2.0, 1500, 1.5),
    sp(0.36, -1600, 0.25, 44, 0.9, 400, 300, 1.6),
    sp(0.47, -1900, 0.25, 48, 1.28, 90, 40, 1.8, 1500, 1.35),
    sp(0.6, -2000, 0.24, 42, 0.88, 400, 250, 1.3),
    sp(0.035, -112, 0.33, 48, 1.38, 40, 20, 2.0, 1500, 1.5),
    sp(0.09, -325, 0.31, 48, 1.38, 40, 20, 2.0, 1500, 1.5),
    sp(0.155, -572, 0.285, 48, 1.38, 50, 20, 2.0, 1500, 1.5),
    sp(0.215, -812, 0.258, 48, 1.38, 50, 20, 2.0, 1500, 1.5),
    sp(-0.09, 300, 0.232, 46, 1.33, 50, 20, 1.9, 1500, 1.5),
    sp(-0.48, 1700, 0.235, 46, 1.33, 50, 20, 1.9, 1500, 1.5),
    sp(0.3, -1300, 0.215, 48, 1.33, 50, 20, 1.9, 1500, 1.5),
    sp(0.415, -1750, 0.225, 48, 1.33, 50, 20, 1.9, 1500, 1.5),
    sp(0.1, 300, 0.225, 48, 1.13, 110, 30, 1.45),
    sp(0.03, 805, 0.215, 50, 1.23, 70, 20, 1.6),
    sp(-0.07, 1150, 0.18, 46, 1.1, 140, 30, 1.4),
    sp(-0.375, 1900, 0.2, 46, 1.1, 130, 30, 1.4, 1500, 1.5),
    sp(0.22, -30, 0.2, 48, 1.13, 120, 30, 1.45),
    sp(0.33, -700, 0.195, 46, 1.1, 150, 40, 1.4),
    sp(0.46, -1000, 0.185, 46, 1.08, 160, 50, 1.4),
    sp(0.035, 330, 0.305, 52, 1.3, 30, 10, 1.9, 1500, 1.5),
    sp(0.075, 330, 0.282, 40, 1.25, 50, 15, 1.9, 1500, 1.5),
    sp(0.115, 330, 0.262, 55, 1.3, 40, 10, 1.9, 1500, 1.5),
    sp(0.16, -60, 0.258, 42, 1.25, 50, 15, 1.9, 1500, 1.5),
    sp(0.2, -330, 0.238, 55, 1.25, 50, 15, 1.8, 1500, 1.5),
    sp(0.065, 640, 0.24, 58, 1.3, 50, 15, 1.8, 1500, 1.5),
    sp(0.135, 560, 0.228, 38, 1.2, 70, 20, 1.8, 1500, 1.4),
    sp(0.18, 150, 0.222, 56, 1.25, 60, 20, 1.8, 1500, 1.4),
    sp(0.0, 600, 0.245, 50, 1.3, 40, 10, 1.8, 1500, 1.5),
    sp(0.075, 1250, 0.2, 55, 1.2, 70, 20, 1.7, 1500, 1.4),
    sp(0.17, 1150, 0.185, 35, 1.15, 90, 30, 1.7, 1500, 1.4),
    sp(0.12, 1000, 0.198, 25, 0.85, 260, 120, 1.1, 1500, 0.95),
    sp(0.24, 780, 0.176, 70, 0.85, 280, 140, 1.1, 1500, 0.95),
    sp(0.39, -100, 0.145, 46, 1.03, 210, 80, 1.3),
    sp(-0.15, 1900, 0.125, 46, 1.0, 230, 80, 1.25),
    sp(-0.3, 2300, 0.125, 46, 1.0, 200, 80, 1.25),
    sp(-0.52, 2350, 0.18, 46, 1.05, 200, 80, 1.3),
    sp(0.02, 1700, 0.135, 40, 0.9, 250, 120, 1.1, 1500, 0.95),
  ];
  const crestV = (u) => (u > 0 ? (-0.7 * u) / (1 + u / 4000) : -0.6 * u + 2300 * ss(-600, -1250, u));
  const crestH = (u) =>
    200 +
    (620 + 220 * Math.exp(-(((u - 300) / 1300) ** 2)) - 200 - 0.06 * Math.max(0, u - 2500)) * ss(-650, -200, u) +
    400 * (1 - ss(-1550, -1150, u));
  const BODIES = PEAKS.map(([u, v, h, F], i) => [
    u,
    v,
    h,
    F.map(([b, s, o]) => [Math.sin((b * Math.PI) / 180) * s, Math.cos((b * Math.PI) / 180) * s, o * s]),
    i * 7.31 + 1.7,
    (F[0][0] * Math.PI) / 180,
    (h + 500) / 0.75,
  ]);
  let GUL = 0,
    RIB = 0,
    BAND = 0;
  let _rib = 0,
    _cr = 0;
  function chute(q, sd, r, r0, len0, keep) {
    const i = Math.floor(q),
      f = q - i;
    const k = (Q[(i + 1024) & 255] + ((sd * 10) & 255)) & 255,
      h1 = P[k],
      h2 = P[(k + 77) & 255],
      h3 = P[(k + 151) & 255];
    _cr = 0;
    if (h2 < keep) return 0;
    const c = 0.5 + 0.22 * h1,
      wl = 0.14 + 0.07 * h2,
      wr = 0.2 + 0.06 * h3;
    const t = f < c ? 1 - (c - f) / wl : 1 - (f - c) / wr;
    const a = r0 * (1 + 0.6 * h3),
      len = len0 * (1 + 0.45 * h1);
    const dep = (0.6 + 0.4 * sat(h2 + 0.3)) * ss(a, a + len * 0.3, r) * (1 - ss(a + len * 0.65, a + len, r));
    _cr = ss(0.4, -0.5, t) * ss(-1.6, -0.6, t) * dep;
    return t > 0 ? t * t * (3 - 2 * t) * dep : 0;
  }
  function flute(B, px, pz) {
    const r = Math.sqrt(px * px + pz * pz);
    if (r < 80) {
      _rib = 0;
      return 0;
    }
    const sd = B[4],
      L = B[2] * 0.85;
    let an = Math.atan2(px, pz) - B[5];
    an -= 6.2832 * Math.floor(an / 6.2832 + 0.5);
    const a = an + 0.2 * vn(r * 0.0028 + sd, an * 2 + sd) + 0.06 * vn(r * 0.009, an * 3 + sd);
    const grow = ss(80, 300, r) * (1 - ss(L * 1.1, L * 1.5, r));
    const q1 = a * 1.8 + 0.5 + 0.35 * vn(a * 1.1 + sd * 3, sd);
    const k1 = chute(q1, sd, r, 150, L * 0.95, -0.55),
      r1 = _cr;
    const f1 = q1 - Math.floor(q1) - 0.5;
    const q2 = (a * r) / 110 + 2.5 * f1 * ss(200, 800, r) * 0.4 + (r / 110) * 0.5 * Math.sign(f1) * 0.6;
    const seg = Math.floor((r + 200 * vn(q2 * 0.7, sd)) / 320);
    const k2 = chute(q2, sd + 9 + seg * 3.3, r - seg * 320 + 150, 60, 300, -0.3) * (1 - ss(L * 0.45, L * 0.7, r)),
      r2 = _cr * (1 - ss(L * 0.45, L * 0.7, r));
    _rib = sat(r1 * 0.9 + r2 * 0.5) * grow;
    return (k1 * 120 + k2 * 35) * grow;
  }
  const CIRQUES = [
    [100, 650, 380, 160],
    [650, 150, 350, 130],
    [-500, 900, 350, 120],
    [1250, -150, 350, 120],
    [1900, -400, 380, 120],
  ];
  const COULOIRS = [
    [20, 120, 60, 520, 20, 1250, 90, 110],
    [170, 60, 300, 420, 330, 1150, 110, 120],
    [-170, 330, -150, 700, -230, 1350, 80, 100],
    [930, -380, 1000, 0, 960, 700, 100, 110],
    [500, 560, 630, 1000, 600, 1700, 150, 95],
    [680, 500, 740, 850, 950, 1500, 130, 85],
    [400, 620, 290, 950, 330, 1600, 120, 80],
  ].flatMap(([a, b, c, d, e, f, w, k]) => [
    [a, b, c - a, d - b, 1 / ((c - a) ** 2 + (d - b) ** 2), w * 0.7, k, 0],
    [c, d, e - c, f - d, 1 / ((e - c) ** 2 + (f - d) ** 2), w, k, 1],
  ]);
  function couloir(u, v) {
    let m = 0;
    for (let i = 0; i < COULOIRS.length; i++) {
      const C = COULOIRS[i],
        dx = u - C[0],
        dz = v - C[1];
      if (dx > 900 || dx < -900 || dz > 1200 || dz < -300) continue;
      const t = sat((dx * C[2] + dz * C[3]) * C[4]),
        T = (t + C[7]) * 0.5;
      const w = C[5] * (0.6 + 0.9 * T),
        ex = dx - C[2] * t,
        ez = dz - C[3] * t,
        q = (ex * ex + ez * ez) / (w * w);
      if (q < 1) {
        const g = (1 - q) * (1 - q) * C[6] * ss(0, 0.2, T) * (1 - ss(0.7, 1, T));
        if (g > m) m = g;
      }
    }
    return m;
  }
  function mount(x, z) {
    const mx = x - massif.x,
      mz = z - massif.z;
    GUL = 0;
    RIB = 0;
    BAND = 0;
    if (mx > 8000 || mx < -7000 || mz > 3800 || mz < -6500) return 0;
    let u = mx * MC + mz * MS,
      v = -mx * MS + mz * MC;
    const wu = 80 * vn(u * 0.0014 + 5, v * 0.0014) + 22 * vn(u * 0.005, v * 0.005 + 3),
      wv = 80 * vn(u * 0.0014 + 40, v * 0.0014 + 9) + 22 * vn(u * 0.005 + 8, v * 0.005);
    u += wu;
    v += wv;
    let h = 0,
      best = 0,
      bi = -1,
      second = 0;
    for (let i = 0; i < BODIES.length; i++) {
      const B = BODIES[i],
        px = u - B[0],
        pz = v - B[1],
        R = B[6];
      if (px > R || px < -R || pz > R || pz < -R) continue;
      const F = B[3];
      let m = -1e4;
      for (let j = 0; j < F.length; j++) {
        const d = px * F[j][0] + pz * F[j][1] - F[j][2];
        m = smax(m, d, 35);
        if (m > B[2] + 800) break;
      }
      let val = B[2] - m;
      if (val < 650)
        val =
          650 *
          Math.exp((val - 650) / (650 - 200 * ss(-300, -700, u) * (1 - ss(-1050, -1350, u)) * ss(-1500, -800, v)));
      if (val > best) {
        second = best;
        best = val;
        bi = i;
      } else if (val > second) second = val;
      if (val > 5) h = smax(h, val, 45);
    }
    {
      const dv = v - crestV(u),
        saw = (u / 700) % 1,
        f = saw < 0 ? saw + 1 : saw;
      const zig = (f < 0.7 ? f / 0.7 : (1 - f) / 0.3) * 220;
      let w = crestH(u) - (dv + zig > 0 ? (dv + zig) * 0.95 : -(dv + zig) * 1.0);
      if (w < 650) w = 650 * Math.exp((w - 650) / 650);
      if (w > 5) h = smax(h, w, 60);
      if (bi < 0) {
        bi = 0;
        best = w;
      }
    }
    if (h < 8) return 0;
    const hi = ss(200, 1000, h),
      tk = hi * ss(100, 350, Math.abs(u) + Math.abs(v));
    h += hi * (40 * vn(u * 0.0028 + 3, v * 0.0028) + 16 * vn(u * 0.007, v * 0.007 + 7));
    const tw = vn(u * 0.005 + 51, v * 0.0015 + 17),
      tw2 = vn(u * 0.011 + 7, v * 0.003 + 3);
    h += tk * (110 * (0.45 - Math.abs(tw)) + 50 * (0.45 - Math.abs(tw2)) - 12);
    for (let i = 0; i < CIRQUES.length; i++) {
      const C = CIRQUES[i],
        dx = (u - C[0]) / C[2],
        dz = (v - C[1]) / (C[2] * 1.3),
        q = dx * dx + dz * dz;
      if (q < 1) h -= C[3] * (1 - q) * (1 - q) * ss(300, 600, h);
    }
    const amp = ss(150, 400, h) * (1 - 0.5 * ss(1250, 1450, h));
    const B = BODIES[bi];
    const fl = flute(B, u - B[0], v - B[1]) * ss(0, 80, best - second + 25);
    RIB = _rib;
    const cut = Math.max(fl, couloir(u, v));
    GUL = sat(cut / 90) * amp;
    h -= amp * (cut - 18 * RIB);
    const along = u + 0.4 * v,
      bandC = 560 + 90 * vn(along * 0.0015 + 3, 8.8),
      thick = 110 + 60 * vn(along * 0.003 + 11, 2.2);
    const piece = ss(-0.15, 0.2, vn(along * 0.0032 + 21, v * 0.002 + 5)) * (1 - ss(0.15, 0.45, GUL));
    const inb = ss(bandC - thick, bandC - thick * 0.6, h) * (1 - ss(bandC + thick * 0.6, bandC + thick, h));
    const ph = (h - bandC + 0.08 * u) / 65,
      fr = ph - Math.floor(ph);
    const on = piece * inb;
    h += on * ((ss(0.4, 0.8, fr) - fr) * 30 + 25);
    BAND = on * (0.55 + 0.45 * ss(0.3, 0.6, fr));
    {
      const c2b = 930 + 110 * vn(along * 0.0018 + 31, 4.4),
        th2 = 90 + 40 * vn(along * 0.004 + 3, 6.1);
      const pc2 = ss(-0.2, 0.15, vn(along * 0.0045 + 61, v * 0.003 + 15)) * (1 - ss(0.2, 0.5, GUL));
      const on2 = pc2 * ss(c2b - th2, c2b - th2 * 0.6, h) * (1 - ss(c2b + th2 * 0.6, c2b + th2, h));
      const ph2 = (h - c2b - 0.12 * u) / 60,
        f2 = ph2 - Math.floor(ph2);
      h += on2 * ((ss(0.4, 0.8, f2) - f2) * 28 + 18);
      BAND = Math.max(BAND, on2 * (0.5 + 0.4 * ss(0.3, 0.6, f2)));
    }
    h += amp * 30 * (ridged(u * 0.0022, v * 0.0022, 3) - 0.4);
    h *= ss(8, 80, h);
    return h > 0 ? h : 0;
  }
  const valley = curve([
    [0, 0],
    [6, -0.55],
    [14, -1.8],
    [25, -3.8],
    [40, -6.6],
    [70, -11.8],
    [120, -21],
    [200, -36],
    [350, -60],
    [600, -90],
    [1200, -135],
    [2500, -170],
    [4000, -150],
    [7000, 0],
  ]);
  const EY = 3;
  const SPURS = [
    {
      k: 0.35,
      con: 0.0,
      wood: 0.7,
      c: [
        [-1.4, 38, -0.02],
        [-0.7, 58, -0.05],
        [-0.4, 80, -0.075],
        [-0.22, 110, -0.095],
        [-0.1, 150, -0.115],
        [-0.04, 190, -0.16],
      ],
    },
    {
      k: 0.4,
      con: 0.5,
      c: [
        [1.4, 60, -0.02],
        [0.7, 95, -0.05],
        [0.4, 135, -0.07],
        [0.2, 185, -0.09],
        [0.08, 235, -0.11],
        [0.02, 280, -0.16],
      ],
    },
    {
      k: 0.5,
      con: 0.55,
      wood: 0.8,
      c: [
        [-1.4, 110, 0.07],
        [-0.7, 170, 0.025],
        [-0.4, 240, -0.02],
        [-0.2, 310, -0.05],
        [-0.06, 380, -0.07],
        [0.03, 440, -0.14],
      ],
    },
    {
      k: 0.5,
      con: 0.8,
      c: [
        [1.4, 220, 0.04],
        [0.7, 300, 0.02],
        [0.4, 390, -0.005],
        [0.2, 480, -0.03],
        [0.06, 560, -0.055],
        [-0.03, 630, -0.13],
      ],
    },
    {
      k: 0.55,
      con: 0.6,
      c: [
        [-1.4, 300, 0.12],
        [-0.7, 400, 0.08],
        [-0.42, 500, 0.04],
        [-0.22, 600, 0.005],
        [-0.08, 690, -0.025],
        [0.02, 760, -0.12],
      ],
    },
    {
      k: 0.55,
      con: 0.85,
      c: [
        [1.4, 450, 0.07],
        [0.7, 580, 0.06],
        [0.42, 700, 0.04],
        [0.22, 820, 0.015],
        [0.08, 920, -0.01],
        [-0.02, 1000, -0.11],
      ],
    },
    {
      k: 0.55,
      con: 0.55,
      c: [
        [-1.4, 600, 0.16],
        [-0.7, 780, 0.12],
        [-0.4, 960, 0.08],
        [-0.18, 1130, 0.045],
        [-0.02, 1270, 0.02],
        [0.08, 1380, -0.1],
      ],
    },
    {
      k: 0.55,
      con: 0.85,
      c: [
        [1.4, 900, 0.1],
        [0.7, 1150, 0.095],
        [0.42, 1380, 0.075],
        [0.22, 1580, 0.05],
        [0.08, 1740, 0.025],
        [-0.02, 1860, -0.1],
      ],
    },
    {
      k: 0.6,
      con: 0.8,
      c: [
        [-1.4, 1100, 0.19],
        [-0.7, 1400, 0.155],
        [-0.4, 1700, 0.115],
        [-0.16, 1950, 0.08],
        [0.02, 2150, 0.055],
        [0.13, 2300, -0.06],
      ],
    },
    {
      k: 0.6,
      con: 0.8,
      c: [
        [1.4, 1600, 0.12],
        [0.75, 2000, 0.12],
        [0.48, 2300, 0.105],
        [0.28, 2600, 0.075],
        [0.13, 2850, 0.035],
        [0.04, 3050, -0.06],
      ],
    },
  ].map((S, i) => {
    const P = S.c.map(([s, a, e]) => [a, s * a, EY + e * a]);
    const lit = P[P.length - 1][1] > P[0][1];
    let cum = 0;
    const seg = [];
    for (let j = 0; j < P.length - 1; j++) {
      const A = P[j],
        B = P[j + 1],
        da = B[0] - A[0],
        dO = B[1] - A[1],
        L = Math.hypot(da, dO);
      seg.push([A[0], A[1], da / L, dO / L, L, A[2], B[2], cum]);
      cum += L;
    }
    const R = Math.max(...P.map((p) => (p[2] - valley(p[0])) / S.k)) * 1.3 + 10;
    return {
      ...S,
      P,
      seg,
      len: cum,
      lit,
      i,
      seed: i * 2.9 + 1,
      R,
      a0: Math.min(...P.map((p) => p[0])) - R,
      a1: Math.max(...P.map((p) => p[0])) + R,
      o0: Math.min(...P.map((p) => p[1])) - R,
      o1: Math.max(...P.map((p) => p[1])) + R,
    };
  });
  let SPUR = -1,
    SPROF = 0,
    SGUL = 0,
    SFACE = 0;
  const axisO = (a) => 0.00003 * a * a;
  function walls(a, o) {
    const c = o - axisO(Math.max(a, 0)),
      left = c < 0;
    const d = Math.max(a, 100);
    const w = 20 + 0.6 * d;
    const e = Math.abs(c) - w;
    if (e <= 0) return 0;
    const cap = (left ? 0.12 : 0.0) * d - valley(d);
    const rise = (0.6 * e * e) / (e + 0.3 * d);
    return smin(rise, cap, 0.4 * cap + 1) * ss(-100, 200, a);
  }
  function flankW(x, z) {
    const d = huntD(x, z),
      o = huntO(x, z);
    if (d < -30) return 0;
    const dd = Math.max(d, 0),
      wob = (2 + 0.06 * dd) * vn(d * 0.03, 4.4);
    const left = -(3 + 0.16 * dd) + wob;
    return ss(left - 10 - 0.45 * dd, left + 2, o) * ss(-30, 0, d) * (1 - ss(260, 560, d));
  }
  function regional(x, z) {
    const a = vA(x, z),
      o = vO(x, z);
    const base = valley(a);
    SPUR = -1;
    SPROF = 0;
    SGUL = 0;
    SFACE = 0;
    let h = base + walls(a, o);
    let best = 0;
    if (a > 0) {
      for (let i = 0; i < SPURS.length; i++) {
        const S = SPURS[i];
        if (a < S.a0 || a > S.a1 || o < S.o0 || o > S.o1) continue;
        let bd = 1e18,
          bj = 0,
          bt = 0,
          bq = 0;
        for (let j = 0; j < S.seg.length; j++) {
          const G = S.seg[j],
            da = a - G[0],
            dO = o - G[1];
          const t = Math.min(G[4], Math.max(0, da * G[2] + dO * G[3]));
          const ea = da - G[2] * t,
            eo = dO - G[3] * t,
            d2 = ea * ea + eo * eo;
          if (d2 < bd) {
            bd = d2;
            bj = j;
            bt = t;
            bq = ea;
          }
        }
        const G = S.seg[bj],
          f = bt / G[4],
          D = G[0] + G[2] * bt,
          along = G[7] + bt,
          u = along / S.len;
        const W = Math.max(10, D * 0.22);
        let e = Math.sqrt(bd) + W * 0.12 * vn(along / (W * 2), S.seed * 7);
        e = Math.max(0, e);
        const front = bq < 0;
        const nr = S.i < 4 ? 1 - ss(250, 450, D) : 0;
        let crest = G[5] + (G[6] - G[5]) * f + W * 0.05 * vn(along / W + S.seed * 13, S.seed * 5);
        if (nr > 0) {
          const kn = vn(along / (W * 1.1) + S.seed * 31, 2.5),
            kn2 = vn(along / (W * 0.45) + S.seed * 17, 8.5);
          crest += nr * D * (0.011 * (0.35 - Math.abs(kn)) * 1.6 + 0.005 * kn2);
        }
        const rr = (0.03 - 0.018 * nr) * D + 1,
          er = Math.sqrt(e * e + rr * rr) - rr;
        const fall = er * (front ? S.k : S.k * 1.3);
        const fd = er / W;
        let g =
          D > 120
            ? sideGully(
                along / (W * 0.8) + fd * 0.9 + 0.5 * vn(along / (W * 3), S.seed) + (front ? 0 : 40),
                fd,
                S.seed,
              ) * ss(120, 300, D)
            : 0;
        if (nr > 0)
          g = Math.max(
            g,
            nr *
              sideGully(
                along / (W * 0.7) + fd * 0.7 + 0.4 * vn(along / (W * 2), S.seed + 5) + (front ? 0 : 40),
                fd + 0.25,
                S.seed + 3,
              ),
          );
        let v = crest - fall - Math.min(W, 320) * (0.12 + 0.02 * nr) * g;
        if (nr > 0)
          v += nr * (0.25 + 0.004 * D) * (vn(x / 7 + 3, z / 7) + 0.6 * vn(x / 3.1, z / 3.1 + 8)) * ss(0, 0.3, fd);
        const lift = v - base;
        if (lift <= -3) continue;
        if (lift > best) {
          best = lift;
          SPUR = i;
          SPROF = sat(1 - fall / Math.max(5, crest - base));
          SFACE = front ? 1 : -1;
          SGUL = g;
        }
        h = smax(h, v, 1.5 + 0.012 * D);
      }
    }
    const r = Math.sqrt(x * x + z * z),
      amp = ss(8, 60, r);
    h +=
      amp *
      (0.2 * vn(x * 0.06, z * 0.06) +
        0.8 * vn(x * 0.02 + 3, z * 0.02) * ss(40, 150, r) +
        4 * vn(x * 0.005 + 70, z * 0.005 + 9) * ss(200, 600, r));
    if (a < 0) h += -0.8 * ss(0, 15, -a) + 0.1 * Math.max(0, -a - 40) + 200 * ss(200, 2000, -a);
    if (r < 700) {
      const w = flankW(x, z);
      if (w > 0) {
        const b = bench(x, z);
        if (b > h) {
          h += (b - h) * w;
          const d = huntD(x, z),
            br = ss(25, 70, d) * ss(0.02, 0.3, w) * (1 - ss(0.85, 1, w));
          if (br > 0) {
            const q = d / (10 + 0.12 * d);
            h +=
              br *
              (0.5 + 0.016 * d) *
              ((0.4 - Math.abs(vn(q + 7, 3.3))) * 1.5 +
                0.5 * vn(q * 2.3 + 1, w * 2) -
                1.2 * sideGully(q * 0.8 + w * 1.5, 1 - w + 0.3, 5.5));
          }
          if (w > 0.5) {
            SPUR = -1;
            SPROF = 0;
            SGUL = 0;
          }
        }
      }
    }
    if (a > 3 && a < 90 && o > -40 && o < 15) {
      const k = ss(3, 10, a) * (1 - ss(45, 90, a)) * (1 - ss(0, 12, o));
      const q = (o + 9 + 0.12 * a + 2 * vn(a / 12, 5.5)) / (5 + 0.15 * a);
      h += k * (0.035 * Math.min(a, 40) * Math.exp(-q * q) + 0.012 * Math.min(a, 40) * vn(o / 7 + 3, a / 10 + 8));
    }
    if (a > 100 && a < 270 && o > 0 && o < 60)
      h +=
        ss(100, 150, a) *
        (1 - ss(210, 270, a)) *
        ss(0, 12, o) *
        (1 - ss(36, 52, o)) *
        (1.3 * Math.sin(((o - 8) / 34) * 6.2832));
    return h;
  }
  function height(x, z) {
    const sd = stageDist(x, z);
    if (sd <= 0) return stage(x, z);
    const r = Math.sqrt(x * x + z * z);
    let h = regional(x, z);
    if (r < 80) h += -0.045 * x * (1 - ss(10, 70, r)) * (1 - flankW(x, z));
    if (vA(x, z) > 1300) {
      const c = mount(x, z);
      if (c > 0) {
        const add = Math.max(h, valley(vA(x, z)) + c),
          top = smax(h, c + 60, 80);
        h = add + (top - add) * ss(100, 500, c);
      }
    }
    const along = x * SUN_X + z * SUN_Z;
    if (along > 8) {
      const across = Math.abs(x * -SUN_Z + z * SUN_X + 3);
      const w = (1 - ss(20 + along * 0.12, 60 + along * 0.35, across)) * ss(8, 30, along);
      if (w > 0) {
        const cap = 0.3 + along * 0.075;
        if (h > cap) h += (cap + (h - cap) * 0.06 - h) * w;
      }
    }
    const m = ss(0, 6, sd);
    let y = m < 1 ? stage(x, z) + (h - stage(x, z)) * m : h;
    if (r < 40) {
      const k = ss(0.5, 4, sd) * benchW(x, z) * ss(2, 6, huntD(x, z));
      if (k > 0) y += k * (0.1 * Math.max(0, vn(x * 0.28 + 5, z * 0.4) + 0.1) + 0.03 * vn(x * 0.8, z * 0.8 + 3));
      const c = calmAt(x, z);
      if (c > 0) y += (stage(x, z) - y) * c * 0.8;
    }
    return y;
  }
  function rock(x, z) {
    if (vA(x, z) > 1500) {
      const c = mount(x, z);
      if (c > 400)
        return (
          sat(0.12 + 0.3 * ss(600, 1400, c) + 0.5 * RIB + 0.45 * BAND + 0.35 * fbm(x / 220, z / 220, 2) - 0.6 * GUL) *
          0.8
        );
    }
    return 0;
  }
  const KNOTS = [
    [176, 13, 8, 1],
    [170, 25, 8, 1],
    [190, 19, 7, 0.8],
  ];
  function cover(x, z) {
    const r = Math.sqrt(x * x + z * z);
    const a = vA(x, z),
      o = vO(x, z);
    const c1 = vn(x * 0.012 + 100, z * 0.012 + 60),
      c2 = vn(x * 0.05 + 13, z * 0.05 + 90);
    let brush = 0.5 * ss(0.2, 0.7, vn(x * 0.16 + 200, z * 0.16 + 30) + 0.3 * c2);
    let dead = 0.25 * sat(0.3 + vn(x * 0.03 + 77, z * 0.03 + 5));
    let wood = 0,
      con = 0,
      sapling = 0;
    const h = regional(x, z),
      base = valley(a),
      up = h - base;
    const sc = 40 + r * 0.12;
    const st = vn(x / sc + c1 + 400, z / (sc * 1.5) + 50) + 0.35 * vn(x / (sc * 0.4) + 9, z / (sc * 0.4));
    if (a > 0) {
      const d = Math.max(a, 60);
      const onFlank = ss(0.012 * d, 0.04 * d, up + st * 0.02 * d);
      const copse = ss(0.3, 0.45, vn(x / (sc * 0.7) + 31, z / (sc * 1.1) + 17)) * ss(150, 300, a);
      const gr = vn(x / (sc * 0.9) + 211, z / (sc * 0.6) + 17) + 0.45 * vn(x / (sc * 0.35) + 3, z / (sc * 0.35) + 91);
      wood = Math.max(onFlank * ss(-0.12, 0.02, gr + 0.3 * st), copse * 0.9);
      con = 0.3 + 0.4 * ss(-0.2, 0.2, vn(x / (sc * 1.5) + 300, z / (sc * 1.5) + 11));
      if (SPUR >= 0) {
        con = sat(SPURS[SPUR].con + 0.4 * vn(x / (sc * 0.8) + 77, z / (sc * 0.8)) + 0.2 * SGUL);
        wood *= 1 - 0.8 * ss(0.35, 0.6, SGUL + 0.1 * c2) * ss(200, 400, a);
        if (SPURS[SPUR].wood != null) wood *= SPURS[SPUR].wood;
      }
      con *= ss(60, 140, a);
      const s = Math.abs(o / Math.max(a, 1) - 0.0) + 0.03 * c1;
      const open = (1 - ss(0.4, 0.4 + 0.12, s)) * (1 - ss(450, 600, a));
      if (open > 0) wood *= 1 - open * ss(-4, 2, h + 20 - (EY + 0.0 * a + 0.2 * Math.max(0, s - 0.15) * a));
      wood *= ss(60, 60 + 25, a + 10 * c1);
    } else {
      wood = 0.8 * ss(-0.4, -0.2, st) * ss(45, 70, r);
      con = 0.2 * ss(100, 200, r);
    }
    if (r < 450) {
      const w = woodAt(x, z),
        bw = flankW(x, z);
      wood *= 1 - bw * (1 - ss(250, 400, r));
      if (bw > 0.05 && w < 0.5) {
        const d = huntD(x, z);
        wood = Math.max(
          wood,
          0.7 *
            ss(50, 90, d) *
            ss(-0.3, 0.2, c1 + c2 * 0.5) *
            (1 - ss(0, 6, h + 18 - (EY + 0.02 * d + 0.25 * Math.max(0, o / Math.max(a, 1) - 0.2) * a))),
        );
        con *= 0.3;
      }
      if (w > 0) {
        const d = huntD(x, z);
        const gap = 0.55 + 0.45 * ss(-0.5, 0.1, vn(x / 13 + 5, z / 13 + 8));
        const gp = 0;
        wood = Math.max(wood, w * gap * 0.8 * ss(75, 75 + 40, d) * (1 - gp * (1 - ss(100, 140, d))));
        con = con * (1 - w) + w * 0.25 * ss(180, 300, d);
        brush =
          Math.max(brush * 0.6, w * (0.15 + 0.45 * ss(0.0, 0.6, vn(x * 0.2 + 40, z * 0.2)))) *
          (1 - 0.8 * ss(30, 60, d));
        sapling = w * 0.15 * ss(80, 120, d) * ss(-0.2, 0.5, vn(x * 0.12, z * 0.12 + 50));
        dead = 0.2 * w;
      }
    }
    if (a > 5 && a < 60 && o > -30 && o < 4)
      brush = Math.max(brush, 0.5 * ss(5, 9, a) * (1 - ss(40, 60, a)) * ss(0.0, 0.3, vn(x / 5 + 21, z / 5 + 7)));
    if (a > 30 && a < 280) {
      const fw = flankW(x, z);
      const sh = SPUR === 0 || SPUR === 1 || (fw > 0.1 && fw < 0.97) ? 1 - ss(230, 280, a) : 0;
      if (sh > 0) {
        const p = ss(0.05, 0.35, vn(x / 9 + 51, z / 9 + 13) + 0.4 * vn(x / 23, z / 23 + 4));
        brush = Math.max(brush, 0.5 * sh * ss(-0.1, 0.2, vn(x / 9 + 51, z / 9 + 13) + 0.4 * vn(x / 23, z / 23 + 4)));
      }
      for (let i = 0; i < KNOTS.length; i++) {
        const K = KNOTS[i],
          da = a - K[0],
          dO = o - K[1];
        if (da > 40 || da < -40 || dO > 40 || dO < -40) continue;
        const q = Math.sqrt(da * da * 0.6 + dO * dO) / K[2] + 0.25 * vn(x / 6 + i * 7, z / 6);
        if (q < 1.2) {
          const k = (1 - ss(0.8, 1.2, q)) * ss(158, 164, r);
          wood = Math.max(wood, k);
          con += (K[3] - con) * k;
        }
      }
    }
    let birch = wood * (1 - 0.8 * con),
      spruce = wood * con;
    if (a > 1300) {
      const c = mount(x, z);
      if (c > 50) {
        const mx = x - massif.x,
          mz = z - massif.z,
          along = mx * MC + mz * MS,
          deep = -mx * MS + mz * MC;
        const tongue = vn(along / 130 + 0.8 * vn(deep / 400, 3.3), deep / 700) + 0.4 * vn(along / 55 + 9, deep / 300);
        const q = c + 90 * tongue + 120 * GUL - 30 * RIB + 100 * BAND + 30 * c2;
        const tl = 1 - ss(260, 330, q),
          tc = 1 - ss(400, 470, q);
        birch *= tl * (1 - 0.6 * ss(200, 350, c));
        spruce = Math.max(spruce * tc, 1.0 * ss(120, 260, c) * tc);
        const lane = ss(-0.1, 0.15, -tongue + 0.35 * (1 - ss(150, 350, c)) - 0.5 * GUL);
        spruce *= lane;
        birch *= lane;
        dead *= tl;
        brush *= tl;
      }
    }
    const along = x * SUN_X + z * SUN_Z;
    if (along > -12 && along < 500) {
      const across = x * -SUN_Z + z * SUN_X;
      spruce *= 1 - (1 - ss(25, 45 + along * 0.1, Math.abs(across))) * (1 - ss(300, 500, along));
    }
    if (r < 70) {
      const rd = routeD(x, z);
      birch *= ss(4, 7, rd);
      dead *= ss(4, 8, rd);
      brush *= 0.5 + 0.5 * ss(0, -6, z);
      for (let i = 0; i < clumps.length; i++) {
        const C = clumps[i];
        if (Math.abs(x - C[0]) > 3 || Math.abs(z - C[1]) > 3) continue;
        const q = Math.hypot(x - C[0], z - C[1]);
        if (q < C[2] * 1.6) brush = Math.max(brush, 1 - ss(C[2] * 0.6, C[2] * 1.6, q));
      }
      brush *= ss(1.0, 1.8, rd) * (1 - calmAt(x, z));
    }
    return { birch, spruce, pine: 0, brush, dead, sapling };
  }
  function keep(x, z) {
    const d = huntD(x, z),
      o = huntO(x, z);
    if (d > 900) return 0;
    const behind = 1 - ss(-6, 4, d);
    if (behind >= 1) return 1;
    const t = Math.max(d + HD, 1),
      s = o / t;
    const lo = -0.24 + 0.1 * ss(150, 260, d),
      soft = 0.12 + 0.1 * ss(150, 400, d);
    let w = ss(lo - soft, lo, s) * (1 - ss(560, 900, d));
    return Math.max(w, behind);
  }
  return {
    keep,
    massif,
    height: (x, z) => {
      const w = keep(x, z);
      if (w >= 1) return OLD.height(x, z);
      const h = height(x, z);
      return w <= 0 ? h : h + (OLD.height(x, z) - h) * w;
    },
    rock: (x, z) => (keep(x, z) > 0.5 ? OLD.rock(x, z) : rock(x, z)),
    cover: (x, z) => {
      const w = keep(x, z);
      if (w >= 1) return OLD.cover(x, z);
      const c = cover(x, z);
      if (w <= 0) return c;
      const o = OLD.cover(x, z),
        r = { ...c };
      for (const k in r) r[k] = c[k] + ((o[k] || 0) - c[k]) * w;
      return r;
    },
  };
})({ height, rock, cover: dress1_cover });
const { massif: fix3_massif, height: fix3_height, rock: fix3_rock, cover: fix3_cover } = FIX3;
export { fix3_massif as massif, fix3_height as height, fix3_rock as rock, fix3_cover as cover };

for (let i = dress1_heroes.length - 1; i >= 0; i--)
  if (dress1_heroes[i].note === 'Birch on the shoulder of the valley.') dress1_heroes.splice(i, 1);
for (const h of dress1_heroes) if (h.kind === 'massif') Object.assign(h, { x: fix3_massif.x, z: fix3_massif.z });
dress1_heroes.push(
  ...[
    [14, -24, 17, 'mature2'],
    [22, -29, 18, 'mature4'],
  ].map(([a, o, h, m]) => vp(a, o, h, m, 'Birch at the left edge of the glade.')),
);
for (const [a, o, h] of [
  [12, -13.1, 1.6],
  [12.6, -12.3, 1.4],
  [14.5, -8.0, 1.5],
  [72.5, -35, 3.7],
  [69.5, -32.7, 5.5],
  [67.6, -29.8, 6.6],
  [99.7, -26.7, 7.4],
  [92.7, -23.4, 6.7],
  [92.4, -20.9, 7],
  [118.7, -21.2, 7.6],
  [124.6, -17.1, 7.1],
  [167, 11.9, 8],
  [173.4, 17.7, 6.4],
  [173.9, 23, 5.4],
  [155.9, 21.5, 5.4],
  [154.6, 26.8, 8],
]) {
  const [x, z] = vW(a, o),
    m = h < 3.6 ? 'sapling1' : h < 6.5 ? 'sapling2' : 'pole3';
  dress1_heroes.push({
    kind: h < 6.5 ? 'birch-sapling' : 'birch',
    owner: 'trees',
    x: +x.toFixed(2),
    z: +z.toFixed(2),
    size: h,
    rot: +((a * 0.7 + o + 90) % 6.28).toFixed(2),
    clear: 0.5,
    model: m,
    note: 'Young birch on the near shoulder.',
  });
}

function wideCam7(at, b, dist, eye, feet, fx, sky, ride) {
  let top = 0;
  for (let i = -4; i <= 4; i++)
    for (let j = -4; j <= 4; j++) top = Math.max(top, fix3_height(fix3_massif.x + i * 60, fix3_massif.z + j * 60));
  const e0 = -Math.atan2(eye, dist),
    e1 = Math.atan2(top - eye, Math.hypot(fix3_massif.x, fix3_massif.z) + dist);
  let ty = Math.tan((e1 - e0) / 2) / (1 - feet - sky);
  for (let k = 0; k < 6; k++) {
    const p = e0 - Math.atan((2 * feet - 1) * ty);
    ty = Math.tan(e1 - p) / (1 - 2 * sky);
  }
  return {
    pivot: at,
    bearing: b,
    dist,
    eye,
    w: +((ty * dist * 32) / 9).toFixed(2),
    feet,
    x: fx,
    fStop: 11,
    holdAt: 40,
    ease: 0.3,
    ...ride,
  };
}
meta.direct = {
  ...meta.direct,
  establish: wideCam7([-5.9, -1.2], -12, 14.5, 2.5, 0.1, 0.57, 0.06, {
    truck: 2.3,
    dolly: 0.4,
    lift: 0.1,
    holdAt: 150,
    ease: 0.2,
  }),
  exit: wideCam7([-3.5, -2.3], -16, 10.8, 1.85, 0.16, 0.66, 0.05, {
    truck: -2.2,
    dolly: 1.4,
    lift: 0.1,
    holdAt: 100,
    ease: 0.2,
  }),
};
for (const s of shots) {
  if (s.id !== 'establish' && s.id !== 'exit') continue;
  const D = meta.direct[s.id];
  Object.assign(s, cam(D.pivot, -D.bearing, D.dist, D.eye, D.w, (D.x ?? 0.5) - 0.5, (D.feet ?? 0.2) - 0.5));
}

meta.options = {
  ...(meta.options || {}),
  light: { ...(meta.options?.light || {}), alp: { ...(meta.options?.light?.alp || {}), force: 0.55 } },
};

meta.options = {
  ...(meta.options || {}),
  events: [
    { id: 'shed', kind: 'arch', seed: 1, unseen: [14.433, 1e9] },
    {
      id: 'brush',
      kind: 'brush',
      seed: 2,
      t: 16.6,
      unseen: [3.367, 14.433],
      height: 0.42,
      whip: 0,
      spread: 0.25,
      stems: 10,
      blades: 14,
      thick: 1.1,
      stand: 0.2,
    },
  ],
};

[
  ['establish', -8.3, -1.8, 1.3],
  ['establish', -8.7, -3.6, 1.5],
  ['establish', -7.9, -0.1, 1.2],
  ['establish', -7.5, 1.7, 1],
  ['establish', -7.5, -1.6, 1.3],
  ['establish', -6.7, -1.4, 1.3],
  ['establish', -7.0, -3.2, 1.5],
  ['establish', -6.4, 0.4, 1.2],
  ['establish', -6.1, 2.1, 1],
  ['establish', -5.9, -1.2, 1.3],
  ['establish', -5.2, -1.0, 1.3],
  ['establish', -5.4, -2.8, 1.5],
  ['establish', -4.9, 0.7, 1.2],
  ['establish', -4.7, 2.5, 1],
  ['establish', -4.4, -0.8, 1.3],
  ['establish', -3.6, -0.6, 1.3],
  ['establish', -3.7, -2.4, 1.5],
  ['establish', -3.4, 1.2, 1.2],
  ['establish', -3.3, 3.0, 1],
  ['exit', -0.9, 0.3, 1.3],
  ['exit', -1.1, -1.5, 1.5],
  ['exit', -0.6, 2.1, 1.2],
  ['exit', -0.3, 3.9, 1],
  ['exit', -1.5, -0.3, 1.3],
  ['exit', -2.2, -1.1, 1.3],
  ['exit', -2.5, -2.9, 1.5],
  ['exit', -1.8, 0.6, 1.2],
  ['exit', -1.5, 2.4, 1],
  ['exit', -2.9, -1.8, 1.3],
  ['exit', -3.7, -2.4, 1.3],
  ['exit', -4.0, -4.2, 1.5],
  ['exit', -3.3, -0.6, 1.2],
  ['exit', -2.9, 1.1, 1],
  ['exit', -4.4, -3.0, 1.3],
  ['exit', -5.2, -3.6, 1.3],
  ['exit', -5.6, -5.3, 1.5],
  ['exit', -4.7, -1.9, 1.2],
  ['exit', -4.3, -0.1, 1],
].forEach(([shot, x, z, r], i) =>
  dress1_eventSites.push({ id: 'calm-cam-' + i, kind: 'calm', shot, x, z, r, note: 'Open snow around the fox.' }),
);

Object.assign(meta.cameraEdit.stalk, { w: 4.2, eye: 0.75, floor: 0.2 });
Object.assign(meta.direct.stalk, { bearing: -1, w: 4.2, eye: 0.75, feet: 0.2 });
{
  const D = meta.direct.stalk,
    s = shots.find((q) => q.id === 'stalk');
  Object.assign(s, cam(D.pivot, -D.bearing, D.dist, D.eye, D.w, (D.x ?? 0.5) - 0.5, (D.feet ?? 0.2) - 0.5));
  for (let i = dress1_heroes.length - 1; i >= 0; i--) {
    const h = dress1_heroes[i];
    if (h.form === 'stump' || (h.model === 'sapling2' && Math.abs(h.size - 3.2) < 0.01)) dress1_heroes.splice(i, 1);
  }
}
