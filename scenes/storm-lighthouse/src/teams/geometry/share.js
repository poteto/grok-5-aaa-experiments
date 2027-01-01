export const LAYOUT = {
  version: 2,
  ext: 128,
  wind: [0.94, 0.34],
  tower: {
    c: [16, -14],
    base: 18,
    rBase: 10.5,
    rFoot: 11.3,
    rTop: 6,
    deckR: 13,
    lampY: 60,
    lanternR: 4.6,
    doorYaw: 1.75,
  },
  lamp: [16, 60, -14],
  mole: {
    spine: [
      [-4, 16],
      [-31.6, 52.8],
    ],
    halfWidth: 4.8,
    y: 6.5,
    crest: 7.7,
    headR: 5.4,
    batter: 0.18,
    dir: [-0.6, 0.8],
    sea: [-0.8, -0.6],
    parapet: 1.6,
  },
  quay: {
    poly: [
      [-7, 12],
      [3, 8],
      [14, 11],
      [16, 21],
      [-1, 21],
    ],
    y: 6.5,
  },
  stair: {
    path: [
      [4.5, 6.5, 10.4],
      [21, 11.8, 10.2],
      [21.5, 11.8, 5.8],
      [12, 16.4, 3.8],
      [7.6, 18, -0.4],
    ],
    width: 3.0,
    turn: {
      poly: [
        [20, 4.2],
        [25.5, 4.6],
        [25.5, 11.8],
        [20, 11.8],
      ],
      y: 11.8,
    },
    head: { c: [7.2, -1.4], r: 3.0, y: 18 },
  },
  terrace: { a0: 0.95, a1: 2.45, rOuter: 15, rEnds: [13.2, 15.8], y: 18, sill: 19.6 },
  yard: { rect: [26, -27, 40, -18], y: 17, optional: true },
  store: { rect: [-6, -34, 8, -26], y: 15, retired: true },
  crane: { pos: [-1, 6.5, 18], reach: 13, height: 14, retired: true },
  strikes: [
    [-28, 40, 1.4],
    [-18, -10, 7.4],
  ],
  impactWall: {
    foot: [
      [-14, -20],
      [-21, -14],
      [-25, -8],
      [-24, -2],
      [-19, 4],
    ],
    top: 12,
    face: [-0.95, 0.3],
  },
  impacts: [
    {
      id: 'outer-skerry',
      kind: 'rock',
      pos: [-98, -70],
      normal: [-0.94, -0.34],
      top: 8,
      depth: 16,
      width: 14,
      along: -89,
    },
    {
      id: 'north-shoals',
      kind: 'reef',
      pos: [-40, -42],
      normal: [-0.94, -0.3],
      top: 4.5,
      depth: 7,
      width: 24,
      along: -26,
    },
    { id: 'mole-head', kind: 'wall', pos: [-37, 53], normal: [-0.95, 0.1], top: 7.7, depth: 16, width: 11, along: 10 },
    { id: 'mole', kind: 'overtop', pos: [-28, 40], normal: [-0.8, -0.6], top: 7.7, depth: 13, width: 30, along: 14 },
    { id: 'main-wall', kind: 'rock', pos: [-25, -9], normal: [-0.95, 0.1], top: 12, depth: 20, width: 20, along: 0 },
    { id: 'lee-tail', kind: 'rock', pos: [80.5, -59], normal: [-0.6, -0.8], top: 5, depth: 10, width: 16, along: 82 },
  ],
  walls: [
    {
      id: 'mole-parapet',
      kind: 'overtop',
      line: [
        [-13.2, 21.6],
        [-35.1, 50.2],
      ],
      crest: 7.7,
      deck: 6.5,
      normal: [-0.8, -0.6],
    },
    {
      id: 'mole-lip',
      kind: 'lip',
      line: [
        [-6.2, 26.9],
        [-27.3, 56.0],
      ],
      crest: 6.4,
      normal: [0.8, 0.6],
    },
    {
      id: 'quay-lip',
      kind: 'lip',
      line: [
        [0, 21],
        [15, 21],
      ],
      crest: 6.4,
      normal: [0, 1],
    },
  ],
  geo: {
    dipDeg: 20,
    origin: [20, 0, -20],
    X: [0.8809, 0.3194, -0.3492],
    N: [-0.2469, 0.9397, 0.2366],
    Z: [0.4037, -0.1223, 0.9067],
  },
};

