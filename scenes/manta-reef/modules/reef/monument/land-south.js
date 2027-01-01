export const SOUTH = { north: 25, side: 2.5, under: 3.2, slope: 1.6 };

const O = { batter: 0.16, foot: 1.2, footY: -9, dome: 0.8, bev: 0.7, jag: 0.6, end: 0.35, bed: 0.7 };

export const SOUTH_RANKS = [
  {
    south: true,
    x: 20,
    z: 32,
    r: 8,
    top: 3,
    cell: 0.6,
    budget: 1.0e5,
    keep: 0.8,
    rough: 1.3,
    spurs: [
      {
        pts: [
          [31, 30.5, -3, 3.4],
          [27, 31.5, 0.5, 3.3],
          [23.5, 32.5, 3.0, 3.0],
          [20.5, 33, 2.2, 2.9],
          [18, 33, -1.0, 2.7],
          [15.5, 33.5, -1.2, 2.5],
          [13.5, 34.5, -4.5, 2.2],
          [12.3, 35.3, -8, 1.8],
          [12, 35.8, -11.5, 1.5],
        ],
        o: O,
        ribs: 4,
        from: 0.3,
      },
    ],
  },
  {
    south: true,
    x: -14,
    z: 35,
    r: 8,
    top: 3,
    cell: 0.6,
    budget: 1.0e5,
    keep: 0.8,
    rough: 1.3,
    spurs: [
      {
        pts: [
          [-27, 33, 0.5, 4],
          [-22, 34, -2.5, 3.4],
          [-18, 34.5, -1.5, 3.2],
          [-14.5, 35, 2.4, 3.0],
          [-11.5, 36, 2.8, 2.8],
          [-9, 37.5, 0.0, 2.6],
          [-7, 39, -2.5, 2.3],
          [-6, 40.5, -6.5, 2.0],
          [-5.7, 41.5, -11.5, 1.6],
        ],
        o: O,
        ribs: 4,
        from: 0.35,
      },
    ],
  },
  {
    south: true,
    x: 5,
    z: 44,
    r: 8,
    top: -1.5,
    cell: 0.7,
    budget: 5e4,
    keep: 0.6,
    rough: 1.2,
    spurs: [
      {
        pts: [
          [18, 42.5, -6, 2.8],
          [13, 43.5, -3.2, 3.2],
          [9, 44, -1.5, 3.2],
          [5.5, 44.5, -3.4, 3.2],
          [2, 45, -4.6, 3.0],
          [-1.5, 45.5, -4.2, 2.8],
          [-5, 46, -7.5, 2.5],
          [-8, 46.5, -12, 2.0],
        ],
        o: { ...O, end: 0.5 },
        ribs: 3,
        from: 0.2,
      },
    ],
  },
];

export function routesSouth(cut, cams, z0 = 8) {
  const out = [],
    last = [];
  const add = (k, p, reach) => {
    if (!p || !(p[2] > z0)) return;
    const q = last[k];
    if (q && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.8) return;
    last[k] = [p[0], p[1], p[2]];
    out.push(p[0], p[1], p[2], reach);
  };
  if (cut && cut.bodies) {
    const T = cut.duration || 36;
    for (let t = 0; t <= T + 1e-6; t += 0.25) {
      const B = cut.bodies(Math.min(t, T - 0.01)) || [];
      for (let k = 0; k < B.length; k++) if (B[k]) add(k, B[k].pos, 0.5 * (B[k].span || 3.6));
      if (cut.camera) add(99, cut.camera(Math.min(t, T - 0.01)).position, 1.0);
    }
  }
  for (const c of cams || []) add(98, c, 1.0);
  return out;
}

export function roofOf(R) {
  return (x, z, r = 0) => {
    let m = 99;
    for (let i = 0; i < R.length; i += 4) {
      const dx = R[i] - x,
        dz = R[i + 2] - z,
        d = Math.max(0, Math.sqrt(dx * dx + dz * dz) - R[i + 3] - r - SOUTH.side);
      const c = R[i + 1] - SOUTH.under + d * SOUTH.slope;
      if (c < m) m = c;
    }
    return m;
  };
}

export function giveWay(K, R, ground) {
  if (!R || !R.length) return undefined;
  const all = K.spurs.flatMap((S) => S.pts);
  const x0 = Math.min(...all.map((p) => p[0])) - 8,
    x1 = Math.max(...all.map((p) => p[0])) + 8,
    z0 = Math.min(...all.map((p) => p[1])) - 8,
    z1 = Math.max(...all.map((p) => p[1])) + 8;
  const near = [];
  for (let i = 0; i < R.length; i += 4) {
    const d =
      Math.hypot(Math.max(x0 - R[i], 0, R[i] - x1), Math.max(z0 - R[i + 2], 0, R[i + 2] - z1)) - R[i + 3] - SOUTH.side;
    if (R[i + 1] - SOUTH.under + Math.max(0, d) * SOUTH.slope < K.top + 2)
      near.push(R[i], R[i + 1], R[i + 2], R[i + 3]);
  }
  if (!near.length) return undefined;
  const roof = roofOf(near);
  let any = false,
    hit = false;
  const spurs = K.spurs.map((S) => {
    const P = [];
    for (let i = 0; i + 1 < S.pts.length; i++) {
      const a = S.pts[i],
        b = S.pts[i + 1],
        n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
      for (let k = 0; k < n; k++) P.push(a.map((v, c) => v + (b[c] - v) * (k / n)));
    }
    P.push(S.pts[S.pts.length - 1].slice());
    for (const p of P) {
      const g = ground(p[0], p[1]);
      if (roof(p[0], p[1], p[3] + 6) < p[2] + 1) hit = true;
      p[2] = Math.max(g - 3, Math.min(p[2], roof(p[0], p[1], p[3] + 1) - 0.6));
      if (p[2] > g + 1.5) any = true;
    }
    return { ...S, pts: P };
  });
  if (!hit) return undefined;
  return any ? { spurs, keepOut: near } : null;
}

export function southRoof(keepOut) {
  const roof = keepOut && keepOut.length ? roofOf(keepOut) : null;
  return (x, z, g) => {
    const e = z - SOUTH.north,
      edge = g - 1.5 + Math.max(e, -2) * 2.2 + 1.5 * Math.sin(x * 0.37 + 1.0) * Math.min(1, Math.max(0, e / 3));
    return roof ? Math.min(edge, roof(x, z)) : edge;
  };
}
