import { hash2, vnoise, fbm, clamp, sat, lerp, sstep } from '../trees/util.js';

const AX = -0.42,
  AZ = -0.9075;
const along = (x, z) => x * AX + z * AZ,
  across = (x, z) => -x * AZ + z * AX;
const n1 = (x, z, s) => vnoise(x, z, s) * 2 - 1;

export const TRACKS = [
  {
    kind: 'slide',
    w0: 40,
    w1: 100,
    pts: [
      [-985, -2140],
      [-991, -2072],
      [-1002, -1993],
      [-1018, -1915],
      [-1042, -1839],
      [-1067, -1763],
      [-1062, -1700],
    ],
  },
  {
    kind: 'slide',
    w0: 16,
    w1: 36,
    pts: [
      [-240, -1250],
      [-237, -1160],
      [-245, -1080],
      [-254, -1001],
      [-251, -921],
      [-290, -875],
    ],
  },
  {
    kind: 'slide',
    w0: 14,
    w1: 26,
    pts: [
      [-125, -1275],
      [-142, -1204],
      [-158, -1128],
      [-205, -1063],
      [-240, -1005],
    ],
  },
  {
    kind: 'rock',
    w0: 10,
    w1: 13,
    pts: [
      [-320, -1136],
      [-271, -1110],
      [-235, -1095],
      [-202, -1078],
      [-160, -1052],
    ],
  },
  {
    kind: 'slide',
    w0: 12,
    w1: 28,
    pts: [
      [-300, -1230],
      [-330, -1180],
      [-365, -1140],
      [-410, -1120],
    ],
  },
  {
    kind: 'gully',
    w0: 24,
    w1: 40,
    pts: [
      [-470, -800],
      [-440, -745],
      [-410, -700],
      [-380, -672],
      [-358, -633],
      [-330, -595],
      [-300, -554],
      [-285, -513],
      [-250, -480],
    ],
  },
  {
    kind: 'bench',
    w0: 16,
    w1: 22,
    pts: [
      [-640, -990],
      [-600, -950],
      [-565, -905],
      [-540, -870],
    ],
  },
  {
    kind: 'bench',
    w0: 45,
    w1: 60,
    pts: [
      [-960, -1500],
      [-900, -1560],
      [-850, -1610],
      [-790, -1650],
      [-720, -1690],
    ],
  },
  {
    kind: 'slide',
    w0: 25,
    w1: 55,
    pts: [
      [-1110, -1265],
      [-1060, -1280],
      [-1033, -1283],
      [-973, -1282],
      [-914, -1274],
      [-870, -1285],
    ],
  },
  {
    kind: 'rock',
    w0: 18,
    w1: 26,
    pts: [
      [-1330, -1640],
      [-1280, -1690],
      [-1230, -1730],
      [-1170, -1760],
    ],
  },
  {
    kind: 'slide',
    w0: 22,
    w1: 50,
    pts: [
      [-1340, -1822],
      [-1268, -1791],
      [-1206, -1754],
      [-1150, -1725],
    ],
  },
  {
    kind: 'slide',
    w0: 20,
    w1: 45,
    pts: [
      [-820, -2255],
      [-776, -2191],
      [-730, -2136],
      [-700, -2090],
    ],
  },
];

export const OPENINGS = TRACKS.filter((t) => t.kind === 'bench').map((t) => {
  const a = t.pts[0],
    b = t.pts[t.pts.length - 1];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, t.w1];
});
for (const T of TRACKS) {
  T.len = [0];
  for (let i = 1; i < T.pts.length; i++)
    T.len.push(T.len[i - 1] + Math.hypot(T.pts[i][0] - T.pts[i - 1][0], T.pts[i][1] - T.pts[i - 1][1]));
  const m = Math.max(T.w0, T.w1) * 2 + 130;
  T.box = [
    Math.min(...T.pts.map((p) => p[0])) - m,
    Math.max(...T.pts.map((p) => p[0])) + m,
    Math.min(...T.pts.map((p) => p[1])) - m,
    Math.max(...T.pts.map((p) => p[1])) + m,
  ];
}