const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export function inPoly(x, z, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i],
      [xj, zj] = P[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
function polyD(x, z, P) {
  let b = 1e9,
    b2 = 1e18;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const A = P[j],
      B = P[i],
      ax = A[0],
      az = A[1],
      dx = B[0] - ax,
      dz = B[1] - az,
      t = cl(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    const ex = x - ax - dx * t,
      ez = z - az - dz * t,
      e2 = ex * ex + ez * ez;
    if (e2 > b2) continue;
    const d = Math.hypot(ex, ez);
    if (d < b) {
      b = d;
      b2 = d * d * 1.000001 + 1e-12;
    } else b = Math.min(b, d);
  }
  return inPoly(x, z, P) ? -b : b;
}

export const MOLE_LEN = Math.hypot(
  LAYOUT.mole.spine[1][0] - LAYOUT.mole.spine[0][0],
  LAYOUT.mole.spine[1][1] - LAYOUT.mole.spine[0][1],
);
export function moleLocal(x, z) {
  const [a, b] = LAYOUT.mole.spine,
    n = LAYOUT.mole.sea,
    px = x - a[0],
    pz = z - a[1];
  return [(px * (b[0] - a[0]) + pz * (b[1] - a[1])) / MOLE_LEN, px * n[0] + pz * n[1]];
}
export function moleWorld(s, t) {
  const [a, b] = LAYOUT.mole.spine,
    n = LAYOUT.mole.sea;
  return [a[0] + ((b[0] - a[0]) * s) / MOLE_LEN + n[0] * t, a[1] + ((b[1] - a[1]) * s) / MOLE_LEN + n[1] * t];
}

export function moleEdge(x, z) {
  const [s, t] = moleLocal(x, z),
    M = LAYOUT.mole,
    hw = M.halfWidth + (M.headR - M.halfWidth) * sstep(MOLE_LEN - 14, MOLE_LEN, s) + 1.0 * sstep(12, 0, s);
  return Math.hypot(Math.max(0, s - MOLE_LEN, -s), t) - hw;
}

const STAIR_L = LAYOUT.stair.path.slice(1).map((B, i) => {
  const A = LAYOUT.stair.path[i];
  return Math.hypot(B[0] - A[0], B[2] - A[2]);
});
export function stairAt(x, z) {
  const P = LAYOUT.stair.path;
  let best = 1e9,
    best2 = 1e18,
    y = 0,
    side = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const A = P[i],
      B = P[i + 1],
      dx = B[0] - A[0],
      dz = B[2] - A[2],
      L = STAIR_L[i],
      t = cl(((x - A[0]) * dx + (z - A[2]) * dz) / (L * L));
    const ex = x - A[0] - dx * t,
      ez = z - A[2] - dz * t;
    if (ex * ex + ez * ez > best2) continue;
    const d = Math.hypot(ex, ez);
    if (d < best) {
      best = d;
      best2 = d * d * 1.000001 + 1e-12;
      y = A[1] + (B[1] - A[1]) * t;
      side = (((z - A[2]) * dx - (x - A[0]) * dz) / L) * (dx - 0.5 * dz < 0 ? -1 : 1);
    }
  }
  return { d: best, y, side };
}
export function terraceR(a) {
  const T = LAYOUT.terrace;
  return (
    T.rEnds[0] +
    (T.rEnds[1] - T.rEnds[0]) * sstep(T.a0, T.a1 - 0.35, a) +
    0.5 * Math.sin(cl((a - T.a0) / (T.a1 - T.a0)) * 3.14)
  );
}
const terrD = (x, z) => {
  const T = LAYOUT.terrace,
    dx = x - 16,
    dz = z + 14,
    r = Math.hypot(dx, dz),
    a = Math.atan2(dz, dx);
  return Math.max(r - terraceR(a), Math.max(T.a0 - a, a - T.a1) * r);
};

export function workAt(x, z) {
  const H = LAYOUT.stair.head,
    T = LAYOUT.terrace,
    st = stairAt(x, z);
  let d = st.d - LAYOUT.stair.width / 2,
    y = st.y;
  const hd = Math.hypot(x - H.c[0], z - H.c[1]) - H.r,
    td = Math.max(terrD(x, z), 9 - Math.hypot(x - 16, z + 14));
  const U = LAYOUT.stair.turn,
    ud = polyD(x, z, U.poly);
  if (ud < 0 || ud < d) {
    d = ud;
    y = U.y;
  }
  if (hd < 0 || hd < d - 1e-3) {
    d = hd;
    y = H.y;
  }
  if (td < 0 || td < d) {
    d = Math.min(d, td);
    y = T.y;
  }
  return { d, y };
}

