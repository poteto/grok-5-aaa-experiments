//
//
//

export const FORM = 'a';

const FORMS = {
  //
  a: {
    rs: 16,
    half: 8.5,
    span: 14,
    seatW: -47,
    seatE: -50,
    s1: 210,
    seatLen: 6,
    waterY: -81.25,
    nW: 4,
    nE: 7,
    bow: 0.85,
    step: 0.82,
    west: [
      [-46, -6],
      [-43, -11],
      [-38, -12.5],
      [-35, -17],
      [-29, -19],
      [-25, -25],
      [-21, -27],
      [-17, -34],
      [-12, -36],
      [-8, -43],
    ],
    east: [
      [44, -49],
      [52, -44],
      [68, -42.5],
      [78, -37],
      [96, -35],
      [108, -29.5],
      [126, -27.5],
      [138, -22.5],
      [154, -20.5],
      [166, -15.5],
      [180, -13.5],
      [192, -8.5],
      [202, -6.5],
    ],
    //
    level: [
      [-210, -68],
      [-170, -70],
      [-140, -72],
      [-115, -74],
      [-85, -76.5],
      [-60, -78],
      [-25, -80],
      [5, -81.5],
      [40, -85],
      [75, -89.5],
      [115, -95.5],
      [165, -104],
      [230, -113],
      [300, -120],
    ],
    falls: [],
    //
    //
    //
    runs: [
      [-212, 10, 0.9, 15, 19, 0.35, 0.4, -1, 0.7],
      [-170, 16, 0.8, 14, 20, -0.3, -0.4, -2],
      [-104, 26, 0.9, 14.5, 20, 0.15, 0.35, -2],
      [-40, 20, 0.85, 11, 11, -0.2, -0.35, 0],
      [22, 26, 0.8, 12, 18, 0.1, -0.4, 3],
      [82, 24, 0.75, 12.5, 19, 0.4, 0.5, -4],
      [134, 24, 0.75, 13, 19, -0.4, -0.5, 3],
      [186, 24, 0.75, 12, 18, 0.35, 0.5, -3],
      [238, 24, 0.7, 13, 17, -0.3, -0.4, 2],
    ],
    //
    rocks: [
      [-209, -0.25, 2.4, 1.0],
      [-205, -0.45, 1.4, 0.55],
      //
      [-171, -0.7, 3.8, 1.8],
      [-166, -0.52, 2.0, 0.8],
      [-165, 0.3, 2.8, 1.2],
      [-161, 0.48, 1.6, 0.65],
      [-157, -0.15, 1.6, -0.25],
      //
      [-140, -0.6, 3.0, 1.3],
      [-137, -0.45, 1.4, 0.5],
      //
      [-106, -0.42, 4.2, 2.0],
      [-101, -0.68, 2.4, 1.0],
      [-100, -0.25, 1.5, 0.6],
      [-98, 0.62, 3.2, 1.4],
      [-94, 0.45, 1.8, 0.75],
      [-95, 0.82, 1.5, 0.6],
      [-90, 0.05, 1.8, -0.2],
      [-82, 0.4, 3.0, 1.3],
      [-78, 0.58, 1.6, 0.65],
      [-64, -0.7, 3.4, 1.5],
      [-60, -0.55, 1.6, 0.6],
      //
      [-42, 0.48, 3.2, 1.5],
      [-38, 0.72, 1.8, 0.75],
      [-33, -0.62, 2.4, 1.0],
      [-27, 0.1, 1.6, -0.2],
      [-14, 0.6, 2.0, 0.8],
      //
      [20, -0.55, 3.4, 1.6],
      [24, -0.33, 1.7, 0.7],
      [28, 0.62, 2.8, 1.2],
      [36, -0.1, 1.8, -0.2],
      [46, 0.4, 3.0, 1.3],
      [50, 0.58, 1.6, 0.65],
      [62, -0.6, 3.0, 1.3],
    ],
    //
    path: [
      [-600, 50],
      [-520, 36],
      [-450, 14],
      [-390, -14],
      [-330, -42],
      [-270, -56],
      [-200, -46],
      [-140, -28],
      [-90, -16],
      [-45, -7],
      [0, 0],
      [40, 6],
      [90, 16],
      [150, 22],
      [220, 22],
      [320, 40],
    ],
    wide: 8,
    gorge: { up: 150, down: 130, open: 0.8, flare: 1.5, wall: 1.4, rock: 1, wood: 0.75 },
  },
  //
  //
  b: {
    rs: 16,
    half: 8.5,
    span: 14,
    seatW: -45,
    seatE: -46,
    s1: 175,
    seatLen: 7,
    nW: 4,
    nE: 6,
    bow: 0.7,
    step: 0.86,
    level: [
      [-200, -58],
      [-150, -59.5],
      [-110, -61.5],
      [-84, -63],
      [-80, -68.5],
      [-50, -70.5],
      [-20, -72.5],
      [10, -74.5],
      [30, -76.5],
      [50, -82],
      [70, -85.5],
      [95, -91.5],
      [135, -99],
      [190, -108.5],
      [260, -117],
    ],
    falls: [],
    drops: [[-84, -80]],
    path: [
      [-320, -10],
      [-230, -34],
      [-150, -34],
      [-90, -20],
      [-40, -9],
      [0, 0],
      [40, 9],
      [100, 16],
      [160, 30],
      [230, 34],
      [320, 45],
    ],
    wide: 6,
    gorge: { up: 140, down: 130, open: 0.9, flare: 1.4, wall: 1.3, rock: 1, wood: 0.75 },
    works: { post: 0.72, postW: 0.58, brace: 0.6, girt: 0.6, pattern: 2 },
  },
};
export const P = FORMS[FORM];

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
  return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2) * ma + (3 * t2 - 2 * t3) * b[1] + (t3 - t2) * mb;
}
//
function spline(K, z) {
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
  AZ = -0.17493,
  GR = 0.02;

export function makeCross(old) {
  const { rs, half, span, seatW, seatE, s1, seatLen } = P;
  const cx = rs * AX,
    cz = rs * AZ;
  const LV = P.level.map(([z, y]) => [z + cz, y]);
  //
  const F = P.falls.map(([z, d]) => [z + cz, d]);
  const [za, ya] = LV[0],
    [zb, yb] = LV[LV.length - 1];
  const UP = 0.004;
  const base = (z) => {
    if (z < za) {
      const o = old.riverY(z),
        y = ya + (za - z) * UP;
      const k = 4,
        h = Math.max(k - Math.abs(o - y), 0) / k;
      return Math.max(o, y) + h * h * k * 0.25 * sm(0, 60, za - z);
    }
    if (z > zb) return Math.min(yb - (z - zb) * 0.05, Math.max(old.riverY(z), yb - (z - zb) * 0.2));
    return lin(LV, z);
  };
  //
  //
  const RUNS = (P.runs || []).map(([z, len, share, wn, wp, lane, skew, shift, least], i, A) => {
    const a = z + cz,
      b = i + 1 < A.length ? A[i + 1][0] + cz : a + 60,
      pre = i ? a - (A[i - 1][0] + cz) : 40;
    return { z: a, len, share, wn, wp, lane, skew, shift, end: b, pre, i, least: least || 0 };
  });
  //
  for (const r of RUNS) r.y0 = base(r.z - 0.3 * r.pre);
  RUNS.forEach((r, i) => {
    if (i && r.y0 > RUNS[i - 1].y0 - RUNS[i - 1].least * 1.3) r.y0 = RUNS[i - 1].y0 - RUNS[i - 1].least * 1.3;
  });
  RUNS.forEach((r, i) => {
    r.y1 = RUNS[i + 1]?.y0 ?? base(r.end - 0.3 * (r.end - r.z));
    r.drop = Math.min((r.y0 - r.y1) * r.share, 0.16 * r.len);
  });
  const runAt = (z) => {
    for (let i = RUNS.length - 1; i >= 0; i--) if (z >= RUNS[i].z) return RUNS[i];
    return null;
  };
  const stair = (z) => {
    if (!RUNS.length) return base(z);
    const f = RUNS[0],
      l = RUNS[RUNS.length - 1];
    if (z < f.z) {
      const z0 = f.z - 40;
      return z < z0 ? base(z) : base(z0) + ((f.y0 - base(z0)) * (z - z0)) / 40;
    }
    if (z > l.end) {
      const z1 = l.end + 30;
      return z > z1 ? base(z) : l.y1 + ((base(z1) - l.y1) * (z - l.end)) / 30;
    }
    const r = runAt(z),
      d = z - r.z,
      D = r.y0 - r.y1;
    //
    const u = d / r.len,
      m = 0.4 + 0.2 * ((r.i * 0.618) % 1);
    const p = 0.55 * sm(0, m + 0.1, u) + 0.45 * sm(m + 0.1, 1, u);
    const q = Math.min(1, Math.max(0, (d - r.len) / (r.end - r.z - r.len)));
    return r.y0 - r.drop * (0.4 * p + 0.6 * Math.min(1, u)) - (D - r.drop) * (0.6 * q + 0.4 * q * q);
  };
  const riverY = (z) => {
    let y = stair(z);
    for (const [fz, d] of F) {
      const R = 22,
        q = z - fz;
      if (Math.abs(q) > R) continue;
      const ramp = (base(fz - R) - base(fz + R)) / (2 * R),
        dd = Math.min(d, ramp * 2 * R * 0.85);
      //
      const u = sm(-1.6, 1.6, q);
      y += dd * (0.5 - u) + dd * 0.5 * (q / R);
    }
    return y;
  };
  const SHIFT = [],
    WIDE = [];
  if (RUNS.length) {
    SHIFT.push([RUNS[0].z - 50, 0]);
    WIDE.push([RUNS[0].z - 50, half + P.wide + 2]);
    for (const r of RUNS) {
      const pool = r.z + r.len + 0.4 * (r.end - r.z - r.len);
      SHIFT.push([r.z + 2, r.lane * 3 * sm(20, 50, Math.abs(r.z - cz))], [pool, r.shift]);
      WIDE.push(
        [r.z - 8, r.wn * 1.15],
        [r.z + 3, r.wn],
        [r.z + r.len * 0.8, r.wn + 0.45 * (r.wp - r.wn)],
        [pool, r.wp],
      );
    }
    const l = RUNS[RUNS.length - 1];
    SHIFT.push([l.end + 20, 0]);
    WIDE.push([l.end + 20, half + P.wide * 0.9]);
  }
  //
  const course0 = (z) => {
    const q = z - cz,
      o = old.riverX(z);
    const own = cx + curve(P.path, q) + 2.5 * Math.sin(q / 23 + 1) * sm(20, 60, Math.abs(q));
    const k =
      q < 0 ? 1 - sm(P.path[0][0] < -500 ? 500 : 380, P.path[0][0] < -500 ? 600 : 540, -q) : 1 - sm(150, 380, q);
    return o + (own - o) * k;
  };
  //
  const CZ0 = -760,
    CN = 1300,
    CT = new Float64Array(CN);
  if (RUNS.length) {
    let A = Float64Array.from({ length: CN }, (_, i) => course0(CZ0 + i));
    for (let it = 0; it < 3; it++) {
      const B = new Float64Array(CN),
        w = 9;
      for (let i = 0; i < CN; i++) {
        let s = 0;
        for (let k = -w; k <= w; k++) s += A[Math.min(CN - 1, Math.max(0, i + k))];
        B[i] = s / (2 * w + 1);
      }
      A = B;
    }
    for (let i = 0; i < CN; i++) {
      const z = CZ0 + i,
        sq = (rs - 1 - z * AZ) / AX,
        l = Math.abs(z / AX - (rs * AZ) / AX);
      const free = A[i] + spline(SHIFT, z) * sm(20, 50, l),
        k = sm(13, 42, l);
      CT[i] = sq + (free - sq) * k;
      const edge = sm(-560, -330, z) * (1 - sm(330, 500, z));
      CT[i] = course0(z) + (CT[i] - course0(z)) * edge;
    }
  }
  const riverX = !RUNS.length
    ? course0
    : (z) => {
        const f = z - CZ0;
        if (f <= 0 || f >= CN - 1) return course0(z);
        const i = f | 0;
        return CT[i] + (CT[i + 1] - CT[i]) * (f - i);
      };
  const riverHalf = (z) => {
    const q = z - cz,
      a = Math.abs(q),
      o = old.riverHalf(z);
    if (RUNS.length) {
      let w = spline(WIDE, z) + 0.8 * Math.sin(q / 6.1) * sm(20, 45, a);
      w = half + (w - half) * sm(13, 34, a);
      w =
        w0(z) +
        (w - w0(z)) *
          sm(WIDE[0][0] - 60, WIDE[0][0], z) *
          (1 - sm(WIDE[WIDE.length - 1][0], WIDE[WIDE.length - 1][0] + 60, z));
      return o + (w - o) * (1 - sm(220, 420, a));
    }
    return o + (w0(z) - o) * (1 - sm(220, 420, a));
  };
  function w0(z) {
    const q = z - cz,
      a = Math.abs(q);
    let w =
      half +
      (q < 0 ? P.wide : P.wide * 0.9) * sm(10, 55, a) +
      3.2 * Math.sin(q / 19 + 1) * sm(15, 40, a) +
      1.4 * Math.sin(q / 7.3) * sm(15, 40, a);
    for (const [fz] of [...F, ...(P.drops || []).map(([a]) => [a + cz])]) {
      const d = z - fz;
      w += 3 * Math.exp(-(((d - 12) / 9) ** 2)) - 1.5 * Math.exp(-((d / 6) ** 2));
    }
    return w;
  }
  const waterY = P.waterY ?? +riverY(cz).toFixed(2);
  const up = (y) => +(y - rs * GR).toFixed(2);
  const T0 = rs - span,
    T1 = rs + span,
    s0 = -50,
    depth = +((2 * span) / 6.8).toFixed(1);
  //
  const steps = (a, ya_, b, yb_, n, seed) => {
    const out = [];
    let r = seed;
    const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    const wts = Array.from({ length: n }, () => 0.7 + 0.6 * rnd()),
      sum = wts.reduce((p, q) => p + q, 0);
    //
    const hw = wts.map((w, i) => {
        const u = (i + 0.5) / n,
          v = yb_ > ya_ ? 1 - u : u;
        return w * Math.pow(0.3 + v, (1 - P.bow) * 3);
      }),
      hs = hw.reduce((p, q) => p + q, 0);
    let s = a,
      y = ya_;
    for (let i = 0; i < n; i++) {
      const ds = ((b - a) * wts[i]) / sum,
        dy = ((yb_ - ya_) * hw[i]) / hs;
      const st = P.step ?? 0.78;
      out.push(
        [+(s + ds * (1.25 - st * 0.9)).toFixed(1), +(y + dy * st).toFixed(1)],
        [+(s + ds).toFixed(1), +(y + dy).toFixed(1)],
      );
      s += ds;
      y += dy;
    }
    return out;
  };
  const bed = up(waterY - 2.2),
    bank = up(waterY + 1.5);
  const wA = T0 - seatLen,
    eB = T1 + seatLen,
    lip = P.lipOut ?? 1;
  const inner = (sa, ya_, sb, yb_) =>
    [
      [0.3, 0.5],
      [0.6, 0.6],
      [0.85, 0.92],
    ].map(([u, v]) => [+(sa + (sb - sa) * u).toFixed(1), +(ya_ + (yb_ - ya_) * v).toFixed(1)]);
  const PROFILE = [
    [-70, -0.6],
    [-53, -0.6],
    [-52, -3.2],
    [-48.5, -3.2],
    ...(P.west ? [...P.west, [wA, seatW]] : steps(-48.5, -3.2, wA, seatW, P.nW, 11)),
    [T0 + lip, seatW],
    ...inner(T0 + lip, seatW, rs - half - 1, bank),
    [rs - half - 1, bank],
    [rs - half + 2, bed],
    [rs + half - 2, bed],
    [rs + half + 1, bank],
    ...inner(T1 - lip, seatE, rs + half + 1, bank).reverse(),
    [T1 - lip, seatE],
    [eB, seatE],
    ...(P.east ? [...P.east, [s1 - 1.5, -3.2]] : steps(eB, seatE, s1 - 1.5, -3.2, P.nE, 29)),
    [s1 + 2, -3.2],
    [s1 + 3, -0.6],
    [s1 + 14, -0.6],
  ];
  const SEATS = [
    { name: 'near-end', kind: 'end-bent', s0: -52, s1: -48.5, halfWidth: 3.5, up: -3.2 },
    { name: 'tower-seat', kind: 'tower', s0: wA, s1: T0 + 1, halfWidth: 12, up: seatW },
    { name: 'far-tower-seat', kind: 'tower2', s0: T1 - 1, s1: eB, halfWidth: 12, up: seatE },
    { name: 'far-end', kind: 'end-bent', s0: s1 - 1.5, s1: s1 + 2, halfWidth: 3.5, up: -3.2 },
  ];
  const BLOCKS = [];
  const CROSSING = {
    s0,
    s1,
    portal: old.CROSSING.portal,
    span: [T0, T1, depth],
    waterY,
    riverS: rs,
    riverHalf: half,
    //
    rapids: [Math.round(RUNS.length ? Math.min(za, RUNS[0].z - 10) : za), Math.round(zb - 60)],
    //
    ...(RUNS.length ? { ledges: RUNS.map((r) => [+r.z.toFixed(1), r.len, +r.drop.toFixed(2), r.lane]) } : {}),
    //
    ...(RUNS.length ? { blocks: BLOCKS } : {}),
    //
    works: { s0, s1, span: [T0, T1], depth, batterFixed: 0.18, ...(P.works || {}) },
  };
  const LIPS = [
    ...F.map(([fz]) => [fz - 1.8, fz + 1.8]),
    ...(P.drops || []).map(([a, b]) => [a + cz - 0.5, b + cz + 0.5]),
  ];
  //
  const warp = (z, d) => {
    let w = 0;
    for (const r of RUNS) {
      const q = z - r.z;
      if (q < -25 || q > r.len + 25) continue;
      const k = sm(-25, -4, q) * (1 - sm(r.len + 2, r.len + 25, q));
      //
      const c = (d - r.lane * r.wn) / 4;
      w += k * Math.max(-10, Math.min(10, r.skew * d - 5 * Math.exp(-c * c) + 1.5 * Math.sin(d / 3.3 + r.i * 2)));
    }
    LIPS.forEach(([a, b], i) => {
      const m = (a + b) / 2,
        q = Math.abs(z - m);
      if (q > 40) return;
      const k = 1 - sm(14, 40, q),
        sg = i % 2 ? -1 : 1;
      w += k * (sg * 0.3 * d - 0.025 * d * d + 1.6 * Math.sin(d / 3.1 + i * 2) + 0.8 * Math.sin(d / 1.3 + i));
    });
    return z + Math.max(-9, Math.min(9, w));
  };
  const FALLS = LIPS.map(([a, b]) => {
    const fz = (a + b) / 2,
      y0 = riverY(a),
      y1 = riverY(b);
    return {
      lip: [+riverX(a).toFixed(2), +y0.toFixed(2), +a.toFixed(2)],
      foot: [+riverX(b).toFixed(2), +y1.toFixed(2), +b.toFixed(2)],
      halfWidth: +riverHalf(fz).toFixed(1),
      drop: +(y0 - y1).toFixed(1),
      poolRadius: 10,
    };
  }).filter((f) => f.drop > 1.6);
  //
  //
  if (RUNS.length) {
    let sd = 90210;
    const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    const put = (z, d, r, up) => {
      const hw = riverHalf(z);
      d = Math.max(-hw - 0.3 * r, Math.min(hw + 0.3 * r, d));
      let zz = z;
      for (let i = 0; i < 3; i++) zz = z - (warp(zz, d) - zz);
      const x = riverX(zz) + d;
      if (BLOCKS.some((b) => Math.hypot(b[0] - x, b[1] - zz) < 0.75 * (b[2] + r))) return;
      BLOCKS.push([+x.toFixed(2), +zz.toFixed(2), +r.toFixed(2), +up.toFixed(2)]);
    };
    const cluster = (z, d, r, out, n, stretch = 1) => {
      put(z, d, r, r * (0.4 + 0.15 * R()));
      for (let i = 0; i < n; i++) {
        const r2 = r * (0.3 + 0.4 * R() * R()),
          an = -1.0 + (2.6 * (i + R())) / n,
          far = (r + r2) * (0.95 + 0.35 * R());
        put(z + Math.sin(an) * far * stretch, d + out * Math.cos(an) * far, r2, r2 * (0.3 + 0.25 * R()));
      }
    };
    for (const [z, f, r, up] of P.rocks || []) BLOCKS.push([+(riverX(z) + f * riverHalf(z)).toFixed(2), z, r, up]);
    for (const r of RUNS) {
      if (P.rocks && r.z < 70) continue;
      const hw = riverHalf(r.z + 3),
        c = r.lane * hw,
        o = r.lane > 0 ? -1 : 1,
        pl = r.end - r.z - r.len;
      const big = Math.min(1.1, Math.max(0.8, hw / 12)) * (r.i === 0 ? 0.7 : 1),
        gate = Math.max(4.5, hw * 0.42);
      cluster(
        r.z + 2 + 2 * R(),
        c + o * (gate + 3),
        (3.0 + 0.8 * R()) * big,
        o,
        r.i === 0 ? 2 : 3 + ((R() * 2) | 0),
        1.3,
      );
      if (r.i % 3 !== 0) put(r.z + 4 + 4 * R(), c - o * (gate + 3), (1.8 + 0.8 * R()) * big, 0.8 + 0.4 * R());
      if (r.len >= 22)
        cluster(r.z + r.len * (0.7 + 0.2 * R()), c - o * (3 + 3 * R()), (2.2 + 0.7 * R()) * big, -o, 2, 1.5);
      //
      for (let i = 0; i < 3; i++) {
        const d = (R() * 2 - 1) * hw * 0.85;
        if (Math.abs(d - c) > gate * 0.8) put(r.z + R() * r.len * 0.7, d, 1 + R(), -0.15 - 0.35 * R());
      }
      if (pl > 18 && r.i % 2 === 0) {
        const zz = r.z + r.len + pl * (0.4 + 0.3 * R()),
          s2 = r.i % 4 ? -1 : 1;
        cluster(zz, s2 * riverHalf(zz) * 0.95, 3.2 + 1.2 * R(), -s2, 2);
      }
    }
  }
  //
  let z0 = za;
  while (z0 > -4000 && riverY(z0) - old.riverY(z0) > 0.05) z0 -= 10;
  let z1 = zb;
  while (z1 < 1600 && Math.abs(riverY(z1) - old.riverY(z1)) > 0.05) z1 += 10;
  const lift = (z) => (z < z0 - 20 || z > z1 + 20 ? 0 : base(z) - old.riverY(z));
  return {
    CROSSING,
    PROFILE,
    SEATS,
    FALLS,
    riverX,
    riverY,
    riverHalf,
    lift,
    warp,
    runs: RUNS,
    was: {
      riverX: course0,
      riverY: base,
      riverHalf: (z) => {
        const o = old.riverHalf(z);
        return o + (w0(z) - o) * (1 - sm(220, 420, Math.abs(z - cz)));
      },
    },
    reach: [Math.min(z0, cz - 610) - 20, Math.max(z1, cz + 430) + 20],
    form: P,
    at: [cx, cz],
  };
}