const HIT = { T: null, dist: 1e4, u: 0, w: 30 };
function nearest(x, z, downhill = false) {
  HIT.T = null;
  HIT.dist = 1e4;
  HIT.u = 0;
  HIT.w = 30;
  for (const T of TRACKS) {
    if (x < T.box[0] || x > T.box[1] || z < T.box[2] || z > T.box[3]) continue;
    const down = T.kind === 'slide' || T.kind === 'gully';
    if (downhill && !down) continue;
    let best = 1e18,
      s = 0;
    for (let i = 0; i < T.pts.length - 1; i++) {
      const a = T.pts[i],
        b = T.pts[i + 1],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        l2 = dx * dx + dz * dz;
      const t = sat(((x - a[0]) * dx + (z - a[1]) * dz) / l2),
        ex = x - a[0] - dx * t,
        ez = z - a[1] - dz * t,
        e = ex * ex + ez * ez;
      if (e < best) {
        best = e;
        s = T.len[i] + Math.sqrt(l2) * t;
      }
    }
    const u = s / T.len[T.len.length - 1],
      wv = 0.8 + 0.4 * vnoise(s / (T.w1 * 1.6), T.w0 + T.pts[0][0], 911);
    let w;
    if (T.kind === 'slide') w = lerp(T.w0, T.w1, u * u) * (1 + 0.7 * (1 - sstep(0, 0.25, u))) * wv;
    else if (T.kind === 'gully') w = lerp(T.w0, T.w1, u) * wv * lerp(0.5, 1, sstep(0, 0.2, u));
    else w = lerp(T.w0, T.w1, u) * wv * (0.25 + 0.75 * Math.sin(Math.PI * clamp(u, 0.02, 0.98)) ** 0.6);
    const d = Math.sqrt(best) - w;
    if (d < HIT.dist) {
      HIT.T = T;
      HIT.dist = d;
      HIT.u = u;
      HIT.w = Math.max(T.w0, T.w1);
    }
  }
  return HIT;
}
export function forestFeature(x, z) {
  const h = nearest(x, z);
  return h.T ? { kind: h.T.kind, dist: h.dist, u: h.u } : null;
}
export function forestTrack(x, z) {
  return 1 - sstep(-6, 6, nearest(x, z, true).dist);
}

export function forestLine(x, z) {
  const ac = across(x, z),
    al = along(x, z);
  return 270 + 60 * n1(x / 700, z / 700, 921) + 45 * n1(ac / 160, al / 500, 922) + 30 * n1(ac / 50, al / 200, 923);
}

export function forestApron(x, z, y) {
  const r = Math.hypot((x + 1150) / 330, (z + 2130) / 330);
  if (r > 1.3) return 0;
  const ac = across(x, z),
    al = along(x, z);
  const f = n1(ac / 70, al / 400, 981),
    g = n1(ac / 28, al / 160, 982);
  const line = 185 + 22 * n1(x / 160, z / 160, 983) + 14 * g + 50 * sstep(0.45, 0.85, f);
  return (1 - sstep(0.85, 1.3, r)) * sstep(line - 8, line + 14, y);
}

function rag(x, z) {
  const ac = across(x, z),
    al = along(x, z);
  return 22 * n1(ac / 60, al / 200, 931) + 16 * n1(ac / 26, al / 110, 932) + 9 * n1(ac / 12, al / 45, 933);
}

function fray(x, z, w) {
  const s = clamp(w / 40, 0.55, 1.6);
  return (
    s *
    (13 * n1(x / (45 * s), z / (70 * s), 935) + 9 * n1(x / (18 * s), z / (30 * s), 936) + 5 * n1(x / 8, z / 12, 937))
  );
}