function openCeil(x, z) {
  if (x < -30 || x > 55 || z < -30 || z > 40) return 99;
  const P = LAYOUT.stair.path,
    w = LAYOUT.stair.width / 2,
    T = LAYOUT.terrace,
    H = LAYOUT.stair.head;
  const wob =
    1.3 * Math.sin(x * 0.37 + z * 0.21) + 0.7 * Math.sin(x * 0.83 - z * 0.61) + 0.4 * Math.sin(z * 1.3 + x * 1.1);
  let c = 99;
  for (let i = 0; i < P.length - 1; i++) {
    if (i === 1) continue;
    const A = P[i],
      B = P[i + 1],
      dx = B[0] - A[0],
      dz = B[2] - A[2],
      L = STAIR_L[i],
      u = ((x - A[0]) * dx + (z - A[2]) * dz) / L,
      t = cl(u / L);
    const side = (((z - A[2]) * dx - (x - A[0]) * dz) / L) * (dx - 0.5 * dz < 0 ? -1 : 1),
      y = A[1] + (B[1] - A[1]) * t,
      d = Math.hypot(x - A[0] - dx * t, z - A[2] - dz * t);
    const e = d - w - 0.4,
      over = Math.max(0, -u, u - L);
    if (e < 0) {
      c = Math.min(c, y - 0.5);
      continue;
    }
    const k = sstep(-1, 2, side) * (1 - 0.5 * sstep(2, 10, over));
    const back = y + 0.8 + Math.abs(wob) * 0.7 + wob * 0.4 + e * 1.5,
      front = Math.max(Math.min(6, y - 0.5), y - 3.2 + wob - e * 0.15) + Math.max(0, e - 8) * 1.2;
    c = Math.min(c, back + (front - back) * k);
  }
  const r = Math.hypot(x - 16, z + 14),
    a = Math.atan2(z + 14, x - 16),
    e = Math.max(r - terraceR(a), Math.max(T.a0 - a, a - T.a1) * r);
  if (e < 0.4) c = Math.min(c, T.y - 0.6);
  else
    c = Math.min(
      c,
      T.y - 3.2 + wob - 0.3 * e + Math.max(0, e - 5) * 1.1 + 6 * sstep(0.35, -0.1, Math.min(a - T.a0, T.a1 - a)),
    );
  const hd = Math.hypot(x - H.c[0], z - H.c[1]) - H.r;
  const U = LAYOUT.stair.turn,
    ud = polyD(x, z, U.poly);
  c = Math.min(c, ud < 0.4 ? U.y - 0.6 : U.y - 2.2 + wob + 0.6 * ud);
  c = Math.min(c, hd < 0.4 ? H.y - 0.6 : H.y - 1.5 + hd * 0.5 + 6 * sstep(0, -6, z - H.c[1]));
  return c;
}

export const MASSES = [
  [12, -12, 30, -22, 21, 20.5, 17.5, 0.6, 1.8],
  [-15, -5, -6, -18, 11, 12.5, 14.5, 0.28, 3.2],
  [32, -14, 58, -10, 19, 16.5, 11, 0.65, 1.0],
  [62, -24, 94, -38, 12, 6, 7.5, 0.75, 0.8],
  [-30, -44, 6, -48, 11, 5.5, 11, 0.8, 0.6],
  [8, -30, 24, -38, 14, 15, 10, 0.6, 1.0],
  [-12, 5, 4, 11, 8.5, 9, 10, 0.45, 1.8],
  [20, 6, 46, 3, 12, 10, 5.5, 0.75, 0.9],
];

