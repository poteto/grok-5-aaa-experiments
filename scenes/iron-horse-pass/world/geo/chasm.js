//
//
//
//
//

import { deepen } from '../../parts/terrain/scarp4/scarp-alt-river.js';

export const CHASM = {
  on: true,
  s0: -50,
  s1: 204,
  riverS: 26,
  half: 16,
  waterY: -102,
  //
  span: [-2, 54, 8],
  //
  towerW: [-14, -2, -56, 13],
  towerE: [54, 67, -60, 13],
  //
  spring: -40,
  //
  span2: [112, 142, 5],
  //
  profile: [
    [-70, -0.6],
    [-53, -0.6],
    [-52, -3.2],
    [-48.5, -3.2],
    [-45, -10],
    [-41, -14],
    [-38, -22],
    [-33, -27],
    [-30, -35],
    [-25, -40],
    [-22, -47],
    [-18, -51],
    [-16, -56],
    [-1, -56],
    [0.5, -80],
    [2.5, -96],
    [5, -101],
    [9.5, -102],
    [13, -105],
    [39, -105],
    [42.5, -102],
    [47, -101],
    [49.5, -96],
    [51.5, -82],
    [53, -60],
    [68, -60],
    [74, -59],
    [82, -58],
    [88, -55],
    [98, -54],
    [104, -52],
    [111, -51],
    [115, -57],
    [121, -63],
    [127, -65],
    [133, -62],
    [139, -55],
    [143, -48],
    [150, -46],
    [158, -42],
    [166, -39],
    [174, -33],
    [182, -28],
    [190, -20],
    [196, -12],
    [200, -6],
    [202.5, -3.2],
    [206, -3.2],
    [207, -0.6],
    [218, -0.6],
  ],
  //
  falls: [
    { name: 'great', z0: -44, z1: -38, y0: -70, y1: -101.6, half: 19, skew: 0.22, bow: 0.018 },
    { name: 'lower', z0: 70, z1: 73.5, y0: -103, y1: -110.5, half: 18, skew: -0.3, bow: 0.015 },
  ],
  //
  level: [
    [-225, -67.92],
    [-200, -68.1],
    [-176, -69.2],
    [-120, -69.4],
    [-100, -69.8],
    [-44, -70],
    [-38, -101.6],
    [0, -102],
    [70, -103],
    [73.5, -110.5],
    [115, -111],
    [140, -113.5],
    [190, -114.2],
    [215, -117],
    [270, -118.5],
    [340, -122.5],
  ],
  //
  width: [
    [-300, 14],
    [-230, 16],
    [-190, 14],
    [-150, 19],
    [-100, 20],
    [-56, 19.5],
    [-44, 19],
    [-34, 25],
    [-20, 22],
    [-6, 19],
    [6, 19],
    [30, 25],
    [58, 21],
    [70, 18],
    [82, 24],
    [105, 21],
    [120, 13],
    [155, 18],
    [195, 13],
    [235, 17],
    [340, 14],
  ],
  //
  path: [
    [-300, -60],
    [-225, -59],
    [-180, -48],
    [-140, -30],
    [-110, -16],
    [-80, -6],
    [-50, 0],
    [0, 0],
    [30, 2],
    [65, 8],
    [110, 14],
    [160, 16],
    [220, 18],
    [320, 36],
  ],
  //
  runs: [
    [-200, 24, 0.3, 0.4],
    [-122, 22, -0.25, -0.35],
    [115, 25, 0.3, 0.4],
    [190, 25, -0.35, -0.4],
  ],
  //
  rocks: [
    [-198, -0.5, 3.6, 1.7],
    [-193, -0.3, 1.8, 0.8],
    [-190, 0.7, 2.6, 1.1],
    [-184, -0.1, 1.6, -0.2],
    [-150, 0.6, 3.0, 1.3],
    [-146, 0.75, 1.5, 0.6],
    [-120, 0.5, 3.8, 1.8],
    [-115, 0.7, 2.0, 0.9],
    [-112, -0.7, 2.6, 1.2],
    [-106, 0.1, 1.7, -0.2],
    [-84, -0.55, 3.0, 1.4],
    [-80, -0.7, 1.6, 0.6],
    [-66, 0.55, 2.4, 1.0],
    [-24, -0.85, 4.5, 2.4],
    [-19, -0.75, 2.2, 1.0],
    [-18, 0.88, 3.8, 2.0],
    [-10, 0.82, 2.0, 0.9],
    [14, -0.75, 3.6, 1.8],
    [19, -0.6, 1.8, 0.8],
    [28, 0.7, 4.2, 2.2],
    [34, 0.55, 2.2, 1.0],
    [36, 0.85, 1.8, 0.8],
    [44, -0.5, 2.6, 1.1],
    [88, 0.75, 4.0, 2.0],
    [94, 0.6, 2.0, 0.9],
    [100, -0.7, 3.2, 1.5],
    [117, -0.45, 4.0, 1.9],
    [122, -0.65, 2.2, 1.0],
    [125, 0.75, 2.8, 1.3],
    [133, -0.1, 1.8, -0.2],
    [165, 0.5, 3.0, 1.3],
    [192, 0.45, 3.8, 1.8],
    [197, 0.65, 2.0, 0.9],
    [201, -0.75, 2.6, 1.2],
    [240, -0.4, 3.0, 1.3],
  ],
  //
  ruin: { lat: 36, s0: 100, s1: 175 },
};