export function forestStray(x, z, y, slope = 0.4) {
  const d = Math.hypot(x, z);
  if (d < 150 || d > 3000 || slope > 1.2) return 0;
  const below = forestLine(x, z) - y;
  if (below < -60) return 0;
  const h = nearest(x, z),
    e = h.dist,
    w = h.w,
    k = h.T ? h.T.kind : '';
  const near = sstep(-Math.max(30, w * 1.3), 0, e);
  const g = vnoise(x / 30, z / 45, 971);
  const hold = k === 'rock' ? 0.15 : k === 'slide' ? 0.6 : k === 'gully' ? 0.8 : 1;
  return sat(
    (0.25 + 0.75 * near) *
      sstep(0.42, 0.75, g) *
      (e < 0 ? hold : 1) *
      sstep(0, 80, below) *
      (1 - 0.8 * forestApron(x, z, y)),
  );
}

export function forestCover(x, z, y, slope = 0.4) {
  const d = Math.hypot(x, z);
  if (d < 70 || d > 3400) return 0;
  const ac = across(x, z),
    al = along(x, z),
    r = rag(x, z);
  let c = sstep(85, 150, d + r * 1.5) * (1 - sstep(3000, 3350, d + r * 4));
  if (c <= 0) return 0;
  const below = forestLine(x, z) - y;
  c *= sstep(-30, 50, below + r * 1.5);
  if (c <= 0) return 0;
  c *= 1 - forestApron(x, z, y);
  if (c <= 0) return 0;
  const lim = lerp(1.7, 1.2, sstep(80, 280, y));
  c *= 1 - sstep(lim - 0.25, lim + 0.2, slope + r * 0.012);
  if (c <= 0) return 0;
  const h = nearest(x, z);
  if (h.T) {
    const s = clamp(h.w / 40, 0.55, 1.6),
      soft = (h.T.kind === 'rock' ? 6 : 20) * s;
    c *= sstep(-soft, soft * 1.3, h.dist + fray(x, z, h.w) * (h.T.kind === 'rock' ? 0.6 : 1));
    if (c <= 0) return 0;
  }
  const far = sstep(900, 1300, d);
  if (far > 0) {
    const wu = n1(ac / 400, al / 600, 941) * 0.6;
    const g = fbm(ac / 220 + wu, al / 700 - wu, 2, 942);
    c *= lerp(1, sstep(0.28, 0.34, g + r * 0.0016), far);
  }
  return sat(c);
}

const MASS = { age: 1, tone: 0.5, snow: 0.5, lift: 0.5, edge: 50, id: 0, ox: 0, oz: 0 };
function cell(x, z, s, seed, o) {
  const wx = x + s * 0.3 * n1(x / (s * 1.1), z / (s * 1.1), seed),
    wz = z + s * 0.3 * n1(x / (s * 1.1), z / (s * 1.1), seed + 1);
  const fx = (across(wx, wz) + 8 * n1(x / 25, z / 25, seed + 2)) / s,
    fz = along(wx, wz) / (s * 1.5),
    ci = Math.floor(fx),
    cj = Math.floor(fz);
  let b1 = 9,
    b2 = 9,
    bi = 0,
    bj = 0,
    ox = 0,
    oz = 0;
  for (let j = cj - 1; j <= cj + 1; j++)
    for (let i = ci - 1; i <= ci + 1; i++) {
      const dx = i + 0.15 + 0.7 * hash2(i, j, seed + 3) - fx,
        dz = j + 0.15 + 0.7 * hash2(i, j, seed + 4) - fz,
        q = dx * dx + dz * dz;
      if (q < b1) {
        b2 = b1;
        b1 = q;
        bi = i;
        bj = j;
        ox = -dx;
        oz = -dz;
      } else if (q < b2) b2 = q;
    }
  const a = hash2(bi, bj, seed + 5);
  o.age = a < 0.18 ? 0.08 + a * 0.5 : a < 0.32 ? 0.55 + (a - 0.18) : 0.88 + (a - 0.32) * 0.17;
  o.ox = (-ox * AZ + oz * AX) * 1.6;
  o.oz = (ox * AX + oz * AZ) * 1.6;
  o.tone = hash2(bi, bj, seed + 6);
  o.snow = hash2(bi, bj, seed + 7);
  o.lift = hash2(bi, bj, seed + 8);
  o.edge = (Math.sqrt(b2) - Math.sqrt(b1)) * s * 0.5;
  o.id = hash2(bi, bj, seed + 9);
  return o;
}