export const SKERRIES = [
  [-92, -72, -78, -80, 7, 8.5, 5, 0.55, 1.4],
  [84, -57, 100, -62, 6, 5, 3, 0.7, 1.0],
  [70, 14, 78, 10, 3.6, 3, 2, 0.8, 0.9],
  [-64, -62, -58, -65, 3.4, 3, 2, 0.8, 0.9],
  [-104, -58, -100, -60, 2.8, 2.2, 1.6, 0.8, 0.9],
  [-62, 34, -56, 31, 3.6, 2.8, 2, 0.8, 1.2],
  [-88, 14, -83, 11, 3, 2.4, 1.8, 0.8, 1.4],
  [56, 26, 60, 24, 2.8, 2, 1.5, 0.8, 0.9],
  [98, 2, 106, -2, 4, 3.2, 2.2, 0.8, 1.0],
  [40, -74, 46, -77, 3.4, 3, 2, 0.8, 1.0],
  [-20, -76, -15, -79, 3, 2.5, 1.8, 0.8, 1.0],
];

export const GULLIES = [
  [-22, -26, 0, -29, 2.6, -4, 10],
  [36, 24, 37, 5, 2.2, -4, 6],
  [46, -36, 44, -22, 2.2, -4, 8],
  [74, 0, 66, -18, 2.4, -4, 4],
];

export const SHELVES = [
  [-27, -44, 8, 4.5],
  [46, 7, 7, 4.5],
];

const smax = (a, b, k) => {
  const h = cl(0.5 + (0.5 * (a - b)) / k);
  return b + (a - b) * h + k * h * (1 - h);
};
const DEEP = -45;

function massTable(L) {
  const T = new Float64Array(L.length * 11);
  L.forEach((M, i) => {
    const dx = M[2] - M[0],
      dz = M[3] - M[1];
    let d = 0;
    while (d < 1e4 && !(-M[8] * (d + 0.04 * d * d) < DEEP - 1)) d += 0.25;
    const far = d < 1e4 ? M[4] + d + 0.5 : 1e9;
    T.set([M[0], M[1], dx, dz, dx * dx + dz * dz, M[4], M[5], M[6], M[8], Math.max(2, M[4] * M[7]), far * far], i * 11);
  });
  return T;
}
const MASS_T = massTable(MASSES),
  SKERRY_T = massTable(SKERRIES);
function mass(x, z, T, o) {
  const px = x - T[o],
    pz = z - T[o + 1],
    dx = T[o + 2],
    dz = T[o + 3],
    t = cl((px * dx + pz * dz) / T[o + 4]);
  const ex = px - dx * t,
    ez = pz - dz * t;
  if (ex * ex + ez * ez > T[o + 10]) return DEEP;
  const d = Math.hypot(ex, ez) - T[o + 5];
  if (d >= 0) return Math.max(DEEP, -T[o + 8] * (d + 0.04 * d * d));
  const top = T[o + 6] + (T[o + 7] - T[o + 6]) * t,
    q = cl(-d / T[o + 9]);
  return top * (0.25 * cl(-d / T[o + 5]) + 0.75 * (1 - (1 - q) * (1 - q)));
}

export function seabed(x, z) {
  const along = x * 0.94 + z * 0.34,
    across = -x * 0.34 + z * 0.94;
  const r = Math.hypot((x - 25) / 1.5, z + 18);
  let h = -10 - 35 * sstep(30, 120, r);
  const ramp =
    -8 -
    17 * cl((-55 - along) / 110) -
    20 * sstep(-165, -260, along) -
    30 * sstep(20, 70, Math.abs(across + 52)) -
    30 * sstep(-20, 40, along);
  h = smax(h, ramp, 4);
  const e = Math.hypot(x + 34, (z - 40) * 0.8);
  h = smax(h, -11 - 0.3 * e - 30 * sstep(50, 130, e), 4);
  const ch = (1 - sstep(12, 34 + 20 * sstep(-60, -140, along), Math.abs(across))) * (1 - sstep(-30, -16, along));
  return h + (Math.min(h, -24 - 20 * sstep(-40, -140, along)) - h) * ch;
}

export function emergedRock(x, z) {
  let h = DEEP;
  for (let o = 0; o < MASS_T.length; o += 11) h = smax(h, mass(x, z, MASS_T, o), 3);
  for (let i = 0; i < SKERRIES.length; i++) {
    const M = SKERRIES[i];
    if (x > M[0] - 45 && x < M[2] + 45 && Math.abs(z - M[1]) < 55) h = Math.max(h, mass(x, z, SKERRY_T, i * 11));
  }
  return h;
}
export function reefEnvelope(x, z) {
  if (Math.abs(x) > 600 || Math.abs(z) > 600) return DEEP;
  const b = seabed(x, z);
  if (Math.abs(x) > 220 || Math.abs(z) > 220) return b;
  return smax(emergedRock(x, z), b, 3);
}