deepen(CHASM);

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lin = (K, z) => {
  if (z <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++)
    if (z <= K[i][0]) {
      const a = K[i - 1],
        b = K[i];
      return a[1] + ((b[1] - a[1]) * (z - a[0])) / (b[0] - a[0]);
    }
  return K[K.length - 1][1];
};
function curve(K, z) {
  const m = K.length;
  if (z <= K[0][0]) return K[0][1];
  if (z >= K[m - 1][0]) return K[m - 1][1];
  let i = 1;
  while (K[i][0] < z) i++;
  const a = K[i - 1],
    b = K[i],
    p = K[Math.max(0, i - 2)],
    q = K[Math.min(m - 1, i + 1)],
    d = b[0] - a[0],
    t = (z - a[0]) / d;
  const ma = ((b[1] - p[1]) / (b[0] - p[0])) * d,
    mb = ((q[1] - a[1]) / (q[0] - a[0])) * d,
    t2 = t * t,
    t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * ma + (3 * t2 - 2 * t3) * b[1] + (t3 - t2) * mb;
}
const AX = 0.98458,
  AZ = -0.17493;

//
export function makeChasm(old, prev, P = CHASM) {
  //
  const W = P.was ? makeChasm(old, prev, { ...P, ...P.was, was: null }) : null;
  const rs = P.riverS,
    cx = rs * AX,
    cz = rs * AZ;
  const LV = P.level,
    [za, ya] = LV[0],
    [zb, yb] = LV[LV.length - 1];
  const riverY = (z) => {
    if (z > zb) return Math.min(yb - (z - zb) * 0.04, Math.max(old.riverY(z), yb - (z - zb) * 0.2));
    return lin(LV, z);
  };
  //
  const Y = (z) => (z < za ? prev.riverY(z) : riverY(z));
  const riverX = (z) => {
    if (z < za) return prev.riverX(z);
    const o = prev.riverX(z),
      own = cx + curve(P.path, z) + 2 * Math.sin(z / 23 + 1) * sm(70, 120, Math.abs(z));
    return o + (own - o) * sm(za, za + 70, z) * (1 - sm(220, 420, z));
  };
  const riverHalf = (z) => {
    if (W && z < 16) return z < 6 ? W.riverHalf(z) : W.riverHalf(z) + (half0(z) - W.riverHalf(z)) * sm(6, 16, z);
    return half0(z);
  };
  const half0 = (z) => {
    if (z < za) return prev.riverHalf(z);
    const o = prev.riverHalf(z),
      w =
        curve(P.width, z) +
        0.7 * Math.sin(z / 6.1) * sm(15, 40, Math.abs(z - cz)) * (P.falls.some((f) => Math.abs(z - f.z0) < 10) ? 0 : 1);
    return o + (w - o) * sm(za, za + 50, z) * (1 - sm(260, 400, z));
  };
  const RUNS = P.runs.map(([z, len, lane, skew], i, A) => {
    const end = i + 1 < A.length ? Math.min(A[i + 1][0], z + 70) : z + 60,
      y0 = Y(z),
      y1 = Y(z + len);
    return {
      z,
      len,
      share: 0.9,
      wn: riverHalf(z),
      wp: riverHalf(z + len + 15),
      lane,
      skew,
      shift: 0,
      end,
      pre: 40,
      i,
      least: 0,
      y0,
      y1: Y(end),
      drop: y0 - y1,
    };
  });
  const warp = (z, d) => {
    let w = 0;
    for (const r of RUNS) {
      const q = z - r.z;
      if (q < -25 || q > r.len + 25) continue;
      const k = sm(-25, -4, q) * (1 - sm(r.len + 2, r.len + 25, q)),
        c = (d - r.lane * r.wn) / 4;
      w += k * Math.max(-8, Math.min(8, r.skew * d - 4 * Math.exp(-c * c) + 1.5 * Math.sin(d / 3.3 + r.i * 2)));
    }
    P.falls.forEach((f, i) => {
      const m = (f.z0 + f.z1) / 2,
        q = Math.abs(z - m),
        R = f.reach || 40;
      if (q > R) return;
      const k = 1 - sm(Math.min(14, R * 0.5), R, q);
      w += k * (f.skew * d + f.bow * d * d + 1.4 * Math.sin(d / 3.7 + i * 2) + 0.6 * Math.sin(d / 1.4 + i));
    });
    w = Math.max(-9, Math.min(9, w));
    return z < za + 40 ? z + (prev.warp(z, d) - z) * (1 - sm(za, za + 40, z)) + w * sm(za, za + 40, z) : z + w;
  };
  const FALLS = P.falls.map((f) => ({
    name: f.name,
    lip: [+riverX(f.z0 - 0.5).toFixed(2), +Y(f.z0 - 0.5).toFixed(2), f.z0 - 0.5],
    foot: [+riverX(f.z1 + 0.5).toFixed(2), +Y(f.z1 + 0.5).toFixed(2), f.z1 + 0.5],
    halfWidth: f.half,
    ...(f.big != null ? { big: f.big, plan: f.plan } : {}),
    drop: +(f.y0 - f.y1).toFixed(1),
    poolRadius: f.half + 4,
  }));
  const blocks = P.rocks.map(([z, f, r, up]) => [+(riverX(z) + f * riverHalf(z)).toFixed(2), z, r, up]);
  const seat = (name, kind, [s0, s1, up, halfWidth]) => ({ name, kind, s0, s1, halfWidth, up });
  const SEATS = [
    { name: 'near-end', kind: 'end-bent', s0: -52, s1: -48.5, halfWidth: 3.5, up: -3.2 },
    seat('tower-seat', 'tower', P.towerW),
    seat('far-tower-seat', 'tower2', P.towerE),
    { name: 'far-end', kind: 'end-bent', s0: P.s1 - 1.5, s1: P.s1 + 2, halfWidth: 3.5, up: -3.2 },
  ];
  const CROSSING = {
    s0: P.s0,
    s1: P.s1,
    portal: old.CROSSING.portal,
    span: P.span.slice(),
    span2: P.span2.slice(),
    waterY: P.waterY,
    riverS: rs,
    riverHalf: P.half,
    rapids: [-225, 250],
    ledges: RUNS.map((r) => [r.z, r.len, +r.drop.toFixed(2), r.lane]),
    blocks,
    works: { s0: P.s0, s1: P.s1, span: P.span.slice(0, 2), depth: P.span[2], batterFixed: 0.18, chasm: 1 },
  };
  //
  const broad = (z) => {
    let a = 0;
    for (let k = -4; k <= 4; k++) a += Y(z + k * 12);
    return a / 9;
  };
  const BT = new Float32Array(1400);
  for (let i = 0; i < 1400; i++) BT[i] = broad(-700 + i);
  const B = (z) => (z <= -700 || z >= 699 ? Y(z) : BT[Math.round(z + 700)]);
  let z1 = zb;
  while (z1 < 1600 && Math.abs(Y(z1) - old.riverY(z1)) > 0.05) z1 += 10;
  const lift = (z) => {
    if (z < za) return prev.lift(z);
    const l = z > z1 + 20 ? 0 : B(z) - old.riverY(z),
      k = sm(za, za + 80, z);
    return k < 1 ? prev.lift(z) + (l - prev.lift(z)) * k : l;
  };
  const form = {
    ...prev.form,
    rs,
    half: P.half,
    span: (P.span[1] - P.span[0]) / 2,
    s1: P.s1,
    gorge: { ...prev.form.gorge, wdown: 30, open: 1.3, flare: 2.0 },
  };
  const out = {
    CROSSING,
    PROFILE: P.profile,
    SEATS,
    FALLS,
    riverX,
    riverY: Y,
    riverHalf,
    lift,
    warp,
    runs: RUNS,
    was: {
      riverX: (z) =>
        z < za ? prev.was.riverX(z) : prev.was.riverX(z) + (riverX(z) - prev.was.riverX(z)) * sm(za, za + 70, z),
      riverY: (z) =>
        z < za ? prev.was.riverY(z) : prev.was.riverY(z) + (Y(z) - prev.was.riverY(z)) * sm(za, za + 40, z),
      riverHalf: (z) =>
        z < za
          ? prev.was.riverHalf(z)
          : prev.was.riverHalf(z) + (riverHalf(z) - prev.was.riverHalf(z)) * sm(za, za + 50, z),
    },
    reach: prev.reach,
    form,
    at: [cx, cz],
    chasm: P,
    prev,
  };
  //
  return W ? { ...out, lift: W.lift, was: W.was, before: W, land: W } : out;
}