export const STANDS = [
  [-370, -420, 95, 1.0, 0.3, 0.3, 0.9],
  [-290, -450, 70, 0.12, 0.75, 0.7, 0.2],
  [-440, -610, 85, 1.0, 0.6, 0.7, 0.8],
  [-310, -660, 65, 0.12, 0.7, 0.5, 0.2],
  [-390, -810, 90, 1.0, 0.2, 0.15, 1.0],
  [-520, -800, 100, 0.95, 0.7, 0.85, 0.6],
  [-400, -980, 100, 0.95, 0.55, 0.6, 0.8],
  [-320, -880, 70, 0.2, 0.8, 0.5, 0.3],
  [-560, -640, 90, 0.6, 0.5, 0.5, 0.5],
];
export function forestMass(x, z, o = MASS) {
  if (x < -200 && x > -700 && z < -300 && z > -1100) {
    const wx = x + 22 * n1(x / 60, z / 60, 995) + 8 * n1(x / 20, z / 20, 996),
      wz = z + 22 * n1(x / 60, z / 60, 997);
    let b1 = 9,
      b2 = 9,
      bi = -1;
    for (let i = 0; i < STANDS.length; i++) {
      const S = STANDS[i],
        q = Math.hypot(wx - S[0], (wz - S[1]) * 0.8) / S[2];
      if (q < b1) {
        b2 = b1;
        b1 = q;
        bi = i;
      } else if (q < b2) b2 = q;
    }
    if (b1 < 1.15) {
      const S = STANDS[bi];
      o.age = S[3];
      o.tone = S[4];
      o.snow = S[5];
      o.lift = S[6];
      o.edge = Math.min(b2 - b1, 1.15 - b1) * S[2] * 0.6;
      o.id = hash2(bi, 3, 998);
      o.ox = (wx - S[0]) / S[2];
      o.oz = (wz - S[1]) / S[2];
      return o;
    }
  }
  const d = Math.hypot(x, z) + 60 * n1(x / 150, z / 150, 990);
  return d < 1150 ? cell(x, z, 110, 1000, o) : cell(x, z, 220, 1100, o);
}

export function forestBank(x, z) {
  if (x < -560 || x > -150 || z < -860 || z > -380) return 0;
  const d = Math.hypot(x, z),
    ux = x / d,
    uz = z / d;
  let k = 0;
  for (const s of [30, 70, 120, 170]) {
    const h = nearest(x + ux * s, z + uz * s, true);
    if (h.T && h.T.kind === 'gully') k = Math.max(k, (1 - sstep(0, 30, h.dist)) * (1 - sstep(120, 200, s)));
  }
  return k;
}

export function forestAge(x, z, y = 0) {
  const d = Math.hypot(x, z),
    r = rag(x, z);
  let a = forestMass(x, z).age;
  const h = nearest(x, z);
  if (h.T) a = Math.min(a, lerp(0.3, 1, sstep(-5, 25, h.dist + r * 0.4)));
  a = Math.min(a, lerp(1, 0.1, forestBank(x, z)));
  a = Math.min(a, lerp(1, 0.3, forestApron(x, z, y + 30)));
  a *= 1 - 0.6 * sstep(120, -20, forestLine(x, z) - y);
  a *= lerp(0.3, 1, sstep(110, 260, d + r * 2));
  return sat(a);
}

export function forestTone(x, z) {
  const ac = across(x, z),
    al = along(x, z);
  return clamp(0.8 * forestMass(x, z).tone + 0.2 * sat((fbm(ac / 400, al / 600, 2, 966) - 0.5) * 2.5 + 0.5), 0, 1);
}