export function seatLevel(x, z) {
  const an = Math.atan2(z + 14, x - 16);
  return 17.2 - 1.9 * Math.cos(an - 0.7) + 0.8 * Math.sin(an * 3 + 1);
}

export function rockCeiling(x, z) {
  if (x < -70 || x > 45 || z < -45 || z > 90) return 99;
  const T = LAYOUT.tower,
    r = Math.hypot(x - T.c[0], z - T.c[1]);
  const wob = 1.2 * Math.sin(x * 0.31 + z * 0.17) + 0.8 * Math.sin(z * 0.43 - x * 0.2 + 1.3),
    seat = seatLevel(x, z);
  let c = r < 10.5 ? 12 : seat + 1.2 + wob * 0.4 + Math.max(0, r - 13) * 0.6;
  const e = moleEdge(x, z),
    [s, t] = moleLocal(x, z);
  const out = sstep(2, 20, s),
    open = t < 0 ? sstep(-8, 4, s) * (0.5 + 0.5 * out) : out;
  c = Math.min(
    c,
    e < 0.5 ? 5.5 : 5.5 + (1.5 + 0.4 * wob) * e * (1 - open) - 17 * open * sstep(0.5, 6, e) + 80 * sstep(12, 30, e),
  );
  const q = polyD(x, z, LAYOUT.quay.poly);
  const wet = sstep(14, 20, z) * (1 - sstep(11, 17, x));
  c = Math.min(
    c,
    q < 0.4 ? 6.0 : 6.5 + (q - 0.4) * 2.2 * (1 - wet) - wet * (18 * sstep(0.4, 8, q) - 80 * sstep(16, 30, q)),
  );
  return Math.min(c, openCeil(x, z));
}

export function rockFloor(x, z) {
  const T = LAYOUT.tower,
    r = Math.hypot(x - T.c[0], z - T.c[1]);
  if (r > 80 && !(x > -30 && x < 60 && z < 40)) return DEEP;
  let f = seatLevel(x, z) - 1.5 - Math.max(0, r - 12.5) * 1.0;
  if (x > -30 && x < 60 && z < 40) {
    const st = stairAt(x, z);
    if (z < 16) f = Math.max(f, st.y - 4.5 - Math.max(0, st.d - 1.8) * 0.9 - 3 * Math.max(0, z - 12));
  }
  return Math.max(DEEP, f);
}

export function guideRock(x, z) {
  let h = reefEnvelope(x, z);
  if (x < -130 || x > 140 || Math.abs(z) > 120) return h;
  for (let i = 0; i < GULLIES.length; i++) {
    const G = GULLIES[i],
      dx = G[2] - G[0],
      dz = G[3] - G[1],
      t = cl(((x - G[0]) * dx + (z - G[1]) * dz) / (dx * dx + dz * dz));
    const ex = x - G[0] - dx * t,
      ez = z - G[1] - dz * t;
    if (ex * ex + ez * ez > 401) continue;
    const d = Math.hypot(ex, ez);
    if (d > 20) continue;
    const fl = G[5] + (G[6] - G[5]) * t * t;
    h = Math.min(h, fl + Math.max(0, d - G[4] * (1 - 0.6 * t)) * 2.5 + 14 * sstep(0.75, 1, t));
  }
  for (let i = 0; i < SHELVES.length; i++) {
    const S = SHELVES[i],
      cx = S[0],
      cz = S[1],
      R = S[2],
      y = S[3];
    if (!(h > y - 3)) continue;
    const d = Math.hypot(x - cx, z - cz) / R;
    if (d < 1.5) h = h + (y - h) * 0.8 * sstep(1.5, 0.7, d);
  }
  if ((x - 16) * (x - 16) + (z + 14) * (z + 14) < 485) {
    const rr = Math.hypot(x - 16, z + 14);
    if (rr < 22) h += (seatLevel(x, z) - h) * sstep(22, 12, rr);
  }
  const g = Math.max(h, floorUnder(x, z, h));
  return g < ceilOver(x, z) ? g : Math.min(rockCeiling(x, z), g);
}

const boxOf = (P) => [
  Math.min(...P.map((p) => p[0])),
  Math.min(...P.map((p) => p[1])),
  Math.max(...P.map((p) => p[0])),
  Math.max(...P.map((p) => p[1])),
];
const QUAY_BOX = boxOf(LAYOUT.quay.poly),
  MOLE_BOX = boxOf(LAYOUT.mole.spine),
  MOLE_W = LAYOUT.mole.headR + LAYOUT.mole.halfWidth + 1;
const boxD = (B, x, z) => Math.max(B[0] - x, x - B[2], B[1] - z, z - B[3]);
function ceilOver(x, z) {
  if (x < -70 || x > 45 || z < -45 || z > 90) return 99;
  if (!(x < -30 || x > 55 || z < -30 || z > 40)) return -Infinity;
  const T = LAYOUT.tower,
    ex = x - T.c[0],
    ez = z - T.c[1];
  const c = ex * ex + ez * ez < 121 ? 11 : 14;
  return boxD(MOLE_BOX, x, z) - MOLE_W < 31 || boxD(QUAY_BOX, x, z) < 31 ? -13 : c;
}

const STAIR_TOP = Math.max(...LAYOUT.stair.path.map((p) => p[1])) - 4.5;
function floorUnder(x, z, h) {
  const T = LAYOUT.tower,
    ex = x - T.c[0],
    ez = z - T.c[1];
  const r = Math.sqrt(ex * ex + ez * ez);
  if (h > 19 - Math.max(0, r - 12.5) && (h > STAIR_TOP + 0.5 || !(x > -30 && x < 60 && z < 16))) return DEEP;
  return rockFloor(x, z);
}

export function worksTop(x, z) {
  let h = -99;
  const M = LAYOUT.mole;
  if (x < -70 || x > 45 || z < -20 || z > 90) return h;
  const e = moleEdge(x, z);
  if (e < 6) {
    const [s, t] = moleLocal(x, z);
    h =
      e < 0
        ? e > -M.parapet && s > 8 && Math.max(0, s - MOLE_LEN) < t
          ? M.crest
          : M.y - 0.012 * (M.halfWidth - t)
        : M.y - e / M.batter;
  }
  const q = polyD(x, z, LAYOUT.quay.poly);
  if (q < 6) h = Math.max(h, LAYOUT.quay.y - Math.max(0, q) / 0.25);
  if (z > -16 && z < 20 && x > -6 && x < 36) {
    const q2 = workAt(x, z);
    if (q2.d < 3) h = Math.max(h, q2.y - Math.max(0, q2.d) / 0.2);
  }
  return h;
}
export const groundHeight = (x, z) => Math.max(guideRock(x, z), worksTop(x, z));

export function surfaceKind(x, z) {
  const r = guideRock(x, z);
  if (worksTop(x, z) > r) return 1;
  return r > 10.5 && x > 34 && Math.hypot((x - 48) / 16, (z + 12) / 11) < 1 ? 2 : 0;
}
export function towerRadius(y) {
  const u = cl((y - 18) / 35.4),
    hyp = (1 / (1 + 3.4 * u) - 1 / 4.4) / (1 - 1 / 4.4);
  return y < 18 ? 11.3 + (18 - y) * 0.15 : 5.4 + 5.4 * (0.75 * hyp + 0.25 * (1 - u)) + (y <= 35.2 ? 0.5 : 0);
}
export function towerSDF(x, y, z) {
  const r = Math.hypot(x - 16, z + 14),
    R = y > 57.5 ? 4.8 : y > 55 ? 7 : towerRadius(y);
  return Math.max(r - R, y - 68.5, 8 - y);
}

export function solidSDF(x, y, z, H = groundHeight) {
  const e = 1,
    h = H(x, z),
    gx = (H(x + e, z) - H(x - e, z)) / 2,
    gz = (H(x, z + e) - H(x, z - e)) / 2;
  return Math.min((y - h) / Math.sqrt(1 + Math.min(gx * gx + gz * gz, 25)), towerSDF(x, y, z));
}

export function collisionGrid(cell = 0.5, x0 = -128, z0 = -128, ext = 256, H = groundHeight, K = surfaceKind) {
  const n = Math.round(ext / cell),
    heights = new Float32Array(n * n),
    kind = new Uint8Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = x0 + (i + 0.5) * cell,
        z = z0 + (j + 0.5) * cell;
      heights[j * n + i] = H(x, z);
      if (K) kind[j * n + i] = K(x, z);
    }
  return { x0, z0, nx: n, nz: n, cell, heights, kind };
}
